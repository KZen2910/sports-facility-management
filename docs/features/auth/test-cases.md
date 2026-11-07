# Test case: Đăng ký và đăng nhập

- **Slug:** `auth`
- **Yêu cầu:** [requirements.md](requirements.md) (đã duyệt 2026-11-06) · **Thiết kế:** [design.md](design.md) (D-1, D-2, D-3 được chấp nhận)
- **Lần chạy gần nhất:** 2026-11-07, branch `feature/auth-ui` (sau commit 503f295 + 3 file test QA thêm ở `web/`), QA. `web/`: lint, typecheck, build pass, `npm test` 258/258 (158 cũ + 100 QA thêm). `api/`: typecheck pass, `npm test` 217/217 (gồm test MySQL). 141 test case: **125 Pass, 0 Fail, 16 Thủ công chờ nghiệm thu** (7 phía API + 9 giao diện), không còn Hoãn. Không có bug mới; BUG-01..03 đã sửa (test hồi quy pass, TC-130, TC-147, TC-148 chuyển Pass), BUG-04 đã chốt tài liệu.
- **Lần chạy trước:** 2026-11-07, branch `feature/auth` (commit 1cdb6d5): 185/185 test API; 101 Pass, 3 Fail (TC-130, TC-147, TC-148), 7 Thủ công, 30 Hoãn chờ `web/`.

## Quy ước

**Loại test** (ghi đầu cột "Tự động?"):

| Loại | Ý nghĩa | File dự kiến |
| --- | --- | --- |
| **Unit** | Gọi thẳng hàm / schema, không cần DB | `api/src/modules/auth/auth.schema.test.ts` (S), `auth.token.test.ts` (T), `auth.service.test.ts` (SV, mock Prisma) |
| **Tích hợp API** | Vitest + Supertest gọi `app`, DB MySQL test thật | `api/src/modules/auth/auth.test.ts` (I), `api/src/middlewares/auth.test.ts` (M), `api/src/modules/auth/auth.rateLimit.test.ts` (R – app Express riêng dùng `createAuthLimiter`) |
| **Thủ công** | Kiểm bằng Postman collection `docs/api/sports-facility.postman_collection.json`, thư mục **Xác thực (tuần 1)** (request Đăng ký / Đăng nhập / Đăng xuất / Tôi là ai – developer thêm khi làm BE-7), tài khoản demo trong `docs/api/README.md` | – |
| **Giao diện** (trước đây "Hoãn – chờ web/") | Unit Vitest trong `web/` cho hàm thuần, proxy và lớp server (`getCurrentUser`, `getAreaAccess`, page `/login`, `/register`); kiểm HTTP qua web dev server; phần còn lại thử tay trên trình duyệt | `web/src/**/*.test.ts` hoặc Thủ công |

**Dữ liệu dùng chung trong test tích hợp:** mỗi test tạo user riêng với email duy nhất (ví dụ `qa-<uuid>@test.local`), mật khẩu hợp lệ `abcd1234`; user STAFF / ADMIN tạo thẳng bằng Prisma (mật khẩu băm bcrypt). Dọn dữ liệu sau mỗi test.

**Ký hiệu lỗi:** `400 BAD_REQUEST` = `{ error: { code: "BAD_REQUEST", message, details: [{ field, message }] } }`.

## Danh sách test case

### 1. Đăng ký – thành công (US-01, BR-01..BR-05, BR-08)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-001 | AC-01.1, BR-08, BR-14 | `POST /api/auth/register` `{ name: "Nguyễn Văn A", email: "qa1@test.local", password: "abcd1234", confirmPassword: "abcd1234", phone: "0912345678" }` | `201`; `data` có **đúng 5 khoá** `id` (số), `name`, `email`, `phone`, `role = "CUSTOMER"`; có header `Set-Cookie: access_token=...` | `auth.flow.test.ts`, `auth.int.test.ts` (MySQL) | Pass |
| TC-002 | BR-08 | Dùng cookie nhận ở TC-001 gọi `GET /api/auth/me` | `200`, cùng `id`, `email` với TC-001 (đăng ký xong là đăng nhập luôn) | `auth.flow.test.ts`, `auth.int.test.ts` (MySQL) | Pass |
| TC-003 | BR-04 | Đăng ký hợp lệ, **không** gửi `phone` | `201`, `data.phone = null` | `auth.schema.test.ts`, `auth.flow.test.ts`, `auth.int.test.ts` (MySQL) | Pass |
| TC-004 | BR-04, biên rỗng | Đăng ký với `phone: ""` | `201`, `data.phone = null` (chuỗi rỗng coi như không nhập, không lưu `""` vào DB) | `auth.schema.test.ts`, `auth.flow.test.ts`, `auth.int.test.ts` (MySQL) | Pass |
| TC-005 | BR-02 | Đăng ký với `email: "  QA.Upper@Test.LOCAL  "` | `201`, `data.email = "qa.upper@test.local"`; dòng DB lưu đúng chữ thường, không khoảng trắng | `auth.flow.test.ts`, `auth.int.test.ts` (MySQL), `auth.schema.test.ts` | Pass |
| TC-006 | BR-01 | Đăng ký với `name: "   Trần B   "` | `201`, `data.name = "Trần B"` | `auth.schema.test.ts`, `auth.flow.test.ts`, `auth.int.test.ts` (MySQL) | Pass |
| TC-007 | BR-01, biên dài | Đăng ký với họ tên đúng 100 ký tự tiếng Việt có dấu (ví dụ 100 × `"ệ"`, dạng NFC) | `201`; DB lưu đủ 100 ký tự, không bị cắt, không lỗi 500 (cột `VARCHAR(100)` utf8mb4) | `auth.int.test.ts` (MySQL) | Pass |
| TC-008 | BR-05 | Sau TC-001, đọc `users.password_hash` của `qa1@test.local` bằng Prisma | Chuỗi dài 60, bắt đầu `$2a$10$` hoặc `$2b$10$` (bcrypt, cost 10), khác mật khẩu gốc; `bcrypt.compare("abcd1234", hash) = true` | `auth.flow.test.ts`, `auth.int.test.ts` (MySQL) | Pass |
| TC-009 | BR-03 (không trim mật khẩu) | Đăng ký với `password = confirmPassword = " abcd 1234 "`; rồi đăng nhập lần 1 bằng `" abcd 1234 "`, lần 2 bằng `"abcd 1234"` | Đăng ký `201`; lần 1 `200`; lần 2 `401 INVALID_CREDENTIALS` (khoảng trắng là một phần mật khẩu) | `auth.schema.test.ts`, `auth.int.test.ts` (MySQL) | Pass |

### 2. Đăng ký – dữ liệu sai (AC-01.3, BR-01..BR-04, BR-13, BR-16)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-010 | AC-01.3, BR-13 | `POST /api/auth/register` với body `{}` | `400 BAD_REQUEST`; `details` có đủ các `field` `name`, `email`, `password`, `confirmPassword`; mọi `message` bằng tiếng Việt | `auth.schema.test.ts`, `auth.http.test.ts` | Pass |
| TC-011 | AC-01.3 | Đăng ký hợp lệ nhưng `name: "A"` | `400`, `details` có `{ field: "name", message: "Họ tên cần từ 2 đến 100 ký tự" }`; DB không có dòng mới cho email đó | `auth.http.test.ts`, `auth.int.test.ts` (MySQL) | Pass |
| TC-012 | BR-01, biên | `registerSchema` với `name`: `"  A  "` (1 ký tự sau trim), `"      "` (toàn khoảng trắng), `""` | Cả 3 không hợp lệ, lỗi ở `name` | `auth.schema.test.ts` | Pass |
| TC-013 | BR-01, biên | `name` dài 2 (`"An"`), 100, 101 ký tự | 2 và 100 hợp lệ; 101 lỗi `"Họ tên cần từ 2 đến 100 ký tự"` | `auth.schema.test.ts` | Pass |
| TC-014 | BR-13, sai kiểu | `name`: `123`, `null`, `["An"]`, `{}` | Không hợp lệ (không ném exception); qua API trả `400`, không `500` | `auth.schema.test.ts`, `auth.http.test.ts` | Pass |
| TC-015 | BR-02 | `email`: `"abc"`, `"abc@"`, `"@test.local"`, `"a b@test.local"`, `"a@@test.local"`, `"a@test"` | Không hợp lệ, `"Email không hợp lệ"` | `auth.schema.test.ts` | Pass |
| TC-016 | BR-02, biên dài | `email` dài đúng 191 ký tự; 192 ký tự; 191 ký tự có thêm 2 khoảng trắng ở hai đầu | 191 hợp lệ; 192 lỗi `email`; bản có khoảng trắng hợp lệ (đo độ dài sau trim) | `auth.schema.test.ts` | Pass |
| TC-017 | AC-01.3, rỗng | `email` thiếu; `email: ""`; `email: "   "` | Không hợp lệ, lỗi ở `email` | `auth.schema.test.ts` | Pass |
| TC-018 | BR-03, biên | `password = confirmPassword`: `"abcd123"` (7); `"abcd1234"` (8) | 7 ký tự lỗi `"Mật khẩu cần ít nhất 8 ký tự, gồm cả chữ và số"`; 8 hợp lệ | `auth.schema.test.ts` | Pass |
| TC-019 | BR-03, biên | Mật khẩu 64 ký tự (`"a1"` × 32); 65 ký tự | 64 hợp lệ; 65 lỗi `"Mật khẩu tối đa 64 ký tự"` | `auth.schema.test.ts` | Pass |
| TC-020 | BR-03 | Mật khẩu `"abcdefgh"` (chỉ chữ), `"12345678"` (chỉ số), `"!@#$%^&*"` (chỉ ký tự đặc biệt) | Cả 3 lỗi `"Mật khẩu cần ít nhất 8 ký tự, gồm cả chữ và số"` | `auth.schema.test.ts` | Pass |
| TC-021 | BR-03 | Mật khẩu `"Demo@12345"`, `"ABCD1234"` | Hợp lệ (ký tự đặc biệt được phép nhưng không bắt buộc; chữ hoa tính là chữ) | `auth.schema.test.ts` | Pass |
| TC-022 | AC-01.3, BR-03 | `password: "abcd1234"`, `confirmPassword: "abcd12345"` | Lỗi `{ field: "confirmPassword", message: "Mật khẩu nhập lại không khớp" }` | `auth.schema.test.ts`, `auth.http.test.ts` | Pass |
| TC-023 | BR-03, biên | `confirmPassword` khác hoa thường (`"ABCD1234"` vs `"abcd1234"`); `confirmPassword` thiếu | Cả hai không hợp lệ, lỗi ở `confirmPassword` | `auth.schema.test.ts` | Pass |
| TC-024 | BR-04 (cập nhật theo Q-QA-03) | `phone`: `"912345678"` (9 số), `"09123456789"` (11 số), `"09123a5678"`, `"1912345678"`, `"+8491234567"` (thiếu 1 số sau `+84`). Các dạng `"0912 345 678"`, `"0912-345-678"`, `"+84912345678"` nay được chuẩn hoá thành `"0912345678"` (TC-025) | Không hợp lệ, `"Số điện thoại gồm 10 chữ số, bắt đầu bằng 0"` | `auth.schema.test.ts` | Pass (theo câu của design; lệch BR-04, xem BUG-04) |
| TC-025 | BR-04, Q-QA-03 | `phone`: `"  0912345678  "`, `"0912 345 678"`, `"0912-345-678"`, `"+84912345678"`, `"+84 912-345-678"` | Hợp lệ, giá trị sau parse `"0912345678"` | `auth.schema.test.ts` | Pass |
| TC-026 | BR-04, sai kiểu | `phone: null`; `phone: 912345678` (số) | Không `500`. `null`: coi như không nhập, lưu `null` (Q-QA-04 đã chốt); số: `400` lỗi `phone` | `auth.schema.test.ts` | Pass |
| TC-027 | BR-13 | Body JSON hỏng: header `Content-Type: application/json`, body `{"name":` | `400`, message tiếng Việt, **không** `500 INTERNAL_ERROR` | `auth.http.test.ts` | Pass |
| TC-028 | BR-13, CSRF | Gửi form `application/x-www-form-urlencoded` với đủ trường hợp lệ | `400 BAD_REQUEST`, không tạo tài khoản (API chỉ nhận JSON) | `auth.http.test.ts` | Pass |
| TC-029 | Biên quá dài | Body JSON > 100 KB (ví dụ `name` 200.000 ký tự) | `413` hoặc `400`, JSON `{ error }`, không `500`, không treo | `auth.http.test.ts` | Pass |

