# Thiết kế: Nâng cấp giao diện đợt 2 (bảng giá, thẻ cụm sân, hiệu ứng check-in)

- **Slug:** `ui-polish-2`
- **Trạng thái:** Nháp (2026-12-15). Viết theo đề xuất Q1–Q12 của requirements.md, chủ dự án chưa trả lời.
- **Yêu cầu:** [requirements.md](requirements.md)
- **Google Doc:** không dùng
- **Giao diện:** không Figma. Chủ dự án bỏ Figma cho lộ trình nâng cấp, kể cả `/venues/[slug]`.
- **ADR:** [ADR-0034](../../adr/0034-phan-hoi-quet-check-in-web-audio-rung-va-phan-loai-o-web.md)

## 1. Tóm tắt giải pháp

Chức năng này chỉ sửa frontend (`web/`). **Không đổi API, database, quyền.** Có ba phần:

1. **Bảng giá `/venues/[slug]`.** Làm lại theo dạng (A):
   - mỗi nhóm ngày là một thẻ, mỗi khung giờ là một hàng, giá 18px;
   - nhãn "Cao điểm" / "Giá tốt" hiện quanh năm, tính từ dữ liệu `priceTable` đang có;
   - có bộ chọn sân ngay trong khối, dùng chung trạng thái với lưới giờ;
   - từ 1024px trang chia 2 cột, bảng giá dính bên phải. Dưới 1024px có link "Xem bảng giá".
2. **Thẻ cụm sân `/`, `/venues`.** Vẫn là Server Component, 0 byte JS thêm:
   - bố cục mới, giá to hơn, dòng tình trạng "tối nay" thành nhãn nổi trên ảnh;
   - hiệu ứng rê chuột rõ hơn, nhưng vẫn ≤ 0,3 s.
3. **`/staff/scan`.**
   - Kết quả quét được phân loại ở web thành các trạng thái có màu, biểu tượng và tiêu đề riêng.
   - Check-in thành công có hiệu ứng dấu tích ≤ 1 s.
   - Rung bằng `navigator.vibrate`; tiếng tổng hợp bằng Web Audio, không tải file.
   - 2 công tắc lưu trong localStorage.
   - Mỗi thông báo chỉ được đọc 1 lần.

Lớp Noel giữ nguyên, áp lên bố cục mới qua các móc hiện có (Q1). Chỉ sửa vài selector và vị trí trong `noel.css`.

## 2. API

**Không thêm, không sửa endpoint.** Phần web dùng các endpoint có sẵn sau:

| Method | Đường dẫn | Quyền | Dùng ở | User story |
| --- | --- | --- | --- | --- |
| GET | `/api/venues/:slug` (qua `getVenue`, ISR 300 s) | công khai | bảng giá (`courts[].priceTable`), thẻ | US-01, US-03 |
| GET | `/api/venues` (danh sách, `fromPrice`, `freeCourtsTonight`) | công khai | thẻ cụm sân | US-02 |
| POST | `/api/staff/check-in-codes/verify` | STAFF, ADMIN | quét mã | US-05 |
| POST | `/api/staff/bookings/:id/check-in` (qua `useCheckIn`) | STAFF, ADMIN | check-in | US-04 |
| POST | hoàn tác check-in (qua `useUndoCheckIn`) | STAFF, ADMIN | toast "Hoàn tác" | US-04 |

### 2.1 Ánh xạ kết quả xác minh / check-in → trạng thái hiển thị (đọc từ code, 2026-12-15)

Đọc `checkInCode.service.ts > verifyCodeForStaff` cho thấy hai điểm **khác với giả định trong AC-05.2**:

- **Verify không bao giờ ném `CHECK_IN_CODE_UNAVAILABLE`.** Mã này chỉ có ở API của khách (`getMyCheckInCode`). Khi đơn đã huỷ hoặc đã nhận sân, verify vẫn trả **200** kèm `status = CANCELLED | CHECKED_IN`. Vì vậy "mã đã dùng" đến theo 2 đường:
  1. verify trả 200 với `status = CHECKED_IN`;
  2. bấm Check-in thì API trả 409 `BOOKING_ALREADY_CHECKED_IN`, vì có người khác vừa check-in trước.
- **`NOT_FOUND` sau khi chữ ký HMAC hợp lệ nghĩa là đơn nằm ngoài phạm vi cụm của nhân viên.** Lý do:
  - mã chỉ hợp lệ khi do hệ thống ký (ADR-0015);
  - app không xoá đơn (không có `booking.delete` ngoài code sinh tự động);
  - `bookingScopeWhere` lọc theo `staff_venues`. ADMIN không bao giờ nhận 404 này.

**Quyết định (ADR-0034):** phân loại ở web, **không thêm mã lỗi API**. Lý do:
- Một mã riêng như `BOOKING_OUT_OF_SCOPE` không cho người quét biết thêm điều gì. Họ đã cầm mã có chữ ký hợp lệ, nên việc đơn tồn tại vốn đã rõ.
- Nhưng mã riêng buộc phải sửa BE, OpenAPI, Postman và test.
- `NOT_FOUND` vẫn giữ một nghĩa duy nhất ở endpoint này.

Hàm thuần `scanOutcomeOfError(error)` và `scanOutcomeOfBooking(booking)` nằm trong `web/src/features/check-in/scan-outcome.ts`:

| Nguồn | Điều kiện | Trạng thái (`kind`) | Tiêu đề | Tông màu, biểu tượng | Phản hồi (nếu bật) |
| --- | --- | --- | --- | --- | --- |
| verify 200 | `status = CONFIRMED` (kể cả chưa tới giờ / đã kết thúc – AC-05.4) | `valid` | "Mã hợp lệ" | xanh dương, `ScanCheck` | rung 50 ms, không tiếng |
| verify 200 | `status = CHECKED_IN` | `used` | "Mã đã dùng" + "Đơn này đã check-in lúc HH:mm" (`checkedInLine`) | xám, `Info` | rung lỗi, tiếng lỗi |
| verify 200 | `status = CANCELLED` | `cancelled` | "Đơn đã huỷ" | xám, `Info` | rung lỗi, tiếng lỗi |
| verify 200 | `status = PENDING` | `pending` | "Đơn chưa xác nhận" | cam, `Clock` | rung lỗi, tiếng lỗi |
| verify lỗi | `INVALID_CHECK_IN_CODE`, `BAD_REQUEST` | `invalid` | "Mã không hợp lệ" | **đỏ** (chỉ loại này), `CircleX` | rung lỗi, tiếng lỗi |
| verify lỗi | `CHECK_IN_CODE_UNAVAILABLE` (phòng hờ, hiện API không trả) | `used` | "Mã đã dùng hoặc đơn đã huỷ" | xám, `Info` | rung lỗi, tiếng lỗi |
| verify lỗi | `NOT_FOUND` | `wrong-venue` | "Đơn không thuộc cụm sân của bạn" | cam, `TriangleAlert` | rung lỗi, tiếng lỗi |
| verify lỗi | `CHECK_IN_CODE_NOT_TODAY` | `not-today` | "Không đúng ngày chơi" | cam, `CalendarX2` | rung lỗi, tiếng lỗi |
| verify lỗi | `CHECK_IN_CODE_EXPIRED` | `expired` | "Mã đã hết hạn" | cam, `Clock` | rung lỗi, tiếng lỗi |
| verify lỗi | `FORBIDDEN` | `forbidden` | "Không có quyền quét mã" | xám, `ShieldX`, không "Thử lại" | không. Vẫn `router.refresh()` như hiện tại |
| verify lỗi | mạng, 5xx, 429, mã lạ | `temporary` | "Chưa kiểm tra được mã" + "Thử lại" | xám, viền đứt, `WifiOff` | rung lỗi, tiếng lỗi |
| verify lỗi | 401 | (không hiện) | `useAuthRedirect` chuyển `/login` | | không |
| check-in 200 | | `success` | "Đã check-in" | xanh lá (primary), dấu tích vẽ | rung 200 ms, tiếng "ting" |
| check-in lỗi | mọi `outcome.kind` `inline` / `toast` của `checkInErrorOutcome` (gồm `BOOKING_ALREADY_CHECKED_IN`) | giữ thẻ, thêm câu lỗi trong thẻ như hiện tại | | | rung lỗi, tiếng lỗi |
| check-in lỗi | `login`, `forbidden` | như hiện tại | | | không |

