# Test case: Chat với nhân viên (live chat)

- **Slug:** `live-chat`
- **Yêu cầu:** [requirements.md](requirements.md) (duyệt 2026-11-30, Q1–Q12 theo đề xuất) · **Thiết kế:** [design.md](design.md) (duyệt 2026-11-30, TQ-1..5 theo đề xuất; [ADR-0017](../../adr/0017-real-time-sse-cung-ten-mien-va-hub-trong-tien-trinh.md))
- **Phạm vi:** API (`api/`: 2 bảng mới, `/api/chat/*`, `/api/staff/inbox/*`, SSE, job dọn dẹp, seed, people) và web (`web/`: widget chế độ nhân viên, `/staff/inbox`, nav, chính sách bảo mật). Không vẽ Figma (TQ-2).
- **Lần chạy gần nhất:** 2026-12-02 (QA chạy test). 292 TC: 271 Pass, 3 chưa tự động hoá / bỏ qua (TC-260 đạt thủ công, TC-272, TC-275; TC-271 bỏ qua do cần `E2E_SLOW=1`), 17 thủ công chờ nghiệm thu + TC-276 (Vercel preview) cho PM / chủ dự án. 0 Fail ở mức sản phẩm; xem mục Bug.

## Quy ước

**Loại test** (ghi đầu cột "Tự động?"):

| Loại | Ý nghĩa | File dự kiến |
| --- | --- | --- |
| **Int** | Vitest + Supertest, MySQL thật, `api/src/modules/chat/*.int.test.ts` (`chat.scope`, `chat.create`, `chat.send`, `chat.read`, `chat.inbox`, `chat.maintenance`, `chat.ratelimit`, `chat.log`); mở rộng `people` và seed | `api/src/modules/chat/`, `api/src/modules/people/` |
| **Unit** | Vitest môi trường `node`, hàm thuần / quét mã nguồn: `chat.schema`, `chat.scope` (giờ trực), `hub`, `events`, `messages-reducer`, `errors`, `chat-widget.bundle.test.ts` | `api/src/**`, `web/src/features/live-chat/`, `web/src/lib/realtime/` |
| **Component** | Vitest + Testing Library `jsdom`, `EventSource` giả, fake timers | `web/src/features/live-chat/components/*.test.tsx`, `web/src/lib/realtime/event-stream.test.ts`, `web/src/features/chat-widget/components/*.test.tsx` |
| **SSE** | Vitest + `app.listen(0)`, đọc luồng bằng `fetch` + parser SSE nhỏ (`api/src/test/sse.ts`); hub nhận `rotateMs` / `heartbeatMs` nhỏ | `api/src/modules/chat/chat.stream.int.test.ts` |
| **E2E** | Playwright (hạ tầng bước 16, `next start` + rewrite, 2 context) | `web/e2e/live-chat.spec.ts` |
| **Thủ công** | Chrome / Firefox / Safari, DevTools, thiết bị thật, NVDA / VoiceOver, axe, Lighthouse, Vercel preview; chủ dự án kiểm khi nghiệm thu | – |

**Mã TC:** `TC-001…`, tên test ghi tiền tố `live-chat TC-0xx`.

**Dữ liệu dùng chung:**
- Tài khoản demo (`docs/api/README.md`, mật khẩu `Demo@12345`): **K1** `customer@demo.local`, **K2** `khach2@demo.local`, **NV** `staff@demo.local`, **QL** `admin@demo.local`. Int test tự tạo thêm: **KA**, **KB** (khách thường), **NV-A** (gán Ánh Dương + Sao Mai), **NV-B** (chỉ Sao Mai), **NV-C** (không gán cụm nào), **KT** (khách tự đăng ký, không thuộc seed).
- Cụm: **Ánh Dương**, **Sao Mai**, **Bình Minh** (NV-A, NV-B không được gán Bình Minh), **Cụm-trống** (chưa gán nhân viên), **Cụm-ngừng** (`is_active = 0`), **Cụm-06-23** (`open 06:00`, `close 23:00`), **Cụm-24** (`close 24:00`, ADR-0004).
- Giờ: `vi.setSystemTime` theo giờ VN (UTC+7). Lệnh `now − 24h`, `now − 90 ngày` dùng `runChatMaintenance(now)` truyền `now`.
- Viewer demo: đặt `DEMO_READONLY_EMAILS=customer@demo.local,khach2@demo.local,staff@demo.local,admin@demo.local`; "cuộc seed" = cuộc có `customer_id` thuộc `seedUserIds`.
- "404 chuẩn" = HTTP 404, body `{ error: { code: "CHAT_NOT_FOUND", message } }` **giống hệt** nhau giữa "không tồn tại" và "ngoài phạm vi".

## Danh sách test case

### A. Phạm vi quyền và xác thực API (US-04, US-05, US-07, BR-02, BR-12, BR-18, TQ-1)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-001 | AC-04.4, BR-12 | KA có cuộc A. KB gọi `GET /conversations/:id`, `GET …/messages`, `POST …/messages`, `POST …/read`, `POST …/typing`, `POST …/close` với id của A | Cả 6 route 404 chuẩn, cùng body với id không tồn tại (999999); DB không đổi (không có tin / mốc đọc / đóng mới) | Int `chat.scope.int.test.ts` | Pass |
| TC-002 | AC-04.4 | KB nghe `GET /api/chat/stream` trong lúc KA nhắn trong cuộc A | KB **không** nhận sự kiện nào của cuộc A (chỉ `ready`, `: ping`) | SSE `chat.stream.int.test.ts` | Pass |
| TC-003 | BR-12 | Gọi mọi route `/api/chat/*` và `/api/staff/inbox/*` (kể cả `stream`) không cookie | 401 `UNAUTHORIZED` JSON; `stream` trả JSON, không phải `text/event-stream`; không route nào trả 2xx | Int `chat.scope.int.test.ts` + SSE | Pass |
| TC-004 | BR-01, BR-12 | NV và QL gọi các route khách (`GET /api/chat/start`, `POST /conversations`, `POST …/messages`, `GET /unread`) | 403 `FORBIDDEN`; không tạo cuộc | Int `chat.scope.int.test.ts` | Pass |
| TC-005 | BR-12 | KA gọi `GET /api/staff/inbox/conversations`, `/unread`, `…/:id`, `POST …/messages`, `…/close` | 403 `FORBIDDEN` cho cả 5 | Int `chat.scope.int.test.ts` | Pass |
| TC-006 | AC-05.1, AC-05.6, BR-02 | NV-A (Ánh Dương + Sao Mai) gọi `GET /inbox/conversations`; DB có cuộc ở Ánh Dương, Sao Mai, Bình Minh, Cụm-trống | Chỉ thấy 2 cụm của mình; không thấy Bình Minh, Cụm-trống | Int `chat.scope.int.test.ts` | Pass |
| TC-007 | AC-05.6 | NV-A gọi chi tiết / tin / gửi tin / read / typing / close của cuộc Bình Minh | 404 chuẩn ở mọi route; không lộ tên khách, SĐT, nội dung | Int `chat.scope.int.test.ts` | Pass |
| TC-008 | AC-05.6 (biên) | NV-A gọi `GET /inbox/conversations?venueId=<Bình Minh>` | 200 danh sách rỗng, **không** 403 / 404, không lộ số lượng | Int `chat.inbox.int.test.ts` | Pass |
| TC-009 | AC-07.1, BR-02 | QL gọi danh sách, không lọc, rồi lọc `venueId` từng cụm; có cuộc ở Cụm-trống | QL thấy mọi cụm kể cả Cụm-trống; lọc đúng cụm | Int `chat.inbox.int.test.ts` | Pass |
| TC-010 | AC-07.2, BR-18 | NV-B đang đọc được cuộc Sao Mai (200). QL gỡ dòng `staff_venues` (NV-B, Sao Mai). NV-B gọi lại chi tiết / tin / gửi tin | Request kế tiếp 404 chuẩn (không cần đăng nhập lại); tin NV-B đã gửi trước đó giữ nguyên `sender.name` | Int `chat.scope.int.test.ts` | Pass |
| TC-011 | AC-07.2, BR-18 | NV-B nghe SSE, bị gỡ khỏi Sao Mai, khách nhắn trong cuộc Sao Mai | NV-B **không** nhận `message` kể từ sự kiện kế tiếp | SSE `chat.stream.int.test.ts` | Pass |
| TC-012 | BR-18, ADR-0012 | QL ngừng tài khoản NV-A (`is_active = 0`) rồi NV-A gọi route Hộp thư bằng cookie cũ | 401 (`SESSION_EXPIRED` hoặc `UNAUTHORIZED`), không đọc / gửi được | Int `chat.scope.int.test.ts` | Pass |
| TC-013 | BR-18, AC-07.2 | NV-A nghe SSE, QL ngừng NV-A, khách nhắn | NV-A nhận `session-expired` rồi luồng đóng; không nhận `message` | SSE `chat.stream.int.test.ts` | Pass |
| TC-014 | AC-03.9, BR-14 | Khách KA có cuộc mở; đổi mật khẩu (tăng `token_version`) rồi gửi tin bằng cookie cũ | 401 `SESSION_EXPIRED`; không có tin mới trong DB | Int `chat.send.int.test.ts` | Pass |
| TC-015 | AC-03.9 | Khách bị ngừng (`is_active = 0`) gửi tin / gọi `start` | 401; không tạo cuộc, không tạo tin | Int `chat.send.int.test.ts` | Pass |
| TC-016 | AC-04.4 (biên) | Gọi `/api/chat/conversations/abc`, `/0`, `/-1`, `/1.5`, `/99999999999` | 400 `BAD_REQUEST` (idParam); không 500, không lộ stack | Int `chat.scope.int.test.ts` | Pass |
| TC-017 | TQ-1, BR-17 | Có `DEMO_READONLY_EMAILS`. NV (demo) gọi danh sách Hộp thư; DB có cuộc của K2 (seed) và cuộc của KT (khách thật, cùng cụm NV được gán) | NV thấy cuộc của K2, **không** thấy cuộc của KT | Int `chat.scope.int.test.ts` | Pass |
| TC-018 | TQ-1 | Như TC-017 nhưng QL demo (`admin@demo.local`) | Chỉ thấy cuộc của khách seed (không thấy KT dù là Quản lý) | Int `chat.scope.int.test.ts` | Pass |
| TC-019 | TQ-1 | NV demo gọi chi tiết / tin / gửi tin / read / typing / close của cuộc KT | 404 chuẩn ở mọi route | Int `chat.scope.int.test.ts` | Pass |
| TC-020 | TQ-1 | NV demo và QL demo nghe SSE; KT nhắn trong cuộc của mình (cụm NV được gán) rồi K2 nhắn | Không nhận sự kiện của KT; nhận sự kiện của K2 | SSE `chat.stream.int.test.ts` | Pass |
| TC-021 | TQ-1 | Huy hiệu `GET /inbox/unread` của NV demo khi KT có tin chưa đọc | Số cuộc **không** tính cuộc của KT (chỉ cuộc seed) | Int `chat.scope.int.test.ts` | Pass |
| TC-022 | TQ-1 (đối chứng) | Không đặt `DEMO_READONLY_EMAILS` (môi trường dev / production thật): NV-A và QL gọi danh sách | Thấy cả cuộc KT; không áp điều kiện demo | Int `chat.scope.int.test.ts` | Pass |
| TC-023 | BR-17 | Có `DEMO_READONLY_EMAILS`: NV demo mở chi tiết cuộc K2 (seed); Quản lý không demo mở cuộc KT | Chi tiết có `customer { name, phone }`, **không** có email; cuộc seed theo quy tắc che SĐT hiện có của `/staff`; Quản lý không demo thấy SĐT thật (xem Câu hỏi 2) | Int `chat.inbox.int.test.ts` | Pass |
| TC-024 | BR-12 | `DTO` phía khách: KA lấy `messages` của cuộc có tin của NV-A | `sender` có `name`, `role`, **không có** `id` của nhân viên; không có `customer.phone`, `email` | Int `chat.scope.int.test.ts` | Pass |
| TC-025 | BR-12 (zod) | Gửi body thừa trường: `{ text, clientMsgId, senderId: 1 }`, `{ venueId, text, clientMsgId, status: "CLOSED" }`, body `typing` có `{ x: 1 }` | 400 `BAD_REQUEST` (schema `strict`); không tạo gì | Int `chat.send.int.test.ts` | Pass |
| TC-026 | BR-12 (mass assignment) | `POST /conversations` có `customerId` của người khác trong body; `POST …/messages` có `sender_role: "ADMIN"` | 400 do `strict`; không có cách giả mạo `customer_id` hay `sender_role` | Int `chat.send.int.test.ts` | Pass |

