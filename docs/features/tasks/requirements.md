# Yêu cầu: Bảng Kanban công việc

- **Slug:** `tasks` · **Trạng thái:** Đã duyệt (2026-11-24 – Q1–Q16 theo đề xuất; khớp `design.md` TL-1..TL-14; câu hỏi QA Q-QA-01..13 chốt 2026-11-24 theo đề xuất, mục 5) · **Màn hình:** `/admin/tasks` (Kanban – màn hình chính, có Figma), `/staff/tasks` (mục 3 `docs/plan.md`; bước 11 `docs/roadmap.md`)
- **Liên quan:** bảng `tasks` đã có trong schema (`status` NEW / ASSIGNED / IN_PROGRESS / DONE, `position`, `assigneeId`, `courtId`, `bookingId`, `dueAt`); nhân viên theo cụm `staff_venues` (ADR-0011); trạng thái tài khoản và tài khoản demo (people BR-06, BR-12, ADR-0012); danh sách nhân viên đang hoạt động cho bước 11 (people TL-4); việc của nhân viên bị ngừng để bước 11 xử lý (people Q6); lọc trên URL, sheet chi tiết (admin-bookings); cụm / sân ngừng hoạt động (ADR-0003); làm mới 60 giây như `/staff` (staff-schedule Q13). Tự tạo việc dọn sân sau mỗi ca là bản 2.

Nhãn cột (dùng thống nhất ở API và giao diện): `NEW` "Mới" · `ASSIGNED` "Đã giao" · `IN_PROGRESS` "Đang làm" · `DONE` "Xong".

Ví dụ dùng chung: hôm nay Thứ Ba `24/11/2026` (giờ VN). `staff@demo.local` ("Trần Văn Bình") làm ở 3 cụm Ánh Dương, Sao Mai, Đêm Xanh; `staff2@demo.local` làm ở Bình Minh. Việc #7 "Thay lưới sân 2" gắn Sân 2 – Sao Mai, hạn `24/11/2026 17:00`.

## 1. User story và tiêu chí chấp nhận

### US-01: Xem bảng Kanban
**Là** Quản lý, **tôi muốn** xem mọi công việc theo 4 cột **để** biết việc nào chưa giao, đang làm, đã xong.

- **AC-01.1** Given có việc ở cả 4 cột When mở `/admin/tasks` Then thấy 4 cột theo thứ tự Mới → Đã giao → Đang làm → Xong, mỗi cột có số thẻ; mỗi thẻ hiện tiêu đề, người được giao (tên viết tắt + họ tên), sân hoặc mã đơn gắn kèm, hạn `dd/MM/yyyy HH:mm` giờ VN; thẻ ở Mới / Đã giao / Đang làm theo đúng thứ tự đã lưu, cột Xong theo giờ xong mới nhất trước (BR-06).
- **AC-01.2** Given việc #7 hạn `24/11/2026 17:00`, chưa Xong When bây giờ là `17:01` Then thẻ có nhãn đỏ "Quá hạn". Given hạn trong khoảng `bây giờ ≤ hạn ≤ bây giờ + 2 giờ` (gồm hai biên) Then nhãn cam "Sắp đến hạn". Việc đã Xong không bao giờ có nhãn hạn nào (không "Quá hạn", không "Sắp đến hạn") (BR-08, Q-QA-08).
- **AC-01.3** Given chọn lọc cụm "Sao Mai", nhân viên "Trần Văn Bình", hạn "Quá hạn" When áp dụng Then chỉ còn thẻ khớp **cả 3** điều kiện; bộ lọc nằm trên URL (`?venueId=&assigneeId=&due=`), tải lại trang vẫn giữ. Given URL có giá trị lọc sai (ví dụ `?due=abc`) When mở bảng Then bộ lọc đó bị bỏ qua (coi như "Tất cả"), không báo lỗi (BR-10, TL-8). Lọc hạn "Hôm nay" / "7 ngày tới" / "Không có hạn" áp cho cả cột Xong; chỉ "Quá hạn" loại việc Xong (Q-QA-08).
- **AC-01.4** Given cột Xong có 80 việc When mở bảng Then cột Xong hiện 20 việc mới xong gần nhất kèm nút "Xem thêm" (mỗi lần thêm 20) (BR-11).
- **AC-01.5** Given chưa có việc nào / lọc không khớp When mở bảng Then mỗi cột hiện trạng thái rỗng; trạng thái tải dùng skeleton thẻ; lỗi tải có nút "Thử lại".
- **AC-01.6** (không có quyền) Given đăng nhập Nhân viên hoặc Khách When mở `/admin/tasks` hoặc gọi API quản lý việc Then bị chặn (403 `FORBIDDEN`; chưa đăng nhập → chuyển tới `/login`, API 401).

### US-02: Tạo, sửa, xoá công việc
**Là** Quản lý, **tôi muốn** tạo việc có tiêu đề, mô tả, sân hoặc đơn gắn kèm và hạn **để** giao cho nhân viên đúng việc, đúng chỗ.

