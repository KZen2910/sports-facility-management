# Yêu cầu: Xuất báo cáo Excel

- **Slug:** `excel-export` · **Trạng thái:** Đã duyệt 2026-12-05 (cùng design.md; Q5 đổi – xem mục 5); cập nhật 2026-12-05 theo câu hỏi QA (mục 5) · **Màn hình:** không có route mới; nút "Xuất Excel" trên `/admin/bookings` (theo bộ lọc đang xem) và `/admin` (hộp chọn kỳ) **[Đề xuất Q1]**; bài hướng dẫn "Xuất Excel" cho Quản lý (ADR-0018)
- **Nguồn:** roadmap bước 20. Mục ghi **[Đề xuất Qn]** chờ chủ dự án quyết ở mục 4.
- **Liên quan (phải khớp, không định nghĩa lại):** admin-dashboard BR-02 (đơn tính doanh thu), BR-03 (kỳ theo ngày chơi giờ VN), BR-06 (tỷ lệ lấp đầy khung giờ); admin-bookings BR-01 (quyền), BR-03 (bộ lọc, tối đa 92 ngày, ngày 2000–2099), BR-12 (nhãn trạng thái tiếng Việt), BR-15 (che liên hệ với tài khoản demo); people BR-12 (định nghĩa tài khoản demo, H-1); guided-tours BR-01, BR-02, BR-13 + ADR-0018 (thêm bài = khai báo cấu hình + `data-tour` + 1 E2E). Tiền `Decimal(12,0)` VND; thời gian lưu UTC, trong file ghi theo giờ Asia/Ho_Chi_Minh.
- Ví dụ lấy "bây giờ" là **Thứ Bảy 05/12/2026 10:00 giờ VN**.

"File" = một tệp `.xlsx` gồm 6 sheet cố định (BR-04). "Ô số" / "ô ngày" = ô Excel có kiểu số / ngày thật (cộng, lọc, sắp xếp được), không phải chữ.

## 1. User story và tiêu chí chấp nhận

### US-01: Xuất danh sách đơn theo bộ lọc đang xem
**Là** Quản lý, **tôi muốn** bấm "Xuất Excel" ngay trên `/admin/bookings` **để** có file đúng các đơn mình đang lọc mà không phải chép tay.

- **AC-01.1** Given đang xem `/admin/bookings?from=2026-11-01&to=2026-11-30&venueId=2&status=CONFIRMED&q=an` When bấm "Xuất Excel" Then trình duyệt tải về `bao-cao-dat-san_clb-pickleball-sao-mai_2026-11-01_2026-11-30.xlsx` (BR-11); sheet "Danh sách đơn" chỉ có đơn khớp **đúng** bộ lọc đó (cùng cách lọc admin-bookings BR-03), **mọi trang** chứ không chỉ 20 đơn đang hiện, sắp như danh sách (giờ bắt đầu tăng dần, mặc định); số dòng = tổng số đơn trang đang báo (BR-03).
- **AC-01.2** Các sheet doanh thu và lấp đầy trong cùng file dùng khoảng ngày `from`–`to` và cụm `venueId` của bộ lọc, **không** áp `status`, `q`, `courtId` (định nghĩa doanh thu đã cố định trạng thái – BR-03) **[Đề xuất Q3]**. Sheet "Thông tin" ghi rõ bộ lọc nào áp cho sheet nào.
- **AC-01.3** (đang xuất) When bấm Then nút đổi thành "Đang tạo file…", khoá, `aria-busy="true"`; vùng `aria-live="polite"` đọc "Đang tạo file Excel"; xong → "Đã tải file Excel" (toast) và nút mở lại. Bấm lần 2 khi đang tạo không gửi request thứ hai (BR-08).
- **AC-01.4** (lọc theo mã) Given URL có `?id=` hoặc `?recurringId=` Then nút "Xuất Excel" bị khoá kèm gợi ý "Bỏ lọc theo mã đơn / chuỗi để xuất Excel" (xuất luôn theo khoảng ngày) **[Đề xuất Q3]**.
- **AC-01.5** (rỗng) Given bộ lọc không có đơn nào Then vẫn xuất được; sheet "Danh sách đơn" chỉ có dòng tiêu đề, sheet "Thông tin" ghi "0 đơn"; doanh thu theo ngày vẫn liệt kê đủ ngày với 0 ₫ (BR-05) **[Đề xuất Q10]**.

### US-02: Xuất báo cáo kỳ từ trang tổng quan
**Là** Quản lý, **tôi muốn** xuất báo cáo doanh thu và lấp đầy của một kỳ từ `/admin` **để** gửi chủ sân hoặc lưu sổ, với số liệu giống hệt trang tổng quan.

