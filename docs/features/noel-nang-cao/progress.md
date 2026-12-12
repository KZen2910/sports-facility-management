# Tiến độ: Noel nâng cao (noel-nang-cao)

- **Slug:** `noel-nang-cao`
- **Branch:** `feature/noel-nang-cao`
- **Cập nhật lần cuối:** 2026-12-12

PM (lệnh `/feature`) cập nhật file này sau mỗi bước. Khi chạy lại `/feature`, quy trình đọc file này để làm tiếp từ chỗ dừng.

## Các bước

| # | Bước | Trạng thái | Ghi chú |
| --- | --- | --- | --- |
| 1 | BA – yêu cầu (bản gọn) | Xong (2026-12-11) | 8 US, BR-01..12, Q1–Q12 |
| 2 | Tech Lead – thiết kế + duyệt chung yêu cầu và thiết kế | Đã duyệt (2026-12-12) | Không API/DB; ADR-0026; 17 task FE (2 đợt); 17 hình Antigravity; TQ-1..10 |
| 3 | Figma – chỉ màn hình chính | BỎ QUA | Không đổi bố cục màn hình chính; minh họa do Antigravity vẽ (17 SVG, design.md mục 5) |
| 4 | QA – viết test case | Xong (2026-12-12) | TC-477..580 (104 mới) + sửa 6 test cũ; 6 câu hỏi cho BA chờ chủ dự án |
| 5 | Backend | BỎ QUA | Không đổi API/DB |
| 6 | Frontend | Xong code (2026-12-12) | Đợt 1 + đợt 2 FE-1..17; 16 SVG do Claude vẽ (b168b11, 0ef0e4a); PR nháp #89; Lighthouse chờ đo trên production sau deploy (docs/lighthouse.md) |
| 7 | QA – chạy test | Xong (2026-12-12) | CI run 48957437649 xanh 11/11 sau 7 vòng; web 4708 test; CLS kiểm theo nguồn dịch (test-cases.md) |
| 8 | Review code + bảo mật | Xong (2026-12-12) | Bảo mật: 0 Nghiêm trọng/Cao/Trung bình, 1 Thấp đã sửa; Code: 2 Phải sửa + Nên sửa đã sửa |
| 9 | Nghiệm thu | Đạt (2026-12-12) | Chủ dự án xác nhận "đạt" |
| 10 | Pull Request | Mở, CI xanh, Ready (chờ merge) | [#89](https://github.com/KZen2910/sports-facility-management/pull/89) |

## Đồng bộ công cụ

Google Docs chỉ dùng khi chủ dự án yêu cầu; mặc định để `KHÔNG DÙNG`.

| Tài liệu | Dịch vụ | Trạng thái | Link | Ghi chú |
| --- | --- | --- | --- | --- |
| Giao diện | Figma | BỎ QUA | | Nguồn hình: Antigravity |
| requirements.md | Google Docs | KHÔNG DÙNG | | |
| design.md | Google Docs | KHÔNG DÙNG | | |

### Lần dừng gần nhất
- **Dịch vụ:**
- **Loại lỗi:** hết lượt / hết phiên / chưa kết nối
- **Thông báo lỗi:**
- **Thời gian:**
- **Đã xong:**
- **Còn lại:**
