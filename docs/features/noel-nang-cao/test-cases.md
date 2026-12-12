# Test case: Noel nâng cao

- **Slug:** `noel-nang-cao`
- **Yêu cầu:** [requirements.md](requirements.md) (đã duyệt 2026-12-12; 8 US, BR-01..12) · **Thiết kế:** [design.md](design.md) (17 task FE, 2 đợt; không có API / DB) · **ADR:** [ADR-0026](../../adr/0026-trang-tri-theo-mua-gan-bang-data-attribute-va-canh-hero-ghep-manh.md) · **Kế thừa:** [seasonal-themes/test-cases.md](../seasonal-themes/test-cases.md)
- **Lần chạy gần nhất:** chưa chạy (mới viết test case, chưa có code).

## Quy ước

- **Đánh số:** số lớn nhất trong repo hiện là **TC-476** (seasonal-themes), nên chức năng này bắt đầu từ **TC-477**. Mục 1 là **test cũ của seasonal-themes cần sửa** (giữ mã cũ, đánh dấu "sửa"; không tính vào số TC mới).
- **Loại:** Unit (Vitest) · Component (Vitest + RTL + MSW) · Static (đọc CSS / SVG / cấu hình, hoặc chạy công cụ quét) · E2E (Playwright, chỉ chạy trên CI) · Lighthouse (CI / lần đo, ghi `docs/lighthouse.md`) · Thủ công. Không có Integration API (không đổi API / DB).
- **FE / Đợt:** task FE-1..17 trong design mục 7; đợt 1 = FE-1..10, đợt 2 = FE-11..17.
- **Đường dẫn rút gọn:** `WL/` = `web/src/lib/`; `WA/` = `web/src/app/`; `WB/` = `web/src/features/booking/components/`; `WR/` = `web/src/features/browse/`; `WM/` = `web/src/features/my-bookings/components/`; `WC/` = `web/src/features/check-in/components/`; `WT/` = `web/src/components/theme/`; `E/` = `web/e2e/noel-nang-cao.spec.ts` (tên file là dự kiến).
- **Dữ liệu chung:** hôm nay 2026-12-12 (đóng băng bằng `page.clock` / `vi.setSystemTime`, giờ VN). Giả cấu hình Noel bằng `page.route` chặn `GET /api/seasonal-themes` hoặc dùng "Xem trước" ở `/admin/settings`; đặt `colorScheme` (Sáng / Tối) và `reducedMotion` của Playwright. Tài khoản: Khách An, Nhân viên NV-A, Quản lý QL (xem `docs/api/README.md`). Màn hình 375px = viewport 375 × 812.
- **"Trong mùa"** = Noel đang hiện hoặc đang xem trước. Mức: `TOGGLE` (Chỉ nút gạt), `SITE` (Cả trang), `SITE_FX` (Cả trang + hiệu ứng).
- **Bất biến kiểm sau MỌI test E2E:** không có lỗi console / cảnh báo hydration; một `h1` mỗi trang; mọi phần tử trang trí `aria-hidden`.
- **Không có test gọi dịch vụ ngoài** trong `npm test` / CI. E2E và Lighthouse chỉ chạy trên CI (hoặc khi chủ dự án yêu cầu).

## Danh sách test case

### 1. Test cũ của seasonal-themes cần sửa (giữ mã cũ)

| Mã | Loại | Tiêu chí | FE / Đợt | Nội dung sửa | Kết quả mong đợi (bản mới) | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TC-458 (sửa) | Static | AC-02.1, AC-02.2, AC-02.4, BR-12 | FE-1, 4, 5 / 1 | Kích thước mũ 28–32 px → **42–48 px** (45 × 36); chồi ≤ **24** px (cũ ≤ 16); lệch trái ≤ 6 px; xoay −15° đến −20°; bỏ ràng buộc "luật mũ ảnh bìa nằm trong `venue-hero-cover`" | Mũ thẻ là `::before` của `venue-card`, 42–48 px, chồi ≤ 24, `pointer-events:none`, `z-index:1`; **không còn** luật `venue-card:focus-within::before`; có luật `venue-card:focus-within::after` (vòng focus) với `z-index` > mũ; mũ trang chi tiết nằm ở `::before` của lớp bọc `venue-hero-hat` (72 px ≥ lg / 48 px < lg, tràn ≤ 24 px), **không còn** `venue-hero-cover::before`; tuyết góc ảnh `venue-hero-cover::after` vẫn còn | `WL/noel-assets.test.ts` | Chưa chạy |
| TC-434 (sửa) | Static | BR-01, ADR-0026 | FE-1 / 1 | Cho phép `width` / `height` / `inset` / `position` trên phần tử **rỗng** `[data-season-deco="…"]` (không chỉ `::before` / `::after`) | Mọi selector bắt đầu bằng tiền tố mùa (keyframes ngoại lệ); không khai báo biến màu (màu trời ghi hex); `width` / `height` / `inset` chỉ ở `::before` / `::after` hoặc `[data-season-deco]`; **vẫn cấm** `padding`, `margin`, `gap` trên phần tử thật; không bitmap > 100 KB | `WL/globals.season.test.ts` | Chưa chạy |
| TC-474 (sửa) | Static | BR-09, Q11 | FE-1 / 1 | Ngân sách đổi từ "vài KB" sang đo **gzip** (`zlib.gzipSync`) theo Q11 | Mọi `url()` trong `noel.css` trỏ tới file có thật dạng `*.vN.svg`; chỉ `noel.css` tham chiếu `/themes/noel/` (không file trong `src/`); không bitmap > 100 KB; ngân sách gzip chi tiết ở TC-477..479 | `WL/noel-assets.test.ts` | Chưa chạy |
| TC-459 (sửa) | Unit | AC-02.3, design 4.4 | FE-4 / 1 | Đổi số luật lưới thẻ: `padding-top` 24 px, `row-gap` 32 px (cũ nhỏ hơn) | Luật `venue-grid` nằm trong khối `season:noel` của `globals.css`, chỉ dưới `html[data-season="noel"]` + scope `site` / `site_fx`, `padding-top: 24px`, `row-gap: 32px`; khối vẫn **≤ 2048 byte** (TC-432 giữ nguyên) | `WL/globals.season.test.ts` | Chưa chạy |
| TC-394 (sửa) | Component | AC-05.1, BR-07 | FE-12 / 2 | Confetti ≈ 1,8 s → **3–4 s** | `SeasonConfetti` (fake timers): khoảng 32 phần tử; `aria-hidden`, `pointer-events:none`; `CONFETTI_DURATION_MS = 3500`, dự phòng `CONFETTI_FALLBACK_MS = 4000`; còn trong DOM tại 3 s, gỡ khỏi DOM sau ≤ 4 s | `WB/season-confetti.test.tsx` | Chưa chạy |
| TC-419 (sửa) | Component | AC-08.3, Q10 | FE-16 / 2 | Câu mô tả mức "Cả trang + hiệu ứng" đổi theo Q10 | Chọn mức "Cả trang + hiệu ứng" → hiện đúng câu Q10: "Gồm Cả trang, thêm màu Noel đậm, tuyết rơi khi xem ở giao diện Tối (trang khách), chuyển cảnh trang chủ, ô giờ hộp quà, mở quà và pháo giấy khi đặt sân thành công. Người bật giảm chuyển động sẽ không thấy chuyển động." | `web/src/features/seasonal-themes/components/seasonal-theme-settings.test.tsx` | Chưa chạy |

