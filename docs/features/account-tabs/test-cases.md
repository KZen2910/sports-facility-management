# Test case: Hồ sơ dạng tab (account-tabs)

- **Slug:** `account-tabs`
- **Yêu cầu:** [requirements.md](requirements.md) · **Thiết kế:** [design.md](design.md) (mục 1–9, test bắt buộc ở 9.9) · **ADR:** [ADR-0029](../../adr/0029-anh-ho-so-cot-fk-tren-users-va-tai-la-ap-dung.md), [ADR-0030](../../adr/0030-bang-phien-dang-nhap-sessions-va-claim-sid.md)
- **Lần chạy gần nhất:** 2026-12-13 – loại A: toàn bộ có test tự động, file mới/sửa chạy xanh (35/35); loại V: 23 file web liên quan xanh (232/232); loại E chạy ở CI; T chờ nghiệm thu
- **Phạm vi:** API (`/api/me`, `/api/me/media/*`, `/api/me/notification-preferences`, `/api/me/sessions`, auth, dispatcher email, job dọn) + web (`/account/<tab>`, header). Số TC bắt đầu từ TC-835 (TC-680..834 thuộc `media-upload`).

**Quy ước cột "Loại":** `A` = Vitest + Supertest API / tích hợp (DB test thật, `fakeStorage`, không gọi Cloudinary) · `V` = Vitest web (hàm thuần / Testing Library / test tĩnh) · `E` = E2E Playwright (Cloudinary giả lập bằng `page.route`) · `T` = Thủ công, chờ nghiệm thu.
Tên file test là dự kiến. Viết tắt: CUS (Khách), STAFF, ADMIN, DEMO (tài khoản trong `DEMO_READONLY_EMAILS`, xem `docs/api/README.md`). "Kết quả" ban đầu là `Chưa chạy` (hoặc `Thủ công – chờ nghiệm thu`).
File dự kiến viết tắt: `me.profile.int` = `api/src/modules/me/me.profile.int.test.ts`; `me.media.int` = `api/src/modules/me/me.media.int.test.ts`; `sessions.int` = `api/src/lib/sessions/sessions.int.test.ts`; `notifPrefs.int` = `api/src/modules/me/notificationPrefs.int.test.ts`; `account.web` = `web/src/features/account/*.test.tsx`; `account.e2e` = `web/e2e/account-tabs.spec.ts`.

## Danh sách test case

### 1. Tab, route, quyền, noindex (US-01, US-05)

| Mã | AC / BR | Loại | Bước | Kết quả mong đợi | Cách chạy | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-835 | AC-01.1, BR-01 | V | `tabsFor(role)` với CUS / STAFF / ADMIN | CUS: profile, password, sessions, notifications, ai, bookings (đúng thứ tự); STAFF, ADMIN: profile, password, sessions, ai | `account.web` (`tabs.test.ts`) | Đạt – tabs.test.ts |
| TC-836 | AC-01.1 | E | Đăng nhập CUS, mở `/account` | Chuyển `/account/profile`, h1 "Thông tin cá nhân" | `account.e2e` | Chưa chạy |
| TC-837 | AC-01.2 | E | Bấm tab Đổi mật khẩu, bấm Quay lại, tải lại | URL đổi theo, tab đang chọn có `aria-current="page"`, Back về tab trước, tải lại giữ đúng tab | `account.e2e` | Chưa chạy |
| TC-838 | AC-01.2 | V | `activeTab("/account/bookings?tab=past")` | Trả `bookings` (khớp tiền tố) | `account.web` (`tabs.test.ts`) | Chưa chạy |
| TC-839 | AC-01.3 | E | Viewport 375px mở `/account/sessions` | Thanh tab cuộn ngang, không tràn trang, tab đang chọn nằm trong tầm nhìn; ≥ 1024px tab dạng cột trái | `account.e2e` | Chưa chạy |
| TC-840 | AC-01.3 | T | Dùng bàn phím (Tab, Enter) đi qua thanh tab trên điện thoại thật | Focus nhìn thấy rõ, Enter chuyển tab | Thủ công | Thủ công – chờ nghiệm thu |
| TC-841 | AC-01.4 | E | Chưa đăng nhập mở `/account/password` | Chuyển `/login?next=/account/password` | `account.e2e` | Chưa chạy |
| TC-842 | AC-01.4 | E | STAFF và ADMIN mở `/account/bookings`, `/account/notifications` | Báo không có quyền, vẫn trong khung hồ sơ, thanh tab không có hai tab này | `account.e2e` | Chưa chạy |
| TC-843 | AC-01.5 | E | Mở `/account/abc` khi đã đăng nhập | Trang 404 chung | `account.e2e` | Chưa chạy |
| TC-844 | AC-01.6, BR-12 | V | Render từng trang tab | Đúng 1 `h1`, `title` riêng theo tab, layout `/account` có `robots: { index: false }` | `account.web` (`tabs.pages.test.tsx`) | Chưa chạy |
| TC-845 | AC-01.6 | V | Đọc `app/robots.ts` | Có chặn `/account` | `account.web` | Đạt – robots.test.ts |
| TC-846 | AC-01.7, AC-05.3 | V | Quét `mcp-section`, `change-password-form`, `errors.ts` | Không còn chuỗi cứng `next=/account`; link đăng nhập dùng `usePathname()` | `account.web` (test tĩnh) | Chưa chạy |
| TC-847 | AC-01.7 | E | Ở `/account/ai` khi phiên hết hạn (xoá cookie), bấm tạo token | Chuyển `/login?next=/account/ai` | `account.e2e` | Chưa chạy |
| TC-848 | AC-01.7 | V | Test cũ của đổi mật khẩu, MCP (kiểm tra, rate limit, báo thu hồi token) | Vẫn xanh nguyên, chỉ thêm câu "Các thiết bị khác sẽ bị đăng xuất" | Test cũ + `account.web` | Chưa chạy |
| TC-849 | AC-05.1, AC-02.1 | V | Render `ProfileHeader` + form profile cho ADMIN | Có avatar, tên, email; KHÔNG có chữ vai trò ("Quản lý", "ADMIN"); email chỉ đọc | `account.web` | Chưa chạy |
| TC-850 | AC-05.2, AC-05.4 | V | Mỗi tab: giả lập tải / lỗi / rỗng / có dữ liệu | Có skeleton, lỗi kèm "Thử lại" (bấm gọi lại), rỗng, dữ liệu; lỗi tiếng Việt theo `error.code`, không có mã HTTP | `account.web` | Chưa chạy |
| TC-851 | AC-05.3 | E | Đang ở `/account/sessions`, phiên bị thu hồi ở nơi khác, bấm thao tác | Chuyển `/login?next=/account/sessions` | `account.e2e` | Chưa chạy |

### 2. `PATCH /api/me`: thông tin cá nhân (US-02)

