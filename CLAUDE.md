# Sports Facility Booking & Management System

Web đặt sân thể thao (bóng đá mini, pickleball, cầu lông) kèm quản lý công việc cho nhân viên sân.
Dự án portfolio cho vị trí Frontend React / Fullstack JavaScript, nên code phải sạch, có test, dễ giải thích.
Kế hoạch đầy đủ (chức năng, màn hình, database, lộ trình): @docs/plan.md

## Quy trình làm việc
Làm theo quy trình doanh nghiệp, chi tiết trong `docs/process.md`:
- **Chế độ gọn, tối ưu cho Frontend / Backend**: tài liệu vừa đủ, thời gian dồn cho code, test và để chủ dự án hiểu code
- **Lộ trình 15 bước** (thứ tự chức năng, trạng thái, mô tả từng bước): `docs/roadmap.md`. Chủ dự án gọi bằng `/buoc <số>` hoặc `/buoc tiep`
- Chức năng mới (hoặc làm tiếp chức năng dở): `/feature <mô tả>` → BA (bản gọn) + Tech Lead (API, ERD Mermaid) → ⏸ duyệt 1 lần → Figma (chỉ 5 màn hình chính) → ⏸ → QA viết test case → Backend → Frontend → QA chạy test → Review code + bảo mật → ⏸ nghiệm thu → Pull Request
- Không làm: mô hình khái niệm, swimlane, ERD draw.io, Google Docs mặc định. Google Docs chỉ khi chủ dự án yêu cầu (`/sync-docs`)
- Tiến độ từng chức năng: `docs/features/<slug>/progress.md`. Figma / Google Docs hết lượt hoặc hết phiên → dừng và hỏi chủ dự án theo `docs/tool-errors.md`
- Link Figma, Google Drive, GitHub Projects: `docs/links.md`. Markdown trong repo là bản chính của tài liệu; Figma là bản chính của giao diện màn hình chính
- Sửa lỗi: `/bugfix <mô tả hoặc #issue>`
- Agent cho từng vai trò nằm trong `.claude/agents/`; tài liệu mỗi chức năng nằm trong `docs/features/<slug>/`
- Quyết định kiến trúc ghi vào `docs/adr/` (đã có ADR-0001 về chống đặt trùng)
- Không viết code chức năng khi chưa có requirements.md và design.md đã được duyệt

## Tự chọn skill / agent theo yêu cầu
Chủ dự án không cần gõ lệnh; tự chọn theo bảng dưới. Với skill quy trình lớn (`feature`, `bugfix`), xác nhận một câu trước khi bắt đầu.

| Người dùng nói kiểu | Dùng |
| --- | --- |
| "làm bước 3", "làm bước tiếp theo", "đang ở bước nào", `/buoc` | skill `buoc` (lộ trình trong `docs/roadmap.md`) |
| "làm / thêm / xây chức năng X", "làm màn hình X", "tiếp tục chức năng X" | skill `feature` |
| "X bị lỗi", "X chạy sai", "sửa issue #12" (chức năng đã có) | skill `bugfix` |
| "xuất Google Docs", "cập nhật Google Docs", "đã kết nối lại Google" | skill `sync-docs` |
| "viết / sửa yêu cầu, user story" | agent `ba-analyst` |
| "thiết kế API, database, vẽ ERD" | agent `tech-lead` |
| "vẽ / sửa giao diện trên Figma" | agent `ui-designer` |
| "viết test case", "chạy test, kiểm thử" | agent `qa-tester` |
| "review code", "code này ổn chưa" | agent `code-reviewer` |
| "review bảo mật", "có lỗ hổng không" | agent `security-reviewer` |

Không dùng skill / agent cho: câu hỏi giải thích khái niệm, lỗi môi trường trên máy (cài đặt, `.env`, MySQL), sửa một dòng hay đổi chữ nhỏ (làm trực tiếp).
Đầu phiên, nếu hook báo có chức năng đang dở, nhắc người dùng một câu và hỏi có muốn làm tiếp không.

## Vai trò
- `CUSTOMER`: tìm sân, đặt sân (một lần hoặc định kỳ), huỷ đơn, đánh giá
- `STAFF`: lịch sân trong ngày, check-in khách, xử lý công việc được giao
- `ADMIN`: quản lý cụm sân, sân con, bảng giá, giao việc (Kanban), thống kê

## Stack
- `api/`: Express + TypeScript, Prisma ORM 7 (driver adapter `@prisma/adapter-mariadb`), MySQL 8, Zod, Helmet, express-rate-limit, JWT trong cookie httpOnly, bcryptjs
- `web/`: Next.js App Router + TypeScript, Tailwind, shadcn/ui, TanStack Query, React Hook Form + Zod, dnd-kit (Kanban)

