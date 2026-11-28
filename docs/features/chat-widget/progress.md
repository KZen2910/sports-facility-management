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
| 3 | Figma – chỉ màn hình chính | DỪNG | 2026-11-29 lần 2: đã chọn (b) vẽ trong Section `chat-widget` ở Page `booking`; dừng tiếp vì gói Starter chỉ cho 1 mode / bộ biến (không tạo được bộ biến Sáng/Tối). Chờ chủ dự án chọn cách xử lý |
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
| Giao diện | Figma | DỪNG – bị giới hạn gói (lần 2) | https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP | Chưa vẽ frame nào; file Figma không thay đổi; xem mục Lần dừng gần nhất |
| requirements.md | Google Docs | KHÔNG DÙNG | | |
| design.md | Google Docs | KHÔNG DÙNG | | |

## Lần dừng gần nhất

- **Thời gian:** 2026-11-29 (lần 2)
- **Dịch vụ:** Figma
- **Loại lỗi:** Hết lượt / bị giới hạn (giới hạn của gói Starter)
- **Bối cảnh:** chủ dự án đã chọn phương án (b) cho lần dừng 1: không tạo Page mới, vẽ trong Section `chat-widget` đặt trong Page `booking` (vùng trống phía dưới, từ y ≈ 4600, không đụng frame cũ). Đã mở phiên Figma, đọc Page `booking` (8 node cũ, chiếm vùng x 0–4275, y 0–3913).
- **Thông báo lỗi nguyên văn:** `Error: in addMode: Limited to 1 modes only`
- **Bước bị lỗi:** tạo bộ biến màu mới `sfc-theme (web globals.css)` với 2 mode Sáng / Tối (việc đầu tiên, trước khi vẽ). Đã kiểm lại: bộ biến lỗi không được tạo, file Figma **không có thay đổi nào** (chỉ còn `sfm-tokens` cũ, 15 biến, 1 mode). Chưa tạo Section, chưa vẽ frame, chưa dùng công cụ tạo ảnh (chưa tốn credit AI).
- **Không làm (theo docs/tool-errors.md, không lách giới hạn):** không tách thành 2 bộ biến riêng cho sáng / tối, không vẽ tiếp bằng màu cứng.
- **Còn lại (toàn bộ):** bộ biến Sáng / Tối; Section `chat-widget` trong Page `booking`; 2–3 concept Rái Cá + chọn đề xuất; bảng 7 biểu cảm 2.5D; nút nổi (desktop, 375 có BottomNav, 375 trên thanh xác nhận `/booking/new`); khung 380×600 sáng + tối; 375 toàn màn hình (thường + bàn phím); trạng thái trong khung (đang tải, lỗi tải, đang nghĩ, đang trả lời, chưa hiểu, có nút liên kết, tối đa 200 ký tự).
- **Chủ dự án cần chọn:** (a) nâng gói Figma Professional (mở cả Page và mode); (b2) bỏ yêu cầu bộ biến 2 mode: vẽ khung tối bằng bộ biến 1 mode chứa cả token sáng và tối (vd `light/primary`, `dark/primary`) – cách này là thay đổi phạm vi nên cần chủ dự án đồng ý rõ, không tự làm; (c) file Figma mới riêng cho chức năng này; (d) bỏ qua Figma, frontend dựng theo `design.md` mục 4.5–4.7 và `globals.css`.

## Lịch sử lần dừng

### Lần 1 – 2026-11-29

- **Loại lỗi:** Hết lượt / bị giới hạn (gói Starter)
- **Thông báo lỗi nguyên văn:** `Error: in createPage: The Starter plan only comes with 3 pages. Upgrade to Professional for unlimited pages: https://www.figma.com/pricing`
- **Đã xong lúc đó:** mở phiên Figma, đọc cấu trúc file (3 Page `tasks`, `venue-browse`, `booking`; collection `sfm-tokens` 15 biến 1 mode; 8 text style Be Vietnam Pro). Không thay đổi file Figma. Viết `ui-design.md` đánh dấu CHƯA VẼ.
- **Cách xử lý:** chủ dự án chọn (b) ngày 2026-11-29: vẽ trong Section `chat-widget` ở Page `booking`.
