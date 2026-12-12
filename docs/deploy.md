# Deploy bản demo

Trạng thái: **sẵn sàng deploy** (bước 14). Cấu hình trong repo đã có; các bước trên Railway / Vercel / Sentry chủ dự án tự làm theo hướng dẫn dưới đây.

## Quyết định đã chốt (2026-11-26)

| Mục | Lựa chọn | Ghi chú |
| --- | --- | --- |
| Web (`web/`) | **Vercel** | Kết nối repo GitHub, Root Directory `web` |
| API (`api/`) và MySQL 8 | **Railway** | MySQL dịch vụ có sẵn của Railway; API deploy từ repo, Root Directory `api` |
| Email thật trên bản demo | **Không bật** | Để trống `SMTP_HOST` → email tự tắt (log 1 dòng "Email đang tắt"). Không cần tài khoản SMTP |
| Theo dõi lỗi | Sentry (gói miễn phí) | 2 project: Node.js cho API, Next.js cho web. Không có DSN thì Sentry tự tắt |
| Làm mới dữ liệu demo | **Service Cron trên Railway, mỗi giờ** | Chạy seed bản biên dịch `node dist/seed/prisma/seed.js` (mục 5) |
| Tài liệu API trên demo | **Bật** (`API_DOCS_ENABLED=true`) | Chủ dự án chốt 2026-11-26: Swagger UI ở `/api/docs` cho nhà tuyển dụng xem; không chứa secret |

## Nguyên tắc

- Chủ dự án tự tạo tài khoản và tự nhập secret (DSN, `JWT_SECRET`, `INTERNAL_API_KEY`, mật khẩu DB) vào trang cài đặt biến môi trường của Railway / Vercel. Không dán secret vào chat, không commit secret.
- Mọi giá trị trong tài liệu này là **ví dụ**: `<api>.up.railway.app`, `<web>.vercel.app` thay bằng tên miền thật của bạn.
- Deploy từ branch `main` (sau khi gộp Pull Request bước 14).
- Checklist bảo mật gốc: `docs/features/auth/design.md` mục 2.12 – từng mục đã được đưa vào các bước dưới đây.

## 1. Sơ đồ khi chạy thật

```mermaid
flowchart LR
    B[Trình duyệt] -->|"tên miền web (vercel.app)<br/>trang + /api/* (cookie access_token)"| V[Vercel – Next.js]
    V -->|"rewrites /api/* + Server Component<br/>API_URL (up.railway.app)<br/>x-internal-key, x-client-ip"| R[Railway – API Express]
    R -->|"mysql.railway.internal (mạng riêng)"| M[(Railway – MySQL 8)]
    C[Railway – Cron seed mỗi giờ] --> M
    R -. lỗi 5xx .-> S[Sentry]
    V -. lỗi .-> S
```

**Vì sao cookie httpOnly vẫn chạy khi web và API khác tên miền (ADR-0002):** trình duyệt **chỉ** nói chuyện với tên miền Vercel. Mọi lời gọi `/api/...` từ trình duyệt đi tới `https://<web>.vercel.app/api/...`, Next chuyển tiếp (`rewrites` trong `web/next.config.ts`) sang `API_URL`. Header `Set-Cookie` của API được trả nguyên về trình duyệt, nên cookie `access_token` là cookie **bên thứ nhất** của tên miền Vercel (không có thuộc tính `Domain`, `Secure` vì `NODE_ENV=production`, `SameSite=Lax`). Trình duyệt không bao giờ gọi thẳng tên miền Railway, nên không cần cookie bên thứ ba, không cần `SameSite=None`, không vướng chặn cookie của Safari. Server Component của Next gọi `API_URL` trực tiếp (server tới server) và tự gửi kèm cookie của người dùng.

Hệ quả:
- **Không** tạo biến kiểu `NEXT_PUBLIC_API_URL` trỏ sang Railway; trình duyệt luôn gọi đường dẫn tương đối `/api/...`.
- `ALLOWED_ORIGINS` (CORS) của API gần như không được dùng (trình duyệt thấy cùng origin), nhưng vẫn đặt bằng origin web để chỉ trang của dự án được gọi API từ trình duyệt nếu sau này có lời gọi khác origin.
- `INTERNAL_API_KEY` phải **giống hệt** ở API và web: mọi request qua Vercel tới API đều đến từ IP máy chủ Vercel; Next gửi kèm `x-internal-key` + `x-client-ip` (IP người dùng) và API chỉ tin `x-client-ip` khi khoá đúng. Sai khoá → mọi người dùng bị đếm chung một IP → giới hạn đăng nhập chặn nhầm cả hệ thống. Khoá đúng nhưng `x-client-ip` có mà sai định dạng (lỗi web / proxy) → API đếm vào khoá riêng `internal-badip` (60 / 15 phút cho bộ đếm chung) chứ không dồn vào IP của server Next; thấy nhiều `429` kèm lỗi định dạng IP thì kiểm tra phía web. Log truy cập không ghi `x-client-ip`, `x-forwarded-for`; dòng 200 của luồng lưới giờ ở mức debug.
- **`TRUST_PROXY=1`**: trước API chỉ có **một** lớp proxy của Railway (nó nối IP kết nối vào `X-Forwarded-For`). Với `1`, `req.ip` = IP vừa kết nối tới Railway: máy chủ Vercel (request qua web – IP người dùng lấy từ `x-client-ip` có khoá) hoặc chính người gọi thẳng API. Đặt `2` trở lên thì người gọi thẳng `<api>.up.railway.app` tự ghi `X-Forwarded-For` giả để lách giới hạn theo IP; đặt `0` thì mọi request gọi thẳng chung IP proxy Railway.

