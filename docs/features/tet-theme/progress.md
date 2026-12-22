# Tiến độ: Giao diện Tết (Tết Đinh Mùi 2027)

- **Slug:** `tet-theme`
- **Branch:** `feature/tet-theme`
- **Cập nhật lần cuối:** 2026-12-22 (PR1 nghiệm thu đạt)

PM (lệnh `/feature`) cập nhật file này sau mỗi bước. Khi chạy lại `/feature`, quy trình đọc file này để làm tiếp từ chỗ dừng.

## Các bước

| # | Bước | Trạng thái | Ghi chú |
| --- | --- | --- | --- |
| 1 | BA – yêu cầu (bản gọn) | Xong | 2026-12-18: chủ dự án chốt chia 3 PR (nền Tết; công khai + vé + dê Đinh Mùi; quét mã + hồ sơ), cách (b) bảng ngày Tết trong code |
| 2 | Tech Lead – thiết kế + duyệt chung yêu cầu và thiết kế | Đã duyệt | 2026-12-18: chủ dự án duyệt theo đề xuất Q1–Q17, TQ-1..TQ-8. design.md (PR1 BE-1..5 FE-1..9; PR2 FE-10..19; PR3 FE-20..24), ADR-0036, TQ-1..TQ-8 |
| 3 | Figma – chỉ màn hình chính | BỎ QUA cho PR1 | Chỉ cho PR2 (theo dõi trên branch PR2). PR1, PR3 không cần |
| 4 | QA – viết test case | Xong cho PR1 | test-cases.md phần PR1 |
| 5 | Backend | Xong cho PR1 | Commit `ed6e365b`. Test tích hợp API chạy trên CI vì worktree không có `.env.test`; OpenAPI chưa có nhóm seasonal-themes (ghi nhận, không thuộc PR1) |
| 6 | Frontend | PR1 xong (FE-1..FE-9) | 2026-12-18: bảng ngày Tết 2027–2036, chủ đề âm lịch trong `seasonal-theme` / `season-init` / `season-runtime` (sửa `ensureCss`), khối `season:tet`, nút gạt mai / đèn lồng, `tet.css` + `tet-assets.test.ts`, thẻ Tết ở `/admin/settings`, E2E `tet-theme.spec.ts` (viết, chạy trên CI). lint, typecheck, vitest 5746 test xanh; build xanh. JS thêm +0,85 KB gzip sau khi sửa theo review (mục tiêu PR1 ≤ 1 KB, trần ≤ 5 KB). Chưa làm: PR2 (FE-10..19, chờ Figma), PR3 (FE-20..24) |
| 7 | QA – chạy test (PR1) | Xong cho PR1 | 2026-12-18: web lint + typecheck xanh, vitest 5747 pass; api lint + typecheck xanh, test:unit 3011 pass. Test tích hợp API và E2E `tet-theme.spec.ts` chờ CI. Thêm E2E TC-1556, gắn TC-1548, sửa TC-1529, rà E2E. 0 bug. PR2, PR3 chưa chạy |
| 8 | Review code + bảo mật | Xong cho PR1 | Đã sửa mục Phải sửa (`00b9b536`, `830c0b92`, `5a0c1527`); TC-1521 không phụ thuộc thứ tự test (`f10d5f5c`) |
| 9 | Nghiệm thu | Đạt cho PR1 | 2026-12-22: chủ dự án nghiệm thu PR #105 đạt (gồm TC-1560: bảng ngày Tết theo lịch VN, thuật toán Hồ Ngọc Đức múi giờ 7, có test đối chiếu) |
| 10 | Pull Request | PR1 mở | [#105](https://github.com/KZen2910/sports-facility-management/pull/105), CI xanh, Ready (chờ merge). PR2, PR3 sau |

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
