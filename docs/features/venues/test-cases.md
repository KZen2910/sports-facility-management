# Test case: Quản lý cụm sân, sân con và môn

- **Slug:** `venues`
- **Yêu cầu:** [requirements.md](requirements.md) (đã duyệt 2026-11-08, Q1–Q12 theo đề xuất mặc định) · **Thiết kế:** [design.md](design.md) (đã duyệt 2026-11-08, TL-1..TL-7 theo đề xuất; giờ đóng tối đa `24:00` theo [ADR-0004](../../adr/0004-gio-trong-ngay-hhmm-va-2400.md); ngừng hoạt động thay vì xoá theo [ADR-0003](../../adr/0003-ngung-hoat-dong-thay-vi-xoa.md))
- **Lần chạy gần nhất:** 2026-11-08, branch `feature/venues` (commit `c852b9e` + test QA bổ sung). 158 TC: **152 Pass**, **2 Fail** (BUG-01, BUG-02), **4 Thủ công – chờ nghiệm thu** (TC-184, TC-240..TC-242); TC-206 và TC-215 Pass bằng mô phỏng, phần chạy thật chờ nghiệm thu. Giao diện kiểm bằng Playwright (Chromium headless) ở 1280px và 375px với web `next start` cổng 3400 + API dev cổng 5000 và dữ liệu seed

## Quy ước

**Loại test** (ghi đầu cột "Tự động?"):

| Loại | Ý nghĩa | File dự kiến |
| --- | --- | --- |
| **Unit** | Gọi thẳng hàm / schema Zod, không cần DB | `api/src/modules/venues/venue.schema.test.ts`, `api/src/modules/courts/court.schema.test.ts`, `api/src/modules/sports/sport.schema.test.ts`, `api/src/modules/venues/venue.hours.test.ts`, `api/src/utils/time.test.ts`, `api/src/lib/prismaErrors.test.ts`, `api/src/middlewares/validate.test.ts`; phía web: `web/src/lib/slugify.test.ts`, `web/src/lib/validation/venues.parity.test.ts`, `web/src/lib/format.test.ts`, `web/src/features/venues/errors.test.ts`, `web/src/features/venues/nav.test.ts`, `web/src/features/venues/search-text.test.ts`, `web/src/components/layout/admin/nav-items.test.ts` |
| **API** | Vitest + Supertest gọi `app`, DB MySQL test thật | `api/src/modules/venues/admin.authz.int.test.ts` (phân quyền mọi route `/api/admin/*`), `venue.int.test.ts`, `api/src/modules/courts/court.int.test.ts`, `api/src/modules/sports/sport.int.test.ts`, `api/src/modules/bookings/booking.int.test.ts` (đặt sân bị ảnh hưởng + đồng thời) |
| **Thủ công** | Postman collection `docs/api/sports-facility.postman_collection.json`, thư mục **Admin – Cụm sân / Sân con / Môn** (developer thêm ở BE-10), tài khoản demo trong `docs/api/README.md` (`admin@demo.local`, `staff@demo.local`, `customer@demo.local`, mật khẩu `Demo@12345`); hoặc thử trên trình duyệt (giao diện, DevTools ở 375px) | – |

**Dữ liệu dùng chung trong test API:**
- User `ADMIN`, `STAFF`, `CUSTOMER` tạo bằng Prisma với email duy nhất `qa-<uuid>@test.local`, đăng nhập qua `POST /api/auth/login` để lấy cookie (`request.agent`).
- Cụm sân: slug `qa-<8 ký tự uuid>`, tên `QA Cụm <uuid>`, giờ `06:00`–`23:00`. Môn: `QA Môn <uuid>`. Sân con: `Sân 1`, `Sân 2`...
- Đơn đặt "sắp tới" tạo thẳng bằng Prisma ở ngày mai (giờ VN), ví dụ 18:00–19:00 VN = `11:00Z`–`12:00Z`; đơn "đã qua" ở hôm qua.
- Dọn dữ liệu sau mỗi test (xoá booking → court → venue → sport → user theo thứ tự khoá ngoại).

**Ký hiệu lỗi:** `400 BAD_REQUEST` = `{ error: { code: "BAD_REQUEST", message, details: [{ field, message }] } }`. "Dữ liệu không đổi" = đọc lại dòng DB bằng Prisma, so sánh bằng `toEqual` với bản trước khi gọi.

**12 endpoint quản trị** (mục 2 design, ký hiệu E1..E12 trong bảng dưới):
E1 `GET /api/admin/venues` · E2 `POST /api/admin/venues` · E3 `GET /api/admin/venues/:id` · E4 `PUT /api/admin/venues/:id` · E5 `PATCH /api/admin/venues/:id/status` · E6 `POST /api/admin/venues/:id/courts` · E7 `PUT /api/admin/courts/:id` · E8 `PATCH /api/admin/courts/:id/status` · E9 `GET /api/admin/sports` · E10 `POST /api/admin/sports` · E11 `PUT /api/admin/sports/:id` · E12 `PATCH /api/admin/sports/:id/status`.

## Danh sách test case

### 1. Phân quyền phía máy chủ (AC-01.5, BR-01, BR-07)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-001 | AC-01.5 (**bắt buộc**) | Không cookie, gọi lần lượt E1..E12 (`it.each`) với `:id` của cụm / sân con / môn có thật và body hợp lệ | Cả 12: `401 UNAUTHORIZED`, `"Bạn cần đăng nhập"`; số dòng `venues`, `courts`, `sports` không đổi, dòng có sẵn không đổi | API – `admin.authz.int.test.ts` | Pass |
| TC-002 | AC-01.5, BR-01 (**bắt buộc**) | Đăng nhập `CUSTOMER`, gọi E1..E12 với body hợp lệ | Cả 12: `403 FORBIDDEN`, `"Bạn không có quyền thực hiện thao tác này"`; GET không trả dữ liệu cụm sân; dữ liệu không đổi | API – `admin.authz.int.test.ts` | Pass |
| TC-003 | AC-01.5, BR-01, Q10 (**bắt buộc**) | Đăng nhập `STAFF` (kể cả STAFF được gán vào cụm qua `staff_venues`), gọi E1..E12 với body hợp lệ | Cả 12: `403 FORBIDDEN`; dữ liệu không đổi | API – `admin.authz.int.test.ts` | Pass |
| TC-004 | Design 2 (thứ tự middleware) | `STAFF` gọi E2, E4, E6, E10 với body `{}` và E1 với `?page=abc`; không cookie gọi E3 với `:id = abc` | `403` / `401` (kiểm tra quyền trước validate), **không** `400`, không lộ `details` | API – `admin.authz.int.test.ts` | Pass |
| TC-005 | AC-01.5, D-1 của `auth` | Đăng nhập `ADMIN`; đổi `role` user thành `STAFF` bằng Prisma; dùng cookie cũ gọi E2 | `403 FORBIDDEN` ngay (vai trò đọc từ DB), không tạo cụm sân | API – `admin.authz.int.test.ts` | Pass |
| TC-006 | Biên phiên | Cookie `access_token` giả (`"abc"`) và cookie hết hạn, gọi E2 | `401 SESSION_EXPIRED`, có `Set-Cookie` xoá cookie; không tạo dữ liệu | API – `admin.authz.int.test.ts` | Pass |
| TC-007 | BR-07 (không xoá) | `ADMIN` gọi `DELETE /api/admin/venues/:id`, `DELETE /api/admin/courts/:id`, `DELETE /api/admin/sports/:id` | `404` (không có route) dạng JSON `{ error }`, không `500`; dòng vẫn còn | API – `admin.authz.int.test.ts` | Pass |
| TC-008 | Design 2 (`:id` params) | `ADMIN` gọi E3, E4, E5, E7, E8, E11, E12 với `:id` = `abc`, `0`, `-1`, `1.5` | `400 BAD_REQUEST`, không `500` | API – `admin.authz.int.test.ts` | Pass |
| TC-009 | Biên số lớn | `ADMIN` gọi E3, E7, E11 với `:id = 99999999999` (vượt INT) và `:id = 2147483647` | `400` hoặc `404` (`VENUE_NOT_FOUND` / `COURT_NOT_FOUND` / `SPORT_NOT_FOUND`), **không** `500` do Prisma tràn kiểu Int | API – `admin.authz.int.test.ts` | Pass |

