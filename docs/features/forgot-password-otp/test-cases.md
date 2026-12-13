# Test case: Quên mật khẩu bằng mã OTP (forgot-password-otp)

- **Slug:** `forgot-password-otp`
- **Yêu cầu:** [requirements.md](requirements.md) · **Thiết kế:** [design.md](design.md) · **ADR:** [ADR-0031](../../adr/0031-otp-dat-lai-mat-khau-bam-hmac-va-xu-ly-sau-response.md)
- **Lần chạy gần nhất:** 2026-12-14 (QA chạy test, bước 7): API 5520 pass / 0 fail / 2 skipped; web 5204 pass / 0 fail (1 lần fail giả do quá tải, chạy lại pass); E2E chỉ chạy trên CI
- **Phạm vi:** API `POST /api/auth/forgot-password`, `POST /api/auth/reset-password`, bảng `password_reset_codes`, băm HMAC, dispatcher email (2 sự kiện mới), job dọn, `PASSWORD_RESET_SECRET`; web `/forgot-password` + link ở `/login`, `/account/password`. Số TC bắt đầu từ TC-984 (TC-835..983 thuộc `account-tabs`).

**Quy ước cột "Loại":** `A` = Vitest + Supertest API / tích hợp (DB test thật, `MemoryTransport` cho email) · `V` = Vitest web (hàm thuần / Testing Library / test tĩnh) · `E` = E2E Playwright (**chỉ chạy trên CI**) · `T` = Thủ công, chờ nghiệm thu.
Nhóm ghi ở đầu cột "AC / BR": [TC] thành công · [L] lỗi · [B] biên · [BM] bảo mật. Tên file test là dự kiến. "Kết quả" ban đầu là `Chưa chạy` (hoặc `Thủ công – chờ nghiệm thu`).
File dự kiến viết tắt (thư mục `api/src/modules/auth/`): `pr.code` = `passwordReset.code.test.ts`; `pr.schema` = `auth.schema.test.ts` (thêm ca); `pr.request.int` = `passwordReset.request.int.test.ts`; `pr.reset.int` = `passwordReset.reset.int.test.ts`; `pr.race.int` = `passwordReset.concurrency.int.test.ts`; `pr.http` = `passwordReset.http.test.ts` (Supertest, limiter nhỏ); `pr.maint` = `passwordReset.maintenance.test.ts`; `pr.log` = `passwordReset.log.int.test.ts`; `pr.email` = `api/src/modules/notifications/passwordReset.email.test.ts`; `env` = `api/src/config/envSchema.test.ts`; `sess.static` = `api/src/lib/sessions/sessions.static.test.ts`. Web (`web/src/features/auth/`): `fp.web` = `components/forgot-password.test.tsx`; `fp.unit` = `auth-flash.test.ts`, `use-resend-countdown.test.ts`, `errors.test.ts`; `fp.e2e` = `web/e2e/forgot-password.spec.ts`.
Tài khoản: CUS/STAFF/ADMIN tạo trong test; DEMO = email trong `DEMO_READONLY_EMAILS` (xem `docs/api/README.md`). Test tích hợp lùi giờ bằng cách UPDATE `created_at` / `expires_at` trực tiếp.

## Danh sách test case

### 1. Gửi mã (US-01, US-03) – API

| Mã | AC / BR | Loại | Bước | Kết quả mong đợi | Cách chạy | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-984 | [TC] AC-01.2, BR-02, BR-03 | A | CUS hoạt động `an@gmail.com`; POST `{email:" An@Gmail.com "}` | 202 `{data:{accepted:true}}`, header `Cache-Control: no-store`; DB 1 dòng mã: `code_hash` 64 hex, `expires_at` ≈ +10 phút, `failed_attempts=0`; `MemoryTransport` có 1 thư gửi tới `an@gmail.com` (địa chỉ lưu trong DB) | `pr.request.int` | Pass |
| TC-985 | [TC] BR-03, BR-09 | A | Như trên; lấy mã trong thư | Mã trong thư là 6 số; `hashCode(userId, mã)` khớp `code_hash` trong DB | `pr.request.int` | Pass |
| TC-986 | [TC] BR-03, QD-1 | A | Gửi mã, chỉnh `created_at` lùi 61 giây, gửi lần 2 | Mã mới tạo; mã cũ **không** bị huỷ (`revoked_at` null); 2 mã cùng còn hiệu lực; mã cũ đặt lại → 204 | `pr.request.int` | Pass |
| TC-987 | [TC] AC-01.2, BR-05c | A | Transport giả chậm 2 giây; POST gửi mã | Response về dưới 500 ms (không chờ SMTP); thư vẫn tới sau khi `drainPasswordResetJobs()` | `pr.request.int` | Pass |
| TC-988 | [TC] BR-05c, ADR-0031 | A | Spy `prisma.user.findUnique` và sự kiện `finish` của response | Response (202) được gửi **trước** mọi truy vấn phụ thuộc tài khoản (kiểm cấu trúc thay cho đo ms) | `pr.request.int` | Pass |
| TC-989 | [BM] AC-01.3, BR-05a | A | Gửi mã cho 6 trường hợp: chưa đăng ký, ngừng hoạt động, DEMO, trong 60 giây, đã 5 mã/1 giờ, hợp lệ | Cả 6 cùng status 202, cùng body, cùng header (trừ `Date`); không nhánh nào trả `DEMO_ACCOUNT_READONLY` hay lỗi riêng | `pr.request.int` | Pass |
| TC-990 | [BM] AC-01.3, BR-01 | A | Cùng 6 trường hợp, đếm `password_reset_codes` và thư trong `MemoryTransport` | Chỉ trường hợp hợp lệ tạo 1 dòng mã và 1 thư; 5 trường hợp còn lại: 0 dòng mới, 0 thư | `pr.request.int` | Pass |
| TC-991 | [L] AC-01.4, BR-02 | A | POST: thiếu `email`; `""`; `"abc"`; 192 ký tự; body có trường lạ `{email, role:"ADMIN"}`; body không phải JSON | Tất cả 400 `BAD_REQUEST` (`details[].field`), không tạo mã, không thư | `pr.http` | Pass |
| TC-992 | [B] AC-01.4 | A | `email` đúng 191 ký tự hợp lệ định dạng | 202 (không 400); chuẩn hoá chữ thường | `pr.http` | Pass |
| TC-993 | [B] AC-03.2, BR-06 | A | Mã đầu tạo lúc t; gửi lại ở t+59s, rồi chỉnh t+61s và gửi lại | t+59s: 202 chung, không mã mới, mã cũ **vẫn đặt lại được**; t+61s: tạo mã mới, mã cũ **vẫn còn hiệu lực** (QD-1) | `pr.request.int` | Pass |
| TC-994 | [B] AC-03.3, BR-06 | A | (a) 4 mã trong 1 giờ, gửi lần 5; (b) 5 mã trong 1 giờ, gửi lần 6; (c) 5 mã nhưng mã cũ nhất 1 giờ 1 phút trước; (d) 5 mã, mã cũ nhất 59 phút trước | (a) tạo được; (b) không tạo, các mã còn hạn vẫn dùng được, response chung; (c) tạo được (cửa sổ trượt); (d) không tạo | `pr.request.int` | Pass |
| TC-995 | [B] BR-06 | A | 2 request gửi mã song song `Promise.all` cùng email, `drain` | Đúng 1 mã mới và 1 thư (`users FOR UPDATE` xếp hàng, request sau thấy cooldown); cả 2 đều 202 | `pr.race.int` | Pass |
| TC-996 | [B] BR-06 | A | CUS đã có 10 thư đặt sân trong ngày (chạm 10/tài khoản), rồi gửi 5 mã OTP; sau đó đặt `EMAIL_DAILY_LIMIT` đã cạn và gửi thêm | 5 thư OTP đều gửi được (không bị hạn 20 / 10); khi hạn mức tổng cạn → thư OTP không gửi, response vẫn 202 | `pr.email` | Pass |
| TC-997 | [B] AC-01.6, TQ-4 | A | Không đặt `SMTP_HOST` (dispatcher tắt); gửi mã hợp lệ | 202 như bình thường (không lộ cấu hình); log có `passwordReset.request result=created`; không lỗi | `pr.request.int` | Pass |
| TC-998 | [B] design 2.1 | A | Đang chạy 100 việc nền (trần `MAX_PENDING_RESET_JOBS`), gửi thêm 1 | Vẫn 202; việc bị bỏ, log `queue_full`, không mã mới | `pr.request.int` | Pass |
| TC-999 | [L] design 2.1 | A | Ép `prisma.$transaction` ném lỗi trong việc nền | Client đã nhận 202; process không crash; log ghi `causeName`, không có email, không có mã | `pr.request.int` | Pass |
| TC-1000 | [BM] BR-02 | A | Body gửi `email` chữ hoa / khoảng trắng của tài khoản A | Thư tới đúng địa chỉ đã lưu của A; không thư nào tới chuỗi lấy thô từ body | `pr.request.int` | Pass |

