# ADR-0025: Cấu hình chủ đề theo mùa nhúng vào HTML qua root layout, script `<head>` cố định áp trước lần vẽ đầu

- **Ngày:** 2026-12-11
- **Trạng thái:** Đề xuất (duyệt cùng `docs/features/seasonal-themes/design.md`; cập nhật cùng ngày cho mức "Cả trang + hiệu ứng" và BR-09 mới)

## Bối cảnh

Chức năng `seasonal-themes` cho Quản lý bật / tắt / đặt lịch chủ đề Noel trong `/admin`, với 3 mức độ: Chỉ nút gạt (`TOGGLE`), Cả trang (`SITE`), Cả trang + hiệu ứng (`SITE_FX`: màu đậm + tuyết rơi toàn trang). Các yêu cầu kéo nhau:

1. **Không nháy (BR-07, AC-02.3):** `<html data-season>` phải có **trước** lần vẽ đầu; màu nhấn / màu đậm không được nháy (BR-09).
2. **Trang công khai vẫn tĩnh / ISR (ADR-0006):** không đọc cookie / header theo người xem; `/venues/[slug]` giữ ISR 300 s.
3. **Hôm nay là ngày nào** chỉ biết ở trình duyệt.
4. **Hiệu năng (BR-09):** Lighthouse ≥ 90 ở mức `SITE` và `SITE_FX`. Chỉ phần nhỏ (biến màu + keyframes, ≈ 1–2 KB) được nằm trong CSS chung quanh năm; phần nặng (SVG, CSS trang trí, script tuyết) chỉ tải khi đúng mùa và đúng mức.
5. **Tuyết (BR-11):** không chặn click, không cuộn ngang, không CLS, dừng khi tab ẩn, không tải khi `prefers-reduced-motion`.

Ràng buộc thêm: CI build web không có API; turbopack đưa mọi `*.css` trong `src/` qua Tailwind (không dùng CSS Module được).

## Các phương án

**Đưa cấu hình tới script trong `<head>`**

1. **Root layout lấy cấu hình trên server (data cache), nhúng JSON vào HTML**: không thêm request ở trình duyệt, không nháy. ISR vẫn giữ vì `fetch` có `revalidate`. Nhược: thay đổi tới người xem chậm theo data cache + ISR (tệ nhất ≈ 6 phút ở `/venues/[slug]`); trang tĩnh thuần thành ISR 60 s.
2. **Route handler trả JS, nạp bằng `<script src>` đồng bộ**: thêm tài nguyên chặn render trên mọi trang.
3. **XHR đồng bộ**: chặn luồng chính, deprecated — loại.
4. **Đọc bản lưu trong `localStorage`, cập nhật nền**: lần đầu / sau thay đổi có thể nháy — trái AC-02.3.

**Màu Noel (màu nhấn `SITE`, màu đậm `SITE_FX`)**

1. **Biến màu trong `globals.css` quanh năm, chỉ tác dụng dưới `html[data-season="noel"]…`**: không nháy ở mọi trình duyệt (CSS chung đã chặn render sẵn), ≤ 2 KB. Nhược: vài trăm byte quanh năm — BR-09 mới cho phép.
2. **Biến màu trong file `public/themes/noel.css`**: 0 byte ngoài mùa. Nhược: Firefox (không hỗ trợ `blocking="render"`) nháy màu ở lần đầu.

**Trang trí nặng (mũ, dây đèn, CSS trang trí)**

1. **CSS trong bundle chung**: mọi trang tải quanh năm — trái BR-09.
2. **File tĩnh `public/themes/<id>.css`, script `<head>` chỉ chèn `<link blocking="render">` ở mức `SITE` / `SITE_FX`**: ngoài mùa 0 byte; Chrome / Edge / Safari không nháy; cache 1 năm theo mã build. Nhược: Firefox lần đầu có thể hiện trang trí trễ một nhịp (không đổi bố cục).
3. **Nhúng chuỗi CSS vào script `<head>`**: ~1 KB nén thêm vào mọi HTML quanh năm.

**Tuyết toàn trang**

1. **Component client tải lười (`next/dynamic`, `ssr:false`), ≤ 50 / 25 `<span>` CSS chạy `transform`**: không vòng `requestAnimationFrame`, hoạt ảnh trên compositor, tạm dừng / giảm chuyển động bằng CSS; chunk chỉ tải ở `SITE_FX` và không giảm chuyển động.
2. **Canvas + `requestAnimationFrame`**: một phần tử, nhưng vòng vẽ JS mỗi khung hình, tự xử lý DPR / resize, tốn CPU hơn.
3. **Tuyết thuần CSS trong `noel.css`**: không cần JS, nhưng không chặn được việc tải khi giảm chuyển động (chỉ ẩn), và DOM bông tuyết phải có sẵn trong HTML mọi trang.