- **AC-02.1** Given đang ở `/admin?venueId=2` When bấm "Xuất Excel" Then mở hộp "Xuất báo cáo Excel" với ô "Kỳ": Tháng này (mặc định) / Tháng trước / 7 ngày gần nhất / 30 ngày gần nhất / Tuỳ chọn (Từ ngày – Đến ngày), ô "Cụm sân" chọn sẵn theo bộ lọc trang; bấm "Xuất" → tải file như US-01 với mọi trạng thái đơn, không lọc khách (BR-02). Trong lúc tạo, hộp **giữ mở**, nút "Xuất" đổi thành "Đang tạo file…" (khoá, `aria-busy="true"`); xong → hộp tự đóng, toast "Đã tải file Excel", focus trả về nút "Xuất Excel"; lỗi → hộp **vẫn mở**, hiện câu lỗi (bảng thông báo mục 2) kèm "Thử lại".
- **AC-02.2** (khớp số – Tháng này) Given thẻ "Tháng này" trên `/admin` (01/12 – 31/12) ghi **12.450.000 ₫** và "86 đơn" When xuất kỳ "Tháng này", cùng cụm Then dòng "Tổng" của sheet "Doanh thu theo ngày" = **12450000** và **86**; tổng sheet "Doanh thu theo cụm" và "Doanh thu theo môn" cũng bằng đúng hai số này (BR-03, BR-04).
- **AC-02.3** (khớp số – lấp đầy) Given `/admin?range=7` hiện cột `18:00` là 75% và "Lấp đầy trung bình 42%" When xuất kỳ "7 ngày gần nhất" (29/11 – 05/12), cùng cụm Then sheet "Lấp đầy theo khung giờ" dòng `18:00` ghi **75**, dòng "Trung bình" ghi **42**; khung "Đóng cửa" ghi chữ "Đóng cửa" và không tính vào trung bình (BR-06).
- **AC-02.4** (dữ liệu sai) "Đến ngày" trước "Từ ngày" → "Ngày kết thúc phải từ ngày bắt đầu trở đi"; khoảng quá **92 ngày** → "Chỉ xuất tối đa 92 ngày một lần"; ngày ngoài 01/01/2000–31/12/2099 → "Ngày không hợp lệ"; không gửi đi. Gọi thẳng API → 400 cùng câu (BR-02).
- **AC-02.5** Hộp dùng được bằng bàn phím: focus vào ô "Kỳ" khi mở, `Esc` / "Huỷ" đóng và trả focus về nút "Xuất Excel"; input có `label`; vùng bấm ≥ 44px; trên 375px hộp chiếm toàn chiều ngang.

### US-03: File mở đúng trên Excel và Google Sheets
**Là** Quản lý, **tôi muốn** file mở ra là đọc được ngay, tiếng Việt có dấu, tiền và ngày tính toán được **để** cộng, lọc, vẽ biểu đồ tiếp mà không phải sửa định dạng.

- **AC-03.1** Given file vừa tải When mở bằng Microsoft Excel (Windows, bản 2016 trở lên) và nhập vào Google Sheets Then mở không cảnh báo hỏng file / sửa chữa; tên sheet, tiêu đề cột, họ tên "Nguyễn Văn Ẩn", tên cụm có dấu hiện đúng; đủ 6 sheet theo thứ tự BR-04.
- **AC-03.2** (tiền) Cột "Thành tiền" / "Doanh thu" là **ô số nguyên** (giá trị `450000`, không phần lẻ, không phải chuỗi "450.000 ₫"), định dạng hiển thị có ngăn nghìn và ký hiệu ₫ (ví dụ `450.000 ₫` với máy cài vùng Việt Nam); chọn cả cột thì thanh trạng thái Excel ra tổng đúng (BR-05).
- **AC-03.3** (ngày giờ) Đơn `startAt = 2026-12-05T11:00:00Z`, `endAt = 2026-12-05T12:30:00Z` Then cột "Ngày" là **ô ngày** `05/12/2026`, "Thứ" là "Thứ Bảy", "Bắt đầu" `18:00`, "Kết thúc" `19:30`; đơn kết thúc nửa đêm ghi "Kết thúc" `24:00` (không ghi `00:00`); "Đặt lúc" là ô ngày giờ `20/11/2026 10:15` theo giờ VN (BR-05) **[Đề xuất Q8]**.
- **AC-03.4** Mỗi sheet bảng: dòng tiêu đề in đậm, cố định khi cuộn, có bộ lọc tự động (autofilter), độ rộng cột vừa nội dung; file **không chứa công thức** nào (dòng "Tổng" là giá trị đã tính) (BR-05).
- **AC-03.5** Trạng thái ghi tiếng Việt như màn hình ("Chờ xác nhận", "Đã xác nhận", "Đã nhận sân", "Đã huỷ"); đơn định kỳ ghi "Chuỗi #12 · Buổi 3/8"; người huỷ "Khách" / "Quản lý Nguyễn Văn Quản" (admin-bookings BR-08, BR-12); riêng file do tài khoản demo xuất, người huỷ là Quản lý ghi **"Quản lý"** không kèm tên (BR-07).

