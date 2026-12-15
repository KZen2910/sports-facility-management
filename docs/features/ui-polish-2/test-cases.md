# Test case: Nâng cấp giao diện đợt 2 (ui-polish-2)

- **Slug:** `ui-polish-2`
- **Yêu cầu:** [requirements.md](requirements.md) · **Thiết kế:** [design.md](design.md) · **ADR:** [ADR-0034](../../adr/0034-phan-hoi-quet-check-in-web-audio-rung-va-phan-loai-o-web.md)
- **Lần chạy gần nhất:** 2026-12-15 (QA chạy test). `npm run lint` sạch; `npm run typecheck` sạch; `npm test` (web, gồm `*.parity.test.ts`): **432 file, 5581 test pass, 3 expected-fail (B-1), 0 lỗi**. Lần chạy đầu có 9 test timeout 30 s ở 7 file không liên quan chức năng (tasks, staff-schedule...) do máy tải (dev server đang chạy); chạy lại toàn bộ thì pass hết. E2E chỉ chạy trên CI, `npm run build` không chạy (dev server dùng `.next`).

Chức năng chỉ sửa `web/`, không đổi API / database / quyền (BE 0 task) nên **không có test API mới**. Đánh số tiếp từ TC-1283 (số lớn nhất hiện có là admin-analytics).

**Cột "Loại":** `U` = Unit (Vitest, `web/src/...`) · `E` = E2E (Playwright, **chỉ chạy trên CI**, không chạy local) · `T` = Thủ công.
**Nhóm (trong cột Tiêu chí):** `[TC]` thành công · `[L]` lỗi · `[B]` biên · `[BM]` bảo mật / truy cập.

**Ma trận 6 tổ hợp + TOGGLE** (design mục 6): mỗi kịch bản E2E công khai mở bằng `openSeasonPage(browser, setup)` với `{mode:"OFF"}`, `{scope:"TOGGLE"}`, `{scope:"SITE"}`, `{scope:"SITE_FX"}` × `dark: false|true` = **8 lần mở** (6 tổ hợp + TOGGLE Sáng / Tối). "Mặc định" = OFF và TOGGLE; "Noel" = SITE và SITE_FX. Helper dùng từ `web/e2e/season-support.ts`: `openSeasonPage`, `measureCls`, `pseudoBox`, `axeSerious`, `expectNoHorizontalScroll`, `boxOf`.

Viết tắt file test: `PG` = `web/e2e/ui-polish-2.spec.ts` (công khai) · `SC` = `web/e2e/ui-polish-2-scan.spec.ts` (`role: "staff"`, 375px, Sáng / Tối × Mặc định / Noel `SITE_FX`) · `NN` = `web/e2e/noel-nang-cao.spec.ts`.

## Danh sách test case

### 1. Bảng giá: logic và component (US-01, BR-04)

| Mã | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-1284 | U | [TC] AC-01.2, BR-04 | `priceTiers` với nhóm có 2 mức giá (120.000 và 180.000) | Khung 180.000 = `"peak"`, khung 120.000 = `"value"` | `web/src/features/browse/price-groups.test.ts` | Pass |
| TC-1285 | U | [B] AC-01.2 | `priceTiers` với nhóm 1 khung; nhóm nhiều khung nhưng cùng một mức giá | Trả `Map` rỗng (không nhãn nào) | `price-groups.test.ts` | Pass |
| TC-1286 | U | [B] BR-04 | `priceTiers` 3 mức (100 / 150 / 200 nghìn); 2 khung cùng giá cao nhất và 2 khung cùng giá thấp nhất | Mức giữa không nhãn; các khung trùng max đều "peak", trùng min đều "value" | `price-groups.test.ts` | Pass |
| TC-1287 | U | [B] BR-04 (tiền) | `priceTiers` với giá lớn hơn `Number.MAX_SAFE_INTEGER` (chuỗi 17+ chữ số, chênh nhau 1 đồng); giá sai dạng ("abc", "", "12,5", âm) | So sánh bằng `BigInt` đúng (không làm tròn); khung giá sai dạng bị bỏ, không ném lỗi; sau khi bỏ còn < 2 khung → không nhãn | `price-groups.test.ts` | Pass |
| TC-1288 | U | [TC] BR-04 | `peakSlotStarts` viết lại dựa trên `priceTiers` (phần hàm của TC-532) | Trả đúng tập giờ bắt đầu có nhãn "peak"; nhóm 1 mức giá → tập rỗng | `price-groups.test.ts` | Pass |
| TC-1289 | U | [TC] AC-01.6 | `priceRowSpeech(slot, tier)` và `formatVndSpoken(120000)` | "05:00 đến 17:00, 120.000 đồng một giờ, Giá tốt"; không nhãn thì không đuôi; tiền theo `Intl.NumberFormat('vi-VN')` | `price-groups.test.ts`, `web/src/lib/format.test.ts` | Pass |
| TC-1290 | U | [TC] AC-01.1, AC-01.6 | Render `PriceTable` 2 sân, mỗi sân 2 nhóm ngày | Một `section#bang-gia` có `data-tour="venue-price-table"`, đúng 1 `h2` "Bảng giá · Sân 1 · Pickleball"; mỗi nhóm một `h3`; mỗi khung giờ một hàng có `span.sr-only` câu liền mạch; phần nhìn thấy `aria-hidden`; giá định dạng `120.000 ₫` + "/giờ" | `web/src/features/browse/components/price-table.test.tsx` | Pass |
| TC-1291 | U | [TC] AC-01.6, venue-browse AC-05.1 | Render `PriceTable` rồi `renderToString` / đọc DOM ban đầu | Bảng của **mọi** sân có trong HTML; sân không chọn có thuộc tính `hidden`; chỉ 1 khối không `hidden` | `price-table.test.tsx` | Pass |
| TC-1292 | U | [TC] AC-01.3, BR-04 | Render trong `CourtSelectionProvider`, bấm nút sân 2 ở bộ chọn; rồi gọi `select` từ ngoài (giả lưới giờ) | `h2` đổi thành "Bảng giá · Sân 2 · Cầu lông", khối sân 2 hiện, sân 1 `hidden`; chọn từ ngoài cũng đổi bảng (đồng bộ hai chiều, một state duy nhất) | `price-table.test.tsx` | Pass |
| TC-1293 | U | [B] AC-01.4, BR-04 | Cụm chỉ có 1 sân; sân đang chọn không còn trong `courts` | Không hiện bộ chọn sân; sân đang chọn không hợp lệ → về sân đầu | `price-table.test.tsx` | Pass |
| TC-1294 | U | [B] AC-01.4 | Nhóm ngày không có khung giá; sân không nhóm nào có giá; cụm không có sân | Nhóm: "Chưa nhận đặt"; sân: "Sân này chưa có bảng giá"; cụm không sân: `PriceTable` không render (trang giữ `EmptyState`) | `price-table.test.tsx` | Pass |
| TC-1295 | U | [TC] AC-01.2, AC-01.7 | Render hàng có nhãn peak / value | Nhãn là **chữ thật** "Cao điểm" / "Giá tốt", gắn `data-price-tier="peak"\|"value"`, **không** còn `data-season-part="noel"`; giữ `data-season-slot="price-table"`, `data-reveal` (sửa có chủ đích TC-532, xem mục 7) | `price-table.test.tsx` | Pass |
| TC-1296 | U | [TC] AC-01.2 (AA) | Cặp token `--tier-peak` / `--tier-peak-fg` và `--tier-value` / `--tier-value-fg` Sáng và Tối đọc từ `globals.css`, tính bằng `lib/contrast.ts` | Mọi cặp ≥ 4,5:1 | `web/src/app/globals.season.test.ts` | Pass |
| TC-1297 | U | [TC] AC-01.3 (bộ chọn) | `CourtPicker` tổng quát (`items`, `size="lg"`): phím ← → Home End; Tab | Hành vi như trước (chỉ nút đang chọn nhận Tab, `role=radiogroup`); `size="lg"` có `h-11`; lưới giờ (`availability-body`) vẫn dùng đúng | `web/src/features/browse/components/court-grid.test.tsx` | Pass |
| TC-1298 | U | [B] AC-01.5 (TQ-5) | `PriceColumn` với `ResizeObserver` giả: nội dung tràn rồi không tràn | Tràn: có `tabIndex=0` + `aria-labelledby="price-title"`; không tràn: gỡ cả hai (không thừa điểm dừng Tab) | `web/src/features/browse/components/price-column.test.tsx` | Pass |
| TC-1299 | U | [TC] AC-03.1 | Render `VenueInfo` | Có `a[href="#bang-gia"]` chữ "Xem bảng giá", `min-h-11`, class `lg:hidden`, ngay sau dòng "Giá từ …"; là thẻ `a` thường | `web/src/features/browse/components/venue-info.test.tsx` | Pass |