### B. Tạo cuộc chat, `start`, cụm gợi ý, giờ trực (US-02, BR-03..06)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-027 | AC-02.2, BR-03 | KA `POST /conversations { venueId: Ánh Dương, text, clientMsgId, summary: [3 câu] }` trong giờ trực | 201; `status OPEN`; `open_customer_id = KA`; có đúng 2 tin: 1 `SUMMARY` (3 câu nối `\n`) rồi 1 `TEXT`; `onDuty = true`, `openedOffDuty = false` | Int `chat.create.int.test.ts` | Pass |
| TC-028 | AC-02.2 (biên) | Tạo cuộc không có `summary`; rồi `summary: []` | Chỉ 1 tin `TEXT`, không có tin `SUMMARY` rỗng | Int `chat.create.int.test.ts` | Pass |
| TC-029 | BR-03 (biên) | `summary` 5 câu mỗi câu 200 ký tự; 6 câu; 1 câu 201 ký tự; câu rỗng `""`; câu chỉ khoảng trắng; câu chứa `<img onerror>` | 5×200 → 201 (body ≤ 1024); 6 câu, 201 ký tự, rỗng, khoảng trắng → 400; chuỗi HTML lưu nguyên văn dạng chữ | Unit `chat.schema.test.ts` + Int `chat.create.int.test.ts` | Pass |
| TC-030 | AC-02.3, BR-05 | Cụm-06-23, `vi.setSystemTime` 23:15 giờ VN, KA tạo cuộc | 201; `openedOffDuty = true`; `onDuty = false` trong DTO; cuộc vẫn được tạo | Int `chat.create.int.test.ts` | Pass |
| TC-031 | BR-05 (biên giờ) | `isOnDuty(Cụm-06-23, now)` với 05:59, 06:00, 22:59, 23:00, 23:15 (giờ VN) | 05:59 false; 06:00 true; 22:59 true; 23:00 false; 23:15 false (khoảng nửa mở `[open, close)`, xem Câu hỏi 3) | Unit `chat.scope.test.ts` | Pass |
| TC-032 | BR-05, ADR-0004 | `isOnDuty(Cụm-24, now)` với 00:00, 12:00, 23:59 | Luôn true (`24:00`) | Unit `chat.scope.test.ts` | Pass |
| TC-033 | BR-05 (múi giờ) | Đặt giờ UTC 16:30 (= 23:30 VN) và 23:30 UTC (= 06:30 VN hôm sau) cho Cụm-06-23; máy chủ TZ khác `Asia/Ho_Chi_Minh` | Kết quả theo giờ VN, không theo TZ máy chủ; `onDuty` ở `GET start` khớp | Unit `chat.scope.test.ts` | Pass |
| TC-034 | BR-05 | Request gửi kèm header / trường giả đồng hồ máy khách (vd `x-client-time`, trường `clientNow` trong body) | Bị bỏ qua / 400 do `strict`; `onDuty` theo giờ máy chủ | Int `chat.create.int.test.ts` | Pass |
| TC-035 | AC-02.4, BR-06 | KA đã có cuộc mở. `GET /start` | `current` = cuộc đang mở (cùng id); không cuộc mới | Int `chat.create.int.test.ts` | Pass |
| TC-036 | AC-02.4 (song song 2 tab) | KA (chưa có cuộc mở) `Promise.all` 2 lần `POST /conversations` với `clientMsgId` khác nhau | Đúng **1** × 201, **1** × 409 `CHAT_ALREADY_OPEN` có `details.conversationId` = cuộc vừa tạo; DB có đúng 1 cuộc `OPEN` của KA và tin của request thua **không** tồn tại (rollback) | Int `chat.create.int.test.ts` | Pass |
| TC-037 | BR-06 | Lặp TC-036 với 10 request song song | Đúng 1 × 201, 9 × 409; DB 1 cuộc mở | Int `chat.create.int.test.ts` | Pass |
| TC-038 | BR-06, ADR-0009 | KA có cuộc mở ở Ánh Dương, tạo tiếp cuộc ở Sao Mai (khác cụm) | 409 `CHAT_ALREADY_OPEN` (1 cuộc mở mọi cụm); sau khi đóng cuộc cũ thì tạo được cuộc mới | Int `chat.create.int.test.ts` | Pass |
| TC-039 | AC-02.5, BR-04 | KA tạo cuộc ở Cụm-ngừng; và ở `venueId = 999999` | 422 `CHAT_VENUE_UNAVAILABLE` ở cả hai; không có cuộc nào được tạo; mốc 5 cuộc / 24 giờ không bị tính | Int `chat.create.int.test.ts` | Pass |
| TC-040 | AC-02.5 | `venueId` = `0`, `-1`, `"abc"`, `1.5`, thiếu | 400 `BAD_REQUEST` | Int `chat.create.int.test.ts` | Pass |
| TC-041 | AC-02.6, BR-06 | KA tạo và kết thúc 5 cuộc trong 24 giờ, rồi tạo cuộc thứ 6 | 5 lần đầu 201; lần thứ 6 429 `CHAT_DAILY_LIMIT`; không tạo cuộc | Int `chat.create.int.test.ts` | Pass |
| TC-042 | AC-02.6 (biên) | Cuộc thứ 1 tạo cách đây 24 giờ + 1 giây (`created_at` chỉnh DB), 4 cuộc sau trong 24 giờ; tạo cuộc mới | Cuộc cách 24h+1s không tính → được tạo (201). Với cuộc thứ 1 cách đúng 23h59 thì tính → 429 | Int `chat.create.int.test.ts` | Pass |
| TC-043 | AC-02.6 | Cuộc của KB không tính vào hạn mức của KA | KB tạo cuộc khi KA đã đủ 5 → 201 | Int `chat.create.int.test.ts` | Pass |
| TC-044 | AC-02.6 (thứ tự kiểm) | KA có 1 cuộc mở và đã đủ 5 cuộc / 24 giờ, gọi `POST /conversations` | Theo thiết kế: 429 `CHAT_DAILY_LIMIT` (kiểm trước khi chèn). Ghi nhận hành vi, xem Câu hỏi 4 | Int `chat.create.int.test.ts` | Pass |
| TC-045 | BR-04 | `GET /start?venueSlug=<Sao Mai>` (cụm hoạt động) | `suggestedVenueId` = Sao Mai | Int `chat.create.int.test.ts` | Pass |
| TC-046 | BR-04 | `venueSlug` của Cụm-ngừng / slug không tồn tại; KA có đơn sắp tới ở Bình Minh | Bỏ qua slug; gợi ý theo đơn sắp tới gần nhất (Bình Minh); không lỗi | Int `chat.create.int.test.ts` | Pass |
| TC-047 | BR-04 | KA không có đơn sắp tới, có 2 đơn đã qua (Ánh Dương mới hơn Sao Mai); không có `venueSlug` | `suggestedVenueId` = Ánh Dương | Int `chat.create.int.test.ts` | Pass |
| TC-048 | BR-04 | KA không có đơn nào, không có slug | `suggestedVenueId = null`; `venues` vẫn đủ danh sách | Int `chat.create.int.test.ts` | Pass |
| TC-049 | BR-04 | Đơn `CANCELLED` có nằm trong tính gợi ý? KA chỉ có đơn đã huỷ ở Bình Minh | Không dùng đơn đã huỷ để gợi ý (xem Câu hỏi 5) | Int `chat.create.int.test.ts` | Pass |
| TC-050 | BR-04, US-02 | `GET /start`: `venues` | Chỉ cụm `is_active`, tối đa 50, sắp theo tên; có `openTime`, `closeTime`, `onDuty`; không có Cụm-ngừng | Int `chat.create.int.test.ts` | Pass |
| TC-051 | BR-04 | `GET /start` có `remainingToday` | = 5 − số cuộc tạo trong 24 giờ, không âm | Int `chat.create.int.test.ts` | Pass |
| TC-052 | Q12, BR-18 | Khách tạo cuộc ở Cụm-trống (chưa gán nhân viên) | 201; QL thấy cuộc trong Hộp thư, mọi NV (NV-A, NV-B, NV-C) không thấy | Int `chat.scope.int.test.ts` | Pass |
| TC-053 | Q12, BR-18 | Cuộc đang mở ở Ánh Dương; sau đó Ánh Dương bị ngừng (`is_active = 0`); khách và NV gửi tin tiếp | Cả hai gửi được (201); khách tạo cuộc **mới** vào cụm này bị 422 | Int `chat.send.int.test.ts` | Pass |
| TC-054 | AC-02.2 | Sau commit tạo cuộc | Có 1 sự kiện `conversation created` + `message` cho từng tin tới NV-A, QL; NV-C không nhận | SSE `chat.stream.int.test.ts` | Pass |

### C. Gửi tin, độ dài, idempotent, song song, rate limit (US-03, BR-09..11)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-055 | AC-03.1 | KA gửi `{ text: "Xin chào", clientMsgId }` vào cuộc mở | 201 `MessageDto` có `id`, `kind TEXT`, `sender { name, role CUSTOMER }`, `createdAt` ISO UTC; `last_message_id`, `last_message_at`, `last_customer_message_id` cập nhật | Int `chat.send.int.test.ts` | Pass |
| TC-056 | AC-03.5, BR-09 (biên 1000) | Gửi text đúng 1000, 1001, 999 ký tự | 1000 và 999 → 201; 1001 → 400 `BAD_REQUEST`, không lưu | Int `chat.send.int.test.ts` | Pass |
| TC-057 | BR-09 (UTF-16) | Gửi 500 emoji (mỗi emoji 2 đơn vị UTF-16 = 1000); 501 emoji | 500 emoji → 201; 501 → 400 (đếm `.length` UTF-16) | Unit `chat.schema.test.ts` | Pass |
| TC-058 | AC-03.5 | Gửi `""`, `"   "`, `"\n\n"`, `"\t"`, NBSP (U+00A0) | 400 `BAD_REQUEST`; không lưu (sau trim phải ≥ 1) | Unit `chat.schema.test.ts` + Int `chat.send.int.test.ts` | Pass |
| TC-059 | BR-09 | Gửi `"   Hai   "` rồi `"a" + 1000 khoảng trắng` | Lưu `"Hai"` (trim đầu cuối, giữ khoảng trắng giữa); chuỗi `"a"` + khoảng trắng → `"a"` (độ dài tính **sau** trim) | Unit `chat.schema.test.ts` | Pass |
| TC-060 | BR-09 | Gửi text có `\r\n`, 6 dòng trống liên tiếp, `\n` giữa dòng | `\r` bị bỏ; tối đa 3 dòng trống liên tiếp (gộp bớt); xuống dòng đơn được giữ | Unit `chat.schema.test.ts` | Pass |
| TC-061 | BR-09 | Gửi text chứa ký tự điều khiển `\u0000`, `\u0007`, `\u001b`, `\u007f`, `\u0085` (và `\t`, `\n` hợp lệ) | Ký tự điều khiển bị từ chối 400; `\t`, `\n` được phép | Unit `chat.schema.test.ts` | Pass |
| TC-062 | BR-09 | Gửi `"é"` dạng NFD (e + U+0301) | Lưu dạng NFC (`toNfc`), độ dài đếm sau NFC | Unit `chat.schema.test.ts` | Pass |
| TC-063 | BR-09 | `text` kiểu sai: số, `null`, mảng, object, thiếu | 400 `BAD_REQUEST` | Unit `chat.schema.test.ts` | Pass |
| TC-064 | AC-03.8, BR-11 | `clientMsgId` = `"abc"`, `""`, thiếu, UUID v1, UUID chữ hoa, UUID v4 hợp lệ | Chỉ UUID hợp lệ theo `z.uuid()` qua; còn lại 400 | Unit `chat.schema.test.ts` | Pass |
| TC-065 | AC-03.8, BR-11 | Gửi 2 lần **tuần tự** cùng `clientMsgId` + cùng text | Lần 1: 201; lần 2: 200 trả đúng tin cũ (cùng `id`); DB đúng 1 tin; không publish SSE lần 2 | Int `chat.send.int.test.ts` | Pass |
| TC-066 | AC-03.8 | `Promise.all` 5 request cùng `clientMsgId` cùng cuộc | Đúng 1 tin trong DB; mọi request thành công (1 × 201, còn lại 200) cùng một `id`; không 500, không deadlock | Int `chat.send.int.test.ts` | Pass |
| TC-067 | BR-11 (biên) | Cùng `clientMsgId` nhưng **text khác** (gửi lại sau khi sửa) | Trả tin cũ 200, không tạo tin thứ hai (xem Câu hỏi 6) | Int `chat.send.int.test.ts` | Pass |
| TC-068 | BR-11 (biên) | Hai người khác nhau (khách và NV) dùng cùng `clientMsgId` | Tạo 2 tin riêng (unique theo `(sender_id, client_msg_id)`) | Int `chat.send.int.test.ts` | Pass |
| TC-069 | Rủi ro deadlock | `Promise.all` 10 tin khác `clientMsgId` vào cùng cuộc (khách 5 + NV 5; nâng hạn mức test) | Đủ 10 tin, 10 × 201, không lỗi deadlock / 500, `id` tăng; `last_message_id` = id lớn nhất | Int `chat.send.int.test.ts` | Pass |
| TC-070 | Rủi ro deadlock | 30 tin song song từ khách + NV + QL, đồng thời `read` và `close` | Không 500; kết quả hợp lệ (tin sau close nhận 409 `CHAT_CLOSED`); không dòng mồ côi | Int `chat.send.int.test.ts` | Pass |
| TC-071 | Rủi ro deadlock | Gửi tin song song vào 2 cuộc khác nhau của 2 khách, đồng thời đặt sân (`bookings`) bởi cùng khách | Không deadlock, đặt sân vẫn đúng 409 khi trùng (không đổi thứ tự khoá `courts → …`) | Int `chat.send.int.test.ts` | Pass |
| TC-072 | AC-03.7, BR-09 | Router test hạn mức nhỏ; khách gửi tin thứ 11 trong 1 phút (10 / phút) | 10 tin đầu 201; tin 11 → 429 `TOO_MANY_REQUESTS`, không lưu; message hiển thị "Bạn gửi nhanh quá…" | Int `chat.ratelimit.int.test.ts` | Pass |
| TC-073 | BR-09 | Nhân viên gửi tin thứ 30 và 31 trong 1 phút (30 / phút) | Tin 30 → 201; tin 31 → 429; khách vẫn gửi bình thường (đếm theo tài khoản) | Int `chat.ratelimit.int.test.ts` | Pass |
| TC-074 | BR-09 | Hai khách KA, KB cùng IP; KA gửi quá hạn mức | KB không bị ảnh hưởng (khoá `chat:send:user:<id>`) | Int `chat.ratelimit.int.test.ts` | Pass |
| TC-075 | BR-09 (biên) | `POST /conversations` (tin đầu) có tính vào hạn mức 10 tin / phút của `chatSendLimiter` không | Có tính chung với `POST messages` (theo thiết kế); ghi nhận hành vi (xem Câu hỏi 7) | Int `chat.ratelimit.int.test.ts` | Pass |
| TC-076 | BR-09 | Sau khi hết cửa sổ 1 phút (`vi.advanceTimersByTime(60_000)` hoặc cửa sổ nhỏ trong router test) | Gửi lại được 201 | Int `chat.ratelimit.int.test.ts` | Pass |
| TC-077 | Rate limit typing | 31 request `typing` trong 1 phút (hạn mức 30) | Request 31 → 429; không ghi DB | Int `chat.ratelimit.int.test.ts` | Pass |
| TC-078 | Rate limit stream | 21 lần `GET /stream` trong 1 phút (hạn mức 20) | Lần 21 → 429, không mở luồng | Int `chat.ratelimit.int.test.ts` | Pass |
| TC-079 | Trần IP (BR-12, 2.2) | 400 request `GET /api/chat/unread` có JWT hợp lệ từ cùng 1 IP trong 15 phút; rồi 400 request `/api/health` không JWT | Request có phiên được tính theo trần 3000 / IP (200 hết); request không phiên vẫn theo mức chung 300 / IP (chặn đúng) | Int `chat.ratelimit.int.test.ts` | Pass |
| TC-080 | AC-04.5, BR-06 | Gửi tin vào cuộc đã `CLOSED` (khách và NV) | 409 `CHAT_CLOSED`; tin **không** được lưu; `typing`, `close` lần 2 cũng 409 | Int `chat.send.int.test.ts` | Pass |
| TC-081 | AC-04.5 (2 tab) | Tab 1 `close`, tab 2 `POST messages` gần như cùng lúc (`Promise.all`) | Đúng 1 trong 2 thứ tự hợp lệ: tin lưu trước khi đóng, hoặc 409; không bao giờ có tin sau thời điểm `closed_at` | Int `chat.send.int.test.ts` | Pass |
| TC-082 | AC-04.2, BR-06 | Cuộc `OPEN` có `last_message_at` cách 24h + 1 phút; khách gửi tin | 409 `CHAT_CLOSED`; cuộc được đóng lười (`INACTIVE`, tin `SYSTEM` `CLOSED_INACTIVE`, `open_customer_id = NULL`); tin mới không lưu | Int `chat.send.int.test.ts` | Pass |
| TC-083 | AC-04.2 (biên) | Cuộc có tin cuối cách 23h59: gửi tin; cách 24h01: gửi tin | 23h59 → 201 (cuộc còn mở, đồng hồ tính lại); 24h01 → 409 | Int `chat.send.int.test.ts` | Pass |
| TC-084 | BR-06 | Tin cuối do **nhân viên** gửi cách 25 giờ | Vẫn tự kết thúc (tính từ tin cuối của bất kỳ bên nào) | Int `chat.maintenance.int.test.ts` | Pass |
| TC-085 | AC-03.6, BR-10 | Gửi `<img src=x onerror=alert(1)>` và `https://lua-dao.example` qua API, rồi đọc lại bằng khách và NV | Lưu và trả nguyên văn (không escape / không sửa); API không trả HTML | Int `chat.send.int.test.ts` | Pass |
| TC-086 | BR-10 | Gửi `"<script>alert(1)</script>"`, `"'; DROP TABLE chat_messages; --"`, `"' OR 1=1 --"` | Lưu nguyên văn, bảng còn nguyên (Prisma tham số hoá); đọc lại giống hệt | Int `chat.send.int.test.ts` | Pass |
| TC-087 | BR-10 | Body gửi tin có `kind: "SYSTEM"`, `attachments`, `imageUrl` | 400 (`strict`); chỉ có text | Int `chat.send.int.test.ts` | Pass |
| TC-088 | BR-09 | Tin của STAFF / ADMIN: `sender_role` lưu theo vai trò lúc gửi (STAFF / ADMIN); sau đó đổi vai trò người đó | Tin cũ vẫn mang nhãn vai trò lúc gửi | Int `chat.send.int.test.ts` | Pass |
| TC-089 | AC-05.4, BR-08 | NV-A và NV-B cùng trả lời một cuộc Sao Mai | Cả hai 201; không có bước nhận cuộc (claim); DTO phía NV thấy `sender.name` đầy đủ từng người | Int `chat.send.int.test.ts` | Pass |
| TC-090 | AC-07.1, BR-08 | QL gửi tin vào cuộc ở cụm chưa gán nhân viên | 201; `sender_role = ADMIN`; DTO phía khách `sender.role = ADMIN` (web ghép "– Quản lý") | Int `chat.send.int.test.ts` | Pass |
| TC-091 | Sau commit (ADR-0014) | Mô phỏng `publishChat` ném lỗi / hub lỗi khi gửi tin | Request vẫn 201, tin đã lưu; lỗi publish không làm hỏng response; không publish khi transaction rollback (vd 409) | Unit `chat.events.test.ts` + Int `chat.send.int.test.ts` | Pass |

