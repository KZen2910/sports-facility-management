# Thiết kế: Đơn của tôi, huỷ đơn, hồ sơ

- **Slug:** `my-account`
- **Trạng thái:** Đã duyệt (2026-11-13; Q1–Q19 và TL-1..TL-13 chốt theo đề xuất). Cập nhật 2026-11-13 theo Q-QA-01..07 của `test-cases.md` (mục 8.1)
- **Yêu cầu:** [requirements.md](requirements.md) (Q1–Q19 chưa duyệt; thiết kế theo **đề xuất mặc định**, chỗ ghi `[Qn]` phụ thuộc đề xuất đó)
- **Google Doc:** không dùng
- **Giao diện:** không có Figma – `/account`, `/account/bookings` không thuộc 5 màn hình chính; dùng component có sẵn (shadcn, `ConfirmDialog`, `EmptyState`, `ErrorState`)
- **ADR mới:** [ADR-0008](../../adr/0008-vo-hieu-phien-bang-token-version.md) (vô hiệu phiên JWT khi đổi mật khẩu), [ADR-0009](../../adr/0009-doi-trang-thai-don-bang-update-co-dieu-kien.md) (huỷ đơn bằng `UPDATE` có điều kiện, không khoá sân / khách)

## 1. Tóm tắt giải pháp

Module API mới `me` (mount `/api/me`) cho 4 route: danh sách đơn của tôi theo tab (phân trang 10, chỉ đơn của người đang đăng nhập), huỷ đơn, sửa hồ sơ, đổi mật khẩu. **Huỷ đơn** là một câu `UPDATE … WHERE id AND user_id AND status IN (PENDING, CONFIRMED) AND start_at >= now + 24h` – đúng 1 dòng đổi thì thành công, 0 dòng thì đọc lại đơn để phân loại lỗi theo thứ tự BR-07; không cần khoá sân hay khách vì huỷ chỉ **giải phóng** chỗ / hạn mức (ADR-0009). **Đổi mật khẩu** tăng `users.token_version`; JWT mang `tv`, `requireAuth` (vốn đã đọc user mỗi request) so `tv` với DB → mọi phiên khác bị 401, phiên hiện tại nhận cookie mới (ADR-0008). Một migration: `bookings.cancelled_at`, `bookings.cancelled_by` (enum), `users.token_version`. Web: `/account` (2 form RHF + Zod, mọi vai trò) và `/account/bookings` (3 tab trên URL, thẻ đơn, hộp xác nhận huỷ).

## 2. API

Quy ước chung (giống các module trước):
- Tiền là **chuỗi Decimal** (`"300000"`); thời điểm là ISO UTC. Web tự đổi sang giờ VN.
- Mọi route `/api/me/*` qua `requireAuth`; route đơn thêm `requireRole(CUSTOMER)`. Body / query / params qua `validate(schema)`. `userId` **luôn** lấy từ `req.user.id`, không bao giờ từ request (BR-02).
- Router `me` đặt `noStore` (`Cache-Control: no-store`) ở đầu: dữ liệu cá nhân không được cache.

| Method | Đường dẫn | Quyền | Mô tả | User story |
| --- | --- | --- | --- | --- |
| GET | `/api/me/bookings?tab=upcoming\|past\|cancelled&page=` | `requireAuth` + `requireRole(CUSTOMER)` | Đơn của tôi theo tab, 10 đơn / trang, kèm `cancellable`, `cancelDeadline` | US-01, US-02 |
| POST | `/api/me/bookings/:id/cancel` | `requireAuth` + `requireRole(CUSTOMER)` | Khách huỷ đơn của mình (≥ 24 giờ trước giờ chơi) | US-02, US-03 |
| PATCH | `/api/me` | `requireAuth` (mọi vai trò) `[Q14]` + `demoReadonly` (2.10) | Sửa họ tên, số điện thoại | US-04 |
| POST | `/api/me/password` | `requireAuth` (mọi vai trò) + `demoReadonly` (2.10) + `passwordLimiter` | Đổi mật khẩu, cấp cookie mới, vô hiệu phiên khác | US-05 |

Xem hồ sơ dùng lại `GET /api/auth/me` (đã có), không thêm route. Không có `GET /api/me/bookings/:id` `[Q6]`, xem TL-5.

### 2.1 Schema Zod (`api/src/modules/me/me.schema.ts`)

```ts
// GET /api/me/bookings – query. MY_BOOKING_TABS, MyBookingTab, MY_BOOKINGS_PAGE_SIZE (= 10) nằm ở
// bookings/booking.mine.rules.ts (sau review: me phụ thuộc bookings, không ngược lại)
import { MY_BOOKING_TABS } from "../bookings/booking.mine.rules";
export const MAX_PAGE = 1000;
export const myBookingsQuerySchema = z.object({
  tab: z.enum(MY_BOOKING_TABS, { error: "Tab không hợp lệ" }).default("upcoming"),
  // chuỗi chỉ gồm chữ số (không z.coerce – cùng lý do Q-QA-04 của booking), 1..MAX_PAGE
  page: z.string().regex(/^\d+$/, "Trang không hợp lệ").transform(Number)
          .pipe(z.number().int().min(1).max(MAX_PAGE)).default(1),
});

// POST /api/me/bookings/:id/cancel – params (dùng lại positiveIntId của lib/commonSchemas)
export const bookingIdParamSchema = z.object({ id: positiveIntId });   // "abc", "0", "-1", "1.5" → 400

// PATCH /api/me – dùng lại nameSchema, phoneSchema export từ auth.schema.ts
export const updateProfileSchema = z.object({ name: nameSchema, phone: phoneSchema }, { error: AUTH_MESSAGES.bodyInvalid });

// POST /api/me/password
export const changePasswordSchema = z.object({
  currentPassword: requiredPassword,      // như loginSchema.password: chỉ kiểm có nhập, tối đa 64, KHÔNG áp quy tắc
  newPassword: newPasswordSchema,          // auth BR-03
  confirmPassword: confirmSchema,
}, { error: AUTH_MESSAGES.bodyInvalid })
  .refine((v) => v.newPassword === v.confirmPassword, { path: ["confirmPassword"], message: AUTH_MESSAGES.confirmMismatch })
  .refine((v) => v.newPassword !== v.currentPassword, { path: ["newPassword"], message: ME_MESSAGES.sameAsCurrent }); // [Q11]
```

**Thay đổi `auth.schema.ts`** (cùng PR): tách và `export` `nameSchema`, `phoneSchema`, `newPasswordSchema`, `requiredPassword`, `confirmSchema` để `me` dùng lại – không viết lại quy tắc. `nameSchema` thêm **chuẩn hoá NFC** (`toNfc` của `lib/zodText.ts`) trước trim / đếm độ dài, giống tên cụm sân (venues Q-QA-07) – áp dụng cho cả đăng ký `[TL-6]`. Web `lib/validation/auth.ts` sửa tương ứng (parity test). `ME_MESSAGES.sameAsCurrent = "Mật khẩu mới phải khác mật khẩu hiện tại"`.

`z.object` bỏ trường lạ: `email`, `role`, `passwordHash`, `id`, `tokenVersion` gửi kèm bị bỏ (AC-04.4, BR-10).

**Họ tên chặn ký tự điều khiển / định dạng** (review L3, 2026-11-15; áp cho cả đăng ký và sửa hồ sơ): `nameSchema` từ chối chuỗi có ký tự `\p{Cc}` (tab, xuống dòng, NUL, U+007F, U+0085...) hoặc `\p{Cf}` (gồm U+00AD, U+200B–U+200F, U+202A–U+202E, U+2060, U+2066–U+2069, U+FEFF) → 400 `BAD_REQUEST`, ô `name`, câu `AUTH_MESSAGES.nameInvalidChars` = **"Họ tên chứa ký tự không hợp lệ"**. Lý do: họ tên hiện ở lịch nhân viên, trang quản lý, email; ký tự vô hình / đảo hướng chữ (RLO) làm tên giả mạo trông giống người khác. Web `lib/validation/auth.ts` có cùng quy tắc + câu (parity, xem 4.6).

### 2.2 `GET /api/me/bookings` (US-01, US-02)

- **Middleware:** `requireAuth` → `requireRole(CUSTOMER)` → `validate(myBookingsQuerySchema, "query")` → controller.
- **Phân loại tab** (giờ máy chủ `now`, BR-03, `[Q3]` `[Q4]`):

| Tab | `where` (luôn có `userId = req.user.id`) | Sắp xếp |
| --- | --- | --- |
| `upcoming` | `status ∈ HOLDING_STATUSES` và `endAt > now` (gồm đơn đang diễn ra) và `startAt > now − MAX_DURATION_MINUTES` (điều kiện thừa để MySQL quét theo khoảng của index `(user_id, start_at)`; đúng nhờ **bất biến đơn ≤ 240 phút**, xem dưới) | `startAt ASC, id ASC` |
| `past` | `status ∈ HOLDING_STATUSES` và `endAt ≤ now` và `startAt < now` (thừa, cùng lý do) | `startAt DESC, id DESC` |
| `cancelled` | `status = CANCELLED` | `startAt DESC, id DESC` `[TL-4]` |

  `id` là khoá phụ để phân trang ổn định khi 2 đơn cùng giờ bắt đầu. Đơn quá giờ mà vẫn `CONFIRMED` nằm tab `past`, nhãn "Đã xác nhận" `[Q17]`.

  **Bất biến "mọi đơn dài ≤ 240 phút" `[Q-QA-05]`.** Điều kiện thừa trên chỉ đúng khi không có đơn nào dài hơn 240 phút; đơn dài hơn đang diễn ra quá 240 phút sẽ không nằm ở tab nào. Giữ bất biến bằng **một hằng số dùng chung**: code đã có `MAX_DURATION_MINUTES = 240` ở `api/src/modules/bookings/booking.schema.ts` (đây chính là hằng số mà câu hỏi QA gọi là `MAX_BOOKING_MINUTES`; không tạo hằng số thứ hai, không viết số `240` trực tiếp). Chỗ phải dùng hằng số này:
  - `booking.mine.service.ts` – điều kiện thừa của tab `upcoming` (`subMinutes(now, MAX_DURATION_MINUTES)`), kèm comment ghi bất biến và trỏ về mục này;
  - `booking.rules.ts` `assertBookingWindow` (đã dùng) – **mọi** đường tạo đơn phải đi qua hàm này: đặt một lần (đã có), đặt định kỳ (bước 7), Quản lý tạo / sửa đơn (bước 9);
  - `api/prisma/seed.ts` – đơn seed cũng ≤ 240 phút (thêm kiểm tra đơn giản khi tạo, ném lỗi nếu vượt);
  - web `features/booking/constants.ts` giữ parity như hiện có (`booking.parity.test.ts`).
  Test biên: đơn đúng 240 phút đang diễn ra (bắt đầu `now − 239 phút`) vẫn ở tab `upcoming`.
