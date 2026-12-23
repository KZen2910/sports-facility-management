# Thiết kế: Trung tâm thông báo trên header

- **Slug:** `notification-center`
- **Trạng thái:** Đã duyệt (2026-12-23), chủ dự án đồng ý mọi đề xuất (Q1–Q11, TQ-1..8)
- **Yêu cầu:** [requirements.md](requirements.md). Thiết kế đi theo **đề xuất của BA** cho Q1–Q11; mục 8 ghi chỗ nào phải đổi nếu chủ dự án chọn khác.
- **Google Doc:** không dùng
- **Giao diện:** **đề xuất không vẽ Figma**: chuông, popover và sheet không thuộc 5 màn hình chính (`docs/process.md`). Frontend dựng bằng shadcn/ui theo mục 4. Chủ dự án quyết ở Q11 / TQ-7.
- **ADR:** [ADR-0042](../../adr/0042-thong-bao-trong-web-bang-notifications-va-luong-sse-chung.md) (Đã chấp nhận)

## 1. Tóm tắt giải pháp
Thêm bảng `notifications`: mỗi dòng là **một** thông báo cho **một** người nhận. Tiêu đề và nội dung là văn bản tiếng Việt dựng sẵn lúc tạo (ảnh chụp, BR-07). Ngoài ra lưu `venue_id` / `task_id` để lọc phạm vi khi đọc (BR-03).

**Tạo thông báo (booking):** đi chung đường với email. `notify()` / `notifyAfter()` không đổi chữ ký. Dispatcher chạy **một** bước quyết định (nạp DB, kiểm hoàn tác, giành quyền `notified_at`) rồi tách ra hai kênh: **trong web** (ghi `notifications` rồi đẩy SSE) và **email** (như cũ). Nhờ vậy thao tác có hoàn tác dùng chung hẹn giờ trễ của `delayed.ts`, thông báo và email luôn khớp nhau (đã hoàn tác thì không kênh nào gửi), và không phải thêm cột `notified_at` thứ hai.

**Tạo thông báo (việc):** module tasks gọi `notifyTask()` sau commit. Việc chỉ có kênh trong web.

**Real-time:** đẩy sự kiện SSE `notification` qua **luồng phiên có sẵn** `GET /api/chat/stream` (hub ADR-0017). Không mở luồng thứ hai, không dùng Socket.io.

**Web:** nút chuông trong `SiteHeader`, nạp lười, chỉ khi đã đăng nhập. Danh sách mở trong popover 380px (≥ 768px) hoặc sheet (< 768px). Số chưa đọc làm mới theo BR-09 và cập nhật tức thì khi có sự kiện SSE.

## 2. API

| Method | Đường dẫn | Quyền | Rate limit | Mô tả | User story |
| --- | --- | --- | --- | --- | --- |
| GET | `/api/notifications` | `requireAuth` (mọi vai trò) | mức chung | Danh sách của tôi, mới nhất trước, phân trang con trỏ | US-02 |
| GET | `/api/notifications/unread-count` | `requireAuth` | mức chung | Số chưa đọc (cho huy hiệu) | US-01 |
| PATCH | `/api/notifications/:id/read` | `requireAuth` | 120 / phút / tài khoản (`notificationsReadLimiter`) + mức chung | Đánh dấu một thông báo đã đọc | US-02, US-03 |
| POST | `/api/notifications/read-all` | `requireAuth` | dùng chung bộ đếm 120 / phút ở trên | Đánh dấu tất cả đã đọc | US-03 |

Chung cho cả 4 route (`notifications.routes.ts`, gắn `app.use("/api/notifications", notificationsRouter)`):

- **Thứ tự middleware:** `noStore → requireAuth → [readLimiter] → validate → controller`. Mọi response (kể cả 4xx) có `Cache-Control: no-store`.
- Không dùng `requireRole` vì mọi vai trò đều có chuông, và không dùng `demoGuard` vì BR-14 cho tài khoản demo đánh dấu đã đọc.
- **Không có route nào nhận nội dung thông báo** (BR-06). Chỉ máy chủ tạo thông báo.
- **`notificationsReadLimiter`** (`notifications.rateLimit.ts`): `createRateLimiter`, cửa sổ 60 giây, 120 lần, khoá `notif:read:<accountKey>`. Tài khoản demo dùng chung thì khoá thêm IP, như `chat.rateLimit.ts` (`accountKey` + `isSharedAccountCached`). Câu báo lỗi: "Bạn thao tác quá nhanh, vui lòng thử lại sau". `NODE_ENV=test` nới hạn mức; test 429 dựng router bằng `createNotificationsRouter({ readLimiter })` với hạn mức nhỏ.
- **DTO** dùng chung cho REST và SSE (`notifications.view.ts`):

```ts
type NotificationDto = {
  id: number;
  type: NotificationType;     // enum mục 3, web chọn biểu tượng theo đây
  title: string;              // ≤ 120 ký tự, đã dựng sẵn
  body: string;               // ≤ 300 ký tự, đã dựng sẵn
  href: string;               // đường dẫn tương đối trong web, luôn bắt đầu "/" (BR-05)
  createdAt: string;          // ISO UTC
  readAt: string | null;      // ISO UTC
};
```

### 2.1 `GET /api/notifications`
- **Query (Zod, `listQuerySchema`):** `z.strictObject({ cursor: z.coerce.number().int().positive().max(MAX_INT_ID).optional(), limit: z.coerce.number().int().min(1).max(50).default(20) })`.
- **Câu đọc:** `WHERE user_id = :me AND created_at >= UTC_TIMESTAMP(3) - INTERVAL 30 DAY AND <phạm vi 2.5> [AND id < :cursor] ORDER BY id DESC LIMIT limit + 1`. Lấy dư một dòng để biết còn trang sau.
- `id` tự tăng nên "mới nhất trước" chính là `id DESC`. Thông báo mới chen vào luôn có id lớn hơn con trỏ, nên không bị trùng hay sót giữa các trang (BR-07).
- **200:** `{ data: { items: NotificationDto[], nextCursor: number | null } }`. `nextCursor` là id của dòng cuối khi còn trang sau, ngược lại là `null`.
- **Lỗi:** 400 `BAD_REQUEST` (con trỏ / limit sai, trường lạ), 401.

