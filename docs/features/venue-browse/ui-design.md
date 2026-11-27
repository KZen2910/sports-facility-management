# Thiết kế giao diện: Trang chủ, tìm sân, chi tiết cụm sân

- **Slug:** `venue-browse`
- **Trạng thái:** Đã duyệt (2026-11-11)
- **Figma Page:** [venue-browse](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=4-2)
- **Thiết kế kỹ thuật:** [design.md](design.md) (mục 4.2, 4.4)

## Màn hình

| Màn hình | Đường dẫn | Mobile 375px | Desktop 1440px | Đang tải / Lỗi / Rỗng |
| --- | --- | --- | --- | --- |
| Trang chủ | `/` | [trang-chu/mobile](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=6-20) | [trang-chu/desktop](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=6-314) | [trang-chu/trang-thai](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=9-1127): tải = skeleton thẻ (1 / 2 / 3 thẻ theo cỡ màn hình); lỗi = "Không tải được cụm sân nổi bật" + "Thử lại" (`router.refresh()`); rỗng = "Chưa có cụm sân nào nhận đặt" (ẩn lưới và link "Xem tất cả") |
| Chi tiết cụm sân | `/venues/[slug]` | [chi-tiet-cum-san/mobile](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=8-367) | [chi-tiet-cum-san/desktop](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=8-828) | [chi-tiet-cum-san/trang-thai](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=9-1162): tải = skeleton dải ngày + tab + lưới 4 × 6; đổi ngày = lưới cũ mờ 50% + spinner cạnh "Lịch sân"; lỗi = "Không tải được lịch sân" + "Thử lại" (`refetch`); API 404 = "Cụm sân không còn nhận đặt"; không sân con = "Cụm sân tạm thời chưa có sân nhận đặt" (ẩn lưới và bảng giá); hết giờ trống = dòng "Ngày này đã hết giờ trống, hãy chọn ngày khác" trên lưới |
| 404 cụm sân | `/venues/[slug]` (not-found) | [chi-tiet-cum-san/404/mobile](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=9-1283) | Dùng bố cục mobile, căn giữa trong `max-w-md` | – |

> **Ghi chú (2026-11-27, fix/admin-full-width) – code khác Figma về bề ngang:** frame desktop 1440 vẽ nội dung trong khung 1024px (`max-w-5xl`). Code nới khung trang công khai (header, footer, nội dung) lên **1280px** (`max-w-7xl`, lề `px-4 lg:px-8`, hằng `PUBLIC_CONTAINER_CLASS` trong `web/src/components/layout/site-width.ts`); nền hero trang chủ vẫn trải hết màn. Chỉ đổi bố cục, không đổi màu, font, component:
> - Trang chủ: thẻ "Cụm sân nổi bật" vẫn 3 cột (rộng hơn, ~395px), thẻ môn 3 cột.
> - `/venues`: lưới kết quả thêm cột thứ 4 từ 1280px (thẻ ~226px); 1024–1279px vẫn 3 cột; skeleton 8 thẻ từ 1280px.
> - `/venues/[slug]`: bảng sân × giờ hiện nhiều cột giờ hơn (khung bảng rộng theo khung trang); dải 14 ngày không còn kín hàng mà canh trái; mô tả cụm sân giới hạn `max-w-prose`.
> - Mobile 375px giữ như Figma.

Thành phần dùng chung nằm trong section [Thành phần (dùng chung)](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=4-24). Dữ liệu mẫu: hôm nay là T2 09/11/2026, bây giờ 14:10.

## Bố cục

**Trang chủ**
1. `SiteHeader` có sẵn.
2. Hero nền `muted`: `h1` "Đặt sân thể thao online, xem giờ trống ngay" (24px mobile / 36px desktop), mô tả, thẻ `SearchForm` nền trắng có viền và bóng nhẹ. Mobile: Môn, Ngày, Giờ, nút "Tìm sân" xếp dọc, nút rộng hết hàng. Desktop: 1 hàng, 3 ô chọn chia đều + nút rộng 160px, căn đáy.
3. "Cụm sân nổi bật" (`h2`): mobile 1 cột (6 thẻ) + nút outline "Xem tất cả cụm sân" ở cuối; desktop lưới 3 cột × 2 hàng, link "Xem tất cả cụm sân →" bên phải tiêu đề.
4. "Các môn có thể đặt": 3 thẻ (icon lucide `Goal` / `Volleyball` / `Dumbbell`, tên, mô tả, "Xem sân <môn> →"). Cả thẻ là link `/venues?sport=<id>`.
5. `SiteFooter`.

