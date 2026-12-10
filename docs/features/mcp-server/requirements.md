# Yêu cầu: MCP server

- **Slug:** `mcp-server` · **Trạng thái:** Đã duyệt (2026-12-10, giữ mọi phương án đề xuất Q1–Q10; bổ sung 7 quyết định từ câu hỏi QA cùng ngày, mục 4 Q11) · **Màn hình:** không có route mới; thêm mục "Kết nối ứng dụng AI (MCP)" trong `/account`
- **Nguồn:** roadmap bước 25. Dùng lại bộ tool bước 24 (`api/src/modules/ai/tools`, ADR-0023) và service có sẵn của các chức năng staff-schedule, tasks, admin-dashboard, admin-calendar-dnd, my-account.
- **Liên quan:** ai-assistant BR-02, BR-05 (tool gọi service có sẵn, quyền theo người đang dùng); staff-schedule BR-01–BR-04, BR-14; tasks BR-01–BR-05, BR-07–BR-09, BR-11, BR-15; admin-dashboard BR-02–BR-06, BR-12; people BR-12 (tài khoản demo); ADR-0008 (`token_version`), ADR-0011 (phân quyền theo cụm), ADR-0023 (tool ghi qua MCP cần ADR riêng).
- **Tên tool trong tài liệu này là tên gợi ý**; Tech Lead chốt tên và cách nối.

## 1. User story và tiêu chí chấp nhận

### US-01: Tạo và quản lý token cá nhân
**Là** Khách hàng, Nhân viên hoặc Quản lý đã đăng nhập, **tôi muốn** tạo token cá nhân trong `/account` **để** cho Claude Desktop / IDE trên máy của tôi đọc dữ liệu của tôi mà không phải đưa mật khẩu.

- **AC-01.1** Given đang ở `/account` When bấm "Tạo token", nhập tên "Laptop công ty", chọn loại "Chỉ đọc", hạn 30 ngày, bấm "Tạo" Then hộp thoại hiện token đầy đủ **một lần duy nhất**, nút "Sao chép", đoạn cấu hình JSON mẫu cho Claude Desktop và cho IDE (đã điền token và địa chỉ máy chủ), câu cảnh báo "Token chỉ hiện một lần. Hãy lưu lại ngay, không chia sẻ cho người khác" (BR-02, BR-03).
- **AC-01.2** Given đã tạo token When đóng hộp thoại và tải lại trang Then danh sách chỉ hiện tên, loại (Chỉ đọc / Đọc và ghi), 4 ký tự cuối, ngày tạo, ngày hết hạn, lần dùng gần nhất ("Chưa dùng" nếu chưa); không có cách xem lại token đầy đủ.
- **AC-01.3** (dữ liệu sai) Tên rỗng / quá 50 ký tự, loại hoặc hạn không thuộc danh sách → báo lỗi dưới trường, không tạo. Hạn phải là **số** 30 hoặc 90; gửi chuỗi (`"30"`), `null` hay số khác → 400, không tự ép kiểu. Đã có **5** token còn hiệu lực → "Bạn đã có tối đa 5 token. Hãy thu hồi token không dùng trước khi tạo mới" (`MCP_TOKEN_LIMIT`).
- **AC-01.4** When bấm "Thu hồi" và xác nhận Then token biến khỏi danh sách; request MCP kế tiếp dùng token đó nhận lỗi xác thực (AC-02.3). Thu hồi token không thuộc mình (sửa id) → 404 như không tồn tại.
- **AC-01.5** (không có quyền) Chưa đăng nhập gọi API tạo / liệt kê / thu hồi → 401. Tài khoản demo dùng chung (`DEMO_READONLY_EMAILS`) bấm "Tạo token" → 403 `DEMO_ACCOUNT_READONLY` "Tài khoản demo không tạo được token. Hãy chạy dự án trên máy theo README để thử MCP" (BR-04, Q4).
- **AC-01.6** Mục MCP có đủ 4 trạng thái (tải, lỗi + "Thử lại", rỗng kèm hướng dẫn "Chưa có token nào. Tạo token để kết nối Claude Desktop hoặc IDE", có dữ liệu); dùng được ở 375px.

