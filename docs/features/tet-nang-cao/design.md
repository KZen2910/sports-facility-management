# Thiết kế: Tết nâng cao (12 điểm A–L)

- **Slug:** `tet-nang-cao` · **Branch:** `feature/tet-nang-cao` (PR A, PR B tách nhánh con khi code)
- **Trạng thái:** Đã duyệt (chủ dự án, 2026-12-22) cùng requirements.md và trang xem trước `preview/index.html`
- **Yêu cầu:** [requirements.md](requirements.md)
- **Kế thừa:** [tet-theme/design.md](../tet-theme/design.md) (mục 4.3 móc, 4.4 màu, 4.5 ngân sách), [noel-nang-cao/design.md](../noel-nang-cao/design.md) (mục 4.5–4.8, 4.10, 4.11: cùng móc, cùng cách đo), [ADR-0025](../../adr/0025-cau-hinh-chu-de-theo-mua-nhung-vao-html-isr.md), [ADR-0026](../../adr/0026-trang-tri-theo-mua-gan-bang-data-attribute-va-canh-hero-ghep-manh.md), [ADR-0036](../../adr/0036-chu-de-am-lich-bang-ngay-tet-trong-code-va-lop-con-giap.md)
- **ADR mới:** [ADR-0038](../../adr/0038-css-chu-de-mua-nhieu-file-tet-plus.md) (CSS chủ đề tách nhiều file, cùng điều kiện tải)
- **Hình:** trang xem trước `docs/features/tet-nang-cao/preview/` là **bản chính** (Q11), đang vẽ song song, chờ chủ dự án duyệt. Phần tài liệu không tả (màu từng nét, vị trí chính xác) làm theo trang này.
- **Figma:** bỏ qua. Các màn hình chính bị đụng (Trang chủ, Chi tiết cụm sân, Đặt sân, Tổng quan admin) chỉ thêm lớp trang trí, không đổi bố cục / chữ / thứ tự (như noel-nang-cao).
- **Google Doc:** không xuất.

## 1. Tóm tắt giải pháp

- **Không API, không database, không cấu hình mới.** Chỉ là lớp trang trí ở `web/`, bật / tắt bằng thuộc tính đã có trên `<html>` (`data-season="tet"`, `data-season-scope`, `data-season-area`, lớp `dark`). Móc dùng lại các `data-season-slot` mà Noel đã gắn sẵn (`logo`, `search`, `filters`, `price-table`, `booking-steps`, `cost`, `contact`, `footer`, `sidebar`, `gift-grid`) cùng các thuộc tính trạng thái (`data-slot-status`, `data-slot-view`, `data-step-state`, `data-step-bulb`, `data-price-tier`). Chỉ thêm 5 giá trị `data-season-frame` cho đầu trang K / L và 1 phần tử trang trí rỗng cho góc bộ lọc D.
- **Luật CSS mới nằm trong file riêng `web/public/themes/tet-plus.css`** (trả lời Q10, TQ-1, ADR-0038): tải cùng điều kiện với `tet.css` (Tết + `SITE` / `SITE_FX`), cùng script `<head>`, cùng `blocking="render"`. `tet.css` giữ nguyên trần 7 KB và không đổi nội dung. `tet-plus.css` có trần riêng **6 KB gzip**; tổng CSS Tết tải ở một trang ≤ 13 KB gzip.
- **Không luật bố cục trong `tet-plus.css`** (giữ quy tắc TC-1543): chỉ `::before` / `::after`, phần tử `[data-season-deco]`, và thuộc tính chỉ đổi phần vẽ (`background`, `color`, `box-shadow`, `border-image` trên pseudo). Vì vậy file tới trễ (Firefox không có `blocking="render"`) chỉ làm trang trí hiện sau một nhịp, **CLS vẫn bằng 0**. Kế hoạch hiện tại không cần giữ chỗ bằng Tailwind; nếu E2E bắt buộc phải giữ chỗ thì dùng biến thể Tailwind trong TSX như B-18 (`TET_CARD_PAD`), xem mục 4.3.
- **Chuyển động chỉ bằng CSS** (`transform` / `opacity`), không GSAP, không JS mới: nắp bao lì xì mở 0,25 s (F, chỉ `SITE_FX`), quầng đèn bước hiện tại tối đa 5 s (H, chỉ `SITE_FX`), dây đèn lồng đung đưa 3 lần (B, chỉ `SITE_FX`, chỉ khu khách). Mọi luật chuyển động nằm trong `@media (prefers-reduced-motion: no-preference)`.
- **Hình:** 15 SVG mới từ `preview/assets/` (mỗi file 0,2–0,7 KB gzip) và dùng lại `bong-mai`. `tet-assets.mjs` đọc thêm thư mục nguồn thứ hai, ghi `public/themes/tet/<tên>.v1.svg`. Hình chỉ được tham chiếu trong `tet-plus.css`, nên ngoài mùa / Tắt / `TOGGLE` không có request nào.
- **2 PR** (BR-13): PR A (hạ tầng + F, G, H, I, D, C), mục tiêu merge **12/01/2027**; PR B (A, B, E, J, K, L), mục tiêu merge **26/01/2027**. Cả hai đều trước 30/01.

## 2. API

Không có endpoint mới, không đổi endpoint nào. Không cập nhật Postman.

## 3. Database

Không đổi schema, không migration. Không vẽ ERD.

## 4. Frontend

### 4.1 Màn hình bị ảnh hưởng

| Màn hình | Đường dẫn | Server / Client | API | Điểm | PR | Màn hình chính (Figma) |
| --- | --- | --- | --- | --- | --- | --- |
| Trang chủ | `/` | Server (giữ nguyên) | không mới | C viền SearchForm; A, B, E | A, B | Có, **bỏ qua** Figma |
| Kết quả tìm | `/venues` | như cũ | không | D góc bộ lọc (≥ 1024) | A | – |
| Chi tiết cụm sân | `/venues/[slug]` | Server ISR (giữ) | không | F ô giờ (`SITE_FX`), G bảng giá | A | Có, **bỏ qua** |
| Đặt sân | `/booking/new` | Client | không | F "Giờ bắt đầu" (`SITE_FX`), H tiến trình, I hai thẻ | A | Có, **bỏ qua** |
| Mọi trang | (header, footer) | như cũ | không | A logo, B dây đèn lồng, E chân trang | B | – |
| Quản lý | `/admin/*` | như cũ | không | J mục đang chọn thanh bên (≥ 1024) | B | – |
| Tổng quan | `/admin` | như cũ | không | K đầu trang (≥ 1024) | B | Có, **bỏ qua** |
| Nhân viên | `/staff`, `/staff/inbox`, `/staff/tasks` | như cũ | không | K đầu trang (≥ 1024) | B | – |
| Đơn của tôi | `/account/bookings` | như cũ | không | L đầu trang (≥ 1024) | B | – |
| Cài đặt | `/admin/settings` | như cũ | không | Câu mô tả mức Tết (Q9) | A, B | – |

4 trạng thái (tải / lỗi / rỗng / có dữ liệu) của mọi màn hình **không đổi**. SEO không đổi (metadata, đúng một `h1`, ISR). Mọi trang trí đều `aria-hidden` (pseudo-element không vào cây truy cập; phần tử rỗng có `aria-hidden="true"`) và `pointer-events: none`.

### 4.2 Tải CSS: `tet-plus.css` (TQ-1, ADR-0038)

**So sánh phương án** (Q10):

| Phương án | Ngoài mùa | Trong mùa | Rủi ro |
| --- | --- | --- | --- |
| (a) **File riêng `tet-plus.css`, cùng điều kiện tải** (chọn) | 0 byte, 0 request | +1 request song song (HTTP/2, cache 1 năm theo `?v=`), ≈ 4–5 KB gzip | Firefox: trang trí hiện sau một nhịp (không CLS vì không có luật bố cục) |
| (b) Nâng trần `tet.css` lên ≈ 12 KB | 0 | 0 request thêm | Mỗi lần sửa 12 điểm làm mất cache của cả `tet.css`; test TC-1543 / TC-1544 của tet-theme phải nới cho toàn file; khó gỡ riêng 12 điểm khi có lỗi |
| (c) CSS theo trang (như `home-tet.css`) | **Mọi người dùng tải thêm cả năm**: A, B, E nằm ở header / footer nên luật phải vào CSS chung của layout, chặn hiển thị ở mọi trang | 0 request thêm | Tăng CSS ban đầu quanh năm cho phần trang trí chỉ dùng 14 ngày; ảnh hưởng Lighthouse ngoài mùa |

