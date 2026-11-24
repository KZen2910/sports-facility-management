# Yêu cầu: Quản lý nhân viên và khách hàng

- **Slug:** `people` · **Trạng thái:** Đã duyệt (2026-11-24) · **Màn hình:** `/admin/staff`, `/admin/customers` (mục 3 `docs/plan.md`; bước 10 `docs/roadmap.md`)
- **Liên quan:** auth BR-01..BR-06, BR-09, BR-18 (quy tắc họ tên / email / SĐT / mật khẩu, chỉ Quản lý tạo Nhân viên); ADR-0003 (ngừng hoạt động thay vì xoá); ADR-0008 (`token_version`); ADR-0011 (quyền Nhân viên theo `staff_venues`, đọc mỗi request); admin-bookings BR-03 (tìm khách `q`), BR-06 (lý do huỷ), BR-09 (huỷ chuỗi), BR-14 / BR-15 (tài khoản demo, che liên hệ, `seedAccounts.ts`); ADR-0010 + review C-1 bước 7 (giữ sân hàng loạt → Quản lý huỷ hộ và khoá tài khoản). Bước 11 (Kanban) dùng lại danh sách Nhân viên đang hoạt động và cụm được gán. Đã đối chiếu `design.md` mục TL-1..TL-11 (duyệt 2026-11-24).

## 1. User story và tiêu chí chấp nhận

### US-01: Xem danh sách nhân viên
**Là** Quản lý, **tôi muốn** xem mọi tài khoản Nhân viên kèm cụm sân được gán và trạng thái **để** biết ai đang làm ở đâu.

- **AC-01.1** Given có 25 Nhân viên When Quản lý mở `/admin/staff` Then thấy `h1` "Nhân viên", **20 dòng / trang**, tổng "25 nhân viên"; mỗi dòng: họ tên, email, SĐT `0901 234 567` (hoặc "—"), tên các cụm được gán (hoặc "Chưa gán cụm"), nhãn "Đang hoạt động" / "Ngừng hoạt động", ngày tạo `dd/MM/yyyy` (BR-09).
- **AC-01.2** Given gõ `an` vào ô tìm, chọn trạng thái "Ngừng hoạt động", cụm "Cụm ABC" When áp dụng Then chỉ còn Nhân viên khớp **tất cả** điều kiện; bộ lọc và trang nằm trên URL (`?q=an&status=INACTIVE&venueId=2&page=1`), đổi bộ lọc → về trang 1.
- **AC-01.3** (dữ liệu sai) Ô tìm 1 ký tự → "Nhập ít nhất 2 ký tự", không gửi; tham số URL sai (`status=abc`, `page=0`) → bỏ tham số đó, dùng mặc định; gọi thẳng API → 400.
- **AC-01.4** (rỗng / tải / lỗi) Chưa có Nhân viên → "Chưa có nhân viên nào" kèm nút "Thêm nhân viên"; không khớp bộ lọc → "Không có nhân viên nào phù hợp" kèm "Xoá bộ lọc"; đang tải → skeleton; lỗi → "Không tải được danh sách nhân viên" kèm "Thử lại".
- **AC-01.5** (không có quyền) Chưa đăng nhập → `/login`, đăng nhập xong quay lại đúng URL. Khách hàng / Nhân viên mở `/admin/staff` hoặc `/admin/customers` → trang "Không có quyền"; gọi thẳng API → 403, không trả dữ liệu.

### US-02: Tạo tài khoản nhân viên
**Là** Quản lý, **tôi muốn** tạo tài khoản Nhân viên và gán cụm ngay lúc tạo **để** nhân viên mới đăng nhập làm việc được luôn.

- **AC-02.1** Given form "Thêm nhân viên" When nhập họ tên "Trần Bình", email `Binh@Gmail.com`, SĐT `0912 345 678`, chọn cụm "Cụm ABC", bấm "Tạo" Then tạo tài khoản vai trò Nhân viên, email lưu `binh@gmail.com`, đang hoạt động, đã gán "Cụm ABC"; hiện hộp "Mật khẩu tạm" **một lần** kèm nút "Sao chép" và nhắc "Mật khẩu chỉ hiện một lần, hãy gửi cho nhân viên" (BR-03, Q1).
- **AC-02.2** Given vừa tạo When nhân viên đăng nhập bằng email + mật khẩu tạm Then vào `/staff`, thấy lịch của "Cụm ABC" (auth BR-11, ADR-0011).
- **AC-02.3** (dữ liệu sai) Họ tên / email / SĐT sai quy tắc auth BR-01, BR-02, BR-04 → báo đúng câu của form đăng ký ("Vui lòng nhập họ tên", "Email không hợp lệ", …); không gửi đi; gọi thẳng API → 400.
- **AC-02.4** (trùng) Email đã thuộc bất kỳ tài khoản nào (khách, nhân viên, quản lý, kể cả đang ngừng hoạt động) → "Email này đã được sử dụng"; **không** đổi vai trò tài khoản đó (BR-04, Q3).
- **AC-02.5** (bảo mật) Gọi thẳng API kèm `role: "ADMIN"`, `tokenVersion`, `passwordHash` hoặc `isActive` trong body → 400 (trường không cho phép), không tạo tài khoản (BR-02).
- **AC-02.6** (demo / giới hạn) Quản lý demo vẫn thấy nút "Thêm nhân viên"; bấm → 403 "Tài khoản demo không được thực hiện thao tác này" (BR-12, TL-9); quá giới hạn BR-13 → "Bạn thao tác quá nhanh, vui lòng thử lại sau".
- **AC-02.7** (cụm sai) Danh sách cụm có mã không tồn tại → 404 `VENUE_NOT_FOUND` "Không tìm thấy cụm sân"; có cụm đang ngừng hoạt động → 422 `VENUE_INACTIVE` "Cụm sân đã ngừng hoạt động, không gán thêm được"; không tạo tài khoản (TL-11).

