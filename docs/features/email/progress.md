# Tiến độ: Email xác nhận đặt sân

- **Slug:** `email`
- **Branch:** `feature/email`
- **Cập nhật lần cuối:** 2026-11-25

PM (lệnh `/feature`) cập nhật file này sau mỗi bước. Khi chạy lại `/feature`, quy trình đọc file này để làm tiếp từ chỗ dừng.

## Các bước

| # | Bước | Trạng thái | Ghi chú |
| --- | --- | --- | --- |
| 1 | BA – yêu cầu (bản gọn) | Đã duyệt (2026-11-25) | 5 US, BR-01..12, Q1–Q11 kèm đề xuất, phụ lục Mailpit |
| 2 | Tech Lead – thiết kế + duyệt chung yêu cầu và thiết kế | Đã duyệt (2026-11-25) | design.md: module notifications (không route), gửi sau commit trong tiến trình (ADR-0014 đề xuất), env SMTP_* + WEB_URL; TL-1..TL-7; BE-1..9, FE-1 |
| 3 | Figma – chỉ màn hình chính | BỎ QUA | Không có màn hình chính |
| 4 | QA – viết test case | Xong | 87 TC, 3c4f7b2; Q-QA-01..11 chốt theo đề xuất 2026-11-25 |
| 5 | Backend | Xong | 2026-11-26; BE-1..BE-9, commit 9296ce5..5e7d70e; nodemailer 10.6.1; api 2774/2774 pass; mutation 17/17; chỗ khác design D-1..D-12 (design 11.2) |
| 6 | Frontend | Xong | 2026-11-26; FE-1 parity định dạng (84 test), sửa formatWeekdayDate phía API (D-13); commit ce4a01a, 373c9bf; web 2009 test + build pass |
| 7 | QA – chạy test | Xong (vòng 1) | 2026-11-26; 78/87 Pass, 0 Fail, 9 thủ công (Mailpit); BUG-01 Thấp (gửi trùng khi SMTP chậm) (2e4ddac); api 2777, web 2009 + build; mutation 17/17 |
| 8 | Review code + bảo mật | Xong | Code: Đồng ý, 2 Nên sửa + gợi ý đã sửa; bảo mật: M-1, M-2 (hạn mức tổng/tài khoản/người nhận chuẩn hoá, thư Quản lý miễn hạn mức), L-1, L-3 đã sửa; L-2 = BUG-01 đã sửa; L-4 ghi PR; api 2840, web 2009 + build; mutation email 28/28, tasks 27/27 |
| 9 | Nghiệm thu | Xong | Chủ dự án nghiệm thu 2026-11-26 |
| 10 | Pull Request | Đã mở, chờ chủ dự án merge | https://github.com/KZen2910/sports-facility-management/pull/43 |

## Đồng bộ công cụ

Google Docs chỉ dùng khi chủ dự án yêu cầu; mặc định để `KHÔNG DÙNG`.

| Tài liệu | Dịch vụ | Trạng thái | Link | Ghi chú |
| --- | --- | --- | --- | --- |
| Giao diện | Figma | BỎ QUA | | Không có màn hình chính |
| requirements.md | Google Docs | KHÔNG DÙNG | | |
| design.md | Google Docs | KHÔNG DÙNG | | |

### Lần dừng gần nhất
- **Dịch vụ:**
- **Loại lỗi:** hết lượt / hết phiên / chưa kết nối
- **Thông báo lỗi:**
- **Thời gian:**
- **Đã xong:**
- **Còn lại:**

## Quyết định sau review (2026-11-26)
Chủ dự án đồng ý sửa theo đề xuất của PM:
- **BUG-01 / L-2:**
  - Timeout từng giai đoạn của Nodemailer: 5 / 5 / 8 giây.
  - Hết timeout 10 giây phía mình thì không gửi lại (at-most-once).
- **M-1:** production dùng `requireTLS` và `minVersion TLSv1.2`.
- **M-2:**
  - Giới hạn tổng số thư mỗi ngày của cả hệ thống qua env (mặc định 200).
  - Chuẩn hoá khoá đếm theo người nhận: Gmail / Googlemail bỏ `+tag` và dấu chấm; nhà cung cấp khác bỏ `+tag`.
  - Lời chào dùng "Chào bạn,".
- **L-1:** `SMTP_FROM` chặn `, ; "` trong tên hiển thị.
- **L-3:** bọc bước ghi log của việc nền để lỗi không làm sập tiến trình.
- **Review code:**
  - Hàm test có rào `NODE_ENV=test`.
  - Tách `loadEmailData`; `keptWithin24h` thành hàm thuần.
  - `MUTATION_SET` sai thì báo lỗi.
  - Script mutation không import từ tasks.
  - Test cũ gọi `drain()`.
- **L-4 và trùng mili giây:** ghi vào mô tả PR.
