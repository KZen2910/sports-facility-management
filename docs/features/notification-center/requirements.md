# Yêu cầu: Trung tâm thông báo trên header (notification-center)

- **Slug:** `notification-center` · **Trạng thái:** Đã duyệt (2026-12-23) · **Màn hình:** nút chuông trong header chung (`site-header`, dùng ở khu khách, `/staff/*`, `/admin/*`); danh sách mở dạng popover (≥ 768px) hoặc sheet từ dưới lên (< 768px). Không thêm trang mới (Q2).
- **Nguồn:** yêu cầu chủ dự án 2026-12-23: "nút thông báo trên thanh header cho admin, staff, khách hàng để nhận thông báo huỷ đơn, dời sân, khi có khách đặt sân, ...".
- **Liên quan:** email BR-01..BR-12 + ADR-0014 (10 sự kiện email trong `api/src/modules/notifications/events.ts`, phát sau commit); ux-power BR-12..BR-14 + ADR-0022 (huỷ hộ / check-in có hoàn tác 15 giây trên giao diện, 30 giây ở máy chủ, email huỷ gửi trễ); admin-calendar-dnd BR-10, BR-12 + ADR-0021 (dời đơn, hoàn tác, email "đã đổi lịch" sau 30 giây theo trạng thái cuối); tasks BR-02, BR-09 (giao việc, việc của người khác → 404); ADR-0011 (Nhân viên theo `staff_venues`, đọc mỗi request); ADR-0017 (real-time bằng **SSE** + hub trong tiến trình – dự án **không dùng Socket.io**); live-chat BR-13 (huy hiệu chat riêng, giữ nguyên); ui-shell (header, ngăn kéo tài khoản); chat-widget BR-14 / ADR-0016 (ngân sách JS trang công khai).

**Hiện trạng:** chỉ khách nhận email (đặt, huỷ, dời); Quản lý và Nhân viên không được báo gì khi có đơn mới / đơn bị huỷ, phải tự mở lịch (lịch `/staff` tự làm mới 60 giây). Nhân viên biết việc mới chỉ khi mở `/staff/tasks`. Email giữ nguyên; thông báo trong web là kênh **thêm**, không thay email.

"Thông báo" = một dòng lưu trong DB cho **một** người nhận. "Sự kiện" = một thao tác đã commit (đặt, huỷ, dời, giao việc). "Cụm của đơn" = cụm chứa sân của đơn.

## 1. User story và tiêu chí chấp nhận

### US-01: Thấy số thông báo chưa đọc trên header
**Là** Khách hàng, Nhân viên hoặc Quản lý đã đăng nhập, **tôi muốn** thấy nút chuông có số chưa đọc ở header **để** biết ngay có việc cần xem mà không phải mở từng trang.

- **AC-01.1** Given đã đăng nhập (bất kỳ vai trò), có 3 thông báo chưa đọc When mở bất kỳ trang nào có header chung (khu khách, `/staff/*`, `/admin/*`) Then header có nút chuông, huy hiệu "3"; `aria-label` "Thông báo, 3 chưa đọc". Có ≥ 10 chưa đọc → huy hiệu "9+" nhưng `aria-label` đọc số thật (ví dụ "Thông báo, 12 chưa đọc") (BR-08).
- **AC-01.2** Given không có thông báo chưa đọc Then chuông không có huy hiệu, `aria-label` "Thông báo".
- **AC-01.3** (chưa đăng nhập) Given khách chưa đăng nhập Then **không** có nút chuông, không gọi API thông báo, không mở kết nối real-time; Lighthouse `/`, `/venues/[slug]` giữ ≥ 90 cả 4 hạng mục (BR-12).
- **AC-01.4** (375px) Given màn 375px Then chuông nằm cạnh nút tài khoản, cùng kích thước vùng bấm ≥ 44 × 44px, header không tràn ngang, không xê dịch khi huy hiệu xuất hiện (CLS = 0).
- **AC-01.5** (lỗi tải số) Given API đếm lỗi hoặc mất mạng Then chuông vẫn hiện, không huy hiệu, không báo lỗi bật lên; thử lại ở lần làm mới kế tiếp (BR-09).