### 2. Bảng giá và bố cục `/venues/[slug]`: E2E 6 tổ hợp + TOGGLE

| Mã | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-1300 | E | [TC] AC-01.1 | 8 lần mở `/venues/nha-thi-dau-binh-minh`: đo thẻ nhóm, hàng, giá bằng `getComputedStyle` | Mỗi nhóm một thẻ có tiêu đề; hàng cao ≥ 44px; giá ≥ 18px, đậm, `tabular-nums`; giờ ≥ 14px; "/giờ" nhỏ hơn giá | `PG` | E2E – chạy trên CI |
| TC-1301 | E | [TC] AC-01.2, Q6 | 8 lần mở: đọc nhãn trong nhóm có ≥ 2 mức giá và nhóm 1 mức | "Cao điểm" và "Giá tốt" hiện ở **cả 8** (kể cả OFF, TOGGLE); nhóm 1 mức không nhãn; nhãn là chữ thật trong cây truy cập | `PG` | E2E – chạy trên CI |
| TC-1302 | E | [TC] AC-01.7, BR-01 | 8 lần mở: `pseudo(price-table, "::before", "content")` và `clip-path` của `[data-price-tier=peak]` | Viền kẹo gậy và ruy băng **chỉ** ở `SITE` / `SITE_FX`; OFF và TOGGLE không có | `PG` | E2E – chạy trên CI |
| TC-1303 | E | [B] AC-01.7 | `SITE` và `SITE_FX` Sáng / Tối: `pseudoBox` của viền kẹo gậy và ruy băng so với giờ, giá, nhãn "Giá tốt" (hàm `overlaps`) | Không chồng lên chữ giờ / giá / nhãn nào; viền `pointer-events:none` | `PG` | E2E – chạy trên CI |
| TC-1304 | E | [TC] AC-01.3, BR-04 | 375px và 1280px: bấm sân 2 ở bộ chọn bảng giá; sau đó bấm sân 3 ở lưới giờ; quan sát lại bảng giá | Lưới giờ đổi theo bộ chọn và ngược lại; `h2` đổi tên sân + môn; vị trí cuộn trang và `y` của đầu khối không đổi (không cuộn lệch) | `PG` | E2E – chạy trên CI |
| TC-1305 | E | [TC] AC-01.3 | Đổi sân, đọc `animation-duration` / `animation-name` của khối mới | `page-in` ≤ 0,2 s, chỉ `opacity` (không `transform`) | `PG` | E2E – chạy trên CI |
| TC-1306 | E | [TC] AC-01.5, BR-10 | Viewport 375px | Thẻ nhóm xếp dọc, rộng 100%, `expectNoHorizontalScroll`; không thẻ nào vượt khung | `PG` | E2E – chạy trên CI |
| TC-1307 | E | [TC] AC-01.5 | Viewport 640px, 768px, 1023px (bảng giá nằm dưới lưới giờ) | Thẻ nhóm 2–3 cột, các thẻ cao bằng nhau; không cuộn ngang | `PG` | E2E – chạy trên CI |
| TC-1308 | E | [TC] AC-01.5, AC-03.1 | Viewport 1024px, 1280px, 1440px, cuộn trang | Bố cục 2 cột; bảng giá `position: sticky` ở cột phải rộng 340px (1024) / 380px (≥ 1280); thẻ nhóm xếp dọc; giá vẫn ≥ 18px; không cuộn ngang; link "Xem bảng giá" ẩn | `PG` | E2E – chạy trên CI |
| TC-1309 | E | [B] AC-01.5 (TQ-5) | 1024×600: sân có nhiều khung giờ (dữ liệu test) làm bảng giá cao hơn màn hình | Cột cao ≤ `100dvh − 48px`, cuộn **bên trong cột**, trang không bị đẩy; vùng cuộn có `tabindex=0` và nhận focus bằng Tab; khi không tràn (1280×900, ít khung) thì không có `tabindex` | `PG` | E2E – chạy trên CI |
| TC-1310 | E | [TC] AC-03.1 | 375px: thứ tự DOM; bấm "Xem bảng giá" | Thứ tự thông tin cụm → lưới giờ → bảng giá; `#bang-gia` vào khung nhìn (có `scroll-mt-4`); không smooth scroll; thứ tự Tab trùng thứ tự DOM | `PG` | E2E – chạy trên CI |
| TC-1311 | E | [TC] AC-01.6, BR-02, AC-03.4 | `request.get` HTML `/venues/[slug]` (không chạy JS) | HTML có bảng giá của **mọi** sân (sân không chọn `hidden`); đúng 1 `h1`; JSON-LD (tên, địa chỉ), `title`, Open Graph không đổi so với chuỗi gốc; `/sitemap.xml` giữ nguyên | `PG` | E2E – chạy trên CI |
| TC-1312 | E | [BM] BR-09, BR-02 | `axeSerious` tại `/venues/[slug]` ở 8 lần mở (kể cả 375px) | Không lỗi nghiêm trọng (`color-contrast` nhãn, `scrollable-region-focusable`, `heading-order` h1 → h2 → h3) | `PG` | E2E – chạy trên CI |
| TC-1313 | E | [TC] BR-03 | `measureCls` khi tải `/venues/[slug]` + đổi sân ở bảng giá, OFF và `SITE_FX` | CLS = 0 | `PG` | E2E – chạy trên CI |
| TC-1314 | E | [B] AC-01.3 | Bàn phím: Tab tới bộ chọn sân, ← → đổi sân | Focus **không mất** (bộ chọn nằm ngoài khối `hidden`); `aria-checked` đổi theo; bảng đổi | `PG` | E2E – chạy trên CI |

