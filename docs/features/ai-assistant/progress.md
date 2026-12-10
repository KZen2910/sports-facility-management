# Tiến độ: Trợ lý AI trong widget

- **Slug:** `ai-assistant`
- **Branch:** `feature/ai-assistant`
- **Cập nhật lần cuối:** 2026-12-10

PM (lệnh `/feature`) cập nhật file này sau mỗi bước. Khi chạy lại `/feature`, quy trình đọc file này để làm tiếp từ chỗ dừng.

## Các bước

| # | Bước | Trạng thái | Ghi chú |
| --- | --- | --- | --- |
| 1 | BA – yêu cầu (bản gọn) | Xong | 7 US, 9 câu hỏi mở |
| 2 | Tech Lead – thiết kế + duyệt chung yêu cầu và thiết kế | Đã duyệt | 2026-12-10, giữ mọi đề xuất; ADR-0023 |
| 3 | Figma – chỉ màn hình chính | BỎ QUA – không có màn hình chính | |
| 4 | QA – viết test case | Xong | 147 TC; 7 câu hỏi cho BA đã chốt theo đề xuất |
| 5 | Backend | Xong | Module api/src/modules/ai, migration ai_usage_days, 4797 test pass, eval mock 0.925 / an toàn 1 |
| 6 | Frontend | Xong | Widget AI, thẻ xác nhận, fallback menu; 4400 test web pass; chunk tầng 1 16,2 KB |
| 7 | QA – chạy test | Xong | API 4800 pass, web 4400 pass; 0 TC lỗi; E2E chờ CI; sửa test Ctrl+K chập chờn |
| 8 | Review code + bảo mật | Xong | Code: 1 Phải sửa đã sửa + #2,3,5,6,7,9,10; Bảo mật: M-1 + L-2 đã sửa, L-1,3,4,5 ghi PR; API 4815 pass, web 4402 pass |
| 9 | Nghiệm thu | Đạt | 2026-12-10 |
| 10 | Pull Request | Mở, CI xanh, Ready (chờ merge) | [#82](https://github.com/KZen2910/sports-facility-management/pull/82) |

## Đồng bộ công cụ

Google Docs chỉ dùng khi chủ dự án yêu cầu; mặc định để `KHÔNG DÙNG`.

| Tài liệu | Dịch vụ | Trạng thái | Link | Ghi chú |
| --- | --- | --- | --- | --- |
| Giao diện | Figma | BỎ QUA | | Widget có sẵn |
| requirements.md | Google Docs | KHÔNG DÙNG | | |
| design.md | Google Docs | KHÔNG DÙNG | | |

### Lần dừng gần nhất
- **Dịch vụ:**
- **Loại lỗi:** hết lượt / hết phiên / chưa kết nối
- **Thông báo lỗi:**
- **Thời gian:**
- **Đã xong:**
- **Còn lại:**
