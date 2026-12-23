# Định hướng giao diện – trau chuốt trước khi deploy

Cập nhật: 2026-11-27. Chủ dự án đã chọn: màu **A – Sân cỏ**, ảnh **a – Unsplash**, làm hết 6 đợt trước khi deploy.

## 1. Chủ đề, người dùng, việc chính

- **Chủ đề:** đặt sân bóng đá mini, pickleball và cầu lông ở Việt Nam, chủ yếu cho buổi tối sau giờ làm.
- **Người dùng chính:** người chơi phong trào, mở web trên điện thoại để tìm một khung giờ trống **tối nay** hoặc tối mai cho nhóm 4–10 người.
- **Việc chính của trang công khai:** tìm được giờ trống và đặt sân trong chưa tới một phút.
- **Việc chính của khu quản trị:** nhìn nhanh sân nào đông, sân nào vắng, và việc nào trễ.

## 2. Bảng màu

| Tên | Hex | Dùng cho |
| --- | --- | --- |
| Mặt sân (turf) | `#0F6B3A` | Màu chính: nút chính, link, ô "Trống", vòng focus, nền khối hero |
| Mặt sân đậm | `#0A4A28` | Trạng thái hover / pressed của màu chính, chữ đậm trên nền xanh nhạt |
| Vạch phấn (chalk) | `#F3F1E7` | **Chỉ** dùng cho nét vạch sân và chữ trên nền xanh. Không dùng làm nền trang |
| Cờ góc (flag) | `#E3A008` | Điểm nhấn rất nhỏ: chấm "đang diễn ra", huy hiệu "Còn ít chỗ", vạch giờ hiện tại. Không đặt chữ trên nền vàng |
| Mực (ink) | `#10231A` | Chữ chính, có pha một chút xanh để hợp với màu sân, không dùng đen thuần |
| Cỏ nhạt (mist) | `#EEF4F0` | Nền phụ: thẻ được chọn, nền ô số liệu, hàng bảng đang hover |

Nguyên tắc:
- Nền trang vẫn là trắng.
- Màu xanh mặt sân chỉ dùng mạnh ở **một chỗ** cho mỗi trang (hero hoặc lưới giờ). Các chỗ khác dùng xanh cho nút và link.
- Màu trạng thái giữ như cũ: đỏ cho lỗi / quá hạn, hổ phách cho "Vắng" (chart-4), xanh lá / đỏ cho tăng / giảm. Màu cột biểu đồ đổi từ xám đậm sang mặt sân đậm `#0A4A28`.
- Mọi cặp chữ / nền phải đạt AA:
  - chữ trắng trên `#0F6B3A` ≈ 6,8:1;
  - `#10231A` trên trắng ≈ 16:1;
  - `#0A4A28` trên `#EEF4F0` ≈ 9:1;
  - `#F3F1E7` trên `#0F6B3A` ≈ 6,1:1.

## 3. Chữ

| Vai trò | Font | Cách dùng |
| --- | --- | --- |
| Tiêu đề lớn | **Barlow Condensed** 600/700 (`next/font/google`, subset `vietnamese`) | `h1`, tên cụm sân, số tiền lớn ở trang Tổng quan, giờ trên thẻ sân. Kiểu chữ hẹp của bảng tỉ số, áo đấu, biển sân. Dùng tiết chế: chỉ tiêu đề và số lớn |
| Chữ thường | **Be Vietnam Pro** (đang dùng) | Đoạn văn, nhãn, form, bảng |
| Số liệu | Be Vietnam Pro + `font-variant-numeric: tabular-nums` | Giờ, giá, bảng, ô số liệu: các chữ số rộng bằng nhau nên cột thẳng hàng |

Thang chữ (mobile → desktop):
- `h1`: 32/36 → 48/52, Barlow Condensed 700, chữ thường không viết hoa, `letter-spacing` -0.01em.
- `h2`: 22 → 28, Barlow Condensed 600.
- Chữ thân: 15/24 (Be Vietnam Pro 400), nhãn 13/18 (500).
- Số tiền lớn ở trang Tổng quan: Barlow Condensed 700 cỡ 40–44.

