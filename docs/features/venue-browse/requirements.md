# Yêu cầu: Trang chủ, tìm sân, chi tiết cụm sân

- **Slug:** `venue-browse` · **Trạng thái:** Đã duyệt (2026-11-09; Q1–Q15, Q3b, Q7b chốt theo đề xuất; mốc giá theo TL-4, canonical theo TL-7 của design.md; Q-QA-01..13 của QA chốt theo đề xuất 2026-11-11, xem cuối mục 4) · **Màn hình:** `/`, `/venues`, `/venues/[slug]` (mục 3 `docs/plan.md`, bước 4 trong `docs/roadmap.md`)
- **Liên quan:** cụm sân / sân con / môn có trạng thái hoạt động, slug, giờ mở cửa `HH:mm` giờ VN cho phép `24:00` (chức năng `venues`, BR-08; ADR-0003, ADR-0004); bảng giá theo sân con / ngày / khung, `calcPriceFromRules` (chức năng `pricing`, ADR-0005); quy tắc trùng giờ `overlaps` (ADR-0001). Bước 5 làm trang `/booking/new` (lưới giờ ở đây link sang) và chặn đơn ngoài giờ mở cửa. Chưa có ảnh sân.

"Cụm hiển thị" và "sân con hiển thị" trong tài liệu này định nghĩa ở BR-02.

## 1. User story và tiêu chí chấp nhận

### US-01: Tìm sân từ trang chủ
**Là** Khách hàng, **tôi muốn** chọn môn, ngày, giờ ngay ở trang chủ và xem vài cụm sân nổi bật **để** nhanh chóng tìm được sân phù hợp.

- **AC-01.1** Given mở `/` (chưa đăng nhập cũng được) Then thấy tiêu đề `h1`, ô tìm gồm: Môn (chỉ môn đang hoạt động, có lựa chọn "Tất cả môn"), Ngày (mặc định hôm nay theo giờ VN, chọn được hôm nay → 13 ngày sau, BR-07), Giờ (tuỳ chọn, mốc 30 phút `05:00`, `05:30`…), nút "Tìm sân". Mỗi ô có `label`.
- **AC-01.2** Given chọn Pickleball, `12/11/2026`, `18:00` When bấm "Tìm sân" Then chuyển tới `/venues?sport=<id>&date=2026-11-12&time=18:00` (BR-04). Bỏ trống giờ thì không có `time`; "Tất cả môn" thì không có `sport`.
- **AC-01.3** Given có cụm hiển thị Then mục "Cụm sân nổi bật" hiện tối đa 6 thẻ (BR-05, Q1); mỗi thẻ: tên, địa chỉ, các môn (nhãn), "Giá từ 120.000 ₫/giờ" hoặc "Chưa có giá", liên kết tới `/venues/[slug]`. Ảnh: ảnh mặc định theo môn (Q12).
- **AC-01.4** (rỗng) Không có cụm hiển thị nào → ẩn mục nổi bật, hiện "Chưa có cụm sân nào nhận đặt"; ô tìm vẫn dùng được.
- **AC-01.5** (dữ liệu sai) Ô Ngày là ô chọn chỉ có đúng 14 ngày (hôm nay → 13 ngày sau), không gõ tay được nên không chọn được ngày ngoài khoảng. URL `/venues?date=` ngoài khoảng bị bỏ qua (AC-02.6). Câu "Chỉ xem được từ hôm nay đến 13 ngày tới" chỉ là thông điệp lỗi 400 của API, không hiện trên trang chủ (Q-QA-03).
- **AC-01.6** Cụm / sân con / môn ngừng hoạt động không xuất hiện ở trang chủ (kể cả bộ lọc môn).

### US-02: Xem và lọc danh sách cụm sân
**Là** Khách hàng, **tôi muốn** xem danh sách cụm sân và lọc theo môn, giá (và giờ trống nếu đã chọn ngày giờ) **để** chọn được nơi chơi hợp túi tiền.

