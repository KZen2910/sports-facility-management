# Liên kết công cụ của dự án

Các agent đọc file này để biết tài liệu và thiết kế nằm ở đâu. Chủ dự án điền link thật vào các dòng `<...>`.

| Công cụ | Link | Ghi chú |
| --- | --- | --- |
| Thư mục Google Drive | `<dán link thư mục Google Drive của dự án>` | Nơi chứa bản Google Docs của requirements và design |
| File Figma thiết kế | `<dán link file Figma>` | Mỗi chức năng một Page, tên Page = slug |
| GitHub Projects | `<dán link bảng Projects>` | Bảng Kanban sprint |
| Tài khoản dự phòng | `<"Có" hoặc "Không" – không ghi email vì repo sẽ chuyển sang public>` | Đã được chia sẻ quyền sửa thư mục Drive và file Figma; dùng khi tài khoản chính hết phiên (xem `docs/tool-errors.md`) |

## Quy ước

- **Bản chính** của yêu cầu và thiết kế là file Markdown trong `docs/features/<slug>/`. Agent đọc và sửa file này.
- **Google Docs** là bản trình bày để đọc, chia sẻ và bình luận. Mỗi lần file Markdown thay đổi, agent cập nhật lại Google Doc tương ứng.
- **Figma** là bản chính của giao diện. Link tới từng màn hình (frame) được ghi trong `docs/features/<slug>/ui-design.md`.
- Tên Google Doc: `[SFM] <slug> – Yêu cầu`, `[SFM] <slug> – Thiết kế`.
