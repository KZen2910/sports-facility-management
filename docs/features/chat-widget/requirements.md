# Yêu cầu: Widget chat và linh vật Rái Cá

- **Slug:** `chat-widget` · **Trạng thái:** Đã duyệt (2026-11-29) · **Màn hình:** nút nổi + khung chat trên mọi trang (trừ trang ở BR-02); không có route mới
- **Nguồn:** roadmap bản 2, bước 15. Quyết định chủ dự án đã chốt 2026-11-29 (linh vật, biểu cảm, kích thước widget, bot chưa dùng AI, lazy-load Three.js, accessibility) ghi nguyên trong mục 2, không mở lại.
- **Liên quan:** nội dung trả lời khớp `/chinh-sach-huy-don`, `/dieu-khoan-su-dung`, `/chinh-sach-bao-mat`, quy tắc đặt sân (booking BR-02, BR-03), đặt định kỳ (recurring-booking BR-02, BR-06, ADR-0010), mã QR check-in (ui-polish đợt 6, ADR-0015). Giao diện sáng / tối dùng chung `lib/theme.ts`. Bước này **không có API mới, không đổi database**.
- **Figma:** 2–3 ảnh concept linh vật (hình dáng, màu) và khung widget ở 3 trạng thái: đóng (nút nổi), mở trên máy tính, mở toàn màn hình trên điện thoại 375px.

## 1. User story và tiêu chí chấp nhận

### US-01: Mở và đóng widget trên mọi trang
**Là** Khách hàng (kể cả chưa đăng nhập), Nhân viên hoặc Quản lý, **tôi muốn** bấm nút Rái Cá ở góc màn hình để mở khung chat **để** hỏi nhanh mà không rời trang đang xem.

- **AC-01.1** Given đang ở `/`, `/venues`, `/venues/[slug]`, `/account`, `/staff`, `/admin` (đã hoặc chưa đăng nhập) Then thấy nút nổi tròn hình Rái Cá ở góc dưới bên phải, cách mép 16px, vùng bấm ≥ 48×48px, `aria-label` "Mở trò chuyện với Rái Cá" (BR-01).
- **AC-01.2** Given màn hình ≥ 640px When bấm nút nổi Then khung chat ~380×600px mở phía trên nút (không che hết trang), đầu khung có linh vật, tên "Rái Cá", nút đóng (`aria-label` "Đóng trò chuyện"); trang phía sau vẫn cuộn và dùng được (BR-03).
- **AC-01.3** Given màn hình < 640px (kiểm ở 375px) When bấm nút nổi Then khung chat phủ toàn màn hình, focus bị giữ trong khung (Tab / Shift+Tab chỉ đi vòng trong khung), trang phía sau không cuộn (BR-03, BR-12). Ngưỡng chỉ xét chiều rộng: điện thoại xoay ngang 667×375 dùng chế độ khung (cao = 375 − 96 = 279px), vẫn thấy ô nhập và gửi được (BR-03).
- **AC-01.4** When bấm nút đóng hoặc nhấn `Esc` Then khung đóng, focus trở về nút nổi. Chuyển sang trang khác trong cùng tab thì khung giữ nguyên trạng thái mở / đóng và lịch sử chat (BR-09). Đóng khung khi Rái Cá đang nghĩ / đang gõ chữ thì bot dừng ngay (huỷ mọi hẹn giờ), không chạy tiếp nền, không báo lỗi; mở lại khung thì bot trả lời bù câu hỏi chưa được trả lời, người dùng thấy câu trả lời đầy đủ (Q6). Sang trang ẩn widget (BR-02) rồi quay lại thì khung **đóng**, hội thoại **giữ nguyên** (Q7).
- **AC-01.5** Given trang có thanh hành động dính đáy màn hình (vd nút "Xác nhận đặt" trên `/booking/new` ở điện thoại) Then nút nổi nằm phía trên thanh đó, không che nút nào của trang (BR-01).
- **AC-01.6** Given mở `/staff/scan` hoặc `/offline` Then không có nút nổi (BR-02).

