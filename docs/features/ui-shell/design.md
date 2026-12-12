# Thiết kế: Khung giao diện chung (ui-shell)

> **Thay đổi 2026-12-12 (chủ dự án, Q10):** giữ nguyên nút Sáng / Tối Noel cũ (markup + lớp `tt-*` của commit trước `3d1318c`) khi `<html>` có `data-season`; nút sân mini chỉ cho giao diện mặc định, đổi tiền tố lớp sang `tp-*`, bỏ phần Noel (`tt-deco` / `tt-noel` trên sân). Chọn nút bằng CSS theo `html[data-season]` (gắn trước lần vẽ đầu), CLS = 0. Sửa: mục 1 (ý 2), 4.0, 4.2, 4.7, 4.8, 4.9, 4.10, FE-3, chiến lược test.

- **Slug:** `ui-shell`
- **Trạng thái:** Đã duyệt (2026-12-12, đồng ý mọi đề xuất TQ-1..6; không vẽ Figma, FE-3 làm thẳng theo mục nút sân mini)
- **Yêu cầu:** [requirements.md](requirements.md) (thiết kế theo **đề xuất mặc định** của Q1–Q12; chỗ phụ thuộc câu trả lời ghi `[Qn]`)
- **Google Doc:** không dùng
- **Giao diện:** [ui-design.md](ui-design.md) (chỉ nút sân mini + ngăn kéo tài khoản 375px, theo Q12)
- **Quyết định kiến trúc:** [ADR-0027](../../adr/0027-hieu-ung-khung-chung-o-trang-cong-khai-va-ngan-sach-js.md) (Đề xuất)

## 1. Tóm tắt giải pháp

Chỉ sửa `web/`. Sáu mảnh, mỗi mảnh tự đứng được và có đường lui khi không có JavaScript:

1. **Sidebar `/admin` thu gọn** 240 ↔ 64px. Trạng thái lưu trong **cookie `sfc-sidebar`** (không phải localStorage + script `<head>`): khu `/admin` đã `force-dynamic` nên server đọc cookie và render đúng bề rộng ngay trong HTML → không nháy, CLS 0, **không thêm byte nào cho trang công khai** (mục 4.1, TQ-2).
2. **Nút Sáng / Tối "sân mini"** thêm vào bên trong `ThemeToggle` (giữ tên, `role="switch"`, lớp `tt-root`) **cạnh** hình nút Noel cũ giữ nguyên; CSS chọn hình theo `html[data-season]`: có mùa → hình Noel cũ, không có → sân mini (Q10, 2026-12-12). Vị trí bóng và cảnh ngày / đêm theo lớp `html.dark` mà `THEME_INIT_SCRIPT` đã gắn trước lần vẽ đầu → không cần script mới. Môn bóng là một kho nhỏ dùng chung với bóng của thanh tải.
3. **Dropdown dùng chung** = `components/ui/dropdown-menu.tsx` + `select.tsx` (Radix, sẵn có), chỉ đổi lớp CSS (thời lượng, độ trượt, phóng 96%, chiều cao mục) ở **một chỗ**.
4. **Ngăn kéo tài khoản** (< 640px) = `Sheet` (Radix Dialog) cạnh phải, nằm trong chunk `user-menu` đã tải lười → khách chưa đăng nhập không tải thêm gì.
5. **Thanh tải chuyển trang** bắt đầu từ hook `onRouterTransitionStart` của `instrumentation-client.ts` (Next 16), kết thúc khi `usePathname` / `useSearchParams` đổi. **Không** đặt `loading.tsx` ở gốc `app/`.
6. **Hiện dần khi cuộn** = thuộc tính `data-reveal` trong HTML server + một bộ quan sát nhỏ chỉ **ẩn những khối đang ở dưới màn hình sau khi hydrate**. Không JS / không IntersectionObserver / giảm chuyển động → không ẩn gì cả.

Không thêm thư viện hiệu ứng. Thêm một primitive Radix có sẵn trong gói `radix-ui` (Tooltip, chỉ dùng ở `/admin`).

## 2. API

**Không thay đổi.** Không endpoint mới, không đổi endpoint cũ, không cập nhật Postman. Ngăn kéo tài khoản dùng lại `GET /api/auth/me` (`useMe`) và `POST /api/auth/logout` (`useLogout`) như `UserMenu` hiện nay.

## 3. Database

**Không thay đổi.** Không migration, không ERD. Trạng thái sidebar lưu ở trình duyệt (cookie), không theo tài khoản (BR-04).

## 4. Frontend

### 4.0 Bảng màn hình

| Màn hình / khung | Đường dẫn | Server / Client | API dùng | Figma | Ghi chú |
| --- | --- | --- | --- | --- | --- |
| Header chung (nút sân mini, nút tài khoản) | mọi trang | `SiteHeader` server, nút là client | `GET /api/auth/me` (sẵn có) | ~~Có~~ Không (Q12) – nút sân mini (Sáng, Tối, 3 môn bóng; trong mùa dùng nút Noel cũ, không vẽ lại); header nằm trên **Trang chủ `/` (màn hình chính)** | Không đổi HTML ngoài nút; `h-14` cố định |
| Ngăn kéo tài khoản 375px | mọi trang, đã đăng nhập, < 640px | Client (chunk lười) | `me`, `logout` (sẵn có) | **Có** – khung 375px | `role="dialog"`, focus trap |
| Dropdown tài khoản ≥ 640px, menu nhân viên, menu thẻ Kanban, `Select` | `/`, `/admin/staff`, `/admin/tasks` (**màn hình chính Kanban**), các bộ lọc | Client | không đổi | Không (dựng bằng code) | Chỉ đổi hình thức + hiệu ứng |
| Sidebar `/admin` thu gọn | `/admin/*` (gồm **Tổng quan admin**, **Kanban** – màn hình chính) | Shell client, trạng thái đầu từ server | không | Không (dựng bằng code, Q12) | Chỉ ≥ 1024px |
| Thanh tải + bóng xoay | mọi trang | Client | không | Không | Lớp phủ `fixed`, không chiếm chỗ |
| Hiện dần khi cuộn | `/`, `/venues`, `/venues/[slug]` | Thuộc tính trong HTML server + client nhỏ | không | Không | SEO không đổi: HTML, metadata, JSON-LD giữ nguyên |

Bốn trạng thái dữ liệu: chức năng này không thêm màn hình lấy dữ liệu mới. Ngăn kéo tài khoản dùng dữ liệu `me` đã có (đang tải → `NavSkeleton` hiện có; lỗi / chưa đăng nhập → nút Đăng nhập / Đăng ký như cũ).

### 4.1 Sidebar thu gọn (US-01)

**Lưu trạng thái – cookie thay vì script `<head>`**

| | Cookie `sfc-sidebar` (chọn) | localStorage + script `<head>` |
| --- | --- | --- |
| Khung hình đầu đúng | Có: server render đúng lớp vì `/admin` `force-dynamic` | Có: script gắn `data-sidebar` lên `<html>` trước khi vẽ |
| Byte thêm ở trang công khai | 0 | ~200 B script nội tuyến trên **mọi** trang (cả `/`) |
| Đụng `<html>` | Không | Thêm thuộc tính mới cạnh `data-season*`, phải sửa `suppressHydrationWarning` / hàm áp lại sau lỗi hydration |
| Bị chặn lưu (AC-01.6) | `document.cookie` bị bỏ qua lặng lẽ → state React giữ trong phiên, tải lại về mở rộng | Tương tự (try/catch) |