### D. Đọc, chưa đọc, "đã xem", "đang gõ" (US-03, US-06, BR-07, BR-13)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-092 | AC-03.4 | NV gửi 3 tin vào cuộc của KA; KA gọi `GET /api/chat/unread` | `{ conversationId, count: 3 }`; tin `SUMMARY` và tin của chính khách không tính | Int `chat.read.int.test.ts` | Pass |
| TC-093 | AC-03.4 | KA không có cuộc mở | `{ conversationId: null, count: 0 }` | Int `chat.read.int.test.ts` | Pass |
| TC-094 | AC-03.4 | KA `POST …/read { upToId: <id tin cuối> }` | 204; `unread` về 0; `customer_last_read_id` = upToId | Int `chat.read.int.test.ts` | Pass |
| TC-095 | AC-03.3 | `read` với `upToId` nhỏ hơn mốc hiện tại | 204 nhưng mốc **không** giảm (`GREATEST`); không publish `read` | Int `chat.read.int.test.ts` | Pass |
| TC-096 | AC-03.3 (biên) | `read` với `upToId` lớn hơn `last_message_id` (vd 9999999) | Mốc bị chặn trên bằng `last_message_id`, không đẩy lên tin chưa có | Int `chat.read.int.test.ts` | Pass |
| TC-097 | AC-03.3 | `upToId` = `0`, `-1`, `"x"`, thiếu | 400 `BAD_REQUEST` | Int `chat.read.int.test.ts` | Pass |
| TC-098 | AC-03.3 | `read` của chính khách vào cuộc của người khác | 404 chuẩn (đã có TC-001); mốc của cuộc đó không đổi | Int `chat.read.int.test.ts` | Pass |
| TC-099 | AC-03.3, BR-07 | NV-A `POST /inbox/…/read`; NV-B (cùng cụm) đang xem | `staff_last_read_id` chung cho phía nhân viên; khách thấy "Đã xem" (`staffLastReadId >= id` tin cuối của khách) | Int `chat.read.int.test.ts` | Pass |
| TC-100 | AC-03.3 | Khách gửi tin 2 khi NV mới đọc tới tin 1 | `staffLastReadId < id tin 2` → tin 2 chưa "Đã xem"; tin 1 đã xem | Int `chat.read.int.test.ts` | Pass |
| TC-101 | AC-03.3 | `read` làm mốc thực sự tăng | Publish đúng 1 sự kiện `read` `{ conversationId, side, upToId }` tới bên kia; mốc không tăng thì không publish | SSE `chat.stream.int.test.ts` | Pass |
| TC-102 | BR-07 (người gửi) | Người gửi tin | Mốc đọc phía người gửi tự đẩy tới tin của chính mình (coi như đã đọc); khách gửi xong thì `unread` phía khách vẫn 0 | Int `chat.read.int.test.ts` | Pass |
| TC-103 | AC-06.1, BR-13 | NV-A: 3 cuộc có tin khách chưa đọc (cuộc 1 có 5 tin, cuộc 2 có 1, cuộc 3 có 2); `GET /inbox/unread` | `{ conversations: 3 }` (đếm **cuộc**, không đếm tin); đọc cuộc 1 → 2 | Int `chat.read.int.test.ts` | Pass |
| TC-104 | AC-06.1 | Chỉ tin của **nhân viên** (khách chưa trả lời); cuộc `CLOSED` còn tin chưa đọc | Không tính vào huy hiệu (chỉ `OPEN` và `last_customer_message_id > staff_last_read_id`) | Int `chat.read.int.test.ts` | Pass |
| TC-105 | AC-06.1, BR-02 | `GET /inbox/unread` của NV-A khi có tin chưa đọc ở Bình Minh | Không tính cuộc ngoài phạm vi; QL tính mọi cụm | Int `chat.read.int.test.ts` | Pass |
| TC-106 | AC-05.1 | Dòng danh sách Hộp thư: `unread` | = số tin của **khách** có `id > staff_last_read_id`; sau `read` thì 0 | Int `chat.inbox.int.test.ts` | Pass |
| TC-107 | AC-03.2, BR-07 | KA `POST …/typing {}` cuộc mở | 204, **không có** INSERT / UPDATE nào (đếm câu SQL ghi bằng spy Prisma `$on("query")` hoặc so sánh `updated_at`, số dòng); NV của cụm nhận sự kiện `typing` | Int `chat.read.int.test.ts` + SSE | Pass |
| TC-108 | AC-03.2 | `typing` phía khách: payload sự kiện cho nhân viên | `{ side: "customer", name: <tên khách> }`; phía nhân viên → khách: `name = null` | SSE `chat.stream.int.test.ts` | Pass |
| TC-109 | AC-05.4 | NV-A gõ, NV-B (cùng cuộc) nhận `typing` với `name` của NV-A; NV-A **không** nhận chính mình qua cùng người gửi (hoặc web bỏ qua) | NV-B nhận tên NV-A; khách nhận `name = null` | SSE `chat.stream.int.test.ts` | Pass |
| TC-110 | AC-03.2 (chống spam) | KA gọi `typing` 2 lần cách nhau < 2 giây | Lần 2 trả 204 nhưng **không** publish thêm (Map trong bộ nhớ); sau 2 giây publish lại | Int `chat.read.int.test.ts` + SSE | Pass |
| TC-111 | AC-03.2 (không có quyền) | `typing` của khách khác, cuộc đã `CLOSED`, NV ngoài cụm | 404 chuẩn / 409 `CHAT_CLOSED`; không publish | Int `chat.read.int.test.ts` | Pass |
| TC-112 | BR-07 | Body `typing` khác `{}` (vd `{ typing: true }`) | 400 (`strict({})`) | Int `chat.read.int.test.ts` | Pass |
| TC-113 | BR-07, BR-16 | `GET …/messages` mặc định; `?limit=30`, `?limit=51`, `?limit=0`, `?limit=abc`; `?before=<id>`; `?before=-1` | Mặc định 30 tin mới nhất, sắp xuất theo `id`; `limit` 1–50, ngoài khoảng 400; `before` trả tin cũ hơn id đó; `before` sai 400 | Int `chat.read.int.test.ts` | Pass |
| TC-114 | BR-16 (biên) | Cuộc có đúng 30, 31, 61 tin: tải lần 1 và lần 2 (`before`) | 30 → hết (không còn trang sau); 31 → trang 2 còn 1 tin; 61 → 30 + 30 + 1; không trùng / thiếu tin giữa các trang | Int `chat.read.int.test.ts` | Pass |
| TC-115 | AC-05.2 | Chi tiết Hộp thư của cuộc | Có `venue.slug`, `customer { name, phone }`, tin `SUMMARY` hiện ở đầu (nhãn "Đã hỏi Rái Cá" do web ghép) | Int `chat.inbox.int.test.ts` | Pass |

