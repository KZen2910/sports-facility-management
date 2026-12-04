# ADR-0017: Real-time bằng SSE qua rewrite cùng tên miền, hub phát sự kiện trong tiến trình

- **Ngày:** 2026-11-30
- **Trạng thái:** Chấp nhận (2026-11-30)

## Bối cảnh
Bước 17 (chat với nhân viên) cần đẩy sự kiện từ máy chủ xuống trình duyệt: tin mới tới bên kia trong ≤ 2 giây, "đang gõ", "đã xem", số chưa đọc. Bước 18 (lưới giờ real-time) sẽ dùng lại hạ tầng này. Chủ dự án đã chốt dùng SSE (BR-07). Các ràng buộc:

- **Cookie phiên là cookie bên thứ nhất** của tên miền Vercel. Trình duyệt chỉ gọi `/api/*` cùng tên miền, Next chuyển tiếp sang Railway (ADR-0002). API tin `x-client-ip` nhờ `x-internal-key`.
- **Proxy của Vercel giới hạn external rewrite 120 giây** ("Proxied request timeout", `vercel.com/docs/limits`). Tài liệu không nói rõ proxy stream hay gom buffer.
- **Quyền theo cụm có hiệu lực ngay** (ADR-0011). Tài khoản bị ngừng hoặc đổi mật khẩu phải mất quyền ngay (ADR-0008, ADR-0012). Hai điều này phải đúng **cho mỗi sự kiện**, không chỉ lúc mở luồng.
- **Bản 1 chạy một tiến trình API**, không có Redis. Email đã chọn mô hình "phát sau commit trong tiến trình" (ADR-0014).

## Các phương án
1. **A – SSE qua rewrite cùng tên miền, máy chủ chủ động xoay luồng 90 giây, hub trong tiến trình.**
   - Ưu:
     - Giữ nguyên ADR-0002: cookie, CORS, rate limit theo `x-client-ip`.
     - Không thêm hạ tầng.
     - Xoay luồng giúp luôn dưới 120 giây, và `requireAuth` chạy lại theo chu kỳ.
   - Nhược:
     - Mỗi tab nối lại khoảng 0,7 lần / phút.
     - Phụ thuộc proxy Vercel không gom buffer, cần thử trên preview.
2. **B – Trình duyệt nối thẳng API Railway.**
   - Cookie của tên miền Railway là cookie bên thứ ba, cần `SameSite=None`, và Safari ITP chặn. Vì vậy phải dùng **vé** ngắn hạn: `POST /api/chat/stream-ticket` qua rewrite trả vé HMAC dùng một lần, hạn 60 giây, rồi `EventSource` nối `https://<api>/api/chat/stream?ticket=`.
   - Ưu: không vướng proxy Vercel, luồng dài được.
   - Nhược:
     - Thêm CORS cho origin web.
     - Vé nằm trong URL, có thể bị log.
     - Rate limit theo `req.ip` thay cho `x-client-ip`.
     - Thêm biến `NEXT_PUBLIC_REALTIME_URL`.
     - Thêm một đường xác thực thứ hai phải review bảo mật.
3. **C – WebSocket (Socket.io).**
   - Nhược: không đi qua rewrite của Vercel; cần phương án B và thêm thư viện. Chủ dự án đã chốt SSE.
4. **D – Polling REST mỗi 2 giây.**
   - Ưu: đơn giản.
   - Nhược: tốn request (rate limit), "đang gõ" kém, không đúng quyết định BR-07.

Về cách phát sự kiện:
- (i) **Hub trong bộ nhớ**, phát sau commit, lọc người nhận bằng một câu SQL mỗi sự kiện.
- (ii) Redis pub/sub: chạy được nhiều instance, nhưng thêm dịch vụ.
- (iii) Bảng sự kiện trong MySQL + vòng đọc: bền, nhưng tăng độ trễ và tải DB.

