# Yêu cầu: Nhập sân con và bảng giá từ Excel

- **Slug:** `excel-import` · **Trạng thái:** Đã duyệt 2026-12-06 (Q1–Q11 theo đề xuất); cập nhật 2026-12-08 theo câu hỏi QA (QA-1..QA-14, mục 5) · **Màn hình:** màn "Nhập từ Excel" (xem trước) – đường dẫn đề xuất `/admin/import?venueId=<id>`, mở từ nút "Nhập từ Excel" trên `/admin/pricing` và trang chi tiết cụm ở `/admin/venues` **[Đề xuất Q2]**
- **Nguồn:** roadmap bước 21. Mục ghi **[Đề xuất Qn]** chờ chủ dự án quyết ở mục 4; nếu không trả lời, Tech Lead dùng đề xuất.
- **Liên quan (phải khớp, không định nghĩa lại):** venues BR-02 (chuẩn hoá NFC), BR-07 (không xoá), BR-08 (sân con nhận đơn), BR-11 (tên sân con 1–50 ký tự, duy nhất trong cụm không phân biệt hoa thường; đổi môn chỉ khi chưa có đơn chưa huỷ), AC-05.4 (môn đang ngừng); pricing BR-02..BR-05 (ngày 0–6 giờ VN, khung `HH:mm` mốc 30 phút trong giờ mở cửa, không chồng `[start, end)`, giá 10.000–10.000.000 ₫ bội số 1.000 ₫), BR-08 (đơn đã tạo giữ giá), BR-09 (cảnh báo thiếu giá), BR-10 (khung ngoài giờ mở cửa), BR-11 (sửa giá sân / cụm ngừng hoạt động), BR-13 (thay thế toàn bộ, tất cả hoặc không); ADR-0004 (`24:00`), ADR-0005 (khoá dòng `courts` id tăng dần rồi `venues` `FOR SHARE`, xoá `price_rules` theo khoá chính, giữ khoá < 2,5 giây); ADR-0019 (exceljs – **điều kiện xem lại (3)**: dùng exceljs để **đọc** file tải lên phải đánh giá lại trước khi code, BR-10); people BR-12 + H-1 (định nghĩa tài khoản demo, `DEMO_ACCOUNT_READONLY`); excel-export BR-05, BR-06 (định dạng ô, chống công thức độc khi ghi file mẫu). Tiền `Decimal(12,0)` VND, không qua `Float`.
- Ví dụ: cụm **"CLB Pickleball Sao Mai"** (slug `clb-pickleball-sao-mai`, mở `06:00 – 23:00`), đang có "Sân 1", "Sân 2" (Pickleball); "bây giờ" là **05/12/2026 10:00 giờ VN**.

"File" = một tệp `.xlsx` theo mẫu, gồm 3 sheet: **Hướng dẫn** (bỏ qua khi đọc), **Sân con**, **Bảng giá** (BR-03). "Dòng" = số dòng như Excel hiển thị (dòng tiêu đề là 1, dòng dữ liệu đầu là 2). "Nhập" = một lần xác nhận ghi cho **một cụm sân** **[Đề xuất Q1]**.

## 1. User story và tiêu chí chấp nhận

### US-01: Tải file mẫu của một cụm sân
**Là** Quản lý, **tôi muốn** tải file mẫu đã điền sẵn sân con và bảng giá hiện tại của cụm **để** sửa trên Excel rồi nhập lại, không phải gõ từ đầu.

- **AC-01.1** Given đang ở màn "Nhập từ Excel" của "CLB Pickleball Sao Mai" When bấm "Tải file mẫu" Then tải về `mau-nhap_clb-pickleball-sao-mai.xlsx` gồm 3 sheet theo BR-03; sheet "Sân con" có "Sân 1", "Sân 2" kèm môn; sheet "Bảng giá" có mọi khung giá hiện tại của 2 sân, sắp theo sân → Thứ 2..Chủ nhật → giờ bắt đầu **[Đề xuất Q6]**.
- **AC-01.2** Cột "Môn", "Thứ", "Sân con" có danh sách chọn (data validation) lấy từ môn đang hoạt động, `Thứ 2`..`Chủ nhật`, tên sân con của cụm; cột giá là ô số định dạng `#,##0 "₫"`; "Bắt đầu" / "Kết thúc" là ô chữ `HH:mm` (để ghi được `24:00`). Sheet "Hướng dẫn" ghi quy tắc BR-04..BR-07 bằng tiếng Việt, gồm câu "Xoá hết dòng của một sân con trong sheet Bảng giá = **giữ nguyên** bảng giá của sân đó, không phải xoá".
- **AC-01.3** (chống công thức độc) Tên sân con / môn / cụm bắt đầu bằng `=`, `+`, `-`, `@` hiện nguyên văn khi mở file mẫu, không thành công thức (cùng cách excel-export BR-06).
- **AC-01.4** (cụm chưa có sân con) Then file mẫu có tiêu đề cột và **1 dòng ví dụ** ở cả 2 sheet: tên sân là `Sân ví dụ – xoá dòng này` (theo design), cạnh dòng có ô / chú thích "Dòng ví dụ – xoá trước khi nhập"; dòng ví dụ còn nguyên khi nhập thì báo lỗi dòng (BR-05) **[QA-13]**.
- **AC-01.5** (lỗi) Cụm không tồn tại → "Không tìm thấy cụm sân"; lỗi mạng / 500 → "Không tải được file mẫu, vui lòng thử lại" kèm "Thử lại".

