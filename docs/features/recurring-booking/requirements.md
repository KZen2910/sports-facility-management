# Yêu cầu: Đặt sân định kỳ hằng tuần

- **Slug:** `recurring-booking` · **Trạng thái:** Đã duyệt (2026-11-15; Q1–Q18 chốt theo đề xuất; TL-7, TL-8 đã sửa; Q-QA-01..07 chốt theo đề xuất 2026-11-17) · **Màn hình:** `/booking/new` (thêm khối "Định kỳ hằng tuần"), `/account/bookings` (nhãn "Định kỳ", nút "Huỷ cả chuỗi") – mục 3 `docs/plan.md`, bước 7 trong `docs/roadmap.md`. Figma: không vẽ mới (màn hình "Đặt sân" đã có ở bước 5, chỉ thêm khối).
- **Liên quan:** mọi quy tắc đặt một lần của `booking` áp cho **từng buổi** (BR-02 thời lượng 60–240 bội 30, BR-04 giờ mở cửa, BR-05 chống trùng + khoá dòng sân – ADR-0001, BR-06 thứ tự kiểm tra, BR-07 giá theo phút – ADR-0005, BR-12 bấm 2 lần – ADR-0007, BR-14 giới hạn 10 đơn – TL-3); huỷ từng buổi dùng lại API huỷ của `my-account` (BR-06, BR-07, BR-09, ADR-0009); bất biến mọi đơn ≤ 240 phút (my-account BR-03, Q-QA-05); sân / cụm / môn ngừng hoạt động (ADR-0003). Schema đã có `recurring_bookings` (`dayOfWeek`, `startTime`, `endTime`, `startDate`, `weeks`) và `bookings.recurringId`. Chính sách tuần trùng đã chốt: **tất cả hoặc không** (Q1, ADR-0010). Thiết kế: [design.md](design.md); quyết định Tech Lead đưa vào yêu cầu ở mục 5.

## 1. User story và tiêu chí chấp nhận

Ví dụ dùng chung: bây giờ là **18:00 Chủ Nhật 15/11/2026** (giờ VN). Cụm ABC mở `06:00 – 23:00`; Sân 1 (pickleball) giá Thứ Ba `17:00 – 22:00` là `300.000 ₫/giờ`. Khách đặt **Thứ Ba hằng tuần `18:00 – 19:30`, từ 17/11/2026, 8 tuần** → 8 buổi 17/11, 24/11, 01/12, 08/12, 15/12, 22/12, 29/12/2026, 05/01/2027; mỗi buổi `450.000 ₫`, tổng `3.600.000 ₫`. Các câu thông báo và con số dưới đây theo đề xuất ở mục 4 (đã chốt).

### US-01: Chọn đặt định kỳ và xem trước các buổi
**Là** Khách hàng, **tôi muốn** chọn "Định kỳ hằng tuần" trên trang đặt sân và thấy trước từng buổi kèm tình trạng và giá **để** biết chắc cả chuỗi có đặt được không trước khi xác nhận.

- **AC-01.1** Given khách đã chọn Sân 1, ngày 17/11/2026, `18:00 – 19:30` trên `/booking/new` When chọn "Định kỳ hằng tuần" (mặc định là "Một lần") và chọn số tuần `8` Then thấy tóm tắt "Thứ Ba hằng tuần, 18:00 – 19:30, từ 17/11/2026 đến 05/01/2027 (8 buổi)" và danh sách 8 buổi, mỗi buổi có ngày kèm thứ, giờ, giá `450.000 ₫`, tình trạng "Trống"; tổng `3.600.000 ₫` (BR-03, BR-07). Giá và tình trạng lấy từ máy chủ (báo giá chuỗi), không tính ở trình duyệt.
- **AC-01.2** Thứ trong tuần lấy theo ngày bắt đầu đã chọn (không có ô chọn thứ riêng); đổi ngày bắt đầu sang 18/11/2026 → tóm tắt thành "Thứ Tư hằng tuần", danh sách và giá tải lại (BR-02, Q16).
- **AC-01.3** (có tuần trùng) Given buổi 08/12/2026 trên Sân 1 đã có người đặt `19:00 – 20:00` When xem trước Then buổi 08/12 hiện "Đã có người đặt" (nổi bật, kèm chữ, không chỉ màu), phía trên danh sách báo "1 buổi bị trùng: Thứ Ba 08/12/2026. Hãy đổi giờ, sân, ngày bắt đầu hoặc số tuần" và nút "Xác nhận đặt" bị khoá (BR-05, Q1). Nếu đơn gây trùng là của **chính khách** (đơn một lần hoặc buổi của chuỗi khác) → buổi đó hiện "Bạn đã có đơn giờ này" thay cho "Đã có người đặt", nút xác nhận cũng khoá; buổi trùng **cả** đơn của chính khách **và** đơn người khác → hiện "Đã có người đặt" (`BOOKED` ưu tiên, Q-QA-02); không bao giờ hiện mã đơn hay thông tin của người đặt khác (BR-05, TL-2).
- **AC-01.4** (dữ liệu sai) Số tuần ngoài 2–12 hoặc không phải số nguyên (`1`, `13`, `2.5`, `abc`) → giao diện không cho chọn (ô chọn 2–12, mặc định `4`); gọi thẳng API → 400 "Số tuần từ 2 đến 12" (BR-02). Thời lượng, mốc 30 phút, giờ mở cửa sai → cùng lỗi như đặt một lần (booking BR-02, BR-04), báo một lần cho cả chuỗi.
- **AC-01.5** (tải / lỗi) Đang lấy báo giá chuỗi → skeleton danh sách buổi, nút xác nhận khoá; lỗi → "Không lấy được thông tin các buổi" kèm "Thử lại". Màn 375px: danh sách buổi dạng thẻ dọc, tổng tiền và nút xác nhận trong vùng dính đáy (booking UI-2).