(c) chỉ hợp với **luật bố cục** cần có từ lần vẽ đầu (Hero Tết, đệm hồ sơ). Chức năng này không có luật bố cục, nên chọn (a). File chung `tet.css` giữ trần 7 KB, trang nào không dùng điểm nào cũng không tốn thêm byte của `tet.css` (Q10). Riêng `tet-plus.css` thì mọi trang trong mùa đều tải, vì A, B, E có ở mọi trang. Lợi ích của việc tách file là: cache riêng, gỡ nhanh cả 12 điểm (bỏ khỏi danh sách tải) mà không chạm PR1–PR3, và có trần riêng.

**Cách tải** (thay đổi ở `web/src/lib/season-keys.ts`, `season-init.ts`, `components/theme/season-runtime.ts`):

- `season-keys.ts` thêm `SEASON_EXTRA_CSS: Readonly<Record<string, readonly string[]>> = { tet: ["tet-plus"] }`, hàm `seasonExtraCssHref(name, buildId)` → `/themes/<name>.css?v=<build>` và id `<link>` là `sfc-season-css-<name>`. File này không import gì (giữ quy tắc `season-bundle.test.ts`).
- **Script `<head>`** (`buildSeasonInitScript`): ngay sau khi chèn `<link>` chính, với mỗi tên trong `EX[p.id]` (JSON nhúng qua `safeJson`) chèn thêm một `<link rel="stylesheet" blocking="render" id="sfc-season-css-<tên>">` nếu chưa có. Cùng điều kiện: `p.scope` là `SITE` hoặc `SITE_FX`. Script tăng khoảng 120 B, vẫn trong ngân sách JS Tết ≤ 5 KB (tet-pr2 test).
- **`ensureCss(id, scope)`** (xem trước, vừa lưu): `TOGGLE` thì như cũ, không làm gì. Ngược lại thì tạo / đổi `<link>` chính như cũ, sau đó tạo các `<link>` phụ của `id` nếu thiếu và **gỡ** các `<link>` phụ của chủ đề khác. Ví dụ: đang xem trước Tết trong mùa Noel rồi chuyển sang Noel thì gỡ `tet-plus`. Việc gỡ không bắt buộc cho đúng hình (luật đều có tiền tố `data-season="tet"`), nhưng giữ DOM sạch.
- **Chrome / Edge (Chromium):** `blocking="render"` trên `<link>` do script chèn trong `<head>`, nên khung hình đầu đã có trang trí.
- **Firefox (và trình duyệt nào chưa hỗ trợ `blocking`, coi Safari như vậy):** không chờ file. Trang vẽ trước, trang trí hiện sau khi file tới (thường < 100 ms, file đã cache 1 năm thì gần như tức thì). Không CLS vì: (1) test cấm `padding` / `margin` / `gap` / `width` / `height` / `inset` trên phần tử thật; (2) mọi hình là `position: absolute` trên pseudo hoặc phần tử `[data-season-deco]` vốn `hidden`; (3) đổi màu nền / chữ (nhãn "Cao điểm", mục thanh bên) không đổi kích thước. Đây là hành vi đã chấp nhận cho `tet.css` / `noel.css` (noel-nang-cao mục 8).
- **Không request ở `TOGGLE` / Tắt / ngoài mùa:** không chèn `<link>`, nên `tet-plus.css` và hình mới đều không được tải. Lỡ có `<link>` còn sót trong tab (SPA đổi về `TOGGLE`) thì luật vẫn không khớp và không có request hình.
- **Cache:** `/themes/*` đã có cache 1 năm, immutable, theo `?v=<build>` (như `tet.css`); đổi hình thì tăng `vN`.

```mermaid
sequenceDiagram
    participant B as Trình duyệt
    participant H as Script head (season-init)
    participant S as /themes (cache 1 năm)
    participant R as SeasonEffects / ensureCss
    B->>H: Phân tích head
    H->>H: Chọn chủ đề: xem trước > cấu hình (ngày Tết VN)
    alt Không Tết / Tắt / TOGGLE
        H-->>B: Không chèn link, 0 request
    else Tết + SITE / SITE_FX
        H->>B: Gắn data-season, data-season-scope lên html
        H->>S: link tet.css (blocking=render)
        H->>S: link tet-plus.css (blocking=render)
        alt Chromium
            S-->>B: Hai file tới, sau đó mới vẽ khung đầu (đủ trang trí)
        else Firefox / không hỗ trợ blocking
            B->>B: Vẽ khung đầu không trang trí (bố cục đã đúng)
            S-->>B: File tới, pseudo hiện, CLS = 0
        end
        B->>S: Hình tet/*.v1.svg khi luật khớp (chỉ mức và khổ màn hình cần)
    end
    Note over R: Xem trước ở /admin/settings: ensureCss thêm / gỡ link phụ, không tải lại trang
```

### 4.3 Quy tắc chung cho `tet-plus.css`

1. Mọi selector bắt đầu bằng `html[data-season="tet"]:is([data-season-scope="site"],[data-season-scope="site_fx"])` hoặc `html[data-season="tet"][data-season-scope="site_fx"]` (chỉ F và các chuyển động). Không biến CSS mới (biến màu ở `globals.css`, khối `season:tet`, không đổi), được **dùng** `var(--season-accent-soft)` và các biến khác.
2. **Phần tử thật:** không `padding` / `margin` / `gap` / `width` / `height` / `inset`. Được đổi `background*`, `color`, `box-shadow`, `border-color`, `border-radius`, `isolation`. Hình và hoa văn chỉ nằm trên `::before` / `::after` hoặc `[data-season-deco]`.
3. **Giữ chỗ (nếu cần):** dùng biến thể Tailwind trong TSX, ví dụ `[html[data-season=tet][data-season-scope^=site]_&]:pb-[…]` (như `TET_CARD_PAD`, B-18). Biến thể này nằm trong CSS chính nên có từ lần vẽ đầu. Kế hoạch hiện tại **không cần giữ chỗ**: mọi hình nằm trong `padding` sẵn có, hoặc chồi ra phần đệm ngoài khối giống Noel. Nếu E2E phát hiện hình giao chữ, làm theo thứ tự: thu nhỏ hình, rồi ẩn hình ở khổ đó, cuối cùng mới giữ chỗ. Giữ chỗ làm đổi kích thước khối (AC chung) nên phải hỏi chủ dự án trước.
4. **Chuyển động:** mọi `animation` / `transition` mới nằm trong `@media (prefers-reduced-motion: no-preference)` và dưới tiền tố `site_fx`. Trạng thái mặc định (không có luật chuyển động) là **trạng thái cuối**. Không `infinite`; tổng (số lần × thời lượng) ≤ 5 s; mỗi chu kỳ ≥ 1 s (≤ 1 lần / giây, WCAG 2.3.1). Animation CSS hữu hạn nên không cần dừng khi tab ẩn: trình duyệt tạm dừng khi tab ẩn, và tối đa 5 s.
5. **Hình:** `url("tet/<tên>.v1.svg")`, file có thật, ≤ 8 KB gzip (BR-09; thực tế ≤ 1 KB). Hình chỉ dùng ở ≥ 1024 px (D, K, L) khai báo **trong** `@media (min-width: 1024px)`, nên < 1024 px không tải (BR-09). Hình chỉ của F khai báo dưới tiền tố `site_fx`, nên `SITE` không tải.
6. Màu chỉ trong bảng BR-06 (`#C8102E`, `#8E0E1C`, `#F5C518`, `#C8962E`, `#1A1210`, `#FFF8EC`) và các biến Tết đã có. Không đỏ làm nền ô giờ / nút / nhãn trạng thái.

### 4.4 Phân mức

| Điểm | `SITE` | `SITE_FX` | Giảm chuyển động | ≥ 1024 px mới có |
| --- | --- | --- | --- | --- |
| A bông mai logo | tĩnh | tĩnh | tĩnh | không (mọi khổ) |
| B dây đèn lồng | tĩnh | đung đưa 3 × 1 s rồi đứng (**chỉ khu khách**, TQ-3) | tĩnh | không |
| C viền SearchForm | tĩnh | tĩnh | tĩnh | không |
| D góc bộ lọc | tĩnh | tĩnh | tĩnh | **có** (ngăn kéo < 1024 không có, Q8) |
| E dải + cành mai chân trang | tĩnh | tĩnh | tĩnh | không (cành mai thu nhỏ < 640, ẩn < 360) |
| F ô giờ bao lì xì | **không có** (Q3) | có; nắp mở 0,25 s khi chọn | có hình, đổi tức thì | không |
| G viền + nhãn câu đối bảng giá | tĩnh | tĩnh | tĩnh | không |
| H chuỗi đèn lồng tiến trình | quầng tĩnh | quầng bước hiện tại sáng / mờ 1 s × 5 rồi tĩnh | quầng tĩnh | không |
| I minh hoạ Chi phí / Liên hệ | tĩnh | tĩnh | tĩnh | không (ẩn < 360) |
| J mục đang chọn thanh bên | tĩnh | tĩnh | tĩnh | **có** (thanh bên chỉ có ở ≥ 1024) |
| K, L minh hoạ đầu trang | tĩnh | tĩnh | tĩnh | **có** |