## Quyết định

- **Cấu hình: phương án 1.** `getSeasonConfig()` gọi `GET /api/seasonal-themes` với `next.revalidate = 60`, tag `seasonal-themes`, khoá nội bộ không kèm IP, timeout 3 s, Zod parse; mọi lỗi → `DEFAULT_SEASONS`, không ném. Root layout nhúng vào `<script type="application/json" id="sfc-seasons">` (thay `<` bằng `<`).
- **Script `<head>` là chuỗi cố định** (`SEASON_INIT_SCRIPT`, đặt sau `THEME_INIT_SCRIPT`): đọc xem trước trong `sessionStorage` → JSON nhúng → tính chủ đề theo giờ VN → gắn `data-season`, `data-season-scope` (`toggle` / `site` / `site_fx`), `data-season-preview`. Không ghép dữ liệu vào mã script.
- **Màu: phương án 1.** Khối `season:noel` trong `globals.css` (≤ 2 KB, có test): `--season-accent*`, `--season-gold` cho `SITE` / `SITE_FX`; màu đậm `SITE_FX` theo token Antigravity, riêng sáng (`html[data-season="noel"][data-season-scope="site_fx"]`) và tối (`html.dark[…][…]`): chỉ `--turf` và (tối) `--background`, `--card`. **Không** ghi đè `--primary` (Q13), `--accent`, `--turf-strong` và mọi biến trạng thái, vì chúng đang mang ý nghĩa trạng thái (ô giờ trống, lịch tuần, Kanban) → không cần cơ chế giữ màu riêng; nếu sau này phải ghi đè các biến đó thì vùng trạng thái phải được ghim lại màu gốc (vd `--base-*` + `[data-season-keep]`). Không có `--season-title`, `--season-border`, `--season-sidebar-bg` (chủ dự án bỏ). Cũng trong khối này: keyframes đèn / tuyết, luật hiện / ẩn phần trang trí có sẵn trong DOM (mũ / hộp quà Rái Cá, pill Hero), và **mọi luật ảnh hưởng bố cục** (khoảng đệm lưới thẻ cụm sân cho mũ Santa tràn viền) – để không có dịch bố cục khi `noel.css` tới trễ trên Firefox. Tương phản AA kiểm bằng test tự động đọc `globals.css`.
- **Trang trí nặng: phương án 2.** Mức `TOGGLE` dùng SVG + CSS có sẵn của nút gạt (bundle chung). Mức `SITE` / `SITE_FX` thêm `public/themes/noel.css` (mũ logo, dây đèn, viền kẹo gậy `SearchForm`, mũ Santa thẻ cụm sân, cây thông / tất trang trí, tuyết đọng tĩnh góc ảnh chỉ ở tối, mục đang chọn thanh bên `/admin`, keyframes confetti; không có tuyết rơi). Ảnh trang trí là file `public/themes/noel/*.vN.svg` **chỉ được tham chiếu bằng `background-image` trong `noel.css`** → ngoài mùa / mức `TOGGLE` 0 request, không trùng `id` gradient khi lặp nhiều lần; đổi ảnh thì tăng `vN` (cache immutable). `noel.css` không chứa luật bố cục, `Cache-Control: immutable` + `?v=<BUILD_ID>`.
- **Tuyết toàn trang: phương án 1**, chỉ khi `site_fx` **và** `html.dark` **và** không ở `/admin*`, `/staff*` (`data-season-area` do script `<head>` gắn, cập nhật khi chuyển trang) **và** không giảm chuyển động (4 điều kiện). Chế độ sáng không có tuyết ở đâu, kể cả Hero. Cổng nhỏ `SeasonEffects` theo dõi các điều kiện (kể cả lớp `dark`) rồi mới `import()` `SeasonSnow`. Lớp `fixed`, `inset:0`, `overflow:hidden`, `pointer-events:none`, `aria-hidden`, z-30; dừng khi `document.hidden`.
- **Công tắc dừng chuyển động (WCAG 2.2.2 Pause, Stop, Hide):** không làm nút tắt tuyết riêng. Tuyết tự chạy quá 5 giây nên phải có cách dừng: nút gạt Sáng / Tối có sẵn trên thanh điều hướng mọi trang chính là công tắc đó (sang Sáng → tuyết gỡ ngay, không tải lại), cùng với `prefers-reduced-motion: reduce` (không tải, không vẽ). Đèn nhấp nháy trên dây đèn chậm (2,4 s, không quá 3 lần / giây) và cũng dừng khi giảm chuyển động. Đổi lại: người thích giao diện tối mà không muốn tuyết phải bật giảm chuyển động của hệ điều hành – chấp nhận vì tuyết chỉ là trang trí, chỉ trong mùa, và Quản lý chọn mức `SITE` nếu muốn bỏ tuyết cho mọi người.
- **Confetti** đặt sân thành công là chunk tải lười, chỉ ở `site_fx`, mỗi đơn / chuỗi định kỳ một lần trong tab (khoá `sessionStorage` theo id), không bắn khi đơn đã có sẵn.
- **Rái Cá 2D:** mũ / khăn / hộp quà (thay quả bóng, giữ `--toss`) là SVG tĩnh màu phẳng trong `OtterBadge` (tầng 0) và `OtterFlat`, ẩn / hiện bằng CSS; không thêm import vào tầng 0 (giữ ranh giới ADR-0016). `OtterModel` 3D ngoài phạm vi.
- Danh mục chủ đề nằm trong code (API: tên, mặc định, ưu tiên; web: tài nguyên); DB chỉ lưu phần Quản lý ghi đè, enum mức độ `TOGGLE | SITE | SITE_FX`.