### US-03: Gán và gỡ cụm sân cho nhân viên
**Là** Quản lý, **tôi muốn** thêm hoặc gỡ cụm sân của một Nhân viên **để** nhân viên chỉ thấy lịch và việc ở đúng nơi họ làm.

- **AC-03.1** Given Nhân viên A đang gán "Cụm ABC" When Quản lý mở "Gán cụm sân", chọn thêm "Cụm XYZ", bỏ "Cụm ABC", bấm "Lưu" Then A chỉ còn "Cụm XYZ"; ở request kế tiếp A mở `/staff` không còn thấy "Cụm ABC", check-in đơn ở "Cụm ABC" → 404 như không tồn tại (ADR-0011, BR-05). Không cần A đăng nhập lại.
- **AC-03.2** Given bỏ chọn hết cụm When lưu Then A còn 0 cụm, nhãn "Chưa gán cụm"; A đăng nhập vẫn được, `/staff` báo trạng thái rỗng hiện có của bước 8.
- **AC-03.3** (dữ liệu sai) Cụm không tồn tại → 404 `VENUE_NOT_FOUND` "Không tìm thấy cụm sân"; **thêm** cụm đang ngừng hoạt động (gọi thẳng API hoặc cụm vừa bị ngừng) → 422 `VENUE_INACTIVE` "Cụm sân đã ngừng hoạt động, không gán thêm được", không đổi gì (TL-11). Danh sách chọn chỉ hiện cụm đang hoạt động; cụm đã ngừng đang được gán vẫn hiện (nhãn "Ngừng hoạt động") và được giữ hoặc gỡ (BR-05, Q5).
- **AC-03.6** (đồng thời) Hai Quản lý cùng lưu gán cụm cho một Nhân viên → xếp hàng, người lưu sau ghi đè cả danh sách, không báo lỗi (TL-2).
- **AC-03.4** (đối tượng sai) Gán cụm cho tài khoản Khách hàng / Quản lý / mã không tồn tại → 404 "Không tìm thấy nhân viên".
- **AC-03.5** (demo) Quản lý demo → 403 như AC-02.6.

### US-04: Đặt lại mật khẩu nhân viên
**Là** Quản lý, **tôi muốn** cấp mật khẩu tạm mới cho Nhân viên quên mật khẩu **để** họ đăng nhập lại được (chưa có chức năng quên mật khẩu). *(Đã chốt Q2.)*

- **AC-04.1** Given Nhân viên A đang đăng nhập trên 2 máy When Quản lý bấm "Đặt lại mật khẩu" → xác nhận Then hiện mật khẩu tạm mới một lần; cả 2 phiên của A bị đăng xuất ở request kế tiếp (tăng `token_version` cùng câu ghi mật khẩu – ADR-0008); mật khẩu cũ không còn dùng được.
- **AC-04.2** (đối tượng sai / demo) Tài khoản không phải Nhân viên → 404 "Không tìm thấy nhân viên"; Quản lý demo → 403.
- **AC-04.3** (nhân viên đang ngừng) Đặt lại mật khẩu cho Nhân viên đang "Ngừng hoạt động" → được phép, hiện mật khẩu tạm; Nhân viên vẫn không đăng nhập được cho tới khi mở lại (TL-1).

### US-05: Xem danh sách khách hàng
**Là** Quản lý, **tôi muốn** xem và tìm khách hàng kèm số liệu đặt sân **để** nhận ra khách quen và khách giữ sân bất thường.

