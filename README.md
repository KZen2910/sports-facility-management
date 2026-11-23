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

### Tài khoản thử

Sau khi chạy `cd api && npm run db:seed`. **Chỉ dùng cho dev / demo**, không dùng ở môi trường thật. Chạy lại seed sẽ đặt lại mật khẩu về `Demo@12345`. Seed từ chối chạy khi `NODE_ENV=production`; chỉ bản demo công khai mới đặt thêm `ALLOW_DEMO_SEED=true`.

| Vai trò | Email | Mật khẩu | Trang sau khi đăng nhập |
| --- | --- | --- | --- |
| Quản lý | `admin@demo.local` | `Demo@12345` | `/admin` |
| Nhân viên | `staff@demo.local` | `Demo@12345` | `/staff` |
| Khách hàng | `customer@demo.local` | `Demo@12345` | `/` |

Mỗi lần chạy seed, **mọi đơn** của `customer@demo.local` bị xoá và tạo lại theo giờ chạy (đơn huỷ được, đơn trong 24 giờ tới, 12 đơn đã qua, đơn đã huỷ), nên khách demo không chạm giới hạn 10 đơn sắp tới và thử được đủ trường hợp của **Đơn của tôi**. **Chạy lại `cd api && npm run db:seed` trước khi nghiệm thu hoặc chạy Postman.** Chi tiết: `docs/api/README.md`.

`staff@demo.local` được gán 3 cụm (Ánh Dương, Sao Mai, Đêm Xanh); lịch **hôm nay** ở `/staff` có đơn mẫu đủ trạng thái (đã check-in, đang diễn ra, trong cửa sổ check-in, chưa tới giờ, định kỳ 2/4, sân ngừng) tính theo **giờ chạy seed**. **Trước khi demo `/staff`, chạy seed trong khung 08:00 – 19:00 giờ VN**; ngoài khung đó một số đơn mẫu bị bỏ (seed in lý do).

### Deploy bản demo công khai

Ngoài checklist deploy (`docs/features/auth/design.md` mục 2.12): đặt biến `DEMO_READONLY_EMAILS` cho api bằng các email tài khoản thử ở trên (phân tách dấu phẩy). Các tài khoản này vẫn đăng nhập, đặt sân, huỷ đơn được, nhưng **không đổi được mật khẩu và hồ sơ** (API trả `403 DEMO_ACCOUNT_READONLY`), để một người xem không khoá mất tài khoản thử của người khác. Máy dev và môi trường khác để trống biến này. Chạy lại seed sẽ làm mọi phiên cũ của tài khoản demo hết hiệu lực (seed đặt lại mật khẩu).

### Chạy test API

```bash
cd api
npm run test:unit               # test không cần database
npm test                        # tất cả, gồm test tích hợp (*.int.test.ts) cần MySQL
```

**Không chạy `npm test` của api song song nhiều lượt trên cùng database test** (hai terminal, hai agent, watch mode cùng lúc với một lượt chạy khác): các lượt dọn dữ liệu của nhau, test đỏ hàng loạt kiểu 401 / lỗi khoá ngoại / deadlock dù code đúng. Trong một lượt, các file test đã chạy tuần tự (`fileParallelism: false`). Thấy đỏ hàng loạt như vậy thì kiểm còn tiến trình `vitest` nào khác đang chạy không rồi chạy lại.

Test tích hợp dùng **database riêng** tên kết thúc bằng `_test` (test từ chối chạy nếu không phải), không đụng tới database dev:

```bash
# 1. Tạo database test (một lần).
#    MySQL cài trực tiếp (mẫu dùng cổng 3307, user root):
mysql -uroot -p -P 3307 -e "CREATE DATABASE IF NOT EXISTS sports_facility_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
#    Hoặc Docker:
docker compose exec mysql mysql -uroot -p -e "CREATE DATABASE IF NOT EXISTS sports_facility_test; GRANT ALL PRIVILEGES ON sports_facility_test.* TO 'sfm'@'%';"
# 2. Cấu hình và áp migration
cd api
cp .env.test.example .env.test  # điền mật khẩu vào DATABASE_URL (sửa cổng / user nếu khác)
npm run test:db:prepare
npm run test:int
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

Ảnh minh hoạ môn trong `web/public/images/sports/` tự vẽ cho dự án. Font Be Vietnam Pro dùng cho ảnh Open Graph (`web/src/assets/fonts/`) theo giấy phép SIL Open Font License 1.1 (`OFL.txt` đi kèm).
