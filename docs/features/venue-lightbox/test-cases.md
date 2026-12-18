# Test case: Xem ảnh cụm sân phóng to (venue-lightbox)

- **Slug:** `venue-lightbox`
- **Yêu cầu:** [requirements.md](requirements.md) · **Thiết kế:** [design.md](design.md) · **ADR:** [ADR-0035](../../adr/0035-khung-xem-anh-tai-luoi-cu-chi-pointer-events-va-back-dong-khung.md)
- **Lần chạy gần nhất:** 2026-12-18 (QA chạy test, nhánh `feature/venue-lightbox-web`): `npm run lint` sạch, `npm run typecheck` sạch, `npx vitest run` ở `web/` = 440 file / 5688 test Pass, 0 Fail (đã `npx prisma generate` ở `api/` để 3 file parity chạy được). Unit 62/62 Pass · E2E 38/38 Pass trên CI PR #104 (commit d37879a2, 4/4 shard xanh) · Thủ công 10 chưa chạy.

Chức năng chỉ sửa `web/`, không đổi API / database / quyền nên **không có test API mới**. Trang công khai, không có phân quyền: nhóm bảo mật / truy cập chỉ gồm "không cần đăng nhập", "không gọi API mới", "không chèn HTML từ alt". Đánh số tiếp từ TC-1394 (số lớn nhất hiện có là TC-1393, ui-polish-2).

**Cột "Loại":** `U` = Unit (Vitest + React Testing Library, jsdom; giả Pointer Events bằng `fireEvent.pointerDown/Move/Up(el, { pointerId, pointerType, clientX, clientY, isPrimary })`, polyfill `setPointerCapture` / `releasePointerCapture` / `hasPointerCapture` trong file test vì jsdom thiếu) · `E` = E2E (Playwright, **chỉ chạy trên CI**, không chạy local) · `T` = Thủ công.
**Nhóm (trong cột Tiêu chí):** `[TC]` thành công · `[L]` lỗi · `[B]` biên · `[BM]` bảo mật / truy cập.

**Dữ liệu mẫu:** seed mọi cụm = 1 bìa + 3 ảnh nhỏ = **4 ảnh**, nên E2E kiểm "x / 4" (cụm `nha-thi-dau-binh-minh`). Trường hợp **5 ảnh** (1 bìa + 4 ảnh nhỏ) và **1 ảnh** do Unit kiểm (design F-3). Ánh xạ chỉ số khi có bìa: bìa = 0, ảnh nhỏ thứ i (từ 0) = 1 + i.

**Ma trận 6 tổ hợp + TOGGLE** (như ui-polish-2): mỗi kịch bản E2E giao diện mở bằng `openSeasonPage(browser, setup)` với `{mode:"OFF"}`, `{scope:"TOGGLE"}`, `{scope:"SITE"}`, `{scope:"SITE_FX"}` × `dark: false|true` = **8 lần mở** (6 tổ hợp + TOGGLE Sáng / Tối). Helper từ `web/e2e/season-support.ts`: `openSeasonPage`, `measureCls`, `pseudoBox`, `axeSerious`, `expectNoHorizontalScroll`, `boxOf`.

**Viết tắt file test (đường dẫn dự kiến):**
`VP` = `web/src/features/browse/components/venue-photos.test.tsx` (5 test cũ giữ nguyên, thêm test mới) · `PV` = `.../components/venue-photo-viewer.test.tsx` · `LB` = `web/src/features/browse/lightbox/venue-lightbox.test.tsx` · `ZG` = `.../lightbox/use-zoom-gestures.test.tsx` · `ZM` = `.../lightbox/zoom-math.test.ts` (môi trường node) · `BK` = `.../lightbox/use-back-to-close.test.tsx` · `LI` = `.../lightbox/lazy-isolation.test.ts` · `DG` = `web/src/components/ui/dialog.test.tsx` · `GC` = `web/src/app/globals.season.test.ts` (hoặc file CSS test cạnh nó) · `VL` = `web/e2e/venue-lightbox.spec.ts` (1280px) · `VM` = `web/e2e/venue-lightbox.mobile.spec.ts` (375px) · `NN` = `web/e2e/noel-nang-cao.spec.ts`.

**Bài học E2E CI (áp dụng cho mọi dòng `E`):** (1) trong `page.evaluate` chỉ viết mã nội tuyến, **không** gọi hàm Node / helper import; (2) locator đặt trong `page.locator("[data-lightbox]")` và dùng `exact: true`; lấy số thứ tự qua `[data-counter]`, không dùng `getByText("2 / 4")` vì vùng `role=status` sr-only có câu gần giống; (3) kiểm `await locator.count()` > 0 trước `boxOf` / `pseudoBox`; (4) chờ hiệu ứng mở xong (hết `getAnimations()`) rồi mới đo vị trí / chạy `axeSerious`.

## Danh sách test case

### 1. Mở khung xem và danh sách ảnh (US-01, BR-01)