### 2.2 `GET /api/notifications/unread-count`
- Không có query. Câu đếm: `COUNT(*) … WHERE user_id = :me AND read_at IS NULL AND created_at >= now − 30 ngày AND <phạm vi 2.5>`.
- **200:** `{ data: { count: number } }`. Trả số thật; web tự hiện "9+" (BR-08).

### 2.3 `PATCH /api/notifications/:id/read`
- **Params:** `idParamSchema` (`lib/commonSchemas.ts`, số nguyên 1..MAX_INT_ID). **Body:** không có, hoặc `{}` (`emptyBodySchema` dạng strict).
- **Service:**
  1. `updateMany({ where: { id, userId: me, readAt: null }, data: { readAt: now } })`.
  2. Nếu `count = 0`: `findFirst({ where: { id, userId: me } })`. Không có dòng → 404, có dòng (đã đọc từ trước) → coi là thành công. Thao tác **idempotent**.
- Chỉ kiểm quyền sở hữu, **không** lọc theo phạm vi 2.5. Thông báo của chính mình mà trang đích đã hết quyền vẫn được đánh dấu đã đọc (AC-02.4).
- **200:** `{ data: { id, readAt, unreadCount } }`. `unreadCount` đếm theo 2.2, để web chỉnh lại huy hiệu cho đúng.
- **Lỗi:**

| HTTP | `error.code` | Khi nào | Thông báo hiển thị (web) |
| --- | --- | --- | --- |
| 400 | `BAD_REQUEST` | id không phải số nguyên dương, body có trường lạ (AC-03.5) | (không hiện; lỗi lập trình) |
| 401 | `UNAUTHORIZED` / `SESSION_EXPIRED` | Chưa đăng nhập / hết phiên | Luồng hết phiên chung |
| 404 | `NOTIFICATION_NOT_FOUND` | Không tồn tại **hoặc** của người khác: cùng response (AC-03.4) | "Không tìm thấy thông báo" |
| 429 | `TOO_MANY_REQUESTS` | Quá 120 lần / phút / tài khoản (BR-13) | "Bạn thao tác quá nhanh, vui lòng thử lại sau" |

### 2.4 `POST /api/notifications/read-all`
- **Body (Zod):** `z.strictObject({ upToId: z.number().int().positive().max(MAX_INT_ID).optional() })`. Web gửi id **mới nhất** mà nó đang thấy, để thông báo vừa tới trong lúc bấm không bị đánh dấu đọc mà người dùng chưa kịp thấy. Thiếu `upToId` → đánh dấu tất cả.
- **Câu ghi:** `UPDATE notifications SET read_at = UTC_TIMESTAMP(3) WHERE user_id = :me AND read_at IS NULL [AND id <= :upToId]`. Một câu autocommit. Không lọc phạm vi, nên dòng đang bị ẩn cũng thành đã đọc (vô hại).
- **200:** `{ data: { updated: number, unreadCount: number } }`.
- **Lỗi:** 400 `BAD_REQUEST`, 401, 429 `TOO_MANY_REQUESTS` (cùng câu ở 2.3).

### 2.5 Phạm vi khi đọc (BR-03, ADR-0011)
Danh sách và bộ đếm dùng chung một điều kiện (`notifications.scope.ts`). Vai trò đọc từ `req.user.role`; bảng `staff_venues` đọc lại ở mỗi request:

```sql
-- chỉ thêm khi người xem là STAFF
AND (n.venue_id IS NULL OR EXISTS (
      SELECT 1 FROM staff_venues sv WHERE sv.user_id = n.user_id AND sv.venue_id = n.venue_id))
-- mọi vai trò
AND (n.task_id IS NULL OR EXISTS (
      SELECT 1 FROM tasks t WHERE t.id = n.task_id AND t.assignee_id = n.user_id))
```

- Nhân viên bị gỡ khỏi cụm thì thông báo cũ của cụm đó ẩn ngay. Gán lại thì hiện lại (vẫn trong 30 ngày).
- Việc đã chuyển cho người khác hoặc đã bị xoá thì thông báo của việc đó ẩn (Q6).
- Hai câu này chỉ **đọc** `tasks`, không ghi và không khoá, nên giữ đúng bất biến (b) của ADR-0013.

### 2.6 Tạo thông báo cho đơn đặt sân (BR-01 a–e)

**Thay đổi trong module `notifications`:**

- `email.load.ts` đổi tên thành `event.load.ts`. Mỗi loader trả `{ email: EmailData, context: EventContext } | SkipResult | null`. Quyết định gửi hay bỏ (kiểm hoàn tác, `superseded`, `unchanged`, giành quyền `notified_at`) **giữ nguyên** và chỉ chạy **một lần** cho mỗi việc.
  - `EventContext` là dữ liệu mà kênh trong web cần, email không dùng:
    - `actorIds`: người gây ra sự kiện
    - `customer: { id, name, isActive }`
    - `venueIds`: cụm của đơn; đơn bị dời thì gồm cụm cũ và cụm mới
    - `bookingIds` / `recurringId`, `count`
  - `actorIds` lấy theo sự kiện:
    - đặt / huỷ của khách: chính khách
    - huỷ hộ một đơn: `booking_status_events.actor_id` của `statusEventId`
    - huỷ hộ chuỗi / hàng loạt: `adminId` của sự kiện
    - dời đơn: **mọi** `booking_moves.actor_id` trong nhóm dời (2 Quản lý cùng dời trong cửa sổ hoàn tác thì không ai trong hai người nhận)
- `dispatcher.ts`, hàm `enqueue`:
  - **Bỏ** dòng `if (!mailer) return`, để email tắt thì thông báo trong web vẫn chạy.
  - Thứ tự trong một việc: `loadEvent` → `createInApp(event, context)` (await, có try/catch riêng, lỗi chỉ ghi log `[inapp] … result=failed`) → nhánh email như cũ, chỉ khi có transport.
  - Lý do bỏ qua ở mức **người nhận email** không chặn kênh trong web: `opted_out` (tắt nhận email), `recipientGuard` (hạn mức email).
  - Lý do bỏ qua ở mức **sự kiện** chặn **cả hai** kênh: `undone`, `superseded`, `unchanged`, `not_found`.
- Thêm `inApp.ts` với bảng có kiểu `IN_APP_OF: { [K in EmailKind]: InAppBuilder | null }`. `PASSWORD_RESET_CODE` và `PASSWORD_CHANGED` là `null` (không có thông báo trong web).

