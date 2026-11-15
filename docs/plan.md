# Kế hoạch dự án – Sports Facility Booking & Management System

Cập nhật: 2026-11-06. Bản đầy đủ có sơ đồ nằm trên claude.ai; file này là bản Markdown để Claude Code đọc.

## 1. Tổng quan

Web đặt sân thể thao (bóng đá mini, pickleball, cầu lông) kèm quản lý công việc cho nhân viên sân, dùng làm portfolio cho vị trí Frontend React và Fullstack JavaScript. Mục tiêu: hoàn thành bản 1 trong khoảng 6 tuần.

| Vai trò | Làm được gì |
| --- | --- |
| Khách hàng | Tìm sân trống, đặt sân theo giờ, đặt định kỳ hằng tuần, huỷ đơn, đánh giá |
| Nhân viên sân | Xem lịch sân trong ngày, check-in khách, nhận và cập nhật công việc (dọn sân, sửa lưới, chuẩn bị bóng) |
| Quản lý (admin) | Quản lý cụm sân, sân con, bảng giá theo khung giờ; bảng Kanban giao việc; thống kê doanh thu |

## 2. Chức năng theo giai đoạn

Bản 1 là bản đủ để đi phỏng vấn; bản 2 và 3 chỉ làm khi bản 1 đã chạy ổn, có test và đã deploy.

### Bản 1 – Cốt lõi
- [ ] Đăng ký, đăng nhập, phân quyền 3 vai trò
- [ ] Admin quản lý cụm sân, sân con, loại môn, bảng giá theo khung giờ (giờ thường, giờ cao điểm, cuối tuần)
- [ ] Khách tìm sân theo môn, ngày, giờ; xem lưới khung giờ trống
- [ ] Đặt sân một lần, chống trùng giờ bằng transaction
- [ ] Đặt định kỳ hằng tuần (ví dụ: tối thứ 3, 8 tuần liên tiếp)
- [ ] Huỷ đơn theo chính sách (huỷ trước 24 giờ)
- [ ] Nhân viên xem lịch sân trong ngày và check-in khách
- [ ] Bảng Kanban công việc: Mới → Đã giao → Đang làm → Xong, kéo thả
- [ ] Email xác nhận đặt sân

### Bản 2 – Nâng cao
- [ ] Cập nhật lưới giờ trống real-time khi có người vừa đặt (Socket.io)
- [ ] Thanh toán thử qua VNPay sandbox, giữ chỗ 10 phút chờ thanh toán
- [ ] Tự tạo công việc dọn sân sau mỗi ca
- [ ] Thống kê doanh thu, tỷ lệ lấp đầy sân theo khung giờ
- [ ] Đánh giá sân sau khi chơi

### Bản 3 – Điểm nhấn AI
- [ ] Khách gõ câu tự nhiên ("tối mai 4 người đánh pickleball gần trung tâm") → AI chuyển thành bộ lọc tìm sân
- [ ] AI gợi ý khung giờ vắng kèm giá rẻ hơn

## 3. Danh sách màn hình (bản 1)