### 2. Cụm sân – kiểm tra dữ liệu (AC-03.3, AC-03.5, BR-02..BR-04, ADR-0004)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-010 | AC-03.3, BR-02 | `venueSchema` với `name`: `""`, `"   "`, thiếu | Lỗi `name`: `"Vui lòng nhập tên cụm sân"` | Unit – `venue.schema.test.ts` | Pass |
| TC-011 | BR-02, biên dài | `name`: `"A"` (1), `"AB"` (2), 150 ký tự, 151 ký tự, `"  Sân A  "` | 1 và 151: `"Tên cụm sân cần từ 2 đến 150 ký tự"`; 2 và 150 hợp lệ; bản có khoảng trắng → `"Sân A"` | Unit – `venue.schema.test.ts` | Pass |
| TC-012 | BR-02, biên tiếng Việt | API: `POST` với `name` đúng 150 ký tự có dấu (150 × `"ệ"` NFC), `address` 255 ký tự có dấu | `201`; DB lưu đủ, không cắt, không `500` (cột `VARCHAR(150)`, `VARCHAR(255)` utf8mb4 sau migration) | API – `venue.int.test.ts` | Pass |
| TC-013 | AC-03.3, BR-02 | `address`: `""` / thiếu; 4 ký tự; 5; 255; 256 | Trống: `"Vui lòng nhập địa chỉ"`; 4 và 256: `"Địa chỉ cần từ 5 đến 255 ký tự"`; 5 và 255 hợp lệ | Unit – `venue.schema.test.ts` | Pass |
| TC-014 | BR-02 | `description`: thiếu, `null`, `""`, `"   "`, 2.000 ký tự, 2.001 ký tự | 4 giá trị đầu → `null`; 2.000 hợp lệ; 2.001: `"Mô tả tối đa 2.000 ký tự"` | Unit – `venue.schema.test.ts` | Pass |
| TC-015 | AC-03.5, BR-03 | `slug` hợp lệ: `"san-abc"`, `"abc"` (3), 100 ký tự, `"123"`, `"san-1-2"` | Hợp lệ | Unit – `venue.schema.test.ts` | Pass |
| TC-016 | AC-03.5, BR-03 | `slug` sai: `"ab"` (2), 101 ký tự, `"sân-abc"`, `"san abc"`, `"san_abc"`, `"san@abc"`, `"-san"`, `"san-"`, `"san--abc"`, `"san/abc"` | Mỗi giá trị: lỗi `slug` `"Đường dẫn chỉ gồm chữ thường không dấu, số và dấu gạch ngang (3–100 ký tự)"` | Unit – `venue.schema.test.ts` | Pass |
| TC-017 | BR-03 | `slug`: `""` / thiếu; `"  San-ABC  "` | Trống: `"Vui lòng nhập đường dẫn"`; bản thứ hai hợp lệ, giá trị sau parse `"san-abc"` | Unit – `venue.schema.test.ts` | Pass |
| TC-018 | BR-04 | `openTime` hợp lệ: `"00:00"`, `"06:00"`, `"06:30"`, `"23:00"` | Hợp lệ (kèm `closeTime` phù hợp) | Unit – `venue.schema.test.ts` | Pass |
| TC-019 | AC-03.3, BR-04 (bước 30 phút) | `openTime` sai: `"6:00"`, `"06:15"`, `"06:45"`, `"06:59"`, `"23:30"` (sau 23:00), `"24:00"`, `"25:00"`, `"ab:cd"`, `"06:00:00"`, `" 06:00"`, `600` (số) | Lỗi `openTime` `"Giờ mở cửa không hợp lệ (00:00–23:00, phút 00 hoặc 30)"`, không ném exception | Unit – `venue.schema.test.ts` | Pass |
| TC-020 | BR-04, ADR-0004 | `closeTime` hợp lệ: `"01:00"`, `"23:30"`, `"24:00"` | Hợp lệ (với `openTime` phù hợp); `"24:00"` lưu và trả lại đúng chuỗi `"24:00"` | Unit – `venue.schema.test.ts` | Pass |
| TC-021 | BR-04, ADR-0004 | `closeTime` sai: `"24:30"`, `"24:01"`, `"00:00"`, `"00:30"`, `"23:15"`, `"25:00"` | Lỗi `closeTime` `"Giờ đóng cửa không hợp lệ (01:00–24:00, phút 00 hoặc 30)"` | Unit – `venue.schema.test.ts` | Pass |
| TC-022 | AC-03.3, BR-04 (giờ đóng ≤ giờ mở) | `open/close`: `10:00/10:00`, `10:00/09:00`, `22:00/06:00` (qua nửa đêm) | Lỗi `path: ["closeTime"]` `"Giờ đóng cửa phải sau giờ mở cửa"` | Unit – `venue.schema.test.ts` | Pass |
| TC-023 | BR-04 (tối thiểu 1 giờ) | `10:00/10:30`, `23:00/23:30`; và `10:00/11:00`, `23:00/24:00`, `00:00/24:00` | Hai cặp đầu: `"Khung giờ mở cửa tối thiểu 1 giờ"`; ba cặp sau hợp lệ | Unit – `venue.schema.test.ts` | Pass |
| TC-024 | BR-13 (máy chủ chặn khi giao diện bị bỏ qua) | API `POST /api/admin/venues` (ADMIN) với `name: ""`, `slug: "Sân ABC"`, `openTime: "06:15"`, `closeTime: "24:30"` | `400`; `details` có đủ `name`, `slug`, `openTime`, `closeTime`, câu tiếng Việt như trên; không có dòng mới | API – `venue.int.test.ts` | Pass |
| TC-025 | BR-13, sai kiểu | API `POST`: `name: 123`, `slug: null`, `openTime: ["06:00"]`; body JSON hỏng `{"name":` | `400`, không `500` | API – `venue.int.test.ts` | Pass |
| TC-026 | Design 2 (mass assignment) | API `POST` hợp lệ kèm `isActive: false`, `id: 999999`, `createdAt: "2000-01-01"` | `201`; `isActive = true`, `id ≠ 999999`, `createdAt` là hiện tại | API – `venue.int.test.ts` | Pass |
| TC-027 | BR-02 (mô tả văn bản thường) | API `POST` với `description: "<script>alert(1)</script>"` | `201`, lưu nguyên văn (không lọc, không thực thi); giao diện escape khi hiển thị (Q-QA-03) | API – `venue.int.test.ts` | Pass |

### 3. Cụm sân – thêm, sửa, trùng slug (US-03)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-030 | AC-03.1 | ADMIN `POST /api/admin/venues` `{ name: "Sân Pickleball Ánh Dương", slug: "qa-anh-duong", address: "12 Lê Lợi, Q1", openTime: "06:00", closeTime: "24:00" }` | `201`, `data` dạng VenueDetail: `isActive = true`, `courts: []`, `upcomingBookingCount = 0`, `closeTime = "24:00"`, `description = null` | API – `venue.int.test.ts` | Pass |
| TC-031 | AC-03.2 | `PUT /api/admin/venues/:id` gửi đủ trường, đổi tên, địa chỉ, mô tả, giờ (không có đơn) | `200`, `data` có giá trị mới; DB cập nhật; `isActive` không đổi | API – `venue.int.test.ts` | Pass |
| TC-032 | AC-03.4 (**bắt buộc**) | Có cụm slug `qa-abc`; `POST` cụm khác với `slug: "qa-abc"`, rồi với `"QA-ABC"` | Cả hai `409 SLUG_TAKEN`, `"Đường dẫn này đã được dùng cho cụm sân khác"`; DB 1 dòng slug đó | API – `venue.int.test.ts` | Pass |
| TC-033 | AC-03.4 | Có cụm A (`qa-a`) và B (`qa-b`); `PUT` B đổi slug thành `"Qa-A"` | `409 SLUG_TAKEN`; B giữ nguyên mọi trường (transaction rollback) | API – `venue.int.test.ts` | Pass |
| TC-034 | AC-03.4 (không tự trùng chính mình) | `PUT` cụm A giữ nguyên slug `qa-a`; lần 2 gửi `"QA-A"` | Cả hai `200`, slug lưu `qa-a` | API – `venue.int.test.ts` | Pass |
| TC-035 | BR-02 (tên được trùng) | Tạo 2 cụm cùng tên `"QA Sân Trùng"`, slug khác | Cả hai `201` | API – `venue.int.test.ts` | Pass |
| TC-036 | AC-03.6, design 2.3 (**song song**) | `Promise.all` 2 `POST` cùng `slug: "qa-par"`, dữ liệu như nhau | Đúng 1 × `201`, 1 × `409 SLUG_TAKEN`; không `500`; DB 1 dòng | API – `venue.int.test.ts` | Pass |
| TC-037 | AC-03.4 song song, hoa thường | `Promise.all` 5 `POST`: `"qa-par2"`, `"QA-PAR2"`, `" qa-par2 "`, `"Qa-Par2"`, `"qa-par2"` | 1 × `201`, 4 × `409`; DB 1 dòng | API – `venue.int.test.ts` | Pass |
| TC-038 | AC-03.7 | `PUT /api/admin/venues/999999` body hợp lệ; `GET /api/admin/venues/999999` | Cả hai `404 VENUE_NOT_FOUND`, `"Không tìm thấy cụm sân"`; số dòng `venues` không đổi (không upsert) | API – `venue.int.test.ts` | Pass |
| TC-039 | BR-16 của `auth` (không lộ lỗi kỹ thuật) | Đọc body `409` ở TC-032, TC-036 | Không chứa `P2002`, `Unique constraint`, `venues_slug_key`, `prisma`, stack trace | API – `venue.int.test.ts` | Pass |
| TC-040 | Design 2.14 (`isUniqueViolation`) | `isUniqueViolation(err, "venues_slug_key")` với lỗi `P2002` có `meta.target` khác (ví dụ `courts_venue_id_name_key`), lỗi `P2025`, lỗi thường | Chỉ đúng target mới trả `true`; còn lại `false` (để không đổi nhầm lỗi khác thành `SLUG_TAKEN`) | Unit – `prismaErrors.test.ts` | Pass |
| TC-041 | Design 2.4 | Cụm có 2 sân con: "Sân 1" (có 1 đơn sắp tới + 1 đơn đã qua), "Sân 2" (chỉ có 1 đơn `CANCELLED`); `GET /api/admin/venues/:id` | `200`; `upcomingBookingCount = 1`; "Sân 1": `upcomingBookingCount = 1`, `hasBookings = true`, có `sport { id, name, isActive }`; "Sân 2": `upcomingBookingCount = 0`, `hasBookings = false` | API – `venue.int.test.ts` | Pass |

