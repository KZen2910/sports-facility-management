# Thiết kế: Noel nâng cao

- **Slug:** `noel-nang-cao` · **Branch:** `feature/noel-nang-cao`
- **Trạng thái:** Đã duyệt (2026-12-12): chủ dự án đồng ý toàn bộ đề xuất Q1–Q12 (BA) và TQ-1..10; chỗ áp dụng từng câu có ghi `(Qn)` / `TQ-n`
- **Yêu cầu:** [requirements.md](requirements.md)
- **Kế thừa:** [seasonal-themes/design.md](../seasonal-themes/design.md) mục 1, 4.4–4.8 (giữ nguyên mọi quy tắc trừ chỗ ghi ở đây), [ADR-0025](../../adr/0025-cau-hinh-chu-de-theo-mua-nhung-vao-html-isr.md)
- **ADR mới:** [ADR-0026](../../adr/0026-trang-tri-theo-mua-gan-bang-data-attribute-va-canh-hero-ghep-manh.md)
- **Google Doc:** không xuất (chỉ khi chủ dự án yêu cầu)
- **Giao diện:** **Figma BỎ QUA.** 4 màn hình chính bị đụng (Trang chủ, Chi tiết cụm sân, Đặt sân, Tổng quan admin) chỉ thêm lớp trang trí, không đổi bố cục / chữ / thứ tự. Nguồn hình là SVG do Claude vẽ (mục 5; chủ dự án đổi từ Antigravity sang Claude ngày 2026-12-12), đặt ở `docs/features/noel-nang-cao/assets/`.

## 1. Tóm tắt giải pháp

- **Không API, không database.** Mọi thứ là lớp trang trí ở `web/`, bật / tắt bằng thuộc tính đã có trên `<html>` (`data-season`, `data-season-scope`, `data-season-area`, lớp `dark`). Không cấu hình mới, không mức mới.
- **Ba cách gắn trang trí** (ADR-0026): (1) `::before` / `::after` trên khung có móc `data-season-slot` như cũ; (2) **phần tử trang trí rỗng** `<span aria-hidden data-season-deco="…">` có sẵn trong HTML (khi cần nhiều lớp, như cảnh Hero) – kích thước / ảnh chỉ khai báo trong `noel.css`; (3) **thuộc tính trạng thái** (`data-slot-status`, `data-slot-view`, `data-step-state`) để CSS vẽ theo trạng thái mà không thêm phần tử đọc được.
- **Ảnh chỉ được tham chiếu trong `public/themes/noel.css`** (ngoài mùa / `TOGGLE` → 0 request, như cũ). Ảnh mới: `public/themes/noel/*.v1.svg`.
- **Cảnh Hero ghép mảnh**: bầu trời, sao, mặt cỏ là gradient CSS (0 request, không thành LCP); cây, trăng / mặt trời, lớp đèn là SVG nhỏ, mỗi mảnh là một phần tử riêng có kích thước nhỏ hơn ảnh thẻ cụm sân đầu → không thành phần tử LCP. Sáng / Tối chọn bằng `html.dark` ngay từ CSS → khung hình đầu đúng cảnh.
- **`globals.css` không thêm byte đáng kể**: chỉ đổi số của luật lưới thẻ cụm sân (mũ 1,5x). Phần chữ thật mới ("Cao điểm") dùng luật `[data-season-part="noel"]` đã có.
- **Chia 2 đợt merge** (Q9): đợt 1 mục tiêu 18/12, đợt 2 mục tiêu 23/12 (mục 7).

## 2. API

Không có endpoint mới, không đổi endpoint nào. Không cập nhật Postman.

## 3. Database

Không đổi schema, không migration. Không vẽ ERD.

## 4. Frontend

### 4.1 Màn hình bị ảnh hưởng

| Màn hình | Đường dẫn | Server / Client | API | Thay đổi | Figma |
| --- | --- | --- | --- | --- | --- |
| Trang chủ | `/` | Server (giữ `force-dynamic`) | không mới | Cảnh Hero Sáng / Tối; mũ thẻ 1,5x | Màn hình chính – **BỎ QUA** |
| Kết quả tìm | `/venues` | như cũ | không | Mũ thẻ 1,5x | – |
| Chi tiết cụm sân | `/venues/[slug]` | Server ISR (giữ) | không | Mũ lớn tràn khung ảnh; bảng giá kẹo gậy + "Cao điểm"; ô giờ hộp quà (`SITE_FX`) | Màn hình chính – **BỎ QUA** |
| Đặt sân | `/booking/new` | Client như cũ | không | Ô giờ hộp quà (`SITE_FX`); tiến trình dây đèn; minh họa thẻ Chi phí / Liên hệ; thành công mở quà + confetti 3,5 s | Màn hình chính – **BỎ QUA** |
| Đơn của tôi, Hồ sơ | `/account/bookings`, `/account` | như cũ | không | Minh họa đầu trang; thẻ đơn kiểu vé + tem; Rái Cá rỗng | – |
| Hộp thoại Mã check-in | (trong `/account/bookings`) | Client | không | Khung thiệp ngoài hộp trắng QR | – |
| Tổng quan | `/admin` | như cũ | không | Minh họa đầu trang | Màn hình chính – **BỎ QUA** |
| Nhân viên | `/staff`, `/staff/inbox`, `/staff/scan`, `/staff/tasks` | như cũ | không | Minh họa đầu trang; rỗng `/staff/inbox`, `/staff/tasks` | – |
| Cài đặt | `/admin/settings` | như cũ | không | Câu mô tả mức "Cả trang + hiệu ứng" (Q10) | – |

4 trạng thái (tải / lỗi / rỗng / có dữ liệu) của mọi màn hình **không đổi**; chỉ trạng thái rỗng ở `/account/bookings`, `/staff/inbox`, `/staff/tasks` đổi hình minh họa trong cùng khung. SEO: không đổi metadata, vẫn đúng một `h1`; cảnh Hero và mọi trang trí `aria-hidden`, nằm ngoài cây truy cập.

### 4.2 Phân mức (Q2, Q4)

Mọi selector bắt đầu bằng tiền tố mùa như cũ: `html[data-season="noel"]:is([data-season-scope="site"],[data-season-scope="site_fx"])`; phần chỉ `SITE_FX` dùng `html[data-season="noel"][data-season-scope="site_fx"]`.

| Hạng mục | `site` | `site_fx` | Giảm chuyển động (`prefers-reduced-motion`) |
| --- | --- | --- | --- |
| Cảnh Hero Sáng / Tối | có, đổi **tức thì** | có, **chuyển dần 0,6 s** (opacity) | đổi tức thì |
| Đèn cây Hero (Tối) | nhấp nháy 1 lần/giây, **tối đa 5 s** rồi sáng tĩnh (Q7, TQ-1) | như `site` | sáng tĩnh |
| Sao đỉnh cây | sáng tĩnh | sáng tĩnh | sáng tĩnh |
| Mũ thẻ 1,5x; mũ lớn trang chi tiết | có | có | có (bỏ `transition` hover) |
| Bảng giá kẹo gậy + "Cao điểm" | có | có | có |
| Tiến trình dây đèn | có, bóng hiện tại nhấp nháy ≤ 5 s | có | bóng sáng tĩnh |
| Minh họa thẻ Chi phí / Liên hệ | có | có | có |
| Ô giờ hộp quà | **không** (ô như hiện tại) | có, nắp mở 0,3 s | có hình, nắp mở tức thì |
| Thành công: hộp quà mở + phiếu | **tĩnh** (trạng thái cuối) | chạy 1 lần ≤ 1,2 s | tĩnh |
| Confetti | không | 3,5 s, 1 lần / đơn | không (không tải chunk) |
| Đơn của tôi / Hồ sơ (vé, tem, Rái Cá rỗng, đầu trang) | có | có | có |
| Khung QR thiệp | có | có | có |
| Minh họa `/admin`, `/staff` | có | có | có (không có chuyển động) |