### US-02: Chọn câu hỏi soạn sẵn
**Là** Khách hàng, **tôi muốn** chọn câu hỏi trong menu **để** biết ngay chính sách huỷ, cách đặt sân, đặt định kỳ, mã QR check-in, liên hệ.

- **AC-02.1** Given mở widget lần đầu trong tab When khung hiện Then Rái Cá vẫy tay và chào "Chào bạn, mình là Rái Cá! Bạn cần mình giúp gì nào?" (đã đăng nhập: "Chào <tên>, …"; tên rỗng hoặc chỉ khoảng trắng thì dùng "Chào bạn, …"; tên hiện nguyên chữ theo BR-10), bên dưới là menu nút theo vai trò (BR-05).
- **AC-02.2** When bấm "Chính sách huỷ đơn" Then câu hỏi hiện như tin của người dùng, Rái Cá chuyển "đang nghĩ" rồi "đang trả lời" (miệng mấp máy khi chữ hiện dần), nội dung gồm: huỷ được khi còn **ít nhất 24 giờ** trước giờ chơi (giờ Việt Nam) trong Đơn của tôi; đơn định kỳ huỷ từng buổi hoặc "Huỷ cả chuỗi"; sân có thể huỷ hộ và ghi lý do; không thu phí huỷ, không thanh toán online; kèm nút "Xem chính sách huỷ đơn" mở `/chinh-sach-huy-don` (BR-06, BR-07).
- **AC-02.3** Mỗi câu trả lời kết thúc bằng gợi ý "Bạn muốn hỏi thêm gì không?" và menu hiện lại; Rái Cá chuyển "vui" khi trả lời xong (BR-04).
- **AC-02.4** (chưa đăng nhập) Given chưa đăng nhập When bấm nút liên kết "Mở Đơn của tôi" trong câu trả lời Then chuyển tới `/login`, đăng nhập xong quay lại `/account/bookings` (theo auth BR-12); widget không tự hiện dữ liệu đơn nào (BR-07).
- **AC-02.5** (không có quyền) Menu của Khách hàng không có mục của Nhân viên / Quản lý và ngược lại; gõ tay đúng từ khoá của vai trò khác (vd khách gõ "quét QR") chỉ nhận câu trả lời dành cho vai trò mình (vd cách đưa mã QR cho nhân viên), không có liên kết tới `/staff` hay `/admin` (BR-05).
- **AC-02.6** When bấm "Gặp nhân viên" Then Rái Cá (biểu cảm xin lỗi) trả "Tính năng chat trực tiếp với nhân viên sắp có. Trong lúc chờ, bạn xem mục Liên hệ nhé" kèm nút "Liên hệ"; không gửi gì lên máy chủ (BR-11, Q2).

### US-03: Gõ câu hỏi tự do
**Là** Khách hàng, **tôi muốn** gõ câu hỏi bằng lời của mình **để** không phải tìm trong menu.

- **AC-03.1** When gõ "huy don truoc may tieng" (không dấu) và nhấn Enter Then nhận đúng câu trả lời "Chính sách huỷ đơn" như AC-02.2 (so khớp không phân biệt hoa thường, có dấu / không dấu, BR-08).
- **AC-03.2** When gõ "đặt sân hằng tuần" Then nhận câu "Đặt định kỳ" (khớp nhiều từ khoá nhất thắng "Cách đặt sân", BR-08).
- **AC-03.3** (không hiểu) When gõ "thời tiết mai thế nào" Then Rái Cá biểu cảm xin lỗi (tai cụp, giọt mồ hôi), trả "Rái Cá chưa hiểu câu này. Bạn chọn một câu bên dưới nhé" và hiện menu (BR-08).
- **AC-03.4** (dữ liệu sai) Ô nhập rỗng hoặc chỉ có khoảng trắng → nút Gửi bị khoá, Enter không gửi. Đủ **200 ký tự** → không gõ thêm được, hiện "Tối đa 200 ký tự"; 199 ký tự chưa hiện thông báo; gửi đúng 200 ký tự được. **Dán** chuỗi dài hơn → tự cắt còn 200 ký tự đầu (không từ chối cả đoạn) và hiện cùng thông báo (BR-08).
- **AC-03.5** (chèn mã) When gõ `<img src=x onerror=alert(1)>` hoặc `**đậm**` Then tin hiện nguyên văn dạng chữ, không chạy script, không thành định dạng; câu trả lời là "chưa hiểu" như AC-03.3 (BR-10).