- **AC-05.1** Given có 45 khách When mở `/admin/customers` Then thấy `h1` "Khách hàng", **20 dòng / trang**, tổng "45 khách hàng"; mỗi dòng: họ tên, email, SĐT, số đơn đã đặt (không tính đơn huỷ), số đơn sắp tới, ngày chơi gần nhất (chỉ tính đơn đã check-in; chưa có → "—"), ngày đăng ký, nhãn trạng thái (BR-10). Mặc định sắp "Mới đăng ký nhất".
- **AC-05.5** (khách giữ sân ảo – Q-QA-06) Given khách C có 4 đơn `CONFIRMED` đã qua giờ nhưng không check-in và 0 đơn `CHECKED_IN` When xem danh sách Then "Số đơn đã đặt" = 4, "Ngày chơi gần nhất" = "—". Given khách D có đơn `CHECKED_IN` lúc 18:00 ngày 20/11/2026 và đơn `CONFIRMED` không đến lúc 18:00 ngày 22/11/2026 Then "Ngày chơi gần nhất" = `20/11/2026`.
- **AC-05.2** Given gõ `0912` When áp dụng Then khớp một phần họ tên / email / SĐT (chuẩn hoá như admin-bookings BR-03); lọc trạng thái; sắp "Mới đăng ký nhất" / "Tên A–Z" / "Nhiều đơn sắp tới nhất"; tất cả trên URL.
- **AC-05.3** (dữ liệu sai / rỗng / tải / lỗi / quyền) như AC-01.3 → AC-01.5, câu chữ đổi "nhân viên" → "khách hàng"; rỗng không có nút "Thêm".
- **AC-05.4** (demo – BR-12) Người xem là Quản lý demo → email / SĐT của khách **không phải tài khoản seed** bị che (`09******12`, `n***@gmail.com`) kèm "Đã ẩn trên bản demo"; tìm email / SĐT chỉ khớp tài khoản seed, tìm họ tên khớp mọi khách (như admin-bookings BR-15).

### US-06: Xem chi tiết và lịch sử đặt của một khách
**Là** Quản lý, **tôi muốn** xem chi tiết một khách cùng lịch sử đặt sân **để** xử lý khiếu nại hoặc dọn đơn giữ chỗ ảo.

- **AC-06.1** Given bấm vào khách "Nguyễn An" When mở chi tiết (`/admin/customers?customerId=12`, bảng trượt) Then thấy họ tên, email, SĐT, ngày đăng ký, trạng thái, số đơn sắp tới / đã qua / đã huỷ (đã qua = đã đặt − sắp tới, nên sắp tới + đã qua luôn bằng số đã đặt – Q-QA-01), số chuỗi định kỳ đang hoạt động, **5 đơn gần nhất** (ngày kèm thứ, giờ, cụm – sân, tổng tiền, trạng thái), nút "Xem tất cả đơn" mở `/admin/bookings` lọc theo khách này (Q8).
- **AC-06.2** (rỗng) Khách chưa đặt đơn nào → "Khách này chưa đặt sân".
- **AC-06.3** (đối tượng sai) `customerId` không tồn tại hoặc là Nhân viên / Quản lý → "Không tìm thấy khách hàng" (API chi tiết 404 `CUSTOMER_NOT_FOUND`).
- **AC-06.4** (link lịch sử sai) Mở `/admin/bookings?customerId=999` với mã không tồn tại / không phải khách → API 200 danh sách rỗng (`meta.customer: null`, như `venueId` sai); trang hiện chip "Khách #999" và trạng thái rỗng, không báo lỗi (TL-8).
- **AC-06.5** (check-in sớm – Q-QA-01) Given khách chỉ có 1 đơn `CHECKED_IN` bắt đầu sau 20 phút nữa When mở chi tiết Then đã đặt 1, sắp tới 0, **đã qua 1**; ngày chơi gần nhất "—" (giờ chơi chưa tới).
- **AC-06.6** (kết hợp bộ lọc – Q-QA-04) Mở `/admin/bookings?customerId=12&recurringId=5` → chỉ các buổi của chuỗi 5 **và** thuộc khách 12, bỏ khoảng ngày; chuỗi 5 của khách khác → danh sách rỗng, không lỗi. Có `id` thì `id` vẫn thắng (design 2.13).

### US-07: Ngừng hoạt động và mở lại tài khoản
**Là** Quản lý, **tôi muốn** ngừng hoạt động tài khoản Nhân viên đã nghỉ hoặc Khách hàng lạm dụng (giữ sân hàng loạt) **để** họ không đăng nhập và thao tác được nữa, mà lịch sử đơn vẫn còn.

