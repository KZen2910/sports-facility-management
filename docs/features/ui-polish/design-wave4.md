# Đợt 4 – Điều hướng và chi tiết chung

Cập nhật: 2026-11-28. Chủ dự án nghiệm thu đợt 3 và cho làm tiếp đợt 4. Chỉ sửa `web/`, **không đổi API**. Không vẽ lại Figma; chỗ lệch ghi vào mục 3.

## 1. Hiện trạng (khảo sát 2026-11-28)

- Chưa có thanh điều hướng đáy; trên điện thoại khách / nhân viên phải mở menu tài khoản (`user-nav`, `user-menu`) để chuyển trang.
- Chưa có breadcrumb; trang chi tiết cụm sân và đặt sân chỉ có `back-link`.
- `<main id="main">` đã có nhưng chưa có link "Bỏ qua tới nội dung chính".
- Ô mật khẩu (đăng nhập, đăng ký, đổi mật khẩu) chưa có nút hiện / ẩn, chưa có độ mạnh.
- Toast dùng `sonner` (`LazyToaster`, `top-center`); câu chữ viết rời ở từng component, vài chỗ động từ không khớp nút.
- `EmptyState` (20 chỗ dùng) chỉ có icon lucide trong khung viền đứt.
- Focus ring viết lặp ở từng component (`focus-visible:ring-2 ...`).

## 2. Thiết kế

