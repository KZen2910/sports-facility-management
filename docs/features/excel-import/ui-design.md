# Thiết kế giao diện: Nhập sân con và bảng giá từ Excel

- **Slug:** `excel-import`
- **Trạng thái:** Nháp, chờ duyệt. Đã vẽ đủ 16/16 frame (8 trạng thái × 2 khổ) ngày 2026-12-08. **Dừng giữa chừng vì Figma MCP báo hết lượt gọi (gói Starter)** ở bước chụp kiểm tra cuối, nên còn 3 việc nhỏ chưa làm (xem mục "Việc còn lại")
- **Figma:** Section [`excel-import`](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=99-4933) trên Page `tasks`. Gói Starter chỉ cho 3 Page nên không tạo được Page `excel-import`. Làm giống `admin-dashboard` (phương án B chủ dự án đã chọn): Section đặt dưới các frame cũ (y = 7700), không sửa frame nào của `tasks` / `admin-dashboard`
- **Thiết kế kỹ thuật:** [design.md](design.md) mục 5, 5.1 · **Yêu cầu:** [requirements.md](requirements.md) (US-01..US-05, BR-11)

Dữ liệu mẫu trong frame: cụm "CLB Pickleball Sao Mai" (`venueId=7`), mở `06:00 – 23:00`, đang có "Sân 1", "Sân 2" (Pickleball). File mẫu `mau-nhap_clb-pickleball-sao-mai.xlsx · 48 KB`. Bản xem trước hết hạn lúc 10:30.

Khổ máy tính là **1280px** (giống `admin-dashboard`, `tasks`; khung admin giãn tới 1920px như ghi chú fix/admin-full-width). Dùng lại: biến `sfm-tokens`, text style (`h1/mobile`, `h1/desktop`, `h2`, `h3`, `body-sm`, `label`, `caption`), font Be Vietnam Pro, component `SiteHeader/da-dang-nhap`, `Button` (default / outline), `Alert` (destructive / neutral), `Skeleton`, icon `circle-alert`, `chevron-down`, `clock`.

## Màn hình

Một màn hình `/admin/import?venueId=<id>`, 8 trạng thái, mỗi trạng thái 2 frame.