- **AC-02.1** Given mở `/venues` không có tham số Then thấy mọi cụm hiển thị, sắp theo tên A→Z (theo collation MySQL, trùng tên thì theo id tăng – BR-04), 12 cụm mỗi trang (BR-04, Q11); thẻ như AC-01.3 kèm giờ mở cửa `06:00 – 23:00`.
- **AC-02.2** Given chọn môn Pickleball Then chỉ còn cụm có ít nhất một sân con hiển thị môn Pickleball; "Giá từ" tính trên các sân Pickleball của cụm (BR-06). Bộ lọc nằm trên URL (`?sport=`), tải lại / chia sẻ link giữ nguyên bộ lọc.
- **AC-02.3** Given chọn khoảng giá "Đến 150.000 ₫/giờ" Then chỉ còn cụm có "Giá từ" ≤ 150.000 ₫ (BR-06, Q3). Cụm "Chưa có giá" bị loại khi có lọc giá.
- **AC-02.4** Given URL có `date=2026-11-12&time=18:00` Then chỉ còn cụm có ít nhất một sân con hiển thị (đúng môn nếu có lọc) còn trống trọn khung `18:00 – 19:00` ngày đó (BR-04, Q4); trên trang hiện "Còn trống 18:00 – 19:00, 12/11/2026" (khung 60 phút, Q-QA-09) và liên kết thẻ mở `/venues/[slug]?date=2026-11-12`. Có `date` không có `time` → không lọc theo giờ, chỉ mang ngày sang trang chi tiết.
- **AC-02.5** (rỗng) Không cụm nào khớp → "Không tìm thấy cụm sân phù hợp" kèm nút "Xoá bộ lọc".
- **AC-02.6** (tham số sai) `sport=abc`, `sport` của môn ngừng / không tồn tại, `date` sai định dạng hoặc ngoài 14 ngày, `time` không phải mốc 30 phút, `maxPrice` không thuộc mốc, `minPrice` (web luôn bỏ, Q-QA-08), `page=0` hoặc quá số trang → không lỗi trang: bỏ qua tham số sai (hoặc hiện trang cuối, giữ nguyên URL, không chuyển hướng – Q-QA-07), hiện danh sách theo các bộ lọc còn hợp lệ (BR-04).
- **AC-02.7** (tải / lỗi) Đổi bộ lọc trên trình duyệt → skeleton danh sách; lỗi tải → "Không tải được danh sách cụm sân" kèm nút "Thử lại".

### US-03: Xem chi tiết cụm sân và bảng giá
**Là** Khách hàng, **tôi muốn** xem thông tin cụm sân (địa chỉ, giờ mở cửa, mô tả, các sân con, bảng giá) **để** quyết định có đặt ở đây không.

- **AC-03.1** Given mở `/venues/san-pickleball-anh-duong` Then thấy `h1` là tên cụm, địa chỉ, giờ mở cửa, mô tả (văn bản thuần, giữ xuống dòng, không chạy thẻ HTML – BR-12), danh sách sân con hiển thị nhóm theo môn.
- **AC-03.2** Given chọn một sân con Then bảng giá của sân đó hiện theo ngày trong tuần, gom các ngày có khung giá giống hệt nhau (ví dụ "Thứ 2 – Thứ 6: 06:00 – 17:00 · 200.000 ₫/giờ; 17:00 – 23:00 · 300.000 ₫/giờ"; "Thứ 7, Chủ nhật: …") (BR-08, Q9). Nhãn nhóm: 2 ngày liền nhau nối bằng ", ", từ 3 ngày liên tiếp nối bằng " – ", các đoạn rời nhau ngăn bằng ", " (ví dụ "Thứ 2 – Thứ 4, Thứ 6"), đủ 7 ngày ghi "Cả tuần" (Q-QA-05). Chỉ hiện phần khung nằm trong giờ mở cửa; ngày không có khung nào → "Chưa nhận đặt".
- **AC-03.3** (không tồn tại / ngừng) Slug không có, cụm ngừng hoạt động, hoặc slug cũ đã đổi → trang 404 "Không tìm thấy cụm sân" kèm liên kết về `/venues`; trang 404 không được lập chỉ mục (BR-11, Q13).
- **AC-03.4** (cụm không có sân con hiển thị) Given cụm đang hoạt động nhưng mọi sân con đều ngừng / thuộc môn ngừng Then trang vẫn mở, hiện "Cụm sân tạm thời chưa có sân nhận đặt", không có lưới giờ (BR-02, Q2).
- **AC-03.5** Sân con / môn ngừng hoạt động không hiện ở trang chi tiết.

### US-04: Xem lưới khung giờ trống theo ngày
**Là** Khách hàng, **tôi muốn** xem lưới giờ trống của từng sân con theo ngày và bấm vào ô trống để đặt **để** biết ngay sân nào còn chỗ, không phải gọi điện hỏi.

