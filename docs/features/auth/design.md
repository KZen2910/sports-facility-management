# Thiết kế: Đăng ký và đăng nhập

- **Slug:** `auth`
- **Trạng thái:** Đã duyệt (2026-11-06)
- **Yêu cầu:** [requirements.md](requirements.md) (đã duyệt 2026-11-06)
- **Google Doc:** https://docs.google.com/document/d/13s1inostyA1qzuQIZNS0IBy-T0D4csrN3IIer0aGcXA/edit
- **Giao diện:** [ui-design.md](ui-design.md) (sau bước UI/UX)

## 1. Tóm tắt giải pháp
Thêm module `api/src/modules/auth/` với 4 endpoint: đăng ký, đăng nhập, đăng xuất, "tôi là ai". Phiên là JWT HS256 hạn 7 ngày trong cookie httpOnly `access_token` (đúng như `middlewares/auth.ts` đang đọc); `requireAuth` được sửa để tra lại dòng `users` mỗi request, nhờ đó tài khoản bị xoá mất phiên ngay (BR-18) – xem [ADR-0002](../../adr/0002-phien-dang-nhap-jwt-cookie-httponly.md). Không đổi database: bảng `users` và seed 3 tài khoản thử đã có. Frontend (Next.js) gọi API qua `rewrites` cùng domain, chặn trang bằng `middleware.ts` (có cookie hay chưa) và layout server (đúng vai trò hay không).

## 2. API

Tiền tố chung `/api/auth`, gắn vào chỗ chờ sẵn trong `api/src/app.ts` (`app.use("/api/auth", authRouter)`).

| Method | Đường dẫn | Quyền | Middleware (theo thứ tự) | Mô tả | User story |
| --- | --- | --- | --- | --- | --- |
| POST | `/api/auth/register` | Công khai | `registerLimiter`, `validate(registerSchema)` | Tạo tài khoản `CUSTOMER`, đặt cookie phiên | US-01 |
| POST | `/api/auth/login` | Công khai | `loginLimiter`, `validate(loginSchema)` | Kiểm tra email + mật khẩu, đặt cookie phiên | US-02 |
| POST | `/api/auth/logout` | Công khai (không cần phiên còn hạn) | – | Xoá cookie phiên, luôn thành công | US-03 |
| GET | `/api/auth/me` | Đã đăng nhập (mọi vai trò) | `requireAuth` | Trả thông tin người đang đăng nhập | US-04 |

Phân quyền theo vai trò cho các route khác (US-05) dùng lại `requireAuth` + `requireRole(...)` đã có; chức năng này chỉ sửa `requireAuth` (mục 2.6).

**Đối tượng người dùng công khai (`PublicUser`)** – dùng chung cho mọi response, chọn bằng hằng `publicUserSelect = { id, name, email, phone, role }` trong service, không bao giờ select `passwordHash` (BR-05, BR-14):

```json
{ "id": 12, "name": "Nguyễn Văn A", "email": "a@gmail.com", "phone": "0912345678", "role": "CUSTOMER" }
```

**Định dạng lỗi** giữ như `errorHandler` hiện có: `{ error: { code, message, details? } }`. Lỗi 400 của `validate` có `details: [{ field, message }]`, `message` bằng tiếng Việt để frontend hiện dưới từng ô (BR-13, BR-16).

### 2.1 `POST /api/auth/register`
- **Body (Zod, `registerSchema`):**

| Trường | Kiểu | Ràng buộc | Thông báo lỗi |
| --- | --- | --- | --- |
| `name` | string | `trim()`, 2–100 ký tự (BR-01) | Trống: "Vui lòng nhập họ tên"; sai độ dài: "Họ tên cần từ 2 đến 100 ký tự" |
| `email` | string | `trim()`, `toLowerCase()`, định dạng email, tối đa 191 (BR-02) | Trống: "Vui lòng nhập email"; sai: "Email không hợp lệ" |
| `password` | string | 8–64 ký tự, có ít nhất 1 chữ cái `/[A-Za-z]/` (chỉ chữ Latin, đã chốt Q-QA-02) và 1 chữ số `/\d/` (BR-03); không trim | Trống: "Vui lòng nhập mật khẩu"; sai: "Mật khẩu cần ít nhất 8 ký tự, gồm cả chữ và số" / "Mật khẩu tối đa 64 ký tự" |
| `confirmPassword` | string | bằng `password` (`refine`, `path: ["confirmPassword"]`) | Trống: "Vui lòng nhập lại mật khẩu"; khác: "Mật khẩu nhập lại không khớp" |
| `phone` | string, tuỳ chọn | `z.preprocess` (Q-QA-03/04): `null`, `undefined`, chuỗi rỗng (sau trim) → `undefined` (coi như không nhập); chuỗi → bỏ dấu cách và dấu gạch `-`, đầu `+84` đổi thành `0`; kiểu khác (ví dụ số) giữ nguyên để Zod báo lỗi kiểu. Sau đó `z.string().regex(/^0\d{9}$/).optional()` (BR-04). Lưu dạng đã chuẩn hoá, ví dụ `+84 912-345-678` → `0912345678` | "Số điện thoại gồm 10 chữ số, bắt đầu bằng 0" |

  Quy ước thông báo khi bỏ trống (Q-QA-05): mọi trường bắt buộc dùng "Vui lòng nhập <tên trường>" (chuỗi rỗng sau trim tính là trống); thiếu hẳn trường trong body cũng trả cùng câu.

  Trường lạ (`role`, `id`, ...) bị Zod bỏ (`z.object` mặc định strip) → vai trò luôn là `CUSTOMER` (AC-01.4). Service còn gán cứng `role: Role.CUSTOMER`, không đọc từ input.
- **Xử lý (service `register`):** băm mật khẩu `bcrypt.hash(password, 10)` → `prisma.user.create({ data: { name, email, phone, passwordHash, role: CUSTOMER }, select: publicUserSelect })`. Không kiểm tra trước bằng `findUnique` rồi mới tạo (dễ bị đua); dựa vào unique index `users.email` và bắt lỗi Prisma `P2002` → 409 `EMAIL_TAKEN` (AC-01.6, 2 request song song chỉ tạo 1 tài khoản).
- **201:** `Set-Cookie: access_token=...` + `{ data: PublicUser }` (BR-08 đăng nhập luôn).
- **Lỗi:**

| HTTP | `error.code` | Khi nào | Thông báo hiển thị |
| --- | --- | --- | --- |
| 400 | `BAD_REQUEST` | Dữ liệu sai (kèm `details` theo trường) | Theo bảng trên |
| 409 | `EMAIL_TAKEN` | Email đã có tài khoản (BR-17) | "Email này đã được sử dụng" (frontend gắn vào ô email) |
| 429 | `TOO_MANY_REQUESTS` | Quá 5 yêu cầu / giờ / IP (BR-10) | "Bạn đã thử đăng ký quá nhiều lần. Vui lòng thử lại sau 1 giờ" |
| 500 | `INTERNAL_ERROR` | Lỗi không lường trước | "Lỗi hệ thống, vui lòng thử lại sau" |

### 2.2 `POST /api/auth/login`
- **Body (Zod, `loginSchema`):** `email` (trim, toLowerCase, định dạng email, tối đa 191 – trống: "Vui lòng nhập email", sai: "Email không hợp lệ"), `password` (string, 1–64 ký tự – trống: "Vui lòng nhập mật khẩu"). Không áp BR-03 khi đăng nhập (chỉ kiểm tra có nhập).
- **Xử lý (service `login`):** `findUnique({ where: { email } })` lấy cả `passwordHash`. Không thấy user thì vẫn chạy `bcrypt.compare` với một chuỗi băm giả (`DUMMY_HASH`, sinh lúc khởi động theo `BCRYPT_ROUNDS`, mục 2.11) để thời gian trả lời như nhau, tránh dò email qua thời gian (BR-09). Sai → 401 `INVALID_CREDENTIALS`. Đúng → ký token, trả user đã bỏ `passwordHash`.
- **200:** `Set-Cookie: access_token=...` + `{ data: PublicUser }`. Frontend tự chọn trang chuyển tới theo `role` và `next` (BR-11, BR-12).
- **Lỗi:**