| # | Trạng thái | Mobile 375 | Desktop 1280 | Nội dung chính |
| --- | --- | --- | --- | --- |
| C | Thành phần | [Thành phần (excel-import)](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=99-4934) | – | Xem "Thành phần tái sử dụng" |
| 1 | Chưa chọn file | [chua-chon-file/mobile](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=101-4959) | [chua-chon-file/desktop](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=101-5018) | Bước 1 "Tải file mẫu" (nút outline), bước 2 `UploadZone state=idle`, bước 3 là trạng thái rỗng: hướng dẫn 3 bước. Không có thanh xác nhận |
| 2 | Đang đọc | [dang-doc/mobile](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=101-5080) | [dang-doc/desktop](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=101-5142) | `UploadZone state=reading` ("Đang đọc file…", tên file, nút "Chọn file" mờ, `aria-busy="true"`); xem trước là skeleton gồm tóm tắt (3 ô) và 2 thẻ sân |
| 3 | Lỗi cấp file | [loi-file/mobile](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=101-5207) | [loi-file/desktop](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=101-5263) | Khung đỏ `role=alert`: "File không đúng mẫu, vui lòng tải file mẫu mới", tên file, nút "Chọn file khác". Không có bảng xem trước, không có thanh xác nhận |
| 4 | Có lỗi dòng (bộ lọc "Chỉ dòng lỗi") | [loi-dong/mobile](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=101-5322) | [loi-dong/desktop](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=101-5417) | `Alert destructive` "Có 5 dòng lỗi, chưa nhập được. Sửa trong Excel rồi tải lại file"; 6 lỗi trên 5 dòng (dòng 15 có 2 lỗi). Mobile: thẻ `RowErrorItem` nhóm theo sheet ("Sheet Sân con · 1 dòng", "Sheet Bảng giá · 4 dòng"). Desktop: bảng `Sheet \| Dòng \| Cột \| Lỗi`. `ConfirmBar mode=locked` |
| 5 | Sẵn sàng, có cảnh báo | [san-sang/mobile](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=102-5247) | [san-sang/desktop](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=102-5415) | Tóm tắt "Thêm 1 sân con · Thay bảng giá của 2 sân con (28 khung giá) · 1 sân con giữ nguyên" và 3 ô số (1 / 2 / 28), dòng "2 cảnh báo · vẫn xác nhận được". Thẻ Sân 1 (Thay bảng giá, cảnh báo 5 đơn sắp tới, **mở Thứ 2: khung Trước / Sau**), Sân 3 (Mới, cảnh báo "Sân 3 – Chủ nhật: Chưa có giá 21:00 – 23:00", đang thu gọn), Sân 2 (Không đổi). `ConfirmBar mode=ready` |
| 6 | Hộp thoại xác nhận | [hop-thoai-xac-nhan/mobile](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=102-5586) | [hop-thoai-xac-nhan/desktop](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=102-5763) | Frame 5 có thêm lớp phủ 50% và `AlertDialog` "Thêm 1 sân con và thay bảng giá của 2 sân con? Đơn đã đặt giữ nguyên giá." Desktop: "Huỷ" và "Xác nhận nhập" nằm bên phải. Mobile: 2 nút xếp dọc, "Xác nhận nhập" ở trên |
| 7 | Thành công | [thanh-cong/mobile](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=102-5943) | [thanh-cong/desktop](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=102-5998) | Khung xanh `role=status`: "Đã nhập: 1 sân con mới, bảng giá của 2 sân con", "28 khung giá đã được ghi.", link "Xem bảng giá" → `/admin/pricing?venueId=7`. Vùng tải lên trở về `idle` |
| 8 | Quản lý demo | [demo/mobile](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=102-6056) | [demo/desktop](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=102-6232) | Như frame 5, thêm `Alert neutral` "Bản demo: chỉ xem trước" / "Tài khoản demo chỉ xem trước được, không nhập dữ liệu" ở đầu bước 3. `ConfirmBar mode=demo`: nút "Xác nhận nhập" mờ, kèm icon khoá và chú thích "Bản demo: chỉ xem trước" (`aria-describedby`) |

### Trạng thái không vẽ frame riêng
- **Đang tải cụm** (đầu trang): skeleton cho tên cụm và giờ mở cửa (`Skeleton` 240×20, 180×16). Bước 1–2 vẫn hiện nhưng khoá.
- **Lỗi tải cụm:** `BlockError` (của admin-dashboard) "Không tải được cụm sân" + "Thử lại". **404:** "Không tìm thấy cụm sân" + link về `/admin/venues`. **Không có `venueId`:** `SelectField` "Cụm sân" (rộng 280 ở desktop, hết bề ngang ở mobile) đặt dưới `h1`, bước 1–3 ẩn tới khi chọn cụm. **Chưa có cụm nào:** ô rỗng viền nét đứt giống `admin-dashboard` ("Chưa có cụm sân" + nút "Thêm cụm sân").
- **Lỗi cấp file khác:** cùng khung đỏ ở frame 3, chỉ đổi câu theo `error.code` (design.md 3.7): "Chỉ nhận file .xlsx theo mẫu", "File quá lớn (tối đa 1 MB)", "File có quá nhiều dòng (tối đa 50 sân con, 2.000 khung giá)", "File không có dữ liệu để nhập", "Không đọc được file, vui lòng lưu lại bằng Excel rồi thử lại", "Bạn thao tác quá nhanh, vui lòng thử lại sau 15 phút", "Đang đọc một file khác, vui lòng chờ", "Máy chủ đang bận, vui lòng thử lại".
- **Không có thay đổi:** bước 3 hiện `Alert neutral` "File không có thay đổi nào so với dữ liệu hiện tại"; dùng `ConfirmBar mode=locked`, đổi chú thích thành chính câu đó.
- **Quá 500 lỗi:** cuối danh sách hoặc bảng có dòng `caption` muted "và N lỗi khác".
- **Đang ghi:** `ConfirmBar mode=busy` (đã có trong Thành phần): "Đang nhập…", 2 nút khoá, `aria-busy`. Nút "Xác nhận nhập" của hộp thoại cũng khoá.
- **409 `IMPORT_STALE` / 410:** bỏ bản xem trước, quay về frame 1 kèm `Toast` (của admin-dashboard) với câu theo mã.
- **503 / 500 / lỗi mạng khi xác nhận:** `Toast` "Máy chủ đang bận, vui lòng thử lại" hoặc "Không nhập được, vui lòng thử lại" kèm "Thử lại". Bản xem trước giữ nguyên. **Demo bấm xác nhận (403):** `Toast` "Tài khoản demo chỉ xem trước được, không nhập dữ liệu".
- **Sắp hết hạn (≤ 5 phút):** chú thích của `ConfirmBar mode=ready` đổi sang màu amber-800 (`#92400E`), vẫn dùng câu "Bản xem trước hết hạn lúc HH:mm".
- **Bộ lọc "Chỉ cảnh báo":** chỉ giữ các thẻ sân có `WarningLine`. Nếu không có cảnh báo nào thì hiện `BlockEmpty` "Không có cảnh báo".

