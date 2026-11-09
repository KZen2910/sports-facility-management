# Tiến độ: Admin quản lý bảng giá

- **Slug:** `pricing`
- **Branch:** `feature/pricing`
- **Cập nhật lần cuối:** 2026-11-09

PM (lệnh `/feature`) cập nhật file này sau mỗi bước. Khi chạy lại `/feature`, quy trình đọc file này để làm tiếp từ chỗ dừng.

## Các bước

| # | Bước | Trạng thái | Ghi chú |
| --- | --- | --- | --- |
| 1 | BA – yêu cầu (bản gọn) | Đã duyệt (2026-11-09) | `requirements.md`: 5 user story, BR-01..BR-14, câu hỏi mở Q1–Q13 (có đề xuất mặc định) |
| 2 | Tech Lead – thiết kế + duyệt chung yêu cầu và thiết kế | Đã duyệt (2026-11-09) | `design.md`: 5 route `/api/admin/courts/:id/price-rules...`, không migration, `calcPriceFromRules` (hàm thuần) thay `calcPrice`, khoá dòng `courts` cho mọi lệnh ghi giá, sửa seed theo giờ mở cửa; ADR-0005 (đề xuất); câu hỏi TL-1..TL-9 |
| 3 | Figma – chỉ màn hình chính | BỎ QUA | Lộ trình bước 3 không vẽ Figma |
| 4 | QA – viết test case | Xong | 2026-11-09; 114 TC (32 Unit, 59 API, 23 Thủ công), 3efe37c; Q-QA-01..07 chốt theo đề xuất (7c4226f, 4cce1c1) |
| 5 | Backend | Xong | 2026-11-09; BE-1..BE-12 + BE-3b, commit caa603a..889ec77; không migration; api lint + typecheck + 756/756 test pass; test đồng thời 0 lần retry deadlock |
| 6 | Frontend | Xong | 2026-11-09; FE-1..FE-11, commit 49c5bb6..a12d7c7; web lint + typecheck + 683 test + build pass; thử 375px/1280px với API thật |
| 7 | QA – chạy test | Xong | 2026-11-09; commit 5020bf5; 114 TC: 109 Pass, 1 Fail (TC-146), 4 Thủ công; BUG-01, BUG-02 (Thấp) đã sửa 1911106, 358c95d |
| 8 | Review code + bảo mật | Xong | Code review: Đồng ý, 4 Nên sửa + gợi ý 5–13 đã sửa. Bảo mật: không Nghiêm trọng/Cao; M1 (giữ khoá lâu, 500) đã sửa – 503 SERVER_BUSY, lock wait 5s, copy-courts ~1,1s (9ad8f3f, 6084c45); L1 test tải tối đa; L3 danh sách mã details (9b148c7); L2 để khi có pino. PM kiểm: api lint + typecheck + 770/770, web lint + typecheck + 706/706 + build pass |
| 9 | Nghiệm thu | Đạt | 2026-11-09 |
| 10 | Pull Request | Đã mở, chờ chủ dự án merge | https://github.com/KZen2910/sports-facility-management/pull/28 |

## Đồng bộ công cụ

Google Docs chỉ dùng khi chủ dự án yêu cầu; mặc định để `KHÔNG DÙNG`.

| Tài liệu | Dịch vụ | Trạng thái | Link | Ghi chú |
| --- | --- | --- | --- | --- |
| Giao diện | Figma | BỎ QUA | | Lộ trình bước 3: Figma "Không" |
| requirements.md | Google Docs | KHÔNG DÙNG | | |
| design.md | Google Docs | KHÔNG DÙNG | | |

### Lần dừng gần nhất
- **Dịch vụ:**
- **Loại lỗi:**
- **Thông báo lỗi:**
- **Thời gian:**
- **Đã xong:**
- **Còn lại:**