- **Truy vấn:** `findMany({ where, orderBy, skip, take: 10, select })` và `count({ where })` chạy song song (`Promise.all`, không cần transaction – sai lệch vài ms giữa 2 câu không ảnh hưởng). `page` vượt số trang → kẹp về trang cuối như `browse` (`clampPage` chuyển từ `browse.service.ts` sang `lib/pagination.ts`), `meta.page` là trang thực tế.
- **`select` chỉ cột cần** (không có `userId`, `recurringId`, `createdAt`, email…):
  `id, startAt, endAt, totalPrice, status, cancelledAt, court { id, name, sport { id, name }, venue { id, slug, name, address, isActive } }`.
- **Tính ở service** bằng hàm thuần `cancelPolicy(booking, now)` (`booking.cancel.rules.ts`, dùng chung với lệnh huỷ để giao diện và máy chủ cùng một quy tắc):
  - `cancelDeadline = startAt − 24 giờ` (ISO), `null` khi đơn `CANCELLED`;
  - `cancellable = status ∈ {PENDING, CONFIRMED} && now ≤ cancelDeadline` `[Q1]` (đúng 24:00:00 vẫn huỷ được).
  - **So tới mili giây** `[Q-QA-01]`: `now` là `new Date()` có mili giây, so trực tiếp với `startAt − 24 giờ`, không làm tròn giây. Đơn 18:00: `now` = 17:59:59.999 và 18:00:00.000 (hôm trước) → huỷ được; 18:00:00.001 → `CANCEL_DEADLINE_PASSED`. Cùng một phép so ở `cancelPolicy`, câu `UPDATE` (`start_at >= now + 24h`, cột `DATETIME(3)`) và `classifyCancelFailure`.
- **200:**
  ```json
  { "data": [ { "id": 123, "startAt": "2026-11-14T11:00:00.000Z", "endAt": "2026-11-14T12:00:00.000Z",
      "totalPrice": "300000", "status": "CONFIRMED", "cancelledAt": null,
      "cancellable": true, "cancelDeadline": "2026-11-13T11:00:00.000Z",
      "court": { "id": 5, "name": "Sân 1", "sport": { "id": 2, "name": "Pickleball" } },
      "venue": { "id": 1, "slug": "clb-pickleball-sao-mai", "name": "CLB Pickleball Sao Mai", "address": "…", "isActive": true } } ],
    "meta": { "tab": "upcoming", "page": 1, "pageSize": 10, "total": 1, "totalPages": 1, "serverTime": "2026-11-13T10:00:00.000Z" } }
  ```
  `venue.isActive = false` → web hiện tên cụm không có link (trang cụm ngừng hoạt động trả 404). `serverTime` cho web tính độ lệch đồng hồ khi tự ẩn nút "Huỷ đơn" lúc hết hạn (4.3).
- **Lỗi:** 400 `BAD_REQUEST` (tab / page sai – web đã lọc mềm nên hiếm), 401 `UNAUTHORIZED` / `SESSION_EXPIRED`, 403 `FORBIDDEN` (Nhân viên / Quản lý, AC-01.5), 429.

### 2.3 `POST /api/me/bookings/:id/cancel` (US-02, US-03)

- **Vì sao `POST …/cancel` thay vì `PATCH /bookings/:id { status }`** `[TL-1]`: huỷ là một **hành động** có quy tắc riêng (24 giờ, ghi người huỷ), không phải sửa tự do trường `status`; route `PATCH` mời gửi `status` tuỳ ý. Bước 9 (Quản lý huỷ hộ) thêm `POST /api/admin/bookings/:id/cancel` gọi cùng hàm service.
- **Middleware:** `requireAuth` → `requireRole(CUSTOMER)` → `validate(bookingIdParamSchema, "params")` → controller. Không body (body gửi kèm bị bỏ qua). Rate limit chung 300 / 15 phút / IP (BR-13).
- **Service** `cancelBooking({ bookingId, actor: { userId, kind: "CUSTOMER" }, now })` trong `api/src/modules/bookings/booking.cancel.service.ts` (đặt ở module `bookings` để bước 8 – check-in, bước 9 – huỷ hộ dùng lại cùng mẫu):

  1. **Một câu ghi có điều kiện** (autocommit, không `$transaction`):
     ```ts
     const { count } = await prisma.booking.updateMany({
       where: { id, userId, status: { in: CANCELLABLE_STATUSES }, startAt: { gte: addHours(now, 24) } },
       data:  { status: CANCELLED, cancelledAt: now, cancelledBy: CancelActor.CUSTOMER },
     });
     ```
     SQL: `UPDATE bookings SET status='CANCELLED', cancelled_at=?, cancelled_by='CUSTOMER', updated_at=? WHERE id=? AND user_id=? AND status IN ('PENDING','CONFIRMED') AND start_at >= ?`. InnoDB khoá **đúng 1 dòng** theo khoá chính rồi đánh giá lại điều kiện trên bản mới nhất đã commit, nên 2 yêu cầu huỷ song song: yêu cầu sau chờ khoá dòng, thấy `status = CANCELLED` → `count = 0`. `status` luôn đổi giá trị nên "số dòng bị đổi" = "số dòng khớp" (không vướng chế độ `CLIENT_FOUND_ROWS`). BE kiểm Prisma sinh đúng **một** câu `UPDATE` (bật log query trong test một lần); nếu không, đổi sang `tx.$executeRaw` cùng điều kiện.
  2. `count = 1` → đọc lại đơn với `select` như 2.2 → **200** `{ data: <MyBookingItem> }` (`status: "CANCELLED"`, `cancellable: false`, `cancelDeadline: null`, `cancelledAt`).
  3. `count = 0` → **phân loại** bằng một câu đọc `findFirst({ where: { id, userId }, select: { status, startAt } })` (đọc sau khi câu `UPDATE` đã xong nên thấy trạng thái mới nhất), theo đúng thứ tự BR-07:

| # | Ở đâu | Điều kiện | HTTP | `error.code` | `message` |
| --- | --- | --- | --- | --- | --- |
| 0 | middleware | chưa đăng nhập / phiên hỏng; sai vai trò | 401 / 403 | `UNAUTHORIZED`, `SESSION_EXPIRED` / `FORBIDDEN` | |
| 1 | `validate` | `:id` không phải số nguyên dương | 400 | `BAD_REQUEST` | Mã không hợp lệ |
| 2 | phân loại | không có dòng `(id, userId)` – **gồm cả đơn của người khác** `[Q8]` | 404 | `NOT_FOUND` | Không tìm thấy đơn |
| 3 | phân loại | `status = CANCELLED` | 409 | `BOOKING_ALREADY_CANCELLED` | Đơn này đã được huỷ trước đó |
| 4 | phân loại | `status = CHECKED_IN` hoặc `startAt ≤ now` | 422 | `BOOKING_NOT_CANCELLABLE` | Đơn này không thể huỷ |
| 5 | phân loại | `startAt < now + 24 giờ` | 422 | `CANCEL_DEADLINE_PASSED` | Chỉ huỷ được trước giờ chơi 24 giờ |
| – | phân loại | không rơi vào 2–5 (không thể xảy ra: trạng thái chỉ đi một chiều, `now` cố định trong request) | 409 | `BOOKING_ALREADY_CANCELLED` | (ghi `console.warn` có `bookingId`, không có dữ liệu cá nhân) |
| – | DB | chờ khoá dòng > 5 s (1205) | 503 | `SERVER_BUSY` | (errorHandler có sẵn) |

  **Cụm / sân ngừng hoạt động** `[Q-QA-06]`: huỷ **vẫn được** theo BR-06 (huỷ chỉ giải phóng chỗ). Cả câu `UPDATE` lẫn câu phân loại **không** lọc `court.isActive` / `venue.isActive` và không join `courts` / `venues` – chỉ điều kiện trên dòng `bookings`. Không thêm mã lỗi mới. Test: đơn > 24 giờ ở cụm `isActive = false` (và ở sân `isActive = false`) → 200.

  Hàm phân loại là hàm thuần `classifyCancelFailure(row | null, now)` (cùng file `booking.cancel.rules.ts`, unit test không cần DB). Đơn của người khác và đơn không tồn tại đi **cùng một nhánh** (điều kiện `userId` nằm trong `where`), nên phản hồi giống hệt nhau (không lộ mã đơn nào tồn tại). Không trả bất kỳ dữ liệu nào của đơn trong lỗi.

#### Vì sao không transaction + `FOR UPDATE` (ADR-0009)

| Tình huống | Điều xảy ra với `UPDATE` có điều kiện | Kết quả |
| --- | --- | --- |
| 2 yêu cầu huỷ cùng đơn (2 tab) | Câu sau chờ khoá dòng của câu trước, đánh giá lại điều kiện → 0 dòng | `[200, 409 BOOKING_ALREADY_CANCELLED]`, `cancelled_at` ghi đúng 1 lần (BR-09) |
| Huỷ song song với khách khác đặt **cùng khung** | Đặt sân khoá `courts`, đọc trùng bằng đọc thường (snapshot). Huỷ commit trước snapshot → đặt thấy trống → 201; sau snapshot → đặt thấy đơn cũ → 409 `BOOKING_CONFLICT` | Không bao giờ có 2 đơn giữ chỗ chồng giờ: huỷ chỉ **bớt** đơn giữ chỗ. Kết quả xấu nhất là người đặt nhận 409 và thử lại – an toàn |
| Huỷ song song với **chính khách** đặt đơn thứ 11 | Đặt sân khoá `users` rồi đếm (ADR-0007). Huỷ không khoá `users`: commit trước snapshot → đếm 9 → 201; sau → đếm 10 → 422 `BOOKING_LIMIT_REACHED` | Không bao giờ vượt 10: huỷ chỉ **giảm** số đếm. **Không cần khoá `users` khi huỷ** |
| Huỷ song song với check-in (bước 8) / Quản lý huỷ (bước 9) | Các lệnh đó cũng là `UPDATE` có điều kiện trên trạng thái → chỉ một lệnh khớp | Lệnh thua nhận lỗi theo trạng thái mới `[Q10]` |

**Thứ tự khoá toàn hệ thống** (mở rộng ADR-0005, ADR-0007): `courts` → `venues` / `sports` → `users` → dòng `bookings` (theo khoá chính). Huỷ chỉ giữ **một** khoá X trên dòng `bookings` và không xin khoá nào khác; đặt sân không bao giờ xin khoá trên dòng `bookings` có sẵn (đọc thường, chỉ `INSERT`) → không có vòng chờ. Đây cũng là lý do `cancelled_by` là **enum, không phải khoá ngoại tới `users`** `[TL-3]`: ghi cột khoá ngoại làm InnoDB lấy khoá S trên dòng `users` cha, tạo đường "giữ `bookings` rồi xin `users`" – ngược chiều đặt sân (giữ `users`, `INSERT bookings`). Hiện chưa thành vòng (đặt sân không chờ dòng `bookings` cũ) nhưng là bẫy cho bước sau, và làm test tất định 3 (2.6) chờ khoá không cần thiết.

