# Thiết kế: Xem ảnh cụm sân phóng to (lightbox)

- **Slug:** `venue-lightbox`
- **Trạng thái:** Đã duyệt (2026-12-15) – chủ dự án duyệt theo đề xuất Q1–Q12 (requirements.md) và TQ-1..TQ-8.
- **Yêu cầu:** [requirements.md](requirements.md)
- **Google Doc:** không dùng
- **Giao diện:** không Figma (chủ dự án bỏ Figma cho lộ trình nâng cấp).
- **ADR:** [ADR-0035](../../adr/0035-khung-xem-anh-tai-luoi-cu-chi-pointer-events-va-back-dong-khung.md)

## 1. Tóm tắt giải pháp

Chỉ sửa frontend (`web/`). **Không đổi API, database, quyền** (đã đối chiếu với code: `GET /api/venues/:slug` đã trả `coverImage` + `gallery`, web dựng `src` / `alt` bằng `resolveVenueImage`; không cần trường mới).

Chức năng có 2 tầng JS:

1. **Tầng 0 (JS ban đầu, ≤ 3 KB):** `venue-photos.tsx` vẫn là **Server Component**, trang vẫn ISR 300 s. Ảnh bìa và ảnh nhỏ được bọc trong `PhotoButton` (Client nhỏ, nhận ảnh `next/image` server làm `children`). Một provider nhỏ `VenuePhotoViewer` giữ trạng thái mở / chỉ số ảnh / nút đã bấm, và tải trước khung xem khi rê chuột, chạm hoặc focus vào ảnh.
2. **Tầng 1 (tải khi cần):** `VenueLightbox` = Radix Dialog có sẵn (thêm prop `overlayClassName`) + dải ảnh + cử chỉ Pointer Events tự viết + Back đóng khung. Nạp bằng `next/dynamic({ ssr: false })`, nên HTML server không có khung xem.

Không thêm thư viện. Không thêm trang trí Noel. Khung xem luôn nền đen 95 %, giống nhau ở cả 6 tổ hợp giao diện.

## 2. API

**Không thêm, không sửa endpoint.** Không cập nhật Postman / OpenAPI.

| Method | Đường dẫn | Quyền | Dùng ở | User story |
| --- | --- | --- | --- | --- |
| GET | `/api/venues/:slug` (qua `getVenue`, ISR 300 s) | công khai | `coverImage`, `gallery`, `name` → danh sách ảnh của khung xem | US-01..05 |

## 3. Database

**Không thay đổi.** Không có migration, không có ERD mới.

## 4. Frontend

| Màn hình | Đường dẫn | Server / Client | Dữ liệu | Ghi chú |
| --- | --- | --- | --- | --- |
| Chi tiết cụm sân (khối ảnh) | `/venues/[slug]` | Server (ISR 300 s) + 2 Client nhỏ (`VenuePhotoViewer`, `PhotoButton`) + 1 Client tải lười (`VenueLightbox`) | `getVenue` có sẵn | SEO không đổi (BR-04): HTML server vẫn có ảnh bìa, bộ ảnh, `alt`, 1 `h1`; không có khung xem trong HTML |

Không màn hình nào cần Figma. Trang này không thuộc nhóm "5 màn hình chính" ở đợt nâng cấp (chủ dự án đã bỏ Figma).

**4 trạng thái:**
- **Rỗng:** không có ảnh thật → không có nút, trang như cũ (AC-01.3).
- **Đang tải:** chunk chưa về → lớp nền đen (fallback của `next/dynamic`); ảnh chưa về → skeleton 16:10.
- **Lỗi:** "Không tải được ảnh" + "Thử lại".
- **Có dữ liệu:** ảnh hiện trong khung xem.

### 4.1 Danh sách ảnh (BR-01) – `venue-photos.tsx` (sửa, Server)

Tính trên server, **giữ đúng bộ lọc hiện có** của `VenuePhotos`:

```ts
const slides: ResolvedVenueImage[] = [...(cover ? [cover] : []), ...photos.map((p) => p.image)];
const offset = cover ? 1 : 0;   // ảnh nhỏ thứ i mở ở chỉ số offset + i
```

- `cover` chỉ có khi là ảnh thật. Minh hoạ SVG (`CoverIllustration`) **không** bọc nút (AC-01.3).
- Tối đa 5 ảnh, vì `MAX_GALLERY_IMAGES = 4` + 1 ảnh bìa. Không cắt thêm.
- `slides.length === 0` → không render `VenuePhotoViewer`; cây DOM giữ y như hiện tại.

**Cấu trúc mới** (chỉ thêm nút bên trong các khung đang có, không đổi khung → CLS 0):

```
VenuePhotoViewer (Client, provider)  images={slides} venueName
  div.flex.min-w-0.flex-col.gap-2                          (như cũ)
    div.relative[data-season-slot=venue-hero-hat]          (như cũ, vẫn đúng 1 con)
      div.relative.aspect-[16/10]...overflow-hidden.rounded-xl[data-cover=photo][data-season-slot=venue-hero-cover]   (như cũ)
        PhotoButton index=0 label="Xem ảnh lớn: <alt>"    → button.absolute.inset-0.cursor-zoom-in
          Image (y như cũ: fill, COVER_SIZES, quality 60, preload, fetchPriority high, loading eager)
          span[aria-hidden] biểu tượng phóng to (lucide ZoomIn, server) – góc DƯỚI PHẢI
    ul[aria-label="Bộ ảnh cụm sân"].grid.grid-cols-4.gap-2  (như cũ)
      li.relative.aspect-[16/10].overflow-hidden.rounded-lg.border.bg-muted  (như cũ)
        PhotoButton index=offset+i label="Xem ảnh lớn: <alt>"
          Image (y như cũ: GALLERY_SIZES, lazy)
```

- **Không đổi:** `COVER_SIZES`, `GALLERY_SIZES`, `VENUE_PRIORITY_IMAGE_QUALITY`, `preload`, `fetchPriority="high"`, `alt`, `data-cover`, `data-season-slot="venue-hero-hat" | "venue-hero-cover"`, `ul aria-label`.
- `VenuePhotoViewer` bọc **ngoài** div gốc. Provider chỉ render `children`, không thêm phần tử DOM, nên test `hat.children.length === 1` vẫn đúng.
- **Biểu tượng phóng to (Q9):**
  - `span.pointer-events-none.absolute.right-2.bottom-2.grid.size-9.place-items-center.rounded-full.bg-black/55.text-white` + `ZoomIn` `size-4`, `aria-hidden`.
  - Biểu tượng nằm trong nút, nên bấm vào nó cũng mở khung.
  - 36 px ≥ 32 px. Biểu tượng trắng trên `black/55` phủ lên ảnh trắng nhất ≈ 4,7:1 (≥ 3:1 cho thành phần không phải chữ).
  - Góc dưới phải nên tránh mũ (trên trái) và tuyết đọng (trên phải).
- **Không dùng `data-tour`** ở khối ảnh (hiện không có), và không thêm.

### 4.2 `PhotoButton` + `VenuePhotoViewer` – `features/browse/components/venue-photo-viewer.tsx` (mới, Client, JS ban đầu)

```ts
"use client";
type ViewerImage = { src: string; alt: string };
export function VenuePhotoViewer(props: { images: ViewerImage[]; venueName: string; children: ReactNode })
export function PhotoButton(props: { index: number; label: string; className?: string; children: ReactNode })
export const loadLightbox = () => import("../lightbox/venue-lightbox");   // một nơi duy nhất gọi import()
```

