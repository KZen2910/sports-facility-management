# Thiết kế: Quản lý nhân viên và khách hàng

- **Slug:** `people`
- **Trạng thái:** Đã duyệt 2026-11-24 (cùng requirements.md; Q1–Q11 và TL-1..TL-11 chốt theo đề xuất mặc định). Cập nhật 2026-11-24 theo Q-QA-01..07 của QA (đã chốt) + 2 điểm TC-008 / TC-056 – xem mục 9
- **Yêu cầu:** [requirements.md](requirements.md) – thiết kế theo **đề xuất mặc định Q1–Q11** (đã chốt); chỗ phụ thuộc ghi `[Qn]`
- **Google Doc:** KHÔNG DÙNG
- **Giao diện:** không có màn hình chính (không Figma); dựng thẳng bằng shadcn/ui theo mục 4
- **ADR mới:** [ADR-0012](../../adr/0012-trang-thai-tai-khoan-va-thu-tu-khoa-khi-ngung-khach.md)

## 1. Tóm tắt giải pháp

Module API mới `people` với hai router `/api/admin/staff` và `/api/admin/customers` (chỉ `ADMIN`, `no-store`, demo chặn mọi thao tác ghi, một bộ đếm ghi chung 30 / 15 phút / tài khoản). Thêm cột `users.is_active`; ngừng hoạt động = **một câu `UPDATE` có điều kiện** đặt `is_active = false` **và** tăng `token_version` (mọi phiên chết ở request kế tiếp – ADR-0008), đăng nhập kiểm trạng thái sau bcrypt, `requireAuth` kiểm thêm cột này trong cùng câu đọc, câu khoá `users` của đặt sân / đặt chuỗi từ chối khách vừa bị ngừng. Ngừng khách kèm huỷ đơn sắp tới chạy trong **một transaction khoá `users` rồi `UPDATE bookings` theo khoá chính** – đúng thứ tự khoá toàn hệ thống `courts → venues / sports → users → bookings` (ADR-0012). Mật khẩu tạm do máy chủ sinh bằng `crypto.randomInt`, trả đúng một lần. Danh sách khách lấy số liệu bằng số câu SQL cố định (không N+1). `GET /api/admin/bookings` thêm bộ lọc `customerId` `[Q8]`.

## 2. API

| Method | Đường dẫn | Quyền | Mô tả | US |
| --- | --- | --- | --- | --- |
| GET | `/api/admin/staff` | ADMIN | Danh sách nhân viên (tìm, lọc trạng thái / cụm, 20 / trang) | US-01 |
| POST | `/api/admin/staff` | ADMIN, không demo, limiter ghi | Tạo nhân viên + gán cụm, trả mật khẩu tạm một lần | US-02 |
| PUT | `/api/admin/staff/:id/venues` | ADMIN, không demo, limiter ghi | Thay toàn bộ danh sách cụm được gán | US-03 |
| POST | `/api/admin/staff/:id/reset-password` | ADMIN, không demo, limiter ghi | Sinh mật khẩu tạm mới, thu hồi mọi phiên `[Q2]` | US-04 |
| PATCH | `/api/admin/staff/:id/status` | ADMIN, không demo, limiter ghi | Ngừng / mở lại nhân viên | US-07 |
| GET | `/api/admin/customers` | ADMIN | Danh sách khách + số liệu (tìm, lọc, sắp, 20 / trang) | US-05 |
| GET | `/api/admin/customers/:id` | ADMIN | Chi tiết khách + số liệu + 5 đơn gần nhất | US-06 |
| PATCH | `/api/admin/customers/:id/status` | ADMIN, không demo, limiter ghi | Ngừng (tuỳ chọn huỷ đơn sắp tới) / mở lại khách `[Q6]` | US-07 |
| GET | `/api/admin/bookings` (sửa) | ADMIN | Thêm query `customerId` `[Q8]` | US-06 |
| POST | `/api/auth/login` (sửa) | công khai | Đúng mật khẩu + tài khoản ngừng → 403 `ACCOUNT_DISABLED` `[Q4]` | US-07 |

Không có route đổi vai trò, xoá tài khoản, đặt lại mật khẩu khách `[Q2]`. Danh sách nhân viên đang hoạt động cho bước 11: dùng `GET /api/admin/staff?status=ACTIVE` hoặc thêm `GET /api/admin/staff/options` **ở bước 11** (TL-4).

### 2.1 Router và thứ tự middleware (`api/src/modules/people/people.routes.ts`)

```
router.use(noStore, requireAuth, requireRole(ADMIN))          // như admin-bookings: noStore ĐẦU TIÊN
GET  …                       → validate(query|params) → controller
POST/PUT/PATCH (ghi)         → demoReadonly → writeLimiter → validate(params) → validate(body) → controller
```

- `demoReadonly`: tách `createDemoReadonlyGuard` từ `me.demo.ts` sang `lib/demoGuard.ts`, thêm tham số câu thông báo; ở đây dùng "Tài khoản demo không được thực hiện thao tác này" → 403 `DEMO_ACCOUNT_READONLY` với **mọi** tài khoản đích, kể cả seed `[Q9]`. Đặt trước limiter (403 không tốn lượt) và trước validate (không lộ schema, không dò được email đã có).
- `writeLimiter` (`people.rateLimit.ts`): 30 / 15 phút, khoá `admin-people:user:<id>`, **một instance dùng chung** cho 5 route ghi, đếm mọi kết quả `[Q10]`; test → 1000; nhận qua tham số `createPeopleRouters({ writeLimiter })` để test 429.
- Gắn ở `app.ts`: `app.use("/api/admin/staff", adminStaffRouter)`, `app.use("/api/admin/customers", adminCustomerRouter)`. Không đụng `/api/staff` (lịch nhân viên).

### 2.2 Schema Zod (`people.schema.ts`)

**Body: `z.strictObject`** – trường lạ (`role`, `tokenVersion`, `passwordHash`, `isActive` ở route tạo…) → 400 `BAD_REQUEST`, `details[].message` "Dữ liệu có trường không được phép" (AC-02.5, BR-02). Khác các module trước (strip) vì yêu cầu ghi rõ 400. **Query giữ `z.object`** như admin-bookings.

| Schema | Trường | Quy tắc |
| --- | --- | --- |
| `idParamSchema` | `id` | `positiveIntId` (dùng lại `lib/commonSchemas`) |
| `staffListQuery` | `q?` | dùng lại `searchSchema` của admin-bookings (collapseText, 2–100) – chuyển sang `lib/commonSchemas` để dùng chung |
| | `status?` | `"ACTIVE" \| "INACTIVE"`; thiếu = tất cả |
| | `venueId?` | `positiveIntId` |
| | `page` | dùng lại `pageSchema` (1..1000, mặc định 1) – cũng chuyển sang `lib/commonSchemas` |
| `customerListQuery` | `q?`, `status?`, `page` | như trên |
| | `sort` | `"created_desc" \| "name_asc" \| "upcoming_desc"`, mặc định `created_desc` |
| `createStaffBody` | `name` | `nameSchema` (auth) |
| | `email` | `emailSchema` (auth – trim, chữ thường; export ra từ `auth.schema.ts`) |
| | `phone?` | `phoneSchema` (auth – chuẩn hoá `+84`, dấu cách) |
| | `venueIds` | mảng `positiveIntId`, 0..50 phần tử, không trùng ("Danh sách cụm sân bị trùng"), mặc định `[]` |
| `assignVenuesBody` | `venueIds` | như trên, **bắt buộc** (mảng rỗng = gỡ hết) |
| `staffStatusBody` | `isActive` | `z.boolean()` (chỉ boolean thật, như `statusSchema`) |
| `customerStatusBody` | `isActive` | boolean |
| | `cancelUpcoming?` | boolean, mặc định `false` |
| | `reason?` | dùng lại `reasonSchema` admin-bookings (5–300, chuẩn hoá) |
| | refine | `cancelUpcoming = true` → bắt buộc `reason` (path `reason`, "Lý do huỷ cần từ 5 đến 300 ký tự") – kể cả khi khách đã về 0 đơn sắp tới [Q-QA-02]; `isActive = true` mà có `cancelUpcoming = true` → 400 (path `cancelUpcoming`, "Chỉ huỷ đơn khi ngừng hoạt động") |
| | `reason` thừa [Q-QA-03] | Có `reason` mà `cancelUpcoming` không phải `true` (ngừng không huỷ, hoặc mở lại) → **không lỗi, bỏ qua**: service không đọc, không lưu, không đổi đơn. `reason` vẫn đi qua `reasonSchema` như mọi trường (sai định dạng, ví dụ 3 ký tự → 400 như thường). Web không gửi `reason` khi chưa chọn huỷ |

Web dùng **cùng** quy tắc ở `web/src/lib/validation/people.ts` + test parity (như `admin-bookings.parity.test.ts`).

### 2.3 `GET /api/admin/staff` (US-01)

- **Lọc:** `role = 'STAFF'`; `status` → `is_active`; `venueId` → `staffVenues: { some: { venueId } }`; `q` → `OR(name LIKE, email LIKE, phone LIKE digits)` dùng `customerSearch(q)` của admin-bookings (chuẩn hoá SĐT, `escapeLike`). Người xem demo: email / SĐT chỉ khớp tài khoản seed, họ tên khớp mọi người (như admin-bookings BR-15).
- **Sắp:** `name ASC, id ASC` (BR-09). Trang vượt → `data: []` (không kẹp, như admin-bookings).
- **`meta` phân trang (chung cho 2.3 và 2.9) [TC-008]:** `page` = trang đã gửi (không kẹp), `pageSize` 20, `totalPages = Math.ceil(total / pageSize)` → danh sách rỗng trả **`total 0`, `totalPages 0`, `page 1`** – giống `admin-bookings` (`Math.ceil`) và `lib/pagination.clampPage` của my-bookings / browse (đều 0 khi rỗng). Web: `totalPages 0` → không hiện phân trang.
- **Câu SQL (cố định):** `loadDemoViewer` (0 câu khi biến rỗng) + `count` + `findMany` có `include staffVenues.venue` (Prisma sinh 1 câu phụ `IN (…)`) = 3–4 câu.
- **200:**
```json
{ "data": [ { "id": 7, "name": "Trần Bình", "email": "binh@gmail.com", "phone": "0912345678",
    "isActive": true, "createdAt": "2026-11-24T03:00:00.000Z", "contactMasked": false,
    "venues": [ { "id": 2, "name": "Cụm ABC", "isActive": true } ] } ],
  "meta": { "page": 1, "pageSize": 20, "total": 25, "totalPages": 2 } }
```
`venues` sắp theo tên. Không bao giờ trả `passwordHash`, `tokenVersion`, `role`.
- **Lỗi:** 400 `BAD_REQUEST` (query sai), 401, 403 `FORBIDDEN`.

