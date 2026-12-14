# Thiết kế: Quên mật khẩu bằng mã OTP

- **Slug:** `forgot-password-otp`
- **Trạng thái:** Đã duyệt (2026-12-13, TQ-1..6 theo đề xuất); sửa 2026-12-14 theo QD-1 của requirements (chống khoá khôi phục: không huỷ mã cũ khi gửi mã mới, 5 mã / 1 giờ, so với mọi mã còn hiệu lực)
- **Yêu cầu:** [requirements.md](requirements.md). Thiết kế này đi theo **đề xuất** của Q1–Q13.
- **Google Doc:** không dùng
- **Giao diện:** không làm Figma (không thuộc 5 màn hình chính). Bố cục theo thẻ form của `/login` (`AuthShell`).
- **ADR:** [ADR-0031](../../adr/0031-otp-dat-lai-mat-khau-bam-hmac-va-xu-ly-sau-response.md) (Chấp nhận)

## 1. Tóm tắt giải pháp
Thêm bảng `password_reset_codes`. Mã 6 số chỉ lưu dạng băm **HMAC-SHA256** với bí mật máy chủ mới `PASSWORD_RESET_SECRET`. Có hai route công khai trong module `auth`:

- **Gửi mã:** trả **202 ngay** sau rate limit và `validate`. Mọi việc phụ thuộc tài khoản (tìm user, luật 60 giây / 5 mã trong 1 giờ, tạo mã – **không** huỷ mã cũ, đưa email vào hàng đợi) chạy **nền sau response**, nên response và thời gian phản hồi không lộ email có tồn tại hay không.
- **Đặt lại mật khẩu:** chạy trong một transaction. Khoá `users`, rồi khoá **mọi** dòng mã còn hiệu lực của tài khoản `FOR UPDATE`, rồi so băm với từng dòng ở thời gian hằng. Sai thì mọi mã còn hiệu lực cùng +1 lần sai. Đúng mã thì đổi mật khẩu, tăng `token_version`, thu hồi mọi phiên (`revokeUserSessions`) và mọi token MCP, đánh dấu mã khớp đã dùng, huỷ các mã còn lại. Sau commit đóng SSE và gửi email "mật khẩu đã được thay đổi".

Web có thêm một trang 2 bước `/forgot-password`.

## 2. API

| Method | Đường dẫn | Quyền | Rate limit | Mô tả | User story |
| --- | --- | --- | --- | --- | --- |
| POST | `/api/auth/forgot-password` | Công khai (không cần đăng nhập) | 5 / 15 phút / IP, đếm mọi request (`forgotPasswordLimiter`) + mức chung 300 | Yêu cầu gửi mã (cũng dùng cho "Gửi lại mã") | US-01, US-03 |
| POST | `/api/auth/reset-password` | Công khai | 5 / 15 phút / IP, bộ đếm riêng, đếm mọi request (`resetPasswordLimiter`) + mức chung | Nhập mã + mật khẩu mới | US-02, US-04 |

Chung cho cả hai route:

- **Thứ tự middleware:** `limiter → validate(schema) → controller`. Limiter đứng trước `validate` để request sai dữ liệu cũng bị đếm, giống `/register`.
- **Hai limiter mới** nằm trong `auth.rateLimit.ts`, dùng `createRateLimiter` (khoá theo `clientKey` IP) và câu `"Bạn thử quá nhiều lần. Vui lòng thử lại sau 15 phút"`. Khi `NODE_ENV=test` nới lên 1000 như `LOGIN_LIMIT`; test 429 dựng limiter riêng có hạn mức nhỏ.
- Hai limiter này là chốt bảo mật nên **không** áp `relaxedLimit` (E2E).
- `createAuthRouter` nhận thêm tham số `forgotLimiter` và `resetLimiter` để test thay được.
- Không dùng `requireAuth` hay `demoGuard`. Tài khoản demo được xử lý trong service để response không khác các trường hợp khác (BR-12).

### 2.1 `POST /api/auth/forgot-password`
- **Body (Zod, `forgotPasswordSchema` trong `auth.schema.ts`):** `z.strictObject({ email: emailSchema })`, dùng lại `emailSchema` của auth (trim, chữ thường, ≤ 191). Trường lạ → 400 (AC-01.4). `strictObject` khác `registerSchema` (vốn bỏ qua trường lạ), vì requirements yêu cầu 400.
- **202:** `{ data: { accepted: true } }`. Mọi email đúng định dạng đều nhận đúng body này, kèm header `Cache-Control: no-store`. Web tự hiện câu BR-05a, không đọc câu từ API.
- **Việc nền** (`passwordReset.jobs.ts`, chạy bằng `setImmediate` sau khi response đã gửi):
  1. `prisma.user.findUnique({ where: { email }, select: { id, email, role, isActive } })`, câu đọc thường, không khoá.
  2. Dừng (không tạo mã) nếu: không có user, `!isActive`, hoặc là tài khoản demo (`isDemoAccount(user, emailSet(env.DEMO_READONLY_EMAILS), seed)`, cùng điều kiện với `demoGuard`).
  3. Transaction (`LOCKING_TX_OPTIONS`):
     - `SELECT id, is_active FROM users WHERE id = ? FOR UPDATE`, rồi kiểm lại `is_active`.
     - `SELECT COUNT(*) AS n, MAX(created_at) AS last FROM password_reset_codes WHERE user_id = ? AND created_at > UTC_TIMESTAMP(3) - INTERVAL 1 HOUR`.
     - `n >= 5` → dừng (`hourly_limit`). `last > UTC_TIMESTAMP(3) - INTERVAL 60 SECOND` → dừng (`cooldown`). Khi dừng, các mã cũ vẫn giữ hiệu lực (AC-03.2, AC-03.3).
     - **Không** huỷ mã cũ (QD-1): mã cũ còn hạn vẫn dùng được song song với mã mới. Nhờ cooldown 60 giây và 5 mã / giờ, một tài khoản có tối đa 5 mã cùng hiệu lực (thực tế ≤ 5 vì mã sống 10 phút).
     - `INSERT` mã mới, `expires_at = UTC_TIMESTAMP(3) + INTERVAL 10 MINUTE`.
     - COMMIT.
  4. Sau commit: `notify({ kind: "PASSWORD_RESET_CODE", userId, codeId, code })`. Bản rõ của mã chỉ nằm trong bộ nhớ của sự kiện.
  5. Ghi log `{ event: "passwordReset.request", result: "created" | "skipped", reason?: "no_account" | "inactive" | "demo" | "cooldown" | "hourly_limit" | "queue_full", userId? }`. **Không** có email, không có mã. Lỗi ngoài dự kiến: log `causeName` và báo Sentry (Sentry đã bỏ body).
  - Trần `MAX_PENDING_RESET_JOBS = 100` việc nền đang chạy. Đầy thì bỏ việc và log `queue_full`. Client vẫn nhận 202.
  - Hàm `drainPasswordResetJobs()` chỉ dùng khi `NODE_ENV=test`, như `drain()` của email.