### US-02: Kết nối ứng dụng AI và chỉ thấy tool đúng quyền
**Là** người dùng có token, **tôi muốn** dán cấu hình vào Claude Desktop / IDE và thấy ngay các tool hợp với vai trò của mình **để** hỏi bằng câu tự nhiên mà không mở web.

- **AC-02.1** Given token hợp lệ When ứng dụng AI kết nối Then danh sách tool đúng bảng BR-05 theo **vai trò hiện tại trong DB** và **loại token**: token Chỉ đọc không thấy tool ghi.
- **AC-02.2** Given token Chỉ đọc When ứng dụng vẫn gọi tool ghi (gọi thẳng theo tên) Then trả lỗi "Token này chỉ có quyền đọc" (`MCP_TOKEN_READONLY`), không ghi gì. Gọi tool của vai trò khác → lỗi "Không có quyền dùng công cụ này" (`FORBIDDEN`).
- **AC-02.3** (token sai / quá hạn) Thiếu token, token sai, đã thu hồi, đã hết hạn (`bây giờ ≥ expiresAt`), hoặc tài khoản đã ngừng hoạt động → lỗi xác thực "Token không hợp lệ hoặc đã hết hạn. Hãy tạo token mới trong Tài khoản" (401), không lộ token đó có tồn tại hay không. Tên scheme trong header `Authorization` **không phân biệt hoa thường** (`Bearer`, `bearer`, `BEARER` đều nhận, theo RFC 7235); phần token **phân biệt hoa thường** (đổi hoa / thường một ký tự → 401).
- **AC-02.4** (đổi vai trò / cụm) Quản lý gỡ Nhân viên khỏi cụm A → lần gọi kế tiếp tool lịch sân không còn cụm A (kiểm quyền ở mỗi lần gọi, không lưu quyền trong token).
- **AC-02.5** (giới hạn) Vượt giới hạn BR-08 → lỗi "Bạn gọi quá nhiều lần, vui lòng thử lại sau ít phút" (`TOO_MANY_REQUESTS`).
- **AC-02.6** Mỗi lần gọi thành công cập nhật "lần dùng gần nhất" của token (độ chính xác tới phút là đủ).
- **AC-02.7** (phương thức sai) `GET` / `DELETE` tới endpoint MCP → **luôn 405**, có token hay không, token đúng hay sai. Kiểm sau công tắc và nguồn gọi: tính năng tắt → 503, `Origin` lạ → 403 trước.

### US-03: Nhân viên xem lịch sân hôm nay và việc của tôi
**Là** Nhân viên, **tôi muốn** hỏi "hôm nay sân 2 có ai đặt lúc 18:00 không", "tôi còn việc gì" **để** nắm ca làm mà không mở web trên điện thoại.

- **AC-03.1** When gọi `lich_san_hom_nay` Then trả các đơn chưa huỷ hôm nay (giờ VN) của các cụm được gán, mỗi đơn: mã đơn, cụm, sân, giờ bắt đầu – kết thúc 24h, họ tên khách, tổng tiền `120.000 ₫`, trạng thái tiếng Việt, nhãn "Định kỳ k/n"; **không** trả SĐT, email (BR-06, Q5). Cùng dữ liệu với `/staff` cho cùng thời điểm.
- **AC-03.2** (không có quyền) Hỏi cụm không được gán hoặc ngày khác hôm nay → lỗi "Bạn chỉ xem được lịch hôm nay của cụm được gán" (staff-schedule BR-01, BR-14). Chưa được gán cụm nào → trả danh sách rỗng kèm câu "Bạn chưa được gán cụm sân nào".
- **AC-03.3** When gọi `viec_cua_toi` Then trả việc đang giao cho mình ở Đã giao / Đang làm (+ tối đa 10 việc Xong gần nhất): tiêu đề, trạng thái, hạn `dd/MM/yyyy HH:mm`, nhãn "Quá hạn", sân / đơn gắn kèm (tasks BR-09).
- **AC-03.4** Given token Đọc và ghi When gọi `cap_nhat_viec` chuyển việc của mình Đã giao → Đang làm → Xong Then đổi trạng thái theo đúng service hiện có (có kiểm phiên bản, tasks BR-07); việc của người khác / không tồn tại → "Không tìm thấy công việc" (`TASK_NOT_FOUND`); việc vừa bị sửa → "Công việc vừa được người khác cập nhật" (`TASK_CHANGED`), không ghi (Q3).
- **AC-03.5** Không có tool check-in, huỷ, đặt hộ cho Nhân viên; hỏi check-in → tool trả liên kết `/staff` (BR-07).

