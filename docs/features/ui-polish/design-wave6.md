# Đợt 6 – QR check-in, giao diện tối, PWA

Cập nhật: 2026-11-28. Chủ dự án nghiệm thu đợt 5 (2026-11-28). Đợt này **có thay đổi API và bảo mật** nên phải được duyệt trước khi làm. Quyết định kiến trúc của mã QR: `docs/adr/0015-ma-qr-check-in-ky-hmac-khong-luu-db.md`.

## 1. QR check-in

### 1.1 Luồng

1. Khách có đơn `CONFIRMED` thấy **mã QR** ở hai nơi: email xác nhận đặt sân và thẻ đơn trong "Đơn của tôi" (nút "Mã check-in" mở hộp thoại QR to, kèm mã chữ để đọc khi camera hỏng).
2. Nhân viên mở `/staff/scan` (nút "Quét mã" trên `/staff` và thanh đáy), quét bằng camera điện thoại.
3. Web gửi mã lên API **xác minh** → hiện thẻ đơn (giờ, sân, tên khách, trạng thái, cửa sổ check-in) → nhân viên bấm **Check-in** (gọi endpoint check-in đang có). Quét không tự check-in, để nhân viên nhìn đúng người, đúng giờ.

### 1.2 Mã QR

- Nội dung: chuỗi `SFC1.<bookingId>.<exp>.<sig>` (không phải URL, quét bằng camera thường không mở trang nào).
  - `exp` = `endAt` của đơn (giây Unix); sau giờ kết thúc mã hết hạn.
  - `sig` = HMAC-SHA256(`CHECKIN_QR_SECRET`, `"SFC1.<bookingId>.<exp>"`), base64url, cắt 22 ký tự (128 bit).
- **Không lưu DB, không migration**: mã ký nên không đoán / sửa được id; check-in vẫn chỉ được một lần nhờ `UPDATE` có điều kiện sẵn có (ADR-0009), nên lộ mã không làm check-in hai lần.
- Mã vẫn đúng khi khách huỷ đơn, nhưng xác minh đọc trạng thái hiện tại nên đơn huỷ hiện "Đơn đã huỷ" và không cho check-in.
- Bí mật `CHECKIN_QR_SECRET` (≥ 32 ký tự) riêng với `JWT_SECRET`; bắt buộc khi `NODE_ENV=production`, kiểm như `JWT_SECRET` (không nhận chuỗi mẫu đã lộ). Chủ dự án tự đặt trên Railway. Đổi bí mật = mọi mã cũ hết hiệu lực (ghi trong `docs/deploy.md` mục biến môi trường – chủ dự án tự thêm dòng này vì đang sửa file đó).

### 1.3 API

| Endpoint | Quyền | Mô tả |
| --- | --- | --- |
| `GET /api/me/bookings/:id/check-in-code` | Khách, **chủ đơn** | `200 { data: { code, expiresAt } }` cho đơn `CONFIRMED` chưa kết thúc. Đơn của người khác hoặc không tồn tại → `404 NOT_FOUND` (không phân biệt). Đơn huỷ / đã check-in / đã qua → `409 CHECK_IN_CODE_UNAVAILABLE`. `Cache-Control: no-store`. |
| `POST /api/staff/check-in-codes/verify` body `{ code }` | `STAFF`, `ADMIN` | Kiểm định dạng (Zod, ≤ 100 ký tự) → so chữ ký bằng `crypto.timingSafeEqual` → hết hạn → tải đơn **trong phạm vi cụm của nhân viên** (ADR-0011). `200 { data: StaffBookingItem }` (cùng dạng lịch hôm nay, cùng che SĐT cho tài khoản demo). Sai định dạng / sai chữ ký → `400 INVALID_CHECK_IN_CODE` (một mã lỗi chung, không nói lý do). Hết hạn → `422 CHECK_IN_CODE_EXPIRED`. Đơn ngoài cụm được gán → `404 NOT_FOUND`. Không đổi dữ liệu. |