| Mã | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-1394 | U | [TC] AC-01.1, AC-01.2, BR-01 | Render `VenuePhotos` có bìa + 3 ảnh nhỏ | 4 `button type="button"`, `aria-label` = "Xem ảnh lớn: <alt>" (alt đúng của từng ảnh, tính trên server); ảnh bìa là nút đầu | `VP` | Pass |
| TC-1395 | U | [TC] AC-01.1 | `VenuePhotoViewer` (khung xem giả ghi props), 5 ảnh: bấm bìa; bấm ảnh nhỏ thứ 3 | `startIndex` = 0 và 3 tương ứng; `open` = true; `returnFocusTo` là đúng nút đã bấm | `PV` | Pass |
| TC-1396 | U | [TC] AC-01.1, AC-04.3 | `VenueLightbox` 5 ảnh, mở ở `startIndex` 0 rồi 3 | Số thứ tự hiển thị "1 / 5" rồi "4 / 5" (phần tử `[data-counter]`) | `LB` | Pass |
| TC-1397 | U | [TC] AC-01.2 | `PhotoButton`: Tab tới nút, Enter; Space (`userEvent.keyboard`) | Mở được bằng cả hai phím (hành vi gốc của `button`); nút bìa có biểu tượng phóng to `aria-hidden`, `pointer-events-none`, đặt góc dưới phải (lớp `right-*` + `bottom-*`), kích thước ≥ 32px (`size-9`); có lớp `cursor-zoom-in` | `PV`, `VP` | Pass |
| TC-1398 | U | [B] AC-01.3 | Cụm không ảnh bìa (minh hoạ SVG), không bộ ảnh | Không có `button` trong `[data-cover="illustration"]`; không `VenuePhotoViewer`; cây DOM như hiện tại | `VP` | Pass |
| TC-1399 | U | [B] AC-01.3 | Minh hoạ + 2 ảnh nhỏ; bấm ảnh nhỏ thứ 2 | Đúng 2 nút, chỉ số 0 và 1 (offset 0, không tính bìa); khung xem mở ở "2 / 2" | `VP`, `PV`, `LB` | Pass |
| TC-1400 | U | [B] AC-01.3 | Cụm không ảnh nào | Không có `button`, không `[role=dialog]`, trang y như cũ | `VP` | Pass |
| TC-1401 | U | [B] AC-01.4, Q8 | `VenueLightbox` với đúng 1 ảnh | Không có counter, không nút "Ảnh trước" / "Ảnh sau"; Tab chỉ đi Đóng, Thu nhỏ, Phóng to; ← → và vuốt không làm gì; vùng đọc có "Ảnh 1 trên 1: <alt>" (TQ-8) | `LB`, `ZG` | Pass |
| TC-1402 | U | [B] BR-01 | Dữ liệu có ảnh trùng ảnh bìa, URL ngoài danh sách cho phép, 6 ảnh nhỏ | Danh sách ảnh của khung xem không chứa ảnh trùng / ảnh không hiển thị được, **tối đa 5** (1 bìa + 4); thứ tự giống thứ tự đang hiển thị; `src` lấy từ `resolveVenueImage` (không dựng URL Cloudinary tay) | `VP` | Pass |
| TC-1403 | U | [BM] BR-01, BR-04 | Alt / tên cụm chứa `<img onerror=...>`, `<script>` | `aria-label` và tên dialog là chuỗi văn bản thuần; không `dangerouslySetInnerHTML` trong `venue-photos.tsx`, `venue-photo-viewer.tsx`, lightbox | `VP`, `LB`, `venue-media-field.test.tsx` (quét tĩnh có sẵn) | Pass |
| TC-1404 | U | [TC] AC-01.5, BR-04 | Render `VenuePhotos` bằng `renderToString` | HTML có ảnh bìa + ảnh nhỏ với `alt`, `ul[aria-label="Bộ ảnh cụm sân"]`; **không** có `role="dialog"` hay `data-lightbox`; số thẻ `<img>` = số ảnh (không nhân đôi) | `VP` | Pass |
| TC-1405 | U | [TC] AC-01.5 (LCP), BR-05 | Render `VenuePhotos` có bìa | Ảnh bìa vẫn `fetchpriority="high"`, `sizes` = `COVER_SIZES`, `quality` 60; `hat.children.length === 1`; còn đủ `data-season-slot="venue-hero-hat"`, `"venue-hero-cover"`, `data-cover` | `VP`, `season-slots.test.tsx` | Pass |
| TC-1406 | U | [B] AC-05.1, design 4.2 | Nút ảnh bìa | Nút **không** có lớp `z-*` / `transform` (không tạo ngữ cảnh xếp lớp, để mũ Santa vẫn nằm trên ảnh); vòng focus vẽ bằng `after:` có `z-[3]` | `VP` | Pass |
| TC-1407 | U | [TC] BR-02, BR-04 | Quét mã nguồn `venue-photos.tsx`, `venue-photo-viewer.tsx` | `venue-photos.tsx` không có `"use client"`; hai file không có `from "radix-ui"`, `from "@/components/ui/dialog"`, `from "../lightbox/`; khung xem chỉ nạp bằng `import(` / `next/dynamic` với `ssr: false` | `LI` | Pass |
| TC-1408 | U | [TC] BR-02 (tải trước) | `pointerenter`, `focus`, `touchstart` lên nút ảnh nhiều lần | `loadLightbox` (`import()`) chỉ được gọi **một lần**; bấm khi chunk chưa về: hiện lớp nền đen `LightboxLoading` rồi vào khung xem | `PV` | Pass |
| TC-1409 | U | [TC] BR-07 | Render `VenueCard` (trang `/`, `/venues`) và form ảnh admin | Thẻ cụm sân vẫn là một link sang trang chi tiết, không có nút ảnh / khung xem; `venue-media-field` không đổi | `venue-card.test.tsx`, `venue-media-field.test.tsx` (có sẵn, phải pass) | Pass |
| TC-1410 | E | [TC] AC-01.1 | 1280px, `/venues/nha-thi-dau-binh-minh`: bấm ảnh bìa; đóng; bấm ảnh nhỏ thứ 2 (0-based 1) | Khung xem mở, `[data-counter]` = "1 / 4" rồi "3 / 4"; ảnh hiển thị đúng ảnh đã bấm (`src` chứa key ảnh); focus nằm trong `[data-lightbox]` | `VL` | Pass (CI) |
| TC-1411 | E | [TC] AC-01.2 | Tab tới nút ảnh bìa, Enter; đóng; Tab tới ảnh nhỏ, Space; rê chuột lên ảnh | Cả hai mở được; `aria-label` bắt đầu "Xem ảnh lớn:"; `cursor` computed = `zoom-in`; biểu tượng phóng to nằm góc dưới phải ảnh bìa, cạnh ≥ 32px, hiện ở 375px | `VL`, `VM` | Pass (CI) |
| TC-1412 | E | [BM] BR-04, US-01 | Chưa đăng nhập (không cookie); đồng thời theo dõi request | Mở được khung xem; khi mở / chuyển ảnh / đóng **không** có request `/api/*` mới (chỉ ảnh và `.js`) | `VL` | Pass (CI) |

### 2. Chuyển ảnh, tải ảnh, lỗi (US-02)