### 2. Hạ tầng hình, ngân sách, chuyển động, tương phản (tĩnh)

| Mã | Loại | Tiêu chí | FE / Đợt | Bước thực hiện | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TC-477 | Static | BR-09, Q11 | FE-1, 2 / 1 | Gzip tổng các mảnh Hero **Sáng** (`hero-tree-day`, `hero-sun`) trong `public/themes/noel/` sau SVGO | Tổng ≤ **20 KB** gzip (20.480 byte) | `WL/noel-assets.test.ts` | Chưa chạy |
| TC-478 | Static | BR-09, Q11 | FE-1, 2 / 1 | Gzip tổng các mảnh Hero **Tối** (`hero-tree-night`, `hero-tree-lights`, `hero-moon`) | Tổng ≤ **20 KB** gzip | `WL/noel-assets.test.ts` | Chưa chạy |
| TC-479 | Static | BR-09, Q11 | FE-1 / 1, 2 | Gzip từng file SVG còn lại (mũ, tất, cành thông, góc QR, nơ, hộp quà, tem, holly, empty-gift, otter-gift…) | Mỗi file ≤ **8 KB** gzip (8.192 byte); file nào vượt → test fail, ghi tên file | `WL/noel-assets.test.ts` | Chưa chạy |
| TC-480 | Static | BR-11, design 5 | FE-1 / 1, 2 | Quét mọi SVG mới: nội dung, `viewBox`, nền | Không có `<text>`, `<image>`, `<script>`, `<foreignObject>`, font, `filter` blur lớn; `viewBox` đúng bảng mục 5 (hero-tree 3 hình **cùng** `0 0 200 240`); không có `rect` trắng phủ toàn nền; tên nguồn không có `.vN`, file chép có `.v1` | `WL/noel-assets.test.ts` | Chưa chạy |
| TC-481 | Unit | BR-11 (dữ liệu sai / thiếu hình) | FE-1, 2 / 1 | Fixture `noel.css` + thư mục ảnh thiếu `hero-tree-day.v1.svg` (hoặc bất kỳ hình 1–5) | Không có `url()` nào trỏ tới file thiếu; luật bật cảnh Hero **không** được phát ra khi thiếu bất kỳ hình Hero 1–5 (giữ Hero hiện tại); thiếu hình ô giờ / hộp quà → luật phần đó không có | `WL/noel-assets.test.ts` | Chưa chạy |
| TC-482 | Static | AC-01.1, AC-01.5, TQ-4 | FE-2 / 1 | Đọc các điểm dừng màu của gradient trời **Sáng** ở vùng chữ trong `noel.css`; tính tương phản với `--chalk` #F3F1E7 bằng `lib/contrast.ts` | Mọi điểm dừng ≥ **4.5:1**; độ sáng tương đối ≤ 0,15; không dùng biến CSS (hex trực tiếp) | `WL/globals.season.test.ts` | Chưa chạy |
| TC-483 | Static | AC-01.5, BR-01 | FE-2 / 1 | Như TC-482 cho trời **Tối** | Mọi điểm dừng ≥ 4.5:1 với `--chalk` | `WL/globals.season.test.ts` | Chưa chạy |
| TC-484 | Unit | AC-04.1 | FE-6 / 1 | Cặp `season-accent-soft-fg` trên `season-accent-soft` (nhãn "Cao điểm", Sáng và Tối) | ≥ 4.5:1 cả hai giao diện | `WL/globals.season.test.ts` | Chưa chạy |
| TC-485 | Static | AC-01.4, BR-07, TQ-1 | FE-2 / 1 | Đọc animation `hero-lights` | Số lần lặp × thời lượng ≤ **5 s** (5 × 1 s); số lần lặp **lẻ** + `alternate` (dừng ở trạng thái sáng); chu kỳ ≥ 1 s (≤ 1 lần / giây); biên độ opacity 0,55 → 1; chỉ khai báo dưới `html.dark` | `WL/noel-assets.test.ts` | Chưa chạy |
| TC-486 | Static | AC-04.2, BR-07 | FE-7 / 1 | Đọc animation bóng tiến trình `data-step-state="current"` | Như TC-485 (≤ 5 s, lặp lẻ, `alternate`, ≥ 1 s mỗi chu kỳ); bước `done` không animation (sáng tĩnh); `todo` không quầng | `WL/noel-assets.test.ts` | Chưa chạy |
| TC-487 | Static | AC-01.4, BR-03 | FE-2 / 1 | Tìm `transition` trên `hero-day` / `hero-night` | `transition: opacity .6s` chỉ dưới scope `site_fx`; scope `site` không có transition; có `transition:none` trong `@media (prefers-reduced-motion: reduce)` | `WL/noel-assets.test.ts` | Chưa chạy |
| TC-488 | Static | AC-03.5, Q4 | FE-11 / 2 | Đọc luật ô giờ hộp quà (`[data-season-slot="gift-grid"]`) | Mọi luật chỉ dưới `[data-season-scope="site_fx"]` (không dưới `site`); `transition` nắp ≤ **0.3s** (thiết kế .25s); không đổi `background`, `border`, `color`, `font-*`, kích thước của ô; không có `padding` / `margin` | `WL/noel-assets.test.ts` | Chưa chạy |
| TC-489 | Static | AC-05.1, BR-07 | FE-12 / 2 | Đọc luật `[data-gift-play]` | Chỉ dưới `site_fx` + `[data-gift-play]`; (delay + duration) lớn nhất ≤ **1.2s** (nắp 0,45 s; phiếu 0,4 + 0,6 = 1,0 s); chỉ `transform` / `opacity`; phiếu giữ `opacity:1` từ khung đầu; trạng thái mặc định (không `data-gift-play`) là trạng thái cuối | `WL/noel-assets.test.ts` | Chưa chạy |
| TC-490 | Static | BR-07, AC-01.4 | FE-2, 7, 11, 12 / 1, 2 | Duyệt **mọi** `animation` / `transition` trong `noel.css` | Mỗi cái có bản tắt trong `@media (prefers-reduced-motion: reduce)`; chỉ dùng `transform` / `opacity`; không có `animation` nào chạy vô hạn (`infinite`) | `WL/noel-assets.test.ts` | Chưa chạy |
| TC-491 | Static | BR-01, BR-04 | FE-1 / 1, 2 | Duyệt selector mới trong `noel.css` | Mọi luật bắt đầu bằng tiền tố `html[data-season="noel"]` + scope; phần chỉ `SITE_FX` dùng `[data-season-scope="site_fx"]`; **không** luật tuyết rơi mới; không luật nào áp cho `TOGGLE` | `WL/noel-assets.test.ts` | Chưa chạy |
| TC-492 | Static | BR-08, AC-06.3 | FE-9 / 1 | Đọc luật `[data-season-slot="qr-frame"]` | `::before` / `::after` đặt **ngoài** hộp trắng (`inset` âm, vành dùng `mask`, phần trong trong suốt); hai ảnh góc 36 px có mép trong không vượt viền ngoài hộp trắng (tính từ giá trị CSS); không `background` / `opacity` phủ lên hộp trắng; không luật nào chạm ảnh QR | `WL/noel-assets.test.ts` | Chưa chạy |
| TC-493 | Static | TQ-7, CLAUDE.md | FE-9 / 1 | Đọc `web/package.json` | `pngjs` + `@types/pngjs` ở **devDependencies** (không ở dependencies); `jsqr` đã có; không thêm `sharp` / thư viện hoạt ảnh mới (BR-07) | `WL/noel-assets.test.ts` | Chưa chạy |