| Mã | AC / BR | Loại | Bước | Kết quả mong đợi | Cách chạy | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-852 | AC-02.2, BR-02 | A | CUS gửi name, phone, `birthDate: "1995-07-20"`, `gender: "FEMALE"` | 200 `PublicUser` đủ 10 trường, giá trị đúng; DB `birth_date` là ngày 1995-07-20 | `me.profile.int` | Đạt – me.profileFields.int |
| TC-853 | BR-03 | A | Ghi `birthDate` rồi đọc lại `GET /api/auth/me` với `TZ=Asia/Ho_Chi_Minh` và `TZ=America/New_York` (`1990-12-31`, `2000-02-29`) | Cả hai múi giờ trả đúng chuỗi đã gửi, không lệch 1 ngày | `me.profile.int` | Đạt – me.profileFields.int |
| TC-854 | BR-03 | A | Gửi `birthDate: "2000-02-29"` | 200, lưu đúng (năm nhuận) | `me.profile.int` | Đạt – me.profileFields.int |
| TC-855 | AC-02.4 | A | Gửi `"2001-02-29"`, `"2020-02-31"`, `"2026-13-01"`, `"20/07/1995"`, `"abc"` | 400 `BAD_REQUEST`, details `birthDate` "Ngày sinh không hợp lệ", không đổi DB | `me.profile.int` | Đạt – me.profileFields.int |
| TC-856 | AC-02.4, BR-03 | A | Fake timer = 2026-12-13 giờ VN. Gửi ngày sinh ngày mai (2026-12-14) và hôm nay (2026-12-13) | Ngày mai: 400 "Ngày sinh không hợp lệ". Hôm nay: 400 "Tuổi phải từ 10 đến 100" (tuổi 0) | `me.profile.int` | Đạt – me.profileFields.int |
| TC-857 | BR-03 | A | Fake timer = 2026-12-13. Biên tuổi: `2016-12-13` (đúng 10), `2016-12-14` (9 tuổi 364 ngày), `1926-12-13` (đúng 100), `1925-12-13` (101) | 10 tuổi: 200; 9 tuổi: 400 "Tuổi phải từ 10 đến 100"; 100 tuổi: 200; 101 tuổi: 400 | `me.profile.int` | Đạt – me.profileFields.int |
| TC-858 | BR-03 | A | Tuổi 10 với sinh 29/02: fake timer 2026-02-28 và 2026-03-01, `birthDate: "2016-02-29"` (hoặc năm nhuận gần nhất cho đúng 10 tuổi) | Sinh nhật 29/02 tính 28/02 ở năm không nhuận: ngày 28/02 đã đủ tuổi theo quy tắc design 2.2 | `me.profile.int` | Đạt – me.profileFields.int |
| TC-859 | BR-03 | A | Fake timer lúc 2026-12-12 18:00 UTC (= 01:00 ngày 13/12 giờ VN), gửi `1926-12-13` | Tính theo ngày VN: đúng 100 tuổi, 200 (không bị tính theo UTC) | `me.profile.int` | Đạt – me.profileFields.int |
| TC-860 | BR-04, AC-02.4 | A | Gửi `gender` lần lượt `MALE`, `FEMALE`, `OTHER`, `UNDISCLOSED`; rồi `"male"`, `"X"`, `1`, `true` | 4 giá trị đúng: 200 lưu đúng. Giá trị khác: 400 "Dữ liệu không hợp lệ", không đổi DB | `me.profile.int` | Đạt – me.profileFields.int |
| TC-861 | AC-02.3, TQ-3 | A | Đã có ngày sinh + giới tính; gửi chỉ `{ name, phone }` | 200, `birthDate` và `gender` giữ nguyên | `me.profile.int` | Đạt – me.profileFields.int |
| TC-862 | AC-02.3 | A | Đã có ngày sinh + giới tính; gửi `birthDate: null, gender: null`; lặp lại với `""` | Cả hai thành `null` (`gender` null khác `UNDISCLOSED`) | `me.profile.int` | Đạt – me.profileFields.int |
| TC-863 | AC-02.5, BR-02 | A | Gửi kèm `email`, `role: "ADMIN"`, `id`, `userId`, `avatarUrl`, `mediaId`, `avatarMediaId` | 200, các trường lạ bị bỏ; email, role, ảnh trong DB không đổi | `me.profile.int` | Đạt – me.profileFields.int |
| TC-864 | AC-02.4 | A | Họ tên 1 ký tự / 101 ký tự, SĐT `12345` | 400 giữ nguyên câu báo cũ (test my-account vẫn xanh) | `me.profile.int` + test cũ | Đạt – me.profileFields.int |
| TC-865 | AC-02.5 | A | DEMO gọi `PATCH /api/me` | 403 `DEMO_ACCOUNT_READONLY`, không đổi DB | `me.profile.int` | Đạt – me.demo.int (PATCH /api/me bị chặn ở demo) |
| TC-866 | AC-02.5 | A | Chưa đăng nhập gọi `PATCH /api/me`; cookie thiếu `sid` | 401 | `me.profile.int` | Đạt – me.profileFields.int |
| TC-867 | AC-02.1, AC-02.4 | V | Nhập 31/02/2020, ngày tương lai, 05/12/2020 (tuổi 6), để trống; unit `parseVnDateInput` / `formatVnDate`; parity `birthDateSchema` với API | Báo "Ngày sinh không hợp lệ" / "Tuổi phải từ 10 đến 100"; để trống gửi `null`; `dd/MM/yyyy` ↔ `YYYY-MM-DD` không lệch ngày với `TZ` khác nhau | `account.web` + `account.parity.test.ts` | Đạt – profile-form.test + account.test + account.parity.test |
| TC-868 | AC-02.2 | E | Sửa tên, ngày sinh, giới tính, bấm "Lưu thay đổi" | Toast "Đã cập nhật hồ sơ", tên mới hiện ở header (nút, dropdown, ngăn kéo `< 640px`) không tải lại | `account.e2e` | Chưa chạy |
| TC-869 | AC-02.5 | V | Render form với `status.reason = "DEMO_READONLY"` | Hiện "Tài khoản demo chỉ xem", nút Lưu khoá | `account.web` | Đạt – profile-form.test |
| TC-870 | AC-02.6 | V | Form profile và password đã sửa chưa lưu; bấm link tab / link header; kích hoạt `beforeunload` | Hiện confirm "Bạn có thay đổi chưa lưu. Rời trang?"; chọn Huỷ thì ở lại; form sạch thì không hỏi | `account.web` | Đạt – use-unsaved-guard.test |

### 3. Ảnh đại diện và ảnh bìa (US-03, US-04)

