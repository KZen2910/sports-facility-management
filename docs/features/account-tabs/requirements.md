# Yêu cầu: Hồ sơ dạng tab (account-tabs)

- **Slug:** `account-tabs` · **Màn hình:** `/account/<tab>` (thay trang `/account` một cột hiện tại; `/account/bookings` giữ nguyên đường dẫn)
- **Trạng thái:** **Đã duyệt** (2026-12-13). US-01 – US-05 duyệt theo Q1, Q3–Q15 và TQ-1..7; US-06 (Thông báo), US-07 (Phiên đăng nhập) thêm theo Q2 và duyệt theo Q16–Q20 và TQ-8..10 của design, tất cả theo đề xuất.
- **Liên quan:** my-account (hồ sơ, đổi mật khẩu, demo chỉ đọc), mcp-server (mục Kết nối ứng dụng AI, BR-04 đổi mật khẩu thu hồi token), media-upload BR-02/03/05/06/09/10 + ADR-0028 (hạ tầng ảnh), ADR-0029 (ảnh hồ sơ), ui-shell (UserNav, dropdown, ngăn kéo tài khoản `< 640px`), email (8 loại email, ADR-0014 gửi sau commit), auth + ADR-0008 (`token_version`), live-chat (luồng SSE theo phiên).

**Hiện trạng (không làm lại):** `/account` đã có form Thông tin cá nhân (họ tên 2–100 ký tự, SĐT `0` + 9 chữ số, tuỳ chọn – `PATCH /api/me`), form Đổi mật khẩu (`POST /api/me/password`, có rate limit, báo trước thu hồi token MCP), mục MCP (`McpSection`), link "Đơn của tôi" cho Khách. Tài khoản demo (`DEMO_READONLY_EMAILS`) đã bị chặn sửa hồ sơ và đổi mật khẩu (403 `DEMO_ACCOUNT_READONLY`). Header / footer đã dùng chung từ layout gốc. Bảng `users` chưa có ngày sinh, giới tính, ảnh. Enum `MediaPurpose` đã có `USER_AVATAR`, `PROFILE_COVER` nhưng chưa có route nào dùng.

**Hiện trạng email (module `api/src/modules/notifications`):** có đúng 8 loại email, **tất cả gửi cho Khách chủ đơn**; Nhân viên / Quản lý không nhận email nào; chưa có email bảo mật (đổi mật khẩu, đăng nhập mới) và chưa có email nhắc lịch (email Q2 đã chốt không làm). Email xác nhận có ảnh QR check-in (mã này cũng xem được ở "Đơn của tôi"). Chưa có tuỳ chọn tắt email.

| # | Loại (`EmailKind`) | Ai gây ra |
| --- | --- | --- |
| 1, 2 | `BOOKING_CONFIRMED`, `SERIES_CONFIRMED` – xác nhận đặt một lần / định kỳ (có QR) | Khách |
| 3, 4 | `BOOKING_CANCELLED_BY_CUSTOMER`, `SERIES_CANCELLED_BY_CUSTOMER` – xác nhận khách tự huỷ | Khách |
| 5, 6 | `BOOKING_CANCELLED_BY_ADMIN`, `SERIES_CANCELLED_BY_ADMIN` – sân huỷ hộ đơn / chuỗi | Quản lý |
| 7 | `BOOKING_RESCHEDULED` – sân đổi lịch đơn (có QR) | Quản lý |
| 8 | `CUSTOMER_BOOKINGS_CANCELLED` – ngừng tài khoản khách kèm huỷ đơn | Quản lý |

**Hiện trạng đăng nhập (auth):** JWT trong cookie httpOnly, sống **7 ngày**, chứa `sub` + `tv` (`token_version`). `requireAuth` mỗi request đọc `users` (vai trò, `is_active`, `token_version`). **Không có bảng phiên**: chỉ thu hồi được **tất cả** phiên một lúc bằng cách tăng `token_version` (đổi mật khẩu – phiên hiện tại được cấp cookie mới; Quản lý đặt lại mật khẩu nhân viên; ngừng tài khoản). Đổi mật khẩu thu hồi mọi token MCP trong cùng transaction. Đăng xuất chỉ xoá cookie và đóng luồng SSE chat của phiên đó; **bản sao cookie vẫn dùng được tới khi hết 7 ngày**. Không lưu IP, trình duyệt hay lần hoạt động.

**Phần mới của chức năng này:** chia tab theo route; thêm ngày sinh, giới tính, ảnh đại diện (mọi vai trò), ảnh bìa (chỉ ADMIN / STAFF); ẩn vai trò trên trang hồ sơ; avatar hiện ở header; làm lại giao diện trang hồ sơ; tab **Thông báo** (bật / tắt email) và tab **Phiên đăng nhập** (xem, đăng xuất từng thiết bị).

## 1. User story và tiêu chí chấp nhận

