# web – Frontend (Next.js)

Ứng dụng Next.js (App Router) cho cả 3 khu vực: khách hàng, nhân viên (`/staff`) và quản trị (`/admin`).

Next.js 16 · React 19 · TypeScript strict · Tailwind CSS 4 · shadcn/ui (Radix) · TanStack Query · React Hook Form + Zod · Vitest.

## Chạy trên máy

Yêu cầu: Node.js 22 (`.nvmrc` ở thư mục gốc). API chạy ở `http://localhost:5000` (xem README gốc).

```bash
cd web
cp .env.example .env.local   # không bắt buộc: mặc định đã là http://localhost:5000
npm install
npm run dev                  # http://localhost:3000
```

| Lệnh | Việc |
| --- | --- |
| `npm run dev` | Chạy dev server |
| `npm run lint` | ESLint |
| `npm run typecheck` | Sinh kiểu route (`next typegen`) rồi `tsc --noEmit` |
| `npm test` | Vitest (chạy một lần); `npm run test:watch` để chạy theo dõi |
| `npm run build` / `npm start` | Build và chạy bản production |
| `npm run e2e` | Test E2E Playwright (build api + web rồi chạy; cần `E2E_DATABASE_URL`, xem [docs/testing.md](../docs/testing.md)); `e2e:ui`, `e2e:run`, `e2e:report` |
| `npm run storybook` / `npm run build-storybook` | Storybook ở cổng 6006 / bản tĩnh `storybook-static/` |

Thêm component shadcn/ui: `npx shadcn@latest add <tên>` (cấu hình trong `components.json`, style `radix-nova`). Sau đó chạy `npm run format` ở thư mục gốc.

## Biến môi trường

| Biến | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `API_URL` | `http://localhost:5000` | Địa chỉ API Express. Chỉ dùng ở server, không có tiền tố `NEXT_PUBLIC_`. Khi `NODE_ENV=production` và có `INTERNAL_API_KEY` thì bắt buộc `https://` (trừ `localhost` / `127.0.0.1`), sai thì build / start dừng |
| `INTERNAL_API_KEY` | (trống) | Khoá nội bộ dùng chung với API (xem `.env.example`). Chỉ dùng ở server |
| `SITE_URL` | `http://localhost:3000` (chỉ khi không phải production) | Địa chỉ gốc của web (không có `/` cuối) cho canonical, Open Graph, `sitemap.xml`, `robots.txt`, JSON-LD và Location chuyển hướng của `proxy.ts` (về `/login`, slug chữ hoa). **Phải khớp origin đang mở** (cả cổng, ví dụ `next start -p 4200` → `http://localhost:4200`). Khi `NODE_ENV=production` (`next build`, `next start`) **bắt buộc**: thiếu hoặc sai (không phải `http(s)://host[:cổng]`, có đường dẫn / query) thì build / start dừng kèm thông báo (T-1) |
| `DEV_ALLOWED_ORIGINS` | (trống) | Chỉ cho `npm run dev`: hostname khác `localhost` được mở dev server, tách dấu phẩy (ví dụ `192.168.1.10`) |

### SITE_URL khi deploy

- Mỗi origin phục vụ web cần `SITE_URL` của chính nó. Bản preview (mỗi Pull Request một tên miền), staging và production là các môi trường riêng, đặt biến riêng cho từng môi trường; dùng chung `SITE_URL` của production thì `/login?next=…` ở bản preview chuyển khách sang production.
- Một bản build chỉ có một `SITE_URL`. Nếu cùng một web mở được qua nhiều host (ví dụ `www.` và tên miền gốc), chọn một host chính làm `SITE_URL` và **chuyển hướng host còn lại ở tầng hạ tầng** (cấu hình tên miền / redirect của Vercel, CDN, reverse proxy), không xử lý trong `proxy.ts` bằng header `Host` (client tự gửi được, TB-3).

### Mở dev server từ điện thoại (IP LAN)

Next 16 chặn tải JS dev từ hostname khác `localhost`, nên mở `http://<IP LAN>:3000` thì trang hiện ra nhưng không hydrate (bấm "Đăng nhập" không chạy). Thêm IP của máy vào `web/.env.local` rồi chạy lại `npm run dev`:

```bash
DEV_ALLOWED_ORIGINS=192.168.1.10   # IP LAN của máy chạy dev, nhiều giá trị thì tách dấu phẩy
```

Trình duyệt luôn gọi đường dẫn tương đối `/api/...`; `next.config.ts` dùng `rewrites` chuyển `/api/:path*` sang `${API_URL}/api/:path*`. Nhờ vậy cookie phiên `access_token` (httpOnly, `SameSite=Lax`) là cookie cùng domain trên mọi trình duyệt (ADR-0002). `rewrites` được tính lúc build, nên trên nơi deploy phải đặt `API_URL` trước khi build.

## Cấu trúc thư mục

```
src/
├── app/                 route (App Router): layout.tsx, page.tsx, robots.ts
│   ├── (public)/        (sẽ có) trang chủ, tìm sân, chi tiết sân
│   ├── (auth)/          (sẽ có) login, register
│   ├── account/         (sẽ có) đơn của tôi, hồ sơ – noindex
│   ├── staff/           (sẽ có) lịch hôm nay, việc của tôi – noindex
│   └── admin/           (sẽ có) quản trị, Kanban – noindex
├── components/
│   ├── ui/              component shadcn/ui (sinh bằng CLI, sửa khi cần)
│   ├── layout/          header, footer
│   └── providers/       QueryProvider (TanStack Query)
├── features/            (sẽ có) theo chức năng: hook gọi API + component
└── lib/
    ├── api.ts           apiFetch + ApiError { status, code, message, details }
    ├── error-messages.ts  câu thông báo tiếng Việt theo error.code
    ├── format.ts        formatVnd, formatDate, formatTime, formatDateTime (giờ Việt Nam)
    ├── site.ts          tên, mô tả trang web
    └── utils.ts         cn() của shadcn/ui
```

## Quy ước

- Tiền, ngày, giờ chỉ định dạng qua `@/lib/format` (luôn theo Asia/Ho_Chi_Minh).
- Gọi API qua `apiFetch` và hiện lỗi bằng `getErrorMessage(error, { MA_LOI: "Câu riêng" })`.
- Form: React Hook Form + Zod, dựng bằng component `Field` của shadcn/ui (bản Radix mới không còn component `form`).
- Mọi màn hình lấy dữ liệu có đủ 4 trạng thái: đang tải (`Skeleton`), lỗi (có nút thử lại), rỗng, có dữ liệu.
- Chi tiết: mục "Quy tắc frontend" và "Quy tắc SEO" trong `CLAUDE.md` ở thư mục gốc.