## 2. Cấu hình có sẵn trong repo

| File | Dùng cho |
| --- | --- |
| `api/Dockerfile` | Railway **tự nhận** file này và build cả hai service `api`, `seed-cron` bằng nó (Node 22, 2 tầng: tầng build cài đủ devDependencies, chạy `npm run build` gồm cả seed; tầng chạy chỉ giữ `dependencies` + `prisma` CLI đúng phiên bản trong `package.json` để chạy `migrate deploy`) |
| `api/tsconfig.seed.json` | Biên dịch `prisma/seed.ts` (và các file nó import) sang `dist/seed/` khi `npm run build` |
| `api/package.json` | `npm run build` (gồm seed), `npm start`, `npm run db:seed:prod` (= `node dist/seed/prisma/seed.js`) |
| `web/next.config.ts` | `rewrites` `/api/:path*` → `API_URL`, kiểm `API_URL` / `SITE_URL` lúc build. **Không cần `web/vercel.json`** (Vercel tự nhận Next.js) |

**Vì sao biên dịch seed:** `npm run db:seed` chạy qua `prisma db seed` → `tsx prisma/seed.ts`, cả `prisma` CLI và `tsx` đều là devDependency. Bản biên dịch chỉ cần `node` và các gói trong `dependencies` (`@prisma/client`, adapter MariaDB, `bcryptjs`, `dotenv`, `zod`), chạy được cả trong image Docker `--omit=dev`. Seed **không** nạp `src/config/env.ts`, nên service Cron chỉ cần `DATABASE_URL`, `NODE_ENV`, `ALLOW_DEMO_SEED`. CI (job Database) chạy `npm run db:seed:prod` sau khi build để chắc bản biên dịch luôn chạy được.

**Vì sao không còn `railway.json`:** Railway đã ngừng hỗ trợ Config as Code (`railway.json` / `railway.toml`) – service tạo mới không đọc file này nữa, service cũ hết đọc từ 2027-01-01 (thay bằng Infrastructure as Code `.railway/railway.ts`). Dự án chỉ có 2 service đơn giản nên đặt lệnh chạy **trực tiếp trong Settings** của từng service (bảng dưới); không cần thêm gói `railway` và file IaC.

| Service | Settings → Deploy |
| --- | --- |
| `api` | **Pre-deploy command** `npx prisma migrate deploy` · **Start command** `node dist/server.js` · **Healthcheck path** `/api/health` (timeout 120 giây) · **Restart policy** On failure, tối đa 5 lần |
| `seed-cron` | **Start command** `node dist/seed/prisma/seed.js` · **Cron schedule** `0 * * * *` (phút 0 mỗi giờ, giờ UTC) · **Restart policy** Never |

Cả hai: **Source** Root Directory `/api`, Branch `main`; **Build** để mặc định (Railway báo dùng `api/Dockerfile`). Đặt bằng CLI thay cho giao diện: `railway api` với mutation `serviceInstanceUpdate` (trường `preDeployCommand`, `startCommand`, `healthcheckPath`, `healthcheckTimeout`, `restartPolicyType`, `restartPolicyMaxRetries`, `cronSchedule`).

## 3. Chuẩn bị (máy của bạn)

1. Gộp Pull Request bước 14 vào `main`; CI xanh.
2. Sinh 3 secret mới (không dùng lại giá trị dev, mỗi secret một giá trị khác nhau). Chạy từng lệnh, chép kết quả vào trình quản lý mật khẩu, **không dán vào chat / commit**:

   ```bash
   # JWT_SECRET (API)
   node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
   # INTERNAL_API_KEY (dùng CHUNG cho API và web)
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   # CHECKIN_QR_SECRET (API, ký mã QR check-in – ADR-0015; KHÁC JWT_SECRET)
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
3. Chọn tên project Vercel trước (ví dụ `datsan-demo`) để biết trước tên miền `https://datsan-demo.vercel.app`; nếu tên đã có người dùng, Vercel thêm hậu tố – khi đó sửa lại `SITE_URL` và `ALLOWED_ORIGINS` theo tên miền thật (mục 9 bước 5).

## 4. Railway: MySQL + API

### 4.1 Tạo project và MySQL
1. Đăng nhập https://railway.com bằng GitHub → **New Project** → **Deploy a database** (hoặc **Empty project** → **+ Create** → **Database**) → **MySQL**.
2. Mở service MySQL → **Settings** → **Source**: kiểm image là MySQL **8.x** (dự án dùng MySQL 8.4 ở dev / CI). Nếu template mặc định là bản khác, đổi image thành `mysql:8.4` **trước khi có dữ liệu**.
3. Tab **Variables** của MySQL có sẵn `MYSQL_URL` (dạng `mysql://root:...@mysql.railway.internal:3306/railway`, mạng riêng) và `MYSQL_PUBLIC_URL` (qua proxy TCP công khai, chỉ dùng khi cần kết nối từ máy bạn). Không cần chép giá trị: API tham chiếu bằng `${{MySQL.MYSQL_URL}}`.