| # | Mục | Cách làm |
| --- | --- | --- |
| 4.1 | Thanh điều hướng đáy (mobile) | Component `BottomNav` trong `components/layout/`, hiện **dưới `md` (768px)**, ẩn từ `md`. Theo vai trò: **khách / chưa đăng nhập**: Tìm sân (`/venues`), Đơn của tôi (`/account/bookings`), Tài khoản (`/account`; chưa đăng nhập → `/login`). **Nhân viên**: Lịch hôm nay (`/staff`), Việc của tôi (`/staff/tasks`), Tài khoản. **Admin**: không hiện (đã có ngăn kéo menu). Icon + chữ (không chỉ icon), mục đang ở có `aria-current="page"` và khác biệt không chỉ bằng màu (gạch trên / chữ đậm). `nav aria-label="Điều hướng nhanh"`, cao 56px + `env(safe-area-inset-bottom)`, `fixed` đáy, nội dung trang có đệm đáy tương ứng (không che nút cuối trang, không che footer). **Ẩn** ở `/booking/new` (đã có thanh xác nhận dính đáy), `/login`, `/register`. Vùng bấm ≥ 44px. Không làm nhảy bố cục khi trạng thái đăng nhập đang tải (giữ chỗ cùng chiều cao). |
| 4.2 | Breadcrumb + tiêu đề tab | Component `Breadcrumbs` (`nav aria-label="Breadcrumb"`, `ol`, mục cuối `aria-current="page"`, không phải link). Dùng ở: `/venues/[slug]` (Trang chủ › Tìm sân › Tên cụm, kèm JSON-LD `BreadcrumbList` gộp vào JSON-LD đang có hoặc thêm khối riêng), `/booking/new` (Tìm sân › Tên cụm › Đặt sân), `/account/bookings` (Tài khoản › Đơn của tôi), `/admin/venues/[id]` và `/admin/venues/new` (Cụm sân › Tên / Thêm cụm). Mobile: chỉ hiện mục cha gần nhất dạng "‹ Tên cụm" để không xuống dòng; thay `back-link` ở các trang này. Tiêu đề tab: kiểm mọi `page.tsx` đều có `title` riêng theo mẫu `%s \| <tên web>` (trang chi tiết cụm sân, tìm sân, các trang admin / staff còn thiếu), chữ trùng với `h1`. |
| 4.3 | Toast đồng bộ | Quy tắc: động từ khớp nhãn nút ("Lưu" → "Đã lưu …", "Huỷ đơn" → "Đã huỷ đơn …", "Thêm" → "Đã thêm …"), có đối tượng cụ thể khi biết (tên sân, mã đơn), không dấu chấm cuối, lỗi lấy câu tiếng Việt theo `error.code` như hiện tại. Rà mọi `toast.success / toast.error`, sửa chỗ lệch (ví dụ "Đăng ký thành công" → câu theo quy tắc nếu hợp, ghi bảng trước / sau vào mục 3). Toaster: giữ `top-center` trên máy tính; dưới `md` toast không bị thanh đáy che (đặt `top-center` vẫn được, hoặc `bottom-center` có offset – chọn một và ghi lại). Thời gian hiện thống nhất (mặc định sonner), lỗi lâu hơn thành công. |
| 4.4 | Ô mật khẩu | Component `PasswordField` (trong `components/form/`) dùng cho đăng nhập, đăng ký, đổi mật khẩu (cả 3 ô). Nút mắt bên phải: `aria-label` "Hiện mật khẩu" / "Ẩn mật khẩu", `aria-pressed`, không mất focus ô khi bấm, `type="button"`. Giữ `autoComplete` đúng (`current-password` / `new-password`). **Độ mạnh** chỉ ở ô mật khẩu mới (đăng ký, đổi mật khẩu): hàm thuần `passwordStrength` có test, dựa trên chính sách hiện có (≥ 8 ký tự, có chữ và số; tối đa 64) + độ dài / ký tự đặc biệt → 3 mức "Yếu / Vừa / Mạnh"; thanh 3 đoạn + chữ (không chỉ màu), `aria-live="polite"`; "Yếu" khi chưa đạt chính sách. Không đổi luật validate (Zod giữ nguyên, khớp API). |
| 4.5 | Khoảng cách / cỡ chữ | Component `PageHeader` (h1 `type-h1`, mô tả phụ, vùng nút bên phải, xuống dòng gọn ở 375px) dùng cho các trang riêng tư: `/account`, `/account/bookings`, `/staff`, `/staff/tasks`, `/admin/*` (thay tiêu đề viết tay). Thống nhất khoảng cách: đầu trang `pt-6 lg:pt-10`, giữa các khối `gap-6 lg:gap-8`, trong thẻ `p-4 lg:p-6`. Không đổi bố cục nội dung, chỉ đồng bộ. Mỗi trang vẫn đúng một `h1`. |
| 4.6 | Trạng thái rỗng | `EmptyState` thêm minh hoạ SVG đơn giản nội tuyến (nét mảnh màu `--primary` nhạt, phong cách "vạch sân" theo `design-direction.md`), 3–4 hình dùng lại: *lịch trống* (đơn, lịch), *tìm kiếm* (không có kết quả lọc), *danh sách việc* (Kanban / việc của tôi), *chung*. `aria-hidden`. Bỏ khung viền đứt (giống ô rỗng đã làm ở đợt 2). Rà 20 chỗ dùng: mỗi chỗ có câu chính + câu hướng dẫn + nút hành động khi có việc nên làm (ví dụ "Chưa có đơn nào" → nút "Tìm sân"; lọc không ra → nút "Xoá bộ lọc"). |
| 4.7 | Focus + bỏ qua tới nội dung | Link "Bỏ qua tới nội dung chính" là phần tử Tab đầu tiên của trang, ẩn tới khi focus, nhảy tới `#main` (`main` có `tabIndex={-1}`, không viền khi focus bằng chuột). Viền focus thống nhất: một lớp tiện ích (ví dụ `focus-ring` trong `globals.css`: `outline 2px` màu `--ring`, `outline-offset 2px`) thay các chuỗi `focus-visible:ring-*` lặp ở link / nút tự viết; component shadcn giữ nguyên nếu đã đúng. Viền đủ tương phản trên nền xanh (hero) – dùng màu sáng ở đó. |
| 4.8 | Chuyển động nhẹ | Chỉ CSS, không thêm thư viện: thẻ cụm sân nhấc nhẹ khi rê chuột (ảnh phóng 1.03), nút có hiệu ứng nhấn (`active:scale-[0.98]`), nội dung trang hiện mờ dần 150 ms khi vào (không áp dụng cho phần tử LCP để không hại Lighthouse), sheet / dialog giữ animation sẵn có. Mọi chuyển động tắt khi `prefers-reduced-motion: reduce`. Không gây CLS. |

Ràng buộc chung: 4 trạng thái giữ nguyên; thông báo tiếng Việt; axe 0 lỗi ở 375 / 1024 / 1440px (cả trang có thanh đáy, trang có breadcrumb, form mật khẩu); không cuộn ngang; Lighthouse `/` và `/venues/[slug]` vẫn ≥ 90 (mobile + desktop); dùng được bằng bàn phím từ đầu trang.

