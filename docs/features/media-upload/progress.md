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
| 6 | Frontend | Xong | 6 commit (2d70353..63263b7) + 4 commit sửa review |
| 7 | QA – chạy test | Xong | CI run 49078317934 xanh toàn bộ (API 5214 test, web 4960 test, E2E); CodeQL #91/#92 (fixture test) đã dismiss "used in tests" theo đồng ý của chủ dự án |
| 8 | Review code + bảo mật | Xong | Vòng 1: 1 Phải sửa (timeout giữ dòng UPLOADING), M-1 demo chạm ảnh tải lên (chọn cách a), L-1/L-2 – đã sửa; vòng 2: Đạt, không còn mức Trung bình trở lên; gợi ý + Thấp đã sửa ở 4b6784c |
| 9 | Nghiệm thu | Đạt | 2026-12-13 chủ dự án xác nhận đạt; TC-818/819/824/826/827/828 kiểm khi deploy |
| 10 | Pull Request | Mở, CI xanh, Ready (chờ merge) | [#94](https://github.com/KZen2910/sports-facility-management/pull/94) |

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