| Mã | AC / BR | Loại | Bước | Kết quả mong đợi | Cách chạy | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-871 | BR-02/05 (dùng lại kiểm ảnh) | A | `POST /api/me/media/avatar` với JPEG, PNG, WebP hợp lệ 600×600 | 200 `PublicUser.avatarUrl` có transform avatar (`ar_1:1`); `media_assets` USER_AVATAR `ATTACHED`, `owner_id` = user; `users.avatar_media_id` trỏ đúng | `me.media.int` | Đạt – me.media.int |
| TC-872 | BR-05 | A | Gửi file `.jpg` thật ra là PDF; GIF; SVG; APNG; WebP động; HEIC; file > 5 MB; cạnh 6001 px | 415 `MEDIA_UNSUPPORTED_TYPE` / 413 `MEDIA_FILE_TOO_LARGE` / 422 `MEDIA_DIMENSIONS_TOO_LARGE` đúng từng ca; avatar cũ giữ nguyên `ATTACHED` | `me.media.int` | Đạt – me.media.int |
| TC-873 | BR-05, AC-03.4 | A | Avatar 255×300, 300×255, 256×256 | Hai ảnh đầu 422 `MEDIA_DIMENSIONS_TOO_SMALL`; 256×256 → 200 | `me.media.int` | Đạt – me.media.int |
| TC-874 | BR-05, AC-04.2 | A | Cover (STAFF) 1199×400, 1200×399, 1200×400 | Hai ảnh đầu 422; 1200×400 → 200 | `me.media.int` | Đạt – me.media.int |
| TC-875 | BR-06 | A | Avatar 4000×1000, cover ảnh dọc 1200×2000 và 4000×4000 (đọc lại ảnh đã lưu từ `fakeStorage`) | Avatar vuông ≤ 512×512; cover tỉ lệ 3:1, ≤ 1800×600; định dạng WebP | `me.media.int` | Đạt – imageInspect.profiles.test |
| TC-876 | BR-05 | A | Ảnh JPEG có EXIF GPS + orientation 6 | Ảnh lưu không còn EXIF/GPS; xoay đúng trước khi kiểm kích thước tối thiểu | `me.media.int` | Đạt – imageInspect.profiles.test |
| TC-877 | BR-08, AC-03.2 | A | Có avatar A; tải avatar B | 200; B `ATTACHED`, A `DETACHED` (có `detached_at`); cột trỏ B; chỉ 1 ảnh `ATTACHED` USER_AVATAR của user | `me.media.int` | Đạt – me.media.int |
| TC-878 | BR-08 | A | 2 POST avatar song song (`Promise.all`, nới lock/limiter) | Không bao giờ có 2 ảnh `ATTACHED` cùng loại; đúng 1 ảnh đang dùng, ảnh còn lại `DETACHED` hoặc request 429 `MEDIA_UPLOAD_IN_PROGRESS` | `me.media.int` | Đạt – me.media.int |
| TC-879 | AC-03.3 | A | `DELETE /api/me/media/avatar` có ảnh, rồi gọi lần hai | Lần 1: 200 `avatarUrl: null`, ảnh `DETACHED`, cột NULL. Lần 2: 200 không lỗi | `me.media.int` | Đạt – me.media.int |
| TC-880 | AC-03.5 | A | `POST avatar` kèm field chữ `mediaId`, `url`, `avatarUrl` (multipart); `PATCH /api/me` kèm `mediaId` của ảnh người khác | POST: 400 `MEDIA_FILE_REQUIRED` "Vui lòng chọn một ảnh". PATCH: bỏ qua, ảnh không đổi | `me.media.int` | Đạt – me.media.int |
| TC-881 | AC-03.5 | A | CUS-A tải avatar; CUS-B gọi mọi route với cookie của B | Avatar của A không đổi; B chỉ thay đổi ảnh của chính B | `me.media.int` | Đạt – me.media.int |
| TC-882 | AC-04.3 | A | CUS gọi `POST` và `DELETE /api/me/media/cover` (kèm body lớn 4 MB) | 403 `FORBIDDEN`, body không được đọc (không tạo dòng `media_assets`, không gọi storage, không tốn lượt limiter) | `me.media.int` | Đạt – me.media.int |
| TC-883 | AC-04.2 | A | STAFF và ADMIN `POST cover` hợp lệ, rồi `DELETE` hai lần | 200 `coverUrl` có `ar_3:1`; xoá: cột NULL, ảnh `DETACHED`, lần hai vẫn 200 | `me.media.int` | Đạt – me.media.int |
| TC-884 | AC-04.3, ADR-0029 | A | CUS có sẵn `cover_media_id` (gán trực tiếp DB); gọi `GET /api/auth/me` | `coverUrl` luôn `null` với CUS | `me.media.int` | Đạt – me.media.int |
| TC-885 | AC-04.4 | A | Gọi API công khai (`/api/venues`, chi tiết cụm sân) và API admin liệt kê người dùng | Không có `avatarUrl`, `coverUrl`, `birthDate`, `gender` của người dùng | `me.media.int` | Đạt – me.media.int |
| TC-886 | BR-10, AC-03.5 | A | DEMO gọi `POST` avatar (body 4 MB), `DELETE` avatar, `POST` cover | 403 `DEMO_ACCOUNT_READONLY` trước khi đọc body; không dòng `media_assets`, không gọi `fakeStorage`, không tốn lượt limiter | `me.media.int` | Đạt – me.media.int |
| TC-887 | AC-03.6 | A | Không cấu hình khoá ảnh (`MEDIA_DISABLED`); `GET /api/me/media/status` và `POST` avatar | `/status`: `uploadEnabled: false`, `reason: "DISABLED"`; POST 503 `MEDIA_DISABLED`; `PATCH /api/me` vẫn lưu được | `me.media.int` | Đạt – me.media.int |
| TC-888 | AC-03.6 | A | `fakeStorage.failNext()` rồi POST avatar khi đã có avatar cũ | 502 `MEDIA_STORAGE_FAILED`; avatar cũ vẫn `ATTACHED`, cột không đổi | `me.media.int` | Đạt – me.media.int |
| TC-889 | design 2.4 | A | Giả lập mất ảnh PENDING (job dọn đã nhận) trước transaction gắn | 502 `MEDIA_STORAGE_FAILED`, rollback, avatar cũ giữ nguyên | `me.media.int` | Đạt – me.media.int (TC-889: spy `$transaction`, ảnh PENDING bị nhận → 502, rollback) |
| TC-890 | BR-09 | A | Đặt limiter nhỏ; 10 POST xen kẽ avatar / cover, lần 11 | Lần 11: 429 `TOO_MANY_REQUESTS` "Bạn tải ảnh quá nhanh…"; bộ đếm `profile-media:user:<id>` dùng chung avatar + cover | `me.media.int` | Đạt – me.media.int |
| TC-891 | BR-09 | A | Hết lượt ảnh hồ sơ thì tải ảnh cụm sân (ADMIN) và ngược lại | Hai bộ đếm độc lập: hết lượt bên này không chặn bên kia | `me.media.int` | Đạt – me.media.int |
| TC-892 | BR-09, TQ-7 | A | ADMIN đang tải ảnh cụm sân (giữ `mediaLock`), đồng thời POST avatar | 429 `MEDIA_UPLOAD_IN_PROGRESS` "Đang tải một ảnh khác, vui lòng chờ" | `me.media.int` | Đạt – me.media.int |
| TC-893 | design 2.4 | A | POST avatar với body không phải multipart / thiếu `file` / 2 file; body quá chậm > 30 giây | 400 `MEDIA_FILE_REQUIRED`; 408 `MEDIA_UPLOAD_TIMEOUT` | `me.media.int` | Đạt – me.media.int |
| TC-894 | design 2.4 | A | Chưa đăng nhập (và cookie sai `sid`) gọi mọi route `/api/me/media/*` | 401, body không được đọc | `me.media.int` | Đạt – me.media.int |
| TC-895 | design 2.3 | A | `GET /api/me/media/status` cho CUS, STAFF, ADMIN, DEMO | `coverAllowed` = false / true / true / (theo vai trò); DEMO `reason: "DEMO_READONLY"`; có `limits` avatar 256, cover 1200×400; không lộ tên dịch vụ / cloud name | `me.media.int` | Đạt – me.media.int |
| TC-896 | design 2.1 | A | Gọi `/api/auth/me`, login, register, `PATCH /api/me`, POST / DELETE ảnh; quét toàn bộ response | Mọi nơi cùng dạng `PublicUser`; không có `storageKey`, `mediaId`, `provider`, `passwordHash`, `tokenVersion` | `me.media.int` | Đạt – me.media.int |
| TC-897 | design 2.1 | A | Gắn ảnh avatar ở trạng thái `DETACHED` hoặc sai `purpose` vào `users.avatar_media_id` (DB trực tiếp) | `avatarUrl: null` (chỉ trả ảnh `ATTACHED` đúng loại) | `me.media.int` | Đạt – me.media.int |
| TC-898 | ADR-0029 | A | Chạy job `media.maintenance`: avatar `DETACHED` > 24 giờ, `PENDING` > 24 giờ, avatar `ATTACHED` đang dùng; user ngừng hoạt động có avatar | Hai ảnh đầu bị xoá; ảnh đang dùng và ảnh của user ngừng hoạt động giữ nguyên | `me.media.int` | Đạt – me.media.int |
| TC-899 | ADR-0029, design 9.8 | A | Xoá cứng ảnh `DETACHED` đang bị `users` trỏ tới (dữ liệu lệch) | FK `SetNull`: cột về NULL, user rơi về chữ cái đầu, không lỗi | `me.media.int` | Đạt – me.media.int |
| TC-900 | design 3.1 | A | Test tĩnh migration `account_profile_fields` | Chỉ `ADD COLUMN` / `ADD INDEX` / `ADD CONSTRAINT`; không `DROP FOREIGN KEY` của `uploaded_by_id` | `api/src/migration.static.test.ts` | Đạt – migration.static.test |
| TC-901 | design 2.4, 5 | A | Bộ test media / venue cũ (`/api/admin/media/*`, `inspectAndReencode` mặc định, `mediaDisplayUrl` mặc định, `ImageUploadQueue` mặc định) | Xanh nguyên trạng, không sửa test cũ | `npm test` ở `api/` và `web/` | Đạt – bộ test media / venue cũ xanh trong npm test |
| TC-902 | design 5 (deadlock) | A | `Promise.all` [POST avatar, `PATCH /api/me`, đổi mật khẩu, đặt sân của cùng khách], lặp 20 lần | Không deadlock (khoá `users → media_assets`); mọi request có kết quả hợp lệ | `me.media.int` (mẫu `deadlock.int.test.ts`) | Đạt – me.media.int (POST avatar ‖ PATCH /me ‖ đổi mật khẩu ‖ đặt sân × 20 vòng) + me.sessions.int |
| TC-903 | BR-07, FE-1 | V | `initialOf("Nguyễn Văn An")`, `"  "`, tên 1 từ, tên có khoảng trắng thừa, chữ thường "đặng"; `avatarColor(id)` | "A", "?", đúng chữ, "Đ"; màu ổn định theo `id % 8` | `account.web` (`avatar.test.ts`) | Đạt – avatar.test |
| TC-904 | AC-03.1, AC-03.7 | V | Render `UserAvatar` không URL / URL hợp lệ / URL lỗi (`onError`) / URL ngoài danh sách cho phép | Chữ cái đầu / ảnh `alt="Ảnh đại diện của <tên>"` / rơi về chữ cái đầu / không render ảnh; nút đổi, xoá có `aria-label` | `account.web` | Chưa chạy |
| TC-905 | BR-11, AC-03.2 | V | Render `AccountTrigger`, `AccountDropdown`, `AccountDrawer` với và không có avatar; đổi `setQueryData(["me"])` | Cả ba hiện avatar (32 px cố định, không xê dịch bố cục); dòng "<Vai trò> · <email>" giữ nguyên; cập nhật ngay | `account.web` | Chưa chạy |
| TC-906 | AC-03.2 | E | Tải avatar hợp lệ (API giả lập), kiểm tra header, dropdown, ngăn kéo 375px | Thanh tiến trình + nút "Huỷ" khi đang gửi; xong thì ảnh mới ở mọi nơi không tải lại, không cần bấm Lưu | `account.e2e` | Chưa chạy |
| TC-907 | AC-03.3 | E | Bấm "Xoá ảnh", xác nhận / không xác nhận | Hộp thoại xác nhận; xác nhận thì về chữ cái đầu ở mọi nơi; không có "Hoàn tác" | `account.e2e` | Chưa chạy |
| TC-908 | AC-03.4, AC-03.5, AC-03.6 | V | Mô phỏng từng `error.code` media (415, 413, 422 nhỏ avatar, 422 nhỏ cover, 429 hai loại, 502, 503, 403 demo) | Câu tiếng Việt đúng theo `mediaErrorMessage(code, kind)`; ảnh đang có không đổi; khu vực tải khoá đúng với `reason` | `account.web` | Chưa chạy |
| TC-909 | AC-04.1, AC-04.3 | E | CUS vs STAFF mở `/account/profile` | CUS: có dải nền mặc định, không có nút Đổi/Xoá ảnh bìa. STAFF: có nút, avatar chồng mép dưới dải bìa | `account.e2e` | Chưa chạy |
| TC-910 | AC-04.1 | V | `ProfileHeader` ở 375px: bìa ~3:1, avatar 96 px; ≥ 640px avatar 128 px | Không tràn ngang; nút ≥ 44 px | `account.web` | Chưa chạy |
| TC-911 | AC-03.6, §4.3 | V | `useProfileMediaStatus` lỗi | Khu vực ảnh khoá + "Không kiểm tra được chức năng tải ảnh" + "Thử lại"; form chữ vẫn dùng được | `account.web` | Chưa chạy |
| TC-912 | design 5 (abort) | V | Bấm "Huỷ" khi đang gửi XHR | Sau huỷ gọi `invalidateQueries(["me"])`; nút Huỷ chỉ hiện khi chưa gửi xong body | `account.web` | Chưa chạy |
| TC-913 | AC-03.2–3.6 | T | Tải ảnh avatar / bìa thật qua Cloudinary thật (ảnh JPG điện thoại, ảnh PNG lớn), xoá ảnh, kiểm tra ảnh cũ bị gỡ sau 24 giờ | Ảnh hiển thị đúng khung tròn / 3:1, URL không lộ khoá, ảnh cũ dọn đúng hạn | Thủ công (tài khoản không phải demo) | Thủ công – chờ nghiệm thu |