### 4.2 Tạo service API từ GitHub
1. Trong project: **+ Create** → **GitHub Repo** → chọn repo (cấp quyền cho Railway GitHub App nếu được hỏi). Đổi tên service thành `api`.
2. **Settings** của service `api`:
   - **Source → Root Directory**: `/api`
   - **Source → Branch**: `main`
   - **Deploy**: Pre-deploy command, Start command, Healthcheck path, Restart policy theo bảng ở mục 2.
   - **Build**: để mặc định. Log build có dòng `load build definition from api/Dockerfile` là đúng.
3. Tab **Variables** → **Raw Editor**, dán rồi sửa giá trị (bảng 4.3). Lưu → Railway deploy.
4. **Settings → Networking → Public Networking → Generate Domain**. Railway hỏi cổng: chọn cổng mà API đang nghe (Railway tự cấp biến `PORT`, API đọc biến này; **không** tự khai báo `PORT`). Kết quả ví dụ `https://sfm-api-production.up.railway.app` → đây là `API_URL` cho Vercel.
5. Mở `https://<api>.up.railway.app/api/health` → `{"status":"ok"}`.

**Chỉ chạy 1 replica API (live-chat, ADR-0017):** luồng SSE `GET /api/chat/stream`, hub phát sự kiện, ngưỡng "đang gõ" và mọi bộ đếm rate limit nằm trong bộ nhớ của MỘT tiến trình. Bật thêm replica thì tin nhắn chỉ tới người nối cùng replica. Giữ `numReplicas = 1` (mặc định Railway) cho tới khi chuyển hub sang Redis pub/sub (viết ADR mới). Job tự kết thúc cuộc chat 24 giờ / xoá 90 ngày chạy ngay trong API mỗi 10 phút (`chat.maintenance.ts`), không cần Cron riêng. Khi deploy lại, API gửi sự kiện `rotate` cho mọi luồng SSE trước khi tắt (SIGTERM) để trình duyệt tự nối lại.

**Lưới giờ trống real-time (realtime-slots, ADR-0017):** luồng công khai `GET /api/venues/:slug/availability/stream` dùng hub riêng `publicHub` (tối đa 500 luồng, 10 luồng / IP, không biến môi trường mới, không migration) cũng nằm trong bộ nhớ của MỘT tiến trình, nên vẫn giữ 1 replica. `server.ts` gọi `publicHub.shutdown()` cạnh `hub.shutdown()` trước `server.close()`. Sự kiện chỉ phát từ request của API: **seed và cron là tiến trình khác nên không phát**; người đang xem tự đúng ở lần làm mới sau xoay luồng (≤ khoảng 105 giây), chế độ poll tối đa 60 giây. Seed tạo lại dữ liệu làm đổi id cụm: luồng cũ nghe kênh id cũ tới lần xoay (≤ 100 giây) rồi nối lại tự đúng. Bộ đếm rate limit riêng của lưới (1500 / 15 phút / IP) và của luồng (60 / phút / IP) cũng nằm trong bộ nhớ.

### 4.3 Biến môi trường API (service `api`)

