# ADR-0015: Mã QR check-in ký HMAC, không lưu DB

- **Ngày:** 2026-11-28
- **Trạng thái:** Đề xuất (chờ chủ dự án duyệt cùng `docs/features/ui-polish/design-wave6.md`)

## Bối cảnh
Đợt 6 của ui-polish thêm check-in bằng mã QR: khách đưa mã (trong email hoặc "Đơn của tôi"), nhân viên quét ở `/staff/scan`. Yêu cầu: mã không đoán được, không sửa được để trỏ sang đơn khác, hết hạn, chỉ check-in trong cửa sổ check-in, nhân viên chỉ thấy đơn thuộc cụm được gán (ADR-0011), không lộ dữ liệu khách.

## Các phương án
1. **Mã ký HMAC, không lưu DB**: `SFC1.<bookingId>.<exp>.<sig>`, `sig` = HMAC-SHA256 với bí mật riêng, hết hạn ở giờ kết thúc đơn.
   - Ưu: không migration, không thêm câu ghi vào luồng đặt sân (giữ nguyên ADR-0001, 0007, 0010); kiểm mã chỉ là phép tính; check-in một lần đã do `UPDATE` có điều kiện bảo đảm (ADR-0009).
   - Nhược: không thu hồi từng mã riêng lẻ (chỉ thu hồi tất cả bằng cách đổi bí mật). Chấp nhận được vì mã chỉ cho phép *xem* đơn trong cụm của nhân viên và check-in đơn đúng giờ, việc nhân viên vốn làm được bằng tay.
2. **Mã ngẫu nhiên lưu trong bảng `bookings`** (cột `check_in_token`, unique).
   - Ưu: thu hồi được từng mã, mã ngắn hơn.
   - Nhược: migration; phải sinh mã trong transaction đặt sân (đang giữ khoá sân) hoặc sinh lười khi khách mở mã (thêm đường ghi có tranh chấp); index unique; dữ liệu nhạy cảm thêm trong DB.
3. **Dùng thẳng id đơn trong QR**: không đạt yêu cầu "không đoán được".

## Quyết định
Chọn **phương án 1**.

- Bí mật `CHECKIN_QR_SECRET` riêng (≥ 32 ký tự), bắt buộc ở production, không dùng lại `JWT_SECRET` để lộ một khoá không kéo theo khoá kia.
- So chữ ký bằng `crypto.timingSafeEqual` trên hai buffer cùng độ dài; định dạng sai trả cùng lỗi với chữ ký sai (`400 INVALID_CHECK_IN_CODE`).
- Xác minh đọc trạng thái đơn hiện tại và lọc theo phạm vi cụm của nhân viên; đơn ngoài phạm vi → `404` như check-in thường.
- Xác minh không đổi dữ liệu; check-in vẫn qua `POST /api/staff/bookings/:id/check-in` (giữ toàn bộ quy tắc cửa sổ giờ, demo, khoá).
- Endpoint xác minh chịu chung giới hạn 60 lần / phút / tài khoản với check-in.
- Không log mã hay chữ ký.

## Hệ quả
- Đổi `CHECKIN_QR_SECRET` làm mọi mã đã gửi hết hiệu lực; khách vẫn mở lại được mã mới trong "Đơn của tôi", nhân viên vẫn check-in bằng tay được.
- Mã trong email cũ của đơn đã huỷ vẫn ký đúng nhưng xác minh trả trạng thái "đã huỷ" và không check-in được.
- Muốn thu hồi từng mã sau này: thêm cột phiên bản mã vào `bookings` và đưa vào phần được ký (giống `token_version` ở ADR-0008).