- Cookie: `sfc-sidebar=collapsed; Path=/admin; Max-Age=31536000; SameSite=Lax` (không `HttpOnly` vì client ghi; không phải dữ liệu nhạy cảm). Giá trị khác `collapsed` hoặc thiếu → mở rộng. Không có `Secure` ở dev; production thêm `Secure` khi `location.protocol === "https:"`.
- `app/admin/layout.tsx` (server): `const collapsed = (await cookies()).get("sfc-sidebar")?.value === "collapsed"` rồi `<AdminShell initialCollapsed={collapsed}>`. Hàm thuần `parseSidebarCookie(value)` trong `components/layout/admin/sidebar-state.ts` để test.
- `AdminShell`: `const [collapsed, setCollapsed] = useState(initialCollapsed)`; bấm nút → đổi state + `writeSidebarCookie(next)` (try/catch). Điều hướng trong `/admin` không remount layout nên state giữ nguyên.
- AreaGate trả `<Forbidden />` thay cả khung → khách / nhân viên không thấy sidebar, không thấy nút (AC-01.7, giữ nguyên).

**Bố cục**

```
<aside data-season-slot="sidebar" data-collapsed={collapsed ? "" : undefined}
       class="hidden lg:flex ... w-60 data-collapsed:w-16 data-collapsed:px-2">
  <div class="flex items-center justify-between">            ← hàng đầu
    <p class="data-collapsed:sr-only">Quản trị</p>
    <button aria-expanded={!collapsed} aria-controls="admin-sidebar-nav"
            aria-label={collapsed ? "Mở rộng menu" : "Thu gọn menu"}>  ← icon PanelLeftClose / PanelLeftOpen, 44×44 (36×36 ≥ lg chuột)
  </div>
  <AdminNav id="admin-sidebar-nav" collapsed={collapsed} />
  {!collapsed && <AdminPolicyLinks />}                         ← [Q5] ẩn khi thu gọn
</aside>
```

- Nút đặt ở **đầu** sidebar (không ở cuối) để không nằm dưới cây thông Noel của `[data-season-slot="sidebar"]::after` (góc dưới phải).
- `AdminNav` nhận `collapsed?: boolean`. Khi thu gọn: chữ của mục bọc `<span class="sr-only">` (tên truy cập được = đúng nhãn, AC-01.2), icon căn giữa, `aria-current="page"` và nền `bg-primary/10` giữ nguyên (AC-01.1). Mục "Sắp có" giữ `aria-disabled`, tooltip "X (Sắp có)".
- Tooltip: thêm `components/ui/tooltip.tsx` (shadcn, Radix Tooltip từ gói `radix-ui` đã cài). Chỉ bọc khi `collapsed`; `side="right"`, `delayDuration={300}`; Radix tự mở khi focus bằng bàn phím và đóng bằng Esc (AC-01.2). Tooltip là phần tử ngoài sidebar (portal) nên trang trí mùa không che.
- Ngăn kéo `< 1024px` (Sheet trái) giữ nguyên, không có nút thu gọn, luôn hiện chữ (AC-01.5).
- **Hiệu ứng** `[TQ-1]`: bề rộng aside đổi **tức thì** (đổi `width` là đổi bố cục; tạo hiệu ứng 200ms bằng `width` sẽ reflow bảng lớn / lịch tổng mỗi khung hình). Phần "200 ms" của BR-03 áp cho chữ của mục: khi mở rộng, chữ hiện bằng `opacity 0→1` + `translate: -4px 0 → 0` trong 200ms. Lần dịch bố cục này do người dùng bấm (trong 500ms sau thao tác) nên không tính vào CLS. Giảm chuyển động: không có hiệu ứng chữ.
- Noel: cây `tree-gifts` 56×51px ở `::after` sẽ tràn khi aside 64px. Thêm vào `public/themes/noel.css` một luật cùng tiền tố mùa: `[data-season-slot="sidebar"][data-collapsed]::after { width: 40px; height: 36px; right: 12px; }`. Không đổi luật cũ (test seasonal-themes so nền sidebar vẫn qua).
- [Q1] Không thêm sidebar cho `/staff`. [Q11] Không phím tắt.

### 4.2 Nút Sáng / Tối: sân mini (mặc định) + nút Noel cũ (trong mùa) (US-02)

**Giữ nguyên (hợp đồng với test và chức năng khác)**

- File `components/theme/theme-toggle.tsx` + `.css`, export `ThemeToggle`; **một** `<button type="button" role="switch" aria-checked={dark} aria-label="Giao diện tối" class="tt-root">` (không render hai nút → không có hai switch); logic `useThemePreference` / `useResolvedTheme`, khoá `sfc-theme`, `THEME_INIT_SCRIPT` (BR-06).
- **Hình nút Noel cũ giữ nguyên văn**: khối `<span class="tt-frame" aria-hidden="true">…</span>` và toàn bộ luật CSS `tt-*` lấy lại đúng như bản trước commit `3d1318c` (`git show 3d1318c^:web/src/components/theme/theme-toggle.tsx` / `.css`): `.tt-pill`, `.tt-sky`, `.tt-night`, `.tt-stars`, `.tt-halo`, `.tt-day-drift`, `.tt-scene`, `.tt-noel`, `.tt-flake`, `.tt-lights`, `.tt-thumb`..., kể cả luật `html:not([data-season="noel"]) .tt-noel { display: none; }` (test `theme-toggle.test.tsx` đọc CSS). Không đổi markup, lớp, hình, thời lượng (AC-02.6).
- Khung vẽ gốc 176×74 thu bằng `--s` (0,32 dưới 640px = 56×24px; 0,5 từ 640px = 88×37px), vùng bấm cao 44px (36px ≥ 1024px). **Hai hình cùng khung** `.tt-frame` / `.tp-frame` cùng kích thước → đổi hình không đổi bố cục, header không xê dịch (AC-02.5).
- Trạng thái hình chỉ dựa vào `html.dark` (không dựa vào `aria-checked`), để khung hình đầu đúng trước khi React chạy.

**Chọn hình theo mùa – CSS, không nhánh React** (BR-06)

```
button.tt-root[role=switch]
  span.tt-frame   (aria-hidden)  hình Noel cũ, nguyên văn        ── hiện khi html[data-season]
  span.tp-frame   (aria-hidden)  sân mini                          ── hiện khi html:not([data-season])
```

```css
html:not([data-season]) .tt-root > .tt-frame { display: none; }
html[data-season] .tt-root > .tp-frame { display: none; }
```

