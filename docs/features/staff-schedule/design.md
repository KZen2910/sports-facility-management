# Thiết kế: Lịch sân hôm nay và check-in (nhân viên)

- **Slug:** `staff-schedule`
- **Trạng thái:** Đã duyệt (2026-11-19; Q1–Q16 và TL-1..TL-13 chốt theo đề xuất)
- **Yêu cầu:** [requirements.md](requirements.md) (Q1–Q16 chưa chốt; thiết kế theo **đề xuất mặc định**, chỗ phụ thuộc ghi `[Qn]`)
- **Google Doc:** không dùng
- **Giao diện:** không vẽ Figma (`/staff` không thuộc 5 màn hình chính); bố cục mô tả ở mục 4
- **ADR mới:** [ADR-0011](../../adr/0011-phan-quyen-nhan-vien-theo-cum-san.md) (phân quyền nhân viên theo cụm sân: đọc DB mỗi request, cụm không được gán = 404, Quản lý thấy mọi cụm, câu ghi không JOIN bảng quyền)

## 1. Tóm tắt giải pháp

Module API mới `staff` (mount `/api/staff`, router chặn `noStore` → `requireAuth` → `requireRole(STAFF, ADMIN)`) với 3 route: **danh sách cụm được gán**, **lịch hôm nay của một cụm** (sân con × đơn chưa huỷ có `startAt` trong ngày VN, kèm họ tên + số điện thoại khách, nhãn "Định kỳ k/n", cửa sổ check-in từng đơn, tóm tắt `x/y`, `serverTime`) và **check-in**. Check-in theo ADR-0009: một câu đọc thường kiểm quyền theo cụm, rồi **một câu `UPDATE` có điều kiện theo khoá chính** (`status = CONFIRMED`, `start_at − 30' ≤ now < end_at`), 0 dòng → đọc lại để phân loại lỗi. Điều kiện cụm **không** JOIN vào câu `UPDATE` (JOIN / subquery làm InnoDB lấy khoá S trên `courts` / `staff_venues` – đảo thứ tự khoá, mục 2.4). Một migration thêm `bookings.checked_in_at`, `bookings.checked_in_by_id` (**không khoá ngoại**, như `cancelled_by`). Web: trang `/staff` thay `ComingSoon` bằng lưới giờ × sân (ô 30 phút, cột giờ dính, cuộn ngang trên 375 px), bảng chi tiết đơn (Sheet) với số điện thoại `tel:`, nút Check-in + hộp xác nhận, tự làm mới 60 giây.

## 2. API

Quy ước chung (như các module trước):
- Tiền là **chuỗi Decimal** (`"270000"`); thời điểm ISO UTC; ngày `yyyy-MM-dd` **giờ VN**; giờ trong ngày `HH:mm` giờ VN (`24:00` giữ nguyên, ADR-0004).
- Params qua `validate(schema, "params")`. Người check-in **luôn** là `req.user.id`; không route nào nhận body.
- `noStore` đầu router: mọi response (kể cả lỗi) `Cache-Control: no-store` – dữ liệu có số điện thoại khách.
- Vai trò kiểm ở middleware; **cụm được gán kiểm ở service, đọc DB mỗi request** (BR-01, AC-02.5) – không cache, không tin `?venue=` của web.

| Method | Đường dẫn | Quyền | Mô tả | User story |
| --- | --- | --- | --- | --- |
| GET | `/api/staff/venues` | `requireAuth` + `requireRole(STAFF, ADMIN)` | Cụm hiện trong ô chọn: STAFF theo `staff_venues`, ADMIN mọi cụm `[Q11]`; cụm ngừng chỉ hiện khi hôm nay còn đơn `[Q10]` | US-02 |
| GET | `/api/staff/venues/:slug/schedule` | như trên | Lịch hôm nay của cụm: sân con, đơn chưa huỷ, tóm tắt. Cụm không được gán → 404 `VENUE_NOT_FOUND` `[Q4]` | US-01, US-03 |
| POST | `/api/staff/bookings/:id/check-in` | như trên | Check-in một đơn (ADR-0009). Đơn ngoài cụm được gán → 404 `NOT_FOUND` | US-04, US-05 |

Rate limit: ~~chỉ giới hạn chung 300 / 15 phút / IP (TL-10)~~ → theo tài khoản, xem 2.8 "Sửa theo review" (T1).

### 2.1 Schema Zod (`api/src/modules/staff/staff.schema.ts`)

```ts
// Dùng lại, không định nghĩa mới:
export const staffScheduleParamSchema = slugParamSchema;            // browse.schema.ts: 3–100 ký tự, SLUG_PATTERN
export const checkInParamSchema = z.object({ id: positiveIntId });  // lib/commonSchemas: "abc", "0", "1.5", > INT → 400
```

Hằng số (`bookings/booking.checkin.rules.ts`): `CHECK_IN_OPENS_BEFORE_MINUTES = 30` `[Q2]`.

### 2.2 Hàm thuần

`api/src/modules/bookings/booking.checkin.rules.ts` (test `booking.checkin.rules.test.ts`, chạy cả `TZ=America/New_York`):

```ts
checkInWindow(startAt: Date, endAt: Date): { opensAt: Date; closesAt: Date }   // opensAt = startAt − 30', closesAt = endAt
latestCheckInStart(now): Date                                                   // now + 30' – cận của câu UPDATE: start_at <= now + 30', end_at > now (so tới mili giây)
classifyCheckInFailure(row: { status; startAt; endAt } | null, now): { error: AppError; unclassified: boolean }
//   null → 404 NOT_FOUND; CHECKED_IN → 409; CANCELLED → 409; PENDING → 422 NOT_CHECKINABLE;
//   now < opensAt → 422 TOO_EARLY (details.opensAt); now >= endAt → 422 TOO_LATE;
//   không rơi nhánh nào (CONFIRMED, trong cửa sổ – không thể xảy ra) → 409 ALREADY_CHECKED_IN + unclassified (service console.warn chỉ bookingId)
```

`api/src/modules/staff/staff.view.ts` (test `staff.view.test.ts`):

```ts
todayRange(now): { date: string; from: Date; to: Date }       // date = vietnamDateString(now); from = vietnamDayStartUtc(date); to = from + 24h
gridBounds(open, close, bookings): { start: number; end: number }
//   [Q9] mở rộng giờ mở cửa cho đủ đơn: start = min(open, phút VN nhỏ nhất của startAt), end = max(close, phút VN lớn nhất của endAt);
//   đơn luôn ở mốc 30 phút (booking schema) nên biên vẫn chia hết cho 30; endAt đúng nửa đêm → 1440 ("24:00")
toStaffBookingItem(row, checkerNames, now)                     // 2.3; recurring.index = sessionIndex(fromDbDate(startDate), startAt)
summarize(bookings): { total; checkedIn }                     // BR-11: total = mọi đơn trả về (đã lọc CANCELLED), checkedIn = CHECKED_IN
```

**Không dùng `buildCourtCells`** (TL-5): hàm đó trả trạng thái từng ô cho khách (`AVAILABLE` / `BOOKED` / `PAST` / `UNAVAILABLE`), không có mã đơn và không gộp ô theo đơn; lưới nhân viên cần **khối theo đơn**. API trả `gridStart` / `gridEnd` + mỗi đơn `startTime` / `endTime` giờ VN; web tự chia ô 30 phút (`SLOT_MINUTES`) và đặt khối. Dùng lại: `SLOT_MINUTES` (browse.calc), `minutesToHhmm` (pricing.calc), `hhmmToMinutes`, `toVietnamParts`, `vietnamDateString`, `vietnamDayStartUtc`, `sessionIndex`, `fromDbDate` (utils/time), `HOLDING_STATUSES`, cách sắp sân con `byCourtOrder` (browse.service – export ra, hoặc chuyển sang `lib/courtOrder.ts`).

### 2.3 `GET /api/staff/venues/:slug/schedule` (US-01, US-03)

- **Middleware:** (router) `noStore`, `requireAuth`, `requireRole(STAFF, ADMIN)` → `validate(staffScheduleParamSchema, "params")` → controller.
- **Service** `getStaffSchedule(user, slug, now)` – không transaction, không khoá, **3 câu** (+ 1 câu tên người check-in nếu có), không N+1:
  1. Cụm **và quyền trong cùng một câu**:
     ```ts
     prisma.venue.findFirst({
       where: { slug, ...venueScopeWhere(user) },   // STAFF: { staff: { some: { userId } } }; ADMIN: {}
       select: { id, slug, name, isActive, openTime, closeTime,
                 courts: { select: { id, name, isActive, sport: { select: { id, name } } } } },
     })
     ```
     Không có → **404 `VENUE_NOT_FOUND`** (cùng body cho "không tồn tại" và "không được gán", BR-01 `[Q4]`). Cụm ngừng hoạt động mà vẫn được gán → **200** (TL-6).
  2. Đơn hôm nay (`todayRange(now)`), chỉ khi cụm có sân:
     ```ts
     prisma.booking.findMany({
       where: { courtId: { in: courtIds }, status: { in: HOLDING_STATUSES },
                startAt: { gte: from, lt: to } },                                   // BR-02: theo startAt, ngày VN
       select: { id, courtId, startAt, endAt, totalPrice, status, checkedInAt, checkedInById,
                 user: { select: { name: true, phone: true } },                    // KHÔNG email (BR-04) [Q3]
                 recurring: { select: { weeks: true, startDate: true } } },
       orderBy: { startAt: "asc" },
     })
     ```
     `courtId IN (…)` (không lọc qua quan hệ `court.venueId`) để MySQL dùng `range` trên `bookings(court_id, start_at, end_at, status)`; `status` lọc trên index (ICP). Prisma tách `user` / `recurring` thành câu `IN (…)` theo lô – số câu cố định.
  3. Tên người check-in: `prisma.user.findMany({ where: { id: { in: checkerIds } }, select: { id, name } })` chỉ khi có đơn `CHECKED_IN`. Không có dòng (tài khoản đã xoá) → `checkedInBy: null`.
  - Sân hiện: sân **đang hoạt động** + sân **ngừng** có đơn hôm nay (BR-10 `[Q10]`), sắp `byCourtOrder`. Đơn của sân ngừng vẫn check-in được.
