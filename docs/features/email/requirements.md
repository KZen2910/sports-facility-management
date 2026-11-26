# Yêu cầu: Email xác nhận đặt sân và báo huỷ đơn

- **Slug:** `email` · **Trạng thái:** Đã duyệt (2026-11-25, cùng design.md; Q1–Q11 và TL-1..TL-7 theo đề xuất; Q-QA-01..11 của QA chốt theo đề xuất cùng ngày – mục 5) · **Màn hình:** không có màn hình mới (chỉ email gửi đi; web giữ nguyên, không thêm câu báo email – TL-3)
- **Bước lộ trình:** 12. **Liên quan:** booking BR-11 (email xác nhận để bước 12); recurring-booking BR-12 (huỷ một buổi / cả chuỗi); my-account BR-06, BR-07 (khách huỷ); admin-bookings BR-05..BR-09, BR-11, Q19 (Quản lý huỷ hộ kèm lý do, "báo khách ở bước 12"); people BR-14 (ngừng khách kèm huỷ đơn sắp tới, "không gửi email – bước 12"); `api/src/lib/seedAccounts.ts`, `DEMO_READONLY_EMAILS`; ADR-0009 (huỷ bằng một câu `UPDATE` autocommit).

Ví dụ dùng chung: hôm nay Thứ Tư `25/11/2026` (giờ VN). Khách "Nguyễn Văn An" (`customer@demo.local`) đặt đơn #123: "Sân 1 – CLB Pickleball Sao Mai", Thứ Bảy `28/11/2026`, `18:00 – 19:30`, `270.000 ₫`.

## 1. User story và tiêu chí chấp nhận

### US-01: Email xác nhận đặt một lần
**Là** Khách hàng, **tôi muốn** nhận email xác nhận ngay sau khi đặt sân **để** có bằng chứng đặt chỗ và xem lại giờ chơi mà không cần mở web.

- **AC-01.1** Given đặt đơn #123 thành công (201) When vài giây sau mở hộp thư (dev: Mailpit `http://localhost:8025`) Then có đúng **1** email gửi tới `customer@demo.local`, tiêu đề "Xác nhận đặt sân – Đơn #123 – 28/11/2026", nội dung theo BR-06: lời chào "Chào bạn," (không chèn họ tên – BR-06, sửa theo review 2026-11-26), mã đơn #123, cụm "CLB Pickleball Sao Mai", "Sân 1", môn, "Thứ Bảy 28/11/2026, 18:00 – 19:30", "270.000 ₫", "Thanh toán tại sân", hạn huỷ "18:00 27/11/2026", nút / link "Xem đơn của tôi" tới `/account/bookings`.
- **AC-01.1b** (đặt sát giờ – Q-QA-02) Given lúc 14:00 25/11/2026 khách đặt đơn chơi 20:00 cùng ngày (hạn huỷ 20:00 24/11 đã qua lúc đặt) When nhận email Then **không** ghi hạn huỷ mà ghi "Đơn này không huỷ online được vì còn dưới 24 giờ".
- **AC-01.2** Given email AC-01.1 When mở bằng trình đọc chỉ hiện văn bản Then có bản text đủ cùng thông tin và link (BR-06).
- **AC-01.3** (đặt không thành công) Given đặt trùng giờ (409 `BOOKING_CONFLICT`), bấm 2 lần (409 `ALREADY_BOOKED`) hoặc lỗi 422 bất kỳ When xử lý xong Then **không** gửi email nào (BR-02).
- **AC-01.4** (đặt song song) Given 2 request đặt cùng sân cùng giờ gửi đồng thời When 1 thành công, 1 nhận 409 Then chỉ có **1** email, gửi cho khách thành công.

### US-02: Email xác nhận đặt định kỳ
**Là** Khách hàng, **tôi muốn** nhận một email tổng hợp khi đặt chuỗi **để** biết đủ các buổi mà hộp thư không bị dồn nhiều email.

- **AC-02.1** Given đặt chuỗi 8 buổi tối Thứ Ba từ `01/12/2026`, `18:00 – 19:30` thành công When kiểm hộp thư Then có **1** email (không phải 8) tiêu đề "Xác nhận đặt sân định kỳ – 8 buổi từ 01/12/2026"; nội dung: "Thứ Ba hằng tuần, 18:00 – 19:30", cụm, sân, bảng 8 dòng (Buổi k/8 · ngày `dd/MM/yyyy` · mã đơn · giá), tổng chuỗi, "Thanh toán tại sân, theo từng buổi", link "Xem đơn của tôi" (BR-07).
- **AC-02.2** (lỗi) Chuỗi bị 409 (`BOOKING_CONFLICT` kèm ngày trùng, `ALREADY_BOOKED`) hoặc 422 (`RECURRING_LIMIT_REACHED`, …) → không gửi email.