### US-02: Xác nhận đặt cả chuỗi
**Là** Khách hàng, **tôi muốn** xác nhận một lần để giữ sân cố định hằng tuần **để** đội không phải đặt lại mỗi tuần.

- **AC-02.1** Given xem trước như AC-01.1, tất cả "Trống" When bấm "Xác nhận đặt 8 buổi" Then máy chủ trong **một transaction** khoá dòng Sân 1, kiểm tra trùng cho cả 8 khoảng giờ, tạo 1 chuỗi định kỳ và 8 đơn `CONFIRMED` trỏ về chuỗi; trang hiện kết quả: mã chuỗi, cụm, sân, "Thứ Ba hằng tuần, 18:00 – 19:30", danh sách 8 buổi kèm mã đơn, tổng `3.600.000 ₫`, "Thanh toán tại sân", nút "Xem đơn của tôi" (BR-04, BR-08).
- **AC-02.2** (trùng lúc xác nhận) Given lúc xem trước 8 buổi đều trống, nhưng trước khi bấm có người đặt Sân 1 `18:00 – 19:00` ngày 01/12/2026 When xác nhận Then **không tạo buổi nào** (Q1 – tất cả hoặc không), máy chủ trả 409 kèm danh sách ngày trùng, giao diện báo "Có 1 buổi đã có người đặt: Thứ Ba 01/12/2026. Chưa có buổi nào được đặt" và tải lại danh sách xem trước.
- **AC-02.3** (đặt song song) Hai khách xác nhận cùng lúc hai chuỗi chồng nhau ở ít nhất 1 buổi trên cùng sân (hoặc một chuỗi và một đơn một lần) → đúng 1 yêu cầu thành công, yêu cầu còn lại nhận 409 và không tạo buổi nào (BR-04, test bắt buộc).
- **AC-02.4** (bấm 2 lần / gửi lại) Nút khoá và hiện "Đang đặt…" trong lúc gửi; yêu cầu gửi lại sau khi chuỗi đã tạo (cùng khách, cùng sân, cùng giờ, cùng ngày bắt đầu, cùng số tuần) → 409 `ALREADY_BOOKED` kèm mã chuỗi, giao diện báo "Bạn đã đặt chuỗi này rồi" và hiện chuỗi đó, không tạo chuỗi thứ hai (BR-09, Q13). Đúng cả khi chuỗi vừa tạo là chuỗi thứ 3 (đã chạm giới hạn): gửi lại vẫn nhận `ALREADY_BOOKED`, **không** nhận `RECURRING_LIMIT_REACHED` (BR-06, TL-7).
- **AC-02.5** (giá đổi) Quản lý đổi giá giữa lúc xem và lúc xác nhận → 409 `PRICE_CHANGED` "Giá sân vừa thay đổi, tổng mới là 4.000.000 ₫. Vui lòng xác nhận lại", không tạo buổi nào, danh sách giá tải lại (BR-07, Q14).
- **AC-02.6** (lỗi khác, không tạo buổi nào) Buổi đầu đã qua (17/11 `18:00` khi bây giờ đã `18:05` 17/11) → 422 `PAST_TIME`; ngày bắt đầu ngoài 14 ngày → 422 "Ngày bắt đầu chỉ được từ hôm nay đến 13 ngày tới"; sân / cụm / môn ngừng → 422 `COURT_UNAVAILABLE`; thiếu giá → 422 `NO_PRICE_RULE`; vượt giới hạn chuỗi → 422 `RECURRING_LIMIT_REACHED` "Bạn đã có 3 chuỗi định kỳ đang hoạt động, hãy huỷ bớt trước khi đặt thêm" – chỉ khi chuỗi mới **không** trùng buổi nào (trùng thì nhận 409 trước); xem trước không báo trước lỗi này (BR-03, BR-06, BR-10, TL-9).
- **AC-02.7** (không có quyền) Chưa đăng nhập → `/login`, đăng nhập xong quay lại `/booking/new` giữ lựa chọn định kỳ (auth BR-12); Nhân viên / Quản lý gọi API đặt định kỳ → 403, không tạo gì (BR-01).

### US-03: Thấy chuỗi định kỳ trong "Đơn của tôi"
**Là** Khách hàng, **tôi muốn** nhận ra buổi nào thuộc chuỗi định kỳ **để** quản lý lịch cố định của đội.