### 3. Thẻ cụm sân `/` và `/venues` (US-02)

| Mã | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-1315 | U | [TC] AC-02.1, AC-02.2 | Render `VenueCard` đủ dữ liệu | Thứ tự nội dung: ảnh (+ `TonightPill`) → tên → địa chỉ → giờ mở cửa → chip môn → hàng giá ("Từ" + `120.000 ₫` + "/giờ") → "Xem sân"; **đúng 1** link, tên đọc = tên cụm sân; "Xem sân" `aria-hidden`; địa chỉ có `title` | `web/src/features/browse/components/venue-card.test.tsx` | Pass |
| TC-1316 | U | [TC] AC-02.1 | `TonightPill`: còn 3 sân; hết sân; không có dữ liệu | "Còn 3 sân trống tối nay" kèm chấm `aria-hidden`; "Tối nay đã kín sân"; `null` → không render | `venue-card.test.tsx` | Pass |
| TC-1317 | U | [B] AC-02.1 | Cụm chưa có giá (`fromPrice` null); giá không phải số hợp lệ | "Chưa có giá"; không hiện "NaN" / "0 ₫" | `venue-card.test.tsx` | **Fail (B-1)** – `null` Pass; giá sai dạng hiện "Từ — /giờ" |
| TC-1318 | U | [B] AC-02.3 | Ba nguồn ảnh: ảnh thư viện, ảnh tải lên (`resolveVenueImage`), không ảnh (minh hoạ SVG theo môn); thẻ `priority` và thẻ thường | Đều render đúng; `next/image` giữ `sizes` = `VENUE_CARD_SIZES`; khung `aspect-[16/10]`; `priority` chỉ ở thẻ đầu LCP và thẻ đó không có `data-reveal` | `venue-card.test.tsx` | Pass |
| TC-1319 | U | [TC] AC-02.4 | Render `VenueCardSkeleton` | Cùng khung: ảnh 16:10 → các khối h-7 / h-5 / h-5 / h-5 (chip khớp `Badge` h-5) → hàng cuối `border-t` có h-8; không có chữ thật | `venue-card.test.tsx` | Pass (đã sửa cột mong đợi: chip h-5, trước ghi nhầm h-6) |
| TC-1320 | U | [B] AC-02.5 | Tên rất dài; 6 chip môn; địa chỉ dài | Tên `line-clamp-2` (cắt "…"); chip `flex-wrap`; địa chỉ `truncate` | `venue-card.test.tsx` | Pass |
| TC-1321 | E | [TC] AC-02.2, AC-03.2 | 8 lần mở `/venues`: rê chuột lên thẻ, chờ `transitionend`, đọc `translate`, `scale` ảnh, `transition-duration` | Nhấc ≤ 4px, ảnh phóng ≤ 1,05, thời gian ≤ 0,3 s; bóng đổi; chỉ dùng `translate`/`scale`, không đè `transform` của mũ | `PG` | E2E – chạy trên CI |
| TC-1322 | E | [TC] AC-02.2, AC-02.6 | 8 lần mở: Tab tới thẻ đầu | Một điểm dừng Tab mỗi thẻ; vòng focus nhìn thấy đủ, bo theo `rounded-2xl`; thẻ nhấc khi `focus-within` | `PG` | E2E – chạy trên CI |
| TC-1323 | E | [TC] AC-02.6, BR-01 | `SITE` và `SITE_FX` Sáng / Tối: `pseudoBox` mũ Santa so với tên, giá, chip, `TonightPill` | Mũ tràn góc trên trái, z-index trên thẻ; không chồng tên / giá / chip / pill (pill ở góc dưới trái); vòng focus vẽ **đè** lên mũ; rê chuột / `focus-within` thì mũ đi cùng thẻ lên 4px | `PG`, `NN` (TC-mũ hiện có) | E2E – chạy trên CI |
| TC-1324 | E | [B] AC-02.6 | OFF và TOGGLE Sáng / Tối; rồi Noel Sáng so với Tối | OFF / TOGGLE: không mũ, `venue-grid` không `padding-top` thêm; tuyết đọng góc ảnh chỉ ở Noel **và** Tối | `PG` | E2E – chạy trên CI (đã thêm 8 test tuyết Noel Tối trong `PG`) |
| TC-1325 | E | [TC] AC-02.4, BR-03 | Throttle API làm chậm danh sách: `boxOf` skeleton và thẻ thật ở 375px và 1280px | Chênh chiều cao ≤ 4px (thẻ tên 1 dòng); không nhảy bố cục | `PG` | Pass (proxy Unit: lớp chiều cao khớp thẻ thật) · E2E đo px: để sau (trang lấy dữ liệu phía server, không làm chậm được bằng `page.route`) |
| TC-1326 | E | [TC] BR-03, AC-02.3 | `measureCls` `/` và `/venues` ở OFF và `SITE_FX`: tải trang, cuộn qua hiện dần, rê chuột | CLS = 0 (kể cả lưới chừa chỗ cho mũ trước lần vẽ đầu) | `PG` | E2E – chạy trên CI |
| TC-1327 | E | [TC] AC-02.5, BR-10 | 375px `/` và `/venues` | Thẻ rộng 100% (lề 16px), `expectNoHorizontalScroll`; giá và "tối nay" nằm trong khung nhìn đầu của thẻ (≤ ~380px từ đầu thẻ) | `PG` | E2E – chạy trên CI |
| TC-1328 | E | [B] AC-03.2 | `/venues` có 12 thẻ: đọc `transition-delay` / `animation-delay` của thẻ 1..12 | Cách nhau ≤ 60 ms; thẻ 1 trễ 0, thẻ 1..6 tăng dần; thẻ 7..12 trễ **bằng đúng** thẻ 6 (bậc tối đa `REVEAL_MAX_STEPS = 5`, không lớn hơn, không về 0); thẻ `priority`, `h1`, ô tìm kiếm không có hiệu ứng | `PG` | E2E – chạy trên CI |
| TC-1329 | E | [BM] BR-09 | `axeSerious` `/` và `/venues` ở 8 lần mở | Không lỗi nghiêm trọng (đặc biệt `color-contrast` của `TonightPill` trên ảnh sáng / tối và `link-name`) | `PG` | E2E – chạy trên CI |
| TC-1330 | E | [TC] AC-03.4 | `/` và `/venues`: một `h1`, metadata, Open Graph, sitemap, robots | Không đổi so với trước; 4 trạng thái (tải, lỗi, rỗng, có dữ liệu) giữ như cũ | `PG` | E2E – chạy trên CI |