#### Luồng xử lý

```mermaid
sequenceDiagram
    participant C as Client
    participant A as API
    participant D as MySQL
    C->>A: POST /api/me/bookings/123/cancel
    A->>A: requireAuth (so tv), requireRole(CUSTOMER), validate :id
    alt :id sai
        A-->>C: 400 BAD_REQUEST
    end
    A->>D: UPDATE bookings SET status=CANCELLED, cancelled_at, cancelled_by WHERE id=123 AND user_id=? AND status IN (PENDING, CONFIRMED) AND start_at >= now+24h
    Note over D: khoá X đúng 1 dòng theo PK, autocommit<br/>yêu cầu huỷ song song chờ ở đây rồi khớp 0 dòng
    alt chờ khoá > 5 s
        D-->>A: 1205
        A-->>C: 503 SERVER_BUSY
    end
    alt affectedRows = 1
        A->>D: SELECT đơn + sân + cụm (select như danh sách)
        A-->>C: 200 { data: đơn CANCELLED }
    else affectedRows = 0
        A->>D: SELECT status, start_at FROM bookings WHERE id=123 AND user_id=?
        alt không có dòng (không tồn tại / của người khác)
            A-->>C: 404 NOT_FOUND
        else status = CANCELLED
            A-->>C: 409 BOOKING_ALREADY_CANCELLED
        else CHECKED_IN hoặc start_at <= now
            A-->>C: 422 BOOKING_NOT_CANCELLABLE
        else start_at < now + 24h
            A-->>C: 422 CANCEL_DEADLINE_PASSED
        end
    end
```

### 2.4 `PATCH /api/me` (US-04)

- **Middleware:** `requireAuth` → `demoReadonly` (2.10) → `validate(updateProfileSchema)` → controller. Mọi vai trò `[Q14]`.
- **Body:** `{ "name": "Nguyễn Văn Bình", "phone": "+84 912 345 678" }`. Ngữ nghĩa **thay cả hai trường** `[TL-8]`: `name` bắt buộc; `phone` thiếu / `null` / `""` → xoá số (AC-04.3), có giá trị → chuẩn hoá `0912345678`. Số được trùng giữa tài khoản `[Q16]`. Email, vai trò không đổi `[Q15]`.
- **Service:** `prisma.user.update({ where: { id: req.user.id }, data: { name, phone: phone ?? null }, select: publicUserSelect })`. Tài khoản bị xoá giữa chừng (P2025) → 401 `SESSION_EXPIRED`. Một câu theo khoá chính, không giữ khoá nào khác.
- **200:** `{ data: { id, name, email, phone, role } }` (`publicUserSelect`, không có `passwordHash`, `tokenVersion`).
- **Lỗi:** 400 `BAD_REQUEST` (`details[]` theo ô, câu của auth), 401, 403 `DEMO_ACCOUNT_READONLY` (2.10, kiểm trước validate), 429 chung.

### 2.5 `POST /api/me/password` (US-05)

- **Middleware:** `requireAuth` → `demoReadonly` (2.10) → `passwordLimiter` → `validate(changePasswordSchema)` → controller.
- **Body:** `{ currentPassword, newPassword, confirmPassword }`.
- **Service** `changePassword(user: { id, tokenVersion }, input)`:
  1. Đọc `passwordHash` **và `tokenVersion`** theo `id` (không có → 401 `SESSION_EXPIRED`). `tokenVersion` khác giá trị của phiên (một lần đổi khác vừa commit sau `requireAuth`) → **409 `PASSWORD_CHANGE_CONFLICT` ngay, trước `bcrypt.compare`** (review gợi ý 1, 2026-11-15): không so mật khẩu với hash mới của lần đổi kia (sẽ ra 422 và bị limiter đếm oan), đỡ ~70 ms. Điều kiện `tokenVersion` ở bước 4 vẫn giữ cho khe giữa bước 1 và câu ghi.
  2. `bcrypt.compare(currentPassword, hash)`; sai → 422 `INVALID_CURRENT_PASSWORD` "Mật khẩu hiện tại không đúng". Dùng 422, **không** 401: 401 làm web chuyển `/login` (BR-11).
  3. `newHash = bcrypt.hash(newPassword, BCRYPT_ROUNDS)` (ngoài mọi khoá – bcrypt ~70 ms).
  4. **Ghi có điều kiện** chống đổi song song: `updateMany({ where: { id, tokenVersion: user.tokenVersion }, data: { passwordHash: newHash, tokenVersion: { increment: 1 } } })`. `count = 0` → một lần đổi mật khẩu khác (tab / máy khác) vừa commit trước → **409 `PASSWORD_CHANGE_CONFLICT`** "Mật khẩu vừa được đổi ở nơi khác, vui lòng tải lại trang" `[Q-QA-02]`.
     - **Không** dùng 401 `SESSION_EXPIRED`: errorHandler xoá cookie khi gặp mã đó; nếu 2 tab cùng trình duyệt gửi gần như cùng lúc và response thua về sau response `204`, cookie mới của request thắng bị xoá → người dùng bị đăng xuất dù đổi thành công (trái BR-12). 409 đi nhánh lỗi thường của errorHandler, **không đụng cookie**, không đổi mật khẩu.
     - Request thua chỉ tới bước này khi **cả hai** request đã qua `requireAuth` (đọc `tv` cũ) trước khi request thắng commit. Request mang `tv` cũ mà tới `requireAuth` **sau** lúc commit thì bị chặn ở đó với 401 `SESSION_EXPIRED` (xoá cookie) như mọi request khác – hành vi chung của ADR-0008, không đổi ở đây. Nghĩa là 409 thu hẹp chứ không xoá hẳn khả năng tab thua bị đăng xuất; khả năng còn lại cần request thua được gửi trước khi response `204` về nhưng tới máy chủ sau commit – rất hiếm, chấp nhận.
     - Thêm `PASSWORD_CHANGE_CONFLICT` vào danh sách mã lỗi của `AppError` (nếu có kiểu liệt kê mã).
  5. Trả `{ id, role, tokenVersion: user.tokenVersion + 1 }` cho controller.
- **Controller:** `setAuthCookie(res, signAccessToken({ id, role, tokenVersion }))` – phiên hiện tại giữ đăng nhập, cookie mới hạn 7 ngày tính từ lúc đổi (BR-12) – rồi **204** (không body). Không log body, không trả hash (BR-11).
- **Rate limit `[Q13]`:** `passwordLimiter = createRateLimiter({ windowMs: 15 phút, limit: 5, keyGenerator: (req) => "pwd:user:" + req.user.id, skipSuccessfulRequests: true, requestWasSuccessful: (_req, res) => res.statusCode !== 422, message: "Bạn đã thử quá nhiều lần. Vui lòng thử lại sau 15 phút" })`.
  - Thêm tuỳ chọn `requestWasSuccessful` vào `createRateLimiter` (truyền thẳng cho express-rate-limit). Chỉ **lần sai mật khẩu hiện tại** (422) bị đếm; 400 (gõ sai quy tắc) và 204 không đếm (BR-13).
  - express-rate-limit tăng bộ đếm **khi request tới** và trừ lại khi request "thành công", nên 10 request sai gửi song song không lọt quá 5. Vượt → 429 kể cả lần nhập đúng (AC-05.4).
  - Khoá theo tài khoản (đã đăng nhập): nhiều người chung wifi không chặn nhau; kẻ có cookie đổi IP vẫn bị đếm. Tiền tố `pwd:` để không dùng chung bộ đếm với `bookingLimiter` nếu sau này dùng chung store.
  - `NODE_ENV=test` → 1000; test 429 dựng router với limiter nhỏ (như booking TC-050: `createMeRouter({ passwordLimiter })`).
- **Lỗi:**

| Thứ tự | Điều kiện | HTTP | `error.code` | Cookie |
| --- | --- | --- | --- | --- |
| 1 | chưa đăng nhập / `tv` lệch (requireAuth) | 401 | `UNAUTHORIZED` / `SESSION_EXPIRED` | `SESSION_EXPIRED` xoá cookie |
| 2 | email trong `DEMO_READONLY_EMAILS` (2.10) | 403 | `DEMO_ACCOUNT_READONLY` | giữ |
| 3 | vượt 5 lần sai / 15 phút | 429 | `TOO_MANY_REQUESTS` | giữ |
| 4 | body sai (`details[]`: thiếu ô, mật khẩu mới sai quy tắc, nhập lại không khớp, trùng mật khẩu hiện tại) | 400 | `BAD_REQUEST` | giữ |
| 5 | user không còn (bước 1) | 401 | `SESSION_EXPIRED` | xoá |
| 6 | `tokenVersion` đọc ở bước 1 khác của phiên (trước bcrypt) | 409 | `PASSWORD_CHANGE_CONFLICT` | **giữ** |
| 7 | sai mật khẩu hiện tại | 422 | `INVALID_CURRENT_PASSWORD` | giữ |
| 8 | `updateMany` count = 0 (đổi song song, thua) | 409 | `PASSWORD_CHANGE_CONFLICT` | **giữ** |
| – | thành công | 204 | – | đặt cookie mới (`tv` + 1) |

  403, 409 không bị `passwordLimiter` đếm (chỉ đếm 422; `demoReadonly` còn đứng trước limiter).

### 2.6 Vô hiệu phiên: `token_version` (ADR-0008)

- **Token:** `signAccessToken({ id, role, tokenVersion })` ký payload `{ role, tv: tokenVersion }`, `sub`, `exp` như cũ. `login` / `register` đọc thêm `tokenVersion` (không đưa vào response: service trả `{ user: PublicUser, tokenVersion }` hoặc controller đọc riêng).
- **`requireAuth`:**
  1. `verify` như cũ → lấy `sub` và `tv`. `tv` **thiếu** → coi là `0` (token cấp trước khi deploy, và token test tự ký không có `tv` vẫn chạy) `[TL-7]`; `tv` có nhưng không phải số nguyên ≥ 0 → 401 `SESSION_EXPIRED`.
  2. `findUnique` user: `select { id, role, tokenVersion }` (vẫn **1** câu như cũ, thêm 1 cột).
  3. `tv !== user.tokenVersion` → 401 `SESSION_EXPIRED` (errorHandler xoá cookie).
  4. `req.user = { id, role, tokenVersion }` (sửa `types/express.d.ts`).