`TOGGLE`, Tắt, ngoài mùa: không điểm nào, không request `tet-plus.css` và hình mới (BR-04).

### 4.5 PR A – luồng đặt sân

#### F – Ô giờ bao lì xì (US-01, chỉ `SITE_FX`)

- **Móc** (có sẵn, không sửa TSX): `[data-season-slot="gift-grid"]` trên `court-grid.tsx`, `court-table.tsx`, `SlotLegend` (`slot-cell.tsx`), radiogroup và `StartLegend` (`start-time-picker.tsx`). Ô có `data-slot-status` (lưới `/venues/[slug]`: `available | booked | unavailable | past`) hoặc `data-slot-view` (`/booking/new`: `available | selected | in-range | booked | past | unavailable | too-short`) và đã có `relative`. Lưới chuyển giờ của Quản lý và lịch tổng **không có móc**, nên không đổi (AC-01.6). E2E vẫn kiểm.
- **Vẽ:**
  - `::before` = **nắp bao**: hình `tet/nap-bao.v1.svg` (100 × 10, nguồn `preview/assets/nap-bao.svg`), `position:absolute; top:0; left:6px; right:6px; height:5px` (ô chú giải: `left/right:2px; height:3px`), `background: url(...) center top / 100% 100% no-repeat`, `transform-origin: 50% 50%`.
  - `::after` = **nút tròn**: `radial-gradient` vàng kim `#F5C518` viền vàng nhũ `#C8962E`, 6 × 6 px (chú giải 4 px), đặt ở chóp nắp `top:2px; left:calc(50% - 3px)`. Không ảnh.
- **Theo trạng thái:**

| Trạng thái | Nắp | Nút tròn | Ghi chú |
| --- | --- | --- | --- |
| Trống (`available`) | đóng (▽) | có | |
| Đã chọn (`selected`) | **mở**: `transform: scaleY(-1)` (lật trong dải 5 px, chóp hướng lên) | ẩn (`opacity:0`) | Nắp không thò ra ngoài ô (AC-01.5) |
| Cùng lượt (`in-range`) | đóng | có | ô đã có viền đậm sẵn |
| Đã đặt (`booked`) | đóng, `opacity:.85` (nền ô `neutral-700`) | thay bằng vạch niêm vàng nhũ 8 × 2 px | ổ khoá là biểu tượng sẵn có, giữ nguyên |
| Nghỉ, Đã qua, < 1 giờ | **không** | **không** | Q4 |

- **Mở nắp ≤ 0,3 s** (AC-01.4): trong `@media (prefers-reduced-motion: no-preference)`, `[data-slot-view]::before { transition: transform .25s ease-out }` và `[data-slot-view]::after { transition: opacity .15s }`. Giảm chuyển động thì không có transition, nắp đổi tức thì. Lưới `/venues/[slug]` không có trạng thái "Đã chọn" (ô là liên kết), nên không có chuyển động ở đó.
- **Giữ nhận biết** (AC-01.2, như noel-nang-cao BR-06): không đổi nền, viền, biểu tượng, chữ, cỡ chữ, kích thước, tên đọc. Không phủ màu đỏ lên ô. Mọi hình chỉ nằm trong **dải 0–8 px trên cùng** của ô. Chỗ trống phía trên chữ: ô mobile `min-h-13` với nội dung 38 px còn ≈ 7 px; ô bảng `h-11` một dòng còn ≈ 14 px. Hình (5 px nắp, chóp nút tới 8 px) nằm trên khoảng này, nên hộp hình không giao hộp chữ / biểu tượng (AC-01.3). Ở ô mobile, nếu E2E đo phần trống thực tế < 8 px thì hạ nút tròn xuống ≤ 5 px (nằm trong nắp).
- **375 px:** không đổi chiều cao ô, không cuộn ngang; hình dùng `left/right` theo ô nên co theo ô.
- **Focus / realtime:** vòng focus là `outline` ngoài ô (`focus-ring`) nên pseudo trong ô không che. Ô nhấn realtime (`data-slot-changed`: outline + bóng trong) không dùng pseudo, nên không xung đột.
- **Đã đặt trên nền tối:** nắp đỏ thẫm `#8E0E1C` trên `neutral-700` chỉ là nét trang trí, không phải thành phần nhận biết (WCAG 1.4.11 không áp dụng). Trạng thái nhận biết bằng chữ "Đã đặt" + ổ khoá.

#### G – Bảng giá (US-02, AC-02.1)

- **Móc** có sẵn: `price-table.tsx` → khung `data-season-slot="price-table"` (`relative rounded-2xl border p-3`), nhãn `[data-price-tier="peak"]` là chữ thật "Cao điểm".
- **Viền hoa văn:** `::before { inset:-1px; border: 6px solid transparent; border-image: url("tet/vien-may.v1.svg") 16 round; border-radius: inherit }` (nguồn `preview/assets/vien-may.svg` 48 × 48, cắt 9 ô, hoặc `vien-othoi` nếu trang xem trước chọn ô thoi). Viền nằm trong `p-3` (12 px), không che chữ; 375 px không cuộn ngang vì `inset:-1px` trùng viền thật.
- **Nhãn câu đối** (Q5): trên chính phần tử nhãn chỉ đổi `background` và `color`: nền `#8E0E1C`, chữ `#FFF8EC` (**8,94 : 1**, tính lại theo công thức WCAG, đạt AA ở cả Sáng và Tối vì nhãn có nền riêng), viền `box-shadow: inset 0 0 0 1px #C8962E`. **Nét cuộn giấy** ở hai đầu là thêm 2 lớp `linear-gradient` 2 px màu `#C8962E` ở mép trái / phải trong `px` sẵn có của nhãn (không pseudo, không đổi kích thước). Nhãn "Giá tốt" không đổi. Chữ, giá, `tabular-nums`, thứ tự không đổi.
- 375 px: nhãn không đổi kích thước nên không xuống dòng thêm (E2E kiểm hàng dài nhất).

#### H – Tiến trình chuỗi đèn lồng (US-02, AC-02.2..4)

- **Móc** có sẵn: `booking-steps.tsx` (`nav[data-season-slot="booking-steps"]`, `li[data-step-state]`, vòng số `[data-step-bulb]` 28 px `relative`, vạch nối `[data-step-wire]`). **TSX:** thêm `isolate` vào lớp của `li` (tạo ngữ cảnh xếp lớp để thân đèn `z-index:-1` nằm sau vòng số mà không chìm dưới nền thẻ). Không đổi bố cục, không đổi gì ngoài mùa.
- **Thân đèn** (TQ-2): `[data-step-bulb]::before`, 30 × 34 px, căn giữa vòng số (`left:calc(50% - 15px); top:-4px`), `z-index:-1`, ảnh `den-buoc.v1.svg` (bước xong, hiện tại) / `den-buoc-tat.v1.svg` (bước sau: chỉ viền, không tô). Vòng số **trong suốt** (`border-color` và `background-color: transparent`), số / dấu tích màu ngà `#FFF8EC` ở bước xong và hiện tại (TQ-2 đã duyệt theo trang xem trước; chữ ngà trên thân đèn đỏ, không còn `primary`); bước sau giữ chữ `muted-foreground` trên đèn tắt. Đèn lồng là khung bao quanh, chỉ lộ chóp, đáy và hai mép ±1 px quanh vòng. Phần thò xuống dưới ≤ 2 px, cách chữ bước (`gap-1` = 4 px) nên không chạm chữ.
- **Quầng sáng:** `[data-step-bulb]::after { inset:-5px; border-radius:50%; box-shadow:0 0 10px 3px rgb(245 197 24 / .55) }` cho `done` (tĩnh) và `current`. `current` ở `SITE_FX` + no-preference: `animation: tet-quang-buoc 1s ease-in-out 5 alternate` (opacity 0,55 → 1; 5 lần lẻ nên dừng ở sáng; tổng 5 s). `SITE` / giảm chuyển động: tĩnh.
- **Dây nối:** `[data-step-wire]` thêm lớp `background-image` chấm vàng nhũ mảnh. Giữ màu nền `primary` / `border` của vạch, để vẫn nhận ra bước đã qua.
- 375 px: ba `li` `flex-1` (≈ 110 px mỗi `li`), đèn 30 px, không tràn ngang; chiều cao `nav` không đổi (pseudo tuyệt đối).
- Giữ nguyên số, chữ "Chọn giờ / Xác nhận / Xong", dấu tích, `aria-label`, `aria-current="step"`.

