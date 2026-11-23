# Tiến độ: Lịch sân hôm nay và check-in (nhân viên)

- **Slug:** `staff-schedule`
- **Branch:** `feature/staff-schedule`
- **Cập nhật lần cuối:** 2026-11-19

PM (lệnh `/feature`) cập nhật file này sau mỗi bước. Khi chạy lại `/feature`, quy trình đọc file này để làm tiếp từ chỗ dừng.

## Các bước

| # | Bước | Trạng thái | Ghi chú |
| --- | --- | --- | --- |
| 1 | BA – yêu cầu (bản gọn) | Đã duyệt (2026-11-19) | [requirements.md](requirements.md): 5 user story, BR-01..14, Q1–Q16 kèm đề xuất mặc định |
| 2 | Tech Lead – thiết kế + duyệt chung yêu cầu và thiết kế | Đã duyệt (2026-11-19) | [design.md](design.md): 3 endpoint `/api/staff/*`, migration `booking_checkin` (`checked_in_at`, `checked_in_by_id` không khoá ngoại), ADR-0011 (đề xuất), TL-1..TL-13 kèm đề xuất; theo đề xuất mặc định Q1–Q16 |
| 3 | Figma – chỉ màn hình chính | BỎ QUA | `/staff` không thuộc 5 màn hình chính |
| 4 | QA – viết test case | Xong | 2026-11-23; 73 TC, 95a5c89; Q-QA-01..07 chốt (83a989c) |
| 5 | Backend | Xong | 2026-11-23; BE-1..BE-10, commit fa1e5cb..bce0b83; migration booking_checkin; api 1621/1621 pass; 10/10 mutation đỏ; lịch 6 câu SQL cố định (Prisma không relationJoins) – PM chấp nhận, không N+1 |
| 6 | Frontend | Xong | 2026-11-23; FE-1..FE-7, commit 7d28579..8732ec5; web lint + typecheck + 1373 test + build pass; check-in thật 375/1280px, axe 0 lỗi |
| 7 | QA – chạy test | Xong | 2026-11-23; 72/73 Pass, 0 Fail, 0 bug (fe59467); TC-121 thủ công chờ nghiệm thu; newman 27 assert 0 lỗi |
| 8 | Review code + bảo mật | Xong | Code review: Đồng ý, 4 Nên sửa + gợi ý đã sửa; bảo mật: 0 Nghiêm trọng/Cao/TB, T1 (rate limit theo tài khoản + trần IP riêng) và T3 đã sửa, T2/T4 chấp nhận; api 1630, web 1386 test + build pass |
| 9 | Nghiệm thu | Xong | Chủ dự án nghiệm thu 2026-11-23 |
| 10 | Pull Request | Đã mở, chờ chủ dự án merge | https://github.com/KZen2910/sports-facility-management/pull/39 |

## Đồng bộ công cụ

Google Docs chỉ dùng khi chủ dự án yêu cầu; mặc định để `KHÔNG DÙNG`.

| Tài liệu | Dịch vụ | Trạng thái | Link | Ghi chú |
| --- | --- | --- | --- | --- |
| Giao diện | Figma | BỎ QUA | | Không có màn hình chính |
| requirements.md | Google Docs | KHÔNG DÙNG | | |
| design.md | Google Docs | KHÔNG DÙNG | | |

### Lần dừng gần nhất
- **Dịch vụ:**
- **Loại lỗi:**
- **Thông báo lỗi:**
- **Thời gian:**
- **Đã xong:**
- **Còn lại:**