| Mã | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-1413 | U | [TC] AC-02.1 | `LB` 5 ảnh ở "2 / 5": bấm "Ảnh sau"; bấm "Ảnh trước" 2 lần | "3 / 5" rồi "1 / 5"; mỗi lần chuyển đúng một bước | `LB` | Pass |
| TC-1414 | U | [B] AC-02.2, Q7 | Ở "1 / 5": bấm "Ảnh trước", phím ←. Ở "5 / 5": bấm "Ảnh sau", phím → | Số thứ tự **không đổi**, không lặp vòng; nút có `aria-disabled="true"` + mờ; nút vẫn nhận Tab; khung không đóng | `LB` | Pass |
| TC-1415 | U | [TC] AC-02.1 | Phím ← / → ngay sau khi mở (chưa Tab); phím có `ctrlKey` / `metaKey` / `altKey` | Chuyển ảnh đúng; tổ hợp có Ctrl / Meta / Alt bị bỏ qua (không `preventDefault`) | `LB` | Pass |
| TC-1416 | U | [TC] AC-02.3, BR-01 | Mở ở ảnh 3 / 5 | Chỉ slide chỉ số 1..3 có `img` (ảnh kề được tải sẵn), slide 0 và 4 chưa có; slide không đang xem có `aria-hidden` + `inert`; `img` có `alt`, `object-contain`, `sizes="100vw"`, `quality` 75, không `object-cover` | `LB` | Pass |
| TC-1417 | U | [TC] AC-02.3 | Ảnh chưa `load`; sau đó `fireEvent.load(img)` | Có skeleton (`bg-white/10`, `motion-safe:animate-pulse`) trong khung `aspect-[16/10]`; số thứ tự và nút vẫn đúng; sau `load` skeleton biến mất, khung không đổi kích thước | `LB` | Pass |
| TC-1418 | U | [L] AC-02.4 | `fireEvent.error(img)` ở ảnh đang xem | Hiện "Không tải được ảnh" + nút "Thử lại"; vẫn chuyển ảnh được, Esc / Đóng vẫn đóng | `LB` | Pass |
| TC-1419 | U | [L] AC-02.4 | Sau lỗi bấm "Thử lại" | Quay về skeleton, `Image` được dựng lại (đổi `key` / `attempt + 1`); lỗi lần hai lại hiện "Thử lại"; lỗi một ảnh không ảnh hưởng ảnh khác | `LB` | Pass |
| TC-1420 | U | [TC] AC-02.1, TQ-6 | `ZG` ở 1x: kéo ngang 60px sang trái; 60px sang phải (cảm ứng và chuột) | Gọi `onNext` / `onPrev`; chuột (`pointerType: "mouse"`) cũng chuyển ảnh | `ZG` | Pass |
| TC-1421 | U | [B] AC-02.1, BR-03 | `swipeResult` / `ZG`: kéo 49px; đúng 50px; kéo chéo có `|dy| > |dx|`; kéo 40px | 49px và 40px: ở lại ("stay", track về chỗ); 50px: chuyển; dọc trội: bỏ qua (không vuốt xuống để đóng) | `ZM`, `ZG` | Pass |
| TC-1422 | U | [B] AC-02.2 | `ZG` ở ảnh đầu kéo phải 120px; ảnh cuối kéo trái 120px | Không gọi `onPrev` / `onNext`; track chỉ đi theo ngón `dx / 3` rồi về chỗ | `ZG`, `ZM` | Pass |
| TC-1423 | U | [B] design 4.4 | Hủy cử chỉ và pointer thừa: `pointercancel` giữa lúc vuốt; có pointer thứ 3 | Hủy: track về chỗ, không chuyển ảnh; pointer thứ 3 bị bỏ qua, không đổi trạng thái | `ZG` | Pass |
| TC-1424 | E | [TC] AC-02.1, AC-02.2 | 1280px: bấm bìa; bấm "Ảnh sau" 3 lần; "Ảnh trước"; phím → ← | "1 / 4" → "4 / 4": ở "4 / 4" nút "Ảnh sau" có `aria-disabled="true"`, bấm / phím → không đổi; ở "1 / 4" tương tự với "Ảnh trước" | `VL` | Pass (CI) |
| TC-1425 | E | [TC] AC-02.1, TQ-6 | 1280px: kéo chuột ngang 100px (mức 1x) rồi 30px | 100px chuyển ảnh; 30px giữ nguyên | `VL` | Pass (CI) |
| TC-1426 | E | [TC] AC-02.1 | 375px: `dispatchEvent` pointer cảm ứng vuốt trái 80px; vuốt trái 30px; vuốt phải 80px | "1 / 4" → "2 / 4"; 30px giữ; vuốt phải về "1 / 4" | `VM` | Pass (CI) |
| TC-1427 | E | [TC] AC-02.3 | Mở ở ảnh 1; theo dõi request ảnh | Ngay khi mở có request ảnh 2 (ảnh kề) trước khi bấm chuyển; ảnh 4 chưa được tải; sau khi bấm "Ảnh sau" ảnh 2 hiện không skeleton | `VL` | Pass (CI) |
| TC-1428 | E | [L] AC-02.4 | `page.route` chặn (abort) request ảnh lớn của slide 2; chuyển tới slide 2; bỏ chặn; bấm "Thử lại" | Hiện "Không tải được ảnh" + "Thử lại"; vẫn chuyển / đóng được; sau Thử lại ảnh hiện, lỗi biến mất | `VL` | Pass (CI) |
| TC-1429 | E | [TC] AC-02.5 | 375px mở khung xem | Không cuộn ngang (`expectNoHorizontalScroll`); ảnh rộng bằng chiều ngang khung nhìn; counter và "Đóng" ở dải trên (`y` < 64); mọi nút trong dialog ≥ 44×44 (`boxOf`, kiểm `count()` trước); nút trái / phải không giao với hộp ảnh (hoặc nằm hai mép) | `VM` | Pass (CI) |
| TC-1430 | E | [B] AC-02.5 | Đang ở ảnh 2, xoay `setViewportSize(812, 375)` rồi xoay lại | Vẫn "2 / 4"; ảnh vừa khung (không tràn); mức phóng về 1x | `VM` | Pass (CI) |

### 3. Phóng to, di chuyển, đặt lại (US-03, BR-03)