## Luồng tương tác
1. Từ `/admin/pricing` (thanh công cụ; ở 375px thiết kế ghi nằm trong menu "…"; code giữ nút riêng dưới tiêu đề, lệch có chủ đích: chỉ có 1 nút nên không cần menu, `PageHeader` xuống dòng gọn, không vỡ bố cục) hoặc `/admin/venues/[id]` (cạnh "Thêm sân con"), bấm "Nhập từ Excel" → `/admin/import?venueId=<id>` (frame 1).
2. "Tải file mẫu" → tải `mau-nhap_<slug>.xlsx` (dùng `fetchXlsx` + `saveBlob`). Lỗi → `Toast` "Không tải được file mẫu, vui lòng thử lại" + "Thử lại".
3. "Chọn file" hoặc kéo thả vào `UploadZone` → kiểm sớm đuôi `.xlsx` và ≤ 1 MB → frame 2 → kết quả là frame 3, 4, 5, hoặc "không có thay đổi". Chọn file khác lúc đang đọc hoặc khi đã có xem trước thì huỷ request cũ và bỏ bản xem trước cũ.
4. Bộ lọc `FilterGroup` (`role="radiogroup"`): Tất cả / Chỉ dòng lỗi / Chỉ cảnh báo. Chỉ lọc ở client.
5. Thẻ sân: bấm "Xem 7 ngày" (`aria-expanded`) → hiện 7 `DayRow`; bấm một `DayRow` → mở khung giá của ngày đó. Thẻ Thay bảng giá có 2 cột **Trước (đang dùng) / Sau (theo file)**: cạnh nhau ở desktop, xếp dọc ở mobile. Thẻ Mới chỉ có cột Sau, khoảng thiếu giá hiện bằng `RuleRow kind=gap`. Thẻ Không đổi không mở được.
6. "Xác nhận nhập" → frame 6 → "Xác nhận nhập" trong hộp thoại → `ConfirmBar mode=busy` → frame 7. "Huỷ" đóng hộp thoại và trả focus về nút.
7. "Chọn file khác" (thanh dưới / khung lỗi) → mở hộp chọn file. Nếu đang có bản xem trước chưa xác nhận thì hỏi trước "Bạn chưa xác nhận nhập. Bỏ bản xem trước?" (`AlertDialog`, bố cục như frame 6). Link "← Bảng giá" cũng hỏi như vậy.
8. Frame 7: "Xem bảng giá" → `/admin/pricing?venueId=7`.

## Thành phần tái sử dụng

Nằm trong frame [`Thành phần (excel-import)`](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=99-4934).