### E. Hộp thư: danh sách, lọc, phân trang (US-05, US-06, US-07, BR-16)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-116 | AC-05.1 | 25 cuộc `OPEN`; `GET /inbox/conversations` trang 1 và 2 | 20 + 5; sắp `last_message_at DESC, id DESC`; không trùng giữa các trang; có tổng / `hasMore` theo quy ước `clampPage` | Int `chat.inbox.int.test.ts` | Pass |
| TC-117 | AC-05.1 (biên) | `page=0`, `page=-1`, `page=abc`, `page=999999`, `status=XYZ` | `page` sai → 400 hoặc clamp theo `clampPage` (thống nhất với các list khác); `page` quá lớn → 200 danh sách rỗng; `status` lạ → 400 | Int `chat.inbox.int.test.ts` | Pass |
| TC-118 | AC-05.1 | `?status=CLOSED` và mặc định (không tham số) | Mặc định `OPEN`; `CLOSED` chỉ cuộc đã kết thúc | Int `chat.inbox.int.test.ts` | Pass |
| TC-119 | AC-05.1 | Dòng danh sách có `lastMessage.text` dài 1000 ký tự | Cắt còn 80 ký tự; `lastMessage` đúng tin cuối (kể cả tin của NV); `customer { id, name }`, **không có** `phone` ở danh sách | Int `chat.inbox.int.test.ts` | Pass |
| TC-120 | AC-06.2 | 3 lời nhắn ngoài giờ (`opened_off_duty = true`) tạo đêm qua; mở danh sách 06:00 | 3 cuộc nằm đầu (do `last_message_at` mới nhất / đúng thứ tự); mỗi dòng có `openedOffDuty = true` | Int `chat.inbox.int.test.ts` | Pass |
| TC-121 | AC-05.1, BR-06 | Cuộc có tin mới nhất nằm trên cùng sau khi khách nhắn thêm | Thứ tự cập nhật theo `last_message_at` | Int `chat.inbox.int.test.ts` | Pass |
| TC-122 | AC-07.3 | Khách bị ngừng qua `people` (transaction ngừng khách commit) | Cuộc mở của khách `CLOSED`, `close_reason = CUSTOMER_DEACTIVATED`, tin `SYSTEM` `CUSTOMER_DEACTIVATED`; `open_customer_id = NULL`; NV đọc được tin cũ, gửi tin mới → 409 `CHAT_CLOSED` | Int `people.int.test.ts` (mở rộng) | Pass |
| TC-123 | AC-07.3 | Ngừng khách **không** có cuộc mở; khách có 3 cuộc đã đóng | Không lỗi; cuộc đã đóng không đổi | Int `people.int.test.ts` | Pass |
| TC-124 | AC-07.3, 2.8 | Mô phỏng tiến trình chết sau commit ngừng khách (không gọi `closeChatsOfCustomer`); chạy `runChatMaintenance` | Job đóng bù cuộc mở của khách `is_active = 0` | Int `chat.maintenance.int.test.ts` | Pass |
| TC-125 | AC-07.3 | NV đang nghe SSE khi khách bị ngừng | Nhận `conversation closed` với `closeReason = CUSTOMER_DEACTIVATED` | SSE `chat.stream.int.test.ts` | Pass |
| TC-126 | AC-04.1 | Khách `POST …/close`; `closed_by_id`, `close_reason = CUSTOMER`; tin `SYSTEM` `CLOSED_BY_CUSTOMER` | 200 `ConversationDto` `CLOSED`; `open_customer_id = NULL` (khách mở cuộc mới được ngay); NV nhận `conversation closed` | Int `chat.send.int.test.ts` + SSE | Pass |
| TC-127 | AC-05.5 | NV `POST /inbox/…/close` (NV-A và QL) | `close_reason = STAFF`; tin `CLOSED_BY_STAFF`; khách nhận sự kiện; khách tạo được cuộc mới | Int `chat.send.int.test.ts` | Pass |
| TC-128 | AC-05.5 | `close` lần 2; `close` đồng thời 2 request | Lần sau 409 `CHAT_CLOSED`; song song: đúng 1 × 200, 1 × 409; đúng 1 tin `SYSTEM` | Int `chat.send.int.test.ts` | Pass |
| TC-129 | AC-04.3, BR-15 | KA có 4 cuộc đã kết thúc: 5 ngày, 29 ngày, 31 ngày trước và 1 cuộc đang mở; `GET /api/chat/conversations` | Trả 2 cuộc (5 và 29 ngày), mới nhất trước; không có cuộc mở, không có cuộc 31 ngày; mỗi cuộc có cụm, ngày, tin cuối | Int `chat.read.int.test.ts` | Pass |
| TC-130 | AC-04.3 (phân trang) | KA có 45 cuộc đã đóng trong 30 ngày; phân trang con trỏ `cursor` 20 / lần | 20 + 20 + 5; không trùng; `cursor` sai (`-1`, `abc`) → 400 | Int `chat.read.int.test.ts` | Pass |
| TC-131 | AC-04.3 | Khách mở cuộc đã kết thúc của mình (GET chi tiết, tin); gửi tin vào đó | Đọc được; gửi → 409 `CHAT_CLOSED` | Int `chat.read.int.test.ts` | Pass |
| TC-132 | AC-04.4 | KB gọi `GET /conversations` | Chỉ thấy cuộc của KB, không lẫn của KA | Int `chat.scope.int.test.ts` | Pass |

### F. Tự kết thúc 24 giờ, xoá 90 ngày, dọn chat demo, seed (BR-06, BR-15, BR-19)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-133 | AC-04.2 | `runChatMaintenance(now)`: cuộc `OPEN` có tin cuối cách 24h01 và cuộc cách 23h59 | Cuộc 24h01 → `CLOSED`, `INACTIVE`, tin `SYSTEM` `CLOSED_INACTIVE`, `open_customer_id = NULL`; cuộc 23h59 vẫn `OPEN` | Int `chat.maintenance.int.test.ts` | Pass |
| TC-134 | AC-04.2 | 250 cuộc quá 24 giờ | Mỗi lượt xử lý tối đa 200; lượt kế tiếp xử lý hết; không cuộc nào bị xử lý 2 lần (không có 2 tin `SYSTEM`) | Int `chat.maintenance.int.test.ts` | Pass |
| TC-135 | AC-04.2 | Chạy job hai lần liên tiếp / hai lượt song song (nhiều instance) | Idempotent: mỗi cuộc đúng 1 tin `SYSTEM`; không lỗi | Int `chat.maintenance.int.test.ts` | Pass |
| TC-136 | AC-04.2 (race) | Khách gửi tin đúng lúc job đóng cuộc ở mốc 24 giờ | Hoặc tin được lưu và cuộc còn mở, hoặc cuộc đóng và tin 409; không có trạng thái nửa vời | Int `chat.maintenance.int.test.ts` | Pass |
| TC-137 | AC-04.2 | Sau khi tự đóng: SSE người trong cuộc | Nhận `conversation closed` `closeReason = INACTIVE` | SSE `chat.stream.int.test.ts` | Pass |
| TC-138 | BR-15, Q9 | Cuộc `CLOSED` có `closed_at` cách 91 ngày, 89 ngày và cuộc `OPEN` cũ 100 ngày (tin cuối cũ) | Cuộc 91 ngày bị `DELETE` kèm toàn bộ tin (`ON DELETE CASCADE`, không để mồ côi trong `chat_messages`); cuộc 89 ngày còn; cuộc `OPEN` không bị xoá (chỉ đóng) | Int `chat.maintenance.int.test.ts` | Pass |
| TC-139 | BR-15 | 1200 cuộc đủ điều kiện xoá | Xoá theo lô 500, lặp tới khi hết; không lỗi timeout | Int `chat.maintenance.int.test.ts` | Pass |
| TC-140 | BR-19, Q8 | `DEMO_READONLY_EMAILS` có K1; cuộc `CLOSED` của K1 đóng cách 25 giờ và 23 giờ; cuộc đóng 25 giờ của KT (khách thật) | Cuộc K1 25 giờ bị xoá; 23 giờ còn; cuộc KT **không** bị xoá | Int `chat.maintenance.int.test.ts` | Pass |
| TC-141 | BR-19 | Không đặt `DEMO_READONLY_EMAILS` | Bước xoá demo không chạy; cuộc K1 giữ theo quy tắc 90 ngày | Int `chat.maintenance.int.test.ts` | Pass |
| TC-142 | BR-19, 2.7 | Chạy seed (`npm run db:seed`) khi có cuộc chat cũ của tài khoản seed (K1, K2) và 1 cuộc của KT | Cuộc của tài khoản seed bị xoá rồi tạo lại mẫu; cuộc của KT **còn nguyên**; seed chạy lặp lại không lỗi (idempotent), không vi phạm unique `open_customer_id` | Int `seed.chat.int.test.ts` | Pass |
| TC-143 | BR-19, 2.7 | Sau seed: nội dung mẫu | Đúng 1 cuộc **đang mở** K2 ↔ Ánh Dương (tóm tắt, 2 tin của K2, 1 trả lời của `staff@`) và 1 cuộc **đã kết thúc** hôm qua của K1; K1 **không** có cuộc mở | Int `seed.chat.int.test.ts` | Pass |
| TC-144 | BR-19 | NV demo mở Hộp thư sau seed | Thấy cuộc mở của K2 (Hộp thư không rỗng) | Int `seed.chat.int.test.ts` | Pass |
| TC-145 | 2.7 | Khởi động job trong `server.ts`, không ở `app.ts` | Import `app.ts` trong test không tạo `setInterval`; `setInterval` có `unref()`; cờ `running` chặn chạy chồng (gọi 2 lần song song chỉ 1 lần thực thi) | Unit `chat.maintenance.test.ts` | Pass |
| TC-146 | 2.7 | `hub.closeAll()` khi SIGTERM | Gửi `rotate` cho mọi luồng **trước** `server.close()`; `server.close` hoàn tất < 2 giây dù có luồng SSE đang mở | SSE `chat.stream.int.test.ts` | Pass |

### G. SSE `/api/chat/stream` (US-03, US-05, US-06, BR-07, BR-11, BR-12, BR-14, ADR-0017)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-147 | BR-12 | `GET /stream` không cookie | 401 JSON `{ error: { code: "UNAUTHORIZED" } }`, không `text/event-stream`, hub không thêm client | SSE `chat.stream.int.test.ts` | Pass |
| TC-148 | BR-14 | `GET /stream` cookie hết hạn / `token_version` cũ / tài khoản ngừng | 401 `SESSION_EXPIRED` JSON; không mở luồng | SSE `chat.stream.int.test.ts` | Pass |
| TC-149 | 2.3 | `GET /stream` hợp lệ: header | 200; `Content-Type: text/event-stream; charset=utf-8`; `Cache-Control: no-store, no-transform`; `X-Accel-Buffering: no`; `Connection: keep-alive`; **không** có `Content-Encoding` (không nén) kể cả khi gửi `Accept-Encoding: gzip` | SSE `chat.stream.int.test.ts` | Pass |
| TC-150 | 2.3 | Nội dung đầu luồng | Có `retry: 2000` và sự kiện `ready` có `serverTime` ISO, `resume: "ok"`; **không** gửi tin cũ khi không có `Last-Event-ID` | SSE `chat.stream.int.test.ts` | Pass |
| TC-151 | AC-03.1, BR-07 | KA nghe; NV-A gửi tin; đo thời gian từ khi 201 tới khi nhận `event: message` | Nhận trong ≤ 2 giây (thực tế ≪ 1 giây); `id:` của sự kiện = `chat_messages.id`; `data` là `MessageDto` + `venueId` | SSE `chat.stream.int.test.ts` | Pass |
| TC-152 | AC-03.1 | NV-A nghe; KA gửi tin | NV-A, NV-B (cùng cụm) và QL nhận; NV-C (không gán) và NV khác cụm **không** nhận | SSE `chat.stream.int.test.ts` | Pass |
| TC-153 | 2.4 | Người gửi mở 2 tab (2 luồng) | Cả 2 luồng của người gửi nhận `message` của chính mình (đồng bộ giữa các tab) | SSE `chat.stream.int.test.ts` | Pass |
| TC-154 | 2.3 | Chỉ `message` có `id:`; `read`, `typing`, `conversation`, `rotate`, `session-expired` không có `id:` | Đúng như thiết kế (kiểm bằng parser) | SSE `chat.stream.int.test.ts` | Pass |
| TC-155 | 2.3, rủi ro proxy | `heartbeatMs = 50`: chờ 300 ms | Nhận ≥ 3 dòng comment `: ping`; (cấu hình mặc định = 20 giây, kiểm bằng hằng số `HEARTBEAT_MS = 20_000`) | SSE `chat.stream.int.test.ts` + Unit `hub.test.ts` | Pass |
| TC-156 | 2.3 | `rotateMs = 200` (±jitter): chờ | Nhận `event: rotate` rồi máy chủ đóng; mặc định 90 giây ± 10 giây (kiểm hằng số và độ lệch nằm trong [80, 100] giây qua `Math.random` tiêm) | SSE `chat.stream.int.test.ts` + Unit `hub.test.ts` | Pass |
| TC-157 | BR-11, 2.3 | Gửi 3 tin (id 101, 102, 103) khi khách ngắt; nối lại `Last-Event-ID: 100` | Nhận bù đúng 101, 102, 103 theo thứ tự `id`, không lặp, sau đó `ready` `resume: "ok"` | SSE `chat.stream.int.test.ts` | Pass |
| TC-158 | BR-11, BR-12 | Như TC-157 nhưng DB còn tin của **cuộc khác** (KB, cụm khác) có `created_at` trong khoảng bắt kịp | Chỉ nhận tin trong phạm vi người xem (tin KB không lọt vào luồng KA; NV khác cụm không nhận tin ngoài cụm) | SSE `chat.stream.int.test.ts` | Pass |
| TC-159 | 2.3 | Bắt kịp với mốc lùi 5 giây | Tin có `created_at` ≥ mốc − 5 giây nhưng `id` nhỏ hơn mốc (commit khác thứ tự) vẫn được gửi bù; web khử trùng theo `id` | SSE `chat.stream.int.test.ts` | Pass |
| TC-160 | 2.3 | Bắt kịp > 200 tin | `ready` `resume: "resync"`, tối đa 200 tin gửi (hoặc không gửi tin nào theo thiết kế; web invalidate mọi query chat) | SSE `chat.stream.int.test.ts` | Pass |
| TC-161 | 2.3 | `Last-Event-ID` trỏ tới tin đã bị xoá (cuộc quá 90 ngày) | `resync` | SSE `chat.stream.int.test.ts` | Pass |
| TC-162 | 2.3 (biên) | `Last-Event-ID` = `abc`, `0`, `-5`, `1.5`, rất lớn (`99999999999`), rỗng | Không 500; coi như không có header (hoặc `resync`); luồng vẫn mở | SSE `chat.stream.int.test.ts` | Pass |
| TC-163 | AC-04.4, BR-12 | Khách KB gửi `Last-Event-ID` = id tin của KA | Không nhận bất kỳ tin nào của KA (mốc chỉ dùng tìm `created_at`; lọc theo phạm vi KB) | SSE `chat.stream.int.test.ts` | Pass |
| TC-164 | 2.3 | Cùng 1 tài khoản mở 5 luồng, rồi luồng thứ 6 | 5 luồng đầu tồn tại; khi mở thứ 6 luồng **cũ nhất** nhận `rotate` rồi đóng; `hub.size()` vẫn 5; tài khoản khác không bị ảnh hưởng | SSE `chat.stream.int.test.ts` | Pass |
| TC-165 | 2.3 | Đủ `CHAT_MAX_STREAMS` (đặt 3 trong test) luồng của nhiều tài khoản; luồng kế | 503 `SERVER_BUSY`; sau khi đóng 1 luồng thì mở được lại | SSE `chat.stream.int.test.ts` | Pass |
| TC-166 | 2.3 | Client ngắt kết nối giữa chừng (`controller.abort()`) | `hub.size()` về 0; timer heartbeat và timer xoay bị xoá (không còn handle, `process._getActiveHandles` / spy `clearInterval` được gọi); không `res.write` sau khi đóng (không lỗi `ERR_STREAM_WRITE_AFTER_END`) | SSE `chat.stream.int.test.ts` + Unit `hub.test.ts` | Pass |
| TC-167 | 2.3 (client chậm) | `res.write` trả `false` và buffer vượt 64 KB (res giả) | Hub ngắt client đó; client khác không ảnh hưởng | Unit `hub.test.ts` | Pass |
| TC-168 | BR-14, 2.4 | Tăng `token_version` của KA (đổi mật khẩu / seed đăng xuất) khi luồng đang mở, rồi có sự kiện kế tiếp | KA nhận `event: session-expired` rồi luồng đóng; không nhận `message` | SSE `chat.stream.int.test.ts` | Pass |
| TC-169 | BR-14 | Luồng đang mở, tài khoản bị ngừng; luồng xoay sau ≤ 100 giây, web nối lại | Lần nối lại bị 401 (`requireAuth` chạy lại) | SSE `chat.stream.int.test.ts` | Pass |
| TC-170 | 2.4 | Không có người nhận tiềm năng trong hub | Không chạy câu SQL lọc người nhận (spy số truy vấn = 0) | Unit `chat.events.test.ts` | Pass |
| TC-171 | 2.4 | Có người nhận: số truy vấn lọc / sự kiện | Đúng **1** câu SQL lọc, không N+1 theo số client | Unit `chat.events.test.ts` | Pass |
| TC-172 | 2.4 | `publishChat` ném / DB lỗi khi lọc | Không ném ra ngoài, không làm hỏng request gửi tin; có log mức lỗi (không chứa nội dung tin) | Unit `chat.events.test.ts` | Pass |
| TC-173 | BR-12 | Dữ liệu sự kiện SSE | JSON không chứa SĐT, email, `sender.id` của nhân viên (với sự kiện gửi khách) | SSE `chat.stream.int.test.ts` | Pass |
| TC-174 | Hub (BR-4) | `hub.add / remove / send / closeAll / size` với `res` giả | Đúng nghiệp vụ; `remove` client không tồn tại không lỗi; `send` tới userId không có client không lỗi | Unit `hub.test.ts` | Pass |
| TC-175 | 2.3 | Header `Last-Event-ID` của người xem là **demo viewer** | Bắt kịp chỉ gồm tin cuộc seed (TQ-1) | SSE `chat.stream.int.test.ts` | Pass |