- **AC-04.1** Given cụm mở `06:00 – 23:00`, ngày `12/11/2026` Then mỗi sân con có các ô 30 phút từ `06:00` đến `22:30` (Q5); mỗi ô có một trong 4 trạng thái (BR-09): **Trống** (bấm được), **Đã đặt**, **Nghỉ** (không nhận đặt – chưa có giá), **Đã qua**. Chữ trên ô: "Trống", "Đã đặt", "Nghỉ", "Đã qua"; chú giải ghi "Nghỉ – không nhận đặt" (Q-QA-01). Trạng thái phân biệt bằng cả màu và chữ / biểu tượng (không chỉ màu), tên đọc của ô (trình đọc màn hình) **bắt đầu bằng chữ hiển thị** rồi mới tới mô tả thêm (chữ ẩn `sr-only`, không dùng `aria-label`): lưới mobile "18:00 Trống, Sân 1" / "18:00 Đã đặt, Sân 1" / "18:00 Nghỉ, không nhận đặt, Sân 1" / "18:00 Đã qua, Sân 1"; bảng desktop (ô không ghi giờ) "Trống, Sân 1, 18:00". *Đổi 2026-11-27, chủ dự án duyệt:* câu cũ "Sân 1, 18:00, còn trống" không chứa đúng chữ đang thấy ở đầu, vi phạm WCAG 2.5.3 Label in Name (axe `label-content-name-mismatch`, serious, khổ 375px); người dùng điều khiển bằng giọng nói nói "18:00 Trống" phải bấm được ô.
- **AC-04.2** Given Sân 1 có đơn `18:00 – 19:30` trạng thái Chờ xác nhận / Đã xác nhận / Đã check-in Then ô `18:00`, `18:30`, `19:00` hiện "Đã đặt". Đơn đã huỷ không làm ô bị "Đã đặt". Lưới không lộ tên, số điện thoại hay bất kỳ thông tin nào của người đặt (BR-10).
- **AC-04.3** Given hôm nay, bây giờ `14:10` giờ VN Then các ô bắt đầu trước hoặc đúng `14:00` hiện "Đã qua" (chữ xám, **không** làm mờ bằng độ trong suốt, tương phản chữ ≥ 4.5:1, không bấm được – Q-QA-02); ô `14:30` trở đi theo trạng thái thật (BR-09, Q7).
- **AC-04.4** Given chọn ngày khác trên dải ngày (hôm nay → 13 ngày sau, BR-07) Then lưới tải lại cho ngày đó, URL cập nhật `?date=yyyy-MM-dd`. Mở trang có `?date=` hợp lệ thì chọn sẵn ngày đó; `date` sai hoặc ngoài khoảng thì về hôm nay.
- **AC-04.5** Given bấm ô Trống `18:00` của Sân 1 ngày `12/11/2026` Then chuyển tới `/booking/new?courtId=<id>&date=2026-11-12&start=18:00` (BR-13). Chưa đăng nhập vẫn chuyển; trang đặt sân (bước 5) tự yêu cầu đăng nhập.
- **AC-04.6** (375px) Trên điện thoại: chọn sân con bằng tab / ô chọn, ô giờ xếp lưới 4 cột, không cuộn ngang cả trang; máy tính: bảng sân con × giờ, cuộn ngang trong khung bảng nếu cần, cột tên sân cố định (BR-14). Tự cuộn (chỉ máy tính, Q-QA-04): khi xem hôm nay (kể cả chọn lại "Hôm nay" từ ngày khác) bảng tự cuộn tới ô đầu tiên không phải "Đã qua"; trước giờ mở cửa → đầu bảng; sau giờ đóng cửa → cuối bảng; ngày khác bắt đầu từ giờ mở cửa. Điện thoại không tự cuộn.
- **AC-04.7** (tải / lỗi / rỗng) Đang tải → skeleton lưới; lỗi → "Không tải được lịch sân" kèm nút "Thử lại" (phần thông tin cụm vẫn hiển thị); ngày mà mọi ô đều không phải Trống → vẫn hiện lưới kèm dòng "Ngày này đã hết giờ trống, hãy chọn ngày khác".
- **AC-04.8** (dữ liệu tươi) Lưới lấy dữ liệu mới mỗi lần mở trang / đổi ngày / quay lại tab (không dùng bản ISR cũ, Q10). Nếu người khác vừa đặt ô đó, bước 5 báo trùng giờ – lưới không đảm bảo real-time (Socket.io là bản 2; cập nhật 2026-12-04: bước 18 `realtime-slots` tự làm mới lưới bằng SSE).