### US-02: Tải file lên và xem trước thay đổi
**Là** Quản lý, **tôi muốn** tải file lên và xem trước hệ thống sẽ thêm / thay gì **để** chắc chắn trước khi ghi vào dữ liệu thật.

- **AC-02.1** Given file hợp lệ: sheet "Sân con" thêm "Sân 3" (Pickleball); sheet "Bảng giá" có 7 ngày × 2 khung cho "Sân 1" và "Sân 3", không có dòng nào của "Sân 2" When chọn file (nút "Chọn file" hoặc kéo thả) Then **chưa ghi gì** vào DB; màn xem trước hiện tóm tắt "Thêm 1 sân con · Thay bảng giá của 2 sân con (28 khung giá) · 1 sân con giữ nguyên"; danh sách theo sân con: "Sân 1 – thay 21 khung bằng 14 khung", "Sân 3 – mới, 14 khung", "Sân 2 – không đổi"; nút "Xác nhận nhập" bật (BR-08). Số "Thay bảng giá của N sân con" = sân cũ bị thay **cộng** sân mới có ≥ 1 khung (ở đây 2); "N sân con giữ nguyên" = sân cũ không đổi (1); sân mới không có khung nào chỉ tính trong "Thêm N sân con" **[QA-2]**.
- **AC-02.2** (cảnh báo, không chặn) Xem trước hiện cảnh báo vàng nhưng vẫn cho xác nhận khi: một ngày của sân trong file còn khoảng chưa có giá trong giờ mở cửa ("Sân 3 – Chủ nhật: Chưa có giá 21:00 – 23:00", pricing BR-09); một ngày đang có khung sẽ thành **không còn khung nào** ("Sân 1 – Thứ 7: sẽ không còn khung giá nào"); sân con / cụm đang ngừng hoạt động ("Sân đang ngừng nhận đơn", pricing BR-11); sân có đơn sắp tới ("Sân 1 có 5 đơn sắp tới, giữ nguyên giá đã đặt", pricing BR-08); sân con **mới** không có dòng giá nào → **một** cảnh báo gộp "Sân 3 – chưa có bảng giá" (không tách 7 cảnh báo theo ngày) **[QA-3]**.
- **AC-02.3** (lỗi cấp file – BR-02) Không phải `.xlsx` thật (`.xls`, `.xlsm`, `.csv`, file đổi đuôi, zip OOXML khác như `.docx` / `.pptx` đổi đuôi) → "Chỉ nhận file .xlsx theo mẫu" **[QA-4]**; lớn hơn **1 MB**, quá **20 MB** giải nén hoặc quá **10** sheet → "File quá lớn (tối đa 1 MB)" (giữ một câu cho cả 3 trường hợp) **[QA-7]**; thiếu sheet "Sân con" và "Bảng giá", hoặc dòng tiêu đề khác mẫu → "File không đúng mẫu, vui lòng tải file mẫu mới"; quá **50** dòng sân con hoặc **2.000** dòng bảng giá → "File có quá nhiều dòng (tối đa 50 sân con, 2.000 khung giá)"; cả 2 sheet không có dòng dữ liệu → "File không có dữ liệu để nhập"; file hỏng / có mật khẩu → "Không đọc được file, vui lòng lưu lại bằng Excel rồi thử lại". Không có bảng xem trước.
- **AC-02.4** (đang xử lý) Trong lúc đọc file: vùng tải lên hiện "Đang đọc file…", `aria-busy="true"`, **không chọn file khác được** (nút / input chọn file bị khoá; không có chuyện huỷ request đang đọc để đọc file khác). Chỉ huỷ request cũ khi **đã có** xem trước rồi chọn file mới (bản xem trước cũ bị bỏ) hoặc khi rời trang **[QA-1]**.
- **AC-02.5** (375px) Xem trước hiện dạng thẻ theo sân con, không cuộn ngang cả trang; bộ lọc "Tất cả / Chỉ dòng lỗi / Chỉ cảnh báo"; nút "Xác nhận nhập" và "Chọn file khác" cố định cuối màn, vùng bấm ≥ 44px; vùng kéo thả có nút "Chọn file" có `label` (dùng được bằng bàn phím).

### US-03: Báo lỗi từng dòng để sửa trong Excel
**Là** Quản lý, **tôi muốn** thấy **mọi** dòng lỗi kèm sheet, số dòng, cột và lý do **để** sửa một lần trong Excel rồi tải lại.

