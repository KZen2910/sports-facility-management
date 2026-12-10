# Thiết kế: Ctrl+K, hoàn tác, chuyển trang mượt

- **Slug:** `ux-power` · **Trạng thái:** Đã duyệt 2026-12-09 cùng [requirements.md](requirements.md) – Q1–Q11 và TL-1..TL-12 theo đề xuất
- **Liên quan:** [ADR-0022](../../adr/0022-lich-su-trang-thai-don-va-hoan-tac-huy-check-in.md) (đã chấp nhận), ADR-0001, 0007, 0009, 0010, 0011, 0012, 0014, 0017, 0021; design `admin-bookings`, `my-account`, `staff-schedule`, `recurring-booking`, `email`, `realtime-slots`, `admin-calendar-dnd`
- **Figma:** không (roadmap bước 23; không màn hình nào thuộc 5 màn hình chính)
- **Mở lại quyết định cũ:** staff-schedule **Q6** ("không hoàn tác check-in ở bản 1") và mẫu "check-in / huỷ = một câu UPDATE autocommit" của ADR-0009 – xem 2.3, 2.6 và ADR-0022.

## 1. Tóm tắt giải pháp

Làm thành **3 Pull Request nối tiếp** (Q11):

1. **PR-1 – Cập nhật lạc quan + hoàn tác** (rủi ro nhất). Thêm **bảng `booking_status_events`** (lịch sử huỷ / hoàn tác huỷ / check-in / hoàn tác check-in), theo đúng mẫu `booking_moves` của ADR-0021: hoàn tác **không giữ gì trong bộ nhớ**, mọi điều kiện đọc DB dưới khoá. Huỷ một đơn và check-in đổi từ "một câu UPDATE autocommit" thành **transaction ngắn chỉ khoá đúng dòng đơn** (để ghi lịch sử cùng lúc và biết trạng thái trước khi huỷ). Hoàn tác huỷ chạy như đặt sân: `courts FOR UPDATE → users FOR UPDATE → bookings FOR UPDATE`, rồi kiểm trùng và hạn mức. Email huỷ một đơn gửi trễ 45 giây bằng `notifyAfter` có sẵn, loader quyết định từ DB (`notified_at`). Web dùng **lớp phủ lạc quan theo `useMutationState`** của TanStack Query (không sửa cache) + `showUndoToast` của bước 22.
2. **PR-2 – Ctrl+K + API tìm nhanh gộp.** Một API `GET /api/quick-search` trả mọi nhóm trong một lần gọi, phạm vi theo vai trò quyết định ở máy chủ. Khung tìm dùng **`cmdk`** (qua shadcn `Command`, thư viện mới duy nhất), tải lười khi mở lần đầu.
3. **PR-3 – View Transitions.** `<ViewTransition>` của React 19.3 (có sẵn trong Next 16, không cần cờ) bọc vùng nội dung của `/admin`, `/staff`, `/account`; không chạm trang công khai.

**Phần phụ thuộc câu hỏi của BA** (đang theo đề xuất; cột cuối là phần phải sửa nếu chủ dự án chọn khác):

| Câu | Phần thiết kế chịu ảnh hưởng | Nếu chọn khác |
| --- | --- | --- |
| Q1 khách không có Ctrl+K | `QuickSearchRoot` chỉ trong layout `/admin`, `/staff`, `/account` + `requireRole(ADMIN, STAFF)` | Khung rút gọn cho khách: thêm `CUSTOMER` vào route, nhánh service "Đơn của tôi + cụm sân công khai", catalog trang của khách; vẫn không gắn vào trang công khai |
| Q2 API gộp mới | 2.10 | Gọi API có sẵn: bỏ BE-11..14; Quản lý gọi 3 API song song (tốn lượt 300 / 15 phút / IP), Nhân viên chỉ lọc lịch hôm nay đã tải ở trình duyệt |
| Q3 "Gần đây" `localStorage` | FE 4.2 `recent.ts` | Không có "Gần đây": bỏ file; lưu máy chủ: bảng mới + API, không khuyến nghị |
| Q4 Quản lý tìm Nhân viên | nhóm `staff` trong 2.10 | Bỏ nhóm: xoá 1 câu truy vấn và 1 nhóm giao diện |
| Q5 email trễ 45 giây | 2.8 | Gửi ngay + thư "Đơn đã được khôi phục": bỏ `notifyAfter` ở huỷ, thêm 2 sự kiện + template; không cần `notified_at` |
| Q6 có lịch sử | bảng `booking_status_events` (mục 3) | Không lưu: vẫn **cần** nơi giữ trạng thái trước khi huỷ (`PENDING` / `CONFIRMED`) và người / thời điểm cho hoàn tác → tối thiểu 3 cột mới trên `bookings`; không khuyến nghị |
| Q7 VT chỉ khu riêng | FE 4.4 | Thêm `/venues` → `/venues/[slug]`: shared element ảnh cụm, phải đo lại Lighthouse; ngoài PR-3 |
| Q8 khách có hoàn tác | 2.5 nhánh khách, BE-5 phần hạn mức, FE-5 | Bỏ: bỏ `POST /api/me/bookings/:id/cancel/undo`, bỏ kiểm hạn mức, email khách huỷ vẫn gửi ngay |
| Q9 15 s / 30 s | hằng `UNDO_UI_MS`, `UNDO_SERVER_MS` (dùng chung với bước 22) | Check-in 60 s: hằng riêng `CHECK_IN_UNDO_*`; không đổi cấu trúc |
| Q10 giữ hộp xác nhận | FE | Check-in một chạm: chỉ FE |
| Q11 3 PR | mục 6 | Tách 3 bước roadmap: chỉ đổi progress / roadmap |

## 2. API

| Method | Đường dẫn | Quyền | Mô tả | PR | Story |
| --- | --- | --- | --- | --- | --- |
| POST | `/api/admin/bookings/:id/cancel` (sửa) | ADMIN | Thêm `undo: { eventId, undoUntil }` vào response, ghi lịch sử, email trễ | 1 | US-03 |
| POST | `/api/admin/bookings/:id/cancel/undo` **(mới)** | ADMIN | Hoàn tác huỷ hộ | 1 | US-03 |
| POST | `/api/me/bookings/:id/cancel` (sửa) | CUSTOMER | Như trên cho khách | 1 | US-05 |
| POST | `/api/me/bookings/:id/cancel/undo` **(mới)** | CUSTOMER | Khách hoàn tác huỷ | 1 | US-05 |
| POST | `/api/staff/bookings/:id/check-in` (sửa) | STAFF, ADMIN | Thêm `undo`, ghi lịch sử | 1 | US-04 |
| POST | `/api/staff/bookings/:id/check-in/undo` **(mới)** | STAFF, ADMIN | Hoàn tác check-in | 1 | US-04 |
| GET | `/api/admin/bookings/:id` (sửa) | ADMIN | Thêm `statusEvents[]` (trộn với `moves[]` ở web) | 1 | BR-16 |
| GET | `/api/quick-search?q=` **(mới)** | ADMIN, STAFF | Tìm nhanh gộp theo phạm vi vai trò | 2 | US-01, US-02 |

Không đổi: huỷ chuỗi (`/api/admin/recurring-bookings/:id/cancel`, `/api/me/recurring-bookings/:id/cancel`), ngừng khách kèm huỷ – không có hoàn tác, email gửi ngay (BR-12).

### 2.1 Hằng và hàm thuần dùng chung (`bookings/booking.undo.rules.ts`, mới)

- **Chuyển** `UNDO_UI_MS = 15_000`, `UNDO_SERVER_MS = 30_000`, `undoNotAvailable()` từ `booking.move.rules.ts` sang file này; `booking.move.rules.ts` re-export (bước 22 không đổi hành vi). Thêm `UNDO_EMAIL_DELAY_MS = 45_000`; `RESCHEDULE_EMAIL_DELAY_MS` thành bí danh của nó.
- `undoUntilOf(createdAt) = createdAt + UNDO_UI_MS` (ISO trả cho web; web đếm theo `meta.serverTime` – `undoDurationMs` có sẵn).
- `canUndoStatusEvent({ event, latestId, actorId, booking, now, expectedKind })` → `boolean`, đủ mọi điều kiện của BR-13 (2.5 bước 5, 2.7 bước 4). Unit test mọi nhánh, biên `now − createdAt = 30 000` (được) / `30 001` (không).
- `undoConflict` của bước 22 có câu "khung giờ cũ"; thêm `undoCancelConflict()` = 409 `BOOKING_CONFLICT` "Không hoàn tác được: khung giờ này vừa có người đặt".

### 2.2 Bảng mã lỗi (mới / dùng lại cho 3 API hoàn tác)

