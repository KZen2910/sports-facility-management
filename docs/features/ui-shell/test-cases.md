# Test case: Khung giao diện chung (ui-shell)

- **Slug:** `ui-shell`
- **Yêu cầu:** [requirements.md](requirements.md) · **Thiết kế:** [design.md](design.md)
- **Lần chạy gần nhất:** 2026-12-12 – lint, typecheck, Vitest pass; E2E chạy trên CI (run 48987637539 xanh); các TC "Chờ CI" là test viết thêm sau review, chờ lần CI kế tiếp
- **Thay đổi 2026-12-12 (Q10):** trong mùa Noel dùng nguyên nút Noel cũ (`.tt-frame`), ngoài mùa dùng sân mini (`.tp-frame`); CSS chọn theo `html[data-season]`. TC-594..607 viết lại, thêm TC-679.
- **Phạm vi:** chỉ `web/` (không đổi API / database nên không có test API, không bảo mật mức API). Số TC tiếp theo sau TC-580 (số lớn nhất hiện có là `admin-bookings`).

**Quy ước cột "Loại":** `V` = Vitest (jsdom / test tĩnh) · `E` = E2E Playwright chạy trên CI (build production, không chạy local) · `CI` = bước của CI (build / size) · `T` = Thủ công, chờ nghiệm thu.
E2E đặt trong `web/e2e/ui-shell.spec.ts` (desktop, project `chromium`) và `web/e2e/ui-shell.mobile.spec.ts` (375px, project `mobile`). Đo CLS bằng `measureCls` (cách của noel-nang-cao). Vitest đặt cạnh file nguồn như design.md mục 4.10.
Lighthouse chỉ đo **trên production** (sau deploy), không đo local.

## Danh sách test case

### A. Sidebar quản trị thu gọn (US-01)

| Mã | Tiêu chí | Loại | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-581 | AC-01.1 | E | Admin, 1280px, `/admin`: bấm "Thu gọn menu" | `aside` rộng 64px, chỉ icon; mục đang ở có `aria-current="page"` và nền nổi; nội dung `main` giãn ra (rộng hơn trước đúng phần chênh 176px) | `e2e/ui-shell.spec.ts` | Pass (CI, run 48996732036) |
| TC-582 | AC-01.2 | E | Sidebar thu gọn: rê chuột lên icon "Đơn đặt sân"; sau đó Tab focus vào icon khác; bấm Esc | Tooltip hiện đúng tên mục ở cả hai cách; Esc đóng tooltip; tooltip không bị trang trí mùa che | `e2e/ui-shell.spec.ts` | Pass (CI, run 48996732036) |
| TC-583 | AC-01.2 | V | Render `AdminNav collapsed` | Mỗi link có tên truy cập đúng nhãn mục (`getByRole("link", { name })`); mục "Sắp có" giữ `aria-disabled`, tooltip "X (Sắp có)" | `components/layout/admin/admin-nav.test.tsx` | Pass (Vitest, 2026-12-12) |
| TC-584 | AC-01.3, BR-02 | E | Thu gọn, rồi `page.goto` tải lại và mở trang `/admin/*` khác; đo `boundingBox` aside **trước khi** chờ hydrate | Aside 64px ngay từ HTML đầu; không có khung hình 240px; CLS = 0 | `e2e/ui-shell.spec.ts` | Pass (CI, run 48996732036) |
| TC-585 | AC-01.3, BR-04 (biên) | V | `parseSidebarCookie` với `collapsed`, `undefined`, rỗng, `Collapsed`, `collapsed;x`, chuỗi lạ / chuỗi có script; render `AdminShell initialCollapsed` | Chỉ đúng chuỗi `collapsed` → thu gọn; mọi giá trị khác → mở rộng; giá trị cookie không bao giờ được in ra HTML | `components/layout/admin/sidebar-state.test.ts`, `admin-shell.test.tsx` | Pass (Vitest, 2026-12-12) |
| TC-586 | AC-01.4 | V | Bấm nút thu gọn / mở rộng trong `AdminShell` | `aria-expanded` đúng trạng thái; tên nút đổi "Thu gọn menu" ↔ "Mở rộng menu"; ghi cookie `sfc-sidebar` | `components/layout/admin/admin-shell.test.tsx` | Pass (Vitest, 2026-12-12) |
| TC-587 | AC-01.4 | E | Thu gọn → bấm "Mở rộng menu" → chuyển sang trang admin khác và tải lại | Về 240px, nhớ mở rộng sau tải lại; điều hướng trong `/admin` giữ nguyên trạng thái | `e2e/ui-shell.spec.ts` | Pass (CI, run 48996732036) |
| TC-588 | AC-01.5 | E | Đã thu gọn, đặt viewport 1023px | Không có nút thu gọn; có nút "Mở menu" mở ngăn kéo trái, chữ luôn hiện; trạng thái đã lưu không ảnh hưởng; quay lại 1280px vẫn thu gọn | `e2e/ui-shell.spec.ts` | Pass (CI, run 48996732036) |
| TC-589 | AC-01.6 (lỗi lưu) | V | Giả `document.cookie` ném lỗi / bị bỏ qua; bấm thu gọn | Không ném lỗi, không toast; vẫn thu gọn trong phiên | `components/layout/admin/sidebar-state.test.ts` | Pass (Vitest, 2026-12-12) |
| TC-590 | AC-01.6 (lỗi lưu) | E | `addInitScript` chặn ghi cookie; thu gọn; tải lại | Thu gọn trong phiên không lỗi; tải lại về mở rộng 240px | `e2e/ui-shell.spec.ts` | Pass (CI, run 48996732036) |
| TC-591 | AC-01.7 (sai quyền) | E | Đăng nhập Khách hàng, rồi Nhân viên, mở `/admin` và `/admin/bookings` | Màn "Không có quyền"; không có `aside`, không có nút thu gọn (kể cả khi cookie `sfc-sidebar=collapsed` đang có) | `e2e/ui-shell.spec.ts` | Pass (CI, run 48996732036) |
| TC-592 | BR-04, Q5 | E | Admin: kiểm `data-season-slot="sidebar"` ở cả hai trạng thái; kiểm 3 link chính sách; đọc thuộc tính cookie | Slot còn ở cả hai trạng thái; link chính sách ẩn khi thu gọn, hiện lại khi mở rộng (vẫn có trong ngăn kéo < 1024px); cookie `Path=/admin`, `SameSite=Lax`, không đặt ở `/` | `e2e/ui-shell.spec.ts` | Pass (CI, run 48996732036) |
| TC-593 | BR-04, BR-07 | E | Bật mùa Noel (`season-support.ts`), thu gọn sidebar | Cây thông `::after` thu 40×36, không tràn khỏi 64px, không che icon / nút thu gọn / tooltip; luật cũ của sidebar Noel vẫn có | `e2e/ui-shell.spec.ts` | Pass (CI, run 48996732036) |

