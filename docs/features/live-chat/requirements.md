# Yêu cầu: Chat với nhân viên (live chat)

- **Slug:** `live-chat` · **Trạng thái:** Đã duyệt (2026-11-30) · **Màn hình:** khung chat trong widget (mọi trang có widget), `/staff/inbox` (mới, Nhân viên và Quản lý)
- **Nguồn:** roadmap bản 2, bước 17. Quyết định chủ dự án đã chốt 2026-11-29 ghi ở BR-01, BR-02, BR-05, BR-07, BR-10 (đánh dấu **[Đã chốt]**), không mở lại. Mục đánh dấu **[Đề xuất Qn]** là đề xuất của BA, chờ chủ dự án chốt ở mục 4.
- **Liên quan:** widget bước 15 (`docs/features/chat-widget/`: nút "Gặp nhân viên" BR-11 đang trả "sắp có"; chỉ hiển thị chữ BR-10; lịch sử bot ở `sessionStorage` có `owner` BR-09; ADR-0016 interface `AnswerSource`). Quyền nhân viên theo cụm (ADR-0011), ngừng tài khoản (ADR-0012), tài khoản demo chỉ đọc / che SĐT (`docs/api/README.md`). Bước 18 dùng lại hạ tầng SSE của bước này.

## 1. User story và tiêu chí chấp nhận

### US-01: Người chưa đăng nhập bấm "Gặp nhân viên"
**Là** Khách hàng chưa đăng nhập, **tôi muốn** biết cách được nhân viên hỗ trợ **để** không bị bỏ lửng khi bot không trả lời được.

- **AC-01.1** Given chưa đăng nhập When bấm "Gặp nhân viên" trong widget Then Rái Cá trả "Bạn cần đăng nhập để chat với nhân viên sân" kèm nút "Đăng nhập"; không gửi gì lên máy chủ, không mở kết nối real-time (BR-01, BR-12).
- **AC-01.2** When bấm "Đăng nhập" và đăng nhập thành công bằng tài khoản Khách hàng Then quay lại đúng trang đang xem; mở widget thì thấy lại bước "Gặp nhân viên" (US-02). Lịch sử bot cũ bị xoá theo chat-widget BR-09 (đổi `owner`), nên tóm tắt (BR-03) rỗng.
- **AC-01.3** (không có quyền) Given đăng nhập vai trò Nhân viên / Quản lý When bấm "Gặp nhân viên" Then trả "Bạn đang dùng tài khoản nhân viên. Tin nhắn của khách nằm ở Hộp thư" kèm nút mở `/staff/inbox`; không tạo cuộc chat.

### US-02: Khách bắt đầu chat với nhân viên
**Là** Khách hàng đã đăng nhập, **tôi muốn** chuyển từ bot sang nhân viên của đúng cụm sân, kèm những gì tôi đã hỏi bot, **để** không phải hỏi lại từ đầu.

- **AC-02.1** Given đã đăng nhập, chưa có cuộc chat đang mở When bấm "Gặp nhân viên" Then widget hiện bước chọn cụm sân đã chọn sẵn theo BR-04, có nút đổi cụm (danh sách cụm đang hoạt động), và khung xem trước "Gửi kèm câu bạn đã hỏi Rái Cá" (bỏ chọn được) (BR-03, BR-04).
- **AC-02.2** Given trong giờ trực của cụm (BR-05) When gửi tin đầu tiên Then cuộc chat được tạo, tin tóm tắt hiện đầu cuộc (nhãn "Đã hỏi Rái Cá"), tiếp theo là tin của khách; đầu khung ghi "Nhân viên <tên cụm> sẽ trả lời bạn sớm" (BR-02, BR-03).
- **AC-02.3** Given ngoài giờ trực (ví dụ cụm mở 06:00–23:00, bây giờ 23:15 giờ VN) Then đầu khung ghi "Ngoài giờ trực (06:00–23:00). Bạn cứ để lại lời nhắn, nhân viên sẽ trả lời khi vào ca"; ô nhập đổi nhãn "Để lại lời nhắn"; vẫn gửi được và cuộc chat vẫn được tạo. Biên: 06:00 là trong giờ, đúng 23:00 là ngoài giờ (BR-05).
- **AC-02.4** Given đã có cuộc chat đang mở When bấm "Gặp nhân viên" Then mở lại đúng cuộc đó, không tạo cuộc mới (BR-06).
- **AC-02.5** (dữ liệu sai) Given cụm đã chọn vừa bị ngừng hoạt động / không tồn tại When gửi tin đầu Then báo "Cụm sân này hiện không nhận tin nhắn, vui lòng chọn cụm khác", không tạo cuộc chat (BR-04).
- **AC-02.6** (quá giới hạn) Given khách đã mở 5 cuộc chat trong 24 giờ qua When bắt đầu cuộc thứ 6 Then báo "Bạn đã mở quá nhiều cuộc trò chuyện hôm nay, vui lòng thử lại sau" (BR-06). Nếu khách vừa đủ 5 cuộc vừa đang có cuộc mở mà vẫn gọi tạo cuộc mới, máy chủ báo lỗi giới hạn này (kiểm trước lỗi "đang có cuộc mở"); giao diện bình thường mở lại cuộc đang mở theo AC-02.4 nên khách không gặp trường hợp này.

