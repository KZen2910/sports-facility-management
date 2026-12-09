# Tiến độ: Nhập dữ liệu từ Excel

- **Slug:** `excel-import`
- **Branch:** `feature/excel-import`
- **Cập nhật lần cuối:** 2026-12-08

PM (lệnh `/feature`) cập nhật file này sau mỗi bước. Khi chạy lại `/feature`, quy trình đọc file này để làm tiếp từ chỗ dừng.

## Các bước

| # | Bước | Trạng thái | Ghi chú |
| --- | --- | --- | --- |
| 1 | BA – yêu cầu (bản gọn) | Xong | 5 story, BR-01..11, Q1–Q11 |
| 2 | Tech Lead – thiết kế + duyệt chung yêu cầu và thiết kế | Đã duyệt | 2026-12-06 theo đề xuất (Q1–Q11, TL-1..12); design.md + ADR-0020 nháp (fflate + saxes đọc trong bộ nhớ); TL-1..12 |
| 3 | Figma – chỉ màn hình chính | Đã duyệt | 2026-12-08 chủ dự án chọn (3) bỏ qua phần chụp kiểm tra còn lại, duyệt theo đề xuất: giữ Section trên Page `tasks`, giữ câu phụ hộp thoại và các chữ designer viết thêm, màu badge / cảnh báo dùng màu Tailwind (FE thêm vào token), Trước/Sau 2 cột. | Section `excel-import` trên Page `tasks` (gói Starter 3 Page, làm như admin-dashboard): frame Thành phần + 8 trạng thái × (375, 1280). Còn: chụp kiểm tra frame 5–8, nới Section, quyết câu phụ hộp thoại. Link trong ui-design.md |
| 4 | QA – viết test case | Xong | 254 TC; 14 câu hỏi đã trả lời 2026-12-08 (theo QA), requirements cập nhật |
| 5 | Backend | Xong | BE-1..11; api 4062 test pass / 2 skip; xem trước F-MAX ≈ 60 ms, xác nhận ≈ 100 ms; fflate + saxes không thêm lỗ hổng; audit có 2 high MỚI của exceljs/unzipper (GHSA-2756-j7rr-9464, có sẵn trên main) chờ chủ dự án quyết |
| 6 | Frontend | Xong | web 3790 test, lint, typecheck, build pass; 20 E2E (×2 project) chưa chạy – chạy ở CI; thêm `readOnly` ở response preview (thiếu trong design, BE 638c6af); Figma chưa đối chiếu bằng mắt (hết lượt) |
| 7 | QA – chạy test | Xong | 256 TC: 222 Pass, 0 Fail, 21 E2E chờ CI, 13 thủ công; api 4072 pass / 2 skip, web 3790 pass; bug B1 (Thấp, có sẵn từ bước 20): exports.filters.int.test để lại khách canary trong DB test |
| 8 | Review code + bảo mật | Xong | Review code: 2 phải sửa (E2E L03 treo, L17 không huỷ đơn) + nên sửa; bảo mật: C-1 High ReDoS ô số, TB-1, TB-2, T-1..T-4 – đã sửa hết (api 7 commit, web 3 commit). Hết hạn chờ body trả 422 IMPORT_UNREADABLE (design không có 408). api 4094 pass / 2 skip, 1 lần TC-J11 vượt 202 ms khi chạy cả bộ (chạy riêng 3/3 pass); web 3792 pass; B1 đã sửa |
| 9 | Nghiệm thu | Đạt | 2026-12-08 chủ dự án nghiệm thu |
| 10 | Pull Request | Mở (CI xanh, chờ merge) | [#76](https://github.com/KZen2910/sports-facility-management/pull/76) |

## Đồng bộ công cụ

Google Docs chỉ dùng khi chủ dự án yêu cầu; mặc định để `KHÔNG DÙNG`.

| Tài liệu | Dịch vụ | Trạng thái | Link | Ghi chú |
| --- | --- | --- | --- | --- |
| Giao diện | Figma | ĐÃ VẼ 16/16 frame – DỪNG hết lượt trước khi chụp kiểm tra xong | [Section excel-import](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=99-4933) | Page `tasks` (không tạo được Page mới – gói Starter) |
| requirements.md | Google Docs | KHÔNG DÙNG | | |
| design.md | Google Docs | KHÔNG DÙNG | | |

### Lần dừng gần nhất
- **Dịch vụ:** Figma (MCP)
- **Loại lỗi:** hết lượt
- **Thông báo lỗi:** `You've reached the Figma MCP tool call limit on the Starter plan. Upgrade your plan for more tool calls: https://www.figma.com/files/team/.../all-projects?upgrade=mcp_rate_limit_paywall`
- **Thời gian:** 2026-12-08
- **Đã xong:** Section `excel-import` (node 99:4933) trên Page `tasks`; frame Thành phần (99:4934): 9 icon, ImportBadge, UploadZone, FilterGroup, RowErrorItem, WarningLine, DayRow, RuleRow, ConfirmBar; 16 frame `nhap-excel/<trạng thái>/<mobile|desktop>`: chua-chon-file, dang-doc, loi-file, loi-dong, san-sang, hop-thoai-xac-nhan, thanh-cong, demo (link trong ui-design.md). Đã chụp kiểm tra Thành phần, loi-dong mobile + desktop
- **Xử lý:** 2026-12-08 chủ dự án chọn bỏ qua (tool-errors mục 3, phương án 3); frontend đối chiếu frame bằng mắt khi có lượt.
- **Còn lại (đã bỏ qua):** (1) chụp kiểm tra frame 5–8 (san-sang, hop-thoai-xac-nhan, thanh-cong, demo) và sửa nếu lệch; (2) nới khung Section 99:4933 vừa nội dung (~12 100 × 4 700); (3) chủ dự án quyết câu phụ trong hộp thoại (ui-design.md "Việc còn lại" mục 3). Không vẽ lại frame đã có

### Giới hạn đã biết
- Cột "Trước" của thẻ sân là dữ liệu lúc mở thẻ (tải khi bấm), không phải lúc xem trước; nếu người khác sửa giữa chừng, bước xác nhận vẫn bắt bằng 409 IMPORT_STALE.
- Ô chọn cụm ở `/admin/import` (khi chưa có `venueId`) chỉ liệt kê 50 cụm đầu; cụm khác vào qua nút "Nhập từ Excel" ở Bảng giá hoặc trang cụm sân.
