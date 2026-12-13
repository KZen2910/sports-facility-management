# ADR-0031: Mã OTP đặt lại mật khẩu – bảng `password_reset_codes`, băm HMAC-SHA256 và xử lý yêu cầu gửi mã sau response

- **Ngày:** 2026-12-13
- **Trạng thái:** Chấp nhận (2026-12-13, duyệt cùng `docs/features/forgot-password-otp/design.md`); sửa 2026-12-14 (QD-1 – chống khoá khôi phục tài khoản, xem mục "Sửa đổi 2026-12-14")
- **Liên quan:** ADR-0008 (`token_version`), ADR-0014 (email gửi sau commit trong tiến trình), ADR-0015 (bí mật HMAC riêng cho mã QR), ADR-0030 (bảng `sessions`, `revokeUserSessions`)

## Bối cảnh
Chức năng `forgot-password-otp` cho mọi vai trò đặt lại mật khẩu bằng mã 6 chữ số gửi qua email. Có bốn ràng buộc:

- **Không gian mã nhỏ:** chỉ có 10^6 mã. Ai đọc được bảng (bản sao lưu, SQL injection, ảnh chụp DB) sẽ thử hết 10^6 mã trong vài giây nếu mã chỉ băm SHA-256 thường. bcrypt cost 10 chỉ làm việc này chậm lại, mất khoảng một ngày CPU, nên vẫn dò ra được.
- **Không lộ email (BR-05):** email có tài khoản hay không, response gửi mã phải giống hệt nhau, cả về **thời gian**. Nhánh có tài khoản phải chạy transaction (khoá `users`, đếm mã trong 1 giờ, INSERT) còn nhánh không có tài khoản thì không, nên nếu chờ xong việc mới trả response thì chênh vài ms đến vài chục ms.
- **Đồng thời:** hai request gửi mã song song không được vượt luật 60 giây / 5 mã một giờ. Hai request đặt lại song song chỉ được dùng mã một lần, và số lần sai không được vượt 5.
- **Thu hồi phiên:** đặt lại mật khẩu tăng `token_version`, nên theo ADR-0030 phải gọi `revokeUserSessions` trong cùng transaction. Đã có test tĩnh kiểm quy tắc này.

## Các phương án
**Lưu mã**
1. **Bảng riêng `password_reset_codes`, mã băm HMAC-SHA256 với bí mật máy chủ `PASSWORD_RESET_SECRET`** (khác `JWT_SECRET` / `CHECKIN_QR_SECRET`). Không có bí mật thì không dò offline được. Phép so sánh chỉ mất vài µs nên nhánh "băm giả" có đúng cùng chi phí. Nhược điểm: thêm một biến môi trường bắt buộc khi production.
2. **Bảng riêng, mã băm bcrypt:** không cần thêm bí mật. Nhược điểm: không gian 10^6 vẫn dò offline được trong khoảng một ngày CPU, mỗi lần gửi hoặc kiểm mã tốn khoảng 70 ms CPU, và nhánh không có tài khoản phải chạy thêm `bcrypt.compare` giả.
3. **Thêm cột trên `users` (`reset_code_hash`, `reset_expires_at`, `reset_attempts`):** không thêm bảng. Nhược điểm: không đếm được "5 mã / 1 giờ" (cần lịch sử), không giữ được nhiều mã cùng hiệu lực, dữ liệu ngắn hạn lẫn vào bảng người dùng, và mỗi lần ghi mã lại chạm dòng `users`.
4. **Mã không lưu DB, ký HMAC như mã QR (ADR-0015):** không đánh dấu "đã dùng" được và không đếm lần sai được, nên không đạt BR-03 / BR-04.

**Thời điểm xử lý yêu cầu gửi mã**
- **A. Xử lý xong mới trả response:** đơn giản. Nhược điểm: thời gian phản hồi lộ việc có tài khoản hay không (BR-05c).
- **B. Trả 202 ngay sau rate limit và `validate`, mọi việc phụ thuộc tài khoản chạy nền (`setImmediate`) trong tiến trình**, có trần số việc đang chờ. Thời gian phản hồi không phụ thuộc dữ liệu tài khoản. Nhược điểm: lỗi DB lúc xử lý không báo được cho người dùng (vì response đã chung), và việc nền mất nếu tiến trình tắt giữa chừng (chấp nhận được, giống ADR-0014).

## Quyết định
Chọn **phương án 1 + B**.

