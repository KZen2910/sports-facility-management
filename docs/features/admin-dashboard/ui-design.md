# Thiết kế giao diện: Trang tổng quan admin

- **Slug:** `admin-dashboard`
- **Trạng thái:** Đã duyệt (2026-11-26) – 9/9 frame ĐÃ VẼ và đã chụp kiểm tra (2026-11-26). Lần vẽ đầu dừng sau 3 frame vì hết lượt Figma MCP; chủ dự án đổi tài khoản Figma rồi vẽ tiếp 6 frame còn lại cùng ngày
- **Figma:** Section [`admin-dashboard`](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=65-3967) trên Page `tasks` (phương án B chủ dự án chọn: file đã đủ 3 Page của gói Starter). Section nằm dưới các frame Kanban (y = 3000), không sửa frame nào của `tasks`
- **Thiết kế kỹ thuật:** [design.md](design.md) (mục 4.1 – 4.4)

Dữ liệu mẫu trong frame: hôm nay Thứ Năm 26/11/2026, "Cập nhật lúc 10:00" (giờ VN). Quản lý đang đăng nhập: "Quản lý Demo". Cụm: Ánh Dương, Bình Minh, Sao Mai, Hoà Bình (ngừng hoạt động).

Khổ máy tính là **1280px** (giống Page `booking`, `tasks`, đúng design.md mục 4.4), không phải 1440. Design system dùng lại: biến `sfm-tokens`, text style (`h1/desktop` 36/44 Bold, `h1/mobile` 24/32, `h3` 16/24 SemiBold, `body-sm`, `label`, `caption`), font Be Vietnam Pro, component `SiteHeader/da-dang-nhap`, `SelectField`, `Button`, `Alert`, `Skeleton`, `IconButton`, `TaskLabel` (neutral, cho nhãn "Ngừng hoạt động"), bộ icon của Section `Thành phần (tasks)`.

> **Ghi chú (2026-11-26, fix/admin-full-width):** code không còn chặn khu quản trị ở 1280px. Khung admin giãn hết màn tới 1920px (menu trái bám mép, nội dung giãn phần còn lại); frame desktop 1280 vẫn là bản tham chiếu bố cục và chi tiết, chỉ khác bề ngang. Chi tiết: `docs/features/admin-dashboard/design.md` mục 11.2.

## Màn hình

| # | Frame | Đường dẫn | Khổ | Trạng thái | Ghi chú |
| --- | --- | --- | --- | --- | --- |
| C | [`Thành phần (admin-dashboard)`](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=65-4069) | – | – | ĐÃ VẼ, đã chụp kiểm tra | Xem mục "Thành phần tái sử dụng" |
| 1 | [`tong-quan/desktop`](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=66-4295) | `/admin` | Desktop 1280 | ĐÃ VẼ, đã chụp kiểm tra (chụp lại sau khi sửa lưới 2 cột) | Tất cả cụm sân; 3 thẻ: tăng (Hôm nay ▲ 12%), giảm (Tuần này ▼ 5%), "Kỳ trước chưa có doanh thu" (Tháng này); biểu đồ 16 cột 06:00 – 21:00 có 6 cột "Vắng"; Việc quá hạn 3; 5 đơn sắp diễn ra; Truy cập nhanh 7 link |
| 2 | [`tong-quan/loc-cum-bang/desktop`](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=66-4662) | `/admin?venueId=3&range=30` | Desktop 1280 | ĐÃ VẼ, đã chụp kiểm tra | Ô "Cụm sân" đang mở (listbox, mục "Cụm Sao Mai" được chọn có dấu ✓, "Cụm Hoà Bình" có nhãn "Ngừng hoạt động"); Khoảng "30 ngày gần nhất"; thẻ "▲ dưới 1% so với tháng trước"; bảng thay thế đang mở (nút "Ẩn bảng"), 16 dòng `Khung giờ \| Đã đặt (giờ) \| Sức chứa (giờ) \| Tỷ lệ` |
| 3 | [`tong-quan/dang-tai/desktop`](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=70-4556) | `/admin` | Desktop 1280 | ĐÃ VẼ, đã chụp kiểm tra | Skeleton từng khối, nút "Làm mới" khoá (dùng `RefreshButton state=disabled`) |
| 4 | [`tong-quan/loi-rong/desktop`](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=70-4741) | `/admin` | Desktop 1280 | ĐÃ VẼ, đã chụp kiểm tra | Khối lấp đầy lỗi (`BlockError`), doanh thu `0 ₫` / "0 đơn" / "Không đổi", Hôm nay 4 số 0, "Không còn đơn nào sắp diễn ra hôm nay" (`BlockEmpty`), `OverdueCard state=none` |
| 5 | [`tong-quan/mobile`](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=71-4846) | `/admin` | Mobile 375 | ĐÃ VẼ, đã chụp kiểm tra | Thẻ xếp dọc, lấp đầy dạng thanh ngang (`OccupancyRow`), truy cập nhanh 2 cột |
| 6 | [`tong-quan/dang-tai/mobile`](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=71-5064) | `/admin` | Mobile 375 | ĐÃ VẼ, đã chụp kiểm tra | Skeleton |
| 7 | [`tong-quan/rong-loi/mobile`](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=71-5240) | `/admin?venueId=999` | Mobile 375 | ĐÃ VẼ, đã chụp kiểm tra | Toast "Không tìm thấy cụm sân, đang hiện tất cả", lỗi khối doanh thu, "Chưa có sân con đang hoạt động" + link "Quản lý cụm sân" |
| 8 | [`tong-quan/chua-co-cum/mobile`](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=71-5284) | `/admin` | Mobile 375 | ĐÃ VẼ, đã chụp kiểm tra | Trạng thái toàn trang "Chưa có cụm sân" + nút "Thêm cụm sân" → `/admin/venues` |