| Mã | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-1431 | U | [TC] AC-03.1, BR-03 | `clampScale`; `stepUp` / `stepDown` | Kẹp 1..3; 1→2→3→3; xuống 3→2→1→1; 2,4 → 3 (lên) và → 2 (xuống) | `ZM` | Pass |
| TC-1432 | U | [B] AC-03.1 | `clampPan`: ảnh nhỏ hơn khung; 2x; 3x; `zoomAt` tại điểm neo | Ảnh nhỏ hơn khung (1x) → pan 0; 2x / 3x: `|x| ≤ max(0,(s·w − stage.w)/2)` đúng biên; `zoomAt` giữ nguyên điểm neo trên màn hình, rồi kẹp mép | `ZM` | Pass |
| TC-1433 | U | [TC] AC-03.1 | `pinch`: khoảng cách ×2, ×4, ×0,3 và dịch trung điểm | ×2 → 2x; ×4 → kẹp 3x; thu nhỏ → kẹp 1x; trung điểm dịch → pan theo, vẫn kẹp trong mép | `ZM` | Pass |
| TC-1434 | U | [B] AC-03.1 | `isDoubleTap`: 300ms và 301ms; 30px và 31px | 300ms / 30px = đúp; 301ms hoặc 31px = hai lần chạm đơn | `ZM` | Pass |
| TC-1435 | U | [TC] AC-03.1, AC-03.2 | `ZG`: hai lần chạm (cảm ứng) rồi hai lần bấm (chuột) trong 300ms, cùng chỗ | 1x → 2x **tại điểm chạm** (điểm neo đứng yên); lần đúp nữa về 1x; chuột bấm đúp cũng vậy | `ZG` | Pass |
| TC-1436 | U | [B] AC-03.1 | `ZG`: hai lần chạm cách 301ms / cách nhau 31px | Không zoom (hai chạm đơn); chạm đơn trên ảnh không làm gì | `ZG` | Pass |
| TC-1437 | U | [TC] AC-03.1 | `ZG`: hai pointer, khoảng cách ×2; ×4; thu lại; nhấc cả hai khi scale 1,03 | 2x; 3x (kẹp); về 1x; scale < 1,05 tự **snap về 1x** | `ZG` | Pass |
| TC-1438 | U | [B] AC-03.1, TQ-7 | `ZG` ở 2x: kéo một ngón / chuột 200px (vượt mép) | Pan bị kẹp ở mép; **không** gọi `onNext` / `onPrev` dù đã tới mép | `ZG` | Pass |
| TC-1439 | U | [B] AC-03.1, design 4.4 | `ZG`: chụm xong rồi nhấc một ngón, còn một ngón kéo 100px: (a) scale về 1x, (b) scale 2x | (a) KHÔNG vuốt chuyển ảnh tới khi nhấc hết ngón; (b) chuyển sang pan, không chuyển ảnh | `ZG` | Pass |
| TC-1440 | U | [TC] AC-03.2, Q2 | `ZG`: `wheel` thường (`deltaY`); `wheel` có `ctrlKey` (pinch touchpad) | Thường: không đổi scale, không `preventDefault`; ctrl: `preventDefault` (trang không bị phóng) | `ZG` | Pass |
| TC-1441 | U | [TC] AC-03.4 | Mở khung xem; phát `gesturestart` / `gesturechange` và `touchmove` 2 ngón; đóng khung rồi lại phát | Mở: `defaultPrevented` = true; **đóng: listener đã gỡ**; Content có `touch-action: none`, `overscroll-contain` | `ZG`, `LB` | Pass |
| TC-1442 | U | [TC] AC-03.2 | `LB`: phím `+`, `=`, `-`, `_`, `0`, chuỗi `+ + + - 0` | 1→2→3→3 (kẹp), −: 3→2→1, `0` về 1x; quanh tâm ảnh; `Ctrl`+phím bị bỏ qua | `LB` | Pass |
| TC-1443 | U | [TC] AC-03.2 | Nút "Phóng to" / "Thu nhỏ": bấm lần lượt | Bước 1x → 2x → 3x; ở 3x "Phóng to" có `aria-disabled`; ở 1x "Thu nhỏ" có `aria-disabled`; nhãn `aria-label` đúng | `LB` | Pass |
| TC-1444 | U | [TC] AC-02.1, TQ-4 | Đang 2x, bấm phím →; phím ← / → khi đang phóng | Chuyển ảnh (không pan bằng phím), mức phóng về 1x | `LB` | Pass |
| TC-1445 | U | [TC] AC-03.3 | Phóng 2x rồi (a) bấm "Ảnh sau"; (b) đóng khung, mở lại; (c) `resize` / `orientationchange` | (a) ảnh mới ở 1x; (b) mở lại ở 1x; (c) về 1x | `LB` | Pass |
| TC-1446 | E | [TC] AC-03.2 | 1280px: phím `+`; `+` lần nữa; `-`; `0`; đọc `getComputedStyle([data-zoom]).transform` (tách `matrix(a, ...)` nội tuyến trong `evaluate`, chờ hết transition 200ms) | Scale 2 → 3 → 2 → 1 | `VL` | Pass (CI) |
| TC-1447 | E | [TC] AC-03.2 | Bấm nút "Phóng to" 2 lần, "Thu nhỏ"; bấm đúp chuột lên ảnh hai lần; cuộn con lăn trên ảnh | 2x, 3x, 2x; đúp: 2x rồi 1x; con lăn **không** đổi scale | `VL` | Pass (CI) |
| TC-1448 | E | [B] AC-03.2 | 2x, kéo chuột sang trái 300px (vượt mép) | `translate` đổi nhưng `|x| ≤ (s·w − stage.w)/2`; số thứ tự **không đổi** (không chuyển ảnh) | `VL` | Pass (CI) |
| TC-1449 | E | [TC] AC-03.1, AC-03.4 | 375px: double-tap bằng pointer cảm ứng; chụm 2 pointer; đang 2x vuốt trái 120px; đo `visualViewport.scale`, `scrollY` | Scale 2; chụm cho scale trong (1, 3]; vuốt ở 2x giữ nguyên "x / 4"; `visualViewport.scale` = 1 và `scrollY` không đổi (trang không bị phóng, không cuộn) | `VM` | Pass (CI) |
| TC-1450 | E | [TC] AC-03.3 | Phóng 2x, bấm "Ảnh sau"; đóng, mở lại | Ảnh mới scale 1; mở lại scale 1 | `VL` | Pass (CI) |

### 4. Đóng, focus, lịch sử, đọc màn hình, giảm chuyển động (US-04)

