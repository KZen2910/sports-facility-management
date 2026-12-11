# Thiết kế giao diện: Chủ đề Giáng Sinh (Tổng hợp cho Frontend / Claude Code)

- **Slug:** `seasonal-themes`
- **Trạng thái:** Tổng hợp hoàn chỉnh, chờ chủ dự án duyệt để triển khai
- **Bản mẫu tương tác HTML/CSS/SVG:** [noel-prototype.html](noel-prototype.html)
- **Thư mục tài nguyên hình vẽ (SVG nhiều lớp):** [assets/](assets/)
- **Thiết kế kỹ thuật:** [design.md](design.md) · **Yêu cầu:** [requirements.md](requirements.md)

> [!IMPORTANT]
> ## Đã chốt (Ràng buộc bắt buộc cho Claude Code)
> 1. **Chế độ Sáng không có tuyết** (không tuyết rơi toàn trang, không tuyết góc ảnh). Tuyết rơi toàn trang và tuyết góc thẻ **chỉ hiện ở Chế độ Tối (`.dark`)** tại các trang khách hàng (`/`, `/venues`, `/venues/[slug]`, `/booking/new`, `/account`).
> 2. **Không có nút tắt tuyết** trên Header hay giao diện. Tuyết tự tắt theo Chế độ Sáng, theo khu vực (`/admin`, `/staff`), và theo `@media (prefers-reduced-motion: reduce)`.
> 3. **`/admin` và `/staff` không có tuyết** ở cả chế độ Sáng lẫn Tối (chỉ đổi tông màu nhấn Giáng Sinh và gắn cụm trang trí cây thông/tất/hộp quà ở góc sidebar hoặc khoảng trống không che dữ liệu).
> 4. **Không đổi bố cục 5 màn hình chính:** Trang chủ (`/`), Chi tiết sân (`/venues/[slug]`), Đặt sân (`/booking/new`), Kanban (`/admin/tasks`), Tổng quan admin (`/admin`). Chỉ thêm lớp trang trí `pointer-events-none aria-hidden` lên trên (`CLS = 0`).
> 5. **Không đổi màu chính `--primary` và các màu trạng thái** (ô giờ Trống / Đã chọn / Cùng lượt / Đã đặt / Đã qua / Nghỉ, lỗi, thành công, cột "Vắng" `--chart-4`).
> 6. **Ưu tiên điện thoại `375px` trước** (không tràn ngang `scrollWidth <= innerWidth`), có **đủ 4 trạng thái** cho màn hình lấy dữ liệu (đang tải skeleton, lỗi + "Thử lại", rỗng, có dữ liệu), **100% tiếng Việt**.
> 7. **Không dùng emoji** (`ANTI-EMOJI POLICY` của `/design-taste-frontend-v1`): toàn bộ chi tiết Noel mới (mũ Santa, cây thông, hộp quà, tất, kẹo gậy, dây đèn, tuyết) dùng **hình vẽ SVG nhiều lớp / ảnh minh họa riêng** trong [assets/](assets/), giữ nguyên các icon UI chức năng (`lucide-react`) sẵn có của app.

> [!NOTE]
> **Ghi chú về tài nguyên ảnh & cập nhật spec:**
> - Trong quá trình tạo tài nguyên, dịch vụ sinh ảnh bitmap từ AI (`generate_image`) gặp lỗi máy chủ `HTTP 500`, nên toàn bộ các hình minh họa điểm nhấn đã được vẽ bằng **SVG đổ bóng nhiều lớp nền trong suốt** tại `docs/features/seasonal-themes/assets/` (nhẹ ~1–4 KB/file, nét căng cả Light & Dark, phù hợp Lighthouse ≥ 90). Nếu muốn dùng bản `.webp` tĩnh, có thể xuất trực tiếp từ các file `.svg` này sang `web/public/themes/noel/`.
> - **Chốt của chủ dự án (2026-12-11, lần 4) – ưu tiên hơn bảng bên dưới:** KHÔNG đổi tên cụm sân / `h1` sang màu đỏ (bỏ `--season-title`); `/admin`, `/staff` chỉ đổi màu mục đang chọn, KHÔNG đổi nền thanh bên (bỏ `--season-sidebar-bg`); Rái Cá ôm hộp quà chỉ làm bản 2D, `OtterModel` 3D ngoài phạm vi; pill ghi "Mùa Giáng Sinh" không có năm; mũ Santa trên thẻ cụm sân **tràn ra ngoài viền thẻ** như đang đội mũ; `--turf` theo `design.md` mục 4.4. Chi tiết trong requirements.md và design.md.