### US-04: Quản lý xem lịch tổng và báo cáo ngày
**Là** Quản lý, **tôi muốn** hỏi "báo cáo hôm qua cụm ABC" hoặc "lịch tối thứ 7 còn trống sân nào" **để** nắm tình hình kinh doanh nhanh trong IDE / Claude Desktop.

- **AC-04.1** When gọi `bao_cao_ngay` với một ngày (mặc định hôm nay giờ VN) và cụm tuỳ chọn Then trả nội dung BR-09. Khi `ngay` là **hôm nay**: mọi số **bằng đúng** số trên `/admin` cùng cụm (dùng chung service thống kê). Khi `ngay` là ngày cũ: số doanh thu / đơn / lấp đầy là của ngày đó; **số việc là số tại lúc hỏi** (không có lịch sử trạng thái việc), kết quả kèm ghi chú nói rõ điều này; không bắt buộc khớp `/admin`.
- **AC-04.2** When gọi `lich_tong` cho khoảng ngày và cụm tuỳ chọn Then trả đơn chưa huỷ theo sân × giờ (mã đơn, sân, giờ, họ tên khách, tổng tiền, trạng thái), không SĐT / email (BR-06).
- **AC-04.3** (dữ liệu sai) Ngày ngoài khoảng cho phép (BR-09, BR-10), khoảng quá **7** ngày (tính cả ngày đầu và ngày cuối: 01→07 hợp lệ, 01→08 là 8 ngày → lỗi), cụm không tồn tại → lỗi tiếng Việt nêu rõ giới hạn, không trả dữ liệu đoán.
- **AC-04.4** (không có quyền) Token của Khách hàng / Nhân viên không thấy và không gọi được hai tool này (AC-02.2).

### US-05: Quản lý tạo và giao công việc
**Là** Quản lý, **tôi muốn** nói "tạo việc sửa lưới sân 3 cụm ABC, giao cho Minh, hạn 17:00 mai" **để** giao việc ngay khi đang làm việc khác.

- **AC-05.1** Given token Đọc và ghi When gọi `tao_viec` với tiêu đề, mô tả, sân hoặc mã đơn, người làm, hạn (tuỳ chọn) Then tạo việc qua đúng service tạo việc của Kanban: có người làm → cột Đã giao, không có → cột Mới, vào đầu cột; trả mã việc + liên kết `/admin/tasks`. Việc hiện trên Kanban ở lần tải kế tiếp (tasks BR-13).
- **AC-05.2** Khi cần chọn người làm, `danh_sach_nhan_vien` trả tên + mã của Nhân viên đang hoạt động hợp lệ cho sân đó (tasks BR-03); tên trùng nhiều người → tool trả danh sách để người dùng chọn, không tự chọn.
- **AC-05.3** (dữ liệu sai) Tiêu đề ngoài 3–120 ký tự, mô tả > 2.000 ký tự, gắn cả sân lẫn đơn, hạn không sau bây giờ hoặc quá 90 ngày, người làm không được gán cụm của sân → lỗi đúng mã của Kanban (`TASK_COURT_NOT_FOUND`, `TASK_BOOKING_CANCELLED`…), không tạo (tasks BR-03–BR-05, BR-08). Đã đủ 500 việc chưa Xong → lỗi giới hạn như Kanban (tasks BR-11).
- **AC-05.4** (không có quyền) Token Chỉ đọc → `MCP_TOKEN_READONLY`; token Nhân viên / Khách → `FORBIDDEN`. Người tạo việc (`createdBy`) luôn là chủ token, không nhận từ tham số.
- **AC-05.5** Không có tool sửa, xoá, kéo thả việc; hỏi những thao tác đó → tool trả liên kết `/admin/tasks` (BR-07).

