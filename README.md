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

Yêu cầu: Node.js 20+, Docker Desktop.

```bash
# 1. Chạy MySQL
cp .env.example .env            # điền mật khẩu MySQL
docker compose up -d mysql

# 2. Backend
cd api
cp .env.example .env            # điền DATABASE_URL, JWT_SECRET
npm install
npx prisma migrate dev --name init
npm run dev                     # http://localhost:5000/api/health

# 3. Frontend: xem web/README.md
```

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
