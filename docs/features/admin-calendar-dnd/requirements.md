# Yêu cầu: Lịch tổng – kéo thả dời giờ / dời sân đơn

- **Slug:** `admin-calendar-dnd` · **Trạng thái:** Đã duyệt 2026-12-09 (theo đề xuất) · **Màn hình:** `/admin/calendar` (mục 3 `docs/plan.md`, bước 22 trong `docs/roadmap.md`; không thuộc 5 màn hình chính → không vẽ Figma)

Chức năng mở rộng lịch tổng của bước 9 (`docs/features/admin-bookings/requirements.md` US-05, đã duyệt). Mọi quy tắc của bước 9 (quyền, URL, che liên hệ demo, bảng chi tiết `?bookingId=`) giữ nguyên; tài liệu này chỉ ghi phần thêm. Ghi `(Qn)` ở chỗ phụ thuộc câu hỏi mở mục 4 (đang dùng đề xuất mặc định).

## 1. User story và tiêu chí chấp nhận

Ví dụ chung: hôm nay Thứ Hai 07/12/2026, bây giờ `10:00`. Cụm "Cụm ABC" có Sân 1, Sân 2 (pickleball), Sân 3 (cầu lông); mở cửa `06:00 – 22:00`. Đơn #123 của Nguyễn Văn An: Sân 1, Thứ Tư 09/12/2026 `18:00 – 19:30`, "Đã xác nhận", `300.000 ₫`.

### US-01: Kéo thả đơn sang sân / ngày khác trên lịch tuần
**Là** Quản lý, **tôi muốn** kéo một đơn trên lịch tuần thả sang ô sân / ngày khác **để** xếp lại sân nhanh khi sân hỏng hoặc khách xin đổi ngày qua điện thoại.

- **AC-01.1** Given màn hình ≥ 1024px, đơn #123 dời được (BR-01) When kéo khối đơn thả vào ô Sân 2 – Thứ Năm 10/12 Then đơn giữ nguyên giờ `18:00 – 19:30` và thời lượng, chuyển sang Sân 2 ngày 10/12 (BR-03). Trong lúc kéo: khối gốc mờ đi, ô đang trỏ tới được tô viền; ô không thả được (sân khác môn, ngày đã qua) hiện con trỏ cấm và không tô.
- **AC-01.2** Given giá mới **bằng** giá cũ When thả Then gửi ngay, không hỏi xác nhận; thành công → khối đơn hiện ở ô mới, toast "Đã dời đơn #123 sang Sân 2, Thứ Năm 10/12/2026 18:00 – 19:30" kèm nút "Hoàn tác" (US-03); tóm tắt tuần cập nhật (Q9).
- **AC-01.3** Given giá mới **khác** giá cũ (ví dụ cuối tuần) When thả vào Thứ Bảy 12/12 Then hiện hộp xác nhận "Dời đơn #123?" ghi giờ cũ → giờ mới, sân cũ → sân mới, "Giá: 300.000 ₫ → 360.000 ₫", nút "Dời đơn" và "Thôi"; bấm "Thôi" hoặc `Esc` → khối về chỗ cũ, không gửi gì (BR-06, Q8).
- **AC-01.4** Thả vào đúng ô cũ, hoặc nhả chuột ngoài bảng → không gửi gì, khối về chỗ cũ.
- **AC-01.5** (trùng giờ) Given Sân 2 ngày 10/12 đã có đơn `19:00 – 20:00` When thả #123 vào ô đó Then API trả 409 `BOOKING_CONFLICT`, khối về chỗ cũ, báo "Khung giờ mới đã có đơn khác, vui lòng chọn giờ khác"; lịch tải lại. Đơn đã huỷ ở khung đó không tính là trùng.
- **AC-01.6** (dữ liệu sai) Thả vào ô có giờ cũ nằm ngoài giờ mở cửa của ngày đó → 422 `OUTSIDE_OPENING_HOURS`; sân con / cụm đang ngừng hoạt động → 422 `COURT_UNAVAILABLE`; thiếu khung giá → 422 `NO_PRICE_RULE` "Sân chưa có giá cho khung giờ này"; sân khác môn → 422 `SPORT_MISMATCH` "Chỉ dời được sang sân cùng môn" (Q3); giờ mới đã qua → 422 `PAST_TIME`. Mỗi lỗi: đơn không đổi, khối về chỗ cũ, câu báo tiếng Việt (bảng mã lỗi mục 2).
- **AC-01.7** (không dời được) Đơn "Đã nhận sân", đơn đã bắt đầu / đã qua → khối không kéo được (không có tay kéo, con trỏ thường), vẫn bấm mở chi tiết; gọi thẳng API → 422 `BOOKING_NOT_MOVABLE` "Đơn này không thể dời" (BR-01).
- **AC-01.8** (đơn vừa bị đổi) Given trong lúc Quản lý đang xem, khách vừa huỷ #123 / nhân viên vừa check-in / Quản lý khác vừa dời When thả Then 409 `BOOKING_CHANGED` "Đơn vừa được thay đổi, lịch đã được tải lại", không đổi gì, lịch tải lại (BR-08).
- **AC-01.9** (đồng thời) Hai Quản lý cùng thả hai đơn khác nhau vào cùng một khung, hoặc Quản lý dời vào khung mà khách đang đặt → đúng 1 thao tác thành công, bên còn lại nhận 409 `BOOKING_CONFLICT`; không bao giờ có 2 đơn chưa huỷ chồng giờ trên cùng sân (BR-07). Hai Quản lý cùng dời **một** đơn → 1 thành công, bên kia 409 `BOOKING_CHANGED`.

