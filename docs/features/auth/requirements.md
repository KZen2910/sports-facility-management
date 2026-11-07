# Yêu cầu: Đăng ký và đăng nhập

- **Slug:** `auth`
- **Trạng thái:** Đã duyệt (2026-11-06)
- **Liên quan:** mục 2 (Bản 1 – "Đăng ký, đăng nhập, phân quyền 3 vai trò"), mục 3 (màn hình `/login`, `/register`), mục 4 (bảng `users`), mục 6 (tuần 1) trong `docs/plan.md`
- **Google Doc:** https://docs.google.com/document/d/17xODGDj5L-3DuX4K_dNj-Kw-XaC9sjPRqRCqIspfMGw/edit
- **Figma:** <link Page, do ui-designer điền nếu có>

## 1. Mục tiêu
Cho khách tự tạo tài khoản và cho cả 3 vai trò (Khách hàng, Nhân viên, Quản lý) đăng nhập, đăng xuất an toàn; sau khi đăng nhập, hệ thống biết "ai đang dùng, vai trò gì" để mở đúng khu vực và chặn những thao tác không có quyền. Đây là nền cho mọi chức năng khác (đặt sân, lịch nhân viên, quản trị).

## 2. User story và tiêu chí chấp nhận

### US-01: Khách đăng ký tài khoản
**Là** Khách hàng, **tôi muốn** tự tạo tài khoản bằng email và mật khẩu **để** đặt sân và theo dõi đơn của mình.

Tiêu chí chấp nhận:
- **AC-01.1** Given khách chưa đăng nhập, đang ở `/register` When nhập họ tên, email, mật khẩu, nhập lại mật khẩu (số điện thoại tuỳ chọn) đúng quy tắc BR-01 đến BR-05 và bấm "Đăng ký" Then hệ thống tạo tài khoản vai trò Khách hàng, đăng nhập luôn (BR-08) và chuyển về trang chủ `/` (hoặc trang khách đang định vào trước đó, kể cả khi khách đi từ `/login` sang `/register`, BR-12), hiện thông báo "Đăng ký thành công".
- **AC-01.2** (email đã dùng) Given đã có tài khoản với email `a@gmail.com` When khách đăng ký bằng `a@gmail.com` hoặc `A@Gmail.com ` (khác hoa thường, có khoảng trắng) Then không tạo tài khoản, báo "Email này đã được sử dụng" ngay dưới ô email.
- **AC-01.3** (dữ liệu sai) Given khách ở `/register` When để trống trường bắt buộc, email sai định dạng, mật khẩu không đủ quy tắc BR-03, hoặc "Nhập lại mật khẩu" không khớp Then không gửi đi, báo lỗi tiếng Việt ngay dưới từng ô sai: trường bắt buộc bỏ trống báo "Vui lòng nhập <tên trường>" ("Vui lòng nhập họ tên", "Vui lòng nhập email", "Vui lòng nhập mật khẩu", "Vui lòng nhập lại mật khẩu", BR-19); các lỗi khác ví dụ ("Mật khẩu cần ít nhất 8 ký tự, gồm cả chữ và số", "Mật khẩu nhập lại không khớp"). Nếu dữ liệu sai vẫn tới được máy chủ, máy chủ cũng từ chối với cùng nội dung (BR-13).
- **AC-01.4** (cố chọn vai trò) Given một người gửi yêu cầu đăng ký kèm vai trò "Nhân viên" hoặc "Quản lý" (sửa request bằng công cụ) When máy chủ xử lý Then tài khoản vẫn chỉ được tạo với vai trò Khách hàng (BR-06).
- **AC-01.5** (đã đăng nhập) Given người dùng đã đăng nhập When mở `/register` Then được chuyển về trang mặc định theo vai trò (BR-11), không hiện form. Máy chủ không chặn yêu cầu đăng ký từ người đã đăng nhập (BR-20).
- **AC-01.6** (bấm nhiều lần) Given khách bấm "Đăng ký" 2 lần liên tiếp When yêu cầu đầu đang xử lý Then nút bị khoá, chỉ có 1 tài khoản được tạo.

### US-02: Đăng nhập
**Là** Khách hàng, Nhân viên hoặc Quản lý, **tôi muốn** đăng nhập bằng email và mật khẩu **để** vào đúng khu vực làm việc của vai trò mình.