### US-02: Xem danh sách và đi tới nơi liên quan
**Là** người dùng đã đăng nhập, **tôi muốn** mở chuông để xem các thông báo mới nhất và bấm vào một thông báo **để** tới đúng đơn / việc liên quan.

- **AC-02.1** Given ≥ 768px When bấm chuông Then mở popover neo dưới chuông (rộng 380px, cao tối đa 480px, cuộn trong); < 768px → sheet trượt từ dưới lên, cao 85% màn, có nút "Đóng". Đóng bằng `Esc`, bấm ra ngoài, nút "Đóng"; focus trả về chuông.
- **AC-02.2** Given có dữ liệu Then hiện **20** thông báo mới nhất trước, mỗi dòng: biểu tượng theo loại, tiêu đề, nội dung 1–2 dòng, thời gian tương đối ("5 phút trước"; quá 24 giờ → `dd/MM/yyyy HH:mm` giờ VN); dòng chưa đọc có chấm màu và nền nhấn. Cuối danh sách có "Xem thêm" tải 20 dòng tiếp; hết thì ẩn nút (BR-07).
- **AC-02.3** When bấm một dòng Then dòng đó thành đã đọc, huy hiệu giảm 1, đóng popover và chuyển tới đích theo BR-05 (ví dụ Quản lý → `/admin/bookings?bookingId=123`).
- **AC-02.4** (đích không còn truy cập được) Given thông báo về đơn #123 nhưng Nhân viên vừa bị gỡ khỏi cụm đó, hoặc việc đã giao cho người khác When bấm Then trang đích báo lỗi như hiện có (404 `NOT_FOUND` / `TASK_NOT_FOUND` → "Không tìm thấy …"); thông báo vẫn thành đã đọc (BR-06).
- **AC-02.5** Trạng thái: đang tải → 4 dòng skeleton; lỗi → "Không tải được thông báo" + nút "Thử lại"; rỗng → "Bạn chưa có thông báo nào" kèm hình nhỏ; có dữ liệu → danh sách.

### US-03: Đánh dấu đã đọc
**Là** người dùng đã đăng nhập, **tôi muốn** đánh dấu một hoặc tất cả thông báo là đã đọc **để** huy hiệu phản ánh đúng những gì tôi chưa xem.

- **AC-03.1** Given popover có 5 dòng chưa đọc When bấm "Đánh dấu đã đọc tất cả" Then mọi thông báo của **tôi** (kể cả dòng chưa tải ở trang sau) thành đã đọc, huy hiệu về 0 ngay (cập nhật lạc quan); lỗi máy chủ → trả lại trạng thái cũ, toast "Không cập nhật được, vui lòng thử lại". Không có dòng chưa đọc → nút bị vô hiệu.
- **AC-03.2** Given dòng chưa đọc When bấm nút "Đánh dấu đã đọc" nhỏ trên dòng (`aria-label` "Đánh dấu đã đọc: <tiêu đề>") Then chỉ dòng đó đã đọc, không điều hướng.
- **AC-03.3** Mở chuông **không** tự đánh dấu đã đọc (Q4).
- **AC-03.4** (không có quyền) Given thông báo #50 của người khác When gọi API đánh dấu đã đọc #50 Then 404 `NOTIFICATION_NOT_FOUND`, không đổi gì (cùng phản hồi với mã không tồn tại, không lộ việc tồn tại) (BR-06).
- **AC-03.5** (dữ liệu sai) Mã thông báo không phải số nguyên dương → 400 `BAD_REQUEST` (mọi lỗi `validate` của dự án dùng mã này).

### US-04: Quản lý và Nhân viên được báo khi khách đặt hoặc huỷ
**Là** Quản lý hoặc Nhân viên của cụm, **tôi muốn** nhận thông báo khi khách đặt sân mới hoặc huỷ đơn **để** chuẩn bị sân và biết lịch thay đổi mà không phải mở lại lịch.

