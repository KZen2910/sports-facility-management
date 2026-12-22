# Sports Facility Booking & Management System

Web đặt sân thể thao (bóng đá mini, pickleball, cầu lông) kèm quản lý công việc cho nhân viên sân. Khách đặt sân theo giờ hoặc định kỳ hằng tuần; hệ thống chống đặt trùng bằng transaction MySQL có khoá dòng; nhân viên xem lịch sân trong ngày, check-in khách; quản lý cấu hình sân, bảng giá, giao việc trên bảng Kanban và xem thống kê.

Dự án portfolio Fullstack JavaScript (Next.js + Express + MySQL), làm theo quy trình doanh nghiệp: yêu cầu → thiết kế API / database → test case → code → review bảo mật → nghiệm thu ([docs/process.md](docs/process.md)).

- **Demo:** https://sports-facility-management-nine.vercel.app (tài khoản thử ở [bên dưới](#tài-khoản-thử))
- **Tài liệu API (Swagger):** https://api-production-a904f78a.up.railway.app/api/docs
- **Mã nguồn:** repo này – kế hoạch [docs/plan.md](docs/plan.md), lộ trình [docs/roadmap.md](docs/roadmap.md)

## Ảnh chụp màn hình

| Trang chủ (mobile) | Chi tiết cụm sân (mobile) | Đặt sân (mobile) | Lịch sân hôm nay – nhân viên (mobile) |
| --- | --- | --- | --- |
| <img src="docs/screenshots/trang-chu-mobile.png" alt="Trang chủ trên điện thoại: ô tìm sân theo môn, ngày, giờ" width="200"> | <img src="docs/screenshots/chi-tiet-cum-san-mobile.png" alt="Chi tiết cụm sân trên điện thoại: bảng giá và lưới khung giờ trống" width="200"> | <img src="docs/screenshots/dat-san-mobile.png" alt="Trang đặt sân trên điện thoại: chọn sân con, giờ, đặt một lần hoặc định kỳ" width="200"> | <img src="docs/screenshots/lich-san-hom-nay-mobile.png" alt="Lịch sân hôm nay của nhân viên trên điện thoại, có nút check-in" width="200"> |

| Chi tiết cụm sân (desktop) | Đơn của tôi (desktop) |
| --- | --- |
| ![Chi tiết cụm sân trên máy tính: ảnh, tiện ích, bảng giá, lưới khung giờ trống theo ngày](docs/screenshots/chi-tiet-cum-san-desktop.png) | ![Đơn của tôi trên máy tính: tab sắp tới, đã qua, đã huỷ](docs/screenshots/don-cua-toi-desktop.png) |

| Quản lý – Tổng quan (desktop) | Quản lý – Bảng công việc Kanban (desktop) |
| --- | --- |
| ![Trang tổng quan của quản lý: doanh thu, số đơn, tỷ lệ lấp đầy](docs/screenshots/admin-tong-quan-desktop.png) | ![Bảng Kanban kéo thả: Mới, Đã giao, Đang làm, Xong](docs/screenshots/admin-kanban-desktop.png) |

Toàn bộ ảnh (mobile 375px và desktop): [docs/screenshots/](docs/screenshots/).

## Tính năng (bản 1)

**Khách hàng**
- Tìm sân theo môn, ngày, giờ; xem lưới khung giờ trống của từng sân con và bảng giá theo khung giờ
- Đặt sân một lần (giá tính theo phút từ bảng giá, chống đặt trùng), tối đa 10 đơn sắp tới; trùng giờ thì gợi ý 3 khung trống gần nhất; đặt xong có mã đơn, thêm vào lịch (.ics), chỉ đường Google Maps
- Đặt định kỳ hằng tuần 2–12 tuần, xem trước từng buổi; có buổi trùng thì không tạo buổi nào (tất cả hoặc không)
- "Đơn của tôi": sắp tới / đã qua / đã huỷ, huỷ đơn hoặc huỷ cả chuỗi (chỉ trước giờ chơi 24 giờ), **mã QR check-in** cho từng đơn, sửa hồ sơ, đổi mật khẩu
- Thẻ cụm sân ghi số sân còn trống tối nay
- Email xác nhận đặt sân (kèm mã QR) và báo huỷ (tắt trên bản demo)

