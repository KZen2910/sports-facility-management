# Thiết kế: Chat với nhân viên (live chat)

- **Slug:** `live-chat`
- **Trạng thái:** Đã duyệt (2026-11-30)
- **Yêu cầu:** [requirements.md](requirements.md)
- **Google Doc:** không dùng
- **Giao diện:** không vẽ Figma (đề xuất, xem TQ-2). Frontend dựng bằng shadcn/ui theo mục 4
- **ADR:** [ADR-0017](../../adr/0017-real-time-sse-cung-ten-mien-va-hub-trong-tien-trinh.md) (mới). Liên quan ADR-0002, 0009, 0011, 0012, 0014, 0016

Thiết kế theo **đề xuất của BA** cho Q1–Q12. Chỗ nào phụ thuộc câu trả lời của chủ dự án thì ghi **[Qn]**. Đổi câu trả lời thường chỉ đổi hằng số trong `chat.config.ts`, không đổi kiến trúc.

## 1. Tóm tắt giải pháp

Module mới `api/src/modules/chat/` có 2 bảng (`chat_conversations`, `chat_messages`). Khách gọi `/api/chat/*`, nhân viên và Quản lý gọi `/api/staff/inbox/*`. Cả hai nhận sự kiện qua **một** luồng SSE `GET /api/chat/stream`.

Sự kiện phát bằng hub trong tiến trình, sau khi commit, giống `notify()` của ADR-0014. Trước mỗi sự kiện, hub chạy **một** câu SQL để lọc người nhận: phiên còn hiệu lực, đúng cụm theo ADR-0011.

SSE vẫn đi qua rewrite `/api/*` cùng tên miền (ADR-0002). Máy chủ **chủ động đóng luồng sau 90 giây**, trình duyệt tự nối lại và gửi `Last-Event-ID`. Nhờ vậy luồng luôn ngắn hơn giới hạn 120 giây của proxy Vercel, và quyền được kiểm lại theo chu kỳ.

Widget có thêm **chế độ "nhân viên"**, nạp lười ở tầng 1b. Nút nổi tầng 0 chỉ nạp phần đếm tin chưa đọc khi `useMe` trả vai trò `CUSTOMER`.

## 2. API

Mọi route `no-store`, `requireAuth`, nhận dữ liệu qua `validate(schema)`. `:id` dùng `idParam` chung (số nguyên dương). Lỗi có dạng `{ error: { code, message } }`.

| Method | Đường dẫn                                     | Quyền                   | Mô tả                                                                                                         | US            |
| ------ | --------------------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------- | ------------- |
| GET    | `/api/chat/start`                             | CUSTOMER                | Ngữ cảnh khi bấm "Gặp nhân viên": cuộc đang mở, cụm gợi ý (BR-04), danh sách cụm, số cuộc còn được mở hôm nay | US-02         |
| POST   | `/api/chat/conversations`                     | CUSTOMER                | Tạo cuộc kèm tóm tắt và tin đầu                                                                               | US-02         |
| GET    | `/api/chat/conversations`                     | CUSTOMER                | Cuộc đã kết thúc trong 30 ngày, phân trang con trỏ, 20 cuộc / lần                                             | US-04         |
| GET    | `/api/chat/conversations/:id`                 | CUSTOMER (của mình)     | Chi tiết: cụm, giờ trực, `onDuty`, trạng thái, `staffLastReadId`                                              | US-03, 04     |
| GET    | `/api/chat/conversations/:id/messages`        | CUSTOMER (của mình)     | Tin, `?before=<id>`, 30 tin / lần                                                                             | US-03         |
| POST   | `/api/chat/conversations/:id/messages`        | CUSTOMER (của mình)     | Gửi tin (idempotent theo `clientMsgId`)                                                                       | US-03         |
| POST   | `/api/chat/conversations/:id/read`            | CUSTOMER (của mình)     | Đánh dấu đã đọc tới tin `upToId`                                                                              | US-03         |
| POST   | `/api/chat/conversations/:id/typing`          | CUSTOMER (của mình)     | Báo "đang gõ", không ghi DB                                                                                   | US-03         |
| POST   | `/api/chat/conversations/:id/close`           | CUSTOMER (của mình)     | Kết thúc cuộc                                                                                                 | US-04         |
| GET    | `/api/chat/unread`                            | CUSTOMER                | `{ conversationId \| null, count }` cho huy hiệu nút nổi                                                      | US-03         |
| GET    | `/api/chat/stream`                            | CUSTOMER, STAFF, ADMIN  | Luồng SSE (mục 2.3)                                                                                           | US-03, 05, 06 |
| GET    | `/api/staff/inbox/conversations`              | STAFF, ADMIN            | Hộp thư: `?status=OPEN\|CLOSED&venueId=&page=`, 20 cuộc / trang                                               | US-05, 07     |
| GET    | `/api/staff/inbox/unread`                     | STAFF, ADMIN            | `{ conversations: n }` số **cuộc** có tin chưa đọc (huy hiệu "Hộp thư")                                       | US-06         |
| GET    | `/api/staff/inbox/conversations/:id`          | STAFF (cụm mình), ADMIN | Chi tiết + khách (họ tên, SĐT che khi demo)                                                                   | US-05         |
| GET    | `/api/staff/inbox/conversations/:id/messages` | như trên                | Như phía khách                                                                                                | US-05         |
| POST   | `/api/staff/inbox/conversations/:id/messages` | như trên                | Gửi tin                                                                                                       | US-05         |
| POST   | `/api/staff/inbox/conversations/:id/read`     | như trên                | Đã xem (phía nhân viên chung một mốc, BR-07)                                                                  | US-05         |
| POST   | `/api/staff/inbox/conversations/:id/typing`   | như trên                | Đang gõ                                                                                                       | US-05         |
| POST   | `/api/staff/inbox/conversations/:id/close`    | như trên                | Kết thúc                                                                                                      | US-05         |

Hai router `chatRouter` (`/api/chat`) và `inboxRouter` (`/api/staff/inbox`) dùng chung `chat.service.ts`. Service nhận `actor = { userId, role }` và dựng phạm vi trong `chat.scope.ts`:

- Khách: `customer_id = userId`.
- Nhân viên: `venueScopeWhere(actor)` (ADR-0011).
- Quản lý: không giới hạn.
- Người xem là tài khoản demo: thêm điều kiện ở TQ-1.

Ngoài phạm vi thì trả **404 `CHAT_NOT_FOUND`**, cùng body với "không tồn tại".

`inboxRouter` gắn **trước** `staffRouter` trong `app.ts`, cùng cách đã làm với `/api/staff/tasks`, để `requireAuth` không chạy hai lần. `/api/chat/stream` gắn trong `chatRouter` nhưng có `requireRole` riêng cho cả 3 vai trò.

### 2.1 Schema Zod chung (`chat.schema.ts`)

- `messageText`:
  - Chuẩn hoá NFC, bỏ `\r`, trim. Sau khi trim phải dài 1–1000 (đếm `.length` UTF-16, BR-09).
  - Cấm ký tự điều khiển, trừ `\n` và `\t`. Giữ xuống dòng, tối đa 3 dòng trống liên tiếp (gộp bớt).
  - Dùng lại `lib/zodText.ts` (`toNfc`).
- `clientMsgId`: `z.uuid()` (v4, trình duyệt sinh bằng `crypto.randomUUID()`).
- `summary`: `z.array(text 1..200).max(5).optional()` [Q11]. Lưu thành **một** tin `SUMMARY`, các câu nối bằng `\n`.
- `createConversation`: `{ venueId: posInt, text: messageText, clientMsgId, summary? }` (`strict`).
- `sendMessage`: `{ text, clientMsgId }` (`strict`). `read`: `{ upToId: posInt }`. `typing` và `close`: body rỗng (`strict({})`).
- `messagesQuery`: `{ before?: posInt, limit: 1..50, mặc định 30 }`.
- `inboxQuery`: `{ status: OPEN|CLOSED, mặc định OPEN; venueId?: posInt; page: posInt, mặc định 1 }`.
- `customerHistoryQuery`: `{ cursor?: posInt }`.
- `startQuery`: `{ venueSlug?: slug }` (dùng lại `venue-rules`).

### 2.2 Chi tiết các route chính

#### `GET /api/chat/start?venueSlug=`

Trả 200:

```
{ data: {
  current: ConversationDto | null,
  suggestedVenueId: number | null,
  venues: [{ id, name, slug, openTime, closeTime, onDuty }],
  remainingToday: number
} }
```