- **AC-04.1** Given Nhân viên Bình được gán cụm Ánh Dương When khách An đặt Sân 1 Ánh Dương `18:00 – 19:00` 25/12/2026 thành công Then mọi Quản lý đang hoạt động và Bình nhận thông báo "Đơn mới #123" – "Nguyễn Văn An đặt Sân 1 · Ánh Dương, 18:00–19:00 25/12/2026" trong **≤ 5 giây** nếu đang mở web (BR-01, BR-02, BR-10).
- **AC-04.2** (định kỳ) Khách đặt chuỗi 8 buổi thứ 3 → **một** thông báo "Đơn định kỳ mới" – "… 8 buổi, tối thứ 3 18:00–19:00, từ 29/12/2026", không phải 8 thông báo (BR-04).
- **AC-04.3** (khách huỷ) Khách huỷ đơn #123 (hoặc một buổi / cả chuỗi) → sau khi hết thời gian hoàn tác (~45 giây) với huỷ một đơn / buổi, **ngay** với huỷ cả chuỗi (không có hoàn tác); đơn huỷ rồi khôi phục thì không báo → Quản lý + Nhân viên cụm nhận "Khách huỷ đơn #123" kèm sân, giờ; huỷ cả chuỗi → một thông báo cho cả chuỗi kèm số buổi đã huỷ.
- **AC-04.4** (không lộ dữ liệu cụm khác) Given Nhân viên Cường chỉ được gán cụm Sao Mai Then Cường **không** nhận thông báo về đơn của Ánh Dương; gọi API danh sách cũng không thấy (BR-03, BR-06).
- **AC-04.5** (thao tác thất bại) Đặt sân bị 409 `BOOKING_CONFLICT`, 422, hoặc lỗi bất kỳ → không ai nhận thông báo (BR-01).

### US-05: Khách được báo khi Quản lý huỷ hộ hoặc dời sân
**Là** Khách hàng, **tôi muốn** nhận thông báo trong web khi đơn của tôi bị huỷ hộ hoặc đổi sân / giờ **để** không đến sân sai giờ.

- **AC-05.1** Given Quản lý dời đơn #123 của An từ Sân 1 `18:00` sang Sân 2 `19:00` cùng ngày và **không** hoàn tác Then sau khi hết thời gian hoàn tác ở máy chủ (thực tế 45 giây, `UNDO_EMAIL_DELAY_MS`) An nhận "Đơn #123 đã đổi lịch" – "Sân 1 18:00–19:00 → Sân 2 19:00–20:00, 25/12/2026; giá 300.000 ₫ → 320.000 ₫"; bấm vào → `/account/bookings` (BR-05, BR-11). Nhân viên cụm cũ và cụm mới (nếu khác) cũng nhận.
- **AC-05.2** (hoàn tác) Quản lý bấm "Hoàn tác" trong 15 giây → **không ai** nhận thông báo về lần dời đó; dời 2 lần liên tiếp → chỉ một thông báo theo trạng thái cuối so với ban đầu; cuối cùng không đổi → không gửi (BR-11).
- **AC-05.3** (huỷ hộ) Quản lý huỷ hộ đơn #123 với lý do "Sân bảo trì", không hoàn tác Then An nhận "Đơn #123 đã bị huỷ" kèm sân, giờ, lý do; huỷ cả chuỗi hoặc huỷ hàng loạt đơn của khách → **một** thông báo cho cả thao tác kèm số đơn bị huỷ (BR-04, BR-11).
- **AC-05.4** (người gây ra không tự nhận) Quản lý A huỷ hộ đơn → A không nhận thông báo về thao tác của chính mình; Quản lý B vẫn nhận (BR-02).

### US-06: Nhân viên được báo khi được giao việc
**Là** Nhân viên, **tôi muốn** nhận thông báo khi được giao việc mới hoặc việc của tôi bị đổi hạn **để** không bỏ sót việc.

- **AC-06.1** Given Quản lý giao việc #7 "Thay lưới Sân 2" cho Bình (tạo mới có người làm, đổi người làm, hoặc kéo thẻ sang Đã giao kèm chọn người) Then Bình nhận "Việc mới được giao" – "Thay lưới Sân 2 · hạn 26/12/2026 17:00"; bấm vào → `/staff/tasks` (BR-01, BR-05).
- **AC-06.2** (đổi hạn / nội dung) Quản lý đổi hạn hoặc tiêu đề việc đang giao cho Bình → Bình nhận "Việc #7 đã thay đổi". Chỉ đổi thứ tự thẻ / kéo giữa cột không đổi người làm → không gửi.
- **AC-06.3** (chuyển người) Việc #7 chuyển từ Bình sang Cường → Cường nhận "Việc mới được giao"; Bình **không** nhận (Q6). Bình bấm thông báo cũ → `/staff/tasks` không còn việc #7.
- **AC-06.4** (tự cập nhật) Nhân viên tự chuyển việc của mình (Bắt đầu / Hoàn thành) → không ai nhận thông báo (Q7).

