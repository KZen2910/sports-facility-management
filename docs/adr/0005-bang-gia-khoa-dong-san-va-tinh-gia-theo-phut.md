# ADR-0005: Bảng giá – ghi dưới khoá dòng sân, thay thế cả ngày, tính giá theo phút qua nhiều khung

- **Ngày:** 2026-11-09
- **Trạng thái:** Chấp nhận (2026-11-09, duyệt cùng `docs/features/pricing/design.md`)

## Bối cảnh
Bảng `price_rules` lưu các khung giá `[start_time, end_time)` theo sân con và ngày trong tuần (giờ Việt Nam, ADR-0004). Bước 3 cho Quản lý sửa khung giá; bước 5, 7 tính giá đơn từ bảng này. Cần quyết định:

1. Làm sao để **hai lần ghi bảng giá cùng lúc** (2 tab, 2 Quản lý, bấm "Lưu" hai lần) không tạo khung chồng nhau. MySQL không có ràng buộc "khoảng không chồng nhau"; kiểu "đọc – kiểm tra – ghi" không khoá thì cả hai đều thấy hợp lệ. Ngày đang trống thì cũng không có dòng `price_rules` nào để khoá (`DELETE` trên khoảng trống chỉ lấy gap lock, hai bên cùng `INSERT` sẽ deadlock).
2. Đơn đặt sân đọc giá **cùng lúc** Quản lý đổi giá thì đơn nhận giá nào.
3. Đơn kéo qua nhiều khung giá (16:00–18:00 qua mốc 17:00) tính thế nào; code hiện tại lấy giá của khung chứa giờ bắt đầu (TODO trong `booking.service.ts`).

## Các phương án
**Khoá khi ghi bảng giá**
1. **Khoá dòng `courts` của sân bằng `SELECT ... FOR UPDATE`** trước mọi lệnh ghi `price_rules` của sân đó: dòng cha luôn tồn tại; dùng lại đúng khoá mà đặt sân đã giữ (ADR-0001), nên ghi giá và đặt sân cùng sân tự xếp hàng. Nhược: trong lúc lưu giá (vài ms), đơn đặt cùng sân phải chờ.
2. **Khoá lạc quan** (cột `version` trên sân / ngày, trả 409 khi lệch): báo được "người khác vừa sửa", nhưng phải thêm cột, thêm luồng xử lý 409 ở giao diện; requirements Q10 chọn "lần lưu sau ghi đè".
3. **`SERIALIZABLE`** cho transaction: đúng nhưng dễ deadlock, khó giải thích, khác cách làm của cả dự án.
4. **Bảng khoá riêng / advisory lock (`GET_LOCK`)**: thêm khái niệm mới, không gắn với transaction của Prisma.

**Cách ghi**
- **Thay thế cả ngày** (xoá khung cũ của ngày rồi tạo lại danh sách mới, trong một transaction) thay cho CRUD từng khung: kiểm tra chồng nhau trên toàn bộ danh sách mới một lần, đổi mốc ở hai khung kề nhau không bị lỗi ở bước trung gian (BR-12).

**Tính giá**
1. **Theo phút qua từng khung**: tổng = Σ (phút trùng × giá/giờ) ÷ 60, làm tròn một lần ở tổng; thiếu phút nào → `NO_PRICE_RULE`.
2. Giá của khung chứa giờ bắt đầu (hiện tại): đơn giản nhưng sai với khách hoặc sân.
3. Tách theo từng giờ tròn: sai với lưới 30 phút.

## Quyết định
- **Khoá:** phương án 1. Quy tắc bất biến: *mọi lệnh ghi `price_rules` phải nằm trong transaction đã khoá dòng `courts` của (các) sân bị ghi bằng `FOR UPDATE`*; cụm sân khoá `FOR SHARE` để giờ mở cửa không đổi giữa lúc kiểm tra và lúc ghi. Sao chép sang nhiều sân khoá các dòng `courts` theo thứ tự `id` tăng dần trong một câu riêng để không deadlock.
- **Không chấp nhận deadlock** (cập nhật 2026-11-09, Q-QA-06; chi tiết design 2.12):
  - Thứ tự khoá chung cho mọi transaction: `courts` (id tăng dần) trước, `venues` / `sports` `FOR SHARE` (id tăng dần) sau. Không đường nào giữ `venues` / `sports` rồi xin `courts`.
  - Xoá `price_rules` **theo khoá chính** (đọc `id` sau câu khoá rồi `DELETE ... WHERE id IN (...)`), không xoá theo `(court_id, day_of_week)`: xoá theo index không duy nhất lấy gap lock lan sang khe của **sân khác**, hai sân chưa có khung cùng `INSERT` vào một khe sẽ deadlock dù đã khoá dòng `courts`.
  - Lưới an toàn: các route ghi bảng giá chạy trong `withDeadlockRetry` – gặp 1213 (P2034) thì chạy lại cả transaction, tối đa 3 lần, chờ ngẫu nhiên 20–80 ms; hết lượt → 503 `SERVER_BUSY`. Retry không thay cho thứ tự khoá: test song song kỳ vọng 0 lần thử lại.