**Nhân viên**
- Lịch sân hôm nay theo cụm được phân công (lưới sân × giờ), tìm khách theo tên / số điện thoại, check-in khách trong cửa sổ cho phép
- **Quét mã QR** của khách bằng camera điện thoại (hoặc nhập mã tay) để check-in; mã ký HMAC, chỉ nhận đơn hôm nay trong cụm được phân công ([ADR-0015](docs/adr/0015-ma-qr-check-in-ky-hmac-khong-luu-db.md))
- "Việc của tôi": danh sách việc được giao, cập nhật trạng thái

**Quản lý**
- Cụm sân, sân con, môn; ngừng hoạt động thay vì xoá
- Bảng giá theo sân, ngày trong tuần, khung giờ (giờ thường, cao điểm, cuối tuần), sao chép bảng giá
- Đơn đặt sân: lọc (chip bộ lọc), sắp xếp theo cột, xem chi tiết, huỷ hộ khách kèm lý do; lịch tổng theo tuần
- Bảng Kanban giao việc kéo thả (Mới → Đã giao → Đang làm → Xong), đếm việc quá hạn, lọc nhanh, dùng được trên điện thoại
- Nhân viên (thêm, gán cụm sân), khách hàng (lịch sử đặt, ngừng hoạt động)
- Tổng quan: doanh thu kèm biểu đồ xu hướng theo ngày, số đơn, tỷ lệ lấp đầy theo khung giờ (giờ cao điểm, vạch "bây giờ")

**Chung:** trang công khai có SEO (metadata, Open Graph, JSON-LD, sitemap, ISR), thiết kế ưu tiên mobile, mọi màn hình có đủ 4 trạng thái (đang tải, lỗi kèm thử lại, rỗng, có dữ liệu), thông báo lỗi tiếng Việt theo mã lỗi API, tiền / ngày / giờ định dạng Việt Nam (Asia/Ho_Chi_Minh), trang Chính sách bảo mật, Điều khoản sử dụng, Chính sách huỷ đơn. Giao diện tối (Sáng / Tối / Theo hệ thống), cài được như ứng dụng (PWA, có trang ngoại tuyến), thanh điều hướng đáy trên điện thoại, dùng được bằng bàn phím (link bỏ qua tới nội dung, viền focus thống nhất).

## Tài khoản thử

Mật khẩu chung `Demo@12345`. Dữ liệu demo được làm mới **mỗi giờ** (đơn, chuỗi định kỳ, công việc của tài khoản thử về lại trạng thái mẫu, phiên đăng nhập cũ hết hạn). Tài khoản thử **không đổi được mật khẩu và hồ sơ** để người xem không khoá mất tài khoản của nhau.

| Vai trò | Email | Trang sau khi đăng nhập | Thử gì |
| --- | --- | --- | --- |
| Quản lý | `admin@demo.local` | `/admin` | Tổng quan, bảng giá, Kanban, huỷ hộ đơn |
| Nhân viên | `staff@demo.local` | `/staff` | Lịch sân hôm nay (3 cụm), check-in, việc của tôi |
| Khách hàng | `customer@demo.local` | `/` | Đặt sân, đặt định kỳ, Đơn của tôi, huỷ đơn |

Thêm: `khach2@demo.local` (khách có đơn mẫu cho lưới giờ, chuỗi định kỳ), `staff2@demo.local` (nhân viên cụm Bình Minh). Chi tiết dữ liệu mẫu: [docs/api/README.md](docs/api/README.md).

## Công nghệ

| Phần | Công nghệ |
| --- | --- |
| Frontend (`web/`) | Next.js 16 (App Router, Server Components, ISR), React 19, TypeScript strict, Tailwind CSS 4, shadcn/ui (Radix), TanStack Query, React Hook Form + Zod, dnd-kit (Kanban) |
| Backend (`api/`) | Node.js 22, Express 5, TypeScript strict, Zod, Helmet, express-rate-limit, pino, Nodemailer, OpenAPI / Swagger UI |
| Database | MySQL 8 + Prisma ORM 7 (driver adapter MariaDB) |
| Xác thực | JWT trong cookie httpOnly (`SameSite=Lax`, `Secure`), bcrypt, vô hiệu phiên bằng `token_version` |
| Test | Vitest, Supertest, test tích hợp trên MySQL thật, test đồng thời, mutation test, Postman / Newman |
| Hạ tầng | Docker Compose, GitHub Actions (lint, typecheck, test, build, Prettier, gitleaks), Vercel (web), Railway (API + MySQL + cron), Sentry |

