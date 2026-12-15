# Tiến độ: Nâng cấp giao diện đợt 2

- **Slug:** `ui-polish-2`
- **Branch:** `feature/ui-polish-2`
- **Cập nhật lần cuối:** 2026-12-15

PM (lệnh `/feature`) cập nhật file này sau mỗi bước. Khi chạy lại `/feature`, quy trình đọc file này để làm tiếp từ chỗ dừng.

## Các bước

| # | Bước | Trạng thái | Ghi chú |
| --- | --- | --- | --- |
| 1 | BA – yêu cầu (bản gọn) | Xong | requirements.md: 5 US, Q1–Q12 kèm đề xuất |
| 2 | Tech Lead – thiết kế + duyệt chung yêu cầu và thiết kế | Xong | 2026-12-15: chủ dự án duyệt theo đề xuất Q1–Q12, TQ-1..TQ-9. design.md (FE-1..FE-17, BE 0), ADR-0034, TQ-1..TQ-9 kèm đề xuất |
| 3 | Figma – chỉ màn hình chính | BỎ QUA | Chủ dự án: không cần Figma cho lộ trình nâng cấp |
| 4 | QA – viết test case | Xong (QB-1..QB-5 chốt theo đề xuất 2026-12-15) | 2026-12-15: 110 TC (TC-1284..1393): Unit 52, E2E 51, Thủ công 7 |
| 5 | Backend | BỎ QUA | design.md: không có task BE |
| 6 | Frontend | Xong | 2026-12-15: FE-1..FE-17, commit 590cd3d1..bf3b9970, merge 16d40182. Lệch: TC-1317 (giá sai dạng) chưa làm, skeleton ±4px và E2E tuyết chưa phủ, icon BadgeCheck thay ScanCheck |
| 7 | QA – chạy test | Xong | 2026-12-15: commit 097f586f; web 432 file / 5581 test pass; +7 unit, +8 E2E; B-1 (Thấp, TC-1317) giao Frontend |
| 8 | Review code + bảo mật | Xong (review lại: Đạt) | 2026-12-15: bảo mật 0 Nghiêm trọng/Cao/TB, 2 Thấp giữ nguyên; code review Cần sửa (P1, P2, N3–N10, G11–G18 trừ G16) → đã sửa 0a63ba32..2adb4da3; B-1 sửa ba78113f; review lại Đạt, 3 Nên sửa đã sửa aac678fd..78ab0c44; E2E CI lần 1 đỏ 15 test kịch bản → 600f6b85 |
| 9 | Nghiệm thu | Đạt | 2026-12-15: chủ dự án nghiệm thu đạt; CI PR #102 xanh 19/19 (703857d5); TC-1390, 1393 (điện thoại thật), 1391 (trình đọc màn hình), 1392 (Lighthouse production) để sau |
| 10 | Pull Request | Mở (chờ merge) | [#102](https://github.com/KZen2910/sports-facility-management/pull/102) |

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
