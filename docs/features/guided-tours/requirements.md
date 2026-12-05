# Yêu cầu: Hướng dẫn sử dụng từng bước

- **Slug:** `guided-tours` · **Trạng thái:** Đã duyệt (2026-12-05) · **Màn hình:** lớp hướng dẫn phủ trên các trang có sẵn (không có route mới): `/venues/[slug]`, `/booking/new`, `/account/bookings`, `/staff`, `/staff/scan`, `/staff/tasks`, `/admin/pricing`, `/admin/tasks`; danh sách bài mở từ widget Rái Cá
- **Nguồn:** roadmap bản 2, bước 19. **[Đã chốt]** (quyết định chung bản 2, 2026-11-29): linh vật Rái Cá, bản 3D + bản 2.5D (SVG) dự phòng, `prefers-reduced-motion` dùng 2.5D. Mục ghi **[Đề xuất Qn]** chờ chủ dự án quyết ở mục 4.
- **Cập nhật 2026-12-05 theo câu hỏi QA** (`test-cases.md` mục "Câu hỏi cho BA", chủ dự án chọn theo QA): (1) "Đã xem" chỉ khi bấm "Xong" hoặc tự hoàn tất thao tác, thoát ở bước cuối = "Đang dở – bước n/n" (BR-06, AC-03.8); (2) "Quay lại" chỉ lùi về bước đã hiện (BR-07); (3) dữ liệu tiến độ hỏng / `sessionStorage` lỗi (BR-05); (4) tiêu chí Lighthouse (AC-06.5, BR-12). Sửa slug ví dụ thành `san-the-thao-anh-duong` (khớp seed).
- **Liên quan:** widget chat (`chat-widget` BR-01 nút nổi, BR-02 trang ẩn widget, BR-04 trạng thái "chỉ tay", BR-12 accessibility, BR-13 dự phòng 2.5D, BR-14 hiệu năng, BR-15b chỗ mở "Hướng dẫn sử dụng"; ADR-0016: nút của bước này cắm vào slot `actions` ở đầu khung chat). Nội dung bài phải khớp quy tắc đang chạy: `booking` (1–4 giờ, mốc 30 phút, 14 ngày), `recurring-booking` (2–12 tuần, tất cả hoặc không, ADR-0010), `my-account` (huỷ trước 24 giờ), mã QR check-in (ADR-0015), `staff-schedule`, `tasks`, `pricing`.
- **Nguyên tắc:** bài hướng dẫn **chỉ chỉ chỗ và giải thích**. Nó không bấm hộ, không gửi request ghi dữ liệu, không đặt / huỷ / check-in / lưu giá / kéo thẻ thay người dùng. Việc duy nhất bài tự làm là **chuyển trang** và **cuộn trang**.

"Bài" = một chuỗi bước. "Bước" = Rái Cá đứng cạnh một phần tử, phần tử đó được làm sáng, kèm bong bóng lời nói. "Phần tử đích" = phần tử có thuộc tính `data-tour="<tên>"` mà bước chỉ vào.

## 1. User story và tiêu chí chấp nhận

### US-01: Mở danh sách bài hướng dẫn từ widget
**Là** Khách hàng, Nhân viên hoặc Quản lý, **tôi muốn** mở danh sách "Hướng dẫn sử dụng" ngay trong widget Rái Cá **để** chọn bài đúng việc mình cần học.

- **AC-01.1** Given widget đang mở (mọi trang có widget) Then đầu khung có nút icon `aria-label` "Hướng dẫn sử dụng", đứng trước "Bắt đầu lại" trong thứ tự Tab (slot `actions`, chat-widget BR-15b). Bấm → khung chat hiện danh sách bài của vai trò hiện tại (BR-03), mỗi bài có tên, số bước, thời lượng ước tính và trạng thái "Chưa xem" / "Đang dở – bước 3/6" / "Đã xem" (BR-06).
- **AC-01.2** When bấm một bài Then khung chat đóng, nút nổi ẩn trong lúc chạy bài; nếu trang hiện tại không phải trang bắt đầu của bài thì chuyển tới trang đó trước (chỉ đổi URL, không ghi dữ liệu); bài "Đang dở" hỏi "Xem tiếp từ bước 3 hay bắt đầu lại?" (BR-06, BR-09).
- **AC-01.3** Menu soạn sẵn của bot có thêm mục "Hướng dẫn sử dụng" mở cùng danh sách; câu trả lời soạn sẵn có bài liên quan (vd "Cách đặt sân") có thêm nút "Xem hướng dẫn từng bước" (vẫn tối đa 2 nút liên kết, chat-widget BR-07).
- **AC-01.4** (không có quyền) Given đăng nhập vai trò Khách hàng Then danh sách không có bài của Nhân viên / Quản lý và ngược lại. Mở trực tiếp bài của vai trò khác (vd sửa tham số URL `?tour=admin-pricing`) → không chạy, không báo lỗi kỹ thuật; quyền vào trang vẫn do máy chủ và proxy kiểm như hiện nay (BR-03).
- **AC-01.5** (chưa đăng nhập) Given chưa đăng nhập Then danh sách chỉ có bài "Tìm sân và chọn giờ" (BR-04); các bài cần đăng nhập hiện dòng "Đăng nhập để xem thêm hướng dẫn" kèm nút "Đăng nhập" (đi `/login` như luồng hiện có).
- **AC-01.6** Given đang ở trang ẩn widget (`/staff/scan`, `/offline`, chat-widget BR-02) Then không mở được danh sách ở đó; bài "Quét mã QR" vẫn chạy trên `/staff/scan` khi được mở từ trang khác (BR-10).