| Biến | Ví dụ giá trị | Bắt buộc | Ghi chú |
| --- | --- | --- | --- |
| `NODE_ENV` | `production` | Có | Cookie `Secure`, kiểm secret mạnh, log JSON |
| `DATABASE_URL` | `${{MySQL.MYSQL_URL}}` | Có | Tham chiếu biến của service MySQL (tên service phải đúng `MySQL`; khác thì sửa) |
| `JWT_SECRET` | *(chuỗi 96 ký tự hex vừa sinh)* | Có | ≥ 32 ký tự; API từ chối chạy nếu là chuỗi mẫu / chứa `thay_bang`, `test_only`, `ci_only` |
| `INTERNAL_API_KEY` | *(chuỗi 64 ký tự hex vừa sinh)* | Có | **Giống hệt** biến cùng tên ở Vercel |
| `CHECKIN_QR_SECRET` | *(chuỗi 64 ký tự hex vừa sinh)* | Có | Ký mã QR check-in (ADR-0015). ≥ 32 ký tự, **khác** `JWT_SECRET`; thiếu, là chuỗi mẫu hoặc trùng `JWT_SECRET` thì API không chạy. Đổi giá trị = mọi mã QR đã gửi hết hiệu lực (khách mở lại mã mới ở "Đơn của tôi") |
| `TRUST_PROXY` | `1` | Có | Một lớp proxy Railway (lý do ở mục 1). Production thiếu là API không chạy |
| `ALLOWED_ORIGINS` | `https://datsan-demo.vercel.app` | Nên có | Origin web, nhiều giá trị tách dấu phẩy, không có `/` cuối |
| `DEMO_READONLY_EMAILS` | `admin@demo.local,staff@demo.local,staff2@demo.local,customer@demo.local,khach2@demo.local` | Có (bản demo) | Các tài khoản thử đăng nhập được (mục 7) |
| `API_DOCS_ENABLED` | `true` | Đặt `true` (đã chốt) | `true` = Swagger UI ở `/api/docs` trên production. Để trống = tắt khi production |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | *(từ Cloudinary → Settings → API Keys)* | Không (tải ảnh cụm sân) | Đủ **cả ba** hoặc bỏ trống cả ba: bỏ trống = tắt tải ảnh (ảnh mẫu và ảnh đã tải vẫn hiện); thiếu một phần = API **không khởi động** (log chỉ nêu tên biến). `API_KEY` / `API_SECRET` đánh dấu Sensitive, không có trong web. Cần thêm `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME` ở Vercel (chỉ tên cloud, không bí mật). Hướng dẫn bật Strict transformations: README mục "Tải ảnh cụm sân" |
| `MEDIA_FOLDER` | `sfm/production` | Không | Thư mục gốc trên Cloudinary; mặc định `sfm/<NODE_ENV>` |
| `LOG_LEVEL` | `info` | Tuỳ chọn | Mặc định `info` |
| `SENTRY_DSN` | `https://<key>@o<org>.ingest.sentry.io/<id>` | Tuỳ chọn | Coi như secret; để trống = tắt Sentry (mục 8) |
| `SENTRY_ENVIRONMENT` | `demo` | Tuỳ chọn | Mặc định = `NODE_ENV` |
| `SENTRY_RELEASE` | *(để trống)* | Tuỳ chọn | Trống thì tự dùng `RAILWAY_GIT_COMMIT_SHA` |
| `RAILPACK_NODE_VERSION` | *(không cần)* | Không | Build bằng `api/Dockerfile` (`node:22-alpine`), biến này chỉ có tác dụng với Railpack. Đã lỡ đặt thì để nguyên cũng không sao |
| `SMTP_HOST` | *(không khai báo)* | Không | Không có = email tắt (quyết định đã chốt). Không khai báo cả `SMTP_*`, `WEB_URL`, `EMAIL_DAILY_LIMIT` |

**Không** đặt `ALLOW_DEMO_SEED` ở service `api` (chỉ service Cron cần). Không đặt `PORT`.

Mẫu dán vào Raw Editor (thay phần trong `<>`):

```
NODE_ENV=production
DATABASE_URL=${{MySQL.MYSQL_URL}}
JWT_SECRET=<chuỗi vừa sinh bằng randomBytes(48)>
INTERNAL_API_KEY=<chuỗi vừa sinh bằng randomBytes(32)>
CHECKIN_QR_SECRET=<chuỗi khác vừa sinh bằng randomBytes(32)>
TRUST_PROXY=1
ALLOWED_ORIGINS=https://<web>.vercel.app
DEMO_READONLY_EMAILS=admin@demo.local,staff@demo.local,staff2@demo.local,customer@demo.local,khach2@demo.local
API_DOCS_ENABLED=true
LOG_LEVEL=info
SENTRY_DSN=
SENTRY_ENVIRONMENT=demo
```

> **Không bao giờ đặt `E2E_RELAX_RATE_LIMIT` trên Railway.** Biến này chỉ dành cho test E2E (nhân hạn mức rate limit lên 50 lần). Có khoá an toàn: đặt nhầm thì API không khởi động (`Biến môi trường không hợp lệ: - E2E_RELAX_RATE_LIMIT ...`) vì database thật không có tên kết thúc `_e2e`. Gặp lỗi này thì xoá biến.

### 4.4 Migration
Không cần làm tay: mỗi lần deploy, Railway chạy `npx prisma migrate deploy` (pre-deploy) **trước** khi chuyển sang bản mới; migration lỗi thì bản cũ vẫn chạy. Xem log ở tab **Deployments → View logs → Pre-deploy**.

## 5. Railway: Cron làm mới dữ liệu demo mỗi giờ

Ai cũng đăng nhập được `customer@demo.local`, nên có thể đặt kín sân hoặc huỷ hết dữ liệu mẫu (recurring-booking review TB-1). Seed xoá và tạo lại đơn, chuỗi, công việc của tài khoản demo, ghi đè mật khẩu, đưa bản demo về trạng thái chuẩn.

1. Trong project: **+ Create** → **GitHub Repo** → cùng repo. Đổi tên service thành `seed-cron`.
2. **Settings**: Root Directory `/api`, Branch `main`; **Deploy**: Start command `node dist/seed/prisma/seed.js`, **Cron Schedule** `0 * * * *`, Restart policy **Never** (mục 2). **Không** tạo domain cho service này. Thiếu Start command thì service chạy `CMD` của Dockerfile (migrate + server API) và chết vì thiếu `JWT_SECRET`.
3. **Variables**:

   ```
   NODE_ENV=production
   DATABASE_URL=${{MySQL.MYSQL_URL}}
   ALLOW_DEMO_SEED=true
   ```
   `ALLOW_DEMO_SEED=true` là cách duy nhất để seed chạy khi `NODE_ENV=production` (`api/prisma/seedPolicy.ts`); thiếu thì seed dừng với mã lỗi 1 và không đụng dữ liệu. Seed không in mật khẩu khi `NODE_ENV` khác `development`.