### US-05: Trang cụm sân tìm được trên Google và chia sẻ có ảnh xem trước
**Là** Khách hàng, **tôi muốn** tìm thấy trang cụm sân trên Google và chia sẻ link qua Facebook / Zalo có tiêu đề, mô tả, ảnh **để** dễ rủ bạn cùng chơi.

- **AC-05.1** Given mở mã nguồn trang `/`, `/venues`, `/venues/[slug]` Then nội dung chính (tên, địa chỉ, giờ mở cửa, bảng giá, danh sách cụm) có sẵn trong HTML do máy chủ trả (không cần chạy JS); mỗi trang đúng một `h1`, có `nav`, `main`; `/venues/[slug]` dùng `article` cho phần thông tin cụm.
- **AC-05.2** Mỗi trang có `title`, `description`, Open Graph riêng. Ví dụ `/venues/[slug]`: title "Sân Pickleball Ánh Dương – Đặt sân online, giá từ 120.000 ₫/giờ", description lấy từ mô tả (văn bản thuần, gộp khoảng trắng), dài tối đa 160 ký tự **tính cả** dấu "…" (đếm ký tự NFC), cắt ở ranh giới từ, mô tả ≤ 160 ký tự thì giữ nguyên không thêm "…" (Q-QA-12), hoặc "<tên> tại <địa chỉ>, mở cửa 06:00 – 23:00" khi không có mô tả; ảnh OG mặc định (Q12). Canonical của `/venues` (BR-11, Q-QA-07): có bất kỳ bộ lọc nào → `/venues`; `page=1` → `/venues`; `page ≥ 2` không bộ lọc → `/venues?page=<trang thực sau khi kẹp về trang cuối>`.
- **AC-05.3** `/venues/[slug]` có JSON-LD (`SportsActivityLocation`): tên, địa chỉ, giờ mở cửa, URL, `priceRange`; ký tự `<` trong dữ liệu được escape (`<`) để mô tả chứa `</script>` không phá trang (BR-11).
- **AC-05.4** `sitemap.xml` liệt kê `/`, `/venues` và `/venues/[slug]` của mọi cụm hiển thị; cụm ngừng hoạt động không có trong sitemap (BR-11).
- **AC-05.5** Quản lý sửa tên / mô tả / bảng giá hoặc ngừng hoạt động cụm Then trang công khai cập nhật chậm nhất 5 phút (ISR, Q10); lưới giờ luôn tươi (AC-04.8).

## 2. Quy tắc nghiệp vụ

