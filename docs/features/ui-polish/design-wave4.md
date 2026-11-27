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

(Frontend ghi vào đây khi làm xong.)