Frame 7 ghép nhiều trạng thái trong một màn hình chỉ để minh hoạ: lỗi khối doanh thu, Hôm nay toàn số 0, Sắp diễn ra rỗng, Lấp đầy "Chưa có sân con đang hoạt động" + link "Quản lý cụm sân", và toast dính đáy viewport 812. Frame 8 cố định cao 812.

### Bố cục (theo frame 1, 2)
- **Desktop 1280:** header `SiteHeader/da-dang-nhap` 56px; `main` padding 32, khoảng cách khối 24.
  - Đầu trang: trái `h1` "Tổng quan" (36/44 Bold) + dưới là `SelectField` "Cụm sân" rộng 280; phải "Cập nhật lúc 10:00" (`body-sm` muted) + `RefreshButton` (outline, cao 44, icon + "Làm mới").
  - Hàng 1: 3 `RevenueCard` chia đều, cách 16.
  - Hàng 2: thẻ Lấp đầy rộng 800 | cột phải 400: thẻ Hôm nay (lưới 2 × 2 `StatTile`) + `OverdueCard`.
  - Hàng 3: thẻ Sắp diễn ra rộng 800 | thẻ Truy cập nhanh 400 (lưới 2 cột `QuickLink` cao 44).
  - Thẻ khối: nền `background`, viền `border`, bo 12, padding 24, khoảng cách 16; tiêu đề `h3` (trong code là `h2` của khối).
- **Mobile 375 (frame 5 – 8):** padding 16, khoảng cách 16. Đầu trang: hàng `h1` (24/32) + `IconButton` outline icon refresh (`aria-label="Làm mới số liệu"`), dòng "Cập nhật lúc 10:00", `SelectField` rộng hết. Thứ tự: 3 `RevenueCard` xếp dọc → `OverdueCard` → Hôm nay (2 × 2) → Sắp diễn ra → Lấp đầy (`OccupancyRow` thanh ngang, mỗi dòng một khung giờ) → Truy cập nhanh (2 cột). Thẻ padding 16.