#### I – Thẻ Chi phí và Thông tin liên hệ (US-02, AC-02.5..6)

- **Móc** có sẵn: `price-summary.tsx` (`[data-season-slot="cost"]`, `relative`), `customer-info.tsx` (`[data-season-slot="contact"]`, `relative`).
- `cost::before`: `chi-phi.v1.svg` (bánh chưng + bao lì xì, 60 × 42 → hiển thị 46 × 32), `top:-10px; right:12px`, như vị trí của Noel. `contact::before`: `canh-mai-the.v1.svg` (64 × 34 → 56 × 30), `top:-10px; right:12px`. Tĩnh ở mọi mức.
- Góc trên phải của hai thẻ là vùng trống (tiêu đề ở bên trái). Hình chồi lên viền ≤ 10 px, phần còn lại nằm trong `p-4`.
- **Ẩn khi thiếu chỗ** (AC-02.6, BR-08): `@media (max-width: 359px)` ẩn cả hai (như Noel). E2E ở 375 px đo hộp hình không giao tiêu đề, giá, tổng tiền, nút, gợi ý thiếu số điện thoại, thông báo lỗi. Nếu giao thì nâng ngưỡng ẩn lên `max-width: 399px`, không giữ chỗ.

#### D – Góc bộ lọc `/venues` (US-03, AC-03.3..4, chỉ ≥ 1024 px)

- **Móc:** `venue-filters.tsx`, khối `div[data-season-slot="filters"]` (`sticky … p-4`, đã là khối định vị) nằm trong `aside.hidden.lg:block`. Ngăn kéo (Sheet) < 1024 không có móc (Q8).
- **TSX:** thêm **một** phần tử rỗng `<span aria-hidden="true" data-season-deco="tet-loc-goc" className="hidden" />` làm con đầu của khối lọc. Cần phần tử này vì 4 góc cần 4 pseudo, mỗi pseudo tự lật được (`transform`).
- **CSS** (trong `@media (min-width:1024px)`):
  - `filters::before` = góc trên trái;
  - `filters::after` = góc trên phải (`scaleX(-1)`);
  - `[data-season-deco="tet-loc-goc"] { display:block; position:absolute; inset:0; pointer-events:none }`, với `::before` = góc dưới trái (`scaleY(-1)`) và `::after` = góc dưới phải (`scale(-1)`).
  - Ảnh `goc-loc.v1.svg` (24 × 24), hiển thị **16 px** (TQ-4) tại `2px` từ mép, gọn trong `p-4`, nên không giao nhãn "Môn", ô chọn, nút "Áp dụng" / "Xoá lọc".
  - Tĩnh.

#### C – Viền SearchForm `/` (US-03, AC-03.1..2)

- **Móc** có sẵn: `search-form.tsx` (`form[data-season-slot="search"]`, `relative rounded-xl border p-4 sm:p-5`).
- `search::before { inset:-1px; border:6px solid transparent; border-image: url("tet/vien-may.v1.svg") 16 round; border-radius: inherit }`, giống G nên dùng chung luật (selector gộp). Dưới `html.dark`: `opacity:.9` (màu theo trang xem trước, có thể thay bằng ảnh `vien-may-toi` nếu designer vẽ). Ô nhập, nhãn, nút, lỗi không đổi; vòng focus là `ring` / `outline` của ô nhập nằm trong vùng nội dung, không bị viền 6 px trong `p-4` che. 375 px: không đổi chiều cao Hero.

### 4.6 PR B – khung chung và khu làm việc

#### A – Bông mai trên logo (US-04, AC-04.1)

- **Móc** có sẵn: `logo.tsx` (`span[data-season-slot="logo"]`, `relative inline-flex`). Có ở header, footer, trang đăng nhập / đăng ký, trang trạng thái.
- `logo::before`: `bong-mai.v1.svg` (đã có, 285 B), 18 × 18 px, `top:-8px; left:-6px; rotate(-12deg)`, `z-index:1`. Tĩnh. Header cao 56 px, phía trên logo còn ≈ 14 px, nên không đổi kích thước logo / header, không đẩy menu tài khoản; 375 px không cuộn ngang (lề 16 px).

#### B – Dây đèn lồng dưới header (US-04, AC-04.2..4)

- **Móc** có sẵn: `site-header.tsx` (`header[data-season-slot="nav"]`, `relative`). `nav::after` đang là vạch vàng 2 px của tet-theme (giữ nguyên), nên dây đèn dùng **`nav::before`**.
- `nav::before { left:0; right:0; top:100%; height:14px; z-index:20 }` (như Noel; nav-progress `z-index:60`, menu / toast dạng portal `z-50` nằm trên). Nền 2 lớp: dây `linear-gradient` 1 px vàng nhũ ở `y=2px` + `day-den.v1.svg` (144 × 14, một đoạn dây 4 đèn) `repeat-x` với `background-size: auto 14px` và `background-repeat: round` để khoảng cách giãn theo bề rộng (AC-04.4). Đèn sáng tĩnh. **Không** `infinite`.
- **Chuyển động** (`SITE_FX`, no-preference, **`[data-season-area="public"]`**, TQ-3): `animation: tet-dua 1s ease-in-out 3` với `transform-origin: 50% 0`, keyframes `skewX(0 → 2deg → -2deg → 0)` (cả dây đung đưa đồng loạt), 3 lần rồi đứng yên. Khu `/admin`, `/staff` dây tĩnh (AC-05.4).
- Dây đè 14 px trên cùng của nội dung, bằng dây đèn Noel hiện tại (AC-04.4). E2E đo không đè `h1` nhiều hơn mức của Noel.

#### E – Chân trang (US-04, AC-04.5)

- **Móc** có sẵn: `site-footer.tsx` (`footer[data-season-slot="footer"]`, `relative`).
- `footer::before`: dải hoa văn **6 px** (≤ 8 px) sát mép trên (`top:0; left:0; right:0`), `vien-othoi.v1.svg` cắt thành dải `repeat-x` (hoặc `repeating-linear-gradient` ô thoi đỏ / vàng nếu trang xem trước dùng CSS).
- `footer::after`: cành mai `canh-mai-chan.v1.svg` (150 × 40), góc phải, `right:16px; top:-30px` (chồi lên ≤ 36 px), rộng 112 px.
- < 640 px: rộng 72 px, chồi ≤ 20 px; < 360 px: ẩn. Cành mai chồi vào khoảng đệm dưới của nội dung trang (như cây thông Noel). E2E kiểm không giao liên kết chính sách / thông tin liên hệ / nút cuối trang.

#### J – Mục đang chọn thanh bên `/admin/*` (US-05, AC-05.1..2)

- **Móc** có sẵn: `admin-shell.tsx` (`aside[data-season-slot="sidebar"]`, `hidden lg:flex`, `data-collapsed` khi thu gọn). Mục đang chọn là `Link[aria-current="page"]` trong `admin-nav.tsx`. Ngăn kéo < 1024 không nằm trong `aside`, nên không đổi (Q8).
- **TSX:** thêm `relative` vào `itemClass` của `admin-nav.tsx`, làm chỗ bám cho bông mai. Không đổi kích thước.
- CSS: `[data-season-slot="sidebar"] [aria-current="page"] { background-color: var(--season-accent-soft); box-shadow: inset 3px 0 0 var(--season-accent) }`. Chữ `text-primary` trên `--season-accent-soft`: Sáng `#0f6b3a` / `#fdf6e1` ≈ **6,1 : 1**; Tối thì test tính từ biến thật. `::after`: `bong-mai.v1.svg` 14 px, `right:8px; top:calc(50% - 7px)`.
- Thu gọn: `[data-collapsed] [aria-current="page"]::after { display:none }`, giữ nền + vạch trái. Biểu tượng, chữ, vòng focus không đổi; nền thanh bên không đổi.

#### K, L – Minh hoạ đầu trang (US-05, US-06; BR-08; chỉ ≥ 1024 px)

- **Không dùng slot `page-head`**, vì slot này còn ở `/account`, `/account/password`, `/account/ai`, `/staff/scan` (các trang ngoài phạm vi, AC-05.4). Thay vào đó dùng `data-season-frame` theo trang (TQ-5). Trang xem trước vẽ **một hình riêng cho mỗi trang** (Q7, đề xuất cập nhật):