- **AC-02.1** Given Quản lý bấm "Thêm việc" When nhập tiêu đề "Thay lưới sân 2", chọn gắn Sân 2 – Sao Mai, hạn `24/11/2026 17:00`, không chọn người Then việc tạo ở **đầu** cột Mới.
- **AC-02.2** Given lúc tạo có chọn nhân viên When lưu Then việc vào đầu cột Đã giao (BR-03).
- **AC-02.3** Given nhập mã đơn #1024 (không huỷ) When lưu Then thẻ hiện "Đơn #1024 · Sân 1 – Sao Mai · 18:00–19:30 25/11"; không hiện SĐT / email khách (BR-05).
- **AC-02.4** (dữ liệu sai) Given tiêu đề trống hoặc dưới 3 ký tự / trên 120 ký tự, mô tả trên 2.000 ký tự, chọn cả sân lẫn đơn, hạn ở quá khứ hoặc xa hơn 90 ngày When lưu Then API 400 `BAD_REQUEST`, báo lỗi ngay dưới ô tương ứng, ví dụ "Tiêu đề từ 3 đến 120 ký tự", "Hạn phải sau thời điểm hiện tại", "Hạn không được xa quá 90 ngày", "Chỉ gắn một sân hoặc một đơn"; không tạo việc (BR-04, BR-05, BR-08).
- **AC-02.5** (gắn sai) Given đơn #999 không tồn tại / đã huỷ, hoặc sân không có / sân hoặc cụm đang ngừng hoạt động When lưu Then 422 và báo "Không tìm thấy đơn đặt sân" (`TASK_BOOKING_NOT_FOUND`) / "Đơn đã bị huỷ, không gắn được" (`TASK_BOOKING_CANCELLED`) / "Không tìm thấy sân" (`TASK_COURT_NOT_FOUND`) / "Sân đang ngừng hoạt động" (`TASK_COURT_INACTIVE`). Đơn không huỷ nhưng sân / cụm của đơn đã ngừng vẫn gắn được.
- **AC-02.8** (đổi gắn kèm khi đã có người làm) Given #7 giao cho Bình (Sao Mai) When Quản lý đổi gắn sang một sân ở Bình Minh mà giữ Bình Then 422 `TASK_ASSIGNEE_INVALID` "Nhân viên không hợp lệ hoặc không làm ở cụm sân này"; phải đổi người làm trước hoặc cùng lúc (TL-6).
- **AC-02.9** (giới hạn) Given đã có 500 việc chưa Xong When tạo việc mới hoặc đưa một việc ra khỏi Xong theo **bất kỳ** đường nào (kéo / menu "Chuyển sang…", đổi hoặc bỏ người làm của việc Xong, Nhân viên bấm "Hoàn tác" Xong → Đang làm) Then 422 `TASK_LIMIT_REACHED` "Đã đạt giới hạn 500 công việc chưa xong"; việc không đổi (BR-11, Q-QA-04).
- **AC-02.6** Given việc đang có When Quản lý mở thẻ (sheet chi tiết) và sửa tiêu đề, mô tả, gắn kèm, hạn Then lưu và thẻ cập nhật; việc đã Xong vẫn sửa được. Giữ nguyên người làm hiện tại (kể cả người đó đã ngừng hoạt động / bị gỡ cụm) khi sửa trường khác thì không bị kiểm lại người làm; giao diện chỉ gửi các trường đã đổi (Q-QA-03).
- **AC-02.7** Given Quản lý bấm "Xoá việc" When xác nhận trong hộp thoại "Xoá công việc này? Không khôi phục được." Then việc biến mất khỏi bảng và khỏi `/staff/tasks` của nhân viên (Q9). Given người khác vừa sửa / kéo việc đó sau khi bảng của Quản lý được tải When bấm xoá Then 409 `TASK_CHANGED` "Công việc vừa được người khác cập nhật. Bảng đã được tải lại."; không xoá, Quản lý xem lại rồi xoá lại. Việc đã bị xoá trước đó → 404 `TASK_NOT_FOUND` "Công việc không còn tồn tại. Bảng đã được tải lại." (BR-07, TL-7).

### US-03: Giao việc cho nhân viên
**Là** Quản lý, **tôi muốn** chọn nhân viên làm việc **để** người đó thấy việc trong danh sách của mình.

- **AC-03.1** Given việc #7 gắn sân thuộc Sao Mai When mở ô "Người làm" Then chỉ liệt kê Nhân viên **đang hoạt động** và **thuộc cụm Sao Mai** (có `staff@`, không có `staff2@`); việc không gắn sân / đơn thì liệt kê mọi Nhân viên đang hoạt động (BR-03).
- **AC-03.2** Given việc ở cột Mới When giao cho "Trần Văn Bình" Then việc chuyển sang đầu cột Đã giao.
- **AC-03.3** Given việc đang ở Đang làm của Bình When đổi người sang nhân viên khác Then việc về đầu cột Đã giao của người mới; Bình không còn thấy việc. Tương tự khi việc đang ở **Xong**: đổi người → về đầu Đã giao, giờ xong bị xoá (TL-14).
- **AC-03.4** Given việc ở Đã giao When Quản lý bỏ chọn người làm Then việc về đầu cột Mới.
- **AC-03.5** (lỗi) Given gửi giao cho nhân viên đã ngừng hoạt động, tài khoản không phải Nhân viên, hoặc không thuộc cụm của sân gắn kèm When lưu Then 422 `TASK_ASSIGNEE_INVALID` "Nhân viên không hợp lệ hoặc không làm ở cụm sân này"; việc không đổi.
- **AC-03.6** Given Bình bị ngừng hoạt động sau khi đã được giao việc When Quản lý xem bảng Then thẻ vẫn nằm ở cột cũ, có nhãn "Ngừng hoạt động" cạnh tên; lọc nhanh "Người làm đã ngừng hoạt động" để giao lại (BR-12).

### US-04: Kéo thả để đổi trạng thái và thứ tự
**Là** Quản lý, **tôi muốn** kéo thẻ giữa các cột và trong cột **để** cập nhật tiến độ và ưu tiên nhanh.