- **Trạng thái:** `{ open: boolean; index: number }` + `mounted` (lần mở đầu tiên đặt `true`, sau đó giữ để Radix chạy hiệu ứng đóng) + `triggerRef` (nút đã bấm).
- **`PhotoButton`:** `<button type="button" aria-label={label}>`.
  - `onClick` → `open(index, e.currentTarget)`.
  - `onPointerEnter`, `onFocus`, `onTouchStart` (passive) → `loadLightbox()` (chỉ gọi 1 lần, giữ Promise).
  - Enter / Space mở được nhờ hành vi gốc của `button` (AC-01.2).
- **Lớp của nút:** `absolute inset-0 block cursor-zoom-in outline-none`.
  - Hiệu ứng ảnh nhỏ: `[&_img]:motion-safe:transition-[scale] [&_img]:duration-200 hover:[&_img]:scale-[1.03]`. Dùng thuộc tính `scale`, chỉ cho ảnh nhỏ (truyền qua `className`).
  - **Vòng focus vẽ bằng `::after`**: `after:pointer-events-none after:absolute after:inset-0 after:z-[3] after:rounded-[inherit] focus-visible:after:shadow-[inset_0_0_0_3px_var(--ring),inset_0_0_0_5px_var(--background)]`.
  - Vì sao dùng `::after`: khung ảnh `overflow-hidden` sẽ cắt `outline` vẽ ra ngoài. Còn `box-shadow` trên chính nút thì bị ảnh (con của nút) vẽ đè.
  - Nút **không** đặt `z-index` / `transform`, nên không tạo ngữ cảnh xếp lớp. `::after` với `z-[3]` vì vậy so trực tiếp với mũ (`::before`, `z-index: 2`) trong cùng ngữ cảnh, và được vẽ **đè lên phần mũ nằm trong khung** (AC-05.1).
  - Nếu đặt `z-index` cho cả nút thì ảnh sẽ che mất mũ. **Cấm**, có test kiểm.
- **Mũ không chặn bấm:** mũ có `pointer-events: none` (noel.css), nên bấm vào vùng mũ đè lên ảnh vẫn trúng nút.
- **Lười:** `const Lightbox = dynamic(loadLightbox, { ssr: false, loading: LightboxLoading })`, chỉ render khi `mounted`.
  - `LightboxLoading` = `div.fixed.inset-0.z-[100].bg-black/95` + vòng xoay `motion-safe:animate-spin` (`aria-hidden`). Lớp này hiện ngay trong khung hình kế tiếp sau khi bấm, nên đạt "≤ 0,3 s" kể cả khi chunk chưa về.
- **Kiểm tĩnh:** file này **không** được import tĩnh `radix-ui`, `@/components/ui/dialog` hay `../lightbox/*`; chỉ được dùng `import()`. Thêm vào test kiểm tĩnh (FE-1).

### 4.3 Khung xem – `features/browse/lightbox/venue-lightbox.tsx` (mới, Client, tải lười)

```ts
export default function VenueLightbox(props: {
  images: ViewerImage[]; venueName: string;
  open: boolean; startIndex: number;
  onOpenChange: (open: boolean) => void;
  returnFocusTo: RefObject<HTMLButtonElement | null>;
})
```

**Dialog toàn màn hình.** `FULLSCREEN_DIALOG_NARROW` (admin-analytics / pricing) **không dùng được**: lớp này chỉ toàn màn hình khi < 640 px, còn từ 640 px là hộp giữa màn hình có nền `popover`. Vì vậy:

- `dialog.tsx` (sửa nhỏ, tương thích ngược): `DialogContent` nhận thêm prop tuỳ chọn `overlayClassName`, truyền cho `DialogOverlay`. Không đổi giá trị mặc định nào.
- Hằng mới trong `lightbox/lightbox-layout.ts`:
  - `LIGHTBOX_OVERLAY = "z-[100] bg-black/95 dark:bg-black/95 supports-backdrop-filter:backdrop-blur-none data-open:duration-200 data-closed:duration-150 motion-reduce:data-open:animate-none motion-reduce:data-closed:animate-none"`
  - `LIGHTBOX_CONTENT = "inset-0 top-0 left-0 z-[100] flex h-dvh max-h-dvh w-full max-w-full translate-x-0 translate-y-0 flex-col gap-0 rounded-none bg-transparent p-0 text-white ring-0 sm:max-w-full data-open:duration-200 data-closed:duration-150 motion-reduce:data-open:animate-none motion-reduce:data-closed:animate-none overscroll-contain"`
  - Mở: mờ dần + phóng từ 95 %, 200 ms (lấy từ `zoom-in-95` có sẵn). Đóng: 150 ms. Đạt AC-04.4.
- `<DialogContent showCloseButton={false} aria-describedby={undefined} data-lightbox ...>`. Có `DialogTitle className="sr-only"` = "Ảnh cụm sân {venueName}" (AC-04.3).
- **Focus (AC-04.1, AC-04.2):**
  - Radix lo focus trap và Esc.
  - `onOpenAutoFocus`: để mặc định, focus vào nút đầu tiên là "Đóng". Phím ← → + − 0 bắt ở `onKeyDown` của Content, nên dùng được ngay.
  - `onCloseAutoFocus`: `e.preventDefault(); returnFocusTo.current?.focus({ preventScroll: true })`. Focus về **nút đã bấm để mở**, kể cả khi đã chuyển ảnh. `preventScroll` giữ đúng vị trí cuộn.
- **z-index:** 100 cao hơn mọi lớp của app:

  | Lớp | z |
  | --- | --- |
  | tuyết `season-snow` | 30 |
  | nút chat, BottomNav | 40 |
  | `season-preview-bar` | 45 |
  | khung chat, dialog thường | 50 |
  | `nav-progress`, bong bóng hướng dẫn | 60 |

  Riêng toast sonner có `z-index` mặc định 999999999. Xem mục 4.8 và TQ-2.

**Bố cục (375 px trước):**

```
DialogContent[data-lightbox] (fixed inset-0, flex-col, text-white, touch-action:none)
  header.flex.h-14.items-center.justify-between.px-2  (pointer-events-none; con: pointer-events-auto)
    p[aria-hidden][data-counter].tabular-nums.text-sm.font-medium  "2 / 5"   (ẩn khi chỉ 1 ảnh)
    button "Đóng" (X)  size-11
  div[data-stage].relative.min-h-0.flex-1.overflow-hidden   ← vùng đo kích thước (cử chỉ gắn ở Content)
    div[data-track].flex.h-full  style.transform = translate3d(calc(-index*100% + dx), 0, 0)
      div.slide.flex.size-full.shrink-0.items-center.justify-center (×N; slide khác ảnh đang xem: aria-hidden + inert)
        div[data-frame].relative.aspect-[16/10].w-[min(100%,calc((100dvh-8rem)*1.6))]   ← khung ảnh 16:10
          div[data-zoom] style.transform = translate3d(x,y,0) scale(s)  (transform-origin: center)
            Image fill sizes="100vw" quality 75 object-contain alt  (chỉ render cho index-1..index+1)
          Skeleton (bg-white/10 motion-safe:animate-pulse) khi chưa load
          Lỗi: "Không tải được ảnh" + button "Thử lại"
  footer.flex.h-16.items-center.justify-center.gap-2  (pointer-events-none; con: pointer-events-auto)
    button "Ảnh trước" ‹  | button "Thu nhỏ" − | button "Phóng to" + | button "Ảnh sau" ›   (size-11)
  div[role=status][aria-live=polite].sr-only   ← announcer
```

- **≥ 640 px:** "Ảnh trước" / "Ảnh sau" chuyển ra hai mép giữa (`sm:absolute sm:top-1/2 sm:left-2 / sm:right-2 sm:-translate-y-1/2`). Footer chỉ còn 2 nút phóng to / thu nhỏ.
  - Ở 375 px dọc, ảnh rộng 100 % (cao ≈ 234 px), còn nhiều chỗ trống phía dưới, nên 4 nút nằm ở footer, **không che ảnh** (AC-02.5).
