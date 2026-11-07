# Yêu cầu: Quản lý cụm sân, sân con và môn

- **Slug:** `venues` · **Trạng thái:** Đã duyệt (2026-11-08; Q1–Q12 và Q-QA-01..10 chốt theo đề xuất, xem mục 5) · **Màn hình:** `/admin/venues` (và layout chung khu vực `/admin`) – theo mục 3 của `docs/plan.md`, bước 2 trong `docs/roadmap.md`
- **Liên quan:** bảng `venues`, `sports`, `courts` (mục 4 `docs/plan.md`); dùng lại phân quyền của chức năng `auth` (BR-11, AC-05.x). Bước 3 (bảng giá theo sân con) và bước 4 (trang công khai `/venues/[slug]`) dùng dữ liệu của chức năng này.

## 1. User story và tiêu chí chấp nhận

### US-01: Khu vực quản trị có menu và chặn người không phải Quản lý
**Là** Quản lý, **tôi muốn** một khu vực `/admin` có menu điều hướng chung **để** đi nhanh giữa các trang quản trị, và chắc chắn khách / nhân viên không vào được.

- **AC-01.1** Given Quản lý đã đăng nhập When mở bất kỳ trang `/admin/...` Then thấy menu (BR-01) với mục đang mở được đánh dấu; trên màn 375px menu thu gọn thành nút có `aria-label` "Mở menu".
- **AC-01.2** Given Quản lý ở `/admin/venues` When bấm một mục menu chưa làm (ví dụ "Bảng giá") Then mục đó hoặc bị ẩn, hoặc hiện "Sắp có" và không dẫn tới trang lỗi (BR-01, xem Q8).
- **AC-01.3** (chưa đăng nhập) Given chưa đăng nhập When mở `/admin/venues` Then chuyển tới `/login`, đăng nhập xong quay lại `/admin/venues` (BR-12 của `auth`).
- **AC-01.4** (không có quyền – giao diện) Given đăng nhập là Khách hàng hoặc Nhân viên When mở `/admin/venues` Then thấy "Bạn không có quyền truy cập trang này" kèm nút về trang mặc định của mình; không thấy dữ liệu cụm sân, không thấy menu admin.
- **AC-01.5** (không có quyền – máy chủ) Given đăng nhập là Khách hàng hoặc Nhân viên When gọi thẳng thao tác thêm / sửa / ngừng hoạt động cụm sân, sân con hoặc môn Then máy chủ từ chối "Bạn không có quyền thực hiện thao tác này"; dữ liệu không đổi. Chưa đăng nhập thì báo "Bạn cần đăng nhập".

### US-02: Xem danh sách cụm sân
**Là** Quản lý, **tôi muốn** xem danh sách cụm sân kèm trạng thái và số sân con **để** nắm nhanh hệ thống đang có gì.

- **AC-02.1** Given có cụm sân When mở `/admin/venues` Then thấy mỗi cụm: tên, địa chỉ, giờ mở cửa (`06:00 – 23:00`), số sân con đang hoạt động / tổng (chỉ đếm cờ trạng thái của sân con, không trừ sân con thuộc môn đang ngừng; Q-QA-04), trạng thái "Đang hoạt động" / "Ngừng hoạt động"; sắp xếp theo tên A→Z (BR-12).
- **AC-02.2** Given danh sách có cả cụm ngừng hoạt động When chọn bộ lọc "Đang hoạt động" / "Ngừng hoạt động" / "Tất cả" hoặc gõ tìm theo tên Then danh sách lọc đúng; mặc định "Tất cả" (BR-12).
- **AC-02.3** (rỗng) Given chưa có cụm sân nào When mở trang Then thấy "Chưa có cụm sân nào" kèm nút "Thêm cụm sân".
- **AC-02.4** (đang tải / lỗi) Given đang lấy dữ liệu Then hiện skeleton; Given lấy dữ liệu lỗi Then hiện "Không tải được danh sách cụm sân" kèm nút "Thử lại".

### US-03: Thêm và sửa cụm sân
**Là** Quản lý, **tôi muốn** thêm và sửa thông tin cụm sân (tên, slug, địa chỉ, mô tả, giờ mở cửa) **để** khách thấy thông tin đúng khi tìm sân.