4. Lịch tính theo **UTC**: `0 * * * *` = phút 0 mỗi giờ. Railway bỏ qua lượt mới nếu lượt trước chưa xong (seed chạy khoảng 10–60 giây).
5. Kiểm: tab **Deployments** của `seed-cron` có lượt chạy mỗi giờ, log kết thúc bằng `Đã seed dữ liệu mẫu.`, trạng thái thành công.

**Tác dụng phụ cần biết:**
- Mỗi lượt seed tăng `token_version` của tài khoản demo → **người đang đăng nhập bằng tài khoản demo bị đăng xuất mỗi giờ** (401, phải đăng nhập lại). Muốn ít gián đoạn hơn thì đổi lịch thành `0 */3 * * *` (3 giờ / lần) – đánh đổi: dữ liệu bị phá tồn tại lâu hơn.
- Đơn mẫu cho `/staff` tính theo giờ chạy seed; lượt chạy ngoài 08:00 – 19:00 giờ VN bỏ một số đơn hôm nay (seed in lý do). Lượt chạy ban ngày sau đó tạo lại.
- Trang tổng quan `/admin` có ~1.400–1.500 đơn mẫu (khach3–5) được xoá và tạo lại mỗi lượt.

## 6. Chạy seed lần đầu (sau khi API khoẻ)

Database mới chỉ có bảng (migration), chưa có sân và tài khoản. Chạy seed **một lần** ngay, không chờ lượt cron. Chọn một trong hai cách:

**Cách A – Railway CLI vào container API (khuyên dùng, không mở DB ra ngoài):**

```bash
npm i -g @railway/cli
railway login
railway link            # chọn project vừa tạo
railway ssh --service api
# trong container:
ALLOW_DEMO_SEED=true npm run db:seed:prod
exit
```

**Cách B – từ máy bạn qua proxy TCP công khai của MySQL:** lấy `MYSQL_PUBLIC_URL` ở tab Variables của MySQL (secret, không lưu vào file), rồi:

```bash
cd api
DATABASE_URL="<MYSQL_PUBLIC_URL>" NODE_ENV=production ALLOW_DEMO_SEED=true npm run db:seed
```
(Biến đặt trên dòng lệnh ghi đè `api/.env` vì `dotenv` không ghi đè biến đã có. PowerShell: đặt `$env:DATABASE_URL=...` từng biến rồi chạy, xong thì `Remove-Item Env:DATABASE_URL`.)

**Deploy lại trên database đã có người dùng thật** (không phải lần đầu): làm theo mục "Chạy `npm run db:seed` NGAY sau khi deploy" của checklist 2.12 – trước khi seed kiểm `SELECT id, email, created_at FROM users WHERE email IN ('khach3@demo.local','khach4@demo.local','khach5@demo.local')`; dòng không do seed tạo thì ghi lại, xem đơn của tài khoản đó trước khi seed chiếm lại.

## 7. Tài khoản demo và `DEMO_READONLY_EMAILS`

Danh sách tài khoản seed: `api/src/lib/seedAccounts.ts` → `SEED_ACCOUNT_EMAILS` (9 email). Mật khẩu chung `Demo@12345` cho tài khoản đăng nhập được.

| Email | Vai trò | Đăng nhập được | Trong `DEMO_READONLY_EMAILS` |
| --- | --- | --- | --- |
| `admin@demo.local` | Quản lý | Có | Có |
| `staff@demo.local` | Nhân viên (Ánh Dương, Sao Mai, Đêm Xanh) | Có | Có |
| `staff2@demo.local` | Nhân viên (Bình Minh) | Có | Có |
| `customer@demo.local` | Khách hàng | Có | Có |
| `khach2@demo.local` | Khách hàng | Có | Có |
| `khach-ngung@demo.local` | Khách đang ngừng | Không (`403 ACCOUNT_DISABLED`) | Không cần |
| `khach3/4/5@demo.local` | Chủ đơn mẫu tổng quan | Không (mật khẩu ngẫu nhiên mỗi lần seed, `401 INVALID_CREDENTIALS`) | Không cần |

Khi biến khác rỗng, mọi tài khoản seed vai trò Nhân viên / Quản lý tự được coi là tài khoản demo dù quên ghi (people H-1); khách seed phải ghi vào biến mới bị chặn đổi hồ sơ / mật khẩu. Tài khoản demo: không đổi được mật khẩu / hồ sơ (`403 DEMO_ACCOUNT_READONLY`), thấy email / SĐT khách thật đã che, chỉ huỷ hộ và check-in được đơn của tài khoản seed.

## 8. Sentry (2 project, gói miễn phí)

1. Đăng ký https://sentry.io (gói Developer, miễn phí) → tạo **Organization**.
2. **Projects → Create Project**:
   - Project 1: nền tảng **Node.js** (hoặc Express), tên ví dụ `sfm-api`. Lấy DSN ở **Settings → Projects → sfm-api → Client Keys (DSN)** → đặt vào `SENTRY_DSN` của service `api` (Railway). Lưu → Railway deploy lại.
   - Project 2: nền tảng **Next.js**, tên ví dụ `sfm-web`. DSN → `NEXT_PUBLIC_SENTRY_DSN` của Vercel (mục 9). Biến này gắn vào bundle **lúc build**: đổi DSN phải **Redeploy**.
