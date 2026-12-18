# Tiến độ: Xem ảnh cụm sân phóng to (venue-lightbox)

- **Slug:** `venue-lightbox`
- **Branch:** `feature/venue-lightbox` (nhánh Pull Request); phần frontend làm trên `feature/venue-lightbox-web`, gộp vào nhánh trên
- **Cập nhật lần cuối:** 2026-12-18

PM (lệnh `/feature`) cập nhật file này sau mỗi bước. Khi chạy lại `/feature`, quy trình đọc file này để làm tiếp từ chỗ dừng.

## Các bước

| # | Bước | Trạng thái | Ghi chú |
| --- | --- | --- | --- |
| 1 | BA – yêu cầu (bản gọn) | Xong | 2026-12-15: requirements.md 5 US, Q1–Q12 kèm đề xuất |
| 2 | Tech Lead – thiết kế + duyệt chung yêu cầu và thiết kế | Đã duyệt | 2026-12-15: chủ dự án duyệt theo đề xuất Q1–Q12, TQ-1..TQ-8; design.md (FE-1..FE-10, BE 0), ADR-0035, TQ-1..TQ-8 kèm đề xuất |
| 3 | Figma – chỉ màn hình chính | BỎ QUA | Chủ dự án: không cần Figma cho nâng cấp giao diện |
| 4 | QA – viết test case | Xong | 2026-12-16: QB-1..QB-5 đã chốt theo đề xuất. 110 TC (TC-1394..1503): Unit 62, E2E 38, Thủ công 10 |
| 5 | Backend | BỎ QUA | design.md: không có task BE |
| 6 | Frontend | Xong | 2026-12-18: FE-1..FE-10 trên branch feature/venue-lightbox-web. lint, typecheck pass; vitest 5290 pass, 57 fail ở 3 file parity (thiếu api/src/generated/prisma trong worktree, không liên quan). Đo JS (API giả): JS ban đầu /venues/[slug] +372 B (ngân sách 3 KB: đạt); khung xem riêng 7,9 KB gzip (đề xuất 7 KB: vượt 0,9 KB); Radix Dialog 10,6 KB riêng; tổng nguội 18,5 KB (mục tiêu 18 KB: vượt 0,5 KB). E2E viết, chưa chạy (CI). Chi tiết docs/lighthouse.md |
| 7 | QA – chạy test | Xong (E2E chờ CI) | 2026-12-18: lint, typecheck sạch; vitest 440 file / 5688 test Pass (đã `prisma generate` ở api/). Unit 62/62 Pass; E2E 38 chờ CI; Thủ công 10 chờ nghiệm thu. Không có bug. Sửa 3 chỗ dễ fail trong spec E2E (TC-1470, 1471, 1449 và helper pointer). Chi tiết test-cases.md |
| 8 | Review code + bảo mật | | |
| 9 | Nghiệm thu | | |
| 10 | Pull Request | | link PR |

## Đồng bộ công cụ

Google Docs chỉ dùng khi chủ dự án yêu cầu; mặc định để `KHÔNG DÙNG`.

| Tài liệu | Dịch vụ | Trạng thái | Link | Ghi chú |
| --- | --- | --- | --- | --- |
| Giao diện | Figma | BỎ QUA | | Không cần Figma |
| requirements.md | Google Docs | KHÔNG DÙNG | | |
| design.md | Google Docs | KHÔNG DÙNG | | |

### Lần dừng gần nhất
- **Dịch vụ:**
- **Loại lỗi:** hết lượt / hết phiên / chưa kết nối
- **Thông báo lỗi:**
- **Thời gian:**
- **Đã xong:**
- **Còn lại:**
