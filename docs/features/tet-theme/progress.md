# Tiến độ: Giao diện Tết (Tết Đinh Mùi 2027)

- **Slug:** `tet-theme`
- **Branch:** `feature/tet-theme`
- **Cập nhật lần cuối:** 2026-12-18

PM (lệnh `/feature`) cập nhật file này sau mỗi bước. Khi chạy lại `/feature`, quy trình đọc file này để làm tiếp từ chỗ dừng.

## Các bước

| # | Bước | Trạng thái | Ghi chú |
| --- | --- | --- | --- |
| 1 | BA – yêu cầu (bản gọn) | Xong | 2026-12-18: chủ dự án chốt chia 3 PR (nền Tết; công khai + vé + dê Đinh Mùi; quét mã + hồ sơ), cách (b) bảng ngày Tết trong code |
| 2 | Tech Lead – thiết kế + duyệt chung yêu cầu và thiết kế | Đã duyệt | 2026-12-18: chủ dự án duyệt theo đề xuất Q1–Q17, TQ-1..TQ-8. design.md (PR1 BE-1..5 FE-1..9; PR2 FE-10..19; PR3 FE-20..24), ADR-0036, TQ-1..TQ-8 |
| 3 | Figma – chỉ màn hình chính | DỪNG – Figma giới hạn gói | 2026-12-18: không tạo được Page `tet-theme` (gói Starter tối đa 3 Page, file đã có `tasks`, `venue-browse`, `booking`). Chưa vẽ frame nào. Chờ chủ dự án chọn cách xử lý (xem ui-design.md) |
| 4 | QA – viết test case | | |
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
| Giao diện | Figma | CHƯA VẼ | https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP | Page `tet-theme` chưa tạo được: giới hạn 3 Page của gói Starter |
| requirements.md | Google Docs | KHÔNG DÙNG | | |
| design.md | Google Docs | KHÔNG DÙNG | | |

### Lần dừng gần nhất
- **Dịch vụ:** Figma
- **Loại lỗi:** hết lượt (giới hạn gói: số Page tối đa)
- **Thông báo lỗi:** `Error: in createPage: The Starter plan only comes with 3 pages. Upgrade to Professional for unlimited pages`
- **Thời gian:** 2026-12-18
- **Đã xong:** đọc yêu cầu, thiết kế; dò file Figma (3 Page, biến `sfc-web-theme`, font Barlow Condensed / Be Vietnam Pro / Water Brush có sẵn); bản nháp SVG của bộ Dê con và các mảnh trang trí (chưa đưa lên Figma, chưa duyệt). Không có thay đổi nào trong file Figma.
- **Còn lại:** toàn bộ: tạo Page `tet-theme`; (1) bộ Dê con 6 tư thế; (2) Hero trang chủ 375 / 1280 × Sáng / Tối; (3) ảnh bìa chi tiết + thẻ cụm sân 375 / 1280 × Sáng / Tối; (4) Rái Cá áo dài (huy hiệu + bản phẳng) Sáng / Tối; (5) hộp thoại Mã check-in + thẻ đơn 375 / 1280 × Sáng / Tối.
