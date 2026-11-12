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
| 3 | Figma – chỉ màn hình chính | Đã duyệt (2026-11-12) | 2026-11-12; [Page booking](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=24-1168): dat-san/mobile, dat-san/desktop (1280), trang-thai, loi, thanh-cong (mobile + desktop), khong-co-quyen; `ui-design.md` quyết định UI-1..3; đã vẽ biến thể `in-range` (36:786) và chụp kiểm tra đủ mọi frame |
| 4 | QA – viết test case | Xong | 2026-11-12; 108 TC (14 Unit, 68 API, 26 Thủ công), 6480057; Q-QA-01..11 chốt theo đề xuất (fd721d6, cae1d2c) |
| 5 | Backend | Xong | 2026-11-12; BE-1..BE-12 + BE-10b, commit 5f08379..029fa85; migration booking_user_start_index (CREATE trước DROP); api lint + typecheck + 1160/1160 test pass, đồng thời 0 retry deadlock |
| 6 | Frontend | Xong | 2026-11-12; FE-1..FE-8, commit dfb7d19..2f1e0dd; sửa hồi quy proxy 500 (PR #27) c2d1b9e – redirect dựng từ SITE_URL; web lint + typecheck + 985 test + build pass; thử luồng thật 375/1280px |
| 7 | QA – chạy test | Đang làm | |
| 8 | Review code + bảo mật | | |
| 9 | Nghiệm thu | | |
| 10 | Pull Request | | link PR |

## Đồng bộ công cụ

Google Docs chỉ dùng khi chủ dự án yêu cầu; mặc định để `KHÔNG DÙNG`.

| Tài liệu | Dịch vụ | Trạng thái | Link | Ghi chú |
| --- | --- | --- | --- | --- |
| Giao diện | Figma | ĐÃ VẼ, đã duyệt, đã chụp kiểm tra đủ | https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=24-1168 | Vẽ nốt bằng tài khoản Figma "KZen" ngày 2026-11-12 |
| requirements.md | Google Docs | KHÔNG DÙNG | | |
| design.md | Google Docs | KHÔNG DÙNG | | |

### Lần dừng gần nhất
- **Đã xử lý (2026-11-12).** Figma hết lượt 2 lần trong ngày 2026-11-12 (lỗi "You've reached the Figma MCP tool call limit on the Starter plan", lần 2 với tài khoản "Khair", team trong lỗi 1426067930368353333). Chủ dự án đổi sang tài khoản "KZen" rồi vẽ nốt: biến thể `StartSlot` `status=in-range` (36:786), chú giải 7 trạng thái, lưới ở dat-san/mobile 27:2 và dat-san/desktop 28:300; chụp kiểm tra 31:724 và 31:844 đạt. Không còn việc Figma nào.