- **AC-03.1** Given Quản lý mở form "Thêm cụm sân" When nhập tên, địa chỉ, giờ mở / đóng cửa hợp lệ (BR-02..BR-06) và bấm "Lưu" Then cụm sân được tạo ở trạng thái "Đang hoạt động", slug được gợi ý từ tên (BR-03), hiện "Đã thêm cụm sân" và cụm mới xuất hiện trong danh sách.
- **AC-03.2** Given cụm sân đã có When sửa tên / địa chỉ / mô tả / giờ mở cửa và bấm "Lưu" Then thông tin được cập nhật, hiện "Đã lưu thay đổi".
- **AC-03.3** (dữ liệu sai) Given form đang mở When bỏ trống tên hoặc địa chỉ, tên quá 150 ký tự, giờ sai định dạng, hoặc giờ đóng cửa không sau giờ mở cửa Then không gửi đi, báo dưới từng ô: "Vui lòng nhập tên cụm sân", "Vui lòng nhập địa chỉ", "Giờ đóng cửa phải sau giờ mở cửa"... Máy chủ cũng từ chối nếu dữ liệu sai lọt tới.
- **AC-03.4** (trùng slug) Given đã có cụm sân slug `san-abc` When tạo hoặc sửa cụm khác với slug `san-abc` (kể cả viết hoa `San-ABC`) Then không lưu, báo "Đường dẫn này đã được dùng cho cụm sân khác" dưới ô slug.
- **AC-03.5** (slug sai) Given ô slug When nhập có dấu, khoảng trắng, ký tự đặc biệt hoặc ngắn hơn 3 ký tự Then báo "Đường dẫn chỉ gồm chữ thường không dấu, số và dấu gạch ngang (3–100 ký tự)".
- **AC-03.6** (bấm nhiều lần) Given bấm "Lưu" 2 lần liên tiếp When yêu cầu đầu đang xử lý Then nút bị khoá, chỉ tạo 1 cụm sân.
- **AC-03.7** (không tồn tại) Given gọi sửa một mã cụm sân không tồn tại When gửi Then báo "Không tìm thấy cụm sân"; không tạo dữ liệu mới.

### US-04: Ngừng hoạt động và mở lại cụm sân
**Là** Quản lý, **tôi muốn** ngừng hoạt động một cụm sân thay vì xoá **để** khách không đặt được nữa nhưng lịch sử đơn vẫn còn.

- **AC-04.1** Given cụm sân đang hoạt động, không có đơn sắp tới When bấm "Ngừng hoạt động" và xác nhận ở hộp thoại Then cụm chuyển "Ngừng hoạt động"; không hiện ở trang công khai, không đặt mới được trên mọi sân con của cụm (BR-08); đơn cũ giữ nguyên.
- **AC-04.2** (còn đơn sắp tới) Given cụm sân còn đơn chưa huỷ có giờ bắt đầu trong tương lai When bấm "Ngừng hoạt động" Then hộp thoại báo "Cụm sân còn N đơn sắp tới" và xử lý theo BR-09 (xem Q5). N tính cả đơn của sân con đã ngừng trong cụm (Q-QA-05).
- **AC-04.3** Given cụm sân đang ngừng hoạt động When bấm "Mở lại" Then cụm chuyển "Đang hoạt động"; các sân con giữ nguyên trạng thái riêng của chúng (BR-08).
- **AC-04.4** Given giao diện quản trị When xem bất kỳ cụm sân, sân con hay môn Then không có nút "Xoá" (BR-07).

### US-05: Quản lý sân con của một cụm sân
**Là** Quản lý, **tôi muốn** thêm, sửa, ngừng hoạt động / mở lại sân con theo môn **để** phản ánh đúng số sân thực tế có thể cho thuê.

