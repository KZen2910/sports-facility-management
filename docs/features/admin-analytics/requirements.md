# Yêu cầu: Trang thống kê admin (doanh thu, chi phí, lợi nhuận)

- **Slug:** `admin-analytics` · **Trạng thái:** Đã duyệt (2026-12-14, Q1–Q14 theo đề xuất) · **Màn hình:** `/admin/analytics` "Thống kê" (biểu đồ, chỉ số) và `/admin/analytics/expenses` "Chi phí" **[Đề xuất Q1]**; thêm mục "Thống kê" vào menu `/admin` ngay sau "Tổng quan". Không Figma, dùng khung `/admin` của `ui-shell`.
- **Nguồn:** yêu cầu chủ dự án 2026-12-14: "trang thống kê có sơ đồ đầy đủ, thống kê chi tiết từng ngày, từng tuần, tháng, doanh thu, lợi nhuận". Đã chốt trước: **lợi nhuận = doanh thu − chi phí**, chi phí do Quản lý nhập theo **tháng** và **cụm sân**.
- **Liên quan (phải khớp, không định nghĩa lại):** admin-dashboard BR-02 (đơn tính doanh thu), BR-03 (kỳ theo ngày chơi giờ VN, đơn sân / cụm ngừng vẫn tính), BR-04 (cách tính và hiện % so với kỳ trước), BR-06 (tỷ lệ lấp đầy), BR-13 (cách đo hiệu năng); excel-export BR-05 (ô số, ô ngày), BR-06 (chống công thức), BR-08 (giới hạn xuất); people BR-12 (tài khoản demo, `DEMO_ACCOUNT_READONLY`); admin-bookings BR-03 (ngày 2000–2099). Tiền `Decimal(12,0)` VND, không `Float`; lưu UTC, ranh giới ngày / tuần / tháng theo Asia/Ho_Chi_Minh.
- **Khác với `/admin` (Tổng quan):** Tổng quan trả lời "hôm nay / tuần này / tháng này thế nào" (3 kỳ cố định, lấp đầy 7 / 30 ngày). Trang Thống kê trả lời "một khoảng bất kỳ, chia theo ngày / tuần / tháng, theo cụm / môn / sân, lãi hay lỗ". Trang Tổng quan **không đổi** trong chức năng này.
- Ví dụ lấy "bây giờ" là **Thứ Hai 14/12/2026 10:00 giờ VN**: tuần này 14/12 – 20/12, tháng này 01/12 – 31/12.

**Từ ngữ:** "Đơn tính doanh thu" = đơn `CONFIRMED` hoặc `CHECKED_IN` (admin-dashboard BR-02). "Kỳ" = khoảng ngày đang xem. "Độ chia" = mỗi điểm trên biểu đồ theo thời gian là 1 ngày, 1 tuần hoặc 1 tháng. "Cụm – tháng" = một cụm sân trong một tháng lịch, đơn vị nhập chi phí.

## 1. User story và tiêu chí chấp nhận

### US-01: Chọn kỳ và độ chia, xem chỉ số tổng
**Là** Quản lý, **tôi muốn** chọn một khoảng ngày và xem theo ngày / tuần / tháng **để** biết tình hình kinh doanh của bất kỳ giai đoạn nào, không chỉ hôm nay / tuần này / tháng này.

- **AC-01.1** Given mở `/admin/analytics` lần đầu Then kỳ mặc định "30 ngày gần nhất" (15/11 – 14/12), độ chia "Ngày"; `h1` "Thống kê"; URL thành `?from=2026-11-15&to=2026-12-14&group=day` (tải lại / gửi link giữ nguyên) **[Đề xuất Q2]**.
- **AC-01.2** Ô "Kỳ" có: 7 ngày gần nhất, 30 ngày gần nhất, Tuần này, Tuần trước, Tháng này, Tháng trước, Năm nay, Tuỳ chọn (Từ ngày – Đến ngày). Ô "Xem theo": Ngày / Tuần / Tháng. Chọn kỳ nhanh thì độ chia tự đặt theo BR-05 (người dùng đổi lại được trong giới hạn BR-05).
- **AC-01.3** Given kỳ 01/11 – 30/11 có 86 đơn tính doanh thu, tổng 12.450.000 ₫, 121,5 giờ, 4 đơn huỷ When xem Then hàng thẻ chỉ số hiện: **Doanh thu** 12.450.000 ₫ · **Số đơn** 86 · **Giờ đã bán** 121,5 giờ · **Giá trị trung bình / đơn** 144.767 ₫ · **Tỷ lệ lấp đầy** (BR-07) · **Tỷ lệ huỷ** 4% (4 / 90 đơn) · **Chi phí** · **Lợi nhuận** · **Biên lợi nhuận** (US-04). Số liệu "Doanh thu", "Số đơn" khớp đúng thẻ "Tháng này" trên `/admin` khi cùng tháng, cùng cụm (BR-02).
- **AC-01.4** Dưới thẻ Doanh thu ghi "Tạm tính theo ngày chơi, gồm đơn chưa diễn ra" (giống `/admin`); kỳ có ngày trong tương lai thì thêm nhãn "Gồm ngày chưa tới".
- **AC-01.5** (dữ liệu sai) "Đến ngày" trước "Từ ngày" → "Ngày kết thúc phải từ ngày bắt đầu trở đi"; khoảng > **366 ngày** → "Chỉ xem tối đa 366 ngày một lần"; ngày ngoài 01/01/2000 – 31/12/2099 → "Ngày không hợp lệ"; chọn "Ngày" cho khoảng > 92 ngày → ô "Ngày" bị khoá kèm gợi ý "Khoảng dài hơn 92 ngày, hãy xem theo tuần hoặc tháng". Không gửi request. Gọi thẳng API → 400 (BR-04, BR-05). URL có tham số sai → giao diện bỏ tham số sai, dùng mặc định (như admin-dashboard AC-04.2).
- **AC-01.6** (rỗng) Kỳ không có đơn → thẻ `0 ₫`, `0 đơn`, "Giá trị trung bình / đơn" và "Tỷ lệ huỷ" hiện "—" (không chia cho 0); biểu đồ vẫn đủ trục với giá trị 0 kèm "Chưa có đơn nào trong kỳ này". Hệ thống chưa có cụm sân → cả trang thay bằng "Chưa có cụm sân" + link "Thêm cụm sân".
- **AC-01.7** (không có quyền) Chưa đăng nhập → `/login`, đăng nhập xong quay lại đúng URL (kể cả query). Khách hàng / Nhân viên mở `/admin/analytics*` → trang "Không có quyền"; gọi thẳng API thống kê / chi phí → 403, không trả số liệu (BR-01) **[Đề xuất Q3]**.