- Rate limit: verify dùng chung `checkInLimiter` (60 / phút / tài khoản) để không dò chữ ký hàng loạt; endpoint của khách dùng mức chung.
- Không log `code` / `sig` (chỉ log `bookingId` khi xác minh thành công, và lý do lỗi).
- Email: thêm ảnh QR PNG vào email xác nhận (đặt một lần + từng buổi của chuỗi định kỳ) dạng **ảnh đính kèm inline (CID)**, kèm mã chữ; tạo ảnh bằng thư viện `qrcode` sau commit trong hàng đợi email (ADR-0014, không đụng transaction). Lỗi tạo ảnh → vẫn gửi email không có QR.
- Cập nhật OpenAPI, Postman, `docs/api/README.md`.

### 1.4 Giao diện

- "Đơn của tôi": thẻ đơn `CONFIRMED` sắp tới có nút "Mã check-in" → hộp thoại QR (tạo bằng `qrcode` phía trình duyệt từ `code`), cỡ ≥ 240px, nền trắng kể cả giao diện tối, kèm mã chữ + nút "Sao chép mã". Tăng độ sáng không làm được trên web: ghi câu "Tăng độ sáng màn hình nếu máy quét khó đọc".
- `/staff/scan`: khung camera (`getUserMedia`, camera sau), quét bằng `BarcodeDetector` khi trình duyệt có, nếu không thì `jsqr` trên canvas. Có ô **nhập mã tay**. Trạng thái: chưa cấp quyền camera (hướng dẫn bật lại), không có camera, đang quét, đang xác minh, lỗi (câu tiếng Việt theo `error.code`), có đơn (thẻ + nút Check-in to, sau đó "Quét tiếp"). Tắt camera khi rời trang / ẩn tab.
- Test: hàm ký / kiểm mã (thuần, có test sửa từng ký tự, đổi id, hết hạn, sai phiên bản), test tích hợp quyền (chủ đơn / khách khác / nhân viên khác cụm / admin), test giới hạn tần suất, test email có ảnh CID.

## 2. Giao diện tối

- Ba lựa chọn: **Sáng / Tối / Theo hệ thống** (mặc định Theo hệ thống), trong menu tài khoản và cuối footer (trang công khai, cả khi chưa đăng nhập). Lưu `localStorage` (try/catch). Script nội tuyến nhỏ trong `<head>` gắn lớp `dark` trước khi vẽ để không nháy trắng; không thêm thư viện.
- Bảng màu tối theo nhận diện "Sân cỏ" (thay khối `.dark` mặc định của shadcn trong `globals.css`): nền xanh rêu rất tối, chữ phấn trắng, `--primary` sáng hơn để đủ tương phản, `--flag` giữ làm điểm nhấn nhỏ. Ghi bảng token vào `design-direction.md`.
- Rà: biểu đồ Tổng quan, lưới giờ trống, Kanban, minh hoạ SVG (dùng `currentColor`), ảnh cụm sân (giữ nguyên), mã QR (luôn nền trắng). Ảnh OG / email không đổi.
- axe 0 lỗi tương phản ở **cả hai chế độ** trên các trang đã kiểm ở đợt 1–5.

## 3. PWA

- `app/manifest.ts`: tên, tên ngắn, `start_url: "/"`, `display: "standalone"`, màu nền / màu thanh theo token, icon 192 / 512 và icon `maskable` (PNG tĩnh trong `public/icons/`, vẽ từ logo).
- Service worker viết tay `public/sw.js`, chỉ đăng ký ở production:
  - Cache tài nguyên tĩnh có hash (`/_next/static/*`, font, icon, ảnh `/venues/*.webp`) theo kiểu cache-first.
  - Điều hướng trang: network-first, mất mạng thì trả trang `/offline` (tĩnh, "Bạn đang ngoại tuyến", nút thử lại).
  - **Không bao giờ cache** `/api/*`, `/account*`, `/staff*`, `/admin*` (dữ liệu cá nhân, phiên đăng nhập).
  - Phiên bản cache theo build; xoá cache cũ khi kích hoạt.