- `data-season` do `SEASON_INIT_SCRIPT` gắn trong `<head>` **trước lần vẽ đầu** (cùng cơ chế `.tt-noel` đang dùng), ở mọi mức `TOGGLE` / `SITE` / `SITE_FX` và khi xem trước mùa. Server render **cả hai** hình (server không biết mùa: khoảng ngày theo giờ VN và xem trước nằm ở client) → HTML giống nhau ở server và client, không lệch hydration, không có lần đổi sau JS → CLS 0. Phần tử `display:none` không vào cây a11y; cả hai đều `aria-hidden`, tên truy cập vẫn từ `aria-label` của nút.
- Hiện chỉ có mùa `noel` trong danh mục (`SeasonId = "noel"`), nên "có `data-season`" = "mùa Noel bật". Mùa mới sau này (nếu có) cũng dùng hình cũ (đồi, trời) không trang trí, cho tới khi có quyết định riêng.
- Tốn thêm: markup + CSS của hình cũ (~vài trăm byte gzip HTML/CSS, 0 JS) – ghi vào mục 4.9.

**Cấu trúc sân mini** (lớp tiền tố **`tp-`** để không đụng lớp `tt-*` của hình cũ; **không** có phần Noel)

```
.tp-frame
  .tp-pill
    .tp-sky            trời ngày (gradient xanh)            ── ẩn dần ở Tối (opacity)
    .tp-night          nền đêm + 2 cột đèn pha + quầng sáng   ── hiện ở Tối (opacity)
    svg.tp-pitch       cỏ sọc 2 tông, vạch biên, vạch giữa, vòng giữa (trắng)
    .tp-ball[data-sport="football|pickleball|badminton"]
       svg  <use href> một trong 3 hình bóng (components/brand/sport-ball.tsx)
```

- Bỏ `svg.tt-deco` / `g.tt-noel` (cây thông, dây đèn, tuyết) khỏi sân mini (Q10 2026-12-12). Code hiện tại (commit `3d1318c`) dùng `tt-sky`, `tt-night`, `tt-pitch`, `tt-ball`, `tt-beam`, `tt-lamp`... cho sân mini → đổi sang `tp-*`.
- **Bóng lăn**: `.tp-ball { transform: translateX(0) rotate(0); transition: transform 500ms var(--ease) }`, `html.dark .tp-ball { transform: translateX(<rộng làn>) rotate(360deg) }`. Cảnh ngày / đêm đổi bằng `opacity` cùng 500ms (AC-02.2). Lúc tải trang lớp `dark` đã có trước khi CSS áp nên không chạy hiệu ứng (transition chỉ chạy khi đổi).
- **Môn bóng** [Q2 → BR-05]: kho `lib/ball-sport.ts` (`useSyncExternalStore`, biến module, **không lưu**): `getSport()`, `nextSport()`, `useBallSport()`; thứ tự bóng đá → pickleball → cầu lông. Server và lần hydrate đầu luôn `football` → không lệch hydration. `onClick` của nút: `nextSport()` rồi `setPreference(...)` – gọi ở cả hai hình (trong mùa không thấy bóng trên nút nhưng bóng tải US-05 vẫn xoay vòng). Hình bóng đổi ngay lúc bấm (bóng đang lăn). Bóng là `aria-hidden`, không có vùng `aria-live` → không đọc khi đổi môn (AC-02.4).
- **Hero Noel 0,6 s** (noel-nang-cao AC-01.4) chạy theo `html.dark` bằng CSS trong `noel.css`, không phụ thuộc DOM của nút → vẫn chạy.
- **Giảm chuyển động**: trong `theme-toggle.css` thêm `@media (prefers-reduced-motion: reduce) { .tt-root * { transition: none !important; animation: none !important; } }` (áp cho cả hai hình) → bóng nhảy sang vị trí mới. Luật cũ trong `globals.css` (`html[data-season] .tt-root * { animation: none }`) giữ nguyên.
- Focus: `.tt-root:focus-visible { outline: 2px solid var(--ring); outline-offset: 2px }` giữ; kiểm tương phản viền focus trên nền header Sáng và Tối, cả trong và ngoài mùa.
- **Q3 – vị trí nút**: thêm `components/layout/header-theme-toggle.tsx` (client) dùng `useMe()` (cùng query với `UserNav`, không thêm request): đã đăng nhập → `<ThemeToggle className="max-sm:hidden" />`, còn lại hiện. `ThemeToggle` nhận thêm prop `className` (nối vào `tt-root`). Nút biến mất là phần tử bị gỡ (không tính CLS); nút tài khoản ở mép phải nên logo và phần tử khác không dịch. E2E đo CLS xác nhận (mục 6). Ngăn kéo tài khoản dùng cùng `ThemeToggle` nên tự theo mùa.

### 4.3 Dropdown dùng chung (US-04)

Sửa **chỉ** `components/ui/dropdown-menu.tsx` và `components/ui/select.tsx` (Q9: có `Select`). Không sửa `staff-list`, `task-actions-menu`, `move-booking-dialog`, `dashboard-header`, `select-field` (trừ thêm `variant="destructive"` cho mục nguy hiểm, mục 4.3 cuối). Lệch thiết kế có chủ đích: `dashboard-header` đổi lưới bộ lọc từ `lg` sang `xl` vì tràn ngang ở 1024px khi sidebar mở (CI lần 1).

- Hằng chung `lib/motion.ts`:
  - `MENU_CONTENT_MOTION` = `origin-(--radix-…-transform-origin) data-open:animate-in data-open:fade-in-0 data-open:zoom-in-96 data-open:duration-150 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-96 data-closed:duration-100 data-[side=bottom]:slide-in-from-top-1.5 data-[side=top]:slide-in-from-bottom-1.5 data-[side=left]:slide-in-from-right-1.5 data-[side=right]:slide-in-from-left-1.5 motion-reduce:animate-none` (6px, 96%, 150 / 100ms; `tw-animate-css` chỉ dùng `opacity` / `transform`). Nếu `zoom-in-96` không sinh lớp thì dùng `zoom-in-[0.96]` – FE kiểm khi build.
  - Gốc phóng: Radix đã đặt `--radix-dropdown-menu-content-transform-origin` / `--radix-select-content-transform-origin` theo nút bấm.
- Hình thức `DropdownMenuContent` / `SelectContent`: `rounded-xl`, `shadow-lg`, `ring-1 ring-foreground/10`, `p-1`.
- Mục (`DropdownMenuItem`, `CheckboxItem`, `RadioItem`, `SubTrigger`, `SelectItem`): `min-h-11 lg:min-h-9` (theo bề rộng, quy ước `lib/touch.ts`: 44px dưới 1024px / 36px từ 1024px), `gap-2 px-2.5`, icon 16px bên trái; hover / focus `bg-accent text-accent-foreground`; `data-[variant=destructive]` dùng `text-destructive` (đã có). Kiểm AA cho chữ đỏ trên `bg-destructive/10` ở Sáng và Tối (test tương phản như people FE-9).
- Bàn phím: giữ nguyên Radix (AC-04.4); không đổi `onSelect`, `asChild`, nhãn.
- Mục nguy hiểm: `UserMenu` "Đăng xuất" thêm `variant="destructive"`; `task-actions-menu` / `staff-list` thêm `variant="destructive"` cho mục Xoá / Ngừng nếu chưa có (chỉ đổi màu, AC-04.5).

### 4.4 Ngăn kéo tài khoản (US-03)