### US-03: Nhắn tin qua lại theo thời gian thực
**Là** Khách hàng đã đăng nhập, **tôi muốn** thấy tin trả lời ngay, biết nhân viên đang gõ và đã xem tin chưa, **để** chat tự nhiên như ứng dụng nhắn tin.

- **AC-03.1** Given khách và nhân viên cùng mở cuộc chat When một bên gửi tin Then bên kia thấy tin trong **≤ 2 giây** không cần tải lại; tin hiện tên người gửi (BR-08) và giờ `HH:mm` giờ VN (ngày khác hôm nay thêm `dd/MM/yyyy`) (BR-07).
- **AC-03.2** When bên kia đang gõ Then hiện "<tên> đang gõ…" (khách thấy "Nhân viên đang gõ…"); ngừng gõ 5 giây hoặc gửi xong thì tắt (BR-07).
- **AC-03.3** Given nhân viên đã mở cuộc chat có tin mới của khách Then dưới tin cuối của khách hiện "Đã xem"; tương tự phía nhân viên khi khách mở widget xem tin (BR-07).
- **AC-03.4** Given widget đang đóng, cuộc chat có tin mới của nhân viên Then nút nổi có huy hiệu số tin chưa đọc (≥ 10 hiện "9+"), `aria-label` thành "Mở trò chuyện, 3 tin mới" và luôn đọc số thật kể cả khi chữ hiển thị là "9+" (ví dụ 12 tin → "Mở trò chuyện, 12 tin mới"); mở cuộc chat thì huy hiệu về 0 (BR-07, BR-13).
- **AC-03.5** (dữ liệu sai) Ô nhập rỗng / chỉ khoảng trắng → nút Gửi khoá. Đủ **1.000 ký tự** → không gõ thêm, hiện "Tối đa 1.000 ký tự"; dán dài hơn → cắt còn 1.000 và hiện cùng thông báo (BR-09).
- **AC-03.6** (chèn mã) When gửi `<img src=x onerror=alert(1)>` hoặc `https://lua-dao.example` Then cả hai phía thấy nguyên văn dạng chữ, không chạy script, đường dẫn không thành link bấm được (BR-10).
- **AC-03.7** (quá giới hạn) Given khách gửi tin thứ 11 trong cùng cửa sổ 1 phút (tin đầu tạo cuộc cũng tính) Then tin không gửi, báo "Bạn gửi nhanh quá, vui lòng đợi một chút"; nội dung vẫn ở ô nhập (BR-09).
- **AC-03.8** (mất kết nối) Given mất mạng hoặc máy chủ khởi động lại Then đầu khung hiện "Đang kết nối lại…"; có mạng lại thì tự kết nối và hiện đủ tin bỏ lỡ, không trùng tin. Tin gửi lỗi hiện "Chưa gửi được" kèm nút "Thử lại"; bấm Thử lại không tạo 2 tin (BR-11).
- **AC-03.9** (hết phiên) Given phiên đăng nhập hết hạn / tài khoản bị ngừng khi đang chat When gửi tin Then báo "Phiên đăng nhập đã hết, vui lòng đăng nhập lại", không gửi tin; luồng real-time đóng (BR-14).