### 2. Đặt lại mật khẩu (US-02, US-04) – API

| Mã | AC / BR | Loại | Bước | Kết quả mong đợi | Cách chạy | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-1001 | [TC] AC-02.1, BR-08 | A | Có mã đúng; POST reset với `MatKhau2026` + nhập lại khớp | 204 không body, có `Set-Cookie` xoá cookie đăng nhập, **không** cấp cookie phiên mới; `password_hash` mới (bcrypt, ≠ bản rõ); mã có `used_at` | `pr.reset.int` | Pass |
| TC-1002 | [TC] AC-02.1 | A | Sau TC trên: đăng nhập bằng `MatKhau2026` rồi bằng mật khẩu cũ | Mật khẩu mới: 200; mật khẩu cũ: 401 | `pr.reset.int` | Pass |
| TC-1003 | [TC] AC-02.2 | A | Mã `012345` (số 0 đầu); gửi `"012345"`, `"012 345"`, `"012-345"` (mỗi lần một mã mới) | Cả 3 dạng đều đặt lại thành công (API bỏ khoảng trắng và `-`); số 0 đầu được giữ | `pr.reset.int` | Pass |
| TC-1004 | [TC] Q9, BR-08 | A | Đặt lại khi mật khẩu mới trùng mật khẩu cũ | 204 (không bắt khác mật khẩu cũ) | `pr.reset.int` | Pass |
| TC-1005 | [TC] BR-10, AC-04.2 | A | CUS có 3 phiên (3 lần đăng nhập) + 2 token MCP; reset thành công | Mỗi phiên cũ gọi `/api/me` → 401; 2 token MCP có `revoked_at`; `token_version` +1 đúng một lần; `sessions.revoke_reason=PASSWORD_CHANGED`; `hub.closeUserSessions(userId)` được gọi (SSE đóng) | `pr.reset.int` | Pass |
| TC-1006 | [TC] AC-05.5, Q8 | A | Đang đăng nhập (cookie hợp lệ) gọi reset với mã đúng của chính mình | 204; chính cookie đó gọi `/api/me` → 401 | `pr.reset.int` | Pass |
| TC-1007 | [TC] AC-04.1, BR-11 | A | Reset thành công | Thư "Mật khẩu của bạn đã được thay đổi" tới địa chỉ tài khoản, gửi **sau commit** | `pr.reset.int` | Pass |
| TC-1008 | [TC] BR-10 | A | Tài khoản đã có bộ đếm đăng nhập sai, reset thành công | Bộ đếm đăng nhập sai không bị xoá | `pr.reset.int` | Pass |
| TC-1009 | [BM] BR-10, ADR-0030 | V | Test tĩnh `sess.static`: file có `tokenVersion: { increment` phải có `revokeUserSessions`; danh sách `arrayContaining` có `passwordReset.service.ts` | Pass; xoá lời gọi `revokeUserSessions` khỏi service thì test Fail | `sess.static` | Pass |
| TC-1010 | [L] AC-02.3, BR-05b | A | Reset với mã **sai** | 400 `INVALID_RESET_CODE`, câu "Mã xác nhận không đúng hoặc đã hết hạn…"; mật khẩu không đổi; `failed_attempts`=1; body không có số lần còn lại | `pr.reset.int` | Pass |
| TC-1011 | [BM] AC-02.3, BR-05b | A | 8 lý do thất bại: mã sai; quá 10 phút; đã dùng; bị huỷ do mã khác của tài khoản đặt lại thành công; bị huỷ do sai 5 lần; email chưa đăng ký; DEMO (chèn tay dòng mã hợp lệ); ngừng hoạt động | Cả 8 cùng status 400, cùng `error.code`, cùng `message`, cùng cấu trúc body | `pr.reset.int` | Pass |
| TC-1012 | [B] BR-03 | A | `expires_at` = now+2s dùng mã đúng; `expires_at` = now-1s dùng mã đúng | now+2s: 204; now-1s: 400 `INVALID_RESET_CODE` | `pr.reset.int` | Pass |
| TC-1013 | [B] AC-02.4, BR-04 | A | Nhập sai 4 lần liên tiếp, lần 5 nhập **đúng** | Sau 4 lần sai `revoked_at` còn null, `failed_attempts`=4; lần 5 đúng → 204 (ranh giới: huỷ ở lần sai thứ 5, không phải thứ 4) | `pr.reset.int` | Pass |
| TC-1014 | [B] AC-02.4, BR-04 | A | Nhập sai đúng 5 lần, rồi lần 6 nhập **đúng** mã | Lần sai thứ 5: `revoked_at` có giá trị; lần 6 đúng vẫn 400 `INVALID_RESET_CODE`, mật khẩu không đổi; sau đó gửi mã mới (lùi cooldown) thì đặt lại được | `pr.reset.int` | Pass |
| TC-1015 | [L] AC-02.2 | A | Mã `12345`, `1234567`, `12a456`, `""`, thiếu `code` | 400 `BAD_REQUEST`, trường `code`: "Mã xác nhận gồm 6 chữ số"; `failed_attempts` không đổi | `pr.schema` | Pass |
| TC-1016 | [L] AC-02.5, BR-04 | A | Mã **đúng**; mật khẩu mới: `""`, 7 ký tự, 65 ký tự, chỉ chữ, chỉ số; nhập lại không khớp / thiếu | 400 `BAD_REQUEST` với đúng câu `AUTH_MESSAGES` ("Vui lòng nhập mật khẩu", "Mật khẩu cần ít nhất 8 ký tự, gồm cả chữ và số", "Mật khẩu tối đa 64 ký tự", "Vui lòng nhập lại mật khẩu", "Mật khẩu nhập lại không khớp"); `failed_attempts` không tăng, mã **chưa mất**, lần sau đúng vẫn thành công | `pr.schema`, `pr.reset.int` | Pass |
| TC-1017 | [B] AC-02.5 | A | Mật khẩu đúng 8 và đúng 64 ký tự hợp lệ; trường lạ trong body | 8 / 64 ký tự: 204; trường lạ: 400 | `pr.schema` | Pass |
| TC-1018 | [BM] AC-02.3 | A | Mã của user A nhưng gửi kèm email user B (B có mã riêng) | 400 `INVALID_RESET_CODE`; `failed_attempts` mã B +1; mật khẩu hai bên không đổi (băm gắn `userId`) | `pr.reset.int` | Pass |
| TC-1019 | [B] AC-02.3 | A | Reset thành công, rồi dùng lại chính mã đó | 400 `INVALID_RESET_CODE` (đã dùng) | `pr.reset.int` | Pass |
| TC-1020 | [B] BR-03, AC-02.9 | A | Gửi mã lần 1, lùi cooldown, gửi lần 2; dùng mã lần 1 rồi mã lần 2 | Mã 1: 204 (mã cũ vẫn hiệu lực); mã 2: 400 `INVALID_RESET_CODE` (bị huỷ khi mã 1 đặt lại thành công, `revoked_at` có giá trị) | `pr.reset.int` | Pass |
| TC-1021 | [L] AC-02.8 | A | Nhận mã; Quản lý ngừng tài khoản (`is_active=false`); reset với mã đúng | 400 `INVALID_RESET_CODE`; mật khẩu và `token_version` không đổi | `pr.reset.int` | Pass |
| TC-1022 | [BM] BR-12, BR-01 | A | DEMO: chèn tay dòng mã đúng cho email demo; reset | 400 `INVALID_RESET_CODE` (không phải 403 `DEMO_ACCOUNT_READONLY`); mật khẩu demo không đổi | `pr.reset.int` | Pass |
| TC-1023 | [BM] BR-05c | A | Spy `bcrypt.hash` và `dummyVerify` khi reset email không tồn tại / không có mã còn hiệu lực | `bcrypt.hash` chạy ở **mọi** nhánh (1 lần, trước transaction); `dummyVerify` chạy ở nhánh không tài khoản và nhánh không có mã | `pr.reset.int` | Pass |
| TC-1024 | [B] AC-02.6 | A | 2 request reset cùng mã đúng, `Promise.all` | Đúng 1 request 204, 1 request 400 `INVALID_RESET_CODE`; `token_version` +1 (không +2); đúng 1 thư "đã thay đổi" | `pr.race.int` | Pass |
| TC-1025 | [B] BR-04 | A | 10 request cùng mã **sai**, `Promise.all` | `failed_attempts` chốt ở 5 (không vượt), `revoked_at` có giá trị; mọi request 400 | `pr.race.int` | Pass |
| TC-1026 | [B] BR-04, BR-10 | A | 1 request mã đúng + 5 request mã sai song song | Kết quả nhất quán: đúng thắng khoá trước thì 204 và mã `used_at`; ngược lại mã bị huỷ và mọi request 400; không bao giờ cả hai | `pr.race.int` | Pass |
| TC-1027 | [B] BR-10 | A | Ép lỗi giữa chừng (mock `revokeUserSessions` ném lỗi) | Rollback toàn bộ: mật khẩu cũ giữ, `token_version` giữ, token MCP chưa thu hồi, mã chưa `used_at`; không có thư | `pr.reset.int` | Pass |
| TC-1028 | [L] design 2.2 | A | Mô phỏng lỗi chờ khoá 1205 / transaction quá giờ | 503 `SERVER_BUSY`, câu chung, không lộ chi tiết kỹ thuật | `pr.reset.int` | Pass |

