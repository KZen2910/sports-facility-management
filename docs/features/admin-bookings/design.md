# Thiết kế: Admin quản lý đơn, lịch tổng

- **Slug:** `admin-bookings`
- **Trạng thái:** Đã duyệt (2026-11-23, cùng requirements; Q1–Q19 và TL-1..TL-17 chốt theo đề xuất). Cập nhật 2026-11-23 theo Q-QA-01..08 của test-cases.md (chốt theo đề xuất mặc định) – mục 2.1, 2.2, 2.3, 4.1, 4.3, 8
- **Yêu cầu:** [requirements.md](requirements.md) (Q1–Q19 chốt theo **đề xuất mặc định** ngày 2026-11-23; chỗ phụ thuộc ghi `[Qn]`)
- **Google Doc:** không dùng
- **Giao diện:** không vẽ Figma (`/admin/bookings`, `/admin/calendar` không thuộc 5 màn hình chính); bố cục mô tả ở mục 4
- **ADR mới:** không. Đã bổ sung đoạn "Bổ sung 2026-11-23" vào [ADR-0009](../../adr/0009-doi-trang-thai-don-bang-update-co-dieu-kien.md) (huỷ hộ ghi `cancelled_by_id` không khoá ngoại, không theo 24 giờ) – TL-9

## 1. Tóm tắt giải pháp

Module API mới `admin-bookings` gồm 3 router (mỗi router `noStore` → `requireAuth` → `requireRole(ADMIN)`): **danh sách đơn** (lọc ngày VN / cụm / sân / trạng thái / khách / mã đơn / chuỗi, 20 đơn mỗi trang, sắp theo giờ bắt đầu), **chi tiết đơn** (khách kèm email, lịch sử đặt / nhận sân / huỷ), **huỷ hộ một đơn** và **huỷ phần còn lại của chuỗi**, **lịch tuần một cụm**. Huỷ hộ dùng lại hàm huỷ của bước 6 theo ADR-0009: một câu `UPDATE` có điều kiện theo khoá chính (`status IN (PENDING, CONFIRMED) AND start_at > now`, không áp 24 giờ `[Q1]`), không khoá `courts` / `users`; 0 dòng → đọc lại để phân loại lỗi. Lịch tuần dùng lại `staffBookingSelect`, `buildCourts`, `gridBounds`, `summarize` của module `staff`. Một migration thêm `bookings.cancel_reason`, `bookings.cancelled_by_id` (**không khoá ngoại**) và index `bookings(start_at)`. Web: 2 trang mới trong khu `/admin` (URL giữ bộ lọc), bảng chi tiết dùng chung (`?bookingId=`), lưới ngày của `/staff` dùng lại cho lịch trên điện thoại; "Đơn của tôi" hiện lý do khi sân huỷ hộ `[Q4]`.

## 2. API

Quy ước chung (như các module trước): tiền là **chuỗi Decimal** (`"450000"`); thời điểm ISO UTC; ngày `yyyy-MM-dd` **giờ VN**; giờ `HH:mm` giờ VN (`24:00` giữ nguyên, ADR-0004). Vai trò kiểm **trước** `validate` (không lộ schema). Người huỷ **luôn** là `req.user.id`; body chỉ nhận `reason` (BR-02). `noStore` cho mọi response (có số điện thoại, email khách). Rate limit: giới hạn chung 300 / 15 phút / IP (BR-14), cộng 30 lần / 15 phút / tài khoản cho 2 route huỷ hộ (TB-1, mục 2.11). Người xem là tài khoản demo: che liên hệ khách thật, chỉ huỷ hộ đơn của tài khoản seed (C-1, TB-1, mục 2.11).

| Method | Đường dẫn | Quyền | Mô tả | User story |
| --- | --- | --- | --- | --- |
| GET | `/api/admin/bookings` | `requireAuth` + `requireRole(ADMIN)` | Danh sách đơn có lọc, sắp xếp, phân trang | US-01 |
| GET | `/api/admin/bookings/:id` | như trên | Chi tiết một đơn + lịch sử + khối chuỗi | US-02 |
| POST | `/api/admin/bookings/:id/cancel` | như trên | Huỷ hộ một đơn, body `{ reason }` | US-03 |
| POST | `/api/admin/recurring-bookings/:id/cancel` | như trên | Huỷ mọi buổi còn huỷ được của chuỗi, body `{ reason }` | US-04 |
| GET | `/api/admin/calendar?venueId=&week=` | như trên | Lịch 7 ngày của một cụm (TL-2) | US-05 |
| GET | `/api/me/bookings` (sửa) | CUSTOMER | Thêm `cancelledBy`, `cancelReason` vào mỗi đơn `[Q4]` | US-03 AC-03.6 |

Ô chọn cụm / sân của web dùng lại `GET /api/admin/venues` (đã có, `pageSize ≤ 50`) và `GET /api/admin/venues/:id` (có `courts`) – không thêm endpoint (TL-3).

### 2.1 Schema Zod (`api/src/modules/admin-bookings/adminBookings.schema.ts`)

```ts
// Dùng lại: positiveIntId (lib/commonSchemas), isRealDateString (utils/time), toNfc (lib/zodText)
// Q-QA-05: chỉ nhận 2000-01-01..2099-12-31 (so chuỗi yyyy-MM-dd); ngoài khoảng → 400 "Ngày không hợp lệ" (cả week, from, to)
const dateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(isRealDateString)
  .refine((d) => d >= "2000-01-01" && d <= "2099-12-31")                                // "Ngày không hợp lệ"
// Q-QA-08: trim + gộp mọi khoảng trắng liên tiếp thành một dấu cách, RỒI mới kiểm 2..100 (API và web dùng chung hàm)
export const normalizeSearch = (s: string) => toNfc(s).trim().replace(/\s+/g, " ");
// Q-QA-04: độ dài lý do = normalizeReason(s).length (đơn vị UTF-16 sau NFC) – web dùng CÙNG hàm cho bộ đếm "n/300"
export const normalizeReason = (s: string) => s.normalize("NFC").trim().replace(/\s+/g, " ");
const page = /* như myBookingsQuerySchema: chuỗi chữ số 1..1000, mặc định 1 */

export const ADMIN_BOOKING_SORTS = ["start_asc", "start_desc"] as const;      // [Q6] (TL-11)
export const MAX_RANGE_DAYS = 92;                                             // [Q9] tính cả hai đầu
export const ADMIN_PAGE_SIZE = 20;

export const adminBookingsQuerySchema = z.object({
  from: dateString.optional(),               // thiếu → hôm nay VN (service, theo `now`)
  to: dateString.optional(),                 // thiếu → from + 6; có to mà thiếu from → from = to − 6 (Q-QA-02)
  venueId: positiveIntId.optional(),
  courtId: positiveIntId.optional(),         // có courtId mà thiếu venueId → 400 "Chọn cụm sân trước khi chọn sân" (TL-12)
  status: z.enum(BookingStatus).optional(),  // thiếu = mọi trạng thái; "abc" → 400 "Trạng thái không hợp lệ"
  q: z.string().transform(normalizeSearch).pipe(z.string().min(2, "Nhập ít nhất 2 ký tự").max(100, "Tối đa 100 ký tự")).optional(),
  // "  An  " → "An" (hợp lệ); " a " → "a" → 400; chỉ khoảng trắng → "" → 400 "Nhập ít nhất 2 ký tự" (Q-QA-08)
  id: positiveIntId.optional(),              // "Mã đơn" [Q8] – tên `id`, không phải `bookingId` (TL-1)
  // Q-QA-01: schema kiểm MỌI tham số kể cả khi có id / recurringId – `id=5&status=abc` hay `id=5&from=2026-02-30` → 400.
  // Ưu tiên id > recurringId chỉ áp ở service SAU khi validate qua (2.3 bước 1).
  recurringId: positiveIntId.optional(),
  sort: z.enum(ADMIN_BOOKING_SORTS).default("start_asc"),
  page,
}).superRefine(/* to < from → path "to": "Ngày kết thúc phải từ ngày bắt đầu trở đi";
                  số ngày (to − from + 1) > 92 → path "to": "Chỉ xem tối đa 92 ngày một lần" (kiểm sau khi điền mặc định;
                    chỉ có to → from = to − 6, luôn 7 ngày; chỉ có from → to = from + 6)
                  các kiểm này chạy cả khi có id / recurringId (Q-QA-01)
                  courtId && !venueId → path "courtId" */);

// Lý do huỷ BR-06 (Q-QA-04): normalizeReason (NFC + trim, gộp mọi khoảng trắng liên tiếp – kể cả xuống dòng – thành một dấu cách),
// chặn \p{Cc} / \p{Cf} (như họ tên), rồi 5 ≤ normalizeReason(s).length ≤ 300. Lưu giá trị đã chuẩn hoá (một dòng văn bản thuần).
// Thiếu / sai kiểu / ngắn / dài → cùng một câu.
export const REASON_MESSAGE = "Lý do huỷ cần từ 5 đến 300 ký tự";
export const cancelBodySchema = z.object({ reason: /* như trên */ });          // trường lạ (status, cancelledBy…) bị bỏ
export const idParamSchema = z.object({ id: positiveIntId });                // "abc", "0", "1.5", > INT → 400

export const calendarQuerySchema = z.object({
  venueId: positiveIntId,                     // bắt buộc; web chọn cụm mặc định (4.2)
  week: dateString.optional(),                // thiếu → tuần chứa hôm nay VN; không phải Thứ Hai → lùi về Thứ Hai (200, trả weekStart);
                                              // ngoài 2000-01-01..2099-12-31 → 400 (Q-QA-05)
});
```

### 2.2 Hàm thuần

`bookings/booking.cancel.rules.ts` (sửa, test cũ giữ nguyên + thêm ca):
```ts
adminCancelPolicy(row: { status; startAt }, now): boolean   // status ∈ CANCELLABLE_STATUSES && startAt > now  [Q1, Q3] – so tới mili giây
classifyCancelFailure(row, now, noticeMs = CANCEL_NOTICE_MS)  // thêm tham số; ADMIN truyền 0 → nhánh CANCEL_DEADLINE_PASSED không bao giờ xảy ra
//   null → 404 NOT_FOUND; CANCELLED → 409 BOOKING_ALREADY_CANCELLED; CHECKED_IN hoặc startAt ≤ now → 422 BOOKING_NOT_CANCELLABLE
```

`admin-bookings/adminBookings.view.ts` (test `adminBookings.view.test.ts`, chạy cả `TZ=America/New_York`):
```ts
vnDateRange(from, to): { gte: Date; lt: Date }       // [vietnamDayStartUtc(from), vietnamDayStartUtc(to + 1 ngày)) – BR-03
rangeDays(from, to): number                          // số ngày tính cả hai đầu (dùng trong superRefine)
weekStartOf(date): string                            // Thứ Hai VN: addDaysToDateString(date, −((dayOfWeekOfDateString(date) + 6) % 7))
weekRange(weekStart): { days: string[7]; gte; lt }   // gte = 00:00 VN Thứ Hai, lt = gte + 7 × 24h (VN không có giờ mùa hè)
customerSearch(q): { text: string; phoneDigits: string | null }
//   q đã qua normalizeSearch. text = escapeLike(q) cho họ tên / email.
//   phoneDigits (Q-QA-03): bỏ dấu cách, ".", "-" → s;
//     s bắt đầu "+84" và phần sau là chữ số → "0" + phần sau "+84";
//     s khớp /^84\d{9}$/ (đúng 11 chữ số) → "0" + 9 số sau;
//     còn lại s khớp /^\d{2,}$/ → giữ nguyên (vd "8412" tìm đúng "8412", không đổi thành "012");
//     còn lại null (không tìm theo số điện thoại)
toAdminBookingItem(row): AdminBookingItem            // 2.3
toAdminBookingDetail(row, names, series, now)        // 2.4
```