### 4. Tuỳ chọn email (US-06)

| Mã | AC / BR | Loại | Bước | Kết quả mong đợi | Cách chạy | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-914 | AC-06.1, BR-13 | A | CUS mới `GET /api/me/notification-preferences` | 200: 3 nhóm đúng thứ tự `bookingConfirmation`, `selfCancellation`, `venueChanges`; hai nhóm đầu `enabled: true, required: false`, nhóm 3 `enabled: true, required: true` | `notifPrefs.int` | Đạt – notificationPrefs.int |
| TC-915 | AC-06.2 | A | PATCH `{ group: "bookingConfirmation", enabled: false }` rồi GET; bật lại | Tắt lưu bền; response PATCH như GET; chỉ cột của nhóm đó đổi | `notifPrefs.int` | Đạt – notificationPrefs.int |
| TC-916 | AC-06.5 | A | PATCH `group: "venueChanges"`, `group: "abc"`, thiếu `group`, `enabled: "false"`, `enabled: 0`, `enabled` thiếu | 400 `BAD_REQUEST`, DB không đổi | `notifPrefs.int` | Đạt – notificationPrefs.int |
| TC-917 | AC-06.5 | A | PATCH hợp lệ kèm `userId` của khách khác, `email`, `notifyBookingConfirmed` | 200; trường lạ bị bỏ; chỉ tuỳ chọn của người gọi đổi, khách kia không đổi | `notifPrefs.int` | Đạt – notificationPrefs.int |
| TC-918 | AC-06.5, Q17 | A | STAFF và ADMIN gọi GET và PATCH | 403 `FORBIDDEN`, không tốn lượt limiter; chưa đăng nhập 401 | `notifPrefs.int` | Đạt – notificationPrefs.int |
| TC-919 | AC-06.5, BR-10, Q18 | A | DEMO (là khách) GET, rồi PATCH | GET 200 xem được; PATCH 403 `DEMO_ACCOUNT_READONLY`, không đổi DB, không tốn lượt | `notifPrefs.int` | Đạt – notificationPrefs.int |
| TC-920 | AC-06.5, BR-15 | A | 30 PATCH hợp lệ trong 15 phút (limiter nhỏ), lần thứ 31 | 429 `TOO_MANY_REQUESTS` "Bạn thao tác quá nhanh…" | `notifPrefs.int` | Đạt – notificationPrefs.int |
| TC-921 | AC-06.6 | A | `setTransportForTest(null)` rồi GET; sau đó bật transport | `emailDeliveryEnabled: false` rồi `true`; vẫn PATCH được khi tắt | `notifPrefs.int` | Đạt – notificationPrefs.int |
| TC-922 | AC-06.3, BR-14 | A | CUS tắt N1, đặt đơn một lần và đặt định kỳ | Đơn tạo bình thường (201); không thư xác nhận, log `skipped reason=opted_out`; `GET` QR / mã check-in ở "Đơn của tôi" vẫn lấy được; bật lại thì đơn sau có thư, thư đã bỏ không gửi bù | `notifPrefs.int` | Đạt – notificationPrefs.int |
| TC-923 | AC-06.4, BR-14 | A | Khách tự huỷ đơn khi thư huỷ đang chờ gửi trễ (`delayed.ts`); tắt N2 trước giờ gửi | Thư bị bỏ ở lúc gửi (`opted_out`), không phải lúc đưa vào hàng đợi | `notifPrefs.int` | Đạt – notificationPrefs.int |
| TC-924 | AC-06.4, BR-13 | A | Tắt N1 + N2; chạy dispatcher với đủ 8 `EmailKind` | 1, 2, 3, 4 → `skipped opted_out`; 5, 6, 7, 8 (Quản lý huỷ hộ đơn / chuỗi, đổi lịch, ngừng tài khoản kèm huỷ đơn) → vẫn gửi | `notifPrefs.int` | Đạt – emailGroups.test + notificationPrefs.int (đại diện) |
| TC-925 | BR-14 | A | Tắt N1; tạo 15 đơn; đọc bộ đếm hạn mức (10 / tài khoản, 20 / người nhận, 200 / hệ thống) | Thư `opted_out` không tính hạn mức: bộ đếm vẫn 0, không dựng QR | `notifPrefs.int` | Đạt – notificationPrefs.int |
| TC-926 | BR-13 | A | Test kiểu / test tĩnh: `EMAIL_GROUP_OF` đủ mọi `EmailKind`; `isOptedOut` với prefs null / thiếu | Thiếu loại → lỗi biên dịch; nhóm không có trong `OPTIONAL_GROUP_COLUMN` luôn trả false (bắt buộc) | `api/src/modules/notifications/emailGroups.test.ts` | Đạt – emailGroups.test |
| TC-927 | BR-14 | A | Render nội dung thư cho 8 loại | N1, N2 có dòng "Bạn có thể tắt loại email này trong Hồ sơ → Thông báo" ở cả HTML và text; N3 không có | `api/src/modules/notifications/render.test.ts` | Đạt – templates.test + notificationPrefs.int |
| TC-928 | AC-06.1, AC-06.7 | V | Render `NotificationPreferences` | 3 hàng, mỗi hàng có tên, mô tả, `Switch` gắn `<Label>`; nhóm bắt buộc `disabled` + `checked` + câu "Luôn gửi vì đây là thay đổi do sân thực hiện trên đơn của bạn"; dùng được bằng phím Space | `account.web` | Đạt – notification-preferences.test |
| TC-929 | AC-06.2 | V | Bấm tắt công tắc: lưu thành công; lưu lỗi | Thành công: toast "Đã lưu tuỳ chọn thông báo". Lỗi: công tắc về trạng thái cũ, toast lỗi kèm "Thử lại"; công tắc khoá khi đang gửi | `account.web` | Đạt – notification-preferences.test |
| TC-930 | AC-06.5, AC-06.6 | V | Demo / `emailDeliveryEnabled=false` / lỗi tải / đang tải | Demo: công tắc khoá + "Tài khoản demo chỉ xem". Email tắt: dòng "Hệ thống hiện chưa gửi email" nhưng vẫn chỉnh được. Có skeleton và lỗi + "Thử lại"; không có trạng thái rỗng | `account.web` | Đạt – notification-preferences.test |
| TC-931 | AC-06.7 | E | CUS viewport 375px: tắt công tắc, tải lại; STAFF mở trang | Mỗi nhóm một hàng, vùng bấm ≥ 44 px; tắt vẫn giữ sau tải lại; STAFF không thấy tab Thông báo | `account.e2e` | Chưa chạy |
| TC-932 | design 9.5 | A | Test tĩnh migration `user_email_preferences` | Hai cột `BOOLEAN NOT NULL DEFAULT true`, không UPDATE dữ liệu cũ; user cũ mặc định bật | `api/src/migration.static.test.ts` | Đạt – migration.static.test |
| TC-933 | BR-14 (kiểm thử thủ công) | T | Cấu hình SMTP thật / Mailpit: tắt N1, đặt sân, kiểm tra hộp thư; tắt N2 rồi huỷ đơn; Quản lý huỷ hộ đơn | Không thư N1 / N2; thư Quản lý huỷ hộ vẫn tới; chân thư N1 / N2 có dòng hướng dẫn | Thủ công | Thủ công – chờ nghiệm thu |