- **AC-04.1** Given thẻ #7 ở Đã giao When kéo sang Đang làm, thả vào vị trí thứ 2 Then thẻ nằm ở vị trí thứ 2 cột Đang làm; tải lại trang vẫn đúng chỗ (BR-06).
- **AC-04.1b** (cột Xong) Given cột Xong có 5 thẻ When kéo #7 thả vào vị trí thứ 3 cột Xong Then #7 lên **đầu** cột Xong (mới xong nhất); trong cột Xong không kéo đổi thứ tự được và menu không có "Lên trên / Xuống dưới" (BR-06, TL-1). API nhận chuyển một việc đang Xong sang Xong → 200, không đổi gì (không đổi giờ xong, phiên bản, thứ tự) (Q-QA-05).
- **AC-04.1c** (thẻ mốc bị kéo đi) Given A thả #7 ngay dưới #9 ở Đang làm When cùng lúc đó B vừa kéo #9 sang cột khác Then #7 vẫn được lưu, nằm ở **đầu** cột Đang làm, không báo lỗi (BR-06, TL-13). Tương tự khi thẻ mốc không tồn tại hoặc đang ở cột khác (kể cả cột Xong) → đầu cột, 200; thẻ mốc là chính thẻ đang kéo → 400 (Q-QA-07).
- **AC-04.2** Given thẻ ở cột Mới **chưa có người làm** When kéo sang Đã giao / Đang làm / Xong Then mở hộp chọn người làm; chọn xong mới chuyển; bấm Huỷ thì thẻ về chỗ cũ; API nhận thao tác chuyển mà thiếu người làm → 422 `TASK_ASSIGNEE_REQUIRED` "Chọn người làm trước khi chuyển việc" (BR-02).
- **AC-04.3** Given thẻ đã có người làm When kéo về cột Mới Then hỏi "Chuyển về Mới sẽ bỏ người làm. Tiếp tục?"; đồng ý → bỏ người làm (BR-02). API nhận chuyển về Mới mà gửi kèm người làm → 400, không ngầm bỏ qua (Q-QA-06).
- **AC-04.4** (điện thoại 375px) Given bảng trên màn hình 375px When nhấn giữ thẻ khoảng 0,25 giây rồi kéo Then kéo được sang cột bên cạnh (bảng tự cuộn ngang khi kéo tới mép); chạm nhanh chỉ mở chi tiết, vuốt vẫn cuộn trang (BR-14).
- **AC-04.5** (bàn phím) Given thẻ đang được focus When nhấn `Space` / `Enter` để nhấc, mũi tên để di chuyển, `Space` / `Enter` để thả, `Esc` để huỷ Then thẻ chuyển đúng chỗ; trình đọc màn hình đọc bằng tiếng Việt, ví dụ "Đã nhấc Thay lưới sân 2", "Đã thả vào cột Đang làm, vị trí 2" (BR-14).
- **AC-04.6** (thay thế kéo thả) Given bất kỳ thẻ nào When bấm nút "⋯" (`aria-label` "Tác vụ cho việc Thay lưới sân 2") Then có menu "Chuyển sang…" (3 cột còn lại, thẻ vào đầu cột đích), "Lên trên", "Xuống dưới" (ẩn khi thẻ ở đầu / cuối cột, khi đang lọc, và ở cột Xong), "Sửa", "Xoá"; kết quả như kéo thả.
- **AC-04.7** (lỗi mạng) Given kéo thả xong nhưng lưu thất bại When API trả lỗi Then thẻ quay về chỗ cũ và báo "Không lưu được thay đổi, vui lòng thử lại".
- **AC-04.8** (đồng thời) Given Quản lý A và B cùng mở bảng; B vừa chuyển #7 sang Xong When A kéo #7 (bản cũ) sang Đang làm Then A nhận 409 `TASK_CHANGED` "Công việc vừa được người khác cập nhật. Bảng đã được tải lại."; bảng của A tải lại, #7 ở Xong (BR-07).

### US-05: Nhân viên xem và cập nhật việc của mình
**Là** Nhân viên, **tôi muốn** xem việc được giao cho mình và báo đang làm / đã xong **để** quản lý biết tiến độ mà không cần gọi điện.

- **AC-05.1** Given Bình có 2 việc Đã giao, 1 Đang làm, 3 Xong When mở `/staff/tasks` Then thấy 3 nhóm "Đã giao", "Đang làm", "Xong" (Xong chỉ hiện việc xong trong 7 ngày gần nhất); mỗi việc có tiêu đề, mô tả, sân / đơn, hạn, nhãn "Quá hạn" nếu có; Đã giao / Đang làm sắp theo đúng thứ tự Quản lý đã xếp, Xong theo giờ xong mới nhất trước.
- **AC-05.2** Given việc ở Đã giao When bấm "Bắt đầu" Then việc sang Đang làm. Given việc ở Đang làm When bấm "Hoàn thành" Then sang Xong. Given bấm nhầm When bấm "Hoàn tác" (Đang làm → Đã giao, Xong → Đang làm) Then về bước trước (BR-02).
- **AC-05.3** (không có quyền) Given Bình When gọi API đổi việc sang Mới, đổi người làm, sửa tiêu đề / hạn, hoặc nhảy Đã giao → Xong Then bị từ chối, việc không đổi: gọi API quản lý → 403 `FORBIDDEN`; gửi trạng thái Mới hoặc trường không được phép → 400; nhảy bước hoặc chuyển sang chính trạng thái hiện tại (Đã giao → Đã giao) → 422 `TASK_TRANSITION_INVALID` "Không thể chuyển công việc sang trạng thái này" (BR-02, Q-QA-13).
- **AC-05.4** (việc của người khác) Given việc #8 giao cho `staff2@` When Bình mở hoặc cập nhật #8 qua API Then 404 `TASK_NOT_FOUND`, cùng nội dung như việc không tồn tại (không lộ việc tồn tại) (BR-09).
- **AC-05.5** (đồng thời) Given Quản lý vừa giao lại #7 cho người khác (API trả 404 `TASK_NOT_FOUND`) hoặc vừa sửa / chuyển #7 (409 `TASK_CHANGED`) When Bình bấm "Hoàn thành" trên màn hình cũ Then với cả 2 mã đều báo cùng một câu "Công việc đã thay đổi hoặc không còn giao cho bạn"; danh sách tải lại, #7 biến mất hoặc hiện đúng trạng thái mới (BR-07, TL-5).
- **AC-05.6** Given Bình chưa có việc nào When mở trang Then thấy "Bạn chưa có việc nào được giao"; trang tự làm mới mỗi 60 giây và có nút "Làm mới" (BR-13).
- **AC-05.7** Given Quản lý mở `/staff/tasks` When trang tải Then hiện "Quản lý không được giao việc" kèm link "Mở bảng công việc" tới `/admin/tasks`.

