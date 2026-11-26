# Thiết kế giao diện: Bảng Kanban công việc

- **Slug:** `tasks`
- **Trạng thái:** Đã duyệt (2026-11-24) – 16/16 frame ĐÃ VẼ và đã chụp kiểm tra (2026-11-24). Chủ dự án duyệt cả 3 điểm designer tự quyết: khổ 1280px, chữ nút ("Giao và chuyển", "Chuyển về Mới", "Lưu thay đổi", "Lọc · N"), màu nhãn Quá hạn / Sắp đến hạn ghi thẳng trong component
- **Figma Page:** [`tasks`](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=0-1) (dùng `Page 1` cũ đổi tên, theo phương án (a) chủ dự án đã chọn)
- **Thiết kế kỹ thuật:** [design.md](design.md) (mục 4.1, 4.2, 4.5)

Dữ liệu mẫu trong frame: hôm nay Thứ Ba 24/11/2026, bây giờ 15:30 (giờ VN). Quản lý đang đăng nhập: "Quản lý Demo". Cụm "Sao Mai"; nhân viên Trần Văn Bình (TB), Phạm Minh Đức (PĐ), Lê Thị Cúc (LC, đã ngừng hoạt động).

Khổ máy tính là **1280px** (giống Page `booking`, đúng design.md mục 4.5), không phải 1440.

> **Ghi chú (2026-11-26, fix/admin-full-width):** code không còn chặn khu quản trị ở 1280px. Khung admin giãn hết màn tới 1920px (menu trái bám mép, nội dung giãn phần còn lại); frame desktop 1280 vẫn là bản tham chiếu bố cục và chi tiết, chỉ khác bề ngang. Chi tiết: `docs/features/admin-dashboard/design.md` mục 11.2.

## Màn hình

| Màn hình | Đường dẫn | Mobile 375px | Desktop 1280px | Ghi chú |
| --- | --- | --- | --- | --- |
| Bảng có dữ liệu (đủ loại thẻ, lọc Cụm = Sao Mai + chip, cột Xong có "Xem thêm") | `/admin/tasks` | ĐÃ VẼ [`cong-viec/mobile`](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=52-2622) | ĐÃ VẼ [`cong-viec/desktop`](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=49-33) | Mobile: thanh tab cột + cột 319px (85vw), mép cột Đã giao thò ra |
| Đang kéo (DragOverlay, chỗ thả, cột đích tô; focus bàn phím) | `/admin/tasks` | ĐÃ VẼ [`cong-viec/dang-keo/mobile`](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=52-2988) | ĐÃ VẼ [`cong-viec/dang-keo/desktop`](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=49-646) | Desktop: thẻ #1 có vòng focus bàn phím; khung tối dưới cùng minh hoạ câu đọc `aria-live` (sr-only, không hiển thị thật) |
| Sheet tạo / sửa việc (lỗi dưới ô) | `/admin/tasks?taskId=` | ĐÃ VẼ [`cong-viec/sheet-sua/mobile`](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=56-3534) (toàn màn hình) | ĐÃ VẼ [`cong-viec/sheet-sua/desktop`](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=50-911) | Cùng component `TaskSheetForm`; mobile: Sheet `side="bottom"` cao 100%, header + footer dính, footer "Huỷ" / "Lưu thay đổi" chia đôi, "Xoá việc" bên dưới. Nút "Bỏ hạn" nằm cùng hàng nhãn "Hạn" |
| Hộp xác nhận xoá | `/admin/tasks?taskId=` | Dùng cùng hộp thoại, rộng hết màn hình trừ `px-4` | ĐÃ VẼ [`cong-viec/xoa/desktop`](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=50-1057) | "Xoá công việc này?" / "Không khôi phục được." – nút "Xoá việc" màu destructive |
| Hộp chọn người làm (rời cột Mới) | `/admin/tasks` | Dùng cùng hộp thoại | ĐÃ VẼ [`cong-viec/chon-nguoi-lam/desktop`](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=50-1587) | Danh sách radio, mỗi dòng 48px, chỉ nhân viên đang hoạt động của cụm |
| Hộp "Chuyển về Mới sẽ bỏ người làm. Tiếp tục?" | `/admin/tasks` | Dùng cùng hộp thoại | ĐÃ VẼ [`cong-viec/ve-moi/desktop`](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=50-1671) | – |
| Menu "⋯" (Chuyển sang… / Lên trên / Xuống dưới / Sửa / Xoá) | `/admin/tasks` | ĐÃ VẼ [`cong-viec/menu/mobile`](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=52-3392) và [`cong-viec/menu-xong/mobile`](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=52-3799) (cột Xong: không có Lên / Xuống) | DropdownMenu giống mobile | Component `TaskActionsMenu` |
| Sheet bộ lọc | `/admin/tasks?venueId&assigneeId&due` | ĐÃ VẼ [`cong-viec/bo-loc/mobile`](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=56-3624) | 3 `SelectField` trên thanh công cụ (đã vẽ trong `cong-viec/desktop`) | Sheet `side="bottom"` bo trên 16, tiêu đề "Bộ lọc", 3 `SelectField` (Cụm sân, Người làm, Hạn) xếp dọc, footer "Xoá lọc" (outline) + "Áp dụng" (default) |
| Trạng thái: rỗng / lọc rỗng / lỗi / skeleton (+ cảnh báo giới hạn, toast lỗi lưu) | `/admin/tasks` | ĐÃ VẼ [`cong-viec/rong/mobile`](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=56-3699), [`cong-viec/loi/mobile`](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=56-3783), [`cong-viec/tai/mobile`](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=56-3829) | ĐÃ VẼ [`cong-viec/trang-thai/desktop`](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=51-2540) | Mobile: 1 cột dưới thanh tab; lỗi ẩn thanh tab; rỗng do lọc dùng cùng ô rỗng như desktop |