### 2.3 `GET /api/admin/bookings` (US-01)

- **Service** `listAdminBookings(query, now)` – không transaction, không khoá:
  1. Xây `where` theo **thứ tự ưu tiên** (query đã qua `validate`, tham số sai đã bị 400 kể cả khi có `id` / `recurringId` – Q-QA-01): có `id` → `{ id }` và **bỏ mọi bộ lọc khác** `[Q8]`; ngược lại có `recurringId` → `{ recurringId }` + các lọc khác **trừ** khoảng ngày; ngược lại khoảng ngày `vnDateRange(from, to)` + các lọc khác, với mặc định: thiếu cả hai → `from = hôm nay VN`, `to = from + 6`; chỉ có `from` → `to = from + 6`; chỉ có `to` → `from = to − 6` (Q-QA-02).
  2. Có `venueId` → **một câu** `court.findMany({ where: { venueId }, select: { id } })` → `ids`; điều kiện `courtId: { in: courtId ? ids.filter((x) => x === courtId) : ids }` (không dùng lọc quan hệ `court: { venueId }`, để MySQL dùng `range` trên index `(court_id, start_at, …)`). Cụm không tồn tại / không có sân / sân không thuộc cụm → `in: []` → trả rỗng, không 404.
  3. `status` → `{ status }`. `q` → `user: { OR: [{ name: { contains: text } }, { email: { contains: text } }, …(phoneDigits ? [{ phone: { contains: phoneDigits } }] : [])] }` – Prisma sinh subquery trên `users`, collation `utf8mb4_unicode_ci` không phân biệt hoa thường và phần lớn dấu `[Q7]` (TL-6).
  4. `Promise.all([count({ where }), findMany({ where, select: adminBookingSelect, orderBy: [{ startAt: dir }, { id: dir }], skip: (page − 1) × 20, take: 20 })])`. **Không kẹp trang** (BR-04): `page` vượt số trang → `data: []`, `meta.total` vẫn đúng (TL-4).
  - `adminBookingSelect`: `id, startAt, endAt, totalPrice, status, createdAt, court { id, name, isActive, sport { id, name }, venue { id, slug, name, isActive } }, user { name, phone }, recurring { id, weeks, startDate }`. **Không** email (chỉ ở chi tiết, TL-13), không `userId`, `passwordHash`, `tokenVersion`.
  - Số câu SQL **cố định**, không phụ thuộc số dòng: (court ids 0–1) + count 1 + findMany 1 + Prisma nạp quan hệ theo lô `IN (…)` (courts, sports, venues, users, recurring_bookings) → **≤ 8 câu**; test đếm bằng log query.
- **200:**
  ```json
  { "data": [
      { "id": 123, "date": "2026-11-28", "startAt": "2026-11-28T11:00:00.000Z", "endAt": "2026-11-28T12:30:00.000Z",
        "startTime": "18:00", "endTime": "19:30", "status": "CONFIRMED", "totalPrice": "450000",
        "createdAt": "2026-11-20T03:15:00.000Z",
        "venue": { "id": 2, "slug": "cum-abc", "name": "Cụm ABC", "isActive": true },
        "court": { "id": 5, "name": "Sân 1", "isActive": true }, "sport": { "id": 2, "name": "Pickleball" },
        "customer": { "name": "Nguyễn Văn An", "phone": "0901234567" },
        "recurring": { "id": 12, "index": 3, "weeks": 8 } } ],
    "meta": { "page": 1, "pageSize": 20, "total": 57, "totalPages": 3, "from": "2026-11-23", "to": "2026-11-29",
              "sort": "start_asc", "serverTime": "2026-11-23T02:00:00.000Z" } }
  ```
  `meta.from` / `meta.to`: khoảng ngày đã áp (sau khi điền mặc định); `null` khi lọc theo `id` / `recurringId`. `recurring`: `null` với đơn một lần. `customer.phone`: `null` khi khách chưa có số.
- **Lỗi:** 400 `BAD_REQUEST` (`details` theo trường, câu ở 2.1), 401, 403.

### 2.4 `GET /api/admin/bookings/:id` (US-02)

- **Service** `getAdminBooking(id, now)` – số câu cố định:
  1. `booking.findUnique({ where: { id }, select: adminBookingDetailSelect })` = `adminBookingSelect` + `user.email`, `checkedInAt`, `checkedInById`, `cancelledAt`, `cancelledBy`, `cancelReason`, `cancelledById`, `recurring { dayOfWeek, startTime, endTime }`. Không có → **404 `NOT_FOUND`** "Không tìm thấy đơn" (`bookingNotFound()`).
  2. Tên người: **một câu** `user.findMany({ where: { id: { in: [checkedInById, cancelledById] (khác null) } }, select: { id, name } })`, chỉ khi có id. Id mồ côi (tài khoản đã xoá) → `null` (BR-08).
  3. Chỉ khi thuộc chuỗi: **một câu** `booking.aggregate({ where: { recurringId, status: { in: CANCELLABLE_STATUSES }, startAt: { gt: now } }, _count: true, _min: { startAt }, _max: { startAt } })` → số buổi sẽ bị huỷ cho hộp xác nhận US-04 (cùng điều kiện với câu `UPDATE` của 2.6).
- **200:** item của 2.3 cộng:
  ```json
  { "customer": { "name": "Nguyễn Văn An", "phone": "0901234567", "email": "an@example.com" },
    "checkedInAt": null, "checkedInBy": null,
    "cancelledAt": "2026-11-28T02:00:00.000Z", "cancelledBy": "ADMIN", "cancelReason": "Sân 1 hỏng lưới",
    "cancelledByUser": { "name": "Quản lý Demo" },
    "cancellable": false,
    "recurring": { "id": 12, "index": 3, "weeks": 8, "dayOfWeek": 2, "startTime": "18:00", "endTime": "19:30",
                   "cancellableCount": 6, "cancellableFrom": "2026-11-24", "cancellableTo": "2026-12-29" } }
  ```
  `checkedInBy` / `cancelledByUser`: chỉ `{ name }`, **không** id tài khoản (như staff T3). `cancellable = adminCancelPolicy(row, now)` (web hiện nút; máy chủ vẫn quyết định khi `POST`). `cancellableFrom/To`: ngày VN, `null` khi `cancellableCount = 0`. `meta: { serverTime }`.
- **Lỗi:** 400 id sai dạng, 401, 403, 404 `NOT_FOUND`.

### 2.5 `POST /api/admin/bookings/:id/cancel` (US-03)

- **Middleware:** (router) → `validate(idParamSchema, "params")` → `validate(cancelBodySchema)` → controller.
- **Service** `cancelBookingAsAdmin({ bookingId, adminId, reason, now })` trong `bookings/booking.cancel.service.ts` – tách lõi dùng chung với khách (ADR-0009, BR-07):
  ```ts
  // Bảng chính sách theo actor (TypeScript bắt buộc đủ mọi kind):
  CUSTOMER: scope { userId },  startAt: { gte: now + 24h }, noticeMs 24h, data { cancelledBy: CUSTOMER }
  ADMIN:    scope {},           startAt: { gt: now },        noticeMs 0,   data { cancelledBy: ADMIN, cancelReason, cancelledById: adminId }
  ```
  1. **Một câu ghi**, autocommit, chỉ cột của `bookings`, theo khoá chính:
     `UPDATE bookings SET status='CANCELLED', cancelled_at=?, cancelled_by='ADMIN', cancel_reason=?, cancelled_by_id=?, updated_at=? WHERE id=? AND status IN ('PENDING','CONFIRMED') AND start_at > ?`
     – `EXPLAIN`: `key = PRIMARY`, rows 1. Không JOIN, không khoá `courts` / `users`; `cancelled_by_id` không khoá ngoại nên không xin khoá S trên `users`. Không lọc `isActive` của sân / cụm (BR-05).
  2. `count = 1` → đọc lại chi tiết (2.4) → **200** `{ data: AdminBookingDetail, meta }`.
  3. `count = 0` → đọc lại `{ status, startAt }` theo khoá chính → `classifyCancelFailure(row, now, 0)`; nhánh không phân loại được → 409 + `console.warn` chỉ `bookingId`.
  - `cancelBooking` của khách giữ nguyên chữ ký và hành vi (test my-account chạy lại không sửa).
- **Lỗi** (thứ tự BR-07, tên chốt):

| HTTP | `error.code` | Khi nào | Thông báo hiển thị |
| --- | --- | --- | --- |
| 400 | `BAD_REQUEST` | id sai dạng; `reason` thiếu / sai | "Lý do huỷ cần từ 5 đến 300 ký tự" |
| 401 / 403 | `UNAUTHORIZED` / `FORBIDDEN` | chưa đăng nhập / không phải ADMIN | chuyển `/login` / "Bạn không có quyền xem trang này" |
| 404 | `NOT_FOUND` | đơn không tồn tại | "Không tìm thấy đơn" |
| 409 | `BOOKING_ALREADY_CANCELLED` | đã huỷ (kể cả vừa bị khách / Quản lý khác huỷ) | "Đơn này đã được huỷ trước đó" |
| 422 | `BOOKING_NOT_CANCELLABLE` | `CHECKED_IN` hoặc `startAt ≤ now` | "Đơn này không thể huỷ" |
| 503 | `SERVER_BUSY` | chờ khoá dòng > 5 s (errorHandler có sẵn) | "Không huỷ được đơn, vui lòng thử lại" |

```mermaid
sequenceDiagram
    participant C as Client (Quản lý)
    participant A as API
    participant D as MySQL
    C->>A: POST /api/admin/bookings/123/cancel { reason }
    A->>A: requireAuth, requireRole(ADMIN), validate (400 nếu sai)
    A->>D: UPDATE bookings SET status=CANCELLED, cancelled_by=ADMIN, cancel_reason, cancelled_by_id<br/>WHERE id=123 AND status IN (PENDING, CONFIRMED) AND start_at > now  (autocommit, khoá X 1 dòng theo PK)
    alt 1 dòng đổi
        A->>D: SELECT chi tiết đơn + tên người (≤ 3 câu)
        A-->>C: 200 { data: chi tiết, meta }
    else 0 dòng
        A->>D: SELECT status, start_at FROM bookings WHERE id=123
        alt không có dòng
            A-->>C: 404 NOT_FOUND
        else CANCELLED (khách / Quản lý khác thắng)
            A-->>C: 409 BOOKING_ALREADY_CANCELLED
        else CHECKED_IN (nhân viên thắng) hoặc start_at ≤ now
            A-->>C: 422 BOOKING_NOT_CANCELLABLE
        end
    end
```

### 2.6 `POST /api/admin/recurring-bookings/:id/cancel` (US-04)

- **Middleware:** như 2.5. **Service** `cancelRecurringAsAdmin({ recurringId, adminId, reason, now })` – tách lõi của `cancelRecurring` (recurring-booking 2.7) theo cùng bảng chính sách actor:
  1. Đọc thường: `recurringBooking.findUnique({ where: { id }, select: { bookings: { select: { id, status, startAt } } } })`. Không có → **404 `NOT_FOUND`** "Không tìm thấy chuỗi định kỳ".
  2. `candidateIds` = buổi có `adminCancelPolicy` đúng. Rỗng → **422 `NOTHING_TO_CANCEL`** "Chuỗi không còn buổi nào huỷ được" (câu ngắn cho Quản lý; khách giữ câu cũ kèm "24 giờ").
  3. **Một câu** `updateMany({ where: { id: { in: candidateIds }, recurringId, status: { in: CANCELLABLE_STATUSES }, startAt: { gt: now } }, data: { …ADMIN } })` – theo **khoá chính** (≤ 12 dòng), không theo `recurring_id` (tránh next-key lock trên index phụ, như bước 7). Điều kiện trạng thái trong `WHERE`: buổi vừa bị khách huỷ lẻ / vừa check-in giữa bước 1 và 3 tự bị loại, mỗi buổi chỉ đổi một lần (AC-04.3).
  4. `count = 0` → 422 `NOTHING_TO_CANCEL`. Ngược lại **200** `{ data: { recurringId, cancelledCount: count }, meta }` – `cancelledCount` là số **thực sự** bị huỷ (có thể nhỏ hơn số trong hộp xác nhận).