- **AC-03.1** Given file có lỗi When xem trước Then hiện "Có 4 dòng lỗi, chưa nhập được. Sửa trong Excel rồi tải lại file"; nút "Xác nhận nhập" **bị khoá**; mỗi lỗi ghi dạng "Bảng giá · Dòng 12 · Giá mỗi giờ: Giá từ 10.000 ₫ đến 10.000.000 ₫ mỗi giờ, là bội số của 1.000 ₫". Báo **tất cả** dòng lỗi (không dừng ở lỗi đầu), một dòng có nhiều lỗi thì liệt kê đủ (BR-05).
- **AC-03.2** (dữ liệu sai – dùng đúng câu của pricing AC-02.6 / venues AC-05.x) `17:15` → "Giờ phải là mốc 00 hoặc 30 phút" (cũng dùng câu này cho ô giờ kiểu số không quy về phút nguyên hoặc có phần ngày như `0.7500001`, `45000.5` **[QA-5]**); kết thúc ≤ bắt đầu hoặc `00:00` → "Giờ kết thúc phải sau giờ bắt đầu"; ô giá trống → "Vui lòng nhập giá"; giá `0`, `5000`, `300500`, `300000,5` → câu giới hạn giá; ô số lưu dạng khoa học (`3E5` = 300.000) hợp lệ rồi kiểm khoảng và bội số 1.000 như mọi giá **[QA-6]**; giá là ô chữ `"300.000"` → "Giá phải là ô số" **[Đề xuất Q8]**; "Thứ" ngoài danh sách → "Thứ phải là Thứ 2 … Thứ 7 hoặc Chủ nhật"; tên sân con trống / quá 50 ký tự → "Vui lòng nhập tên sân con" / "Tên sân con tối đa 50 ký tự"; ô "Môn" trống (sân con mới) → "Vui lòng chọn môn" **[QA-11]**; môn không có → "Không tìm thấy môn 'Tenis'"; môn đang ngừng (với sân con mới) → "Môn này đang ngừng hoạt động".
- **AC-03.3** (ngoài giờ mở cửa) Dòng `05:00 – 07:00` hoặc `22:00 – 24:00` của cụm mở `06:00 – 23:00` → "Khung giờ phải nằm trong giờ mở cửa 06:00 – 23:00". Áp cả cho khung đang có sẵn trong DB được xuất ra file mẫu (pricing BR-10: lưu lại ngày đó thì phải hợp lệ) (BR-06).
- **AC-03.4** (trùng / chồng **trong file**) Hai dòng cùng sân + cùng thứ `06:00 – 17:00` (dòng 5) và `16:00 – 20:00` (dòng 9) → cả hai dòng báo "Khung giờ bị chồng với dòng 9" / "… với dòng 5" (khác pricing AC-02.4: báo đủ mọi cặp); hai dòng "Sân 3" và "sân 3 " ở sheet "Sân con" → cả hai báo "Tên sân con bị trùng với dòng 4" (so sánh sau NFC, cắt khoảng trắng, không phân biệt hoa thường). Khung kề nhau (`06:00 – 17:00`, `17:00 – 23:00`) hợp lệ.
- **AC-03.5** (trùng / lệch **với DB**) Sheet "Bảng giá" ghi sân "Sân 9" không có trong cụm và không có trong sheet "Sân con" → "Không tìm thấy sân con 'Sân 9' trong cụm hoặc trong sheet Sân con"; sheet "Sân con" ghi "Sân 1" với môn "Cầu lông" trong khi DB là Pickleball → "Sân con đã có với môn Pickleball; đổi môn ở trang Cụm sân" (BR-04).
- **AC-03.6** (công thức) Ô có công thức (`=200000*1.5`) xử lý theo BR-02 **[Đề xuất Q7]**: dùng giá trị kết quả đã lưu trong file (không tính lại); ô công thức không có giá trị lưu sẵn → "Ô chứa công thức chưa có kết quả, vui lòng dán dạng giá trị (Paste Values)".

### US-04: Xác nhận nhập – tất cả hoặc không
**Là** Quản lý, **tôi muốn** bấm "Xác nhận nhập" một lần là ghi đủ mọi thay đổi, hoặc không ghi gì nếu có lỗi **để** không bao giờ có bảng giá dở dang.

- **AC-04.1** Given xem trước AC-02.1 không lỗi When bấm "Xác nhận nhập" và đồng ý ở hộp thoại "Thêm 1 sân con và thay bảng giá của 2 sân con? Đơn đã đặt giữ nguyên giá." Then trong **một transaction**: tạo "Sân 3" (Đang hoạt động, Pickleball), thay toàn bộ bảng giá 7 ngày của "Sân 1" và "Sân 3"; "Sân 2" không đổi; hiện "Đã nhập: 1 sân con mới, bảng giá của 2 sân con"; liên kết "Xem bảng giá" tới `/admin/pricing` (BR-07, BR-09). Câu hộp thoại ghép theo phần có thật: chỉ thêm → "Thêm 1 sân con? Đơn đã đặt giữ nguyên giá."; chỉ thay → "Thay bảng giá của 1 sân con? Đơn đã đặt giữ nguyên giá."; câu phụ liệt kê tên sân bị thay và "X không đổi" (bỏ vế "không đổi" khi không có sân nào không đổi) **[QA-14]**.
- **AC-04.2** Sau khi nhập, giá mới áp cho đơn đặt **sau đó**; đơn đã có giữ `totalPrice` (pricing BR-08). Trang công khai `/venues/clb-pickleball-sao-mai` và lưới giờ cập nhật giống như khi sửa giá ở `/admin/pricing`.
- **AC-04.3** (dữ liệu đổi sau khi xem trước) Given xem trước lúc 10:00; lúc 10:02 Quản lý khác thêm "Sân 3" ở `/admin/venues` (hoặc đổi giờ mở cửa thành `07:00 – 22:00`) When bấm "Xác nhận nhập" lúc 10:03 Then **không ghi gì**, báo "Dữ liệu đã thay đổi từ lúc xem trước, vui lòng tải lại file để xem trước lần nữa" (máy chủ kiểm lại toàn bộ trong transaction, BR-08).
- **AC-04.4** (lỗi giữa chừng) Lỗi DB / hết thời gian chờ khoá khi đang ghi → không có sân con hay khung giá nào được tạo / xoá (rollback), báo "Máy chủ đang bận, vui lòng thử lại" (503 `SERVER_BUSY`, ADR-0005) hoặc "Không nhập được, vui lòng thử lại".
- **AC-04.5** (bấm nhiều lần / hết hạn) Bấm "Xác nhận nhập" 2 lần → nút khoá khi đang ghi, chỉ ghi 1 lần; xác nhận lại cùng bản xem trước đã nhập xong → không ghi lần 2. Bản xem trước quá **30 phút** → "Bản xem trước đã hết hạn, vui lòng tải lại file" **[Đề xuất Q9]**; hết hạn khi `now ≥ expiresAt` (đúng 30:00 là đã hết, 29:59 còn dùng được) **[QA-12]**.
- **AC-04.6** (đặt sân song song) Given khách đang đặt "Sân 1" đúng lúc nhập Then hai việc xếp hàng theo khoá dòng sân (ADR-0001, ADR-0005): đơn tạo trước khi nhập commit giữ giá cũ, sau thì giá mới; không lỗi 500, không deadlock.