## 2. Quy tắc nghiệp vụ

| Mã | Quy tắc |
| --- | --- |
| BR-01 | **Sự kiện tạo thông báo (bản này):** (a) khách đặt đơn một lần; (b) khách đặt chuỗi định kỳ; (c) khách huỷ đơn / buổi / chuỗi; (d) Quản lý huỷ hộ đơn / chuỗi / huỷ hàng loạt đơn của một khách; (e) Quản lý dời đơn (admin-calendar-dnd); (f) Quản lý giao việc / đổi người làm; (g) Quản lý đổi hạn hoặc tiêu đề việc đang có người làm. Chỉ tạo **sau commit**, chỉ trên nhánh thành công, không làm hỏng hay chậm thao tác gốc nếu ghi thông báo lỗi (cùng nguyên tắc ADR-0014). Tái dùng các điểm phát sự kiện email hiện có cho (a)–(e). |
| BR-02 | **Người nhận:** (a)(b)(c) → mọi tài khoản `ADMIN` đang hoạt động + `STAFF` đang hoạt động được gán cụm của đơn; (d) → khách chủ đơn + `STAFF` của cụm + các `ADMIN` khác; (e) → khách chủ đơn + `STAFF` của cụm cũ và cụm mới (nếu khác) + các `ADMIN` khác; (f)(g) → chỉ Nhân viên được giao. **Người gây ra sự kiện không nhận** thông báo về thao tác của chính mình. Tài khoản ngừng hoạt động không được tạo thông báo. Huỷ hàng loạt khi ngừng khách: khách không nhận; Nhân viên chỉ thấy số đơn thuộc cụm của mình. |
| BR-03 | **Phạm vi Nhân viên theo cụm (ADR-0011):** người nhận Nhân viên xác định theo `staff_venues` **tại lúc tạo**; khi đọc danh sách, Nhân viên chỉ thấy thông báo về đơn thuộc cụm **hiện còn được gán** (gỡ cụm → thông báo cũ của cụm đó ẩn ngay). Thông báo về việc chỉ hiện khi việc còn giao cho người đó (Q6). |
| BR-04 | **Gộp:** một thao tác = tối đa **1** thông báo / người nhận (chuỗi 12 buổi, huỷ hàng loạt 30 đơn → 1 thông báo kèm số đơn). |
| BR-05 | **Đích khi bấm:** Quản lý → `/admin/bookings?bookingId=<id>` (đơn) hoặc `/admin/bookings?recurringId=<id>` (chuỗi); Nhân viên → `/staff` (đơn hôm nay) hoặc `/staff/tasks` (việc); Khách → `/account/bookings`. `href` được tính và lưu **lúc tạo** theo vai trò người nhận (đổi đường dẫn sau này thì thông báo cũ ≤ 30 ngày trỏ link cũ). Đích chỉ là link; trang đích tự kiểm quyền như hiện có. |
| BR-06 | **Quyền:** mọi API thông báo dùng `requireAuth`; mỗi người chỉ đọc / đánh dấu thông báo của chính mình (kiểm `userId` trong service). Thông báo của người khác hoặc không tồn tại → 404 `NOTIFICATION_NOT_FOUND`. Không nhận nội dung thông báo từ request (chỉ máy chủ tạo). |
| BR-07 | **Lưu và phân trang:** giữ **30 ngày** kể từ lúc tạo, quá hạn thì xoá (Q3); trang 20 dòng, sắp mới nhất trước, phân trang theo con trỏ (không trùng / sót khi có thông báo mới chen vào). Nội dung (tên khách, sân, giờ, giá) là **ảnh chụp lúc tạo**, không đổi theo dữ liệu sau này. Trang Chính sách bảo mật ghi rõ "thông báo trong web được giữ 30 ngày". |
| BR-08 | **Huy hiệu:** đếm thông báo chưa đọc trong 30 ngày (sau lọc BR-03); 1–9 hiện số, ≥ 10 hiện "9+"; `aria-label` luôn đọc số thật. Huy hiệu chat ("Hộp thư", nút nổi widget) giữ riêng, **không** cộng vào chuông. |
| BR-09 | **Làm mới khi không có real-time:** tải số chưa đọc lúc vào trang, khi mở chuông, khi tab được focus lại, và mỗi **60 giây** khi tab đang hiện (dừng khi tab ẩn). Lỗi làm mới không hiện thông báo lỗi. |
| BR-10 | **Real-time:** khi đang mở web, thông báo mới tới người nhận trong **≤ 5 giây** (huy hiệu tăng, danh sách đang mở chèn dòng mới lên đầu) qua SSE theo ADR-0017 (tái dùng hub, không thêm Socket.io; chi tiết luồng do Tech Lead chốt). Khách hàng đã đăng nhập cũng mở luồng này khi tab đang hiện (vượt trần hub → rơi về BR-09). Mất kết nối → rơi về BR-09; nối lại → tải lại số chưa đọc. Không âm thanh, không push notification của trình duyệt. |
| BR-11 | **Thao tác có hoàn tác** (huỷ hộ – ux-power; dời – admin-calendar-dnd): thông báo tạo **sau khi hết thời gian hoàn tác ở máy chủ** (thực tế 45 giây, `UNDO_EMAIL_DELAY_MS`), theo **trạng thái cuối** (cùng cơ chế email gửi trễ); đã hoàn tác hoặc không đổi so với ban đầu → không tạo. Thao tác không có hoàn tác → tạo ngay sau commit. |
| BR-12 | **Hiệu năng trang công khai:** mã chuông và kết nối real-time chỉ nạp khi đã đăng nhập, nạp lười sau khi trang hiển thị; không vào bundle đầu của người chưa đăng nhập (ADR-0016). |
| BR-13 | **Rate limit:** API danh sách / đếm / đánh dấu dùng mức chung; đánh dấu đã đọc tối đa **120 lần / phút / tài khoản** → 429 `TOO_MANY_REQUESTS` "Bạn thao tác quá nhanh, vui lòng thử lại sau". |
| BR-14 | **Tài khoản demo (`DEMO_READONLY_EMAILS`):** vẫn đọc và đánh dấu đã đọc được (chỉ đổi trạng thái của chính mình) (Q8). |
| BR-15 | **Hiển thị:** tiếng Việt, giờ theo Asia/Ho_Chi_Minh, tiền theo `web/src/lib/format.ts` (`120.000 ₫`); không hiện mã HTTP. Nội dung thông báo không chứa email / số điện thoại khách. |