| Thành phần | Dùng ở | Ghi chú cho frontend |
| --- | --- | --- |
| `UploadZone` (`state=idle / reading`) → `upload-zone.tsx` | Bước 2 | Viền nét đứt `ring` 1.5px (6/4), bo 12, padding 24/16, căn giữa, cách 8. Icon upload 32 muted, "Kéo thả file .xlsx vào đây" (`label`), "hoặc", `Button` "Chọn file" (là `<label htmlFor>` của `<input type="file" accept=".xlsx">` ẩn bằng `sr-only`), gợi ý "Chỉ nhận file .xlsx theo mẫu · tối đa 1 MB" (`caption` muted). `reading`: nền `muted`, icon loader quay, tên file, nút mờ 50% + `disabled`. Khi kéo file vào: viền `primary`, nền `muted` |
| `FilterGroup` (`selected=all / errors / warnings`) | Bước 3 | Nền `muted`, bo 10, padding 4; 3 ô chia đều, cao 40 (cả nhóm cao 48). Ô được chọn có nền trắng, bóng nhẹ, chữ `fg`; ô khác chữ muted. Chữ 13 Medium để vừa 311px. Desktop rộng 400. `role="radiogroup"`, mỗi ô là `role="radio"`, đi bằng phím mũi tên |
| `RowErrorItem` (thuộc tính `Vị trí`, `Lỗi`) → `row-error-list.tsx` | Lỗi dòng, mobile | Dòng 1: "Bảng giá · Dòng 12 · Giá mỗi giờ" (`label`, red-700 `#B91C1C`). Dòng 2: câu lỗi (`body-sm`). Padding 12/0, viền dưới `border`. Desktop dùng bảng 4 cột (Sheet 96 muted · Dòng 64 · Cột 120 · Lỗi FILL), đầu bảng nền `muted`, khung bo 8 |
| `ImportBadge` (`tone=new / replace / unchanged`) | Đầu thẻ sân | "Mới" nền `#DCFCE7` chữ `#166534`; "Thay bảng giá" nền `#DBEAFE` chữ `#1E40AF`; "Không đổi" nền `muted` chữ muted. Bo tròn, padding 2/8, `caption` |
| `PreviewCourtCard` (dựng trong frame, không phải component) → `preview-court-card.tsx` | Sẵn sàng / demo | Viền `border`, bo 12, padding 16, cách 12. Đầu thẻ: tên (`h3`) + `ImportBadge`; meta (`body-sm` muted) "Pickleball · thay 21 khung bằng 14 khung" / "mới, 14 khung" / "không có dòng trong sheet Bảng giá, giữ nguyên bảng giá"; các `WarningLine`; khối 7 ngày; nút "Xem 7 ngày" / "Thu gọn" (cao 44, chevron) |
| `WarningLine` (thuộc tính `Cảnh báo`) | Thẻ sân | Nền `#FFFBEB`, viền `#FDE68A`, bo 8, padding 8/12; icon triangle-alert `#B45309` 16 + `body-sm` `#92400E` |
| `DayRow` (thuộc tính `Thứ`, `Tóm tắt`) | Khối 7 ngày | Cao 44, viền trên `border`; thứ rộng 72 (`label`) · "Trước 3 khung · Sau 2 khung" (Thay bảng giá) hoặc "2 khung · 200.000 ₫ – 300.000 ₫" (Mới) · chevron. Là `button` có `aria-expanded` |
| `RuleRow` (`kind=rule / gap`) | Khung giá trong ngày | Cao 36, bo 6, padding 0/12. `rule`: nền `muted`, "06:00 – 17:00" trái, "200.000 ₫" phải (`label`). `gap`: nền `#FFFBEB`, chữ `#92400E`, "21:00 – 23:00" + "Chưa có giá". `24:00` hiện nguyên văn |
| `ConfirmBar` (`mode=ready / locked / demo / busy`) → `confirm-bar.tsx` | Lỗi dòng, sẵn sàng, demo | Mobile: `fixed` đáy màn hình, nền trắng, viền trên, bóng hướng lên, padding 12/16 + `env(safe-area-inset-bottom)`; nội dung trang chừa padding dưới bằng chiều cao thanh. Desktop: `sticky bottom-4` cuối cột phải, bo 12. Một dòng chú thích (`caption` + icon 16) và 2 nút cao 44 chia đều: "Chọn file khác" (outline), "Xác nhận nhập" (default; khoá thì mờ 50% + `aria-disabled`). Chú thích: `ready` "Bản xem trước hết hạn lúc 10:30" (icon clock), `locked` "Sửa lỗi trong Excel rồi chọn file khác" (red-700), `demo` "Bản demo: chỉ xem trước" (icon lock), `busy` "Đang nhập…" |
| Icon mới: `upload`, `file-spreadsheet`, `loader`, `circle-check`, `download`, `arrow-left`, `info`, `triangle-alert`, `lock` | | Lấy từ lucide-react, code không dùng SVG trong Figma |
| Có sẵn: `SiteHeader/da-dang-nhap`, `Button`, `Alert`, `Skeleton`; `BlockError`, `BlockEmpty`, `Toast` (admin-dashboard) | | shadcn có sẵn |

