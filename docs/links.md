# Liên kết công cụ của dự án

Các agent đọc file này để biết tài liệu và thiết kế nằm ở đâu. Chủ dự án điền link thật vào các dòng `<...>`.

| Công cụ | Link | Ghi chú |
| --- | --- | --- |
| Thư mục Google Drive | https://drive.google.com/drive/folders/1y9_Dm8HX_Eujf3nnDAZOC3y5ZH1tWCoD | Nơi chứa bản Google Docs của requirements và design. Folder ID (dùng làm `parentId` khi tạo Google Doc): `1y9_Dm8HX_Eujf3nnDAZOC3y5ZH1tWCoD` |
| File Figma thiết kế | https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP | Mỗi chức năng một Page, tên Page = slug. Mã file Figma là đoạn sau `/design/` trong link |
| GitHub Projects | https://github.com/users/KZen2910/projects/2 | Bảng Kanban sprint **Sports Facility – Sprint board**: Backlog → Đang làm → Review → Xong. Issue mới của repo tự vào bảng |
| Tài khoản dự phòng | `<"Có" hoặc "Không" – không ghi email vì repo sẽ chuyển sang public>` | Đã được chia sẻ quyền sửa thư mục Drive và file Figma; dùng khi tài khoản chính hết phiên (xem `docs/tool-errors.md`) |

## Quy ước

- **Bản chính** của yêu cầu và thiết kế là file Markdown trong `docs/features/<slug>/`. Agent đọc và sửa file này.
- **Google Docs** là bản trình bày để đọc, chia sẻ và bình luận. Mỗi lần file Markdown thay đổi, agent cập nhật lại Google Doc tương ứng.
- **Figma** là bản chính của giao diện. Link tới từng màn hình (frame) được ghi trong `docs/features/<slug>/ui-design.md`.
- Tên Google Doc: `[SFM] <slug> – Yêu cầu`, `[SFM] <slug> – Thiết kế`.
