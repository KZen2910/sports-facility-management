# Yêu cầu: Admin quản lý đơn, lịch tổng

- **Slug:** `admin-bookings` · **Trạng thái:** Đã duyệt (2026-11-23) · **Màn hình:** `/admin/bookings`, `/admin/calendar` (mục 3 `docs/plan.md`, bước 9 trong `docs/roadmap.md`; không thuộc 5 màn hình chính → không vẽ Figma)

Chủ dự án duyệt 2026-11-23: Q1–Q19 (mục 4) chốt theo đề xuất mặc định, TL-1..TL-17 trong `design.md` chốt theo đề xuất; Q-QA-01..08 của QA (mục 5) chốt theo đề xuất mặc định; nội dung dưới đây đã khớp, ghi `(Qn)` / `(TL-n)` / `(Q-QA-n)` ở chỗ phụ thuộc.

**Cập nhật sau review bảo mật (chủ dự án đồng ý 2026-11-23, `progress.md` "Quyết định sau review", `design.md` 2.11):** C-1 che liên hệ khách thật với tài khoản demo (AC-01.7, BR-15); TB-1 tài khoản demo chỉ huỷ hộ đơn của tài khoản seed (AC-03.7, AC-04.5) và rate limit huỷ hộ riêng (AC-03.8, BR-14) – thay một phần Q18; lý do huỷ chặn ký tự lạ (AC-03.2, BR-06).

## 1. User story và tiêu chí chấp nhận

### US-01: Xem và lọc danh sách đơn
**Là** Quản lý, **tôi muốn** xem mọi đơn đặt sân và lọc theo ngày, cụm sân, trạng thái, khách **để** nhanh chóng tìm đúng đơn cần xử lý.

- **AC-01.1** Given hôm nay Thứ Hai 23/11/2026 When Quản lý mở `/admin/bookings` Then thấy `h1` "Đơn đặt sân", bộ lọc mặc định: từ 23/11/2026 đến 29/11/2026, mọi cụm, mọi trạng thái; danh sách sắp theo giờ bắt đầu tăng dần, **20 đơn / trang**, hiện tổng số đơn khớp (BR-03, BR-04). Mỗi dòng: mã đơn, ngày kèm thứ, `18:00 – 19:30`, cụm – sân con – môn, họ tên + số điện thoại khách (không email – chỉ ở chi tiết, TL-13), tổng `450.000 ₫`, nhãn trạng thái tiếng Việt, nhãn "Định kỳ k/n" nếu thuộc chuỗi.
- **AC-01.2** Given chọn cụm "Cụm ABC", sân "Sân 1", trạng thái "Đã xác nhận", gõ `0912` vào ô "Khách" When áp dụng Then chỉ còn đơn khớp **tất cả** điều kiện; ô "Sân" chỉ liệt kê sân con của cụm đã chọn (khoá khi chưa chọn cụm). Tìm khách khớp một phần họ tên, email hoặc số điện thoại (Q7). Nhập "Mã đơn" `123` (URL `?id=123`) → chỉ tìm đúng đơn #123, bỏ qua các bộ lọc khác (Q8, TL-1).
- **AC-01.3** Bộ lọc, sắp xếp và số trang nằm trên URL (ví dụ `?from=2026-11-23&to=2026-11-29&venueId=2&courtId=5&status=CONFIRMED&q=0912&sort=start_asc&page=2`; ô "Mã đơn" là `?id=123`). `?id=` (lọc theo mã đơn) và `?bookingId=` (mở bảng chi tiết, AC-02.3) là hai tham số khác nhau, dùng cùng lúc được (TL-1). Tải lại hoặc gửi link giữ nguyên kết quả. Đổi bộ lọc → về trang 1. Tham số sai trên URL (ngày sai định dạng, ngày ngoài 01/01/2000–31/12/2099, `status=abc`, `page=0`) → bỏ tham số đó, dùng giá trị mặc định (BR-04, Q-QA-05); kể cả khi URL có `id` / `recurringId`, giao diện vẫn bỏ tham số sai trước khi gọi API (Q-QA-01). Có `to` mà không có `from` → `from = to − 6` (Q-QA-02).
- **AC-01.4** (dữ liệu sai) "Đến ngày" trước "Từ ngày" → "Ngày kết thúc phải từ ngày bắt đầu trở đi"; khoảng quá **92 ngày** → "Chỉ xem tối đa 92 ngày một lần" (Q9); ô "Khách" 1 ký tự (đếm sau khi cắt khoảng trắng hai đầu và gộp khoảng trắng liên tiếp, Q-QA-08; ví dụ `"  a  "` là 1 ký tự) → "Nhập ít nhất 2 ký tự"; không gửi đi. Ngày ngoài 01/01/2000–31/12/2099 → "Ngày không hợp lệ" (Q-QA-05). Gọi thẳng API → 400 cùng câu; có `id` hoặc `recurringId` mà tham số khác sai vẫn 400 (Q-QA-01). Gọi thẳng API có `courtId` mà thiếu `venueId` → 400 "Chọn cụm sân trước khi chọn sân" (giao diện đã khoá ô "Sân", TL-12).
- **AC-01.5** (rỗng / tải / lỗi) Không có đơn khớp → "Không có đơn nào phù hợp bộ lọc" kèm nút "Xoá bộ lọc"; đang tải → skeleton danh sách; lỗi → "Không tải được danh sách đơn" kèm "Thử lại".
- **AC-01.6** (không có quyền) Chưa đăng nhập → `/login`, đăng nhập xong quay lại đúng URL (kể cả bộ lọc). Khách hàng / Nhân viên mở `/admin/bookings` hoặc `/admin/calendar` → trang "Không có quyền"; gọi thẳng API → 403, không trả dữ liệu đơn (BR-01).
- **AC-01.7** (tài khoản demo – review bảo mật C-1) Given người xem là tài khoản Quản lý demo (`DEMO_READONLY_EMAILS`) When xem danh sách, chi tiết, lịch tuần (và lịch `/staff` nếu là Nhân viên demo) Then khách **không** phải tài khoản seed hiện họ tên đầy đủ nhưng số điện thoại / email bị che (`09******12`, `n***@gmail.com`), kèm chú thích "Đã ẩn trên bản demo", không có link gọi / gửi mail; đơn của 4 tài khoản seed hiện đủ. Ô "Khách": gõ một phần email / số điện thoại của khách thật → không khớp; gõ tên khách thật → vẫn khớp; gõ `khach2` → khớp đơn của `khach2@demo.local`. Tài khoản Quản lý thường (không demo) thấy đủ như AC-01.1, AC-02.1 (BR-15).