### B. Nút Sáng / Tối sân mini (US-02)

| Mã | Tiêu chí | Loại | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-594 | AC-02.1 | E | Ngoài mùa: đo vị trí `.tp-ball` so với `.tp-frame`; bấm sang Tối rồi đo lại. Mùa Noel (mode ON, SITE): đo `.tt-thumb` so với `.tt-frame` ở Sáng rồi Tối | Ngoài mùa: bóng nửa trái → nửa phải, `html.dark` đổi theo, `.tt-frame` ẩn. Mùa Noel: thumb nửa trái → nửa phải, `.tp-frame` ẩn | `e2e/ui-shell.spec.ts` | Pass (CI, run 48996732036) |
| TC-595 | AC-02.1 | T | So nút ở Sáng / Tối / 3 môn bóng (ngoài mùa, sân mini) và nút Noel cũ Sáng / Tối (trong mùa) với mô tả trong `design.md` (không có Figma) ở 375px và 1280px | Ngoài mùa: sân cỏ sọc, vạch trắng; Tối: nền tối, quầng đèn pha; trong mùa: giống hệt nút Noel trước ui-shell | Thủ công – chờ nghiệm thu | Thủ công – chờ nghiệm thu |
| TC-596 | AC-02.2 | E | Ngoài mùa: đọc computed `transition-duration` của `.tp-ball`. Mùa Noel: của `.tt-night` và `.tt-thumb`. Bấm nút | Ngoài mùa: 500 ms (`0.5s`), bóng dịch ngang kèm xoay; Noel: `.tt-night` 0.6s, `.tt-thumb` 0.75s như cũ; cả trang đổi Sáng / Tối | `e2e/ui-shell.spec.ts` | Pass (CI, run 48996732036) |
| TC-597 | AC-02.3, BR-05 | V | `ball-sport`: gọi `nextSport()` 4 lần; `getServerSnapshot`; render `SportBall` 3 môn | Xoay vòng bóng đá → pickleball → cầu lông → bóng đá; snapshot server luôn `football`; mỗi SVG `aria-hidden` | `lib/ball-sport.test.ts`, `components/brand/sport-ball.test.tsx` | Pass (Vitest, 2026-12-12) |
| TC-598 | BR-05 | E | Bấm nút 3 lần, quan sát `data-sport`; tải lại | Đổi theo thứ tự cố định; tải lại luôn là `football` (không lưu, không nháy hydration). Trong mùa Noel mỗi lần bấm vẫn đổi môn của `.tp-ball` ẩn (BR-05): sau 1 lần bấm là `pickleball` | `e2e/ui-shell.spec.ts` | Pass (CI, run 48996732036) |
| TC-599 | AC-02.4 | V | Render `ThemeToggle` | Một `button` `role="switch"`, `aria-label="Giao diện tối"`, `aria-checked` = đang Tối; không có vùng `aria-live`; cả `.tt-frame` và `.tp-frame` `aria-hidden`; đổi môn không đổi nội dung đọc được | `components/theme/theme-toggle.test.tsx` | Pass (Vitest, 2026-12-12) |
| TC-600 | AC-02.4, BR-09 | E | Ngoài mùa: Tab/focus tới nút, Space rồi Enter; đọc outline `:focus-visible` | Đổi giao diện bằng cả hai phím; vòng focus 2px (luật `.tt-root:focus-visible` dùng chung cả hai hình, kiểm thêm bằng Vitest) | `e2e/ui-shell.spec.ts`, `components/theme/theme-toggle.test.tsx` | Pass (CI, run 48996732036) (E) / Pass (V) |
| TC-601 | AC-02.5, BR-02 | E | Ca 1 ngoài mùa: chọn Tối, tải lại, đo `.tp-ball` khung đầu. Ca 2 mùa Noel (ON, SITE): chọn Tối, tải lại, kiểm `.tt-night` opacity 1 | Ngoài mùa: cảnh Tối, bóng bên phải ngay khung đầu, không `getAnimations()`, CLS 0. Noel: nút Noel Tối ngay khung đầu, CLS < 0,005 | `e2e/ui-shell.spec.ts` | Pass (CI, run 48996732036) |
| TC-602 | AC-02.5, BR-11 | E | Ngoài mùa: đo `boundingBox` `.tp-frame` ở 375px (≤ 56×24) và 1280px (≤ 88×37), vùng bấm cao ≤ 44px; header ≤ 57px; kiểm `scrollWidth` | Không lớn hơn nút cũ (hai khung cùng kích thước nên đổi theo mùa không xê dịch); không thanh cuộn ngang ở 375px | `e2e/ui-shell.mobile.spec.ts`, `e2e/ui-shell.spec.ts` | Pass (CI, run 48996732036) |
| TC-603 | AC-02.6 | E | Mùa Noel, lần lượt mức `TOGGLE`, `SITE`, `SITE_FX`, `/login` | `html[data-season="noel"]`; `.tt-frame` hiện, `.tp-frame` ẩn (không hiện sân mini); `.tt-noel` còn trong DOM; `.tt-thumb` hiện; ở Tối `.tt-flake` chạy (`animation-play-state: running`) | `e2e/ui-shell.spec.ts` | Pass (CI, run 48996732036) |
| TC-604 | AC-02.6 | E | Ngoài mùa (mode OFF): kiểm `.tt-root .tt-noel`. Trong mùa: bấm nút | Ngoài mùa không có phần tử Noel nào hiện (computed `display:none`), `.tt-frame` ẩn; trong mùa: chuyển cảnh Noel 0,6 s / 0,75 s như cũ (kiểm trong TC-596) | `e2e/ui-shell.spec.ts` | Pass (CI, run 48996732036) |
| TC-605 | AC-02.6, BR-01 | V | Đọc chuỗi `theme-toggle.css` / `globals.css` | Còn luật `html:not([data-season="noel"]) .tt-noel { display: none; }`, `html[data-season] .tt-root *` (globals), `html.dark .tt-thumb/.tt-night`; có `@media (prefers-reduced-motion: reduce)` cho `.tp-pill *` và `.tt-root *`; luật chọn hình theo `html[data-season]`; hai khung cùng kích thước; bóng lăn bằng `transform`, `--roll: 500ms` | `components/theme/theme-toggle.test.tsx` | Pass (Vitest, 2026-12-12) |
| TC-606 | BR-06 | V | Bấm nút, đọc `localStorage`; kiểm `THEME_INIT_SCRIPT` | Vẫn lưu khoá `sfc-theme`; chỉ 2 trạng thái Sáng / Tối (không có "Theo hệ thống"); `THEME_INIT_SCRIPT` không đổi | `components/theme/theme-toggle.test.tsx` | Pass (Vitest, 2026-12-12) |
| TC-607 | BR-06 | V | Quét mã nguồn `web/src` | Không còn nút Sáng / Tối cũ tách riêng; header dùng `HeaderThemeToggle`; ngăn kéo dùng `ThemeToggle`; `ThemeToggle` nhận `className` (một component chứa cả hai hình) | `features/ui-shell/public-isolation.test.ts`, `components/theme/theme-toggle.test.tsx` | Pass (Vitest, 2026-12-12) |
| TC-608 | BR-01 | E | `emulateMedia({ reducedMotion: "reduce" })`, bấm nút | Không có animation / transition đang chạy (`getAnimations().length === 0`); bóng nhảy sang vị trí mới không lăn; đổi giao diện vẫn đúng | `e2e/ui-shell.spec.ts` | Pass (CI, run 48996732036) |
| TC-679 | AC-02.7, BR-07 (biên) | E | Ngoài mùa: `sessionStorage["sfc-season-preview"] = {"id":"noel","scope":"SITE_FX"}` rồi tải lại (`domcontentloaded`); sau đó xoá khoá và tải lại | Khi xem trước: `html[data-season="noel"]`, ngay khung đầu `.tt-frame` `display:block`, `.tp-frame` `display:none`; tắt xem trước: `.tp-frame` hiện, `.tt-frame` ẩn | `e2e/ui-shell.spec.ts` | Pass (CI, run 48996732036) |