- **Thời gian chờ khoá và giữ khoá** (cập nhật 2026-11-09 sau code review / review bảo mật; chi tiết design 2.12 (4)):
  - Mọi kết nối của app đặt `innodb_lock_wait_timeout = 5` giây; mọi transaction có khoá dòng (ghi bảng giá, đặt sân, sửa sân con, sửa cụm) dùng `timeout` 10 giây (nâng lên 12 giây ở recurring-booking vì đặt sân chờ 2 khoá – ADR-0010), `maxWait` 2 giây. Chờ khoá quá lâu thì MySQL huỷ câu đang chờ (1205) trước khi Prisma cắt transaction (P2028), kết nối về pool ngay.
  - 1205 và P2028 → 503 `SERVER_BUSY`, không thử lại tự động (kể cả đặt sân).
  - Lệnh ghi lớn giữ khoá càng ngắn càng tốt: copy-courts đọc nguồn và dựng dữ liệu ghi trước transaction (sau khoá đọc lại, đổi thì dùng bản sau khoá), ghi bằng `INSERT` nhiều dòng có tham số chia lô 2.000 dòng. Ngưỡng: sao chép tối đa (16.800 dòng) dưới một nửa thời gian chờ khoá (2,5 giây), có test.
- **Ghi:** thay thế cả ngày (hoặc cả 7 ngày khi sao chép sang sân khác), tất cả hoặc không.
- **Đặt sân:** không khoá thêm gì. Đặt sân đã giữ `FOR UPDATE OF c`; đọc `price_rules` **sau** câu khoá trong cùng transaction. InnoDB (REPEATABLE READ) chỉ tạo snapshot ở lần đọc thường đầu tiên, tức là sau khi đã có khoá, nên đơn luôn thấy bảng giá đã commit mới nhất. Điều kiện: câu khoá phải là câu đầu tiên của transaction đặt sân (ghi chú trong code).
- **Tính giá:** phương án 1, viết thành hàm thuần (không đụng DB) có unit test; ngày tính giá là ngày của giờ bắt đầu theo giờ Việt Nam; không tách đơn qua nửa đêm (đơn vượt `24:00` sẽ thiếu phút được phủ → `NO_PRICE_RULE`).

## Hệ quả
- Không cần migration; không cần cột `version`. Hai Quản lý lưu cùng ngày: lần sau ghi đè, không bao giờ ra khung chồng nhau.
- Đơn tạo trước khi lưu giá commit → giá cũ; sau → giá mới. Đơn đã tạo giữ `total_price` (BR-08).
- Thêm đường ghi `price_rules` mới về sau (import, API khác) phải theo cùng quy tắc khoá, cùng thứ tự khoá và xoá theo khoá chính; seed là ngoại lệ (chạy một mình).
- Có thêm helper dùng chung `withDeadlockRetry` / `isDeadlock`; bước sau muốn áp cho đặt sân thì quyết định riêng ở bước đó.
- Thêm đường ghi lớn mới (import bảng giá, sinh đơn định kỳ nhiều tuần) phải giữ khoá dưới `LOCK_WAIT_TIMEOUT_SECONDS`, nếu không các đơn đặt cùng sân sẽ nhận 503. Đổi `LOCK_WAIT_TIMEOUT_SECONDS` thì giữ `timeout` của transaction lớn hơn nó.
- Bước 4 (hiển thị khoảng "không nhận đặt"), bước 5, bước 7 (từng buổi định kỳ) dùng lại cùng hàm tính giá và hàm tìm khoảng trống.
