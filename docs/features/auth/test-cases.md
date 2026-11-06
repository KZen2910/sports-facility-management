# Test case: Đăng ký và đăng nhập

- **Slug:** `auth`
- **Yêu cầu:** [requirements.md](requirements.md) (đã duyệt 2026-11-06) · **Thiết kế:** [design.md](design.md) (D-1, D-2, D-3 được chấp nhận)
- **Lần chạy gần nhất:** Chưa chạy (test case viết 2026-11-06, trước khi có code)

## Quy ước

**Loại test** (ghi đầu cột "Tự động?"):

| Loại | Ý nghĩa | File dự kiến |
| --- | --- | --- |
| **Unit** | Gọi thẳng hàm / schema, không cần DB | `api/src/modules/auth/auth.schema.test.ts` (S), `auth.token.test.ts` (T), `auth.service.test.ts` (SV, mock Prisma) |
| **Tích hợp API** | Vitest + Supertest gọi `app`, DB MySQL test thật | `api/src/modules/auth/auth.test.ts` (I), `api/src/middlewares/auth.test.ts` (M), `api/src/modules/auth/auth.rateLimit.test.ts` (R – app Express riêng dùng `createAuthLimiter`) |
| **Thủ công** | Kiểm bằng Postman collection `docs/api/sports-facility.postman_collection.json`, thư mục **Xác thực (tuần 1)** (request Đăng ký / Đăng nhập / Đăng xuất / Tôi là ai – developer thêm khi làm BE-7), tài khoản demo trong `docs/api/README.md` | – |
| **Hoãn – chờ web/** | Test giao diện; `web/` chưa khởi tạo (FE-0). Khi có `web/`: unit cho `lib/roles.ts`, `lib/validation/auth.ts`; phần còn lại thử tay trên trình duyệt | `web/src/lib/*.test.ts` hoặc Thủ công |

**Dữ liệu dùng chung trong test tích hợp:** mỗi test tạo user riêng với email duy nhất (ví dụ `qa-<uuid>@test.local`), mật khẩu hợp lệ `abcd1234`; user STAFF / ADMIN tạo thẳng bằng Prisma (mật khẩu băm bcrypt). Dọn dữ liệu sau mỗi test.

**Ký hiệu lỗi:** `400 BAD_REQUEST` = `{ error: { code: "BAD_REQUEST", message, details: [{ field, message }] } }`.

## Danh sách test case

### 1. Đăng ký – thành công (US-01, BR-01..BR-05, BR-08)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-001 | AC-01.1, BR-08, BR-14 | `POST /api/auth/register` `{ name: "Nguyễn Văn A", email: "qa1@test.local", password: "abcd1234", confirmPassword: "abcd1234", phone: "0912345678" }` | `201`; `data` có **đúng 5 khoá** `id` (số), `name`, `email`, `phone`, `role = "CUSTOMER"`; có header `Set-Cookie: access_token=...` | Tích hợp API – I | Chưa chạy |
| TC-002 | BR-08 | Dùng cookie nhận ở TC-001 gọi `GET /api/auth/me` | `200`, cùng `id`, `email` với TC-001 (đăng ký xong là đăng nhập luôn) | Tích hợp API – I | Chưa chạy |
| TC-003 | BR-04 | Đăng ký hợp lệ, **không** gửi `phone` | `201`, `data.phone = null` | Tích hợp API – I | Chưa chạy |
| TC-004 | BR-04, biên rỗng | Đăng ký với `phone: ""` | `201`, `data.phone = null` (chuỗi rỗng coi như không nhập, không lưu `""` vào DB) | Tích hợp API – I | Chưa chạy |
| TC-005 | BR-02 | Đăng ký với `email: "  QA.Upper@Test.LOCAL  "` | `201`, `data.email = "qa.upper@test.local"`; dòng DB lưu đúng chữ thường, không khoảng trắng | Tích hợp API – I | Chưa chạy |
| TC-006 | BR-01 | Đăng ký với `name: "   Trần B   "` | `201`, `data.name = "Trần B"` | Tích hợp API – I | Chưa chạy |
| TC-007 | BR-01, biên dài | Đăng ký với họ tên đúng 100 ký tự tiếng Việt có dấu (ví dụ 100 × `"ệ"`, dạng NFC) | `201`; DB lưu đủ 100 ký tự, không bị cắt, không lỗi 500 (cột `VARCHAR(100)` utf8mb4) | Tích hợp API – I | Chưa chạy |
| TC-008 | BR-05 | Sau TC-001, đọc `users.password_hash` của `qa1@test.local` bằng Prisma | Chuỗi dài 60, bắt đầu `$2a$10$` hoặc `$2b$10$` (bcrypt, cost 10), khác mật khẩu gốc; `bcrypt.compare("abcd1234", hash) = true` | Tích hợp API – I | Chưa chạy |
| TC-009 | BR-03 (không trim mật khẩu) | Đăng ký với `password = confirmPassword = " abcd 1234 "`; rồi đăng nhập lần 1 bằng `" abcd 1234 "`, lần 2 bằng `"abcd 1234"` | Đăng ký `201`; lần 1 `200`; lần 2 `401 INVALID_CREDENTIALS` (khoảng trắng là một phần mật khẩu) | Tích hợp API – I | Chưa chạy |

### 2. Đăng ký – dữ liệu sai (AC-01.3, BR-01..BR-04, BR-13, BR-16)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-010 | AC-01.3, BR-13 | `POST /api/auth/register` với body `{}` | `400 BAD_REQUEST`; `details` có đủ các `field` `name`, `email`, `password`, `confirmPassword`; mọi `message` bằng tiếng Việt | Tích hợp API – I | Chưa chạy |
| TC-011 | AC-01.3 | Đăng ký hợp lệ nhưng `name: "A"` | `400`, `details` có `{ field: "name", message: "Họ tên cần từ 2 đến 100 ký tự" }`; DB không có dòng mới cho email đó | Tích hợp API – I | Chưa chạy |
| TC-012 | BR-01, biên | `registerSchema` với `name`: `"  A  "` (1 ký tự sau trim), `"      "` (toàn khoảng trắng), `""` | Cả 3 không hợp lệ, lỗi ở `name` | Unit – S | Chưa chạy |
| TC-013 | BR-01, biên | `name` dài 2 (`"An"`), 100, 101 ký tự | 2 và 100 hợp lệ; 101 lỗi `"Họ tên cần từ 2 đến 100 ký tự"` | Unit – S | Chưa chạy |
| TC-014 | BR-13, sai kiểu | `name`: `123`, `null`, `["An"]`, `{}` | Không hợp lệ (không ném exception); qua API trả `400`, không `500` | Unit – S | Chưa chạy |
| TC-015 | BR-02 | `email`: `"abc"`, `"abc@"`, `"@test.local"`, `"a b@test.local"`, `"a@@test.local"`, `"a@test"` | Không hợp lệ, `"Email không hợp lệ"` | Unit – S | Chưa chạy |
| TC-016 | BR-02, biên dài | `email` dài đúng 191 ký tự; 192 ký tự; 191 ký tự có thêm 2 khoảng trắng ở hai đầu | 191 hợp lệ; 192 lỗi `email`; bản có khoảng trắng hợp lệ (đo độ dài sau trim) | Unit – S | Chưa chạy |
| TC-017 | AC-01.3, rỗng | `email` thiếu; `email: ""`; `email: "   "` | Không hợp lệ, lỗi ở `email` | Unit – S | Chưa chạy |
| TC-018 | BR-03, biên | `password = confirmPassword`: `"abcd123"` (7); `"abcd1234"` (8) | 7 ký tự lỗi `"Mật khẩu cần ít nhất 8 ký tự, gồm cả chữ và số"`; 8 hợp lệ | Unit – S | Chưa chạy |
| TC-019 | BR-03, biên | Mật khẩu 64 ký tự (`"a1"` × 32); 65 ký tự | 64 hợp lệ; 65 lỗi `"Mật khẩu tối đa 64 ký tự"` | Unit – S | Chưa chạy |
| TC-020 | BR-03 | Mật khẩu `"abcdefgh"` (chỉ chữ), `"12345678"` (chỉ số), `"!@#$%^&*"` (chỉ ký tự đặc biệt) | Cả 3 lỗi `"Mật khẩu cần ít nhất 8 ký tự, gồm cả chữ và số"` | Unit – S | Chưa chạy |
| TC-021 | BR-03 | Mật khẩu `"Demo@12345"`, `"ABCD1234"` | Hợp lệ (ký tự đặc biệt được phép nhưng không bắt buộc; chữ hoa tính là chữ) | Unit – S | Chưa chạy |
| TC-022 | AC-01.3, BR-03 | `password: "abcd1234"`, `confirmPassword: "abcd12345"` | Lỗi `{ field: "confirmPassword", message: "Mật khẩu nhập lại không khớp" }` | Unit – S + Tích hợp API – I | Chưa chạy |
| TC-023 | BR-03, biên | `confirmPassword` khác hoa thường (`"ABCD1234"` vs `"abcd1234"`); `confirmPassword` thiếu | Cả hai không hợp lệ, lỗi ở `confirmPassword` | Unit – S | Chưa chạy |
| TC-024 | BR-04 | `phone`: `"912345678"` (9 số), `"09123456789"` (11 số), `"+84912345678"`, `"0912 345 678"`, `"0912-345-678"`, `"09123a5678"`, `"1912345678"` | Không hợp lệ, `"Số điện thoại gồm 10 chữ số, bắt đầu bằng 0"` | Unit – S | Chưa chạy |
| TC-025 | BR-04 | `phone: "  0912345678  "` | Hợp lệ, giá trị sau parse `"0912345678"` | Unit – S | Chưa chạy |
| TC-026 | BR-04, sai kiểu | `phone: null`; `phone: 912345678` (số) | Không `500`. `null`: chờ BA/TL chốt (xem Q-QA-04); số: `400` lỗi `phone` | Unit – S | Chưa chạy |
| TC-027 | BR-13 | Body JSON hỏng: header `Content-Type: application/json`, body `{"name":` | `400`, message tiếng Việt, **không** `500 INTERNAL_ERROR` | Tích hợp API – I | Chưa chạy |
| TC-028 | BR-13, CSRF | Gửi form `application/x-www-form-urlencoded` với đủ trường hợp lệ | `400 BAD_REQUEST`, không tạo tài khoản (API chỉ nhận JSON) | Tích hợp API – I | Chưa chạy |
| TC-029 | Biên quá dài | Body JSON > 100 KB (ví dụ `name` 200.000 ký tự) | `413` hoặc `400`, JSON `{ error }`, không `500`, không treo | Tích hợp API – I | Chưa chạy |

### 3. Đăng ký – email đã dùng và gọi song song (AC-01.2, AC-01.6, BR-02, BR-17)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-030 | AC-01.2, BR-17 | Đăng ký `a.dup@test.local` 2 lần tuần tự | Lần 2: `409 EMAIL_TAKEN`, message `"Email này đã được sử dụng"`; DB chỉ 1 dòng; lần 2 không có `Set-Cookie` | Tích hợp API – I | Chưa chạy |
| TC-031 | AC-01.2, BR-02 | Đã có `a.case@test.local`; đăng ký `"A.Case@Test.LOCAL "` | `409 EMAIL_TAKEN` | Tích hợp API – I | Chưa chạy |
| TC-032 | BR-02 (mọi vai trò) | Tạo user STAFF `staff.dup@test.local` bằng Prisma; khách đăng ký cùng email | `409 EMAIL_TAKEN`; vai trò của user STAFF không đổi | Tích hợp API – I | Chưa chạy |
| TC-033 | AC-01.6 (**bắt buộc**) | `Promise.all` 2 request đăng ký cùng `par@test.local`, cùng dữ liệu | Đúng 1 response `201` và 1 response `409 EMAIL_TAKEN`; không có `500`; DB có đúng 1 dòng `par@test.local` | Tích hợp API – I | Chưa chạy |
| TC-034 | AC-01.6, BR-02 | `Promise.all` 2 request: `par2@test.local` và `"  PAR2@Test.Local"` | 1 × `201`, 1 × `409`; DB 1 dòng | Tích hợp API – I | Chưa chạy |
| TC-035 | AC-01.6, biên | `Promise.all` 5 request cùng email | 1 × `201`, 4 × `409`; không `500` | Tích hợp API – I | Chưa chạy |
| TC-036 | BR-16 | Kiểm tra body của response `409` ở TC-030 | Không chứa `P2002`, `Unique constraint`, `users_email_key`, `prisma`, stack trace | Tích hợp API – I | Chưa chạy |

### 4. Đăng ký – cố chọn vai trò / mass assignment (AC-01.4, BR-06)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-040 | AC-01.4 (**bắt buộc**) | Đăng ký hợp lệ kèm `role: "ADMIN"` | `201`, `data.role = "CUSTOMER"`; DB `role = CUSTOMER`; `GET /api/auth/me` bằng cookie mới trả `role = "CUSTOMER"` | Tích hợp API – I | Chưa chạy |
| TC-041 | AC-01.4 | Đăng ký hợp lệ kèm `role: "STAFF"` | `201`, `role = "CUSTOMER"` | Tích hợp API – I | Chưa chạy |
| TC-042 | BR-06, mass assignment | Đăng ký kèm `id: 999999`, `passwordHash: "$2b$10$abc"`, `createdAt: "2000-01-01"` | `201`; `data.id ≠ 999999`; hash trong DB là bcrypt của mật khẩu thật (đăng nhập bằng mật khẩu thật → `200`); `createdAt` là thời điểm hiện tại | Tích hợp API – I | Chưa chạy |
| TC-043 | BR-06 | `registerSchema.parse({ ...hợp lệ, role: "ADMIN" })` | Kết quả không có khoá `role` | Unit – S | Chưa chạy |

### 5. Đăng nhập (US-02, BR-02, BR-09)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-050 | AC-02.1 | Tạo khách `cus@test.local`/`abcd1234`; `POST /api/auth/login` đúng | `200`, `data` = PublicUser (5 khoá), `role = "CUSTOMER"`, có `Set-Cookie: access_token` | Tích hợp API – I | Chưa chạy |
| TC-051 | AC-02.2 | Đăng nhập user STAFF | `200`, `data.role = "STAFF"` (frontend dựa vào đây để chuyển `/staff`) | Tích hợp API – I | Chưa chạy |
| TC-052 | AC-02.3 | Đăng nhập user ADMIN | `200`, `data.role = "ADMIN"` | Tích hợp API – I | Chưa chạy |
| TC-053 | AC-02.4, BR-09 | Email đúng, mật khẩu sai | `401 INVALID_CREDENTIALS`, `"Email hoặc mật khẩu không đúng"`; không có `Set-Cookie` | Tích hợp API – I | Chưa chạy |
| TC-054 | AC-02.4, BR-09 | Email không tồn tại, mật khẩu bất kỳ | Status và **toàn bộ body giống hệt** TC-053 (so sánh `toEqual`) | Tích hợp API – I | Chưa chạy |
| TC-055 | BR-09 (dò email qua thời gian) | Service `login` với email không tồn tại, spy `bcrypt.compare` | `bcrypt.compare` vẫn được gọi đúng 1 lần (với `DUMMY_HASH`) rồi mới ném 401 | Unit – SV | Chưa chạy |
| TC-056 | BR-09, thủ công | Postman: gọi **Xác thực → Đăng nhập** 5 lần với email không tồn tại và 5 lần với `customer@demo.local` + mật khẩu sai | Thời gian trả lời hai nhóm cùng cỡ (chênh < ~30 ms trung bình) | Thủ công | Thủ công – chờ nghiệm thu |
| TC-057 | AC-02.5 | Tài khoản `a.login@test.local`; đăng nhập `"A.LOGIN@TEST.LOCAL"` | `200` | Tích hợp API – I | Chưa chạy |
| TC-058 | BR-02 | Đăng nhập `"  a.login@test.local  "` | `200` | Tích hợp API – I | Chưa chạy |
| TC-059 | BR-03 | Mật khẩu đúng nhưng khác hoa thường (`"ABCD1234"` cho `abcd1234`) | `401 INVALID_CREDENTIALS` | Tích hợp API – I | Chưa chạy |
| TC-060 | AC-02.6 | `loginSchema` / API: thiếu `email`; thiếu `password`; `password: ""`; `email: "abc"` | `400 BAD_REQUEST`, lỗi đúng `field` (`"Email không hợp lệ"` / `"Vui lòng nhập mật khẩu"`), **không** phải `401` | Unit – S + Tích hợp API – I | Chưa chạy |
| TC-061 | Biên dài | Đăng nhập với mật khẩu 65 ký tự; email 192 ký tự | `400`, không `500` | Unit – S | Chưa chạy |
| TC-062 | Thiết kế 2.2 (không áp BR-03 khi đăng nhập) | Đăng nhập email không tồn tại, mật khẩu `"abc"` (3 ký tự, không có số) | `401 INVALID_CREDENTIALS` (không phải `400`, không lộ quy tắc mật khẩu) | Tích hợp API – I | Chưa chạy |
| TC-063 | Bảo mật, injection | `email: { "$ne": null }`; `email: "' OR '1'='1"`; email hợp lệ + `password: "' OR '1'='1"` | Lần lượt `400`, `400`, `401`; không bao giờ `200` hay `500` | Tích hợp API – I | Chưa chạy |

### 6. Đăng xuất (US-03)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-070 | AC-03.1 | Đăng nhập, rồi `POST /api/auth/logout` kèm cookie | `204`, body rỗng; `Set-Cookie` xoá `access_token` (giá trị rỗng, `Expires` năm 1970 hoặc `Max-Age=0`), cùng `Path=/`, `HttpOnly`, `SameSite=Lax` | Tích hợp API – I | Chưa chạy |
| TC-071 | AC-03.1 | Dùng `request.agent` (giữ cookie): đăng nhập → đăng xuất → `GET /api/auth/me` | `/me` trả `401 UNAUTHORIZED` | Tích hợp API – I | Chưa chạy |
| TC-072 | AC-03.3 | `POST /api/auth/logout` không có cookie | `204`, không lỗi | Tích hợp API – I | Chưa chạy |
| TC-073 | AC-03.3 | `POST /api/auth/logout` với cookie hết hạn; với cookie giả (`"abc"`) | Cả hai `204`, không `401` | Tích hợp API – I | Chưa chạy |
| TC-074 | ADR-0002 (hành vi đã biết) | Lưu chuỗi token trước khi đăng xuất; đăng xuất; gửi lại token đó trong header `Cookie` tới `/me` | Hiện tại dự kiến `200` (JWT không lưu phía server, còn hạn tới 7 ngày). Ghi nhận để BA xác nhận rủi ro, xem Q-QA-07 | Tích hợp API – I | Chưa chạy |

### 7. "Tôi là ai" và `requireAuth` (US-04, BR-14, BR-18, D-1)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-080 | AC-04.2, BR-14 | Đăng nhập rồi `GET /api/auth/me` | `200`, `data` có **đúng** các khoá `id`, `name`, `email`, `phone`, `role` | Tích hợp API – I | Chưa chạy |
| TC-081 | AC-05.4 | `GET /api/auth/me` không có cookie | `401 UNAUTHORIZED`, `"Bạn cần đăng nhập"` | Tích hợp API – M | Chưa chạy |
| TC-082 | AC-04.3 | Cookie chứa JWT ký đúng `JWT_SECRET` nhưng `exp` đã qua 1 giây | `401 SESSION_EXPIRED`, `"Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại"`; response có `Set-Cookie` xoá `access_token` | Tích hợp API – M | Chưa chạy |
| TC-083 | AC-04.3 (giả mạo) | JWT ký bằng secret khác | `401 SESSION_EXPIRED` + xoá cookie | Tích hợp API – M | Chưa chạy |
| TC-084 | AC-04.3 (sửa đổi) | Lấy token thật, sửa phần payload thành `role: "ADMIN"` (base64), giữ chữ ký cũ | `401 SESSION_EXPIRED` | Tích hợp API – M | Chưa chạy |
| TC-085 | AC-04.3, thiết kế 2.5 | Token `alg: "none"` (không chữ ký); token `HS512` ký đúng secret | Cả hai `401 SESSION_EXPIRED` (chỉ nhận HS256) | Tích hợp API – M | Chưa chạy |
| TC-086 | Thiết kế 2.6, biên | Token ký đúng nhưng `sub` = `"abc"`, `"1.5"`, `"-1"`, `"0"`, hoặc thiếu `sub` | `401 SESSION_EXPIRED`, không `500` | Tích hợp API – M | Chưa chạy |
| TC-087 | Biên | Cookie `access_token=abc`; cookie `access_token=` (rỗng) | `401` (không `500`, không `200`) | Tích hợp API – M | Chưa chạy |
| TC-088 | Thiết kế 2.6 | Gửi token hợp lệ qua header `Authorization: Bearer <token>`, không có cookie | `401 UNAUTHORIZED` (chỉ nhận cookie) | Tích hợp API – M | Chưa chạy |
| TC-089 | AC-04.4, BR-18 (**bắt buộc**) | Đăng nhập user khách; xoá user bằng Prisma; gọi `GET /api/auth/me` bằng cookie cũ | `401 SESSION_EXPIRED`; `Set-Cookie` xoá `access_token` | Tích hợp API – I | Chưa chạy |
| TC-090 | BR-18 | Như TC-089 nhưng gọi `POST /api/bookings` với body hợp lệ | `401 SESSION_EXPIRED`, **không** `500` lỗi khoá ngoại; không có booking mới | Tích hợp API – I | Chưa chạy |
| TC-091 | D-1 | Khách đăng nhập; đổi `role` của user thành `STAFF` bằng Prisma; gọi `GET /api/auth/me` và `POST /api/bookings` bằng cookie cũ | `/me` trả `role = "STAFF"`; `POST /api/bookings` → `403 FORBIDDEN` ngay (vai trò lấy từ DB, không từ token) | Tích hợp API – I | Chưa chạy |
| TC-092 | D-1 | Ký token hợp lệ (đúng secret test) với `role: "ADMIN"` cho user có `role = CUSTOMER` trong DB; gọi route giả `requireAuth + requireRole(ADMIN)` | `403 FORBIDDEN` (server không tin `role` trong token) | Tích hợp API – M | Chưa chạy |
| TC-093 | AC-04.2 | Đổi `name` của user trong DB rồi gọi `/me` | Trả `name` mới (đọc từ DB, không từ token) | Tích hợp API – I | Chưa chạy |

### 8. Phân quyền phía máy chủ (US-05, BR-15)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-100 | AC-05.4 | `POST /api/bookings` body hợp lệ, không cookie | `401 UNAUTHORIZED`, `"Bạn cần đăng nhập"`; số booking trong DB không đổi | Tích hợp API – I | Chưa chạy |
| TC-101 | AC-05.3, BR-15 (**bắt buộc**) | STAFF đăng nhập, gọi `POST /api/bookings` với body hợp lệ | `403 FORBIDDEN`, `"Bạn không có quyền thực hiện thao tác này"`; số booking không đổi | Tích hợp API – I | Chưa chạy |
| TC-102 | AC-05.5, BR-15 | ADMIN gọi `POST /api/bookings` body hợp lệ | `403 FORBIDDEN` (chỉ khách được đặt sân) | Tích hợp API – I | Chưa chạy |
| TC-103 | BR-15 | Khách gọi `POST /api/bookings` với body `{}` | `400 BAD_REQUEST` (qua được `requireAuth` + `requireRole`, dừng ở `validate`) | Tích hợp API – I | Chưa chạy |
| TC-104 | Thứ tự middleware | STAFF gọi `POST /api/bookings` với body `{}` | `403` (kiểm tra quyền trước validate, không lộ schema) | Tích hợp API – I | Chưa chạy |
| TC-105 | AC-05.3 (route chỉ Quản lý) | Router giả `requireAuth, requireRole(ADMIN)`: gọi bằng CUSTOMER, STAFF, ADMIN | `403`, `403`, `200`. Khi có route bảng giá thật (tuần 2) bổ sung test STAFF sửa bảng giá → `403`, dữ liệu không đổi (xem Q-QA-06) | Tích hợp API – M | Chưa chạy |
| TC-106 | AC-05.5 (khu nhân viên) | Router giả `requireAuth, requireRole(STAFF, ADMIN)`: gọi bằng CUSTOMER, STAFF, ADMIN | `403`, `200`, `200` | Tích hợp API – M | Chưa chạy |
| TC-107 | AC-05.5 (công khai) | `GET /api/health` không cookie; và kèm cookie hết hạn | Cả hai `200` (route công khai không bị ảnh hưởng bởi phiên hỏng) | Tích hợp API – I | Chưa chạy |

### 9. Cookie và token (BR-07)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-110 | BR-07 (**bắt buộc**) | Đọc `Set-Cookie` của đăng ký (TC-001) và đăng nhập (TC-050) | Có `access_token=<jwt>`, `HttpOnly`, `SameSite=Lax`, `Path=/`, `Max-Age=604800`, `Expires` ≈ bây giờ + 7 ngày (± 60 s); **không** có `Secure` khi `NODE_ENV=test` | Tích hợp API – I | Chưa chạy |
| TC-111 | Thiết kế 2.5 | `accessCookieOptions` khi `NODE_ENV=production` (`vi.stubEnv` + `vi.resetModules`) | `secure: true`, `httpOnly: true`, `sameSite: "lax"`, `maxAge: 604800000` | Unit – T | Chưa chạy |
| TC-112 | BR-07 | `signAccessToken({ id: 12, role: "STAFF" })` rồi decode | Header `alg = "HS256"`; `sub = "12"`; `role = "STAFF"`; `exp - iat = 604800`; verify được bằng `JWT_SECRET` | Unit – T | Chưa chạy |
| TC-113 | BR-07, biên thời gian | Token tạo lúc T; gọi `/me` với đồng hồ giả T + 7 ngày − 1 s, rồi T + 7 ngày + 1 s | Lần 1 `200`; lần 2 `401 SESSION_EXPIRED` | Tích hợp API – M | Chưa chạy |
| TC-114 | BR-07 (không tự gia hạn) | Gọi `/me` thành công | Response **không** có `Set-Cookie` (không gia hạn phiên) | Tích hợp API – I | Chưa chạy |
| TC-115 | BR-05, quy tắc bảo mật | `vi.spyOn(console, "log" / "info" / "warn" / "error")` suốt file `auth.test.ts` | Không lần log nào chứa mật khẩu test (`abcd1234`...), chuỗi token, hay `password_hash` | Tích hợp API – I | Chưa chạy |

### 10. Giới hạn số lần (BR-10, AC-02.7, D-3)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-120 | AC-02.7 (**bắt buộc**) | App Express riêng: `createAuthLimiter({ windowMs: 15 phút, limit: 2, message: <câu đăng nhập> })` trước một handler trả `200`; gọi 3 lần | Lần 1, 2 → `200`; lần 3 → `429`, body `{ error: { code: "TOO_MANY_REQUESTS", message: "Bạn đã thử đăng nhập quá nhiều lần. Vui lòng thử lại sau 15 phút" } }` | Tích hợp API – R | Chưa chạy |
| TC-121 | BR-10 (đăng ký) | Như TC-120 với câu đăng ký | Lần 3 → `429`, `"Bạn đã thử đăng ký quá nhiều lần. Vui lòng thử lại sau 1 giờ"` | Tích hợp API – R | Chưa chạy |
| TC-122 | BR-10 (hết khung) | Limiter `limit: 1`, `windowMs` nhỏ (hoặc đồng hồ giả); gọi 2 lần, chờ qua khung, gọi lần 3 | Lần 2 `429`; lần 3 `200` | Tích hợp API – R | Chưa chạy |
| TC-123 | Thiết kế 2.7 | Đọc cấu hình `loginLimiter` / `registerLimiter` (nếu export) với `NODE_ENV` = `development` và `test` | development: đăng nhập 10 / 900000 ms, đăng ký 5 / 3600000 ms; test: 1000 | Unit – R (nếu không đọc được cấu hình thì dùng TC-124, TC-126) | Chưa chạy |
| TC-124 | AC-02.7, thủ công | API chạy `NODE_ENV=development`; Postman **Xác thực → Đăng nhập** với `customer@demo.local` / `Demo@12345` (đúng) 11 lần liên tiếp (Collection Runner) | Lần 1–10 `200`; lần 11 `429` đúng câu thông báo, kể cả mật khẩu đúng | Thủ công | Thủ công – chờ nghiệm thu |
| TC-125 | Thiết kế 2.7 (limiter trước validate) | Postman: 10 lần **Đăng nhập** với body thiếu `password`, rồi 1 lần đúng `customer@demo.local` | 10 lần đầu `400`; lần 11 `429` | Thủ công | Thủ công – chờ nghiệm thu |
| TC-126 | BR-10 (đăng ký), thủ công | Postman **Xác thực → Đăng ký** 6 lần trong 1 giờ (email khác nhau) | Lần 1–5 `201`/`409`/`400` tuỳ dữ liệu; lần 6 `429` câu đăng ký | Thủ công | Thủ công – chờ nghiệm thu |
| TC-127 | BR-10 (bộ đếm riêng) | App riêng gắn 2 limiter `limit: 1` cho `/login` và `/register`; gọi `/login` 2 lần rồi `/register` 1 lần | `/login` lần 2 `429`; `/register` vẫn `200` | Tích hợp API – R | Chưa chạy |
| TC-128 | D-3 (`TRUST_PROXY=0`) | App riêng `app.set("trust proxy", 0)` + limiter `limit: 1`; gửi 2 request với `X-Forwarded-For` khác nhau | Lần 2 vẫn `429` (không lách giới hạn bằng header giả) | Tích hợp API – R | Chưa chạy |
| TC-129 | D-3 | Đọc env khi thiếu `TRUST_PROXY`; khi `TRUST_PROXY=-1` hoặc `abc` | Thiếu → `0`; giá trị sai → app dừng với thông báo lỗi biến môi trường | Thủ công (chạy `npm run dev` với giá trị sai) | Thủ công – chờ nghiệm thu |
| TC-130 | D-3 (limiter chung JSON) | Postman Runner gọi **Hệ thống → Health check** 301 lần với `NODE_ENV=development` | Lần 301 `429` dạng JSON `{ error: { code: "TOO_MANY_REQUESTS", message: <tiếng Việt> } }`, không phải chuỗi mặc định của thư viện | Thủ công | Thủ công – chờ nghiệm thu |
| TC-131 | BR-10 (nới khi test) | Trong `auth.test.ts` gọi đăng nhập 20 lần liên tiếp | Không lần nào `429` | Tích hợp API – I | Chưa chạy |

### 11. Bảo mật chung (BR-05, BR-14, BR-16)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-140 | BR-05, BR-14 (**bắt buộc**) | Hàm kiểm tra đệ quy toàn bộ JSON của mọi response trong suite: đăng ký `201`/`400`/`409`, đăng nhập `200`/`401`/`400`, `/me` `200`/`401` | Không có khoá `passwordHash`, `password_hash`, `password`, `confirmPassword`; chuỗi JSON không chứa `$2a$` / `$2b$` | Tích hợp API – I | Chưa chạy |
| TC-141 | BR-05 | Đăng ký với mật khẩu sai quy tắc `"abcdefgh"` | `details` không lặp lại giá trị mật khẩu đã gửi | Tích hợp API – I | Chưa chạy |
| TC-142 | BR-16 | Giả lỗi DB: `vi.spyOn(prisma.user, "create").mockRejectedValue(new Error("connect ECONNREFUSED"))`, gọi đăng ký | `500 INTERNAL_ERROR`, `"Lỗi hệ thống, vui lòng thử lại sau"`; body không chứa `ECONNREFUSED`, stack, SQL | Tích hợp API – I | Chưa chạy |
| TC-143 | Thiết kế 5 (CORS) | `POST /api/auth/login` với `Origin: https://evil.example`; với `Origin: http://localhost:3000` | Evil: không có `Access-Control-Allow-Origin`; localhost: có `Access-Control-Allow-Origin: http://localhost:3000` và `Access-Control-Allow-Credentials: true` | Tích hợp API – I | Chưa chạy |
| TC-144 | Bảo mật header | Gọi bất kỳ route `/api/auth/*` | Không có `X-Powered-By`; có header Helmet (ví dụ `X-Content-Type-Options: nosniff`) | Tích hợp API – I | Chưa chạy |
| TC-145 | XSS lưu trữ | Đăng ký với `name: "<script>alert(1)</script>"` | `201`; `Content-Type: application/json`; `name` trả về đúng nguyên văn (API không render HTML; frontend phải escape – kiểm ở TC-229) | Tích hợp API – I | Chưa chạy |
| TC-146 | Sai method | `GET /api/auth/login`, `GET /api/auth/logout` | `404 NOT_FOUND` dạng JSON, không làm gì phiên | Tích hợp API – I | Chưa chạy |

### 12. Dữ liệu mẫu (BR-06, thiết kế 2.8)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-150 | BR-06 | `cd api && npm run db:seed`; Postman **Xác thực → Đăng nhập** lần lượt `admin@demo.local`, `staff@demo.local`, `customer@demo.local` với `Demo@12345`; sau mỗi lần gọi **Tôi là ai** | Cả 3 `200`, `role` lần lượt `ADMIN`, `STAFF`, `CUSTOMER` | Thủ công | Thủ công – chờ nghiệm thu |
| TC-151 | Thiết kế 2.8 | Đổi `password_hash` của `customer@demo.local` trong Prisma Studio; chạy lại seed; đăng nhập `Demo@12345` | `200` (seed đặt lại mật khẩu demo); chạy seed nhiều lần không tạo trùng user | Thủ công | Thủ công – chờ nghiệm thu |
| TC-152 | BR-06, BE-9 | Đọc `README.md` và `api/.env.example` | README có bảng 3 tài khoản thử, mật khẩu, lệnh `npm run db:seed`, ghi chú chỉ dùng demo; `.env.example` có `TRUST_PROXY=0` | Thủ công (review) | Thủ công – chờ nghiệm thu |

### 13. Giao diện (Hoãn – chờ web/)

Tất cả test case dưới đây phụ thuộc FE-0 (khởi tạo `web/`). Thử tay với 3 tài khoản demo trên Chrome; các hàm thuần (`roles.ts`, schema form) viết unit test nếu `web/` có Vitest.

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-200 | AC-01.1 | Chưa đăng nhập, mở `/register`, nhập đúng 5 trường, bấm "Đăng ký" | Toast "Đăng ký thành công"; chuyển `/`; thanh điều hướng hiện họ tên | Hoãn – chờ web/ (Thủ công) | Chưa chạy |
| TC-201 | AC-01.1, BR-12 | Chưa đăng nhập mở `/booking/new` → bị chuyển `/login?next=...` → bấm link "Đăng ký" → đăng ký | Sau đăng ký quay về `/booking/new` (xem Q-QA-11) | Hoãn – chờ web/ (Thủ công) | Chưa chạy |
| TC-202 | AC-01.2 | Đăng ký bằng `customer@demo.local` và `CUSTOMER@demo.local ` | "Email này đã được sử dụng" ngay dưới ô email; không chuyển trang | Hoãn – chờ web/ (Thủ công) | Chưa chạy |
| TC-203 | AC-01.3 | Để trống từng trường bắt buộc; email sai; mật khẩu `abcdefgh`; nhập lại không khớp; SĐT `12345` | Lỗi tiếng Việt dưới đúng ô; tab Network **không** có request `register` | Hoãn – chờ web/ (Thủ công) | Chưa chạy |
| TC-204 | BR-13 | So sánh quy tắc và câu thông báo `web/src/lib/validation/auth.ts` với `api/src/modules/auth/auth.schema.ts` (chạy cùng bộ dữ liệu TC-012..TC-026 qua cả hai schema) | Cùng kết quả hợp lệ / không hợp lệ, cùng câu thông báo | Hoãn – chờ web/ (Unit `web/src/lib/validation/auth.test.ts`) | Chưa chạy |
| TC-205 | AC-01.5, BR-11 | Đăng nhập lần lượt 3 vai trò rồi mở `/register` | Khách → `/`; Nhân viên → `/staff`; Quản lý → `/admin`; không thấy form | Hoãn – chờ web/ (Thủ công) | Chưa chạy |
| TC-206 | AC-01.6 | Bấm "Đăng ký" 2 lần thật nhanh (hoặc throttle mạng "Slow 3G") | Nút bị khoá + spinner sau lần 1; Network chỉ 1 request; DB 1 tài khoản | Hoãn – chờ web/ (Thủ công) | Chưa chạy |
| TC-207 | AC-02.1 | Đăng nhập `customer@demo.local` ở `/login` | Chuyển `/`; thanh điều hướng hiện họ tên | Hoãn – chờ web/ (Thủ công) | Chưa chạy |
| TC-208 | AC-02.2 | Đăng nhập `staff@demo.local` | Chuyển `/staff` | Hoãn – chờ web/ (Thủ công) | Chưa chạy |
| TC-209 | AC-02.3 | Đăng nhập `admin@demo.local` | Chuyển `/admin` | Hoãn – chờ web/ (Thủ công) | Chưa chạy |
| TC-210 | AC-02.4 | Đăng nhập sai mật khẩu; rồi email không tồn tại | Cùng câu "Email hoặc mật khẩu không đúng"; ô mật khẩu bị xoá trắng; ô email giữ nguyên | Hoãn – chờ web/ (Thủ công) | Chưa chạy |
| TC-211 | AC-02.6 | Bỏ trống email / mật khẩu; email `abc` | Lỗi dưới ô tương ứng; Network không có request `login` | Hoãn – chờ web/ (Thủ công) | Chưa chạy |
| TC-212 | AC-02.7 | Đăng nhập 11 lần trong 15 phút (`NODE_ENV=development`) | Lần 11 hiện banner "Bạn đã thử đăng nhập quá nhiều lần. Vui lòng thử lại sau 15 phút" | Hoãn – chờ web/ (Thủ công) | Chưa chạy |
| TC-213 | AC-02.8 | Đã đăng nhập (3 vai trò) mở `/login` | Chuyển về trang mặc định theo vai trò | Hoãn – chờ web/ (Thủ công) | Chưa chạy |
| TC-214 | AC-03.1 | Bấm "Đăng xuất" | Chuyển `/login`; thanh điều hướng hiện "Đăng nhập", "Đăng ký"; DevTools → Cookies không còn `access_token` | Hoãn – chờ web/ (Thủ công) | Chưa chạy |
| TC-215 | AC-03.2 | Đăng nhập khách → mở `/account/bookings` → đăng xuất → bấm Back | Không thấy dữ liệu cũ, bị chuyển `/login`; response trang có `Cache-Control: no-store` | Hoãn – chờ web/ (Thủ công) | Chưa chạy |
| TC-216 | AC-03.3 | Xoá cookie bằng DevTools (hoặc tắt API) rồi bấm "Đăng xuất" | Vẫn chuyển `/login`, không báo lỗi | Hoãn – chờ web/ (Thủ công) | Chưa chạy |
| TC-217 | AC-04.1 | Đăng nhập (3 vai trò); F5; mở tab mới cùng trình duyệt | Vẫn đăng nhập; họ tên + menu đúng vai trò (Khách: Đơn của tôi, Hồ sơ; Nhân viên: Lịch sân hôm nay, Việc của tôi; Quản lý: Tổng quan + khu nhân viên) | Hoãn – chờ web/ (Thủ công) | Chưa chạy |
| TC-218 | AC-04.3 | Sửa giá trị cookie `access_token` trong DevTools (giả mạo) rồi mở `/account` | Chuyển `/login?expired=1`, banner "Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại" (trường hợp quá 7 ngày: xem Q-QA-10) | Hoãn – chờ web/ (Thủ công) | Chưa chạy |
| TC-219 | AC-04.4 | Đăng nhập khách; xoá user trong Prisma Studio; tải lại trang `/account` | Chuyển `/login` | Hoãn – chờ web/ (Thủ công) | Chưa chạy |
| TC-220 | AC-05.1, BR-12 | Chưa đăng nhập mở lần lượt `/account`, `/account/bookings`, `/booking/new?courtId=1`, `/staff`, `/staff/tasks`, `/admin`, `/admin/pricing` | Mỗi trang chuyển `/login?next=<đường dẫn + query>`; đăng nhập đúng vai trò xong quay lại đúng trang đó | Hoãn – chờ web/ (Thủ công) | Chưa chạy |
| TC-221 | AC-05.2 | Đăng nhập khách mở `/staff`, `/admin` | Trang "Bạn không có quyền truy cập trang này" + nút về `/`; Network không có request lấy dữ liệu khu vực đó | Hoãn – chờ web/ (Thủ công) | Chưa chạy |
| TC-222 | AC-05.5, BR-15 | Ma trận: 3 vai trò + chưa đăng nhập × `/`, `/venues`, `/account`, `/account/bookings`, `/booking/new`, `/staff`, `/admin` | Khớp bảng BR-15: Khách vào `/account*`, `/booking/new`, không vào `/staff`, `/admin`; Nhân viên vào `/account`, `/staff`, bị chặn `/booking/new`, `/account/bookings`, `/admin`; Quản lý vào `/account`, `/staff`, `/admin`, bị chặn `/booking/new`, `/account/bookings`; trang công khai ai cũng vào | Hoãn – chờ web/ (Unit `canAccess` trong `web/src/lib/roles.test.ts` + Thủ công) | Chưa chạy |
| TC-223 | BR-12 (open redirect) | `safeNext(next, role)` với `/booking/new` (khách), `//evil.com`, `/\evil.com`, `https://evil.com`, `javascript:alert(1)`, `evil.com`, `""`, `/admin` (khách), `/%2F%2Fevil.com` | Chỉ `/booking/new` cho khách được giữ; mọi trường hợp còn lại trả trang mặc định BR-11 | Hoãn – chờ web/ (Unit `web/src/lib/roles.test.ts`) | Chưa chạy |
| TC-224 | BR-11, BR-12 | Đăng nhập nhân viên từ `/login?next=/admin` | Chuyển `/staff` (next không đúng quyền thì bỏ) | Hoãn – chờ web/ (Thủ công) | Chưa chạy |
| TC-225 | BR-11 | `defaultPathFor` cho 3 vai trò | `CUSTOMER → /`, `STAFF → /staff`, `ADMIN → /admin` | Hoãn – chờ web/ (Unit `web/src/lib/roles.test.ts`) | Chưa chạy |
| TC-226 | BR-07 (httpOnly) | Sau đăng nhập, mở Console chạy `document.cookie` | Không chứa `access_token` | Hoãn – chờ web/ (Thủ công) | Chưa chạy |
| TC-227 | D-2 | Tab Network khi đăng nhập | Request đi tới `/api/auth/login` cùng domain web (qua rewrites), không gọi thẳng `localhost:5000` | Hoãn – chờ web/ (Thủ công) | Chưa chạy |
| TC-228 | Thiết kế 4.2 | Xem `<head>` của `/login`, `/register`; tắt API rồi bấm Đăng nhập | Có title đúng và `robots: noindex`; khi API lỗi / 500 hiện banner lỗi tiếng Việt, nút mở khoá lại | Hoãn – chờ web/ (Thủ công) | Chưa chạy |
| TC-229 | XSS | Đăng nhập tài khoản ở TC-145 (`name` chứa `<script>`) | Thanh điều hướng hiển thị nguyên văn chuỗi, không chạy script | Hoãn – chờ web/ (Thủ công) | Chưa chạy |

## Tổng hợp

| Nhóm | Unit | Tích hợp API | Thủ công | Hoãn – chờ web/ | Cộng |
| --- | --- | --- | --- | --- | --- |
| Thành công (TC-001..009, 050..052, 057, 058, 070..072, 080, 093, 103, 107, 110..112, 114, 150..152) | 2 | 23 | 3 | – | 28 |
| Lỗi / dữ liệu sai (TC-010..028, 030..032, 053..055, 059..062) | 16 | 13 | – | – | 29 |
| Biên / đồng thời / giới hạn (TC-029, 033..035, 073, 074, 113, 120..131, 146) | 1 | 14 | 5 | – | 20 |
| Bảo mật / phân quyền (TC-036, 040..043, 056, 063, 081..092, 100..102, 104..106, 115, 140..145) | 1 | 30 | 1 | – | 32 |
| Giao diện (TC-200..229) | – | – | – | 30 | 30 |
| **Cộng** | **20** | **80** | **9** | **30** | **139** |

Ghi chú đếm: test case ghi "Unit + Tích hợp API" (TC-022, TC-060) tính vào Tích hợp API; TC-123 tính Unit. Trong nhóm Giao diện có 4 test case dự kiến tự động bằng unit test ở `web/` (TC-204, TC-222, TC-223, TC-225), còn lại thử tay.

## Câu hỏi cho BA
Tiêu chí mơ hồ, mâu thuẫn hoặc không kiểm tra được (viết ở chế độ "viết test case").

- [ ] **Q-QA-01 (mâu thuẫn, quan trọng)** BR-18, R-01 và mục 6 "Ngoài phạm vi" ghi "đổi vai trò thì phiên cũ vẫn mang vai trò cũ tới khi hết hạn", nhưng D-1 (đã duyệt) cho `requireAuth` lấy vai trò từ DB nên đổi vai trò có hiệu lực ngay. Test TC-091, TC-092 đang theo D-1. Đề nghị BA sửa BR-18, R-01 và dòng cuối mục 6 cho khớp, tránh người nghiệm thu hiểu ngược.
- [ ] **Q-QA-02** BR-03 "ít nhất 1 chữ cái": chỉ chữ Latin A–Z hay cả chữ tiếng Việt có dấu? Thiết kế dùng `/[A-Za-z]/` nên `"đđđđđđđ1"` hay `"ééééééé1"` bị từ chối. Ngoài ra mật khẩu nhiều ký tự có dấu có thể vượt 72 byte và bị bcrypt cắt (đã ghi rủi ro trong design): có cần nói rõ cho người dùng không?
- [ ] **Q-QA-03** BR-04 số điện thoại: có chấp nhận khi người dùng gõ có dấu cách / gạch (`0912 345 678`, `0912-345-678`) hoặc `+84912345678` không (tự chuẩn hoá) hay báo lỗi như thiết kế hiện tại (TC-024)? BR-04 ghi "số di động" nhưng quy tắc `0` + 9 số cũng nhận số bàn `02...`: có cần chặn không?
- [ ] **Q-QA-04** Gửi `phone: null` (một số thư viện form gửi `null` khi ô trống) thì coi như không nhập hay báo lỗi? (TC-026; câu hỏi cũng cho Tech Lead.)
- [ ] **Q-QA-05** AC-01.3 yêu cầu báo lỗi khi "để trống trường bắt buộc" nhưng không ghi câu thông báo. Thiết kế dùng lại câu độ dài (họ tên trống → "Họ tên cần từ 2 đến 100 ký tự", email trống → "Email không hợp lệ"), trong khi đăng nhập dùng "Vui lòng nhập mật khẩu". Chấp nhận như vậy hay cần câu riêng kiểu "Vui lòng nhập họ tên" cho thống nhất?
- [ ] **Q-QA-06** AC-05.3 lấy ví dụ "Nhân viên sửa bảng giá", nhưng hiện chưa có route nào chỉ dành cho Quản lý (bảng giá làm ở tuần 2). Trong chức năng này QA kiểm bằng router giả `requireRole(ADMIN)` (TC-105) và `POST /api/bookings` (TC-101, TC-102). Đồng ý nghiệm thu AC-05.3 theo cách này và bổ sung test thật khi có route bảng giá?
- [ ] **Q-QA-07** Mục tiêu US-03 là "người khác dùng chung máy không truy cập được tài khoản". Đăng xuất chỉ xoá cookie trên trình duyệt; nếu token đã bị sao chép trước đó thì vẫn dùng được tới khi hết 7 ngày (JWT không lưu phía server, TC-074). Đề nghị BA ghi nhận đây là rủi ro đã chấp nhận ở mục 8.
- [ ] **Q-QA-08** BR-10 giới hạn 10 lần đăng nhập / 15 phút **theo IP, tính cả lần đúng**. Nhân viên và khách dùng chung wifi tại cụm sân (cùng IP công cộng) sẽ chia nhau 10 lượt; ví dụ 4 nhân viên đầu ca + vài khách đăng nhập lại là có thể bị chặn 15 phút. Chấp nhận, hay chỉ đếm lần sai (`skipSuccessfulRequests`)?
- [ ] **Q-QA-09** AC-01.5 chỉ nói về giao diện. Nếu đã đăng nhập mà vẫn gọi thẳng `POST /api/auth/register` (hoặc `login` tài khoản khác) thì API tạo tài khoản mới và ghi đè cookie phiên hiện tại. Có cần API từ chối không, hay chấp nhận?
- [ ] **Q-QA-10 (không kiểm tra được như đang viết)** AC-04.3 "phiên đã quá 7 ngày → chuyển `/login` với thông báo hết hạn". Vì cookie có `Max-Age` 7 ngày trùng hạn JWT, sau 7 ngày trình duyệt tự xoá cookie, request tới không còn cookie nên hệ thống không phân biệt được "hết hạn" với "chưa đăng nhập" và sẽ **không** hiện thông báo hết hạn. Thông báo chỉ hiện khi cookie bị sửa / giả mạo hoặc tài khoản bị xoá. BA chấp nhận như vậy, hay muốn cách khác (ví dụ cookie sống lâu hơn JWT)?
- [ ] **Q-QA-11** AC-01.1 ghi đăng ký xong chuyển về "trang khách đang định vào trước đó (BR-12)", nhưng BR-12 chỉ mô tả việc nhớ trang khi bị chuyển tới `/login`. Link "Đăng ký" trên `/login?next=...` có mang theo `next` sang `/register` không? (TC-201.)
- [ ] **Q-QA-12** Thông báo 429 của đăng ký ("Bạn đã thử đăng ký quá nhiều lần. Vui lòng thử lại sau 1 giờ") và câu 429 của giới hạn chung 300 / 15 phút chỉ có trong design, chưa có trong requirements. BA xác nhận câu chữ để nghiệm thu.

**Ghi chú cho Tech Lead / developer (không phải câu hỏi nghiệp vụ):**
- `errorHandler` hiện chỉ nhận `AppError`; lỗi của `express.json` (JSON hỏng – `SyntaxError` status 400, body quá 100 KB – status 413) sẽ thành `500 INTERNAL_ERROR`. TC-027, TC-029 mong đợi 400 / 413, khả năng cao sẽ Fail nếu không xử lý.
- Repo chưa có cấu hình chạy test tích hợp với DB (`vitest.config`, `.env.test`, DB MySQL riêng cho test, reset dữ liệu trước suite). Nhóm Tích hợp API (80 test case) cần phần này trước khi QA chạy test.
- Chưa có khung test cho `web/` (stack không ghi Vitest cho web). Nếu không thêm, TC-204, TC-222, TC-223, TC-225 chuyển sang Thủ công.

## Bug
Chưa có (chưa chạy test).

## Kết quả lệnh
```
Chưa chạy.
npm run lint      → ...
npm run typecheck → ...
npm test          → x passed, y failed
```
