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
| 3 | Figma – chỉ màn hình chính | Đã duyệt (2026-11-24) | 16/16 frame ĐÃ VẼ trên Page `tasks`, đã chụp kiểm tra. Lần dừng 1 (giới hạn 3 Page) xử lý bằng phương án (a); lần dừng 2 (hết lượt MCP) xử lý bằng đổi tài khoản Figma |
| 4 | QA – viết test case | Xong (chờ chốt Q-QA-01..13) | 153 TC, 5a5715d |
| 5 | Backend | Xong | 2026-11-25; BE-1..BE-15, commit 3bf79ff..cb52f71; migration tasks_kanban; api 2523/2523 pass; mutation 20/20; chỗ khác design D-1..D-16 (design 10.1); newman chưa chạy (để QA) |
| 6 | Frontend | Xong | 2026-11-25; FE-1..FE-9, commit 67c54ad..d73c853; web 1904 test + build pass; thử thật 375/1280 (chuột, bàn phím, cảm ứng), axe 0 lỗi critical/serious; F-1..F-15 (design 4.6) |
| 7 | QA – chạy test | Xong (vòng 1) | 2026-11-25; 145/153 Pass, BUG-01 (TB, toast + request lặp khi việc đã xoá), BUG-02..04 (Thấp) (31952e1); api 2523, web 1912 + build; newman 88/88 |
| 8 | Review code + bảo mật | Xong | Code: Đồng ý, Nên sửa 1–5 + gợi ý 1,2,3,5 đã sửa; bảo mật: M-1..M-3, L-3, L-5 đã sửa, L-1/L-2/L-4 ghi PR; BUG-01..04 đã sửa; api 2536, web 1925 test + build pass; mutation 27/27 |
| 9 | Nghiệm thu | Xong | Chủ dự án nghiệm thu 2026-11-25 |
| 10 | Pull Request | Đã mở, chờ chủ dự án merge | https://github.com/KZen2910/sports-facility-management/pull/42 |

## Đồng bộ công cụ

Google Docs chỉ dùng khi chủ dự án yêu cầu; mặc định để `KHÔNG DÙNG`.

| Tài liệu | Dịch vụ | Trạng thái | Link | Ghi chú |
| --- | --- | --- | --- | --- |
| Giao diện | Figma | ĐÃ VẼ (16/16 frame, 2026-11-24) | https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=0-1 | Page `tasks` (Page 1 đổi tên). Link từng frame trong ui-design.md |
| requirements.md | Google Docs | KHÔNG DÙNG | | |
| design.md | Google Docs | KHÔNG DÙNG | | |

### Lần dừng gần nhất (lần 2 – đã xử lý)
- **Cách xử lý:** chủ dự án đổi tài khoản Figma (tài khoản thứ ba, gói Starter, ghế "View", sửa file được). Đã vẽ 5 frame còn lại (`sheet-sua/mobile`, `bo-loc/mobile`, `rong/mobile`, `loi/mobile`, `tai/mobile`), chụp kiểm tra toàn bộ frame chưa chụp và sửa: thanh tab cột bị chồng chữ (ColumnTab chuyển sang co theo nội dung, padding 8), ô ngày bị xuống dòng trên 375 (nút "Bỏ hạn" chuyển lên hàng nhãn "Hạn"), menu "⋯" mobile tràn đáy (đặt phía trên nút), lớp nền mờ thứ hai ở `xoa/desktop` (đưa lên trên sheet).
- **Dịch vụ:** Figma
- **Loại lỗi:** hết lượt (giới hạn số lần gọi MCP của gói Starter)
- **Thông báo lỗi:** `You've reached the Figma MCP tool call limit on the Starter plan. Upgrade your plan for more tool calls: https://www.figma.com/files/team/1426067930368353333/all-projects?upgrade=mcp_rate_limit_paywall Use the whoami tool for more plan details. Learn more: https://developers.figma.com/docs/figma-mcp-server/rate-limits-access/`
- **Thời gian:** 2026-11-24
- **Tài khoản:** đã đổi tài khoản Figma theo chủ dự án; `whoami` báo gói Starter, ghế "View" nhưng đọc + sửa file đều được.
- **Đã xử lý lần dừng trước:** phương án (a) – `Page 1` (rỗng, đã kiểm tra 0 phần tử) đổi tên thành `tasks`.
- **Đã xong:** Section `Thành phần (tasks)` (icon, `TaskLabel`, `Avatar`, `ColumnTab`, `IconButton`, `TaskCard`, `TaskSheetForm`, `ConfirmDialog`, `TaskActionsMenu`); desktop 1280: `cong-viec/desktop`, `cong-viec/dang-keo/desktop`, `cong-viec/sheet-sua/desktop`, `cong-viec/xoa/desktop`, `cong-viec/chon-nguoi-lam/desktop`, `cong-viec/ve-moi/desktop`, `cong-viec/trang-thai/desktop`; mobile 375: `cong-viec/mobile`, `cong-viec/dang-keo/mobile`, `cong-viec/menu/mobile`, `cong-viec/menu-xong/mobile` (4 frame mobile đã tạo nhưng chưa chụp màn hình kiểm tra vì lệnh chụp bị chặn do hết lượt).
- **Còn lại lúc dừng (nay đã xong):** 5 frame mobile và chụp kiểm tra – xem "Cách xử lý" ở trên.

### Lần dừng trước (đã xử lý)
- **Dịch vụ:** Figma
- **Loại lỗi:** hết lượt (giới hạn gói Starter – tối đa 3 Page) – đã xử lý bằng phương án (a)
- **Thông báo lỗi:** `Error: in createPage: The Starter plan only comes with 3 pages. Upgrade to Professional for unlimited pages: https://www.figma.com/pricing` (Figma Debug UUID: 27d8e198-5518-4aec-9335-653def1fd1c2)
- **Thời gian:** 2026-11-24
- **Đã xong:** Đọc file Figma (3 Page: `Page 1` rỗng, `venue-browse`, `booking`; biến `sfm-tokens`, 8 text style, component dùng chung). Không tạo / sửa gì trong Figma (lệnh tạo Page lỗi ngay ở thao tác đầu). Viết `ui-design.md` khung, mọi frame đánh dấu CHƯA VẼ.
- **Chủ dự án đã chọn:** (a) dùng `Page 1` đổi tên thành `tasks` (thực hiện 2026-11-24).

## Quyết định sau review (2026-11-25)
- Chủ dự án đồng ý sửa theo đề xuất của PM:
  - **QA:**
    - BUG-01: việc đã xoá chỉ báo 404 một lần, không refetch lặp.
    - BUG-02: thư mục Postman "Nhân viên – Công việc" tự lấy id.
    - BUG-03: ghim đúng phiên bản dnd-kit.
    - BUG-04: xoá cờ dirty trước khi đóng sheet.
  - **Bảo mật:**
    - M-1: cột Xong của nhân viên tối đa 50 việc.
    - M-2: khi bật demo, việc do tài khoản seed tạo tối đa 50 việc chưa Xong.
    - M-3: người xem demo không thấy mô tả của việc không do tài khoản seed tạo.
    - L-3: route không khớp trả 404 ngay.
    - L-5: API bảng không trả mô tả.
    - L-1, L-2, L-4 ghi vào mô tả PR.
  - **Review code:**
    - Nên sửa 1–5.
    - Gợi ý 1: thả ra ngoài = huỷ.
    - Gợi ý 2: bỏ gắn kèm không kiểm người làm.
    - Gợi ý 3: PATCH không có thay đổi thật thì không tăng version.
    - Gợi ý 5: sửa script mutation.