### US-02: Xem biểu đồ đầy đủ
**Là** Quản lý, **tôi muốn** thấy biểu đồ doanh thu, chi phí, lợi nhuận theo thời gian và theo cụm / môn / sân / khung giờ **để** nhận ra xu hướng, ngày cao điểm, sân bán chạy, giờ vắng.

- **AC-02.1** **Biểu đồ theo thời gian:** mỗi điểm một ngày / tuần / tháng theo độ chia, cột "Doanh thu" và "Chi phí", đường "Lợi nhuận" (BR-08). Given kỳ 01/12 – 31/12 xem theo tuần Then có 5 điểm: `01/12 – 06/12 (một phần)`, `07/12 – 13/12`, `14/12 – 20/12`, `21/12 – 27/12`, `28/12 – 31/12 (một phần)` (tuần Thứ Hai – Chủ Nhật, cắt theo kỳ – BR-05). Điểm không có đơn ghi 0, không bỏ trống.
- **AC-02.2** **Doanh thu theo cụm sân**, **theo môn**, **theo sân con** (top 10 theo doanh thu, còn lại gộp "Khác"): thanh ngang sắp giảm dần, bằng nhau sắp theo tên tiếng Việt; mỗi thanh ghi tiền và % trên tổng. Tổng **tiền** mỗi biểu đồ (gồm cả "Khác") bằng đúng thẻ Doanh thu (BR-02); tổng % có thể là 99 hoặc 101 do làm tròn (QB-5).
- **AC-02.3** **Lấp đầy theo thứ × khung giờ** (bảng nhiệt 7 hàng Thứ Hai … Chủ Nhật × khung 60 phút): mỗi ô ghi % theo công thức admin-dashboard BR-06 tính riêng cho các ngày cùng thứ trong kỳ; ô "Đóng cửa" ghi chữ, không tô màu (BR-07); thứ không có ngày nào trong kỳ ghi "Không có ngày trong kỳ", không tô màu (QB-2) **[Đề xuất Q11]**.
- **AC-02.4** **Khách mới / khách quay lại** theo độ chia (cột chồng) kèm tổng trong kỳ: "Khách mới 12 · Khách quay lại 30" (BR-09).
- **AC-02.5** **Chi phí theo danh mục** (thanh ngang) – chỉ hiện khi không lọc theo môn (BR-12).
- **AC-02.6** (a11y) Mỗi biểu đồ có tiêu đề, chú giải bằng chữ (không chỉ màu), nút "Xem dạng bảng" mở bảng số liệu tương ứng; di chuột / chạm / dùng phím Tab vào một điểm thì hiện giá trị đầy đủ (`14/12 – 20/12: Doanh thu 3.200.000 ₫, Chi phí 7.000.000 ₫, Lợi nhuận −3.800.000 ₫`). Số âm luôn có dấu "−" và chữ "Lỗ", không chỉ đổi màu.
- **AC-02.7** (375px) Thẻ chỉ số xếp 2 cột; mọi biểu đồ rộng 100%, trang không cuộn ngang; biểu đồ theo thời gian quá 14 điểm được cuộn ngang **bên trong** khung biểu đồ; bảng nhiệt chuyển thành ô chọn "Thứ" + thanh ngang theo khung giờ. Vùng bấm ≥ 44px.
- **AC-02.8** (tải / lỗi) Mỗi khối (thẻ chỉ số, từng biểu đồ) có 4 trạng thái riêng: skeleton khi tải; lỗi → "Không tải được <tên khối>" + nút "Thử lại"; một khối lỗi không làm hỏng khối khác. Có "Cập nhật lúc HH:mm" và nút "Làm mới" (`aria-label`); không tự làm mới, không real-time.

### US-03: Lọc theo cụm sân và môn
**Là** Quản lý, **tôi muốn** lọc thống kê theo một cụm sân và / hoặc một môn **để** so sánh hiệu quả từng cụm, từng môn.

- **AC-03.1** Given chọn cụm "Sao Mai" và môn "Pickleball" Then mọi khối doanh thu, đơn, giờ, lấp đầy, huỷ, khách chỉ tính đơn của sân con thuộc cụm đó **và** môn đó; URL thêm `&venueId=2&sportId=3`. Mặc định "Tất cả cụm sân", "Tất cả môn". Ô cụm liệt kê cụm đang hoạt động trước, cụm ngừng sau kèm nhãn "Ngừng hoạt động" (như admin-dashboard BR-08).
- **AC-03.2** Lọc theo cụm → chi phí, lợi nhuận chỉ tính chi phí của cụm đó. Lọc theo môn → ẩn thẻ Chi phí, Lợi nhuận, Biên lợi nhuận và biểu đồ chi phí, thay bằng ghi chú "Chi phí nhập theo cụm sân nên không tính lợi nhuận theo môn" (BR-12) **[Đề xuất Q6]**.
- **AC-03.3** (lỗi) `venueId` / `sportId` không tồn tại → giao diện về "Tất cả" kèm "Không tìm thấy cụm sân / môn, đang hiện tất cả"; API 404 `VENUE_NOT_FOUND` / `SPORT_NOT_FOUND`; sai định dạng → 400.
- **AC-03.4** Cụm / môn có trong bộ lọc nhưng không có sân con nào khớp (ví dụ cụm Sao Mai không có sân bóng đá) → khối lấp đầy hiện "Không có sân con phù hợp bộ lọc"; các khối doanh thu hiện 0.