### US-04: Linh vật Rái Cá có biểu cảm
**Là** Khách hàng, **tôi muốn** thấy Rái Cá phản ứng theo cuộc trò chuyện **để** trải nghiệm vui và biết bot đang làm gì.

- **AC-04.1** Given widget mở, không thao tác Then Rái Cá ở trạng thái **rảnh**: chớp mắt, nhún nhẹ; trên máy tính có chuột, mắt nhìn theo con trỏ (BR-04).
- **AC-04.2** Các trạng thái **rảnh, đang nghĩ, đang trả lời, vui, xin lỗi, vẫy tay, chỉ tay** đều xem được và chuyển qua nhau mượt (không giật hình: kiểm tay, không có khung hình trống khi đổi trạng thái, 3D giữ ≥ 30 FPS sau khi chuyển); có ngôn ngữ cơ thể: nghiêng đầu khi nghĩ, đuôi vẫy khi vui, tung bóng khi rảnh lâu. "Chỉ tay" dùng khi câu trả lời có nút liên kết (chỉ về nút đó) (BR-04).
- **AC-04.3** (dự phòng) Given trình duyệt không hỗ trợ WebGL, **hoặc** bật `prefers-reduced-motion: reduce`, **hoặc** máy yếu (`navigator.hardwareConcurrency` ≤ 4), **hoặc** bật tiết kiệm dữ liệu (`navigator.connection.saveData = true`) (BR-13) When mở widget Then hiện Rái Cá bản 2.5D (SVG) với cùng các trạng thái; không lỗi, không màn trắng. Với `prefers-reduced-motion`, bản 2.5D không nhún / tung bóng, chữ trả lời hiện ngay không chạy dần (BR-13).
- **AC-04.4** (tải 3D lỗi / chậm) Trong lúc tải phần 3D hoặc khi tải thất bại → vẫn hiện bản 2.5D và chat dùng bình thường; tải xong thì đổi sang 3D không nháy (không có khung hình trống), không dời bố cục (CLS của khung = 0) (BR-13).
- **AC-04.5** Linh vật là hình trang trí: có `aria-hidden="true"`, trạng thái không đọc lên cho trình đọc màn hình (nội dung nằm ở tin nhắn).

### US-05: Dùng bằng bàn phím, trình đọc màn hình, giao diện tối
**Là** Khách hàng dùng bàn phím hoặc trình đọc màn hình, **tôi muốn** dùng đủ widget không cần chuột **để** không bị bỏ lại.

- **AC-05.1** Tab tới nút nổi, Enter / Space mở; focus vào ô nhập; trong khung, Tab đi theo thứ tự hiển thị: **Bắt đầu lại → Đóng → nút liên kết trong tin → menu → ô nhập → Gửi** (không dùng `tabindex` dương); vòng focus nhìn rõ ở giao diện sáng và tối (BR-12).
- **AC-05.2** Tin mới của Rái Cá được đọc qua vùng `aria-live="polite"` **một lần, khi đã hiện đủ** (không đọc từng chữ khi chữ chạy dần) (BR-12).
- **AC-05.3** Given đang dùng giao diện tối Then khung chat, bong bóng tin, menu, ô nhập theo màu tối, độ tương phản chữ ≥ 4.5:1; đổi sáng / tối khi widget đang mở thì đổi ngay (BR-12).
- **AC-05.4** Mọi chữ trong widget bằng tiếng Việt; ô nhập có `label` (ẩn được bằng mắt) "Nhập câu hỏi cho Rái Cá".

### US-06: Hiệu năng trang công khai không giảm
**Là** Quản lý (chủ web), **tôi muốn** widget không làm chậm trang **để** điểm Lighthouse và SEO giữ nguyên.