- **AC-05.1** Given đang xem chi tiết cụm sân When thêm sân con với tên "Sân 3" và môn "Pickleball" (đang hoạt động) Then sân con được tạo ở trạng thái "Đang hoạt động", hiện trong danh sách sân con của cụm.
- **AC-05.2** Given sân con đã có When sửa tên Then cập nhật thành công. Đổi môn theo BR-11.
- **AC-05.3** (trùng tên) Given cụm đã có "Sân 1" When thêm hoặc đổi tên sân con khác thành "Sân 1" hoặc "sân 1" Then báo "Tên sân con đã có trong cụm sân này". Cụm khác được phép có "Sân 1".
- **AC-05.4** (dữ liệu sai) Given form sân con When bỏ trống tên, tên quá 50 ký tự, không chọn môn, hoặc chọn môn đang ngừng hoạt động Then báo "Vui lòng nhập tên sân con" / "Vui lòng chọn môn" / "Môn này đang ngừng hoạt động".
- **AC-05.5** Given sân con đang hoạt động When bấm "Ngừng hoạt động" và xác nhận Then sân con không nhận đơn mới; đơn cũ giữ nguyên; còn đơn sắp tới thì xử lý như BR-09. Given sân con đã ngừng When bấm "Mở lại" Then nhận đơn trở lại (nếu cụm và môn đang hoạt động).
- **AC-05.6** (môn / cụm đang ngừng, Q-QA-06) Given sân con đã ngừng thuộc môn đang ngừng When bấm "Mở lại" Then được phép, sân con chuyển "Đang hoạt động" nhưng hiện chú thích "Môn đang ngừng – sân chưa nhận đơn". Given cụm đang ngừng When thêm sân con mới Then được phép, sân con hiện chú thích "Cụm đang ngừng – sân chưa nhận đơn" cho tới khi mở lại cụm (BR-08).

### US-06: Quản lý danh sách môn
**Là** Quản lý, **tôi muốn** thêm và đổi tên môn thể thao **để** mở thêm loại sân mới (ví dụ "Tennis") mà không cần sửa code.

- **AC-06.1** Given Quản lý mở mục "Môn thể thao" When thêm môn "Tennis" Then môn được tạo và xuất hiện trong ô chọn môn của form sân con.
- **AC-06.2** Given môn "Cầu lông" When đổi tên thành "Cầu lông đơn" Then mọi sân con thuộc môn đó hiển thị tên mới.
- **AC-06.3** (trùng tên) Given đã có "Pickleball" When thêm hoặc đổi tên môn khác thành "pickleball" hoặc " Pickleball " Then báo "Môn này đã có".
- **AC-06.4** (dữ liệu sai) Given form môn When bỏ trống hoặc nhập quá 50 ký tự Then báo "Vui lòng nhập tên môn" / "Tên môn cần từ 2 đến 50 ký tự" (dùng chung cho cả 1 ký tự và quá 50 ký tự; Q-QA-01).
- **AC-06.5** Mỗi môn hiển thị số sân con đang dùng. Ngừng hoạt động môn theo BR-10 (xem Q6).

## 2. Quy tắc nghiệp vụ