### US-02: Xem chi tiết đơn
**Là** Quản lý, **tôi muốn** xem đầy đủ một đơn, ai đặt, ai check-in, ai huỷ **để** trả lời khách khi có khiếu nại.

- **AC-02.1** Given đơn #123 When bấm dòng đơn (hoặc khối đơn trên lịch tuần) Then mở bảng chi tiết (Q10) gồm: mã đơn, trạng thái, cụm – sân con – môn, ngày giờ, tổng tiền; khách: họ tên, số điện thoại, email (Q11); lịch sử: "Đặt lúc 10:15 20/11/2026", "Nhận sân lúc 17:52 28/11/2026 bởi Trần Thị B" nếu đã check-in, "Huỷ lúc … bởi Khách / bởi Quản lý Nguyễn Văn Quản – Lý do: …" nếu đã huỷ (BR-08).
- **AC-02.2** Given đơn #123 là buổi 3/8 của chuỗi định kỳ #12 Then chi tiết hiện "Định kỳ #12 · Buổi 3/8 · Thứ Ba hằng tuần, 18:00 – 19:30" và link "Xem các buổi của chuỗi" → danh sách lọc `?recurringId=12` (mọi ngày, mọi trạng thái), sắp theo giờ bắt đầu.
- **AC-02.3** Bảng chi tiết có URL riêng (`?bookingId=123` trên trang đang mở); mở link → tự mở chi tiết. Mã sai định dạng hoặc không tồn tại → "Không tìm thấy đơn", danh sách vẫn hiện. Bảng đóng bằng nút "Đóng" hoặc `Esc`; focus trả về dòng (hoặc khối trên lịch) của đơn nếu đơn đó có trên trang đang hiện, ngược lại về `h1` của trang (ví dụ mở từ link `?bookingId=` mà đơn không thuộc trang hiện tại) (Q-QA-06).
- **AC-02.4** (tải / lỗi) Đang tải → skeleton trong bảng; lỗi → "Không tải được chi tiết đơn" kèm "Thử lại".

### US-03: Huỷ đơn thay khách
**Là** Quản lý, **tôi muốn** huỷ đơn thay khách (khách gọi điện báo nghỉ, sân hỏng, khách giữ sân hàng loạt) **để** trả sân cho người khác.