- `current` khác null: có cuộc đang mở. Nếu cuộc đó đã quá 24 giờ không có tin thì service đóng lười rồi trả null.
- `suggestedVenueId` theo BR-04 [Q1]: `venueSlug` (cụm còn hoạt động), rồi đến cụm của đơn sắp tới gần nhất, rồi đơn đã qua gần nhất. Đọc thường, dùng index `bookings(user_id, start_at)`.
- `venues`: các cụm `is_active` (tối đa 50), sắp theo tên.
- `onDuty` tính ở máy chủ theo giờ VN (`toVietnamParts`, `hhmmToMinutes`, `24:00` theo ADR-0004).

#### `POST /api/chat/conversations`

Không có transaction khoá dòng. "Mỗi khách 1 cuộc mở" do **unique index** `open_customer_id` giữ (mục 3).

1. Cụm `is_active`. Không đạt thì 422 `CHAT_VENUE_UNAVAILABLE`.
2. Đếm cuộc tạo trong 24 giờ qua (`customer_id, created_at`). Đã đủ 5 thì 429 `CHAT_DAILY_LIMIT` [Q2, Q7].
3. Trong `prisma.$transaction`: chèn conversation (`status=OPEN`, `open_customer_id=userId`, `opened_off_duty = !onDuty`), chèn tin `SUMMARY` (nếu có), chèn tin `TEXT`, rồi cập nhật `last_*`.
4. Trùng unique `open_customer_id` (P2002) nghĩa là tab khác vừa tạo cuộc. Trả 409 `CHAT_ALREADY_OPEN` với `details.conversationId`; web mở cuộc đó (AC-02.4).
5. Sau commit: `publish({ type: "conversation.created" })` và `message` cho từng tin.

Trả 201: `{ data: { conversation: ConversationDto, messages: MessageDto[] } }`.

Ca hai request song song: một request chèn được, request kia chạm unique, nên không thể có 2 cuộc mở. Giới hạn 5 cuộc / 24 giờ có khe đếm-rồi-chèn, nhưng tại mỗi thời điểm chỉ có 1 cuộc mở, nên nhiều nhất lệch 1 khi hai tab vừa kết thúc vừa tạo cùng lúc. Chấp nhận được.

#### `POST …/:id/messages`

Luồng chi tiết ở mục 2.4. Kết quả:

- 201 `{ data: MessageDto }`.
- Gửi lại cùng `clientMsgId` (người gửi trùng): 200, trả tin cũ, không tạo tin thứ hai (AC-03.8).

#### `POST …/:id/read`

- Câu lệnh: `UPDATE chat_conversations SET customer_last_read_id = GREATEST(customer_last_read_id, ?) WHERE id = ?`. Phía nhân viên ghi `staff_last_read_id`.
- `upToId` bị chặn trên bằng `last_message_id` của cuộc, nên không đẩy mốc lên tin chưa có.
- Trả 204. Sau đó publish `read` (chỉ khi mốc thực sự tăng).

#### `POST …/:id/typing`

- Đọc cuộc theo phạm vi, phải đang `OPEN`.
- Máy chủ bỏ qua nếu cùng người đã báo trong 2 giây gần nhất (Map trong bộ nhớ, tự dọn).
- Publish `typing` và trả 204. **Không ghi DB.**
- Web gửi tối đa 1 lần / 3 giây khi đang gõ. Bên nhận tự tắt sau 5 giây không có `typing` mới, hoặc khi nhận `message` của người đó (BR-07).

#### `POST …/:id/close`

- Một câu `UPDATE … SET status='CLOSED', open_customer_id=NULL, closed_at=NOW(3), close_reason=?, closed_by_id=? WHERE id=? AND status='OPEN'`, theo ADR-0009. Cùng transaction đó chèn tin `SYSTEM`.
- 0 dòng bị đổi: cuộc đã đóng, trả 409 `CHAT_CLOSED`.
- Trả 200 `{ data: ConversationDto }`, rồi publish `conversation.closed`.

#### `GET /api/staff/inbox/conversations`

- Câu lọc: `venue_id IN scope [AND venue_id = ?] AND status = ?`, sắp `ORDER BY last_message_at DESC, id DESC`, 20 dòng / trang (dùng `clampPage`). `venueId` ngoài phạm vi thì danh sách rỗng, không báo lỗi.
- Mỗi dòng gồm:
  - `id`, `venue { id, name }`, `customer { id, name }`.
  - `lastMessage { kind, text (cắt 80), senderRole, createdAt }`, lấy bằng JOIN theo `last_message_id`.
  - `unread`: số tin của khách có `id > staff_last_read_id`, đếm bằng subquery trên index `(conversation_id, id)`.
  - `openedOffDuty`, `status`, `lastMessageAt`.

#### `GET /api/staff/inbox/conversations/:id`

- Trả thêm `customer { name, phone }`. Viewer là demo và khách không phải tài khoản seed thì che SĐT bằng `maskPhone` / `hidesContactOf`, như các màn `/staff` (BR-17).
- Kèm `venue.slug` để web dựng liên kết tới lịch hôm nay `/staff?venueId=`.

#### DTO

- `MessageDto`:

  ```
  { id, conversationId, kind: TEXT|SUMMARY|SYSTEM, text, systemCode?,
    sender: { id, name, role: CUSTOMER|STAFF|ADMIN } | null,
    clientMsgId?, createdAt }
  ```

  - Tên người gửi nạp bằng `loadUserNames`.
  - Phía khách chỉ nhận `sender.name` và `role`, không nhận `sender.id` của nhân viên.
  - Web tự ghép "<tên> – Nhân viên <cụm>" hoặc "– Quản lý" (BR-08) [Q5]. Nếu chủ dự án chọn giấu tên nhân viên, máy chủ bỏ `name` ở DTO phía khách.

- `ConversationDto`:

  ```
  { id, status, closeReason, venue: { id, name, openTime, closeTime }, onDuty,
    openedOffDuty, createdAt, closedAt, lastMessageAt,
    customerLastReadId, staffLastReadId, unread }
  ```

#### Mã lỗi mới

| HTTP | `error.code`             | Khi nào                                                                      | Thông báo hiển thị (web)                                            |
| ---- | ------------------------ | ---------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| 404  | `CHAT_NOT_FOUND`         | Cuộc không tồn tại / ngoài phạm vi / đã xoá                                  | "Không tìm thấy cuộc trò chuyện"                                    |
| 409  | `CHAT_ALREADY_OPEN`      | Đã có cuộc mở (`details.conversationId`)                                     | (không báo; mở cuộc đó)                                             |
| 409  | `CHAT_CLOSED`            | Gửi / typing / close vào cuộc đã kết thúc (kể cả hết 24 giờ, khách bị ngừng) | "Cuộc trò chuyện đã kết thúc. Bạn có thể bắt đầu cuộc mới"          |
| 422  | `CHAT_VENUE_UNAVAILABLE` | Cụm ngừng hoạt động / không tồn tại khi tạo                                  | "Cụm sân này hiện không nhận tin nhắn, vui lòng chọn cụm khác"      |
| 429  | `CHAT_DAILY_LIMIT`       | Cuộc thứ 6 trong 24 giờ                                                      | "Bạn đã mở quá nhiều cuộc trò chuyện hôm nay, vui lòng thử lại sau" |
| 429  | `TOO_MANY_REQUESTS`      | Quá hạn mức gửi tin / typing / nối luồng                                     | "Bạn gửi nhanh quá, vui lòng đợi một chút" (trên route gửi tin)     |
| 503  | `SERVER_BUSY`            | Tiến trình đã đủ số luồng SSE tối đa                                         | "Hệ thống đang bận, vui lòng thử lại"                               |

Các lỗi có sẵn: 400 `BAD_REQUEST`, 401 `UNAUTHORIZED` / `SESSION_EXPIRED` (web: "Phiên đăng nhập đã hết, vui lòng đăng nhập lại", AC-03.9), 403 `FORBIDDEN` (sai vai trò).

#### Rate limit (`chat.rateLimit.ts`)

Mọi bộ đếm theo **tài khoản** (khoá `chat:*:user:<id>`, lấy từ `sessionUserId` như `staff.rateLimit.ts`) và lưu trong bộ nhớ.