### US-01: Hồ sơ dạng tab, mỗi tab một đường dẫn
**Là** Khách hàng / Nhân viên / Quản lý, **tôi muốn** hồ sơ chia thành các tab có đường dẫn riêng **để** vào thẳng phần cần dùng và chia sẻ / đánh dấu được link.

- **AC-01.1** Given đã đăng nhập When mở `/account` Then chuyển sang tab mặc định "Thông tin cá nhân" (`/account/profile`); thanh tab hiện theo BR-01: Thông tin cá nhân, Đổi mật khẩu, Phiên đăng nhập, Kết nối ứng dụng AI, và **chỉ với Khách** thêm Thông báo và Đơn đặt.
- **AC-01.2** Given đang ở một tab When bấm tab khác Then URL đổi theo, tab đang chọn được đánh dấu (`aria-current="page"`), nút Quay lại của trình duyệt về tab trước; tải lại trang vẫn ở đúng tab.
- **AC-01.3** Given màn hình 375px When mở hồ sơ Then thanh tab cuộn ngang được (không xuống dòng, không tràn), tab đang chọn tự cuộn vào tầm nhìn; ≥ 1024px tab dạng cột bên trái. Dùng được bằng bàn phím.
- **AC-01.4** (không có quyền) Chưa đăng nhập mở bất kỳ `/account/<tab>` Then chuyển tới `/login?next=<đúng tab đó>`. Nhân viên / Quản lý mở `/account/bookings` hoặc `/account/notifications` Then báo không có quyền (giữ hành vi hiện tại của Đơn đặt), hai tab này không hiện với họ [Q17].
- **AC-01.5** (đường dẫn sai) Mở `/account/abc` Then trang 404 chung của web.
- **AC-01.6** Mọi tab có header / footer giống trang chủ, `robots: { index: false }` (đã có ở layout `/account`), mỗi trang đúng một `h1`, `title` riêng theo tab (vd "Đổi mật khẩu").
- **AC-01.7** Tab Đổi mật khẩu và Kết nối ứng dụng AI giữ nguyên hành vi hiện có (kiểm tra, rate limit, thông báo thu hồi token MCP, 4 trạng thái của mục MCP); chỉ chuyển chỗ và đổi giao diện. Link `/login?next=/account` cũ của mục MCP trỏ về đúng tab mới. Riêng câu báo trước khi đổi mật khẩu bổ sung "Các thiết bị khác sẽ bị đăng xuất" (BR-17).

### US-02: Sửa thông tin cá nhân
**Là** Khách hàng / Nhân viên / Quản lý, **tôi muốn** sửa họ tên, số điện thoại, ngày sinh, giới tính **để** hồ sơ đúng với thông tin của tôi.

- **AC-02.1** Given ở tab Thông tin cá nhân When xem Then thấy họ tên, email (chỉ xem, không sửa), số điện thoại, ngày sinh (`dd/MM/yyyy`), giới tính; **không** hiện vai trò.
- **AC-02.2** Given nhập hợp lệ When bấm "Lưu thay đổi" Then lưu, báo "Đã cập nhật hồ sơ", tên mới hiện ngay ở header (UserNav, dropdown, ngăn kéo) không cần tải lại.
- **AC-02.3** Ngày sinh và giới tính là tuỳ chọn; để trống rồi lưu → xoá giá trị cũ (web luôn gửi đủ trường, ô trống gửi rỗng). Ở API, request **không có** trường `birthDate` / `gender` thì giữ nguyên giá trị cũ (TQ-3).
- **AC-02.4** (dữ liệu sai) Ngày sinh không tồn tại (31/02), ở tương lai, hoặc ngoài khoảng tuổi BR-03 Then báo dưới trường "Ngày sinh không hợp lệ" / "Tuổi phải từ 10 đến 100" và không lưu. Giới tính ngoài danh sách BR-04 → 400 "Dữ liệu không hợp lệ". Họ tên, SĐT sai → giữ câu báo hiện có.
- **AC-02.5** (không có quyền) Gửi kèm `email`, `role`, `id`, `userId` → bị bỏ qua, không đổi gì. Tài khoản demo bấm Lưu → 403 "Tài khoản demo không được thực hiện thao tác này" (giữ hành vi hiện có); giao diện hiện sẵn dòng báo "Tài khoản demo chỉ xem" và khoá nút Lưu.
- **AC-02.6** Rời tab (bấm tab khác, link header, tải lại, đóng tab) khi form đã sửa mà chưa lưu Then hỏi "Bạn có thay đổi chưa lưu. Rời trang?". Nút Back của trình duyệt **không** bị chặn (giới hạn đã chấp nhận, TQ-4).

### US-03: Ảnh đại diện
**Là** Khách hàng / Nhân viên / Quản lý, **tôi muốn** tải lên, đổi hoặc xoá ảnh đại diện **để** người khác (và chính tôi) nhận ra tài khoản.