| Mã | Quy tắc |
| --- | --- |
| BR-01 | Chỉ vai trò `ADMIN` vào được `/admin/*` và gọi được mọi thao tác ghi của chức năng này; kiểm tra ở cả giao diện và máy chủ. Menu admin gồm đủ mục theo mục 3 `docs/plan.md` (Tổng quan, Cụm sân, Bảng giá, Đơn đặt sân, Lịch tổng, Công việc, Nhân viên, Khách hàng); mục chưa làm thì xử lý theo Q8. |
| BR-02 | Cụm sân: **tên** bắt buộc, 2–150 ký tự (cắt khoảng trắng hai đầu); **địa chỉ** bắt buộc, 5–255 ký tự; **mô tả** tuỳ chọn, tối đa 2.000 ký tự, văn bản thường: lưu nguyên văn (không từ chối, không lọc thẻ HTML), luôn escape khi hiển thị, kể cả khi đưa vào JSON-LD ở bước 4 (Q-QA-03). Tên, địa chỉ, mô tả được chuẩn hoá Unicode NFC trước khi kiểm tra độ dài, so trùng và lưu (Q-QA-07; áp dụng cả tên sân con và tên môn). Tên cụm sân được phép trùng nhau, slug thì không. |
| BR-03 | **Slug**: 3–100 ký tự, chỉ `a-z`, `0-9`, `-`; không bắt đầu / kết thúc bằng `-`, không có `--`; duy nhất trong toàn hệ thống (so sánh không phân biệt hoa thường, lưu chữ thường). Khi thêm mới, slug tự gợi ý từ tên (bỏ dấu tiếng Việt, `đ`→`d`, khoảng trắng → `-`), Quản lý sửa được trước khi lưu (xem Q1). Ví dụ: "Sân Pickleball Ánh Dương" → `san-pickleball-anh-duong`. |
| BR-04 | **Giờ mở cửa**: một khung chung cho mọi ngày trong tuần (xem Q3), định dạng `HH:mm` 24h, giờ Việt Nam, phút là `00` hoặc `30`. Giờ đóng cửa phải **sau** giờ mở cửa trong cùng ngày, khung tối thiểu 1 giờ (không hỗ trợ qua nửa đêm). Giờ mở từ `00:00` đến `23:00`; giờ đóng tối đa `24:00` hoặc `23:30` tuỳ Q4. |
| BR-05 | Đổi giờ mở cửa không tự huỷ hay sửa đơn đã có; chỉ áp dụng cho đơn đặt mới. Nếu có đơn sắp tới nằm ngoài khung giờ mới, hệ thống cảnh báo số đơn bị ảnh hưởng trước khi lưu (xem Q5). Bước này **chỉ cảnh báo**; việc chặn đơn mới nằm ngoài giờ mở cửa làm ở bước 5 (Đặt sân) với mã lỗi riêng (Q-QA-02). |
| BR-06 | Đổi slug sau khi tạo: xem Q2. Mặc định đề xuất cho phép đổi, có cảnh báo "Link cũ sẽ không còn dùng được". |
| BR-07 | Không xoá cụm sân, sân con, môn qua giao diện hay API; chỉ **ngừng hoạt động / mở lại** để giữ lịch sử đơn. |
| BR-08 | Một sân con **nhận đơn mới** khi và chỉ khi: sân con đang hoạt động **và** cụm sân đang hoạt động (**và** môn đang hoạt động nếu chọn phương án môn có trạng thái, Q6). Ngừng hoạt động cụm sân không đổi cờ của từng sân con; mở lại cụm thì sân con trở về đúng trạng thái riêng trước đó. Cụm ngừng hoạt động không hiện ở `/`, `/venues`, `/venues/[slug]` và sitemap (bước 4 tuân theo). |
| BR-09 | Ngừng hoạt động cụm sân / sân con khi còn **đơn chưa huỷ có giờ bắt đầu ≥ thời điểm hiện tại**: đề xuất mặc định là **vẫn cho ngừng**, hộp thoại hiện số đơn sắp tới, các đơn đó giữ nguyên và vẫn diễn ra; Quản lý tự huỷ thay khách nếu cần (chức năng huỷ đơn ở bước sau). Xem Q5. Khi có đơn được tạo song song với lệnh ngừng, số đơn trả về ngay sau lệnh ngừng có thể chưa tính đơn đó; số đúng hiển thị khi tải lại chi tiết cụm (Q-QA-10). |
| BR-10 | Môn: tên bắt buộc, 2–50 ký tự, duy nhất không phân biệt hoa thường và khoảng trắng hai đầu. Không xoá môn. Ngừng hoạt động môn: xem Q6. |
| BR-11 | Sân con: tên bắt buộc, 1–50 ký tự, duy nhất trong cùng cụm sân (không phân biệt hoa thường); bắt buộc chọn một môn đang hoạt động. **Đổi môn** của sân con chỉ được khi sân con chưa có đơn nào chưa huỷ; nếu đã có, báo "Sân con đã có đơn đặt, không đổi được môn. Hãy tạo sân con mới" (xem Q7). |
| BR-12 | Danh sách cụm sân: sắp xếp theo tên A→Z; lọc theo trạng thái (mặc định "Tất cả"); tìm theo tên hoặc slug (không phân biệt hoa thường; theo collation của DB, bản 1 không hỗ trợ tìm không dấu, ví dụ "dong" không ra "Đông" – Q-QA-08). Phân trang 20 cụm / trang (xem Q9). Danh sách môn không phân trang. |
| BR-13 | Mọi dữ liệu ghi phải được kiểm tra hợp lệ ở máy chủ, kể cả khi giao diện đã kiểm tra; lỗi trả về theo mã lỗi để giao diện hiện thông báo tiếng Việt như ở mục 1. |
| BR-14 | Trang `/admin/*` không được lập chỉ mục (`robots: { index: false }`), theo quy tắc SEO trong `CLAUDE.md`. |

**Ngoài phạm vi:** ảnh cụm sân / tiện ích (cần dịch vụ lưu ảnh), bảng giá (bước 3), gán nhân viên vào cụm sân (`/admin/staff`), toạ độ / bản đồ, giờ mở cửa khác nhau theo ngày hay ngày nghỉ lễ, xoá cứng dữ liệu, nhật ký thay đổi (audit log), chuyển hướng slug cũ sang slug mới.

## 3. Sơ đồ luồng

