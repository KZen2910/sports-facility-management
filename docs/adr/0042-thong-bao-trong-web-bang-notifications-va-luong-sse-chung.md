# ADR-0042: Thông báo trong web – bảng `notifications`, tạo sau bước quyết định chung với email, đẩy qua luồng SSE có sẵn

- **Ngày:** 2026-12-23
- **Trạng thái:** Đề xuất (chờ duyệt cùng `docs/features/notification-center/design.md`)
- **Liên quan:** ADR-0011 (phạm vi Nhân viên theo `staff_venues`), ADR-0013 (bất biến bảng `tasks`), ADR-0014 (email phát sau commit trong tiến trình), ADR-0017 (SSE + hub trong tiến trình), ADR-0021 / ADR-0022 (dời, huỷ có hoàn tác, email gửi trễ theo trạng thái cuối)

## Bối cảnh
Chức năng `notification-center` thêm nút chuông cho cả 3 vai trò. Thông báo được tạo khi có đặt, huỷ, dời đơn và khi giao việc, tới người đang mở web trong ≤ 5 giây. Có các ràng buộc sau:

- **Đúng hoàn tác:** huỷ hộ và dời có hoàn tác. Thông báo chỉ được tạo theo **trạng thái cuối**, giống email gửi trễ. Email hiện quyết định gửi hay bỏ bằng cách giành quyền cột `notified_at` (`booking_status_events`, `booking_moves`). Cột này chỉ giành được **một lần**.
- **Phạm vi theo cụm có hiệu lực ngay** (ADR-0011): Nhân viên bị gỡ cụm thì không còn thấy thông báo của cụm đó.
- **Một tiến trình, không Redis.** Dự án đã có hub SSE (ADR-0017) và một luồng phiên `GET /api/chat/stream` dùng chung trong mỗi tab. Không dùng Socket.io.
- **Ngân sách JS trang công khai** (ADR-0016): người chưa đăng nhập không được tải thêm gì.

## Các phương án

**Lưu trữ**
1. **Bảng `notifications`, mỗi người nhận một dòng, nội dung dựng sẵn (ảnh chụp).** Đếm chưa đọc và phân trang theo con trỏ rất đơn giản. Nhược điểm: một sự kiện tạo nhiều dòng. Số dòng nhỏ: Quản lý + Nhân viên cụm + 1 khách.
2. **Bảng sự kiện + bảng "đã đọc" theo người.** Ít dòng hơn. Nhược điểm: đếm chưa đọc phải nối bảng, và người nhận phải tính lại lúc đọc (vai trò, cụm), nên câu đọc phức tạp hơn nhiều.
3. **Không lưu, chỉ đẩy SSE.** Nhược điểm: không đạt BR-07 (xem lại, 30 ngày) và người đang offline sẽ mất thông báo.

**Thời điểm tạo cho sự kiện đơn**
- **A. Kênh trong web dùng chung bước quyết định của email:** dispatcher nạp DB và giành quyền `notified_at` **một lần**, rồi tách sang hai kênh. Không thêm cột, email và thông báo luôn khớp nhau. Nhược điểm: phải sửa dispatcher (bỏ thoát sớm khi email tắt, loader trả thêm `context`).
- **B. Hàng đợi riêng cho kênh trong web, tự quyết định:** hai kênh độc lập. Nhược điểm: cần thêm cột `inapp_notified_at` ở hai bảng lịch sử, và cách gom nhóm lần dời (dựa trên `notified_at`) sẽ đua với email.

**Real-time**
- **X. Thêm sự kiện `notification` vào luồng phiên có sẵn `/api/chat/stream`.** Mỗi tab vẫn chỉ có một EventSource, dùng lại trần luồng, heartbeat, xoay luồng, đóng luồng khi hết phiên. Nhược điểm: tên đường dẫn mang chữ "chat", và khách đăng nhập sẽ luôn mở luồng.
- **Y. Luồng thứ hai `/api/notifications/stream` trên cùng hub.** Tên rõ nghĩa. Nhược điểm: mỗi tab mở 2 kết nối dài (giới hạn 6 kết nối / tên miền với HTTP/1.1), trần 5 luồng / tài khoản đầy nhanh gấp đôi, và phải lặp lại logic nối lại ở web.
- **Z. Socket.io.** Đã bị loại ở ADR-0017.