---

## 1. Kho tài nguyên hình vẽ (SVG nhiều lớp)

| File trong `docs/features/seasonal-themes/assets/` | Dùng ở đâu | Ghi chú kỹ thuật cho Frontend |
| --- | --- | --- |
| [noel-santa-hat.svg](assets/noel-santa-hat.svg) | Góc trên trái `LogoMark` (`logo.tsx`), góc trên trái ảnh bìa mọi thẻ Cụm sân (`/`, `/venues`) và ảnh chính `/venues/[slug]` | `position: absolute; pointer-events: none; aria-hidden="true"`, không làm thay đổi kích thước hộp ảnh `16:10`. **Thay thế hoàn toàn ribbon chữ.** |
| [noel-tree-gifts.svg](assets/noel-tree-gifts.svg) | Góc phải Hero trang chủ (`/`), trạng thái rỗng `/venues`, nền góc thẻ `Đặt sân thành công`, góc `SiteFooter`, chân sidebar `AdminShell` | Trên `375px` ẩn ở Hero nếu chật (`hidden lg:block`), giữ gọn ở trạng thái rỗng và footer. |
| [noel-stocking-candy.svg](assets/noel-stocking-candy.svg) | Góc khối bộ lọc `/venues`, hộp ghi chú trên `/venues/[slug]`, thẻ `Chi phí` ở `/booking/new`, header `/account`, góc phải `SiteFooter` | Đặt làm điểm nhấn tĩnh `pointer-events: none`, không che chữ hoặc nút. |
| [noel-otter-gift.svg](assets/noel-otter-gift.svg) | Tham chiếu cho `OtterBadge`, `OtterFlat` (`otter-flat.tsx`) và `OtterModel` (`otter-model.tsx`) | Thay quả bóng đá trước bụng Rái Cá bằng **hộp quà đỏ thắt nơ vàng**, giữ nguyên biến `--toss` / `rig.ballY` để Rái Cá tung hộp quà theo đủ 7 tư thế. |

---

## 2. Thiết kế chi tiết theo từng màn hình & khu vực