| Bộ đếm              | Hạn mức                                       | Áp cho                                                                                                                                        |
| ------------------- | --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `chatSendLimiter`   | khách 10 / phút, STAFF / ADMIN 30 / phút [Q7] | POST messages, POST conversations                                                                                                             |
| `chatTypingLimiter` | 30 / phút                                     | POST typing                                                                                                                                   |
| `chatStreamLimiter` | 20 / phút                                     | GET stream (luồng xoay 90 giây ≈ 0,7 lần / phút / tab)                                                                                        |
| `chatLimiter`       | 900 / 15 phút                                 | mọi route chat (kể cả các route trên)                                                                                                         |
| Trần IP             | 3000 / 15 phút / IP                           | thay mức chung 300 / IP cho request `/api/chat/*`, `/api/staff/inbox/*` có JWT hợp lệ (mở rộng `withStaffIpLimit` thành `withSessionIpLimit`) |

Lý do có trần IP riêng: typing và nối lại luồng làm số request tăng nhiều. Nhân viên một cụm dùng chung Wi-Fi sẽ cạn mức chung 300 / IP rất nhanh. Phép tính tương tự T1 ở `staff.rateLimit.ts`.

`NODE_ENV=test` nới hạn mức. Test 429 dựng router với hạn mức nhỏ.

### 2.3 Luồng SSE `GET /api/chat/stream`

**Xác thực:**

- Chạy `requireAuth` + `requireRole(CUSTOMER, STAFF, ADMIN)`, đọc cookie phiên cùng tên miền.
- Chưa đăng nhập thì 401 JSON và không mở luồng (BR-12).
- Web **không bao giờ** gọi route này khi `useMe` chưa trả người dùng.

**Header:**

- `Content-Type: text/event-stream; charset=utf-8`
- `Cache-Control: no-store, no-transform` (`no-transform` để Next / proxy không nén và không gom buffer)
- `X-Accel-Buffering: no`
- `Connection: keep-alive`
- Sau đó gọi `res.flushHeaders()` và `req.socket.setNoDelay(true)`.

**Định dạng sự kiện.** Tên sự kiện và JSON đều nhỏ, không chứa SĐT.

```
retry: 2000

event: ready
data: {"serverTime":"2026-12-01T03:00:00.000Z","resume":"ok"|"resync"}

id: 1234
event: message
data: {MessageDto, "venueId": 3}

event: read
data: {"conversationId":12,"side":"customer"|"staff","upToId":1234}

event: typing
data: {"conversationId":12,"side":"customer"|"staff","name":"Lan"}

event: conversation
data: {"conversationId":12,"action":"created"|"closed","status":"CLOSED","closeReason":"STAFF"}

event: rotate
data: {}

event: session-expired
data: {}

: ping
```

- **Chỉ sự kiện `message` có `id:`**, giá trị là `chat_messages.id`. Trình duyệt chỉ nhớ `Last-Event-ID` của tin đã lưu bền.
- `read`, `typing`, `conversation` là sự kiện tạm. Sau khi nối lại, web refetch chi tiết cuộc và số chưa đọc để bù.
- Phía khách, `typing.name` luôn là `null`; web hiện "Nhân viên đang gõ…" (AC-03.2).

**Heartbeat:**

- Gửi comment `: ping` mỗi **20 giây**.
- Mục đích: giữ kết nối qua proxy có timeout theo thời gian rảnh. Ví dụ `experimental.proxyTimeout` mặc định 30 giây của rewrites khi tự host (`next start`, E2E), và load balancer của Railway.

**Xoay luồng:**

- Sau **90 giây** (±10 giây ngẫu nhiên để các tab không nối lại cùng lúc), máy chủ gửi `rotate` rồi `res.end()`.
- `EventSource` tự nối lại sau `retry` 2 giây, mang theo `Last-Event-ID`.
- Ba tác dụng: luôn dưới giới hạn 120 giây của proxy Vercel (Proxied request timeout, `vercel.com/docs/limits`); `requireAuth` và phạm vi chạy lại tối thiểu mỗi ~100 giây; deploy lại không để luồng treo.

**Bắt kịp (Last-Event-ID):**

- Header `Last-Event-ID` là số nguyên dương thì máy chủ tìm `created_at` của tin đó và gửi lại mọi tin **trong phạm vi người xem** có `created_at >= mốc − 5 giây`, sắp theo `id`, tối đa 200 tin. Web khử trùng theo `id`.
- Lùi 5 giây để phủ ca hai transaction commit khác thứ tự `id`.
- Tin mốc không còn (đã xoá) hoặc vượt 200 tin thì gửi `ready.resume="resync"`; web invalidate mọi query chat.
- **Cập nhật 2026-11-30:** client tự tạo lại `EventSource` (backoff riêng) nên không gửi được header. `GET /api/chat/stream` nhận thêm query `lastEventId` (Zod: chuỗi; số nguyên dương trong khoảng INT mới dùng, sai định dạng thì **bỏ qua** như header sai, không 400). Nếu có cả hai thì **header ưu tiên**. Cùng phạm vi người xem, cùng giới hạn 200 tin và `resync`.
- **Cập nhật 2026-12-02 (review):** (1) mốc `Last-Event-ID` / `lastEventId` được tìm theo phạm vi người xem (`conversationScopeWhere`), không thấy → `ready.resume="resync"`; (2) `ready` kèm `lastEventId` = id tin mới nhất trong phạm vi người xem (hoặc `null`), để client luôn có mốc nối lại mà không phải resync mỗi lần xoay; (3) trần luồng: 5 / nhóm (tài khoản; tài khoản demo dùng chung thêm IP), 20 / IP, CUSTOMER tối đa 80% trần tiến trình, API đang tắt → 503; (4) đăng xuất đóng luồng của đúng phiên bằng `session-expired`. Xem ADR-0017.
- Không có header thì không gửi tin cũ; web đã tải qua REST.

**Giới hạn và dọn dẹp:**

- Tối đa **5 luồng / tài khoản**. Luồng thứ 6 thì máy chủ đóng luồng **cũ nhất** bằng sự kiện `rotate`.
- Tối đa **1000 luồng / tiến trình** (`CHAT_MAX_STREAMS`). Vượt mức thì 503 `SERVER_BUSY`; `EventSource` nhận lỗi và thử lại theo backoff của web.
- `req.on("close")` gỡ client khỏi hub, xoá timer heartbeat và timer xoay.
- `res.write` trả `false` mà buffer chờ quá 64 KB thì máy chủ ngắt client đó (client chậm).
- SIGTERM: `hub.closeAll()` gửi `rotate` cho mọi luồng **trước** `server.close()`. Nếu không, `server.close` chờ luồng SSE tới 90 giây.

**Web nối lại:** dùng `EventSource` gốc, không thêm thư viện. Mỗi tab có đúng một kết nối (`web/src/lib/realtime/event-stream.ts`), dùng chung cho widget và Hộp thư.

- `onerror` mà `readyState = CLOSED` (máy chủ trả không phải 200): gọi `GET /api/chat/unread` (khách) hoặc `/api/staff/inbox/unread` (nhân viên) để phân biệt.
  - 401: báo phiên hết, đóng luồng (BR-14).
  - Lỗi khác: tự mở lại với backoff 2, 4, 8, rồi tối đa 30 giây.
- Mất kết nối quá **3 giây** thì hiện "Đang kết nối lại…" (BR-11).
- Tab ẩn quá 60 giây thì đóng luồng; tab hiện lại thì mở lại kèm `Last-Event-ID`, và refetch.

### 2.4 Phát sự kiện trong tiến trình (`src/lib/realtime/`)

- `hub.ts`:
  - `Map<userId, Set<StreamClient>>`, mỗi client gồm `{ res, userId, role, tokenVersion, openedAt }`.
  - Hàm: `add`, `remove`, `send(userIds, event)`, `closeAll`, `size`.
  - Không biết gì về chat, để bước 18 dùng lại cho lưới giờ (thêm kênh công khai).
- `chat/chat.events.ts`: hàm `publishChat(event)`.
  - **Đồng bộ, không ném lỗi**, mọi promise có `.catch`.
  - Chỉ gọi **sau commit, ngoài `$transaction`**, theo đúng quy tắc của ADR-0014.