- **Lỗi:**

| HTTP | `error.code` | Khi nào | Thông báo hiển thị (web) |
| --- | --- | --- | --- |
| 400 | `BAD_REQUEST` | Thiếu email, sai định dạng, quá 191 ký tự, trường lạ, body không phải JSON | Theo từng trường: "Vui lòng nhập email" / "Email không hợp lệ" |
| 429 | `TOO_MANY_REQUESTS` | Quá 5 request / 15 phút / IP | "Bạn thử quá nhiều lần. Vui lòng thử lại sau 15 phút" |

Không còn mã lỗi nào khác. Lỗi DB hay SMTP xảy ra trong việc nền nên không thể thành 500 trả về client.

### 2.2 `POST /api/auth/reset-password`
- **Body (Zod, `resetPasswordSchema`):** `z.strictObject` gồm:
  - `email`: `emailSchema`.
  - `code`: chuỗi. Bỏ khoảng trắng và dấu `-` rồi kiểm `^\d{6}$`, sai thì câu "Mã xác nhận gồm 6 chữ số". Giữ nguyên số 0 ở đầu.
  - `newPassword`: `newPasswordSchema` (auth BR-03).
  - `confirmPassword`: `confirmSchema`.
  - `.refine(newPassword === confirmPassword)` → câu `AUTH_MESSAGES.confirmMismatch`, đặt ở trường `confirmPassword`.
  - Tên trường giống `changePasswordSchema` của my-account. **Không** bắt mật khẩu mới khác mật khẩu cũ (Q9).
- **Đối chiếu AC-02.5:** các câu dùng lại đúng `AUTH_MESSAGES` mà form đăng ký đang dùng: "Vui lòng nhập mật khẩu", "Mật khẩu cần ít nhất 8 ký tự, gồm cả chữ và số", "Mật khẩu tối đa 64 ký tự", "Vui lòng nhập lại mật khẩu", "Mật khẩu nhập lại không khớp". Các ví dụ BA nêu khớp với code hiện có.
- **204:** không có body, kèm `clearAuthCookie(res)`. Nếu trình duyệt đang đăng nhập thì phiên đó đã bị thu hồi ở DB (AC-05.5), nên xoá luôn cookie. Không cấp cookie mới (Q3).
- **Lỗi:**

| HTTP | `error.code` | Khi nào | Thông báo hiển thị (web) |
| --- | --- | --- | --- |
| 400 | `BAD_REQUEST` | Sai dữ liệu: mã sai dạng, mật khẩu sai quy tắc, nhập lại không khớp, trường lạ. Bị chặn ở `validate` nên **không** tính là một lần sai mã (BR-04) | Theo từng trường (`details[].field`) |
| 400 | `INVALID_RESET_CODE` | Mã không khớp mã nào còn hiệu lực, hết hạn, đã dùng, đã bị huỷ (sai 5 lần hoặc mã khác vừa đặt lại thành công); email không có tài khoản, tài khoản demo hoặc ngừng hoạt động; thua request song song | "Mã xác nhận không đúng hoặc đã hết hạn. Nếu đã nhập sai nhiều lần, vui lòng gửi mã mới" |
| 429 | `TOO_MANY_REQUESTS` | Quá 5 request / 15 phút / IP | "Bạn thử quá nhiều lần. Vui lòng thử lại sau 15 phút" |
| 503 | `SERVER_BUSY` | Chờ khoá quá lâu (1205) hoặc transaction quá giờ | Câu chung |