- **AC-03.1** Given đơn #123 "Đã xác nhận", bắt đầu `18:00` Thứ Bảy 28/11/2026, bây giờ `09:00` cùng ngày (còn 9 giờ, quá hạn huỷ của khách) When bấm "Huỷ đơn" trong chi tiết Then hộp xác nhận "Huỷ đơn #123 của Nguyễn Văn An?" ghi sân, giờ, ô bắt buộc "Lý do huỷ" (Q2), nút "Huỷ đơn" và "Giữ lại"; nhập "Sân 1 hỏng lưới" và xác nhận → đơn "Đã huỷ", `cancelledBy = ADMIN`, lưu lý do và người huỷ; báo "Đã huỷ đơn #123"; danh sách và lịch tuần tải lại; khung giờ trống lại trên lưới đặt sân (BR-05, BR-06, BR-07).
- **AC-03.2** (lý do sai) Lý do trống, toàn khoảng trắng, dưới 5 hoặc trên 300 ký tự → "Lý do huỷ cần từ 5 đến 300 ký tự", không gửi đi; API → 400. Độ dài đếm như BR-06 (Q-QA-04), giống nhau ở API, kiểm tra form và bộ đếm "n/300" dưới ô lý do. Lý do có ký tự điều khiển / ẩn / chưa gán (ví dụ U+200B, U+FFFF) hoặc từ 4 dấu kết hợp liên tiếp ("Zalgo") → "Lý do huỷ chứa ký tự không hợp lệ"; `"abcd"` + 1 dấu kết hợp (hiện 4 chữ) → lỗi độ dài; tiếng Việt có dấu, emoji vẫn hợp lệ (BR-06, review bảo mật T-3 / BUG-02).
- **AC-03.3** (không huỷ được) Đơn "Đã nhận sân" (`CHECKED_IN`) hoặc đã tới giờ bắt đầu (`startAt ≤ bây giờ`, kể cả chưa check-in) → không có nút "Huỷ đơn"; gọi thẳng API → 422 `BOOKING_NOT_CANCELLABLE` "Đơn này không thể huỷ" (Q1, Q3). Đơn "Đã huỷ" → 409 `BOOKING_ALREADY_CANCELLED` "Đơn này đã được huỷ trước đó". Đơn không tồn tại → 404 "Không tìm thấy đơn". Mỗi lỗi: đơn không đổi, chi tiết tải lại.
- **AC-03.4** (đồng thời) Quản lý huỷ cùng lúc khách tự huỷ, nhân viên check-in, hoặc Quản lý khác huỷ cùng đơn → đúng 1 thao tác thành công; Quản lý thua nhận lỗi theo trạng thái mới (409 / 422 như AC-03.3), không lỗi 500 (BR-07, ADR-0009).
- **AC-03.5** (bấm 2 lần / lỗi mạng) Đang gửi → nút khoá, hiện "Đang huỷ…"; lỗi mạng / 500 → "Không huỷ được đơn, vui lòng thử lại", ô lý do giữ nguyên nội dung.
- **AC-03.6** Given khách mở `/account/bookings` sau khi bị huỷ hộ Then đơn nằm tab "Đã huỷ" với ghi chú "Sân đã huỷ đơn này: Sân 1 hỏng lưới" (Q4); khách được đặt lại (hạn mức 10 đơn giảm ngay, my-account BR-08).
- **AC-03.7** (tài khoản demo – review bảo mật TB-1, thay một phần Q18) Given Quản lý demo When huỷ đơn của một trong 4 tài khoản seed (`admin@`, `staff@`, `customer@`, `khach2@demo.local`) Then huỷ được như AC-03.1. When huỷ đơn của khách khác Then 403 `DEMO_ACCOUNT_READONLY` "Tài khoản demo không được huỷ đơn này", đơn không đổi. Đơn không tồn tại → vẫn 404 (thứ tự lỗi BR-07).
- **AC-03.8** (quá nhiều lần – review bảo mật TB-1) Given một tài khoản Quản lý đã gửi 30 yêu cầu huỷ hộ (cộng chung huỷ đơn và huỷ chuỗi, mọi kết quả) trong 15 phút When gửi yêu cầu thứ 31 Then 429 `TOO_MANY_REQUESTS` "Bạn huỷ đơn quá nhiều lần, vui lòng thử lại sau 15 phút", không đổi đơn nào; Quản lý khác vẫn huỷ được (BR-14).

### US-04: Huỷ phần còn lại của chuỗi định kỳ thay khách
**Là** Quản lý, **tôi muốn** huỷ một lần mọi buổi chưa diễn ra của một chuỗi định kỳ **để** xử lý khách giữ sân dài hạn rồi bỏ, hoặc giữ sân hàng loạt (recurring-booking TL-12, C-1).

- **AC-04.1** Given chuỗi #12 có 8 buổi Thứ Ba: 2 buổi đã qua (1 trong đó đã huỷ lẻ), buổi 24/11 bắt đầu sau 3 giờ, 5 buổi sau (01/12 – 29/12), chưa buổi nào trong 6 buổi này bị huỷ (TL-16) When trong chi tiết một buổi của chuỗi bấm "Huỷ các buổi còn lại của chuỗi" Then hộp xác nhận "Huỷ chuỗi định kỳ #12?" ghi "Sẽ huỷ 6 buổi (24/11/2026 – 29/12/2026)", ô bắt buộc "Lý do huỷ"; xác nhận → 6 buổi `PENDING` / `CONFIRMED` chưa bắt đầu chuyển "Đã huỷ" cùng lúc với cùng lý do; buổi đã qua, đã check-in, đã huỷ giữ nguyên; báo "Đã huỷ 6 buổi của chuỗi #12" (BR-09, Q5). Nút hiện khi chuỗi còn buổi huỷ được (`cancellableCount > 0`), **kể cả** khi mở chi tiết từ một buổi đã huỷ hoặc đã qua của chuỗi (Q-QA-07).
- **AC-04.2** (không còn gì để huỷ) Mọi buổi còn lại đã bắt đầu, đã check-in hoặc đã huỷ (`cancellableCount = 0`) → không có nút; gọi thẳng API → 422 `NOTHING_TO_CANCEL` "Chuỗi không còn buổi nào huỷ được", không đổi gì.
- **AC-04.3** (đồng thời) Huỷ chuỗi song song với khách huỷ một buổi / cả chuỗi hoặc nhân viên check-in → mỗi buổi chỉ đổi trạng thái một lần, không lỗi 500; kết quả báo đúng số buổi thực sự bị huỷ.
- **AC-04.4** Sau khi huỷ, chuỗi không còn buổi chưa huỷ chưa kết thúc → khách được trả lại hạn mức chuỗi (recurring-booking BR-08, BR-13). Buổi **đang diễn ra** (đã bắt đầu, chưa kết thúc) không bị huỷ, nên chuỗi vẫn "đang hoạt động" (giữ hạn mức 3 chuỗi) tới khi buổi đó kết thúc (TL-15).
- **AC-04.5** (tài khoản demo – review bảo mật TB-1) Quản lý demo huỷ chuỗi của tài khoản seed → như AC-04.1; chuỗi của khách khác → 403 "Tài khoản demo không được huỷ đơn này", không buổi nào đổi. Lượt gọi tính chung rate limit AC-03.8.