### US-04: Kết thúc và xem lại cuộc chat
**Là** Khách hàng đã đăng nhập, **tôi muốn** kết thúc cuộc chat khi xong và xem lại các cuộc trước **để** tra lại điều nhân viên đã dặn.

- **AC-04.1** When khách bấm "Kết thúc trò chuyện" và xác nhận Then cuộc chat chuyển "Đã kết thúc", ô nhập ẩn, hiện nút "Bắt đầu cuộc mới"; nhân viên thấy dòng "Khách đã kết thúc trò chuyện" (BR-06).
- **AC-04.2** Given cuộc chat không có tin mới **24 giờ** Then tự chuyển "Đã kết thúc" với dòng "Cuộc trò chuyện đã tự kết thúc do không có tin mới" (BR-06).
- **AC-04.3** When mở widget → "Cuộc trò chuyện trước" Then thấy danh sách cuộc đã kết thúc trong **30 ngày** (cụm sân, ngày, tin cuối), mở được để đọc, không gửi thêm được (BR-15).
- **AC-04.4** (không có quyền) Given khách A biết mã cuộc chat của khách B When cố mở / gửi tin / nghe real-time cuộc đó Then nhận lỗi giống "không tồn tại" ("Không tìm thấy cuộc trò chuyện"), không lộ nội dung (BR-12).
- **AC-04.5** (đã kết thúc) When gửi tin vào cuộc đã kết thúc (ví dụ 2 tab, tab kia vừa kết thúc) Then báo "Cuộc trò chuyện đã kết thúc. Bạn có thể bắt đầu cuộc mới", tin không lưu (BR-06).

### US-05: Nhân viên trả lời ở Hộp thư
**Là** Nhân viên, **tôi muốn** xem và trả lời tin của khách thuộc cụm sân tôi phụ trách ở `/staff/inbox` **để** hỗ trợ khách mà không phải dùng ứng dụng khác.

- **AC-05.1** Given nhân viên được gán cụm Ánh Dương, Sao Mai When mở `/staff/inbox` Then chỉ thấy cuộc chat của 2 cụm này, sắp cuộc có tin mới nhất lên đầu; mỗi dòng có tên khách, cụm, tin cuối (cắt 80 ký tự), giờ, số tin chưa đọc; lọc được "Đang mở / Đã kết thúc" và theo cụm; 20 cuộc / trang (BR-02, BR-16).
- **AC-05.2** When mở một cuộc Then thấy tóm tắt "Đã hỏi Rái Cá", toàn bộ tin (tải thêm tin cũ khi cuộn lên, 30 tin / lần), thông tin khách (họ tên, SĐT theo BR-17) và liên kết tới lịch sân hôm nay của cụm; gửi tin, "đang gõ…", "đã xem" như US-03 (BR-07, BR-08).
- **AC-05.3** Màn hình 375px: danh sách và nội dung cuộc là 2 màn riêng, có nút quay lại; ≥ 1024px: 2 cột. Đủ 4 trạng thái: skeleton, lỗi có "Thử lại", rỗng ("Chưa có tin nhắn nào từ khách"), có dữ liệu.
- **AC-05.4** Given 2 nhân viên cùng cụm mở cùng cuộc Then cả hai trả lời được; mỗi người thấy "<tên người kia> đang gõ…" để tránh trả lời trùng (BR-08).
- **AC-05.5** When nhân viên bấm "Kết thúc trò chuyện" Then cuộc chuyển "Đã kết thúc", khách thấy dòng "Nhân viên đã kết thúc trò chuyện" và nút "Bắt đầu cuộc mới" (BR-06).
- **AC-05.6** (không có quyền) Given nhân viên không được gán Bình Minh When mở theo đường dẫn / mã một cuộc chat của Bình Minh Then báo "Không tìm thấy cuộc trò chuyện", không lộ nội dung; luồng real-time không đẩy sự kiện của cụm này. Khách gọi `/staff/inbox` → chặn quyền như các trang `/staff` hiện có (BR-02, BR-12).

