# ADR-0014: Email gửi sau commit trong tiến trình, không dùng outbox (bản 1)

- **Ngày:** 2026-11-25
- **Trạng thái:** Chấp nhận (2026-11-25, duyệt cùng design `email`)

## Bối cảnh
Bước 12 gửi email khi đặt sân, đặt chuỗi, huỷ (khách / Quản lý / ngừng khách kèm huỷ). Yêu cầu (`docs/features/email/requirements.md` BR-03, BR-04):
- chỉ gửi sau khi ghi DB đã commit;
- không giữ khoá `courts FOR UPDATE` khi chờ SMTP;
- response không chờ email;
- lỗi SMTP không làm hỏng đặt / huỷ;
- thử lại 2 lần.

Bốn đường ghi đơn đã được thiết kế kỹ về khoá: ADR-0001, 0007, 0010 (transaction có khoá), ADR-0009 (huỷ bằng một câu `UPDATE` autocommit), ADR-0012 (thứ tự khoá khi ngừng khách). Bản 1 chạy một tiến trình API.

## Các phương án
1. **Gửi sau commit trong tiến trình**: service gọi `notify(event)` (đồng bộ, không await) sau khi transaction trả về. Hàng đợi trong bộ nhớ đọc lại dữ liệu, gửi qua Nodemailer với timeout 10 giây, thử lại sau 30 giây, rồi sau 2 phút.
   - Ưu: không đụng transaction / khoá, không migration, ít code, test dễ (transport giả, fake timers).
   - Nhược: mất email khi tiến trình khởi động lại / sập lúc còn việc chờ; hiếm khi trùng (timeout nhưng máy chủ đã nhận – xem "Cập nhật 2026-11-26"); hạn mức chống lạm dụng chỉ đếm trong một tiến trình.
2. **Transactional outbox**: ghi dòng `email_outbox` trong cùng transaction với đơn; vòng nền quét, gửi, đánh dấu `SENT` / `FAILED`.
   - Ưu: không mất email, có lịch sử gửi (Q4), chạy được nhiều tiến trình.
   - Nhược: thêm câu ghi vào transaction đang giữ khoá sân; huỷ phải đổi từ một câu autocommit thành transaction (sửa ADR-0009); phải xét lại thứ tự khoá ADR-0012; cần migration, vòng quét, dọn dữ liệu, test đồng thời của vòng quét. Tốn khoảng gấp đôi công sức.

## Quyết định
Chọn **phương án 1** cho bản 1. Email ở đây là thông báo, không phải chứng từ: trạng thái thật luôn xem được ở `/account/bookings`. Không đáng sửa lại các đường ghi đã có test chống đặt trùng để đổi lấy việc không mất email khi khởi động lại.

Các quy tắc đi kèm:
- `notify` chỉ được gọi **ngoài** callback `prisma.$transaction` và **sau** `withDeadlockRetry`, trên nhánh thành công. Không bao giờ gọi trong transaction.
- `notify` không ném lỗi; mọi promise nền có `.catch`, để một unhandled rejection không làm sập API.
- Hàng đợi tối đa 500 việc; timer thử lại dùng `unref()`.
- Hết timeout 10 giây phía mình thì **không thử lại** (tối đa 1 lần – xem "Cập nhật 2026-11-26").
- Chữ ký `notify(event)` là ranh giới ổn định: nâng lên outbox chỉ thay phần ruột (ghi bảng thay vì đưa vào hàng đợi bộ nhớ) và chuyển chỗ gọi vào trong transaction.

## Hệ quả
- Dễ hơn: không đổi DB, không đổi response, các test đồng thời cũ giữ nguyên.
- Khó hơn / giới hạn: không có "đã gửi email lúc …" cho Quản lý; deploy lại có thể mất email đang chờ thử lại; chạy nhiều tiến trình thì hạn mức 20 email / 24 giờ đếm riêng từng tiến trình.
- Việc về sau: làm outbox khi làm thanh toán VNPay (bản 2: giữ chỗ 10 phút, cần sự kiện đáng tin cậy) hoặc khi chạy nhiều tiến trình API; khi đó viết ADR mới thay thế ADR này.

## Cập nhật 2026-11-26 – timeout không rõ kết quả thì không gửi lại (BUG-01, review L-2)
QA tái hiện: lần gửi đầu chậm hơn timeout 10 giây của mình nhưng vẫn giao được; `Promise.race` không huỷ được lần gửi đó, 30 giây sau lần thử lại gửi thêm một thư (cùng `Message-ID`, nhiều hộp thư không gộp) → khách nhận 2 thư.

Quyết định (chủ dự án đồng ý):
- Timeout từng giai đoạn của Nodemailer đặt **5 / 5 / 8 giây** (kết nối / chào / socket), nhỏ hơn timeout tổng 10 giây. Ca thường (SMTP tắt, treo khi kết nối) do Nodemailer tự báo `ETIMEDOUT` / `ECONNECTION` – lúc đó thư chắc chắn chưa được nhận, **vẫn thử lại** như cũ.
- Timeout tổng phía mình (`ETIMEOUT_LOCAL`) chỉ còn là lưới an toàn. Khi nó xảy ra thì kết quả **không rõ** → **không thử lại**, log `result=failed attempts=n error=ETIMEOUT_LOCAL reason=timeout_unknown`. Đảm bảo thành "**tối đa 1 lần**" (at-most-once) cho đúng cam kết BR-01 "tối đa 1 email / thao tác"; đổi lại có thể mất thư trong ca hiếm này – cùng loại rủi ro đã chấp nhận (email là thông báo, trạng thái thật ở `/account/bookings`).
- Còn một khe nhỏ không loại được: socket timeout của Nodemailer xảy ra **sau** khi máy chủ đã nhận hết dữ liệu nhưng trước khi trả `250`. Khe này chỉ đóng hẳn khi có outbox + khử trùng ở phía nhận, nằm trong phạm vi nâng cấp đã ghi ở trên.
