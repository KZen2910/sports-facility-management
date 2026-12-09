# Thiết kế: Lịch tổng – kéo thả dời giờ / dời sân đơn

- **Slug:** `admin-calendar-dnd` · **Trạng thái:** Đã duyệt 2026-12-09 cùng [requirements.md](requirements.md) – Q1–Q15 và TL-1..TL-9 theo đề xuất
- **Liên quan:** [ADR-0021](../../adr/0021-doi-don-lich-su-booking-moves-va-hoan-tac-khong-trang-thai.md) (đã chấp nhận), ADR-0001, 0005, 0007, 0009, 0012, 0014, 0015, 0017; design `admin-bookings`, `booking`, `email`, `realtime-slots`
- **Figma:** không (`/admin/calendar` không thuộc 5 màn hình chính; roadmap bước 22: không cần Figma)

## 1. Tóm tắt giải pháp

Thêm 3 API vào router `/api/admin/bookings` có sẵn: **xem lựa chọn dời** (giờ trống + giá theo sân / ngày), **dời đơn**, **hoàn tác**. Dời đơn chạy trong **một** transaction: khoá dòng `courts` của sân cũ và sân đích bằng **một câu** `ORDER BY id FOR UPDATE`, rồi `venues` / `sports` `FOR SHARE`, rồi khoá dòng đơn theo khoá chính; sau đó mới kiểm trùng, tính giá bằng `quoteBookingPriceDetail` có sẵn, `UPDATE` đơn và ghi một dòng vào **bảng mới `booking_moves`**. Bảng này vừa là lịch sử (Q10) vừa là nơi lưu trạng thái hoàn tác (Q5): hoàn tác **không giữ gì trong bộ nhớ**, nên đúng cả khi chạy nhiều tiến trình. Email "Đơn đã đổi lịch" dùng hàng đợi email có sẵn (ADR-0014) cộng một **hẹn giờ 45 giây**; lúc chạy, việc đọc lại `booking_moves` để quyết định gửi hay bỏ, nên gộp nhiều lần dời thành 1 thư và không gửi khi đã hoàn tác. Web: dnd-kit (đã có cho Kanban) trên bảng tuần ≥ 1024px, hộp "Dời đơn" cho mọi kích thước màn hình và cho bàn phím.

**Phần phụ thuộc câu hỏi của BA** (đang theo đề xuất; cột cuối là phần phải sửa nếu chủ dự án chọn khác):

