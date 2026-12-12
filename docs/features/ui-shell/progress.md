# Tiến độ: Khung giao diện chung (ui-shell)

- **Slug:** `ui-shell`
- **Branch:** `feature/ui-shell`
- **Cập nhật lần cuối:** 2026-12-12

PM (lệnh `/feature`) cập nhật file này sau mỗi bước. Khi chạy lại `/feature`, quy trình đọc file này để làm tiếp từ chỗ dừng.

## Các bước

| # | Bước | Trạng thái | Ghi chú |
| --- | --- | --- | --- |
| 1 | BA – yêu cầu (bản gọn) | Xong | Q1–Q12 kèm đề xuất |
| 2 | Tech Lead – thiết kế + duyệt chung yêu cầu và thiết kế | Đã duyệt | 2026-12-12: đồng ý mọi đề xuất (Q1–Q11, TQ-1..6); ADR-0027 Chấp nhận |
| 3 | Figma – chỉ màn hình chính | BỎ QUA | Chủ dự án chọn không vẽ Figma (2026-12-12) |
| 4 | QA – viết test case | Xong | TC-581..678 (98 TC); QA-1..7 theo đề xuất mặc định |
| 5 | Backend | BỎ QUA | Không đổi API/DB |
| 6 | Frontend | Xong code | FE-1..12, 13 commit; lint/typecheck/test (4799)/build pass; size +2,7 KB / +2,0 KB |
| 7 | QA – chạy test | Xong | CI xanh sau 6 vòng (run cuối xác nhận sau 6d55f94); lỗi code tìm ra: Back/Forward, reduced motion menu, 2 nút ở 375px, tràn /admin 1024px, CLS header |
| 8 | Review code + bảo mật | Xong | Code: vòng 2 Đạt; Bảo mật: 0 Nghiêm trọng/Cao/Trung bình, 2 Thấp |
| 9 | Nghiệm thu | Đạt | 2026-12-13 |
| 10 | Pull Request | Đã merge (2026-12-13) | [#91](https://github.com/KZen2910/sports-facility-management/pull/91); test chập chờn chữ logo sửa sau merge ở PR riêng |

## Đồng bộ công cụ

Google Docs chỉ dùng khi chủ dự án yêu cầu; mặc định để `KHÔNG DÙNG`.

| Tài liệu | Dịch vụ | Trạng thái | Link | Ghi chú |
| --- | --- | --- | --- | --- |
| Giao diện | Figma | BỎ QUA | | Chủ dự án chọn không vẽ |
| requirements.md | Google Docs | KHÔNG DÙNG | | |
| design.md | Google Docs | KHÔNG DÙNG | | |

### Lần dừng gần nhất
- **Dịch vụ:**
- **Loại lỗi:** hết lượt / hết phiên / chưa kết nối
- **Thông báo lỗi:**
- **Thời gian:**
- **Đã xong:**
- **Còn lại:**

## Quyết định chủ dự án (2026-12-12)

- Hoãn tự động hoá phần `error.tsx` của TC-641, kiểm tay lúc nghiệm thu.
- Chấp nhận khoảng trống vô hình 56×44 px ở header < 640px khi đã đăng nhập (giữ chỗ nút Sáng/Tối để CLS = 0).