### US-02: Dời đơn bằng hộp "Dời đơn" (đổi giờ, điện thoại, bàn phím)
**Là** Quản lý, **tôi muốn** chọn sân, ngày và giờ bắt đầu mới trong một hộp thoại **để** đổi được cả giờ chơi, dùng được trên điện thoại và bằng bàn phím.

- **AC-02.1** Given bảng chi tiết của đơn #123 (mở từ lịch hoặc `/admin/bookings`) When bấm "Dời đơn" Then mở hộp "Dời đơn #123" có: ô "Ngày" (mặc định ngày cũ), ô "Sân" (các sân đang hoạt động **cùng cụm, cùng môn**, mặc định sân cũ), danh sách giờ bắt đầu theo mốc **30 phút** trong giờ mở cửa; mỗi giờ hiện "Trống" / "Đã có đơn" (giờ có đơn bị khoá chọn, trừ chính đơn #123); thời lượng cố định "1 giờ 30 phút" (BR-03, BR-04).
- **AC-02.2** Chọn Sân 2, Thứ Năm 10/12, `19:00` Then hiện ngay "Mới: Sân 2 · Thứ Năm 10/12/2026 · 19:00 – 20:30 · 330.000 ₫ (cũ 300.000 ₫)"; bấm "Dời đơn" → như AC-01.2 (toast + "Hoàn tác"). Chưa đổi gì so với cũ → nút "Dời đơn" khoá.
- **AC-02.3** Màn hình < 1024px (dải ngày + lưới sân × giờ) **không** có kéo thả; dời đơn chỉ qua hộp này (Q12). Hộp dùng được ở 375px, vùng bấm ≥ 44px.
- **AC-02.4** (bàn phím / a11y) Mở hộp, chọn ô, xác nhận đều bằng bàn phím; `Esc` đóng; focus về nút "Dời đơn" của bảng chi tiết. Kết quả (thành công / lỗi) được đọc qua vùng `aria-live`. Khối đơn kéo được có `aria-roledescription` và hướng dẫn "Nhấn Enter để mở chi tiết, dùng nút Dời đơn để đổi sân hoặc giờ" (Q13).
- **AC-02.5** (lỗi) Các lỗi như AC-01.5 – AC-01.8 hiện trong hộp, giữ lựa chọn để Quản lý chọn lại; riêng 409 `BOOKING_CONFLICT` thì danh sách giờ tải lại tình trạng mới. Giá đổi giữa lúc xem và lúc bấm → 409 `PRICE_CHANGED` "Giá đã thay đổi thành 360.000 ₫, vui lòng xác nhận lại", hộp cập nhật giá mới (BR-06). Đang gửi → nút khoá, "Đang dời…"; lỗi mạng / 500 → "Không dời được đơn, vui lòng thử lại".

### US-03: Hoàn tác lần dời vừa làm
**Là** Quản lý, **tôi muốn** bấm "Hoàn tác" ngay sau khi dời **để** sửa nhanh khi lỡ thả nhầm ô.

