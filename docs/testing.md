# Kiểm thử E2E (Playwright) và Storybook

Test đơn vị và test tích hợp (Vitest) nằm cạnh code, xem mục Test trong [README](../README.md). File này nói về hai thứ còn lại, đều ở `web/`:

- **E2E (Playwright)**: mở trình duyệt thật, đi qua các luồng chính từ giao diện tới database.
- **Storybook**: xem từng component riêng lẻ ở nhiều trạng thái, sáng / tối, điện thoại / máy tính.

## E2E (Playwright)

### Có gì

| File (`web/e2e/`) | Luồng |
| --- | --- |
| `auth.setup.ts` | Đăng nhập 3 vai trò một lần, lưu cookie vào `e2e/.auth/*.json` (không commit) |
| `auth.spec.ts` | Đăng nhập qua form: khách → `/`, nhân viên → `/staff`, quản lý → `/admin`; sai mật khẩu; chưa đăng nhập vào `/admin` bị chuyển về `/login` |
| `booking.spec.ts` | Khách tìm sân → chi tiết cụm → chọn ô giờ trống → đặt → thấy ở Đơn của tôi → huỷ; đặt định kỳ 2 tuần (nhãn "Định kỳ", "Buổi 1/2") |
| `staff-checkin.spec.ts` | Nhân viên mở đơn trên lịch sân hôm nay → check-in → đơn đổi sang "Đã nhận sân" |
| `admin-kanban.spec.ts` | Quản lý kéo thẻ Kanban "Đang làm" → "Xong" bằng bàn phím (dnd-kit), tải lại vẫn ở cột mới |
| `chat-widget.spec.ts` | Widget Rái Cá: mở, bấm mục menu, nhận câu trả lời, Esc đóng và trả focus |
| `live-chat.spec.ts` | Chat với nhân viên (bước 17), 2 trình duyệt: khách gửi tin, nhân viên thấy `(n)` ở tiêu đề tab ngay, trả lời (đang gõ, đã xem), mất luồng SSE rồi nối lại không mất / trùng tin, kết thúc, XSS hiện nguyên văn, hai tab của khách; ẩn danh không có request `/api/chat/*`; chặn khách vào `/staff/inbox`; Hộp thư 2 cột. Test chạy giữ luồng > 200 giây (`E2E_SLOW=1`) mặc định bỏ qua |
| `guided-tours.spec.ts` | Hướng dẫn từng bước (bước 19), chạy ở cả máy tính và 375px: mỗi bài chạy hết bằng Tiếp (đúng vùng sáng hoặc đúng câu thay thế, 0 request ghi), Esc lưu "Đang dở", tự bấm ô trống, đi lệch trang, quét mã không bật camera, gợi ý lần đầu, giảm chuyển động. Dữ liệu tự tạo 2–13 ngày tới, không phụ thuộc giờ chạy. `auth.setup.ts` ghi sẵn `noHint` cho các E2E khác |
| `mobile.spec.ts` | Màn hình 375px: trang không tràn ngang, đặt sân bằng cảm ứng, widget chat, Hộp thư là 2 màn riêng có nút quay lại |

Cấu hình: `web/playwright.config.ts` (3 project: `setup`, `chromium`, `mobile`). `e2e/support.ts` có hàm dùng chung (chọn ô trống đầu tiên của ngày, đọc mã đơn). Test **chọn ngày / giờ động** (ô "Trống" đầu tiên của ngày +9, +10, +11) nên chạy lại lúc nào cũng được.

### Cách chạy (máy dev)

Test chạy trên **bản build thật**, không dùng `next dev`: API `node dist/server.js` (cổng **5100**), web `next start` (cổng **3100**). Hai cổng này khác `npm run dev` (5000 / 3000) nên chạy cạnh nhau được.

1. Tạo một database riêng, tên **kết thúc bằng `_e2e`** (database này bị xoá và seed lại mỗi lần chạy; không dùng database dev):

   ```bash
   mysql -uroot -p -e "CREATE DATABASE IF NOT EXISTS sports_facility_e2e CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
   ```

2. Đặt biến `E2E_DATABASE_URL` (ví dụ MySQL cổng 3307 của máy dev), rồi chạy:

   ```bash
   cd web
   # bash / Git Bash
   export E2E_DATABASE_URL="mysql://root:MAT_KHAU@127.0.0.1:3307/sports_facility_e2e"
   # PowerShell: $env:E2E_DATABASE_URL = "mysql://root:MAT_KHAU@127.0.0.1:3307/sports_facility_e2e"
   npx playwright install chromium   # một lần
   npm run e2e
   ```