## 4. Bố cục và điểm nhấn

**Điểm nhấn của cả web: "vạch sân".** Ở mỗi trang, khu vực quan trọng nhất (hero trang chủ, lưới giờ, phần đầu trang chi tiết sân) có một hình sân nhìn từ trên xuống. Hình vẽ bằng nét phấn mảnh trên nền xanh mặt sân, dạng SVG nhẹ dưới 2 KB, không dùng ảnh làm nền. Ở hero trang chủ, ô tìm sân nằm ngay **vòng tròn giữa sân**. Đây là điểm táo bạo duy nhất, mọi phần khác giữ trắng, gọn, nhiều khoảng thở.

Hero trang chủ:

```
┌──────────────────────────────────────────────────────────┐
│  (nền #0F6B3A, nét phấn #F3F1E7 vẽ khung sân, vạch giữa) │
│        Tối nay chơi ở đâu?           ← h1 Barlow          │
│        Còn 37 khung giờ trống từ 18:00 – 22:00            │
│   ┌──────────── ô tìm (trên vòng tròn giữa) ─────────┐    │
│   │ Môn ▾ │ Ngày ▾ │ Giờ ▾ │      [ Tìm sân trống ]  │    │
│   └──────────────────────────────────────────────────┘    │
└──────────────────────────────────────────────────────────┘
  Cụm sân nổi bật (thẻ có ảnh bìa)
```

- Tiêu đề viết theo câu người chơi tự hỏi, không quảng cáo.
- Dòng phụ là số thật lấy từ API nếu có (đợt 3); chưa có thì dùng câu cố định ngắn.
- Thẻ cụm sân: ảnh bìa 16:10 → tên (Barlow) → quận và giờ mở cửa → chip môn → "Từ 120.000 ₫/giờ".
- Trên điện thoại, vạch sân thu thành một dải hẹp phía trên ô tìm. Nét vạch là trang trí nên đặt `aria-hidden`.

## 5. Logo

> **Đã thay bởi [ADR-0041](../../adr/0041-doi-nhan-dien-sports-facility-management-logo-mau-b.md)** (2026-12-23): logo mẫu B và tên "sports-facility-management". Mô tả bên dưới là bản cũ, giữ để tra lịch sử. Mẫu B: ô vuông bo góc màu `--primary`, chữ "S" nét đều vẽ như vạch sân, chấm bóng vàng `#E8C547` (viền mảnh cùng màu chữ S) bịt đầu nét; chữ 2 dòng "sports-facility" (Barlow Condensed 700) và "management" (nhỏ, chữ thưa, màu primary).

- **Biểu tượng:** khung sân 24×24 nhìn từ trên xuống: hình chữ nhật bo góc 3, vạch giữa, vòng tròn giữa. Góc trên bên phải là một ô lịch nhỏ có dấu tích (nghĩa: đã giữ được sân). Nét 2px, màu `#0F6B3A`. Trên nền xanh thì nét `#F3F1E7`.
- **Chữ:** "Đặt Sân" viết bằng Barlow Condensed 700, kèm "Thể Thao" Be Vietnam Pro 500 nhỏ hơn.
- Từ logo làm ra: `app/icon.svg`, `apple-icon.png` 180, favicon, ảnh OG 1200×630 (nền xanh mặt sân, vạch phấn, tên cụm sân).

## 6. Chuyển động

- **Chỉ có một khoảnh khắc chuyển động chính:** khi tải trang chủ, nét vạch sân "vẽ" ra trong khoảng 600ms (`stroke-dashoffset`), rồi ô tìm hiện lên.
- Ở khu quản trị: số liệu đếm lên và cột biểu đồ mọc lên một lần khi tải.
- Tất cả tắt khi người dùng bật `prefers-reduced-motion`.
- Không thêm hiệu ứng rải rác khác.