| Mã | Quy tắc |
| --- | --- |
| BR-01 | Ba trang và API tra cứu ở bước này **công khai**: không cần đăng nhập, mọi vai trò (và khách vãng lai) xem như nhau. Chỉ đọc; không có thao tác ghi. Chỉ trả dữ liệu công khai (không trả cờ nội bộ, ghi chú admin, thông tin người đặt). |
| BR-02 | **Hiển thị:** sân con hiển thị khi sân con, cụm và môn đều đang hoạt động (BR-08 của `venues`). Cụm hiển thị khi đang hoạt động **và** có ít nhất 1 sân con hiển thị; chỉ cụm hiển thị mới có ở `/`, `/venues`, sitemap. Cụm đang hoạt động nhưng 0 sân con hiển thị: trang chi tiết vẫn mở (AC-03.4) nhưng không vào danh sách / sitemap (Q2). Cụm ngừng hoạt động → 404. |
| BR-03 | **Thời gian:** "hôm nay", "bây giờ", ngày trong URL (`yyyy-MM-dd`), giờ (`HH:mm`) đều theo giờ VN (Asia/Ho_Chi_Minh); DB lưu UTC. Hiển thị ngày `dd/MM/yyyy`, giờ 24h, `24:00` hiển thị `24:00`; tiền `120.000 ₫`. |
| BR-04 | **Tìm / lọc `/venues`:** tham số `sport` (id môn hiển thị, Q8), `minPrice`/`maxPrice` (VND, bội số 1.000, 0 – 10.000.000), `date`, `time` (mốc 30 phút), `page` (≥ 1). Web chỉ dùng `maxPrice` theo các mốc chọn sẵn; `minPrice` trên URL web bị bỏ qua (giao diện không có ô tương ứng, Q-QA-08) – API vẫn nhận. Lọc giờ trống (khi có cả `date` và `time`): giữ cụm có ≥ 1 sân con hiển thị (đúng môn nếu lọc) mà khung `[time, time + 60 phút)` nằm trong giờ mở cửa, được bảng giá phủ kín, chưa qua và không trùng đơn chưa huỷ (Q4). Sắp theo tên A→Z theo collation `utf8mb4_unicode_ci` của MySQL, trùng tên thì theo id tăng; 12 cụm / trang (Q11). Từ khoá `q` không phân biệt hoa thường và dấu theo collation; "d"/"đ" có thể không khớp nhau và "Đ" có thể xếp lẫn với "D" – giới hạn đã biết của bản 1 (Q-QA-06). Tham số sai bị bỏ qua, không trả lỗi trang. |
| BR-05 | **Cụm nổi bật** ở trang chủ: tối đa 6 cụm hiển thị, chọn theo Q1 (mặc định: mới tạo nhất). |
| BR-06 | **"Giá từ"** của cụm = giá mỗi giờ thấp nhất trong các khung giá (phần nằm trong giờ mở cửa) của sân con hiển thị; khi lọc môn thì chỉ xét sân con môn đó. Không có khung nào → "Chưa có giá". Lọc giá so sánh trên "Giá từ" (Q3). |
| BR-07 | **Khoảng ngày xem:** hôm nay đến hôm nay + 13 ngày (14 ngày, Q6), giờ VN. API từ chối ngày ngoài khoảng (lỗi dữ liệu không hợp lệ); giao diện không cho chọn. |
| BR-08 | **Bảng giá công khai:** theo sân con, giá **mỗi giờ**, chỉ phần khung trong giờ mở cửa; gom các ngày có danh sách khung giống hệt nhau, thứ tự Thứ 2 → Chủ nhật. |
| BR-09 | **Lưới giờ:** ô 30 phút từ `openTime` tới `closeTime` của cụm (ô cuối bắt đầu `closeTime − 30 phút`). Trạng thái, ưu tiên từ trên xuống: (1) **Đã qua** – giờ bắt đầu ô ≤ bây giờ (giờ VN); (2) **Đã đặt** – ô trùng (`overlaps`) với đơn trạng thái `PENDING`, `CONFIRMED` hoặc `CHECKED_IN` của sân con đó (đơn `CANCELLED` không tính); (3) **Nghỉ** (không nhận đặt) – ô không được khung giá nào của ngày đó phủ kín; (4) **Trống**. Ngày của ô = ngày theo giờ VN. Khung giá "Ngoài giờ mở cửa" không làm phát sinh ô ngoài giờ mở cửa. |
| BR-10 | Lưới chỉ trả trạng thái từng ô; không trả mã đơn, người đặt, giá đơn. |
| BR-11 | **SEO:** ba trang là Server Component, lấy dữ liệu trên máy chủ, có `metadata` / `generateMetadata()` riêng. `/venues/[slug]` dùng ISR `revalidate` 300 giây (Q10); phần lưới giờ tải phía trình duyệt. JSON-LD escape `<` thành `<`. `app/sitemap.ts` sinh từ cụm hiển thị (kèm `lastModified` = thời điểm cập nhật cụm). Slug không tồn tại / ngừng → `notFound()` (HTTP 404, không index). Canonical `/venues` theo AC-05.2 (Q-QA-07). `/login`, `/register` chỉ cần title đúng (không thuộc bước này). |
| BR-12 | Mô tả cụm hiển thị **văn bản thuần** (escape, giữ xuống dòng), không render HTML / Markdown; tên, địa chỉ cũng escape. |
| BR-13 | Bấm ô Trống → `/booking/new?courtId=<id>&date=<yyyy-MM-dd>&start=<HH:mm>`. Bước này không chọn thời lượng, không giữ chỗ, không kiểm tra đăng nhập; bước 5 xử lý (Q7b). |
| BR-14 | **Giao diện:** ưu tiên 375px; mọi vùng lấy dữ liệu đủ 4 trạng thái (skeleton, lỗi + "Thử lại", rỗng + hướng dẫn, có dữ liệu); lỗi tiếng Việt theo `error.code`, không hiện mã HTTP. Ô lưới tối thiểu 44×44 px trên điện thoại, dùng được bằng bàn phím. Lighthouse `/` và `/venues/[slug]` ≥ 90 ở cả 4 hạng mục, đo bằng Chrome DevTools chế độ **Mobile** (mặc định, giả lập mạng chậm), trên bản build (`npm run build && npm run start`) với dữ liệu seed, cửa sổ ẩn danh không extension; trang chi tiết đo cụm "Nhà thi đấu Bình Minh"; ghi thêm điểm Desktop để tham khảo (Q-QA-13). |
| BR-15 | API tra cứu công khai qua `validate(schema)` cho query / params, dùng rate limit chung; mỗi lần gọi lưới chỉ cho 1 cụm × 1 ngày. Response lỗi (4xx, 5xx) trả `Cache-Control: no-store` tường minh; chỉ response 200 mới được cache (Q-QA-11). |