### US-04: Dữ liệu cá nhân và nội dung độc không lọt ra theo file
**Là** Quản lý, **tôi muốn** file chỉ chứa đúng dữ liệu tôi được xem trên màn hình và không thể chạy mã độc khi mở **để** an toàn khi gửi file cho người khác.

- **AC-04.1** (không có quyền) Chưa đăng nhập gọi API xuất → 401; Khách hàng / Nhân viên → 403, không trả byte nào của file. Nút "Xuất Excel" chỉ có trên trang `/admin/*` (BR-01) **[Đề xuất Q6]**.
- **AC-04.2** (tài khoản demo – Q5 đã chốt 2026-12-05) Given người xuất là Quản lý demo (người được `isDemoAccount` coi là demo: email trong `DEMO_READONLY_EMAILS`, hoặc tài khoản Quản lý seed khi chế độ demo bật – people BR-12, H-1) When xuất Then **mọi sheet chỉ tính đơn của các tài khoản seed** (`seedUserIds`, cùng cách live-chat TQ-1): sheet "Danh sách đơn" không có dòng nào của khách thật (không họ tên, SĐT, email, lý do huỷ của khách thật); doanh thu theo ngày / cụm / môn và phút đã đặt ở sheet lấp đầy chỉ cộng đơn của khách seed (sức chứa giữ nguyên); sheet "Thông tin" ghi "Bản demo: chỉ dữ liệu mẫu"; cột "Người huỷ" ghi "Quản lý" không kèm tên khi người huỷ là Quản lý (không lộ tên Quản lý thật qua tài khoản mật khẩu công khai). Hệ quả chấp nhận: số trong file của tài khoản demo **có thể khác** trang Tổng quan (AC-02.2, AC-02.3 chỉ áp cho Quản lý không phải demo). Lọc `q` chỉ khớp đơn của tài khoản seed. Quản lý thường (không demo) và mọi tài khoản khi `DEMO_READONLY_EMAILS` rỗng: đủ dữ liệu, không lọc (BR-07).
- **AC-04.3** (công thức độc) Given khách đăng ký họ tên `=HYPERLINK("http://x.y","Bấm")`, `+1+1`, `-2+3`, `@SUM(A1)` hoặc lý do huỷ bắt đầu bằng `=` When xuất và mở bằng Excel / Google Sheets Then ô hiện **nguyên văn** chuỗi đó (là chữ), không thành công thức, không thành link, không có cảnh báo "nội dung động" (BR-06).
- **AC-04.4** (log) Sau một lần xuất, log máy chủ chỉ có: id người xuất, bộ lọc (không có nội dung `q`), số dòng, thời gian chạy, kết quả; **không** có họ tên, email, SĐT, lý do huỷ hay nội dung file (BR-09).
- **AC-04.5** Response có `Cache-Control: no-store` và `Content-Disposition: attachment`; thuộc tính file (Tác giả, Công ty…) không chứa email / tên người xuất (BR-09).

### US-05: Xuất file lớn ổn định và báo lỗi dễ hiểu
**Là** Quản lý, **tôi muốn** xuất được khoảng dài mà máy chủ không treo, và khi không xuất được thì biết lý do bằng tiếng Việt **để** thử lại đúng cách.

- **AC-05.1** (quá lớn) Given bộ lọc khớp hơn **50.000** đơn When xuất Then 422 `EXPORT_TOO_LARGE` "Quá nhiều đơn để xuất (tối đa 50.000), vui lòng thu hẹp khoảng ngày hoặc lọc theo cụm"; kiểm tra **trước** khi bắt đầu gửi file (BR-08) **[Đề xuất Q2]**.
- **AC-05.2** (quá nhiều lần) Given tài khoản đã xuất **10** lần trong 15 phút When xuất lần 11 Then 429 `TOO_MANY_REQUESTS` "Bạn xuất file quá nhiều lần, vui lòng thử lại sau 15 phút". Given một file của tài khoản đang tạo When bấm xuất ở tab khác Then 429 `EXPORT_IN_PROGRESS` "Đang tạo một file khác, vui lòng chờ xong" (BR-08) **[Đề xuất Q7]**.
- **AC-05.3** (hiệu năng, stream) Given 10.000 đơn trong khoảng When xuất Then file tải xong trong ≤ **10 giây** (cùng cách đo admin-dashboard BR-13: MySQL cài trên máy, trung vị 5 lần); xuất 50.000 đơn thì bộ nhớ tiến trình API tăng ≤ **100 MB** so với lúc nghỉ (ghi từng lô, không dựng cả file trong bộ nhớ). Trong lúc xuất, API khác vẫn trả bình thường (BR-08).
- **AC-05.4** (gián đoạn) Lỗi giữa chừng (mất kết nối DB, mạng rớt) Then không để lại file "trông như đủ" mà thiếu dòng: trình duyệt nhận tải hỏng / không lưu file, giao diện báo "Xuất file bị gián đoạn, vui lòng thử lại", nút mở lại (BR-08).
- **AC-05.5** (lỗi khác) Cụm không tồn tại → 404 `VENUE_NOT_FOUND` "Không tìm thấy cụm sân"; hết phiên → `/login` rồi quay lại đúng URL; lỗi mạng / 500 trước khi có file → "Không xuất được file, vui lòng thử lại" kèm "Thử lại". Không hiện mã HTTP.

