# Tiến độ: MCP server

- **Slug:** `mcp-server`
- **Branch:** `feature/mcp-server`
- **Cập nhật lần cuối:** 2026-12-11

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
| 7 | QA – chạy test | Xong (2026-12-11) | API: lint + typecheck pass; 334 file, 4998 pass, 2 skipped, 0 fail. Web: lint + typecheck + build pass; 326 file, 4442 pass, 0 fail. E2E TC-181..186 chờ CI khi mở PR; TC thủ công 187–199 chờ nghiệm thu; TC-201 không áp dụng |
| 8 | Review code + bảo mật | Xong (2026-12-11) | Review code: không có Phải sửa; đã sửa 4 Nên sửa + vài gợi ý. Bảo mật: không có Nghiêm trọng / Cao; đã sửa M1, M2, L1, L4; L2, L3 ghi vào PR. Chi tiết sửa: bảo mật: M1 chặn JSON-RPC batch (400 -32600, TC-202); M2 bộ đếm token sai bọc `mcpAuth`, token đúng không bị chặn (TC-145 sửa, TC-203); L1 `createToken` kiểm `token_version` / `is_active` (TC-204); L4 `effect` bắt buộc + bảng effect (TC-205); L2, L3 giữ nguyên, ghi ở design mục 8. Review code: #3 tách `dayRevenueTotals` + `venueTaskFilter` khỏi `dashboard.daily.ts`; #4 kiểm `MCP_ENABLED` trong service; gợi ý #1 `void touchLastUsed` (test chờ bằng `vi.waitFor`); #2 controller revoke; #10 README thống nhất `<SITE_URL>/api/mcp`. Sửa test hỏng theo ngày: `eval.mock.test.ts` cố định đồng hồ `Date` |
| 9 | Nghiệm thu | Xong (2026-12-11) | Chủ dự án xác nhận "đạt" |
| 10 | Pull Request | Mở, CI xanh, Ready (chờ merge) | [#84](https://github.com/KZen2910/sports-facility-management/pull/84) |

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