- **Nút:** `size-11 rounded-full bg-black/60 ring-1 ring-white/25 text-white hover:bg-black/80`.
  - Focus: `focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white` (màu cố định, không dùng `--ring` / `--chalk` vì Noel có thể đổi biến).
  - Nút đặt trên nền đen nên tương phản ≥ 4,5:1 ở mọi tổ hợp. "2 / 5" trắng trên đen 95 % ≈ 19:1.
- **Đầu / cuối (AC-02.2, Q7):** `aria-disabled="true"` + `opacity-40`, vẫn nhận Tab, bấm không làm gì. Tương tự "Thu nhỏ" ở 1x, "Phóng to" ở 3x.
- **1 ảnh (AC-01.4, Q8):** không render counter và 2 nút chuyển ảnh; vuốt / ← → không làm gì. Tab đi vòng: Đóng → Thu nhỏ → Phóng to.
- **Ảnh lớn (AC-02.3, BR-01):**
  - `next/image` `fill` `sizes="100vw"` `quality={75}` `object-contain`, `loading="eager"` cho 3 slide index−1..index+1. Đây là cách **tải trước ảnh kề**: slide kề đã có trong DOM, chỉ nằm ngoài khung nhìn.
  - Slide xa hơn chưa render ảnh. Tối đa 5 ảnh nên nhiều nhất 3 ảnh tải cùng lúc.
  - Nguồn tối đa 1600 px. Trình tối ưu ảnh của Next không phóng to, nên `w=1920/3840` vẫn trả 1600 px.
  - Ở 375 px DPR 3, mức 1x lấy bản 1200 px; phóng 3x thì ≈ 1 điểm ảnh nguồn / 1 px CSS. Đây đúng là lý do giới hạn 3x (Q1).
- **Skeleton / lỗi (AC-02.3, AC-02.4):** mỗi slide giữ `status: "loading" | "loaded" | "error"` + `attempt`.
  - `onLoad` → loaded. `onError` → error.
  - "Thử lại" → `attempt + 1` (đổi `key` của `Image` để tải lại) và về loading.
  - Khung 16:10 cố định nên số thứ tự, nút và bố cục không nhảy.
- **Xoay màn hình (AC-02.5):** khung ảnh tính bằng CSS (`w-[min(100%,…)]` + `aspect`), tự vừa lại và giữ ảnh đang xem.
  - `resize` / `orientationchange` → đặt lại zoom về 1x (pan cũ không còn đúng kích thước).

**Chuyển ảnh (AC-02.1, BR-03):**
- Track `transition: transform 250ms ease-out` (`motion-safe:`), tắt trong lúc kéo.
- `goTo(i)`: kẹp `0..N-1`, đặt zoom về 1x (AC-03.3) rồi cập nhật announcer.

**Bàn phím (bắt ở `onKeyDown` của Content):**

| Phím | Hành động |
| --- | --- |
| `ArrowLeft` / `ArrowRight` | ảnh trước / sau (kể cả khi đang phóng, khi đó zoom về 1x), xem TQ-4 |
| `+`, `=` | bước phóng to 1x → 2x → 3x, quanh tâm |
| `-`, `_` | bước thu nhỏ 3x → 2x → 1x, kẹp lại pan |
| `0` | về 1x |
| `Escape` | đóng (Radix), kể cả đang phóng |

Bỏ qua khi có `ctrlKey` / `metaKey` / `altKey`, để không chặn phím tắt trình duyệt.

**Đọc một lần (AC-04.3, BR-06):**
- Announcer: `div role="status" aria-live="polite" className="sr-only"`.
- Khi mở và mỗi lần đổi chỉ số: đặt `""`, rồi ở `requestAnimationFrame` kế tiếp đặt `"Ảnh {i+1} trên {N}: {alt}"` (cách của `ScanAnnouncer` ui-polish-2). Có rAF thì lần mở đầu vẫn được đọc dù vùng live vừa được gắn vào DOM.
- Counter hiển thị `aria-hidden` nên không bị đọc trùng. Content **không** có `aria-describedby`.
- 1 ảnh: vẫn đọc "Ảnh 1 trên 1: {alt}" (TQ-8).

### 4.4 Cử chỉ – `lightbox/use-zoom-gestures.ts` + `lightbox/zoom-math.ts` (mới)

**Hàm thuần `zoom-math.ts`** (unit test ở môi trường node). Toạ độ tính so với tâm khung ảnh:

| Hàm | Nội dung |
| --- | --- |
| `MIN_SCALE = 1`, `MAX_SCALE = 3`, `ZOOM_STEPS = [1, 2, 3]`, `DOUBLE_TAP_SCALE = 2`, `SWIPE_PX = 50`, `AXIS_LOCK_PX = 10`, `TAP_SLOP_PX = 10`, `DOUBLE_TAP_MS = 300`, `DOUBLE_TAP_PX = 30`, `SNAP_TO_ONE = 1.05` | hằng (BR-03) |
| `clampScale(s)` | kẹp 1..3 |
| `clampPan({x,y,s}, frame:{w,h}, stage:{w,h})` | `|x| ≤ max(0, (s·w − stage.w)/2)`, tương tự `y`: ảnh không bị kéo ra ngoài mép (AC-03.1) |
| `zoomAt(t, nextScale, p)` | giữ điểm `p` đứng yên: `x' = p.x − (p.x − t.x)·(s'/s)` (tương tự y), rồi `clampPan` |
| `pinch(t0, start:{d,mid}, now:{d,mid})` | `s' = clampScale(t0.s · now.d / start.d)`, neo tại `start.mid` + dịch theo `now.mid − start.mid`, rồi kẹp |
| `stepUp(s)` / `stepDown(s)` | bậc kế tiếp trong `ZOOM_STEPS` (2,4 → 3; 2,4 → 2) |
| `swipeResult(dx, dy, index, count)` | `"next" \| "prev" \| "stay"`: cần `|dx| ≥ 50` và `|dx| > |dy|`; ở đầu / cuối danh sách thì "stay" |
| `isDoubleTap(prev, now)` | 2 lần chạm ≤ 300 ms và cách nhau ≤ 30 px |

**Máy trạng thái của hook** (gắn vào Content của dialog, bỏ qua nút / liên kết, để chạm vào nền, header, footer trống cũng đóng được; CSS `touch-action: none`; con trỏ do `setPointerCapture` giữ; `lostpointercapture` coi như huỷ cử chỉ):

```mermaid
stateDiagram-v2
    [*] --> idle
    idle --> pending: pointerdown (1 ngón / chuột)
    pending --> swipe: di > 10px, ngang trội, scale = 1
    pending --> pan: di > 10px, scale > 1
    pending --> idle: pointerup không di (tap) → kiểm double-tap / bấm nền
    idle --> pinch: 2 pointer
    pending --> pinch: pointer thứ 2 xuống
    swipe --> pinch: pointer thứ 2 xuống (bỏ swipe, track về chỗ)
    pan --> pinch: pointer thứ 2 xuống
    swipe --> idle: pointerup → swipeResult (next/prev/stay), track chạy 250ms
    pan --> idle: pointerup (đã kẹp)
    pinch --> panAfterPinch: còn 1 ngón, scale > 1
    pinch --> waitLift: còn 1 ngón, scale = 1 (KHÔNG swipe tới khi nhấc hết)
    panAfterPinch --> idle: nhấc ngón
    waitLift --> idle: nhấc ngón
    pinch --> idle: nhấc cả 2 (scale < 1,05 → snap về 1x, 200ms)
    swipe --> idle: pointercancel (track về chỗ)
    pan --> idle: pointercancel
    pinch --> idle: pointercancel (snap nếu < 1,05)
```