- **AC-03.1** Given đã đặt chuỗi AC-02.1 When mở `/account/bookings` tab "Sắp tới" Then mỗi buổi vẫn là một thẻ đơn riêng (như bước 6), thêm nhãn "Định kỳ" và dòng "Buổi 3/8 · Thứ Ba hằng tuần, 18:00 – 19:30" (BR-11, Q12). Phân trang, sắp xếp, 4 trạng thái giữ như my-account.
- **AC-03.2** Ở tab "Sắp tới", **mọi** thẻ buổi thuộc chuỗi còn ≥ 1 buổi huỷ được (`cancellableCount > 0`) có thêm nút "Huỷ cả chuỗi" bên cạnh "Huỷ đơn" (US-04) – kể cả thẻ của buổi tự nó không huỷ được (trong 24 giờ / đang diễn ra; thẻ đó chỉ không có "Huỷ đơn") (Q-QA-06). Chuỗi không còn buổi huỷ được (đã huỷ hết / đã kết thúc / chỉ còn buổi trong 24 giờ) và tab "Đã qua", "Đã huỷ" → không có nút "Huỷ cả chuỗi".
- **AC-03.3** (người khác) Khách B gọi thẳng API xem / huỷ chuỗi của khách A (hoặc mã chuỗi không tồn tại) → cùng 404 `NOT_FOUND` "Không tìm thấy chuỗi định kỳ", chuỗi không đổi (my-account BR-02).
- **AC-03.4** (xem một chuỗi) Khách xem được một chuỗi của mình kèm mọi buổi, trạng thái từng buổi và buổi nào còn huỷ được – dữ liệu cho hộp "Huỷ cả chuỗi" (AC-04.1); không có trang chi tiết chuỗi riêng (BR-01, TL-3).

### US-04: Huỷ cả chuỗi
**Là** Khách hàng, **tôi muốn** huỷ một lần tất cả các buổi còn lại của chuỗi **để** không phải huỷ từng buổi khi đội nghỉ chơi.

- **AC-04.1** Given chuỗi AC-02.1, bây giờ `20:00` Thứ Hai 23/11/2026; buổi 17/11 đã qua, buổi 24/11 còn 22 giờ, 6 buổi sau còn ≥ 24 giờ When bấm "Huỷ cả chuỗi" Then hộp xác nhận "Huỷ chuỗi định kỳ #12?" ghi "Sẽ huỷ 6 buổi (01/12/2026 – 05/01/2027). Giữ lại 1 buổi trong 24 giờ tới (24/11/2026) và các buổi đã qua", nút "Huỷ chuỗi" và "Giữ lại"; bấm "Huỷ chuỗi" → 6 buổi chuyển "Đã huỷ" cùng lúc, buổi 24/11 vẫn "Đã xác nhận", báo "Đã huỷ 6 buổi của chuỗi #12" (BR-12, Q8). Cách viết hộp (Q-QA-04): khoảng ngày "(dd/MM/yyyy – dd/MM/yyyy)" lấy từ buổi huỷ được **đầu tiên** đến **cuối cùng**, kể cả khi ở giữa có buổi đã huỷ lẻ; buổi đã huỷ trước đó **không** nhắc; buổi `CHECKED_IN` chưa kết thúc (chỉ có trong ngày) gộp vào vế "Giữ lại k buổi trong 24 giờ tới (…)"; vế nào không có buổi thì bỏ.
- **AC-04.2** 6 khung giờ vừa huỷ trống lại trên lưới (BR-13). Chuỗi trả lại hạn mức 3 chuỗi đang hoạt động khi **không còn buổi chưa huỷ nào chưa kết thúc** (BR-08): huỷ cả chuỗi khi mọi buổi còn lại đều huỷ được → trả ngay; còn giữ lại buổi trong 24 giờ (24/11) → chuỗi vẫn "Đang hoạt động" và vẫn tính vào giới hạn tới khi buổi 24/11 kết thúc (19:30 24/11/2026); khách đang có 3 chuỗi đặt chuỗi mới trước lúc đó → 422 `RECURRING_LIMIT_REACHED`, câu thông báo giữ nguyên (BR-10, Q-QA-01).
- **AC-04.3** (không còn gì để huỷ) Mọi buổi còn lại đều trong 24 giờ, đã check-in, đã qua hoặc đã huỷ → không có nút "Huỷ cả chuỗi"; gọi thẳng API → 422 "Chuỗi không còn buổi nào huỷ được (chỉ huỷ được buổi trước giờ chơi 24 giờ)", không đổi gì.
- **AC-04.4** (đồng thời) Huỷ cả chuỗi song song với huỷ một buổi của chuỗi (2 tab) hoặc 2 lần huỷ cả chuỗi → không lỗi 500, mỗi buổi chỉ bị huỷ một lần; yêu cầu sau chỉ huỷ các buổi chưa bị huỷ, hoặc nhận 422 AC-04.3 nếu không còn buổi nào (BR-12).
- **AC-04.5** (lỗi mạng / 500) Nút trong hộp khoá và hiện "Đang huỷ…"; lỗi → "Không huỷ được chuỗi, vui lòng thử lại", không buổi nào đổi (một transaction).

### US-05: Huỷ một buổi trong chuỗi
**Là** Khách hàng, **tôi muốn** huỷ riêng một buổi (ví dụ tuần nghỉ lễ) **để** giữ các buổi khác của chuỗi.

- **AC-05.1** Given buổi 22/12/2026 của chuỗi, còn ≥ 24 giờ When bấm "Huỷ đơn" trên thẻ buổi đó Then dùng đúng luồng huỷ đơn của bước 6 (hộp xác nhận, `CANCELLED`, khung trống lại); các buổi khác của chuỗi không đổi, chuỗi vẫn "Đang hoạt động" (BR-12, Q9).
- **AC-05.2** (quá hạn) Buổi còn dưới 24 giờ → như my-account AC-03.4 ("Chỉ huỷ được trước giờ chơi 24 giờ").
- **AC-05.3** Buổi đã huỷ **không** đặt lại vào chuỗi được; khách muốn chơi tuần đó thì đặt một lần như bình thường (đơn mới không gắn chuỗi).

## 2. Quy tắc nghiệp vụ