| Khu vực | Màn hình | Đường dẫn | Nội dung chính |
| --- | --- | --- | --- |
| Khách | Trang chủ | `/` | Ô tìm kiếm (môn, ngày, giờ), sân nổi bật |
| Khách | Kết quả tìm kiếm | `/venues` | Danh sách cụm sân, lọc theo môn, giá, khu vực |
| Khách | Chi tiết cụm sân | `/venues/[slug]` | Ảnh, tiện ích, bảng giá, lưới khung giờ trống theo ngày |
| Khách | Đặt sân | `/booking/new` | Chọn sân con và giờ, đặt một lần hoặc định kỳ, xác nhận |
| Khách | Đơn của tôi | `/account/bookings` | Sắp tới, đã qua, huỷ đơn |
| Khách | Đăng nhập, đăng ký | `/login`, `/register` | Form dùng React Hook Form + Zod |
| Nhân viên | Lịch sân hôm nay | `/staff` | Lưới sân × giờ, nút check-in |
| Nhân viên | Việc của tôi | `/staff/tasks` | Danh sách việc được giao, cập nhật trạng thái |
| Admin | Tổng quan | `/admin` | Doanh thu hôm nay, số đơn, tỷ lệ lấp đầy |
| Admin | Cụm sân | `/admin/venues` | Thêm, sửa cụm sân và sân con |
| Admin | Bảng giá | `/admin/pricing` | Giá theo môn, khung giờ, ngày trong tuần |
| Admin | Đơn đặt sân | `/admin/bookings` | Lọc, xem chi tiết, huỷ thay khách |
| Admin | Lịch tổng | `/admin/calendar` | Lịch tuần của toàn bộ sân |
| Admin | Công việc | `/admin/tasks` | Bảng Kanban kéo thả, giao việc |
| Admin | Nhân viên | `/admin/staff` | Thêm nhân viên, gán cụm sân |
| Admin | Khách hàng | `/admin/customers` | Danh sách, lịch sử đặt |
| Chung | Hồ sơ | `/account` | Đổi thông tin, mật khẩu |

## 4. Database MySQL

Schema đầy đủ: `api/prisma/schema.prisma`.

| Bảng | Lưu gì | Quan hệ |
| --- | --- | --- |
| `users` | Khách, nhân viên, admin (cột `role`) | 1 user có nhiều booking, nhiều task |
| `venues` | Cụm sân: tên, địa chỉ, giờ mở cửa | 1 venue có nhiều court |
| `sports` | Môn: bóng đá mini, pickleball, cầu lông | 1 sport có nhiều court |
| `courts` | Sân con: "Sân 1", "Sân 2" | thuộc 1 venue, 1 sport |
| `price_rules` | Giá theo sân, ngày trong tuần, khung giờ | thuộc 1 court |
| `recurring_bookings` | Đơn định kỳ: thứ, giờ VN, ngày bắt đầu, số tuần (2–12); trạng thái suy ra từ các buổi | sinh ra nhiều booking |
| `bookings` | Một lần đặt: sân, giờ bắt đầu, giờ kết thúc, giá, trạng thái | thuộc 1 user, 1 court |
| `tasks` | Công việc: tiêu đề, trạng thái, người được giao, hạn | có thể gắn 1 court hoặc 1 booking |
| `staff_venues` | Nhân viên làm ở cụm sân nào | bảng nối users ↔ venues |

## 5. Chống đặt trùng sân và đặt định kỳ

Hai khoảng giờ trên cùng một sân bị trùng khi `start` mới < `end` cũ và `end` mới > `start` cũ; phép kiểm tra này và lệnh tạo đơn phải nằm trong cùng một transaction có khoá dòng.

**Đặt một lần:**
1. Mở transaction.
2. Khoá dòng sân bằng `SELECT ... FROM courts WHERE id = ? FOR UPDATE`, để hai người đặt cùng sân phải xếp hàng.
3. Tìm đơn trùng giờ trên sân đó, bỏ qua đơn đã huỷ.
4. Có đơn trùng → lỗi 409. Không trùng → tính giá theo `price_rules` rồi tạo đơn.
5. Commit.

Mẫu code: `api/src/modules/bookings/booking.service.ts`.

**Đặt định kỳ (ví dụ: tối thứ 3, 8 tuần):**
1. Khách chọn buổi đầu (sân, ngày bắt đầu trong 14 ngày, giờ) và số tuần 2–12; xem trước từng buổi kèm tình trạng và giá.
2. Sinh danh sách buổi bằng cách cộng 7 ngày theo lịch Việt Nam (cùng thứ, cùng giờ VN).
3. Trong một transaction: khoá dòng sân `FOR UPDATE`, khoá dòng khách, rồi kiểm tra trùng cho **tất cả** buổi bằng một câu truy vấn.
4. Chính sách khi trùng: **tất cả hoặc không** (đã chốt 2026-11-15) – có buổi trùng thì trả 409 kèm danh sách ngày trùng, không tạo buổi nào (ADR-0010).
5. Tạo 1 dòng `recurring_bookings` và các dòng `bookings` trỏ về nó. Mỗi khách tối đa 3 chuỗi đang hoạt động; giới hạn 10 đơn sắp tới chỉ đếm đơn một lần.