- **200:**
  ```json
  { "data": {
      "date": "2026-11-19",
      "venue": { "id": 2, "slug": "clb-pickleball-sao-mai", "name": "CLB Pickleball Sao Mai", "isActive": true,
                 "openTime": "06:00", "closeTime": "23:00" },
      "slotMinutes": 30, "gridStart": "06:00", "gridEnd": "23:00",
      "summary": { "total": 12, "checkedIn": 5 },
      "courts": [
        { "id": 5, "name": "Sân 1", "isActive": true, "sport": { "id": 2, "name": "Pickleball" },
          "bookings": [
            { "id": 101, "startAt": "2026-11-19T11:00:00.000Z", "endAt": "2026-11-19T12:30:00.000Z",
              "startTime": "18:00", "endTime": "19:30", "status": "CONFIRMED", "totalPrice": "270000",
              "customer": { "name": "Nguyễn Văn An", "phone": "0901234567" },
              "recurring": { "index": 3, "weeks": 8 },
              "checkIn": { "opensAt": "2026-11-19T10:30:00.000Z", "closesAt": "2026-11-19T12:30:00.000Z" },
              "checkedInAt": null, "checkedInBy": null } ] } ] },
    "meta": { "serverTime": "2026-11-19T10:45:00.000Z" } }
  ```
  - `customer.phone`: `null` khi khách chưa có số (AC-03.2). Không có `userId`, `email`, `recurringId`, `cancelledAt` (test so **danh sách khoá** của item).
  - `recurring`: `null` với đơn một lần `[Q16]`. `checkedInBy`: `{ name }` hoặc `null` (chỉ tên, **không** id tài khoản – review bảo mật T3).
  - `checkIn` luôn có (cả đơn đã check-in – web chỉ dùng khi `CONFIRMED`). Web quyết định nút bằng `checkIn` + `serverTime` (gợi ý); máy chủ quyết định khi `POST` (BR-05).
- **Lỗi:** 400 slug sai dạng, 401, 403 (CUSTOMER), 404 `VENUE_NOT_FOUND`.

### 2.4 `POST /api/staff/bookings/:id/check-in` (US-04, US-05)

- **Middleware:** (router) → `validate(checkInParamSchema, "params")` → controller. Không body.
- **Service** `checkInBooking({ bookingId, actor: { userId, role }, now })` (`bookings/booking.checkin.service.ts` – cạnh `cancelBooking`, đúng ghi chú ADR-0009):
  1. **Quyền theo cụm – câu đọc thường** (autocommit, consistent read, **không khoá**):
     ```ts
     prisma.booking.findFirst({
       where: { id: bookingId, ...(role === STAFF ? { court: { venue: { staff: { some: { userId } } } } } : {}) },
       select: { courtId: true },
     })
     ```
     Không có → **404 `NOT_FOUND`** "Không tìm thấy đơn" (không tồn tại = cụm không được gán, cùng body).
  2. **Một câu ghi có điều kiện** (autocommit, `updateMany` chỉ lọc cột của `bookings` → Prisma sinh đúng một `UPDATE`, kiểm bằng log query):
     ```ts
     prisma.booking.updateMany({
       where: { id: bookingId, courtId,                              // courtId của bước 1: phòng thủ chiều sâu
                status: BookingStatus.CONFIRMED,                     // BR-05, Q5: PENDING không check-in
                startAt: { lte: latestCheckInStart(now) },
                endAt: { gt: now } },                                // so tới mili giây
       data:  { status: BookingStatus.CHECKED_IN, checkedInAt: now, checkedInById: actor.userId },
     })
     ```
     SQL: `UPDATE bookings SET status='CHECKED_IN', checked_in_at=?, checked_in_by_id=?, updated_at=? WHERE id=? AND court_id=? AND status='CONFIRMED' AND start_at<=? AND end_at>?` – `EXPLAIN`: `key = PRIMARY`, `type = range/const`, rows 1.
  3. `count = 1` → đọc lại item (cùng `select` + `toStaffBookingItem` của 2.3, theo khoá chính) → **200** `{ data: StaffBookingItem, meta: { serverTime } }`.
     `count = 0` → `findUnique({ where: { id }, select: { status, startAt, endAt } })` **sau** câu `UPDATE` (thấy trạng thái mới nhất) → `classifyCheckInFailure`.

#### Vì sao không đặt điều kiện cụm vào câu `UPDATE` (JOIN / subquery)

Ở REPEATABLE READ, `UPDATE bookings … WHERE court_id IN (SELECT … FROM courts JOIN staff_venues …)` hay `UPDATE bookings b JOIN courts c …` làm InnoDB đọc các bảng phụ bằng **khoá S next-key** (tài liệu MySQL "Locks Set by Different SQL Statements"). Hậu quả:
- Thứ tự thành `bookings (X)` → `courts` / `staff_venues` (S), **ngược** thứ tự toàn hệ thống `courts → venues/sports → users → bookings` (ADR-0009).
- Check-in phải **chờ** mọi transaction đặt sân / bảng giá đang giữ khoá X dòng `courts` của cụm (đúng lỗi TB-2 đã tránh ở bước 7), và khoá next-key trên index `courts(venue_id)` chặn Quản lý thêm sân con.
- Gỡ nhân viên khỏi cụm (bước 10, `DELETE staff_venues`) chờ ngược lại check-in.

Cách chọn: kiểm quyền bằng **câu đọc thường ngay trước**, câu ghi chỉ chạm dòng `bookings` theo khoá chính (ADR-0011). Đúng vì `bookings.court_id` không bao giờ đổi và sân con không chuyển cụm (`court.schema.ts`: không nhận `venueId`), nên "đơn thuộc cụm V" là hằng; chỉ "nhân viên được gán V" có thể đổi. Khe giữa hai câu (vài ms): Quản lý gỡ cụm commit đúng trong khe → check-in vẫn thành công – tương đương check-in xảy ra **trước** khi gỡ; mọi request **bắt đầu sau** khi gỡ commit đều 404 (AC-02.5). Không có trạng thái lạ (test 2.6 ca 4).

#### Mã lỗi (thứ tự BR-08, tên chốt)

| # | Điều kiện | HTTP | `error.code` | `message` (API) |
| --- | --- | --- | --- | --- |
| 0 | chưa đăng nhập / phiên hỏng; CUSTOMER | 401 / 403 | `UNAUTHORIZED` / `SESSION_EXPIRED` / `FORBIDDEN` | |
| 1 | `:id` sai dạng | 400 | `BAD_REQUEST` | Mã không hợp lệ |
| 2 | không có đơn, hoặc đơn ở cụm không được gán (STAFF) | 404 | `NOT_FOUND` (TL-1) | Không tìm thấy đơn |
| 3 | đã `CHECKED_IN` | 409 | `BOOKING_ALREADY_CHECKED_IN` | Đơn này đã được check-in |
| 4 | `CANCELLED` | 409 | `BOOKING_ALREADY_CANCELLED` (dùng lại) | Đơn này đã bị huỷ |
| 5 | `PENDING` `[Q5]` | 422 | `BOOKING_NOT_CHECKINABLE` | Đơn này chưa thể check-in |
| 6 | `now < startAt − 30'` (gồm đơn ngày mai) | 422 | `CHECK_IN_TOO_EARLY` + `details.opensAt` (ISO) | Chưa tới giờ check-in |
| 7 | `now ≥ endAt` | 422 | `CHECK_IN_TOO_LATE` | Đơn đã kết thúc, không thể check-in |
| – | chờ khoá dòng > 5 s | 503 | `SERVER_BUSY` | |

Câu hiển thị tiếng Việt do web ghép theo mã (4.4), không dùng `message` của API cho mã 6.

#### Luồng xử lý