### 5. Phiên đăng nhập (US-07)

| Mã | AC / BR | Loại | Bước | Kết quả mong đợi | Cách chạy | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-934 | BR-16, BR-18 | A | Đăng nhập (UA Chrome / Windows, IP `113.161.72.45`) | 1 dòng `sessions`: browser "Chrome", os "Windows", `ip_prefix` `113.161.72.x`, `expires_at` = +7 ngày; cookie JWT có `sid`; không có IP đầy đủ / UA đầy đủ trong DB và log | `sessions.int` | Đạt – me.sessions.int (browser/os/ip_prefix); truncateIp ở ip.test |
| TC-935 | BR-16 | A | Đăng ký tài khoản mới | Có phiên + cookie có `sid`, đăng nhập tiếp được | `sessions.int` | Đạt – me.sessions.int |
| TC-936 | BR-16, design 9.4.1 | A | Cookie JWT hợp lệ nhưng thiếu `sid`; `sid` sai dạng (21 ký tự, ký tự lạ); `sid` đúng dạng nhưng không có trong DB; thiếu `tv` | 401 `SESSION_EXPIRED` và xoá cookie, mọi trường hợp cùng một mã lỗi (cookie cũ trước deploy cũng bị 401) | `sessions.int` | Đạt – auth.test |
| TC-937 | BR-16 | A | Cookie có `sub` của user A nhưng `sid` của phiên user B (ký bằng secret thật) | 401 (`user_id ≠ sub`) | `sessions.int` | Đạt – auth.test |
| TC-938 | BR-16 | A | Phiên hết hạn (`expires_at` quá khứ), user ngừng hoạt động, `token_version` lệch | 401 `SESSION_EXPIRED` ở từng ca | `sessions.int` | Đạt – auth.test + me.sessions.int |
| TC-939 | design 9.4.3 | A | Đếm số câu SQL của `GET /api/auth/me` (bật log query) khi `last_seen_at` còn mới | `requireAuth` đúng 1 câu cho phiên + user (cộng câu đọc ảnh theo khoá chính của `/me`, không có thêm câu nào khác) | `sessions.int` | Đạt – auth.test (đúng 1 câu / request) |
| TC-940 | BR-16, TQ-8 | A | 2 request trong 5 phút; chỉnh `last_seen_at` lùi 6 phút rồi gửi 5 request song song | Trong 5 phút không ghi; sau 5 phút chỉ 1 lần ghi, không lỗi; response không bị chờ câu ghi | `sessions.int` | Đạt – me.sessions.int + auth.test |
| TC-941 | AC-07.1 | A | CUS có 3 phiên (UA khác nhau); `GET /api/me/sessions` | Chỉ phiên còn hiệu lực (loại phiên đã thu hồi, hết hạn); phiên `current: true` đứng đầu, còn lại theo `lastSeenAt DESC`; `activeNow` đúng ngưỡng 5 phút; UA không nhận ra → `browser`/`os` null | `sessions.int` | Đạt – me.sessions.int |
| TC-942 | AC-07.6, BR-18 | A | Quét response `GET /api/me/sessions` | Có `id` = `publicId`; KHÔNG có `sid` thật trong cookie, `userId`, UA đầy đủ, IP đầy đủ, `revokeReason`; log không chứa mã phiên, IP, nhãn trình duyệt | `sessions.int` | Đạt – me.sessions.int |
| TC-943 | AC-07.2 | A | Phiên A thu hồi phiên B (`DELETE /api/me/sessions/:publicId`) | 204; request **kế tiếp** của B: `GET /api/auth/me` → 401 và `PATCH /api/me` → 401 (route đọc lẫn route ghi); A vẫn 200; `revoke_reason = USER_REVOKED` | `sessions.int` | Đạt – me.sessions.int |
| TC-944 | AC-07.2 | A | B đang mở luồng SSE chat (`test/sse.ts`), A thu hồi B | SSE của B nhận `session-expired` rồi đóng; SSE của A không bị đóng | `sessions.int` | Đạt – me.sessions.int (SSE) |
| TC-945 | AC-07.6 | A | Thu hồi phiên của người khác (publicId thật của user khác) và publicId ngẫu nhiên không tồn tại | Cả hai 404 `SESSION_NOT_FOUND` "Phiên không tồn tại hoặc đã đăng xuất" với body giống hệt nhau; phiên người kia không bị thu hồi | `sessions.int` | Đạt – me.sessions.int |
| TC-946 | AC-07.6 | A | `DELETE /api/me/sessions/abc`, độ dài 21 / 23, ký tự `+/` | 400 `BAD_REQUEST`, không tra DB | `sessions.int` | Đạt – me.sessions.int (id 'abc'; các độ dài 21 / 23 và ký tự +/ do cùng regex SESSION_ID_PATTERN) |
| TC-947 | AC-07.6 | A | Thu hồi lại phiên đã thu hồi (trong 30 ngày); thu hồi phiên đã hết hạn của mình | 204 cả hai; sau khi job xoá dòng (quá 30 ngày) → 404 | `sessions.int` | Đạt – me.sessions.int + me.sessions.extra.int (404 sau job xoá; thu hồi phiên hết hạn 204) |
| TC-948 | AC-07.3, Q20b | A | CUS có 3 phiên + 1 token MCP; `DELETE /api/me/sessions` | 200 `{ revoked: 2 }`; chỉ còn phiên hiện tại; 2 phiên kia 401; token MCP vẫn dùng được; không có phiên khác → `revoked: 0` | `sessions.int` | Đạt – me.sessions.int (MCP token giữ nguyên) |
| TC-949 | AC-07.4 | A | `POST /api/auth/logout` với cookie hợp lệ | 204, `revoked_at` có giá trị (`LOGOUT`), cookie bị xoá, SSE của phiên đóng; dùng lại bản sao cookie → 401 (không còn dùng được 7 ngày) | `sessions.int` | Đạt – me.sessions.int + chat.review.int (SSE đóng khi đăng xuất) |
| TC-950 | AC-07.4, design 9.4.4 | A | Logout với cookie sai chữ ký mang `sid` của người khác; cookie hết hạn; không cookie; DB lỗi giả lập | Luôn 204; không phiên nào bị thu hồi (cookie giả); cookie vẫn bị xoá | `sessions.int` | Đạt – me.sessions.int |
| TC-951 | AC-07.4, AC-07.7 | A | DEMO gọi `POST /api/auth/logout` | 204, phiên của DEMO bị thu hồi (demo vẫn tự đăng xuất được) | `sessions.int` | Đạt – me.sessions.extra.int (DEMO logout 204, phiên LOGOUT) |
| TC-952 | AC-07.4b | A | Có cookie phiên P của X; đăng nhập lại X **kèm cookie P** | Phiên mới tạo; P `revoked_at` reason `LOGOUT`; danh sách X không còn "thiết bị ma" (đếm đúng 1 phiên mới) | `sessions.int` | Đạt – me.sessions.int |
| TC-953 | AC-07.4b (PM chốt) | A | Có cookie phiên P của X; đăng nhập sang tài khoản Y **kèm cookie P**; sau đó thử cookie P | Phiên P (của X) bị thu hồi, Y có phiên mới; cookie P → 401; không rò thông tin của X cho Y | `sessions.int` | Đạt – me.sessions.int |
| TC-954 | AC-07.4b | A | Đăng nhập kèm cookie sai chữ ký / hết hạn / đã thu hồi / thiếu `sid` | Không thu hồi gì thêm, đăng nhập vẫn thành công, không lỗi 500 | `sessions.int` | Đạt – me.sessions.int (cookie rác, sai chữ ký) |
| TC-955 | AC-07.4b | A | Đăng ký tài khoản mới kèm cookie phiên P đang đăng nhập | P bị thu hồi, phiên mới tạo cho tài khoản mới | `sessions.int` | Đạt – me.sessions.extra.int (register kèm cookie) |
| TC-956 | AC-07.5, BR-17 | A | CUS có 3 phiên A, B, C + token MCP; đổi mật khẩu từ A | 200; B, C nhận 401 (`PASSWORD_CHANGED`); A vẫn 200 với cookie mới **giữ nguyên `sid`** (vẫn 1 dòng phiên, `tv` + 1); token MCP bị thu hồi | `sessions.int` | Đạt – me.sessions.int |
| TC-957 | AC-07.5 | A | Đổi mật khẩu sai mật khẩu cũ / mật khẩu yếu / quá rate limit | Lỗi như cũ; không phiên nào bị thu hồi | `sessions.int` + test cũ | Đạt – test cũ me.password.int (lỗi không thu hồi phiên) |
| TC-958 | AC-07.5, BR-17 | A | ADMIN đặt lại mật khẩu nhân viên; ADMIN ngừng nhân viên; ADMIN ngừng khách (kèm và không kèm huỷ đơn) | Mọi phiên của người đó `revoked_at`, reason `ADMIN`; request kế tiếp của họ 401; SSE đóng; mở lại tài khoản không khôi phục phiên | `sessions.int` | Đạt – me.sessions.int |
| TC-959 | design 9.4.4 | V | Test tĩnh: mọi file có `tokenVersion: { increment` phải gọi `revokeUserSessions` (kể cả `seed`) | Thêm đường tăng `token_version` mà quên thu hồi phiên → test đỏ | `api/src/lib/sessions/sessions.static.test.ts` | Đạt – sessions.static.test |
| TC-960 | BR-16 | A | 11 lần đăng nhập tuần tự cùng 1 tài khoản, chỉnh `last_seen_at` để phiên thứ 2 là cũ nhất theo `last_seen_at` (còn `created_at` thì phiên 1 cũ nhất) | Còn đúng 10 phiên hiệu lực; phiên bị đẩy là phiên có `last_seen_at` nhỏ nhất, reason `LIMIT`, SSE đóng; phiên mới luôn còn | `sessions.int` | Đạt – me.sessions.int |
| TC-961 | BR-16, design 9.8 | A | 12 lần đăng nhập song song (`Promise.all`) cùng tài khoản | Đúng 10 phiên còn hiệu lực, không lỗi 500 | `sessions.int` | Đạt – me.sessions.int |
| TC-962 | BR-16, Q18 | A | DEMO đăng nhập 12 lần | Không áp trần 10: 12 phiên còn hiệu lực, không phiên nào bị `LIMIT`; trần riêng 200, vượt thì đẩy phiên cũ nhất (`LIMIT`) | `sessions.int` | Đạt – me.sessions.extra.int (/login × 12 với DEMO_READONLY_EMAILS mock; đối chứng thường còn 10) |
| TC-963 | AC-07.7, Q18 | A | DEMO có 3 phiên; `GET /api/me/sessions` từ phiên 1 | `restricted: true`, chỉ 1 phần tử `current` (lọc ở máy chủ, không lộ trình duyệt / IP phiên khác) | `sessions.int` | Đạt – me.sessions.int |
| TC-964 | AC-07.7, BR-10 | A | DEMO `DELETE /api/me/sessions/:id` và `DELETE /api/me/sessions` | 403 `DEMO_ACCOUNT_READONLY`, không phiên nào bị thu hồi, không tốn lượt | `sessions.int` | Đạt – me.sessions.int (không tốn lượt limiter) |
| TC-965 | AC-07.8, BR-15 | A | 20 thu hồi (trộn từng phiên và hàng loạt, limiter nhỏ), lần 21 | 429 `TOO_MANY_REQUESTS` "Bạn thao tác quá nhanh…"; chung một bộ đếm `session-revoke:user:<id>` | `sessions.int` | Đạt – me.sessions.extra.int (10 từng phiên + 10 hàng loạt, lần 21 → 429, user khác không bị ảnh hưởng) |
| TC-966 | BR-18 | A | Chạy job `startSessionMaintenance`: phiên hết hạn 31 ngày, thu hồi 31 ngày, hết hạn 29 ngày, thu hồi 29 ngày, đang hiệu lực; > 1000 dòng quá hạn | Chỉ xoá phiên quá 30 ngày (lặp theo lô 1000 tới hết); phiên < 30 ngày và còn hiệu lực giữ nguyên; log số dòng, không log id | `sessions.int` | Đạt – me.sessions.extra.int (2200 dòng quá hạn xoá hết qua nhiều lô) |
| TC-967 | BR-18 | V | `truncateIp`: `1.2.3.4`, `::ffff:1.2.3.4`, `2001:db8:abcd:12::1`, rỗng, chuỗi rác, `undefined`; `clientIp` khớp luật tin cậy của `clientKey` | `1.2.3.x`, `1.2.3.x`, `2001:db8:abcd::/48`, `null`; test rate limit cũ vẫn xanh | `api/src/lib/sessions/ip.test.ts` | Đạt – ip.test |
| TC-968 | BR-18, design 9.4.6 | V | `parseUserAgent` ~15 UA thật (Chrome Windows, Edge, Safari iPhone, Firefox Linux, Cốc Cốc, Samsung, Zalo in-app), UA rỗng / rác, UA 10 KB | Nhãn đúng, không nhận ra → null, mỗi trường ≤ 30 ký tự; chuỗi 10 KB chạy < 5 ms (không ReDoS) | `api/src/lib/sessions/userAgent.test.ts` | Đạt – userAgent.test |
| TC-969 | design 9.4.5 | A | `sessionKeyOf` dùng `sid`; thu hồi phiên A rồi mở lại luồng SSE bằng cookie A | Không còn băm JWT; luồng cũ đóng; mở lại → 401 | `sessions.int` | Đạt – me.sessions.extra.int (sessionKeyOf = sid; thu hồi → SSE cũ đóng, mở lại 401) + me.sessions.int |
| TC-970 | design 9.9 | A | **Song song với đặt sân:** `Promise.all` [đặt sân của khách K, đăng nhập K, thu hồi phiên khác của K, đổi mật khẩu của K], lặp 20 lần | Không deadlock, không lỗi 500 / 1213; đặt sân thành công đúng; thứ tự khoá `courts → users → sessions` | `sessions.int` (mẫu `deadlock.int.test.ts`) | Đạt – me.sessions.int (đặt sân ‖ đăng nhập ‖ thu hồi ‖ đổi mật khẩu) |
| TC-971 | PLAN §5 (đặt trùng) | A | Hai request đặt cùng sân, cùng giờ song song bằng 2 phiên khác nhau của cùng khách | Chỉ 1 thành công, 1 nhận 409 `BOOKING_CONFLICT` (không bị ảnh hưởng bởi `requireAuth` mới) | Test đặt sân cũ + `sessions.int` | Đạt – me.sessions.int (2 phiên cùng đặt → 201 + 409) |
| TC-972 | design 9.8 | A | Các file `*.int.test.ts` + `auth.test.ts`, `auth.flow.test.ts` tự ký JWT, sau khi sửa dùng `sessionCookieFor(user)` | Toàn bộ test cũ xanh, không test nào còn ký JWT thiếu `sid` | `npm test` ở `api/` | Đạt – toàn bộ npm test xanh (cookieFor / sessionCookieFor, tự ký JWT có sid) |
| TC-973 | design 9.5 | A | Test tĩnh migration `user_sessions` | Tạo bảng `sessions` (PK char 22, `public_id` UNIQUE, 3 index, FK `CASCADE`); xoá user thì xoá phiên | `api/src/migration.static.test.ts` | Đạt – migration.static.test |
| TC-974 | AC-07.1, AC-07.9 | V | `deviceLabel({browser, os})`; render `SessionCard`, `SessionList` | "Chrome · Windows" / "Trình duyệt không xác định"; "IP không rõ" khi null; "Đang hoạt động" trong 5 phút, ngoài đó `dd/MM/yyyy HH:mm` giờ VN; nút `aria-label="Đăng xuất Chrome · Windows"`, icon `aria-hidden` | `account.web` | Đạt – session-label.test + session-list.test |
| TC-975 | AC-07.9 | V | Tab Phiên: đang tải / lỗi / chỉ có thiết bị này / nhiều phiên | Skeleton 3 thẻ; "Không tải được danh sách phiên" + "Thử lại"; "Không có thiết bị nào khác đang đăng nhập" và nút "Đăng xuất mọi thiết bị khác" ẩn; danh sách có "Thiết bị này" đứng đầu | `account.web` | Đạt – session-list.test |
| TC-976 | AC-07.2, AC-07.3 | V | Bấm "Đăng xuất" ở phiên khác (xác nhận / huỷ); `SESSION_NOT_FOUND`; "Đăng xuất mọi thiết bị khác" | Có hộp xác nhận; thành công: bỏ dòng, toast "Đã đăng xuất thiết bị"; 404: toast "Phiên không tồn tại hoặc đã đăng xuất" + tải lại danh sách; có ghi chú token AI với link `/account/ai` | `account.web` | Đạt – session-list.test |
| TC-977 | AC-07.4 | V | Bấm "Đăng xuất" ở dòng "Thiết bị này" | Gọi `POST /api/auth/logout` (cùng hook `useLogout` với header, không gọi DELETE phiên), xoá cache `["me", …]`, về trang chủ | `account.web` | Chưa chạy |
| TC-978 | AC-07.7 | V | Render với `restricted: true` | Chỉ thẻ "Thiết bị này" + câu "Tài khoản demo dùng chung, không xem / đăng xuất được thiết bị khác"; không có nút Đăng xuất mọi thiết bị khác | `account.web` | Đạt – session-list.test |
| TC-979 | AC-07.2 | E | 2 browser context đăng nhập cùng tài khoản; A thu hồi B; B bấm một thao tác | B bị chuyển `/login?next=...`; A thấy danh sách còn 1 thiết bị | `account.e2e` | Chưa chạy |
| TC-980 | AC-07.9, AC-07.5 | E | 375px tab Phiên: thẻ + nút ≥ 44 px; đổi mật khẩu ở A khi có B | Mỗi phiên một thẻ, không tràn ngang; báo trước "Các thiết bị khác sẽ bị đăng xuất"; sau đổi, B bị 401, danh sách làm mới | `account.e2e` | Chưa chạy |
| TC-981 | BR-16, Q20a | T | Sau deploy bản mới lên môi trường demo, người dùng đang đăng nhập bằng cookie cũ mở trang riêng tư | Bị chuyển `/login?next=...`, đăng nhập lại một lần, vào được; ghi chú checklist deploy có dòng "mọi người phải đăng nhập lại" | Thủ công | Thủ công – chờ nghiệm thu |
| TC-982 | AC-07.1–07.4 | T | Đăng nhập cùng tài khoản trên điện thoại thật + máy tính, đối chiếu nhãn trình duyệt / IP rút gọn; đăng xuất từ xa | Nhãn gần đúng (Safari · iOS...), IP chỉ `x.x.x.x` cuối là `x`; thiết bị kia bị đăng xuất ở thao tác kế tiếp | Thủ công (tài khoản không phải demo) | Thủ công – chờ nghiệm thu |
| TC-983 | QB-1, AC-07.5 | A | CUS gọi `DELETE /api/me/sessions/:id` với `publicId` của CHÍNH phiên đang dùng | 204, xoá cookie (như đăng xuất); request kế tiếp với cookie đó 401 | `me.sessions.int` | Đạt – me.sessions.int |

