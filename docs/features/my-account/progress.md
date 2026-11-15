# Tiến độ: Đơn của tôi, huỷ đơn, hồ sơ

- **Slug:** `my-account`
- **Branch:** `feature/my-account`
- **Cập nhật lần cuối:** 2026-11-15

PM (lệnh `/feature`) cập nhật file này sau mỗi bước. Khi chạy lại `/feature`, quy trình đọc file này để làm tiếp từ chỗ dừng.

## Các bước

| # | Bước | Trạng thái | Ghi chú |
| --- | --- | --- | --- |
| 1 | BA – yêu cầu (bản gọn) | Đã duyệt (2026-11-13) | `requirements.md`: 5 user story, BR-01..BR-14, câu hỏi mở Q1–Q19 (kèm đề xuất) |
| 2 | Tech Lead – thiết kế + duyệt chung yêu cầu và thiết kế | Đã duyệt (2026-11-13) | `design.md`: 4 endpoint `/api/me/*`, migration `my_account_cancel_and_token_version`, ADR-0008 (`token_version`), ADR-0009 (huỷ bằng `UPDATE` có điều kiện), BE-1..13, FE-1..7, câu hỏi TL-1..TL-13 (kèm đề xuất) |
| 3 | Figma – chỉ màn hình chính | BỎ QUA | `/account`, `/account/bookings` không thuộc 5 màn hình chính |
| 4 | QA – viết test case | Xong | 2026-11-13; 105 TC (18 Unit, 60 API, 27 Thủ công), 2da1363; Q-QA-01..07 chốt (Q-QA-02 phương án chặt: 409 PASSWORD_CHANGE_CONFLICT) – b29e390, fa12cca |
| 5 | Backend | Xong | 2026-11-15; BE-1..BE-13, commit 44de864..68ade5e; migration my_account_cancel_and_token_version; api lint + typecheck + 1326/1326 test pass; mutation test câu UPDATE huỷ đỏ đúng |
| 6 | Frontend | Xong | 2026-11-15; FE-1..FE-7; `/account` (2 form), `/account/bookings` (tab URL, thẻ đơn, hộp huỷ); web lint + typecheck + 1139/1139 test + build pass; thử thật Playwright 375/1280 + axe (TC-120..149 phần chạy được) |
| 7 | QA – chạy test | | |
| 8 | Review code + bảo mật | | |
| 9 | Nghiệm thu | | |
| 10 | Pull Request | | link PR |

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