### US-06: Tài khoản demo dùng thử Kanban
**Là** Quản lý (tài khoản demo), **tôi muốn** thử tạo, kéo thả, giao việc **để** đánh giá chức năng mà không làm hỏng dữ liệu thật.

- **AC-06.1** Given đăng nhập `admin@demo.local` When tạo / kéo / sửa / xoá việc do tài khoản seed tạo (gồm việc mẫu của seed) và chỉ giao cho nhân viên seed Then làm được như Quản lý thường (Q11). Gắn đơn của **khách thật** (không phải seed) cũng được; thẻ chỉ hiện mã đơn, sân, giờ chơi, không hiện tên / SĐT / email khách (BR-05, TL-11).
- **AC-06.2** (lỗi) Given Quản lý demo When sửa / kéo / xoá việc do Quản lý thật tạo, việc mà **người làm hiện tại** không phải nhân viên seed (ví dụ Quản lý thật đã giao một việc mẫu cho nhân viên thật – Q-QA-01), hoặc giao cho nhân viên không phải seed Then 403 `DEMO_ACCOUNT_READONLY` "Tài khoản demo không được thực hiện thao tác này"; việc không đổi. Ô "Người làm" vẫn liệt kê mọi nhân viên đang hoạt động; chọn người không phải seed thì khi lưu hiện câu trên (Q-QA-10).
- **AC-06.3** (quá nhiều lần) Given một tài khoản đã gửi 120 thao tác ghi việc trong 15 phút When gửi thao tác thứ 121 Then 429 `TOO_MANY_REQUESTS` "Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút"; tài khoản khác không bị ảnh hưởng (BR-15).

## 2. Quy tắc nghiệp vụ

