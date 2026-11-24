# ADR-0013: Bảng công việc – khoá bảng `task_boards`, vị trí số nguyên có khoảng cách, phiên bản việc, giữ khoá ngoại

- **Ngày:** 2026-11-24
- **Trạng thái:** Chấp nhận (2026-11-24, duyệt cùng `docs/features/tasks/design.md`)

## Bối cảnh
Bước 11 (`tasks`) có bảng Kanban: Quản lý kéo thả thẻ giữa 4 cột và trong cột, nhân viên chuyển việc của mình một bước. Yêu cầu (requirements BR-06, BR-07, BR-11, Q5, Q6): thứ tự lưu bền vững, không trùng, không mất thẻ; đổi trạng thái / người làm / nội dung kiểm phiên bản (409), đổi thứ tự cùng cột thì người sau thắng; tối đa 500 việc chưa Xong. Bảng `tasks` đã có cột `position INT` và 4 khoá ngoại (`assignee_id`, `created_by_id` → `users`, `court_id` → `courts`, `booking_id` → `bookings`). Thứ tự khoá toàn hệ thống: `courts → venues / sports → users → bookings` (ADR-0007, 0009, 0010, 0012); hai cột người thao tác trên `bookings` cố ý không có khoá ngoại vì ghi cột khoá ngoại sẽ xin khoá S dòng cha trong lúc giữ khoá `bookings`.

## Các phương án
**Lưu thứ tự**
1. **Số liền nhau, dời cả cột mỗi lần chèn:** đơn giản khi đọc; mỗi lần kéo cập nhật hàng trăm dòng, khoá khoảng trên `(status, position)`, dễ deadlock khi hai người cùng kéo.
2. **Số thực (trung điểm):** một dòng mỗi lần; cạn độ chính xác sau ~50 lần chia đôi cùng chỗ, so sánh số thực khó test.
3. **Chuỗi phân số / LexoRank:** không bao giờ phải đánh lại; chuỗi dài dần, cần collation nhị phân, khó giải thích.
4. **Số nguyên có khoảng cách (1024) + đánh lại số cả cột khi hết khe:** một dòng mỗi lần trong đa số trường hợp; đánh lại ≤ 500 dòng hiếm khi xảy ra; dễ giải thích, dễ test.

**Chống vị trí trùng / đếm giới hạn 500 khi ghi đồng thời**
1. Không khoá, chấp nhận vị trí trùng (phân xử bằng `id`), giới hạn mềm.
2. `UNIQUE (status, position)` + thử lại: khoá S next-key khi trùng khoá duy nhất (mẫu deadlock kinh điển); đánh lại số va chạm giữa chừng.
3. Khoá khoảng `SELECT … FROM tasks WHERE status = ? … FOR UPDATE`: gap lock, dễ deadlock giữa hai cột.
4. **Một dòng khoá `task_boards (id = 1)`: câu đầu tiên của mọi transaction ghi việc là `SELECT … FOR UPDATE` dòng này** – mọi lệnh ghi việc xếp hàng; đọc sau khoá luôn thấy bản mới nhất (snapshot InnoDB tạo ở câu đọc thường đầu tiên). Lượng ghi của bảng (vài Quản lý, vài chục nhân viên) rất nhỏ nên xếp hàng không đáng kể.

**Phát hiện ghi đè**
1. So `updated_at`: đổi cả khi chỉ sắp xếp / đánh lại số → 409 sai, trái Q6.
2. **Cột `version INT`:** chỉ tăng khi đổi trạng thái, người làm, nội dung, gắn kèm, hạn; sắp xếp cùng cột và đánh lại số không tăng.

**Khoá ngoại của `tasks`**
1. Bỏ khoá ngoại như `checked_in_by_id`.
2. **Giữ**, kèm chứng minh không vòng chờ và các bất biến.

