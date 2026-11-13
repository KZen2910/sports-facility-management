# Yêu cầu: Đặt sân một lần

- **Slug:** `booking` · **Trạng thái:** Đã duyệt (2026-11-12; Q1–Q15 chốt theo đề xuất; TL-13: 12/11/2026 là Thứ Năm; Q-QA-01..11 và giao diện UI-1..3 chốt 2026-11-12, xem cuối mục 4) · **Màn hình:** `/booking/new` (mục 3 `docs/plan.md`, bước 5 trong `docs/roadmap.md`; Figma: "Đặt sân", 1 trong 5 màn hình chính)
- **Liên quan:** chống đặt trùng bằng transaction + khoá dòng sân (ADR-0001, CLAUDE.md); sân / cụm / môn ngừng hoạt động không nhận đơn (ADR-0003, `COURT_UNAVAILABLE`); giờ mở cửa `HH:mm` giờ VN, cho phép `24:00` (ADR-0004); giá tính theo phút qua nhiều khung, thiếu khung → `NO_PRICE_RULE`, chờ khoá quá 5 giây → `SERVER_BUSY` (ADR-0005); lưới giờ và link `/booking/new?courtId=&date=&start=` (chức năng `venue-browse`, BR-09, BR-13); chỉ Khách hàng đặt sân, chưa đăng nhập thì về `/login` rồi quay lại (chức năng `auth`, BR-12, BR-15). API `POST /api/bookings` đã có, bước này hoàn thiện và làm giao diện.

## 1. User story và tiêu chí chấp nhận

### US-01: Mở trang đặt sân từ ô Trống
**Là** Khách hàng, **tôi muốn** bấm ô Trống trên lưới giờ và tới thẳng trang đặt sân đã điền sẵn sân, ngày, giờ **để** không phải chọn lại.

- **AC-01.1** Given đã đăng nhập vai trò Khách hàng When mở `/booking/new?courtId=5&date=2026-11-12&start=18:00` Then thấy `h1` "Đặt sân", tên cụm sân, địa chỉ, giờ mở cửa; sân con "Sân 1" (môn), ngày `12/11/2026`, giờ bắt đầu `18:00`, thời lượng mặc định 60 phút (BR-02, Q1) đã chọn sẵn; giờ kết thúc `19:00` hiện ngay.
- **AC-01.2** (chưa đăng nhập) Given chưa đăng nhập When mở link trên Then chuyển tới `/login`, đăng nhập (hoặc đăng ký) xong quay lại đúng `/booking/new?courtId=5&date=2026-11-12&start=18:00` (BR-12 `auth`).
- **AC-01.3** (không có quyền) Given đăng nhập vai trò Nhân viên hoặc Quản lý When mở `/booking/new` Then thấy trang "Không có quyền" (BR-15 `auth`); gọi thẳng API đặt sân → bị từ chối, không tạo đơn (BR-10).
- **AC-01.4** (tham số sai) `courtId` thiếu / không phải số / không tồn tại / sân con không hiển thị (sân, cụm hoặc môn ngừng) → hiện "Không tìm thấy sân để đặt" kèm liên kết "Tìm sân khác" về `/venues`, không có form. `date` sai định dạng hoặc ngoài 14 ngày → chọn hôm nay. `start` không phải mốc 30 phút / ngoài giờ mở cửa / đã qua → để trống giờ bắt đầu, khách tự chọn. Không báo lỗi trang cho `date`, `start` sai (BR-03).
- **AC-01.5** (tải / lỗi) Đang tải thông tin sân → skeleton form; lỗi tải → "Không tải được thông tin sân" kèm nút "Thử lại".

### US-02: Chọn sân con, ngày, giờ, thời lượng và xem giá
**Là** Khách hàng, **tôi muốn** đổi sân con, ngày, giờ bắt đầu, thời lượng và thấy ngay tổng tiền **để** biết chính xác mình trả bao nhiêu trước khi xác nhận.

