# Tiến độ: Bảng Kanban công việc

- **Slug:** `tasks`
- **Branch:** `feature/tasks`
- **Cập nhật lần cuối:** 2026-11-24

PM (lệnh `/feature`) cập nhật file này sau mỗi bước. Khi chạy lại `/feature`, quy trình đọc file này để làm tiếp từ chỗ dừng.

## Các bước

| # | Bước | Trạng thái | Ghi chú |
| --- | --- | --- | --- |
| 1 | BA – yêu cầu (bản gọn) | Đã duyệt (2026-11-24) | 6 US, BR-01..16, Q1–Q16 kèm đề xuất |
| 2 | Tech Lead – thiết kế + duyệt chung yêu cầu và thiết kế | Đã duyệt (2026-11-24) | design.md: 9 endpoint /api/admin/tasks, /api/staff/tasks; migration tasks_kanban (version, completed_at, task_boards); ADR-0013 (đề xuất); TL-1..TL-14; BE-1..15, FE-1..9 |
| 3 | Figma – chỉ màn hình chính | DỪNG (2026-11-24) | Kanban (/admin/tasks); Figma báo gói Starter chỉ có 3 Page, không tạo được Page `tasks` – chờ chủ dự án chọn cách xử lý |
| 4 | QA – viết test case | Xong (chờ chốt Q-QA-01..13) | 153 TC, 5a5715d |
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
| Giao diện | Figma | DỪNG – hết lượt (giới hạn gói) | | Page `tasks` chưa tạo; ui-design.md ghi CHƯA VẼ cho mọi frame |
| requirements.md | Google Docs | KHÔNG DÙNG | | |
| design.md | Google Docs | KHÔNG DÙNG | | |

### Lần dừng gần nhất
- **Dịch vụ:** Figma
- **Loại lỗi:** hết lượt (giới hạn gói Starter – tối đa 3 Page)
- **Thông báo lỗi:** `Error: in createPage: The Starter plan only comes with 3 pages. Upgrade to Professional for unlimited pages: https://www.figma.com/pricing` (Figma Debug UUID: 27d8e198-5518-4aec-9335-653def1fd1c2)
- **Thời gian:** 2026-11-24
- **Đã xong:** Đọc file Figma (3 Page: `Page 1` rỗng, `venue-browse`, `booking`; biến `sfm-tokens`, 8 text style, component dùng chung). Không tạo / sửa gì trong Figma (lệnh tạo Page lỗi ngay ở thao tác đầu). Viết `ui-design.md` khung, mọi frame đánh dấu CHƯA VẼ.
- **Còn lại:** Toàn bộ frame của design.md mục 4.5: 1280 – có dữ liệu, đang kéo, sheet tạo / sửa + hộp xoá, hộp chọn người làm + hộp "về Mới", trạng thái (rỗng / lọc rỗng / lỗi / skeleton); 375 – có dữ liệu (tab + cột cuộn ngang), nhấn giữ / đang kéo, sheet toàn màn hình, menu "⋯", sheet bộ lọc, rỗng / lỗi / skeleton. Thành phần mới: `TaskCard`, `TaskLabel`, `Avatar`, `ColumnTab`.
- **Cần chủ dự án chọn:** (a) cho phép dùng `Page 1` (đang rỗng) và đổi tên thành `tasks`; (b) vẽ trong một Section `tasks` trên Page có sẵn; (c) nâng gói Figma; (d) bỏ qua Figma, frontend dựng theo design.md (đánh dấu BỎ QUA).
