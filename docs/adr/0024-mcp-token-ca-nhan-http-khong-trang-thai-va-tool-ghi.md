# ADR-0024: MCP qua token cá nhân băm SHA-256, Streamable HTTP không trạng thái, tool ghi không qua thẻ xác nhận web

- **Ngày:** 2026-12-10
- **Trạng thái:** Chấp nhận (2026-12-10, cùng design.md của mcp-server)

## Bối cảnh

Bước 25 mở bộ tool của trợ lý AI (ADR-0023) cho ứng dụng AI của chính người dùng (Claude Code, Claude Desktop, VS Code) qua giao thức MCP.

Có bốn ràng buộc:

1. **Không có cookie.** Ứng dụng AI không có phiên đăng nhập trên trình duyệt. Dự án không làm OAuth (ngoài phạm vi), nên cần một bí mật dài hạn do người dùng tự dán vào.
2. **Quyền theo người dùng.** Quyền phải tính theo vai trò và cụm hiện tại trong DB (ADR-0008, ADR-0011), không theo lúc cấp token.
3. **Không có chỗ cho thẻ xác nhận.** ADR-0023 chọn "chỉ đề xuất, người dùng bấm xác nhận trên web". MCP không có giao diện web để đặt thẻ đó, mà roadmap lại cần Quản lý tạo việc và Nhân viên cập nhật việc từ IDE.
4. **Hạ tầng hiện có.** Một instance trên Railway, web Next đứng trước API (rewrites `/api/*`).

## Các phương án

### Xác thực

1. **JWT ký, sống lâu:**
   - Ưu: không cần bảng.
   - Nhược: không thu hồi được từng token. Muốn thu hồi lại phải lưu danh sách đen, và không có "lần dùng gần nhất".
2. **Token ngẫu nhiên, lưu bản gốc trong DB:**
   - Ưu: đơn giản.
   - Nhược: lộ DB (bản backup, ảnh chụp) là lộ mọi token.
3. **Token ngẫu nhiên 256 bit, DB chỉ lưu SHA-256, tra theo hash (index UNIQUE):**
   - Thu hồi tức thì, có hạn và "lần dùng gần nhất".
   - Lộ DB không lộ token.
   - Chuỗi ngẫu nhiên 256 bit không cần hàm băm chậm (bcrypt) như mật khẩu, nên không thêm độ trễ cho mỗi request.

### Transport

1. **stdio** (gói chạy trên máy người dùng):
   - Nhược: người dùng phải cài Node và gói; dự án phải phát hành gói; không dùng được với connector từ xa.
2. **Streamable HTTP có session:**
   - Nhược: giữ trạng thái trong bộ nhớ, cần sticky session khi nhiều instance, có luồng SSE dài khi đi qua rewrites của Vercel.
   - Dự án không cần thông báo do máy chủ chủ động gửi.
3. **Streamable HTTP không trạng thái, chỉ trả JSON:**
   - Mỗi POST tạo một `Server` + transport rồi đóng.
   - GET / DELETE trả 405, đúng spec khi không có luồng SSE.

### Tool ghi

1. **Giữ đúng ADR-0023:** MCP chỉ đọc, ghi phải qua web.
   - Nhược: bỏ mất mục tiêu "giao việc từ IDE" của roadmap.
2. **Đề xuất + xác nhận qua liên kết web:** tool tạo đề xuất, người dùng mở link để bấm xác nhận.
   - Nhược: thêm một vòng mở trình duyệt cho thao tác nhỏ (tạo việc). Kho đề xuất trong bộ nhớ lại thêm trạng thái.
3. **Elicitation của MCP** (máy chủ hỏi người dùng qua client):
   - Nhược: cần session / SSE, và không phải client nào cũng hỗ trợ. Không hợp với transport không trạng thái.
4. **Ghi trực tiếp, nhưng giới hạn hẹp và nhiều lớp bảo vệ ở máy chủ:**
   - Dựa vào việc client MCP hỏi người dùng duyệt từng lần gọi tool. Claude Code và Claude Desktop đều làm vậy mặc định.

## Quyết định

### Xác thực: phương án 3

- **Định dạng token:** `sfm_pat_` + base64url(32 byte). Tiền tố cố định để gitleaks bắt được khi lỡ commit.
- **Lưu trong DB:** `token_hash` CHAR(64) UNIQUE, `token_prefix`, `last4`, `scope` (READ / READ_WRITE), `expires_at` (30 / 90 ngày), `revoked_at`, `last_used_at`.
- **Kiểm mỗi request:**
  - Header `Authorization: Bearer` phải khớp định dạng.
  - Tra theo hash, rồi `timingSafeEqual` thêm một lớp.
  - Token chưa thu hồi, chưa hết hạn; `users.is_active`.
  - Vai trò đọc từ DB. Mọi lỗi trả **cùng một** câu 401.