- **AC-02.1** Given đang ở trang đặt sân Then chọn được: sân con (các sân con hiển thị cùng cụm, nhóm theo môn), ngày (hôm nay → 13 ngày sau, BR-03), giờ bắt đầu (mốc 30 phút trong giờ mở cửa), thời lượng 60 / 90 / 120 / … / 240 phút (BR-02). Đổi lựa chọn nào thì URL cập nhật `courtId`, `date`, `start` (tải lại giữ nguyên lựa chọn).
- **AC-02.2** Given cụm mở `06:00 – 23:00` Then giờ bắt đầu và thời lượng nào làm khung giờ vượt giờ đóng cửa không chọn được (ví dụ bắt đầu `22:30` không có lựa chọn nào vì tối thiểu 60 phút; bắt đầu `22:00` chỉ chọn được 60 phút) (BR-04).
- **AC-02.3** Given dữ liệu lưới giờ của sân con và ngày đang chọn Then giờ bắt đầu "Đã qua", "Đã đặt", "Nghỉ" không chọn được; tổ hợp giờ bắt đầu + thời lượng chạm ô "Đã đặt" / "Nghỉ" cũng không chọn được (dùng lại trạng thái ô của `venue-browse` BR-09). Lý do hiển thị (Q-QA-07): ô tự nó không Trống → lý do của chính ô đó ("Đã qua" / "Đã đặt" / "Nghỉ"); ô Trống nhưng không đủ 60 phút liền nhau (ô sau bị chặn hoặc chạm giờ đóng cửa) → trạng thái `TOO_SHORT`, nhãn ô "< 1 giờ", chú giải và sr-only ghi đầy đủ "không đủ 1 giờ liền nhau". Ô bắt đầu đang chọn nền emerald-700, chữ trắng "Đã chọn" (UI-3); các ô tiếp theo trong khoảng đã chọn cũng được tô (UI-1). Đây chỉ là gợi ý trên giao diện; máy chủ kiểm tra lại khi xác nhận (BR-06).
- **AC-02.4** Given chọn Sân 1, Thứ Năm `12/11/2026`, `16:00`, 120 phút, bảng giá `06:00–17:00` 200.000 ₫/giờ và `17:00–23:00` 300.000 ₫/giờ Then hiện "16:00 – 18:00, Thứ Năm 12/11/2026" (thứ viết đầy đủ "Thứ Hai … Thứ Bảy", "Chủ nhật", Q-QA-01), chi tiết giá "16:00 – 17:00 · 200.000 ₫", "17:00 – 18:00 · 300.000 ₫" và **Tổng 500.000 ₫**. Giá lấy từ máy chủ (BR-07, Q7), không tự tính ở trình duyệt.
- **AC-02.5** (chưa chọn đủ) Chưa có giờ bắt đầu hoặc tổ hợp không hợp lệ → không hiện tổng tiền, nút "Xác nhận đặt sân" bị khoá, kèm gợi ý "Chọn giờ bắt đầu".
- **AC-02.6** (không có khung trống) Ngày đang chọn không còn giờ bắt đầu nào hợp lệ → "Ngày này đã hết giờ trống, hãy chọn ngày khác hoặc sân khác".
- **AC-02.7** (lỗi báo giá, Q-QA-08) Lỗi mạng / `500` / `429` khi lấy giá → "Không lấy được giá, vui lòng thử lại" kèm nút "Thử lại". Lỗi nghiệp vụ (`NO_PRICE_RULE`, `PAST_TIME`, `OUT_OF_BOOKING_WINDOW`, `COURT_UNAVAILABLE`, `OUTSIDE_OPENING_HOURS`, `NOT_FOUND`) → câu theo bảng mã lỗi (như khi xác nhận) và hành động tương ứng (tải lại lưới / ngữ cảnh), **không** có nút "Thử lại". Mọi trường hợp: nút xác nhận bị khoá tới khi có giá.

### US-03: Xác nhận đặt sân
**Là** Khách hàng, **tôi muốn** bấm xác nhận một lần và nhận kết quả rõ ràng **để** chắc chắn mình đã có sân.

- **AC-03.1** Given đã chọn Sân 1, `12/11/2026`, `18:00 – 19:00`, tổng 300.000 ₫, khung còn trống When bấm "Xác nhận đặt sân" Then tạo 1 đơn trạng thái theo BR-08 (đề xuất "Đã xác nhận", Q3), giá do máy chủ tính; trang hiện "Đặt sân thành công" với mã đơn, cụm sân, sân con, ngày, giờ `18:00 – 19:00`, tổng 300.000 ₫, trạng thái, và nút "Đặt thêm sân" / "Xem đơn của tôi" (BR-11, Q9).
- **AC-03.2** Given đã đặt thành công When quay lại trang cụm sân Then ô `18:00`, `18:30` của Sân 1 ngày đó hiện "Đã đặt".
- **AC-03.3** (bấm 2 lần / mạng chập chờn) When bấm "Xác nhận" liên tục hoặc trình duyệt gửi lại yêu cầu Then chỉ có tối đa 1 đơn được tạo; trong lúc gửi nút bị khoá và hiện "Đang đặt sân…" (BR-12, Q10). Nếu yêu cầu gửi lại đụng đúng đơn vừa tạo của chính khách → báo "Bạn đã đặt khung giờ này rồi" kèm thông tin đơn, không báo "đã có người đặt".
- **AC-03.4** (giá đổi) Given giá đã thay đổi giữa lúc xem và lúc xác nhận (Quản lý sửa bảng giá) When xác nhận Then không tạo đơn, báo "Giá sân vừa thay đổi, tổng mới là 350.000 ₫. Vui lòng xác nhận lại" và hiện giá mới (BR-07, Q8).