### 2.4 `POST /api/admin/staff` (US-02)

1. Ngoài transaction: `tempPassword = generateTempPassword()`; `hash = bcrypt.hash(tempPassword, BCRYPT_ROUNDS)` (không giữ khoá trong lúc băm).
2. `withDeadlockRetry` + `prisma.$transaction(LOCKING_TX_OPTIONS)`:
   - câu 1 (nếu `venueIds` không rỗng): `SELECT id, is_active FROM venues WHERE id IN (…) ORDER BY id FOR SHARE` → thiếu id → 404 `VENUE_NOT_FOUND`; có cụm ngừng → 422 `VENUE_INACTIVE`.
   - `INSERT users (role = 'STAFF' cố định, is_active = true, token_version = 0)`; email trùng (P2002 `users_email_key`) → 409 `EMAIL_TAKEN` "Email này đã được sử dụng" – **không** đọc trước rồi mới tạo (giống `register`), không đổi vai trò tài khoản có sẵn `[Q3]`.
   - `createMany staff_venues`.
3. **201** `{ data: { staff: StaffItem, temporaryPassword: "Xk7mPq2rTn4w" } }`, `Cache-Control: no-store`.

Thứ tự khoá `venues (S) → users (dòng mới) → staff_venues`: khớp thứ tự chung; `INSERT staff_venues` kiểm khoá ngoại lấy khoá S trên `venues` / `users` đã giữ sẵn. Quản lý ngừng cụm cùng lúc: hoặc chờ commit (cụm được gán rồi mới ngừng – hợp lệ, BR-05) hoặc commit trước → 422.

| HTTP | `error.code` | Khi nào | Thông báo |
| --- | --- | --- | --- |
| 400 | `BAD_REQUEST` | Dữ liệu sai, trường lạ | theo trường (câu của auth BR-01/02/04) |
| 403 | `DEMO_ACCOUNT_READONLY` | Quản lý demo | "Tài khoản demo không được thực hiện thao tác này" |
| 404 | `VENUE_NOT_FOUND` | Có mã cụm không tồn tại | "Không tìm thấy cụm sân" |
| 409 | `EMAIL_TAKEN` | Email đã thuộc bất kỳ tài khoản nào | "Email này đã được sử dụng" |
| 422 | `VENUE_INACTIVE` | Có cụm đang ngừng hoạt động | "Cụm sân đã ngừng hoạt động, không gán thêm được" |
| 429 | `TOO_MANY_REQUESTS` | Quá 30 / 15 phút | "Bạn thao tác quá nhanh, vui lòng thử lại sau" |
| 503 | `SERVER_BUSY` | Chờ khoá quá lâu | câu chung |

### 2.5 Mật khẩu tạm (`people/tempPassword.ts`, hàm thuần + test)

- Bảng ký tự 57 ký tự: `ABCDEFGHJKLMNPQRSTUVWXYZ` (bỏ `I`, `O`) + `abcdefghijkmnopqrstuvwxyz` (bỏ `l`) + `23456789` (bỏ `0`, `1`) `[Q1]`.
- 12 ký tự: 1 chữ hoa + 1 chữ thường + 1 chữ số bắt buộc, 9 ký tự từ cả bảng, rồi xáo Fisher–Yates; **mọi lựa chọn ngẫu nhiên dùng `crypto.randomInt`** (không `Math.random`, không lệch modulo). ≈ 70 bit. Thoả `newPasswordSchema` (test chạy 1000 lần).
- Không log (không `console.*` trong module, errorHandler không log body response); không lưu bản gốc; không gửi email. Chỉ có trong response 201 / 200 có `no-store`.

### 2.6 `PUT /api/admin/staff/:id/venues` (US-03)

Body `{ venueIds: number[] }` – danh sách **cuối cùng** (thêm / gỡ cùng lúc, BR-05). Transaction `withDeadlockRetry`:

1. `SELECT id, is_active FROM venues WHERE id IN (venueIds) ORDER BY id FOR SHARE` → thiếu → 404 `VENUE_NOT_FOUND`.
2. `SELECT id FROM users WHERE id = ? AND role = 'STAFF' FOR UPDATE` → không có → 404 `STAFF_NOT_FOUND` "Không tìm thấy nhân viên" (khách, quản lý, không tồn tại – cùng body, AC-03.4). Khoá này **xếp hàng hai Quản lý gán cùng một nhân viên** → người sau thắng trên cả danh sách (TL-2).
3. Đọc thường `staff_venues` hiện có (snapshot tạo sau hai khoá). `toAdd = new − current`, `toRemove = current − new`. Cụm trong `toAdd` đang ngừng → 422 `VENUE_INACTIVE`; cụm ngừng **đã gán** được giữ hoặc gỡ `[Q5]`.
4. `DELETE FROM staff_venues WHERE user_id = ? AND venue_id IN (toRemove)` (khoá chính) + `createMany(toAdd)`.
5. **200** `{ data: StaffItem }`.

Không đụng `bookings`, không thu hồi phiên; nhân viên thấy thay đổi ở request kế tiếp vì `venueScopeWhere` đọc DB mỗi request (ADR-0011). Check-in đang chạy không chờ (check-in không khoá `staff_venues` / `users`). Gán cho nhân viên đang ngừng hoạt động: cho phép (gán giữ nguyên khi ngừng – BR-05).

Lỗi: 400, 403 demo, 404 `STAFF_NOT_FOUND` / `VENUE_NOT_FOUND`, 422 `VENUE_INACTIVE`, 429, 503.

### 2.7 `POST /api/admin/staff/:id/reset-password` (US-04, `[Q2]`)

Không body (body có trường → 400, `strictObject({})` qua preprocess như `cancelBodySchema`). `hash` ngoài khoá, rồi **một câu**:

```sql
UPDATE users SET password_hash = ?, token_version = token_version + 1, updated_at = ?
WHERE id = ? AND role = 'STAFF'
```
0 dòng → 404 `STAFF_NOT_FOUND`. Tăng `token_version` cùng câu ghi mật khẩu (ADR-0008 bổ sung 2026-11-15). Cho phép với nhân viên đang ngừng (TL-1). **200** `{ data: { id, temporaryPassword } }`, no-store.

### 2.8 `PATCH /api/admin/staff/:id/status` (US-07)

Một câu, autocommit, ghi có điều kiện (ADR-0012):

```sql
-- ngừng
UPDATE users SET is_active = false, token_version = token_version + 1 WHERE id = ? AND role = 'STAFF' AND is_active = true
-- mở lại (không tăng token_version, không đổi mật khẩu)
UPDATE users SET is_active = true WHERE id = ? AND role = 'STAFF' AND is_active = false
```
0 dòng → đọc `SELECT role, is_active … WHERE id = ?`: không có / không phải STAFF → 404 `STAFF_NOT_FOUND`; trạng thái đã đúng giá trị muốn đặt → 409 `ACCOUNT_STATUS_CHANGED` "Trạng thái tài khoản đã thay đổi, vui lòng tải lại" (AC-07.5). **200** `{ data: StaffItem }`. Gán cụm, lịch sử check-in giữ nguyên.

### 2.9 `GET /api/admin/customers` (US-05)

Một bộ lọc dùng chung cho cả 3 kiểu sắp: hàm `customerFilterSql(query, viewer): Prisma.Sql` (role, `is_active`, `q` – cùng quy tắc 2.3) → dùng `$queryRaw` cho đếm và trang (sắp theo số đơn sắp tới cần JOIN bảng tổng hợp, Prisma `findMany` không làm được; một nguồn điều kiện để không lệch).

| # | Câu | Index dự kiến (EXPLAIN) |
| --- | --- | --- |
| 0 | `loadDemoViewer` (chỉ khi `DEMO_READONLY_EMAILS` có giá trị) | `users_email_key` |
| 1 | `SELECT COUNT(*) FROM users u WHERE <filter>` | `ref` trên `users_role_created_at_idx` (role = const) |
| 2a | `created_desc`: `SELECT u.id, u.name, u.email, u.phone, u.is_active, u.created_at FROM users u WHERE <filter> ORDER BY u.created_at DESC, u.id DESC LIMIT 20 OFFSET ?` | `ref` `users_role_created_at_idx`, **không filesort** (đọc ngược index) |
| 2b | `name_asc`: như trên `ORDER BY u.name, u.id` | `ref` `users_role_name_idx`, không filesort |
| 2c | `upcoming_desc`: `… FROM users u LEFT JOIN (SELECT user_id, COUNT(*) n FROM bookings WHERE status IN ('PENDING','CONFIRMED') AND start_at > ? GROUP BY user_id) x ON x.user_id = u.id WHERE <filter> ORDER BY COALESCE(x.n,0) DESC, u.id ASC LIMIT 20 OFFSET ?` | bảng dẫn xuất: `range` trên `bookings_start_at_idx` (chỉ đơn tương lai – tập có trần ≤ 46 / khách); `users` `ref` role; `Using temporary; Using filesort` – chấp nhận |
| 3 | Số liệu của ≤ 20 khách trên trang: `SELECT user_id, SUM(status <> 'CANCELLED') booked, SUM(status IN ('PENDING','CONFIRMED') AND start_at > ?) upcoming, MAX(CASE WHEN status = 'CHECKED_IN' AND start_at <= ? THEN start_at END) last_played FROM bookings WHERE user_id IN (…) GROUP BY user_id` [Q-QA-06] | `range` trên `bookings_user_id_start_at_idx` (không đổi so với bản trước: chỉ đổi biểu thức trong `CASE`, cùng tập dòng đọc, `status` lấy từ dòng dữ liệu, không thêm index) |

Tổng **3 câu** (+1 demo), không phụ thuộc số dòng. Câu 1 và 2 chạy song song. `q` dạng `%…%` không dùng được index → quét các dòng `role = 'CUSTOMER'`; chấp nhận ở bản 1 (vài nghìn khách), ghi rủi ro.