### US-05: Chỉ Quản lý được nhập, an toàn với file lạ và tài khoản demo
**Là** Quản lý, **tôi muốn** chức năng nhập chỉ mình dùng được và không thể bị lợi dụng bằng file độc hay tài khoản demo **để** dữ liệu sân của mọi người xem không bị phá.

- **AC-05.1** (không có quyền) Chưa đăng nhập mở màn nhập → `/login` rồi quay lại đúng URL; Khách hàng / Nhân viên → "Bạn không có quyền truy cập trang này"; gọi thẳng API tải mẫu / xem trước / xác nhận → 401 / 403 "Bạn không có quyền thực hiện thao tác này", không đọc file, dữ liệu không đổi (BR-01).
- **AC-05.2** (tài khoản demo) Given Quản lý demo (people BR-12, H-1) Then **được** tải file mẫu và xem trước; bấm "Xác nhận nhập" → 403 `DEMO_ACCOUNT_READONLY` "Tài khoản demo chỉ xem trước được, không nhập dữ liệu"; nút "Xác nhận nhập" vẫn hiện kèm chú thích "Bản demo: chỉ xem trước" **[Đề xuất Q4]**. Nút trông mờ (`aria-disabled="true"`, không dùng `disabled`) nhưng **vẫn bấm được**: mở hộp thoại, xác nhận → toast câu 403 của máy chủ; chú thích gắn bằng `aria-describedby` **[QA-9]**. E2E chạy với `DEMO_READONLY_EMAILS` rỗng; nhánh demo thật kiểm bằng test tích hợp, E2E chỉ mô phỏng phản hồi 403 **[QA-10]**.
- **AC-05.3** (file độc) File zip bomb (giải nén > **20 MB**), quá **10** sheet, có macro, có liên kết ngoài, ô chứa chuỗi rất dài (> 1.000 ký tự) → bị từ chối với câu lỗi cấp file của AC-02.3 hoặc lỗi dòng; máy chủ không treo, API khác vẫn trả bình thường; không ghi file tải lên ra đĩa lâu dài (BR-02, BR-10).
- **AC-05.4** (quá nhiều lần) Quá **20** lần tải lên / xác nhận trong 15 phút / tài khoản → "Bạn thao tác quá nhanh, vui lòng thử lại sau 15 phút" (BR-10).
- **AC-05.5** (log) Mỗi lần xem trước / xác nhận log một dòng: id người dùng, `venueId`, kích thước file, số dòng, số lỗi, số sân con thêm / số sân thay giá, ms, kết quả; **không** log nội dung ô, tên file gốc (BR-10).

## 2. Quy tắc nghiệp vụ