3. Tuỳ chọn (stack trace web đọc được): **Settings → Auth Tokens** (Organization token, quyền tải source map) → `SENTRY_AUTH_TOKEN` (secret), cùng `SENTRY_ORG` (slug organization) và `SENTRY_PROJECT=sfm-web` trên Vercel. Không có token thì build vẫn chạy, chỉ không tải source map.
4. Không cần làm gì để che dữ liệu: API và web đã tắt thu thập dữ liệu cá nhân, xoá cookie, header xác thực, `x-internal-key`, body, query, IP trước khi gửi (`api/src/lib/sentry.ts`, `web/src/lib/sentry.ts`). Chỉ lỗi 5xx và lỗi không bắt được gửi lên.
5. Gói miễn phí giới hạn số event / tháng: trong **Settings → Spike Protection / Usage** nên bật giới hạn để không bị khoá giữa tháng.

## 9. Vercel: web

1. Đăng nhập https://vercel.com bằng GitHub → **Add New → Project** → **Import** repo.
2. **Configure Project**:
   - **Project Name**: tên đã chọn ở mục 3 (quyết định tên miền `<tên>.vercel.app`).
   - **Framework Preset**: Next.js (tự nhận).
   - **Root Directory**: `web`.
   - Build / Install / Output: để mặc định (`npm install`/`npm ci`, `next build`).
   - **Environment Variables** (bảng dưới) – nhập trước khi bấm **Deploy**, vì `next build` dừng nếu thiếu `SITE_URL`.
3. Sau khi tạo: **Settings → General → Node.js Version** = `22.x` (khớp `.nvmrc`).
4. **Settings → Git → Ignored Build Step** → chọn **Only build production** (hoặc lệnh tuỳ chọn `[ "$VERCEL_ENV" != "production" ]`, thoát 0 = bỏ build). Lý do: bản Preview có tên miền riêng mỗi lần, mà `SITE_URL` bắt buộc khớp origin đang mở và `ALLOWED_ORIGINS` của API chỉ có tên miền production. Biến môi trường chỉ đặt cho môi trường **Production**.
5. Tên miền thật khác dự kiến (Vercel thêm hậu tố) → sửa `SITE_URL` (Vercel) và `ALLOWED_ORIGINS` (Railway) rồi **Redeploy** cả hai.

### Biến môi trường web (Vercel, môi trường Production)

| Biến | Ví dụ giá trị | Bắt buộc | Ghi chú |
| --- | --- | --- | --- |
| `API_URL` | `https://<api>.up.railway.app` | Có | Bắt buộc `https://` (TH-B); không có `/` cuối, không có `/api` |
| `INTERNAL_API_KEY` | *(giống hệt service `api`)* | Có | Đánh dấu **Sensitive**. Không thêm tiền tố `NEXT_PUBLIC_` |
| `SITE_URL` | `https://<web>.vercel.app` | Có | Origin công khai (canonical, Open Graph, sitemap, robots, chuyển hướng `/login?next=`) |
| `NEXT_PUBLIC_SENTRY_DSN` | `https://<key>@o<org>.ingest.sentry.io/<id>` | Tuỳ chọn | DSN project `sfm-web`; không phải secret nhưng gắn lúc build |
| `SENTRY_ORG` | `<slug organization>` | Tuỳ chọn | Chỉ khi tải source map |
| `SENTRY_PROJECT` | `sfm-web` | Tuỳ chọn | Như trên |
| `SENTRY_AUTH_TOKEN` | *(token Sentry)* | Tuỳ chọn | Secret, **Sensitive** |

Không đặt `NODE_ENV` (Vercel tự đặt `production`), không đặt `DEV_ALLOWED_ORIGINS`.

## 10. Kiểm tra sau deploy

Ghi kết quả vào bảng "Nhật ký deploy" cuối file.

**Hạ tầng**
- [ ] `https://<api>.up.railway.app/api/health` và `https://<web>.vercel.app/api/health` (qua rewrites) đều trả `{"status":"ok"}`.
- [ ] `https://<web>.vercel.app/API/health` (viết hoa) → 404 (TB-A).
- [ ] Nếu bật: `https://<api>.up.railway.app/api/docs` mở được Swagger UI.
- [ ] Log service `api` là JSON mỗi dòng, có dòng "Email đang tắt", không có mật khẩu, token, cookie (`[REDACTED]`).
- [ ] `https://<web>.vercel.app/robots.txt` chặn `/admin`, `/staff`, `/account`; `sitemap.xml` liệt kê cụm sân với đúng tên miền Vercel.

**Đăng nhập và phân quyền**
- [ ] Đăng nhập `admin@demo.local` → `/admin`; `staff@demo.local` → `/staff`; `customer@demo.local` → `/`.
- [ ] DevTools → Application → Cookies: `access_token` thuộc tên miền Vercel, `HttpOnly`, `Secure`, `SameSite=Lax`.
- [ ] Chưa đăng nhập mở `/admin` → chuyển về `https://<web>.vercel.app/login?next=...` (đúng tên miền, không sang `localhost`).
- [ ] `khach3@demo.local` / `Demo@12345` → "sai email hoặc mật khẩu" (`401 INVALID_CREDENTIALS`); `khach-ngung@demo.local` → báo tài khoản bị ngừng (`403`).
- [ ] `customer@demo.local` đổi mật khẩu → bị chặn (`403 DEMO_ACCOUNT_READONLY`); `staff2@demo.local` đổi mật khẩu → 403, lịch `/staff` thấy SĐT khách thật đã che.