### US-02: Gợi ý xem hướng dẫn ở lần đăng nhập đầu
**Là** Khách hàng, Nhân viên hoặc Quản lý mới, **tôi muốn** được gợi ý xem hướng dẫn một lần khi mới vào **để** biết bắt đầu từ đâu mà không bị làm phiền về sau.

- **AC-02.1** Given người dùng đăng nhập lần đầu **trên trình duyệt này** (chưa có dữ liệu hướng dẫn của tài khoản này, BR-05) When tới trang đầu tiên sau đăng nhập và trang đã tải xong Then sau **1,5 giây**, cạnh nút nổi hiện bong bóng nhỏ của Rái Cá (vẫy tay): "Lần đầu dùng? Rái Cá chỉ bạn trong 1 phút nhé" với 3 nút "Xem ngay", "Để sau", "Không hiện lại". Bong bóng **không** mở khung chat, không chặn trang, không lấy focus (chỉ đọc một lần qua `aria-live="polite"`).
- **AC-02.2** When bấm "Xem ngay" Then chạy bài chính của vai trò (Khách: "Đặt sân một lần"; Nhân viên: "Check-in khách"; Quản lý: "Sửa bảng giá") theo US-03 / US-04.
- **AC-02.3** When bấm "Để sau", nhấn `Esc` hoặc bấm ra ngoài Then bong bóng ẩn; lần đăng nhập sau gợi ý lại. Tối đa **2 lần** gợi ý cho mỗi tài khoản trên một trình duyệt; sau đó không tự hiện nữa (BR-05) **[Đề xuất Q2]**.
- **AC-02.4** When bấm "Không hiện lại" hoặc đã xem xong / thoát giữa chừng bất kỳ bài nào Then không bao giờ tự gợi ý nữa; vẫn mở được từ widget (AC-01.1).
- **AC-02.5** (không làm phiền) Bong bóng không hiện khi: đang ở trang ẩn widget, khung chat đang mở, có hộp thoại đang mở, đang có bài chạy, hoặc người dùng đã thao tác (gõ, bấm) trong 1,5 giây chờ. Tải lại trang hay chuyển trang trong cùng lần đăng nhập không hiện lại lần thứ hai.
- **AC-02.6** (chưa đăng nhập) Khách chưa đăng nhập **không** nhận gợi ý tự hiện (giữ Lighthouse trang công khai, BR-12).

### US-03: Khách học đặt sân, định kỳ, huỷ, mã QR
**Là** Khách hàng, **tôi muốn** Rái Cá đi tới từng nút cần bấm và giải thích ngắn **để** tự đặt sân, đặt định kỳ, huỷ đơn và đưa mã QR mà không phải hỏi ai.