- **AC-03.1** Given vừa dời #123 thành công When bấm "Hoàn tác" trên toast trong **15 giây** (Q5) Then đơn về đúng sân, giờ **và giá cũ** (`300.000 ₫`, không tính lại), báo "Đã hoàn tác dời đơn #123", lịch tải lại; khách không nhận email nào về lần dời này (BR-10, BR-12).
- **AC-03.2** (khung cũ bị chiếm) Given trong 15 giây đó khách khác đã đặt khung cũ When bấm "Hoàn tác" Then 409 `BOOKING_CONFLICT` "Không hoàn tác được: khung giờ cũ vừa có người đặt", đơn giữ ở vị trí mới.
- **AC-03.3** (không còn hoàn tác được) Quá 15 giây (toast tự ẩn), đơn đã bị đổi tiếp (khách huỷ, check-in, Quản lý khác dời), giờ cũ đã bắt đầu, hoặc người bấm không phải Quản lý vừa dời → không có nút / API trả 422 `UNDO_NOT_AVAILABLE` "Không thể hoàn tác thao tác này nữa"; Quản lý vẫn dời lại thủ công như US-01 / US-02 (khi đó giá tính lại theo bảng giá hiện tại).
- **AC-03.4** Chỉ hoàn tác được **lần dời gần nhất** của đơn đó; hoàn tác không tạo nút "Hoàn tác" mới (không làm "làm lại").

### US-04: Khách biết đơn đã bị dời
**Là** Khách hàng, **tôi muốn** được báo khi sân dời giờ / sân của đơn tôi **để** đến đúng giờ, đúng sân.

- **AC-04.1** Given #123 được dời sang Sân 2 Thứ Năm 10/12 `18:00 – 19:30` và không hoàn tác When hết thời gian hoàn tác Then khách nhận **1** email "Đơn #123 đã đổi lịch" ghi lịch cũ → lịch mới, giá cũ → giá mới (nếu khác), lời nhắn "Nếu không phù hợp, vui lòng liên hệ sân" (Q6, Q7). Quản lý dời nhiều lần trong thời gian hoàn tác → 1 email theo trạng thái cuối; hoàn tác về như cũ → không gửi.
- **AC-04.2** `/account/bookings` hiện ngay giờ, sân, giá mới; thẻ đơn có ghi chú "Sân đã đổi lịch đơn này (trước: Sân 1 · 09/12/2026 18:00 – 19:30)". Mã QR check-in ở "Đơn của tôi" là mã của lịch mới (BR-13).
- **AC-04.3** (lỗi gửi) Lỗi SMTP không làm hỏng việc dời, không báo lỗi cho Quản lý (email BR-04). Tài khoản demo `*.demo.local` không gửi ở production (email BR-12).

### US-05: Lịch sử dời và giới hạn an toàn
**Là** Quản lý, **tôi muốn** xem ai đã dời đơn, từ đâu sang đâu **để** trả lời khi khách khiếu nại.

- **AC-05.1** Given #123 đã bị dời When mở chi tiết Then mục lịch sử thêm dòng "Dời lúc 10:05 07/12/2026 bởi Quản lý Nguyễn Văn Quản: Sân 1 · 09/12 18:00 – 19:30 → Sân 2 · 10/12 18:00 – 19:30 · 300.000 ₫ → 330.000 ₫"; hoàn tác ghi "Hoàn tác dời lúc …" (Q10).
- **AC-05.2** (không có quyền) Chưa đăng nhập → 401; Khách hàng / Nhân viên gọi API dời / hoàn tác → 403, đơn không đổi (Q11).
- **AC-05.3** (tài khoản demo) Quản lý demo dời / hoàn tác được đơn của 4 tài khoản seed; đơn của khách khác → khối không kéo được, nút "Dời đơn" ẩn, API 403 `DEMO_ACCOUNT_READONLY` "Tài khoản demo không được dời đơn này" (BR-14).
- **AC-05.4** (quá nhiều lần) Một tài khoản Quản lý gửi yêu cầu dời / hoàn tác thứ 61 trong 15 phút → 429 `TOO_MANY_REQUESTS` "Bạn dời đơn quá nhiều lần, vui lòng thử lại sau 15 phút" (BR-14, Q14).

## 2. Quy tắc nghiệp vụ