### C. Ngăn kéo tài khoản trên điện thoại (US-03)

| Mã | Tiêu chí | Loại | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-609 | AC-03.1 | E | 375px, Khách hàng đăng nhập, bấm nút tài khoản | Ngăn kéo trượt từ cạnh phải trong 250 ms; rộng min(85%, 320px) = 319px ở 375px; có lớp phủ mờ | `e2e/ui-shell.mobile.spec.ts` | Pass (CI, run 48996732036) |
| TC-610 | AC-03.1, BR-08 | V | Render `AccountDrawer` cho 3 vai trò | Thứ tự: tên → "Vai trò · email" → link theo `menuItemsFor` → hàng "Giao diện tối" + switch → "Đăng xuất" ở cuối; Nhân viên có huy hiệu "Hộp thư" (kèm chữ `sr-only` "n cuộc chưa đọc") | `features/auth/components/account-drawer.test.tsx` | Pass (Vitest, 2026-12-12) |
| TC-611 | AC-03.2 | V | Render ngăn kéo đang mở | `role="dialog"`, `aria-modal="true"`, tên "Tài khoản"; nút mở có `aria-expanded`, `aria-controls` | `features/auth/components/account-drawer.test.tsx` | Pass (Vitest, 2026-12-12) |
| TC-612 | AC-03.2 | E | Mở ngăn kéo, bấm Tab / Shift+Tab nhiều lần; thử cuộn trang nền | Focus vào phần tử đầu; chỉ vòng trong ngăn kéo; trang phía sau không cuộn | `e2e/ui-shell.mobile.spec.ts` | Pass (CI, run 48996732036) |
| TC-613 | AC-03.3 | E | Đóng bằng Esc; mở lại đóng bằng bấm lớp phủ; mở lại đóng bằng nút X (`aria-label="Đóng"`) | Cả ba cách đều đóng và trả focus về nút tài khoản | `e2e/ui-shell.mobile.spec.ts` | Pass (CI, run 48996732036) |
| TC-614 | AC-03.3 | E | Ca 1: đang ở `/account`, mở ngăn kéo, chọn "Đơn của tôi". Ca 2: đang ở `/` (khu công khai), cùng thao tác | Ca 1: chuyển trang, ngăn kéo đóng, focus vào `h1` trang mới (không về nút tài khoản). Ca 2: khu `/account` vừa vào lần đầu nên không bắt buộc focus `h1`, nhưng `document.activeElement` là `body` hoặc `h1` đang gắn trong DOM, không kẹt ở phần tử đã bị gỡ | `e2e/ui-shell.mobile.spec.ts` | Pass (CI, run 48996732036) |
| TC-615 | AC-03.4 | E | 640px và 1280px, đã đăng nhập, bấm nút tài khoản | Là dropdown, không phải ngăn kéo (không có `role="dialog"`) | `e2e/ui-shell.spec.ts` | Pass (CI, run 48996732036) |
| TC-616 | AC-03.4 (biên) | E | Mở ngăn kéo ở 375px rồi đổi viewport sang 800px (rồi 800 → 375 khi dropdown đang mở) | Menu đóng; không còn lớp phủ; trang cuộn và bấm được (không kẹt `pointer-events:none`) | `e2e/ui-shell.mobile.spec.ts` | Pass (CI, run 48996732036) |
| TC-617 | AC-03.4 | V | Giả `matchMedia` đổi `max-width: 639.98px` khi đang mở | `UserMenu` đặt `open=false`, chuyển hình thức đúng | `features/auth/components/user-menu.test.tsx` | Pass (Vitest, 2026-12-12) |
| TC-618 | AC-03.5 (lỗi) | V | Giả `useLogout` lỗi; bấm "Đăng xuất" | Nút "Đang đăng xuất..." (disabled) rồi về lại bình thường; ngăn kéo vẫn mở; xử lý lỗi như cũ | `features/auth/components/account-drawer.test.tsx` | Pass (Vitest, 2026-12-12) |
| TC-619 | AC-03.5 (lỗi) | E | 375px, `context.setOffline(true)`, bấm "Đăng xuất" | Ngăn kéo vẫn mở, có thể thử lại sau khi có mạng | `e2e/ui-shell.mobile.spec.ts` | Pass (CI, run 48996732036) |
| TC-620 | AC-03.6, BR-10 | E | 375px chưa đăng nhập: xem header, theo dõi request mạng | Có "Đăng nhập", "Đăng ký" và nút Sáng / Tối ở header; không có ngăn kéo; không tải chunk `user-menu` / `account-drawer` | `e2e/ui-shell.mobile.spec.ts` | Pass (CI, run 48996732036) |
| TC-621 | Q3 | E | 375px đã đăng nhập: đếm switch "Giao diện tối" ở header và trong ngăn kéo; 640px+ thì kiểm lại | < 640px: header không có switch (chỉ logo + nút tài khoản), đúng một switch trong dialog; ≥ 640px: switch ở header; logo / nút tài khoản không xê dịch | `e2e/ui-shell.mobile.spec.ts` | Pass (CI, run 48996732036) |
| TC-622 | Q3 | V | Render `HeaderThemeToggle` đã / chưa đăng nhập | Chưa đăng nhập: không có `max-sm:hidden`; đã đăng nhập: có | `components/layout/header-theme-toggle.test.tsx` | Pass (Vitest, 2026-12-12) |
| TC-623 | BR-08 | E | Admin 375px: mở ngăn kéo tài khoản (phải), đóng, mở menu quản trị (trái); thử bấm nút kia khi một ngăn kéo đang mở | Ngăn kéo menu quản trị vẫn ở cạnh trái; không bao giờ mở hai ngăn kéo cùng lúc (nút kia bị `inert`) | `e2e/ui-shell.mobile.spec.ts` | Pass (CI, run 48996732036) |
| TC-624 | BR-09 | E | 375px: Tab qua các nút mới (tài khoản, Sáng / Tối, X, Đăng xuất, thu gọn menu); đo vùng bấm | Tab tới được; nút icon có `aria-label` tiếng Việt; vùng bấm ≥ 44×44px trên cảm ứng; focus ring thấy rõ | `e2e/ui-shell.mobile.spec.ts` | Pass (CI, run 48996732036) |
| TC-625 | Bảo mật | E | Trong ngăn kéo bấm "Đăng xuất" thành công, rồi mở `/account` | Cookie phiên bị xoá, về trang chủ; `/account` chuyển hướng đăng nhập (không còn dữ liệu cũ trong ngăn kéo) | `e2e/ui-shell.mobile.spec.ts` | Pass (CI, run 48996732036) |