- Dòng `recurring_bookings` không đổi; trạng thái chuỗi vẫn suy ra (recurring-booking BR-08). Hạn mức 3 chuỗi trả lại khi chuỗi không còn buổi chưa huỷ chưa kết thúc – buổi **đang diễn ra** (đã bắt đầu, chưa kết thúc) vẫn giữ chuỗi "đang hoạt động" tới khi kết thúc (TL-15).

```mermaid
sequenceDiagram
    participant C as Client (Quản lý)
    participant A as API
    participant D as MySQL
    C->>A: POST /api/admin/recurring-bookings/12/cancel { reason }
    A->>D: SELECT id, status, start_at các buổi của chuỗi 12 (đọc thường)
    alt chuỗi không tồn tại
        A-->>C: 404 NOT_FOUND
    else không buổi nào PENDING/CONFIRMED và start_at > now
        A-->>C: 422 NOTHING_TO_CANCEL
    else có buổi huỷ được
        A->>D: UPDATE bookings SET … WHERE id IN (…) AND recurring_id=12<br/>AND status IN (PENDING, CONFIRMED) AND start_at > now (một câu, autocommit)
        alt 0 dòng (song song đã huỷ / check-in hết)
            A-->>C: 422 NOTHING_TO_CANCEL
        else n dòng
            A-->>C: 200 { recurringId: 12, cancelledCount: n }
        end
    end
```

### 2.7 `GET /api/admin/calendar` (US-05)

- **Service** `getAdminCalendar({ venueId, week }, now)`:
  1. `weekStart = weekStartOf(week ?? vietnamDateString(now))`, `weekRange(weekStart)` → `[00:00 VN Thứ Hai, 00:00 VN Thứ Hai tuần sau)` dạng UTC `[Q13]`. Không giới hạn tuần quá khứ / tương lai `[Q15]`.
  2. Cụm + sân con trong một câu (như `getStaffSchedule` bước 1, không `venueScopeWhere`): `venue.findUnique({ where: { id: venueId }, select: { id, slug, name, isActive, openTime, closeTime, courts { id, name, isActive, sport } } })`. Không có → **404 `VENUE_NOT_FOUND`**. Cụm ngừng → vẫn 200 (BR-01).
  3. Đơn chưa huỷ có `startAt` trong tuần: `courtId IN (…)`, `status IN HOLDING_STATUSES`, `select: staffBookingSelect`, sắp `startAt, id` `[Q16]`. Đơn **không vượt nửa đêm** (ADR-0004): đơn 22:00–24:00 Chủ Nhật có `startAt` trong tuần nên thuộc tuần đó, `endTime = "24:00"`.
  4. Tên người check-in: `loadCheckerNames` (export từ `staff.service`).
  5. `buildCourts` (sân đang hoạt động + sân ngừng có đơn trong tuần, BR-10), `gridBounds` trên mọi đơn của tuần, `summarize` + `totalAmount` = Σ `totalPrice` (cộng `Prisma.Decimal`, trả chuỗi) `[Q16]`.
  - Số câu cố định: venue (+ courts, sports theo lô) + bookings (+ users, recurring theo lô) + 0–1 câu tên → **≤ 7 câu**.
- **200:**
  ```json
  { "data": { "weekStart": "2026-11-23", "days": ["2026-11-23", "…", "2026-11-29"],
      "venue": { "id": 2, "slug": "cum-abc", "name": "Cụm ABC", "isActive": true, "openTime": "06:00", "closeTime": "23:00" },
      "slotMinutes": 30, "gridStart": "06:00", "gridEnd": "23:00",
      "summary": { "total": 41, "checkedIn": 12, "totalAmount": "15300000" },
      "courts": [ { "id": 5, "name": "Sân 1", "isActive": true, "sport": { "id": 2, "name": "Pickleball" },
                    "bookings": [ /* StaffBookingItem của staff-schedule 2.3 */ ] } ] },
    "meta": { "serverTime": "…" } }
  ```
  Item dùng **nguyên** `StaffBookingItem` (họ tên + số điện thoại, không email; có `checkIn` không dùng) – TL-10. Web tự suy ngày VN của đơn từ `startAt`.
- **Lỗi:** 400 (`venueId` thiếu / sai, `week` sai định dạng / không có thật), 401, 403, 404 `VENUE_NOT_FOUND`.

### 2.8 Sửa `GET /api/me/bookings` `[Q4]`

`myBookingSelect` thêm `cancelledBy`, `cancelReason`; `MyBookingView` thêm `cancelledBy: "CUSTOMER" | "ADMIN" | null` và `cancelReason: string | null` (**chỉ** trả khi `cancelledBy = ADMIN`, còn lại `null`). Không trả `cancelledById` / tên Quản lý cho khách. Test danh sách khoá của my-account (TC-015) cập nhật hai khoá mới. Response `POST /api/me/bookings/:id/cancel` cũng có hai khoá (cùng view).

### 2.9 Cấu trúc module và test

`api/src/modules/admin-bookings/`: `adminBookings.routes.ts` (3 router: `adminBookingRouter` → `/api/admin/bookings`, `adminRecurringRouter` → `/api/admin/recurring-bookings`, `adminCalendarRouter` → `/api/admin/calendar`; mỗi router `use(noStore, requireAuth, requireRole(ADMIN))`), `adminBookings.controller.ts`, `adminBookings.service.ts` (list, detail, cancel wrappers), `adminCalendar.service.ts`, `adminBookings.schema.ts`, `adminBookings.view.ts`. Lõi huỷ nằm ở `bookings/` và `recurring/` (không import ngược `admin-bookings`).

Test bắt buộc ngoài test đơn vị / tích hợp từng route (danh sách đầy đủ do QA viết):
- **Đồng thời** (`adminBookings.concurrency.int.test.ts`, `Promise.all`): (1) Quản lý huỷ + khách huỷ cùng đơn → đúng 1 thành công, bên kia 409; (2) Quản lý huỷ + nhân viên check-in → 1 thắng, Quản lý thua nhận 422 / nhân viên thua nhận 409; (3) 2 Quản lý → 200 + 409; (4) huỷ chuỗi + khách huỷ một buổi → mỗi buổi `CANCELLED` một lần, `cancelledCount` + 1 = số buổi đổi; (5) **tất định**: một transaction giữ `SELECT … FROM courts … FOR UPDATE` và `SELECT … FROM users WHERE id = <admin> FOR UPDATE` → lệnh huỷ hộ vẫn xong ngay (chứng minh không xin khoá sân / người dùng).
- `information_schema.KEY_COLUMN_USAGE`: không có khoá ngoại trên `cancelled_by_id`. Log query: huỷ hộ là đúng một `UPDATE … WHERE id = …` không subquery.
- Hạn mức: sau huỷ hộ, khách đang đủ 10 đơn đặt thêm được; khách đủ 3 chuỗi, chuỗi bị huỷ hết → tạo chuỗi mới được.
- Ngày VN: lọc `from = to = 2026-11-23` lấy đơn `startAt` 00:00:00.000 VN, bỏ 23:59:59.999 VN hôm trước; tuần lấy Chủ Nhật 23:59:59.999 VN, bỏ Thứ Hai tuần sau 00:00 – chạy cả `TZ=America/New_York`.

### 2.10 Kết quả hiện thực BE (2026-11-23)

**Mutation test bằng tay (TC-085, BE-11)** – mỗi đột biến áp tạm vào code (riêng (6) áp lên DB test), chạy các file test liên quan, hoàn tác bằng `git checkout`. Cả 13 đột biến đều làm test đỏ:

| # | Đột biến | Test đỏ |
| --- | --- | --- |
| 1 | Bỏ `status IN (PENDING, CONFIRMED)` khỏi điều kiện huỷ của Quản lý (bảng chính sách ADMIN – dùng chung cho huỷ một đơn và huỷ chuỗi) | TC-032 (CHECKED_IN, CANCELLED thành 200), TC-033 (c)(d)(e), TC-065 (thường + tất định), TC-066 (thường + 2 thứ tự), TC-067, TC-068 (a)(b)(c), TC-069 – 15 test |
| 2 | Bỏ `start_at > now` | TC-031 (= startAt, +1 ms), TC-032 (đang diễn ra, đã qua) |
| 3 | `gt` → `gte` | TC-031 (`now = startAt` phải `422`) |
| 4 | Huỷ hộ áp 24 giờ như khách (câu `UPDATE` + `adminCancelPolicy`) | TC-030, TC-031 (−1 ms), TC-024, TC-080 |
| 5 | Bỏ điều kiện `status` khỏi `updateMany` chuỗi | TC-068 (a)(b)(c), TC-069 (a)(b) |
| 6 | Khoá ngoại tạm `cancelled_by_id → users` (`ON DELETE SET NULL`, trên DB test) | TC-070 tất định (huỷ hộ chờ khoá dòng `users`), TC-075 |
| 7 | Trước câu huỷ hộ, mở transaction `SELECT … FROM courts … FOR UPDATE` | TC-070 tất định, TC-076 (log có `FOR UPDATE` / `BEGIN`), TC-065 tất định |
| 8 | Lấy `cancelledById` từ body (schema nhận thêm trường) | TC-030, TC-063 |
| 9 | `vnDateRange` dùng nửa đêm UTC | TC-008 (cả 2 `TZ`), TC-001, TC-012, TC-081 |
| 10 | Thêm `email` vào `adminBookingSelect` | TC-078 (log SQL đọc `email`). Response vẫn không lộ email vì `toAdminBookingItem` chỉ map `{ name, phone }` nên TC-002 không đỏ (như staff-schedule mutation (9)) |
| 11 | Bỏ `requireRole(ADMIN)` ở `adminCalendarRouter` | TC-061 |
| 12 | `page` vượt kẹp về trang cuối | TC-012 |
| 13 | `/api/me/bookings` trả `cancelReason` cả khi `CUSTOMER` | TC-090 |

**SQL / EXPLAIN đo được (MySQL 8.4.13, có dữ liệu nền 2.400 đơn + `ANALYZE TABLE`):**
- Migration `20261123081439_admin_booking_cancel`: Prisma sinh đúng 2 `ADD COLUMN` (`cancel_reason VARCHAR(300) NULL`, `cancelled_by_id INTEGER NULL`) + 1 `CREATE INDEX bookings_start_at_idx`; không khoá ngoại, không sửa tay (chỉ thêm chú thích đầu file). Khoá ngoại của `bookings` vẫn đúng 3 (court, user, recurring).
- Huỷ hộ: `SELECT users` (requireAuth) → `UPDATE bookings SET … WHERE id = ? AND status IN (?, ?) AND start_at > ?` (không `user_id`, không JOIN / subquery, không `BEGIN` / `FOR UPDATE`) → 7 câu `SELECT` đọc lại chi tiết. `EXPLAIN UPDATE`: `type = range`, `key = PRIMARY`, `ref = const`, `rows = 1`. Lỗi: `UPDATE` (0 dòng) + 1 `SELECT status, start_at`.
- Huỷ chuỗi: `SELECT recurring_bookings` + `SELECT bookings` (Prisma nạp buổi theo lô, đọc thường) → 1 `UPDATE … WHERE id IN (…) AND recurring_id = ? AND status IN (…) AND start_at > ?`. `EXPLAIN`: `type = range`, `key = PRIMARY` (không dùng index `recurring_id`), `rows = 6`.
- Danh sách mọi cụm theo ngày: `type = range`, `key = bookings_start_at_idx`, `Using index condition`, **không filesort** (cả `start_desc`: `Backward index scan`). Theo cụm: optimizer chọn `bookings_start_at_idx` (`range`, `Using where`) – `type ≠ ALL`. Theo `id`: `const`. Theo `recurringId`: `ref` trên `bookings_recurring_id_fkey` + filesort (≤ 12 dòng).
- Lịch tuần: `type = range`, `key = bookings_court_id_start_at_end_at_status_idx`, `Using index condition; Using filesort` (sắp `start_at, id` qua nhiều sân, ≤ vài trăm dòng một tuần).