| Câu | Phần thiết kế chịu ảnh hưởng | Nếu chọn khác |
| --- | --- | --- |
| Q1 chỉ đơn chưa bắt đầu | `MOVABLE` (2.1), 2.4 bước 5 | Dời đơn đang diễn ra: phải tính giá một phần và đổi điều kiện check-in → feature riêng |
| Q2 chỉ một buổi | 2.4 | Dời cả chuỗi: endpoint mới, kiểm trùng nhiều buổi "tất cả hoặc không" (ADR-0010), không dùng lại 2.4 |
| Q3 cùng cụm, cùng môn | 2.3 lọc sân, 2.4 bước 6 | Bỏ `SPORT_MISMATCH`; `move-options` liệt kê mọi sân của cụm |
| Q4 mốc 30', +84 ngày | hằng `MOVE_WINDOW_DAYS = 84` | Đổi hằng thành 13 (buổi định kỳ ở tuần 3–12 sẽ không dời được) |
| Q5 15 s / 30 s | hằng `UNDO_UI_MS`, `UNDO_SERVER_MS` | Đổi hằng; không đổi cấu trúc |
| Q6 email sau hạn hoàn tác | `notifyAfter` + `BOOKING_RESCHEDULED` (2.7) | Gửi ngay: bỏ `notifyAfter`, hoàn tác gửi thêm thư thứ hai; đơn giản hơn ~1 task BE |
| Q7 không cần khách đồng ý | – | Luồng chấp nhận / từ chối: trạng thái mới cho đơn, ngoài phạm vi bước này |
| Q8 luôn tính lại giá, hỏi khi giá đổi | 2.4 bước 9–10, FE 4.3 | (a) "Giữ giá cũ": thêm `keepPrice: boolean` vào body, bỏ bước 9–10 khi `true`; (b) luôn hỏi: chỉ đổi FE |
| Q9 lịch tổng không real-time | – | SSE cho admin: luồng có phiên riêng, ngoài phạm vi |
| Q10 có lịch sử | bảng `booking_moves` (mục 3) | Chỉ lưu "lần dời gần nhất" trong cột `bookings`: vẫn cần ~8 cột (sân, giờ, giá cũ, người, lúc) cho hoàn tác; **không khuyến nghị** vì thêm cột vào bảng nóng mà vẫn mất lịch sử |
| Q11 chỉ Quản lý | `requireRole(ADMIN)` | Nhân viên theo cụm: `requireRole(ADMIN, STAFF)` + `bookingScopeWhere` (ADR-0011) ở mọi bước đọc / khoá |
| Q12 kéo thả ≥ 1024px, giữ giờ | FE 4.2 | Chế độ "Ngày" có trục giờ: chỉ FE (API đã nhận `startAt` bất kỳ mốc 30') |
| Q13 không kéo bằng bàn phím | FE 4.2 | Bật `KeyboardSensor` + câu đọc theo mẫu `features/tasks/announcements.ts` |
| Q14 60 / 15 phút / tài khoản | `adminMove.rateLimit.ts` | Đổi hằng |
| Q15 QR | 2.7, mục 5 | Xem trả lời ở 2.8: **cần** gửi kèm mã mới |

## 2. API

| Method | Đường dẫn | Quyền | Mô tả | Story |
| --- | --- | --- | --- | --- |
| GET | `/api/admin/bookings/:id/move-options?date=&courtId=` | ADMIN | Sân cùng cụm cùng môn, các giờ bắt đầu mốc 30', tình trạng và giá mới | US-01, US-02 |
| POST | `/api/admin/bookings/:id/move` | ADMIN | Dời đơn (đổi sân / ngày / giờ, tính lại giá) | US-01, US-02 |
| POST | `/api/admin/bookings/:id/move/undo` | ADMIN | Hoàn tác lần dời gần nhất (≤ 30 giây, đúng người dời) | US-03 |
| GET | `/api/admin/bookings/:id` (sửa) | ADMIN | Thêm `movable`, `moves[]` | US-05 |
| GET | `/api/admin/calendar` (sửa) | ADMIN | Mỗi khối đơn thêm `canMove`, `moved` | US-01 |
| GET | `/api/me/bookings` (sửa) | CUSTOMER | Mỗi đơn thêm `rescheduledFrom` | US-04 |

Cả ba route mới nằm trong `adminOnly()` của `adminBookings.routes.ts`: `noStore → requireAuth → requireRole(ADMIN)` đã có sẵn (401 / 403 trước validate). Hai route POST thêm `moveLimiter` **trước** validate (như `cancelLimiter`). Mã code mới: `admin-bookings/adminMove.{schema,service,rules,rateLimit}.ts`; lõi khoá / ghi đặt ở `bookings/booking.move.service.ts` (như lõi huỷ nằm ở bookings – admin-bookings chỉ gọi).

### 2.1 Hằng và hàm thuần (`bookings/booking.move.rules.ts`, test không cần MySQL)

- `MOVABLE_STATUSES = [PENDING, CONFIRMED]` (= `CANCELLABLE_STATUSES`); `isMovable(row, now) = status ∈ MOVABLE && startAt > now` (BR-01, giống điều kiện huỷ hộ).
- `MOVE_STEP_MINUTES = 30`, `MOVE_WINDOW_DAYS = 84`, `UNDO_UI_MS = 15_000`, `UNDO_SERVER_MS = 30_000`, `RESCHEDULE_EMAIL_DELAY_MS = 45_000` (2.7).
- `assertMoveTarget({ oldCourt, target, startAt, endAt, now })` ném theo **đúng thứ tự BR-08**: `COURT_NOT_IN_VENUE` → `SPORT_MISMATCH` → `COURT_UNAVAILABLE` → `PAST_TIME` → `OUT_OF_MOVE_WINDOW` → `OUTSIDE_OPENING_HOURS` (dùng lại `assertWithinOpeningHours` của `booking.rules.ts`).
- `sameSpot(a, b)`: cùng `courtId`, cùng `startAt` (mili giây).

### 2.2 Bảng mã lỗi (dùng chung 3 API)

| HTTP | `error.code` | Khi nào | Thông báo (web map theo code) |
| --- | --- | --- | --- |
| 400 | `BAD_REQUEST` | Zod sai (id, ngày, `startAt` không phải mốc 30', thiếu `expected…`) | theo trường |
| 401 | `UNAUTHORIZED` / `SESSION_EXPIRED` | chưa đăng nhập | chuyển `/login` |
| 403 | `FORBIDDEN` | không phải ADMIN | trang "Không có quyền" |
| 403 | `DEMO_ACCOUNT_READONLY` | Quản lý demo, đơn không thuộc 4 tài khoản seed | Tài khoản demo không được dời đơn này |
| 404 | `NOT_FOUND` | không có đơn / sân đích không tồn tại / `moveId` không thuộc đơn | Không tìm thấy đơn |
| 409 | `BOOKING_CHANGED` | trạng thái đã thấy (sân, giờ bắt đầu, trạng thái) khác DB sau khi khoá | Đơn vừa được thay đổi, lịch đã được tải lại |
| 422 | `BOOKING_NOT_MOVABLE` | không `PENDING`/`CONFIRMED` hoặc đã bắt đầu | Đơn này không thể dời |
| 422 | `NO_CHANGE` **(mới, TL-2)** | đích trùng đúng sân + giờ hiện tại | Đơn đã ở đúng sân và giờ này |
| 422 | `COURT_NOT_IN_VENUE` **(mới, TL-1)** | sân đích khác cụm (chỉ khi gọi thẳng API) | Chỉ dời được sang sân trong cùng cụm |
| 422 | `SPORT_MISMATCH` | khác môn | Chỉ dời được sang sân cùng môn |
| 422 | `COURT_UNAVAILABLE` | sân / cụm / môn đích ngừng | Sân này đang tạm ngừng nhận đặt, vui lòng chọn sân khác |
| 422 | `PAST_TIME` | `startAt` mới ≤ bây giờ | Không thể dời sang khung giờ đã qua |
| 422 | `OUT_OF_MOVE_WINDOW` | ngày VN mới ngoài [hôm nay, +84] | Chỉ dời được tới tối đa 84 ngày từ hôm nay |
| 422 | `OUTSIDE_OPENING_HOURS` | ngoài giờ mở cửa / qua nửa đêm | (câu có sẵn, kèm giờ mở cửa) |
| 409 | `BOOKING_CONFLICT` | trùng đơn chưa huỷ khác trên sân đích | Khung giờ mới đã có đơn khác… / hoàn tác: Không hoàn tác được: khung giờ cũ vừa có người đặt |
| 422 | `NO_PRICE_RULE` | thiếu khung giá (lỗi có sẵn của pricing) | Sân chưa có giá cho khung giờ này |
| 409 | `PRICE_CHANGED` | giá tính lại ≠ `expectedPrice`; `details: { totalPrice, breakdown }` | Giá đã thay đổi thành {giá mới}, vui lòng xác nhận lại |
| 422 | `UNDO_NOT_AVAILABLE` | hết 30 giây, không phải người dời, không phải lần gần nhất, đơn đã đổi tiếp, giờ cũ đã qua | Không thể hoàn tác thao tác này nữa |
| 429 | `TOO_MANY_REQUESTS` | > 60 lần dời + hoàn tác / 15 phút / tài khoản | Bạn dời đơn quá nhiều lần, vui lòng thử lại sau 15 phút |
| 503 | `SERVER_BUSY` | chờ khoá quá 5 s (1205) / deadlock hết 3 lần | Không dời được đơn, vui lòng thử lại |

Thứ tự phân loại đúng BR-08: 400 → 404 → 403 demo → 409 `BOOKING_CHANGED` → 422 `BOOKING_NOT_MOVABLE` → 422 `NO_CHANGE` → 422 đích sai (thứ tự 2.1) → 409 `BOOKING_CONFLICT` → 422 `NO_PRICE_RULE` → 409 `PRICE_CHANGED`.

### 2.3 `GET /api/admin/bookings/:id/move-options` (US-02, cũng dùng khi thả ở US-01)

- **Query (Zod):** `date` = `dateString` có sẵn (bắt buộc); `courtId` = `positiveIntId` (tuỳ chọn – kéo thả chỉ cần một sân).
- **Xử lý (chỉ đọc, không transaction, 4 câu cố định):** (1) đơn + sân hiện tại (`venueId`, `sportId`) → 404, demo → 403, `!isMovable` → 422 `BOOKING_NOT_MOVABLE`; `date` ngoài cửa sổ → 422 `OUT_OF_MOVE_WINDOW`. (2) sân cùng cụm + cùng môn + đang hoạt động (cụm / môn đang hoạt động; không thì `courts: []`) kèm giờ mở cửa. (3) `price_rules` của các sân đó cho thứ của `date`. (4) đơn chưa huỷ của các sân đó trong ngày VN `date` (index `court_id, start_at, end_at, status`).
- Mỗi giờ bắt đầu `s` (mốc 30', `s + thời lượng ≤ closeTime`): `status` = `CURRENT` (đúng chỗ hiện tại), `PAST` (`s ≤ now`), `BUSY` (trùng đơn khác – **bỏ qua chính đơn này**, BR-05), ngược lại `FREE`; `totalPrice` = `calcPriceDetail` (hàm thuần có sẵn của `pricing.calc.ts`, cùng `toSlot`) hoặc `null` khi thiếu giá. Không N+1: giá tính trong bộ nhớ.
- **200:**

```json
{ "data": {
    "booking": { "id": 123, "courtId": 1, "startAt": "…Z", "endAt": "…Z", "durationMinutes": 90, "totalPrice": "300000" },
    "date": "2026-12-10", "openTime": "06:00", "closeTime": "22:00", "slotMinutes": 30,
    "courts": [ { "id": 2, "name": "Sân 2", "slots": [ { "startAt": "…Z", "status": "FREE", "totalPrice": "330000" } ] } ]
  },
  "meta": { "serverTime": "…Z" } }
```

- Tình trạng ở đây chỉ để **gợi ý**; POST kiểm lại dưới khoá. Không trả tên / liên hệ của đơn khác (chỉ `BUSY`).

### 2.4 `POST /api/admin/bookings/:id/move` (US-01, US-02)

**Body (Zod, `z.object` bỏ trường lạ – BR-09):**

| Trường | Kiểu | Ràng buộc |
| --- | --- | --- |
| `courtId` | `positiveIntId` | sân đích |
| `startAt` | chuỗi ISO **có múi giờ** → `Date` | phút VN chia hết 30, giây = 0 (refine) |
| `expectedPrice` | chuỗi số nguyên ≥ 0 (như `booking.schema`) | giá web đã hiển thị |
| `expected` | `{ courtId: positiveIntId, startAt: ISO, status: enum(BookingStatus) }` | trạng thái web đã thấy (BR-08) |

Không nhận `endAt`, `userId`, `status` mới, `totalPrice`. `endAt` = `startAt` + thời lượng **của dòng đã khoá**.

**Xử lý** (`moveBookingAsAdmin` → lõi `moveBooking` trong `withDeadlockRetry({ label: "booking.move" })` + `LOCKING_TX_OPTIONS`):

1. *Ngoài tx:* đọc `{ userId }` của đơn → 404; `loadDemoViewer` + `hidesContactOf` → 403 (y hệt `cancelAsAdmin`, câu riêng `DEMO_MOVE_MESSAGE`).
2. *Câu 1 – khoá sân:* `SELECT id, venue_id, sport_id, is_active FROM courts WHERE id IN (expected.courtId, courtId) ORDER BY id FOR UPDATE` – **không JOIN**, một câu, id tăng dần (cùng mẫu `lockCourtsById` của pricing / excel-import, để thứ tự khoá không phụ thuộc kế hoạch JOIN). Thiếu sân đích → 404.
3. *Câu 2–3:* `venues` của sân đích `FOR SHARE` (cờ + giờ mở cửa), `sports` của sân đích `FOR SHARE` (cờ). Quản lý không ngừng cụm / đổi giờ mở cửa giữa lúc kiểm và lúc ghi.
4. *Câu 4 – khoá đơn:* `SELECT … FROM bookings WHERE id = ? FOR UPDATE` (khoá chính, 1 dòng, không gap lock). Hai Quản lý dời cùng một đơn xếp hàng ở đây (thực ra đã xếp hàng ở câu 1).
5. `courtId ≠ expected.courtId` **hoặc** `startAt ≠ expected.startAt` **hoặc** `status ≠ expected.status` → 409 `BOOKING_CHANGED`. Sau đó `!isMovable` → 422 `BOOKING_NOT_MOVABLE`. Đích trùng đúng chỗ hiện tại → 422 `NO_CHANGE`.
6. `assertMoveTarget` (2.1) với sân cũ / sân đích đã khoá.
7. *Câu đọc thường đầu tiên* (snapshot tạo sau mọi khoá): `findHoldingInRange(tx, courtId, startAt, endAt)` có sẵn, **lọc bỏ `id` của chính đơn** → còn → 409 `BOOKING_CONFLICT`. Đơn `CANCELLED` không nằm trong `HOLDING_STATUSES`.
8. `quoteBookingPriceDetail(tx, courtId, startAt, endAt)` có sẵn (ADR-0005; thiếu phút → `NO_PRICE_RULE`).
9. `!Decimal(expectedPrice).equals(totalPrice)` → 409 `PRICE_CHANGED` (dùng lại `priceChanged` + `toBreakdownView` – export từ `booking.service.ts`).
10. `UPDATE bookings SET court_id, start_at, end_at, total_price WHERE id = ?` (khoá chính). Đổi `court_id` kiểm khoá ngoại → khoá S dòng `courts` đích, **đã giữ X** ở câu 1 → không xin khoá mới.
11. `INSERT booking_moves (kind = MOVE, from_* = dòng cũ, to_* = mới, actor_id, created_at = now)`. Khoá ngoại `booking_id` → khoá S dòng `bookings` đã giữ X; `actor_id`, `*_court_id` là INT thường (mục 3) → không chạm `users`.
12. Commit. **Sau** `withDeadlockRetry`: `publishSlots` (2.6), `notifyAfter` (2.7), log `info [booking.move] result=ok bookingId moveId` (không tên, không liên hệ khách).

**200:** `{ data: { booking: AdminBookingDetail, move: { id, undoUntil } }, meta: { serverTime } }` – `undoUntil = createdAt + UNDO_UI_MS` (web đếm theo `serverTime`, không theo đồng hồ máy).

```mermaid
sequenceDiagram
    participant C as Web (Quản lý)
    participant A as API
    participant D as MySQL
    C->>A: POST /api/admin/bookings/123/move {courtId 2, startAt, expectedPrice, expected}
    A->>A: requireAuth, requireRole(ADMIN), moveLimiter, validate
    A->>D: SELECT user_id FROM bookings WHERE id=123 (ngoài tx)
    alt Không có đơn / demo không được phép
        A-->>C: 404 NOT_FOUND / 403 DEMO_ACCOUNT_READONLY
    end
    A->>D: BEGIN
    A->>D: SELECT … FROM courts WHERE id IN (1,2) ORDER BY id FOR UPDATE
    A->>D: venues FOR SHARE, sports FOR SHARE (sân đích)
    A->>D: SELECT … FROM bookings WHERE id=123 FOR UPDATE
    alt Khác trạng thái đã thấy
        A->>D: ROLLBACK
        A-->>C: 409 BOOKING_CHANGED
    else Không dời được / đích sai
        A->>D: ROLLBACK
        A-->>C: 422 BOOKING_NOT_MOVABLE / NO_CHANGE / SPORT_MISMATCH / …
    end
    A->>D: Tìm đơn chưa huỷ trùng giờ trên sân 2 (bỏ qua #123)
    alt Có đơn trùng
        A->>D: ROLLBACK
        A-->>C: 409 BOOKING_CONFLICT
    end
    A->>D: Đọc price_rules, tính giá theo phút
    alt Thiếu giá / giá khác expectedPrice
        A->>D: ROLLBACK
        A-->>C: 422 NO_PRICE_RULE / 409 PRICE_CHANGED {totalPrice}
    end
    A->>D: UPDATE bookings; INSERT booking_moves; COMMIT
    A->>A: publishSlots(ngày cũ + ngày mới), notifyAfter(45 s)
    A-->>C: 200 {booking, move: {id, undoUntil}}
```

**Thứ tự khoá toàn hệ thống** (không đổi, chỉ thêm một đường): `courts (X, id tăng dần) → venues / sports (S) → users (X) → bookings (X, khoá chính)`. Dời đơn không khoá `users` (hạn mức 10 đơn / 3 chuỗi không đổi – BR-13). Đối chiếu với các đường có sẵn:

| Đường song song | Vì sao không deadlock |
| --- | --- |
| Hai lần dời chéo (A: sân 1→2, B: sân 2→1) | cùng xin {1, 2} theo id tăng dần trong một câu → xếp hàng |
| Dời + đặt sân / đặt chuỗi | đặt giữ `courts` X rồi mới đọc; dời cũng bắt đầu từ `courts` |
| Dời + huỷ / check-in (ADR-0009) | huỷ / check-in chỉ giữ X một dòng `bookings`, không bao giờ xin `courts` |
| Dời + ngừng khách (ADR-0012) | people giữ `users` X rồi X `bookings`; UPDATE status không chạm index khoá ngoại nên không xin `courts` |
| Dời + ghi bảng giá / excel-import | cùng `courts` id tăng dần → `venues` → `sports` |

### 2.5 `POST /api/admin/bookings/:id/move/undo` (US-03)

- **Body:** `{ moveId: positiveIntId }`. Không nhận gì khác: trạng thái đích lấy từ dòng `booking_moves`.
- **Xử lý** (`withDeadlockRetry({ label: "booking.moveUndo" })`):
  1. *Ngoài tx:* đọc dòng `booking_moves` theo `moveId` **và** `booking_id = :id`, `kind = MOVE` → không có → 404; demo → 403 (theo chủ đơn).
  2. Khoá `courts` {`from_court_id`, `to_court_id`} như 2.4 câu 1 (không cần khoá `venues` / `sports`: không kiểm cờ / giờ mở cửa – TL-3), rồi `bookings` `FOR UPDATE`.
  3. Đọc `MAX(id)` của `booking_moves` cho đơn (đọc thường sau khoá; mọi dòng mới chỉ được ghi khi đang giữ X dòng đơn → không lọt).
  4. Bất kỳ điều kiện nào sai → 422 `UNDO_NOT_AVAILABLE`: `actor_id = req.user.id`; `now − created_at ≤ UNDO_SERVER_MS`; `MAX(id) = moveId`; đơn đang đúng `to_court_id / to_start_at / to_price`; `isMovable`; `from_start_at > now`.
  5. `findHoldingInRange` ở chỗ cũ (bỏ qua chính đơn) → 409 `BOOKING_CONFLICT` với câu "Không hoàn tác được: khung giờ cũ vừa có người đặt".
  6. `UPDATE` về `from_court_id, from_start_at, from_end_at, from_price` (**giá cũ, không tính lại** – BR-10). `INSERT booking_moves (kind = UNDO, from = chỗ mới, to = chỗ cũ)`.
  7. Sau commit: `publishSlots`, `notifyAfter` (việc này sẽ thấy "không đổi so với ban đầu" → không gửi), log.
- **200:** `{ data: { booking: AdminBookingDetail }, meta }`. Không trả `move` (không "làm lại" – AC-03.4).
- Đúng khi chạy nhiều tiến trình: mọi điều kiện đọc từ DB dưới khoá, không có token trong bộ nhớ.

### 2.6 Real-time lưới công khai (BR-13, realtime-slots)

`publishSlots({ kind: "bookings", bookingIds: [id] })` chỉ đọc **ngày mới** của đơn. Thêm biến thể mới vào `SlotsChange`:

```ts
| { kind: "venueDates"; venueId: number; startAts: Date[] } // không đọc DB
```

Dời / hoàn tác gọi `publishSlots({ kind: "venueDates", venueId, startAts: [oldStartAt, newStartAt] })` sau commit (cùng cụm theo Q3 nên một `venueId`). `datesInWindow` có sẵn lọc ngày ngoài [hôm nay, +13] → buổi ở tuần 5 không lộ ra luồng. Sự kiện vẫn chỉ `{scope:"dates", dates}` (không lộ đơn / khách). Cập nhật `slots.coverage.test.ts` thêm 2 điểm phát.

### 2.7 Email "Đơn #id đã đổi lịch" – gửi trễ (BR-12, Q6)

- Sự kiện mới trong `notifications/events.ts`: `{ kind: "BOOKING_RESCHEDULED"; bookingId: number; moveId: number }`; `refOf` → `booking:<id>`; `BY_ADMIN = true` (không tính hạn mức chống lạm dụng của khách, như huỷ hộ).
- `notify.ts` thêm `notifyAfter(event, delayMs, { owner })`: hẹn `setTimeout(...).unref()` qua `notifications/delayed.ts`; đồng bộ, không ném lỗi.
  - **Gộp theo đơn:** khoá hẹn là `<kind>:booking:<id>`; hẹn mới của cùng đơn **huỷ hẹn cũ** (loader vốn bỏ thư của dòng đã bị thay, và gom mọi dòng chưa xử lý, nên hẹn sau thay được hẹn trước).
  - **Hạn mức:** tối đa `MAX_DELAYED = 500` hẹn cho cả tiến trình và `MAX_DELAYED_PER_OWNER = 60` cho mỗi Quản lý (một tài khoản không làm đầy hàng đợi của người khác). Đầy → `logger.warn` dòng `skipped reason=queue_full | owner_limit`, không ném lỗi. Hẹn thay thế không tính thêm vào hạn mức.
  - Test dùng fake timers + `drain()` có sẵn.
- `RESCHEDULE_EMAIL_DELAY_MS = 45_000` = hạn hoàn tác máy chủ 30 s + 15 s cho transaction hoàn tác cuối cùng kịp commit (timeout tx 12 s).
- `loadEmailData` cho `BOOKING_RESCHEDULED` (**quyết định gửi hay bỏ nằm ở đây, đọc DB**): đọc đơn + tối đa 20 dòng `booking_moves` mới nhất của đơn.
  - Dòng mới nhất ≠ `moveId` → `skipped reason=superseded` (việc của dòng sau sẽ lo).
  - Đơn không còn `PENDING`/`CONFIRMED` → `skipped reason=not_found` (đã huỷ thì có thư huỷ riêng).
  - **Nhóm** = mọi dòng của đơn **chưa đánh dấu** `booking_moves.notified_at` (các dòng sau dòng đã xử lý email gần nhất). Không đo khoảng cách thời gian giữa các dòng: hai lần dời cách nhau 35 giây (quá hạn hoàn tác 30 giây nhưng chưa tới 45 giây gửi thư) vẫn là MỘT thư với "lịch cũ" là chỗ ban đầu. "Ban đầu" = `from_*` của dòng đầu nhóm, "cuối" = trạng thái hiện tại của đơn.
  - **Đánh dấu đã xử lý:** khi quyết định gửi (hoặc bỏ vì `unchanged`), loader chạy `UPDATE booking_moves SET notified_at = NOW() WHERE booking_id = ? AND id <= moveId AND notified_at IS NULL`. Chỉ tiến trình nào đánh dấu được ≥ 1 dòng mới được gửi; tiến trình đến sau thấy 0 dòng → `skipped reason=superseded`. Nhờ vậy không gửi trùng kể cả khi chạy nhiều tiến trình. Nếu SMTP lỗi, các dòng vẫn đã đánh dấu (email là thông báo best-effort, ADR-0014).
  - Ban đầu = cuối (sân, giờ, giá) → `skipped reason=unchanged` (hoàn tác về như cũ – AC-03.1).
  - Còn lại → thư: lịch cũ → lịch mới, giá cũ → giá mới (khi khác), "Nếu không phù hợp, vui lòng liên hệ sân", nút "Xem đơn của tôi", **kèm mã QR mới** (`checkInQr.targetsOf` thêm `BOOKING_RESCHEDULED`). Không tên khách, escape HTML, không gửi `*.demo.local` ở production (recipientGuard có sẵn).
- Thêm `superseded`, `unchanged`, `owner_limit` vào `SkipReason` của `log.ts`; `queue_full` và `owner_limit` ghi mức `warn`.

### 2.8 Trả lời câu hỏi của BA

**Q6 – Hàng đợi trong bộ nhớ hẹn 30 giây có ổn không?** Ổn cho bản 1, với cách làm ở 2.7:
- Hẹn giờ chỉ là "nhắc kiểm tra"; **quyết định gửi đọc từ DB** (`booking_moves`), không từ bộ nhớ. Nên: gộp nhiều lần dời thành 1 thư theo trạng thái cuối, hoàn tác thì không gửi, và **chạy nhiều tiến trình cũng không gửi trùng**: chỉ việc của dòng mới nhất được gửi, dù hẹn giờ nằm ở tiến trình nào.
- Rủi ro duy nhất: API khởi động lại (deploy Railway) trong 45 giây sau lần dời → mất thư đó. Cùng loại rủi ro ADR-0014 đã chấp nhận (email là thông báo; khách vẫn thấy lịch mới và ghi chú "trước: …" ở "Đơn của tôi"). Khi làm outbox (bản 2) thì `notifyAfter` thành dòng outbox có `send_after`, không đổi chỗ gọi.
- Thư đến ~45 giây sau lần thao tác cuối, không phải đúng 30 giây (TL-4).

**Q15 – Hạn `exp` của mã QR cũ có làm hỏng check-in?** **Có, khi dời sang giờ muộn hơn.** Mã ký `SFC1.<bookingId>.<exp>` với `exp = endAt` **lúc ký**; `verifyCheckInCode` trả `EXPIRED` khi `now ≥ exp`, trước cả khi đọc DB. Ví dụ dời 09/12 18:00–19:30 → 10/12: mã trong email xác nhận hết hạn 19:30 ngày 09/12, nên ngày 10/12 nhân viên quét sẽ nhận "Mã check-in đã hết hạn". Không bao giờ check-in **sai giờ**: sau chữ ký, `verifyCodeForStaff` kiểm đơn theo `startAt` trong DB (chỉ đơn hôm nay) và check-in kiểm điều kiện thời gian trong DB. Dời sang giờ sớm hơn thì mã cũ vẫn dùng được (exp muộn hơn, vô hại). Xử lý:
- Email đổi lịch **kèm mã QR mới** (2.7); "Đơn của tôi" luôn ký mã theo `endAt` hiện tại nên đã đúng.
- Không thu hồi mã cũ, không đổi ADR-0015 (đổi `verify` sang bỏ qua `exp` là đổi mô hình bảo mật, không đáng cho ca này).
- Đường dự phòng có sẵn: nhân viên tìm đơn trên lịch sân hôm nay và check-in bằng nút.

### 2.9 Sửa API đọc có sẵn

- `GET /api/admin/bookings/:id`: thêm `movable` (= `isMovable` và demo được phép) và `moves: [{ id, kind, at, actor: { name } | null, from: { courtName, startAt, endAt, totalPrice }, to: {…} }]` theo thứ tự thời gian. +2 câu cố định (`booking_moves` của đơn; tên sân qua `IN`); tên Quản lý qua `loadUserNames` đã có (gộp vào `personIdsOf`).
- `GET /api/admin/calendar`: mỗi khối thêm `canMove` (= `movable`) và `moved` (đơn đang ở khác chỗ ban đầu). +1 câu `booking_moves WHERE booking_id IN (…)` cho các đơn của tuần. Kiểu `StaffBookingItem` của lịch nhân viên **không đổi**: admin map thêm trường sau `buildCourts`.
- `GET /api/me/bookings`: mỗi đơn thêm `rescheduledFrom: { courtName, startAt, endAt } | null` (từ dòng `MOVE` đầu tiên khi đơn đang khác chỗ đó). +1 câu cố định. "Buổi k/n" của buổi định kỳ đã dời tính theo **ngày gốc** (TL-6).
- Hàm thuần dùng chung `bookings/booking.move.view.ts`: `originOf(moves, current)` → chỗ ban đầu hoặc `null` (đã hoàn tác về chỗ cũ thì `null`).

### 2.10 Rate limit, demo, log

- `adminMove.rateLimit.ts` (bản sao mẫu `adminBookings.rateLimit.ts`): 60 / 15 phút, khoá `admin-move:user:<id>`, **một instance** cho move và undo, đếm mọi kết quả, `NODE_ENV=test` → 1000; `createAdminBookingRouters({ moveLimiter })` nhận tham số để test 429. `move-options` chỉ chịu limiter chung 300 / 15 phút / IP.
- Demo: như huỷ hộ (TB-1) – `loadDemoViewer` + `hidesContactOf(viewer, ownerId)` (dựa trên `createDemoCheck` / `isDemoAccount`). `DEMO_READONLY_EMAILS` rỗng → không thêm câu SQL.
- Log (`logger`, pino): `[booking.move] result=ok|<code> bookingId=… moveId=…` và `[booking.moveUndo] …`. Không log tên, email, số điện thoại, giá kỳ vọng hay body.

## 3. Database

- **Bảng mới `booking_moves`** (model `BookingMove`), **enum mới** `BookingMoveKind { MOVE, UNDO }`. Không sửa cột nào của bảng cũ; `Booking` chỉ thêm quan hệ ngược `moves BookingMove[]`.
- Chỉ `booking_id` có khoá ngoại (tới `bookings`), **`ON DELETE RESTRICT`** (mặc định). **Bất biến: ứng dụng không bao giờ xoá đơn, và lịch sử dời không biến mất theo đơn.** Chỗ nào dọn dữ liệu (test, seed, e2e) phải xoá `booking_moves` của các đơn đó trước rồi mới xoá đơn (`deleteBookings` trong `api/prisma/seedCleanup.ts`).
- Cột `notified_at DATETIME(3) NULL`: dấu "dòng này đã được xử lý cho email đổi lịch" (2.7). `actor_id`, `from_court_id`, `to_court_id` là **INT thường, không `@relation`** – cùng lý do với `checked_in_by_id`, `cancelled_by_id` (ADR-0009, ADR-0012): `INSERT` có khoá ngoại tới `users` sẽ xin khoá S `users` khi đang giữ X `bookings`, đảo thứ tự khoá (BR-11). Hai cột sân không cần khoá ngoại vì sân không bao giờ bị xoá (ADR-0003); tên sân đọc bằng câu `IN`.
- Index: `@@index([bookingId, id])` (khoá ngoại + "dòng mới nhất của đơn" + lịch sử theo thứ tự). Không cần index nào khác (mọi truy vấn đi theo `booking_id`).
- `created_at` `DATETIME(3)` (so 30 giây tới mili giây). Tiền `Decimal(12, 0)`.
- Tên migration: `booking_moves`.

```prisma
enum BookingMoveKind {
  MOVE
  UNDO
}

model BookingMove {
  id          Int             @id @default(autoincrement())
  booking     Booking         @relation(fields: [bookingId], references: [id])
  bookingId   Int             @map("booking_id")
  kind        BookingMoveKind
  actorId     Int             @map("actor_id") // Quản lý; INT thường, KHÔNG @relation (BR-11)
  fromCourtId Int             @map("from_court_id")
  fromStartAt DateTime        @map("from_start_at") // UTC
  fromEndAt   DateTime        @map("from_end_at")
  fromPrice   Decimal         @map("from_price") @db.Decimal(12, 0)
  toCourtId   Int             @map("to_court_id")
  toStartAt   DateTime        @map("to_start_at")
  toEndAt     DateTime        @map("to_end_at")
  toPrice     Decimal         @map("to_price") @db.Decimal(12, 0)
  createdAt   DateTime        @default(now()) @map("created_at") @db.DateTime(3)
  notifiedAt  DateTime?       @map("notified_at") @db.DateTime(3) // email đổi lịch đã xử lý (2.7)

  @@index([bookingId, id])
  @@map("booking_moves")
}
```

```mermaid
erDiagram
    users ||--o{ bookings : "đặt (user_id)"
    courts ||--o{ bookings : "được đặt (court_id)"
    bookings ||--o{ booking_moves : "lịch sử dời (booking_id)"
    bookings {
        int id PK
        int user_id FK
        int court_id FK
        datetime start_at
        datetime end_at
        decimal total_price
        enum status
        int recurring_id FK
    }
    booking_moves {
        int id PK
        int booking_id FK
        enum kind "MOVE | UNDO"
        int actor_id "users.id, không khoá ngoại"
        int from_court_id "courts.id, không khoá ngoại"
        datetime from_start_at
        datetime from_end_at
        decimal from_price
        int to_court_id "courts.id, không khoá ngoại"
        datetime to_start_at
        datetime to_end_at
        decimal to_price
        datetime created_at "DATETIME(3)"
    }
    courts {
        int id PK
        int venue_id FK
        int sport_id FK
        boolean is_active
    }
    users {
        int id PK
        enum role
    }
```

Seed: không bắt buộc; nên thêm 1 dòng `MOVE` cho một đơn tương lai của khách seed để bảng chi tiết có ví dụ lịch sử.

## 4. Frontend

| Màn hình | Đường dẫn | Server / Client | API dùng | Ghi chú |
| --- | --- | --- | --- | --- |
| Lịch tổng (sửa) | `/admin/calendar` | Client (như hiện tại) | `GET /api/admin/calendar`, `move-options`, `move`, `move/undo` | Không SEO (`/admin` đã `noindex`). Không thuộc 5 màn hình chính |
| Bảng chi tiết đơn (sửa, dùng chung) | `?bookingId=` trên `/admin/calendar`, `/admin/bookings` | Client | `GET /api/admin/bookings/:id` | Nút "Dời đơn", lịch sử dời |
| Hộp "Dời đơn" (mới) | trong bảng chi tiết | Client | `move-options`, `move` | 375px, bàn phím |
| Đơn của tôi (sửa) | `/account/bookings` | Client | `GET /api/me/bookings` | Ghi chú "Sân đã đổi lịch đơn này (trước: …)" |

### 4.1 Mã và dữ liệu (`web/src/features/admin-bookings/`)

- `api.ts`: `useMoveOptions(bookingId, date, courtId?)` (query key `[...ADMIN_BOOKINGS_KEY, "move-options", id, date, courtId]`, `staleTime: 0`), `useMoveBooking()`, `useUndoMove()` (mutation key riêng). Thành công / `BOOKING_CHANGED` / `BOOKING_CONFLICT` → `invalidateQueries(ADMIN_BOOKINGS_KEY)` (lịch, chi tiết, danh sách) – dùng lại `refreshAfterCancel` (đổi tên chung `refreshAdminBookings`).
- `move.ts` (hàm thuần, có test): `targetStartAt(booking, date)` (giữ giờ VN, ghép ngày mới), `canDropOn(booking, court, date, now)` (cùng môn, ngày ∈ [hôm nay, +84], giờ mới > now, khác ô cũ), `moveToastText(…)`, `priceDiffers`.
- `errors.ts`: thêm map các mã ở 2.2 (không hiện mã HTTP).
- `history.ts`: thêm dòng "Dời lúc 10:05 07/12/2026 bởi Quản lý Nguyễn Văn Quản: Sân 1 · 09/12 18:00 – 19:30 → Sân 2 · 10/12 18:00 – 19:30 · 300.000 ₫ → 330.000 ₫" và "Hoàn tác dời lúc …", trộn theo thời gian với các dòng có sẵn. Mọi ngày / giờ / tiền qua `lib/format.ts`.
- `components/feedback/undo-toast.ts` **(dùng chung, cho cả bước 23 – Q5 / TL-7)**: `showUndoToast({ message, undoUntil, serverTime, onUndo })` bọc `sonner` (`toast(message, { action: { label: "Hoàn tác" }, duration })`), duration = `undoUntil − serverTime` (không theo đồng hồ máy), nút khoá khi đang gửi.

### 4.2 Kéo thả trên bảng tuần (≥ 1024px, `week-table.tsx`)

- dnd-kit **có sẵn** (`@dnd-kit/core` 6.3.1), không thêm thư viện. `DndContext` bọc bảng; **chỉ `MouseSensor` `{ distance: 5 }`** (chuột + bút; không `TouchSensor` vì < 1024px không kéo thả – Q12; không `KeyboardSensor` – Q13). Bấm (không kéo) vẫn mở chi tiết như cũ.
- Khối đơn `useDraggable({ id: "booking:<id>", disabled: !canMove })`; có tay kéo (icon, `aria-hidden`) chỉ khi `canMove`. `aria-roledescription="đơn kéo được"`, `aria-describedby` → câu ẩn "Nhấn Enter để mở chi tiết, dùng nút Dời đơn để đổi sân hoặc giờ" (AC-02.4). Ghi đè `announcements` của dnd-kit bằng câu tiếng Việt ngắn; vùng `aria-live="polite"` báo kết quả.
- Ô `useDroppable({ id: "cell:<courtId>:<date>", disabled })` với `disabled = !canDropOn(...)` tính một lần ở `onDragStart`. Ô hợp lệ đang trỏ: viền `ring-2`; ô cấm: `cursor-not-allowed`, không tô. Khối gốc `opacity-50`; `DragOverlay` hiện bản sao. `prefers-reduced-motion` → `dropAnimation={null}`.
- `onDragEnd`: không `over` / đúng ô cũ → không làm gì (AC-01.4). Ngược lại:
  1. Cập nhật lạc quan: `setQueryData` của lịch tuần chuyển khối sang ô mới, nhãn "Đang dời…", khối không kéo được.
  2. `fetchQuery(move-options, { date, courtId })` lấy giá ở đúng giờ đó. `BUSY` → báo `BOOKING_CONFLICT` ngay, trả khối về (không gọi POST). `totalPrice === null` → `NO_PRICE_RULE`.
  3. Giá bằng giá cũ → gọi `move`. Khác → `AlertDialog` "Dời đơn #123?" (giờ cũ → mới, sân cũ → mới, "Giá: 300.000 ₫ → 360.000 ₫", nút "Dời đơn" / "Thôi"); "Thôi" / `Esc` → trả khối về (AC-01.3).
  4. Thành công → `showUndoToast` "Đã dời đơn #123 sang Sân 2, Thứ Năm 10/12/2026 18:00 – 19:30" + invalidate (tóm tắt tuần cập nhật). Lỗi → khôi phục `setQueryData` cũ, toast lỗi theo mã; `BOOKING_CHANGED` / `BOOKING_CONFLICT` thêm invalidate.
- Kéo chỉ trong tuần đang xem; dời sang tuần khác dùng hộp "Dời đơn".

### 4.3 Hộp "Dời đơn" (`move-booking-dialog.tsx`, mọi kích thước màn hình)

- Mở từ nút "Dời đơn" trong `booking-detail-sheet.tsx` (chỉ khi `movable`). ≥ 640px: `Dialog`; < 640px: `Sheet` từ dưới, toàn chiều rộng 375px. Form React Hook Form + Zod: `date` (ô ngày, min hôm nay, max +84), `courtId` (`Select` sân trả về từ `move-options`), `startAt` (nhóm nút radio `role="radiogroup"`, lưới 3–4 cột, mỗi nút ≥ 44px – `TOUCH_TARGET`).
- Mỗi giờ: "Trống" / "Đã có đơn" (`BUSY`, `disabled`) / "Đã qua" / "Chưa có giá" / "Hiện tại"; thời lượng cố định "1 giờ 30 phút". Dòng tóm tắt "Mới: Sân 2 · Thứ Năm 10/12/2026 · 19:00 – 20:30 · 330.000 ₫ (cũ 300.000 ₫)". Chưa đổi gì → nút "Dời đơn" khoá (AC-02.2). Giá khác cũ: tóm tắt đã hiện giá → bấm "Dời đơn" là xác nhận, không hỏi lần hai.
- **4 trạng thái** của danh sách giờ: đang tải → skeleton lưới nút; lỗi → `SectionError` + "Thử lại"; rỗng → "Không có sân cùng môn đang hoạt động" / "Ngày này không còn giờ trống, hãy chọn ngày khác"; có dữ liệu.
- Lỗi khi gửi hiện **trong hộp**, giữ lựa chọn (AC-02.5): `BOOKING_CONFLICT` → refetch `move-options`; `PRICE_CHANGED` → cập nhật giá từ `details.totalPrice`, đổi câu tóm tắt, người dùng bấm lại; lỗi mạng / 500 / 503 → "Không dời được đơn, vui lòng thử lại". Đang gửi: nút khoá "Đang dời…".
- A11y: focus vào ô "Ngày" khi mở; `Esc` đóng; đóng → focus về nút "Dời đơn" (Radix làm sẵn); kết quả đọc qua `aria-live`.

### 4.4 `/admin/calendar` < 1024px và "Đơn của tôi"

- < 1024px (dải ngày + lưới sân × giờ có sẵn): **không** gắn `DndContext`; dời qua bảng chi tiết → "Dời đơn".
- Khối đơn có `moved` → nhãn chữ "Đã dời" (cạnh nhãn "Định kỳ k/n" nếu có).
- `/account/bookings`: thẻ đơn có `rescheduledFrom` → dòng "Sân đã đổi lịch đơn này (trước: Sân 1 · 09/12/2026 18:00 – 19:30)". Mã QR lấy từ API có sẵn nên tự đúng lịch mới.

### 4.5 Điểm lệch đã chấp nhận (frontend, sau review)

- **Mã đơn `#000123`:** toast, hộp xác nhận và hộp "Dời đơn" dùng `formatBookingCode` (`#` + 6 chữ số) thay cho `#123` trong ví dụ ở trên; thống nhất với phần còn lại của giao diện.
- **`canDropOn` chặn sân đang ngừng:** ô của sân `isActive = false` bị cấm thả ngay ở `onDragStart` (ngoài các điều kiện cùng môn, ngày trong [hôm nay, +84], giờ mới sau bây giờ, khác ô cũ). Nếu `move-options` không trả khung đích (sân ngừng giữa chừng) thì báo `COURT_UNAVAILABLE`, không báo "trùng giờ".
- **Toast hoàn tác 15 giây:** nút "Hoàn tác" biến mất theo hạn (`undoUntil`), tức là giới hạn thời gian theo WCAG 2.2.1 (Timing Adjustable). Chấp nhận cho bản 1 vì dời đơn có đường lui khác: Quản lý dời lại bằng hộp "Dời đơn" bất kỳ lúc nào; việc hoàn tác chỉ là lối tắt.
- **Khôi phục khi lỗi:** chỉ trả đúng khối đang dời về chỗ cũ (`moveBlock` đảo ngược, chỉ khi khối còn ở ô lạc quan), không ghi đè cả tuần bằng bản chụp; hộp xác nhận đang chờ mà rời trang thì coi như "Thôi".
- **Nhãn "Đã dời" ở mọi cỡ màn hình (BR-02):** bảng tuần và lưới ngày < 1024px (`ScheduleGrid` / `BookingBlock` nhận `extraLabel`, `/staff` không đổi).

## 5. Rủi ro và cách xử lý

| Rủi ro | Cách xử lý |
| --- | --- |
| Đặt trùng khi dời song song với đặt sân / dời khác | Khoá `courts` của **cả hai** sân trong một câu `ORDER BY id FOR UPDATE` trước mọi câu đọc; kiểm trùng sau khoá. Test bắt buộc: 2 request dời 2 đơn khác nhau vào cùng khung (`Promise.all`) → 1 thành công, 1 `BOOKING_CONFLICT`; dời vs `POST /api/bookings` cùng khung; 2 Quản lý dời cùng một đơn → 1 thành công, 1 `BOOKING_CHANGED` |
| Deadlock khi dời chéo hai sân | Thứ tự khoá cố định (2.4, bảng đối chiếu). Test dời chéo song song × 20 lần, kỳ vọng `getDeadlockRetryCount() === 0`; `withDeadlockRetry` chỉ là lưới an toàn |
| Khoá đơn trước khoá sân (đảo thứ tự) | Lõi dời **không** đọc đơn có khoá trước câu khoá sân; câu đọc ngoài tx chỉ để 404 / demo. Comment "PHẢI là câu đầu tiên" như `lockBookableCourt` |
| Khoá S `users` khi ghi lịch sử | `actor_id` không khoá ngoại (mục 3); test kiểm `information_schema` không có FK `booking_moves → users` |
| Múi giờ | `startAt` ISO có offset; kiểm mốc 30' theo phút VN (`toVietnamParts`); ngày VN qua `vietnamDateString`; web ghép ngày + giờ VN bằng hàm có sẵn trong `features/browse/dates`. Test với `TZ=UTC` và `TZ=Asia/Ho_Chi_Minh` |
| Tiền | `Decimal(12,0)`; so giá bằng `Decimal.equals`; hoàn tác ghi **đúng** `from_price` (không tính lại) |
| Hoàn tác khi nhiều tiến trình | Không giữ trạng thái trong bộ nhớ: mọi điều kiện đọc `booking_moves` dưới khoá (ADR-0021) |
| Mất email khi deploy trong 45 s | Chấp nhận như ADR-0014; trạng thái thật ở "Đơn của tôi" |
| Mã QR cũ hết hạn khi dời muộn hơn | Email đổi lịch kèm mã mới; nhân viên vẫn check-in bằng nút (2.8) |
| "Định kỳ k/n" đổi khi buổi bị dời sang tuần khác | Tính `sessionIndex` theo ngày gốc (`originOf`) – TL-6 |
| Kéo nhầm khi chỉ muốn bấm mở chi tiết | `MouseSensor distance: 5`; giá đổi thì luôn hỏi; giá không đổi thì có "Hoàn tác" 15 s |
| Cập nhật lạc quan lệch dữ liệu | Lưu bản cũ trước `setQueryData`, khôi phục khi lỗi; luôn invalidate sau khi xong |
| Lạm dụng bằng tài khoản Quản lý demo | Chỉ đơn của 4 tài khoản seed (403), rate limit 60 / 15 phút / tài khoản |
| Công việc (Kanban) gắn với đơn không đổi theo | Đúng phạm vi (BR-13); ghi vào hướng dẫn nghiệm thu |

## 6. Danh sách task

### Backend (13)

- [ ] **BE-1** Migration `booking_moves` + enum `BookingMoveKind` + quan hệ ngược trong `Booking`; `npx prisma generate`. Test: không có FK `booking_moves → users / courts` (information_schema).
- [ ] **BE-2** `booking.move.rules.ts`: hằng, `isMovable`, `assertMoveTarget` (đúng thứ tự BR-08), kiểm mốc 30' VN, cửa sổ 84 ngày. Unit test đủ nhánh + biên (`startAt = now`, ngày +84 / +85, `22:00` đóng cửa, `24:00`).
- [ ] **BE-3** `adminMove.schema.ts`: `moveBodySchema`, `undoBodySchema`, `moveOptionsQuerySchema` (bỏ trường lạ, ISO bắt buộc có múi giờ, `expectedPrice` như `booking.schema`). Unit test.
- [ ] **BE-4** `booking.move.view.ts`: `originOf`, nhóm dòng cho email (`rescheduleGroup`), map lịch sử. Unit test (dời 2 lần, dời rồi hoàn tác, khoảng cách > 30 s).
- [ ] **BE-5** Lõi `moveBooking` (2.4) trong `bookings/booking.move.service.ts`: khoá `courts` một câu id tăng dần → `venues` / `sports` FOR SHARE → `bookings` FOR UPDATE → kiểm → `findHoldingInRange` (bỏ chính đơn) → `quoteBookingPriceDetail` → UPDATE + INSERT; `withDeadlockRetry` + `LOCKING_TX_OPTIONS`; export `priceChanged`, `toBreakdownView` từ `booking.service.ts`. Test tích hợp từng mã lỗi.
- [ ] **BE-6** Lõi `undoMove` (2.5). Test: quá 30 s (fake `now`), người khác, không phải lần gần nhất, đơn bị huỷ / check-in sau khi dời, khung cũ bị chiếm → 409, giá trả đúng giá cũ.
- [ ] **BE-7** `adminMove.service.ts` + controller + route (`move-options`, `move`, `move/undo`) trong `adminOnly()`; demo 403 như `cancelAsAdmin`; response `AdminBookingDetail` + `move`. Test quyền: 401, 403 khách / nhân viên, 403 demo, đơn seed của demo được dời.
- [ ] **BE-8** `GET move-options` (2.3): 4 câu cố định, giá bằng `calcPriceDetail`, bỏ chính đơn khi tính `BUSY`. Test số câu SQL không phụ thuộc số sân / số đơn.
- [ ] **BE-9** `adminMove.rateLimit.ts` 60 / 15 phút / tài khoản, chung move + undo; test 429 với limiter nhỏ.
- [ ] **BE-10** Test đồng thời bắt buộc (`adminMove.concurrency.int.test.ts`): 2 đơn vào cùng khung; dời vs đặt sân; 2 Quản lý cùng một đơn; dời chéo hai sân × 20 (0 lần thử lại deadlock); dời vs huỷ cùng đơn; hoàn tác vs đặt sân vào khung cũ.
- [ ] **BE-11** `publishSlots` biến thể `venueDates` + gọi sau commit ở move / undo; cập nhật `slots.coverage.test.ts`; test phát cả ngày cũ lẫn ngày mới.
- [ ] **BE-12** Email: `notifyAfter`, sự kiện `BOOKING_RESCHEDULED`, `loadEmailData` (superseded / unchanged / đã huỷ), template "Đơn #id đã đổi lịch" kèm QR mới, `SkipReason` mới. Test fake timers: 1 lần dời → 1 thư; dời 2 lần trong 30 s → 1 thư theo trạng thái cuối; dời + hoàn tác → 0 thư; SMTP lỗi không ảnh hưởng response; demo.local ở production không gửi.
- [ ] **BE-13** Sửa API đọc (2.9): chi tiết (`movable`, `moves`), lịch tuần (`canMove`, `moved`), `/api/me/bookings` (`rescheduledFrom`, "Buổi k/n" theo ngày gốc). Cập nhật Postman `docs/api/` cho 3 endpoint mới.

### Frontend (9)

- [ ] **FE-1** Kiểu (`types.ts`) + `api.ts` (`useMoveOptions`, `useMoveBooking`, `useUndoMove`, `refreshAdminBookings`) + `errors.ts` thêm mã. Test hook với MSW.
- [ ] **FE-2** `move.ts` hàm thuần (`targetStartAt`, `canDropOn`, `moveToastText`, `priceDiffers`). Unit test kể cả múi giờ máy khác VN.
- [ ] **FE-3** `components/feedback/undo-toast.ts` dùng chung (đếm theo `serverTime`). Test.
- [ ] **FE-4** `move-booking-dialog.tsx`: form RHF + Zod, lưới giờ radio, tóm tắt giá cũ → mới, 4 trạng thái, lỗi trong hộp (`PRICE_CHANGED`, `BOOKING_CONFLICT`), 375px, bàn phím, focus trả về. Test RTL.
- [ ] **FE-5** Bảng chi tiết: nút "Dời đơn" (chỉ khi `movable`) + lịch sử dời trong `history.ts`. Test.
- [ ] **FE-6** Kéo thả `week-table.tsx`: `DndContext` + `MouseSensor`, draggable / droppable, ô cấm, `DragOverlay`, reduced-motion, câu đọc tiếng Việt. Test gọi thẳng `onDragEnd` như `board-columns.test.tsx`.
- [ ] **FE-7** Luồng thả: cập nhật lạc quan → `move-options` → hộp xác nhận khi giá đổi → `move` → toast hoàn tác / khôi phục khi lỗi; nhãn "Đã dời". Test các nhánh AC-01.2 – AC-01.8.
- [ ] **FE-8** `/account/bookings`: dòng "Sân đã đổi lịch đơn này (trước: …)". Test.
- [ ] **FE-9** Kiểm tay 375px / 1024px / 1440px, bàn phím, trình đọc màn hình (NVDA) cho hộp "Dời đơn"; `npm run lint`, `npm run build`.

## 7. Quyết định kiến trúc

- [ADR-0021](../../adr/0021-doi-don-lich-su-booking-moves-va-hoan-tac-khong-trang-thai.md) (**đã chấp nhận**): bảng `booking_moves` làm lịch sử + nguồn hoàn tác không trạng thái + quyết định email trễ đọc từ DB; khoá hai sân một câu id tăng dần.
- Áp dụng, không đổi: ADR-0001 (khoá dòng sân), 0005 (thứ tự khoá, giá theo phút), 0007 (giá kỳ vọng), 0009 (cột người thực hiện không khoá ngoại), 0012 (bất biến index khoá ngoại), 0014 (email sau commit), 0015 (QR ký HMAC), 0017 (hub trong tiến trình).

## 8. Câu hỏi của Tech Lead

- [ ] **TL-1 – Sân đích khác cụm (gọi thẳng API).** Đề xuất: mã mới 422 `COURT_NOT_IN_VENUE` "Chỉ dời được sang sân trong cùng cụm", kiểm **trước** `SPORT_MISMATCH`. Web không bao giờ gửi được (chỉ liệt kê sân cùng cụm). Phương án khác: dùng chung `SPORT_MISMATCH` (câu không đúng nghĩa).
- [ ] **TL-2 – Đích trùng đúng chỗ hiện tại.** Đề xuất: 422 `NO_CHANGE`, không ghi lịch sử, không email. Phương án khác: 200 không làm gì (khó phân biệt với dời thành công trong log).
- [ ] **TL-3 – Hoàn tác có kiểm lại sân / cụm đang hoạt động, giờ mở cửa, bảng giá không?** Đề xuất: **không**; hoàn tác trả về đúng trạng thái 30 giây trước, chỉ kiểm trùng giờ và giờ cũ chưa qua (BR-10). Phương án khác: kiểm như dời thường → hoàn tác có thể bị `COURT_UNAVAILABLE` trong ca rất hiếm.
- [ ] **TL-4 – Email gửi ~45 giây sau lần thao tác cuối** (30 s hạn hoàn tác + 15 s chờ transaction hoàn tác commit) thay vì đúng 30 giây như BR-12. Đề xuất: đồng ý (khách không nhận ra khác biệt; tránh gửi thư rồi Quản lý vẫn hoàn tác được).
- [ ] **TL-5 – Email đổi lịch kèm mã QR mới** (trả lời Q15, mục 2.8): BR-13 / Q15 của BA đề xuất "không kèm mã mới", nhưng mã cũ **hỏng** khi dời sang giờ muộn hơn. Đề xuất: kèm mã mới (dùng lại `buildQrPart`). Phương án khác: không kèm, nhắc khách mở "Đơn của tôi".
- [ ] **TL-6 – "Buổi k/n" của buổi định kỳ đã dời.** Hiện tính từ ngày VN của `startAt`; dời sang tuần khác sẽ ra số sai / trùng. Đề xuất: tính theo ngày **gốc** (`originOf` từ `booking_moves`) ở chi tiết, lịch tuần và "Đơn của tôi". Phương án khác: chấp nhận số theo ngày mới.
- [ ] **TL-7 – Toast "Hoàn tác" dùng chung (Q5).** Đề xuất: làm `showUndoToast` ở bước này (FE-3) để bước 23 dùng lại cho huỷ / check-in. Chỉ phần giao diện; mỗi thao tác có API hoàn tác riêng.
- [ ] **TL-8 – Cụm đang ngừng hoạt động.** Vì đích phải cùng cụm và đang hoạt động (BR-03, Q3), đơn ở cụm đã ngừng **không có đích hợp lệ** – `move-options` trả `courts: []`, hộp hiện "Không có sân cùng môn đang hoạt động". Đề xuất: chấp nhận (Quản lý huỷ hộ như cũ). Phương án khác: cho dời sang cụm khác khi cụm gốc ngừng – thuộc Q3.
- [ ] **TL-9 – Ghi nhận ngoài requirements:** `move-options` là API đọc mới (BA chỉ mô tả giao diện); bảng mã lỗi thêm `NO_CHANGE`, `COURT_NOT_IN_VENUE`. Không cần quyết định, chỉ để chủ dự án biết khi duyệt.