- **Service `resetPassword(input)`** trong `passwordReset.service.ts`:
  1. `passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS)`. Luôn chạy, và chạy **trước** transaction để không giữ khoá trong ~70 ms của bcrypt. Bước này cũng làm thời gian các nhánh gần nhau hơn.
  2. Tìm user bằng câu đọc thường theo email. Không có user, user ngừng hoạt động hoặc là demo → `dummyVerify(code)` (HMAC + `timingSafeEqual` với chuỗi băm giả) → ném `INVALID_RESET_CODE`.
  3. Transaction (`LOCKING_TX_OPTIONS`), thứ tự khoá `users → password_reset_codes → mcp_tokens → sessions`:
     - `SELECT id, is_active FROM users WHERE id = ? FOR UPDATE`. Lúc này `is_active = false` → kết quả `invalid` (AC-02.8).
     - `SELECT id, code_hash, failed_attempts FROM password_reset_codes WHERE user_id = ? AND used_at IS NULL AND revoked_at IS NULL AND expires_at > UTC_TIMESTAMP(3) ORDER BY id FOR UPDATE` (lấy **mọi** dòng, tối đa 5 – QD-1). Không có dòng → `dummyVerify` → `invalid`.
     - Tính `hmac(userId, code)` **một lần**, so với `code_hash` của **từng** dòng bằng `timingSafeEqual`, **không dừng sớm** khi gặp dòng khớp (ghi lại `matchedId`). Số dòng ≤ 5, mỗi phép so vài µs.
     - **Sai** (không dòng nào khớp): `UPDATE password_reset_codes SET failed_attempts = failed_attempts + 1, revoked_at = IF(failed_attempts >= 5, UTC_TIMESTAMP(3), NULL) WHERE id IN (<các id vừa khoá>)`. Mọi mã còn hiệu lực cùng +1; mã nào đủ 5 thì bị huỷ, mã mới hơn (ít lần sai hơn) vẫn sống. Lưu ý: MySQL gán các cột trong `SET` **từ trái sang phải**, nên `failed_attempts` trong `IF` đã là giá trị mới. Viết `+ 1` ở đây là sai (huỷ mã ngay từ lần sai thứ 4). Cần test cho đúng ranh giới này. Transaction trả `invalid` và **COMMIT**: số lần sai phải được lưu, nên không ném lỗi bên trong callback.
     - **Đúng:**
       - `tx.user.update({ where: { id }, data: { passwordHash, tokenVersion: { increment: 1 } } })`
       - `revokeAllTokens(tx, id)`: token MCP (Q5)
       - `revokeUserSessions(tx, id, { reason: SessionRevokeReason.PASSWORD_CHANGED })`: **không** có `except` (BR-10)
       - `UPDATE password_reset_codes SET used_at = UTC_TIMESTAMP(3) WHERE id = <matchedId>`
       - `UPDATE … SET revoked_at = UTC_TIMESTAMP(3) WHERE user_id = ? AND id <> <matchedId> AND used_at IS NULL AND revoked_at IS NULL`: huỷ các mã còn lại (BR-03, BR-10). Từ QD-1 câu này **thật sự** đổi dòng khi người dùng đã bấm gửi lại.
       - Trả `ok`.
  4. Ngoài transaction: `invalid` → ném `invalidResetCode()`. `ok` → `hub.closeUserSessions(id)` rồi `notify({ kind: "PASSWORD_CHANGED", userId: id, changedAt })`.
  - **Không** reset bộ đếm đăng nhập sai (BR-10).
  - Câu `tokenVersion: { increment` làm test tĩnh `sessions.static.test.ts` tự kiểm file này. Thêm file vào danh sách `arrayContaining` của test.

### 2.3 Luồng xử lý

**Gửi mã:**

```mermaid
sequenceDiagram
    participant C as Client
    participant A as API
    participant J as Việc nền (setImmediate)
    participant D as MySQL
    participant M as Dispatcher email
    C->>A: POST /api/auth/forgot-password { email }
    A->>A: forgotPasswordLimiter (5/15 phút/IP)
    alt Vượt hạn mức
        A-->>C: 429 TOO_MANY_REQUESTS
    else Trong hạn mức
        A->>A: validate (strictObject, chuẩn hoá email)
        alt Sai dữ liệu
            A-->>C: 400 BAD_REQUEST
        else Hợp lệ
            A-->>C: 202 { data: { accepted: true } } (mọi email)
            A->>J: scheduleCodeRequest(email)
            J->>D: SELECT user theo email (không khoá)
            alt Không có / ngừng / demo
                J->>J: log skipped (không email, không mã)
            else Có tài khoản
                J->>D: BEGIN; SELECT users WHERE id=? FOR UPDATE
                J->>D: COUNT + MAX(created_at) mã trong 1 giờ
                alt ≥ 5 mã hoặc < 60 giây
                    J->>D: ROLLBACK; log skipped
                else Được tạo
                    J->>D: INSERT mã mới (HMAC), giữ nguyên mã cũ; COMMIT
                    J->>M: notify(PASSWORD_RESET_CODE, code trong bộ nhớ)
                    M->>M: nạp dữ liệu, kiểm mã còn hiệu lực, recipientGuard (security), gửi có thử lại
                end
            end
        end
    end
```

**Đặt lại mật khẩu:**

```mermaid
sequenceDiagram
    participant C as Client
    participant A as API
    participant D as MySQL
    C->>A: POST /api/auth/reset-password { email, code, newPassword, confirmPassword }
    A->>A: resetPasswordLimiter → validate
    alt 429 / 400 sai dữ liệu
        A-->>C: 429 TOO_MANY_REQUESTS / 400 BAD_REQUEST (không tính lần sai mã)
    else Hợp lệ
        A->>A: bcrypt.hash(newPassword)
        A->>D: SELECT user theo email
        alt Không có / ngừng / demo
            A->>A: so HMAC giả
            A-->>C: 400 INVALID_RESET_CODE
        else Có tài khoản
            A->>D: BEGIN; SELECT users WHERE id=? FOR UPDATE
            A->>D: SELECT mọi mã còn hiệu lực ... FOR UPDATE
            A->>A: timingSafeEqual với từng dòng (không dừng sớm)
            alt Không có mã / tài khoản vừa bị ngừng
                A->>D: ROLLBACK (sau so HMAC giả)
                A-->>C: 400 INVALID_RESET_CODE
            else Không khớp dòng nào
                A->>D: UPDATE mọi mã vừa khoá: failed_attempts+1 (đủ 5 → revoked_at); COMMIT
                A-->>C: 400 INVALID_RESET_CODE
            else Khớp một dòng
                A->>D: UPDATE users (password_hash, token_version+1)
                A->>D: UPDATE mcp_tokens SET revoked_at
                A->>D: UPDATE sessions SET revoked_at (PASSWORD_CHANGED)
                A->>D: UPDATE mã khớp SET used_at; UPDATE các mã còn lại SET revoked_at; COMMIT
                A->>A: hub.closeUserSessions; notify(PASSWORD_CHANGED)
                A-->>C: 204 + xoá cookie
            end
        end
    end
```

Request song song cùng mã đúng (AC-02.6): request thứ hai chờ ở `users FOR UPDATE`. Khi được chạy tiếp, nó không còn thấy mã nào hiệu lực (mã khớp có `used_at`, các mã khác có `revoked_at`) nên nhận `INVALID_RESET_CODE`. Hai request đúng với **hai mã khác nhau** của cùng tài khoản cũng vậy: request sau thấy mã của mình đã bị huỷ.

