# ADR-0022: Lịch sử trạng thái đơn `booking_status_events`, hoàn tác huỷ / check-in không trạng thái

- **Ngày:** 2026-12-09
- **Trạng thái:** Đã chấp nhận (2026-12-09, duyệt cùng `docs/features/ux-power/design.md`)

## Bối cảnh
Bước 23 (`ux-power`) cho hoàn tác trong 30 giây ở ba thao tác: Quản lý huỷ hộ một đơn, khách tự huỷ một đơn, check-in (requirements BR-12, BR-13). Điều này **mở lại** staff-schedule Q6 ("không hoàn tác check-in ở bản 1") và chạm mẫu của ADR-0009 ("huỷ / check-in = một câu UPDATE có điều kiện, autocommit").

Ràng buộc:
- Hoàn tác huỷ phải trả về **trạng thái trước khi huỷ** (`PENDING` hoặc `CONFIRMED`), nhưng câu UPDATE hiện tại không giữ lại giá trị này; hoàn tác cũng xoá lý do / người huỷ trên đơn nên cần nơi khác giữ dấu vết (BR-16).
- Hoàn tác phải đúng khi chạy nhiều tiến trình và sau khởi động lại (mẫu ADR-0021).
- Hoàn tác huỷ giữ lại chỗ trên sân → phải chống đặt trùng và giữ hạn mức khách như đặt sân (ADR-0001, 0007, 0010), đúng thứ tự khoá `courts → venues / sports → users → bookings`.
- Không thêm khoá ngoại làm đảo thứ tự khoá (ADR-0009, 0012).

## Các phương án

**Nơi lưu trạng thái hoàn tác và lịch sử**
1. **Token trong bộ nhớ:** không migration; sai khi nhiều tiến trình, mất khi khởi động lại, vẫn không có lịch sử.
2. **Thêm cột vào `bookings`** (`status_before_cancel`, …): không bảng mới; thêm cột vào bảng nóng nhất, chỉ nhớ lần gần nhất, vẫn mất dấu vết lý do huỷ sau hoàn tác.
3. **Mở rộng `booking_moves`** thêm loại CANCEL / CHECK_IN: một `MAX(id)` chung cho "thay đổi gần nhất"; nhưng 8 cột sân / giờ / giá `NOT NULL` phải nới hoặc chép thừa, và mọi chỗ đọc của bước 22 (hoàn tác dời, email đổi lịch, `originOf`) phải lọc loại → rủi ro hồi quy.
4. **Bảng mới `booking_status_events`** (một dòng mỗi lần huỷ / hoàn tác huỷ / check-in / hoàn tác check-in: trạng thái trước → sau, người, vai trò, lý do, thời điểm, `notified_at`): đúng cột cần, không đụng bước 22.

**Cách ghi khi huỷ / check-in**
1. Giữ một câu UPDATE autocommit, ghi lịch sử ở câu thứ hai ngoài transaction: có thể đổi trạng thái mà thiếu dòng lịch sử; không biết trạng thái trước.
2. **Transaction ngắn:** `SELECT … FROM bookings WHERE id = ? FOR UPDATE` → UPDATE có điều kiện (như cũ) → INSERT lịch sử. Vẫn chỉ khoá một dòng `bookings`.

## Quyết định
- Chọn **bảng mới `booking_status_events`** (phương án 4). Chỉ `booking_id` có khoá ngoại (RESTRICT – ứng dụng không xoá đơn); `actor_id` là INT thường. Máy trạng thái loại trừ nhau (dời đòi `PENDING`/`CONFIRMED`, hoàn tác huỷ đòi `CANCELLED`, hoàn tác check-in đòi `CHECKED_IN`) nên không cần "mới nhất" chung với `booking_moves`.
- Huỷ một đơn và check-in thành **transaction ngắn chỉ khoá dòng đơn** (phương án 2). Ý chính của ADR-0009 giữ nguyên: hai thao tác này không bao giờ xin khoá `courts` / `users`; điều kiện UPDATE và cách phân loại lỗi không đổi. Huỷ chuỗi và ngừng khách kèm huỷ không đổi ở bước này.
- **Hoàn tác không trạng thái:** mọi điều kiện (đúng người, ≤ 30 giây theo `created_at`, là dòng mới nhất của đơn, đơn vẫn ở trạng thái sau thao tác) kiểm dưới khoá. Hoàn tác huỷ khoá `courts → users → bookings` rồi mới kiểm trùng và hạn mức; hoàn tác check-in chỉ khoá dòng đơn.
- **Email huỷ một đơn gửi trễ 45 giây** bằng `notifyAfter` của ADR-0021; loader quyết định từ DB (bỏ nếu đơn không còn `CANCELLED` hoặc đã có sự kiện mới hơn), giành quyền gửi bằng `notified_at`. Hàng đợi hẹn giờ đầy → gửi ngay.
- Mở lại staff-schedule Q6: check-in **có** hoàn tác trong 30 giây, chỉ người check-in, không cần còn trong cửa sổ check-in.

## Hệ quả
- Dễ hơn: hoàn tác đúng khi nhiều tiến trình; có dấu vết huỷ / check-in cho khiếu nại; không gửi email "Đã huỷ" cho đơn đã hoàn tác.
- Khó hơn: thêm 1 bảng, 1 enum, 1 migration; huỷ / check-in thêm một câu khoá và một INSERT; email huỷ một đơn đến chậm ~45 giây; mất thư nếu API khởi động lại trong 45 giây (như ADR-0014 / 0021).
- Bất biến: không thêm khoá ngoại từ `booking_status_events` tới `users` (test `information_schema`); dọn dữ liệu test / seed xoá `booking_status_events` trước `bookings`; mọi đường đổi trạng thái về sau muốn có hoàn tác phải ghi sự kiện trong **cùng** transaction đang giữ khoá X dòng đơn.
- Việc về sau: khi làm outbox (ADR-0014) thì `notifyAfter` thành dòng outbox có `send_after`; có thể ghi thêm lịch sử cho huỷ chuỗi / ngừng khách.
