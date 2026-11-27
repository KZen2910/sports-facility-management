# Điểm Lighthouse

Yêu cầu (docs/plan.md 6.3, bước 14): trang chủ `/` và chi tiết cụm sân `/venues/[slug]` đạt **≥ 90** ở cả 4 hạng mục Performance, Accessibility, Best Practices, SEO.

## Lần đo 2026-11-27 (branch `feat/ui-polish`, đợt 1 nhận diện)

**Kết quả: đạt.** Mobile ≥ 96, Desktop 100 ở Performance; Accessibility, Best Practices, SEO đều 100.

| Trang | Chế độ | Trước (`36106c9`) | Sau (đợt 1) |
| --- | --- | --- | --- |
| `/` | Mobile | 85 / 100 / 100 / 100 | **99 / 100 / 100 / 100** |
| `/` | Desktop | 100 / 100 / 100 / 100 | **100 / 100 / 100 / 100** |
| `/venues/nha-thi-dau-binh-minh` | Mobile | 92 / 100 / 100 / 100 | **96 / 100 / 100 / 100** |
| `/venues/nha-thi-dau-binh-minh` | Desktop | 100 / 100 / 100 / 100 | **100 / 100 / 100 / 100** |

Trung vị 5 lần (Mobile), 3 lần (Desktop); cùng máy, cùng lệnh (mục "Cách đo" của lần đo 2026-11-26).

| Trang | Bản | Performance | TBT | LCP | CLS |
| --- | --- | --- | --- | --- | --- |
| `/` Mobile | Trước | 76–95 | 266–1.196 ms | 1,06–1,23 s | 0 |
| `/` Mobile | Sau | 97–100 | 51–199 ms | 1,21 s | 0 |
| Bình Minh Mobile | Trước | 84–96 | 211–662 ms | 1,06–1,08 s | 0 |
| Bình Minh Mobile | Sau | 96–98 | 169–233 ms | 1,06 s | 0 |
| `/` Desktop | Trước / Sau | 100 / 100 | 0–80 / 0–6 ms | 0,30–0,34 / 0,33 s | 0–0,002 / 0 |
| Bình Minh Desktop | Trước / Sau | 100 / 100 | 0–40 / 1–40 ms | 0,30 / 0,31 s | 0,009 / 0,008 |

- **"Trước" thấp hơn lần đo sáng nay (99 / 97)** không phải do code: lúc đo bản trước, máy đang chạy song song việc của backend (test, migration), TBT dao động 0,2–1,2 s. Bản sau đo khi máy rảnh hơn. So sánh công bằng nhất là LCP và CLS (ít phụ thuộc tải CPU).
- **LCP `/` Mobile 1,06 → 1,21 s:** phần tử LCP vẫn là `h1`; hero mới có nền xanh và tiêu đề Barlow Condensed (font không preload, `display: swap`). Vẫn ở mức tốt (< 2,5 s).
- **CLS = 0** ở trang chủ Mobile / Desktop sau khi thêm Barlow Condensed: `next/font` tạo font dự phòng đã chỉnh cỡ nên đổi font không nhảy bố cục. Hero vẽ nét bằng CSS (`stroke-dashoffset`), ô tìm hiện bằng `opacity` / `transform`, không đổi kích thước.
- Hero là SVG chèn thẳng (khoảng 0,6 KB, không có ảnh nền), không thêm JavaScript.

## Lần đo 2026-11-27 (branch `fix/admin-full-width`, trang công khai nới khung 1280px)

**Kết quả: đạt.** Mobile và Desktop đều ≥ 97 ở cả 4 hạng mục; nới khung không làm giảm điểm.

| Trang | Chế độ | Trước (`22207e1`, khung 1024px) | Sau (khung 1280px) |
| --- | --- | --- | --- |
| `/` | Mobile | 99 / 100 / 100 / 100 | **99 / 100 / 100 / 100** |
| `/` | Desktop | 100 / 100 / 100 / 100 | **100 / 100 / 100 / 100** |
| `/venues/nha-thi-dau-binh-minh` | Mobile | 97 / 100 / 100 / 100 | **97 / 100 / 100 / 100** |
| `/venues/nha-thi-dau-binh-minh` | Desktop | 100 / 100 / 100 / 100 | **100 / 100 / 100 / 100** |

Thứ tự điểm: Performance / Accessibility / Best Practices / SEO. Trung vị 5 lần (Mobile), 3 lần (Desktop); cùng máy, cùng lệnh, cùng phiên (mục "Cách đo" bên dưới).

| Trang | Bản | Performance | TBT | LCP | CLS |
| --- | --- | --- | --- | --- | --- |
| `/` Mobile | Trước | 71–100 (1 lần 71 do máy bận: TBT 2,6 s) | 70–2.590 ms | 1,1–1,3 s | 0 |
| `/` Mobile | Sau | 98–100 | 90–160 ms | 1,1 s | 0 |
| Bình Minh Mobile | Trước | 97–98 | 170–200 ms | 1,1 s | 0 |
| Bình Minh Mobile | Sau | 95–97 | 180–270 ms | 1,1 s | 0 |
| Bình Minh Desktop | Trước | 100 | 0 ms | 0,3 s | 0,008 |
| Bình Minh Desktop | Sau | 99–100 | 50–100 ms | 0,3 s | 0,009 |