| HTTP | `error.code` | Khi nào | Thông báo (web map theo code) |
| --- | --- | --- | --- |
| 400 | `BAD_REQUEST` | Zod sai (`id`, `eventId`) | theo trường |
| 401 | `UNAUTHORIZED` / `SESSION_EXPIRED` | chưa đăng nhập; khách hoàn tác khi tài khoản vừa bị ngừng (`lockActiveCustomer`) | chuyển `/login` |
| 403 | `FORBIDDEN` | sai vai trò | "Không có quyền" |
| 403 | `DEMO_ACCOUNT_READONLY` | Quản lý / Nhân viên demo, đơn không thuộc tài khoản seed (như thao tác gốc) | câu có sẵn của thao tác gốc |
| 404 | `NOT_FOUND` | không có đơn; `eventId` không thuộc đơn hoặc sai loại; đơn của khách khác; đơn ở cụm không (còn) được gán | Không tìm thấy đơn |
| 409 | `BOOKING_CONFLICT` | hoàn tác huỷ: khung đã có đơn chưa huỷ khác | Không hoàn tác được: khung giờ này vừa có người đặt |
| 422 | `UNDO_NOT_AVAILABLE` | quá 30 s; không phải người thao tác; không phải sự kiện mới nhất; đơn đã đổi trạng thái; đơn đã bắt đầu (hoàn tác huỷ); Quản lý hoàn tác cho khách đã bị ngừng (TL-4) | Không thể hoàn tác thao tác này nữa |
| 422 | `BOOKING_LIMIT_REACHED` | khách hoàn tác đơn lẻ, đã có 10 đơn sắp tới | Bạn đã có 10 đơn sắp tới, không thể hoàn tác |
| 422 | `RECURRING_LIMIT_REACHED` | khách hoàn tác buổi của chuỗi đang "không hoạt động", đã có 3 chuỗi hoạt động | Bạn đã có 3 lịch định kỳ đang hoạt động, không thể hoàn tác |
| 422 | `RECURRING_VENUE_LIMIT_REACHED` | như trên, đã có chuỗi hoạt động ở cùng cụm (TL-3) | câu riêng của hoàn tác ("không thể hoàn tác …"), như hai mã hạn mức trên |
| 429 | `TOO_MANY_REQUESTS` | vượt limiter của thao tác gốc (BR-17) | câu có sẵn |
| 503 | `SERVER_BUSY` | chờ khoá > 5 s (1205) / deadlock hết 3 lần | Không hoàn tác được, vui lòng thử lại |

Thứ tự phân loại: 400 → 404 → 403 demo → 422 `UNDO_NOT_AVAILABLE` → 409 `BOOKING_CONFLICT` → 422 hạn mức.

### 2.3 Huỷ một đơn – lõi `cancelOne` đổi sang transaction ngắn (`booking.cancel.service.ts`)

Lý do đổi: cần **trạng thái trước khi huỷ** (`PENDING` / `CONFIRMED`) để hoàn tác, và dòng lịch sử phải ghi **cùng** lần đổi trạng thái. Câu UPDATE hiện tại không trả trạng thái cũ.

```
withDeadlockRetry({ label: "booking.cancel" }) → prisma.$transaction(LOCKING_TX_OPTIONS):
  1. SELECT id, user_id, status, start_at FROM bookings WHERE id = ? FOR UPDATE     -- khoá chính, 1 dòng
     không có / (khách) user_id ≠ me → 404; classifyCancelFailure(row, now, noticeMs) nếu !canCancel
  2. UPDATE bookings SET status='CANCELLED', cancelled_at=now, … WHERE id=? AND <cancellable>  -- giữ điều kiện cũ (phòng thủ)
  3. INSERT booking_status_events (kind=CANCEL, from_status=row.status, to_status=CANCELLED,
                                   actor_id, actor_role, reason, created_at=now)
```

- **Khoá:** vẫn chỉ **một khoá X dòng `bookings`**; INSERT có khoá ngoại `booking_id` xin khoá S đúng dòng đã giữ X; `actor_id` INT thường → không chạm `users`. Không đảo thứ tự khoá (ADR-0009 giữ ý chính "huỷ chỉ giữ một dòng đơn").
- Hai yêu cầu huỷ song song xếp hàng ở câu 1; yêu cầu sau thấy `CANCELLED` → 409 như cũ (test có sẵn phải pass).
- `cancelBooking` / `cancelBookingAsAdmin` trả thêm `{ eventId, createdAt }`. Sau commit: `notifyAfter` (2.8) thay `notify`, `publishSlots` như cũ.
- `cancelUpcomingOfCustomerAsAdmin` (ngừng khách) và huỷ chuỗi **không đổi**, không ghi lịch sử ở bước này (TL-2).
- **Response mới** (thêm trường, không phá tương thích):
  - admin: `{ data: { ...AdminBookingDetail, undo: { eventId, undoUntil } }, meta: { serverTime } }`
  - khách: `{ data: { ...MyBookingView, undo: { eventId, undoUntil } }, meta: { serverTime } }`

### 2.4 `POST /api/admin/bookings/:id/cancel/undo` và `POST /api/me/bookings/:id/cancel/undo`

- **Params:** `idParamSchema` / `bookingIdParamSchema` có sẵn. **Body (Zod, `z.object`, bỏ trường lạ):** `{ eventId: positiveIntId }`. Không nhận trạng thái đích: lấy từ dòng lịch sử.
- **Router:** admin trong `adminOnly()` + `cancelLimiter` **trước** validate (chung bộ đếm 30 / 15 phút với huỷ hộ, BR-17). Khách: `requireRole(CUSTOMER)` trước validate, chỉ limiter chung theo IP (như huỷ hiện tại – TL-6).
- **200:** chi tiết đơn như response huỷ, **không** có `undo` (không "làm lại").

### 2.5 Lõi `undoCancel` (`bookings/booking.undo.service.ts`, mới)

`undoCancel({ bookingId, eventId, actor: { kind: "ADMIN" | "CUSTOMER", userId }, now })`

1. *Ngoài tx:* đọc `booking_status_events` theo `id = eventId AND booking_id = :id AND kind = CANCEL` + đơn (`user_id`, `court_id`) → không có → 404. Khách: `user_id ≠ me` → 404. Quản lý: `loadDemoViewer` + `hidesContactOf(viewer, owner)` → 403 (`DEMO_CANCEL_MESSAGE`).
2. *Câu 1 – khoá sân:* `SELECT id FROM courts WHERE id = ? FOR UPDATE` (dùng `lockCourts` của `booking.move.service.ts`, export ra). **Không** kiểm sân / cụm đang hoạt động, giờ mở cửa, bảng giá (giống TL-3 bước 22: trả về đúng trạng thái 30 giây trước). `court_id` của đơn đã huỷ không đổi được (dời đòi `PENDING`/`CONFIRMED`) nên đọc ngoài tx là ổn; vẫn so lại ở bước 5.
3. *Câu 2 – khoá khách* (ADR-0007, ADR-0012): khách → `lockActiveCustomer` (ngừng → 401). Quản lý → cùng câu `SELECT id, is_active FROM users WHERE id = owner FOR UPDATE`; `is_active = false` → 422 `UNDO_NOT_AVAILABLE` (TL-4). Khoá cả với Quản lý để không chạy song song với "ngừng khách kèm huỷ" (people giữ `users` X rồi huỷ đơn) – không khôi phục đơn cho khách vừa bị ngừng.
4. *Câu 3:* `SELECT … FROM bookings WHERE id = ? FOR UPDATE`.
5. *Câu đọc thường đầu tiên (snapshot sau mọi khoá):* dòng lịch sử mới nhất của đơn (`ORDER BY id DESC LIMIT 1`). `canUndoStatusEvent`: `event.actorId = me` **và** `event.actorRole` khớp route (route admin chỉ hoàn tác sự kiện `ADMIN`, route khách chỉ `CUSTOMER`); `now − event.createdAt ≤ 30 s`; `latest.id = eventId`; đơn `CANCELLED`, `cancelled_at = event.createdAt`, `court_id` = sân đã khoá; `start_at > now`. Sai → 422 `UNDO_NOT_AVAILABLE`.
6. `findHoldingInRange(tx, courtId, startAt, endAt)` (đơn này đang `CANCELLED` nên tự không nằm trong kết quả) → còn → 409 `BOOKING_CONFLICT` (`undoCancelConflict`).
7. *Chỉ khách* (BR-13): `recurring_id IS NULL` → đếm đơn một lần sắp tới như bước 8b của `createBooking` → ≥ 10 → `BOOKING_LIMIT_REACHED`. Buổi của chuỗi: nếu chuỗi **còn** buổi giữ chỗ khác có `end_at > now` thì chuỗi đang hoạt động, khôi phục không đổi số chuỗi → bỏ qua; ngược lại chạy 8b, 8c của `assertSeriesLimits` (tách export `assertActiveSeriesLimits`, **không** 8d) → `RECURRING_LIMIT_REACHED` / `RECURRING_VENUE_LIMIT_REACHED`. Quản lý không bị hạn mức của khách.
8. `UPDATE bookings SET status = event.from_status, cancelled_at = NULL, cancelled_by = NULL, cancel_reason = NULL, cancelled_by_id = NULL WHERE id = ? AND status = 'CANCELLED'`. Giá, sân, giờ không đổi. Lý do / người huỷ vẫn còn ở dòng `CANCEL` (BR-16).
9. `INSERT booking_status_events (kind = UNCANCEL, from = CANCELLED, to = event.from_status, actor_*)`.
10. Commit. Sau `withDeadlockRetry`: `publishSlots({ kind: "bookings", bookingIds: [id] })` (BR-15), log `[booking.cancelUndo] result=ok bookingId eventId`. **Không** email: hẹn email huỷ đang chờ sẽ tự bỏ (2.8).