Thành phần dùng chung của chức năng nằm trong Section [`Thành phần (tasks)`](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=48-2) cùng Page.

### Trạng thái (theo `cong-viec/trang-thai/desktop`)
- **Đang tải:** skeleton 4 cột × 2–3 thẻ (thẻ trắng viền, dòng 16px + avatar tròn 28 + 2 dòng 14px). Mobile: thanh tab skeleton + 1 cột.
- **Lỗi:** `Alert` destructive "Không tải được bảng công việc" / "Kiểm tra kết nối mạng rồi bấm Thử lại." + nút outline "Thử lại".
- **Rỗng toàn bảng:** mỗi cột một ô viền nét đứt, icon inbox, "Chưa có việc"; cột Mới thêm nút outline "Thêm việc".
- **Rỗng do lọc:** cột rỗng hiện icon search-x, "Không có việc khớp bộ lọc" + nút ghost "Xoá lọc".
- **Cảnh báo giới hạn** (`openTotal ≥ 480`): `Alert` warning "Còn N chỗ trước giới hạn 500".
- **Toast lỗi lưu:** "Không lưu được thay đổi, vui lòng thử lại" (icon destructive).

## Luồng tương tác
1. Bấm "Thêm việc" (thanh công cụ) hoặc "+" ở cột Mới → mở sheet tạo (máy tính: bên phải, rộng 480; điện thoại: toàn màn hình).
2. Chạm / Enter trên thẻ → sheet sửa, URL thêm `?taskId=`. Trong sheet bấm "Xoá việc" → hộp "Xoá công việc này? Không khôi phục được.".
3. Kéo thẻ (chuột; điện thoại nhấn giữ 0,25 s; bàn phím Space / Enter, mũi tên, Esc) → thả vào cột / vị trí; thả vào Xong luôn lên đầu cột. Khi kéo: thẻ gốc mờ 40 %, DragOverlay nghiêng −2° (mobile −3°) có bóng, cột đích nền `#EDEDED` + viền 2px `foreground`. Mobile: kéo tới mép phải → tự cuộn ngang sang cột kế.
4. Kéo thẻ chưa giao ra khỏi Mới → hộp chọn người làm (Huỷ → thẻ về chỗ cũ; "Giao và chuyển" → giao + chuyển). Kéo thẻ có người về Mới → hộp "Chuyển về Mới sẽ bỏ người làm. Tiếp tục?" (nút "Chuyển về Mới").
5. Nút "⋯" (nền `muted` khi menu mở) → menu "Chuyển sang…" (3 cột còn lại, vào đầu cột đích), "Lên trên", "Xuống dưới" (ẩn ở đầu / cuối cột, khi đang lọc, ở cột Xong), "Sửa", "Xoá" (đỏ).
6. Điện thoại: bấm tab cột → cuộn tới cột đó; nút "Lọc · N" (N = số bộ lọc đang bật) → sheet bộ lọc. Chip bộ lọc có nút × (vùng bấm 32px trong chip cao 36px) và nút "Xoá lọc".