- **AC-03.1** Given bắt đầu bài "Đặt sân một lần" ở `/venues/san-the-thao-anh-duong` (slug lấy từ dữ liệu seed, test không ghi cứng) When bấm "Tiếp" Then trang tự cuộn tới phần tử đích, Rái Cá bay theo đường cong tới cạnh phần tử, quay mặt theo hướng bay, chuyển trạng thái "chỉ tay" về phía phần tử; phần tử được làm sáng (viền 3px + phần còn lại của trang tối đi), bong bóng hiện "Bước 2/6 – Chọn ngày bạn muốn chơi" kèm "Quay lại", "Tiếp", "Thoát" (BR-07, BR-08).
- **AC-03.2** (nhiều trang) Given ở bước cuối trên `/venues/[slug]` ("Bấm một ô trống để sang trang đặt sân") When người dùng **tự bấm** một ô trống, hoặc bấm "Tiếp" Then bài đi tiếp trên `/booking/new` (với "Tiếp": bài tự mở `/booking/new` của cụm đó, chưa chọn giờ); Rái Cá xuất hiện lại ở bước kế, số bước giữ liên tục ("Bước 4/8") (BR-09).
- **AC-03.3** (không bấm hộ) Bước chỉ vào nút "Xác nhận đặt" Then bong bóng ghi "Kiểm tra lại giờ và giá, rồi bấm nút này để đặt. Rái Cá không bấm thay bạn"; nút "Tiếp" của bài chỉ sang bước kế, **không** gửi đơn. Mạng (tab Network) không có request ghi nào do bài tạo ra suốt bài (BR-02).
- **AC-03.4** Bài "Đặt định kỳ" chỉ "Kiểu đặt" → "Định kỳ hằng tuần" (người dùng tự chọn; không tự chọn hộ), số tuần 2–12, bảng xem trước từng buổi, giải thích "có buổi trùng thì không tạo buổi nào", tối đa 3 chuỗi đang hoạt động (BR-04).
- **AC-03.5** Bài "Huỷ đơn" ở `/account/bookings` chỉ thẻ đơn sắp tới, nút "Huỷ đơn", nút "Huỷ cả chuỗi" (nếu có chuỗi), giải thích quy tắc huỷ trước **24 giờ** (giờ Việt Nam). Bài **không** mở hộp xác nhận huỷ thay người dùng (BR-02, BR-04).
- **AC-03.6** (dữ liệu trống) Given khách chưa có đơn sắp tới (hoặc không có chuỗi định kỳ) When tới bước chỉ thẻ đơn / nút "Huỷ cả chuỗi" Then bỏ bước đó, Rái Cá đứng giữa màn hình nói "Bạn chưa có đơn sắp tới. Khi có đơn, nút Huỷ nằm ở đây" kèm nút "Xem bài Đặt sân"; số bước tính lại (BR-10).
- **AC-03.7** Bài "Mã QR check-in" chỉ nút "Mã check-in" trên đơn đã xác nhận, giải thích: đưa nhân viên quét, có mã chữ để đọc khi máy quét lỗi, mã hết hạn sau giờ kết thúc đơn, có ảnh QR trong email xác nhận. Không có đơn đã xác nhận → áp AC-03.6.
- **AC-03.8** When bấm "Thoát" hoặc `Esc` Then lớp hướng dẫn biến mất, nút nổi hiện lại, focus về phần tử người dùng đang ở trước khi mở bài (hoặc `main` nếu phần tử đó không còn), tiến độ lưu "Đang dở – bước k" (BR-06). Thoát ở **bước cuối** (chưa bấm "Xong") cũng lưu "Đang dở – bước n/n", chưa tính "Đã xem".

### US-04: Nhân viên và Quản lý học thao tác công việc
**Là** Nhân viên / Quản lý, **tôi muốn** bài hướng dẫn cho các màn hình công việc của mình **để** làm đúng ngay từ ca đầu.

- **AC-04.1** Bài Nhân viên "Check-in khách" ở `/staff`: chọn cụm sân, lưới sân × giờ, bấm khối đơn để mở chi tiết (người dùng tự bấm), nút "Check-in" (chỉ bật khi tới giờ – bài giải thích, không bấm), tìm khách theo tên / SĐT (BR-04).
- **AC-04.2** Bài Nhân viên "Quét mã QR" bắt đầu ở `/staff` (nút "Quét mã QR") rồi sang `/staff/scan`: chỉ "Bật camera" (bài **không** bật camera hộ), ô "Nhập mã check-in" khi camera hỏng, giải thích kết quả quét rồi bấm Check-in. Trang này ẩn widget; Rái Cá của bài vẫn hiện nhưng đứng ở mép trên, không che khung quét (BR-10, BR-11).
- **AC-04.3** Bài Nhân viên "Việc của tôi" ở `/staff/tasks`: các nhóm việc, nút "Bắt đầu", "Hoàn thành", "Hoàn tác". Không có việc nào → áp BR-10 ("Bạn chưa có việc nào được giao. Khi có, nút Bắt đầu nằm ở đây").
- **AC-04.4** Bài Quản lý "Sửa bảng giá" ở `/admin/pricing`: chọn cụm sân, chọn sân con, thẻ ngày trong tuần, nút "Sửa" (mở hộp sửa – người dùng tự bấm), "Áp dụng cho ngày khác", giải thích giờ thường / cao điểm / cuối tuần. Bài không lưu giá, không mở hộp sửa hộ.
- **AC-04.5** Bài Quản lý "Giao việc trên Kanban" ở `/admin/tasks`: "Thêm việc", 4 cột Mới → Đã giao → Đang làm → Xong, kéo thả thẻ (bài **không** kéo thẻ hộ; chỉ minh hoạ bằng mũi tên giữa hai cột), bộ lọc. Ở 375px bộ lọc nằm trong nút "Lọc" → bước chỉ vào nút "Lọc" thay cho 3 ô chọn (BR-11).
- **AC-04.6** "Xuất Excel" **chưa** có bài ở bước này (bước 20 chưa làm); danh sách của Quản lý không hiện bài trống hay bài "sắp có" (BR-04) **[Đề xuất Q4]**.
- **AC-04.7** (hết phiên) Given phiên hết hạn giữa bài When chuyển trang Then đi qua `/login` như hiện có; bài kết thúc, tiến độ giữ "Đang dở"; không tự chạy lại sau đăng nhập.

