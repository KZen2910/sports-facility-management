# Yêu cầu: Quên mật khẩu bằng mã OTP (forgot-password-otp)

- **Slug:** `forgot-password-otp` · **Trạng thái:** Đã duyệt (2026-12-13, Q1–Q13 theo đề xuất; sửa 2026-12-14 – QD-1, xem mục 4) · **Màn hình:** `/forgot-password` (mới, link từ `/login`); không làm Figma (chủ dự án chốt)
- **Liên quan:** auth BR-02 (chuẩn hoá email), BR-03 (quy tắc mật khẩu), BR-05 (bcrypt), BR-09 (không lộ email), BR-10 (rate limit, nới khi `NODE_ENV=test`); my-account BR-11..13 (đổi mật khẩu khi đã đăng nhập); account-tabs BR-13 (email bảo mật là bắt buộc, không tắt được), BR-16..18 + ADR-0030 (bảng `sessions`, thu hồi phiên); ADR-0008 (`token_version`); mcp-server BR-04 (đổi mật khẩu thu hồi token MCP); email BR-03, BR-04, BR-08, BR-09, BR-11, BR-12 + ADR-0014 (dispatcher gửi sau commit, hạn mức, che địa chỉ trong log, không gửi `demo.local` trên production); people BR-06..08 (tài khoản ngừng hoạt động), BR-12, BR-15 (Quản lý đặt lại mật khẩu nhân viên – giữ nguyên); ui-shell (khung trang, header / footer).

**Hiện trạng (không làm lại):** chưa có quên mật khẩu (auth, email, people, my-account, account-tabs đều ghi ngoài phạm vi). Người quên mật khẩu hiện chỉ có cách: Nhân viên nhờ Quản lý cấp mật khẩu tạm (people US-04); Khách và Quản lý không có cách nào. Module email (`api/src/modules/notifications`, nodemailer) đã có hàng đợi gửi sau commit, thử lại, hạn mức, che địa chỉ trong log, tắt gửi khi thiếu `SMTP_HOST`. Tài khoản demo (`DEMO_READONLY_EMAILS`) bị chặn đổi mật khẩu (403 `DEMO_ACCOUNT_READONLY`); tài khoản seed đều `@demo.local`, trên production không nhận email (email BR-12a).

## 1. User story và tiêu chí chấp nhận

### US-01: Yêu cầu mã xác nhận
**Là** Khách hàng, Nhân viên hoặc Quản lý quên mật khẩu, **tôi muốn** nhập email để nhận mã 6 chữ số **để** chứng minh tôi là chủ hộp thư và đặt lại mật khẩu.

- **AC-01.1** Given ở `/login` When bấm link "Quên mật khẩu?" (dưới ô mật khẩu) Then mở `/forgot-password`, ô email điền sẵn nếu đã gõ ở form đăng nhập (không đưa email lên URL – BR-15).
- **AC-01.2** Given tài khoản `an@gmail.com` đang hoạt động, không phải demo When nhập ` An@Gmail.com ` và bấm "Gửi mã" Then email được chuẩn hoá (auth BR-02); máy chủ tạo mã mới (BR-03), **không** huỷ các mã cũ còn hiệu lực, gửi email OTP (BR-09) **sau** khi lưu mã, response không chờ SMTP; giao diện sang bước 2 với câu chung BR-05 và đếm ngược "Gửi lại mã sau 60 giây".
- **AC-01.3** (không lộ email) Given email **chưa đăng ký**, tài khoản **ngừng hoạt động**, tài khoản **demo**, đang trong thời gian chờ gửi lại, hoặc đã hết lượt 5 mã trong 1 giờ (BR-06) When bấm "Gửi mã" Then response **giống hệt** AC-01.2 (cùng mã HTTP, cùng nội dung, thời gian tương đương – BR-05), giao diện cũng sang bước 2; chỉ là không có email nào được gửi.
- **AC-01.4** (dữ liệu sai) Email bỏ trống → "Vui lòng nhập email"; sai định dạng hoặc quá 191 ký tự → "Email không hợp lệ" (câu của auth); không gửi đi; gọi thẳng API → 400 "Dữ liệu không hợp lệ". Trường lạ trong body → 400.
- **AC-01.5** (rate limit) Quá **5 yêu cầu gửi mã / 15 phút / IP** (BR-07) → 429 "Bạn thử quá nhiều lần. Vui lòng thử lại sau 15 phút"; không tạo mã, không gửi email.
- **AC-01.6** (máy chủ tắt email) Given không cấu hình `SMTP_HOST` When gửi mã Then response vẫn như AC-01.2 (không lộ cấu hình); máy chủ ghi log `skipped`.