### 2b. Nhiều mã còn hiệu lực, chống khoá khôi phục (QD-1, 2026-12-14)

| Mã | AC / BR | Loại | Bước | Kết quả mong đợi | Cách chạy | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-1103 | [B] BR-04, QD-1 | A | Mã A còn hiệu lực đã sai 4 lần; tạo mã B (lùi cooldown); nhập sai 1 lần; rồi nhập sai thêm 4 lần | Sau lần sai đầu: A `failed_attempts`=5, `revoked_at` có giá trị; B `failed_attempts`=1, còn hiệu lực (B đúng vẫn 204 nếu nhập lúc này). Sau 4 lần sai tiếp: B=5, bị huỷ; không mã nào còn hiệu lực | `pr.reset.int` | Pass |
| TC-1104 | [TC] AC-02.9, BR-03, BR-10 | A | Có mã A và mã B cùng còn hiệu lực; (a) đặt lại bằng mã B; (b) dữ liệu mới, đặt lại bằng mã A | (a) 204; B có `used_at`, A có `revoked_at`; (b) 204; A có `used_at`, B có `revoked_at`; sau đó mã còn lại → 400 `INVALID_RESET_CODE` | `pr.reset.int` | Pass |
| TC-1105 | [BM] QD-1, BR-06 | A | Nạn nhân nhận mã V; kẻ xấu gửi 4 yêu cầu gửi mã cho email nạn nhân (IP khác nhau, lùi cooldown giữa các lần); nạn nhân đặt lại bằng V; lặp lại kịch bản khi đã đủ 5 mã trong 1 giờ, rồi lùi mã cũ nhất quá 1 giờ và gửi lại | V vẫn còn hiệu lực sau 4 lần gửi của kẻ xấu, đặt lại bằng V → 204. Khi đủ 5 mã / giờ: không tạo mã mới (response chung), mã còn hạn vẫn dùng được; sau khi mã cũ nhất ra khỏi cửa sổ 1 giờ: tạo được mã mới | `pr.request.int` | Pass |
| TC-1106 | [B] AC-02.6, QD-1 | A | Có 2 mã A, B cùng còn hiệu lực; 2 request đặt lại song song (`Promise.all`), một dùng A, một dùng B | Đúng 1 request 204, 1 request 400 `INVALID_RESET_CODE`; `token_version` +1 (không +2); một mã `used_at`, mã kia `revoked_at`; đúng 1 thư "đã thay đổi" | `pr.race.int` | Pass |
| TC-1107 | [BM] BR-05c, design 2.2 | A | Spy `timingSafeEqual` khi đặt lại với 3 mã còn hiệu lực: mã khớp là dòng đầu tiên; mã khớp là dòng cuối; mã sai | Cả 3 lần đều so đủ 3 dòng (không dừng sớm khi gặp dòng khớp); HMAC của mã nhập chỉ tính 1 lần | `pr.reset.int` | Pass |