**Lệch so với thiết kế:**
- **Số câu SQL** (cùng nguyên nhân staff-schedule 2.8: Prisma 7 không bật `relationJoins`, mỗi quan hệ lồng là một câu `IN (…)` theo lô): danh sách **7 câu** (count + bookings + courts + sports + venues + users + recurring_bookings), **8** khi có `venueId` – đúng giới hạn ≤ 8. Chi tiết **6 câu** (đơn lẻ, không người) thay vì "≤ 3"; + 1 câu tên người, + 1 câu `aggregate` khi thuộc chuỗi. Huỷ hộ thành công: `UPDATE` + 7 câu đọc lại. Lịch: 6 câu (+ 1 tên người check-in) ≤ 7. Số câu **cố định**, không phụ thuộc số dòng – TC-078, TC-079 kiểm đúng điều này.
- **Zod 4 `.min` / `.max` của chuỗi đếm theo ký tự Unicode (code point)**, không theo `.length`: `"🏸".length = 2` nhưng `z.string().max(1)` vẫn nhận. Q-QA-04 chốt đếm `.length` (UTF-16) nên `reasonSchema` kiểm độ dài bằng `.refine(s => s.length …)` thay cho `.min/.max`. **FE-1 phải làm giống** (`lib/validation/admin-bookings.ts`), nếu không parity TC-106 lệch ở emoji ngoài BMP. Ô `q` vẫn dùng `.min(2).max(100)` của Zod (Q-QA-08 không chốt cách đếm; web dùng cùng Zod nên vẫn khớp).
- **Ví dụ emoji của TC-034 / TC-106:** `"⚽"` (U+26BD) nằm trong BMP nên `.length = 1`, không phải 2 – "150 `⚽` = 300 đơn vị UTF-16" không đúng. Test API dùng `"🏸"` (U+1F3F8, `.length = 2`) cho đúng ý ca biên (150 → 200, 151 → 400, `"abc🏸"` → `.length 5`), thêm ca `"⚽" × 300` → 200. QA nên sửa ví dụ trong test-cases.md.
- Ký tự ẩn trong lý do (`\u0000`, ZWSP, RLO) → 400 trường `reason` với câu **"Lý do huỷ chứa ký tự không hợp lệ"** (design không ghi câu; câu chung "5 đến 300 ký tự" dành cho thiếu / sai kiểu / ngắn / dài). Web dùng cùng câu.
- Câu lỗi tham số khác (design không ghi): `status` "Trạng thái không hợp lệ", `sort` "Sắp xếp không hợp lệ", `page` "Trang không hợp lệ", `q` sai kiểu (mảng) "Từ khoá tìm kiếm không hợp lệ", id "Mã không hợp lệ" (`positiveIntId`). Không có body ở route huỷ → coi như `{}` để lỗi nằm ở trường `reason`.
- `rangeDays`, `resolveRange` (điền mặc định `from` / `to`) nằm ở `adminBookings.view.ts`; schema import `rangeDays`.
- Lõi huỷ: thay vì hai hàm riêng, `booking.cancel.service.ts` có `cancelRuleOf(actor, now)` (bảng chính sách CUSTOMER / ADMIN, `switch` đủ mọi `kind`) dùng chung cho `cancelBooking`, `cancelBookingAsAdmin` và cả lõi `cancelSeries` của `recurring.cancel.service.ts` (`cancelRecurring`, `cancelRecurringAsAdmin`). `CancelActorInput` thành union `{ kind: "CUSTOMER"; userId } | { kind: "ADMIN"; userId; reason }`; chữ ký `cancelBooking` / `cancelRecurring` của khách giữ nguyên, toàn bộ test my-account / recurring cũ pass không sửa (trừ danh sách khoá TC-015 theo 2.8: `ITEM_KEYS` thêm `cancelReason`, `cancelledBy`; từ cấm `cancelledBy` đổi thành `cancelledById`). `cancelBookingAsAdmin` trả `void`, `admin-bookings` tự đọc lại chi tiết.
- TC-008 / TC-052 lọc thêm `venueId` của một cụm riêng để cô lập dữ liệu (cùng ngày với các nhóm test khác); ca (c) của TC-052 (`startAt` 23:59:59.999 VN) kết thúc đúng 24:00 – dữ liệu dài 30 phút sẽ vượt nửa đêm, trái ADR-0004, làm `gridEnd` thành `24:29`.
- TC-039 kiểm bằng `vi.mock` `config/env` (đặt `DEMO_READONLY_EMAILS` chứa email một Quản lý test): `PATCH /api/me` → 403 chứng minh guard đang bật, còn huỷ hộ / huỷ chuỗi → 200.
- TC-004 chốt hành vi collation thật (TL-6): `"duc"` **không** khớp "Đức" (`utf8mb4_unicode_ci` coi "đ" là chữ riêng); "nguyen van an", "NGUYỄN", "đức" khớp.
- Postman: thư mục tên **"Quản lý – Đơn đặt sân"** (theo yêu cầu điều phối; BE-12 / TC-140 ghi "Admin – Đơn đặt sân" – lệnh newman dùng `--folder "Quản lý – Đơn đặt sân"`). Chưa chạy newman trên máy (TC-140 thủ công).
- Seed: dùng chuỗi 4 tuần sẵn có của `khach2` (staff-schedule) cho demo huỷ chuỗi – chỉ được tạo khi seed chạy trong 08:00 – 19:00 giờ VN (ngoài khung, chuỗi bị bỏ và Postman bỏ qua 3 request chuỗi kèm ghi chú).

### 2.11 Sửa sau review bảo mật và QA (2026-11-24)

Chủ dự án duyệt phương án PM ngày 2026-11-23 (progress.md "Quyết định sau review"). **Thay một phần Q18 / TL-14**: tài khoản Quản lý demo vẫn dùng được mọi màn hình, nhưng không thấy liên hệ và không huỷ được đơn của khách thật.

**Định nghĩa**
- *Người xem demo*: email trong `DEMO_READONLY_EMAILS` (đã có từ my-account M1). Biến rỗng (máy dev, test, bản không công khai) → không che, không chặn, **không thêm câu SQL nào**.
- *Tài khoản seed*: **danh sách cố định** `SEED_ACCOUNT_EMAILS` (`api/src/lib/seedAccounts.ts`: `admin@`, `staff@`, `customer@`, `khach2@demo.local`). Không chọn "email đuôi `@demo.local`" vì đăng ký không chặn đuôi đó – ai cũng tạo được `x@demo.local` và được coi là dữ liệu mẫu. Bốn email đã tồn tại sau khi seed (email unique) nên không ai chiếm được. `prisma/seed.ts` tự kiểm mọi tài khoản nó tạo đều có trong danh sách.
- `lib/loadDemoViewer.ts` `loadDemoViewer(viewerId)` (kiểu và hàm thuần ở `lib/demoViewer.ts`, để schema / view không kéo theo env – test parity web nạp schema API): **một câu** `users WHERE id = viewer OR email IN (seed)` → `{ isDemo, seedUserIds }`; `hidesContactOf(viewer, userId)` = `isDemo && userId ∉ seedUserIds`.

**C-1 – che liên hệ** (`GET /api/admin/bookings`, `/:id`, `/api/admin/calendar`, và cả `/api/staff/venues/:slug/schedule`, `POST /api/staff/bookings/:id/check-in` của bước 8 – cùng hàm, gọn nên làm luôn)
- `maskEmail`: giữ ký tự đầu + tên miền: `nguyen.an@gmail.com` → `n***@gmail.com`. `maskPhone`: giữ 2 số đầu, 2 số cuối, che phần giữa theo độ dài: `0901234512` → `09******12`; < 6 ký tự → che hết; `null` giữ `null`. Họ tên **không** che (đối chiếu đơn cần tên; tên một mình ít nhạy cảm hơn liên hệ).
- **Shape mới cho web** – `customer` LUÔN có `contactMasked: boolean`:
  - danh sách, lịch tuần, lịch nhân viên (`StaffBookingItem`): `customer: { name, phone, contactMasked }`;
  - chi tiết: `customer: { name, phone, email, contactMasked }`.
  - `contactMasked: true` → `phone` / `email` là chuỗi **đã che** chỉ để hiển thị: web **không** tạo link `tel:` / `mailto:`, không định dạng lại SĐT (`formatPhone` sẽ làm hỏng chuỗi có `*`), nên hiện kèm chú thích "Đã ẩn trên bản demo".
- `select` đọc thêm `bookings.user_id` (chỉ để so với `seedUserIds`, **không** trả về client). Không đọc thêm email ở danh sách / lịch (TL-13 giữ nguyên).
- **Tìm `q` của người xem demo**: họ tên khớp mọi khách; email / SĐT **chỉ** khớp tài khoản seed (`user: { OR: [name, { id IN seed, OR: [email, phone] }] }`). Lý do: nếu email / SĐT khách thật vẫn khớp, gõ dần từng ký tự rồi xem đơn nào còn lại là dò ra liên hệ đã che; họ tên vốn hiện đủ nên tìm theo tên không lộ thêm gì. Vẫn tìm được "khach2" (email seed) để demo bộ lọc.

**TB-1 – huỷ hộ của Quản lý demo**
- `cancelAsAdmin` / `cancelSeriesAsAdmin`: người huỷ là demo → đọc `user_id` của đơn / chuỗi theo khoá chính (đọc thường, chủ đơn không đổi được) → không phải tài khoản seed → **403 `DEMO_ACCOUNT_READONLY`** "Tài khoản demo không được huỷ đơn này" (dùng lại mã của my-account M1; `demoAccountReadonly(message)` chuyển sang `lib/errors.ts`). Không tồn tại → bỏ qua, lõi huỷ trả `404` như cũ. Người huỷ không phải demo → không thêm câu SQL (TC-076 giữ đúng "một câu UPDATE").
- Thứ tự lỗi: `400` (validate) → `404` → `403 DEMO_ACCOUNT_READONLY` → `409` / `422`.
- **Rate limit riêng** (`adminBookings.rateLimit.ts`): 30 lần / 15 phút / **tài khoản**, khoá `admin-cancel:user:<id>`, **một bộ đếm chung** cho 2 route huỷ (một đơn + chuỗi), gắn sau `requireRole(ADMIN)` (khách / nhân viên bị 403 trước, không tốn lượt của ai), trước `validate` (body sai cũng bị đếm); đếm mọi kết quả. Vượt → `429 TOO_MANY_REQUESTS` "Bạn huỷ đơn quá nhiều lần, vui lòng thử lại sau 15 phút". Router dựng qua `createAdminBookingRouters({ cancelLimiter })` để test 429.