| Trang | File TSX | Móc thêm | Hình (`preview/assets`) |
| --- | --- | --- | --- |
| `/admin` | `dashboard-header.tsx` và khối `noVenues` trong `admin-dashboard-page.tsx` | `data-season-frame="head-admin"` trên div `page-head` có sẵn | `dau-admin` 112 × 32 |
| `/staff` | `staff-schedule-page.tsx` | `PageHeader frame="head-staff"` | `dau-staff` |
| `/staff/tasks` | `my-tasks-page.tsx` | `PageHeader frame="head-tasks"` | `dau-tasks` |
| `/staff/inbox` | `inbox-shell.tsx` | `data-season-frame="head-inbox"` trên div `page-head` | `dau-inbox` |
| `/account/bookings` | `my-bookings-heading.tsx` | `PageHeader frame="head-bookings"` | `dau-don` 120 × 32 |

- CSS (trong `@media (min-width:1024px)`): `[data-season-frame^="head-"]::after { right:0; bottom:calc(100% + 4px); height:32px; width:112px }` (bookings 120 px), nằm trong dải đệm `lg:pt-10` (40 px) của `PAGE_SPACING` (như Noel TQ-9). Không có hình ở < 1024 (không tải).
- **Ngoại lệ `/staff/inbox`:** khung không có dải đệm 40 px (`h1` tự có `lg:pt-6`). Hình đặt **trong** khung ở góc phải hàng tiêu đề (`top:12px; right:32px`), không giao hộp chữ `h1` (TQ-6).
- `PageHeader` đã có prop `frame`. `season` (Noel) giữ nguyên, nên Noel không đổi. Không có gì trong bảng lịch sân, Kanban, lịch tổng, bảng, biểu đồ, camera; không chuyển động; không tải GSAP (`/admin`, `/staff` không có `SeasonInline`). `/staff/scan` giữ `frame="scan-head"`.
- L không chạm thẻ đơn, triện, hộp thoại "Mã check-in", trạng thái rỗng, màn hình tải (AC-06.2).

### 4.7 Hình (SVG)

Nguồn: `docs/features/tet-nang-cao/preview/assets/<tên>.svg` (designer vẽ theo phong cách v3, BR-12). `tet-assets.mjs` thêm thư mục nguồn thứ hai và danh sách tên. Mỗi file qua cùng các bước: kiểm phần tử cấm theo `svg-forbidden.json`, bỏ `<title>` / `aria-label`, thêm tiền tố tên file vào id. Sau đó ghi `public/themes/tet/<tên>.v1.svg`, không ghi đè bản `.vN` đã có (`--bump` để tăng). Kích thước đo ngày 2026-12-22 trên bản nháp (gzip -9):

| Tên đích | Điểm | Cỡ hiển thị | Gzip (nháp) | Trần |
| --- | --- | --- | --- | --- |
| `bong-mai.v1` (**đã có**) | A, J | 18 / 14 px | 285 B | – |
| `nap-bao` | F (chỉ `site_fx`) | rộng ô × 5 px | 200 B | 1 KB |
| `vien-may` (+ `vien-othoi` nếu dùng) | C, G (+ E) | viền 6 px | 446 B | 1 KB |
| `den-buoc`, `den-buoc-tat` | H | 30 × 34 | 332 / 270 B | 1 KB |
| `chi-phi` | I Chi phí | 46 × 32 | 602 B | 4 KB |
| `canh-mai-the` | I Liên hệ | 56 × 30 | 462 B | 4 KB |
| `goc-loc` | D | 16 px | 322 B | 1 KB |
| `day-den` | B | 144 × 14 lặp | 576 B | 2 KB |
| `canh-mai-chan` | E | 112 × 30 | 540 B | 4 KB |
| `dau-admin`, `dau-staff`, `dau-tasks`, `dau-inbox`, `dau-don` | K, L | 112–120 × 32 | 559–697 B | 4 KB |

- **Không đưa vào `public`:** `day-phao`, `phao-buoc*` (phương án dây pháo của Q1), `den-long`, `banh-chung` (bản thử). Q1 chốt "dây pháo" thì đổi tên trong danh sách, không đổi luật. `canh-mai-goc`, `canh-dao-goc`, `de-nho-64` trong `preview/assets` là bản sao hình đã có, nên không sinh lại.
- Tổng hình mới trên một trang ≈ 4 KB gzip ở ca nặng nhất (`/booking/new` ở `SITE_FX`: bông mai + dây đèn + dải và cành mai chân trang + nắp + 2 đèn + 2 minh hoạ ≈ 3,7 KB). Ngân sách 80 KB / trang của tet-theme vẫn đạt; test cộng thêm vào ca nặng nhất.
- Hình nào chưa có khi code xong: không khai báo `url()` tới hình đó (test bắt file có thật), nên điểm đó không hiện. Ghi vào progress.md (BR-12).

### 4.8 Câu mô tả mức (US-07, AC-07.4, Q9)

`features/seasonal-themes/schema.ts`, `TET_SCOPE_DESCRIPTIONS`:

- PR A: `SITE` thêm "…, bảng giá câu đối, tiến trình đèn lồng và minh hoạ ở trang đặt sân, viền ô tìm sân"; `SITE_FX` thêm "…, ô giờ kiểu bao lì xì mở nắp khi chọn".
- PR B: `SITE` thêm "…, bông mai trên logo, đèn lồng dưới thanh điều hướng, chân trang và minh hoạ đầu trang khu làm việc".
- Chữ cuối do chủ dự án duyệt. Cập nhật test của `schema.ts`. Xem trước `SITE` / `SITE_FX` dùng chung thuộc tính `<html>` + `ensureCss` (mục 4.2), nên AC-07.1 không cần code thêm ngoài phần link phụ.

### 4.9 Danh sách file thay đổi

| File | PR | Thay đổi |
| --- | --- | --- |
| `web/public/themes/tet-plus.css` (mới) | A, B | Luật mục 4.5, 4.6 |
| `web/public/themes/tet/*.v1.svg` (mới, 15 file) | A, B | Sinh bằng `tet-assets.mjs` |
| `web/scripts/tet-assets.mjs` | A (+B) | Thư mục nguồn thứ hai, danh sách tên |
| `web/src/lib/season-keys.ts`, `season-init.ts`, `components/theme/season-runtime.ts` (+ test) | A | Link phụ `tet-plus` |
| `web/src/lib/tet-assets.test.ts` | A, B | Mục 6 |
| `web/src/features/booking/components/booking-steps.tsx` | A | `isolate` trên `li` |
| `web/src/features/browse/components/venue-filters.tsx` | A | Phần tử `tet-loc-goc` |
| `web/src/features/seasonal-themes/schema.ts` (+ test) | A, B | Q9 |
| `web/src/components/layout/admin/admin-nav.tsx` | B | `relative` trong `itemClass` |
| `staff-schedule-page.tsx`, `my-tasks-page.tsx`, `my-bookings-heading.tsx`, `dashboard-header.tsx`, `admin-dashboard-page.tsx`, `inbox-shell.tsx` | B | `frame` / `data-season-frame` |
| `web/scripts/chunk-sizes.mjs` (nếu liệt kê file chủ đề) | A | Đo thêm `tet-plus.css` |
| `web/e2e/tet-nang-cao.spec.ts` (mới) | A, B | Mục 6 |
| `docs/lighthouse.md` | A, B | Kết quả đo |

Không sửa: `tet.css`, `noel.css`, `globals.css`, `home-tet.css`, `slot-cell.tsx`, `start-time-picker.tsx`, `price-table.tsx`, `price-summary.tsx`, `customer-info.tsx`, `search-form.tsx`, `logo.tsx`, `site-header.tsx`, `site-footer.tsx`, `admin-shell.tsx`, `page-header.tsx` (móc đã có).

### Lệch so với thiết kế khi code PR A (2026-12-22, Frontend)

Làm theo trang xem trước (nguồn chính của hình) và sửa các chỗ thiết kế không khớp thực tế:

- **D góc bộ lọc:** `goc-loc.svg` đã vẽ sẵn cả 4 góc trong một hình 72 × 72, nên dùng **một** `border-image` (slice 24, hiển thị 16 px) trên `filters::before`; **không thêm** `span[data-season-deco="tet-loc-goc"]` vào `venue-filters.tsx` (phần tử đó chỉ cần khi mỗi góc một pseudo). Kết quả giống hệt, ít một phần tử DOM. TC-1706 đổi theo (không có span); allowlist `tet-loc-goc` giữ nguyên, chưa dùng.
- **G bảng giá:** viền dùng `vien-othoi` (8 px) như trang xem trước, không phải `vien-may`; `vien-may` dùng cho C. Nhãn "Cao điểm": hai nét cuộn rộng 3 px bằng `linear-gradient` trong `px-1.5` sẵn có (không `margin`).
- **C viền ô tìm sân:** 11 px (quyết định 2026-12-22), `inset: 0` (không `-1px`).
- **H tiến trình:** vòng số trong suốt, số ngà (TQ-2). `isolate z-1` đặt trên **vòng số** (`[data-step-bulb]`), không phải `li`. Lý do: vạch nối của bước sau (`absolute`, nằm trong `li` sau) nếu không có `z-index` sẽ vẽ đè lên thân đèn của bước trước. Quầng sáng chỉ ở bước hiện tại (bước xong là đèn đỏ không quầng), đúng trang xem trước.
- **F ô giờ:** nắp là `mask` của `nap-bao` với `background-color` theo trạng thái (vàng nhũ; Cùng lượt `#8E0E1C`; Đã chọn `#F5C518`, lật `scaleY(-1)` trong dải 5 px; Đã đặt ngà mờ); nút tròn 6 px; Đã chọn ẩn nút (`opacity:0`, AC-01.5, không bay ra ngoài ô); Đã đặt có nút niêm tròn ngà (như trang xem trước) thay vì vạch 8 × 2 px. Chú giải: nắp 3 px, không nút.
- **I minh hoạ:** kích thước theo trang xem trước (Chi phí 56 × 39 tại `top -14 / right 14`, Liên hệ 62 × 33 tại `top -12 / right 12`), thay cho 46 × 32 / 56 × 30.
- **F ô giờ, ba màu niêm Đã đặt:** nút niêm dùng thêm `#404040` (Sáng) và `#525252` (Tối) cho viền nút, `#e4dac8` cho nền ngà đậm; ba màu này ngoài bảng BR-06 (đã duyệt theo trang xem trước, test TC-1670 cho phép).
- **Sửa sau nghiệm thu 2026-12-23 (chủ dự án thấy viền C, G và dây H "quá xấu"):**
  - **C ô tìm sân và G bảng giá** bỏ chuỗi hoa văn `vien-may` / `vien-othoi` chạy quanh khung. Thay bằng **khung thiệp Tết**: 4 góc mây cuộn `goc-loc` (16 px, cùng hình góc bộ lọc D), nối bằng một chỉ vàng `#C8962E` 1 px và một chỉ trong mờ cách 3 px, giữa cạnh trên gắn **một bông mai** 16 px (`bong-mai`, `::after`, nền `--card` cắt ngang chỉ). `::before` đặt `inset: -1px` để chỉ vàng nằm đè lên viền xám sẵn có. Hình `vien-may` bị xoá (không còn dùng); `vien-othoi` giữ cho chân trang PR B.
  - **H dây nối tiến trình:** đoạn đã đi qua là sợi chỉ vàng liền (`#C8962E → #F5C518 → #C8962E`, thay cho vạch xanh chấm vàng); đoạn chưa tới là nét đứt màu `--border`.
- **Hình PR B** (`day-den`, `canh-mai-chan`, `dau-*`) đã được `tet-assets.mjs` sinh sẵn trong PR A để PR B dùng; PR B viết luật ở khối cuối `tet-plus.css`.

### Lệch so với thiết kế khi code PR B (2026-12-23, Frontend)

- **K đè dây đèn ~10 px:** hình đầu trang (`dau-*`, cao 32 px, `bottom: calc(100% + 4px)`) đè lên dây đèn dưới thanh điều hướng khoảng 10 px vì dải đệm phía trên tiêu đề chỉ 40 px; giống Noel, chấp nhận (không che chữ). E2E TC-1726 kiểm phần đè ≤ 10 px và không giao chữ của `main`.
- **J giữ `text-primary`:** mục đang chọn của thanh bên chỉ đổi nền (`--season-accent-soft`) + vạch trái 3 px + bông mai, giữ màu chữ `text-primary` (khác trang xem trước, chữ đỏ); lý do tương phản AA (TC-1669).
- **E khác trang xem trước:** dải ô thoi cao 6 px và cành mai chân trang rộng 112 px (xem trước dùng kích thước khác); đã chọn theo ngân sách và không giao liên kết chính sách.
- **Dây đèn (B):** `left/right: 3px` để chuyển động `translateX(±3px)` không gây cuộn ngang; bắt đầu `top: calc(100% + 1px)` để không che vạch vàng 2px của `nav::after`; đung đưa `translateX(±3px) skewX(∓2.5deg)` như trang xem trước.
- **Nút "Mở menu" < 1024 px ở `/admin`:** dây đèn đè khoảng 6 px mép trên nút; dây `pointer-events: none` nên nút vẫn bấm được.
- **Vị trí tham chiếu:** CSS không đặt `position` trên phần tử thật; hộp đầu trang `head-*` dùng `className="relative"` hoặc `PageHeader season` (kể cả `Suspense fallback` của `/staff`, `/staff/tasks`).
- **E ở `/admin`:** chân trang của khách bị ẩn ở `/admin/*` từ trước (`HideInAdmin`), nên dải hoa văn và cành mai chân trang chỉ hiện ở khu khách và `/staff`; AC-04.6 hiểu theo đó (không thêm chân trang cho `/admin`).

## 5. Rủi ro và cách xử lý

| Rủi ro | Cách xử lý |
| --- | --- |
| Ô giờ khó đọc (chức năng chính) | Chỉ `SITE_FX` (Q3); hình chỉ trong dải 8 px trên cùng, không gì nằm dưới chữ; E2E đo hộp pseudo không giao hộp chữ / biểu tượng; ảnh chụp khi ẩn trang trí + thang xám; axe `color-contrast` |
| Firefox tải `tet-plus.css` trễ | Không luật bố cục (test), nên chỉ trang trí tới trễ, CLS 0. Kiểm tay trên Firefox (Playwright chỉ có project Chromium) |
| Thêm 1 CSS chặn hiển thị làm tụt Lighthouse | File nhỏ (≈ 4–5 KB), cache 1 năm, song song với `tet.css`. Trung vị production < 90 thì bỏ `blocking="render"` **chỉ** ở `tet-plus.css` (an toàn vì không có luật bố cục; trang trí hiện sau một nhịp như Firefox) |
| `tet-plus.css` vượt 6 KB | Gộp selector (C + G chung luật viền), hình làm ảnh nền thay vì gradient dài; test TC mới |
| Xung đột với Noel (cùng móc) | Mọi luật có tiền tố `data-season="tet"`; Tết và Noel không cùng lúc; test Noel hiện có phải xanh (AC-07.3) |
| Đỏ bị hiểu là lỗi | Nhãn "Cao điểm" đỏ thẫm + chữ ngà 8,94 : 1 (Q5); vòng số tiến trình trong suốt, số ngà trên thân đèn, quầng chỉ ở bước hiện tại (TQ-2); không đỏ trên nền ô giờ |
| Nhấp nháy / chuyển động gây khó chịu | ≤ 1 lần / giây, hữu hạn (3 hoặc 5 lần), không `infinite`, chỉ `SITE_FX`, tắt khi giảm chuyển động; khu làm việc tĩnh; test tĩnh |
| Dây đèn che menu / toast / thanh tải | `z-index:20` < portal `z-50` < nav-progress `z-60`; E2E mở menu tài khoản, kiểm `elementFromPoint` |
| Hình chưa vẽ xong khi code | Không `url()` tới file chưa có, điểm đó không hiện, ghi progress.md; mỗi điểm độc lập (BR-13) |
| Trang xem trước đổi tên / kích thước hình sau khi duyệt | `tet-assets.mjs` báo lỗi khi `.v1` khác nguồn; tăng `--bump`, sửa `url()`; test TC-1594 bắt file mồ côi |

## 6. Kế hoạch test

Unit / component chạy local + CI (`npm test`). E2E (Playwright, Chromium + mobile) chạy CI. Lighthouse kết luận bằng **trung vị 3 lần đo trên production** (như noel-nang-cao).