### 3. Mã OTP, băm HMAC, không lưu mã thật (BR-03)

| Mã | AC / BR | Loại | Bước | Kết quả mong đợi | Cách chạy | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-1029 | [TC] BR-03 | A | `generateCode()` 10.000 lần; mock `randomInt`→0 | Mọi giá trị khớp `^\d{6}$`; mock cho `"000000"` (giữ số 0 đầu) | `pr.code` | Pass |
| TC-1030 | [BM] BR-03 | A | Spy `Math.random` khi sinh 1.000 mã | `Math.random` không được gọi (dùng `crypto.randomInt`) | `pr.code` | Pass |
| TC-1031 | [TC] design 2.4 | A | `hashCode(1,"123456")` hai lần; khác `userId`; khác secret | Cùng đầu vào → cùng băm 64 hex; khác `userId` → khác; khác `PASSWORD_RESET_SECRET` → khác | `pr.code` | Pass |
| TC-1032 | [TC] design 2.4 | A | `verifyCode` đúng / sai; `storedHex` ngắn, rỗng, không phải hex | Đúng → true; sai → false; độ dài lệch **không ném lỗi** (false) | `pr.code` | Pass |
| TC-1033 | [B] BR-05c | A | `dummyVerify("123456")` | Không ném lỗi; có gọi `timingSafeEqual` | `pr.code` | Pass |
| TC-1034 | [BM] BR-03 | A | Sau khi gửi mã, `SELECT *` dòng `password_reset_codes` | Không cột nào chứa mã rõ; `code_hash` ≠ mã, ≠ SHA-256 thường của mã, = HMAC-SHA256 có `PASSWORD_RESET_SECRET`; mã không nằm trong response gửi mã | `pr.request.int` | Pass |
| TC-1035 | [BM] BR-03 | A | Đổi `PASSWORD_RESET_SECRET` sau khi mã đã lưu, rồi reset với mã đúng | 400 `INVALID_RESET_CODE` (băm phụ thuộc bí mật, không dò được chỉ từ DB) | `pr.reset.int` | Pass |
| TC-1036 | [TC] BR-03 | A | Không đặt `PASSWORD_RESET_SECRET`, `NODE_ENV=development/test` | Dùng hằng `DEV_PASSWORD_RESET_SECRET`, không lỗi | `env` | Pass |
| TC-1037 | [L] BR-03 | A | `NODE_ENV=production`: thiếu secret; chuỗi mẫu / chứa `dev_only`; < 32 ký tự; trùng `JWT_SECRET`; trùng `CHECKIN_QR_SECRET` | Mỗi trường hợp: validate env thất bại (process không khởi động) | `env` | Pass |
| TC-1038 | [TC] BR-03 | A | `NODE_ENV=production`: secret ≥ 32 ký tự, khác hai khoá kia | Hợp lệ | `env` | Pass |
| TC-1039 | [TC] design 3 (biến mới) | T | Kiểm `api/.env.example` có `PASSWORD_RESET_SECRET` (để trống, kèm lệnh sinh khoá); `web/playwright.config.ts` và job production-smoke trong `.github/workflows/ci.yml` có biến; đặt biến trên Railway khi deploy | Có đủ 4 nơi | Thủ công (đọc file; Railway khi deploy) | Thủ công – chờ nghiệm thu |