```mermaid
sequenceDiagram
    participant C as Client
    participant A as API
    participant D as MySQL
    C->>A: POST /api/staff/bookings/101/check-in
    A->>A: noStore, requireAuth (đọc users), requireRole(STAFF, ADMIN), validate :id
    alt chưa đăng nhập / CUSTOMER / id sai
        A-->>C: 401 / 403 / 400
    end
    A->>D: SELECT court_id FROM bookings b JOIN courts c JOIN staff_venues sv(user_id=?) WHERE b.id=101 (đọc thường, không khoá; ADMIN bỏ JOIN staff_venues)
    alt không có dòng
        A-->>C: 404 NOT_FOUND
    end
    A->>D: UPDATE bookings SET CHECKED_IN, checked_in_at, checked_in_by_id WHERE id=101 AND court_id=? AND status='CONFIRMED' AND start_at<=now+30' AND end_at>now
    Note over D: autocommit, khoá X đúng 1 dòng theo khoá chính;<br/>check-in / huỷ song song chờ dòng rồi đánh giá lại WHERE
    alt affectedRows = 1
        A->>D: SELECT đơn + khách + chuỗi (theo khoá chính)
        A-->>C: 200 { data: StaffBookingItem, meta.serverTime }
    else affectedRows = 0
        A->>D: SELECT status, start_at, end_at WHERE id=101
        alt CHECKED_IN
            A-->>C: 409 BOOKING_ALREADY_CHECKED_IN
        else CANCELLED
            A-->>C: 409 BOOKING_ALREADY_CANCELLED
        else PENDING
            A-->>C: 422 BOOKING_NOT_CHECKINABLE
        else now < start − 30'
            A-->>C: 422 CHECK_IN_TOO_EARLY {details.opensAt}
        else now >= end
            A-->>C: 422 CHECK_IN_TOO_LATE
        end
    end
```

#### Chiến lược khoá

1. Check-in giữ **đúng một** khoá X dòng `bookings` (khoá chính), không xin khoá nào khác: không khoá `courts`, `users`, `staff_venues` (câu đọc quyền là consistent read).
2. Cột ghi không phải khoá ngoại (`checked_in_by_id`, mục 3) → không kiểm khoá ngoại → không lấy khoá S trên `users`. Cột `status` không thuộc index của khoá ngoại `court_id` (index `bookings(court_id)` riêng từ bước 7) → không lấy khoá S trên `courts`.
3. Không cần `withDeadlockRetry`; chờ khoá > 5 s → 503 qua `errorHandler` có sẵn.

#### Tương tác với huỷ đơn (bước 6, 7) và bước 9

- **Khách huỷ một đơn** (`cancelBooking`): `WHERE status IN (PENDING, CONFIRMED) AND start_at >= now + 24h` → đơn `CHECKED_IN` bị loại; `classifyCancelFailure` trả 422 `BOOKING_NOT_CANCELLABLE` (my-account BR-07) – **đã đúng, không sửa code huỷ**. Hai cửa sổ rời nhau (huỷ cần `start ≥ now + 24h`, check-in cần `start ≤ now + 30'`) nên thực tế không tranh nhau; nếu có (test với `now` giả) thì khoá dòng xếp hàng, bên sau đánh giá lại `WHERE` trên bản mới.
- **Huỷ cả chuỗi** (`cancelRecurring`): `UPDATE … WHERE id IN (…) AND status IN (PENDING, CONFIRMED) AND start_at >= now + 24h` → buổi đã check-in tự bị loại; `cancellableCount` không tính buổi đó. Không sửa.
- **Đơn `CHECKED_IN` vẫn giữ chỗ** (`HOLDING_STATUSES`) → lưới giờ công khai, kiểm trùng, đếm chuỗi đang hoạt động không đổi.
- **Bước 9 (Quản lý huỷ hộ)** phải giữ `status IN (PENDING, CONFIRMED)` trong `WHERE` (hoặc quyết định riêng nếu muốn huỷ đơn đã check-in) – ghi chú cho bước 9.

### 2.5 `GET /api/staff/venues` (US-02)

- **Service** `listStaffVenues(user, now)` – **một câu**:
  ```ts
  prisma.venue.findMany({
    where: { ...venueScopeWhere(user),
             OR: [ { isActive: true },
                   { courts: { some: { bookings: { some: { status: { in: HOLDING_STATUSES }, startAt: { gte: from, lt: to } } } } } } ] },
    select: { id: true, slug: true, name: true, isActive: true },
  })
  ```
  sắp theo tên bằng `Intl.Collator("vi")` (A→Z, như `byCourtOrder`) `[Q15]`. `EXISTS` lồng dùng index `courts(venue_id …)` và `bookings(court_id, start_at, …)`; số cụm nhỏ.
- **200:** `{ "data": [ { "id": 3, "slug": "san-the-thao-anh-duong", "name": "Sân thể thao Ánh Dương", "isActive": true } ], "meta": { "serverTime": "…" } }`. Mảng rỗng = chưa được gán (AC-02.3), không phải lỗi.

### 2.6 Test

**Unit:** `booking.checkin.rules.test.ts` – `checkInWindow`; `classifyCheckInFailure` đủ 7 nhánh + biên mili giây (đúng `opensAt` → không phải TOO_EARLY; `opensAt − 1 ms` → TOO_EARLY; đúng `endAt` → TOO_LATE). `staff.view.test.ts` – `todayRange` (now = 23:59:59.999 VN và 00:00 VN; `TZ=America/New_York`), `gridBounds` (đơn trước giờ mở / sau giờ đóng, kết thúc `24:00`), `summarize`, `toStaffBookingItem` (danh sách khoá, `recurring.index`).

**Tích hợp (`staff.schedule.int.test.ts`, `staff.checkin.int.test.ts`, `staff.venues.int.test.ts`):** 401 / 403 CUSTOMER / 400 cho cả 3 route, `no-store` trên mọi response; STAFF chỉ thấy cụm được gán, ADMIN thấy mọi cụm; cụm ngừng hiện khi có đơn hôm nay, ẩn khi không; cụm không gán / không tồn tại → 404 cùng body; đơn `CANCELLED` và đơn hôm qua / ngày mai không có; đơn 00:00 và 23:30 VN có; sân ngừng có đơn hiện, không đơn ẩn; khách không số điện thoại → `phone: null`; không có `email`, `userId`; `checkedInBy.name` đúng (STAFF và ADMIN). Check-in: AC-04.1 (17:45), AC-04.2 (18:40), mọi mã lỗi bảng 2.4 với `now` giả (`vi.setSystemTime`), `checked_in_at` / `checked_in_by_id` ghi đúng, đơn khác không đổi; sau check-in khách huỷ → 422 `BOOKING_NOT_CANCELLABLE`, huỷ chuỗi bỏ qua buổi đó. Gỡ `staff_venues` rồi gọi lịch / check-in → 404 (AC-02.5). Log query: check-in là **một** `UPDATE` không có `JOIN` / `SELECT` con; `EXPLAIN` lịch: `range` trên `bookings_court_id_start_at_end_at_status_idx`; `EXPLAIN UPDATE`: `key = PRIMARY`. Đếm câu SQL của lịch ≤ 4 với 3 sân × 10 đơn (không N+1).

**Đồng thời (`staff.concurrency.int.test.ts`)** – mỗi ca ≥ 10 vòng, có ca tất định (giữ khoá trong test, poll `information_schema.innodb_trx` tới khi đủ `LOCK WAIT`, nhả; `waitForNoLockWaits()` trước mỗi vòng):

| # | Ca | Kỳ vọng | Tất định |
| --- | --- | --- | --- |
| 1 | 2 nhân viên (2 tài khoản cùng cụm) check-in cùng đơn | `[200, 409 BOOKING_ALREADY_CHECKED_IN]`; `checked_in_by_id` = bên 200, `checked_in_at` ghi 1 lần | giữ `SELECT … FROM bookings WHERE id=? FOR UPDATE`, chờ 2 request, nhả |
| 2 | Check-in song song khách huỷ (service, `now` giả riêng cho mỗi bên để cả hai điều kiện đúng) | ∈ {check-in 200 + huỷ 422 `BOOKING_NOT_CANCELLABLE`, huỷ 200 + check-in 409 `BOOKING_ALREADY_CANCELLED`}; trạng thái cuối khớp bên thắng; không có dòng vừa có `checked_in_at` vừa có `cancelled_at` | giữ khoá dòng `bookings`, chờ 2, nhả (cả 2 thứ tự) |
| 3 | Check-in khi sân đang bị khoá bởi đặt sân / bảng giá, và khi dòng `users` của nhân viên đang bị khoá | check-in trả 200 **ngay** (< 1 s), không chờ | giữ `SELECT … FROM courts WHERE id=? FOR UPDATE` (và `users … FOR UPDATE`) trong transaction test |
| 4 | Check-in song song Quản lý gỡ cụm khỏi nhân viên (`DELETE staff_venues` trực tiếp – route gỡ làm ở bước 10) | mỗi vòng ∈ {200 + `CHECKED_IN`, 404 + `CONFIRMED`}; không 5xx; DELETE không chờ check-in | giữ khoá X dòng `staff_venues` trong test → check-in **không chờ** (chứng minh câu ghi không đọc khoá bảng quyền) |
| 5 | Check-in song song đặt sân khác trên cùng sân | cả hai thành công, không 5xx | – |

Mọi ca: `getDeadlockRetryCount() === 0`, không 5xx.

**Mutation test bằng tay** (ghi kết quả vào mục 2.7 khi BE xong):

| Đột biến | Test phải đỏ |
| --- | --- |
| Bỏ `status: CONFIRMED` khỏi `UPDATE` | ca 1 (2 lần 200 / ghi đè `checked_in_by_id`), ca 2, tích hợp đơn huỷ |
| Bỏ cận `startAt <= now + 30'` | tích hợp `CHECK_IN_TOO_EARLY`, đơn ngày mai |
| `lte` → `lt` ở cận mở / `gt` → `gte` ở `endAt` | biên mili giây (đúng `opensAt` → 200; đúng `endAt` → 422) |
| Bỏ điều kiện `staff` ở bước 1 (STAFF như ADMIN) | tích hợp 404 cụm không gán, AC-02.5 |
| Dời điều kiện cụm vào `UPDATE` bằng subquery | ca 3 / ca 4 tất định (check-in chờ khoá) + log query "một `UPDATE` không subquery" |
| `checked_in_by_id` có khoá ngoại tới `users` | ca 3 tất định (khoá `users` → check-in chờ) |
| Lịch bỏ lọc `HOLDING_STATUSES` | tích hợp "đơn huỷ không hiện", `summary.total` |
| `todayRange` dùng nửa đêm UTC thay vì `vietnamDayStartUtc` | tích hợp đơn 00:00 / 23:30 VN, unit `TZ` |
| Thêm `email` vào `user.select` | tích hợp danh sách khoá item |
| Lịch lọc `venueScopeWhere` bị bỏ | tích hợp 404 cụm không gán |