Câu chi tiết dưới tiêu đề vẫn lấy từ `VERIFY_ERROR_MESSAGES`, không đổi chữ. Riêng `NOT_FOUND`, câu cũ ("Đơn này không thuộc cụm sân bạn được phân công.") giữ nguyên.

## 3. Database

**Không thay đổi**, không có migration, không có ERD mới.

## 4. Frontend

| Màn hình | Đường dẫn | Server / Client | Dữ liệu | Ghi chú |
| --- | --- | --- | --- | --- |
| Chi tiết cụm sân | `/venues/[slug]` | Server, ISR 300 s. `PriceTable` vẫn là Client nhưng render sẵn HTML trên server | `getVenue` | SEO không đổi (BR-02); 1 `h1`; bảng giá mọi sân có trong HTML |
| Trang chủ | `/` | Server | `getFeaturedVenues` (như cũ) | chỉ đổi thẻ + khoảng cách lưới |
| Tìm sân | `/venues` | Server | như cũ | chỉ đổi thẻ; 4 trạng thái giữ như cũ, skeleton khớp thẻ mới |
| Quét mã check-in | `/staff/scan` | Client | verify, check-in, hoàn tác | `robots: noindex` có sẵn ở layout `/staff` |

Không màn hình nào cần Figma (chủ dự án bỏ Figma cho lộ trình nâng cấp).

### 4.1 Bảng giá (US-01, BR-04) – `features/browse/components/price-table.tsx` (sửa, Client)

**Dữ liệu:** lấy `venue.courts[].priceTable` đã có trong `getVenue`, **không thêm API**. Nhóm ngày và nhãn nhóm giữ `priceGroupLabel`. Tiền định dạng qua `lib/format.ts`.

**Quy tắc nhãn** (hàm thuần mới `priceTiers(slots)` trong `features/browse/price-groups.ts`). So tiền bằng `BigInt` qua `vndToBigInt` (không dùng `Number`):
1. Bỏ khung có giá sai dạng.
2. Còn < 2 khung, **hoặc** mọi khung cùng giá → trả `Map` rỗng (không nhãn).
3. `max` = giá cao nhất, `min` = giá thấp nhất của **nhóm ngày đó**.
4. Khung có giá = `max` → `"peak"` ("Cao điểm"). Khung có giá = `min` → `"value"` ("Giá tốt"). Nhiều khung cùng mức thì gắn cho tất cả. Khung ở giữa không nhãn.
5. Trả về `Map<startTime, "peak" | "value">`.

`peakSlotStarts` giữ lại để không phá chỗ khác: viết lại thành `new Set(keys có "peak")`, test TC-532 phần hàm vẫn pass.

**Cấu trúc HTML** (thay cho mỗi sân một `section` như hiện tại):

```
section#bang-gia  [data-tour=venue-price-table] aria-labelledby="price-title" data-reveal
  h2#price-title.type-h2        "Bảng giá · " + courtLabel(sân đang chọn)   (SSR: sân đầu)
  CourtPicker (radiogroup "Chọn sân xem bảng giá")   – chỉ khi ≥ 2 sân
  div[role=group][aria-label="Bảng giá Sân 1 · Pickleball"] hidden?   – MỖI sân một khối, sân không chọn: hidden
    div[data-season-slot=price-table].relative.rounded-2xl.border.bg-card.p-3 @container
      ul.grid.gap-3 @[34rem]:grid-cols-2 @[52rem]:grid-cols-3   (thẻ nhóm cao bằng nhau)
        li > article.rounded-xl.bg-muted/50.p-3 (thẻ nhóm)
          h3 "Thứ 2 – Thứ 6"
          ul > li (hàng)  hoặc  p "Chưa nhận đặt"
    (sân không có khung giá nào) p "Sân này chưa có bảng giá"
```

- **Một `section` với `h2` động**, không phải mỗi sân một `section`. Bộ chọn sân phải nằm **ngoài** các khối bị `hidden`. Nếu đặt nó trong khối của từng sân thì khi phím ← → đổi sân, khối chứa nút đang focus bị ẩn và focus bị mất.
  - Thứ tự đọc là `h2` → bộ chọn → bảng của sân.
  - HTML server vẫn có bảng của **mọi** sân (venue-browse AC-05.1). Tên từng sân nằm ở chữ của nút chọn sân và `aria-label` của khối.
  - Móc tour `venue-price-table` giờ chỉ còn 1 phần tử, ổn định hơn.
- **Hàng (AC-01.1, AC-01.6):** `li.flex.min-h-11.items-center.justify-between.gap-3.py-2` (≥ 44px), có `border-b` giữa các hàng.
  - Bên trái: giờ `text-sm sm:text-base tabular-nums text-foreground/80` "05:00 – 17:00", nhãn bậc giá đặt dưới giờ (cỡ 12px, `font-semibold`).
  - Bên phải: giá `text-lg font-semibold tabular-nums` "120.000 ₫" + `span.text-xs.text-muted-foreground` "/giờ".
  - Phần nhìn thấy có `aria-hidden="true"`. Thêm một `span.sr-only` chứa câu liền mạch do `priceRowSpeech(slot, tier)` tạo, ví dụ "05:00 đến 17:00, 120.000 đồng một giờ, Giá tốt".
  - Hàm mới `formatVndSpoken` trong `lib/format.ts` dùng `Intl.NumberFormat('vi-VN')` với style decimal, rồi nối " đồng".
- **Nhãn bậc giá:** `span[data-price-tier="peak"|"value"]`, là chữ thật, **không còn `data-season-part="noel"`** (Q6: hiện quanh năm). Màu lấy từ token mới trong `globals.css` (`:root` / `.dark`), đạt AA, có unit test bằng `lib/contrast.ts`:

  | Token | Sáng | Tối |
  | --- | --- | --- |
  | `--tier-peak` / `--tier-peak-fg` | `#fef3c7` / `#92400e` | `#2b2109` / `#fcd34d` |
  | `--tier-value` / `--tier-value-fg` | `#eef4f0` / `#0a4a28` | `#172a1f` / `#cdebda` |

- **Bộ chọn sân:** dùng lại `CourtPicker` của `court-grid.tsx`. Sửa nó thành dạng tổng quát, nhận `items: { id; label }[]` thay cho `CourtCells`. Thêm prop `size="lg"` cho nút `h-11` (≥ 44px). Chọn sân gọi `select(id)` của `useCourtSelection`, nên **đồng bộ hai chiều** với lưới giờ: tab sân ở mobile và hàng bảng ở desktop.
  - Nếu sân đang chọn không có trong `courts` thì về sân đầu (như hiện tại).
  - Cụm chỉ có 1 sân thì không hiện bộ chọn.