Tiêu chí chấp nhận:
- **AC-02.1** Given tài khoản Khách hàng hợp lệ When nhập đúng email và mật khẩu ở `/login` Then đăng nhập thành công, chuyển về trang khách định vào trước đó (BR-12) hoặc `/`; tên khách hiện ở thanh điều hướng.
- **AC-02.2** Given tài khoản Nhân viên hợp lệ When đăng nhập đúng Then chuyển tới `/staff`.
- **AC-02.3** Given tài khoản Quản lý hợp lệ When đăng nhập đúng Then chuyển tới `/admin`.
- **AC-02.4** (sai thông tin) Given email không tồn tại, hoặc email đúng nhưng sai mật khẩu When bấm "Đăng nhập" Then báo đúng một câu chung "Email hoặc mật khẩu không đúng" cho cả hai trường hợp (BR-09), không cho biết email có tồn tại hay không; ô mật khẩu được xoá trắng.
- **AC-02.5** (email khác hoa thường) Given tài khoản đăng ký bằng `a@gmail.com` When đăng nhập bằng `A@GMAIL.COM` Then đăng nhập thành công (BR-02).
- **AC-02.6** (dữ liệu sai) Given ô email hoặc mật khẩu bị bỏ trống, hoặc email sai định dạng When bấm "Đăng nhập" Then báo lỗi dưới ô tương ứng, không gửi đi: bỏ trống báo "Vui lòng nhập email" / "Vui lòng nhập mật khẩu" (BR-19), sai định dạng báo "Email không hợp lệ".
- **AC-02.7** (thử quá nhiều lần) Given cùng một địa chỉ IP đã đăng nhập sai 10 lần trong 15 phút (BR-10) When đăng nhập lần tiếp theo Then bị từ chối, báo "Bạn đã thử đăng nhập quá nhiều lần. Vui lòng thử lại sau 15 phút", kể cả khi mật khẩu đúng. Các lần đăng nhập đúng không bị đếm. (Đã chốt, Q-QA-08.)
- **AC-02.8** (đã đăng nhập) Given người dùng đã đăng nhập When mở `/login` Then được chuyển về trang mặc định theo vai trò (BR-11).

### US-03: Đăng xuất
**Là** Khách hàng, Nhân viên hoặc Quản lý, **tôi muốn** đăng xuất **để** người khác dùng chung máy không truy cập được tài khoản của tôi.

Tiêu chí chấp nhận:
- **AC-03.1** Given người dùng đang đăng nhập When bấm "Đăng xuất" Then phiên đăng nhập trên trình duyệt này bị xoá, chuyển về `/login`, thanh điều hướng hiện lại nút "Đăng nhập" / "Đăng ký".
- **AC-03.2** Given vừa đăng xuất When bấm nút Back của trình duyệt để quay lại trang cần đăng nhập (ví dụ `/account/bookings`) Then không xem được dữ liệu cũ, bị chuyển về `/login`.
- **AC-03.3** (phiên đã hết) Given phiên đã hết hạn hoặc chưa đăng nhập When bấm "Đăng xuất" (hoặc gọi đăng xuất) Then vẫn coi là thành công, chuyển về `/login`, không báo lỗi.

### US-04: Giữ phiên và xem thông tin người đang đăng nhập
**Là** Khách hàng, Nhân viên hoặc Quản lý, **tôi muốn** hệ thống nhớ tôi đã đăng nhập khi tải lại trang hoặc mở tab mới **để** không phải đăng nhập lại liên tục, và thấy đúng tên, vai trò của mình.

Tiêu chí chấp nhận:
- **AC-04.1** Given đã đăng nhập dưới 7 ngày (BR-07) When tải lại trang hoặc mở tab mới cùng trình duyệt Then vẫn ở trạng thái đăng nhập, thanh điều hướng hiện họ tên và menu theo vai trò.
- **AC-04.2** Given đã đăng nhập When giao diện hỏi "tôi là ai" Then nhận được mã người dùng, họ tên, email, số điện thoại, vai trò; KHÔNG bao giờ nhận được mật khẩu hay chuỗi mã hoá mật khẩu (BR-14).
- **AC-04.3** (hết hạn) Given phiên đã quá 7 ngày, hoặc phiên bị sửa đổi / giả mạo When mở một trang cần đăng nhập Then bị coi là chưa đăng nhập, chuyển về `/login` như người chưa đăng nhập (không bắt buộc có thông báo riêng về hết hạn). (Đã chốt, Q-QA-10.)
- **AC-04.4** (tài khoản không còn) Given phiên còn hạn nhưng tài khoản đã bị xoá khỏi hệ thống When hỏi "tôi là ai" Then bị coi là chưa đăng nhập, chuyển về `/login`.