### 4. Chuyển động và giảm chuyển động (AC-03.2, AC-03.3, BR-06)

| Mã | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-1331 | E | [TC] AC-03.3, BR-06 | `reducedMotion: true`, 8 lần mở 3 trang công khai: đọc `animation-name`, `transition-duration`, vị trí / opacity sau khi tải; rê chuột thẻ | Không phần tử mới nào có animation / transition > 0; nội dung hiện ngay ở trạng thái cuối (opacity 1, không dịch); rê chuột không nhấc / phóng | `PG` | E2E – chạy trên CI |
| TC-1332 | E | [B] AC-03.2 | Quét toàn bộ animation của 3 trang (`document.getAnimations()`) | Mỗi hiệu ứng ≤ 0,4 s, không lặp vô hạn, không đè `transform`; không hiệu ứng ở `h1`, ô tìm kiếm, ảnh LCP | `PG` | E2E – chạy trên CI |
| TC-1333 | T | [TC] AC-03.2, BR-06 | Xem bằng mắt `/venues`, `/venues/[slug]` ở điện thoại thật và máy tính, Sáng / Tối, Mặc định và Noel | Chuyển động mượt, không giật, không nhấp nháy, hiện dần lần lượt tự nhiên | Thủ công | Thủ công – chờ nghiệm thu |

### 5. `/staff/scan`: phân loại kết quả (US-05)

| Mã | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-1334 | U | [L] AC-05.2 | `scanOutcomeOfError` lần lượt với `INVALID_CHECK_IN_CODE`, `BAD_REQUEST` | `kind="invalid"`, tiêu đề "Mã không hợp lệ", tông `danger` (đỏ), biểu tượng `CircleX`, phản hồi lỗi | `web/src/features/check-in/scan-outcome.test.ts` | Pass |
| TC-1335 | U | [L] AC-05.2 | `scanOutcomeOfError`: `CHECK_IN_CODE_UNAVAILABLE`; `NOT_FOUND` | Unavailable: `used`, "Mã đã dùng hoặc đơn đã huỷ", xám, `Info`. NOT_FOUND: `wrong-venue`, "Đơn không thuộc cụm sân của bạn", cam, `TriangleAlert`, câu chi tiết giữ nguyên ("Đơn này không thuộc cụm sân bạn được phân công.") | `scan-outcome.test.ts` | Pass |
| TC-1336 | U | [L] AC-05.2 | `scanOutcomeOfError`: `CHECK_IN_CODE_NOT_TODAY`; `CHECK_IN_CODE_EXPIRED` | `not-today` "Không đúng ngày chơi" (cam, `CalendarX2`); `expired` "Mã đã hết hạn" (cam, `Clock`) | `scan-outcome.test.ts` | Pass |
| TC-1337 | U | [L] AC-05.2, BM | `scanOutcomeOfError`: `FORBIDDEN`; `UNAUTHORIZED` / 401 | `forbidden` "Không có quyền quét mã", xám, **không** "Thử lại", **không** rung / tiếng; 401 → không hiện thẻ (chuyển `/login`) | `scan-outcome.test.ts` | Pass |
| TC-1338 | U | [L] AC-05.2 | `scanOutcomeOfError`: lỗi mạng, 500, 503, 429, mã lỗi lạ, `undefined`, `null` | `temporary` "Chưa kiểm tra được mã", xám viền đứt, `WifiOff`, **có** "Thử lại"; không ném lỗi với đầu vào lạ | `scan-outcome.test.ts` | Pass |
| TC-1339 | U | [TC] AC-05.1 | `scanOutcomeOfBooking` với `status = CONFIRMED` (kể cả chưa tới giờ, đã kết thúc) | `valid` "Mã hợp lệ", tông `info` (xanh dương), `ScanCheck`, phản hồi rung 50 ms **không tiếng** | `scan-outcome.test.ts` | Pass |
| TC-1340 | U | [L] AC-05.2, AC-05.3 | `scanOutcomeOfBooking` với `CHECKED_IN`; `CANCELLED`; `PENDING` | `used` "Mã đã dùng" + `checkedInLine`; `cancelled` "Đơn đã huỷ"; `pending` "Đơn chưa xác nhận" (cam, `Clock`); cả ba phản hồi lỗi (rung lỗi + tiếng lỗi), không phải thành công | `scan-outcome.test.ts` | Pass |
| TC-1341 | U | [B] AC-05.2 | Mọi `kind` trong `SCAN_OUTCOME_VIEW` | Mỗi nhóm có đủ tiêu đề, biểu tượng, tông; **chỉ** `invalid` dùng tông `danger` (Q10); mọi nhóm có chữ (không chỉ màu); `retry` chỉ ở `temporary` | `scan-outcome.test.ts` | Pass |
| TC-1342 | U | [BM] AC-04.8, BR-09 | Bảng `SCAN_TONE_CLASS` hex cố định (Tailwind) Sáng / Tối cho `info`, `neutral`, `warning`, `danger`, `success` | Chữ / nền ≥ 4,5:1, biểu tượng / nền và viền ≥ 3:1; không dùng biến mùa (giống nhau ở 6 tổ hợp) | `web/src/features/check-in/scan-tones.contrast.test.ts` | Pass |
| TC-1343 | U | [TC] AC-05.1, AC-05.4 | Render `ScanResultCard` ở `valid` (trong giờ; chưa tới giờ "Mở check-in lúc 17:45"; "Đơn đã kết thúc") | Dải đầu "Mã hợp lệ" xanh dương; chưa tới giờ / kết thúc: nút "Check-in" khoá + `Clock` `aria-hidden`; **không** rung lỗi | `web/src/features/check-in/components/scan-result-card.test.tsx` | Pass |
| TC-1344 | U | [L] AC-05.2 | Render `ScanErrorState` cho từng `kind` | `role="alert"`; dải theo tông + tiêu đề + câu `VERIFY_ERROR_MESSAGES` (chữ không đổi); "Quét mã khác" luôn có; "Thử lại" **chỉ** ở `temporary` | `web/src/features/check-in/components/scan-error-state.test.tsx` | Pass |
| TC-1345 | E | [L] AC-05.2 | `SC`: `page.route` verify trả từng `error.code` (INVALID, BAD_REQUEST, NOT_FOUND, NOT_TODAY, EXPIRED, UNAVAILABLE, FORBIDDEN, 500, 429); nhập mã tay + Enter; Sáng / Tối × Mặc định / `SITE_FX` | Mỗi mã cho đúng tiêu đề + màu + biểu tượng riêng; câu chi tiết đúng; chỉ INVALID / BAD_REQUEST đỏ; FORBIDDEN gọi `router.refresh()`; tạm thời có "Thử lại" bấm lại gọi verify lần hai | `SC` | E2E – chạy trên CI |
| TC-1346 | E | [L] AC-05.2, AC-05.3 | `SC`: verify trả 200 với `status` = CONFIRMED, CHECKED_IN (có `checkedInAt`), CANCELLED, PENDING | CONFIRMED: "Mã hợp lệ", nút Check-in bấm được; CHECKED_IN: "Mã đã dùng" + "Đơn này đã check-in lúc HH:mm" (giờ VN), **không** hiệu ứng thành công; CANCELLED: "Đơn đã huỷ"; PENDING: "Đơn chưa xác nhận", nút khoá | `SC` | E2E – chạy trên CI |
| TC-1347 | E | [B] AC-05.7 | `SC`: nhập mã tay + Enter so với (giả lập) kết quả camera; 375px; Tab / Enter / Space | Cùng kết quả; kết quả và "Quét tiếp" / "Quét mã khác" / "Thử lại" nằm trong màn hình 375px, không cuộn ngang, vùng bấm ≥ 44px, dùng được bằng bàn phím | `SC` | E2E – chạy trên CI |
| TC-1348 | E | [BM] AC-05.6 | Đăng nhập Khách hàng mở `/staff/scan`; phiên hết hạn rồi mở | Khách bị chặn như hiện tại (không thấy trang quét, không gọi được verify); hết phiên → chuyển `/login` | `SC` (hoặc `web/e2e/staff-checkin.spec.ts`) | E2E – chạy trên CI |
| TC-1349 | E | [BM] ADR-0015, BR-08 | Quét mã đơn hợp lệ (CONFIRMED), không bấm Check-in; kiểm tra trạng thái đơn qua API | Đơn **vẫn** `CONFIRMED` (quét không tự check-in); không hiện "Đã check-in"; không rung / tiếng thành công | `SC` | E2E – chạy trên CI |
| TC-1350 | E | [BM] AC-05.2 (nhân viên cụm khác) | Nhân viên thật không được gán cụm của đơn quét mã thật hợp lệ (dữ liệu seed) | API trả 404 `NOT_FOUND` → web hiện "Đơn không thuộc cụm sân của bạn", không lộ tên khách / SĐT / sân | `SC` | E2E – chạy trên CI |