**Nghiệp vụ đầu cuối**
- [ ] `customer@demo.local`: tìm sân → chi tiết cụm → chọn giờ trống → đặt → thấy ở "Đơn của tôi" → huỷ đơn huỷ được.
- [ ] Đặt định kỳ 2 tuần ở một cụm khác Sao Mai → thấy nhãn "Định kỳ".
- [ ] `staff@demo.local` check-in một đơn trong cửa sổ check-in; `admin@demo.local` kéo thả một thẻ trên `/admin/tasks`.
- [ ] QR check-in (ADR-0015): `customer@demo.local` mở "Mã check-in" của một đơn hôm nay trên điện thoại A; `staff@demo.local` mở `/staff/scan` trên điện thoại B (HTTPS, cho phép camera) → quét ra đúng thẻ đơn → Check-in khi trong cửa sổ. Thử thêm: nhập mã tay sửa một ký tự → "Mã không hợp lệ".
- [ ] Giao diện tối và PWA: đổi Sáng / Tối ở cuối trang; Chrome Android hiện gợi ý "Cài ứng dụng"; tắt mạng rồi mở trang → trang "Bạn đang ngoại tuyến".
- [ ] Sau lượt cron kế tiếp: "Đơn của tôi" của `customer@` về lại dữ liệu seed, phiên cũ phải đăng nhập lại.

**Giới hạn đăng nhập và proxy (checklist 2.12)**
- [ ] Sai mật khẩu 10 lần từ một máy (qua web) → 429; ngay sau đó đăng nhập đúng từ mạng khác (điện thoại 4G) vẫn được → `INTERNAL_API_KEY` khớp, IP người dùng được tách đúng.
- [ ] Gọi thẳng API với IP giả, mỗi lần một giá trị khác – vẫn bị 429 sau 10 lần (không lách được):

   ```bash
   for i in $(seq 1 12); do
     curl -s -o /dev/null -w "%{http_code}\n" -X POST https://<api>.up.railway.app/api/auth/login \
       -H "Content-Type: application/json" -H "X-Forwarded-For: 10.0.0.$i" -H "x-client-ip: 10.0.1.$i" \
       -d '{"email":"khong-ton-tai@example.com","password":"Sai@12345"}'
   done
   ```
   Kết quả mong đợi: các dòng đầu `401`, từ lần thứ 6 `429` (giới hạn theo email 5 lần; đổi email mỗi lần để thấy giới hạn theo IP ở lần thứ 11).

**Sentry**
- [ ] Thử trước trên máy dev (an toàn nhất): đặt `SENTRY_DSN` trong `api/.env`, chạy `npm run dev`, tắt MySQL, gọi `GET /api/venues?token=thu` kèm cookie bất kỳ → lỗi 5xx → event trên Sentry **không** có cookie, query `token`, IP, body.
- [ ] Trên demo (tuỳ chọn, lúc ít người dùng): tạm dừng MySQL (service MySQL → deployment đang chạy → menu ⋮ → **Remove**, volume giữ nguyên; tên nút có thể khác theo giao diện Railway), gọi `https://<web>.vercel.app/api/venues?token=thu` → lỗi 5xx → kiểm event như trên → **Redeploy** MySQL, kiểm `/api/health` và trang chủ chạy lại.

**Lighthouse**
- [ ] Đo bằng https://pagespeed.web.dev cho `/` và `/venues/nha-thi-dau-binh-minh` (Mobile + Desktop), cập nhật `docs/lighthouse.md` và README.

## 11. Xử lý sự cố thường gặp