- **AC-03.1** Given chưa có ảnh When xem tab Thông tin cá nhân Then hiện vòng tròn chữ cái đầu của tên (BR-07) và nút "Tải ảnh lên".
- **AC-03.2** Given chọn file hợp lệ (BR-05) When tải xong Then ảnh **áp dụng ngay**, không cần bấm "Lưu thay đổi" (TQ-1): ảnh mới (đã được máy chủ cắt giữa 1:1, TQ-2) hiện ở hồ sơ, UserNav, dropdown tài khoản, ngăn kéo tài khoản `< 640px` không cần tải lại; ảnh cũ bị gỡ và dọn theo BR-08. Trong lúc đang gửi có thanh tiến trình và nút "Huỷ".
- **AC-03.3** When bấm "Xoá ảnh" và xác nhận trong hộp thoại Then về chữ cái đầu ở mọi nơi trên. Không có "Hoàn tác" (TQ-6). Bấm xoá khi đã không có ảnh → không lỗi.
- **AC-03.4** (dữ liệu sai) File sai định dạng / > 5 MB / quá nhỏ / quá lớn Then dùng đúng câu báo của media-upload (vd "Chỉ nhận ảnh JPG, PNG hoặc WebP", "Ảnh quá lớn (tối đa 5 MB)", "Ảnh quá nhỏ (tối thiểu 256×256 px)"), không đổi ảnh đang có.
- **AC-03.5** (không có quyền) Không có cách nào chỉ định ảnh có sẵn hay URL làm avatar: gửi kèm `mediaId` / `url` / `avatarUrl` vào `PATCH /api/me` → bị bỏ qua; gửi kèm vào route tải ảnh → 400 "Vui lòng chọn một ảnh". Chỉ đổi được avatar **của chính mình** (danh tính lấy ở máy chủ). Demo → 403. Quá rate limit → "Bạn tải ảnh quá nhanh, vui lòng thử lại sau ít phút"; đang có một lần tải ảnh khác chưa xong → "Đang tải một ảnh khác, vui lòng chờ".
- **AC-03.6** (dịch vụ ảnh) Chưa cấu hình khoá ảnh → vùng tải ảnh khoá, hiện "Chức năng tải ảnh chưa được bật"; các trường khác vẫn lưu được. Cloudinary lỗi → "Không tải được ảnh, vui lòng thử lại", ảnh cũ giữ nguyên.
- **AC-03.7** Ảnh có `alt` "Ảnh đại diện của <tên>"; nút chỉ có icon (đổi / xoá) có `aria-label`; ảnh lỗi tải thì rơi về chữ cái đầu, không hiện ảnh vỡ.

### US-04: Ảnh bìa hồ sơ (chỉ Nhân viên, Quản lý)
**Là** Nhân viên / Quản lý, **tôi muốn** đặt ảnh bìa trên trang hồ sơ **để** trang hồ sơ mang dấu ấn riêng.

- **AC-04.1** Given là Nhân viên / Quản lý When mở hồ sơ Then đầu trang có dải ảnh bìa (chưa có → nền mặc định theo màu chủ đề), avatar chồng lên mép dưới, nút "Đổi ảnh bìa" / "Xoá ảnh bìa".
- **AC-04.2** When tải ảnh hợp lệ (BR-05) xong Then áp dụng ngay (không cần bấm Lưu), ảnh bìa đã được máy chủ cắt giữa tỉ lệ 3:1; ảnh cũ dọn theo BR-08. Xoá ảnh bìa: như AC-03.3. Lỗi file / dịch vụ / rate limit / demo: như AC-03.4–AC-03.6.
- **AC-04.3** (không có quyền) Khách hàng: không thấy khu vực đổi ảnh bìa (vẫn có dải nền mặc định); gọi thẳng API tải / xoá ảnh bìa → 403 "Bạn không có quyền thực hiện thao tác này" (kiểm ở máy chủ, trước khi đọc file).
- **AC-04.4** Ảnh bìa chỉ hiện trên trang hồ sơ của chính người đó, không xuất hiện ở trang công khai.

### US-05: Giao diện và trạng thái
**Là** Khách hàng / Nhân viên / Quản lý, **tôi muốn** trang hồ sơ đẹp, rõ ràng trên điện thoại **để** dùng thoải mái.

- **AC-05.1** Đầu trang hồ sơ (dùng chung các tab) hiện avatar, họ tên, email; không hiện vai trò.
- **AC-05.2** Mỗi tab lấy dữ liệu có đủ 4 trạng thái: skeleton khi tải, lỗi kèm "Thử lại", rỗng (vd MCP chưa có token, chưa có đơn), có dữ liệu.
- **AC-05.3** Phiên hết hạn hoặc bị thu hồi khi đang thao tác ở tab nào → chuyển `/login?next=<tab đó>`.
- **AC-05.4** Lỗi luôn bằng tiếng Việt theo `error.code`, không hiện mã HTTP.

### US-06: Tuỳ chọn email thông báo (tab Thông báo – chỉ Khách) [Q16, Q17]
**Là** Khách hàng, **tôi muốn** tắt những email tôi không cần **để** hộp thư không bị đầy thư lặp lại điều tôi vừa làm trên web.