- Bảng `password_reset_codes` (`id`, `user_id` FK Cascade, `code_hash CHAR(64)`, `expires_at`, `failed_attempts`, `used_at`, `revoked_at`, `created_at`). Mã **còn hiệu lực** khi `used_at IS NULL AND revoked_at IS NULL AND expires_at > UTC_TIMESTAMP(3)`. Một tài khoản có thể có **nhiều** mã cùng còn hiệu lực (tối đa 5): tạo mã mới **không** huỷ mã cũ (QD-1).
- `code_hash = HMAC-SHA256(PASSWORD_RESET_SECRET, "pwreset:v1:" + userId + ":" + code)`, dạng hex. So sánh bằng `timingSafeEqual`. Nhánh không có tài khoản hoặc không có mã vẫn tính HMAC rồi so với một chuỗi băm giả cố định. Mã sinh bằng `crypto.randomInt(0, 1_000_000)` rồi thêm số 0 ở đầu cho đủ 6 chữ số. Bản rõ của mã chỉ có trong bộ nhớ, đi từ việc nền sang sự kiện email, không bao giờ vào DB, log, Sentry hay response.
- **Gửi mã:** `POST /api/auth/forgot-password` → limiter IP → `validate` → 202 ngay. Việc nền tìm user bằng câu đọc thường (không khoá, để tránh gap lock khi email không tồn tại). Nếu tài khoản tồn tại, đang hoạt động và không phải demo: mở transaction → `SELECT … FROM users WHERE id = ? FOR UPDATE` → kiểm lại `is_active` → kiểm 60 giây / 5 mã trong 1 giờ → INSERT (giữ nguyên mã cũ) → COMMIT → `notify(PASSWORD_RESET_CODE)`.
- **Đặt lại:** `POST /api/auth/reset-password`, xử lý đồng bộ. Băm bcrypt mật khẩu mới **trước** transaction (không giữ khoá trong lúc bcrypt chạy). Transaction: khoá `users` (theo id) → khoá **mọi** mã còn hiệu lực `FOR UPDATE` → so HMAC với từng dòng bằng `timingSafeEqual`, không dừng sớm (không có dòng nào thì vẫn so băm giả).
  - Không khớp dòng nào: **mọi** mã vừa khoá cùng tăng `failed_attempts`, mã đủ 5 lần sai thì đặt `revoked_at`, COMMIT rồi trả 400. Vì một lần sai tính cho mọi mã đang sống, có nhiều mã cùng lúc không cho kẻ đoán thêm lượt: 5 lần sai liên tiếp huỷ hết các mã đang có.
  - Khớp một dòng: cập nhật mật khẩu, tăng `token_version`, gọi `revokeAllTokens` (MCP) và `revokeUserSessions(reason PASSWORD_CHANGED)`, đánh dấu `used_at` cho mã khớp, đặt `revoked_at` cho mọi mã còn lại, COMMIT. Sau commit đóng SSE và gửi email báo đổi mật khẩu.
- **Thứ tự khoá:** `users → password_reset_codes → mcp_tokens → sessions`, khớp ADR-0030 (`sessions` luôn khoá sau cùng).
- Email OTP và email báo đổi mật khẩu thuộc nhóm "bảo mật": bắt buộc, không tính hạn mức 20 / người nhận và 10 / tài khoản, có tính hạn mức tổng `EMAIL_DAILY_LIMIT`, vẫn chặn `demo.local` khi production.
- Job dọn chạy mỗi 30 phút, xoá theo lô những dòng `created_at` quá 24 giờ.

## Hệ quả
- Thêm 1 bảng, 1 migration, 1 biến môi trường (`PASSWORD_RESET_SECRET`, bắt buộc khi production, không trùng hai bí mật kia), 1 job dọn, 2 loại email, 1 mã lỗi (`INVALID_RESET_CODE`).
- Đổi `PASSWORD_RESET_SECRET` thì mọi mã đang chờ hết hiệu lực (tối đa 10 phút, không ảnh hưởng gì khác).
- Gửi mã luôn trả 202, kể cả khi DB lỗi. Lỗi chỉ ghi log và báo Sentry, không có email hay mã trong đó.
- Test cần helper chờ việc nền xong (`drainPasswordResetJobs`, chỉ chạy khi `NODE_ENV=test`), giống `drain()` của email.
- Khi chạy nhiều instance: việc nền và hạn mức email vẫn theo từng tiến trình. Luật 60 giây / 5 mã nằm trong DB nên vẫn đúng.
- Test tĩnh `sessions.static.test.ts` phải thêm `passwordReset.service.ts` vào danh sách các đường tăng `token_version`.

## Sửa đổi 2026-12-14 (QD-1 – chống khoá khôi phục tài khoản)
**Vấn đề** (review bảo mật, mức Trung bình): bản đầu "mỗi tài khoản 1 mã, gửi mã mới huỷ mã cũ, 5 mã / 24 giờ". Kẻ xấu chỉ cần biết email, dùng nhiều IP gửi 5 yêu cầu là làm hết hạn mức trong ngày, và mỗi lần gửi lại huỷ mã nạn nhân vừa nhận, nên nạn nhân không đặt lại được mật khẩu đến 24 giờ.

**Quyết định** (chủ dự án duyệt 2026-12-14):
1. Gửi mã mới **không** huỷ mã cũ còn hiệu lực.
2. Hạn mức theo tài khoản **5 mã / 1 giờ** (cửa sổ trượt) thay cho 5 mã / 24 giờ. Cooldown 60 giây giữ nguyên. Job dọn vẫn xoá dòng quá 24 giờ.
3. Đặt lại so với **mọi** mã còn hiệu lực (`FOR UPDATE`, `timingSafeEqual` từng dòng, vẫn có so băm giả). Một lần sai tăng `failed_attempts` của mọi mã còn hiệu lực; mã đủ 5 lần sai bị huỷ. Thành công thì huỷ mọi mã còn lại.
4. Response và mã lỗi không đổi.

**Hệ quả:**
- Khoá khôi phục chỉ còn tối đa 1 giờ (khi kẻ xấu chiếm hết 5 lượt), và mã nạn nhân đã nhận không bị huỷ bởi việc gửi mã của người khác.
- Trần xác suất đoán trúng tăng từ ≈ 25 / 10^6 mỗi ngày lên ≈ 25 / 10^6 mỗi giờ mỗi tài khoản (mỗi mã chịu tối đa 5 lần sai, tối đa 5 mã / giờ). Vẫn bị rate limit đặt lại 5 / 15 phút / IP chặn. Chấp nhận.
- **Rủi ro còn lại (chấp nhận):** kẻ xấu biết email có thể cố ý nhập sai 5 lần để huỷ các mã đang có của nạn nhân. Bị chặn bởi rate limit IP; nạn nhân bấm "Gửi lại mã" sau 60 giây là có mã mới.
- Không cần đổi schema hay migration: cột và index hiện có đủ dùng.
