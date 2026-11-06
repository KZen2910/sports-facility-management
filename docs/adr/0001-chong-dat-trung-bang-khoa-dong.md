# ADR-0001: Chống đặt trùng sân bằng transaction và khoá dòng

- **Ngày:** 2026-11-06
- **Trạng thái:** Chấp nhận

## Bối cảnh
Hai khách có thể bấm đặt cùng một sân, cùng khung giờ gần như cùng lúc. Nếu server kiểm tra "đã có ai đặt chưa" rồi mới tạo đơn ở hai bước riêng, cả hai request đều thấy "chưa ai đặt" và cùng tạo đơn, dẫn tới đặt trùng.

Khung giờ đặt có độ dài thay đổi (1–4 giờ, theo mốc 30 phút), nên không thể chỉ dùng một ràng buộc UNIQUE trên (sân, giờ bắt đầu): hai đơn 18:00–20:00 và 19:00–21:00 khác giờ bắt đầu nhưng vẫn chồng nhau.

## Các phương án
1. **Unique index trên (court_id, start_at)**: đơn giản, nhưng không chặn được khoảng giờ chồng nhau.
2. **Chia thành ô 30 phút, mỗi ô một dòng có UNIQUE (court_id, slot_start)**: chặn chồng giờ tuyệt đối, nhưng thêm bảng, đơn 2 giờ thành 4 dòng, phức tạp khi huỷ và đổi giờ.
3. **Transaction + `SELECT ... FOR UPDATE` trên dòng sân, rồi kiểm tra chồng giờ, rồi tạo đơn**: request thứ hai trên cùng sân phải chờ request thứ nhất commit, nên luôn thấy đơn vừa tạo.

## Quyết định
Chọn phương án 3. Đủ an toàn cho quy mô của dự án, giữ schema đơn giản, và dễ giải thích. Code mẫu: `api/src/modules/bookings/booking.service.ts`.

## Hệ quả
- Các request đặt **cùng một sân** được xử lý tuần tự; sân khác nhau vẫn song song.
- Mọi chỗ tạo hoặc đổi giờ đơn (đặt một lần, đặt định kỳ, admin đổi giờ) bắt buộc dùng cùng cách khoá này.
- Cần test gửi 2 request song song cùng sân, cùng giờ: chỉ 1 thành công, request còn lại nhận 409 `BOOKING_CONFLICT`.