### US-03: Email khi tôi tự huỷ đơn / huỷ chuỗi
**Là** Khách hàng, **tôi muốn** nhận email xác nhận đã huỷ **để** chắc chắn việc huỷ đã ghi nhận.

- **AC-03.1** Given huỷ đơn #123 thành công ở `/account/bookings` (còn ≥ 24 giờ) When kiểm hộp thư Then có 1 email "Đã huỷ đơn #123" gồm mã đơn, cụm, sân, ngày giờ, giá, "Huỷ lúc 10:15 25/11/2026", "Không phát sinh phí" (bản 1 trả tại sân), link đặt sân mới `/venues`.
- **AC-03.1b** (huỷ lẻ một buổi của chuỗi – TL-5) Given đơn #130 là buổi 3/8 của một chuỗi When khách huỷ riêng buổi đó thành công Then có 1 email cùng loại AC-03.1, tiêu đề "Đã huỷ đơn #130", nội dung thêm dòng "Buổi 3/8 của lịch định kỳ"; các buổi khác của chuỗi giữ nguyên, không có email tổng hợp.
- **AC-03.2** Given chuỗi tối Thứ Năm 8 buổi còn 6 buổi sắp tới, buổi gần nhất (26/11/2026) còn dưới 24 giờ When "Huỷ cả chuỗi" thành công Then 1 email "Đã huỷ 5 buổi của lịch định kỳ" liệt kê 5 buổi đã huỷ và ghi rõ "Buổi Thứ Năm 26/11/2026 vẫn giữ vì còn dưới 24 giờ" (recurring-booking BR-12).
- **AC-03.3** (lỗi) Huỷ bị từ chối (quá hạn 24 giờ 422, đã huỷ 409, không phải đơn của mình 404, chưa đăng nhập 401) → không gửi email. Huỷ chuỗi mà không buổi nào đổi trạng thái → không gửi.
- **AC-03.4** (huỷ đồng thời) Given khách và Quản lý cùng huỷ đơn #123 When chỉ 1 yêu cầu thành công (my-account BR-09) Then chỉ 1 email, theo người huỷ thành công.

### US-04: Email khi sân huỷ đơn của tôi
**Là** Khách hàng, **tôi muốn** được báo qua email kèm lý do khi Quản lý huỷ đơn của tôi **để** không đến sân vô ích và biết vì sao.

- **AC-04.1** Given Quản lý huỷ hộ đơn #123 với lý do "Sân bảo trì mặt sân" When huỷ thành công Then khách nhận 1 email "Sân đã huỷ đơn #123 của bạn" gồm thông tin đơn, lý do nguyên văn (đã escape, BR-09), "Mọi thắc mắc vui lòng liên hệ sân" kèm **tên và địa chỉ cụm** (bảng `venues` chưa có cột số điện thoại nên không ghi SĐT – TL-1); **không** có tên Quản lý (Q8). Nếu đơn là buổi 3/8 của một chuỗi thì nội dung thêm "Buổi 3/8 của lịch định kỳ", tiêu đề giữ nguyên (Q-QA-05).
- **AC-04.1b** (khách đã ngừng – Q-QA-04) Given khách đã bị ngừng tài khoản (không kèm huỷ) When Quản lý huỷ hộ một đơn hoặc phần còn lại của chuỗi của khách đó Then email vẫn gửi như AC-04.1 / AC-04.2 nhưng **không có link nào** (bỏ cả "Xem đơn của tôi" và "Đặt sân khác" – tài khoản ngừng không đăng nhập / đặt sân được; PM điều chỉnh 2026-11-25), chỉ ghi "Vui lòng liên hệ sân", giống AC-04.3.
- **AC-04.2** Given Quản lý "Huỷ phần còn lại của chuỗi" (5 buổi) When thành công Then 1 email "Sân đã huỷ 5 buổi định kỳ của bạn" liệt kê 5 buổi + lý do.
- **AC-04.3** Given Quản lý ngừng tài khoản khách và chọn "Huỷ luôn các đơn sắp tới" (3 đơn lẻ + 4 buổi chuỗi) When thành công Then 1 email "Sân đã huỷ 7 đơn của bạn" liệt kê các đơn + lý do; **không có link nào** (kể cả "Đặt sân khác"; tài khoản không đăng nhập được) mà ghi "Vui lòng liên hệ sân" (Q5, Q-QA-01). Đơn ở nhiều cụm → liệt kê **mỗi cụm một dòng** "tên – địa chỉ", mỗi cụm một lần, theo thứ tự xuất hiện trong bảng (Q-QA-03). `cancelledCount 0` hoặc không chọn huỷ → không gửi.
- **AC-04.4** (lỗi / quyền) Huỷ hộ bị từ chối (403 không phải Quản lý, 403 `DEMO_ACCOUNT_READONLY`, 422 `BOOKING_NOT_CANCELLABLE`, 422 `NOTHING_TO_CANCEL`, 429) → không gửi email.
- **AC-04.5** (chèn mã) Given lý do huỷ là `<b>Sân</b> <script>alert(1)</script>` When mở email Then thấy nguyên văn các ký tự `<b>`, `<script>` dưới dạng chữ, không in đậm, không chạy script.