### US-02: Nhập mã và đặt mật khẩu mới
**Là** người đã nhận mã, **tôi muốn** nhập mã cùng mật khẩu mới **để** vào lại tài khoản.

- **AC-02.1** Given mã đúng, còn hạn, chưa dùng When nhập mã, mật khẩu mới `MatKhau2026`, nhập lại khớp, bấm "Đặt lại mật khẩu" Then mật khẩu được đổi (bcrypt), mã bị đánh dấu đã dùng, các mã còn hiệu lực khác của tài khoản bị huỷ, mọi phiên và token MCP bị thu hồi (BR-10); giao diện chuyển `/login` với thông báo "Đã đặt lại mật khẩu. Vui lòng đăng nhập bằng mật khẩu mới", ô email điền sẵn [Q3].
- **AC-02.2** Ô mã: một ô `inputmode="numeric"`, `autocomplete="one-time-code"`, nhận đúng 6 chữ số (giữ số 0 ở đầu, vd `012345`); dán chuỗi có khoảng trắng / gạch (`012 345`, `012-345`) → tự bỏ ký tự không phải số. Sai dạng (thiếu số, có chữ) → "Mã xác nhận gồm 6 chữ số", không gửi đi.
- **AC-02.3** (mã sai / hết hạn) Mã không khớp mã nào còn hiệu lực của tài khoản, quá 10 phút, đã dùng, đã bị huỷ (do sai 5 lần hoặc do một mã khác của tài khoản vừa đặt lại thành công), hoặc email không có mã nào (chưa đăng ký / demo / ngừng hoạt động) → **cùng một** lỗi 400 "Mã xác nhận không đúng hoặc đã hết hạn. Nếu đã nhập sai nhiều lần, vui lòng gửi mã mới"; không đổi mật khẩu; không hiện số lần còn lại (BR-04, BR-05).
- **AC-02.4** (sai quá số lần) Given đã nhập sai 5 lần trong lúc mã còn hiệu lực When nhập **đúng** mã đó ở lần thứ 6 Then vẫn bị từ chối như AC-02.3 (mã đã bị huỷ); phải gửi mã mới. Sau 4 lần sai, lần thứ 5 nhập đúng vẫn được chấp nhận (QB-2). Một lần nhập sai tính cho **mọi** mã còn hiệu lực của tài khoản lúc đó (BR-04).
- **AC-02.9** (nhiều mã còn hiệu lực) Given tài khoản có mã A (gửi lúc t) và mã B (gửi lại lúc t+61 giây), cả hai còn hạn When nhập mã A Then đặt lại thành công; mã B bị huỷ. Tương tự nếu nhập mã B thì mã A bị huỷ.
- **AC-02.5** (mật khẩu sai quy tắc) Mật khẩu mới không theo auth BR-03 hoặc nhập lại không khớp → báo dưới trường bằng **đúng câu đang dùng ở form đăng ký** (auth BR-03, BR-19, dùng lại schema chung – vd "Vui lòng nhập mật khẩu", "Vui lòng nhập lại mật khẩu"); gọi thẳng API → 400. Lỗi mật khẩu **không** tính là một lần nhập sai mã và **không** làm mất mã (BR-04).
- **AC-02.6** (đồng thời) Hai request đặt lại cùng mã đúng gửi song song → chỉ 1 thành công, request kia nhận lỗi AC-02.3.
- **AC-02.7** (rate limit) Quá **5 yêu cầu đặt lại / 15 phút / IP** (BR-07, bộ đếm riêng với gửi mã) → 429 "Bạn thử quá nhiều lần. Vui lòng thử lại sau 15 phút".
- **AC-02.8** (tài khoản bị ngừng giữa chừng) Given đã nhận mã When Quản lý ngừng tài khoản trước khi người dùng bấm đặt lại Then trả lỗi AC-02.3, không đổi mật khẩu (mã bị huỷ khi tài khoản ngừng hoặc kiểm `is_active` lúc đặt lại).

### US-03: Gửi lại mã
**Là** người chưa nhận được email, **tôi muốn** bấm "Gửi lại mã" **để** nhận mã mới mà không phải nhập lại email.