### US-04: Xem lợi nhuận và so sánh với kỳ trước
**Là** Quản lý, **tôi muốn** thấy lợi nhuận, biên lợi nhuận và mức tăng / giảm so với kỳ trước **để** biết cụm sân đang lãi hay lỗ và có tốt lên không.

- **AC-04.1** Given cụm A tháng 11/2026 chi phí 30.000.000 ₫, tháng 12/2026 chi phí 31.000.000 ₫; kỳ 14/12 – 20/12 doanh thu 12.000.000 ₫ When xem với cụm A Then Chi phí **7.000.000 ₫** (7 ngày × 1.000.000 ₫/ngày, BR-10), Lợi nhuận **5.000.000 ₫**, Biên lợi nhuận **42%** (5 ÷ 12 = 41,67% làm tròn nửa lên); thẻ Chi phí ghi "Phân bổ theo ngày từ chi phí tháng".
- **AC-04.2** Kỳ trùng trọn tháng (01/11 – 30/11) → Chi phí = đúng tổng đã nhập của tháng 11 (30.000.000 ₫), không lệch vì làm tròn (BR-10).
- **AC-04.3** (lỗ) Doanh thu 3.200.000 ₫, chi phí 7.000.000 ₫ → Lợi nhuận "**−3.800.000 ₫ (Lỗ)**", Biên "−119%". Doanh thu 0 → Biên "—".
- **AC-04.4** **So với kỳ trước** (bật mặc định, tắt được bằng công tắc "So với kỳ trước", URL `compare=0`): mỗi thẻ có dòng so sánh với kỳ liền trước cùng độ dài (BR-11). Doanh thu, số đơn, giờ, giá trị trung bình, chi phí: "▲ 12% so với kỳ trước" theo đúng quy tắc admin-dashboard BR-04 ("dưới 1%", "Không đổi", "Kỳ trước chưa có …"). Lợi nhuận: chênh lệch bằng tiền "▲ 2.000.000 ₫ so với kỳ trước" (không dùng % vì kỳ trước có thể âm). Lấp đầy, tỷ lệ huỷ, biên lợi nhuận: chênh lệch điểm % "▼ 3 điểm %". Biểu đồ theo thời gian vẽ thêm đường doanh thu kỳ trước (nét đứt, có chú giải chữ) **[Đề xuất Q9]**.
- **AC-04.5** (chưa nhập chi phí) Given kỳ 01/11 – 14/12, cụm B chưa có khoản chi phí nào cho tháng 11 Then thẻ Lợi nhuận có cảnh báo (chữ + biểu tượng) "Chưa nhập chi phí: Cụm B tháng 11/2026 – lợi nhuận có thể cao hơn thực tế" kèm link "Nhập chi phí" tới `/admin/analytics/expenses?month=2026-11&venueId=…`; chi phí của cụm – tháng đó tính là 0. Tháng hiện tại chưa nhập → nhãn thông tin "Tháng 12/2026 chưa nhập chi phí" (không phải cảnh báo đỏ). Tháng tương lai không cảnh báo (BR-13) **[Đề xuất Q7]**.

### US-05: Nhập, sửa, xoá chi phí theo tháng và cụm sân
**Là** Quản lý, **tôi muốn** ghi các khoản chi (điện, nhân công, thuê mặt bằng, bảo trì…) cho từng cụm sân mỗi tháng **để** hệ thống tính được lợi nhuận.

- **AC-05.1** Given mở `/admin/analytics/expenses` Then thấy tháng hiện tại (ô chọn "Tháng" `MM/yyyy`, nút tháng trước / sau), danh sách khoản chi nhóm theo cụm: `Danh mục | Số tiền | Ghi chú | Sửa lần cuối`, tổng mỗi cụm và tổng tháng; cụm chưa có khoản nào ghi "Chưa nhập chi phí" kèm nút "Đánh dấu tháng này không có chi phí" (bỏ đánh dấu được; thêm khoản đầu tiên thì tự bỏ đánh dấu) **[Đề xuất Q7]**. URL `?month=2026-12&venueId=` (lọc một cụm tuỳ chọn).
- **AC-05.2** (thêm) When bấm "Thêm chi phí", nhập Tháng 12/2026, Cụm A, Danh mục "Điện", Số tiền `4.500.000`, Ghi chú "Hoá đơn EVN" và "Lưu" Then khoản mới hiện trong danh sách, tổng cụm A và tổng tháng cập nhật, toast "Đã thêm chi phí"; trang Thống kê đang mở ở tab khác thấy số mới sau khi "Làm mới". Ô số tiền hiện ngăn nghìn kiểu Việt Nam khi gõ.
- **AC-05.3** (sửa / xoá) Sửa số tiền 4.500.000 → 4.800.000 ₫ → lưu, cột "Sửa lần cuối" ghi "14/12/2026 10:05 · <tên Quản lý>". Xoá → hộp xác nhận "Xoá khoản Điện 4.800.000 ₫ của Cụm A tháng 12/2026?"; xác nhận → biến mất, toast "Đã xoá chi phí". Huỷ hộp → không đổi.
- **AC-05.4** (dữ liệu sai) Số tiền trống / ≤ 0 → "Số tiền phải lớn hơn 0"; có phần lẻ → "Số tiền phải là số nguyên (đồng)"; > 10.000.000.000 → "Số tiền tối đa 10.000.000.000 ₫"; thiếu cụm / danh mục → "Vui lòng chọn cụm sân" / "Vui lòng chọn danh mục"; ghi chú > 200 ký tự → "Ghi chú tối đa 200 ký tự"; tháng ngoài phạm vi BR-14 → "Tháng không hợp lệ". Danh mục "Khác" bắt buộc có ghi chú → "Vui lòng ghi rõ khoản chi ở ghi chú". API trả 400 cùng câu (BR-14).
- **AC-05.5** (xung đột / không còn) Hai Quản lý cùng sửa một khoản: người lưu sau nhận 409 "Khoản chi phí vừa được người khác sửa, vui lòng tải lại"; khoản đã bị xoá → 404 "Khoản chi phí không còn tồn tại", danh sách tự tải lại. Cụm không tồn tại → 404 "Không tìm thấy cụm sân" (BR-15).
- **AC-05.6** (tài khoản demo) Quản lý demo xem được trang Chi phí; bấm Thêm / Sửa / Xoá → 403 "Tài khoản demo không được thực hiện thao tác này" (people BR-12); dữ liệu seed có sẵn chi phí mẫu 2 tháng để demo có lợi nhuận (BR-16) **[Đề xuất Q10]**.
- **AC-05.7** (không có quyền, 4 trạng thái, 375px) Khách hàng / Nhân viên → "Không có quyền" / API 403. Danh sách có skeleton, lỗi + "Thử lại", rỗng "Tháng 12/2026 chưa có khoản chi phí nào" + nút "Thêm chi phí". Trên 375px mỗi khoản là một thẻ (danh mục, số tiền, ghi chú, nút Sửa / Xoá có `aria-label`), form mở toàn màn hình; mọi input có `label`.

