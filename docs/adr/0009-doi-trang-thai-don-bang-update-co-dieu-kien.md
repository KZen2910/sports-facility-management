# ADR-0009: Đổi trạng thái đơn bằng `UPDATE` có điều kiện (huỷ, check-in, huỷ hộ)

- **Ngày:** 2026-11-13
- **Trạng thái:** Chấp nhận (2026-11-13, duyệt cùng `docs/features/my-account/design.md`)

## Bối cảnh
Bước 6 cho khách huỷ đơn (`PENDING` / `CONFIRMED`, còn ≥ 24 giờ). Cùng một đơn có thể bị đổi trạng thái đồng thời bởi: khách ở 2 tab, Quản lý huỷ hộ (bước 9), nhân viên check-in (bước 8). Chỉ một thao tác được thắng; thao tác thua phải nhận lỗi theo trạng thái mới (requirements BR-09, Q10). Đặt sân đã có quy tắc khoá: `courts` → `venues` / `sports` → `users` (ADR-0001, ADR-0005, ADR-0007). Cần quyết định huỷ có phải khoá sân / khách không, và đặt khoá mới vào đâu trong thứ tự.

## Các phương án
1. **Transaction + `SELECT … FROM bookings WHERE id = ? FOR UPDATE`, kiểm trong code rồi `UPDATE`**: dễ đọc từng bước, phân loại lỗi ngay. Nhược: 3 câu và một transaction cho một thay đổi một dòng; phải giữ khoá giữa các câu.
2. **Một câu `UPDATE … WHERE id = ? AND user_id = ? AND status IN (…) AND start_at >= now + 24h`, kiểm số dòng bị đổi; 0 dòng thì đọc lại để phân loại lỗi**: nguyên tử nhờ khoá dòng của chính câu `UPDATE` (InnoDB đánh giá lại điều kiện trên bản mới nhất); không transaction; điều kiện quyền (`user_id`) nằm ngay trong câu ghi. Nhược: phân loại lỗi cần thêm một câu đọc sau khi thất bại.
3. **Khoá thêm `courts` hoặc `users` khi huỷ** (cho "chắc"): không cần – xem Quyết định – và tăng khả năng deadlock.

## Quyết định
Chọn **phương án 2** cho mọi lệnh đổi trạng thái một đơn (huỷ của khách bước 6; check-in bước 8; huỷ hộ bước 9 dùng cùng hàm `cancelBooking` với `actor` khác).

- **Không khoá `courts`, không khoá `users` khi huỷ.** Huỷ chỉ *giải phóng*: bớt một đơn giữ chỗ và giảm số đơn sắp tới. Đặt sân song song (đã khoá sân / khách rồi đọc snapshot) chỉ có thể thấy đơn cũ còn giữ chỗ (→ 409 / 422, an toàn) hoặc đã huỷ (→ 201); không bao giờ thành đặt trùng hay vượt 10 đơn.
- **Thứ tự khoá toàn hệ thống:** `courts` → `venues` / `sports` → `users` → dòng `bookings` (theo khoá chính). Lệnh đổi trạng thái chỉ giữ **một** khoá dòng `bookings` và không xin thêm khoá nào; đặt sân không xin khoá trên dòng `bookings` có sẵn → không có vòng chờ.
- Cột ghi khi huỷ không được là khoá ngoại tới bảng có trong thứ tự khoá: `cancelled_by` là enum (`CUSTOMER` / `ADMIN`), không phải `cancelled_by_id → users` (ghi cột khoá ngoại làm InnoDB lấy khoá S trên dòng cha `users`, tạo chiều "giữ `bookings` rồi xin `users`").
- Phân loại lỗi bằng hàm thuần theo đúng thứ tự BR-07: không có dòng của mình → 404; `CANCELLED` → 409; `CHECKED_IN` / đã bắt đầu → 422 `BOOKING_NOT_CANCELLABLE`; dưới 24 giờ → 422 `CANCEL_DEADLINE_PASSED`.

## Hệ quả
- Code huỷ ngắn, không cần `withDeadlockRetry`; chờ khoá > 5 s vẫn trả 503 `SERVER_BUSY` (errorHandler có sẵn).
- Test đồng thời có ca tất định: giữ khoá sân / khách trong test thì lệnh huỷ vẫn chạy ngay – chứng minh huỷ không phụ thuộc hai khoá đó.
- Bước 8 (check-in) và 9 (huỷ hộ) phải theo cùng mẫu: điều kiện trạng thái nằm trong `WHERE`, không đọc-rồi-ghi ngoài khoá.
- Nếu sau này cần biết *người cụ thể* đã huỷ (Quản lý nào), ghi nhật ký riêng thay vì thêm khoá ngoại vào `bookings`.
- Prisma `updateMany` phải sinh đúng một câu `UPDATE` (kiểm bằng log query); nếu phiên bản Prisma đổi cách sinh, chuyển sang `$executeRaw`.

## Bổ sung 2026-11-23: huỷ hộ của Quản lý (bước 9, `docs/features/admin-bookings/design.md`, TL-9)
Huỷ hộ dùng chung lõi huỷ với khách, vẫn là **một câu `UPDATE` có điều kiện** theo khoá chính; chỉ khác điều kiện theo người huỷ (`actor`):

| Người huỷ | Phạm vi trong `WHERE` | Điều kiện thời gian | Cột ghi thêm |
| --- | --- | --- | --- |
| Khách (`CUSTOMER`) | `user_id = ?` | `start_at >= now + 24h` (dưới 24 giờ → 422 `CANCEL_DEADLINE_PASSED`) | `cancelled_by = 'CUSTOMER'`; `cancelled_by_id`, `cancel_reason` để `NULL` |
| Quản lý (`ADMIN`) | mọi đơn | `start_at > now` (không theo 24 giờ) | `cancelled_by = 'ADMIN'`, `cancelled_by_id = <id Quản lý>`, `cancel_reason` (5–300 ký tự, khách xem được) |

- Cả hai chỉ đổi đơn `PENDING` / `CONFIRMED`: Quản lý **không huỷ được đơn `CHECKED_IN`** hay đơn đã bắt đầu (422 `BOOKING_NOT_CANCELLABLE`); đã huỷ → 409 `BOOKING_ALREADY_CANCELLED`. Phân loại lỗi vẫn bằng hàm thuần sau khi `UPDATE` đổi 0 dòng.
- **`cancelled_by_id` không có khoá ngoại tới `users`** – thay cho "nhật ký riêng" gợi ý ở mục Hệ quả. Lý do là thứ tự khoá: ghi cột khoá ngoại khiến InnoDB lấy khoá S trên dòng `users`, tạo chiều "giữ `bookings` rồi xin `users`" ngược với đặt sân. Cùng cách với `checked_in_by_id` (ADR-0011). Hệ quả: tên người huỷ đọc bằng câu riêng theo id; tài khoản bị xoá thì hiển thị không tên.
- Huỷ cả chuỗi định kỳ của Quản lý là một câu `UPDATE` theo **khoá chính** các buổi (≤ 12 dòng, không theo `recurring_id`), cùng điều kiện cho từng buổi (`start_at > now`, trạng thái `PENDING` / `CONFIRMED`); buổi đang diễn ra hoặc vừa check-in tự bị loại.