### 6. `/staff/scan`: check-in thành công, rung, tiếng, đọc màn hình (US-04)

| Mã | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-1351 | U | [TC] AC-04.1 | Render `CheckInSuccess` với đơn #000123, Nguyễn Văn An, Sân 1, 18:00 – 19:00 | Chữ "Đã check-in" (tiêu đề) + "Nguyễn Văn An · Sân 1 · 18:00 – 19:00"; vòng, đĩa, dấu tích `aria-hidden`; `pointer-events:none` ở lớp trang trí; đổi `key={celebration}` thì mount lại | `web/src/features/check-in/components/check-in-success.test.tsx` | Pass |
| TC-1352 | U | [TC] AC-04.1, AC-04.7, BR-06 | Đọc `check-in-success.css` (đọc file, kiểm chuỗi) | `@keyframes` chỉ nằm trong `@media (prefers-reduced-motion: no-preference)`; tổng thời gian ≤ 850 ms; không `infinite`; ngoài media: dấu tích `stroke-dashoffset: 0`, không vòng lan; chỉ `opacity` / `scale` / `stroke-dashoffset` | `check-in-success.test.tsx` | Pass |
| TC-1353 | U | [TC] AC-04.3, BR-07 | `settings.ts`: `parseFeedback` với chuỗi null, JSON hỏng, thiếu trường, kiểu sai, `{sound:true}` một phần | Hỏng / lạ → mặc định `{ sound: false, vibrate: true }`; hợp lệ thì giữ; không ném lỗi | `web/src/features/check-in/feedback/settings.test.ts` | Pass |
| TC-1354 | U | [TC] AC-04.4 | `use-feedback-settings`: đọc server snapshot; ghi; sự kiện `storage` từ tab khác; `localStorage.setItem` ném lỗi (chế độ riêng tư, đầy) | Snapshot server = mặc định (không lệch hydrate); ghi lưu `sfc-scan-feedback`; tab khác đồng bộ; ghi lỗi → nuốt, không crash | `web/src/features/check-in/feedback/use-feedback-settings.test.ts` | Pass |
| TC-1355 | U | [TC] AC-04.3, AC-05.1, AC-05.2 | `haptics.vibrate("valid" \| "success" \| "error")` với `navigator.vibrate` giả | Gọi với `50`, `200`, `[100, 80, 100]` | `web/src/features/check-in/feedback/haptics.test.ts` | Pass |
| TC-1356 | U | [B] AC-04.3, BR-07 | `vibrate` khi không có `navigator.vibrate` (iOS Safari); khi `document.hidden`; khi `vibrate` ném lỗi | `canVibrate()` sai; bỏ qua im lặng, không ném lỗi, không `console.error`; tab ẩn không rung | `haptics.test.ts` | Pass |
| TC-1357 | U | [TC] AC-04.3 | `createTonePlayer` với `AudioContext` giả: `play("success")`, `play("error")` | Success: 2 nốt sine 880 → 1320 Hz, tổng ≤ 0,26 s; error: 2 nốt triangle 220 Hz, tổng ≤ 0,3 s; hai tiếng khác nhau; mỗi lần phát ≤ 1 lần `start()` mỗi nốt theo thiết kế | `web/src/features/check-in/feedback/tones.test.ts` | Pass |
| TC-1358 | U | [B] AC-04.3, BR-07 | `tones`: Âm thanh tắt; `AudioContext` không tồn tại; `resume()` reject; context `suspended`; `document.hidden`; constructor ném lỗi | **Không tạo** `AudioContext` khi tắt (lười); mọi trường hợp lỗi bỏ qua im lặng, không toast, không `console.error`; `unlock()` gọi được nhiều lần | `tones.test.ts` | Pass |
| TC-1359 | U | [TC] AC-04.3, AC-05.1, TQ-7 | `use-scan-feedback.signal`: ma trận cài đặt (rung bật / tắt × âm bật / tắt) × `valid` / `success` / `error` | `valid`: rung 50 nếu rung bật, **không bao giờ** tiếng; `success`: rung 200 nếu bật, "ting" nếu âm bật; `error`: rung lỗi nếu bật, tiếng lỗi nếu bật; cả hai tắt → không gì | `web/src/features/check-in/feedback/use-scan-feedback.test.ts` | Pass |
| TC-1360 | U | [TC] AC-04.4 | Render `FeedbackSwitches` | Hai `role="switch"` có nhãn chữ "Âm thanh", "Rung"; `min-h-11`; mặc định Rung bật, Âm tắt; bấm đổi và ghi localStorage; bật Âm thanh gọi `unlock()` | `web/src/features/check-in/components/feedback-switches.test.tsx` | Pass |
| TC-1361 | U | [B] AC-04.4 | `FeedbackSwitches` khi `canVibrate()` sai | Công tắc Rung **vẫn hiện**, bị khoá (`aria-disabled` / `disabled`, bấm không đổi trạng thái) kèm chữ "Thiết bị không hỗ trợ"; **không** bị ẩn; công tắc Âm thanh vẫn dùng được | `feedback-switches.test.tsx` | Pass |
| TC-1362 | U | [TC] AC-04.2, AC-04.5, AC-04.6, BR-08 | `scan-page`: giả verify + check-in thành công | `celebration` tăng đúng 1 ở `onSuccess`; hiệu ứng **không** chạy ở lớp phủ lạc quan (`CHECKED_IN` tạm thời trong lúc chờ API); `signal("success")` đúng 1 lần; focus chuyển tới nút "Quét tiếp" | `web/src/features/check-in/components/scan-page.test.tsx` | Pass |
| TC-1363 | U | [L] AC-05.5, BR-08 | `scan-page`: check-in trả lỗi (409 `BOOKING_ALREADY_CHECKED_IN`, đơn vừa huỷ, tài khoản demo, mạng) | Giữ thẻ, hiện câu lỗi trong thẻ như cũ, `signal("error")` 1 lần, **không** `celebration`, không hiệu ứng thành công; lỗi `login` / `forbidden` không phản hồi | `scan-page.test.tsx` | Pass |
| TC-1364 | U | [TC] AC-04.5 | `scan-undo`: check-in → Hoàn tác thành công → check-in lại | Hoàn tác: thẻ về "Đã xác nhận", `celebration = null`, **không** gọi `signal` (không rung / tiếng / hiệu ứng); check-in lại: hiệu ứng và phản hồi chạy lại như lần mới | `web/src/features/check-in/components/scan-undo.test.tsx` | Pass |
| TC-1365 | U | [TC] AC-04.2 | `scan-page` / `ScanAnnouncer`: bỏ `aria-live` bọc kết quả; `valid`, `used`, check-in thành công | Không còn `aria-live` bọc cả vùng kết quả; announcer `role="status"` `sr-only` nhận 1 câu mỗi lần chuyển (valid: "Mã hợp lệ. Đơn #000123, …"; used / cancelled / pending: tiêu đề + chi tiết); thành công: announcer **im lặng**; lỗi xác minh chỉ qua `role="alert"` | `scan-page.test.tsx`, `web/src/features/check-in/components/scan-announcer.test.tsx` | Pass |
| TC-1366 | U | [B] AC-04.2 | `ScanAnnouncer` quét lại **cùng** mã hai lần liên tiếp | Câu được đọc lại lần hai (đặt rỗng rồi gán ở frame sau) | `scan-announcer.test.tsx` | Pass |
| TC-1367 | E | [TC] AC-04.1, AC-04.2, AC-04.6 | `SC` luồng thật: khách có đơn hôm nay trong khung check-in, lấy mã `GET /api/me/bookings/:id/check-in-code`; nhân viên nhập tay, bấm "Check-in" | Trong ≤ 0,3 s sau response thẻ đổi sang "Đã check-in" + "tên · Sân · giờ", dấu tích xanh lá; hiệu ứng ≤ 1,0 s rồi đứng yên; đơn thật chuyển `CHECKED_IN`; "Quét tiếp" bấm được ngay từ khung hình đầu | `SC` | E2E – chạy trên CI |
| TC-1368 | E | [TC] AC-04.2 | `SC` sau check-in thành công: đếm văn bản "Đã check-in đơn #… – tên" trong mọi `[aria-live], [role=status], [role=alert]`; kiểm `document.activeElement` | Câu xuất hiện **đúng 1 lần** (qua toast); focus ở nút "Quét tiếp"; Tab tới được "Hoàn tác" | `SC` | E2E – chạy trên CI |
| TC-1369 | E | [TC] AC-04.3, BR-07 | `SC`: `addInitScript` thay `navigator.vibrate` và `AudioContext` bằng bản ghi; cài đặt mặc định; quét đơn hợp lệ rồi check-in thành công | Rung gọi `50` (mã hợp lệ) rồi `200` (thành công); **không** có `start()` của AudioContext (âm tắt mặc định, `AudioContext` chưa được tạo) | `SC` | E2E – chạy trên CI |
| TC-1370 | E | [TC] AC-04.3, AC-04.4 | `SC`: bật công tắc Âm thanh; quét hợp lệ → check-in thành công; rồi quét mã sai | Hợp lệ: không tiếng; thành công: đúng 1 chuỗi "ting" (success), tổng ≤ 0,3 s; mã sai: rung `[100,80,100]` + tiếng lỗi **khác** tiếng thành công | `SC` | E2E – chạy trên CI |
| TC-1371 | E | [TC] AC-04.4 | `SC`: tắt Rung, bật Âm thanh, `page.reload()`; kiểm `localStorage["sfc-scan-feedback"]`; quét lại | Lựa chọn giữ sau tải lại; tắt Rung → không gọi `vibrate`; công tắc `role=switch`, vùng bấm ≥ 44px ở 375px, hai công tắc cùng hàng | `SC` | E2E – chạy trên CI |
| TC-1372 | E | [TC] AC-04.5 | `SC`: sau thành công bấm "Hoàn tác" trong toast; sau đó check-in lại | Hoàn tác: thẻ về "Đã xác nhận", không rung / tiếng / hiệu ứng (bản ghi `vibrate` / `AudioContext` không tăng); toast không bị hiệu ứng che; check-in lại: hiệu ứng, rung 200 và tiếng (nếu bật) chạy lại | `SC` | E2E – chạy trên CI |
| TC-1373 | E | [B] AC-04.6 | `SC`: quét lại mã đơn **đã** check-in | Thẻ "Mã đã dùng" + "đã check-in lúc HH:mm"; **không** dấu tích / hiệu ứng thành công; rung / tiếng lỗi (không phải 200 ms / "ting") | `SC` | E2E – chạy trên CI |
| TC-1374 | E | [B] AC-04.3, BR-07 | `SC`: chặn `AudioContext` (constructor ném lỗi / `resume` reject), xoá `navigator.vibrate`, bật cả hai công tắc; check-in thành công | Check-in vẫn thành công, không toast lỗi, không lỗi console; công tắc Rung vẫn hiện, bị khoá, ghi "Thiết bị không hỗ trợ" | `SC` | E2E – chạy trên CI |
| TC-1375 | E | [B] AC-04.7, BR-06 | `SC` với `reducedMotion: true`: check-in thành công | Dấu tích tĩnh + chữ "Đã check-in" hiện ngay; `getAnimations()` rỗng, không vòng lan; rung và tiếng vẫn phát theo công tắc | `SC` | E2E – chạy trên CI |
| TC-1376 | E | [TC] AC-04.1, BR-06 | `SC` không giảm chuyển động: `document.getAnimations()` quanh check-in | Tổng thời gian hiệu ứng ≤ 1,0 s, chạy một lần (không lặp), không nhấp nháy > 3 lần / giây; lớp hiệu ứng `pointer-events:none` + `aria-hidden` | `SC` | E2E – chạy trên CI |
| TC-1377 | E | [TC] AC-04.8, BR-09 | `SC` Sáng / Tối × Mặc định / Noel `SITE_FX`: so màu thẻ thành công, valid, từng tông lỗi (`getComputedStyle`) | Màu và biểu tượng **giống nhau** giữa 2 giao diện (không đổi theo mùa); không trang trí Noel trong khung camera hay thẻ kết quả | `SC` | E2E – chạy trên CI |
| TC-1378 | E | [BM] BR-09 | `axeSerious` ở `/staff/scan` trong các trạng thái: ban đầu, valid, từng tông lỗi, thành công; 375px; 4 tổ hợp | 0 lỗi nghiêm trọng (`color-contrast`, `aria-allowed-attr`, `role=switch` có nhãn) | `SC` | E2E – chạy trên CI |
| TC-1379 | E | [B] AC-05.7, BR-10 | `SC` 375px: mọi trạng thái | Không cuộn ngang; mọi nút ≥ 44px; khung camera và công tắc không đè nhau | `SC` | E2E – chạy trên CI |
| TC-1380 | E | [B] BR-08 | `SC`: bấm "Check-in" hai lần nhanh liên tiếp; hoặc hai nhân viên cùng check-in một đơn (ngữ cảnh thứ hai nhận 409) | Chỉ một hiệu ứng thành công; ngữ cảnh thứ hai xử lý 409 `BOOKING_ALREADY_CHECKED_IN` như lỗi (câu lỗi trong thẻ, rung lỗi), không hiệu ứng thành công | `SC` | E2E – chạy trên CI |