- Lọc người nhận cho từng sự kiện (BR-02, BR-18, AC-07.2):
  - Nếu hub không có người nhận tiềm năng (khách của cuộc + mọi STAFF / ADMIN đang nối) thì bỏ qua, không chạy SQL.
  - Ngược lại chạy **một** câu đọc thường:

    ```sql
    SELECT u.id, u.role, u.token_version FROM users u
    WHERE u.id IN (:candidates) AND u.is_active = 1
      AND (u.id = :customerId OR u.role = 'ADMIN'
           OR EXISTS (SELECT 1 FROM staff_venues sv WHERE sv.user_id = u.id AND sv.venue_id = :venueId))
    ```

  - Client có `tokenVersion` khác DB thì nhận `session-expired` và bị đóng.
  - Nhân viên vừa bị gỡ cụm không có trong kết quả, nên không nhận sự kiện kể từ sự kiện kế tiếp.
- Người gửi cũng nhận `message` ở các tab khác của mình, để đồng bộ giữa các tab.

**Giới hạn khi nhiều instance (không làm ở bước này):**

- Hub chỉ phát tới luồng nối vào cùng tiến trình.
- Ngưỡng "đang gõ" và các bộ đếm rate limit cũng chỉ tính trong một tiến trình.
- Railway chạy 1 instance (`docs/deploy.md`). Không được bật thêm replica cho tới khi có hướng mở rộng.
- Hướng mở rộng: thay ruột `publishChat` bằng Redis pub/sub (hoặc bảng sự kiện + vòng đọc MySQL). Mỗi instance đăng ký kênh rồi đẩy cho client của mình. Lọc người nhận vẫn làm ở instance nhận. Rate limit chuyển sang `rate-limit-redis`.
- Chữ ký `publishChat(event)` là ranh giới ổn định (ADR-0017).

### 2.5 Sơ đồ: gửi tin

```mermaid
sequenceDiagram
    participant C as Client (khách / nhân viên)
    participant A as API
    participant D as MySQL
    participant H as Hub SSE
    C->>A: POST …/conversations/:id/messages {text, clientMsgId}
    A->>A: requireAuth, requireRole, validate, chatSendLimiter
    A->>D: Đọc cuộc theo phạm vi (khách: customer_id; STAFF: staff_venues)
    alt Không thấy
        A-->>C: 404 CHAT_NOT_FOUND
    end
    A->>D: BEGIN; SELECT … FROM chat_conversations WHERE id=? FOR UPDATE
    A->>D: SELECT tin theo (sender_id, client_msg_id)
    alt Đã có (gửi lại)
        A->>D: COMMIT
        A-->>C: 200 tin cũ
    else status ≠ OPEN hoặc last_message_at < now − 24h
        A->>D: (hết 24h) UPDATE đóng INACTIVE + INSERT tin SYSTEM; COMMIT
        A-->>C: 409 CHAT_CLOSED
    else Hợp lệ
        A->>D: INSERT chat_messages
        A->>D: UPDATE chat_conversations SET last_message_id, last_message_at, last_customer/staff_message_id, (người gửi) *_last_read_id
        A->>D: COMMIT (withDeadlockRetry)
        A-->>C: 201 tin mới
        A->>H: publishChat(message) – sau commit
        H->>D: 1 câu lọc người nhận (is_active, token_version, staff_venues)
        H-->>C: event: message (các bên còn quyền)
    end
```

Vì sao khoá dòng cuộc trước khi chèn tin:

- Chèn `chat_messages` lấy khoá S trên dòng cha (khoá ngoại `conversation_id`). Nếu chèn trước rồi mới `UPDATE` cuộc, hai người gửi cùng lúc sẽ cùng giữ S rồi cùng xin X, gây deadlock.
- `FOR UPDATE` trước làm các lần gửi vào cùng một cuộc xếp hàng.
- Transaction chỉ chạm `chat_conversations` và `chat_messages`; `sender_id` không có khoá ngoại (mục 3). Vì vậy không giao với thứ tự khoá `courts → venues / sports → users → bookings` của đặt sân.
- Người gửi coi như đã đọc tới tin của chính mình (cập nhật mốc đọc của phía mình).

### 2.6 Sơ đồ: nối luồng và nối lại

```mermaid
sequenceDiagram
    participant B as Trình duyệt (EventSource)
    participant N as Next (proxy.ts + rewrites)
    participant A as API
    participant D as MySQL
    B->>N: GET /api/chat/stream (cookie, Last-Event-ID?)
    N->>A: chuyển tiếp + x-internal-key, x-client-ip
    A->>D: requireAuth (1 câu: is_active, token_version)
    alt Hết phiên / chưa đăng nhập
        A-->>B: 401 JSON (EventSource đóng) → web gọi /unread xác nhận → mời đăng nhập
    else Hợp lệ
        A-->>B: 200 text/event-stream, retry: 2000
        opt Có Last-Event-ID
            A->>D: tin trong phạm vi từ mốc − 5s (≤ 200)
            A-->>B: event: message … (hoặc ready resume=resync)
        end
        A-->>B: event: ready
        loop mỗi 20s
            A-->>B: : ping
        end
        A-->>B: event: rotate (sau ~90s) và đóng
        B->>N: tự nối lại sau 2s kèm Last-Event-ID
    end
```

### 2.7 Tự kết thúc 24 giờ, xoá 90 ngày, tài khoản demo

Việc này chạy bằng **job trong API**, không dùng `seed-cron`:

- `seed-cron` chỉ chạy trên bản demo (cần `ALLOW_DEMO_SEED`), là seed, mỗi giờ một lần.
- Quy tắc 24 giờ / 90 ngày phải đúng ở mọi môi trường (máy dev, CI, production).

Job `chat.maintenance.ts`:

- Khởi động trong `server.ts`, không ở `app.ts`, để test không tự chạy job.
- `setInterval` mỗi 10 phút, `unref()`, chặn chạy chồng (cờ `running`). Có hàm `runChatMaintenance(now)` để test gọi trực tiếp.

Ba việc mỗi lượt:

1. **Tự kết thúc:** chọn tối đa 200 id `status='OPEN' AND last_message_at < now − 24h`. Từng id chạy một transaction: `FOR UPDATE`, kiểm lại, `UPDATE` đóng với `close_reason='INACTIVE'`, chèn tin `SYSTEM`. Sau commit thì publish. Kèm theo: cuộc mở của khách `is_active = 0` (lưới an toàn cho mục 2.8).
2. **Xoá hẳn:** `DELETE FROM chat_conversations WHERE status='CLOSED' AND closed_at < now − 90 ngày LIMIT 500`, lặp tới khi hết. Tin xoá theo `ON DELETE CASCADE` [Q9].
3. **Demo [Q8]:** khi `DEMO_READONLY_EMAILS` khác rỗng, xoá thêm cuộc đã đóng quá 24 giờ của khách là tài khoản demo (email trong danh sách).

**Đóng lười:** đường gửi tin, `GET start` và `GET chi tiết` cũng tự đóng cuộc quá 24 giờ. Người dùng không phải chờ tới lượt job.

Nhiều instance chạy job cùng lúc vẫn an toàn: mọi câu đều có điều kiện, `FOR UPDATE` kiểm lại, và `DELETE` không gây hại khi chạy lặp.

**Seed (`prisma/seed.ts`, BR-19):**

- Xoá mọi cuộc chat của tài khoản seed (`customer_id IN seed`), trước phần xoá đơn hiện có.
- Tạo mẫu để Hộp thư demo không rỗng:
  - 1 cuộc **đang mở** (`khach2@` ↔ cụm Ánh Dương: tóm tắt, 2 tin của khách, 1 trả lời của `staff@`);
  - 1 cuộc **đã kết thúc** hôm qua của `customer@demo.local`.
- Không tạo cuộc mở cho `customer@demo.local`, để người thử bấm "Gặp nhân viên" là thấy bước chọn cụm.
- Có test đơn vị như các `seed*.test.ts`.

### 2.8 Tích hợp với module có sẵn

- **people – ngừng khách (ADR-0012):** sau khi transaction ngừng khách commit, gọi `closeChatsOfCustomer(userId)`, một `UPDATE` autocommit có điều kiện + chèn tin `SYSTEM` `CUSTOMER_DEACTIVATED`, rồi publish. Gọi **ngoài** transaction để không thêm bảng vào thứ tự khoá đã duyệt. Nếu tiến trình chết giữa chừng thì job ở mục 2.7 đóng bù.
- **Gỡ nhân viên khỏi cụm, ngừng nhân viên:** không cần ghi gì. Quyền đọc lại mỗi request và mỗi sự kiện (mục 2.4). Luồng đang mở của người bị ngừng nhận `session-expired` ở sự kiện kế tiếp, hoặc 401 khi luồng xoay.
- **Ngừng cụm sân [Q12]:** không tạo cuộc mới được. Cuộc đang mở vẫn gửi được tới khi kết thúc.
- **Log:** không log nội dung tin. Body không vào pino-http (đã vậy). `errorHandler` và Sentry không đính kèm body. Thêm test log: gửi tin có chuỗi đánh dấu, log không chứa chuỗi đó.