### 3. US-01: Banner Hero trang chủ

| Mã | Loại | Tiêu chí | FE / Đợt | Bước thực hiện | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TC-494 | Component | AC-01.5, BR-05 | FE-2 / 1 | Render `page.tsx` (Hero) ở mức `SITE` | Cảnh `hero-scene` + `hero-scene-sm` là phần tử rỗng, `aria-hidden="true"`; có đủ `hero-day` / `hero-night`; `h1`, mô tả, pill "Mùa Giáng Sinh", SearchForm giữ chữ và thứ tự cũ; đúng **một** `h1`; `hero-strip` có `lg:hidden` | `WA/page.test.tsx` | Chưa chạy |
| TC-495 | Unit | TQ-5, FE-3 | FE-3 / 1 | Render `SeasonEffects` ở các tổ hợp (scope, đường dẫn, reduced-motion) | `data-season-warm` gắn lên `<html>` **chỉ** khi `site_fx` + đường dẫn `/` + sau sự kiện `load` và `requestIdleCallback`; không gắn ở `site`, `toggle`, `/venues`, `/admin`; không gắn khi giảm chuyển động nếu thiết kế yêu cầu; gỡ khi unmount | `WT/season-effects.test.tsx` | Chưa chạy |
| TC-496 | E2E | AC-01.1 | FE-2 / 1 | Mức `SITE`, Sáng: mở `/` ở 1280px | `hero-day` opacity 1, `hero-night` opacity 0; có mặt trời + cây có tuyết đọng; **không** phần tử tuyết rơi; ảnh chụp đính kèm | `E/` | Chưa chạy |
| TC-497 | E2E | AC-01.2 | FE-2 / 1 | Mức `SITE`, Tối: mở `/` ở 1280px | `hero-night` opacity 1, `hero-day` opacity 0; có trăng, cây đêm, lớp đèn `hero-lights` có `animationName` khác `none`; ảnh chụp đính kèm | `E/` | Chưa chạy |
| TC-498 | E2E | AC-01.3 (lần tải đầu) | FE-2 / 1 | `localStorage` đã lưu Tối; tải `/`; đọc thuộc tính `<html>` + `hero-night` opacity ngay khi `DOMContentLoaded`; chụp ảnh khung đầu | `class="dark"` có trước lần vẽ đầu; `hero-night` opacity 1 ngay; không hiện cảnh ngày rồi đổi (kiểm như Q17 cũ) | `E/` | Chưa chạy |
| TC-499 | E2E | AC-01.4 | FE-2 / 1 | `SITE_FX`, không giảm chuyển động: bấm nút Sáng ↔ Tối; đọc `transitionDuration` của `hero-day` / `hero-night` | `0.6s` (đo thực tế 0,5–0,7 s); phần còn lại của trang đổi màu như hiện nay | `E/` | Chưa chạy |
| TC-500 | E2E | AC-01.4, BR-07, TQ-1 | FE-2 / 1 | `SITE`: bấm nút Sáng ↔ Tối; theo dõi `getAnimations()` của `hero-lights` trong 6 s | `transitionDuration` = `0s` (đổi tức thì); đèn nhấp nháy rồi **dừng sau ≤ 5 s** ở trạng thái sáng; sau 5,5 s không còn animation chạy | `E/` | Chưa chạy |
| TC-501 | E2E | AC-01.4, BR-07 | FE-2 / 1 | `SITE_FX` + `reducedMotion: "reduce"`: bấm đổi Sáng ↔ Tối | `transitionDuration` = `0s`; `hero-lights` `animationName: none` (sáng tĩnh); sao sáng tĩnh; đổi cảnh tức thì | `E/` | Chưa chạy |
| TC-502 | E2E | AC-01.5 | FE-2 / 1 | Ở 1024, 1280, 1440px (Sáng và Tối): đo hộp mọi mảnh `hero-*` so với hộp `h1`, mô tả, pill, SearchForm | Không giao nhau; cây ở góc dưới phải cao ≤ 180 px, cách mép phải 24 px; trăng / mặt trời góc trên phải 72 px | `E/` | Chưa chạy |
| TC-503 | E2E | AC-01.5, Q3 | FE-2 / 1 | 375px (Sáng và Tối, `SITE` và `SITE_FX`): mở `/` | `scrollWidth <= innerWidth`; cảnh lớn `display:none`; dải `hero-strip` cao 64 px hiện bản rút gọn (trăng / mặt trời 28 px bên trái, cây 56 px sát phải); không đè SearchForm / `h1`; chiều cao Hero bằng lúc `TOGGLE` (so sánh); CLS = 0 | `E/` | Chưa chạy |
| TC-504 | E2E | AC-01.5, AC-01.1 | FE-2 / 1 | Chạy axe trên `/` (Sáng và Tối, `SITE` và `SITE_FX`); cảnh có `pointer-events:none` | 0 vi phạm tương phản; cảnh không nhận click (click vào vùng cảnh trúng phần tử phía dưới); cảnh không có trong cây truy cập | `E/` | Chưa chạy |
| TC-505 | E2E | AC-01.6, BR-09 | FE-2 / 1 | Đọc `largest-contentful-paint` ở `/` (`SITE_FX`, Sáng và Tối, desktop + 375px) | `entry.url` **không** chứa `/themes/noel/`; hình Hero không chặn vẽ `h1` | `E/` | Chưa chạy |
| TC-506 | E2E | TQ-5, BR-04 | FE-2, 3 / 1 | Ghi request ảnh khi tải `/` lần đầu: `SITE` Sáng; `SITE_FX` Sáng (chờ `load` + idle); `SITE` rồi bấm sang Tối | Lần đầu chỉ tải ảnh của **một** biến thể; `SITE_FX`: sau idle tải thêm biến thể kia (≤ 20 KB); `SITE`: biến thể kia chỉ tải khi bấm; tổng ảnh Hero ≤ 20 KB gzip mỗi biến thể | `E/` | Chưa chạy |
| TC-507 | E2E | BR-11 (biên: ảnh lỗi) | FE-2 / 1 | `page.route` trả 404 cho `hero-tree-day.v1.svg` rồi mở `/` Sáng `SITE` | Không có chữ lỗi / khung hình vỡ nhìn thấy; bố cục và chiều cao Hero không đổi; chữ vẫn đọc được; không lỗi console ngoài request 404 | `E/` | Chưa chạy |
| TC-508 | Lighthouse | AC-01.6, BR-09 | FE-10 / 1 | Đo `/` ở 4 tổ hợp: `SITE` / `SITE_FX` × Sáng / Tối (Mobile) | Performance, Accessibility, Best Practices, SEO đều ≥ **90** (Mobile Performance vốn dao động 86–96: đạt khi **trung vị 3 lần đo trên production** ≥ 90, không đo local; ghi `docs/lighthouse.md`; nếu < 90 áp phương án gắn ảnh mảnh sau `load` ở design mục 8) | Lighthouse | Chưa chạy |
| TC-509 | Thủ công | AC-01.2, BR-07 | FE-2 / 1 | Điện thoại thật, `SITE`: bật Tối ở `/`, nhìn đèn cây trong ~10 s | Đèn nhấp nháy nhẹ (không chớp mạnh, ≤ 1 lần / giây), dừng sáng tĩnh sau khoảng 5 s; chữ Hero đọc rõ ở cả Sáng lẫn Tối; cảnh nhìn hợp lý, không hình vỡ | Thủ công | Chưa chạy |