### H. Log, bảo mật khác (BR-12, 2.8)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-176 | BR-12, 2.8 | Gửi tin có chuỗi đánh dấu `LOG-MARK-7f3a` (và `summary` chứa `LOG-MARK-SUM`); bắt toàn bộ đầu ra log (pino stream) | Log **không** chứa 2 chuỗi này (không log body) | Int `chat.log.int.test.ts` | Pass |
| TC-177 | BR-12 | Gửi tin sai (400, 429, 404, 409) có chuỗi đánh dấu; `errorHandler` | Log lỗi và response lỗi không lặp lại nội dung tin; không stack trace trong response | Int `chat.log.int.test.ts` | Pass |
| TC-178 | BR-12 | `captureException` / Sentry (mock transport) khi gửi tin gây lỗi 500 giả lập | Sự kiện Sentry không đính kèm `request.data` / body có chuỗi đánh dấu | Int `chat.log.int.test.ts` | Pass |
| TC-179 | BR-12 | Header SSE và log khi nối luồng | Cookie / token không xuất hiện trong log | Int `chat.log.int.test.ts` | Pass |
| TC-180 | BR-12 | Quét route đã đăng ký của `chatRouter` và `inboxRouter` | Mọi route nhận dữ liệu có `validate(schema)`; mọi route có `requireAuth`; route theo vai trò có `requireRole`; mọi route `Cache-Control: no-store` (quét router stack) | Unit `chat.routes.test.ts` | Pass |
| TC-181 | 2.2 (thứ tự router) | `inboxRouter` gắn trước `staffRouter`; `requireAuth` không chạy 2 lần | Spy `requireAuth` được gọi đúng 1 lần cho `/api/staff/inbox/*` | Int `chat.scope.int.test.ts` | Pass |
| TC-182 | DB | Schema Prisma / migration `live_chat` | Có index `(customer_id, created_at)`, `(venue_id)`, `(venue_id, status, last_message_at)`, `(status, last_message_at)`, `(status, closed_at)`; UNIQUE `open_customer_id`, UNIQUE `(sender_id, client_msg_id)`; `chat_messages.conversation_id` `ON DELETE CASCADE`; `sender_id`, `closed_by_id`, `last_message_id` **không** có FK (kiểm `information_schema`) | Int `chat.schema-db.int.test.ts` | Pass |
| TC-183 | DB | Nhiều `open_customer_id = NULL` cùng lúc; chèn 2 cuộc `OPEN` cùng `customer_id` bằng SQL trực tiếp | NULL lặp được (nhiều cuộc `CLOSED`); 2 cuộc mở cùng khách → lỗi unique | Int `chat.schema-db.int.test.ts` | Pass |
| TC-184 | BR-09 | Body tối đa: `summary` 5×200 + 4 dấu nối; tin `SYSTEM` mã | Vừa `VARCHAR(1024)`; MySQL không cắt / báo lỗi | Int `chat.create.int.test.ts` | Pass |
| TC-185 | 2.9 | OpenAPI (`openapi.json`) và Postman | Có đủ route chat / inbox và các mã lỗi mới; `stream` có `text/event-stream`; collection Postman có thư mục "Live chat" | Unit `openapi.test.ts` (sẵn có, mở rộng) + Thủ công | Pass |

### I. Web: hạ tầng real-time và logic (US-03, BR-11, BR-14, FE-1..3)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-186 | BR-11, 4.3 | `event-stream` với `EventSource` giả: 2 nơi `subscribe` | Chỉ **1** `EventSource` được tạo mỗi tab; `unsubscribe` hết thì đóng; `subscribe` lại thì mở lại | Component `event-stream.test.ts` | Pass |
| TC-187 | AC-03.8, BR-11 | Fake timers: luồng báo lỗi; trạng thái | `open → reconnecting`; sau **3 giây** mất kết nối hiện "Đang kết nối lại…" (2,9 giây chưa hiện); nối lại thành công thì trạng thái `open` và dòng ẩn | Component `event-stream.test.ts` + `staff-chat.test.tsx` | Pass |
| TC-188 | BR-11 | `onerror` với `readyState = CLOSED` (server trả 401) | Gọi `/api/chat/unread` (khách) hoặc `/api/staff/inbox/unread` (NV) để phân biệt: 401 → báo phiên hết, đóng luồng, **không** nối lại; lỗi khác → backoff 2, 4, 8 rồi tối đa 30 giây | Component `event-stream.test.ts` | Pass |
| TC-189 | BR-11 | Nối lại: backoff reset sau khi nối thành công | Lần lỗi kế tiếp lại bắt đầu từ 2 giây | Component `event-stream.test.ts` | Pass |
| TC-190 | 4.3 | Tab ẩn (`visibilitychange`) quá 60 giây rồi hiện lại | Đóng luồng khi ẩn > 60 giây; hiện lại mở lại kèm `Last-Event-ID` và refetch; ẩn < 60 giây không đóng | Component `event-stream.test.ts` | Pass |
| TC-191 | 2.3 (`rotate`) | Nhận `rotate` rồi `EventSource` tự nối lại | Không báo lỗi "Đang kết nối lại…" cho người dùng khi xoay bình thường (< 3 giây) | Component `event-stream.test.ts` | Pass |
| TC-192 | BR-14 | Nhận `session-expired` | Đóng luồng, không nối lại, widget báo "Phiên đăng nhập đã hết, vui lòng đăng nhập lại" | Component `event-stream.test.ts` + `staff-chat.test.tsx` | Pass |
| TC-193 | BR-14, AC-03.9 | Đăng xuất / đổi `owner` | Cache TanStack Query `["chat"]` bị xoá, luồng đóng; tin chat không còn trong DOM; `useLogout` gọi dọn dẹp **trước** `window.location.assign` | Component `use-logout.test.tsx` (mở rộng) | Pass |
| TC-194 | AC-03.8, 4.3 | `messages-reducer`: gộp tin theo `id`; thay tin optimistic theo `clientMsgId`; sắp theo `id` | Tin trùng `id` chỉ còn 1; tin optimistic được thay bằng tin thật khi 201 / SSE đến trước hoặc sau | Unit `messages-reducer.test.ts` | Pass |
| TC-195 | AC-03.8 | Reducer: tin gửi lỗi, bấm "Thử lại" | Gửi lại **cùng** `clientMsgId`; thành công thì không có 2 tin; lỗi thì vẫn "Chưa gửi được" | Unit `messages-reducer.test.ts` + Component `composer.test.tsx` | Pass |
| TC-196 | AC-03.8 (biên) | SSE gửi `message` của chính mình **trước** khi POST trả về | Không hiện 2 bong bóng; một tin (khử trùng bằng `clientMsgId` / `id`) | Unit `messages-reducer.test.ts` | Pass |
| TC-197 | BR-11 | Nối lại và nhận bù tin trùng với tin đã có | Khử trùng theo `id`, thứ tự đúng | Unit `messages-reducer.test.ts` | Pass |
| TC-198 | 2.3 | `ready.resume = "resync"` | Invalidate mọi query `["chat", …]`, refetch chi tiết và danh sách | Component `staff-chat.test.tsx` | Pass |
| TC-199 | AC-03.5, BR-09 | Composer: ô rỗng, chỉ khoảng trắng, `\t`, NBSP | Nút Gửi `disabled`; Enter không gửi | Component `composer.test.tsx` | Pass |
| TC-200 | AC-03.5 | Gõ đến 999 ký tự rồi 1000 ký tự | 999 không có thông báo; 1000: `maxLength=1000`, hiện "Tối đa 1.000 ký tự" (`aria-describedby`); gửi 1000 ký tự được | Component `composer.test.tsx` | Pass |
| TC-201 | AC-03.5 | Dán chuỗi 1500 ký tự | Cắt còn 1000 và hiện "Tối đa 1.000 ký tự" | Component `composer.test.tsx` | Pass |
| TC-202 | AC-03.5 (IME) | `keyDown` Enter khi `isComposing = true` rồi `false`; Shift+Enter | Đang gõ dấu không gửi; Shift+Enter xuống dòng; Enter gửi | Component `composer.test.tsx` | Pass |
| TC-203 | AC-03.7 | API trả 429 `TOO_MANY_REQUESTS` khi gửi | Hiện "Bạn gửi nhanh quá, vui lòng đợi một chút"; nội dung **vẫn ở ô nhập**; không thêm tin lỗi | Component `composer.test.tsx` | Pass |
| TC-204 | AC-04.5 | API trả 409 `CHAT_CLOSED` | Hiện "Cuộc trò chuyện đã kết thúc. Bạn có thể bắt đầu cuộc mới", ô nhập ẩn, nút "Bắt đầu cuộc mới" | Component `staff-chat.test.tsx` | Pass |
| TC-205 | AC-02.5, AC-02.6, AC-03.9, AC-04.4 | `errors.ts`: map `CHAT_NOT_FOUND`, `CHAT_CLOSED`, `CHAT_VENUE_UNAVAILABLE`, `CHAT_DAILY_LIMIT`, `TOO_MANY_REQUESTS`, `SERVER_BUSY`, `SESSION_EXPIRED`, mã lạ, mất mạng | Đúng câu tiếng Việt trong bảng mã lỗi của design; mã lạ → câu chung; không lộ HTTP code hay lỗi kỹ thuật | Unit `errors.test.ts` | Pass |
| TC-206 | AC-03.6, BR-10 | Render `MessageBubble` với `<img src=x onerror=alert(1)>`, `https://lua-dao.example`, `<script>`, `**đậm**`, `&lt;b&gt;`, `javascript:alert(1)` | Hiện nguyên văn dạng chữ; không có `<img>`, `<a>`, `<script>`, `<strong>` trong DOM; `alert` không gọi; link không bấm được; xuống dòng giữ (`whitespace-pre-wrap`) | Component `message-bubble.test.tsx` | Pass |
| TC-207 | AC-03.6, BR-10 | Quét `features/live-chat/` và `staff/inbox` | Không `dangerouslySetInnerHTML`, không thư viện Markdown, không `linkify`, không `innerHTML` | Unit `live-chat.static.test.ts` | Pass |
| TC-208 | AC-03.1 | `MessageBubble`: giờ hiển thị | `HH:mm` giờ VN cho tin hôm nay; tin ngày khác thêm `dd/MM/yyyy`; dùng `lib/format.ts` (không format riêng); tin lúc `23:30 UTC` hiển thị `06:30` hôm sau | Component `message-bubble.test.tsx` | Pass |
| TC-209 | AC-03.1, BR-08 | Tên người gửi hiển thị cho khách: NV "Lan" ở Ánh Dương; QL | "Lan – Nhân viên Ánh Dương"; QL: tên + "– Quản lý"; tin khách và tin `SYSTEM` không có nhãn | Component `message-bubble.test.tsx` | Pass |
| TC-210 | AC-05.2, AC-07.1 | `MessageBubble` phía nhân viên | Hiện tên đầy đủ người trả lời; nhãn "Quản lý" nếu `role = ADMIN` | Component `message-bubble.test.tsx` | Pass |
| TC-211 | AC-02.2, AC-05.2 | Render tin `SUMMARY` | Nhãn "Đã hỏi Rái Cá", mỗi câu một dòng, dạng chữ (XSS như TC-206) | Component `message-bubble.test.tsx` | Pass |
| TC-212 | AC-04.1, AC-04.2, AC-05.5, AC-07.3 | Render tin `SYSTEM` theo mã | `CLOSED_BY_CUSTOMER` → "Khách đã kết thúc trò chuyện" (phía NV); `CLOSED_BY_STAFF` → "Nhân viên đã kết thúc trò chuyện" (phía khách); `CLOSED_INACTIVE` → "Cuộc trò chuyện đã tự kết thúc do không có tin mới"; `CUSTOMER_DEACTIVATED` → "Tài khoản khách đã ngừng"; mã lạ không crash | Component `message-bubble.test.tsx` | Pass |
| TC-213 | AC-03.2 | `use-typing`: gõ liên tục 10 giây | POST `typing` tối đa 1 lần / 3 giây; ngừng gõ không gửi | Component `use-typing.test.tsx` | Pass |
| TC-214 | AC-03.2, BR-07 | Nhận `typing`: hiện "Nhân viên đang gõ…" (khách) / "<tên> đang gõ…" (NV) | Tắt sau **5 giây** không có `typing` mới; hoặc khi nhận `message` của người đó; `typing` của chính mình không hiện | Component `use-typing.test.tsx` | Pass |
| TC-215 | AC-03.3 | "Đã xem": tin cuối của khách và `staffLastReadId` | Hiện "Đã xem" dưới tin cuối của khách khi `staffLastReadId >= id`; không hiện khi nhỏ hơn; chỉ ở tin cuối | Component `message-bubble.test.tsx` / `thread.test.tsx` | Pass |
| TC-216 | AC-03.3 | Mở khung và tin cuối trong khung nhìn | POST `read` debounce 500 ms (nhiều lần cuộn chỉ 1 lần); khung đóng / tab ẩn không POST | Component `staff-chat.test.tsx` | Pass |
| TC-217 | AC-03.4 | `unread-watcher` / huy hiệu: count 0, 1, 9, 10, 25 | 0 không hiện; 1..9 hiện số; ≥ 10 hiện "9+"; `aria-label` "Mở trò chuyện, 3 tin mới" (số thật, không "9+" trong nhãn: xem Câu hỏi 8); count 0 → `aria-label` gốc "Mở trò chuyện với Rái Cá" | Component `chat-launcher.test.tsx` | Pass |
| TC-218 | AC-03.4 | Mở cuộc chat | Huy hiệu về 0 ngay; `read` được gọi | Component `chat-launcher.test.tsx` | Pass |
| TC-219 | AC-03.4, BR-13 | Watcher: `GET /api/chat/unread` trả `conversationId = null` | **Không** đăng ký SSE (không mở `EventSource`); có `conversationId` thì đăng ký đúng 1 | Component `unread-watcher.test.ts` | Pass |