### 3. Đăng ký – email đã dùng và gọi song song (AC-01.2, AC-01.6, BR-02, BR-17)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-030 | AC-01.2, BR-17 | Đăng ký `a.dup@test.local` 2 lần tuần tự | Lần 2: `409 EMAIL_TAKEN`, message `"Email này đã được sử dụng"`; DB chỉ 1 dòng; lần 2 không có `Set-Cookie` | `auth.flow.test.ts`, `auth.int.test.ts` (MySQL) | Pass |
| TC-031 | AC-01.2, BR-02 | Đã có `a.case@test.local`; đăng ký `"A.Case@Test.LOCAL "` | `409 EMAIL_TAKEN` | `auth.flow.test.ts`, `auth.int.test.ts` (MySQL) | Pass |
| TC-032 | BR-02 (mọi vai trò) | Tạo user STAFF `staff.dup@test.local` bằng Prisma; khách đăng ký cùng email | `409 EMAIL_TAKEN`; vai trò của user STAFF không đổi | `auth.int.test.ts` (MySQL) | Pass |
| TC-033 | AC-01.6 (**bắt buộc**) | `Promise.all` 2 request đăng ký cùng `par@test.local`, cùng dữ liệu | Đúng 1 response `201` và 1 response `409 EMAIL_TAKEN`; không có `500`; DB có đúng 1 dòng `par@test.local` | `auth.int.test.ts` (MySQL) | Pass |
| TC-034 | AC-01.6, BR-02 | `Promise.all` 2 request: `par2@test.local` và `"  PAR2@Test.Local"` | 1 × `201`, 1 × `409`; DB 1 dòng | `auth.int.test.ts` (MySQL) | Pass |
| TC-035 | AC-01.6, biên | `Promise.all` 5 request cùng email | 1 × `201`, 4 × `409`; không `500` | `auth.int.test.ts` (MySQL) | Pass |
| TC-036 | BR-16 | Kiểm tra body của response `409` ở TC-030 | Không chứa `P2002`, `Unique constraint`, `users_email_key`, `prisma`, stack trace | `auth.flow.test.ts`, `auth.int.test.ts` (MySQL) | Pass |

### 4. Đăng ký – cố chọn vai trò / mass assignment (AC-01.4, BR-06)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-040 | AC-01.4 (**bắt buộc**) | Đăng ký hợp lệ kèm `role: "ADMIN"` | `201`, `data.role = "CUSTOMER"`; DB `role = CUSTOMER`; `GET /api/auth/me` bằng cookie mới trả `role = "CUSTOMER"` | `auth.flow.test.ts`, `auth.int.test.ts` (MySQL) | Pass |
| TC-041 | AC-01.4 | Đăng ký hợp lệ kèm `role: "STAFF"` | `201`, `role = "CUSTOMER"` | `auth.flow.test.ts`, `auth.int.test.ts` (MySQL) | Pass |
| TC-042 | BR-06, mass assignment | Đăng ký kèm `id: 999999`, `passwordHash: "$2b$10$abc"`, `createdAt: "2000-01-01"` | `201`; `data.id ≠ 999999`; hash trong DB là bcrypt của mật khẩu thật (đăng nhập bằng mật khẩu thật → `200`); `createdAt` là thời điểm hiện tại | `auth.flow.test.ts`, `auth.int.test.ts` (MySQL) | Pass |
| TC-043 | BR-06 | `registerSchema.parse({ ...hợp lệ, role: "ADMIN" })` | Kết quả không có khoá `role` | `auth.schema.test.ts` | Pass |

### 5. Đăng nhập (US-02, BR-02, BR-09)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-050 | AC-02.1 | Tạo khách `cus@test.local`/`abcd1234`; `POST /api/auth/login` đúng | `200`, `data` = PublicUser (5 khoá), `role = "CUSTOMER"`, có `Set-Cookie: access_token` | `auth.flow.test.ts`, `auth.int.test.ts` (MySQL) | Pass |
| TC-051 | AC-02.2 | Đăng nhập user STAFF | `200`, `data.role = "STAFF"` (frontend dựa vào đây để chuyển `/staff`) | `auth.flow.test.ts`, `auth.int.test.ts` (MySQL) | Pass |
| TC-052 | AC-02.3 | Đăng nhập user ADMIN | `200`, `data.role = "ADMIN"` | `auth.flow.test.ts`, `auth.int.test.ts` (MySQL) | Pass |
| TC-053 | AC-02.4, BR-09 | Email đúng, mật khẩu sai | `401 INVALID_CREDENTIALS`, `"Email hoặc mật khẩu không đúng"`; không có `Set-Cookie` | `auth.flow.test.ts`, `auth.int.test.ts` (MySQL) | Pass |
| TC-054 | AC-02.4, BR-09 | Email không tồn tại, mật khẩu bất kỳ | Status và **toàn bộ body giống hệt** TC-053 (so sánh `toEqual`) | `auth.flow.test.ts`, `auth.int.test.ts` (MySQL) | Pass |
| TC-055 | BR-09 (dò email qua thời gian) | Service `login` với email không tồn tại, spy `bcrypt.compare` | `bcrypt.compare` vẫn được gọi đúng 1 lần (với `DUMMY_HASH`) rồi mới ném 401 | `auth.service.test.ts` | Pass |
| TC-056 | BR-09, thủ công | Postman: gọi **Xác thực → Đăng nhập** 5 lần với email không tồn tại và 5 lần với `customer@demo.local` + mật khẩu sai | Thời gian trả lời hai nhóm cùng cỡ (chênh < ~30 ms trung bình) | Thủ công | Thủ công – chờ nghiệm thu |
| TC-057 | AC-02.5 | Tài khoản `a.login@test.local`; đăng nhập `"A.LOGIN@TEST.LOCAL"` | `200` | `auth.flow.test.ts`, `auth.int.test.ts` (MySQL) | Pass |
| TC-058 | BR-02 | Đăng nhập `"  a.login@test.local  "` | `200` | `auth.flow.test.ts`, `auth.int.test.ts` (MySQL) | Pass |
| TC-059 | BR-03 | Mật khẩu đúng nhưng khác hoa thường (`"ABCD1234"` cho `abcd1234`) | `401 INVALID_CREDENTIALS` | `auth.flow.test.ts`, `auth.int.test.ts` (MySQL) | Pass |
| TC-060 | AC-02.6 | `loginSchema` / API: thiếu `email`; thiếu `password`; `password: ""`; `email: "abc"` | `400 BAD_REQUEST`, lỗi đúng `field` (`"Email không hợp lệ"` / `"Vui lòng nhập mật khẩu"`), **không** phải `401` | `auth.schema.test.ts`, `auth.http.test.ts` | Pass |
| TC-061 | Biên dài | Đăng nhập với mật khẩu 65 ký tự; email 192 ký tự | `400`, không `500` | `auth.schema.test.ts` | Pass |
| TC-062 | Thiết kế 2.2 (không áp BR-03 khi đăng nhập) | Đăng nhập email không tồn tại, mật khẩu `"abc"` (3 ký tự, không có số) | `401 INVALID_CREDENTIALS` (không phải `400`, không lộ quy tắc mật khẩu) | `auth.flow.test.ts`, `auth.int.test.ts` (MySQL) | Pass |
| TC-063 | Bảo mật, injection | `email: { "$ne": null }`; `email: "' OR '1'='1"`; email hợp lệ + `password: "' OR '1'='1"` | Lần lượt `400`, `400`, `401`; không bao giờ `200` hay `500` | `auth.schema.test.ts`, `auth.http.test.ts`, `auth.flow.test.ts`, `auth.int.test.ts` (MySQL) | Pass |