- **AC-06.1** Given chưa bấm nút nổi When tải `/` hoặc `/venues/[slug]` Then trong tab Network không có tệp Three.js / React Three Fiber nào được tải; tệp đó chỉ tải sau lần bấm mở đầu tiên (BR-14).
- **AC-06.2** Lighthouse (chế độ điện thoại) trên `/` và một trang `/venues/[slug]` sau khi thêm widget: Performance, Accessibility, Best Practices, SEO **đều ≥ 90**; CLS không tăng do nút nổi (BR-14).
- **AC-06.3** Nút nổi không chặn hiển thị trang: nội dung server render của trang công khai (h1, metadata, JSON-LD) không đổi khi có widget; trang vẫn đúng một `h1` (khung chat không dùng `h1`).

### US-07: Nhân viên và Quản lý có câu hỏi của mình
**Là** Nhân viên / Quản lý, **tôi muốn** menu có vài câu hướng dẫn công việc của tôi **để** tra nhanh thao tác hay quên.

- **AC-07.1** Given đăng nhập vai trò Nhân viên Then menu có thêm "Quét mã QR check-in" (mở `/staff/scan`, nhắc có ô nhập mã tay khi camera hỏng) và "Việc của tôi" (mở `/staff/tasks`) (BR-05, BR-06).
- **AC-07.2** Given đăng nhập vai trò Quản lý Then menu có thêm "Sửa bảng giá" (mở `/admin/pricing`) và "Giao việc trên Kanban" (mở `/admin/tasks`) (BR-05, BR-06).
- **AC-07.3** (hết phiên) Given phiên đăng nhập hết hạn khi widget đang mở When bấm liên kết tới `/staff/...` hoặc `/admin/...` Then đi qua luồng đăng nhập như hiện có; widget không tự kiểm quyền thay máy chủ (BR-07).

## 2. Quy tắc nghiệp vụ