### 4. Danh sách cụm sân: lọc, tìm, phân trang (US-02, BR-12, Q9)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-050 | AC-02.1, BR-12 | Tạo 3 cụm tên `"QA Bình"`, `"QA Ánh"`, `"QA Cường"` (tạo không theo thứ tự); `GET /api/admin/venues?q=QA ` | Thứ tự `Ánh`, `Bình`, `Cường` (A→Z, `Á` cùng nhóm `A`); mỗi phần tử có `id, name, slug, address, openTime, closeTime, isActive, courtCount, activeCourtCount` | API – `venue.int.test.ts` | Pass |
| TC-051 | BR-12 (thứ tự ổn định) | 3 cụm cùng tên `"QA Trùng"` | Sắp theo `id` tăng dần khi trùng tên; gọi 2 lần ra cùng thứ tự | API – `venue.int.test.ts` | Pass |
| TC-052 | AC-02.1 | Cụm có 3 sân con (1 ngừng) và cụm không có sân con | Lần lượt `courtCount = 3, activeCourtCount = 2` và `0 / 0` | API – `venue.int.test.ts` | Pass |
| TC-053 | AC-02.2 | 2 cụm đang hoạt động, 1 cụm ngừng; gọi `status=active`, `status=inactive`, `status=all`, không có `status` | Đúng 2, 1, 3, 3 cụm (mặc định `all`) | API – `venue.int.test.ts` | Pass |
| TC-054 | AC-02.2, design 2.1 | `status=foo`, `status=ACTIVE` | `400 BAD_REQUEST` (không trả toàn bộ danh sách) | API – `venue.int.test.ts` | Pass |
| TC-055 | AC-02.2, BR-12, TL-7 | Cụm `"QA Sao Mai"` slug `qa-clb-sao-mai`; tìm `q=sao mai`, `q=SAO MAI`, `q=clb-sao`, `q=  sao mai  ` | Cả 4 đều tìm thấy (tên hoặc slug, không phân biệt hoa thường, `q` được trim) | API – `venue.int.test.ts` | Pass |
| TC-056 | Design 2.2 (escape `%`) | Cụm `"QA Giảm 50% tối"` và `"QA Sân 500 chỗ"`; tìm `q=50%` | Chỉ trả `"QA Giảm 50% tối"` (`%` là ký tự thường, không phải ký tự đại diện) | API – `venue.int.test.ts` | Pass |
| TC-057 | Design 2.2 (escape `_`) | Cụm `"QA a_b"` và `"QA axb"`; tìm `q=a_b` | Chỉ trả `"QA a_b"` | API – `venue.int.test.ts` | Pass |
| TC-058 | Biên tìm kiếm | `q=\`, `q='`, `q=%25%25`, `q=<script>` | `200`, không `500`; kết quả chỉ gồm cụm chứa đúng chuỗi đó (thường rỗng) | API – `venue.int.test.ts` | Pass |
| TC-059 | Design 2.1 | `q` 100 ký tự; `q` 101 ký tự | 100: `200`; 101: `400` | API – `venue.int.test.ts` | Pass |
| TC-060 | TL-2 (collation) | Cụm `"QA Sân Đông"`; tìm `q=san dong` | Ghi nhận hành vi: `utf8mb4_unicode_ci` coi `â`=`a` nhưng `Đ` ≠ `D`; kỳ vọng tìm được bằng `q=sân` và `q=san`; `q=san dong` không ra là chấp nhận ở bản 1 (Q-QA-08) | API – `venue.int.test.ts` | Pass |
| TC-061 | BR-12, Q9 (phân trang) | Tạo 25 cụm khớp `q=qa-pg-<uuid>`; gọi `page=1`, `page=2`, `page=3` | `page=1`: 20 phần tử, `meta { page: 1, pageSize: 20, total: 25, totalPages: 2 }`; `page=2`: 5 phần tử, không trùng phần tử trang 1; `page=3`: `data: []`, `total = 25`, `totalPages = 2` | API – `venue.int.test.ts` | Pass |
| TC-062 | Design 2.1, biên | `pageSize=1`, `pageSize=50`; `pageSize=0`, `pageSize=51`, `page=0`, `page=-1`, `page=abc`, `page=1.5` | 2 giá trị đầu `200` đúng số phần tử; còn lại `400 BAD_REQUEST` | API – `venue.int.test.ts` | Pass |
| TC-063 | Design 2.1 | `listVenuesQuery.parse({})` | `{ status: "all", page: 1, pageSize: 20 }`, `q` không có | Unit – `venue.schema.test.ts` | Pass |
| TC-064 | Design 2.14 (`validate` theo nguồn) | `validate(schema, "query")` và `"params"`: dữ liệu đúng → kết quả nằm ở `req.validated.query` / `req.validated.params`; dữ liệu sai → `next(400)` với `details`; mặc định vẫn là `"body"` (auth không vỡ) | Như mô tả | Unit – `validate.test.ts` | Pass |

### 5. Ngừng hoạt động / mở lại cụm sân (US-04, BR-07..BR-09, Q5)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-070 | AC-04.1 | Cụm đang hoạt động, không có đơn; `PATCH /api/admin/venues/:id/status { isActive: false }` | `200`, `data = { id, isActive: false, upcomingBookingCount: 0 }`; DB `is_active = false`; cờ sân con không đổi | API – `venue.int.test.ts` | Pass |
| TC-071 | AC-04.2, BR-09 (đếm đơn sắp tới) | Cụm có 2 sân con: đơn ngày mai `CONFIRMED` (sân 1), đơn ngày mai `PENDING` (sân 2), đơn ngày mai `CANCELLED`, đơn hôm qua `CONFIRMED`, đơn đang diễn ra (bắt đầu 30 phút trước), đơn của **cụm khác**; ngừng cụm | `200`, `upcomingBookingCount = 2`; cả 6 đơn giữ nguyên `status` (không tự huỷ) | API – `venue.int.test.ts` | Pass |
| TC-072 | BR-09, biên thời gian | Đơn bắt đầu đúng `now + 1 phút` và đơn bắt đầu `now − 1 phút` | Đơn thứ nhất được đếm, đơn thứ hai không | API – `venue.int.test.ts` | Pass |
| TC-073 | BR-09, Q-QA-05 | Sân con đã ngừng có 1 đơn sắp tới; ngừng cụm | `upcomingBookingCount` tính cả đơn của sân con đã ngừng (= 1) | API – `venue.int.test.ts` | Pass |
| TC-074 | AC-04.3, BR-08 (sân con giữ trạng thái riêng) | Cụm có "Sân 1" đang hoạt động, "Sân 2" ngừng; ngừng cụm; mở lại cụm `{ isActive: true }` | Sau cả hai bước: "Sân 1" `isActive = true`, "Sân 2" `isActive = false`; cụm `isActive = true` | API – `venue.int.test.ts` | Pass |
| TC-075 | Design 2.6 (idempotent) | Gọi `{ isActive: false }` 2 lần; gọi `{ isActive: true }` cho cụm đang hoạt động | Cả 3 `200`, trạng thái đúng | API – `venue.int.test.ts` | Pass |
| TC-076 | Design 2 (`/status` body) | Body `{}`, `{ isActive: "false" }`, `{ isActive: 0 }`, `{ isActive: null }` | `400`, trạng thái không đổi | API – `venue.int.test.ts` | Pass |
| TC-077 | AC-03.7 | `PATCH /api/admin/venues/999999/status { isActive: false }` | `404 VENUE_NOT_FOUND` | API – `venue.int.test.ts` | Pass |
| TC-078 | Design 2 | `PUT /api/admin/venues/:id` hợp lệ kèm `isActive: false` cho cụm đang hoạt động | `200`, `isActive` vẫn `true` (chỉ đổi qua `/status`) | API – `venue.int.test.ts` | Pass |
| TC-079 | Design 2.5 | Sửa thông tin (PUT) cụm đang ngừng | `200`, `isActive` vẫn `false` | API – `venue.int.test.ts` | Pass |