### US-06: Khách hàng tra cứu sân và đơn của mình
**Là** Khách hàng, **tôi muốn** hỏi Claude Desktop "tối mai còn sân pickleball nào quận 7" và "tuần này tôi có lịch gì" **để** tra nhanh mà không mở web.

- **AC-06.1** Token Khách hàng thấy `tim_san`, `gio_trong`, `bao_gia`, `chinh_sach`, `don_cua_toi`; kết quả giống hệt tool bước 24 (cùng giới hạn: ngày trong 13 ngày tới, 1–4 giờ, mốc 30 phút; tối đa 10 đơn sắp tới) (ai-assistant BR-02).
- **AC-06.2** Đặt / huỷ: không có tool ghi; kết quả giờ trống / báo giá kèm liên kết "Đặt trên web" (`/booking/new` điền sẵn sân, giờ), đơn kèm liên kết `/account/bookings` để huỷ (BR-07).
- **AC-06.3** (không có quyền) Chỉ thấy đơn của chính chủ token; mã đơn của người khác → "Không tìm thấy đơn" (ai-assistant BR-05).

## 2. Quy tắc nghiệp vụ

| Mã | Quy tắc |
| --- | --- |
| BR-01 | **Không tốn phí AI phía máy chủ:** máy chủ chỉ cung cấp tool; mô hình chạy ở ứng dụng của người dùng (Claude Desktop, IDE…). MCP **không** dùng `ANTHROPIC_API_KEY`, không tính vào lượt / ngân sách AI của bước 24. Công tắc riêng `MCP_ENABLED` (mặc định tắt ở dev / test); tắt → mục MCP trong `/account` hiện "Kết nối ứng dụng AI đang tạm tắt", endpoint MCP trả lỗi 503 tiếng Việt. |
| BR-02 | **Token cá nhân:** mọi vai trò đã đăng nhập tự tạo cho chính mình (Q1). Tên 1–50 ký tự (cắt khoảng trắng). Loại: **Chỉ đọc** (mặc định) hoặc **Đọc và ghi**. Hạn: **30** ngày (mặc định) hoặc **90** ngày; không có token vĩnh viễn (Q2). Tối đa **5** token còn hiệu lực / người (token hết hạn hoặc đã thu hồi không tính). Token có tiền tố nhận diện cố định (vd `sfm_pat_`) để công cụ quét bí mật (gitleaks) bắt được khi lỡ commit. |
| BR-03 | **Lưu và hiển thị:** máy chủ chỉ lưu **bản băm** của token, không lưu bản gốc; token đầy đủ chỉ trả **một lần** trong response tạo. Danh sách hiện tên, loại, 4 ký tự cuối, ngày tạo, hạn, lần dùng gần nhất. Thu hồi có hiệu lực ngay ở request kế tiếp. Token hết hạn vẫn hiện nhãn "Đã hết hạn" **30** ngày rồi ẩn; token đã thu hồi ẩn ngay. Không sửa được loại / hạn của token đã tạo (tạo token mới). |
| BR-04 | **Vòng đời theo tài khoản:** tài khoản ngừng hoạt động → mọi token bị từ chối (mở lại tài khoản thì token còn hạn dùng lại được). Đổi mật khẩu → **thu hồi mọi token** của người đó, form đổi mật khẩu báo trước "Đổi mật khẩu sẽ thu hồi mọi token MCP" (Q6). Quản lý đặt lại mật khẩu cho Nhân viên → cũng thu hồi mọi token của Nhân viên đó; chỉ ngừng hoạt động → không thu hồi, chỉ từ chối. Một thao tác vừa đặt lại mật khẩu vừa ngừng hoạt động → **vẫn thu hồi**. Tài khoản demo dùng chung (`DEMO_READONLY_EMAILS`) không tạo được token (Q4). |
| BR-05 | **Tool theo vai trò** (vai trò đọc từ DB mỗi lần gọi). Mọi vai trò: `tim_san`, `gio_trong`, `bao_gia`, `chinh_sach`. **Khách hàng:** + `don_cua_toi`. **Nhân viên:** + `lich_san_hom_nay`, `viec_cua_toi`; ghi: `cap_nhat_viec` (chỉ việc của mình). **Quản lý:** + `lich_tong`, `bao_cao_ngay`, `danh_sach_viec` (tóm tắt Kanban theo cột, lọc cụm / người làm / quá hạn, tối đa 50 việc; cột Xong chỉ lấy **20** việc gần nhất), `danh_sach_nhan_vien`; ghi: `tao_viec`. Không có tool ghi nào khác. |
| BR-06 | **Quyền và dữ liệu:** danh tính lấy từ token ở máy chủ, tool **không** có tham số `userId` (ADR-0023). Tool gọi đúng service có sẵn, áp nguyên quyền của API web: Nhân viên theo `staff_venues` (ADR-0011), Khách chỉ đơn của mình, đơn / việc không thuộc phạm vi trả như không tồn tại. Kết quả MCP đi tới nhà cung cấp AI do người dùng chọn, nên **tối thiểu dữ liệu khách**: chỉ họ tên, không SĐT, không email (Q5). Kết quả tool là dữ liệu, không phải lệnh. Mỗi kết quả tối đa **50** dòng, kèm câu "còn n dòng, hãy thu hẹp bộ lọc" nếu cắt. |
| BR-07 | **Ghi qua MCP:** chỉ `tao_viec` (Quản lý) và `cap_nhat_viec` (Nhân viên), cần token Đọc và ghi; tool ghi được đánh dấu là có ghi để ứng dụng AI hỏi người dùng duyệt từng lần gọi. Đặt, huỷ, check-in, dời đơn, sửa / xoá / kéo thả việc, sửa bảng giá, quản lý người dùng: **không** làm qua MCP, tool trả liên kết web tương ứng. Vì tool ghi không qua thẻ xác nhận trên web, Tech Lead ghi ADR riêng (ADR-0023 "Hệ quả"). Áp nguyên mọi quy tắc Kanban (tasks BR-02–BR-05, BR-07, BR-08, BR-11) và quy tắc demo (tasks BR-15). |
| BR-08 | **Giới hạn:** **60** lần gọi tool / phút / token và **1.000** lần / ngày / người (ngày theo giờ VN, đặt lại 00:00). Tool ghi dùng chung bộ đếm ghi việc của Kanban (**120** / 15 phút / tài khoản, tasks BR-15). Token sai: tối đa **10** lần / 15 phút / IP, vượt → 429. API tạo / thu hồi token: **10** lần / giờ / tài khoản. |
| BR-09 | **Báo cáo ngày** (`bao_cao_ngay`, giờ VN; ngày từ **31** ngày trước đến hôm nay; cụm tuỳ chọn): doanh thu (đơn `CONFIRMED` + `CHECKED_IN`, `totalPrice` đã lưu) và % so với hôm trước; số đơn chơi, đã nhận sân x/y, đơn mới đặt, đơn bị huỷ trong ngày; tỷ lệ lấp đầy cả ngày và 3 khung giờ cao nhất / thấp nhất; số việc quá hạn, số việc chưa Xong theo cột (luôn là số **tại lúc hỏi**, kể cả khi xem ngày cũ, kèm ghi chú). Định nghĩa từng số theo admin-dashboard BR-02–BR-06, BR-12. Tiền `1.250.000 ₫`, ngày `dd/MM/yyyy`, giờ 24h (Q7). |
| BR-10 | **Khoảng ngày:** `lich_san_hom_nay` chỉ hôm nay (staff-schedule BR-02, BR-14). `lich_tong`: từ **30** ngày trước đến **13** ngày tới, mỗi lần tối đa **7** ngày tính cả ngày đầu và ngày cuối (`den_ngay − tu_ngay ≤ 6`). Khách: như bước 24 (hôm nay đến 13 ngày tới). Ngày giờ hiểu và trả theo Asia/Ho_Chi_Minh. |
| BR-11 | **Log và riêng tư:** log mỗi lần gọi chỉ ghi siêu dữ liệu: thời điểm, id token (không phải giá trị), id người dùng, vai trò, tên tool, kết quả / mã lỗi, thời gian xử lý. **Không** ghi token, không ghi tham số tự do (tiêu đề, mô tả việc), không ghi dữ liệu trả về. Cập nhật `/chinh-sach-bao-mat`: dữ liệu lấy qua token đi tới ứng dụng AI người dùng tự chọn; người dùng tự giữ bí mật token và thu hồi khi lộ. |
| BR-12 | **Hướng dẫn kết nối** trong `/account`: địa chỉ máy chủ MCP, đoạn JSON mẫu cho Claude Desktop và cho IDE (VS Code / Claude Code), 3 câu hỏi thử theo vai trò (vd Nhân viên: "Hôm nay cụm của tôi có bao nhiêu đơn?"). Cách kết nối (máy chủ từ xa qua HTTP hay gói chạy trên máy) do Tech Lead chọn (Q8). |