| Màn hình / Khu vực | File codebase liên quan | Thay đổi giao diện Noel (Desktop & Mobile `375px`) | 4 trạng thái & Quy tắc chốt |
| --- | --- | --- | --- |
| **Header & Footer dùng chung** | [site-header.tsx](../../../web/src/components/layout/site-header.tsx), [logo.tsx](../../../web/src/components/brand/logo.tsx), [site-footer.tsx](../../../web/src/components/layout/site-footer.tsx) | Mũ Santa trên `LogoMark`; dây đèn 4 màu mảnh dưới Header (`overflow-hidden`, sáng ấm khi `.dark`); nút `outline` có hover/viền tông Noel; `SiteFooter` thêm cụm cây thông + tất/kẹo gậy ở hai đầu. | Không đổi chiều cao `h-14`, không nút tắt tuyết, không tràn ngang ở `375px`. |
| **Trang chủ (`/`)** | [page.tsx](../../../web/src/app/page.tsx), [pitch-lines.tsx](../../../web/src/features/browse/components/pitch-lines.tsx), [search-form.tsx](../../../web/src/features/browse/components/search-form.tsx) | Hero giữ nền `--turf` + `PitchLines` + pill SVG `"Mùa Giáng Sinh"` + `noel-tree-gifts.svg` góc phải (desktop); `SearchForm` thêm viền kẹo gậy 3px ở mép trên; thẻ Cụm sân nổi bật đội **mũ Noel góc trái** (+ tuyết góc phải khi `.dark`), tên cụm sân dùng `--season-title` (`#991B1B` / `#FCA5A5`). | Chế độ Sáng: không tuyết rơi, không tuyết góc. Giữ nguyên skeleton/lỗi/rỗng của `FeaturedVenues`. |
| **Kết quả tìm kiếm (`/venues`)** | [venues/(list)/page.tsx](../../../web/src/app/venues/(list)/page.tsx) | Giữ nguyên lưới `240px + 1fr` (1 cột ở `375px`). Khung `VenueFilters` thêm viền kẹo gậy trên cùng + hình `noel-stocking-candy.svg` nhỏ; thẻ kết quả đội mũ Noel (+ tuyết góc khi `.dark`), tên sân dùng `--season-title`. | Có đủ 4 trạng thái: Skeleton thẻ, Lỗi + "Thử lại", Rỗng kèm minh họa `noel-tree-gifts.svg`, Có dữ liệu. |
| **Chi tiết cụm sân (`/venues/[slug]`)** | [venues/[slug]/page.tsx](../../../web/src/app/venues/[slug]/page.tsx), [venue-info.tsx](../../../web/src/features/browse/components/venue-info.tsx) | Giữ nguyên bố cục 7/12 – 5/12. Ảnh bìa đội mũ Noel (+ tuyết góc khi `.dark`); **`h1` tên cụm sân đổi sang `--season-title`**; khung lịch 4 trạng thái giữ nguyên hoàn toàn màu `Trống` / `Đã đặt` / `Nghỉ` / `Đã qua`. | Giữ ISR 5 phút, giữ `EmptyState` khi chưa có sân con. |
| **Đặt sân & Thành công (`/booking/new`)** | `web/src/features/booking/components/` ([booking-summary.tsx](../../../web/src/features/booking/components/booking-summary.tsx), `recurring-success.tsx`) | **Bước 2 (`Xác nhận` – ảnh 1):** giữ nguyên nút chính `Xác nhận đặt sân` (`--primary`), ô `Đã chọn`, màu ô giờ; thêm viền kẹo gậy + tất nhỏ trên thẻ `Chi phí`, vòng hào quang vàng nhẹ ở bước đang active, nút phụ chọn sân theo viền Noel.<br>**Bước 3 (`Đặt sân thành công` – ảnh 2):** giữ nút `Xem đơn của tôi` (`--primary`) & badge `Đã xác nhận`; thêm **confetti Noel** (bông tuyết, ruy-băng đỏ/vàng/xanh lá bắn 1 đợt 1.8s), viền kẹo gậy trên thẻ thành công + hình chìm cây thông/hộp quà, style nút phụ (`Thêm vào lịch`, `Chỉ đường`, `Đặt thêm sân`) viền Noel. | Confetti tắt dưới `prefers-reduced-motion: reduce`. Giữ thanh xác nhận dính đáy trên `375px`. |
| **Rái Cá Noel (7 tư thế)** | [otter-badge.tsx](../../../web/src/features/chat-widget/mascot/otter/otter-badge.tsx), [otter-flat.tsx](../../../web/src/features/chat-widget/mascot/otter/otter-flat.tsx), [otter-model.tsx](../../../web/src/features/chat-widget/mascot/otter/three/otter-model.tsx) | Gắn mũ Santa vào nhóm đầu (tự xoay theo `headTilt`, `nod`, `bounce`), khăn quàng đỏ ở cổ, và thay nhóm bóng đá (`--toss` / `rig.ballY`) bằng **hộp quà đỏ thắt nơ vàng**. Chạy tự nhiên trên cả 7 trạng thái `MASCOT_STATES`: `idle`, `thinking`, `talking`, `happy`, `sorry`, `wave`, `point`. | Tầng 0 giữ SVG tĩnh nhẹ (`OtterBadge`), tầng 1 & 2 nạp lười khi mở chat. |
| **Khu `/account`** | [account/layout.tsx](../../../web/src/app/account/layout.tsx) | Viền thẻ đơn `--season-border`, đường kẹo gậy mảnh trên thẻ vé, tên cụm sân `--season-title`, hình minh họa `noel-stocking-candy.svg` nhỏ ở phần đầu trang. | Có tuyết rơi ở Chế độ Tối; giữ nguyên badge trạng thái đơn. |
| **Khu `/staff` & `/admin`** | [admin-shell.tsx](../../../web/src/components/layout/admin/admin-shell.tsx), [admin-nav.tsx](../../../web/src/components/layout/admin/admin-nav.tsx), [staff/layout.tsx](../../../web/src/app/staff/layout.tsx) | Đổi màu nền sidebar `--season-sidebar-bg`, viền `--season-border`, mục đang chọn dùng nền `--season-accent-soft` + vạch trái `--season-accent`, tiêu đề trang `--season-title`, cụm `noel-tree-gifts.svg` nhỏ ở chân sidebar desktop. | **Tuyệt đối không có tuyết** (cả Sáng lẫn Tối). Không đổi bố cục Kanban hay Tổng quan; giữ nguyên `--primary` & `--chart-4`. |
| **Màn hình `/admin/settings`** | `web/src/features/seasonal-themes/` | Giao diện cài đặt Chủ đề theo mùa (theo `design.md` §4.3): `h1`, thẻ cấu hình Noel (Chế độ, Mức độ, `Ngày bắt đầu`/`Ngày kết thúc` `dd/MM`, trạng thái giờ VN, `Lưu`, `Xem trước`, `Khôi phục mặc định`) + `SeasonPreviewBar`. | Đủ 4 trạng thái (Skeleton, Lỗi + "Thử lại", Rỗng, Có dữ liệu), bố cục 1 cột ở `375px`. |