### 2.9 Postman, OpenAPI

- Postman: thêm thư mục **Live chat** gồm khách (start, tạo, gửi, đọc, typing, kết thúc, lịch sử, unread) và Hộp thư (danh sách, chi tiết, gửi, kết thúc). Thêm request `stream`; Postman hiển thị được SSE.
- `openapi.routes.ts`: khai báo các route mới cùng mã lỗi, `stream` có response `text/event-stream` kèm mô tả sự kiện. Chạy `npm run openapi` để cập nhật `docs/api/openapi.json`.
- `docs/api/README.md`: thêm mục "Real-time (SSE)": cách thử bằng `curl -N --cookie …`, ý nghĩa `rotate`.

## 3. Database

Migration: **`live_chat`**. Thêm 4 enum, 2 bảng. Không sửa bảng cũ ngoài quan hệ ngược trong Prisma (không đổi cột).

| Bảng / cột                                          | Ghi chú                                                                                                                                                                                |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `chat_conversations.customer_id`                    | FK `users`. Index `(customer_id, created_at)` dùng cho đếm 5 cuộc / 24 giờ, lịch sử 30 ngày, và cũng là index của khoá ngoại. `created_at` không đổi nên không vướng bất biến ADR-0012 |
| `venue_id`                                          | FK `venues`. Index **riêng** `(venue_id)` tạo trước, để MySQL dùng cho khoá ngoại (cùng cách với `bookings.court_id`). Sau đó index `(venue_id, status, last_message_at)` cho Hộp thư  |
| `status`                                            | enum `ChatStatus { OPEN, CLOSED }`. Index `(status, last_message_at)` cho Quản lý xem mọi cụm và cho job 24 giờ; index `(status, closed_at)` cho xoá 90 ngày                           |
| `open_customer_id`                                  | `INT NULL`, **UNIQUE**. Bằng `customer_id` khi `OPEN`, `NULL` khi `CLOSED`; MySQL cho nhiều NULL. Giữ quy tắc 1 cuộc mở / khách mà không khoá dòng `users`                             |
| `opened_off_duty`                                   | `BOOLEAN`. Tạo ngoài giờ trực, dùng cho nhãn "Lời nhắn ngoài giờ" (AC-06.2)                                                                                                            |
| `last_message_id`, `last_message_at`                | Tin cuối (INT thường, không FK để tránh vòng khoá ngoại)                                                                                                                               |
| `last_customer_message_id`, `last_staff_message_id` | `INT NULL`, dùng tính "chưa đọc" và "đã xem" mà không đếm lại                                                                                                                          |
| `customer_last_read_id`, `staff_last_read_id`       | `INT DEFAULT 0`. Mốc đã đọc theo **bên** (BR-07)                                                                                                                                       |
| `closed_at`, `close_reason`, `closed_by_id`         | enum `ChatCloseReason { CUSTOMER, STAFF, INACTIVE, CUSTOMER_DEACTIVATED }`. `closed_by_id` là INT thường (ADR-0009)                                                                    |
| `chat_messages.conversation_id`                     | FK, `ON DELETE CASCADE`. Index `(conversation_id, id)` cho phân trang tin và đếm chưa đọc                                                                                              |
| `sender_id`                                         | `INT NULL`, **không FK** (ADR-0009, ADR-0011: ghi tin không xin khoá S `users`). NULL khi là tin `SYSTEM`                                                                              |
| `sender_role`                                       | enum `ChatSenderRole { CUSTOMER, STAFF, ADMIN, SYSTEM }`. Vai trò **lúc gửi**, để nhãn "Quản lý" giữ nguyên                                                                            |
| `kind`                                              | enum `ChatMessageKind { TEXT, SUMMARY, SYSTEM }`                                                                                                                                       |
| `body`                                              | `VARCHAR(1024)` (tin ≤ 1000, tóm tắt ≤ 5×200 + 4). Với `SYSTEM`, cột chứa mã: `CLOSED_BY_CUSTOMER`, `CLOSED_BY_STAFF`, `CLOSED_INACTIVE`, `CUSTOMER_DEACTIVATED`                       |
| `client_msg_id`                                     | `CHAR(36) NULL`. UNIQUE `(sender_id, client_msg_id)` để gửi lại không tạo tin trùng                                                                                                    |
| `created_at`                                        | `DATETIME(3)`. Index `(created_at)` cho bắt kịp `Last-Event-ID`                                                                                                                        |

Tính chưa đọc:

- Khách: đếm tin trong cuộc có `sender_role <> 'CUSTOMER'`, `kind <> 'SUMMARY'` và `id > customer_last_read_id`.
- Huy hiệu "Hộp thư": `COUNT(*)` các cuộc trong phạm vi có `status='OPEN' AND last_customer_message_id > staff_last_read_id`.
- "Đã xem" dưới tin cuối của khách: `staff_last_read_id >= id` của tin đó. Chiều ngược lại tương tự.

```mermaid
erDiagram
    users ||--o{ chat_conversations : "mở (customer_id)"
    venues ||--o{ chat_conversations : "thuộc"
    chat_conversations ||--o{ chat_messages : "gồm (cascade)"
    users ||--o{ staff_venues : "làm ở"
    venues ||--o{ staff_venues : "có"
    chat_conversations {
        int id PK
        int customer_id FK
        int venue_id FK
        enum status "OPEN | CLOSED"
        int open_customer_id UK "NULL khi CLOSED"
        boolean opened_off_duty
        int last_message_id "không FK"
        datetime last_message_at
        int last_customer_message_id
        int last_staff_message_id
        int customer_last_read_id
        int staff_last_read_id
        datetime closed_at
        enum close_reason
        int closed_by_id "không FK"
        datetime created_at
        datetime updated_at
    }
    chat_messages {
        int id PK
        int conversation_id FK
        int sender_id "không FK, NULL = SYSTEM"
        enum sender_role
        enum kind "TEXT | SUMMARY | SYSTEM"
        varchar body "≤ 1024"
        char client_msg_id "UK cùng sender_id"
        datetime created_at
    }
    users {
        int id PK
        enum role
        boolean is_active
        int token_version
    }
    venues {
        int id PK
        char open_time
        char close_time
        boolean is_active
    }
    staff_venues {
        int user_id PK
        int venue_id PK
    }
```

Tên model Prisma: `ChatConversation` (`@@map("chat_conversations")`) và `ChatMessage` (`@@map("chat_messages")`). Cột dùng `@map` snake_case như trên. Thêm comment bất biến vào schema:

- (a) chỉ `modules/chat` ghi hai bảng này;
- (b) ghi tin luôn `FOR UPDATE` dòng cuộc trước;
- (c) không thêm FK từ `sender_id` / `closed_by_id` / `last_message_id`.

## 4. Frontend

| Màn hình                    | Đường dẫn             | Server / Client                                                     | API dùng                                 | Ghi chú                                                                                |
| --------------------------- | --------------------- | ------------------------------------------------------------------- | ---------------------------------------- | -------------------------------------------------------------------------------------- |
| Widget – chế độ "nhân viên" | mọi trang có widget   | Client, chunk tầng 1b                                               | `/api/chat/*`, stream                    | Không phải màn hình chính                                                              |
| Hộp thư – danh sách         | `/staff/inbox`        | Client trong layout `/staff` (đã `noindex`, chặn trong `robots.ts`) | `/api/staff/inbox/conversations`, stream | 4 trạng thái; không phải màn hình chính                                                |
| Hộp thư – một cuộc          | `/staff/inbox/[id]`   | Client                                                              | `…/:id`, `…/messages`, stream            | 375px: màn riêng có nút quay lại; ≥ 1024px: `layout.tsx` hiện 2 cột (danh sách + cuộc) |
| Chính sách bảo mật          | `/chinh-sach-bao-mat` | Server (sẵn có)                                                     | –                                        | Thêm mục "Trò chuyện với nhân viên" (BR-20) [Q10]                                      |

**Figma:** cả hai màn hình **không thuộc 5 màn hình chính** (`docs/process.md`). Roadmap có ghi "Hộp thư nhân viên", nhưng gói Figma Starter đã hết lượt MCP (xem `chat-widget/progress.md`). Đề xuất **bỏ qua Figma**, dựng bằng shadcn/ui theo bảng này (TQ-2).