### US-06: Nhân viên biết có tin mới
**Là** Nhân viên, **tôi muốn** được báo khi khách nhắn **để** trả lời kịp trong ca.

- **AC-06.1** Given nhân viên đang ở bất kỳ trang `/staff/*` When khách thuộc cụm của mình gửi tin Then mục "Hộp thư" trên thanh điều hướng có huy hiệu số **cuộc** có tin chưa đọc (≤ 2 giây), tiêu đề tab trình duyệt thêm "(n)" (BR-13).
- **AC-06.2** Given mở `/staff/inbox` lúc 06:00 sau đêm có 3 lời nhắn ngoài giờ Then 3 cuộc đó nằm đầu danh sách, nhãn "Lời nhắn ngoài giờ". Nhãn theo thời điểm tạo cuộc và giữ tới khi cuộc kết thúc, kể cả sau khi nhân viên đã trả lời (BR-05).
- **AC-06.3** Không phát âm thanh, không thông báo đẩy của hệ điều hành ở bước này (BR-13, Q6).

### US-07: Quản lý giám sát mọi cuộc chat
**Là** Quản lý, **tôi muốn** xem và trả lời mọi cuộc chat của mọi cụm **để** hỗ trợ khi cụm thiếu người và kiểm tra chất lượng trả lời.

- **AC-07.1** Given đăng nhập Quản lý When mở `/staff/inbox` Then thấy cuộc chat của mọi cụm (kể cả cụm chưa gán nhân viên nào), lọc theo cụm; trả lời và kết thúc được như nhân viên; tin hiện tên kèm nhãn "Quản lý" (BR-02, BR-08).
- **AC-07.2** Given Quản lý gỡ nhân viên X khỏi cụm Sao Mai (hoặc ngừng tài khoản X) When X đang mở cuộc chat của Sao Mai Then request kế tiếp của X bị từ chối như AC-05.6, X không còn nhận sự kiện real-time của Sao Mai; tin X đã gửi giữ nguyên tên người gửi (BR-18).
- **AC-07.3** Given khách bị ngừng tài khoản Then cuộc chat đang mở của khách tự chuyển "Đã kết thúc" với nhãn "Tài khoản khách đã ngừng"; nhân viên vẫn đọc được, không gửi thêm (BR-18).

## 2. Quy tắc nghiệp vụ