### US-05: Bài không vỡ khi trang khác dự kiến hoặc người dùng đi lệch
**Là** Khách hàng, Nhân viên hoặc Quản lý, **tôi muốn** bài hướng dẫn tự xử lý khi trang đang tải, thiếu dữ liệu hay tôi bấm sang chỗ khác **để** không bị kẹt hay thấy Rái Cá chỉ vào chỗ trống.

- **AC-05.1** (đang tải) Given phần tử đích chưa có vì trang đang tải (skeleton) Then bài chờ, Rái Cá ở trạng thái "đang nghĩ", tối đa **5 giây**; phần tử xuất hiện → đi tiếp bình thường (BR-10).
- **AC-05.2** (không có phần tử) Quá 5 giây vẫn không có, hoặc trang ở trạng thái lỗi / rỗng Then: bước đánh dấu "bỏ được" → bỏ qua sang bước kế; bước bắt buộc → Rái Cá (xin lỗi) đứng giữa màn hình nói "Rái Cá chưa tìm thấy phần này trên trang. Bạn thử tải lại hoặc xem bước tiếp nhé" kèm "Tiếp" và "Thoát". Không bao giờ chỉ vào vùng trống, không báo lỗi kỹ thuật (BR-10).
- **AC-05.3** (đi lệch trang) Given bài đang ở `/booking/new` When người dùng tự sang trang không thuộc bài (vd bấm menu "Đơn của tôi") Then bài tạm dừng, lớp phủ biến mất, tiến độ lưu "Đang dở"; Rái Cá không đuổi theo. Mở lại bài từ widget → hỏi xem tiếp hay bắt đầu lại (AC-01.2).
- **AC-05.4** (thao tác thật trong bài) Lớp làm sáng **không** chặn phần tử đích: người dùng bấm được phần tử đó. Nếu người dùng tự hoàn tất thao tác ghi dữ liệu (vd tự bấm "Xác nhận đặt" và đặt thành công) Then bài kết thúc với lời chúc "Bạn làm được rồi!" (Rái Cá vui), đánh dấu "Đã xem". Kết quả lỗi (409, mất mạng) vẫn hiện thông báo lỗi của trang như hiện nay; bài không che thông báo đó (BR-02, BR-08).
- **AC-05.5** (đổi kích thước, cuộn) When người dùng cuộn tay, xoay điện thoại, đổi cỡ cửa sổ hoặc bàn phím ảo bật Then Rái Cá, vùng sáng và bong bóng bám theo phần tử đích ngay ở lần vẽ kế tiếp (không thấy Rái Cá / vùng sáng lệch khỏi phần tử khi kiểm bằng mắt); phần tử cuộn ra khỏi màn hình thì bong bóng thu về mép với mũi tên chỉ hướng phần tử (BR-08).
- **AC-05.6** (giao diện đổi) Khi lập trình viên đổi giao diện mà làm mất một `data-tour` đang dùng Then test tự động báo lỗi trước khi merge (BR-13), không đợi người dùng gặp.

### US-06: Dùng được bằng bàn phím, trình đọc màn hình, điện thoại và không làm chậm web
**Là** Khách hàng, Nhân viên hoặc Quản lý, **tôi muốn** bài hướng dẫn dùng được bằng bàn phím, trên điện thoại nhỏ và khi bật giảm chuyển động **để** ai cũng học được.