| Mã | Quy tắc |
| --- | --- |
| BR-01 | **Quyền:** tải mẫu, xem trước, xác nhận đều `requireAuth` + `requireRole(ADMIN)`, kiểm vai trò **trước** khi nhận / đọc file và trước `validate`. Mỗi lần nhập gắn với **một cụm** (`venueId` bắt buộc, cụm phải tồn tại; cụm đang ngừng vẫn nhập được – pricing BR-11) **[Đề xuất Q1]**. Trang không lập chỉ mục (nằm dưới `/admin`). |
| BR-02 | **File:** chỉ `.xlsx` – kiểm bằng nội dung (là zip OOXML có `xl/workbook.xml`), không chỉ đuôi / MIME; từ chối `.xls`, `.xlsm` / có `vbaProject.bin`, `.csv`, file có mật khẩu. Tối đa **1 MB** tải lên, **20 MB** sau giải nén, **10** sheet; chỉ đọc sheet "Sân con" và "Bảng giá" (theo tên, đúng chính tả mẫu), bỏ qua sheet khác. Dòng tiêu đề phải đúng mẫu (BR-03), thứ tự cột cố định. Tối đa **50** dòng sân con, **2.000** dòng bảng giá (không tính dòng trống). **Không bao giờ tính / thực thi công thức**; ô công thức dùng giá trị kết quả đã lưu trong file, không có thì lỗi dòng **[Đề xuất Q7]**. Bỏ qua định dạng, chú thích, ảnh, liên kết; dòng ẩn vẫn đọc; dòng trống hoàn toàn bị bỏ qua. File chỉ xử lý trong bộ nhớ, không lưu lại. |
| BR-03 | **Mẫu file:** sheet **Sân con** cột `Tên sân con \| Môn`; sheet **Bảng giá** cột `Sân con \| Thứ \| Bắt đầu \| Kết thúc \| Giá mỗi giờ (₫)`; sheet **Hướng dẫn** (chỉ để đọc). Tên file `mau-nhap_<slug cụm>.xlsx`. Mặc định điền sẵn dữ liệu hiện tại của cụm (mọi sân con kể cả đang ngừng, mọi khung giá) **[Đề xuất Q6]**. File mẫu sinh bằng cùng cách ghi an toàn của excel-export (ô chữ cho dữ liệu người nhập, không công thức). |
| BR-04 | **Sân con – chỉ thêm mới, không sửa, không xoá:** khoá so khớp = `venueId` + tên (NFC, cắt khoảng trắng hai đầu, không phân biệt hoa thường – venues BR-11). Tên chưa có → **thêm** sân con, trạng thái "Đang hoạt động", môn phải tồn tại và đang hoạt động (so tên môn không phân biệt hoa thường). Tên đã có cùng môn → "không đổi". Tên đã có khác môn → **lỗi dòng** (đổi môn chỉ làm ở `/admin/venues`, theo venues BR-11). Không đổi tên, không ngừng / mở lại, không xoá sân con qua file (venues BR-07); sân con có trong DB mà không có trong file → giữ nguyên **[Đề xuất Q3]**. Không tạo môn mới. |
| BR-05 | **Bảng giá – kiểm từng dòng:** "Sân con" phải là sân của cụm trong DB hoặc sân mới ở sheet "Sân con" cùng file; "Thứ" ∈ `Thứ 2`..`Thứ 7`, `Chủ nhật` (lưu 1..6, 0 – pricing BR-02); "Bắt đầu" / "Kết thúc" nhận ô chữ `HH:mm` hoặc ô giờ Excel, chuẩn hoá về `HH:mm`, theo pricing BR-03 (mốc 00 / 30, `00:00`–`23:30` / `00:30`–`24:00`, kết thúc sau bắt đầu); ô giờ kiểu số không quy về mốc phút nguyên / có phần ngày → lỗi mốc 30 phút **[QA-5]**; "Giá mỗi giờ" là ô số nguyên theo pricing BR-05, đọc thành `Decimal` không qua `Float` (nhận cả dạng khoa học `3E5`) **[Đề xuất Q8, QA-6]**; sân con mới thiếu "Môn" → "Vui lòng chọn môn" **[QA-11]**. Báo **mọi** lỗi của **mọi** dòng (giới hạn hiển thị 500 lỗi đầu kèm "và N lỗi khác", N = số **lỗi** không hiển thị; câu "Có N dòng lỗi" đếm theo **dòng** **[QA-8]**), mỗi lỗi có sheet, số dòng Excel, tên cột, câu tiếng Việt cùng câu với pricing / venues. Dòng ví dụ của file mẫu (AC-01.4) còn nguyên → "Dòng ví dụ, vui lòng xoá trước khi nhập". |
| BR-06 | **Bảng giá – kiểm theo sân + ngày:** các khung của cùng sân + cùng thứ **trong file** không chồng nhau theo `overlaps` (`[start, end)`, kề nhau hợp lệ), tối đa 48 khung / ngày; mọi khung nằm trong giờ mở cửa **hiện tại** của cụm (`openTime ≤ start`, `end ≤ closeTime`) – áp cả khung chép lại từ DB đang "Ngoài giờ mở cửa" (pricing BR-10). Chồng nhau → báo **cả hai** dòng, nêu số dòng còn lại. Khoảng trống trong giờ mở cửa chỉ cảnh báo (pricing BR-06, BR-09). |
| BR-07 | **Cách ghi bảng giá – thay thế toàn bộ theo sân:** mỗi sân con có **ít nhất 1 dòng** trong sheet "Bảng giá" bị thay **cả 7 ngày** bằng đúng các dòng trong file (ngày không có dòng nào của sân đó → sân đó không còn giá ngày ấy, có cảnh báo AC-02.2); sân không có dòng nào → giữ nguyên bảng giá (giống pricing BR-13 sao chép sang sân khác) **[Đề xuất Q3]**. Đơn đã tạo giữ giá (pricing BR-08). |
| BR-08 | **Hai bước, tất cả hoặc không:** (1) **Xem trước** – đọc file, kiểm BR-02..BR-06 với DB lúc đó, trả tóm tắt + lỗi + cảnh báo, **không ghi**. (2) **Xác nhận** – chỉ được khi xem trước không có lỗi; máy chủ ghi đúng nội dung đã xem trước (không nhận lại dữ liệu đã sửa từ trình duyệt), trong **một transaction**: khoá dòng `courts` của cụm theo id tăng dần rồi `venues` `FOR SHARE` (ADR-0005), **kiểm lại toàn bộ** BR-04..BR-06 với dữ liệu sau khoá; khác với lúc xem trước (sân đã có tên đó, giờ mở cửa / môn đổi, sân bị đổi môn…) → 409 "Dữ liệu đã thay đổi…", không ghi gì. Rồi tạo sân con mới, xoá `price_rules` của các sân bị thay theo khoá chính, chèn khung mới. Giữ khoá < 2,5 giây với file lớn nhất (50 sân, 2.000 khung). Mỗi bản xem trước chỉ xác nhận được **1 lần**, hết hạn sau **30 phút** (hết khi `now ≥ expiresAt`) **[Đề xuất Q9, QA-12]**. |
| BR-09 | **Kết quả:** thành công → hiện số sân con thêm, số sân thay giá, số khung; tác động phụ giống hệt sửa tay (làm mới trang công khai / lưới giờ như `/admin/pricing` và `/admin/venues` đang làm). **Không** lưu lịch sử nhập trong DB, không lưu file **[Đề xuất Q5]**. |
| BR-10 | **Giới hạn và an toàn:** rate limit riêng **20 lần / 15 phút / tài khoản** cho tải lên + xác nhận (áp sau kiểm vai trò), vẫn tính chung mức 300 / 15 phút / IP; tối đa **1** lần đọc file đang chạy / tài khoản; thời gian đọc + kiểm một file tối đa **10 giây**. **Tài khoản demo** (`isDemoAccount`, people BR-12 + H-1): tải mẫu và xem trước được, xác nhận → 403 `DEMO_ACCOUNT_READONLY` (đặt guard trước limiter / validate như `demoGuard`) **[Đề xuất Q4]**. Trước khi code, Tech Lead đánh giá lại thư viện đọc xlsx theo ADR-0019 điều kiện (3) (`npm audit`, đường giải nén là dữ liệu ngoài) và ghi kết luận vào ADR. Log theo AC-05.5, không có nội dung ô. |
| BR-11 | **Giao diện:** 375px trước; vùng tải lên có nút "Chọn file" (input có `label`, `accept=".xlsx"`) và kéo thả; xem trước có đủ trạng thái đang đọc / lỗi cấp file (kèm "Chọn file khác") / không có thay đổi ("File không có thay đổi nào so với dữ liệu hiện tại" – nút xác nhận khoá) / có dữ liệu; tiền `300.000 ₫`, giờ `HH:mm` 24h, `24:00` hiện đúng; lỗi tiếng Việt theo `error.code`, không hiện mã HTTP. Rời trang khi đã có xem trước chưa xác nhận → hỏi "Bạn chưa xác nhận nhập. Bỏ bản xem trước?". Không thêm bài hướng dẫn Rái Cá ở bước này **[Đề xuất Q10]**. |