### 6. Đăng xuất (US-03)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-070 | AC-03.1 | Đăng nhập, rồi `POST /api/auth/logout` kèm cookie | `204`, body rỗng; `Set-Cookie` xoá `access_token` (giá trị rỗng, `Expires` năm 1970 hoặc `Max-Age=0`), cùng `Path=/`, `HttpOnly`, `SameSite=Lax` | `auth.flow.test.ts`, `auth.int.test.ts` (MySQL) | Pass |
| TC-071 | AC-03.1 | Dùng `request.agent` (giữ cookie): đăng nhập → đăng xuất → `GET /api/auth/me` | `/me` trả `401 UNAUTHORIZED` | `auth.flow.test.ts`, `auth.int.test.ts` (MySQL) | Pass |
| TC-072 | AC-03.3 | `POST /api/auth/logout` không có cookie | `204`, không lỗi | `auth.http.test.ts` | Pass |
| TC-073 | AC-03.3 | `POST /api/auth/logout` với cookie hết hạn; với cookie giả (`"abc"`) | Cả hai `204`, không `401` | `auth.http.test.ts` | Pass |
| TC-074 | ADR-0002 (hành vi đã biết) | Lưu chuỗi token trước khi đăng xuất; đăng xuất; gửi lại token đó trong header `Cookie` tới `/me` | Hiện tại dự kiến `200` (JWT không lưu phía server, còn hạn tới 7 ngày). Ghi nhận để BA xác nhận rủi ro, xem Q-QA-07 | `auth.int.test.ts` (MySQL) | Pass (hành vi đã biết; rủi ro đã chấp nhận R-03, Q-QA-07) |

### 7. "Tôi là ai" và `requireAuth` (US-04, BR-14, BR-18, D-1)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-080 | AC-04.2, BR-14 | Đăng nhập rồi `GET /api/auth/me` | `200`, `data` có **đúng** các khoá `id`, `name`, `email`, `phone`, `role` | `auth.flow.test.ts`, `auth.int.test.ts` (MySQL) | Pass |
| TC-081 | AC-05.4 | `GET /api/auth/me` không có cookie | `401 UNAUTHORIZED`, `"Bạn cần đăng nhập"` | `auth.http.test.ts`, `middlewares/auth.test.ts` | Pass |
| TC-082 | AC-04.3 | Cookie chứa JWT ký đúng `JWT_SECRET` nhưng `exp` đã qua 1 giây | `401 SESSION_EXPIRED`, `"Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại"`; response có `Set-Cookie` xoá `access_token` | `auth.http.test.ts`, `middlewares/auth.test.ts` | Pass |
| TC-083 | AC-04.3 (giả mạo) | JWT ký bằng secret khác | `401 SESSION_EXPIRED` + xoá cookie | `middlewares/auth.test.ts` | Pass |
| TC-084 | AC-04.3 (sửa đổi) | Lấy token thật, sửa phần payload thành `role: "ADMIN"` (base64), giữ chữ ký cũ | `401 SESSION_EXPIRED` | `middlewares/auth.test.ts` | Pass |
| TC-085 | AC-04.3, thiết kế 2.5 | Token `alg: "none"` (không chữ ký); token `HS512` ký đúng secret | Cả hai `401 SESSION_EXPIRED` (chỉ nhận HS256) | `middlewares/auth.test.ts` | Pass |
| TC-086 | Thiết kế 2.6, biên | Token ký đúng nhưng `sub` = `"abc"`, `"1.5"`, `"-1"`, `"0"`, hoặc thiếu `sub` | `401 SESSION_EXPIRED`, không `500` | `middlewares/auth.test.ts` | Pass |
| TC-087 | Biên | Cookie `access_token=abc`; cookie `access_token=` (rỗng) | `401` (không `500`, không `200`) | `middlewares/auth.test.ts` | Pass |
| TC-088 | Thiết kế 2.6 | Gửi token hợp lệ qua header `Authorization: Bearer <token>`, không có cookie | `401 UNAUTHORIZED` (chỉ nhận cookie) | `middlewares/auth.test.ts` | Pass |
| TC-089 | AC-04.4, BR-18 (**bắt buộc**) | Đăng nhập user khách; xoá user bằng Prisma; gọi `GET /api/auth/me` bằng cookie cũ | `401 SESSION_EXPIRED`; `Set-Cookie` xoá `access_token` | `auth.flow.test.ts`, `auth.int.test.ts` (MySQL) | Pass |
| TC-090 | BR-18 | Như TC-089 nhưng gọi `POST /api/bookings` với body hợp lệ | `401 SESSION_EXPIRED`, **không** `500` lỗi khoá ngoại; không có booking mới | `auth.flow.test.ts`, `auth.int.test.ts` (MySQL) | Pass |
| TC-091 | D-1 | Khách đăng nhập; đổi `role` của user thành `STAFF` bằng Prisma; gọi `GET /api/auth/me` và `POST /api/bookings` bằng cookie cũ | `/me` trả `role = "STAFF"`; `POST /api/bookings` → `403 FORBIDDEN` ngay (vai trò lấy từ DB, không từ token) | `auth.flow.test.ts`, `auth.int.test.ts` (MySQL) | Pass |
| TC-092 | D-1 | Ký token hợp lệ (đúng secret test) với `role: "ADMIN"` cho user có `role = CUSTOMER` trong DB; gọi route giả `requireAuth + requireRole(ADMIN)` | `403 FORBIDDEN` (server không tin `role` trong token) | `middlewares/auth.test.ts` | Pass |
| TC-093 | AC-04.2 | Đổi `name` của user trong DB rồi gọi `/me` | Trả `name` mới (đọc từ DB, không từ token) | `auth.flow.test.ts`, `auth.int.test.ts` (MySQL) | Pass |

### 8. Phân quyền phía máy chủ (US-05, BR-15)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-100 | AC-05.4 | `POST /api/bookings` body hợp lệ, không cookie | `401 UNAUTHORIZED`, `"Bạn cần đăng nhập"`; số booking trong DB không đổi | `auth.http.test.ts` | Pass |
| TC-101 | AC-05.3, BR-15 (**bắt buộc**) | STAFF đăng nhập, gọi `POST /api/bookings` với body hợp lệ | `403 FORBIDDEN`, `"Bạn không có quyền thực hiện thao tác này"`; số booking không đổi | `auth.flow.test.ts`, `auth.int.test.ts` (MySQL) | Pass |
| TC-102 | AC-05.5, BR-15 | ADMIN gọi `POST /api/bookings` body hợp lệ | `403 FORBIDDEN` (chỉ khách được đặt sân) | `auth.flow.test.ts`, `auth.int.test.ts` (MySQL) | Pass |
| TC-103 | BR-15 | Khách gọi `POST /api/bookings` với body `{}` | `400 BAD_REQUEST` (qua được `requireAuth` + `requireRole`, dừng ở `validate`) | `auth.flow.test.ts`, `auth.int.test.ts` (MySQL) | Pass |
| TC-104 | Thứ tự middleware | STAFF gọi `POST /api/bookings` với body `{}` | `403` (kiểm tra quyền trước validate, không lộ schema) | `auth.flow.test.ts`, `auth.int.test.ts` (MySQL) | Pass |
| TC-105 | AC-05.3 (route chỉ Quản lý) | Router giả `requireAuth, requireRole(ADMIN)`: gọi bằng CUSTOMER, STAFF, ADMIN | `403`, `403`, `200`. Khi có route bảng giá thật (tuần 2) bổ sung test STAFF sửa bảng giá → `403`, dữ liệu không đổi (xem Q-QA-06) | `middlewares/auth.test.ts` | Pass |
| TC-106 | AC-05.5 (khu nhân viên) | Router giả `requireAuth, requireRole(STAFF, ADMIN)`: gọi bằng CUSTOMER, STAFF, ADMIN | `403`, `200`, `200` | `middlewares/auth.test.ts` | Pass |
| TC-107 | AC-05.5 (công khai) | `GET /api/health` không cookie; và kèm cookie hết hạn | Cả hai `200` (route công khai không bị ảnh hưởng bởi phiên hỏng) | `auth.http.test.ts` | Pass |

### 9. Cookie và token (BR-07)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-110 | BR-07 (**bắt buộc**) | Đọc `Set-Cookie` của đăng ký (TC-001) và đăng nhập (TC-050) | Có `access_token=<jwt>`, `HttpOnly`, `SameSite=Lax`, `Path=/`, `Max-Age=604800`, `Expires` ≈ bây giờ + 7 ngày (± 60 s); **không** có `Secure` khi `NODE_ENV=test` | `auth.flow.test.ts`, `auth.int.test.ts` (MySQL) | Pass |
| TC-111 | Thiết kế 2.5 | `accessCookieOptions` khi `NODE_ENV=production` (`vi.stubEnv` + `vi.resetModules`) | `secure: true`, `httpOnly: true`, `sameSite: "lax"`, `maxAge: 604800000` | `auth.token.test.ts` | Pass |
| TC-112 | BR-07 | `signAccessToken({ id: 12, role: "STAFF" })` rồi decode | Header `alg = "HS256"`; `sub = "12"`; `role = "STAFF"`; `exp - iat = 604800`; verify được bằng `JWT_SECRET` | `auth.token.test.ts` | Pass |
| TC-113 | BR-07, biên thời gian | Token tạo lúc T; gọi `/me` với đồng hồ giả T + 7 ngày − 1 s, rồi T + 7 ngày + 1 s | Lần 1 `200`; lần 2 `401 SESSION_EXPIRED` | `middlewares/auth.test.ts` | Pass |
| TC-114 | BR-07 (không tự gia hạn) | Gọi `/me` thành công | Response **không** có `Set-Cookie` (không gia hạn phiên) | `auth.flow.test.ts`, `auth.int.test.ts` (MySQL) | Pass |
| TC-115 | BR-05, quy tắc bảo mật | `vi.spyOn(console, "log" / "info" / "warn" / "error")` suốt file `auth.test.ts` | Không lần log nào chứa mật khẩu test (`abcd1234`...), chuỗi token, hay `password_hash` | `auth.flow.test.ts`, `auth.int.test.ts` (MySQL) | Pass |