| Mã | Quy tắc |
| --- | --- |
| BR-01 | **Quyền:** API quản lý việc (`/admin/tasks`) chỉ `ADMIN`; API việc của tôi (`/staff/tasks`) chỉ `STAFF` (Quản lý mở trang thì thấy AC-05.7). Mọi route ghi qua `validate(schema)` strict (trường lạ → 400); `createdBy` lấy từ phiên. Thứ tự lỗi: 401 → 403 vai trò → 429 → 400 dữ liệu gửi sai → 404 → 403 demo → 409 → 400 phụ thuộc dữ liệu đang lưu (hạn, người làm thừa khi kéo) → 422 (`design.md` 2.11, Q-QA-02). Trang có `robots: { index: false }`; response `Cache-Control: no-store`. |
| BR-02 | **Chuyển trạng thái:** *Mới* = chưa có người làm; *Đã giao / Đang làm / Xong* bắt buộc có người làm. Quản lý chuyển được giữa **mọi** cột theo **mọi** hướng (kể cả mở lại việc Xong). Giao người cho việc ở Mới → tự sang Đã giao; bỏ người làm hoặc chuyển về Mới → bỏ người làm (hỏi xác nhận); đổi sang người khác (kể cả khi việc đang Xong) → về đầu Đã giao, xoá giờ xong (TL-14); rời Mới mà chưa có người → 422 `TASK_ASSIGNEE_REQUIRED`; chuyển về Mới mà gửi kèm người làm → 400 (Q-QA-06); kéo việc đang Xong vào Xong → không đổi gì (Q-QA-05). Nhân viên chỉ đổi việc **của mình**, chỉ một bước liền kề: Đã giao ↔ Đang làm ↔ Xong; không đổi được nội dung, hạn, người làm, gắn kèm; nhảy bước hoặc chuyển sang chính trạng thái hiện tại → 422 `TASK_TRANSITION_INVALID` (Q-QA-13). |
| BR-03 | **Người làm:** chỉ tài khoản `STAFF` **đang hoạt động**, mỗi việc tối đa 1 người. Việc gắn sân / đơn → người làm phải được gán cụm của sân đó (`staff_venues`, ADR-0011); việc không gắn → mọi Nhân viên đang hoạt động. Quản lý không được giao việc. Kiểm tra lại ở máy chủ mỗi lần giao (đổi sang người khác) và mỗi lần đổi gắn kèm mà giữ người làm (TL-6); sai → 422 `TASK_ASSIGNEE_INVALID`. Gửi lại đúng người làm hiện tại mà không đổi gắn kèm → không kiểm lại (Q-QA-03). |
| BR-04 | **Nội dung:** tiêu đề 3–120 ký tự (cắt khoảng trắng 2 đầu); mô tả tuỳ chọn ≤ 2.000 ký tự; độ dài đếm theo `.length` của JavaScript (một emoji = 2), bộ đếm trên giao diện cũng vậy (Q-QA-11); hiển thị dạng văn bản thuần (xuống dòng giữ nguyên, không HTML / Markdown). |
| BR-05 | **Gắn kèm:** 0 hoặc 1 – **hoặc** một sân **hoặc** một đơn, không cả hai. Gắn sân: sân và cụm phải đang hoạt động (`TASK_COURT_NOT_FOUND` / `TASK_COURT_INACTIVE`). Gắn đơn: theo mã đơn, đơn phải tồn tại và không `CANCELLED` (`TASK_BOOKING_NOT_FOUND` / `TASK_BOOKING_CANCELLED`); sân và cụm suy ra từ đơn (sân / cụm của đơn đã ngừng vẫn gắn được). Gắn được đơn của mọi khách, kể cả Quản lý demo gắn đơn của khách thật (TL-11). Thẻ chỉ hiện mã đơn, sân, giờ chơi – **không** hiện tên / liên hệ khách. Đơn bị huỷ / sân, cụm bị ngừng **sau khi** gắn: việc giữ nguyên, thẻ có nhãn xám "Đơn đã huỷ" / "Sân ngừng hoạt động". |
| BR-06 | **Thứ tự trong cột:** *Mới / Đã giao / Đang làm* sắp tay, lưu bền vững; việc mới, việc vừa được giao / đổi người, việc Nhân viên vừa chuyển cột và việc chuyển bằng menu "Chuyển sang…" vào **đầu** cột đích; kéo thả thì vào đúng vị trí thả; nếu thẻ mốc (thẻ ngay trên chỗ thả) không nằm trong cột đích – đã bị kéo đi, không tồn tại, ở cột khác – → vào **đầu** cột, không báo lỗi (TL-13, Q-QA-07). *Xong* **không** sắp tay: luôn theo giờ xong mới nhất trước; vào Xong (kéo, menu, Nhân viên bấm "Hoàn thành") luôn lên đầu, bỏ qua vị trí thả; không có "Lên trên / Xuống dưới" (TL-1). Thứ tự sau mọi thao tác không bị trùng, không mất thẻ (cách lưu: `design.md`, ADR-0013). |
| BR-07 | **Đồng thời:** mỗi thao tác đổi trạng thái, người làm, nội dung **và xoá** gửi kèm phiên bản việc đang thấy; phiên bản đã cũ → 409 `TASK_CHANGED` "Công việc vừa được người khác cập nhật. Bảng đã được tải lại.", không ghi gì, giao diện tải lại (TL-7). Việc đã bị xoá → 404 `TASK_NOT_FOUND`. Chỉ đổi thứ tự trong cùng cột: người sau thắng, không báo 409 (Q6). Nhân viên: 404 và 409 đều hiện một câu "Công việc đã thay đổi hoặc không còn giao cho bạn" (TL-5). |
| BR-08 | **Hạn:** tuỳ chọn; nhập ngày `dd/MM/yyyy` + giờ `HH:mm` theo giờ VN, bước 15 phút, lưu UTC. Khi đặt / đổi hạn: phải sau thời điểm hiện tại và không xa quá 90 ngày (sai → 400); giữ nguyên hạn cũ khi sửa trường khác thì không kiểm tra lại. *Quá hạn* = có hạn, `dueAt < bây giờ` và chưa Xong → nhãn đỏ "Quá hạn"; `bây giờ ≤ dueAt ≤ bây giờ + 2 giờ` và chưa Xong → nhãn cam "Sắp đến hạn"; việc Xong không có nhãn hạn (Q-QA-08). |
| BR-09 | **Nhân viên chỉ thấy việc của mình:** lọc theo `assigneeId` = người đăng nhập ở máy chủ; việc của người khác hoặc không tồn tại (kể cả việc vừa bị giao cho người khác) → cùng 404 `TASK_NOT_FOUND`. Không thấy việc ở cột Mới. Bị gỡ khỏi cụm sau khi được giao vẫn thấy và cập nhật việc đó (Q4). |
| BR-10 | **Lọc ở bảng Quản lý** (trên URL): cụm (theo sân / đơn gắn kèm; việc không gắn chỉ hiện khi chọn "Tất cả cụm" hoặc "Không gắn sân"), người làm (gồm "Chưa giao" và "Người làm đã ngừng hoạt động"), hạn (Quá hạn / Hôm nay / 7 ngày tới / Không có hạn). Giá trị lọc sai → bỏ qua, coi như "Tất cả"; API **không** trả 400 cho bộ lọc (khác các module khác, TL-8); riêng danh sách người làm cho form (`/assignees?venueId=`) nhận mã cụm sai → 400 vì không phải bộ lọc trên URL (Q-QA-12). Lọc hạn Hôm nay / 7 ngày tới / Không có hạn áp cả cột Xong, chỉ Quá hạn loại việc Xong (Q-QA-08). Khi đang lọc: kéo đổi cột được, việc vào đầu cột đích; không kéo đổi thứ tự trong cột (Q7). |
| BR-11 | **Số lượng:** cột Mới, Đã giao, Đang làm hiện đủ việc; cột Xong hiện 20 việc mới xong gần nhất (theo giờ xong), "Xem thêm" mỗi lần 20, tối đa 500. Tổng việc chưa Xong tối đa 500: tạo mới hoặc đưa việc ra khỏi Xong (mọi đường: kéo / menu, đổi hoặc bỏ người làm của việc Xong, Nhân viên Hoàn tác) khi đã đủ 500 → 422 `TASK_LIMIT_REACHED` "Đã đạt giới hạn 500 công việc chưa xong" (Q-QA-04). `/staff/tasks` nhóm Xong chỉ hiện việc xong trong 7 ngày gần nhất. |
| BR-12 | **Nhân viên ngừng hoạt động** (people Q6): việc giữ nguyên cột và người làm, thẻ có nhãn "Ngừng hoạt động"; Quản lý giao lại theo BR-02. Mở lại tài khoản → nhãn tự mất. Không tự chuyển việc. |
| BR-13 | **Làm mới:** không real-time. Cả 2 màn hình tự tải lại mỗi 60 giây và khi quay lại tab, có nút "Làm mới"; **tạm dừng** tự tải lại khi đang kéo thẻ hoặc đang mở hộp thoại / sheet sửa. |
| BR-14 | **Giao diện:** 375px trước. Bảng trên điện thoại: 4 cột cuộn ngang, mỗi lần một cột gần đủ màn hình, có thanh tab tên cột + số thẻ để nhảy cột; kéo bằng nhấn giữ ~0,25 giây. Bàn phím: kéo thả bằng phím (AC-04.5) và menu "Chuyển sang…" trên mọi thẻ (AC-04.6); thông báo cho trình đọc màn hình bằng tiếng Việt. `/staff/tasks` không kéo thả, dùng nút. Đủ 4 trạng thái; ngày giờ qua `web/src/lib/format.ts`; lỗi tiếng Việt theo `error.code`. |
| BR-15 | **Giới hạn và tài khoản demo:** API xem dùng giới hạn chung (300 / 15 phút / IP). Thao tác ghi việc (tạo, sửa, xoá, giao, kéo thả, Nhân viên cập nhật) dùng một bộ đếm **120 lần / 15 phút / tài khoản**, đếm mọi kết quả, áp sau kiểm tra vai trò; vượt → 429 `TOO_MANY_REQUESTS`. Tài khoản demo (định nghĩa như people BR-12): Quản lý demo chỉ ghi được việc do tài khoản seed tạo **và** có người làm hiện tại là nhân viên seed hoặc chưa giao (Q-QA-01), và chỉ giao cho nhân viên seed (`staff@`, `staff2@demo.local`), còn lại → 403 `DEMO_ACCOUNT_READONLY` (Q11); gắn đơn của khách thật được phép (TL-11). Nhân viên demo cập nhật việc của mình như thường. |
| BR-16 | **Seed:** khoảng 10 việc mẫu do `admin@demo.local` tạo, đủ 4 cột, có việc gắn sân, việc gắn đơn của khách seed, việc quá hạn, việc không hạn; giao cho `staff@` và `staff2@`. Chạy lại seed thì việc mẫu về trạng thái ban đầu. Đơn mẫu đang được việc của Quản lý thật gắn thì seed giữ đơn đó (không xoá), in cảnh báo; việc vẫn gắn đúng đơn (Q-QA-09). |

