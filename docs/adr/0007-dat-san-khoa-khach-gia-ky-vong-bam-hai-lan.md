# ADR-0007: Đặt sân – khoá dòng khách cho giới hạn đơn, kiểm giá kỳ vọng, chống bấm 2 lần không cần idempotency key

- **Ngày:** 2026-11-12
- **Trạng thái:** Chấp nhận (2026-11-12, duyệt cùng `docs/features/booking/design.md`)

## Bối cảnh
Bước 5 hoàn thiện `POST /api/bookings` (ADR-0001: transaction + `FOR UPDATE` dòng sân, câu khoá là câu đầu tiên – ADR-0005). Có ba yêu cầu mới cần quyết định cách làm vì ảnh hưởng mọi đường tạo đơn về sau (định kỳ bước 7, đặt hộ bước 9, giữ chỗ VNPay bản 2):

1. **Giới hạn 10 đơn sắp tới mỗi khách** (requirements BR-14, Q6). Khoá sân chỉ xếp hàng các đơn *cùng sân*; cùng một khách đặt song song 2 sân khác nhau khi đang có 9 đơn thì cả hai cùng đếm thấy 9 và cùng tạo → 11 đơn.
2. **Giá đổi giữa lúc khách xem và lúc xác nhận** (BR-07, Q8): không được âm thầm tạo đơn với giá khác giá khách đã thấy.
3. **Bấm 2 lần / mạng gửi lại** (BR-12, Q10): không được tạo 2 đơn, và khách không nên nhận câu "đã có người đặt" cho chính đơn của mình.

## Các phương án
**Giới hạn đơn**
1. **Khoá dòng `users` của khách (`SELECT id FROM users WHERE id = ? FOR UPDATE`)** sau khoá sân, trước câu đọc thường đầu tiên: chính xác, theo khoá chính (không gap lock), một câu. Nhược: các đơn của cùng một khách xếp hàng (không đáng kể).
2. **Đếm với `SELECT ... FROM bookings ... FOR UPDATE`**: lấy next-key / gap lock trên index `bookings`, dễ deadlock với `INSERT` của khách khác.
3. **Giới hạn mềm** (không khoá thêm): đơn giản, đôi khi lọt 11 đơn.
4. **Cột đếm trên `users`**: thêm cột, phải đồng bộ khi huỷ / qua giờ chơi.

**Giá đổi**
1. **Client gửi `expectedPrice`** (tổng ở báo giá), máy chủ so trong transaction sau khoá → 409 `PRICE_CHANGED` kèm giá mới.
2. Luôn tạo theo giá mới, hiện giá cuối ở màn thành công (khách có thể bất ngờ).
3. Token báo giá có hạn (ký số / lưu bảng): chặt hơn nhưng thêm bảng hoặc khoá ký.

**Bấm 2 lần**
1. **Dựa vào chống trùng sẵn có** + nhận diện: đơn gây trùng là của chính khách, cùng sân, đúng `startAt`/`endAt` → 409 `ALREADY_BOOKED` kèm đơn đó. Không đổi schema.
2. **Header `Idempotency-Key`** lưu theo khách: chuẩn, nhưng cần bảng / cột và dọn dữ liệu cũ.

## Quyết định
- **Giới hạn đơn:** phương án 1. Thứ tự khoá toàn hệ thống mở rộng từ ADR-0005: `courts` (id tăng dần, `FOR UPDATE`) → `venues` / `sports` (`FOR SHARE`) → `users` (`FOR UPDATE`). Không đường nào giữ `users` rồi xin `courts`; transaction giữ khoá khách chỉ còn làm việc trên sân đã khoá → không có vòng chờ. Cả hai câu khoá đứng **trước** câu đọc thường đầu tiên, vì InnoDB (REPEATABLE READ) tạo snapshot ở câu đọc thường đầu tiên; khoá sau đó thì phép đếm đọc snapshot cũ.
- **Giá đổi:** phương án 1; `expectedPrice` tuỳ chọn ở API (thiếu thì không kiểm), web luôn gửi. Định dạng `^(0|[1-9]\d{0,11})$` và so bằng `Decimal.equals`, không so chuỗi (cập nhật 2026-11-12 theo Q-QA-05 của booking).
- **Bấm 2 lần:** phương án 1, cộng khoá nút phía giao diện. Kiểm giới hạn đơn đặt **sau** kiểm trùng để request gửi lại của đơn thứ 10 vẫn nhận `ALREADY_BOOKED`.
- Bọc transaction đặt sân trong `withDeadlockRetry` như lưới an toàn; test song song kỳ vọng 0 lần thử lại. 1205 / P2028 vẫn trả 503 không thử lại.

## Hệ quả
- Không đổi schema (chỉ thêm index `bookings(user_id, start_at)` cho phép đếm).
- Mọi đường tạo đơn mới (định kỳ, đặt hộ, giữ chỗ VNPay) phải dùng cùng thứ tự khoá; đặt hộ (bước 9) khoá dòng `users` của **khách được đặt hộ**, không phải của nhân viên.
- Chuỗi định kỳ (bước 7) sinh nhiều đơn một lúc: phải quyết định cách tính vào giới hạn 10 đơn.
- Hai khách bấm cùng khung vẫn chỉ một người thành công; người còn lại nhận `BOOKING_CONFLICT` như trước.
- Nếu sau này cần idempotency đúng nghĩa (ví dụ thanh toán), thêm `Idempotency-Key` khi đó; `ALREADY_BOOKED` vẫn giữ được.