### 4. US-02: Mũ Santa

| Mã | Loại | Tiêu chí | FE / Đợt | Bước thực hiện | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TC-510 | E2E | AC-02.1, BR-12 | FE-4 / 1 | `SITE`: mở `/` và `/venues`; đọc `getComputedStyle(card, "::before")` (width, height, top, transform) | Mũ rộng 42–48 px; chồi lên trên viền ≤ 24 px; nghiêng −15° đến −20°; vẫn tràn ngoài viền thẻ ở góc trên trái; hộp mũ không giao tên cụm sân, giá, nút | `E/` | Chưa chạy |
| TC-511 | E2E | AC-02.2 | FE-4 / 1 | Hover thẻ, rồi Tab vào thẻ đầu (Sáng và Tối); đọc `z-index` của `::before` và `::after` khi `:focus-within`; chụp ảnh | Mũ vẫn `z-index` cao hơn thẻ khi hover / focus (không lùi ra sau); `::after` (vòng focus) `z-index` > mũ; vòng focus nhìn thấy đủ, không bị mũ che; ảnh đính kèm báo cáo | `E/` | Chưa chạy |
| TC-512 | E2E | AC-02.3 | FE-4 / 1 | Ở `/venues` (nhiều hàng): đo hộp mũ hàng dưới so với hộp thẻ hàng trên; đo CLS; thử cả project Firefox | Mũ hàng dưới không giao thẻ hàng trên; `padding-top` 24 px, `row-gap` 32 px có sẵn trước lần vẽ đầu; CLS = 0 (kể cả Firefox lần đầu); 375px không cuộn ngang (mũ lệch trái 6 px nằm trong lề 16 px) | `E/` | Chưa chạy |
| TC-513 | Component | AC-02.4 | FE-5 / 1 | Render `venue-photos` (có ảnh bìa và nhánh `CoverIllustration`) | Cả hai nhánh được bọc `<div class="relative" data-season-slot="venue-hero-hat">`; kích thước / bố cục không đổi; ảnh nhỏ bên dưới không bị bọc | `WR/components/venue-photos.test.tsx` | Chưa chạy |
| TC-514 | E2E | AC-02.4, TQ-6, BR-12 | FE-5 / 1 | `SITE`: mở `/venues/[slug]` ở 1280px và 375px; đo `::before` của `venue-hero-hat` và hộp `h1`, breadcrumb, bộ ảnh nhỏ | Mũ 72 px (≥ lg) / 48 px (375px), tràn ra ngoài khung ảnh ≤ 24 px; không giao `h1`, breadcrumb, bộ ảnh nhỏ; 375px không cuộn ngang; CLS = 0 | `E/` | Chưa chạy |
| TC-515 | E2E | AC-02.4, Q23 cũ | FE-5 / 1 | `SITE`: `/venues/[slug]` ở Tối và Sáng | Tối: tuyết đọng góc phải ảnh còn (khu khách); Sáng: **không** có; không còn mũ cũ trong góc ảnh | `E/` | Chưa chạy |
| TC-516 | E2E | AC-02.5, BR-04 | FE-4, 5 / 1 | Ngoài mùa; chế độ Tắt; mức `TOGGLE` (3 lần): mở `/`, `/venues`, `/venues/[slug]` | Không mũ; `padding-top` / `row-gap` lưới như trước chức năng (không khoảng trống thêm); ảnh chụp giống bản cũ | `E/` | Chưa chạy |
| TC-517 | Thủ công | AC-02.2 | FE-4 / 1 | Bổ sung cho TC-511 (tự động kiểm z-index / hộp); bước nhìn bằng mắt khi nghiệm thu. Điện thoại / máy tính, Sáng và Tối: Tab qua các thẻ cụm sân | Vòng focus nhìn rõ, mũ không che đoạn nào của vòng; mũ vẫn nổi bật trên thẻ | Thủ công | Chưa chạy |

### 5. US-03: Ô giờ hộp quà (đợt 2)

| Mã | Loại | Tiêu chí | FE / Đợt | Bước thực hiện | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TC-518 | Component | AC-03.2, BR-06 | FE-11 / 2 | Render `CellShell` (`slot-cell`) cho 4 trạng thái lưới `/venues/[slug]` | Có `data-slot-status` = `available` / `booked` / `unavailable` / `past`; có lớp `relative`; **tên đọc**, chữ, biểu tượng, lớp màu giữ nguyên (so snapshot trước / sau); không thêm chữ | `WR/components/slot-cell.test.tsx` | Chưa chạy |
| TC-519 | Component | AC-03.1, AC-03.2 | FE-11 / 2 | Render `StartTimePicker` đủ 7 trạng thái | Nút có `data-slot-view` đúng 7 giá trị ("Trống", "Đã đặt", "Nghỉ", "Đã qua", "Đã chọn", "Cùng lượt", "< 1 giờ"); `radiogroup` có `data-season-slot="gift-grid"`; tên đọc không đổi | `WB/start-time-picker.test.tsx` | Chưa chạy |
| TC-520 | Component | AC-03.6 | FE-11 / 2 | Render lưới chuyển giờ của Quản lý (`/admin/bookings`) và chú giải `SlotLegend` / `StartLegend` | Lưới Quản lý **không** có `gift-grid` / `data-slot-status`; chú giải khách có `gift-grid` + cùng thuộc tính trạng thái với ô | `WR/components/court-grid.test.tsx` | Chưa chạy |
| TC-521 | E2E | AC-03.1, Q4, Q5, AC-03.5 | FE-11 / 2 | `SITE_FX`: `/venues/[slug]` và `/booking/new`; đọc pseudo-element các ô | Trống / Cùng lượt: `::before` (dải ruy băng) + `::after` (nơ); Đã đặt: dải xám + nơ bạc; Đã chọn: nơ `rotate(-10deg)` `translateY(-3px)`, `transition` ≤ 0,3 s; Nghỉ / Đã qua / < 1 giờ: **không** hình | `E/` | Chưa chạy |
| TC-522 | E2E | AC-03.1, Q4, BR-04 | FE-11 / 2 | `SITE`: cùng hai màn hình | Ô như hiện tại, **không** pseudo hộp quà (ảnh chụp giống `TOGGLE`) | `E/` | Chưa chạy |
| TC-523 | E2E | AC-03.2 (giữ nhận biết) | FE-11 / 2 | `SITE_FX`: so `background-color`, `border`, `color`, `font-size`, kích thước của từng ô với `TOGGLE`; rồi `addStyleTag` ẩn mọi pseudo ô | Giá trị computed **y hệt**; sau khi ẩn pseudo, 7 trạng thái vẫn có chữ + biểu tượng riêng; ô không đổi kích thước | `E/` | Chưa chạy |
| TC-524 | E2E | AC-03.3 | FE-11 / 2 | `SITE_FX`: hộp `::before` / `::after` so với hộp chữ trạng thái; Tab vào ô Trống; cập nhật realtime 1 ô (`data-slot-changed`); chạy axe trên lưới | Pseudo không giao hộp chữ (kiểm hình học, không đo pixel); axe 0 vi phạm tương phản (chữ đạt AA vì không có gì nằm dưới); vòng focus ngoài ô nhìn đủ, không bị nơ che; nhấn realtime (outline + bóng) vẫn thấy rõ trên cùng | `E/` | Chưa chạy |
| TC-525 | E2E | AC-03.4 | FE-11 / 2 | 375px, `SITE_FX` vs `TOGGLE`: lưới `/venues/[slug]` và "Giờ bắt đầu" | Lưới vừa 375px; không cuộn ngang thêm; chiều cao ô bằng nhau giữa hai chế độ; nơ 14 × 10 px không đè chữ ở ô hẹp nhất (~76 px) | `E/` | Chưa chạy |
| TC-526 | E2E | AC-03.5, BR-07 | FE-11 / 2 | `SITE_FX` + `reducedMotion: "reduce"`: chọn một ô giờ | `transitionDuration` = `0s`; nắp mở tức thì; vẫn có hình hộp quà (không bị bỏ) | `E/` | Chưa chạy |
| TC-527 | E2E | AC-03.6 | FE-11 / 2 | `SITE_FX`: đọc chú giải cạnh lưới; mở `/admin/bookings` (QL) | Chú giải dùng cùng hình với ô; lưới Quản lý không có hình hộp quà | `E/` | Chưa chạy |
| TC-528 | Thủ công | AC-03.2 | FE-11 / 2 | `SITE_FX`: chụp lưới giờ, chuyển ảnh sang thang xám (hoặc bật bộ lọc grayscale của trình duyệt) | Phân biệt được cả 7 trạng thái chỉ bằng chữ + biểu tượng; chữ đọc rõ | Thủ công | Chưa chạy |