Quy tắc:
- **Đang phóng (> 1x):** 1 ngón hoặc chuột kéo = **pan**, không bao giờ chuyển ảnh (AC-03.1). Không "chuyền" sang ảnh kế khi đã kéo tới mép ảnh (TQ-7).
- **Ở 1x:** kéo ngang = **swipe**. Track đi theo ngón (`dx`); ở ảnh đầu / cuối thì cản lại (`dx / 3`). Kéo dọc trội thì bỏ qua (không có vuốt xuống để đóng).
- **Pointer thứ 3 trở đi** bị bỏ qua.
- **Tap:** hai lần trong 300 ms / 30 px = double-tap, áp cho cả chuột (bấm đúp) lẫn chạm. Ở 1x → `zoomAt(2, điểm chạm)`; ở > 1x → về 1x. Có 200 ms `transition` (`motion-safe`).
  - Tap đơn rơi **ngoài khung ảnh** (`[data-frame]`, vào nền đen hoặc vùng trống của header / footer) và đang ở 1x → **đóng** (AC-04.1). Chờ 300 ms để chắc đó không phải double-tap. Đổi lại, đóng bằng bấm nền trễ 0,3 s (chấp nhận được; không ảnh hưởng nút Đóng).
  - Tap đơn trên ảnh không làm gì.
- **Chuột:** kéo bằng chuột ở 1x cũng chuyển ảnh (cùng logic). Con lăn **không** phóng (Q2). `wheel` có `ctrlKey` (pinch trên touchpad, Ctrl + lăn) thì `preventDefault` (listener không passive), để **trang không bị phóng** (AC-03.4).
- **Chống trang bị phóng / cuộn (AC-03.4):**
  - `touch-action: none` trên Content.
  - `overscroll-behavior: contain`.
  - Radix `RemoveScroll` khoá cuộn trang.
  - iOS Safari: thêm `gesturestart` / `gesturechange` `preventDefault`, và `touchmove` khi `touches.length > 1` `preventDefault`. Hai listener này không passive, gắn trên Content, gỡ khi đóng.
- **Hiệu năng:** cập nhật `transform` qua `ref.style` trong `requestAnimationFrame`, không `setState` mỗi `pointermove`. Chỉ `setState` khi kết thúc cử chỉ (để cập nhật `aria-disabled` của nút +/−). Chỉ dùng `transform`, có `will-change: transform` khi đang kéo.
- **Nút / phím +/−/0** dùng `stepUp` / `stepDown` quanh tâm (`p = {0,0}`).
- **Kích thước** `frame` / `stage` đọc bằng `getBoundingClientRect` lúc bắt đầu cử chỉ. Hàm đo được truyền vào hook, để test thay được.

### 4.5 Back điện thoại đóng khung (Q4) – `lightbox/use-back-to-close.ts` (mới)

Dùng **một mục lịch sử cùng URL**: không đổi đường dẫn, không thêm `#` hay `?`, nên ISR và SEO không đổi.

```mermaid
sequenceDiagram
    participant U as Khách
    participant L as VenueLightbox
    participant H as window.history
    participant N as Next App Router
    U->>L: bấm ảnh (open = true)
    L->>H: pushState({ sfcLightbox: id }, "")  (không truyền url)
    Note over H,N: Next đã vá pushState: tự chép trạng thái nội bộ (__NA) vào mục mới, URL giữ nguyên
    alt Đóng bằng Back
        U->>H: Back
        H-->>N: popstate (mục cũ, cùng URL, có __NA) → không tải lại
        H-->>L: popstate, state.sfcLightbox !== id
        L->>L: onOpenChange(false) (không gọi back lần nữa)
    else Đóng bằng Esc / nút Đóng / bấm nền
        L->>L: onOpenChange(false)
        L->>H: state.sfcLightbox === id → history.back(), đặt pendingBack = true
        H-->>L: popstate → pendingBack = false (bỏ qua)
    end
    L->>U: focus về nút đã bấm (preventScroll), vị trí cuộn giữ nguyên
```

- **Mở lại khi `back()` chưa xong** (đóng bằng Esc rồi bấm ảnh ngay): nếu `pendingBack` còn đang chờ thì hoãn `pushState` tới khi nhận `popstate`. Nếu không hoãn, popstate của lần đóng trước sẽ đóng luôn khung mới.
- **Chỉ gọi `back()` khi `history.state?.sfcLightbox === id`.** Nhờ vậy không lùi nhầm trang khi trạng thái lịch sử đã bị nơi khác đổi.
- **Vị trí cuộn:**
  - Lưu `scrollY` lúc mở. Sau khi đóng, nếu lệch > 1 px thì `window.scrollTo({ top, behavior: "instant" })`.
  - Đây là phòng hờ: Radix `RemoveScroll` không đổi `scrollY`, nhưng `popstate` có thể kích hoạt khôi phục cuộn của trình duyệt.
- **Tải lại trang khi đang mở:** khung đóng, nhưng mục lịch sử thừa vẫn còn, nên lần Back kế tiếp "không làm gì" (vẫn cùng URL). **Forward** sau khi đóng bằng Back cũng không mở lại khung. Chấp nhận (TQ-3).
- Bấm ảnh khi chunk chưa về rồi Back ngay: chưa `pushState`, nên Back rời trang như bình thường. Chấp nhận.

### 4.6 Hiệu ứng và giảm chuyển động (AC-04.4, BR-03)

| Phần | Bình thường | `prefers-reduced-motion: reduce` |
| --- | --- | --- |
| Nền + khung mở / đóng | `fade` + `zoom-in-95` 200 ms / `fade-out` 150 ms (tw-animate có sẵn, chỉ `opacity` / `transform`) | `motion-reduce:data-open:animate-none motion-reduce:data-closed:animate-none` (giống `MENU_CONTENT_MOTION`) |
| Chuyển ảnh | track `transform` 250 ms `ease-out` | `motion-reduce:transition-none` |
| Phóng bằng nút / double-tap / snap | `transform` 200 ms | tức thì |
| Kéo / chụm | không transition (đi theo ngón) | như bên trái |
| Skeleton | `motion-safe:animate-pulse` | nền xám tĩnh |
| Hover ảnh nhỏ | `scale` 1,03, 200 ms | không |

Hằng thời lượng thêm vào `MOTION_MS` (`lib/motion-timing.ts`): `lightboxOpen: 200`, `lightboxClose: 150`, `lightboxSlide: 250`, `lightboxZoom: 200`. Test so số với lớp CSS.

### 4.7 Noel và 6 tổ hợp (AC-05.1..3, BR-05)

- **Trên trang:**
  - Mũ (`venue-hero-hat::before`, trên trái, `z-index: 2`, `pointer-events: none`) và tuyết đọng (`venue-hero-cover::after`, trên phải, `z-index: 1`) **không đổi**, `noel.css` **không sửa**.
  - Biểu tượng phóng to nằm dưới phải nên không giao 2 vùng này. Ở 375 px, khung bìa ≈ 343 × 214 px; mũ tối đa 48 × 38 px, tuyết 96 × 44 px, biểu tượng 36 px ở góc đối diện.
  - Vòng focus `::after z-[3]` vẽ đè phần mũ nằm trong khung (mục 4.2).
- **Khung xem không trang trí:**
  - Content / overlay không mang `data-season-*`.
  - Màu chỉ dùng `black` / `white` cố định, không dùng biến theme hay biến mùa, nên giống nhau ở cả 6 tổ hợp + `TOGGLE` (Q10).
  - Tuyết rơi (z 30), nút chat (40), khung chat (50) đều nằm dưới z 100.
  - Radix đặt `aria-hidden` cho phần còn lại của trang, và `pointer-events: none` trên `body`.