### US-06: Bài hướng dẫn "Xuất Excel"
**Là** Quản lý, **tôi muốn** Rái Cá chỉ cho tôi cách xuất báo cáo **để** biết file gồm những gì và lọc trước khi xuất.

- **AC-06.1** Given đăng nhập Quản lý When mở "Hướng dẫn sử dụng" trong widget Then danh sách có thêm bài "Xuất báo cáo Excel" (3 bài Quản lý: Sửa bảng giá, Giao việc trên Kanban, Xuất báo cáo Excel); Khách / Nhân viên không thấy bài này (guided-tours BR-03).
- **AC-06.2** Bài bắt đầu ở `/admin/bookings`, 4 bước: (1) khoảng ngày "Từ ngày – Đến ngày", (2) cụm sân / trạng thái, (3) nút "Xuất Excel" – "Bấm để tải file theo bộ lọc này. Rái Cá không bấm thay bạn", (4) giải thích 6 sheet và giới hạn 92 ngày, khớp số với trang Tổng quan. Ở 375px bước 1–2 chỉ vào nút "Bộ lọc" (phần tử thay thế) (BR-10).
- **AC-06.3** (không bấm hộ) Suốt bài không có request xuất file hay request ghi nào; bước nút "Xuất Excel" là bước "chỉ xem". Người dùng tự bấm "Xuất Excel" và tải thành công → bài kết thúc "Bạn làm được rồi!", đánh dấu "Đã xem" (guided-tours BR-02, AC-05.4).
- **AC-06.4** Có 1 test E2E chạy hết bài ở 375px và máy tính (guided-tours BR-13); test quét `data-tour` bắt được nếu ai đó xoá thuộc tính trên nút "Xuất Excel".

## 2. Quy tắc nghiệp vụ