### 6. US-04: Bảng giá, tiến trình, thẻ Chi phí / Liên hệ

| Mã | Loại | Tiêu chí | FE / Đợt | Bước thực hiện | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TC-529 | Unit | Q6 | FE-6 / 1 | `peakSlotStarts`: nhóm 1 khung; nhóm mọi khung cùng giá | Trả tập **rỗng** cả hai | `WR/price-groups.test.ts` | Chưa chạy |
| TC-530 | Unit | Q6 | FE-6 / 1 | `peakSlotStarts`: giá cao nhất duy nhất; hai khung cùng giá cao nhất; hai nhóm ngày (thường / cuối tuần) | Đánh dấu đúng khung cao nhất; hai khung cùng cao nhất → đánh dấu **cả hai**; mỗi nhóm tính độc lập | `WR/price-groups.test.ts` | Chưa chạy |
| TC-531 | Unit | Q6, CLAUDE.md (tiền) | FE-6 / 1 | `peakSlotStarts` với giá chuỗi lớn: "9007199254740993" vs "9007199254740992"; chuỗi có độ dài khác nhau ("99000" vs "120000") | So sánh bằng `BigInt`: khung 9007199254740993 là cao nhất (không mất chính xác như `Number`); "120000" > "99000" (không so chuỗi theo chữ cái) | `WR/price-groups.test.ts` | Chưa chạy |
| TC-532 | Component | AC-04.1 | FE-6 / 1 | Render `price-table` với dữ liệu có khung cao điểm | Nhãn "Cao điểm" nằm đúng hàng cao điểm, là **chữ thật** (`data-season-part="noel"`), không nằm trong hàng khác; khung bảng có `data-season-slot="price-table"` + `relative`; giá `120.000 ₫/giờ`, thứ tự khung giờ, `tabular-nums` không đổi | `WR/components/price-table.test.tsx` | Chưa chạy |
| TC-533 | E2E | AC-04.1, AC-04.1 (ngoài mùa) | FE-6 / 1 | `SITE` Sáng và Tối: `/venues/[slug]` đọc bảng giá; rồi ngoài mùa | Viền kẹo gậy (`::before`, `pointer-events:none`) không che chữ; nhãn "Cao điểm" hiện, đạt AA (axe); ngoài mùa nhãn `display:none` và **không** có trong cây truy cập | `E/` | Chưa chạy |
| TC-534 | E2E | AC-04.1 (375px) | FE-6 / 1 | 375px: hàng có khung giờ dài nhất + "Cao điểm" + giá | Không xuống dòng, không cuộn ngang; nếu xuống dòng → bug (giảm `ml` / cỡ chữ, không đổi giá) | `E/` | Chưa chạy |
| TC-535 | Component | AC-04.2 | FE-7 / 1 | Render `booking-steps` ở từng bước | `li` có `data-step-state` = `done` / `current` / `todo` đúng; `nav aria-label="Tiến trình đặt sân"`, `aria-current="step"` đúng bước; số thứ tự, chữ, dấu tích bước xong **không đổi**; `data-step-bulb` / `data-step-wire` là `aria-hidden` | `WB/booking-steps.test.tsx` | Chưa chạy |
| TC-536 | E2E | AC-04.2, BR-07 | FE-7 / 1 | `/booking/new` mức `SITE`: vào từng bước, theo dõi `getAnimations()` bóng hiện tại 6 s; rồi `reducedMotion: "reduce"`; rồi 375px | Bước xong sáng tĩnh; bước hiện tại nhấp nháy ≤ 5 s rồi sáng tĩnh; bước sau tắt (không quầng); giảm chuyển động → `animationName: none`; 375px không cuộn ngang | `E/` | Chưa chạy |
| TC-537 | Component | AC-04.3, BR-02.6 | FE-8 / 1 | Render `price-summary` (`cost`) và `customer-info` | Thẻ Chi phí dùng `stocking-bough` (không còn `stocking-candy`); `customer-info` có `data-season-slot="contact"` + `relative`; chữ, nút sửa, gợi ý thiếu số điện thoại không đổi | `WB/price-summary.test.tsx` | Chưa chạy |
| TC-538 | E2E | AC-04.3, BR-05 | FE-8 / 1 | `SITE`: `/booking/new` đến bước Chi phí và Liên hệ; đo hộp minh họa so với giá, tổng tiền, nút sửa, gợi ý SĐT; so kích thước thẻ với `TOGGLE`; viewport 359px và 375px | Minh họa không giao các phần tử trên; kích thước thẻ không đổi; 359px ẩn minh họa; 375px vẫn hiện | `E/` | Chưa chạy |

### 7. US-05: Đặt sân thành công như mở quà (đợt 2)