```
features/auth/components/
  user-nav.tsx            (không đổi: vẫn dynamic import user-menu, ssr:false)
  user-menu.tsx           → chọn hình thức theo cỡ màn
  account-trigger.tsx     nút tài khoản dùng chung (UserRound + tên + ChevronDown), forwardRef
  account-menu-items.ts   hook useAccountMenu(user): { header, items (menuItemsFor + huy hiệu Hộp thư), logout }
  account-dropdown.tsx    DropdownMenu (≥ 640px) – nội dung như UserMenu hiện nay
  account-drawer.tsx      Sheet side="right" (< 640px)
```

- `UserMenu`: `const narrow = useMediaQuery("(max-width: 639.98px)")` [Q4]. Vì `UserMenu` là `ssr:false`, lần render đầu đã dùng giá trị thật của `matchMedia` → không lệch, nút tài khoản giống hệt nhau ở hai hình thức → không CLS.
- **Qua mốc 640px khi đang mở** (AC-03.4): mỗi hình thức tự quản `open`; `useEffect` theo `narrow` đặt `open=false` cho cả hai trước khi đổi cây → không kẹt lớp phủ (Radix gỡ `pointer-events:none` / khoá cuộn khi Dialog unmount đóng).
- `AccountDrawer`:
  - `<Sheet open onOpenChange>`, `<SheetTrigger asChild><AccountTrigger/></SheetTrigger>` → Radix gắn `aria-haspopup="dialog"`, `aria-expanded`, `aria-controls` (AC-03.2).
  - `<SheetContent side="right" className="w-[85vw] max-w-80 data-open:slide-in-from-right-full data-closed:slide-out-to-right-full data-open:duration-250 data-closed:duration-200 motion-reduce:data-open:slide-in-from-right-0 motion-reduce:data-closed:slide-out-to-right-0 motion-reduce:duration-100">` – chỉ ghi đè lớp ở ngăn kéo này, **không** đổi `sheet.tsx` (Sheet chi tiết của admin giữ hành vi cũ). Lớp phủ `SheetOverlay` sẵn có (mờ + `backdrop-blur-xs`).
  - Thứ tự: `SheetHeader` → `SheetTitle` "Tài khoản" + khối tên, "Vai trò · email" (`truncate`) → `nav aria-label="Tài khoản"` các `Link` (min-h-11, huy hiệu Hộp thư giữ `sr-only` "n cuộc chưa đọc") → hàng "Giao diện tối" (`<span aria-hidden>Giao diện tối</span>` + `<ThemeToggle />`, tên truy cập vẫn là `aria-label` của switch) → `Separator` → nút "Đăng xuất" (`variant="ghost"`, chữ đỏ, `disabled` + "Đang đăng xuất..." khi `isPending`).
  - Radix Dialog cho sẵn: `role="dialog"`, `aria-modal`, focus trap, khoá cuộn trang, Esc / bấm lớp phủ / nút X `aria-label`... (nút X sẵn có của `SheetContent` có `sr-only` "Đóng" – đủ AC-03.3). Đóng bằng Esc / lớp phủ / X → Radix trả focus về nút tài khoản.
  - Chọn link: `onClick` → `setOpen(false)`; dùng cùng mẫu `closedByNavigation` của `AdminShell` (`onCloseAutoFocus` → `preventDefault`) để `RouteTransition` đưa focus vào `h1` trang mới thay vì về nút tài khoản.
  - Đăng xuất lỗi (AC-03.5): không đóng ngăn kéo trong `onClick`; `useLogout` giữ xử lý lỗi hiện có (toast); thành công thì `useLogout` điều hướng như cũ.
- **Không mở hai ngăn kéo cùng lúc** (BR-08): ngăn kéo admin chỉ có ở `/admin` < 1024px, nút "Mở menu" nằm trong `main`; Radix Dialog modal làm phần ngoài `inert` nên khi một ngăn kéo mở thì không bấm được nút của ngăn kéo kia.
- Chưa đăng nhập → `UserNav` trả nút Đăng nhập / Đăng ký như cũ, không tải chunk (AC-03.6, BR-10).

### 4.5 Thanh tải chuyển trang (US-05)

**Không dùng `loading.tsx` ở gốc `app/`** (làm mất redirect 307, commit `499e945`) và không bọc `<Link>` riêng. Dùng hook chính thức của Next 16:

```
src/instrumentation-client.ts      export function onRouterTransitionStart(url, navigationType) { navProgress.start(url) }
src/lib/nav-progress.ts            kho thuần (không React): start(url), done(), subscribe, getState; hằng 300 / 200 / 15000 ms
src/components/layout/nav-progress.tsx   client: <NavProgress/> (thanh + bóng + vùng trạng thái)
app/layout.tsx                     <Suspense fallback={null}><NavProgress /></Suspense>  (ngay sau <SkipLink/>)
```

- **Bắt đầu**: `onRouterTransitionStart` chạy cho `Link`, `router.push/replace` và Back / Forward (`navigationType: "push" | "replace" | "traverse"`). `start(url)` bỏ qua khi `pathname + search` của `url` trùng trang hiện tại (đổi `#hash`, bấm lại link trang đang ở). Hàm export không phá Sentry: `instrumentation-client.ts` vẫn gọi `initSentry` như cũ; nếu sau này cần `Sentry.captureRouterTransitionStart` thì gọi cả hai trong cùng hàm.
- **Kết thúc**: `NavProgress` dùng `usePathname()` + `useSearchParams()`; effect khi một trong hai đổi → `done()`. `useSearchParams` bắt buộc nằm trong `<Suspense>` ở trang tĩnh / ISR; component render rỗng ở server nên **HTML server của trang công khai không đổi**.
- **Máy trạng thái** (`lib/nav-progress.ts`, test bằng fake timers):

| Trạng thái | Vào khi | Hiển thị |
| --- | --- | --- |
| `idle` | ban đầu / sau `fading` 200ms / quá 15 s | không có gì |
| `pending` | `start()` | chưa hiện; hẹn 300ms |
| `visible` | hết 300ms mà chưa `done()` | thanh 3px chạy dần tới 90% + bóng xoay; vùng `role="status"` ghi "Đang tải trang" |
| `fading` | `done()` khi `visible` | thanh tới 100% (150ms) rồi `opacity 0` 200ms; bóng ẩn cùng lúc |

  `done()` khi `pending` → `idle` ngay (nhanh hơn 300ms không hiện gì, AC-05.1, [Q8]). `start()` mới khi đang `visible` → giữ `visible`, đặt lại hạn 15 s. Hạn 15 s → `idle` không chạy 100% (AC-05.4).