### US-04: Được báo rõ khi không đặt được
**Là** Khách hàng, **tôi muốn** biết chính xác vì sao không đặt được và nên làm gì tiếp **để** chọn giờ / sân khác ngay.

- **AC-04.1** (trùng giờ) Given khách khác vừa đặt Sân 1 `18:00 – 19:00` When tôi xác nhận `18:30 – 19:30` Then không tạo đơn, báo "Khung giờ này đã có người đặt, vui lòng chọn giờ khác"; dữ liệu giờ trống tự tải lại để ô đó hiện "Đã đặt". Đơn đã huỷ không gây trùng; khung liền kề (`19:00 – 20:00`) vẫn đặt được (BR-05).
- **AC-04.2** (ngoài giờ mở cửa) Given cụm mở `06:00 – 23:00` When gửi (kể cả gọi thẳng API) khung `22:30 – 23:30` hoặc `05:30 – 06:30` Then không tạo đơn, báo "Khung giờ này nằm ngoài giờ mở cửa của sân (06:00 – 23:00)" với mã lỗi riêng `OUTSIDE_OPENING_HOURS` (BR-04). Cụm mở tới `24:00`: `23:00 – 24:00` đặt được, giao diện (giờ kết thúc, báo giá, khối thành công) hiện **"23:00 – 24:00"** với ngày là ngày bắt đầu, không hiện "00:00" (Q-QA-02); khung qua nửa đêm (`23:30 – 00:30`) bị từ chối.
- **AC-04.3** (sân ngừng nhận đặt) Sân con, cụm hoặc môn vừa bị ngừng → "Sân này đang tạm ngừng nhận đặt, vui lòng chọn sân khác".
- **AC-04.4** (chưa có giá) Khung giờ có phút chưa được bảng giá phủ → "Sân chưa có giá cho khung giờ này".
- **AC-04.5** (dữ liệu sai, gọi thẳng API) Giờ bắt đầu **hoặc** kết thúc không theo mốc 30 phút (kể cả thời lượng 59 / 75 / 241 phút) → 400 "Chỉ đặt theo mốc 30 phút (ví dụ 18:00, 18:30)"; thời lượng là bội 30 nhưng < 60 hoặc > 240 phút (30, 270…) → 422 `INVALID_DURATION` "Mỗi lần đặt từ 1 đến 4 giờ" (Q-QA-03); giờ bắt đầu đã qua → "Không thể đặt khung giờ đã qua"; ngày ngoài 14 ngày tới → "Chỉ đặt được từ hôm nay đến 13 ngày tới"; gửi kèm giá, trạng thái, mã người dùng → bị bỏ qua, máy chủ tự tính (BR-09).
- **AC-04.6** (hệ thống bận / phiên hết hạn) Chờ khoá quá 5 giây → "Hệ thống đang bận, vui lòng thử lại sau ít giây" kèm nút "Thử lại"; phiên đăng nhập hết hạn khi bấm xác nhận → chuyển `/login` rồi quay lại trang đặt sân với lựa chọn cũ (URL giữ `courtId`, `date`, `start`; thời lượng theo Q1). Mọi thông báo bằng tiếng Việt theo `error.code`, không hiện mã HTTP, trong khối `role="alert"` cạnh nút xác nhận; trên mobile khối này nằm trong vùng dính đáy, phía trên nút xác nhận, thấy ngay không cần cuộn (UI-2) (BR-13).

### US-05: Hai người đặt cùng lúc chỉ một người được
**Là** Khách hàng, **tôi muốn** hệ thống không bao giờ nhận hai đơn trùng giờ trên cùng một sân **để** tới sân không bị tranh chỗ.