| Mã | Loại | Tiêu chí | FE / Đợt | Bước thực hiện | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TC-539 | Unit | AC-05.1, AC-05.3 | FE-12 / 2 | `use-season-celebration`: `site_fx`, không giảm chuyển động, đơn mới, chưa có khoá | `play = true`; ghi khoá `sfc-confetti:booking:<id>` (hoặc `series:<id>`) **một lần**, chỉ khi thật sự chạy | `WB/use-season-celebration.test.tsx` | Chưa chạy |
| TC-540 | Unit | AC-05.3, AC-05.4 | FE-12 / 2 | Cùng hook: (a) `site`; (b) giảm chuyển động; (c) `already`; (d) đã có khoá; (e) `TOGGLE` / ngoài mùa | Cả 5 trường hợp `play = false`, **không** ghi khoá | `WB/use-season-celebration.test.tsx` | Chưa chạy |
| TC-541 | Unit | AC-05.3 | FE-12 / 2 | Mount hai lần (React StrictMode) cho cùng đơn | Chỉ **1** lần chạy hoạt cảnh, `play` không bị tắt ở lần mount thứ hai (khoá đã ghi) | `WB/use-season-celebration.test.tsx` | Chưa chạy |
| TC-542 | Unit | AC-05.4, BR-07 | FE-12 / 2 | Mock `import()` của chunk confetti; chạy hook ở `site` và giảm chuyển động | Chunk confetti **không** được import | `WB/use-season-celebration.test.tsx` | Chưa chạy |
| TC-543 | Component | AC-05.1, AC-05.4 | FE-12 / 2 | Render `booking-success` và `recurring-success` với `play` true / false; render lỗi `BOOKING_CONFLICT` | `data-gift-play` có khi `play`, không có khi tĩnh; có `gift-box` + `gift-lid` `aria-hidden`; khối tóm tắt có `data-season-slot="gift-ticket"`; mã đơn, nút "Xem đơn" / "Đặt tiếp" hiện ngay; trạng thái lỗi **không** render quà / confetti | `WB/booking-success.test.tsx` | Chưa chạy |
| TC-544 | E2E | AC-05.1, BR-07 | FE-12 / 2 | `SITE_FX`, không giảm chuyển động: đặt sân một lần thành công (đơn mới); theo dõi `[data-gift-play]` và confetti | Hoạt cảnh mở quà + phiếu ≤ 1,2 s; confetti có trong DOM ≥ 3 s và **bị gỡ trong ≤ 4,5 s**; chỉ bắn **một lần** | `E/` | Chưa chạy |
| TC-545 | E2E | AC-05.2 | FE-12 / 2 | Như TC-544: click "Xem đơn của tôi" trong 100 ms đầu; đo CLS; kiểm `pointer-events` của confetti; kiểm focus + vùng thông báo | Nút bấm được ngay, chuyển trang đúng; mã đơn đọc được từ khung đầu; focus ở tiêu đề như hiện tại; confetti `pointer-events:none`, không chặn thao tác; CLS = 0 | `E/` | Chưa chạy |
| TC-546 | E2E | AC-05.3 | FE-12 / 2 | Sau TC-544: F5; quay lại màn hình thành công cùng tab; giả API trả `already` | Cả ba trường hợp: không `data-gift-play`, không confetti, hiện ngay trạng thái cuối (hộp đã mở, thẻ ở vị trí); khoá không ghi thêm | `E/` | Chưa chạy |
| TC-547 | E2E | AC-05.1, AC-05.3 | FE-12 / 2 | `SITE_FX`: đặt **định kỳ** thành công (một chuỗi) | Hoạt cảnh và confetti chạy một lần, khoá `series:<id>`; F5 không chạy lại | `E/` | Chưa chạy |
| TC-548 | E2E | AC-05.4 | FE-12 / 2 | `SITE` rồi `SITE_FX` + `reducedMotion: "reduce"`: đặt sân thành công; xem Network | Hiện tĩnh hộp quà đã mở + phiếu; không confetti; **không** request chunk script confetti | `E/` | Chưa chạy |
| TC-549 | E2E | AC-05.4 (biên: lỗi) | FE-12 / 2 | `SITE_FX`: gửi đặt sân bị 409 `BOOKING_CONFLICT` (giả bằng `page.route`) | Không hộp quà, không confetti; thông báo lỗi tiếng Việt như hiện tại ("Khung giờ này đã có người đặt…"); không khoá ghi | `E/` | Chưa chạy |
| TC-550 | Thủ công | AC-05.1 | FE-12 / 2 | Điện thoại thật, `SITE_FX`: đặt một sân | Hộp quà mở + phiếu trồi lên mượt, confetti 3–4 s không che nút; không giật, không chặn thao tác | Thủ công | Chưa chạy |

### 8. US-06: Đơn của tôi, Hồ sơ, Mã check-in

| Mã | Loại | Tiêu chí | FE / Đợt | Bước thực hiện | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TC-551 | Component | AC-06.3, BR-08 | FE-9 / 1 | Render `check-in-code-dialog` | Có `<div class="relative" data-season-slot="qr-frame">` **bọc ngoài** hộp trắng (`bg-white p-2 ring-1`); ảnh QR vẫn 256 px; `qrDataUrl` gọi với margin 2, mức M, đen / trắng như cũ (không đổi dữ liệu / thư viện) | `WC/check-in-code-dialog.test.tsx` | Chưa chạy |
| TC-552 | E2E | AC-06.4a, BR-08, TQ-7 | FE-9 / 1 | Mở hộp thoại "Mã check-in" ở 375px và 1280px × Sáng và Tối × `SITE` và `SITE_FX` (8 tổ hợp); chụp `[data-season-slot="qr-frame"]`; giải mã bằng `jsqr` + `pngjs` | Chuỗi giải mã **đúng bằng** `[data-testid=check-in-code-text]` ở cả 8 tổ hợp; hộp trắng vẫn nền trắng ở Tối | `E/` | Chưa chạy |
| TC-553 | E2E | AC-06.3, BR-08 | FE-9 / 1 | Đo hộp ảnh QR / hộp trắng so với hộp `::before` / `::after` của khung; kiểm `scrollWidth <= clientWidth` của dialog ở 375px | Trang trí nằm **ngoài** hộp trắng (không giao, kể cả bán trong suốt); quiet zone (lề 2 module + đệm 8 px) không đổi; dialog 375px không cuộn ngang | `E/` | Chưa chạy |
| TC-554 | E2E | AC-06.3, BR-04 | FE-9 / 1 | (a) `/staff/scan`; (b) màn hình đặt thành công; (c) ngoài mùa / `TOGGLE` mở "Mã check-in" | (a), (b): **không** có khung thiệp (và không QR ở (b)); (c) không khung, hộp thoại như trước | `E/` | Chưa chạy |
| TC-555 | Thủ công | AC-06.4b, BR-08 | FE-9 / 1 | Điện thoại thật: mở "Mã check-in" có khung ở Sáng rồi Tối, quét bằng `/staff/scan` (NV-A) | Cả 2 lần nhận đúng đơn. Một lần không quét được → **không đạt**, bỏ khung chứ không sửa QR | Thủ công | Chưa chạy |
| TC-556 | Component | AC-06.1, AC-07.1 | FE-13 / 2 | Render `PageHeader season` và `EmptyState season="otter-gift"` / `"gift"` | `PageHeader` thêm `data-season-slot="page-head"` + `relative`, **không** thêm chữ; `EmptyState` thêm `data-season-deco="empty-<tên>"`; chữ hướng dẫn và nút giữ nguyên; không prop → DOM như cũ | `web/src/components/layout/page-header.test.tsx` | Chưa chạy |
| TC-557 | Component | AC-06.1 | FE-14 / 2 | Render `booking-card` | `li` có `data-season-slot="ticket"` + `relative`; `article` có `data-season-deco="ticket-body"`; nhãn trạng thái, giá, giờ, nút Huỷ / Mã check-in giữ nguyên | `WM/booking-card.test.tsx` | Chưa chạy |
| TC-558 | E2E | AC-06.1, TQ-9 | FE-14 / 2 | `SITE`: `/account/bookings` và `/account` ở 1280px và 800px | ≥ 1024: `header-holly` cao 32 px hiện, không giao nút ở vùng `actions`; < 1024: ẩn; không còn móc `account-head` + tất cũ | `E/` | Chưa chạy |
| TC-559 | E2E | AC-06.1, TQ-10 | FE-14 / 2 | `/account/bookings` có đơn: đo hộp tem so với nhãn trạng thái và nút; Tab vào nút Huỷ / Mã check-in (chụp ảnh); so kích thước thẻ với `TOGGLE` | Tem nằm **hẳn trong** khung thẻ (không `right`/`top` âm), không giao nhãn, nút; khuyết bán nguyệt hai mép không cắt nội dung; vòng focus nút không bị cắt; thẻ không đổi kích thước; 375px `scrollWidth <= innerWidth` (không cuộn ngang); CLS = 0 | `E/` | Chưa chạy |
| TC-560 | E2E | AC-06.2 | FE-14 / 2 | Tài khoản chưa có đơn ở tab đang xem; `SITE` | Trạng thái rỗng hiện Rái Cá ôm quà (`otter-gift`); chữ hướng dẫn và nút "Tìm sân" như cũ; khung cùng kích thước (CLS = 0); ngoài mùa vẫn là SVG gốc | `E/` | Chưa chạy |