```mermaid
sequenceDiagram
    participant C as Web
    participant A as API
    participant D as MySQL
    C->>A: POST /api/me/bookings/123/cancel/undo {eventId: 77}
    A->>A: requireAuth, requireRole(CUSTOMER), validate
    A->>D: Đọc event 77 (CANCEL, booking 123) + user_id, court_id (ngoài tx)
    alt Không có / không phải đơn của tôi
        A-->>C: 404 NOT_FOUND
    end
    A->>D: BEGIN
    A->>D: SELECT id FROM courts WHERE id = 1 FOR UPDATE
    A->>D: SELECT id, is_active FROM users WHERE id = me FOR UPDATE
    A->>D: SELECT … FROM bookings WHERE id = 123 FOR UPDATE
    A->>D: Sự kiện mới nhất của đơn 123
    alt Không phải tôi / quá 30 s / không mới nhất / đã bắt đầu
        A->>D: ROLLBACK
        A-->>C: 422 UNDO_NOT_AVAILABLE
    end
    A->>D: Tìm đơn chưa huỷ trùng giờ trên sân 1
    alt Có đơn trùng
        A->>D: ROLLBACK
        A-->>C: 409 BOOKING_CONFLICT
    end
    A->>D: Đếm đơn sắp tới / chuỗi đang hoạt động
    alt Vượt hạn mức
        A->>D: ROLLBACK
        A-->>C: 422 BOOKING_LIMIT_REACHED / RECURRING_LIMIT_REACHED
    end
    A->>D: UPDATE bookings (status cũ, xoá cột huỷ); INSERT event UNCANCEL; COMMIT
    A->>A: publishSlots(bookings [123])
    A-->>C: 200 {data: đơn}
    Note over A,D: 45 s sau: hẹn email huỷ thấy đơn không còn CANCELLED → bỏ
```

**Thứ tự khoá toàn hệ thống** (không đổi): `courts (X) → venues / sports (S) → users (X) → bookings (X, khoá chính)`. Hoàn tác huỷ không cần `venues` / `sports`.

| Đường song song | Vì sao không deadlock / không đặt trùng |
| --- | --- |
| Hoàn tác huỷ + đặt sân cùng khung (**test bắt buộc**, `Promise.all`) | cả hai bắt đầu bằng `courts` X cùng sân → xếp hàng; bên sau kiểm trùng thấy đơn bên trước → đúng 1 thành công |
| Hoàn tác huỷ + đặt chuỗi / dời đơn vào khung | chuỗi, dời cũng bắt đầu bằng `courts` |
| Hoàn tác của khách + khách đặt đơn thứ 10 ở sân khác | cả hai khoá `users` X của khách trước khi đếm (ADR-0007) |
| Hoàn tác + ngừng khách (ADR-0012) | people: `users` X → `bookings` X; hoàn tác: `courts` → `users` X → `bookings` X; cùng chiều |
| Hoàn tác + huỷ / check-in cùng đơn | huỷ / check-in chỉ khoá dòng `bookings`, không xin `courts` / `users` |

### 2.6 Check-in – lõi `checkInBooking` đổi sang transaction ngắn (`booking.checkin.service.ts`)

- Bước 1 (đọc phạm vi cụm, đọc thường, **ngoài tx**) giữ nguyên.
- Bước 2 thành tx: `SELECT … FROM bookings WHERE id = ? FOR UPDATE` → `UPDATE … WHERE id=? AND court_id=? AND status='CONFIRMED' AND <cửa sổ>` (điều kiện cũ) → 0 dòng: phân loại bằng `classifyCheckInFailure` trên dòng đã khoá → 1 dòng: `INSERT booking_status_events (kind = CHECK_IN, from = CONFIRMED, to = CHECKED_IN)`. Vẫn **chỉ khoá dòng `bookings`**; không JOIN `courts` / `staff_venues` (giữ TL-2 của staff-schedule).
- Response check-in: `{ data: { ...StaffBookingItem, undo: { eventId, undoUntil } }, meta: { serverTime } }`. Quét QR ở `/staff/scan` dùng cùng API nên tự có.
- Không email, không `publishSlots` (BR-14, BR-15).

### 2.7 `POST /api/staff/bookings/:id/check-in/undo` – lõi `undoCheckIn`

- **Body:** `{ eventId: positiveIntId }`. Router: sau `requireRole(STAFF, ADMIN)`, `checkInLimiter` (60 / phút / tài khoản, chung bộ đếm) **trước** validate.
1. *Ngoài tx:* sự kiện `kind = CHECK_IN` của đơn → 404. Phạm vi: `findFirst({ ...bookingScopeWhere(actor), id })` (đọc `staff_venues` mỗi request – cụm vừa bị gỡ → 404, AC-04.4). Demo: `assertDemoMayCheckIn` có sẵn (403).
2. tx: `bookings FOR UPDATE` → sự kiện mới nhất → `canUndoStatusEvent`: người làm = me, ≤ 30 s, mới nhất, đơn `CHECKED_IN`, `checked_in_by_id = me`, `checked_in_at = event.createdAt`. **Không** đòi còn trong cửa sổ check-in (BR-13). Sai → 422.
3. `UPDATE bookings SET status='CONFIRMED', checked_in_at=NULL, checked_in_by_id=NULL WHERE id=? AND status='CHECKED_IN'`; `INSERT (kind = UNDO_CHECK_IN)`. Không kiểm trùng (đơn vẫn giữ chỗ suốt), không khoá `courts`.
- **200:** `{ data: StaffBookingItem, meta }`. Log `[booking.checkInUndo] result=… bookingId eventId`.

### 2.8 Email huỷ gửi trễ (BR-14, Q5) – dùng lại bước 22

- `events.ts`: `BOOKING_CANCELLED_BY_CUSTOMER` và `BOOKING_CANCELLED_BY_ADMIN` thêm trường **tuỳ chọn** `statusEventId?: number` (thiếu = đường cũ, gửi như hiện tại – an toàn khi rollout).
- `cancelBooking` / `cancelBookingAsAdmin`: `notifyAfter(event, UNDO_EMAIL_DELAY_MS, { owner: actorId, onFull: "sendNow" })`. Khoá hẹn `<kind>:booking:<id>` có sẵn: huỷ → hoàn tác → huỷ lại thì hẹn sau thay hẹn trước.
- **`notifyAfter` thêm tuỳ chọn `onFull: "sendNow"`** (TL-5): hàng đợi đầy (`queue_full` / `owner_limit`) → `notify(event)` ngay và log `warn` – khách luôn được báo huỷ; email đổi lịch của bước 22 giữ hành vi cũ (bỏ thư).
- Loader của hai sự kiện (khi có `statusEventId`):
  1. đọc đơn + dòng lịch sử mới nhất; đơn không còn `CANCELLED` → `skipped reason=undone` (**SkipReason mới**);
  2. dòng mới nhất ≠ `statusEventId` → `skipped reason=superseded`;
  _(Sửa 2026-12-09 theo code: kiểm `undone` trước `superseded`; theo thứ tự cũ, sau hoàn tác dòng mới nhất là `UNCANCEL` nên `undone` không bao giờ xảy ra. Quyết định gửi / bỏ không đổi, chỉ khác nhãn log.)_
  3. giành quyền: `UPDATE booking_status_events SET notified_at = NOW(3) WHERE id = ? AND notified_at IS NULL` → 0 dòng → `superseded` (không gửi trùng khi nhiều tiến trình);
  4. gửi thư **như hiện có** (không đổi template).
- Huỷ chuỗi, ngừng khách: vẫn `notify` ngay. Khởi động lại API trong 45 s → mất thư (chấp nhận như ADR-0014 / 0021).

### 2.9 `GET /api/admin/bookings/:id` (sửa)

Thêm `statusEvents: [{ id, kind, at, actor: { name, role } | null, fromStatus, toStatus, reason }]` (1 câu `WHERE booking_id = ? ORDER BY id`, tên qua `loadUserNames` có sẵn – gộp vào `personIdsOf`). Web trộn với `moves[]` theo thời gian trong `history.ts`. Lý do huỷ chỉ trả cho Quản lý (đã có quyền xem). Không thêm vào `/api/me/bookings`.

### 2.10 `GET /api/quick-search` (PR-2)

