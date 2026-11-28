# Tiến độ: Widget chat và linh vật Rái Cá

- **Slug:** `chat-widget`
- **Branch:** `feature/chat-widget`
- **Cập nhật lần cuối:** 2026-11-29

PM (lệnh `/feature`) cập nhật file này sau mỗi bước. Khi chạy lại `/feature`, quy trình đọc file này để làm tiếp từ chỗ dừng.

## Các bước

| # | Bước | Trạng thái | Ghi chú |
| --- | --- | --- | --- |
| 1 | BA – yêu cầu (bản gọn) | Xong | 7 user story, 33 tiêu chí, BR-01..15, câu hỏi Q1–Q5 |
| 2 | Tech Lead – thiết kế + duyệt chung yêu cầu và thiết kế | Đã duyệt | 2026-11-29, theo đề xuất; design.md + ADR-0016; không API / DB mới; 14 task FE; câu hỏi QT-1..3 |
| 3 | Figma – chỉ màn hình chính | DỪNG | 2026-11-29: gói Starter chỉ cho 3 Page, không tạo được Page `chat-widget`; chờ chủ dự án chọn cách xử lý |
| 4 | QA – viết test case | Chưa làm | |
| 5 | Backend | Chưa làm | |
| 6 | Frontend | Chưa làm | |
| 7 | QA – chạy test | Chưa làm | |
| 8 | Review code + bảo mật | Chưa làm | |
| 9 | Nghiệm thu | Chưa làm | |
| 10 | Pull Request | Chưa làm | |

## Đồng bộ công cụ

| Tài liệu | Dịch vụ | Trạng thái | Link | Ghi chú |
| --- | --- | --- | --- | --- |
| Giao diện | Figma | DỪNG – bị giới hạn gói | https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP | Chưa vẽ frame nào; xem mục Lần dừng gần nhất |
| requirements.md | Google Docs | KHÔNG DÙNG | | |
| design.md | Google Docs | KHÔNG DÙNG | | |

## Lần dừng gần nhất

- **Thời gian:** 2026-11-29
- **Dịch vụ:** Figma
- **Loại lỗi:** Hết lượt / bị giới hạn (giới hạn của gói Starter)
- **Thông báo lỗi nguyên văn:** `Error: in createPage: The Starter plan only comes with 3 pages. Upgrade to Professional for unlimited pages: https://www.figma.com/pricing`
- **Đã xong:** mở phiên Figma, đọc cấu trúc file (3 Page `tasks`, `venue-browse`, `booking`; collection `sfm-tokens` 15 biến 1 mode; 8 text style Be Vietnam Pro). Không có thay đổi nào trong file Figma (lệnh lỗi ở bước tạo Page, trước khi tạo biến hay node). Đã viết `ui-design.md` đánh dấu CHƯA VẼ.
- **Còn lại (toàn bộ):** Page `chat-widget`; 3 concept Rái Cá + bảng màu sáng / tối; bảng 7 biểu cảm 2.5D; nút nổi (desktop, 375 có BottomNav, 375 trên thanh xác nhận `/booking/new`); khung mở desktop 380×600 sáng + tối; điện thoại 375 toàn màn hình (thường + bàn phím); trạng thái trong khung (đang tải, lỗi tải, đang nghĩ, đang trả lời, chưa hiểu, có nút liên kết, tối đa 200 ký tự).
- **Chủ dự án cần chọn:** (a) nâng gói Figma Professional; (b) cho phép vẽ trong một Page đã có (ví dụ thêm Section `chat-widget` trong Page `booking`, hoặc gộp Page cũ); (c) tạo file Figma mới riêng cho bước 15 và dán link vào `docs/links.md`; (d) bỏ qua Figma, frontend dựng theo `design.md`.