### US-05: Phân quyền theo vai trò
**Là** Quản lý, **tôi muốn** mỗi vai trò chỉ vào được khu vực của mình **để** khách không xem được lịch nhân viên hay dữ liệu quản trị, và nhân viên không sửa được bảng giá.

Tiêu chí chấp nhận:
- **AC-05.1** (chưa đăng nhập) Given chưa đăng nhập When mở trang cần đăng nhập (`/account`, `/account/bookings`, `/booking/new`, `/staff/...`, `/admin/...`) Then chuyển tới `/login`; sau khi đăng nhập thành công quay lại đúng trang đã định mở (BR-12).
- **AC-05.2** (sai vai trò – giao diện) Given đăng nhập là Khách hàng When mở `/staff` hoặc `/admin` Then thấy trang "Bạn không có quyền truy cập trang này" kèm nút về trang mặc định của mình; không thấy dữ liệu nào của khu vực đó.
- **AC-05.3** (sai vai trò – máy chủ) Given đăng nhập là Nhân viên When gọi thẳng một thao tác chỉ dành cho Quản lý (ví dụ sửa bảng giá) bằng công cụ, bỏ qua giao diện Then máy chủ từ chối với lỗi "Bạn không có quyền thực hiện thao tác này"; dữ liệu không đổi. Trong chức năng này nghiệm thu bằng một thao tác thử chỉ dành cho Quản lý trong test tự động; bổ sung kiểm tra thật (Nhân viên sửa bảng giá) khi có chức năng bảng giá ở tuần 2. (Đã chốt, Q-QA-06.)
- **AC-05.4** (chưa đăng nhập – máy chủ) Given không có phiên đăng nhập When gọi thẳng một thao tác cần đăng nhập Then máy chủ từ chối với lỗi "Bạn cần đăng nhập".
- **AC-05.5** Theo bảng quyền BR-15: Quản lý vào được khu vực `/admin` và `/staff`; Nhân viên vào được `/staff` nhưng không vào được `/admin`; chỉ Khách hàng đặt được sân (`/booking/new`), Nhân viên / Quản lý mở trang này thì thấy trang "Không có quyền"; khu vực công khai (`/`, `/venues`, `/venues/[slug]`) ai cũng xem được, không cần đăng nhập.