**Ngoài phạm vi:** ảnh thật của sân (upload), đánh giá / sao, bản đồ / khoảng cách / lọc theo quận (Q3b), tìm theo câu tự nhiên (bản 3), cập nhật real-time (bản 2), giữ chỗ / đặt sân / chọn thời lượng (bước 5), tiện ích sân (wifi, gửi xe – schema chưa có), chuyển hướng 301 từ slug cũ.

## 3. Sơ đồ luồng

Luồng chính: khách tìm sân → xem chi tiết → xem lưới giờ → bấm ô trống.

```mermaid
flowchart TD
    A[Mở / : chọn môn, ngày, giờ] --> B{Ngày trong 14 ngày tới?}
    B -- Không --> B1[Báo: Chỉ xem được từ hôm nay đến 13 ngày tới] --> A
    B -- Có --> C[Chuyển tới /venues?sport&date&time]
    C --> D{Tải danh sách được?}
    D -- Lỗi --> D1[Báo lỗi + nút Thử lại] --> D
    D -- Được --> E{Có cụm khớp bộ lọc?}
    E -- Không --> E1[Không tìm thấy cụm sân phù hợp + Xoá bộ lọc]
    E -- Có --> F[Chọn cụm: mở /venues/slug?date]
    F --> G{Cụm tồn tại và đang hoạt động?}
    G -- Không --> G1[404 Không tìm thấy cụm sân, không index]
    G -- Có --> H{Có sân con hiển thị?}
    H -- Không --> H1[Cụm sân tạm thời chưa có sân nhận đặt]
    H -- Có --> I[Thông tin + bảng giá từ ISR; tải lưới giờ cho ngày đã chọn]
    I --> J{Tải lưới được?}
    J -- Lỗi --> J1[Không tải được lịch sân + Thử lại] --> J
    J -- Được --> K[Ô: Trống / Đã đặt / Nghỉ / Đã qua]
    K --> L{Bấm ô Trống?}
    L -- Ô khác --> K
    L -- Đổi ngày --> J
    L -- Có --> M[Chuyển /booking/new?courtId&date&start]
    M --> N{Đã đăng nhập? - bước 5}
    N -- Chưa --> N1[Đăng nhập rồi quay lại trang đặt sân]
    N -- Rồi --> O[Trang đặt sân - bước 5]
```

## 4. Câu hỏi mở

Mỗi câu kèm đề xuất mặc định; nếu chủ dự án không trả lời, Tech Lead dùng đề xuất.