- **AC-06.1** (bàn phím) Mỗi bước, focus chuyển vào bong bóng (`role="dialog"`, tên "Hướng dẫn: <tên bài>"); Tab / Shift+Tab chỉ đi vòng giữa **phần tử đích** và các nút "Quay lại", "Tiếp", "Thoát" (focus trap); `Esc` = Thoát; `→` / `←` = Tiếp / Quay lại khi focus đang ở bong bóng. Vòng focus nhìn rõ ở giao diện sáng và tối (BR-07).
- **AC-06.2** (trình đọc màn hình) Mỗi bước đọc **một lần**: "Bước 2 trên 6. Chọn ngày bạn muốn chơi"; phần tử đích được nối với bong bóng bằng `aria-describedby`. Rái Cá và lớp tối là trang trí (`aria-hidden`), không đọc.
- **AC-06.3** (giảm chuyển động) Given bật `prefers-reduced-motion: reduce` Then Rái Cá **không bay**: hiện thẳng ở vị trí mới (đổi trong ≤ 150ms, không di chuyển), không nhún, cuộn trang tức thì thay vì cuộn mượt; dùng bản 2.5D (BR-08).
- **AC-06.4** (điện thoại 375px) Then Rái Cá (cao ≤ 64px) đứng ở **mép màn hình** phía không có phần tử đích, bong bóng rộng = màn hình − 32px, cao tối đa 40% màn hình, có **mũi tên** chỉ vào phần tử đích; phần tử đích và bong bóng không chồng nhau; không che thanh "Xác nhận đặt" dính đáy, trừ khi chính nó là phần tử đích (BR-11).
- **AC-06.5** (hiệu năng) Given chưa mở bài nào When tải `/`, `/venues/[slug]` Then không tải mã của bộ chạy hướng dẫn (phần luôn tải – tầng 0 – **≤ 1,5 KB**); Lighthouse Mobile (trung vị 3 lần) trên `/` và một trang `/venues/[slug]`, đo `main` và branch bằng **cùng một cách** (cùng API, cùng máy): mỗi hạng mục **không thấp hơn `main` quá 2 điểm**, CLS không tăng. Mốc tuyệt đối **≥ 90** ở cả 4 hạng mục chốt bằng số PageSpeed Insights trên production khi nghiệm thu; nếu nền `main` đã < 90 (RISK-1 của realtime-slots) thì không tính là lỗi của bước này, chủ dự án xử lý riêng (BR-12).
- **AC-06.6** Mọi chữ trong bài bằng tiếng Việt có dấu, ngắn (≤ 160 ký tự mỗi bong bóng); số tiền, giờ, ngày nếu có theo định dạng Việt Nam (`120.000 ₫`, `18:30`, `12/12/2026`).

## 2. Quy tắc nghiệp vụ