### US-06: Xuất thống kê ra Excel **[Đề xuất Q8]**
**Là** Quản lý, **tôi muốn** xuất số liệu đang xem ra Excel **để** gửi chủ sân hoặc lưu sổ.

- **AC-06.1** Given đang xem `/admin/analytics?from=2026-11-01&to=2026-11-30&group=week&venueId=2` When bấm "Xuất Excel" Then tải `thong-ke_<slug-cụm|tat-ca>_2026-11-01_2026-11-30.xlsx` gồm 4 sheet: **Thông tin** (kỳ, độ chia, bộ lọc, định nghĩa chỉ số, cụm – tháng chưa nhập chi phí, "Xuất lúc … (giờ Việt Nam)"), **Chỉ số** (từng chỉ số kỳ này / kỳ trước / chênh lệch), **Theo thời gian** (`Kỳ | Số đơn | Giờ đã bán | Doanh thu | Chi phí | Lợi nhuận`, dòng "Tổng"), **Chi phí** (từng khoản: `Tháng | Cụm sân | Danh mục | Số tiền | Ghi chú` của các tháng giao với kỳ).
- **AC-06.2** Số trong file khớp đúng màn hình cùng bộ lọc; tiền là ô số nguyên, ngày là ô ngày, không công thức, chuỗi bắt đầu bằng `= + - @` hiện nguyên văn (excel-export BR-05, BR-06). Giới hạn lượt và khoá 1 file / tài khoản như excel-export BR-08; lỗi → câu tiếng Việt + "Thử lại".
- **AC-06.3** Không có danh sách từng đơn (đã có ở xuất Excel của `/admin/bookings`); Khách / Nhân viên → 403.

## 2. Quy tắc nghiệp vụ