**Ngoài phạm vi:** tắt / bật từng loại thông báo, trang `/account/notifications` riêng, xoá thông báo, nhắc trước giờ chơi, thông báo check-in, thông báo tin chat, push notification trình duyệt / app, email cho Quản lý / Nhân viên, âm thanh.

## 3. Sơ đồ luồng

```mermaid
flowchart TD
    A[Thao tác: đặt / huỷ / dời / giao việc] --> B{Commit thành công?}
    B -- Không --> Z[Không tạo thông báo]
    B -- Có --> C{Thao tác có hoàn tác?}
    C -- Có --> D[Chờ hết thời gian hoàn tác ở máy chủ]
    D --> E{Trạng thái cuối khác ban đầu?}
    E -- Không / đã hoàn tác --> Z
    E -- Có --> F
    C -- Không --> F[Xác định người nhận theo BR-02, bỏ người gây ra, bỏ tài khoản ngừng]
    F --> G[Lưu 1 thông báo / người nhận]
    G --> H{Người nhận đang mở web?}
    H -- Có --> I[SSE đẩy: huy hiệu tăng trong 5 giây]
    H -- Không --> J[Thấy khi vào trang / làm mới 60 giây]
    I --> K[Người dùng bấm chuông]
    J --> K
    K --> L{Đã đăng nhập?}
    L -- Chưa --> M[Không có chuông]
    L -- Rồi --> N[API chỉ trả thông báo của mình, lọc cụm hiện được gán]
    N -- Lỗi --> O[Không tải được + Thử lại]
    N -- Rỗng --> P[Bạn chưa có thông báo nào]
    N -- Có --> Q[Bấm dòng: đánh dấu đã đọc, tới trang đích]
    Q --> R{Trang đích còn quyền?}
    R -- Không --> S[Không tìm thấy ... ở trang đích]
    R -- Có --> T[Mở đơn / việc]
```