## Thành phần tái sử dụng

| Thành phần | Dùng ở | Ghi chú cho frontend |
| --- | --- | --- |
| `Button`, `SelectField`, `Alert`, `Skeleton`, `SiteHeader/da-dang-nhap` (Page `venue-browse`, `booking`) | thanh công cụ, bộ lọc, sheet, trạng thái | shadcn có sẵn |
| `TaskCard` (mới) | 4 cột, DragOverlay | `article`; bo 12, viền `border`, padding 12; tiêu đề `label` 14 Medium tối đa 2 dòng (`line-clamp-2`); nút "⋯" 44 × 44 `aria-label="Tác vụ cho việc <tiêu đề>"`; gắn sân icon map-pin, gắn đơn icon receipt; hạn icon calendar |
| `TaskLabel` (mới: `overdue` / `due-soon` / `neutral`) | Quá hạn, Sắp đến hạn, Ngừng hoạt động, Đơn đã huỷ, Sân ngừng hoạt động | luôn có icon + chữ 12px Medium. overdue: nền `red-50` `#FEF2F2`, viền `red-200`, chữ `red-700` `#B91C1C`; due-soon: nền `orange-50`, viền `orange-200`, chữ `orange-800` `#9A3412`; neutral: nền `muted`, viền `border`, chữ `neutral-600` `#525252` (đều đạt AA) |
| `Avatar` (mới) | người làm, hộp chọn người làm | tròn 28px, chữ viết tắt 12px; `unassigned`: viền nét đứt `ring` + icon user, kèm chữ "Chưa giao" màu `muted-foreground` |
| `ColumnTab` (mới) | thanh tab cột trên điện thoại | `role="tab"`, cao 44px, tab chọn có gạch dưới 2px + số thẻ nền `primary` |
| `IconButton` (mới, `ghost` / `outline`) | "⋯", "+", "Làm mới", "Đóng" | 44 × 44, luôn có `aria-label` |
| `TaskSheetForm` (mới) | sheet tạo / sửa (desktop + mobile) | lỗi dưới ô: viền `destructive` 2px + icon + chữ 12px |
| `ConfirmDialog` (mới) | xoá, chuyển về Mới, chọn người làm | AlertDialog rộng 448, nút phải: Huỷ (outline) + hành động |
| `TaskActionsMenu` (mới) | menu "⋯" | rộng 240, mỗi mục 44px; property ẩn Lên trên / Xuống dưới |

## Ghi chú cho frontend
- Cột: nền `muted`, bo 12, padding 8, khoảng cách thẻ 8; đầu cột cao 44 (tiêu đề `h3` + số thẻ dạng pill viền). Máy tính: 4 cột chia đều, khoảng cách 16, lề trang 32.
- Điện thoại: thanh công cụ 2 hàng (h1 + "Làm mới"; "Lọc · N" + "Thêm việc" chia đôi), dòng chip, thanh tab dính, vùng cột cuộn ngang lề trái 16, khoảng cách cột 12.
- Câu đọc màn hình và câu lỗi lấy đúng theo design.md mục 2.14 / 4.2.
