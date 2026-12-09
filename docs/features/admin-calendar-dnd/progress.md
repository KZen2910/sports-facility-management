# Tiến độ: Lịch tổng kéo thả dời giờ đơn

- **Slug:** `admin-calendar-dnd`
- **Branch:** `feature/admin-calendar-dnd`
- **Cập nhật lần cuối:** 2026-12-09

PM (lệnh `/feature`) cập nhật file này sau mỗi bước. Khi chạy lại `/feature`, quy trình đọc file này để làm tiếp từ chỗ dừng.

## Các bước

| # | Bước | Trạng thái | Ghi chú |
| --- | --- | --- | --- |
| 1 | BA – yêu cầu (bản gọn) | Xong | 5 story, Q1–Q15 (773a72f) |
| 2 | Tech Lead – thiết kế + duyệt chung yêu cầu và thiết kế | Đã duyệt | 2026-12-09 theo đề xuất (Q1–Q15, TL-1..9); design.md + ADR-0021 nháp (22610c4); TL-1..9; BE 13 task, FE 9 task |
| 3 | Figma – chỉ màn hình chính | BỎ QUA – không có màn hình chính | Roadmap: không cần Figma (/admin/calendar không thuộc 5 màn hình chính) |
| 4 | QA – viết test case | Xong | 183 TC (50 unit, 113 integration, 10 E2E, 10 thủ công), b5c8f77; Q-QA-1..3 theo QA (2026-12-09) |
| 5 | Backend | Xong | BE-1..13; api 4290 pass / 2 skip (TC-J16 sửa sau, chạy riêng pass); migration booking_moves (FK booking_id RESTRICT, có cột notified_at; đã bỏ migration cascade sau review); TC-001..127 trừ TC-104 |
| 6 | Frontend | Xong (chờ kiểm tay FE-9) | FE-1..8; web 3944 test pass (282 file), lint + tsc + build pass; E2E `web/e2e/admin-calendar-dnd.spec.ts` chỉ chạy được trên CI; chưa kiểm tay 375 / 1024 / 1440px, NVDA (FE-9, TC-174..176) |
| 7 | QA – chạy test | Xong | 183 TC: 162 Pass, 0 Fail, 11 E2E chờ CI, 10 thủ công; api 4291 pass / 2 skip; web 3943 pass + tour-runner fail ngẫu nhiên (chạy riêng pass, ngoài phạm vi) |
| 8 | Review code + bảo mật | Xong | Review code: 2 phải sửa (email "Lịch cũ" khi dời 2 lần cách 35 s, test tour-runner chập chờn) + nên sửa; bảo mật: 0 Cao, TB-1 hàng đợi email trễ, T-1..T-4 – đã sửa (bỏ migration cascade, giữ RESTRICT, thêm notified_at). DB test reset 2026-12-09. api 4311 pass / 2 skip, web 3946 pass |
| 9 | Nghiệm thu | Đạt | 2026-12-09 chủ dự án nghiệm thu |
| 10 | Pull Request | Mở (CI xanh, chờ merge) | [#77](https://github.com/KZen2910/sports-facility-management/pull/77) |

## Đồng bộ công cụ

Google Docs chỉ dùng khi chủ dự án yêu cầu; mặc định để `KHÔNG DÙNG`.

| Tài liệu | Dịch vụ | Trạng thái | Link | Ghi chú |
| --- | --- | --- | --- | --- |
| Giao diện | Figma | ĐÃ VẼ / CHƯA VẼ / BỎ QUA | | |
| requirements.md | Google Docs | KHÔNG DÙNG | | |
| design.md | Google Docs | KHÔNG DÙNG | | |

### Lần dừng gần nhất
- **Dịch vụ:**
- **Loại lỗi:** hết lượt / hết phiên / chưa kết nối
- **Thông báo lỗi:**
- **Thời gian:**
- **Đã xong:**
- **Còn lại:**