**Lý do huỷ (BUG-02, review T-3, BUG-03)** – áp ở `reasonSchema` API và `web/src/lib/validation/admin-bookings.ts` (parity TC-106):
1. `normalizeReason` rồi 5..300 theo `.length` (như cũ) → "Lý do huỷ cần từ 5 đến 300 ký tự".
2. `/\p{C}|\p{M}{4,}/u` → "Lý do huỷ chứa ký tự không hợp lệ": `\p{C}` = Cc, Cf (như cũ) **+ Cs** (surrogate lẻ – MySQL lưu thành U+FFFD, khác chuỗi đã kiểm), **Co** (vùng dùng riêng), **Cn** (chưa gán, noncharacter U+FFFF); từ 4 dấu kết hợp liên tiếp ("Zalgo"). Sau NFC tiếng Việt không còn dấu kết hợp; emoji có tối đa 2 (U+FE0F + U+20E3) nên mức 4 an toàn. Lưu ý: `\p{Cn}` theo bảng Unicode của engine JS – ký tự mới hơn bản Unicode của Node / trình duyệt bị coi là "chưa gán" (chấp nhận).
3. **Quyết định**: mức tối thiểu 5 đếm theo `.length` **không tính dấu kết hợp** (`"abcd"` + 1 dấu có `.length` 5 nhưng chỉ hiện 4 chữ → lỗi độ dài). Mức tối đa 300 vẫn đếm cả dấu (khớp `VARCHAR(300)` và bộ đếm "n/300").
- BUG-03: `cancelBodySchema` coi mọi body không phải object (kể cả `[]`) là `{}` → `details.field = "reason"`.

**Refactor theo code review**: `collapseText` (NFC + trim + gộp khoảng trắng) thay hai hàm trùng `normalizeSearch` / `normalizeReason` (giữ hai tên làm bí danh, api `lib/zodText.ts` và web); `loadUserNames(ids)` vào `api/src/lib/userNames.ts`, dùng chung cho staff và admin-bookings – `adminCalendar.service` không còn import `staff.service`.

**Chưa làm ở đợt này (ngoài phạm vi API)**: web chưa dùng `contactMasked` (bỏ link `tel:` / `mailto:`, không `formatPhone` chuỗi đã che) và chưa có câu cho `403 DEMO_ACCOUNT_READONLY` / `429` trong hộp huỷ (hiện `403` → `router.refresh()` theo design 4.4) – cần task FE. T-1 (`Referrer-Policy: same-origin` cho `/admin`) thuộc web. requirements.md BR-14 / Q18 cần BA cập nhật theo quyết định này.

## 3. Database

Migration **`admin_booking_cancel`** (Prisma sinh, kiểm SQL trước khi chạy):

```sql
ALTER TABLE `bookings` ADD COLUMN `cancel_reason` VARCHAR(300) NULL,
                       ADD COLUMN `cancelled_by_id` INTEGER NULL;
CREATE INDEX `bookings_start_at_idx` ON `bookings`(`start_at`);
```

`schema.prisma` (model `Booking`):
```prisma
cancelReason  String? @map("cancel_reason") @db.VarChar(300) // lý do Quản lý huỷ hộ (BR-06); null khi khách tự huỷ
cancelledById Int?    @map("cancelled_by_id")                // id Quản lý huỷ hộ; KHÔNG khoá ngoại (ADR-0009) [Q17]
@@index([startAt])                                           // danh sách đơn của Quản lý: lọc ngày mọi cụm + ORDER BY start_at
```
- Enum `CancelActor` đã có `ADMIN` – **không** đổi. Khách tự huỷ: `cancelled_by_id = NULL`, `cancel_reason = NULL` (TL-8). Đơn đã huỷ trước bước này giữ `NULL` (BR-08).
- **Vì sao `cancelled_by_id` không khoá ngoại** (cùng lý do `checked_in_by_id`): ghi cột khoá ngoại làm InnoDB kiểm dòng cha → khoá S trên `users` trong lúc giữ khoá X dòng `bookings` – chiều `bookings → users` ngược thứ tự `courts → venues / sports → users → bookings`; nếu sau này xoá Quản lý với `ON DELETE SET NULL` thì MySQL cập nhật `bookings` từ phía `users` – ngược hẳn chiều huỷ, nguy cơ deadlock. Cái mất: DB không bảo đảm id còn tồn tại → tên tra bằng một câu `IN`, id mồ côi hiện "bởi Quản lý" không tên. Không lưu tên snapshot.
- **Index `start_at`**: chỉ thêm khoá phụ cho câu đọc; huỷ / check-in không đổi `start_at` nên không chạm index này; đặt sân `INSERT` thêm một mục index (không có câu khoá nào quét index này) → không đổi thứ tự khoá.

| Truy vấn | Index dự kiến (`EXPLAIN`) | Ghi chú |
| --- | --- | --- |
| Danh sách, mọi cụm, khoảng ngày, `ORDER BY start_at, id LIMIT 20` | `bookings_start_at_idx` (`range`, không filesort; khoá phụ InnoDB kèm `id`) | `status`, khách lọc sau; `count` quét đúng khoảng ngày |
| Danh sách theo cụm / sân | `bookings(court_id, start_at, end_at, status)` (`range` mỗi sân) hoặc `start_at` – optimizer chọn | test chỉ kiểm `type ≠ ALL` |
| Theo `id` | PRIMARY | `const` |
| Theo `recurringId` | index ngầm khoá ngoại `recurring_id` | ≤ 12 dòng |
| Tìm khách `LIKE '%…%'` | quét `users` (không dùng được index) | chấp nhận ở quy mô demo (TL-6) |
| Lịch tuần | `bookings(court_id, start_at, end_at, status)` | như lịch nhân viên |
| Huỷ hộ / huỷ chuỗi | PRIMARY | không đổi so với bước 6, 7 |

```mermaid
erDiagram
    users ||--o{ bookings : "đặt (user_id)"
    courts ||--o{ bookings : "được đặt (court_id)"
    venues ||--o{ courts : "có"
    sports ||--o{ courts : "môn"
    recurring_bookings |o--o{ bookings : "sinh (recurring_id)"
    users ||--o{ recurring_bookings : "đặt chuỗi"
    users |o..o{ bookings : "cancelled_by_id, checked_in_by_id (KHÔNG khoá ngoại)"
    bookings {
        int id PK
        int user_id FK
        int court_id FK
        datetime start_at "UTC, index mới bookings_start_at_idx"
        datetime end_at
        decimal total_price "DECIMAL(12,0)"
        enum status "PENDING CONFIRMED CHECKED_IN CANCELLED"
        datetime cancelled_at
        enum cancelled_by "CUSTOMER ADMIN"
        varchar cancel_reason "MỚI, 300, NULL"
        int cancelled_by_id "MỚI, NULL, không FK"
        datetime checked_in_at
        int checked_in_by_id "không FK"
        int recurring_id FK
        datetime created_at
    }
    users {
        int id PK
        varchar email
        varchar name
        varchar phone
        enum role
    }
    recurring_bookings {
        int id PK
        int user_id FK
        int court_id FK
        int day_of_week
        char start_time
        char end_time
        date start_date
        int weeks
    }
    courts {
        int id PK
        int venue_id FK
        int sport_id FK
        varchar name
        boolean is_active
    }
    venues {
        int id PK
        varchar slug
        varchar name
        boolean is_active
    }
```

**Seed** (`seedBookings.ts`): thêm 2 đơn `CANCELLED` bởi `ADMIN` (`cancelled_by_id` = `admin@demo.local`, `cancel_reason` "Sân bảo trì lưới"): một đơn tương lai của `customer@demo.local` (demo Q4 ở "Đơn của tôi"), một đơn đã qua. Bảo đảm còn một chuỗi của `khach2@demo.local` có ≥ 2 buổi tương lai để demo huỷ chuỗi (dùng chuỗi có sẵn của staff-schedule nếu thoả). Không thêm tài khoản.

## 4. Frontend

| Màn hình | Đường dẫn | Server / Client | API dùng | Figma | Ghi chú |
| --- | --- | --- | --- | --- | --- |
| Đơn đặt sân | `/admin/bookings?from&to&venueId&courtId&status&q&id&recurringId&sort&page&bookingId` | `page.tsx` server `requireArea("/admin/bookings")` (layout `/admin` có `AreaGate` + `privateMetadata` noindex, `force-dynamic`); nội dung client | list, detail, cancel, cancel series; `GET /api/admin/venues`, `/:id` cho ô chọn | **Không** | `metadata.title` "Đơn đặt sân"; một `h1` |
| Lịch tổng | `/admin/calendar?venueId&week&day&bookingId` | như trên, `requireArea("/admin/calendar")` | calendar, detail, cancel, cancel series; `GET /api/admin/venues?status=active` | **Không** | `metadata.title` "Lịch tổng"; một `h1` |
| Đơn của tôi (sửa nhỏ) | `/account/bookings?tab=cancelled` | có sẵn | `GET /api/me/bookings` | Không | thẻ đơn huỷ hộ ghi "Sân đã huỷ đơn này: <lý do>" `[Q4]` |

Code: `web/src/features/admin-bookings/` – `types.ts`, `api.ts`, `errors.ts`, `search-params.ts`, `calendar.ts` (thuần), `components/`. Menu admin đã có link `/admin/bookings`, `/admin/calendar` (admin-nav).

### 4.1 `/admin/bookings` (mobile 375 px trước)

- **URL là nguồn trạng thái** (`search-params.ts`, như `my-bookings`): `parseAdminBookingsParams` lọc **mềm** – tham số sai (ngày sai hoặc ngoài 2000–2099, `status=abc`, `page=0`, lặp) → bỏ tham số đó, dùng mặc định (AC-01.3); khoảng ngược / > 92 ngày trên URL → bỏ cả `from`, `to`; chỉ có `to` → giữ, API tự lấy `from = to − 6`. Vì API nghiêm cả khi có `id` / `recurringId` (Q-QA-01), web **luôn** lọc mềm trước khi gọi API nên không bao giờ gửi tham số sai kèm `id`. `adminBookingsHref(params)` không ghi giá trị mặc định. Đổi bộ lọc / sắp xếp → `page` về 1 (`router.push`); mở / đóng chi tiết chỉ đổi `bookingId` (`router.replace`, `scroll: false`).
- **Bố cục:** `h1` "Đơn đặt sân" → hàng công cụ: nút "Bộ lọc" (điện thoại, kèm số bộ lọc đang bật, mở `Sheet` đáy) / form bộ lọc nằm ngang (≥ 1024 px) → dòng "57 đơn · 23/11/2026 – 29/11/2026" + chọn sắp xếp "Giờ bắt đầu ↑ / ↓" → danh sách → `Pagination` (dùng lại của my-bookings, `hrefFor`).
- **Form bộ lọc** (React Hook Form + Zod, `lib/validation/admin-bookings.ts`, cùng câu lỗi 2.1; chép **cùng logic** `normalizeSearch`, `normalizeReason`, khoảng ngày 2000–2099 của API – test web dùng cùng bảng ca biên với BE-4): "Từ ngày", "Đến ngày" (`input type=date`), "Cụm sân" (`useVenueList({ status: "all", pageSize: 50 })`, cụm ngừng ghi "(Ngừng hoạt động)"), "Sân" (`useVenue(venueId)` → `courts`; `disabled` khi chưa chọn cụm; đổi cụm xoá sân), "Trạng thái" (Tất cả + 4 nhãn tiếng Việt), "Khách" (họ tên, email, số điện thoại; trim + gộp khoảng trắng trước khi kiểm 2–100 và trước khi ghi `q` lên URL – Q-QA-08), "Mã đơn" (số; có giá trị → các ô khác mờ kèm chú thích "Tìm theo mã đơn bỏ qua các bộ lọc khác"). Nút "Áp dụng", "Xoá bộ lọc". Lỗi dưới từng ô, không gửi (AC-01.4). Mọi input có `label`, cao 44 px.
- **Danh sách:** < 1024 px thẻ (`booking-list-card`): "#123 · Thứ Bảy, 28/11/2026", "18:00 – 19:30", "Cụm ABC – Sân 1 – Pickleball", "Nguyễn Văn An · 0901 234 567", `450.000 ₫`, nhãn trạng thái (`BOOKING_STATUS` của my-bookings: chữ + icon), nhãn "Định kỳ 3/8"; cả thẻ là `<button>` mở chi tiết. ≥ 1024 px bảng (`<table>` có `<th scope>`), mỗi dòng có nút "Xem". Focus khi đóng chi tiết: xem 4.3 (Q-QA-06).
- `?recurringId=12` → dải thông báo "Đang xem các buổi của chuỗi định kỳ #12" + "Bỏ lọc chuỗi".