### 10. Giới hạn số lần (BR-10, AC-02.7, D-3)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-120 | AC-02.7 (**bắt buộc**) | App Express riêng: `createAuthLimiter({ windowMs: 15 phút, limit: 2, message: <câu đăng nhập> })` trước một handler trả `200`; gọi 3 lần | Lần 1, 2 → `200`; lần 3 → `429`, body `{ error: { code: "TOO_MANY_REQUESTS", message: "Bạn đã thử đăng nhập quá nhiều lần. Vui lòng thử lại sau 15 phút" } }` | `auth.rateLimit.test.ts` | Pass |
| TC-121 | BR-10 (đăng ký) | Như TC-120 với câu đăng ký | Lần 3 → `429`, `"Bạn đã thử đăng ký quá nhiều lần. Vui lòng thử lại sau 1 giờ"` | `auth.rateLimit.test.ts` | Pass |
| TC-122 | BR-10 (hết khung) | Limiter `limit: 1`, `windowMs` nhỏ (hoặc đồng hồ giả); gọi 2 lần, chờ qua khung, gọi lần 3 | Lần 2 `429`; lần 3 `200` | `auth.rateLimit.test.ts` | Pass |
| TC-123 | Thiết kế 2.7 | Đọc cấu hình `loginLimiter` / `registerLimiter` (nếu export) với `NODE_ENV` = `development` và `test` | development: đăng nhập 10 / 900000 ms, đăng ký 5 / 3600000 ms; test: 1000 | `auth.rateLimit.test.ts` | Pass |
| TC-124 | AC-02.7, thủ công | API chạy `NODE_ENV=development`; Postman **Xác thực → Đăng nhập** (Collection Runner): 10 lần `customer@demo.local` + mật khẩu sai, rồi 1 lần đúng `Demo@12345`. Thêm: 15 lần đúng liên tiếp (IP khác hoặc sau khi hết khung) | Lần 1–10 `401`; lần 11 `429` đúng câu thông báo dù mật khẩu đúng. 15 lần đúng liên tiếp đều `200` (lần đúng không bị đếm, Q-QA-08) | Thủ công | Thủ công – chờ nghiệm thu |
| TC-125 | Thiết kế 2.7 (limiter trước validate) | Postman: 10 lần **Đăng nhập** với body thiếu `password`, rồi 1 lần đúng `customer@demo.local` | 10 lần đầu `400`; lần 11 `429` | Thủ công | Thủ công – chờ nghiệm thu |
| TC-126 | BR-10 (đăng ký), thủ công | Postman **Xác thực → Đăng ký** 6 lần trong 1 giờ (email khác nhau) | Lần 1–5 `201`/`409`/`400` tuỳ dữ liệu; lần 6 `429` câu đăng ký | Thủ công | Thủ công – chờ nghiệm thu |
| TC-127 | BR-10 (bộ đếm riêng) | App riêng gắn 2 limiter `limit: 1` cho `/login` và `/register`; gọi `/login` 2 lần rồi `/register` 1 lần | `/login` lần 2 `429`; `/register` vẫn `200` | `auth.rateLimit.test.ts` | Pass |
| TC-128 | D-3 (`TRUST_PROXY=0`) | App riêng `app.set("trust proxy", 0)` + limiter `limit: 1`; gửi 2 request với `X-Forwarded-For` khác nhau | Lần 2 vẫn `429` (không lách giới hạn bằng header giả) | `auth.rateLimit.test.ts` | Pass |
| TC-129 | D-3 | Đọc env khi thiếu `TRUST_PROXY`; khi `TRUST_PROXY=-1` hoặc `abc` | Thiếu → `0`; giá trị sai → app dừng với thông báo lỗi biến môi trường | Thủ công (chạy `npm run dev` với giá trị sai) | Thủ công – chờ nghiệm thu |
| TC-130 | D-3 (limiter chung JSON) | Postman Runner gọi **Hệ thống → Health check** 301 lần với `NODE_ENV=development` | Lần 301 `429` dạng JSON `{ error: { code: "TOO_MANY_REQUESTS", message: <tiếng Việt> } }`, không phải chuỗi mặc định của thư viện | `auth.rateLimit.test.ts` (BUG-02, câu chữ) + Thủ công | Pass (BUG-02 đã sửa, test hồi quy pass; đếm 301 lần bằng Postman vẫn để nghiệm thu) |
| TC-131 | BR-10 (nới khi test) | Trong `auth.test.ts` gọi đăng nhập 20 lần liên tiếp | Không lần nào `429` | `auth.flow.test.ts`, `auth.int.test.ts` (MySQL) | Pass |

### 11. Bảo mật chung (BR-05, BR-14, BR-16)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-140 | BR-05, BR-14 (**bắt buộc**) | Hàm kiểm tra đệ quy toàn bộ JSON của mọi response trong suite: đăng ký `201`/`400`/`409`, đăng nhập `200`/`401`/`400`, `/me` `200`/`401` | Không có khoá `passwordHash`, `password_hash`, `password`, `confirmPassword`; chuỗi JSON không chứa `$2a$` / `$2b$` | `auth.flow.test.ts` | Pass |
| TC-141 | BR-05 | Đăng ký với mật khẩu sai quy tắc `"abcdefgh"` | `details` không lặp lại giá trị mật khẩu đã gửi | `auth.http.test.ts` | Pass |
| TC-142 | BR-16 | Giả lỗi DB: `vi.spyOn(prisma.user, "create").mockRejectedValue(new Error("connect ECONNREFUSED"))`, gọi đăng ký | `500 INTERNAL_ERROR`, `"Lỗi hệ thống, vui lòng thử lại sau"`; body không chứa `ECONNREFUSED`, stack, SQL | `auth.service.test.ts`, `auth.flow.test.ts`, `middlewares/errorHandler.test.ts` | Pass |
| TC-143 | Thiết kế 5 (CORS) | `POST /api/auth/login` với `Origin: https://evil.example`; với `Origin: http://localhost:3000` | Evil: không có `Access-Control-Allow-Origin`; localhost: có `Access-Control-Allow-Origin: http://localhost:3000` và `Access-Control-Allow-Credentials: true` | `auth.http.test.ts` | Pass |
| TC-144 | Bảo mật header | Gọi bất kỳ route `/api/auth/*` | Không có `X-Powered-By`; có header Helmet (ví dụ `X-Content-Type-Options: nosniff`) | `auth.http.test.ts` | Pass |
| TC-145 | XSS lưu trữ | Đăng ký với `name: "<script>alert(1)</script>"` | `201`; `Content-Type: application/json`; `name` trả về đúng nguyên văn (API không render HTML; frontend phải escape – kiểm ở TC-229) | `auth.flow.test.ts`, `auth.int.test.ts` (MySQL) | Pass |
| TC-147 | BR-13, BR-16 (QA thêm khi chạy test) | `POST /api/auth/login` body JSON hợp lệ nhưng header `Content-Type: application/json; charset=latin1`; lần 2 header `Content-Encoding: br` với body không nén | `4xx` (`400` hoặc `415`) dạng `{ error }` tiếng Việt, không `500`, không ghi log lỗi hệ thống | `auth.http.test.ts` (3 test BUG-01) | Pass (BUG-01 đã sửa: `415` / `4xx`, không `500`) |
| TC-148 | BR-18, AC-04.4 (QA thêm, biên song song) | Tài khoản bị xoá **giữa** lúc `requireAuth` tra DB (còn) và lúc `getMe` tra DB (đã mất). Tái hiện bằng Prisma giả: `findUnique` lần 1 trả user, lần 2 trả `null`, gọi `GET /api/auth/me` với token hợp lệ | `401 SESSION_EXPIRED` **và** `Set-Cookie` xoá `access_token` (như TC-089) | `auth.flow.test.ts` (BUG-03) | Pass (BUG-03 đã sửa: có `Set-Cookie` xoá cookie) |
| TC-146 | Sai method | `GET /api/auth/login`, `GET /api/auth/logout` | `404 NOT_FOUND` dạng JSON, không làm gì phiên | `auth.http.test.ts` | Pass |

### 12. Dữ liệu mẫu (BR-06, thiết kế 2.8)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-150 | BR-06 | `cd api && npm run db:seed`; Postman **Xác thực → Đăng nhập** lần lượt `admin@demo.local`, `staff@demo.local`, `customer@demo.local` với `Demo@12345`; sau mỗi lần gọi **Tôi là ai** | Cả 3 `200`, `role` lần lượt `ADMIN`, `STAFF`, `CUSTOMER` | Thủ công | Thủ công – chờ nghiệm thu |
| TC-151 | Thiết kế 2.8 | Đổi `password_hash` của `customer@demo.local` trong Prisma Studio; chạy lại seed; đăng nhập `Demo@12345` | `200` (seed đặt lại mật khẩu demo); chạy seed nhiều lần không tạo trùng user | Thủ công | Thủ công – chờ nghiệm thu |
| TC-152 | BR-06, BE-9 | Đọc `README.md` và `api/.env.example` | README có bảng 3 tài khoản thử, mật khẩu, lệnh `npm run db:seed`, ghi chú chỉ dùng demo; `.env.example` có `TRUST_PROXY=0` | Thủ công (review) | Pass (QA review 2026-11-07: README có bảng 3 tài khoản, `Demo@12345`, `npm run db:seed`, ghi chú chỉ dùng demo; `api/.env.example` có `TRUST_PROXY=0`) |