- **AC-05.1** Given 2 khách gửi yêu cầu đặt Sân 1 `18:00 – 19:00` cùng lúc (song song) Then đúng 1 yêu cầu thành công, yêu cầu kia nhận lỗi trùng giờ (409 `BOOKING_CONFLICT`); DB có đúng 1 đơn chưa huỷ cho khung đó. Test tự động chạy lặp ≥ 10 vòng đều đạt (BR-05).
- **AC-05.2** Given 2 yêu cầu song song chồng một phần (`18:00 – 19:30` và `19:00 – 20:00`) Then đúng 1 thành công.
- **AC-05.3** Given 2 yêu cầu song song khung liền kề (`18:00 – 19:00` và `19:00 – 20:00`) hoặc cùng giờ ở 2 sân con khác nhau Then cả 2 thành công (khoá theo từng sân con, không chặn sân khác).

## 2. Quy tắc nghiệp vụ

| Mã | Quy tắc |
| --- | --- |
| BR-01 | Chỉ **Khách hàng** đã đăng nhập đặt được sân, đơn luôn đứng tên chính người đang đăng nhập (`userId` lấy từ phiên, không lấy từ dữ liệu gửi lên). Nhân viên / Quản lý đặt hộ: không làm ở bước này (Q12). |
| BR-02 | **Thời lượng:** bội số 30 phút, tối thiểu **60 phút**, tối đa **240 phút** (giữ như API hiện có); mặc định 60 phút (Q1). Giờ bắt đầu và kết thúc theo mốc 30 phút giờ VN (`:00`, `:30`). |
| BR-03 | **Khoảng đặt:** giờ bắt đầu phải **sau thời điểm hiện tại** (Q4: có thêm thời gian tối thiểu trước giờ chơi hay không) và ngày chơi trong **hôm nay → hôm nay + 13 ngày** giờ VN (14 ngày, khớp lưới `venue-browse` BR-07, Q5). Máy chủ chặn cả hai; giao diện không cho chọn. |
| BR-04 | **Giờ mở cửa:** khung `[start, end)` phải nằm trọn trong giờ mở cửa của cụm **trong cùng một ngày giờ VN**: `openTime ≤ start` và `end ≤ closeTime` (`closeTime = 24:00` nghĩa là nửa đêm cuối ngày đó). Không cho đơn qua nửa đêm. Sai → 422 `OUTSIDE_OPENING_HOURS` "Khung giờ này nằm ngoài giờ mở cửa của sân (HH:mm – HH:mm)". Giờ mở cửa đọc trong cùng transaction, sau khi đã khoá. |
| BR-05 | **Chống trùng (bắt buộc, ADR-0001):** trong `prisma.$transaction`, khoá dòng sân con (`FOR UPDATE`) trước, rồi mới kiểm tra trùng. Trùng khi `start < otherEnd && end > otherStart` với đơn **chưa huỷ** (`PENDING`, `CONFIRMED`, `CHECKED_IN`) cùng sân con; đơn `CANCELLED` không tính. Trùng → 409 `BOOKING_CONFLICT`. Khung liền kề không trùng. |
| BR-06 | **Thứ tự kiểm tra** (để kết quả nhất quán, QA test được): (1) dữ liệu gửi lên (400 – mốc 30 phút, kết thúc sau bắt đầu); (2) thời lượng 60–240 (422 `INVALID_DURATION`); (3) giờ đã qua (422 `PAST_TIME`); (4) ngoài 14 ngày (422, mã do Tech Lead đặt, ví dụ `OUT_OF_BOOKING_WINDOW`); trong transaction sau khi khoá: (5) sân không tồn tại (404 `NOT_FOUND`); (6) sân / cụm / môn ngừng (422 `COURT_UNAVAILABLE`); (7) ngoài giờ mở cửa (422 `OUTSIDE_OPENING_HOURS`); (8) trùng giờ (409 `BOOKING_CONFLICT`); (9) thiếu giá (422 `NO_PRICE_RULE`); (10) giá khác giá khách đã xem (409 `PRICE_CHANGED`, nếu chốt Q8). Chờ khoá > 5 giây → 503 `SERVER_BUSY`, không tự thử lại. Lưới / gợi ý trên giao diện không thay thế các kiểm tra này. |
| BR-07 | **Giá:** máy chủ tính theo phút qua mọi khung giá của sân con (ADR-0005), kiểu `Decimal`, VND không phần lẻ. Trang đặt sân lấy giá (tổng + chi tiết theo khung) từ máy chủ trước khi xác nhận (Q7); khi xác nhận máy chủ tính lại, giá trên đơn là giá tính lúc tạo đơn. Hiển thị `300.000 ₫`. |
| BR-08 | **Trạng thái đơn mới:** đề xuất `CONFIRMED` ("Đã xác nhận") vì bản 1 chưa có thanh toán; `PENDING` để dành cho giữ chỗ chờ thanh toán VNPay (bản 2) (Q3). Đơn mới không gắn đơn định kỳ (`recurringId` trống). |
| BR-09 | Chỉ nhận `courtId`, `startAt`, `endAt`, `expectedPrice` (tuỳ chọn, Q8) qua `validate(schema)`; giá, trạng thái, `userId` không bao giờ lấy từ dữ liệu gửi lên. `courtId`: số nguyên dương hoặc chuỗi chỉ gồm chữ số `^\d+$` (ví dụ `"5"`); `true`, `[5]`, `"0x10"`, `"1e1"`, `" 5 "` → 400 (Q-QA-04). `expectedPrice`: chuỗi khớp `^(0\|[1-9]\d{0,11})$` (`"0300000"`, `"300000.00"`, kiểu số → 400); máy chủ so với giá tính lại bằng `Decimal`, không so chuỗi (Q-QA-05). |
| BR-10 | **Quyền:** API đặt sân dùng `requireAuth` + `requireRole(CUSTOMER)`; chưa đăng nhập → 401, sai vai trò → 403, không tạo đơn. Trang `/booking/new` riêng tư: `robots: { index: false }`. |
| BR-11 | **Sau khi đặt:** hiện kết quả ngay trên `/booking/new` (không cần trang mới) gồm mã đơn, cụm, sân con, ngày `dd/MM/yyyy`, giờ 24h, tổng tiền, trạng thái; "Xem đơn của tôi" trỏ `/account/bookings` (bước 6) (Q9). Email xác nhận làm ở bước 12. |
| BR-12 | **Chống tạo trùng do bấm 2 lần:** nút xác nhận khoá trong lúc gửi; một yêu cầu gửi lại không được tạo đơn thứ hai (BR-05 tự chặn). Nếu đơn gây trùng là của chính khách với đúng sân và khung giờ đó → trả mã riêng (đề xuất 409 `ALREADY_BOOKED`) kèm thông tin đơn đó, giao diện báo "Bạn đã đặt khung giờ này rồi" (Q10). |
| BR-13 | **Giao diện:** ưu tiên 375px; vùng lấy dữ liệu đủ 4 trạng thái (skeleton, lỗi + "Thử lại", rỗng + hướng dẫn, có dữ liệu); lỗi tiếng Việt theo `error.code` (bảng dưới), mobile đặt khối lỗi trong vùng dính đáy trên nút xác nhận (UI-2); thời gian hiển thị giờ VN, ngày kèm thứ viết đầy đủ "Thứ Năm 12/11/2026" (Q-QA-01), đơn kết thúc lúc nửa đêm hiện "23:00 – 24:00" (Q-QA-02), hàm định dạng dùng chung ở `web/src/lib/format.ts`; input có `label`; dùng được bằng bàn phím. |
| BR-14 | **Giới hạn khách:** đề xuất tối đa **10 đơn sắp tới chưa huỷ** mỗi khách, vượt → 422 (mã do Tech Lead đặt, ví dụ `BOOKING_LIMIT_REACHED`) "Bạn đã có 10 đơn sắp tới, hãy huỷ bớt hoặc chờ sau khi chơi"; và rate limit riêng cho API đặt sân (đề xuất 20 yêu cầu / 15 phút / tài khoản) (Q6). Khách được đặt nhiều sân con cùng giờ (đội đông người). |