## Hệ quả

- **Dễ hơn:** không nháy màu ở mọi trình duyệt; không request chặn render ở mức mặc định; trang công khai giữ ISR / SEO; API công khai cache an toàn; tuyết không tốn byte nào với người không dùng nó.
- **Khó hơn / giới hạn:**
  - Thay đổi tới người xem: ≤ 60 s ở trang động, tệ nhất ≈ 6 phút ở trang ISR; nhanh hơn cần revalidate theo yêu cầu (việc còn treo của ADR-0006).
  - Root layout có `fetch` → trang tĩnh thuần thành ISR 60 s; review code giữ quy tắc "root layout không gọi `cookies()` / `headers()` / `fetch` no-store" và kiểm `next build`.
  - **Data cache vẫn hoạt động ở trang `force-dynamic`** (kết luận từ đọc `patch-fetch.js` của Next 16.4.5, chưa chạy `next start`): `fetch` có `next: { revalidate: 60, tags }` đi qua data cache kể cả khi trang là `force-dynamic` (như `/`); chỉ `cache: "no-store"` hoặc `revalidate: 0` mới bỏ qua. Vì vậy `getSeasonConfig` gọi API tối đa ~1 lần / 60 giây cho cả hệ thống, và `React cache` chỉ là memo trong một lượt render (test `server.cache.test.ts` chỉ chứng minh phần memo này).
  - Ngày "hôm nay" theo đồng hồ máy người xem (Q11).
  - Firefox: chỉ **trang trí trong `noel.css`** (mũ logo, dây đèn, viền kẹo gậy, gạch chân nhấn) có thể trễ một nhịp ở lần tải đầu; màu và phần trong `globals.css` không nháy.
  - `globals.css` mang ≤ 2 KB của mỗi chủ đề quanh năm; thêm chủ đề thứ hai trở đi phải giữ ngân sách này (test giới hạn theo từng khối).
  - Màu đậm chỉ ghi đè `--turf`, `--background` / `--card` (tối); test khẳng định khối mùa không chứa biến trạng thái. Muốn đổi thêm biến dùng chung phải xem lại quyết định này.
  - Tầng 0 chat widget mang thêm vài trăm byte SVG mũ / hộp quà Rái Cá quanh năm (chấp nhận như trang trí nút gạt).
  - Mũ Santa tràn viền thẻ cần khoảng đệm lưới trong mùa: bố cục lưới thẻ khác nhau giữa trong / ngoài mùa (quyết định trước lần vẽ đầu nên CLS 0).
  - Bundle chung: `lib/season-keys.ts` không import gì; `parseSeasonConfig` viết tay (cùng quy tắc `ok()` của script `<head>`, có test parity) để không kéo zod (~31 KB gzip) vào mọi trang; test `season-bundle.test.ts` giữ điều này. Mọi giá trị ghép vào script `<head>` / JSON nhúng đi qua `safeJson` (escape `<`). SVG trong `/themes/` cache 1 năm `immutable`: sửa nội dung phải tăng hậu tố `vN`.
- **Việc thêm:** tuỳ chọn `signal` cho `publicApiGet`; header cache `/themes/*`; `/themes/` vào `sw.js`; test "render 2 lần chỉ gọi API 1 lần"; `lib/contrast.ts` + test AA đọc `globals.css`; test tuyết (không tải ở `SITE`, chế độ sáng, `/admin`, `/staff`, giảm chuyển động; đổi sang Sáng gỡ ngay; dừng khi tab ẩn); test confetti một lần mỗi đơn; Lighthouse trang chủ ở `SITE_FX` cả sáng và tối.