### US-05: Gửi email lỗi không làm hỏng đặt / huỷ
**Là** Khách hàng, **tôi muốn** việc đặt và huỷ sân vẫn thành công khi hệ thống email gặp sự cố **để** không mất chỗ vì lỗi không liên quan.

- **AC-05.1** Given máy chủ SMTP tắt (dev: tắt Mailpit) When đặt đơn Then API vẫn trả 201 trong thời gian bình thường – **dưới 1 giây** trên máy test kể cả khi SMTP treo không trả lời (Q-QA-06) – (không chờ SMTP), đơn có trong `/account/bookings`; sau 3 lần thử (≈ 2,5 phút) log có dòng `failed` kèm mã đơn, loại email, mã lỗi, **không** có mật khẩu SMTP hay nội dung email (BR-04, BR-11).
- **AC-05.2** Given SMTP tắt khi gửi rồi bật lại trong lúc thử lại (BR-04) When lần thử sau thành công Then khách nhận đúng 1 email.
- **AC-05.3** Given không cấu hình `SMTP_HOST` (kể cả khi `NODE_ENV=production`) When khởi động API Then API chạy bình thường, log 1 dòng "Email đang tắt (thiếu SMTP_HOST)"; đặt / huỷ thành công, không gửi email, không lỗi (BR-10).
- **AC-05.3b** (production bật email – TL-6) Given `NODE_ENV=production` và có `SMTP_HOST` nhưng thiếu `SMTP_PORT`, `SMTP_FROM` hoặc `WEB_URL`, hoặc `WEB_URL` không phải `https://`, hoặc `SMTP_FROM` còn giá trị mẫu (tên miền địa chỉ là `sfm.local`, không phân biệt hoa thường – Q-QA-11) When khởi động API Then API dừng với lỗi cấu hình rõ ràng (không in giá trị bí mật).
- **AC-05.3c** (`WEB_URL` sai dạng – Q-QA-11) Given ở **mọi** môi trường `WEB_URL` có path hoặc query (vd. `https://sfm.example/app`, `https://sfm.example?x=1`) When khởi động API Then API dừng với lỗi cấu hình (không tự cắt); riêng `/` ở cuối (`https://sfm.example/`) được tự bỏ, không lỗi.
- **AC-05.4** (test tự động) Given `NODE_ENV=test` When chạy `npm test` Then không mở kết nối mạng tới SMTP; test đọc được email "đã gửi" từ transport giả để kiểm người nhận, tiêu đề, nội dung (BR-10).
- **AC-05.5** (tài khoản seed trên bản demo – TL-7) Given `NODE_ENV=production`, email bật When `customer@demo.local` (hoặc bất kỳ địa chỉ có tên miền `demo.local` / `*.demo.local`, không phân biệt hoa thường, vd. `KHACH2@DEMO.LOCAL`, `a@sub.demo.local`) đặt / huỷ thành công Then thao tác vẫn thành công, **không** gửi email, log `skipped reason=demo_domain` (BR-12a, Q-QA-09). Địa chỉ `demo.local@gmail.com`, `a@demo.local.evil.com` vẫn gửi bình thường.

## 2. Quy tắc nghiệp vụ