| HTTP | `error.code` | Khi nào | Thông báo hiển thị |
| --- | --- | --- | --- |
| 400 | `BAD_REQUEST` | Thiếu email / mật khẩu, email sai định dạng | Theo trường |
| 401 | `INVALID_CREDENTIALS` | Email không tồn tại hoặc sai mật khẩu | "Email hoặc mật khẩu không đúng" |
| 429 | `TOO_MANY_REQUESTS` | Đã có 10 lần đăng nhập **thất bại** / 15 phút / IP (Q-QA-08: `skipSuccessfulRequests`, lần thành công không bị đếm); khi đã chạm giới hạn thì từ chối cả lần nhập đúng (AC-02.7) | "Bạn đã thử đăng nhập quá nhiều lần. Vui lòng thử lại sau 15 phút" |

### 2.3 `POST /api/auth/logout`
- Không body, không `requireAuth` (AC-03.3: phiên hết hạn vẫn đăng xuất được).
- `res.clearCookie("access_token", cookieOptions không có maxAge)` → **204** không nội dung.
- Không lỗi nghiệp vụ.

### 2.4 `GET /api/auth/me`
- `requireAuth` → service `getMe(req.user.id)` `findUnique({ select: publicUserSelect })`.
- **200:** `{ data: PublicUser }` (AC-04.2).
- **Lỗi:**

| HTTP | `error.code` | Khi nào | Thông báo hiển thị |
| --- | --- | --- | --- |
| 401 | `UNAUTHORIZED` | Không có cookie | "Bạn cần đăng nhập" |
| 401 | `SESSION_EXPIRED` | Token hết hạn, sai chữ ký, payload sai, hoặc tài khoản đã bị xoá (BR-18). Server xoá luôn cookie | "Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại" |

Ghi chú (Q-QA-10): cookie có `maxAge` 7 ngày trùng hạn JWT, nên sau 7 ngày trình duyệt tự xoá cookie và request tới là "không có cookie" (`UNAUTHORIZED`), không phải `SESSION_EXPIRED`. Đã chốt: frontend **không** hiện thông báo riêng cho phiên hết hạn, mọi 401 đều chỉ chuyển về `/login`. API vẫn giữ mã `SESSION_EXPIRED` cho token hỏng / bị sửa và tài khoản bị xoá (để test và log phân biệt được).

### 2.5 Cookie phiên và token
| Thuộc tính | Giá trị | Lý do |
| --- | --- | --- |
| Tên | `access_token` (hằng `ACCESS_TOKEN_COOKIE`) | Khớp `requireAuth` |
| `httpOnly` | `true` | JS không đọc được (BR-07) |
| `sameSite` | `"lax"` | Frontend gọi qua `rewrites` cùng domain (ADR-0002); chặn gửi cookie trong POST từ site khác (giảm CSRF) |
| `secure` | `env.NODE_ENV === "production"` | Dev chạy http://localhost |
| `path` | `"/"` | |
| `maxAge` | `SESSION_DAYS` (7) ngày, tính bằng ms | Khớp `expiresIn` 7 ngày của JWT, không tự gia hạn (BR-07) |

- JWT: `jwt.sign({ role }, env.JWT_SECRET, { subject: String(id), expiresIn: "7d", algorithm: "HS256" })`. Verify: `jwt.verify(token, secret, { algorithms: ["HS256"] })`.
- **`api/src/lib/authCookie.ts`** (dùng chung cho module auth và `requireAuth` / `errorHandler`, nên đặt ở `lib`): `ACCESS_TOKEN_COOKIE`, `SESSION_DAYS`, `accessCookieOptions`, `setAuthCookie(res, token)`, `clearAuthCookie(res)`. `clearAuthCookie` dùng cùng `path` / `sameSite` / `secure` (không có `maxAge`) để trình duyệt xoá đúng cookie.
- **`api/src/modules/auth/auth.token.ts`**: chỉ có `signAccessToken(user)`.
- Không log token (quy tắc bảo mật).

### 2.6 Sửa `requireAuth` (`api/src/middlewares/auth.ts`) – BR-18
Hiện tại `requireAuth` chỉ verify JWT, không biết tài khoản đã bị xoá. Thay đổi:
1. Thành hàm `async` (Express 5 tự chuyển lỗi async sang `errorHandler`).
2. Không có cookie → 401 `UNAUTHORIZED` "Bạn cần đăng nhập" (giữ nguyên, AC-05.4).
3. Verify với `algorithms: ["HS256"]`; lỗi / hết hạn / `sub` không phải số nguyên → `clearAuthCookie(res)` + 401 `SESSION_EXPIRED`.
4. `prisma.user.findUnique({ where: { id }, select: { id: true, role: true } })`; không thấy → `clearAuthCookie(res)` + 401 `SESSION_EXPIRED`.
5. `req.user = { id: user.id, role: user.role }` – **vai trò lấy từ DB**, không từ token. Hệ quả: đổi vai trò có hiệu lực ngay ở request tiếp theo, tốt hơn mức R-01 đã chấp nhận (xem mục 8, câu hỏi D-1).
- Thêm vào `lib/errors.ts`: `sessionExpired = () => new AppError(401, "SESSION_EXPIRED", "Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại")`.
- `requireRole` giữ nguyên (403 `FORBIDDEN` "Bạn không có quyền thực hiện thao tác này", AC-05.3).
- Giữ `role` trong payload JWT (tương thích, và để `middleware.ts` của web có thể đọc nếu cần), nhưng server không tin giá trị này.

### 2.7 Rate limit (BR-10)
Hai file:
- **`api/src/middlewares/rateLimit.ts`** (dùng chung): `createRateLimiter({ windowMs, limit, message, skipSuccessfulRequests? })` bọc `express-rate-limit` với `handler` trả 429 đúng định dạng lỗi chung `{ error: { code: "TOO_MANY_REQUESTS", message } }`; `GLOBAL_LIMIT` (300 / 15 phút / IP, nới khi `NODE_ENV=test`, câu "Bạn thử quá nhiều lần, vui lòng thử lại sau ít phút") và `globalLimiter` gắn vào `/api` trong `app.ts`.
- **`api/src/modules/auth/auth.rateLimit.ts`**: chỉ có `LOGIN_LIMIT` / `loginLimiter` và `REGISTER_LIMIT` / `registerLimiter`, đều tạo bằng `createRateLimiter`.

| Limiter | `windowMs` | `limit` mặc định | `limit` khi `NODE_ENV=test` | Thông báo |
| --- | --- | --- | --- | --- |
| `globalLimiter` | 15 phút | 300 | 100 000 | "Bạn thử quá nhiều lần, vui lòng thử lại sau ít phút" |
| `loginLimiter` | 15 phút | 10 (chỉ đếm lần sai: `skipSuccessfulRequests: true`, Q-QA-08) | 1000 | "Bạn đã thử đăng nhập quá nhiều lần. Vui lòng thử lại sau 15 phút" |
| `registerLimiter` | 60 phút | 5 | 1000 | "Bạn đã thử đăng ký quá nhiều lần. Vui lòng thử lại sau 1 giờ" |

- Test 429 dựng limiter bằng `createRateLimiter` với `limit` nhỏ trên một app Express riêng (không phụ thuộc giá trị nới khi test).
- Limiter đặt **trước** `validate` để cả request sai dữ liệu cũng bị đếm.
- **`trust proxy`:** `app.set("trust proxy", env.TRUST_PROXY)` trong `app.ts`. Không đặt thì trên Railway mọi người dùng chung IP của proxy. Ràng buộc biến ở mục 2.11; giá trị khi deploy kiểm ở mục 2.12.