- **Số liệu (BR-10, sửa theo Q-QA-06):** `bookedCount` = đơn không `CANCELLED`; `upcomingCount` = `PENDING` / `CONFIRMED` và `start_at > now` (**cùng tập** với huỷ khi ngừng khách → hộp xác nhận "Khách có 6 đơn sắp tới" khớp `cancelledCount`); `lastPlayedAt` = `start_at` lớn nhất ≤ now của đơn **`CHECKED_IN`** (khách thực sự đến chơi; `PENDING` / `CONFIRMED` đã qua mà không check-in không tính; null nếu chưa). Đơn check-in sớm (`start_at > now`) chưa tính vào `lastPlayedAt` cho tới giờ bắt đầu. Nhãn cột giữ "Ngày chơi gần nhất". Không có tổng chi tiêu `[Q7]`.
- **200:** `{ data: [ { id, name, email, phone, isActive, createdAt, contactMasked, stats: { bookedCount, upcomingCount, lastPlayedAt } } ], meta: { page, pageSize, total, totalPages, sort, serverTime } }`. Demo: che email / SĐT khách không phải seed bằng `maskEmail` / `maskPhone`.

### 2.10 `GET /api/admin/customers/:id` (US-06)

1. `findFirst({ id, role: 'CUSTOMER' })` → không có → 404 `CUSTOMER_NOT_FOUND` "Không tìm thấy khách hàng" (nhân viên / quản lý / không tồn tại cùng body).
2. Song song (4 câu cố định): số liệu như 2.9 câu 3 cho 1 khách + `cancelledCount`; số chuỗi đang hoạt động (cùng định nghĩa trần 3 chuỗi ADR-0010: `COUNT(DISTINCT recurring_id)` các buổi `HOLDING_STATUSES` có `end_at > now`); 5 đơn gần nhất `ORDER BY start_at DESC, id DESC LIMIT 5` (index `user_id, start_at`, mọi trạng thái); `loadDemoViewer`.
3. **200** `{ data: { id, name, email, phone, isActive, createdAt, contactMasked, stats: { bookedCount, upcomingCount, pastCount, cancelledCount, activeSeriesCount, lastPlayedAt }, recentBookings: AdminBookingItem[] } , meta: { serverTime } }`. `recentBookings` dùng lại `adminBookingSelect` / `toAdminBookingItem` (ngày VN, giờ, cụm – sân, tiền chuỗi Decimal, trạng thái). **`pastCount = bookedCount − upcomingCount`** [Q-QA-01] (mọi đơn không huỷ và không còn "sắp tới" – gồm cả `CHECKED_IN` sớm có `start_at > now`), tính ở service từ câu số liệu, không thêm câu SQL; nhờ vậy `upcomingCount + pastCount = bookedCount` luôn đúng. `cancelledCount` = đơn `CANCELLED`; `lastPlayedAt` như 2.9.

### 2.11 `PATCH /api/admin/customers/:id/status` (US-07, BR-14, `[Q6]`)

- **Response 200 luôn cùng hình dạng** `{ data: { customer: CustomerItem, cancelledCount: number } }` cho **mọi** nhánh [TC-056]: ngừng không huỷ và mở lại → `cancelledCount: 0`. Web dựa vào `cancelledCount > 0` để chọn câu toast.
- `isActive: true` → câu mở lại như 2.8 (role `CUSTOMER`). Đơn đã huỷ không khôi phục. `reason` nếu có → bỏ qua [Q-QA-03].
- `isActive: false, cancelUpcoming: false` (hoặc thiếu) → câu ngừng như 2.8 (role `CUSTOMER`), autocommit; `cancelledCount: 0`; `reason` nếu có → bỏ qua, không lưu [Q-QA-03].
- `isActive: false, cancelUpcoming: true` → transaction (sơ đồ dưới), `withDeadlockRetry`, `LOCKING_TX_OPTIONS`:
  1. **Câu 1 – khoá + ghi `users`:** `UPDATE users SET is_active = false, token_version = token_version + 1 WHERE id = ? AND role = 'CUSTOMER' AND is_active = true`. 0 dòng → rollback, phân loại như 2.8 (404 / 409).
  2. **Câu 2 – đọc thường** id đơn: `SELECT id FROM bookings WHERE user_id = ? AND status IN ('PENDING','CONFIRMED') AND start_at > ?` (snapshot tạo ở đây, **sau** khoá `users` → thấy mọi đơn đã commit; đơn mới của khách không thể chen vì cần khoá `users` – xem 3.3).
  3. **Câu 3:** `UPDATE bookings SET status='CANCELLED', cancelled_at=?, cancelled_by='ADMIN', cancel_reason=?, cancelled_by_id=? WHERE id IN (…) AND user_id = ? AND status IN ('PENDING','CONFIRMED') AND start_at > ?` – theo **khoá chính** (≤ 10 + 3 × 12 = 46 dòng), điều kiện lấy từ `cancelRuleOf({ kind: 'ADMIN', … })` (một nguồn với huỷ hộ). Đơn vừa check-in / vừa bị khách huỷ giữa câu 2 và 3 tự bị loại. Bỏ qua khi danh sách rỗng.
  4. Commit. **200** `{ data: { customer: CustomerItem, cancelledCount } }` → web báo "Đã ngừng hoạt động tài khoản và huỷ 6 đơn". `cancelledCount` = số dòng câu 3 thực sự đổi (affected rows), không phải số id ở câu 2.
  - **0 đơn sắp tới** (khách tự huỷ / đơn bắt đầu giữa lúc mở hộp và lúc bấm) [Q-QA-02]: không lỗi – vẫn ngừng tài khoản, bỏ câu 3, **200 `cancelledCount: 0`**; `reason` vẫn bắt buộc theo schema. Web báo "Đã ngừng hoạt động tài khoản" (không ghi "huỷ 0 đơn").
- Thêm hàm `cancelUpcomingOfCustomerAsAdmin(tx, { customerId, adminId, reason, now })` trong `bookings/booking.cancel.service.ts` (lõi huỷ ở một chỗ). Không gửi email, không hoàn tiền.

| HTTP | `error.code` | Khi nào | Thông báo |
| --- | --- | --- | --- |
| 400 | `BAD_REQUEST` | `isActive` không phải boolean, thiếu / sai lý do khi `cancelUpcoming`, trường lạ | theo trường |
| 403 | `DEMO_ACCOUNT_READONLY` | Quản lý demo (kể cả với tài khoản seed) | "Tài khoản demo không được thực hiện thao tác này" |
| 404 | `CUSTOMER_NOT_FOUND` / `STAFF_NOT_FOUND` | Không tồn tại / sai vai trò / là Quản lý (BR-07) | "Không tìm thấy khách hàng" / "Không tìm thấy nhân viên" |
| 409 | `ACCOUNT_STATUS_CHANGED` | Đã ngừng / đã mở trước đó (hai Quản lý bấm cùng lúc) | "Trạng thái tài khoản đã thay đổi, vui lòng tải lại" |
| 429 | `TOO_MANY_REQUESTS` | Quá 30 / 15 phút | "Bạn thao tác quá nhanh, vui lòng thử lại sau" |
| 503 | `SERVER_BUSY` | Chờ khoá > 5 s | câu chung |

```mermaid
sequenceDiagram
    participant C as Web (Quản lý)
    participant A as API
    participant D as MySQL
    C->>A: PATCH /api/admin/customers/12/status {isActive:false, cancelUpcoming:true, reason}
    A->>A: requireAuth → ADMIN → demo guard → limiter → validate
    A->>D: BEGIN
    A->>D: UPDATE users SET is_active=false, token_version=token_version+1 WHERE id=12 AND role='CUSTOMER' AND is_active=true
    Note over D: Khoá X dòng users(12). Đặt sân của khách 12 đang chạy (giữ courts + users) → câu này chờ nó commit
    alt 0 dòng
        A->>D: ROLLBACK; SELECT role, is_active WHERE id=12
        A-->>C: 404 CUSTOMER_NOT_FOUND / 409 ACCOUNT_STATUS_CHANGED
    else 1 dòng
        A->>D: SELECT id FROM bookings WHERE user_id=12 AND status IN (PENDING,CONFIRMED) AND start_at > now (đọc thường)
        A->>D: UPDATE bookings SET status='CANCELLED',… WHERE id IN (…) AND user_id=12 AND status IN (…) AND start_at > now
        A->>D: COMMIT
        A-->>C: 200 { customer, cancelledCount }
    end
    Note over A,D: Request kế tiếp của khách 12: requireAuth thấy tv lệch / is_active=false → 401 SESSION_EXPIRED
```

### 2.12 Đăng nhập, `requireAuth`, đặt sân (sửa module có sẵn)

- **`auth.service.login`:** đọc thêm `isActive`; vẫn bcrypt đúng 1 lần; `!user || !matches` → 401 `INVALID_CREDENTIALS` (sai mật khẩu không lộ trạng thái); đúng mật khẩu mà `!isActive` → **403 `ACCOUNT_DISABLED`** "Tài khoản đã bị ngừng hoạt động. Vui lòng liên hệ quản lý sân", không đặt cookie `[Q4]`. `loginLimiter` (`skipSuccessfulRequests`) tự đếm 403 là lần thất bại → khớp Q4, không cần sửa limiter (thêm test).
- **`requireAuth`:** vẫn **một** câu, thêm cột `isActive`; `!isActive` → 401 `SESSION_EXPIRED`. Về lý thuyết `token_version` đã đủ (ngừng luôn tăng `tv`; login không cấp phiên mới) – kiểm thêm là phòng thủ chiều sâu, không tốn câu SQL, chặn được đường ghi sau này quên tăng `tv` (sửa tay DB, seed) (TL-5).
- **Đặt sân / đặt chuỗi:** câu khoá khách `SELECT id FROM users WHERE id = ? FOR UPDATE` → `SELECT id, is_active …`; không có dòng **hoặc** `is_active = false` → 401 `SESSION_EXPIRED` (cùng nhánh T-4 đã có). Đây là chỗ bịt khe "khách đã qua `requireAuth` thì bị ngừng" (3.3). Sửa ở `booking.service.ts` và `recurring.service.ts` (một hàm dùng chung `lockActiveCustomer(tx, userId)`).
- `GET /api/auth/me`, `PATCH /api/me`… không sửa: đã qua `requireAuth`.

### 2.13 Sửa `GET /api/admin/bookings` – `customerId` `[Q8]`