**Chi tiết cụm sân**
1. Breadcrumb "Trang chủ › Tìm sân › <Tên>"; mobile: tên cụm cắt bằng `…` (truncate) nếu dài.
2. `article`: ảnh minh hoạ 16:9 (mobile rộng hết hàng; desktop cột trái 440px, thông tin bên phải), `h1`, địa chỉ (icon `MapPin`), "Mở cửa 06:00 – 23:00" (icon `Clock`), nhãn môn (`Badge`), "Giá từ 100.000 ₫/giờ", mô tả `whitespace-pre-line`.
3. "Lịch sân": dải 14 ngày (`DateChip`, ô 64 × 56, ngày đầu ghi "Hôm nay"; desktop vừa đủ 14 ô trong 1024px, mobile cuộn ngang trong dải) → (mobile) `Tabs` sân con "Sân 1 · Pickleball" → chú giải → lưới 4 cột ô 30 phút (ô ≈ 80 × 52) → chú thích "Lịch cập nhật lúc 14:10…".
   Desktop: thay tab + lưới bằng bảng: cột tên sân 168px `sticky left-0` (tên + môn; sân đang chọn nền `muted`, chữ "Đang xem giá"), hàng tiêu đề giờ, ô 76 × 44 cách nhau 4px, cuộn ngang trong khung có viền bo 12px.
4. "Bảng giá · Sân 1 · Pickleball": thẻ có viền, mỗi nhóm ngày một khối ("Thứ 2 – Thứ 6": "06:00 – 17:00 … 120.000 ₫/giờ"); mobile xếp dọc có đường kẻ, desktop chia cột ngang.

## Bốn trạng thái ô giờ (không chỉ dựa vào màu)

| Trạng thái | Nền / viền | Chữ + biểu tượng | Phần tử |
| --- | --- | --- | --- |
| Trống | `slot/available-bg` #ECFDF5 (emerald-50), viền 1.5px `slot/available-border` #047857 (emerald-700) | giờ đậm + `Check` "Trống", chữ `slot/available-fg` #065F46 (emerald-800, tương phản ≈ 7:1 trên nền) | `Link` tới `/booking/new?courtId&date&start`, `prefetch={false}` |
| Đã đặt | `slot/booked` #404040 | chữ trắng + `Lock` "Đã đặt" (tương phản ≈ 10:1) | `span aria-disabled` |
| Nghỉ (không nhận đặt) | `muted` + sọc chéo #D4D4D4, viền `border` | #525252 + `Ban` "Nghỉ" (11px); chú giải ghi "Nghỉ – không nhận đặt"; tên đọc thêm "không nhận đặt" | `span aria-disabled` |
| Đã qua | trắng, viền `border` (không làm mờ) | chữ và `History` màu `muted-foreground` #737373 (tương phản 4.7:1), "Đã qua" | `span aria-disabled` |

Tên đọc của ô theo design.md: chữ hiển thị + chữ `sr-only`, ví dụ "18:00 Trống, Sân 1" (không `aria-label` – WCAG 2.5.3, 2026-11-27). Chỉ ô Trống nhận focus: `focus-visible` = ring 2px `ring`, hover = nền emerald-100.

## Luồng tương tác
1. Trang chủ: chọn Môn / Ngày / Giờ → "Tìm sân" → `/venues?…` (`buildVenueSearch`).
2. Bấm thẻ cụm sân → `/venues/<slug>`; bấm "Xem tất cả cụm sân" → `/venues`; bấm thẻ môn → `/venues?sport=<id>`.
3. Chi tiết: bấm ngày → đổi lưới, cập nhật `?date=` bằng `replaceState`; ← → chuyển ngày khi focus trong dải.
4. Mobile: bấm tab sân con → đổi lưới và bảng giá. Desktop: bấm tên sân ở cột trái → đổi bảng giá (hàng được tô `muted`).
5. Bấm ô Trống → `/booking/new?courtId=<id>&date=<yyyy-MM-dd>&start=<HH:mm>` (chưa đăng nhập thì trang đặt sân tự chuyển tới đăng nhập).
6. Breadcrumb "Trang chủ" → `/`, "Tìm sân" → `/venues`. Trang 404: "Xem các cụm sân khác" → `/venues`.