| Mã | Quy tắc |
| --- | --- |
| BR-01 | **Sự kiện gửi email** (đều gửi cho khách chủ đơn): (1) đặt một lần thành công; (2) đặt chuỗi thành công – **1 email tổng hợp**; (3) khách huỷ một đơn / một buổi; (4) khách huỷ cả chuỗi – 1 email tổng hợp; (5) Quản lý huỷ hộ một đơn; (6) Quản lý huỷ phần còn lại của chuỗi – 1 email; (7) ngừng tài khoản khách kèm huỷ đơn sắp tới – 1 email tổng hợp. Mỗi thao tác thành công gửi **tối đa 1 email** (Q1). |
| BR-02 | **Không gửi:** thao tác bị từ chối (mọi mã 4xx / 5xx); huỷ không đổi dòng nào (`NOTHING_TO_CANCEL`, `cancelledCount 0`); check-in; Quản lý ngừng cụm / sân (đơn giữ nguyên); đổi hồ sơ, đổi mật khẩu; giao việc Kanban; nhắc trước giờ chơi (Q2). |
| BR-03 | **Thời điểm:** chỉ gửi **sau khi** transaction / câu `UPDATE` đã commit thành công; không gửi trong transaction đặt sân (không giữ khoá `courts FOR UPDATE` trong lúc chờ SMTP). Response API **không chờ** email: thời gian và mã trả về của đặt / huỷ không đổi so với trước bước 12 (Q3). |
| BR-04 | **Lỗi và thử lại:** lỗi gửi (SMTP từ chối, mất kết nối, hết thời gian) **không** đổi kết quả đặt / huỷ, không rollback, không báo lỗi cho người dùng. Mỗi lần gửi chờ tối đa **10 giây**; lỗi tạm thời thử lại tối đa **2 lần** (sau 30 giây, rồi 2 phút); vẫn lỗi → ghi log lỗi và bỏ. Lỗi vĩnh viễn (SMTP `5xx`, địa chỉ bị từ chối, **sai tài khoản SMTP `EAUTH`**) không thử lại; lỗi không có mã coi là tạm thời (Q-QA-07). **Hết 10 giây phía API mà SMTP chưa trả lời thì không thử lại** – thư có thể đã được giao, thử lại dễ ra 2 thư (BUG-01); log `failed … reason=timeout_unknown` (tối đa 1 lần gửi, chấp nhận có thể mất thư; sửa theo QA / review 2026-11-26). Hàng đợi gửi giữ tối đa **500** việc chưa có kết quả cuối, **tính cả việc đang chờ thử lại**; đầy thì việc mới bị bỏ, log `skipped` (Q-QA-08). API khởi động lại khi còn email chờ thử lại thì mất email đó – chấp nhận ở bản 1 (Q3 chốt "gửi sau commit trong tiến trình", ADR-0014). |
| BR-05 | **Người nhận:** chỉ địa chỉ email tài khoản của khách chủ đơn (đọc từ DB, không nhận từ body); đúng 1 người nhận ở `To`, không CC / BCC; không gửi cho Nhân viên, Quản lý. Tài khoản đã ngừng hoạt động vẫn nhận email báo huỷ ở sự kiện (7) (Q5), và ở sự kiện (5), (6) nếu Quản lý huỷ hộ sau khi đã ngừng; khi đó email không có link nào mà ghi "Vui lòng liên hệ sân" (Q-QA-04, PM điều chỉnh 2026-11-25: bỏ cả "Đặt sân khác"). |
| BR-06 | **Nội dung chung:** tiếng Việt; ngày `dd/MM/yyyy` kèm thứ đầy đủ ("Thứ Bảy 28/11/2026"), giờ 24h theo **Asia/Ho_Chi_Minh**, đơn kết thúc nửa đêm ghi `24:00`; tiền `270.000 ₫` lấy từ `totalPrice` đã lưu (`Decimal`, không tính lại); mã đơn `#123`. Có **bản HTML và bản text** cùng nội dung; HTML đơn giản, đọc được trên điện thoại 375px, không tải ảnh / CSS ngoài. Link dùng địa chỉ web cấu hình (BR-10): "Xem đơn của tôi" → `/account/bookings`, "Đặt sân khác" → `/venues`; sự kiện (7) không có link nào (Q-QA-01). Hạn huỷ ở sự kiện (1) = giờ bắt đầu − 24 giờ; đơn đặt khi đã qua hạn này ghi "Đơn này không huỷ online được vì còn dưới 24 giờ" thay cho hạn huỷ (Q-QA-02). Người gửi `SMTP_FROM` (vd. "Sân thể thao <no-reply@…>"). Cách định dạng ở API phải khớp `web/src/lib/format.ts` (design: `api/src/lib/vnFormat.ts` + test parity với web). |
| BR-07 | **Tiêu đề** chỉ gồm chữ cố định + mã đơn / số buổi / ngày, **không** chứa dữ liệu người dùng nhập (tên khách, tên cụm, lý do): "Xác nhận đặt sân – Đơn #123 – 28/11/2026"; "Xác nhận đặt sân định kỳ – 8 buổi từ 01/12/2026"; "Đã huỷ đơn #123" (cả khi khách huỷ lẻ một buổi của chuỗi; nội dung thêm "Buổi k/n của lịch định kỳ" – TL-5; dòng này cũng có ở "Sân đã huỷ đơn #123 của bạn" khi đơn là buổi của chuỗi – Q-QA-05); "Đã huỷ 5 buổi của lịch định kỳ"; "Sân đã huỷ đơn #123 của bạn"; "Sân đã huỷ 5 buổi định kỳ của bạn"; "Sân đã huỷ 7 đơn của bạn". Email tổng hợp liệt kê tối đa **50 dòng** (đủ cho 46 buổi tối đa – recurring-booking BR-10). |
| BR-08 | **Không đưa vào email:** mật khẩu, token, link đăng nhập tự động, `userId`, email / SĐT của người khác, tên Quản lý / Nhân viên, ghi chú nội bộ, **họ tên khách** (lời chào chung "Chào bạn," – review bảo mật M-2, 2026-11-26). Chỉ có thông tin đơn, lý do huỷ (sự kiện 5–7), tên và địa chỉ cụm sân (không có SĐT cụm – TL-1). |
| BR-09 | **Chống chèn mã:** mọi dữ liệu người dùng nhập có trong thư (tên cụm / sân, địa chỉ, lý do huỷ) được **escape HTML** trong bản HTML; không có giá trị nào từ dữ liệu người dùng đi vào header email (Tiêu đề theo BR-07; `To` chỉ là địa chỉ email đã qua kiểm tra auth BR-02, không kèm tên hiển thị) → không chèn được header bằng xuống dòng. Link trong email chỉ dựng từ địa chỉ web cấu hình + đường dẫn cố định. |
| BR-10 | **Cấu hình (biến môi trường API, chi tiết ở design 3.3):** `SMTP_HOST`, `SMTP_PORT` (mặc định 1025), `SMTP_SECURE` (mặc định `false`), `SMTP_USER` + `SMTP_PASS` (có cả hai hoặc không có, Mailpit không cần), `SMTP_FROM`, `WEB_URL` (origin web để dựng link, mặc định `http://localhost:3000` – Q7; có path / query → API không khởi động ở mọi môi trường, chỉ tự bỏ `/` cuối – Q-QA-11). Thiếu `SMTP_HOST` → **tắt gửi email**, API vẫn chạy, log 1 dòng lúc khởi động (AC-05.3); áp dụng cả production. **Production có `SMTP_HOST`** (email bật) → bắt buộc khai báo `SMTP_PORT`, `SMTP_FROM`, `WEB_URL`; `WEB_URL` phải `https://`, `SMTP_FROM` không được là giá trị mẫu (tên miền địa chỉ bằng `sfm.local`, không phân biệt hoa thường – Q-QA-11); sai → API không khởi động (AC-05.3b, TL-6). `NODE_ENV=test` → luôn dùng transport giả, không kết nối mạng. Dev: Mailpit (Phụ lục). Production: chọn nhà cung cấp SMTP ở bước 14; chưa có → để trống `SMTP_HOST` (tắt). Thêm các biến vào `.env.example` với giá trị Mailpit. |
| BR-11 | **Log:** mỗi email ghi 1 dòng: loại email, mã đơn / mã chuỗi, kết quả (`sent` / `skipped` / `failed`), số lần thử, mã lỗi SMTP nếu có; địa chỉ người nhận **che** như admin-bookings BR-15 (`c***@demo.local`). Không log `SMTP_PASS`, nội dung email, token, nội dung `.env`. |
| BR-12 | **Bản demo công khai:** (a) khi `NODE_ENV=production` không gửi tới địa chỉ tên miền `demo.local` hoặc tên miền con `*.demo.local` (không có thật; so không phân biệt hoa thường; `demo.local@gmail.com`, `@demo.local.evil.com` vẫn gửi – Q-QA-09) → ghi log `skipped`; dev vẫn gửi để xem trong Mailpit (Q6). Hệ quả: mọi tài khoản seed (đều `@demo.local`) **không nhận email trên bản demo**; muốn giới thiệu email thì dùng ảnh chụp Mailpit trong README hoặc tự đăng ký bằng email thật (TL-7). (b) Đăng ký không xác minh email nên người lạ có thể dùng email của người khác để đặt / huỷ → giới hạn **20 email / người nhận / 24 giờ**, vượt thì bỏ qua và log `skipped reason=recipient_limit` (thao tác vẫn thành công) (Q9). **Khoá đếm chuẩn hoá theo hộp thư** (review bảo mật M-2, 2026-11-26): chữ thường, bỏ phần `+tag` trước `@`; riêng `gmail.com` / `googlemail.com` bỏ thêm mọi dấu chấm ở phần trước `@` và coi `googlemail.com` = `gmail.com` (vd. `An.Nguyen+x@googlemail.com` và `annguyen@gmail.com` chung hạn mức). Khoá này **chỉ dùng để đếm** – thư vẫn gửi tới đúng địa chỉ đã lưu. Mọi email đã qua bước kiểm người nhận tính 1 lần dù gửi thành công hay thất bại (thử lại không tính thêm); email bị `skipped` không tính (Q-QA-10). **Thêm giới hạn theo tài khoản:** tối đa **10** email / tài khoản chủ đơn (`userId`) / 24 giờ cửa sổ trượt, vượt → `skipped reason=account_limit` – một tài khoản không chiếm được phần lớn hạn mức tổng. **Thêm giới hạn tổng cho cả hệ thống:** tối đa `EMAIL_DAILY_LIMIT` (biến môi trường, mặc định **200**) email / 24 giờ cửa sổ trượt, vượt → `skipped reason=global_limit`; khi chạm hạn mức tổng, log `warn` một dòng "global_limit reached" tối đa **1 lần / giờ** (không có địa chỉ) để người vận hành biết. Thứ tự kiểm: người nhận → tài khoản → tổng; email bị chặn ở bước trước không tính vào bước sau; mọi dòng `skipped` do hạn mức ghi mức `warn` (địa chỉ đã che); thao tác luôn thành công; đếm trong bộ nhớ. **Thư do Quản lý gây ra (sự kiện 5, 6, 7 – huỷ hộ đơn, huỷ hộ chuỗi, ngừng khách kèm huỷ) không bị chặn và không được tính** vào ba hạn mức trên (khách không tự kích hoạt được, Quản lý demo đã bị chặn huỷ hộ khách thật – quyết định PM 2026-11-26); vẫn áp kiểm `demo.local` (a), kiểm định dạng và hàng đợi 500. Hạn mức (b) áp cho sự kiện 1–4. **Rủi ro còn lại (đã chấp nhận):** kẻ xấu đăng ký nhiều tài khoản bằng email người khác / alias (`+tag`, dấu chấm Gmail) có thể tiêu hết hạn mức người nhận của một khách thật, hoặc tiêu hết hạn mức tổng của cả hệ thống – khi đó khách thật **không nhận thư xác nhận / huỷ do chính khách tự làm** (sự kiện 1–4); đơn vẫn thành công và xem được ở "Đơn của tôi". Cách triệt để là **xác minh email khi đăng ký** – để bản 2. Lời chào mọi thư là "Chào bạn," (BR-08) để người lạ không đưa được chữ tuỳ ý (đặt làm họ tên) vào thư gửi tới hộp thư người khác. |