`TOGGLE`, Tắt, ngoài mùa: không phần nào, không request mới (BR-04).

### 4.3 Hero trang chủ (US-01, đợt 1)

**Cấu trúc DOM** (`app/page.tsx`, Server Component, không thêm JS):

```tsx
<section data-season-slot="hero" className="relative isolate overflow-hidden bg-turf"> {/* giữ nguyên */}
  <span data-season-part="noel" …>Mùa Giáng Sinh</span>                                   {/* giữ nguyên */}
  {/* Cảnh lớn ≥ lg: đặt TRƯỚC PitchLines để vạch sân vẽ đè lên */}
  <div aria-hidden="true" data-season-part="noel" data-season-deco="hero-scene"
       className="pointer-events-none absolute inset-0 -z-10">
    <span data-season-deco="hero-day">   <span data-season-deco="hero-sun" />  <span data-season-deco="hero-tree-day" /> </span>
    <span data-season-deco="hero-night"> <span data-season-deco="hero-moon" /> <span data-season-deco="hero-tree-night" /> <span data-season-deco="hero-lights" /> </span>
  </div>
  <PitchLines … />                                                                        {/* giữ nguyên */}
  …
  {/* Dải vạch sân < lg: bọc để làm khung cho bản rút gọn (Q3); div bọc cùng cỡ h-16 w-full */}
  <div data-season-slot="hero-strip" className="relative h-16 w-full lg:hidden">
    <PitchLines circleRadius={22} className="pointer-events-none h-16 w-full …" />
    <span aria-hidden="true" data-season-part="noel" data-season-deco="hero-scene-sm">…cùng 2 nhóm day / night…</span>
  </div>
```

