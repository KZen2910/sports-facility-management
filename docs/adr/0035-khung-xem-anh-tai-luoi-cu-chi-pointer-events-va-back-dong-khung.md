# ADR-0035: Khung xem ảnh tải lười, cử chỉ tự viết bằng Pointer Events, Back đóng khung bằng mục lịch sử cùng URL

- **Ngày:** 2026-12-15
- **Trạng thái:** Chấp nhận (chủ dự án duyệt cùng `docs/features/venue-lightbox/design.md`, 2026-12-15)

## Bối cảnh
Trang `/venues/[slug]` cần khung xem ảnh toàn màn hình (venue-lightbox), có các thao tác:
- chuyển ảnh bằng nút, phím, vuốt;
- phóng 1x–3x bằng chụm / chạm hai lần / nút;
- đóng bằng Esc, nút, nền, Back.

Ràng buộc:
- trang là Server Component, ISR 300 s, Lighthouse ≥ 90;
- ảnh bìa là LCP;
- JS ban đầu tăng ≤ 3 KB;
- không thêm thư viện (BR-02);
- dùng `Dialog` Radix có sẵn;
- dự án portfolio nên code phải giải thích được.

Có 3 câu hỏi cần quyết định:
1. Tách JS thế nào để trang không chậm đi.
2. Cử chỉ dùng thư viện hay tự viết.
3. Nút Back của điện thoại đóng khung bằng cách nào mà không đổi URL.

## Các phương án
1. **Thư viện lightbox** (yet-another-react-lightbox, PhotoSwipe): có sẵn đủ cử chỉ. Nhược điểm:
   - 15–30 KB gzip;
   - tự quản focus / portal riêng, trùng với Radix;
   - khó giữ đúng z-index và giao diện chung;
   - trái BR-02.
2. **Thư viện cử chỉ** (`@use-gesture/react`) + Dialog có sẵn: gọn hơn phương án 1, nhưng vẫn thêm ~8 KB và vẫn là một phụ thuộc mới.
3. **Tự viết:**
   - `PhotoButton` Client nhỏ bọc ảnh do server render;
   - khung xem nạp bằng `import()` khi rê / chạm / bấm;
   - cử chỉ bằng Pointer Events: một hook với máy trạng thái (`idle`, `swipe`, `pan`, `pinch`) và hàm thuần `zoom-math.ts` có unit test;
   - Back dùng `history.pushState` một mục **cùng URL**.
4. **Back bằng `#hash` hoặc `?anh=2`:** dễ hiểu, nhưng đổi URL; gây deep link mà Q3 không muốn; `useSearchParams` làm trang mất tĩnh.

## Quyết định
Chọn **phương án 3**. Back dùng mục lịch sử cùng URL, không đổi đường dẫn.

**Tách JS:**
- `venue-photos.tsx` vẫn là Server Component.
- `PhotoButton` / `VenuePhotoViewer` (~1–1,5 KB) là phần duy nhất vào JS ban đầu.
- `VenueLightbox` nạp bằng `next/dynamic({ ssr: false })`. Được tải trước ở `pointerenter` / `focus` / `touchstart`, và có fallback nền đen hiện ngay.

**Cử chỉ:**
- Gắn trên vùng ảnh có `touch-action: none` và `setPointerCapture`.
- Kéo / chụm cập nhật `transform` qua `ref` trong `requestAnimationFrame`.
- Toán học (kẹp pan, neo điểm phóng, bước 1x/2x/3x, ngưỡng vuốt 50 px, nhận chạm hai lần) nằm trong hàm thuần có test.
- iOS Safari thêm `gesturestart` và `touchmove` (> 1 ngón) gọi `preventDefault`.

**Back:**
- Khi mở: `pushState({ sfcLightbox: id }, "")` **không truyền url**. Next App Router đã vá `pushState` để tự chép trạng thái nội bộ, nên không tải lại khi popstate.
- `popstate` → đóng.
- Đóng bằng cách khác thì gọi `history.back()`, chỉ khi mục hiện tại đúng là của khung. Có cờ `pendingBack` chống trường hợp đóng rồi mở lại quá nhanh.

## Hệ quả
- **Dễ hơn:**
  - JS ban đầu gần như không đổi; HTML server không có khung xem, nên SEO và LCP giữ nguyên;
  - không phụ thuộc mới;
  - logic cử chỉ test được bằng unit test;
  - mẫu "Client nhỏ bọc nội dung Server + phần nặng nạp bằng `import()`" và hook `use-back-to-close` dùng lại được cho các khung toàn màn hình khác (ví dụ ảnh trong đánh giá sân ở bản 2).
- **Khó hơn:**
  - Phải tự giữ các trường hợp biên của cử chỉ (sau pinch còn 1 ngón, `pointercancel`, xoay màn hình) và của lịch sử: mục thừa khi tải lại trang lúc khung đang mở; Forward không mở lại khung.
  - Pinch thật không giả được trong Playwright, nên phải kiểm tay trên Android Chrome và iOS Safari ở bước nghiệm thu.
- **Việc thêm:**
  - prop `overlayClassName` cho `DialogContent`;
  - 2 marker đo trong `scripts/chunk-sizes.mjs`;
  - test kiểm tĩnh: file JS ban đầu không import tĩnh Radix hay khung xem;
  - Radix Dialog đo và ghi riêng như chunk dùng chung (TQ-1 của design).
