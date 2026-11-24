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
| 3 | Figma – chỉ màn hình chính | DỪNG (2026-11-24, lần 2) | Lần 1 (giới hạn 3 Page) đã xử lý bằng phương án (a): `Page 1` đổi tên `tasks`. Lần 2: hết lượt gọi MCP gói Starter sau khi vẽ 11/16 frame; còn 5 frame mobile |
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
| Giao diện | Figma | DỪNG – hết lượt (11/16 frame ĐÃ VẼ) | https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=0-1 | Page `tasks` (Page 1 đổi tên). Link từng frame trong ui-design.md; 5 frame mobile ghi CHƯA VẼ |
| requirements.md | Google Docs | KHÔNG DÙNG | | |
| design.md | Google Docs | KHÔNG DÙNG | | |

### Lần dừng gần nhất
- **Dịch vụ:** Figma
- **Loại lỗi:** hết lượt (giới hạn số lần gọi MCP của gói Starter)
- **Thông báo lỗi:** `You've reached the Figma MCP tool call limit on the Starter plan. Upgrade your plan for more tool calls: https://www.figma.com/files/team/1426067930368353333/all-projects?upgrade=mcp_rate_limit_paywall Use the whoami tool for more plan details. Learn more: https://developers.figma.com/docs/figma-mcp-server/rate-limits-access/`
- **Thời gian:** 2026-11-24
- **Tài khoản:** đã đổi tài khoản Figma theo chủ dự án; `whoami` báo gói Starter, ghế "View" nhưng đọc + sửa file đều được.
- **Đã xử lý lần dừng trước:** phương án (a) – `Page 1` (rỗng, đã kiểm tra 0 phần tử) đổi tên thành `tasks`.
- **Đã xong:** Section `Thành phần (tasks)` (icon, `TaskLabel`, `Avatar`, `ColumnTab`, `IconButton`, `TaskCard`, `TaskSheetForm`, `ConfirmDialog`, `TaskActionsMenu`); desktop 1280: `cong-viec/desktop`, `cong-viec/dang-keo/desktop`, `cong-viec/sheet-sua/desktop`, `cong-viec/xoa/desktop`, `cong-viec/chon-nguoi-lam/desktop`, `cong-viec/ve-moi/desktop`, `cong-viec/trang-thai/desktop`; mobile 375: `cong-viec/mobile`, `cong-viec/dang-keo/mobile`, `cong-viec/menu/mobile`, `cong-viec/menu-xong/mobile` (4 frame mobile đã tạo nhưng chưa chụp màn hình kiểm tra vì lệnh chụp bị chặn do hết lượt).
- **Còn lại:** `cong-viec/sheet-sua/mobile` (sheet toàn màn hình), `cong-viec/bo-loc/mobile` (sheet bộ lọc), `cong-viec/rong/mobile`, `cong-viec/loi/mobile`, `cong-viec/tai/mobile`; chụp kiểm tra 4 frame mobile đã vẽ và `cong-viec/dang-keo/desktop`, `cong-viec/ve-moi/desktop`. Vị trí đặt frame còn lại: hàng mobile y = 1700, x = 1500 + i × 475 (i = 4..8).
- **Cần chủ dự án chọn:** (1) chờ hồi lượt rồi làm tiếp 5 frame; (2) bỏ qua 5 frame còn lại – frontend dựng theo mô tả trong ui-design.md (đã ghi cách dựng từng frame); (3) nâng gói Figma.

### Lần dừng trước (đã xử lý)
- **Dịch vụ:** Figma
- **Loại lỗi:** hết lượt (giới hạn gói Starter – tối đa 3 Page) – đã xử lý bằng phương án (a)
- **Thông báo lỗi:** `Error: in createPage: The Starter plan only comes with 3 pages. Upgrade to Professional for unlimited pages: https://www.figma.com/pricing` (Figma Debug UUID: 27d8e198-5518-4aec-9335-653def1fd1c2)
- **Thời gian:** 2026-11-24
- **Đã xong:** Đọc file Figma (3 Page: `Page 1` rỗng, `venue-browse`, `booking`; biến `sfm-tokens`, 8 text style, component dùng chung). Không tạo / sửa gì trong Figma (lệnh tạo Page lỗi ngay ở thao tác đầu). Viết `ui-design.md` khung, mọi frame đánh dấu CHƯA VẼ.
- **Chủ dự án đã chọn:** (a) dùng `Page 1` đổi tên thành `tasks` (thực hiện 2026-11-24).
