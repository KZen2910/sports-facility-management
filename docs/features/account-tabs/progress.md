# Tiến độ: Hồ sơ dạng tab (account-tabs)

- **Slug:** `account-tabs`
- **Branch:** `feature/account-tabs`
- **Cập nhật lần cuối:** 2026-12-13

PM (lệnh `/feature`) cập nhật file này sau mỗi bước. Khi chạy lại `/feature`, quy trình đọc file này để làm tiếp từ chỗ dừng.

## Các bước

| # | Bước | Trạng thái | Ghi chú |
| --- | --- | --- | --- |
| 1 | BA – yêu cầu (bản gọn) | Xong | 5 US, 12 BR, Q1–Q15 kèm đề xuất |
| 2 | Tech Lead – thiết kế + duyệt chung yêu cầu và thiết kế | Đã duyệt | 2026-12-13: Q1, Q3–Q15, TQ-1..7 theo đề xuất; làm luôn Q2 (US-06 Thông báo, US-07 Phiên đăng nhập); Q16–Q20, TQ-8..10 theo đề xuất; ADR-0029, ADR-0030 Chấp nhận |
| 3 | Figma – chỉ màn hình chính | BỎ QUA | Chủ dự án: không cần Figma |
| 4 | QA – viết test case | Xong | TC-835..982 (148: A 99, V 29, E 15, T 5); QB-1..4 chốt theo đề xuất |
| 5 | Backend | Xong | 8 commit (77f4ac8..2d36006); 3 migration chỉ thêm; API 5368 test pass |
| 6 | Frontend | Xong | 6 commit (worktree, merge f5e68753) |
| 7 | QA – chạy test | Xong | QA bổ sung 9 TC, không bug; CI run 49124414854 xanh (E2E 367 pass) |
| 8 | Review code + bảo mật | Xong | Vòng 1: 1 Phải sửa (SSE sau commit), M-1 + L-1..5 bảo mật – đã sửa; vòng 2: Đạt, không mức Trung bình trở lên |
| 9 | Nghiệm thu | Đạt | 2026-12-13 chủ dự án xác nhận đạt; TC-913, TC-981 kiểm khi deploy |
| 10 | Pull Request | Mở, CI xanh, Ready (chờ merge) | [#96](https://github.com/KZen2910/sports-facility-management/pull/96) |

## Đồng bộ công cụ

Google Docs chỉ dùng khi chủ dự án yêu cầu; mặc định để `KHÔNG DÙNG`.

| Tài liệu | Dịch vụ | Trạng thái | Link | Ghi chú |
| --- | --- | --- | --- | --- |
| Giao diện | Figma | ĐÃ VẼ / CHƯA VẼ / BỎ QUA | | |
| requirements.md | Google Docs | KHÔNG DÙNG | | |
| design.md | Google Docs | KHÔNG DÙNG | | |

### Lần dừng gần nhất
- **Dịch vụ:**
- **Loại lỗi:** hết lượt / hết phiên / chưa kết nối
- **Thông báo lỗi:**
- **Thời gian:**
- **Đã xong:**
- **Còn lại:**