| Mức | Test |
| --- | --- |
| Unit tĩnh `tet-assets.test.ts` (sửa) | **Tách khung đọc CSS** thành hàm dùng cho cả `tet.css` và `tet-plus.css`. Với **cả hai** file: TC-1543 tiền tố, không biến, không Noel, không `padding/margin/gap` trên phần tử thật, `width/height/inset` chỉ ở pseudo / `[data-season-deco]`, `url()` trỏ file thật. **Danh sách slot** (BR-02 thay tet-theme AC-03.7 / BR-06): `NOEL_ONLY_SLOTS` còn `page-head`, `venue-card`, `venue-grid`, `venue-hero-hat`, `empty-otter-gift`; thêm vào cho phép **chỉ trong `tet-plus.css`**: `logo`, `search`, `filters`, `price-table`, `booking-steps`, `cost`, `contact`, `footer`, `sidebar`, `gift-grid` (+ `nav`); `tet.css` **không** được chứa các slot mới này (giữ đúng ranh giới file). Deco thêm `tet-loc-goc`; frame thêm `head-admin`, `head-staff`, `head-tasks`, `head-inbox`, `head-bookings`. **Nhấp nháy:** regex `blink|bulb|string-lights` cũ áp cho `tet.css`; `tet-plus.css` được dùng `[data-step-bulb]` nhưng cấm `infinite`, `blink`, `string-lights`, `snowfall`. TC-1544 `tet.css` ≤ 7 KB (giữ); **mới:** `tet-plus.css` ≤ 6 KB gzip, tổng hai file ≤ 13 KB |
| Unit tĩnh chuyển động (`tet-plus.css`) | Mọi `animation` / `transition` nằm trong `@media (prefers-reduced-motion: no-preference)` và dưới tiền tố `site_fx`; mỗi `animation`: số lần × thời lượng ≤ 5 s, thời lượng ≥ 1 s; transition nắp bao ≤ 0,3 s; luật F (`gift-grid`) chỉ dưới `site_fx`; luật `tet-dua` của dây đèn có `[data-season-area="public"]`; luật dùng `goc-loc`, `dau-*` nằm trong `@media (min-width: 1024px)`; có luật ẩn bông mai khi `[data-collapsed]`; không có luật nào cho `[data-slot-status|view="unavailable|past|too-short"]` |
| Unit AA | `#FFF8EC` trên `#8E0E1C` ≥ 4,5 (đọc màu từ `tet-plus.css`, `lib/contrast.ts`); `--primary` trên `--season-accent-soft` của khối `season:tet` ở Sáng và Tối ≥ 4,5 |
| Unit hình | TC-1594: danh sách `--list` gồm tên mới, không mồ côi; mỗi file mới ≤ trần ở bảng 4.7 (≤ 8 KB theo BR-09); ca nặng nhất 80 KB cộng `bong-mai`, `day-den`, `canh-mai-chan`, `vien-othoi`; TC-1621 id không trùng (tiền tố tên file); chạy lại `tet-assets.mjs` ra "giống nguồn" |
| Unit loader | `season-init.test.ts`: Tết `SITE` / `SITE_FX` → **2** link (`tet.css`, `tet-plus.css`), cả hai `blocking="render"`; Tết `TOGGLE` / Noel / không chủ đề → không có link `tet-plus` (sửa TC-348 "đúng 1 link" thành "đúng link theo `SEASON_EXTRA_CSS`"). `season-runtime.test.ts`: `startPreview("tet","SITE")` tạo link phụ; chuyển sang Noel thì gỡ; `TOGGLE` không tạo |
| Component | `booking-steps.test.tsx`: `li` có `isolate`, `aria-current`, chữ / số / dấu tích không đổi. `admin-nav.test.tsx`: mục có `relative`, `aria-current` đúng một mục. `venue-filters`: phần tử `tet-loc-goc` `aria-hidden`, `hidden`. `page-header.test.tsx` / các trang: đúng giá trị `data-season-frame`, không thêm chữ. `schema.test.ts`: câu Q9 |
| E2E (`tet-nang-cao.spec.ts`) – chung | Bật Tết bằng xem trước (`season-inject.ts` / `season-support.ts`), 8 tổ hợp {375, 1280} × {`SITE`, `SITE_FX`} × {Sáng, Tối} + `reducedMotion: "reduce"`. **375 px:** `scrollWidth <= innerWidth` ở `/`, `/venues`, `/venues/[slug]`, `/booking/new`, `/account/bookings`, `/admin`, `/staff`, `/staff/inbox`, `/staff/tasks`. **CLS** (PerformanceObserver `layout-shift`, bỏ `hadRecentInput`) = 0 ở `/`, `/venues/[slug]`, `/booking/new`, `/account/bookings`, `/admin`, `/staff`. **Không đè:** với từng điểm, lấy hộp pseudo từ `getComputedStyle(el, "::before"/"::after")` (`top/left/width/height` cộng hộp phần tử chủ), cộng hộp `[data-season-deco]`, so với hộp `Range` của chữ, nút, ô nhập liên quan (danh sách ở mục 4.5–4.6), không được giao. axe Sáng / Tối không lỗi `color-contrast` |
| E2E – ô giờ (F) | `SITE_FX`: ô Trống / Cùng lượt / Đã đặt có `::before` (`content` khác `none`); Nghỉ / Đã qua / < 1 giờ thì `content: none`; `SITE` thì không có. Chọn một ô: `transitionDuration` của `::before` ≤ 0,3 s; khi giảm chuyển động là `0s`. Chiều cao ô bằng trước khi bật (so `getBoundingClientRect().height` với Tết tắt). Ẩn trang trí (`addStyleTag` `content:none !important`), ảnh chụp thang xám (`filter: grayscale(1)` trên `html`) đính kèm báo cáo cho QA (AC-01.2). Lưới chuyển giờ `/admin/bookings`: không ô nào có pseudo Tết |
| E2E – tiến trình (H), dây đèn (B) | `SITE_FX`: `animationName` của quầng bước hiện tại = `tet-quang-buoc`, `animationIterationCount` = 5; dây đèn: `iterationCount` = 3 ở `/`, `none` ở `/admin`; `reducedMotion` → `none`. Mở menu tài khoản / có toast: `elementFromPoint` tại menu là menu, không phải dây |
| E2E – đầu trang, thanh bên (K, L, J) | ≥ 1024: `::after` có `content` ở 5 trang; `/staff/scan`, `/account`, `/account/password` thì `none`; < 1024: `none` và không có request `dau-*`. Thanh bên: chỉ mục `aria-current` có nền mới; thu gọn thì bông mai `none` |
| E2E – Network / DOM (AC-07.2, BR-04) | Ngoài mùa, chế độ Tắt, `TOGGLE`: **0** request `/themes/tet-plus.css` và `/themes/tet/` (tên mới); mọi pseudo mới có `content: none`; `[data-season-deco="tet-loc-goc"]` `display:none`. Noel đang hiện: không request `tet-plus.css`; chạy `noel-nang-cao*.spec.ts` hiện có (AC-07.3). `SITE` ở `/venues/[slug]`: không request `nap-bao` (BR-09) |
| Lighthouse (production) | `/` và `/venues/[slug]`, `SITE` và `SITE_FX`, Sáng và Tối, 3 lần mỗi tổ hợp, **trung vị ≥ 90** cả 4 hạng mục; ghi `docs/lighthouse.md`. Dự kiến ảnh hưởng: +1 CSS ≈ 4–5 KB chặn hiển thị (Chromium), + ≤ 4 KB hình; JS ban đầu +≈ 120 B (script `<head>`); không đổi LCP (hình nhỏ, không phải ứng viên). Ghi thêm số đo `npm run size` của `tet-plus.css` |
| Tay (QA) | Firefox: tải `/`, `/booking/new` ở `SITE_FX`, quan sát trang trí hiện sau, không nhảy bố cục. Nhìn nhịp quầng ≤ 1 lần / giây và dừng sau 5 s; dây đèn đung đưa 3 lần rồi đứng |

## 7. Danh sách task

### Backend

Không có.

### Frontend – PR A (luồng đặt sân, mục tiêu merge 12/01/2027)

- [x] **FE-1** Hạ tầng tải `tet-plus.css` (mục 4.2): `SEASON_EXTRA_CSS` trong `season-keys.ts`, link phụ trong `season-init.ts` và `ensureCss` (thêm / gỡ), file `tet-plus.css` có chú thích đầu file; test `season-init.test.ts`, `season-runtime.test.ts`; `chunk-sizes.mjs` đo thêm. Kiểm: Tết `SITE` có 2 link, `TOGGLE` / Noel không có link phụ.
- [x] **FE-2** Khung test + hình: `tet-assets.test.ts` đọc cả hai file, allowlist theo BR-02, trần 6 KB / 13 KB, luật chuyển động, AA; `tet-assets.mjs` đọc `preview/assets` cho các tên của PR A (`nap-bao`, `vien-may`, `den-buoc`, `den-buoc-tat`, `chi-phi`, `canh-mai-the`, `goc-loc`). Kiểm: `npm test` xanh, chạy lại script ra "giống nguồn".
- [x] **FE-3** F ô giờ bao lì xì (mục 4.5 F): luật `site_fx` cho `gift-grid` + chú giải, transition 0,25 s. Kiểm: E2E hình học, chiều cao ô, ảnh thang xám, admin không đổi.
- [x] **FE-4** G bảng giá: viền `vien-may` + nhãn câu đối. Kiểm: AA test, 375 px không xuống dòng.
- [x] **FE-5** H tiến trình: `isolate` trên `li` (+ test component), thân đèn, quầng, dây nối, `tet-quang-buoc`. Kiểm: 375 px, quầng dừng sau 5 s, giảm chuyển động tĩnh.
- [x] **FE-6** I minh hoạ Chi phí / Liên hệ, ẩn < 360. Kiểm: E2E không giao chữ / nút / lỗi ở 375 và 1280.
- [x] **FE-7** D góc bộ lọc: phần tử `tet-loc-goc` trong `venue-filters.tsx`, 4 góc 16 px ≥ 1024. Kiểm: không giao nhãn / ô chọn / nút; ngăn kéo không có.
- [x] **FE-8** C viền SearchForm (gộp luật với G). Kiểm: chiều cao Hero không đổi, focus từng ô thấy đủ, Sáng / Tối.
- [x] **FE-9** Câu mô tả mức phần PR A (mục 4.8) + test.
- [ ] **FE-10** E2E PR A (chung, F, H, Network / DOM, Noel không đổi) + Lighthouse `/`, `/venues/[slug]` 4 tổ hợp trên production, ghi `docs/lighthouse.md`.