- **AC-03.1** Given đang ở bước 2, đã qua 60 giây When bấm "Gửi lại mã" Then gọi lại API gửi mã với email đang giữ ở bước 1; mã mới có hạn 10 phút tính từ lúc gửi lại; mã cũ **vẫn dùng được** đến hết hạn của nó (thư đến chậm không làm người dùng nhập nhầm mã cũ) [QD-1]; đếm ngược 60 giây bắt đầu lại; hiện "Đã gửi lại mã nếu email đã đăng ký".
- **AC-03.2** Trong 60 giây đầu nút "Gửi lại mã" bị khoá và hiện số giây còn lại. Gọi thẳng API trong 60 giây kể từ mã trước → response chung AC-01.3, **không** tạo mã mới, mã cũ vẫn dùng được (BR-06).
- **AC-03.3** (hết lượt) Tài khoản đã nhận **5 mã trong 1 giờ** (BR-06) → response chung, không gửi thêm; các mã còn hạn vẫn dùng được. Mã đầu tiên trong cửa sổ quá 1 giờ thì gửi được lại (cửa sổ trượt) [QD-1].
- **AC-03.4** Có link "Đổi email" ở bước 2 → về bước 1, giữ email trong ô để sửa.

### US-04: Biết khi mật khẩu của tôi bị đặt lại
**Là** chủ tài khoản, **tôi muốn** nhận email báo mật khẩu vừa được đặt lại và mọi thiết bị bị đăng xuất **để** phát hiện nếu không phải tôi làm [Q4].

- **AC-04.1** Given đặt lại thành công When transaction đã commit Then gửi email "Mật khẩu tài khoản của bạn đã được thay đổi" (BR-11) tới địa chỉ tài khoản; email có thời điểm (`dd/MM/yyyy HH:mm` giờ VN) và câu "Nếu không phải bạn, hãy dùng Quên mật khẩu để đặt lại ngay và liên hệ sân"; không có mật khẩu, mã, link đăng nhập tự động.
- **AC-04.2** Given tài khoản đang đăng nhập trên 3 thiết bị và có 2 token MCP When đặt lại mật khẩu thành công Then cả 3 phiên nhận 401 ở request tiếp theo (kể cả thiết bị đang dùng để đặt lại nếu đang đăng nhập), luồng SSE của các phiên bị đóng, 2 token MCP bị thu hồi (BR-10).
- **AC-04.3** Email OTP và email báo đổi mật khẩu luôn gửi dù Khách đã tắt các nhóm email ở tab Thông báo (account-tabs BR-13) và không xuất hiện trong danh sách công tắc.

### US-05: Trang `/forgot-password` dùng được trên điện thoại
**Là** người dùng điện thoại, **tôi muốn** trang quên mật khẩu gọn, đúng kiểu trang đăng nhập **để** làm xong trong một lần.

- **AC-05.1** Trang dùng khung ui-shell (header / footer chung) và cùng bố cục thẻ form với `/login`; đúng một `h1` ("Quên mật khẩu" ở bước 1, "Nhập mã xác nhận" ở bước 2 – cùng một trang, đổi tiêu đề theo bước); `title` "Quên mật khẩu"; `robots: { index: false }`, không có trong sitemap [Q12].
- **AC-05.2** 375px: một cột, nút ≥ 44 px, bàn phím số khi nhập mã; nút "Hiện / ẩn mật khẩu" có `aria-label`; mọi input có `label`; lỗi đọc được bằng trình đọc màn hình (`aria-live`); dùng được hoàn toàn bằng bàn phím.
- **AC-05.3** Trong lúc gửi: nút khoá và hiện "Đang gửi…", không gửi trùng khi bấm nhiều lần. Lỗi mạng / 5xx → "Không kết nối được máy chủ, vui lòng thử lại" kèm giữ nguyên dữ liệu đã nhập (trừ mật khẩu nếu chuyển trang). Không hiện mã HTTP hay chi tiết kỹ thuật.
- **AC-05.4** Tải lại trang ở bước 2 → về bước 1 (email không lưu ở URL, `localStorage`); mã đã gửi vẫn dùng được nếu người dùng nhập lại email và bấm "Đã có mã" [Q13].
- **AC-05.5** (đã đăng nhập) Người đang đăng nhập mở `/forgot-password` vẫn dùng được; đặt lại thành công thì phiên hiện tại cũng bị thu hồi và về `/login` [Q8].