| Mã | Quy tắc |
| --- | --- |
| BR-01 | **Quyền:** API xuất dùng `requireAuth` + `requireRole(ADMIN)`; vai trò kiểm trước `validate`. Nhân viên, Khách → 403. Chỉ đọc, không ghi gì vào DB (kể cả "lịch sử xuất"). Tài khoản Quản lý demo **được** xuất (là thao tác đọc) nhưng chỉ dữ liệu đơn của tài khoản seed (BR-07). |
| BR-02 | **Tham số** qua `validate(schema)`, cùng quy tắc admin-bookings BR-03: `from`, `to` (ngày lịch VN, 2000-01-01..2099-12-31, `to ≥ from`, tối đa **92 ngày**), `venueId`, `courtId` (phải có `venueId`), `status`, `q` (2–100 ký tự sau chuẩn hoá); **không** nhận `id`, `recurringId`, `page`. Thiếu `from` / `to` → 400 (xuất luôn cần khoảng rõ ràng). Cụm không tồn tại → 404 `VENUE_NOT_FOUND`. Các kỳ nhanh ở `/admin` (Tháng này, Tháng trước, 7 / 30 ngày gần nhất) do giao diện đổi ra `from`–`to` giờ VN; "Tháng này" = trọn tháng lịch (admin-dashboard BR-03), "7 ngày gần nhất" = hôm nay − 6 → hôm nay (admin-dashboard BR-07). |
| BR-03 | **Số liệu khớp trang tổng quan:** doanh thu và số đơn theo đúng admin-dashboard BR-02 + BR-03 (chỉ `CONFIRMED`, `CHECKED_IN`; `totalPrice` đã lưu; thuộc ngày theo `startAt` giờ VN; đơn của sân / cụm ngừng hoạt động vẫn tính). Lấp đầy theo đúng BR-06 (đơn chưa huỷ gồm `PENDING`; chỉ sân con và cụm đang hoạt động; giờ mở cửa **hiện tại**; khung 60 phút; % làm tròn nửa lên; tối đa 100%). Dùng **chung hàm tính** với API tổng quan, không viết lại công thức. Sheet doanh thu / lấp đầy áp `from`, `to`, `venueId`; sheet "Danh sách đơn" áp mọi bộ lọc BR-02, mọi trạng thái nếu không lọc. |
| BR-04 | **6 sheet, thứ tự cố định:** (1) **Thông tin** – tên báo cáo, khoảng ngày, cụm, bộ lọc áp cho từng sheet, số đơn trong danh sách, "Xuất lúc 05/12/2026 10:00 (giờ Việt Nam)", định nghĩa ngắn doanh thu / lấp đầy (ghi rõ "tạm tính theo ngày chơi, gồm đơn chưa diễn ra", "lấp đầy tính theo giờ mở cửa và sân con đang hoạt động hiện tại"), dòng "Bản demo: chỉ dữ liệu mẫu" nếu người xuất là demo. **Không** có ghi chú che / ẩn liên hệ (sau Q5 không dòng nào bị che). (2) **Doanh thu theo ngày** – `Ngày | Thứ | Số đơn | Doanh thu`, đủ mọi ngày trong khoảng (ngày 0 đơn ghi 0), dòng cuối "Tổng". (3) **Doanh thu theo cụm** – `Cụm sân | Trạng thái cụm | Số đơn | Doanh thu`, gồm cụm đang hoạt động (kể cả 0 ₫) và cụm ngừng có đơn trong khoảng; cột "Trạng thái cụm" ghi "Đang hoạt động" / "Ngừng hoạt động"; sắp doanh thu giảm dần, bằng nhau thì theo tên so sánh tiếng Việt (`localeCompare("vi")`); dòng "Tổng". (4) **Doanh thu theo môn** – `Môn | Số đơn | Doanh thu`, môn lấy theo sân con của đơn, dòng "Tổng". (5) **Lấp đầy theo khung giờ** – `Khung giờ | Đã đặt (phút) | Sức chứa (phút) | Tỷ lệ (%)`, trục khung giờ như admin-dashboard BR-06, dòng "Trung bình" **[Đề xuất Q9]**. (6) **Danh sách đơn** – `Mã đơn | Ngày | Thứ | Bắt đầu | Kết thúc | Thời lượng (phút) | Cụm sân | Sân con | Môn | Khách | Số điện thoại | Email | Trạng thái | Thành tiền | Định kỳ | Đặt lúc | Nhận sân lúc | Huỷ lúc | Người huỷ | Lý do huỷ` **[Đề xuất Q4]**. |
| BR-05 | **Định dạng ô:** tiền là ô số nguyên VND (đọc từ `Decimal`, không qua `Float` khi tính; giá trị ≤ 10¹² nên ghi số an toàn), định dạng `#,##0 "₫"`. Ngày là ô ngày `dd/mm/yyyy`; "Đặt lúc", "Nhận sân lúc", "Huỷ lúc" là ô ngày giờ `dd/mm/yyyy hh:mm`; giá trị đã đổi sang giờ Asia/Ho_Chi_Minh (Excel không có múi giờ). "Bắt đầu" / "Kết thúc" là chữ `HH:mm` để ghi được `24:00` **[Đề xuất Q8]**. Tỷ lệ là số nguyên 0–100. Số đơn, phút là ô số. Ô trống khi không có giá trị (không ghi "—"). Không công thức, không macro, không liên kết ngoài. Tiêu đề in đậm, cố định dòng đầu, autofilter. Tên sheet và nội dung UTF-8, tiếng Việt có dấu. |
| BR-06 | **Chống công thức độc (formula injection):** mọi giá trị lấy từ dữ liệu người dùng nhập (họ tên, email, SĐT, tên cụm / sân con / môn, lý do huỷ) ghi dưới dạng **ô chữ**, không bao giờ là công thức. Giá trị chữ bắt đầu bằng `=`, `+`, `-`, `@`, Tab, CR, LF vẫn hiện nguyên văn khi mở bằng Excel và Google Sheets (cách làm cụ thể, ví dụ thuộc tính "quote prefix", do Tech Lead chọn). Có test tự động đọc lại file kiểm: không ô nào có công thức, chuỗi độc giữ nguyên văn. |
| BR-07 | **Dữ liệu cá nhân và tài khoản demo (Q5 chốt 2026-12-05):** file chỉ chứa dữ liệu Quản lý đó được xem. Người xuất là tài khoản demo (`isDemoAccount`, people BR-12 gồm H-1) → **mọi sheet chỉ tính đơn có `userId` thuộc `seedUserIds`** (một định nghĩa dùng chung với live-chat TQ-1): danh sách đơn, doanh thu theo ngày / cụm / môn, phút đã đặt của lấp đầy (sức chứa không đổi); `q` chỉ khớp trong các đơn đó; "Thông tin" ghi "Bản demo: chỉ dữ liệu mẫu"; cột "Người huỷ" ghi "Quản lý" không kèm tên khi người huỷ là Quản lý (Quản lý thường vẫn ghi "Quản lý <tên>"). Số liệu file demo vì vậy có thể khác trang Tổng quan (chấp nhận). `DEMO_READONLY_EMAILS` rỗng hoặc người xuất không phải demo → không lọc. Không xuất mật khẩu, `tokenVersion`, id người dùng nội bộ. |
| BR-08 | **Giới hạn và stream:** đếm số đơn khớp **trước** khi gửi byte đầu tiên; > **50.000** → 422 `EXPORT_TOO_LARGE`. Ghi file dạng stream, đọc DB theo lô (ví dụ 1.000 đơn / lô), bộ nhớ không tăng theo số dòng (AC-05.3). Rate limit riêng **10 lần / 15 phút / tài khoản** (đếm mọi kết quả, áp sau kiểm vai trò) + tối đa **1 file đang tạo / tài khoản** (429 `EXPORT_IN_PROGRESS`); vẫn tính chung mức 300 / 15 phút / IP. Lỗi sau khi đã gửi một phần → huỷ kết nối (không gửi file thiếu như file đủ); người dùng đóng tab / huỷ tải → máy chủ dừng truy vấn. Mỗi lần xuất có thời gian tối đa **60 giây**. |
| BR-09 | **Log và header:** log một dòng mỗi lần xuất: id người xuất, `from`, `to`, `venueId`, `courtId`, `status`, có / không có `q` (không ghi nội dung), số dòng, ms, kết quả / mã lỗi. Không log dữ liệu cá nhân, nội dung file. Response `Content-Type` xlsx, `Content-Disposition: attachment`, `Cache-Control: no-store`. Thuộc tính file: tác giả cố định "Sports Facility Management", không tên / email người xuất. |
| BR-10 | **Bài hướng dẫn (ADR-0018):** thêm 1 khai báo "Xuất báo cáo Excel" (vai trò Quản lý, 4 bước, trang `/admin/bookings`) vào `features/guided-tours/config.ts`, thuộc tính `data-tour` cho ô khoảng ngày, bộ lọc, nút "Bộ lọc" (375px), nút "Xuất Excel"; 1 test E2E (guided-tours BR-13). Bước nút "Xuất Excel" là bước "chỉ xem" (guided-tours BR-02). Không sửa bộ chạy. Các test guided-tours đang ghi cứng số lượng được cập nhật **cùng lúc** thêm bài: 10 → **11** bài, ADMIN 2 → **3** bài, 44 → **49** `data-tour`, 9 → **10** `WRITE_TARGETS`, bỏ khẳng định "không có bài Xuất Excel"; đây là thay đổi có chủ đích của bước 20, không phải hồi quy; logic kiểm giữ nguyên. |
| BR-11 | **Tên file:** `bao-cao-dat-san[_<slug cụm>]_<from>_<to>.xlsx`, ngày `yyyy-mm-dd`, chỉ ký tự ASCII thường, số, `-`, `_` (slug cụm đã có trong DB). Ví dụ `bao-cao-dat-san_2026-12-01_2026-12-31.xlsx`. |
| BR-12 | **Giao diện:** nút có chữ "Xuất Excel" (không chỉ icon), vùng bấm ≥ 44px; 375px trước: trên `/admin/bookings` nút nằm cạnh "Bộ lọc"; trạng thái đang tạo / thành công / lỗi như AC-01.3, AC-05.4, AC-05.5 (bảng dưới); lỗi tiếng Việt theo `error.code`. |