### 13. Giao diện (`web/`, chạy 2026-11-07 trên branch `feature/auth-ui`)

Cách kiểm: unit test Vitest trong `web/` (cột "Tự động?"), gọi HTTP qua web dev server `http://localhost:3000` (rewrites → API `:5000`, DB dev đã seed) bằng `curl` với cookie thật, và đọc code. **Pass** = QA đã xác nhận kết quả mong đợi chính bằng test tự động hoặc HTTP. **Thủ công – chờ nghiệm thu** = cần nhìn / thao tác trên trình duyệt mà QA không có trình duyệt để tự xác nhận (cột kết quả ghi rõ Frontend đã thử tay hay chưa).

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-200 | AC-01.1 | Chưa đăng nhập, mở `/register`, nhập đúng 5 trường, bấm "Đăng ký" | Toast "Đăng ký thành công"; chuyển `/`; thanh điều hướng hiện họ tên | Thủ công | Thủ công – chờ nghiệm thu (FE đã thử đạt; QA kiểm HTTP: `POST /api/auth/register` qua `:3000` → `201` + cookie, sau đó `/account` `200`) |
| TC-201 | AC-01.1, BR-12 | Chưa đăng nhập mở `/booking/new` → bị chuyển `/login?next=...` → bấm link "Đăng ký" → đăng ký | Sau đăng ký quay về `/booking/new` (Q-QA-11) | `web/src/proxy.test.ts` (chuyển `/login?next=`), `features/auth/components/auth-link.test.ts` (link mang `next`), `lib/roles.test.ts` (`safeNext` giữ `/booking/new` cho khách) + Thủ công | Pass (từng bước logic tự động; FE đã thử tay đạt cả luồng) |
| TC-202 | AC-01.2 | Đăng ký bằng `customer@demo.local` và `CUSTOMER@demo.local ` | "Email này đã được sử dụng" ngay dưới ô email; không chuyển trang | `features/auth/errors.test.ts` (`409 EMAIL_TAKEN` → lỗi ô `email`) + API TC-030, TC-031 | Pass (FE đã thử tay đạt phần hiển thị) |
| TC-203 | AC-01.3 | Để trống từng trường bắt buộc; email sai; mật khẩu `abcdefgh`; nhập lại không khớp; SĐT `12345` | Lỗi tiếng Việt dưới đúng ô; tab Network **không** có request `register` | `lib/validation/auth.test.ts` (form trống, từng quy tắc), `lib/validation/auth.parity.test.ts` | Pass (schema; React Hook Form không gọi `onSubmit` khi schema lỗi; FE đã thử tay đạt phần Network) |
| TC-204 | BR-13 | Chạy cùng bộ dữ liệu TC-009..TC-026, TC-043, TC-060..TC-063 qua schema web và schema API | Cùng kết quả hợp lệ / không hợp lệ, cùng giá trị sau parse, cùng câu thông báo từng ô | `web/src/lib/validation/auth.parity.test.ts` (**QA thêm**, 68 test, nạp thẳng `api/src/modules/auth/auth.schema.ts`; tự bỏ qua khi thiếu `api/node_modules` như job CI `web`), `lib/validation/auth.test.ts` | Pass |
| TC-205 | AC-01.5, BR-11 | Đăng nhập lần lượt 3 vai trò rồi mở `/register` | Khách → `/`; Nhân viên → `/staff`; Quản lý → `/admin`; không thấy form | `web/src/features/auth/server.test.ts` (**QA thêm**) + HTTP | Pass (curl với cookie 3 tài khoản demo: `/register` → `307` tới `/`, `/staff`, `/admin`; chuyển ở server nên không render form; chưa đăng nhập `/register` → `200`) |
| TC-206 | AC-01.6 | Bấm "Đăng ký" 2 lần thật nhanh (hoặc throttle mạng "Slow 3G") | Nút bị khoá + spinner sau lần 1; Network chỉ 1 request; DB 1 tài khoản | Thủ công | Thủ công – chờ nghiệm thu (chưa ai thử. Đọc code: nút `disabled` khi `isPending` / `isSuccess` + chặn trong `onSubmit`; nếu vẫn lọt 2 request thì API chỉ tạo 1 tài khoản, TC-033) |
| TC-207 | AC-02.1 | Đăng nhập `customer@demo.local` ở `/login` | Chuyển `/`; thanh điều hướng hiện họ tên | `lib/roles.test.ts` (`defaultPathFor`, `safeNext`) + Thủ công | Thủ công – chờ nghiệm thu (FE đã thử đạt; QA kiểm HTTP: đăng nhập qua `:3000` → `200`, `role = CUSTOMER`) |
| TC-208 | AC-02.2 | Đăng nhập `staff@demo.local` | Chuyển `/staff` | như TC-207 | Thủ công – chờ nghiệm thu (FE đã thử đạt; HTTP `200`, `role = STAFF`) |
| TC-209 | AC-02.3 | Đăng nhập `admin@demo.local` | Chuyển `/admin` | như TC-207 | Thủ công – chờ nghiệm thu (FE đã thử đạt; HTTP `200`, `role = ADMIN`) |
| TC-210 | AC-02.4 | Đăng nhập sai mật khẩu; rồi email không tồn tại | Cùng câu "Email hoặc mật khẩu không đúng"; ô mật khẩu bị xoá trắng; ô email giữ nguyên | `features/auth/errors.test.ts` (câu chung) + Thủ công | Thủ công – chờ nghiệm thu (câu thông báo Pass tự động; xoá ô mật khẩu FE đã thử đạt, code `resetField("password")`) |
| TC-211 | AC-02.6 | Bỏ trống email / mật khẩu; email `abc` | Lỗi dưới ô tương ứng; Network không có request `login` | `lib/validation/auth.test.ts`, `lib/validation/auth.parity.test.ts` | Pass (schema; FE đã thử tay đạt phần hiển thị và Network) |
| TC-212 | AC-02.7 | Đăng nhập 11 lần trong 15 phút (`NODE_ENV=development`) | Lần 11 hiện banner "Bạn đã thử đăng nhập quá nhiều lần. Vui lòng thử lại sau 15 phút" | `features/auth/errors.test.ts` (`429` → banner đúng câu) + HTTP | Pass (QA: 10 lần `customer@demo.local` sai mật khẩu qua `:3000/api/auth/login` → `401` × 10; lần 11 mật khẩu **đúng** → `429 TOO_MANY_REQUESTS` đúng câu. Banner trên trình duyệt chưa nhìn tận mắt) |
| TC-213 | AC-02.8 | Đã đăng nhập (3 vai trò) mở `/login` | Chuyển về trang mặc định theo vai trò | `features/auth/server.test.ts` (**QA thêm**) + HTTP | Pass (curl: `/login` → `307` tới `/`, `/staff`, `/admin`) |
| TC-214 | AC-03.1 | Bấm "Đăng xuất" | Chuyển `/login`; thanh điều hướng hiện "Đăng nhập", "Đăng ký"; DevTools → Cookies không còn `access_token` | Thủ công | Thủ công – chờ nghiệm thu (FE đã thử đạt; phần API TC-070, TC-071 Pass) |
| TC-215 | AC-03.2 | Đăng nhập khách → mở `/account/bookings` → đăng xuất → bấm Back | Không thấy dữ liệu cũ, bị chuyển `/login`; response trang có `Cache-Control: no-store` | Thủ công + HTTP | Thủ công – chờ nghiệm thu (FE đã thử đạt nút Back; QA kiểm HTTP: `/account`, `/account/bookings` có `Cache-Control: no-store`, kể cả response `307`) |
| TC-216 | AC-03.3 | Xoá cookie bằng DevTools (hoặc tắt API) rồi bấm "Đăng xuất" | Vẫn chuyển `/login`, không báo lỗi | HTTP + đọc code | Pass (`POST /api/auth/logout` qua `:3000` không cookie → `204`. Tắt API: `useLogout` bắt mọi lỗi trong `mutationFn` và luôn `window.location.assign("/login")` ở `onSettled`. QA chưa bấm nút trên trình duyệt) |
| TC-217 | AC-04.1 | Đăng nhập (3 vai trò); F5; mở tab mới cùng trình duyệt | Vẫn đăng nhập; họ tên + menu đúng vai trò (Khách: Đơn của tôi, Hồ sơ; Nhân viên: Lịch sân hôm nay, Việc của tôi; Quản lý: Tổng quan + khu nhân viên) | `features/auth/nav.test.ts` (menu theo vai trò) + HTTP | Pass (request mới cùng cookie: `/api/auth/me` trả đúng họ tên + vai trò cả 3 tài khoản, `/account` và `/` `200`. Menu hiển thị: FE đã thử đạt) |
| TC-218 | AC-04.3 (**sửa theo Q-QA-10**) | Sửa giá trị cookie `access_token` trong DevTools (giả mạo) rồi mở `/account` | Bị coi là chưa đăng nhập: chuyển `/login?next=%2Faccount`, **không** có `?expired=1`, **không** có banner hết hạn; `/login` hiện form bình thường. Phiên quá 7 ngày: trình duyệt tự xoá cookie, xử lý như chưa đăng nhập (Q-QA-10) | `features/auth/server.test.ts` (**QA thêm**) + HTTP | Pass (curl cookie `access_token=forged`: `/account` → `307 /login?next=%2Faccount`; `/login` `200`, có form, không có chữ "hết hạn"; `/api/auth/me` qua rewrites trả `401 SESSION_EXPIRED` + `Set-Cookie` xoá cookie, nên header phía trình duyệt dọn cookie hỏng) |
| TC-219 | AC-04.4 | Đăng nhập khách; xoá user trong Prisma Studio; tải lại trang `/account` | Chuyển `/login` | `features/auth/server.test.ts` (**QA thêm**) + HTTP | Pass (QA đăng ký `qa-tc219-...@test.local` qua `:3000`, `/account` `200`; xoá user bằng Prisma; `/account` → `307 /login?next=%2Faccount`; `/api/auth/me` → `401 SESSION_EXPIRED` + xoá cookie) |
| TC-220 | AC-05.1, BR-12 | Chưa đăng nhập mở lần lượt `/account`, `/account/bookings`, `/booking/new?courtId=1`, `/staff`, `/staff/tasks`, `/admin`, `/admin/pricing` | Mỗi trang chuyển `/login?next=<đường dẫn + query>`; đăng nhập đúng vai trò xong quay lại đúng trang đó | `web/src/proxy.test.ts` (**QA thêm**), `lib/roles.test.ts` (`safeNext`) + Thủ công | Pass (FE đã thử tay đạt phần quay lại) |
| TC-221 | AC-05.2 | Đăng nhập khách mở `/staff`, `/admin` | Trang "Bạn không có quyền truy cập trang này" + nút về `/`; Network không có request lấy dữ liệu khu vực đó | `features/auth/server.test.ts` (**QA thêm**: chỉ gọi `/me` 1 lần) + HTTP | Pass (curl khách `/staff`, nhân viên `/admin`: có câu "Bạn không có quyền truy cập trang này". Status HTTP là `200`, không phải `403`; requirements không quy định nên không tính bug) |
| TC-222 | AC-05.5, BR-15 | Ma trận: 3 vai trò + chưa đăng nhập × `/`, `/venues`, `/account`, `/account/bookings`, `/booking/new`, `/staff`, `/admin` | Khớp bảng BR-15: Khách vào `/account*`, `/booking/new`, không vào `/staff`, `/admin`; Nhân viên vào `/account`, `/staff`, bị chặn `/booking/new`, `/account/bookings`, `/admin`; Quản lý vào `/account`, `/staff`, `/admin`, bị chặn `/booking/new`, `/account/bookings`; trang công khai ai cũng vào | `lib/roles.test.ts` (`canAccess`), `features/auth/server.test.ts` (`getAreaAccess`) + HTTP | Pass (FE đã thử tay đạt) |
| TC-223 | BR-12 (open redirect) | `safeNext(next, role)` với `/booking/new` (khách), `//evil.com`, `/\evil.com`, `https://evil.com`, `javascript:alert(1)`, `evil.com`, `""`, `/admin` (khách), `/%2F%2Fevil.com` | Chỉ `/booking/new` cho khách được giữ; mọi trường hợp còn lại trả trang mặc định BR-11 | `web/src/lib/roles.test.ts` | Pass |
| TC-224 | BR-11, BR-12 | Đăng nhập nhân viên từ `/login?next=/admin` | Chuyển `/staff` (next không đúng quyền thì bỏ) | `lib/roles.test.ts` + Thủ công | Pass (FE đã thử tay đạt) |
| TC-225 | BR-11 | `defaultPathFor` cho 3 vai trò | `CUSTOMER → /`, `STAFF → /staff`, `ADMIN → /admin` | `web/src/lib/roles.test.ts` | Pass |
| TC-226 | BR-07 (httpOnly) | Sau đăng nhập, mở Console chạy `document.cookie` | Không chứa `access_token` | HTTP + Thủ công | Pass (cookie nhận qua rewrites `:3000` có cờ `HttpOnly`, `Path=/`; FE đã thử `document.cookie` đạt) |
| TC-227 | D-2 | Tab Network khi đăng nhập | Request đi tới `/api/auth/login` cùng domain web (qua rewrites), không gọi thẳng `localhost:5000` | `lib/api.test.ts` (gọi đường dẫn tương đối) + HTTP | Pass (đăng nhập qua `http://localhost:3000/api/auth/login` chạy; FE đã thử Network đạt) |
| TC-228 | Thiết kế 4.2 | Xem `<head>` của `/login`, `/register`; tắt API rồi bấm Đăng nhập | Có title đúng và `robots: noindex`; khi API lỗi / 500 hiện banner lỗi tiếng Việt, nút mở khoá lại | `features/auth/errors.test.ts`, `features/auth/server.test.ts` (API lỗi vẫn hiện form) + HTTP | Pass (title "Đăng nhập \| Đặt Sân Thể Thao", "Đăng ký tài khoản \| Đặt Sân Thể Thao"; `<meta name="robots" content="noindex, nofollow">`; FE đã thử tắt API đạt) |
| TC-229 | XSS | Đăng nhập tài khoản ở TC-145 (`name` chứa `<script>`) | Thanh điều hướng hiển thị nguyên văn chuỗi, không chạy script | Thủ công | Thủ công – chờ nghiệm thu (FE đã thử đạt; code render `{user.name}` qua React, không có `dangerouslySetInnerHTML` trong `web/src`) |