## 2. Quy tắc nghiệp vụ

| Mã | Quy tắc |
| --- | --- |
| BR-01 | **Ai dùng được:** mọi vai trò (`CUSTOMER`, `STAFF`, `ADMIN`) có tài khoản **đang hoạt động** và **không** thuộc `DEMO_READONLY_EMAILS`. Tài khoản ngừng hoạt động / demo / không tồn tại: không tạo mã, không gửi email, response như tài khoản hợp lệ (BR-05) [Q6, Q7]. Chức năng Quản lý đặt lại mật khẩu nhân viên (people BR-15) giữ nguyên. |
| BR-02 | **Email nhập:** chuẩn hoá và kiểm định dạng như auth BR-02 (trim, chữ thường, ≤ 191 ký tự); body chỉ nhận đúng các trường cần thiết qua `validate(schema)`, trường lạ → 400. Email nhận thư luôn là địa chỉ **đã lưu** của tài khoản, không lấy từ body. |
| BR-03 | **Mã OTP:** 6 chữ số `000000`–`999999` sinh bằng bộ sinh số ngẫu nhiên an toàn (không `Math.random`), phân bố đều; chỉ lưu **chuỗi băm** của mã, không lưu / log / trả về bản rõ. Hiệu lực **10 phút** từ lúc tạo; dùng **1 lần**. Một tài khoản có thể có **nhiều mã cùng còn hiệu lực** (tối đa 5 do BR-06); tạo mã mới **không** huỷ mã cũ. Mã còn hiệu lực = chưa hết hạn, chưa dùng, chưa bị huỷ. Đặt lại thành công bằng một mã thì huỷ mọi mã còn lại của tài khoản. Dòng mã xoá khỏi DB sau tối đa **24 giờ** [Q1, QD-1]. |
| BR-04 | **Nhập sai:** mã nhập được so với **mọi** mã còn hiệu lực của tài khoản; khớp một mã là đúng. Nhập sai (không khớp mã nào) thì **mọi** mã còn hiệu lực lúc đó cùng tăng 1 lần sai. Mỗi mã tối đa **5 lần sai**; mã đủ 5 lần sai bị huỷ, sau đó cả mã đúng cũng bị từ chối. Vì một lần sai tính cho mọi mã đang hiệu lực, 5 lần sai liên tiếp huỷ hết các mã đang có của tài khoản [QD-1]. Đếm sai và đổi mật khẩu chạy có điều kiện / khoá dòng để request song song không vượt 5 lần và mã chỉ dùng được 1 lần. Lỗi kiểm dữ liệu (mật khẩu sai quy tắc, mã sai dạng) bị chặn ở `validate` trước khi so mã nên **không** tính là lần sai. Không trả số lần còn lại [Q1]. |
| BR-05 | **Chống dò email:** (a) gửi mã luôn trả **cùng một** response thành công "Nếu email này đã đăng ký tài khoản, chúng tôi đã gửi mã xác nhận gồm 6 chữ số. Mã có hiệu lực trong 10 phút." cho mọi email hợp lệ định dạng (có / không tồn tại, ngừng, demo, đang chờ gửi lại, hết lượt); (b) đặt lại với mọi lý do thất bại liên quan tới mã / tài khoản trả **cùng một** lỗi (AC-02.3); (c) thời gian phản hồi không phụ thuộc email có tồn tại: không chờ SMTP (gửi sau commit qua dispatcher), nhánh không có tài khoản / không có mã vẫn chạy phép so băm giả có cùng chi phí; (d) log không ghi email đầy đủ (che như email BR-11) và không ghi mã. Lỗi định dạng email (400) và rate limit (429) được phép khác vì không phụ thuộc dữ liệu tài khoản. |
| BR-06 | **Gửi lại:** tối thiểu **60 giây** giữa 2 lần tạo mã cho cùng tài khoản; tối đa **5 mã / tài khoản / 1 giờ** cửa sổ trượt [QD-1]. Vi phạm → không tạo mã, các mã cũ giữ nguyên, response chung BR-05. Email OTP **không** tính vào hạn mức 20 / người nhận và 10 / tài khoản của email BR-12b (có hạn mức riêng này), **có** tính vào hạn mức tổng `EMAIL_DAILY_LIMIT` (200) và hàng đợi 500; vẫn áp kiểm `demo.local` trên production (email BR-12a) [Q2]. |
| BR-07 | **Rate limit theo IP:** gửi mã **5 yêu cầu / 15 phút / IP**; đặt lại **5 yêu cầu / 15 phút / IP** (bộ đếm riêng); đếm **mọi** yêu cầu (thành công lẫn thất bại), ngoài giới hạn chung 300 / 15 phút / IP. Vượt → 429 "Bạn thử quá nhiều lần. Vui lòng thử lại sau 15 phút". `NODE_ENV=test` được nới như auth BR-10 [Q10]. |
| BR-08 | **Mật khẩu mới:** theo auth BR-03 (8–64 ký tự, có chữ Latin không dấu và chữ số), nhập lại phải khớp, kiểm lại ở máy chủ; lưu bcrypt (auth BR-05). Không bắt khác mật khẩu cũ [Q9]. |
| BR-09 | **Email OTP:** bắt buộc, không tắt được (account-tabs BR-13). Tiêu đề cố định "Mã đặt lại mật khẩu" (**không** chứa mã, để mã không hiện trên thông báo màn hình khoá) [Q11]. Nội dung: lời chào "Chào bạn,", mã 6 số in rõ, "Mã có hiệu lực 10 phút, đến HH:mm dd/MM/yyyy" (giờ VN), "Không chia sẻ mã này cho bất kỳ ai, kể cả nhân viên sân", "Nếu bạn không yêu cầu, hãy bỏ qua email này – mật khẩu của bạn không thay đổi". Không có link chứa mã, không link đăng nhập tự động. Có bản HTML + text như email BR-06; theo email BR-08, BR-09. Lỗi SMTP không thử lại quá mức của email BR-04 và không báo cho người dùng. |
| BR-10 | **Khi đặt lại thành công** (một transaction): cập nhật mật khẩu, tăng `token_version`, thu hồi **mọi** dòng `sessions` của tài khoản (`revokeUserSessions`, ADR-0030 – kể cả phiên đang mở trên chính trình duyệt này), thu hồi **mọi** token MCP (như mcp-server BR-04) [Q5], đánh dấu mã đã dùng và huỷ mọi mã còn hiệu lực khác của tài khoản (BR-03); sau commit đóng các luồng SSE và đưa email BR-11 vào hàng đợi. **Không** tự đăng nhập, không cấp cookie mới [Q3]. Không xoá bộ đếm đăng nhập sai. |
| BR-11 | **Email báo đã đổi mật khẩu** [Q4]: gửi sau commit cho tài khoản vừa đặt lại; bắt buộc, không tắt được; tiêu đề cố định "Mật khẩu của bạn đã được thay đổi"; nội dung theo AC-04.1; không tính vào hạn mức 20 / 10 của email BR-12b, có tính hạn mức tổng. Chỉ gửi cho đặt lại qua OTP; đổi mật khẩu ở `/account/password` và Quản lý đặt lại mật khẩu nhân viên chưa gửi (để sau). |
| BR-12 | **Tài khoản demo / seed:** demo (`DEMO_READONLY_EMAILS`) không nhận mã và không đặt lại được (giữ đúng tinh thần "demo không đổi mật khẩu" của account-tabs BR-10), response chung BR-05, không trả `DEMO_ACCOUNT_READONLY` để không khác response. Tài khoản seed `@demo.local` trên production đằng nào cũng không nhận email (email BR-12a). Muốn giới thiệu chức năng: tự đăng ký bằng email thật, hoặc ảnh chụp Mailpit trong README. |
| BR-13 | **Mã lỗi** (đề xuất cho Tech Lead, giao diện map sang tiếng Việt theo `error.code`): `BAD_REQUEST` (400, middleware `validate`), `INVALID_RESET_CODE` (400, AC-02.3), `TOO_MANY_REQUESTS` (429) – chốt theo TQ-1 của design. Không có mã lỗi nào nói "email không tồn tại", "tài khoản bị khoá", "tài khoản demo" ở hai route này. |
| BR-14 | **Đồng bộ với chức năng khác:** link "Quên mật khẩu?" ở `/login`; tab Đổi mật khẩu (`/account/password`) thêm link "Quên mật khẩu hiện tại?" → `/forgot-password` [Q8]; cập nhật trang Chính sách bảo mật (dùng email để gửi mã đặt lại mật khẩu) và collection Postman / `docs/api/README.md` (giới hạn BR-06, BR-07). |
| BR-15 | **Giao diện:** 375px trước; một trang 2 bước (bước 1 email, bước 2 mã + mật khẩu mới + nhập lại); email chỉ giữ trong state của trang (không URL, không `localStorage`, không `sessionStorage`); trang không lấy dữ liệu nên không cần skeleton / rỗng, nhưng có trạng thái đang gửi và lỗi kèm thử lại (AC-05.3); lỗi tiếng Việt theo `error.code`; `robots: { index: false }`. |