| Mã | Quy tắc |
| --- | --- |
| BR-01 | **Quyền:** API báo giá chuỗi, đặt chuỗi, **xem một chuỗi của mình** (kèm mọi buổi và buổi nào huỷ được, TL-3), huỷ chuỗi: `requireAuth` + `requireRole(CUSTOMER)` (báo giá chuỗi cũng chỉ cho khách đã đăng nhập, khác báo giá một lần – Q17); chưa đăng nhập → 401, sai vai trò → 403. Chuỗi và đơn luôn đứng tên `userId` lấy từ phiên; chuỗi của người khác → 404 `NOT_FOUND`. |
| BR-02 | **Dữ liệu gửi lên** (qua `validate(schema)`): `courtId`, `startAt`, `endAt` của **buổi đầu tiên** (như đặt một lần), `weeks` số nguyên **2–12**, `expectedTotal` (tuỳ chọn, Q14). Thứ trong tuần, giờ bắt đầu / kết thúc của chuỗi suy ra từ buổi đầu theo giờ VN, không nhận riêng (Q16). Buổi thứ *k* (k = 0..weeks−1) = buổi đầu cộng *k* × 7 ngày **theo lịch Việt Nam** (cùng thứ, cùng giờ VN), không cộng số giờ cố định ở UTC (TL-8). Giá, trạng thái, `userId`, `recurringId` không bao giờ lấy từ dữ liệu gửi lên. |
| BR-03 | **Khoảng đặt** (Q2): **ngày bắt đầu** (buổi đầu) trong hôm nay → hôm nay + 13 ngày giờ VN và giờ bắt đầu sau thời điểm hiện tại (booking BR-03); các buổi sau được vượt 14 ngày, buổi cuối muộn nhất = ngày bắt đầu + 11 tuần (≈ 90 ngày). Buổi đầu đã qua → 422 `PAST_TIME` cho cả chuỗi, không tự bỏ buổi đó (Q7). |
| BR-04 | **Chống trùng (bắt buộc, ADR-0001):** một `prisma.$transaction`, khoá dòng sân con `FOR UPDATE` trước (như `POST /api/bookings`), rồi kiểm tra trùng cho **tất cả** khoảng giờ của chuỗi với đơn chưa huỷ (`PENDING`, `CONFIRMED`, `CHECKED_IN`) cùng sân: trùng khi `start < otherEnd && end > otherStart`; đơn `CANCELLED` không tính. Tạo 1 dòng `recurring_bookings` + *weeks* dòng `bookings` (`recurringId` trỏ về chuỗi) trong cùng transaction. Test bắt buộc: 2 yêu cầu chồng nhau gửi song song → đúng 1 thành công. |
| BR-05 | **Chính sách tuần trùng** (Q1 – **tất cả hoặc không**, ADR-0010): có ≥ 1 buổi trùng → 409 `BOOKING_CONFLICT` (dùng lại mã của đặt một lần) kèm `details.conflictDates` = ngày `yyyy-MM-dd` giờ VN của các buổi bị trùng, tăng dần, không lặp (TL-4); **không tạo buổi nào**, không trả thông tin gì về đơn gây trùng. Báo giá chuỗi trả tình trạng từng buổi: `AVAILABLE` "Trống", `BOOKED` "Đã có người đặt", `MINE` "Bạn đã có đơn giờ này" (chỉ trùng đơn của chính khách, TL-2); buổi trùng cả đơn của chính khách và đơn người khác → `BOOKED` (Q-QA-02), để khách đổi giờ / sân / ngày / số tuần trước khi xác nhận. |
| BR-06 | **Kiểm tra cho cả chuỗi** theo đúng thứ tự booking BR-06, thêm `weeks` ở bước (1): (1) dữ liệu (400, gồm số tuần 2–12); (2) thời lượng 60–240 bội 30 (422 `INVALID_DURATION`); (3) buổi đầu đã qua (422 `PAST_TIME`); (4) ngày bắt đầu ngoài 14 ngày (422 `OUT_OF_BOOKING_WINDOW`); trong transaction sau khoá: (5) sân không tồn tại (404); (6) sân / cụm / môn ngừng (422 `COURT_UNAVAILABLE`); (7) ngoài giờ mở cửa (422 `OUTSIDE_OPENING_HOURS`); (8) trùng ở bất kỳ buổi nào (409 `BOOKING_CONFLICT`, BR-05) – riêng trường hợp BR-09 trả 409 `ALREADY_BOOKED`; (9) vượt giới hạn 3 chuỗi (422 `RECURRING_LIMIT_REACHED`, BR-10); (10) thiếu giá (422 `NO_PRICE_RULE`); (11) tổng khác `expectedTotal` (409 `PRICE_CHANGED`). Giờ mở cửa là của cụm (không theo ngày) và giá theo thứ trong tuần, nên (6), (7), (10) đúng hoặc sai cho **cả chuỗi cùng lúc** (Q6). **Kiểm trùng (8) trước giới hạn (9)** (TL-7, như booking 8 → 8b; ADR-0007, ADR-0010): khách vừa đặt thành công chuỗi thứ 3 rồi trình duyệt gửi lại phải nhận `ALREADY_BOOKED`, không phải "đã có 3 chuỗi". Chờ khoá > 5 giây → 503 `SERVER_BUSY`. |
| BR-07 | **Giá:** mỗi buổi tính theo `price_rules` của sân tại thứ đó lúc tạo chuỗi (ADR-0005), `Decimal`, VND; lưu vào `totalPrice` của từng đơn. Tổng chuỗi = Σ giá các buổi, chỉ hiển thị, không lưu thêm cột (Q4, Q5). Quản lý đổi giá sau khi đặt **không** đổi giá các buổi đã tạo. Giao diện hiện giá mỗi buổi + tổng chuỗi + "Thanh toán tại sân, theo từng buổi". |
| BR-08 | **Trạng thái:** mỗi buổi mới là `CONFIRMED` (booking BR-08). Trạng thái chuỗi **suy ra**, không lưu cột (Q11): "Đang hoạt động" = còn ≥ 1 buổi chưa huỷ có giờ kết thúc > bây giờ; "Đã huỷ" = mọi buổi `CANCELLED`; "Đã kết thúc" = còn lại. |
| BR-09 | **Bấm 2 lần / gửi lại:** nút khoá khi gửi. Nếu tất cả buổi trùng đều thuộc **một chuỗi của chính khách** có cùng sân, cùng giờ, cùng ngày bắt đầu, cùng số tuần → 409 `ALREADY_BOOKED` kèm mã chuỗi (ADR-0007, Q13); vẫn áp khi chuỗi đó đã bị huỷ lẻ vài buổi, chuỗi đã huỷ hết thì đặt lại được như chuỗi mới (TL-6). Trùng với đơn một lần hoặc chuỗi khác của chính khách → coi là trùng thường (BR-05). Ngược lại, **đặt một lần** đúng khung một buổi trong chuỗi của chính khách → 409 `ALREADY_BOOKED` trả về buổi đó (giữ hành vi booking, TL-11). |
| BR-10 | **Giới hạn khách** (Q3, ADR-0010): tối đa **3 chuỗi đang hoạt động** (BR-08) / khách (vượt → 422 `RECURRING_LIMIT_REACHED`); giới hạn **10 đơn sắp tới** của booking BR-14 chỉ đếm đơn một lần (`recurringId` trống) – sửa cách đếm ở `POST /api/bookings`. Vì vậy một khách giữ tối đa **46 buổi sắp tới** (10 đơn lẻ + 3 chuỗi × 12 buổi) – chấp nhận ở bản 1, Quản lý huỷ hộ ở bước 9 nếu lạm dụng (TL-12). Một yêu cầu đặt chuỗi tính **1** lượt trong rate limit 20 yêu cầu / 15 phút / tài khoản của đặt sân. |
| BR-11 | **Hiển thị trong "Đơn của tôi"** (Q12): từng buổi là một thẻ như bước 6, thêm nhãn "Định kỳ" và "Buổi k/n · Thứ … hằng tuần, HH:mm – HH:mm" (n = `weeks`). Không có trang / tab riêng cho chuỗi ở bản 1. Ngày, giờ, tiền dùng hàm trong `web/src/lib/format.ts`. |
| BR-12 | **Huỷ:** *Huỷ một buổi* = API huỷ đơn bước 6, điều kiện my-account BR-06 (đơn của mình, `PENDING` / `CONFIRMED`, `bây giờ ≤ startAt − 24 giờ`, so tới mili giây). *Huỷ cả chuỗi* (Q8) = trong một transaction, một lệnh `UPDATE` có điều kiện (ADR-0009) chuyển `CANCELLED` mọi buổi của chuỗi thoả my-account BR-06, ghi `cancelledAt`, `cancelledBy = CUSTOMER`; buổi trong 24 giờ, `CHECKED_IN`, đã qua, đã huỷ giữ nguyên. Không có buổi nào đổi → 422 `NOTHING_TO_CANCEL`. Trả về số buổi đã huỷ và danh sách buổi giữ lại. Máy chủ dùng giờ máy chủ. |
| BR-13 | **Sau khi huỷ:** khung giờ trống lại ngay (ISR lưới công khai có thể chậm tới hết `revalidate`, ADR-0006); chuỗi không còn "Đang hoạt động" (BR-08) thì trả lại 1 hạn mức chuỗi – chuỗi vừa "huỷ cả chuỗi" nhưng còn giữ buổi trong 24 giờ vẫn chiếm hạn mức tới khi buổi đó kết thúc (Q-QA-01). Không hoàn tiền (trả tại sân). Dòng `recurring_bookings` không bao giờ bị xoá. |
| BR-14 | **Sau khi tạo:** Quản lý cho sân / cụm ngừng hoạt động **không** tự huỷ các buổi đã tạo (ADR-0003, như đơn một lần); khách vẫn huỷ được theo BR-12 (my-account Q-QA-06). |
| BR-15 | **Giao diện:** khối định kỳ nằm trong `/booking/new` hiện có (Figma bước 5), lựa chọn "Một lần / Định kỳ hằng tuần" dùng được bằng bàn phím (radio có `label`); 375px trước; 4 trạng thái cho danh sách xem trước; lỗi tiếng Việt theo `error.code` (bảng dưới); link từ lưới giờ `/booking/new?courtId=&date=&start=` mở ở chế độ "Một lần" (Q18). |