| Mã | Quy tắc |
| --- | --- |
| BR-01 | **Quyền:** mọi API thống kê và chi phí dùng `requireAuth` + `requireRole(ADMIN)`; chưa đăng nhập → 401, vai trò khác → 403 **[Đề xuất Q3]**. Response `Cache-Control: no-store`. Trang thuộc `/admin` nên `robots: { index: false }` (layout đã có). Rate limit chung. |
| BR-02 | **Doanh thu, số đơn** dùng **đúng** định nghĩa admin-dashboard BR-02, BR-03: đơn `CONFIRMED` + `CHECKED_IN`; `CANCELLED`, `PENDING` không tính; số tiền = `totalPrice` đã lưu lúc đặt; thuộc ngày theo `startAt` giờ VN (ngày chơi, không phải ngày đặt); gồm đơn chưa diễn ra ("tạm tính"); đơn của sân / cụm đã ngừng vẫn tính; mỗi buổi của chuỗi định kỳ là 1 đơn. Bản 1 trả tiền tại sân, không có tiền cọc / thực thu / hoàn tiền. Cùng kỳ, cùng cụm thì số trên trang này = số trên `/admin` và file Excel của excel-export (khi người xem không phải demo). |
| BR-03 | **Chỉ số phụ:** **Giờ đã bán** = Σ (`endAt − startAt`) của đơn tính doanh thu, hiện giờ có 1 chữ số thập phân (`121,5 giờ`). **Giá trị trung bình / đơn** = doanh thu ÷ số đơn, làm tròn đến đồng nửa lên; 0 đơn → "—". **Tỷ lệ huỷ** = số đơn `CANCELLED` có `startAt` trong kỳ ÷ (số đơn `CANCELLED` + `CONFIRMED` + `CHECKED_IN` có `startAt` trong kỳ), số nguyên %, hiện kèm "(n / m đơn)" và tách "Khách huỷ x · Quản lý huỷ hộ y" theo `cancelledBy`; mẫu 0 → "—". Tỷ lệ huỷ ở đây tính theo **ngày chơi**, khác số "Đã huỷ hôm nay" của `/admin` (theo lúc huỷ) – ghi chú dưới thẻ "Theo ngày chơi". |
| BR-04 | **Khoảng ngày:** `from`, `to` là ngày lịch VN `yyyy-MM-dd`, trong 01/01/2000 – 31/12/2099, `to ≥ from`, tối đa **366 ngày** (tính cả hai đầu). Cho phép ngày tương lai (đơn đã đặt trước). Kỳ = `[00:00 VN from, 24:00 VN to)`. Kỳ nhanh: 7 / 30 ngày gần nhất = hôm nay − 6 / − 29 → hôm nay; Tuần này / trước = Thứ Hai – Chủ Nhật; Tháng này / trước = trọn tháng lịch; Năm nay = 01/01 – 31/12 năm hiện tại. Mặc định 30 ngày gần nhất **[Đề xuất Q2]**. |
| BR-05 | **Độ chia:** `group ∈ {day, week, month}`. `day` chỉ khi khoảng ≤ **92** ngày; `week` ≤ 366 ngày (≤ 53 điểm); `month` mọi khoảng hợp lệ (≤ 13 điểm). Tự đặt khi chọn kỳ: ≤ 31 ngày → Ngày, 32 – 92 → Tuần, > 92 → Tháng. Tuần = Thứ Hai – Chủ Nhật giờ VN; tháng = tháng lịch; điểm đầu / cuối bị kỳ cắt ngang chỉ tính phần trong kỳ, nhãn ghi ngày thật kèm "(một phần)". Nhãn: ngày `14/12`, tuần `14/12 – 20/12`, tháng `12/2026`. |
| BR-06 | **Lọc:** `venueId`, `sportId` số nguyên dương, tuỳ chọn, kết hợp được (AND theo sân con của đơn: cụm của sân con và môn của sân con). Cụm / môn đã ngừng vẫn chọn được để xem số cũ. Không tồn tại → 404 `VENUE_NOT_FOUND` / `SPORT_NOT_FOUND`; sai định dạng → 400. Dữ liệu vào qua `validate(schema)`. |
| BR-07 | **Tỷ lệ lấp đầy** dùng đúng công thức admin-dashboard BR-06 (đơn `PENDING`, `CONFIRMED`, `CHECKED_IN`; chỉ phần trong giờ mở cửa hiện tại; chỉ sân con đang hoạt động thuộc cụm đang hoạt động; mỗi khung ≤ 100%; làm tròn nửa lên), với số ngày = số ngày của kỳ (cho thẻ) hoặc số ngày cùng thứ trong kỳ (cho bảng nhiệt). Lọc môn → chỉ sân con của môn đó (cả tử và mẫu). Không lưu lịch sử giờ mở cửa / trạng thái sân nên kỳ cũ dùng cấu hình hiện tại (như dashboard Q6) – ghi chú dưới thẻ. |
| BR-08 | **Biểu đồ theo thời gian:** mỗi điểm có doanh thu, số đơn, giờ đã bán, chi phí phân bổ (BR-10), lợi nhuận = doanh thu − chi phí của điểm đó. Tổng các điểm = thẻ chỉ số của kỳ (doanh thu, đơn, chi phí, lợi nhuận đều khớp đến từng đồng). Thư viện biểu đồ do Tech Lead chọn. |
| BR-09 | **Khách mới / quay lại** (đếm người, không đếm đơn; chỉ đơn tính doanh thu, theo bộ lọc cụm / môn): trong một điểm hoặc cả kỳ, **khách mới** = khách có đơn trong điểm đó và **không** có đơn tính doanh thu nào (trong cùng bộ lọc) có `startAt` trước ngày đầu của điểm đó; **khách quay lại** = có đơn trong điểm và đã có đơn trước đó. Tổng cả kỳ đếm mỗi khách một lần (theo đơn đầu tiên của họ so với ngày đầu kỳ), nên tổng các điểm có thể lớn hơn tổng kỳ. Không hiện tên khách. |
| BR-10 | **Phân bổ chi phí tháng xuống ngày / tuần (đề xuất – Q5):** chi phí một cụm – tháng chia **đều theo ngày lịch** của tháng: mỗi ngày nhận `floor(C ÷ số ngày của tháng)`, **ngày cuối tháng** nhận thêm phần dư, nên tổng các ngày = đúng `C` (ví dụ 10.000.000 ₫ tháng 12: ngày 1 – 30 mỗi ngày 322.580 ₫, ngày 31 nhận 322.600 ₫). Chi phí của kỳ / điểm = Σ chi phí ngày của các ngày trong kỳ / điểm. Kỳ trùng trọn tháng → đúng tổng đã nhập. Tính bằng `Decimal`, không `Float`. Thẻ và tooltip ghi "Phân bổ theo ngày từ chi phí tháng". |
| BR-11 | **Kỳ trước:** cùng số ngày, liền ngay trước `from` (30 ngày gần nhất 15/11 – 14/12 → 16/10 – 14/11); riêng kỳ nhanh Tháng này / Tháng trước → trọn tháng liền trước (dù khác số ngày), Tuần → tuần liền trước, Năm nay → năm trước. Cùng bộ lọc cụm / môn. % làm tròn và cách hiện theo admin-dashboard BR-04; lợi nhuận so bằng chênh lệch tiền; các tỷ lệ so bằng điểm % (AC-04.4). Kỳ trước ra ngoài 01/01/2000 → không so, hiện "Không có kỳ trước". |
| BR-12 | **Chi phí theo bộ lọc:** "Tất cả cụm" → tổng chi phí mọi cụm (kể cả cụm ngừng có khoản chi); lọc cụm → chi phí của cụm đó; lọc môn (có hoặc không lọc cụm) → **không** tính chi phí / lợi nhuận / biên, ẩn các thẻ và biểu đồ chi phí kèm ghi chú (AC-03.2) **[Đề xuất Q6]**. |
| BR-13 | **Chưa nhập chi phí:** cụm – tháng "đã nhập" khi có ≥ 1 khoản **hoặc** đã được Quản lý bấm "Đánh dấu tháng này không có chi phí" (khoản 0 ₫ không được phép – BR-14). Cụm – tháng chưa nhập tính chi phí 0. Cảnh báo chỉ cho tháng **đã kết thúc** giao với kỳ, và chỉ cho cụm **đang hoạt động và đã tồn tại trong tháng đó** (`createdAt` không muộn hơn cuối tháng, giờ VN), hoặc có doanh thu trong tháng đó (QB-1); tháng hiện tại → nhãn thông tin; tháng tương lai → không báo. Lợi nhuận vẫn hiện (không ẩn) **[Đề xuất Q7]**. |
| BR-14 | **Khoản chi phí:** gồm `tháng` (`yyyy-MM`, từ 01/2000 đến **tháng hiện tại + 1**), `cụm sân` (bắt buộc, cụm đang hoạt động hoặc đã ngừng đều được), `danh mục` (danh sách cố định: Điện, Nước, Nhân công, Thuê mặt bằng, Bảo trì – sửa chữa, Dụng cụ – vật tư, Marketing, Khác), `số tiền` (số nguyên VND, 1 – 10.000.000.000 ₫, lưu `Decimal(12,0)`), `ghi chú` (≤ 200 ký tự sau khi cắt khoảng trắng, bắt buộc với "Khác"). Một cụm – tháng – danh mục được có **nhiều** khoản (ví dụ 2 hoá đơn điện). Lưu người tạo / sửa và thời điểm (UTC) **[Đề xuất Q4, Q12]**. |
| BR-15 | **Sửa / xoá:** chỉ Quản lý; mọi khoản sửa / xoá được, không khoá tháng cũ **[Đề xuất Q13]**. Xoá là xoá hẳn, có hộp xác nhận. Hai người sửa cùng lúc → người lưu sau nhận 409 (Tech Lead chốt cách phát hiện, ví dụ `version` như tasks); khoản không còn → 404. Thông báo lỗi tiếng Việt theo `error.code`. |
| BR-16 | **Tài khoản demo** (`DEMO_READONLY_EMAILS`, people BR-12 gồm H-1): **xem** trang Thống kê và Chi phí như Quản lý thường (số tổng hợp, không có SĐT / email khách – như admin-dashboard BR-10); **không** thêm / sửa / xoá chi phí → 403 `DEMO_ACCOUNT_READONLY`. Seed thêm chi phí mẫu cho mọi cụm seed ở tháng trước và tháng này, đủ các danh mục chính **[Đề xuất Q10]**. File Excel thống kê của demo **không** lọc theo dữ liệu seed: file khớp màn hình, chỉ có số tổng hợp, không có dòng đơn hay thông tin khách (TQ-3). Riêng dữ liệu tự do của chi phí: khi người xem là tài khoản demo, khoản chi do tài khoản **ngoài seed** tạo hoặc sửa lần cuối hiện `note` là chuỗi rỗng và tên người sửa là "Quản lý" ở trang Chi phí và sheet "Chi phí" của file Excel (review T-1); người xem không phải demo không đổi. |
| BR-17 | **Hiển thị:** tiền `12.450.000 ₫`, số âm `−3.800.000 ₫`, ngày `dd/MM/yyyy`, tháng `MM/yyyy`, giờ 24h giờ VN, dùng hàm trong `web/src/lib/format.ts`. Màu luôn kèm chữ / dấu. Mọi khối có 4 trạng thái riêng; 375px trước (AC-02.7, AC-05.7). |
| BR-18 | **Hiệu năng:** mỗi API thống kê trả ≤ **1,5 giây** với kỳ 366 ngày và 10.000 đơn (cách đo như admin-dashboard BR-13: MySQL cài trên máy, 1 lần khởi động + 5 lần, trung vị); dùng truy vấn tổng hợp, không tải từng đơn về cộng trong code. |

