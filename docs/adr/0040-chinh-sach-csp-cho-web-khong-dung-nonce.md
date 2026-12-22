# ADR-0040: Chính sách Content-Security-Policy cho web, không dùng nonce

- **Ngày:** 2026-12-23
- **Trạng thái:** Đã chấp nhận (chủ dự án đồng ý làm CSP, mục backlog "chưa có CSP" từ các lần review bảo mật)
- **Liên quan:** [ADR-0002](0002-phien-dang-nhap-jwt-cookie-httponly.md), [ADR-0006](0006-trang-cong-khai-isr-va-du-lieu-tuoi.md), [ADR-0017](0017-real-time-sse-cung-ten-mien-va-hub-trong-tien-trinh.md), [ADR-0025](0025-cau-hinh-chu-de-theo-mua-nhung-vao-html-isr.md)

## Bối cảnh

Web (Next.js) chưa gửi `Content-Security-Policy`, nên nếu có lỗ hổng chèn script thì trình duyệt không có lớp chặn thứ hai. Đã rà các nguồn tài nguyên của web:

- Trình duyệt chỉ gọi `/api/...` **cùng origin** (rewrites, ADR-0002) và luồng SSE cùng origin (ADR-0017); không gọi thẳng API khác origin, không WebSocket.
- Font dùng `next/font` (tự host). Không CDN script, không iframe, không Google Maps nhúng, không analytics bên thứ ba. GSAP, three.js, jsQR là gói npm nằm trong bundle.
- Ảnh: file tĩnh cùng origin, ảnh cụm sân từ `res.cloudinary.com`, ảnh xem trước tải lên dùng `blob:`, một số ảnh `data:`.
- Sentry (tuỳ chọn, chỉ khi có `NEXT_PUBLIC_SENTRY_DSN`): trình duyệt gửi lỗi tới origin của DSN.
- Script nhúng trong HTML: script của Next, script đầu trang (giao diện tối, `season-init`) và JSON-LD.

## Các phương án

1. **CSP có nonce** (`'nonce-…'` + `'strict-dynamic'`, tạo trong `proxy.ts`): chặt nhất với script nhúng. Nhưng nonce khác nhau mỗi request, nên mọi trang phải render động; **phá ISR** của `/venues/[slug]` và trang tĩnh (ADR-0006, ADR-0025), tăng TTFB và tải server, làm tụt Lighthouse.
2. **CSP có hash** cho script nhúng: script của Next đổi theo mỗi bản build, phải sinh hash sau build; mong manh, dễ làm hỏng site khi deploy.
3. **CSP tĩnh, `script-src 'self' 'unsafe-inline'`**, đặt qua `headers()` của `next.config.ts`: giữ ISR / trang tĩnh, không đổi code nào của trang. Không chặn được script nhúng chèn vào HTML, nhưng chặn được script nguồn ngoài, `object` / `embed`, `<base>`, form gửi ra ngoài, kết nối ra máy chủ lạ và việc bị nhúng vào trang khác.

## Quyết định

Chọn **phương án 3**, bật thật (không `Report-Only`): web không có endpoint thu báo cáo, còn E2E trên CI (`web/e2e/csp.spec.ts`) đi qua các trang chính và fail khi có vi phạm, nên chế độ báo cáo không có người đọc.

Chuỗi (production, `SITE_URL` là https), dựng bởi `buildCsp()` trong `web/src/lib/csp.ts`, gắn cho mọi đường dẫn trong `web/src/lib/security-headers.ts`:

```
default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline';
img-src 'self' data: blob: https://res.cloudinary.com; font-src 'self';
connect-src 'self' <origin DSN Sentry nếu có>; worker-src 'self';
manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none';
upgrade-insecure-requests
```

- Bỏ khỏi bản đầu: `font-src data:`, `media-src` (rơi về `default-src 'self'`; camera quét QR dùng `srcObject`, không cần nguồn), `worker-src blob:` (three.js đã gỡ; `sw.js` cùng origin nên `'self'` đủ). Giữ `img-src data:` vì ảnh QR check-in tạo bằng `toDataURL`, và `blob:` cho ảnh xem trước tải lên.
- Chỉ nới khi `NODE_ENV` đúng là `development` hoặc `test`; thiếu hoặc giá trị lạ là chặt.
- Development / test: thêm `'unsafe-eval'` vào `script-src` và `ws:` `wss:` vào `connect-src` (React dev, HMR). Production không có.
- `style-src 'unsafe-inline'`: Tailwind, `next/font` và thư viện hiệu ứng đặt `style=""` trực tiếp.
- `upgrade-insecure-requests` chỉ khi production **và** `SITE_URL` bắt đầu bằng `https://`: bản `next start` trên `http://localhost` (CI, máy dev) mà nâng cấp thì tài nguyên cùng origin bị chuyển sang https và hỏng.
- Origin Sentry lấy từ `NEXT_PUBLIC_SENTRY_DSN` lúc build (qua `readSentryDsn`), chỉ nhận host khớp `^[a-z0-9.-]+(:\d+)?$`; thiếu hoặc sai (có `*`, `;`, `'`…) thì không mở thêm nguồn nào.
- Rule áp cho mọi trang trừ `/api` (`/((?!api/|api$).*)`); cùng rule thêm `X-Content-Type-Options: nosniff` và `Referrer-Policy: strict-origin-when-cross-origin`, đứng trước rule `/admin` nên `/admin` vẫn giữ `same-origin`. Không thêm `Permissions-Policy` vì màn quét QR cần camera.
- Zod 4 thăm dò `new Function` (bị CSP chặn, vẫn hoạt động nhưng ghi vi phạm giả): `instrumentation-client.ts` đặt `jitless: true`.
- Nguồn mới (CDN, analytics, iframe…) phải sửa `buildCsp()` kèm test; không thêm `*`.

## Hệ quả

- Thanh công cụ Vercel preview (`vercel.live`) bị chặn trên bản preview vì không nằm trong `script-src` / `connect-src` / `frame-src`; chấp nhận, production không dùng.
- Cần kiểm sau deploy: mở console trang chủ và trang chi tiết cụm sân (không có dòng "Content Security Policy"), gây một lỗi thử gửi tới Sentry và thấy nó xuất hiện, xem ảnh cụm sân Cloudinary hiển thị.

- Không đổi code trang, ISR giữ nguyên.
- Script nhúng chèn được vẫn chạy (hạn chế đã biết của `'unsafe-inline'`); phòng thủ chính vẫn là escape dữ liệu và JSON-LD đã serialize an toàn. Có thể siết bằng nonce sau này nếu bỏ ISR.
- API (Express) chỉ trả JSON; Swagger UI (`/api/docs`) chỉ bật ngoài production và dùng CSP mặc định của Helmet, nên giữ nguyên.
- Rủi ro: thêm nguồn ngoài mà quên cập nhật CSP thì tài nguyên đó bị chặn; E2E `csp.spec.ts` bắt các trang chính, không bắt được nhánh chỉ có ở production thật (Sentry, Cloudinary), cần xem console sau deploy.