- **Router** `modules/quick-search/quickSearch.{routes,controller,service,schema,rateLimit}.ts`, mount `/api/quick-search`: `noStore → requireAuth → requireRole(ADMIN, STAFF) → quickSearchLimiter → validate(query)`. Khách → 403, chưa đăng nhập → 401 (BR-01).
- **Rate limit:** 60 / phút / tài khoản (khoá `quick-search:user:<id>`), đếm **sau** kiểm vai trò, `NODE_ENV=test` → 1000; nhận limiter làm tham số để test 429. Request có phiên hợp lệ (JWT đúng chữ ký) tới `/api/quick-search` **không** đếm vào mức chung 300 / 15 phút / IP mà vào trần IP riêng 1500 / 15 phút (`withQuickSearchIpLimit` gắn ở `app.ts`, nới theo `relaxedLimit`, test 100 000; review bảo mật TB-2): Nhân viên / Quản lý chung Wi-Fi không chặn nhau và không kéo 429 sang API dùng mức chung. Không cookie / token sai → mức chung như cũ.
- **Query (Zod):** `q`: `collapseText` (NFC, trim, gộp khoảng trắng) rồi 1..100 ký tự; refine: độ dài 1 thì phải là chữ số (hoặc `#` + số). Mảng → 400.
- **Phân tích** (`quickSearch.parse.ts`, hàm thuần): `code` = số đơn khi chuỗi khớp `^#?\d{1,10}$` (chấp nhận `#000123`, ≤ INT) ; `phoneDigits` = `customerSearch` có sẵn của admin-bookings; `text` = `escapeLike(q)`; `fold` = bỏ dấu + `đ→d` + chữ thường (lọc cụm trong bộ nhớ).

**Phạm vi và truy vấn** (mỗi nhóm `take: 6` = 5 + 1 để biết `hasMore`; chạy `Promise.all`; Prisma `select` có quan hệ = 1 câu / nhóm + câu nạp quan hệ theo lô, **không N+1**):

| Nhóm | ADMIN | STAFF |
| --- | --- | --- |
| Đơn | chỉ khi có `code`: `bookings.id = code` (khoá chính), mọi trạng thái | `start_at` trong ngày VN hôm nay (index `start_at`), `status ≠ CANCELLED`, `court.venueId IN (cụm được gán)`, và (`id = code` **hoặc** họ tên khách LIKE **hoặc** SĐT khách LIKE `phoneDigits`); **không** email; `ORDER BY start_at, id`; khi `q` là mã đơn: `ORDER BY (id = code) DESC, start_at, id` để đơn khớp đúng mã không bị cắt bởi `take` (TB-1) |
| Khách hàng | `role = CUSTOMER`: họ tên / email / SĐT LIKE, điều kiện demo y hệt `people.customer.service` (C-1); `ORDER BY name, id` | – (không trả, BR-02) |
| Nhân viên (Q4) | `role = STAFF`, cùng điều kiện | – |
| Cụm sân | đọc mọi cụm `{id, slug, name, isActive}` (≤ 500, đã có index `is_active, name`), lọc `fold` **trong bộ nhớ** (TL-8), kể cả cụm ngừng (có cờ) | chỉ cụm trong `staff_venues` (1 câu), lọc trong bộ nhớ; cụm không được gán không bao giờ xuất hiện |

- `LIKE` raw khai báo `ESCAPE '\\'` (T-3). Số cụm đọc được bằng `VENUE_SCAN_LIMIT` (500) thì `logger.warn` (T-7). Giờ đơn không đọc được → log warn và trả mốc 0 thay vì ném lỗi (T-6).
- Nhân viên: danh sách cụm được gán đọc **mỗi request** (ADR-0011); kết quả ngoài phạm vi không trả dù client gửi gì (chỉ có `q`).
- Số câu cố định: ADMIN ≤ 4 (+1 `loadDemoViewer` khi bật demo), STAFF 2. Test đếm câu SQL không phụ thuộc số kết quả.
- **Index:** không thêm. `LIKE '%…%'` trên `users` là quét theo `role` (bảng nhỏ ở bản 1); mục tiêu < 300 ms với seed + 5 000 khách giả (test hiệu năng BE-14). Vượt thì bản sau thêm cột SĐT chuẩn hoá / FULLTEXT ngram – ghi ở rủi ro.
- **Che PII (BR-10):** `loadDemoViewer`; khách / nhân viên không phải seed: `maskPhone`, `maskEmail` **ở máy chủ**, item có `masked: true`. Email chỉ trả khi khớp **theo email** (`matchedBy: "email"`) – còn lại `email: null`.
- **200:**

```json
{ "data": {
    "bookings": { "items": [ { "id": 123, "status": "CONFIRMED", "startAt": "…Z", "endAt": "…Z",
                               "courtName": "Sân 1", "venue": { "id": 2, "slug": "sao-mai", "name": "CLB Pickleball Sao Mai" },
                               "customerName": "Nguyễn Văn An", "matchedBy": "code" } ], "hasMore": false },
    "customers": { "items": [ { "id": 45, "name": "Nguyễn Văn An", "phone": "0901234567", "email": null, "isActive": true, "masked": false } ], "hasMore": false },
    "staff": { "items": [], "hasMore": false },
    "venues": { "items": [ { "id": 2, "slug": "sao-mai", "name": "CLB Pickleball Sao Mai", "isActive": true } ], "hasMore": false }
  },
  "meta": { "serverTime": "…Z" } }
```

Nhân viên nhận `customers`, `staff` = `null` (không phải mảng rỗng – web ẩn nhóm). Đơn của Nhân viên có thêm `customerPhone` (đã che nếu demo) vì lịch nhân viên vốn hiện SĐT.

- **Mã lỗi:** 400 `BAD_REQUEST` ("Từ khoá tìm kiếm không hợp lệ"), 401, 403 `FORBIDDEN`, 429 `TOO_MANY_REQUESTS` ("Bạn tìm quá nhanh, vui lòng thử lại sau ít phút").
- **Log:** `[quick-search] role=STAFF len=5 kinds=code,text groups=b1,c0,s0,v1 ms=42`. **Không** log chuỗi tìm (có thể là SĐT / email), không log kết quả.

### 2.11 Rate limit, demo, log – tổng hợp

| Thao tác | Limiter | Demo | Log |
| --- | --- | --- | --- |
| Hoàn tác huỷ hộ | `cancelLimiter` chung với huỷ (30 / 15 phút / tài khoản) | chỉ đơn seed (403) | `[booking.cancelUndo]` mã đơn + mã sự kiện + kết quả |
| Hoàn tác khách huỷ | `customerCancelLimiter` chung với khách huỷ (20 / 15 phút / tài khoản; thêm sau review bảo mật M-1) | khách demo: như huỷ hiện tại (không chặn) | như trên |
| Hoàn tác check-in | `checkInLimiter` chung (60 / phút) + `staffLimiter` | `assertDemoMayCheckIn` | `[booking.checkInUndo]` |
| Tìm nhanh | 60 / phút / tài khoản + trần IP riêng 1500 / 15 phút (không đếm vào mức chung) | che PII ở máy chủ | không chứa `q` |

Không log tên, SĐT, email, lý do huỷ, body.

## 3. Database

**Chọn bảng mới `booking_status_events`** (so sánh ở ADR-0022):

| Tiêu chí | Bảng mới `booking_status_events` (chọn) | Mở rộng `booking_moves` (thêm `kind` CANCEL / CHECK_IN …) |
| --- | --- | --- |
| Cột | đúng thứ cần: trạng thái trước / sau, lý do, vai trò | 8 cột sân / giờ / giá đang `NOT NULL` phải thành NULL hoặc chép giá trị thừa; thêm `from_status`, `to_status`, `reason` |
| Code bước 22 | không đụng | `rescheduleGroup`, `originOf`, `toSpotOf`, "dòng mới nhất" của hoàn tác dời và email đổi lịch đều phải lọc `kind` → rủi ro hồi quy ở feature vừa merge |
| "Thay đổi gần nhất" giữa hai loại | không cần: máy trạng thái loại trừ nhau (dời đòi `PENDING`/`CONFIRMED`; hoàn tác huỷ đòi `CANCELLED`; hoàn tác check-in đòi `CHECKED_IN`) | có sẵn một `MAX(id)` chung – lợi thế duy nhất |
| Tên / ý nghĩa | rõ | "moves" chứa huỷ, check-in: khó hiểu khi đọc code |

- **Enum mới** `BookingStatusEventKind { CANCEL, UNCANCEL, CHECK_IN, UNDO_CHECK_IN }`. `actor_role` dùng lại enum `Role`; `from_status`, `to_status` dùng lại `BookingStatus`.
- **Khoá ngoại duy nhất** `booking_id → bookings`, `ON DELETE RESTRICT` (ứng dụng không bao giờ xoá đơn). `actor_id` là **INT thường, không `@relation`** (ADR-0009, 0012, 0021): INSERT có khoá ngoại tới `users` sẽ xin khoá S `users` khi đang giữ X `bookings` → đảo thứ tự khoá.
- `created_at`, `notified_at`: `DATETIME(3)` (so 30 giây tới mili giây; `cancelled_at` / `checked_in_at` của đơn ghi **cùng giá trị** `now`).
- Index: `@@index([bookingId, id])` (khoá ngoại + "dòng mới nhất" + lịch sử). Không thêm index nào khác, không sửa cột bảng cũ.
- `api/prisma/seedCleanup.ts`: xoá `booking_status_events` trước `bookings` (như `booking_moves`).
- Tên migration: **`booking_status_events`**. Seed: không bắt buộc.