## Ghi chú cho frontend
- **Bố cục desktop (≥ 1024px):** header 56; `main` padding 32, cách 24. Đầu trang gồm link "← Bảng giá" (`label` muted, cao 32), `h1` 36/44, dòng "CLB Pickleball Sao Mai · Mở cửa 06:00 – 23:00" (`body-sm` muted). Thân trang có 2 cột cách 24: cột trái rộng 400 chứa thẻ Bước 1 và Bước 2; cột phải co giãn chứa thẻ Bước 3 và `ConfirmBar`. Thẻ có viền `border`, bo 12, padding 24, cách 12, tiêu đề `h3` (trong code là `h2`).
- **Mobile 375:** padding 16, cách 16, mọi thẻ xếp dọc (Bước 1 → 2 → 3), padding thẻ 16, nút "Tải file mẫu" rộng hết thẻ. Không cuộn ngang trang (AC-02.5): lỗi dòng hiện dạng thẻ, không hiện bảng.
- **Tóm tắt** (`preview-summary.tsx`): nền `muted`, bo 12, padding 16. Câu tóm tắt (`label`), rồi 3 ô (nền trắng, bo 8, padding 12; nhãn `caption` muted, số `h2`): "Sân con thêm mới", "Sân bị thay bảng giá", "Khung giá sẽ ghi". Thêm dòng "N cảnh báo · vẫn xác nhận được" (amber-800) khi có cảnh báo.
- Tiền chỉ qua `formatVnd` (`200.000 ₫`); giờ dạng `HH:mm` 24h, hiện đúng `24:00`.
- Vùng bấm ≥ 44px: "Tải file mẫu", "Chọn file", 2 nút ở thanh dưới, "Xem 7 ngày", `DayRow`, link "← Bảng giá" (cao 32, cộng padding cho đủ 44 khi code).
- Màu cảnh báo / lỗi / thành công dùng thang Tailwind: amber-50/200/700/800, red-50/200/700/900, green-50/200/700/800, blue-100/800 (badge "Thay bảng giá"). `sfm-tokens` không có các màu này nên Figma ghi mã hex.

## Việc còn lại (vì Figma hết lượt, 2026-12-08)
1. **Chưa chụp kiểm tra frame 5–8** (san-sang, hop-thoai-xac-nhan, thanh-cong, demo). Frame 1–4 và frame Thành phần đã chụp, hiển thị đúng. Frame 5–8 dựng bằng cùng hàm dựng, script chạy không lỗi, nhưng chưa nhìn bằng mắt.
2. **Section `excel-import` chưa nới cho vừa nội dung.** Section đang là 3000 × 1200; các frame nằm ở x 900 – 11 940, y 80 – 4 600 (desktop ở hàng trên, mobile ở hàng dưới từ y 2 300) nên tràn ra ngoài khung Section. Frame vẫn là con của Section, chỉ cần nới khung ra khoảng 12 100 × 4 700.
3. **Hộp thoại (frame 6) có thêm một câu phụ** "Thay bảng giá 7 ngày của Sân 1 và Sân 3. Sân 2 không đổi." dưới câu chính trong requirements. Chủ dự án quyết giữ hay xoá; frontend chỉ làm câu chính nếu chưa có quyết định.
