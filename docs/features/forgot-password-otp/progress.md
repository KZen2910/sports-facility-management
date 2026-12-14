# Tiến độ: Quên mật khẩu bằng OTP (forgot-password-otp)

- **Slug:** `forgot-password-otp`
- **Branch:** `feature/forgot-password-otp`
- **Cập nhật lần cuối:** 2026-12-14

PM (lệnh `/feature`) cập nhật file này sau mỗi bước. Khi chạy lại `/feature`, quy trình đọc file này để làm tiếp từ chỗ dừng.

## Các bước

| # | Bước | Trạng thái | Ghi chú |
| --- | --- | --- | --- |
| 1 | BA – yêu cầu (bản gọn) | Xong | requirements.md: 5 US, 15 BR; Q1–Q13 theo đề xuất |
| 2 | Tech Lead – thiết kế + duyệt chung yêu cầu và thiết kế | Đã duyệt | 2026-12-13: TQ-1..6 theo đề xuất, BR-13 sửa theo TQ-1, ADR-0031 Chấp nhận. design.md: 2 endpoint, bảng `password_reset_codes`, biến `PASSWORD_RESET_SECRET`, 11 task BE / 7 task FE, TQ-1..6; ADR-0031 |
| 3 | Figma – chỉ màn hình chính | BỎ QUA | Chủ dự án: không cần Figma (không phải màn hình chính) |
| 4 | QA – viết test case | Xong | test-cases.md: 119 TC (TC-984..1102), 3 câu hỏi cho BA kèm đề xuất |
| 5 | Backend | Xong | BE-1..BE-11 trên branch (2026-12-14, theo QD-1: mã cũ không bị huỷ, 5 mã / 1 giờ). Migration `20261213130000_password_reset_codes`; 2 route `/api/auth/forgot-password` (202) và `/reset-password` (204); thư OTP + "đã đổi mật khẩu"; job dọn; script E2E `api/scripts/e2e-reset-code.ts`; openapi.json, Postman, README đã cập nhật |
| 6 | Frontend | Xong | FE-1..FE-7 (worktree, 5 commit, đã merge vào branch 2026-12-14): trang `/forgot-password` 2 bước, link ở `/login` và `/account/password`, chính sách bảo mật; E2E TC-1095..1100 dùng script `e2e-reset-code.ts` |
| 7 | QA – chạy test | Xong | 2026-12-14: api lint, typecheck OK, 5520 pass / 0 fail / 2 skipped; web lint, typecheck OK, 5204 pass / 0 fail. 113 / 124 TC Pass; 6 TC E2E (TC-1095..1100) có spec, chỉ chạy trên CI; 5 TC thủ công chờ nghiệm thu. Bổ sung TC-1091. Không có bug chức năng. Build web bỏ qua (CI) |
| 8 | Review code + bảo mật | Xong | Code review: Đạt (0 Phải sửa, 4 Nên sửa đã sửa); bảo mật: không Trung bình trở lên, T-1..T-3 Thấp đã sửa (6 commit 10fda672..84a74c1d); API 5525 pass |
| 9 | Nghiệm thu | Đạt | 2026-12-14: chủ dự án nghiệm thu đạt; TC-1039, 1061, 1094 Pass; TC-1101, 1102 (thiết bị thật, trình đọc màn hình) để sau |
| 10 | Pull Request | Mở (chờ merge) | [#97](https://github.com/KZen2910/sports-facility-management/pull/97); deploy: migration `20261213130000_password_reset_codes`, biến `PASSWORD_RESET_SECRET` trên Railway |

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