### 4.2 `/admin/calendar`

- **Chọn cụm:** `useVenueList({ status: "active", pageSize: 50 })` (API sắp tên A→Z). `venueId` trên URL hợp lệ → dùng (kể cả cụm ngừng); không có / sai → cụm đầu tiên, `router.replace` `[Q12]`. Không có cụm nào → "Chưa có cụm sân" + link `/admin/venues`. API trả 404 → về cụm mặc định + toast "Không tìm thấy cụm sân".
- **Tuần:** `week` hợp lệ → `weekStartOf` (Thứ Hai); sai → tuần này `[Q15]`. Nút "Tuần trước", "Tuần này", "Tuần sau" (icon + chữ, 44 px), nhãn "23/11 – 29/11/2026" (`formatWeekRange` mới trong `lib/format.ts`). "Tuần này" theo `serverTime` (`useServerNow`), không theo đồng hồ máy.
- **Tóm tắt** (`week-summary`): "41 đơn · Đã nhận sân 12 · Tạm tính 15.300.000 ₫" kèm chú thích "Chưa phải doanh thu" `[Q16]`.
- **≥ 1024 px – bảng tuần** (`week-table`): hàng = sân con (tên + môn, nhãn "Ngừng hoạt động"), cột = 7 ngày ("T2 23/11"), cột hôm nay tô nền + `aria-current="date"`; mỗi ô liệt kê khối `<button>` "18:00 – 19:30 · Nguyễn Văn An" + nhãn trạng thái chữ, sắp theo giờ. Hàng tiêu đề và cột sân dính khi cuộn.
- **< 1024 px – ngày + lưới** `[Q14]`: dải 7 nút ngày (`day-strip`, `role="tablist"` không bắt buộc – dùng nhóm nút có `aria-pressed`), mặc định hôm nay nếu thuộc tuần, ngược lại Thứ Hai; ngày chọn ghi `?day=` (sai / ngoài tuần → mặc định). Bên dưới là **`ScheduleGrid` của staff-schedule dùng lại nguyên** với dữ liệu `toDaySchedule(calendar, day)` (hàm thuần: lọc đơn của ngày VN, giữ `gridStart/End` của tuần); vạch giờ hiện tại chỉ hiện khi ngày chọn là hôm nay.
- Bấm khối đơn (cả hai bố cục) → `?bookingId=` mở cùng bảng chi tiết 4.3.

### 4.3 Bảng chi tiết và huỷ (dùng chung hai trang)

- `booking-detail-sheet.tsx`: `Sheet` (`side="bottom"` < 768 px, `"right"` từ 768 px), đọc `?bookingId=`; id sai dạng → không gọi API, hiện "Không tìm thấy đơn" (AC-02.3). Nội dung: "Đơn #123", trạng thái, cụm – sân – môn, ngày giờ, `450.000 ₫`; Khách: họ tên, số điện thoại (`tel:`, `formatPhone`), email (`mailto:`); Định kỳ: "Định kỳ #12 · Buổi 3/8 · Thứ Ba hằng tuần, 18:00 – 19:30" + link "Xem các buổi của chuỗi" → `/admin/bookings?recurringId=12`; Lịch sử (`history.ts` thuần): "Đặt lúc 10:15 20/11/2026", "Nhận sân lúc 17:52 28/11/2026 bởi Trần Thị B" (không tên → bỏ "bởi …"), "Huỷ lúc … bởi Khách" / "bởi Quản lý Nguyễn Văn Quản – Lý do: …" / không tên → "bởi Quản lý".
- **Đóng sheet → focus** (Q-QA-06): về phần tử mở đơn đó trên trang (thẻ `<button>` / nút "Xem" / khối đơn trên lịch, tìm bằng `data-booking-id`) nếu còn trong DOM; không có (mở thẳng từ URL, đơn không nằm trong trang hiện tại, sau huỷ danh sách đổi) → focus `h1` của trang (`tabIndex={-1}`).
- Nút **"Huỷ đơn"** chỉ khi `cancellable`; nút **"Huỷ các buổi còn lại của chuỗi"** hiện khi `recurring.cancellableCount > 0`, **kể cả** khi buổi đang xem đã huỷ hoặc đã qua (Q-QA-07) – điều kiện độc lập với `cancellable`.
- `cancel-booking-dialog.tsx` (`AlertDialog`): "Huỷ đơn #123 của Nguyễn Văn An?", sân + giờ, `textarea` có `label` "Lý do huỷ" + bộ đếm "n/300" với `n = normalizeReason(value).length` (cùng cách đếm với API, Q-QA-04; xuống dòng gõ vào được nhưng gửi đi và lưu là một dòng) + gợi ý "Khách sẽ thấy lý do này trong Đơn của tôi" (TL-7); nút "Huỷ đơn" (destructive) / "Giữ lại" (focus mặc định, `Esc`). Đang gửi: "Đang huỷ…", nút khoá, `useRef` chống gửi 2 lần; lỗi mạng / 5xx → "Không huỷ được đơn, vui lòng thử lại", giữ nội dung ô (AC-03.5).
- `cancel-series-dialog.tsx`: "Huỷ chuỗi định kỳ #12?", "Sẽ huỷ 6 buổi (24/11/2026 – 29/12/2026)" (từ `cancellableCount/From/To`), cùng ô lý do. Thành công → toast "Đã huỷ {cancelledCount} buổi của chuỗi #12" (số thực tế từ API).
- **Sau khi huỷ** (thành công hoặc 404 / 409 / 422): `invalidateQueries(["admin-bookings"])` (danh sách, chi tiết, lịch) để chi tiết và lịch tải lại; toast "Đã huỷ đơn #123".

### 4.4 Dữ liệu, trạng thái, thông báo

| Hook (`api.ts`) | Key | Ghi chú |
| --- | --- | --- |
| `useAdminBookings(params)` | `["admin-bookings", "list", params]` | `placeholderData: keepPreviousData` khi đổi trang (giữ bảng, hiện thanh tải mảnh) |
| `useAdminBooking(id)` | `["admin-bookings", "detail", id]` | `enabled` khi id hợp lệ |
| `useAdminCalendar(venueId, week)` | `["admin-bookings", "calendar", venueId, week]` | không `keepPreviousData` khi đổi cụm (tránh nhìn nhầm) |
| `useCancelBooking()`, `useCancelSeries()` | mutation | xem 4.3 |

401 → `/login?next=<URL hiện tại kèm bộ lọc>` (`use-auth-redirect` của my-bookings, AC-01.6); 403 → `router.refresh()` để `AreaGate` hiện "Không có quyền".

| Trạng thái | `/admin/bookings` | `/admin/calendar` |
| --- | --- | --- |
| Đang tải | skeleton 5 thẻ / 8 dòng bảng | skeleton tóm tắt + lưới |
| Lỗi | "Không tải được danh sách đơn" + "Thử lại" | "Không tải được lịch" + "Thử lại" |
| Rỗng | "Không có đơn nào phù hợp bộ lọc" + "Xoá bộ lọc"; trang vượt → "Trang này không có đơn" + "Về trang 1" | cụm không sân: "Cụm sân này chưa có sân con"; tuần trống: lưới trống + "Tuần này chưa có đơn nào ở cụm này"; không cụm: "Chưa có cụm sân" + link |
| Có dữ liệu | danh sách + phân trang | tóm tắt + bảng tuần / lưới ngày |
| Chi tiết | skeleton trong sheet; lỗi "Không tải được chi tiết đơn" + "Thử lại"; 404 "Không tìm thấy đơn" | như bên trái |

Thông báo theo `error.code` (`errors.ts`): `BOOKING_NOT_CANCELLABLE` "Đơn này không thể huỷ"; `BOOKING_ALREADY_CANCELLED` "Đơn này đã được huỷ trước đó"; `NOTHING_TO_CANCEL` "Chuỗi không còn buổi nào huỷ được"; `NOT_FOUND` "Không tìm thấy đơn" (huỷ chuỗi: "Không tìm thấy chuỗi định kỳ"); `VENUE_NOT_FOUND` "Không tìm thấy cụm sân"; `BAD_REQUEST` câu theo trường từ `details`; `FORBIDDEN` "Bạn không có quyền xem trang này"; mạng / 5xx / 503 / 429 "Không tải được …" / "Không huỷ được đơn, vui lòng thử lại".

### 4.5 "Đơn của tôi" `[Q4]`

`features/my-bookings/types.ts` thêm `cancelledBy`, `cancelReason`. `booking-card.tsx`: đơn `CANCELLED` với `cancelledBy = "ADMIN"` → dưới "Đã huỷ lúc …" thêm "Sân đã huỷ đơn này: Sân 1 hỏng lưới" (không lý do → "Sân đã huỷ đơn này"). Lý do hiển thị dạng văn bản (React tự escape), cắt 2 dòng có nút "Xem thêm".

### 4.6 Kết quả hiện thực FE (2026-11-23)

Màn hình: `web/src/app/admin/bookings/page.tsx`, `web/src/app/admin/calendar/page.tsx`; code trong `web/src/features/admin-bookings/`; "Đơn của tôi" sửa `features/my-bookings` (`components/admin-cancel-note.tsx`). Menu admin mở 2 mục "Đơn đặt sân", "Lịch tổng" (trước đó là "Sắp có" – mục 4 ghi "đã có link" là chưa đúng).

**Kiểm tra:** `npm run lint`, `npm run typecheck`, `npm test` (1.559 test, trong đó admin-bookings 121 + parity TC-106 40 ca, chạy cả `TZ=America/New_York`), `npm run build` đều pass. Thử thật trên Chrome (playwright-core + axe-core, API `PORT=6900`, `next start -p 5500`) ở 375 px và 1280 px: 75/75 kiểm tra pass – một `h1`, `title`, `noindex`, không cuộn ngang, vùng chạm ≥ 44 px (375), Sheet bộ lọc từ đáy, sheet chi tiết đáy / phải, focus khi đóng (về phần tử đã mở / `h1`), huỷ hộ đầu cuối (Giữ lại không gửi, lý do 3 ký tự bị chặn, bấm đúp 1 request, lịch sử "bởi Quản lý … – Lý do: …", khách thấy "Sân đã huỷ đơn này: …"), huỷ chuỗi (toast đúng số buổi), lịch tuần / dải ngày, tuần sau / tuần này / `week=abc`, customer → "Không có quyền", chưa đăng nhập → `/login?next=` giữ bộ lọc, `TZ=America/New_York` vẫn theo giờ VN; axe 0 lỗi critical / serious ở mọi màn hình kể cả khi Sheet / hộp mở.

