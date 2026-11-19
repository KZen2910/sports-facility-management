# ADR-0010: Đặt định kỳ – tất cả hoặc không, trần riêng 3 chuỗi, giới hạn 10 đơn chỉ đếm đơn lẻ, huỷ chuỗi theo khoá chính

- **Ngày:** 2026-11-15
- **Trạng thái:** Chấp nhận (2026-11-15, duyệt cùng `docs/features/recurring-booking/design.md`); cập nhật 2026-11-19 (C-1 phương án B, index có `status`, `MAX_STORED_BOOKING_MINUTES`, timeout 12 giây – mục cuối)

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
- Không đổi schema ở bước BE ban đầu; sau review có migration index (mục cập nhật cuối).
- `POST /api/bookings` đổi cách đếm 10 đơn (thêm `recurring_id IS NULL`); test bước 5 (TC-032) phải sửa.
- Tối đa 10 + 3 × 12 = 46 buổi sắp tới / khách – chấp nhận ở bản 1.
- Đặt hộ (bước 9) nếu cho đặt chuỗi thay khách: khoá `users` của khách được đặt hộ, cùng thứ tự khoá.
- Sau này muốn "bỏ tick tuần trùng" ở xem trước: vẫn giữ tất cả hoặc không trên danh sách buổi khách gửi lên (thêm trường danh sách tuần), không đổi khung transaction.
- Nếu có giá / lịch nghỉ theo ngày, phải tính giá và kiểm giờ mở cửa từng buổi (đã để chỗ trong thiết kế).

## Cập nhật 2026-11-19 – sau review bảo mật (C-1, TB-2) và review code

### Bối cảnh mới: giữ sân bằng nhiều tài khoản và vòng "đặt rồi huỷ" (C-1)
Trần 3 chuỗi chỉ tính theo **một** tài khoản. Đăng ký tự do (email không cần xác minh), nên một người có thể:
- dùng vài tài khoản, mỗi tài khoản 3 chuỗi × 12 tuần, giữ kín giờ cao điểm của **một** cụm suốt 3 tháng;
- với một tài khoản, đặt chuỗi rồi huỷ trước 24 giờ, đặt lại liên tục: sân lúc trống lúc kín, khách thật không đặt được và chuỗi đã huỷ không tính vào trần 3.

Phương án:
- **A.** Giữ nguyên (chỉ trần 3 chuỗi / tài khoản): không chặn được cả hai kịch bản.
- **B.** Thêm **1 chuỗi đang hoạt động / khách / cụm sân** và **5 chuỗi tạo / khách / 24 giờ (gồm chuỗi đã huỷ)**: rẻ (2 câu đếm có index, trong transaction đã có), khách thật hầu như không chạm tới (một đội thường chơi cố định ở một cụm). Một tài khoản chỉ còn giữ được 1 chuỗi ở một cụm; vòng "đặt rồi huỷ" bị chặn sau 5 lần / ngày.
- **C.** Xác minh số điện thoại / đặt cọc khi đặt chuỗi: chặn được nhiều tài khoản, nhưng cần SMS hoặc cổng thanh toán – ngoài bản 1.