Thông báo theo mã lỗi (BR-15; mã đã chốt ở design.md):

| Mã | Thông báo |
| --- | --- |
| `BOOKING_CONFLICT` + `conflictDates` | Có *n* buổi đã có người đặt: Thứ Ba 01/12/2026, … Chưa có buổi nào được đặt. Dùng cả khi buổi trùng là đơn của chính khách – không thêm mã mới; xem trước tải lại sẽ hiện "Bạn đã có đơn giờ này" ở buổi đó (Q-QA-03) |
| `ALREADY_BOOKED` (chuỗi) | Bạn đã đặt chuỗi này rồi |
| `NOT_FOUND` (chuỗi) | Không tìm thấy chuỗi định kỳ |
| Xem trước: `BOOKED` / `MINE` | Đã có người đặt / Bạn đã có đơn giờ này |
| `RECURRING_LIMIT_REACHED` | Bạn đã có 3 chuỗi định kỳ đang hoạt động, hãy huỷ bớt trước khi đặt thêm |
| `OUT_OF_BOOKING_WINDOW` (chuỗi) | Ngày bắt đầu chỉ được từ hôm nay đến 13 ngày tới |
| 400 số tuần | Số tuần từ 2 đến 12 |
| `PRICE_CHANGED` | Giá sân vừa thay đổi, tổng mới là <tổng mới>. Vui lòng xác nhận lại |
| `NOTHING_TO_CANCEL` | Chuỗi không còn buổi nào huỷ được (chỉ huỷ được buổi trước giờ chơi 24 giờ) |
| Các mã khác | Như bảng mã lỗi của `booking` (đặt) và `my-account` (huỷ một buổi) |
| lỗi mạng / 500 | Không đặt được chuỗi / Không huỷ được chuỗi, vui lòng thử lại |