### 2.8 `errorHandler`: lỗi đọc body, phiên hết hạn, log lỗi Prisma
`express.json({ limit: "100kb" })` ném lỗi `http-errors` khi body hỏng, quá lớn hoặc sai mã hoá; trước đây `errorHandler` trả 500. `api/src/middlewares/errorHandler.ts` nhận diện lỗi body (có `type` và `status` 4xx) trước nhánh 500:

| Trường hợp | `err.type` | HTTP | `error.code` | Thông báo |
| --- | --- | --- | --- | --- |
| JSON sai cú pháp | `entity.parse.failed` | 400 | `BAD_REQUEST` | "Dữ liệu gửi lên không đúng định dạng JSON" |
| Body vượt 100 KB | `entity.too.large` | 413 | `PAYLOAD_TOO_LARGE` | "Dữ liệu gửi lên quá lớn" |
| Charset / encoding không hỗ trợ | `charset.unsupported`, `encoding.unsupported` | 415 | `UNSUPPORTED_MEDIA_TYPE` | "Định dạng dữ liệu gửi lên không được hỗ trợ" |
| Lỗi body 4xx khác | (khác) | 400 | `BAD_REQUEST` | "Dữ liệu gửi lên không hợp lệ" |

Ngoài ra:
- **`SESSION_EXPIRED` từ bất kỳ đâu**: khi `AppError` có code `SESSION_EXPIRED`, `errorHandler` gọi `clearAuthCookie(res)` trước khi trả 401, nên mọi chỗ ném `sessionExpired()` (không riêng `requireAuth`) đều xoá cookie hỏng.
- **Log lỗi Prisma**: chỉ log tóm tắt `name`, `code`, `meta` đơn giản và 5 dòng đầu stack, không log cả object (có thể chứa dữ liệu truy vấn). `PrismaClient` (`src/lib/prisma.ts`) chỉ bật `log: ["warn"]`; lỗi đi qua `errorHandler`.
- Không log nội dung body (có thể chứa mật khẩu). Áp dụng cho mọi route, không riêng `/api/auth`.

### 2.9 Seed 3 tài khoản thử (BR-06)
`api/prisma/seed.ts` đã tạo `admin@demo.local` (ADMIN), `staff@demo.local` (STAFF), `customer@demo.local` (CUSTOMER), mật khẩu chung `Demo@12345` (thoả BR-03), và in ra khi seed. Việc cần làm:
- Nhánh `update` của `upsert` thêm `passwordHash`, để chạy lại seed luôn đưa mật khẩu demo về đúng giá trị trong README.
- README: bảng tài khoản thử cho 3 vai trò và lệnh `npm run db:seed`. Ghi rõ chỉ dùng cho demo.

### 2.10 Hạ tầng test và Postman
- `api/vitest.config.ts`: môi trường `node`, nạp `.env.test` trước khi import app (ví dụ `setupFiles` gọi `dotenv.config({ path: ".env.test", override: true })`), chạy tuần tự các file test dùng DB (`fileParallelism: false`) để tránh dẫm dữ liệu.
- `api/.env.test` (không chứa bí mật thật; nếu chứa thì thêm vào `.gitignore` và có `api/.env.test.example`): `NODE_ENV=test`, `DATABASE_URL` trỏ tới **database MySQL riêng cho test** (ví dụ `sports_facility_test`, cùng container `mysql`), `JWT_SECRET` chuỗi test ≥ 32 ký tự.
- Chuẩn bị DB test: `npx prisma migrate deploy` với `DATABASE_URL` của test (script ví dụ `test:db:prepare`); mỗi file test tự dọn dữ liệu nó tạo (xoá user theo email có tiền tố `test-`). Tạo database test bằng script init của MySQL trong `docker-compose.yml` hoặc hướng dẫn trong README.
- Collection Postman của dự án: thêm thư mục "Auth" với 4 request `Register`, `Login`, `Me`, `Logout` dùng biến `{{baseUrl}}`; Postman tự giữ cookie `access_token` giữa các request.

### 2.11 Biến môi trường và hằng bảo mật
Kiểm tra trong `api/src/config/envSchema.ts` (`parseEnv`), lỗi thì dừng app và chỉ in tên biến + lý do, không in giá trị.

| Biến | Ràng buộc |
| --- | --- |
| `NODE_ENV` | **Bắt buộc khai báo** (`development` / `test` / `production`), không còn mặc định – tránh quên đặt production và chạy với cookie không `secure` |
| `JWT_SECRET` | ≥ 32 ký tự. Khi `production`: không được là chuỗi đã biết (ví dụ giá trị mẫu trong `.env.example`), không được chứa `thay_bang`, `test_only`, `ci_only` |
| `TRUST_PROXY` | Số lớp proxy (số nguyên ≥ 0). Khi `production`: **bắt buộc khai báo** |
| `INTERNAL_API_KEY` | Mới (CAO-1). Khoá bí mật dùng chung giữa api và web, ≥ 32 ký tự, **đặt giống nhau ở `api/.env` và `web/.env.local`**. Dev/test: tuỳ chọn (để trống = không tin `x-client-ip`). Khi `production`: **bắt buộc**, không được là chuỗi mẫu (cùng quy tắc với `JWT_SECRET`). Sinh: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| `ALLOW_DEMO_SEED` | Mới. `api/prisma/seed.ts` **từ chối chạy khi `NODE_ENV=production`** trừ khi `ALLOW_DEMO_SEED=true` (seed tạo tài khoản demo có mật khẩu công khai) |

- **Rate limit theo IP người dùng khi đi qua server Next (CAO-1):** server Next gọi API thay trình duyệt (rewrites `/api/*`, `GET /api/auth/me` khi render trang riêng tư) nên `req.ip` là IP của server Next; nếu đếm theo `req.ip`, mọi người dùng chung một bộ đếm (một người sai mật khẩu 10 lần khoá đăng nhập của tất cả). Next gửi kèm `x-internal-key: <INTERNAL_API_KEY>` và `x-client-ip: <IP người dùng>`. `clientKey(req)` trong `api/src/middlewares/rateLimit.ts` (là `keyGenerator` của `createRateLimiter`, áp cho `globalLimiter`, `loginLimiter`, `registerLimiter`): **chỉ tin `x-client-ip` khi API có `INTERNAL_API_KEY`, khoá khớp** (so sánh hằng thời gian `timingSafeEqual` trên SHA-256 của hai chuỗi nên không lộ độ dài) **và `x-client-ip` là IP hợp lệ** (`net.isIP`); ngược lại đếm theo `req.ip`. Cả hai nhánh qua `ipKeyGenerator` (IPv6 gom subnet /56). Không log giá trị hai header.
- `DUMMY_HASH` (mục 2.2) không còn là chuỗi cố định: sinh một lần lúc khởi động bằng `bcrypt.hashSync(..., BCRYPT_ROUNDS)` trong `auth.service.ts`, nên luôn cùng cost với hash thật (thời gian so sánh như nhau).
- `.env.example` và `.env.test` cập nhật theo bảng trên.

### 2.12 Checklist deploy (tuần 6)
Chưa làm trong chức năng này; ghi lại để không sót khi deploy Vercel + Railway.

> **Bước 14 (2026-11-26):** mọi mục dưới đây đã được đưa vào hướng dẫn từng bước **`docs/deploy.md`** (mục ghi sau dấu →). Mục `[x]` đã xong bằng cấu hình / quyết định trong repo; mục `[ ]` còn lại là việc kiểm trên bản demo sau khi deploy (deploy.md mục 10) hoặc rủi ro đã ghi (deploy.md mục 12).