| Mã | Quy tắc |
| --- | --- |
| BR-01 | **Một file cấu hình** khai báo mọi bài: mã bài, tên, vai trò, phiên bản, trang bắt đầu, danh sách bước (đường dẫn trang, tên `data-tour` của phần tử đích, phần tử thay thế cho màn hình < 640px nếu có, chữ bong bóng, cờ "bỏ được", kiểu bước "chỉ xem" hoặc "chờ người dùng bấm"). Thêm / sửa bài không sửa component bộ chạy. Mỗi bài **3–8 bước**. |
| BR-02 | **Không thao tác thật thay người dùng.** Bài chỉ được: đổi URL (trang không cần tham số ghi), cuộn trang, làm sáng, hiện bong bóng. Cấm: bấm hộ, điền hộ, chọn hộ, kéo hộ, bật camera, gửi bất kỳ request ghi nào (POST / PATCH / PUT / DELETE). Bước "chờ người dùng bấm" chỉ dùng cho phần tử **không ghi dữ liệu** (mở bảng chi tiết, mở hộp sửa, chọn radio, chọn ô giờ); phần tử ghi dữ liệu (Xác nhận đặt, xác nhận Huỷ, Check-in, Lưu giá, kéo thẻ) chỉ là bước "chỉ xem". |
| BR-03 | **Theo vai trò:** Khách thấy bài Khách; Nhân viên thấy bài Nhân viên; Quản lý thấy bài Quản lý. Vai trò lấy từ phiên ở frontend, chỉ quyết định danh sách hiện ra; không phải cơ chế bảo mật (máy chủ vẫn kiểm quyền mọi trang / API). |
| BR-04 | **Danh sách bài bước này (10 bài):** Chưa đăng nhập: (1) Tìm sân và chọn giờ (`/venues/[slug]`, dừng ở ô giờ, nhắc đăng nhập để đặt; khách đã đăng nhập không thấy bài này vì đã nằm trong phần đầu bài 2). Khách: (2) Đặt sân một lần (`/venues/[slug]` → `/booking/new`, 1–4 giờ, mốc 30 phút, ngày trong 14 ngày, thanh toán tại sân), (3) Đặt định kỳ (2–12 tuần, tất cả hoặc không, tối đa 3 chuỗi đang hoạt động), (4) Huỷ đơn (trước 24 giờ, huỷ từng buổi / cả chuỗi), (5) Mã QR check-in. Nhân viên: (6) Check-in khách, (7) Quét mã QR, (8) Việc của tôi. Quản lý: (9) Sửa bảng giá, (10) Giao việc trên Kanban. Xem Q5 (bài 1), Q4 (Excel). "Xuất Excel" thêm ở **bước 20** cùng chức năng xuất, không để chỗ trống ở bước này. |
| BR-05 | **Lưu tiến độ trong trình duyệt (`localStorage`), không lưu máy chủ** **[Đề xuất Q1]**. Khoá theo mã người dùng (khách chưa đăng nhập: khoá `guest`), mỗi bài lưu: trạng thái (Chưa xem / Đang dở / Đã xem), bước đang dở, phiên bản bài; thêm số lần đã gợi ý (tối đa 2) và cờ "Không hiện lại". Lý do: tài khoản demo trên bản công khai **dùng chung** (`customer@demo.local`, `staff@`, `admin@` – `DEMO_READONLY_EMAILS`), lưu máy chủ thì người lạ xem xong là người sau mất gợi ý; trình duyệt riêng của mỗi người xem demo thì đúng; không cần API, bảng mới, không thêm dữ liệu cá nhân. Đổi máy / xoá dữ liệu trình duyệt → gợi ý lại từ đầu (chấp nhận). `localStorage` lỗi / bị chặn → bài vẫn chạy, chỉ không nhớ tiến độ và **không** tự gợi ý (tránh gợi ý mỗi lần). Dữ liệu tiến độ đã lưu bị **hỏng** (không đọc được) nhưng `localStorage` vẫn ghi được → coi như chưa có dữ liệu: gợi ý bình thường rồi ghi đè dữ liệu hỏng. `sessionStorage` (cờ "đã gợi ý trong lần đăng nhập này") lỗi → **không** gợi ý. Không bao giờ báo lỗi kỹ thuật. Đăng xuất **không** xoá tiến độ. |
| BR-06 | **Tiến độ:** "Đang dở" khi thoát / tạm dừng ở bất kỳ bước nào, **kể cả bước cuối** ("Đang dở – bước n/n"); "Đã xem" **chỉ** khi bấm "Xong" ở bước cuối hoặc tự hoàn tất thao tác (AC-05.4). Lời chúc "Bạn làm được rồi!" chỉ dùng khi tự hoàn tất thao tác; bấm "Xong" thì lời kết thường. Bài đổi **phiên bản** trong cấu hình → "Đang dở" về "Chưa xem"; "Đã xem" giữ nguyên. |
| BR-07 | **Bong bóng và vùng sáng:** bong bóng có "Bước k/n", chữ ≤ 160 ký tự, nút "Quay lại" (chỉ lùi về bước **đã hiện** gần nhất; bước đã bị bỏ theo BR-10 không hiện lại; ẩn ở bước hiện đầu tiên), "Tiếp" (bước cuối là "Xong"), "Thoát". Vùng sáng: viền 3px màu nhấn + phần còn lại tối 50%, tương phản ≥ 3:1 với nền; phân biệt bằng viền chứ không chỉ màu. Lớp tối **không chặn bấm** phần tử đích; bấm vào vùng tối không thoát bài (tránh bấm nhầm), chỉ "Thoát" / `Esc` mới thoát. |
| BR-08 | **Rái Cá di chuyển:** bay theo đường cong 400–700ms, quay mặt theo hướng bay, tới nơi chuyển "chỉ tay" hướng về phần tử đích (cùng danh sách trạng thái của chat-widget BR-04); chờ phần tử → "đang nghĩ"; không tìm thấy → "xin lỗi"; xong bài → "vui". Tự cuộn để phần tử đích nằm trong vùng nhìn thấy và không bị bong bóng che. Bám theo khi cuộn / đổi kích thước / bàn phím ảo. `prefers-reduced-motion`: không bay, không cuộn mượt (AC-06.3). Rái Cá trong bài dùng **bản 2.5D** **[Đề xuất Q3]**. |
| BR-09 | **Bài nhiều trang:** chuyển trang trong bài là điều hướng phía client (không tải lại cả trang); bước kế chờ trang mới theo BR-10. Bài chỉ đi theo đường dẫn khai báo; người dùng sang trang khác → tạm dừng (AC-05.3). Khi bài chạy, nút nổi và khung chat ẩn; thoát / xong bài thì nút nổi hiện lại. |
| BR-10 | **Phần tử đích không có:** đang tải → chờ tối đa **5 giây** ("đang nghĩ"); trang lỗi / rỗng / không có dữ liệu (chưa có đơn, chưa có việc, lịch hôm nay trống) hoặc quá 5 giây → bước "bỏ được" thì bỏ, bước bắt buộc thì Rái Cá đứng giữa màn hình, nói câu thay thế khai báo trong cấu hình (hoặc câu chung ở AC-05.2). Trang ẩn widget (`/staff/scan`) vẫn chạy bài được, chỉ không có nút nổi. |
| BR-11 | **Màn hình < 640px (kiểm ở 375px):** Rái Cá đứng mép màn hình, bong bóng nằm phía trên hoặc dưới phần tử đích, có mũi tên; cao tối đa 40% màn hình; phần tử đích chỉ có trong sheet / menu thu gọn thì dùng phần tử thay thế khai báo trong cấu hình (vd nút "Lọc"). Không che thanh hành động dính đáy, khung quét camera, hay thông báo lỗi / toast của trang. |
| BR-12 | **Hiệu năng:** bộ chạy hướng dẫn và file cấu hình là chunk riêng, **chỉ tải** khi người dùng bấm mở bài hoặc khi cần hiện gợi ý lần đầu (đã đăng nhập). Trang công khai khi chưa đăng nhập không tải thêm gì. Không thêm thư viện tour bên ngoài nếu làm vượt ngân sách (để tech-lead chọn). Tiêu chí đo: AC-06.5 (chênh ≤ 2 điểm so với `main` đo cùng cách, tầng 0 ≤ 1,5 KB; ≥ 90 chốt bằng PageSpeed trên production). |
| BR-13 | **Selector ổn định và test:** phần tử đích chỉ chọn bằng thuộc tính `data-tour="<tên>"` (không dùng class, chữ trên nút hay thứ tự DOM). Có test quét mã nguồn: mọi `data-tour` khai báo trong cấu hình phải tồn tại trong `web/src`. **Mỗi bài có 1 test E2E** (Playwright) chạy hết các bước ở 375px và ở máy tính, kiểm: đúng phần tử được làm sáng, không có request ghi nào trong lúc chạy bài, `Esc` thoát và lưu tiến độ. |
| BR-14 | **Accessibility:** như AC-06.1, AC-06.2; tương phản chữ bong bóng ≥ 4.5:1 ở cả giao diện sáng và tối; nút trong bong bóng vùng bấm ≥ 44×44px. |