- **Móc phải giữ:**
  - `data-season-slot="venue-hero-hat"` (vẫn đúng 1 con);
  - `data-season-slot="venue-hero-cover"`;
  - `data-cover="photo" | "illustration"`;
  - `ul[aria-label="Bộ ảnh cụm sân"]`.

  Test tĩnh `season-slots.test.tsx` và `venue-media-field.test.tsx` (không `dangerouslySetInnerHTML`) vẫn chạy trên `venue-photos.tsx`.

### 4.8 Toast khi khung xem mở (AC-05.2, TQ-2)

Sonner đặt `z-index: 999999999` trên `[data-sonner-toaster]`. Toast đang hiện vì vậy sẽ đè lên khung xem. Thêm vào `globals.css`:

```css
/* venue-lightbox AC-05.2: khung xem ảnh che mọi lớp nổi, kể cả toast */
html:has([data-lightbox]) [data-sonner-toaster] { visibility: hidden; }
```

Đóng khung thì toast còn hạn hiện lại. Trên trang công khai, toast chỉ đến sau thao tác của khách, mà trong lúc khung mở trang phía sau đã bị chặn thao tác, nên gần như không mất thông báo nào.

### 4.9 Danh sách file

| File | Mới / sửa | Server / Client |
| --- | --- | --- |
| `web/src/features/browse/components/venue-photos.tsx` | sửa: `slides`, bọc `VenuePhotoViewer`, `PhotoButton`, biểu tượng phóng to | Server |
| `web/src/features/browse/components/venue-photo-viewer.tsx` | mới: provider, `PhotoButton`, `loadLightbox`, `LightboxLoading` | Client (JS ban đầu) |
| `web/src/features/browse/lightbox/venue-lightbox.tsx` | mới (mục 4.3) | Client lười |
| `web/src/features/browse/lightbox/lightbox-layout.ts` | mới: `LIGHTBOX_OVERLAY`, `LIGHTBOX_CONTENT`, `LIGHTBOX_SIZES = "100vw"` | thuần |
| `web/src/features/browse/lightbox/zoom-math.ts` | mới (mục 4.4) | thuần |
| `web/src/features/browse/lightbox/use-zoom-gestures.ts` | mới (mục 4.4) | Client lười |
| `web/src/features/browse/lightbox/use-back-to-close.ts` | mới (mục 4.5) | Client lười |
| `web/src/components/ui/dialog.tsx` | sửa: prop `overlayClassName` cho `DialogContent` | Client |
| `web/src/lib/motion-timing.ts` | sửa: 4 hằng `lightbox*` | thuần |
| `web/src/app/globals.css` | sửa: ẩn toaster khi `[data-lightbox]` có mặt | CSS |
| `web/scripts/chunk-sizes.mjs` | sửa: thêm marker khung xem + Radix Dialog | script |
| `docs/lighthouse.md` | thêm mục `venue-lightbox` (số đo trước / sau) | tài liệu |

## 5. Ngân sách hiệu năng (BR-02, AC-05.4)

**Đã kiểm khi thiết kế:**

| Phần | Nội dung | Ước lượng gzip | Ngân sách |
| --- | --- | --- | --- |
| JS ban đầu `/venues/[slug]` | `VenuePhotoViewer` + `PhotoButton` + vỏ `next/dynamic` (runtime `next/dynamic` đã có ở trang vì `LazyToaster` dùng). Nhãn `aria-label` tính trên server nên không thành chuỗi trong JS | **~1–1,5 KB** | **≤ 3 KB: đạt** (BR-02 giữ nguyên) |
| Khung xem – phần riêng | `venue-lightbox` + `zoom-math` + 2 hook + 5 icon lucide (X, ChevronLeft/Right, ZoomIn/Out) | **~5–6 KB** | **≤ 8,5 KB** (TQ-1; nâng từ 7 KB ngày 2026-12-18; đo 8,2 KB sau review) |
| Radix Dialog (chunk dùng chung) | FocusScope, DismissableLayer, Portal, Presence, RemoveScroll… Lần đo trước: **6,7 KB** (2026-10) và **10,9 KB** (2026-11), mục chat trong `docs/lighthouse.md` | 7–11 KB | tính riêng, chỉ tải 1 lần (khung chat cũng dùng) |
| Tổng khi "nguội" (lần bấm đầu, chưa mở chat) | riêng + Radix Dialog | **~12–17 KB** | BR-02 ghi ≤ 15 KB, **có thể vượt** vì Radix → TQ-1 |

- **Không thêm phụ thuộc.** Kiểm bằng `git diff main -- web/package.json`: không có `dependencies` mới.
- **Cách đo** (FE-9), giống ui-polish-2:
  1. Trên `main` và trên branch: `cd web && npm run build && npx next start -p 5602`, có API + seed chạy (cụm `nha-thi-dau-binh-minh` có ảnh bìa + 3 ảnh, nên khối ảnh có render). Sau đó chạy `npm run size`.
  2. "JS ban đầu `/venues/nha-thi-dau-binh-minh`" trước / sau → hiệu ≤ 3 KB.
  3. `chunk-sizes.mjs` thêm 2 marker:
     - `"Khung xem ảnh cụm sân: phần riêng (nạp khi rê / chạm / bấm ảnh)": ["Không tải được ảnh"]` – chuỗi literal trong `venue-lightbox.tsx`;
     - `"Radix Dialog (chunk dùng chung)": ["focusScope.autoFocusOnMount"]` – tên sự kiện literal của Radix FocusScope, không bị minify đổi tên. Nếu không thấy chunk thì ghi "không xác định" và đo bằng DevTools (tab Network, lọc JS, bấm ảnh lần đầu).
  4. Ghi vào `docs/lighthouse.md` mục `venue-lightbox`.
- **Khung xem hiện ≤ 0,3 s:**
  - Fallback `LightboxLoading` (nền đen) hiện ngay khi bấm.
  - Chunk thường đã về trước khi bấm, nhờ tải trước khi rê chuột / chạm / focus.
  - E2E đo từ lúc bấm tới lúc `[data-lightbox]` hoặc fallback hiện (`performance.now()` trong `evaluate`), ≤ 300 ms.
- **LCP:** ảnh bìa giữ nguyên thuộc tính. Nút không tạo request ảnh mới. Ảnh lớn của khung xem chỉ tải khi mở.
- **CLS = 0:**
  - Nút `absolute inset-0` nằm trong khung có sẵn.
  - Khoá cuộn ở máy tính có thanh cuộn: Radix (`react-remove-scroll-bar`) bù `margin-right` cho `body`, nên nội dung trong luồng không xê dịch. E2E so `boxOf('h1')`, `boxOf('[data-cover]')` trước khi mở và trong lúc mở (1280 px), chênh ≤ 0,5 px. Thêm `measureCls` quanh tải trang + mở / đóng.
  - Phần tử `fixed` (nút chat) có thể nhích bằng bề rộng thanh cuộn, nhưng nằm dưới lớp đen 95 % (mục 7).
- **Lighthouse:** đo trên production sau merge, Mobile, trung vị 3 lần, `/venues/nha-thi-dau-binh-minh`, mặc định + Noel `SITE_FX`, Sáng + Tối (noel-nang-cao BR-09). Dưới 90 → mở bugfix.

## 6. Cách kiểm

### 6.1 Unit (Vitest; component dùng `// @vitest-environment jsdom`)