### 2.7 Cấu trúc module

```
api/src/modules/staff/
  staff.routes.ts       createStaffRouter() – router.use(noStore, requireAuth, requireRole(STAFF, ADMIN));
                        GET /venues; GET /venues/:slug/schedule; POST /bookings/:id/check-in
  staff.controller.ts   listVenues, getSchedule, checkIn (truyền { userId, role } từ req.user)
  staff.service.ts      listStaffVenues, getStaffSchedule
  staff.scope.ts        venueScopeWhere(user): Prisma.VenueWhereInput  (STAFF → staff.some.userId; ADMIN → {})
  staff.schema.ts       2.1
  staff.view.ts         todayRange, gridBounds, toStaffBookingItem, summarize, staffBookingSelect
api/src/modules/bookings/
  booking.checkin.rules.ts    CHECK_IN_OPENS_BEFORE_MINUTES, checkInWindow, classifyCheckInFailure, mã lỗi
  booking.checkin.service.ts  checkInBooking (2.4) – nhận điều kiện quyền `courtScope` do staff dựng, không import staff
app.ts: app.use("/api/staff", staffRouter)
```
Phụ thuộc một chiều: `staff` → `bookings` / `browse` (byCourtOrder) → `utils`. `checkInBooking` nhận `courtScope` dạng `Prisma.BookingWhereInput` do `staff` dựng, để `bookings` không import `staff`.

### 2.8 Kết quả hiện thực BE (2026-11-23)

**Mutation test bằng tay (TC-075)** – mỗi đột biến áp tạm vào code (hoặc DB test với (6)), chạy file test liên quan, hoàn tác bằng `git checkout`. Cả 10 đột biến đều làm test đỏ:

| # | Đột biến | Test đỏ |
| --- | --- | --- |
| 1 | Bỏ `status: CONFIRMED` khỏi `UPDATE` | TC-033 (CHECKED_IN, CANCELLED, PENDING thành 200), TC-060 (thường + tất định), TC-061 (thường + 2 thứ tự tất định) – 8 test |
| 2 | Bỏ cận `startAt <= now + 30'` | TC-032 (17:29:59.999), TC-033 (ngày mai, 17:20) |
| 3a | `lte` → `lt` ở cận mở | TC-032 (17:30:00.000 phải 200) |
| 3b | `gt` → `gte` ở `endAt` | TC-032 (19:30:00.000 phải 422) |
| 4 | Câu đọc quyền bỏ điều kiện `staff` (STAFF như ADMIN) | TC-034 (c)(d), TC-035, TC-040 |
| 5 | Dời điều kiện cụm vào `UPDATE` (relation filter → subquery `courts` / `staff_venues`) | TC-051 (log có subquery), TC-062 (a) tất định (check-in chờ khoá `courts`), TC-063 (b) tất định (chờ khoá `staff_venues`) |
| 6 | Khoá ngoại tạm `checked_in_by_id → users` (`ON DELETE SET NULL`, trên DB test) | TC-062 (b) tất định (check-in chờ khoá dòng `users` của nhân viên), TC-050 |
| 7 | Lịch bỏ lọc `HOLDING_STATUSES` | TC-016, TC-020 |
| 8 | `todayRange` dùng nửa đêm UTC | TC-015 (cả 2 `TZ`), TC-017, TC-071 (cả 3 `TZ`) |
| 9 | Thêm `email` vào `user.select` | TC-052 (log SQL có `email`). Response vẫn không lộ email vì `toStaffBookingItem` chỉ map `{ name, phone }` – nên TC-011 không đỏ; đã thêm assert "không câu SQL nào của lịch đọc `email` / `password_hash`" vào TC-052 |
| 10 | Lịch bỏ `venueScopeWhere` | TC-012, TC-021 |

**SQL / EXPLAIN đo được:**
- Migration `20261123023930_booking_checkin`: đúng 2 `ADD COLUMN` (`checked_in_at DATETIME(3) NULL`, `checked_in_by_id INTEGER NULL`), không FK / index; `prisma migrate diff` rỗng.
- Check-in (NV): `SELECT users` (requireAuth) → `SELECT bookings … staff_venues …` (đọc thường) → `UPDATE bookings SET … WHERE id = ? AND court_id = ? AND status = ? AND start_at <= ? AND end_at > ?` → `SELECT` đọc lại (bookings, users, recurring_bookings theo lô) → `SELECT users` tên người check-in. `EXPLAIN UPDATE`: `type = range`, `key = PRIMARY`, `ref = const`, `rows = 1`.
- Lịch: `EXPLAIN` câu đọc đơn: `type = range`, `key = bookings_court_id_start_at_end_at_status_idx`, `Using index condition`.

**Lệch so với thiết kế:**
- **Số câu SQL của lịch là 6 (+1 khi có đơn đã check-in), không phải ≤ 4** (2.3, TC-052): Prisma 7 không bật `relationJoins` nên mỗi quan hệ lồng trong `select` là một câu `IN (…)` theo lô: `venues`, `courts`, `sports`, `bookings`, `users` (khách), `recurring_bookings`, + `users` (tên người check-in). Số câu **cố định**, mỗi bảng đọc đúng một lần, không phụ thuộc số sân / đơn (không N+1) – TC-052 kiểm đúng điều này (3 sân × 10 đơn = 1 sân × 1 đơn + 1). Cụm không có sân con: 3 câu (`venues`, `courts`, `sports`), không đọc đơn (TC-052 viết "chỉ 1 câu" – không thể với Prisma). Đạt ≤ 4 câu cần `$queryRaw` hoặc bật preview `relationJoins` cho cả app – không làm ở bước này.
- Cụm E ("mọi sân ngừng, không đơn") vẫn có sân con nên lịch vẫn đọc đơn (sân ngừng có đơn hôm nay phải hiện – BR-10); ca "không đọc đơn" của TC-052 dùng cụm **không có sân con nào**.
- `toStaffBookingItem(row, checkerNames)` không nhận `now` (2.2 ghi có `now`): item không phụ thuộc thời điểm.
- `checkInBooking` trả `void`; module `staff` đọc lại item (`checkInForStaff` trong `staff.service.ts`) để `bookings` không import `staff.view`.
- `byCourtOrder` chuyển sang `api/src/lib/courtOrder.ts` (kèm `viCollator`), `browse.service.ts` import lại.
- Seed: đơn "hôm nay" cũ của venue-browse (khach2, Sao Mai Sân 1, mốc 30 phút sau now + 2 giờ) thường trùng đơn "chưa tới giờ" `t0 + 120'` của lịch nhân viên nên bị bỏ ("Bỏ đơn hôm nay: trùng giờ đơn khác"); lưới công khai vẫn có ô "Đã đặt" hôm nay nhờ đơn lịch nhân viên.

**Hồi quy huỷ đơn (bước 6, 7):** không sửa `cancelBooking` / `cancelRecurring`; TC-045 (khách huỷ đơn `CHECKED_IN` → `422 BOOKING_NOT_CANCELLABLE`), TC-046 (huỷ chuỗi bỏ buổi đã check-in, `cancelledCount 3`) và toàn bộ test cũ (`me.bookings`, `recurring.cancel`, …) pass.

**Sửa theo review (2026-11-23):**
- T3 (bảo mật): `checkedInBy` chỉ còn `{ name }`, bỏ `id` (không lộ `users.id` cho nhân viên). Test API kiểm chặt bằng `toEqual`, Postman "Check-in" kiểm `{ name }`, type web `StaffBooking.checkedInBy` đổi theo.
- T1 (bảo mật, thay TL-10): nhân viên chung Wi-Fi + tự làm mới 60 giây cùng đếm vào 300 / 15 phút / IP. Thêm `staff.rateLimit.ts`:
  - `staffLimiter` 300 / 15 phút / tài khoản (`staff:user:<id>`) cho mọi route `/api/staff`; `staffCheckInLimiter` thêm 60 / phút / tài khoản (`staff-checkin:user:<id>`) cho check-in, sau kiểm vai trò, trước `validate`. `429 TOO_MANY_REQUESTS`, `no-store`. `NODE_ENV=test` → 1000.
  - `app.use("/api", withStaffIpLimit(globalLimiter))`: request `/api/staff` (không phân biệt hoa thường như router Express) có JWT hợp lệ đếm vào **trần IP riêng `staffIpLimiter` 1500 / 15 phút / IP** thay cho mức chung 300. Không cookie / token sai chữ ký / hết hạn / route khác → mức chung như cũ.
  - Vì sao vẫn có trần IP (review bổ sung, mức Trung bình): bản đầu miễn hẳn mức IP cho mọi JWT hợp lệ; tài khoản khách đăng ký miễn phí nên một IP tạo N tài khoản là có N × 300 lượt, không trần. Phép tính 1500: một máy mở `/staff` ≈ 15 lượt tự làm mới + ~45 lượt thao tác ≈ 60 / 15 phút → 25 máy, đủ ~20 máy chung Wi-Fi một cụm.
  - Lệch nhỏ so với yêu cầu "đặt sau `requireAuth`": `staffLimiter` đặt **trước** `requireAuth`, khoá lấy từ `sub` của JWT đã kiểm chữ ký (`claimsFromToken`, không đọc DB) – cùng giá trị `req.user.id`. Lý do: nếu đặt sau, token có chữ ký đúng nhưng phiên đã thu hồi (đổi mật khẩu, tài khoản bị xoá) chỉ còn trần IP riêng 1500 đếm, không bị đếm theo tài khoản (mỗi lượt vẫn tốn 1 câu `SELECT users`); khách hàng (403) cũng vậy. Đặt trước thì mọi request đi đường trần IP riêng đều bị đếm thêm theo tài khoản.
  - Test: `staff.rateLimit.int.test.ts` (429 theo tài khoản, nhân viên khác không ảnh hưởng, 403 / 401 vẫn bị đếm, check-in 429 kể cả `400`, mức chung bỏ qua phiên hợp lệ nhưng vẫn chặn không cookie / token sai / `/api/other` / `/api/staffx`; trần IP riêng chặn tổng nhiều tài khoản kể cả `CUSTOMER` từ một IP và không tiêu mức chung).