- [ ] **Chặn gọi thẳng API** ở domain `*.up.railway.app`: chỉ nhận request đi qua Next `rewrites` (ví dụ proxy thêm header bí mật và API từ chối request thiếu header), để rate limit theo IP và cookie `SameSite=Lax` không bị vòng qua. → **Chưa làm, chấp nhận cho bản demo**: deploy.md mục 12 (lý do, cách giảm thiểu, cách làm ở bản sau).
- [ ] **`INTERNAL_API_KEY` giống nhau ở api (Railway) và web (Vercel)**, mới sinh, không dùng lại giá trị dev. API chỉ tin `x-client-ip` khi khoá đúng; sai khoá thì mọi người dùng lại bị gộp chung IP server Next (kiểm bằng cách sai mật khẩu 10 lần từ một máy rồi đăng nhập từ máy khác). → deploy.md mục 3 (sinh khoá), 4.3, 9 (đặt biến), 10 (kiểm).
- [ ] **IP người dùng mà Next gửi trong `x-client-ip` phải tin được**: Vercel tự ghi đè `X-Forwarded-For`; nếu tự host Next thì **bắt buộc có reverse proxy (Nginx, Caddy...) ghi đè `X-Forwarded-For`** bằng IP kết nối thật, không nối thêm giá trị client gửi. → Dùng Vercel (không tự host): deploy.md mục 1.
- [ ] **Kiểm tra gửi `X-Forwarded-For` giả lên bản demo** (ví dụ `curl -H "X-Forwarded-For: 1.2.3.4"` lặp nhiều lần với IP khác nhau): không được lách giới hạn đăng nhập; cũng thử gửi thẳng `x-client-ip` giả tới API không kèm khoá – phải bị bỏ qua. → deploy.md mục 10 (lệnh `curl` mẫu).
- [x] **Giới hạn đăng nhập sai theo email** (ngoài giới hạn theo IP), chống dò mật khẩu một tài khoản từ nhiều IP. *Đã làm ở people (review L-1, 2026-11-24):* 5 lần sai / 15 phút / email (`loginEmailLimiter`, `api/src/modules/auth/auth.rateLimit.ts`), lưu trong bộ nhớ – khởi động lại API là reset.
- [ ] **Xác nhận `TRUST_PROXY`** đúng số lớp proxy (Railway, cộng Vercel khi đi qua `rewrites`) bằng cách kiểm `req.ip` trên bản demo (log tạm IP, không log token / cookie). → Chốt `TRUST_PROXY=1` (một lớp proxy Railway; qua Vercel thì IP người dùng đi bằng `x-client-ip` có khoá) – giải thích ở deploy.md mục 1; kiểm bằng hành vi giới hạn đăng nhập ở mục 10 thay cho log tạm.
- [ ] `api/.env` trên server có `NODE_ENV=production` và `JWT_SECRET` **mới sinh** (`node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`), không dùng lại giá trị dev. → Trên Railway là biến của service (không có file `.env`): deploy.md mục 3, 4.3.
- [x] **Quyết định có bật `ALLOW_DEMO_SEED`** cho bản demo công khai hay không (README cần tài khoản thử cho 3 vai trò). Nếu bật, cân nhắc reset DB định kỳ vì ai cũng đăng nhập được tài khoản Quản lý demo. → **Bật**, chỉ ở service Cron seed (không đặt ở service API): deploy.md mục 5, 6.
- [ ] **Bản demo công khai đặt `DEMO_READONLY_EMAILS`** (api, Railway) = các email tài khoản thử trong README (`admin@demo.local,staff@demo.local,staff2@demo.local,customer@demo.local,khach2@demo.local`). Từ people H-1 (2026-11-24): khi biến khác rỗng, **mọi tài khoản seed vai trò STAFF / ADMIN** (`api/src/lib/seedAccounts.ts`) tự được coi là tài khoản demo dù quên ghi vào biến (`isDemoAccount`, `api/src/lib/demoViewer.ts`) – vẫn ghi đủ để dễ đọc; khách seed thì phải ghi vào biến mới bị chặn đổi mật khẩu. Kiểm thêm: đăng nhập `staff2@demo.local`, đổi mật khẩu → 403, lịch `/staff` thấy SĐT khách thật đã che, check-in đơn khách thật → 403. Còn lại: tài khoản đó nhận 403 `DEMO_ACCOUNT_READONLY` khi đổi mật khẩu / hồ sơ, người xem không khoá được tài khoản thử của người khác (my-account design 2.10, review M1). Kiểm trên bản demo: đăng nhập `customer@demo.local`, đổi mật khẩu → 403. Môi trường không phải demo thì để trống. → deploy.md mục 4.3, 7 (danh sách), 10 (kiểm).
- [x] **Chạy lại seed tài khoản demo theo lịch trên bản demo công khai** (ví dụ mỗi giờ, cron của Railway gọi `npm run db:seed`; recurring-booking review TB-1): ai cũng đăng nhập được `customer@demo.local`, nên có thể đặt kín sân bằng đơn lẻ / chuỗi định kỳ (3 chuỗi × 12 tuần, kể cả khi đã có giới hạn 1 chuỗi / cụm và 5 chuỗi / 24 giờ – ADR-0010) hoặc huỷ hết dữ liệu mẫu. Seed xoá và tạo lại đơn, chuỗi của tài khoản demo nên đưa bản demo về trạng thái chuẩn. Kiểm: đặt vài chuỗi bằng `customer@demo.local`, chờ lượt cron, "Đơn của tôi" về lại dữ liệu seed. → Service `seed-cron` trên Railway (Cron schedule `0 * * * *`, đặt trong Settings – Railway đã bỏ `railway.json`), seed biên dịch sang `dist/seed` để không cần `tsx` / prisma CLI: deploy.md mục 2, 5; còn kiểm ở mục 10.
- [ ] **Chạy `npm run db:seed` NGAY sau khi deploy branch `feature/admin-dashboard`** (admin-dashboard review bảo mật M-1, L-1): bản trước seed `khach3/4/5@demo.local` bằng mật khẩu chung `Demo@12345`; seed mới ghi đè bằng mật khẩu ngẫu nhiên và tăng `token_version`. **Trước khi seed, kiểm DB production** (`SELECT id, email, created_at FROM users WHERE email IN ('khach3@demo.local','khach4@demo.local','khach5@demo.local')`): nếu đã có dòng mà không do seed tạo (người lạ đăng ký trước, `created_at` khác lần seed / có đơn, chuỗi lạ) thì ghi lại và xem đơn của tài khoản đó trước khi seed xoá – seed sẽ chiếm lại tài khoản (mật khẩu, phiên cũ hết hiệu lực). Kiểm sau seed: đăng nhập `khach3@demo.local` / `Demo@12345` → `401 INVALID_CREDENTIALS`. → deploy.md mục 6 (lần đầu trên DB mới không cần kiểm trước; deploy lại trên DB có người dùng thì làm đủ), mục 10.
- [ ] **Ghi ngày deploy đầu tiên có `token_version`**; 7 ngày sau đó gỡ đường "thiếu `tv` = 0" trong `requireAuth` (ADR-0008, review L4). → deploy.md mục 12, 13 (nhật ký deploy).
- [ ] **`SITE_URL` của web khớp đúng origin công khai** (`https://<tên miền>`): `proxy.ts` dựng Location chuyển hướng về `/login` từ biến này (TB-3, BUG-booking-01); sai thì khách bị chuyển sang tên miền khác. → deploy.md mục 9.
- [ ] **`API_URL` của web trên Vercel là `https://...`** (bản production có `INTERNAL_API_KEY`): `next build` / `next start` tự dừng nếu là `http://` tới máy khác `localhost` (TH-B, xem dưới). → deploy.md mục 9.
- [x] **Email (bước 12 – `docs/features/email/design.md` 3.3, TL-6):** chọn nhà cung cấp SMTP và tên miền gửi. Chưa có → **để trống `SMTP_HOST`** (email tắt, API vẫn chạy, log 1 dòng "Email đang tắt (thiếu SMTP_HOST)"). Có `SMTP_HOST` thì API bắt buộc `SMTP_PORT`, `SMTP_FROM` (tên miền thật, không phải `sfm.local`), `WEB_URL=https://<origin web>` – thiếu / sai thì API không khởi động. `SMTP_USER` + `SMTP_PASS` đặt cả hai, làm secret của Railway. Nhà cung cấp phải hỗ trợ TLS ≥ 1.2: cổng 465 → `SMTP_SECURE=true`; cổng 587 → `SMTP_SECURE=false` (production bắt buộc STARTTLS, máy chủ không hỗ trợ thì không gửi). `EMAIL_DAILY_LIMIT` (mặc định 200 thư / 24 giờ cho cả hệ thống) đặt không vượt hạn mức gói của nhà cung cấp. Tài khoản `@demo.local` không nhận email trên production (TL-7). Kiểm trên demo: đăng ký bằng email thật, đặt sân → nhận thư; log chỉ có `to=x***@…`, không mật khẩu SMTP. → **Đã chốt không bật email trên demo** (để trống `SMTP_HOST`): deploy.md bảng quyết định, mục 4.3.