## Tổng hợp

| Nhóm | Unit | Tích hợp API | Thủ công | Hoãn – chờ web/ | Cộng |
| --- | --- | --- | --- | --- | --- |
| Thành công (TC-001..009, 050..052, 057, 058, 070..072, 080, 093, 103, 107, 110..112, 114, 150..152) | 2 | 23 | 3 | – | 28 |
| Lỗi / dữ liệu sai (TC-010..028, 030..032, 053..055, 059..062) | 16 | 13 | – | – | 29 |
| Biên / đồng thời / giới hạn (TC-029, 033..035, 073, 074, 113, 120..131, 146) | 1 | 14 | 5 | – | 20 |
| Bảo mật / phân quyền (TC-036, 040..043, 056, 063, 081..092, 100..102, 104..106, 115, 140..145) | 1 | 30 | 1 | – | 32 |
| Giao diện (TC-200..229) | – | – | – | 30 | 30 |
| **Cộng** | **20** | **80** | **9** | **30** | **139** |

Ghi chú đếm: test case ghi "Unit + Tích hợp API" (TC-022, TC-060) tính vào Tích hợp API; TC-123 tính Unit. Trong nhóm Giao diện có 4 test case dự kiến tự động bằng unit test ở `web/` (TC-204, TC-222, TC-223, TC-225), còn lại thử tay. Bảng trên là kế hoạch ban đầu (139 test case); khi chạy test QA thêm TC-147, TC-148 (bảo mật / biên, Thủ công) → **141**.

### Kết quả lần chạy 2026-11-07 (lần 2, branch `feature/auth-ui`)

| Nhóm | Pass | Fail | Thủ công – chờ nghiệm thu | Cộng |
| --- | --- | --- | --- | --- |
| Thành công | 26 | – | 2 (TC-150, TC-151) | 28 |
| Lỗi / dữ liệu sai | 29 | – | – | 29 |
| Biên / đồng thời / giới hạn | 17 (TC-130, TC-148 chuyển Pass) | – | 4 (TC-124, TC-125, TC-126, TC-129) | 21 |
| Bảo mật / phân quyền | 32 (TC-147 chuyển Pass) | – | 1 (TC-056) | 33 |
| Giao diện (TC-200..229) | 21 | – | 9 (TC-200, 206, 207, 208, 209, 210, 214, 215, 229) | 30 |
| **Cộng** | **125** | **0** | **16** | **141** |

Lần 1 (branch `feature/auth`, trước khi có `web/`): 101 Pass, 3 Fail (TC-130, TC-147, TC-148), 7 Thủ công, 30 Hoãn chờ `web/`.

**Ghi chú lần chạy 2 (không tính bug):**
- QA không có trình duyệt tự động; 9 test case giao diện còn lại cần nhìn / thao tác (toast, chuyển trang phía client, xoá ô mật khẩu, nút Back, bấm đúp, XSS hiển thị). Frontend đã thử tay đạt 8/9; **TC-206 chưa ai thử**.
- TC-212 làm lộ trạng thái giới hạn đăng nhập của API dev (bộ đếm trong bộ nhớ, theo IP `localhost`): sau khi chạy, đăng nhập từ máy này bị `429` tới khi hết 15 phút hoặc khởi động lại API.
- TC-218, TC-219: khi layout server nhận `401` thì chuyển `/login` nhưng không xoá được cookie hỏng (server component không đặt cookie được; `Set-Cookie` của API ở lời gọi server-to-server không tới trình duyệt). Cookie hỏng được dọn khi header gọi `/api/auth/me` từ trình duyệt (qua rewrites, có `Set-Cookie` xoá). Không gây vòng lặp chuyển trang (proxy chỉ chặn 4 khu vực, `/login` không qua proxy).
- TC-221: trang "không có quyền" trả HTTP `200`; requirements không quy định mã, ghi nhận để Tech Lead cân nhắc `403` nếu muốn.
- TC-206 (đọc code): `onSubmit` chặn bằng `registerUser.isPending` đọc từ lần render trước; hai lần submit trong cùng một khung (trước khi React render lại) vẫn có thể lọt qua chặn này. Thực tế nút đã `disabled` ngay sau render kế tiếp và API chống tạo trùng (TC-033), nên chỉ cần kiểm khi nghiệm thu.

Test tự động tương ứng (cột "Tự động?" đã ghi file thật):