### 4.1 Widget (giữ ngân sách ADR-0016)

**Tầng 0** (`chat-widget.tsx`, nút nổi):

- Chỉ khi `me.data?.role === "CUSTOMER"` mới `import()` động `live-chat/unread-watcher.ts` (mục tiêu ≤ 3 KB gzip).
- Watcher gọi `GET /api/chat/unread`. Có `conversationId` thì đăng ký `event-stream` (một kết nối / tab). Không có cuộc mở thì **không mở SSE**, vì nhân viên không chủ động mở cuộc được.
- Huy hiệu nhận số: ≥ 10 hiện "9+". `aria-label` đổi thành "Mở trò chuyện, n tin mới" (AC-03.4).
- Người chưa đăng nhập không nạp watcher, không gọi `/api/chat/*`, không mở SSE. Có test bundle (`chat-widget.bundle.test.ts`: tầng 0 không import tĩnh `live-chat`) và test E2E (không có request `/api/chat` khi ẩn danh). Lighthouse `/`, `/venues/[slug]` đo ẩn danh nên không đổi; vẫn đo lại theo ADR-0016.

**Tầng 1** (`chat-panel.tsx`):

- Thêm state `mode: "bot" | "staff"`. Intent `talk-to-staff` đổi từ `kind: "soon"` sang câu theo vai trò:
  - khách chưa đăng nhập: nút "Đăng nhập" (`/login?next=<trang hiện tại>`) (AC-01.1, 01.2);
  - STAFF / ADMIN: nút mở `/staff/inbox` (AC-01.3);
  - CUSTOMER: nút "Gặp nhân viên" chuyển `mode = "staff"`.
- Chế độ staff nạp **lười** `live-chat/components/staff-chat.tsx` (tầng 1b, ngân sách ≤ 20 KB riêng), nên phần riêng của tầng 1 vẫn ≤ 25 KB.
- Header giữ nút "Về Rái Cá" (quay lại bot) và mục "Cuộc trò chuyện trước".

**Về `AnswerSource`:**

- Chat với nhân viên là hội thoại **đẩy** (nhiều người gửi, đã xem, đang gõ). Nó không khớp `reply(question) → BotReply` của `AnswerSource`, vốn là hỏi-đáp một lượt.
- Vì vậy không ép chat nhân viên vào `AnswerSource`. Giữ `AnswerSource` cho bot / AI (bước 24), thêm `ConversationMode` ở khung chat.
- `AnswerSource` chỉ đổi ở chỗ intent `talk-to-staff` trả hành động `{ type: "handoff" }` thay vì `soon`.
- Ghi vào ADR-0017 và cập nhật mục Hệ quả của ADR-0016 (TQ-4).

**Bước bắt đầu (AC-02.1–02.6):**

- `GET /api/chat/start?venueSlug=` lấy slug từ `/venues/[slug]` hoặc từ cụm của `/booking/new`.
- Có `current` thì mở thẳng cuộc đó.
- Không có thì hiện: thẻ cụm chọn sẵn, nút "Đổi cụm" (danh sách `venues`), khung xem trước tóm tắt kèm checkbox "Gửi kèm câu bạn đã hỏi Rái Cá", và dòng giờ trực.
- Tóm tắt lấy từ lịch sử bot trong `sessionStorage`: 5 câu **người dùng** gần nhất, câu menu ghi theo nhãn [Q11].

**Khung chat:**

- Dòng đầu: "Nhân viên <cụm> sẽ trả lời bạn sớm" hoặc "Ngoài giờ trực (06:00–23:00)…" theo `onDuty` của máy chủ. Refetch chi tiết mỗi 5 phút khi khung mở.
- Tài khoản Khách demo: thêm dòng BR-19. Web biết qua cờ `isDemo` trong `GET /api/auth/me` nếu đã có, nếu chưa thì thêm cờ vào `ConversationDto.demoNotice`.
- Tin: `MessageBubble` mới chỉ render **text** (`whitespace-pre-wrap`, không `dangerouslySetInnerHTML`, không tự nhận link) (BR-10, AC-03.6). Giờ format bằng `lib/format.ts`; khác ngày hôm nay thì thêm `dd/MM/yyyy`.
- Ô nhập: `maxLength=1000`, dán dài hơn thì cắt và hiện "Tối đa 1.000 ký tự"; rỗng thì khoá nút Gửi; nhãn "Để lại lời nhắn" khi ngoài giờ.
- Gửi:
  - optimistic, `clientMsgId = crypto.randomUUID()`;
  - lỗi thì hiện "Chưa gửi được" + "Thử lại" (gửi lại **cùng** `clientMsgId`);
  - 429 thì giữ nội dung trong ô nhập;
  - 409 `CHAT_CLOSED` thì hiện "Bắt đầu cuộc mới".
- Đã xem: mở khung và tin cuối hiện trong khung nhìn thì POST `read` (debounce 500 ms).
- Đăng xuất / đổi `owner`: xoá cache TanStack Query `["chat"]` và đóng luồng (BR-14).

### 4.2 Hộp thư `/staff/inbox`

- Nav: thêm mục `{ href: "/staff/inbox", label: "Hộp thư" }` trong `features/auth/nav.ts` và `bottom-nav-items.ts`, có huy hiệu số cuộc chưa đọc.
- `StaffRealtimeProvider` trong `app/staff/layout.tsx` (client, bên trong `AreaGate`):
  - mở `event-stream` trên mọi trang `/staff/*`;
  - giữ `unreadConversations` (khởi tạo từ `/api/staff/inbox/unread`, sau đó cập nhật theo sự kiện);
  - đặt `document.title = "(n) " + title` (AC-06.1).
- Danh sách:
  - mỗi dòng: tên khách, cụm, tin cuối (80 ký tự), giờ, huy hiệu chưa đọc, nhãn "Lời nhắn ngoài giờ" khi `openedOffDuty`;
  - bộ lọc `Đang mở / Đã kết thúc` và cụm (dùng `/api/staff/venues` sẵn có; Quản lý thấy mọi cụm);
  - phân trang 20;
  - sự kiện `message` / `conversation` invalidate trang 1.
- Cuộc:
  - tóm tắt "Đã hỏi Rái Cá" ở đầu;
  - tải thêm tin cũ 30 tin / lần khi cuộn lên (`useInfiniteQuery`, `before`);
  - thẻ khách (họ tên, SĐT `tel:`) và liên kết "Lịch sân hôm nay";
  - mỗi tin của phía nhân viên hiện **tên đầy đủ** + nhãn "Quản lý" nếu `role=ADMIN`;
  - "<tên> đang gõ…" (AC-05.4), "Đã xem", nút "Kết thúc trò chuyện" (hộp xác nhận).
- 4 trạng thái: skeleton, lỗi kèm "Thử lại", rỗng "Chưa có tin nhắn nào từ khách", có dữ liệu. 404 `CHAT_NOT_FOUND` hiện trang rỗng "Không tìm thấy cuộc trò chuyện" (AC-05.6).
- Khách vào `/staff/inbox` thì `AreaGate` chặn như hiện có.

### 4.3 Cấu trúc file web

- `web/src/lib/realtime/event-stream.ts`:
  - singleton mỗi tab, đếm số nơi đăng ký (`subscribe(handler) → unsubscribe`);
  - trạng thái `connecting | open | reconnecting | closed`, backoff, xử lý tab ẩn / hiện;
  - kèm test với `EventSource` giả.
- `web/src/features/live-chat/`:
  - `api.ts` (query key `["chat", …]`);
  - `messages-reducer.ts`: gộp tin theo `id`, thay tin optimistic theo `clientMsgId`, sắp theo `id`;
  - `use-thread.ts`, `use-typing.ts`;
  - `errors.ts`: map `error.code` sang câu tiếng Việt;
  - `unread-watcher.ts`;
  - `components/` (`staff-chat.tsx`, `start-step.tsx`, `message-bubble.tsx`, `composer.tsx`, `inbox-list.tsx`, `inbox-thread.tsx`).
- `web/src/features/legal/pages.ts`: nội dung chính sách mới (lưu 90 ngày, ai xem được, khuyên không gửi mật khẩu / thông tin thanh toán).

## 5. Rủi ro và cách xử lý