**Test bắt buộc:** gửi 2 request đặt cùng sân, cùng giờ song song (`Promise.all`) → chỉ 1 request thành công, request còn lại nhận 409.

## 6. Yêu cầu phi chức năng

Những yêu cầu không phải tính năng nhưng quyết định web có dùng tốt và chuyên nghiệp hay không. Mức 🔴 bắt buộc cho bản 1, 🟠 nên có trong bản 1, 🟡 để bản 2 trở đi.

### 6.1 SEO (chỉ cho trang công khai)

| Trang | Yêu cầu |
| --- | --- |
| `/`, `/venues`, `/venues/[slug]` | 🔴 Cần SEO. `/venues/[slug]` quan trọng nhất: mỗi cụm sân là một trang có thể lên Google |
| `/login`, `/register` | Chỉ cần tiêu đề trang đúng, không đẩy SEO |
| `/account`, `/staff`, `/admin` | 🔴 Chặn lập chỉ mục (`robots: { index: false }`) và chặn trong `robots.txt` |

Việc cần làm với Next.js:

- [ ] Trang công khai là Server Component, lấy dữ liệu trên server; `/venues/[slug]` dùng ISR (`revalidate`)
- [ ] Mỗi trang có `title` và `description` riêng qua `metadata` hoặc `generateMetadata()`, ví dụ: "Sân Pickleball ABC – Đặt sân online, giá từ 120.000đ/giờ"
- [ ] `app/sitemap.ts` tự sinh danh sách trang cụm sân
- [ ] `app/robots.ts` chặn `/admin`, `/staff`, `/account`
- [ ] Open Graph (tiêu đề, mô tả, ảnh sân) để chia sẻ lên Facebook, Zalo có ảnh xem trước
- [ ] JSON-LD trên trang chi tiết sân: tên, địa chỉ, giờ mở cửa
- [ ] HTML đúng ngữ nghĩa: mỗi trang một `h1`, dùng `nav`/`main`/`article`, ảnh có `alt`, `<html lang="vi">`
- [ ] Đường dẫn thân thiện bằng `slug` (đã có trong schema)

### 6.2 Trải nghiệm người dùng và giao diện

- [ ] 🔴 **Ưu tiên mobile**: thiết kế cho điện thoại trước. Lưới khung giờ và bảng Kanban phải dùng được trên màn hình 375px
- [ ] 🔴 **Đủ 4 trạng thái** ở mọi màn hình lấy dữ liệu: đang tải (skeleton), lỗi (kèm nút thử lại), rỗng (kèm hướng dẫn), có dữ liệu
- [ ] 🔴 **Thông báo lỗi dễ hiểu** bằng tiếng Việt, dựa trên `error.code` backend trả về (ví dụ `BOOKING_CONFLICT` → "Khung giờ này đã có người đặt, vui lòng chọn giờ khác")
- [ ] 🔴 **Định dạng kiểu Việt Nam**: tiền `120.000 ₫` (`Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' })`), ngày `10/11/2026`, giờ 24h `18:30`, luôn hiển thị theo múi giờ Asia/Ho_Chi_Minh
- [ ] 🟠 **Accessibility**: dùng được bằng bàn phím, input có `label`, độ tương phản màu đủ, nút chỉ có icon thì có `aria-label`
- [ ] 🟡 Dark mode, PWA, đa ngôn ngữ (next-intl)

### 6.3 Hiệu năng

- [ ] 🟠 Ảnh dùng `next/image`, font dùng `next/font`
- [ ] 🟠 Danh sách dài (đơn đặt, khách hàng) có phân trang ở cả API và giao diện
- [ ] 🟠 Index database cho truy vấn hay dùng (bảng `bookings` đã có index `courtId, startAt, endAt`)
- [ ] 🟠 Lighthouse trên trang chủ và trang chi tiết sân: Performance, Accessibility, Best Practices, SEO đều ≥ 90