## Quyết định
Chọn **A + (i)**. Phương án **B** là dự phòng, chỉ dùng khi thử trên Vercel preview cho thấy luồng bị gom buffer hoặc mất tin.

- Luồng `GET /api/chat/stream`:
  - xác thực bằng cookie (`requireAuth`);
  - heartbeat `: ping` 20 giây; máy chủ gửi `rotate` và đóng sau 90 ± 10 giây;
  - `retry: 2000`;
  - header `Cache-Control: no-store, no-transform` và `X-Accel-Buffering: no`.
- Chỉ sự kiện lưu bền (`message`) có `id:`. Khi nối lại, máy chủ bắt kịp theo `Last-Event-ID` bằng truy vấn DB trong phạm vi người xem, web khử trùng theo `id`. Sự kiện tạm (`typing`, `read`, `conversation`) không bắt kịp; web refetch sau khi nối lại.
- Hub (`api/src/lib/realtime/hub.ts`) không biết nghiệp vụ.
- `publishChat(event)` chỉ gọi **sau commit, ngoài transaction**, không ném lỗi (cùng quy tắc ADR-0014).
- Trước khi gửi mỗi sự kiện, hub chạy một câu đọc thường để lấy người nhận còn quyền: `is_active`, `token_version` khớp, khách của cuộc, hoặc `staff_venues` của cụm, hoặc ADMIN. `token_version` lệch thì luồng nhận `session-expired` và bị đóng.
- Giới hạn: 5 luồng / tài khoản (luồng mới đẩy luồng cũ nhất), 1000 luồng / tiến trình (503). `hub.closeAll()` chạy khi SIGTERM, trước `server.close()`.
- Widget: chat với nhân viên là **chế độ riêng** của khung chat (`mode: "bot" | "staff"`), nạp lười ở tầng 1b. Nó không là một `AnswerSource`, vì `AnswerSource` là hỏi-đáp một lượt, còn chat nhân viên là hội thoại được đẩy tới. `AnswerSource` giữ cho bot / AI (bước 24). Tầng 0 chỉ nạp phần đếm chưa đọc khi vai trò là `CUSTOMER`, nên người chưa đăng nhập không có SSE (ngân sách ADR-0016 giữ nguyên).

## Hệ quả
- **Dễ hơn:**
  - Không đổi cookie, CORS, cách đếm IP; không thêm dịch vụ.
  - Quyền đúng tới từng sự kiện.
  - Bước 18 thêm kênh công khai vào cùng hub.
- **Khó hơn / giới hạn:**
  - **Chỉ chạy 1 instance API.** Hub, ngưỡng "đang gõ" và rate limit đều nằm trong bộ nhớ. Ghi vào `docs/deploy.md`.
  - Mỗi sự kiện tốn 1 câu SQL (bỏ qua khi không ai đang nối).
  - Nối lại định kỳ cộng thêm request; đã có trần IP riêng cho request có phiên.
- **Việc về sau:**
  - Chạy nhiều instance: thay ruột `publishChat` bằng Redis pub/sub (mỗi instance lọc người nhận cho client của mình), rate limit dùng store Redis. Viết ADR mới thay thế phần (i).
  - Nếu proxy Vercel không ổn định: làm phương án B, có review bảo mật riêng cho vé.
- ADR-0016: cập nhật mục Hệ quả ("Bước 17 thêm một `AnswerSource` mới") thành "chat nhân viên là chế độ riêng, xem ADR-0017" khi thiết kế được duyệt.

