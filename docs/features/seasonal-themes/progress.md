# Tiến độ: Chủ đề theo mùa (seasonal-themes)

- **Slug:** `seasonal-themes`
- **Branch:** `feature/seasonal-themes`
- **Cập nhật lần cuối:** 2026-12-11

PM (lệnh `/feature`) cập nhật file này sau mỗi bước. Khi chạy lại `/feature`, quy trình đọc file này để làm tiếp từ chỗ dừng.

## Các bước

| # | Bước | Trạng thái | Ghi chú |
| --- | --- | --- | --- |
| 1 | BA – yêu cầu (bản gọn) | Xong | 4 US, BR-01..15 (BR-14 đã bỏ), Q1–Q15 đã chốt |
| 2 | Tech Lead – thiết kế + duyệt chung yêu cầu và thiết kế | Đã duyệt (2026-12-11) | 3 endpoint, bảng seasonal_themes, ADR-0025, TQ-1..8; duyệt 3 lần (lần 3: bỏ nút tắt tuyết, Sáng không tuyết, Q14 confetti) |
| 3 | Figma – chỉ màn hình chính | BỎ QUA | Không đổi bố cục màn hình chính; nguồn thiết kế là Antigravity: ui-design.md + noel-prototype.html |
| 4 | QA – viết test case | Xong (2026-12-11) | 184 TC (TC-293..476); Q16–Q23 đã chốt |
| 5 | Backend | Xong (2026-12-11) | a4fab3e, ee82302, 61849ad; 5042 test pass; TC-293..326 |
| 6 | Frontend | Xong (2026-12-11) | 13 commit; web 4583 test pass, lint/typecheck/build pass; FE-15, FE-16 (thủ công, Lighthouse) để nghiệm thu |
| 7 | QA – chạy test | Xong (2026-12-11) | bebd8a8; web 4601, api 5049 pass; 0 bug; 51 E2E + 1 build chờ CI, 10 thủ công |
| 8 | Review code + bảo mật | Xong (2026-12-11) | 1 Phải sửa (zod bundle) đã sửa; bảo mật 0 Nghiêm trọng/Cao/TB, 4 Thấp (T-1, T-2, T-4 đã sửa; T-3 CSP để sau) |
| 9 | Nghiệm thu | Đạt (2026-12-11) | Chủ dự án nghiệm thu |
| 10 | Pull Request | Mở, CI xanh, Ready (chờ merge) | https://github.com/KZen2910/sports-facility-management/pull/88 |

## Đồng bộ công cụ

Google Docs chỉ dùng khi chủ dự án yêu cầu; mặc định để `KHÔNG DÙNG`.

| Tài liệu | Dịch vụ | Trạng thái | Link | Ghi chú |
| --- | --- | --- | --- | --- |
| Giao diện | Figma | BỎ QUA | | Dùng ui-design.md (Antigravity) |
| requirements.md | Google Docs | KHÔNG DÙNG | | |
| design.md | Google Docs | KHÔNG DÙNG | | |

### Lần dừng gần nhất
- **Dịch vụ:**
- **Loại lỗi:** hết lượt / hết phiên / chưa kết nối
- **Thông báo lỗi:**
- **Thời gian:**
- **Đã xong:**
- **Còn lại:**
