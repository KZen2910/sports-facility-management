# Lộ trình xây dựng web – bản 1

Chủ dự án chỉ cần gọi bước: gõ `/buoc 3`, `/buoc tiep`, hoặc nói "làm bước 3", "làm bước tiếp theo". Gõ `/buoc` không kèm gì để xem bảng trạng thái.

Lệnh `/buoc` đọc file này, kiểm tra bước cần làm trước, rồi chạy quy trình (`/feature` cho chức năng, làm trực tiếp cho thiết lập / hoàn thiện). Sau khi Pull Request của một bước được merge, trạng thái bước đó là **Xong**.

## Bảng tổng quan

| # | Bước | Loại | Slug | Cần xong trước | Figma | Trạng thái |
| --- | --- | --- | --- | --- | --- | --- |
| 0 | Khởi tạo giao diện web (Next.js) | Thiết lập | `web-setup` | – | Không | Xong (PR #23) |
| 1 | Đăng ký, đăng nhập, phân quyền | Chức năng | `auth` | – | Không | Xong (PR #25) |
| 2 | Admin quản lý cụm sân, sân con, môn | Chức năng | `venues` | 0, 1 | Không | Xong (PR #26) |
| 3 | Admin quản lý bảng giá | Chức năng | `pricing` | 2 | Không | Xong (PR #28) |
| 4 | Trang chủ, tìm sân, chi tiết cụm sân | Chức năng | `venue-browse` | 3 | Trang chủ, Chi tiết cụm sân | Xong (PR #29) |
| 5 | Đặt sân một lần | Chức năng | `booking` | 4 | Đặt sân | Xong (PR #30) |
| 6 | Đơn của tôi, huỷ đơn, hồ sơ | Chức năng | `my-account` | 5 | Không | Xong (PR #31) |
| 7 | Đặt sân định kỳ hằng tuần | Chức năng | `recurring-booking` | 5 | Không | Xong (PR #35) |
| 8 | Lịch sân hôm nay, check-in (nhân viên) | Chức năng | `staff-schedule` | 5 | Không | Xong (PR #39) |
| 9 | Admin quản lý đơn, lịch tổng | Chức năng | `admin-bookings` | 5 | Không | Xong (PR #40) |
| 10 | Admin quản lý nhân viên, khách hàng | Chức năng | `people` | 1 | Không | Xong (PR #41) |
| 11 | Bảng Kanban công việc | Chức năng | `tasks` | 10 | Kanban | Xong (PR #42) |
| 12 | Email xác nhận đặt sân | Chức năng | `email` | 5 | Không | Xong (PR #43) |
| 13 | Trang tổng quan admin | Chức năng | `admin-dashboard` | 5 | Tổng quan admin | Xong (PR #44) |
| 14 | Hoàn thiện và deploy | Hoàn thiện | `release` | 0–13 | Không | Đang làm (đã deploy; còn chuyển repo Public + CodeQL) |

**Trạng thái:** `Chưa làm` · `Đang làm` · `Chờ giao diện` (xong backend, chờ bước 0 để làm giao diện) · `Xong (PR #n)`.

**Thứ tự gợi ý theo tuần:** tuần 1: 0, 1 · tuần 2: 2, 3, 4 · tuần 3: 5, 6 · tuần 4: 7, 8, 9 · tuần 5: 10, 11, 12, 13 · tuần 6: 14. Bước có cùng điều kiện (ví dụ 6–9 sau bước 5) làm theo thứ tự nào cũng được.

## Chi tiết từng bước

Mục **Mô tả** là nội dung `/buoc` giao cho quy trình. Sửa mô tả ở đây nếu muốn đổi phạm vi trước khi chạy.

### Bước 0 – Khởi tạo giao diện web (Next.js)
- **Loại:** Thiết lập (làm trực tiếp, branch `chore/web-setup`, không qua BA / Tech Lead)
- **Mô tả:** Khởi tạo `web/` theo `web/README.md`: Next.js App Router + TypeScript + Tailwind + ESLint; shadcn/ui (button, input, label, form, card, dialog, sonner, skeleton); provider TanStack Query; layout chung (header, footer, `<html lang="vi">`, font qua `next/font`); `web/src/lib/format.ts` (tiền VND, ngày `dd/MM/yyyy`, giờ 24h theo Asia/Ho_Chi_Minh) kèm test Vitest; `web/src/lib/api.ts` (gọi `NEXT_PUBLIC_API_URL`, `credentials: "include"`, đọc lỗi `{ error: { code, message } }`); `web/.env.example`; `app/robots.ts` chặn `/admin`, `/staff`, `/account`; job CI cho web (lint, test, build); bật khối `web` trong `.github/dependabot.yml`.
- **Xong khi:** `npm run lint`, `npm test`, `npm run build` trong `web/` pass; trang chủ tạm hiển thị được; CI xanh.
- **Sau bước này:** nếu bước nào đang `Chờ giao diện` (ví dụ bước 1), làm phần giao diện của bước đó trước khi sang bước mới.

### Bước 1 – Đăng ký, đăng nhập, phân quyền
- **Mô tả:** Đăng ký, đăng nhập, đăng xuất, lấy thông tin người dùng hiện tại; JWT trong cookie httpOnly; phân quyền 3 vai trò; rate limit chặt cho đăng nhập; trang `/login` và `/register`.
- **Màn hình:** `/login`, `/register`
- **Lưu ý:** Đang làm trên branch `feature/auth` (máy chủ dự án). Chưa có `web/` nên làm backend trước; nếu xong backend trước bước 0, đặt trạng thái `Chờ giao diện`.

### Bước 2 – Admin quản lý cụm sân, sân con, môn
- **Mô tả:** Admin thêm / sửa / ngừng hoạt động cụm sân (tên, slug, địa chỉ, mô tả, giờ mở cửa) và sân con theo môn; quản lý danh sách môn; trang `/admin/venues`; layout khu vực admin có menu, chặn người không phải ADMIN.
- **Màn hình:** `/admin/venues`
- **Lưu ý:** Ảnh sân để sau (cần dịch vụ lưu ảnh). Ngừng hoạt động thay vì xoá để không mất lịch sử đơn.

### Bước 3 – Admin quản lý bảng giá
- **Mô tả:** Admin quản lý bảng giá theo sân, ngày trong tuần và khung giờ (giờ thường, cao điểm, cuối tuần) tại `/admin/pricing`; kiểm tra khung giờ không chồng nhau và nằm trong giờ mở cửa; sửa `calcPrice` để tính đúng khi một đơn kéo qua nhiều khung giá.
- **Màn hình:** `/admin/pricing`
- **Lưu ý:** Còn TODO trong `api/src/modules/bookings/booking.service.ts` về tách giá nhiều khung.

### Bước 4 – Trang chủ, tìm sân, chi tiết cụm sân
- **Mô tả:** Trang công khai: trang chủ (ô tìm theo môn, ngày, giờ; cụm sân nổi bật), `/venues` (danh sách, lọc theo môn, giá), `/venues/[slug]` (thông tin, bảng giá, lưới khung giờ trống theo ngày của từng sân con); API tra cứu giờ trống; đủ yêu cầu SEO (Server Component, metadata, ISR, JSON-LD, `sitemap.ts`).
- **Màn hình:** `/`, `/venues`, `/venues/[slug]`
- **Figma:** Trang chủ, Chi tiết cụm sân
- **Lưu ý:** Lưới giờ phải dùng được trên điện thoại 375px.

### Bước 5 – Đặt sân một lần
- **Mô tả:** Khách đặt sân từ lưới giờ trống: trang `/booking/new` chọn sân con và giờ, xem giá, xác nhận; hoàn thiện API `POST /api/bookings` đã có (transaction + `FOR UPDATE`); test 2 request đặt trùng song song chỉ 1 thành công; thông báo tiếng Việt khi trùng giờ.
- **Màn hình:** `/booking/new`
- **Figma:** Đặt sân
- **Lưu ý:** Chức năng quan trọng nhất khi phỏng vấn. Duyệt thiết kế kỹ, tự đọc hiểu phần transaction (ADR-0001). Thêm kiểm tra đơn phải nằm trong giờ mở cửa của cụm sân (giờ Việt Nam), sai thì trả lỗi có mã riêng (ví dụ `OUTSIDE_OPENING_HOURS`); bước 2 chỉ cảnh báo khi đổi giờ (venues Q-QA-02, chốt 2026-11-08).

### Bước 6 – Đơn của tôi, huỷ đơn, hồ sơ
- **Mô tả:** Trang `/account/bookings` (đơn sắp tới, đã qua); khách huỷ đơn trước giờ chơi 24 giờ; chỉ xem / huỷ đơn của chính mình; trang `/account` đổi họ tên, số điện thoại, mật khẩu.
- **Màn hình:** `/account`, `/account/bookings`

### Bước 7 – Đặt sân định kỳ hằng tuần
- **Mô tả:** Đặt sân định kỳ (thứ trong tuần, giờ, ngày bắt đầu, số tuần 2–12) trong trang đặt sân; kiểm tra trùng cho tất cả các tuần trong một transaction; huỷ cả chuỗi hoặc từng buổi.
- **Màn hình:** `/booking/new` (thêm lựa chọn định kỳ)
- **Lưu ý:** Phải chốt chính sách khi có tuần bị trùng (mục 5 của `docs/plan.md`, đang CHƯA CHỐT): "tất cả hoặc không" hay "tạo các tuần còn trống".

### Bước 8 – Lịch sân hôm nay, check-in (nhân viên)
- **Mô tả:** Nhân viên xem lưới sân × giờ của hôm nay tại các cụm sân được gán, check-in khách (đơn chuyển sang `CHECKED_IN`); chỉ thấy cụm sân mình được gán.
- **Màn hình:** `/staff`

### Bước 9 – Admin quản lý đơn, lịch tổng
- **Mô tả:** `/admin/bookings` (lọc theo ngày, cụm sân, trạng thái; phân trang; xem chi tiết; huỷ thay khách) và `/admin/calendar` (lịch tuần của toàn bộ sân).
- **Màn hình:** `/admin/bookings`, `/admin/calendar`

### Bước 10 – Admin quản lý nhân viên, khách hàng
- **Mô tả:** `/admin/staff` (tạo tài khoản nhân viên, gán cụm sân, ngừng hoạt động) và `/admin/customers` (danh sách khách, lịch sử đặt, phân trang).
- **Màn hình:** `/admin/staff`, `/admin/customers`

### Bước 11 – Bảng Kanban công việc
- **Mô tả:** `/admin/tasks` kéo thả công việc giữa các cột Mới → Đã giao → Đang làm → Xong (dnd-kit), giao việc cho nhân viên, gắn sân hoặc đơn, đặt hạn; `/staff/tasks` nhân viên xem và cập nhật việc của mình.
- **Màn hình:** `/admin/tasks`, `/staff/tasks`
- **Figma:** Kanban
- **Lưu ý:** Kéo thả phải dùng được trên điện thoại và bằng bàn phím.

### Bước 12 – Email xác nhận đặt sân
- **Mô tả:** Gửi email khi đặt sân và khi huỷ đơn (Nodemailer); môi trường dev dùng Mailpit để xem email; gửi email lỗi không làm hỏng việc đặt sân.
- **Lưu ý:** Cần cài Mailpit trên máy (hướng dẫn sẽ có trong bước này).

### Bước 13 – Trang tổng quan admin
- **Mô tả:** Trang `/admin`: doanh thu hôm nay / tuần / tháng, số đơn, tỷ lệ lấp đầy theo khung giờ (biểu đồ); API thống kê.
- **Màn hình:** `/admin`
- **Figma:** Tổng quan admin

### Bước 14 – Hoàn thiện và deploy
- **Loại:** Hoàn thiện (làm trực tiếp theo checklist, branch `chore/release`; dừng hỏi chủ dự án ở các mục cần tài khoản)
- **Checklist:**
    - [x] Tài liệu API (Swagger / OpenAPI) từ schema Zod
    - [x] Sentry cho `web/` và `api/`; log bằng pino (bản demo chưa đặt `SENTRY_DSN`, Sentry đang tắt)
    - [x] Trang Chính sách bảo mật, Điều khoản sử dụng, Chính sách huỷ đơn
    - [x] Lighthouse trang chủ và chi tiết cụm sân ≥ 90 ở cả 4 hạng mục
    - [x] Deploy: web lên Vercel, API + MySQL lên Railway hoặc Render; seed dữ liệu demo (cần tài khoản của chủ dự án); làm đủ checklist deploy ở `docs/features/auth/design.md` 2.12 (gồm chạy lại seed tài khoản demo theo lịch, ví dụ mỗi giờ – recurring-booking TB-1)
    - [x] README: ảnh chụp màn hình, link demo, tài khoản thử, một hình ERD, điểm Lighthouse
    - [ ] Chuyển repo sang Public, bật CodeQL
- **Xong khi:** đạt toàn bộ mục "Bản 1 được coi là xong khi" trong `docs/plan.md`.