## Lệnh thường dùng
- DB: `docker compose up -d mysql` (ở thư mục gốc)
- API dev: `cd api && npm run dev` → http://localhost:5000/api/health
- API kiểm tra: `npm run lint` · `npm run typecheck` · test: `npm test`
- Migration: `cd api && npx prisma migrate dev --name <ten>` rồi `npx prisma generate` (Prisma 7 không tự generate, không tự seed) · xem DB: `npx prisma studio` · dữ liệu mẫu: `npm run db:seed` (tài khoản demo trong `docs/api/README.md`)
- Prisma 7: cấu hình CLI ở `api/prisma.config.ts`; client sinh vào `api/src/generated/prisma` (không commit). Import `PrismaClient`, `Prisma` từ `generated/prisma/client`, enum từ `generated/prisma/enums`; dùng `prisma` trong `src/lib/prisma.ts`, không tự `new PrismaClient()`
- Định dạng: Prettier chạy tự động khi commit (Husky + lint-staged); chạy tay: `npm run format` ở thư mục gốc
- Gọi thử API: collection Postman trong `docs/api/`; thêm endpoint mới thì cập nhật collection
- Web: `cd web && npm run dev` · lint: `npm run lint` · build: `npm run build`

## Cấu trúc backend
- Mỗi module trong `api/src/modules/<ten>/` gồm: `*.routes.ts`, `*.controller.ts`, `*.service.ts`, `*.schema.ts` (Zod)
- Controller chỉ đọc request và trả response; logic nghiệp vụ nằm trong service
- Lỗi nghiệp vụ ném `AppError` (`src/lib/errors.ts`); `errorHandler` trả JSON `{ error: { code, message } }`

## Quy tắc nghiệp vụ BẮT BUỘC
- Đặt sân phải chạy trong `prisma.$transaction`, khoá dòng sân bằng `SELECT ... FROM courts WHERE id = ? FOR UPDATE`, rồi mới kiểm tra trùng giờ. Trùng giờ → 409 `BOOKING_CONFLICT`. Mẫu: `api/src/modules/bookings/booking.service.ts`
- Hai khoảng giờ trùng khi `start < otherEnd && end > otherStart` (hàm `overlaps` trong `api/src/utils/time.ts`)
- Đơn đã huỷ (`CANCELLED`) không tính là trùng
- Tiền dùng `Decimal` (VND, không có phần lẻ); KHÔNG dùng `Float`
- Lưu thời gian dạng UTC trong DB; hiển thị theo giờ Việt Nam (Asia/Ho_Chi_Minh) ở frontend
- Khách chỉ được huỷ trước giờ chơi 24 giờ

## Quy tắc bảo mật
- Mọi route nhận dữ liệu phải qua middleware `validate(schema)`; KHÔNG truyền thẳng `req.body` vào Prisma
- Route cần đăng nhập dùng `requireAuth`; route theo vai trò dùng `requireRole(...)`
- Khách chỉ xem / sửa đơn của chính mình (kiểm tra `userId` trong service, không chỉ ở frontend)
- Không log mật khẩu, token, hay nội dung `.env`
- Route đăng nhập, đăng ký, quên mật khẩu có rate limit chặt hơn mức chung (gợi ý: 5 lần / 15 phút / IP)

## Quy tắc frontend (web/)
Chi tiết và checklist: mục 6 "Yêu cầu phi chức năng" trong docs/plan.md
- Thiết kế ưu tiên mobile (màn hình 375px trước), rồi mới mở rộng cho máy tính
- Mọi màn hình lấy dữ liệu phải có đủ 4 trạng thái: đang tải (skeleton), lỗi (có nút thử lại), rỗng, có dữ liệu
- Thông báo lỗi bằng tiếng Việt, dựa trên `error.code` từ API; không hiện mã HTTP hay lỗi kỹ thuật cho người dùng
- Tiền: `Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' })` → `120.000 ₫`. Ngày `dd/MM/yyyy`, giờ 24h, luôn theo múi giờ Asia/Ho_Chi_Minh. Đặt hàm format trong `web/src/lib/format.ts`, không viết lại ở từng component
- Ảnh dùng `next/image`, font dùng `next/font`; input có `label`, nút chỉ có icon thì có `aria-label`

## Quy tắc SEO
- Trang công khai (`/`, `/venues`, `/venues/[slug]`): Server Component, có `metadata` / `generateMetadata()` riêng (title, description, Open Graph); `/venues/[slug]` dùng ISR và có JSON-LD
- Mỗi trang đúng một `h1`; dùng `nav`, `main`, `article`; `<html lang="vi">`
- Trang riêng tư (`/account`, `/staff`, `/admin`): `robots: { index: false }` ở layout, và chặn trong `app/robots.ts`
- `app/sitemap.ts` liệt kê các trang cụm sân

## Quy ước chung
- TypeScript strict, không dùng `any`
- Commit theo Conventional Commits: `feat:`, `fix:`, `test:`, `docs:`, `chore:`
- Mỗi chức năng một branch, gộp vào `main` qua Pull Request
- Trước khi báo xong việc: chạy typecheck + test (và lint/build nếu sửa `web/`); tất cả phải pass