Thông báo theo mã lỗi (BR-13):

| Mã | Thông báo |
| --- | --- |
| `BOOKING_CONFLICT` | Khung giờ này đã có người đặt, vui lòng chọn giờ khác |
| `ALREADY_BOOKED` (Q10) | Bạn đã đặt khung giờ này rồi |
| `OUTSIDE_OPENING_HOURS` | Khung giờ này nằm ngoài giờ mở cửa của sân (06:00 – 23:00) |
| `COURT_UNAVAILABLE` | Sân này đang tạm ngừng nhận đặt, vui lòng chọn sân khác |
| `NO_PRICE_RULE` | Sân chưa có giá cho khung giờ này |
| `INVALID_DURATION` | Mỗi lần đặt từ 1 đến 4 giờ |
| `PAST_TIME` | Không thể đặt khung giờ đã qua |
| ngoài 14 ngày | Chỉ đặt được từ hôm nay đến 13 ngày tới |
| `PRICE_CHANGED` (Q8) | Giá sân vừa thay đổi, tổng mới là <giá mới>. Vui lòng xác nhận lại (giao diện ghép từ `details.totalPrice`; `message` của API là "Giá sân vừa thay đổi, vui lòng xác nhận lại", không định dạng tiền – Q-QA-10) |
| `NOT_FOUND`, `COURT_NOT_FOUND` | Không tìm thấy sân để đặt (một câu cho cả hai mã, Q-QA-06) |
| `SERVER_BUSY` | Hệ thống đang bận, vui lòng thử lại sau ít giây |
| `TOO_MANY_REQUESTS` | Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút |
| 403 `FORBIDDEN` | Chỉ tài khoản khách hàng được đặt sân |
| lỗi mạng / 500 | Không đặt được sân, vui lòng thử lại |

