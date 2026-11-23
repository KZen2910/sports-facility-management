# ADR-0011: Phân quyền nhân viên theo cụm sân

- **Ngày:** 2026-11-19
- **Trạng thái:** Chấp nhận (2026-11-19, duyệt cùng `docs/features/staff-schedule/design.md`)

## Bối cảnh
Bước 8 cho nhân viên xem lịch hôm nay và check-in, nhưng chỉ ở cụm sân được gán (`staff_venues`). Bước 10 (gán nhân viên) và bước 11 (công việc theo sân) cũng cần cùng quy tắc. Quản lý có thể gỡ nhân viên khỏi cụm bất cứ lúc nào, nên quyền phải có hiệu lực ngay. Thay đổi trạng thái đơn đã theo ADR-0009: một câu `UPDATE` có điều kiện, chỉ giữ một khoá dòng `bookings`, thứ tự khoá toàn hệ thống `courts → venues / sports → users → bookings`.

## Các phương án
1. **Đưa quyền vào token / phiên** (danh sách cụm trong JWT): không cần đọc DB. Nhược: gỡ cụm không có hiệu lực tới khi token hết hạn; token phình.
2. **Đọc `staff_venues` mỗi request ở service; với câu ghi, đặt điều kiện cụm bằng JOIN / subquery ngay trong `UPDATE`**: nguyên tử tuyệt đối. Nhược: ở REPEATABLE READ, InnoDB đọc bảng phụ trong `UPDATE … JOIN` / `WHERE … IN (SELECT …)` bằng khoá S next-key → giữ `bookings` (X) rồi xin `courts` / `staff_venues` (S), ngược thứ tự khoá; check-in phải chờ mọi transaction đặt sân đang khoá sân, và chặn Quản lý thêm sân con / gỡ nhân viên.
3. **Đọc `staff_venues` mỗi request ở service bằng câu đọc thường (không khoá); câu ghi chỉ lọc cột của chính bảng được ghi theo khoá chính** (kèm giá trị bất biến vừa đọc, ví dụ `court_id`): không đảo thứ tự khoá, không chờ khoá sân. Nhược: khe vài ms giữa đọc quyền và ghi.

## Quyết định
Chọn **phương án 3**.

- Vai trò kiểm ở middleware (`requireRole(STAFF, ADMIN)`); **cụm được gán kiểm ở service, đọc DB mỗi request**, không cache, không tin tham số của web.
- `ADMIN` thấy mọi cụm; `STAFF` chỉ cụm có dòng `staff_venues (user_id, venue_id)`. Điều kiện dựng ở một chỗ (`venueScopeWhere(user)` trong `modules/staff/staff.scope.ts`) và dùng lại.
- Cụm / đối tượng ngoài phạm vi trả **404 giống không tồn tại** (cùng body), như "khách chỉ xem đơn của mình".
- Câu đọc dữ liệu có thể chứa điều kiện quyền ngay trong `WHERE` (đọc thường, không khoá). Câu ghi **không** JOIN / subquery bảng quyền hay bảng cha; chỉ lọc theo khoá chính + điều kiện trạng thái + giá trị bất biến đã đọc.
- Khe giữa đọc quyền và ghi được chấp nhận: thao tác commit trong khe được coi như xảy ra trước khi gỡ quyền; mọi request bắt đầu sau khi gỡ quyền commit đều bị từ chối. Điều này đúng vì quan hệ đơn → sân → cụm là bất biến (`bookings.court_id` không đổi, sân con không chuyển cụm).
- Cột ghi lại người thao tác (`checked_in_by_id`, sau này tương tự) là `INT` thường, **không khoá ngoại** tới `users` (ADR-0009).

## Hệ quả
- Gỡ cụm có hiệu lực ngay ở request kế tiếp; không cần thu hồi token.
- Mỗi request của nhân viên tốn thêm một lần tra `staff_venues` theo khoá chính `(user_id, venue_id)` – rẻ, thường gộp luôn vào câu đọc dữ liệu.
- Test đồng thời phải có ca tất định "giữ khoá dòng `courts` / `users` / `staff_venues` thì check-in vẫn chạy ngay" và log query "một `UPDATE` không subquery".
- Bước 10 (gán / gỡ nhân viên) chỉ cần `INSERT` / `DELETE staff_venues`, không phải chờ thao tác của nhân viên. Bước 11 (công việc) áp cùng `venueScopeWhere` cho việc gắn sân / đơn.
- Nếu sau này cần nguyên tử tuyệt đối (ví dụ quyền liên quan tiền), dùng transaction khoá theo đúng thứ tự `staff_venues` trước rồi mới `bookings`, ghi ADR mới.