**Ngoài phạm vi:** nhắc trước giờ chơi, email check-in, xác minh email khi đăng ký, quên mật khẩu, email đổi mật khẩu / gửi mật khẩu tạm nhân viên, báo giao việc cho Nhân viên, email cho Quản lý khi có đơn mới, tệp lịch `.ics`, tuỳ chọn tắt nhận email / huỷ đăng ký, giao diện xem lịch sử email, hàng đợi ngoài (Redis, …), chọn nhà cung cấp SMTP production (bước 14).

## 3. Sơ đồ luồng

```mermaid
flowchart TD
    A[Khách đặt / huỷ, hoặc Quản lý huỷ hộ / ngừng khách kèm huỷ] --> B{Có quyền và dữ liệu hợp lệ?}
    B -- Không --> B1[401 / 403 / 400 / 404 / 409 / 422 / 429 - không gửi email]
    B -- Có --> C{Ghi DB thành công và có dòng thay đổi?}
    C -- Không: trùng giờ, đã huỷ, quá hạn, không còn gì để huỷ --> B1
    C -- Có, đã commit --> D[Trả response ngay cho người dùng]
    D --> E[Tạo email 1 thao tác = tối đa 1 email]
    E --> F{Email đang bật? có SMTP_HOST}
    F -- Không --> F1[Bỏ qua, không lỗi]
    F -- Có --> G{Người nhận bị chặn? demo.local khi production, vượt 20 email / 24 giờ}
    G -- Có --> G1[Log skipped]
    G -- Không --> H[Escape dữ liệu, dựng HTML + text, gửi SMTP tối đa 10 giây]
    H --> I{Gửi được?}
    I -- Có --> I1[Log sent]
    I -- Không --> J{Đã thử lại 2 lần?}
    J -- Chưa --> K[Chờ 30 giây / 2 phút] --> H
    J -- Rồi --> J1[Log failed - đơn giữ nguyên]
```