## 3. Lệch so với Figma / ghi chú khi làm

Làm xong 2026-11-28 trên `feat/ui-polish`. Không vẽ lại Figma; chỗ lệch ghi dưới đây. Mỗi mục một commit.

### 4.1 Thanh điều hướng đáy

- `BottomNav` (`components/layout/bottom-nav.tsx`) đặt SAU chân trang trong layout gốc; hàm thuần `bottom-nav-items.ts` (mục theo vai trò, trang ẩn, mục đang ở). Thanh `fixed` cao 56px + `env(safe-area-inset-bottom)`, kèm một khối đệm cùng chiều cao nằm trong luồng ngay sau chân trang: nội dung và chân trang không bị che, không cần đệm ở từng trang.
- **Mục đang ở** khớp đường dẫn dài nhất: `/account` không sáng khi ở `/account/bookings`, `/venues` sáng cả ở `/venues/<slug>`. Khác biệt không chỉ bằng màu: gạch 2px ở mép trên + chữ đậm + `aria-current="page"`.
- **Đang tải vai trò** (`useMe` pending): giữ chỗ 3 ô xám cùng chiều cao, không nhảy bố cục. Quản lý: không hiện, không đệm; ở `/admin/*` ẩn ngay cả khi chưa biết vai trò. Quản lý đang xem trang công khai (ví dụ `/venues`) lúc tải thấy khung giữ chỗ rồi thanh biến mất (nhảy 56px một lần, chỉ với Quản lý trên trang công khai): chấp nhận.
- Chưa đăng nhập: "Đơn của tôi" trỏ `/account/bookings` (cổng khu vực chuyển về `/login?next=`), "Tài khoản" trỏ thẳng `/login`.
- Ẩn ở `/booking/*`, `/login`, `/register`, `/admin/*`. Kiểm bằng Playwright: 375px có thanh cao 56px sát đáy; 1024 và 1440px `display: none`.
- Menu tài khoản trên header giữ nguyên (đăng xuất, đổi vai trò).

### 4.2 Breadcrumb + tiêu đề tab

- `Breadcrumbs` (`components/layout/breadcrumbs.tsx`): từ 640px hiện đủ cấp, dưới 640px chỉ "‹ mục cha" (vùng bấm 44px). `BackLink` cũ bị xoá (không còn chỗ dùng).
- Trang đã dùng: `/venues/[slug]` (Trang chủ › Tìm sân › Tên cụm, kèm khối JSON-LD `BreadcrumbList` **riêng**, không gộp vào JSON-LD sân), `/booking/new` (Tìm sân › Tên cụm › Đặt sân; chưa tải được cụm thì Tìm sân › Đặt sân), `/account/bookings` (Tài khoản › Đơn của tôi), `/admin/venues/new` (Cụm sân › Thêm cụm), `/admin/venues/[id]` (Cụm sân › Tên cụm).
- Tiêu đề tab: mọi `page.tsx` đã có `metadata` / `generateMetadata`; thêm test `app/page-titles.test.ts` để trang mới không quên và kiểm mẫu `%s | <tên web>` ở layout gốc. Chữ khớp `h1` ở mọi trang. **Hai chỗ cố ý khác `h1`:** trang chi tiết cụm dùng tiêu đề SEO dài ("Tên – Đặt sân online, giá từ …", docs/plan.md 6.1); `/admin/venues/[id]` tab là "Chi tiết cụm sân" còn `h1` là tên cụm (đặt tên cụm vào tab cần gọi API có cookie trong `generateMetadata`, không đáng).

### 4.3 Toast đồng bộ

Toast gọi qua `lib/toast.ts` (bọc sonner, mọi component đổi `import { toast } from "sonner"` thành `@/lib/toast`): lỗi hiện 7 giây, còn lại 4 giây (mặc định sonner). Thêm `shortName()` cắt tên dài ở 40 ký tự. Test cũ mock `sonner` vẫn chạy; các assert `toast.error` thêm tham số thứ hai `expect.anything()` vì giờ có `{ duration }`.

**Vị trí toaster: giữ `top-center` ở mọi cỡ màn hình** (không dùng `bottom-center` + offset): đáy điện thoại đã có thanh điều hướng đáy (56px + vùng an toàn) và thanh xác nhận ở `/booking/new`, toast ở đáy phải tính offset theo từng trang. Hộp thoại / ngăn kéo (z-50) vẫn che toast lúc đang mở, như trước.