| Sự kiện (events.ts) | `type` của thông báo | Người nhận (BR-02, sau khi bỏ `actorIds` và tài khoản ngừng) | Khi nào |
| --- | --- | --- | --- |
| `BOOKING_CONFIRMED` | `BOOKING_CREATED` | Mọi ADMIN + STAFF của cụm | Ngay sau commit |
| `SERIES_CONFIRMED` | `SERIES_CREATED` (1 dòng / người cho cả chuỗi) | Mọi ADMIN + STAFF của cụm | Ngay sau commit |
| `BOOKING_CANCELLED_BY_CUSTOMER` | `BOOKING_CANCELLED` | Mọi ADMIN + STAFF của cụm | **Trễ 45 giây** theo hẹn giờ email có sẵn (khách cũng hoàn tác được, ux-power). Đã hoàn tác → không tạo. Xem TQ-2 |
| `SERIES_CANCELLED_BY_CUSTOMER` | `SERIES_CANCELLED` | Mọi ADMIN + STAFF của cụm | Ngay sau commit |
| `BOOKING_CANCELLED_BY_ADMIN` | `BOOKING_CANCELLED_BY_ADMIN` | Khách + STAFF của cụm + các ADMIN khác | Trễ 45 giây, theo trạng thái cuối (BR-11) |
| `SERIES_CANCELLED_BY_ADMIN` | `SERIES_CANCELLED_BY_ADMIN` | Khách + STAFF của cụm + các ADMIN khác | Ngay sau commit (thao tác này không có hoàn tác) |
| `CUSTOMER_BOOKINGS_CANCELLED` | `CUSTOMER_BOOKINGS_CANCELLED` | STAFF của **các** cụm có đơn bị huỷ + các ADMIN khác. Khách đã bị ngừng nên không nhận | Ngay sau commit |
| `BOOKING_RESCHEDULED` | `BOOKING_RESCHEDULED` | Khách + STAFF cụm cũ ∪ cụm mới + các ADMIN khác | Trễ 45 giây, theo trạng thái cuối so với ban đầu (BR-11) |

**Truy vấn người nhận** (`inApp.recipients.ts`): **một** câu đọc thường, không khoá:

```sql
SELECT u.id, u.role, u.token_version AS tokenVersion,
       (SELECT MIN(sv.venue_id) FROM staff_venues sv
         WHERE sv.user_id = u.id AND sv.venue_id IN (:venueIds)) AS scopeVenueId
FROM users u
WHERE u.is_active = 1 AND u.id NOT IN (:actorIds)
  AND ( u.role = 'ADMIN'
     OR (u.role = 'STAFF' AND EXISTS (SELECT 1 FROM staff_venues sv
           WHERE sv.user_id = u.id AND sv.venue_id IN (:venueIds)))
     OR u.id = :customerId )   -- chỉ thêm khi sự kiện báo khách
```

- Dòng của Nhân viên lưu `venue_id = scopeVenueId`, là cụm làm Nhân viên đó được nhận thông báo. Dòng của Quản lý và Khách lưu `venue_id = NULL` (không lọc).
- Với `CUSTOMER_BOOKINGS_CANCELLED`, số đơn trong nội dung gửi cho Nhân viên chỉ đếm đơn thuộc các cụm của Nhân viên đó (không lộ số đơn ở cụm khác).

**Ghi và đẩy** (`inApp.ts`, hàm `createInApp`):

1. Dựng `title`, `body`, `href` cho từng người nhận bằng các hàm thuần trong `inApp.content.ts` (bảng mục 2.8).
2. Ghi `prisma.$transaction([...creates])`, mỗi người nhận một `create`. Số người nhận nhỏ (Quản lý + Nhân viên cụm + 1 khách). Đây là transaction ngắn, **không** nằm trong transaction đặt / huỷ nào và không khoá `courts` / `bookings`.
3. Sau commit: với mỗi dòng, `hub.send([userId], { event: "notification", data: dto })` (**không** có `id` SSE, để không lẫn với mốc `Last-Event-ID` của tin chat).
   - Chỉ gửi tới các luồng có `client.tokenVersion` bằng `tokenVersion` vừa đọc ở câu người nhận. Phiên cũ sau khi đổi mật khẩu không nhận (ADR-0017: kiểm quyền cho mỗi sự kiện).
   - Không ai đang nối thì không ghi gì vào hub.
4. Ghi log `[inapp] kind=<kind> ref=<ref> result=created count=<n>`. Không ghi tên, nội dung hay email.

```mermaid
sequenceDiagram
    participant C as Client (Quản lý)
    participant A as API (service)
    participant D as MySQL
    participant Q as delayed.ts / dispatcher
    participant H as Hub SSE
    participant R as Trình duyệt người nhận
    C->>A: POST /api/admin/bookings/123/cancel
    A->>D: BEGIN; khoá; UPDATE booking; INSERT booking_status_events; COMMIT
    A->>Q: notifyAfter(BOOKING_CANCELLED_BY_ADMIN, 45 giây)
    A-->>C: 200 (kèm mã hoàn tác)
    alt Quản lý bấm Hoàn tác trong 15 giây
        C->>A: POST …/undo-cancel (đơn về CONFIRMED)
    end
    Q->>D: hết hẹn giờ: loadEvent – đọc đơn, dòng lịch sử mới nhất
    alt Đã hoàn tác / có lần huỷ mới hơn
        Q->>Q: skip undone / superseded (không email, không thông báo)
    else Vẫn CANCELLED và là dòng mới nhất
        Q->>D: UPDATE booking_status_events SET notified_at (giành quyền, 1 dòng)
        alt 0 dòng (tiến trình khác đã xử lý)
            Q->>Q: skip superseded
        else Giành được
            Q->>D: SELECT người nhận (ADMIN, STAFF cụm, khách; bỏ actor, bỏ tài khoản ngừng)
            Q->>D: BEGIN; INSERT notifications × n; COMMIT
            Q->>H: send(userId, event notification) cho luồng đúng token_version
            H-->>R: event: notification (huy hiệu +1 trong ≤ 5 giây)
            Q->>Q: nhánh email như cũ (opt-out, recipientGuard, gửi có thử lại)
        end
    end
```