| Rủi ro                                                                                            | Cách xử lý                                                                                                                                                                                                              |
| ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Proxy Vercel cắt external rewrite ở **120 giây** và chưa có tài liệu nói có stream hay gom buffer | Xoay luồng 90 giây, heartbeat 20 giây, `no-transform`. **Bắt buộc thử trên Vercel preview** trước khi merge (task FE-11): tin tới ≤ 2 giây, không mất tin qua các lần xoay. Hỏng thì chuyển sang phương án B (ADR-0017) |
| Next tự host (`next start`, E2E) nén / gom buffer, `proxyTimeout` 30 giây                         | `Cache-Control: no-transform` (thư viện compression bỏ qua), heartbeat 20 giây < 30 giây. Test E2E chạy đúng bản build qua rewrite                                                                                      |
| Hai tab cùng tạo cuộc                                                                             | Unique `open_customer_id` + 409 `CHAT_ALREADY_OPEN`. Có test song song                                                                                                                                                  |
| Hai người gửi cùng lúc vào một cuộc gây deadlock                                                  | `FOR UPDATE` dòng cuộc trước khi chèn, `withDeadlockRetry`. Test `Promise.all` 10 tin, đủ 10 tin, không lỗi                                                                                                             |
| Gửi lại sau mất mạng tạo tin trùng                                                                | `clientMsgId` + UNIQUE `(sender_id, client_msg_id)`, trả 200 tin cũ                                                                                                                                                     |
| Mất tin khi nối lại (commit khác thứ tự `id`)                                                     | Bắt kịp theo `created_at − 5s`, web khử trùng theo `id`. Quá 200 tin thì `resync`                                                                                                                                       |
| Nhân viên bị gỡ cụm vẫn nhận sự kiện                                                              | Lọc người nhận bằng SQL **mỗi sự kiện**. Luồng xoay 90 giây chạy lại `requireAuth`. Test                                                                                                                                |
| Lộ chat của khách thật cho người dùng tài khoản demo nhân viên / Quản lý trên bản công khai       | TQ-1: viewer demo chỉ thấy cuộc của khách seed                                                                                                                                                                          |
| SSE làm cạn rate limit chung theo IP                                                              | Trần IP riêng cho request có phiên (mục 2.2), luồng tính theo tài khoản                                                                                                                                                 |
| Deploy lại treo vì `server.close` chờ luồng SSE                                                   | `hub.closeAll()` trước `server.close()`                                                                                                                                                                                 |
| Nhiều instance làm hub không thấy nhau                                                            | Ghi rõ "chạy 1 instance" trong `docs/deploy.md`. Hướng Redis ở ADR-0017                                                                                                                                                 |
| Múi giờ giờ trực (23:15 ngoài giờ, `24:00`)                                                       | Tính ở máy chủ bằng `toVietnamParts` + ADR-0004. Test các mốc 05:59 / 06:00 / 22:59 / 23:00 / `24:00` với `vi.setSystemTime`                                                                                            |
| XSS qua tin nhắn                                                                                  | Chỉ render text. Test chuỗi `<img onerror>` ở cả widget và Hộp thư (AC-03.6)                                                                                                                                            |
| Seed đăng xuất tài khoản demo mỗi giờ (tăng `token_version`)                                      | Sự kiện kế tiếp hoặc lần xoay luồng trả `session-expired`, web mời đăng nhập lại (hành vi giống các trang khác)                                                                                                         |
| Nội dung tin lọt vào log / Sentry                                                                 | Không log body. Test chuỗi đánh dấu (mục 2.8)                                                                                                                                                                           |

## 6. Kế hoạch test

**API (Vitest + Supertest, MySQL thật, `*.int.test.ts`):**

- `chat.scope.int.test.ts`:
  - khách B gọi cuộc của A ở mọi route trả 404 cùng body;
  - nhân viên không được gán cụm trả 404; Quản lý thấy mọi cụm;
  - gỡ `staff_venues` thì request kế tiếp trả 404 (AC-04.4, 05.6, 07.2).
- `chat.create.int.test.ts`:
  - BR-04: cụm gợi ý;
  - 422 cụm ngừng hoạt động; 429 cuộc thứ 6;
  - `Promise.all` 2 lần tạo cho 1 lần 201 và 1 lần 409 `CHAT_ALREADY_OPEN`;
  - `opened_off_duty` theo giờ VN.
- `chat.send.int.test.ts`:
  - kiểm độ dài 1000 / 1001, chỉ khoảng trắng, ký tự điều khiển;
  - idempotent (song song cùng `clientMsgId` chỉ ra 1 tin);
  - 10 tin song song cho đủ 10 tin;
  - 409 `CHAT_CLOSED`; quá 24 giờ thì đóng lười;
  - rate limit 10 / 30 mỗi phút (router hạn mức nhỏ);
  - log không chứa nội dung tin.
- `chat.read.int.test.ts`:
  - mốc `GREATEST`, không vượt `last_message_id`;
  - số chưa đọc của khách và huy hiệu số cuộc.
- `chat.maintenance.int.test.ts`:
  - tự kết thúc 24 giờ kèm tin SYSTEM;
  - xoá 90 ngày (cascade);
  - xoá cuộc demo sau 24 giờ;
  - đóng cuộc của khách bị ngừng.
- `people` (mở rộng): ngừng khách thì cuộc mở của khách đó đóng `CUSTOMER_DEACTIVATED`.
- `chat.stream.int.test.ts`:
  - dựng `app.listen(0)`, đọc luồng bằng `fetch` + parser SSE nhỏ trong `test/sse.ts`;
  - hub nhận tuỳ chọn `rotateMs` / `heartbeatMs` để test chạy nhanh;
  - các ca:
    - 401 khi không có cookie; header `text/event-stream` và `no-transform`;
    - tin tới ≤ 2 giây;
    - nhân viên khác cụm không nhận;
    - gỡ cụm thì sự kiện kế tiếp không tới;
    - tăng `token_version` thì nhận `session-expired`;
    - `Last-Event-ID` bắt kịp đúng tin, không lẫn tin ngoài phạm vi;
    - `resync`;
    - luồng thứ 6 đóng luồng cũ nhất;
    - đóng kết nối thì `hub.size()` về 0;
    - `rotate` rồi đóng;
    - `closeAll`.

**Web (Vitest + Testing Library):**

- `event-stream` (nối lại, backoff, "Đang kết nối lại…" sau 3 giây, tab ẩn);
- `messages-reducer` (khử trùng, optimistic, thử lại cùng id);
- composer (1000 ký tự, dán dài, rỗng);
- render chống XSS;
- huy hiệu "9+" và `aria-label`;
- `talk-to-staff` theo 3 vai trò;
- test bundle tầng 0 (không import tĩnh `live-chat`, watcher chỉ nạp khi `CUSTOMER`).

**E2E Playwright (`web/e2e/live-chat.spec.ts`, 2 context):**

1. Khách (`khach2@`, tự tạo cuộc) mở widget, bấm "Gặp nhân viên", chọn cụm, gửi tin. Nhân viên (`staff@`, đã gán cụm) ở `/staff` thấy huy hiệu "Hộp thư" ≤ 2 giây, mở cuộc, thấy tóm tắt, trả lời. Khách thấy tin và "Đã xem"; hai bên thấy "đang gõ…"; nhân viên kết thúc thì khách thấy dòng kết thúc.
2. Ẩn danh: bấm "Gặp nhân viên" hiện mời đăng nhập, và **không có request `/api/chat/*`** (bắt bằng `page.on("request")`).
3. Mobile 375px: Hộp thư là 2 màn, có nút quay lại.

Toàn bộ chạy qua `next start` + rewrite, nên đây cũng là test SSE không bị gom buffer khi tự host.

**Thủ công trên Vercel preview (bắt buộc trước PR):** mở cuộc 5 phút (≥ 3 lần xoay), kiểm tin ≤ 2 giây, không trùng / mất tin, DevTools thấy luồng nhận từng sự kiện. Ghi kết quả vào `progress.md`.

## 7. Danh sách task

### Backend