## 3. Quy tắc nghiệp vụ
| Mã | Quy tắc |
| --- | --- |
| BR-01 | Họ tên: bắt buộc, 2–100 ký tự sau khi bỏ khoảng trắng hai đầu. |
| BR-02 | Email: bắt buộc, đúng định dạng, tối đa 191 ký tự; bỏ khoảng trắng hai đầu và đổi về chữ thường trước khi lưu và khi so sánh. Mỗi email chỉ thuộc 1 tài khoản (trên toàn hệ thống, mọi vai trò). |
| BR-03 | Mật khẩu: 8–64 ký tự, có ít nhất 1 chữ cái Latin không dấu (A–Z hoặc a–z) và 1 chữ số; chữ có dấu tiếng Việt vẫn được dùng nhưng không tính là "chữ cái" cho điều kiện này; không bắt buộc ký tự đặc biệt. Không cần báo thêm giới hạn nào khác cho người dùng ngoài tối đa 64 ký tự. Đăng ký phải nhập lại mật khẩu và hai lần phải khớp. (Đã chốt, Q1, Q-QA-02.) |
| BR-04 | Số điện thoại: không bắt buộc; bỏ trống, chuỗi rỗng hoặc giá trị null đều coi là không nhập. Nếu nhập: hệ thống tự bỏ dấu cách và dấu gạch, đổi tiền tố `+84` thành `0`, rồi kiểm tra còn đúng 10 chữ số bắt đầu bằng `0` (ví dụ `0912 345 678`, `0912-345-678`, `+84912345678` đều thành `0912345678`); sai thì báo "Số điện thoại gồm 10 chữ số, bắt đầu bằng 0". Không chặn số bắt đầu bằng `02`. (Đã chốt, Q2, Q-QA-03, Q-QA-04; câu báo lỗi chốt theo design, BUG-04.) |
| BR-05 | Mật khẩu chỉ được lưu ở dạng băm một chiều (bcrypt); không lưu, không ghi log, không trả về mật khẩu gốc hay chuỗi băm ở bất kỳ đâu. |
| BR-06 | Tự đăng ký luôn tạo vai trò Khách hàng (`CUSTOMER`). Tài khoản Nhân viên (`STAFF`) do Quản lý tạo ở `/admin/staff` (chức năng khác). Tài khoản Quản lý (`ADMIN`) không tạo được từ giao diện. Dữ liệu mẫu (seed) khi cài đặt tạo sẵn 3 tài khoản thử: 1 Quản lý, 1 Nhân viên, 1 Khách hàng; email và mật khẩu thử được ghi trong README. (Đã chốt, Q5.) |
| BR-07 | Phiên đăng nhập lưu trong cookie `access_token` (httpOnly, không cho JavaScript đọc), hết hạn sau **7 ngày** kể từ lúc đăng nhập, áp dụng như nhau cho cả 3 vai trò; hết hạn thì phải đăng nhập lại, không tự gia hạn. (Đã chốt, Q3.) |
| BR-08 | Đăng ký thành công thì tự đăng nhập luôn (không bắt đăng nhập lại). (Đã chốt, Q4.) |
| BR-09 | Đăng nhập sai (email không tồn tại hoặc sai mật khẩu) đều trả cùng một thông báo "Email hoặc mật khẩu không đúng". |
| BR-10 | Giới hạn đăng nhập: tối đa **10 lần đăng nhập sai / 15 phút / địa chỉ IP** (lần đăng nhập đúng không bị đếm, Q-QA-08); đăng ký tối đa **5 yêu cầu / giờ / IP**. Vượt giới hạn thì từ chối cho tới khi hết khung thời gian, với thông báo: đăng nhập "Bạn đã thử đăng nhập quá nhiều lần. Vui lòng thử lại sau 15 phút"; đăng ký "Bạn đã thử đăng ký quá nhiều lần. Vui lòng thử lại sau 1 giờ"; giới hạn chung "Bạn thử quá nhiều lần, vui lòng thử lại sau ít phút" (Q-QA-12). Giới hạn chung của toàn hệ thống (300 yêu cầu / 15 phút / IP) vẫn áp dụng. Khi chạy test tự động (môi trường `NODE_ENV=test`) giới hạn đăng nhập / đăng ký được tắt hoặc nới để test không bị chặn; môi trường demo và thật giữ nguyên con số trên. (Đã chốt, Q6, Q-QA-08, Q-QA-12.) |
| BR-11 | Trang mặc định theo vai trò sau đăng nhập: Khách hàng → `/`; Nhân viên → `/staff`; Quản lý → `/admin`. |
| BR-12 | Khi bị chuyển tới `/login` từ một trang cần đăng nhập, hệ thống nhớ trang đó và quay lại sau khi đăng nhập thành công, **chỉ khi** đó là đường dẫn nội bộ của web (bắt đầu bằng `/`, không trỏ sang tên miền khác) và vai trò được phép vào; ngược lại dùng trang mặc định BR-11. Áp dụng cả cho đăng ký: link "Đăng ký" trên trang đăng nhập mang theo trang đã nhớ sang `/register`, đăng ký xong quay về trang đó với cùng điều kiện. (Đã chốt, Q-QA-11.) |
| BR-13 | Mọi kiểm tra dữ liệu ở form đều được kiểm tra lại ở máy chủ với cùng quy tắc; máy chủ là nơi quyết định cuối cùng. |
| BR-14 | Thông tin người đang đăng nhập trả về cho giao diện gồm: mã, họ tên, email, số điện thoại, vai trò. Không bao giờ có mật khẩu / chuỗi băm. |
| BR-15 | Bảng quyền khu vực: công khai (`/`, `/venues`, `/venues/[slug]`, `/login`, `/register`) – mọi người; `/booking/new`, `/account/bookings` – chỉ Khách hàng (chỉ Khách hàng được đặt sân); `/account` – mọi vai trò đã đăng nhập; `/staff/*` – Nhân viên và Quản lý; `/admin/*` – chỉ Quản lý. Quyền được kiểm tra ở cả giao diện và máy chủ; máy chủ là nơi quyết định. (Đã chốt, Q7.) |
| BR-16 | Thông báo lỗi hiển thị bằng tiếng Việt, không lộ chi tiết kỹ thuật (tên bảng, câu lệnh, stack trace). |
| BR-17 | Đăng ký bằng email đã có tài khoản thì báo rõ "Email này đã được sử dụng" (chấp nhận việc lộ email đã đăng ký; rủi ro được giảm nhờ giới hạn đăng ký BR-10). (Đã chốt, Q8.) |
| BR-18 | Tài khoản đã bị xoá thì mất phiên đăng nhập ngay: lần kiểm tra "tôi là ai" tiếp theo coi như chưa đăng nhập (AC-04.4). Tài khoản bị đổi vai trò thì vai trò mới có hiệu lực ngay từ yêu cầu tiếp theo (hệ thống dùng vai trò hiện tại của tài khoản ở mỗi yêu cầu, không dùng vai trò ghi trong phiên; thiết kế D-1). (Đã chốt, Q9, Q-QA-01.) |
| BR-19 | Trường bắt buộc bỏ trống báo "Vui lòng nhập <tên trường>", thống nhất ở cả form đăng ký và đăng nhập: "Vui lòng nhập họ tên", "Vui lòng nhập email", "Vui lòng nhập mật khẩu", "Vui lòng nhập lại mật khẩu". (Đã chốt, Q-QA-05.) |
| BR-20 | Người đã đăng nhập: giao diện ẩn form và chuyển hướng khỏi `/register` (AC-01.5); máy chủ vẫn nhận yêu cầu đăng ký, tạo tài khoản mới và thay phiên hiện tại bằng phiên của tài khoản mới. (Đã chốt, Q-QA-09.) |