- **Đổi sân (AC-01.3):** khối của sân mới mờ dần vào bằng `motion-safe:animate-[page-in_200ms_ease-out]`, dùng lại keyframe `page-in` có sẵn (chỉ `opacity`). Không dùng `animate-in` của tw-animate vì nó dùng `transform`. Nội dung phía trên khối không đổi, nên trang không cuộn lệch.
- **Rỗng (AC-01.4):** "Chưa nhận đặt" giữ nguyên. Sân không có khung giá nào → `p` "Sân này chưa có bảng giá". Cụm không có sân → trang giữ `EmptyState` như cũ (`PriceTable` không render).
- **Noel (AC-01.7):** viền kẹo gậy vẫn ở `[data-season-slot="price-table"]::before`, giờ là khung `rounded-2xl` bọc các thẻ nhóm, có `p-3` nên không che chữ. Nhãn ruy băng chuyển selector từ `[data-season-part="noel"]` sang `[data-price-tier="peak"]`, thêm `background: var(--season-accent-soft); color: var(--season-accent-soft-fg)`. Cặp màu này đã có test AA. Ngoài mùa và mức `TOGGLE`: `noel.css` không tải nên không có viền kẹo gậy, không có ruy băng, chỉ có nhãn mặc định.

### 4.2 Bố cục `/venues/[slug]` (US-03, Q5) – `app/venues/[slug]/page.tsx`, `venue-info.tsx` (sửa, Server)

```
Breadcrumbs
VenueInfo (cả bề ngang, như cũ)                     ← thêm link "Xem bảng giá" (lg:hidden)
div.grid.gap-8.lg:grid-cols-[minmax(0,1fr)_340px].xl:grid-cols-[minmax(0,1fr)_380px].lg:items-start
  CourtSelectionProvider
    div.min-w-0 > Suspense > AvailabilitySection       (cột trái)
    PriceColumn (div, cột phải – không dùng aside vì section#bang-gia đã có h2)
      div.lg:sticky.lg:top-6.lg:max-h-[calc(100dvh-3rem)].lg:overflow-y-auto.lg:p-1 [tabIndex=0 chỉ khi tràn]
        PriceTable
```

- Thứ tự DOM vẫn là thông tin → lưới giờ → bảng giá, khớp thứ tự đọc và thứ tự Tab (AC-03.1). Dưới 1024px trang giữ một cột như hiện tại.
- **Sticky:** cột phải có `lg:self-start lg:sticky lg:top-6`. Header không dính (`site-header` có `relative`), nên `top-6` là đủ.
  - Bảng giá dài hơn khung nhìn → cuộn trong cột, nhờ `max-h` + `overflow-y-auto`.
  - Vùng cuộn cần `tabIndex={0}` + `aria-labelledby="price-title"` để dùng bàn phím được (axe `scrollable-region-focusable`). Gắn 2 thuộc tính này bằng `ResizeObserver` nhỏ **chỉ khi** nội dung tràn. Như vậy khối không thừa một điểm dừng Tab khi không cần cuộn.
  - `p-1` để viền kẹo gậy (`inset:-1px`) không bị cắt.
- **Cột phải 340 / 380px** nên các thẻ nhóm xếp dọc. Container query `@[34rem]` chỉ bật 2–3 cột khi khối rộng ≥ 544px, tức ở khổ 640–1023px khi bảng giá nằm dưới lưới giờ. Đây là chênh có chủ đích so với AC-01.5 ở ≥ 1024px, xem TQ-4.
- Bảng sân × giờ ở desktop (`court-table.tsx`) đã cuộn ngang trong khung riêng. Cột trái hẹp hơn thì chỉ hiện ít cột giờ hơn, không vỡ bố cục, và việc tự cuộn tới giờ hiện tại vẫn đúng.
- **Link "Xem bảng giá"** nằm trong `VenueInfo`, ngay sau dòng "Giá từ …": `<a href="#bang-gia" className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline underline-offset-4 focus-ring lg:hidden">Xem bảng giá</a>`.
  - Đây là thẻ `a` thường, không cần JS, không gọi `headers()`, nên ISR giữ nguyên.
  - `section#bang-gia` có `scroll-mt-4`.
  - Không đặt `scroll-behavior: smooth` (tránh chuyển động khi bật giảm chuyển động).
- `h1`, metadata, JSON-LD, breadcrumb, `revalidate = 300` **không đổi** (AC-03.4).

### 4.3 Thẻ cụm sân (US-02, BR-05) – `features/browse/components/venue-card.tsx` (sửa, Server)

**Thứ bậc thông tin**, từ trên xuống:

```
div[data-season-slot=venue-card][data-reveal]  (lớp bọc cho mũ – giữ nguyên)
  article[data-tour=venue-card].group.rounded-2xl.border.bg-card ...
    VenueCardMedia 16:10 [data-season-slot=venue-cover]   (giữ, ảnh next/image)
      TonightPill  – nổi ở GÓC DƯỚI TRÁI ảnh (absolute bottom-2 left-2)
    div.p-4.flex.flex-col.gap-2
      h3 font-heading 1.375rem/1.75rem line-clamp-2  > Link (after:inset-0 – cả thẻ một link)
      p địa chỉ (MapPin, truncate, title)
      p giờ mở cửa (Clock)
      ul chip môn (flex-wrap)
      div.mt-auto.flex.items-end.justify-between.border-t.pt-3
        p  "Từ" (text-xs muted) + giá font-heading text-2xl font-bold tabular-nums + "/giờ" (text-xs)
           | "Chưa có giá"
        span[aria-hidden] "Xem sân" + ArrowRight (text-sm font-medium text-primary)
```

- **Nhãn "tối nay" trên ảnh:** `TonightPill` (mới, cùng file) lấy dữ liệu như `TonightLine`.
  - Còn sân: `rounded-full bg-card/95 px-2.5 py-1 text-xs font-semibold text-primary shadow-sm` + chấm xanh `aria-hidden` + chữ "Còn 3 sân trống tối nay".
  - Hết sân: chữ `text-muted-foreground` "Tối nay đã kín sân".
  - `null` → không render.
  - Nền gần đặc (`bg-card/95`) nên đạt AA trên mọi ảnh. Nhãn đặt ở góc **dưới trái**, tránh mũ Santa (góc trên trái) và tuyết đọng (góc trên phải, chỉ ở Tối) (AC-02.6).
  - `TonightLine` vẫn export (có thể nơi khác dùng) nhưng thẻ không dùng nữa.
- **Giá:** tách số và đơn vị (`formatVnd` + "/giờ") để số to hơn, không dùng `formatPricePerHour` một khối. Ở 375px, giá và tình trạng tối nay nằm trong ảnh và hàng cuối của thẻ (~380px), trong khung 812px (AC-02.1).
- **Link:** vẫn chỉ có link ở tên. "Xem sân →" là chữ trang trí `aria-hidden` nên tên đọc vẫn là tên cụm sân (AC-02.2).
- **Hiệu ứng (AC-02.2, AC-03.2):** `transition-[box-shadow,border-color,translate] duration-300` trên `article`.
  - Rê chuột hoặc `focus-within`: `motion-safe:-translate-y-1` (4px, thuộc tính `translate` của Tailwind v4, không dùng `transform`) + `shadow-lg` + `border-primary/40`.
  - Ảnh: `motion-safe:group-hover:scale-105 group-focus-within:scale-105`, `duration-300` (thuộc tính `scale`).
  - Mũ Noel: sửa `noel.css` mục hover thành `translateY(-4px) rotate(-17deg)` để mũ đi cùng thẻ. Áp thêm cho `:focus-within`.
  - Hiện dần theo lô dùng `RevealObserver` có sẵn: trễ 60 ms, tối đa 5 bậc, tức thẻ thứ 6 là bậc cuối (`REVEAL_MAX_STEPS = 5`). Như vậy thẻ thứ 7 trở đi không trễ thêm (AC-03.2). Không sửa `reveal.ts`.
  - Thẻ `priority` (ảnh LCP) không gắn `data-reveal`, như cũ.