Thông báo theo mã lỗi (mã cụ thể do Tech Lead chốt):

| Mã | Thông báo |
| --- | --- |
| 400 (tham số thống kê) | Giao diện chặn trước bằng các câu ở AC-01.5; tham số URL sai → bỏ, dùng mặc định |
| 400 (form chi phí) | Câu theo từng ô ở AC-05.4 |
| 401 | Chuyển `/login` rồi quay lại đúng URL |
| 403 `FORBIDDEN` | Bạn không có quyền xem trang này |
| 403 `DEMO_ACCOUNT_READONLY` | Tài khoản demo không được thực hiện thao tác này |
| 404 `VENUE_NOT_FOUND` / `SPORT_NOT_FOUND` | Không tìm thấy cụm sân / môn, đang hiện tất cả (trang thống kê) · Không tìm thấy cụm sân (form chi phí) |
| 404 (khoản chi phí) | Khoản chi phí không còn tồn tại |
| 409 (khoản chi phí) | Khoản chi phí vừa được người khác sửa, vui lòng tải lại |
| lỗi mạng / 500 | Không tải được <tên khối> / Không lưu được chi phí, kèm "Thử lại" |

**Ngoài phạm vi:** sửa trang `/admin` (Tổng quan); chi phí theo ngày / theo sân con / theo môn hay chi phí chung không thuộc cụm; ngân sách, dự báo, khấu hao, thuế; doanh thu thực thu / tiền cọc / hoàn tiền (bản 2 VNPay); doanh thu theo khung giờ (đã có lấp đầy theo khung giờ); thống kê cho Nhân viên; real-time, tự làm mới, gửi báo cáo qua email; nhập chi phí từ Excel; danh mục chi phí do Quản lý tự thêm.

## 3. Sơ đồ luồng