## 4. Luồng nghiệp vụ

### 4.1 Đăng ký

```mermaid
flowchart TD
    A[Khách mở /register] --> B{Đã đăng nhập?}
    B -- Rồi --> B1[Chuyển về trang mặc định theo vai trò]
    B -- Chưa --> C[Nhập họ tên, email, mật khẩu, nhập lại mật khẩu, SĐT tuỳ chọn]
    C --> D{Form hợp lệ? BR-01..BR-04}
    D -- Không --> D1[Báo lỗi dưới từng ô sai]
    D1 --> C
    D -- Có --> E{Vượt giới hạn đăng ký? BR-10}
    E -- Có --> E1[Báo: Bạn đã thử đăng ký quá nhiều lần. Vui lòng thử lại sau 1 giờ]
    E -- Không --> F{Máy chủ kiểm tra lại dữ liệu hợp lệ?}
    F -- Không --> D1
    F -- Có --> G{Email đã tồn tại?}
    G -- Có --> G1[Báo: Email này đã được sử dụng]
    G1 --> C
    G -- Không --> H[Tạo tài khoản vai trò Khách hàng, lưu mật khẩu dạng băm]
    H --> I[Tạo phiên đăng nhập 7 ngày]
    I --> J[Chuyển về trang định vào trước đó hoặc trang chủ]
```

### 4.2 Đăng nhập

```mermaid
flowchart TD
    A[Người dùng mở /login] --> B{Đã đăng nhập?}
    B -- Rồi --> B1[Chuyển về trang mặc định theo vai trò]
    B -- Chưa --> C[Nhập email, mật khẩu]
    C --> D{Form hợp lệ?}
    D -- Không --> D1[Báo lỗi dưới ô sai]
    D1 --> C
    D -- Có --> E{Đã sai 10 lần / 15 phút / IP?}
    E -- Có --> E1[Báo: Thử quá nhiều lần, thử lại sau 15 phút]
    E -- Không --> F{Email tồn tại và mật khẩu đúng?}
    F -- Không --> F1[Báo: Email hoặc mật khẩu không đúng]
    F1 --> C
    F -- Có --> G[Tạo phiên đăng nhập 7 ngày]
    G --> H{Có trang định vào trước đó, nội bộ và đúng quyền?}
    H -- Có --> H1[Chuyển về trang đó]
    H -- Không --> I{Vai trò}
    I -- Khách hàng --> I1["Trang chủ /"]
    I -- Nhân viên --> I2["Lịch sân hôm nay /staff"]
    I -- Quản lý --> I3["Tổng quan /admin"]
```