### 2.4 Băm mã (`passwordReset.code.ts`)
- `generateCode()`: `crypto.randomInt(0, 1_000_000).toString().padStart(6, "0")`.
- `hashCode(userId, code)`: `createHmac("sha256", env.PASSWORD_RESET_SECRET).update(\`pwreset:v1:${userId}:${code}\`).digest("hex")`, cho ra 64 ký tự hex.
- `verifyCode(userId, code, storedHex)`: `timingSafeEqual(Buffer.from(hashCode(...), "hex"), Buffer.from(storedHex, "hex"))`. Hai bên luôn dài 32 byte.
- `dummyVerify(code)`: tính `hashCode(0, code)` và so với `DUMMY_CODE_HASH` (32 byte ngẫu nhiên sinh khi khởi động). Kết quả bị bỏ.
- Vì sao không dùng bcrypt: xem ADR-0031. Tóm tắt: không gian 10^6 dò offline được dù dùng bcrypt; HMAC có bí mật thì không dò được.

### 2.5 Email (module `notifications`)
- **Hai sự kiện mới** trong `events.ts`:
  - `{ kind: "PASSWORD_RESET_CODE"; userId: number; codeId: number; code: string }`
  - `{ kind: "PASSWORD_CHANGED"; userId: number; changedAt: Date }`
  - `refOf` trả `user:<id>`. Không có mã trong ref, log hay Message-ID.
- **Hạn mức:** thay bảng `BY_ADMIN` bằng `QUOTA_OF: { [K in EmailKind]: "customer" | "admin" | "security" }`. `MailSource` đổi thành `{ accountId, quota }`.
  - `security` chỉ kiểm (c) định dạng, (a) `demo.local` khi production, và (d) hạn mức tổng `EMAIL_DAILY_LIMIT`. **Không** kiểm, **không** tính vào (b) 20 / người nhận và (e) 10 / tài khoản (BR-06, BR-11).
  - `admin` giữ hành vi cũ.
  - Hàng đợi 500 việc vẫn áp cho cả hai sự kiện mới.
- **Nhóm email:** `EMAIL_GROUP_OF` thêm nhóm `"security"` cho hai sự kiện. Nhóm này **không** có trong `OPTIONAL_GROUP_COLUMN` (bắt buộc) và **không** thêm vào `EMAIL_GROUPS`, danh sách mà tab Thông báo hiển thị (AC-04.3).
- **Nạp dữ liệu** (`email.load.ts`):
  - `PASSWORD_RESET_CODE`: đọc dòng mã theo `codeId` kèm `user { id, email, isActive }`. Mã không còn hiệu lực (đã dùng, bị huỷ, hết hạn) → `skip: "superseded"`. Từ QD-1 gửi mã mới không làm mã cũ thành `superseded`; thư của mã cũ đang chờ trong hàng đợi vẫn được gửi. Tài khoản ngừng → `skip: "not_found"`.
  - `PASSWORD_CHANGED`: đọc `user { id, email }`.
  - Recipient `prefs = null`.
- **Mẫu thư** (`templates/render.ts` + `types.ts`, có bản HTML và text, lời chào "Chào bạn,"):
  - Mã OTP: tiêu đề "Mã đặt lại mật khẩu", **không** chứa mã. Thân thư in mã 6 số rõ ràng, câu "Mã có hiệu lực 10 phút, đến HH:mm dd/MM/yyyy" (giờ VN, dùng `expires_at` của dòng mã), câu không chia sẻ mã, câu "Nếu bạn không yêu cầu…". **Không** có link nào chứa mã (BR-09).
  - Đã đổi mật khẩu: tiêu đề "Mật khẩu của bạn đã được thay đổi". Thân thư có thời điểm `dd/MM/yyyy HH:mm`, câu "Nếu không phải bạn, hãy dùng Quên mật khẩu để đặt lại ngay và liên hệ sân". Không có mật khẩu, mã hay link đăng nhập tự động (AC-04.1).
- **SMTP tắt:** `enqueue` vẫn bỏ qua im lặng như hiện nay, chỉ có một dòng log lúc khởi động. Dòng log `passwordReset.request result=created` của việc nền vẫn được ghi (xem TQ-4).

## 3. Database
- **Model mới `PasswordResetCode`**, `@@map("password_reset_codes")`:

| Cột (DB) | Prisma | Kiểu | Ghi chú |
| --- | --- | --- | --- |
| `id` | `id` | INT PK AUTO_INCREMENT | |
| `user_id` | `userId` | INT FK → `users.id`, `onDelete: Cascade` | |
| `code_hash` | `codeHash` | CHAR(64) | HMAC-SHA256 hex, không lưu bản rõ |
| `expires_at` | `expiresAt` | DATETIME(3) | `created_at + 10 phút` (UTC) |
| `failed_attempts` | `failedAttempts` | TINYINT UNSIGNED, mặc định 0 (`@db.UnsignedTinyInt`) | Lần sai thứ 5 → `revoked_at` |
| `used_at` | `usedAt` | DATETIME(3) NULL | Đặt lại thành công |
| `revoked_at` | `revokedAt` | DATETIME(3) NULL | Sai 5 lần, hoặc mã khác của tài khoản vừa đặt lại thành công |
| `created_at` | `createdAt` | DATETIME(3), mặc định `now()` | Dùng cho luật 60 giây, 5 mã / 1 giờ và dọn bảng |

- **Index:**
  - `@@index([userId, createdAt])`: dùng cho đếm 1 giờ, `MAX(created_at)`, tìm mã còn hiệu lực theo user, câu huỷ các mã còn lại khi đặt lại thành công.
  - `@@index([createdAt])`: dùng cho job dọn.