### 6.4 Bảo mật

Đã quy định trong `CLAUDE.md` (validate, phân quyền, rate limit, Helmet, cookie httpOnly, chỉ xem đơn của chính mình). Bổ sung:

- [ ] 🔴 Route đăng nhập, đăng ký, quên mật khẩu có rate limit chặt hơn mức chung
- [ ] 🟠 Bật Dependabot và CodeQL trên GitHub; CI quét lộ secret (đã có gitleaks)

### 6.5 Vận hành và theo dõi

- [ ] 🟠 **Sentry** (gói miễn phí) ở cả `web/` và `api/` để biết khi người dùng gặp lỗi trên bản demo
- [ ] 🟠 Log có cấu trúc bằng **pino** thay cho `console.log`; không log mật khẩu, token
- [ ] 🟡 Backup database tự động trên nơi deploy
- [ ] 🟡 Analytics (Umami hoặc Plausible): lượt xem, tỷ lệ đặt thành công

### 6.6 Tài liệu, dữ liệu mẫu và pháp lý

- [ ] 🔴 **Seed dữ liệu mẫu** (`api/prisma/seed.ts`): 3 tài khoản thử cho 3 vai trò, vài cụm sân, sân con, bảng giá, đơn đặt
- [ ] 🔴 **README**: ảnh chụp màn hình, link demo, tài khoản thử, cách chạy, điểm Lighthouse
- [ ] 🟠 Tài liệu API (Swagger / OpenAPI) và sơ đồ database
- [ ] 🟠 Trang **Chính sách bảo mật**, **Điều khoản sử dụng**, **Chính sách huỷ đơn**, vì web thu thập họ tên, email, số điện thoại

### 6.7 Không làm ở giai đoạn này

Chịu tải hàng nghìn người cùng lúc, cache phức tạp, microservice, nhiều máy chủ. Chỉ cần khi có lượng người dùng thật lớn.

## 7. Lộ trình bản 1

| Tuần | Nội dung |
| --- | --- |
| 1 | Nền tảng: repo, Docker MySQL, schema Prisma, seed dữ liệu mẫu, API đăng ký và đăng nhập, trang login |
| 2 | Quản lý sân: admin quản lý cụm sân, sân con, bảng giá; trang tìm sân và chi tiết sân có SEO (metadata, sitemap, robots) |
| 3 | Đặt sân một lần: API có transaction, lưới khung giờ trống, trang đặt sân, đơn của tôi |
| 4 | Định kỳ và nhân viên: đặt định kỳ, huỷ đơn, lịch sân hôm nay, check-in |
| 5 | Công việc: Kanban kéo thả, giao việc, email xác nhận |
| 6 | Hoàn thiện: test đặt trùng song song, CI, Sentry, trang pháp lý, kiểm tra Lighthouse, deploy Vercel và Railway, README có link demo |

Mỗi tuần kết thúc bằng một phần chạy được từ giao diện đến database. Tuần 3 khó nhất; nếu trễ, cắt bớt giao diện admin chứ không cắt test chống đặt trùng.

**Bản 1 được coi là xong khi:**
- [ ] Khách đặt được sân từ đầu đến cuối trên link demo
- [ ] Test 2 request đặt trùng song song chỉ cho 1 request thành công
- [ ] Mọi route ghi dữ liệu đều có validate Zod và kiểm tra quyền
- [ ] CI chạy lint, test, build trên mỗi Pull Request
- [ ] README có ảnh chụp màn hình, link demo, tài khoản thử cho 3 vai trò, cách chạy bằng Docker
- [ ] Mọi màn hình dùng được trên điện thoại và có đủ 4 trạng thái (tải, lỗi, rỗng, có dữ liệu)
- [ ] Lighthouse trang chủ và trang chi tiết sân ≥ 90 ở cả 4 hạng mục
- [ ] Giải thích được bằng lời: vì sao dùng transaction và khoá dòng, vì sao dùng Decimal cho tiền