Thông báo theo mã lỗi (mã do Tech Lead chốt; cột trái chỉ để đối chiếu):

| Tình huống | Thông báo |
| --- | --- |
| Không phải `.xlsx` (kể cả zip OOXML `.docx` / `.pptx` – QA-4) / có macro / có mật khẩu / hỏng | Chỉ nhận file .xlsx theo mẫu · Không đọc được file, vui lòng lưu lại bằng Excel rồi thử lại |
| Quá 1 MB / quá 20 MB giải nén / quá 10 sheet (cùng một câu – QA-7) | File quá lớn (tối đa 1 MB) |
| Sai mẫu (thiếu sheet, sai tiêu đề) | File không đúng mẫu, vui lòng tải file mẫu mới |
| Quá số dòng | File có quá nhiều dòng (tối đa 50 sân con, 2.000 khung giá) |
| Không có dòng dữ liệu | File không có dữ liệu để nhập |
| Có dòng lỗi | Có N dòng lỗi, chưa nhập được. Sửa trong Excel rồi tải lại file (N theo dòng; quá 500 lỗi thì thêm "và N lỗi khác", N theo lỗi – QA-8) |
| Sân con mới thiếu môn (lỗi dòng) | Vui lòng chọn môn |
| Sân con mới không có dòng giá (cảnh báo) | Sân 3 – chưa có bảng giá |
| Dữ liệu đổi sau xem trước | Dữ liệu đã thay đổi từ lúc xem trước, vui lòng tải lại file để xem trước lần nữa |
| Bản xem trước hết hạn / đã dùng | Bản xem trước đã hết hạn, vui lòng tải lại file |
| Cụm không tồn tại | Không tìm thấy cụm sân |
| 403 không phải Quản lý | Bạn không có quyền thực hiện thao tác này |
| 403 `DEMO_ACCOUNT_READONLY` | Tài khoản demo chỉ xem trước được, không nhập dữ liệu |
| 429 | Bạn thao tác quá nhanh, vui lòng thử lại sau 15 phút |
| 503 `SERVER_BUSY` | Máy chủ đang bận, vui lòng thử lại |
| Lỗi mạng / 500 | Không nhập được, vui lòng thử lại |

**Ngoài phạm vi:** nhập cụm sân, môn, đơn đặt, khách / nhân viên, công việc; nhập CSV / `.xls` / Google Sheets; sửa / đổi tên / đổi môn / ngừng / xoá sân con qua file; xoá toàn bộ giá của một sân qua file; nhập nhiều cụm trong một file; tính công thức; lưu lịch sử / hoàn tác lần nhập; nhập chạy nền hoặc hẹn giờ; sửa dữ liệu trực tiếp trên bảng xem trước.

## 3. Sơ đồ luồng