- Seed: `seedStaffToday` tách `seedTodayPlan(ctx, plan)` / `seedTodaySeries(ctx, series)`, mỗi hàm trả `string | null` (lý do bỏ), hành vi giữ nguyên. `utils/time` không có hằng số tuần → `WEEK_MS = 7 × 24 × 60 × MINUTE_MS` trong `seed.ts`. Ghi rõ (comment `seedKhach2Bookings` + `docs/api/README.md`): mỗi lần seed khach2 mất toàn bộ lịch sử định kỳ.
- `bookingNotFound` chuyển sang `api/src/modules/bookings/booking.errors.ts` (huỷ đơn, check-in, lịch nhân viên import từ đây).
- `staff.query.int.test.ts`: kết quả `EXPLAIN` / danh sách câu SQL chỉ in khi `DEBUG_SQL=1`.
- `getStaffSchedule`: phần gom đơn theo sân / lọc sân ngừng / sắp chuyển thành hàm thuần `buildCourts(courts, rows, checkerNames)` trong `staff.view.ts` (unit test trong `staff.view.test.ts`); số câu SQL không đổi (TC-052 vẫn pass).

### 4.6 Kết quả hiện thực FE (2026-11-23)

Commit `7d28579`, `ef6c38e`, `504adc0`, `856be79`. Web: lint, typecheck, test (80 file / 1373 test), build đều pass. Thử thật (build + `next start`, API mới, seed lúc 10:17 VN, Playwright 375 × 812 và 1280 × 800, axe WCAG 2.1 AA 0 lỗi kể cả khi mở bảng chi tiết): check-in thật đơn Sân 3 (double-click → 1 request, toast, khối + tóm tắt đổi ngay, "bởi Nhân viên Demo"), 9 mã lỗi qua `page.route` đúng bảng 4.4, `?venue=nha-thi-dau-binh-minh` → về Sao Mai + toast, không gọi lịch Bình Minh; làm mới lỗi giữ lưới + "Không cập nhật được lúc …"; Tab theo sân → giờ, Enter mở, Esc trả focus về khối; Quản lý thấy 5 cụm, Gió Nam → "Cụm sân này chưa có sân con đang hoạt động"; Khách → "Không có quyền"; trang 375px không cuộn ngang (chỉ khung lưới cuộn).

**Lệch so với thiết kế:**
- **Khối đơn không dùng `aria-label`**: axe báo `label-content-name-mismatch` (WCAG 2.5.3 – tên đọc được phải chứa chữ đang hiện). Tên đọc được lấy từ nội dung theo thứ tự DOM, có phần chữ ẩn (`sr-only`) cho tên sân và "định kỳ buổi k trên n": đọc ra "Sân 1, 18:00 – 19:30, Nguyễn Văn An, Đã xác nhận, định kỳ buổi 3 trên 8" – cùng nội dung `bookingAriaLabel` (test so khớp, không phân biệt hoa). Vì vậy trên khối, giờ hiện **trước** tên khách.
- **`h2` tên sân hiển thị** (là chính tiêu đề cột dính trên), không phải `h2` ẩn + tiêu đề riêng – tránh đọc trùng.
- Tiêu đề "Lịch sân hôm nay – Thứ Năm, 19/11/2026": `formatWeekdayDate` thêm tham số dấu ngăn cách (mặc định " " như cũ).
- `formatPhone` trả chuỗi hiển thị; link gọi điện dùng hàm riêng `phoneHref` (cùng `lib/format.ts`).
- Ô ngoài giờ mở cửa: chú thích "Ngoài giờ mở cửa" đặt dưới lưới (một lần) + `title` trên ô, không ghi chữ trong từng ô.
- 404 `VENUE_NOT_FOUND` của lịch: xử lý trong `queryFn` (gọi callback của trang), trang bỏ cụm đó khỏi danh sách đang hiện và tải lại danh sách cụm. Cụm bị bỏ chỉ hiện lại khi tải lại trang.
- Bảng chi tiết / hộp check-in gắn với (đơn, cụm, ngày): đổi cụm, sang ngày mới (Q-QA-04) hoặc đơn biến mất khỏi lịch thì tự đóng – suy ra từ dữ liệu, không dùng effect.
- Polling / tab ẩn kiểm bằng `focusManager` của TanStack Query trong unit test (`api.test.ts`); chưa chạy `page.clock` 60 giây trên trình duyệt thật (TC-108 để QA).
- Test component dùng `fetch` giả (như các chức năng trước), không dùng MSW (dự án chưa cài).
- Ngoài phạm vi chức năng: `booking-page.test.tsx` (bước 5) nâng thời gian chờ `waitFor` lên 5 giây – test này hết 1 giây mặc định khi cả bộ test chạy song song (lỗi thời gian có sẵn, lộ ra khi thêm 8 file test jsdom).

**Sửa theo code review (2026-11-23):**
- Ô ngoài giờ mở cửa **không** còn `title` (ô `aria-hidden`); chú thích chỉ ở dưới lưới. Cột sân là `section` **không** đặt tên (bỏ `aria-labelledby`) để không thành 6 landmark region; điều hướng bằng `h2` tên sân.
- `aria-live="polite"` chỉ đặt trên dòng tóm tắt "x đơn · Đã nhận sân x/y" (không bỏ hẳn: toast chỉ báo check-in của chính mình, còn dòng này đổi cả khi người khác check-in qua polling). "Cập nhật lúc HH:mm" đổi mỗi 60 giây nên nằm ngoài vùng live.
- `staff-schedule-page.tsx` tách 2 hook: `useVenueSelection(param)` (chọn cụm, cụm bị từ chối, toast, `router.replace`, `onVenueNotFound`, `isRejected`) và `useBookingSheet(schedule, slug)` (bảng chi tiết + hộp check-in); component chỉ ghép UI, hành vi giữ nguyên, có unit test riêng cho từng hook.
- Việc refactor sau (không làm trong PR này): chuyển `useAuthRedirect`, `useServerNow` đang import từ `features/my-bookings` sang `web/src/hooks` hoặc `web/src/lib` vì đã dùng chung nhiều chức năng.

## 3. Database

Migration `booking_checkin` (Prisma sinh được, kiểm SQL trước khi chạy):

```sql
ALTER TABLE `bookings` ADD COLUMN `checked_in_at` DATETIME(3) NULL,
                       ADD COLUMN `checked_in_by_id` INTEGER NULL;
```

`schema.prisma` (model `Booking`):
```prisma
checkedInAt   DateTime? @map("checked_in_at")    // UTC, lúc check-in (staff-schedule BR-07)
checkedInById Int?      @map("checked_in_by_id") // id nhân viên / quản lý check-in; KHÔNG khoá ngoại (ADR-0009, 0011)
```
`checkedInById` là cột `Int` thường, **không khai báo `@relation`** → Prisma không tạo khoá ngoại / index.

**Vì sao không khoá ngoại tới `users`** `[Q12]` (cùng lý do `cancelled_by`, ADR-0009):
- Ghi cột khoá ngoại → InnoDB kiểm dòng cha → **khoá S trên `users`** trong lúc đang giữ khoá X dòng `bookings`: chiều `bookings → users` ngược thứ tự `courts → users → bookings`. Hôm nay chưa có thao tác nào giữ `users` của nhân viên rồi xin `bookings`, nhưng check-in sẽ **chờ** mọi transaction đang khoá dòng `users` của nhân viên (đổi mật khẩu, bước 10 sửa nhân viên).
- Nếu sau này xoá tài khoản nhân viên với `ON DELETE SET NULL`, MySQL cập nhật dòng `bookings` từ phía `users` (`users X → bookings X`) – **ngược hẳn** chiều check-in → nguy cơ deadlock thật.
- Cái mất: DB không tự đảm bảo id còn tồn tại. Chấp nhận: id luôn lấy từ `req.user.id` (đã xác thực), tên tra bằng một câu `IN (…)`; tài khoản đã xoá → `checkedInBy: null`, web ghi "Đã nhận sân lúc 17:52".
- Không lưu tên (snapshot) để tránh dữ liệu trùng; đổi tên nhân viên thì lịch hiện tên mới (chấp nhận).