## 7. Chữ trên giao diện

- Viết từ phía người dùng, dùng động từ rõ nghĩa.
- Cùng một hành động giữ cùng một tên trong suốt luồng. Ví dụ nút "Đặt sân" thì toast báo "Đã đặt sân", nút "Huỷ đơn" thì toast báo "Đã huỷ đơn".
- Trạng thái rỗng phải chỉ việc nên làm tiếp. Ví dụ: "Chưa có đơn nào. Tìm sân tối nay".

## 8. Tự rà lại (so với mặc định)

- **Màu kem:** `#F3F1E7` dễ thành mặc định "nền kem". Đã giới hạn chỉ dùng cho nét vạch và chữ trên nền xanh, nền trang vẫn trắng.
- **Hero kiểu "số lớn + chữ nhỏ + gradient":** mẫu này quá quen thuộc. Thay bằng hình sân có ô tìm ở vòng tròn giữa, vì thứ đặc trưng nhất của chủ đề là chính mặt sân.
- **Số thứ tự 01 / 02 / 03:** không dùng, vì nội dung không phải một chuỗi bước. Riêng thanh tiến trình đặt sân (đợt 3) là chuỗi bước thật nên được dùng số.

## 9. Ghi chú triển khai

### Đợt 1 – nhận diện (2026-11-27)

Không vẽ lại Figma (quyết định của chủ dự án); các điểm dưới đây là chỗ giao diện code **lệch so với Figma** của venue-browse / admin-dashboard và lệch nhỏ so với tài liệu này.

