# Thiết kế giao diện: Chủ đề Giáng Sinh (Sáng / Tối toàn trang)

- **Slug:** `seasonal-themes`
- **Trạng thái:** Đề xuất cho chủ dự án duyệt (chuẩn bị cho Frontend / Claude Code)
- **Mẫu tương tác xem trước:** [noel-prototype.html](noel-prototype.html) *(mở trực tiếp trên trình duyệt để bấm thử Sáng/Tối, tuyết rơi, Desktop/375px, 4 màn hình)*
- **Thiết kế kỹ thuật:** [design.md](design.md)
- **Yêu cầu gốc:** [requirements.md](requirements.md)

> [!NOTE]
> **Đã chốt sau khi duyệt (2026-12-11), ưu tiên hơn nội dung bên dưới:** chế độ Sáng **không** có tuyết ở đâu (bỏ "tuyết trong khung Hero" ở chế độ Sáng); `/admin`, `/staff` không có tuyết; **không** có nút tắt tuyết riêng (nút Sáng / Tối là công tắc dừng, WCAG 2.2.2). Chi tiết: BR-11 trong requirements.md, mục 4 trong design.md.

> [!IMPORTANT]
> **Lưu ý cho Claude Code trước khi viết code:**
> Tài liệu này thiết kế theo yêu cầu mở rộng của chủ dự án (**đậm chất Giáng Sinh + tuyết rơi toàn trang khi bật chế độ tối + Rái Cá đội mũ Santa + pill lễ hội Hero + confetti đặt sân thành công**).
> Bản nháp hiện tại của [requirements.md](requirements.md#L61-L65) (`BR-08`, `BR-09`, mục "Ngoài phạm vi") và [design.md](design.md) đang giới hạn ở mức nhẹ. Trước khi triển khai Frontend, cần cập nhật các mục đó trong `requirements.md` và `design.md` (hoặc xác nhận với chủ dự án giữ mức mở rộng này).

---

## 1. Màn hình và phạm vi áp dụng

| Màn hình / Thành phần | Đường dẫn | Mobile 375px | Desktop 1280px | Đang tải / Lỗi / Rỗng |
| --- | --- | --- | --- | --- |
| Thanh điều hướng & Logo | Mọi trang (`SiteHeader`, `Logo`) | Logo gọn `"Đặt Sân"` + mũ Santa + dây đèn lặp ngang không tràn (`overflow-hidden`) | Logo đầy đủ + mũ Santa + nút tắt/bật tuyết nhanh (khi tối) + `ThemeToggle` + dây đèn dưới header | Không đổi chiều cao header (`h-14`), không tăng CLS |
| Lớp phủ tuyết rơi | Mọi trang (`RootLayout`) | ~20–24 bông tuyết CSS (giảm nhẹ trên màn nhỏ) | 42 bông tuyết 3 tầng chiều sâu (`depth-near`, mid, `depth-far`) | Tắt hoàn toàn khi `prefers-reduced-motion: reduce` hoặc nút `Tuyết: Tắt` |
| Trang chủ công khai | `/` (`HomePage`) | Hero xếp dọc, bỏ `PitchLines` lớn, giữ tuyết rơi nhẹ + `holiday-pill` + `SearchForm` | Hero `bg-turf` đêm tuyết + `PitchLines` + `holiday-pill` + `SearchForm` viền kẹo gậy mảnh | Giữ nguyên skeleton/error/empty của `FeaturedVenues` |
| Lịch sân & Đặt sân thành công | `/venues/[slug]`, `/booking/new` | Lưới 2–4 cột giữ nguyên 4 trạng thái ô giờ; tem vé Noel | Bảng giờ giữ nguyên tương phản AA; bắn 1 đợt confetti Noel khi đặt thành công | Không che mã QR, không chạy lặp confetti |
| Linh vật Rái Cá | Mọi trang (`ChatWidget`) | Nút nổi 56–60px đội mũ Santa + khăn quàng đỏ | Nút nổi + khung chat lời chào Noel (2.5D `OtterFlat` & 3D `OtterModel`) | Tầng 0 giữ SVG tĩnh nhẹ (`OtterBadge`) |
| Cài đặt Chủ đề theo mùa | `/admin/settings` | Form xếp 1 cột, 3 radio xếp dọc, input `dd/MM` đủ `44px` | Card `max-w-2xl`, radio 3 cột, nút `Lưu` / `Xem trước` / `Khôi phục mặc định` | 4 trạng thái theo `design.md` §4.3: skeleton 1 thẻ; lỗi + "Thử lại"; rỗng "Chưa có chủ đề nào"; có dữ liệu |
| Thanh Xem trước | Mọi trang (`SeasonPreviewBar`) | Pill cố định đáy trên `BottomNav` | Pill nổi giữa đáy: *"Đang xem trước chủ đề Noel · Tắt xem trước"* | Ẩn mặc định nếu không có `data-season-preview` |

---

## 2. Hành vi theo chế độ Sáng ↔ Tối (Day / Night Storytelling)

Khi `html[data-season="noel"]` được kích hoạt (từ `SEASON_INIT_SCRIPT` trong `<head>` để không nháy):

| Yếu tố | Chế độ Sáng (Winter Day) | Chế độ Tối (Christmas Night `.dark`) |
| --- | --- | --- |
| **Tuyết rơi toàn trang (`SnowOverlay`)** | **Tắt** (giữ nền trắng sạch, dễ đọc bảng giá/Admin) | **Bật** (3 tầng bông tuyết rơi mượt bằng CSS `transform`, `pointer-events: none`) |
| **Tuyết trong khung Hero (`/`)** | **Bật nhẹ** (chấm tuyết trôi chậm trên nền xanh thông `--turf`) | **Bật** kết hợp ánh trăng vàng/băng xanh nhẹ |
| **Dây đèn dưới `SiteHeader`** | Sáng nhẹ (shadow nhỏ, gọn) | **Phát sáng ấm** (`box-shadow` đỏ/vàng/xanh/băng nhấp nháy chậm 2.4s) |
| **Nút tắt/bật tuyết nhanh** | Ẩn (chỉ cần thiết khi đang có tuyết) | Hiện pill nhỏ `❄️ Tuyết: Bật / Tắt` cạnh nút gạt (`localStorage` key riêng, vd `sfc-snow-paused`) |
| **Nút gạt `ThemeToggle`** | Bầu trời ngày + cây thông phủ tuyết + hộp quà | Bầu trời đêm sao nhấp nháy + tuyết rơi + cây thông sáng đèn |

---

## 3. Bảng token màu Noel (đã đo tương phản WCAG AA)

Toàn bộ màu được kiểm tra độ tương phản với `background` / `card` / chữ đi kèm để không vi phạm `axe-core`:

| Token | Sáng (Light Noel) | Tối (Dark Noel) | Tương phản đã đo | Dùng cho |
| --- | --- | --- | --- | --- |
| `--background` | `#FFFFFF` | `#08120D` | – | Nền trang |
| `--foreground` | `#10231A` | `#E8EFE9` | 16.44:1 (Sáng) · 16.28:1 (Tối) | Chữ chính |
| `--card` | `#FFFFFF` | `#0F1E16` | 14.75:1 (`foreground` trên `card` tối) | Thẻ sân, form |
| `--primary` | `#0F6B3A` | `#3FBF7A` | 6.59:1 (`#FFF` trên Sáng) · 8.04:1 (`#06140C` trên Tối) | Nút chính, link, focus ring |
| `--turf` | `#0B532C` | `#0D4427` | 8.11:1 (Sáng) · 9.90:1 (Tối) với `--chalk` `#F3F1E7` | Nền Hero sân cỏ |
| `--season-accent` | `#B91C1C` | `#F87171` | 6.47:1 (với `#FFF` Sáng) · 6.88:1 (trên `#08120D` Tối) | Pill lễ hội, ribbon thẻ, viền nhấn |
| `--season-accent-soft` | `#FEF2F2` | `#2A1316` | 7.60:1 (`#991B1B` Sáng) · 9.09:1 (`#FCA5A5` Tối) | Banner trạng thái / badge mềm |
| `--season-gold` | `#92400E` | `#FCD34D` | 6.37:1 (trên `#FEF3C7`) · 13.21:1 (trên `#08120D`) | Chip "Đặt định kỳ / Giờ tối" |

---

## 4. Đặc tả các chi tiết đồ họa SVG & CSS (không dùng ảnh bitmap lớn)

1. **Mũ Noel trên Logo (`[data-season-slot="logo"]` trong `logo.tsx`):**
   - SVG vector kích thước `20×16px`, đặt `position: absolute; top: -10px; left: -6px; transform: rotate(-16deg); pointer-events: none; aria-hidden="true"`.
   - Không làm thay đổi kích thước khung `LogoMark` (`size-6`), giữ `CLS = 0`.
2. **Dây đèn dưới Header (`[data-season-slot="nav"]` trong `site-header.tsx`):**
   - Cao `14px`, `margin-bottom: -14px; overflow: hidden; pointer-events: none; aria-hidden="true"`, lặp bóng đèn 4 màu (`#ef4444`, `#fbbf24`, `#22c55e`, `#7dd3fc`).
   - Trên màn `375px` bị cắt gọn trong `overflow-hidden`, không tạo thanh cuộn ngang.
3. **Thanh trang trí `SearchForm`:**
   - Dùng `::before` 3px ở mép trên form với `repeating-linear-gradient(-45deg, var(--season-accent) 0 10px, #ffffff 10px 18px, var(--primary) 18px 28px)` (giữ nguyên cấu trúc `<form>` của `search-form.tsx`).
4. **Rái Cá Noel (`web/src/features/chat-widget/mascot/otter/`):**
   - **Tầng 0 (`OtterBadge`):** thêm group `<g data-season-part="noel">` gồm mũ Santa đỏ-trắng ở đỉnh đầu + khăn quàng đỏ ở cổ (ẩn ngoài mùa qua CSS `html:not([data-season="noel"])`).
   - **Tầng 1 (`OtterFlat` & `OtterModel` 3D):** tái sử dụng nhóm hình học sẵn có, thêm nón chóp (`ConeGeometry` đỏ + `TorusGeometry` vành trắng + `SphereGeometry` chóp trắng) và khăn quàng trên cổ mô hình 3D khi `data-season="noel"`.
5. **Tuyết rơi (`SnowOverlay`) & Confetti đặt sân:**
   - `SnowOverlay` chỉ render 42 `<span>` tròn CSS thuần dùng `transform: translate3d(...)` (chạy trên GPU compositor), tắt hoàn toàn dưới `@media (prefers-reduced-motion: reduce)`.
   - Confetti đặt sân thành công chỉ bắn 1 lần (1.8s rồi gỡ khỏi DOM) ở màn hình hoàn tất đặt sân.

---

## 5. Luồng tương tác & Checklist cho Frontend

1. **Khởi tạo trước khi vẽ (`<head>`):** `SEASON_INIT_SCRIPT` (từ `design.md` §4.2) gắn `data-season="noel"` + `data-season-scope` lên `<html>` trước lần vẽ đầu tiên.
2. **Chuyển Sáng ↔ Tối (`ThemeToggle` / `use-theme.ts`):** khi đổi class `dark` trên `<html>`, CSS tự động bật/tắt `SnowOverlay` và hiệu ứng phát sáng của dây đèn mà không cần reload.
3. **Khu `/admin` và `/staff`:** cân nhắc giảm mật độ tuyết (hoặc mặc định cho nhân viên/admin dùng nút tắt tuyết lưu `localStorage`) để không phân tâm khi thao tác bảng lịch / Kanban.
4. **Kiểm thử bắt buộc trước khi hoàn tất:**
   - `axe-core` không báo lỗi tương phản trên `/`, `/venues/[slug]`, `/admin/settings` ở cả Sáng và Tối.
   - Ở `375px`, `document.documentElement.scrollWidth <= window.innerWidth` (không tràn ngang vì dây đèn hay mũ logo).
   - Bật `prefers-reduced-motion: reduce` → mọi animation (`snowfall-fall`, `bulb-glow`, `hero-drift`, `burst-drop`) đều dừng.