**Khác thiết kế:**
- Đổi bộ lọc / sắp xếp / trang / tuần / cụm ghi URL bằng `history.pushState`, mở / đóng chi tiết và ngày (`?day`) bằng `replaceState` (thay `router.push` / `router.replace`) – cùng cách `my-bookings`: Next đồng bộ `useSearchParams`, Back vẫn quay lại, server không render lại trang `force-dynamic` (không gọi `/api/auth/me` mỗi lần bấm).
- Lịch: thiếu / sai `?week` → gọi API không kèm `week` (API lấy tuần này theo giờ máy chủ), rồi ghi `weekStart` lên URL (dữ liệu chép sang key tuần cụ thể, `staleTime` lịch 10 giây để không tải lại; huỷ vẫn invalidate ngay). Trang chờ danh sách cụm rồi mới gọi lịch. Cụm trên URL không có trong danh sách "đang hoạt động" (cụm ngừng) vẫn xem được, ô chọn thêm một mục "<tên> (Ngừng hoạt động)".
- `parseAdminBookingsParams`: chỉ có `to` → điền `from = to − 6` (TC-100), trừ khi kết quả trước 2000-01-01 (để web không gửi ngày ngoài khoảng, API vẫn tự lùi được).
- Ô "Khách" toàn khoảng trắng trong form → lỗi "Nhập ít nhất 2 ký tự" (giống API, parity TC-106); ô trống mới là "không lọc".
- "Mã đơn" có giá trị: các ô khác "mờ" bằng nền xám + nhãn màu phụ, **không** dùng `opacity` (axe báo tương phản 3,69:1 < 4,5:1). Ô vẫn sửa được và vẫn được kiểm tra (API kiểm mọi tham số, Q-QA-01).
- Lỗi 400 `details.reason` khi huỷ (ví dụ "Lý do huỷ chứa ký tự không hợp lệ") hiện dưới ô lý do; `403` khi huỷ → đóng hộp + `router.refresh()`. Sau huỷ thành công / 404 / 409 / 422 ngoài `["admin-bookings"]` còn invalidate `["staff"]` và lưới giờ trống công khai trong bộ nhớ.
- Nút xác nhận của hộp huỷ chuỗi ghi "Huỷ các buổi" (design không ghi chữ); hộp thêm dòng "Buổi đã bắt đầu, đã nhận sân hoặc đã huỷ giữ nguyên.".
- Sheet chi tiết giữ mở sau khi huỷ (tải lại, hiện "Đã huỷ" + lịch sử); hộp đóng → focus về nút đã mở hộp, nút biến mất → khung sheet.
- Dải ngày: tên đọc được bắt đầu bằng chữ đang hiện "T2 23, Thứ Hai, 23/11/2026, hôm nay" (axe `label-content-name-mismatch` nếu dùng `aria-label`). Cột hôm nay của bảng tuần: chấm màu + chữ ẩn ", hôm nay" (chữ "(hôm nay)" bị cắt ở 1280 px).
- "Xem thêm" của lý do trong "Đơn của tôi" hiện khi lý do > 90 ký tự (ước lượng 2 dòng ở 375 px, không đo DOM).
- Test web không dùng MSW (dự án chưa có): mock `fetch` như các chức năng trước. `api.test.tsx` (không phải `.ts`) vì có JSX.

**TC chưa thử được / thử một phần:** TC-123 (chặn từng mã lỗi 401 / 403 / 429 / 503 / mất mạng trên trình duyệt thật – đã có test component cho 400 / 401 / 403 / 404 / 409 / 422 / mạng, chưa chặn route trên Chrome); TC-127 bàn phím đầy đủ (đã thử Enter mở chi tiết, Esc sheet / hộp, focus trả về; chưa Tab hết bộ lọc / lịch tuần bằng tay); TC-128 `page.clock` lệch giờ (đã thử `timezoneId` New York, "Tuần này" theo `serverTime` có test component); TC-121 phần sang trang 2 / sắp giảm trên dữ liệu seed (có test component, seed chỉ 10–11 đơn / tuần nên không có trang 2).

**Sửa theo review (2026-11-24, sau 2.11):**
- **C-1 `contactMasked`:** `customer` của danh sách, chi tiết, lịch tuần và `StaffBookingItem` (cả `features/staff-schedule`) thêm `contactMasked: boolean`. `true` → SĐT / email hiện nguyên văn kèm chú thích nhỏ "Đã ẩn trên bản demo", không link `tel:` / `mailto:`, không qua `formatPhone`. Dùng chung `components/contact/customer-contact.tsx` (`PhoneContact`, `EmailContact`) và `displayPhone(phone, masked)` trong `lib/format.ts`. Thẻ / bảng danh sách hiện "Khách thật · 09******67" (không chú thích, giữ một dòng).
- **TB-1 lỗi huỷ:** `403 DEMO_ACCOUNT_READONLY` → "Tài khoản demo không được huỷ đơn này"; `429 TOO_MANY_REQUESTS` → "Bạn huỷ đơn quá nhiều lần, vui lòng thử lại sau 15 phút". Cả hai hiện trong hộp (như lỗi tạm thời), giữ lý do, không `router.refresh()`, không tải lại dữ liệu. `403 FORBIDDEN` giữ như cũ (đóng hộp + refresh). Lỗi 429 khi **đọc** vẫn dùng câu chung.
- **BUG-01:** bảng chi tiết bỏ qua mọi yêu cầu đóng (`onOpenChange(false)`) khi hộp huỷ đang mở hoặc vừa bấm mở (cờ `useRef` bật đồng bộ trong `onClick`, đồng bộ lại theo state sau commit). Esc lọt tới lớp của bảng (`onEscapeKeyDown`) → bảng tự đóng hộp, trừ khi đang gửi (`useIsMutating` với `ADMIN_CANCEL_MUTATION_KEY` chung của 2 mutation huỷ). Không lồng hộp vào `SheetContent`: lớp Radix dùng chung một danh sách toàn cục nên lồng cũng không đổi thứ tự lớp. Test: bấm "Huỷ đơn" + Tab + Tab + Esc liên tiếp; Esc trước khi hộp kịp vẽ (ca này fail trước khi sửa); huỷ chuỗi.
- **Lịch tổng:** `use-calendar-url-state.ts` (đọc URL, cụm, tuần, ngày, đồng bộ URL, 404, điều hướng) + `components/calendar-toolbar.tsx` (ô chọn cụm + tuần); `admin-calendar-page.tsx` chỉ ghép giao diện. Cụm 404 mà không còn cụm nào khác để về (cụm đầu danh sách chính là cụm 404) → toast + "Không tải được lịch / Không tìm thấy cụm sân" + "Thử lại" thay vì skeleton mãi. Ô chọn cụm chỉ lấy 50 cụm đang hoạt động (giới hạn `pageSize` của API, TL-3); cụm khác vẫn mở được qua `?venueId=`.
- **Dọn code:** bỏ `as` ở form bộ lọc (`status: z.union([z.literal(""), z.enum(BOOKING_STATUSES)])`, giá trị lạ → "Trạng thái không hợp lệ", thêm ca parity TC-106) và ô sắp xếp (`isSort` export từ `search-params.ts`); xoá `pickWeek` (không dùng) và test; `week-table` nhóm đơn theo sân + ngày một lần bằng `useMemo`; hộp lý do dùng giá trị đã parse của `zodResolver` (`CancelReasonFormOutput`), bỏ `parse` lặp.
- **T-1:** `next.config.ts` `headers()` → `Referrer-Policy: same-origin` cho `/admin/:path*` (khớp cả `/admin`); danh sách ở `lib/security-headers.ts` có test. Thử `next start`: `/admin`, `/admin/bookings`, `/admin/calendar?...` có header, `/` không. Trước đó `next.config.ts` chưa có `headers()` nên không có header nào khác phải giữ.
- **Kiểm tra:** `npm run lint`, `npm run typecheck`, `npm test` (94 file / 1.589 test), `npm run build` pass. Chưa thử lại trên trình duyệt với tài khoản demo (`DEMO_READONLY_EMAILS`) – TC-150..TC-153 phía web chỉ có test component.

## 5. Rủi ro và cách xử lý

| Rủi ro | Cách xử lý |
| --- | --- |
| Quản lý huỷ đồng thời với khách huỷ / nhân viên check-in / Quản lý khác | Một `UPDATE` có điều kiện trạng thái trong `WHERE`, khoá X một dòng theo khoá chính; bên thua 0 dòng → đọc lại → 409 / 422; test đồng thời 5 ca (2.9) |
| Đảo thứ tự khoá, huỷ hộ phải chờ đặt sân | Không khoá `courts` / `users`, không JOIN; `cancelled_by_id` không khoá ngoại; huỷ chuỗi theo khoá chính; test tất định giữ khoá sân + người dùng |
| Huỷ nhầm đơn đã bắt đầu / đã check-in | `start_at > now` và `status IN (PENDING, CONFIRMED)` trong câu ghi (máy chủ quyết định), web chỉ gợi ý; giờ máy chủ, so tới mili giây |
| Phân quyền | 3 router đều `requireAuth` + `requireRole(ADMIN)` trước `validate`; test 401 / 403 cho từng route với CUSTOMER và STAFF (nhân viên **không** dùng API này, BR-01). Không có IDOR theo chủ đơn vì Quản lý thấy mọi đơn – nhưng vẫn không nhận `userId` / `cancelledBy` / `status` từ request |
| Lộ dữ liệu cá nhân (email, số điện thoại) | Email chỉ ở chi tiết; không trả id tài khoản người check-in / huỷ, `passwordHash`, `tokenVersion` (test danh sách khoá); `no-store` mọi response; khách chỉ thấy lý do, không thấy tên Quản lý |
| Lý do huỷ chứa nội dung xấu / ký tự ẩn | NFC, gộp khoảng trắng, chặn `\p{Cc}`/`\p{Cf}`, 5–300; hiển thị văn bản thuần (không `dangerouslySetInnerHTML`); không log lý do |
| Tìm khách chậm (`LIKE '%…%'` quét `users`) / dò dữ liệu | Tối thiểu 2 ký tự, `escapeLike`; chỉ ADMIN; rate limit chung; quy mô demo nhỏ. Lớn hơn → FULLTEXT / cột tìm kiếm (ngoài bản 1) |
| Múi giờ: ngày / tuần lệch ở biên nửa đêm | `vnDateRange`, `weekRange` thuần UTC + giờ VN, test biên 00:00 / 23:59:59.999 VN với `TZ=America/New_York`; web lấy "hôm nay", "tuần này" từ `serverTime` |
| Đơn kết thúc nửa đêm hiện sai ngày | Đơn không vượt nửa đêm (ADR-0004); lọc theo `startAt`; `endTime = "24:00"` |
| Tiền | `Decimal` cộng bằng `Prisma.Decimal`, trả chuỗi; web `formatVnd`; ghi rõ "Tạm tính, chưa phải doanh thu" |
| Danh sách lớn | Phân trang 20 ở API + giao diện; khoảng ≤ 92 ngày; index `start_at`; số câu SQL cố định |
| Tài khoản Quản lý demo huỷ đơn của nhau trên bản công khai `[Q18]` | ~~Chấp nhận~~ **Thay một phần 2026-11-24 (TB-1):** Quản lý demo chỉ huỷ hộ đơn / chuỗi của tài khoản seed (403 với khách thật) + rate limit 30 / 15 phút / tài khoản; người lạ dùng mật khẩu demo công khai không thấy liên hệ khách thật (C-1) – mục 2.11 |
| Lưới công khai ISR chưa thấy khung trống ngay | Chấp nhận tới hết `revalidate` (ADR-0006, BR-11); trang đặt sân / báo giá vẫn kiểm DB thật |

## 6. Danh sách task