## Cập nhật 2026-12-02 (review bảo mật live-chat)
- **Tài khoản demo dùng chung (TB-1):** với tài khoản trong `DEMO_READONLY_EMAILS` hoặc `SEED_ACCOUNT_EMAILS` (chỉ khi chế độ demo bật), khoá đếm rate limit chat và nhóm tính trần 5 luồng gồm cả IP (`user:<id>:<clientKey>`). Một người thao tác nhiều không dùng hết hạn mức hay đá luồng của người khác.
- **Trần luồng đồng thời (TB-2):** thêm 20 luồng / IP (`clientKey`); CUSTOMER tối đa 80% trần tiến trình (800 / 1000), phần còn lại dành cho STAFF / ADMIN. Vượt trần hoặc API đang tắt: 503 `SERVER_BUSY`. Hạn chế đã biết: nhiều người sau một NAT (Wi-Fi trường học) chung 20 luồng.
- **Đăng xuất (T-3):** `POST /api/auth/logout` đóng các luồng SSE của đúng phiên đó (hub lưu mã băm SHA-256 của JWT, gửi `session-expired`). JWT không bị thu hồi phía máy chủ nên đây chỉ là đóng luồng.
- **Hạn mức khách (T-5):** `chatLimiter` theo tài khoản: CUSTOMER 300 / 15 phút, STAFF / ADMIN 900 / 15 phút.
- **Bắt kịp (T-1) và mốc:** mốc `Last-Event-ID` / `lastEventId` tìm theo phạm vi người xem (ngoài phạm vi → `resync`); sự kiện `ready` kèm `lastEventId` (id tin mới nhất trong phạm vi) để client luôn có mốc.
- Origin check toàn API (T-2) nằm ngoài phạm vi chức năng này; ghi vào mô tả Pull Request.

## Cập nhật 2026-12-04 (chấp nhận) (bước 18 realtime-slots)
- Kênh công khai **không** nằm chung đối tượng với hub chat như câu "Bước 18 thêm kênh công khai vào cùng hub" ở trên: dùng `publicHub` riêng (`lib/realtime/public-hub.ts`), chung phần SSE cấp thấp (`lib/realtime/sse.ts`). Client công khai không có tài khoản; trần riêng 500 / tiến trình, 10 / IP. Chat giữ 1000 / 20 / 80 %, nên khách vãng lai không chiếm chỗ của nhân viên.
- Sự kiện chỉ báo "cụm + ngày đổi" hoặc "cụm đổi cấu hình", phát sau commit bằng `publishSlots()`, ≤ 1 câu đọc mỗi lần phát, 0 khi không ai nghe. Web tải lại API lưới.
- Luồng công khai và API lưới có bộ đếm IP riêng (60 / phút, 1500 / 15 phút), không trừ vào mức chung 300 để việc xem lưới không chặn đặt sân.
- **Bổ sung sau review bảo mật (2026-12-04):** (1) khoá đếm của lưới, luồng và trần IP của `publicHub` gom IPv6 theo **/48** thay vì /56: một dải /48 có 256 khoá /56, mỗi khoá 1500 / 15 phút ≈ 427 request / giây, vượt thông lượng ~290 request / giây của một tiến trình. (2) Trần **toàn tiến trình** cho `GET /availability`: tối đa 100 request đang chạy, vượt thì `503 SERVER_BUSY` ngay (web đã có fallback 60 giây); bộ đếm theo IP không ngăn được nhiều IP cùng đòi lưới. (3) Khoá nội bộ đúng nhưng `x-client-ip` sai định dạng → khoá riêng `internal-badip` (60 / 15 phút), không rơi về `req.ip`. (4) Log truy cập che `x-client-ip`, `x-forwarded-for`; dòng 200 của luồng công khai ở mức debug.
- **Cập nhật 2026-12-04: dedupe theo tab** (`?tab=<uuid v4>`: web giữ trong bộ nhớ trang và qua lần tải lại bằng `sessionStorage` đọc-xong-xoá + `pagehide`; mỗi trang chỉ nghe một cụm, khoá IP + tab không gồm cụm; luồng mới đóng im lặng luồng cũ và không tính thêm chỗ; thiếu / sai `tab` thì hành vi cũ) để luồng "ma" do Vercel không báo đóng không làm cạn trần 10 / IP. Chi tiết: design mục 8.
- Giữ giới hạn 1 instance, xoay 90 ± 10 giây, cờ mở đầu 250 ms. Chi tiết: `docs/features/realtime-slots/design.md`.