### 6. Đổi giờ mở cửa khi có đơn ngoài khung (BR-05, TL-6, ADR-0004)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-080 | BR-05 (hàm thuần) | `countOutsideHours(bookings, open, close)` (tên theo `venue.hours.ts`), giờ mới `07:00–22:00`, đơn VN: `06:00–07:00`, `06:30–07:30`, `07:00–08:00`, `21:00–22:00`, `21:30–22:30`, `22:00–23:00` | Ngoài khung: `06:00–07:00`, `06:30–07:30`, `21:30–22:30`, `22:00–23:00` → `4`; chạm mép `07:00` và `22:00` là trong khung | Unit – `venue.hours.test.ts` | Pass |
| TC-081 | ADR-0004 (ca kết thúc `24:00`) | Đơn `23:00–24:00` VN (`16:00Z–17:00Z`); khung `06:00–24:00` rồi khung `06:00–23:30` | Khung 1: `0` (endMinute = 1440 ≤ 1440); khung 2: `1` | Unit – `venue.hours.test.ts` | Pass |
| TC-082 | Múi giờ | Đơn `06:00–07:00` VN ngày mai (= `23:00Z–00:00Z` hôm nay theo UTC); khung mới `06:30–23:00` | Đếm `1` (dùng giờ VN, không dùng giờ UTC) | Unit – `venue.hours.test.ts` | Pass |
| TC-083 | BR-05 (**bắt buộc**) | Cụm `06:00–23:00`, đơn sắp tới `06:00–07:00` VN; `PUT` giờ `07:00–23:00` không gửi `confirmOutsideHours` | `409 HOURS_CONFLICT_BOOKINGS`, `details.count = 1`; giờ trong DB vẫn `06:00–23:00`; các trường khác gửi kèm (tên, slug) cũng **không** được lưu | API – `venue.int.test.ts` | Pass |
| TC-084 | BR-05, TL-6 | Lặp TC-083 với `confirmOutsideHours: true` | `200`, giờ mới `07:00–23:00`; đơn `06:00–07:00` giữ nguyên `status`, `startAt`, `endAt` | API – `venue.int.test.ts` | Pass |
| TC-085 | BR-05 (chỉ đơn sắp tới) | Đơn ngoài khung nhưng `CANCELLED`, và đơn ngoài khung đã qua (hôm qua) | `PUT` giờ mới không có `confirmOutsideHours` → `200` | API – `venue.int.test.ts` | Pass |
| TC-086 | BR-05 (chỉ khi giờ đổi) | Có đơn sắp tới `06:00–07:00`; `PUT` giữ giờ `06:00–23:00`, chỉ đổi tên | `200` (không kiểm tra đơn khi giờ không đổi) | API – `venue.int.test.ts` | Pass |
| TC-087 | BR-05 (mở rộng giờ) | Đơn `06:00–07:00`; đổi giờ `05:00–24:00` | `200`, không cần xác nhận | API – `venue.int.test.ts` | Pass |
| TC-088 | BR-05 (phạm vi cụm) | Đơn ngoài khung thuộc cụm **khác** | Không tính, `PUT` cụm này `200` | API – `venue.int.test.ts` | Pass |
| TC-089 | Design 2.1 | `confirmOutsideHours: "true"` (chuỗi) | `400` | Unit – `venue.schema.test.ts` | Pass |
| TC-090 | ADR-0004, BE-2 | `hhmmToMinutes`: `"00:00"`→0, `"23:30"`→1410, `"24:00"`→1440; `"24:30"`, `"24:01"`, `"25:00"` ném lỗi; `calcPrice` với bảng giá kết thúc `"24:00"` và đơn 23:00 vẫn tìm được giá | Như mô tả; test cũ của `time.test.ts` vẫn pass | Unit – `api/src/utils/time.test.ts` | Pass |

### 7. Sân con (US-05, BR-11, Q7)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-100 | AC-05.1 | ADMIN `POST /api/admin/venues/:id/courts { name: "Sân 3", sportId: <Pickleball đang hoạt động> }` | `201`, `data` CourtItem `isActive = true`, `sport.name = "Pickleball"`; `GET /api/admin/venues/:id` có "Sân 3" | API – `court.int.test.ts` | Pass |
| TC-101 | AC-05.4 | `courtSchema`: `name` `""`, `"   "`, thiếu; `"1"` (1 ký tự); 50; 51 | Trống: `"Vui lòng nhập tên sân con"`; 51: `"Tên sân con tối đa 50 ký tự"`; 1 và 50 hợp lệ | Unit – `court.schema.test.ts` | Pass |
| TC-102 | AC-05.4 | `sportId` thiếu, `null`, `0`, `-1`, `1.5`, `"2"` | Lỗi `sportId`; thiếu: `"Vui lòng chọn môn"` | Unit – `court.schema.test.ts` | Pass |
| TC-103 | Design 2.7 | `sportId` không tồn tại (999999) | `422 INVALID_SPORT`; không có dòng mới | API – `court.int.test.ts` | Pass |
| TC-104 | AC-05.4, Q6 | `sportId` của môn đang ngừng | `422 SPORT_INACTIVE`, `"Môn này đang ngừng hoạt động"`; không có dòng mới | API – `court.int.test.ts` | Pass |
| TC-105 | Design 2.7 | `POST /api/admin/venues/999999/courts` body hợp lệ | `404 VENUE_NOT_FOUND` | API – `court.int.test.ts` | Pass |
| TC-106 | Design 2.7 | Thêm sân con vào cụm **đang ngừng** | `201` (được phép); sân con vẫn không nhận đơn cho tới khi mở lại cụm | API – `court.int.test.ts` | Pass |
| TC-107 | AC-05.3 | Cụm có "Sân 1"; thêm `"Sân 1"`, `"sân 1"`, `"SÂN 1"`, `"  Sân 1  "` | Cả 4: `409 COURT_NAME_TAKEN`, `"Tên sân con đã có trong cụm sân này"` | API – `court.int.test.ts` | Pass |
| TC-108 | TL-2 (không phân biệt dấu) | Cụm có "Sân 1"; thêm `"San 1"` | `409 COURT_NAME_TAKEN` (chấp nhận theo TL-2) | API – `court.int.test.ts` | Pass |
| TC-109 | AC-05.3 | Cụm khác thêm "Sân 1" | `201` | API – `court.int.test.ts` | Pass |
| TC-110 | AC-05.3 (song song) | `Promise.all` 2 `POST` cùng cụm: `"Sân 9"` và `"sân 9"` | 1 × `201`, 1 × `409 COURT_NAME_TAKEN`; không `500`; DB 1 dòng | API – `court.int.test.ts` | Pass |
| TC-111 | AC-05.2 | `PUT /api/admin/courts/:id { name: "Sân VIP", sportId: <môn hiện tại> }` | `200`, tên mới | API – `court.int.test.ts` | Pass |
| TC-112 | AC-05.3 (đổi tên) | Cụm có "Sân 1", "Sân 2"; đổi "Sân 2" thành `"sân 1"`; đổi "Sân 1" thành `"SÂN 1"` | Lần 1: `409 COURT_NAME_TAKEN`, "Sân 2" giữ tên; lần 2: `200` (đổi hoa thường chính mình) | API – `court.int.test.ts` | Pass |
| TC-113 | AC-05.2, BR-11 | Sân con chưa có đơn; đổi `sportId` sang môn khác đang hoạt động | `200`, `sport` mới | API – `court.int.test.ts` | Pass |
| TC-114 | BR-11, Q7 (**bắt buộc**) | Sân con có 1 đơn `CONFIRMED` (sắp tới); đổi môn | `409 COURT_HAS_BOOKINGS`, `"Sân con đã có đơn đặt, không đổi được môn. Hãy tạo sân con mới"`; `sport_id` và `name` trong DB không đổi | API – `court.int.test.ts` | Pass |
| TC-115 | BR-11 ("đơn nào chưa huỷ" gồm cả đơn cũ) | Sân con chỉ có 1 đơn `CHECKED_IN` đã qua; đổi môn | `409 COURT_HAS_BOOKINGS` | API – `court.int.test.ts` | Pass |
| TC-116 | BR-11 | Sân con chỉ có đơn `CANCELLED`; đổi môn | `200` | API – `court.int.test.ts` | Pass |
| TC-117 | Design 2.12 | Đổi môn sang môn ngừng → / môn không tồn tại | `422 SPORT_INACTIVE` / `422 INVALID_SPORT`; dữ liệu không đổi | API – `court.int.test.ts` | Pass |
| TC-118 | Design 2.7 | Sân con thuộc môn nay đã ngừng; `PUT` chỉ đổi tên, giữ `sportId` | `200` (không kiểm tra môn cũ) | API – `court.int.test.ts` | Pass |
| TC-119 | Design 2.7, 2.10 | `PUT /api/admin/courts/999999` | `404 COURT_NOT_FOUND`, `"Không tìm thấy sân con"` | API – `court.int.test.ts` | Pass |
| TC-120 | Mass assignment | `PUT /api/admin/courts/:id` kèm `venueId: <cụm khác>`, `isActive: false` | `200`; sân con vẫn thuộc cụm cũ, `isActive` không đổi | API – `court.int.test.ts` | Pass |
| TC-121 | AC-05.5 | `PATCH /api/admin/courts/:id/status { isActive: false }` với sân con có 2 đơn sắp tới + 1 đơn đã qua | `200`, `data = { id, isActive: false, upcomingBookingCount: 2 }`; 3 đơn giữ nguyên | API – `court.int.test.ts` | Pass |
| TC-122 | AC-05.5 | Mở lại sân con (`isActive: true`); gọi lại lần 2 (idempotent); `PATCH` sân con thuộc cụm đang ngừng | Cả 3 `200` | API – `court.int.test.ts` | Pass |
| TC-123 | Design 2.10 | `PATCH /api/admin/courts/999999/status`; body `{ isActive: "yes" }` | `404 COURT_NOT_FOUND`; `400` | API – `court.int.test.ts` | Pass |