### Backend
- [x] BE-1 Migration `admin_booking_cancel` (2 cột + index `start_at`) + `schema.prisma` + `npx prisma generate`; test: không khoá ngoại trên `cancelled_by_id`, có index `bookings_start_at_idx`
- [x] BE-2 `booking.cancel.rules.ts`: `adminCancelPolicy`, `classifyCancelFailure(…, noticeMs)` + unit test (biên mili giây, nhánh ADMIN không có `CANCEL_DEADLINE_PASSED`)
- [x] BE-3 Tách lõi huỷ theo bảng chính sách actor: `booking.cancel.service.ts` (`cancelBookingAsAdmin`) và `recurring.cancel.service.ts` (`cancelRecurringAsAdmin`, câu `NOTHING_TO_CANCEL` cho Quản lý); toàn bộ test my-account / recurring cũ pass không sửa
- [x] BE-4 `adminBookings.schema.ts` + unit test (mặc định ngày, 92 ngày, `to < from`, `courtId` thiếu `venueId`, `q` 1 ký tự, `q` có khoảng trắng thừa / chỉ khoảng trắng, chỉ có `to`, `id` kèm tham số sai → 400, ngày 1999-12-31 / 2100-01-01 → 400, `reason` khoảng trắng / xuống dòng / ký tự ẩn / 4 / 301 ký tự sau NFC, `week`)
- [x] BE-5 `adminBookings.view.ts` (`vnDateRange`, `rangeDays`, `weekStartOf`, `weekRange`, `customerSearch`, `toAdminBookingItem`, `toAdminBookingDetail`) + unit test chạy `TZ=America/New_York`; export `loadCheckerNames` từ `staff.service`
- [x] BE-6 `GET /api/admin/bookings` + 3 router + mount `app.ts` + test tích hợp (từng bộ lọc, ưu tiên `id` > `recurringId` > ngày, `+84…` / `84xxxxxxxxx` → `0…`, `8412` giữ nguyên, `%` / `_` được thoát, chữ không dấu khớp có dấu, trang vượt → rỗng, sắp tăng / giảm cùng giờ theo id, danh sách khoá, ≤ 8 câu SQL, EXPLAIN không `ALL`, 401 / 403 STAFF / CUSTOMER)
- [x] BE-7 `GET /api/admin/bookings/:id` + test (lịch sử, id mồ côi, khối chuỗi + số buổi huỷ được, email có mặt, không id người)
- [x] BE-8 `POST /bookings/:id/cancel` + `POST /recurring-bookings/:id/cancel` + test (mọi mã lỗi với `now` giả, huỷ < 24 giờ được, cụm ngừng vẫn huỷ, hạn mức 10 đơn / 3 chuỗi trả lại, log một `UPDATE` theo PK)
- [x] BE-9 `GET /api/admin/calendar` + test (tuần Thứ Hai, `week` giữa tuần → lùi, biên Chủ Nhật 23:59:59.999 / Thứ Hai 00:00 VN, sân ngừng có / không đơn, `24:00`, `totalAmount` Decimal, 404 cụm, ≤ 7 câu)
- [x] BE-10 `GET /api/me/bookings` thêm `cancelledBy`, `cancelReason` (chỉ khi ADMIN) + sửa test danh sách khoá
- [x] BE-11 `adminBookings.concurrency.int.test.ts` 5 ca (2.9) + mutation test bằng tay (bỏ điều kiện `status` / `start_at` khỏi `WHERE` → test phải đỏ); ghi kết quả vào mục 2.10 (mới)
- [x] BE-12 Postman thư mục "Admin – Đơn đặt sân" (đăng nhập admin, danh sách mặc định / lọc / theo mã, chi tiết, huỷ, huỷ lại 409, huỷ chuỗi, lịch tuần, khách 403) + `docs/api/README.md`; seed (mục 3)
- [x] BE-13 `npm run lint`, `npm run typecheck`, `npm test` toàn bộ API

### Frontend
- [x] FE-1 `types.ts`, `api.ts` (5 hook), `errors.ts`, `lib/validation/admin-bookings.ts` + test
- [x] FE-2 `search-params.ts` (lọc mềm, href, về trang 1) + `calendar.ts` (`weekStartOf`, `weekDays`, `pickDay`, `toDaySchedule`, `pickVenueId`) + `history.ts` + `lib/format.ts` `formatWeekRange` – test thuần, `TZ=America/New_York`
- [x] FE-3 `app/admin/bookings/page.tsx` + trang danh sách: form bộ lọc (Sheet trên điện thoại), thẻ / bảng, sắp xếp, phân trang, dải lọc chuỗi, 4 trạng thái
- [x] FE-4 `booking-detail-sheet` theo `?bookingId=` (dùng chung), lịch sử, link chuỗi, 404 / lỗi / tải
- [x] FE-5 `cancel-booking-dialog`, `cancel-series-dialog`: lý do bắt buộc + bộ đếm, chống bấm 2 lần, giữ nội dung khi lỗi, xử lý mã lỗi, invalidate + toast; test component
- [x] FE-6 `app/admin/calendar/page.tsx`: chọn cụm, điều hướng tuần, tóm tắt, `week-table` (≥ 1024 px), `day-strip` + `ScheduleGrid` (< 1024 px), 4 trạng thái + không cụm / không sân
- [x] FE-7 "Đơn của tôi": ghi chú "Sân đã huỷ đơn này: …" + test `booking-card`
- [x] FE-8 Kiểm tay 375 px / 1024 px, bàn phím (Tab, Enter, `Esc`, focus trả về), một `h1`, vùng chạm 44 px; `npm run lint`, `npm run typecheck`, `npm run build`, test web

## 7. Quyết định kiến trúc

- **Không ADR mới** (TL-9): huỷ hộ là trường hợp đã dự liệu trong ADR-0009 ("huỷ hộ bước 9 dùng cùng hàm `cancelBooking` với `actor` khác"). Đã bổ sung vào ADR-0009 (đoạn "Bổ sung 2026-11-23"): điều kiện thời gian theo actor (khách ≥ 24 giờ, Quản lý `start_at > now`), và người huỷ cụ thể ghi vào cột `cancelled_by_id` **không khoá ngoại** (thay cho "nhật ký riêng" mà ADR gợi ý) – cùng cách với `checked_in_by_id` (ADR-0011).
- **Dùng lại:** [ADR-0009](../../adr/0009-doi-trang-thai-don-bang-update-co-dieu-kien.md), [ADR-0010](../../adr/0010-dat-dinh-ky-tat-ca-hoac-khong-va-gioi-han-chuoi.md) (trạng thái chuỗi suy ra, hạn mức chuỗi), [ADR-0011](../../adr/0011-phan-quyen-nhan-vien-theo-cum-san.md) (Quản lý thấy mọi cụm), [ADR-0004](../../adr/0004-gio-trong-ngay-hhmm-va-2400.md) (`24:00`), [ADR-0003](../../adr/0003-ngung-hoat-dong-thay-vi-xoa.md), [ADR-0006](../../adr/0006-trang-cong-khai-isr-va-du-lieu-tuoi.md).

## 8. Câu hỏi của Tech Lead (đã chốt)

**Chốt 2026-11-23:** chủ dự án duyệt toàn bộ TL-1..TL-17 theo đề xuất (TL-14: tài khoản Quản lý demo **được** huỷ hộ, không thêm guard). Q1–Q19 của requirements chốt theo đề xuất mặc định. TL-1, TL-16 cần BA phản ánh vào requirements.md.

- [x] **TL-1 – Tên tham số "Mã đơn" là `id`**, không phải `bookingId`: AC-02.3 đã dùng `?bookingId=` để mở bảng chi tiết, hai nghĩa trên cùng URL sẽ đụng nhau. Đề xuất đồng ý; BA sửa AC-01.2 / AC-01.3 ghi `?id=123`.
- [x] **TL-2 – Lịch tuần là `GET /api/admin/calendar?venueId=&week=`** (thay gợi ý `/api/admin/venues/:slug/calendar`): URL web dùng `venueId` (AC-05.3), route admin khác đều theo id số, router riêng không đụng `adminVenueRouter`. Đề xuất đồng ý.
- [x] **TL-3 – Ô chọn cụm / sân dùng lại `GET /api/admin/venues` (tối đa 50 cụm)** và `/:id`; quá 50 cụm chưa hỗ trợ ở bản 1. Đề xuất đồng ý.
- [x] **TL-4 – Trang vượt số trang trả rỗng** (theo BR-04), khác "Đơn của tôi" (kẹp về trang cuối). Đề xuất đồng ý.
- [x] **TL-5 – Thêm index `bookings(start_at)`** cho danh sách mọi cụm theo khoảng ngày + `ORDER BY start_at` (không index nào bắt đầu bằng `start_at`). Không ảnh hưởng thứ tự khoá. Đề xuất đồng ý.
- [x] **TL-6 – Tìm không dấu `[Q7]`:** collation `utf8mb4_unicode_ci` hiện có bỏ qua hoa thường và phần lớn dấu ("nguyen van an" khớp "Nguyễn Văn An"), nhưng **"d" có thể không khớp "đ"** (UCA coi "đ" là chữ riêng) – BE-6 viết test để chốt hành vi thật. Không thêm cột không dấu ở bản 1. Đề xuất đồng ý.
- [x] **TL-7 – Lý do huỷ là một dòng văn bản thuần** (gộp xuống dòng thành dấu cách) và hộp xác nhận nhắc "Khách sẽ thấy lý do này" (vì Q4 cho khách xem). Đề xuất đồng ý.
- [x] **TL-8 – Khách tự huỷ không ghi `cancelled_by_id`, `cancel_reason`** (để `NULL`; người huỷ là chủ đơn). Đề xuất đồng ý.
- [x] **TL-9 – Không ADR-0012; bổ sung đoạn vào ADR-0009** (mục 7) sau khi duyệt. Đề xuất đồng ý.
- [x] **TL-10 – Lịch tuần trả nguyên `StaffBookingItem`** (có trường `checkIn` không dùng, không email) để dùng lại `buildCourts` và `ScheduleGrid`; email chỉ ở chi tiết. Đề xuất đồng ý.
- [x] **TL-11 – Sắp xếp chỉ "Giờ bắt đầu tăng / giảm"**, chưa làm "Mới đặt nhất" `[Q6]`. Thêm sau chỉ là một giá trị `sort` mới. Đề xuất đồng ý.
- [x] **TL-12 – Gọi API với `courtId` mà không có `venueId` → 400** (giao diện đã khoá ô "Sân" khi chưa chọn cụm). Đề xuất đồng ý.
- [x] **TL-13 – Danh sách không trả email khách** (chỉ họ tên, số điện thoại); email ở chi tiết `[Q11]`. Đề xuất đồng ý.
- [x] **TL-14 – Tài khoản Quản lý demo được huỷ hộ `[Q18]`.** **Thay một phần 2026-11-24** (review bảo mật TB-1, chủ dự án duyệt): chỉ được huỷ hộ đơn / chuỗi của tài khoản seed – mục 2.11. Nội dung gốc: Nếu muốn chặn: dùng lại `createDemoReadonlyGuard` cho 2 route `POST` với câu "Tài khoản demo không được huỷ đơn" (~10 dòng). Đề xuất: được huỷ.
- [x] **TL-15 – Huỷ chuỗi bỏ qua buổi đang diễn ra**, nên chuỗi còn "đang hoạt động" (giữ hạn mức 3 chuỗi) tới khi buổi đó kết thúc – AC-04.4 hiểu theo nghĩa này. Đề xuất đồng ý.
- [x] **TL-16 – Ví dụ AC-04.1 lệch số:** "2 buổi đã qua, buổi 24/11, 5 buổi sau, 1 buổi đã huỷ lẻ" là 9 buổi cho chuỗi 8 tuần, và "Sẽ huỷ 6 buổi (24/11 – 29/12)" chỉ đúng khi không buổi nào trong 6 buổi đó đã huỷ. Đề xuất BA sửa: "2 buổi đã qua (1 trong đó đã huỷ lẻ), buổi 24/11 bắt đầu sau 3 giờ, 5 buổi sau" → sẽ huỷ 6 buổi.
- [x] **Q-QA-01..08 (QA, chốt 2026-11-23 theo đề xuất mặc định):** 01 có `id` / `recurringId` mà tham số khác sai → vẫn 400; 02 chỉ có `to` → `from = to − 6`; 03 chuẩn hoá số điện thoại chỉ khi `+84…` hoặc `^84\d{9}$`; 04 lý do đếm `.length` sau NFC + chuẩn hoá, cùng hàm API / web; 05 ngày 2000-01-01..2099-12-31; 06 đóng sheet → focus dòng của đơn, không có → `h1`; 07 nút huỷ chuỗi theo `cancellableCount > 0`; 08 `q` trim + gộp khoảng trắng trước khi kiểm 2–100.
- [x] **TL-17 – API nghiêm, web mềm:** `GET` gọi thẳng với tham số sai → 400 (BR-04); riêng `week` không phải Thứ Hai → API tự lùi về Thứ Hai (200, trả `weekStart`) như AC-05.3. Đề xuất đồng ý.
