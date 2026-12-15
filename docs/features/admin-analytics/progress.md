# Tiến độ: Trang thống kê admin

- **Slug:** `admin-analytics`
- **Branch:** `feature/admin-analytics`
- **Cập nhật lần cuối:** 2026-12-14

PM (lệnh `/feature`) cập nhật file này sau mỗi bước. Khi chạy lại `/feature`, quy trình đọc file này để làm tiếp từ chỗ dừng.

## Các bước

| # | Bước | Trạng thái | Ghi chú |
| --- | --- | --- | --- |
| 1 | BA – yêu cầu (bản gọn) | Xong | requirements.md: 6 US, BR-01..18, Q1–Q14 kèm đề xuất |
| 2 | Tech Lead – thiết kế + duyệt chung yêu cầu và thiết kế | Đã duyệt | 2026-12-14: Q1–Q14, TQ-1..10 theo đề xuất; design.md: 12 endpoint, 2 bảng mới, 14 BE / 10 FE task, TQ-1..10; ADR-0032, ADR-0033 |
| 3 | Figma – chỉ màn hình chính | BỎ QUA | Chủ dự án: không cần Figma cho lộ trình nâng cấp |
| 4 | QA – viết test case | Xong | test-cases.md: 161 TC (TC-1108..TC-1268): A 110 · V 39 · E 7 · T 5; QB-1..7 theo đề xuất (2026-12-14) |
| 5 | Backend | Xong | 2026-12-14: BE-1..BE-14 xong; 12 route (A1–A6, E1–E6), migration `admin_analytics_expenses`; lint, typecheck, test (406 file, 5855 pass, 4 skip) đều xanh; hiệu năng BR-18 đạt (ghi chú hiện thực trong design.md) |
| 6 | Frontend | Xong | FE-1..FE-10 (worktree riêng, đã merge vào branch): `/admin/analytics`, `/admin/analytics/expenses`, `components/charts/`; E2E TC-1256..1262 chỉ chạy trên CI |
| 7 | QA – chạy test | Xong, còn 3 E2E đỏ trên CI | 2026-12-15, commit f752538a: api 5.881 pass (1 flaky ngoài phạm vi), web 5.440 pass, 0 skip; 176 TC: 168 Pass, 3 Fail (E2E TC-1257, 1260, 1283: nghi lỗi kịch bản, B-1..B-3), 5 thủ công; 0 bug code chức năng; thêm test hợp đồng API-web, khoá đồng thời, seed |
| 8 | Review code + bảo mật | Xong | Code review: Chưa đạt (3 Phải sửa P1–P3) → đã sửa cùng N1–N12, G1–G6, G8 (749fcf2c..5079390c, 7429eb96); bảo mật: 0 Nghiêm trọng/Cao, TB-1 (trần đồng thời A1–A5) + T-1..T-5 đã sửa (aacf0d83..b3780855); T-1 theo quyết định chủ dự án 2026-12-15; CodeQL #119–#121 đóng (used in tests, chủ dự án đồng ý) |
| 9 | Nghiệm thu | Đạt | 2026-12-15: chủ dự án nghiệm thu đạt; TC-1263, 1264 Pass; TC-1265..1267 (thiết bị thật, trình đọc màn hình, Postman) để sau; `/admin` giữ nguyên (TQ-7) |
| 10 | Pull Request | Mở (chờ merge) | [#101](https://github.com/KZen2910/sports-facility-management/pull/101); deploy: migration `20261214100000_admin_analytics_expenses` |

## Đồng bộ công cụ

Google Docs chỉ dùng khi chủ dự án yêu cầu; mặc định để `KHÔNG DÙNG`.

| Tài liệu | Dịch vụ | Trạng thái | Link | Ghi chú |
| --- | --- | --- | --- | --- |
| Giao diện | Figma | BỎ QUA | | |
| requirements.md | Google Docs | KHÔNG DÙNG | | |
| design.md | Google Docs | KHÔNG DÙNG | | |

### Lần dừng gần nhất
- **Dịch vụ:**
- **Loại lỗi:** hết lượt / hết phiên / chưa kết nối
- **Thông báo lỗi:**
- **Thời gian:**
- **Đã xong:**
- **Còn lại:**
