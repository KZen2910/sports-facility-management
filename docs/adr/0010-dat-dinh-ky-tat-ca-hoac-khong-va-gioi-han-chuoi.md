# ADR-0010: Đặt định kỳ – tất cả hoặc không, trần riêng 3 chuỗi, giới hạn 10 đơn chỉ đếm đơn lẻ, huỷ chuỗi theo khoá chính

- **Ngày:** 2026-11-15
- **Trạng thái:** Chấp nhận (2026-11-15, duyệt cùng `docs/features/recurring-booking/design.md`)

## Bối cảnh
Bước 7 cho khách đặt một chuỗi 2–12 buổi hằng tuần trên cùng sân, cùng giờ. `docs/plan.md` mục 5 để **CHƯA CHỐT** chính sách khi có tuần bị trùng. ADR-0007 (hệ quả) để lại câu hỏi chuỗi tính vào giới hạn 10 đơn sắp tới thế nào: một chuỗi 12 tuần đã là 12 đơn. Huỷ cả chuỗi đổi trạng thái nhiều đơn một lúc, cần khớp với ADR-0009 và thứ tự khoá chung (`courts` → `venues` / `sports` → `users` → dòng `bookings`). Các quyết định này ảnh hưởng đặt hộ (bước 9), thống kê, và cách giải thích chống đặt trùng khi phỏng vấn.

## Các phương án
**Tuần trùng**
1. **Tất cả hoặc không** + xem trước từng buổi: một transaction, nguyên tử, dễ test và giải thích; chuỗi luôn đủ `weeks` buổi (khớp `start_date` + `weeks`). Nhược: một tuần bận là không đặt được, khách phải đổi lựa chọn.
2. **Tạo tuần trống, báo tuần trùng**: khách giữ được nhiều buổi nhất. Nhược: kết quả phụ thuộc thời điểm, `expectedTotal` phải kiểm từng buổi, chuỗi có "lỗ" (Buổi k/n khó hiểu).

**Giới hạn**
1. Từng buổi đếm vào 10 → chuỗi dài không đặt được.
2. Cả chuỗi tính 1 trong 10 → tối đa 10 × 12 = 120 buổi giữ sân.
3. **Trần riêng 3 chuỗi đang hoạt động; 10 chỉ đếm đơn lẻ** (`recurring_id IS NULL`).

**Kiểm trùng nhiều khoảng**
1. **Một câu theo khoảng bao** (buổi đầu → buổi cuối, cận dưới thừa nhờ bất biến đơn ≤ 240 phút) + lọc từng buổi trong bộ nhớ bằng `overlaps`.
2. Một câu `OR` n khoảng: kế hoạch truy vấn khó đoán hơn.
3. n câu: n round-trip trong transaction đang giữ khoá sân.

**Huỷ chuỗi**
1. Một `UPDATE … WHERE recurring_id = ? AND …`: một câu, nhưng quét index phụ ở REPEATABLE READ lấy next-key lock (cả khoảng trống), có thể chặn `INSERT` buổi của chuỗi khác.
2. **Đọc id buổi của chuỗi (đọc thường), rồi `UPDATE … WHERE id IN (…) AND recurring_id AND user_id AND status IN (PENDING, CONFIRMED) AND start_at ≥ now + 24h`**: chỉ khoá đúng các dòng theo khoá chính, như huỷ một đơn.
3. Transaction + `SELECT … FOR UPDATE` các buổi: nhiều câu, giữ khoá lâu hơn, không thêm lợi ích.

## Quyết định
- **Tuần trùng:** phương án 1. Có buổi trùng → 409 `BOOKING_CONFLICT` kèm `details.conflictDates`, không tạo gì. Xem trước (chỉ khách đã đăng nhập) cho thấy buổi trùng trước khi xác nhận.
- **Transaction đặt chuỗi** dùng đúng khuôn đặt một lần: câu 1 khoá sân `FOR UPDATE OF c FOR SHARE OF v, s`; câu 2 khoá `users`; câu đọc thường đầu tiên là câu tìm trùng (phương án kiểm trùng 1); rồi đếm chuỗi, tính giá, so `expectedTotal`, `INSERT` 1 `recurring_bookings` + `createMany` n `bookings` `CONFIRMED`. Kiểm trùng trước giới hạn để request gửi lại nhận `ALREADY_BOOKED`. Bọc `withDeadlockRetry`.
- **Giới hạn:** phương án 3. "Đang hoạt động" = còn ≥ 1 buổi giữ chỗ có `end_at > now`, suy ra (không cột trạng thái). Đếm sau khoá `users`.
- **Huỷ chuỗi:** phương án 2, autocommit, không khoá sân / khách (huỷ chỉ giải phóng chỗ và hạn mức – lập luận ADR-0009). Chuỗi không được sửa sau khi tạo nên danh sách id đọc trước là đủ.
- **Sinh buổi** bằng cộng 7 ngày trên lịch VN (không cộng 168 giờ), lưu `start_date` là nửa đêm UTC của ngày VN.

## Hệ quả
- Không đổi schema; dùng index khoá ngoại có sẵn (`recurring_bookings(user_id)`, `bookings(recurring_id)`) và `bookings(court_id, start_at, end_at)`.
- `POST /api/bookings` đổi cách đếm 10 đơn (thêm `recurring_id IS NULL`); test bước 5 (TC-032) phải sửa.
- Tối đa 10 + 3 × 12 = 46 buổi sắp tới / khách – chấp nhận ở bản 1.
- Đặt hộ (bước 9) nếu cho đặt chuỗi thay khách: khoá `users` của khách được đặt hộ, cùng thứ tự khoá.
- Sau này muốn "bỏ tick tuần trùng" ở xem trước: vẫn giữ tất cả hoặc không trên danh sách buổi khách gửi lên (thêm trường danh sách tuần), không đổi khung transaction.
- Nếu có giá / lịch nghỉ theo ngày, phải tính giá và kiểm giờ mở cửa từng buổi (đã để chỗ trong thiết kế).