### US-05: Xem lịch tuần của toàn bộ sân
**Là** Quản lý, **tôi muốn** xem lịch cả tuần của các sân trong một cụm **để** biết sân nào đông, sân nào trống và phát hiện đơn bất thường.

- **AC-05.1** Given hôm nay Thứ Hai 23/11/2026 When mở `/admin/calendar` Then thấy `h1` "Lịch tổng", cụm sân đầu tiên (theo tên, đang hoạt động) được chọn sẵn, tuần **Thứ Hai 23/11 – Chủ Nhật 29/11/2026** (Q12, Q13). Màn hình ≥ 1024px: bảng hàng = sân con, cột = 7 ngày; mỗi ô liệt kê các đơn chưa huỷ theo giờ ("18:00 – 19:30 · Nguyễn Văn An"), màu theo trạng thái kèm chữ; cột hôm nay được tô nổi (BR-10).
- **AC-05.2** (375px) Trên điện thoại hiện dải 7 nút ngày (T2 23 … CN 29), mặc định hôm nay nếu thuộc tuần đang xem, ngược lại Thứ Hai; bên dưới là lưới sân × giờ của ngày đã chọn, giống lưới `/staff` (ô 30 phút, cột giờ dính, cuộn ngang) (Q14).
- **AC-05.3** Nút "Tuần trước", "Tuần sau", "Tuần này" và ô chọn cụm; cụm và tuần nằm trên URL (`?venueId=2&week=2026-11-23`); `week` không phải Thứ Hai → tự lùi về Thứ Hai của tuần đó (cả giao diện và API: API trả 200 kèm `weekStart`, TL-17); sai định dạng hoặc ngoài 01/01/2000–31/12/2099 → giao diện dùng tuần này, gọi thẳng API → 400 "Ngày không hợp lệ" (Q15, Q-QA-05).
- **AC-05.4** Bấm một đơn trên lịch → mở cùng bảng chi tiết US-02 (có nút huỷ US-03 nếu huỷ được); huỷ xong lịch tải lại, khối đơn biến mất.
- **AC-05.5** Đầu trang hiện tóm tắt tuần của cụm: số đơn chưa huỷ, số đã nhận sân, tổng tiền đơn chưa huỷ (`Decimal`, chỉ để tham khảo, không phải doanh thu) (Q16).
- **AC-05.6** (rỗng / tải / lỗi) Cụm chưa có sân con → "Cụm sân này chưa có sân con"; tuần không có đơn → lưới trống kèm "Tuần này chưa có đơn nào ở cụm này"; chưa có cụm nào → "Chưa có cụm sân" kèm link `/admin/venues`; đang tải → skeleton lưới; lỗi → "Không tải được lịch" kèm "Thử lại".

## 2. Quy tắc nghiệp vụ