### J. Web: widget chế độ nhân viên (US-01, US-02, US-04, FE-4, FE-5)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-220 | AC-01.1, BR-01 | K0 (chưa đăng nhập) bấm "Gặp nhân viên" (spy `fetch`, XHR, `EventSource`) | Rái Cá trả "Bạn cần đăng nhập để chat với nhân viên sân" + nút "Đăng nhập" (`/login?next=<trang hiện tại>`); **không** có request mạng, **không** `EventSource`, không ghi `sessionStorage` chat nhân viên | Component `chat-panel.test.tsx` | Pass |
| TC-221 | AC-01.2 | `next` chứa đường dẫn hiện tại có query (`/venues/abc?date=2026-12-01`) | Nút "Đăng nhập" giữ `next` đã mã hoá; `next` ngoại lai (`//evil.com`) không do widget sinh ra | Component `chat-panel.test.tsx` | Pass |
| TC-222 | AC-01.3 | NV và QL bấm "Gặp nhân viên" | "Bạn đang dùng tài khoản nhân viên. Tin nhắn của khách nằm ở Hộp thư" + nút → `/staff/inbox`; **không** gọi `POST /conversations`, không mở SSE | Component `chat-panel.test.tsx` | Pass |
| TC-223 | AC-02.1 | KH bấm "Gặp nhân viên": `GET start` trả `current = null`, `suggestedVenueId` | Hiện bước chọn cụm (cụm đã chọn sẵn), nút "Đổi cụm" liệt kê cụm đang hoạt động, khung xem trước "Gửi kèm câu bạn đã hỏi Rái Cá" có checkbox | Component `start-step.test.tsx` | Pass |
| TC-224 | AC-02.1, BR-03 | Lịch sử bot có 8 câu hỏi của người dùng (gồm câu menu, câu gõ tự do) | Tóm tắt lấy **5 câu người dùng gần nhất**; câu menu ghi theo nhãn mục; không có câu trả lời của bot; mỗi câu ≤ 200 ký tự | Unit `summary.test.ts` | Pass |
| TC-225 | AC-02.1 | Bỏ chọn checkbox rồi gửi | Request không có `summary`; lịch sử rỗng thì không hiện khung xem trước | Component `start-step.test.tsx` | Pass |
| TC-226 | AC-02.1, BR-04 | `suggestedVenueId = null` | Phải chọn cụm trong danh sách; nút Gửi khoá tới khi chọn | Component `start-step.test.tsx` | Pass |
| TC-227 | AC-02.4 | `GET start` có `current` | Mở thẳng cuộc đang mở, bỏ qua bước chọn cụm | Component `start-step.test.tsx` | Pass |
| TC-228 | AC-02.4 | `POST /conversations` trả 409 `CHAT_ALREADY_OPEN` có `details.conversationId` | Web mở cuộc đó, không báo lỗi | Component `staff-chat.test.tsx` | Pass |
| TC-229 | AC-02.5 | API trả 422 `CHAT_VENUE_UNAVAILABLE` | "Cụm sân này hiện không nhận tin nhắn, vui lòng chọn cụm khác"; giữ nội dung ô nhập, quay lại bước chọn cụm | Component `start-step.test.tsx` | Pass |
| TC-230 | AC-02.6 | API trả 429 `CHAT_DAILY_LIMIT` | "Bạn đã mở quá nhiều cuộc trò chuyện hôm nay, vui lòng thử lại sau" | Component `start-step.test.tsx` | Pass |
| TC-231 | AC-02.2, AC-02.3 | `onDuty = true`; rồi `false` (cụm 06:00–23:00) | Đầu khung "Nhân viên <cụm> sẽ trả lời bạn sớm"; ngoài giờ: "Ngoài giờ trực (06:00–23:00). Bạn cứ để lại lời nhắn, nhân viên sẽ trả lời khi vào ca", nhãn ô nhập "Để lại lời nhắn" | Component `staff-chat.test.tsx` | Pass |
| TC-232 | AC-02.3 | Cụm `close_time = 24:00` ngoài giờ | Dòng hiển thị "06:00–24:00" (không "24:00" thành "00:00") | Component `staff-chat.test.tsx` | Pass |
| TC-233 | AC-02.3 | Khung đang mở qua mốc giờ đóng cửa; refetch chi tiết mỗi 5 phút | `onDuty` cập nhật theo máy chủ; không theo đồng hồ máy (đổi `Date` giả không làm đổi) | Component `staff-chat.test.tsx` | Pass |
| TC-234 | Q12 | Cụm chưa có nhân viên; khách thấy thông báo như thường | Dòng đầu khung giống cụm có nhân viên ("Nhân viên <cụm> sẽ trả lời bạn sớm"), không có dòng riêng cho Quản lý | Component `staff-chat.test.tsx` | Pass |
| TC-235 | AC-04.1 | Bấm "Kết thúc trò chuyện" rồi xác nhận / huỷ | Hộp xác nhận; huỷ → không gọi API; xác nhận → `close`; ô nhập ẩn, hiện "Bắt đầu cuộc mới" | Component `staff-chat.test.tsx` | Pass |
| TC-236 | AC-04.1, AC-05.5 | Nhận SSE `conversation closed` (từ NV) | Hiện dòng "Nhân viên đã kết thúc trò chuyện", ô nhập ẩn, nút "Bắt đầu cuộc mới" | Component `staff-chat.test.tsx` | Pass |
| TC-237 | AC-04.3 | Mục "Cuộc trò chuyện trước": rỗng; có dữ liệu; lỗi | Đủ 4 trạng thái (skeleton, lỗi + Thử lại, rỗng, dữ liệu); mở cuộc cũ chỉ đọc (không ô nhập); có cụm, ngày `dd/MM/yyyy`, tin cuối | Component `chat-history.test.tsx` | Pass |
| TC-238 | AC-04.4 | Mở cuộc không còn / không phải của mình (API 404 `CHAT_NOT_FOUND`) | "Không tìm thấy cuộc trò chuyện"; không hiện nội dung | Component `staff-chat.test.tsx` | Pass |
| TC-239 | BR-19 | Khách demo (`isDemo` hoặc `demoNotice`) | Dòng "Tài khoản demo dùng chung – không gửi thông tin cá nhân"; khách thường không có dòng này | Component `staff-chat.test.tsx` | Pass |
| TC-240 | 4.1 (`mode`) | Chuyển bot ↔ staff bằng "Về Rái Cá" | Lịch sử bot còn; `mode` đổi không mất cuộc; không nạp chunk `staff-chat` khi chưa vào chế độ nhân viên | Component `chat-panel.test.tsx` | Pass |
| TC-241 | 4.1 | `talk-to-staff` không còn `kind: "soon"`; nút "Liên hệ" cũ | Intent trả hành động `{ type: "handoff" }`; TC-055 của chat-widget cập nhật theo hành vi mới (test cũ về "sắp có" bị thay) | Unit `script.test.ts` (cập nhật) | Pass |
| TC-242 | 4.1 | Gửi optimistic; API lỗi mạng | Tin hiện "Chưa gửi được" + "Thử lại"; nội dung không mất | Component `staff-chat.test.tsx` | Pass |
| TC-243 | 4.1 | Tầng 0 `chat-widget.tsx` | Người chưa đăng nhập, STAFF, ADMIN: **không** `import()` watcher, không gọi `/api/chat/*`; CUSTOMER mới nạp watcher | Component `chat-widget.test.tsx` | Pass |

### K. Web: Hộp thư `/staff/inbox`, nav, chính sách (US-05, US-06, US-07, FE-7..10)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-244 | AC-05.3 | Danh sách Hộp thư: đang tải / lỗi / rỗng / có dữ liệu | Skeleton; lỗi kèm "Thử lại" (bấm gọi lại API); rỗng "Chưa có tin nhắn nào từ khách"; có dữ liệu | Component `inbox-list.test.tsx` | Pass |
| TC-245 | AC-05.1 | Dòng danh sách | Tên khách, cụm, tin cuối (cắt 80), giờ `HH:mm`, huy hiệu chưa đọc, nhãn "Lời nhắn ngoài giờ" khi `openedOffDuty`; bộ lọc "Đang mở / Đã kết thúc" và theo cụm; phân trang 20 | Component `inbox-list.test.tsx` | Pass |
| TC-246 | AC-05.1 | NV chỉ được gán 2 cụm; QL | Danh sách bộ lọc cụm theo `/api/staff/venues` (NV: 2 cụm; QL: mọi cụm) | Component `inbox-list.test.tsx` | Pass |
| TC-247 | AC-05.2 | Mở cuộc: tin cũ, tải thêm khi cuộn lên | `useInfiniteQuery` `before`, 30 tin / lần; tin hiện đúng thứ tự; không nhảy vị trí cuộn khi nạp thêm | Component `inbox-thread.test.tsx` | Pass |
| TC-248 | AC-05.2 | Thẻ khách và liên kết | Họ tên, SĐT `tel:` (che khi demo, theo API), không email; liên kết "Lịch sân hôm nay" `/staff?venueId=<id>` | Component `inbox-thread.test.tsx` | Pass |
| TC-249 | AC-05.4 | NV-B "đang gõ" hiện cho NV-A | Hiện "<tên người kia> đang gõ…" | Component `inbox-thread.test.tsx` | Pass |
| TC-250 | AC-05.5 | NV bấm "Kết thúc trò chuyện" | Hộp xác nhận; thành công thì cuộc "Đã kết thúc", ô nhập ẩn | Component `inbox-thread.test.tsx` | Pass |
| TC-251 | AC-05.6 | `/staff/inbox/<id>` API trả 404 `CHAT_NOT_FOUND` | Trang rỗng "Không tìm thấy cuộc trò chuyện", không lộ nội dung | Component `inbox-thread.test.tsx` | Pass |
| TC-252 | AC-05.6 | Khách (CUSTOMER) và K0 vào `/staff/inbox` | `AreaGate` chặn như các trang `/staff` hiện có (K0 → `/login?next=…`, CUSTOMER → trang không có quyền) | Component `area-gate.test.tsx` (mở rộng) + E2E | Pass |
| TC-253 | AC-06.1 | `StaffRealtimeProvider`: nhận `message` khi đang ở `/staff/tasks` | Mục "Hộp thư" có huy hiệu số **cuộc** chưa đọc; `document.title` thêm "(n) " ở đầu; về 0 thì bỏ tiền tố; không lặp "(1) (1) " | Component `staff-realtime-provider.test.tsx` | Pass |
| TC-254 | AC-06.1 | Khởi tạo huy hiệu | Lấy từ `/api/staff/inbox/unread` rồi cập nhật theo sự kiện; một `EventSource` cho mọi trang `/staff/*` | Component `staff-realtime-provider.test.tsx` | Pass |
| TC-255 | AC-06.3 | Có tin mới | Không phát âm thanh (`Audio`, `AudioContext` không được gọi), không gọi `Notification.requestPermission` | Component `staff-realtime-provider.test.tsx` | Pass |
| TC-256 | AC-06.1 | Nav `features/auth/nav.ts` và `bottom-nav-items.ts` | Có mục "Hộp thư" → `/staff/inbox` cho STAFF và ADMIN (mục khu `/staff`), không có cho CUSTOMER | Unit `nav.test.ts` | Pass |
| TC-257 | BR-20, AC (chính sách) | Trang `/chinh-sach-bao-mat` | Có mục "Trò chuyện với nhân viên": lưu **90 ngày**, chỉ nhân viên cụm liên quan và Quản lý xem, khuyên không gửi mật khẩu / thông tin thanh toán; trang vẫn Server Component, 1 `h1`, metadata, trong sitemap như cũ | Unit `legal/pages.test.ts` (mở rộng) + Component | Pass |
| TC-258 | BR-20 (đồng bộ) | So số "90 ngày" trong trang chính sách với hằng số `chat.config.ts` (API) | Cùng một số (nếu đổi hằng số thì test báo lệch) | Unit `legal/pages.test.ts` | Pass |
| TC-259 | BR-13 (bundle) | Quét import tĩnh `chat-widget.tsx` / tầng 0 | **Không** import tĩnh `features/live-chat/**`, `three`, `staff-chat`; watcher chỉ qua `import()` động; `chat-launcher` không gọi `/api/chat` khi chưa có `me` | Unit `chat-widget.bundle.test.ts` (mở rộng) | Pass |
| TC-260 | BR-13, ADR-0016 | Đo kích thước build (script `size`): watcher tầng 0, `staff-chat` tầng 1b, phần riêng tầng 1 | Watcher ≤ 3 KB gzip; `staff-chat` ≤ 20 KB gzip; phần riêng tầng 1 vẫn ≤ 25 KB gzip; tầng 0 không tăng quá ngân sách ADR-0016 | Unit `chat-widget.bundle.test.ts` (đọc `.next` sau build) | Đạt thủ công (script size, docs/lighthouse.md); chưa là test tự động |
| TC-261 | BR-12 (TypeScript) | Mọi `event-stream` / API `fetch` dùng `credentials` cùng tên miền | `EventSource` URL `/api/chat/stream` (đường dẫn tương đối, không `NEXT_PUBLIC_REALTIME_URL`) khi dùng phương án A | Unit `event-stream.test.ts` | Pass |