```prisma
// ux-power (ADR-0022): lịch sử huỷ / hoàn tác huỷ / check-in / hoàn tác check-in của MỘT đơn, đồng thời
// là nơi lưu trạng thái hoàn tác (không giữ gì trong bộ nhớ) và nguồn quyết định email huỷ gửi trễ.
// actor_id INT thường, KHÔNG @relation (ADR-0009, 0012). booking_id RESTRICT: không xoá đơn.
enum BookingStatusEventKind {
  CANCEL
  UNCANCEL
  CHECK_IN
  UNDO_CHECK_IN
}

model BookingStatusEvent {
  id         Int                    @id @default(autoincrement())
  booking    Booking                @relation(fields: [bookingId], references: [id])
  bookingId  Int                    @map("booking_id")
  kind       BookingStatusEventKind
  actorId    Int                    @map("actor_id")
  actorRole  Role                   @map("actor_role")
  fromStatus BookingStatus          @map("from_status")
  toStatus   BookingStatus          @map("to_status")
  reason     String?                @db.VarChar(300) // lý do huỷ hộ (đã chuẩn hoá); NULL khi khách huỷ / check-in
  createdAt  DateTime               @default(now()) @map("created_at") @db.DateTime(3)
  notifiedAt DateTime?              @map("notified_at") @db.DateTime(3) // email huỷ đã xử lý (2.8)

  @@index([bookingId, id])
  @@map("booking_status_events")
}
// Booking thêm: statusEvents BookingStatusEvent[]
```

```mermaid
erDiagram
    users ||--o{ bookings : "đặt (user_id)"
    courts ||--o{ bookings : "được đặt (court_id)"
    recurring_bookings |o--o{ bookings : "buổi (recurring_id)"
    bookings ||--o{ booking_status_events : "lịch sử trạng thái (booking_id)"
    bookings ||--o{ booking_moves : "lịch sử dời (booking_id)"
    bookings {
        int id PK
        int user_id FK
        int court_id FK
        int recurring_id FK
        datetime start_at
        datetime end_at
        decimal total_price
        enum status
        datetime cancelled_at
        enum cancelled_by
        varchar cancel_reason
        int cancelled_by_id "không khoá ngoại"
        datetime checked_in_at
        int checked_in_by_id "không khoá ngoại"
    }
    booking_status_events {
        int id PK
        int booking_id FK
        enum kind "CANCEL | UNCANCEL | CHECK_IN | UNDO_CHECK_IN"
        int actor_id "users.id, không khoá ngoại"
        enum actor_role "CUSTOMER | STAFF | ADMIN"
        enum from_status
        enum to_status
        varchar reason "NULL được"
        datetime created_at "DATETIME(3)"
        datetime notified_at "DATETIME(3), NULL được"
    }
    booking_moves {
        int id PK
        int booking_id FK
        enum kind
        int actor_id
        datetime created_at
    }
    users {
        int id PK
        enum role
        boolean is_active
    }
    courts {
        int id PK
        int venue_id FK
        int sport_id FK
    }
```

PR-2 và PR-3 không đổi database.

## 4. Frontend

| Màn hình / phần | Đường dẫn | Server / Client | API dùng | PR | Ghi chú |
| --- | --- | --- | --- | --- | --- |
| Đơn đặt sân + bảng chi tiết (sửa) | `/admin/bookings` | Client | cancel, cancel/undo, `GET :id` | 1 | Lạc quan, toast hoàn tác, lịch sử trạng thái |
| Lịch tổng (sửa) | `/admin/calendar` | Client | như trên + calendar | 1 | Khối đơn ẩn ngay khi huỷ |
| Lịch sân hôm nay (sửa) | `/staff` | Client | check-in, check-in/undo, schedule | 1 | "Đã nhận sân x/y" theo lớp phủ |
| Quét QR (sửa) | `/staff/scan` | Client | verify, check-in, check-in/undo | 1 | Toast có hoàn tác ở màn kết quả |
| Đơn của tôi (sửa) | `/account/bookings` | Client | me cancel, cancel/undo | 1 | Thẻ rời tab "Sắp tới" ngay |
| Khung "Tìm nhanh" (mới) | mọi trang `/admin/*`, `/staff/*`, `/account/*` (ADMIN, STAFF) | Client, tải lười | `GET /api/quick-search` | 2 | 4 trạng thái, a11y combobox |
| Chuyển trang mượt | `/admin/*`, `/staff/*`, `/account/*` | Client wrapper | – | 3 | Không chạm `/`, `/venues*` |

Không trang nào cần SEO mới (đều `noindex`). **Không màn hình nào thuộc 5 màn hình chính cần Figma.**

### 4.1 Cập nhật lạc quan + hoàn tác (PR-1)

**Cách làm: lớp phủ theo mutation, không sửa cache** (TanStack Query v5 "optimistic via UI"):

- Mỗi thao tác có `mutationKey` cố định: `["booking-status", "cancel"]`, `["booking-status", "cancel-undo"]`, `["booking-status", "check-in"]`, `["booking-status", "check-in-undo"]`; `variables` = `{ bookingId, eventId? }`.
- Hook dùng chung `features/booking-status/use-pending-status.ts`: `useMutationState({ filters: { mutationKey: ["booking-status"], status: "pending" }, select: m => m.state.variables + loại })` → `Map<bookingId, trạng thái hiển thị>`. Hàm thuần `applyPendingStatus(items, pending)` (có unit test) dùng ở danh sách, chi tiết, lịch tuần (lọc bỏ khối `CANCELLED`), lưới `/staff` và tóm tắt "Đã nhận sân x/y", tab + tổng số "Đơn của tôi".
- Lợi ích: (a) **lỗi bất kỳ → tự về trạng thái cũ** vì lớp phủ biến mất khi mutation hết `pending`, không cần snapshot / rollback (BR-11); (b) **làm mới 60 giây của `/staff` không ghi đè** trạng thái đang chờ vì lớp phủ áp **trên** dữ liệu mới (AC-04.5); (c) mọi chỗ đang hiện đơn đổi cùng lúc.
- Trình tự: bấm (sau hộp xác nhận / lý do như cũ, Q10) → `mutate` → nút khoá → thành công: `showUndoToast({ message, undoUntil: data.undo.undoUntil, serverTime: meta.serverTime, onUndo })` + `invalidateQueries` khoá liên quan (dùng lại `refreshAdminBookings`, `refreshStaffSchedule`, `refreshMyBookings`; khách thêm khoá lưới giờ cụm như huỷ hiện tại) → lỗi: toast theo `error.code` (map có sẵn của từng feature + mã mới ở 2.2), 409 / 422 thì invalidate.
- `onUndo` gọi mutation hoàn tác (cũng có lớp phủ): thành công → toast "Đã hoàn tác huỷ đơn #000123" / "Đã hoàn tác check-in đơn #000123"; lỗi → toast lỗi, invalidate (đơn giữ trạng thái sau thao tác).
- `showUndoToast` **dùng nguyên** của bước 22. Kiểm `LazyToaster` có `visibleToasts={3}` (BR-12); Toaster ở layout gốc nên toast giữ khi chuyển trang.
- Mã hiển thị dùng `formatBookingCode` (`#000123`) như bước 22 (4.5).
- Lịch sử: `features/admin-bookings/history.ts` thêm các dòng "Huỷ lúc 10:05 09/12/2026 bởi Quản lý … – Lý do: …", "Hoàn tác huỷ lúc …", "Nhận sân lúc … bởi …", "Hoàn tác check-in lúc …", trộn theo thời gian với dòng dời. Ngày / giờ qua `lib/format.ts`.
- Hiệu ứng đổi trạng thái của thẻ / khối dùng `motion-safe:` (BR-18).

**Bổ sung sau review PR-1 (2026-12-09):**
- Thành công → ghi kết quả máy chủ vào cache **đồng bộ** trong `onSuccess` rồi mới hết `pending` (không nháy), sau đó tải lại nền. Lỗi thì không đụng cache.
- "Đơn của tôi": hoàn tác huỷ mang `snapshot` thẻ trong biến mutation → thẻ và tổng quay lại tab "Sắp tới" ngay.
- Sheet chi tiết (admin, staff) đang mở: hiện thêm nút "Hoàn tác" trong Sheet (`components/feedback/inline-undo.tsx`, vùng `aria-live`), dùng chung hạn với toast, để bàn phím và trình đọc màn hình dùng được (Radix modal ẩn Toaster). Chỉ toast hoàn tác (`.undo-toast`) bấm được khi Sheet mở.
- Danh sách admin đang lọc trạng thái: đơn đổi sang trạng thái khác bộ lọc bị ẩn ngay, tổng trừ theo.
- **Hạn chế đã biết:** hoàn tác huỷ trên lịch tuần `/admin/calendar` và chèn lại vào tab khác "Đã huỷ" ở `/admin/bookings` chỉ hiện sau khi tải lại (API không trả dữ liệu đơn đã huỷ cho các màn này).

### 4.2 Khung "Tìm nhanh" (PR-2) – `web/src/features/quick-search/`

