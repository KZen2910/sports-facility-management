# Tiến độ: Tải ảnh lên (media-upload)

- **Slug:** `media-upload`
- **Branch:** `feature/media-upload`
- **Cập nhật lần cuối:** 2026-12-13

PM (lệnh `/feature`) cập nhật file này sau mỗi bước. Khi chạy lại `/feature`, quy trình đọc file này để làm tiếp từ chỗ dừng.

## Các bước

| # | Bước | Trạng thái | Ghi chú |
| --- | --- | --- | --- |
| 1 | BA – yêu cầu (bản gọn) | Xong | Q1–Q11 kèm đề xuất |
| 2 | Tech Lead – thiết kế + duyệt chung yêu cầu và thiết kế | Đã duyệt | 2026-12-13: đồng ý mọi đề xuất (Q1–Q11, TQ-1..10); ADR-0028 Chấp nhận |
| 3 | Figma – chỉ màn hình chính | BỎ QUA | Không có màn hình chính thay đổi giao diện; chủ dự án đồng ý |
| 4 | QA – viết test case | Xong | TC-680..830 (151 TC); BA-1..5 theo đề xuất mặc định |
| 5 | Backend | Xong | 7 commit (25fe3b4..0106400); migration media_assets; 5198 test pass |
| 6 | Frontend | Xong code | 6 commit (2d70353..63263b7) |
| 7 | QA – chạy test | Đang làm | Draft PR #94; CI vòng 2: chỉ guided-tours:394 (flaky có sẵn) đỏ; CodeQL #91/#92 trong fixture test chờ chủ dự án dismiss |
| 8 | Review code + bảo mật | | |
| 9 | Nghiệm thu | | |
| 10 | Pull Request | | link PR |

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