| Mã | Quy tắc |
| --- | --- |
| BR-01 | **Đơn dời được:** trạng thái `PENDING` hoặc `CONFIRMED` **và** `bây giờ < startAt` cũ (giờ máy chủ, như điều kiện huỷ hộ admin-bookings BR-05). Không dời: `CHECKED_IN`, đơn đã bắt đầu / đang diễn ra / đã qua, `CANCELLED` (không hiện trên lịch). Không áp quy tắc 24 giờ của khách. |
| BR-02 | **Đơn định kỳ:** chỉ dời **từng buổi** (Q2). Buổi đã dời vẫn thuộc chuỗi (giữ "Định kỳ k/n"), thêm nhãn "Đã dời"; mô tả chuỗi ("Thứ Ba hằng tuần, 18:00 – 19:30") không đổi. Các buổi khác không bị ảnh hưởng. |
| BR-03 | **Đích được phép:** sân con **cùng cụm và cùng môn** (Q3), đang hoạt động (sân, cụm, môn); có thể là chính sân cũ (chỉ đổi ngày / giờ). **Thời lượng giữ nguyên** (không kéo giãn / co). Kéo thả trên bảng tuần giữ nguyên giờ trong ngày; đổi giờ dùng hộp "Dời đơn" (Q12). Đơn trên sân / cụm đã ngừng hoạt động vẫn dời đi được. |
| BR-04 | **Thời gian mới:** giờ bắt đầu theo mốc **30 phút** giờ VN; `startAt` mới > bây giờ (không thêm thời gian tối thiểu, Q4); ngày VN mới từ hôm nay đến **hôm nay + 84 ngày** (12 tuần, khớp chuỗi dài nhất, Q4); nằm trọn trong giờ mở cửa của cụm, không vượt nửa đêm (`24:00` là mốc cuối, ADR-0004). |
| BR-05 | **Trùng giờ:** hai khoảng trùng khi `start < otherEnd && end > otherStart`; chỉ so với đơn **chưa huỷ** trên sân đích, **bỏ qua chính đơn đang dời** (dời 30 phút trên cùng sân là hợp lệ). Trùng → 409 `BOOKING_CONFLICT`. |
| BR-06 | **Giá:** tính lại `totalPrice` theo `price_rules` của sân đích tại giờ mới, theo phút qua nhiều khung (ADR-0005), `Decimal` VND không phần lẻ. Web gửi giá đã thấy (`expectedPrice`); máy chủ so sau khi khoá → lệch thì 409 `PRICE_CHANGED` kèm giá mới (ADR-0007). Chênh lệch: hệ thống chưa có thanh toán (khách trả tại sân), nên **chỉ cập nhật giá**, không hoàn / thu thêm; lịch sử và email ghi giá cũ → giá mới (Q8). |
| BR-07 | **Chống trùng (bắt buộc, ADR-0001):** kiểm tra và ghi trong **một** `prisma.$transaction`; câu đầu tiên khoá dòng `courts` bằng `SELECT … FOR UPDATE` cho **cả sân cũ và sân đích** (theo `id` tăng dần, một câu), sau đó cụm / môn `FOR SHARE`, rồi mới đọc đơn và kiểm trùng; thứ tự khoá chung `courts → venues / sports → users → bookings` (ADR-0005, 0007, 0009). Chi tiết khoá do Tech Lead chốt. Test bắt buộc: 2 request dời 2 đơn khác nhau vào cùng khung song song (`Promise.all`) → đúng 1 thành công, request kia 409. |
| BR-08 | **Đơn bị đổi trong lúc xem:** web gửi kèm trạng thái đã thấy (sân, giờ bắt đầu cũ); máy chủ kiểm sau khi khoá – khác (đã huỷ, đã check-in, đã bị dời) → 409 `BOOKING_CHANGED`. Thứ tự phân loại lỗi: 400 dữ liệu sai → 404 không có đơn → 403 demo → 409 `BOOKING_CHANGED` → 422 `BOOKING_NOT_MOVABLE` → 422 đích sai (`SPORT_MISMATCH`, `COURT_UNAVAILABLE`, `PAST_TIME`, `OUT_OF_MOVE_WINDOW`, `OUTSIDE_OPENING_HOURS`) → 409 `BOOKING_CONFLICT` → 422 `NO_PRICE_RULE` → 409 `PRICE_CHANGED`. Tên mã do Tech Lead chốt. |
| BR-09 | **Dữ liệu gửi lên** qua `validate(schema)`: chỉ mã đơn, `courtId` đích, `startAt` mới (ISO có múi giờ, mốc 30 phút), `expectedPrice`, trạng thái đã thấy. Không nhận `endAt`, `userId`, `status`, giá áp dụng từ client; `endAt` = `startAt` mới + thời lượng cũ, tính ở máy chủ. |
| BR-10 | **Hoàn tác (Q5):** trong **15 giây** trên giao diện; máy chủ nhận hoàn tác tới **30 giây** sau lần dời (bù mạng chậm), chỉ của **chính Quản lý vừa dời**, chỉ lần dời **gần nhất**, và đơn vẫn đúng trạng thái sau lần dời. Hoàn tác = dời về sân / giờ cũ **và trả đúng giá cũ** (không tính lại); vẫn chạy trong transaction có khoá và kiểm trùng như BR-05, BR-07; vẫn cần giờ cũ > bây giờ. Không thoả → 422 `UNDO_NOT_AVAILABLE`; khung cũ bị chiếm → 409 `BOOKING_CONFLICT`. |
| BR-11 | **Lịch sử (Q10):** mỗi lần dời / hoàn tác lưu: mã đơn, Quản lý thực hiện, thời điểm (UTC), sân + giờ cũ, sân + giờ mới, giá cũ, giá mới. Hiện trong bảng chi tiết (Quản lý) theo thứ tự thời gian. Không lưu bằng khoá ngoại làm đảo thứ tự khoá (ADR-0009). |
| BR-12 | **Báo khách (Q6, Q7):** email "Đơn #<id> đã đổi lịch" gửi **sau commit** và **sau khi hết thời gian hoàn tác** (30 giây), theo trạng thái cuối; không đổi so với ban đầu → không gửi. Theo quy tắc email hiện có (ADR-0014; email BR-03 – BR-12: tối đa 1 email / thao tác, không tên khách, escape HTML, không gửi `demo.local` ở production). Không gửi tin chat. |
| BR-13 | **Ảnh hưởng khác:** hạn mức 10 đơn / 3 chuỗi của khách không đổi (vẫn 1 đơn). Mã QR check-in ký theo đơn (ADR-0015): mã mới theo lịch mới ở "Đơn của tôi"; mã trong email cũ có hạn theo giờ kết thúc cũ – Tech Lead xác nhận mã cũ không check-in sai giờ. Công việc (Kanban) gắn với đơn **không** tự đổi. Phát sự kiện real-time cho lưới đặt sân công khai của cụm (ngày cũ và ngày mới) sau commit, theo realtime-slots BR-02, BR-04 (không lộ đơn / khách). |
| BR-14 | **Quyền, demo, giới hạn:** API dời / hoàn tác dùng `requireAuth` + `requireRole(ADMIN)` (Q11). Rate limit riêng **60 lần / 15 phút / tài khoản**, chung cho dời và hoàn tác, đếm mọi kết quả, áp sau kiểm tra vai trò (Q14). Tài khoản Quản lý demo (`DEMO_READONLY_EMAILS`) chỉ dời / hoàn tác đơn của 4 tài khoản seed (như admin-bookings BR-14); khác → 403 `DEMO_ACCOUNT_READONLY`. |
| BR-15 | **Giao diện:** kéo thả chỉ ở bảng tuần ≥ 1024px (chuột / bút; dnd-kit); < 1024px dùng hộp "Dời đơn". Giữ mọi quy tắc của lịch tuần (4 trạng thái, không hiện mã HTTP, che liên hệ demo). Trong lúc chờ API, khối đơn hiện ở ô mới với trạng thái "Đang dời…" (cập nhật lạc quan), lỗi thì về chỗ cũ. Ngày `dd/MM/yyyy` kèm thứ, giờ 24h Asia/Ho_Chi_Minh, tiền `330.000 ₫` qua `web/src/lib/format.ts`. Tôn trọng `prefers-reduced-motion`. Lịch tổng **không real-time** (Q9): Quản lý khác thấy thay đổi khi tải lại; thao tác trên dữ liệu cũ nhận `BOOKING_CHANGED` / `BOOKING_CONFLICT`. |