- `zoom-math.test.ts` (node):
  - `clampScale`;
  - `clampPan` (ảnh nhỏ hơn khung → 0; 2x, 3x đúng biên);
  - `zoomAt` giữ điểm neo (toạ độ màn hình của `p` không đổi);
  - `pinch` (gấp đôi khoảng cách → 2x; gấp 4 → kẹp 3x; thu → kẹp 1x);
  - `stepUp` / `stepDown` (1→2→3→3, 2,4→3, 2,4→2);
  - `swipeResult` (49 px stay, 50 px next, dọc trội stay, đầu / cuối stay);
  - `isDoubleTap` (300 / 301 ms, 30 / 31 px).
- `venue-photos.test.tsx` (sửa, 5 test cũ giữ nguyên **không sửa**). Thêm:
  - có ảnh bìa + 3 ảnh nhỏ → 4 `button` với `aria-label` "Xem ảnh lớn: <alt>";
  - minh hoạ → không có `button` trong `[data-cover=illustration]`; minh hoạ + 2 ảnh nhỏ → 2 nút, chỉ số 0, 1;
  - không ảnh → không `button`;
  - ảnh bìa vẫn `fetchpriority=high`, `sizes=COVER_SIZES`;
  - `hat.children.length === 1`;
  - biểu tượng `aria-hidden`;
  - không có `[role=dialog]` trong render;
  - nút ảnh bìa **không** có lớp `z-` (giữ mũ trên ảnh).
- `venue-photo-viewer.test.tsx`:
  - `vi.mock("../lightbox/venue-lightbox")` bằng component giả ghi lại props;
  - bấm ảnh nhỏ thứ 2 khi có bìa → `startIndex = 2`;
  - `pointerenter` / `focus` gọi `import` 1 lần (spy `loadLightbox`);
  - Enter / Space mở;
  - `returnFocusTo` là nút đã bấm.
- `venue-lightbox.test.tsx` (Radix chạy trong jsdom):
  - mở ở chỉ số 1 / 5 → counter "2 / 5" có `aria-hidden`, dialog tên "Ảnh cụm sân Sân A";
  - announcer (sau rAF, `vi.useFakeTimers` / `waitFor`) đúng "Ảnh 2 trên 5: …" **1 lần**;
  - nút sau → "3 / 5"; ở đầu / cuối có `aria-disabled` và bấm không đổi;
  - phím ← → + − 0;
  - 1 ảnh: không counter, không nút chuyển;
  - `fireEvent.error(img)` → "Không tải được ảnh" + "Thử lại" → về skeleton;
  - đóng → focus về nút giả truyền vào;
  - trong dialog không có `[data-season-slot]` / `[data-season-part]`;
  - chỉ slide index±1 có `img`.
- `use-zoom-gestures.test.tsx`:
  - giả `PointerEvent` bằng `fireEvent.pointerDown/Move/Up(el, { pointerId, pointerType, clientX, clientY, isPrimary })`;
  - polyfill `setPointerCapture` / `releasePointerCapture` / `hasPointerCapture` trong file test (jsdom 26 thiếu);
  - hàm đo giả trả `stage 375×600`, `frame 375×234`;
  - kéo trái 60 px ở 1x → `onNext`; 40 px → không;
  - double-tap → scale 2 tại điểm chạm; double-tap lần nữa → 1;
  - chụm 2 pointer (khoảng cách ×2) → 2; ×4 → 3;
  - đang 2x kéo 200 px → pan bị kẹp, **không** `onNext`;
  - sau chụm còn 1 ngón ở 1x → không swipe;
  - `pointercancel` → về chỗ;
  - tap nền ngoài khung ở 1x → `onClose` sau 300 ms; tap trên khung → không.
- `use-back-to-close.test.tsx`:
  - spy `history.pushState` / `back`;
  - mở → `pushState` 1 lần **không có url**;
  - `dispatchEvent(new PopStateEvent("popstate", { state: null }))` → `onClose`, không gọi `back`;
  - đóng bằng Esc → `back` 1 lần;
  - mở lại khi `pendingBack` → `pushState` chỉ sau popstate;
  - `history.state` lạ → không `back`.
- `dialog.test.tsx` (mới, nhỏ): `overlayClassName` gắn vào overlay; không truyền → lớp cũ y nguyên.
- Kiểm tĩnh (thêm vào `features/browse/lightbox/lazy-isolation.test.ts`): `venue-photo-viewer.tsx` và `venue-photos.tsx` không có `from "radix-ui"`, `from "@/components/ui/dialog"`, `from "../lightbox/` (chỉ `import(`). `venue-photos.tsx` không có `"use client"`.

### 6.2 E2E (Playwright, **chỉ chạy ở CI**) – `web/e2e/venue-lightbox.spec.ts` (+ `venue-lightbox.mobile.spec.ts` cho 375 px)

Dữ liệu seed: `nha-thi-dau-binh-minh` có **ảnh bìa + 3 ảnh = 4 ảnh**, nên E2E kiểm "1 / 4", "3 / 4". Trường hợp 5 ảnh do unit test kiểm (xem phát hiện F-3).

Bài học CI phải theo:
- Trong `page.evaluate` **không** gọi hàm Node / helper import, chỉ viết mã nội tuyến.
- Locator đặt trong phạm vi `page.locator("[data-lightbox]")` và dùng `exact: true`. Counter lấy qua `[data-counter]`, không dùng `getByText("2 / 5")` (vì announcer sr-only `role=status` có câu gần giống).
- Trước khi gọi `boxOf(...)`, kiểm `await locator.count()` > 0, vì `boxOf` trả `null` khi không có phần tử.

Kịch bản:
1. **Mở / chuyển / đóng (1280 px):**
   - bấm bìa → "1 / 4", focus trong dialog;
   - bấm ảnh nhỏ thứ 2 → "3 / 4";
   - nút sau / trước, phím ← →, đầu / cuối có `aria-disabled`;
   - Esc → đóng, `toBeFocused()` trên nút ảnh đã bấm (dù đã chuyển ảnh).
2. **Bàn phím:**
   - Tab tới nút ảnh bìa, Enter mở;
   - Tab vòng trong dialog (5 lần quay lại "Đóng"), không ra trang;
   - `+` → scale 2 (đọc `getComputedStyle([data-zoom]).transform`, tách `matrix(a, …)` nội tuyến), `-`, `0`.
3. **Back:**
   - đặt `window.__lightboxMarker = 1` (evaluate), cuộn tới ảnh, mở;
   - `page.goBack()` → dialog đóng, `page.url()` không đổi, marker còn (không tải lại), `scrollY` không đổi;
   - mở lại, đóng bằng Esc → `history.state?.sfcLightbox` là `undefined`, và `history.length` không tăng so với trước khi mở.
4. **Cử chỉ** (375 px, `locator.dispatchEvent("pointerdown" | "pointermove" | "pointerup", { pointerId, pointerType: "touch", isPrimary, clientX, clientY, bubbles: true })`):
   - vuốt trái 80 px → "2 / 4"; vuốt 30 px → giữ;
   - double-tap → scale 2;
   - chụm 2 pointer → scale > 1 và ≤ 3;
   - đang 2x vuốt 120 px → vẫn "2 / 4";
   - `visualViewport.scale === 1` và `scrollY` không đổi.

   Pinch thật của trình duyệt không giả được trong Playwright, nên kiểm tay trên Android Chrome + iOS Safari ở bước nghiệm thu (ghi vào test-cases.md).