### 4. Rate limit 5 / 15 phút / IP (BR-07)

| Mã | AC / BR | Loại | Bước | Kết quả mong đợi | Cách chạy | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-1040 | [L] AC-01.5, BR-07 | A | Dựng router với `forgotLimiter` hạn 5; gửi 6 request hợp lệ cùng IP | Request 1–5: 202; request 6: 429 `TOO_MANY_REQUESTS` "Bạn thử quá nhiều lần. Vui lòng thử lại sau 15 phút"; request 6 không tạo mã, không thư | `pr.http` | Pass |
| TC-1041 | [L] AC-02.7, BR-07 | A | `resetLimiter` hạn 5; 6 request reset cùng IP | Request 1–5: 400/204 theo nội dung; request 6: 429 cùng câu trên; không đổi mật khẩu dù mã đúng | `pr.http` | Pass |
| TC-1042 | [B] BR-07 | A | Dùng hết 5 request ở forgot, rồi gọi reset (và ngược lại) | Bộ đếm **riêng**: route kia vẫn chạy, chưa 429 | `pr.http` | Pass |
| TC-1043 | [B] BR-07 | A | 5 request lẫn lộn: thành công, 400 sai dữ liệu, mã sai; request thứ 6 | Đếm **mọi** request (thành công lẫn thất bại): request 6 là 429 | `pr.http` | Pass |
| TC-1044 | [BM] design 2 (thứ tự) | A | Đã hết hạn mức; gửi request với body **sai dữ liệu** (không có email); và 5 request body sai liên tiếp từ IP mới. Kiểm cả hai route | Request khi hết hạn mức → 429 (không phải 400): limiter đứng trước `validate`; 5 request body sai đều bị đếm (request thứ 6 → 429) | `pr.http` | Pass |
| TC-1045 | [B] BR-07 | A | IP khác nhau (`clientKey`) cùng email; cùng IP khác email | IP khác: không bị ảnh hưởng; cùng IP: chung bộ đếm bất kể email | `pr.http` | Pass |
| TC-1046 | [BM] design 2 | A | Đọc hằng `FORGOT_PASSWORD_LIMIT`, `RESET_PASSWORD_LIMIT`; bật cờ nới E2E (`relaxedLimit`) | Production: 5 / cửa sổ 15 phút; `NODE_ENV=test`: 1000; `relaxedLimit` không nới hai limiter này | `api/src/modules/auth/auth.rateLimit.test.ts` (thêm ca) | Pass |
| TC-1047 | [BM] BR-07 | A | Request vượt mức chung 300 / 15 phút | Limiter chung vẫn áp lên hai route: 429 | `pr.http` | Pass |
| TC-1048 | [TC] design 2 | A | `createAuthRouter(forgotLimiter, resetLimiter)` thay được limiter; kiểm thứ tự middleware trên stack | limiter → `validate` → controller; không có `requireAuth`, `demoGuard` | `pr.http` | Pass |

### 5. Email OTP và email "đã thay đổi" (BR-06, BR-09, BR-11, US-04)

| Mã | AC / BR | Loại | Bước | Kết quả mong đợi | Cách chạy | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-1049 | [TC] BR-09 | A | Render thư OTP, mã `048213`, `expires_at` = 2026-12-13T10:00:00Z | Tiêu đề đúng "Mã đặt lại mật khẩu" và **không chứa** `048213`; có bản HTML + text; có "Chào bạn,", mã in rõ, "Mã có hiệu lực 10 phút, đến 17:00 13/12/2026" (giờ VN), "Không chia sẻ mã này cho bất kỳ ai, kể cả nhân viên sân", "Nếu bạn không yêu cầu, hãy bỏ qua email này" | `pr.email` | Pass |
| TC-1050 | [BM] BR-09 | A | Quét mọi `href` và URL trong HTML + text của thư OTP | Không URL nào chứa mã; không link đăng nhập tự động | `pr.email` | Pass |
| TC-1051 | [TC] AC-04.1, BR-11 | A | Render thư "đã thay đổi" với `changedAt` = 2026-12-13T10:05:00Z | Tiêu đề "Mật khẩu của bạn đã được thay đổi"; có `13/12/2026 17:05`; có "Nếu không phải bạn, hãy dùng Quên mật khẩu để đặt lại ngay và liên hệ sân"; không chứa mật khẩu, mã, link đăng nhập tự động | `pr.email` | Pass |
| TC-1052 | [BM] AC-04.3, BR-09 | A | Khách tắt mọi nhóm email tùy chọn; gửi mã và reset | Cả hai thư vẫn được gửi (nhóm `security` bắt buộc) | `pr.email` | Pass |
| TC-1053 | [BM] AC-04.3 | A | GET danh sách công tắc thông báo; kiểm `EMAIL_GROUPS`, `OPTIONAL_GROUP_COLUMN` | Chỉ 3 nhóm hiện có, không có `security`; PATCH nhóm `security` → 400 | `pr.email`; `api/src/modules/me/notificationPrefs.int.test.ts` (chạy lại) | Pass |
| TC-1054 | [B] BR-06, BR-11 | A | Hạng `security`: không bị hạn 20 người nhận / 10 tài khoản; **có** tính `EMAIL_DAILY_LIMIT`; hạng `admin` / customer giữ hành vi cũ | Đúng từng hạn mức; test dispatcher hiện có (hồi quy) vẫn pass | `pr.email`, test dispatcher hiện có | Pass |
| TC-1055 | [B] BR-06 | A | Hàng đợi đầy 500 việc rồi gửi thư OTP | Thư OTP bị bỏ theo cơ chế hàng đợi hiện có; client vẫn nhận 202 | `pr.email` | Pass |
| TC-1056 | [BM] BR-06, email BR-12a | A | `NODE_ENV=production`, người nhận `@demo.local` (tài khoản seed) | Thư không gửi (chặn `demo.local`); response gửi mã vẫn 202 | `pr.email` | Pass |
| TC-1057 | [B] design 2.5 | A | Gửi mã; trước khi dispatcher nạp thì mã bị huỷ / đã dùng / hết hạn, hoặc tài khoản bị ngừng; thêm ca: có mã mới hơn nhưng mã này vẫn còn hiệu lực | Huỷ / dùng / hết hạn → `skip: "superseded"`; ngừng → `not_found`, không gửi; có mã mới hơn → **vẫn gửi** thư của mã này (QD-1) | `pr.email` | Pass |
| TC-1058 | [B] BR-09 | A | Transport ném lỗi SMTP | Không thử lại quá mức của email BR-04; không báo lỗi cho người dùng (202 / 204 không đổi); log không lộ mã | `pr.email` | Pass |
| TC-1059 | [BM] design 2.5 | A | `refOf` của hai sự kiện mới; `Message-ID` và log dispatcher | `refOf` = `user:<id>`; Message-ID, subject log, ref không chứa mã | `pr.email` | Pass |
| TC-1060 | [B] BR-11 | A | Đổi mật khẩu ở `/account/password` và Quản lý đặt lại mật khẩu nhân viên | **Không** gửi thư "đã thay đổi" (chỉ luồng OTP, Q4); test my-account / people hiện có vẫn pass | test hiện có (chạy lại) | Pass |
| TC-1061 | [TC] BR-09 | T | Dev + Mailpit: gửi mã tới email tự đăng ký, mở thư trên điện thoại và máy tính | Tiêu đề không có mã; mã dễ đọc, HTML và text hiển thị đúng; giờ hết hạn đúng giờ VN; thông báo màn hình khoá không lộ mã | Thủ công (Mailpit `localhost:8025`) | Thủ công – chờ nghiệm thu |