**Thư viện:** thêm **`cmdk`** qua shadcn `components/ui/command.tsx` (TL-7). Lý do: có sẵn combobox đúng mẫu ARIA (`role="combobox"`, `aria-activedescendant`, `listbox`, nhóm có nhãn, `option`), mũi tên vòng (`loop`), `Home` / `End`; dùng `Dialog` của Radix mà dự án đã có. Kích thước ước lượng **~4–5 kB gzip** cho phần riêng của cmdk (các gói `@radix-ui/*` dùng chung với `radix-ui` có sẵn nếu cùng phiên bản – kiểm bằng `npm ls @radix-ui/react-dialog`, khác phiên bản thì ghim cho trùng); nằm trong **chunk tải lười**, 0 byte ở lần tải trang đầu. Đo bằng `npm run size` trong FE-8. Dùng `shouldFilter={false}`: lọc do mình làm (bỏ dấu, kết quả máy chủ).

**Cấu trúc:**

- `quick-search-root.tsx` (client, nhỏ): mount trong layout `/admin`, `/staff`, `/account` **bên trong `AreaGate`**, chỉ render khi vai trò là ADMIN / STAFF (Q1). Gắn phím tắt, render nút kính lúp `aria-label="Tìm nhanh"` (≥ 44px, ghi chú "Ctrl K" / "⌘ K" ở ≥ 1024px) qua **portal vào một ô trống `#header-actions` trong `SiteHeader`** (TL-11): ô này rỗng ở trang công khai nên trang công khai không thêm JS (BR-19). Khung dùng `React.lazy(() => import("./quick-search-dialog"))`, tải khi bấm phím / nút lần đầu; prefetch khi hover / focus nút.
- **Phím tắt** (`use-hotkey.ts`): `keydown` trên `window`, pha capture; `(ctrlKey || metaKey) && key.toLowerCase() === "k" && !altKey && !shiftKey` → `preventDefault`, bật / tắt. Bỏ qua khi đang có hộp thoại modal khác (`[role=dialog][aria-modal=true]` không phải khung này) hoặc bước guided-tours đang mở (BR-08). Nhận cả khi focus trong ô nhập.
- `catalog.ts`: Trang + Hành động (BR-04), mỗi mục `{ id, label, keywords, href, roles }`, chỉ điều hướng. Lọc trong trình duyệt bằng `foldVi` (bỏ dấu, `đ→d`; dùng lại hàm của `features/staff-schedule/customer-search.ts` nếu đã có, nếu không tách ra `lib/text.ts`).
- `recent.ts`: `localStorage["sfm:quick-search:recent:<userId>"]`, 5 mục `{ type, id, label, href }`, **không** tên / SĐT / email khách (đơn lưu "Đơn #000123"). Xoá khi đăng xuất (gắn vào luồng logout có sẵn). `localStorage` lỗi → bỏ qua im lặng.
- `api.ts`: `useQuickSearch(q)` – `queryKey ["quick-search", q]`, `enabled` khi `q` đã chuẩn hoá dài 2–100 hoặc là mã đơn; debounce 250 ms; `signal` của TanStack huỷ yêu cầu cũ; `placeholderData: keepPreviousData`; `staleTime: 30_000`; `retry: false` với 4xx.
- `quick-search-dialog.tsx`: `CommandDialog`; ≥ 640px hộp giữa màn, < 640px toàn màn hình. Thứ tự nhóm: Gần đây (khi ô trống) → Đơn → Khách hàng → Nhân viên → Cụm sân → Trang → Hành động; khớp mã đơn chính xác luôn đầu. Mỗi nhóm ≤ 5 dòng + "Xem tất cả kết quả" khi `hasMore` (mở `/admin/bookings?q=` / `/admin/customers?q=` / `/admin/staff?q=` / `/admin/venues?q=` có sẵn).
- **Đích Enter** (kiểm tham số có sẵn; thiếu thì thêm ở FE-11): đơn (Quản lý) → `/admin/bookings?bookingId=123`; đơn (Nhân viên) → `/staff?venue=<slug>&bookingId=123` (cuộn tới + mở chi tiết); khách → `/admin/customers?customerId=45`; cụm → `/admin/venues/[id]` (Quản lý) / `/staff?venue=<slug>`. `Ctrl+Enter` / `Cmd+Enter` → `window.open(href, "_blank", "noopener")`.
- **4 trạng thái:** đang tìm → 3 dòng `Skeleton` + vùng `aria-live` "Đang tìm…"; lỗi (mạng / 5xx) → "Không tải được kết quả" + nút "Thử lại" (`refetch`), nhóm Trang / Hành động vẫn hiện; 429 → "Bạn tìm quá nhanh, vui lòng thử lại sau ít phút"; rỗng → "Không tìm thấy kết quả cho “xyz”" + gợi ý; có dữ liệu → vùng `aria-live="polite"` đọc "5 kết quả".
- Hiển thị: ngày `Thứ Bảy 12/12/2026`, giờ `18:00 – 19:30`, SĐT qua `formatPhone`, trạng thái qua map của my-account BR-04; item `masked` hiện chuỗi máy chủ trả + "Đã ẩn trên bản demo".
- A11y: `DialogTitle` ẩn "Tìm nhanh", input có `label` ẩn, `Esc` đóng và trả focus (Radix), tương phản ≥ 4.5:1. Kiểm bằng Storybook addon-a11y + test RTL.

### 4.3 Nhân viên / khách: không đổi khác

Khách hàng không có `QuickSearchRoot` → `Ctrl+K` không bị chặn (AC-02.4).

### 4.4 View Transitions (PR-3)

- **API:** `import { ViewTransition } from "react"` (React 19.3 trong Next 16.4: có sẵn, **không** bật cờ `experimental.viewTransition`, **không** cài `react@canary`). Không gọi `document.startViewTransition` tay: Next điều hướng trong `startTransition` nên React tự gọi; trình duyệt không hỗ trợ → React bỏ qua, không lỗi, không cảnh báo (AC-06.3).
- `components/layout/route-transition.tsx` (client): `<ViewTransition key={sectionKey(pathname)} enter="vt-page" exit="vt-page" default="none">{children}</ViewTransition>`. Đặt ở **vùng nội dung**: trong `AdminShell` (thay `<div className="flex min-w-0 flex-1 flex-col">{children}</div>`), trong layout `/staff` và `/account`. Header, menu nằm ngoài nên đứng yên.
  - `sectionKey`: 2 đoạn đầu (`/admin/bookings`, `/staff/inbox`) – đổi `?bookingId=` hay trang con trong cùng mục (vd. hộp thư) **không** remount, không mất trạng thái layout con (luồng SSE của `/staff/inbox`) (TL-10).
  - `default="none"`: làm mới dữ liệu, Suspense, `router.replace` tham số không tạo hiệu ứng.
- CSS (`globals.css`): `::view-transition-old(.vt-page)` mờ ra 120 ms, `::view-transition-new(.vt-page)` mờ vào 200 ms (tổng ≤ 250 ms); `::view-transition-old(root), ::view-transition-new(root) { animation: none }` để phần còn lại không nháy; khối `@media (prefers-reduced-motion: reduce)` đặt `animation-duration: 0s` cho mọi pseudo-element (AC-06.2).
- `page-enter` (150 ms, đợt 4) hiện có trên trang riêng tư: bọc trong `@supports not (view-transition-name: none)` để chỉ còn là **dự phòng** cho trình duyệt không hỗ trợ, tránh hai hiệu ứng chồng nhau. Cập nhật `app/motion.test.ts`.
- **Focus sau chuyển trang** (AC-06.4): `RouteTransition` khi `sectionKey` đổi (không phải lần tải đầu) focus `main h1` (đặt `tabIndex={-1}` tạm) trong `useEffect` sau commit; Back / Forward vẫn là điều hướng thường (không type → hiệu ứng mờ chung, đúng ý vì là điều hướng ngang hàng, không trượt theo hướng). Skeleton `loading.tsx` vẫn hiện như cũ (VT chỉ chụp ảnh, không chặn render).
  - Sau review: `tabindex` chỉ được thêm (và gỡ khi blur) nếu h1 chưa có sẵn (h1 của `PageHeader` tự quản lý nên `focus()` ở các trang con vẫn dùng được). Theo dõi tới 3 giây: h1 chờ hiện muộn, h1 của skeleton bị thay thì focus h1 thật nếu focus rơi về `body`. Không focus nếu đang gõ vào ô chữ / textarea / select / contenteditable (không tính phần tử trong khung đang đóng `[role=dialog][data-state=closed]`), hoặc nếu người dùng đã tự focus vào nội dung trang mới.
  - Khung Tìm nhanh: `restoreFocus` không giành lại focus nếu focus đã ra ngoài khung (h1 trang mới). Ngăn kéo menu mobile của `AdminShell` không trả focus về nút "Mở menu" khi đóng vì điều hướng (`onCloseAutoFocus`). `/staff` và `/account` không có ngăn kéo menu trong layout nên không cần.
  - **Giới hạn đã chấp nhận (L3):** trang con trong cùng mục (`/admin/venues` → `/admin/venues/3`) có cùng `sectionKey` nên **không có hiệu ứng** chuyển trang.
  - **Giới hạn đã chấp nhận (L5): Back / Forward không có hiệu ứng do framework.** Next xử lý `popstate` đồng bộ (để khôi phục vị trí cuộn); React render popstate cùng SyncLane nên lô render không đủ điều kiện View Transition và không gọi `startViewTransition` (`react-dom-client`: `shouldAttemptEagerTransition` → `flushSyncWorkAcrossRoots_impl` thêm bit SyncLane, còn `commitRoot` chỉ cho VT khi `(lanes & transitionLanes) === lanes`). Trang vẫn đổi đúng URL, đúng nội dung, focus ở `h1`. Chỉ nút menu / Ctrl+K mới có hiệu ứng.
  - **Khi nâng Next / React:** chạy lại `e2e/view-transitions.spec.ts` (TC-195..198), vì `ViewTransition` là API còn mới và cách Next gọi `startViewTransition` có thể đổi (L4).