## 4. Câu hỏi (đã chốt 2026-11-25 theo đề xuất)

- [x] **Q1 – Đặt chuỗi / huỷ chuỗi / ngừng khách: một email tổng hợp hay mỗi buổi một email?** Đề xuất: **1 email tổng hợp** cho mỗi thao tác (BR-01, BR-07). Phương án khác: mỗi buổi 1 email (đến 12 email một lần – dễ bị coi là spam). **Chốt:** 1 email tổng hợp.
- [x] **Q2 – Có email nhắc trước giờ chơi (vd. trước 2 giờ) và email khi check-in?** Đề xuất: **không** ở bản 1 (nhắc cần bộ hẹn giờ chạy nền – để bản 2; check-in khách đang ở sân nên không cần). **Chốt:** không.
- [x] **Q3 – Gửi thế nào để không chặn response và không mất email?** Đề xuất: **gửi sau commit ngay trong tiến trình API** (không `await` trong response), thử lại 2 lần trong bộ nhớ (BR-04); chấp nhận mất email khi API khởi động lại. Phương án khác: bảng **outbox** trong DB ghi cùng transaction đặt / huỷ + vòng gửi nền có thử lại và trạng thái `PENDING / SENT / FAILED` – không mất email, giải thích hay khi phỏng vấn, nhưng thêm migration, vòng nền và test (≈ 1–2 ngày). **Chốt:** gửi sau commit trong tiến trình (ADR-0014, design TL-4).
- [x] **Q4 – Có lưu trạng thái gửi để Quản lý xem ("Đã gửi email lúc …" trong chi tiết đơn)?** Đề xuất: **không** ở bản 1 (chỉ log, BR-11); Q3 không chọn outbox nên không có dữ liệu này. **Chốt:** không.
- [x] **Q5 – Khách bị ngừng tài khoản có nhận email báo huỷ?** Đề xuất: **có** (họ cần biết đơn đã huỷ để không đến sân), email không có link "Đơn của tôi", ghi "Vui lòng liên hệ sân" và **không** nói lý do ngừng tài khoản ngoài lý do huỷ Quản lý đã nhập. **Chốt:** có.
- [x] **Q6 – Bản demo: email tới `@demo.local` xử lý thế nào?** Đề xuất: production bỏ qua tên miền `demo.local` (không có thật, gửi sẽ bị trả về và làm xấu uy tín người gửi); dev gửi hết vào Mailpit. Phương án khác: biến môi trường danh sách tên miền bỏ qua. **Chốt:** bỏ qua `demo.local` khi production; tài khoản seed không nhận email trên demo (TL-7).
- [x] **Q7 – Địa chỉ web trong link email lấy từ đâu?** API chỉ có `ALLOWED_ORIGINS` (có thể nhiều giá trị). Đề xuất: thêm biến riêng `WEB_URL` (dev `http://localhost:3000`), bắt buộc khi production nếu email bật. **Chốt:** `WEB_URL`; production bật email thì phải `https://` (TL-6).
- [x] **Q8 – Email "Sân đã huỷ" có ghi tên Quản lý huỷ?** Đề xuất: **không** (chỉ "Sân …" + lý do; tên người huỷ là thông tin nội bộ, admin-bookings BR-08 chỉ hiện trong trang quản trị). **Chốt:** không.
- [x] **Q9 – Chống dùng hệ thống gửi email tới địa chỉ người khác trên bản demo?** Đăng ký không xác minh email; hạn mức sẵn có (10 đơn, 3 chuỗi, rate limit đặt / huỷ) đã chặn một phần. Đề xuất: thêm **20 email / người nhận / 24 giờ** (BR-12b). Phương án khác: production chỉ gửi cho tài khoản seed (an toàn nhất nhưng nhà tuyển dụng tự đăng ký sẽ không nhận email); hoặc tắt email trên bản demo. **Chốt:** 20 email / người nhận / 24 giờ, đếm trong bộ nhớ (TL-2).
- [x] **Q10 – Giao diện web có báo "Email xác nhận đã gửi tới …" sau khi đặt?** Đề xuất: **không đổi giao diện**, hoặc chỉ thêm câu chung "Chúng tôi sẽ gửi email xác nhận tới địa chỉ email của bạn" (không khẳng định đã gửi vì gửi bất đồng bộ). **Chốt:** không đổi giao diện, không thêm câu (TL-3).
- [x] **Q11 – Nhà cung cấp SMTP production (bước 14)?** Đề xuất: để bước 14 quyết (gói miễn phí của Brevo / Resend / Mailtrap…; cần tài khoản của chủ dự án và tên miền gửi); bước 12 chỉ cần chạy với Mailpit và transport giả. **Chốt:** để bước 14; chưa có thì để trống `SMTP_HOST` (TL-6).