| Mã | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-1451 | U | [TC] AC-04.1, BR-06 | `LB`: bấm nút "Đóng"; Esc; Esc khi đang 2x | `onOpenChange(false)` ngay (không trễ); nút có `aria-label="Đóng"` và lớp `size-11` (44px) ở mọi cỡ, không dùng nút đóng mặc định của `DialogContent` (`showCloseButton={false}`) | `LB`, `DG` | Pass |
| TC-1452 | U | [TC] AC-04.1, TQ-5 | `ZG` + fake timers: tap đơn vào nền ngoài `[data-frame]` ở 1x | `onClose` **sau** 300ms (299ms chưa đóng) | `ZG` | Pass |
| TC-1453 | U | [B] AC-04.1, QB-1 | Tap trên ảnh ở 1x; tap nền khi đang 2x; tap nền rồi tap lại trong 300ms (đúp ở nền) | Không đóng; đúp ở nền huỷ lần đóng chờ | `ZG` | Pass |
| TC-1454 | U | [TC] AC-04.2 | `LB`: mở; `userEvent.tab()` nhiều lần | Focus ban đầu ở nút "Đóng"; Tab đi vòng theo thứ tự Đóng → Ảnh trước → Thu nhỏ → Phóng to → Ảnh sau (chủ dự án chấp nhận 2026-12-18, lệch design; nút `aria-disabled` vẫn nhận Tab), không ra ngoài dialog; phím ← → + − 0 dùng được ngay không cần Tab; vòng focus dùng màu cố định (`outline-white`), không dùng `--ring` / `--chalk` | `LB` | Pass |
| TC-1455 | U | [TC] AC-04.1 | Mở bằng nút giả (`returnFocusTo`), chuyển sang ảnh khác, đóng | Focus về **nút đã bấm để mở** (không phải nút của ảnh đang xem), gọi `focus({ preventScroll: true })`, `scrollY` không đổi | `LB`, `PV` | Pass |
| TC-1456 | U | [TC] AC-04.1, Q4 | `BK`: mở khung | `history.pushState` đúng **1 lần**, không truyền url (không đổi URL, không `#`, không `?`), `state.sfcLightbox` có giá trị | `BK` | Pass |
| TC-1457 | U | [TC] AC-04.1 | Đóng bằng Back: `dispatchEvent(new PopStateEvent("popstate", { state: null }))` | Gọi `onClose`, **không** gọi `history.back()` thêm | `BK` | Pass |
| TC-1458 | U | [TC] AC-04.1 | Đóng bằng Esc / nút Đóng / bấm nền | `history.back()` đúng 1 lần (xoá mục lịch sử đã thêm); popstate sau đó bị bỏ qua, không đóng lại | `BK` | Pass |
| TC-1459 | U | [B] AC-04.1, design 4.5 | Esc rồi mở lại ngay khi `back()` chưa xong (`pendingBack`) | `pushState` lần hai **hoãn** tới khi nhận popstate; popstate cũ không đóng khung mới | `BK` | Pass |
| TC-1460 | U | [B] AC-04.1 | `history.state` bị nơi khác đổi (không có `sfcLightbox` đúng id) rồi đóng bằng Esc | **Không** gọi `back()` (không lùi nhầm trang) | `BK` | Pass |
| TC-1461 | U | [B] AC-04.1 | Sau đóng bằng Back `scrollY` lệch > 1px (giả); lệch ≤ 1px | Lệch > 1px: `scrollTo({ top, behavior: "instant" })` về vị trí cũ; ≤ 1px: không gọi | `BK` | Pass |
| TC-1462 | U | [TC] AC-04.3 | `LB`: render mở | `role="dialog"`, `aria-modal`, tên (accessible name) "Ảnh cụm sân <tên cụm>"; không `aria-describedby`; counter có `aria-hidden` (không bị đọc trùng) | `LB` | Pass |
| TC-1463 | U | [TC] AC-04.3, BR-06, QB-3 | Mở ở ảnh 2 / 5 (rAF / fake timers), chuyển sang 3, re-render không đổi chỉ số | Vùng `role="status"` `aria-live="polite"` `sr-only` hiện đúng "Ảnh 2 trên 5: <alt>" rồi "Ảnh 3 trên 5: <alt>"; mỗi lần đổi ảnh **đúng một lần** (đếm số lần nội dung đặt), re-render không đọc lại; 1 ảnh: "Ảnh 1 trên 1: <alt>" | `LB` | Pass |
| TC-1464 | U | [TC] AC-04.4, BR-03 | Quét lớp CSS khung xem và hằng thời lượng | `LIGHTBOX_OVERLAY` / `LIGHTBOX_CONTENT` có `motion-reduce:data-open:animate-none` + `motion-reduce:data-closed:animate-none`; track có `motion-safe:` transition và `motion-reduce:transition-none`; skeleton `motion-safe:animate-pulse`; `MOTION_MS.lightboxOpen` 200, `lightboxClose` 150, `lightboxSlide` 250, `lightboxZoom` 200 khớp lớp `duration-*`; chỉ `opacity` / `transform` (không `width`, `left`, `top` trong transition) | `LB`, `motion-timing.test.ts` | Pass |
| TC-1465 | U | [TC] AC-05.2, BR-05 | Quét DOM khung xem và class | Không có `[data-season-slot]`, `[data-season-part]`, `data-season-*`; màu chỉ `black` / `white` cố định, không `bg-background`, `text-foreground`, `--ring`, `--chalk` | `LB` | Pass |
| TC-1466 | U | [TC] FE-2 | `DialogContent` có / không `overlayClassName`; chạy lại test các dialog đang có | Có prop: lớp gắn vào overlay; không truyền: lớp overlay cũ y nguyên (tương thích ngược); `token-created-dialog`, pricing, admin-expenses test vẫn pass | `DG` + test dialog có sẵn | Pass |
| TC-1467 | E | [TC] AC-04.1 | 1280px: cuộn 600px, mở; chuyển sang ảnh 3; Esc | Khung đóng (kể cả khi đang 2x); `toBeFocused()` trên **nút ảnh đã bấm để mở**; `scrollY` không đổi | `VL` | Pass (CI) |
| TC-1468 | E | [TC] AC-04.1, TQ-5 | Bấm nền tối ngoài ảnh; bấm lên ảnh; bấm "Đóng" (đo thời gian bằng `performance.now()` trong `evaluate`); đo nút Đóng 1280px | Nền: đóng sau ≤ 0,3 s (+ dung sai CI), chưa đóng ở ~100 ms; ảnh: không đóng; nút Đóng: đóng ngay; nút Đóng ≥ 44×44 ở 1280px (`boxOf`, kiểm `count()`) | `VL` | Pass (CI) |
| TC-1469 | E | [TC] AC-04.2 | Mở bằng Enter; Tab 5 lần; phím ← sau khi mở (không Tab) | Tab vòng trở lại "Đóng", focus không ra trang phía sau; phím dùng được ngay; vòng focus nhìn thấy (`outline` không `none`) | `VL` | Pass (CI) |
| TC-1470 | E | [TC] AC-04.1 (Back) | Gán `window.__lightboxMarker = 1`; cuộn tới ảnh; mở; `page.goBack()` | Khung đóng; `page.url()` không đổi; marker còn (không tải lại trang); `scrollY` không đổi; focus về nút ảnh | `VL` | Pass (CI) |
| TC-1471 | E | [B] AC-04.1, TQ-3 | Mở rồi đóng bằng Back; `page.goForward()`. Mở rồi đóng bằng Esc; kiểm `history.state?.sfcLightbox` và `history.length` | Forward **không** mở lại khung; sau Esc `sfcLightbox` là `undefined` và `history.length` bằng giá trị trước khi mở | `VL` | Pass (CI) |
| TC-1472 | E | [B] design 4.5 | Mở, Esc, bấm lại ảnh ngay (không chờ) | Khung mới giữ mở (popstate của lần đóng trước không đóng nhầm) | `VL` | Pass (CI) |
| TC-1473 | E | [TC] AC-04.1 (Back điện thoại) | 375px, `hasTouch`: mở; `page.goBack()` | Giống Back trên máy tính; ở lại trang chi tiết | `VM` | Pass (CI) |
| TC-1474 | E | [TC] AC-04.4 | `reducedMotion: "reduce"`: bấm ảnh, đóng, chuyển ảnh, phóng bằng nút | `getAnimations()` trên dialog rỗng; `transition-duration` của track và `[data-zoom]` = `0s`; thao tác tức thì | `VL` | Pass (CI) |
| TC-1475 | E | [TC] AC-04.4, BR-03 | Chuyển động bình thường: đo `animation-duration` mở / đóng, `transition-duration` track | Mở ≤ 0,2 s, đóng ≤ 0,15 s, chuyển ảnh ≤ 0,25 s; chỉ `opacity` / `transform` | `VL` | Pass (CI) |