**Ngoài phạm vi:** đặt định kỳ (bước 7), xem / huỷ đơn (bước 6), Nhân viên / Quản lý đặt hộ (bước 9 nếu cần), email xác nhận (bước 12), thanh toán và giữ chỗ 10 phút (bản 2), cập nhật lưới real-time (bản 2), ghi chú cho sân, mã giảm giá, chọn nhiều ô liền nhau trực tiếp trên lưới `venue-browse` (Q2), xử lý đơn cũ khi Quản lý đổi giờ mở cửa.

## 3. Sơ đồ luồng

Luồng chính: khách bấm ô Trống → trang đặt sân → chọn và xem giá → xác nhận.

```mermaid
flowchart TD
    A[Bấm ô Trống: /booking/new?courtId&date&start] --> B{Đã đăng nhập?}
    B -- Chưa --> B1[Chuyển /login, đăng nhập xong quay lại] --> A
    B -- Rồi --> C{Vai trò Khách hàng?}
    C -- Không --> C1[Trang Không có quyền]
    C -- Có --> D{Sân con tồn tại và đang nhận đặt?}
    D -- Không --> D1[Không tìm thấy sân để đặt + Tìm sân khác]
    D -- Có --> E[Điền sẵn sân, ngày, giờ; thời lượng 60 phút]
    E --> F[Khách đổi sân con / ngày / giờ / thời lượng]
    F --> G{Tổ hợp hợp lệ trên giao diện?}
    G -- Không --> G1[Khoá nút, gợi ý chọn giờ khác] --> F
    G -- Có --> H[Lấy giá từ máy chủ: tổng + chi tiết]
    H -- Lỗi --> H1[Không lấy được giá + Thử lại] --> H
    H -- Được --> I[Bấm Xác nhận đặt sân, khoá nút]
    I --> J{Dữ liệu, thời lượng, giờ đã qua, 14 ngày hợp lệ?}
    J -- Không --> J1[Báo lỗi tương ứng] --> F
    J -- Có --> K[Transaction: khoá dòng sân FOR UPDATE]
    K -- Chờ khoá > 5s --> K1[Hệ thống đang bận + Thử lại]
    K --> L{Sân / cụm / môn còn hoạt động?}
    L -- Không --> L1[Sân tạm ngừng nhận đặt]
    L -- Có --> M{Trong giờ mở cửa?}
    M -- Không --> M1[OUTSIDE_OPENING_HOURS]
    M -- Có --> N{Trùng đơn chưa huỷ?}
    N -- Trùng đơn của chính khách --> N2[Bạn đã đặt khung giờ này rồi]
    N -- Trùng đơn người khác --> N1[Đã có người đặt, tải lại giờ trống] --> F
    N -- Không --> O{Bảng giá phủ kín và giá không đổi?}
    O -- Thiếu giá --> O1[Sân chưa có giá cho khung giờ này]
    O -- Giá đổi --> O2[Hiện giá mới, xác nhận lại] --> I
    O -- Được --> P[Tạo đơn, commit]
    P --> Q[Đặt sân thành công: chi tiết đơn + Xem đơn của tôi]
```

## 4. Câu hỏi mở

Mỗi câu kèm đề xuất mặc định; nếu chủ dự án không trả lời, Tech Lead dùng đề xuất.