- **Tương phản đo lại** (công thức WCAG 2.x): chữ trắng trên `#0F6B3A` là **6,59:1** (tài liệu ghi ≈ 6,8); `#F3F1E7` trên `#0F6B3A` là **5,82:1** (tài liệu ghi ≈ 6,1). Cả hai vẫn đạt AA cho chữ thường. Các cặp khác: `#10231A`/trắng 16,4:1; `#0A4A28`/`#EEF4F0` 9,31:1; `#0F6B3A`/`#EEF4F0` 5,91:1 (link trên nền cỏ nhạt); chữ phụ `muted-foreground` `#56655C` trên trắng 6,1:1 và trên `#EEF4F0` 5,52:1. Cờ góc `#E3A008` chỉ 2,26:1 với trắng nên chỉ dùng làm chấm / vạch, không đặt chữ.
- **Token:** `muted`, `secondary`, `accent` cùng là cỏ nhạt `#EEF4F0`; `secondary-foreground`, `accent-foreground` là `#0A4A28`; `border` `#DBE5DF`, `input` `#CBD8D0`; `ring` = màu chính. Thêm `--turf-strong`, `--chalk`, `--flag` (class `bg-turf-strong`, `text-chalk`, `fill-flag`…). Nút chính hover / pressed = `#0A4A28`. Khối `.dark` chỉ thêm 3 token mới, dark mode thật làm ở đợt 6.
- **Màu xanh cũ (emerald) đổi sang token:** ô "Trống" của lưới giờ, ô chọn giờ ở `/booking/new`, biểu tượng thành công, khối đơn ở lịch nhân viên / lịch tổng, nhãn "Đang nhận đặt" ở admin. Viền / chữ dùng `primary` và `turf-strong`, nền `accent` hoặc `primary/15`. Figma vẫn là emerald.
- **Chữ:** Barlow Condensed 600/700 qua `next/font` (biến `--font-barlow`, `font-heading`). Thang chữ là các tiện ích `type-h1` (32/36 → 48/52 từ 1024px), `type-h1-sm` (32/36, tiêu đề trang danh sách ở khu riêng, vì đầu trang còn nút thao tác), `type-h2` (22 → 28) và `type-figure` (40 → 44, số tiền ở trang Tổng quan). Đặt tên `type-*` thay vì `text-*` vì hàm `cn` (gộp class Tailwind) coi `text-h1` là màu chữ và xoá nó khi gặp `text-chalk`. **Chữ thân giữ cỡ hiện tại** (14/20 ở hầu hết nhãn, 16 ở đoạn văn), chưa đổi sang 15/24: đổi toàn cục dễ vỡ bố cục bảng / form, để đợt 4 (khoảng cách, chi tiết chung) rà cùng lúc. Tiêu đề hộp thoại / thẻ của shadcn bỏ `font-heading` để không vô tình thành Barlow cỡ 16.
- **Logo:** khung sân nằm ngang (rộng 20, cao 16) thay vì vuông 24×24 để vạch giữa và vòng tròn đọc được ở 16px; ô lịch có dấu tích đè góc trên phải, khung sân chừa góc đó. `app/icon.svg` và `favicon.ico` (16/32/48) là nét phấn trên nền xanh bo góc để nhìn rõ trên thanh tab sáng lẫn tối; `apple-icon` sinh bằng `ImageResponse`.
- **Hero:** tiêu đề và dòng phụ canh trái ở nửa trái sân (desktop) thay vì giữa như sơ đồ mục 4, để vạch giữa sân không cắt ngang chữ. Ô tìm nằm giữa khối (lưới 3 hàng `1fr / auto / 1fr`), trùng tâm vòng tròn giữa. Dòng phụ là câu cố định ("Xem giờ trống bóng đá mini, pickleball, cầu lông và đặt sân trong một phút."), số khung giờ trống thật để đợt 3.
- **Thẻ cụm sân:** chưa có "quận / huyện" vì API chưa trả trường này; thẻ hiện địa chỉ đầy đủ (cắt bằng dấu "…") rồi giờ mở cửa ở dòng riêng. Giờ mở cửa giờ hiện ở cả trang chủ (trước chỉ ở `/venues`). Ảnh bìa 16:10 tạm vẽ minh hoạ SVG theo môn (`VenueCardMedia`, đã nhận prop `coverImage`), bước sau đổi sang `next/image` với ảnh trong `public/venues/`.
- **Ảnh Open Graph:** ảnh chung và ảnh riêng từng cụm sân (`app/venues/[slug]/opengraph-image.tsx`: tên cụm, địa chỉ, chip môn, giá từ). JSON-LD `image` của trang cụm sân trỏ sang ảnh riêng.
- **404 / lỗi:** `app/not-found.tsx` (404 chung), `app/error.tsx` và `app/global-error.tsx` dùng chung khung `StatusPage`: hình sân nhỏ có quả bóng lăn ra ngoài biên, nút "Tìm sân", "Về trang chủ" (trang lỗi thêm "Thử lại"). Figma chưa có các màn này.

### Đợt 1b – gắn ảnh cụm sân (2026-11-27)