### Quyết định (chủ dự án chọn B, 2026-11-19)
- 422 `RECURRING_VENUE_LIMIT_REACHED` "Bạn đã có một chuỗi định kỳ đang hoạt động ở cụm sân này, hãy huỷ chuỗi đó trước khi đặt thêm" – "đang hoạt động" cùng định nghĩa với trần 3 chuỗi (còn ≥ 1 buổi giữ chỗ có `end_at > now`).
- 422 `RECURRING_DAILY_LIMIT_REACHED` "Bạn đã tạo 5 chuỗi định kỳ trong 24 giờ qua, vui lòng thử lại sau" – đếm `recurring_bookings.created_at > now − 24 giờ`, **kể cả chuỗi đã huỷ**; `created_at` do service ghi bằng `now` của request. Chọn **422 chứ không 429**: là luật nghiệp vụ suy ra từ dữ liệu đã lưu, kiểm trong transaction và rollback như hai giới hạn còn lại; 429 `TOO_MANY_REQUESTS` để dành cho limiter đếm request (web hiểu là "thử lại sau ít phút").
- Vẫn giữ trần **3 chuỗi đang hoạt động** toàn tài khoản.
- **Thứ tự đầy đủ trong transaction đặt chuỗi:** câu 1 khoá sân (`FOR UPDATE OF c FOR SHARE OF v, s`, đọc thêm `venueId`) → 5 không có sân → 6 ngừng → 7 ngoài giờ mở cửa → câu 2 khoá `users` → **8** tìm trùng (câu đọc thường đầu tiên; `ALREADY_BOOKED` / `BOOKING_CONFLICT`) → **8b** ≥ 3 chuỗi đang hoạt động → **8c** ≥ 1 chuỗi đang hoạt động cùng cụm → **8d** ≥ 5 chuỗi tạo trong 24 giờ → 9 thiếu giá → 10 `expectedTotal` → `INSERT`. Mọi giới hạn đếm **sau khoá `users`** (chính xác khi cùng khách gửi song song nhiều chuỗi ở nhiều sân / cụm) và **sau kiểm trùng** (request gửi lại nhận `ALREADY_BOOKED`).
- Index `recurring_bookings(user_id, created_at)` (migration `20261119083031_…`), thay luôn index ngầm của khoá ngoại `user_id`.

### Phần còn lại (chấp nhận ở bản 1)
- N tài khoản vẫn giữ được N chuỗi ở cùng một cụm. Chờ **bước 9** (Quản lý xem đơn, huỷ hộ khách – dọn chuỗi giữ chỗ ảo, có thể khoá tài khoản) và **bản 2 thanh toán** (VNPay giữ chỗ 10 phút / đặt cọc – chuỗi không trả tiền tự hết hạn). Khi làm bước 9, huỷ hộ theo đúng ADR-0009 (một câu `UPDATE` có điều kiện) và không xin khoá `courts` sau khi đã khoá dòng `bookings`.
- Bản demo công khai: ai cũng đăng nhập được tài khoản demo → chạy lại seed theo lịch (checklist deploy, `docs/features/auth/design.md` 2.12, TB-1).

### Index tìm trùng có `status` (TB-2)
- `bookings(court_id, start_at, end_at, status)` thay `(court_id, start_at, end_at)`: lọc đơn huỷ ngay trên index (`Using index condition`). Đặt một lần dùng chung `findHoldingInRange` (cận dưới thừa) để vẫn `range` trên index này.
- Thêm index **riêng** `bookings(court_id)`, tạo **trước** index có `status`: InnoDB gắn khoá ngoại vào index đầu tiên có cột đầu `court_id`; nếu đó là index có `status` thì mọi `UPDATE status` (huỷ, check-in) phải kiểm khoá ngoại và xin khoá S dòng `courts` – huỷ chờ khoá sân, đảo thứ tự khoá `courts → users → bookings` của quyết định trên. Test tất định TC-086 bắt được lỗi này.

### Bất biến độ dài đơn (review Nên sửa 1)
- `MAX_STORED_BOOKING_MINUTES = 240` (độ dài tối đa của đơn **đã lưu**) tách khỏi `MAX_DURATION_MINUTES` (luật nhận đơn mới). Cận dưới thừa của câu tìm trùng và tab "Sắp tới" dùng hằng số đầu. Hằng số này **chỉ được tăng** (đơn cũ vẫn trong DB); muốn cho đặt dài hơn 240 phút thì tăng nó trước. Test `MAX_STORED_BOOKING_MINUTES >= MAX_DURATION_MINUTES`.

### Timeout transaction
- `LOCKING_TX_OPTIONS.timeout` 10 → 12 giây: đặt sân / đặt chuỗi có thể chờ khoá `courts` rồi khoá `users`, mỗi lần tối đa 5 giây (`innodb_lock_wait_timeout`); 12 giây giữ "MySQL trả 1205 trước khi Prisma cắt P2028" (ADR-0005).
