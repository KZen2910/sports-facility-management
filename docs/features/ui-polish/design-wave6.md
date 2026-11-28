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

(Ghi khi làm xong.)