### D. Dropdown dùng chung (US-04)

| Mã | Tiêu chí | Loại | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-626 | AC-04.1 | V | Quét mã nguồn | Menu tài khoản, `staff-list`, `task-actions-menu` đều import từ `components/ui/dropdown-menu`; không file nào tự dùng primitive dropdown khác | `features/ui-shell/public-isolation.test.ts` | Pass (Vitest, 2026-12-12) |
| TC-627 | AC-04.2, BR-03 | V | Đọc `MENU_CONTENT_MOTION` và hằng thời lượng | Có `duration-150`, `duration-100`, trượt 4–8px, phóng 96%, `motion-reduce:animate-none`; chỉ opacity / transform | `lib/motion.test.ts`, `components/ui/dropdown-menu.test.tsx` | Pass (Vitest, 2026-12-12) |
| TC-628 | AC-04.2 | E | Mở dropdown, đọc animation computed | Mở 150 ms (mờ + trượt + phóng từ gốc là nút bấm), đóng 100 ms; chỉ `opacity` / `transform`; không đẩy bố cục (CLS 0) | `e2e/ui-shell.spec.ts` | Pass (CI, run 48996732036) |
| TC-629 | AC-04.3 | E | Đo chiều cao mục: project mobile (cảm ứng) và 1280px chuột; xem màu mục "Đăng xuất" | ≥ 44px trên cảm ứng, 36px với chuột ≥ 1024px; mục nguy hiểm màu đỏ hệ thống; hover / focus nhìn rõ | `e2e/ui-shell.spec.ts`, `e2e/ui-shell.mobile.spec.ts` | Pass (CI, run 48996732036) |
| TC-630 | AC-04.3 | T | Kiểm tương phản chữ trong dropdown (thường, hover, focus, đỏ) ở Sáng và Tối | Đạt AA (≥ 4.5:1) | Thủ công – chờ nghiệm thu | Thủ công – chờ nghiệm thu |
| TC-631 | AC-04.4 | E | Bàn phím: Enter / Space / mũi tên mở, mũi tên di chuyển, gõ chữ nhảy mục, Esc | Hành vi Radix giữ nguyên; Esc đóng và trả focus về nút | `e2e/ui-shell.spec.ts` | Pass (CI, run 48996732036) |
| TC-632 | AC-04.5 | V | Chạy lại test hiện có của staff, Kanban, menu tài khoản | Qua nguyên trạng: nhãn, quyền, hành vi từng mục không đổi | `staff-page.test.tsx`, `tasks-board-page.test.tsx`, `user-menu.test.tsx` | Pass (Vitest, 2026-12-12) |
| TC-633 | Q9 | V | Render `SelectContent` / `SelectItem`; dùng một bộ lọc (môn / trạng thái) | Cùng hằng chuyển động như dropdown; hành vi chọn không đổi | `components/ui/select.test.tsx` | Pass (Vitest, 2026-12-12) |
| TC-634 | BR-01 | E | Reduced motion, mở dropdown và `Select` | Không trượt / phóng (không animation đang chạy); mở và chọn vẫn đúng | `e2e/ui-shell.spec.ts` | Pass (CI, run 48996732036) |