### 4.3 Vào trang cần đăng nhập / phân quyền

```mermaid
flowchart TD
    A[Người dùng mở trang hoặc gọi thao tác cần đăng nhập] --> B{Có phiên đăng nhập?}
    B -- Không --> B1[Chuyển tới /login, nhớ trang đang định vào]
    B -- Có --> C{Phiên còn hạn và hợp lệ?}
    C -- Không --> C1[Coi như chưa đăng nhập, chuyển tới /login]
    C -- Có --> D{Vai trò được phép theo BR-15?}
    D -- Không --> D1[Báo: Bạn không có quyền truy cập trang này]
    D -- Có --> E[Hiển thị trang / thực hiện thao tác]
```

### 4.4 Đăng xuất

```mermaid
flowchart TD
    A[Người dùng bấm Đăng xuất] --> B[Xoá phiên đăng nhập trên trình duyệt]
    B --> C[Chuyển về /login, thanh điều hướng hiện Đăng nhập / Đăng ký]
    A -. Phiên đã hết hạn .-> B
```

## 5. Màn hình liên quan
| Đường dẫn | Vai trò dùng | Nội dung trong chức năng này |
| --- | --- | --- |
| `/login` | Mọi người chưa đăng nhập | Form email, mật khẩu; link sang `/register` |
| `/register` | Khách chưa đăng nhập | Form họ tên, email, mật khẩu, nhập lại mật khẩu, số điện thoại (tuỳ chọn); link sang `/login` |
| Thanh điều hướng (mọi trang) | Mọi vai trò | Chưa đăng nhập: nút "Đăng nhập", "Đăng ký". Đã đăng nhập: họ tên, menu theo vai trò, nút "Đăng xuất" |
| Trang "Không có quyền" | Mọi vai trò | Thông báo và nút về trang mặc định của vai trò |

## 6. Ngoài phạm vi
- Quên mật khẩu / đặt lại mật khẩu qua email.
- Xác minh email sau khi đăng ký (tài khoản dùng được ngay).
- Đăng nhập bằng Google, Facebook, Zalo hay số điện thoại / OTP.
- Đổi mật khẩu, sửa hồ sơ ở `/account` (chức năng "Hồ sơ" riêng).
- Quản lý tạo / sửa / xoá tài khoản Nhân viên và gán cụm sân (`/admin/staff`, chức năng khác).
- Khoá / vô hiệu hoá tài khoản (bảng `users` hiện chưa có cột trạng thái).
- Khoá tài khoản theo số lần sai mật khẩu (chỉ giới hạn theo IP, BR-10).
- "Ghi nhớ đăng nhập" tuỳ chọn, tự gia hạn phiên, đăng xuất khỏi mọi thiết bị, xem danh sách phiên.
- Xác thực hai lớp, CAPTCHA.
- Ghi nhật ký đăng nhập (audit log).

## 7. Câu hỏi đã chốt
Chủ dự án duyệt ngày 2026-11-06.

| Mã | Câu hỏi | Quyết định |
| --- | --- | --- |
| Q1 | Quy tắc mật khẩu | 8–64 ký tự, ít nhất 1 chữ và 1 số, không bắt ký tự đặc biệt (BR-03). |
| Q2 | Số điện thoại khi đăng ký | Tuỳ chọn; nếu nhập thì 10 số bắt đầu bằng `0` (BR-04). |
| Q3 | Thời hạn phiên | 7 ngày, không tự gia hạn, áp dụng cho cả 3 vai trò (BR-07). |
| Q4 | Sau khi đăng ký | Tự đăng nhập luôn (BR-08). |
| Q5 | Tạo tài khoản Quản lý đầu tiên | Seed 1 Quản lý, 1 Nhân viên, 1 Khách hàng để thử; ghi vào README (BR-06). |
| Q6 | Giới hạn số lần | Giữ đăng nhập 10 / 15 phút / IP, đăng ký 5 / giờ / IP; tắt hoặc nới khi `NODE_ENV=test` (BR-10). |
| Q7 | Quyền vào `/staff` và đặt sân | Quản lý vào được `/staff`; chỉ Khách hàng được đặt sân (BR-15). |
| Q8 | Báo email đã được sử dụng | Chấp nhận báo rõ "Email này đã được sử dụng" (BR-17). |
| Q9 | Phiên khi tài khoản bị xoá / đổi vai trò | Bị xoá → mất phiên ngay. Đổi vai trò: ban đầu chốt "phiên cũ giữ tới khi hết hạn", sau đó sửa theo Q-QA-01 thành có hiệu lực ngay (BR-18). |