- **Không dùng cookie** ở `/api/mcp`, nên không có CSRF.
- **Kiểm header `Origin`:** có mà lạ → 403, theo spec để chống DNS rebinding.
- **Thu hồi:** đổi mật khẩu thu hồi mọi token (trong cùng transaction). Tài khoản ngừng hoạt động thì token bị từ chối nhưng không bị thu hồi (BR-04).
- **Riêng tư:** token chỉ trả một lần khi tạo; không log; không đưa vào `AuthInfo` của SDK.

### Transport: phương án 3

- Endpoint `POST /api/mcp` đi qua domain web (rewrites + `proxy.ts`), nên rate limit theo IP dùng lại `clientKey`.
- Dùng lớp `Server` cấp thấp của `@modelcontextprotocol/sdk` (ghim 1.32.2):
  - Danh sách tool lọc theo vai trò và loại token.
  - JSON schema sinh bằng `toolJsonSchema` có sẵn.
  - Mỗi tool tự parse Zod **một lần** trong `runTool` (dùng chung với chat).

### Tool ghi: phương án 4, với các lớp bảo vệ bắt buộc

1. **Chỉ 2 tool ghi, không xoá được gì:**
   - `tao_viec`: Quản lý tạo việc.
   - `cap_nhat_viec`: Nhân viên chuyển trạng thái việc của chính mình, phải gửi `phien_ban`.
   - Không có tool đặt / huỷ / check-in / dời đơn hay sửa / xoá / kéo thả việc.
2. **Token mặc định Chỉ đọc.** Muốn ghi, người dùng phải chủ động tạo token "Đọc và ghi". Token Chỉ đọc không thấy tool ghi, và gọi thẳng theo tên thì nhận `MCP_TOKEN_READONLY`.
3. **Annotation:** tool ghi được khai báo `readOnlyHint: false`, `destructiveHint: false`, `idempotentHint: false` để client hỏi duyệt. Spec coi annotation là không tin cậy, nên đây chỉ là gợi ý, **không** phải lớp bảo vệ chính.
4. **Ghi qua đúng service của Kanban:**
   - Khoá `task_boards`, kiểm phiên bản (ADR-0013), giới hạn 500 việc mở, quy tắc demo, kiểm cụm của người làm.
   - `createdBy` / người thao tác luôn là chủ token.
   - Dùng **chung** bộ đếm ghi 120 / 15 phút / tài khoản với web.
5. **Truy vết:** log siêu dữ liệu mỗi lần gọi (token id, người dùng, tool, kết quả), không ghi nội dung.

## Hệ quả

- **Dễ hơn:**
  - Người dùng chỉ dán URL + token. Chạy được với Claude Code, VS Code và connector tuỳ chỉnh của Claude (connector cần bản deploy công khai HTTPS, vì kết nối đi từ cloud Anthropic).
  - Không thêm trạng thái trong bộ nhớ ngoài bộ đếm.
  - Logic tool không bị nhân đôi giữa chat và MCP.
- **Khó hơn / chấp nhận:**
  - Một lệnh ghi có thể chạy mà người dùng không duyệt, nếu client tắt bước hỏi hoặc người dùng bấm "luôn cho phép". Phạm vi bị chặn ở mức tạo / chuyển việc, sửa lại được trên Kanban.
  - `tao_viec` gọi lặp có thể tạo trùng.
  - Ứng dụng chỉ hỗ trợ OAuth thì không kết nối được.
- **Việc thêm:**
  - Bảng `mcp_tokens`, biến `MCP_ENABLED`, luật gitleaks `sfm_pat_`.
  - Rate limit / quota trong bộ nhớ phải chuyển sang Redis khi chạy nhiều instance.
  - Muốn thêm tool ghi nào khác qua MCP (đặt / huỷ đơn…) phải có ADR mới. Ít nhất phải có một lớp xác nhận ở máy chủ như phương án 2, vì các thao tác đó dính tiền và lịch của khách.
- **Thay ADR-0023 ở điểm:** "Tool ghi của MCP sẽ cần ADR riêng nếu bỏ bước xác nhận". ADR này là ADR riêng đó, chỉ áp cho 2 tool trên.