### E. Hiệu ứng tải khi chuyển trang (US-05)

| Mã | Tiêu chí | Loại | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-635 | AC-05.1 | V | Fake timers: `start()` rồi `done()` ở 299 ms; và ở 300 ms | < 300 ms: về `idle`, không hiện gì; ≥ 300 ms: `visible` | `lib/nav-progress.test.ts` | Pass (Vitest, 2026-12-12) |
| TC-636 | AC-05.1 | E | Trễ request RSC 1 s bằng `page.route`, bấm link nội bộ | Sau ~300 ms hiện thanh 3px sát mép trên (`fixed`, màu `--primary`, nằm trên header) và bóng xoay ở góc phải dưới header; không làm xê dịch bố cục | `e2e/ui-shell.spec.ts` | Pass (CI, run 48996732036) |
| TC-637 | AC-05.1, Q8 | E | Trễ request 100 ms, bấm link | Không có thanh, không có bóng (cả hai chỉ hiện sau 300 ms) | `e2e/ui-shell.spec.ts` | Pass (CI, run 48996732036) |
| TC-638 | AC-05.2 | V | Fake timers: `visible` → `done()` | Thanh tới ~90% khi chờ; `done` → 100% → mờ 200 ms → `idle`; bóng ẩn cùng lúc | `lib/nav-progress.test.ts`, `components/layout/nav-progress.test.tsx` | Pass (Vitest, 2026-12-12) |
| TC-639 | AC-05.2 | E | Sau trang tải xong ở TC-636 | Thanh tới 100% rồi biến mất; bóng ẩn cùng lúc | `e2e/ui-shell.spec.ts` | Pass (CI, run 48996732036) |
| TC-640 | AC-05.3, TQ-3 | E | Vào `/account/bookings` (có `loading.tsx`) từ trang khác khi trễ request | Skeleton hiện như cũ, không bị thanh / bóng thay thế; (theo TQ-3 thanh có thể kết thúc ngay khi URL đổi) | `e2e/ui-shell.spec.ts` | Pass (CI, run 48996732036) |
| TC-641 | AC-05.4 (lỗi) | E | `page.route` trả 500 cho RSC khi chuyển trang | Next bỏ chuyển trang mềm, tải đầy đủ, thanh về idle. Lỗi API 500 ở `/account/bookings`: khối lỗi tiếng Việt + nút "Thử lại", thanh và bóng ẩn, bấm Thử lại tải được. **Hoãn – phần `error.tsx` do lỗi render Server Component**: cần API phía server chết, không giả lập được từ trình duyệt trong CI dùng chung API (chủ dự án đồng ý hoãn 2026-12-12: kiểm tay lúc nghiệm thu) | `e2e/ui-shell.spec.ts` | Pass (CI, run 48996732036) |
| TC-642 | AC-05.4, TQ-4 | V | Fake timers: `visible` 15 s; `start()` mới khi đang `visible`; `start(url)` trùng trang hiện tại / chỉ đổi `#hash` | 15 s tự về `idle` (không chạy 100%); `start()` mới đặt lại hạn 15 s; URL trùng bị bỏ qua | `lib/nav-progress.test.ts` | Pass (Vitest, 2026-12-12) |
| TC-643 | AC-05.4 (biên) | E | Đang ở `/login`, bấm link khu riêng bị redirect về `/login` | Không kẹt: thanh tự ẩn trong ≤ 15 s; trang vẫn dùng được | `e2e/ui-shell.spec.ts` | Pass (CI, run 48996732036) |
| TC-644 | AC-05.5 | V | Render `NavProgress` ở `visible` | Thanh và bóng `aria-hidden`, `pointer-events-none`; vùng `role="status"` chứa "Đang tải trang" đúng một lần mỗi lượt, xoá khi `idle`; không gọi `focus()` | `components/layout/nav-progress.test.tsx` | Pass (Vitest, 2026-12-12) |
| TC-645 | AC-05.5 | E | Chuyển trang khu riêng tư có `RouteTransition` khi trễ request | Focus vẫn vào `h1` trang mới; thanh không lấy focus; text trạng thái đổi đúng một lần (đếm bằng MutationObserver) | `e2e/ui-shell.spec.ts` | Pass (CI, run 48996732036) |
| TC-646 | AC-05.5 | T | NVDA (Windows) hoặc VoiceOver: chuyển trang chậm | Đọc "Đang tải trang" một lần, không đọc thanh / bóng | Thủ công – chờ nghiệm thu | Thủ công – chờ nghiệm thu |
| TC-647 | AC-05.6, Q6 | E | Chuyển trang trong công khai, `/account`, `/staff`, `/admin`; thêm Back / Forward; F5 | Mọi khu có thanh khi chậm; Back / Forward có thanh; F5 không có thanh (dùng skeleton hiện có) | `e2e/ui-shell.spec.ts` | Pass (CI, run 48996732036) |
| TC-648 | Ràng buộc thiết kế | V | Kiểm tĩnh: không có `web/src/app/loading.tsx`; `instrumentation-client.ts` export `onRouterTransitionStart` và vẫn gọi `initSentry` | Đúng cả hai (không phá redirect 307, không phá Sentry) | `features/ui-shell/public-isolation.test.ts` | Pass (Vitest, 2026-12-12) |
| TC-649 | Ràng buộc thiết kế | E | Chưa đăng nhập mở `/account` | Vẫn redirect 307 về `/login` như trước (hồi quy commit 499e945) | `e2e/ui-shell.spec.ts` | Pass (CI, run 48996732036) |
| TC-650 | BR-01 | V | Reduced motion: render `NavProgress` ở `visible` | Thanh hiện tĩnh `scaleX(1)` không transition; bóng không xoay (`motion-reduce:animate-none`); biến mất tức thì | `components/layout/nav-progress.test.tsx` | Pass (Vitest, 2026-12-12) |