### 7. Ngân sách, SEO, không đổi ngoài phạm vi, test Noel cũ (BR-01, BR-02, BR-03)

| Mã | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-1381 | T | [TC] BR-03 (JS) | `cd web && npm run build && npm run start -- -p 5602`, rồi `npm run size` trên `main` (mốc) và trên branch; ghi vào `docs/lighthouse.md` mục `ui-polish-2` | `/` và `/venues`: tăng **0 KB** gzip; `/venues/[slug]`: ≤ **5 KB**; `/staff/scan`: ≤ **10 KB** (marker "Phản hồi quét check-in" và "Quét mã QR trên điện thoại của khách" tìm được trong `scripts/chunk-sizes.mjs`) | Thủ công (`npm run size`) | Thủ công – chờ nghiệm thu |
| TC-1382 | U | [BM] BR-03 | `git diff main -- web/package.json`; tìm import `framer-motion`, `lottie`, `howler`, `canvas-confetti`; tìm file âm thanh mới trong `web/public` | Không `dependencies` mới; không thư viện hoạt ảnh / âm thanh; không file âm thanh (Web Audio tổng hợp, 0 byte) | `web/src/features/check-in/no-new-deps.test.ts` (QA thêm khi có code) hoặc review | Pass |
| TC-1383 | U | [BM] BR-02 | Đọc mã nguồn `app/page.tsx`, `app/venues/page.tsx`, `app/venues/[slug]/page.tsx`, `venue-card.tsx` | Không `headers()` / `cookies()` / `searchParams` trong `/venues/[slug]`; `revalidate = 300` giữ nguyên; `venue-card.tsx` không có `"use client"` (Server Component); `page.tsx` không chuyển thành Client | `web/src/app/venues/[slug]/isr-static.test.ts` (QA thêm khi có code) | Pass |
| TC-1384 | E | [B] BR-01 (móc) | Mọi tổ hợp: truy vấn các móc `data-season-slot` = `price-table`, `venue-card`, `venue-cover`, `venue-grid`, `venues-empty`, `page-head`; `data-tour` = `venue-card`, `venue-price-table`, `scan-camera-start`, `scan-manual-code` | Tất cả còn đúng tên, `venue-price-table` chỉ còn **1** phần tử; `guided-tours.spec.ts` bước `price-table` và `scan-*` vẫn pass | `PG`, `web/e2e/guided-tours.spec.ts` | E2E – chạy trên CI |
| TC-1385 | E | [B] BR-01 (hồi quy Noel) | Chạy toàn bộ `noel-nang-cao.spec.ts`, `noel-nang-cao-dot2.spec.ts`, `seasonal-themes.spec.ts`, `staff-checkin.spec.ts`, `ux-undo.spec.ts` trên CI | Pass hết (trừ TC-532/533/534 đã sửa có chủ đích bên dưới); không trang trí Noel nào bị hỏng | `NN`, `noel-nang-cao-dot2.spec.ts`, `seasonal-themes.spec.ts`, `staff-checkin.spec.ts`, `ux-undo.spec.ts` | E2E – chạy trên CI |
| TC-1386 | U | [TC] BR-01, TQ-8 (sửa TC-532) | TC-532 cũ (`price-table.test.tsx`): nhãn "Cao điểm" nằm đúng hàng, chữ thật; khung có `data-season-slot="price-table"` + `relative`; giá, thứ tự, `tabular-nums` | Sửa **có chủ đích**: `data-season-part="noel"` → `data-price-tier="peak"`; các ý còn lại giữ. Lý do: nhãn hiện quanh năm (Q6). Ghi lý do trong commit | `price-table.test.tsx` | Pass |
| TC-1387 | E | [TC] BR-01, TQ-8 (sửa TC-533) | TC-533 cũ: `SITE` Sáng / Tối đọc bảng giá, rồi ngoài mùa | Sửa **có chủ đích**: `SITE`: viền kẹo gậy không che chữ, nhãn đạt AA (axe); **ngoài mùa nhãn "Cao điểm" vẫn hiện** (đổi từ "`display:none`, không có trong cây truy cập") nhưng **không** có ruy băng (`clip-path`) | `NN` (TC-533 sửa) | E2E – chạy trên CI |
| TC-1388 | E | [TC] BR-01, TQ-8 (sửa TC-534) | TC-534 cũ: 375px, hàng khung giờ dài nhất + "Cao điểm" + giá | Sửa **có chủ đích**: locator `li` đổi sang hàng mới; tiêu chí "1 dòng" đổi thành "giá không xuống dòng, hàng ≥ 44px, không cuộn ngang"; nhãn nằm dòng dưới giờ. Giờ, nhãn, giá không tràn | `NN` (TC-534 sửa) | E2E – chạy trên CI |

