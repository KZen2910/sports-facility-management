# Tiến độ: Trung tâm thông báo trên header

- **Slug:** `notification-center`
- **Branch:** `feature/notification-center`
- **Cập nhật lần cuối:** 2026-12-23

PM (lệnh `/feature`) cập nhật file này sau mỗi bước. Khi chạy lại `/feature`, quy trình đọc file này để làm tiếp từ chỗ dừng.

## Các bước

| # | Bước | Trạng thái | Ghi chú |
| --- | --- | --- | --- |
| 1 | BA – yêu cầu (bản gọn) | Xong | requirements.md, 6 user story, Q1–Q11 chủ dự án đã chốt theo đề xuất (2026-12-23) |
| 2 | Tech Lead – thiết kế + duyệt chung yêu cầu và thiết kế | Xong, đã duyệt 2026-12-23 | design.md (4 API, bảng `notifications`, 9 task BE + 7 task FE), ADR-0042 (Đã chấp nhận); TQ-1..8 đã chốt theo đề xuất, requirements đã đồng bộ |
| 3 | Figma – chỉ màn hình chính | BỎ QUA – không có màn hình chính | chủ dự án chọn không vẽ (Q11 / TQ-7) |
| 4 | QA – viết test case | Xong | test-cases.md: 85 TC (TC-1757..1799 và TC-1810..1851), 2 câu hỏi cho BA (QA-1, QA-2) |
| 5 | Backend | Xong (2026-12-23) | 7 commit, lint + typecheck + 3068 test không DB pass; test tích hợp chạy trên CI (worktree không có DB test) |
| 6 | Frontend | Xong (2026-12-23) | gộp từ feature/notification-center-web; lint + typecheck + build pass |
| 7 | QA – chạy test | Xong (chờ CI lần cuối của E2E 2/4) | 2026-12-23: CI PR #120 – API 4 shard và Web pass; E2E 1/3/4 pass; 6 bug (1 Cao: sheet mobile, đã sửa), 10 TC mới TC-1852..1861; đã gộp sửa theo review S1–S5, C2–C11 |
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