Luồng chính: Quản lý lưu cụm sân (thêm / sửa) và ngừng hoạt động.

```mermaid
flowchart TD
    A[Mở /admin/venues] --> B{Đã đăng nhập?}
    B -- Chưa --> B1[Chuyển tới /login, nhớ trang để quay lại]
    B -- Rồi --> C{Vai trò ADMIN?}
    C -- Không --> C1[Trang: Bạn không có quyền truy cập trang này]
    C -- Có --> D{Tải danh sách được?}
    D -- Lỗi --> D1[Báo lỗi + nút Thử lại] --> D
    D -- Được --> E{Có cụm sân?}
    E -- Không --> E1[Trạng thái rỗng + nút Thêm cụm sân]
    E -- Có --> F[Danh sách cụm sân, lọc, tìm]
    E1 --> G
    F --> G{Thao tác}
    G -- Thêm / sửa --> H[Nhập form, slug gợi ý từ tên]
    H --> I{Dữ liệu hợp lệ? BR-02..04}
    I -- Không --> I1[Báo lỗi dưới từng ô] --> H
    I -- Có --> J{Slug đã dùng? BR-03}
    J -- Có --> J1[Báo: Đường dẫn này đã được dùng] --> H
    J -- Không --> K{Máy chủ: còn quyền ADMIN?}
    K -- Không --> K1[Báo: Bạn không có quyền thực hiện thao tác này]
    K -- Có --> L[Lưu, báo thành công, cập nhật danh sách]
    G -- Ngừng hoạt động --> M[Hộp thoại xác nhận]
    M --> N{Còn đơn sắp tới? BR-09}
    N -- Có --> N1[Hiện số đơn sắp tới, đơn vẫn giữ nguyên]
    N -- Không --> O
    N1 --> O{Quản lý xác nhận?}
    O -- Huỷ --> F
    O -- Đồng ý --> P[Chuyển Ngừng hoạt động: ẩn khỏi trang công khai, chặn đặt mới BR-08]
    G -- Mở lại --> Q[Chuyển Đang hoạt động, sân con giữ trạng thái riêng]
```

Sân con và môn đi theo cùng khung: kiểm tra quyền → kiểm tra dữ liệu (BR-10, BR-11) → kiểm tra trùng tên → lưu.

## 4. Câu hỏi mở

Mỗi câu kèm đề xuất mặc định; nếu chủ dự án không trả lời, Tech Lead dùng đề xuất.

