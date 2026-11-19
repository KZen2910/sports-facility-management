# Tiến độ: Đặt sân định kỳ hằng tuần

- **Slug:** `recurring-booking`
- **Branch:** `feature/recurring-booking`
- **Cập nhật lần cuối:** 2026-11-19

PM (lệnh `/feature`) cập nhật file này sau mỗi bước. Khi chạy lại `/feature`, quy trình đọc file này để làm tiếp từ chỗ dừng.

## Các bước

| # | Bước | Trạng thái | Ghi chú |
| --- | --- | --- | --- |
| 1 | BA – yêu cầu (bản gọn) | Đã duyệt (2026-11-15) | `requirements.md`: 5 user story, BR-01..15, Q1–Q18 (Q1 chính sách tuần trùng, Q2 cửa sổ 14 ngày, Q3 giới hạn đơn) |
| 2 | Tech Lead – thiết kế + duyệt chung yêu cầu và thiết kế | Đã duyệt (2026-11-15) | `design.md`: 4 route mới (xem trước, đặt chuỗi, xem / huỷ chuỗi) + đổi `POST /api/bookings` (10 đơn chỉ đếm đơn lẻ) và `GET /api/me/bookings` (khối `recurring`); không migration; ADR-0010; TL-1..TL-13 (TL-7, TL-8 là chỗ requirements cần sửa) |
| 3 | Figma – chỉ màn hình chính | BỎ QUA | Chỉ thêm khối "Định kỳ hằng tuần" vào màn hình "Đặt sân" đã có Figma ở bước 5 |
| 4 | QA – viết test case | Xong | 2026-11-17; 102 TC, fcf2ccf; Q-QA-01..07 chốt (cba6167) |
| 5 | Backend | Xong | 2026-11-17; BE-1..BE-12, commit 7540f8b..b7faf8d; không migration; api lint + typecheck + 1478/1478 pass; 10 mutation đều đỏ |
| 6 | Frontend | Xong | 2026-11-19; FE-1..FE-8 (69f7cee..9311f22) + sửa review (44ff9fb..adbaf75); web 1294 test pass |
| 7 | QA – chạy test | Xong | 2026-11-19; commit 46e2942; 102 TC: 101 Pass, 0 Fail, 1 Thủ công (TC-161); không bug |
| 8 | Review code + bảo mật | Xong | Code review: Đồng ý, 6 Nên sửa + gợi ý đã sửa. Bảo mật: C-1 Cao → chủ dự án chọn B (1 chuỗi/cụm, 5 chuỗi/24 giờ) đã làm; TB-2 index có status + index court_id riêng; T-1 limiter xem trước; TB-1 checklist deploy (f81de84..39305fa). PM kiểm 2026-11-19: api lint + typecheck + 1495/1495, web lint + typecheck + 1294/1294 + build pass |
| 9 | Nghiệm thu | Đạt | 2026-11-19 |
| 10 | Pull Request | Đã mở, chờ chủ dự án merge | https://github.com/KZen2910/sports-facility-management/pull/35 |

## Đồng bộ công cụ

Google Docs chỉ dùng khi chủ dự án yêu cầu; mặc định để `KHÔNG DÙNG`.

| Tài liệu | Dịch vụ | Trạng thái | Link | Ghi chú |
| --- | --- | --- | --- | --- |
| Giao diện | Figma | BỎ QUA | | Dùng màn hình "Đặt sân" của bước 5 |
| requirements.md | Google Docs | KHÔNG DÙNG | | |
| design.md | Google Docs | KHÔNG DÙNG | | |

### Lần dừng gần nhất
- **Dịch vụ:**
- **Loại lỗi:**
- **Thông báo lỗi:**
- **Thời gian:**
- **Đã xong:**
- **Còn lại:**