- [ ] **Q1 – Thời lượng chọn thế nào?** Đề xuất: ô chọn 60 / 90 / 120 / 150 / 180 / 210 / 240 phút (bội 30, tối thiểu 60, tối đa 240 như API hiện có), mặc định **60 phút**. Thêm `duration` vào URL (`&duration=90`) để tải lại / đăng nhập lại không mất lựa chọn? Đề xuất: **có**, tuỳ chọn, sai thì về 60.
- [ ] **Q2 – Chọn giờ ở đâu?** Đề xuất: lưới `venue-browse` giữ nguyên (bấm 1 ô = giờ bắt đầu); trang `/booking/new` chọn **giờ bắt đầu + thời lượng**, có dải ô giờ của sân con / ngày đó để nhìn chỗ trống. Phương án khác: chọn nhiều ô liền nhau trên lưới (đẹp hơn nhưng khó dùng trên 375px và bằng bàn phím) – để sau.
- [ ] **Q3 – Trạng thái đơn mới?** Đề xuất: **`CONFIRMED`** ngay (bản 1 không có thanh toán, trả tiền tại sân); `PENDING` dành cho giữ chỗ chờ VNPay ở bản 2. Phương án khác: `PENDING` chờ Nhân viên / Quản lý xác nhận – cần thêm màn duyệt đơn, không có trong kế hoạch bản 1.
- [ ] **Q4 – Đặt sát giờ?** Đề xuất: chỉ yêu cầu giờ bắt đầu **sau thời điểm hiện tại** (khớp lưới: ô chưa bắt đầu là đặt được), không thêm thời gian tối thiểu. Phương án khác: phải trước giờ chơi ≥ 30 phút (để sân kịp chuẩn bị) – khi đó lưới `venue-browse` cũng phải coi ô trong 30 phút tới là "Đã qua" để không lệch.
- [ ] **Q5 – Đặt trước tối đa bao xa?** Đề xuất: **14 ngày** (hôm nay + 13), giống lưới; máy chủ chặn thêm (hiện API chưa chặn). Đặt định kỳ (bước 7) có giới hạn riêng.
- [ ] **Q6 – Chống spam / giới hạn mỗi khách?** Đề xuất: tối đa **10 đơn sắp tới chưa huỷ** / khách + rate limit API đặt sân **20 yêu cầu / 15 phút / tài khoản** (BR-14). Phương án khác: giới hạn theo ngày (ví dụ 4 giờ chơi / khách / ngày) hoặc không giới hạn (chỉ rate limit chung 300 / 15 phút / IP).
- [ ] **Q7 – Giá trước khi xác nhận lấy từ đâu?** Đề xuất: API **báo giá** riêng (chỉ đọc, không khoá, không tạo đơn) trả tổng + chi tiết theo khung giá, dùng cùng hàm tính giá với lúc đặt; Tech Lead thiết kế. Phương án khác: trình duyệt tự tính từ bảng giá công khai – dễ lệch với máy chủ, không đề xuất.
- [ ] **Q8 – Giá đổi giữa lúc xem và lúc xác nhận?** Đề xuất: trang gửi kèm **giá khách đã thấy**; máy chủ tính lại, khác → 409 `PRICE_CHANGED` kèm giá mới, không tạo đơn, khách xác nhận lại. Phương án đơn giản hơn: luôn tạo đơn theo giá mới và hiện giá cuối ở màn thành công (khách có thể bất ngờ).
- [ ] **Q9 – Đặt xong chuyển đi đâu?** Đề xuất: hiện **kết quả ngay trên `/booking/new`** (BR-11), nút "Xem đơn của tôi" → `/account/bookings` (trang này làm ở bước 6; trước đó nút trỏ trang chưa có – chấp nhận hoặc tạm ẩn nút tới bước 6?). Phương án khác: trang chi tiết đơn `/account/bookings/[id]` – thêm màn hình, không có trong `plan.md`.
- [ ] **Q10 – Bấm 2 lần / mạng chập chờn?** Đề xuất: khoá nút khi gửi + máy chủ trả **409 `ALREADY_BOOKED`** (kèm mã đơn) khi đơn gây trùng là của chính khách, cùng sân con và đúng khung giờ (BR-12) – không cần đổi schema. Phương án khác: header `Idempotency-Key` lưu theo khách (cần bảng / cột mới) – chuẩn hơn nhưng nặng cho bản 1.
- [ ] **Q11 – Số điện thoại có bắt buộc khi đặt?** Schema `users.phone` tuỳ chọn. Đề xuất: **không bắt buộc** ở bản 1; trang đặt sân hiện họ tên, email, số điện thoại (nếu có) của khách để Nhân viên liên hệ, kèm gợi ý "Thêm số điện thoại ở Hồ sơ" khi trống. Phương án khác: bắt buộc có số điện thoại, nhập ngay trên trang đặt sân (cần API sửa hồ sơ – bước 6).
- [ ] **Q12 – Nhân viên / Quản lý đặt hộ khách (khách gọi điện)?** Đề xuất: **không** ở bước này (BR-15 `auth` chỉ Khách hàng); xem xét ở bước 9 (`admin-bookings`).
- [ ] **Q13 – Ghi chú cho sân (ví dụ "cần mượn vợt")?** Schema `bookings` chưa có cột. Đề xuất: **không làm** ở bản 1.
- [ ] **Q14 – Trang đặt sân lấy thông tin sân con từ `courtId` thế nào?** Link hiện chỉ có `courtId`, không có slug cụm. Đề xuất: Tech Lead thêm API công khai lấy sân con + cụm + các sân con cùng cụm theo `courtId` (hoặc thêm `venue=<slug>` vào link của lưới). Ghi lại để Tech Lead chọn.
- [ ] **Q15 – Seed / dữ liệu test?** Đề xuất: Tech Lead đảm bảo seed có cụm mở tới `24:00` và cụm có khung giá thiếu (để test `OUTSIDE_OPENING_HOURS`, `NO_PRICE_RULE` từ giao diện).