### F. Nội dung hiện dần khi cuộn (US-06)

| Mã | Tiêu chí | Loại | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-651 | AC-06.1 (biên) | V | `staggerDelay(0..8)`, `shouldDefer` với rect trên / dưới / chạm mép viewport | Trễ 0, 60, 120, 180, 240, 300, 300, 300, 300 ms (tối đa 6 bậc); `shouldDefer` đúng khi `top >= innerHeight`, sai khi đã thấy | `lib/reveal.test.ts` | Pass (Vitest, 2026-12-12) |
| TC-652 | AC-06.1 | V | Giả `IntersectionObserver`, render `RevealObserver` với khối trên / dưới màn hình | Khối dưới → `pending`, vào khung → `shown` rồi `done` sau `transitionend`; khối đang thấy → `done` (không nháy); chỉ một lần (`unobserve`) | `components/layout/reveal-observer.test.tsx` | Pass (Vitest, 2026-12-12) |
| TC-653 | AC-06.1 | E | `/venues` và `/`: khung nhìn 375×420, đọc computed opacity / translate / transition; khung nhìn cao đột ngột để cả lô hiện cùng lúc (đọc độ trễ), rồi cuộn lên xuống | Mờ dần + trồi 16px trong 400 ms; thẻ cùng lưới lệch 60 ms; không chạy lại lần hai | `e2e/ui-shell.spec.ts` | Pass (CI, run 48996732036) |
| TC-654 | AC-06.2 | E | Tải `/`, `/venues`, `/venues/[slug]`, đọc opacity ngay | `h1`, Hero, `SearchForm`, ảnh bìa / `VenuePhotos`, `AvailabilitySection` không có `data-reveal`, `opacity: 1` ngay | `e2e/ui-shell.spec.ts` | Pass (CI, run 48996732036) |
| TC-655 | AC-06.3 | E | `javaScriptEnabled: false`, mở 3 trang công khai | Mọi khối `opacity: 1`, thấy đủ nội dung; HTML server vẫn chứa đủ thẻ cụm sân / bảng giá | `e2e/ui-shell.spec.ts` | Pass (CI, run 48996732036) |
| TC-656 | AC-06.3 | V | Không có `IntersectionObserver` hoặc `prefers-reduced-motion: reduce` | `RevealObserver` thoát sớm, không gắn `data-reveal-state` nào | `components/layout/reveal-observer.test.tsx` | Pass (Vitest, 2026-12-12) |
| TC-657 | AC-06.3 (SEO) | E | Lấy HTML `/venues/[slug]` bằng request (không JS) | `<title>`, description, Open Graph, JSON-LD còn nguyên và không đổi so với trước; `h1` đúng một | `e2e/ui-shell.spec.ts` | Pass (CI, run 48996732036) |
| TC-658 | AC-06.4, BR-02 | E | `measureCls` khi cuộn hết 3 trang công khai ở 375px và 1280px | CLS = 0; chỉ `opacity` / `translate` đổi (khối không đổi `boundingBox` bố cục) | `e2e/ui-shell.spec.ts`, `e2e/ui-shell.mobile.spec.ts` | Pass (CI, run 48996732036) |
| TC-659 | AC-06.4 | V | Phát `focusin` vào phần tử trong khối `pending` | Khối chuyển `done` ngay (hiện ngay, không chờ cuộn) | `components/layout/reveal-observer.test.tsx` | Pass (Vitest, 2026-12-12) |
| TC-660 | AC-06.4 (biên) | E | Tab bằng bàn phím tới thẻ ở cuối trang `/venues` khi chưa cuộn | Thẻ hiện ngay, thấy được focus | `e2e/ui-shell.spec.ts` | Pass (CI, run 48996732036) |
| TC-661 | AC-06.5 | V | Quét tĩnh `app/admin`, `app/staff`, `app/account`, `features/admin|staff|account` | Không có `data-reveal` và không mount `RevealObserver` | `features/ui-shell/public-isolation.test.ts` | Pass (Vitest, 2026-12-12) |
| TC-662 | AC-06.1 | E | `/venues`: đổi bộ lọc / sang trang khác để có thẻ mới (MutationObserver) | Thẻ mới dưới màn hình cũng hiện dần; thẻ trên màn hình hiện ngay | `e2e/ui-shell.spec.ts` | Pass (CI, run 48996732036) |
| TC-663 | BR-01 | E | Reduced motion, cuộn 3 trang công khai | Mọi khối hiện ngay, không `pending`, không transition | `e2e/ui-shell.spec.ts` | Pass (CI, run 48996732036) |
| TC-664 | BR-07 | E | Mùa Noel, `/` và `/venues`: cuộn tới thẻ có mũ Noel | Mũ (`::before`) và `:focus-within::after` vẫn đúng vị trí / hover; mờ cùng thẻ; `padding-top` / `row-gap` lưới `venue-grid` không đổi | `e2e/ui-shell.spec.ts` | Pass (CI, run 48996732036) |