- **Hình**: thanh `fixed inset-x-0 top-0 z-[60] h-[3px] origin-left bg-primary` + `transform: scaleX()`: vào `visible` đặt `scaleX(0.9)` với `transition: transform 8s cubic-bezier(0.1, 0.6, 0.2, 1)` (một transition dài, không vòng `requestAnimationFrame`). Bóng: `fixed right-3 top-[calc(3.5rem+1.25rem)] size-6` (dưới header 56px và dưới dây đèn Noel 14px của `[data-season-slot="nav"]::after`), `animation: spin 0.8s linear infinite`, hình theo `useBallSport()` (BR-05). Cả hai `aria-hidden`, `pointer-events-none`, không lấy focus. `z-[60]` > header và dây đèn (`z-index: 20`) nhưng < toast.
- **Đọc màn hình** (AC-05.5): một `<div role="status" class="sr-only">` luôn có trong DOM; chữ "Đang tải trang" đặt khi vào `visible`, xoá khi về `idle` → đọc đúng một lần mỗi lần chuyển trang. Không gọi `focus()` → không đụng `focusHeadingWhenReady` của `RouteTransition`.
- **Skeleton** (AC-05.3): không đổi. Trang có `loading.tsx` (`/account`, `/account/bookings`) commit URL khi skeleton hiện → `done()` lúc đó; skeleton tiếp tục là dấu hiệu tải. Xem TQ-3.
- **Lỗi** (AC-05.4): lỗi server → `error.tsx` render dưới URL mới → `pathname` đổi → `done()`. Mất mạng khi tải RSC → Next chuyển sang tải trang đầy đủ (trang bị thay) hoặc giữ trang cũ → hạn 15 s dọn thanh.
- **Giảm chuyển động** (BR-01): thanh hiện tĩnh `scaleX(1)` không transition, bóng không quay (`motion-reduce:animate-none`), mờ đi tức thì.
- **F5** [Q6]: không có thanh; skeleton hiện có lo phần đó.

### 4.6 Hiện dần khi cuộn (US-06)

Nguyên tắc: **HTML server luôn hiện đủ**; chỉ JS mới được ẩn, và chỉ ẩn khối **đang ở dưới màn hình** lúc JS chạy (người dùng không thấy khoảnh khắc ẩn).

```
src/components/layout/reveal-observer.tsx   client, render null; mount ở app/page.tsx, app/venues/(list)/page.tsx, app/venues/[slug]/page.tsx
src/lib/reveal.ts                           hàm thuần: shouldDefer(rect, viewportH), staggerDelay(batchIndex) = min(i, 5) × 60ms
globals.css                                 khối /* reveal */ (dưới đây)
```

- **Đánh dấu** (server, chỉ là thuộc tính, không bọc thêm phần tử):
  - `/`: mỗi thẻ trong `FeaturedVenues` (`data-reveal` trên phần tử bọc `[data-season-slot="venue-card"]`) và mỗi link môn trong khối "sports".
  - `/venues`: mỗi `VenueCard` trong `VenueResults` (danh sách client – bộ quan sát tự bắt thẻ mới).
  - `/venues/[slug]`: khối `PriceTable`.
  - **Không** gắn: Hero, `h1`, `SearchForm`, ảnh bìa / `VenuePhotos` (LCP), `AvailabilitySection` (lưới giờ cần thấy ngay), breadcrumb, mọi thứ ở `/admin`, `/staff`, `/account` (AC-06.2, AC-06.5).
- **`RevealObserver`** (useEffect sau hydrate):
  1. Thoát nếu `matchMedia("(prefers-reduced-motion: reduce)")` hoặc không có `IntersectionObserver` (AC-06.3).
  2. Với mỗi `[data-reveal]:not([data-reveal-state])`: nếu `rect.top >= innerHeight` (dưới màn hình) → `data-reveal-state="pending"` và `observer.observe(el)`; ngược lại → `data-reveal-state="done"` (đang thấy thì để yên, không nháy).
  3. IntersectionObserver `threshold: 0.15`. Mỗi lần callback: các phần tử vào khung theo thứ tự DOM nhận `--reveal-delay = min(i,5)×60ms` (thẻ thứ 7 trở đi cùng mức trễ tối đa, không trễ thêm), đặt `data-reveal-state="shown"`, `unobserve` (chỉ một lần, AC-06.1). `transitionend` → `done` (gỡ `translate`, gỡ stacking context tạm).
  4. `focusin` trên `document`: phần tử trong khối `pending` → đặt `done` ngay (AC-06.4).
  5. `MutationObserver` trên `main` (`childList, subtree`) để quét thẻ mới của `/venues` khi đổi bộ lọc / trang; ngắt khi unmount.
- **CSS** (chỉ `opacity` và thuộc tính `translate` riêng – không dùng `transform` để không ghi đè `transform` sẵn có của thẻ / mũ Noel):

```css
@media (prefers-reduced-motion: no-preference) {
  [data-reveal-state="pending"] { opacity: 0; translate: 0 16px; }
  [data-reveal-state="shown"] {
    transition: opacity 400ms ease-out, translate 400ms ease-out;
    transition-delay: var(--reveal-delay, 0ms);
  }
}
```

- Không đổi bố cục (khối giữ chỗ suốt hiệu ứng, `translate` không tính vào layout shift) → CLS 0 (AC-06.4). HTML, metadata, JSON-LD không đổi; bot thấy đủ (AC-06.3).

### 4.7 Giữ trang trí theo mùa (BR-07)

Không thêm / sửa / xoá thuộc tính nào trên `<html>` (`class="dark"`, `style.colorScheme`, `data-season`, `data-season-scope`, `data-season-area`, `data-season-warm`). Không đổi `THEME_INIT_SCRIPT`, `SEASON_INIT_SCRIPT`, `season-runtime.ts`, `SeasonEffects`.

| Selector | File | Phải giữ | Liên quan |
| --- | --- | --- | --- |
| `.tt-root`, `.tt-frame` và mọi lớp `tt-*` của hình Noel cũ (`.tt-noel`, `.tt-flake`, `.tt-lights`, `.tt-scene`, `.tt-thumb`...), luật `html:not([data-season="noel"]) .tt-noel { display:none }` | `theme-toggle.css` | Giữ **nguyên văn** markup + CSS của bản trước `3d1318c`; sân mini dùng `tp-*`, không đặt gì Noel vào sân mini | `theme-toggle.test.tsx`, `seasonal-themes.spec.ts` (`.tt-noel` attached), mức `TOGGLE` |
| `html:not([data-season]) .tt-root > .tt-frame`, `html[data-season] .tt-root > .tp-frame` (`display:none`) | `theme-toggle.css` | Luật mới chọn hình theo mùa; chỉ đọc `data-season`, không ghi | US-02, AC-02.6 / AC-02.7 |
| `html[data-season] .tt-root *` trong `@media (prefers-reduced-motion: reduce)` | `globals.css` khối `season:noel` | Không sửa (khối ≤ 2048 B) | BR-01 |
| `[data-season-slot="nav"]` + `::after` dây đèn (`top:100%`, `z-index:20`), `.dark` drop-shadow | `noel.css` | Header giữ `relative`, `data-season-slot="nav"`; thanh tải `z-[60]`, bóng đặt dưới dây đèn | US-05 |
| `[data-season-slot="logo"]::before` (mũ) | `noel.css` | `Logo` không đổi | Header |
| `[data-season-slot="sidebar"]::after` (cây 56×51) | `noel.css` | Giữ ở cả hai trạng thái; **thêm** luật `[data-collapsed]` thu cây 40×36 | US-01 |
| `[data-season-slot="venue-card"]::before` (mũ, `transform` + hover), `:focus-within::after` | `noel.css` | Hiện dần dùng `translate` (không đè `transform`) và `opacity` (mũ mờ cùng thẻ) | US-06 |
| `[data-season-slot="venue-grid"]` (`padding-top`, `row-gap`) | `globals.css` | Không gắn `data-reveal` lên lưới, chỉ lên thẻ | US-06 |
| `[data-season-deco="hero-*"]` (cảnh Hero, chuyển 0,6 s theo `html.dark`) | `noel.css` | Không gắn `data-reveal` vào Hero | AC-02.6, AC-06.2 |
| `[data-season-part="noel"]` / `[data-season-part="off"]` | `globals.css` | Không dùng lại tên này cho nút Sáng / Tối (hình Noel cũ dùng `.tt-noel`) | |
| `[data-season-snow]` (tuyết toàn trang, `SITE_FX`) | `globals.css`, `SeasonEffects` | Thanh tải nằm trên tuyết (`z-[60]`) nhưng `pointer-events-none` | |