### 9. US-07: Khu Nhân viên và Quản lý

| Mã | Loại | Tiêu chí | FE / Đợt | Bước thực hiện | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TC-561 | E2E | AC-07.1, BR-10, TQ-9 | FE-15 / 2 | `SITE`: QL mở `/admin`; NV-A mở `/staff`, `/staff/inbox`, `/staff/scan`, `/staff/tasks` ở 1280px và 800px | ≥ 1024: đúng 1 minh họa đầu trang cao ≈ 32 px trong dải đệm 40 px; < 1024: ẩn; không đẩy nội dung (CLS = 0) | `E/` | Chưa chạy |
| TC-562 | E2E | AC-07.1, BR-10 | FE-15 / 2 | `/staff/inbox` và `/staff/tasks` khi rỗng | Minh họa `empty-gift` ≤ 120 px phía trên chữ hướng dẫn; chữ không đổi | `E/` | Chưa chạy |
| TC-563 | E2E | AC-07.2, BR-01, BR-10 | FE-15 / 2 | `SITE_FX` Tối và Sáng ở `/admin`, `/staff*`, `/admin/calendar`, `/admin/tasks` (Kanban): tìm phần tử trang trí trong bảng lịch, Kanban, lịch tổng, danh sách, khung camera; đếm tuyết; `getAnimations()` của minh họa | Không có minh họa trong các vùng dữ liệu / khung camera; **không tuyết** (cả Sáng, Tối); không animation mới ở minh họa; 375px không cuộn ngang | `E/` | Chưa chạy |
| TC-564 | E2E | AC-07.3, BR-04 | FE-15 / 2 | Ngoài mùa / `TOGGLE`: mở các trang trên | Không minh họa; 0 request `/themes/` | `E/` | Chưa chạy |
| TC-565 | E2E | AC-07.3 (bảo mật: sai quyền) | FE-15 / 2 | `SITE`: Khách An mở `/staff` và `/admin`; NV-A mở `/admin` | Vẫn bị chặn / chuyển hướng như hiện tại; không lộ minh họa hay nội dung của khu bị chặn | `E/` | Chưa chạy |
| TC-566 | Component | AC-07.1, AC-07.2 | FE-15 / 2 | Render `admin-dashboard-page`, `staff-schedule-page`, `scan-page`, `my-tasks-page`, `inbox-list` | Khối đầu trang có `data-season-slot="page-head"`; khung camera quét QR và bảng lịch **không** có móc trang trí; rỗng dùng `EmptyState season="gift"`; chữ không đổi | `web/src/features/*/components/*.test.tsx` | Chưa chạy |

### 10. US-08 và quy tắc chung (mức, ngoài mùa, 375px, giảm chuyển động, bàn phím, tương phản)

