# Tiến độ: Xuất báo cáo Excel

- **Slug:** `excel-export`
- **Branch:** `feature/excel-export`
- **Cập nhật lần cuối:** 2026-12-05

PM (lệnh `/feature`) cập nhật file này sau mỗi bước. Khi chạy lại `/feature`, quy trình đọc file này để làm tiếp từ chỗ dừng.

## Các bước

| # | Bước | Trạng thái | Ghi chú |
| --- | --- | --- | --- |
| 1 | BA – yêu cầu (bản gọn) | Xong | 6 story, 29 AC, 12 BR, Q1–Q11 |
| 2 | Tech Lead – thiết kế + duyệt chung yêu cầu và thiết kế | Đã duyệt | 2026-12-05 (Q5 đổi: demo chỉ xuất dữ liệu seed; TL-9 a); design.md + ADR-0019 (exceljs 4.4.0 stream, transaction snapshot); TL-1..10 |
| 3 | Figma – chỉ màn hình chính | BỎ QUA | Roadmap ghi không cần Figma |
| 4 | QA – viết test case | Xong | 249 TC; 4 câu hỏi đã trả lời 2026-12-05 (theo QA), requirements cập nhật |
| 5 | Backend | Xong | BE-1..11, 9 commit; api 3725 test pass (2 skip = 50k khi RUN_EXPORT_LOAD); 10k ≈ 2,3 s, 50k 11,9 s (byte đầu 3,3 s); audit đúng 6 moderate ADR-0019 (+1 low minimatch có sẵn); rủi ro: ngưỡng heap TC-K02 < 60 MB đo 50–54 MB |
| 6 | Frontend | Xong | FE-1..7; web 3663 test, lint, typecheck, build pass; exceljs cho E2E nạp từ api/node_modules (createRequire) thay vì thêm devDependency web |
| 7 | QA – chạy test | Xong | 0 bug; 213 Pass, 22 E2E chờ CI, 14 thủ công (TC-O01..O14 + axe M18); sửa flaky TC-K02 (đo sau gc: +6 MB), thêm TC-I16, TC-M14 |
| 8 | Review code + bảo mật | Xong | Code: Đồng ý, 7 Nên sửa; bảo mật: 2 TB (khoá kẹt khi client ngắt sớm, finish treo) + 2 Thấp – đã sửa hết (lý do huỷ ẩn với demo; T-2 E2E_RELAX chấp nhận); design 2.2/2.8 + ADR-0019 cập nhật; api 3746 pass / 2 skip, web 3664 pass |
| 9 | Nghiệm thu | Đạt | 2026-12-05 chủ dự án nghiệm thu đạt; mục production (demo, proxy, điện thoại thật) kiểm sau merge |
| 10 | Pull Request | Đã merge | [#74](https://github.com/KZen2910/sports-facility-management/pull/74) |

## Đồng bộ công cụ

Google Docs chỉ dùng khi chủ dự án yêu cầu; mặc định để `KHÔNG DÙNG`.

| Tài liệu | Dịch vụ | Trạng thái | Link | Ghi chú |
| --- | --- | --- | --- | --- |
| Giao diện | Figma | BỎ QUA | | Roadmap không cần Figma |
| requirements.md | Google Docs | KHÔNG DÙNG | | |
| design.md | Google Docs | KHÔNG DÙNG | | |

### Lần dừng gần nhất
- **Dịch vụ:**
- **Loại lỗi:** hết lượt / hết phiên / chưa kết nối
- **Thông báo lỗi:**
- **Thời gian:**
- **Đã xong:**
- **Còn lại:**