- [ ] BE-1 Schema Prisma (4 enum, 2 model, index, comment bất biến) + migration `live_chat` + `prisma generate`.
- [ ] BE-2 `chat.config.ts` (hằng số Q2/Q3/Q7/Q9/Q11) + `chat.schema.ts` + test schema (độ dài, ký tự điều khiển, `strict`).
- [ ] BE-3 `chat.scope.ts` (khách / nhân viên / Quản lý / demo) + hàm giờ trực `isOnDuty(venue, now)` + test đơn vị (mốc giờ, `24:00`).
- [ ] BE-4 `lib/realtime/hub.ts` (thêm / gỡ, giới hạn 5 / tài khoản, 1000 / tiến trình, heartbeat, xoay luồng, backpressure, `closeAll`) + test đơn vị với `res` giả.
- [ ] BE-5 `chat.events.ts` (`publishChat`, 1 câu lọc người nhận, `session-expired`) + test.
- [ ] BE-6 Service + route phía khách: `start`, tạo, chi tiết, tin, gửi (FOR UPDATE, idempotent), đọc, typing, kết thúc, lịch sử 30 ngày, unread + int test.
- [ ] BE-7 Route Hộp thư `/api/staff/inbox/*` (danh sách 20 / trang, chi tiết có SĐT che khi demo, unread số cuộc), gắn trước `staffRouter` + int test phạm vi.
- [ ] BE-8 `GET /api/chat/stream` (header, `Last-Event-ID` bắt kịp, `ready` / `resync`) + `chat.stream.int.test.ts`.
- [ ] BE-9 Rate limit `chat.rateLimit.ts` + mở rộng trần IP cho request có phiên (`withSessionIpLimit`) + test 429.
- [ ] BE-10 `chat.maintenance.ts` (24 giờ, 90 ngày, demo, khách ngừng) khởi động trong `server.ts`; `hub.closeAll()` khi SIGTERM + int test.
- [ ] BE-11 people: đóng chat sau khi ngừng khách + test.
- [ ] BE-12 Seed: xoá chat tài khoản seed, tạo 1 cuộc mở + 1 cuộc đã kết thúc + test seed.
- [ ] BE-13 OpenAPI (`openapi.routes.ts`, `npm run openapi`), Postman thư mục Live chat, `docs/api/README.md` mục SSE, `docs/deploy.md` ghi "1 instance".

### Frontend

- [ ] FE-1 `lib/realtime/event-stream.ts` + test.
- [ ] FE-2 `features/live-chat/api.ts`, `errors.ts`, `messages-reducer.ts` + test.
- [ ] FE-3 Composer, `MessageBubble` (chỉ text), "đang gõ", "đã xem", trạng thái gửi lỗi / thử lại + test.
- [ ] FE-4 Widget: `talk-to-staff` theo vai trò, `mode` bot / staff, chunk tầng 1b `staff-chat.tsx`, bước bắt đầu (cụm gợi ý, đổi cụm, xem trước tóm tắt), dòng giờ trực, dòng cảnh báo demo.
- [ ] FE-5 Widget: "Cuộc trò chuyện trước" (30 ngày, chỉ đọc), kết thúc cuộc, "Bắt đầu cuộc mới".
- [ ] FE-6 Tầng 0: `unread-watcher.ts` (chỉ khi CUSTOMER), huy hiệu "9+", `aria-label` + test bundle; đo kích thước chunk.
- [ ] FE-7 Nav "Hộp thư" + `StaffRealtimeProvider` + tiêu đề tab "(n)".
- [ ] FE-8 `/staff/inbox` danh sách (bộ lọc, phân trang, nhãn ngoài giờ, 4 trạng thái).
- [ ] FE-9 `/staff/inbox/[id]` (tải thêm tin cũ, thẻ khách, liên kết lịch hôm nay, kết thúc), layout 2 cột ≥ 1024px.
- [ ] FE-10 `/chinh-sach-bao-mat` cập nhật (BR-20) + test trang pháp lý.
- [ ] FE-11 E2E `live-chat.spec.ts`; đo lại Lighthouse `/`, `/venues/[slug]` (ẩn danh); thử SSE trên Vercel preview và ghi kết quả.

## 8. Quyết định kiến trúc

[ADR-0017 – Real-time bằng SSE qua rewrite cùng tên miền, hub phát sự kiện trong tiến trình](../../adr/0017-real-time-sse-cung-ten-mien-va-hub-trong-tien-trinh.md). Phương án đã chọn:

- SSE đi qua rewrite cùng tên miền, xoay luồng 90 giây.
- Hub trong tiến trình, lọc quyền mỗi sự kiện.
- Chat nhân viên là chế độ riêng của widget, không đi qua `AnswerSource`.

Phương án B (dự phòng): trình duyệt nối thẳng Railway bằng vé ngắn hạn. Phương án này chỉ dùng nếu thử trên Vercel preview thất bại.

## 9. Câu hỏi mở

**Phụ thuộc câu trả lời của BA (Q1–Q12):** thiết kế theo đề xuất. Nếu đổi:

- Q2: "1 cuộc mỗi cụm" thì unique đổi thành `(open_customer_id, venue_id)`; widget cần chọn cuộc.
- Q3: chỉ đổi hằng số.
- Q4: trang ở `/account` dùng lại `GET /api/chat/conversations`.
- Q5: giấu tên thì bỏ `sender.name` ở DTO phía khách.
- Q6: thêm âm thanh chỉ ở web.
- Q7 / Q9: đổi hằng số.
- Q8 tắt chat cho tài khoản Khách demo: thêm `createDemoReadonlyGuard` vào `POST conversations` / `messages`. Q8 thêm "Quản lý ẩn tin": cần cột `hidden_at` + route mới, **chưa có trong thiết kế này**.
- Q11 kèm câu trả lời của bot: chỉ đổi web, tăng giới hạn `summary`.
- Q12 "Quản lý sẽ trả lời bạn": `GET start` thêm `venues[].hasStaff`.

**Câu hỏi kỹ thuật cho chủ dự án:**

- [ ] **TQ-1 – Tài khoản demo Nhân viên / Quản lý (bảo mật, đề xuất bắt buộc):** trên bản demo công khai ai cũng đăng nhập được `staff@` / `admin@`. Nếu Hộp thư hiện mọi cuộc, người lạ đọc được tin của khách **thật** đã tự đăng ký (BR-17 mới che SĐT). Đề xuất: viewer là demo (`loadDemoViewer`) thì Hộp thư và luồng SSE **chỉ** gồm cuộc của khách seed (`seedUserIds`). Cuộc của khách thật chỉ tài khoản Quản lý không phải demo thấy được. Đồng ý?
- [ ] **TQ-2 – Figma:** Hộp thư không thuộc 5 màn hình chính, Figma Starter đã hết lượt MCP. Đề xuất bỏ bước Figma của chức năng này, frontend dựng theo mục 4. Đồng ý?
- [ ] **TQ-3 – SSE trên Vercel:** chọn phương án A (qua rewrite, xoay 90 giây). Cần thử trên Vercel preview trước khi merge. Nếu proxy Vercel gom buffer thì chuyển phương án B: `POST /api/chat/stream-ticket` trả vé HMAC dùng một lần, hạn 60 giây; `EventSource` nối thẳng `https://<api>.up.railway.app/api/chat/stream?ticket=…`; CORS chỉ cho origin web, không cookie. Phương án B cần thêm biến `NEXT_PUBLIC_REALTIME_URL`; IP lấy từ `req.ip` (`TRUST_PROXY=1`) thay cho `x-client-ip`. Đồng ý thứ tự này?
- [ ] **TQ-4 – Lệch ADR-0016:** ADR-0016 viết "Bước 17 thêm một `AnswerSource` mới". Thiết kế này để chat nhân viên là **chế độ riêng** của widget (lý do ở mục 4.1) và cập nhật Hệ quả của ADR-0016. Đồng ý?
- [ ] **TQ-5 – Một instance:** bước này buộc API Railway chạy **1 replica** cho tới khi có Redis pub/sub. Đồng ý ghi vào `docs/deploy.md`?

> **Chủ dự án duyệt 2026-11-30: theo đề xuất** – Q1–Q12 theo đề xuất BA (Q5: khách thấy tên nhân viên + tên cụm; Q8: không làm tính năng ẩn tin xấu; Q11: chỉ câu hỏi, không kèm câu trả lời bot; Q12: cụm chưa có nhân viên → quản lý trả lời, khách thấy thông báo như thường); TQ-1 viewer demo Nhân viên / Quản lý chỉ thấy cuộc của khách seed (Hộp thư + SSE); TQ-2 bỏ Figma; TQ-3 SSE cùng tên miền trước, vé HMAC nối thẳng Railway chỉ khi thử Vercel preview thất bại; TQ-4 chat nhân viên là chế độ riêng của widget (không phải AnswerSource); TQ-5 API Railway 1 replica.