### Trạng thái (frame 3, 4, 6, 7, 8)
- **Đang tải:** mỗi khối giữ khung thẻ, tiêu đề tĩnh vẫn hiện; nội dung bằng `Skeleton`: thẻ doanh thu 5 dòng (80×20, 200×36, 60×16, 180×16, 240×12); biểu đồ 16 thanh skeleton rộng 24 cao khác nhau (đáy thẳng hàng, cao 224); Hôm nay 4 ô 68px; Việc quá hạn 1 khối cao 72; Sắp diễn ra 5 dòng cao 56 (104×16 + 180×16 / 120×14). "Cập nhật lúc" thay bằng skeleton 140×16; nút "Làm mới" `state=disabled` (mờ 50%). Truy cập nhanh tĩnh, không skeleton. Mobile: cùng skeleton, biểu đồ thành 16 dòng skeleton cao 16.
- **Lỗi một khối:** thân thẻ thay bằng `BlockError` (Alert destructive + nút outline "Thử lại"); tiêu đề thẻ và ô "Khoảng" vẫn hiện. Câu: "Không tải được số liệu doanh thu" / "Không tải được số đơn hôm nay" / "Không tải được tỷ lệ lấp đầy" / "Không tải được việc quá hạn", mô tả "Kiểm tra kết nối mạng rồi bấm Thử lại.". Lỗi doanh thu: một `BlockError` thay cả hàng 3 thẻ.
- **Rỗng:** doanh thu `0 ₫` / "0 đơn" / "Không đổi" (kiểu `no-prev`); Hôm nay 4 số 0; Sắp diễn ra `BlockEmpty` "Không còn đơn nào sắp diễn ra hôm nay"; Lấp đầy: đủ cột 0% + dòng "Chưa có đơn nào trong khoảng này" dưới biểu đồ, hoặc `BlockEmpty` "Chưa có sân con đang hoạt động" + link "Quản lý cụm sân" (`/admin/venues`); Việc quá hạn `OverdueCard state=none`.
- **Chưa có cụm sân (toàn trang):** dưới đầu trang (chỉ `h1`, không ô cụm / nút làm mới), một ô rỗng viền nét đứt bo 12: icon inbox, "Chưa có cụm sân" (`h3`), câu hướng dẫn "Thêm cụm sân đầu tiên để bắt đầu nhận đặt sân và xem số liệu.", nút `Button default` "Thêm cụm sân" → `/admin/venues`.
- **Cụm không tồn tại:** `Toast` "Không tìm thấy cụm sân, đang hiện tất cả" (mobile: đáy màn hình, rộng 343; desktop: góc dưới phải), ô cụm về "Tất cả cụm sân".
- **Đổi khoảng 7 ↔ 30:** khối lấp đầy mờ (opacity 0.6) + `aria-busy`, không nháy skeleton.

## Luồng tương tác
1. Ô "Cụm sân" (`SelectField`) → listbox (frame 2): "Tất cả cụm sân", cụm đang hoạt động A→Z, rồi cụm ngừng có nhãn `TaskLabel neutral` "Ngừng hoạt động"; mục đang chọn nền `muted` + icon check. Chọn → URL `?venueId=`, tải lại doanh thu, hôm nay, sắp diễn ra, lấp đầy (không tải lại việc quá hạn).
2. Ô "Khoảng" (7 / 30 ngày gần nhất) trong thẻ Lấp đầy → `?range=30`, chỉ tải lại khối lấp đầy.
3. "Làm mới" → tải lại mọi khối, nút khoá (`RefreshButton state=disabled`) tới khi xong; "Cập nhật lúc HH:mm" theo `meta.serverTime`.
4. "Xem dạng bảng" (`aria-expanded=false`, icon chevron xuống) → mở bảng dưới biểu đồ, chữ thành "Ẩn bảng" (`aria-expanded=true`, chevron lên).
5. Bấm một dòng Sắp diễn ra → `/admin/bookings?bookingId=<id>`; "Xem tất cả" → `/admin/bookings?from=<hôm nay>&to=<hôm nay>[&venueId=]`.
6. Bấm cả thẻ Việc quá hạn ("Xem việc →") → `/admin/tasks?due=overdue`.
7. Truy cập nhanh: 7 link → Đơn đặt sân, Lịch tổng, Công việc, Cụm sân, Bảng giá, Nhân viên, Khách hàng.

## Thành phần tái sử dụng

Nằm trong frame [`Thành phần (admin-dashboard)`](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=65-4069) của Section.