### Quyết định đã chốt (2026-11-12)

Chủ dự án chốt câu hỏi của QA (cuối `test-cases.md`) và câu hỏi giao diện Figma (`ui-design.md`) **theo đề xuất**:

| Mã | Quyết định | Ảnh hưởng |
| --- | --- | --- |
| Q-QA-01 | Ngày kèm thứ viết đầy đủ "Thứ Hai … Thứ Bảy", "Chủ nhật" + `dd/MM/yyyy`, ví dụ "Thứ Năm 12/11/2026" | AC-02.4, BR-13 |
| Q-QA-02 | Đơn 23:00–24:00 (cụm mở tới `24:00`) hiển thị "23:00 – 24:00", ngày là ngày bắt đầu | AC-04.2, BR-13 |
| Q-QA-03 | Giờ bắt đầu / kết thúc lệch mốc 30 phút (59, 75, 241 phút) → 400; bội 30 ngoài 60–240 → 422 `INVALID_DURATION` | AC-04.5, BR-06 bước 1–2 |
| Q-QA-04 | `courtId` chỉ nhận số nguyên dương hoặc chuỗi `^\d+$` | BR-09 |
| Q-QA-05 | `expectedPrice` khớp `^(0\|[1-9]\d{0,11})$`; so giá bằng `Decimal` | BR-09 |
| Q-QA-06 | Chấp nhận báo giá công khai phân biệt `NOT_FOUND` / `COURT_UNAVAILABLE`; web hiện cùng câu "Không tìm thấy sân để đặt" cho `NOT_FOUND` và `COURT_NOT_FOUND` | Bảng thông báo |
| Q-QA-07 | Ô Trống nhưng không đủ 1 giờ liền nhau → lý do `TOO_SHORT`, nhãn ô "< 1 giờ"; ô tự không Trống → lý do của chính ô | AC-02.3 |
| Q-QA-08 | Lỗi nghiệp vụ khi báo giá → câu theo mã lỗi, không có "Thử lại"; lỗi mạng / `500` / `429` → "Không lấy được giá, vui lòng thử lại" + "Thử lại" | AC-02.7 |
| Q-QA-09 | Theo `api/prisma/seed.ts`: sân thiếu giá là **Nhà thi đấu Bình Minh – Sân cầu lông 2**, hở giá 11:00–13:00 mọi ngày (cụm mở 05:00–22:00). `docs/api/README.md` đúng; design.md mục 3 ghi nhầm "Sân cầu lông 1" (Tech Lead sửa) | Q15, test giao diện / Postman |
| Q-QA-10 | `message` API của `PRICE_CHANGED`: "Giá sân vừa thay đổi, vui lòng xác nhận lại"; giao diện tự ghép giá mới từ `details.totalPrice` | Bảng thông báo |
| Q-QA-11 | Đổi kỳ vọng `pricing` TC-086, TC-089 sang `422 OUTSIDE_OPENING_HOURS` trong cùng PR, ghi chú "đổi theo booking BR-04", không xoá test | BR-04, BR-06 |
| UI-1 | Tô cả khoảng giờ đã chọn trên lưới (ô bắt đầu và các ô tiếp theo trong khoảng) | AC-02.3 |
| UI-2 | Mobile: khối báo lỗi nằm trong vùng dính đáy, phía trên nút xác nhận | AC-04.6, BR-13 |
| UI-3 | Ô "Đã chọn" nền emerald-700, chữ trắng (không dùng primary đen, để không lẫn ô "Đã đặt") | AC-02.3 |