### 8. Môn thể thao (US-06, BR-10, Q6)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-130 | AC-06.1 | `POST /api/admin/sports { name: "QA Tennis" }`; `GET /api/admin/sports` | `201`, `isActive = true`; danh sách có "QA Tennis" với `courtCount = 0` | API – `sport.int.test.ts` | Pass |
| TC-131 | AC-06.5, design 2.9 | Môn có 3 sân con (1 ngừng) + 1 môn ngừng; `GET /api/admin/sports` | Không phân trang; sắp theo `name`; có cả môn ngừng; `courtCount = 3`, `activeCourtCount = 2` | API – `sport.int.test.ts` | Pass |
| TC-132 | AC-06.4 | `sportSchema` `name`: `""`, `"   "`, thiếu; `"A"`; `"AB"`; 50; 51 | Trống: `"Vui lòng nhập tên môn"`; 1 và 51: `"Tên môn cần từ 2 đến 50 ký tự"` (Q-QA-01); 2 và 50 hợp lệ | Unit – `sport.schema.test.ts` | Pass |
| TC-133 | AC-06.3 | Có "QA Pickleball"; thêm `"qa pickleball"`, `" QA Pickleball "`, `"QA PICKLEBALL"` | Cả 3: `409 SPORT_NAME_TAKEN`, `"Môn này đã có"` | API – `sport.int.test.ts` | Pass |
| TC-134 | TL-2 | Có "QA Cầu lông"; thêm `"QA Cau long"` | `409 SPORT_NAME_TAKEN` (chấp nhận theo TL-2) | API – `sport.int.test.ts` | Pass |
| TC-135 | AC-06.3 (song song) | `Promise.all` 2 `POST`: `"QA Squash"` và `"qa squash "` | 1 × `201`, 1 × `409`; DB 1 dòng | API – `sport.int.test.ts` | Pass |
| TC-136 | AC-06.2 | Đổi tên "QA Cầu lông" → "QA Cầu lông đơn"; `GET /api/admin/venues/:id` của cụm có sân con thuộc môn đó | `200`; sân con hiện `sport.name = "QA Cầu lông đơn"` | API – `sport.int.test.ts` | Pass |
| TC-137 | AC-06.3 (đổi tên) | Đổi môn B thành tên môn A (khác hoa thường); đổi môn A thành chính tên mình viết hoa | `409 SPORT_NAME_TAKEN`, B không đổi; `200` | API – `sport.int.test.ts` | Pass |
| TC-138 | Design 2.10 | `PUT /api/admin/sports/999999`, `PATCH /api/admin/sports/999999/status` | `404 SPORT_NOT_FOUND`, `"Không tìm thấy môn"` | API – `sport.int.test.ts` | Pass |
| TC-139 | Q6, design 2.9 | Ngừng môn có sân con; gọi lại lần 2; mở lại | `200` cả 3 lần; cờ của sân con không đổi | API – `sport.int.test.ts` | Pass |
| TC-140 | Mass assignment | `POST /api/admin/sports { name, isActive: false, id: 999 }` | `201`, `isActive = true`, `id ≠ 999` | API – `sport.int.test.ts` | Pass |

### 9. Ảnh hưởng tới đặt sân (BR-08, ADR-0003, design 2.13, TL-5)

Dùng `POST /api/bookings` với khách đăng nhập, sân con có bảng giá cho khung giờ test, giờ ngày mai.

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-150 | BR-08 | Sân con, cụm, môn đều đang hoạt động; đặt 18:00–19:00 | `201` (đặt sân không bị hỏng sau khi đổi câu khoá) | API – `booking.int.test.ts` | Pass |
| TC-151 | AC-05.5, BR-08 (**bắt buộc**) | Ngừng sân con (`PATCH` E8); khách đặt sân đó | `422 COURT_UNAVAILABLE`, `"Sân này đang tạm ngừng nhận đặt, vui lòng chọn sân khác"`; không có booking mới | API – `booking.int.test.ts` | Pass |
| TC-152 | AC-04.1, BR-08 (**bắt buộc**) | Sân con đang hoạt động, ngừng **cụm**; đặt sân con đó | `422 COURT_UNAVAILABLE` | API – `booking.int.test.ts` | Pass |
| TC-153 | Q6, BR-08 (**bắt buộc**) | Sân con, cụm hoạt động, ngừng **môn**; đặt | `422 COURT_UNAVAILABLE` | API – `booking.int.test.ts` | Pass |
| TC-154 | TL-5 | Đặt `courtId = 999999` | `404 NOT_FOUND`, `"Sân không tồn tại"` (khác 422) | API – `booking.int.test.ts` | Pass |
| TC-155 | AC-04.3, AC-05.5 | Cụm có "Sân 1" hoạt động, "Sân 2" ngừng; ngừng rồi mở lại cụm; đặt cả hai | "Sân 1": `201`; "Sân 2": `422 COURT_UNAVAILABLE` | API – `booking.int.test.ts` | Pass |
| TC-156 | AC-05.5 | Mở lại sân con (cụm, môn hoạt động); đặt | `201` | API – `booking.int.test.ts` | Pass |
| TC-157 | Thứ tự kiểm tra | Sân con ngừng, đã có đơn trùng đúng khung giờ; đặt khung đó | `422 COURT_UNAVAILABLE` (kiểm tra trạng thái trước trùng giờ), không `409` | API – `booking.int.test.ts` | Pass |
| TC-158 | AC-04.1 (đơn cũ giữ nguyên) | Có đơn sắp tới; ngừng cụm, ngừng sân con, ngừng môn | Đơn cũ vẫn `CONFIRMED`/`PENDING`, `totalPrice` không đổi | API – `booking.int.test.ts` | Pass |

### 10. Đồng thời (ADR-0001, ADR-0003, design 2.12, 2.13, mục 5)

Mỗi test lặp 10 vòng để tăng cơ hội gặp chạy xen; dùng `Promise.all`. Nếu cần ép thứ tự chắc chắn: mở transaction Prisma giữ `SELECT ... FOR UPDATE` dòng `courts` / `FOR SHARE` dòng `venues`, bắn request admin, kiểm tra request đó chưa xong trong 300 ms, rồi commit.

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-170 | ADR-0001 (**bắt buộc**, hồi quy) | `Promise.all` 2 khách đặt cùng sân, cùng 18:00–19:00 | Đúng 1 × `201`, 1 × `409 BOOKING_CONFLICT`; DB 1 đơn | API – `booking.int.test.ts` | Pass |
| TC-171 | Design 2.13 (`FOR SHARE` không chặn nhau) | `Promise.all` 4 khách đặt 4 sân con khác nhau cùng cụm, cùng môn, cùng giờ | Cả 4 `201`; không deadlock, không `500` | API – `booking.int.test.ts` | Pass |
| TC-172 | Rủi ro mục 5 (**bắt buộc**) – ngừng sân con | `Promise.all([POST /api/bookings (sân A), PATCH /api/admin/courts/A/status {false}])` | PATCH `200`; booking hoặc `201` hoặc `422 COURT_UNAVAILABLE`, không `500`. Nếu `201`: đơn có trong DB và được đếm ở `GET /api/admin/venues/:id` sau đó. Sau cả hai, đặt thêm sân A → `422` | API – `booking.int.test.ts` | Pass |
| TC-173 | Rủi ro mục 5 (**bắt buộc**) – ngừng cụm | Như TC-172 với `PATCH /api/admin/venues/:id/status {false}`, booking ở 2 sân con của cụm | Không `500`, không deadlock (lỗi `1213`); mỗi booking `201` hoặc `422`; sau khi PATCH xong mọi booking mới vào cụm → `422` | API – `booking.int.test.ts` | Pass |
| TC-174 | Rủi ro mục 5 – ngừng môn | Như TC-172 với `PATCH /api/admin/sports/:id/status {false}` | Như TC-173 | API – `booking.int.test.ts` | Pass |
| TC-175 | Design 2.12 (**bắt buộc**) – đổi môn song song đặt sân | Sân con chưa có đơn; `Promise.all([POST /api/bookings, PUT /api/admin/courts/:id {sportId mới}])` | Chỉ 2 kết quả hợp lệ: (booking `201` + PUT `409 COURT_HAS_BOOKINGS`, môn không đổi) hoặc (PUT `200` trước + booking `201` sau trên môn mới). **Không bao giờ**: môn đã đổi trong khi có đơn được tạo trước lúc đổi; không `500` | API – `booking.int.test.ts` | Pass |
| TC-176 | Ép thứ tự (khoá) | Transaction test giữ `FOR SHARE` dòng `venues` (giả lập đơn đang chạy); gọi `PATCH /api/admin/venues/:id/status {false}` | PATCH chưa trả trong 300 ms; commit transaction test → PATCH `200` | API – `booking.int.test.ts` | Pass |
| TC-177 | Design 2.3, 2.7, 2.9 | Gom kiểm tra song song slug / tên sân con / tên môn | Xem TC-036, TC-037, TC-110, TC-135 | – | Pass (xem TC-036, TC-037, TC-110, TC-135; thêm TC-QA-04..06) |

### 11. Tiện ích web, dữ liệu mẫu (BR-03, design 4, BE-9)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-180 | BR-03, Q1 | `slugify`: `"Sân Pickleball Ánh Dương"`, `"Đường Đá"`, `"  A  --  B  "`, `"Sân #1 (VIP)!"`, chuỗi 150 ký tự, `"!!!"` | `san-pickleball-anh-duong`, `duong-da`, `a-b`, `san-1-vip`, tối đa 100 ký tự và không kết thúc bằng `-`, `""` (để người dùng tự nhập) | Unit – `web/src/lib/slugify.test.ts` | Pass |
| TC-181 | Design 2.1 (parity) | Chạy cùng bộ mẫu dữ liệu (TC-010..TC-023, TC-101, TC-102, TC-132) qua schema `web/src/lib/validation/venues.ts` và schema API | Kết quả hợp lệ / không hợp lệ và câu thông báo giống hệt | Unit – `web/src/lib/validation/venues.parity.test.ts` | Pass |
| TC-182 | Design 4 | `formatOpeningHours("06:00", "23:00")`, `("05:30", "24:00")` | `"06:00 – 23:00"`, `"05:30 – 24:00"` (không đổi thành `00:00`) | Unit – `web/src/lib/format.test.ts` | Pass |
| TC-183 | Design 2.10, CLAUDE.md | Bảng lỗi `features/venues/errors.ts`: mọi `error.code` ở mục 2.10 có câu tiếng Việt đúng bảng; `fieldCodes` gắn `SLUG_TAKEN → slug`, `COURT_NAME_TAKEN → name`, `SPORT_NAME_TAKEN → name`, `COURT_HAS_BOOKINGS`, `SPORT_INACTIVE`, `INVALID_SPORT → sportId`; mã lạ → câu chung, không hiện mã HTTP | Như mô tả | Unit – `web/src/features/venues/errors.test.ts` | Pass |
| TC-184 | BE-9 | Chạy `npm run db:seed` 2 lần liên tiếp | Không lỗi; có cụm ngừng "Sân bóng Hoàng Hôn" (`05:30–24:00`) và sân con ngừng "Sân cầu lông 2"; lần 2 đưa cờ về trạng thái chuẩn | Thủ công | Thủ công – chờ nghiệm thu |