**Ngoài phạm vi:** lưu tiến độ trên máy chủ / đồng bộ giữa thiết bị, bài "Xuất Excel" (bước 20), bài cho trang `/admin/venues`, `/admin/bookings`, `/admin/calendar`, `/admin/staff`, `/admin/customers`, `/staff/inbox`, video / âm thanh, AI tự tạo bài (bước 24), trình soạn bài trên giao diện, đa ngôn ngữ, thống kê ai đã xem bài.

## 3. Sơ đồ luồng

```mermaid
flowchart TD
    A[Đăng nhập xong / mở widget] --> B{Lần đầu trên trình duyệt này<br/>và chưa tắt gợi ý, chưa quá 2 lần?}
    B -- Có --> C[Bong bóng gợi ý cạnh nút nổi]
    C -- Để sau / Esc --> C1[Tăng số lần gợi ý, ẩn]
    C -- Không hiện lại --> C2[Lưu cờ, không gợi ý nữa]
    C -- Xem ngay --> E
    B -- Không --> D[Người dùng bấm 'Hướng dẫn sử dụng' trong widget]
    D --> D1{Bài thuộc vai trò hiện tại?}
    D1 -- Không --> D2[Không hiện / không chạy bài]
    D1 -- Có --> E[Tải lười bộ chạy, đóng khung chat, ẩn nút nổi]
    E --> F{Đang ở trang của bước?}
    F -- Không --> F1[Chuyển trang client, không ghi dữ liệu]
    F1 --> G
    F -- Có --> G{Phần tử data-tour có trên trang?}
    G -- Đang tải --> G1[Rái Cá đang nghĩ, chờ tối đa 5 giây]
    G1 --> G
    G -- Không có / trang rỗng, lỗi --> H{Bước bỏ được?}
    H -- Có --> N
    H -- Không --> H1[Rái Cá xin lỗi giữa màn hình, câu thay thế]
    H1 --> N
    G -- Có --> I[Cuộn tới, Rái Cá bay tới và chỉ tay,<br/>làm sáng, bong bóng Bước k/n<br/>reduced-motion: hiện thẳng]
    I --> J{Người dùng làm gì?}
    J -- Esc / Thoát, kể cả ở bước cuối --> K[Đóng lớp, hiện nút nổi, lưu Đang dở]
    J -- Sang trang ngoài bài --> K
    J -- Tự hoàn tất thao tác ghi --> M[Rái Cá vui, lưu Đã xem]
    J -- Tiếp / tự bấm phần tử không ghi dữ liệu --> N{Còn bước?}
    N -- Có --> F
    N -- Không, đã bấm Xong --> M
```

