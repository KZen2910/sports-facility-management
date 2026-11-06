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
| `recurring_bookings` | Đơn định kỳ: thứ mấy, giờ, từ ngày, số tuần | sinh ra nhiều booking |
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
1. Sinh danh sách 8 khoảng giờ từ `startDate`, `dayOfWeek`, `weeks`.
2. Trong một transaction, khoá dòng sân rồi kiểm tra trùng cho cả 8 khoảng.
3. Chính sách khi trùng: **CHƯA CHỐT** – "tất cả hoặc không" hay "tạo tuần còn trống và báo tuần bị trùng".
4. Tạo 1 dòng `recurring_bookings` và các dòng `bookings` trỏ về nó.

**Test bắt buộc:** gửi 2 request đặt cùng sân, cùng giờ song song (`Promise.all`) → chỉ 1 request thành công, request còn lại nhận 409.

## 6. Lộ trình bản 1

| Tuần | Nội dung |
| --- | --- |
| 1 | Nền tảng: repo, Docker MySQL, schema Prisma, API đăng ký và đăng nhập, trang login |
| 2 | Quản lý sân: admin quản lý cụm sân, sân con, bảng giá; trang tìm sân và chi tiết sân |
| 3 | Đặt sân một lần: API có transaction, lưới khung giờ trống, trang đặt sân, đơn của tôi |
| 4 | Định kỳ và nhân viên: đặt định kỳ, huỷ đơn, lịch sân hôm nay, check-in |
| 5 | Công việc: Kanban kéo thả, giao việc, email xác nhận |
| 6 | Hoàn thiện: test đặt trùng song song, CI, deploy Vercel và Railway, README có link demo |

Mỗi tuần kết thúc bằng một phần chạy được từ giao diện đến database. Tuần 3 khó nhất; nếu trễ, cắt bớt giao diện admin chứ không cắt test chống đặt trùng.

**Bản 1 được coi là xong khi:**
- [ ] Khách đặt được sân từ đầu đến cuối trên link demo
- [ ] Test 2 request đặt trùng song song chỉ cho 1 request thành công
- [ ] Mọi route ghi dữ liệu đều có validate Zod và kiểm tra quyền
- [ ] CI chạy lint, test, build trên mỗi Pull Request
- [ ] README có ảnh chụp màn hình, link demo, tài khoản thử cho 3 vai trò, cách chạy bằng Docker
- [ ] Giải thích được bằng lời: vì sao dùng transaction và khoá dòng, vì sao dùng Decimal cho tiền