### 12. Giao diện (`web/`)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-200 | AC-01.1, BR-01 | Đăng nhập `admin@demo.local`, mở `/admin/venues` ở desktop ≥ 1024px | Menu cột trái đủ 8 mục (Tổng quan, Cụm sân, Bảng giá, Đơn đặt sân, Lịch tổng, Công việc, Nhân viên, Khách hàng); "Cụm sân" có `aria-current="page"` | Unit – `web/src/components/layout/admin/nav-items.test.ts` (danh sách mục, mục đang mở theo pathname) + Thủ công | Pass (unit + Playwright 1280px) |
| TC-201 | AC-01.1 (375px) | DevTools 375px, mở `/admin/venues` | Menu thu gọn thành nút có `aria-label="Mở menu"`; bấm mở `Sheet`, dùng được bằng bàn phím (Tab, Esc đóng); không cuộn ngang trang | Thủ công | Pass (Playwright 375px: nút "Mở menu", Enter mở, Tab ở trong Sheet, Esc đóng) |
| TC-202 | AC-01.2, Q8 | Bấm / Tab tới "Bảng giá", "Công việc"... | Hiện mờ, nhãn "Sắp có", là `span aria-disabled`, không điều hướng, không ra trang lỗi | Unit – `nav.test.ts` + Thủ công | Pass (unit + Playwright) |
| TC-203 | AC-01.3 | Chưa đăng nhập mở `/admin/venues?status=inactive` | Chuyển `/login?next=...`; đăng nhập admin xong quay lại đúng `/admin/venues?status=inactive` | Thủ công (proxy đã có test ở `auth`) | Pass (Playwright) |
| TC-204 | AC-01.4 (**bắt buộc**) | Đăng nhập `staff@demo.local`, rồi `customer@demo.local`, mở `/admin/venues`, `/admin/venues/new`, `/admin/venues/1` | Trang "Bạn không có quyền truy cập trang này" + nút về trang mặc định (`/staff` / trang khách); **không** có menu admin, không có dữ liệu cụm sân trong HTML (xem nguồn trang) và không có request `/api/admin/*` nào trả 200 trong tab Network | Thủ công | Pass (Playwright, staff + customer, 3 trang) |
| TC-205 | AC-02.1 | Admin mở `/admin/venues` với dữ liệu seed | Mỗi cụm: tên, địa chỉ, `06:00 – 23:00`, "2/3 sân đang hoạt động", badge "Đang hoạt động" / "Ngừng hoạt động"; A→Z; mobile hiện dạng thẻ, desktop dạng bảng | Thủ công | Pass (Playwright 1280 bảng / 375 thẻ) |
| TC-206 | AC-02.4 (4 trạng thái – tải, lỗi) | Network "Slow 3G": thấy skeleton; tắt API (`Ctrl+C` server) rồi tải lại | Skeleton 5 dòng; lỗi: "Không tải được danh sách cụm sân" + nút "Thử lại"; bật lại API, bấm "Thử lại" → có dữ liệu. Không hiện mã HTTP | Thủ công | Pass (mô phỏng bằng Playwright: trễ 2,5 s, API 500, mất kết nối) · tắt API thật: Thủ công – chờ nghiệm thu |
| TC-207 | AC-02.3 (rỗng) | DB không có cụm nào (DB test riêng); và lọc `q=khongtontai` | Rỗng: "Chưa có cụm sân nào" + nút "Thêm cụm sân"; rỗng do lọc: "Không có cụm sân phù hợp" + "Xoá bộ lọc" | Thủ công | Pass (Playwright; DB rỗng mô phỏng bằng response rỗng) |
| TC-208 | AC-02.2, BR-12 | Gõ tìm, đổi bộ lọc trạng thái, sang trang 2, rồi F5 và copy URL sang tab khác | Bộ lọc nằm trên URL, F5 / tab mới giữ nguyên; tìm có debounce (không gọi API mỗi phím); `page` vượt trang cuối → tự về trang cuối | Thủ công | Pass (Playwright: 1 request khi gõ 7 ký tự) |
| TC-209 | AC-03.1, Q1 | `/admin/venues/new`: gõ tên "Sân Pickleball Ánh Dương"; sau đó sửa tay ô slug rồi sửa tên tiếp | Slug tự điền `san-pickleball-anh-duong`; sau khi sửa tay, đổi tên không ghi đè slug; Lưu → toast "Đã thêm cụm sân", chuyển `/admin/venues/[id]` | Thủ công | Pass (Playwright) |
| TC-210 | AC-03.3, AC-03.5 (form lỗi tiếng Việt) | Để trống tên, địa chỉ; slug `"Sân ABC"`; chọn giờ đóng ≤ giờ mở | Không gửi request; dưới từng ô: "Vui lòng nhập tên cụm sân", "Vui lòng nhập địa chỉ", câu slug, "Giờ đóng cửa phải sau giờ mở cửa"; ô lỗi có `aria-invalid` và liên kết câu lỗi | Thủ công | **Đã sửa – chờ kiểm lại** (BUG-01, `9537e07`) |
| TC-211 | BR-04 | Mở ô chọn giờ | Giờ mở chỉ có mốc 30 phút `00:00`…`23:00`; giờ đóng `01:00`…`24:00`; không gõ được `24:30` | Thủ công | Pass (Playwright: 47 mốc mỗi ô) |
| TC-212 | AC-03.4 (lỗi máy chủ theo `error.code`) | Tạo cụm với slug của cụm seed (`clb-pickleball-sao-mai`) | Câu "Đường dẫn này đã được dùng cho cụm sân khác" hiện **dưới ô slug** (không phải toast chung), không hiện `409` | Unit – `errors.test.ts` (map) + Thủ công | Pass (unit + Playwright) |
| TC-213 | AC-03.6 | Network "Slow 3G", bấm "Lưu" 2–3 lần nhanh | Nút bị khoá khi đang gửi; chỉ 1 request `POST`, chỉ 1 cụm | Thủ công | Pass (Playwright, POST trễ 2 s: 1 request) |
| TC-214 | Q2, design 4 | Ở `/admin/venues/[id]` sửa ô slug | Hiện cảnh báo "Link cũ sẽ không còn dùng được" | Thủ công | Pass (Playwright) |
| TC-215 | BR-05, TL-6 | Cụm có đơn sắp tới 06:00; đổi giờ mở `07:00`, Lưu | Hộp thoại "Có 1 đơn sắp tới nằm ngoài giờ mở cửa mới. Các đơn này vẫn giữ nguyên. Vẫn lưu?"; Huỷ → không lưu; Đồng ý → lưu, toast "Đã lưu thay đổi" | Thủ công | Pass (Playwright, 409 giả lập) · với đơn thật: Thủ công – chờ nghiệm thu |
| TC-216 | AC-04.1, AC-04.2, TL-4 | Bấm "Ngừng hoạt động" ở trang chi tiết cụm có đơn sắp tới | Alert-dialog "Cụm sân còn N đơn sắp tới. Các đơn này vẫn giữ nguyên" (N đúng số mới nhất); Đồng ý → badge đổi, banner "Cụm sân đang ngừng hoạt động – các sân con không nhận đơn mới"; nút "Mở lại" hoạt động. Không có nút ngừng ở từng dòng danh sách | Thủ công | Pass (Playwright) |
| TC-217 | AC-04.4, BR-07 | Rà mọi màn hình cụm sân, sân con, môn | Không có nút / mục "Xoá" | Thủ công | Pass (Playwright) |
| TC-218 | AC-05.x, design 4 | Chi tiết cụm: thêm sân con (ô môn chỉ liệt kê môn đang hoạt động); sửa sân con có đơn | Ô "Môn" bị khoá kèm chú thích; trùng tên → "Tên sân con đã có trong cụm sân này" dưới ô tên; sân con sắp xếp "Sân 2" trước "Sân 10"; rỗng → "Cụm sân chưa có sân con nào" + "Thêm sân con" | Thủ công | Pass (Playwright) |
| TC-219 | 4 trạng thái chi tiết cụm | `/admin/venues/[id]`: Slow 3G, tắt API, id không tồn tại `/admin/venues/999999` | Skeleton form + 3 dòng; lỗi + "Thử lại"; 404: "Không tìm thấy cụm sân" + link về danh sách | Thủ công | Pass (Playwright; lỗi mô phỏng bằng API 500) |
| TC-220 | US-06, Q11 | Tab "Môn thể thao" (`?tab=sports`): thêm, đổi tên, trùng tên, ngừng / mở lại; 4 trạng thái | Câu lỗi "Vui lòng nhập tên môn" / "Môn này đã có"; hộp thoại ngừng ghi "N sân con thuộc môn này sẽ không nhận đơn mới"; đổi tên xong chi tiết cụm hiện tên mới (AC-06.2, invalidate query) | Thủ công | Pass (Playwright) |
| TC-221 | 375px toàn bộ | DevTools 375px qua `/admin/venues`, `/new`, `/[id]`, tab môn, các dialog | Không cuộn ngang, nút bấm ≥ 44px, dialog vừa màn hình | Thủ công | **Đã sửa – chờ kiểm lại** (BUG-02, `867d3ab`) |
| TC-222 | BR-14, SEO | Xem nguồn `/admin/venues` và `/admin/venues/1`; mở `/robots.txt` | Có `<meta name="robots" content="noindex...">`; `robots.txt` chặn `/admin`; đúng một `h1` mỗi trang | Thủ công (`app/private-pages.test.ts` đã có kiểm tra layout `/admin`) | Pass (Playwright) |
| TC-223 | Phiên hết khi đang thao tác | Đang ở form sửa, xoá cookie trong DevTools rồi bấm Lưu | Chuyển `/login?next=/admin/venues/[id]`, không hiện lỗi kỹ thuật | Thủ công | Pass (Playwright, xoá cookie trong context) |