| Mã | Quy tắc |
| --- | --- |
| BR-01 | **Quyền:** mọi API của chức năng dùng `requireAuth` + `requireRole(ADMIN)`; chưa đăng nhập → 401, vai trò khác → 403. Quản lý thấy mọi cụm, mọi đơn (kể cả cụm / sân con đã ngừng hoạt động). Trang `/admin/*` có `robots: { index: false }`. Nhân viên **không** dùng các API này (staff-schedule BR-14). |
| BR-02 | **Dữ liệu gửi lên** qua `validate(schema)`: bộ lọc ở query; khi huỷ chỉ nhận mã đơn / mã chuỗi (số nguyên dương) và `reason`. Không nhận `status`, `cancelledBy`, người huỷ, giá từ dữ liệu gửi lên; người huỷ lấy từ phiên. |
| BR-03 | **Bộ lọc danh sách:** khoảng ngày `from`–`to` theo **ngày lịch giờ VN** (đơn có `startAt` trong `[00:00 from, 24:00 to)` giờ VN), mặc định hôm nay → hôm nay + 6; chỉ có `to` → `from = to − 6` (Q-QA-02); tối đa **92 ngày** (Q9); `from` / `to` chỉ nhận 2000-01-01..2099-12-31, ngoài khoảng → 400 "Ngày không hợp lệ" (Q-QA-05); cụm; sân con (thuộc cụm đã chọn); trạng thái (một trong 4, hoặc tất cả); khách: cắt khoảng trắng hai đầu và gộp khoảng trắng liên tiếp thành một rồi mới đếm 2–100 ký tự (API và web, Q-QA-08), khớp một phần họ tên / email / số điện thoại (Q7); chuẩn hoá số điện thoại chỉ khi chuỗi bắt đầu `+84` hoặc là đúng 11 chữ số dạng `84xxxxxxxxx` → thay `+84` / `84` bằng `0` (ví dụ `+84912…`, `84912345678` → `0912…`); trường hợp khác (như `84912`) giữ nguyên (Q-QA-03); mã đơn (tham số `id`, khác `bookingId` của bảng chi tiết – TL-1): khớp chính xác, bỏ qua bộ lọc khác (Q8); sân con mà không có cụm → API 400 (TL-12); `recurringId`: mọi buổi của chuỗi, bỏ qua khoảng ngày. Sắp xếp: giờ bắt đầu tăng dần (mặc định) hoặc giảm dần, cùng giờ thì theo mã đơn; chưa làm "Mới đặt nhất" (Q6, TL-11). Danh sách chỉ trả họ tên + số điện thoại khách, email chỉ ở chi tiết (TL-13). |
| BR-04 | **Phân trang:** ở cả API và giao diện, **20 đơn / trang**, trả tổng số đơn khớp; `page` vượt số trang → danh sách rỗng (API 200, `data: []`, tổng vẫn đúng; không kẹp về trang cuối như "Đơn của tôi") kèm nút về trang 1 (TL-4). Tham số URL sai ở giao diện → bỏ tham số đó; gọi thẳng API với tham số sai → 400, kể cả khi có `id` / `recurringId` (các tham số khác vẫn được kiểm tra dù bị bỏ qua khi lọc, Q-QA-01); riêng `week` không phải Thứ Hai → API tự lùi về Thứ Hai (200) (TL-17); `week` ngoài 2000-01-01..2099-12-31 → 400 (Q-QA-05). |
| BR-05 | **Điều kiện Quản lý huỷ hộ** (Q1, Q3): đơn `PENDING` hoặc `CONFIRMED` và `bây giờ < startAt` (giờ máy chủ, so tới mili giây). **Không** áp quy tắc 24 giờ của khách. Đơn `CHECKED_IN`, đơn đã bắt đầu / đã qua, đơn `CANCELLED` không huỷ được. Cụm / sân con ngừng hoạt động không ảnh hưởng. |
| BR-06 | **Lý do huỷ bắt buộc** (Q2): 5–300 ký tự, đếm bằng `.length` của chuỗi sau khi chuẩn hoá (cắt khoảng trắng hai đầu, gộp xuống dòng thành dấu cách, chuẩn hoá Unicode NFC); API, kiểm tra form và bộ đếm "n/300" dùng cùng cách đếm (Q-QA-04). **Bổ sung sau review bảo mật (T-3, BUG-02):** chặn ký tự điều khiển / định dạng ẩn / surrogate lẻ / vùng dùng riêng / chưa gán (`\p{C}`) và từ **4** dấu kết hợp liên tiếp → "Lý do huỷ chứa ký tự không hợp lệ"; mức tối thiểu 5 **không tính dấu kết hợp**, mức tối đa 300 đếm cả dấu (khớp cột 300 ký tự và bộ đếm "n/300"); API và form kiểm giống nhau. Lưu vào đơn (cột `cancel_reason`); một dòng văn bản thuần, xuống dòng gộp thành dấu cách; hộp xác nhận nhắc "Khách sẽ thấy lý do này trong Đơn của tôi" (TL-7). Khách thấy lý do trong "Đơn của tôi" (Q4). Khách tự huỷ không ghi lý do và người huỷ (`cancel_reason`, `cancelled_by_id` = `NULL`) (TL-8). |
| BR-07 | **Cách ghi khi huỷ (ADR-0009):** một câu `UPDATE` có điều kiện, autocommit, không khoá `courts` / `users`, không JOIN bảng khác; ghi `status = CANCELLED`, `cancelledAt` (UTC), `cancelledBy = ADMIN`, lý do, id Quản lý huỷ (cột `INT` thường, không khoá ngoại – Q17). 0 dòng đổi → đọc lại để phân loại lỗi theo thứ tự: (1) mã sai định dạng / lý do sai → 400; (2) không tồn tại → 404 `NOT_FOUND`; (3) đã huỷ → 409 `BOOKING_ALREADY_CANCELLED`; (4) `CHECKED_IN` hoặc `startAt ≤ bây giờ` → 422 `BOOKING_NOT_CANCELLABLE`. Với tài khoản demo, kiểm tra chủ đơn (BR-14) nằm giữa 404 và 409: 400 → 404 → 403 `DEMO_ACCOUNT_READONLY` → 409 / 422. Dùng chung hàm huỷ của bước 6 với `actor` khác. Tên mã do Tech Lead chốt. |
| BR-08 | **Chi tiết đơn:** thông tin như AC-02.1; người check-in hiện họ tên theo `checkedInById` (tài khoản đã xoá → bỏ "bởi …", staff-schedule BR-07); người huỷ: "Khách" nếu `cancelledBy = CUSTOMER`, "Quản lý <tên>" nếu `ADMIN`. Không trả mật khẩu, `tokenVersion`. Đơn huỷ trước khi có chức năng này (không có lý do / người huỷ) → chỉ hiện "Huỷ lúc … bởi Khách / Quản lý". |
| BR-09 | **Huỷ phần còn lại của chuỗi** (Q5): một câu `UPDATE` có điều kiện chuyển `CANCELLED` mọi buổi của chuỗi đang `PENDING` / `CONFIRMED` và `startAt > bây giờ`, cùng lý do, `cancelledBy = ADMIN`; không buổi nào đổi → 422 `NOTHING_TO_CANCEL`. Trả về số buổi đã huỷ. Dòng `recurring_bookings` không xoá; trạng thái chuỗi vẫn suy ra (recurring-booking BR-08). |
| BR-10 | **Lịch tuần:** một cụm mỗi lần (Q12); tuần từ **00:00 Thứ Hai đến 24:00 Chủ Nhật giờ VN** (Q13); hiện sân con đang hoạt động sắp theo tên, cộng sân con đã ngừng nếu tuần đó có đơn chưa huỷ (nhãn "Ngừng hoạt động"); chỉ hiện đơn chưa huỷ (`PENDING`, `CONFIRMED`, `CHECKED_IN`) (Q16); API trả đúng 7 ngày một lần, không giới hạn tuần quá khứ / tương lai (Q15). Màu nhãn trạng thái như my-account BR-04, luôn kèm chữ. |
| BR-11 | **Sau khi huỷ hộ:** khung giờ trống lại ngay (lưới công khai ISR có thể chậm tới hết `revalidate`, ADR-0006); hạn mức 10 đơn / 3 chuỗi của khách trả lại theo quy tắc hiện có; không hoàn tiền (trả tại sân); không gửi email ở bước này (bước 12). |
| BR-12 | **Hiển thị:** trạng thái tiếng Việt theo my-account BR-04 ("Chờ xác nhận", "Đã xác nhận", "Đã nhận sân", "Đã huỷ"); ngày `dd/MM/yyyy` kèm thứ, giờ 24h giờ VN, `24:00` cho đơn kết thúc nửa đêm; tiền `450.000 ₫`; số điện thoại nhóm `0901 234 567`; dùng hàm trong `web/src/lib/format.ts`. |
| BR-13 | **Giao diện:** 375px trước: danh sách đơn dạng thẻ trên điện thoại, bảng trên máy tính; bộ lọc gập trong nút "Bộ lọc" ở điện thoại; bảng chi tiết và hộp xác nhận dùng được bằng bàn phím (`Esc` đóng / "Giữ lại"); input có `label`; vùng bấm ≥ 44px; đủ 4 trạng thái; lỗi tiếng Việt theo `error.code` (bảng dưới). |
| BR-14 | **Giới hạn yêu cầu và tài khoản demo** (sửa theo review bảo mật TB-1, 2026-11-23): API xem dùng rate limit chung (300 yêu cầu / 15 phút / IP). Hai route huỷ hộ (một đơn, chuỗi) thêm rate limit riêng **30 lần / 15 phút / tài khoản**, một bộ đếm chung cho cả 2 route, đếm mọi kết quả (kể cả lỗi), chỉ áp sau khi đã qua kiểm tra vai trò Quản lý; vượt → 429 `TOO_MANY_REQUESTS`. Tài khoản Quản lý demo (`DEMO_READONLY_EMAILS`) chỉ huỷ hộ được đơn / chuỗi của **4 tài khoản seed** (`admin@demo.local`, `staff@demo.local`, `customer@demo.local`, `khach2@demo.local` – danh sách cố định, không xét theo đuôi email); đơn / chuỗi của khách khác → 403 `DEMO_ACCOUNT_READONLY` "Tài khoản demo không được huỷ đơn này". `DEMO_READONLY_EMAILS` rỗng (máy dev, test) → không chặn (thay một phần Q18). |
| BR-15 | **Che liên hệ với người xem demo** (review bảo mật C-1): người xem là tài khoản trong `DEMO_READONLY_EMAILS` → số điện thoại và email của khách **không phải tài khoản seed** bị che ở danh sách, chi tiết, lịch tuần và lịch nhân viên `/staff`: SĐT giữ 2 số đầu + 2 số cuối (`0901234512` → `09******12`, dưới 6 ký tự che hết), email giữ ký tự đầu + tên miền (`nguyen.an@gmail.com` → `n***@gmail.com`); họ tên không che. Giao diện hiện chuỗi đã che nguyên văn (không định dạng lại, không link `tel:` / `mailto:`) kèm "Đã ẩn trên bản demo". Tìm "Khách" của người xem demo: họ tên khớp mọi khách, email / SĐT **chỉ** khớp tài khoản seed (tránh dò dần ra liên hệ đã che). Người xem không phải demo → không che, không đổi cách tìm. |