### 2.7 Tạo thông báo cho việc (BR-01 f, g)
- Thêm `notifyTask(change: TaskChange)` (`inApp.tasks.ts`). Hàm đồng bộ, không ném lỗi, đưa việc vào hàng đợi bằng `setImmediate` như `notify`. Gọi **sau** `withTaskBoardLock` (đã commit), chỉ trên nhánh thành công.
- `tasks.write.service.ts`: callback của `createTask`, `updateTask` và `moveTask` trả thêm `before` (`assigneeId`, `title`, `dueAt`, hoặc `null` khi tạo mới) và `after`. Ngoài lock, service so hai giá trị này bằng hàm thuần `taskChangeOf(before, after, actorId)` (`tasks.notify.ts`, có unit test):

| Điều kiện | Kết quả |
| --- | --- |
| `after.assigneeId` khác null **và** khác `before.assigneeId` | `TASK_ASSIGNED` cho người làm mới (tạo mới có người làm, đổi người làm, kéo sang Đã giao kèm chọn người) |
| Cùng người làm (khác null) **và** (`title` đổi **hoặc** `dueAt` đổi) | `TASK_UPDATED` cho người làm |
| Chỉ đổi thứ tự, đổi cột mà không đổi người làm, đổi mô tả hay gắn kèm | Không tạo |
| Người làm mới = người thao tác | Không tạo (BR-02) |
| `transitionTask` (Nhân viên tự chuyển việc) | Không gọi `notifyTask` (Q7) |
| Người làm cũ khi việc chuyển cho người khác | Không tạo (Q6). Thông báo cũ tự ẩn nhờ 2.5 |

- Người nhận phải còn `is_active` (đọc lại lúc tạo). Dòng lưu `task_id`, `venue_id = NULL`, `href = /staff/tasks`.

### 2.8 Nội dung (`inApp.content.ts`, hàm thuần, có unit test)
- Giờ và ngày theo `lib/vnFormat.ts` (Asia/Ho_Chi_Minh), tiền theo `formatVnd` (`120.000 ₫`). Mã đơn viết `#123`.
- Không bao giờ có email hay số điện thoại (BR-15). Tên khách chỉ có trong thông báo gửi Quản lý / Nhân viên.
- Câu dài hơn giới hạn cột thì cắt và thêm `…`.

| `type` | Tiêu đề | Nội dung (ví dụ) | `href` |
| --- | --- | --- | --- |
| `BOOKING_CREATED` | Đơn mới #123 | Nguyễn Văn An đặt Sân 1 · Ánh Dương, 18:00–19:00 25/12/2026 | Quản lý `/admin/bookings?bookingId=123` · Nhân viên `/staff` |
| `SERIES_CREATED` | Đơn định kỳ mới | Nguyễn Văn An đặt Sân 1 · Ánh Dương, 8 buổi, tối thứ 3 18:00–19:00, từ 29/12/2026 | `/admin/bookings?recurringId=12` · `/staff` |
| `BOOKING_CANCELLED` | Khách huỷ đơn #123 | Nguyễn Văn An huỷ Sân 1 · Ánh Dương, 18:00–19:00 25/12/2026 | như `BOOKING_CREATED` |
| `SERIES_CANCELLED` | Khách huỷ đơn định kỳ | Nguyễn Văn An huỷ 5 buổi còn lại, Sân 1 · Ánh Dương, tối thứ 3 18:00–19:00 | như `SERIES_CREATED` |
| `BOOKING_CANCELLED_BY_ADMIN` | Khách: Đơn #123 đã bị huỷ · Người khác: Quản lý huỷ đơn #123 | Sân 1 · Ánh Dương, 18:00–19:00 25/12/2026. Lý do: Sân bảo trì | Khách `/account/bookings` · Quản lý / Nhân viên như trên |
| `SERIES_CANCELLED_BY_ADMIN` | Đơn định kỳ đã bị huỷ (khách) / Quản lý huỷ đơn định kỳ | 5 buổi, Sân 1 · Ánh Dương, tối thứ 3 18:00–19:00. Lý do: … | như trên |
| `CUSTOMER_BOOKINGS_CANCELLED` | Quản lý huỷ đơn của khách | Nguyễn Văn An: 3 đơn sắp tới đã bị huỷ (tài khoản ngừng hoạt động) | Quản lý `/admin/bookings?customerId=45` · Nhân viên `/staff` |
| `BOOKING_RESCHEDULED` | Đơn #123 đã đổi lịch | Sân 1 18:00–19:00 → Sân 2 19:00–20:00, 25/12/2026; giá 300.000 ₫ → 320.000 ₫ | Khách `/account/bookings` · Quản lý / Nhân viên như `BOOKING_CREATED` |
| `TASK_ASSIGNED` | Việc mới được giao | Thay lưới Sân 2 · hạn 26/12/2026 17:00 | `/staff/tasks` |
| `TASK_UPDATED` | Việc #7 đã thay đổi | Thay lưới Sân 2 · hạn 27/12/2026 09:00 | `/staff/tasks` |

`href` được tính **lúc tạo**, theo vai trò của người nhận, rồi lưu vào cột (vai trò của tài khoản không đổi). Trang đích tự kiểm quyền như hiện có (BR-05, AC-02.4).

### 2.9 Job dọn 30 ngày (BR-07, Q3)
- `notifications.maintenance.ts` dùng cùng khung với `passwordReset.maintenance.ts`: mỗi 30 phút, lần đầu sau 60 giây, chạy `DELETE FROM notifications WHERE created_at < UTC_TIMESTAMP(3) - INTERVAL 30 DAY LIMIT 1000` lặp đến khi hết.
- Khởi động trong `server.ts` (chỉ 1 instance, không chạy khi `NODE_ENV=test`). Log số dòng đã xoá.
- Câu đọc (2.1, 2.2) đã tự lọc dòng quá 30 ngày, nên lúc job chưa chạy tới thì dòng cũ cũng không hiện.

## 3. Database
- **Enum mới `NotificationType`:** `BOOKING_CREATED`, `SERIES_CREATED`, `BOOKING_CANCELLED`, `SERIES_CANCELLED`, `BOOKING_CANCELLED_BY_ADMIN`, `SERIES_CANCELLED_BY_ADMIN`, `CUSTOMER_BOOKINGS_CANCELLED`, `BOOKING_RESCHEDULED`, `TASK_ASSIGNED`, `TASK_UPDATED`.
- **Model mới `Notification` → bảng `notifications`:**