## 5. Câu hỏi QA đã chốt (2026-11-25)

QA phát hiện khi viết [test-cases.md](test-cases.md); chủ dự án đồng ý mọi đề xuất ngày 2026-11-25. Chi tiết kỹ thuật ở mục "Câu hỏi QA đã chốt" của [design.md](design.md).

- [x] **Q-QA-01** Sự kiện 7 không có link nào, kể cả "Đặt sân khác" → AC-04.3, BR-06.
- [x] **Q-QA-02** Đặt khi còn dưới 24 giờ: thay hạn huỷ bằng "Đơn này không huỷ online được vì còn dưới 24 giờ" → AC-01.1b, BR-06.
- [x] **Q-QA-03** Sự kiện 7 có đơn ở nhiều cụm: mỗi cụm một dòng "tên – địa chỉ", mỗi cụm một lần → AC-04.3.
- [x] **Q-QA-04** Sự kiện 5, 6 cho khách đã ngừng: không link nào (PM điều chỉnh 2026-11-25: bỏ cả "Đặt sân khác"), ghi "Vui lòng liên hệ sân" → AC-04.1b, BR-05.
- [x] **Q-QA-05** Quản lý huỷ hộ một buổi của chuỗi: thêm "Buổi k/n của lịch định kỳ" (áp cho sự kiện 3 và 5) → AC-04.1, BR-07.
- [x] **Q-QA-06** "Thời gian bình thường" = dưới 1 giây khi SMTP treo → AC-05.1.
- [x] **Q-QA-07** `EAUTH` là lỗi vĩnh viễn, không thử lại; lỗi không có mã coi là tạm thời → BR-04.
- [x] **Q-QA-08** Giới hạn hàng đợi 500 tính cả việc đang chờ thử lại → BR-04.
- [x] **Q-QA-09** So khớp `demo.local` không phân biệt hoa thường, gồm `*.demo.local`; vẫn gửi `demo.local@gmail.com`, `@demo.local.evil.com` → AC-05.5, BR-12a.
- [x] **Q-QA-10** Đếm 20 / 24 giờ theo địa chỉ chữ thường; email đã qua kiểm người nhận tính 1 lần dù thành công hay thất bại; `skipped` không tính → BR-12b.
- [x] **Q-QA-11** `WEB_URL` có path / query → lỗi khởi động mọi môi trường, chỉ tự bỏ `/` cuối; "giá trị mẫu `sfm.local`" = tên miền địa chỉ `SMTP_FROM` bằng `sfm.local` (không phân biệt hoa thường) → AC-05.3b, AC-05.3c, BR-10.