**Ngoài phạm vi:** bình luận, đính kèm ảnh, lịch sử thay đổi, nhiều người làm một việc, việc lặp lại, nhãn / độ ưu tiên riêng, thông báo (email, đẩy) khi được giao việc, real-time, tự tạo việc dọn sân sau ca (bản 2), báo cáo năng suất nhân viên.

## 3. Sơ đồ luồng

Luồng chính: Quản lý kéo thả (hoặc dùng menu "Chuyển sang…") một thẻ.

```mermaid
flowchart TD
    A[Quản lý kéo thẻ sang cột / vị trí mới] --> B{Đăng nhập, vai trò Quản lý?}
    B -- Chưa đăng nhập --> B1[Chuyển tới /login]
    B -- Vai trò khác --> B2[403 - không có quyền]
    B -- Đúng --> C{Thả cùng chỗ cũ hoặc bấm Esc?}
    C -- Có --> C1[Không gửi gì]
    C -- Không --> D{Từ Mới sang cột khác, chưa có người làm?}
    D -- Có --> D1[Hộp chọn người làm]
    D1 -- Huỷ --> R[Thẻ về chỗ cũ]
    D1 -- Chọn --> F
    D -- Không --> E{Về cột Mới khi có người làm?}
    E -- Có --> E1{Xác nhận bỏ người làm?}
    E1 -- Không --> R
    E1 -- Có --> F
    E -- Không --> F0{Thả vào cột Xong?}
    F0 -- Có --> F1[Đặt thẻ lên đầu cột Xong] --> F
    F0 -- Không --> F[Hiện ngay vị trí mới, gửi lên máy chủ kèm phiên bản]
    F --> G{Quá 120 lần / 15 phút?}
    G -- Có --> G1[429 TOO_MANY_REQUESTS, thẻ về chỗ cũ]
    G -- Không --> H{Việc còn tồn tại?}
    H -- Không --> H1[404 TASK_NOT_FOUND, tải lại bảng]
    H -- Có --> G2{Demo ghi việc không phải seed?}
    G2 -- Có --> G3[403 DEMO_ACCOUNT_READONLY, thẻ về chỗ cũ]
    G2 -- Không --> I{Đổi cột và phiên bản đã cũ?}
    I -- Có --> I1[409 TASK_CHANGED, tải lại bảng]
    I -- Không --> J{Người làm hợp lệ, chưa vượt 500 việc chưa Xong?}
    J -- Không --> J1[422 TASK_ASSIGNEE_INVALID / TASK_LIMIT_REACHED, thẻ về chỗ cũ]
    J -- Có --> J2{Thẻ mốc còn ở cột đích?}
    J2 -- Không --> J3[Đặt ở đầu cột] --> K
    J2 -- Có --> K[Lưu trạng thái, người làm, thứ tự]
    K --> L[Nhân viên thấy việc ở /staff/tasks lần làm mới kế tiếp]
```