| Thành phần | Dùng ở | Ghi chú cho frontend |
| --- | --- | --- |
| `RevenueCard` (`compare=up / down / under-1 / no-prev`) | 3 thẻ doanh thu | Thuộc tính Title, Period, Amount, Count; lớp `Compare` đổi chữ trực tiếp. Bo 12, padding 20, khoảng cách 4. Tiêu đề `h3` + kỳ `caption` muted (phải); số tiền 28/36 Bold; "n đơn" `body-sm` muted; dòng so sánh `label` 14 Medium: tăng `#15803D` (green-700) "▲ …", giảm `#B91C1C` (red-700) "▼ …", dưới 1% green "▲ dưới 1% …", kỳ trước 0 / "Không đổi" màu `muted-foreground`; ghi chú "Tạm tính theo ngày chơi, gồm đơn chưa diễn ra" `caption` Regular muted |
| `OccupancyColumn` (`state=normal / low / closed`) | biểu đồ ≥ 1024px | Cột rộng 40 (trong lưới FILL), cao 224, đáy thẳng hàng; trên: "75%" `caption`; thanh rộng 24 bo 4, cao = tỷ lệ × 1,8px (100% = 180); dưới: "18:00" `caption` muted. normal: `slot/booked` `#404040`; low (< 30%): `#D97706` (amber-600, ≥ 3:1 với nền trắng), chữ % `#92400E` (amber-800), "Vắng" `sr-only`; closed: chữ "Đóng cửa" thay thanh |
| `OccupancyRow` (`state=normal / low / closed`) | biểu đồ < 1024px (thanh ngang) | Hàng cao tối thiểu 24: giờ rộng 40 · track nền `muted` cao 16 bo 4 (thanh = tỷ lệ % chiều rộng track) · chữ phải rộng 64 "75%" / "24% Vắng" (amber-800) / "–" khi "Đóng cửa" |
| `StatTile` | khối Hôm nay | Nền `muted`, bo 8, padding 12; nhãn `body-sm` muted, số 24/32 Bold. Lưới 2 cột cách 8 |
| `UpcomingRow` | Sắp diễn ra | Là `Link`, cao tối thiểu 56, padding 8/12; giờ "18:00 – 19:30" 14 SemiBold rộng 104 · cụm – sân `label` · tên khách `body-sm` muted · icon arrow-right muted. Ngăn cách bằng đường 1px `border` |
| `OverdueCard` (`state=has / none`) | Việc quá hạn | has: nền `#FEF2F2`, viền `#FECACA`, chữ + icon circle-alert `#B91C1C`, "Việc quá hạn" + số 24/32 Bold + "Xem việc →"; none: nền trắng, viền `border`, icon check + "Không có việc quá hạn" muted. Cao tối thiểu 72, cả thẻ là link |
| `QuickLink` | Truy cập nhanh | Cao 44, viền `border`, bo 8, icon 16 (`aria-hidden`) + chữ `label`; thuộc tính Label + Icon (swap). Icon Figma chỉ minh hoạ, code lấy icon từ `ADMIN_NAV` |
| `RefreshButton` (`state=default / disabled`) | đầu trang desktop | Outline cao 44, icon refresh + "Làm mới", `aria-label="Làm mới số liệu"`. Mobile dùng `IconButton variant=outline` với icon refresh |
| `BlockError` | lỗi từng khối | `Alert tone=destructive` (FILL) + `Button outline` "Thử lại" |
| `BlockEmpty` | rỗng từng khối | Viền nét đứt `ring`, bo 8, icon inbox muted + câu `body-sm` muted căn giữa |
| `Toast` | cụm không tồn tại | Nền trắng, viền, bo 8, bóng 0 4 16 / 12%, icon circle-alert + `label` |
| Có sẵn: `SiteHeader/da-dang-nhap`, `SelectField`, `Button`, `Alert`, `Skeleton`, `IconButton`, `TaskLabel` | | shadcn có sẵn |

## Ghi chú cho frontend
- Tiền chỉ qua `formatVnd` (`4.350.000 ₫`), giờ `formatTime` 24h giờ VN, ngày `dd/MM/yyyy`; kỳ tuần "23/11 – 29/11", tháng "11/2026".
- Biểu đồ: `<figure>` + `<figcaption>` "Tỷ lệ lấp đầy theo khung giờ, 7 ngày gần nhất (20/11 – 26/11)" (dòng `caption` muted dưới biểu đồ); chú thích "■ Vắng (dưới 30%)" trái, nút "Xem dạng bảng" phải (outline cao 44).
- Bảng thay thế: viền `border` bo 8; dòng `<caption>` trên cùng; đầu bảng nền `muted` chữ Medium muted; dòng cao 40, số căn phải, giờ có 1 chữ số thập phân kiểu vi-VN ("73,8"); tỷ lệ < 30% thêm "(Vắng)" màu amber-800.
- Vùng bấm ≥ 44px: nút làm mới, ô chọn, "Xem tất cả", "Xem dạng bảng", Truy cập nhanh; dòng sắp diễn ra ≥ 56.
- Màu biểu đồ: design.md 4.2 nói dùng token `--chart-1`, `--chart-4` của shadcn. Figma dùng `#404040` (thường) và `#D97706` (vắng); đề nghị gán `--chart-1` = neutral-700, `--chart-4` = amber-600 (chờ chủ dự án chốt).