**Ngoài phạm vi:** đặt lại bằng link trong email, SMS / Zalo OTP, xác minh email khi đăng ký, đổi email, xác thực 2 lớp (2FA) khi đăng nhập, câu hỏi bảo mật, CAPTCHA, khoá tài khoản sau nhiều lần đăng nhập sai, email báo đổi mật khẩu cho luồng `/account/password` và Quản lý đặt lại, email cảnh báo đăng nhập thiết bị mới, quên mật khẩu cho token MCP / tài khoản qua ứng dụng AI (token MCP chỉ bị thu hồi), giao diện Quản lý xem lịch sử yêu cầu đặt lại.

## 3. Sơ đồ luồng

```mermaid
flowchart TD
    A[/login bấm Quên mật khẩu?/] --> B[/forgot-password bước 1: nhập email/]
    B --> C{Email đúng định dạng?}
    C -- Không --> C1[Báo Email không hợp lệ, không gửi]
    C -- Có --> D{Quá 5 yêu cầu gửi mã / 15 phút / IP?}
    D -- Có --> D1[429 Bạn thử quá nhiều lần, thử lại sau 15 phút]
    D -- Không --> E{Tài khoản tồn tại, đang hoạt động, không phải demo, qua 60 giây, chưa đủ 5 mã / 1 giờ?}
    E -- Không --> F[Không tạo mã, không gửi email]
    E -- Có --> G[Tạo mã 6 số hạn 10 phút, giữ nguyên mã cũ còn hạn, commit, gửi email OTP sau commit]
    F --> H[Response chung: Nếu email đã đăng ký, mã đã được gửi]
    G --> H
    H --> I[Bước 2: nhập mã + mật khẩu mới + nhập lại]
    I --> I2{Gửi lại mã sau 60 giây?}
    I2 -- Có --> D
    I --> J{Mã đúng dạng, mật khẩu đúng quy tắc, nhập lại khớp?}
    J -- Không --> J1[Báo lỗi dưới trường, không tính lần sai]
    J -- Có --> K{Quá 5 yêu cầu đặt lại / 15 phút / IP?}
    K -- Có --> D1
    K -- Không --> L{Tài khoản đang hoạt động và mã khớp một trong các mã còn hiệu lực?}
    L -- Không --> L1[Mọi mã còn hiệu lực +1 lần sai; mã đủ 5 lần bị huỷ. Báo chung: Mã không đúng hoặc đã hết hạn]
    L1 --> I
    L -- Có --> M[Transaction: đổi mật khẩu, tăng token_version, thu hồi mọi phiên + token MCP, đánh dấu mã đã dùng, huỷ các mã còn lại]
    M --> N[Sau commit: đóng SSE, gửi email Mật khẩu đã được thay đổi]
    N --> O[Chuyển /login: Đã đặt lại mật khẩu, vui lòng đăng nhập]
```