- **AC-07.1** Given Nhân viên A đang đăng nhập When Quản lý bấm "Ngừng hoạt động" → xác nhận Then A chuyển "Ngừng hoạt động"; request kế tiếp của A → hết phiên, về `/login`; đăng nhập đúng mật khẩu → "Tài khoản đã bị ngừng hoạt động. Vui lòng liên hệ quản lý sân" (403 `ACCOUNT_DISABLED`; BR-06, BR-07, Q4). Gán cụm, lịch sử check-in giữ nguyên.
- **AC-07.2** Given khách B có 6 đơn sắp tới (gồm 1 chuỗi) When Quản lý bấm "Ngừng hoạt động" Then hộp xác nhận ghi "Khách có 6 đơn sắp tới" và ô chọn "Huỷ luôn các đơn sắp tới" (mặc định không chọn) kèm ô lý do. Chọn huỷ + lý do 5–300 ký tự → tài khoản ngừng **và** 6 đơn `PENDING` / `CONFIRMED` chưa bắt đầu chuyển "Đã huỷ" (người huỷ Quản lý, cùng lý do), báo "Đã ngừng hoạt động tài khoản và huỷ 6 đơn" (BR-08, Q6).
- **AC-07.3** Given B đang "Ngừng hoạt động" When Quản lý bấm "Mở lại" → xác nhận Then B đăng nhập lại được bằng mật khẩu cũ; đơn đã huỷ không khôi phục; phiên cũ vẫn hỏng (phải đăng nhập lại).
- **AC-07.4** (không được phép) Nút không có với tài khoản Quản lý (kể cả chính mình); gọi thẳng API nhắm tài khoản Quản lý → 404 (BR-07).
- **AC-07.5** (trạng thái sai) Ngừng tài khoản đã ngừng / mở tài khoản đang hoạt động (vd. hai Quản lý bấm cùng lúc) → báo "Trạng thái tài khoản đã thay đổi, vui lòng tải lại", không đổi gì (409).
- **AC-07.6** (lỗi dữ liệu) Chọn huỷ đơn mà lý do < 5 ký tự → "Lý do cần ít nhất 5 ký tự"; không gửi.
- **AC-07.10** (hết đơn giữa chừng – Q-QA-02) Given hộp xác nhận ghi "Khách có 1 đơn sắp tới" nhưng đơn đó đã bắt đầu / bị khách huỷ trước khi bấm When Quản lý chọn huỷ + lý do hợp lệ, xác nhận Then 200, tài khoản ngừng, `cancelledCount 0`; báo "Đã ngừng hoạt động tài khoản" (không ghi "huỷ 0 đơn"). Thiếu lý do hoặc lý do < 5 ký tự vẫn 400 dù 0 đơn.
- **AC-07.11** (lý do thừa – Q-QA-03) Gọi thẳng API ngừng / mở lại kèm `reason` mà không chọn huỷ đơn → 200, thao tác thực hiện bình thường, `reason` bị bỏ qua, không lưu, không đổi đơn nào. Web không gửi `reason` khi chưa chọn huỷ.
- **AC-07.7** (demo) Quản lý demo → 403 như AC-02.6 (kể cả với tài khoản seed).
- **AC-07.8** (đang đặt sân) Given khách B đang gửi yêu cầu đặt sân / đặt chuỗi When Quản lý ngừng B commit trước câu khoá khách Then yêu cầu đặt nhận 401 `SESSION_EXPIRED`, không tạo đơn nào; web đưa về `/login`, đăng nhập lại thấy câu "Tài khoản đã bị ngừng hoạt động…" (TL-6).
- **AC-07.9** (dữ liệu mẫu) Seed có `khach-ngung@demo.local` đang ngừng hoạt động (1 đơn đã qua) để thử AC-07.1 và `staff2@demo.local` gán cụm khác `staff@demo.local` để thử AC-03.1 (TL-7).
- **AC-07.12** (seed chiếm lại email – Q-QA-05) Given trên bản demo người lạ đã đăng ký `staff2@demo.local` (vai trò Khách hàng, mật khẩu riêng) và đang đăng nhập When chạy seed Then tài khoản đó thành `STAFF`, mật khẩu `Demo@12345`, trạng thái đúng như seed, phiên của người lạ hết hạn ở request kế tiếp (401); mật khẩu cũ không đăng nhập được. Áp cho **mọi** tài khoản seed.

## 2. Quy tắc nghiệp vụ