Thông báo theo mã lỗi (BR-13):

| Mã | Thông báo |
| --- | --- |
| `BOOKING_NOT_CANCELLABLE` | Đơn này không thể huỷ |
| `BOOKING_ALREADY_CANCELLED` | Đơn này đã được huỷ trước đó |
| `NOTHING_TO_CANCEL` | Chuỗi không còn buổi nào huỷ được |
| `NOT_FOUND` | Không tìm thấy đơn |
| 400 `BAD_REQUEST` | Câu lỗi theo từng ô (AC-01.4, AC-03.2) |
| 401 | Chuyển `/login` rồi quay lại trang đang mở |
| 403 `FORBIDDEN` | Bạn không có quyền xem trang này |
| 403 `DEMO_ACCOUNT_READONLY` (huỷ hộ) | Tài khoản demo không được huỷ đơn này |
| 429 `TOO_MANY_REQUESTS` (huỷ hộ) | Bạn huỷ đơn quá nhiều lần, vui lòng thử lại sau 15 phút |
| lỗi mạng / 500 | Không tải được … / Không huỷ được đơn, vui lòng thử lại |

**Ngoài phạm vi:** Quản lý đặt hộ, sửa đơn (đổi giờ / đổi sân / đổi giá), khôi phục đơn đã huỷ, hoàn tác check-in, đánh dấu vắng mặt; kéo thả trên lịch; khoá tài khoản khách (bước 10); email báo huỷ cho khách (bước 12); thống kê doanh thu, tỷ lệ lấp đầy (bước 13); xuất Excel / CSV; real-time (bản 2); hoàn tiền (bản 2).

## 3. Sơ đồ luồng

Luồng chính: Quản lý tìm đơn và huỷ hộ (từ `/admin/bookings` hoặc `/admin/calendar`).

