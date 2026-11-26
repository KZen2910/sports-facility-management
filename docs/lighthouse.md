# Điểm Lighthouse

Yêu cầu (docs/plan.md 6.3, bước 14): trang chủ `/` và chi tiết cụm sân `/venues/[slug]` đạt **≥ 90** ở cả 4 hạng mục Performance, Accessibility, Best Practices, SEO.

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