Thông báo theo mã lỗi:

| Mã | Thông báo |
| --- | --- |
| 409 `BOOKING_CONFLICT` | Khung giờ mới đã có đơn khác, vui lòng chọn giờ khác (hoàn tác: Không hoàn tác được: khung giờ cũ vừa có người đặt) |
| 409 `BOOKING_CHANGED` | Đơn vừa được thay đổi, lịch đã được tải lại |
| 409 `PRICE_CHANGED` | Giá đã thay đổi thành {giá mới}, vui lòng xác nhận lại |
| 422 `BOOKING_NOT_MOVABLE` | Đơn này không thể dời |
| 422 `SPORT_MISMATCH` | Chỉ dời được sang sân cùng môn |
| 422 `COURT_UNAVAILABLE` | Sân này đang tạm ngừng nhận đặt, vui lòng chọn sân khác |
| 422 `OUTSIDE_OPENING_HOURS` | Khung giờ này nằm ngoài giờ mở cửa của sân (06:00 – 22:00) |
| 422 `PAST_TIME` | Không thể dời sang khung giờ đã qua |
| 422 `OUT_OF_MOVE_WINDOW` | Chỉ dời được tới tối đa 84 ngày từ hôm nay |
| 422 `NO_PRICE_RULE` | Sân chưa có giá cho khung giờ này |
| 422 `UNDO_NOT_AVAILABLE` | Không thể hoàn tác thao tác này nữa |
| 404 `NOT_FOUND` | Không tìm thấy đơn |
| 403 `DEMO_ACCOUNT_READONLY` | Tài khoản demo không được dời đơn này |
| 429 `TOO_MANY_REQUESTS` | Bạn dời đơn quá nhiều lần, vui lòng thử lại sau 15 phút |
| 503 `SERVER_BUSY` / lỗi mạng / 500 | Không dời được đơn, vui lòng thử lại |