| Mã | Quy tắc |
| --- | --- |
| BR-01 | **[Đã chốt]** Chỉ vai trò Khách hàng **đã đăng nhập** mới chat với nhân viên. Người chưa đăng nhập chỉ chat với bot; bấm "Gặp nhân viên" → mời đăng nhập. Nhân viên / Quản lý không mở cuộc chat với chính hệ thống (AC-01.3). |
| BR-02 | **[Đã chốt]** Mỗi cuộc chat thuộc **đúng 1 cụm sân**, không đổi sau khi tạo. Nhân viên chỉ thấy / trả lời cuộc chat của cụm có dòng `staff_venues` của mình, kiểm ở máy chủ mỗi request và mỗi sự kiện real-time (ADR-0011); Quản lý thấy mọi cụm. Nhân viên trả lời ở `/staff/inbox`. Ngoài phạm vi → trả như không tồn tại. |
| BR-03 | **[Đã chốt]** Chuyển từ bot sang người kèm **tóm tắt** câu đã hỏi bot. **[Đề xuất Q11]** Tóm tắt = tối đa **5 câu gần nhất** khách đã hỏi bot trong hội thoại hiện tại (câu chọn từ menu ghi theo tiêu đề mục, câu gõ tự do ghi nguyên văn, mỗi câu ≤ 200 ký tự theo chat-widget BR-08); không gồm câu trả lời của bot. Khách xem trước và bỏ được. Máy chủ kiểm tóm tắt như tin thường (độ dài, chỉ chữ). |
| BR-04 | **[Đề xuất Q1]** Cụm chọn sẵn khi bắt đầu, theo thứ tự: (1) cụm của trang đang xem (`/venues/[slug]`, `/booking/new`); (2) cụm của đơn sắp tới gần nhất, không có thì đơn đã qua gần nhất (bỏ qua đơn `CANCELLED`); (3) không có → khách phải chọn trong danh sách. Khách luôn đổi được trước khi gửi tin đầu. Chỉ chọn được cụm đang hoạt động. |
| BR-05 | **[Đã chốt]** Giờ trực = giờ mở cửa của cụm (`open_time`–`close_time`, giờ VN, `close_time` có thể là `24:00` theo ADR-0004), khoảng nửa mở `[open_time, close_time)`: đúng giờ mở là trong giờ, đúng giờ đóng là ngoài giờ. Ngoài giờ: hiện "Để lại lời nhắn", vẫn gửi được, nhân viên trả lời khi vào ca. Giờ trực xác định theo giờ máy chủ, không theo đồng hồ máy khách. |
| BR-06 | **[Đề xuất Q2, Q3]** Mỗi khách tối đa **1 cuộc chat đang mở** (mọi cụm); muốn hỏi cụm khác thì kết thúc cuộc hiện tại. Tối đa **5 cuộc mới / 24 giờ / khách**; khi tạo cuộc, máy chủ kiểm giới hạn này trước lỗi "đang có cuộc mở". Cuộc kết thúc khi: khách bấm kết thúc, nhân viên / Quản lý bấm kết thúc, hoặc **24 giờ** không có tin mới (tính từ tin chữ cuối của khách hoặc nhân viên / Quản lý; tin tóm tắt và dòng hệ thống không làm mới đồng hồ). Cuộc đã kết thúc không mở lại; gửi tin vào cuộc đã kết thúc bị từ chối. |
| BR-07 | **[Đã chốt]** Real-time bằng **SSE**; có số tin chưa đọc, "đang gõ…", "đã xem". Tin mới tới bên kia ≤ 2 giây. "Đang gõ" tắt sau 5 giây không gõ. "Đã xem" tính theo bên (khách / phía nhân viên): một nhân viên bất kỳ của cụm (hoặc Quản lý) mở cuộc là "đã xem". Giờ hiển thị theo Asia/Ho_Chi_Minh, định dạng dùng `web/src/lib/format.ts`. |
| BR-08 | **[Đề xuất Q5]** Không có bước "nhận cuộc" (claim): mọi nhân viên của cụm và Quản lý cùng trả lời được. Tên hiển thị cho khách: tên nhân viên + "– Nhân viên <tên cụm>" (Quản lý: "– Quản lý"). Phía nhân viên thấy tên đầy đủ người đã trả lời từng tin. |
| BR-09 | **[Đề xuất Q7]** Tin: 1–**1.000** ký tự sau khi bỏ khoảng trắng đầu / cuối (đếm UTF-16 như chat-widget BR-08), giữ xuống dòng. Giới hạn gửi: khách **10 tin / phút**, nhân viên / Quản lý **30 tin / phút** (theo tài khoản, kiểm ở máy chủ, cửa sổ cố định 1 phút như các rate limit hiện có; tin đầu tạo cuộc và tin gửi trong cuộc dùng chung một bộ đếm). Không sửa, không thu hồi tin đã gửi. |
| BR-10 | **[Đã chốt]** Chỉ gửi **chữ**, không ảnh / file / emoji picker / sticker. Mọi tin render dạng text (không HTML, không Markdown, đường dẫn không tự thành link) như chat-widget BR-10. |
| BR-11 | Mất kết nối real-time thì tự kết nối lại và lấy bù tin bỏ lỡ, không trùng, không mất tin. Gửi lại tin lỗi không tạo tin trùng: cùng mã tin phía máy khách gửi lại thì máy chủ trả tin đã lưu, không so nội dung. Hiện "Đang kết nối lại…" khi mất kết nối quá 3 giây. |
| BR-12 | **Bảo mật:** khách chỉ đọc / gửi / nghe real-time cuộc chat của chính mình (kiểm `userId` ở máy chủ); người chưa đăng nhập không mở được kết nối real-time; mọi dữ liệu gửi lên đi qua validate; không log nội dung tin nhắn. |
| BR-13 | **[Đề xuất Q6]** Báo tin mới: huy hiệu số tin chưa đọc trên nút nổi widget (khách), huy hiệu số cuộc chưa đọc ở mục "Hộp thư" trên thanh điều hướng `/staff` và "(n)" ở tiêu đề tab (nhân viên / Quản lý). Không âm thanh, không push notification. Huy hiệu trên nút nổi không được tải trước khung chat / Three.js và không mở kết nối real-time cho người chưa đăng nhập: Lighthouse `/`, `/venues/[slug]` (chưa đăng nhập) giữ ≥ 90 cả 4 hạng mục (chat-widget BR-14). |
| BR-14 | Phiên hết hạn / tài khoản bị ngừng (ADR-0012): request kế tiếp bị từ chối, kết nối real-time đóng, widget báo đăng nhập lại. Đăng xuất: xoá dữ liệu chat đang hiện trong widget trên tab đó (như chat-widget BR-09). |
| BR-15 | **[Đề xuất Q4, Q9]** Khách xem lại cuộc đã kết thúc **trong widget** (mục "Cuộc trò chuyện trước", 30 ngày gần nhất); không thêm vào trang Đơn của tôi. Cuộc chat và tin lưu ở máy chủ **90 ngày** sau khi kết thúc rồi xoá hẳn. Khách không tự xoá được. |
| BR-16 | Danh sách Hộp thư phân trang **20 cuộc / trang**; tin trong cuộc tải **30 tin / lần** (cũ hơn khi cuộn lên). |
| BR-17 | Thông tin khách ở Hộp thư: họ tên, SĐT (không email). Trên bản demo công khai (`DEMO_READONLY_EMAILS` khác rỗng), tài khoản Nhân viên / Quản lý demo thấy SĐT khách thật đã che như các màn `/staff` hiện có. Vì viewer demo chỉ thấy cuộc của khách seed (TQ-1), SĐT khách seed (dữ liệu giả) hiện đầy đủ; quy tắc che giữ lại để phòng hờ. |
| BR-18 | Nhân viên bị gỡ khỏi cụm / bị ngừng: mất quyền ở request kế tiếp và không nhận sự kiện real-time của cụm đó (ADR-0011); tin đã gửi giữ nguyên tên. Khách bị ngừng: cuộc đang mở tự kết thúc (AC-07.3). Cụm bị ngừng hoạt động: không bắt đầu cuộc mới được; **[Đề xuất Q12]** cuộc đang mở vẫn trả lời được tới khi kết thúc. |
| BR-19 | **[Đề xuất Q8]** Bản demo công khai: khung chat của tài khoản Khách demo hiện dòng "Tài khoản demo dùng chung – không gửi thông tin cá nhân"; mỗi lần seed xoá mọi cuộc chat của tài khoản seed; cuộc chat của tài khoản demo tự xoá sau **24 giờ** kể từ khi kết thúc. Giới hạn BR-06, BR-09 áp như thường. Tài khoản Nhân viên / Quản lý demo được gửi tin và kết thúc **cuộc của khách seed**; cuộc khác trả "Không tìm thấy cuộc trò chuyện". **Cập nhật 2026-12-02 (review bảo mật T-4):** job xoá sau 24 giờ cả cuộc của **mọi khách seed** (`SEED_ACCOUNT_EMAILS`), không chỉ tài khoản trong `DEMO_READONLY_EMAILS`, vì người lạ dùng chung và để lại tin trên mọi tài khoản seed. |
| BR-20 | **[Đề xuất Q10]** Trang `/chinh-sach-bao-mat` cập nhật trong bước này: nội dung trò chuyện với nhân viên được lưu 90 ngày, chỉ nhân viên cụm liên quan và Quản lý xem; khuyên không gửi mật khẩu / thông tin thanh toán. Ba ý này là đủ để nghiệm thu (TC-257). |