| Cột | Kiểu | Ghi chú |
| --- | --- | --- |
| `id` | INT PK tự tăng | Cũng là con trỏ phân trang |
| `user_id` | INT FK → `users.id`, `onDelete: Cascade` | Người nhận |
| `type` | ENUM `NotificationType` | |
| `title` | VARCHAR(120) | Ảnh chụp lúc tạo |
| `body` | VARCHAR(300) | Ảnh chụp lúc tạo |
| `href` | VARCHAR(191) | Đường dẫn tương đối, theo vai trò người nhận |
| `ref` | VARCHAR(40) | `booking:123` / `recurring:12` / `customer:45` / `task:7`, dùng cho log và test. Không dùng để hiển thị |
| `venue_id` | INT NULL, **không** FK | Phạm vi của dòng Nhân viên (2.5). Không có `@relation` (ADR-0009, ADR-0011) |
| `task_id` | INT NULL, **không** FK | Thông báo việc. Không FK để không thêm đường khoá / xoá vào `tasks` (ADR-0013 c, d) |
| `read_at` | DATETIME(3) NULL | |
| `created_at` | DATETIME(3) mặc định `now()` | |

- **Index:**
  - `@@index([userId, id])`: danh sách `WHERE user_id = ? [AND id < ?] ORDER BY id DESC`; cũng là index cho khoá ngoại.
  - `@@index([userId, readAt, createdAt])`: bộ đếm chưa đọc (`user_id = ? AND read_at IS NULL AND created_at >= ?`).
  - `@@index([createdAt])`: job xoá.
- **Khoá và ADR-0012:** mọi câu ghi `notifications` là câu autocommit hoặc transaction ngắn **chỉ** gồm `notifications`, chạy sau khi thao tác gốc đã commit. Chúng không nằm trong chuỗi khoá `courts → users → bookings` hay `task_boards → tasks`, nên khoá S trên `users` do kiểm khoá ngoại không tạo được vòng chờ.
- **User:** thêm quan hệ ngược `notifications Notification[]`. Không đổi bảng nào khác.
- **Tên migration:** `notifications` (thư mục `2026122xxxxxxx_notifications`).

```mermaid
erDiagram
    users ||--o{ notifications : "nhận"
    users ||--o{ staff_venues : "làm ở"
    venues ||--o{ staff_venues : "có nhân viên"
    users ||--o{ tasks : "được giao (assignee_id)"
    notifications }o..o| venues : "venue_id (không FK, lọc phạm vi)"
    notifications }o..o| tasks : "task_id (không FK, lọc người làm)"
    notifications {
        int id PK
        int user_id FK
        enum type
        varchar title
        varchar body
        varchar href
        varchar ref
        int venue_id "NULL, không FK"
        int task_id "NULL, không FK"
        datetime read_at "NULL"
        datetime created_at
    }
    users {
        int id PK
        enum role
        boolean is_active
        int token_version
    }
    staff_venues {
        int user_id PK, FK
        int venue_id PK, FK
    }
    tasks {
        int id PK
        int assignee_id FK
        varchar title
        datetime due_at
    }
    venues {
        int id PK
        varchar name
    }
```

## 4. Frontend
Không có trang mới (Q2). Không thuộc 5 màn hình chính nên **đề xuất không vẽ Figma** (TQ-7).

| Màn hình / thành phần | Nơi xuất hiện | Server / Client | API dùng | Ghi chú (4 trạng thái, a11y) |
| --- | --- | --- | --- | --- |
| Nút chuông + huy hiệu | `SiteHeader` (mọi trang: khu khách, `/account`, `/staff/*`, `/admin/*`), nằm trước `UserMenu` | Client, nạp lười | `GET /unread-count`, SSE `notification` | Chưa đăng nhập: không render, không tải chunk. Lỗi: không huy hiệu, không báo (AC-01.5) |
| Popover danh sách | ≥ 768px, neo dưới chuông | Client (chunk riêng) | `GET /api/notifications`, `PATCH …/read`, `POST /read-all` | Rộng 380px, cao tối đa 480px, cuộn trong. Đủ 4 trạng thái (AC-02.5) |
| Sheet danh sách | < 768px, trượt từ dưới lên, cao 85% | Client (chung chunk) | như trên | Có nút "Đóng". Focus trả về chuông |

**Tệp (thư mục `web/src/features/notifications/`):**

- `api.ts`: `fetchUnreadCount`, `fetchNotifications({ cursor })`, `markRead(id)`, `markAllRead(upToId)` qua `apiFetch`. `types.ts`: `NotificationDto`, `NotificationType`. `messages.ts`: ánh xạ `error.code` sang câu tiếng Việt (`NOTIFICATION_NOT_FOUND`, `TOO_MANY_REQUESTS`, mặc định "Không cập nhật được, vui lòng thử lại").
- `query-keys.ts`: `["notifications", "unread"]`, `["notifications", "list"]`.
- `notification-bell.tsx`: phần **nhỏ** import thẳng vào `UserNav`. Chỉ render khi `useMe().data` có giá trị, rồi `next/dynamic(() => import("./bell-root"), { ssr: false, loading: BellPlaceholder })`. `BellPlaceholder` có cùng kích thước 44 × 44 để CLS = 0 (AC-01.4). Người chưa đăng nhập không tải gì thêm (BR-12, ADR-0016).
- `bell-root.tsx`: nút chuông (`lucide` Bell) và huy hiệu.
  - Huy hiệu hiện số 1–9, từ 10 trở lên hiện "9+".
  - `aria-label`: "Thông báo" khi không có số chưa đọc, ngược lại "Thông báo, 12 chưa đọc" (số thật). Huy hiệu `aria-hidden`.
  - Vùng bấm ≥ 44px. Chọn Popover hay Sheet theo `useMediaQuery("(min-width: 768px)")`.
- `use-unread-count.ts`: `useQuery` theo BR-09:
  - `refetchInterval: 60_000`, `refetchIntervalInBackground: false`, `refetchOnWindowFocus: true`
  - gọi lại `refetch` khi mở chuông
  - lỗi thì `data` thành `undefined` → không huy hiệu, không toast
- `use-notification-stream.ts`: `eventStream.subscribe(handler, role === "CUSTOMER" ? "customer" : "staff")`.
  - `notification` → `setQueryData(unread, n + 1)`, và chèn lên đầu trang đầu của list cache (bỏ qua nếu id đã có).
  - `ready` kèm `reconnected` → `invalidateQueries(["notifications"])`.
  - `session-expired` → xoá cache.
  - Khi luồng không mở được, đã có làm mới 60 giây (BR-10).