- **Ảnh (AC-02.3):** giữ `VenueCardMedia` và `VENUE_CARD_SIZES`. Bề ngang thẻ không đổi vì lưới giữ số cột, nên `sizes` vẫn đúng. Giữ `priority` / `preload` / `fetchPriority` và nhánh ảnh tải lên / thư viện / SVG. Khung `aspect-[16/10]` nên CLS = 0.
- **Bo góc** `rounded-xl` → `rounded-2xl`. Vòng focus Noel (`::after inset:-4px; border-radius:16px`) phải đổi `border-radius` theo, thành `calc(var(--radius) * 1.8 + 4px)`.
- **Skeleton (AC-02.4):** `VenueCardSkeleton` làm lại cùng khung: ảnh 16:10 → `h-7` tên → `h-5` địa chỉ → `h-5` giờ → `h-6` chip → hàng cuối `border-t pt-3` có `h-8` giá. Chênh ≤ 4px so với thẻ có tên 1 dòng, có test đo ở E2E 1280px và 375px. Lưới, số thẻ và `VenueGridSkeleton` giữ nguyên.
- **375px (AC-02.5):** thẻ rộng 100% (lưới có sẵn); tên `line-clamp-2`; chip `flex-wrap`; hàng giá `flex-wrap gap-2` để "Xem sân" xuống dòng nếu thiếu chỗ.
- **Noel:** giữ đúng 4 móc `venue-card`, `venue-cover`, `venue-grid` (khoảng chừa ở `globals.css`, không đổi) và `venues-empty`.

### 4.4 `/staff/scan` (US-04, US-05) – `features/check-in/` (Client)

**Máy trạng thái hiển thị.** Mở rộng `Phase` có sẵn trong `scan-page.tsx`:

```ts
type Phase =
  | { kind: "scan" }
  | { kind: "verifying" }
  | { kind: "result"; booking; serverTime; receivedAt;
      verifiedStatus: BookingStatus;          // trạng thái lúc xác minh → valid / used / cancelled / pending
      celebration: number | null }            // số lần check-in thành công trong phiên xem đơn này (key phát lại hiệu ứng)
  | { kind: "error"; outcome: ScanErrorKind; message: string; code: string };
```

```mermaid
stateDiagram-v2
    [*] --> scan
    scan --> verifying: quét / nhập mã
    verifying --> valid: 200, CONFIRMED
    verifying --> used: 200, CHECKED_IN / CANCELLED / PENDING
    verifying --> error: lỗi (invalid, wrong-venue, not-today, expired, forbidden, temporary)
    error --> verifying: Thử lại (chỉ temporary)
    error --> scan: Quét mã khác
    used --> scan: Quét tiếp
    valid --> checkingIn: bấm Check-in
    checkingIn --> success: 200 (celebration += 1)
    checkingIn --> valid: lỗi (câu lỗi trong thẻ, rung lỗi)
    success --> valid: Hoàn tác thành công (celebration = null, không phản hồi)
    success --> scan: Quét tiếp
    valid --> scan: Quét tiếp
```

- `valid`, `used`, `success` đều là phase `result`. Phần trình bày suy ra bằng `resultTone(phase, displayedBooking)`:
  - `success`: `celebration !== null` **và** trạng thái thật (không phải lớp phủ lạc quan) là `CHECKED_IN`;
  - ngược lại: `scanOutcomeOfBooking(verifiedStatus)`.
- Lớp phủ lạc quan `applyPendingToOne` hiện `CHECKED_IN` trong lúc chờ, nhưng **không** chạy hiệu ứng. Hiệu ứng chỉ chạy trong `onSuccess` (BR-08).
- **Thẻ kết quả** (`scan-result-card.tsx`, sửa): thêm **dải đầu thẻ** `ScanResultBanner` theo tông. Có viền trái 4px + nền nhạt + biểu tượng + tiêu đề `text-base font-semibold`. Phần thân thẻ giữ nguyên. Lớp tông lấy từ bảng `SCAN_TONE_CLASS` trong `scan-outcome.ts`. Bảng này dùng bảng màu Tailwind cố định, không dùng biến mùa, nên giống nhau ở 6 tổ hợp (AC-04.8):

  | Tông | Sáng (nền / chữ / biểu tượng) | Tối |
  | --- | --- | --- |
  | `info` (valid) | `sky-50` / `sky-900` / `sky-700`, viền `sky-600` | `sky-950/60` / `sky-100` / `sky-300`, viền `sky-400` |
  | `neutral` (used, cancelled, forbidden, temporary) | `muted` / `foreground` / `muted-foreground` | như trên (token) |
  | `warning` (wrong-venue, not-today, expired, pending) | `amber-50` / `amber-900` / `amber-700`, viền `amber-600` | `amber-950/50` / `amber-100` / `amber-300` |
  | `danger` (invalid) | `red-50` / `red-800` / `red-700`, viền `red-600` | `red-950/50` / `red-100` / `red-300` |
  | `success` | `secondary` / `secondary-foreground`, đĩa `primary` + dấu tích `primary-foreground` | token tối có sẵn |

  Mọi cặp chữ / nền ≥ 4,5:1, biểu tượng ≥ 3:1. Kiểm bằng unit test `scan-tones.contrast.test.ts` (giá trị hex cố định của Tailwind) và axe ở E2E. Nền `--card` của Noel `SITE_FX` tối (`#0f1e16`) chỉ ảnh hưởng thân thẻ, dải đầu có nền riêng.
- **Thẻ lỗi** (`ScanErrorState`, tách khỏi `scan-page.tsx` sang `components/scan-error-state.tsx`): cùng khung dải theo tông như trên + câu chi tiết + nút. "Thử lại" chỉ có ở `temporary`; "Quét mã khác" luôn có. Giữ `role="alert"`.
- **AC-05.4:** chưa tới giờ / đã kết thúc vẫn là tông `valid`. Dòng "Mở check-in lúc 17:45" / "Đơn đã kết thúc" thêm biểu tượng `Clock` (`aria-hidden`).

**Hiệu ứng thành công** (`components/check-in-success.tsx` + `check-in-success.css`, mới, Q8 mức vừa). Phần này nằm trong thẻ, thay dải đầu khi tông là `success`:

```
div.relative (dải success, nền secondary)
  span[aria-hidden].relative.size-14
    span.checkin-ring   – vòng lan: scale 1 → 1.8, opacity .45 → 0, 700 ms, trễ 150 ms, 1 lần
    span.checkin-disc   – đĩa primary: scale .6 → 1, 250 ms (thuộc tính `scale`)
      svg > path.checkin-tick (pathLength=1) – stroke-dashoffset 1 → 0, 400 ms, trễ 120 ms
  div
    h2#checkin-done.font-heading.text-2xl "Đã check-in"
    p "Nguyễn Văn An · Sân 1 · 18:00 – 19:00"
```