- `User` thêm quan hệ `passwordResetCodes PasswordResetCode[]`.
- Không đổi enum. Dùng lại `SessionRevokeReason.PASSWORD_CHANGED`.
- **Tên migration:** `password_reset_codes`. Thư mục dự kiến `2026121313xxxx_password_reset_codes`, đặt sau `20261213120000_user_sessions`.
- **Job dọn** (`passwordReset.maintenance.ts`, theo mẫu `sessions.maintenance.ts`): mỗi **30 phút** chạy `DELETE FROM password_reset_codes WHERE created_at < UTC_TIMESTAMP(3) - INTERVAL 24 HOUR LIMIT 1000` (lặp theo lô). Bắt đầu chạy trong `server.ts`, không chạy khi `NODE_ENV=test`. Luật "5 mã / 1 giờ" chỉ cần giữ 1 giờ, nhưng vẫn giữ 24 giờ (QD-1) để còn dấu vết điều tra khi có khiếu nại và không phải đổi job. Mã hết hạn sau 10 phút nên một dòng nằm trong DB tối đa khoảng 24 giờ 30 phút kể từ lúc tạo (BR-03).

```mermaid
erDiagram
    users ||--o{ password_reset_codes : "có mã đặt lại"
    users ||--o{ sessions : "đăng nhập"
    users ||--o{ mcp_tokens : "sở hữu"
    users {
        int id PK
        varchar email UK
        varchar password_hash
        enum role
        int token_version
        boolean is_active
    }
    password_reset_codes {
        int id PK
        int user_id FK
        char code_hash
        datetime expires_at
        tinyint failed_attempts
        datetime used_at
        datetime revoked_at
        datetime created_at
    }
    sessions {
        char id PK
        char public_id UK
        int user_id FK
        datetime expires_at
        datetime revoked_at
        enum revoke_reason
    }
    mcp_tokens {
        int id PK
        int user_id FK
        char token_hash UK
        datetime expires_at
        datetime revoked_at
    }
```

### Biến môi trường mới
- `PASSWORD_RESET_SECRET`: khoá HMAC cho mã OTP, ≥ 32 ký tự.
  - Dev / test: không đặt thì dùng hằng `DEV_PASSWORD_RESET_SECRET` (chứa `dev_only`, có trong `KNOWN_SECRETS`).
  - Production: **bắt buộc**, không được là chuỗi mẫu, không được trùng `JWT_SECRET` hay `CHECKIN_QR_SECRET`. Làm giống `CHECKIN_QR_SECRET` trong `envSchema.ts`.
  - Chỉ ghi vào `api/.env.example` (để trống, kèm câu lệnh sinh khoá). Thêm vào `web/playwright.config.ts` (secrets E2E) và job production-smoke trong `.github/workflows/ci.yml`.
- Không thêm biến nào khác. Hạn mức 60 giây, 5 mã, 10 phút, 5 lần sai là hằng số trong code.

## 4. Frontend

| Màn hình | Đường dẫn | Server / Client | API dùng | Ghi chú (SEO, trạng thái) |
| --- | --- | --- | --- | --- |
| Quên mật khẩu (mới, 2 bước) | `/forgot-password` | `page.tsx` là Server Component (chỉ có `metadata`), nội dung là Client `ForgotPasswordFlow` | `POST /api/auth/forgot-password`, `POST /api/auth/reset-password` | `title: "Quên mật khẩu"`, `robots: { index: false, follow: false }`, không vào sitemap, không chặn trong `robots.ts` (Q12). Không lấy dữ liệu nên không có skeleton hay trạng thái rỗng. Có trạng thái đang gửi ("Đang gửi…", khoá nút) và lỗi (banner `aria-live`, giữ dữ liệu đã nhập, gửi lại được). **Không** thuộc 5 màn hình chính cần Figma |
| Đăng nhập (sửa) | `/login` | như cũ | – | Thêm link "Quên mật khẩu?" dưới ô mật khẩu, chuyển email đang gõ qua bộ nhớ tạm. Hiện thông báo "Đã đặt lại mật khẩu…" và điền sẵn email sau khi đặt lại |
| Đổi mật khẩu (sửa) | `/account/password` | như cũ | – | Thêm link "Quên mật khẩu hiện tại?" → `/forgot-password` (BR-14) |
| Chính sách bảo mật (sửa) | `/chinh-sach-bao-mat` | như cũ | – | Thêm câu: dùng email để gửi mã đặt lại mật khẩu (BR-14) |

**Thành phần chính** (`web/src/features/auth/`):
- `components/forgot-password-flow.tsx`: giữ `step` (`"request"` | `"reset"`) và `email` **chỉ trong state**. Render `AuthShell` với `title` đổi theo bước ("Quên mật khẩu" hoặc "Nhập mã xác nhận"), nên mỗi bước đúng một `h1`. Ở bước 1, link "Tôi đã có mã" chuyển sang bước 2 mà không gọi API (Q13), nhưng email phải hợp lệ trước. Tải lại trang thì về bước 1 (AC-05.4).
- `components/request-code-form.tsx`: ô email (`TextField`, `inputMode="email"`), nút "Gửi mã".
- `components/reset-password-form.tsx`:
  - Hiện câu BR-05a.
  - Ô mã `OtpField`: một input, `inputMode="numeric"`, `autoComplete="one-time-code"`, `maxLength` đủ cho chuỗi dán có dấu cách. Khi `onChange` thì bỏ ký tự không phải số và cắt còn 6.
  - Hai ô `PasswordField` ("Mật khẩu mới", "Nhập lại mật khẩu mới"), dùng component có sẵn, đã có `aria-label` hiện / ẩn.
  - Câu báo trước "Đặt lại mật khẩu sẽ đăng xuất mọi thiết bị và thu hồi token ứng dụng AI".
  - Nút "Gửi lại mã" có đếm ngược 60 giây, nút bị khoá và hiện số giây còn lại. Link "Đổi email".
- `use-resend-countdown.ts`: đếm ngược dựa trên `Date.now()` lúc gửi (không phụ thuộc số lần tick), dọn timer khi unmount.
- `auth-flash.ts`: biến trong bộ nhớ của module, dạng `{ email?, notice? }`, đọc một lần rồi xoá. Dùng để chuyển email từ `/login` sang `/forgot-password` và thông báo, email từ `/forgot-password` về `/login` khi điều hướng phía client. **Không** dùng URL, `localStorage` hay `sessionStorage` (BR-15).
- `hooks.ts`:
  - `useRequestResetCode()`, `useResetPassword()` (TanStack Query `useMutation`).
  - Khi đặt lại thành công: `queryClient.setQueryData(["me"], null)` và `removeQueries` cho các truy vấn riêng tư, rồi `router.replace("/login")`.