```mermaid
flowchart TD
    A[Mở /admin/analytics hoặc /admin/analytics/expenses] --> B{Đã đăng nhập?}
    B -- Chưa --> B1[Chuyển /login, quay lại đúng URL] --> A
    B -- Rồi --> C{Vai trò Quản lý?}
    C -- Không --> C1[Trang Không có quyền / API 403]
    C -- Có --> D{Trang nào?}

    D -- Thống kê --> E{Có cụm sân nào?}
    E -- Không --> E1[Chưa có cụm sân + link Thêm cụm sân]
    E -- Có --> F{Kỳ, độ chia, cụm, môn hợp lệ?}
    F -- Sai định dạng / quá 366 ngày / Ngày quá 92 ngày --> F1[Báo lỗi tại ô hoặc bỏ tham số sai, dùng mặc định]
    F -- Cụm / môn không tồn tại --> F2[Báo không tìm thấy, hiện tất cả] --> G
    F -- Hợp lệ --> G[Tải song song: chỉ số + kỳ trước, theo thời gian, theo cụm/môn/sân, lấp đầy, khách, chi phí]
    G --> H{Từng khối tải được?}
    H -- Lỗi --> H1[Khối đó: Không tải được + Thử lại] --> G
    H -- Rỗng --> H2[0 ₫, 0 đơn, biểu đồ 0, câu hướng dẫn]
    H -- Có dữ liệu --> I{Lọc theo môn?}
    I -- Có --> I1[Ẩn chi phí, lợi nhuận + ghi chú]
    I -- Không --> J[Phân bổ chi phí tháng theo ngày, tính lợi nhuận, biên]
    J --> K{Có cụm-tháng đã kết thúc chưa nhập chi phí?}
    K -- Có --> K1[Cảnh báo + link Nhập chi phí]
    K -- Không --> L[Hiện thẻ, biểu đồ, bảng thay thế]
    K1 --> L
    L --> M{Thao tác}
    M -- Đổi kỳ / độ chia / lọc / Làm mới --> F
    M -- Xuất Excel --> M1{Trong giới hạn xuất?}
    M1 -- Không --> M2[Báo lỗi tiếng Việt + Thử lại]
    M1 -- Có --> M3[Tải file .xlsx]

    D -- Chi phí --> N[Danh sách khoản chi theo tháng, nhóm theo cụm]
    N --> O{Thêm / Sửa / Xoá}
    O --> P{Tài khoản demo?}
    P -- Có --> P1[403: Tài khoản demo không được thực hiện thao tác này]
    P -- Không --> Q{Dữ liệu hợp lệ?}
    Q -- Không --> Q1[Báo lỗi tại ô: số tiền, tháng, danh mục, ghi chú]
    Q -- Có --> R{Khoản còn và chưa bị người khác sửa?}
    R -- Đã bị xoá --> R1[404: Khoản chi phí không còn tồn tại, tải lại]
    R -- Bị sửa trước --> R2[409: vui lòng tải lại]
    R -- OK --> S[Lưu, cập nhật tổng cụm / tháng, toast]
```

## 4. Câu hỏi mở

Mỗi câu có **đề xuất** (mục 1–3 đang viết theo đề xuất, đánh dấu **[Đề xuất Qn]**) và phương án khác. Chủ dự án trả lời "theo đề xuất" hoặc chọn phương án khác.