## 4. Câu hỏi mở

Chủ dự án duyệt 2026-11-24: **mọi câu Q1–Q16 chốt theo đề xuất mặc định**; các điểm chi tiết hơn do tech-lead chốt ở `design.md` TL-1..TL-14 (đã đưa vào AC / BR ở trên). Không còn câu hỏi mở.

- [x] **Q1 – Quyền chuyển cột.** *Đã chốt theo đề xuất:* Quản lý mọi cột mọi hướng; Nhân viên chỉ việc của mình, một bước liền kề Đã giao ↔ Đang làm ↔ Xong (có hoàn tác), không về Mới (BR-02). Phương án khác: Nhân viên chỉ đi tiến, không hoàn tác.
- [x] **Q2 – "Mới" và giao việc.** *Đã chốt theo đề xuất:* Mới = chưa có người làm; giao người → tự sang Đã giao; về Mới → bỏ người làm; đổi người → về Đã giao (BR-02). Kéo thẻ chưa giao khỏi Mới thì bắt chọn người.
- [x] **Q3 – Người làm thuộc cụm.** *Đã chốt theo đề xuất:* việc gắn sân / đơn chỉ giao cho Nhân viên được gán cụm đó; việc không gắn thì giao bất kỳ Nhân viên đang hoạt động (BR-03). Phương án khác: không ràng buộc cụm.
- [x] **Q4 – Nhân viên bị gỡ cụm / bị ngừng sau khi được giao.** *Đã chốt theo đề xuất:* gỡ cụm → vẫn thấy và làm việc đã giao; ngừng hoạt động → việc giữ nguyên, thẻ có nhãn "Ngừng hoạt động", Quản lý tự giao lại, không tự chuyển về Mới (BR-09, BR-12).
- [x] **Q5 – Thứ tự trong cột.** *Đã chốt theo đề xuất:* lưu thứ tự bền vững (cột `position` đã có); việc mới / được giao / chuyển bằng nút vào đầu cột (BR-06). Tech-lead: số nguyên có khoảng cách; cột Xong không sắp tay, theo giờ xong (TL-1).
- [x] **Q6 – Đồng thời.** *Đã chốt theo đề xuất:* đổi trạng thái / người làm / nội dung kiểm tra phiên bản → 409 và tải lại; chỉ đổi thứ tự trong cùng cột thì người sau thắng (BR-07); xoá cũng kiểm phiên bản (TL-7). Phương án khác: cả đổi thứ tự cũng 409 (an toàn hơn nhưng dễ gây phiền khi hai người cùng sắp xếp).
- [x] **Q7 – Kéo thả khi đang lọc.** *Đã chốt theo đề xuất:* cho đổi cột (thẻ vào đầu cột đích), không cho đổi thứ tự trong cột vì vị trí giữa các thẻ bị ẩn không rõ (BR-10).
- [x] **Q8 – Gắn kèm.** *Đã chốt theo đề xuất:* hoặc sân hoặc đơn, không cả hai; chọn đơn bằng mã đơn; không gắn được đơn đã huỷ; đơn huỷ / sân ngừng sau khi gắn → giữ việc, thêm nhãn (BR-05). Có cần cho gắn chỉ cụm (không chọn sân) không? Chốt: không.
- [x] **Q9 – Xoá việc.** *Đã chốt theo đề xuất:* Quản lý xoá hẳn (có xác nhận) vì không có dữ liệu nào trỏ tới việc; không áp "ngừng thay vì xoá" của ADR-0003. Phương án khác: chỉ cho xoá việc ở cột Mới, việc khác chỉ chuyển Xong.
- [x] **Q10 – Hạn.** *Đã chốt theo đề xuất:* tuỳ chọn, bước 15 phút, phải ở tương lai và ≤ 90 ngày khi đặt / đổi; "Quá hạn" đỏ, "Sắp đến hạn" (≤ 2 giờ) cam (BR-08).
- [x] **Q11 – Tài khoản demo.** Kanban là phần trình diễn chính nên *đã chốt theo đề xuất:* **cho** Quản lý demo tạo / kéo thả / sửa / xoá nhưng chỉ với việc do tài khoản seed tạo và chỉ giao cho nhân viên seed; việc của Quản lý thật → 403 (BR-15). Khác people Q9 (chặn mọi thao tác ghi). Rủi ro: nội dung người xem demo gõ hiện cho người xem khác đến lần seed sau – chấp nhận vì chỉ hiển thị văn bản thuần.
- [x] **Q12 – Giới hạn thao tác ghi.** *Đã chốt theo đề xuất:* 120 lần / 15 phút / tài khoản (kéo thả sinh nhiều lần ghi nên cao hơn mức 30 của people), chung cho Quản lý và Nhân viên (BR-15).
- [x] **Q13 – Số thẻ hiển thị.** *Đã chốt theo đề xuất:* cột Xong 20 thẻ + "Xem thêm"; tối đa 500 việc chưa Xong; `/staff/tasks` chỉ hiện việc Xong trong 7 ngày (BR-11).
- [x] **Q14 – Làm mới.** *Đã chốt theo đề xuất:* không real-time (bản 2), tự tải lại 60 giây như `/staff`, dừng khi đang kéo / đang sửa (BR-13).
- [x] **Q15 – Kéo thả trên điện thoại và bàn phím.** *Đã chốt theo đề xuất:* nhấn giữ 0,25 giây để kéo, cột cuộn ngang có tab nhảy cột; kéo bằng phím của dnd-kit + menu "Chuyển sang… / Lên trên / Xuống dưới" trên mọi thẻ (cột Xong không có Lên trên / Xuống dưới) làm phương án thay thế (BR-14). `/staff/tasks` chỉ dùng nút, không kéo thả.
- [x] **Q16 – Ngoài phạm vi.** *Đã chốt theo đề xuất:* không làm bình luận, lịch sử thay đổi, thông báo khi được giao việc ở bản 1. Có muốn thêm huy hiệu số "việc mới" trên menu Nhân viên không? Chốt: không.