- `errors.ts`:
  - `FORGOT_ERROR_MESSAGES = { TOO_MANY_REQUESTS: "Bạn thử quá nhiều lần. Vui lòng thử lại sau 15 phút" }`
  - `RESET_ERROR_MESSAGES = { INVALID_RESET_CODE: "Mã xác nhận không đúng hoặc đã hết hạn. Nếu đã nhập sai nhiều lần, vui lòng gửi mã mới", TOO_MANY_REQUESTS: "…15 phút" }`
  - Lỗi mạng và 5xx đi qua `getErrorMessage`. Câu AC-05.3 "Không kết nối được máy chủ, vui lòng thử lại" là câu riêng của trang này, ghi vào bảng của trang.
  - `INVALID_RESET_CODE` thì xoá ô mã, giữ mật khẩu, focus ô mã.
- `web/src/lib/validation/auth.ts`: thêm `resetCodeSchema` (câu "Mã xác nhận gồm 6 chữ số"), `forgotPasswordSchema`, `resetPasswordSchema`. Thêm ca vào `auth.parity.test.ts` để kiểm câu thông báo trùng với API.
- `web/src/lib/roles.ts`: thêm `"/forgot-password"` vào `AUTH_PAGES`, để `next` không chuyển người dùng về trang này sau khi đăng nhập.
- Người đã đăng nhập vẫn vào được `/forgot-password`, trang này không chuyển hướng (Q8).

## 5. Rủi ro và cách xử lý

| Rủi ro | Cách xử lý |
| --- | --- |
| Dò email đã đăng ký qua nội dung hoặc thời gian response | Gửi mã: trả 202 trước mọi truy vấn phụ thuộc tài khoản (ADR-0031). Đặt lại: cùng một mã lỗi cho mọi lý do, có so HMAC giả, bcrypt chạy ở mọi nhánh. Phần chênh lệch còn lại là vài ms truy vấn DB giữa nhánh có mã và nhánh không có mã; với 5 request / 15 phút / IP thì không đủ mẫu để đo. Chấp nhận |
| Đoán mã (10^6 khả năng) | Mỗi mã chịu tối đa 5 lần sai; một lần sai tính cho **mọi** mã còn hiệu lực nên nhiều mã cùng sống không cho thêm lượt đoán (5 lần sai liên tiếp huỷ hết các mã đang có). Tối đa 5 mã / 1 giờ → trần ≈ 25 / 10^6 mỗi giờ mỗi tài khoản (trước QD-1 là mỗi ngày); thêm 5 request đặt lại / 15 phút / IP, mã sống 10 phút. Mức tăng này là đánh đổi đã chấp nhận ở QD-1 để chống khoá khôi phục |
| Khoá khôi phục tài khoản (review bảo mật, mức Trung bình) – **đã xử lý** | Trước: kẻ xấu biết email, dùng nhiều IP gửi 5 yêu cầu là làm hết 5 mã / 24 giờ, mỗi lần gửi còn huỷ mã nạn nhân vừa nhận. Nay (QD-1): gửi mã mới không huỷ mã cũ; hạn mức 5 mã / 1 giờ nên bị chiếm lượt thì nạn nhân chờ tối đa 1 giờ, và mã nạn nhân đã nhận vẫn dùng được đến hết 10 phút |
| Kẻ xấu cố ý nhập sai 5 lần để huỷ mã của nạn nhân – **rủi ro còn lại, chấp nhận** | Kẻ xấu chỉ cần email, không cần biết mã. Bị chặn bởi rate limit đặt lại 5 / 15 phút / IP (phải dùng nhiều IP để làm liên tục). Nạn nhân bấm "Gửi lại mã" sau 60 giây là có mã mới (trong hạn 5 mã / giờ). Không tách đếm sai theo từng mã vì như vậy nhiều mã cùng sống sẽ nhân số lượt đoán |
| Lộ DB thì dò được mã | HMAC với `PASSWORD_RESET_SECRET`, bí mật này không nằm trong DB. Mã cũng chỉ sống 10 phút |
| Hai request đặt lại song song vượt số lần sai hoặc dùng mã 2 lần (kể cả hai mã khác nhau của cùng tài khoản) | Khoá `users` theo id rồi khoá mọi dòng mã còn hiệu lực `FOR UPDATE`. Ghi số lần sai bằng `failed_attempts + 1` trong transaction đang giữ khoá. Test song song bằng `Promise.all` (AC-02.6) |
| Hai request gửi mã song song cùng tạo mã | `users FOR UPDATE` xếp hàng chúng. Request thứ hai thấy `MAX(created_at)` < 60 giây nên dừng |
| Deadlock với ngừng tài khoản, đổi mật khẩu, đăng nhập | Thứ tự khoá `users → password_reset_codes → mcp_tokens → sessions`. Không khoá `users` bằng email không tồn tại (tránh gap lock với đăng ký) |
| Quên thu hồi phiên khi tăng `token_version` | Gọi `revokeUserSessions` trong cùng transaction. Test tĩnh có sẵn tự bắt lỗi này, và phải thêm file vào danh sách đã biết |
| Mã rõ lọt vào log, Sentry, response | Mã chỉ nằm trong sự kiện email trong bộ nhớ. `refOf` là `user:<id>`. Log dispatcher không có subject hay body. httpLogger không ghi body, Sentry đã xoá `request.data`. Thêm test: chạy luồng rồi quét log, không thấy chuỗi 6 số của mã |
| Tài khoản bị ngừng rồi mở lại trong 10 phút, mã cũ dùng lại được | Chấp nhận: chỉ kiểm `is_active` lúc đặt lại (AC-02.8). Không sửa `people.status.ts` |
| Kẻ xấu dùng nhiều IP làm cạn hạn mức email tổng 200 / ngày | Rủi ro đã được chấp nhận ở Q2. Từ QD-1 mỗi tài khoản tối đa 5 mã / giờ (≤ 120 / ngày), nên một email biết trước cũng đủ làm cạn hạn mức tổng nhanh hơn trước; vẫn bị rate limit 5 / 15 phút / IP. Khi chạm hạn mức tổng, có log cảnh báo 1 dòng / giờ (đã có) |
| Việc nền mất khi API khởi động lại, DB lỗi lúc tạo mã | Người dùng không nhận email và bấm "Gửi lại mã" sau 60 giây. Lỗi được log và báo Sentry. Chấp nhận như ADR-0014 |
| Múi giờ | Mọi so sánh thời gian dùng `UTC_TIMESTAMP(3)` trong SQL. Email format giờ VN bằng hàm có sẵn trong `vnFormat.ts` |
| Nhiều người chung IP (wifi quán) chặn nhau | Rủi ro đã được chấp nhận ở Q10 |
| E2E chạy `NODE_ENV=production`, SMTP tắt, không đọc được mã | Helper E2E tự tính HMAC bằng `PASSWORD_RESET_SECRET` của E2E rồi INSERT một dòng mã đã biết vào DB `*_e2e`. Không thêm endpoint test. Giữ số request mỗi route ≤ 4 trong mỗi lần chạy, vì limiter này không được nới |