**Ngoài phạm vi:** gửi ảnh / file, gọi thoại / video, AI trả lời thay nhân viên (bước 24), chuyển cuộc chat sang cụm khác, gán / nhận cuộc chat cho một nhân viên, âm thanh và push notification, email báo có tin nhắn, khách tự xoá / sửa / thu hồi tin, lọc từ ngữ xấu tự động, chat giữa nhân viên với nhau, thống kê thời gian phản hồi.

## 3. Sơ đồ luồng

```mermaid
flowchart TD
    A[Bấm Gặp nhân viên trong widget] --> B{Đã đăng nhập?}
    B -- Chưa --> B1[Mời đăng nhập, không gửi gì lên máy chủ]
    B -- Rồi --> C{Vai trò Khách hàng?}
    C -- Nhân viên / Quản lý --> C1[Báo dùng Hộp thư + nút mở /staff/inbox]
    C -- Có --> D{Đang có cuộc chat mở?}
    D -- Có --> R[Mở lại cuộc đang mở]
    D -- Không --> E[Chọn sẵn cụm theo BR-04, xem trước tóm tắt]
    E --> F[Gửi tin đầu]
    F --> G{Cụm đang hoạt động, chưa quá 5 cuộc / 24 giờ?}
    G -- Không --> G1[Báo lỗi, không tạo cuộc chat]
    G -- Có --> H{Trong giờ mở cửa của cụm?}
    H -- Có --> I[Tạo cuộc chat: Nhân viên sẽ trả lời sớm]
    H -- Không --> J[Tạo cuộc chat: Để lại lời nhắn]
    I --> K[SSE báo nhân viên của cụm và Quản lý]
    J --> K
    R --> L[Nhắn qua lại: đang gõ, đã xem, chưa đọc]
    K --> L
    L --> M{Gửi tin hợp lệ? 1-1000 ký tự, chưa quá giới hạn / phút, phiên còn, cuộc còn mở}
    M -- Sai dữ liệu / quá nhanh --> M1[Báo lỗi, giữ nội dung ô nhập]
    M -- Hết phiên / bị ngừng --> M2[Đóng SSE, mời đăng nhập lại]
    M -- Cuộc đã kết thúc --> M3[Báo đã kết thúc, gợi ý cuộc mới]
    M -- Hợp lệ --> L
    L --> N{Kết thúc?}
    N -- Khách / nhân viên bấm, hoặc 24 giờ không có tin --> O[Đã kết thúc, xem lại 30 ngày trong widget]
    S[Nhân viên mở cuộc ở /staff/inbox] --> T{Được gán cụm của cuộc, hoặc là Quản lý?}
    T -- Không --> T1[Không tìm thấy cuộc trò chuyện]
    T -- Có --> L
```