### 13. Kiểm tra bằng Postman (thủ công phía API, chờ nghiệm thu)

Thư mục **Admin – Cụm sân / Sân con / Môn** trong `docs/api/sports-facility.postman_collection.json`.

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-240 | AC-01.5 | Đăng nhập `customer@demo.local` rồi `staff@demo.local` (**Xác thực → Đăng nhập**), chạy các request **Thêm cụm sân**, **Ngừng hoạt động cụm sân**, **Thêm môn** | `403 FORBIDDEN`; xoá cookie → `401` | Thủ công | Thủ công – chờ nghiệm thu |
| TC-241 | US-03..US-06 | Đăng nhập `admin@demo.local`, chạy lần lượt cả thư mục bằng Collection Runner | Mã trạng thái đúng như mô tả trong từng request; không request nào `500` | Thủ công | Thủ công – chờ nghiệm thu |
| TC-242 | BR-08 | Admin **Ngừng hoạt động sân con** "Sân cầu lông 1"; khách **Đặt sân → Tạo đơn** cho sân đó | `422 COURT_UNAVAILABLE`; mở lại → đặt được `201` | Thủ công | Thủ công – chờ nghiệm thu |

## Tổng hợp

| Nhóm | Số TC | Unit | API | Thủ công |
| --- | --- | --- | --- | --- |
| 1. Phân quyền | 9 | 0 | 9 | 0 |
| 2. Cụm sân – dữ liệu | 18 | 13 | 5 | 0 |
| 3. Cụm sân – thêm, sửa, slug | 12 | 1 | 11 | 0 |
| 4. Danh sách | 15 | 2 | 13 | 0 |
| 5. Ngừng / mở lại cụm | 10 | 0 | 10 | 0 |
| 6. Giờ mở cửa | 11 | 5 | 6 | 0 |
| 7. Sân con | 24 | 2 | 22 | 0 |
| 8. Môn | 11 | 1 | 10 | 0 |
| 9. Ảnh hưởng đặt sân | 9 | 0 | 9 | 0 |
| 10. Đồng thời | 8 (TC-177 chỉ tham chiếu) | 0 | 7 | 0 |
| 11. Tiện ích web, seed | 5 | 4 | 0 | 1 |
| 12. Giao diện | 24 | 0 (3 TC có thêm unit hỗ trợ) | 0 | 24 |
| 13. Postman | 3 | 0 | 0 | 3 |
| **Tổng** | **159** (158 TC thực + 1 tham chiếu) | **28** | **102** | **28** |

Nhóm cần chú ý: bảo mật / phân quyền 18 (TC-001..TC-009, TC-026, TC-027, TC-039, TC-120, TC-140, TC-204, TC-222, TC-223, TC-240) · đồng thời 11 (TC-036, TC-037, TC-110, TC-135, TC-170..TC-176) · ảnh hưởng đặt sân 9 (TC-150..TC-158). TC-200, TC-202, TC-212 tính là Thủ công nhưng có thêm unit test hỗ trợ.

## Câu hỏi cho BA

Tất cả đã chốt theo đề xuất (chủ dự án, 2026-11-08); xem mục 5 `requirements.md`.

- [x] **Q-QA-01 (lệch câu chữ)** AC-06.4 ghi tên môn quá dài báo "Tên môn tối đa 50 ký tự", nhưng design 2.1 dùng "Tên môn cần từ 2 đến 50 ký tự" (vì BR-10 có thêm tối thiểu 2). Đề xuất: dùng câu của design (bao được cả hai biên), BA sửa AC-06.4 cho khớp. TC-132 viết theo design. **Đã chốt (2026-11-08):** Dùng "Tên môn cần từ 2 đến 50 ký tự"; AC-06.4 đã sửa.
- [x] **Q-QA-02 (khoảng trống nghiệp vụ)** BR-05 nói giờ mở cửa mới "chỉ áp dụng cho đơn đặt mới", nhưng `POST /api/bookings` hiện **không** kiểm tra giờ đặt nằm trong giờ mở cửa của cụm, và design 2.13 không thêm kiểm tra này. Nghĩa là đổi giờ mở cửa ở bước này chưa có tác dụng gì với đặt sân. Đề xuất: ghi rõ trong requirements là kiểm tra "đơn nằm trong giờ mở cửa" làm ở bước đặt sân (bước 5) kèm mã lỗi riêng (ví dụ `OUTSIDE_OPENING_HOURS`); ở bước này chỉ nghiệm thu phần cảnh báo (TC-080..TC-088). **Đã chốt (2026-11-08):** Kiểm tra đơn nằm trong giờ mở cửa làm ở bước 5 (Đặt sân) với mã lỗi riêng; bước này chỉ nghiệm thu cảnh báo (TC-080..TC-088). Đã ghi BR-05 và `docs/roadmap.md` bước 5.
- [x] **Q-QA-03** BR-02 ghi mô tả là "văn bản thường (không HTML)": nghĩa là **từ chối** khi có thẻ HTML, hay **nhận và lưu nguyên văn**, hiển thị dạng chữ (design, mục 5)? Đề xuất: nhận và lưu nguyên văn (TC-027), không lọc; bước 4 escape khi đưa vào JSON-LD. **Đã chốt (2026-11-08):** Lưu nguyên văn, escape khi hiển thị (kể cả JSON-LD bước 4); BR-02 đã sửa.
- [x] **Q-QA-04** AC-02.1 "số sân con đang hoạt động / tổng": chỉ tính cờ của sân con, hay tính sân thật sự nhận đơn (trừ cả sân con thuộc môn đang ngừng)? Ví dụ cụm có 3 sân, 1 sân thuộc môn đã ngừng: hiện "3/3" hay "2/3"? Đề xuất: chỉ tính cờ của sân con (đơn giản, khớp design 2.2); badge môn ngừng hiện riêng ở trang chi tiết. **Đã chốt (2026-11-08):** Chỉ đếm cờ của sân con ("3/3" trong ví dụ); AC-02.1 đã sửa.
- [x] **Q-QA-05** "Cụm sân còn N đơn sắp tới" (AC-04.2): N có tính đơn của sân con **đã ngừng** trong cụm không? Đề xuất: có, vì các đơn đó vẫn diễn ra (TC-073). **Đã chốt (2026-11-08):** Có tính (TC-073); AC-04.2 đã sửa.
- [x] **Q-QA-06** Mở lại sân con (AC-05.5) khi môn của nó đang ngừng: cho phép (sân vẫn không nhận đơn vì môn ngừng) hay chặn? Đề xuất: cho phép, giao diện hiện chú thích "Môn đang ngừng – sân chưa nhận đơn". Tương tự: có cho tạo sân con mới trong cụm đang ngừng không (design nói có, TC-106)? **Đã chốt (2026-11-08):** Cho phép cả hai, kèm chú thích "chưa nhận đơn"; thêm AC-05.6.
- [x] **Q-QA-07 (độ dài theo ký tự hay mã Unicode)** Tên tiếng Việt gõ bằng một số bộ gõ / copy từ macOS ở dạng tổ hợp (NFD), ví dụ "ệ" thành 3 mã. Zod đếm theo mã nên tên 60 chữ có dấu dạng NFD có thể bị báo "quá 50 ký tự" dù người dùng thấy ít hơn, và "Sân 1" dạng NFC / NFD có thể không bị coi là trùng. Đề xuất: chuẩn hoá `normalize("NFC")` trước khi đếm và lưu (cho cả `name`, `address`, `description`) – thêm vào schema chung; QA sẽ thêm test NFD khi có code. **Đã chốt (2026-11-08):** Chuẩn hoá NFC trước khi kiểm tra và lưu; BR-02 đã sửa. QA thêm test NFD khi có code.
- [x] **Q-QA-08** Tìm kiếm theo tên (AC-02.2) có cần tìm **không dấu** không (gõ "anh duong" ra "Ánh Dương")? Collation hiện tại khớp phần lớn chữ có dấu nhưng **không** khớp `đ`/`d`. Đề xuất: chấp nhận hành vi của collation ở bản 1, ghi nhận trong TC-060; tìm không dấu hoàn toàn để bước 4 (trang công khai) nếu cần. **Đã chốt (2026-11-08):** Không hỗ trợ tìm không dấu ở bản 1; BR-12 đã sửa.
- [x] **Q-QA-09 (cho Tech Lead)** `409 HOURS_CONFLICT_BOOKINGS` trả `details: { count }` (object), trong khi `400` trả `details` là mảng `[{ field, message }]`. Frontend phải phân biệt theo `code`. Đề xuất: giữ nguyên nhưng ghi rõ kiểu trong `types.ts` và test `errors.test.ts`; hoặc đổi thành `details: [{ field: "count", message: "1" }]` – QA nghiêng về giữ object vì dễ đọc. **Đã chốt (2026-11-08):** Giữ `details: { count }` (object); ghi kiểu trong `types.ts`, test `errors.test.ts`.
- [x] **Q-QA-10** Ngừng sân con / cụm song song với đơn đang tạo (TC-172): nếu đơn được commit ngay trước lệnh ngừng, `upcomingBookingCount` trong response `PATCH` có phải tính đơn đó không? Đề xuất: không bắt buộc chính xác tuyệt đối trong response `PATCH`; con số đúng nằm ở `GET /api/admin/venues/:id` tải lại sau đó (QA kiểm theo cách này). **Đã chốt (2026-11-08):** Không cần chính xác tuyệt đối trong response `PATCH`; kiểm qua `GET /api/admin/venues/:id` sau đó. BR-09 đã ghi chú.