- **Vì sao không `password_changed_at` + so `iat`** `[TL-2]`: `iat` chỉ chính xác tới **giây**. Token mới cấp ngay sau khi đổi (cùng giây) có `iat` = giây đổi mật khẩu; token cũ cấp trong **cùng giây** đó (đăng nhập ở máy khác ngay trước khi đổi) cũng vậy → phải chọn giữa "từ chối luôn token mới" (`iat ≤ changedAt`) hoặc "lọt token cũ" (`iat < changedAt`), hoặc làm tròn / cộng 1 giây khó giải thích. Số phiên bản là so sánh bằng nhau, không phụ thuộc đồng hồ, và dùng lại được cho "đăng xuất mọi thiết bị" (ADR-0002 đã gợi ý đúng cột này).
- **Ảnh hưởng test cũ:**
  - `signAccessToken` đổi chữ ký (bắt buộc `tokenVersion`): sửa các lời gọi trong `middlewares/auth.test.ts` (7 chỗ, thêm `tokenVersion: 0`); `auth.token.test.ts` (TC-112) thêm kiểm `payload.tv === 0`.
  - Token tự ký không có `tv` (`auth.flow.test.ts`, `auth.http.test.ts`, `booking.create.int.test.ts`) **không phải sửa** (thiếu `tv` = 0, user mới có `token_version = 0`).
  - `rateLimit.test.ts` gán `req.user = { id, role }` → thêm `tokenVersion: 0` (lỗi kiểu, không đổi logic).
  - Test mới (`auth.test.ts` / `me.password.int.test.ts`): `tv` lệch → 401 + xoá cookie; `tv` = `"1"`, `-1`, `1.5` → 401; thiếu `tv` khi DB = 0 → qua; thiếu `tv` khi DB = 1 → 401.

### 2.7 Test đồng thời (`me.concurrency.int.test.ts`)

Mỗi ca chạy ≥ 10 vòng, kiểm DB sau mỗi vòng. Ngoài ca `Promise.all` thường, có **ca tất định** dùng kỹ thuật của booking 2.8 (test giữ khoá dòng, poll `information_schema.innodb_trx` tới khi request đang `LOCK WAIT`, rồi nhả):

1. **2 yêu cầu huỷ cùng đơn** song song → `[200, 409 BOOKING_ALREADY_CANCELLED]`; `cancelled_at` không đổi sau lần thứ 2. Tất định: test giữ `SELECT … FROM bookings WHERE id = ? FOR UPDATE`, bắn 2 yêu cầu, chờ cả 2 `LOCK WAIT`, nhả → đúng 1 thành công.
2. **Huỷ song song với khách khác đặt cùng khung** → kết quả ∈ `{[200, 201], [200, 409 BOOKING_CONFLICT]}`, không bao giờ 2 đơn giữ chỗ chồng giờ. Tất định: test giữ khoá dòng `courts` → yêu cầu đặt chờ; gửi huỷ → **200 ngay** (huỷ không cần khoá sân); nhả → đặt **201** (snapshot tạo sau khi huỷ đã commit).
3. **Huỷ song song với khách (đang có 10 đơn sắp tới) đặt đơn thứ 11** → `{[200, 201], [200, 422 BOOKING_LIMIT_REACHED]}`, số đơn sắp tới không bao giờ > 10. Tất định: test giữ khoá dòng `users` của khách → yêu cầu đặt chờ ở câu khoá khách; gửi huỷ → **200 ngay** (không chạm `users`, không có khoá ngoại mới); nhả → đặt **201**.
4. **2 lần đổi mật khẩu song song** cùng phiên, cùng mật khẩu hiện tại → `[204, 409 PASSWORD_CHANGE_CONFLICT]` `[Q-QA-02]`, `token_version` tăng đúng 1, hash khớp mật khẩu của request `204`; response `409` **không** có `Set-Cookie` xoá `access_token`. (Với `Promise.all` thường, request thứ hai có thể tới `requireAuth` sau khi request đầu commit → `401 SESSION_EXPIRED`; kết quả hợp lệ ∈ `{[204, 409], [204, 401]}`.) Tất định: test giữ khoá dòng `users` sau khi cả 2 request đã qua `requireAuth` (poll tới khi cả 2 `LOCK WAIT` ở câu `updateMany`), nhả → đúng `[204, 409]`.
- Mọi ca: `getDeadlockRetryCount() === 0` (đặt sân vẫn bọc `withDeadlockRetry`).
- **Mutation test bằng tay** (ghi kết quả vào mục 2.9 khi BE xong): bỏ điều kiện `status IN (...)` khỏi `where` → ca 1 phải đỏ (cả hai 200); bỏ `userId` khỏi `where` của `UPDATE` → test "huỷ đơn người khác → 404, đơn không đổi" phải đỏ.

### 2.8 Cấu trúc module

```
api/src/modules/me/
  me.routes.ts        createMeRouter({ passwordLimiter, demoReadonlyEmails }) – noStore, requireAuth ở đầu router;
                      GET /bookings, POST /bookings/:id/cancel (requireRole CUSTOMER); PATCH /; POST /password
  me.demo.ts          createDemoReadonlyGuard(emails), demoAccountReadonly() – 2.10
  me.controller.ts    listMyBookings, cancelMyBooking, updateProfile, changePassword (đặt cookie mới)
  me.service.ts       updateProfile, changePassword
  me.schema.ts        2.1 + ME_MESSAGES
  me.rateLimit.ts     PASSWORD_LIMIT, passwordLimiter
api/src/modules/bookings/
  booking.mine.rules.ts      MY_BOOKING_TABS, MyBookingTab, MY_BOOKINGS_PAGE_SIZE, MyBookingsListQuery
  booking.mine.service.ts    listMyBookings(userId, query, now) – select, where theo tab, phân trang
                             (không import ../me/*: me phụ thuộc bookings, không ngược lại)
  booking.cancel.service.ts  cancelBooking({ bookingId, actor, now })
  booking.cancel.rules.ts    CANCEL_NOTICE_HOURS = 24, CANCELLABLE_STATUSES, cancelPolicy, classifyCancelFailure (thuần)
api/src/modules/auth/  auth.schema.ts (export + NFC), auth.token.ts (tv), auth.service.ts (đọc tokenVersion)
api/src/middlewares/   auth.ts (so tv), rateLimit.ts (requestWasSuccessful)
api/src/lib/pagination.ts   clampPage (chuyển từ browse.service.ts)
api/src/types/express.d.ts  req.user.tokenVersion
app.ts: app.use("/api/me", meRouter)
```

Service đơn đặt nằm trong `bookings` (logic đơn ở một chỗ, bước 8 / 9 dùng lại); `me` chỉ là cửa vào HTTP theo người đang đăng nhập. Mỗi hàm nhận `now` để test cố định "bây giờ" (biên 24 giờ AC-03.3).

### 2.9 Kết quả BE: kiểm query, mutation test, chỗ khác thiết kế (2026-11-15)

**Câu SQL của lệnh huỷ** (log query Prisma, `me.query.int.test.ts` – TC-030): `updateMany` sinh **đúng một** câu, không cần đổi sang `$executeRaw`:
`UPDATE bookings SET status = ?, cancelled_at = ?, cancelled_by = ?, updated_at = ? WHERE (bookings.id = ? AND bookings.user_id = ? AND bookings.status IN (?,?) AND bookings.start_at >= ?)` – không transaction, không `FOR UPDATE`, không chạm `courts` / `users` / `venues`. Nhánh lỗi: `UPDATE` (0 dòng) + 1 `SELECT status, start_at` phân loại.

**Mutation test bằng tay** (sửa `booking.cancel.service.ts`, chạy test, rồi khôi phục bằng `git checkout`):

| Đột biến | Test chạy | Kết quả |
| --- | --- | --- |
| Bỏ `status: { in: CANCELLABLE_STATUSES }` khỏi `where` của `UPDATE` | `me.concurrency.int.test.ts` TC-080, TC-081 | **Đỏ** cả hai: `expected [200, 200] to deeply equal [200, 409]` |
| Bỏ `userId` khỏi `where` của `UPDATE` | `me.bookings.int.test.ts` TC-023 | **Đỏ**: đơn của KB bị chuyển `CANCELLED` (`expected [{ status: 'CANCELLED', … }] to deeply equal [{ status: 'CONFIRMED', … }]`) |

**Chỗ khác thiết kế (đã làm, cần biết):**
- Đọc lại đơn sau khi huỷ thành công: Prisma nạp `court` / `sport` / `venue` bằng 3 câu `SELECT … WHERE id IN (?)` riêng, nên là 4 câu `SELECT` (không khoá) chứ không phải "1 `SELECT`" như 2.3 / TC-030. Câu ghi vẫn đúng một.
- `GET /api/me/bookings`: `count` và `findMany` chạy song song như 2.2; khi `page` vượt số trang, đọc lại thêm một lần đúng trang cuối (không biết trước `total`). Không có dữ liệu → không đọc lại.
- `login` / `register` trong `auth.service.ts` trả `{ user, tokenVersion }` (phương án "service trả" của 2.6); test có Prisma giả (`auth.service.test.ts`, `auth.flow.test.ts`) thêm `tokenVersion: 0` vào dữ liệu giả – ngoài danh sách "ảnh hưởng test cũ" của 2.6.
- ~~`classifyCancelFailure(row, now, bookingId)` nhận thêm `bookingId` để ghi cảnh báo nhánh "không thể".~~ Sau review (gợi ý 2): `classifyCancelFailure(row, now)` thuần, trả `{ error, unclassified }`; `cancelBooking` ghi `console.warn` (chỉ mã đơn) khi `unclassified`.
- `confirmPassword: ""` ở đổi mật khẩu trả 2 lỗi cùng ô (`Vui lòng nhập lại mật khẩu` + `Mật khẩu nhập lại không khớp`) – giống hệt `registerSchema` hiện có.
- TC-071 ca 2 của `test-cases.md` (4 × 422, 1 × 204, 1 × 422, rồi lần đúng → `204`) mâu thuẫn TC-070 / AC-05.4: sau 5 lần 422 thì request kế tiếp là `429`. Test viết theo AC-05.4: lần sai thứ 5 vẫn `422` (chứng minh `204` không bị đếm), request sau đó `429`. QA cần sửa kỳ vọng TC-071.
- Postman: thư mục tên **"Khách – Tài khoản"** (test-cases.md gọi "Tài khoản của tôi").

**Sửa sau review code + bảo mật (2026-11-15):**
- M1: tài khoản demo chỉ đọc (2.10).
- L1: seed `upsert` tài khoản demo, nhánh `update` tăng `tokenVersion` → phiên cũ của tài khoản demo hết hiệu lực sau mỗi lần seed (mật khẩu vừa bị ghi đè).
- L3: `nameSchema` chặn ký tự điều khiển / định dạng (2.1).
- L4: hạn gỡ đường "thiếu `tv` = 0" ghi trong ADR-0008.
- Đảo chiều phụ thuộc: hằng số tab / cỡ trang sang `booking.mine.rules.ts` (2.1, 2.8).
- `changePassword` so `tokenVersion` trước bcrypt (2.5 bước 1).
- `cancelBooking` map `actor.kind` → `CancelActor` qua bảng `CANCELLED_BY` (bước 9 thêm `ADMIN` vào union và bảng), không ghi cứng `CUSTOMER`.
- Seed: kiểu `SeedBookingRow` (giờ là `Date`), bỏ ép kiểu `as Date`.