### Frontend – PR B (khung chung + khu làm việc, mục tiêu merge 26/01/2027)

- [x] **FE-11** Hình PR B qua `tet-assets.mjs` (`day-den`, `canh-mai-chan`, `vien-othoi` nếu dùng, `dau-admin`, `dau-staff`, `dau-tasks`, `dau-inbox`, `dau-don`) + mở allowlist `logo`, `footer`, `sidebar`, frame `head-*` trong test.
- [x] **FE-12** A bông mai logo. Kiểm: header / footer / đăng nhập, 375 px không đẩy menu.
- [x] **FE-13** B dây đèn lồng `nav::before` + `tet-dua` (chỉ khu khách, `SITE_FX`). Kiểm: không che menu / toast / nav-progress; vạch vàng tet-theme giữ nguyên.
- [x] **FE-14** E chân trang: dải 6 px + cành mai, thu nhỏ < 640, ẩn < 360. Kiểm: không giao liên kết chính sách.
- [x] **FE-15** J thanh bên: `relative` trong `admin-nav.tsx`, nền + vạch + bông mai, ẩn khi thu gọn. Kiểm: AA, chỉ một mục, ngăn kéo không đổi.
- [x] **FE-16** K, L đầu trang: `frame` / `data-season-frame` ở 6 file, luật ≥ 1024, ngoại lệ `/staff/inbox`. Kiểm: `/staff/scan`, `/account*` khác không có; < 1024 không request.
- [x] **FE-17** Câu mô tả mức phần PR B + E2E PR B + Lighthouse production 4 tổ hợp (cả trang `/admin` tham khảo) + cập nhật progress.md.

Mỗi PR merge riêng, đủ test; điểm nào chưa xong thì không khai báo `url()` / luật của điểm đó, ghi progress.md, để năm sau (BR-13).

## 8. Quyết định kiến trúc

- [ADR-0038](../../adr/0038-css-chu-de-mua-nhieu-file-tet-plus.md): CSS của một chủ đề mùa được tách thành nhiều file (`SEASON_EXTRA_CSS`), cùng điều kiện tải, cùng `blocking="render"`, mỗi file có trần gzip riêng; file phụ không được chứa luật bố cục.

## 9. Trả lời câu hỏi của BA (Q1–Q11)

Tech Lead đồng ý mọi đề xuất của BA, trừ các điểm sau:

- **Q5:** đã tính lại: `#FFF8EC` trên `#8E0E1C` = **8,94 : 1** (đạt AA, Sáng và Tối như nhau vì nhãn có nền riêng). Có test tự động.
- **Q7:** trang xem trước vẽ **5 hình riêng** (`dau-admin`, `dau-staff`, `dau-tasks`, `dau-inbox`, `dau-don`, mỗi hình 0,6–0,7 KB) thay vì 2 hình dùng chung. Mỗi trang chỉ tải hình của trang đó nên không tốn thêm. Đề xuất theo trang xem trước (Q11).
- **Q10:** xem TQ-1.

## 10. Câu hỏi kỹ thuật (TQ) – chờ chủ dự án

> **Quyết định 2026-12-22 (chủ dự án, "đồng ý đề xuất"):** TQ-1, TQ-3..TQ-8 theo đề xuất. **TQ-2: giữ như trang xem trước** – đèn lồng đỏ chứa số / dấu tích (bước xong đỏ sáng, hiện tại quầng vàng, sau là đèn tắt), không dùng cách vẽ đèn sau vòng số `primary`; số và dấu tích vẫn đọc rõ, trạng thái bước nhận biết bằng dấu tích / chữ đậm như hiện tại. Hình đầu trang K / L giữ 32 px; viền ô tìm sân C giữ 11 px; Q9 (mô tả mức ở `/admin/settings`) theo đề xuất.

- [x] **TQ-1 – Tách CSS (trả lời Q10):** *Đề xuất:* phương án (a): file `public/themes/tet-plus.css` tải cùng điều kiện, cùng script `<head>` với `tet.css`, `blocking="render"`, trần **6 KB gzip** (tổng CSS Tết ≤ 13 KB). Không luật bố cục, nên Firefox (không có `blocking="render"`) chỉ thấy trang trí hiện sau một nhịp, CLS 0. `tet.css` giữ trần 7 KB, không sửa. Không chọn (c) CSS theo trang, vì A, B, E ở header / footer sẽ thành CSS chung của mọi trang quanh năm. Ghi ở ADR-0038.
- [x] **TQ-2 – "Đèn lồng đỏ sáng" ở tiến trình (AC-02.2) và BR-05:** tô đỏ vòng số sẽ đổi màu `primary` của thành phần điều hướng, và đỏ dễ hiểu thành lỗi. *Đề xuất:* thân đèn lồng (`den-buoc` / `den-buoc-tat`) vẽ **phía sau** vòng số, chỉ lộ chóp, đáy, hai mép. Vòng số giữ màu `primary` / nền như hiện tại; "sáng / tắt" thể hiện bằng hình đèn đỏ có quầng / đèn chỉ có viền. Nếu trang xem trước được duyệt vẽ khác thì làm theo trang xem trước, miễn chữ số / dấu tích đạt AA.
- [x] **TQ-3 – Dây đèn chuyển động ở `/admin`, `/staff`:** AC-04.3 / AC-04.6 nói B áp như nhau ở mọi khu, nhưng AC-05.4 và tet-theme BR-09 cấm chuyển động ở khu làm việc. *Đề xuất:* dây đèn **hiện** ở mọi khu, nhưng **chỉ đung đưa ở khu khách** (`data-season-area="public"`); `/admin`, `/staff` luôn tĩnh. BA sửa câu AC-04.3 thêm "(chỉ trang khách)".
- [x] **TQ-4 – Cỡ góc bộ lọc (AC-03.3 "≤ 24 px"):** khung lọc có `p-4` (16 px). Góc 24 px sẽ chạm hộp nhãn "Môn" ở góc trên trái. *Đề xuất:* hiển thị **16 px** (vẫn ≤ 24), nằm gọn trong đệm, không cần giữ chỗ.
- [x] **TQ-5 – Móc K / L:** slot `page-head` (của Noel) còn ở `/account`, `/account/password`, `/account/ai`, `/staff/scan`, là những trang ngoài phạm vi K / L. *Đề xuất:* dùng `data-season-frame="head-<trang>"` (5 giá trị) qua prop `frame` có sẵn của `PageHeader`. Noel giữ nguyên `page-head`.
- [x] **TQ-6 – Vị trí K ở `/staff/inbox`:** trang này không có dải đệm 40 px phía trên tiêu đề như các trang khác (`h1` tự có `lg:pt-6`). *Đề xuất:* đặt hình ở góc phải **cùng hàng tiêu đề** (bên phải chỉ có khoảng trống), không giữ chỗ. E2E kiểm không giao hộp chữ `h1`.
- [x] **TQ-7 – Nguồn hình và tên file:** *Đề xuất:* `tet-assets.mjs` đọc `docs/features/tet-nang-cao/preview/assets/<tên>.svg` (tên không có `.vN`, như hiện tại của designer) và ghi `public/themes/tet/<tên>.v1.svg` cùng tên. Designer giữ đúng các tên ở bảng 4.7; đổi tên sau khi duyệt thì báo Frontend. Hình thử (`day-phao`, `phao-buoc*`, `den-long`, `banh-chung`) không vào `public`.
- [x] **TQ-8 – Lighthouse dưới 90 vì thêm CSS chặn hiển thị:** *Đề xuất:* nếu trung vị production của một tổ hợp < 90 và nguyên nhân là `tet-plus.css`, bỏ `blocking="render"` chỉ ở `tet-plus.css`. Việc này an toàn vì file không có luật bố cục; đổi lại, ở Chromium trang trí cũng hiện sau một nhịp như Firefox. Không nâng trần, không đổi `tet.css`.