Thông báo theo mã lỗi:

| Mã | Thông báo |
| --- | --- |
| 400 `BAD_REQUEST` | Câu lỗi theo ô (AC-02.4); từ `/admin/bookings` tham số URL sai đã được bỏ trước khi gọi (admin-bookings AC-01.3) |
| 401 | Chuyển `/login` rồi quay lại đúng URL |
| 403 `FORBIDDEN` | Bạn không có quyền xuất báo cáo |
| 404 `VENUE_NOT_FOUND` | Không tìm thấy cụm sân |
| 422 `EXPORT_TOO_LARGE` | Quá nhiều đơn để xuất (tối đa 50.000), vui lòng thu hẹp khoảng ngày hoặc lọc theo cụm |
| 429 `TOO_MANY_REQUESTS` | Bạn xuất file quá nhiều lần, vui lòng thử lại sau 15 phút |
| 429 `EXPORT_IN_PROGRESS` | Đang tạo một file khác, vui lòng chờ xong |
| gián đoạn giữa chừng | Xuất file bị gián đoạn, vui lòng thử lại |
| lỗi mạng / 500 | Không xuất được file, vui lòng thử lại |

**Ngoài phạm vi:** CSV / PDF / Google Sheets trực tiếp, gửi báo cáo qua email hay hẹn giờ xuất tự động, xuất cho Nhân viên (lịch ngày, công việc), xuất danh sách khách / nhân viên / công việc, biểu đồ trong file, mẫu báo cáo tuỳ chỉnh cột, lưu lịch sử xuất, nhập Excel (bước 21), doanh thu thực thu / hoàn tiền (bản 2 VNPay).