- **Nguồn ảnh ở web:** `web/src/lib/venue-images.ts` là nguồn duy nhất cho 15 key, môn và câu `alt` (chép từ `public/venues/CREDITS.md`); test so danh sách key với `api/src/lib/venueImages.ts` và so `alt` với CREDITS.md. Đường dẫn ảnh `venueImageSrc(key)` → `/venues/<key>.webp`.
- **`proxy.ts` phải cho qua ảnh:** đường dẫn `/venues/<key>.webp` trùng mẫu `/venues/:slug` của proxy, trước đây bị rewrite sang trang 404 (cả request của bộ tối ưu ảnh `next/image`). Proxy giờ cho đi tiếp đúng 15 tên file trong thư viện; tên `.webp` khác vẫn 404 như slug sai.
- **Thẻ cụm sân:** ảnh bìa qua `next/image` (`fill`, `object-cover`, `sizes` theo lưới: trang chủ 1/2/3 cột, `/venues` 1/2/3/4 cột cạnh cột lọc). Không có ảnh bìa hoặc key lạ → giữ minh hoạ SVG. Không thêm hiệu ứng phóng ảnh khi hover (mục 6: không thêm chuyển động rải rác). Ưu tiên tải (`preload` + `fetchPriority="high"`, Next 16 thay `priority` bằng `preload`): thẻ đầu tiên của "Cụm sân nổi bật" (trên điện thoại ảnh này lộ ở mép dưới màn hình đầu và Lighthouse chọn làm LCP, không còn là `h1`) và thẻ đầu tiên của `/venues`. Các ảnh khác lazy.
- **Trang chi tiết:** bố cục đổi từ cột minh hoạ 440px sang cột ảnh 7/12 + cột thông tin 5/12 từ 1024px; điện thoại ảnh nằm trên cùng. Ảnh bìa 16:10 tải ưu tiên; bộ ảnh tối đa 4 ảnh xếp 4 cột nhỏ bên dưới, lazy. Ảnh nhỏ **chưa bấm để phóng to** (chưa có lightbox) – để đợt 4 nếu cần. Không có ảnh bìa → minh hoạ SVG cùng khung 16:10; bộ ảnh rỗng → không render lưới.
- **Ảnh Open Graph từng cụm sân giữ nguyên** (thẻ thương hiệu có tên cụm, không dùng ảnh bìa): `ImageResponse` (Satori) không đọc được WebP, muốn dùng ảnh bìa phải đổi sang PNG/JPEG lúc chạy (thêm `sharp` làm phụ thuộc trực tiếp) hoặc lưu thêm bản JPEG cho 15 ảnh. JSON-LD `image` thành `[ảnh bìa, ảnh Open Graph]` khi có ảnh bìa, chỉ ảnh Open Graph khi không có.
- **Form cụm sân (admin):** thêm 2 nhóm "Ảnh bìa" (radio gốc, có lựa chọn "Không dùng ảnh bìa") và "Bộ ảnh" (checkbox gốc, tối đa 4) dạng lưới ảnh nhỏ 3/4/5 cột. Bàn phím: Tab vào nhóm, mũi tên đổi ảnh bìa, phím cách chọn ảnh bộ ảnh. Đã chọn có viền + dấu tích + chữ "Ảnh bìa" / "Đã chọn"; ảnh đang là ảnh bìa bị khoá ở nhóm bộ ảnh kèm chữ "Đang là ảnh bìa"; đủ 4 ảnh thì khoá ảnh chưa chọn và hiện "Bỏ chọn một ảnh để chọn ảnh khác". Chọn làm ảnh bìa một ảnh đang trong bộ ảnh → ảnh đó tự rời bộ ảnh. Form luôn gửi cả `coverImage` và `gallery`. Lỗi 400 `gallery.<i>` gộp về nhóm bộ ảnh.
- **Sửa kèm (có sẵn từ trước):** `venueSchema` của web ném lỗi Zod "Unmergable intersection" thay vì báo "Giờ đóng cửa phải sau giờ mở cửa" khi mô tả trống (hoặc tên có khoảng trắng hai đầu) – phần kiểm giờ giờ chạy trong `transform` luôn trả `{}`. Nút biến thể `destructive` đổi chữ sang `red-800` (axe báo 4,0:1 ở nút "Ngừng hoạt động").
- **Ảnh nên xem lại** (chủ dự án quyết định thay hay giữ): `pickleball-1` người chơi quá nhỏ, gần như chỉ thấy sân; `badminton-1` có chữ "athletica" trên tường; `pickleball-3`, `pickleball-5` chụp trên sân tennis đất nện.

## 10. Giao diện tối (đợt 6, 2026-11-28)

Ba lựa chọn Sáng / Tối / Theo hệ thống (mặc định theo hệ thống), lưu `localStorage` khoá `sfc-theme`; script nội tuyến trong `<head>` (`lib/theme.ts`) gắn lớp `dark` và `color-scheme` trước khi vẽ để không nháy trắng. Bảng token nằm trong khối `.dark` của `web/src/app/globals.css` (thay khối mặc định của shadcn). Nguyên tắc: nền xanh rêu rất tối, chữ phấn trắng; màu chính **sáng hơn** nên chữ trên nút chính đổi sang màu mực tối.