## Kiến trúc

```mermaid
flowchart LR
    B[Trình duyệt] -->|"trang + /api/* (cùng tên miền, cookie httpOnly)"| W["web – Next.js<br/>(Vercel)"]
    W -->|"rewrites /api/* + Server Components<br/>khoá nội bộ + IP người dùng"| A["api – Express<br/>(Railway)"]
    A -->|Prisma, transaction + FOR UPDATE| D[(MySQL 8)]
    J[Cron seed mỗi giờ] --> D
```

- Trình duyệt chỉ gọi tên miền web; Next chuyển tiếp `/api/*` sang API, nên cookie phiên là cookie bên thứ nhất, không cần CORS hay `SameSite=None` ([ADR-0002](docs/adr/0002-phien-dang-nhap-jwt-cookie-httponly.md)).
- API theo module: mỗi module có `*.routes.ts` (phân quyền, validate Zod), `*.controller.ts` (chỉ đọc request / trả response), `*.service.ts` (nghiệp vụ), `*.schema.ts`. Lỗi nghiệp vụ trả `{ error: { code, message } }`, frontend dịch `code` thành câu tiếng Việt.

### Database (các bảng chính)

```mermaid
erDiagram
    users ||--o{ bookings : "đặt"
    users ||--o{ recurring_bookings : "đặt định kỳ"
    users ||--o{ staff_venues : "làm ở"
    venues ||--o{ staff_venues : "có nhân viên"
    venues ||--o{ courts : "gồm"
    sports ||--o{ courts : "môn"
    courts ||--o{ price_rules : "bảng giá"
    courts ||--o{ bookings : "được đặt"
    courts ||--o{ recurring_bookings : ""
    recurring_bookings ||--o{ bookings : "sinh ra các buổi"
    users ||--o{ tasks : "được giao / tạo"
    courts |o--o{ tasks : "gắn sân"
    bookings |o--o{ tasks : "gắn đơn"

    users {
        int id PK
        varchar email UK
        varchar password_hash
        enum role "CUSTOMER | STAFF | ADMIN"
        int token_version
        boolean is_active
    }
    venues {
        int id PK
        varchar slug UK
        varchar name
        char open_time "HH:mm giờ VN"
        char close_time "tối đa 24:00"
        boolean is_active
    }
    sports {
        int id PK
        varchar name UK
    }
    courts {
        int id PK
        int venue_id FK
        int sport_id FK
        varchar name
        boolean is_active
    }
    price_rules {
        int id PK
        int court_id FK
        int day_of_week "0 = CN"
        char start_time
        char end_time
        decimal price_per_hour "DECIMAL(12,0) VND"
    }
    recurring_bookings {
        int id PK
        int user_id FK
        int court_id FK
        int day_of_week
        date start_date
        int weeks "2-12"
    }
    bookings {
        int id PK
        int user_id FK
        int court_id FK
        int recurring_id FK "null nếu đặt một lần"
        datetime start_at "UTC"
        datetime end_at "UTC"
        decimal total_price "DECIMAL(12,0) VND"
        enum status "PENDING | CONFIRMED | CHECKED_IN | CANCELLED"
    }
    tasks {
        int id PK
        varchar title
        enum status "NEW | ASSIGNED | IN_PROGRESS | DONE"
        int position
        int version
        int assignee_id FK
        int court_id FK
        int booking_id FK
    }
    staff_venues {
        int user_id FK
        int venue_id FK
    }
```

Schema đầy đủ: [api/prisma/schema.prisma](api/prisma/schema.prisma).

## Điểm nhấn kỹ thuật