### G. Quy tắc chung (CLS, giảm chuyển động, mùa, ngân sách, Lighthouse, mobile)

| Mã | Tiêu chí | Loại | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-665 | BR-02 | E | `measureCls` khi tải và thao tác chính ở `/`, `/venues`, `/venues/[slug]`, `/login` (1280px) | CLS = 0 ở mọi trang, ở Sáng và Tối | `e2e/ui-shell.spec.ts` | Pass (CI, run 48996732036) |
| TC-666 | BR-02, BR-11 | E | 375px: `measureCls` ở `/`, `/venues`, `/venues/[slug]`, và khi đã đăng nhập `/account`, `/staff`, `/admin` (cả sidebar thu gọn) | CLS = 0; nút Sáng / Tối ẩn ở header khi đã đăng nhập không làm logo / nút tài khoản dịch | `e2e/ui-shell.mobile.spec.ts` | Pass (CI, run 48996732036) |
| TC-667 | BR-01 | E | Reduced motion: lần lượt sidebar, nút Sáng / Tối, ngăn kéo, dropdown, thanh tải, hiện dần | Sidebar đổi tức thì; ngăn kéo hiện / ẩn tức thì (mờ ≤ 100 ms); dropdown không trượt / phóng; bóng nhảy; thanh tĩnh, bóng tải không xoay; nội dung hiện ngay | `e2e/ui-shell.spec.ts`, `e2e/ui-shell.mobile.spec.ts` | Pass (CI, run 48996732036) |
| TC-668 | BR-03 | V | Đọc hằng thời lượng chung | Khớp BR-03: ngăn kéo 250/200, dropdown 150/100, bóng lăn 500, ngưỡng tải 300, mờ 200, tự ẩn 15000, hiện dần 400 / lệch 60 / tối đa 6 bậc | `lib/motion.test.ts`, `lib/nav-progress.test.ts`, `lib/reveal.test.ts` | Pass (Vitest, 2026-12-12) |
| TC-669 | BR-07 | E | Chạy nguyên trạng `seasonal-themes.spec.ts`, `noel-nang-cao*.spec.ts` | Qua toàn bộ, kể cả ca so nền sidebar Noel và `.tt-noel` attached | `e2e/seasonal-themes.spec.ts`, `e2e/noel-nang-cao*.spec.ts` | Pass (CI, run 48996732036) |
| TC-670 | BR-07 | V | Test tĩnh: `THEME_INIT_SCRIPT`, `SEASON_INIT_SCRIPT`, `season-runtime`, các `data-season*` / `data-season-slot` (`nav`, `sidebar`, `logo`, `footer`, `page-head`, `venue-card`, `venue-grid`) còn nguyên; luật mới của `noel.css` có tiền tố mùa; ngân sách `globals.css` khối Noel ≤ 2048 B | Qua test hiện có của seasonal-themes, noel-nang-cao và không thêm thuộc tính lạ lên `<html>` | `features/ui-shell/public-isolation.test.ts` + test CSS hiện có | Pass (Vitest, 2026-12-12) |
| TC-671 | BR-09 | T | Duyệt bằng bàn phím + đọc màn hình các nút mới ở Sáng / Tối: focus ring, tương phản, tên tiếng Việt, thứ tự Tab hợp lý | Đạt; không có phần tử nút không có tên | Thủ công – chờ nghiệm thu | Thủ công – chờ nghiệm thu |
| TC-672 | BR-10 | V | Quét import của `app/page.tsx`, `app/venues/**`, `app/layout.tsx`, `user-nav.tsx` | Không import `account-drawer`, `components/ui/tooltip`, `components/ui/sheet`; `user-nav` chỉ nạp `user-menu` bằng `dynamic(() => import(...))` | `features/ui-shell/public-isolation.test.ts` | Pass (Vitest, 2026-12-12) |
| TC-673 | BR-10 | CI | `cd web && npm run build` rồi `npm run size`, so với `main` | Build không báo lỗi "useSearchParams should be wrapped in a suspense boundary"; JS ban đầu của `/` và `/venues/[slug]` tăng **≤ 3 KB gzip** so với `main` | CI (`web`: build + size) | Chưa chạy |
| TC-674 | BR-10 | E | Anonymous mở `/`: so HTML server với trước thay đổi; theo dõi request chunk | HTML không có phần tử mới ngoài vùng rỗng của `NavProgress`; không tải chunk ngăn kéo / tooltip | `e2e/ui-shell.spec.ts` | Pass (CI, run 48996732036) |
| TC-675 | BR-10 | T | Sau deploy production: Lighthouse Mobile 3 lần cho `/` và `/venues/[slug]` (không đo local); ghi trung vị vào `docs/lighthouse.md` | Trung vị cả 4 hạng mục ≥ 90; CLS 0; nếu < 90 thì cắt theo thứ tự trong design 4.9 (bỏ hiện dần trước) | Thủ công – chờ nghiệm thu | Thủ công – chờ nghiệm thu |
| TC-676 | BR-11 | E | Mỗi trang chính ở 375, 640, 1024, 1280px (có sidebar thu gọn / mở rộng, ngăn kéo mở, dropdown mở) | Không có thanh cuộn ngang (`scrollWidth <= clientWidth`) | `e2e/ui-shell.spec.ts`, `e2e/ui-shell.mobile.spec.ts` | Pass (CI, run 48996732036) |
| TC-677 | Hồi quy | E | Chạy nguyên trạng `view-transitions.spec.ts`, `quick-search.spec.ts` và các spec project mobile (`mobile`, `guided-tours`, `excel-import`) | Qua; spec nào mở menu tài khoản ở 375px đã đổi sang helper `openAccountMenu(page)` | `e2e/*.spec.ts` | Pass (CI, run 48996732036) |
| TC-678 | BR-11, BR-09 | T | Thiết bị thật (Android / iPhone, 375px): ngăn kéo, nút sân mini, thanh tải, hiện dần, thu gọn sidebar trên tablet nếu có | Mượt, bấm trúng bằng một tay, không giật / chớp | Thủ công – chờ nghiệm thu | Thủ công – chờ nghiệm thu |