| File | Loại | Cần MySQL? | Số test |
| --- | --- | --- | --- |
| `api/src/modules/auth/auth.schema.test.ts` | Unit schema | Không | 45 |
| `api/src/modules/auth/auth.service.test.ts` | Unit service, Prisma giả | Không | 10 |
| `api/src/modules/auth/auth.token.test.ts` | Unit token / cookie | Không | 5 |
| `api/src/modules/auth/auth.rateLimit.test.ts` | App Express riêng + limiter | Không | 8 |
| `api/src/middlewares/auth.test.ts`, `errorHandler.test.ts` | Middleware, Prisma giả | Không | 21 + 1 |
| `api/src/modules/auth/auth.http.test.ts` | HTTP qua `app`, dừng trước DB | Không | 22 |
| `api/src/modules/auth/auth.flow.test.ts` (**QA thêm 2026-11-07**) | HTTP qua `app` cả luồng, Prisma giả | Không | 25 |
| `api/src/modules/auth/auth.int.test.ts` | Tích hợp, MySQL test thật | Có | 40 |
| `web/src/lib/roles.test.ts` | Unit `defaultPathFor`, `canAccess`, `safeNext` | Không | 67 |
| `web/src/lib/validation/auth.test.ts` | Unit schema form | Không | 47 |
| `web/src/lib/validation/auth.parity.test.ts` (**QA thêm lần 2**) | So sánh schema web ↔ API cùng bộ dữ liệu (TC-204) | Không (cần `api/node_modules`, thiếu thì bỏ qua) | 68 |
| `web/src/proxy.test.ts` (**QA thêm lần 2**) | Unit `proxy` (TC-220) | Không | 11 |
| `web/src/features/auth/server.test.ts` (**QA thêm lần 2**) | `getCurrentUser`, `getAreaAccess`, page `/login` `/register` với `next/headers`, `next/navigation`, `fetch` giả (TC-205, 213, 218, 219, 221, 222, 228) | Không | 21 |
| `web/src/features/auth/errors.test.ts`, `nav.test.ts`, `components/auth-link.test.ts` | Unit lỗi form, menu, link `next` | Không | 9 + 6 + 2 |
| `web/src/lib/api.test.ts`, `format.test.ts` | Unit `apiFetch`, định dạng | Không | 11 + 16 |

`auth.flow.test.ts` phủ lại phần lớn test case tích hợp ở mức HTTP (đăng ký / đăng nhập / đăng xuất / `/me` / phân quyền đặt sân, cookie BR-07, không lộ `passwordHash`, gán cứng `CUSTOMER`, DUMMY_HASH cost 10, TC-115 không log bí mật) để máy không có MySQL vẫn kiểm được. Các hành vi chỉ DB thật mới chứng minh được (unique index khi gọi song song TC-033..035, utf8mb4 TC-007, dữ liệu thật trong bảng TC-005, TC-008, TC-032) chỉ dựa vào `auth.int.test.ts`.

## Câu hỏi cho BA
Tiêu chí mơ hồ, mâu thuẫn hoặc không kiểm tra được (viết ở chế độ "viết test case").

- [x] **Q-QA-01 (mâu thuẫn, quan trọng)** BR-18, R-01 và mục 6 "Ngoài phạm vi" ghi "đổi vai trò thì phiên cũ vẫn mang vai trò cũ tới khi hết hạn", nhưng D-1 (đã duyệt) cho `requireAuth` lấy vai trò từ DB nên đổi vai trò có hiệu lực ngay. Test TC-091, TC-092 đang theo D-1. Đề nghị BA sửa BR-18, R-01 và dòng cuối mục 6 cho khớp, tránh người nghiệm thu hiểu ngược.
- [x] **Q-QA-02** BR-03 "ít nhất 1 chữ cái": chỉ chữ Latin A–Z hay cả chữ tiếng Việt có dấu? Thiết kế dùng `/[A-Za-z]/` nên `"đđđđđđđ1"` hay `"ééééééé1"` bị từ chối. Ngoài ra mật khẩu nhiều ký tự có dấu có thể vượt 72 byte và bị bcrypt cắt (đã ghi rủi ro trong design): có cần nói rõ cho người dùng không?
- [x] **Q-QA-03** BR-04 số điện thoại: có chấp nhận khi người dùng gõ có dấu cách / gạch (`0912 345 678`, `0912-345-678`) hoặc `+84912345678` không (tự chuẩn hoá) hay báo lỗi như thiết kế hiện tại (TC-024)? BR-04 ghi "số di động" nhưng quy tắc `0` + 9 số cũng nhận số bàn `02...`: có cần chặn không?
- [x] **Q-QA-04** Gửi `phone: null` (một số thư viện form gửi `null` khi ô trống) thì coi như không nhập hay báo lỗi? (TC-026; câu hỏi cũng cho Tech Lead.)
- [x] **Q-QA-05** AC-01.3 yêu cầu báo lỗi khi "để trống trường bắt buộc" nhưng không ghi câu thông báo. Thiết kế dùng lại câu độ dài (họ tên trống → "Họ tên cần từ 2 đến 100 ký tự", email trống → "Email không hợp lệ"), trong khi đăng nhập dùng "Vui lòng nhập mật khẩu". Chấp nhận như vậy hay cần câu riêng kiểu "Vui lòng nhập họ tên" cho thống nhất?
- [x] **Q-QA-06** AC-05.3 lấy ví dụ "Nhân viên sửa bảng giá", nhưng hiện chưa có route nào chỉ dành cho Quản lý (bảng giá làm ở tuần 2). Trong chức năng này QA kiểm bằng router giả `requireRole(ADMIN)` (TC-105) và `POST /api/bookings` (TC-101, TC-102). Đồng ý nghiệm thu AC-05.3 theo cách này và bổ sung test thật khi có route bảng giá?
- [x] **Q-QA-07** Mục tiêu US-03 là "người khác dùng chung máy không truy cập được tài khoản". Đăng xuất chỉ xoá cookie trên trình duyệt; nếu token đã bị sao chép trước đó thì vẫn dùng được tới khi hết 7 ngày (JWT không lưu phía server, TC-074). Đề nghị BA ghi nhận đây là rủi ro đã chấp nhận ở mục 8.
- [x] **Q-QA-08** BR-10 giới hạn 10 lần đăng nhập / 15 phút **theo IP, tính cả lần đúng**. Nhân viên và khách dùng chung wifi tại cụm sân (cùng IP công cộng) sẽ chia nhau 10 lượt; ví dụ 4 nhân viên đầu ca + vài khách đăng nhập lại là có thể bị chặn 15 phút. Chấp nhận, hay chỉ đếm lần sai (`skipSuccessfulRequests`)?
- [x] **Q-QA-09** AC-01.5 chỉ nói về giao diện. Nếu đã đăng nhập mà vẫn gọi thẳng `POST /api/auth/register` (hoặc `login` tài khoản khác) thì API tạo tài khoản mới và ghi đè cookie phiên hiện tại. Có cần API từ chối không, hay chấp nhận?
- [x] **Q-QA-10 (không kiểm tra được như đang viết)** AC-04.3 "phiên đã quá 7 ngày → chuyển `/login` với thông báo hết hạn". Vì cookie có `Max-Age` 7 ngày trùng hạn JWT, sau 7 ngày trình duyệt tự xoá cookie, request tới không còn cookie nên hệ thống không phân biệt được "hết hạn" với "chưa đăng nhập" và sẽ **không** hiện thông báo hết hạn. Thông báo chỉ hiện khi cookie bị sửa / giả mạo hoặc tài khoản bị xoá. BA chấp nhận như vậy, hay muốn cách khác (ví dụ cookie sống lâu hơn JWT)?
- [x] **Q-QA-11** AC-01.1 ghi đăng ký xong chuyển về "trang khách đang định vào trước đó (BR-12)", nhưng BR-12 chỉ mô tả việc nhớ trang khi bị chuyển tới `/login`. Link "Đăng ký" trên `/login?next=...` có mang theo `next` sang `/register` không? (TC-201.)
- [x] **Q-QA-12** Thông báo 429 của đăng ký ("Bạn đã thử đăng ký quá nhiều lần. Vui lòng thử lại sau 1 giờ") và câu 429 của giới hạn chung 300 / 15 phút chỉ có trong design, chưa có trong requirements. BA xác nhận câu chữ để nghiệm thu.

**Ghi chú cho Tech Lead / developer (không phải câu hỏi nghiệp vụ):**
- ~~`errorHandler` hiện chỉ nhận `AppError`; lỗi của `express.json` sẽ thành 500.~~ Đã xử lý JSON hỏng (400) và body quá lớn (413), TC-027, TC-029 Pass. Còn sót các loại lỗi body-parser khác, xem BUG-01.
- ~~Repo chưa có cấu hình chạy test tích hợp với DB.~~ Đã có (`vitest.config.mts`, `test/`, `npm run test:db:prepare`, `npm run test:int`).
- ~~Chưa có khung test cho `web/`.~~ Đã có Vitest (`web/vitest.config.mts`, môi trường `node`). Chưa có jsdom / Testing Library nên các test case cần render component (TC-206, TC-210 phần xoá ô) vẫn thử tay.
- Ghi nhận (không phải bug, không lộ bí mật): `src/lib/prisma.ts` bật `log: ["error"]` nên mỗi lần đăng ký trùng email (P2002, đã đổi thành 409 đúng) Prisma vẫn in `prisma:error Invalid prisma.user.create() invocation ... Unique constraint failed` ra stdout (thấy khi chạy TC-033..035). Khi gắn Sentry / pino ở tuần 6 nên cân nhắc tắt log `error` của Prisma hoặc lọc lỗi đã xử lý để log không đầy lỗi giả.

## Bug

**Lần chạy 2 (2026-11-07, `feature/auth-ui`):** không có bug mới ở `web/` (không có BUG-05). BUG-01, BUG-02, BUG-03 đã được sửa ở bước 8 và có test hồi quy pass (`auth.http.test.ts` 3 test TC-147, `auth.rateLimit.test.ts` TC-130, `auth.flow.test.ts` TC-148). BUG-04 đã chốt ở tài liệu (requirements BR-04 dùng câu của design). Các mô tả bên dưới giữ lại làm lịch sử.