- `notification-panel.tsx`: `useInfiniteQuery` (`getNextPageParam: p => p.nextCursor`). Đầu panel có tiêu đề "Thông báo" và nút "Đánh dấu đã đọc tất cả" (bị vô hiệu khi số chưa đọc = 0).
  - Đang tải: 4 dòng `Skeleton`.
  - Lỗi: "Không tải được thông báo" kèm nút "Thử lại".
  - Rỗng: "Bạn chưa có thông báo nào" kèm hình nhỏ (`BellOff`).
  - Có dữ liệu: `<ul>` các dòng, cuối danh sách có "Xem thêm" khi còn `nextCursor`.
- `notification-item.tsx`: dòng là `<button>`; bấm thì gọi `markRead` (lạc quan: giảm huy hiệu, đánh dấu dòng), đóng panel rồi `router.push(href)`.
  - Chỉ điều hướng khi `href` bắt đầu bằng `/` và **không** bắt đầu bằng `//`.
  - Biểu tượng theo `type`: lịch + (đơn mới), lịch × (huỷ), lịch đồng hồ (đổi lịch), bảng việc (việc).
  - Dòng chưa đọc có chấm màu (`aria-hidden`), nền nhấn và chữ "Chưa đọc" cho trình đọc màn hình (`sr-only`).
  - Nút nhỏ "Đánh dấu đã đọc" (`aria-label="Đánh dấu đã đọc: <tiêu đề>"`) không điều hướng.
- **Thời gian:** thêm `formatRelativeTime(input, now)` vào `web/src/lib/format.ts`.
  - Dưới 1 phút: "Vừa xong"; dưới 60 phút: "5 phút trước"; dưới 24 giờ: "3 giờ trước".
  - Từ 24 giờ trở lên: `dd/MM/yyyy HH:mm` (giờ VN, dùng `formatDateTime`).
- **Đánh dấu tất cả:** `onMutate` đặt số chưa đọc về 0 và đánh dấu mọi dòng trong cache. Lỗi thì trả lại trạng thái cũ và hiện toast "Không cập nhật được, vui lòng thử lại" (AC-03.1). Gửi `upToId` = id lớn nhất trong cache.
- **Thành phần UI mới:** `web/src/components/ui/popover.tsx` (shadcn, `radix-ui` đã có sẵn). `sheet.tsx` đã có.
- **Đăng xuất / hết phiên:** xoá `["notifications"]` khỏi cache (thêm vào chỗ dọn cache khi đăng xuất hiện có).
- **Luồng SSE:** `web/src/lib/realtime/event-stream.ts` thêm loại `notification` vào `StreamEvent` và `parse()`. Có hàm kiểm `isNotificationDto`: không tin dữ liệu ngoài, nên kiểm đủ trường và kiểu.
- **Huy hiệu chat giữ riêng** (BR-08): không cộng số chưa đọc chat vào chuông.
- **SEO:** không ảnh hưởng. Trang công khai vẫn là Server Component. Chuông là client và chỉ xuất hiện sau khi `useMe` có dữ liệu.

## 5. Rủi ro và cách xử lý

| Rủi ro | Cách xử lý |
| --- | --- |
| Thông báo cho thao tác đã hoàn tác, hoặc thông báo trùng | Dùng **chung** bước quyết định và giành quyền `notified_at` với email (2.6): đã hoàn tác thì không kênh nào gửi, nhiều hẹn giờ thì chỉ một bên giành được. Test: hoàn tác → 0 dòng; dời 2 lần → 1 dòng; dời rồi dời về chỗ cũ → 0 dòng |
| Ghi thông báo lỗi làm hỏng hoặc chậm đặt sân | Chạy nền sau commit (setImmediate), có try/catch riêng, không await trong request. Test: giả lỗi DB khi INSERT `notifications` → đặt sân vẫn 201 |
| Đơn dời sang cụm khác lộ chỗ cũ / chỗ mới cho Nhân viên (S3, review 2026-12-23) | Nhân viên cụm cũ chỉ thấy "Đơn #id đã chuyển sang cụm khác", cụm mới chỉ thấy sân / giờ mới. Cụm của Nhân viên lấy theo `MIN(venue_id)` trong các cụm của sự kiện (`scopeVenueId`): Nhân viên làm ở CẢ HAI cụm chỉ thấy phần của cụm có id nhỏ hơn; chấp nhận vì hiếm và không lộ thêm dữ liệu. Hiện API dời đơn chỉ cho dời trong cùng cụm (422 `COURT_NOT_IN_VENUE`) nên nhánh này là dự phòng, kiểm bằng hàm thuần (TC-1856) |
| Lộ dữ liệu cụm khác cho Nhân viên (BR-03) | Người nhận tính theo `staff_venues` lúc tạo; khi đọc thì lọc lại theo `staff_venues` hiện tại (2.5); số đơn của sự kiện hàng loạt đếm theo cụm của người nhận. Test AC-04.4 và test gỡ cụm |
| Đọc / đánh dấu thông báo của người khác | Mọi câu có `user_id = :me` trong service; của người khác → 404 giống như không tồn tại. Test AC-03.4 |
| Phiên cũ hoặc tài khoản bị ngừng vẫn nhận SSE | Chỉ gửi cho luồng có `token_version` khớp với DB; ngừng tài khoản thì `hub.closeUserSessions` đã đóng luồng (có sẵn) |
| Khách luôn mở luồng SSE (trước đây chỉ mở khi có cuộc chat) làm tăng tải hub | Trần có sẵn: khách tối đa 80% / 1000 luồng, 5 luồng / tài khoản, 20 / IP; tab ẩn quá 60 giây thì đóng luồng. Vượt trần → 503 → web tự rơi về làm mới 60 giây. Phương án thay ở TQ-3 |
| Mất hẹn giờ khi API khởi động lại → mất thông báo huỷ hộ / dời | Chấp nhận như email (ADR-0014): một tiến trình, bản 1 |
| Hàng đợi email đầy (`MAX_PENDING` 500) làm mất thông báo trong web | Thông báo trong web chạy ngay sau bước quyết định, **trước** khi gửi email có thử lại; chỉ mất khi chính việc vào hàng đợi bị từ chối (log `queue_full`). Chấp nhận cho bản 1 |
| Múi giờ sai trong nội dung | Dựng chuỗi bằng `lib/vnFormat.ts` (Asia/Ho_Chi_Minh); unit test với giờ UTC qua nửa đêm (17:00 UTC → 00:00 ngày hôm sau giờ VN) |
| Tiền | Đọc `Decimal` từ DB và format bằng `formatVnd`, không đổi sang Float |
| XSS hoặc chuyển hướng ra ngoài | Nội dung render dạng text (React tự escape); `href` do máy chủ dựng, web vẫn chỉ nhận đường dẫn bắt đầu bằng `/` và không phải `//` |
| Spam đánh dấu đã đọc | 120 / phút / tài khoản (BR-13), tài khoản demo dùng chung khoá thêm IP |
| Tài khoản demo dùng chung thấy số chưa đọc của nhau thay đổi | Đúng như Q8 đã nêu; chấp nhận |
| Bảng phình to | Xoá sau 30 ngày theo lô; mỗi thao tác tối đa 1 dòng / người nhận (BR-04) |
| Bundle trang công khai | Chunk chuông chỉ tải sau `useMe` có user; kiểm build: route `/` không chứa `notification-panel`. Lighthouse `/`, `/venues/[slug]` ≥ 90 |

