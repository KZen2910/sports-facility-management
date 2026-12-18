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
| 3 | Figma – chỉ màn hình chính | Chờ duyệt | 2026-12-18: file riêng SFC – Tết Đinh Mùi, Page `tet-theme`: 6 section (bộ Dê, mảnh trang trí, Hero, ảnh bìa, Rái Cá áo dài, thẻ đơn + hộp thoại mã), 24 frame 375/1280 × Sáng/Tối. Link trong ui-design.md. SVG nguồn trong `assets/`. Lần sửa cuối chưa chụp kiểm tra (hết lượt MCP) |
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
| Giao diện | Figma | ĐÃ VẼ | https://www.figma.com/design/MBvrb2ntuzVTeMk8jf8PB7?node-id=0-1 | File riêng (file chính đủ 3 Page). Hết lượt MCP trước bước chụp kiểm tra cuối |
| requirements.md | Google Docs | KHÔNG DÙNG | | |
| design.md | Google Docs | KHÔNG DÙNG | | |

### Lần dừng gần nhất
- **Dịch vụ:** Figma
- **Loại lỗi:** hết lượt (giới hạn số lần gọi MCP của gói Starter)
- **Thông báo lỗi:** `You've reached the Figma MCP tool call limit on the Starter plan. Upgrade your plan for more tool calls`
- **Thời gian:** 2026-12-18
- **Đã xong:** toàn bộ frame PR2 (24 frame + 2 bảng component), link trong ui-design.md; lần sửa cuối (thẻ đơn 375px, vị trí triện hộp thoại) đã ghi vào file nhưng chưa chụp kiểm tra.
- **Còn lại:** chỉ chụp kiểm tra 2 frame `the-don/mobile/*` và `hop-thoai-ma-checkin/*` (chủ dự án mở xem trực tiếp cũng được).