- **Chống đặt trùng bằng transaction + khoá dòng** ([ADR-0001](docs/adr/0001-chong-dat-trung-bang-khoa-dong.md), [ADR-0007](docs/adr/0007-dat-san-khoa-khach-gia-ky-vong-bam-hai-lan.md)): đặt sân chạy trong `prisma.$transaction`, khoá dòng sân bằng `SELECT ... FROM courts WHERE id = ? FOR UPDATE` rồi mới kiểm trùng giờ (`start < otherEnd && end > otherStart`, bỏ đơn đã huỷ). Hai người đặt cùng sân cùng lúc phải xếp hàng: người sau thấy đơn của người trước và nhận `409 BOOKING_CONFLICT`. Chỉ dùng unique index không đủ vì hai khoảng giờ trùng nhau không bằng nhau; kiểm trùng ngoài transaction thì hai request cùng thấy "còn trống". Thứ tự khoá cố định (sân → khách) nên không có deadlock.
- **Đặt định kỳ "tất cả hoặc không"** ([ADR-0010](docs/adr/0010-dat-dinh-ky-tat-ca-hoac-khong-va-gioi-han-chuoi.md)): một transaction khoá sân và khách, kiểm trùng cho mọi buổi bằng một câu truy vấn; có buổi trùng thì trả 409 kèm danh sách ngày trùng, không tạo buổi nào.
- **Tiền dùng `Decimal`**, không dùng `Float`: `0.1 + 0.2 !== 0.3` trong số thực nhị phân; giá tính theo phút cộng nhiều khung giờ sẽ lệch vài đồng. Cột `DECIMAL(12,0)` (VND không có phần lẻ), tính toán bằng `Prisma.Decimal`.
- **Thời gian lưu UTC**, khung giờ trong ngày lưu `HH:mm` giờ Việt Nam, hỗ trợ `24:00` ([ADR-0004](docs/adr/0004-gio-trong-ngay-hhmm-va-2400.md)); hiển thị luôn theo Asia/Ho_Chi_Minh.
- **Đổi trạng thái bằng `UPDATE` có điều kiện** ([ADR-0009](docs/adr/0009-doi-trang-thai-don-bang-update-co-dieu-kien.md)): huỷ / check-in song song chỉ một request thắng, không cần khoá.
- **Kanban kéo thả an toàn khi nhiều người sửa** ([ADR-0013](docs/adr/0013-bang-cong-viec-khoa-bang-vi-tri-so-nguyen-va-phien-ban.md)): vị trí số nguyên có khoảng cách, cột `version` chống ghi đè.
- **Bảo mật:** mọi route ghi dữ liệu có validate Zod và kiểm quyền ở API (khách chỉ thấy đơn của mình, nhân viên chỉ thấy cụm được gán – [ADR-0011](docs/adr/0011-phan-quyen-nhan-vien-theo-cum-san.md)); rate limit đăng nhập theo IP và theo email; vô hiệu phiên khi đổi mật khẩu / ngừng tài khoản ([ADR-0008](docs/adr/0008-vo-hieu-phien-bang-token-version.md)); Helmet (API), CSP cho web ([ADR-0039](docs/adr/0039-chinh-sach-csp-cho-web-khong-dung-nonce.md)); log và Sentry không chứa mật khẩu, token, cookie.
- **Email gửi sau commit** ([ADR-0014](docs/adr/0014-email-gui-sau-commit-trong-tien-trinh.md)): lỗi SMTP không làm hỏng đơn đặt sân.

Tất cả quyết định kiến trúc: [docs/adr/](docs/adr/).

## Chạy trên máy

Yêu cầu: Node.js 22 (`.nvmrc`), MySQL 8.4 (cài trực tiếp **hoặc** Docker).

### Cách 1 – MySQL cài trực tiếp

```bash
# 0. Công cụ dùng chung (Prettier, Husky) – một lần ở thư mục gốc
npm install

# 1. Tạo database sports_facility (utf8mb4) và user có quyền trên database đó

# 2. API
cd api
cp .env.example .env            # sửa DATABASE_URL, JWT_SECRET (lệnh sinh secret có trong file)
npm install
npx prisma migrate dev          # tạo bảng
npm run db:seed                 # dữ liệu mẫu + tài khoản thử
npm run dev                     # http://localhost:5000/api/health · Swagger: /api/docs

# 3. Web (terminal khác)
cd web
cp .env.example .env.local      # không bắt buộc: mặc định gọi http://localhost:5000
npm install
npm run dev                     # http://localhost:3000
```

### Cách 2 – Docker (MySQL + API trong container)