## 4. Câu hỏi mở

Các quyết định ở BR-01, BR-02, BR-05, BR-07, BR-10 đã chốt 2026-11-29, không hỏi lại. Dưới đây là đề xuất của BA chờ chủ dự án chốt.

- [ ] **Q1 – Chọn cụm khi bắt đầu:** đề xuất BR-04 (cụm trang đang xem → cụm của đơn gần nhất → chọn trong danh sách; luôn đổi được). Hay luôn bắt khách chọn trong danh sách?
- [ ] **Q2 – Số cuộc chat mở cùng lúc:** đề xuất **1 cuộc / khách** (widget chỉ một khung, dễ hiểu) và tối đa 5 cuộc mới / 24 giờ. Hay cho mỗi cụm 1 cuộc (khách có đơn ở nhiều cụm)?
- [ ] **Q3 – Kết thúc cuộc chat:** đề xuất khách hoặc nhân viên / Quản lý bấm kết thúc, hoặc tự kết thúc sau **24 giờ** không có tin. Đổi số giờ (ví dụ 2 giờ trong giờ trực)?
- [ ] **Q4 – Khách xem lại ở đâu:** đề xuất trong widget ("Cuộc trò chuyện trước", 30 ngày). Có cần thêm trang / tab ở `/account` không?
- [ ] **Q5 – Nhận cuộc (claim):** đề xuất **không claim**, ai trong cụm cũng trả lời, có "đang gõ" để tránh trùng; khách thấy tên nhân viên + tên cụm. Hay khách chỉ thấy "Nhân viên <cụm>" (giấu tên nhân viên)?
- [ ] **Q6 – Báo tin mới cho nhân viên:** đề xuất huy hiệu ở mục "Hộp thư" + "(n)" trên tiêu đề tab, **không âm thanh**. Có muốn âm thanh "ting" (tắt được) không?
- [ ] **Q7 – Giới hạn tin:** đề xuất tối đa **1.000 ký tự / tin**, khách **10 tin / phút**, nhân viên **30 tin / phút**, 5 cuộc mới / 24 giờ / khách.
- [ ] **Q8 – Tài khoản demo trên bản công khai:** ai cũng đăng nhập được `customer@demo.local` nên người lạ thấy tin của nhau và có thể spam / viết bậy. Đề xuất BR-19 (dòng cảnh báo, seed xoá chat, chat demo tự xoá sau 24 giờ). Có cần thêm: Quản lý ẩn / xoá một tin xấu, hoặc tắt hẳn chat cho tài khoản Khách demo và chỉ cho tài khoản tự đăng ký?
- [ ] **Q9 – Lưu trữ / xoá:** đề xuất lưu **90 ngày** sau khi kết thúc rồi xoá hẳn; khách không tự xoá. Đồng ý số ngày?
- [ ] **Q10 – Chính sách bảo mật:** đề xuất cập nhật `/chinh-sach-bao-mat` ngay trong bước này (BR-20) vì tin nhắn có thể chứa dữ liệu cá nhân. Đồng ý?
- [ ] **Q11 – Nội dung tóm tắt:** đề xuất 5 câu khách hỏi gần nhất, không kèm câu trả lời của bot (BR-03). Có cần kèm câu trả lời hoặc đơn sắp tới của khách (nhân viên đã thấy SĐT, có thể tra lịch) không?
- [ ] **Q12 – Cụm không có nhân viên / cụm bị ngừng:** cụm chưa gán nhân viên nào thì chỉ Quản lý thấy cuộc chat; có hiện cho khách "Quản lý sẽ trả lời bạn" không? Cụm bị ngừng hoạt động khi đang có cuộc mở: đề xuất vẫn trả lời tới khi kết thúc.

