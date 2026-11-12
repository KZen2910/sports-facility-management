# Tiến độ: Đặt sân một lần

- **Slug:** `booking`
- **Branch:** `feature/booking`
- **Cập nhật lần cuối:** 2026-11-12

PM (lệnh `/feature`) cập nhật file này sau mỗi bước. Khi chạy lại `/feature`, quy trình đọc file này để làm tiếp từ chỗ dừng.

## Các bước

| # | Bước | Trạng thái | Ghi chú |
| --- | --- | --- | --- |
| 1 | BA – yêu cầu (bản gọn) | Đã duyệt (2026-11-12) | 2026-11-12; `requirements.md`: 5 user story, BR-01..BR-14, bảng thông báo theo mã lỗi, câu hỏi mở Q1–Q15 (đều có đề xuất mặc định) |
| 2 | Tech Lead – thiết kế + duyệt chung yêu cầu và thiết kế | Đã duyệt (2026-11-12) | 2026-11-12; `design.md`: POST hoàn thiện (11 bước kiểm tra, khoá sân → khoá khách), quote + booking-context công khai, migration index `bookings(user_id, start_at)`, seed cụm mở 24:00, BE-1..12 / FE-1..8, câu hỏi TL-1..TL-13; ADR-0007 (Đề xuất) |
| 3 | Figma – chỉ màn hình chính | Đang làm | Màn hình chính "Đặt sân" (`/booking/new`) |
| 4 | QA – viết test case | | |
| 5 | Backend | | |
| 6 | Frontend | | |
| 7 | QA – chạy test | | |
| 8 | Review code + bảo mật | | |
| 9 | Nghiệm thu | | |
| 10 | Pull Request | | link PR |

## Đồng bộ công cụ

Google Docs chỉ dùng khi chủ dự án yêu cầu; mặc định để `KHÔNG DÙNG`.

| Tài liệu | Dịch vụ | Trạng thái | Link | Ghi chú |
| --- | --- | --- | --- | --- |
| Giao diện | Figma | CHƯA VẼ | | |
| requirements.md | Google Docs | KHÔNG DÙNG | | |
| design.md | Google Docs | KHÔNG DÙNG | | |

### Lần dừng gần nhất
- **Dịch vụ:**
- **Loại lỗi:** hết lượt / hết phiên / chưa kết nối
- **Thông báo lỗi:**
- **Thời gian:**
- **Đã xong:**
- **Còn lại:**