- [ ] **Q1 – "Cụm sân nổi bật" chọn thế nào?** Chưa có đánh giá / lượt đặt. Đề xuất: 6 cụm hiển thị **mới tạo nhất**, không đổi schema. Phương án khác: cờ `isFeatured` do Quản lý bật ở `/admin/venues` (cần migration + sửa màn admin), hoặc nhiều sân con nhất. Bản 2 có thể đổi sang nhiều lượt đặt / điểm đánh giá.
- [ ] **Q2 – Cụm đang hoạt động nhưng 0 sân con hiển thị?** Đề xuất: ẩn khỏi `/`, `/venues`, sitemap; trang chi tiết vẫn mở với thông báo "tạm thời chưa có sân nhận đặt" (tránh link chia sẻ bị 404 tạm thời). Phương án khác: 404 luôn.
- [ ] **Q3 – Lọc theo giá cụ thể ra sao?** Đề xuất: lọc theo "Giá từ" (giá mỗi giờ thấp nhất, BR-06) với các mốc chọn sẵn: "Đến 100.000 ₫", "Đến 200.000 ₫", "Đến 300.000 ₫", "Tất cả" (URL vẫn là `minPrice`/`maxPrice`). Không lọc theo "giá ở đúng giờ đã chọn" ở bản 1.
- [ ] **Q3b – Lọc theo khu vực?** Schema chỉ có `address` (một chuỗi), không có quận / thành phố. Đề xuất: bản 1 **không** lọc khu vực; thay bằng ô từ khoá `q` (2–100 ký tự) tìm trong tên **hoặc** địa chỉ, không phân biệt hoa thường (có / không dấu tuỳ collation MySQL). Phương án khác: thêm cột `district`, `city` (migration + sửa form admin) – nặng hơn, nên để bản 2.
- [ ] **Q4 – `/venues` có lọc theo giờ trống thật không?** Đề xuất: **có** khi URL có cả `date` và `time`, kiểm tra khung 60 phút bắt đầu từ `time` (BR-04); dữ liệu demo nhỏ nên truy vấn chấp nhận được, Tech Lead đặt giới hạn. Phương án nhẹ hơn: `/venues` chỉ lọc môn / giá, `date` chỉ được mang sang trang chi tiết – nhưng khi đó ô "Giờ" ở trang chủ gần như vô nghĩa. Thời lượng kiểm tra 60 phút hay theo lựa chọn khách (60/90/120)? Đề xuất cố định 60 phút.
- [ ] **Q5 – Bước ô lưới 30 hay 60 phút?** Đề xuất: **30 phút**, khớp mốc giờ mở cửa và khung giá (đều theo mốc 30 phút). Mobile hiển thị dạng lưới 4 cột nên vẫn gọn. Thời lượng tối thiểu của một đơn quyết định ở bước 5.
- [ ] **Q6 – Xem trước bao nhiêu ngày?** Đề xuất: **14 ngày** (hôm nay + 13). Phương án khác: 7 ngày (đơn giản hơn), 30 ngày. Lưu ý bước 7 (đặt định kỳ) có thể đặt xa hơn – không ảnh hưởng lưới.
- [ ] **Q7 – Ô giờ đã qua trong hôm nay?** Đề xuất: **hiện mờ** với nhãn "Đã qua" (giữ bố cục lưới ổn định), không bấm được. Ô đang diễn ra (bắt đầu ≤ bây giờ) tính là đã qua. Có cần chặn đặt sát giờ (ví dụ phải đặt trước ít nhất 30 phút)? Đề xuất: không ở bước này, bước 5 quyết định.
- [ ] **Q7b – Khách chưa đăng nhập có xem được lưới không?** Đề xuất: **có**, lưới công khai; chỉ khi đặt (bước 5) mới cần đăng nhập. Nhân viên / Quản lý xem trang công khai giống khách.
- [ ] **Q8 – Tham số môn trên URL dùng id hay slug?** Bảng `sports` chưa có slug. Đề xuất: dùng **id** (`?sport=2`), không đổi schema. Phương án tốt cho SEO hơn: thêm slug môn (`?sport=pickleball`) – cần migration, để sau.
- [ ] **Q9 – Bảng giá công khai hiển thị theo sân con hay theo môn?** Các sân con trong cụm có thể khác giá. Đề xuất: theo **sân con đang chọn** (cùng tab với lưới), gom ngày giống nhau (BR-08). Phương án gọn hơn: chỉ hiện "Giá từ – đến" theo môn.
- [ ] **Q10 – ISR và độ tươi dữ liệu?** Đề xuất: `/venues/[slug]` `revalidate = 300` giây (thông tin, bảng giá), `/` và `/venues` render động hoặc `revalidate = 60` (vì có tham số lọc); **lưới giờ lấy phía trình duyệt** (TanStack Query, làm mới khi đổi ngày / quay lại tab), không qua ISR. Không làm revalidate theo yêu cầu khi Quản lý sửa (chấp nhận trễ ≤ 5 phút). Phương án khác: gọi `revalidatePath` từ API khi admin sửa – cần cơ chế bí mật giữa api và web, để sau.
- [ ] **Q11 – Phân trang `/venues`?** Đề xuất: 12 cụm / trang, phân trang bằng số trang trên URL (`?page=2`) để Google đọc được; không dùng cuộn vô hạn.
- [ ] **Q12 – Ảnh khi chưa có dịch vụ lưu ảnh?** Đề xuất: ảnh minh hoạ tĩnh theo môn (3 ảnh trong `web/public`, có `alt`) cho thẻ cụm; một ảnh Open Graph mặc định 1200×630 cho mọi trang (hoặc ảnh OG sinh động bằng `opengraph-image.tsx` có tên cụm). Upload ảnh thật để bản sau.
- [ ] **Q13 – Slug cũ sau khi Quản lý đổi slug?** Đề xuất: trả **404** (không lưu lịch sử slug, không chuyển hướng 301) – ghi rõ hạn chế; sitemap tự cập nhật slug mới. Phương án khác: bảng lưu slug cũ + 301 (để bản 2).
- [ ] **Q14 – Hiện giá trên ô lưới?** Đề xuất: không – ô chỉ hiện giờ và trạng thái; giá xem ở bảng giá ngay dưới / cạnh lưới, giá chính xác của đơn hiện ở bước 5.
- [ ] **Q15 – Dữ liệu seed cho demo?** Đề xuất: Tech Lead bổ sung seed để có ≥ 3 cụm hiển thị (đủ 3 môn), 1 cụm ngừng hoạt động (kiểm tra ẩn), vài đơn trong 14 ngày tới (có 1 đơn `CANCELLED`) để lưới có đủ 4 trạng thái. Đơn "hôm nay" theo Q-QA-10.