#### Đã sửa sau review bảo mật PR #25 và nghiệm thu PR #26 (branch `fix/auth-hardening`)
- [x] **TB-A – `/API/...` viết hoa lách `proxy.ts`**: rewrites mặc định khớp không phân biệt hoa thường còn matcher của `proxy.ts` thì có, nên `POST /API/auth/login` tới API mà không bị xoá / đặt lại header nội bộ. `web/next.config.ts` bật `experimental.caseSensitiveRoutes: true` (Next 16.4.5 vẫn có; chỉ ảnh hưởng `rewrites` / `redirects` / `headers`, dự án chỉ có một rewrite `/api/:path*`; trang trong `app/` vốn phân biệt hoa thường). Đã thử bằng `next start`: trước khi sửa `/API/auth/login` và `/Api/auth/login` trả JSON 400 của API; sau khi sửa trả 404, `/api/auth/login` vẫn 400 như cũ.
- [x] **TH-B – khoá nội bộ đi qua `http://`**: `resolveApiUrl` (`web/src/lib/env-config.ts`, dùng ở `next.config.ts` và `lib/auth.ts`) kiểm `API_URL`: `NODE_ENV=production` **và** có `INTERNAL_API_KEY` thì bắt buộc `https://`, trừ `localhost` / `127.0.0.1` (CI build / start cùng máy). Sai thì build và `next start` dừng với thông báo chỉ nêu tên biến. CI build `API_URL=http://localhost:5000` không có khoá vẫn pass.
- [x] **TH-C – `import "server-only"`** trong `web/src/lib/auth.ts` và `web/src/lib/internal-api.ts`: Client Component lỡ import thì build báo lỗi (đã thử). Vitest trỏ `server-only` về file rỗng (`web/src/test/server-only-stub.ts`).
- [x] **Form có ô mật khẩu gửi `method="post"`** (login, register): khi JS chưa chạy, trình duyệt không gắn mật khẩu lên URL. POST về `/login?next=...` khi tắt JS trả 200 và render lại form (Next bỏ qua body vì không có header Server Action), không 500, không log mật khẩu. Test đọc mã nguồn bắt form mới có ô mật khẩu cũng phải có `method="post"`.
- [x] **Dev qua IP LAN**: `allowedDevOrigins` đọc từ biến tuỳ chọn `DEV_ALLOWED_ORIGINS` (tách dấu phẩy, không ghi cứng IP), ghi trong `web/.env.example` và `web/README.md`.
- [x] **Vùng bấm 44px ở 375px**: nút "Đăng nhập" / "Đăng ký" dùng `TOUCH_TARGET`; link "Đăng ký" / "Đăng nhập" trong câu dùng `inline-flex` + `TOUCH_MIN` (đo bằng Playwright: nút 44px, link cao 44px, không cuộn ngang).


### Luồng xử lý

#### Đăng ký
```mermaid
sequenceDiagram
    participant C as Client
    participant A as API
    participant D as MySQL
    C->>A: POST /api/auth/register { name, email, password, confirmPassword, phone? }
    A->>A: registerLimiter (5 / giờ / IP)
    alt Vượt giới hạn
        A-->>C: 429 TOO_MANY_REQUESTS
    end
    A->>A: validate(registerSchema): trim, lowercase email, BR-01..BR-04, bỏ trường lạ (role)
    alt Dữ liệu sai
        A-->>C: 400 BAD_REQUEST + details theo trường
    end
    A->>A: bcrypt.hash(password, 10)
    A->>D: INSERT INTO users (..., role = 'CUSTOMER')
    alt Trùng unique users.email (P2002), kể cả 2 request song song
        D-->>A: lỗi unique
        A-->>C: 409 EMAIL_TAKEN
    else Thành công
        D-->>A: user (không có password_hash)
        A->>A: signAccessToken({ sub, role }, 7d)
        A-->>C: 201 Set-Cookie access_token (httpOnly, Lax, 7 ngày) + { data: PublicUser }
    end
```

#### Đăng nhập
```mermaid
sequenceDiagram
    participant C as Client
    participant A as API
    participant D as MySQL
    C->>A: POST /api/auth/login { email, password }
    A->>A: loginLimiter (10 lần sai / 15 phút / IP, lần thành công không đếm)
    alt Vượt giới hạn
        A-->>C: 429 TOO_MANY_REQUESTS
    end
    A->>A: validate(loginSchema)
    alt Dữ liệu sai
        A-->>C: 400 BAD_REQUEST
    end
    A->>D: SELECT ... FROM users WHERE email = ?
    alt Không có user
        A->>A: bcrypt.compare(password, DUMMY_HASH) để thời gian như nhau
        A-->>C: 401 INVALID_CREDENTIALS
    else Có user
        A->>A: bcrypt.compare(password, password_hash)
        alt Sai mật khẩu
            A-->>C: 401 INVALID_CREDENTIALS
        else Đúng
            A->>A: signAccessToken
            A-->>C: 200 Set-Cookie access_token + { data: PublicUser }
        end
    end
```

#### Request cần đăng nhập (`requireAuth`, ví dụ `GET /api/auth/me`)
```mermaid
sequenceDiagram
    participant C as Client
    participant A as API
    participant D as MySQL
    C->>A: GET /api/auth/me (cookie access_token)
    alt Không có cookie
        A-->>C: 401 UNAUTHORIZED
    end
    A->>A: jwt.verify(HS256)
    alt Hết hạn / sai chữ ký / payload sai
        A-->>C: 401 SESSION_EXPIRED + xoá cookie
    end
    A->>D: SELECT id, role FROM users WHERE id = sub
    alt Không còn tài khoản (BR-18)
        A-->>C: 401 SESSION_EXPIRED + xoá cookie
    else Còn
        A->>A: req.user = { id, role từ DB }
        A->>D: SELECT id, name, email, phone, role FROM users WHERE id = ?
        A-->>C: 200 { data: PublicUser }
    end
```

Chức năng này không có thao tác đặt sân nên không dùng transaction + `FOR UPDATE`; tính đúng khi đăng ký song song dựa vào unique index `users.email`.

## 3. Database
- **Không thay đổi schema, không có migration.** Bảng `users` (migration `20261106105121_init`) đã đủ:
  - `email` `VARCHAR(191)` UNIQUE – khớp BR-02 (tối đa 191); service luôn lưu chữ thường. Collation mặc định của MySQL 8 (`utf8mb4_0900_ai_ci`) cũng không phân biệt hoa thường, là lớp chặn thứ hai.
  - `password_hash` `VARCHAR(191)` – chuỗi bcrypt dài 60 ký tự.
  - `name` `VARCHAR(100)` – khớp BR-01; `phone` `VARCHAR(20)` NULL – khớp BR-04; `role` enum mặc định `CUSTOMER`.
- Không thêm bảng phiên (ADR-0002). Không thêm cột trạng thái tài khoản (ngoài phạm vi).
- Tên migration: không có.

ERD: bảng `users` (dùng trong chức năng này) và các bảng có khoá ngoại trực tiếp tới nó (không đổi).