### 4.8 Giữ CLS = 0 (BR-02)

| Nguồn có thể dịch | Cách chặn |
| --- | --- |
| Sidebar rộng rồi co | Server render đúng bề rộng từ cookie; không có lần đổi sau hydrate |
| Nút sân mini đổi cảnh / vị trí bóng | Chỉ dựa `html.dark` (gắn trước lần vẽ); kích thước `.tp-frame` cố định theo `--s` |
| Đổi giữa nút Noel cũ ↔ sân mini | Cả hai hình có sẵn trong HTML server, CSS chọn theo `html[data-season]` gắn trước lần vẽ; `.tt-frame` và `.tp-frame` cùng kích thước |
| Nút Sáng / Tối biến mất khi đã đăng nhập (< 640px) | Phần tử bị gỡ không tính CLS; phần tử còn lại (logo bên trái, nút tài khoản mép phải) không đổi vị trí. E2E đo |
| Nút tài khoản dropdown ↔ ngăn kéo | Cùng `AccountTrigger`, cùng kích thước |
| Thanh tải, bóng | `position: fixed`, chỉ `transform` / `opacity` |
| Hiện dần | `opacity` + `translate`; khối giữ chỗ |
| Dropdown, ngăn kéo | Portal `fixed`, chỉ `transform` / `opacity` |

### 4.9 Ảnh hưởng Lighthouse và JS trang công khai (BR-10, ux-power BR-19)

Ngoại lệ có giới hạn của BR-19 [Q7] – ghi trong ADR-0027:

| Phần | Có ở trang công khai? | Ước tính gzip | Ghi chú |
| --- | --- | --- | --- |
| `lib/nav-progress.ts` + export trong `instrumentation-client.ts` | Có (mọi trang) | ~0,4 KB | Không React |
| `NavProgress` (thanh, bóng, vùng trạng thái) | Có | ~0,8 KB | Render rỗng ở server |
| `RevealObserver` + `lib/reveal.ts` | Có (3 trang) | ~0,6 KB | |
| `ball-sport` + `SportBall` SVG | Có (nút Sáng / Tối vốn đã có) | ~0,5 KB | Dùng chung nút và thanh tải |
| Nút sân mini (SVG, cạnh hình Noel cũ) | Có | 0 JS; HTML + CSS tăng (giữ cả hai hình) | Không tính vào ngân sách JS; kiểm Lighthouse như mục dưới |
| Ngăn kéo, Tooltip, dropdown mới | **Không** (chunk lười / chỉ `/admin`) | 0 | |

- **Ngân sách**: JS ban đầu của `/` và `/venues/[slug]` tăng **≤ 3 KB gzip** so với `main` (đo bằng `npm run size` như guided-tours, ghi `docs/lighthouse.md`).
- **Lighthouse** Mobile production, trung vị 3 lần: `/` và `/venues/[slug]` ≥ 90 cả 4 hạng mục; CLS 0.
- **Thứ tự cắt** nếu vượt: (1) bỏ hiện dần ở trang công khai (gỡ `RevealObserver` khỏi 3 trang), (2) chỉ mount `NavProgress` trong 3 layout riêng tư.
- Test tĩnh mới (giống `public-isolation.test.ts`): file trang công khai và `app/layout.tsx` **không** import `account-drawer`, `components/ui/tooltip`, `components/ui/sheet`; `user-nav.tsx` vẫn chỉ nạp `user-menu` bằng `dynamic(() => import(...))`.

### 4.10 Danh sách file

**Thêm**

| File | Nội dung |
| --- | --- |
| `web/src/lib/motion.ts` | `MENU_CONTENT_MOTION`, hằng thời lượng (BR-03) dùng chung TS / test |
| `web/src/lib/ball-sport.ts` (+ `.test.ts`) | Kho môn bóng xoay vòng |
| `web/src/components/brand/sport-ball.tsx` (+ test) | SVG 3 bóng (bóng đá, pickleball, quả cầu), `aria-hidden` |
| `web/src/lib/nav-progress.ts` (+ `.test.ts`) | Máy trạng thái thanh tải |
| `web/src/components/layout/nav-progress.tsx` (+ test) | Thanh, bóng, vùng `role="status"` |
| `web/src/lib/reveal.ts` (+ `.test.ts`) | `shouldDefer`, `staggerDelay` |
| `web/src/components/layout/reveal-observer.tsx` (+ test) | Bộ quan sát hiện dần |
| `web/src/components/layout/header-theme-toggle.tsx` (+ test) | Ẩn nút ở header < 640px khi đã đăng nhập [Q3] |
| `web/src/components/layout/admin/sidebar-state.ts` (+ `.test.ts`) | `SIDEBAR_COOKIE`, `parseSidebarCookie`, `writeSidebarCookie` |
| `web/src/components/ui/tooltip.tsx` | shadcn Tooltip (Radix) |
| `web/src/features/auth/components/account-trigger.tsx`, `account-menu-items.ts`, `account-dropdown.tsx`, `account-drawer.tsx` (+ test) | Menu tài khoản 2 hình thức |
| `web/src/features/ui-shell/public-isolation.test.ts` | Kiểm tĩnh mục 4.9 |
| `web/e2e/ui-shell.spec.ts` | E2E desktop; `web/e2e/ui-shell.mobile.spec.ts` (khớp project `mobile`, sửa regex `testMatch` thêm `ui-shell`) |

**Sửa**