- Schema: `customerId: positiveIntId.optional()`.
- `buildWhere`: ưu tiên `id` > `recurringId` / `customerId` > khoảng ngày. Có `customerId` → `where.userId = customerId`, **bỏ khoảng ngày** (meta `from`/`to` = null) như `recurringId`; vẫn kết hợp `venueId`, `status`, `q`, `sort`.
- **Có cả `customerId` và `recurringId`** [Q-QA-04]: kết hợp **AND** (`userId = customerId AND recurringId = …`), bỏ khoảng ngày; chuỗi của khách khác → `200`, `data: []` (không lỗi). `id` vẫn thắng cả hai (như hiện có).
- Thêm `meta.customer: { id, name } | null` (1 câu `findFirst` theo khoá chính, chỉ khi có `customerId`) để web hiện chip "Khách: Nguyễn An". Khách không tồn tại / không phải CUSTOMER → `data: []`, `meta.customer: null` (200, như `venueId` sai – TL-8).
- Không thêm index: lọc `user_id` dùng `bookings_user_id_start_at_idx`, `ORDER BY start_at` theo index.

## 3. Database

### 3.1 Thay đổi

- `users.is_active BOOLEAN NOT NULL DEFAULT true` (Prisma `isActive Boolean @default(true) @map("is_active")`). **Chọn `is_active` thay vì `deactivated_at`:** cùng mẫu với `venues` / `courts` / `sports` (ADR-0003); câu ghi có điều kiện `AND is_active = true` rõ ràng; yêu cầu không cần ngày ngừng (nhật ký thao tác ngoài phạm vi). Cần ngày sau này thì thêm cột, không đổi ngữ nghĩa.
- Index `users(role, created_at)` – danh sách khách mặc định, danh sách nhân viên đếm; `users(role, name)` – sắp "Tên A–Z" và danh sách nhân viên. `users` chỉ là bảng cha của khoá ngoại, thêm index trên nó không đổi hành vi khoá của `bookings`.
- **Không thêm / sửa index `bookings`.** Đặc biệt **không** thêm `status` vào `bookings(user_id, start_at)`: index đó là index của khoá ngoại `user_id`; nếu chứa `status` thì mọi lệnh huỷ / check-in phải kiểm khoá ngoại và xin khoá S dòng `users` → đảo thứ tự khoá (cùng bài học TB-2, ADR-0010). Câu số liệu chấp nhận đọc dòng theo index hiện có.
- Không bảng mới. `staff_venues` giữ nguyên.
- **Migration:** `npx prisma migrate dev --name people_account_status` (thêm cột + 2 index; dữ liệu cũ mặc định đang hoạt động).

```mermaid
erDiagram
    users ||--o{ bookings : "đặt"
    users ||--o{ recurring_bookings : "đặt chuỗi"
    users ||--o{ staff_venues : "được gán"
    venues ||--o{ staff_venues : "có nhân viên"
    recurring_bookings ||--o{ bookings : "sinh buổi"
    users {
        int id PK
        varchar email UK
        varchar password_hash
        varchar name
        varchar phone
        enum role
        int token_version
        boolean is_active "MỚI, mặc định true"
        datetime created_at
        datetime updated_at
    }
    staff_venues {
        int user_id PK,FK
        int venue_id PK,FK
    }
    venues {
        int id PK
        varchar name
        varchar slug UK
        boolean is_active
    }
    bookings {
        int id PK
        int user_id FK
        int court_id FK
        datetime start_at
        datetime end_at
        decimal total_price
        enum status
        enum cancelled_by
        int cancelled_by_id "không khoá ngoại"
        varchar cancel_reason
        int recurring_id FK
    }
    recurring_bookings {
        int id PK
        int user_id FK
        int court_id FK
        int weeks
        datetime created_at
    }
```

Index mới: `users_role_created_at_idx (role, created_at)`, `users_role_name_idx (role, name)`.

### 3.2 Thứ tự khoá (ADR-0012)

Thứ tự toàn hệ thống giữ nguyên: `courts → venues / sports → users → bookings (theo khoá chính)`; chức năng này dùng **các đoạn con theo đúng chiều**, không đường nào xin khoá ngược:

| Thao tác | Khoá theo thứ tự | Ghi chú |
| --- | --- | --- |
| Đặt sân / đặt chuỗi (có sẵn) | `courts` X → `venues`,`sports` S → `users` X (kiểm `is_active`) → INSERT `bookings` | thêm kiểm `is_active` trong câu khoá `users` |
| Ngừng khách + huỷ đơn | `users` X → `bookings` X (khoá chính) | bỏ qua `courts`; `UPDATE status` không chạm index khoá ngoại nào → không xin khoá S `courts` / `users` |
| Ngừng / mở lại / đặt lại mật khẩu | `users` X (một câu) | autocommit |
| Tạo nhân viên | `venues` S → `users` (dòng mới) → `staff_venues` | |
| Gán cụm | `venues` S → `users` X (nhân viên) → `staff_venues` | `INSERT staff_venues` kiểm khoá ngoại trên dòng đã giữ |
| Huỷ / check-in (có sẵn) | chỉ `bookings` X một dòng | không đổi |

### 3.3 Đồng thời – các tình huống

| Tình huống | Kết quả |
| --- | --- |
| Khách đang đặt (đã qua `requireAuth`, giữ `courts` + `users`) khi Quản lý ngừng | Câu ngừng chờ khoá `users` tới khi đơn commit; sau đó (nếu chọn huỷ) đơn vừa tạo **cũng bị huỷ** vì câu 2 đọc sau khoá |
| Quản lý ngừng trước, đặt sân của khách tới câu khoá `users` sau | Đọc khoá thấy `is_active = false` → rollback, 401 `SESSION_EXPIRED`; không đơn nào được tạo sau khi ngừng commit |
| Khách huỷ đơn / Nhân viên check-in song song với ngừng + huỷ | Chờ nhau trên dòng `bookings`; điều kiện trạng thái trong `WHERE` loại đơn đã đổi → không huỷ hai lần, không deadlock (không bên nào xin khoá thứ hai) |
| Nhân viên bị ngừng khi request check-in đã qua `requireAuth` | Check-in có thể vẫn thành công (khe vài ms, coi như xảy ra trước – cùng lập luận ADR-0011); mọi request bắt đầu sau commit → 401 |
| Hai Quản lý cùng ngừng / cùng mở | Một 200, một 409 `ACCOUNT_STATUS_CHANGED` (câu có điều kiện) |
| Hai Quản lý cùng gán cụm một nhân viên | Xếp hàng ở khoá `users`; người sau ghi đè cả danh sách (TL-2) |
| Gán cụm khi Quản lý khác ngừng cụm đó | `FOR SHARE` venues: ngừng cụm chờ, hoặc commit trước → 422 `VENUE_INACTIVE` |
| Đăng nhập song song với ngừng | Login đọc trước khi ngừng commit → cấp token `tv` cũ → request đầu tiên 401 (tv lệch). Đọc sau → 403 `ACCOUNT_DISABLED` |

Test bắt buộc (`people.concurrency.int.test.ts`): (a) giữ `users(B) FOR UPDATE` trong test → gọi `createBooking` của B (chờ) → trong test `UPDATE users SET is_active=false` + commit → `createBooking` 401, 0 đơn mới; (b) `Promise.all` N đặt sân của B + ngừng có huỷ → 0 lần thử lại deadlock, mọi đơn của B tạo trước commit đều `CANCELLED`, không đơn nào tạo sau; (c) giữ khoá `courts` của sân có đơn của B → ngừng + huỷ vẫn chạy < 1 s (không xin `courts`); (d) log query: transaction ngừng gồm đúng `UPDATE users`, `SELECT bookings` (không `FOR UPDATE`), `UPDATE bookings … id IN`; (e) hai ngừng song song → 200 + 409.

## 4. Frontend

Không màn hình nào thuộc 5 màn hình chính → không Figma. Trang riêng tư: `noindex` có sẵn ở layout `/admin`, `requireArea` gọi đầu tiên, `AreaGate` hiện "Không có quyền" cho khách / nhân viên.

| Màn hình | Đường dẫn | Server / Client | API dùng | Ghi chú |
| --- | --- | --- | --- | --- |
| Nhân viên | `/admin/staff` | page Server (`metadata.title "Nhân viên"`, `requireArea`, `Suspense`) → `StaffPage` Client | `GET/POST /api/admin/staff`, `PUT …/venues`, `POST …/reset-password`, `PATCH …/status`, `GET /api/admin/venues?pageSize=50` (bộ chọn cụm) | 4 trạng thái; URL `?q&status&venueId&page` |
| Khách hàng | `/admin/customers` | như trên, `CustomersPage` | `GET /api/admin/customers`, `GET …/:id`, `PATCH …/status` | URL `?q&status&sort&page&customerId` (sheet chi tiết) |
| Đơn đặt sân (sửa) | `/admin/bookings?customerId=12` | có sẵn | `GET /api/admin/bookings` | chip "Khách: …" + nút xoá lọc; ẩn khoảng ngày khi có `customerId` |
| Đăng nhập (sửa) | `/login` | có sẵn | `POST /api/auth/login` | `ACCOUNT_DISABLED` → câu BR-08 |

### 4.1 `/admin/staff` (375 px trước)