| Lệnh (trong `web/`) | Việc |
| --- | --- |
| `npm run e2e` | Build api + web rồi chạy toàn bộ test |
| `npm run e2e:ui` | Như trên nhưng mở giao diện Playwright UI (xem từng bước, chạy lại từng test) |
| `npm run e2e:run` | Chỉ chạy test, **không build lại** (khi code không đổi, nhanh hơn) |
| `npm run e2e:build` | Chỉ build api + web cho E2E |
| `npm run e2e:report` | Mở báo cáo HTML của lần chạy gần nhất |
| `npx playwright test e2e/booking.spec.ts` | Chạy một file (cần đã build) |

Lưu ý khi chạy máy dev:

- `npm run e2e` build web vào `web/.next` (ghi đè bản build / cache hiện có); nếu đang chạy `next dev` thì dừng trước.
- Mỗi lần chạy, `npm run e2e:serve` của api (do Playwright gọi) làm: `prisma migrate deploy` → `prisma db seed` → tạo đơn check-in riêng → khởi động API. Script `api/scripts/e2e-prepare.ts` **từ chối chạy** nếu tên database không kết thúc `_e2e`, nên không thể xoá nhầm database dev.
- Đơn check-in: dữ liệu seed demo chỉ có đơn trong cửa sổ check-in khi seed trong khung 08:00 – 19:00 giờ VN. Test E2E phải chạy được lúc nào cũng được (CI chạy ban đêm), nên `e2e-prepare.ts` tạo thẳng trong database một đơn đang diễn ra cho khách "Khách Kiểm Thử E2E" ở CLB Pickleball Sao Mai. Không sửa seed demo.

### Môi trường E2E và các quyết định

- **`NODE_ENV=production` cho cả API và web**: `next start` bắt buộc production; API production kiểm cấu hình như khi deploy (secret không phải chuỗi mẫu, `TRUST_PROXY`, `INTERNAL_API_KEY`). Cookie phiên có cờ `Secure`, nhưng Chromium vẫn nhận cookie `Secure` trên `http://localhost` (localhost được coi là bối cảnh an toàn), nên đăng nhập chạy bình thường.
- **Bí mật sinh ngẫu nhiên mỗi lần chạy** (`JWT_SECRET`, `INTERNAL_API_KEY`, `CHECKIN_QR_SECRET`, trong `e2e/env.ts`); không có giá trị nào nằm trong repo. Chỉ `E2E_DATABASE_URL` do người chạy cung cấp.
- **Rate limit đăng nhập không bị nới**: API chỉ đếm lần đăng nhập **sai** (10 lần / 15 phút / IP và 5 lần / 15 phút / email); đăng nhập đúng không tính. E2E đăng nhập đúng nhiều lần và chỉ có 1 lần sai, nên không chạm giới hạn mà không cần biến môi trường hay đường tắt nào trong API.
- **`E2E_RELAX_RATE_LIMIT=1` (chỉ cho E2E)**: mọi test E2E đi từ một IP (127.0.0.1) nên bộ test lớn sẽ vượt mức chung 300 request / 15 phút / IP (429 `TOO_MANY_REQUESTS`). `web/playwright.config.ts` bật biến này cho API: các limiter theo IP / tài khoản của luồng web thường (mức chung và `internal-render`, trần IP nhân viên, nhân viên, check-in, chat, lưới giờ trống và luồng của nó, đặt sân, xem trước định kỳ) được nhân 50 (`E2E_RATE_LIMIT_FACTOR` trong `api/src/config/rateLimitRelax.ts`). Limiter đăng nhập, đăng ký, theo email, đổi mật khẩu, huỷ hộ, ghi people / tasks và `internal-badip` KHÔNG đổi. **Khoá an toàn**: API từ chối khởi động nếu bật biến mà tên database trong `DATABASE_URL` không kết thúc bằng `_e2e` (thông báo chỉ nêu tên biến). Không đặt biến này khi chạy tay hay ở môi trường thật.
- `workers: 1`: mọi test dùng chung một database và vài tài khoản demo.
- Biến `SMTP_HOST`, `SENTRY_DSN`, `DEMO_READONLY_EMAILS`, `WEB_URL` được đặt rỗng cho API để file `api/.env` của máy dev không bơm giá trị vào (không gửi email thật, không báo Sentry, không chặn thao tác của tài khoản demo).
- Kanban kéo thả bằng **bàn phím** (Space nhấc, mũi tên di chuyển, Space thả): ổn định hơn kéo chuột và kiểm luôn khả năng dùng bàn phím.

### CI