### 8. Kiểm thủ công khi nghiệm thu và để sau

| Mã | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-1389 | T | [TC] BR-01, Q12 | Xem `/venues/[slug]`, `/`, `/venues` ở bản Noel hiện tại (Sáng / Tối); rồi vào `/admin/settings` chọn "Tắt", xem lại; thử mức `TOGGLE` | Bảng giá thẻ nhóm to rõ, thẻ cụm sân hấp dẫn, mũ Santa / kẹo gậy / ruy băng vẫn đúng chỗ ở Noel; "Tắt" / `TOGGLE` không trang trí Noel; không thấy lệch, đè chữ | Thủ công | Thủ công – chờ nghiệm thu |
| TC-1390 | T | [TC] AC-04.1, AC-04.3 | Điện thoại thật (Chrome Android, Safari iOS): `/staff/scan`, quét QR bằng camera, bấm Check-in; bật / tắt Rung và Âm thanh | Thấy hiệu ứng dấu tích rõ từ xa; rung 200 ms (Android); tiếng "ting" khi bật Âm thanh; iOS không rung nhưng không lỗi; lần quét camera đầu có thể không rung (TQ-6, chấp nhận) | Thủ công (thiết bị thật) | Thủ công – chờ nghiệm thu |
| TC-1391 | T | [BM] AC-04.2 | NVDA / VoiceOver / TalkBack: check-in thành công, quét mã sai, đổi sân ở bảng giá, đọc một hàng giá | "Đã check-in đơn #… – tên" đọc **một lần**; lỗi đọc qua alert một lần; hàng giá đọc "05:00 đến 17:00, 120.000 đồng một giờ, Giá tốt"; vùng cuộn bảng giá tới được bằng Tab | Thủ công (trình đọc màn hình) | Thủ công – để sau (thiết bị thật, trình đọc màn hình) |
| TC-1392 | T | [TC] BR-03, BR-07 | Lighthouse (Mobile, trung vị 3 lần) trên **production sau merge**: `/` và `/venues/nha-thi-dau-binh-minh`, Mặc định và Noel `SITE_FX`, Sáng và Tối; ghi `docs/lighthouse.md` | 4 hạng mục đều ≥ 90; dưới 90 → mở bugfix, không revert chức năng | Thủ công (production) | Thủ công – để sau (chỉ đo trên production sau merge) |
| TC-1393 | T | [TC] BR-07 (hiệu năng mũi) | Chạy quét liên tục 10 mã trên điện thoại thật; kiểm tab ẩn (chuyển app) khi có kết quả | Không rung / tiếng khi tab ẩn; không rò rỉ (không tạo nhiều `AudioContext`); không đơ | Thủ công | Thủ công – chờ nghiệm thu |