## 4. Câu hỏi mở

- [x] **Q1 – Danh sách sự kiện bản này** có đúng BR-01 (a)–(g) không? Có thêm: nhắc khách trước giờ chơi (ví dụ 2 giờ trước – cần tác vụ chạy định kỳ), báo khách khi được check-in, báo Quản lý khi Nhân viên hoàn thành việc? Đề xuất: **chưa** làm 3 loại này ở bản này. **Đã chốt 2026-12-23: theo đề xuất.**
- [x] **Q2 – Chỉ popover / sheet hay thêm trang `/account/notifications`?** Đề xuất: chỉ popover / sheet có "Xem thêm" (trang mới không có trong `plan.md`). **Đã chốt 2026-12-23: theo đề xuất.**
- [x] **Q3 – Giữ bao lâu?** Đề xuất 30 ngày rồi xoá. Hay 90 ngày, hoặc giữ tối đa N dòng / người? **Đã chốt 2026-12-23: theo đề xuất.**
- [x] **Q4 – Mở chuông có tự đánh dấu tất cả đã đọc** (kiểu Facebook) không? Đề xuất: không, chỉ đọc khi bấm dòng hoặc "Đánh dấu đã đọc tất cả". **Đã chốt 2026-12-23: theo đề xuất.**
- [x] **Q5 – Khách có nhận thông báo cho thao tác của chính mình** ("Đặt sân thành công #123", "Đã huỷ đơn #123") không? Đề xuất: không (đã có email và màn hình kết quả). **Đã chốt 2026-12-23: theo đề xuất.**
- [x] **Q6 – Đổi người làm:** người cũ có nhận "Việc #7 đã chuyển cho người khác" không, và thông báo cũ về việc đó có ẩn không? Đề xuất: không nhận; thông báo cũ ẩn (BR-03). **Đã chốt 2026-12-23: theo đề xuất.**
- [x] **Q7 – Quản lý có cần thông báo khi Nhân viên đổi trạng thái việc** (Bắt đầu / Hoàn thành) không? Đề xuất: không (xem trên Kanban). **Đã chốt 2026-12-23: theo đề xuất.**
- [x] **Q8 – Tài khoản demo** được đánh dấu đã đọc không (đây là thao tác ghi)? Đề xuất: có, vì chỉ đổi dữ liệu của chính tài khoản đó; nhưng nhiều người cùng dùng tài khoản demo sẽ thấy số chưa đọc của nhau thay đổi. **Đã chốt 2026-12-23: theo đề xuất.**
- [x] **Q9 – Quản lý nhận thông báo cho mọi cụm** (hệ thống hiện có nhiều cụm, Quản lý thấy tất cả) có quá nhiều không? Đề xuất: nhận tất cả ở bản này; lọc theo cụm để bản sau. **Đã chốt 2026-12-23: theo đề xuất.**
- [x] **Q10 – Huỷ hộ và dời đơn có báo Nhân viên của cụm** (BR-02 d, e) không? Đề xuất: có, vì lịch trong ngày của họ thay đổi. **Đã chốt 2026-12-23: theo đề xuất.**
- [x] **Q11 – Real-time:** yêu cầu nhắc "Socket.io" nhưng dự án đã chốt SSE (ADR-0017). Xác nhận dùng SSE và ngưỡng ≤ 5 giây; có cần Figma cho popover / sheet không (đề xuất: vẽ 2 khung – popover máy tính và sheet 375px)? **Đã chốt 2026-12-23: theo đề xuất.**

## 5. Đồng bộ sau thiết kế (2026-12-23)

Chủ dự án duyệt mọi đề xuất của Tech Lead; requirements đã sửa theo: TQ-1 (BR-11, AC-05.1: thời gian hoàn tác ở máy chủ, thực tế 45 giây), TQ-2 (AC-04.3), TQ-3 (BR-10), TQ-4 (AC-03.5 `BAD_REQUEST`), TQ-5 (BR-05), TQ-6 (BR-02), TQ-7 (không vẽ Figma, không đổi yêu cầu), TQ-8 (BR-07, câu trên Chính sách bảo mật).