## 3. Sơ đồ luồng

```mermaid
flowchart TD
    A[Bấm Xuất Excel ở /admin/bookings<br/>hoặc chọn kỳ trong hộp ở /admin] --> B{Form hợp lệ?<br/>to ≥ from, ≤ 92 ngày, 2000–2099}
    B -- Không --> B1[Báo lỗi theo ô, không gửi]
    B -- Có --> C[Nút: Đang tạo file…, khoá]
    C --> D{Đã đăng nhập?}
    D -- Chưa --> D1[401 → /login, quay lại đúng URL]
    D -- Rồi --> E{Vai trò Quản lý?}
    E -- Không --> E1[403 Bạn không có quyền xuất báo cáo]
    E -- Có --> F{Rate limit 10 lần / 15 phút<br/>và không có file đang tạo?}
    F -- Vượt --> F1[429 TOO_MANY_REQUESTS / EXPORT_IN_PROGRESS]
    F -- Được --> G{Tham số đúng, cụm tồn tại?}
    G -- Sai --> G1[400 / 404 VENUE_NOT_FOUND]
    G -- Đúng --> H{Số đơn khớp ≤ 50.000?}
    H -- Không --> H1[422 EXPORT_TOO_LARGE]
    H -- Có --> I{Người xuất là tài khoản demo?}
    I -- Có --> I1[Chỉ đơn của khách seed ở mọi sheet]
    I -- Không --> J
    I1 --> J[Stream 6 sheet theo lô<br/>ô chữ cho dữ liệu người dùng, tiền ô số, giờ VN]
    J --> K{Lỗi giữa chừng?}
    K -- Có --> K1[Huỷ kết nối, báo: Xuất file bị gián đoạn]
    K -- Không --> L[Tải file bao-cao-dat-san_..._from_to.xlsx<br/>toast Đã tải file Excel, log không có dữ liệu cá nhân]
```

## 4. Câu hỏi mở

