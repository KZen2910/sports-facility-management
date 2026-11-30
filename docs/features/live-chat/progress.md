# Tiến độ: Chat với nhân viên

- **Slug:** `live-chat`
- **Branch:** `feature/live-chat`
- **Cập nhật lần cuối:** 2026-11-30

PM (lệnh `/feature`) cập nhật file này sau mỗi bước. Khi chạy lại `/feature`, quy trình đọc file này để làm tiếp từ chỗ dừng.

## Các bước

| # | Bước | Trạng thái | Ghi chú |
| --- | --- | --- | --- |
| 1 | BA – yêu cầu (bản gọn) | Xong | 7 story, 35 AC, 20 BR, Q1–Q12 |
| 2 | Tech Lead – thiết kế + duyệt chung yêu cầu và thiết kế | Đã duyệt | 2026-11-30 theo đề xuất; design.md + ADR-0017 (SSE cùng tên miền, hub trong tiến trình); TQ-1..5 |
| 3 | Figma – chỉ màn hình chính | BỎ QUA | TQ-2: Hộp thư không thuộc 5 màn hình chính; Figma Starter hết lượt MCP |
| 4 | QA – viết test case | Xong | 292 TC; 12 câu QA trả lời 2026-11-30 (theo QA) |
| 5 | Backend | Xong | BE-1..13; 152 test mới; api 195 file / 3348 test pass; 16 điểm diễn giải ghi trong báo cáo (DTO, resync, clientMsgId UUID v4, page clamp…) |
| 6 | Frontend | Đang làm | |
| 7 | QA – chạy test | Chưa làm | |
| 8 | Review code + bảo mật | Chưa làm | |
| 9 | Nghiệm thu | Chưa làm | |
| 10 | Pull Request | Chưa làm | |

## Đồng bộ công cụ

| Tài liệu | Dịch vụ | Trạng thái | Link | Ghi chú |
| --- | --- | --- | --- | --- |
| Giao diện | Figma | CHƯA VẼ | | |
| requirements.md | Google Docs | KHÔNG DÙNG | | |
| design.md | Google Docs | KHÔNG DÙNG | | |