| Mã | Quy tắc |
| --- | --- |
| BR-01 | **Quyền:** mọi API dùng `requireAuth` + `requireRole(ADMIN)`; chưa đăng nhập → 401, vai trò khác → 403. Trang `/admin/*` có `robots: { index: false }`. Mọi response `Cache-Control: no-store` (có email, SĐT). |
| BR-02 | **Dữ liệu gửi lên** qua `validate(schema)`, schema strict (trường lạ → 400). Tạo nhân viên chỉ nhận họ tên, email, SĐT, danh sách mã cụm. Vai trò luôn do máy chủ đặt `STAFF`; **không** có API đổi vai trò; không nhận `role`, `tokenVersion`, `passwordHash`, trạng thái từ body của route tạo. Người thao tác lấy từ phiên. |
| BR-03 | **Tạo nhân viên:** họ tên, email, SĐT theo auth BR-01, BR-02, BR-04. Mật khẩu tạm do **máy chủ sinh ngẫu nhiên** 12 ký tự (chữ hoa, chữ thường, chữ số, bỏ ký tự dễ nhầm `0 O 1 l I`), thoả auth BR-03, trả về **đúng một lần** trong response tạo; lưu bcrypt (auth BR-05); không log, không lưu bản gốc, không gửi email (Q1). Không bắt đổi mật khẩu lần đầu ở bản 1; giao diện nhắc nhân viên đổi ở `/account` (Q1). Gán 0..n cụm lúc tạo; tạo tài khoản và gán cụm trong cùng một transaction. |
| BR-04 | **Email trùng:** email là duy nhất toàn hệ thống (auth BR-02). Trùng → 409 "Email này đã được sử dụng"; **không** nâng cấp khách thành nhân viên, không đổi vai trò tài khoản có sẵn (Q3). Không tạo được tài khoản Quản lý từ giao diện (auth BR-06). |
| BR-05 | **Gán cụm:** một Nhân viên gán 0..n cụm; Quản lý chọn cả danh sách rồi lưu một lần (thêm / gỡ cùng lúc). Chỉ thêm được cụm **đang hoạt động** (cụm không tồn tại → 404 `VENUE_NOT_FOUND`, thêm cụm đang ngừng → 422 `VENUE_INACTIVE` – TL-11); gỡ được mọi cụm. Hai Quản lý cùng lưu → người sau ghi đè (TL-2). Hiệu lực ngay ở request kế tiếp của Nhân viên, không thu hồi phiên (ADR-0011). Gán cụm giữ nguyên khi tài khoản ngừng hoạt động. Thao tác gán / gỡ chỉ `INSERT` / `DELETE staff_venues`, không chờ thao tác của nhân viên (ADR-0011). |
| BR-06 | **Trạng thái tài khoản:** thêm trạng thái "đang hoạt động / ngừng hoạt động" cho **mọi** tài khoản (mặc định đang hoạt động), theo hướng ADR-0003 – không có thao tác xoá tài khoản. Ngừng hoạt động **tăng `token_version` trong cùng câu ghi** → mọi phiên đang mở của tài khoản bị từ chối ở request kế tiếp (401 `SESSION_EXPIRED`, ADR-0008). Mở lại chỉ đổi trạng thái (không tăng lại, không đổi mật khẩu). Ghi có điều kiện theo trạng thái hiện tại; đã đổi trước đó → 409. |
| BR-07 | **Phạm vi khoá:** chỉ áp cho tài khoản `STAFF` và `CUSTOMER`. Tài khoản `ADMIN` (kể cả chính mình) không ngừng hoạt động được → API 404 như không tồn tại; vì vậy luôn còn ít nhất một Quản lý. |
| BR-08 | **Đăng nhập khi ngừng hoạt động:** sai mật khẩu → câu chung "Email hoặc mật khẩu không đúng" (auth BR-09, không lộ trạng thái); **đúng** mật khẩu → 403 "Tài khoản đã bị ngừng hoạt động. Vui lòng liên hệ quản lý sân", không cấp phiên (Q4). Đăng ký bằng email đó → "Email này đã được sử dụng". Khách ngừng hoạt động không đặt được đơn mới (không có phiên); nếu bị ngừng giữa lúc đang đặt → 401 `SESSION_EXPIRED`, không tạo đơn (TL-6). **Giới hạn đăng nhập sai** (review bảo mật L-1, 2026-11-24): ngoài 10 lần / 15 phút / IP (auth BR-10), thêm **5 lần / 15 phút / email** (email chuẩn hoá chữ thường, bỏ khoảng trắng); đếm lần sai mật khẩu (401) và 403 tài khoản ngừng; email chưa đăng ký cũng đếm (không lộ email nào tồn tại); đăng nhập đúng không đếm, không xoá số lần sai; quá giới hạn → 429 "Bạn đã thử đăng nhập quá nhiều lần. Vui lòng thử lại sau 15 phút", kể cả khi nhập đúng. |
| BR-09 | **Danh sách nhân viên:** chỉ vai trò `STAFF`; tìm `q` 2–100 ký tự (cắt / gộp khoảng trắng, chuẩn hoá SĐT như admin-bookings BR-03), khớp một phần họ tên / email / SĐT; lọc trạng thái (tất cả / đang hoạt động / ngừng hoạt động – mặc định tất cả), lọc cụm; sắp theo họ tên A–Z rồi mã. Phân trang ở API và giao diện **20 dòng / trang**, trả tổng; `page` vượt số trang → rỗng kèm nút về trang 1 (như admin-bookings BR-04). Bước 11 dùng danh sách Nhân viên **đang hoạt động** kèm cụm được gán để giao việc. |
| BR-10 | **Danh sách khách:** chỉ vai trò `CUSTOMER`; tìm, lọc trạng thái, phân trang như BR-09. Cột số liệu: *số đơn đã đặt* = đơn không `CANCELLED`; *đơn sắp tới* = `PENDING` / `CONFIRMED` và `startAt > bây giờ`; *đơn đã qua* (chi tiết) = *số đơn đã đặt* − *đơn sắp tới*, nên đơn `CHECKED_IN` sớm (trước giờ chơi) tính vào "đã qua" (Q-QA-01); *ngày chơi gần nhất* = `startAt` lớn nhất **chỉ của đơn `CHECKED_IN`** có `startAt ≤ bây giờ` – đơn `PENDING` / `CONFIRMED` đã qua giờ mà không check-in **không** tính, để Quản lý nhận ra khách giữ sân ảo; chưa có → "—" (Q-QA-06). **Không** hiện tổng chi tiêu ở bản 1 (Q7). Sắp: "Mới đăng ký nhất" (mặc định), "Tên A–Z", "Nhiều đơn sắp tới nhất"; cùng giá trị thì theo mã. |
| BR-11 | **Chi tiết khách:** thông tin + số liệu BR-10 + số đơn đã huỷ + số chuỗi đang hoạt động + 5 đơn gần nhất theo `startAt` giảm dần (mọi trạng thái). Lịch sử đầy đủ xem ở `/admin/bookings` lọc theo khách (Q8). Không trả `passwordHash`, `tokenVersion`. |
| BR-12 | **Tài khoản demo** (`DEMO_READONLY_EMAILS`): (a) che email / SĐT của tài khoản **không phải seed** (`api/src/lib/seedAccounts.ts`) ở cả 2 danh sách và chi tiết, cùng cách che và cách tìm như admin-bookings BR-15; (b) Quản lý demo **không** thực hiện được thao tác ghi nào của chức năng này (tạo, gán cụm, đặt lại mật khẩu, ngừng / mở lại) với **bất kỳ** tài khoản nào, kể cả tài khoản seed, để người xem demo không khoá được tài khoản demo dùng chung → 403 `DEMO_ACCOUNT_READONLY` "Tài khoản demo không được thực hiện thao tác này" (Q9). Nút ghi vẫn hiện cho Quản lý demo, bấm thì nhận câu 403 (TL-9). Biến rỗng → không che, không chặn. **Tài khoản demo** (review bảo mật H-1, 2026-11-24) = email trong `DEMO_READONLY_EMAILS` **hoặc**, khi biến khác rỗng, mọi tài khoản seed vai trò Nhân viên / Quản lý (ví dụ `staff2@demo.local`) – không cần nhớ thêm từng email vào biến. Nhân viên demo chỉ check-in được đơn của tài khoản seed (đơn khách thật → 403 "Tài khoản demo không được check-in đơn này", giống Quản lý demo huỷ hộ ở admin-bookings TB-1). |
| BR-13 | **Giới hạn yêu cầu:** API xem dùng giới hạn chung (300 / 15 phút / IP). Các thao tác ghi (tạo, gán cụm, đặt lại mật khẩu, ngừng / mở lại) dùng **một bộ đếm chung 30 lần / 15 phút / tài khoản Quản lý**, đếm mọi kết quả, áp sau khi qua kiểm tra vai trò; vượt → 429 (Q10). Giữ 30 cả khi nghiệm thu, không thêm biến môi trường; giới hạn và cách reset (khởi động lại API – bộ đếm nằm trong bộ nhớ) ghi ở `docs/api/README.md`, backend cập nhật (Q-QA-07). |
| BR-14 | **Huỷ đơn khi ngừng khách** (tuỳ chọn, mặc định không huỷ – Q6): huỷ mọi đơn của khách đang `PENDING` / `CONFIRMED` và `startAt > bây giờ` (kể cả buổi thuộc chuỗi), không áp quy tắc 24 giờ; lý do bắt buộc theo admin-bookings BR-06; ghi như admin-bookings BR-07 / BR-09 (`cancelledBy = ADMIN`, id Quản lý, lý do). Ngừng tài khoản và huỷ đơn thành công hoặc thất bại **cùng nhau**. Đơn đã check-in / đã bắt đầu giữ nguyên. Không gửi email (bước 12), không hoàn tiền. Không chọn huỷ → đơn giữ nguyên, Quản lý vẫn huỷ hộ từng đơn ở `/admin/bookings`. Chọn huỷ mà lúc ghi còn 0 đơn → vẫn 200, `cancelledCount 0`, lý do vẫn bắt buộc (Q-QA-02). Có `reason` mà không chọn huỷ (cả ngừng lẫn mở lại) → bỏ qua, 200, không lưu (Q-QA-03). |
| BR-17 | **Lọc theo khách ở `/admin/bookings`** (Q8): `customerId` bỏ qua khoảng ngày; đi cùng `recurringId` → kết hợp **AND**, cả hai bỏ khoảng ngày; không khớp → danh sách rỗng, không lỗi; `id` vẫn ưu tiên cao nhất (Q-QA-04). |
| BR-18 | **Seed tài khoản demo:** khi email seed đã tồn tại (vd. người lạ đăng ký trước trên bản demo), seed **ghi đè** vai trò, họ tên, SĐT, mật khẩu `Demo@12345`, trạng thái hoạt động đúng giá trị seed và **tăng `token_version`** (ADR-0008) cho **mọi** tài khoản trong `seedAccounts.ts`; `khach-ngung@demo.local` được xoá và tạo lại đơn mẫu (Q-QA-05). |
| BR-15 | **Mật khẩu:** đặt lại mật khẩu nhân viên sinh mật khẩu tạm như BR-03 (chỉ cho `STAFF`, kể cả đang ngừng – TL-1; không đặt lại cho Khách hàng – Q2) và tăng `token_version` trong cùng câu ghi (ADR-0008 bổ sung 2026-11-15). Mật khẩu tạm chỉ ở response đó; giao diện không lưu vào URL, bộ nhớ trình duyệt hay cache truy vấn sau khi đóng hộp. |
| BR-16 | **Hiển thị và giao diện:** 375px trước – danh sách dạng thẻ trên điện thoại, bảng trên máy tính; đủ 4 trạng thái; ngày `dd/MM/yyyy`, giờ 24h giờ VN, SĐT `0901 234 567`, tiền `450.000 ₫` qua `web/src/lib/format.ts`; lỗi tiếng Việt theo `error.code`; hộp xác nhận dùng được bằng bàn phím (`Esc` đóng), input có `label`, nút chỉ có icon có `aria-label`. |