## 6. Danh sách task

### Backend
- [ ] **BE-1** Thêm enum `NotificationType`, model `Notification`, quan hệ ngược ở `User`. Migration `notifications`, `npx prisma generate`. Test tĩnh kiểm 3 index.
- [ ] **BE-2** `inApp.content.ts` (tiêu đề / nội dung / href theo `type` và vai trò, cắt độ dài, giờ VN, VND). Unit test từng `type`, ca qua nửa đêm, có kiểm không chứa email / SĐT.
- [ ] **BE-3** `inApp.recipients.ts` (câu SQL 2.6). Test tích hợp: ADMIN đang hoạt động nhận; STAFF đúng cụm nhận, STAFF khác cụm không nhận; tài khoản ngừng bị loại; actor bị loại; dời khác cụm thì nhận cả cụm cũ và cụm mới; `scopeVenueId` đúng.
- [ ] **BE-4** Tách `email.load.ts` thành `event.load.ts` (thêm `context`), sửa `dispatcher.enqueue`: bỏ return sớm khi email tắt, chạy `createInApp` trước nhánh email; lý do bỏ ở mức người nhận email không chặn kênh trong web. Chạy lại toàn bộ test `notifications.*` hiện có (phải xanh nguyên).
- [ ] **BE-5** `inApp.ts`: ghi n dòng, đẩy `hub.send` với kiểm `token_version`, log. Test tích hợp cho từng sự kiện ở bảng 2.6:
  - đặt / chuỗi / huỷ
  - huỷ hộ có và không hoàn tác
  - dời 1 lần, 2 lần, dời về chỗ cũ
  - huỷ hàng loạt khi ngừng khách
  - 409 / 422 → 0 dòng
  - email tắt hoặc khách tắt nhận email → vẫn có thông báo
  - luồng SSE giả nhận `event: notification`
- [ ] **BE-6** `tasks.notify.ts` (`taskChangeOf`, unit test bảng 2.7) và `notifyTask`. Sửa `createTask` / `updateTask` / `moveTask` để trả `before` / `after` và gọi sau lock. Test: giao, đổi người, đổi hạn, đổi thứ tự (không tạo), tự giao cho mình (không tạo), `transitionTask` (không tạo).
- [ ] **BE-7** Module REST: `notifications.schema.ts`, `.scope.ts`, `.service.ts`, `.controller.ts`, `.routes.ts`, `.rateLimit.ts`, `.view.ts`, `NOTIFICATION_NOT_FOUND` trong `lib/errors.ts`, gắn vào `app.ts`. Test tích hợp:
  - 401 khi chưa đăng nhập
  - chỉ thấy thông báo của mình; của người khác → 404
  - con trỏ không trùng / sót khi có dòng mới chen vào; limit
  - bộ đếm khớp danh sách
  - lọc theo cụm khi gỡ `staff_venues`; việc đổi người làm / bị xoá thì ẩn
  - dòng quá 30 ngày không hiện
  - read-all kèm `upToId`; PATCH idempotent
  - 400 id sai; 429 ở lần thứ 121 (limiter nhỏ); tài khoản demo đánh dấu được
  - `Cache-Control: no-store`
- [ ] **BE-8** `notifications.maintenance.ts` và khởi động trong `server.ts`. Test xoá theo lô, giữ dòng 29 ngày.
- [ ] **BE-9** Cập nhật collection Postman `docs/api/` (4 request), `docs/api/README.md`.

### Frontend
- [ ] **FE-1** `components/ui/popover.tsx` (shadcn); `formatRelativeTime` trong `lib/format.ts` kèm test (các mốc 1 phút / 60 phút / 24 giờ, giờ VN).
- [ ] **FE-2** `features/notifications`: `api.ts`, `types.ts`, `messages.ts`, `query-keys.ts`, `use-unread-count.ts` (BR-09: 60 giây, dừng khi tab ẩn, làm mới khi focus và khi mở chuông, lỗi im lặng). Test bằng fake timers.
- [ ] **FE-3** `event-stream.ts`: parse `notification` với `isNotificationDto`; `use-notification-stream.ts` (tăng số chưa đọc, chèn dòng không trùng, tải lại khi nối lại, xoá khi hết phiên). Test bằng `FakeEventSource` có sẵn.
- [ ] **FE-4** `notification-bell.tsx` + `bell-root.tsx` trong `UserNav`: placeholder 44px, huy hiệu "9+", `aria-label` số thật, không render khi chưa đăng nhập. Test AC-01.1, AC-01.2, AC-01.3, AC-01.5.
- [ ] **FE-5** `notification-panel.tsx` (Popover ≥ 768px / Sheet < 768px, Esc, bấm ra ngoài, nút Đóng, trả focus) và `notification-item.tsx`; 4 trạng thái; "Xem thêm". Test AC-02.1, AC-02.2, AC-02.5.
- [ ] **FE-6** Đánh dấu đã đọc: bấm dòng (lạc quan, đóng panel, điều hướng có kiểm `href`), nút trên dòng (không điều hướng), "Đánh dấu đã đọc tất cả" (lạc quan, trả lại trạng thái cũ + toast khi lỗi, vô hiệu khi 0). Test AC-02.3, AC-03.1, AC-03.2, AC-03.3.
- [ ] **FE-7** Thêm câu "thông báo trong web được giữ 30 ngày" vào trang Chính sách bảo mật (TQ-8). Dọn cache khi đăng xuất / hết phiên. Kiểm 375px (header không tràn, CLS = 0). Kiểm build: chunk chuông không có trong bundle đầu của `/`. Chạy `npm run lint`, `npm run build`.