**Ngoài phạm vi:** dời cả chuỗi định kỳ, đổi thời lượng (kéo giãn khối), dời sang cụm khác hoặc sân khác môn, dời đơn đã check-in / đã bắt đầu, Nhân viên dời đơn, kéo thả trên điện thoại / máy tính bảng < 1024px, chế độ xem "Ngày" có trục giờ cho máy tính, real-time cho `/admin/calendar`, hoàn / thu tiền chênh lệch, tin chat báo khách, khách tự đổi giờ, tự sửa công việc gắn với đơn, "làm lại" sau hoàn tác.

## 3. Sơ đồ luồng

Luồng chính: Quản lý kéo thả (hoặc dùng hộp "Dời đơn") rồi có thể hoàn tác.

```mermaid
flowchart TD
    A[Quản lý mở /admin/calendar] --> B{Đã đăng nhập, vai trò Quản lý?}
    B -- Chưa đăng nhập --> B1[Chuyển /login rồi quay lại]
    B -- Vai trò khác --> B2[Trang Không có quyền / API 403]
    B -- Có --> C{Đơn dời được? PENDING/CONFIRMED, chưa bắt đầu, demo được phép}
    C -- Không --> C1[Không kéo được, không có nút Dời đơn]
    C -- Có --> D[Kéo thả sang ô sân/ngày khác hoặc chọn trong hộp Dời đơn]
    D --> E{Đích khác chỗ cũ?}
    E -- Không --> E1[Không gửi gì]
    E -- Có --> F{Giá mới khác giá cũ?}
    F -- Có --> F1{Hộp xác nhận giá cũ → mới}
    F1 -- Thôi --> E1
    F1 -- Dời đơn --> G
    F -- Không --> G[Gửi API dời đơn]
    G --> H{Quá 60 lần / 15 phút?}
    H -- Có --> H1[429 Bạn dời đơn quá nhiều lần]
    H -- Không --> I[Transaction: khoá sân cũ + sân đích FOR UPDATE, cụm/môn FOR SHARE]
    I --> J{Đơn còn đúng trạng thái đã thấy?}
    J -- Không --> J1[409 BOOKING_CHANGED, tải lại lịch]
    J -- Có --> K{Đích hợp lệ? cùng môn, đang hoạt động, mốc 30 phút, giờ mở cửa, chưa qua}
    K -- Không --> K1[422 lỗi theo mã, khối về chỗ cũ]
    K -- Có --> L{Trùng đơn chưa huỷ khác trên sân đích?}
    L -- Có --> L1[409 BOOKING_CONFLICT, rollback]
    L -- Không --> M{Giá tính lại = expectedPrice?}
    M -- Không --> M1[409 PRICE_CHANGED kèm giá mới]
    M -- Có --> N[Cập nhật sân, giờ, giá; ghi lịch sử; commit]
    N --> O[Phát real-time lưới công khai; hẹn email sau 30 giây]
    O --> P[Toast Đã dời + Hoàn tác 15 giây]
    P --> Q{Bấm Hoàn tác?}
    Q -- Không --> R[Hết hạn: gửi email Đơn đã đổi lịch cho khách]
    Q -- Có --> S{Còn hoàn tác được và khung cũ còn trống?}
    S -- Không còn --> S1[422 UNDO_NOT_AVAILABLE]
    S -- Khung cũ bị chiếm --> S2[409 Không hoàn tác được]
    S1 & S2 --> R
    S -- Được --> T[Về sân, giờ, giá cũ; ghi lịch sử; không gửi email]
```

