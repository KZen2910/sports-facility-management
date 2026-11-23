# ADR-0012: Trạng thái tài khoản `is_active`, thu hồi phiên khi ngừng, thứ tự khoá khi ngừng khách kèm huỷ đơn

- **Ngày:** 2026-11-24
- **Trạng thái:** Chấp nhận (2026-11-24, duyệt cùng `docs/features/people/design.md`)

## Bối cảnh
Bước 10 (`people`) cho Quản lý ngừng hoạt động tài khoản Nhân viên đã nghỉ và Khách lạm dụng (giữ sân hàng loạt – C-1 bước 7), mở lại được, không xoá (ADR-0003). Yêu cầu: phiên đang mở chết ở request kế tiếp; đăng nhập đúng mật khẩu báo "đã bị ngừng"; tuỳ chọn huỷ mọi đơn sắp tới **cùng lúc** với khoá tài khoản (requirements BR-06..BR-08, BR-14). Ràng buộc có sẵn: JWT trong cookie, `requireAuth` đọc `users` mỗi request (ADR-0002, ADR-0008); thứ tự khoá toàn hệ thống `courts → venues / sports → users → bookings` (ADR-0007, ADR-0009, ADR-0010); đặt sân khoá `courts` trước rồi `users`. Quyết định này ảnh hưởng đăng nhập, mọi route cần đăng nhập và mọi đường tạo đơn.

## Các phương án
**Cột trạng thái**
1. **`users.is_active BOOLEAN`**: cùng mẫu `venues` / `courts` / `sports`; câu ghi có điều kiện rõ (`AND is_active = true`). Không biết ngừng lúc nào.
2. **`users.deactivated_at DATETIME NULL`**: có ngày ngừng. Điều kiện `IS NULL` kém rõ hơn, lệch mẫu ADR-0003; yêu cầu không cần ngày (nhật ký thao tác ngoài phạm vi).

**Thu hồi phiên**
1. **Chỉ kiểm `is_active` ở `requireAuth`**: phiên sống lại ngay khi mở lại tài khoản – trái AC-07.3 (phiên cũ vẫn hỏng).
2. **Tăng `token_version` trong cùng câu ngừng hoạt động** (ADR-0008): phiên cũ hỏng vĩnh viễn, không thêm câu SQL.
3. **Cả hai**: như 2, cộng `requireAuth` đọc thêm cột `is_active` trong cùng câu (phòng thủ chiều sâu nếu sau này có đường ghi quên tăng `tv`).

**Khách đang đặt sân lúc bị ngừng** (request đã qua `requireAuth`)
1. Bỏ qua khe: có thể sinh đơn mới **sau** khi tài khoản đã ngừng và đơn sắp tới đã bị huỷ – mất ý nghĩa "dọn giữ chỗ ảo".
2. **Câu khoá `users` của đặt sân / đặt chuỗi đọc thêm `is_active`** (đọc có khoá thấy bản mới nhất): không thêm câu, không thêm khoá.

**Ngừng khách + huỷ đơn sắp tới**
1. Hai request riêng (ngừng rồi huỷ hàng loạt): không nguyên tử, trái BR-14.
2. **Một transaction: `UPDATE users … is_active = false, token_version + 1` (khoá X dòng khách) → đọc thường id đơn sắp tới → `UPDATE bookings … WHERE id IN (…)` theo khoá chính.**
3. Như 2 nhưng `UPDATE bookings WHERE user_id = ? AND …`: một câu ít hơn, nhưng quét index phụ ở REPEATABLE READ lấy next-key / gap lock, có thể chặn `INSERT` đơn của khách khác kề trong index.
4. Khoá thêm `courts` của từng đơn trước khi huỷ: không cần (huỷ chỉ giải phóng – ADR-0009) và phải khoá `courts` **trước** `users` mới đúng thứ tự → phức tạp, nhiều khoá.

## Quyết định
- **Cột:** phương án 1 – `users.is_active BOOLEAN NOT NULL DEFAULT true`. Chỉ `STAFF`, `CUSTOMER` đổi được (điều kiện `role` nằm trong câu ghi; `ADMIN` → 404).
- **Thu hồi phiên:** phương án 3. Ngừng: `UPDATE users SET is_active = false, token_version = token_version + 1 WHERE id = ? AND role = ? AND is_active = true`; mở lại: `SET is_active = true … AND is_active = false` (không tăng `tv`, không đổi mật khẩu). 0 dòng → phân loại 404 / 409 `ACCOUNT_STATUS_CHANGED`. `requireAuth` vẫn **một** câu, thêm cột `is_active` → `false` là 401 `SESSION_EXPIRED`. Đăng nhập: bcrypt luôn chạy; sai mật khẩu → 401 chung; đúng mật khẩu + ngừng → 403 `ACCOUNT_DISABLED`, không cấp phiên.
- **Khe đặt sân:** phương án 2 – câu khoá khách thành `SELECT id, is_active FROM users WHERE id = ? FOR UPDATE`; thiếu dòng hoặc `is_active = false` → 401 `SESSION_EXPIRED` (cùng nhánh T-4). Mọi đường tạo đơn về sau (đặt hộ, giữ chỗ VNPay) dùng chung hàm `lockActiveCustomer`.
- **Ngừng + huỷ:** phương án 2, bọc `withDeadlockRetry`. Thứ tự khoá `users → bookings` là đoạn con đúng chiều của thứ tự toàn hệ thống (bỏ qua `courts`, không bao giờ xin `courts` sau `users`). Vì sao đủ:
  - Đặt sân của khách đang giữ `users` → câu ngừng chờ nó commit; câu đọc id đơn chạy **sau** khoá `users` (snapshot InnoDB tạo ở câu đọc thường đầu tiên) nên thấy đơn vừa tạo và huỷ luôn.
  - Đặt sân tới câu khoá `users` sau khi ngừng commit → thấy `is_active = false` → rollback. Không đơn nào của khách được tạo sau thời điểm ngừng.
  - `UPDATE bookings SET status …` không chạm index của khoá ngoại nào (`court_id` có index riêng, `user_id` dùng `(user_id, start_at)` không chứa `status`, `cancelled_by_id` không khoá ngoại) → không xin khoá S `courts` / `users`. Huỷ của khách, check-in, huỷ hộ chỉ giữ một khoá dòng `bookings` → không vòng chờ.
- **Bất biến phải giữ:** không thêm `status` (hay cột đổi khi huỷ / check-in) vào index có cột đầu là cột khoá ngoại của `bookings`.

## Hệ quả
- Một migration (cột + index danh sách); `requireAuth` không thêm câu SQL.
- Sửa `auth.service.login`, `middlewares/auth.ts`, câu khoá khách ở `booking.service.ts` và `recurring.service.ts`; thêm test: phiên cũ 401 sau ngừng, phiên cũ vẫn 401 sau mở lại, đăng nhập 403 chỉ khi đúng mật khẩu (và bị đếm vào giới hạn đăng nhập sai), đặt sân bị chặn khi khoá giữa chừng, `Promise.all` đặt sân + ngừng có huỷ không deadlock.
- Nhân viên bị ngừng khi request check-in đã qua `requireAuth` vẫn có thể check-in xong (khe vài ms, coi như xảy ra trước – cùng lập luận ADR-0011).
- Bước 11 (giao việc) phải lọc nhân viên `is_active = true` khi giao mới; việc đang giao cho người bị ngừng hiện nhãn, Quản lý giao lại.
- Sau này cần "ai ngừng, lúc nào": thêm bảng nhật ký, không đổi cột `is_active`.