### 5. Giao diện: 6 tổ hợp + TOGGLE, Noel (US-05, BR-05)

| Mã | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-1476 | E | [TC] AC-05.1 | **8 lần mở** `/venues/nha-thi-dau-binh-minh`: `boxOf` biểu tượng phóng to (`[data-cover] [aria-hidden] svg`, kiểm `count()`) và `pseudoBox` mũ `::before` + tuyết đọng `::after` của bìa | Biểu tượng nằm góc dưới phải, **không giao** mũ (trên trái) hay tuyết đọng (trên phải) ở cả 375px và 1280px; ngoài mùa (OFF, TOGGLE) không có mũ và không khoảng trống thêm | `VL` | Pass (CI) |
| TC-1477 | E | [TC] AC-05.1 | `SITE`, `SITE_FX` Sáng / Tối: `page.mouse.click` vào điểm thuộc **cả** hộp mũ lẫn hộp ảnh bìa | Khung xem mở (mũ `pointer-events: none` không chặn bấm); mũ vẫn đúng cỡ BR-12 (48px ở 375px, 72px ≥ 1024px) | `VL` | Pass (CI) |
| TC-1478 | E | [TC] AC-05.1, design 4.2 | 8 lần mở: Tab tới nút ảnh bìa; đọc `pseudo(button, "::after", "box-shadow" / "z-index")` và z-index mũ | Vòng focus (`box-shadow` ≠ `none`) hiện đủ; `z-index` của `::after` (3) > mũ (2) nên vẽ đè lên phần mũ; không bị `overflow-hidden` cắt | `VL` | Pass (CI) |
| TC-1479 | E | [TC] AC-05.2, Q10 | 8 lần mở, mở khung xem, chờ hiệu ứng xong: đọc nền overlay | `rgba(0, 0, 0, a)` với `a ≥ 0.9` ở cả Sáng và Tối (cả 8 lần); nút sáng trên nền tối | `VL` | Pass (CI) |
| TC-1480 | E | [TC] AC-05.2, BR-05 | 8 lần mở: đếm `[data-lightbox] [data-season-slot], [data-lightbox] [data-season-part]`; `document.elementFromPoint` tại tâm ảnh, tại vị trí nút chat, tại vài điểm giữa màn hình (tuyết rơi `SITE_FX`) | Count = 0 (không mũ, tuyết đọng, viền Noel); mọi điểm đo nằm trong `[data-lightbox]` (tuyết, nút chat, khung chat, thanh đầu trang, bong bóng hướng dẫn nằm dưới) | `VL` | Pass (CI) |
| TC-1481 | E | [BM] AC-05.2, BR-09 | 8 lần mở (kèm 375px) mở khung xem, **chờ hiệu ứng mở xong** rồi `axeSerious(page)` | Không lỗi nghiêm trọng (tương phản "2 / 4" và nút, tên nút, `aria-hidden` / `inert` đúng) | `VL`, `VM` | Pass (CI) |
| TC-1482 | E | [TC] AC-05.2 (TQ-2), QB-5 | `SITE_FX`: mở khung xem; đọc computed `visibility` của `[data-sonner-toaster]` (nếu đã mount, kiểm `count()`); đóng khung | Khi mở: `hidden`; sau đóng: `visible` lại | `VL` | Pass (CI) |
| TC-1483 | U | [TC] AC-05.2 (TQ-2) | Đọc `globals.css` | Có luật `html:has([data-lightbox]) [data-sonner-toaster] { visibility: hidden; }`; z-index khung xem (100) cao hơn tuyết 30, chat 40, 50, bong bóng 60 | `GC` (hoặc test CSS cạnh `globals.season.test.ts`) | Pass |
| TC-1484 | U | [TC] AC-05.2 (AA) | Cặp màu trắng trên đen 95%; nút `bg-black/60` + chữ trắng trên ảnh trắng nhất; biểu tượng `bg-black/55` | Chữ ≥ 4,5:1; thành phần không phải chữ ≥ 3:1, tính bằng `lib/contrast.ts` | `GC` | Pass |
| TC-1485 | E | [TC] AC-05.3 | OFF và TOGGLE (Sáng / Tối): mở / chuyển / phóng / đóng | Mọi thao tác hoạt động y như Noel; trang không có mũ, không khoảng trống; không lớp hay thuộc tính mùa trong khung xem | `VL` | Pass (CI) |
| TC-1486 | E | [TC] AC-05.1, BR-12 | Chạy lại E2E hiện có | `noel-nang-cao.spec.ts` (TC-513..516 mũ, tuyết đọng, ngoài mùa), `noel-nang-cao-dot2.spec.ts`, `seasonal-themes.spec.ts` (TC-462), `ui-polish-2.spec.ts` pass **không sửa** | `NN` và các file trên | Pass (CI) |