## Thống kê

| Nhóm | Số TC |
| --- | --- |
| Thành công `[TC]` | 62 |
| Lỗi `[L]` | 10 |
| Biên `[B]` | 28 |
| Bảo mật / truy cập `[BM]` | 10 |
| **Tổng** | **110** (TC-1284 … TC-1393) |

Theo loại: Unit 52 · E2E 51 (chỉ chạy trên CI) · Thủ công 7 (TC-1333, 1381, 1389, 1390, 1391, 1392, 1393; TC-1391 và TC-1392 "để sau").

## Bug

| Mã | Mức | TC | Bước tái hiện | Mong đợi | Thực tế | File nghi ngờ |
| --- | --- | --- | --- | --- | --- | --- |
| B-1 | Thấp | TC-1317 | Render `VenueCard` với `fromPrice` = `"abc"`, `""` hoặc `"12,5"` (API thật luôn trả số nguyên dạng chuỗi hoặc `null` nên khó gặp) | Hiện "Chưa có giá", không hiện "Từ" và "/giờ" | Chỉ xử lý `fromPrice === null`; chuỗi sai dạng qua `formatVnd` → "—" nên thẻ hiện "Từ — /giờ". Không có "NaN" hay "0 ₫" | `web/src/features/browse/components/venue-card.tsx` (nhánh `venue.fromPrice === null`). Test ghi lỗi: `it.fails.each` trong `venue-card.test.tsx`; khi sửa code, đổi thành `it.each` |

## Test thêm khi chạy test (QA)

- `venue-card.test.tsx`: +7 test (giá sai dạng 3 + 3 expected-fail B-1; so chiều cao skeleton với thẻ thật 1).
- `web/e2e/ui-polish-2.spec.ts`: +8 test E2E (tuyết đọng góc ảnh thẻ chỉ Noel Tối, lưới không chừa chỗ mũ ở OFF / TOGGLE), chỉ chạy trên CI.

## Câu hỏi cho BA

- [x] **Đã chốt (2026-12-15): theo đề xuất.** **QB-1 (AC-05.2 vs AC-05.3, đã đồng bộ với design mục 2.1).** Bảng AC-05.2 ghi nguồn "Sai cụm sân" là `NOT_FOUND`; test **TC-1335, TC-1350** dựa trên ánh xạ này. Nếu nhân viên gõ nhầm mã mà chữ ký vẫn hợp lệ nhưng đơn bị xoá bằng tay trong DB (ngoài luồng app), web vẫn báo "không thuộc cụm sân của bạn". Xác nhận chấp nhận (design nói app không xoá đơn).
- [x] **Đã chốt (2026-12-15): theo đề xuất.** **QB-2 (AC-01.2 "Cao điểm" nhóm 1 mức giá).** AC-01.2 vừa nói "công thức `peakSlotStarts` hiện có" vừa nói "nhóm một mức giá → không nhãn". Test (TC-1285, TC-1288) theo design: `peakSlotStarts` viết lại dựa `priceTiers`, nên nhóm 1 mức **không** có "Cao điểm" (khác hành vi cũ nếu `peakSlotStarts` cũ gắn nhãn cho khung đắt nhất ngay cả khi chỉ một mức). Xác nhận đây là thay đổi chủ ý.
- [x] **Đã chốt (2026-12-15): theo đề xuất.** **QB-3 (AC-04.4 công tắc Rung khi không hỗ trợ).** "ẩn **hoặc** ghi 'Thiết bị không hỗ trợ'" là hai kết quả khác nhau; design chọn chữ "Rung: thiết bị không hỗ trợ". TC-1361, TC-1374 chấp nhận cả hai, nhưng muốn chốt một để test chặt hơn.
- [x] **Đã chốt (2026-12-15): theo đề xuất.** **QB-4 (AC-03.2 "thẻ thứ 7 trở đi không trễ thêm").** Thiết kế dùng `REVEAL_MAX_STEPS = 5` (thẻ 1 trễ 0, thẻ 6 trễ 300 ms, từ thẻ 7 vẫn 300 ms, không lớn hơn). TC-1328 kiểm "không trễ thêm sau bậc tối đa", không phải "thẻ 7 trễ 0". Xác nhận cách hiểu này.
- [x] **Đã chốt (2026-12-15): theo đề xuất.** **QB-5 (AC-04.1 "≤ 0,3 s sau khi bấm" hay "sau khi có response").** Design: chỉ `setState` ngay trong `onSuccess`. TC-1367 đo từ lúc nhận response (mock tức thì), không tính thời gian mạng. Xác nhận.