**Index:** không thêm.

| Truy vấn | Index dùng | Ghi chú |
| --- | --- | --- |
| Lịch hôm nay `court_id IN (…) AND start_at ∈ [from, to) AND status IN (…)` | `bookings(court_id, start_at, end_at, status)` (bước 7) | `range` mỗi sân, `status` lọc trên index |
| Cụm của nhân viên `staff_venues WHERE user_id = ?` | `staff_venues` PRIMARY `(user_id, venue_id)` | cột đầu `user_id` |
| Kiểm một cặp (nhân viên, cụm) | PRIMARY `(user_id, venue_id)` | `eq_ref` |
| Nhân viên của một cụm (bước 10) | index ngầm khoá ngoại `staff_venues(venue_id)` | có sẵn |
| Check-in `UPDATE … WHERE id = ?` | PRIMARY | 2 cột mới không index (không truy vấn theo chúng) |

Cột mới không thuộc index nào và không phải khoá ngoại → câu `UPDATE` check-in chỉ sửa dòng PRIMARY và index `(court_id, start_at, end_at, status)` (vì `status`), không chạm index của khoá ngoại.

**Seed** (TL-4, BE-9) – theo **giờ chạy seed**, chạy lại không nhân đôi:
- Đối chiếu dữ liệu thật: Sao Mai mở **`06:00 – 23:00`** (giá trị mặc định trong seed, không phải `06:00 – 22:00` như ví dụ AC – lưới tới ô `22:30`); `staff@demo.local` hiện được gán **cả 6 cụm** (Ánh Dương, Sao Mai, Bình Minh, Gió Nam, Đêm Xanh, Hoàng Hôn), không phải 4.
- Đề xuất đổi gán: `staff@demo.local` chỉ ở **Ánh Dương, Sao Mai, Đêm Xanh** (xoá các dòng `staff_venues` khác của staff mỗi lần seed) → demo được AC-02.2 với Bình Minh, ô chọn có 3 cụm.
- Đơn hôm nay (khách `khach2@demo.local`; `seedKhach2Bookings` đổi điều kiện xoá thành `endAt > now OR startAt ≥ 00:00 hôm nay VN` để chạy lại trong ngày không tích đơn cũ). Mốc `t0 = ceil30(now)`; mỗi đơn bị bỏ (in lý do) nếu ngoài giờ mở cửa / qua ngày / trùng:
  - Sao Mai Sân 1: `t0 − 150' → t0 − 60'` `CHECKED_IN` (`checked_in_at = start − 8'`, `checked_in_by_id = staff`).
  - Sao Mai Sân 2: `t0 − 60' → t0 + 30'` `CONFIRMED` (đang diễn ra, khách tới muộn – check-in được).
  - Sao Mai Sân 3: `t0 → t0 + 60'` `CONFIRMED` (trong cửa sổ 30 phút – check-in được).
  - Sao Mai Sân 1: `t0 + 120' → t0 + 210'` `CONFIRMED` (chưa tới giờ – nút mờ "Mở check-in lúc …").
  - Sao Mai Sân 2: `t0 + 180' → t0 + 240'` `CANCELLED` (không hiện).
  - Chuỗi định kỳ 4 tuần của khach2 ở Sao Mai Sân 3, ngày bắt đầu = hôm nay − 7, giờ `t0 + 150'` 90 phút: buổi 1 `CHECKED_IN`, **buổi 2 hôm nay** `CONFIRMED` ("Định kỳ 2/4"), buổi 3–4 tương lai.
  - Ánh Dương Sân bóng 1: `t0 + 60' → t0 + 150'` `CONFIRMED`; Sân cầu lông 2 (**ngừng**): `t0 + 90' → t0 + 150'` `CONFIRMED` (cột sân ngừng có nhãn, BR-10).
- `docs/api/README.md`: mô tả đơn hôm nay, gợi ý chạy seed trong `08:00 – 19:00` để có đủ ví dụ.

```mermaid
erDiagram
    users ||--o{ bookings : "đặt (user_id)"
    courts ||--o{ bookings : "được đặt"
    venues ||--o{ courts : "có"
    sports ||--o{ courts : "môn"
    users ||--o{ staff_venues : "nhân viên"
    venues ||--o{ staff_venues : "được gán"
    recurring_bookings ||--o{ bookings : "buổi của chuỗi"
    bookings {
        int id PK
        int user_id FK "khách; index (user_id, start_at)"
        int court_id FK "index (court_id) + (court_id, start_at, end_at, status)"
        datetime start_at "UTC"
        datetime end_at "UTC"
        decimal total_price "VND"
        enum status "PENDING | CONFIRMED | CHECKED_IN | CANCELLED"
        datetime cancelled_at
        enum cancelled_by "CUSTOMER | ADMIN"
        datetime checked_in_at "MỚI, UTC"
        int checked_in_by_id "MỚI, id users, KHÔNG khoá ngoại"
        int recurring_id FK "NULL = đơn một lần"
    }
    staff_venues {
        int user_id PK "FK users, ON DELETE CASCADE"
        int venue_id PK "FK venues, index ngầm"
    }
    users {
        int id PK
        varchar name
        varchar phone "NULL được"
        enum role "CUSTOMER | STAFF | ADMIN"
    }
    venues {
        int id PK
        varchar slug "unique"
        char open_time
        char close_time
        boolean is_active
    }
    courts {
        int id PK
        int venue_id FK
        int sport_id FK
        boolean is_active
    }
    recurring_bookings {
        int id PK
        date start_date "ngày VN buổi đầu"
        int weeks
    }
    sports {
        int id PK
        varchar name
    }
```
(Đường `checked_in_by_id → users` cố ý không vẽ: không phải khoá ngoại.)

## 4. Frontend

| Màn hình | Đường dẫn | Server / Client | API dùng | Figma | Ghi chú |
| --- | --- | --- | --- | --- | --- |
| Lịch sân hôm nay | `/staff?venue=<slug>` | `page.tsx` server: `requireArea("/staff")` (layout `AreaGate` + `privateMetadata` có sẵn – noindex, `force-dynamic`); nội dung client | `GET /api/staff/venues`, `GET /api/staff/venues/:slug/schedule`, `POST /api/staff/bookings/:id/check-in` | **Không** (không thuộc 5 màn hình chính) | `metadata.title` "Lịch sân hôm nay"; một `h1` |

### 4.1 Chọn cụm (US-02) `[Q15]`

- `useStaffVenues()` trước. Danh sách rỗng → trạng thái **chưa được gán**: "Bạn chưa được phân công cụm sân nào. Vui lòng liên hệ Quản lý." (icon + chữ), không lưới, không gọi lịch (AC-02.3).
- Cụm hiện tại = `?venue` nếu có trong danh sách, ngược lại cụm đầu (API đã sắp A→Z). `?venue` có mà **không** trong danh sách → `router.replace` về cụm mặc định + toast "Bạn không được phân công ở cụm sân này" (AC-02.2) – không gọi API lịch với slug đó.
- ≥ 2 cụm: `<select>` gốc có `label` "Cụm sân" (cao 44 px), cụm ngừng ghi "(Ngừng hoạt động)"; đổi → `router.replace("/staff?venue=…", { scroll: false })`. 1 cụm: chỉ hiện tên (AC-02.1).

### 4.2 Bố cục (mobile 375 px trước)

Thứ tự: `h1` "Lịch sân hôm nay – Thứ Năm, 19/11/2026" (`formatWeekdayDate(data.date)`) → ô chọn cụm → hàng tóm tắt "12 đơn · Đã nhận sân 5/12" + "Cập nhật lúc 17:45" + nút "Làm mới" (icon `RefreshCw` + chữ, 44 px, quay khi đang tải) → lưới.

**Lưới** (`schedule-grid.tsx`): hàng = ô 30 phút từ `gridStart` tới `gridEnd` (chia bằng `SLOT_MINUTES`), cột = sân con.
- Khung cuộn `overflow-x-auto`; cột giờ `sticky left-0` (rộng 56 px, nền đặc, nhãn "18:00" ở mỗi mốc giờ tròn và nửa giờ chữ nhỏ), hàng tiêu đề tên sân `sticky top-0`. Cột sân `min-w-[136px]` → 375 px thấy ~2 sân, cuộn ngang xem tiếp. Mỗi ô cao 48 px.
- CSS grid: khối đơn đặt bằng `grid-row: <dòng bắt đầu> / span <số ô>` tính từ `startTime` / `endTime` (hàm thuần, không đổi múi giờ ở trình duyệt). Ô trống chỉ là nền kẻ, không tương tác.
- Khối đơn = `<button>` (vùng chạm ≥ 44 px – đơn ngắn nhất 60 phút = 96 px): tên khách (cắt 1–2 dòng), "18:00 – 19:30", nhãn trạng thái (`BOOKING_STATUS` của `features/my-bookings/status.ts`: chữ + icon, không chỉ màu), nhãn "Định kỳ 3/8" (`Repeat`). `CHECKED_IN` nền nhạt khác + icon `MapPinCheck`. `aria-label` "Sân 1, 18:00 – 19:30, Nguyễn Văn An, đã xác nhận, định kỳ buổi 3 trên 8" (BR-13).
- Dòng **giờ hiện tại**: vạch ngang theo `serverNow` (`useServerNow` của my-bookings), có `aria-hidden`; khi tải lần đầu tự cuộn dọc tới giờ hiện tại (trong khung lưới, không cuộn cả trang).
- Ô ngoài giờ mở cửa (khi lưới mở rộng `[Q9]`) tô xám + chú thích "Ngoài giờ mở cửa". Sân ngừng: tiêu đề cột kèm nhãn "Ngừng hoạt động".
- Desktop ≥ 1024 px: cột sân giãn đều, không cần cuộn ngang khi ≤ 6 sân.
- **Bàn phím** (TL-11): không dùng ARIA `grid` (ô trống không tương tác). Mỗi cột sân là `section` có `h2` (ẩn trực quan, tên sân) + danh sách khối theo giờ; Tab / Shift+Tab đi qua khối theo thứ tự sân → giờ; Enter / Space mở chi tiết; Esc đóng, focus trả về khối. Khối nhận focus tự `scrollIntoView({ block: "nearest", inline: "nearest" })`.

