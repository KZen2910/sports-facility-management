# Tiến độ: Quản lý cụm sân, sân con và môn

- **Slug:** `venues`
- **Branch:** `feature/venues`
- **Cập nhật lần cuối:** 2026-11-09

PM (lệnh `/feature`) cập nhật file này sau mỗi bước. Khi chạy lại `/feature`, quy trình đọc file này để làm tiếp từ chỗ dừng.

## Các bước

| # | Bước | Trạng thái | Ghi chú |
| --- | --- | --- | --- |
| 1 | BA – yêu cầu (bản gọn) | Đã duyệt | 2026-11-08; 6 user story, BR-01..BR-14; Q1–Q12 chốt theo đề xuất mặc định |
| 2 | Tech Lead – thiết kế + duyệt chung yêu cầu và thiết kế | Đã duyệt | 2026-11-08; design.md: 12 endpoint `/api/admin/*`, migration `venue_sport_status`, sửa khoá dòng `booking.service.ts`, ADR-0003, ADR-0004, câu hỏi TL-1..TL-7; duyệt cùng Q1–Q12 |
| 3 | Figma – chỉ màn hình chính | BỎ QUA – không có màn hình chính | |
| 4 | QA – viết test case | Xong | 2026-11-08; 158 TC (28 Unit, 102 API, 28 Thủ công), commit da408d2; Q-QA-01..10 chốt theo đề xuất (1423be4, ce4fb14) |
| 5 | Backend | Xong | 2026-11-08; BE-1..BE-11 + BE-3b, commit 487e184..68d6983; migration venue_sport_status; api lint + typecheck + 509/509 test pass |
| 6 | Frontend | Xong | 2026-11-08; FE-1..FE-10, commit 48c307a..8baf052; web lint + typecheck + 474 test + build pass; thử 375px với API thật |
| 7 | QA – chạy test | Xong | 2026-11-08; commit 7ddd048 (+19 test biên); 158 TC: 152 Pass, 2 Fail (BUG-01 Thấp, BUG-02 Trung bình → đã sửa 9537e07, 867d3ab), 4 Thủ công |
| 8 | Review code + bảo mật | Xong | Code review: Đồng ý, 3 Nên sửa đã sửa (4ee3060, 2b42ba0, c2f299b) + gợi ý NFC q, closeTime, SelectField generic. Bảo mật: không Nghiêm trọng/Cao/Trung bình; L1, L3 đã sửa; L2 (escape JSON-LD) chuyển bước 4. PM kiểm: api lint + typecheck + 537/537, web lint + typecheck + 495/495 + build pass |
| 9 | Nghiệm thu | Đạt | 2026-11-09; chủ dự án nghiệm thu trên localhost (mở qua IP LAN bị Next dev chặn JS – ghi việc còn lại) |
| 10 | Pull Request | Đã mở, chờ chủ dự án merge | https://github.com/KZen2910/sports-facility-management/pull/26 |

## Đồng bộ công cụ

Google Docs chỉ dùng khi chủ dự án yêu cầu; mặc định để `KHÔNG DÙNG`.

| Tài liệu | Dịch vụ | Trạng thái | Link | Ghi chú |
| --- | --- | --- | --- | --- |
| Giao diện | Figma | CHƯA VẼ | | |
| requirements.md | Google Docs | KHÔNG DÙNG | | |
| design.md | Google Docs | KHÔNG DÙNG | | |

### Lần dừng gần nhất
- **Dịch vụ:**
- **Loại lỗi:**
- **Thông báo lỗi:**
- **Thời gian:**
- **Đã xong:**
- **Còn lại:**