- Tổng thời gian ≤ 850 ms (≤ 1,0 s – BR-06), chạy 1 lần, không lặp, không nhấp nháy. Phát lại bằng `key={celebration}`.
- `@keyframes` chỉ nằm trong `@media (prefers-reduced-motion: no-preference)`. Khi giảm chuyển động: đĩa + dấu tích hiện tĩnh ngay (`stroke-dashoffset: 0`), không có vòng (AC-04.7).
- Lớp trang trí có `pointer-events: none` + `aria-hidden`. Thẻ vẫn ở vị trí cũ nên "Quét tiếp" và toast "Hoàn tác" bấm được ngay (BR-08, AC-04.5). Hiệu ứng nằm trong thẻ nên không che toast.
- File CSS chỉ được import bởi `check-in-success.tsx`, nên chỉ tải ở `/staff/scan`. Không thêm trang trí Noel (Q2, noel-nang-cao BR-10).
- Thẻ đổi sang thành công ngay trong `onSuccess` (chỉ `setState`), < 0,3 s sau khi có response (AC-04.1).

**Đọc 1 lần (AC-04.2):**
- **Bỏ `aria-live="polite"` bọc cả vùng kết quả.** Nó hiện khiến cả thẻ được đọc lại mỗi lần đổi, và lỗi bị đọc 2 lần (alert nằm trong live region).
- Thêm `ScanAnnouncer` (`components/scan-announcer.tsx`): `div role="status" className="sr-only"`, nhận **một** câu cho mỗi lần chuyển trạng thái. Đặt lại rỗng rồi gán câu ở frame sau, để quét lại cùng mã vẫn được đọc.
  - `valid`: "Mã hợp lệ. Đơn #000123, Nguyễn Văn An, Sân 1, 18:00 – 19:00".
  - `used` / `cancelled` / `pending`: tiêu đề + câu chi tiết.
- Lỗi xác minh: chỉ đọc qua `role="alert"` của `ScanErrorState`.
- **Check-in thành công: `ScanAnnouncer` không nói gì.** Câu "Đã check-in đơn #000123 – Nguyễn Văn An" chỉ được đọc qua vùng `aria-live` của toast (sonner, `useCheckedInToast` có sẵn). Hoàn tác đọc qua toast "Đã hoàn tác…" có sẵn.
- **Focus:**
  - Nút "Check-in" biến mất sau khi thành công, nên focus chuyển sang nút **"Quét tiếp"** (`ref.focus()` khi `celebration` tăng). Không chuyển tới tiêu đề "Đã check-in", vì nếu vậy trình đọc màn hình sẽ đọc "Đã check-in" ngay trước câu toast gần giống hệt (xem TQ-3).
  - Tab từ đây tới được toast "Hoàn tác" (sonner, Alt+T).
  - Sau khi hoàn tác, nút "Check-in" hiện lại, focus giữ nguyên ở "Quét tiếp".

**Rung và tiếng (BR-07, Q9, ADR-0034).** Thư mục mới `features/check-in/feedback/`:

| File | Nội dung |
| --- | --- |
| `settings.ts` | `FEEDBACK_STORAGE_KEY = "sfc-scan-feedback"`, `DEFAULT_FEEDBACK = { sound: false, vibrate: true }`, `parseFeedback(raw)` bằng Zod `safeParse` (hỏng / lạ → mặc định). Hàm thuần |
| `use-feedback-settings.ts` | `useSyncExternalStore` đọc localStorage (server snapshot = mặc định, không lệch hydrate), lắng nghe `storage` để đồng bộ giữa tab; `setFeedback(patch)` ghi `try/catch` |
| `haptics.ts` | `PATTERNS = { valid: 50, success: 200, error: [100, 80, 100] }`; `canVibrate()` = `typeof navigator !== "undefined" && "vibrate" in navigator`; `vibrate(kind)` bỏ qua khi không hỗ trợ / `document.hidden`; nuốt lỗi |
| `tones.ts` | `createTonePlayer()`: tạo `AudioContext` **lười**; `unlock()` gọi trong cử chỉ người dùng (`resume()`); `play("success" \| "error")`: success = 2 nốt sine 880 Hz → 1320 Hz, mỗi nốt 0,11 s, đường bao gain 0,18, tổng ≤ 0,26 s; error = 2 nốt triangle 220 Hz, 0,1 s, nghỉ 0,06 s, tổng ≤ 0,3 s. Context `suspended` / lỗi / `document.hidden` → bỏ qua im lặng (không `console.error`, không toast) |
| `use-scan-feedback.ts` | `signal(kind: "valid" \| "success" \| "error")`: đọc cài đặt và gọi `vibrate` / `play` (valid không có tiếng). Khi Âm thanh bật: gắn **một** listener `pointerdown` / `keydown` (capture, `once`) để `unlock()`. Nút "Check-in" cũng gọi `unlock()` trước `mutate` |
| `components/feedback-switches.tsx` | 2 hàng `label` + `Switch` (shadcn, Radix `role="switch"`), mỗi hàng `min-h-11`. "Âm thanh" và "Rung". Bật Âm thanh → `unlock()` ngay trong `onCheckedChange` (là cử chỉ người dùng). `canVibrate()` sai → thay công tắc Rung bằng chữ "Rung: thiết bị không hỗ trợ" |

- Vị trí công tắc: ngay dưới `PageHeader`, một hàng `flex gap-4`. Ở 375px hai công tắc nằm cùng hàng (mỗi cái ~150px).
- Gọi `signal` tại:
  - verify `onSuccess`: `valid` hoặc `error`, theo `scanOutcomeOfBooking`;
  - verify `onError`: `error` (trừ `login`, `forbidden`);
  - check-in `onSuccess`: `success`;
  - check-in `onError`: `error` (trừ `login`, `forbidden`);
  - hoàn tác: **không** gọi.
- Mỗi lần check-in thành công chỉ gọi `signal("success")` một lần (AC-04.6). Quét lại đơn đã check-in là `used`, nên phản hồi là lỗi.

**Móc phải giữ:**
- `data-tour="scan-camera-start"`, `data-tour="scan-manual-code"`;
- `data-season-slot="page-head"` (qua `PageHeader season`);
- `data-tour-avoid` ở khung camera.

### 4.5 Danh sách file

| File | Mới / sửa | Server / Client |
| --- | --- | --- |
| `web/src/features/browse/price-groups.ts` | sửa: `priceTiers`, `priceRowSpeech`; `peakSlotStarts` dựa trên `priceTiers` | thuần |
| `web/src/lib/format.ts` | sửa: `formatVndSpoken` | thuần |
| `web/src/features/browse/components/court-grid.tsx` | sửa: `CourtPicker` nhận `items: {id,label}[]`, `size` | Client |
| `web/src/features/browse/components/availability-body.tsx` | sửa: truyền `items` cho `CourtPicker` | Client |
| `web/src/features/browse/components/price-table.tsx` | sửa lớn (mục 4.1) | Client (SSR) |
| `web/src/app/venues/[slug]/page.tsx` | sửa: lưới 2 cột | Server |
| `web/src/features/browse/components/price-column.tsx` | mới: cột dính + gắn `tabIndex` khi tràn | Client nhỏ |
| `web/src/features/browse/components/venue-info.tsx` | sửa: link "Xem bảng giá" | Server |
| `web/src/features/browse/components/venue-card.tsx` | sửa: bố cục, `TonightPill`, skeleton | Server |
| `web/src/app/globals.css` | sửa: token `--tier-*` (`:root`, `.dark`) | CSS |
| `web/public/themes/noel.css` | sửa: selector nhãn ruy băng, màu nhãn peak, hover / focus của mũ −4px, `border-radius` vòng focus thẻ | CSS (chỉ `SITE` / `SITE_FX`) |
| `web/src/features/check-in/scan-outcome.ts` | mới: `scanOutcomeOfError`, `scanOutcomeOfBooking`, `SCAN_OUTCOME_VIEW`, `SCAN_TONE_CLASS` | thuần |
| `web/src/features/check-in/feedback/*` | mới (mục 4.4) | Client |
| `web/src/features/check-in/components/scan-page.tsx` | sửa: `Phase`, announcer, focus, phản hồi, bỏ `aria-live` bọc | Client |
| `web/src/features/check-in/components/scan-result-card.tsx` | sửa: dải đầu theo tông, `Clock` | Client |
| `web/src/features/check-in/components/scan-error-state.tsx` | mới (tách) | Client |
| `web/src/features/check-in/components/scan-announcer.tsx` | mới | Client |
| `web/src/features/check-in/components/check-in-success.tsx` + `.css` | mới | Client |
| `web/src/features/check-in/components/feedback-switches.tsx` | mới | Client |
| `web/scripts/chunk-sizes.mjs` | sửa: thêm `/venues` vào vòng đo; marker "Phản hồi quét check-in" (chuỗi literal trong `feedback-switches.tsx`) | script |