| File | Thay đổi |
| --- | --- |
| `web/src/app/layout.tsx` | Thêm `<Suspense fallback={null}><NavProgress /></Suspense>`; header không đổi |
| `web/src/instrumentation-client.ts` | Export `onRouterTransitionStart` |
| `web/src/components/layout/site-header.tsx` | `ThemeToggle` → `HeaderThemeToggle` |
| `web/src/components/theme/theme-toggle.tsx`, `theme-toggle.css`, `theme-toggle.test.tsx` | Khôi phục nguyên văn hình + CSS Noel cũ (`tt-*`, bản trước `3d1318c`); sân mini đổi lớp sang `tp-*`, bỏ phần Noel trên sân; luật chọn hình theo `html[data-season]`; bóng lăn, prop `className`, luật giảm chuyển động |
| `web/src/app/admin/layout.tsx` | Đọc cookie, truyền `initialCollapsed` |
| `web/src/components/layout/admin/admin-shell.tsx`, `admin-nav.tsx`, `admin-policy-links.tsx` | Thu gọn, nút, tooltip |
| `web/src/components/ui/dropdown-menu.tsx`, `select.tsx` | Hiệu ứng + hình thức dùng chung |
| `web/src/features/auth/components/user-menu.tsx` | Chọn dropdown / ngăn kéo theo cỡ màn |
| `web/src/features/tasks/components/task-actions-menu.tsx`, `features/people/components/staff-list.tsx` | Chỉ `variant="destructive"` cho mục nguy hiểm (nếu thiếu) |
| `web/src/features/browse/components/featured-venues.tsx`, `venue-results.tsx`, `price-table.tsx`, `web/src/app/page.tsx` (khối môn) | Thêm `data-reveal` |
| `web/src/app/page.tsx`, `app/venues/(list)/page.tsx`, `app/venues/[slug]/page.tsx` | Mount `<RevealObserver />` |
| `web/src/app/globals.css` | Khối `/* reveal */`, keyframe quay bóng tải (ngoài khối `season:noel`) |
| `web/public/themes/noel.css` | Luật `[data-season-slot="sidebar"][data-collapsed]::after` |
| `web/playwright.config.ts` | `testMatch` project mobile thêm `ui-shell` |
| `docs/lighthouse.md` | Số đo trước / sau |

## 5. Rủi ro và cách xử lý

| Rủi ro | Cách xử lý |
| --- | --- |
| Thanh tải kẹt khi điều hướng bị redirect về đúng URL đang ở (ví dụ đang ở `/login`, bấm link khu riêng → redirect `/login`): `pathname` không đổi nên không có `done()` | Hạn 15 s luôn dọn; `start()` bỏ qua URL trùng trang hiện tại. Ghi TQ-4; E2E có ca này |
| `useSearchParams` ở root layout làm cả trang client-render | Bọc riêng `<Suspense fallback={null}>` quanh `NavProgress` (chỉ cây con này bail out, component rỗng ở server). Test: `next build` không báo lỗi "useSearchParams should be wrapped in a suspense boundary"; E2E so HTML `/` không có phần tử mới ngoài vùng rỗng |
| Hiện dần làm mất nội dung khi JS lỗi giữa chừng | Ẩn chỉ do JS gắn và chỉ khi IO có; `transitionend` không tới (tab nền) vẫn hiện vì `shown` đã `opacity:1`; nếu JS chết sau khi gắn `pending`, khối nằm dưới màn hình – rủi ro thấp, ghi nhận |
| Hiện dần đè `transform` của mũ Noel / hover thẻ | Dùng thuộc tính `translate` (độc lập với `transform`); E2E Noel chạy lại |
| Hai switch "Giao diện tối" cùng trang (header + ngăn kéo) | Ở < 640px đã đăng nhập header ẩn bằng `display:none` (không vào cây a11y); ở ≥ 640px không có ngăn kéo. E2E mobile dùng `getByRole("dialog").getByRole("switch")` |
| E2E cũ mở menu tài khoản bằng `[aria-haspopup="menu"]` ở 375px sẽ gặp `dialog` | Project `chromium` (desktop) không đổi. Rà các spec chạy project `mobile` (`mobile`, `guided-tours`, `excel-import`) – nếu mở menu tài khoản thì đổi sang helper `openAccountMenu(page)` trong `e2e/support.ts` |
| Cookie `sfc-sidebar` bị sửa tay | Chỉ so sánh đúng chuỗi `collapsed`; không render giá trị cookie ra HTML |
| Tooltip Radix đọc tên hai lần (nhãn `sr-only` + `aria-describedby`) | Chấp nhận (chỉ khi tooltip mở); hoặc FE đặt `aria-describedby={undefined}` trên trigger nếu kiểm bằng trình đọc thấy lặp |
| `tw-animate-css` không có `zoom-in-96` / `duration-250` | Dùng giá trị tuỳ ý `zoom-in-[0.96]`, `duration-[250ms]`; test đơn vị kiểm chuỗi lớp, build kiểm CSS sinh ra |
| Lighthouse tụt dưới 90 | Thứ tự cắt ở mục 4.9 |

Không có rủi ro đặt trùng, tiền, múi giờ, phân quyền API (không đổi API). Phân quyền giao diện: sidebar / nút thu gọn chỉ render khi AreaGate cho qua (ADMIN).

## 6. Danh sách task

### Backend
Không có.

### Frontend (theo thứ tự; mỗi task có test đi kèm và tự pass `lint`, `typecheck`, `test`)

- [ ] **FE-1** `lib/motion.ts` + sửa `dropdown-menu.tsx`, `select.tsx` (hiệu ứng, hình thức, chiều cao mục) + `variant="destructive"` cho mục nguy hiểm. Test: chuỗi lớp có `duration-150` / `duration-100` / `motion-reduce:animate-none`; test hiện có của `staff-page`, `tasks-board-page` vẫn qua (AC-04.5).
- [ ] **FE-2** `lib/ball-sport.ts` + `components/brand/sport-ball.tsx`. Test: xoay vòng 3 môn, server snapshot `football`, SVG `aria-hidden`.
- [ ] **FE-3** `ThemeToggle` hai hình trong một nút (mục 4.2): khôi phục nguyên văn `.tt-frame` + CSS Noel cũ; sân mini trong `.tp-frame` (lớp `tp-*`, không có Noel) + luật chọn hình theo `html[data-season]` + prop `className` + luật giảm chuyển động. Test: đúng một `role="switch"`, tên / `aria-checked`; bấm đổi `data-sport` của `.tp-ball`; có cả `.tt-frame` và `.tp-frame` (`aria-hidden`); `.tp-frame` không chứa `.tt-noel` / phần tử Noel; CSS chứa hai luật chọn hình, luật `.tt-noel` cũ và `prefers-reduced-motion`; markup `.tt-frame` khớp bản cũ (snapshot).
- [ ] **FE-4** `HeaderThemeToggle` [Q3] + sửa `site-header.tsx`. Test: chưa đăng nhập không có `max-sm:hidden`; đã đăng nhập có.
- [ ] **FE-5** Tách `AccountTrigger`, `useAccountMenu`, `AccountDropdown` (giữ hành vi cũ ≥ 640px). Test: menu theo vai trò, huy hiệu Hộp thư, "Đang đăng xuất...".
- [ ] **FE-6** `AccountDrawer` + chọn hình thức trong `UserMenu` (mốc 640px [Q4], đóng khi qua mốc). Test (jsdom, giả `matchMedia`): `role="dialog"` tên "Tài khoản", Esc trả focus về nút, chọn link đóng, đăng xuất lỗi vẫn mở, có switch "Giao diện tối".
- [ ] **FE-7** `sidebar-state.ts` + `admin/layout.tsx` đọc cookie + `AdminShell` / `AdminNav` thu gọn + `ui/tooltip.tsx` + ẩn chính sách khi thu gọn [Q5] + luật Noel `[data-collapsed]`. Test: `parseSidebarCookie`, nút `aria-expanded` / tên đổi, link có tên truy cập khi thu gọn, `initialCollapsed` render 64px, ghi cookie lỗi không ném.
- [ ] **FE-8** `lib/nav-progress.ts` + `NavProgress` + `onRouterTransitionStart` + mount trong `app/layout.tsx`. Test (fake timers): < 300ms không hiện; ≥ 300ms hiện + "Đang tải trang" một lần; `done` → `fading` 200ms → `idle`; 15 s tự ẩn; URL trùng bị bỏ qua; giảm chuyển động.
- [ ] **FE-9** `lib/reveal.ts` + `RevealObserver` + CSS + `data-reveal` ở 3 trang. Test: khối dưới màn hình → `pending`, trong màn hình → `done`; không IO / giảm chuyển động → không gắn gì; `focusin` → `done`; trễ `min(i,5)×60`.
- [ ] **FE-10** Test tĩnh `features/ui-shell/public-isolation.test.ts` (mục 4.9).
- [ ] **FE-11** E2E `ui-shell.spec.ts` (desktop) + `ui-shell.mobile.spec.ts` (375px), sửa `playwright.config.ts`, rà spec mobile cũ mở menu tài khoản.
- [ ] **FE-12** `npm run size` + Lighthouse 3 lần production cho `/` và `/venues/[slug]`, ghi `docs/lighthouse.md`; áp thứ tự cắt nếu vượt.