- Không đổi JavaScript; chỉ đổi class bố cục. Không có `next/image` trên trang công khai (ảnh minh hoạ cụm sân là `<svg>` chèn thẳng, BUG-03; ảnh Open Graph sinh bằng `opengraph-image.tsx`), nên không có thuộc tính `sizes` cần cập nhật.
- CLS Desktop ~0,008 của trang chi tiết có sẵn từ trước: skeleton lịch sân (3 hàng) thấp hơn bảng thật nên bảng giá bên dưới bị đẩy xuống khi lịch tải xong. Vẫn trong ngưỡng tốt (< 0,1).

## Lần đo 2026-11-26 (bước 14, branch `chore/release`)

**Kết quả: đạt.** Mobile và Desktop đều ≥ 97 ở cả 4 hạng mục.

| Trang | Chế độ | Trước (main `501defa`) | Sau (`chore/release`) |
| --- | --- | --- | --- |
| `/` | Mobile | 97 / 100 / 96 / 100 | **99 / 100 / 100 / 100** |
| `/` | Desktop | 100 / 100 / 96 / 100 | **100 / 100 / 100 / 100** |
| `/venues/nha-thi-dau-binh-minh` | Mobile | 98 / 100 / 96 / 100 | **98 / 100 / 100 / 100** |
| `/venues/nha-thi-dau-binh-minh` | Desktop | 100 / 100 / 96 / 100 | **100 / 100 / 100 / 100** |

Thứ tự điểm: Performance / Accessibility / Best Practices / SEO. Mỗi ô là trung vị của 5 lần đo (Mobile) hoặc 3 lần đo (Desktop).

Chi tiết Mobile (khoảng giá trị qua các lần đo):

| Trang | Bản | Performance | TBT | LCP | CLS |
| --- | --- | --- | --- | --- | --- |
| `/` | Trước | 94–97 | 180–280 ms | 0,9–1,1 s | 0,002 |
| `/` | Sau | 99–100 | 70–150 ms | 1,1 s | 0 |
| Bình Minh | Trước | 98–99 | 130–170 ms | 1,0–1,1 s | 0,002 |
| Bình Minh | Sau | 97–98 | 160–190 ms | 1,1 s | 0 |

### Đã sửa

- **Best Practices 96 → 100:** header gọi `GET /api/auth/me` ở mọi trang; khách chưa đăng nhập nhận 401 và trình duyệt ghi lỗi vào console (audit `errors-in-console`). `proxy.ts` trả `{ data: null }` khi không có cookie phiên (không gọi API).
- **Bỏ `inlineCss`:** khi bật, Next chèn ~108 KB CSS vào `<style>` và lặp thêm 2 lần trong payload RSC; HTML trang chủ ~417 KB. Tắt đi HTML còn ~75 KB, CSS là file riêng được cache giữa các trang.
- **Bớt JavaScript trang chủ (~170 KB chưa nén):** ô tìm sân dùng `useState` + `<select>` gốc thay React Hook Form và Radix Select; menu tài khoản (Radix DropdownMenu) chỉ tải khi đã đăng nhập (`next/dynamic`).
- Sentry không thêm JS ban đầu: SDK chỉ tải (import động) khi có `NEXT_PUBLIC_SENTRY_DSN`.

### Cách đo

- Máy local Windows 11, Chrome 158 headless, Lighthouse CLI `lighthouse@13.6.0`, cấu hình mặc định (Mobile: giả lập mạng chậm + CPU chậm 4 lần) và `--preset=desktop`.
- Bản build: `next build` rồi `next start -p 5500` (`SITE_URL=http://localhost:5500`, `API_URL=http://localhost:6900`); API dev chạy cổng 6900 với DB dev đã `npm run db:seed`. Không có `NEXT_PUBLIC_SENTRY_DSN`.
- Lệnh: `npx lighthouse@13.6.0 <url> [--preset=desktop] --chrome-flags="--headless=new --disable-gpu"`.
- Trang chi tiết đo cụm "Nhà thi đấu Bình Minh" (Q-QA-13 của venue-browse).
- "Trước" đo trên commit `501defa` (main) cùng máy, cùng lệnh, cùng phiên; báo cáo HTML / JSON lưu ngoài repo.

### Lưu ý

- **`--disable-gpu`:** khi máy đang bận, Chrome headless bật GPU trên Windows có lúc treo luồng chính 400–500 ms mà không dùng CPU (trace: task `RunTask` có `tdur` = 0). Lighthouse nhân 4 lần thời gian này khi giả lập CPU chậm, nên TBT nhảy 1–3 giây và Performance chỉ còn 70–80 với mọi bản build đã thử (kể cả bản bỏ Sentry, bản bỏ `inlineCss`) và cả trang chi tiết vốn đạt 92 lúc máy rảnh; dao động theo tải máy, không theo code. Tắt GPU thì kết quả ổn định như bảng trên.
- Điểm trên máy local chỉ để tham khảo; điểm thật trên bản deploy (Vercel + API Railway / Render) có thể khác do mạng, CDN, vị trí máy chủ và thời gian API trả lời. Khi deploy xong nên đo lại bằng PageSpeed Insights hoặc Chrome DevTools (chế độ Mobile, cửa sổ ẩn danh) và cập nhật bảng này.