- **AC-06.1** Given là Khách When mở `/account/notifications` Then thấy danh sách nhóm email theo BR-13, mỗi nhóm có tên, mô tả một dòng và công tắc; tài khoản chưa từng chỉnh → mọi công tắc **bật**. Nhóm bắt buộc hiện công tắc bật và khoá, kèm câu "Luôn gửi vì đây là thay đổi do sân thực hiện trên đơn của bạn".
- **AC-06.2** Given công tắc đang bật When bấm tắt Then lưu ngay (không có nút Lưu), báo "Đã lưu tuỳ chọn thông báo"; tải lại trang vẫn tắt. Lỗi khi lưu → công tắc về trạng thái cũ, báo lỗi tiếng Việt kèm "Thử lại".
- **AC-06.3** Given đã tắt nhóm "Xác nhận đặt sân" When đặt đơn mới Then đơn tạo bình thường, **không** có email xác nhận; mã QR check-in vẫn xem được ở "Đơn của tôi". Bật lại → đơn đặt **sau đó** có email (không gửi bù thư đã bỏ).
- **AC-06.4** Given đã tắt một nhóm When có email thuộc nhóm đó đang chờ gửi (vd thư huỷ gửi trễ) Then máy chủ kiểm tuỳ chọn **ngay trước khi gửi** và bỏ thư (BR-14). Email nhóm bắt buộc (sân huỷ / đổi lịch / ngừng tài khoản) vẫn tới dù khách tắt mọi nhóm khác.
- **AC-06.5** (dữ liệu sai / không có quyền) Mỗi request đổi **một nhóm**, body `{ group, enabled }`. `group` không tồn tại hoặc là nhóm bắt buộc (N3), `enabled` không phải boolean → 400 "Dữ liệu không hợp lệ", không đổi gì. Chỉ sửa được tuỳ chọn **của chính mình** (danh tính lấy ở máy chủ); trường lạ gửi kèm (vd `userId`) bị **bỏ qua**, không gây lỗi. Nhân viên / Quản lý gọi API → 403 [Q17]. Tài khoản demo: công tắc khoá, dòng "Tài khoản demo chỉ xem"; gọi API → 403 `DEMO_ACCOUNT_READONLY` [Q18]. Đổi quá nhanh → "Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút" (BR-15).
- **AC-06.6** Given máy chủ đang tắt gửi email (không cấu hình SMTP) When mở tab Then vẫn chỉnh và lưu được, hiện thêm dòng "Hệ thống hiện chưa gửi email".
- **AC-06.7** 4 trạng thái: skeleton danh sách công tắc; lỗi tải kèm "Thử lại"; không có trạng thái rỗng (luôn có danh sách nhóm); có dữ liệu. 375px: mỗi nhóm một hàng, công tắc bên phải, vùng bấm ≥ 44 px; công tắc có `label` gắn với tên nhóm, dùng được bằng bàn phím (Space).

### US-07: Quản lý phiên đăng nhập (tab Phiên đăng nhập)
**Là** Khách hàng / Nhân viên / Quản lý, **tôi muốn** xem các thiết bị đang đăng nhập và đăng xuất thiết bị lạ **để** bảo vệ tài khoản khi quên đăng xuất ở máy khác hoặc nghi bị lộ.