### 2.10 Tài khoản demo chỉ đọc (review bảo mật M1, 2026-11-15)

Trên bản demo công khai mọi người dùng chung tài khoản thử (README); một người đổi mật khẩu hoặc họ tên là khoá / làm bẩn tài khoản của những người còn lại.

- **Biến môi trường tuỳ chọn** `DEMO_READONLY_EMAILS` (`config/envSchema.ts`, `api/.env.example`): danh sách email phân tách dấu phẩy; bỏ khoảng trắng, đổi chữ thường. Chỉ đặt ở bản demo công khai. Không đặt / rỗng → không chặn ai, **không thêm câu SQL nào** (hành vi như trước).
- **Middleware `demoReadonly`** (`me.demo.ts`, `createDemoReadonlyGuard(emails)`): sau `requireAuth`, đọc `email` theo `req.user.id` (một câu theo khoá chính; không còn tài khoản → 401 `SESSION_EXPIRED`); email trong danh sách → **403 `DEMO_ACCOUNT_READONLY` "Tài khoản demo không cho đổi mật khẩu hoặc hồ sơ"**.
- Gắn ở `PATCH /api/me` và `POST /api/me/password`, **trước** `passwordLimiter` và `validate`: không chạy bcrypt, không bị đếm vào giới hạn đổi mật khẩu, body sai cũng nhận 403. Đơn của tôi / huỷ đơn không bị chặn (seed tạo lại đơn mỗi lần chạy).
- `createMeRouter({ demoReadonlyEmails })` để test dựng router với danh sách riêng (`me.demo.int.test.ts`).
- Web (đã làm, xem 4.6): `DEMO_ACCOUNT_READONLY` → `FormAlert` ở form hồ sơ / đổi mật khẩu, câu như API, không đăng xuất.

## 3. Database

Một migration **`my_account_cancel_and_token_version`**:

| Bảng | Thay đổi | Lý do |
| --- | --- | --- |
| `bookings` | `cancelled_at DATETIME(3) NULL` | Lúc huỷ `[Q5]`; hiện "Đã huỷ lúc …" trên thẻ; bước 9, thống kê dùng lại |
| `bookings` | `cancelled_by ENUM('CUSTOMER','ADMIN') NULL` (Prisma `enum CancelActor`) | Ai huỷ `[Q5]`; enum, **không** khoá ngoại (2.3, `[TL-3]`) |
| `users` | `token_version INT NOT NULL DEFAULT 0` | Vô hiệu phiên khi đổi mật khẩu `[Q12]`, ADR-0008 |

Prisma:
```prisma
enum CancelActor { CUSTOMER ADMIN }
// model User
tokenVersion Int @default(0) @map("token_version")   // tăng 1 mỗi lần đổi mật khẩu (ADR-0008)
// model Booking
cancelledAt  DateTime?    @map("cancelled_at")       // UTC
cancelledBy  CancelActor? @map("cancelled_by")
```

- **Không thêm index.** Truy vấn tab dùng `@@index([userId, startAt])` (đã thêm ở bước 5); điều kiện thừa `startAt > now − 240'` / `startAt < now` (2.2) cho phép quét theo khoảng. Số đơn mỗi khách nhỏ (giới hạn 10 đơn sắp tới), tab `cancelled` lọc `status` trên các dòng của một khách là đủ.
- Cột mới đều `NULL` / có mặc định → `ALTER TABLE` chạy tức thì trên MySQL 8, không cần dữ liệu chuyển đổi. Đơn `CANCELLED` cũ (seed) có `cancelled_at = NULL`: web không hiện dòng "Đã huỷ lúc".
- **Seed** `[TL-10]`: cho `customer@demo.local` thêm đơn để thử đủ trường hợp – 1 đơn sắp tới còn > 24 giờ (huỷ được), 1 đơn trong 24 giờ tới (quá hạn huỷ), ≥ 11 đơn đã qua (thử phân trang trang 2), 1 đơn `CHECKED_IN` đã qua, đơn `CANCELLED` có `cancelled_at`, `cancelled_by = CUSTOMER`. Tổng đơn sắp tới vẫn < 10. Cập nhật `docs/api/README.md` mô tả dữ liệu thử.
  - **Giờ tính theo lúc chạy seed** `[Q-QA-07]`: đơn "trong 24 giờ tới" = mốc 30 phút kế tiếp + 2 giờ (giờ VN), như đơn hôm nay của `khach2`; nếu khung đó ngoài giờ mở cửa của cụm mặc định thì dùng cụm mở tới 24:00 ("Đêm Xanh"); vẫn không được thì bỏ qua đơn này và in một dòng cảnh báo. Đơn "huỷ được" ≥ 3 ngày sau lúc chạy. Seed chạy lại 2 lần không nhân đôi (xoá rồi tạo lại đơn tương lai của khách demo như hiện có).
  - **README** (`docs/api/README.md`) ghi: "Chạy lại `npm run db:seed` trước khi nghiệm thu / chạy Postman" (đơn tương đối theo giờ chạy; Postman huỷ mất đơn "huỷ được").

```mermaid
erDiagram
    users ||--o{ bookings : "đặt"
    courts ||--o{ bookings : "được đặt"
    venues ||--o{ courts : "có"
    sports ||--o{ courts : "môn"
    users {
        int id PK
        varchar email
        varchar password_hash
        varchar name
        varchar phone
        enum role
        int token_version "MỚI, default 0"
    }
    bookings {
        int id PK
        int user_id FK "index (user_id, start_at)"
        int court_id FK "index (court_id, start_at, end_at)"
        datetime start_at
        datetime end_at
        decimal total_price
        enum status
        datetime cancelled_at "MỚI, NULL"
        enum cancelled_by "MỚI, CUSTOMER | ADMIN, NULL"
        int recurring_id FK "NULL"
    }
    courts {
        int id PK
        int venue_id FK
        int sport_id FK
        varchar name
    }
    venues {
        int id PK
        varchar slug
        varchar name
        varchar address
        boolean is_active
    }
    sports {
        int id PK
        varchar name
    }
```

## 4. Frontend

| Màn hình | Đường dẫn | Server / Client | API dùng | Figma | Ghi chú |
| --- | --- | --- | --- | --- | --- |
| Hồ sơ | `/account` | `page.tsx` server (`requireArea("/account")` → `CurrentUser`), 2 form client | `PATCH /api/me`, `POST /api/me/password`, `GET /api/auth/me` (cache `["me"]`) | Không | Mọi vai trò; layout có sẵn `privateMetadata` (noindex) + `AreaGate`; `robots.ts` đã chặn `/account` |
| Đơn của tôi | `/account/bookings` | `page.tsx` server (`requireArea("/account/bookings")` – chỉ CUSTOMER, đọc `searchParams`), nội dung client | `GET /api/me/bookings`, `POST /api/me/bookings/:id/cancel` | Không | Thay `ComingSoon`; Nhân viên / Quản lý → "Không có quyền" (AreaGate có sẵn) |

Link "Hồ sơ" trong menu người dùng đã có cho cả 3 vai trò (`features/auth/nav.ts`), header dùng chung cho `/staff`, `/admin` `[Q14]` – chỉ cần kiểm lại, không thêm mục vào `ADMIN_NAV`.

### 4.1 `/account/bookings` (US-01, US-02, US-03)

**URL** `?tab=upcoming|past|cancelled&page=N` – lọc **mềm** (`features/my-bookings/search-params.ts`, có test): tab sai (hoặc là mảng) → `upcoming` **và bỏ luôn `page`** (trang 1) `[Q-QA-03]`, đúng chữ AC-01.2 – `?tab=abc&page=2` → Sắp tới, trang 1; tab thiếu → `upcoming`, `page` vẫn đọc như thường; page không phải `^\d+$` hoặc < 1 → 1; đổi tab → về trang 1 (AC-01.2). Đổi tab / trang bằng `window.history.pushState` (nút Back quay lại tab trước; không bắt server render lại `requireArea` – cùng lý do booking 4.8). `meta.page` khác URL (trang vượt quá) → `replaceState` về `meta.page`.

**Dữ liệu** (`features/my-bookings/api.ts`):

| Hook | Key | Ghi chú |
| --- | --- | --- |
| `useMyBookings(tab, page)` | `["my-bookings", tab, page]` | `placeholderData: keepPreviousData` khi đổi trang; staleTime 0; **không** đặt key bắt đầu bằng `"me"` – `startSession` giữ lại query có `queryKey[0] === "me"` khi người khác đăng nhập, sẽ lộ đơn của phiên trước |
| `useCancelBooking()` | mutation | thành công → `setQueryData` thẻ đơn thành "Đã huỷ" ngay, rồi `invalidateQueries(["my-bookings"])` (cả 3 tab) và `invalidateQueries(availabilityKey(venue.slug, vnDateOf(startAt)))` (lưới trang cụm / trang đặt tươi lại, BR-08) |

**Component** (`features/my-bookings/components/`):
- `my-bookings-page.tsx` – `h1` "Đơn của tôi"; thanh tab `nav aria-label="Loại đơn"` gồm 3 link "Sắp tới" / "Đã qua" / "Đã huỷ" (`aria-current="page"`, cao 44 px, cuộn ngang ở 375 px); dòng "N đơn" (`meta.total`); 4 trạng thái:
  - **Đang tải:** `my-bookings-skeleton.tsx` – 3 thẻ xám (AC-01.4).
  - **Lỗi:** `ErrorState` "Không tải được danh sách đơn" + "Thử lại" (`refetch`).
  - **Rỗng:** `EmptyState` theo tab – "Bạn chưa có đơn sắp tới" + nút "Tìm sân" (`/venues`); "Chưa có đơn đã qua"; "Chưa có đơn đã huỷ" (AC-01.3).
  - **Có dữ liệu:** danh sách `ul` các `booking-card` + `pagination`.
- `booking-card.tsx` (`li > article`) – dòng đầu: mã `#123` + nhãn trạng thái; tên cụm (link `/venues/[slug]` khi `venue.isActive`, không thì chữ thường); "Sân 1 · Pickleball"; ngày `formatWeekdayDate(vnDateOf(startAt))` → "Thứ Bảy 14/11/2026"; giờ `formatTimeRange(startAt, endAt)` → "18:00 – 19:00" (nửa đêm "23:00 – 24:00", BR-05); tổng `formatVnd` → "300.000 ₫"; dòng phụ "Thanh toán tại sân" `[Q7]`. Phần chân thẻ theo trạng thái:
  - `cancellable` → "Huỷ được trước 18:00 Thứ Sáu 13/11/2026" (`formatDeadline(cancelDeadline)`) + nút "Huỷ đơn" (outline destructive, cao 44 px, `aria-label="Huỷ đơn #123"`);
  - tab `upcoming`, `PENDING` / `CONFIRMED` mà không `cancellable` → "Đã quá hạn huỷ online (trước giờ chơi 24 giờ)" `[Q19]`;
  - `CANCELLED` có `cancelledAt` → "Đã huỷ lúc 17:05 Thứ Sáu 13/11/2026".