```mermaid
flowchart TD
    A[Mở /admin/bookings hoặc /admin/calendar] --> B{Đã đăng nhập?}
    B -- Chưa --> B1[Chuyển /login, quay lại đúng URL] --> A
    B -- Rồi --> C{Vai trò Quản lý?}
    C -- Không --> C1[Trang Không có quyền / API 403]
    C -- Có --> D{Bộ lọc hợp lệ?}
    D -- Không --> D1[Báo lỗi dưới ô, không gửi]
    D -- Có --> E[Tải danh sách 20 đơn / trang hoặc lịch 7 ngày]
    E -- Lỗi --> E1[Không tải được + Thử lại] --> E
    E -- Rỗng --> E2[Không có đơn phù hợp + Xoá bộ lọc]
    E -- Có dữ liệu --> F[Bấm đơn → bảng chi tiết]
    F --> G{PENDING / CONFIRMED và chưa tới giờ bắt đầu?}
    G -- Không --> G1[Không có nút Huỷ đơn]
    G -- Có --> H[Huỷ đơn / Huỷ các buổi còn lại của chuỗi → hộp xác nhận]
    H -- Giữ lại --> F
    H --> R{Quá 30 lần huỷ / 15 phút?}
    R -- Có --> R1[429 Bạn huỷ đơn quá nhiều lần]
    R -- Không --> I{Lý do hợp lệ 5–300 ký tự, không ký tự lạ?}
    I -- Không --> I1[Lý do huỷ cần từ 5 đến 300 ký tự / chứa ký tự không hợp lệ]
    I -- Có --> M{Tài khoản demo và đơn không thuộc tài khoản seed?}
    M -- Có --> M1[403 Tài khoản demo không được huỷ đơn này]
    M -- Không --> J[Máy chủ: UPDATE có điều kiện, cancelledBy = ADMIN]
    J -- Đổi ≥ 1 dòng --> K[Báo Đã huỷ, tải lại danh sách / lịch, khung giờ trống lại]
    J -- 0 dòng --> L{Đọc lại đơn}
    L -- Không tồn tại --> L1[404 Không tìm thấy đơn]
    L -- Đã huỷ --> L2[409 Đơn này đã được huỷ trước đó]
    L -- Đã check-in / đã bắt đầu --> L3[422 Đơn này không thể huỷ]
    L -- Chuỗi không còn buổi --> L4[422 Chuỗi không còn buổi nào huỷ được]
    L1 & L2 & L3 & L4 --> F
```

## 4. Câu hỏi mở

**Đã chốt 2026-11-23:** chủ dự án duyệt Q1–Q19 theo đúng đề xuất mặc định bên dưới (phương án khác ghi kèm không chọn). Riêng Q6: chưa làm "Mới đặt nhất" (TL-11).