### 6. Log, Sentry (BR-05d)

| Mã | AC / BR | Loại | Bước | Kết quả mong đợi | Cách chạy | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-1062 | [BM] BR-05d | A | Ghi log vào stream bắt được; chạy cả luồng: gửi mã hợp lệ, gửi cho email lạ, reset sai, reset đúng | Quét toàn bộ log: không có chuỗi mã 6 số đã dùng, không có email đầy đủ, không có mật khẩu; có `event: "passwordReset.request"` + `result` + `reason` + `userId` | `pr.log` | Pass |
| TC-1063 | [BM] design 5 | A | Lỗi ngoài dự kiến trong việc nền; xem payload gửi Sentry (mock `beforeSend`) | Payload không có body request, mã, email | `pr.log` | Pass |
| TC-1064 | [BM] BR-05d | A | Log request lỗi 400 / 429 ở hai route | Không ghi body (email, mật khẩu, mã) | `pr.log` | Pass |

### 7. Job dọn mã (BR-03)

| Mã | AC / BR | Loại | Bước | Kết quả mong đợi | Cách chạy | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-1065 | [TC] BR-03 | A | Chèn dòng mã `created_at` 25 giờ trước (đã dùng, đã huỷ, hết hạn); chạy job dọn | Các dòng bị xoá | `pr.maint` | Pass |
| TC-1066 | [B] BR-03, BR-06 | A | Dòng `created_at` 23 giờ 59 phút trước và 24 giờ 1 phút trước | 23h59: giữ (giữ đủ 24 giờ dù luật chỉ đếm 1 giờ – QD-1); 24h01: xoá | `pr.maint` | Pass |
| TC-1067 | [B] design 3 | A | 2.500 dòng quá hạn (lô 1000) | Xoá hết qua nhiều lô; không đụng bảng khác (`sessions`, `users`) | `pr.maint` | Pass |
| TC-1068 | [B] design 3 | A | Chu kỳ 30 phút (fake timers); `NODE_ENV=test` không đăng ký job; dừng khi shutdown; lỗi DB trong lô | Đúng chu kỳ; không chạy ở test; không crash, có log lỗi | `pr.maint` | Pass |

### 8. Giao diện `/forgot-password` (US-01..05, BR-14, BR-15)