### L. E2E Playwright (`web/e2e/live-chat.spec.ts`, chạy qua `next start` + rewrite)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-262 | US-02, US-03, US-05, US-06 | Seed lại. Context 1: K2 mở widget → "Gặp nhân viên" → chọn Ánh Dương → gửi tin. Context 2: NV (`staff@`) ở `/staff` | NV thấy huy hiệu "Hộp thư" ≤ 2 giây (không tải lại), tiêu đề tab "(1) …"; mở cuộc thấy tóm tắt "Đã hỏi Rái Cá" và tin của khách | E2E `live-chat.spec.ts` | Pass |
| TC-263 | AC-03.1, AC-03.2, AC-03.3 | NV trả lời; hai bên gõ | Khách thấy tin ≤ 2 giây không tải lại, tên "… – Nhân viên Ánh Dương"; mỗi bên thấy "đang gõ…"; NV mở cuộc thì khách thấy "Đã xem" | E2E `live-chat.spec.ts` | Pass |
| TC-264 | AC-05.5, AC-04.1 | NV bấm "Kết thúc trò chuyện" | Khách thấy dòng "Nhân viên đã kết thúc trò chuyện" và nút "Bắt đầu cuộc mới"; bấm được và gửi tin mới | E2E `live-chat.spec.ts` | Pass |
| TC-265 | AC-01.1, BR-12 | Ẩn danh: `page.on("request")`, bấm "Gặp nhân viên" | Hiện mời đăng nhập; **không** có request tới `/api/chat/*` hoặc `/api/staff/inbox/*` trong cả phiên (kể cả khi tải trang) | E2E `live-chat.spec.ts` | Pass |
| TC-266 | AC-01.2 | Ẩn danh → bấm "Đăng nhập" → đăng nhập K1 | Quay lại đúng trang đang xem; mở widget thấy lại bước "Gặp nhân viên"; lịch sử bot cũ đã mất | E2E `live-chat.spec.ts` | Pass |
| TC-267 | AC-05.3 | Viewport 375×667: NV mở `/staff/inbox` | Danh sách và nội dung cuộc là **2 màn riêng**, có nút quay lại; không cuộn ngang (`scrollWidth = 375`); 1280×800: 2 cột | E2E `live-chat.spec.ts` | Pass |
| TC-268 | AC-05.6, AC-07.2 | NV (demo, đã gán) mở `/staff/inbox/<id>` của cuộc KT (khách thật) bằng URL | "Không tìm thấy cuộc trò chuyện" | E2E `live-chat.spec.ts` | Pass |
| TC-269 | AC-03.8, BR-11 | Khách đang chat: `context.setOffline(true)` 5 giây rồi bật lại; NV gửi 2 tin lúc offline | Hiện "Đang kết nối lại…" sau ~3 giây; có mạng lại tự kết nối; hiện đủ 2 tin, không trùng | E2E `live-chat.spec.ts` | Pass |
| TC-270 | AC-03.8 | Khởi động lại API khi luồng đang mở (hoặc ngắt route SSE bằng `page.route`) | Tự nối lại, không mất / trùng tin; không reload trang | E2E `live-chat.spec.ts` | Pass |
| TC-271 | 2.3, rủi ro proxy | Giữ luồng > 200 giây (≥ 2 lần xoay) qua `next start` rewrite | Tin gửi sau mỗi lần xoay vẫn tới ≤ 2 giây; không bị gom buffer (nhận từng sự kiện) | E2E `live-chat.spec.ts` (đánh dấu `slow`) | Bỏ qua (cần E2E_SLOW=1) |
| TC-272 | AC-03.9 | Khách đang chat, API đổi mật khẩu từ phiên khác, rồi gửi tin | "Phiên đăng nhập đã hết, vui lòng đăng nhập lại"; không có tin mới; luồng đóng | E2E `live-chat.spec.ts` | Chưa tự động (chưa có E2E) |
| TC-273 | AC-03.6 | Khách gửi `<img src=x onerror=alert(1)>` qua UI; hai phía mở xem; lắng nghe `page.on("dialog")` | Cả hai phía thấy nguyên văn; không có dialog; không có `<img>` trong thread | E2E `live-chat.spec.ts` | Pass |
| TC-274 | AC-04.5 | Hai tab cùng khách: tab 1 kết thúc, tab 2 gửi tin | Tab 2: "Cuộc trò chuyện đã kết thúc. Bạn có thể bắt đầu cuộc mới"; tin không lưu | E2E `live-chat.spec.ts` | Pass |
| TC-275 | BR-13 | Đăng xuất khi widget đang mở chat | Chat đóng và xoá khỏi DOM; đăng nhập K1 trong cùng tab không thấy tin của K2 | E2E `live-chat.spec.ts` | Chưa tự động (chưa có E2E) |

### M. Thủ công (nghiệm thu)

Tài khoản và request Postman: collection `docs/api/` → thư mục **Live chat** (mới); đăng nhập bằng `customer@demo.local`, `khach2@demo.local`, `staff@demo.local`, `admin@demo.local` (xem `docs/api/README.md`).

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-276 | Rủi ro Vercel, TQ-3 | Triển khai **Vercel preview** (API Railway). 2 trình duyệt: K2 và `staff@`. Mở cuộc 5 phút (≥ 3 lần xoay 90 giây); DevTools → Network → `stream` → EventStream | Tin tới ≤ 2 giây ở cả hai chiều; sự kiện hiện **từng cái** (không gom buffer); không mất / trùng tin qua các lần xoay; ghi kết quả vào `progress.md`. Thất bại → chuyển phương án B (ADR-0017) trước khi merge | Thủ công | Thủ công – chờ nghiệm thu |
| TC-277 | AC-03.1 (≤ 2 giây) | Đo bằng quay màn hình 2 máy (hoặc 2 cửa sổ) khi gửi 10 tin liên tiếp | Mỗi tin hiện bên kia ≤ 2 giây; không giật | Thủ công | Thủ công – chờ nghiệm thu |
| TC-278 | AC-03.4 | Widget đóng, NV gửi 3 rồi 12 tin | Nút nổi huy hiệu "3" rồi "9+"; `aria-label` "Mở trò chuyện, 3 tin mới" (đọc bằng NVDA / VoiceOver); mở cuộc → huy hiệu biến mất | Thủ công | Thủ công – chờ nghiệm thu |
| TC-279 | AC-06.1 | NV đang ở `/staff/tasks`, `/staff`, `/staff/inbox`; khách nhắn từ máy khác | Huy hiệu "Hộp thư" và "(n)" tiêu đề tab đổi ≤ 2 giây ở cả 3 trang; tab nền vẫn đổi tiêu đề | Thủ công | Thủ công – chờ nghiệm thu |
| TC-280 | AC-06.3 | Có tin mới khi NV đang ở trang khác | Không có âm thanh, không thông báo của hệ điều hành | Thủ công | Thủ công – chờ nghiệm thu |
| TC-281 | AC-02.3 | Chỉnh giờ mở cửa cụm (admin) để hiện tại là ngoài giờ trực; K2 vào chat | Hiện thông báo ngoài giờ và nhãn "Để lại lời nhắn"; tin gửi được; sáng hôm sau NV thấy nhãn "Lời nhắn ngoài giờ" | Thủ công | Thủ công – chờ nghiệm thu |
| TC-282 | AC-05.3, mobile | Điện thoại thật 375px: widget chat và `/staff/inbox` | Khung chat không bị bàn phím ảo che ô nhập; nút Gửi bấm được; 2 màn riêng, nút quay lại; vùng bấm ≥ 44px; không cuộn ngang | Thủ công | Thủ công – chờ nghiệm thu |
| TC-283 | AC-05.3, 4 trạng thái | `/staff/inbox`: bật Network "Slow 3G" (skeleton), ngắt mạng (lỗi + Thử lại), tài khoản NV-C không gán cụm (rỗng), có dữ liệu | Đủ 4 trạng thái, thông báo tiếng Việt, không lộ lỗi kỹ thuật | Thủ công | Thủ công – chờ nghiệm thu |
| TC-284 | Accessibility | Dùng bàn phím và NVDA / VoiceOver trong khung chat và Hộp thư; axe-core | Tab theo thứ tự hợp lý; vùng tin nhắn là `role="log"` / `aria-live="polite"` (tin mới được đọc, không đọc lặp lại cả thread); "đang gõ" và "Đã xem" đọc lịch sự; ô nhập có `label`; nút icon có `aria-label`; không vi phạm axe nghiêm trọng; độ tương phản đủ ở sáng / tối | Thủ công | Thủ công – chờ nghiệm thu |
| TC-285 | Lighthouse (BR-13) | Đo ẩn danh `/` và `/venues/[slug]` bản production (Mobile) | Performance, Accessibility, Best Practices, SEO đều ≥ 90, không giảm so với trước bước 17 | Thủ công | Thủ công – chờ nghiệm thu |
| TC-286 | BR-13 | Ẩn danh `/`, Network tab | Không request `/api/chat/*`, không `EventSource`; đăng nhập K1 (chưa có cuộc mở) thấy `GET /api/chat/unread` nhưng không có luồng `stream` | Thủ công | Thủ công – chờ nghiệm thu |
| TC-287 | BR-19 | Bản demo công khai: K1 vào chat | Có dòng "Tài khoản demo dùng chung – không gửi thông tin cá nhân"; NV demo chỉ thấy cuộc của khách seed (đăng ký 1 khách thật rồi nhắn thử: NV demo không thấy) | Thủ công | Thủ công – chờ nghiệm thu |
| TC-288 | BR-15 | Đối chiếu sau 24 giờ trên demo: cuộc của K1 đã kết thúc | Cuộc bị xoá sau 24 giờ; cuộc K2 seed được tạo lại ở lần seed kế tiếp | Thủ công | Thủ công – chờ nghiệm thu |
| TC-289 | Đồng bộ dữ liệu | Dark mode, màn hình lớn 1280px, trình duyệt Safari iOS / Firefox | Bong bóng tin và Hộp thư đọc rõ, tin dài không tràn, xuống dòng đúng; SSE hoạt động ở Safari / Firefox (không chỉ Chrome) | Thủ công | Thủ công – chờ nghiệm thu |
| TC-290 | 2.9 | Postman: thư mục Live chat (start, tạo, gửi, đọc, typing, kết thúc, lịch sử, unread, Hộp thư, `stream`); `curl -N --cookie … /api/chat/stream` theo `docs/api/README.md` | Chạy được từng request với tài khoản demo; `stream` hiện từng sự kiện; README có mục "Real-time (SSE)" | Thủ công | Thủ công – chờ nghiệm thu |
| TC-291 | TQ-5, deploy | Đọc `docs/deploy.md` | Có ghi "API Railway chạy 1 replica cho tới khi có Redis pub/sub" | Thủ công | Thủ công – chờ nghiệm thu |
| TC-292 | BR-20 | Mở `/chinh-sach-bao-mat` trên bản deploy | Mục "Trò chuyện với nhân viên" hiển thị đúng; liên kết `#lien-he` (Liên hệ) vẫn đúng | Thủ công | Thủ công – chờ nghiệm thu |

## Phủ tiêu chí