- Phần tử trang trí rỗng, không chữ, `aria-hidden`, `pointer-events:none`, `position:absolute` → không đổi bố cục, không đổi chiều cao Hero (CLS 0). Ngoài mùa bị ẩn bằng luật `[data-season-part="noel"]` đã có trong `globals.css`.
- **Nền trời + mặt cỏ = gradient CSS** trên `hero-day` / `hero-night` (sao đêm = vài `radial-gradient` chấm nhỏ). Màu trời ghi thẳng mã hex trong `noel.css` (TC-434 cấm biến CSS trong file này); test đọc các điểm dừng màu ở vùng chữ, kiểm `--chalk` (#F3F1E7) trên từng màu ≥ 4.5:1 → trời Sáng là xanh trời đậm (độ sáng tương đối ≤ 0,15, ví dụ `#1B4F8A → #2C6CA8`), không phải xanh nhạt. Chữ Hero giữ `text-chalk`.
- **Vùng chữ không có vật sáng**: mặt trời / trăng, cây chỉ ở **góc phải** (≥ lg: cây ở góc dưới phải, cao ≤ 180 px, cách mép phải 24 px; trăng / mặt trời góc trên phải 72 px). Không mây trắng, không tuyết dưới `h1`, mô tả, pill, SearchForm. E2E đo hộp các mảnh không giao hộp chữ / ô nhập ở 1024, 1280, 1440 px.
- **< lg (gồm 375px, Q3)**: cảnh lớn `display:none`; dải `hero-strip` (64 px, vốn chỉ là vạch sân trang trí) nhận bản rút gọn: trời trong dải, trăng / mặt trời nhỏ 28 px bên trái, cây 56 px sát phải. Phía sau `h1` và SearchForm không có gì mới.
- **Chọn biến thể bằng CSS**: `html:not(.dark) … [data-season-deco="hero-night"]{opacity:0}`, `html.dark … [data-season-deco="hero-day"]{opacity:0}`. Lớp `dark` có trước lần vẽ đầu (`THEME_INIT_SCRIPT`) → khung hình đầu đúng cảnh (AC-01.3), không cần JS.
- **Chuyển cảnh**: chỉ `site_fx`: `transition: opacity .6s ease` trên hai nhóm; `site` và `@media (prefers-reduced-motion: reduce)`: `transition:none`.
- **Ảnh tải theo biến thể đang hiện**: `background-image` của mảnh Sáng chỉ khai báo dưới `html:not(.dark)`, mảnh Tối dưới `html.dark` → lần tải đầu chỉ tải một biến thể. Ở `site_fx`, `SeasonEffects` gắn `data-season-warm` lên `<html>` sau sự kiện `load` + `requestIdleCallback` (chỉ ở `/`); khi có thuộc tính này CSS khai báo luôn ảnh của biến thể kia để chuyển cảnh có sẵn hình (TQ-5). `site`: biến thể kia tải khi bấm (đổi tức thì, cây có thể hiện trễ vài trăm ms – chấp nhận).
- **Đèn cây**: `hero-lights` là lớp chỉ có bóng đèn, chồng khít lên `hero-tree-night` (cùng `viewBox`, cùng hộp). `animation: season-bulb 1s ease-in-out 5 alternate` (5 lần × 1 s = 5 s, số lẻ nên dừng ở `to` = sáng), chỉ khai báo dưới `html.dark` để chạy lại mỗi lần đổi sang Tối. Biên độ opacity 0,55 → 1 (không chớp sáng mạnh, WCAG 2.3.1).
- **Bỏ** cây `tree-gifts` ở `[data-season-slot=hero]::after` (cảnh mới thay thế).
- **LCP**: LCP hiện tại là ảnh thẻ cụm sân đầu (`docs/lighthouse.md`). Mỗi mảnh SVG có diện tích hiển thị < 1/2 ảnh thẻ đó; gradient không phải ứng viên LCP. E2E đọc `largest-contentful-paint` và khẳng định `entry.url` không chứa `/themes/noel/`.
- **Tuyết trên cây Sáng (Q1, BR-02.2)**: là một phần **hình vẽ tĩnh** trong `hero-tree-day.v1.svg`; vẫn không tuyết rơi, không tuyết đọng góc ảnh ở Sáng. Ghi ngoại lệ vào ADR-0026.

### 4.4 Mũ Santa (US-02, đợt 1)

**Thẻ cụm sân** (`noel.css`, sửa luật `[data-season-slot="venue-card"]::before`):

- Cỡ 45 × 36 px (BR-12: 42–48), `top:-22px` (chồi ≤ 24), `left:-6px`, `rotate(-17deg)`. Ảnh `santa-hat-lg.v1.svg` nếu có, chưa có thì `santa-hat.v1.svg` phóng to (vector, Q12).
- **Bỏ** luật `:focus-within::before { z-index:auto }`. Mũ luôn trên thẻ (`z-index:1`).
- **Vòng focus luôn thấy đủ**: thêm `[data-season-slot="venue-card"]:focus-within::after { content:""; position:absolute; inset:-4px; border-radius:16px; box-shadow:0 0 0 2px var(--ring) (vẽ lại đúng vị trí ring-2 offset-2 của thẻ); z-index:2; pointer-events:none }` → vạch focus vẽ **đè lên mũ**, mũ vẫn ở trên thẻ. Chỉ trong mùa; ngoài mùa thẻ dùng ring gốc như cũ.
- **Lưới** (`globals.css`, cùng luật cũ, chỉ đổi số): `[data-season-slot="venue-grid"] { padding-top: 24px; row-gap: 32px }` → vẫn có trước lần vẽ đầu ở mọi trình duyệt (CLS 0, Firefox lần đầu). Khối `season:noel` vẫn ≤ 2048 byte.
- 375px: lệch trái 6 px nằm trong lề 16 px của khung → không cuộn ngang.

**Trang chi tiết** (`venue-photos.tsx`):

- Khung ảnh bìa đang `overflow-hidden` → bọc ảnh bìa (cả nhánh `CoverIllustration`) trong `<div className="relative" data-season-slot="venue-hero-hat">` (cùng kích thước, không đổi bố cục). Mũ ở `::before` của lớp bọc: 72 px (≥ lg) / 48 px (< lg), `rotate(-16deg)`, tràn lên ≤ 24 px và sang trái ≤ 12 px (< lg; lề 16 px) / ≤ 24 px (≥ lg; lề 32 px). Phía trên ảnh là breadcrumb cách 32 px (`gap-8`) → không che.
- **Bỏ** mũ cũ trong góc ảnh (`venue-hero-cover::before`). Tuyết đọng góc phải (`venue-hero-cover::after`, Tối + khu khách) **giữ nguyên** (Q23 cũ).
- Trang hiện không có nút quay lại / chia sẻ / chấm chuyển ảnh trên ảnh (TQ-6); kiểm không che: `h1`, breadcrumb, bộ ảnh nhỏ bên dưới.

### 4.5 Ô giờ hộp quà (US-03, đợt 2, chỉ `site_fx` – Q4, Q5)

- **Móc**: khung lưới khách thêm `data-season-slot="gift-grid"`: `court-grid.tsx`, `court-table.tsx` (lưới `/venues/[slug]`), `radiogroup` trong `start-time-picker.tsx`, và hai chú giải `SlotLegend`, `StartLegend`. Lưới chuyển giờ của Quản lý không có móc → không đổi (AC-03.6).
- **Thuộc tính trạng thái**: `CellShell` thêm `data-slot-status="available|booked|unavailable|past"` + lớp `relative` (không đổi kích thước); nút trong `StartTimePicker` thêm `data-slot-view={view}` (7 giá trị). Ô chú giải thêm cùng thuộc tính.
- **Vẽ bằng `::before` / `::after` của ô** (chỉ trong `[data-season-slot="gift-grid"]`, chỉ `site_fx`):
  - Dải ruy băng: gradient CSS 3 px sát mép trên, trong vùng `py-1.5` (6 px) → không nằm dưới chữ.
  - Nơ: ảnh 14 × 10 px ở góc trên phải (cách mép 2 px). Chữ ở giữa ô, ô hẹp nhất ≈ 76 px còn ≥ 10 px trống mỗi bên → không đè chữ.
  - Trống = dải + `gift-bow`; Cùng lượt = như Trống (ô đã có viền đậm); Đã chọn = dải + nơ **nghiêng mở**: `transform: translateY(-3px) rotate(-10deg)` (`transition: transform .25s`; giảm chuyển động → không transition); Đã đặt = dải xám + `gift-bow-booked` (ổ khoá là biểu tượng sẵn có); Nghỉ, Đã qua, < 1 giờ = **không** hình (Q5).
- **Giữ nguyên**: màu nền / viền, biểu tượng, chữ, cỡ chữ, kích thước ô, tên đọc; ô không thêm chữ. Nhấn realtime (`data-slot-changed`, outline + bóng trong) không dùng pseudo-element nên không xung đột; nơ vẽ trên lớp nhấn, outline vẫn trên cùng. Vòng focus (`focus-ring`, outline ngoài ô) không bị nơ che.
- Ô Đã đặt nền `neutral-700` chữ trắng: nơ bạc không nằm dưới chữ. AA của chữ không đổi vì không có gì nằm dưới chữ (E2E kiểm hộp `::before` / `::after` từ `getComputedStyle` không giao hộp chữ).

### 4.6 Bảng giá (US-04, đợt 1)

- `features/browse/price-groups.ts`: hàm thuần `peakSlotStarts(slots): Set<string>` (Q6) – khung có `pricePerHour` **cao nhất** trong nhóm ngày, chỉ khi cao hơn khung rẻ nhất; nhiều khung cùng giá cao nhất → đánh dấu cả. So sánh tiền bằng `BigInt` từ chuỗi VND (không `Number` / `Float`). Nhóm 1 khung hoặc mọi khung cùng giá → rỗng.
- `price-table.tsx`: trong `span` giờ, sau "17:00 – 22:00", thêm `<span data-season-part="noel" className="ml-1.5 whitespace-nowrap rounded-sm bg-[var(--season-accent-soft)] px-1.5 text-[11px] font-semibold text-[var(--season-accent-soft-fg)]">Cao điểm</span>` cho khung cao điểm. Chữ thật, ngoài mùa `display:none` (không đọc), trong mùa hiện từ lần vẽ đầu (luật `globals.css` có sẵn) → không CLS. Cặp màu đã có test AA ≥ 4.5. Đuôi ruy băng: `clip-path` ở `noel.css` (không ảnh). Giờ và giá đã `tabular-nums`; giá, định dạng, thứ tự không đổi.
- Khung bảng (`div.rounded-xl.border`) thêm `relative` + `data-season-slot="price-table"`; `::before` phủ `inset:-1px`, viền kẹo gậy 3 px bằng `repeating-linear-gradient` + `mask` (`content-box` exclude), `border-radius: inherit`, `pointer-events:none`. Nằm trong `p-4` → không che chữ.
- 375px: kiểm hàng giờ dài nhất + "Cao điểm" + giá không xuống dòng (E2E). Xuống dòng → giảm `ml` / cỡ chữ, không đổi giá.

### 4.7 Tiến trình dây đèn (US-04, đợt 1)

- `booking-steps.tsx`: `nav` thêm `data-season-slot="booking-steps"`; mỗi `li` thêm `data-step-state="done|current|todo"`; vạch nối (span `aria-hidden` có sẵn) thêm `data-step-wire`. Không đổi chữ, số, dấu tích, `aria-current`, `aria-label`.
- `noel.css`: vòng số (`li > span:first-of-type` không dùng được vì có vạch nối → thêm `data-step-bulb` vào span vòng số) là "bóng":
  - `::before`: đui đèn 8 × 4 px phía trên vòng (`top:-4px`), màu xám đậm.
  - `::after`: quầng sáng `inset:-4px; border-radius:50%; box-shadow: 0 0 10px 3px <vàng ấm>`; done = sáng tĩnh; current = `animation: season-bulb 1s ease-in-out 5 alternate` (≤ 5 s, dừng ở sáng); todo = không quầng.
  - Vạch nối: thêm chấm dây (`repeating-linear-gradient` mảnh) – vẫn giữ màu `primary` / `border` như cũ để nhận biết bước đã qua.
- Giảm chuyển động: luật chung trong `globals.css` không phủ được (pseudo của phần tử không phải slot) → `noel.css` có `@media (prefers-reduced-motion: reduce)` tắt animation.
- 375px: quầng 4 px trong khoảng trống của `li` (`flex-1`), không tràn ngang.

### 4.8 Thẻ Chi phí và Thông tin liên hệ (US-04, đợt 1)

- `price-summary.tsx` (`cost`): thay ảnh `stocking-candy` bằng `stocking-bough.v1.svg` (tất + cành thông), 44 × 32 px, `top:-10px; right:12px` như cũ (BR-02.6).
- `customer-info.tsx`: thêm `relative` + `data-season-slot="contact"`; `bough-bell.v1.svg` (cành thông + chuông) 40 × 30 px góc trên phải (`top:-10px; right:12px`). Tiêu đề bên trái, góc phải trống.
- < 360 px: ẩn cả hai (`@media (max-width: 359px)`); 375px vẫn hiện như minh họa hiện tại.

### 4.9 Thành công mở quà + confetti (US-05, đợt 2)

- **Hook** `use-season-confetti.tsx` → đổi tên `use-season-celebration.tsx`, trả `{ confetti: ReactNode, play: boolean }`. Cùng thứ tự điều kiện, cùng khoá `sfc-confetti:booking:<id>` / `sfc-confetti:series:<id>` (một khoá cho cả hộp quà lẫn confetti, ghi **chỉ khi thật sự chạy** – AC-05.3). Quyết định trong `useLayoutEffect` (trước lần vẽ) để khung hình đầu đã là trạng thái bắt đầu hoạt cảnh; `play` giữ trong state để StrictMode lần mount thứ hai (khoá đã ghi) không tắt hoạt cảnh.
- **DOM** (`booking-success.tsx`, `recurring-success.tsx`): thẻ có `data-gift-play={play ? "" : undefined}`; thêm `<span aria-hidden data-season-part="noel" data-season-deco="gift-box">` và `<span … data-season-deco="gift-lid">` tuyệt đối ở góc trên phải thẻ (thay cây `tree-gifts` mờ ở `success-card::before`, 96 × 80 px, không đè tiêu đề / nút). Khối tóm tắt `dl` thêm `data-season-slot="gift-ticket"` → mép răng cưa kiểu phiếu (mục 4.10).
- **Trạng thái cuối** (mặc định, `site`, giảm chuyển động, `already`, F5): nắp đặt nghiêng mở cạnh hộp, phiếu ở vị trí – CSS tĩnh, không script.
- **Hoạt cảnh** (chỉ `[data-gift-play]` + `site_fx` + không giảm chuyển động): nắp `translateY(0→-18px) rotate(0→-24deg)` 0,45 s; phiếu `translateY(16px→0)` 0,6 s, trễ 0,4 s → tổng 1,0 s ≤ 1,2 s. Chỉ `transform` (phiếu giữ `opacity:1` từ khung đầu → đọc và bấm được ngay; nút không nằm trong phần chuyển động). Focus vào tiêu đề và thông báo như cũ.
- **Confetti**: `CONFETTI_DURATION_MS = 3500`, `CONFETTI_FALLBACK_MS = 4000`; ~32 mảnh, keyframes `season-confetti` thêm điểm giữa (bung lên rồi rơi). Vẫn `fixed inset-0 z-30 pointer-events-none aria-hidden`, tự gỡ khỏi DOM.
- Lỗi đặt (409…) → không render thẻ thành công → không quà, không confetti (như cũ).
- Màn hình thành công **không có QR** (TQ-2) → không có khung QR ở đây.

### 4.10 Đơn của tôi, Hồ sơ, Mã check-in (US-06)

**Đợt 2 – Đơn của tôi / Hồ sơ:**

- `PageHeader` thêm prop `season?: boolean` → `data-season-slot="page-head"` + `relative`. Dùng ở `my-bookings-heading.tsx`, `profile-page.tsx` (thay móc `account-head` + `stocking-candy`, BR-02.6).
- Minh họa đầu trang: `header-holly.v1.svg`, `::after` tuyệt đối ở **dải đệm phía trên** khối đầu trang (`bottom: calc(100% + 4px); right: 0`, cao 32 px), chỉ ≥ lg (`PAGE_SPACING` có `lg:pt-10` = 40 px); < lg ẩn (BR-10 cho phép ẩn, TQ-9). Không đè nút ở vùng `actions`.
- **Thẻ đơn kiểu vé** (`booking-card.tsx`): `article` thêm `data-season-deco="ticket-body"`:
  - Răng cưa: `mask` trên `article` (`radial-gradient` khuyết bán nguyệt bán kính 6 px ở mép trái / phải, giữa thẻ, kiểu cuống vé; hoặc răng cưa mép dưới sâu ≤ 4 px). Nội dung có `p-4` (16 px) → không bị cắt; vòng focus của nút nằm trong `p-4` → không bị cắt. Không ảnh.
  - Tem (chốt 2026-12-12): **nằm hẳn trong khung thẻ**, không toạ độ âm, không tràn ra ngoài viền → không cuộn ngang ở 375px. Hàng ngày / giờ (`ul` trong thẻ) thêm `relative` + `data-season-slot="ticket-stamp"`; `::after` `ticket-stamp.v1.svg` 24 px, `top:50%; right:0; transform: translateY(-50%) rotate(8deg)` (góc xoay 8° nằm gọn trong hộp 24 px nhờ `right:0` trong vùng `p-4` của thẻ). Hàng này chỉ có chữ ngắn ở bên trái nên góc phải trống; không đặt ở góc trên phải (nhãn trạng thái) hay hàng nút. Mask răng cưa không cắt tem (tem cách mép thẻ ≥ 16 px). E2E: hộp tem nằm trong hộp `article`, không giao chữ ngày / giờ, nhãn, nút; `scrollWidth <= innerWidth` ở 375px. Phiếu quà ở màn hình thành công (`gift-ticket`) không có tem; nếu sau này thêm thì cùng quy tắc nằm trong khung.
- **Rỗng**: `EmptyState` thêm prop `season?: "otter-gift" | "gift"` → khung hình có `data-season-deco="empty-<tên>"`; trong mùa `noel.css` ẩn SVG gốc (`> svg { visibility:hidden }`) và vẽ ảnh nền **cùng kích thước khung** → không CLS. `my-bookings-page.tsx` dùng `"otter-gift"` (chép `seasonal-themes/assets/noel-otter-gift.svg` → `public/themes/noel/otter-gift.v1.svg`). Chữ, nút "Tìm sân" không đổi.

**Đợt 1 – Khung QR thiệp (Q8):**

- `check-in-code-dialog.tsx`: bọc hộp trắng hiện có (`rounded-lg bg-white p-2 ring-1`) bằng `<div className="relative" data-season-slot="qr-frame">`. **Hộp trắng, ảnh QR 256 px, `qrDataUrl` (margin 2, mức M, đen / trắng) giữ nguyên.**
- Trang trí chỉ **ngoài** hộp trắng: `::before` dải viền thiệp `inset:-8px` (8 px đỏ / xanh kẻ chéo, vẽ bằng `mask` chỉ phần vành, phần trong trong suốt), `::after` hai ảnh góc `qr-corner-ribbon` (trên trái) + `qr-corner-bough` (dưới phải) 32 px (đổi từ 36 px: ở 375px phía ngoài hộp trắng chỉ còn khoảng 35 px), **đặt sao cho mép trong không vượt quá viền ngoài hộp trắng**. Không phủ bán trong suốt lên hộp trắng.
- Dialog 375px: nội dung rộng ≈ 311 px, hộp trắng 272 px → còn ≈ 19 px mỗi bên, vành 8 px vừa; `DialogContent` có `overflow-y-auto` (kéo theo cuộn ngang nếu tràn) → E2E kiểm `scrollWidth <= clientWidth` của dialog.
- Không áp ở `/staff/scan` (khung camera).

### 4.11 Khu Nhân viên và Quản lý (US-07, đợt 2)

- `page-head` (mục 4.10) ở: `/admin` (`admin-dashboard-page.tsx` – bọc `DashboardTitle` + thanh công cụ trong khối có `data-season-slot="page-head"`), `/staff` (`staff-schedule-page.tsx`), `/staff/inbox`, `/staff/scan` (`scan-page.tsx`), `/staff/tasks` (`my-tasks-page.tsx`). Ảnh `header-holly.v1.svg`, ≥ lg, cao 32 px trong dải đệm 40 px (≤ 64 px, BR-10); < lg ẩn.
- Rỗng: `inbox-list.tsx`, `my-tasks-page.tsx` dùng `EmptyState season="gift"` (`empty-gift.v1.svg`, cùng cỡ khung minh họa hiện tại ≤ 120 px).
- Không thêm gì trong bảng lịch sân, Kanban, lịch tổng, danh sách, khung camera; không tuyết (đã có `data-season-area="back"`), không chuyển động.
- Quyền truy cập không đổi (chỉ thêm thuộc tính DOM).

### 4.12 Câu mô tả mức "Cả trang + hiệu ứng" (US-08, đợt 2)

`features/seasonal-themes/schema.ts` dòng mô tả `SITE_FX` → câu Q10: "Gồm Cả trang, thêm màu Noel đậm, tuyết rơi khi xem ở giao diện Tối (trang khách), chuyển cảnh trang chủ, ô giờ hộp quà, mở quà và pháo giấy khi đặt sân thành công. Người bật giảm chuyển động sẽ không thấy chuyển động." Cập nhật test liên quan. Xem trước `SITE` / `SITE_FX` đã chạy trên mọi trang (dùng chung thuộc tính `<html>`) → AC-08.1 không cần code mới.

### 4.13 Danh sách file FE thay đổi

| File | Đợt | Thay đổi |
| --- | --- | --- |
| `web/public/themes/noel.css` | 1, 2 | Luật mới mục 4.3–4.11; bỏ hero `tree-gifts`, mũ trong ảnh bìa, luật hạ mũ khi focus; `@media (prefers-reduced-motion)` cho phần tử / pseudo mới |
| `web/public/themes/noel/*.v1.svg` | 1, 2 | Ảnh mới (mục 5), chép từ `docs/features/noel-nang-cao/assets/` sau khi SVGO |
| `web/src/app/globals.css` | 1 | Chỉ đổi số `venue-grid` (24 px / 32 px) |
| `web/src/app/page.tsx` | 1 | Phần tử cảnh Hero, bọc `hero-strip` |
| `web/src/components/theme/season-effects.tsx` | 1 | `data-season-warm` sau `load` + idle (chỉ `site_fx`, `/`) |
| `web/src/features/browse/components/venue-card.tsx` | 1 | Không đổi DOM (mũ / focus ở `noel.css`); test cập nhật |
| `web/src/features/browse/components/venue-photos.tsx` | 1 | Lớp bọc `venue-hero-hat` |
| `web/src/features/browse/price-groups.ts` (+ test) | 1 | `peakSlotStarts` |
| `web/src/features/browse/components/price-table.tsx` | 1 | Nhãn "Cao điểm", móc `price-table` |
| `web/src/features/booking/components/booking-steps.tsx` | 1 | Móc + `data-step-state`, `data-step-bulb`, `data-step-wire` |
| `web/src/features/booking/components/price-summary.tsx`, `customer-info.tsx` | 1 | Móc `contact` (Chi phí giữ móc `cost`) |
| `web/src/features/check-in/components/check-in-code-dialog.tsx` | 1 | Lớp bọc `qr-frame` |
| `web/src/features/browse/components/slot-cell.tsx`, `court-grid.tsx`, `court-table.tsx` | 2 | `data-slot-status`, `relative`, móc `gift-grid` |
| `web/src/features/booking/components/start-time-picker.tsx` | 2 | `data-slot-view`, móc `gift-grid` |
| `web/src/features/booking/components/use-season-confetti.tsx` → `use-season-celebration.tsx`, `booking-success.tsx`, `recurring-success.tsx`, `season-confetti.tsx` | 2 | Mục 4.9 |
| `web/src/components/layout/page-header.tsx` | 2 | Prop `season` |
| `web/src/components/feedback/empty-state.tsx` | 2 | Prop `season` |
| `web/src/features/my-bookings/components/booking-card.tsx`, `my-bookings-heading.tsx`, `my-bookings-page.tsx` | 2 | Vé, tem, đầu trang, rỗng |
| `web/src/features/account/components/profile-page.tsx` | 2 | `PageHeader season`, bỏ móc `account-head` |
| `web/src/features/admin-dashboard/components/admin-dashboard-page.tsx`, `staff-schedule/components/staff-schedule-page.tsx`, `check-in/components/scan-page.tsx`, `tasks/components/my-tasks-page.tsx`, `live-chat/components/inbox-list.tsx` (+ trang `/staff/inbox`) | 2 | `page-head`, rỗng |
| `web/src/features/seasonal-themes/schema.ts` | 2 | Câu Q10 |
| `web/src/lib/noel-assets.test.ts`, `web/src/app/globals.season.test.ts` | 1, 2 | Cập nhật TC-434 / TC-458 / TC-474, thêm test mục 6 |
| `web/e2e/seasonal-themes.spec.ts` (hoặc `noel-nang-cao.spec.ts` mới) | 1, 2 | E2E mục 6 |
| `docs/lighthouse.md` | 2 | Kết quả đo |

## 5. Hình cần vẽ (Claude vẽ – đổi từ Antigravity ngày 2026-12-12, đủ 16 hình)

Quy ước chung (gửi kèm): SVG tự vẽ, không nhân vật / logo thương hiệu; **không** `<text>`, `<image>`, `<script>`, `<foreignObject>`, font, `filter` nặng (blur lớn); màu phẳng hoặc gradient đơn giản (được dùng `id` vì ảnh dùng làm `background-image`); không vùng trắng nền (trong suốt). Đặt ở `docs/features/noel-nang-cao/assets/`, tên **không** có `.vN` (Frontend thêm `.v1` khi chép). Ngân sách sau SVGO, gzip: mỗi biến thể Hero (tổng các mảnh của biến thể) ≤ **20 KB**, mỗi file khác ≤ **8 KB** (Q11).

| # | Tên file | viewBox | Sáng / Tối | Nội dung | Dùng ở (cỡ hiển thị) | Đợt |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `hero-tree-day.svg` | `0 0 200 240` | Sáng | Cây thông có **tuyết đọng trên cành** (Q1), vài hộp quà ở gốc, đèn tắt / không đèn, ngôi sao đỉnh không phát sáng | Hero ≥ lg góc dưới phải (cao 180 px); dải 375px (cao 56 px) | 1 |
| 2 | `hero-tree-night.svg` | `0 0 200 240` (khít hình 1) | Tối | Cùng dáng cây, tông đêm, đèn ở trạng thái **tắt** (bóng tối màu), sao đỉnh **phát sáng** (quầng vẽ trong hình) | Như 1 | 1 |
| 3 | `hero-tree-lights.svg` | `0 0 200 240` (khít hình 2) | Tối | **Chỉ** các bóng đèn sáng (vàng ấm, đỏ, xanh) + quầng nhỏ, trong suốt phần còn lại – chồng lên hình 2 để nhấp nháy | Như 1 | 1 |
| 4 | `hero-sun.svg` | `0 0 64 64` | Sáng | Mặt trời mùa đông nhạt, có thể 1 dải mây nhỏ sát mặt trời | Hero góc trên phải (72 px; dải 375px 28 px) | 1 |
| 5 | `hero-moon.svg` | `0 0 64 64` | Tối | Trăng + quầng mờ | Như 4 | 1 |
| 6 | `santa-hat-lg.svg` | `0 0 96 80` | chung | Mũ Santa nét hơn cho cỡ lớn, viền tối mảnh để nổi trên ảnh sáng; nghiêng do CSS | Thẻ cụm sân 45 px; ảnh bìa trang chi tiết 72 / 48 px. Chưa có thì dùng lại `santa-hat.v1.svg` | 1 (không bắt buộc) |
| 7 | `stocking-bough.svg` | `0 0 88 64` | chung | Tất Noel + cành thông | Thẻ "Chi phí" góc trên phải (44 × 32 px) | 1 |
| 8 | `bough-bell.svg` | `0 0 80 60` | chung | Cành thông + chuông vàng | Thẻ "Thông tin liên hệ" góc trên phải (40 × 30 px) | 1 |
| 9 | `qr-corner-ribbon.svg` | `0 0 48 48` | chung | Nơ + đuôi ruy băng ôm **góc ngoài** (góc trên trái); phần hình nằm trong tam giác góc, mép trong để trống 12 px | Khung QR góc trên trái (32 px) | 1 |
| 10 | `qr-corner-bough.svg` | `0 0 48 48` | chung | Nhành thông + quả châu ôm góc ngoài (góc dưới phải), quy tắc như 9 | Khung QR góc dưới phải (32 px) | 1 |
| 11 | `gift-bow.svg` | `0 0 28 20` | chung | Nơ đỏ – vàng nhỏ, nét đơn giản (đọc được ở 14 × 10 px) | Ô giờ Trống / Cùng lượt / Đã chọn + chú giải | 2 |
| 12 | `gift-bow-booked.svg` | `0 0 28 20` | chung | Nơ bạc / xám sáng cho nền ô Đã đặt (`neutral-700`) | Ô giờ Đã đặt + chú giải | 2 |
| 13 | `gift-box.svg` | `0 0 120 80` | chung | Thân hộp quà đã mở (không nắp), nhìn nghiêng nhẹ | Thẻ thành công góc trên phải (96 px rộng) | 2 |
| 14 | `gift-lid.svg` | `0 0 120 40` | chung | Nắp hộp + nơ, khớp miệng hộp 13 khi đặt ở `translate(0,0)` | Như 13, hoạt cảnh nắp bay | 2 |
| 15 | `ticket-stamp.svg` | `0 0 48 48` | chung | Tem bưu chính răng cưa, hình cây thông / ngôi sao, không chữ | Thẻ đơn `/account/bookings` (24 px) | 2 |
| 16 | `header-holly.svg` | `0 0 120 40` | chung | Nhành nhựa ruồi + 2 quả chuông, nằm ngang | Đầu trang `/account*`, `/admin`, `/staff*` (cao 32 px, ≥ lg) | 2 |
| 17 | `empty-gift.svg` | `0 0 160 120` | chung | Hộp quà + nhành thông (khớp tỉ lệ khung minh họa rỗng hiện có) | Rỗng `/staff/inbox`, `/staff/tasks` (≤ 120 px) | 2 |
| – | `otter-gift` (đã có: `seasonal-themes/assets/noel-otter-gift.svg`) | `0 0 200 200` | chung | Rái Cá ôm quà | Rỗng `/account/bookings` | 2 (không cần vẽ) |

**Không cần vẽ (làm bằng CSS):** trời / sao / mặt cỏ Hero, viền kẹo gậy bảng giá, ruy băng "Cao điểm" (chữ thật), dây ruy băng ô giờ, bóng đèn tiến trình, vành khung QR, răng cưa vé, confetti. (Thay cho `price-ribbon`, `gift-slot`, `qr-card-frame`, `header-small` trong đề xuất Q12.)

**Hạn đề xuất:** hình 1–10 trước **15/12** (đợt 1); 11–17 trước **19/12** (đợt 2). Hình nào chưa có khi code xong: không khai báo `url()` tới nó (test TC-474 bắt file có thật) → phần đó không hiện, ghi vào progress.md (BR-11). Riêng Hero: thiếu hình 1–5 thì **không bật cảnh Hero** (giữ Hero hiện tại) thay vì hiện trời không cây.

## 6. Kế hoạch test

Unit / component chạy local + CI (`npm test`); E2E (Playwright) **chỉ chạy CI**. **Lighthouse (chốt 2026-12-12): đạt khi trung vị 3 lần đo trên bản production (deploy thật) ≥ 90** ở mỗi hạng mục; ghi cả 3 lần + trung vị vào `docs/lighthouse.md`. Đo local / CI chỉ để tham khảo sớm.

| Mức | Test |
| --- | --- |
| Unit `price-groups.test.ts` | `peakSlotStarts`: 1 khung → rỗng; mọi khung cùng giá → rỗng; cao nhất duy nhất; 2 khung cùng cao nhất; giá chuỗi lớn so bằng BigInt |
| Unit tĩnh `noel-assets.test.ts` | TC-474 đổi: ngân sách **gzip** (`zlib.gzipSync`) – tổng mảnh Sáng ≤ 20 KB, tổng mảnh Tối ≤ 20 KB, file khác ≤ 8 KB; mọi `url()` có file thật; chỉ `noel.css` tham chiếu `/themes/noel/`. TC-434 đổi: được `width` / `height` / `inset` trên phần tử `[data-season-deco=…]` (rỗng, `aria-hidden`, absolute) ngoài `::before/::after`; vẫn cấm `padding` / `margin` / `gap`. TC-458 đổi: mũ thẻ 42–48 px, chồi ≤ 24, nghiêng −15 đến −20; **không** còn luật `venue-card:focus-within::before`; có luật vòng focus `:focus-within::after` z-index > mũ; mũ trang chi tiết nằm trên lớp bọc `venue-hero-hat`, không còn `venue-hero-cover::before`. Thêm: animation `hero-lights` và bóng tiến trình có số lần lặp × thời lượng ≤ 5 s và `alternate` lẻ; `transition` cảnh Hero = 0.6s chỉ dưới `site_fx`; nắp ô giờ ≤ 0.3s; hoạt cảnh thành công (delay + duration) ≤ 1.2s; mọi animation / transition mới có bản tắt trong `@media (prefers-reduced-motion: reduce)`; ô giờ hộp quà chỉ dưới `[data-season-scope="site_fx"]`; không luật tuyết; luật Hero không có `url(` ở mảnh trời |
| Unit AA `globals.season.test.ts` / `noel-assets.test.ts` | Màu trời Hero (Sáng và Tối) trong `noel.css` ở vùng chữ: `--chalk` trên từng điểm dừng ≥ 4.5 (`lib/contrast.ts`); "Cao điểm" (cặp `season-accent-soft-fg` / `season-accent-soft`, đã có) |
| Unit `globals.season.test.ts` | Khối `season:noel` ≤ 2048 byte; luật `venue-grid` padding-top 24 / row-gap 32 |
| Component | `booking-steps.test.tsx`: `data-step-state` đúng 3 trạng thái, `aria-current`, chữ / số / dấu tích không đổi, bóng `aria-hidden`. `slot-cell.test.tsx`, `start-time-picker.test.tsx`: có `data-slot-status` / `data-slot-view`, tên đọc không đổi (snapshot tên đọc trước / sau). `price-table.test.tsx`: nhãn "Cao điểm" đúng hàng, có `data-season-part="noel"`. `venue-photos` có lớp bọc `venue-hero-hat`. `check-in-code-dialog.test.tsx`: lớp bọc `qr-frame` ngoài hộp trắng, ảnh vẫn 256 px. `page-header.test.tsx`, `empty-state.test.tsx`: prop `season` chỉ thêm thuộc tính, không thêm chữ. `use-season-celebration.test.tsx`: `play` true chỉ khi đủ điều kiện và ghi khoá; `site` / giảm chuyển động / `already` → `play` false, không ghi khoá, không import chunk; StrictMode mount đôi → 1 lần. `season-confetti.test.tsx`: tự gỡ sau 4 s (fake timers). `season-effects.test.tsx`: `data-season-warm` chỉ ở `site_fx` + `/`, sau `load` |
| E2E (CI) – chung | Bật Noel bằng xem trước `SITE` và `SITE_FX`, Sáng và Tối: 375px `scrollWidth <= innerWidth` ở `/`, `/venues`, `/venues/[slug]`, `/booking/new`, `/account`, `/account/bookings`, `/admin`, `/staff*`; CLS (PerformanceObserver `layout-shift`, bỏ `hadRecentInput`) = 0 ở `/`, `/venues/[slug]`, `/booking/new`, `/account/bookings`; ngoài mùa và `TOGGLE`: 0 request `/themes/` và ảnh chụp giống trước chức năng; axe Sáng / Tối; không cảnh báo hydration |
| E2E – Hero | Tải `/` với theme Tối đã lưu: thuộc tính `<html class="dark">` có trước lần vẽ đầu và `hero-night` opacity 1 ngay khi `DOMContentLoaded`; request ảnh lần đầu chỉ của một biến thể; LCP entry không phải `/themes/noel/`; hộp các mảnh không giao `h1`, mô tả, pill, form ở 1024 / 1280 / 1440 và 375; `site_fx` đổi Sáng ↔ Tối: `transitionDuration` 0.6s; `reducedMotion: "reduce"` → `0s`, `hero-lights` `animationName: none` |
| E2E – mũ | Focus bàn phím vào thẻ đầu: lớp vòng focus (`::after`) có z-index > mũ, ảnh chụp Sáng / Tối đính kèm báo cáo; mũ hàng dưới không giao thẻ hàng trên; trang chi tiết: mũ không giao `h1`, breadcrumb |
| E2E – ô giờ | `SITE_FX`: ô Trống / Đã đặt có `::before` (dải) + `::after` (nơ); hộp pseudo (từ `getComputedStyle`) không giao hộp chữ; `SITE`: không có. Ẩn hết trang trí (`addStyleTag` `display:none` cho pseudo) → mỗi ô vẫn có chữ trạng thái + biểu tượng; ảnh chụp thang xám đính kèm cho QA (AC-03.2) |
| E2E – QR | Mở "Mã check-in" ở 375 và 1280, Sáng và Tối, `SITE`: chụp `[data-season-slot="qr-frame"]` (gồm khung), giải mã bằng `jsqr` (đã có) + `pngjs` để đọc PNG (TQ-7) → đúng chuỗi ở `[data-testid=check-in-code-text]`; dialog không cuộn ngang. Quét bằng `/staff/scan` trên điện thoại thật: QA làm tay (AC-06.4b) |
| E2E – thành công | `SITE_FX`: đặt sân → `data-gift-play`, nút "Xem đơn của tôi" bấm được ngay (click trong 100 ms đầu), confetti gỡ khỏi DOM trong 4,5 s; F5 / quay lại → không `data-gift-play`, không confetti; `SITE` → trạng thái cuối, không chunk confetti trong Network |
| Lighthouse (production) | `/` và `/venues/[slug]`, `SITE` và `SITE_FX`, Sáng và Tối; mỗi tổ hợp đo 3 lần trên production, **trung vị ≥ 90** cả 4 hạng mục (Performance, Accessibility, Best Practices, SEO); ghi 3 lần + trung vị vào `docs/lighthouse.md` |
| Tay (QA) | Quét QR bằng `/staff/scan` trên điện thoại thật Sáng / Tối; nhìn nhấp nháy ≤ 1 lần/giây và dừng sau 5 s; ảnh chụp lưới giờ thang xám |

## 7. Danh sách task

### Backend

Không có.

### Frontend – đợt 1 (mục tiêu merge 18/12)

- [ ] **FE-1** Hạ tầng: cập nhật `noel-assets.test.ts` (ngân sách gzip, ngoại lệ `data-season-deco`, TC-458 mới), quy trình chép + SVGO ảnh từ `assets/` sang `public/themes/noel/*.v1.svg`. Kiểm: `npm test` xanh với ảnh hiện có.
- [ ] **FE-2** Cảnh Hero (mục 4.3): DOM trong `page.tsx` + bọc `hero-strip`; `noel.css` trời / sao gradient, mảnh Sáng / Tối, chọn bằng `html.dark`, chuyển 0,6 s ở `site_fx`, đèn 5 s, bỏ `tree-gifts` ở Hero; test AA màu trời. Kiểm: 375 / 1024 / 1440 không đè chữ, Tối lần đầu không nháy cảnh ngày.
- [ ] **FE-3** `data-season-warm` trong `season-effects.tsx` + test.
- [ ] **FE-4** Mũ thẻ 1,5x + vòng focus đè mũ + số lưới `globals.css` (mục 4.4). Kiểm: ảnh chụp focus Sáng / Tối, 375px.
- [ ] **FE-5** Mũ lớn trang chi tiết: lớp bọc `venue-hero-hat`, bỏ mũ trong ảnh. Kiểm: không che `h1` / breadcrumb, 375px.
- [ ] **FE-6** Bảng giá: `peakSlotStarts` + test, nhãn "Cao điểm", viền kẹo gậy (mục 4.6). Kiểm: 375px không xuống dòng.
- [ ] **FE-7** Tiến trình dây đèn (mục 4.7) + test component.
- [ ] **FE-8** Minh họa thẻ Chi phí / Liên hệ (mục 4.8).
- [ ] **FE-9** Khung QR thiệp (mục 4.10) + E2E giải mã QR (cần `pngjs` devDependency – TQ-7).
- [ ] **FE-10** E2E đợt 1 (Hero, mũ, bảng giá, tiến trình, QR, 375px, CLS, LCP, Network ngoài mùa) + Lighthouse `/`, `/venues/[slug]` 4 tổ hợp (tham khảo local / CI; kết luận đạt bằng trung vị 3 lần trên production sau deploy).

### Frontend – đợt 2 (mục tiêu merge 23/12)

- [ ] **FE-11** Ô giờ hộp quà `site_fx` (mục 4.5): thuộc tính trạng thái, móc `gift-grid`, chú giải, `noel.css`. Kiểm: E2E pseudo không giao chữ, ảnh thang xám.
- [ ] **FE-12** Thành công mở quà + confetti 3,5 s (mục 4.9): `use-season-celebration.tsx`, 2 màn hình thành công, `season-confetti.tsx`, test.
- [ ] **FE-13** `PageHeader season` + `EmptyState season` + test.
- [ ] **FE-14** Đơn của tôi / Hồ sơ: vé răng cưa, tem, đầu trang, Rái Cá rỗng (mục 4.10).
- [ ] **FE-15** `/admin`, `/staff*`: đầu trang + rỗng inbox / tasks (mục 4.11).
- [ ] **FE-16** Câu mô tả Q10 + test (mục 4.12).
- [ ] **FE-17** E2E đợt 2 + Lighthouse 4 tổ hợp trên production, 3 lần mỗi tổ hợp, trung vị ≥ 90; ghi `docs/lighthouse.md`.

Phần đợt 2 chưa xong trước 24/12 → để mùa sau (Q9); mỗi đợt merge riêng, đủ test, không để luật CSS trỏ tới ảnh chưa có.

## 8. Rủi ro và cách xử lý

| Rủi ro | Cách xử lý |
| --- | --- |
| Lighthouse Mobile `/` vốn dao động 86–96 (`docs/lighthouse.md`); thêm ảnh Hero kéo tụt Performance (tiêu chí: trung vị 3 lần trên production ≥ 90) | Trời / sao là gradient; chỉ tải biến thể đang hiện; biến thể kia tải sau idle; mảnh nhỏ, ≤ 20 KB gzip / biến thể. Vẫn < 90 → gắn ảnh mảnh Hero sau `load` (cùng cơ chế `data-season-warm`, khung đầu chỉ có trời gradient đúng Sáng / Tối) |
| Ảnh Hero thành phần tử LCP | Mỗi mảnh là phần tử riêng, diện tích < 1/2 ảnh thẻ đầu; E2E kiểm LCP entry |
| Chữ Hero không đạt AA trên trời Sáng | Trời Sáng xanh đậm, test tự động chalk / màu trời; không vật sáng trong vùng chữ |
| Mũ to đè thẻ hàng trên / vòng focus | Đệm lưới trong `globals.css` (có từ lần vẽ đầu); vòng focus vẽ lại trên mũ; E2E hộp + ảnh chụp |
| Ô giờ khó đọc (chức năng chính) | Chỉ `site_fx` (Q4); không có gì dưới chữ; trạng thái không đổi màu / chữ / biểu tượng; E2E hình học + ảnh thang xám |
| QR không quét được | Không động vào hộp trắng / ảnh; khung chỉ bên ngoài; E2E giải mã 8 tổ hợp + quét tay; không đạt → bỏ khung (BR-08) |
| Nhấp nháy gây khó chịu (WCAG 2.3.1, 2.2.2) | ≤ 1 lần/giây, biên độ opacity 0,55–1, dừng sau 5 s, tắt khi giảm chuyển động; test tĩnh số lần lặp |
| Hoạt cảnh thành công che nút / chặn focus | Chỉ `transform`, `opacity` giữ 1, nút ngoài phần chuyển động, confetti `pointer-events:none` |
| Firefox không có `blocking="render"`: `noel.css` tới trễ | Chỉ trang trí (không bố cục) đến trễ 1 nhịp như TQ-3 cũ; luật bố cục duy nhất (lưới thẻ) ở `globals.css`; nhãn "Cao điểm" hiện / ẩn bằng `globals.css` |
| `globals.css` vượt 2 KB | Không thêm luật mới, chỉ đổi số; test TC-432 |
| Antigravity giao trễ | Mỗi hạng mục chạy độc lập; thiếu hình → không khai báo `url()`, Hero giữ bản cũ; ghi progress.md |
| `mask` / `clip-path` trình duyệt cũ | Safari ≥ 15.4 / Chrome / Firefox hiện đại hỗ trợ `mask` không tiền tố; thêm `-webkit-mask` cho Safari; không hỗ trợ → thẻ vuông như cũ (trang trí, không ảnh hưởng chức năng) |
| Đổi tên hook confetti làm vỡ test cũ | Đổi tên + cập nhật test cùng task FE-12; giữ `shouldFireConfetti`, `confettiKey` |

## 9. Quyết định kiến trúc

- [ADR-0026](../../adr/0026-trang-tri-theo-mua-gan-bang-data-attribute-va-canh-hero-ghep-manh.md): gắn trang trí theo mùa bằng thuộc tính `data-*` + phần tử trang trí rỗng (ảnh chỉ trong CSS chủ đề); cảnh Hero ghép mảnh + gradient để không thành LCP và giữ AA; ngoại lệ tuyết vẽ tĩnh trên cây ở Hero Sáng.

## 10. Câu hỏi kỹ thuật (đã chốt)

Tất cả đã chốt ngày 2026-12-12 (chủ dự án đồng ý mọi đề xuất). Q1–Q12 của BA cũng đã chốt theo đề xuất; nếu sau này đổi, chỗ phải sửa ghi trong mục tương ứng (Q2 / Q4: bảng 4.2; Q3: 4.3, 4.4; Q5: 4.5; Q6: 4.6; Q7: 4.3, 4.7; Q8: 4.10; Q9: mục 7; Q10: 4.12; Q11, Q12: mục 5).

- [x] **TQ-1 – Mâu thuẫn nhấp nháy ở `SITE`:** BR-03 nói `SITE` có "đèn cây nhấp nháy", AC-01.4 nói "Given mức `SITE` hoặc giảm chuyển động … đèn không nhấp nháy". *Đề xuất:* theo BR-03 (cả `SITE` và `SITE_FX` nhấp nháy ≤ 5 s, như dây đèn header đang nhấp nháy ở `SITE`); chỉ giảm chuyển động mới đứng yên. BA sửa câu AC-01.4 thành "Given mức `SITE` Then đổi cảnh tức thì; Given giảm chuyển động Then … đèn không nhấp nháy". **Đã chốt (2026-12-12): theo đề xuất.**
- [x] **TQ-2 – QR ở màn hình đặt thành công (Q8, AC-05.2):** màn hình thành công hiện **không có QR** (QR chỉ trong hộp thoại "Mã check-in" ở Đơn của tôi). *Đề xuất:* khung thiệp chỉ ở hộp thoại; không thêm QR vào màn hình thành công (sẽ là chức năng mới, cần API mã check-in ngay sau đặt). BA bỏ chữ "QR" ở AC-05.2 / AC-06.3. **Đã chốt (2026-12-12): theo đề xuất.**
- [x] **TQ-3 – Quiet zone "≥ 4 module như hiện tại" (BR-08):** thực tế ảnh QR có lề 2 module + đệm trắng 8 px (≈ 3,5–4 module tuỳ độ dài mã). *Đề xuất:* lấy hiện trạng làm chuẩn ("toàn bộ hộp trắng hiện có là vùng cấm trang trí"), không đổi QR; đạt khi qua 2 cách quét AC-06.4. **Đã chốt (2026-12-12): theo đề xuất.**
- [x] **TQ-4 – Cảnh Hero ghép mảnh thay vì một tranh lớn:** *Đề xuất* như mục 4.3 (trời gradient CSS + cây / trăng / mặt trời SVG nhỏ, vật sáng chỉ ở góc phải, trời Sáng xanh đậm để chữ trắng đạt AA). Hệ quả: Antigravity vẽ mảnh (mục 5), không vẽ cả cảnh; cảnh "ban ngày" sẽ là trời xanh đậm, không phải xanh nhạt. **Đã chốt (2026-12-12): theo đề xuất.**
- [x] **TQ-5 – Tải trước biến thể còn lại của Hero ở `SITE_FX`:** *Đề xuất:* sau `load` + idle (thêm ≤ 20 KB, không ảnh hưởng LCP); `SITE` tải khi bấm. **Đã chốt (2026-12-12): theo đề xuất.**
- [x] **TQ-6 – AC-02.4 nhắc "nút quay lại / chia sẻ, chấm chuyển ảnh":** trang chi tiết hiện không có các phần này. *Đề xuất:* kiểm không che `h1`, breadcrumb, bộ ảnh nhỏ; khi sau này thêm nút trên ảnh thì xem lại vị trí mũ. **Đã chốt (2026-12-12): theo đề xuất.**
- [x] **TQ-7 – Thư viện đọc PNG cho test giải mã QR:** `jsqr` đã có; `pngjs` đang nằm trong `node_modules` qua gói khác. *Đề xuất:* thêm `pngjs` + `@types/pngjs` vào **devDependencies** (chỉ test E2E), không dùng `sharp` (phụ thuộc bản build native). **Đã chốt (2026-12-12): theo đề xuất.**
- [x] **TQ-8 – Mũ cỡ lớn:** *Đề xuất:* đợt 1 dùng lại `santa-hat.v1.svg` phóng to (vector, đủ nét); Antigravity vẽ `santa-hat-lg` thì thay, tăng `v`. **Đã chốt (2026-12-12): theo đề xuất.**
- [x] **TQ-9 – Minh họa đầu trang `/account*`, `/admin`, `/staff*` chỉ hiện ≥ 1024px:** khoảng đệm trên ở < lg chỉ 24 px và vùng phải có nút thao tác. *Đề xuất:* ≥ lg, cao 32 px trong dải đệm 40 px; < lg ẩn (BR-10 cho phép). **Đã chốt (2026-12-12): theo đề xuất.**
- [x] **TQ-10 – Thẻ đơn "răng cưa":** *Đề xuất:* khuyết bán nguyệt hai mép trái / phải (kiểu cuống vé) thay cho răng cưa cả mép, ít rủi ro cắt nội dung và vòng focus; Antigravity / chủ dự án chọn khác thì chỉ đổi `mask` trong `noel.css`. **Đã chốt (2026-12-12): theo đề xuất.**