## 5. Ngân sách hiệu năng (BR-03)

- **Mốc trước:** chạy `npm run build && npm run start -p 5602` rồi `npm run size` trên `main`, ghi số vào `docs/lighthouse.md` mục `ui-polish-2`.
  - JS ban đầu: `/`, `/venues`, `/venues/nha-thi-dau-binh-minh`.
  - Chunk `/staff/scan`: tìm theo marker "Quét mã QR trên điện thoại của khách" có sẵn trong `scan-page.tsx`.
- **Sau:** đo lại trên branch.
  - `/` và `/venues`: **+0 KB** (thẻ là Server Component).
  - `/venues/[slug]`: **≤ 5 KB** (dự kiến ~1–1,5 KB: `priceTiers`, bộ chọn, `price-column`).
  - `/staff/scan`: **≤ 10 KB** (dự kiến ~3–4 KB).
  - Không thêm phụ thuộc mới. Lệnh kiểm: `git diff main -- web/package.json` không có `dependencies` mới.
- **Âm thanh:** 0 byte file (Web Audio tổng hợp); `AudioContext` chỉ tạo khi công tắc Âm thanh bật.
- **CLS = 0:**
  - E2E dùng `measureCls` / `expectNoNoelShift` có sẵn trong `e2e/season-support.ts` cho `/`, `/venues`, `/venues/[slug]` (tải trang + đổi sân ở bảng giá + rê chuột thẻ) ở cả mặc định và Noel `SITE_FX`.
  - Skeleton ±4px đo bằng `boxOf`.
- **Lighthouse:** theo noel-nang-cao BR-09, đo **trên production sau khi merge**, Mobile, trung vị 3 lần, `/` và `/venues/nha-thi-dau-binh-minh`, ở mặc định và Noel `SITE_FX`, Sáng và Tối. Ghi vào `docs/lighthouse.md`.
  - Local chỉ đo để phát hiện hồi quy rõ (theo cách chủ dự án chốt ngày 2026-12-04, không chặn PR bằng số local).
  - Dưới 90 → mở bugfix, không revert cả chức năng.

## 6. Kiểm 6 tổ hợp + mức `TOGGLE` (BR-01)

**Ma trận:** `{ mode: "OFF" }`, `{ scope: "TOGGLE" }`, `{ scope: "SITE" }`, `{ scope: "SITE_FX" }` × `dark: false | true`. Dùng `openSeasonPage(browser, setup)` của `e2e/season-support.ts`: nó chèn cấu hình mùa vào `<script id="sfc-seasons">`, đặt theme qua localStorage `sfc-theme`, `reducedMotion`, `width`. `mode: "OFF"` và `TOGGLE` là "mặc định", nên tổng là 8 lần mở cho mỗi kịch bản (6 tổ hợp + `TOGGLE` sáng / tối).

Spec mới:

- `web/e2e/ui-polish-2.spec.ts` (công khai), lặp ma trận trên:
  - **Bảng giá:**
    - thấy thẻ nhóm, hàng ≥ 44px, giá ≥ 18px (`getComputedStyle`);
    - nhãn "Cao điểm" / "Giá tốt" hiện ở **mọi** tổ hợp;
    - viền kẹo gậy (`pseudo(..., "::before", "content")`) chỉ ở `SITE` / `SITE_FX`;
    - ruy băng (`clip-path` của `[data-price-tier=peak]`) chỉ ở Noel;
    - viền không chồng lên chữ (`pseudoBox` + `overlaps`);
    - đổi sân bằng bộ chọn thì lưới giờ đổi theo và ngược lại;
    - ≥ 1024px bảng giá `position: sticky`; 375px có link "Xem bảng giá", bấm thì `#bang-gia` vào khung nhìn;
    - `expectNoHorizontalScroll` ở 375px; `axeSerious` = [].
  - **Thẻ:**
    - mũ (`pseudoBox`) không chồng tên / giá / chip / `TonightPill`; vòng focus vẽ đè lên mũ (z-index);
    - tuyết chỉ ở Tối + Noel;
    - ngoài mùa không có mũ, `venue-grid` không có `padding-top` thêm;
    - skeleton ±4px; CLS = 0;
    - rê chuột: `translate` ≤ 4px, `scale` ≤ 1,05 (đọc computed sau `transitionend`).
  - **Giảm chuyển động** (`reducedMotion: true`): không có `animation-name` / `transition-duration` > 0 trên các phần tử mới; nội dung hiện ngay.
  - **SEO:** HTML lấy bằng `request.get` (không chạy JS) có bảng giá của mọi sân, đúng 1 `h1`, JSON-LD không đổi (so với snapshot chuỗi tên + địa chỉ).
- `web/e2e/ui-polish-2-scan.spec.ts` (`role: "staff"`, sáng / tối × mặc định / Noel `SITE_FX`, 375px):
  - Dùng `page.route("**/api/staff/check-in-codes/verify", …)` trả từng `error.code` hoặc booking giả với `status` khác nhau, để có đủ 11 trạng thái của mục 2.1 mà không cần camera. Nhập mã tay rồi Enter.
  - Luồng thành công thật: tạo đơn hôm nay trong khung check-in bằng helper sẵn có của `staff-checkin.spec.ts` / `ux-undo.spec.ts`, lấy mã qua `GET /api/me/bookings/:id/check-in-code` của khách, rồi nhập tay.
  - `addInitScript` thay `navigator.vibrate` và `AudioContext` bằng bản ghi lại lời gọi. Kiểm:
    - mẫu rung 50 / 200 / [100,80,100];
    - mặc định không có tiếng; bật Âm thanh thì có 1 `start()` cho mỗi lần thành công;
    - hoàn tác không rung, không phát tiếng;
    - công tắc lưu qua `page.reload()`.
  - Kiểm `role="status"` / `role="alert"` / toast: câu "Đã check-in đơn …" xuất hiện đúng 1 lần trong các vùng live (đếm text trong `[aria-live], [role=status], [role=alert]`); focus ở "Quét tiếp".
  - axe sạch; không cuộn ngang; vùng bấm ≥ 44px.
- **Unit (Vitest):**
  - `price-groups.test.ts`: `priceTiers` gồm 1 khung, cùng giá, 2 mức, 3 mức, trùng max / min, giá sai dạng; `priceRowSpeech`.
  - `price-table.test.tsx` (viết lại): `h2` động, `h3` mỗi nhóm, `hidden`, bộ chọn đồng bộ context, rỗng.
  - `venue-card.test.tsx`: một link, tên đọc, pill.
  - `scan-outcome.test.ts`: bảng 2.1.
  - `feedback/*.test.ts`: parse, `vibrate` không hỗ trợ, tones nuốt lỗi.
  - `scan-page.test.tsx` / `scan-undo.test.tsx` (sửa): bỏ `aria-live` bọc, announcer, `celebration`, focus.
  - `globals.season.test.ts`: thêm AA cho `--tier-*`.