## Quyết định
Chọn **1 + A + X**.

- **Bảng `notifications`:** `user_id` (FK Cascade), `type`, `title`, `body`, `href` (dựng lúc tạo), `ref`, `venue_id` và `task_id` (INT thường, **không** FK), `read_at`, `created_at`. Có 3 index: `(user_id, id)`, `(user_id, read_at, created_at)`, `(created_at)`. Giữ 30 ngày; job dọn chạy mỗi 30 phút và xoá theo lô 1000 dòng.
- **Đọc theo phạm vi hiện tại:** dòng của Nhân viên chỉ hiện khi `staff_venues` vẫn còn `(user_id, venue_id)`. Dòng về việc chỉ hiện khi việc vẫn giao cho người đó. Câu đọc chỉ **đọc** `tasks`, không ghi và không khoá.
- **Sự kiện đơn:** `notify()` / `notifyAfter()` giữ nguyên chữ ký. Dispatcher chạy `loadEvent`, gồm quyết định và giành quyền `notified_at`. Nếu sự kiện bị bỏ (`undone`, `superseded`, `unchanged`, `not_found`) thì **cả hai** kênh đều không gửi. Nếu không, `createInApp` chạy trước, rồi đến nhánh email. Bỏ qua ở mức người nhận email (tắt nhận email, hạn mức email) không ảnh hưởng kênh trong web. Email tắt (không có transport) thì kênh trong web vẫn chạy.
- **Sự kiện việc:** `notifyTask()` gọi sau `withTaskBoardLock`. Hàm thuần `taskChangeOf(before, after, actorId)` quyết định có tạo hay không.
- **Người nhận** tính lúc tạo bằng một câu đọc thường: ADMIN, STAFF của cụm, và khách khi sự kiện báo khách. Bỏ người gây ra và tài khoản ngừng.
- **Ghi:** một transaction ngắn, chỉ gồm `notifications`, chạy **sau** commit của thao tác gốc, nên không tham gia chuỗi khoá `courts → users → bookings` hay `task_boards → tasks`.
- **Đẩy:** `hub.send` sự kiện `notification` (không có `id` SSE) tới các luồng có `token_version` khớp DB. Web thêm loại `notification` vào `event-stream.ts`. Mất luồng thì web tự làm mới mỗi 60 giây.

## Hệ quả
- Thêm 1 bảng, 1 enum, 1 migration, 1 job dọn, 4 route, 1 mã lỗi (`NOTIFICATION_NOT_FOUND`), 1 limiter (120 / phút / tài khoản).
- `email.load.ts` thành `event.load.ts`, dispatcher đổi thứ tự xử lý. Toàn bộ test email hiện có phải giữ xanh.
- Thông báo của thao tác có hoàn tác tới cùng lúc với email, khoảng 45 giây sau thao tác. Mất hẹn giờ khi API khởi động lại thì mất cả hai, chấp nhận như ADR-0014.
- Khách đã đăng nhập luôn mở luồng SSE khi tab đang hiện. Trần có sẵn của hub (80% / 1000 cho khách, 5 / tài khoản, 20 / IP) giới hạn tải; vượt trần thì web rơi về làm mới 60 giây.
- Khi chuyển sang nhiều tiến trình: thay ruột `hub.send` bằng pub/sub, như đã ghi ở ADR-0017. Bảng `notifications` và API giữ nguyên.
- Thêm loại thông báo mới chỉ cần: giá trị enum, hàm dựng nội dung, và lời gọi sau commit. Bảng `IN_APP_OF` có kiểu buộc mỗi sự kiện email phải chọn rõ có kênh trong web hay không.