5. **Ma trận 8 lần mở** `{ OFF, TOGGLE, SITE, SITE_FX } × { Sáng, Tối }` (giống `ui-polish-2.spec.ts`). Mỗi lần:
   - **Trên trang:**
     - biểu tượng (`[data-cover] [aria-hidden] svg`, `count()` trước) không giao `pseudoBox(hat, "::before")` và `pseudoBox(cover, "::after")`;
     - Noel: `page.mouse.click` vào điểm thuộc cả hộp mũ lẫn hộp bìa → dialog mở;
     - Tab tới nút bìa → `pseudo(button, "::after", "box-shadow")` khác `none` và `z-index` của `::after` (3) > của mũ (2);
     - ngoài mùa không có mũ.
   - **Khung xem:**
     - nền overlay `rgba(0, 0, 0, a)` với `a ≥ 0.9`;
     - `[data-lightbox] [data-season-slot], [data-lightbox] [data-season-part]` count = 0;
     - `document.elementFromPoint(tâm ảnh)` nằm trong `[data-lightbox]` (tuyết / chat không đè);
     - `axeSerious(page)` = [] khi đang mở.
   - SITE_FX thêm: `[data-sonner-toaster]` (nếu có) có `visibility: hidden` khi mở. Gọi toast thử bằng `page.evaluate` không được vì không có API toàn cục, nên chỉ kiểm computed style của toaster (nếu Toaster đã mount).
6. **375 px (mobile spec):**
   - không cuộn ngang khi mở (`expectNoHorizontalScroll`);
   - mọi nút trong dialog ≥ 44 × 44 (`boxOf`);
   - counter và "Đóng" ở dải trên (`y < 64`);
   - ảnh rộng = bề ngang khung nhìn;
   - xoay `setViewportSize(812, 375)` → vẫn đúng ảnh, ảnh vừa khung.
7. **Giảm chuyển động** (`reducedMotion: true`): sau khi bấm, `getAnimations()` trên dialog rỗng; `transition-duration` của track = `0s`.
8. **CLS và LCP:**
   - `measureCls` quanh `page.goto` + mở + đóng = 0;
   - 1280 px: `boxOf("h1")`, `boxOf("[data-cover]")` trước và trong khi mở lệch ≤ 0,5 px;
   - `img` bìa có `fetchpriority="high"`; có `link[rel=preload][as=image]` cho ảnh bìa.
9. **Tải lười:**
   - ghi URL `.js` sau `settle(page)`; trước khi rê chuột, không có request mới;
   - `hover` ảnh bìa → có ≥ 1 request `.js` mới (tải trước);
   - thời gian từ `click` tới khi `[data-lightbox]` hoặc fallback hiện ≤ 300 ms.
10. **SEO** (`request.get`, không chạy JS):
    - HTML có `aria-label="Xem ảnh lớn:`, `<img` của bìa với `alt`, `ul aria-label="Bộ ảnh cụm sân"`, đúng 1 `<h1`;
    - **không** có `role="dialog"` / `data-lightbox`;
    - số thẻ `<img` bằng số ảnh (không nhân đôi).

**Test hiện có phải pass, không sửa:**
- `venue-photos.test.tsx` (5 test), `venue-info.test.tsx`, `season-slots.test.tsx`, `venue-media-field.test.tsx`;
- E2E `noel-nang-cao.spec.ts` (TC-513..516: mũ, tuyết đọng, ngoài mùa), `seasonal-themes.spec.ts` TC-462, `ui-polish-2.spec.ts`, `media-upload*.spec.ts`, `guided-tours.spec.ts`.

## 7. Rủi ro và cách xử lý

| Rủi ro | Cách xử lý |
| --- | --- |
| Mất ISR / SEO vì biến khối ảnh thành client | `venue-photos.tsx` giữ Server; ảnh là `children` server của `PhotoButton`; `ssr:false` cho khung xem; E2E `request.get` + test tĩnh không `"use client"` |
| Mất LCP / preload của ảnh bìa | Không đổi props `Image`; unit test `fetchpriority`, `sizes`; E2E `link[rel=preload]` |
| Mũ Santa bị ảnh che, hoặc vòng focus bị mũ che | Nút không có `z-index` / `transform`; vòng focus là `::after z-[3]`; unit test "không lớp `z-`" + E2E so z-index, điểm bấm vùng mũ |
| JS ban đầu / chunk lười vượt ngân sách | `import()` tách tầng; test tĩnh chặn import tĩnh Radix; `npm run size` trước / sau; Radix đo riêng (TQ-1) |
| Cử chỉ xung đột: vuốt chuyển ảnh khi đang phóng, swipe ngay sau pinch | Máy trạng thái 4.4: pan khi > 1x; `waitLift` sau pinch; unit test từng nhánh |
| Trang bị phóng / cuộn khi chụm (iOS Safari) | `touch-action:none`, `overscroll-behavior:contain`, `gesturestart` + `touchmove` (> 1 ngón) `preventDefault`; kiểm tay trên iOS ở nghiệm thu |
| Back: lệch với router Next (tải lại trang, mất cuộn) | `pushState` không truyền url để Next chép `__NA`; E2E marker còn + `scrollY` giữ; khôi phục `scrollY` phòng hờ |
| Đóng bằng Esc rồi mở lại ngay, popstate cũ đóng nhầm khung mới | `pendingBack` hoãn `pushState`; unit test |
| Mục lịch sử thừa sau khi tải lại khi đang mở | Chấp nhận (TQ-3) |
| Toast sonner (z 999999999) đè khung | CSS `html:has([data-lightbox]) [data-sonner-toaster]{visibility:hidden}` (TQ-2) |
| Phần tử `fixed` (nút chat) nhích bằng bề rộng thanh cuộn khi khoá cuộn ở máy tính | Nằm dưới nền đen 95 %, không tính CLS vì có thao tác gần đó; nội dung trong luồng không xê dịch (E2E). Nếu chủ dự án thấy rõ thì thêm lớp `right-scroll-bar-position` cho nút chat (bugfix riêng) |
| Ảnh lớn tốn dữ liệu di động (tải trước 2 ảnh kề) | Tối đa 3 ảnh ≤ 1600 px q75 (~150–250 KB mỗi ảnh), chỉ khi khách đã mở khung |
| Phân quyền | Trang công khai, không đổi; không có API mới |
| Tiền / múi giờ | Không liên quan (không hiển thị tiền, giờ) |

## 8. Danh sách task

### Backend
- Không có. Không đổi API / DB / quyền, không cập nhật Postman / OpenAPI.

### Frontend (theo thứ tự; mỗi task chạy `npm run lint`, `npm run typecheck`, `npm test` ở `web/`)