## 6. Danh sách task

### Backend
- [ ] **BE-1** Thêm model `PasswordResetCode` + quan hệ `User.passwordResetCodes`. Migration `password_reset_codes`, chạy `prisma generate`.
- [ ] **BE-2** `envSchema.ts`: `PASSWORD_RESET_SECRET` (mặc định dev, kiểm production: bắt buộc, không phải chuỗi mẫu, không trùng `JWT_SECRET` / `CHECKIN_QR_SECRET`). Cập nhật `.env.example`, `web/playwright.config.ts`, job production-smoke trong `ci.yml`. Test `envSchema`.
- [ ] **BE-3** `auth/passwordReset.code.ts`: `generateCode`, `hashCode`, `verifyCode`, `dummyVerify`. Unit test: 6 số giữ số 0 ở đầu, cùng đầu vào cho cùng băm, khác `userId` cho khác băm, so sai độ dài không ném lỗi.
- [ ] **BE-4** `auth.schema.ts`: `resetCodeSchema`, `forgotPasswordSchema`, `resetPasswordSchema` (`strictObject`) + `RESET_MESSAGES.codeInvalid`. Test schema: trường lạ → lỗi; `"012 345"` → `"012345"`; các câu mật khẩu đúng `AUTH_MESSAGES`.
- [ ] **BE-5** `auth.rateLimit.ts`: `FORGOT_PASSWORD_LIMIT`, `RESET_PASSWORD_LIMIT` (5 / 15 phút, nới khi test) + limiter. `createAuthRouter` nhận `forgotLimiter` và `resetLimiter`. Test 429 bằng limiter nhỏ, kiểm hai bộ đếm riêng nhau.
- [ ] **BE-6** `notifications`:
  - Sự kiện `PASSWORD_RESET_CODE`, `PASSWORD_CHANGED`; `refOf` → `user:<id>`.
  - `QUOTA_OF` thay `BY_ADMIN`, recipientGuard có hạng `security`.
  - `EMAIL_GROUP_OF` thêm nhóm `security` (không vào `EMAIL_GROUPS`).
  - Loader + 2 mẫu thư HTML / text.
  - Test: guard không tính 20 / 10 nhưng tính hạn mức tổng; `demo.local` bị chặn khi production; tiêu đề không chứa mã; không có link chứa mã; tab Thông báo vẫn chỉ có 3 nhóm.
- [ ] **BE-7** `auth/passwordReset.jobs.ts`: `scheduleCodeRequest` (`setImmediate`, trần 100, log không email / mã), `drainPasswordResetJobs` (chỉ test). Service `requestResetCode(email)`: transaction `users FOR UPDATE`, luật 60 giây / 5 mã trong 1 giờ, **không** huỷ mã cũ (QD-1), INSERT, `notify` sau commit.
  - Test tích hợp: email có / không tồn tại / ngừng / demo → cùng 202, cùng body; chỉ trường hợp hợp lệ có thư trong `MemoryTransport`.
  - Gửi lại trong 60 giây thì không có mã mới và mã cũ vẫn dùng được; gửi lại sau 60 giây thì mã cũ **vẫn** còn hiệu lực; mã thứ 6 trong 1 giờ không được tạo.
  - Hai request song song chỉ tạo 1 mã.
  - Thư chứa đúng mã khớp băm trong DB.
- [ ] **BE-8** `auth/passwordReset.service.ts` `resetPassword`: bcrypt trước, transaction đúng mục 2.2, `revokeAllTokens` + `revokeUserSessions(PASSWORD_CHANGED)`, đóng SSE và `notify(PASSWORD_CHANGED)` sau commit. Thêm file vào danh sách của `sessions.static.test.ts`.
  - Test tích hợp: thành công thì đăng nhập được bằng mật khẩu mới, mật khẩu cũ bị 401, cả 3 cookie phiên cũ bị 401, token MCP bị thu hồi, mã có `used_at`.
  - Sai 5 lần thì mã bị huỷ, lần 6 dù đúng vẫn 400.
  - Có 2 mã còn hiệu lực: một lần sai tăng `failed_attempts` của cả hai; dùng mã cũ thành công thì mã mới bị huỷ (và ngược lại).
  - Lỗi mật khẩu (400 `BAD_REQUEST`) không tăng `failed_attempts`.
  - Mã hết hạn (chỉnh `expires_at`) → 400. Mã đã bị huỷ do mã khác đặt lại thành công → 400.
  - Tài khoản bị ngừng sau khi nhận mã → 400.
  - 2 request đúng song song (`Promise.all`) → một 204, một 400.
  - Email "đã đổi mật khẩu" được gửi. Mã không xuất hiện trong log.