- Không làm thông báo đẩy, không nút "Cài ứng dụng" riêng (trình duyệt tự gợi ý).
- Lighthouse `/` và `/venues/[slug]` vẫn ≥ 90; kiểm "installable" bằng DevTools / Lighthouse.

## 4. Chia việc

- **Backend:** mục 1.2, 1.3 (hàm thuần ký / kiểm, 2 endpoint, env, email QR) + test, OpenAPI, Postman, ADR-0015.
- **Frontend:** mục 1.4, 2, 3 + Vitest, Playwright + axe (sáng và tối), Lighthouse.
- **Security review** trước khi nghiệm thu (đợt này có bề mặt mới).

## 5. Lệch / ghi chú khi làm

### Backend

Làm xong (2026-11-28): hàm ký / kiểm, 2 endpoint, env, QR trong email, test, OpenAPI, Postman, README.

- **Chỗ lệch nhỏ so với 1.3 (cần web biết):** `POST /api/staff/check-in-codes/verify` trả `StaffBookingItem` **kèm thêm** `court { id, name }` và `venue { slug, name }` (trường mới, không bỏ trường nào). Lý do: `StaffBookingItem` của lịch hôm nay không có tên sân (lịch gom theo sân), mà thẻ đơn ở `/staff/scan` cần "sân" (1.1 bước 3). Đơn không phải của hôm nay vẫn xác minh được (không giới hạn "hôm nay"); check-in vẫn bị cửa sổ giờ chặn.
- **Mã lỗi:** `400 INVALID_CHECK_IN_CODE`, `422 CHECK_IN_CODE_EXPIRED`, `409 CHECK_IN_CODE_UNAVAILABLE` (mới); body sai kiểu / thiếu `code` / `code` > 100 ký tự → `400 BAD_REQUEST` (validate Zod, trước khi xét mã). Mã rỗng `""` → `INVALID_CHECK_IN_CODE`.
- **Hết hạn:** `now >= exp` (giây Unix của `endAt`) là hết hạn; chỉ xét sau khi chữ ký đúng (mã giả không lộ trạng thái hạn). Endpoint của khách trả 409 khi `endAt <= now`.
- **Vai trò:** `GET /api/me/bookings/:id/check-in-code` chỉ `CUSTOMER` (giống các route đơn của tôi khác): nhân viên / quản lý → `403`.
- **Env:** `CHECKIN_QR_SECRET` không đặt ở dev / test thì dùng giá trị mặc định cố định (nằm trong danh sách bị cấm ở production, cùng các chuỗi chứa `dev_only`); production bắt buộc ≥ 32 ký tự. Phải thêm biến này vào Railway **trước khi deploy**, nếu không API không khởi động. CI `production-smoke` (`.github/workflows/ci.yml`) đã thêm biến sinh ngẫu nhiên.
- **Email:** `SERIES_CONFIRMED` hiện liệt kê từng buổi nên mỗi buổi có một QR riêng (tối đa 12 ảnh PNG 240px, cid `qr-<id>-<uuid>@sfc`, tên tệp `check-in-<id>.png`), nhãn "Buổi k/n – giờ – #id" và mã chữ ở dưới; `BOOKING_CONFIRMED` một QR. Thư báo huỷ không có QR. Ảnh tạo trong hàng đợi **sau** bước kiểm người nhận (thư bị chặn không tốn công tạo ảnh); lỗi `qrcode` → log `[email] qr result=failed error=<tên lỗi>` (không in mã) và vẫn gửi thư không QR, không mã chữ. Quy ước "email không ảnh" của design email 3.1 được nới đúng cho ảnh QR đính kèm (không ảnh ngoài, không URL ảnh); test bảo mật escape đổi từ "không có `<img`" sang "không có `<img` nào ngoài `src=\"cid:`".
- **Thư viện:** `qrcode@1.5.4` (dependency), `@types/qrcode@1.5.6` (dev), version cố định.
- **Log:** verify chỉ log `result=ok bookingId=<id>` hoặc `result=invalid|expired`; không log mã, chữ ký, nội dung body.
- **Chưa làm / ngoài phạm vi:** không có cột / migration mới; không thu hồi từng mã (ADR-0015). Không thêm giới hạn riêng cho endpoint của khách (dùng mức chung theo IP).

