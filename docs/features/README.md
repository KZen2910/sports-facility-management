# Chức năng

Mỗi chức năng một thư mục `<slug>/` gồm `requirements.md`, `design.md`, `test-cases.md`. Tạo bằng lệnh `/feature <mô tả>` trong Claude Code (xem `docs/process.md`).

| Slug | Chức năng | Trạng thái | PR |
| --- | --- | --- | --- |
| `auth` | Đăng ký, đăng nhập, đăng xuất, phân quyền 3 vai trò (API + giao diện) | Đã merge | [#22](https://github.com/KZen2910/sports-facility-management/pull/22), [#25](https://github.com/KZen2910/sports-facility-management/pull/25) |
| `venues` | Admin quản lý cụm sân, sân con, môn; khu vực /admin | Đã merge | [#26](https://github.com/KZen2910/sports-facility-management/pull/26) |
| `pricing` | Admin quản lý bảng giá; đặt sân tính giá theo phút qua nhiều khung | Đã merge | [#28](https://github.com/KZen2910/sports-facility-management/pull/28) |
| `venue-browse` | Trang chủ, tìm sân, chi tiết cụm sân, lưới giờ trống, SEO | Đã merge | [#29](https://github.com/KZen2910/sports-facility-management/pull/29) |
| `booking` | Đặt sân một lần: khoá dòng, chống đặt trùng, giá theo khung, test đồng thời | Đã merge | [#30](https://github.com/KZen2910/sports-facility-management/pull/30) |
| `my-account` | Đơn của tôi, huỷ đơn trước 24 giờ, hồ sơ, đổi mật khẩu (token_version) | Đã merge | [#31](https://github.com/KZen2910/sports-facility-management/pull/31) |
| `recurring-booking` | Đặt sân định kỳ hằng tuần: tất cả hoặc không, giới hạn chuỗi, huỷ cả chuỗi | Đã merge | [#35](https://github.com/KZen2910/sports-facility-management/pull/35) |
| `staff-schedule` | Nhân viên: lịch sân hôm nay theo cụm, check-in khách (UPDATE có điều kiện) | Đã merge | [#39](https://github.com/KZen2910/sports-facility-management/pull/39) |
| `admin-bookings` | Admin: danh sách đơn có lọc, huỷ hộ đơn / chuỗi kèm lý do, lịch tuần; che liên hệ với tài khoản demo | Đã merge | [#40](https://github.com/KZen2910/sports-facility-management/pull/40) |
| `people` | Admin: nhân viên (tạo, mật khẩu tạm, gán cụm, ngừng), khách hàng (số liệu, ngừng kèm huỷ đơn); chặn tài khoản ngừng (ADR-0012) | Đã merge | [#41](https://github.com/KZen2910/sports-facility-management/pull/41) |
| `tasks` | Kanban công việc: kéo thả (chuột, bàn phím, cảm ứng), giao việc theo cụm, version 409, khoá task_boards (ADR-0013); nhân viên cập nhật việc của mình | Đã merge | [#42](https://github.com/KZen2910/sports-facility-management/pull/42) |
| `email` | Email đặt / huỷ đơn (Nodemailer, Mailpit khi dev): gửi sau commit trong tiến trình (ADR-0014), escape, hạn mức chống lạm dụng, TLS bắt buộc ở production | Đã merge | [#43](https://github.com/KZen2910/sports-facility-management/pull/43) |
| `admin-dashboard` | Trang tổng quan admin: doanh thu 3 kỳ (Decimal), đơn hôm nay, tỷ lệ lấp đầy theo giờ (biểu đồ tự vẽ + bảng thay thế), việc quá hạn | Đã merge | [#44](https://github.com/KZen2910/sports-facility-management/pull/44) |
| `chat-widget` | Widget chat trên mọi trang: linh vật Rái Cá 3D (Three.js, tải khi mở) + 2.5D dự phòng, bot soạn sẵn theo vai trò, tải theo 3 tầng giữ Lighthouse ≥ 90 (ADR-0016) | Đã merge | [#57](https://github.com/KZen2910/sports-facility-management/pull/57) |
| `live-chat` | Chat khách ↔ nhân viên trong widget Rái Cá, Hộp thư `/staff/inbox` theo cụm, SSE cùng tên miền + hub trong tiến trình (ADR-0017), gửi bù Last-Event-ID, giới hạn theo tài khoản / IP, tự đóng 24h, xoá 90 ngày | Đã merge | [#60](https://github.com/KZen2910/sports-facility-management/pull/60) |
| `realtime-slots` | Lưới giờ trống tự cập nhật (SSE công khai, PublicHub tách chat, 16 điểm phát sau commit, bộ đếm IP riêng + trần toàn tiến trình), xử lý giờ đang chọn bị mất, "Thử lại" khi lỗi mạng | Đã merge | [#68](https://github.com/KZen2910/sports-facility-management/pull/68) |
| `guided-tours` | Hướng dẫn từng bước: 10 bài theo vai trò, Rái Cá 2.5D bay tới nút, cấu hình + 44 `data-tour` (ADR-0018), không làm thay người dùng, tiến độ localStorage, gợi ý lần đầu, nạp lười | Xong | [#70](https://github.com/KZen2910/sports-facility-management/pull/70) |
| `excel-export` | Xuất báo cáo Excel 6 sheet cho Quản lý: exceljs stream trong transaction snapshot (ADR-0019), giới hạn 50.000 đơn, khoá 1 file / tài khoản, chống formula injection, demo chỉ dữ liệu seed, bài hướng dẫn mới | Đã merge | [#74](https://github.com/KZen2910/sports-facility-management/pull/74) |
| `excel-import` | Nhập bảng giá và sân con từ .xlsx: tải mẫu → xem trước lỗi từng dòng → xác nhận tất cả hoặc không; đọc bằng fflate + saxes trong bộ nhớ (ADR-0020), chặn ReDoS / zip bomb, khoá đọc 1 / tài khoản, demo chỉ xem trước | Đã merge | [#76](https://github.com/KZen2910/sports-facility-management/pull/76) |
| `admin-calendar-dnd` | Quản lý dời đơn trên lịch tổng bằng kéo thả (≥ 1024px) hoặc hộp "Dời đơn"; khoá 2 sân FOR UPDATE theo id, tính lại giá, hoàn tác 15 giây không giữ trạng thái (ADR-0021), email đổi lịch gửi trễ kèm QR mới | Đã merge | [#77](https://github.com/KZen2910/sports-facility-management/pull/77) |
| `ux-power` | Ctrl+K tìm nhanh (Quản lý, Nhân viên), cập nhật lạc quan + hoàn tác huỷ / check-in 15 giây (bảng `booking_status_events`, ADR-0022), chuyển trang mượt bằng View Transitions ở khu riêng tư | Chờ merge (PR-3) | [#78](https://github.com/KZen2910/sports-facility-management/pull/78), [#79](https://github.com/KZen2910/sports-facility-management/pull/79), [#80](https://github.com/KZen2910/sports-facility-management/pull/80) |