- [ ] **BE-9** Controller + routes: `POST /forgot-password` trả 202 + `no-store`; `POST /reset-password` trả 204 + `clearAuthCookie`. Test HTTP cho thứ tự middleware (limiter trước validate).
- [ ] **BE-10** `passwordReset.maintenance.ts` (30 phút, xoá theo lô dòng quá 24 giờ) + đăng ký trong `server.ts`. Unit test giống test của sessions maintenance.
- [ ] **BE-11** Tài liệu API: thêm 2 route vào `src/docs/openapi.routes.ts`, rồi chạy `npm run openapi` (không sửa tay `openapi.json`). Collection Postman: thêm 2 request. `docs/api/README.md`: giới hạn BR-06, BR-07, cách thử bằng Mailpit. ADR-0031 chuyển sang "Chấp nhận" khi được duyệt.

### Frontend
- [ ] **FE-1** `lib/validation/auth.ts`: `resetCodeSchema`, `forgotPasswordSchema`, `resetPasswordSchema` (bỏ ký tự không phải số trong mã) + ca trong parity test với API.
- [ ] **FE-2** `features/auth`: `hooks.ts` (`useRequestResetCode`, `useResetPassword`, xoá cache `['me']` khi thành công), `errors.ts` (`FORGOT_ERROR_MESSAGES`, `RESET_ERROR_MESSAGES`), `auth-flash.ts` + unit test (đọc một lần, không chạm storage).
- [ ] **FE-3** `use-resend-countdown.ts` + test với fake timers (60 → 0, bắt đầu lại khi gửi lại).
- [ ] **FE-4** `request-code-form.tsx`, `reset-password-form.tsx` (`OtpField` một ô, dán `012-345` → `012345`, câu báo trước thu hồi phiên và token AI), `forgot-password-flow.tsx` (2 bước, `h1` đổi theo bước, "Tôi đã có mã", "Đổi email", "Gửi lại mã" + "Đã gửi lại mã nếu email đã đăng ký"). Test component cho các trạng thái đang gửi, lỗi, chuyển bước, chống gửi trùng.
- [ ] **FE-5** `app/forgot-password/page.tsx` (`metadata` title, `robots` noindex). `roles.ts` thêm vào `AUTH_PAGES`. Cập nhật `page-titles.test.ts` / sitemap test nếu cần (trang không có trong sitemap).
- [ ] **FE-6** `/login`: link "Quên mật khẩu?" chuyển email qua flash; đọc flash để hiện thông báo thành công và điền email. `/account/password`: link "Quên mật khẩu hiện tại?". Trang Chính sách bảo mật thêm câu về mã đặt lại.
- [ ] **FE-7** E2E (`web/e2e/forgot-password.spec.ts`): `/login` → `/forgot-password` → gửi mã → helper INSERT mã đã biết → đặt lại → `/login` có thông báo → đăng nhập bằng mật khẩu mới. Thêm ca mã sai. Kiểm 375px, đi hết luồng bằng bàn phím.

**Tổng: 11 task BE, 7 task FE.**

## 7. Câu hỏi kỹ thuật (cần chủ dự án quyết)
Nếu đồng ý tất cả, chỉ cần trả lời "đồng ý đề xuất TQ".

- [x] **TQ-1 – Mã lỗi khác BR-13.** BR-13 đề xuất `VALIDATION_ERROR` và `RATE_LIMITED`, nhưng code hiện có dùng `BAD_REQUEST` (middleware `validate`) và `TOO_MANY_REQUESTS` (`createRateLimiter`), và web đã map theo hai mã này. **Đề xuất:** giữ mã hiện có. Chỉ thêm mới `INVALID_RESET_CODE`. Sửa BR-13 cho khớp khi duyệt.
- [x] **TQ-2 – Bí mật băm mã.** **Đề xuất:** biến mới `PASSWORD_RESET_SECRET`, riêng như `CHECKIN_QR_SECRET` (ADR-0015). Lộ một khoá thì không kéo theo khoá khác. Phải đặt thêm một biến trên Railway. Phương án khác: dẫn xuất từ `JWT_SECRET` bằng HKDF (không thêm biến, nhưng hai mục đích dùng chung gốc bí mật).
- [x] **TQ-3 – Gửi mã trả 202 rồi xử lý nền (ADR-0031).** **Đề xuất:** chấp nhận. Đây là cách duy nhất làm thời gian phản hồi thật sự không phụ thuộc email có tồn tại hay không (BR-05c). Đánh đổi: DB lỗi lúc tạo mã thì người dùng vẫn thấy "đã gửi", phải bấm gửi lại. Phương án khác: xử lý xong mới trả response (đơn giản hơn, nhưng lộ vài chục ms).
- [x] **TQ-4 – Log khi tắt email (AC-01.6).** Hiện dispatcher không log từng việc khi thiếu `SMTP_HOST`, chỉ log một dòng lúc khởi động. **Đề xuất:** giữ nguyên dispatcher. AC-01.6 được đáp ứng bằng dòng log khởi động cộng dòng `passwordReset.request result=created` của việc nền. Phương án khác: dispatcher log `skipped reason=disabled` cho từng việc (đổi hành vi của mọi loại email).
- [x] **TQ-5 – Response đặt lại thành công.** **Đề xuất:** `204` + xoá cookie (cùng kiểu với `/logout`), không trả user vì không tự đăng nhập (Q3).
- [x] **TQ-6 – E2E đọc mã.** **Đề xuất:** helper E2E INSERT dòng mã đã biết vào DB `*_e2e` (tính HMAC bằng secret E2E). Không thêm endpoint hay cờ "lộ mã" nào vào API. Phương án khác: bật Mailpit trong E2E và đọc API Mailpit (thêm dịch vụ vào CI).

## 8. Quyết định kiến trúc
- [ADR-0031 – Mã OTP đặt lại mật khẩu: bảng `password_reset_codes`, băm HMAC-SHA256 và xử lý yêu cầu gửi mã sau response](../../adr/0031-otp-dat-lai-mat-khau-bam-hmac-va-xu-ly-sau-response.md). Trạng thái: Chấp nhận.
- Tuân theo ADR-0030 (mọi lần tăng `token_version` đều thu hồi `sessions` trong cùng transaction) và ADR-0014 (email gửi sau commit).