## Thủ công qua Postman (`docs/api/`)

Thư mục dự kiến (BE-7, BE-15): "Hồ sơ – ảnh", "Hồ sơ – phiên đăng nhập", "Hồ sơ – thông báo". Dùng tài khoản trong `docs/api/README.md`: khách thường (CUS), nhân viên (STAFF), quản lý (ADMIN), tài khoản demo (DEMO). Kiểm: TC-880 (avatar kèm `mediaId` bị từ chối), TC-882 (khách gọi cover → 403), TC-886 (demo ảnh), TC-919 (demo thông báo), TC-945 (404 đồng nhất), TC-964 (demo thu hồi phiên).

## Câu hỏi cho BA

> **Đã chốt 2026-12-13:** chủ dự án đồng ý cả 4 đề xuất (ghi ở requirements.md mục 4). QB-1: 204 + xoá cookie; QB-2: như TC-857/858; QB-3: chấp nhận; QB-4: theo `sid`.

- [x] **QB-1 – Thu hồi phiên hiện tại qua `DELETE /api/me/sessions/:id` (publicId của chính phiên đang dùng).** Design 9.2.4 nói thêm `clearAuthCookie` giống đăng xuất, nhưng requirements (AC-07.2 – AC-07.4) chỉ mô tả web dùng `POST /api/auth/logout` cho dòng "Thiết bị này". Chưa rõ API có phải trả 204 + xoá cookie (như design) hay từ chối. QA đang viết test theo design (204, cookie bị xoá, request kế tiếp 401); nếu BA muốn khác thì cho biết. Hiện chưa có dòng TC riêng, sẽ bổ sung sau khi BA xác nhận.
- [x] **QB-2 – Tuổi đúng 10 / đúng 100 và sinh 29/02.** Test (TC-857, TC-858) hiểu "từ 10 đến 100" là tuổi tròn năm tính theo ngày VN, bao gồm cả hai đầu mút; sinh 29/02 đủ tuổi vào 28/02 năm không nhuận (design 2.2). Requirements chưa nêu rõ 29/02; mong BA xác nhận.
- [x] **QB-3 – Thư gửi lại sau lỗi SMTP không đọc lại tuỳ chọn** (design 9.3 ghi là giới hạn chấp nhận). AC-06.4 nói "kiểm ngay trước khi gửi" nên có thể mâu thuẫn nhẹ: khách tắt N1 trong 30 giây – 2 phút giữa lần thử đầu lỗi và lần thử lại vẫn nhận thư. QA không viết test cho ca này (ghi nhận là giới hạn); xin BA xác nhận chấp nhận.
- [x] **QB-4 – Cờ demo khi gọi `GET /api/me/sessions`**: AC-07.7 nói demo chỉ thấy "Thiết bị này", nhưng nhiều người dùng chung 1 tài khoản demo cùng lúc thì "Thiết bị này" là phiên của từng người (đúng theo `sid`). QA hiểu đây là hành vi mong muốn; xin xác nhận.

## Bug

Chưa phát hiện bug ở đợt bổ sung 2026-12-13.

## Kết quả lệnh
```
api: npx vitest run src/modules/me/me.sessions.extra.int.test.ts src/modules/me/me.media.int.test.ts -> 2 file, 35 test pass, 0 fail; eslint + tsc (tsconfig.test.json) sạch
web: npx vitest run src/features/account src/components/user-avatar.test.tsx src/lib/avatar.test.ts src/lib/validation/account src/features/auth/... -> 23 file, 232 test pass
E2E (loại E): để CI
```