Job `e2e` trong `.github/workflows/ci.yml` chia thành **4 phần chạy song song** (`npm run e2e -- --shard=<n>/4`, chia theo file). Mỗi phần một runner: MySQL 8.4 làm service (database `sports_facility_e2e`), `npm ci` cho api và web, `npx playwright install --with-deps chromium`, build, seed rồi chạy phần của mình; project `setup` (đăng nhập) chạy lại ở mọi phần. Test API cũng chia 4 phần (`npm test -- --shard=<n>/4`), lint và typecheck API tách thành job riêng. Thời gian chờ một lần chạy đủ khoảng 8 phút (trước khi chia: khoảng 19 phút). Push mới lên cùng Pull Request thì lần chạy cũ bị huỷ (`concurrency`). Job `changes` ("Phát hiện thay đổi") chạy đầu tiên: nếu lần push mới lên Pull Request **chỉ sửa file `.md`** và mọi job của lần chạy trước đã xanh, các job API, Database, Web, E2E được bỏ qua (báo "skipped", PR vẫn xanh) – dùng cho commit cập nhật tài liệu sau nghiệm thu. Có đổi code, lần trước lỗi / bị huỷ / chưa xong, PR mới mở, force-push hoặc push lên `main` thì chạy đủ. Vì chia theo file, test **không được phụ thuộc file khác chạy trước**. Khi lỗi, phần đó tải `web/playwright-report` và `web/test-results` (ảnh chụp, trace) lên artifact `playwright-report-<n>` (giữ 7 ngày); mở trace bằng `npx playwright show-trace <file>`. `CI=true` bật `retries: 1` và `forbidOnly`.

### Cấu trúc và viết thêm test

- Mỗi luồng một file `*.spec.ts`; cookie lấy từ `ACCOUNTS.<vai trò>.file` bằng `test.use({ storageState })`.
- Chọn phần tử theo vai trò và tên (`getByRole`, `getByLabel`), không dùng class CSS; thông báo kiểm theo chữ tiếng Việt người dùng thấy.
- Test không phụ thuộc thứ tự của test khác; dữ liệu cần thì tự tạo (đặt sân rồi huỷ chính đơn đó) hoặc thêm vào `api/scripts/e2e-prepare.ts`.
- Vitest không chạy thư mục `e2e/` (`web/vitest.config.mts`).

## Storybook

```bash
cd web
npm run storybook        # http://localhost:6006
npm run build-storybook  # bản tĩnh ở web/storybook-static (không commit)
```

Bản **Storybook 10 + `@storybook/nextjs-vite`** (Next 16, React 19, Tailwind 4 nạp qua `@tailwindcss/vite`), addon a11y. Stories nằm cạnh component (`*.stories.tsx`):

| Nhóm | Story |
| --- | --- |
| Tìm sân | Ô giờ (4 trạng thái + chú giải); Lưới giờ trống (có dữ liệu, hôm nay, kín, đang chuyển ngày, làm mới lỗi, rỗng, điện thoại) |
| Đơn của tôi | Thẻ đơn (đã xác nhận, chờ xác nhận, quá hạn huỷ, định kỳ, đã nhận sân, khách huỷ, sân huỷ hộ, điện thoại) |
| Chat | Nút nổi (đóng, mở, trên thanh điều hướng); Khung chờ (đang tải, lỗi); Khung chat (khách, khách đã đăng nhập, nhân viên, quản lý, đang trả lời, điện thoại); Rái Cá 2.5D (7 biểu cảm, giảm chuyển động, huy hiệu) |

- Đổi **Sáng / Tối** ở thanh công cụ (nút "Giao diện"); đổi cỡ khung bằng Viewport (điện thoại 375px, máy tính bảng, máy tính).
- Component dùng TanStack Query (khung chat) được bọc bằng `withMe(user)` (`src/test/storybook-with-me.tsx`): nạp sẵn người đăng nhập vào cache nên không cần API.
- Bản 3D của Rái Cá (three.js) là tầng nạp thêm khi máy đủ điều kiện, không đưa vào Storybook.
- **Không lọt vào app**: Storybook chỉ là devDependency, cấu hình ở `web/.storybook/`, không file nào của `src/app` import stories. `npm run build` cho cùng kích thước JS trước và sau khi thêm Storybook (đã đo: 76 file, 4.140.053 byte trong `.next/static/chunks`, không đổi).
- `npm run storybook` / `build-storybook` đi qua `.storybook/run.mjs`: đặt `SITE_URL` tối thiểu (next.config.ts bắt buộc khi `NODE_ENV=production`) và tắt telemetry của Storybook.
- CI: job `web` chạy `npm run build-storybook` sau `npm run build`.
- `npm audit` (web) sạch nhờ `overrides` trong `web/package.json`: `@joshwooding/vite-plugin-react-docgen-typescript` lên 0.9.1 (bản 0.7.0 mà Storybook kéo theo dùng `glob` / `minimatch` có lỗ hổng, 0.9.1 không dùng).
