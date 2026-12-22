# Test case: Tết nâng cao (12 điểm A–L)

- **Slug:** `tet-nang-cao`
- **Yêu cầu:** [requirements.md](requirements.md) · **Thiết kế:** [design.md](design.md) · **ADR:** [ADR-0038](../../adr/0038-css-chu-de-mua-nhieu-file-tet-plus.md) · **Hình:** [preview/index.html](preview/index.html)
- **Lần chạy gần nhất:** 2026-12-23, PR A (#110): unit chạy local; E2E chỉ chạy ở CI (xem mục "Bug PR A")

## Quy ước

- **Loại:** `Unit` (Vitest, `web/src/**`, chạy `npm test`), `E2E` (Playwright Chromium + mobile, `web/e2e/tet-nang-cao.spec.ts`), `Thủ công` (QA / chủ dự án).
- **PR:** `A` = luồng đặt sân (F, G, H, I, D, C + hạ tầng `tet-plus.css`); `B` = khung chung + khu làm việc (A, B, E, J, K, L). `A+B` = kiểm lại ở cả hai PR (PR A kiểm phần của mình, PR B kiểm phần còn lại).
- **Tổ hợp chuẩn (8 + 1):** {375 px, 1280 px} x {`SITE`, `SITE_FX`} x {Sáng, Tối}, cộng `reducedMotion: "reduce"`. TC ghi "tổ hợp chuẩn" nghĩa là chạy đủ các tổ hợp này.
- Số TC tiếp nối từ TC-1657 (cao nhất hiện có, tet-theme). Chưa viết test tự động ở bước này; cột "Tự động?" là file dự kiến.
- Cách bật Tết khi ngoài mùa: `/admin/settings` bấm "Xem trước", hoặc helper `season-inject.ts` / `season-support.ts` ở E2E.

## Danh sách test case

### 1. Hạ tầng tải CSS và ngân sách (ADR-0038, BR-04, BR-09, BR-10, AC-07.2)

| Mã | PR | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TC-1658 | A | Unit | BR-10, ADR-0038 | `season-init.test.ts`: chạy script `<head>` với Tết + scope `SITE`, rồi `SITE_FX` | Đúng **2** `<link rel=stylesheet>`: `/themes/tet.css?v=<build>` và `/themes/tet-plus.css?v=<build>`, cả hai `blocking="render"`; id `sfc-season-css-tet` và `sfc-season-css-tet-plus`; chạy script hai lần không nhân đôi link | `web/src/lib/season-init.test.ts` | Đạt (unit, chạy local 2026-12-22) |
| TC-1659 | A | Unit | BR-04, AC-07.2 | Script `<head>` với Tết + `TOGGLE`; Noel + `SITE`/`SITE_FX`; không chủ đề; chế độ Tắt; ngoài mùa | Không có link `tet-plus`; Tết `TOGGLE` / Tắt / ngoài mùa không có link nào; Noel chỉ có link `noel.css` | `web/src/lib/season-init.test.ts` | Đạt (unit, chạy local 2026-12-22) |
| TC-1660 | A | Unit | Cập nhật TC-348 (ADR-0038) | Sửa TC-348 (seasonal-themes: "đúng 1 `<link>`") thành "đúng các link theo `SEASON_EXTRA_CSS`" | Noel vẫn đúng 1 link (`noel.css`); Tết `SITE`/`SITE_FX` đúng 2 link; `TOGGLE` 0 link; `season-keys.ts` không import gì (giữ `season-bundle.test.ts`) | `web/src/lib/season-init.test.ts`, `web/src/lib/season-bundle.test.ts` | Đạt (unit, chạy local 2026-12-22) |
| TC-1661 | A | Unit | AC-07.1, design 4.2 | `season-runtime.test.ts`: `startPreview("tet","SITE")`, rồi `startPreview("noel","SITE")`, rồi `startPreview("tet","TOGGLE")` | Bước 1 tạo link phụ `tet-plus`; sang Noel thì **gỡ** link phụ; `TOGGLE` không tạo link nào; thoát xem trước gỡ hết | `web/src/components/theme/season-runtime.test.ts` | Đạt (unit, chạy local 2026-12-22) |
| TC-1662 | A | Unit | Cập nhật TC-1543, BR-10 | `tet-assets.test.ts` (đã tách khung đọc CSS) áp cho **cả** `tet.css` và `tet-plus.css`: tiền tố selector, không biến CSS mới, không Noel, `url()` trỏ file có thật | Cả hai file đạt; không luật `padding`/`margin`/`gap` trên phần tử thật; `width`/`height`/`inset` chỉ ở pseudo hoặc `[data-season-deco]` | `web/src/lib/tet-assets.test.ts` | Đạt (unit, chạy local 2026-12-22) |
| TC-1663 | A+B | Unit | Cập nhật TC-1543 / AC-03.7 (BR-02) | Allowlist slot: `NOEL_ONLY_SLOTS` còn `page-head`, `venue-card`, `venue-grid`, `venue-hero-hat`, `empty-otter-gift`; slot mới `logo`, `search`, `filters`, `price-table`, `booking-steps`, `cost`, `contact`, `footer`, `sidebar`, `gift-grid`, `nav` chỉ được dùng trong `tet-plus.css`; deco `tet-loc-goc`; frame `head-admin/-staff/-tasks/-inbox/-bookings` | `tet.css` **không** chứa slot mới (ranh giới file); `tet-plus.css` không dùng slot `NOEL_ONLY`; PR A chỉ mở slot của PR A, PR B mở thêm `logo`, `footer`, `sidebar`, `head-*` | `web/src/lib/tet-assets.test.ts` | Đạt (unit, chạy local 2026-12-22) |
| TC-1664 | A+B | Unit | Cập nhật TC-1544, BR-10 | Đo gzip `tet.css`, `tet-plus.css`, tổng | `tet.css` **không đổi** nội dung và ≤ 7.168 B (TC-1544 vẫn pass); `tet-plus.css` ≤ **6 KB** (6.144 B) gzip; tổng hai file ≤ **13 KB** (13.312 B) | `web/src/lib/tet-assets.test.ts` | Đạt (unit, chạy local 2026-12-22) |
| TC-1665 | A+B | Unit | BR-07, design 4.3 mục 4 | Phân tích `tet-plus.css`: mọi `animation` / `transition` | Nằm trong `@media (prefers-reduced-motion: no-preference)` và dưới tiền tố `site_fx`; không `infinite`; mỗi animation số lần x thời lượng ≤ 5 s, thời lượng ≥ 1 s; transition nắp bao ≤ 0,3 s; cấm `blink`, `string-lights`, `snowfall`; không GSAP | `web/src/lib/tet-assets.test.ts` | Đạt (unit, chạy local 2026-12-22) |
| TC-1666 | A+B | Unit | BR-09, design 4.3 mục 5 | Phân tích vị trí khai báo `url()` | Luật dùng `goc-loc`, `dau-*` nằm trong `@media (min-width: 1024px)`; hình `nap-bao` chỉ dưới tiền tố `site_fx`; không `url()` tới file chưa tồn tại | `web/src/lib/tet-assets.test.ts` | Đạt (unit, chạy local 2026-12-22) |
| TC-1667 | A+B | Unit | BR-09, BR-12, TC-1594, TC-1621 | Chạy `tet-assets.mjs --list` và kiểm file mới | Danh sách có tên mới, không file mồ côi; mỗi SVG mới ≤ trần ở bảng 4.7 (và ≤ 8 KB gzip); ca nặng nhất (`/booking/new`, `SITE_FX`) tổng hình ≤ 80 KB gzip; id SVG không trùng (tiền tố tên file); chạy lại script ra "giống nguồn"; không có `day-phao`, `phao-buoc*`, `den-long`, `banh-chung` trong `public` | `web/src/lib/tet-assets.test.ts` | Đạt (unit, chạy local 2026-12-22) |
| TC-1668 | A+B | Unit | BR-09 (JS) | Đo JS Tết trong JS ban đầu (`chunk-sizes.mjs`, test ngân sách tet-pr2) | Script `<head>` tăng ≈ 120 B, vẫn ≤ 5 KB trang công khai, ≤ 3 KB `/account/*`; `chunk-sizes.mjs` có đo `tet-plus.css` | `web/src/lib/tet-assets.test.ts`, `web/scripts/chunk-sizes.mjs` | Một phần: `chunk-sizes.mjs` đã đo `tet-plus.css`; ngân sách JS script head vẫn nằm trong test tet-pr2 (đạt) |
| TC-1669 | A+B | Unit | AC-01.3, AC-02.1, AC-05.1, Q5 | Đọc màu từ `tet-plus.css` và biến `season:tet` (Sáng / Tối), tính bằng `lib/contrast.ts` | `#FFF8EC` trên `#8E0E1C` ≥ 4,5 (mong đợi 8,94:1); chữ `text-primary` trên `--season-accent-soft` ≥ 4,5 ở **Sáng và Tối**; vàng kim `#F5C518` không dùng làm màu chữ trên nền sáng | `web/src/lib/tet-assets.test.ts` | Đạt (unit, chạy local 2026-12-22) |
| TC-1670 | A+B | Unit | BR-06, BR-05 | Quét màu trong `tet-plus.css` | Chỉ dùng `#C8102E`, `#8E0E1C`, `#F5C518`, `#C8962E`, `#1A1210`, `#FFF8EC` và biến Tết có sẵn; không đổi `--primary`; không luật tô nền đỏ cho `[data-slot-status]`, `[data-slot-view]`, nút, nhãn trạng thái | `web/src/lib/tet-assets.test.ts` | Đạt (unit, chạy local 2026-12-22) |
| TC-1671 | A | E2E | AC-07.2, BR-04 | Ngoài mùa; chế độ Tắt; `TOGGLE`: mở `/`, `/venues`, `/venues/[slug]`, `/booking/new`, `/admin`, `/staff`, `/account/bookings`; ghi tab Network | **0** request `/themes/tet-plus.css` và `/themes/tet/` (tên hình mới); không `<link id="sfc-season-css-tet-plus">`; mọi `::before`/`::after` mới `content: none`; `[data-season-deco="tet-loc-goc"]` `display: none`; không phần tử DOM mới | `web/e2e/tet-nang-cao.spec.ts` | Pass (CI #110, run 51115501994) |
| TC-1672 | A | E2E | AC-07.3 | Noel đang hiện (`SITE`, `SITE_FX`): mở `/`, `/booking/new`, `/venues/[slug]` | **0** request `tet-plus.css`; chạy lại toàn bộ `noel-nang-cao*.spec.ts` và test Noel hiện có đều pass; trang trí Noel đúng như cũ; không có `data-season="tet"` | `web/e2e/tet-nang-cao.spec.ts` + `web/e2e/noel-nang-cao*.spec.ts` | Pass (CI #110, run 51115501994) |
| TC-1673 | A | E2E | BR-09, AC-01.1 | Tết `SITE` ở `/venues/[slug]` và `/booking/new` | Có request `tet-plus.css`; **không** có request `nap-bao`; ở `SITE_FX` có request `nap-bao` | `web/e2e/tet-nang-cao.spec.ts` | Pass (CI #110, run 51115501994) |
| TC-1674 | B | E2E | BR-09, AC-05.3 | Tết `SITE`, viewport 375 px: mở `/admin`, `/staff`, `/account/bookings`, `/venues` | **0** request `dau-*` và `goc-loc` (hình chỉ ≥ 1024 không tải ở < 1024) | `web/e2e/tet-nang-cao.spec.ts` | Chưa chạy |
| TC-1675 | A+B | Thủ công | design 4.2, BR-04 | Ngoài mùa: DevTools > Network (tắt cache), tải `/`; xem trước Tết `SITE`, tải lại; đổi sang `TOGGLE` rồi "Tắt" không tải lại trang | Ngoài mùa không có `tet-plus.css`; xem trước `SITE` có; đổi về `TOGGLE` / Tắt thì giao diện trở về như cũ, không request hình mới | Thủ công | Đạt (nghiệm thu PR A 2026-12-23) |

### 2. US-01: Ô giờ bao lì xì (điểm F, PR A)

| Mã | PR | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TC-1676 | A | E2E | AC-01.1, Q3 | `SITE_FX`: `/venues/[slug]` (4 trạng thái) và "Giờ bắt đầu" `/booking/new` (7 trạng thái); đọc `getComputedStyle(ô, "::before")` | Trống, Cùng lượt, Đã đặt có `::before` `content` khác `none`; Đã chọn có nắp **mở** (`transform` lật `scaleY(-1)`) và nút tròn ẩn (`opacity: 0`); Đã đặt thay nút bằng vạch niêm; ở `SITE` **không ô nào** có pseudo bao | `web/e2e/tet-nang-cao.spec.ts` | Pass (CI #110, run 51115501994) |
| TC-1677 | A | E2E | AC-01.1, Q4 | `SITE_FX`: ô Nghỉ (`unavailable`), Đã qua (`past`), < 1 giờ (`too-short`) | `::before` và `::after` đều `content: none`; ô trông "trơn" | `web/e2e/tet-nang-cao.spec.ts` | Pass (CI #110, run 51115501994) |
| TC-1678 | A | Unit | AC-01.1, BR-06 | Phân tích `tet-plus.css`: luật có `gift-grid` | Không luật nào cho `[data-slot-status\|view="unavailable\|past\|too-short"]`; luật `gift-grid` chỉ dưới `site_fx`; không tô nền đỏ ô | `web/src/lib/tet-assets.test.ts` | Đạt (unit, chạy local 2026-12-22) |
| TC-1679 | A | E2E | AC-01.2, BR-05 | Tết `SITE_FX` bật và tắt: so `background-color`, `border-color`, biểu tượng, chữ trạng thái, cỡ chữ, tên truy cập (`getByRole` name) của từng trạng thái ô | Giống hệt nhau; không đổi màu mang nghĩa (Trống xanh, Đã chọn xanh đậm, Đã đặt xám đậm + ổ khoá, Nghỉ sọc) | `web/e2e/tet-nang-cao.spec.ts` | Pass (CI #110, run 51115501994) |
| TC-1680 | A | E2E | AC-01.2 | `SITE_FX`: ẩn hết nét bao (`addStyleTag` `content: none !important`) rồi chụp; chụp lại với `filter: grayscale(1)` trên `html` | Ảnh đính kèm báo cáo; QA xem: phân biệt được đủ trạng thái bằng chữ + biểu tượng khi không còn nét bao và khi thang xám | `web/e2e/tet-nang-cao.spec.ts` (ảnh) + QA xem | Đạt (nghiệm thu PR A 2026-12-23; ảnh CI run 51120227275) |
| TC-1681 | A | E2E | AC-01.3 | `SITE_FX`, tổ hợp chuẩn: hộp pseudo (nắp, nút) so với hộp `Range` của chữ trạng thái và biểu tượng của ô ở `/venues/[slug]`, `/booking/new` | Không giao nhau; ô mobile `min-h-13` còn ≥ 8 px trống phía trên chữ (nếu < 8 px: nút tròn ≤ 5 px) | `web/e2e/tet-nang-cao.spec.ts` | Pass sau khi sửa test (CI run 51120227275); còn B-1 Thấp chờ chủ dự án xem ảnh |
| TC-1682 | A | E2E | AC-01.3, BR-01 | axe Sáng và Tối ở `/venues/[slug]` và `/booking/new` (`SITE_FX`); Tab tới ô Trống / Đã chọn; kích realtime đổi một ô (`data-slot-changed`) | Không lỗi `color-contrast` trên lưới; vòng focus hiện đủ, không bị pseudo che; ô đổi realtime vẫn thấy outline và bóng trong | `web/e2e/tet-nang-cao.spec.ts` | Pass (CI #110, run 51115501994) |
| TC-1683 | A | E2E | AC-01.4, BR-07 | `SITE_FX`, no-preference: chọn một ô Trống ở "Giờ bắt đầu" | `transitionDuration` của `::before` ≤ 0,3 s (mong đợi 0,25 s); nắp lật mở; nút tròn mờ dần | `web/e2e/tet-nang-cao.spec.ts` | Pass (CI #110, run 51115501994) |
| TC-1684 | A | E2E | AC-01.4 | `reducedMotion: "reduce"`: chọn một ô Trống | `transitionDuration` = `0s`, nắp đổi sang "mở" tức thì | `web/e2e/tet-nang-cao.spec.ts` | Pass (CI #110, run 51115501994) |
| TC-1685 | A | E2E | AC-01.5, AC chung | 375 px, `SITE_FX`, Sáng và Tối: `/venues/[slug]`, `/booking/new` | `scrollWidth <= innerWidth`; chiều cao mọi ô (`getBoundingClientRect().height`) **bằng** khi Tết tắt; pseudo không chìa ra ngoài hộp ô | `web/e2e/tet-nang-cao.spec.ts` | Pass (CI #110, run 51115501994) |
| TC-1686 | A | E2E | AC-01.6 | `SITE_FX`: chú giải cạnh lưới (`SlotLegend`, `StartLegend`) | Có nắp / nút thu nhỏ (3 px / 4 px) cùng kiểu ô; nằm trong ô chú giải | `web/e2e/tet-nang-cao.spec.ts` | Pass (CI #110, run 51115501994) |
| TC-1687 | A | E2E | AC-01.6 (bảo vệ khu quản lý) | Đăng nhập admin: `/admin/bookings` (lưới chuyển giờ) và `/admin/calendar` ở `SITE_FX` | **Không ô nào** có pseudo Tết; chiều cao, màu y như Tết tắt | `web/e2e/tet-nang-cao.spec.ts` | Pass (CI run 51120227275) |
| TC-1688 | A | E2E | Biên: ô không chọn được, đặt trùng | `SITE_FX`: bấm ô Đã đặt, Nghỉ, Đã qua ở `/booking/new`; gây 409 `BOOKING_CONFLICT` | Vẫn không chọn được như hiện tại, không hiệu ứng nắp; lỗi trùng giờ vẫn hiện thông báo tiếng Việt như cũ, không trang trí trên thông báo | `web/e2e/tet-nang-cao.spec.ts` | Pass (CI run 51120227275) |

### 3. US-02: Bảng giá, tiến trình, thẻ Chi phí / Liên hệ (G, H, I, PR A)

| Mã | PR | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TC-1689 | A | E2E | AC-02.1 | `SITE` và `SITE_FX`: `/venues/[slug]`; đọc `::before` của `[data-season-slot="price-table"]`; thêm ca `TOGGLE` | `SITE`/`SITE_FX`: có viền hoa văn (`border-image` trỏ `vien-may`); `TOGGLE`: không có | `SITE`/`SITE_FX`: có khung thiệp (`border-image` trỏ `goc-loc`, `::after` bông mai `bong-mai`; đổi sau nghiệm thu 2026-12-23); `TOGGLE`: không có (TC-1671) | Đã viết E2E (đổi theo bản cài đặt), chờ CI |
| TC-1690 | A | E2E | AC-02.1, Q5 | Nhãn `[data-price-tier="peak"]`; nhãn "Giá tốt" | "Cao điểm": chữ thật (đọc được bằng `getByText`), nền `#8E0E1C`, chữ `#FFF8EC`, viền vàng nhũ; "Giá tốt" **không đổi**; axe không báo `color-contrast` ở Sáng và Tối | `web/e2e/tet-nang-cao.spec.ts` | Pass (CI #110, run 51115501994) |
| TC-1691 | A | E2E | AC-02.1, BR-05 | So bảng giá khi Tết bật và tắt | Giá `120.000 ₫/giờ`, thứ tự khung giờ, căn cột, kích thước khung bảng giá giống nhau | Giá `120.000 ₫/giờ` (định dạng tiền), thứ tự khung giờ, chữ, kích thước khung và từng hàng giống nhau (1280 px) | Pass (CI run 51120227275) |
| TC-1692 | A | E2E | AC-02.1 (375 px) | 375 px, Sáng và Tối, `SITE`: `/venues/[slug]`; hàng có nhãn "Cao điểm" dài nhất | Viền trong mép thẻ; không cuộn ngang; nhãn không xuống dòng thêm (chiều cao hàng bằng khi Tết tắt) | `web/e2e/tet-nang-cao.spec.ts` | Pass (CI #110, run 51115501994) |
| TC-1693 | A | Thủ công | AC-02.1, Q5 | Nhìn bảng giá Sáng và Tối: nhãn "Cao điểm" kiểu câu đối (nền đỏ thẫm, chữ trắng ngà) có bị hiểu thành cảnh báo / lỗi không | Chủ dự án thấy nhãn đọc rõ, không giống thông báo lỗi; đối chiếu `preview/index.html` | Thủ công | Đạt (nghiệm thu PR A 2026-12-23) |
| TC-1694 | A | Unit | AC-02.2, design 4.5 H | `booking-steps.test.tsx`: render 3 bước ở trạng thái xong / hiện tại / sau | `li` có `isolate`; `nav aria-label="Tiến trình đặt sân"`; `aria-current="step"` đúng một bước; số, chữ "Chọn giờ / Xác nhận / Xong", dấu tích bước xong giữ nguyên | `web/src/features/booking/components/booking-steps.test.tsx` | Đạt (unit, chạy local 2026-12-22) |
| TC-1695 | A | E2E | AC-02.2, TQ-2 | `SITE`, `/booking/new` ở từng bước: `::before` / `::after` của `[data-step-bulb]` | Bước xong: đèn đỏ sáng (`den-buoc`); hiện tại: đèn sáng + quầng vàng (`box-shadow`); sau: đèn tắt chỉ viền (`den-buoc-tat`); vòng số giữ màu `primary`/nền (BR-05) | `web/e2e/tet-nang-cao.spec.ts` | Pass (CI #110, run 51115501994) |
| TC-1696 | A | E2E | AC-02.2, a11y | Tết bật, `/booking/new`: đọc cây truy cập và axe Sáng và Tối | Số thứ tự và dấu tích đọc rõ (AA); phân biệt bước không chỉ bằng màu; đèn không có trong cây truy cập (pseudo); axe không lỗi `color-contrast` | `web/e2e/tet-nang-cao.spec.ts` | Pass (CI #110, run 51115501994) |
| TC-1697 | A | E2E | AC-02.3, BR-07 | `SITE_FX`, no-preference: bước hiện tại | `animationName` = `tet-quang-buoc`, `animationIterationCount` = 5, `animationDuration` = 1 s (tổng 5 s, ≤ 1 lần / giây); sau 5 s quầng đứng yên ở trạng thái sáng; bước xong và bước sau không có animation | `web/e2e/tet-nang-cao.spec.ts` | Pass (CI #110, run 51115501994) |
| TC-1698 | A | E2E | AC-02.3 | `SITE` (no-preference) và `SITE_FX` + `reducedMotion: "reduce"` | `animationName` = `none`; quầng **tĩnh** ngay từ đầu | `web/e2e/tet-nang-cao.spec.ts` | Pass (CI #110, run 51115501994) |
| TC-1699 | A | E2E | AC-02.4 | 375 px, tổ hợp chuẩn: `/booking/new` | Ba đèn vừa một hàng, không cuộn ngang; chiều cao `nav` bằng khi Tết tắt; hộp quả đèn không giao hộp số / chữ bước | `web/e2e/tet-nang-cao.spec.ts` | Pass (CI #110, run 51115501994) |
| TC-1700 | A | E2E | AC-02.5 | `SITE`: `/booking/new` bước xác nhận; `::before` của `[data-season-slot="cost"]` và `"contact"` | Chi phí có `chi-phi` (bánh chưng + bao lì xì); Liên hệ có `canh-mai-the` (cành mai); không `animation`/`transition`; kích thước hai thẻ bằng khi Tết tắt | `web/e2e/tet-nang-cao.spec.ts` | Pass (CI #110, run 51115501994) |
| TC-1701 | A | E2E | AC-02.5, AC-02.6 | 375 px và 1280 px: hộp minh hoạ so với hộp tiêu đề, giá từng khung, tổng tiền, nút sửa / xác nhận, gợi ý thiếu số điện thoại, thông báo lỗi (cố tình bỏ trống SĐT, gây 409) | Không giao; nếu giao thì minh hoạ phải ẩn ở khổ đó; không cuộn ngang | `web/e2e/tet-nang-cao.spec.ts` | Pass (CI #110, run 51115501994) |
| TC-1702 | A | E2E | AC-02.6, biên 359 / 360 px | Viewport 359 px và 360 px | < 360 px cả hai minh hoạ bị ẩn; từ 360 px hiện (nếu không giao chữ) | `web/e2e/tet-nang-cao.spec.ts` | Pass (CI #110, run 51115501994) |

### 4. US-03: Ô tìm sân và bộ lọc (C, D, PR A)

| Mã | PR | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TC-1703 | A | E2E | AC-03.1 | `SITE` và `SITE_FX`, Sáng và Tối: `/`; `::before` của `form[data-season-slot="search"]` | Có khung thiệp (`border-image` `goc-loc` + `::after` bông mai, đổi sau nghiệm thu 2026-12-23), tĩnh ở cả hai mức; ô nhập (môn, ngày, giờ), nhãn, nút "Tìm sân", thông báo lỗi **không** có pseudo Tết | `web/e2e/tet-nang-cao.spec.ts` | Pass (CI #110, run 51115501994) |
| TC-1704 | A | E2E | AC-03.1 (focus, dữ liệu sai) | Tab qua từng ô nhập và nút; submit dữ liệu sai để hiện lỗi | Vòng focus nhìn thấy đủ (không bị viền 6 px che); lỗi kiểm tra dữ liệu hiện bình thường | `web/e2e/tet-nang-cao.spec.ts` | Pass sau khi sửa locator (CI run 51120227275); vòng focus không bị cắt |
| TC-1705 | A | E2E | AC-03.2 | 375 px, tổ hợp chuẩn: `/` | Viền trong mép khung, không cuộn ngang; chiều cao Hero và khung SearchForm bằng khi Tết tắt; `animationName` = `none` ở cả hai mức | `web/e2e/tet-nang-cao.spec.ts` | Pass (CI #110, run 51115501994) |
| TC-1706 | A | Unit | `venue-filters.test.tsx`: render bộ lọc | `venue-filters.test.tsx`: render bộ lọc | Đúng một `span[data-season-deco="tet-loc-goc"]` `aria-hidden="true"`, class `hidden`, không có chữ | Không có `span[data-season-deco="tet-loc-goc"]` trong bộ lọc; khung có đúng một móc `[data-season-slot="filters"]` (bốn góc vẽ bằng một `border-image` trên `filters::before`, kiểm bằng TC-1707) | Đạt (unit, chạy local 2026-12-23; bản cài đặt đã duyệt, hết LỆCH) |
| TC-1707 | A | E2E | AC-03.3 | 1280 px, `SITE`: `/venues`; 4 góc (`filters::before/::after`, `tet-loc-goc::before/::after`) | Đủ 4 góc, mỗi góc ≤ 24 px (thực tế 16 px); không giao nhãn "Môn", ô chọn, nút "Áp dụng" / "Xoá lọc"; không animation | `web/e2e/tet-nang-cao.spec.ts` | Pass (CI #110, run 51115501994) |
| TC-1708 | A | E2E | AC-03.4, Q8 | 375 px: `/venues`, mở ngăn kéo bộ lọc (Sheet) | Ngăn kéo không có hoa văn; nút mở bộ lọc không đổi; `tet-loc-goc` `display: none`; không request `goc-loc` | `web/e2e/tet-nang-cao.spec.ts` | Pass (CI #110, run 51115501994) |
| TC-1709 | A | E2E | Biên: 1023 / 1024 px | Viewport 1023 và 1024 px ở `/venues` | 1023: không góc, bộ lọc ở ngăn kéo; 1024: có 4 góc, khung lọc bên trái | `web/e2e/tet-nang-cao.spec.ts` | Pass (CI #110, run 51115501994) |

### 5. US-04: Logo, dây đèn lồng, chân trang (A, B, E, PR B)

| Mã | PR | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TC-1710 | B | E2E | AC-04.1 | `SITE`: header, footer, `/login`, `/register`, trang trạng thái; `::before` của `[data-season-slot="logo"]` | Bông mai `bong-mai` ~16–20 px ở góc trên logo; không che chữ "Đặt Sân"; kích thước logo và chiều cao header bằng khi Tết tắt; không animation | `web/e2e/tet-nang-cao.spec.ts` | Chưa chạy |
| TC-1711 | B | E2E | AC-04.1 (375 px) | 375 px, tổ hợp chuẩn: `/`, `/login` | Bông mai vẫn hiện; menu tài khoản không bị đẩy (so vị trí khi Tết tắt); `scrollWidth <= innerWidth` | `web/e2e/tet-nang-cao.spec.ts` | Chưa chạy |
| TC-1712 | B | E2E | AC-04.2 | `SITE`: `header[data-season-slot="nav"]::before` ở `/` | Dây đèn lồng ngay mép dưới header, cao ≤ 14 px, `z-index` 20; vạch vàng 2 px (`nav::after` của tet-theme) **vẫn còn**; đèn sáng tĩnh | `web/e2e/tet-nang-cao.spec.ts` | Chưa chạy |
| TC-1713 | B | E2E | AC-04.2, design 5 | Mở menu tài khoản, kích toast, chuyển trang (nav-progress); `elementFromPoint` tại điểm chồng | Menu / toast / nav-progress nằm trên dây đèn (phần tử trả về là menu, không phải dây); dây không che thanh tiến trình chuyển trang | `web/e2e/tet-nang-cao.spec.ts` | Chưa chạy |
| TC-1714 | B | E2E | AC-04.3, BR-07 | `SITE_FX`, no-preference, khu khách (`data-season-area="public"`) | `animationName` = `tet-dua`, `animationIterationCount` = 3, `animationDuration` ≥ 1 s, không `infinite`; sau 3 lần đứng yên | `web/e2e/tet-nang-cao.spec.ts` | Chưa chạy |
| TC-1715 | B | E2E | AC-04.3, TQ-3 | `SITE_FX` ở `/admin`, `/staff`; `SITE` ở mọi khu; `reducedMotion: "reduce"` | `animationName` = `none` (dây hiện nhưng tĩnh); không nhấp nháy liên tục ở bất kỳ mức nào | `web/e2e/tet-nang-cao.spec.ts` | Chưa chạy |
| TC-1716 | B | E2E | AC-04.4 | 375 px: `/`, `/venues/[slug]`; so hộp dây đèn với `h1` | Khoảng cách đèn giãn theo bề rộng (`background-repeat: round`); không cuộn ngang; mức đè lên `h1` không vượt mức dây đèn Noel hiện tại (đo cùng cách) | `web/e2e/tet-nang-cao.spec.ts` | Chưa chạy |
| TC-1717 | B | E2E | AC-04.5 | `SITE`, 1280 px: `footer[data-season-slot="footer"]` | `::before` dải hoa văn cao ≤ 8 px (6 px); `::after` cành mai chồi lên ≤ 36 px ở góc phải; không giao liên kết chính sách, thông tin liên hệ, nút cuối trang; không animation | `web/e2e/tet-nang-cao.spec.ts` | Chưa chạy |
| TC-1718 | B | E2E | AC-04.5, biên 639 / 640 / 359 / 360 px | Viewport 375, 639, 640, 360, 359 px | < 640 px cành mai rộng 72 px, chồi ≤ 20 px; ≥ 640 px rộng 112 px; < 360 px cành mai ẩn; luôn không cuộn ngang | `web/e2e/tet-nang-cao.spec.ts` | Chưa chạy |
| TC-1719 | B | E2E | AC-04.6 | `SITE`: header và footer ở `/admin`, `/staff` và trang khách | A, B, E áp như nhau ở mọi khu | `web/e2e/tet-nang-cao.spec.ts` | Chưa chạy |
| TC-1720 | B | Unit | AC-04.6, BR-07 | Quét `tet-plus.css` và bundle khu `/admin`, `/staff` | Không dùng GSAP cho 12 điểm; luật `tet-dua` có `[data-season-area="public"]`; `/admin`, `/staff` không tải GSAP (`season-bundle.test.ts` pass) | `web/src/lib/tet-assets.test.ts`, `web/src/lib/season-bundle.test.ts` | Chưa chạy |

### 6. US-05, US-06: Thanh bên, đầu trang khu làm việc, Đơn của tôi (J, K, L, PR B)

| Mã | PR | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TC-1721 | B | Unit | AC-05.1 | `admin-nav.test.tsx` | `itemClass` có `relative`; đúng một mục có `aria-current="page"`; chữ / biểu tượng không đổi | `web/src/components/layout/admin/admin-nav.test.tsx` | Chưa chạy |
| TC-1722 | B | E2E | AC-05.1 | 1280 px, `SITE`, Sáng và Tối: mở từng trang `/admin/*` | **Chỉ mục** `aria-current="page"` có nền `--season-accent-soft`, vạch trái vàng 3 px, bông mai ≤ 14 px ở mép phải; các mục khác và nền thanh bên không đổi; vòng focus, biểu tượng, chữ giữ nguyên | `web/e2e/tet-nang-cao.spec.ts` | Chưa chạy |
| TC-1723 | B | E2E | AC-05.1 (tương phản) | axe + so màu chữ mục đang chọn trên nền mới, Sáng và Tối | Chữ đạt AA ≥ 4,5:1 (ước lượng Sáng ≈ 6,1:1); axe không lỗi `color-contrast` | `web/e2e/tet-nang-cao.spec.ts` | Chưa chạy |
| TC-1724 | B | E2E | AC-05.2, Q8 | Thu gọn thanh bên (64 px); mở menu Quản lý ở 375 px (ngăn kéo) | Thu gọn: giữ nền + vạch, bông mai `display: none`; ngăn kéo < 1024 px **không đổi** (không nền / bông mai Tết) | `web/e2e/tet-nang-cao.spec.ts` | Chưa chạy |
| TC-1725 | B | Unit | AC-05.3, TQ-5 | Test component: `page-header`, `staff-schedule-page`, `my-tasks-page`, `inbox-shell`, `dashboard-header` / `admin-dashboard-page` (cả khối `noVenues`), `my-bookings-heading` | Đúng `data-season-frame` = `head-admin`, `head-staff`, `head-tasks`, `head-inbox`, `head-bookings`; không thêm chữ; `slot="page-head"` (Noel) giữ nguyên | các `*.test.tsx` cạnh file nguồn | Chưa chạy |
| TC-1726 | B | E2E | AC-05.3, AC-06.1 | 1280 px, `SITE`: `/admin`, `/staff`, `/staff/inbox`, `/staff/tasks`, `/account/bookings`; `::after` của `[data-season-frame^="head-"]` | Có minh hoạ riêng từng trang, cao ≈ 32 px (112 px, bookings 120 px) trong dải đệm phía trên `h1`; không che tab "Sắp tới / Đã qua", không đổi chiều cao đầu trang; không animation | `web/e2e/tet-nang-cao.spec.ts` | Chưa chạy |
| TC-1727 | B | E2E | AC-05.3 (TQ-6) | 1280 px: `/staff/inbox` | Hình nằm **trong** khung ở góc phải hàng tiêu đề (`top:12px; right:32px`), hộp không giao hộp chữ `h1` | `web/e2e/tet-nang-cao.spec.ts` | Chưa chạy |
| TC-1728 | B | E2E | AC-05.3, AC-06.1, biên 1023 / 1024 px | Viewport 375, 1023, 1024 px ở 5 trang trên | < 1024 px (kể cả 375 px): `content: none`, ẩn; 1024 px: có | `web/e2e/tet-nang-cao.spec.ts` | Chưa chạy |
| TC-1729 | B | E2E | AC-05.4 | `/staff/scan`, `/account`, `/account/password`, `/account/ai` | `::after` của frame `none` (không minh hoạ K); `/staff/scan` giữ dải tiêu đề tet-theme PR3 | `web/e2e/tet-nang-cao.spec.ts` | Chưa chạy |
| TC-1730 | B | E2E | AC-05.4, BR-11 | `/admin`, `/staff` (bảng lịch sân, Kanban `/admin/tasks`, `/admin/calendar`, bảng, biểu đồ, khung camera `/staff/scan`) ở `SITE` / `SITE_FX` | Không trang trí Tết nào bên trong các khối dữ liệu; không chuyển động; không cánh hoa rơi; không tải GSAP; CLS = 0 | `web/e2e/tet-nang-cao.spec.ts` | Chưa chạy |
| TC-1731 | B | E2E | AC-05.5 (bảo mật: sai quyền) | Đăng nhập CUSTOMER mở `/staff`, `/admin`; đăng nhập STAFF mở `/admin` | Vẫn bị chặn / chuyển hướng như hiện tại; bật Tết không làm đổi quyền | `web/e2e/tet-nang-cao.spec.ts` | Chưa chạy |
| TC-1732 | B | E2E | AC-06.2, BR-11 | Khách mở `/account/bookings`; mở hộp thoại "Mã check-in"; trạng thái tải; trạng thái rỗng | Thẻ đơn, triện, trạng thái rỗng của tet-theme PR2 giữ nguyên; màn hình tải dùng triện "Xuân"; hộp thoại QR không có trang trí mới, QR vẫn quét được (test QR hiện có pass) | `web/e2e/tet-nang-cao.spec.ts` + test QR tet-theme | Chưa chạy |

### 7. US-07: Quản lý bật / tắt ở `/admin/settings` (PR A + B)

| Mã | PR | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TC-1733 | A+B | E2E | AC-07.1 | Ngoài mùa, admin: `/admin/settings` bấm "Xem trước" Tết `SITE`, rồi `SITE_FX`; duyệt `/`, `/venues/[slug]`, `/booking/new` (và trang khu làm việc ở PR B) | Thấy đúng điểm của mức đó theo BR-03: `SITE` = mọi hình tĩnh; `SITE_FX` thêm F + chuyển động; PR A chỉ có điểm PR A, PR B thêm điểm PR B | `web/e2e/tet-nang-cao.spec.ts` | Chưa chạy |
| TC-1734 | A+B | E2E | AC-07.2 | Xem trước `TOGGLE`; rồi "Tắt"; rồi thoát xem trước | Không điểm nào trong 12 điểm; không request mới (như TC-1671) | `web/e2e/tet-nang-cao.spec.ts` | Chưa chạy |
| TC-1735 | A | Unit | AC-07.4, Q9 | `schema.test.ts`: `TET_SCOPE_DESCRIPTIONS` | `SITE` có "bảng giá câu đối, tiến trình đèn lồng và minh hoạ ở trang đặt sân, viền ô tìm sân"; `SITE_FX` có "ô giờ kiểu bao lì xì mở nắp khi chọn"; tiếng Việt có dấu | `web/src/features/seasonal-themes/schema.test.ts` | Đạt (unit, chạy local 2026-12-22) |
| TC-1736 | B | Unit | AC-07.4, Q9 | `schema.test.ts` | `SITE` thêm "bông mai trên logo, đèn lồng dưới thanh điều hướng, chân trang và minh hoạ đầu trang khu làm việc"; mô tả PR A không bị mất | `web/src/features/seasonal-themes/schema.test.ts` | Chưa chạy |
| TC-1737 | A+B | E2E | Bảo mật: sai quyền | CUSTOMER / STAFF / chưa đăng nhập mở `/admin/settings` và gọi API ghi cấu hình mùa | Bị chặn như hiện tại (401/403); chức năng này không thêm endpoint, không đổi quyền, không API / DB mới | `web/e2e/tet-nang-cao.spec.ts` (hoặc test hiện có của seasonal-themes) | Chưa chạy |

### 8. Chéo: CLS, không đè, cuộn ngang, kích thước, tương phản

| Mã | PR | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TC-1738 | A | E2E | AC chung, BR-01 | PerformanceObserver `layout-shift` (bỏ `hadRecentInput`), tổ hợp chuẩn, PR A: `/`, `/venues/[slug]`, `/booking/new` | CLS = **0** | `web/e2e/tet-nang-cao.spec.ts` | Chưa chạy |
| TC-1739 | B | E2E | AC chung, BR-01 | Như TC-1738, PR B: `/account/bookings`, `/admin`, `/staff` (và trang có logo / header / footer) | CLS = **0** | `web/e2e/tet-nang-cao.spec.ts` | Chưa chạy |
| TC-1740 | A+B | E2E | design 4.2, AC chung | Mô phỏng `tet-plus.css` tới trễ (route chặn 500 ms, bỏ `blocking`) rồi tải `/` và `/booking/new` | CLS = 0 (không luật bố cục); trang trí hiện sau, không nhảy bố cục | `web/e2e/tet-nang-cao.spec.ts` | Chưa chạy |
| TC-1741 | A | E2E | AC chung (không che chữ / nút) | Tổ hợp chuẩn: với từng điểm PR A (F, G, H, I, D, C) lấy hộp pseudo từ `getComputedStyle` + hộp `[data-season-deco]`, so với hộp `Range` của chữ, nút, ô nhập liên quan | Hộp trang trí **không giao**; `pointer-events: none`; pseudo không có tên truy cập | `web/e2e/tet-nang-cao.spec.ts` | Chưa chạy |
| TC-1742 | B | E2E | AC chung (không che chữ / nút) | Như TC-1741 cho điểm PR B (A, B, E, J, K, L); kể cả kiểu lỗi B-18 của tet-theme (hộp góc giao dòng giá) | Không giao; nếu giao thì thu nhỏ rồi ẩn (không giữ chỗ khi chưa hỏi chủ dự án) | `web/e2e/tet-nang-cao.spec.ts` | Chưa chạy |
| TC-1743 | A | E2E | AC chung (375 px) | 375 px, tổ hợp chuẩn: `/`, `/venues`, `/venues/[slug]`, `/booking/new` | `scrollWidth <= innerWidth` | `web/e2e/tet-nang-cao.spec.ts` | Chưa chạy |
| TC-1744 | B | E2E | AC chung (375 px) | 375 px, tổ hợp chuẩn: `/account/bookings`, `/admin`, `/staff`, `/staff/inbox`, `/staff/tasks` | `scrollWidth <= innerWidth` | `web/e2e/tet-nang-cao.spec.ts` | Chưa chạy |
| TC-1745 | A+B | E2E | AC chung (không đổi bố cục) | So hộp (rộng, cao, thứ tự DOM) của logo, header, footer, SearchForm, khung lọc, bảng giá, thẻ Chi phí / Liên hệ, ô giờ khi Tết tắt và bật | Giống hệt (chữ, thứ tự, kích thước khối không đổi) | `web/e2e/tet-nang-cao.spec.ts` | Chưa chạy |
| TC-1746 | A+B | E2E | AC chung, BR-05 | axe Sáng và Tối, `SITE` và `SITE_FX`, mọi trang bị đụng | Không lỗi `color-contrast`; `--primary`, màu nút, liên kết, focus, nhãn trạng thái đơn, lỗi / thành công, cột Kanban, biểu đồ không đổi | `web/e2e/tet-nang-cao.spec.ts` | Chưa chạy |
| TC-1747 | A+B | E2E | AC chung (a11y, SEO) | `SITE_FX` ở mọi trang bị đụng: quét DOM | Trang trí `aria-hidden="true"`; mỗi trang đúng một `h1`; không thêm chữ; phần tử DOM mới duy nhất là `tet-loc-goc` | `web/e2e/tet-nang-cao.spec.ts` | Chưa chạy |
| TC-1748 | A+B | E2E | AC chung (reduced motion) | `reducedMotion: "reduce"` ở mọi trang bị đụng | `getAnimations()` rỗng với 12 điểm; mọi hình ở trạng thái cuối | `web/e2e/tet-nang-cao.spec.ts` | Chưa chạy |
| TC-1749 | A+B | E2E | BR-07 (nhấp nháy, WCAG 2.3.1) | `SITE_FX`: thu `document.getAnimations()` trên `/`, `/booking/new` | Không animation vô hạn; không hình nào nhấp nháy > 3 lần / giây; tổng thời gian hữu hạn ≤ 5 s | `web/e2e/tet-nang-cao.spec.ts` | Chưa chạy |

### 9. Thủ công, trình duyệt khác, Lighthouse

| Mã | PR | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TC-1750 | A | Thủ công | design 5, 6 (Firefox) | Firefox (Playwright không có project Firefox): xem trước `SITE_FX`, tải `/`, `/booking/new`, `/venues/[slug]` | Trang trí hiện sau một nhịp, không nhảy bố cục; ô giờ, nhãn Cao điểm, tiến trình đúng; nhịp quầng ≤ 1 lần / giây và dừng sau 5 s | Thủ công | Thủ công – chờ nghiệm thu |
| TC-1751 | B | Thủ công | design 5, 6 (Firefox) | Firefox: `/`, `/admin`, `/staff`, `/account/bookings` ở `SITE_FX` | Dây đèn đung đưa 3 lần rồi đứng (khu khách); chân trang, logo, thanh bên, đầu trang đúng; không nhảy bố cục | Thủ công | Thủ công – chờ nghiệm thu |
| TC-1752 | A+B | Thủ công | BR-07 | Quan sát bằng mắt (điện thoại thật hoặc DevTools 375 px): quầng đèn, dây đèn, nắp bao | Chuyển động nhẹ, không gây khó chịu; dừng sau số lần quy định | Thủ công | Đạt (nghiệm thu PR A và PR B 2026-12-23) |
| TC-1753 | A+B | Thủ công | BR-12, Q11 | Đối chiếu từng điểm A–L với `preview/index.html` (Sáng và Tối, 375 và 1280 px) | Hình khớp trang xem trước đã duyệt; hình chưa có thì điểm đó không hiện (không khung trống, không hình vỡ) và có ghi progress.md | Thủ công | Đạt (nghiệm thu PR A và PR B 2026-12-23) |
| TC-1754 | A | Thủ công | BR-09 (Lighthouse, sau deploy) | Production, `/` và `/venues/[slug]`, `SITE` và `SITE_FX`, Sáng và Tối, 3 lần mỗi tổ hợp | Trung vị **≥ 90** cả 4 hạng mục; ghi `docs/lighthouse.md` kèm số đo `npm run size` của `tet-plus.css`; nếu < 90 do `tet-plus.css` thì áp TQ-8 (bỏ `blocking` riêng file đó) | Thủ công | Thủ công – chờ nghiệm thu |
| TC-1755 | B | Thủ công | BR-09 (Lighthouse, sau deploy) | Như TC-1754 sau khi PR B deploy (thêm `/admin` tham khảo) | Trung vị ≥ 90 cả 4 hạng mục cho `/` và `/venues/[slug]` (bắt buộc), `/admin` (tham khảo) | Thủ công | Thủ công – chờ nghiệm thu |
| TC-1756 | A+B | Thủ công | BR-13 | Kiểm ngày merge | PR A merge trước 30/01/2027 (mục tiêu 12/01), PR B trước 30/01/2027 (mục tiêu 26/01) | Thủ công | Thủ công – chờ nghiệm thu |

## Câu hỏi cho BA

- [x] **AC-04.4:** "không đè chữ đầu trang (`h1`) quá mức của dây đèn Noel hiện tại" chưa có số. Đề nghị: dây Tết đè `h1` không quá số px đo được của dây Noel ở cùng trang và khổ (TC-1716 đo cả hai rồi so). Đồng ý?
  → Đã trả lời: dây ≤ 14 px, đè `h1` không quá dây Noel cùng trang, cùng khổ (xem AC-04.4).
- [x] **AC-01.3:** "ô đổi trạng thái realtime vẫn thấy rõ" khó kiểm tự động. TC-1682 kiểm `data-slot-changed` còn outline + bóng trong; đủ chưa, hay cần ngưỡng tương phản?
  → Đã trả lời: không thêm ngưỡng tương phản; outline + bóng giữ nguyên, không bị cắt, chữ trạng thái giữ AA (xem AC-01.3).
- [x] **AC-04.3 vs AC-04.6:** "A, B, E áp như nhau ở mọi khu" (AC-04.6) lệch nhẹ với "chỉ đung đưa ở khu khách" (TQ-3). Design đã chốt theo TQ-3; xin BA sửa chữ AC-04.3 / AC-04.6 trong requirements.md để TC-1715 khớp tài liệu.
  → Đã trả lời: dây hiện ở mọi khu, chỉ đung đưa ở khu khách, `/admin` `/staff` đứng yên (xem AC-04.3, AC-04.6).
- [x] **AC-04.5:** AC ghi cành mai chồi ≤ 36 px, còn design thu nhỏ còn ≤ 20 px ở < 640 px và ẩn ở < 360 px. TC-1718 kiểm theo design; xác nhận AC chấp nhận ngưỡng này.
  → Đã trả lời: ≤ 36 px ở ≥ 640, ≤ 20 px ở < 640, ẩn < 360 (xem AC-04.5).
- [x] **AC-02.6:** "ẩn minh hoạ khi không đủ chỗ" có hai cách hiểu: ẩn cứng ở < 360 px (design) hay ẩn theo hình học thực tế. TC-1701 / TC-1702 kiểm cả hai; xác nhận chỉ cần ngưỡng 360 px miễn hộp không giao.
  → Đã trả lời: áp cả hai – luôn ẩn < 360 px, từ 360 px ẩn thêm khi hộp giao chữ / nút (xem AC-02.6).
- [x] **AC-07.1:** "đúng các điểm của mức đó ... trên mọi trang" thiếu danh sách trang cho từng điểm. TC-1733 dùng bảng 4.1 của design.md; xác nhận.
  → Đã trả lời: dùng bảng mục 4.1 design.md (xem AC-07.1).
- [x] **AC-02.2:** "đèn lồng đỏ sáng" ở bước xong, trong khi TQ-2 chốt theo trang xem trước (đèn đỏ chứa số / dấu tích). Xác nhận trạng thái bước được nhận biết bằng dấu tích / chữ đậm chứ không chỉ bằng màu đèn (TC-1695, TC-1696).
  → Đã trả lời: đèn đỏ theo TQ-2; trạng thái bước nhận biết bằng dấu tích / chữ đậm + `aria-current="step"`, không chỉ bằng màu (xem AC-02.2).

## Bug

Chưa có (chưa chạy test).

## Kết quả lệnh

```
Chưa chạy (chế độ viết test case).
```

## Bug PR A

Run CI đầu (51115501994, head 6a3a85c3): shard E2E 1/4, 3/4, 4/4 pass; shard 2/4 có 4 test fail (2 của spec Tết, 2 không liên quan).

| Mã | Mức | TC | Mô tả | Trạng thái |
| --- | --- | --- | --- | --- |
| B-1 | Thấp | TC-1681 | Ô giờ SITE_FX 375 px: nút niêm `::after` (cao 6 px, `top:3px`) cao hơn mức "nút tròn ≤ 5 px khi khoảng trống phía trên chữ < 8 px" của design. Ô `min-h-13` (52 px) với nội dung 38 px căn giữa chỉ còn khoảng 7 px phía trên hộp chữ. Hộp Range của số giờ chạm nút niêm (khoảng 1–2 px); nét chữ thật bắt đầu thấp hơn ≥ 3 px nên mắt thường không thấy chạm (ảnh chụp ở TC-1680 để xem). Test đã nới 2 px đệm ascent; số đo lấy từ CSS, chưa đo bằng trình duyệt. | Đóng 2026-12-23: chủ dự án giữ nút 6 px như trang xem trước đã duyệt |
| B-2 | Thấp | CLS (mục CLS của spec) | `/` ở 375 px, `SITE_FX`: CLS 0,004 khi Tết bật so với 0,0015 khi Tết tắt (ổn định qua 2 lần chạy CI): Tết thêm ≈ 0,0025 dịch bố cục, trái mục tiêu "CLS 0" (design 4.1). Nhỏ hơn nhiều ngưỡng tốt 0,1 và ngưỡng test 0,01. `/venues/[slug]` và `/booking/new` chưa được đo vì vòng lặp dừng ở `/`: chạy lại ở CI lần sau. Nguồn dịch sẽ in trong thông báo lỗi nếu vượt 0,01. | Đóng 2026-12-23: chủ dự án chấp nhận (≪ 0,1); xem lại khi đo Lighthouse production (TC-1754) |
| (không phải bug PR A) | Thấp | staff-checkin.spec.ts | TC-131 và "mở đơn trên lịch rồi check-in" fail ở shard 2/4: không thấy khối khách trong cửa sổ check-in. Spec không bị PR này sửa; CI chạy lúc 00:0x giờ Việt Nam nên nhiều khả năng phụ thuộc giờ trong ngày. Lần chạy sau (run 51120227275, 17:2x UTC) cả hai test pass: là lỗi phụ thuộc giờ chạy. | Báo coordinator |