- [x] **Q1 – Quản lý huỷ hộ có bỏ qua quy tắc 24 giờ?** Đề xuất: **có**, huỷ được tới trước giờ bắt đầu (`bây giờ < startAt`). Lý do: khách gọi điện báo nghỉ trong ngày, sân hỏng đột xuất.
- [x] **Q2 – Lý do huỷ có bắt buộc?** Schema chưa có cột. Đề xuất: **bắt buộc**, 5–300 ký tự; Tech Lead thêm cột `cancel_reason` vào `bookings` (khách tự huỷ vẫn không cần lý do, my-account Q2).
- [x] **Q3 – Huỷ được đơn `CHECKED_IN` / đơn đã bắt đầu / đã qua?** Đề xuất: **không** (giữ điều kiện `status IN (PENDING, CONFIRMED)` theo staff-schedule BR-09 / TL-13, thêm `startAt > bây giờ`). Khách đến muộn hay vắng mặt để nguyên; "vắng mặt" ngoài phạm vi bản 1.
- [x] **Q4 – Khách có thấy lý do khi bị huỷ hộ?** Đề xuất: **có**, thẻ đơn ở tab "Đã huỷ" của `/account/bookings` ghi "Sân đã huỷ đơn này: <lý do>" (sửa nhỏ ở màn hình bước 6). Phương án khác: chỉ ghi "Sân đã huỷ đơn này", không lộ lý do nội bộ.
- [x] **Q5 – Huỷ chuỗi thay khách?** Đề xuất: **có**, nút "Huỷ các buổi còn lại của chuỗi" = huỷ mọi buổi `PENDING` / `CONFIRMED` chưa bắt đầu (không áp 24 giờ, như Q1). Không làm "huỷ từ buổi X trở đi" (Quản lý huỷ lẻ từng buổi nếu cần).
- [x] **Q6 – Sắp xếp danh sách?** Đề xuất: theo **giờ bắt đầu**, mặc định tăng dần, có lựa chọn giảm dần; thêm "Mới đặt nhất" (theo `createdAt` giảm dần) nếu chủ dự án muốn theo dõi đơn vừa vào.
- [x] **Q7 – Tìm theo khách bằng gì?** Đề xuất: một ô "Khách" khớp một phần họ tên, email hoặc số điện thoại (2–100 ký tự). Không phân biệt dấu tiếng Việt chỉ khi collation MySQL hỗ trợ sẵn – Tech Lead xác nhận. → TL-6: `utf8mb4_unicode_ci` bỏ qua hoa thường và phần lớn dấu, "d" có thể không khớp "đ" (BE viết test chốt).
- [x] **Q8 – Tìm theo mã đơn?** Đề xuất: ô "Mã đơn" riêng, khớp chính xác và **bỏ qua** các bộ lọc khác (Quản lý thường nhận mã từ khách qua điện thoại).
- [x] **Q9 – Giới hạn khoảng ngày và kích thước trang?** Đề xuất: khoảng ngày tối đa **92 ngày** (đủ cho chuỗi 12 tuần), **20 đơn / trang**, không cho chọn kích thước trang.
- [x] **Q10 – Chi tiết đơn: bảng trượt hay trang riêng?** Đề xuất: **bảng trượt (sheet) trên cùng trang**, có `?bookingId=` trên URL để chia sẻ link; không làm `/admin/bookings/[id]` (không có trong `plan.md`).
- [x] **Q11 – Quản lý thấy email khách?** Đề xuất: **có** (Quản lý cần liên hệ khách; Nhân viên vẫn không thấy, staff-schedule BR-04).
- [x] **Q12 – Lịch tuần theo một cụm hay toàn bộ sân?** Roadmap ghi "toàn bộ sân". Đề xuất: **một cụm mỗi lần** (có ô chọn cụm), vì gộp mọi cụm thành bảng quá dài trên điện thoại; mặc định cụm đầu tiên theo tên.
- [x] **Q13 – Tuần bắt đầu thứ mấy?** Đề xuất: **Thứ Hai** (thói quen Việt Nam).
- [x] **Q14 – Lịch tuần trên điện thoại 375px?** Đề xuất: **chọn ngày trong tuần → lưới sân × giờ của ngày đó**, tái dùng lưới `/staff`; máy tính ≥ 1024px xem bảng sân × 7 ngày. Phương án khác: chỉ dùng một giao diện "chọn ngày + lưới sân × giờ" cho mọi kích thước (ít code hơn, nhưng không thấy cả tuần một lúc).
- [x] **Q15 – Xem được tuần nào?** Đề xuất: **không giới hạn** tuần trước / sau (API chỉ trả 7 ngày mỗi lần nên không tốn).
- [x] **Q16 – Lịch tuần có hiện đơn đã huỷ và tóm tắt tiền?** Đề xuất: **không hiện đơn đã huỷ** (xem ở danh sách); tóm tắt tuần gồm số đơn, số đã nhận sân, tổng tiền đơn chưa huỷ ghi rõ "tạm tính" – thống kê doanh thu thật để bước 13. Nếu muốn gọn: bỏ tổng tiền.
- [x] **Q17 – Lưu Quản lý nào đã huỷ?** Đề xuất: **có**, thêm cột `cancelled_by_id` (`INT` thường, không khoá ngoại, như `checked_in_by_id` – ADR-0009, ADR-0011); Tech Lead quyết có cần ghi chú vào ADR-0009 không. → TL-9: bổ sung đoạn vào ADR-0009, không ADR mới.
- [x] **Q18 – Tài khoản Quản lý demo trên bản công khai có được huỷ hộ?** `DEMO_READONLY_EMAILS` hiện chỉ chặn đổi hồ sơ / mật khẩu. Đề xuất: **được huỷ** (để nhà tuyển dụng thử chức năng; seed chạy lại được). Phương án khác: chặn 403 `DEMO_ACCOUNT_READONLY` để người thử không huỷ đơn của nhau. → **Thay một phần 2026-11-23** (review bảo mật TB-1, C-1): demo chỉ huỷ hộ đơn / chuỗi của 4 tài khoản seed, không thấy liên hệ khách thật, rate limit huỷ hộ 30 lần / 15 phút / tài khoản (BR-14, BR-15).
- [x] **Q19 – Báo khách khi bị huỷ hộ?** Đề xuất: bước này **chưa gửi**; bước 12 (email) thêm email "Sân đã huỷ đơn của bạn" kèm lý do.

## 5. Câu hỏi QA đã chốt

Chủ dự án chốt 2026-11-23 theo đề xuất mặc định của QA (`test-cases.md`); đã sửa AC / BR tương ứng.

| Mã | Quyết định | Sửa ở |
| --- | --- | --- |
| Q-QA-01 | Có `id` / `recurringId` mà tham số khác sai → API vẫn 400; giao diện bỏ tham số sai trước khi gọi (lọc mềm) | AC-01.3, AC-01.4, BR-04 |
| Q-QA-02 | Có `to` mà không có `from` → `from = to − 6` | AC-01.3, BR-03 |
| Q-QA-03 | Ô "Khách" chỉ chuẩn hoá `+84…` hoặc đúng 11 chữ số dạng `84xxxxxxxxx` sang `0…`; `84912` giữ nguyên | BR-03 |
| Q-QA-04 | Độ dài lý do 5–300 đếm `.length` sau chuẩn hoá (trim, gộp xuống dòng, NFC), giống nhau ở API, form và bộ đếm "n/300" | AC-03.2, BR-06 |
| Q-QA-05 | `week` / `from` / `to` chỉ nhận 2000-01-01..2099-12-31; ngoài khoảng → 400 "Ngày không hợp lệ" | AC-01.3, AC-01.4, AC-05.3, BR-03, BR-04 |
| Q-QA-06 | Đóng bảng chi tiết → focus về dòng / khối của đơn nếu có trên trang, không thì về `h1` | AC-02.3 |
| Q-QA-07 | Nút "Huỷ các buổi còn lại của chuỗi" vẫn hiện trong chi tiết buổi đã huỷ / đã qua khi `cancellableCount > 0` | AC-04.1, AC-04.2 |
| Q-QA-08 | Ô "Khách" trim + gộp khoảng trắng liên tiếp trước khi đếm 2–100 ký tự (API và web) | AC-01.4, BR-03 |
