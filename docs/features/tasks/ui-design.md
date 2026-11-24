# Thiết kế giao diện: Bảng Kanban công việc

- **Slug:** `tasks`
- **Trạng thái:** Nháp – CHƯA VẼ (Figma dừng 2026-11-24: gói Starter giới hạn 3 Page, xem progress.md "Lần dừng gần nhất")
- **Figma Page:** CHƯA CÓ (Page `tasks` chưa tạo được)
- **Thiết kế kỹ thuật:** [design.md](design.md) (mục 4.1, 4.2, 4.5)

Dữ liệu mẫu dự kiến: hôm nay Thứ Ba 24/11/2026, bây giờ 15:30 (giờ VN). Quản lý đang đăng nhập: "Quản lý Demo".

## Màn hình

| Màn hình | Đường dẫn | Mobile 375px | Desktop 1280px | Đang tải / Lỗi / Rỗng |
| --- | --- | --- | --- | --- |
| Bảng có dữ liệu | `/admin/tasks` | CHƯA VẼ (`cong-viec/mobile`) | CHƯA VẼ (`cong-viec/desktop`) | Xem dòng "Trạng thái" |
| Đang kéo (DragOverlay + chỗ thả; 375: nhấn giữ, kéo sang cột bên) | `/admin/tasks` | CHƯA VẼ (`cong-viec/dang-keo/mobile`) | CHƯA VẼ (`cong-viec/dang-keo/desktop`) | – |
| Sheet tạo / sửa việc (lỗi dưới ô) + hộp xác nhận xoá | `/admin/tasks?taskId=` | CHƯA VẼ (`cong-viec/sheet-sua/mobile`, toàn màn hình) | CHƯA VẼ (`cong-viec/sheet-sua/desktop`, `cong-viec/xoa/desktop`) | – |
| Hộp chọn người làm (rời cột Mới) + hộp "Chuyển về Mới sẽ bỏ người làm. Tiếp tục?" | `/admin/tasks` | Dùng cùng hộp thoại, rộng hết màn hình trừ `px-4` | CHƯA VẼ (`cong-viec/chon-nguoi-lam/desktop`, `cong-viec/ve-moi/desktop`) | – |
| Menu "⋯" (Chuyển sang… / Lên trên / Xuống dưới / Sửa / Xoá) | `/admin/tasks` | CHƯA VẼ (`cong-viec/menu/mobile`) | DropdownMenu giống mobile | Cột Xong: không có Lên trên / Xuống dưới |
| Sheet bộ lọc | `/admin/tasks?venueId&assigneeId&due` | CHƯA VẼ (`cong-viec/bo-loc/mobile`) | 3 `Select` trên thanh công cụ (vẽ trong `cong-viec/desktop`) | – |
| Trạng thái | `/admin/tasks` | CHƯA VẼ (`cong-viec/rong/mobile`, `cong-viec/loi/mobile`, `cong-viec/tai/mobile`) | CHƯA VẼ (`cong-viec/trang-thai/desktop`) | Tải = skeleton 4 cột × 2–3 thẻ (mobile: thanh tab + 1 cột); lỗi = "Không tải được bảng công việc" + "Thử lại"; rỗng toàn bảng = mỗi cột "Chưa có việc", cột Mới có nút "Thêm việc"; rỗng do lọc = "Không có việc khớp bộ lọc" + "Xoá lọc" |

Cho tới khi có Figma, frontend dựng theo `design.md` mục 4.1–4.2 và phong cách đã dùng ở Page `venue-browse` / `booking` (biến `sfm-tokens`, font Be Vietnam Pro, text style `h1/*`, `h2`, `h3`, `body-sm`, `label`, `caption`; thẻ bo 12px, nút / input 8px; vùng chạm 44px).

## Luồng tương tác
1. Bấm "Thêm việc" (thanh công cụ) hoặc "+" ở cột Mới → mở sheet tạo (máy tính: bên phải; điện thoại: toàn màn hình).
2. Chạm / Enter trên thẻ → sheet sửa, URL thêm `?taskId=`. Trong sheet bấm "Xoá việc" → hộp "Xoá công việc này? Không khôi phục được.".
3. Kéo thẻ (chuột; điện thoại nhấn giữ 0,25 s; bàn phím Space / Enter, mũi tên, Esc) → thả vào cột / vị trí; thả vào Xong luôn lên đầu cột.
4. Kéo thẻ chưa giao ra khỏi Mới → hộp chọn người làm (Huỷ → thẻ về chỗ cũ). Kéo thẻ có người về Mới → hộp "Chuyển về Mới sẽ bỏ người làm. Tiếp tục?".
5. Nút "⋯" → menu "Chuyển sang…" (3 cột còn lại, vào đầu cột đích), "Lên trên", "Xuống dưới" (ẩn ở đầu / cuối cột, khi đang lọc, ở cột Xong), "Sửa", "Xoá".
6. Điện thoại: bấm tab cột → cuộn tới cột đó; nút "Lọc" → sheet bộ lọc (Cụm, Người làm, Hạn, "Áp dụng", "Xoá lọc").

## Thành phần tái sử dụng (dự kiến)

| Thành phần | Dùng ở | Ghi chú cho frontend |
| --- | --- | --- |
| `Button`, `SelectField`, `Badge`, `Skeleton`, `Alert`, `SiteHeader/da-dang-nhap` (Page `venue-browse`, `booking`) | thanh công cụ, bộ lọc, trạng thái | shadcn có sẵn |
| `TaskCard` (mới) | 4 cột, DragOverlay | `article`; nút "⋯" 44 × 44 |
| `TaskLabel` (mới: overdue đỏ / due-soon cam / neutral xám) | nhãn Quá hạn, Sắp đến hạn, Ngừng hoạt động, Đơn đã huỷ, Sân ngừng hoạt động | luôn có icon + chữ |
| `Avatar` (mới) | người làm | chữ viết tắt; chưa giao: viền nét đứt, "Chưa giao" màu muted |
| `ColumnTab` (mới) | thanh tab cột trên điện thoại | `role="tab"`, cao 44px |

## Ghi chú cho frontend
Chưa có – sẽ bổ sung khi vẽ xong Figma.