**Chi tiết đơn** (`booking-detail-sheet.tsx`, `Sheet` có sẵn: `side="bottom"` < 768 px, `side="right"` từ 768 px): "Đơn #101", "Sân 1", "18:00 – 19:30, 19/11/2026", khách "Nguyễn Văn An", số điện thoại là link `tel:0901234567` hiển thị "0901 234 567" (hàm `formatPhone` mới trong `lib/format.ts`) hoặc "Chưa có số điện thoại", tổng `270.000 ₫` (`formatVnd`), "Thanh toán tại sân", trạng thái, "Định kỳ – buổi 3/8". Không có email (AC-03.1–03.2). Đã check-in: "Đã nhận sân lúc 17:52 – bởi Nhân viên Demo" (không có người: bỏ vế "bởi"), không nút (AC-03.3).

**Nút Check-in** (cao 48 px, rộng hết sheet) theo `checkInState(booking, serverNow)`:
- `OPEN` → bật. `TOO_EARLY` → mờ (`disabled` + `aria-describedby`) kèm dòng "Mở check-in lúc 17:30". `ENDED` → ẩn nút, dòng "Đơn đã kết thúc". `PENDING` → ẩn, "Đơn chưa xác nhận". Nút tự bật khi tới giờ (tick 30 s của `useServerNow`).
- Bấm → `AlertDialog` "Check-in đơn #101 – Nguyễn Văn An, Sân 1, 18:00 – 19:30?" với "Check-in" / "Quay lại" (AC-04.1). Đang gửi: "Đang check-in…", nút khoá, `useRef` chống gửi 2 lần (AC-04.4), không đóng hộp được.

### 4.3 Dữ liệu (`features/staff-schedule/api.ts`)

| Hook | Key | Ghi chú |
| --- | --- | --- |
| `useStaffVenues()` | `["staff", "venues"]` | staleTime 5 phút; invalidate khi lịch / check-in trả 404 |
| `useStaffSchedule(slug)` | `["staff", "schedule", slug]` | `refetchInterval: 60_000`, `refetchIntervalInBackground: false` (chỉ khi tab mở), `refetchOnWindowFocus: true`; không `keepPreviousData` (đổi cụm hiện skeleton, tránh nhìn nhầm lịch cụm cũ) `[Q13]` |
| `useCheckIn(slug)` | mutation | 200 → `setQueryData` thay item + cập nhật `summary`, rồi `invalidateQueries(["staff", "schedule", slug])` (BR-12); lỗi 409 / 404 → invalidate |

401 → `/login?next=/staff%3Fvenue%3D…` (dùng `use-auth-redirect` của my-bookings). 403 (vai trò vừa đổi) → `router.refresh()` để `AreaGate` hiện "Không có quyền".

### 4.4 Trạng thái và thông báo

| Trạng thái | Hiển thị |
| --- | --- |
| Đang tải | skeleton: ô chọn, hàng tóm tắt, lưới 3 cột × 8 hàng |
| Lỗi tải (mạng / 5xx / 429) | `SectionError` "Không tải được lịch sân" + "Thử lại" (AC-01.5). Lỗi khi tự làm mới mà đã có dữ liệu: giữ lưới cũ + dòng cảnh báo nhỏ "Không cập nhật được lúc 17:46" |
| Chưa được gán | 4.1 |
| Cụm không có sân con hiển thị (ví dụ Gió Nam) | "Cụm sân này chưa có sân con đang hoạt động" (TL-8) |
| Rỗng (có sân, không đơn) | lưới trống + dòng "Hôm nay chưa có đơn nào ở cụm này" phía trên lưới |
| Có dữ liệu | lưới + tóm tắt |

Thông báo theo `error.code` (`features/staff-schedule/errors.ts`):

| `error.code` | Thông báo | Web làm gì |
| --- | --- | --- |
| `VENUE_NOT_FOUND` (lịch) | Bạn không được phân công ở cụm sân này | invalidate `venues`, về cụm mặc định (hoặc trạng thái chưa được gán) |
| `NOT_FOUND` (check-in) | Không tìm thấy đơn hoặc bạn không còn được phân công ở cụm sân này | đóng sheet, invalidate `venues` + lịch |
| `BOOKING_ALREADY_CHECKED_IN` | Đơn này đã được check-in | đóng hộp, tải lại lịch (khối hiện "Đã nhận sân") (AC-05.4) |
| `BOOKING_ALREADY_CANCELLED` | Đơn này đã bị huỷ | đóng sheet, tải lại lịch (đơn biến mất) (AC-05.3) |
| `BOOKING_NOT_CHECKINABLE` | Đơn chưa xác nhận, chưa thể check-in | tải lại lịch |
| `CHECK_IN_TOO_EARLY` + `details.opensAt` | Chỉ check-in được từ 17:30 (30 phút trước giờ chơi) | giữ sheet; `details` sai dạng (Zod) → "Chưa tới giờ check-in" (AC-05.1) |
| `CHECK_IN_TOO_LATE` | Đơn đã kết thúc, không thể check-in | tải lại lịch (AC-05.2) |
| mạng / 5xx / 503 / 429 | Không check-in được, vui lòng thử lại | giữ hộp xác nhận mở |

Thành công: toast "Đã check-in đơn #101", đóng hộp, sheet chuyển sang hiển thị "Đã nhận sân lúc …" (AC-04.1).

### 4.5 Tổ chức code web

`features/staff-schedule/`: `types.ts`, `api.ts` (3 hook), `errors.ts` (+ Zod `details`), `schedule.ts` (thuần: `buildSlots(gridStart, gridEnd)`, `blockRows(booking, gridStart)`, `checkInState(booking, serverNowMs)`, `bookingAriaLabel`, `summaryText`, `pickVenue(venues, param)`, `vnMinuteOfDay(ms)`), `components/` `venue-picker.tsx`, `schedule-summary.tsx`, `schedule-grid.tsx`, `booking-block.tsx`, `booking-detail-sheet.tsx`, `check-in-dialog.tsx`, `schedule-skeleton.tsx`, `staff-schedule-page.tsx`. `app/staff/page.tsx` thay `ComingSoon`. `lib/format.ts` thêm `formatPhone`.
Test: `schedule.test.ts` (biên `checkInState` tới mili giây, `pickVenue`, `blockRows` với `24:00`, `TZ=America/New_York`), `errors.test.ts`, test component: lưới (4 trạng thái + chưa gán + không sân), sheet (không email, `tel:`, chưa có số, đã check-in), hộp xác nhận (bấm 2 lần → 1 request, lỗi mạng giữ hộp), trang (`?venue` không thuộc danh sách → về mặc định + toast), polling 60 s (fake timers).

## 5. Rủi ro và cách xử lý

| Rủi ro | Cách xử lý |
| --- | --- |
| 2 nhân viên check-in cùng đơn | Một `UPDATE` có `status = CONFIRMED` trong `WHERE`, khoá dòng theo khoá chính; bên sau 0 dòng → 409; test ca 1 tất định + mutation |
| Check-in và huỷ (khách / Quản lý bước 9) tranh nhau | Cùng mẫu ADR-0009, mỗi bên chỉ đổi khi trạng thái nguồn đúng; test ca 2 |
| Phân quyền theo cụm bị lách (gọi thẳng API, sửa `?venue`) | Kiểm `staff_venues` ở service mỗi request, đọc DB; cụm / đơn ngoài phạm vi = 404 giống không tồn tại; test tích hợp + mutation |
| Bị gỡ cụm giữa chừng | Không cache quyền; request sau khi gỡ → 404, web tự về cụm khác; khe vài ms giữa đọc quyền và ghi được chấp nhận (ADR-0011), test ca 4 |
| Đảo thứ tự khoá / check-in chờ đặt sân | Không JOIN bảng quyền vào `UPDATE`; `checked_in_by_id` không khoá ngoại; test ca 3 tất định + log query |
| Lộ dữ liệu khách | Chỉ họ tên + số điện thoại, không email / `userId` (danh sách khoá trong test); chỉ cụm được gán; `no-store` |
| Múi giờ: "hôm nay" sai ở biên nửa đêm | `todayRange` theo ngày VN của **giờ máy chủ**; hàm UTC thuần; test 00:00 / 23:59:59.999 VN với `TZ=America/New_York`; web lấy tiêu đề từ `data.date`, không từ đồng hồ máy |
| Đồng hồ máy khách lệch → nút check-in sai | Nút chỉ là gợi ý theo `serverTime` (`useServerNow`); máy chủ quyết định, lỗi rõ ràng |
| Tiền | `Decimal` → chuỗi; web `formatVnd`; không `Float` |
| Lưới khó dùng trên 375 px | Cột giờ dính, cuộn ngang, khối ≥ 44 px, sheet đáy; kiểm tay 375 px (FE-8) |
| Đơn nằm ngoài giờ mở cửa hiện tại bị mất khỏi lưới | `gridBounds` mở rộng `[Q9]`; test |
| Seed phụ thuộc giờ chạy | Mọi đơn tính từ `now`, bỏ đơn không hợp lệ kèm log; README gợi ý giờ chạy |

