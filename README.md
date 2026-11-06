# Sports Facility Booking & Management System

Hệ thống đặt và quản lý sân thể thao (bóng đá mini, pickleball, cầu lông): khách đặt sân theo giờ hoặc định kỳ hằng tuần, hệ thống chống trùng lịch bằng transaction MySQL, nhân viên nhận và cập nhật công việc trên bảng Kanban.

> Trạng thái: **đang xây dựng – bản 1 (tuần 1/6)**. Kế hoạch chi tiết: [docs/plan.md](docs/plan.md)

## Công nghệ

| Phần | Công nghệ |
| --- | --- |
| Frontend (`web/`) | Next.js (App Router), TypeScript, Tailwind CSS, shadcn/ui, TanStack Query, React Hook Form + Zod |
| Backend (`api/`) | Node.js, Express, TypeScript, Zod, Helmet, express-rate-limit |
| Database | MySQL 8 + Prisma |
| Xác thực | JWT trong cookie httpOnly, bcrypt |
| Hạ tầng | Docker, GitHub Actions |

## Vai trò người dùng

- **Khách hàng**: tìm sân trống, đặt sân, đặt định kỳ, huỷ đơn
- **Nhân viên**: xem lịch sân trong ngày, check-in khách, xử lý công việc được giao
- **Quản lý**: quản lý cụm sân, sân con, bảng giá, giao việc, xem thống kê

## Chạy trên máy

Yêu cầu: Node.js 22 (xem `.nvmrc`), MySQL 8.4 (cài trực tiếp hoặc chạy bằng Docker).

```bash
# 0. Công cụ dùng chung (Prettier, Husky) – chạy một lần ở thư mục gốc
npm install

# 1. MySQL
#    Cài trực tiếp: tạo database sports_facility (utf8mb4)
#    Hoặc Docker:   cp .env.example .env && docker compose up -d mysql

# 2. Backend
cd api
cp .env.example .env            # điền DATABASE_URL, JWT_SECRET
npm install
npx prisma migrate dev --name init
npm run db:seed                 # dữ liệu mẫu + tài khoản demo
npm run dev                     # http://localhost:5000/api/health

# 3. Gọi thử API: import collection Postman trong docs/api/ (xem docs/api/README.md)
# 4. Frontend: xem web/README.md
```

Tài khoản demo sau khi seed (mật khẩu chung `Demo@12345`, chỉ dùng cho dev): `admin@demo.local`, `staff@demo.local`, `customer@demo.local`.

## Cấu trúc thư mục

```
├── api/          Express + Prisma (REST API)
├── web/          Next.js (trang khách, nhân viên, admin)
├── docs/         Kế hoạch, user story, tài liệu API
├── CLAUDE.md     Hướng dẫn dự án cho Claude Code
└── docker-compose.yml
```

## Giấy phép

MIT