| Token | Sáng | Tối | Ghi chú |
| --- | --- | --- | --- |
| `--background` | `#FFFFFF` | `#0A130E` | Nền trang |
| `--foreground` | `#10231A` | `#E8EFE9` | Chữ chính |
| `--card` / `--popover` | `#FFFFFF` | `#101C15` / `#14231A` | Thẻ / hộp thoại, nhạt hơn nền một bậc |
| `--primary` | `#0F6B3A` | `#3FBF7A` | Nút chính, link, vòng focus |
| `--primary-foreground` | `#FFFFFF` | `#06140C` | Chữ trên nền primary |
| `--primary-hover` (mới) | `#0A4A28` | `#66D597` | Hover / pressed của nút chính (trước là `turf-strong`, nhưng ở tối `turf-strong` là màu chữ) |
| `--turf` (mới) | `#0F6B3A` | `#0F5A32` | Nền khối luôn xanh (hero, hình sân 404) với chữ / nét phấn; không đổi theo primary |
| `--turf-strong` | `#0A4A28` | `#A5E0BE` | Chữ nhấn trên nền cỏ nhạt (ô "Trống", nhãn chọn) |
| `--chalk` / `--flag` | `#F3F1E7` / `#E3A008` | giữ nguyên | Vạch phấn, cờ góc |
| `--secondary` / `--muted` | `#EEF4F0` | `#172A1F` | Nền phụ |
| `--accent` | `#EEF4F0` | `#1B3326` | Nền được chọn / hover |
| `--secondary-foreground` / `--accent-foreground` | `#0A4A28` | `#CDEBDA` | |
| `--muted-foreground` | `#56655C` | `#A3B5AA` | Chữ phụ |
| `--border` / `--input` | `#DBE5DF` / `#CBD8D0` | `#243A2D` / `#2E4838` | |
| `--drop-target` | `#E3ECE6` | `#1E3A2B` | Cột đích khi kéo thẻ Kanban |
| `--ring` | `#0F6B3A` | `#3FBF7A` | |
| `--destructive` | `oklch(.577 .245 27.3)` | `oklch(.704 .191 22.2)` | |
| `--chart-1` / `-2` / `-3` / `-5` | `#0A4A28` / `#56655C` / `#3D4C43` / `#1F3328` | `#5BC98C` / `#A3B5AA` / `#7C9285` / `#2C4A39` | Cột biểu đồ thường sáng hơn nền |
| `--chart-4` / `-4-foreground` | `#D97706` / `#92400E` | `#F59E0B` / `#FCD34D` | Cột "Vắng" |
| `--sidebar*` | theo sáng | `#0D1812`, chữ `#E8EFE9`, accent `#1B3326` | |

Tương phản đã đo (WCAG 2.x): chữ chính / nền 16,1:1, / thẻ 15,0:1; chữ phụ / nền 8,8:1, / `muted` 7,0:1; primary / nền (link) 8,0:1; chữ mực / primary (nút) 8,0:1, / primary-hover 10,4:1; `turf-strong` / `accent` 9,1:1; chalk / `turf` 7,3:1; `chart-4-foreground` / thẻ 12,2:1. Viền `border` / `input` chỉ 1,5 / 1,9:1 với nền: đúng ý (đường kẻ nhẹ); ô nhập có thêm vòng focus 8,0:1.

Chỗ **không** đổi theo giao diện: ảnh cụm sân, ảnh OG / email, mã QR (nền trắng cứng `bg-white`, nét đen: máy quét cần đen trên trắng), nền khối hero (`--turf`). Màu trạng thái Tailwind cứng (amber, sky, emerald, red, zinc, orange) có thêm biến thể `dark:` (nền `*-950`, viền `*-700`, chữ `*-100`).
