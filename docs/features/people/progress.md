# Tiến độ: Admin quản lý nhân viên, khách hàng

- **Slug:** `people`
- **Branch:** `feature/people`
- **Cập nhật lần cuối:** 2026-11-24

PM (lệnh `/feature`) cập nhật file này sau mỗi bước. Khi chạy lại `/feature`, quy trình đọc file này để làm tiếp từ chỗ dừng.

## Các bước

| # | Bước | Trạng thái | Ghi chú |
| --- | --- | --- | --- |
| 1 | BA – yêu cầu (bản gọn) | Đã duyệt (2026-11-24) | 7 US, BR-01..16, Q1–Q11 kèm đề xuất |
| 2 | Tech Lead – thiết kế + duyệt chung yêu cầu và thiết kế | Đã duyệt (2026-11-24) | design.md: 8 endpoint /api/admin/staff, /api/admin/customers + sửa admin bookings, login, requireAuth; migration people_account_status (users.is_active); ADR-0012 (đề xuất); TL-1..TL-11; BE-1..15, FE-1..9 |
| 3 | Figma – chỉ màn hình chính | BỎ QUA | Không có màn hình chính |
| 4 | QA – viết test case | Xong | 138 TC (b6b084a + cập nhật); Q-QA-01..07 chốt 2026-11-24 (Q-QA-06 phương án b) |
| 5 | Backend | Xong (2026-11-24) | BE-1..BE-15; lint + typecheck sạch, `npm test` 109 file / 2158 test pass; mutation 27/27 bị bắt; seed chạy 2 lần OK; chỗ khác design: design.md mục 10 |
| 6 | Frontend | Xong | 2026-11-24; FE-1..FE-9, commit a44c1b4..229c158; web 1735 test + build pass; thử thật 375/1280px 153/153, axe 0 lỗi critical/serious |
| 7 | QA – chạy test | Xong (vòng 1) | 2026-11-24; 134/138 Pass, BUG-01 (Postman, Thấp) (4a63092); api 2162, web 1735 + build; TC-123, TC-162 thủ công |
| 8 | Review code + bảo mật | Xong | Code: Đồng ý, Nên sửa 1–4 + gợi ý đã sửa; bảo mật: H-1, L-1, L-4 đã sửa, L-2 để bản 2, L-3 chấp nhận; BUG-01 đã sửa; api 2195, web 1741 test + build pass |
| 9 | Nghiệm thu | Xong | Chủ dự án nghiệm thu 2026-11-24 |
| 10 | Pull Request | Đã mở, chờ chủ dự án merge | https://github.com/KZen2910/sports-facility-management/pull/41 |

## Đồng bộ công cụ

Google Docs chỉ dùng khi chủ dự án yêu cầu; mặc định để `KHÔNG DÙNG`.

| Tài liệu | Dịch vụ | Trạng thái | Link | Ghi chú |
| --- | --- | --- | --- | --- |
| Giao diện | Figma | BỎ QUA | | Không thuộc 5 màn hình chính |
| requirements.md | Google Docs | KHÔNG DÙNG | | |
| design.md | Google Docs | KHÔNG DÙNG | | |

### Lần dừng gần nhất
- **Dịch vụ:**
- **Loại lỗi:** hết lượt / hết phiên / chưa kết nối
- **Thông báo lỗi:**
- **Thời gian:**
- **Đã xong:**
- **Còn lại:**

## Quyết định sau review (2026-11-24)
- Chủ dự án đồng ý sửa theo đề xuất PM:
  - H-1 (Cao): khi bật chế độ demo (`DEMO_READONLY_EMAILS` khác rỗng), mọi tài khoản seed vai trò STAFF/ADMIN tự được coi là tài khoản demo. Thêm `staff2@` vào checklist deploy và README. Thêm test chặn seed tạo STAFF/ADMIN nằm ngoài danh sách.
  - L-1: thêm giới hạn đăng nhập sai 5 lần / 15 phút / email, bên cạnh giới hạn theo IP.
  - L-4: seed xoá đơn / chuỗi lạ của `staff2@`, làm giống `khach-ngung@`.
  - L-2 (mật khẩu tạm bắt đổi / hết hạn) để bản 2. L-3 chấp nhận.
- Code review: Đồng ý. Sẽ sửa Nên sửa 1–4 và các gợi ý nhỏ. QA BUG-01 (Postman `no-store`) sửa luôn.