- `booking-status-badge.tsx` – BR-04 `[Q17]`: `PENDING` "Chờ xác nhận" (vàng, `Clock`), `CONFIRMED` "Đã xác nhận" (xanh lá, `CircleCheck`), `CHECKED_IN` "Đã nhận sân" (xanh dương, `MapPinCheck`), `CANCELLED` "Đã huỷ" (xám, `CircleX`). Luôn có chữ + icon, không chỉ màu; tương phản AA. Bảng nhãn đặt ở `features/my-bookings/status.ts` (bước 8, 9 dùng lại).
- `cancel-booking-dialog.tsx` – dùng `ConfirmDialog` (thêm prop `cancelLabel`, mặc định "Huỷ" để không vỡ chỗ cũ). Chữ chốt `[Q-QA-04]` (tiêu đề ngắn cho 375 px, đủ thông tin ở nội dung; BA sửa AC-03.1 theo):
  - tiêu đề: `Huỷ đơn #123?`
  - nội dung: `Sân 1, CLB Pickleball Sao Mai, 18:00 – 19:00 Thứ Bảy 14/11/2026` (`{court.name}, {venue.name}, {formatTimeRange} {formatWeekdayDate}`)
  - nút: "Huỷ đơn" (destructive) và "Giữ lại". Focus vào hộp, `Esc` = "Giữ lại" (Radix AlertDialog có sẵn). Đang gửi → nút khoá, chữ "Đang huỷ…", không đóng được (`pending`). Chống bấm 2 lần: `ConfirmDialog` đã khoá theo `pending`; thêm cờ `useRef` như booking `confirm-bar` (AC-03.7).
- `pagination.tsx` – tách `pageItems` (hàm thuần sẵn có trong `features/browse/components/pagination.tsx`) sang `lib/pagination.ts` để dùng chung; component mới nhận `page`, `totalPages`, `onPageChange` (nút, không phải link). Ẩn khi `totalPages ≤ 1`. Browse giữ nguyên component của mình (chỉ đổi import `pageItems`).

**Tự ẩn nút khi hết hạn (AC-03.5):** hook `useServerNow(serverTime)` tính độ lệch `serverTime − Date.now()` lúc nhận dữ liệu và cập nhật mỗi 30 giây; thẻ hiện nút khi `cancellable && serverNow ≤ cancelDeadline`. Chỉ là gợi ý giao diện – máy chủ luôn kiểm lại (BR-06).

**Xử lý kết quả huỷ** (`features/my-bookings/errors.ts`, bảng 4.3):
- 200 → đóng hộp, toast "Đã huỷ đơn #123", đơn rời tab "Sắp tới" (refetch), focus về tiêu đề danh sách.
- 409 / 422 / 404 → đóng hộp, toast lỗi theo mã, **refetch** danh sách (nút biến mất / đơn đổi trạng thái).
- 401 → `router.push("/login?next=" + encodeURIComponent(pathname + search))`.
- 403 → câu "Chỉ tài khoản khách hàng có đơn đặt sân".
- mạng / 500 / 503 / 429 → **giữ hộp mở**, hiện lỗi trong hộp ("Không huỷ được đơn, vui lòng thử lại"), thẻ giữ trạng thái cũ.

### 4.2 `/account` (US-04, US-05)

- `page.tsx` (server): `requireArea("/account")` → `<ProfilePage user={user} />`. `h1` "Hồ sơ". Khách hàng thấy link "Đơn của tôi →" (`/account/bookings`). `loading.tsx` (đã có) là skeleton 2 thẻ form; thêm `error.tsx` "Không tải được hồ sơ" + "Thử lại" (`reset()`) (AC-04.5).
- `profile-form.tsx` (client, RHF + `zodResolver(profileFormSchema)`):
  - Ô "Họ tên" (bắt buộc), "Số điện thoại" (tuỳ chọn, `inputMode="tel"`, `autoComplete="tel"`); "Email" và "Vai trò" chỉ hiển thị (`dl`, không phải input khoá).
  - Giá trị đầu từ `useMe()` có `initialData = user` của server.
  - Nút "Lưu" khoá khi `!isDirty` hoặc đang gửi ("Đang lưu…") (AC-04.5).
  - Thành công → `queryClient.setQueryData(ME_QUERY_KEY, data)` (header đổi tên ngay, AC-04.2), `reset(data)` để `isDirty = false`, toast "Đã cập nhật thông tin". 400 → lỗi theo ô từ `details` (`toFormError`). 401 → `/login?next=/account`.
- `change-password-form.tsx` (client, RHF + `zodResolver(changePasswordFormSchema)`):
  - 3 ô `type="password"`: "Mật khẩu hiện tại" (`autoComplete="current-password"`), "Mật khẩu mới" và "Nhập lại mật khẩu mới" (`autoComplete="new-password"`); gợi ý quy tắc dưới ô mật khẩu mới. Nút "Hiện / ẩn" mật khẩu (nếu thêm) có `aria-label`.
  - 204 → `reset()` 3 ô, toast "Đã đổi mật khẩu" (cookie mới do API đặt; không đổi cache).
  - 422 `INVALID_CURRENT_PASSWORD` → `setError("currentPassword")` + xoá trắng ô đó (AC-05.2).
  - 429 → `FormAlert` "Bạn đã thử quá nhiều lần. Vui lòng thử lại sau 15 phút" (AC-05.4).
  - 409 `PASSWORD_CHANGE_CONFLICT` `[Q-QA-02]` → `FormAlert` "Mật khẩu vừa được đổi ở nơi khác, vui lòng tải lại trang" kèm nút **"Tải lại trang"** (`window.location.reload()`); **không** đăng xuất, không chuyển `/login`, không xoá cache; `reset()` 3 ô (mật khẩu vừa gõ đã không còn đúng). Sau khi tải lại, trình duyệt dùng cookie hiện có: cookie mới của tab thắng (cùng trình duyệt) → vẫn đăng nhập; tab ở máy khác → request kế tiếp 401 → `/login` như bình thường.
  - 401 → `/login?next=/account` (AC-05.5).
- **Schema web** `lib/validation/account.ts`: `profileFormSchema`, `changePasswordFormSchema` ghép từ phần export của `lib/validation/auth.ts` (thêm NFC cho họ tên ở cả hai bên). Test parity `account.parity.test.ts` chạy cùng bộ ca với `me.schema.test.ts` (họ tên 1 / 2 / 100 / 101 ký tự, NFD; số `+84 912 345 678`, `091234567`, `""`; mật khẩu thiếu số, 65 ký tự, trùng hiện tại, nhập lại lệch).

### 4.3 Thông báo theo mã lỗi

| `error.code` | Thông báo hiển thị | Ở đâu |
| --- | --- | --- |
| `CANCEL_DEADLINE_PASSED` | Chỉ huỷ được trước giờ chơi 24 giờ | toast + refetch |
| `BOOKING_ALREADY_CANCELLED` | Đơn này đã được huỷ trước đó | toast + refetch |
| `BOOKING_NOT_CANCELLABLE` | Đơn này không thể huỷ | toast + refetch |
| `NOT_FOUND` | Không tìm thấy đơn | toast + refetch |
| `INVALID_CURRENT_PASSWORD` | Mật khẩu hiện tại không đúng | dưới ô mật khẩu hiện tại |
| `PASSWORD_CHANGE_CONFLICT` | Mật khẩu vừa được đổi ở nơi khác, vui lòng tải lại trang | `FormAlert` form đổi mật khẩu + nút "Tải lại trang"; không đăng xuất |
| `DEMO_ACCOUNT_READONLY` (403, 2.10) | Tài khoản demo không cho đổi mật khẩu hoặc hồ sơ | `FormAlert` form hồ sơ / đổi mật khẩu; không đăng xuất (thêm sau review M1) |
| `TOO_MANY_REQUESTS` | Đổi mật khẩu: "Bạn đã thử quá nhiều lần. Vui lòng thử lại sau 15 phút"; nơi khác: "Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút" | form / hộp huỷ |
| `BAD_REQUEST` | câu theo ô (auth BR-01, BR-03, BR-04; họ tên có ký tự điều khiển / vô hình: "Họ tên chứa ký tự không hợp lệ" – 2.1) | dưới ô |
| `UNAUTHORIZED`, `SESSION_EXPIRED` | – | chuyển `/login?next=…` |
| `FORBIDDEN` | Chỉ tài khoản khách hàng có đơn đặt sân | |
| `SERVER_BUSY`, `INTERNAL_ERROR`, `NETWORK_ERROR` | Không huỷ được đơn, vui lòng thử lại / Không lưu được, vui lòng thử lại | trong hộp / form |

### 4.4 Hàm định dạng mới (`lib/format.ts`, có test chạy với `TZ=America/New_York`)

- `formatDeadline(iso)` → `"18:00 Thứ Sáu 13/11/2026"` (giờ VN + `formatWeekdayDate`); dùng cho hạn huỷ và "Đã huỷ lúc".
- Dùng lại: `formatVnd`, `formatWeekdayDate`, `formatTimeRange`, `vnDateOf` (browse). Không định dạng ngày / tiền trong component.

### 4.5 Tổ chức code `web/src/features/my-bookings/` và `features/account/`

`my-bookings/`: `types.ts`, `api.ts`, `search-params.ts`, `status.ts`, `errors.ts`, `use-server-now.ts`, `components/` (4.1); test `search-params.test.ts`, `errors.test.ts`, `status.test.ts`, test component `booking-card` (hiện nút / ghi chú quá hạn / dòng đã huỷ theo dữ liệu) và `cancel-booking-dialog` (bấm 2 lần chỉ gọi 1 lần, lỗi mạng giữ hộp).
`account/`: `api.ts` (`useUpdateProfile`, `useChangePassword`), `errors.ts`, `components/profile-page.tsx`, `profile-form.tsx`, `change-password-form.tsx`.

### 4.6 Kết quả FE: chỗ khác thiết kế (2026-11-15)

- Phân trang `/account/bookings` dùng **link thật** (`HistoryLink`: `<a href>` + `pushState` khi bấm thường) thay vì nút `onPageChange` như 4.1 – giống thanh tab, mở tab mới / copy link được, Back vẫn đúng.
- `keepPreviousData` chỉ áp khi đổi **trang** trong cùng tab; đổi tab hiện skeleton (đơn tab cũ dưới nhãn tab mới dễ nhầm).
- `ConfirmDialog` thêm `cancelLabel`, `children` (khối lỗi trong hộp), `onCloseAutoFocus`; nút xác nhận `destructive` tô đặc (chữ trắng trên đỏ) vì biến thể cũ (chữ đỏ trên nền đỏ nhạt) bị axe báo thiếu tương phản – áp cho mọi hộp xác nhận nguy hiểm (cụm sân, bảng giá).
- `ui/alert-dialog.tsx`: `className` của nút Action / Cancel truyền qua `Button` để `cn` gộp đúng (trước đó Slot chỉ nối chuỗi, lớp ghi đè có thể thua lớp biến thể).
- Hộp huỷ mở bằng state (không có `AlertDialogTrigger`): page ghi lại nút đã mở hộp để "Giữ lại" / `Esc` trả focus về nút; sau khi máy chủ trả lời (thành công / 404 / 409 / 422) focus về `h1`.
- 403 khi huỷ → đóng hộp + toast "Chỉ tài khoản khách hàng có đơn đặt sân" (4.1 không nói vị trí).
- Form hồ sơ: dùng `user` của server làm giá trị đầu (không gọi `useMe` với `initialData`); `TextField` nhận thêm `defaultValue` để ô có sẵn giá trị trong HTML trước khi hydrate.
- Thêm `app/account/bookings/loading.tsx`, `error.tsx` (không có thì skeleton / lỗi của `/account` hiện cho trang đơn).
- `startSession` (`features/auth/hooks.ts`) được export để test TC-117.