## 5. Câu hỏi QA đã chốt

Chủ dự án đồng ý 2026-11-24 **mọi đề xuất Q-QA-01..13** của QA (nguồn: mục "Câu hỏi cho BA" trong [test-cases.md](test-cases.md)); AC / BR ở trên đã sửa theo, chi tiết kỹ thuật ở `design.md` mục 9.

- [x] **Q-QA-01** – Quản lý demo không ghi được việc mà người làm hiện tại không phải nhân viên seed → 403 `DEMO_ACCOUNT_READONLY` (AC-06.2, BR-15).
- [x] **Q-QA-02** – Thứ tự lỗi: 401 → 403 vai trò → 429 → 400 schema → 400 thẻ mốc là chính nó → 404 → 403 demo → 409 → 400 phụ thuộc dữ liệu → 422 (BR-01).
- [x] **Q-QA-03** – Gửi lại đúng người làm hiện tại (A → A) không kiểm lại; giao diện chỉ gửi trường đã đổi (AC-02.6, BR-03).
- [x] **Q-QA-04** – Giới hạn 500 việc chưa Xong áp cho mọi đường rời Xong → 422 `TASK_LIMIT_REACHED` (AC-02.9, BR-11).
- [x] **Q-QA-05** – Chuyển việc Xong sang Xong → 200, không đổi gì (AC-04.1b, BR-02).
- [x] **Q-QA-06** – Chuyển về Mới kèm người làm → 400 (AC-04.3, BR-02).
- [x] **Q-QA-07** – Thẻ mốc không tồn tại / ở cột khác / ở cột Xong → đầu cột, 200 (AC-04.1c, BR-06).
- [x] **Q-QA-08** – "Sắp đến hạn" khi `bây giờ ≤ hạn ≤ bây giờ + 2 giờ`; việc Xong không có nhãn hạn; lọc Hôm nay / 7 ngày tới / Không có hạn áp cả cột Xong, chỉ Quá hạn loại Xong (AC-01.2, AC-01.3, BR-08, BR-10).
- [x] **Q-QA-09** – Seed giữ đơn mẫu đang được việc thật gắn, in cảnh báo (BR-16).
- [x] **Q-QA-10** – Ô "Người làm" của Quản lý demo không lọc; lưu người không phải seed → hiện câu demo (AC-06.2).
- [x] **Q-QA-11** – Đếm độ dài theo `.length` (BR-04).
- [x] **Q-QA-12** – Danh sách người làm với mã cụm sai → 400 (BR-10).
- [x] **Q-QA-13** – Nhân viên chuyển sang chính trạng thái hiện tại → 422 `TASK_TRANSITION_INVALID` (AC-05.3, BR-02).

## 6. Sửa theo review (2026-11-25)

Chủ dự án đồng ý các đề xuất sau review bảo mật / review code (`progress.md` mục "Quyết định sau review"). BR / AC ở trên giữ nguyên chữ; quy tắc dưới đây **bổ sung** và được ưu tiên khi khác.

- [x] **M-1 (BR-11, AC-05.1)** – `/staff/tasks` nhóm Xong: việc xong trong 7 ngày gần nhất, **tối đa 50 việc** mới xong nhất. API trả thêm tổng số việc Xong trong 7 ngày để giao diện hiện "còn n việc" khi nhiều hơn 50.
- [x] **M-2 (BR-11, BR-15)** – Bản demo (`DEMO_READONLY_EMAILS` khác rỗng): số việc **chưa Xong do tài khoản seed tạo** tối đa **50**. Tạo việc bằng tài khoản seed, hoặc đưa một việc do tài khoản seed tạo ra khỏi Xong (mọi đường: kéo / menu, đổi hoặc bỏ người làm, Nhân viên Hoàn tác – kể cả khi người thao tác là Quản lý thật) khi đã đủ 50 → 422 `TASK_LIMIT_REACHED` "Bản demo đã đạt giới hạn 50 công việc chưa xong"; việc không đổi. Giới hạn 500 toàn bảng vẫn kiểm trước. Máy dev / bản không phải demo: không có giới hạn này.
- [x] **M-3 (BR-15)** – Người xem là tài khoản demo (Quản lý hoặc Nhân viên) **không thấy mô tả** của việc không do tài khoản seed tạo: API trả `description: null` kèm `descriptionHidden: true` (chi tiết việc, response ghi, Việc của tôi). Tiêu đề, gắn kèm, hạn, người làm vẫn hiện.
- [x] **L-5 (BR-11)** – Bảng Quản lý không trả mô tả trên thẻ; mô tả chỉ có khi mở chi tiết việc.
- [x] **Gợi ý 2 (BR-03)** – Bỏ gắn kèm (sân / đơn → không gắn) không kiểm lại người làm: người làm đã ngừng hoạt động vẫn bỏ gắn được.
- [x] **Gợi ý 3 (BR-07)** – Lưu sửa mà mọi trường gửi lên bằng giá trị đang lưu → coi như không đổi: không ghi, không tăng phiên bản (không gây 409 cho người khác).