**Ngoài phạm vi:** xoá tài khoản; tạo / sửa / khoá tài khoản Quản lý; đổi vai trò; Quản lý sửa họ tên / email / SĐT của người khác (người dùng tự sửa ở `/account`); quên mật khẩu qua email; bắt đổi mật khẩu lần đầu; gửi mật khẩu tạm qua email; tổng chi tiêu, thống kê khách (bước 13); xuất Excel / CSV; nhật ký thao tác (audit log); giao việc (bước 11).

## 3. Sơ đồ luồng

```mermaid
flowchart TD
    A[Quản lý mở /admin/staff hoặc /admin/customers] --> B{Đã đăng nhập?}
    B -- Chưa --> B1[Chuyển /login, quay lại sau đăng nhập]
    B -- Rồi --> C{Vai trò ADMIN?}
    C -- Không --> C1[Trang Không có quyền / API 403]
    C -- Có --> D[Danh sách 20 dòng/trang, tìm, lọc<br/>demo: che liên hệ ngoài seed]
    D --> E{Chọn thao tác}
    E -- Xem chi tiết khách --> F[Chi tiết + 5 đơn gần nhất<br/>link /admin/bookings theo khách]
    E -- Tạo nhân viên / gán cụm / đặt lại MK / ngừng / mở lại --> G{Quản lý demo?}
    G -- Có --> G1[403 Tài khoản demo không được thực hiện]
    G -- Không --> H{Quá 30 lần / 15 phút?}
    H -- Có --> H1[429 Thao tác quá nhanh]
    H -- Không --> I{Dữ liệu hợp lệ?}
    I -- Không --> I1[400 báo lỗi theo trường]
    I -- Có --> J{Thao tác}
    J -- Tạo nhân viên --> K{Email đã có?}
    K -- Có --> K1[409 Email này đã được sử dụng]
    K -- Không --> K2[Tạo STAFF + gán cụm trong 1 transaction<br/>hiện mật khẩu tạm 1 lần]
    J -- Gán cụm --> L0{Cụm tồn tại và đang hoạt động?}
    L0 -- Không tồn tại --> L1[404 VENUE_NOT_FOUND]
    L0 -- Thêm cụm đang ngừng --> L2[422 VENUE_INACTIVE]
    L0 -- Hợp lệ --> L[Ghi staff_venues, hiệu lực ngay]
    J -- Ngừng hoạt động --> M{Tài khoản là ADMIN / không tồn tại?}
    M -- Có --> M1[404]
    M -- Không --> N{Trạng thái vẫn đang hoạt động?}
    N -- Không --> N1[409 Trạng thái đã thay đổi]
    N -- Có --> O[Ngừng + tăng token_version<br/>tuỳ chọn huỷ đơn sắp tới cùng lúc]
    O --> P[Phiên cũ 401 ở request kế tiếp<br/>đăng nhập đúng MK: Tài khoản đã bị ngừng hoạt động]
```