## Phụ lục: cài Mailpit trên Windows (không Docker)

Mailpit là máy chủ SMTP giả cho máy dev: nhận mọi email API gửi ra (không gửi đi thật) và hiện trong trình duyệt. Giống phụ lục của [design.md](design.md) (có ghi các chỗ cần kiểm khi chạy).

1. Tải bản mới nhất tại `https://github.com/axllent/mailpit/releases`: `mailpit-windows-amd64.zip` (máy ARM: `mailpit-windows-arm64.zip`).
2. Giải nén vào `C:\tools\mailpit\` (có `mailpit.exe`); có thể thêm vào `PATH`. Dùng Scoop: `scoop install mailpit` (kiểm bucket bằng `scoop search mailpit`).
3. Chạy trong một terminal riêng, chỉ nghe trên máy mình (không mở ra mạng LAN):
   `C:\tools\mailpit\mailpit.exe --smtp 127.0.0.1:1025 --listen 127.0.0.1:8025`
   Windows Firewall hỏi quyền thì chọn Cancel. `Ctrl+C` để tắt.
4. Mở `http://localhost:8025` để xem email (xem trước HTML, bản text).
5. Mặc định Mailpit **xoá email khi tắt**; muốn giữ thì thêm `--database C:\tools\mailpit\mailpit.db` (mặc định giữ 500 thư gần nhất, cờ `--max`). Kiểm tên cờ bằng `mailpit.exe --help`.
6. Trong `api/.env` (chủ dự án tự sửa, theo `.env.example`): `SMTP_HOST=127.0.0.1`, `SMTP_PORT=1025`, `SMTP_SECURE=false`, để trống `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM="Sân thể thao <no-reply@sfm.local>"`, `WEB_URL=http://localhost:3000`. Khởi động lại `npm run dev`, đặt thử một đơn bằng `customer@demo.local` (dev vẫn gửi tới `@demo.local`), email hiện ở `http://localhost:8025`.
7. Tắt Mailpit rồi đặt đơn → API vẫn trả 201, log `failed` sau khoảng 2,5 phút (3 lần thử, AC-05.1). Bật lại Mailpit trong vòng 2 phút sau lần lỗi đầu → thư đến ở lần thử sau (AC-05.2).