```mermaid
flowchart TD
    A[Quản lý mở màn Nhập từ Excel của một cụm] --> B{Đã đăng nhập, vai trò ADMIN?}
    B -- Chưa đăng nhập --> B1[Chuyển tới /login rồi quay lại]
    B -- Không phải ADMIN --> B2[403 Bạn không có quyền]
    B -- Có --> C[Tải file mẫu điền sẵn dữ liệu hiện tại]
    C --> D[Sửa trên Excel, chọn file tải lên]
    D --> E{Rate limit 20 / 15 phút?}
    E -- Vượt --> E1[429 Bạn thao tác quá nhanh]
    E -- Được --> F{File .xlsx thật, ≤ 1 MB, ≤ 20 MB giải nén,<br/>đúng mẫu, ≤ 50 / 2.000 dòng?}
    F -- Không --> F1[Lỗi cấp file, chọn file khác]
    F -- Có --> G[Kiểm từng dòng: Zod, môn, sân con,<br/>giờ mở cửa, chồng khung trong file]
    G --> H{Có dòng lỗi?}
    H -- Có --> H1[Danh sách mọi dòng lỗi, khoá Xác nhận] --> D
    H -- Không --> I[Xem trước: thêm / thay / không đổi + cảnh báo]
    I --> J{Bấm Xác nhận nhập}
    J --> K{Tài khoản demo?}
    K -- Có --> K1[403 Tài khoản demo chỉ xem trước được]
    K -- Không --> L{Bản xem trước còn hạn, chưa dùng?}
    L -- Không --> L1[Báo hết hạn, tải lại file] --> D
    L -- Có --> M[Transaction: khoá courts id tăng dần,<br/>venues FOR SHARE, kiểm lại toàn bộ]
    M --> N{Dữ liệu còn khớp xem trước?}
    N -- Không --> N1[409 Dữ liệu đã thay đổi, không ghi gì] --> D
    N -- Có --> O{Ghi thành công?}
    O -- Lỗi / chờ khoá quá lâu --> O1[Rollback, báo Máy chủ đang bận / thử lại]
    O -- Có --> P[Commit: thêm sân con, thay bảng giá 7 ngày<br/>báo Đã nhập, log không có nội dung ô]
```

## 4. Câu hỏi mở

Mỗi câu kèm đề xuất; nếu chủ dự án không trả lời, Tech Lead dùng đề xuất.

- [ ] **Q1 – Phạm vi một lần nhập:** đề xuất **một cụm sân / file** (chọn cụm trước khi tải mẫu): khoá theo `venueId` + tên sân con rõ ràng, giờ mở cửa chỉ một khung, khoá ít dòng. Phương án khác: một file nhiều cụm (thêm cột "Cụm sân" theo slug) – tiện cho chuỗi nhiều cụm nhưng file mẫu, kiểm lỗi và khoá phức tạp hơn.
- [ ] **Q2 – Màn hình đặt ở đâu:** đề xuất route riêng `/admin/import?venueId=` (màn xem trước là màn chính của bước, cần chỗ rộng trên 375px), mở từ nút "Nhập từ Excel" ở `/admin/pricing` và chi tiết cụm `/admin/venues`. Phương án gọn: hộp thoại toàn màn trên `/admin/pricing`. Có thêm mục menu admin không? Đề xuất: không.
- [ ] **Q3 – Chế độ ghi:** đề xuất **sân con chỉ thêm mới** (có rồi thì bỏ qua / lỗi nếu khác môn, không sửa, không xoá) và **bảng giá thay thế toàn bộ 7 ngày cho mỗi sân có trong file**, sân không có dòng thì giữ nguyên. Phương án khác: (a) thay theo **ngày** có trong file (ngày không có dòng giữ nguyên – an toàn hơn nhưng không xoá được giá một ngày bằng file); (b) chỉ thêm khung mới, báo lỗi nếu chồng khung đang có trong DB (dễ hiểu nhưng không sửa được giá); (c) thay thế toàn bộ bảng giá **của cả cụm** (sân không có dòng bị xoá hết giá – nguy hiểm). Chọn cách nào?
- [ ] **Q4 – Tài khoản Quản lý demo:** đề xuất **được tải mẫu và xem trước, không được xác nhận** (403 `DEMO_ACCOUNT_READONLY`), vì một file có thể thay hết giá cả cụm của bản demo dùng chung. Lưu ý: hiện `/admin/pricing` và `/admin/venues` **chưa chặn** Quản lý demo sửa từng khung / thêm sân con, nên quy tắc này chặt hơn sửa tay. Phương án khác: cho demo nhập đủ (nhất quán với sửa tay) hoặc chỉ cho nhập vào cụm seed. Có muốn đồng thời chặn ghi bảng giá / sân con của demo ở bước này không (đề xuất: không, để một bước / bugfix riêng)?
- [ ] **Q5 – Lịch sử nhập:** đề xuất **không lưu** (không bảng mới, không lưu file), chỉ log một dòng theo AC-05.5; bảng giá đã không có audit log (pricing Q11). Phương án khác: bảng `import_logs` (ai, lúc nào, cụm, số dòng, kết quả) + trang xem lịch sử – thêm migration và màn hình.
- [ ] **Q6 – File mẫu có sẵn dữ liệu hiện tại không:** đề xuất **có** (tải về – sửa – nhập lại; hợp với chế độ thay thế Q3) và cụm chưa có sân con thì có 1 dòng ví dụ. Có cần thêm nút "Tải file mẫu trống" không (đề xuất: không)? Lưu ý hệ quả: khung đang "Ngoài giờ mở cửa" trong DB sẽ xuất ra file và báo lỗi khi nhập lại sân đó (AC-03.3) – Quản lý phải sửa / xoá dòng đó.
- [ ] **Q7 – "Bỏ qua công thức" nghĩa là gì:** đề xuất **không bao giờ tính công thức**, dùng giá trị kết quả Excel đã lưu trong file; ô công thức không có kết quả lưu sẵn (file do công cụ khác tạo) → lỗi dòng. Phương án chặt hơn: mọi ô có công thức đều là lỗi ("dán dạng giá trị") – an toàn, dễ giải thích, nhưng phiền khi Quản lý tính giá bằng công thức (`=200000*1,5`).
- [ ] **Q8 – Giá nhập dạng chữ:** đề xuất **chỉ nhận ô số** (khớp pricing Q-QA-03 "không tự đổi chuỗi sang số"); ô chữ `"300.000"` → lỗi "Giá phải là ô số". Phương án dễ dùng hơn: chấp nhận chữ chỉ gồm chữ số, dấu chấm / khoảng trắng ngăn nghìn và "₫" rồi đổi sang số. Chọn cách nào?
- [ ] **Q9 – Giới hạn:** đề xuất file ≤ **1 MB** (2.000 dòng chỉ khoảng 60 KB), ≤ **20 MB** giải nén, ≤ **10** sheet, ≤ **50** sân con và ≤ **2.000** khung giá / file (6 sân × 7 ngày × 48 khung tối đa ≈ 2.016), rate limit **20 lần / 15 phút / tài khoản**, bản xem trước hết hạn sau **30 phút** và chỉ xác nhận 1 lần. Có cần nới cho cụm nhiều sân hơn không?
- [ ] **Q10 – Bài hướng dẫn Rái Cá (ADR-0018):** đề xuất **không** thêm bài ở bước này (sheet "Hướng dẫn" trong file mẫu và chữ trên màn xem trước đã đủ; thêm bài phải cập nhật hằng số test guided-tours như excel-export BR-10). Nếu muốn: 1 bài 4 bước trên màn nhập (tải mẫu → chọn file → đọc lỗi → nút xác nhận "chỉ xem").
- [ ] **Q11 – File có lỗi thì có cho "nhập phần đúng" không:** đề xuất **không** – đúng roadmap "tất cả hoặc không"; có bất kỳ dòng lỗi nào thì khoá "Xác nhận nhập". Có cần tải về "file lỗi" (file gốc thêm cột "Lỗi") để sửa nhanh hơn không? Đề xuất: không ở bản này, danh sách lỗi có sheet + dòng + cột là đủ.

