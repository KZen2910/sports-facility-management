# Liên kết công cụ của dự án

Các agent đọc file này để biết tài liệu và thiết kế nằm ở đâu. Chủ dự án điền link thật vào các dòng `<...>`.

| Công cụ | Link | Ghi chú |
| --- | --- | --- |
| Thư mục Google Drive | https://drive.google.com/drive/folders/1y9_Dm8HX_Eujf3nnDAZOC3y5ZH1tWCoD | Nơi chứa bản Google Docs của requirements và design. Folder ID (dùng làm `parentId` khi tạo Google Doc): `1y9_Dm8HX_Eujf3nnDAZOC3y5ZH1tWCoD` |
| File Figma thiết kế | https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP | Mỗi chức năng một Page, tên Page = slug. Mã file Figma là đoạn sau `/design/` trong link |
| File Figma Tết (`tet-theme`) | https://www.figma.com/design/MBvrb2ntuzVTeMk8jf8PB7 | File riêng cho giao diện Tết vì file chính đã đủ 3 trang của gói Starter (2026-12-18) |
| GitHub Projects | https://github.com/users/KZen2910/projects/2 | Bảng Kanban sprint **Sports Facility – Sprint board**: Backlog → Đang làm → Review → Xong. Issue mới của repo tự vào bảng |
| Tài khoản dự phòng | `<"Có" hoặc "Không" – không ghi email vì repo sẽ chuyển sang public>` | Đã được chia sẻ quyền sửa thư mục Drive và file Figma; dùng khi tài khoản chính hết phiên (xem `docs/tool-errors.md`) |

## Quy ước

- **Bản chính** của yêu cầu và thiết kế là file Markdown trong `docs/features/<slug>/`. Agent đọc và sửa file này.
- **Google Docs** là tuỳ chọn: chỉ xuất khi chủ dự án yêu cầu (ví dụ để gửi người khác đọc, bình luận), qua lệnh `/sync-docs`.
- **Figma** là bản chính của giao diện. Link tới từng màn hình (frame) được ghi trong `docs/features/<slug>/ui-design.md`.
- Tên Google Doc: `[SFM] <slug> – Yêu cầu`, `[SFM] <slug> – Thiết kế`.