| Nhóm | Mã AC / BR | TC chính |
| --- | --- | --- |
| US-01 | AC-01.1 | TC-220, 265, 286 |
| | AC-01.2 | TC-221, 266 |
| | AC-01.3 | TC-004, 222 |
| US-02 | AC-02.1 | TC-223..226 |
| | AC-02.2 | TC-027, 028, 054, 231, 262 |
| | AC-02.3 | TC-030..034, 231..233, 281 |
| | AC-02.4 | TC-035..038, 227, 228 |
| | AC-02.5 | TC-039, 040, 229 |
| | AC-02.6 | TC-041..044, 230 |
| US-03 | AC-03.1 | TC-055, 151..153, 208, 209, 263, 277 |
| | AC-03.2 | TC-107..110, 213, 214, 263 |
| | AC-03.3 | TC-094..102, 215, 216, 263 |
| | AC-03.4 | TC-092..094, 217..219, 278 |
| | AC-03.5 | TC-056..063, 199..201 |
| | AC-03.6 | TC-085..087, 206, 207, 273 |
| | AC-03.7 | TC-072..079, 203 |
| | AC-03.8 | TC-064..069, 186..197, 242, 269, 270 |
| | AC-03.9 | TC-014, 015, 148, 192, 193, 272 |
| US-04 | AC-04.1 | TC-126, 235, 264 |
| | AC-04.2 | TC-082..084, 133..137 |
| | AC-04.3 | TC-129..131, 237 |
| | AC-04.4 | TC-001, 002, 132, 163, 238 |
| | AC-04.5 | TC-080, 081, 204, 274 |
| US-05 | AC-05.1 | TC-006..009, 116..121, 245, 246 |
| | AC-05.2 | TC-113..115, 247, 248 |
| | AC-05.3 | TC-244, 267, 282, 283 |
| | AC-05.4 | TC-089, 109, 249 |
| | AC-05.5 | TC-127, 128, 250, 264 |
| | AC-05.6 | TC-005, 007, 008, 251, 252, 268 |
| US-06 | AC-06.1 | TC-103..105, 253, 254, 256, 279 |
| | AC-06.2 | TC-120, 281 |
| | AC-06.3 | TC-255, 280 |
| US-07 | AC-07.1 | TC-009, 090, 210 |
| | AC-07.2 | TC-010..013 |
| | AC-07.3 | TC-122..125, 212 |
| BR | BR-01 | TC-004, 220, 222 |
| | BR-02 | TC-006..010, 052 |
| | BR-03 | TC-027..029, 224 |
| | BR-04 | TC-045..051 |
| | BR-05 | TC-030..034, 231..233 |
| | BR-06 | TC-035..038, 041..044, 080..084, 126..128, 133 |
| | BR-07 | TC-099..112, 151..153 |
| | BR-08 | TC-089, 090, 209, 210 |
| | BR-09 | TC-056..063, 072..079, 088 |
| | BR-10 | TC-085..087, 206, 207, 273 |
| | BR-11 | TC-064..069, 157..163, 186..197, 269 |
| | BR-12 | TC-001..005, 024..026, 147, 173, 176..181, 265 |
| | BR-13 | TC-103..105, 217..219, 243, 253..255, 259, 260, 285, 286 |
| | BR-14 | TC-014, 148, 168, 169, 192, 193 |
| | BR-15 | TC-129, 138, 139, 288 |
| | BR-16 | TC-113, 114, 116 |
| | BR-17 | TC-017..023, 248 |
| | BR-18 | TC-010..013, 053, 122..125 |
| | BR-19 | TC-140..144, 239, 287, 288 |
| | BR-20 | TC-257, 258, 292 |
| Kỹ thuật | SSE (header, heartbeat, rotate, bắt kịp, 5 luồng, dọn) | TC-147..175, 271, 276 |
| | Job, seed, DB | TC-133..146, 182..184 |

## Câu hỏi cho BA

Mỗi câu kèm cách hiểu đề xuất. Test được viết theo cách hiểu đề xuất; nếu BA trả lời khác thì QA sửa test case tương ứng.

> **Đã trả lời 2026-11-30:** chủ dự án đồng ý toàn bộ cách hiểu đề xuất của cả 12 câu; đã cập nhật `requirements.md` (xem dòng "Cập nhật 2026-11-30 theo câu hỏi QA").

- [x] **Câu hỏi 1 – Demo viewer có gửi tin / kết thúc cuộc seed không (TQ-1, TC-017..021):** TQ-1 chỉ nói Hộp thư và SSE của viewer demo chỉ gồm cuộc của khách seed. Chưa nói viewer demo có được **trả lời, kết thúc** cuộc seed không (tài khoản demo có `createDemoReadonlyGuard` trên các route ghi khác, còn Q8 nói không tắt chat). *Đề xuất:* NV / QL demo được gửi tin và kết thúc **cuộc của khách seed**, các cuộc khác 404; nếu không thì mọi route ghi của Hộp thư trả 403 cho viewer demo.
- [x] **Câu hỏi 2 – SĐT trong cuộc seed với viewer demo (BR-17, TC-023):** viewer demo chỉ thấy khách seed, mà "SĐT che khi khách không phải tài khoản seed". *Đề xuất:* SĐT khách seed hiện đầy đủ (dữ liệu giả); SĐT che chỉ còn tác dụng phòng hờ khi viewer demo thấy khách không seed (không xảy ra sau TQ-1).
- [x] **Câu hỏi 3 – Mốc đóng cửa là trong hay ngoài giờ trực (AC-02.3, TC-031):** cụm mở 06:00–23:00; đúng 23:00:00 là trong hay ngoài giờ? *Đề xuất:* khoảng nửa mở `[open, close)`: 06:00 trong, 23:00 ngoài (khớp ví dụ 23:15 ngoài giờ và ADR-0004).
- [x] **Câu hỏi 4 – Thứ tự kiểm khi vừa đang mở cuộc vừa đủ 5 cuộc / 24 giờ (TC-044):** thiết kế kiểm hạn mức (429) trước khi chèn (409). *Đề xuất:* chấp nhận 429 `CHAT_DAILY_LIMIT` (web gọi `GET start` trước nên khách có cuộc mở không bao giờ gửi `POST /conversations`).
- [x] **Câu hỏi 5 – Đơn đã huỷ có dùng để gợi ý cụm không (BR-04, TC-049):** BR-04 chỉ nói "đơn sắp tới / đã qua". *Đề xuất:* bỏ qua đơn `CANCELLED`.
- [x] **Câu hỏi 6 – Gửi lại cùng `clientMsgId` nhưng nội dung khác (BR-11, TC-067):** *Đề xuất:* trả 200 tin cũ (không so nội dung), vì web luôn gửi lại đúng nội dung cũ.
- [x] **Câu hỏi 7 – Tin đầu tạo cuộc có tính vào hạn mức 10 tin / phút không (BR-09, TC-075):** thiết kế gắn `chatSendLimiter` cho cả hai route. *Đề xuất:* có tính chung một bộ đếm theo tài khoản.
- [x] **Câu hỏi 8 – Số trong `aria-label` huy hiệu khi ≥ 10 tin (AC-03.4, TC-217):** AC ghi huy hiệu "9+" nhưng `aria-label` ví dụ "3 tin mới". *Đề xuất:* `aria-label` đọc số thật ("Mở trò chuyện, 12 tin mới"), chữ hiển thị là "9+".
- [x] **Câu hỏi 9 – "Tin mới" làm gia hạn 24 giờ có tính tin `SUMMARY` / `SYSTEM` không (BR-06, TC-083):** *Đề xuất:* chỉ tin `TEXT` của khách hoặc nhân viên làm mới đồng hồ 24 giờ (`last_message_at`); `SUMMARY` được tạo cùng tin đầu nên không khác biệt; `SYSTEM` chỉ xuất hiện khi đóng.
- [x] **Câu hỏi 10 – Cửa sổ rate limit (AC-03.7, TC-072, 073):** "10 tin / phút" là cửa sổ cố định (express-rate-limit) hay cuốn chiếu? *Đề xuất:* cửa sổ cố định như các limiter hiện có; test dùng router hạn mức nhỏ, không kiểm ranh giới giữa hai cửa sổ.
- [x] **Câu hỏi 11 – Nhãn "Lời nhắn ngoài giờ" tồn tại bao lâu (AC-06.2, TC-120):** nhãn theo `opened_off_duty` (lúc tạo) nên sau khi nhân viên đã trả lời vẫn còn nhãn. *Đề xuất:* giữ nhãn cho tới khi cuộc kết thúc; không ẩn khi có trả lời.
- [x] **Câu hỏi 12 – Phạm vi trang chính sách (BR-20, TC-257):** chưa có tiêu chí cụ thể về chữ. *Đề xuất:* chấp nhận các ý trong TC-257 (90 ngày, ai xem được, khuyên không gửi mật khẩu / thanh toán) là đủ.

## Bug

Không có bug sản phẩm mức Cao / Trung bình. Ghi chú:

- **LC-QA-1 (Thấp, test E2E, đã sửa):** `web/e2e/live-chat.spec.ts` dòng 190: `venue.getByText(VENUE_NAME)` khớp 2 phần tử (tên cụm trong `staff-chat` và câu "Nhân viên Sân thể thao Ánh Dương sẽ trả lời…") nên lỗi strict mode ở TC-264 khi khách mở lại cuộc. Đã đổi sang `{ exact: true }`; chạy lại TC-264 Pass.
- **LC-QA-2 (Thấp, độc lập dữ liệu E2E):** TC-267 và test "Hộp thư ở 375px" (`mobile.spec.ts`) cần có ít nhất một cuộc **đang mở** trong Hộp thư của staff@. Thứ tự spec là TC-264, TC-274 đều kết thúc cuộc của customer@ nên chỉ qua nếu seed (CI) có sẵn một cuộc mở; trên DB dev chưa seed lại phải tạo trước (POST /api/chat/conversations với customer@). Không phải lỗi sản phẩm; nên cho test tự tạo cuộc (BE/FE xem xét).
- **LC-QA-3 (Thấp, chưa tái hiện được):** lần chạy đầu `chat.demo.int.test.ts` (sau khi vừa chạy xong bộ API đầy đủ) 6/7 test fail; chạy lại riêng file 2 lần và cả thư mục `src/modules/chat` (17 file / 138 test) đều Pass. Nghi dữ liệu thừa / tranh chấp DB do lượt chạy trước bị ngắt giữa chừng (phiên trước dừng vì giới hạn API). Theo dõi nếu CI lặp lại.
- **LC-QA-4 (Thấp, môi trường):** `robots.test.ts` và `booking-page.test.tsx` (web) timeout 5 giây trong lần chạy cả bộ khi máy tải cao; chạy riêng cả hai Pass (17/17). Không liên quan live-chat.

### Test bổ sung trong lượt này

- `api/src/modules/chat/chat.demo.int.test.ts`: viewer demo (NV, QL) mở SSE với `?lastEventId=` đặt trước tin của khách thật, và đúng tin đầu cuộc seed: không nhận tin khách thật (bảo mật TQ-1 + sửa Last-Event-ID).
- `web/src/features/live-chat/live-chat.static.test.ts` (7 test): TC-207 (không `dangerouslySetInnerHTML` / `innerHTML` / thư viện Markdown / linkify trong `features/live-chat`, `features/chat-widget`, `app/staff/inbox`) và TC-258 (số ngày trong `/chinh-sach-bao-mat` khớp `CHAT_RETENTION_DAYS`).
- Đã có sẵn và đối chiếu Pass: khách khác cuộc 404 chuẩn (TC-001, TC-002), nhân viên khác cụm (chat.scope / chat.stream), `?lastEventId=` sai / header ưu tiên / không lọt phạm vi (chat.stream.int), XSS (TC-273 E2E + message-bubble), log không chứa nội dung tin (chat.log.int).
- Kiểm tay qua curl trên API của branch: khach2@ GET cuộc của customer@ → 404, GET /messages → 404, inbox → 403; `/api/chat/stream` ẩn danh → 401 JSON; log API không chứa nội dung tin.

### Kiểm trình duyệt (bản build local, Playwright, Chromium)

Pass: khách ↔ nhân viên 2 context (tin ≤ vài giây, tiêu đề "(n)", "đang gõ", "Đã xem", ngắt SSE rồi nối lại không mất / trùng tin, kết thúc + mở cuộc mới, 2 tab), HTML hiện nguyên văn, ẩn danh không gọi `/api/chat/*`, đăng nhập quay lại đúng trang, khách bị chặn ở `/staff/inbox`, Hộp thư 2 cột 1280px và 2 màn 375px, widget chat 375px. Chưa làm bằng tay (thuộc thủ công): ngoài giờ (TC-281), bàn phím ảo / thiết bị thật (TC-282), NVDA, Safari / Firefox, Lighthouse đo lại.

**Dữ liệu để lại trong DB dev:** cuộc #12 (customer@ ↔ Sân thể thao Ánh Dương, đang mở) cùng các cuộc / tin do E2E tạo; seed lại sẽ xoá. Servers đã tắt.

## Kết quả lệnh
```
api: npm run lint OK · npm run typecheck OK · npm test: 195 file, 3349 test Pass (+ 1 test mới sau đó, chat module 17 file / 138 test Pass)
web: npm run lint OK · npm run typecheck OK · npm test: 211 file, 3052 test, lần đầu 2 timeout 5s (robots, booking-page) do tải, chạy riêng Pass; + 7 test mới ở live-chat.static.test.ts Pass
web: npm run build OK (SITE_URL, API_URL đặt)
E2E (live-chat.spec.ts + chat-widget + mobile Hộp thư) trên next start :5620 + API branch :5000, DB dev: 13 Pass, TC-271 bỏ qua, TC-267 và Hộp thư 375px Pass sau khi có cuộc mở (LC-QA-2)
```