- [ ] **Q1 – Slug tự sinh hay nhập tay?** Đề xuất: tự gợi ý từ tên khi gõ tên (bỏ dấu), Quản lý sửa được trước khi lưu; nếu trùng thì báo lỗi, không tự thêm hậu tố `-2`.
- [ ] **Q2 – Có cho đổi slug sau khi tạo?** Đề xuất: cho đổi, kèm cảnh báo "Link cũ sẽ không còn dùng được"; không làm chuyển hướng slug cũ ở bản 1. (Phương án khác: khoá slug sau khi tạo để giữ SEO.)
- [ ] **Q3 – Giờ mở cửa một khung cho mọi ngày hay theo từng ngày trong tuần?** Đề xuất: một khung chung (đúng schema hiện tại `openTime` / `closeTime`); giờ cao điểm / cuối tuần đã được xử lý ở bảng giá bước 3.
- [ ] **Q4 – Có hỗ trợ giờ qua nửa đêm (ví dụ 06:00 – 02:00)?** Đề xuất: không; giờ đóng phải sau giờ mở trong cùng ngày. Cho phép giờ đóng `24:00` để biểu diễn "mở tới nửa đêm" (cần Tech Lead xác nhận cách lưu `CHAR(5)`), hoặc giới hạn tối đa `23:30` nếu muốn đơn giản.
- [ ] **Q5 – Ngừng hoạt động cụm sân / sân con (hoặc thu hẹp giờ mở cửa) khi còn đơn sắp tới?** Đề xuất: vẫn cho làm, hộp thoại cảnh báo số đơn sắp tới, đơn giữ nguyên và vẫn diễn ra; không tự huỷ, không gửi email. (Phương án khác: chặn tới khi Quản lý tự huỷ hết đơn sắp tới.)
- [ ] **Q6 – Môn có trạng thái ngừng hoạt động không?** Đề xuất: có (thêm cờ đang hoạt động cho môn); môn ngừng thì không chọn được khi tạo sân con mới và không hiện ở bộ lọc trang công khai; sân con hiện có thuộc môn đó không nhận đơn mới (BR-08). Cần thêm cột vào bảng `sports` (và `venues` cũng chưa có cột trạng thái) – việc của Tech Lead. (Phương án khác: môn không có trạng thái, chỉ thêm và đổi tên.)
- [ ] **Q7 – Có cho đổi môn của sân con đã có đơn?** Đề xuất: không (BR-11) vì bảng giá và đơn cũ gắn với môn cũ; tạo sân con mới thay thế.
- [ ] **Q8 – Mục menu admin chưa làm (Bảng giá, Đơn đặt sân, Công việc...) hiện thế nào?** Đề xuất: hiện mờ kèm nhãn "Sắp có", không bấm được; để Quản lý thấy toàn bộ khu vực admin dự kiến.
- [ ] **Q9 – Danh sách cụm sân có phân trang không?** Đề xuất: có, 20 cụm / trang ở cả API và giao diện (theo mục 6.3 `docs/plan.md`), dù dữ liệu mẫu chỉ có vài cụm.
- [ ] **Q10 – Nhân viên (STAFF) có được xem `/admin/venues` hoặc dữ liệu cụm sân không?** Đề xuất: không vào được `/admin/venues`; nhân viên chỉ thấy cụm sân mình được gán (qua `staff_venues`) ở khu vực `/staff` của bước sau. Đọc thông tin cụm sân đang hoạt động là dữ liệu công khai (bước 4).
- [ ] **Q11 – Sân con / chi tiết cụm sân hiển thị ở đâu trên `/admin/venues`?** Đề xuất: bấm một cụm mở trang hoặc panel chi tiết (`/admin/venues/[id]`) gồm form thông tin cụm và danh sách sân con; quản lý môn là một tab hoặc hộp thoại trên cùng trang `/admin/venues`. Cần xác nhận vì ảnh hưởng thiết kế Figma (màn hình chính).
- [ ] **Q12 – Có cần trường số điện thoại liên hệ của cụm sân không?** Đề xuất: chưa cần ở bước này (schema chưa có); cân nhắc khi làm trang công khai bước 4 vì JSON-LD và khách thường cần gọi sân.

## 5. Ghi chú quyết định

**2026-11-08 – Chủ dự án chốt câu hỏi QA Q-QA-01..10 (`test-cases.md`) theo đề xuất:**

| Mã | Quyết định | Chỗ đã sửa |
| --- | --- | --- |
| Q-QA-01 | Câu lỗi độ dài tên môn: "Tên môn cần từ 2 đến 50 ký tự" (cả biên dưới và biên trên) | AC-06.4 |
| Q-QA-02 | Kiểm tra "đơn nằm trong giờ mở cửa" làm ở bước 5 (Đặt sân), có mã lỗi riêng; bước này chỉ cảnh báo khi đổi giờ (TC-080..TC-088) | BR-05, `docs/roadmap.md` bước 5 |
| Q-QA-03 | Mô tả lưu nguyên văn, không lọc HTML; escape khi hiển thị (kể cả JSON-LD bước 4) | BR-02 |
| Q-QA-04 | "Số sân con đang hoạt động" chỉ đếm cờ trạng thái của sân con | AC-02.1 |
| Q-QA-05 | Số đơn sắp tới khi ngừng cụm tính cả đơn của sân con đã ngừng | AC-04.2 |
| Q-QA-06 | Cho mở lại sân con khi môn đang ngừng và thêm sân con vào cụm đang ngừng, kèm chú thích "chưa nhận đơn" | AC-05.5, AC-05.6 |
| Q-QA-07 | Chuẩn hoá NFC tên / địa chỉ / mô tả (và tên sân con, tên môn) trước khi kiểm tra và lưu | BR-02 |
| Q-QA-08 | Bản 1 không hỗ trợ tìm không dấu; theo collation của DB | BR-12 |
| Q-QA-09 | `409 HOURS_CONFLICT_BOOKINGS` giữ `details` dạng object `{ count }`; frontend phân biệt theo `code` | Thiết kế API (Tech Lead), không đổi nghiệp vụ |
| Q-QA-10 | `upcomingBookingCount` trong response lệnh ngừng không cần chính xác tuyệt đối khi chạy song song; con số đúng lấy khi tải lại chi tiết cụm | BR-09 (ghi chú) |