## Quyết định
- Thứ tự: phương án 4 (`GAP = 1024`, `ORDER BY position, id`, đánh lại số bằng một `UPDATE … CASE id` theo khoá chính, không tăng `version`). Cột Xong sắp theo `completed_at` (cột mới), không sắp tay.
- Đồng thời: phương án 4 – bảng `task_boards` một dòng. Mọi lệnh ghi việc (tạo, sửa / giao, kéo thả, xoá, nhân viên chuyển bước) = `withDeadlockRetry` + `$transaction(LOCKING_TX_OPTIONS)`: khoá `task_boards` → đọc thường → hàm thuần kiểm luật → `UPDATE / INSERT / DELETE tasks … WHERE id = ? AND version = ?`.
- Phiên bản: cột `version`, 409 `TASK_CHANGED` khi khác; đổi thứ tự cùng cột bỏ qua `version`.
- Khoá ngoại: **giữ**. Thứ tự khoá mở rộng `courts → venues / sports → users → staff_venues → bookings → task_boards → tasks`. Khi cột khoá ngoại đổi, InnoDB xin khoá S dòng cha **sau** khi đã giữ `tasks` – vẫn không có vòng chờ vì:
  1. Ngoài module `tasks` không transaction nào khoá `task_boards` / `tasks` (không có đường xoá `users` / `courts` / `bookings` trong app – ADR-0003 – nên `ON DELETE SET NULL` không bao giờ lan sang `tasks`; seed chạy một mình).
  2. Chỉ transaction việc mới chờ một transaction việc, và nó chờ ở `task_boards` – khoá đầu tiên, lúc chưa giữ khoá nào → không thể nằm trong vòng chờ.
  3. Transaction việc có thể chờ khoá S dòng cha bị đặt sân / huỷ / ngừng tài khoản giữ X; các transaction đó không bao giờ chờ lại → chúng commit, việc chạy tiếp (vài ms).
  4. Đổi `status` / `position` / `version` / `completed_at` không sửa index của khoá ngoại → kéo thả thông thường không đụng bảng cha.
- Quyền và trạng thái tham chiếu (nhân viên đang hoạt động, thuộc cụm, sân / đơn hợp lệ) đọc thường, không khoá bảng cha (ADR-0011 phương án 3); thao tác cha commit trong khe vài ms được coi như xảy ra sau khi giao / gắn – đều là trạng thái hợp lệ có nhãn (requirements BR-05, BR-12, Q4).

**Bất biến phải giữ:** (a) `task_boards FOR UPDATE` là câu đầu tiên của mọi transaction ghi việc; (b) không module nào khác ghi / khoá `tasks` hay `task_boards`; (c) không thêm index có cột đầu là cột khoá ngoại của `tasks` mà chứa `status` / `position` / `completed_at` (MySQL sẽ dùng nó cho khoá ngoại và bỏ index ngầm); (d) không thêm đường xoá `users` / `courts` / `bookings` mà không xem lại ADR này.

## Hệ quả
- Một migration (`tasks_kanban`): `version`, `completed_at`, index `(status, completed_at)`, bảng `task_boards` + dòng `id = 1` (viết tay trong migration).
- Mọi lệnh ghi việc nối tiếp nhau – đủ cho quy mô bản 1; nếu sau này có nhiều bảng (theo cụm), đổi thành một dòng khoá cho mỗi bảng, không đổi cách lưu vị trí.
- Test bắt buộc: giữ khoá `task_boards` thì đặt sân / huỷ / check-in / ngừng tài khoản vẫn chạy ngay; giữ khoá `courts` thì tạo việc gắn sân chờ rồi thành công, không deadlock; 20 lệnh thả song song cho 20 vị trí khác nhau; log query mỗi transaction việc bắt đầu bằng câu khoá `task_boards` và không có `FOR UPDATE` / `FOR SHARE` nào khác.
- Bản 2 (tự tạo việc dọn sân sau ca) phải tạo việc **sau** khi transaction đặt sân / check-in commit (transaction riêng, theo đúng câu khoá đầu tiên), không ghi `tasks` bên trong transaction đặt sân.