## 4. Câu hỏi mở

- [ ] **Q1 – Lưu tiến độ ở đâu:** BA đề xuất `localStorage` theo từng tài khoản trên từng trình duyệt (BR-05), không API, không bảng mới, vì tài khoản demo dùng chung trên bản công khai và hướng dẫn không phải dữ liệu nghiệp vụ. Phương án khác: bảng `user_tour_progress` + 2 API (đọc / ghi) – nhớ được giữa thiết bị, nhưng tài khoản demo dùng chung sẽ "đã xem" cho mọi người xem demo và tốn thêm migration, test, review bảo mật. Chủ dự án chọn trình duyệt hay máy chủ?
- [ ] **Q2 – Tần suất gợi ý:** đề xuất gợi ý tối đa **2 lần** (lần 1 và lần đăng nhập sau nếu bấm "Để sau"), "Không hiện lại" / đã mở bất kỳ bài nào thì tắt hẳn, không bao giờ tự bật lại. Hay chỉ gợi ý **đúng 1 lần**? Với tài khoản demo trên bản công khai (người xem portfolio) có muốn gợi ý **luôn hiện** mỗi lần đăng nhập để khoe tính năng không?
- [ ] **Q3 – Rái Cá trong bài dùng 3D hay 2.5D:** đề xuất **2.5D (SVG)** cho mọi bài: bay quanh toàn trang bằng 3D cần canvas phủ cả màn hình, nặng và dễ giật trên điện thoại, ảnh hưởng Lighthouse; 2.5D đã có đủ trạng thái "chỉ tay". Hay muốn 3D khi máy đủ mạnh (cùng điều kiện chat-widget BR-13)?
- [ ] **Q4 – Bài "Xuất Excel" cho Quản lý:** roadmap ghi có, nhưng bước 20 chưa làm. Đề xuất **bỏ khỏi bước này**, ghi vào mô tả bước 20 "thêm bài hướng dẫn Xuất Excel vào file cấu hình" (chỉ thêm khai báo + `data-tour` + 1 test E2E). Không hiện mục "sắp có" để tránh bài trống. Đồng ý?
- [ ] **Q5 – Khách chưa đăng nhập:** đề xuất có 1 bài "Tìm sân và chọn giờ" trên `/venues/[slug]`, dừng ở ô giờ và nhắc đăng nhập (vì `/booking/new` cần đăng nhập); không tự gợi ý (giữ Lighthouse). Khi khách đăng nhập giữa bài thì bài kết thúc, không tự nối sang bài "Đặt sân một lần". Có cần bài cho khách chưa đăng nhập không, hay chỉ khi đã đăng nhập?
- [ ] **Q6 – Nhân viên / Quản lý có xem bài của Khách không:** đề xuất **không** (BR-03, danh sách gọn). Quản lý có cần xem mọi bài (để kiểm tra / hướng dẫn nhân viên) không?
- [ ] **Q7 – Trang bắt đầu khi dữ liệu demo trống:** bài "Check-in khách" cần lịch hôm nay có đơn; bản demo buổi tối có thể không còn đơn chưa check-in. Đề xuất bài vẫn chạy với câu thay thế (BR-10), **không** tạo dữ liệu giả cho bài. Đồng ý, hay muốn chế độ "dữ liệu minh hoạ" riêng cho bài (tốn thêm công)?
- [ ] **Q8 – Gợi ý có hiện trên trang ẩn widget / trang đang điền form không:** đề xuất không hiện trên `/staff/scan`, `/offline`, và chờ tới trang kế nếu trang đầu sau đăng nhập là `/booking/new` (đang điền form). Đồng ý?

> **Chủ dự án duyệt 2026-12-05: theo đề xuất** – Q1 lưu tiến độ localStorage theo tài khoản; Q2 gợi ý tối đa 2 lần, không tự bật lại; Q3 Rái Cá 2.5D; Q4 bài Xuất Excel để bước 20; Q5 khách chưa đăng nhập 1 bài, không tự gợi ý; Q6 nhân viên / quản lý không xem bài khách; Q7 dữ liệu trống dùng câu thay thế; Q8 không gợi ý ở /staff/scan, /offline, /booking/new; QT-1..QT-7 theo đề xuất Tech Lead.

> **Cập nhật 2026-12-05 theo câu hỏi QA:** chủ dự án chọn theo cách hiểu đề xuất của QA cho cả 4 câu (`test-cases.md` mục "Câu hỏi cho BA"); đã sửa BR-05, BR-06, BR-07, BR-12, AC-03.1, AC-03.8, AC-06.5 và sơ đồ luồng.