## Test QA bổ sung (lần chạy 2026-11-08)

File `api/src/modules/venues/venue.qa-edge.int.test.ts` (19 test, chạy lặp 5 lần không lỗi chập chờn):

| Mã | Nội dung | Kết quả |
| --- | --- | --- |
| TC-QA-01 | Q-QA-07 qua API: tên / địa chỉ / mô tả gửi dạng NFD được lưu NFC; tên 150 chữ NFD vẫn `201`; "Sân 1" NFD trùng "Sân 1" NFC → `409 COURT_NAME_TAKEN` (thêm và đổi tên); môn NFD trùng → `409 SPORT_NAME_TAKEN` | Pass |
| TC-QA-02 | Tham số query lặp (`?q=a&q=b`, `page`, `pageSize`, `status`) → `400 BAD_REQUEST`; `q[x]=1` không `500` | Pass |
| TC-QA-03 | Body > 100kb → `413 PAYLOAD_TOO_LARGE`; `Content-Type: text/plain` → `400`, không tạo; body JSON là mảng / `null` / chuỗi → `400` | Pass |
| TC-QA-04 | 2 `PUT` song song đổi slug 2 cụm thành cùng slug → 1 × `200`, 1 × `409 SLUG_TAKEN` | Pass |
| TC-QA-05 | 2 `PUT` song song đổi tên 2 sân con cùng cụm thành "Sân X" / "sân x" → 1 × `200`, 1 × `409` | Pass |
| TC-QA-06 | 2 `PUT` song song đổi tên 2 môn thành cùng tên → 1 × `200`, 1 × `409` | Pass |
| TC-QA-07 | `PATCH /status` kèm `name`, `slug` → chỉ đổi `isActive` | Pass |
| TC-QA-08 | Admin xem chi tiết cụm đang ngừng → `200` | Pass |

**Dữ liệu QA tạo trên DB dev khi chạy giao diện** (không xoá được qua API vì BR-07; đã đặt ngừng hoạt động): cụm #6 "QA Sân Pickleball Ánh Dương" (`qa-anh-duong-hend`, 3 sân con "Sân 2", "Sân 10", "Sân QA"), cụm #7 "QA Bấm nhanh hend" (`qa-bam-nhanh-hend`), môn #5 "QA Môn hend đơn". Chạy lại `npm run db:seed` không xoá các dòng này; muốn dọn thì xoá tay trong Prisma Studio (court → venue → sport).

## Bug

### BUG-01 – Lỗi "Giờ đóng cửa phải sau giờ mở cửa" không hiện cùng các lỗi khác (TC-210) · Mức độ: **Thấp**

- **Trạng thái:** Đã sửa – chờ kiểm lại (commit `9537e07`). `venueSchema` = `z.intersection(venueFieldsSchema, openingHoursCheck)`: kiểm cặp giờ chạy độc lập nên lỗi giờ hiện cùng lỗi tên / địa chỉ (`when` của superRefine không đủ vì ô trống dùng `abort`). Đổi giờ mở sau khi đã bấm Lưu thì kiểm lại ô giờ đóng. Test: `venues.parity.test.ts` (nhóm "venueSchema báo lỗi giờ cả khi ô khác đang lỗi" + ca BUG-01 so với API: lỗi API là tập con lỗi web). Đã chạy lại bằng Playwright 375px: đủ 4 câu, ô giờ đóng `aria-invalid="true"`.

- **File:** `web/src/lib/validation/venues.ts` (`venueSchema` dùng `.superRefine(checkOpeningHours)` trên `z.object`); hiển thị ở `web/src/features/venues/components/venue-form.tsx`.
- **Bước tái hiện:** đăng nhập admin, mở `/admin/venues/new`; để trống tên và địa chỉ, chọn giờ đóng `06:00` (bằng giờ mở mặc định `06:00`); bấm "Lưu".
- **Mong đợi (TC-210):** hiện cùng lúc 4 câu dưới từng ô, gồm "Giờ đóng cửa phải sau giờ mở cửa" dưới ô giờ đóng (có `aria-invalid`).
- **Thực tế:** chỉ hiện 3 lỗi (tên, slug, địa chỉ); ô giờ đóng không có lỗi, `aria-invalid="false"`. Chỉ sau khi sửa hết các ô khác và bấm "Lưu" lần 2 mới hiện "Giờ đóng cửa phải sau giờ mở cửa". Không gửi request nào (dữ liệu sai không lọt lên máy chủ).
- **Nguyên nhân:** Zod không chạy `superRefine` của object khi một trường bên trong đã lỗi. Phía API cùng hành vi (không ảnh hưởng, vì API chỉ là lớp chặn thứ hai).
- **Gợi ý:** kiểm giờ đóng / giờ mở ở mức trường (ví dụ `z.object(...).check(...)` với `when` trong Zod 4, hoặc tách bước kiểm cặp giờ chạy riêng trong resolver) để lỗi giờ hiện cùng lúc với lỗi khác; giữ parity với API (TC-181).

### BUG-02 – Ô nhập và ô chọn trên điện thoại cao 32px, dưới mức 44px (TC-221) · Mức độ: **Trung bình**

- **Trạng thái:** Đã sửa – chờ kiểm lại (commit `867d3ab`). `web/src/lib/touch.ts` (`TOUCH_TARGET` = `h-11 lg:h-9`) dùng cho TextField, SelectField, ô tìm, tab, nút đóng Dialog / Sheet, link quay lại (`BackLink`), logo và nút ở header. Playwright 375px: `/admin/venues`, tab môn, `/new`, `/1`, hộp thoại thêm sân con, menu Sheet không còn phần tử bấm được dưới 44px, không cuộn ngang; 1280px ô nhập / ô chọn 36px.

- **File:** `web/src/components/ui/input.tsx` (`h-8`), `web/src/components/ui/select.tsx` (`data-[size=default]:h-8`), `web/src/components/ui/tabs.tsx` (trigger 36px), ô lọc trạng thái `#venue-status` trong `web/src/features/venues/components/venue-list.tsx`, nút "Đóng" của dialog (`web/src/components/ui/dialog.tsx`, 28px).
- **Bước tái hiện:** Playwright / DevTools 375px, đăng nhập admin, mở `/admin/venues`, `/admin/venues/new`, `/admin/venues/1`, tab "Môn thể thao", hộp thoại "Thêm sân con"; đo chiều cao phần tử bấm được.
- **Mong đợi (TC-221, docs/plan.md 6.2 ưu tiên mobile):** phần tử bấm được ≥ 44px.
- **Thực tế:** các nút hành động dùng `TOUCH_BUTTON` đạt 44px, nhưng: `input#venue-name`, `#venue-slug`, `#venue-address`, `#court-name` 32px; ô chọn `#venue-open-time`, `#venue-close-time`, `#court-sport`, `#venue-status` 32px; tab "Cụm sân" / "Môn thể thao" 36px; ô tìm `#venue-search` 40px; nút "Đóng" (X) của dialog 28px; link "Danh sách cụm sân" cao 20px; nút menu người dùng ở header 28px. Không có cuộn ngang, dialog vừa màn hình (phần này Pass).
- **Gợi ý:** thêm lớp `h-11 lg:h-8` (hoặc tương đương) cho `Input`, `SelectTrigger`, `TabsTrigger` dùng trong khu vực quản trị, và vùng bấm tối thiểu 44px cho nút đóng dialog và link quay lại.

## Kết quả lệnh

Chạy 2026-11-08 trên Windows, MySQL local cổng 3307 (database test `*_test`):

| Lệnh | Kết quả |
| --- | --- |
| `cd api && npm run lint` | Pass, 0 lỗi |
| `cd api && npm run typecheck` | Pass |
| `cd api && npm test` | Pass – 27 file, **528 test** (509 có sẵn + 19 test QA bổ sung) |
| `cd web && npm run lint` | Pass, 0 lỗi |
| `cd web && npm run typecheck` | Pass |
| `cd web && npm test` | Pass – 17 file, **474 test** |
| `cd web && npm run build` | Pass (14 route, Proxy) |