## 4. Câu hỏi mở

Mỗi câu có **đề xuất**; nếu đồng ý tất cả, chỉ cần trả lời "đồng ý đề xuất". BR / AC ở trên đã viết theo đề xuất.

- [x] **Q1 – Độ dài, thời hạn, số lần sai của mã.** Đề xuất: 6 chữ số, hạn **10 phút**, tối đa **5 lần sai / mã**, dọn mã cũ sau 24 giờ. Với 5 mã / ngày × 5 lần thử, xác suất đoán trúng ≈ 25 / 1.000.000 mỗi ngày mỗi tài khoản. Phương án khác: hạn 15 phút, 3 lần sai. *(Sửa 2026-12-14 theo QD-1: hạn mức đổi thành 5 mã / 1 giờ nên trần là ≈ 25 / 1.000.000 mỗi **giờ** mỗi tài khoản – xem QD-1.)*
- [x] **Q2 – Gửi lại và hạn mức email.** *(Sửa 2026-12-14 theo QD-1: **5 mã / tài khoản / 1 giờ**, gửi mã mới không huỷ mã cũ.)* Đề xuất ban đầu: chờ **60 giây** giữa 2 lần gửi, tối đa 5 mã / tài khoản / 24 giờ; email OTP có hạn mức riêng (không ăn vào 20 / người nhận, 10 / tài khoản của email xác nhận đơn – để khách vừa đặt nhiều đơn vẫn lấy được mã) nhưng **tính** vào hạn mức tổng 200 / ngày (bảo vệ hạn mức nhà cung cấp SMTP). Rủi ro chấp nhận: kẻ xấu dùng nhiều IP có thể làm hết hạn mức tổng trong ngày.
- [x] **Q3 – Tự đăng nhập sau khi đặt lại?** Đề xuất: **không** – chuyển `/login`, điền sẵn email, người dùng đăng nhập bằng mật khẩu mới (đơn giản, đi qua đúng luồng tạo phiên ADR-0030 và rate limit đăng nhập). Phương án khác: tự đăng nhập luôn như đăng ký (auth BR-08).
- [x] **Q4 – Email báo "mật khẩu đã được thay đổi".** Đề xuất: **có**, chỉ cho luồng đặt lại bằng OTP trong chức năng này; đổi mật khẩu ở `/account/password` và Quản lý đặt lại mật khẩu nhân viên để chức năng "email bảo mật" sau (giữ phạm vi PR gọn). Phương án khác: gửi luôn cho cả đổi mật khẩu ở `/account/password` (thêm ít việc vì dùng chung mẫu thư).
- [x] **Q5 – Thu hồi token MCP khi đặt lại?** Đề xuất: **có**, nhất quán mcp-server BR-04 (đổi mật khẩu thu hồi token) – người quên mật khẩu có thể đang nghi bị lộ tài khoản. Trang bước 2 ghi trước "Đặt lại mật khẩu sẽ đăng xuất mọi thiết bị và thu hồi token ứng dụng AI".
- [x] **Q6 – Tài khoản demo.** Đề xuất: không gửi mã, không đặt lại được, response chung như email không tồn tại (không báo riêng "tài khoản demo"); seed `@demo.local` trên production vốn không nhận email. Phương án khác: báo rõ "Tài khoản demo dùng mật khẩu ghi trong README" (thân thiện hơn, email demo vốn công khai, nhưng tạo một nhánh response khác).
- [x] **Q7 – Tài khoản ngừng hoạt động.** Đề xuất: không gửi mã, response chung (không lộ trạng thái, như auth BR-09 / people BR-08 với mật khẩu sai). Có mã từ trước khi bị ngừng → đặt lại bị từ chối như mã sai (AC-02.8). Phương án khác: gửi email "Tài khoản đã bị ngừng hoạt động, vui lòng liên hệ quản lý sân".
- [x] **Q8 – Người đang đăng nhập.** Đề xuất: `/forgot-password` vẫn dùng được khi đã đăng nhập (người quên mật khẩu hiện tại không đổi được ở `/account/password` vì phải nhập mật khẩu cũ); thêm link "Quên mật khẩu hiện tại?" ở tab Đổi mật khẩu; đặt lại xong thì phiên hiện tại cũng bị thu hồi. Phương án khác: chuyển người đã đăng nhập về trang mặc định theo vai trò.
- [x] **Q9 – Mật khẩu mới có phải khác mật khẩu cũ?** Đề xuất: **không bắt** (người dùng đã quên mật khẩu cũ; so với băm cũ thêm một nhánh lỗi mà lợi ích thấp). Khác với my-account BR-11 (đổi khi đã đăng nhập phải khác).
- [x] **Q10 – Cách đếm rate limit 5 / 15 phút / IP.** Đề xuất: hai bộ đếm riêng (gửi mã, đặt lại), mỗi bộ 5, đếm mọi yêu cầu. Rủi ro chấp nhận: nhiều người chung một IP (wifi quán, công ty) có thể chặn nhau trong 15 phút. Phương án khác: một bộ đếm chung 5 cho cả hai (chặt hơn nhưng dễ tự khoá: gửi mã + 4 lần gõ sai là hết).
- [x] **Q11 – Mã có nằm trong tiêu đề email?** Đề xuất: **không** (tiêu đề "Mã đặt lại mật khẩu"), tránh lộ mã trên thông báo màn hình khoá. Phương án khác: "123456 là mã đặt lại mật khẩu của bạn" (tiện, nhiều dịch vụ làm vậy).
- [x] **Q12 – SEO trang `/forgot-password`.** Đề xuất: `robots: { index: false }`, không đưa vào sitemap, không cần chặn trong `robots.ts` (không phải khu vực riêng tư). Phương án khác: để như `/login` (chỉ có `title`).
- [x] **Q13 – Đã có mã nhưng tải lại trang.** Đề xuất: bước 1 có thêm link phụ "Tôi đã có mã" → sang bước 2 sau khi nhập email (không gọi API gửi mã), để người lỡ tải lại trang hoặc mở email trên máy khác không phải chờ mã mới. Phương án khác: không có link này, người dùng bấm "Gửi mã" lại (bị chờ 60 giây nếu vừa gửi, mã cũ vẫn dùng được nhưng giao diện khó hiểu).