## Thành phần tái sử dụng

| Thành phần (Figma) | Dùng ở | Ghi chú cho frontend |
| --- | --- | --- |
| `SiteHeader`, `SiteFooter` | mọi trang | Đã có trong `components/layout/` |
| `Button` (default / outline / ghost, cao 44px) | form tìm, Thử lại, Xem tất cả | shadcn `Button` + `TOUCH_TARGET` |
| `SelectField` | `SearchForm` | shadcn `Label` + `Select`, trigger `h-11` |
| `Badge` | thẻ cụm, thông tin cụm | `Badge variant="secondary"` |
| `VenueCard` | `/`, `/venues` | `article` + `next/image` (`SportArt`), địa chỉ `truncate`; "Chưa có giá" màu `muted-foreground` |
| `SportArt` (bong-da / pickleball / cau-long) | thẻ cụm, ảnh chi tiết | SVG tự vẽ, bảng màu trung tính; xuất ra `web/public/images/sports/*.svg` |
| `DateChip` (default / selected) | `DateStrip` | `role="radio"`, `aria-checked` |
| `SlotCell` (4 trạng thái, có giờ) | `CourtGrid` mobile | lưới `grid-cols-4 gap-2` |
| `TableCell` (4 trạng thái, không giờ) | `CourtTable` desktop | giờ ở `thead` |
| ErrorState / EmptyState (khối nhỏ) | khối nổi bật, lịch sân | Dùng `ErrorState headingLevel="h2"` (hoặc biến thể gọn) và `EmptyState` có sẵn |

## Ghi chú cho frontend

- **Token:** biến Figma `sfm-tokens` khớp `globals.css` (`color/background`, `foreground`, `primary`, `muted`, `muted-foreground`, `border`, `destructive`, `ring`). Màu riêng cho ô giờ (dùng thẳng lớp Tailwind, không cần biến CSS mới):
  - `slot/available-bg` #ECFDF5 = `emerald-50`, `slot/available-border` #047857 = `emerald-700` (viền + dấu tích), `slot/available-fg` #065F46 = `emerald-800` (giờ + chữ "Trống")
  - `slot/booked` #404040 = `neutral-700`, `slot/unavailable-fg` #525252 = `neutral-600`, `slot/stripe` #D4D4D4 = `neutral-300`
- **Chữ:** Be Vietnam Pro. Text style: `h1/mobile` 24/32 Bold, `h1/desktop` 36/44 Bold, `h2` 20/28 SemiBold, `h3` 16/24 SemiBold, `body` 16/24, `body-sm` 14/20, `label` 14/20 Medium, `caption` 12/16 Medium.
- **Khoảng cách:** khung nội dung `max-w-5xl` (1024px) + `px-4`; giữa các section 40px mobile / 56px desktop; bo góc thẻ 12px (`rounded-xl`), ô / input 6–8px.
- Sọc chéo ô "Không nhận": `bg-[repeating-linear-gradient(135deg,…)]` hoặc SVG nền.
- Desktop: khi xem **hôm nay**, bảng tự cuộn tới cột giờ hiện tại (frame minh hoạ cuộn sẵn tới 13:00); ngày khác bắt đầu từ giờ mở cửa.

## Điểm khác design.md

- Bảng giá desktop đặt **dưới** bảng lưới (design.md cho phép một trong hai chỗ).
- Trang 404 thêm 1 dòng mô tả và dùng nút (Button `asChild` + Link) thay cho link chữ.
- Thẻ môn ghi thêm "Xem sân <môn> →" để rõ là link.
- Desktop: hàng sân đang chọn có chữ "Đang xem giá" để biết bảng giá đang theo sân nào.

## Quyết định của chủ dự án (2026-11-11)

1. Ô "Trống" có màu nhấn xanh lá nhạt (nền emerald-50, viền và dấu tích emerald-700, chữ emerald-800), vẫn giữ dấu tích. Đã sửa component `SlotCell`, `TableCell` và chú giải.
2. Ô "Đã qua" dùng chữ xám #737373, không làm mờ 50%.
3. Nhãn "Không nhận" đổi thành "Nghỉ" (giữ cỡ 11px); chú giải ghi "Nghỉ – không nhận đặt".
4. Bảng desktop tự cuộn tới giờ hiện tại khi xem hôm nay.
5. Trang chủ mobile giữ đủ 6 thẻ cụm nổi bật.
