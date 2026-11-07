# Tiến độ: Đăng ký và đăng nhập

- **Slug:** `auth`
- **Branch:** `feature/auth` (API, PR #22 đã merge) · `feature/auth-ui` (giao diện)
- **Cập nhật lần cuối:** 2026-11-07

PM (lệnh `/feature`) cập nhật file này sau mỗi bước. Khi chạy lại `/feature`, quy trình đọc file này để làm tiếp từ chỗ dừng.

## Các bước

| # | Bước | Trạng thái | Ghi chú |
| --- | --- | --- | --- |
| 1 | BA – yêu cầu | Đã duyệt | 2026-11-06; Q1–Q9 chốt theo đề xuất PM, thêm BR-17/BR-18, rủi ro R-01/R-02 |
| 2 | Tech Lead – thiết kế | Đã duyệt | 2026-11-06; D-1..D-3 đồng ý theo đề xuất; ADR-0002 |
| 3 | UI/UX – Figma | BỎ QUA – không có màn hình chính | `/login`, `/register` không thuộc 5 màn hình chính (quy trình gọn); frontend làm theo design.md khi khởi tạo `web/` |
| 4 | QA – viết test case | Xong | 139 test case (20 unit, 80 API, 9 thủ công, 30 hoãn chờ web/); Q-QA-01..12 chốt theo đề xuất PM (2026-11-06) |
| 5 | Backend | Xong | 2026-11-07; commit 10f0191, aa27670, e5c6eb7, 1cdb6d5; CI có MySQL service. Vòng sửa sau review: 43de8aa..da48b43 |
| 6 | Frontend | Xong | 2026-11-07; FE-0 = PR #23. FE-1..FE-8 trên `feature/auth-ui`, commit c07553d..40a94b5; web: lint, typecheck, 158 test, build pass; thử tay 3 vai trò với API thật |
| 7 | QA – chạy test | Xong | 2026-11-07; commit a856257 (+25 test `auth.flow.test.ts`); 141 TC: 101 Pass, 3 Fail (BUG-01..03, mức Thấp, đã sửa ở bước 8), 7 Thủ công, 30 Hoãn chờ web/. BUG-04 (tài liệu) PM sửa BR-04. MySQL local cổng 3307 |
| 8 | Review code + bảo mật | Xong | Code review: Đồng ý, 0 Phải sửa, 5 Nên sửa (đã sửa). Bảo mật: 1 Cao (H-1) + M-2, L-1, L-3 đã khắc phục; còn M-3 (Trung bình: `.env.example` để `NODE_ENV=development`) và 2 mục Thấp → ghi trong PR + checklist deploy design.md 2.12. PM kiểm 2026-11-07: typecheck + lint pass, `npm test` 217/217 pass |
| 9 | Nghiệm thu | Đạt | 2026-11-07; chủ dự án nghiệm thu phần API bằng Postman (14 mục); tiêu chí giao diện hoãn chờ `web/` |
| 10 | Pull Request | API: đã merge (PR #22). Giao diện: chưa mở | https://github.com/KZen2910/sports-facility-management/pull/22 |

## Đồng bộ công cụ

| Tài liệu | Dịch vụ | Trạng thái | Link | Ghi chú |
| --- | --- | --- | --- | --- |
| requirements.md | Google Docs | ĐÃ ĐỒNG BỘ | https://docs.google.com/document/d/17xODGDj5L-3DuX4K_dNj-Kw-XaC9sjPRqRCqIspfMGw/edit | Tạo mới 2026-11-06 14:41 UTC; cập nhật bản "Đã duyệt" (Q1–Q9 đã chốt, BR-17/BR-18, mục 8 Rủi ro) 2026-11-06 UTC; cập nhật theo Q-QA-01..12 (BR-19/BR-20, R-01 bỏ, R-03 mới, AC-02.7 chỉ đếm lần sai, AC-04.3 bỏ thông báo hết phiên) 2026-11-07 UTC. Sơ đồ Mermaid chuyển thành danh sách bước; mục 7, 8 trong Doc ở dạng danh sách thay cho bảng |
| design.md | Google Docs | CHƯA ĐỒNG BỘ | https://docs.google.com/document/d/13s1inostyA1qzuQIZNS0IBy-T0D4csrN3IIer0aGcXA/edit | Tạo mới 2026-11-06 14:55 UTC (bản Nháp); cập nhật bản "Đã duyệt (2026-11-06)" (mục 8 quyết định D-1..D-3, ghi chú R-01, bỏ qua Figma) 2026-11-06 UTC; cập nhật theo câu hỏi QA đã chốt (Q-QA-02/03/04/05/08/10/11, errorHandler lỗi JSON, hạ tầng test, Postman) 2026-11-06 UTC, phần mới nằm ở mục 9 cuối Doc. Sơ đồ sequence và ERD chuyển thành danh sách bước / danh sách quan hệ. 2026-11-07: Markdown cập nhật sau review (mục 2.5–2.12), chủ dự án chọn không cập nhật Google Doc → dùng /sync-docs nếu cần |
| Giao diện | Figma | | | |

### Lần dừng gần nhất
- **Dịch vụ:**
- **Loại lỗi:**
- **Thông báo lỗi:**
- **Thời gian:**
- **Đã xong:**
- **Còn lại:**