- **AC-07.1** Given đã đăng nhập When mở `/account/sessions` Then thấy danh sách phiên **còn hiệu lực** (chưa hết hạn, chưa bị thu hồi): trình duyệt + hệ điều hành rút gọn (vd "Chrome · Windows", không nhận ra → "Trình duyệt không xác định"), IP rút gọn (vd `113.161.72.x`), thời điểm đăng nhập, lần hoạt động gần nhất ("Đang hoạt động" nếu trong 5 phút, còn lại theo `dd/MM/yyyy HH:mm` giờ VN). Phiên đang dùng đứng đầu, gắn nhãn "Thiết bị này"; các phiên khác sắp theo hoạt động gần nhất, mới nhất trước.
- **AC-07.2** Given có phiên khác When bấm "Đăng xuất" ở phiên đó và xác nhận Then phiên biến khỏi danh sách, báo "Đã đăng xuất thiết bị"; thiết bị kia ở **request tiếp theo** nhận 401 và bị chuyển về trang đăng nhập; luồng chat trực tiếp (SSE) của phiên đó bị đóng.
- **AC-07.3** When bấm "Đăng xuất mọi thiết bị khác" và xác nhận Then mọi phiên trừ "Thiết bị này" bị thu hồi, danh sách chỉ còn thiết bị này; nút ẩn khi không có phiên khác. Token MCP không bị ảnh hưởng [Q20], có dòng ghi chú "Token ứng dụng AI quản lý ở tab Kết nối ứng dụng AI".
- **AC-07.4** When bấm "Đăng xuất" ở dòng "Thiết bị này" Then giống hệt nút Đăng xuất ở header (cùng gọi `POST /api/auth/logout`, không qua API thu hồi phiên – nên tài khoản demo vẫn tự đăng xuất được): phiên bị thu hồi ở máy chủ, xoá cookie, về trang chủ.
- **AC-07.4b** (đăng nhập lại cùng trình duyệt) Given trình duyệt đang có cookie phiên P còn hiệu lực của tài khoản X When đăng nhập lại tài khoản X — hoặc đăng nhập sang tài khoản Y — trên trình duyệt đó Then phiên P (của cookie đang gửi kèm) bị thu hồi và thay bằng phiên mới; danh sách phiên của X không còn "thiết bị ma" từ cookie bị ghi đè.
- **AC-07.5** (đổi mật khẩu) Given có 3 phiên When đổi mật khẩu thành công ở phiên A Then 2 phiên kia bị thu hồi, phiên A vẫn đăng nhập (BR-17). Quản lý đặt lại mật khẩu / ngừng tài khoản nhân viên, ngừng tài khoản khách → mọi phiên của người đó bị thu hồi (giữ hành vi hiện có).
- **AC-07.6** (không có quyền / dữ liệu sai) Thu hồi phiên của người khác hoặc mã phiên không tồn tại → 404 "Phiên không tồn tại hoặc đã đăng xuất", không thu hồi gì, không lộ phiên đó có tồn tại hay không; web tải lại danh sách. Thu hồi lại phiên của mình đã thu hồi → thành công 204 (bấm hai lần không lỗi) **trong 30 ngày**; sau 30 ngày dòng phiên bị xoá (BR-18) nên trả 404 như trên, web tải lại danh sách (người dùng không thấy khác biệt). Mã phiên sai dạng → 400. Danh sách không bao giờ trả mã phiên thật trong cookie, IP đầy đủ hay chuỗi User-Agent đầy đủ.
- **AC-07.7** (tài khoản demo) [Q18] Given tài khoản demo When mở tab Then chỉ thấy dòng "Thiết bị này" và câu "Tài khoản demo dùng chung, không xem / đăng xuất được thiết bị khác"; nút "Đăng xuất mọi thiết bị khác" không hiện; gọi API thu hồi phiên khác → 403 `DEMO_ACCOUNT_READONLY`. Đăng xuất chính thiết bị này vẫn được.
- **AC-07.8** (rate limit) Thu hồi quá BR-15 → "Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút".
- **AC-07.9** 4 trạng thái: skeleton 2–3 dòng; lỗi kèm "Thử lại"; "rỗng" = chỉ có thiết bị này → câu "Không có thiết bị nào khác đang đăng nhập"; có dữ liệu. 375px: mỗi phiên là một thẻ (dòng 1 trình duyệt · hệ điều hành + nhãn, dòng 2 IP + hoạt động gần nhất), nút "Đăng xuất" ≥ 44 px; icon thiết bị có `aria-hidden`, nút có `aria-label` "Đăng xuất <Chrome · Windows>".

## 2. Quy tắc nghiệp vụ

