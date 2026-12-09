# ADR-0021: Dời đơn – bảng lịch sử `booking_moves`, hoàn tác không trạng thái và email trễ quyết định từ DB

- **Ngày:** 2026-12-09
- **Trạng thái:** Đã chấp nhận (2026-12-09, duyệt cùng `docs/features/admin-calendar-dnd/design.md`)

## Bối cảnh
Bước 22 cho Quản lý dời đơn sang sân / ngày / giờ khác trên `/admin/calendar` (requirements `admin-calendar-dnd`). Bốn yêu cầu kéo theo quyết định kiến trúc:
- **Chống trùng (BR-07):** một thao tác chạm **hai** sân (cũ và đích). ADR-0001 / 0005 / 0007 chỉ khoá một sân mỗi lần đặt.
- **Lịch sử (BR-11, Q10):** ai dời, lúc nào, cũ → mới, giá cũ → mới; không khoá ngoại làm đảo thứ tự khoá (ADR-0009, 0012).
- **Hoàn tác (BR-10, Q5):** máy chủ nhận tới 30 giây, chỉ người vừa dời, chỉ lần gần nhất, trả đúng giá cũ. Bản 1 chạy một tiến trình Railway, nhưng không muốn khoá chặt vào giả định đó.
- **Email sau hạn hoàn tác (BR-12, Q6):** 1 thư theo trạng thái cuối, không gửi khi đã hoàn tác. Hàng đợi email hiện ở trong bộ nhớ (ADR-0014).

## Các phương án

**Khoá hai sân**
1. Hai câu `lockBookableCourt` nối tiếp: dễ viết, nhưng thứ tự khoá phụ thuộc thứ tự gọi → dời chéo (1→2 và 2→1) deadlock.
2. **Một câu `SELECT … FROM courts WHERE id IN (a, b) ORDER BY id FOR UPDATE` không JOIN**, rồi `venues` / `sports` `FOR SHARE`: cùng mẫu `lockCourtsById` của bảng giá / excel-import; thứ tự không phụ thuộc kế hoạch JOIN của MySQL.

**Lưu lịch sử và trạng thái hoàn tác**
1. **Token trong bộ nhớ** (`Map<moveId, {oldState, adminId, expiresAt}>`): không migration; nhưng mất khi khởi động lại, sai khi nhiều tiến trình (request hoàn tác tới tiến trình khác), và vẫn cần nơi khác cho lịch sử.
2. **Thêm cột "lần dời gần nhất" vào `bookings`** (~8 cột): không bảng mới; nhưng thêm cột vào bảng nóng nhất, mất lịch sử nhiều lần dời, và cột `moved_by` dễ bị thêm khoá ngoại về sau.
3. **Bảng `booking_moves`** (một dòng mỗi lần dời / hoàn tác, đủ trạng thái trước và sau): một bảng phục vụ cả lịch sử, hoàn tác và email; chỉ `booking_id` có khoá ngoại (tới dòng đang giữ X), `actor_id` và hai cột sân là INT thường.

**Email sau hạn hoàn tác**
1. Gửi ngay sau commit, hoàn tác gửi thêm thư thứ hai: đơn giản nhất, nhưng khách nhận 2 thư cho một lần thả nhầm.
2. **Hẹn giờ trong bộ nhớ, quyết định đọc từ DB:** `notifyAfter(event, 45 s)`; khi chạy, việc đọc `booking_moves` – không phải dòng mới nhất thì bỏ, trạng thái cuối bằng ban đầu thì bỏ, còn lại gửi một thư theo trạng thái cuối.
3. Outbox có `send_after`: không mất thư khi khởi động lại, nhưng là việc của ADR-0014 "việc về sau", kéo theo sửa các đường huỷ.

## Quyết định
- Khoá hai sân bằng **một câu không JOIN, id tăng dần** (phương án 2). Thứ tự khoá toàn hệ thống giữ nguyên: `courts → venues / sports → users → bookings`. Dời đơn không khoá `users`.
- Lưu lịch sử và trạng thái hoàn tác trong **bảng `booking_moves`** (phương án 3). Hoàn tác **không có trạng thái trong bộ nhớ**: mọi điều kiện (người dời, ≤ 30 giây theo `created_at`, dòng mới nhất, đơn vẫn ở trạng thái sau lần dời) được kiểm dưới khoá `courts` + `bookings`. Dòng mới của một đơn chỉ được ghi khi đang giữ khoá X dòng đơn, nên "dòng mới nhất" đọc sau khoá là chính xác.
- Email theo **phương án 2**: hẹn giờ chỉ là lời nhắc kiểm tra; quyết định gửi đọc từ DB nên gộp được nhiều lần dời, bỏ qua lần đã hoàn tác, và không gửi trùng kể cả khi nhiều tiến trình. Ranh giới "đã gửi thư chưa" lưu bằng cột `booking_moves.notified_at` (đánh dấu nguyên tử bằng một câu UPDATE), không đoán theo khoảng cách thời gian giữa các dòng (cách đoán đó sai khi hai lần dời cách nhau 30–45 giây). Hẹn giờ trong bộ nhớ gộp theo đơn và giới hạn theo Quản lý (60 hẹn đang chờ). 45 giây = 30 giây hạn hoàn tác + 15 giây cho transaction hoàn tác cuối kịp commit.

## Hệ quả
- Dễ hơn: hoàn tác đúng khi chạy nhiều tiến trình; lịch sử dời đầy đủ cho khiếu nại; "Đơn của tôi" hiện được "trước: …"; bước 23 (`ux-power`) có mẫu hoàn tác "đọc từ DB dưới khoá" để làm theo.
- Khó hơn: thêm 1 bảng, 1 enum, 1 migration; chi tiết đơn, lịch tuần, "Đơn của tôi" mỗi chỗ thêm 1 câu đọc `booking_moves`; "Buổi k/n" của buổi đã dời phải tính theo ngày gốc.
- Giới hạn chấp nhận: API khởi động lại trong 45 giây sau lần dời thì mất thư đổi lịch (cùng rủi ro ADR-0014). Rate limit dời đơn vẫn trong bộ nhớ từng tiến trình như các limiter khác.
- Bất biến cần giữ: **ứng dụng không bao giờ xoá đơn**; khoá ngoại `booking_moves.booking_id → bookings` là `ON DELETE RESTRICT` để lịch sử không bị xoá theo đơn (đã cân nhắc `CASCADE` để dọn dữ liệu test dễ hơn và bỏ: dọn test / seed xoá `booking_moves` trước, xem `api/prisma/seedCleanup.ts`). **Không** thêm khoá ngoại từ `booking_moves` tới `users` / `courts` (test kiểm `information_schema`). Khi làm outbox, `notifyAfter` thành dòng outbox có `send_after`, chỗ gọi không đổi.