### Quyết định sau review bảo mật
- [x] **QD-1 (2026-12-14) – Chống khoá khôi phục tài khoản.** Lý do: review bảo mật (mức Trung bình) chỉ ra kẻ xấu chỉ cần biết email, dùng nhiều IP gửi 5 yêu cầu là làm hết hạn mức 5 mã / 24 giờ của nạn nhân, và mỗi lần gửi mã mới lại huỷ mã nạn nhân vừa nhận → nạn nhân không đặt lại được mật khẩu cả ngày. Chủ dự án chốt: (1) gửi mã mới **không** huỷ mã cũ còn hiệu lực; (2) hạn mức theo tài khoản **5 mã / 1 giờ** (cooldown 60 giây giữ nguyên, job dọn vẫn xoá dòng quá 24 giờ); (3) đặt lại so mã nhập với **mọi** mã còn hiệu lực, một lần sai tăng số lần sai của mọi mã còn hiệu lực, mã đủ 5 lần sai bị huỷ (QB-2 giữ nguyên), thành công thì huỷ mọi mã còn lại; (4) response và mã lỗi không đổi. Đánh đổi đã chấp nhận: trần xác suất đoán trúng tăng từ ≈ 25 / 10^6 mỗi ngày lên ≈ 25 / 10^6 mỗi giờ mỗi tài khoản (vẫn bị rate limit IP BR-07 chặn); kẻ xấu nhập sai 5 lần vẫn làm huỷ mã đang có của nạn nhân, nạn nhân gửi lại sau 60 giây. Đã sửa: AC-01.2, AC-01.3, AC-02.1, AC-02.3, AC-02.4, AC-02.9 (mới), AC-03.1, AC-03.3, BR-03, BR-04, BR-06, BR-10, sơ đồ luồng, Q1, Q2.
- [x] **QD-2 (2026-12-14) – Chấp nhận khả năng đoán mã tăng sau QD-1.** Review bảo mật tự động (mức Trung bình) báo lại đánh đổi của QD-1: một lần đoán được so với tối đa 5 mã còn hiệu lực, trần ≈ 25 / 10^6 mỗi giờ (≈ 0,06% / ngày nếu kẻ xấu nhắm liên tục một tài khoản bằng nhiều IP; mỗi lần thử nạn nhân đều nhận email). Phương án đã cân nhắc: mã 8 số; trần 20 lần sai / tài khoản / ngày (gây lại khoá khôi phục). Chủ dự án chọn **giữ nguyên** (mã 6 số, không thêm trần ngày).

### Câu hỏi của QA (chốt 2026-12-13, theo đề xuất)
- [x] **QB-1 – "Thời gian phản hồi tương đương" (AC-01.3, BR-05c).** Kiểm bằng cấu trúc (202 trả trước mọi truy vấn phụ thuộc tài khoản; bcrypt và so băm giả chạy ở mọi nhánh), không viết test đo ms trên CI.
- [x] **QB-2 – Ranh giới lần sai (AC-02.4).** Sau 4 lần sai, lần nhập đúng thứ 5 vẫn được chấp nhận; mã chỉ bị huỷ khi đủ 5 lần sai, lần thứ 6 bị từ chối dù đúng.
- [x] **QB-3 – Tài khoản ngừng rồi mở lại trong 10 phút.** Chỉ test trạng thái ngừng tại lúc đặt lại; nhánh "mở lại" là rủi ro đã chấp nhận (design mục 5), không viết test.