- **Không chạm trang công khai** (BR-19, AC-06.5): `RouteTransition` chỉ import trong 3 layout riêng; test tĩnh: `app/page.tsx`, `app/venues/**` không import `route-transition` / `quick-search`; build so sánh kích thước chunk `/` và `/venues/[slug]` trước / sau (`npm run size`); Lighthouse đo lại 2 trang công khai ghi vào `docs/lighthouse.md`.

## 5. Rủi ro và cách xử lý

| Rủi ro | Cách xử lý |
| --- | --- |
| Đặt trùng khi hoàn tác huỷ song song với đặt sân / đặt chuỗi / dời | Hoàn tác bắt đầu bằng `courts FOR UPDATE` như đặt sân, kiểm trùng sau mọi khoá. **Test bắt buộc** `Promise.all` hoàn tác vs `POST /api/bookings` cùng khung → đúng 1 thành công; thêm hoàn tác vs đặt chuỗi, vs dời |
| Deadlock / đảo thứ tự khoá | Thứ tự `courts → users → bookings` (bảng 2.5); huỷ / check-in chỉ khoá dòng `bookings`; `actor_id` không khoá ngoại (test `information_schema`). Test song song × 20 lần kỳ vọng `getDeadlockRetryCount() === 0` |
| Đổi huỷ / check-in từ autocommit sang transaction làm hỏng hành vi cũ | Giữ nguyên điều kiện UPDATE và `classify*Failure`; toàn bộ test huỷ / check-in / concurrency hiện có phải pass không sửa kỳ vọng; transaction chỉ khoá 1 dòng nên thông lượng không đổi đáng kể |
| Vượt hạn mức 10 đơn / 3 chuỗi qua đường hoàn tác | Khoá `users` X trước khi đếm (ADR-0007); test khách đặt đơn thứ 10 song song với hoàn tác |
| Khôi phục đơn cho khách vừa bị ngừng | Hoàn tác khoá `users` và kiểm `is_active` (TL-4); test song song với ngừng khách |
| Hoàn tác khi chạy nhiều tiến trình | Không trạng thái trong bộ nhớ; mọi điều kiện đọc `booking_status_events` dưới khoá (ADR-0022) |
| Email "Đã huỷ" cho đơn đã hoàn tác / gửi trùng | Loader đọc DB: `superseded` / `undone`; giành quyền bằng `notified_at` một câu UPDATE |
| Mất email huỷ khi deploy trong 45 s, hoặc hàng đợi hẹn giờ đầy | Deploy: chấp nhận (ADR-0014). Hàng đợi đầy: `onFull: "sendNow"` gửi ngay (TL-5) |
| Email huỷ đến chậm 45 s | Chấp nhận (Q5); ghi vào hướng dẫn nghiệm thu |
| Múi giờ | `now` một mốc mỗi request; 30 s so trên `DATETIME(3)` UTC; "hôm nay" của Nhân viên theo ngày VN (`vietnamDateString` + mốc UTC đầu / cuối ngày); test `TZ=UTC` và `TZ=Asia/Ho_Chi_Minh` |
| Tiền | Hoàn tác **không** tính lại giá, không ghi cột tiền (giữ `total_price` cũ) |
| Phân quyền tìm nhanh | Phạm vi chỉ từ `req.user` + DB; Nhân viên không có nhánh khách / email; test gọi thẳng API với vai trò STAFF, cụm vừa gỡ, Khách 403 |
| Dò SĐT / email trên bản demo | Tìm liên hệ chỉ khớp tài khoản seed, che ở máy chủ (dùng lại điều kiện people C-1, test `people.demoSearch` mở rộng) |
| Lộ PII qua log / `localStorage` | Không log `q`; "Gần đây" không lưu liên hệ, xoá khi đăng xuất |
| `LIKE '%…%'` chậm khi nhiều khách | Đo < 300 ms với 5 000 khách (BE-14); vượt thì bản sau thêm cột SĐT chuẩn hoá + index / FULLTEXT ngram |
| Lạc quan lệch với máy chủ / làm mới 60 s ghi đè | Lớp phủ `useMutationState` (4.1), luôn invalidate khi xong |
| View Transitions làm hỏng trang công khai / Lighthouse | Chỉ trong layout riêng; test tĩnh import; đo lại Lighthouse 2 trang công khai |
| VT remount layout con, mất trạng thái | `sectionKey` 2 đoạn đầu; layout `/staff/inbox` không remount khi đổi cuộc chat |
| `cmdk` thêm phụ thuộc | Chunk lười; ghim phiên bản; nếu chủ dự án không muốn thêm → tự viết combobox trên Radix Dialog (+1–2 ngày FE, TL-7) |

## 6. Danh sách task

### Backend (14) – PR-1: 10 · PR-2: 4 · PR-3: 0

**PR-1 – lạc quan + hoàn tác**

- [ ] **BE-1** Migration `booking_status_events` + enum + quan hệ ngược `Booking.statusEvents`; `npx prisma generate`; `seedCleanup.ts` xoá bảng mới trước `bookings`. Test: không có FK `booking_status_events → users` (information_schema).
- [ ] **BE-2** `booking.undo.rules.ts`: chuyển hằng / lỗi từ `booking.move.rules.ts` (re-export, test bước 22 không đổi), `UNDO_EMAIL_DELAY_MS`, `undoUntilOf`, `canUndoStatusEvent`, `undoCancelConflict`. Unit test mọi nhánh + biên 30 000 / 30 001 ms.
- [ ] **BE-3** `cancelOne` → tx ngắn (2.3) ghi sự kiện `CANCEL`; `cancelBooking` / `cancelBookingAsAdmin` trả `{ eventId, createdAt }`. Test cũ pass + dòng lịch sử đúng `from_status`, `reason`, `actor_role`; 2 huỷ song song → 1 thành công.
- [ ] **BE-4** `checkInBooking` → tx ngắn (2.6) ghi sự kiện `CHECK_IN`. Test cũ pass + dòng lịch sử.
- [ ] **BE-5** Lõi `undoCancel` (2.5): khoá `courts → users → bookings`, điều kiện, kiểm trùng, hạn mức khách (tách `assertActiveSeriesLimits` 8b + 8c), UPDATE + INSERT `UNCANCEL`, `publishSlots` sau commit. Test từng mã lỗi; khôi phục đúng `PENDING` / `CONFIRMED`; cột huỷ về NULL; giá không đổi.
- [ ] **BE-6** Lõi `undoCheckIn` (2.7). Test: người khác, quá 30 s, đơn đã đổi, cụm vừa gỡ → 404, ngoài cửa sổ check-in vẫn hoàn tác được, check-in lại được.
- [ ] **BE-7** Schema + controller + route 3 API hoàn tác; sửa response 3 API thao tác (`undo`, `meta.serverTime`); limiter dùng chung; demo 403. Test quyền 401 / 403 / 404 chéo vai trò, 429 với limiter nhỏ. Cập nhật Postman `docs/api/`.
- [ ] **BE-8** Email: `statusEventId` trong 2 sự kiện huỷ, `notifyAfter` + `onFull: "sendNow"`, loader `superseded` / `undone` + `notified_at`, `SkipReason` `undone`. Test fake timers: huỷ → 1 thư sau 45 s; huỷ + hoàn tác → 0 thư; huỷ → hoàn tác → huỷ lại → 1 thư; hàng đợi đầy → gửi ngay; email đổi lịch bước 22 không đổi.
- [ ] **BE-9** Test đồng thời bắt buộc (`booking.undo.concurrency.int.test.ts`): hoàn tác vs đặt một lần cùng khung (`Promise.all`, đúng 1 thành công); vs đặt chuỗi; vs dời; khách hoàn tác vs đặt đơn thứ 10; Quản lý hoàn tác vs ngừng khách; 2 lần hoàn tác cùng sự kiện → 1 thành công + 422; 0 lần thử lại deadlock. Cập nhật `slots.coverage.test.ts`.
- [ ] **BE-10** `GET /api/admin/bookings/:id` thêm `statusEvents` (1 câu cố định + tên qua `loadUserNames`). Test.

**PR-2 – Ctrl+K**