- **Test Noel cũ phải đổi có chủ đích:**
  - `noel-nang-cao.spec.ts` TC-533: ngoài mùa "Cao điểm" giờ **hiện** (Q6). Đổi thành: ngoài mùa nhãn hiện nhưng không có ruy băng.
  - TC-534: locator `li` đổi sang hàng mới. Vẫn kiểm giờ + nhãn + giá không tràn, nhưng nhãn giờ nằm dòng dưới giờ, nên đổi tiêu chí từ "1 dòng" thành "giá không xuống dòng, hàng ≥ 44px".
  - `price-table.test.tsx` TC-532: `data-season-part` → `data-price-tier`.
  - Ghi lý do trong commit và trong test-cases.md.

## 7. Rủi ro và cách xử lý

| Rủi ro | Cách xử lý |
| --- | --- |
| Làm vỡ trang trí Noel đã nghiệm thu (mũ, kẹo gậy, ruy băng, tuyết) | Giữ nguyên tên mọi móc `data-season-*`. Chỉ đổi 4 chỗ trong `noel.css` (mục 4.5). Ma trận E2E 8 lần mở + toàn bộ `noel-nang-cao*.spec.ts`, `seasonal-themes.spec.ts` phải pass |
| Mất ISR / SEO khi đổi bố cục | `page.tsx` vẫn không gọi `headers()` / `cookies()` / `searchParams`; `price-column.tsx` là Client nhưng nhận `children` server. Test `request.get` HTML có bảng giá mọi sân + 1 `h1` |
| Bảng giá dính dài hơn khung nhìn | `max-h` + cuộn trong + `tabIndex` khi tràn (TQ-5) |
| Hai nguồn chọn sân lệch nhau | Một state duy nhất (`CourtSelectionProvider`). Bộ chọn bảng giá và lưới giờ chỉ gọi `select` |
| Trình duyệt chặn âm thanh / rung (autoplay policy, iOS không có `vibrate`, Chrome cần cử chỉ người dùng cho `vibrate`) | `unlock()` gắn vào cử chỉ đầu tiên; mọi lỗi nuốt im lặng; check-in không phụ thuộc phản hồi. Lần quét đầu bằng camera ngay khi mở trang có thể không rung nếu nhân viên chưa chạm màn hình (chấp nhận, TQ-6) |
| Hiệu ứng thành công chạy nhầm khi lớp phủ lạc quan hiện `CHECKED_IN` | Hiệu ứng chỉ theo `celebration`, chỉ tăng trong `onSuccess` của API |
| Đọc thông báo 2 lần | Bỏ `aria-live` bọc; announcer im lặng khi check-in thành công; toast là nguồn duy nhất (E2E đếm) |
| Màu trạng thái không đạt AA ở Noel `SITE_FX` tối (nền `--card` khác) | Dải đầu thẻ có nền riêng; unit test contrast + axe ở 6 tổ hợp |
| JS vượt ngân sách | `npm run size` trước / sau, không thư viện mới; CSS hiệu ứng tách file chỉ ở `/staff/scan` |
| Nhấp nháy, động kinh (WCAG 2.3.1) | Một vòng lan duy nhất, không lặp; giảm chuyển động thì tĩnh |
| Tiền | Chỉ so sánh `BigInt`, định dạng qua `lib/format.ts`, không `Number` cho giá |
| Múi giờ | Giờ khung giá là chuỗi `HH:mm` (giờ VN) có sẵn; giờ check-in qua `formatTime` (Asia/Ho_Chi_Minh) như hiện tại |
| Phân quyền | Không đổi; quyền thật ở API (`requireRole(STAFF, ADMIN)` + `bookingScopeWhere`) |

## 8. Danh sách task

### Backend
- Không có. Không đổi API / DB / quyền, không cập nhật Postman / OpenAPI.

### Frontend (theo thứ tự; mỗi task chạy `npm run lint`, `npm run typecheck`, `npm test` ở `web/`)

**Đợt A – Bảng giá và bố cục `/venues/[slug]`**
- [ ] **FE-1** `price-groups.ts`: thêm `priceTiers`, `priceRowSpeech`; `peakSlotStarts` dựa trên `priceTiers`. `lib/format.ts`: thêm `formatVndSpoken`. Test: `price-groups.test.ts`, `format.test.ts`.
- [ ] **FE-2** `court-grid.tsx`: `CourtPicker` dạng tổng quát (`items`, `size`, `ariaLabel`), sửa `availability-body.tsx`. Test: `court-grid.test.tsx` không đổi hành vi (phím ← → Home End, chỉ nút đang chọn nhận Tab).
- [ ] **FE-3** `globals.css`: token `--tier-*`. Test: `globals.season.test.ts` thêm AA sáng / tối.
- [ ] **FE-4** `price-table.tsx`: cấu trúc mục 4.1 (section duy nhất, `h2` động, bộ chọn, khối theo sân, thẻ nhóm `@container`, hàng 44px, nhãn, `sr-only`, mờ dần 200 ms, rỗng). Giữ `data-tour=venue-price-table`, `data-season-slot=price-table`, `data-reveal`. Test: viết lại `price-table.test.tsx` (TC-532 đổi có chủ đích).
- [ ] **FE-5** `page.tsx` + `price-column.tsx` (mới) + `venue-info.tsx`: lưới 2 cột ≥ 1024px, cột dính, `tabIndex` khi tràn, link "Xem bảng giá" `lg:hidden`, `scroll-mt-4`. Test: `price-column.test.tsx` (gắn / gỡ `tabIndex` theo ResizeObserver giả), `venue-info.test.tsx` (link `#bang-gia`).
- [ ] **FE-6** `noel.css`: selector ruy băng → `[data-price-tier="peak"]` + màu `--season-accent-soft*`. Sửa TC-533, TC-534 trong `noel-nang-cao.spec.ts` có chủ đích. Test: chạy `noel-nang-cao.spec.ts`.

**Đợt B – Thẻ cụm sân**
- [ ] **FE-7** `venue-card.tsx`: bố cục mục 4.3, `TonightPill`, giá tách số, "Xem sân" `aria-hidden`, `rounded-2xl`, hiệu ứng 4px / 1,05 / 300 ms, `VenueCardSkeleton` mới. Giữ `data-season-slot=venue-card|venue-cover`, `data-tour=venue-card`, `data-reveal`, `VENUE_CARD_SIZES`, `priority`. Test: `venue-card.test.tsx` (1 link, tên đọc, pill 3 nhánh, giá "Chưa có giá").
- [ ] **FE-8** `noel.css`: mũ hover / focus-within `translateY(-4px)`, `border-radius` vòng focus theo `rounded-2xl`. Test: chạy `noel-nang-cao.spec.ts` (mũ, focus đè mũ, `venue-grid`).