- Đầu trang: `h1` "Nhân viên", "25 nhân viên", nút "Thêm nhân viên". Bộ lọc: ô tìm (`label`, ≥ 2 ký tự mới gửi, báo "Nhập ít nhất 2 ký tự"), chọn trạng thái (Tất cả / Đang hoạt động / Ngừng hoạt động), chọn cụm. Đổi lọc → `page=1`. Đọc URL **mềm** như `admin-bookings/search-params.ts` (tham số sai → bỏ).
- Danh sách: thẻ trên điện thoại, bảng từ `md`. Dòng: họ tên, email, SĐT `displayPhone` (hoặc "—"), các cụm (badge; cụm ngừng có nhãn "Ngừng hoạt động") hoặc "Chưa gán cụm", nhãn trạng thái, ngày tạo `dd/MM/yyyy`. Menu thao tác (`DropdownMenu`, nút icon có `aria-label` "Thao tác với Trần Bình"): Gán cụm sân · Đặt lại mật khẩu · Ngừng hoạt động / Mở lại.
- 4 trạng thái: skeleton; lỗi "Không tải được danh sách nhân viên" + "Thử lại"; rỗng "Chưa có nhân viên nào" + "Thêm nhân viên"; không khớp "Không có nhân viên nào phù hợp" + "Xoá bộ lọc"; trang vượt → rỗng + "Về trang 1". Phân trang dùng `lib/pagination.ts`.
- **Hộp "Thêm nhân viên"** (`Dialog`, RHF + Zod web): họ tên, email, SĐT, danh sách checkbox cụm **đang hoạt động**. Lỗi trường từ `details`; `EMAIL_TAKEN` gắn vào ô email.
- **Hộp "Gán cụm sân"**: checkbox cụm đang hoạt động + cụm ngừng **đang gán** (nhãn "Ngừng hoạt động", chỉ bỏ chọn được); "Lưu" gửi cả danh sách. Không cần xác nhận khi gỡ `[Q5]`.
- **Đặt lại mật khẩu**: `ConfirmDialog` "Nhân viên sẽ bị đăng xuất khỏi mọi thiết bị" → hộp mật khẩu tạm.
- **Hộp "Mật khẩu tạm"** (dùng chung tạo / đặt lại): mật khẩu font mono, chữ to, `aria-live="polite"`; nút "Sao chép" (`navigator.clipboard.writeText`, lỗi → chọn sẵn văn bản + "Hãy sao chép thủ công"), sau khi chép hiện "Đã sao chép"; nhắc "Mật khẩu chỉ hiện một lần, hãy gửi cho nhân viên. Nhắc nhân viên đổi mật khẩu ở trang Tài khoản". Đóng bằng nút "Tôi đã lưu mật khẩu" hoặc `Esc`. **Không** đưa vào URL, toast, `console`, `localStorage`, query cache: giữ trong state của hộp từ `useMutation` (`gcTime: 0`), gọi `mutation.reset()` khi đóng (BR-15).
- **Ngừng / mở lại**: `ConfirmDialog`; 409 → toast "Trạng thái tài khoản đã thay đổi, vui lòng tải lại" + làm mới danh sách.

### 4.2 `/admin/customers`

- `h1` "Khách hàng", "45 khách hàng"; tìm, lọc trạng thái, sắp ("Mới đăng ký nhất" / "Tên A–Z" / "Nhiều đơn sắp tới nhất"). Dòng: họ tên, email, SĐT, số đơn đã đặt, đơn sắp tới, ngày chơi gần nhất (`dd/MM/yyyy` giờ VN hoặc "—"), ngày đăng ký, nhãn trạng thái. Không có nút "Thêm". 4 trạng thái như 4.1 (chữ "khách hàng").
- Bấm dòng → `?customerId=12` mở `Sheet` chi tiết (như `booking-detail-sheet`): thông tin, số liệu (sắp tới / đã qua / đã huỷ / chuỗi đang hoạt động), 5 đơn gần nhất (ngày kèm thứ, giờ, cụm – sân, `formatCurrency`, nhãn trạng thái) hoặc "Khách này chưa đặt sân"; link "Xem tất cả đơn" → `/admin/bookings?customerId=12&sort=start_desc`. Sheet có 4 trạng thái riêng; 404 → "Không tìm thấy khách hàng".
- **Ngừng hoạt động (trong sheet)**: hộp xác nhận "Khách có 6 đơn sắp tới" (từ `stats.upcomingCount`), checkbox "Huỷ luôn các đơn sắp tới" (mặc định không chọn, ẩn khi 0 đơn), chọn thì hiện textarea lý do bắt buộc (bộ đếm `n/300`, dùng lại `reasonSchema` web); bỏ chọn → không gửi `reason`. Thành công → toast "Đã ngừng hoạt động tài khoản và huỷ 6 đơn" khi `cancelledCount > 0`, ngược lại "Đã ngừng hoạt động tài khoản", invalidate `['admin','customers']`, `['admin','customer',id]`, `['admin','bookings']`.
- Liên hệ dùng `components/contact/customer-contact.tsx` (`contactMasked` → không link `tel:` / `mailto:`, ghi "Đã ẩn trên bản demo"). Quản lý demo: nút ghi vẫn hiện; 403 `DEMO_ACCOUNT_READONLY` → toast câu của API (TL-9).

### 4.3 Dữ liệu, lỗi, cấu trúc

- `web/src/features/people/`: `api.ts` (query keys `['admin','staff',params]`, `['admin','customers',params]`, `['admin','customer',id]`), `types.ts`, `search-params.ts` (+ test), `errors.ts` (+ test), `components/…`. Validation: `web/src/lib/validation/people.ts` + `people.parity.test.ts`.
- `errors.ts` theo `error.code`: `EMAIL_TAKEN`, `STAFF_NOT_FOUND`, `CUSTOMER_NOT_FOUND`, `VENUE_NOT_FOUND`, `VENUE_INACTIVE`, `ACCOUNT_STATUS_CHANGED`, `DEMO_ACCOUNT_READONLY`, `TOO_MANY_REQUESTS`, `SESSION_EXPIRED`/`UNAUTHORIZED` (→ `/login?next=`), `FORBIDDEN` (→ refresh). Không hiện mã HTTP.
- `nav-items.ts`: bỏ `comingSoon` của "Nhân viên", "Khách hàng"; sửa `nav-items.test.ts`.
- `/admin/bookings`: `search-params.ts` đọc / ghi `customerId`; có `customerId` → ẩn ô ngày như `recurringId`; chip lấy tên từ `meta.customer`.
- `/login`: `features/auth` thêm câu `ACCOUNT_DISABLED`.

### 4.4 Khác thiết kế – frontend (2026-11-24)

Không có Figma; dựng bằng shadcn/ui theo 4.1–4.3. Chỗ làm khác / bổ sung:

| # | Thiết kế | Đã làm | Lý do |
| --- | --- | --- | --- |
| FE-D1 | 4.2: invalidate `['admin','bookings']` sau khi ngừng khách | Invalidate `['admin','customers']`, `['admin','customer',id]` và gọi `refreshAfterCancel` (key thật `['admin-bookings']` + lịch nhân viên + lưới giờ trống công khai) | Key của admin-bookings là `['admin-bookings']`; đơn vừa huỷ cũng đổi lịch nhân viên và giờ trống |
| FE-D2 | AC-07.6: lý do < 5 ký tự → "Lý do cần ít nhất 5 ký tự" | Câu "Lý do huỷ cần từ 5 đến 300 ký tự" | Cùng câu API (`reasonSchema`), test parity TC-132 |
| FE-D3 | 4.2 / TL-9: 403 `DEMO_ACCOUNT_READONLY` → toast | Lỗi trong hộp (FormAlert), hộp mở, dữ liệu đã nhập giữ nguyên – áp cho 400 / 403 demo / 404, 422 cụm / 429 / 5xx / mạng. 404 nhân viên / khách và 409 → đóng hộp + toast + tải lại | Như hộp huỷ hộ admin-bookings; người dùng không mất dữ liệu form |
| FE-D4 | 4.2 không ghi | `/admin/bookings`: có `customerId` thì web bỏ `from` / `to` ngay khi đọc URL, ẩn hai ô ngày, chip có nút "Bỏ lọc khách" (về trang 1, hiện lại ô ngày) | Một nguồn trạng thái với API (meta.from / to = null) |
| FE-D5 | TC-157: Esc sheet mở từ link → focus `h1` | Focus về thẻ / nút "Xem" của khách đó nếu có trên trang hiện tại, không thì `h1` | Cùng cách bảng chi tiết đơn của admin-bookings |
| FE-D6 | 4.1 hộp "Mật khẩu tạm" | Bấm ra ngoài **không** đóng hộp (chỉ "Tôi đã lưu mật khẩu" / Esc); sau khi đóng focus về nút "Thêm nhân viên" hoặc nút thao tác của dòng | Tránh mất mật khẩu vì lỡ tay |
| FE-D7 | 4.1 bộ lọc | Ô tìm, trạng thái, cụm áp dụng bằng nút "Áp dụng" (form, React Hook Form + Zod); "Sắp xếp" của trang khách áp ngay khi đổi | Ô tìm cần kiểm ≥ 2 ký tự trước khi ghi URL |
| FE-D8 | Ngoài phạm vi | Sửa dùng chung: `FormAlert` chữ `red-800` (trước 4:1); toast `richColors` giao diện sáng chữ xanh / đỏ đậm hơn (`globals.css`, trước 4.25:1) | axe `color-contrast` serious khi thử 375 / 1280 |
| FE-D9 | test-cases: MSW, 10 file component | Mock `fetch` (`vi.stubGlobal`) như các module trước (dự án chưa cài MSW); test gộp vào `staff-page.test.tsx`, `customers-page.test.tsx` + `errors`, `search-params`, `people.parity` | Cùng mẫu test hiện có |
| FE-D10 | 4.1 menu thao tác | `DropdownMenu modal={false}`; mục menu cao 44px trên điện thoại; trả focus về nút thao tác bằng `data-staff-id` | Mở hộp thoại từ menu không kẹt `pointer-events` |

Kết quả: `npm run lint` sạch, `npm run typecheck` sạch, `npm test` 99 file / 1735 test pass, `npm run build` OK. Thử thật Chrome 375 × 812 và 1280 × 800 (`next start` :5500 + API :6900, playwright-core + axe-core): 153 / 153 kiểm tra pass – quyền khu vực, 4 trạng thái, tạo → đăng nhập bằng mật khẩu tạm → gán cụm → đặt lại → ngừng (đăng nhập báo `ACCOUNT_DISABLED`) → mở lại, ngừng khách kèm huỷ 2 đơn, "Xem tất cả đơn" + chip, múi giờ New York, không cuộn ngang, vùng chạm ≥ 44px, axe 0 critical / serious (kể cả khi hộp / sheet mở).

**Sửa theo review (2026-11-24)** – không đổi hành vi, giao diện hay đường dẫn:

- **H-1:** `staff-schedule/errors.ts` thêm nhánh `403 DEMO_ACCOUNT_READONLY` khi check-in → giữ hộp xác nhận mở, câu "Tài khoản demo không được check-in đơn này" trong hộp, không `router.refresh()` (khác `FORBIDDEN`). Test ở `errors.test.ts` và `check-in-dialog.test.tsx`.
- **Nên sửa 1:** `features/people/use-action-error.ts` (+ test) là một chỗ quyết định lỗi ghi nào đóng hộp (401 → `/login`, 403 → đóng + refresh, đối tượng đã đổi → đóng + toast), lỗi nào giữ hộp (trả câu); dùng ở cả 4 hộp. Hộp "Thêm nhân viên" gọi thêm `toFormError` cho nhánh giữ hộp (lỗi gắn vào ô).
- **Nên sửa 2:** `components/people-list-body.tsx` (`PeopleListBody`: 4 trạng thái + phân trang, nhận `noun`, `hrefFor`, `clearHref`, `renderList`) thay hai `ListBody` trùng; `pushUrl` / `replaceUrl` gom vào `web/src/lib/url-history.ts`.
- **Nên sửa 3:** `CustomerStatusDialog` tách `CancelUpcomingFields`; `StaffPage` các hàm trả focus có tên (`focusRow`, `focusAfterReset`, `focusAfterTempPassword`); `CustomerDetailSheet` có `focusOpenerOrHeading`, `focusStatusButtonOrSheet` và tách `StatsSection`, `RecentBookingsSection`.
- **Gợi ý 5:** `AdminBookingsMeta.customer` bắt buộc (`{ id, name } | null`, API luôn trả); fixture thêm `customer: null`.

Kết quả: lint, typecheck sạch; `npm test` 100 file / 1741 test pass; `npm run build` OK.

## 5. Rủi ro và cách xử lý

| Rủi ro | Cách xử lý |
| --- | --- |
| Mass assignment vai trò (`role: "ADMIN"` trong body tạo) | `z.strictObject` → 400; service ghi `Role.STAFF` cố định; không có route đổi vai trò; test AC-02.5 với từng trường cấm |
| Leo quyền qua route trạng thái (khoá Quản lý khác / chính mình) | `WHERE role = 'STAFF'` / `'CUSTOMER'` ngay trong câu ghi → Quản lý = 404 (BR-07); luôn còn ≥ 1 Quản lý |
| Dò email qua tạo nhân viên | Chỉ Quản lý gọi được; demo bị chặn **trước** validate; 409 `EMAIL_TAKEN` là cần thiết cho Quản lý thật, chấp nhận |
| Mật khẩu tạm lộ qua log / cache / lịch sử | Sinh bằng `crypto.randomInt`; không `console`; `no-store` (router); web giữ trong state, `gcTime: 0`, `reset()` khi đóng, không URL / toast / storage; test: response có `Cache-Control: no-store`, không chuỗi mật khẩu trong log (spy `console`) |
| Phiên cũ còn dùng được sau khi ngừng / đặt lại mật khẩu | Tăng `token_version` **cùng câu** ghi; `requireAuth` so `tv` + `is_active` |
| Khách bị ngừng vẫn tạo được đơn (đã qua `requireAuth`) | Câu khoá `users` trong đặt sân / đặt chuỗi kiểm `is_active` (2.12); test (a) 3.3 |
| Deadlock / đảo thứ tự khoá khi ngừng + huỷ | `users → bookings` theo khoá chính, không xin `courts`; không thêm `status` vào index khoá ngoại; `withDeadlockRetry`; test (b)(c)(d) |
| Quản lý demo khoá tài khoản demo dùng chung | Chặn mọi thao tác ghi ở router, kể cả với tài khoản seed `[Q9]`; seed đưa `is_active` tài khoản demo về đúng giá trị mỗi lần chạy |
| Người lạ đăng ký trước email seed mới (`staff2@`, `khach-ngung@demo.local`) rồi giữ quyền vào tài khoản "seed" | Nhánh `update` của seed ghi đè `role`, mật khẩu, `is_active` và tăng `token_version` cho **mọi** tài khoản seed (BE-14, Q-QA-05) → phiên cũ của người lạ chết, mật khẩu đổi |
| Nghiệm thu chạm 30 lượt ghi / 15 phút | Giữ 30 (Q-QA-07); `docs/api/README.md` ghi giới hạn + cách reset (khởi động lại API – bộ đếm trong bộ nhớ); không thêm biến môi trường |
| Lộ liên hệ khách thật trên bản demo | `maskEmail` / `maskPhone` + `contactMasked`; `q` theo email / SĐT chỉ khớp tài khoản seed (như admin-bookings C-1) |
| Múi giờ ở "ngày chơi gần nhất", "sắp tới" | API so UTC với `now` của request; web hiển thị Asia/Ho_Chi_Minh qua `lib/format.ts` |
| Tìm `%…%` quét toàn bộ khách | Chấp nhận ở bản 1; vượt ~100k tài khoản thì cân nhắc FULLTEXT ngram |
| Bộ chọn cụm dùng `GET /api/admin/venues?pageSize=50` | Đủ cho bản 1; > 50 cụm thì thêm endpoint tuỳ chọn (TL-3) |

## 6. Danh sách task

### Backend
- [x] BE-1 Migration `people_account_status`: `users.is_active` + 2 index; `npx prisma generate`; cập nhật comment schema.
- [x] BE-2 `requireAuth` đọc `isActive` (vẫn 1 câu) → 401 `SESSION_EXPIRED`; `login` → 403 `ACCOUNT_DISABLED` sau bcrypt; test (gồm limiter đăng nhập đếm 403).
- [x] BE-3 `lockActiveCustomer(tx, userId)` dùng ở `booking.service.ts` + `recurring.service.ts`; test đồng thời (a).
- [x] BE-4 Dọn dùng chung: `lib/demoGuard.ts` (guard có tham số câu, `me.demo.ts` dùng lại), chuyển `searchSchema` / `pageSchema` sang `lib/commonSchemas.ts`, export `emailSchema` từ `auth.schema.ts`. Test cũ phải xanh.
- [x] BE-5 `people.schema.ts` + `tempPassword.ts` + test đơn vị (strict body, refine lý do, mật khẩu thoả `newPasswordSchema`, đủ 3 loại ký tự, không ký tự cấm).
- [x] BE-6 Router + `people.rateLimit.ts` + gắn `app.ts`; test quyền (401 / 403 trước validate), `no-store` mọi response, demo 403 trước limiter, 429 bộ đếm chung.
- [x] BE-7 `GET /api/admin/staff` + test lọc / tìm / phân trang / che liên hệ / số câu SQL cố định.
- [x] BE-8 `POST /api/admin/staff` (transaction venues → users → staff_venues) + test 201 / 409 / 404 / 422 / trường cấm; đăng nhập được bằng mật khẩu tạm và thấy đúng cụm ở `/api/staff/venues`.
- [x] BE-9 `PUT …/venues` + test thêm / gỡ / cụm ngừng / không phải STAFF; nhân viên mất quyền ở request kế tiếp (check-in 404).
- [x] BE-10 `POST …/reset-password` + `PATCH /api/admin/staff/:id/status` + test (phiên cũ 401, 409 song song, Quản lý → 404).
- [x] BE-11 `GET /api/admin/customers` (3 câu, 3 kiểu sắp) + `GET …/:id` + test số liệu (huỷ không tính, biên `now`), EXPLAIN / log query.
- [x] BE-12 `PATCH /api/admin/customers/:id/status` + `cancelUpcomingOfCustomerAsAdmin` + test (b)(c)(d)(e) mục 3.3.
- [x] BE-13 `customerId` ở `GET /api/admin/bookings` + `meta.customer` + test.
- [x] BE-14 Seed: thêm `staff2@demo.local` (gán 1 cụm khác `staff@`), `khach-ngung@demo.local` (`is_active = false`, 1 đơn đã qua); thêm vào `SEED_ACCOUNT_EMAILS` (TL-7). **Nhánh `update` của `prisma.user.upsert` cho mọi tài khoản seed [Q-QA-05]:** ghi đè `role`, `name`, `phone`, `passwordHash` (`Demo@12345`), `isActive` đúng giá trị seed (`false` chỉ với `khach-ngung`), `tokenVersion: { increment: 1 }` (đã có `name`/`role`/`passwordHash`/`tokenVersion` ở `seed.ts` – thêm `phone`, `isActive`). Đơn của `khach-ngung` xoá rồi tạo lại mỗi lần seed. Cập nhật `docs/api/README.md`: 2 tài khoản mới, **giới hạn ghi 30 / 15 phút / Quản lý của `/api/admin/staff` + `/api/admin/customers` và cách reset bộ đếm = khởi động lại API** (bộ đếm trong bộ nhớ) [Q-QA-07].
- [x] BE-15 Postman: thư mục "Admin – Nhân viên, khách hàng" (danh sách, tạo, gán cụm, đặt lại mật khẩu, ngừng / mở lại, danh sách / chi tiết khách, ngừng kèm huỷ, `bookings?customerId`), biến `peopleStaffId`, `peopleCustomerId`.

### Frontend
- [x] FE-1 `lib/validation/people.ts` + parity test; `features/people/types.ts`, `api.ts`, `errors.ts` (+ test).
- [x] FE-2 `search-params.ts` cho hai trang (+ test đọc mềm, đổi lọc về trang 1).
- [x] FE-3 `/admin/staff`: page Server + danh sách (thẻ / bảng), bộ lọc, phân trang, 4 trạng thái; menu nav bỏ "Sắp có".
- [x] FE-4 Hộp "Thêm nhân viên" + hộp "Mật khẩu tạm" (sao chép, một lần, `reset()` khi đóng) + test không còn mật khẩu sau khi đóng.
- [x] FE-5 Hộp "Gán cụm sân", đặt lại mật khẩu, ngừng / mở lại nhân viên + test lỗi 409 / 403 demo / 422.
- [x] FE-6 `/admin/customers`: danh sách, sắp, 4 trạng thái, sheet chi tiết theo `?customerId`.
- [x] FE-7 Ngừng khách (checkbox huỷ + lý do), mở lại + test.
- [x] FE-8 `/admin/bookings` đọc `customerId` (chip, ẩn ngày) + `/login` câu `ACCOUNT_DISABLED`.
- [x] FE-9 Kiểm 375 px, bàn phím (`Esc`, focus về nút mở), `aria-label`; `npm run lint`, `npm run build`.

## 7. Quyết định kiến trúc

- [ADR-0012](../../adr/0012-trang-thai-tai-khoan-va-thu-tu-khoa-khi-ngung-khach.md): trạng thái tài khoản `users.is_active` + thu hồi phiên bằng `token_version` cùng câu ghi; ba lớp chặn (login, `requireAuth`, câu khoá `users` khi đặt sân); ngừng khách + huỷ đơn khoá `users → bookings` theo khoá chính.
- Dùng lại: ADR-0003 (ngừng thay vì xoá), ADR-0008 (`token_version`), ADR-0009 (huỷ bằng `UPDATE` có điều kiện, `cancelled_by_id` không khoá ngoại), ADR-0011 (quyền cụm đọc mỗi request).

