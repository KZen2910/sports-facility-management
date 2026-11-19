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
| 6 | Frontend | Xong | 2026-11-19; FE-1..FE-8, commit 69f7cee..9311f22; web lint + typecheck + 1283 test + build pass; thử thật 375/1280px |
| 7 | QA – chạy test | Đang làm | |
| 8 | Review code + bảo mật | Đang làm | 2026-11-19: sửa phía API xong (design 2.12) – C-1 phương án B (422 `RECURRING_VENUE_LIMIT_REACHED`, `RECURRING_DAILY_LIMIT_REACHED`), TB-2 (migration index), T-1 (limiter xem trước), TB-1 (checklist deploy), Nên sửa 1–3, gợi ý; api lint + typecheck + test pass. Web chưa thêm câu cho 2 mã mới (design 4.4) |
| 9 | Nghiệm thu | | |
| 10 | Pull Request | | link PR |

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