| Mã | Quy tắc |
| --- | --- |
| BR-01 | **Tab và route** (thứ tự hiển thị): `profile` (Thông tin cá nhân), `password` (Đổi mật khẩu), `sessions` (Phiên đăng nhập), `notifications` (Thông báo – chỉ CUSTOMER [Q17]), `ai` (Kết nối ứng dụng AI), `bookings` (Đơn đặt – chỉ CUSTOMER, giữ nguyên route và nội dung). `/account` → chuyển `/account/profile`. |
| BR-02 | **Trường hồ sơ sửa được:** họ tên, SĐT (giữ quy tắc hiện có: 2–100 ký tự; SĐT tuỳ chọn, `0` + 9 chữ số, không bắt duy nhất), ngày sinh, giới tính, ảnh đại diện; ảnh bìa chỉ ADMIN / STAFF. Email, vai trò không sửa ở đây; vai trò không hiển thị trên trang hồ sơ. Mọi trường kiểm ở máy chủ bằng schema, bỏ trường lạ. |
| BR-03 | **Ngày sinh:** tuỳ chọn; lưu dạng **ngày** (không giờ, không múi giờ – không bị lệch 1 ngày khi đổi UTC); hiển thị và nhập `dd/MM/yyyy`; ngày phải tồn tại, không ở tương lai; tuổi tính theo ngày hiện tại giờ Việt Nam **từ 10 đến 100**. |
| BR-04 | **Giới tính:** tuỳ chọn. API dùng mã enum `MALE`, `FEMALE`, `OTHER`, `UNDISCLOSED`; web hiện nhãn tiếng Việt Nam, Nữ, Khác, Không muốn nói. Chưa chọn = để trống (`null`, khác `UNDISCLOSED`). |
| BR-05 | **File ảnh:** dùng lại kiểm file của media-upload BR-02/BR-03 (JPEG / PNG / WebP, kiểm theo nội dung file, ≤ **5 MB**, cạnh ≤ **6000 px**, không ảnh động / SVG, bỏ EXIF/GPS, mỗi lần 1 file). Riêng kích thước tối thiểu: avatar **256×256 px**, ảnh bìa **1200×400 px**. |
| BR-06 | **Hiển thị ảnh:** máy chủ **cắt giữa khi lưu** (TQ-2): avatar vuông 1:1 (≤ 512 px), hiển thị tròn (header 32 px, hồ sơ 96–128 px); ảnh bìa **3:1** (≤ 1800×600). Không có công cụ cắt / xoay trong trình duyệt. |
| BR-07 | **Không có avatar:** vòng tròn chữ cái đầu của **từ cuối** trong họ tên, viết hoa ("Nguyễn Văn An" → "A"); màu nền cố định theo `id` người dùng. |
| BR-08 | **Quyền và vòng đời ảnh:** tải xong là áp dụng (TQ-1); mỗi người tối đa **1** avatar và **1** ảnh bìa đang dùng; ảnh do chính request tải lên tạo ra, đúng loại, danh tính lấy từ phiên ở máy chủ; không nhận `mediaId` / URL từ client. Ảnh bị thay / xoá và ảnh tải lỗi giữa chừng → dọn sau **24 giờ** (job của media-upload). Gỡ ảnh không có hoàn tác, chỉ có hộp xác nhận (TQ-6). Tài khoản ngừng hoạt động → giữ ảnh. |
| BR-09 | **Rate limit tải ảnh hồ sơ:** **10 lần / 15 phút / tài khoản**, **dùng chung cho avatar + ảnh bìa**, bộ đếm riêng với ảnh cụm sân; khoá "mỗi tài khoản 1 lần tải đang chạy" dùng chung với ảnh cụm sân (TQ-7). |
| BR-10 | **Tài khoản demo:** giữ chặn sửa hồ sơ / đổi mật khẩu và **chặn tải / gỡ ảnh** avatar / bìa (403 `DEMO_ACCOUNT_READONLY`, không đọc body, không tốn lượt, không gọi Cloudinary); chặn đổi tuỳ chọn thông báo và thu hồi phiên khác [Q18]. Giao diện khoá sẵn và báo "Tài khoản demo chỉ xem". **Không seed avatar** cho tài khoản demo (TQ-5). |
| BR-11 | **Đồng bộ header:** avatar (hoặc chữ cái đầu) hiện ở nút UserNav, đầu dropdown và đầu ngăn kéo tài khoản `< 640px`; đổi tên / avatar xong cập nhật ngay không cần tải lại; nút giữ nguyên kích thước. Dòng "<Vai trò> · <email>" trong dropdown / ngăn kéo giữ nguyên. |
| BR-12 | **Giao diện:** ưu tiên 375px; ảnh qua `next/image`; ngày giờ theo `web/src/lib/format.ts`; trang riêng tư noindex; mọi tab đủ 4 trạng thái. Không làm Figma (chủ dự án chốt). |
| BR-13 | **Nhóm email** [Q16] (mặc định đều bật): **N1 "Xác nhận đặt sân"** = loại 1, 2 – tắt được; **N2 "Xác nhận khi tôi tự huỷ đơn"** = loại 3, 4 – tắt được; **N3 "Sân huỷ hoặc đổi lịch đơn của tôi"** = loại 5, 6, 7, 8 – **bắt buộc, không tắt được** (khách không tự gây ra nên phải được báo). Email bảo mật sau này (đổi mật khẩu, quên mật khẩu / OTP) mặc định bắt buộc và không xuất hiện trong danh sách tắt được. Loại email mới thêm sau này phải được xếp rõ vào nhóm tắt được hoặc bắt buộc. |
| BR-14 | **Hiệu lực tuỳ chọn ở nơi gửi:** máy chủ đọc tuỳ chọn của người nhận **ngay trước khi gửi** từng thư (kể cả thư hẹn giờ gửi trễ), không chỉ lúc đưa vào hàng đợi; thư bị bỏ ghi log `skipped` lý do "người nhận đã tắt", không tính vào hạn mức email (20 / người nhận, 10 / tài khoản, 200 / hệ thống). Tắt / bật không ảnh hưởng đặt / huỷ đơn. Không gửi bù thư đã bỏ. Không có link huỷ đăng ký trong email (ngoài phạm vi); chân thư nhóm N1, N2 thêm dòng "Bạn có thể tắt loại email này trong Hồ sơ → Thông báo". |
| BR-15 | **Rate limit thao tác tài khoản mới:** đổi tuỳ chọn thông báo **30 lần / 15 phút / tài khoản**; thu hồi phiên (từng phiên hoặc tất cả) **20 lần / 15 phút / tài khoản**; ngoài mức chung theo IP. |
| BR-16 | **Phiên đăng nhập:** mỗi lần đăng nhập / đăng ký thành công tạo **một phiên** riêng, sống 7 ngày như cookie hiện tại. Phiên bị thu hồi (đăng xuất, thu hồi từ danh sách, đổi mật khẩu, ngừng tài khoản) **mất hiệu lực ở request tiếp theo** ở mọi route cần đăng nhập và luồng SSE của phiên đó bị đóng. Đăng xuất ở header từ nay **thu hồi phiên ở máy chủ** (không chỉ xoá cookie). "Lần hoạt động gần nhất" chính xác tới **5 phút** (không ghi DB mỗi request). Tối đa **10 phiên** còn hiệu lực / tài khoản; đăng nhập phiên thứ 11 tự thu hồi phiên hoạt động cũ nhất = phiên có **`last_seen_at` nhỏ nhất** (không phải `created_at`) [Q19]; tài khoản demo không áp trần này [Q18]. Đăng nhập (cùng hoặc khác tài khoản) khi trình duyệt đang gửi kèm cookie phiên còn hiệu lực → thu hồi phiên của cookie đó (AC-07.4b). Thu hồi phiên **không** thu hồi token MCP [Q20b]. Khi triển khai: cookie cấp trước khi có bảng phiên coi là hết hạn, mọi người đăng nhập lại **một lần** [Q20a]. |
| BR-17 | **Đổi mật khẩu:** thu hồi mọi phiên khác, giữ phiên đang đổi (giữ hành vi hiện có của `token_version`) và vẫn thu hồi mọi token MCP như mcp-server BR-04. Quản lý đặt lại mật khẩu / ngừng tài khoản → thu hồi mọi phiên của người đó. |
| BR-18 | **Quyền riêng tư phiên** [Q19]: chỉ lưu IP **đã rút gọn** (IPv4 bỏ octet cuối `/24`, IPv6 giữ `/48`), không lưu IP đầy đủ; chỉ lưu nhãn trình duyệt + hệ điều hành rút gọn (≤ 100 ký tự), không lưu chuỗi User-Agent đầy đủ; không tra vị trí địa lý. Phiên đã hết hạn / bị thu hồi xoá khỏi DB sau **30 ngày**. Không log nhãn trình duyệt, IP hay mã phiên. Chỉ chính chủ xem được phiên của mình (không có màn hình Quản lý xem phiên). |

