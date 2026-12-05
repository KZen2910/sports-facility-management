# Tiến độ: Hướng dẫn sử dụng từng bước

- **Slug:** `guided-tours`
- **Branch:** `feature/guided-tours`
- **Cập nhật lần cuối:** 2026-12-04

PM (lệnh `/feature`) cập nhật file này sau mỗi bước. Khi chạy lại `/feature`, quy trình đọc file này để làm tiếp từ chỗ dừng.

## Các bước

| # | Bước | Trạng thái | Ghi chú |
| --- | --- | --- | --- |
| 1 | BA – yêu cầu (bản gọn) | Xong | 6 story, 39 AC, 14 BR, Q1–Q8 |
| 2 | Tech Lead – thiết kế + duyệt chung yêu cầu và thiết kế | Đã duyệt | 2026-12-05 theo đề xuất; design.md + ADR-0018; 13 task FE, không BE; QT-1..7 |
| 3 | Figma – chỉ màn hình chính | BỎ QUA | Roadmap ghi không cần Figma; Figma Starter hết lượt |
| 4 | QA – viết test case | Xong | 203 TC; 4 câu hỏi trả lời 2026-12-05 (theo QA) |
| 5 | Backend | BỎ QUA | Không có API / DB mới (Q1: localStorage) |
| 6 | Frontend | Xong | FE-1..13, 8 commit; web 248 file / 3457 test; tầng 0 +1,14 KB (/), +1,28 KB (Bình Minh); E2E viết, chưa chạy (để QA trên DB _e2e / CI) |
| 7 | QA – chạy test | Xong | web 3470 test; E2E guided-tours 38/38 trên DB _e2e sau khi sửa 6 lỗi spec (07318c9); 20/41 TC E2E chưa tự động |
| 8 | Review code + bảo mật | Xong | Code: Phải sửa (cướp focus sau doneWhen) đã sửa, review lại Đạt; bảo mật không chạy riêng (chỉ web, không dữ liệu / quyền). CI #70 đủ 6 job xanh sau khi thêm E2E_RELAX_RATE_LIMIT (khoá DB _e2e) |
| 9 | Nghiệm thu | Đạt | 2026-12-05 |
| 10 | Pull Request | Xong | [#70](https://github.com/KZen2910/sports-facility-management/pull/70) |

## Đồng bộ công cụ

Google Docs chỉ dùng khi chủ dự án yêu cầu; mặc định để `KHÔNG DÙNG`.

| Tài liệu | Dịch vụ | Trạng thái | Link | Ghi chú |
| --- | --- | --- | --- | --- |
| Giao diện | Figma | ĐÃ VẼ / CHƯA VẼ / BỎ QUA | | |
| requirements.md | Google Docs | KHÔNG DÙNG | | |
| design.md | Google Docs | KHÔNG DÙNG | | |

### Lần dừng gần nhất
- **Dịch vụ:**
- **Loại lỗi:** hết lượt / hết phiên / chưa kết nối
- **Thông báo lỗi:**
- **Thời gian:**
- **Đã xong:**
- **Còn lại:**