> **Chủ dự án duyệt 2026-11-30: theo đề xuất** – Q1–Q12 theo đề xuất BA (Q5: khách thấy tên nhân viên + tên cụm; Q8: không làm tính năng ẩn tin xấu; Q11: chỉ câu hỏi, không kèm câu trả lời bot; Q12: cụm chưa có nhân viên → quản lý trả lời, khách thấy thông báo như thường); TQ-1 viewer demo Nhân viên / Quản lý chỉ thấy cuộc của khách seed (Hộp thư + SSE); TQ-2 bỏ Figma; TQ-3 SSE cùng tên miền trước, vé HMAC nối thẳng Railway chỉ khi thử Vercel preview thất bại; TQ-4 chat nhân viên là chế độ riêng của widget (không phải AnswerSource); TQ-5 API Railway 1 replica.

> **Cập nhật 2026-11-30 theo câu hỏi QA** (12 câu cuối `test-cases.md`, chủ dự án đồng ý toàn bộ cách hiểu QA đề xuất): (1) NV / QL demo gửi tin và kết thúc được cuộc của khách seed, cuộc khác 404 → BR-19; (2) SĐT khách seed hiện đầy đủ, che chỉ phòng hờ → BR-17; (3) giờ trực nửa mở `[open, close)` → BR-05, AC-02.3; (4) giới hạn 5 cuộc / 24 giờ kiểm trước lỗi "đang có cuộc mở" → BR-06, AC-02.6; (5) bỏ qua đơn `CANCELLED` khi gợi ý cụm → BR-04; (6) gửi lại cùng mã tin trả tin đã lưu, không so nội dung → BR-11; (7) tin đầu tạo cuộc tính chung hạn mức tin / phút → BR-09, AC-03.7; (8) `aria-label` huy hiệu đọc số thật khi hiện "9+" → AC-03.4; (9) chỉ tin chữ của khách / nhân viên làm mới đồng hồ 24 giờ → BR-06; (10) rate limit cửa sổ cố định 1 phút → BR-09, AC-03.7; (11) nhãn "Lời nhắn ngoài giờ" giữ tới khi kết thúc → AC-06.2; (12) ba ý của TC-257 là đủ cho trang chính sách → BR-20.
