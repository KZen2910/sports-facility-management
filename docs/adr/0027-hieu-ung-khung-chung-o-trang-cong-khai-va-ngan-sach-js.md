# ADR-0027: Hiệu ứng khung chung ở trang công khai và ngân sách JS

- **Ngày:** 2026-12-12
- **Trạng thái:** Chấp nhận (2026-12-12)
- **Chức năng:** [ui-shell](../features/ui-shell/design.md) (US-05, US-06, BR-10); liên quan ux-power BR-19, [ADR-0025](0025-cau-hinh-chu-de-theo-mua-nhung-vao-html-isr.md)

## Bối cảnh

ui-shell muốn hai hiệu ứng áp cả cho trang công khai `/`, `/venues`, `/venues/[slug]`:

- **Thanh tải chuyển trang** (US-05): hiện sau 300ms nếu trang mới chưa sẵn sàng.
- **Hiện dần khi cuộn** (US-06): khối bên dưới mờ dần + trồi lên khi cuộn tới.

Ràng buộc:

- ux-power BR-19 cấm thêm JS khung chuyển trang vào trang công khai; Lighthouse 4 hạng mục phải ≥ 90 (bản đo hiện tại: `/` Performance 99–100, chi tiết cụm 97–98, CLS 0).
- **Không được** đặt `app/loading.tsx` ở gốc: layout khu cần đăng nhập nằm trong Suspense, redirect 307 về `/login` thành chuyển trang phía trình duyệt (commit `499e945`).
- Trang công khai là Server Component / ISR; HTML server, metadata, JSON-LD không được đổi; nội dung phải đọc được khi tắt JS (SEO).
- CLS = 0 (BR-02), giảm chuyển động tắt mọi hiệu ứng (BR-01).

## Các phương án

**Thanh tải**

1. **`loading.tsx` ở gốc / ở từng nhóm trang công khai**: không cần JS riêng. Nhược: ở gốc thì phá redirect 307; ở từng nhóm thì chỉ hiện skeleton, không phải thanh, và thay luôn nội dung.
2. **Bọc `next/link` + `useLinkStatus`**: biết chính xác link đang chờ. Nhược: phải thay mọi `Link`, không bắt Back / Forward, `router.push`.
3. **Bắt `click` trên `<a>` + `popstate`**: không phụ thuộc API Next. Nhược: tự lọc phím bổ trợ / `target` / tải xuống, bỏ sót `router.push`.
4. **Hook `onRouterTransitionStart` trong `instrumentation-client.ts` (Next 16) + kết thúc khi `usePathname` / `useSearchParams` đổi**: hook chính thức, bắt `push`, `replace`, `traverse`; không đổi `Link`; file `instrumentation-client.ts` đã có (Sentry). Nhược: không có tín hiệu "huỷ" khi điều hướng bị redirect về đúng URL đang ở → cần hạn tự ẩn.

**Hiện dần**

A. **CSS ẩn sẵn + JS hiện**: nội dung mất khi JS lỗi / tắt; khối trong màn hình đầu bị ẩn tới khi hydrate (hại LCP).
B. **Script `<head>` gắn cờ trước lần vẽ, CSS ẩn khối dưới màn hình**: script không biết khối nào dưới màn hình trước khi bố cục xong.
C. **Animation theo cuộn (`animation-timeline: view()`)**: không JS. Nhược: gắn với vị trí cuộn (chạy ngược khi cuộn lên, không "một lần", không đúng 400ms), Firefox chưa hỗ trợ đủ.
D. **HTML luôn hiện; sau hydrate JS chỉ ẩn những khối đang ở dưới màn hình rồi hiện lại bằng IntersectionObserver**: không JS / không IO / giảm chuyển động → không ẩn gì; khối đang thấy không bị đụng; khoảnh khắc ẩn xảy ra ngoài khung nhìn.

## Quyết định

- **Thanh tải: phương án 4.** Kho trạng thái thuần `lib/nav-progress.ts` (300ms ngưỡng, 200ms mờ, 15 s tự ẩn), component `NavProgress` mount ở `app/layout.tsx` trong `<Suspense fallback={null}>` (vì `useSearchParams`), render rỗng ở server.
- **Hiện dần: phương án D**, chỉ dùng `opacity` + thuộc tính `translate` (không đè `transform` của trang trí mùa), mount `RevealObserver` riêng ở 3 trang công khai.
- **Ngoại lệ có giới hạn của ux-power BR-19** cho đúng hai phần trên:
  - JS ban đầu của `/` và `/venues/[slug]` tăng **≤ 3 KB gzip** so với `main` (đo bằng `npm run size`, ghi `docs/lighthouse.md`).
  - Lighthouse Mobile production, trung vị 3 lần, `/` và `/venues/[slug]` ≥ 90 cả 4 hạng mục; CLS 0.
  - Mã nặng hơn (ngăn kéo tài khoản, Tooltip, khung tìm nhanh, `RouteTransition`) vẫn **không** vào trang công khai; test tĩnh giữ điều này.
  - Vượt ngân sách → cắt theo thứ tự: (1) gỡ hiện dần khỏi trang công khai, (2) chỉ mount `NavProgress` ở 3 layout riêng tư.

## Hệ quả

- Dễ hơn: một điểm bắt đầu điều hướng cho cả `Link`, `router.push`, Back / Forward; không đụng redirect 307; SEO và trải nghiệm không JS giữ nguyên.
- Khó hơn: phải giữ `NavProgress` trong Suspense riêng (lỗi build nếu quên); Sentry sau này muốn `captureRouterTransitionStart` thì gọi chung trong cùng hàm `onRouterTransitionStart`.
- Giới hạn chấp nhận: điều hướng bị redirect về đúng trang đang ở không có tín hiệu kết thúc → thanh tự ẩn sau 15 s; trang có `loading.tsx` kết thúc thanh khi skeleton hiện.
- Việc thêm: test tĩnh cách ly trang công khai, E2E đo CLS và chế độ tắt JS, đo bundle + Lighthouse trước khi merge.