| Chỗ | Nhãn nút | Trước | Sau |
| --- | --- | --- | --- |
| Đăng ký | Đăng ký | Đăng ký thành công | Đã đăng ký tài khoản |
| Hồ sơ | Lưu | Đã cập nhật thông tin | Đã lưu thông tin |
| Thêm việc | Thêm việc | Đã thêm việc | Đã thêm việc "tên" |
| Sửa việc | Lưu thay đổi | Đã lưu thay đổi | Đã lưu thay đổi việc "tên" |
| Xoá việc (sheet và menu ⋯) | Xoá | Đã xoá việc | Đã xoá việc "tên" |
| Việc của tôi | Bắt đầu | Đã chuyển sang Đang làm | Đã bắt đầu việc "tên" |
| Việc của tôi | Hoàn thành | Đã hoàn thành công việc | Đã hoàn thành việc "tên" |
| Việc của tôi | Hoàn tác | Đã chuyển về Đã giao | Đã hoàn tác việc "tên", về Đã giao (hoặc Đang làm) |
| Sân con | Lưu | Đã lưu sân con / Đã thêm sân con | Đã lưu <tên sân> |
| Môn | Lưu | Đã đổi tên môn thành "X" / Đã thêm môn "X" | Đã lưu môn "X" |
| Cụm sân (thêm) | Lưu | Đã thêm cụm sân | Đã lưu cụm sân "X" |
| Cụm sân (sửa) | Lưu | Đã lưu thay đổi | Đã lưu cụm sân "X" |
| Cụm sân | Ngừng hoạt động / Mở lại | Đã ngừng hoạt động cụm sân / Đã mở lại cụm sân | thêm tên: … cụm sân "X" |
| Khách hàng | Mở lại | Đã mở lại tài khoản | Đã mở lại tài khoản <tên khách> |
| Bảng giá (một ngày) | Lưu | Đã lưu bảng giá | Đã lưu bảng giá <thứ> của <sân> |

Đã đúng quy tắc, giữ nguyên: Đã đổi mật khẩu; Đã huỷ đơn #000123 (khách và Quản lý); Đã huỷ n buổi của chuỗi #id; Đã check-in đơn #000123; Đã lưu cụm sân của <nhân viên>; Đã ngừng hoạt động / mở lại tài khoản <nhân viên>, ngừng hoạt động / mở lại sân và môn; Đã sao chép bảng giá sang n sân; Đã áp dụng cho n ngày. Form thêm / sửa dùng nút "Lưu" nên toast theo "Đã lưu", không "Đã thêm" (nhãn nút quyết định).

### 4.4 Ô mật khẩu

`PasswordField` (`components/form/password-field.tsx`) dùng ở đăng nhập, đăng ký (2 ô) và đổi mật khẩu (3 ô). Nút mắt `type="button"`, `aria-label` Hiện / Ẩn mật khẩu, `aria-pressed`, chặn `mousedown` nên không mất focus ô (đã kiểm bằng Playwright). Độ mạnh: `lib/password-strength.ts` (`passwordStrength`): Yếu = chưa đạt chính sách (8–64 ký tự, có chữ Latin và số); Vừa = đạt chính sách; Mạnh = từ 16 ký tự, hoặc từ 12 ký tự có ký tự đặc biệt. Thanh 3 đoạn + chữ "Độ mạnh: …" trong vùng `aria-live="polite"` luôn có mặt. Chỉ ở ô mật khẩu mới (đăng ký, đổi mật khẩu), không ở ô nhập lại. Luật Zod giữ nguyên (test so khớp "Yếu ⇔ Zod từ chối"). Dùng `useWatch` thay `watch` (React Compiler cảnh báo `watch`).

### 4.5 PageHeader và khoảng cách