```mermaid
erDiagram
    users ||--o{ bookings : "đặt"
    users ||--o{ recurring_bookings : "đặt định kỳ"
    users ||--o{ tasks : "được giao (assignee_id)"
    users ||--o{ tasks : "tạo (created_by_id)"
    users ||--o{ staff_venues : "làm ở"
    users {
        int id PK
        varchar email UK "VARCHAR(191), chữ thường"
        varchar password_hash "bcrypt, không bao giờ trả về"
        varchar name "VARCHAR(100)"
        varchar phone "VARCHAR(20), NULL"
        enum role "CUSTOMER | STAFF | ADMIN"
        datetime created_at
        datetime updated_at
    }
    bookings {
        int id PK
        int user_id FK
        int court_id FK
    }
    recurring_bookings {
        int id PK
        int user_id FK
        int court_id FK
    }
    tasks {
        int id PK
        int assignee_id FK
        int created_by_id FK
    }
    staff_venues {
        int user_id PK, FK
        int venue_id PK, FK
    }
```

## 4. Frontend
`web/` đã khởi tạo (FE-0). Hook và component của chức năng nằm trong `web/src/features/auth/`, trang trong `web/src/app/`.

### 4.1 Hạ tầng chung
- `web/next.config.ts`: `rewrites` `/api/:path*` → `${API_URL}/api/:path*` (biến `API_URL`, dev `http://localhost:5000`). Mọi `fetch` dùng đường dẫn tương đối, cookie đi kèm tự động (ADR-0002).
- `web/src/lib/api.ts`: hàm `apiFetch` ném `ApiError { status, code, message, details }` từ định dạng `{ error }`.
- `web/src/lib/auth.ts` (server): `getCurrentUser()` gọi `GET {API_URL}/api/auth/me` chỉ kèm cookie `access_token` (tên cookie ở `lib/session-cookie.ts`); 401 → `null`; 429 → ném `ApiError` mã `TOO_MANY_REQUESTS`; lỗi khác → ném cho `error.tsx`. Có `INTERNAL_API_KEY` thì gửi thêm `x-internal-key` + `x-client-ip` (`lib/internal-api.ts`, CAO-1, mục 2.11).
- `web/src/features/auth/hooks.ts` (client): `useMe` (TanStack Query key `["me"]`), `useLogin`, `useRegister` (thành công: xoá các query của phiên trước rồi `setQueryData(["me"], user)`), `useLogout` (`queryClient.clear()` rồi tải lại `/login`).
- `web/src/lib/roles.ts`: `defaultPathFor(role)` (BR-11), `canAccess(role, pathname)` theo bảng BR-15, `safeNext(next, role)` chỉ nhận chuỗi bắt đầu bằng `/` nhưng không bắt đầu bằng `//` hoặc `/\`, và `canAccess` đúng (BR-12).
- `web/src/proxy.ts` (Next 16 đổi tên `middleware.ts` thành `proxy.ts`): với `/account/:path*`, `/booking/:path*`, `/staff/:path*`, `/admin/:path*` – không có cookie `access_token` → redirect `/login?next=<pathname+search>` (AC-05.1), URL dựng từ `request.nextUrl.clone()`. Với `/api/:path*` – không chặn đăng nhập, chỉ xoá `x-internal-key`, `x-client-ip` do client tự gửi rồi đặt lại khi có `INTERNAL_API_KEY` (header đã sửa được chuyển tiếp tới đích của rewrites). `/login`, `/register` không qua proxy; page tự hỏi `getCurrentUser()`.
- Layout server theo khu vực (`app/account/layout.tsx`, `app/account/bookings/layout.tsx`, `app/booking/layout.tsx`, `app/staff/layout.tsx`, `app/admin/layout.tsx`) bọc nội dung bằng `<AreaGate>` (`getAreaAccess()` trong `features/auth/server.ts`): chưa đăng nhập → redirect `/login?next=...` (không có thông báo hết hạn, Q-QA-10); sai vai trò → `<Forbidden />`; API trả 429 → thông báo "Hệ thống đang bận, vui lòng thử lại sau ít phút" kèm nút thử lại.
- Mọi `page.tsx` trong các khu vực trên gọi `await requireArea("<đường dẫn>")` **đầu tiên** (TB-2): Next render page song song với layout nên không thể chỉ dựa vào layout. Sai vai trò → `notFound()` (page dừng render; giao diện vẫn là `<Forbidden />` của layout). Test `app/private-pages.test.ts` kiểm tra điều này. Lớp này chỉ là trải nghiệm; quyền thật do API quyết định.
- Trang cần đăng nhập đặt `export const dynamic = "force-dynamic"` và header `Cache-Control: no-store` để nút Back không hiện dữ liệu cũ sau khi đăng xuất (AC-03.2).
- Schema Zod của form đặt ở `web/src/lib/validation/auth.ts`, cùng quy tắc và cùng câu thông báo với `api/src/modules/auth/auth.schema.ts` (BR-13).

### 4.2 Màn hình
| Màn hình | Đường dẫn | Server / Client | API dùng | Ghi chú (SEO, 4 trạng thái) |
| --- | --- | --- | --- | --- |
| Đăng nhập | `/login` (`?next=`) | Page server (đã đăng nhập → redirect BR-11) + form client (React Hook Form + Zod) | `POST /api/auth/login` | Metadata title "Đăng nhập", `robots: noindex`. **Trống:** form rỗng (không có banner hết hạn, Q-QA-10). **Đang tải:** nút khoá + spinner. **Lỗi:** lỗi dưới ô (400), câu chung trên form và xoá ô mật khẩu (401), banner 429, banner lỗi mạng/500. **Thành công:** chuyển tới `safeNext(next)` hoặc trang mặc định vai trò. Link "Đăng ký" mang theo `next` hiện tại: `/register?next=...` (Q-QA-11) |
| Đăng ký | `/register` (`?next=`) | Như trên | `POST /api/auth/register` | Title "Đăng ký tài khoản", `noindex`. Trường: họ tên, email, mật khẩu, nhập lại, SĐT (tuỳ chọn). **Đang tải:** khoá nút, chống bấm 2 lần (AC-01.6). **Lỗi:** 409 gắn "Email này đã được sử dụng" vào ô email; 400 map `details` vào từng ô; 429 banner. **Thành công:** toast "Đăng ký thành công", chuyển tới `safeNext(next)` hoặc trang mặc định (Q-QA-11). Link "Đăng nhập" cũng mang theo `next` |
| Thanh điều hướng | mọi trang (`components/layout/site-header.tsx`) | Header server, phần tài khoản `UserNav` là client và dùng `useMe` (để trang công khai vẫn tĩnh / ISR được) | `GET /api/auth/me`, `POST /api/auth/logout` | **Đang tải:** skeleton chỗ tên (`role="status"`). Nút "Đăng nhập" mang `next` là trang đang xem. **Chưa đăng nhập:** nút "Đăng nhập", "Đăng ký". **Đã đăng nhập:** họ tên + menu theo vai trò (Khách: Đơn của tôi, Hồ sơ; Nhân viên: Lịch sân hôm nay, Việc của tôi; Quản lý: Tổng quan + khu nhân viên) + "Đăng xuất". **Lỗi đăng xuất / mạng:** vẫn xoá cache và chuyển `/login` (AC-03.3) |
| Không có quyền | component `<Forbidden />` render trong layout khu vực (giữ nguyên URL) | Server | – | "Bạn không có quyền truy cập trang này" + nút về `defaultPathFor(role)`; HTTP vẫn 200 vì App Router không đặt 403 dễ dàng; `noindex` |

Trang công khai (`/`, `/venues`, `/venues/[slug]`) không bị chặn; chỉ dùng thanh điều hướng.

## 5. Rủi ro và cách xử lý
| Rủi ro | Cách xử lý |
| --- | --- |
| Hai request đăng ký cùng email song song tạo 2 tài khoản | Không "kiểm tra rồi tạo"; dựa vào UNIQUE `users.email`, bắt `P2002` → 409. Test bằng `Promise.all` 2 request: 1 × 201, 1 × 409 |
| Email khác hoa thường / khoảng trắng lọt qua | Zod `trim().toLowerCase()` cả khi đăng ký và đăng nhập; collation `_ci` của MySQL là lớp chặn thứ hai |
| Dò email qua đăng nhập (thời gian trả lời) | Cùng thông báo + `bcrypt.compare` với `DUMMY_HASH` khi không có user. Dò qua đăng ký là rủi ro R-02 đã chấp nhận, giới hạn 5 / giờ / IP |
| Gán vai trò qua body (mass assignment) | `validate` strip trường lạ; service gán cứng `CUSTOMER`. Test gửi `role: "ADMIN"` → tài khoản là CUSTOMER |
| Lộ `password_hash` | Mọi truy vấn trả ra ngoài dùng `publicUserSelect`; chỉ `login` lấy hash và không trả nó. Test kiểm tra response không có khoá `passwordHash` |
| Tài khoản bị xoá vẫn dùng phiên (BR-18); write route lỗi khoá ngoại 500 | `requireAuth` tra DB mỗi request → 401 `SESSION_EXPIRED`. Chi phí: 1 truy vấn theo khoá chính |
| Rate limit theo IP sai sau proxy (Railway, Vercel `rewrites`): mọi người chung 1 IP, hoặc client giả `X-Forwarded-For` | Biến `TRUST_PROXY` = đúng số lớp proxy; khi deploy (tuần 6) kiểm tra `req.ip` trên demo. Ghi vào checklist deploy |
| Test tự động bị chặn bởi rate limit | Limit nới thành 1000 khi `NODE_ENV=test`; test 429 dựng limiter riêng bằng `createRateLimiter` với limit nhỏ |
| Cookie bị chặn khi frontend và API khác domain | Gọi qua Next `rewrites` cùng domain, `SameSite=Lax` (ADR-0002) |
| CSRF | Cookie `SameSite=Lax`, API chỉ nhận JSON (`express.json`), CORS giới hạn `ALLOWED_ORIGINS`. Đăng xuất bị CSRF chỉ gây phiền, không mất dữ liệu |
| Open redirect qua `?next=` | `safeNext`: chỉ đường dẫn nội bộ bắt đầu bằng `/`, loại `//` và `/\`, đúng quyền vai trò; ngược lại dùng BR-11 |
| Mật khẩu tiếng Việt có dấu dài quá 72 byte bị bcrypt cắt bớt | BR-03 giới hạn 64 ký tự; 64 ký tự ASCII < 72 byte nên chỉ ảnh hưởng mật khẩu nhiều ký tự có dấu. Chấp nhận ở bản 1, ghi trong code |
| Lộ bí mật trong log | Không log body của `/api/auth/*`, token, cookie. `errorHandler` hiện chỉ `console.error(err)` lỗi lạ; Prisma error không chứa mật khẩu gốc vì chỉ lưu hash |
| Múi giờ, tiền | Không áp dụng cho chức năng này (`exp` của JWT tính bằng giây Unix, không phụ thuộc múi giờ) |