**Ngoài phạm vi:** sửa chuỗi (đổi giờ, đổi sân, thêm / bớt tuần, gia hạn) – khách huỷ rồi đặt lại (Q15); định kỳ khác hằng tuần (2 tuần / lần, nhiều thứ trong tuần); quá 12 tuần; tự bỏ qua tuần trùng hoặc ngày lễ; Nhân viên / Quản lý đặt hoặc huỷ chuỗi thay khách (bước 9); email xác nhận chuỗi (bước 12); giảm giá theo chuỗi, thanh toán trước (bản 2); trang chi tiết chuỗi riêng.

## 3. Sơ đồ luồng

Luồng chính: khách đặt chuỗi định kỳ trên `/booking/new` (Q1 – tất cả hoặc không; kiểm trùng trước giới hạn chuỗi – BR-06).

```mermaid
flowchart TD
    A[Chọn sân, ngày bắt đầu, giờ trên /booking/new] --> B{Đã đăng nhập?}
    B -- Chưa --> B1[Chuyển /login, quay lại giữ lựa chọn] --> A
    B -- Rồi --> C{Vai trò Khách hàng?}
    C -- Không --> C1[403 Chỉ tài khoản khách hàng được đặt sân]
    C -- Có --> D[Chọn Định kỳ hằng tuần, số tuần 2–12]
    D --> E[Báo giá chuỗi: từng buổi, tình trạng, giá, tổng]
    E -- Lỗi tải --> E1[Không lấy được thông tin các buổi + Thử lại] --> E
    E -- Có buổi trùng --> E2[Đánh dấu buổi trùng, khoá nút xác nhận] --> D
    E -- Tất cả trống --> F[Bấm Xác nhận đặt n buổi]
    F --> G{Dữ liệu, thời lượng, buổi đầu chưa qua, ngày bắt đầu trong 14 ngày?}
    G -- Sai --> G1[400 / 422, không tạo buổi nào]
    G -- Đúng --> H[Transaction: khoá dòng sân FOR UPDATE]
    H --> I{Sân, cụm, môn hoạt động; trong giờ mở cửa?}
    I -- Không --> I1[422, rollback, không tạo buổi nào]
    I -- Có --> J{Buổi nào trùng đơn chưa huỷ?}
    J -- Là chính chuỗi này của khách --> J1[409 ALREADY_BOOKED, hiện chuỗi đã có]
    J -- Có --> J2[409 BOOKING_CONFLICT + conflictDates, rollback] --> E
    J -- Không --> J3{Đã có 3 chuỗi đang hoạt động?}
    J3 -- Có --> J4[422 RECURRING_LIMIT_REACHED, rollback]
    J3 -- Chưa --> K{Đủ giá và tổng = giá khách đã xem?}
    K -- Thiếu giá --> K1[422 NO_PRICE_RULE, rollback]
    K -- Giá đổi --> K2[409 PRICE_CHANGED kèm tổng mới] --> E
    K -- Đúng --> L[Tạo 1 recurring_bookings + n bookings CONFIRMED, commit]
    L --> M[Hiện kết quả: mã chuỗi, n buổi, tổng tiền, Xem đơn của tôi]
```

## 4. Câu hỏi mở

Chủ dự án đã duyệt 2026-11-15: **Q1–Q18 chốt theo đề xuất** dưới đây.

- [x] **Q1 – Có tuần bị trùng thì làm gì? (mục 5 `plan.md` CHƯA CHỐT)**
  - *Tất cả hoặc không:* ưu – đơn giản, nguyên tử, dễ test và dễ giải thích khi phỏng vấn; tổng tiền và `expectedTotal` rõ ràng; chuỗi luôn đủ `weeks` buổi (khớp schema `startDate` + `weeks`). Nhược – một tuần bận là không đặt được cả chuỗi, khách phải đổi lựa chọn.
  - *Tạo tuần còn trống + báo tuần trùng:* ưu – khách giữ được nhiều buổi nhất. Nhược – kết quả phụ thuộc thời điểm (xem trước 8 buổi, xác nhận được 6), `expectedTotal` phải kiểm theo từng buổi, chuỗi có "lỗ" (Buổi k/n khó hiểu), khách dễ không để ý tuần thiếu.
  - **Đề xuất: tất cả hoặc không**, kèm báo giá chuỗi hiện trước tuần nào trùng (US-01) để khách đổi giờ / sân / ngày / số tuần. Phương án mở rộng sau: cho khách tự bỏ tick tuần trùng ở bước xem trước (máy chủ vẫn tất cả hoặc không trên danh sách đã gửi).