## 5. Cập nhật 2026-12-08 theo câu hỏi QA

Nguồn: mục "Câu hỏi cho BA" trong `test-cases.md`. Chủ dự án trả lời 2026-12-08: **theo đề xuất QA** cả 14 câu. Không đổi TC.

| Mã | Quyết định | Sửa ở |
| --- | --- | --- |
| QA-1 | Đang đọc file thì khoá chọn file khác; chỉ huỷ request cũ khi đã có xem trước rồi chọn file mới, hoặc khi rời trang | AC-02.4 |
| QA-2 | "Thay bảng giá của N sân con" = sân cũ bị thay + sân mới có ≥ 1 khung; "giữ nguyên" = sân cũ không đổi; sân mới không khung chỉ tính trong "Thêm N sân con" | AC-02.1 |
| QA-3 | Sân mới không có dòng giá → một cảnh báo gộp "Sân 3 – chưa có bảng giá" (`PRICE_GAP`, `dayOfWeek: null`), vẫn cho xác nhận | AC-02.2, bảng thông báo |
| QA-4 | Zip OOXML không phải xlsx (`.docx`, `.pptx` đổi đuôi) → 415 `IMPORT_NOT_XLSX` "Chỉ nhận file .xlsx theo mẫu" | AC-02.3, bảng thông báo |
| QA-5 | Ô giờ kiểu số không quy về phút nguyên / có phần ngày → "Giờ phải là mốc 00 hoặc 30 phút", không thêm câu mới | AC-03.2, BR-05 |
| QA-6 | Giá ô số dạng khoa học (`3E5`) hợp lệ = 300.000, rồi kiểm khoảng và bội số 1.000 | AC-03.2, BR-05 |
| QA-7 | Giữ một câu "File quá lớn (tối đa 1 MB)" cho > 1 MB, > 20 MB giải nén, > 10 sheet (mã `IMPORT_FILE_TOO_LARGE`) | AC-02.3, bảng thông báo |
| QA-8 | "và N lỗi khác": N = số **lỗi** không hiển thị; "Có N dòng lỗi" đếm theo **dòng** | BR-05, bảng thông báo |
| QA-9 | Nút "Xác nhận nhập" của Quản lý demo: `aria-disabled="true"` (không `disabled`), vẫn bấm được → hộp thoại → toast câu 403; chú thích qua `aria-describedby` | AC-05.2 |
| QA-10 | E2E giữ `DEMO_READONLY_EMAILS` rỗng; nhánh demo thật kiểm bằng test tích hợp, E2E mô phỏng 403 | AC-05.2 |
| QA-11 | Ô "Môn" trống của sân con mới → "Vui lòng chọn môn" | AC-03.2, BR-05, bảng thông báo |
| QA-12 | Hết hạn khi `now ≥ expiresAt`: đúng 30:00 đã hết, 29:59 còn dùng | AC-04.5, BR-08 |
| QA-13 | Dòng ví dụ: tên sân `Sân ví dụ – xoá dòng này` (design), đánh dấu bằng ô / chú thích "Dòng ví dụ – xoá trước khi nhập"; test chỉ khẳng định dòng ví dụ còn nguyên thì báo lỗi | AC-01.4 |
| QA-14 | Câu hộp thoại xác nhận ghép theo phần có thật ("Thêm 1 sân con? …", "Thay bảng giá của 1 sân con? …"); câu phụ liệt kê sân bị thay và "X không đổi" (bỏ vế này nếu không có) | AC-04.1 |