- [ ] **BE-11** `quickSearch.schema.ts` + `quickSearch.parse.ts` (mã đơn `#000123`, SĐT `+84`, `foldVi`). Unit test.
- [ ] **BE-12** Service nhánh ADMIN (đơn theo mã, khách, nhân viên, cụm) + che PII demo + `matchedBy`. Test tích hợp + demo (mở rộng `people.demoSearch`).
- [ ] **BE-13** Service nhánh STAFF (đơn hôm nay VN theo cụm được gán, cụm được gán). Test AC-02.1..02.4: cụm không gán, cụm vừa gỡ, đơn ngày khác, đơn huỷ, gửi tham số lạ.
- [ ] **BE-14** Route `/api/quick-search` + limiter 60 / phút / tài khoản + log không chứa `q` + test đếm câu SQL cố định + test hiệu năng (seed + 5 000 khách < 300 ms). Postman.

### Frontend (12) – PR-1: 7 · PR-2: 4 · PR-3: 1

**PR-1**

- [ ] **FE-1** Kiểu + mutation hoàn tác cho 3 khu (`admin-bookings`, `staff-schedule` / `check-in`, `my-bookings`) với `mutationKey` chung; map mã lỗi mới (2.2). Test hook (MSW).
- [ ] **FE-2** `features/booking-status/use-pending-status.ts` + `applyPendingStatus` (hàm thuần). Unit test: huỷ đang chờ, hoàn tác đang chờ, lỗi biến mất lớp phủ, dữ liệu làm mới đè lên vẫn giữ lớp phủ.
- [ ] **FE-3** `/admin/bookings`, `/admin/calendar`, bảng chi tiết: huỷ lạc quan + `showUndoToast` + hoàn tác. Test RTL nhánh AC-03.1..03.6.
- [ ] **FE-4** `/staff` + `/staff/scan`: check-in lạc quan, "Đã nhận sân x/y", toast hoàn tác, làm mới 60 s không ghi đè. Test AC-04.1..04.5.
- [ ] **FE-5** `/account/bookings`: huỷ lạc quan (rời tab, tổng số), hoàn tác, lỗi hạn mức. Test AC-05.1..05.4.
- [ ] **FE-6** `history.ts`: dòng huỷ / hoàn tác huỷ / check-in / hoàn tác check-in trộn với dời. Test.
- [ ] **FE-7** Kiểm `visibleToasts={3}`; E2E Playwright: huỷ hộ → hoàn tác; khách huỷ → hoàn tác; check-in → hoàn tác; `npm run lint`, `npm run build`.

**PR-2**

- [ ] **FE-8** Thêm `cmdk` (shadcn `command.tsx`), đo `npm run size`; ô `#header-actions` trong `SiteHeader`; `QuickSearchRoot` (vai trò, phím tắt, nút portal, `React.lazy`). Test: Khách không có nút, `Ctrl+K` không bị chặn; bỏ qua khi có modal khác.
- [ ] **FE-9** `catalog.ts` (theo vai trò), `foldVi`, `recent.ts` (không PII, xoá khi đăng xuất). Unit test.
- [ ] **FE-10** `quick-search-dialog.tsx` + `useQuickSearch` (debounce 250 ms, huỷ yêu cầu cũ), nhóm, "Xem tất cả", 4 trạng thái, `aria-live`, `Ctrl+Enter`, toàn màn hình 375px, nhãn demo. Test RTL + a11y (Storybook).
- [ ] **FE-11** Trang đích nhận tham số (`?bookingId=`, `/staff?venue=&bookingId=` cuộn + mở, `?customerId=`); E2E Ctrl+K của Quản lý và Nhân viên.

**PR-3**

- [ ] **FE-12** `route-transition.tsx` + `sectionKey` + CSS `vt-page` + reduced-motion + `page-enter` thành dự phòng + focus `h1`; gắn vào `AdminShell`, layout `/staff`, `/account`. Test tĩnh (trang công khai không import), cập nhật `motion.test.ts`, E2E Back / Forward; đo Lighthouse `/` và `/venues/[slug]` ghi `docs/lighthouse.md`.

## 7. Quyết định kiến trúc

- [ADR-0022](../../adr/0022-lich-su-trang-thai-don-va-hoan-tac-huy-check-in.md) (**đã chấp nhận**): bảng `booking_status_events`; huỷ một đơn và check-in thành transaction ngắn chỉ khoá dòng đơn; hoàn tác không trạng thái; mở lại staff-schedule Q6.
- Áp dụng, không đổi: ADR-0001 (khoá dòng sân), 0007 (khoá khách khi đếm hạn mức), 0010 (hạn mức chuỗi), 0011 (Nhân viên theo cụm, đọc DB mỗi request), 0012 (bất biến index khoá ngoại, khoá khách khi ngừng), 0014 (email sau commit), 0017 (hub real-time), 0021 (mẫu hoàn tác + email trễ).
- Không cần ADR cho `cmdk` và View Transitions (chỉ frontend, dễ gỡ).

## 8. Câu hỏi của Tech Lead

- [ ] **TL-1 – Lưu lịch sử trạng thái ở đâu (Q6).** Đề xuất: **bảng mới `booking_status_events`** (mục 3). Phương án khác: mở rộng `booking_moves` – một `MAX(id)` chung nhưng phải nới 8 cột `NOT NULL` và sửa mọi chỗ đọc của bước 22 vừa merge.
- [ ] **TL-2 – Huỷ chuỗi / ngừng khách kèm huỷ có ghi lịch sử không?** Đề xuất: **không ở bước này** (BR-16 chỉ nêu 4 thao tác; hai đường này huỷ nhiều dòng bằng một câu và không có hoàn tác). Chi tiết đơn vẫn có lý do / người huỷ từ cột của `bookings`. Phương án khác: ghi thêm bằng `INSERT … SELECT` trong cùng transaction (+1 task BE).
- [ ] **TL-3 – Khách hoàn tác buổi của chuỗi: kiểm cả "1 chuỗi hoạt động / cụm" (`RECURRING_VENUE_LIMIT_REACHED`)?** BR-13 chỉ nêu 3 chuỗi. Đề xuất: **có** (8b + 8c, không 8d) – cùng luật với khi đặt, nếu không hoàn tác là đường vòng vượt luật. Phương án khác: chỉ 8b.
- [ ] **TL-4 – Quản lý hoàn tác huỷ cho khách vừa bị ngừng.** Đề xuất: 422 `UNDO_NOT_AVAILABLE` (khoá `users`, kiểm `is_active`); Quản lý không bị hạn mức 10 đơn / 3 chuỗi của khách. Phương án khác: cho khôi phục (đơn của khách đã ngừng vẫn giữ chỗ – mâu thuẫn people BR-14).
- [ ] **TL-5 – Hàng đợi hẹn giờ đầy (500 / tiến trình, 60 / người).** Đề xuất: với email huỷ, **gửi ngay** thay vì bỏ thư (`onFull: "sendNow"`) – khách luôn biết đơn bị huỷ, chấp nhận hiếm khi nhận thư rồi đơn được hoàn tác. Email đổi lịch giữ như bước 22.
- [ ] **TL-6 – Rate limit khách hoàn tác.** Đề xuất: theo BR-17, **không thêm** limiter (như khách huỷ hiện tại, chỉ mức chung theo IP). Phương án khác: thêm 30 / 15 phút / tài khoản dùng chung cho huỷ + hoàn tác của khách (vì hoàn tác giữ khoá `users`).
- [ ] **TL-7 – Thêm `cmdk` (~4–5 kB gzip, tải lười).** Đề xuất: **thêm** qua shadcn `Command` – đúng mẫu ARIA combobox / listbox sẵn, ít code tự viết. Phương án khác: tự viết trên Radix Dialog (không phụ thuộc mới, thêm ~1–2 ngày và nhiều test a11y hơn).
- [ ] **TL-8 – Tìm cụm sân trong bộ nhớ.** Đề xuất: đọc ≤ 500 cụm rồi lọc bỏ dấu ở máy chủ – collation `utf8mb4_unicode_ci` không coi `đ` = `d` nên "dem xanh" có thể không khớp "Đêm Xanh" khi dùng `LIKE`. Phương án khác: `LIKE` trong SQL, chấp nhận lệch với chữ `đ`.
- [ ] **TL-9 – Nhân viên thấy SĐT khách trong kết quả "Đơn hôm nay".** Đề xuất: **có** (lịch `/staff` vốn hiện, cần để xác nhận khách ở quầy), che theo luật demo. Phương án khác: chỉ họ tên.
- [ ] **TL-10 – Phạm vi hiệu ứng chuyển trang.** Đề xuất: theo **mục** (2 đoạn đầu đường dẫn); đổi tham số / trang con trong cùng mục không hiệu ứng; `page-enter` cũ chỉ còn làm dự phòng khi trình duyệt không hỗ trợ VT.
- [ ] **TL-11 – Vị trí nút kính lúp.** Đề xuất: portal vào ô `#header-actions` của `SiteHeader` từ layout riêng (trang công khai không thêm JS). Phương án khác: chỉ đặt trong `AdminShell` và đầu trang `/staff` (khác vị trí giữa hai khu).
- [ ] **TL-12 – Ghi nhận ngoài requirements** (không cần quyết định): response của 3 API huỷ / check-in thêm trường `undo` và `meta.serverTime`; huỷ một đơn và check-in đổi từ autocommit sang transaction ngắn (ADR-0022); mã lỗi mới chỉ có `UNDO_NOT_AVAILABLE` dùng lại của bước 22; thêm `SkipReason` `undone`.