| Mã | Quy tắc |
| --- | --- |
| BR-01 | **Nút nổi:** góc dưới bên phải, cách mép 16px, vùng bấm ≥ 48×48px, hiện trên mọi trang (kể cả chưa đăng nhập), trừ BR-02. Trang có thanh hành động dính đáy thì nút nằm trên thanh đó. Nút không gây dời bố cục (vị trí cố định). |
| BR-02 | **Trang KHÔNG hiện widget:** `/staff/scan` (camera chiếm màn hình, nút nổi che khung quét) và `/offline` (trang tĩnh, có thể chưa có JS). Danh sách cố định trong một chỗ cấu hình; thêm trang khác cần chủ dự án duyệt (Q1). |
| BR-03 | **Kích thước khung:** màn hình ≥ 640px: ~380×600px (chiều cao tối đa = chiều cao màn hình − 96px), không chặn trang sau. Màn hình < 640px: toàn màn hình, kiểm ở 375px. Ngưỡng **chỉ theo chiều rộng**; xoay ngang (vd 667×375) dùng chế độ khung, cao = min(600px, chiều cao màn hình − 96px). |
| BR-04 | **Linh vật (đã chốt):** rái cá ôm quả bóng đá, tên hiển thị "Rái Cá". 3D kiểu đồ chơi bóng bẩy dựng bằng Three.js (React Three Fiber) từ khối hình học trong code, **không dùng file model ngoài**. Trạng thái: rảnh (chớp mắt, mắt nhìn theo chuột, nhún nhẹ), đang nghĩ, đang trả lời (miệng mấp máy theo chữ hiện ra), vui, xin lỗi (tai cụp, mồ hôi), vẫy tay, chỉ tay; chuyển mượt; ngôn ngữ cơ thể nghiêng đầu, đuôi vẫy, tung bóng. Thời gian "đang nghĩ" 400–800ms; chữ trả lời hiện dần ~40 ký tự/giây (bấm vào tin để hiện ngay). |
| BR-05 | **Menu theo vai trò:** Khách (đã / chưa đăng nhập): Cách đặt sân · Đặt định kỳ · Chính sách huỷ đơn · Mã QR check-in · Giờ mở cửa và giá · Liên hệ · Gặp nhân viên. Nhân viên: thêm Quét mã QR check-in · Việc của tôi. Quản lý: thêm Sửa bảng giá · Giao việc trên Kanban. Vai trò lấy từ phiên hiện có ở frontend; chỉ ảnh hưởng menu hiện ra, không phải cơ chế bảo mật. |
| BR-06 | **Câu trả lời soạn sẵn phải khớp quy tắc đang chạy:** đặt sân – tìm ở `/venues`, chọn cụm, chọn khung trên lưới giờ, đăng nhập, thời lượng **1–4 giờ** theo mốc **30 phút**, ngày từ hôm nay đến **13 ngày tới**, thanh toán tại sân. Định kỳ – chọn "Định kỳ hằng tuần", **2–12 tuần**, ngày bắt đầu trong 14 ngày, có buổi trùng thì **không tạo buổi nào**, tối đa **3 chuỗi** đang hoạt động. Huỷ – như AC-02.2. QR – đơn đã xác nhận có nút "Mã check-in" trong Đơn của tôi và ảnh QR trong email xác nhận, đưa nhân viên quét, mã hết hạn sau giờ kết thúc đơn, có mã chữ để đọc khi máy quét lỗi. Giờ mở cửa và giá – xem trên trang từng cụm sân (mỗi cụm khác nhau), không nêu số cụ thể. Liên hệ – xem Q3. Nội dung nằm trong **một file dữ liệu** để sửa không đụng component; chính sách đổi thì sửa file này cùng trang chính sách. |
| BR-07 | Bot **chỉ trả chữ soạn sẵn và liên kết nội bộ**; không đọc, không hiện dữ liệu đơn / tài khoản, không gọi API. Mỗi câu trả lời có tối đa **2 nút liên kết**, chỉ tới đường dẫn trong danh sách cho phép (`/venues`, `/account/bookings`, ba trang chính sách, các trang ở BR-05); trang cần đăng nhập đi qua luồng đăng nhập sẵn có. |
| BR-08 | **Gõ tự do:** tối đa **200 ký tự**, bỏ khoảng trắng đầu / cuối, rỗng không gửi. Đếm theo độ dài chuỗi của trình duyệt (UTF-16): một emoji thường tính 2 ký tự. Dán quá 200 → cắt còn 200, hiện "Tối đa 200 ký tự". So khớp: chuyển chữ thường, bỏ dấu tiếng Việt (`huỷ` = `huy`), đếm số từ khoá của từng câu soạn sẵn có trong câu gõ; câu có nhiều từ khoá nhất thắng, hoà thì theo thứ tự menu; 0 từ khoá → "chưa hiểu" + menu. Chỉ khớp trong câu hỏi của vai trò hiện tại. |
| BR-09 | **Lịch sử chat lưu `sessionStorage`, không gửi lên máy chủ** (đề xuất BA, chủ dự án đã đồng ý hướng này). Lý do: bot không AI không cần lịch sử ở máy chủ; không phát sinh dữ liệu cá nhân mới nên không phải sửa Chính sách bảo mật; giữ được khi chuyển trang / tải lại trong cùng tab, đóng tab là mất. Giữ tối đa **50 tin** gần nhất. Câu hỏi chưa có trả lời (đóng khung giữa chừng) được trả lời bù khi mở lại (Q6). Đi qua trang ở BR-02 rồi quay lại: khung đóng, lịch sử giữ (Q7). Xoá khi đăng xuất, khi **người dùng của phiên đổi** (khách chưa đăng nhập rồi đăng nhập, hoặc đổi tài khoản – kể cả luồng AC-02.4 "Mở Đơn của tôi" → đăng nhập → quay lại thì lịch sử cũ mất), hoặc bấm "Bắt đầu lại". `sessionStorage` lỗi / bị chặn → widget vẫn chạy, chỉ không nhớ lịch sử. |
| BR-10 | **Chỉ hiển thị chữ:** mọi tin (người dùng và bot) render dạng text, **không** `dangerouslySetInnerHTML`, không Markdown; xuống dòng giữ nguyên. Nút liên kết là thành phần riêng, không phân tích từ chữ. |
| BR-11 | **"Gặp nhân viên"** chỉ là chỗ chừa cho bước 17: bước này hiện trong menu, bấm vào nhận thông báo "sắp có" (AC-02.6), không có hàng đợi, không lưu gì (Q2). |
| BR-12 | **Accessibility:** dùng đủ bằng bàn phím; `Esc` đóng; mở thì focus vào ô nhập, đóng thì trả focus về nút nổi; **focus trap khi toàn màn hình** (< 640px); `aria-live="polite"` cho tin mới (đọc khi tin hiện đủ); khung có `role="dialog"` và tên "Trò chuyện với Rái Cá"; tương phản ≥ 4.5:1 ở cả giao diện sáng và tối. |
| BR-13 | **Dự phòng 2.5D (SVG)** khi: không có WebGL, hoặc `prefers-reduced-motion: reduce`, hoặc máy yếu (`navigator.hardwareConcurrency` ≤ 4 hoặc `deviceMemory` ≤ 2 GB; trình duyệt không có các giá trị này thì không dựa vào), hoặc `navigator.connection.saveData = true` (không có `connection` thì bỏ qua), hoặc dưới 30 khung hình/giây trong 2 giây đầu (theo QT-3 design), hoặc tải phần 3D lỗi. **Đo FPS hoãn khi tab ẩn**, không kết luận "máy yếu" vì tab bị ẩn. Bản 2.5D có đủ 7 trạng thái ở mức đơn giản; khi reduced-motion thì không chuyển động lớn. |
| BR-14 | **Hiệu năng:** Three.js / React Three Fiber và cảnh 3D **chỉ tải sau lần bấm mở đầu tiên** (tách chunk); nút nổi đóng không kéo theo thư viện 3D. Lighthouse điện thoại trên `/` và `/venues/[slug]` giữ **≥ 90** ở cả 4 hạng mục. Widget đóng thì dừng vòng vẽ 3D; tab ẩn thì tạm dừng. |
| BR-15 | **Điểm mở rộng (chỉ chừa chỗ, không làm ở bước này):** (a) nguồn trả lời tách khỏi giao diện để sau thay / thêm chat nhân viên (bước 17) và trợ lý AI (bước 24, hết hạn mức thì quay về menu soạn sẵn); (b) widget có chỗ mở "Hướng dẫn sử dụng" (bước 19); (c) linh vật nhận cùng một danh sách trạng thái để sau thay linh vật khác – **chưa cho người dùng tự chọn**. |

