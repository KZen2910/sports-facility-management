# Tiến độ: MCP server

- **Slug:** `mcp-server`
- **Branch:** `feature/mcp-server`
- **Cập nhật lần cuối:** 2026-12-10

PM (lệnh `/feature`) cập nhật file này sau mỗi bước. Khi chạy lại `/feature`, quy trình đọc file này để làm tiếp từ chỗ dừng.

## Các bước

| # | Bước | Trạng thái | Ghi chú |
| --- | --- | --- | --- |
| 1 | BA – yêu cầu (bản gọn) | Xong | 6 US, 10 câu hỏi mở |
| 2 | Tech Lead – thiết kế + duyệt chung yêu cầu và thiết kế | Đã duyệt | 2026-12-10, giữ mọi đề xuất; ADR-0024 |
| 3 | Figma – chỉ màn hình chính | BỎ QUA – không có màn hình chính | |
| 4 | QA – viết test case | Xong | 201 TC; 7 câu hỏi cho BA đã chốt (câu 3 đổi: Bearer không phân biệt hoa thường) |
| 5 | Backend | Xong | Module api/src/modules/mcp, 13 tool MCP, migration mcp_tokens, SDK 1.32.2; 4993/4996 pass (1 test cũ đã sửa, suite liên quan 718 pass) |
| 6 | Frontend | Xong (2026-12-11) | FE-1..FE-5: mục "Kết nối ứng dụng AI (MCP)" trong /account, cảnh báo đổi mật khẩu, mục chính sách bảo mật; web 4434 test pass, lint/typecheck/build pass; E2E `mcp-token.spec.ts` chạy ở CI. Sửa fixture `resetAt` cố định ngày trong chat-panel.ai.test (hỏng khi qua 11/12) |
| 7 | QA – chạy test | | |
| 8 | Review code + bảo mật | | |
| 9 | Nghiệm thu | | |
| 10 | Pull Request | | link PR |

## Đồng bộ công cụ

Google Docs chỉ dùng khi chủ dự án yêu cầu; mặc định để `KHÔNG DÙNG`.

| Tài liệu | Dịch vụ | Trạng thái | Link | Ghi chú |
| --- | --- | --- | --- | --- |
| Giao diện | Figma | BỎ QUA | | Mục trong /account |
| requirements.md | Google Docs | KHÔNG DÙNG | | |
| design.md | Google Docs | KHÔNG DÙNG | | |

### Lần dừng gần nhất
- **Dịch vụ:**
- **Loại lỗi:** hết lượt / hết phiên / chưa kết nối
- **Thông báo lỗi:**
- **Thời gian:**
- **Đã xong:**
- **Còn lại:**