```bash
cp .env.example .env            # mật khẩu MySQL cho docker-compose.yml
cp api/.env.example api/.env    # sửa JWT_SECRET; để trống SMTP_HOST (trong container không có Mailpit)
docker compose up -d --build    # MySQL + API, API tự chạy migrate deploy khi khởi động
docker compose exec api npm run db:seed:prod   # dữ liệu mẫu (seed đã biên dịch, không cần tsx)
curl http://localhost:5000/api/health

cd web && npm install && npm run dev            # web chạy trên máy, gọi API ở cổng 5000
```

Chỉ chạy MySQL bằng Docker, API chạy trên máy: `docker compose up -d mysql` rồi làm bước 2–3 của cách 1 (`DATABASE_URL` dùng user / mật khẩu trong `.env` gốc).

### Bật trợ lý AI trong widget chat (tuỳ chọn)

Mặc định **tắt**: widget chạy với menu câu hỏi soạn sẵn, không gọi dịch vụ ngoài. Để bật, trong `api/.env` đặt `AI_ENABLED=true` và `ANTHROPIC_API_KEY=<khoá Anthropic của bạn>` (bí mật, không commit; thiếu khoá thì AI tự tắt, app vẫn chạy), rồi chạy lại API. `AI_DAILY_BUDGET_USD` (mặc định `1`) là ngân sách mỗi ngày; hết thì AI tạm nghỉ tới 00:00 giờ VN; khách vãng lai chỉ được dùng tối đa 40% ngân sách ngày (hết phần này thì chỉ vãng lai bị tạm nghỉ, khách đăng nhập vẫn hỏi được). Bản demo công khai giới hạn 30 lượt / ngày / khách đăng nhập và **10 lượt / ngày / IP cho khách vãng lai (nhiều người chung một IP chia chung 10 lượt)**. Bot chỉ đề xuất, đặt / huỷ chỉ chạy khi bấm nút trên thẻ xác nhận ([ADR-0023](docs/adr/0023-tro-ly-ai-chi-de-xuat-vong-lap-tool-tu-host.md)). Chi tiết: [docs/api/README.md](docs/api/README.md#thư-mục-trợ-lý-ai).

Gọi thử API bằng Postman: [docs/api/README.md](docs/api/README.md). Seed tính đơn mẫu theo giờ chạy: chạy lại `npm run db:seed` trước khi thử. Đơn mẫu cho `/staff` đầy đủ nhất khi seed trong 08:00 – 19:00 giờ VN.

### Kết nối ứng dụng AI qua MCP (tuỳ chọn)

Mặc định **tắt**. Để bật, trong `api/.env` đặt `MCP_ENABLED=true` rồi chạy lại API (production cần `WEB_URL` là `https`). Sau khi đăng nhập, vào **Tài khoản** để tạo token cá nhân (hiện đúng một lần, hạn 30 hoặc 90 ngày, tối đa 5 token, thu hồi được ngay), rồi dán vào ứng dụng AI của bạn:

Địa chỉ máy chủ là `<SITE_URL>/api/mcp` (chạy máy: `http://localhost:3000/api/mcp`); web chuyển tiếp mọi `/api/*` sang API qua rewrites, nên đây cũng là địa chỉ trang Tài khoản hiện. Gọi thẳng API `http://localhost:5000/api/mcp` cũng được khi chạy trên máy, nhưng đếm giới hạn theo IP sẽ khác (không qua `x-client-ip` của web).

```bash
# Claude Code (không dùng --scope project: phạm vi đó ghi token vào .mcp.json)
claude mcp add --transport http san-the-thao http://localhost:3000/api/mcp --header "Authorization: Bearer <TOKEN>"
```

VS Code (Copilot) và Claude Desktop (connector tuỳ chỉnh hoặc cầu nối `mcp-remote`) cũng dùng được; mẫu cấu hình hiện trên trang Tài khoản. Khách hỏi được tìm sân, giờ trống, báo giá, chính sách và đơn của mình; nhân viên xem lịch hôm nay và việc của mình; quản lý xem lịch tổng, báo cáo ngày, bảng việc. Token loại "Đọc và ghi" (nhân viên, quản lý) cho phép thêm tạo / cập nhật công việc. **Không có tool đặt, huỷ hay sửa đơn.** **Không hỗ trợ OAuth** (ứng dụng chỉ nhận OAuth không kết nối được); connector của Claude Desktop chạy từ cloud nên chỉ dùng với bản deploy HTTPS, không dùng được `localhost`. Máy chủ MCP không gọi dịch vụ AI nào. Tài khoản demo không tạo được token. Chi tiết, giới hạn tần suất và mã lỗi: [docs/api/README.md](docs/api/README.md#thư-mục-mcp--kết-nối-ứng-dụng-ai), quyết định kiến trúc: [ADR-0024](docs/adr/0024-mcp-token-ca-nhan-http-khong-trang-thai-va-tool-ghi.md).

### Tải ảnh cụm sân lên (Cloudinary, tuỳ chọn)

Mặc định **tắt**: form cụm sân báo "Chức năng tải ảnh chưa được bật", ảnh mẫu (15 ảnh) vẫn dùng được. Để bật, tạo tài khoản [Cloudinary](https://cloudinary.com) (gói miễn phí) và trong `api/.env` đặt **đủ cả ba** `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` (bí mật, không commit; thiếu một phần thì API không khởi động), rồi chạy lại API. Web cần `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME` (chỉ tên cloud) trong `web/.env.local` để hiển thị ảnh. API nhận JPG / PNG / WebP (≤ 5 MB, 800×500 đến 6000 px), mã hoá lại thành WebP, bỏ EXIF / GPS, rồi lưu lên Cloudinary; ảnh không được gắn vào cụm tự bị dọn sau 24 giờ. Test và CI không bao giờ gọi Cloudinary thật. **Bản demo công khai:** tài khoản Quản lý demo bị chặn tải ảnh (`403 DEMO_ACCOUNT_READONLY`, vẫn chọn được ảnh mẫu); muốn thử tải ảnh hãy dùng một tài khoản Quản lý riêng.

Khuyến nghị khi deploy ([ADR-0028](docs/adr/0028-luu-tru-anh-tai-len-media-assets-va-cloudinary.md)): mọi ảnh dùng một biến thể hiển thị cố định, nên có thể chặn người lạ tự đổi transform trên URL công khai. Ở Cloudinary Console → Settings → Security → **Restricted image types / Strict transformations**: bật *Strict transformations* rồi thêm **đúng các chuỗi** sau vào *Allowed strict transformations*: ảnh cụm sân `c_fill,g_center,ar_16:10,w_1600,f_auto,q_auto`, ảnh đại diện `c_fill,g_center,ar_1:1,w_256,f_auto,q_auto`, ảnh bìa `c_fill,g_center,ar_3:1,w_1500,f_auto,q_auto` ([ADR-0029](docs/adr/0029-anh-ho-so-cot-fk-tren-users-va-tai-la-ap-dung.md)). Bản đầu **không bật Strict** (bỏ qua nếu không muốn cấu hình thêm); nếu bật mà chưa thêm đủ các chuỗi trên thì ảnh tương ứng sẽ không hiện.

## Test

| Phần | Lệnh | Nội dung |
| --- | --- | --- |
| API | `cd api && npm test` | Hơn 3.000 test (Vitest + Supertest): unit và test tích hợp trên MySQL thật (database riêng tên `*_test`) |
| API – đồng thời | trong `npm test` | `Promise.all` nhiều request đặt cùng sân cùng giờ → đúng 1 thành công, còn lại 409, không 500, không deadlock ([booking.concurrency.int.test.ts](api/src/modules/bookings/booking.concurrency.int.test.ts)) |
| API – mutation | `cd api && npx tsx scripts/mutate-tasks.ts` (tương tự `mutate-email.ts`, `mutate-dashboard.ts`) | Cố ý làm hỏng code (bỏ điều kiện, đổi so sánh...) trong bộ nhớ; mọi đột biến phải bị test bắt |
| Web | `cd web && npm test` | Hơn 2.100 test (Vitest + Testing Library), gồm test đối chiếu quy tắc với API |
| E2E | `cd web && npm run e2e` | Playwright (Chromium) trên bản build thật: đăng nhập 3 vai trò, đặt / huỷ / đặt định kỳ, check-in, Kanban, widget chat, màn hình 375px. Cần database `*_e2e` riêng, xem [docs/testing.md](docs/testing.md) |
| Storybook | `cd web && npm run storybook` | Component chính ở nhiều trạng thái, sáng / tối (lưới giờ, thẻ đơn, widget chat, Rái Cá); `npm run build-storybook` chạy trong CI |
| Postman | `docs/api/` | Collection cho mọi endpoint, có kiểm mã trạng thái |

Test tích hợp cần database `*_test` riêng:

```bash
# MySQL cài trực tiếp
mysql -uroot -p -e "CREATE DATABASE IF NOT EXISTS sports_facility_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
# Hoặc Docker
docker compose exec mysql mysql -uroot -p -e "CREATE DATABASE IF NOT EXISTS sports_facility_test; GRANT ALL PRIVILEGES ON sports_facility_test.* TO 'sfm'@'%';"

cd api
cp .env.test.example .env.test  # điền mật khẩu vào DATABASE_URL
npm run test:db:prepare
npm test                        # hoặc npm run test:unit (không cần database)
```

Không chạy `npm test` của api nhiều lượt song song trên cùng database test (các lượt dọn dữ liệu của nhau). CI (GitHub Actions) chạy lint, typecheck, test, build, seed hai lần, test E2E Playwright (MySQL 8.4), build Storybook, kiểm Prettier và quét lộ secret trên mỗi Pull Request. Hướng dẫn E2E và Storybook: [docs/testing.md](docs/testing.md).

## Điểm Lighthouse

Đo 2026-11-28 trên **bản demo đã deploy** (Vercel + Railway), Lighthouse 13.6, trung vị 3 lần mỗi chế độ. Thứ tự: Performance / Accessibility / Best Practices / SEO.

| Trang | Mobile | Desktop |
| --- | --- | --- |
| `/` | 99 / 100 / 100 / 100 | 100 / 100 / 100 / 100 |
| `/venues/nha-thi-dau-binh-minh` | 99 / 100 / 100 / 100 | 100 / 100 / 100 / 100 |

Cách đo và các tối ưu đã làm: [docs/lighthouse.md](docs/lighthouse.md).

## Deploy

Web trên Vercel, API + MySQL + cron làm mới dữ liệu demo trên Railway, theo dõi lỗi bằng Sentry. Hướng dẫn từng bước, biến môi trường, kiểm tra sau deploy: [docs/deploy.md](docs/deploy.md).

## Tài liệu

| Tài liệu | Nội dung |
| --- | --- |
| [docs/plan.md](docs/plan.md) | Kế hoạch: chức năng, màn hình, database, yêu cầu phi chức năng |
| [docs/roadmap.md](docs/roadmap.md) | Lộ trình 15 bước và trạng thái |
| [docs/features/](docs/features/) | Mỗi chức năng: yêu cầu, thiết kế API / ERD, test case, tiến độ |
| [docs/adr/](docs/adr/) | Quyết định kiến trúc (14 ADR) |
| [docs/api/](docs/api/) | Postman collection, tài khoản demo, dữ liệu mẫu |
| `/api/docs` khi chạy API | Swagger UI; xuất file OpenAPI: `cd api && npm run openapi` |
| [docs/deploy.md](docs/deploy.md) | Deploy Vercel + Railway |
| [docs/lighthouse.md](docs/lighthouse.md) | Điểm Lighthouse và cách đo |
| [docs/testing.md](docs/testing.md) | Test E2E (Playwright) và Storybook: cách chạy, cấu trúc, CI |
| [web/README.md](web/README.md) | Chi tiết frontend, biến môi trường web |

## Cấu trúc thư mục

```
├── api/          Express + Prisma (REST API), prisma/ (schema, migration, seed)
├── web/          Next.js (trang khách, nhân viên, quản lý)
├── docs/         Kế hoạch, tài liệu chức năng, ADR, API, deploy, ảnh chụp màn hình
├── .github/      CI (GitHub Actions)
└── docker-compose.yml
```

## Giấy phép

MIT

Ảnh minh hoạ môn trong `web/public/images/sports/` tự vẽ cho dự án. Font Be Vietnam Pro dùng cho ảnh Open Graph (`web/src/assets/fonts/`) theo giấy phép SIL Open Font License 1.1 (`OFL.txt` đi kèm).