## 4. Câu hỏi mở

Mỗi câu kèm **đề xuất mặc định** (đã dùng trong mục 1–3); chủ dự án chỉ cần ghi "đồng ý" hoặc chọn phương án khác.

- [x] **Q1 – Đơn nào được dời?** Đề xuất: `PENDING` / `CONFIRMED` chưa bắt đầu (giống điều kiện huỷ hộ). Không dời đơn đã check-in, đang diễn ra, đã qua. Phương án khác: cho dời đơn đang diễn ra sang sân khác (sân hỏng giữa giờ) – phức tạp vì giá tính một phần, để sau.
- [x] **Q2 – Đơn định kỳ dời một buổi hay cả chuỗi?** Đề xuất: **chỉ một buổi**; buổi giữ "Định kỳ k/n" và thêm nhãn "Đã dời". Dời cả chuỗi (các buổi còn lại) cần kiểm trùng nhiều buổi, "tất cả hoặc không" như ADR-0010 – để bước sau nếu cần.
- [x] **Q3 – Được dời sang sân khác môn / cụm khác không?** Đề xuất: **chỉ cùng cụm, cùng môn** (lịch tổng hiển thị một cụm; khách đặt pickleball không thể bị chuyển sang sân cầu lông). Phương án khác: cho khác môn khi khách đồng ý qua điện thoại.
- [x] **Q4 – Giới hạn thời gian của khung mới?** Đề xuất: mốc 30 phút, sau bây giờ (không thêm thời gian tối thiểu), trong giờ mở cửa, ngày mới tối đa **hôm nay + 84 ngày**. Phương án khác: giữ cửa sổ 14 ngày như khách đặt (nhưng sẽ không dời được buổi định kỳ ở tuần 3–12).
- [x] **Q5 – Hoàn tác bao lâu?** Đề xuất: toast **15 giây**, máy chủ nhận tới **30 giây**, chỉ người vừa dời, chỉ lần dời gần nhất, trả đúng giá cũ. Khung cũ bị chiếm → báo không hoàn tác được. Lưu ý bước 23 (`ux-power`) cũng làm toast "Hoàn tác" cho huỷ / check-in: nên dùng chung một thành phần toast – Tech Lead cân nhắc làm sẵn ở bước này.
- [x] **Q6 – Báo khách bằng gì, khi nào?** Đề xuất: **email** "Đơn #id đã đổi lịch", gửi **sau khi hết thời gian hoàn tác** (gộp nhiều lần dời thành 1 email theo trạng thái cuối; hoàn tác thì không gửi) + ghi chú trên thẻ "Đơn của tôi". Không gửi tin chat. Phương án khác (đơn giản hơn cho hàng đợi email trong bộ nhớ, ADR-0014): gửi ngay sau commit, hoàn tác gửi thêm email thứ hai – Tech Lead xác nhận hàng đợi hẹn giờ 30 giây có làm được không.
- [x] **Q7 – Có cần khách đồng ý trước khi dời?** Đề xuất: **không**, Quản lý dời sau khi đã gọi điện cho khách; email chỉ để báo. Không làm luồng "khách chấp nhận / từ chối".
- [x] **Q8 – Chênh lệch giá xử lý thế nào? Có hỏi xác nhận trước khi dời?** Đề xuất: luôn **tính lại theo bảng giá hiện tại** (đúng mô tả bước 22), chưa có thanh toán nên chỉ cập nhật giá, khách trả tại sân theo giá mới; hộp xác nhận **chỉ hiện khi giá đổi**, giá không đổi thì dời ngay và dựa vào "Hoàn tác". Phương án khác: (a) hộp xác nhận có lựa chọn "Giữ giá cũ" (hợp lý khi sân dời vì sân hỏng); (b) luôn hỏi xác nhận mọi lần thả. Lưu ý: kể cả dời trong cùng khung giá, đơn cũ đặt trước khi đổi bảng giá vẫn có thể ra giá khác.
- [x] **Q9 – Real-time cho người khác đang xem lịch tổng?** Đề xuất: **không** ở bước này (realtime-slots đã để `/admin/calendar` ngoài phạm vi); chỉ phát cho lưới công khai của khách. Quản lý thao tác trên dữ liệu cũ nhận `BOOKING_CHANGED` / `BOOKING_CONFLICT` và lịch tự tải lại.
- [x] **Q10 – Ghi lịch sử thay đổi?** Đề xuất: **có**, lưu mỗi lần dời / hoàn tác (ai, lúc nào, cũ → mới, giá cũ → mới), hiện trong bảng chi tiết. Cần bảng mới (Tech Lead thiết kế, không khoá ngoại đảo thứ tự khoá). Phương án gọn hơn: chỉ lưu "lần dời gần nhất" trong vài cột của `bookings` (đủ cho hoàn tác và ghi chú "trước: …" ở "Đơn của tôi", nhưng mất lịch sử nhiều lần).
- [x] **Q11 – Nhân viên có được dời đơn?** Đề xuất: **không**, chỉ Quản lý (Nhân viên không dùng API admin – staff-schedule BR-14). Phương án khác: Nhân viên dời trong cụm được gán (ADR-0011) – để sau.
- [x] **Q12 – Giao diện kéo thả trên các kích thước màn hình?** Đề xuất: ≥ 1024px kéo thả trên bảng tuần (sân × 7 ngày), **giữ nguyên giờ**; đổi giờ dùng hộp "Dời đơn"; < 1024px **không kéo thả** (lưới cuộn ngang dễ lẫn với kéo), chỉ dùng hộp "Dời đơn". Phương án khác: thêm chế độ "Ngày" có trục giờ cho máy tính để kéo đổi cả giờ (thêm việc FE đáng kể), hoặc kéo thả cảm ứng nhấn giữ 300 ms trên lưới ngày của điện thoại.
- [x] **Q13 – Kéo thả bằng bàn phím?** Đề xuất: **không bắt buộc**; hộp "Dời đơn" là đường thay thế đầy đủ cho bàn phím và trình đọc màn hình. Phương án khác: bật `KeyboardSensor` của dnd-kit (Space nhấc, mũi tên di chuyển, Space thả) kèm thông báo `aria-live`.
- [x] **Q14 – Rate limit dời đơn?** Đề xuất: **60 lần / 15 phút / tài khoản**, chung dời và hoàn tác, đếm riêng với bộ đếm huỷ hộ (30 / 15 phút). Demo chỉ dời đơn của 4 tài khoản seed.
- [x] **Q15 – Mã QR check-in trong email cũ?** Đề xuất: không thu hồi; mã ký theo mã đơn nên vẫn trỏ đúng đơn, cửa sổ check-in lấy theo giờ mới trong DB; email "đã đổi lịch" không kèm mã QR mới (khách mở "Đơn của tôi"). Tech Lead xác nhận hạn `exp` cũ không làm hỏng check-in khi dời sang giờ muộn hơn (nếu hỏng: email đổi lịch kèm mã mới).

### Cập nhật 2026-12-09 theo câu hỏi QA (chủ dự án chọn "theo QA")
- [x] **Q-QA-1:** limiter dời / hoàn tác chạy trước `validate`, nên request 400 cũng tính vào hạn 60 lần / 15 phút (giống `cancelLimiter`).
- [x] **Q-QA-2:** 422 `NO_CHANGE` hiện câu "Đơn đã ở đúng sân và giờ này".
- [x] **Q-QA-3:** `GET move-options?courtId=` với sân khác cụm, khác môn hoặc đang ngừng → 200 `courts: []`, không trả 4xx.