**Đợt C – `/staff/scan`**
- [ ] **FE-9** `scan-outcome.ts` (mới): `scanOutcomeOfError`, `scanOutcomeOfBooking`, `SCAN_OUTCOME_VIEW` (tiêu đề, biểu tượng, tông, retry), `SCAN_TONE_CLASS`. Test: `scan-outcome.test.ts` theo bảng 2.1; `scan-tones.contrast.test.ts`.
- [ ] **FE-10** `feedback/settings.ts`, `use-feedback-settings.ts`, `haptics.ts`, `tones.ts`, `use-scan-feedback.ts`. Test: `settings.test.ts` (hỏng → mặc định), `haptics.test.ts` (không hỗ trợ, tab ẩn), `tones.test.ts` (`AudioContext` giả: không tạo khi tắt, nuốt lỗi `resume`, không phát khi `suspended`).
- [ ] **FE-11** `feedback-switches.tsx`: 2 công tắc, ẩn Rung khi không hỗ trợ, `unlock` khi bật Âm thanh. Test: `feedback-switches.test.tsx` (role switch, nhãn, lưu localStorage).
- [ ] **FE-12** `scan-error-state.tsx` (tách) + `scan-result-card.tsx` (dải đầu theo tông, `Clock` ở AC-05.4). Test: render từng `kind`, `role="alert"`, "Thử lại" chỉ ở `temporary`.
- [ ] **FE-13** `check-in-success.tsx` + `.css`: dải thành công, keyframes trong `no-preference`, `key={celebration}`. Test: `check-in-success.test.tsx` (`aria-hidden` phần trang trí, chữ "Đã check-in" + dòng khách · sân · giờ).
- [ ] **FE-14** `scan-page.tsx` + `scan-announcer.tsx`: `Phase` mới, bỏ `aria-live` bọc, announcer, `signal(...)` ở 4 điểm, `celebration` tăng ở `onSuccess` và về `null` khi hoàn tác, focus "Quét tiếp", `FeedbackSwitches` dưới `PageHeader`. Giữ `data-tour=scan-camera-start|scan-manual-code`, `PageHeader season`, `data-tour-avoid`. Test: sửa `scan-page.test.tsx`, `scan-undo.test.tsx` (hoàn tác không gọi `signal`, check-in lại thì có hiệu ứng mới).

**Đợt D – Kiểm và đo**
- [ ] **FE-15** `e2e/ui-polish-2.spec.ts` (mục 6, công khai, 8 lần mở × bảng giá / thẻ / reduced motion / SEO).
- [ ] **FE-16** `e2e/ui-polish-2-scan.spec.ts` (mục 6, `page.route` + luồng thật + vibrate / audio giả + đọc 1 lần).
- [ ] **FE-17** `scripts/chunk-sizes.mjs` (thêm `/venues`, marker scan); đo trước / sau, ghi `docs/lighthouse.md`; chạy `npm run build`, toàn bộ E2E Noel + tours (`guided-tours.spec.ts` bước `price-table`, `scan-*`). Lighthouse production sau merge.

**Móc phải giữ (kiểm trong review):**
- Noel: `data-season-slot` = `price-table`, `venue-card`, `venue-cover`, `venue-grid`, `venues-empty`, `page-head`; `data-season-part` (các chỗ khác ngoài nhãn giá giữ nguyên); `data-season-deco`.
- Tour: `venue-card`, `venue-price-table`, `scan-camera-start`, `scan-manual-code`.

## 9. Câu hỏi kỹ thuật (TQ) – cần chủ dự án xác nhận khi duyệt

- [ ] **TQ-1 – Nhóm "Mã đã dùng / đơn huỷ" không đến từ `CHECK_IN_CODE_UNAVAILABLE`.** Verify trả 200 kèm `status = CHECKED_IN | CANCELLED`, không ném mã đó. AC-05.2 ghi sai nguồn.
  - **Đề xuất:** phân loại từ `status` của response 200 (bảng 2.1): "Mã đã dùng" (CHECKED_IN) và "Đơn đã huỷ" (CANCELLED) là 2 tiêu đề riêng, cùng tông xám, phản hồi lỗi. Giữ ánh xạ `CHECK_IN_CODE_UNAVAILABLE` để phòng hờ.
  - BA cần sửa bảng AC-05.2 khi duyệt.
- [ ] **TQ-2 – Sai cụm sân dùng `NOT_FOUND` có sẵn hay thêm mã lỗi API?**
  - **Đề xuất:** giữ `NOT_FOUND`, web ánh xạ thành "Đơn không thuộc cụm sân của bạn". Lý do: chữ ký HMAC hợp lệ chứng minh đơn tồn tại và app không xoá đơn, nên 404 ở endpoint này chỉ còn nghĩa "ngoài phạm vi cụm". Không lộ thêm thông tin, không đổi BE (ADR-0034).
  - Phương án khác: BE thêm 403 `BOOKING_OUT_OF_SCOPE` (rõ nghĩa hơn khi đọc API, nhưng thêm 1 task BE + test + OpenAPI + review bảo mật).
- [ ] **TQ-3 – Focus sau check-in thành công.**
  - **Đề xuất:** chuyển focus tới nút "Quét tiếp", không tới tiêu đề "Đã check-in". Tiêu đề sẽ bị đọc ngay trước câu toast gần giống hệt, trái với "đọc đúng 1 lần". "Quét tiếp" cũng là việc tiếp theo của nhân viên ở cổng.
- [ ] **TQ-4 – Thẻ nhóm ngày ở ≥ 1024px xếp dọc** trong cột phải 340–380px. AC-01.5 ghi "≥ 640px xếp cạnh nhau".
  - **Đề xuất:** dùng container query. Khối rộng ≥ 544px (khổ 640–1023px) thì 2–3 cột; cột dính ở ≥ 1024px thì 1 cột, để giá vẫn 18px và không phải cuộn ngang. BA sửa AC-01.5 thành "≥ 640px và < 1024px".
- [ ] **TQ-5 – Bảng giá dính dài hơn màn hình** (sân có nhiều khung giờ).
  - **Đề xuất:** `max-height: 100dvh − 48px` + cuộn trong cột, `tabIndex=0` chỉ khi tràn.
  - Phương án khác: chỉ dính khi đủ chỗ (phải đo bằng JS, dễ nhảy khi đổi sân), nên không chọn.
- [ ] **TQ-6 – Lần rung đầu khi camera tự bật.** Chrome chỉ cho `vibrate` sau khi trang có cử chỉ người dùng. Camera tự bật lúc mở trang, nên lần quét đầu tiên có thể không rung nếu nhân viên chưa chạm màn hình.
  - **Đề xuất:** chấp nhận (BR-07: bỏ qua im lặng). Không thêm nút "Bắt đầu ca" chỉ để mở khoá.
- [ ] **TQ-7 – Thẻ `valid` có tiếng không?** AC-05.1 chỉ nêu rung 50 ms.
  - **Đề xuất:** không có tiếng khi mã hợp lệ. Chỉ có tiếng ở thành công và lỗi, để tiếng "ting" luôn nghĩa là "đã check-in xong".
- [ ] **TQ-8 – Đổi test Noel đã nghiệm thu** (TC-532, TC-533, TC-534) vì nhãn "Cao điểm" hiện quanh năm (Q6) và hàng bảng giá đổi cấu trúc.
  - **Đề xuất:** đồng ý sửa có chủ đích; ghi lý do trong commit và test-cases.md.
- [ ] **TQ-9 – `PENDING` khi quét.** Đơn chưa xác nhận hiếm gặp và requirements chưa nói tới.
  - **Đề xuất:** tông cam "Đơn chưa xác nhận", phản hồi lỗi, nút Check-in khoá như hiện tại.

## 10. Quyết định kiến trúc

- [ADR-0034](../../adr/0034-phan-hoi-quet-check-in-web-audio-rung-va-phan-loai-o-web.md): phản hồi quét check-in. Phân loại kết quả ở web từ mã lỗi / trạng thái có sẵn (không thêm mã lỗi API); tiếng tổng hợp bằng Web Audio (không file, không thư viện); rung `navigator.vibrate`; cài đặt theo thiết bị trong localStorage; toast là nguồn đọc duy nhất cho check-in thành công.