## 6. Danh sách task
### Backend
- [ ] **BE-1** `lib/errors.ts`: thêm `sessionExpired()`; `config/envSchema.ts` + `config/env.ts`: các ràng buộc mục 2.11 (`NODE_ENV` bắt buộc, `TRUST_PROXY`, `JWT_SECRET` production, `ALLOW_DEMO_SEED`); `app.ts`: `app.set("trust proxy", env.TRUST_PROXY)`. Kiểm tra: `npm run typecheck`.
- [ ] **BE-2** `lib/authCookie.ts`: `ACCESS_TOKEN_COOKIE`, `SESSION_DAYS`, `accessCookieOptions`, `setAuthCookie`, `clearAuthCookie`; `modules/auth/auth.token.ts`: `signAccessToken`. Test đơn vị: token verify được, `sub`/`role`/`exp` đúng 7 ngày.
- [ ] **BE-3** Sửa `middlewares/auth.ts` `requireAuth` theo mục 2.6 (async, `algorithms: ["HS256"]`, tra DB, xoá cookie, `SESSION_EXPIRED`). Test: không cookie → 401 `UNAUTHORIZED`; token sai chữ ký / hết hạn → 401 `SESSION_EXPIRED`; user đã xoá → 401 `SESSION_EXPIRED`; vai trò lấy từ DB. Chạy lại test bookings hiện có.
- [ ] **BE-0** Hạ tầng test (mục 2.10): `vitest.config.ts`, `.env.test`, DB MySQL riêng cho test + script migrate. Sửa `errorHandler` theo mục 2.8 (lỗi body 400 / 413 / 415, xoá cookie khi `SESSION_EXPIRED`, log Prisma tóm tắt; `PrismaClient` log `["warn"]`) + test JSON hỏng → 400, body > 100 KB → 413 `PAYLOAD_TOO_LARGE`, charset lạ → 415 `UNSUPPORTED_MEDIA_TYPE`.
- [ ] **BE-4** `modules/auth/auth.schema.ts`: `registerSchema`, `loginSchema` + type. Test đơn vị: các trường hợp BR-01..BR-04, thông báo trống "Vui lòng nhập ...", email `" A@Gmail.com "` → `"a@gmail.com"`, phone `""`/`null` → không có, `"0912 345 678"`/`"0912-345-678"`/`"+84912345678"` → `"0912345678"`, phone kiểu số → 400, `role` bị bỏ, `"đđđđđđđ1"` bị từ chối.
- [ ] **BE-5** `middlewares/rateLimit.ts`: `createRateLimiter` (handler JSON 429), `GLOBAL_LIMIT`, `globalLimiter` (thay limiter chung trong `app.ts`); `modules/auth/auth.rateLimit.ts`: `loginLimiter` (`skipSuccessfulRequests: true`), `registerLimiter` (nới khi test). Test: limiter `limit: 2` → request thứ 3 nhận 429 `TOO_MANY_REQUESTS` đúng thông báo; với login, các lần thành công không bị đếm.
- [ ] **BE-6** `modules/auth/auth.service.ts`: `publicUserSelect`, `register` (bcrypt 10, `role: CUSTOMER`, `P2002` → 409 `EMAIL_TAKEN`), `login` (`DUMMY_HASH`, 401 `INVALID_CREDENTIALS`), `getMe`.
- [ ] **BE-7** `auth.controller.ts` + `auth.routes.ts` (4 route theo bảng mục 2), gắn `app.use("/api/auth", authRouter)` vào `app.ts`.
- [ ] **BE-8** Test tích hợp `auth.test.ts` (Vitest + Supertest, DB test): đăng ký thành công có `Set-Cookie` httpOnly + Lax, không có `passwordHash`; email trùng (khác hoa thường) → 409; 2 đăng ký song song cùng email → 1 × 201 + 1 × 409; gửi `role: "ADMIN"` → CUSTOMER; đăng nhập đúng (cả `A@GMAIL.COM`) / sai mật khẩu / email không có → cùng 401 và cùng message; `/me` với cookie từ đăng nhập → 200; đăng xuất → cookie bị xoá, gọi lại khi không có cookie vẫn 204; user bị xoá → `/me` 401 `SESSION_EXPIRED`; STAFF gọi `POST /api/bookings` → 403 `FORBIDDEN`.
- [ ] **BE-9** `prisma/seed.ts`: nhánh `update` đặt lại `passwordHash`; từ chối chạy ở production nếu không có `ALLOW_DEMO_SEED=true`. README: bảng 3 tài khoản thử + lệnh seed + cách chạy test với DB riêng; `.env.example`: thêm `TRUST_PROXY=0`; collection Postman thêm 4 request Auth (mục 2.10).
- [ ] **BE-10** Chạy `npm run typecheck`, `npm run lint`, `npm test` – tất cả pass.

### Frontend
FE-0 xong ở PR #23 (bước 0 lộ trình); FE-1..FE-8 xong 2026-11-07 trên branch `feature/auth-ui`.