### Câu hỏi của QA đã chốt
Chủ dự án duyệt các câu hỏi Q-QA-01 đến Q-QA-12 trong `test-cases.md`.

| Mã | Câu hỏi | Quyết định |
| --- | --- | --- |
| Q-QA-01 | Đổi vai trò có hiệu lực khi nào | Ngay từ yêu cầu tiếp theo, theo D-1 trong `design.md` (BR-18). Bỏ rủi ro R-01 và dòng "mất hiệu lực khi đổi vai trò để bản 2" ở mục 6. |
| Q-QA-02 | "Chữ cái" trong mật khẩu | Chỉ A–Z / a–z; không cần báo thêm giới hạn nào ngoài tối đa 64 ký tự (BR-03). |
| Q-QA-03 | Định dạng số điện thoại | Tự bỏ dấu cách, dấu gạch, đổi `+84` thành `0`, rồi kiểm tra 10 số bắt đầu bằng `0`; không chặn số `02` (BR-04). |
| Q-QA-04 | Số điện thoại null / rỗng | Coi như không nhập (BR-04). |
| Q-QA-05 | Thông báo khi bỏ trống | "Vui lòng nhập <tên trường>", thống nhất cả hai form (BR-19). |
| Q-QA-06 | Nghiệm thu AC-05.3 | Bằng thao tác thử chỉ dành cho Quản lý trong test tự động; bổ sung test thật khi có route bảng giá (tuần 2). |
| Q-QA-07 | Token bị sao chép trước khi đăng xuất | Rủi ro đã chấp nhận R-03, xử lý ở bản 2. |
| Q-QA-08 | Giới hạn đăng nhập đếm lần nào | Chỉ đếm lần sai: 10 lần sai / 15 phút / IP (BR-10, AC-02.7). |
| Q-QA-09 | Đã đăng nhập mà gọi đăng ký | Máy chủ vẫn cho đăng ký (tạo tài khoản mới, thay phiên); giao diện ẩn / chuyển hướng khỏi `/register` (BR-20). |
| Q-QA-10 | Thông báo "phiên hết hạn" | Bỏ khỏi AC-04.3; hết hạn xử lý như chưa đăng nhập. |
| Q-QA-11 | Giữ trang đã nhớ khi sang `/register` | Có; đăng ký xong quay về trang đó theo BR-12. |
| Q-QA-12 | Câu thông báo khi vượt giới hạn | Theo `design.md` cho đăng nhập, đăng ký; giới hạn chung "Bạn thử quá nhiều lần, vui lòng thử lại sau ít phút" (BR-10). |

## 8. Rủi ro đã chấp nhận
| Mã | Rủi ro | Cách giảm ở bản 1 | Hướng xử lý |
| --- | --- | --- | --- |
| R-02 | Báo "Email này đã được sử dụng" cho phép dò xem email nào đã có tài khoản. | Giới hạn đăng ký 5 lần / giờ / IP (BR-10). | Xem lại khi có xác minh email. |
| R-03 | Đăng xuất chỉ xoá phiên trên trình duyệt; nếu mã phiên (token) đã bị sao chép trước đó thì vẫn dùng được tới khi hết hạn, tối đa 7 ngày. | Cookie httpOnly (JavaScript trên trang không đọc được); thời hạn 7 ngày. | Bản 2: thu hồi phiên phía máy chủ khi đăng xuất. (Đã chốt, Q-QA-07.) |

R-01 (đổi vai trò thì phiên giữ vai trò cũ) đã bỏ vì thiết kế D-1 làm đổi vai trò có hiệu lực ngay (Q-QA-01).
