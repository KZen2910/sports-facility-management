# Tiến độ: Trang tổng quan admin

- **Slug:** `admin-dashboard`
- **Branch:** `feature/admin-dashboard`
- **Cập nhật lần cuối:** 2026-11-26

PM (lệnh `/feature`) cập nhật file này sau mỗi bước. Khi chạy lại `/feature`, quy trình đọc file này để làm tiếp từ chỗ dừng.

## Các bước

| # | Bước | Trạng thái | Ghi chú |
| --- | --- | --- | --- |
| 1 | BA – yêu cầu (bản gọn) | Đã duyệt (2026-11-26) | 5 US, BR-01..13, Q1–Q14 kèm đề xuất |
| 2 | Tech Lead – thiết kế + duyệt chung yêu cầu và thiết kế | Đã duyệt (2026-11-26) | design.md: 4 API /api/admin/dashboard/*; migration admin_dashboard_indexes (created_at, cancelled_at); biểu đồ tự vẽ; TL-1..TL-10; BE-1..8, FE-1..8 |
| 3 | Figma – chỉ màn hình chính | Đã duyệt (2026-11-26, kèm 7 điểm designer tự quyết) | Section `admin-dashboard` trên Page `tasks` (phương án B): frame Component + 8 frame màn hình (4 desktop 1280, 4 mobile 375), 9/9 ĐÃ VẼ, đã chụp kiểm tra. Link trong ui-design.md |
| 4 | QA – viết test case | Xong | 98 TC, a5f4c47; Q-QA-01..08 chốt theo đề xuất 2026-11-26 (Q-QA-06 đo trên MySQL local, không Docker) |
| 5 | Backend | Xong | 2026-11-26; BE-1..BE-9, commit dea0301..3b4383c; api 3035/3035; hiệu năng trung vị ≤ 209 ms (10.002 đơn); mutation 30/30; D-1..D-10 (design 10), D-5 chờ chủ dự án chọn |
| 6 | Frontend | Xong | 2026-11-26; FE-1..FE-8, commit 14f5170..22c5b04; web 2106/2106 test; thử 375/1280 + axe (design mục 11); F-1 vị trí toast chờ chủ dự án chọn |
| 7 | QA – chạy test | Xong | 2026-11-26; 98 TC: 93 Pass, 0 Fail, 5 thủ công chờ nghiệm thu (TC-147 NVDA, TC-150..152 Figma, TC-156); api 3035, web 2106, newman 40/40; không bug |
| 8 | Review code + bảo mật | Xong | Code: Đồng ý, 3 Nên sửa + gợi ý đã sửa; bảo mật: M-1 (mật khẩu ngẫu nhiên khach3–5), L-1, L-2 đã sửa, L-3 ghi PR; api 3047, web 2116 + build; mutation 30/30 |
| 9 | Nghiệm thu | Xong | Chủ dự án nghiệm thu 2026-11-26 |
| 10 | Pull Request | Đã mở, chờ chủ dự án merge | https://github.com/KZen2910/sports-facility-management/pull/44 |

## Đồng bộ công cụ

Google Docs chỉ dùng khi chủ dự án yêu cầu; mặc định để `KHÔNG DÙNG`.

| Tài liệu | Dịch vụ | Trạng thái | Link | Ghi chú |
| --- | --- | --- | --- | --- |
| Giao diện | Figma | ĐÃ VẼ (9/9 frame, 2026-11-26) | [Section admin-dashboard](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=65-3967) | Trên Page `tasks` (phương án B, file đủ 3 Page gói Starter). Lần dừng hết lượt đã xử lý bằng đổi tài khoản Figma |
| requirements.md | Google Docs | KHÔNG DÙNG | | |
| design.md | Google Docs | KHÔNG DÙNG | | |

### Lần dừng gần nhất
- **Đã xử lý (2026-11-26):** chủ dự án đổi tài khoản Figma (đã được nhắc lưu ý điều khoản ở tool-errors.md mục 4). `whoami` xác nhận tài khoản mới (gói Starter, seat "View", vẫn sửa được file); đã đọc lại Section (chỉ có 3 node như ghi bên dưới) rồi vẽ đủ 6 frame còn lại: [3 dang-tai/desktop](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=70-4556), [4 loi-rong/desktop](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=70-4741), [5 mobile](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=71-4846), [6 dang-tai/mobile](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=71-5064), [7 rong-loi/mobile](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=71-5240), [8 chua-co-cum/mobile](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=71-5284); đã thu Section vừa nội dung (7440 × 4430).
- **Dịch vụ:** Figma (MCP, tài khoản thứ nhất `whoami`: gói Starter, seat "View", vẫn sửa được file)
- **Loại lỗi:** hết lượt
- **Thông báo lỗi:** "You've reached the Figma MCP tool call limit on the Starter plan. Upgrade your plan for more tool calls: https://www.figma.com/files/team/1426067930368353333/all-projects?upgrade=mcp_rate_limit_paywall Use the whoami tool for more plan details. Learn more: https://developers.figma.com/docs/figma-mcp-server/rate-limits-access/"
- **Thời gian:** 2026-11-26 (khi gọi `use_figma` dựng frame 3 + 4)
- **Đã xong** (trong [Section admin-dashboard](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=65-3967), Page `tasks`; không sửa frame Kanban):
  - [`Thành phần (admin-dashboard)`](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=65-4069) – RevenueCard (up / down / under-1 / no-prev), OccupancyColumn, OccupancyRow (normal / low / closed), StatTile, UpcomingRow, QuickLink, OverdueCard (has / none), RefreshButton (default / disabled), BlockError, BlockEmpty, Toast – đã chụp kiểm tra
  - Frame 1 [`tong-quan/desktop`](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=66-4295) – đã chụp kiểm tra
  - Frame 2 [`tong-quan/loc-cum-bang/desktop`](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=66-4662) – đã chụp kiểm tra
- **Còn lại lúc dừng (nay đã vẽ xong):** frame 3 `tong-quan/dang-tai/desktop` (x=2800, y=1600 trong Section), frame 4 `tong-quan/loi-rong/desktop` (x=4180), frame 5 `tong-quan/mobile`, frame 6 `tong-quan/dang-tai/mobile`, frame 7 `tong-quan/rong-loi/mobile`, frame 8 `tong-quan/chua-co-cum/mobile` (mobile dự kiến x=5560 / 6035 / 6510 / 6985, y=1600). Cuối cùng thu Section (đang 8000 × 4000) vừa nội dung. Lần gọi bị chặn vì hết lượt bị từ chối trước khi chạy nên coi như không ghi gì; lần gọi lỗi script ngay trước đó đã kiểm: Section chỉ có 3 node trên. Khi làm tiếp, nên đọc Section một lần để chắc chắn trước khi vẽ.

## Quyết định (2026-11-26)
- D-5: chủ dự án chọn (a) – giữ nguyên câu doanh thu "tất cả cụm" quét `ALL` (19 ms với 10.002 đơn), không thêm index phủ. Ghi vào mô tả PR.

## Quyết định sau review (2026-11-26)
Chủ dự án đồng ý sửa theo đề xuất của PM.

**Bảo mật**
- M-1: seed đặt mật khẩu ngẫu nhiên cho khach3–5.
- L-1: checklist deploy có thêm bước chạy seed ngay sau khi deploy.
- L-2: test chặn `Prisma.raw` chuyển sang unit test.
- L-3: ghi vào mô tả PR.

**Review code**
- Nên sửa 1: tách `OccupancyChart`.
- Nên sửa 2: gọn `getRevenue`.
- Nên sửa 3: `formatVnd` của api thêm nhánh BigInt.
- Gợi ý: hàm thời gian chung về `utils/time`, kẹp `bookedMinutes`, `formatDateRangeString`, dọn kiểu và code lặp.

**QA**
- O-1: ghi nhận, không sửa.