---

## 3. Bảng Token Màu Noel (Đo tương phản WCAG AA, giữ nguyên `--primary`)

| Biến CSS | Chế độ Sáng | Chế độ Tối (`.dark`) | Mục đích & Tương phản |
| --- | --- | --- | --- |
| `--primary` *(giữ nguyên)* | `#0F6B3A` | `#3FBF7A` | Nút chính, focus ring, ô đang chọn (6.59:1 Sáng · 8.04:1 Tối) |
| `--turf` *(giữ nguyên)* | `#0F6B3A` | `#0F5A32` | Nền Hero sân cỏ với `--chalk` `#F3F1E7` |
| `--season-accent` | `#B91C1C` | `#F87171` | Điểm nhấn đỏ Giáng Sinh, pill lễ hội, viền active (6.47:1 · 6.88:1) |
| `--season-accent-soft` | `#FEF2F2` | `#2A1417` | Nền mục đang chọn sidebar / hộp ghi chú |
| `--season-accent-soft-fg` | `#991B1B` | `#FCA5A5` | Chữ trên nền mềm (7.60:1 · 9.09:1) |
| `--season-title` | `#991B1B` | `#FCA5A5` | Tên cụm sân & tiêu đề khu vực theo lễ Noel |
| `--season-border` | `#E7C6C6` | `#4B2629` | Viền thẻ/sidebar tông ấm Noel (giữ nhẹ nhàng) |
| `--season-sidebar-bg` | `#FBF7F5` | `#111815` | Nền sidebar `AdminShell` |
| `--season-gold` / `-soft` | `#92400E` / `#FEF3C7` | `#FCD34D` / `#2B2109` | Vòng hào quang bước active, nơ/châu nhấn |

---

## 4. Quy tắc Sáng / Tối & Truy cập (Checklist cho Claude Code)

1. **Tuyết rơi (`SnowOverlay`) & Tuyết góc ảnh (`.corner-snow`):**
   - Selector CSS khóa chặt: chỉ kích hoạt khi `html.dark[data-season="noel"]` **và** khu vực không phải `/admin` hay `/staff` (ví dụ gắn `data-area="admin"` / `data-area="staff"` hoặc tắt theo pathname trong client runtime).
   - Dùng CSS `transform: translate3d(...)` thuần, `pointer-events: none`, `aria-hidden="true"`, tắt dưới `@media (prefers-reduced-motion: reduce)`.
2. **Không nháy khi tải trang:** dùng `SEASON_INIT_SCRIPT` trong `<head>` (theo [design.md](design.md) §4.2) để gắn `data-season="noel"` trước lần vẽ đầu.
3. **Kiểm tra trước khi nghiệm thu:**
   - Mở `375px` trên mọi màn hình (`/`, `/venues`, `/venues/[slug]`, `/booking/new`, `/account`, `/staff`, `/admin`, `/admin/settings`) kiểm tra không có thanh cuộn ngang.
   - Chạy `axe-core` / Playwright đảm bảo mọi cặp chữ/nền đều ≥ 4.5:1 ở cả Sáng & Tối.
   - Kiểm tra 4 trạng thái (tải, lỗi, rỗng, có dữ liệu) ở `/venues` và `/admin/settings`.