**Ngoài phạm vi:** MCP cho khách chưa đăng nhập, OAuth / đăng nhập bằng trình duyệt từ ứng dụng AI, đặt / huỷ / check-in / dời đơn qua MCP, sửa / xoá / kéo thả việc qua MCP, prompt hay mô hình chạy ở máy chủ, Quản lý xem / thu hồi token của người khác, thông báo real-time qua MCP.

## 3. Sơ đồ luồng

```mermaid
flowchart TD
    A[Ứng dụng AI gọi tool kèm token] --> B{MCP_ENABLED?}
    B -- Không --> B1[503: Kết nối ứng dụng AI đang tạm tắt]
    B -- Có --> M{Phương thức POST?}
    M -- GET / DELETE --> M1[405 + Allow: POST, không xét token]
    M -- POST --> C{Quá 10 lần token sai / 15 phút / IP?}
    C -- Có --> C1[429 TOO_MANY_REQUESTS]
    C -- Không --> D{Scheme Bearer bất kể hoa thường, token đúng, chưa thu hồi, chưa hết hạn, tài khoản hoạt động?}
    D -- Không --> D1[401: Token không hợp lệ hoặc đã hết hạn]
    D -- Có --> E{Còn trong 60 / phút và 1.000 / ngày?}
    E -- Không --> C1
    E -- Có --> F{Tool thuộc vai trò hiện tại?}
    F -- Không --> F1[FORBIDDEN: Không có quyền dùng công cụ này]
    F -- Có --> G{Tool ghi?}
    G -- Có, token Chỉ đọc --> G1[MCP_TOKEN_READONLY]
    G -- Có, token Đọc và ghi --> H{Tham số hợp lệ theo schema?}
    G -- Không --> H
    H -- Không --> H1[Lỗi tham số tiếng Việt, không gọi service]
    H -- Có --> I[Gọi service có sẵn với quyền chủ token]
    I -- Ngoài phạm vi: cụm không gán, đơn / việc không thuộc mình --> I1[Như không tồn tại / chỉ xem cụm được gán]
    I -- Lỗi nghiệp vụ: TASK_CHANGED, giới hạn 500 việc, demo... --> I2[Trả mã lỗi + câu tiếng Việt, không ghi]
    I -- Thành công --> J[Trả dữ liệu tối đa 50 dòng, cập nhật lần dùng gần nhất, log siêu dữ liệu]
```