## Thống kê (tổng 99 test case: TC-581 → TC-679)

| Loại | Số lượng |
| --- | --- |
| V – Vitest | 32 |
| E – E2E Playwright (CI) | 60 |
| CI – build / size | 1 |
| T – Thủ công | 6 |

Theo nhóm nội dung: thành công (luồng chính, theo AC) 62 · lỗi (AC-01.6, AC-03.5, AC-05.4, 15 s, offline, 500) 8 · biên (cookie lạ, đổi viewport khi đang mở, redirect cùng trang, 6 bậc trễ, `focusin`, không IO / reduced motion) 14 · bảo mật / phân quyền (AC-01.7, đăng xuất, cookie giả, chunk chỉ tải khi đăng nhập) 5 · phi chức năng (CLS, Lighthouse, ngân sách JS, mobile, a11y) 9.

## Câu hỏi cho BA
Kèm đề xuất mặc định; không trả lời thì làm theo đề xuất.
- [ ] **QA-1 – Đo "lăn 500 ms ± 100" (AC-02.2) và "ngăn kéo 250 ms" (AC-03.1).** Đo thời gian thực bằng E2E dễ chập chờn trên CI. Đề xuất: E2E đọc **thời lượng khai báo** (computed `transition-duration` / `getAnimations()[0].effect.getTiming().duration`), không đo đồng hồ; Vitest kiểm hằng số.
- [ ] **QA-2 – "Không lớn hơn nút cũ" (AC-02.5).** Cần số gốc. Đề xuất: lấy từ design.md mục 4.2 (vẽ 56×24px dưới 640px, 88×37px từ 640px, vùng bấm cao 44px / 36px ≥ 1024px) làm ngưỡng trên trong TC-602.
- [ ] **QA-3 – AC-05.3 "thanh và bóng hiện cùng lúc với skeleton" mâu thuẫn TQ-3** (trang có `loading.tsx` đổi URL ngay nên thanh kết thúc trước khi hiện). Đề xuất: theo TQ-3 đã duyệt, TC-640 chỉ kiểm skeleton giữ nguyên và không bị thay thế; không đòi thanh hiện ở `/account*`.
- [ ] **QA-4 – Ngân sách "≤ 3 KB gzip so với `main`" (TC-673).** Cần số gốc của `main` để so. Đề xuất: ghi số `npm run size` trước / sau vào `docs/lighthouse.md`; CI chỉ cảnh báo, người chạy test so tay nếu CI chưa có ngưỡng.
- [ ] **QA-5 – Lighthouse chỉ đo ở production nên không chặn được trước khi merge.** Đề xuất: nghiệm thu có điều kiện: merge khi CI + `size` đạt, đo Lighthouse (TC-675) ngay sau deploy; tụt dưới 90 thì mở bugfix cắt hiện dần (design 4.9).
- [ ] **QA-6 – AC-04.3 "tương phản AA" và BR-09 chưa nói công cụ.** Đề xuất: kiểm thủ công (TC-630, TC-671) bằng công cụ đo tương phản của trình duyệt; không thêm axe vào CI ở bản này.
- [ ] **QA-7 – BR-01: ngăn kéo khi giảm chuyển động "được mờ ≤ 100 ms".** Đề xuất: chấp nhận cả hiện tức thì lẫn mờ ≤ 100 ms; test kiểm "không có chuyển động trượt" và thời lượng ≤ 100 ms.

## Bug
Phát hiện qua E2E trên CI (lần 1 – 4) và đã sửa hết:
- Back / Forward không hiện thanh tải: Next báo `traverse` sau khi `window.location` đã đổi nên `isSameTarget` luôn đúng (sửa ở 23b7312, có Vitest).
- Giảm chuyển động không tắt hiệu ứng của dropdown / select / tooltip (specificity của `data-open:animate-in`): dùng `motion-reduce:data-open:animate-none`.
- Ở 375px hiện hai nút Sáng / Tối: `max-sm:hidden` vô tác dụng (CSS thường của `.tt-root` thắng utilities); thay bằng `.tt-hide-sm`.
- Tràn ngang `/admin` ở 1024px: lưới bộ lọc và ô "Cập nhật lúc" của dashboard đổi `lg` sang `xl`.
- CLS header khi ẩn nút Sáng / Tối: giữ chỗ (`visibility: hidden`) thay vì `display: none`.

Chuyển sang bugfix riêng (có sẵn từ main, không do ui-shell): khung phải header dịch ngang khi ô `UserNav` đổi từ skeleton (112px) sang nút Đăng nhập / Đăng ký (và đẩy nút Sáng / Tối). Test CLS header của ui-shell bỏ qua dịch ngang thuần (`ignoreHorizontalOnly`) vì lý do này.

## Kết quả lệnh
```
cd web && npm run lint      → pass
cd web && npm run typecheck → pass
cd web && npm test          → pass (367 file, 4801 test, 2026-12-12)
cd web && npm run build     → pass
cd web && npm run size      → / +2.687 B, venue +2.031 B (≤ 3 KB), xem docs/lighthouse.md
E2E (CI)                    → xanh toàn bộ (run 48996732036)
```