## 8. Câu hỏi của Tech Lead (đã chốt 2026-11-24)

Chủ dự án duyệt ngày 2026-11-24: cả 11 câu chốt theo đề xuất mặc định dưới đây.

| Mã | Câu hỏi | Quyết định (đã chốt theo đề xuất mặc định) |
| --- | --- | --- |
| TL-1 | Đặt lại mật khẩu cho nhân viên **đang ngừng hoạt động**? | Cho phép (Quản lý có thể chuẩn bị trước khi mở lại); vô hại vì vẫn không đăng nhập được |
| TL-2 | Hai Quản lý cùng gán cụm một nhân viên | Xếp hàng bằng khoá `users`, người sau ghi đè cả danh sách (không 409). Muốn 409 thì thêm `expectedVenueIds` – không đề xuất |
| TL-3 | Bộ chọn cụm lấy từ đâu? | Dùng lại `GET /api/admin/venues?pageSize=50` (đủ bản 1), không thêm endpoint |
| TL-4 | Danh sách nhân viên đang hoạt động cho bước 11 | Không làm bây giờ; bước 11 dùng `?status=ACTIVE&venueId=` hoặc thêm `GET /api/admin/staff/options` (không phân trang) khi cần |
| TL-5 | `requireAuth` có kiểm `is_active` không, khi `token_version` đã đủ? | Có – cùng một câu, chỉ thêm cột, phòng thủ chiều sâu |
| TL-6 | Mã lỗi khi khách bị ngừng giữa lúc đặt sân | 401 `SESSION_EXPIRED` (web đã xử lý: về `/login`, đăng nhập lại thấy câu `ACCOUNT_DISABLED`), không thêm mã mới cho đường đặt sân |
| TL-7 | Seed | Thêm `staff2@demo.local` và `khach-ngung@demo.local` (đang ngừng – để thử câu đăng nhập BR-08); không seed 25+ khách để xem phân trang (test tự tạo dữ liệu) |
| TL-8 | `customerId` không tồn tại ở `/admin/bookings` | 200 rỗng + `meta.customer: null` (như `venueId` sai), web hiện "Khách #12" |
| TL-9 | Quản lý demo có thấy nút ghi không? | Có, bấm thì nhận 403 với câu rõ ràng (giữ trải nghiệm demo nhìn được đủ chức năng) |
| TL-10 | Body strict vs query strip | Body `z.strictObject` (yêu cầu AC-02.5), query `z.object` như các module trước |
| TL-11 | Requirements AC-03.3 ghi "400 / 404" cho cụm không tồn tại | Chọn 404 `VENUE_NOT_FOUND`; thêm 422 `VENUE_INACTIVE` cho cụm đang ngừng (requirements chưa có mã) |

## 9. Câu hỏi của QA (đã chốt 2026-11-24)

Chủ dự án đồng ý cả 7 đề xuất của QA (test-cases.md). Thiết kế đã sửa ở các mục ghi kèm.

| Mã | Quyết định | Sửa ở |
| --- | --- | --- |
| Q-QA-01 | `pastCount = bookedCount − upcomingCount` (đơn `CHECKED_IN` sớm tính là "đã qua") | 2.10 |
| Q-QA-02 | Ngừng khách `cancelUpcoming: true` khi còn 0 đơn sắp tới → 200 `cancelledCount 0`; `reason` vẫn bắt buộc | 2.2, 2.11 |
| Q-QA-03 | Có `reason` mà `cancelUpcoming` không `true` → bỏ qua, không lưu, không lỗi (vẫn kiểm định dạng `reasonSchema`) | 2.2, 2.11 |
| Q-QA-04 | `/admin/bookings` có `customerId` + `recurringId` → AND, bỏ khoảng ngày | 2.13 |
| Q-QA-05 | Nhánh `update` của seed ghi đè `role`, mật khẩu, `is_active`, tăng `token_version` cho mọi tài khoản seed | BE-14, mục 5 |
| Q-QA-06 | Phương án (b): "Ngày chơi gần nhất" chỉ tính đơn `CHECKED_IN` có `start_at ≤ now`; EXPLAIN dự kiến không đổi | 2.9 câu 3 |
| Q-QA-07 | Giữ 30 / 15 phút; `docs/api/README.md` ghi cách reset (khởi động lại API) | BE-14, mục 5 |
| TC-056 | Response ngừng / mở lại khách **luôn** có `cancelledCount` (0 khi không huỷ) – một hình dạng cho mọi nhánh | 2.11 |
| TC-008 | Danh sách rỗng: `total 0`, **`totalPages 0`**, `page 1` – theo `Math.ceil(total / pageSize)` như admin-bookings và `lib/pagination.clampPage` (my-bookings, browse) | 2.3 |

## 10. Khác design và kết quả backend (2026-11-24)

### 10.1 Chỗ khác design (đã làm, không đổi API đã chốt)

| # | Design | Đã làm | Lý do |
| --- | --- | --- | --- |
| D-1 | 2.13: có `customerId` → `where.userId = customerId` | Thêm điều kiện `user.role = CUSTOMER` (`where.AND`) | TC-066: mã Quản lý / nhân viên có đơn vẫn phải ra rỗng (TL-8) |
| D-2 | 2.13: `meta.customer` khi có `customerId` | `meta.customer` **luôn có** trong `GET /api/admin/bookings` (`null` khi không lọc theo khách); sửa 1 kỳ vọng `meta` ở `adminBookings.list.int.test.ts` TC-001 | Một hình dạng `meta` cho web |
| D-3 | 2.2: trường lạ → `details[].message` "Dữ liệu có trường không được phép" | `details[].field` là `""` (lỗi ở gốc object – Zod `unrecognized_keys`); body không phải object → `field ""`, "Dữ liệu gửi lên phải là JSON" | Zod báo trường lạ ở gốc |
| D-4 | 2.2 chưa ghi câu | Câu mới: `venueIds` sai kiểu "Danh sách cụm sân không hợp lệ", > 50 "Tối đa 50 cụm sân", `isActive` "Trạng thái không hợp lệ", `cancelUpcoming` "Lựa chọn huỷ đơn không hợp lệ", `status` (query) "Trạng thái không hợp lệ", `sort` "Sắp xếp không hợp lệ" | Web chép cùng câu ở `lib/validation/people.ts` |
| D-5 | 2.12: `lockActiveCustomer` (không ghi file) | Đặt trong `bookings/booking.service.ts` (export), câu `SELECT id, is_active AS isActive FROM users WHERE id = ? FOR UPDATE`; sửa regex câu khoá ở `recurring.query.int.test.ts` | Cạnh `lockBookableCourt`, recurring đã import từ đây |
| D-6 | 2.3: 3–4 câu | Đo được: `count` + `findMany users` + `staff_venues` (LEFT JOIN `venues` để sắp theo tên cụm) + `venues` = **4 câu** (+1 khi người xem demo); không phụ thuộc số dòng (TC-119) | Prisma tách quan hệ lồng thành câu `IN` riêng |
| D-7 | 2.10: "4 câu song song" | `findFirst` + song song: câu số liệu (raw), `recurringBooking.count` (EXISTS), `findMany` 5 đơn (Prisma tách `court` / `venue` / `sport` / `user` / `recurring` thành câu `IN` riêng), `loadDemoViewer`; số câu bằng nhau giữa khách 0 đơn và 50 đơn | Như D-6, không N+1 |
| D-8 | BE-15: thư mục "Admin – Nhân viên, khách hàng" | Tên thư mục **"Quản lý – Nhân viên, khách hàng"** (cùng kiểu "Quản lý – Đơn đặt sân", theo yêu cầu điều phối); biến thêm `peopleVenueId`, `peopleCourtId`, `peopleStaffEmail`, `peopleTempCustomerId`, `peopleStartAt`, `peopleEndAt` | Ngừng kèm huỷ dùng khách tạm đăng ký trong thư mục, không đụng tài khoản seed |
| D-9 | 2.8 SQL không có `updated_at` | Câu ghi qua Prisma `updateMany` nên ghi thêm `updated_at` | `@updatedAt` |
| D-10 | Test-case TC-077 "quote cần đăng nhập → 401" | `GET /api/bookings/quote` là route **công khai** (booking TL-5) → cookie khách ngừng vẫn `200`; test kiểm như vậy | Test case lệch với API có sẵn – QA cập nhật TC-077 |
| D-11 | TC-008 "DB chỉ có QL + khách" | DB test có sẵn vài tài khoản ngoài test (không xoá) → TC-008 kiểm bằng bộ lọc không khớp ai (`total 0, totalPages 0, page 1`); TC-001 đếm theo mức nền | Không xoá dữ liệu không phải của test |
| D-12 | TC-071 ở `auth.rateLimit.test.ts` | Ở `auth.int.test.ts` (controller đăng nhập thật + `LOGIN_LIMIT` hạn mức 10) | Cần DB để có 403 thật |
| D-13 | TC-104, TC-105 "tất định cả 2 thứ tự"; TC-111 (a) | Chạy `Promise.all` 10 vòng / loại (kiểm bên thắng nhất quán); TC-111 (a) (đặt lại ‖ tự đổi mật khẩu) **chưa tự động** | Ca ngẫu nhiên đã phủ cả hai thứ tự qua nhiều vòng |
| D-14 | Mục 3.3 (d) log query có `BEGIN` / `COMMIT` | Adapter MariaDB không ghi `BEGIN` / `COMMIT` vào log; `ROLLBACK` ghi là `-- Implicit "ROLLBACK" query via underlying driver`. TC-117 kiểm 3 câu đầu sau `requireAuth` | Giới hạn của log Prisma |
| D-15 | Seed | Upsert 6 tài khoản **tuần tự**; `admin@`, `staff@` bị ghi đè `phone = null` mỗi lần; `staff2@` SĐT `0900000012`, gán **Nhà thi đấu Bình Minh**; `khach-ngung@` SĐT `0900000003`, 1 đơn `CONFIRMED` −7 ngày 18:00 ở Bình Minh – Sân cầu lông 1 | – |

### 10.2 EXPLAIN (MySQL 8.4, DB test có dữ liệu nền)