Khác so với mục 4 khi hiện thực (lý do ghi trong code):
- `middleware.ts` → `web/src/proxy.ts` (Next 16 đổi tên quy ước). Proxy chuyển đường dẫn đang mở cho layout qua header nội bộ `x-current-path`.
- Thanh điều hướng: phần tài khoản (`features/auth/components/user-nav.tsx`) chạy ở client bằng `useMe`, không gọi `getCurrentUser()` trong root layout, để trang công khai vẫn tĩnh / ISR (gọi `cookies()` ở root layout làm mọi trang render động).
- Hook và component đặt trong `web/src/features/auth/` (quy ước frontend) thay cho `web/src/hooks/useMe.ts`; layout khu vực dùng `AreaGate` + `getAreaAccess()` (`features/auth/server.ts`). Thêm `app/account/bookings/layout.tsx` (chỉ Khách hàng) và các trang giữ chỗ cho `/account/bookings`, `/booking/new`, `/staff`, `/staff/tasks`, `/admin`; `/account` hiện thông tin tài khoản.
- Không có `Cache-Control` tự đặt: trang `force-dynamic` của Next đã trả `private, no-cache, no-store, max-age=0, must-revalidate`.
- Lưu ý: Next render layout và page song song, nên khi layout hiện `<Forbidden />` thì payload RSC của page vẫn được tạo. Page nào lấy dữ liệu ở server phải gọi `getAreaAccess()` và không fetch khi `allowed = false` (API vẫn chặn 403).
- [x] **FE-0** (tiền đề, nên là chore riêng) Khởi tạo `web/`: Next.js App Router + TypeScript, Tailwind, shadcn/ui (button, input, label, form, sonner/toast, dropdown-menu), TanStack Query provider, React Hook Form + Zod; script `lint`, `build`.
- [x] **FE-1** `next.config.ts` rewrites `/api/*`; `lib/api.ts` (`apiFetch`, `ApiError`); `lib/auth.ts` `getCurrentUser()` (server).
- [x] **FE-2** `lib/roles.ts`: `defaultPathFor`, `canAccess` (BR-15), `safeNext` (BR-12) + test đơn vị (đặc biệt `//evil.com`, `/\evil.com`, `https://...`, đường dẫn sai vai trò).
- [x] **FE-3** `lib/validation/auth.ts` (schema form trùng quy tắc / thông báo với API) + `features/auth/hooks.ts`: `useMe`, `useLogin`, `useRegister`, `useLogout`.
- [x] **FE-4** Trang `/login`: form, 4 trạng thái, xoá ô mật khẩu khi 401, link "Đăng ký" giữ `next`, chuyển trang theo BR-11/BR-12, redirect nếu đã đăng nhập.
- [x] **FE-5** Trang `/register`: form 5 trường, map lỗi 400/409 vào ô, khoá nút khi gửi, toast thành công.
- [x] **FE-6** `SiteHeader` + menu theo vai trò + đăng xuất (luôn về `/login`).
- [x] **FE-7** `proxy.ts` (chưa có cookie → `/login?next=`; header nội bộ cho `/api/*`) + layout `AreaGate` và `requireArea()` trong từng page `/account`, `/booking`, `/staff`, `/admin`, component `<Forbidden />`, `no-store` cho trang cần đăng nhập.
- [x] **FE-8** Chạy `npm run lint`, `npm run build` – pass; thử tay 3 tài khoản demo.

## 7. Quyết định kiến trúc
- [ADR-0002: Phiên đăng nhập bằng JWT trong cookie httpOnly, kiểm tra tài khoản trong DB mỗi request](../../adr/0002-phien-dang-nhap-jwt-cookie-httponly.md) – gồm cả việc frontend gọi API qua Next `rewrites` cùng domain.

## 8. Quyết định đã chốt
Chủ dự án duyệt ngày 2026-11-06, đồng ý cả 3 đề xuất.

| Mã | Câu hỏi | Quyết định |
| --- | --- | --- |
| D-1 | `requireAuth` lấy vai trò từ DB (để làm BR-18 phải tra DB rồi, lấy luôn vai trò không tốn thêm gì)? | Đồng ý. Vai trò lấy từ DB ở mỗi request; đổi vai trò có hiệu lực ngay ở request tiếp theo |
| D-2 | Frontend gọi API qua Next `rewrites` cùng domain (cookie `SameSite=Lax`) thay vì gọi thẳng API khác domain (`SameSite=None`, bị Safari chặn)? | Đồng ý (ADR-0002, đã chấp nhận) |
| D-3 | Thêm biến môi trường `TRUST_PROXY` và đổi limiter chung sang trả JSON + nới khi test? | Đồng ý |

**Ghi chú về R-01 trong requirements.md:** do D-1, rủi ro R-01 ("đổi vai trò thì phiên cũ vẫn mang vai trò cũ tới khi hết hạn, tối đa 7 ngày") và vế thứ hai của BR-18 không còn đúng với thiết kế này: server không tin `role` trong token mà đọc từ DB, nên phiên mất quyền cũ ngay ở request tiếp theo. Riêng phần chặn trang ở frontend (layout gọi `/api/auth/me`) cũng thấy vai trò mới. requirements.md không sửa; QA viết test case theo thiết kế này (vai trò lấy từ DB).

**Câu hỏi của QA đã chốt (2026-11-06, cuối `test-cases.md`), đã đưa vào thiết kế:**

| Mã | Quyết định | Chỗ sửa |
| --- | --- | --- |
| Q-QA-02 | Chữ cái trong mật khẩu chỉ tính chữ Latin `/[A-Za-z]/` | Mục 2.1 |
| Q-QA-03/04 | Số điện thoại tự chuẩn hoá: bỏ dấu cách, gạch; `+84` → `0`; `null`/`""` → không nhập; rồi `/^0\d{9}$/` | Mục 2.1 |
| Q-QA-05 | Bỏ trống trường bắt buộc: "Vui lòng nhập <tên trường>" | Mục 2.1, 2.2 |
| Q-QA-08 | `loginLimiter` chỉ đếm lần đăng nhập sai (`skipSuccessfulRequests: true`) | Mục 2.2, 2.7 |
| Q-QA-10 | Frontend không có thông báo riêng cho phiên hết hạn; API giữ `SESSION_EXPIRED` cho token hỏng / tài khoản bị xoá | Mục 2.4, 4 |
| Q-QA-11 | Frontend giữ `next` khi chuyển giữa `/login` và `/register` | Mục 4 |
| Bổ sung | `errorHandler` xử lý lỗi `express.json` (400 / 413); hạ tầng test với DB riêng; Postman 4 request auth | Mục 2.8, 2.10, BE-0, BE-9 |
| Sau review code (2026-11-07) | Tách `lib/authCookie.ts`, `middlewares/rateLimit.ts`; `errorHandler` thêm 415, xoá cookie khi `SESSION_EXPIRED`, log Prisma tóm tắt; ràng buộc biến môi trường và `ALLOW_DEMO_SEED`; `DUMMY_HASH` sinh lúc khởi động; checklist deploy | Mục 2.5, 2.7, 2.8, 2.11, 2.12 |

**Ghi chú quy trình:** bước UI/UX Figma bỏ qua lần này; làm cùng frontend sau khi khởi tạo `web/` (FE-0).

#### Bổ sung bởi account-tabs (ADR-0030, 2026-12-13)
- [ ] **Sau deploy account-tabs mọi người phải đăng nhập lại một lần**: cookie cũ không có claim `sid` / `tv` nên `requireAuth` trả 401 `SESSION_EXPIRED`. Báo trước trên bản demo; hạn "7 ngày rồi gỡ đường thiếu `tv`" ở mục review L4 coi như đã thực hiện. Chạy `prisma migrate deploy` (có bảng `sessions`) trước khi bật API mới; job dọn `sessions` chạy mỗi 6 giờ trong tiến trình API.