**Ngoài phạm vi:** AI / hiểu ngôn ngữ tự nhiên, chat với nhân viên thật, real-time, lưu lịch sử chat ở máy chủ, đọc dữ liệu đơn trong chat, đặt / huỷ sân trong chat, hướng dẫn từng bước (bước 19), người dùng tự chọn linh vật, âm thanh, đa ngôn ngữ, file model 3D ngoài.

## 3. Sơ đồ luồng

```mermaid
flowchart TD
    A[Người dùng mở một trang] --> B{Trang nằm trong danh sách không hiện widget?}
    B -- Có: /staff/scan, /offline --> Z[Không có nút nổi]
    B -- Không --> C[Hiện nút nổi Rái Cá]
    C --> D[Bấm nút / Enter]
    D --> E[Mở khung chat: >=640px khung 380x600, <640px toàn màn hình + focus trap]
    E --> F{WebGL có, không reduced-motion, máy đủ mạnh?}
    F -- Không --> G[Rái Cá 2.5D SVG]
    F -- Có --> H[Hiện 2.5D tạm, tải Three.js lần đầu]
    H -- Tải lỗi --> G
    H -- Tải xong --> I[Rái Cá 3D]
    G --> J[Vẫy tay, chào, menu theo vai trò]
    I --> J
    J --> K{Người dùng làm gì?}
    K -- Chọn câu trong menu --> L[Đang nghĩ -> đang trả lời -> vui]
    K -- Gõ chữ --> M{Hợp lệ: 1-200 ký tự?}
    M -- Không --> M1[Khoá nút Gửi / báo Tối đa 200 ký tự]
    M -- Có --> N{Khớp từ khoá câu của vai trò mình?}
    N -- Có --> L
    N -- Không --> O[Xin lỗi: chưa hiểu + hiện menu]
    K -- Gặp nhân viên --> P[Xin lỗi: tính năng sắp có + nút Liên hệ]
    L --> Q{Bấm liên kết trong câu trả lời?}
    Q -- Không --> J
    Q -- Có --> R{Trang cần đăng nhập / vai trò?}
    R -- Không --> S[Mở trang, widget giữ lịch sử trong tab]
    R -- Có, chưa đăng nhập hoặc sai vai trò --> T[Luồng đăng nhập / chặn quyền sẵn có]
    K -- Esc / nút đóng --> U[Đóng khung, focus về nút nổi, lưu lịch sử sessionStorage]
```