| Mã | AC / BR | Loại | Bước | Kết quả mong đợi | Cách chạy | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-1069 | [TC] AC-01.2, AC-01.3 | V | Render trang; nhập email hợp lệ; bấm "Gửi mã" (mock API 202) | Sang bước 2; hiện "Nếu email này đã đăng ký tài khoản, chúng tôi đã gửi mã xác nhận gồm 6 chữ số. Mã có hiệu lực trong 10 phút."; hiện "Gửi lại mã sau 60 giây" | `fp.web` | Pass |
| TC-1070 | [BM] AC-01.3 | V | Mock API 202 cho mọi email | Giao diện không có nhánh riêng cho email lạ / demo / ngừng: cùng DOM bước 2 | `fp.web` | Pass |
| TC-1071 | [L] AC-01.4 | V | Bấm "Gửi mã" với email trống; `abc`; 192 ký tự | "Vui lòng nhập email" / "Email không hợp lệ"; không gọi API | `fp.web` | Pass |
| TC-1072 | [B] AC-05.1 | V | Đếm `h1` ở bước 1 và bước 2 | Mỗi bước đúng một `h1`: "Quên mật khẩu" / "Nhập mã xác nhận"; cùng khung `AuthShell` như `/login` | `fp.web` | Pass |
| TC-1073 | [TC] AC-01.1 | V | Đặt flash email (từ `/login`) rồi render | Ô email điền sẵn; flash chỉ đọc 1 lần; URL không chứa email | `fp.unit`, `fp.web` | Pass |
| TC-1074 | [BM] BR-15, AC-05.4 | V | Chạy cả luồng 2 bước; theo dõi `localStorage`, `sessionStorage`, `location` | Email không nằm ở URL, `localStorage`, `sessionStorage`; chỉ ở state / bộ nhớ module | `fp.unit` | Pass |
| TC-1075 | [B] AC-05.4 | V | Ở bước 2 unmount rồi mount lại (giả lập tải lại) | Về bước 1, ô email trống | `fp.web` | Pass |
| TC-1076 | [B] Q13 | V | Bước 1: nhập email hợp lệ, bấm "Tôi đã có mã"; thử email sai / trống | Sang bước 2 **không gọi API gửi mã**; email sai / trống → ở lại bước 1, báo lỗi email | `fp.web` | Pass |
| TC-1077 | [TC] AC-03.4 | V | Bước 2 bấm "Đổi email" | Về bước 1, giữ email để sửa; đếm ngược reset | `fp.web` | Pass |
| TC-1078 | [TC] AC-02.2 | V | Ô mã: kiểm thuộc tính; dán `012 345`, `012-345`; gõ `ab12`; dán 9 số | `inputmode="numeric"`, `autocomplete="one-time-code"`; còn `012345`; chữ bị bỏ; cắt còn 6; giữ số 0 đầu | `fp.web` | Pass |
| TC-1079 | [L] AC-02.2 | V | Mã 5 số rồi bấm "Đặt lại mật khẩu" | "Mã xác nhận gồm 6 chữ số"; không gọi API | `fp.web` | Pass |
| TC-1080 | [L] AC-02.5 | V | Mật khẩu sai quy tắc / nhập lại trống / lệch | Lỗi dưới trường đúng câu form đăng ký; parity: câu web = câu `AUTH_MESSAGES` của API | `fp.web`, `web/src/lib/validation/auth.parity.test.ts` (thêm ca) | Pass |
| TC-1081 | [TC] AC-02.1, AC-05.5 | V | Reset thành công (mock 204) | `setQueryData(["me"], null)`, xoá truy vấn riêng tư, `router.replace("/login")`; flash chứa email và "Đã đặt lại mật khẩu. Vui lòng đăng nhập bằng mật khẩu mới" | `fp.web` | Pass |
| TC-1082 | [L] AC-02.3 | V | Mock 400 `INVALID_RESET_CODE` | Hiện "Mã xác nhận không đúng hoặc đã hết hạn. Nếu đã nhập sai nhiều lần, vui lòng gửi mã mới"; xoá ô mã, giữ hai ô mật khẩu, focus ô mã; không hiện số lần còn lại, mã HTTP, `error.code` | `fp.web` | Pass |
| TC-1083 | [L] AC-01.5, AC-02.7 | V | Mock 429 ở cả hai bước | "Bạn thử quá nhiều lần. Vui lòng thử lại sau 15 phút"; giữ dữ liệu đã nhập | `fp.web`, `fp.unit` | Pass |
| TC-1084 | [L] AC-05.3 | V | Mock lỗi mạng / 500 ở mỗi bước | "Không kết nối được máy chủ, vui lòng thử lại"; giữ dữ liệu; không hiện mã HTTP; bấm lại gửi được | `fp.web` | Pass |
| TC-1085 | [B] AC-05.3 | V | Bấm "Gửi mã" và "Đặt lại mật khẩu" 3 lần liên tiếp khi request chưa xong | Hiện "Đang gửi…", nút khoá; chỉ 1 request | `fp.web` | Pass |
| TC-1086 | [TC] AC-03.1 | V | Bước 2, fake timers: 60 → 0 giây, nút "Gửi lại mã" khoá và hiện số giây; hết 60 giây thì bật; bấm gửi lại | Gọi API gửi mã với email đang giữ; hiện "Đã gửi lại mã nếu email đã đăng ký"; đếm ngược bắt đầu lại từ 60 | `fp.unit`, `fp.web` | Pass |
| TC-1087 | [B] AC-03.2 | V | Đếm ngược: nhảy `Date.now()` +30 giây trong 1 tick; unmount giữa chừng | Số giây đúng theo `Date.now()` (không lệch theo số tick); timer được dọn, không cảnh báo | `fp.unit` | Pass |
| TC-1088 | [TC] Q5 | V | Bước 2 | Hiện "Đặt lại mật khẩu sẽ đăng xuất mọi thiết bị và thu hồi token ứng dụng AI" | `fp.web` | Pass |
| TC-1089 | [TC] AC-05.2 | V | Kiểm a11y: mọi input có `label`; nút hiện / ẩn mật khẩu có `aria-label`; vùng lỗi `role="alert"` / `aria-live`; nút có chiều cao ≥ 44 px | Đạt; không input nào thiếu nhãn | `fp.web` | Pass |
| TC-1090 | [TC] AC-05.1, Q12 | V | `metadata` của `/forgot-password`; `sitemap.ts`; `robots.ts`; `AUTH_PAGES` | `title` "Quên mật khẩu"; `robots: { index: false, follow: false }`; không có trong sitemap; không chặn trong `robots.ts`; `AUTH_PAGES` có `/forgot-password` | `page-titles.test.ts`, sitemap test, test `roles` (thêm ca) | Pass |
| TC-1091 | [B] Q8, AC-05.5 | V | Người đã đăng nhập vào `/forgot-password` (test middleware / proxy) | Không bị redirect; trang hiển thị | test middleware hiện có (thêm ca) | Pass |
| TC-1092 | [TC] AC-01.1, BR-14 | V | `/login`: kiểm link "Quên mật khẩu?" dưới ô mật khẩu; gõ email rồi bấm | `href="/forgot-password"` không kèm email; email chuyển qua flash; sau reset: `/login` hiện thông báo và điền sẵn email | `auth-forms.test.ts` / test `login-form` (thêm ca) | Pass |
| TC-1093 | [TC] BR-14 | V | `/account/password` và `/chinh-sach-bao-mat` | Có link "Quên mật khẩu hiện tại?" → `/forgot-password`; trang chính sách có câu về dùng email gửi mã đặt lại | test tab password / test trang pháp lý (thêm ca) | Pass |
| TC-1094 | [TC] BR-14 | T | Postman (`docs/api/`): 2 request mới ("Quên mật khẩu – gửi mã", "Đặt lại mật khẩu"); `docs/api/README.md` ghi giới hạn BR-06, BR-07 và cách lấy mã bằng Mailpit; chạy `npm run openapi` | Collection có 2 request chạy được; README đủ; `openapi.json` không đổi sau khi sinh lại | Thủ công (Postman + Mailpit; dùng email tự đăng ký, không dùng tài khoản DEMO vì bị chặn) | Thủ công – chờ nghiệm thu |

### 9. E2E (chạy trên CI; DB `*_e2e`, helper INSERT mã đã biết – TQ-6)

Helper tính HMAC bằng `PASSWORD_RESET_SECRET` của E2E rồi INSERT dòng mã vào DB `*_e2e`; không thêm endpoint test. Mỗi lần chạy ≤ 4 request mỗi route (limiter không được nới). Dùng tài khoản E2E riêng (không DEMO).