`PageHeader` (`components/layout/page-header.tsx`): h1 (`size` sm mặc định = `type-h1-sm`; `lg` = `type-h1` cho Kanban, giữ cỡ cũ), mô tả, vùng nút, breadcrumb, `headingRef` (h1 luôn `tabIndex={-1}`). Hằng `PAGE_SPACING` = `page-enter gap-6 pt-6 pb-6 lg:gap-8 lg:pt-10 lg:pb-10` dùng cho mọi trang riêng tư (cả skeleton `loading` / `Suspense`). **Chưa dùng PageHeader** ở trang Tổng quan (`DashboardTitle` có test riêng, thanh công cụ ngay dưới): chỉ đổi khoảng cách. Thẻ: `Card` shadcn thêm `lg:[--card-spacing:24px]`; hai khối lọc (đơn đặt sân, khách / nhân viên) `lg:p-6`. Các hàng danh sách dạng thẻ (đơn, khách, cụm sân) **giữ p-4** ở mọi cỡ: p-6 làm hàng quá cao. Bảng Kanban trước dùng `lg:py-6`, nay `lg:pt-10` như các trang khác (thấp hơn khoảng 16px chiều cao hiển thị cột).

### 4.6 Trạng thái rỗng

`EmptyState` đổi prop `icon` thành `illustration` (`calendar`, `search`, `tasks`, `general`), SVG nội tuyến nét 2px màu `primary/40` (`components/feedback/empty-illustrations.tsx`), bỏ khung viền đứt; `ManagerNotice` dùng lại `EmptyState`. Rà 22 chỗ: thêm câu hướng dẫn cho các chỗ thiếu ("Trang này không có đơn / khách", "Không tìm thấy đơn / khách", "Khách này chưa đặt sân", tab Đã qua / Đã huỷ của Đơn của tôi, "Cụm sân này chưa có sân con" ở Lịch tổng), nút "Xem các cụm sân khác" ở lưới giờ trống, nút "Quản lý cụm sân" ở Lịch tổng. Ô lọc không ra kết quả dùng hình `search`. Giữ nguyên tiêu đề cũ để không vỡ test. Đoạn "Tuần này chưa có đơn nào ở cụm này" của Lịch tổng vẫn là dòng chữ viền đứt (ghi chú nhỏ trên bảng, không phải khối rỗng cả vùng).

### 4.7 Bỏ qua tới nội dung + focus

`SkipLink` là phần tử đầu tiên của `body`; `main` có `tabIndex={-1}` và `focus:outline-none` (đã kiểm: Tab đầu tiên vào link, Enter đưa focus tới `main`). Tiện ích `focus-ring` (outline 2px `--ring`, cách 2px, `:focus-visible`) thay 33 chuỗi `focus-visible:ring-*` lặp ở link / nút tự viết. **Giữ nguyên** (không phải link / nút tự viết hoặc có yêu cầu riêng): component `ui/` của shadcn, các ô nhập có `focus-visible:border-ring ring-3` (viền đổi màu), thẻ kéo thả Kanban, `peer-focus-visible` của chọn chế độ đặt, ô danh sách đơn `ring-inset`. `focus-ring-light` (màu `--chalk`) đã định nghĩa cho nền xanh nhưng **chưa có chỗ dùng**: các điều khiển trong hero là ô trắng, không có link trần trên nền xanh.

### 4.8 Chuyển động

Chỉ CSS. Thẻ cụm sân nhấc 2px khi rê chuột, ảnh phóng 1.03; nút `active:scale-[0.98]`; `page-enter` (mờ dần 150ms) gắn vào `PAGE_SPACING` nên **chỉ trang riêng tư**, trang công khai (LCP) không có. Tất cả nằm trong `motion-safe:` hoặc `@media (prefers-reduced-motion: no-preference)`; test `app/motion.test.ts` giữ ràng buộc này. Skeleton rồi nội dung đều có `page-enter` nên mờ dần hai lần liên tiếp (150ms mỗi lần), không gây CLS.

### Sửa kèm / phát hiện khi kiểm

- Tab không chọn của `/admin/venues` ("Môn thể thao") chữ `foreground/60` trên nền cỏ nhạt chỉ 4,21:1 (axe serious), có từ trước; đổi sang `muted-foreground` (5,52:1).
- Test `venue-form.images.test.tsx` quá 5 giây khi chạy cả bộ song song; nâng hạn lên 20 giây.
- Không dựng được ảnh "trước" của đợt này: worktree bản cũ không build được (Turbopack không đi qua junction `node_modules`). Chỉ có ảnh "sau".
- Cổng 5500 đang bị tiến trình khác chiếm: build / đo trên cổng 5510.