## 4. Câu hỏi mở

- [x] **Q1 – Ai được tạo token?** Đề xuất BA: cả 3 vai trò; Khách hàng chỉ có tool đọc (BR-05). Hay chỉ Nhân viên / Quản lý (đúng trọng tâm roadmap, bớt việc và bớt rủi ro)? **Đã chốt: theo đề xuất (2026-12-10).**
- [x] **Q2 – Hạn và số lượng token:** đề xuất chọn 30 / 90 ngày, tối đa 5 token còn hiệu lực / người, không có token vĩnh viễn. Đồng ý? **Đã chốt: theo đề xuất (2026-12-10).**
- [x] **Q3 – Nhân viên có tool ghi `cap_nhat_viec` không?** Đề xuất: có (chỉ việc của mình, cần token Đọc và ghi), vì Nhân viên không tạo việc được (tasks BR-01) nên nếu bỏ thì token ghi của Nhân viên vô nghĩa. Hay giữ đúng roadmap: ghi chỉ có `tao_viec` của Quản lý? **Đã chốt: theo đề xuất (2026-12-10).**
- [x] **Q4 – Tài khoản demo dùng chung:** đề xuất **không** cho tạo token (người xem demo thấy và thu hồi được token của nhau; token lộ thì ai cũng đọc được dữ liệu demo), README hướng dẫn thử MCP trên máy. Phương án khác: cho demo tạo token **Chỉ đọc, hạn 1 ngày** để nhà tuyển dụng thử ngay trên link demo. **Đã chốt: theo đề xuất (2026-12-10).**
- [x] **Q5 – Dữ liệu khách qua MCP:** đề xuất chỉ trả họ tên, không SĐT / email, vì dữ liệu đi tới nhà cung cấp AI bên ngoài. Nhân viên có cần SĐT để gọi khách đến muộn không (khi đó họ mở `/staff`)? **Đã chốt: theo đề xuất (2026-12-10).**
- [x] **Q6 – Đổi mật khẩu có thu hồi mọi token không?** Đề xuất: có (an toàn khi nghi lộ tài khoản, nhất quán ADR-0008). Phương án khác: giữ token, chỉ đăng xuất phiên web; người dùng tự thu hồi. **Đã chốt: theo đề xuất (2026-12-10).**
- [x] **Q7 – Nội dung báo cáo ngày:** BR-09 đủ chưa? Có cần thêm "so với cùng thứ tuần trước", top sân doanh thu cao nhất, hay báo cáo tuần? **Đã chốt: theo đề xuất (2026-12-10).**
- [x] **Q8 (kỹ thuật, Tech Lead chọn) – Cách kết nối:** (a) máy chủ MCP từ xa qua HTTP (Streamable HTTP) gắn trong `api/`, ứng dụng AI gửi `Authorization: Bearer <token>` – không cần cài gì, dùng được với bản deploy; hay (b) gói chạy trên máy (stdio) gọi API qua HTTP – cần Node trên máy người dùng. BA nghiêng về (a). Ảnh hưởng tới đoạn JSON mẫu ở BR-12 và rate limit theo IP. **Đã chốt: theo đề xuất (2026-12-10).**
- [x] **Q9 – Chống tạo trùng khi ứng dụng AI gọi lại `tao_viec`:** chấp nhận có thể trùng (người dùng đã duyệt từng lần gọi, xoá trên Kanban), hay cần khoá chống lặp (vd cùng token + cùng tiêu đề trong 60 giây trả lại việc vừa tạo)? **Đã chốt: theo đề xuất (2026-12-10).**
- [x] **Q10 – Tạo token có cần nhập lại mật khẩu không?** Đề xuất: không (đã đăng nhập là đủ, giống tạo token ở nhiều dịch vụ trong phiên mới). Chặt hơn: bắt nhập mật khẩu hiện tại khi tạo token Đọc và ghi. **Đã chốt: theo đề xuất (2026-12-10).**
- [x] **Q11 – 7 câu hỏi của QA (test-cases.md):** (1) `lich_tong` tối đa 7 ngày tính cả hai đầu; (2) GET / DELETE endpoint MCP luôn 405, sau cổng 503 / 403; (3) **đổi so với đề xuất QA:** scheme `Bearer` không phân biệt hoa thường, token phân biệt hoa thường; (4) `expiresInDays` phải là số, chuỗi → 400; (5) `bao_cao_ngay` chỉ bắt buộc khớp `/admin` khi `ngay` là hôm nay, ngày cũ số việc là số tại lúc hỏi; (6) một thao tác vừa đặt lại mật khẩu vừa ngừng hoạt động vẫn thu hồi token; (7) `danh_sach_viec` cột Xong chỉ 20 việc gần nhất. **Đã chốt (2026-12-10).**