## 7. Quyết định kiến trúc
[ADR-0042](../../adr/0042-thong-bao-trong-web-bang-notifications-va-luong-sse-chung.md) gồm ba quyết định: bảng `notifications` lưu ảnh chụp theo từng người nhận; tạo thông báo **sau bước quyết định chung với email** trong dispatcher; đẩy real-time qua luồng SSE phiên có sẵn (`/api/chat/stream`), không mở luồng thứ hai. Liên quan: ADR-0011, ADR-0013, ADR-0014, ADR-0017, ADR-0021, ADR-0022.

## 8. Câu hỏi mở

### 8.1 Q1–Q11 của BA: thiết kế đang theo đề xuất, chỗ phải đổi nếu chọn khác

| Câu | Mặc định trong thiết kế | Nếu chủ dự án chọn khác |
| --- | --- | --- |
| Q1 Sự kiện | Chỉ BR-01 (a)–(g) | Nhắc trước giờ chơi: thêm job định kỳ và cột chống gửi trùng (lớn, nên tách chức năng). Báo khách khi check-in / báo Quản lý khi việc xong: thêm `type` mới + gọi `notifyX` sau commit trong `staff` / `tasks.transitionTask` (nhỏ) |
| Q2 Trang riêng | Chỉ popover / sheet | Thêm `/account/notifications` dùng lại `notification-panel` + `robots: noindex` (FE nhỏ, API giữ nguyên) |
| Q3 Giữ bao lâu | 30 ngày | Đổi hằng số `NOTIFICATION_RETENTION_DAYS` (job + câu đọc). Giữ N dòng / người: job xoá theo `ROW_NUMBER()`, cần thêm test |
| Q4 Mở chuông tự đọc | Không | Gọi `read-all` (kèm `upToId`) khi mở panel; bỏ nút "Đánh dấu đã đọc tất cả" |
| Q5 Khách nhận thông báo thao tác của mình | Không | Thêm khách vào người nhận của (a)–(c): sửa bảng 2.6 và câu người nhận |
| Q6 Đổi người làm | Người cũ không nhận, thông báo cũ ẩn | Thêm `TASK_UNASSIGNED` cho người cũ (không gắn `task_id`, nếu không sẽ bị ẩn) |
| Q7 Nhân viên đổi trạng thái việc | Không báo | Gọi `notifyTask` trong `transitionTask` cho người tạo việc (Quản lý) |
| Q8 Tài khoản demo đánh dấu đọc | Có | Thêm `demoGuard` vào PATCH / POST, web ẩn nút với tài khoản demo |
| Q9 Quản lý nhận mọi cụm | Có | Cần bảng / cột chọn cụm theo dõi của Quản lý: để bản sau |
| Q10 Báo Nhân viên khi huỷ hộ / dời | Có | Bỏ STAFF khỏi người nhận của (d), (e) |
| Q11 Real-time / Figma | SSE (luồng có sẵn), ≤ 5 giây; **không vẽ Figma** | Muốn vẽ: thêm bước 3 cho 2 khung (popover desktop, sheet 375px) trước FE-5 |

### 8.2 Câu hỏi của Tech Lead
- [x] **TQ-1 – Trễ 45 giây, không phải 30 giây.** Hẹn giờ email có sẵn là `UNDO_EMAIL_DELAY_MS = 45_000` (30 giây hoàn tác ở máy chủ cộng phần dư). Thông báo trong web dùng chung hẹn giờ này nên AC-05.1 thực tế là "khoảng 45 giây sau thao tác". Đề xuất: chấp nhận và sửa câu trong AC-05.1 / BR-11 thành "sau khi hết thời gian hoàn tác". **Đã chốt 2026-12-23: theo đề xuất.**
- [x] **TQ-2 – Khách tự huỷ một đơn cũng có hoàn tác** (ux-power), nên thông báo cho Quản lý / Nhân viên (AC-04.3) tới sau khoảng 45 giây, không tới ngay. Huỷ cả chuỗi thì tới ngay. Đề xuất: chấp nhận (không báo đơn huỷ rồi lại khôi phục). **Đã chốt 2026-12-23: theo đề xuất.**
- [x] **TQ-3 – Khách luôn mở luồng SSE** khi đã đăng nhập và tab đang hiện (trước đây chỉ mở khi có cuộc chat). Đề xuất: chấp nhận, vì trần hub có sẵn đã đủ cho bản demo. Phương án khác: khách chỉ làm mới 60 giây, không SSE (thông báo của khách vốn đã trễ 45 giây). **Đã chốt 2026-12-23: theo đề xuất.**
- [x] **TQ-4 – Mã lỗi dữ liệu sai:** requirements ghi `VALIDATION_ERROR`, nhưng dự án dùng `BAD_REQUEST` cho mọi lỗi `validate`. Thiết kế dùng `BAD_REQUEST`. Đề xuất: sửa AC-03.5 cho khớp. **Đã chốt 2026-12-23: theo đề xuất.**
- [x] **TQ-5 – `href` lưu lúc tạo** (theo vai trò người nhận) thay vì tính lúc đọc. Nếu sau này đổi đường dẫn trang thì thông báo cũ (≤ 30 ngày) trỏ link cũ. Đề xuất: chấp nhận. **Đã chốt 2026-12-23: theo đề xuất.**
- [x] **TQ-6 – Huỷ hàng loạt khi ngừng khách:** khách đã bị ngừng nên không nhận thông báo. Nhân viên chỉ thấy số đơn thuộc cụm của mình. Đề xuất: chấp nhận. **Đã chốt 2026-12-23: theo đề xuất.**
- [x] **TQ-7 – Figma:** chuông, popover và sheet không thuộc 5 màn hình chính. Đề xuất **không vẽ** và bỏ qua bước 3 (BA đề xuất vẽ 2 khung ở Q11; chủ dự án quyết). **Đã chốt 2026-12-23: theo đề xuất.**
- [x] **TQ-8 – Trang Chính sách bảo mật** có cần thêm một câu "thông báo trong web được giữ 30 ngày" không? Đề xuất: có. Việc nhỏ, gộp vào FE-7. **Đã chốt 2026-12-23: theo đề xuất.**