- [x] **Q2 – Cửa sổ đặt 14 ngày (booking BR-03) vs định kỳ 12 tuần?** Đề xuất: chỉ **ngày bắt đầu** phải trong hôm nay → hôm nay + 13 ngày; các buổi sau được vượt 14 ngày, tối đa ngày bắt đầu + 11 tuần (BR-03). Phương án khác: mọi buổi phải trong 14 ngày (khi đó định kỳ tối đa 2 tuần – vô nghĩa).
- [x] **Q3 – Giới hạn 10 đơn sắp tới (TL-3) tính chuỗi thế nào?** Phương án: (a) từng buổi đếm vào 10 → chuỗi 12 tuần không bao giờ đặt được; (b) cả chuỗi tính 1 đơn trong 10 → 10 chuỗi × 12 = 120 buổi, dễ bị giữ sân quá nhiều; (c) trần riêng. **Đề xuất (c):** tối đa **3 chuỗi đang hoạt động** / khách, giới hạn 10 chỉ đếm đơn một lần (sửa cách đếm của `POST /api/bookings`).
- [x] **Q4 – Giá từng buổi?** Đề xuất: mỗi buổi tính theo bảng giá của thứ đó **lúc tạo chuỗi**, lưu vào từng đơn; Quản lý đổi giá sau đó **không** ảnh hưởng các buổi đã tạo (kể cả buổi xa). Vì giá theo thứ trong tuần nên các buổi cùng giá; không có giá ngày lễ ở bản 1.
- [x] **Q5 – Tổng tiền hiển thị?** Đề xuất: hiện giá mỗi buổi + tổng chuỗi lúc đặt; ở "Đơn của tôi" mỗi thẻ hiện giá buổi đó (không có tổng chuỗi). Không lưu cột tổng trên `recurring_bookings`.
- [x] **Q6 – Ngoài giờ mở cửa / thiếu giá / sân ngừng ở một số tuần?** Giờ mở cửa là của cụm (không theo ngày), giá theo thứ trong tuần, trạng thái sân là hiện tại → các lỗi này đúng cho cả chuỗi cùng lúc, không có "một số tuần". Đề xuất: báo lỗi cho cả chuỗi, không tạo buổi nào. Ghi chú: nếu sau này có giá / lịch nghỉ theo ngày thì phải xem lại.
- [x] **Q7 – Buổi đầu đã qua (ngày bắt đầu là hôm nay, giờ đã qua)?** Đề xuất: **từ chối cả chuỗi** 422 `PAST_TIME`; giao diện không cho chọn giờ đã qua (như đặt một lần). Không tự dời sang tuần sau.
- [x] **Q8 – Huỷ cả chuỗi khi có buổi trong 24 giờ?** Đề xuất: **huỷ các buổi còn ≥ 24 giờ, giữ lại buổi trong 24 giờ / đã check-in / đã qua**, hộp xác nhận nói rõ số buổi huỷ và buổi giữ lại (AC-04.1). Không còn buổi nào huỷ được → 422.
- [x] **Q9 – Huỷ từng buổi?** Đề xuất: **dùng lại API huỷ đơn của bước 6** (đã kiểm `userId`, 24 giờ, UPDATE có điều kiện), không cần API mới; buổi đã huỷ không khôi phục được.
- [x] **Q10 – Huỷ cả chuỗi có cần lý do / xác nhận 2 lần?** Đề xuất: không lý do (như my-account Q2), một hộp xác nhận.
- [x] **Q11 – Trạng thái chuỗi lưu cột hay suy ra?** Đề xuất: **suy ra** từ các buổi ("Đang hoạt động" / "Đã huỷ" / "Đã kết thúc", BR-08), không thêm cột `status` – tránh lệch dữ liệu khi huỷ từng buổi. Tech Lead có thể thêm `cancelledAt` cho chuỗi nếu cần.
- [x] **Q12 – Hiển thị chuỗi ở "Đơn của tôi"?** Đề xuất: **từng buổi như bước 6 + nhãn "Định kỳ" + "Buổi k/n"** và nút "Huỷ cả chuỗi" trên thẻ (BR-11). Phương án khác: tab "Định kỳ" nhóm theo chuỗi (đẹp hơn nhưng thêm màn hình, thêm API danh sách chuỗi).
- [x] **Q13 – Bấm 2 lần / `ALREADY_BOOKED` cho chuỗi?** Đề xuất: khoá nút + 409 `ALREADY_BOOKED` kèm mã chuỗi khi mọi buổi trùng thuộc đúng một chuỗi của chính khách cùng sân, giờ, ngày bắt đầu, số tuần (BR-09); không dùng `Idempotency-Key` (như booking Q10).
- [x] **Q14 – `expectedPrice` cho chuỗi?** Đề xuất: gửi **`expectedTotal`** = tổng chuỗi khách đã xem; máy chủ tính lại bằng `Decimal`, khác → 409 `PRICE_CHANGED` kèm tổng mới và giá từng buổi, không tạo buổi nào.
- [x] **Q15 – Sửa chuỗi (đổi giờ, đổi sân, gia hạn thêm tuần)?** Đề xuất: **ngoài phạm vi bản 1**; khách huỷ chuỗi rồi đặt lại.
- [x] **Q16 – Thứ trong tuần chọn riêng hay theo ngày bắt đầu?** Đề xuất: **suy ra từ ngày bắt đầu** (không có ô chọn thứ), nên "ngày bắt đầu phải đúng thứ đã chọn" luôn đúng; API không nhận `dayOfWeek` (nếu Tech Lead vẫn nhận thì phải khớp ngày bắt đầu, sai → 400). Số tuần **2–12**, mặc định 4.
- [x] **Q17 – Báo giá chuỗi (xem trước tình trạng từng buổi) công khai hay cần đăng nhập?** Báo giá một lần đang công khai (booking TL-5). Đề xuất: **cần đăng nhập khách hàng** vì trả tình trạng 12 tuần (lộ lịch sân dài hạn, nặng hơn) – trang `/booking/new` vốn đã yêu cầu đăng nhập trước khi xác nhận.
- [x] **Q18 – Vào chế độ định kỳ từ đâu?** Đề xuất: chỉ trên `/booking/new` (radio "Một lần / Định kỳ hằng tuần", mặc định "Một lần"); lưới giờ `venue-browse` không đổi. Có thể thêm `?mode=recurring` trên URL để tải lại giữ lựa chọn.