### 6. Hiệu năng, SEO, tải lười, hồi quy (US-05, BR-02, BR-04)

| Mã | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-1487 | E | [TC] AC-01.5, AC-05.4 | `measureCls` quanh `page.goto` + mở + chuyển + đóng, OFF và `SITE_FX`, Sáng và Tối | CLS = 0 | `VL` | Pass (CI) |
| TC-1488 | E | [B] AC-05.4, QB-2 | 1280px (có thanh cuộn): `boxOf("h1")` và `boxOf("[data-cover]")` trước khi mở và **trong lúc** mở (khoá cuộn) | Chênh ≤ 0,5px (trang phía sau không xê dịch; nút chat fixed có thể nhích, nằm dưới lớp đen: không tính) | `VL` | Pass (CI) |
| TC-1489 | E | [TC] AC-01.5 (LCP) | `request.get` + DOM: ảnh bìa | `img` bìa có `fetchpriority="high"`; có `link[rel=preload][as=image]` cho ảnh bìa; không request ảnh mới do nút ảnh | `VL` | Pass (CI) |
| TC-1490 | E | [TC] BR-02 | Theo dõi request `.js` sau `settle(page)`; không rê chuột; rồi `hover` ảnh bìa; rồi `click` và đo `performance.now()` đến lúc `[data-lightbox]` hoặc lớp nền fallback hiện | Trước hover: không có `.js` mới; hover: ≥ 1 `.js` mới (tải trước); khung hiện ≤ 300ms sau click | `VL` | Pass (CI) |
| TC-1491 | E | [TC] BR-04, AC-01.5 | `request.get` HTML `/venues/[slug]` (không chạy JS) | Có `aria-label="Xem ảnh lớn:`, `<img` bìa kèm `alt`, `ul aria-label="Bộ ảnh cụm sân"`, đúng 1 `<h1`; **không** có `role="dialog"`, `data-lightbox`; số `<img` = số ảnh; JSON-LD (tên, địa chỉ, ảnh), `title`, Open Graph không đổi; `/sitemap.xml` giữ nguyên | `VL` | Pass (CI) |
| TC-1492 | U | [TC] BR-04 | Quét `venues/[slug]/page.tsx` | Vẫn Server Component, `revalidate = 300`, không `headers()` / `cookies()`; không `"use client"` | `LI` (hoặc test tĩnh `page` có sẵn) | Pass |
| TC-1493 | T | [TC] BR-02 | `cd web && npm run build && npx next start -p 5602` (API + seed chạy), `npm run size` trên `main` và trên branch; `git diff main -- web/package.json` | JS ban đầu `/venues/nha-thi-dau-binh-minh` tăng ≤ **3 KB** gzip; không `dependencies` mới | Thủ công (script `web/scripts/chunk-sizes.mjs`) | Thủ công: FE-10 đã đo +372 B (≤ 3 KB, đạt), chờ chủ dự án xác nhận |
| TC-1494 | T | [TC] BR-02 | `npm run size` với marker "Ảnh trước" (phần riêng) và `focusScope.autoFocusOnMount` (Radix Dialog); DevTools Network lọc JS, bấm ảnh lần đầu (nguội) | Phần riêng khung xem ≤ **8,5 KB** gzip; Radix Dialog ghi riêng (chunk dùng chung với khung chat); tổng "nguội" ≤ **19 KB**; ghi vào `docs/lighthouse.md` mục `venue-lightbox` | Thủ công | Thủ công: FE-10 đã đo riêng 7,9 KB (≤ 8 KB), tổng nguội 18,5 KB (≤ 19 KB), đạt; chờ chủ dự án xác nhận |
| TC-1495 | T | [TC] AC-05.4 | Lighthouse **production** sau merge, Mobile, trung vị 3 lần, `/venues/nha-thi-dau-binh-minh`: mặc định + Noel `SITE_FX`, Sáng + Tối | Performance, Accessibility, Best Practices, SEO đều ≥ 90; dưới 90 → mở bugfix | Thủ công – sau merge | Thủ công: chưa chạy |
| TC-1496 | U | [TC] hồi quy | Chạy toàn bộ test web có sẵn liên quan | `venue-photos.test.tsx` (5 test cũ **không sửa**), `venue-info.test.tsx`, `season-slots.test.tsx`, `venue-media-field.test.tsx` pass; E2E `media-upload*.spec.ts`, `guided-tours.spec.ts` pass; `npm run lint`, `typecheck`, `build`, `npm test` ở `web/` sạch; không `any` | `VP` và các file trên | Pass (lint, typecheck, vitest); `build` và E2E `media-upload*`, `guided-tours` chờ CI |

### 7. Thủ công (nghiệm thu: điện thoại thật, trình đọc màn hình)