| Mã | Loại | Tiêu chí | FE / Đợt | Bước thực hiện | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TC-567 | E2E | AC-08.1 | FE-17 / 2 | Ngoài mùa: QL bấm "Xem trước" mức `SITE` ở `/admin/settings`, duyệt các trang trong tab | Thấy đúng phần của `SITE` (Hero, mũ, bảng giá, tiến trình, minh họa thẻ, khung QR, vé, minh họa admin / staff); **không** có ô giờ hộp quà, confetti, chuyển cảnh 0,6 s | `E/` | Chưa chạy |
| TC-568 | E2E | AC-08.1 | FE-17 / 2 | Như TC-567 với "Xem trước" `SITE_FX` | Thêm ô giờ hộp quà, chuyển cảnh Hero 0,6 s, mở quà + confetti; tab khác không bị ảnh hưởng (xem trước chỉ trong tab, như Q21) | `E/` | Chưa chạy |
| TC-569 | E2E | AC-08.2, BR-04 | FE-10, 17 / 1, 2 | Ngoài mùa; chế độ Tắt; mức `TOGGLE`: mở `/`, `/venues`, `/venues/[slug]`, `/booking/new`, `/account/bookings`, `/admin`, `/staff`; ghi Network | **0** request tới `/themes/noel.css`, `/themes/noel/*` và chunk confetti; không phần tử trang trí hiện (`display:none` hoặc không có) | `E/` | Chưa chạy |
| TC-570 | E2E | BR-04, BR-05 | FE-10, 17 / 1, 2 | Ngoài mùa / Tắt / `TOGGLE`: duyệt các màn hình ở mục đầu requirements, kiểm bằng DOM (không so ảnh baseline) | Không có phần tử / thuộc tính trang trí Noel hiện (`data-season-deco`, `data-season-part="noel"` ẩn hoặc không có; `<html>` không `data-season-scope` site/site_fx); không tải `noel.css`; chiều cao Hero, kích thước thẻ / ô giờ / lưới bằng lúc trước (đo `getBoundingClientRect`) | `E/` | Chưa chạy |
| TC-571 | E2E | BR-05, BR-01 | FE-10, 17 / 1, 2 | `SITE` và `SITE_FX` × Sáng / Tối: `/`, `/venues`, `/venues/[slug]`, `/booking/new`, `/account`, `/account/bookings`, `/admin`, `/staff*` ở 375px | `scrollWidth <= innerWidth` ở **mọi** trang; mỗi trang đúng một `h1`; CLS = 0 ở `/`, `/venues/[slug]`, `/booking/new`, `/account/bookings` | `E/` | Chưa chạy |
| TC-572 | E2E | BR-07 (giảm chuyển động) | FE-17 / 2 | `SITE_FX` + `reducedMotion: "reduce"`: duyệt `/`, `/venues`, `/venues/[slug]`, `/booking/new` (đặt sân thành công), `/account/bookings`; chờ 6 s rồi gọi `document.getAnimations()` | Không animation / transition chạy; không tuyết, không confetti; trạng thái cuối hiện ngay; không tải script hiệu ứng | `E/` | Chưa chạy |
| TC-573 | E2E | BR-01, AC-02.2, AC-03.3 | FE-17 / 2 | Bàn phím thuần: Tab qua thẻ cụm sân, ô giờ, nút Huỷ / Mã check-in, hộp thoại QR; `SITE_FX` Sáng và Tối | Mọi phần tử focus có vòng nhìn thấy đủ, không bị trang trí che / cắt; đóng hộp thoại bằng Esc, focus trả đúng chỗ | `E/` | Chưa chạy |
| TC-574 | E2E | BR-01 (AA cả Sáng, Tối) | FE-10, 17 / 1, 2 | axe trên `/`, `/venues`, `/venues/[slug]`, `/booking/new`, `/account/bookings`, `/admin`, `/staff` ở `SITE` và `SITE_FX`, Sáng và Tối | 0 vi phạm mức serious / critical (tương phản, tên, label); không phần tử trang trí nào trong cây truy cập | `E/` | Chưa chạy |
| TC-575 | E2E | BR-01 (tuyết) | FE-17 / 2 | Tìm tuyết rơi ở: `SITE` Tối; `SITE_FX` Sáng; `SITE_FX` Tối + giảm chuyển động; `SITE_FX` Tối khu khách; `SITE_FX` Tối ở `/admin`, `/staff` | Chỉ tuyết khi **đủ 4 điều kiện** (`SITE_FX` + Tối + khu khách + không giảm chuyển động); các trường hợp còn lại không tuyết; tuyết đọng trên cây Hero Sáng là hình tĩnh, không phải tuyết rơi | `E/` | Chưa chạy |
| TC-576 | E2E | BR-03, Q2 | FE-10, 17 / 1, 2 | Mức `TOGGLE`, xem nút gạt Sáng / Tối | Không phần nào của chức năng này; hành vi nút gạt như trước | `E/` | Chưa chạy |
| TC-577 | E2E | BR-04 (biên mùa) | FE-10 / 1 | Cấu hình mặc định (01/12 → 06/01): `page.clock` 06/01/2027 23:59 giờ VN rồi 07/01/2027 00:00; chạy với `TZ=America/New_York` | Còn trang trí lúc 23:59 ngày 06/01; mất trang trí lúc 00:00 ngày 07/01 (theo giờ VN, không theo múi giờ máy) | `E/` | Chưa chạy |
| TC-578 | Lighthouse | BR-09 | FE-10, 17 / 1, 2 | Đo `/venues/[slug]` ở 4 tổ hợp (`SITE` / `SITE_FX` × Sáng / Tối), Mobile | Cả 4 hạng mục ≥ **90** theo trung vị 3 lần đo trên production (không đo local); ghi điểm vào `docs/lighthouse.md` | Lighthouse | Chưa chạy |
| TC-579 | Static | CLAUDE.md | FE-10, 17 / 1, 2 | `cd web && npm run lint && npm run build && npm test` (typecheck nằm trong build / test) | Tất cả pass; không dùng `any`; `globals.css` khối `season:noel` ≤ 2048 byte | Lệnh | Chưa chạy |
| TC-580 | Thủ công | BR-01, BR-05, Q3 | FE-10, 17 / 1, 2 | Điện thoại thật 375px, `SITE_FX` Sáng và Tối: đi qua `/` → `/venues` → chi tiết → đặt sân → đơn của tôi | Các màn hình dùng được, chữ đọc rõ, không cuộn ngang, không che nút / chữ; trang trí không gây khó chịu; ngoài mùa giao diện như cũ | Thủ công | Chưa chạy |

## Tổng kết số lượng

**TC mới: TC-477..TC-580 (104 test case)** + **6 test cũ cần sửa** (TC-458, 434, 474, 459, 394, 419).

| Nhóm | Số TC mới | Ghi chú |
| --- | --- | --- |
| Hạ tầng / tĩnh (ngân sách, chuyển động, tương phản) | 17 | TC-477..493 |
| Thành công (AC theo US) | 66 | US-01..08 ở từng mức |
| Lỗi / dữ liệu sai | 6 | TC-481, 507, 531, 540, 542, 549 |
| Biên | 13 | TC-500, 501, 503, 512, 526, 534, 538, 541, 558, 561, 572, 576, 577 |
| Bảo mật / quyền | 2 | TC-554 (khung QR không lộ ở `/staff/scan`), TC-565 (sai quyền) |

Theo loại (đã đếm bằng grep): Static 16 · Unit 10 · Component 13 · E2E 57 · Lighthouse 2 · Thủ công 6 = **104**.

Theo đợt: đợt 1 (FE-1..10) = TC-477..517 và TC-529..538, 551..555, 569..571, 574..577, 579; đợt 2 (FE-11..17) = TC-518..528, 539..550, 556..566, 567..568, 572..573, 575, 578, 580 (một số TC chạy ở cả hai đợt, ghi "1, 2" ở cột FE / Đợt).

## Câu hỏi cho BA

Đã chốt 2026-12-12 (chủ dự án đồng ý cả 6 đề xuất): (1) TC-570 kiểm bằng DOM, bỏ so ảnh baseline; (2) TC-500/501 giữ theo TQ-1, BA sửa câu AC-01.4 cho khớp; (3) tem TC-559 nằm hẳn trong khung thẻ, kiểm không cuộn ngang 375px; (4) TC-517 giữ bước nhìn bằng mắt khi nghiệm thu; (5) Lighthouse đạt theo trung vị 3 lần đo trên production; (6) TC-524 kiểm hình học + axe, không đo pixel. Hiện không còn câu hỏi mở.

## Ghi chú cách kiểm CLS (chốt 2026-12-12, sau CI PR #89)

"CLS 0" trong TC-512, 514, 544/545, 559, 561, 571/574 nghĩa là **không có lần dịch bố cục nào do phần tử Noel gây ra**: không nguồn dịch (`layout-shift` sources) nào là, hoặc nằm trong, `[data-season-deco]`, `[data-season-part]`, `[data-season-slot="ticket-stamp"]`, `[data-season-slot^="empty-"]`, `[data-season-slot="venue-hero-hat"]`, `[data-season-slot="qr-frame"]`. Đo một lượt (`expectNoNoelShift` trong `web/e2e/season-support.ts`).

Lý do: các trang có dữ liệu có sẵn CLS nền của app kể cả khi tắt mùa (thanh header – nút gạt Sáng/Tối, chân trang khi dữ liệu về ~0,024, số đếm ở tab), dao động giữa các lần tải lớn hơn ngưỡng 0,001 nên so tổng bật/tắt không ổn định. CLS nền này ngoài phạm vi chức năng, theo dõi bằng bugfix riêng.

Ngoại lệ: TC-503 (Hero `/` 375px) vẫn giữ ngưỡng tuyệt đối: CLS bật mùa − CLS tắt mùa ≤ 0,001.