**Sửa sau review code + bảo mật (2026-11-15, phía web):**

- `DEMO_ACCOUNT_READONLY` (2.10, M1): `FormAlert` câu như API ở cả 2 form, không đăng xuất. Form hồ sơ giữ nguyên dữ liệu đang nhập; form đổi mật khẩu xoá 3 ô (gửi lại cũng bị chặn, không để mật khẩu nằm lại trong ô).
- L3: `lib/validation/auth.ts` `nameSchema` chặn `\p{Cc}` / `\p{Cf}` với câu `AUTH_MESSAGES.nameInvalidChars` "Họ tên chứa ký tự không hợp lệ" (đăng ký + hồ sơ); parity test auth + account thêm ca U+202E, U+200B, xuống dòng, tab, NUL.
- L2: form hồ sơ thêm `method="post"`; cả 2 form khoá nút submit tới khi hydrate (hook `hooks/use-hydrated.ts`, `useSyncExternalStore`: server `false`, trình duyệt `true`) – bấm trước khi JS chạy không gửi form HTML thuần.
- `MyBookingsPage` tách `MyBookingsBody` (4 trạng thái + danh sách); hook `features/my-bookings/use-auth-redirect.ts` (`useAuthRedirect(error)`) dùng chung cho lỗi query của danh sách và lỗi mutation của hộp huỷ.
- `cardFooter` trả union `{ kind: "cancel"; deadline } | { kind: "overdue" } | { kind: "cancelled-at"; cancelledAt } | null`; đơn giữ chỗ thiếu `cancelDeadline` không có nút huỷ.
- `SectionError` chuyển sang `components/feedback/section-error.tsx` (browse, booking, my-bookings dùng chung).
- `ui/button.tsx` thêm biến thể `destructiveSolid`; `ConfirmDialog` dùng biến thể này thay ghi đè `className` (tập lớp CSS kết quả giống hệt trước).
- `startSession` chỉ giữ đúng key `["me"]` (so cả độ dài, `isMeQueryKey`): query `["me", ...]` của phiên trước bị xoá.
- Giữ ép kiểu `as Resolver` ở `profile-form.tsx`: bỏ được thì phải đổi `phoneSchema` sang đầu vào `string`, lệch parity với API ở ca `phone: null`.

## 5. Rủi ro và cách xử lý

| Rủi ro | Cách xử lý |
| --- | --- |
| Khách xem / huỷ đơn người khác (IDOR) | `userId` từ phiên nằm **trong `where`** của cả danh sách, `UPDATE` và câu phân loại; đơn người khác = 404 giống không tồn tại; test với 2 khách |
| Hai yêu cầu huỷ cùng đơn đều "thành công" | `UPDATE` có điều kiện `status IN (PENDING, CONFIRMED)`, khoá dòng theo PK; test song song + tất định (2.7 ca 1) |
| Huỷ chen giữa lúc người khác đặt cùng khung → đặt trùng | Không thể: huỷ chỉ bớt đơn giữ chỗ; đặt sân vẫn khoá sân + kiểm trùng (ADR-0001). Test 2.7 ca 2 |
| Giới hạn 10 đơn lọt khi huỷ / đặt song song | Huỷ chỉ giảm số đếm; đặt sân vẫn khoá `users` rồi đếm (ADR-0007). Test 2.7 ca 3 |
| Deadlock do huỷ | Huỷ giữ đúng 1 khoá dòng `bookings`, không xin khoá khác; `cancelled_by` không có khoá ngoại (không lấy khoá S trên `users`) |
| Biên 24 giờ, đồng hồ trình duyệt lệch | Máy chủ kiểm bằng `now` của máy chủ trong câu `UPDATE`; web dùng `serverTime` để ẩn nút, nhưng chỉ là gợi ý; test biên `18:00:00` / `18:00:01` bằng `now` cố định |
| Múi giờ hiển thị (thứ, ngày, `24:00`) | Hàm chung `lib/format.ts`, test với `TZ` khác VN |
| Token cũ vẫn dùng được sau khi đổi mật khẩu | `token_version` trong JWT, `requireAuth` so với DB mỗi request (ADR-0008); test |
| Đổi mật khẩu làm văng chính phiên đang dùng | Controller đặt cookie mới với `tv` mới trong cùng response |
| Dò mật khẩu hiện tại khi chiếm được phiên | 5 lần sai / 15 phút / tài khoản, bộ đếm tăng trước khi xử lý (không lọt khi gửi song song) |
| Rate limit lưu trong bộ nhớ: khởi động lại API là reset; nhiều instance không chung bộ đếm | Chấp nhận ở bản 1 (một instance trên Railway), giống `loginLimiter` |
| Lộ đơn của phiên trước trong cache TanStack | Key `["my-bookings", …]` (không bắt đầu bằng `"me"`) nên bị xoá ở `startSession`; đăng xuất `queryClient.clear()` có sẵn |
| Lộ `passwordHash` / `tokenVersion` qua API hồ sơ | Luôn trả `publicUserSelect`; test response không có 2 khoá này |
| Đổi mật khẩu song song ở 2 tab làm văng chính phiên vừa đổi thành công | Request thua trả 409 `PASSWORD_CHANGE_CONFLICT`, không xoá cookie (2.5, `[Q-QA-02]`); web báo + nút tải lại, không đăng xuất |
| Đơn dài > 240 phút "biến mất" khỏi tab Sắp tới (điều kiện thừa) | Bất biến đơn ≤ `MAX_DURATION_MINUTES`; mọi đường tạo đơn qua `assertBookingWindow`, seed tự kiểm (2.2, `[Q-QA-05]`) |
| Biên 24 giờ lệch giữa giây và mili giây | So `Date` có mili giây ở cả 3 chỗ, không làm tròn (2.2, `[Q-QA-01]`); test 17:59:59.999 / 18:00:00.000 / 18:00:00.001 |
| Đổi tên `nameSchema` thêm NFC làm lệch test auth cũ | Thêm ca NFD vào test parity; ca cũ toàn NFC nên không đổi kết quả |

## 6. Danh sách task

### Backend
- [x] BE-1 Migration `my_account_cancel_and_token_version` (`bookings.cancelled_at`, `bookings.cancelled_by` enum `CancelActor`, `users.token_version`), `npx prisma generate`; kiểm SQL chỉ có `ALTER TABLE … ADD COLUMN`
- [x] BE-2 ADR-0008: `auth.token.ts` ký `tv`; `auth.service.ts` (`login`, `register`) đọc `tokenVersion` (không đưa ra response); `requireAuth` so `tv` (thiếu = 0, sai kiểu → 401); `types/express.d.ts`; sửa test cũ theo 2.6 + test mới (`tv` lệch / sai kiểu / thiếu)
- [x] BE-3 `auth.schema.ts`: export `nameSchema` (thêm NFC), `phoneSchema`, `newPasswordSchema`, `requiredPassword`, `confirmSchema`; test NFD cho đăng ký
- [x] BE-4 `me.schema.ts` + `me.schema.test.ts` (tab / page: `"abc"`, `"0"`, `"1.5"`, `"1001"` → 400, mặc định; `:id`; hồ sơ; đổi mật khẩu gồm trùng mật khẩu hiện tại, trường lạ bị bỏ)
- [x] BE-5 `booking.cancel.rules.ts`: `cancelPolicy`, `classifyCancelFailure` + unit test (biên mili giây `[Q-QA-01]`: còn 24 giờ + 1 ms / đúng 24 giờ → huỷ được, thiếu 1 ms / 1 giây → quá hạn, `CHECKED_IN`, đã bắt đầu, đã qua, `PENDING`, `null` → 404, thứ tự ưu tiên khi nhiều điều kiện cùng đúng: `CANCELLED` + đã qua → 409)
- [x] BE-6 `lib/pagination.ts` (`clampPage` chuyển từ browse, browse import lại) ; `booking.mine.service.ts` `listMyBookings` (where theo tab + điều kiện thừa dùng `MAX_DURATION_MINUTES` import từ `booking.schema.ts` kèm comment bất biến `[Q-QA-05]`, `orderBy` có `id`, `select` 2.2, `meta.serverTime`)
- [x] BE-7 `booking.cancel.service.ts` `cancelBooking` (`updateMany` có điều kiện → đọc lại / phân loại; **không** lọc / join `isActive` của sân, cụm `[Q-QA-06]`); kiểm log Prisma chỉ sinh 1 câu `UPDATE`
- [x] BE-8 `me.service.ts` (`updateProfile`, `changePassword` với `updateMany` theo `tokenVersion`, count = 0 → 409 `PASSWORD_CHANGE_CONFLICT` không xoá cookie `[Q-QA-02]`); `createRateLimiter` thêm `requestWasSuccessful` + test; `me.rateLimit.ts`
- [x] BE-9 `me.routes.ts` / `me.controller.ts` (`createMeRouter`, `noStore`, thứ tự middleware 2.2–2.5, cookie mới sau đổi mật khẩu), mount `/api/me` trong `app.ts`
- [x] BE-10 Test tích hợp `me.bookings.int.test.ts`: 401 / 403 (STAFF, ADMIN); chỉ đơn của mình; 3 tab đúng phân loại (đơn đang diễn ra ở `upcoming`, đơn 240 phút đang diễn ra ở `upcoming` `[Q-QA-05]`, `CONFIRMED` đã qua ở `past`); sắp xếp + khoá phụ `id`; phân trang 10, trang vượt → trang cuối; response không có `userId`; `cancellable` / `cancelDeadline`. Huỷ: 200 (status, `cancelled_at`, `cancelled_by`), lưới availability thấy ô trống, đặt lại được, hạn mức giảm; huỷ đơn ở cụm / sân `isActive = false` → 200 `[Q-QA-06]`; 400 / 404 (không tồn tại, của người khác – cùng body) / 409 / 422 × 2 / biên 24 giờ tới mili giây với `now` cố định `[Q-QA-01]`; đơn không đổi sau mỗi lỗi
- [x] BE-11 Test `me.profile.int.test.ts` + `me.password.int.test.ts`: lưu tên NFC / số chuẩn hoá / xoá số; trường lạ bị bỏ; response không có `passwordHash`, `tokenVersion`; đổi mật khẩu → 204 + `Set-Cookie`, cookie mới dùng được, cookie cũ (máy khác) → 401 + xoá cookie, đăng nhập bằng mật khẩu cũ → 401 `INVALID_CREDENTIALS`, mật khẩu mới được; sai mật khẩu hiện tại → 422, không đổi; `updateMany` count = 0 (giả lập `tokenVersion` đã tăng sau requireAuth) → 409 `PASSWORD_CHANGE_CONFLICT`, không có `Set-Cookie` xoá cookie, mật khẩu không đổi; 429 sau 5 lần sai (limiter nhỏ), lần đúng cũng 429, 400 không bị đếm, 2 tài khoản không chặn nhau
- [x] BE-12 Test đồng thời `me.concurrency.int.test.ts` (2.7, 4 ca, có ca tất định, `getDeadlockRetryCount() === 0`) + mutation test bằng tay, ghi kết quả vào design 2.9 (thêm mục khi làm)
- [x] BE-13 Seed (mục 3: giờ tính theo lúc chạy, fallback cụm "Đêm Xanh", tự kiểm đơn ≤ 240 phút) + `docs/api/README.md` (dữ liệu thử + "chạy lại `npm run db:seed` trước khi nghiệm thu") `[Q-QA-07]`; Postman: 4 route mới + các ca lỗi huỷ / đổi mật khẩu; request huỷ **lấy id động** từ request "Đơn của tôi" chạy trước (test script lưu `pm.collectionVariables.set("cancellableBookingId", …)` = đơn đầu tiên có `cancellable: true`; "quá hạn" = đơn tab `upcoming` có `cancellable: false`), không ghi cứng id