## 4. Câu hỏi mở

Đã chốt toàn bộ Q1–Q11 theo đề xuất (chủ dự án duyệt 2026-11-24) và Q-QA-01..07 của QA (2026-11-24, xem cuối mục).


- [x] **Q1 – Mật khẩu nhân viên mới.** Admin tự gõ mật khẩu tạm hay hệ thống sinh? Có bắt đổi lần đầu? *Đã chốt (theo đề xuất):* máy chủ sinh 12 ký tự, hiện một lần kèm nút sao chép (Quản lý không phải nghĩ mật khẩu, tránh mật khẩu yếu dùng lại); **không** bắt đổi lần đầu ở bản 1 (cần thêm cờ + chặn mọi route khác → để bản sau), chỉ nhắc đổi ở `/account`.
- [x] **Q2 – Đặt lại mật khẩu nhân viên (US-04).** Có làm ở bước này? *Đã chốt (theo đề xuất):* có – chưa có quên mật khẩu, nhân viên quên thì không có cách nào vào lại; ADR-0008 đã dự trù đường ghi này. Khách hàng **không** được Quản lý đặt lại (tránh chiếm tài khoản khách).
- [x] **Q3 – Email trùng với khách đã có.** Nâng cấp khách thành nhân viên hay báo lỗi? *Đã chốt (theo đề xuất):* báo lỗi 409; nhân viên dùng email khác. Nâng cấp làm khách mất màn hình đặt sân / đơn của mình và cần quy tắc cho đơn, chuỗi đang có.
- [x] **Q4 – Thông báo đăng nhập khi bị ngừng hoạt động.** *Đã chốt (theo đề xuất):* chỉ báo "Tài khoản đã bị ngừng hoạt động…" khi **đúng** mật khẩu (sai mật khẩu vẫn câu chung, không lộ trạng thái); lần này **có** tính vào giới hạn đăng nhập sai 10 lần / 15 phút / IP (auth BR-10).
- [x] **Q5 – Gán cụm đã ngừng hoạt động.** *Đã chốt (theo đề xuất):* không cho thêm mới; cụm đã ngừng đang gán vẫn hiện để gỡ. Gỡ cụm có hiệu lực ngay, không cần xác nhận (thao tác hoàn tác được).
- [x] **Q6 – Đơn sắp tới khi ngừng tài khoản khách (liên quan C-1 bước 7).** Giữ, huỷ bắt buộc, hay để Quản lý chọn? *Đã chốt (theo đề xuất):* ô chọn "Huỷ luôn các đơn sắp tới", **mặc định không chọn**, lý do bắt buộc khi chọn, huỷ cùng lúc với khoá (BR-14). Nhân viên bị ngừng: không có đơn; việc đang giao cho họ xử lý ở bước 11 (đề xuất: hiện nhãn "Ngừng hoạt động" trên thẻ việc, Quản lý giao lại).
- [x] **Q7 – Cột "Tổng chi tiêu" ở danh sách khách.** *Đã chốt (theo đề xuất):* không làm ở bản 1 – chưa có thanh toán (trả tại sân) nên tổng giá đơn ≠ tiền thật; để bước 13 / bản 2. Giữ số đơn, đơn sắp tới, ngày chơi gần nhất.
- [x] **Q8 – Lịch sử đặt đầy đủ của khách.** Làm danh sách riêng trong chi tiết khách hay dùng lại `/admin/bookings`? *Đã chốt (theo đề xuất):* chi tiết chỉ hiện 5 đơn gần nhất; nút "Xem tất cả đơn" mở `/admin/bookings` với bộ lọc mới **theo mã khách** (`?customerId=12`, bỏ qua khoảng ngày như `recurringId`) thay vì `?q=` (q khớp một phần, có thể ra khách khác cùng tên). Cần sửa nhỏ API / web của admin-bookings trong bước này.
- [x] **Q9 – Quản lý demo.** *Đã chốt (theo đề xuất):* chặn **mọi** thao tác ghi của chức năng này, kể cả với tài khoản seed (khác admin-bookings TB-1 vốn cho huỷ đơn của seed), vì khoá `customer@demo.local` / `staff@demo.local` hay đổi mật khẩu của họ làm hỏng bản demo cho mọi người xem; chỉ cho xem, có che liên hệ.
- [x] **Q10 – Giới hạn thao tác ghi.** *Đã chốt (theo đề xuất):* một bộ đếm chung 30 lần / 15 phút / tài khoản Quản lý (giống huỷ hộ ở bước 9). Có cần giới hạn riêng chặt hơn cho "tạo nhân viên" (ví dụ 10 tài khoản / giờ) không? Đề xuất: không, vì chỉ Quản lý gọi được và demo đã bị chặn.
- [x] **Q11 – Danh sách nhân viên có hiện tài khoản Quản lý không?** *Đã chốt (theo đề xuất):* không – `/admin/staff` chỉ liệt kê `STAFF`; Quản lý vẫn check-in được (bước 8) nhưng không cần gán cụm vì thấy mọi cụm.