## 6. Danh sách task

### Backend
- [x] BE-1 Migration `booking_checkin` (2 cột, không khoá ngoại) + `schema.prisma` + `npx prisma generate`; test `SHOW INDEX` / `information_schema.KEY_COLUMN_USAGE`: không có khoá ngoại / index trên `checked_in_by_id`
- [x] BE-2 `booking.checkin.rules.ts` + unit test (biên mili giây, 7 nhánh phân loại, `TZ`)
- [x] BE-3 `staff.scope.ts`, `staff.view.ts` (`todayRange`, `gridBounds`, `toStaffBookingItem`, `summarize`) + unit test; export `byCourtOrder`
- [x] BE-4 `listStaffVenues` + `GET /api/staff/venues` + router (`noStore`, `requireAuth`, `requireRole(STAFF, ADMIN)`) + mount `app.ts` + test tích hợp (STAFF / ADMIN / CUSTOMER 403 / cụm ngừng có-không đơn)
- [x] BE-5 `getStaffSchedule` + `GET /venues/:slug/schedule` + test tích hợp (2.6: 404 không gán, lọc ngày VN, huỷ không hiện, sân ngừng, danh sách khoá, `phone: null`, ≤ 4 câu SQL, EXPLAIN `range`)
- [x] BE-6 `checkInBooking` + `POST /bookings/:id/check-in` + test tích hợp (mọi mã lỗi với `now` giả, AC-04.1/04.2, ADMIN check-in, sau check-in khách huỷ → 422, huỷ chuỗi bỏ buổi đã check-in; log: một `UPDATE` không subquery, EXPLAIN `PRIMARY`)
- [x] BE-7 `staff.concurrency.int.test.ts` 5 ca (2.6) + mutation test bằng tay, ghi kết quả vào design mục 2.8 (mới)
- [x] BE-8 Postman thư mục "Nhân viên – Lịch sân" (đăng nhập staff, danh sách cụm, lịch, check-in, cụm không gán 404, check-in lại 409); `docs/api/README.md`
- [x] BE-9 Seed: đổi gán `staff@demo.local` (TL-4), đơn hôm nay + chuỗi khach2 (mục 3), điều kiện xoá đơn khach2 trong ngày
- [x] BE-10 `npm run lint`, `npm run typecheck`, `npm test` toàn bộ API

### Frontend
- [x] FE-1 `types.ts`, `api.ts` (3 hook, polling 60 s, 401 / 403), `errors.ts` + Zod `details` + test
- [x] FE-2 `schedule.ts` hàm thuần + test (`checkInState` biên, `blockRows`, `pickVenue`, `TZ`); `lib/format.ts` `formatPhone` + test
- [x] FE-3 `app/staff/page.tsx` + `staff-schedule-page.tsx`: chọn cụm theo `?venue` (4.1), trạng thái chưa được gán, toast cụm không được gán
- [x] FE-4 `schedule-grid` + `booking-block` + `schedule-summary` + `schedule-skeleton`: cột giờ dính, cuộn ngang 375 px, vạch giờ hiện tại, 4 trạng thái + không có sân, `aria-label`, bàn phím (Tab / Enter / Esc)
- [x] FE-5 `booking-detail-sheet` + `check-in-dialog`: `tel:`, không email, nút theo `checkInState`, xác nhận, chống bấm 2 lần, xử lý mã lỗi 4.4, cập nhật cache + invalidate + test component
- [x] FE-6 Nút "Làm mới", "Cập nhật lúc …", lỗi khi tự làm mới giữ dữ liệu cũ; test polling (fake timers)
- [x] FE-7 Kiểm tay 375 px / desktop, vùng chạm 44 px, một `h1`, bàn phím; `npm run lint`, `npm run typecheck`, `npm run build`, test web

## 7. Quyết định kiến trúc

- **Mới:** [ADR-0011 – Phân quyền nhân viên theo cụm sân](../../adr/0011-phan-quyen-nhan-vien-theo-cum-san.md) (dùng lại ở bước 9 nếu Quản lý giới hạn theo cụm, bước 10 gán nhân viên, bước 11 công việc theo cụm).
- **Dùng lại:** [ADR-0009](../../adr/0009-doi-trang-thai-don-bang-update-co-dieu-kien.md) (check-in bằng `UPDATE` có điều kiện; cột ghi không khoá ngoại), [ADR-0004](../../adr/0004-gio-trong-ngay-hhmm-va-2400.md) (`24:00`), [ADR-0003](../../adr/0003-ngung-hoat-dong-thay-vi-xoa.md) (cụm / sân ngừng).

## 8. Câu hỏi mở của Tech Lead

Mỗi câu kèm đề xuất; không có ý kiến khác thì làm theo đề xuất. Q1–Q16 của requirements: thiết kế theo đề xuất mặc định.

- [ ] **TL-1 – Mã 404 của check-in là `NOT_FOUND`** (dùng lại `bookingNotFound()` của huỷ đơn – cùng module, cùng mẫu), không phải `BOOKING_NOT_FOUND` như BR-08 / AC-05.5 ghi. Lịch dùng `VENUE_NOT_FOUND` có sẵn. Đề xuất đồng ý; BA sửa tên mã trong BR-01, BR-08, AC-05.5 (không tự sửa requirements).
- [ ] **TL-2 – Kiểm quyền theo cụm bằng câu đọc thường ngay trước câu `UPDATE`**, không JOIN / subquery bảng quyền trong `UPDATE` (lý do khoá – 2.4). Hệ quả: Quản lý gỡ cụm commit đúng trong khe vài ms giữa hai câu thì check-in đó vẫn thành công (coi như xảy ra trước khi gỡ). BR-06 ghi "sân thuộc cụm được gán" trong câu `UPDATE` – đề xuất BA đổi thành "kiểm trong cùng request, ngay trước câu ghi". Đề xuất đồng ý.
- [ ] **TL-3 – `checked_in_by_id INT NULL` không khoá ngoại**, tên tra bằng một câu `IN`; tài khoản đã xoá → không hiện "bởi …". Phương án khác: thêm cột tên snapshot. Đề xuất đồng ý (không snapshot).
- [ ] **TL-4 – Seed đổi gán `staff@demo.local` còn 3 cụm** (Ánh Dương, Sao Mai, Đêm Xanh; bỏ Bình Minh, Gió Nam, Hoàng Hôn) để demo được "không được phân công" (AC-02.2) và ô chọn gọn. Đề xuất đồng ý.
- [ ] **TL-5 – API trả khối đơn + `gridStart` / `gridEnd`, web tự chia ô**; không dùng `buildCourtCells` (hàm đó cho lưới khách, theo trạng thái ô). Đề xuất đồng ý.
- [ ] **TL-6 – Cụm được gán đã ngừng hoạt động, không có đơn hôm nay:** ẩn khỏi ô chọn (BR-10) nhưng mở thẳng `?venue=` / API vẫn **200** với lưới trống (không phải 404). Đề xuất đồng ý.
- [ ] **TL-7 – Requirements lệch dữ liệu seed:** Sao Mai mở `06:00 – 23:00` (AC-01.1 ghi tới `21:30` – thực tế ô cuối `22:30`); staff được gán 6 cụm, không phải 4. Đề xuất BA sửa ví dụ AC-01.1 và mục "Liên quan".
- [ ] **TL-8 – Thêm trạng thái "Cụm sân này chưa có sân con đang hoạt động"** (cụm như Gió Nam: mọi sân ngừng, không đơn) – requirements chưa có. Đề xuất đồng ý.
- [ ] **TL-9 – Quản lý check-in được ghi `checked_in_by_id` = id Quản lý**, hiện "bởi Quản lý Demo" `[Q11]`. Đề xuất đồng ý.
- [ ] **TL-10 – Không thêm rate limit riêng cho check-in** (chỉ giới hạn chung 300 / 15 phút / IP; route cần vai trò STAFF / ADMIN). Đề xuất đồng ý. **Đã thay** sau review bảo mật T1: rate limit theo tài khoản (2.8).
- [ ] **TL-11 – Bàn phím: Tab qua các khối đơn** (theo sân → giờ), không làm ARIA `grid` với phím mũi tên (ô trống không có thao tác). Đề xuất đồng ý cho bản 1.
- [ ] **TL-12 – `GET /api/staff/venues` là route riêng** (không gộp vào lịch) để web chọn cụm mặc định trước khi gọi lịch và xử lý "chưa được gán" không cần lỗi. Đề xuất đồng ý.
- [ ] **TL-13 – Bước 9 (Quản lý huỷ hộ) không huỷ được đơn `CHECKED_IN`** (giữ `status IN (PENDING, CONFIRMED)`) trừ khi bước 9 quyết khác – ghi chú để bước 9 không vô tình mở. Đề xuất ghi nhận.