Lần chạy 1: không có bug mức Cao hoặc Trung bình. Các điểm QA kiểm kỹ theo yêu cầu đều đúng: không lộ `passwordHash` (TC-140, `publicUserSelect` + bỏ `passwordHash` sau login), vai trò gán cứng `CUSTOMER` (TC-040..043), chuẩn hoá số điện thoại (TC-024..026), `DUMMY_HASH` là bcrypt cost 10 thật nên email không tồn tại vẫn tốn cùng thời gian so sánh (TC-055 + test `getRounds`), giới hạn đăng nhập chỉ đếm lần sai và chặn cả lần đúng khi đã chạm giới hạn (Q-QA-08), `errorHandler` trả 400 / 413 cho JSON hỏng / quá lớn, `requireAuth` xoá cookie khi `SESSION_EXPIRED` (trừ trường hợp BUG-03).

### BUG-01 (Thấp, ĐÃ SỬA) – Lỗi body-parser ngoài "JSON hỏng" và "quá lớn" trả 500 INTERNAL_ERROR
- **Test case:** TC-147 (liên quan TC-027, BR-13, BR-16)
- **Bước tái hiện:** `POST http://localhost:5000/api/auth/login`, body `{"email":"a@b.cd","password":"x"}`, header `Content-Type: application/json; charset=latin1`. Hoặc header `Content-Type: application/json` + `Content-Encoding: br` với body không nén.
- **Mong đợi:** lỗi của client (`400` hoặc `415`) dạng `{ error: { code, message } }` tiếng Việt; không ghi log lỗi hệ thống.
- **Thực tế:** `500 { error: { code: "INTERNAL_ERROR", message: "Lỗi hệ thống, vui lòng thử lại sau" } }` và `console.error` in lỗi (body-parser ném `type: "charset.unsupported"` / `"encoding.unsupported"`, `status: 415`). Không lộ dữ liệu, nhưng lỗi do client bị tính là lỗi server (sau này sẽ báo nhầm lên Sentry).
- **File nghi ngờ:** `api/src/middlewares/errorHandler.ts` – chỉ nhận 2 giá trị `type`; design 2.8 gợi ý dựa vào cả `status` (lỗi body-parser có `status` 4xx và `expose: true`).

### BUG-02 (Thấp, ĐÃ SỬA) – Câu thông báo 429 của giới hạn chung khác câu BA đã chốt
- **Test case:** TC-130 (BR-10, Q-QA-12)
- **Bước tái hiện:** đọc `GLOBAL_LIMIT.message`; hoặc chạy API `NODE_ENV=development`, Postman Runner **Hệ thống → Health check** 301 lần.
- **Mong đợi:** `"Bạn thử quá nhiều lần, vui lòng thử lại sau ít phút"` (requirements BR-10, Q-QA-12).
- **Thực tế:** `"Bạn gửi quá nhiều yêu cầu. Vui lòng thử lại sau ít phút"`. Định dạng JSON `TOO_MANY_REQUESTS` đã đúng.
- **File nghi ngờ:** `api/src/modules/auth/auth.rateLimit.ts` dòng `GLOBAL_LIMIT.message`.

### BUG-03 (Thấp, ĐÃ SỬA) – `/me` trả SESSION_EXPIRED nhưng không xoá cookie khi tài khoản bị xoá ngay sau `requireAuth`
- **Test case:** TC-148 (biên của TC-089, BR-18)
- **Bước tái hiện:** (khó tái hiện tay; tái hiện bằng Vitest) mock `prisma.user.findUnique` lần 1 trả `{ id: 1, role: "CUSTOMER" }`, lần 2 trả `null`; `GET /api/auth/me` với token hợp lệ của user 1.
- **Mong đợi:** `401 SESSION_EXPIRED` kèm `Set-Cookie: access_token=; Expires=Thu, 01 Jan 1970 ...` như TC-089.
- **Thực tế:** `401 SESSION_EXPIRED` nhưng **không** có `Set-Cookie`; trình duyệt giữ cookie chết, request sau mới bị xoá ở `requireAuth`. Ảnh hưởng nhỏ (chỉ xảy ra khi xoá tài khoản đúng lúc đang gọi `/me`).
- **File nghi ngờ:** `api/src/modules/auth/auth.service.ts` (`getMe` ném `sessionExpired()`) và `auth.controller.ts` (`me` không gọi `clearAuthCookie` khi gặp lỗi này).

### BUG-04 (Thấp, lệch tài liệu, ĐÃ CHỐT) – Câu lỗi số điện thoại khác requirements
- **Test case:** TC-024 (BR-04)
- **Bước tái hiện:** `POST /api/auth/register` hợp lệ với `phone: "12345"`.
- **Mong đợi theo requirements BR-04:** `"Số điện thoại không hợp lệ"`.
- **Thực tế:** `"Số điện thoại gồm 10 chữ số, bắt đầu bằng 0"` (khớp `design.md` 2.1 và `AUTH_MESSAGES.phoneInvalid`).
- **File nghi ngờ:** `api/src/modules/auth/auth.schema.ts` hoặc `docs/features/auth/requirements.md`. Cần BA / Tech Lead chốt một câu (và `web/` dùng cùng câu, BR-13); TC-024 đang Pass theo design.

## Kết quả lệnh
**Lần 2** – 2026-11-07, branch `feature/auth-ui` (Windows, Node 24, MySQL local cổng 3307):
```
web/  npm run lint      → eslint: không lỗi
web/  npm run typecheck → next typegen ✓, tsc --noEmit: không lỗi
web/  npm test          → Test Files 10 passed (10) · Tests 258 passed (258)  (158 cũ + 68 parity + 11 proxy + 21 server)
web/  npm run build     → Compiled successfully; 11 route (/login, /register, /account*, /staff*, /admin, /booking/new động; Proxy bật)
api/  npm run typecheck → prisma generate ✔, tsc --noEmit + tsconfig.test.json: không lỗi
api/  npm test          → Test Files 13 passed (13) · Tests 217 passed (217)  (gồm test MySQL)
```
Kiểm HTTP: API `npm run dev` (`:5000`, DB dev đã seed) + web dev server có sẵn `http://localhost:3000` (rewrites tới `:5000`), `curl` với cookie thật của 3 tài khoản demo.

**Lần 1** – chạy 2026-11-07 trong `api/` (Windows, Node, MySQL test đã chuẩn bị bằng `npm run test:db:prepare`).
```
npm run typecheck → prisma generate ✔, tsc --noEmit: không lỗi
npm run lint      → eslint .: không lỗi
npm run test:unit → Test Files 9 passed (9) · Tests 145 passed (145)   (120 cũ + 25 auth.flow.test.ts)
npm test          → Test Files 10 passed (10) · Tests 185 passed (185) (gồm 40 test auth.int.test.ts với MySQL)
```
Lần chạy trước khi có MySQL (cùng ngày): `npm test` → 1 file lỗi `ECONNREFUSED 127.0.0.1:3306` ở `ensureTestDatabase`, 120 passed, 40 skipped.

## Test thủ công chờ nghiệm thu
Dùng collection `docs/api/sports-facility.postman_collection.json`, environment "SFM – Local", tài khoản demo trong `docs/api/README.md` (sau `cd api && npm run db:seed`, API chạy `NODE_ENV=development`).

| Mã | Request Postman | Tài khoản |
| --- | --- | --- |
| TC-056 | **Xác thực → Đăng nhập** ×5 email không tồn tại, ×5 mật khẩu sai; so thời gian | `customer@demo.local` |
| TC-124 | **Xác thực → Đăng nhập** (Runner): 10 lần sai rồi 1 lần đúng → 429; lần đúng liên tiếp không bị chặn | `customer@demo.local` / `Demo@12345` |
| TC-125 | **Xác thực → Đăng nhập** ×10 thiếu `password`, rồi 1 lần đúng → 429 | `customer@demo.local` |
| TC-126 | **Xác thực → Đăng ký** ×6 trong 1 giờ, email khác nhau → lần 6 `429` | – |
| TC-129 | Chạy `npm run dev` với `TRUST_PROXY=-1` / `abc` → app dừng, báo lỗi biến môi trường | – |
| TC-130 | (Đã Pass tự động; tuỳ chọn) **Hệ thống → Health check** ×301 → 429 JSON | – |
| TC-150 | **Xác thực → Đăng nhập** + **Tôi là ai** cho 3 tài khoản | `admin@`, `staff@`, `customer@demo.local` / `Demo@12345` |
| TC-151 | Đổi hash trong Prisma Studio, chạy lại seed, **Đăng nhập** | `customer@demo.local` |

**Giao diện** (Chrome, `cd web && npm run dev` + API dev, tài khoản demo `Demo@12345`):

| Mã | Thao tác trên trình duyệt | Tài khoản |
| --- | --- | --- |
| TC-200 | `/register` nhập đủ 5 trường → toast "Đăng ký thành công", về `/`, header hiện họ tên | email mới |
| TC-206 | DevTools → Network "Slow 3G", bấm "Đăng ký" 2 lần nhanh / Enter 2 lần → nút khoá + spinner, Network chỉ 1 request `register` | email mới |
| TC-207..209 | `/login` lần lượt 3 tài khoản → về `/`, `/staff`, `/admin`; header hiện họ tên | `customer@`, `staff@`, `admin@demo.local` |
| TC-210 | Sai mật khẩu, rồi email không tồn tại → cùng câu "Email hoặc mật khẩu không đúng", ô mật khẩu trống, ô email giữ nguyên | `customer@demo.local` |
| TC-214 | Menu tài khoản → "Đăng xuất" → về `/login`, header có "Đăng nhập" / "Đăng ký", DevTools → Cookies không còn `access_token` | bất kỳ |
| TC-215 | Khách mở `/account/bookings` → đăng xuất → Back → bị chuyển `/login`, không thấy dữ liệu cũ | `customer@demo.local` |
| TC-229 | Đăng ký `name = <script>alert(1)</script>` → header hiện nguyên văn, không bật alert | email mới |