(Frontend ghi tiếp bên dưới.)

### Frontend

Làm xong (2026-11-28). Quyết định tự chọn (chủ dự án xác nhận hoặc đổi):

- **Giao diện tối không dùng `next-themes`** (gói đã có trong `package.json` từ trước, `sonner.tsx` dùng `useTheme`): tự viết `lib/theme.ts` (hàm thuần + script chống nháy), `components/theme/use-theme.ts` (`useSyncExternalStore`, nghe `storage` và `matchMedia`), `theme-switcher.tsx`. Toaster đọc giao diện qua `useResolvedTheme`. Gói `next-themes` giờ không còn ai import, có thể gỡ khỏi `package.json` (chưa gỡ để không đổi lockfile ngoài phạm vi).
- Thêm 2 token `--turf` (nền khối luôn xanh) và `--primary-hover` (xem design-direction mục 10): `--primary` ở tối là xanh sáng nên hero và nút hover không dùng lại được `bg-primary` / `turf-strong`.
- **Bộ chọn giao diện** ở cuối footer (trang công khai, cả khi chưa đăng nhập) dạng nhóm radio 3 nút; trong menu tài khoản là `DropdownMenuRadioGroup`. Khu `/admin` ẩn footer nên ở đó chỉ có trong menu tài khoản.
- **PWA:** `app/manifest.ts`; icon PNG 192 / 512 / maskable sinh một lần từ logo bằng `next/og` (nền `#0F6B3A`, nét phấn; maskable thu logo vào vùng an toàn) lưu ở `public/icons/`; 2 `shortcuts` (Tìm sân, Đơn của tôi). `viewport.themeColor` theo `prefers-color-scheme`. Mã build `NEXT_PUBLIC_BUILD_ID` (SHA commit của Vercel, hoặc thời điểm build) gắn vào URL `sw.js?v=` làm phiên bản cache. `/sw.js` có `Cache-Control: no-cache` (trong `securityHeaders()`). `/offline` noindex, bị chặn trong `robots.ts`, nút "Thử lại" là liên kết thường về `/` (chạy được cả khi JS của trang chưa được lưu); lúc cài đặt worker lưu luôn các file `/_next/static/*` mà trang `/offline` tham chiếu.
- **Service worker không cache trang HTML nào** (kể cả trang công khai): điều hướng là network-first chỉ để rơi về `/offline`; chỉ tệp tĩnh có hash, icon, ảnh `/venues/*.webp` được cache-first. Danh sách không bao giờ cache mở rộng thêm `/booking`, `/login`, `/register` ngoài 4 đường dẫn trong thiết kế. Điều hướng tới trang riêng tư khi mất mạng vẫn hiện `/offline` (không lưu gì). `proxy.ts` không đổi: matcher chỉ gồm `/account`, `/booking`, `/staff`, `/admin`, `/api`, `/venues/:slug`, nên `sw.js`, `manifest.webmanifest`, `/icons/*`, `/offline` không đi qua proxy (có test).
- **Ảnh QR tạo trong trình duyệt** bằng `qrcode@1.5.4` (import động, chỉ tải khi mở hộp thoại), mức sửa lỗi M, lề 2 ô, 512px hiển thị 256px; quét bằng `BarcodeDetector` khi hỗ trợ `qr_code`, không thì `jsqr@1.4.0` trên canvas (cạnh dài tối đa 640px, khoảng 5 khung hình mỗi giây). Cả hai phiên bản cố định (khớp `qrcode` của api/).
- **Nút "Mã check-in"** ở thẻ đơn: đơn `CONFIRMED`, tab Sắp tới, chưa quá giờ kết thúc theo giờ máy chủ. Mã lấy mỗi lần mở hộp (không cache: `gcTime: 0`), không lưu lại.
- **`/staff/scan`:** mở trang là bật camera sau ngay; khi đọc được mã đúng dạng `SFC1.…` thì tắt camera và xác minh (mã QR của nơi khác bị bỏ qua, không gửi API). Camera tắt khi bấm "Tắt camera", rời trang, tab bị ẩn (quay lại tab thì tự bật lại nếu đang muốn quét). Trạng thái camera: chưa cấp quyền (hướng dẫn bật lại + Thử lại), không có camera, trình duyệt không hỗ trợ (cần HTTPS), camera bận, đang bật, đang quét, đã tắt. Có ô nhập mã tay (React Hook Form + Zod kiểm dạng trước khi gọi API). Thẻ đơn có tên khách, sân + cụm, giờ, cửa sổ check-in, SĐT (che theo `contactMasked`), tiền, trạng thái; nút Check-in theo `checkInState` (giờ máy chủ), đơn huỷ / đã nhận sân / chưa xác nhận / đã kết thúc hiện câu thay nút. Check-in dùng endpoint cũ; lỗi check-in hiện trong thẻ (câu của `checkInErrorOutcome`).
- **Lối vào:** nút "Quét mã" ở đầu `/staff` và mục "Quét mã check-in" trong menu tài khoản (Nhân viên, Quản lý). **Không thêm vào thanh đáy**: thanh đáy cố định 3 mục (`BOTTOM_NAV_SLOTS`), thêm mục thứ 4 làm hẹp nhãn ở 375px; đổi nếu chủ dự án muốn quét mã nổi bật hơn.
- **Lỗi sửa trong lúc làm:** `SCAN_PAGE_TITLE` ban đầu export từ file `"use client"` rồi import vào `page.tsx` (Server Component) cho `metadata`: Next thay bằng tham chiếu client, tab không có tiêu đề (axe `document-title`). Đã tách ra `features/check-in/constants.ts` kèm test.
- **Thử với API thật (cổng 5000):** khách lấy mã (200), khách gọi verify (403), nhân viên nhập mã sửa 1 ký tự (400, câu "Mã không hợp lệ"), mã đúng (thẻ đơn đúng sân, cụm, giờ; nút Check-in khoá vì đơn mẫu 18:00 chưa tới cửa sổ 17:30). Chưa bấm Check-in thật trên đơn trong cửa sổ giờ (đơn seed không có sẵn); bước đó dùng endpoint check-in cũ, đã có test.
- **Camera thật chưa thử** (Playwright không có camera): đường quét bằng camera được kiểm bằng `getUserMedia` giả (Vitest) và vòng mã hoá, giải mã thật giữa `qrcode` và `jsqr`. Nên thử một lần trên điện thoại thật sau khi deploy (cần HTTPS).
- **Kiểm axe (wcag2a + wcag2aa)**: 0 lỗi ở sáng và tối, 375 / 1024 / 1440px, trên `/`, `/venues/nha-thi-dau-binh-minh`, `/account/bookings` (cả hộp thoại mã), `/staff`, `/staff/scan`, `/admin`, `/admin/tasks`.

### Review bảo mật (2026-11-28)

Không có lỗi chặn nghiệm thu (không có mức nghiêm trọng / cao / trung bình). Đã sửa:
- **T1:** production báo lỗi khi `CHECKIN_QR_SECRET` trùng `JWT_SECRET` (ADR-0015).
- **T2:** thêm test: tài khoản demo xác minh mã thấy SĐT bị che; mã ký bằng khoá khác → `400 INVALID_CHECK_IN_CODE`.
- **T3:** test email so từng thẻ `<img>` với ảnh đính kèm (mẫu cố định, không thuộc tính lạ).

Chờ chủ dự án quyết định:
- **T4 (chủ dự án chọn sửa, 2026-11-28):** xác minh mã chỉ nhận đơn hôm nay theo giờ VN, đơn ngày khác → `422 CHECK_IN_CODE_NOT_TODAY` (`details.date`, không trả thông tin khách). Kiểm phạm vi cụm trước nên đơn ngoài cụm vẫn `404`.

Ghi chú để sau: chưa có CSP (khi thêm phải cho phép script chống nháy giao diện tối bằng hash); nếu thêm Permissions-Policy phải cho `camera=(self)`; `next-themes` đã gỡ (2026-11-28).