### Chiến lược test

- **Vitest (jsdom)**: như từng task ở trên; logic thời gian / trạng thái đặt trong hàm thuần (`nav-progress`, `reveal`, `sidebar-state`, `ball-sport`) để test không cần trình duyệt.
- **E2E Playwright (chạy trên CI, build production như các spec hiện có)**:
  - Sidebar: thu gọn → tải lại → `aside` rộng 64px ngay sau `page.goto` (đo `boundingBox` trước khi chờ hydrate) và `measureCls` = 0; Tab tới icon → tooltip hiện, Esc đóng; mở rộng lại; khách / nhân viên vào `/admin` không có nút.
  - Nút sân mini (ngoài mùa): bấm → `html.dark`, `data-sport` đổi; tải lại ở Tối → bóng ở phải ngay khung đầu; `emulateMedia({ reducedMotion: "reduce" })` → không có transition đang chạy (`getAnimations().length === 0`); `.tt-frame` `display:none`, không phần tử Noel nào hiện.
  - Nút Noel cũ (`season-support.ts`, mức `TOGGLE` / `SITE` / `SITE_FX`): `.tt-frame` hiện, `.tp-frame` `display:none`; `.tt-noel` hiện, tuyết chỉ ở Tối; tải lại → đúng hình ngay khung đầu, CLS = 0; kích thước nút bằng nút sân mini; header và ngăn kéo 375px cùng hình.
  - Ngăn kéo 375px: mở, Tab vòng trong, Esc trả focus, bấm lớp phủ đóng, chọn link đóng + chuyển trang, đổi viewport 375 → 800 khi đang mở → không còn lớp phủ, cuộn được; không thanh cuộn ngang.
  - Dropdown desktop: mở bằng bàn phím, mũi tên, Esc trả focus (hồi quy).
  - Thanh tải: chặn / trễ request RSC bằng `page.route` 1 s → thanh hiện sau ~300ms, ẩn khi xong; trễ 100ms → không hiện; request lỗi 500 → `error.tsx`, thanh ẩn; đang ở `/login` bấm link khu riêng (redirect về `/login`) → thanh ẩn trong ≤ 15 s.
  - Hiện dần: `/` cuộn tới thẻ nổi bật → `data-reveal-state` thành `shown`/`done`; `javaScriptEnabled: false` → mọi thẻ `opacity: 1`; CLS cả trang = 0 bằng `measureCls` (cách đo của noel-nang-cao).
  - Hồi quy: `seasonal-themes.spec.ts`, `noel-nang-cao*.spec.ts`, `view-transitions.spec.ts`, `quick-search.spec.ts` phải qua nguyên trạng.
- **Thủ công / nghiệm thu**: VoiceOver / NVDA đọc "Đang tải trang" một lần; Lighthouse (FE-12).

## 7. Quyết định kiến trúc

- [ADR-0027 – Hiệu ứng khung chung ở trang công khai và ngân sách JS](../../adr/0027-hieu-ung-khung-chung-o-trang-cong-khai-va-ngan-sach-js.md) (**Đề xuất**): thanh tải bằng `onRouterTransitionStart` thay vì `loading.tsx` gốc; hiện dần theo kiểu "chỉ ẩn khối dưới màn hình sau hydrate"; ngoại lệ có giới hạn của ux-power BR-19 (≤ 3 KB gzip, Lighthouse ≥ 90, thứ tự cắt).
- Sidebar lưu bằng cookie đọc ở server (mục 4.1) – quyết định cục bộ của khu `/admin`, không viết ADR riêng.

## 8. Câu hỏi mở của Tech Lead

Mỗi câu kèm đề xuất; không trả lời thì làm theo đề xuất.

- [ ] **TQ-1 – Sidebar "200 ms" là gì?** Đổi `width` có hiệu ứng là đổi bố cục từng khung hình (trái BR-03 "chỉ opacity / transform", giật ở bảng lớn / lịch tổng). Đề xuất: **bề rộng đổi tức thì, chữ mục mờ / trượt vào 200ms**. Phương án khác: hiệu ứng `width` 200ms (mượt hơn mắt, chấp nhận reflow; vẫn không tính CLS vì do người dùng bấm).
- [ ] **TQ-2 – Cookie thay cho script `<head>` để nhớ sidebar.** Đề xuất: **cookie `sfc-sidebar`** đọc ở server (0 byte cho trang công khai, không đụng `<html>`). Phương án khác: localStorage + script `<head>` giống `sfc-theme` (thêm ~200 B nội tuyến mọi trang, thêm thuộc tính trên `<html>`).
- [ ] **TQ-3 – Trang có `loading.tsx` (`/account`, `/account/bookings`).** URL đổi ngay khi skeleton hiện nên thanh kết thúc cùng lúc skeleton xuất hiện (thường < 300ms → không thấy thanh, chỉ thấy skeleton). Đề xuất: **chấp nhận** – skeleton đã là dấu hiệu tải (AC-05.3 "không thay skeleton"). Phương án khác: thanh chạy tiếp tới khi `main h1` thật xuất hiện (tái dùng cách chờ của `RouteTransition`, thêm độ phức tạp).
- [ ] **TQ-4 – Điều hướng bị redirect về đúng trang đang ở.** Không có tín hiệu kết thúc → thanh chạy tới hạn 15 s. Đề xuất: **chấp nhận 15 s** (ca hiếm). Phương án khác: hạ hạn tự ẩn xuống 8 s cho mọi trường hợp.
- [ ] **TQ-5 – Khối nào hiện dần ở trang công khai.** Đề xuất: thẻ cụm sân nổi bật + thẻ môn (`/`), thẻ kết quả (`/venues`), bảng giá (`/venues/[slug]`); **không** lưới giờ trống, ảnh, Hero. Phương án khác: thêm khối "Tiện ích" / thông tin cụm ở `/venues/[slug]`.
- [ ] **TQ-6 – Ngân sách JS trang công khai.** Đề xuất: **≤ 3 KB gzip** JS ban đầu thêm cho `/` và `/venues/[slug]` (ADR-0027). Phương án khác: 0 KB – chỉ mount thanh tải / hiện dần ở khu riêng tư (tức trả lời "không" cho Q7).