### Câu hỏi QA đã chốt (2026-11-24)

Câu hỏi từ `test-cases.md`; chủ dự án đồng ý đề xuất của QA, riêng Q-QA-06 chọn phương án (b).

- [x] **Q-QA-01 – Đơn check-in sớm trong số liệu khách.** *Đã chốt:* "đã qua" = số đơn đã đặt − số đơn sắp tới; đơn `CHECKED_IN` trước giờ chơi tính vào "đã qua". Định nghĩa "sắp tới" giữ nguyên (cùng tập với BR-14). → BR-10, AC-06.1, AC-06.5.
- [x] **Q-QA-02 – Chọn huỷ đơn khi khách đã hết đơn sắp tới.** *Đã chốt:* 200, `cancelledCount 0`, lý do vẫn bắt buộc; web báo "Đã ngừng hoạt động tài khoản". → BR-14, AC-07.10.
- [x] **Q-QA-03 – Có `reason` mà không chọn huỷ.** *Đã chốt:* bỏ qua, 200, không lưu; web không gửi. → BR-14, AC-07.11.
- [x] **Q-QA-04 – `customerId` và `recurringId` cùng có ở `/admin/bookings`.** *Đã chốt:* lọc AND, bỏ khoảng ngày; `id` vẫn ưu tiên. → BR-17, AC-06.6.
- [x] **Q-QA-05 – Seed gặp email seed đã bị người lạ đăng ký trên demo.** *Đã chốt:* seed ghi đè vai trò, mật khẩu, `is_active` (và họ tên, SĐT) và tăng `token_version` cho mọi tài khoản seed. → BR-18, AC-07.12.
- [x] **Q-QA-06 – "Ngày chơi gần nhất".** *Đã chốt phương án (b):* chỉ tính đơn `CHECKED_IN` đã tới giờ chơi, để phát hiện khách giữ sân ảo; nhãn cột giữ "Ngày chơi gần nhất". → BR-10, AC-05.1, AC-05.5. QA cập nhật TC-041, TC-045.
- [x] **Q-QA-07 – Giới hạn ghi khi nghiệm thu.** *Đã chốt:* giữ 30 thao tác ghi / 15 phút / tài khoản Quản lý; cách reset ghi ở `docs/api/README.md` (backend làm). → BR-13.