**Ngoài phạm vi:** quên mật khẩu / OTP (`forgot-password-otp`), đổi email và xác minh email, xoá tài khoản, đăng nhập mạng xã hội, cắt / xoay ảnh trong trình duyệt, hiện avatar ở nơi khác ngoài header và hồ sơ (danh sách khách, Kanban, chat), ảnh bìa cho Khách; email nhắc lịch, email bảo mật (đổi mật khẩu, đăng nhập thiết bị mới), link huỷ đăng ký một chạm trong email, thông báo trong web / push / SMS / Zalo, email cho Nhân viên / Quản lý; vị trí địa lý theo IP, đặt tên thiết bị, cảnh báo đăng nhập lạ, Quản lý xem / thu hồi phiên của người khác.

## 3. Sơ đồ luồng

```mermaid
flowchart TD
    A[Mở /account/tab] --> B{Phiên hợp lệ? chưa hết hạn, chưa bị thu hồi}
    B -- Không --> C[Chuyển /login?next=tab]
    B -- Có --> D{Tab hợp lệ với vai trò?}
    D -- Không tồn tại --> E[Trang 404]
    D -- bookings / notifications nhưng không phải Khách --> F[Báo không có quyền]
    D -- Hợp lệ --> G[Hiện tab: skeleton, lỗi + Thử lại, rỗng, dữ liệu]
    G --> H{Thao tác}
    H -- Lưu thông tin / đổi công tắc email / thu hồi phiên khác --> I{Tài khoản demo?}
    H -- Tải avatar / ảnh bìa --> J{Ảnh bìa và là Khách?}
    J -- Có --> K[403 Không có quyền]
    J -- Không --> I
    I -- Có --> L[403 Tài khoản demo không được thực hiện thao tác này]
    I -- Không --> M{Dữ liệu / file hợp lệ? phiên thuộc về mình? trong rate limit?}
    M -- Sai dữ liệu --> N[Báo lỗi, giữ dữ liệu cũ]
    M -- Phiên không phải của mình --> N2[404 Phiên không tồn tại hoặc đã đăng xuất]
    M -- Quá lượt --> O[Báo thao tác / tải ảnh quá nhanh]
    M -- Hợp lệ --> P{Có ảnh: dịch vụ ảnh sẵn sàng?}
    P -- Chưa bật / lỗi --> Q[Báo lỗi ảnh, ảnh cũ giữ nguyên]
    P -- Được hoặc không có ảnh --> R[Lưu ngay; ảnh cũ chờ dọn 24 giờ; phiên bị thu hồi mất hiệu lực ở request sau]
    R --> S[Báo thành công, cập nhật header / danh sách ngay]
    H -- Đổi mật khẩu thành công --> T[Thu hồi mọi phiên khác + token MCP, giữ phiên này]
```

## 4. Câu hỏi mở

### Đã chốt (2026-12-13, chủ dự án: "làm luôn Q2, còn lại đồng ý đề xuất")