- [x] **Q1 – Nút xuất đặt ở đâu:** đề xuất **2 chỗ dùng chung một API**: `/admin/bookings` (xuất ngay theo bộ lọc đang xem) và `/admin` (hộp chọn kỳ: Tháng này / Tháng trước / 7 / 30 ngày / tuỳ chọn, cụm theo trang). Phương án gọn hơn: chỉ ở `/admin/bookings` (bớt 1 hộp thoại, nhưng muốn khớp thẻ "Tháng này" phải tự chọn ngày). Chọn phương án nào?
- [x] **Q2 – Giới hạn khoảng và số dòng:** đề xuất tối đa **92 ngày** (cùng danh sách đơn) và **50.000 đơn** / file (seed hiện ~1.500 đơn / 2 tháng nên dư nhiều). Có cần xuất cả năm (365 ngày) cho báo cáo năm không? Nếu có thì nâng giới hạn ngày, giữ trần 50.000 đơn.
- [x] **Q3 – Bộ lọc áp cho sheet nào:** đề xuất sheet doanh thu / lấp đầy chỉ theo khoảng ngày + cụm (để khớp trang tổng quan), sheet "Danh sách đơn" theo đủ bộ lọc; khi URL lọc theo mã đơn / mã chuỗi thì khoá nút xuất. Đồng ý, hay muốn doanh thu cũng theo sân con (`courtId`)?
- [x] **Q4 – Cột "Email" trong danh sách đơn:** màn hình danh sách không hiện email (chỉ ở chi tiết). Đề xuất **có** trong file (Quản lý cần liên hệ hàng loạt; vẫn che với tài khoản demo). Hay bỏ email để file ít dữ liệu cá nhân hơn?
- [x] **Q5 – Tài khoản Quản lý demo xuất file:** đề xuất **cho xuất**, che liên hệ khách thật giống màn hình, họ tên không che. Lưu ý: file gom được họ tên của mọi khách thật trong 92 ngày một lần (màn hình cũng xem được, nhưng phải lật từng trang). Phương án chặt hơn: demo chỉ xuất được đơn của tài khoản seed, hoặc che cả họ tên khách thật trong file. Chọn mức nào?
- [x] **Q6 – Nhân viên có xuất được không:** đề xuất **không** ở bước này (chỉ Quản lý, đúng roadmap). Có cần Nhân viên xuất lịch sân trong ngày của cụm được gán không (để làm bước sau)?
- [x] **Q7 – Rate limit:** đề xuất **10 lần / 15 phút / tài khoản** và 1 file đang tạo mỗi tài khoản. Có muốn chặt hơn cho tài khoản demo (ví dụ 3 lần / 15 phút) vì demo dùng chung trên bản công khai?
- [x] **Q8 – Ô giờ:** đề xuất "Ngày" là ô ngày thật, "Bắt đầu" / "Kết thúc" là chữ `HH:mm` (để ghi đúng `24:00`, sắp xếp vẫn đúng vì cùng độ dài), "Đặt lúc" / "Huỷ lúc" là ô ngày giờ thật. Phương án khác: "Bắt đầu" / "Kết thúc" là ô ngày giờ đầy đủ (tính toán được nhưng đơn tới nửa đêm hiện `06/12/2026 00:00`). Chọn cách nào?
- [x] **Q9 – Sheet lấp đầy:** đề xuất đơn vị **phút** (số nguyên, không sai số làm tròn) và tỷ lệ là số nguyên %, cùng cách làm tròn trang tổng quan; ghi chú rằng xuất kỳ cũ vẫn tính theo giờ mở cửa / sân con **hiện tại** (như trang tổng quan). Có cần thêm bảng lấp đầy theo từng cụm hoặc từng ngày trong tuần không (đề xuất: không, để bản 2 thống kê nâng cao)?
- [x] **Q10 – Khoảng không có đơn:** đề xuất vẫn cho xuất (file có tiêu đề, doanh thu 0 ₫ từng ngày) thay vì chặn với thông báo "Không có đơn để xuất". Đồng ý?
- [x] **Q11 – Bài hướng dẫn:** đề xuất 1 bài 4 bước trên `/admin/bookings` (không làm bài cho hộp xuất ở `/admin`). Đồng ý, hay muốn bài bắt đầu ở `/admin`?

## 5. Ghi chú duyệt (2026-12-05)

Chủ dự án duyệt requirements cùng [design.md](design.md): mọi Q1–Q11 và TL-1..TL-10 theo đề xuất, **trừ Q5**:
- **Q5 (đổi):** Quản lý demo chỉ xuất được đơn của các tài khoản seed, áp cho **mọi sheet** (danh sách, doanh thu, lấp đầy), cùng cách live-chat TQ-1 dùng `seedUserIds`. Sheet "Thông tin" ghi "Bản demo: chỉ dữ liệu mẫu"; số liệu file demo có thể khác trang Tổng quan; test đối chiếu số liệu chạy với Quản lý không phải demo. Đã sửa AC-04.2, BR-01, BR-07, sơ đồ luồng.
- **Q7 / TL-10:** không có giới hạn riêng cho tài khoản demo (10 lần / 15 phút cho mọi tài khoản).
- **TL-9:** chấp nhận 6 lỗ hổng moderate gián tiếp của exceljs, lý do và điều kiện xem lại ghi ở ADR-0019.

**Cập nhật 2026-12-05 theo câu hỏi QA** (test-cases.md, mục "Câu hỏi cho BA"; chủ dự án đồng ý cả 4 cách hiểu QA đề xuất):
- **QA-1:** bỏ "ghi chú che liên hệ" ở sheet "Thông tin"; chỉ còn dòng "Bản demo: chỉ dữ liệu mẫu" cho Quản lý demo. Sửa BR-04.
- **QA-2:** file do tài khoản demo xuất ghi người huỷ là Quản lý thành "Quản lý" (không tên); Quản lý thường vẫn "Quản lý <tên>". Sửa AC-03.5, AC-04.2, BR-07.
- **QA-3:** hộp "Xuất báo cáo Excel" ở `/admin` giữ mở khi đang tạo, tự đóng và trả focus khi xong, vẫn mở kèm "Thử lại" khi lỗi; sheet 3 cột "Trạng thái cụm" ghi "Đang hoạt động" / "Ngừng hoạt động", doanh thu bằng nhau sắp theo tên `localeCompare("vi")`. Sửa AC-02.1, BR-04.
- **QA-4:** cập nhật hằng số trong test guided-tours (11 bài / 3 bài ADMIN / 49 `data-tour` / 10 `WRITE_TARGETS`) cùng lúc thêm bài là thay đổi có chủ đích. Sửa BR-10.