## 4. Câu hỏi mở

- [x] **Q1 – Trang không hiện widget:** BA đề xuất ẩn trên `/staff/scan` và `/offline`. Có ẩn thêm trên `/login`, `/register`, `/booking/new` (đang điền form, dễ bấm nhầm) hay `/admin/tasks` (Kanban kéo thả cạnh góc phải) không?
- [x] **Q2 – Nút "Gặp nhân viên" ở bước này:** hiện trong menu và trả "sắp có" (đề xuất BA, để người xem demo biết tính năng đang đến) hay ẩn hẳn tới bước 17?
- [x] **Q3 – Nội dung "Liên hệ":** cụm sân trong DB chưa có số điện thoại / email (bảng `venues` chỉ có địa chỉ). Câu trả lời nên là (a) "xem địa chỉ trên trang cụm sân + góp ý qua issue GitHub" như Chính sách bảo mật mục Liên hệ, hay (b) một email / số điện thoại demo do chủ dự án cung cấp?
- [x] **Q4 – Nhân viên / Quản lý có cần widget không:** hiện cho cả 3 vai trò với câu hỏi riêng (US-07, đề xuất BA) hay chỉ cho khách (kể cả chưa đăng nhập) ở bước này?
- [x] **Q5 – Lời chào tự động:** widget chỉ mở khi người dùng bấm (đề xuất BA), hay Rái Cá tự bật bong bóng chào một lần ở lần ghé đầu tiên? Tự bật dễ gây phiền và có thể ảnh hưởng Lighthouse.

> **Chủ dự án duyệt 2026-11-29:** theo đề xuất – Q1 chỉ ẩn `/staff/scan`, `/offline`; Q2 hiện "Gặp nhân viên", trả "sắp có"; Q3 phương án (a); Q4 cả 3 vai trò; Q5 chỉ mở khi bấm; QT-1 mỗi vai trò 2 mục riêng + 7 mục chung; QT-2 tải lại không tự mở khung; QT-3 ngưỡng `hardwareConcurrency ≤ 4` + `saveData`.

Câu hỏi mới sau câu hỏi QA (chủ dự án đã trả lời 2026-11-29):

- [x] **Q6 – Tin người dùng chưa có trả lời khi đóng khung:** bot đã dừng ngay (AC-01.4). Khi mở lại, câu hỏi đó (a) hiện mà không có trả lời, (b) bot trả lời bù, hay (c) bỏ tin đó khỏi lịch sử? (TC-128.) → **Chốt 2026-11-29: (b)** bot trả lời bù khi mở lại.
- [x] **Q7 – Quay lại sau trang ẩn widget:** đang mở khung ở `/staff/tasks`, sang `/staff/scan` (widget ẩn) rồi quay lại: khung mở lại hay đóng? Hội thoại còn không (đề nghị giữ theo BR-09 vì cùng tab)? (TC-035.) → **Chốt 2026-11-29:** khung đóng, hội thoại giữ.

> Cập nhật 2026-11-29 theo câu hỏi QA (test-cases.md, Câu hỏi 1–10; chủ dự án đồng ý cách hiểu QA): AC-01.3, AC-01.4, AC-02.1, AC-03.4, AC-04.2, AC-04.3, AC-04.4, AC-05.1, BR-03, BR-08, BR-09, BR-13; thêm và chốt Q6 (trả lời bù khi mở lại), Q7 (quay lại từ trang ẩn: khung đóng, hội thoại giữ).