| Mã | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-1497 | T | [TC] AC-03.1, AC-03.4 | Android Chrome và iOS Safari thật: mở ảnh, chụm hai ngón, chạm hai lần, kéo, vuốt | Chụm phóng quanh điểm chụm tới 3x; trang không bị phóng, không cuộn phía sau; vuốt ở 1x chuyển ảnh, ở > 1x chỉ di chuyển; mượt, không giật (Playwright không giả được pinch thật) | Thủ công | Thủ công: chưa chạy |
| TC-1498 | T | [TC] AC-04.1 | Android thật: mở khung, bấm nút Back; mở lại, đóng bằng X rồi Back | Back đóng khung, ở lại trang chi tiết đúng vị trí cuộn; sau khi đóng bằng X, Back kế tiếp đi trang trước (không còn mục thừa); thử tải lại khi đang mở: khung đóng, Back kế tiếp không đổi gì (TQ-3, chấp nhận) | Thủ công | Thủ công: chưa chạy |
| TC-1499 | T | [TC] AC-04.3, BR-06, QB-3 | TalkBack / VoiceOver (điện thoại) và NVDA hoặc VoiceOver (máy tính): bấm nút ảnh, chuyển ảnh, đóng | Nút đọc "Xem ảnh lớn: …"; mở khung đọc tên "Ảnh cụm sân …" và "Ảnh X trên Y: …" **một lần**, đổi ảnh đọc đúng một lần; ảnh phía sau không đọc được (aria-hidden); đóng lại focus về nút ảnh | Thủ công | Thủ công: chưa chạy |
| TC-1500 | T | [B] AC-02.5, QB-4 | Điện thoại thật: xoay ngang, xoay dọc; 375px và 360px | Ảnh vừa khung, giữ ảnh đang xem, không cuộn ngang, nút ≥ 44px dễ bấm một tay | Thủ công | Thủ công: chưa chạy |
| TC-1501 | T | [B] Q1, BR-01 | Màn hình DPR 3: phóng 3x ảnh thư viện và ảnh tải lên | Ảnh vẫn chấp nhận được (không vỡ rõ) ở 3x | Thủ công | Thủ công: chưa chạy |
| TC-1502 | T | [B] AC-03.4, AC-05.4, QB-2 | Máy tính có thanh cuộn + touchpad: pinch touchpad (Ctrl + lăn), mở khung | Trang không bị phóng; trang phía sau không xê dịch khi khoá cuộn; nếu nút chat nhích bằng bề rộng thanh cuộn thì ghi nhận để chủ dự án quyết định (bugfix riêng, design mục 7) | Thủ công | Thủ công: chưa chạy |
| TC-1503 | T | [TC] AC-05.2 | Mắt thường ở 4 tổ hợp (Mặc định / Noel `SITE_FX` × Sáng / Tối), điện thoại và máy tính | Khung xem đen, không trang trí Noel, đủ tương phản; ảnh bìa với mũ + nút phóng to nhìn gọn, không vướng nhau | Thủ công | Thủ công: chưa chạy |

## Thống kê

| Nhóm | Số TC |
| --- | --- |
| Thành công `[TC]` | 77 |
| Lỗi `[L]` | 3 |
| Biên `[B]` | 27 |
| Bảo mật / truy cập `[BM]` | 3 |
| **Tổng** | **110** (TC-1394 … TC-1503) |

Theo loại: Unit 62 · E2E 38 (chỉ chạy trên CI) · Thủ công 10.

## Bug

Chưa có bug ở phần chạy được (Unit Pass hết). Hai điểm lệch design đã được chủ dự án chấp nhận (2026-12-18), không tính là bug: (1) thứ tự Tab trong khung xem như TC-1454; (2) bấm chỗ trống ở dải trên / dải dưới cũng đóng khung như bấm nền (chỉ ở 1x).

Đã sửa trong spec E2E (lỗi của test, không phải của code, tránh fail trên CI):
- `venue-lightbox.spec.ts` TC-1471: sau `goForward()` trình duyệt đứng ở mục lịch sử cũ còn `state.sfcLightbox` (TQ-3), nên Esc sau đó lùi về mục này và `history.state.sfcLightbox` khác `undefined`. Thêm `goBack()` về mục gốc trước khi kiểm Esc.
- `venue-lightbox.spec.ts` TC-1470 và `venue-lightbox.mobile.spec.ts` TC-1449: đo `scrollY` sau khi mở khung (Playwright có thể cuộn nút vào khung nhìn lúc bấm, không phải lỗi của khung xem).
- `venue-lightbox-support.ts`: pointer giả (`pointerDown/Move/Up`) gửi vào khung ảnh đang xem thay vì dialog, vì chạm đơn ngoài khung ảnh ở 1x bị coi là bấm nền và đóng sau 300ms; chạm đúp chậm trên CI sẽ làm khung tự đóng.

## Câu hỏi cho BA

- [x] **QB-1 (AC-04.1: bấm nền khi đang phóng to).** AC chỉ nói "bấm vào vùng nền tối ngoài ảnh" đóng khung; design 4.4 ghi chỉ **đóng ở 1x**, tap nền khi > 1x không đóng. Test (dòng có "QB-1" ở mục 4) kiểm theo design. Xác nhận đúng ý, hay bấm nền luôn đóng? **Đã chốt 2026-12-16: chỉ đóng ở 1x.**
- [x] **QB-2 (AC-05.4 "CLS = 0" với nút chat khi khoá cuộn).** Design 7 cho phép phần tử `fixed` (nút chat) nhích bằng bề rộng thanh cuộn vì nằm dưới lớp đen 95%. Test E2E (dòng "QB-2" mục 6) chỉ đo nội dung trong luồng (`h1`, `[data-cover]`) lệch ≤ 0,5px. Xác nhận chấp nhận, hay yêu cầu cả nút chat không nhích? **Đã chốt 2026-12-16: chấp nhận, nút chat được nhích.**
- [x] **QB-3 (AC-04.3 "đọc đúng một lần").** Tự động chỉ đếm số lần nội dung vùng `aria-live` được đặt và cấu trúc; việc trình đọc màn hình đọc thật ra mấy lần chỉ kiểm tay (dòng "QB-3" mục 4 và 7). Xác nhận chấp nhận cách kiểm này. **Đã chốt 2026-12-16: chấp nhận, kiểm tay sau merge.**
- [x] **QB-4 (AC-02.5 vị trí nút trái / phải ở 375px).** AC ghi "hai bên mép (hoặc dưới ảnh)"; design chọn dải dưới (footer) ở < 640px, hai mép ở ≥ 640px. Test chấp nhận cả hai miễn nút ≥ 44px, không che ảnh, không cuộn ngang. **Đã chốt 2026-12-16: dải dưới ở < 640px.**
- [x] **QB-5 (AC-05.2 toast).** Trang công khai không có API toàn cục để gây toast trong E2E, nên chỉ kiểm computed style `visibility` của `[data-sonner-toaster]` + luật CSS. Chấp nhận, hay cần kiểm toast thật bằng tay? **Đã chốt 2026-12-16: chấp nhận, thêm thử tay khi nghiệm thu.**