- [ ] **FE-1** `lightbox/zoom-math.ts` + hằng `lightbox*` trong `lib/motion-timing.ts`. Test: `zoom-math.test.ts` (mục 6.1). Thêm `lightbox/lazy-isolation.test.ts` (ban đầu kiểm `venue-photos.tsx` không `"use client"`).
- [ ] **FE-2** `components/ui/dialog.tsx`: prop `overlayClassName`. Test: `dialog.test.tsx` (gắn lớp; mặc định không đổi). Chạy lại test các dialog đang có (`token-created-dialog`, pricing, admin-expenses).
- [ ] **FE-3** `venue-photo-viewer.tsx`: provider, `PhotoButton` (aria-label, vòng focus `::after`, tải trước 1 lần), `loadLightbox`, `LightboxLoading`. Lúc này `venue-lightbox.tsx` mới là vỏ (Dialog + Đóng). Test: `venue-photo-viewer.test.tsx`; `lazy-isolation.test.ts` thêm luật import.
- [ ] **FE-4** `venue-photos.tsx`: `slides` + `offset`, bọc provider, `PhotoButton` cho bìa và ảnh nhỏ, biểu tượng phóng to, hover ảnh nhỏ. Giữ mọi móc. Test: `venue-photos.test.tsx` (5 test cũ không sửa + test mới mục 6.1), `venue-info.test.tsx`, `season-slots.test.tsx` pass.
- [ ] **FE-5** `lightbox/venue-lightbox.tsx` + `lightbox-layout.ts`: bố cục 4.3, track + slide index±1, skeleton / lỗi / Thử lại, nút (aria-disabled), counter `aria-hidden`, announcer rAF, bàn phím, 1 ảnh, focus trả về, hiệu ứng + `motion-reduce`. Test: `venue-lightbox.test.tsx`.
- [ ] **FE-6** `lightbox/use-zoom-gestures.ts`: máy trạng thái 4.4, rAF, wheel ctrl, `gesturestart` / `touchmove` iOS, tap nền đóng, resize về 1x. Nối vào lightbox. Test: `use-zoom-gestures.test.tsx`.
- [ ] **FE-7** `lightbox/use-back-to-close.ts`: `pushState` / `popstate` / `back` / `pendingBack` / khôi phục `scrollY`. Nối vào lightbox. Test: `use-back-to-close.test.tsx`.
- [ ] **FE-8** `globals.css`: ẩn toaster khi `[data-lightbox]`. Tự kiểm 6 tổ hợp bằng `npm run dev` (ảnh chụp 375 / 1280 cho review).
- [ ] **FE-9** `scripts/chunk-sizes.mjs` (2 marker); đo trước (main) / sau, ghi `docs/lighthouse.md`; `npm run build` pass.
- [ ] **FE-10** `e2e/venue-lightbox.spec.ts` + `venue-lightbox.mobile.spec.ts` (mục 6.2, 10 nhóm kịch bản). Chạy ở CI cùng toàn bộ `noel-nang-cao*.spec.ts`, `seasonal-themes.spec.ts`, `ui-polish-2.spec.ts`, `media-upload*.spec.ts`. Lighthouse production sau merge.

**Móc phải giữ (kiểm trong review):** `data-season-slot="venue-hero-hat"` (1 con), `"venue-hero-cover"`, `data-cover`, `ul[aria-label="Bộ ảnh cụm sân"]`, `COVER_SIZES`, `GALLERY_SIZES`. Khối ảnh không có `data-tour`, và không thêm.

## 9. Câu hỏi kỹ thuật (TQ) – cần chủ dự án xác nhận khi duyệt

- [ ] **TQ-1 – Ngân sách chunk lười 15 KB gồm cả Radix Dialog?**
  - Radix Dialog là chunk dùng chung, đo trước đây 6,7–10,9 KB; phần riêng của khung xem ước ~5–6 KB, nên tổng "nguội" có thể 12–17 KB.
  - **Đề xuất:** đổi BR-02 thành "phần riêng ≤ **7 KB**; Radix Dialog đo và ghi riêng (chỉ tải 1 lần, chung với khung chat); tổng nguội mục tiêu ≤ **18 KB**". Cách tính này giống mục chat trong `docs/lighthouse.md`. BA sửa BR-02.
  - Phương án khác: tự viết dialog không dùng Radix để ép ≤ 15 KB. Không chọn, vì trái BR-02 ("dùng Dialog có sẵn") và phải tự làm lại focus trap, khoá cuộn.
- [ ] **TQ-2 – Toast nằm dưới khung xem.** Sonner đặt z-index 999999999.
  - **Đề xuất:** ẩn `[data-sonner-toaster]` bằng CSS `:has([data-lightbox])` trong lúc khung mở. Toast còn hạn hiện lại khi đóng.
  - Phương án khác: để toast đè khung (không sửa gì). Khi đó BA bỏ "toast" khỏi AC-05.2.
- [ ] **TQ-3 – Mục lịch sử thừa.** Tải lại trang khi khung đang mở → lần Back kế tiếp không đổi gì (cùng URL). Forward sau khi đóng bằng Back không mở lại khung.
  - **Đề xuất:** chấp nhận; không dùng `#hash` hay deep link (Q3).
- [ ] **TQ-4 – Phím ← → khi đang phóng to.**
  - **Đề xuất:** vẫn chuyển ảnh (đúng AC-02.1, zoom về 1x theo AC-03.3). Người dùng bàn phím phóng to quanh tâm, không pan bằng phím.
  - Phương án khác: khi > 1x thì mũi tên dùng để pan, chuyển ảnh phải về 1x trước. Thêm việc và khác AC-02.1.
- [ ] **TQ-5 – Bấm nền để đóng trễ 0,3 s** (phải chờ xem có phải double-tap không).
  - **Đề xuất:** chấp nhận. Nút "Đóng", Esc, Back vẫn đóng ngay.
- [ ] **TQ-6 – Kéo bằng chuột ở 1x trên máy tính cũng chuyển ảnh** (cùng logic với vuốt).
  - **Đề xuất:** giữ (không tốn thêm code). AC chỉ nêu cho chạm.
- [ ] **TQ-7 – Đang phóng và đã kéo tới mép ảnh: kéo tiếp có chuyển ảnh không?**
  - **Đề xuất:** không. Phải về 1x (double-tap / nút / chụm) rồi mới vuốt, đúng chữ AC-03.1.
- [ ] **TQ-8 – Cụm chỉ có 1 ảnh: câu đọc.**
  - **Đề xuất:** "Ảnh 1 trên 1: <alt>" (vẫn cho biết chỉ có 1 ảnh); counter hiển thị ẩn như AC-01.4.

**Đề nghị BA sửa requirements.md khi duyệt:**
- **BR-02:** ngân sách theo TQ-1.
- **AC-05.2:** câu về toast theo TQ-2.
- **AC-04.1:** ghi rõ "bấm nền đóng sau ≤ 0,3 s" (TQ-5).
- **AC-01.1:** ví dụ "1 / 5" giữ, nhưng ghi chú dữ liệu mẫu chỉ có 4 ảnh / cụm (xem F-3).

## 10. Phát hiện khác với requirements (đọc từ code, 2026-12-15)

- **F-1 – `FULLSCREEN_DIALOG_NARROW` không phải biến thể toàn màn hình:** chỉ toàn màn hình khi < 640 px, từ 640 px là hộp `max-w-md` giữa màn hình. Khung xem dùng hằng riêng `LIGHTBOX_CONTENT` + prop mới `overlayClassName` (mục 4.3).
- **F-2 – Toast có z-index 999999999** (mặc định của sonner), cao hơn mọi lớp có thể đặt hợp lý, nên AC-05.2 "toast nằm dưới" cần xử lý riêng (TQ-2). Tuyết (30), nút chat (40), khung chat (50), bong bóng hướng dẫn (60) đều dưới z 100 của khung xem.
- **F-3 – Dữ liệu seed:** mọi cụm mẫu có **1 ảnh bìa + 3 ảnh = 4 ảnh**, chưa có cụm 5 ảnh. E2E kiểm "x / 4"; trường hợp 5 ảnh do unit test kiểm. Không sửa seed (ngoài phạm vi, tránh làm lệch test media-upload / seed).
- **F-4 – Dialog hiện có nút "Đóng" `lg:size-7` (28 px)** ở máy tính. Khung xem tắt nút này và tự vẽ nút 44 px ở mọi cỡ.
- **F-5 – Radix Dialog đã bật `allowPinchZoom` cho `RemoveScroll`**, nên không tự chặn pinch của trình duyệt. Việc chặn trang bị phóng là do `touch-action: none` + listener iOS (mục 4.4).

## 11. Quyết định kiến trúc

- [ADR-0035](../../adr/0035-khung-xem-anh-tai-luoi-cu-chi-pointer-events-va-back-dong-khung.md): khung xem ảnh tách 2 tầng (nút Client nhỏ bọc ảnh Server + khung tải bằng `import()`); cử chỉ phóng / kéo / vuốt tự viết bằng Pointer Events với hàm thuần có test (không thư viện); Back đóng khung bằng một mục lịch sử cùng URL. Mẫu này dùng lại được cho các khung toàn màn hình khác trên điện thoại.
