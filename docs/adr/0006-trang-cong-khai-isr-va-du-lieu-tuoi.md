# ADR-0006: Trang công khai – HTML render trên server có cache, lưới giờ tươi phía trình duyệt, hạn mức riêng cho request render

- **Ngày:** 2026-11-09
- **Trạng thái:** Chấp nhận (2026-11-09, duyệt cùng `docs/features/venue-browse/design.md`)

## Bối cảnh
Bước 4 làm 3 trang công khai `/`, `/venues`, `/venues/[slug]`. Có ba yêu cầu kéo nhau:

1. **SEO** (CLAUDE.md, plan 6.1): nội dung chính phải có trong HTML do máy chủ trả; `/venues/[slug]` dùng ISR; Lighthouse ≥ 90.
2. **Dữ liệu tươi:** lưới giờ trống phải phản ánh đơn vừa đặt; một bản HTML cache 5 phút sẽ cho khách bấm vào ô đã có người đặt.
3. **Hạ tầng hiện có:** web không truy cập DB, chỉ gọi API Express (`API_URL`); API đếm rate limit theo IP và chỉ tin IP người dùng do server Next gửi kèm khoá nội bộ (CAO-1). Trang ISR **không được** đọc `headers()` (đọc là thành trang động), nên request render không có IP người dùng → API thấy toàn bộ là IP server Next, chung hạn mức 300 / 15 phút. CI build web **không chạy API**.

## Các phương án
**Độ tươi**
1. **Cả trang động (SSR mỗi request, `no-store`)**: luôn tươi; nhưng mỗi lượt xem gọi API 2–3 lần, TTFB cao hơn, không tận dụng cache – ngược quy tắc "dùng ISR" của dự án.
2. **Cả trang ISR, lưới giờ cũng render trên server**: nhanh, SEO tốt; nhưng lưới cũ tới 5 phút → khách bấm ô đã đặt, trải nghiệm kém.
3. **Tách hai lớp**: thông tin cụm + bảng giá (ít đổi) render trên server có cache (ISR 300 giây cho `/venues/[slug]`, data cache cho `/` và sitemap); lưới giờ (đổi liên tục, không cần SEO) là client component gọi API `no-store` bằng TanStack Query, làm mới khi đổi ngày / quay lại tab.

**Rate limit cho request render**
1. **Giữ nguyên** (đếm theo IP server Next, 300 / 15 phút): một đợt render lại nhiều trang hoặc sitemap có thể làm cả web công khai báo lỗi 429.
2. **Bỏ qua rate limit** khi có khoá nội bộ đúng: đơn giản; nhưng khoá lộ thì không còn chặn gì.
3. **Hạn mức riêng** `internal-render` (3000 / 15 phút) cho request có khoá đúng mà không kèm IP người dùng; request có IP vẫn đếm theo người dùng.

**Trang không có tham số (`/`)**
1. **ISR** `revalidate = 60`: render lúc build → CI build gọi API không có → hỏng build.
2. **`force-dynamic` + `fetch(..., { next: { revalidate: 60 } })`**: HTML vẫn render trên server, dữ liệu API cache 60 giây, không gọi API lúc build.

## Quyết định
- **Độ tươi:** phương án 3. `/venues/[slug]` ISR 300 giây với `generateStaticParams` trả `[]` (render lần đầu khi có người mở, không render lúc build); `?date=` đọc phía trình duyệt trong `Suspense`. Lưới giờ: `GET /api/venues/:slug/availability` trả `Cache-Control: no-store`, client query `staleTime: 0`. `/venues` động (đọc `searchParams`), `no-store`. `/` và `sitemap.ts` dùng `force-dynamic` + data cache (60 giây / 1 giờ).
- **Rate limit:** phương án 3 – sửa `clientKey` / `globalLimiter` trong `api/src/middlewares/rateLimit.ts`.
- Lưới chỉ là **ảnh chụp**; tính đúng khi đặt vẫn do transaction + `FOR UPDATE` của bước 5 bảo đảm (ADR-0001).

## Hệ quả
- Dễ hơn: SEO đủ (HTML có tên, địa chỉ, giá, JSON-LD), API ít bị gọi cho phần tĩnh, lưới tươi mà không cần Socket.io; CI build web không cần API.
- Khó hơn / giới hạn: thông tin cụm, bảng giá, việc ngừng hoạt động trễ tối đa 5 phút trên trang chi tiết (lưới tươi vẫn báo 404 khi cụm vừa ngừng); không có revalidate theo yêu cầu khi Quản lý sửa (cần cơ chế bí mật api → web, để sau). Trang ISR không bao giờ được gọi `headers()` / `cookies()` – review code phải kiểm, `next build` phải hiển thị route là ISR.
- Danh sách `/api/venues` lọc giá và giờ trống trong bộ nhớ (≤ 500 ứng viên, 2 câu truy vấn). Khi số cụm lên hàng nghìn: chuyển "giá từ" sang SQL `MIN(price_per_hour) … GROUP BY venue_id` (so sánh chuỗi `HH:mm` với giờ mở cửa), thêm index `venues(is_active, created_at)`, phân trang trong DB.
- Việc thêm: hằng số `INTERNAL_RENDER_LIMIT`, test rate limit 3 ca; biến `SITE_URL` cho web.

## Cập nhật 2026-11-11 (review bảo mật venue-browse)
- **TB-1:** trang ISR `/venues/[slug]` chỉ gọi API chi tiết khi slug nằm trong danh sách cụm hiển thị (`/api/sitemap/venues`, data cache 5 phút, tag `public-venue-slugs`; sitemap dùng chung nên cũng tươi 5 phút thay vì 1 giờ). Slug bịa không còn biến mỗi lượt mở thành 1 request vào hạn mức `internal-render`. Đánh đổi: cụm mới có trang chi tiết chậm tối đa 5 phút. Khi có cơ chế bí mật api → web thì `revalidateTag` tag này.
- **TH-1:** request từ trình duyệt qua proxy `/api/*` không xác định được IP người dùng thì **không** gửi khoá nội bộ (`browserProxyHeaders`), để trình duyệt không lọt vào hạn mức `internal-render`; render server vẫn gửi khoá không kèm IP như cũ.
- **BUG-01:** `proxy.ts` chặn slug sai định dạng trước route ISR (308 về chữ thường, còn lại trang 404 cố định) để không sinh mục cache theo slug tuỳ ý.