| Hiện tượng | Nguyên nhân thường gặp | Cách xử lý |
| --- | --- | --- |
| Log `seed-cron`: chạy `prisma migrate deploy` rồi `Biến môi trường không hợp lệ: - JWT_SECRET` | Service chưa có Start command, đang chạy `CMD` của Dockerfile (server API) | Đặt Start command, Cron schedule, Restart policy theo mục 2, deploy lại. **Không** thêm `JWT_SECRET` cho cron |
| Không tìm thấy ô **Railway Config File** / đặt bằng API báo `Config as Code ... is deprecated` | Railway đã bỏ `railway.json` | Đặt lệnh trực tiếp trong Settings (mục 2) |
| Chạy thử cron ngay, không chờ đầu giờ | | `railway cron run --service seed-cron --yes`, xem kết quả `railway cron list --service seed-cron`, log `railway logs --service seed-cron` |
| Log API: `Biến môi trường không hợp lệ: - TRUST_PROXY ...` (hoặc `JWT_SECRET`, `INTERNAL_API_KEY`, `NODE_ENV`) | Thiếu / sai biến (chỉ in tên biến, không in giá trị) | Sửa biến ở tab Variables theo bảng 4.3 |
| Pre-deploy `migrate deploy` lỗi `P1001` (không kết nối được DB) | `DATABASE_URL` tham chiếu sai tên service MySQL, hoặc MySQL chưa chạy | Kiểm `${{MySQL.MYSQL_URL}}` khớp tên service; MySQL đang Active |
| Healthcheck thất bại, deploy bị huỷ | Domain trỏ sai cổng; API dừng vì biến sai | Xem log Deploy; **Settings → Networking** chọn đúng cổng API nghe (`PORT` do Railway cấp) |
| Vercel build dừng: `Thiếu SITE_URL khi NODE_ENV=production` | Chưa đặt biến cho môi trường đang build (thường là Preview) | Đặt cho Production; bật "Only build production" (mục 9) |
| Vercel build dừng: `API_URL phải dùng https://` | `API_URL` là `http://` | Dùng `https://<api>.up.railway.app` |
| Đăng nhập xong vẫn bị đưa về `/login`, hoặc chuyển sang tên miền khác | `SITE_URL` khác tên miền đang mở (mở bản Preview, tên miền có hậu tố) | Mở đúng tên miền production; sửa `SITE_URL` rồi Redeploy |
| Mọi người cùng bị 429 khi đăng nhập | `INTERNAL_API_KEY` ở Vercel và Railway khác nhau (API đếm tất cả theo IP Vercel) | Đặt lại giống hệt, Redeploy cả hai |
| Trang công khai trống / báo lỗi tải sân, API vẫn khoẻ | `API_URL` sai (thừa `/api`, thừa `/`), hoặc chưa seed | Sửa `API_URL`; chạy seed lần đầu (mục 6) |
| Bị đăng xuất mỗi giờ | Cron seed tăng `token_version` tài khoản demo (cố ý) | Bình thường; giãn lịch cron nếu cần (mục 5) |
| Cron seed thất bại, log `Không chạy seed dữ liệu demo khi NODE_ENV=production` | Thiếu `ALLOW_DEMO_SEED=true` ở service `seed-cron` | Thêm biến |
| `/staff` không có đơn hôm nay | Lượt seed gần nhất chạy ngoài 08:00 – 19:00 giờ VN | Chờ lượt cron ban ngày, hoặc chạy seed tay (mục 6) |
| Sentry web không nhận lỗi | Đặt `NEXT_PUBLIC_SENTRY_DSN` sau khi build | Redeploy trên Vercel |
| Hết hạn mức Railway / dịch vụ bị dừng | Railway không có gói miễn phí vĩnh viễn (dùng thử bằng credit, sau đó gói trả phí) | Kiểm bảng giá và mục Usage của Railway; cron mỗi giờ tốn thêm thời gian chạy ngắn |

## 12. Rủi ro còn lại (đã biết, chấp nhận cho bản demo)

- **API gọi thẳng được ở `<api>.up.railway.app`** (checklist 2.12 mục đầu, chưa làm): Vercel phải gọi được API qua Internet nên tên miền Railway là công khai. Hiện API không từ chối request thiếu `x-internal-key`. Giảm thiểu: giới hạn theo IP dùng `req.ip` thật (`TRUST_PROXY=1`), `x-client-ip` giả bị bỏ qua khi thiếu khoá, cookie phiên chỉ thuộc tên miền Vercel nên trình duyệt không tự gửi sang Railway. Muốn chặn hẳn: thêm middleware từ chối request `/api/*` (trừ `/api/health`) không có khoá đúng – là thay đổi code, làm ở bản sau.
- **Bộ đếm giới hạn đăng nhập nằm trong bộ nhớ**: mỗi lần API khởi động lại (deploy, crash) là reset. Chỉ chạy 1 bản sao API (mặc định Railway; bắt buộc với live-chat, xem mục 4.2).
- **Tài khoản Quản lý demo dùng chung**: ai cũng thao tác được trong phạm vi tài khoản demo; dữ liệu về chuẩn sau tối đa 1 giờ nhờ cron.
- **ADR-0008**: ghi ngày deploy đầu tiên vào bảng dưới; 7 ngày sau gỡ nhánh "thiếu `tv` = 0" trong `requireAuth` (database mới hoàn toàn thì không còn token cũ, gỡ được ngay).

## 13. Nhật ký deploy

| Ngày | Commit | Web | API | Ghi chú (seed lần đầu, kiểm mục 10, điểm PageSpeed) |
| --- | --- | --- | --- | --- |
| 2026-11-28 | `723b9e8` | https://sports-facility-management-nine.vercel.app | https://api-production-a904f78a.up.railway.app | Seed lần đầu qua `railway ssh`; `seed-cron` chạy thử bằng `railway cron run` → "Đã seed dữ liệu mẫu."; Railway build bằng `api/Dockerfile`, lệnh đặt trong Settings (PR #54). Đã kiểm: health qua web, robots, sitemap (4 cụm sân, đúng tên miền), canonical, chuyển hướng `/login?next=` đúng tên miền, CORS, đăng nhập admin / staff / customer (cookie `HttpOnly; Secure; SameSite=Lax`), `khach3` → 401, `khach-ngung` → 403. Lighthouse Mobile 99 / 99, Desktop 100 / 100 (`docs/lighthouse.md`). Còn chủ dự án tự kiểm trên trình duyệt: luồng đặt / huỷ, QR bằng 2 điện thoại, giới hạn đăng nhập (mục 10) |