### Quyết định 2026-11-11 (câu hỏi QA, chốt theo đề xuất)

Chi tiết từng câu ở cuối `test-cases.md`.

- **Q-QA-01** Ô không nhận đặt hiển thị chữ **"Nghỉ"**, chú giải "Nghỉ – không nhận đặt", `aria-label` giữ "không nhận đặt" (AC-04.1, BR-09).
- **Q-QA-02** Ô "Đã qua": chữ xám, không làm mờ, tương phản ≥ 4.5:1, không bấm được (AC-04.3).
- **Q-QA-03** Ô Ngày trang chủ là ô chọn 14 ngày; `?date=` ngoài khoảng ở `/venues` bị bỏ qua (AC-01.5).
- **Q-QA-04** Tự cuộn bảng máy tính tới ô đầu tiên không phải "Đã qua"; trước giờ mở → đầu bảng, sau giờ đóng → cuối bảng; điện thoại không tự cuộn (AC-04.6).
- **Q-QA-05** Nhãn nhóm ngày: 2 ngày liền nhau ", ", từ 3 ngày liên tiếp "–", đủ 7 ngày "Cả tuần" (AC-03.2).
- **Q-QA-06** Tìm từ khoá và sắp tên theo collation MySQL; "d"/"đ" và thứ tự "Đ" là giới hạn đã biết (BR-04).
- **Q-QA-07** Canonical: có bộ lọc hoặc `page=1` → `/venues`; `page ≥ 2` không lọc → `/venues?page=<trang thực>`; `page` vượt số trang hiện trang cuối, không chuyển hướng (AC-02.6, AC-05.2).
- **Q-QA-08** Web bỏ `minPrice` trên URL (BR-04).
- **Q-QA-09** Dòng tóm tắt khi lọc giờ: "Còn trống HH:mm – HH:mm, dd/MM/yyyy" (khung 60 phút); chấp nhận khác biệt với lưới 30 phút (AC-02.4).
- **Q-QA-10** Đơn seed hôm nay: bắt đầu ở mốc 30 phút kế tiếp sau `bây giờ + 2 giờ`, dài 60 phút, ở sân Pickleball đầu tiên của cụm Ánh Dương; không tạo nếu giờ kết thúc vượt giờ đóng cửa (bổ sung Q15).
- **Q-QA-11** Response lỗi của API tra cứu trả `Cache-Control: no-store` (BR-15).
- **Q-QA-12** Description ≤ 160 ký tự tính cả "…", đếm theo NFC (AC-05.2).
- **Q-QA-13** Lighthouse đo bằng DevTools chế độ Mobile, bản build, dữ liệu seed, cửa sổ ẩn danh; trang chi tiết đo "Nhà thi đấu Bình Minh" (BR-14).
