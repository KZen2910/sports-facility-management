# Tiến độ: Đặt sân một lần

- **Slug:** `booking`
- **Branch:** `feature/booking`
- **Cập nhật lần cuối:** 2026-11-12

PM (lệnh `/feature`) cập nhật file này sau mỗi bước. Khi chạy lại `/feature`, quy trình đọc file này để làm tiếp từ chỗ dừng.

## Các bước

| # | Bước | Trạng thái | Ghi chú |
| --- | --- | --- | --- |
| 1 | BA – yêu cầu (bản gọn) | Đã duyệt (2026-11-12) | 2026-11-12; `requirements.md`: 5 user story, BR-01..BR-14, bảng thông báo theo mã lỗi, câu hỏi mở Q1–Q15 (đều có đề xuất mặc định) |
| 2 | Tech Lead – thiết kế + duyệt chung yêu cầu và thiết kế | Đã duyệt (2026-11-12) | 2026-11-12; `design.md`: POST hoàn thiện (11 bước kiểm tra, khoá sân → khoá khách), quote + booking-context công khai, migration index `bookings(user_id, start_at)`, seed cụm mở 24:00, BE-1..12 / FE-1..8, câu hỏi TL-1..TL-13; ADR-0007 (Đề xuất) |
| 3 | Figma – chỉ màn hình chính | Đã duyệt (2026-11-12) | 2026-11-12; [Page booking](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=24-1168): dat-san/mobile, dat-san/desktop (1280), trang-thai, loi, thanh-cong (mobile + desktop), khong-co-quyen; `ui-design.md` quyết định UI-1..3. Còn trên Figma: trạng thái ô `in-range` (UI-1) chưa vẽ, 2 frame chưa chụp kiểm tra – Figma hết lượt |
| 4 | QA – viết test case | Xong | 2026-11-12; 108 TC (14 Unit, 68 API, 26 Thủ công), 6480057; Q-QA-01..11 chốt theo đề xuất (fd721d6, cae1d2c) |
| 5 | Backend | Đang làm | |
| 6 | Frontend | | |
| 7 | QA – chạy test | | |
| 8 | Review code + bảo mật | | |
| 9 | Nghiệm thu | | |
| 10 | Pull Request | | link PR |

## Đồng bộ công cụ

Google Docs chỉ dùng khi chủ dự án yêu cầu; mặc định để `KHÔNG DÙNG`.

| Tài liệu | Dịch vụ | Trạng thái | Link | Ghi chú |
| --- | --- | --- | --- | --- |
| Giao diện | Figma | ĐÃ VẼ, đã duyệt; thiếu ô `in-range` (UI-1), chưa chụp kiểm tra 2 frame | https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=24-1168 | Hết lượt gói Starter lần 2 ngày 2026-11-12 (sau khi đổi tài khoản) |
| requirements.md | Google Docs | KHÔNG DÙNG | | |
| design.md | Google Docs | KHÔNG DÙNG | | |

### Lần dừng gần nhất
- **Dịch vụ:** Figma
- **Loại lỗi:** hết lượt
- **Thông báo lỗi:** "You've reached the Figma MCP tool call limit on the Starter plan. Upgrade your plan for more tool calls: https://www.figma.com/files/team/1426067930368353333/all-projects?upgrade=mcp_rate_limit_paywall" (use_figma, lần gọi đầu tiên sau khi đổi tài khoản)
- **Thời gian:** 2026-11-12 (lần 2; lần 1 cũng ngày 2026-11-12 ở get_screenshot, tài khoản cũ)
- **Tài khoản Figma mới:** handle "Khair", 2 team gói Starter (`team::1415966763348039119`, `team::1427697859280540686`). Team trong thông báo lỗi (1426067930368353333) **không** thuộc tài khoản mới, nên nhiều khả năng giới hạn tính theo team sở hữu file `ekUs10jlUfl94bco1ktTFP` (team cũ). Đổi tài khoản không giúp; cần chờ hạn mức team cũ được đặt lại, nâng gói, hoặc chuyển file sang team của tài khoản mới
- **Đã xong:** Page `booking` (24:1168): section Thành phần (booking) 26:2; dat-san/mobile 27:2; dat-san/desktop 28:300; dat-san/trang-thai/mobile 29:598; dat-san/loi/mobile 30:602; dat-san/thanh-cong/mobile 31:724; dat-san/thanh-cong/desktop 31:784; dat-san/khong-co-quyen/mobile 31:844. Đã chụp kiểm tra đạt mọi frame trừ 31:724 và 31:844. Giao diện đã duyệt (UI-1..3 ghi trong ui-design.md)
- **Còn lại:** (1) UI-1: thêm biến thể `in-range` vào component `StartSlot` (section 26:2), thêm vào chú giải, đổi ô 18:30 ở dat-san/mobile 27:2 sang `in-range`; ở dat-san/desktop 28:300 (16:00, 2 giờ) đổi các ô 16:30, 17:00, 17:30 sang `in-range`; (2) chụp kiểm tra 31:724 và 31:844