## 5. Ghi chú quyết định (sau duyệt 2026-11-15)

Các quyết định của Tech Lead (mục 8 [design.md](design.md)) được đưa vào yêu cầu:

| Mã | Quyết định | Sửa ở |
| --- | --- | --- |
| TL-2 | Xem trước phân biệt `MINE` "Bạn đã có đơn giờ này" với `BOOKED` "Đã có người đặt"; không lộ dữ liệu người khác | AC-01.3, BR-05, bảng thông báo |
| TL-3 | Thêm API xem một chuỗi của mình (mọi buổi + buổi nào huỷ được) cho hộp "Huỷ cả chuỗi"; không làm trang chi tiết chuỗi | AC-03.3, AC-03.4, BR-01 |
| TL-4 | Trùng khi đặt chuỗi dùng lại `BOOKING_CONFLICT` + `details.conflictDates`; `RECURRING_LIMIT_REACHED`, `NOTHING_TO_CANCEL` là mã mới | BR-05, BR-10, BR-12, bảng thông báo |
| TL-6 | `ALREADY_BOOKED` vẫn áp khi chuỗi cũ bị huỷ lẻ vài buổi; chuỗi đã huỷ hết thì đặt lại được | BR-09 |
| TL-7 | Thứ tự kiểm tra: **trùng (8) trước, giới hạn 3 chuỗi (9) sau**, để yêu cầu gửi lại nhận `ALREADY_BOOKED` (ADR-0007, ADR-0010) | AC-02.4, AC-02.6, BR-06, sơ đồ luồng |
| TL-8 | Sinh buổi bằng cộng 7 ngày theo lịch VN (cùng thứ, cùng giờ VN), không cộng 7 × 24 giờ ở UTC; kết quả hôm nay không đổi | BR-02 |
| TL-9 | Xem trước không báo trước "đã đủ 3 chuỗi"; chỉ khi xác nhận mới nhận 422 | AC-02.6 |
| TL-11 | Đặt một lần đúng khung một buổi trong chuỗi của chính mình → `ALREADY_BOOKED` trả buổi đó (giữ hành vi bước 5) | BR-09 |
| TL-12 | Tối đa 46 buổi sắp tới / khách (10 đơn lẻ + 3 × 12), chấp nhận ở bản 1 | BR-10 |

TL-1, TL-5, TL-10, TL-13 là quyết định kỹ thuật (không migration, cách ghi khi huỷ chuỗi, seed, tính giá một lần), không đổi hành vi với người dùng – xem design.md.

Câu hỏi QA (cuối [test-cases.md](test-cases.md)) – chủ dự án chốt **theo đề xuất** 2026-11-17:

| Mã | Quyết định | Sửa ở |
| --- | --- | --- |
| Q-QA-01 | Chuỗi đã "huỷ cả chuỗi" nhưng còn giữ buổi trong 24 giờ vẫn "Đang hoạt động" và chiếm hạn mức 3 chuỗi tới khi buổi đó kết thúc; câu `RECURRING_LIMIT_REACHED` giữ nguyên | AC-04.2, BR-13 |
| Q-QA-02 | Buổi trùng cả đơn của chính khách và đơn người khác → xem trước hiện `BOOKED` "Đã có người đặt" | AC-01.3, BR-05 |
| Q-QA-03 | Trùng đơn của chính khách khi đặt chuỗi vẫn là `BOOKING_CONFLICT` với câu hiện tại; xem trước tải lại hiện "Bạn đã có đơn giờ này" | bảng thông báo |
| Q-QA-04 | Hộp "Huỷ cả chuỗi": không nhắc buổi đã huỷ; buổi `CHECKED_IN` gộp vào vế "Giữ lại"; khoảng ngày từ buổi huỷ được đầu tiên đến cuối cùng | AC-04.1 |
| Q-QA-05 | Giữ seed như TL-10 (chuỗi 4 tuần, buổi đầu ≥ 3 ngày); nghiệm thu ca "giữ lại buổi trong 24 giờ" bằng cách tự đặt chuỗi bắt đầu ngày mai (TC-131) | – (chỉ test-cases) |
| Q-QA-06 | Nút "Huỷ cả chuỗi" hiện trên mọi thẻ buổi của chuỗi ở "Sắp tới" khi `cancellableCount > 0`, kể cả thẻ buổi không tự huỷ được | AC-03.2 |
| Q-QA-07 | BR-06 (TL-7) và BR-02 (TL-8) đã sửa ở commit 5a981cd | BR-02, BR-06 |