- [x] **Q1** route tiếng Anh `/account/profile`, `/password`, `/ai`; `/account` → `/account/profile`.
- [x] **Q2** **làm luôn** 2 tab Thông báo và Phiên đăng nhập trong chức năng này (US-06, US-07).
- [x] **Q3–Q15** theo đề xuất: giới tính 4 giá trị + để trống (BR-04); tuổi 10–100; SĐT giữ định dạng, không bắt duy nhất; không đổi email; chữ cái đầu từ cuối; Khách có dải nền mặc định; demo chặn mọi thao tác ghi, không seed avatar; avatar ≥ 256×256 1:1, bìa ≥ 1200×400 3:1; 10 lần / 15 phút / tài khoản; ≥ 1024px tab cột trái; cảnh báo rời trang ở profile / password; ảnh áp dụng ngay; giữ dòng vai trò ở dropdown / ngăn kéo.
- [x] **TQ-1..7 (design)** theo đề xuất: ảnh áp dụng ngay khi tải xong; máy chủ cắt ảnh; `PATCH /api/me` thiếu `birthDate` / `gender` = giữ nguyên; không chặn nút Back; không seed avatar demo; gỡ ảnh không hoàn tác, chỉ có xác nhận; rate limit dùng chung avatar + bìa.

### Đã chốt cho US-06, US-07 (2026-12-13, chủ dự án duyệt toàn bộ theo đề xuất)

- [x] **TQ-8..10 (design)** theo đề xuất: `last_seen_at` ghi không chờ, IP / trình duyệt chỉ ghi lúc đăng nhập; tuỳ chọn email là 2 cột boolean trên `users`; "tài khoản demo" = danh sách `DEMO_READONLY_EMAILS` cho cả chặn ghi, lọc danh sách phiên, miễn trần 10.
- [x] **Q16 – Email nào cho tắt?** **Chốt:** như BR-13 – tắt được N1 (xác nhận đặt sân) và N2 (xác nhận tự huỷ) vì khách vừa thấy kết quả trên web và QR có ở "Đơn của tôi"; N3 (sân huỷ / đổi lịch / ngừng tài khoản) bắt buộc. Phương án khác: giữ N1 bắt buộc (coi là xác nhận giao dịch, có QR) và chỉ cho tắt N2.
- [x] **Q17 – Tab Thông báo cho Nhân viên / Quản lý?** Hiện không có email nào gửi cho hai vai trò này. **Chốt:** chỉ Khách thấy tab; khi sau này có email cho nhân viên (vd báo giao việc) thì mở tab cho họ.
- [x] **Q18 – Tài khoản demo ở 2 tab mới** (demo dùng chung nhiều người): **Chốt:** Thông báo – xem được, công tắc khoá. Phiên – chỉ thấy "Thiết bị này", không thấy IP / trình duyệt của người khác, không thu hồi được phiên khác (tránh một người đá mọi người đang thử demo ra), vẫn tự đăng xuất được; **không** áp trần 10 phiên cho demo (nếu áp, người đăng nhập thứ 11 sẽ đá người cũ nhất ra).
- [x] **Q19 – Quyền riêng tư và trần số phiên:** **Chốt:** như BR-16, BR-18 – chỉ lưu IP rút gọn (không bao giờ lưu IP đầy đủ, nên không cần hạn xoá riêng cho IP), không vị trí địa lý, xoá phiên hết hạn / thu hồi sau 30 ngày; tối đa 10 phiên / tài khoản, quá thì thu hồi phiên có `last_seen_at` nhỏ nhất.
- [x] **Q20 – Khi triển khai và token MCP:** (a) cookie đăng nhập cấp **trước** khi có bảng phiên không gắn với phiên nào. **Chốt:** coi là hết hạn – mọi người đăng nhập lại **một lần** sau khi triển khai (đơn giản, phiên nào cũng hiện trong danh sách). (b) "Đăng xuất mọi thiết bị khác" có thu hồi luôn token MCP không? **Chốt:** không (token MCP có tab riêng để thu hồi; đổi mật khẩu vẫn thu hồi cả hai).
- [x] **QB-1 → QB-4 (câu hỏi của QA, chốt 2026-12-13 theo đề xuất):**
  - QB-1: `DELETE /api/me/sessions/:id` với phiên đang dùng → 204, thu hồi phiên và xoá cookie như đăng xuất; giao diện vẫn dùng `POST /api/auth/logout` cho dòng "Thiết bị này".
  - QB-2: tuổi tính tròn năm theo ngày VN, chấp nhận cả 10 và 100; người sinh 29/02 đủ tuổi vào 28/02 ở năm không nhuận.
  - QB-3: lần gửi lại SMTP (30 giây, 2 phút) không đọc lại tuỳ chọn – chấp nhận.
  - QB-4: tài khoản demo – "Thiết bị này" là phiên của từng trình duyệt (theo `sid`), mỗi người chỉ thấy phiên của mình.