| Câu | Kết quả |
| --- | --- |
| Đếm khách | `u` `ref` `users_role_created_at_idx` (`const`), `Using index` |
| `created_desc` | `ref` `users_role_created_at_idx`, `Backward index scan`, **không filesort** |
| `name_asc` | `ref` `users_role_name_idx`, **không filesort** |
| `upcoming_desc` | `users` `ref` role + `Using temporary; Using filesort` (chấp nhận); bảng dẫn xuất `bookings` `range` `bookings_start_at_idx` |
| Số liệu trang | `bookings_user_id_start_at_idx`: trang ít khách → `range` / `ref`; trang 20 khách chiếm ~½ bảng test → MySQL chọn quét cả index (`type index`, vẫn đúng index, không quét bảng) |
| `UPDATE bookings` khi ngừng kèm huỷ | `key PRIMARY`, `type range` |
| TC-116 | Không index nào bắt đầu bằng `user_id` / `recurring_id` chứa `status` hay cột huỷ / check-in; mỗi khoá ngoại có ít nhất một index không chứa các cột đó (`court_id` có index riêng `bookings_court_id_idx`) |

### 10.3 Mutation test (TC-120)

Áp từng đột biến lên file nguồn, chạy test liên quan, khôi phục (script ở scratchpad, không commit). **27 / 27 đột biến bị bắt** (đỏ):

| # | Đột biến | Test đỏ |
| --- | --- | --- |
| 1 | Bỏ `token_version + 1` khỏi câu ngừng | TC-035 |
| 2 | Bỏ kiểm `isActive` ở `requireAuth` | TC-073, TC-080 |
| 3 | Bỏ kiểm `is_active` ở `lockActiveCustomer` | TC-075, TC-100 |
| 4 | Login trả 403 trước bcrypt / cả khi sai mật khẩu | TC-070 |
| 5 | Bỏ `role` khỏi câu ngừng / mở | TC-038, TC-060 |
| 5.1 | Bỏ `role` khỏi câu đặt lại mật khẩu | TC-031 |
| 6 | `z.object` thay `z.strictObject` | TC-016, TC-093 |
| 7 | Service lấy `role` từ body | Lúc đầu **sống sót** (strict schema chặn trước – tương đương); thêm test gọi thẳng `createStaff` với body giả có `role` → đỏ |
| 8 | Mật khẩu tạm dùng `Math.random` | TC-097 |
| 9 | Bảng ký tự có `0`, `O` | TC-096, TC-097 |
| 10 | `UPDATE bookings WHERE user_id` (không `id IN`) | TC-117 |
| 11 | `start_at > now` → `>=` (huỷ khi ngừng) | TC-055, TC-063 |
| 11.1 | `start_at > now` → `>=` (đếm sắp tới) | TC-041, TC-045 |
| 12 | Demo guard sau `validate` | TC-086 |
| 13 | Limiter riêng mỗi route | TC-090 |
| 14 | Mở lại cũng tăng `token_version` | TC-036 |
| 15 | Đặt lại mật khẩu không tăng `token_version` | TC-030, TC-034 |
| 16 | Gán cụm bỏ `users FOR UPDATE` | TC-108 |
| 17 | Gán cụm chặn cả cụm ngừng đã gán | TC-022 |
| 18 | `customerId` không bỏ khoảng ngày | TC-065, TC-066 |
| 19 | Bỏ che liên hệ ở `recentBookings` | TC-087 |
| 20 | Ngừng + huỷ tách 2 transaction (huỷ commit trước) | TC-060 |
| 21 | `lastPlayedAt` lấy mọi đơn không huỷ | TC-041, TC-045, TC-047 |
| 22 | `pastCount` bỏ `CHECKED_IN` sớm | TC-045, TC-046 |
| 23 | Nhánh không huỷ vẫn ghi `reason` | TC-064 |
| 24 | Bỏ `customerId` khi có `recurringId` | TC-067 |
| 25 | `lastPlayedAt` bỏ `start_at ≤ now` | TC-041, TC-045 |
| 26 | Bỏ kiểm định dạng `reason` khi không huỷ | TC-057, TC-058 |

### 10.4 Kết quả chạy

`npm run lint` sạch, `npm run typecheck` sạch, `npm test` **109 file / 2158 test pass**, 0 fail. `npm run db:seed` chạy 2 lần liên tiếp không lỗi, không nhân đôi: `staff2@` gán đúng Bình Minh, `khach-ngung@` `is_active 0` + 1 đơn đã qua, `token_version` mọi tài khoản seed tăng mỗi lần.

### 10.5 Sửa theo review (2026-11-24)

Theo "Quyết định sau review" trong `progress.md` (chủ dự án đồng ý). Không đổi đường dẫn, hình dạng response hay mã lỗi đã có; thêm **một câu lỗi mới** (check-in của tài khoản demo) và **một giới hạn mới** (đăng nhập theo email, cùng câu 429 cũ).

| # | Review | Đã làm | File |
| --- | --- | --- | --- |
| R-1 | Bảo mật H-1 (Cao) | **Một nguồn sự thật** `isDemoAccount(user, demoEmails, seedEmails)` (`api/src/lib/demoViewer.ts`, hàm thuần): chế độ demo tắt (`DEMO_READONLY_EMAILS` rỗng) → luôn `false`; bật → `true` khi email nằm trong `DEMO_READONLY_EMAILS` **hoặc** là tài khoản trong `SEED_ACCOUNT_EMAILS` có vai trò (đọc từ DB) `STAFF` / `ADMIN`. Khách seed (`khach2@`, `khach-ngung@`) không tự thành demo. `createDemoReadonlyGuard` (chặn ghi `/api/me`, people) và `loadDemoViewer` (che liên hệ ở `/api/staff`, admin-bookings, people; chặn huỷ hộ TB-1) cùng gọi hàm này – không thêm câu SQL (đọc thêm cột `role` trong câu sẵn có) | `lib/demoViewer.ts`, `lib/demoGuard.ts`, `lib/loadDemoViewer.ts` |
| R-2 | H-1 – check-in của `staff2@` | **Quyết định:** chặn như TB-1 bước 9. `POST /api/staff/bookings/:id/check-in` với người check-in là tài khoản demo: đọc chủ đơn trong phạm vi cụm (chỉ khi demo) → đơn của khách **không phải seed** → `403 DEMO_ACCOUNT_READONLY` **"Tài khoản demo không được check-in đơn này"** (câu mới, web cần thêm vào `features/staff-schedule/errors.ts`); đơn của khách seed → check-in bình thường; đơn ngoài phạm vi / không tồn tại → `404` như cũ (kiểm demo không lộ đơn tồn tại). Thứ tự: `400` → `403` vai trò → (`403 DEMO_ACCOUNT_READONLY`) → `404` → `409` / `422`. Chế độ demo tắt → 0 câu thêm | `staff/staff.service.ts` (`DEMO_CHECKIN_MESSAGE`) |
| R-3 | H-1 – test seed | Danh sách tài khoản seed tách sang `api/prisma/seedUsers.ts` (`SEED_USERS`); `seedUsers.test.ts` kiểm: không STAFF / ADMIN nào ngoài `SEED_ACCOUNT_EMAILS`, hai danh sách khớp nhau, `staff2@` là STAFF, `seed.ts` chỉ ghi bảng `users` ở **một** chỗ (`upsert` duyệt `SEED_USERS`) | `prisma/seedUsers.ts`, `prisma/seedUsers.test.ts`, `prisma/seed.ts` |
| R-4 | Bảo mật L-1 | Giới hạn đăng nhập sai **5 lần / 15 phút / email** (`loginEmailLimiter`, `auth.rateLimit.ts`), thêm sau `validate(loginSchema)` (email đã trim + chữ thường), cạnh limiter IP 10 / 15 phút. Đếm `401` và `403 ACCOUNT_DISABLED`; `400`, `200`, `429` không đếm; email **không tồn tại cũng đếm** (không dò được email). Đăng nhập đúng **không đếm và không reset** bộ đếm (giống limiter IP và giới hạn đổi mật khẩu; reset không thêm an toàn mà thêm một nhánh phải giải thích); chạm giới hạn thì từ chối cả lần đúng. Câu `429` giống hệt limiter IP → web không đổi. Đánh đổi chấp nhận: người biết email có thể làm chủ tài khoản không đăng nhập được tối đa 15 phút. `authRouter` dựng bằng `createAuthRouter({ loginLimiter, loginEmailLimiter })` để test | `auth/auth.rateLimit.ts`, `auth/auth.routes.ts` |
| R-5 | Bảo mật L-4 | Seed xoá đơn / chuỗi lạ (không gắn công việc) của `staff2@demo.local` bằng hàm chung `deleteStrayBookings` (dùng lại cho `khach-ngung@`) | `prisma/seed.ts` |
| R-6 | QA BUG-01 | Bỏ test `no-store` ở 3 request phụ không thuộc `/api/admin` ("Lấy mã cụm Bình Minh", "Đăng ký khách tạm", "Khách tạm đặt 1 đơn"). newman thư mục "Quản lý – Nhân viên, khách hàng": 28 request, **78/78** assertion | `docs/api/sports-facility.postman_collection.json` |
| R-7 | Code "Nên sửa 4" | Comment chéo ở 3 chỗ cùng quy tắc tìm của người xem demo (`customerFilterSql`, `userSearchWhere`, `buildWhere`) + test chung `people.demoSearch.int.test.ts`: cùng bộ 6 ca `q` (họ tên, phần trước `@`, email đủ, SĐT đủ / một phần / có dấu cách) qua danh sách nhân viên, khách, đơn đặt sân, với Quản lý thường và Quản lý demo | 3 file trên, `people/people.demoSearch.int.test.ts` |
| R-8 | Code gợi ý | `isTrue` và `rawUtcDate` (đổi tên từ `toDate`, có comment) chuyển vào `lib/rawSql.ts`, dùng ở `booking.service`, `people.customer.service`, `people.staff.service`; `reasonSchema` + hằng lý do huỷ chuyển sang `lib/commonSchemas.ts` (`adminBookings.schema.ts` export lại – web parity không đổi); bỏ lời gọi `adminIdOf(req)` thừa ở `resetPassword`; `loadFilterCustomer`: **sửa comment** cho đúng (vẫn truy vấn tên khách khi có cả `id` vì chip "Khách: …" của web cần – không đổi hành vi, TC-067) | `lib/rawSql.ts`, `lib/commonSchemas.ts`, `people.controller.ts`, `adminBookings.service.ts` |

Mã lỗi / câu mới cho web: chỉ **R-2** (`403 DEMO_ACCOUNT_READONLY` "Tài khoản demo không được check-in đơn này" ở check-in). L-1 dùng lại `429 TOO_MANY_REQUESTS` và câu đăng nhập cũ.