| Mã | AC / BR | Loại | Bước | Kết quả mong đợi | Cách chạy | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-1095 | [TC] US-01..04 | E | `/login` → "Quên mật khẩu?" → nhập email (ô điền sẵn) → "Gửi mã" → helper INSERT mã → nhập mã + mật khẩu mới + nhập lại → "Đặt lại mật khẩu" | Về `/login` có "Đã đặt lại mật khẩu. Vui lòng đăng nhập bằng mật khẩu mới", ô email điền sẵn; đăng nhập bằng mật khẩu mới thành công; mật khẩu cũ báo lỗi | `fp.e2e` | Chưa chạy local – spec E2E đã có, chạy trên CI |
| TC-1096 | [L] AC-02.3 | E | Nhập mã sai | Lỗi tiếng Việt, ở lại bước 2, ô mã được xoá và focus | `fp.e2e` | Chưa chạy local – spec E2E đã có, chạy trên CI |
| TC-1097 | [B] Q13 | E | Ở bước 1 chọn "Tôi đã có mã" (không gửi mã), dùng mã do helper INSERT | Đặt lại thành công, không gọi API gửi mã | `fp.e2e` | Chưa chạy local – spec E2E đã có, chạy trên CI |
| TC-1098 | [B] AC-05.5 | E | Đăng nhập trên 2 ngữ cảnh trình duyệt; ở ngữ cảnh 1 mở `/forgot-password` và đặt lại | Về `/login`; tải lại ở cả 2 ngữ cảnh → phải đăng nhập lại (phiên bị thu hồi) | `fp.e2e` | Chưa chạy local – spec E2E đã có, chạy trên CI |
| TC-1099 | [B] AC-05.2 | E | Viewport 375px: đi hết luồng chỉ bằng bàn phím (Tab, Enter); kiểm không cuộn ngang, nút ≥ 44 px, ô mã có `inputmode="numeric"` | Hoàn thành luồng bằng bàn phím; không tràn ngang; kích thước nút đạt | `fp.e2e` | Chưa chạy local – spec E2E đã có, chạy trên CI |
| TC-1100 | [TC] AC-03.1 | E | Bước 2: "Gửi lại mã" bị khoá, hiện đếm ngược (dùng `page.clock`) | Khoá, số giây giảm; sau 60 giây bật | `fp.e2e` | Chưa chạy local – spec E2E đã có, chạy trên CI |
| TC-1101 | [TC] AC-05.2 | T | Trình đọc màn hình (NVDA / VoiceOver): đọc nhãn ô, lỗi, đổi bước, nút hiện / ẩn mật khẩu | Lỗi được đọc tự động; tiêu đề đổi theo bước; thứ tự Tab hợp lý | Thủ công | Thủ công – chờ nghiệm thu |
| TC-1102 | [TC] US-05 | T | Chrome Android / Safari iOS thật: bố cục giống thẻ `/login`, bàn phím số bật khi nhập mã, gợi ý tự điền mã từ thư | Dùng được thoải mái, không lỗi hiển thị | Thủ công (điện thoại thật) | Thủ công – chờ nghiệm thu |

## Thống kê

Tổng **124** TC (TC-984..TC-1107; TC-1103..1107 thêm 2026-12-14 theo QD-1). Theo nhóm: thành công 41 · lỗi 17 · biên 40 · bảo mật 26. Theo loại: A (API) 87 · V (web) 26 · E (E2E, chỉ CI) 6 · T (thủ công) 5.
Sửa nội dung 2026-12-14 (QD-1, giữ số TC): TC-986, TC-989, TC-993, TC-994, TC-1011, TC-1020, TC-1057, TC-1066.

## Câu hỏi cho BA
- [ ] **Hỏi 1 – "Thời gian phản hồi tương đương" (AC-01.3, BR-05c) không đo được ổn định.** Test đo mili-giây trên CI hay flaky. **Đề xuất:** kiểm bằng cấu trúc (response 202 gửi trước mọi truy vấn phụ thuộc tài khoản; bcrypt và so băm giả chạy ở mọi nhánh của reset), không có test đo ms. Đồng ý?
- [ ] **Hỏi 2 – Lần nhập đúng thứ 5 sau 4 lần sai (BR-04).** AC-02.4 chỉ nói "đã sai 5 lần thì lần 6 đúng cũng bị từ chối"; suy ra lần thứ 5 **đúng** sau 4 lần sai vẫn được chấp nhận. **Đề xuất:** chốt đúng như vậy (khớp ghi chú ranh giới ở design 2.2); TC ranh giới viết theo hướng này.
- [ ] **Hỏi 3 – Tài khoản bị ngừng rồi mở lại trong 10 phút (AC-02.8).** Thiết kế chỉ kiểm `is_active` lúc đặt lại, không huỷ mã khi ngừng, nên mở lại trong hạn thì mã cũ dùng lại được (rủi ro đã chấp nhận ở design mục 5). **Đề xuất:** test chỉ kiểm trạng thái ngừng tại lúc đặt lại; không viết test cho nhánh "mở lại".

## Bug

Chưa có bug chức năng. Rủi ro ghi nhận (Thấp, không phải bug): `playwright.config.ts` đặt `retries: 1` trên CI; nếu TC-1095 phải chạy lại thì reset-password thành 6 lần (> 5) và bị 429 – chỉ xảy ra khi bài đã fail lần đầu nên không làm kết quả sai, nhưng che nguyên nhân gốc (đọc lần fail đầu).

## Kết quả lệnh
```
api: npm run lint OK · npm run typecheck OK · npm test: 384 file, 5520 pass, 2 skipped, 0 fail
web: npm run lint OK · npm run typecheck OK · npm test: 391 file, 5204 pass (1 lần fail giả booking-page.test.tsx do quá tải máy, chạy lại riêng pass)
web build: bỏ qua (CI build); E2E: không chạy local (chỉ CI)
TC bổ sung: TC-1091 (web/src/proxy.test.ts)
Đối chiếu E2E <-> api/scripts/e2e-reset-code.ts: khớp (xem progress.md)
```