### Frontend
- [x] FE-1 `lib/format.ts` `formatDeadline` + test `TZ`; `lib/pagination.ts` (`pageItems` chuyển từ browse); `lib/validation/auth.ts` export + NFC; `lib/validation/account.ts` + `account.parity.test.ts`
- [x] FE-2 `features/my-bookings`: `types.ts`, `search-params.ts` (lọc mềm; tab sai → bỏ `page` `[Q-QA-03]`), `status.ts` (nhãn BR-04), `errors.ts` (bảng 4.3) + test
- [x] FE-3 `api.ts`: `useMyBookings` (key `["my-bookings", tab, page]`, `keepPreviousData`), `useCancelBooking` (invalidate danh sách + `availabilityKey`)
- [x] FE-4 `app/account/bookings/page.tsx` thay `ComingSoon`; `my-bookings-page` (tab `pushState`, 4 trạng thái, skeleton, rỗng theo tab), `pagination`
- [x] FE-5 `booking-card`, `booking-status-badge`, `use-server-now`; `ConfirmDialog` thêm `cancelLabel`; `cancel-booking-dialog` (chữ chốt `[Q-QA-04]`, chống bấm 2 lần, xử lý lỗi 4.1) + test component (kiểm đúng tiêu đề / nội dung)
- [x] FE-6 `/account`: `profile-page`, `profile-form` (RHF, `isDirty`, cập nhật `["me"]`), `change-password-form` (422 / 429 / 204 / 409 `PASSWORD_CHANGE_CONFLICT` → `FormAlert` + nút "Tải lại trang", không đăng xuất `[Q-QA-02]`) + test component nhánh 409, `app/account/error.tsx`
- [x] FE-7 Kiểm 375 px (tab cuộn ngang, thẻ không tràn), vùng chạm 44 px, bàn phím (tab, hộp huỷ, `Esc`), `label` cho mọi ô, một `h1` mỗi trang, menu "Hồ sơ" ở `/staff`, `/admin`, `robots.ts` chặn `/account`; `npm run lint`, `npm run typecheck`, `npm run build`, test web

## 7. Quyết định kiến trúc

- [ADR-0008 – Vô hiệu phiên JWT bằng `token_version`](../../adr/0008-vo-hieu-phien-bang-token-version.md) (Đề xuất – duyệt cùng thiết kế này)
- [ADR-0009 – Đổi trạng thái đơn bằng `UPDATE` có điều kiện](../../adr/0009-doi-trang-thai-don-bang-update-co-dieu-kien.md) (Đề xuất – duyệt cùng thiết kế này)
- Dùng lại: [ADR-0001](../../adr/0001-chong-dat-trung-bang-khoa-dong.md), [ADR-0002](../../adr/0002-phien-dang-nhap-jwt-cookie-httponly.md) (thực hiện đúng hướng "thêm `token_version`" đã ghi), [ADR-0007](../../adr/0007-dat-san-khoa-khach-gia-ky-vong-bam-hai-lan.md) (thứ tự khoá thêm dòng `bookings` ở cuối).

## 8. Câu hỏi mở của Tech Lead

Mỗi câu kèm đề xuất; không có ý kiến khác thì làm theo đề xuất. Q1–Q19 của requirements: thiết kế đã theo đề xuất mặc định.

- [ ] **TL-1 – Huỷ là `POST /api/me/bookings/:id/cancel`** (hành động) thay vì `PATCH … { status }`. Đề xuất đồng ý (2.3).
- [ ] **TL-2 – `users.token_version` thay vì `password_changed_at`** (so `iat` chỉ chính xác tới giây, phải chọn giữa từ chối nhầm token mới hoặc lọt token cũ cùng giây). Đề xuất `token_version` (2.6, ADR-0008).
- [ ] **TL-3 – `cancelled_by` là enum `CUSTOMER | ADMIN`, không phải `cancelled_by_id` khoá ngoại.** Khoá ngoại cho biết *Quản lý nào* huỷ nhưng làm lệnh huỷ lấy khoá S trên `users` (ngược thứ tự khoá của đặt sân) và cần đặt tên lại quan hệ `User ↔ Booking` trong Prisma. Đề xuất enum; bước 9 nếu cần biết người cụ thể thì ghi nhật ký riêng.
- [ ] **TL-4 – Tab "Đã huỷ" sắp theo giờ bắt đầu giảm dần** (BR-03) thay vì theo lúc huỷ (Q5 gợi ý): khớp index `(user_id, start_at)`, đơn huỷ cũ (seed) không có `cancelled_at`. *Mâu thuẫn nhỏ trong requirements (BR-03 và Q5) – không tự sửa.* Đề xuất theo BR-03; thẻ vẫn hiện "Đã huỷ lúc …".
- [ ] **TL-5 – Không làm `GET /api/me/bookings/:id`.** AC-02.2 nhắc "API xem chi tiết" nhưng Q6 chốt không có trang chi tiết; huỷ trả về đơn đã cập nhật nên không cần. *Requirements cần bỏ chữ "xem chi tiết" ở AC-02.2 hoặc chấp nhận AC chỉ áp cho huỷ.* Đề xuất không làm (thêm sau nếu bước 12 email cần link tới đơn).
- [ ] **TL-6 – Họ tên chuẩn hoá NFC áp cho cả đăng ký** (đổi nhẹ hành vi `auth`). Đề xuất đồng ý: một quy tắc họ tên cho mọi nơi, giống tên cụm sân.
- [ ] **TL-7 – JWT không có `tv` coi như `tv = 0`**: phiên đang đăng nhập lúc deploy không bị văng, test cũ không phải sửa; sau lần đổi mật khẩu đầu tiên các token đó bị từ chối. Phương án chặt hơn: bắt buộc `tv` (mọi người đăng nhập lại một lần, sửa ~4 file test). Đề xuất coi như 0.
- [ ] **TL-8 – `PATCH /api/me` thay cả họ tên và số điện thoại** (thiếu `phone` = xoá số), form luôn gửi đủ. Đề xuất đồng ý; không làm sửa từng trường.
- [ ] **TL-9 – Trang vượt số trang → API kẹp về trang cuối** (giống `browse`), web sửa URL. Đề xuất đồng ý.
- [ ] **TL-10 – Seed thêm đơn cho `customer@demo.local`** (≥ 11 đơn đã qua, đơn trong 24 giờ, đơn `CHECKED_IN`, đơn đã huỷ có `cancelled_at`) để thử phân trang và các nhánh hiển thị. Đề xuất đồng ý; tổng đơn sắp tới vẫn < 10.
- [ ] **TL-11 – Rate limit đổi mật khẩu chỉ đếm 422 `INVALID_CURRENT_PASSWORD`**, theo tài khoản, lưu trong bộ nhớ (reset khi khởi động lại). Đề xuất đồng ý (giống `loginLimiter`).
- [ ] **TL-12 – Hai định nghĩa "sắp tới" khác nhau:** tab "Sắp tới" gồm đơn đang diễn ra (`endAt > now`, Q4), còn giới hạn 10 đơn đếm `startAt > now` (booking TL-3). Khách đang chơi thấy đơn ở tab "Sắp tới" nhưng đơn đó không tính vào hạn mức. Đề xuất chấp nhận, ghi chú cho QA.
- [ ] **TL-13 – Đổi mật khẩu không gửi email báo** (để bước 12) và không có nút "Đăng xuất mọi thiết bị" riêng (đổi mật khẩu đã làm việc đó). Đề xuất chấp nhận ở bản 1.

### 8.1 Câu hỏi QA đã chốt (2026-11-13, `test-cases.md` Q-QA-01..07)

| Mã | Chốt | Chỗ sửa trong thiết kế |
| --- | --- | --- |
| Q-QA-01 | Biên 24 giờ so tới **mili giây**: huỷ được khi `now ≤ startAt − 24 giờ` | 2.2, BE-5, BE-10 |
| Q-QA-02 | **Phương án chặt**: đổi mật khẩu song song, request thua → 409 `PASSWORD_CHANGE_CONFLICT`, không xoá cookie; web báo + nút "Tải lại trang", không đăng xuất | 2.5, 2.7 ca 4, 4.2, 4.3, ADR-0008, BE-8, BE-11, FE-6 |
| Q-QA-03 | Tab sai trên URL → Sắp tới **và bỏ `page`** (trang 1) | 4.1, FE-2 |
| Q-QA-04 | Hộp xác nhận: tiêu đề "Huỷ đơn #123?", nội dung "Sân 1, CLB …, 18:00 – 19:00 Thứ Bảy 14/11/2026" | 4.1, FE-5 |
| Q-QA-05 | Bất biến **mọi đơn ≤ 240 phút**, dùng hằng số chung `MAX_DURATION_MINUTES` (đã có trong `booking.schema.ts`) | 2.2, BE-6, BE-10, BE-13 |
| Q-QA-06 | Huỷ đơn ở cụm / sân ngừng hoạt động **được** (query huỷ không lọc `isActive`) | 2.3, BE-7, BE-10 |
| Q-QA-07 | Seed tính giờ theo lúc chạy; Postman lấy id từ danh sách; README ghi chạy lại seed trước nghiệm thu | 3, BE-13 |
