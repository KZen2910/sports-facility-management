# Tiến độ: Admin quản lý đơn, lịch tổng

- **Slug:** `admin-bookings`
- **Branch:** `feature/admin-bookings`
- **Cập nhật lần cuối:** 2026-11-23

PM (lệnh `/feature`) cập nhật file này sau mỗi bước. Khi chạy lại `/feature`, quy trình đọc file này để làm tiếp từ chỗ dừng.

## Các bước

| # | Bước | Trạng thái | Ghi chú |
| --- | --- | --- | --- |
| 1 | BA – yêu cầu (bản gọn) | Đã duyệt (2026-11-23) | 5 US, BR-01..14, Q1–Q19 kèm đề xuất |
| 2 | Tech Lead – thiết kế + duyệt chung yêu cầu và thiết kế | Đã duyệt (2026-11-23) | design.md: 5 endpoint admin + sửa /api/me/bookings; migration admin_booking_cancel; TL-1..TL-17; BE-1..13, FE-1..8 |
| 3 | Figma – chỉ màn hình chính | BỎ QUA | Không có màn hình chính |
| 4 | QA – viết test case | Xong | 94 TC, d62f63e; Q-QA-01..08 chốt theo đề xuất 2026-11-23; Q-QA-09 theo đề xuất (ngày tự tính được vượt 2000..2099) |
| 5 | Backend | Xong | 2026-11-23; BE-1..BE-13, commit aa4333d..af09fd7; migration admin_booking_cancel; api 1937/1937 pass; 13/13 mutation đỏ; chi tiết 6 câu SQL (Prisma 7), danh sách ≤ 8, lịch ≤ 7, không N+1; newman chưa chạy (để QA) |
| 6 | Frontend | Xong | 2026-11-23; FE-1..FE-8, commit 1fc8670..50cda7e; web 1559 test + build pass; thử thật 375/1280px 75/75, axe 0 lỗi critical/serious |
| 7 | QA – chạy test | Xong (vòng 1) | 2026-11-23; 92/94 Pass, BUG-01..03 mức Thấp (a564dab); newman 42 assert 0 lỗi; api 1937, web 1561 |
| 8 | Review code + bảo mật | Xong | Code: Đồng ý, Nên sửa 1–4 + gợi ý đã sửa; bảo mật: C-1, TB-1, T-1, T-3 đã sửa, T-2/T-4 chấp nhận; BUG-01..03 đã sửa; api 1988, web 1589 test + build pass |
| 9 | Nghiệm thu | Xong | Chủ dự án nghiệm thu 2026-11-24 |
| 10 | Pull Request | Đã mở, chờ chủ dự án merge | https://github.com/KZen2910/sports-facility-management/pull/40 |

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

## Quyết định sau review (2026-11-23)
- Bảo mật C-1 (Cao) và TB-1 (Trung bình), chủ dự án đồng ý phương án PM đề xuất, đảo lại một phần Q18/TL-14:
  - Người xem là tài khoản demo (`DEMO_READONLY_EMAILS`): che email và số điện thoại của khách **không phải tài khoản seed** ở danh sách, chi tiết và lịch.
  - Tài khoản demo chỉ huỷ hộ được đơn hoặc chuỗi của tài khoản seed. Các đơn khác trả 403 "Tài khoản demo không được huỷ đơn này".
  - Rate limit riêng cho 2 route huỷ hộ: 30 lần / 15 phút / tài khoản.
  - T-1: thêm `Referrer-Policy: same-origin` cho `/admin`.
- Code review: Đồng ý. Sẽ sửa Nên sửa 1–4 và các gợi ý nhỏ.
