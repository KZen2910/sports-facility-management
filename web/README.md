# web – Frontend (Next.js)

Thư mục này sẽ chứa ứng dụng Next.js cho cả 3 khu vực: khách hàng, nhân viên (`/staff`) và quản trị (`/admin`).

## Khởi tạo (làm ở tuần 1)

Chạy ở **thư mục gốc** của repo (xoá file README này trước, vì create-next-app cần thư mục trống):

```bash
npx create-next-app@latest web --typescript --tailwind --eslint --app --src-dir --import-alias "@/*"
cd web
npm install @tanstack/react-query react-hook-form zod @hookform/resolvers date-fns @dnd-kit/core @dnd-kit/sortable lucide-react
npx shadcn@latest init
npx shadcn@latest add button input form card dialog sonner
```

Tạo file `web/.env.local`:

```
NEXT_PUBLIC_API_URL=http://localhost:5000/api
```

## Cấu trúc dự kiến

```
src/
├── app/
│   ├── (public)/      trang chủ, tìm sân, chi tiết sân
│   ├── (auth)/        login, register
│   ├── account/       đơn của tôi, hồ sơ
│   ├── staff/         lịch hôm nay, việc của tôi
│   └── admin/         quản trị, Kanban
├── components/        component dùng chung (shadcn/ui nằm trong components/ui)
├── features/          booking, venues, tasks: hook + component theo chức năng
├── lib/               api client, format tiền và giờ
└── schemas/           schema Zod cho form
```