- [x] **Q1 – Vị trí màn hình.** Đề xuất: trang riêng `/admin/analytics` "Thống kê" + trang con `/admin/analytics/expenses` "Chi phí" (hai tab trên cùng một trang, đổi tab bằng URL); menu admin thêm một mục "Thống kê" sau "Tổng quan". Phương án khác: (a) Chi phí là mục menu riêng `/admin/expenses`; (b) gộp thống kê vào `/admin` bằng tab (đụng trang Tổng quan đã nghiệm thu).
- [x] **Q2 – Kỳ mặc định và giới hạn.** Đề xuất: mặc định "30 ngày gần nhất", độ chia Ngày; khoảng tối đa **366 ngày**; "Ngày" chỉ khi ≤ 92 ngày. Phương án khác: mặc định "Tháng này"; cho phép tối đa 2 năm (xem theo tháng) – truy vấn nặng hơn, cần đo lại hiệu năng.
- [x] **Q3 – Nhân viên có xem được không?** Đề xuất: **không** – số tiền, chi phí, lợi nhuận là thông tin của chủ sân; Nhân viên đã có `/staff`. Phương án khác: Nhân viên xem số đơn, giờ đã bán, lấp đầy của cụm mình được gán (không có tiền) – thêm một nhánh quyền và bộ lọc theo `staff_venues`.
- [x] **Q4 – Danh mục chi phí.** Đề xuất: **danh sách cố định** 8 mục (Điện, Nước, Nhân công, Thuê mặt bằng, Bảo trì – sửa chữa, Dụng cụ – vật tư, Marketing, Khác; "Khác" bắt buộc ghi chú). Phương án khác: Quản lý tự thêm / sửa / ẩn danh mục (thêm một màn hình và bảng dữ liệu, xử lý danh mục đã dùng khi bị ẩn).
- [x] **Q5 – Phân bổ chi phí tháng khi xem theo ngày / tuần (điểm khó).** Đề xuất: **(A) chia đều theo ngày lịch**, phần dư dồn vào ngày cuối tháng để tổng tháng luôn đúng (BR-10): dễ giải thích, kết quả ổn định, kỳ cắt ngang tháng vẫn có số hợp lý. Phương án khác: (B) phân bổ theo tỷ lệ doanh thu (hoặc giờ đã bán) của từng ngày trong tháng – ngày vắng gần như không chịu chi phí, nên ngày nào cũng "có lãi", lệch thực tế với chi phí cố định như thuê mặt bằng; và số của ngày đã qua đổi khi có đơn mới trong tháng. (C) không phân bổ: chỉ hiện chi phí / lợi nhuận khi độ chia là Tháng và kỳ gồm trọn tháng; xem theo ngày / tuần thì ẩn lợi nhuận – đơn giản nhất nhưng mất phần "lợi nhuận theo tuần" chủ dự án nêu. (D) kết hợp: danh mục cố định (thuê, nhân công) chia đều theo ngày, danh mục biến đổi (điện, nước) theo giờ đã bán – chính xác hơn nhưng khó giải thích, khó test.
- [x] **Q6 – Lọc theo môn khi tính lợi nhuận.** Đề xuất: **ẩn** chi phí / lợi nhuận khi lọc môn, kèm ghi chú (chi phí nhập theo cụm, không đúng nếu tự chia). Phương án khác: chia chi phí cụm cho các môn theo tỷ lệ doanh thu (hoặc số sân con) của môn trong cụm – có số nhưng là ước tính, phải ghi rõ "ước tính".
- [x] **Q7 – Cụm – tháng chưa nhập chi phí.** Đề xuất: tính chi phí **0**, vẫn hiện lợi nhuận, có cảnh báo chữ cho tháng đã kết thúc và nhãn thông tin cho tháng hiện tại (BR-13). Cụm thật sự không có chi phí trong tháng: thêm nút "Đánh dấu tháng này không có chi phí" để tắt cảnh báo. Phương án khác: (a) ẩn lợi nhuận ("Chưa đủ dữ liệu chi phí") đến khi mọi cụm – tháng đã nhập – an toàn hơn nhưng trang trống lợi nhuận nếu quên nhập một cụm; (b) không cảnh báo gì.
- [x] **Q8 – Có làm xuất Excel (US-06) không?** Đề xuất: **có, gọn** – 4 sheet (Thông tin, Chỉ số, Theo thời gian, Chi phí), dùng lại cơ chế của excel-export (giới hạn lượt, khoá 1 file, chống công thức), không có danh sách đơn. Phương án khác: (a) không làm ở chức năng này (để bước sau, giảm khoảng 20% khối lượng); (b) thêm sheet "Chi phí" và "Lợi nhuận" vào file 6 sheet hiện có của excel-export thay vì làm file mới.
- [x] **Q9 – So sánh với kỳ trước.** Đề xuất: kỳ liền trước cùng độ dài (tháng / tuần / năm theo lịch khi chọn kỳ nhanh), bật mặc định, có đường kỳ trước trên biểu đồ doanh thu; lợi nhuận so bằng tiền, các tỷ lệ so bằng điểm %. Phương án khác: thêm lựa chọn "Cùng kỳ năm trước"; hoặc chỉ so trên thẻ, không vẽ đường kỳ trước (biểu đồ gọn hơn trên 375px).
- [x] **Q10 – Tài khoản Quản lý demo.** Đề xuất: **xem** được hết (số tổng hợp, dữ liệu demo là seed), **không** thêm / sửa / xoá chi phí (như people BR-12), seed sẵn chi phí mẫu 2 tháng. Phương án khác: cho demo ghi chi phí (người thử thấy được luồng nhập, nhưng dữ liệu dùng chung bị người khác sửa / xoá; cần job khôi phục seed).
- [x] **Q11 – Bảng nhiệt lấp đầy thứ × khung giờ.** Đề xuất: **có** (khác biểu đồ lấp đầy theo giờ của `/admin`, cho thấy "tối Thứ Ba kín, sáng Thứ Tư vắng"), 375px chuyển thành chọn thứ + thanh ngang. Phương án khác: bỏ bảng nhiệt, dùng lại biểu đồ theo khung giờ của `/admin` với kỳ tuỳ chọn (ít việc hơn); hoặc thêm "Doanh thu theo khung giờ" (cần quy ước chia tiền một đơn kéo dài qua nhiều khung).
- [x] **Q12 – Tháng được phép nhập chi phí.** Đề xuất: từ 01/2000 đến **tháng hiện tại + 1** (nhập trước tiền thuê tháng sau). Phương án khác: chỉ đến tháng hiện tại (chi phí thực tế); hoặc đến + 12 tháng (dự toán cả năm – nhưng trang thống kê kỳ tương lai sẽ có chi phí mà ít doanh thu).
- [x] **Q13 – Khoá chi phí tháng cũ.** Đề xuất: **không khoá**, chỉ lưu "Sửa lần cuối: thời điểm · người sửa". Phương án khác: khoá sửa / xoá các tháng đã qua hơn 2 tháng (chống sửa nhầm số đã báo cáo), hoặc lưu lịch sử mọi lần sửa (thêm bảng nhật ký).
- [x] **Q14 – Định nghĩa khách mới / quay lại.** Đề xuất: theo BR-09 – "mới" nếu chưa có đơn tính doanh thu nào (cùng bộ lọc) trước kỳ / điểm đó; đơn huỷ không tính. Phương án khác: xét trên toàn hệ thống, không theo bộ lọc cụm / môn (khách quen cụm A lần đầu sang cụm B vẫn là "quay lại"); hoặc bỏ chỉ số này để gọn.

### Câu hỏi của QA (chốt 2026-12-14, theo đề xuất)
- [x] **QB-1 – Cụm mới tạo.** Không cảnh báo thiếu chi phí cho tháng mà cụm chưa tồn tại, trừ khi cụm có doanh thu trong tháng đó (BR-13).
- [x] **QB-2 – Bảng nhiệt, thứ không có ngày nào trong kỳ.** Hiện "Không có ngày trong kỳ", khác "Đóng cửa", không tô màu (AC-02.3).
- [x] **QB-3 – "Tháng này" / "Năm nay" còn ngày chưa tới.** Giữ cách so của BR-11, kèm nhãn "Gồm ngày chưa tới" (AC-01.4).
- [x] **QB-4 – Chi phí tháng tương lai đã nhập.** Có tính vào kỳ gồm ngày tương lai, chia đều theo ngày như mọi tháng (BR-10).
- [x] **QB-5 – Tổng biểu đồ cụm / môn / sân.** Tổng tiền khớp từng đồng, gồm cả "Khác"; tổng % không bắt buộc bằng 100 (AC-02.2, TQ-9).
- [x] **QB-6 – Test hiệu năng BR-18.** Đo ở máy local với `RUN_PERF=1`; CI chỉ kiểm số câu truy vấn.
- [x] **QB-7 – Xuất Excel.** Không có trần theo số đơn; chỉ giới hạn lượt và khoá chung (TQ-4).
