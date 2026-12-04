# Yêu cầu: Lưới giờ trống real-time

- **Slug:** `realtime-slots` · **Trạng thái:** Đã duyệt (2026-12-04, cùng [design.md](design.md); Q1–Q6, TQ-1..TQ-5 chốt theo đề xuất) · **Màn hình:** `/venues/[slug]` (khối "Lịch sân"), `/booking/new` (ô giờ bắt đầu, thời lượng, xem trước chuỗi)
- **Nguồn:** roadmap bản 2, bước 18. **[Đã chốt]** real-time bằng SSE, dùng lại hạ tầng bước 17 (ADR-0017), API 1 replica. Mục đánh dấu **[Đã chốt Qn]** xem mục 4.
- **Liên quan:** lưới giờ `venue-browse` BR-09, BR-10, AC-04.8 (tài liệu này thay câu "lưới không đảm bảo real-time"); `booking` BR-05, BR-12; `recurring-booking` BR-04, BR-05; chống trùng ADR-0001, `ALREADY_BOOKED` ADR-0007.
- **Cập nhật 2026-12-04 theo câu hỏi QA** (chủ dự án chốt "theo QA"): BR-05 (429 từ API lưới khi luồng mở), AC-02.1, AC-04.2, BR-07 (mẫu câu thông báo).
- **Nguyên tắc:** cập nhật real-time **chỉ để hiển thị**. Kết quả đặt sân luôn do transaction có khoá dòng sân quyết định (409 `BOOKING_CONFLICT`); mất real-time không làm đặt sân sai.

"Lưới" = các ô giờ của một cụm trong một ngày. "≤ 3 giây" ở mọi AC áp cho thay đổi **đầu tiên** trong cửa sổ 10 giây; thay đổi dồn dập tiếp theo tới ~13 giây (BR-05). "Làm mới ngầm" = tải lại lưới mà không hiện skeleton / vòng quay, không mờ lưới, không cuộn trang.

## 1. User story và tiêu chí chấp nhận

### US-01: Lưới ở chi tiết cụm sân tự cập nhật
**Là** Khách hàng (kể cả chưa đăng nhập), **tôi muốn** lưới giờ tự đổi khi có người vừa đặt hoặc huỷ **để** không bấm vào ô đã mất và thấy ngay ô vừa trống.

- **AC-01.1** Given A (chưa đăng nhập) đang xem `/venues/san-pickleball-anh-duong` ngày 12/12/2026, kết nối đang mở When B đặt Sân 1 `18:00 – 19:00` ngày đó thành công Then trong **≤ 3 giây** kể từ lúc B nhận kết quả, ô `18:00`, `18:30` của Sân 1 ở màn hình A thành "Đã đặt", không tải lại trang, không mất vị trí cuộn, sân con và ngày đang chọn (BR-03, BR-05).
- **AC-01.2** Given như trên When B huỷ đơn đó (hoặc Quản lý huỷ hộ) Then ≤ 3 giây (nếu trong 10 giây vừa có cập nhật khác: ≤ ~13 giây) 2 ô về "Trống" và bấm được (nếu ô chưa qua, có giá và không có đơn khác).
- **AC-01.3** When B đặt chuỗi 8 tuần có buổi vào ngày A đang xem Then ngày đó cập nhật; các ngày khác trong 14 ngày hiện đúng khi A chuyển sang. Đặt chuỗi bị 409 (không tạo buổi nào) hoặc đơn lỗi → không phát cập nhật nào (BR-02).
- **AC-01.4** (ngày khác) Given A đang xem 12/12 When có đơn mới ngày 13/12 hoặc ở cụm khác Then lưới A không tải lại; A chuyển sang 13/12 thì thấy dữ liệu mới. Đổi ngày hay sân con không mở kết nối mới (BR-06).
- **AC-01.5** (bấm đúng lúc mất chỗ) Given ô `18:00` vừa bị đặt nhưng A bấm trước khi lưới kịp đổi Then vẫn sang `/booking/new` như hiện nay, trang đó nạp lưới mới, giờ này không chọn được và áp AC-02.1 (BR-01).
- **AC-01.6** (hiển thị) Ô đổi trạng thái được tô nền nhấn 2 giây rồi trở lại bình thường; bố cục không nhảy (CLS = 0 do cập nhật). Bật `prefers-reduced-motion` → đổi ngay, không hiệu ứng. Trạng thái vẫn phân biệt bằng chữ, không chỉ màu (BR-09).
- **AC-01.7** (trình đọc màn hình, bàn phím) Làm mới ngầm không đọc "Đang tải lịch sân" và không đọc từng ô. Nếu ô **đang giữ focus** đổi trạng thái thì focus vẫn ở ô đó, đọc một lần (lịch sự): "18:00, vừa được đặt" / "18:00, vừa trống" (BR-09).

### US-02: Giờ đang chọn vừa bị người khác đặt
**Là** Khách hàng đang ở trang đặt sân, **tôi muốn** được báo ngay khi giờ tôi chọn không còn và được gợi ý giờ khác **để** không điền xong mới biết là trùng.

- **AC-02.1** Given A đã chọn Sân 1, 12/12/2026, `18:00`, 90 phút When B đặt Sân 1 `19:00 – 20:00` Then ≤ 3 giây (dồn dập ≤ ~13 giây, BR-05): bỏ chọn giờ bắt đầu, nút xác nhận khoá, hiện thông báo (`role="alert"`, một lần) "Khung giờ 18:00 – 19:30 vừa được đặt. Vui lòng chọn giờ khác" (mẫu câu chung ở BR-07) và khối "Giờ trống gần nhất" có sẵn (tối đa 3 gợi ý). Giữ nguyên sân, ngày, thời lượng, kiểu đặt. **Không** tự rút thời lượng còn 60 phút (BR-07, Q2).
- **AC-02.2** Không còn gợi ý nào → chỉ hiện thông báo kèm link "Xem lịch sân" (như khi 409 hiện nay). Chọn giờ khác hoặc bấm gợi ý → thông báo biến mất, báo giá tải lại; không tự gửi đơn.
- **AC-02.3** Given B đặt khung **không** chạm khoảng A chọn (ví dụ liền kề `19:30 – 20:30`) Then lựa chọn, báo giá của A giữ nguyên; chỉ ô và các mức thời lượng không còn hợp lệ đổi trạng thái.
- **AC-02.4** (đang gửi) Given A đã bấm xác nhận, request chưa trả về When nhận cập nhật khung đó đã đặt Then không đổi lựa chọn, không hiện thông báo; chờ kết quả máy chủ: thành công → màn thành công; 409 → xử lý trùng như hiện nay, chỉ **một** thông báo (BR-07).
- **AC-02.5** (request mất kết quả) Given A vừa gửi và gặp lỗi mạng, phản hồi không đọc được (`INVALID_RESPONSE`) hoặc `SERVER_BUSY` When cập nhật báo khung đó đã đặt (có thể là đơn của chính A) Then giữ lựa chọn và nút "Thử lại" (**việc mới**: hiện chỉ có cho `SERVER_BUSY` ở đặt một lần; làm cho cả ba lỗi, cả đặt một lần và đặt chuỗi; với chuỗi, "Thử lại" gửi lại đúng yêu cầu cũ kể cả khi xem trước báo trùng); gửi lại nhận `ALREADY_BOOKED` → màn "Bạn đã đặt khung giờ này rồi", hoặc `BOOKING_CONFLICT` → xử lý như AC-02.1 (BR-07).
- **AC-02.6** (vừa có giờ trống) When khung A muốn được người khác huỷ Then ô thành "Trống" và chọn được; không tự chọn lại hộ A. Gợi ý đang hiện mà vừa bị đặt thì bị gỡ khỏi danh sách.
- **AC-02.7** (định kỳ) Given A đang xem trước chuỗi When buổi đầu bị đặt Then như AC-02.1; buổi khác **trong 14 ngày** bị đặt / huỷ → xem trước tự tải lại, buổi đó thành "Đã có người đặt" / "Trống", nút xác nhận theo quy tắc trùng hiện có. Buổi **ngoài 14 ngày** không được báo real-time; xác nhận bị trùng vẫn nhận 409 kèm ngày trùng (BR-04).
- **AC-02.8** (chính mình) Đơn của A vừa đặt thành công ở tab này → màn thành công giữ nguyên, không có thông báo "vừa được đặt". A mở tab khác cùng khung giờ → tab kia xử lý như AC-02.1 (câu thông báo không nói "người khác").

### US-03: Mất kết nối, tab ẩn, hết chỗ
**Là** Khách hàng, **tôi muốn** lưới vẫn dùng được khi không có real-time **để** đặt sân bình thường trên mạng yếu.

- **AC-03.1** (mất kết nối) Given kết nối đứt Then lưới cũ vẫn hiện, dùng được; tự nối lại (lỗi mạng: 2, 4, 8, 16, 30 giây; bị máy chủ từ chối: mỗi 60 giây, AC-03.2). Nối lại xong luôn làm mới ngầm một lần, nên không lỡ thay đổi trong lúc đứt (BR-06).
- **AC-03.2** (không nối được ≥ 10 giây, hoặc máy chủ báo hết chỗ 503 / 429, hoặc trình duyệt không hỗ trợ SSE) Then quay về cách cũ: làm mới ngầm mỗi **60 giây** khi tab đang hiện + khi quay lại tab; dòng dưới lưới đổi thành "Lịch tự làm mới mỗi phút". Không hộp lỗi, không toast. Bị máy chủ từ chối luồng (503 / 429 / 404 / 400) → thử mở lại mỗi **60 giây**. Có real-time lại → "Lịch tự cập nhật" và dừng làm mới 60 giây (BR-06, Q4).
- **AC-03.3** (tab ẩn) Tab ẩn quá 60 giây → đóng kết nối, không gọi gì. Hiện lại → nối lại và làm mới ngầm ngay (≤ 3 giây có dữ liệu mới khi mạng bình thường); giờ đang chọn đã mất → AC-02.1.
- **AC-03.4** (API khởi động lại / xoay luồng 90 giây) Không có gì nhìn thấy được ngoài dữ liệu đúng sau khi nối lại; các tab không nối lại / tải lại cùng một lúc (BR-05).
- **AC-03.5** (làm mới ngầm lỗi) Giữ lưới cũ, không hiện skeleton / lỗi toàn khối, thử lại ở nhịp sau. **Ngoại lệ:** 404 cụm ngừng → hiện khối lỗi lưới hiện có (AC-04.2). Lần tải **đầu** lỗi vẫn theo 4 trạng thái hiện có kèm "Thử lại".

### US-04: Quản lý thay đổi làm lưới khách cập nhật
**Là** Quản lý, **tôi muốn** thay đổi của tôi hiện ngay trên lưới khách **để** khách không đặt nhầm giờ đã đóng.

- **AC-04.1** When Quản lý huỷ hộ một đơn, huỷ các buổi còn lại của chuỗi, hoặc ngừng khách kèm "Huỷ luôn các đơn sắp tới" Then lưới của mọi cụm bị ảnh hưởng cập nhật ≤ 3 giây. Ngừng khách **không** kèm huỷ → không phát gì (BR-03).
- **AC-04.2** **[Đã chốt Q3]** When Quản lý sửa / xoá / chép bảng giá, đổi giờ mở cửa, thêm / sửa / ngừng / mở lại sân con, sửa / ngừng / mở lại cụm, ngừng / mở lại môn (**không** gồm tạo cụm, tạo môn, đổi tên môn) Then lưới đang mở của cụm liên quan làm mới ≤ 3 giây: ô hết giá → "Nghỉ"; sân ngừng biến mất khỏi lưới; cụm ngừng → thông báo lỗi lưới hiện có. Ở trang đặt sân báo giá / xem trước tải lại; giờ đang chọn không còn hợp lệ vì lý do này → bỏ chọn, báo theo mẫu BR-07, ví dụ "Khung giờ 18:00 – 19:30 không còn nhận đặt. Vui lòng chọn giờ khác". Bảng giá chữ và thông tin cụm trên trang công khai vẫn theo ISR 300 giây.
- **AC-04.3** (không có quyền / riêng tư) Given bất kỳ ai nghe kênh công khai Then dữ liệu nhận được chỉ có những gì BR-04 cho phép; kênh công khai không nhận sự kiện chat, kênh chat không nhận dữ liệu của người khác.
- **AC-04.4** (dữ liệu sai) Nghe kênh của cụm không tồn tại / ngừng → lỗi 404 như API lưới; tham số sai → 400; không mở luồng.

## 2. Quy tắc nghiệp vụ

| Mã | Quy tắc |
| --- | --- |
| BR-01 | **Chỉ hiển thị.** Không giữ chỗ, không đổi quy trình đặt, huỷ. Transaction + `FOR UPDATE` và 409 `BOOKING_CONFLICT` giữ nguyên; test đặt trùng song song phải vẫn đạt. Lưới lệch (cập nhật trễ / mất) không được dẫn tới đơn trùng. |
| BR-02 | Phát **sau commit**, ngoài transaction. Giao dịch lỗi / rollback không phát. Phát lỗi không làm hỏng việc đặt / huỷ, không ném lỗi, không làm chậm phản hồi (quy tắc ADR-0017). Yêu cầu không làm đổi gì (huỷ lặp, `count` = 0, `ALREADY_BOOKED`) không phát. Ngoại lệ: Quản lý lưu cấu hình với giá trị y cũ vẫn phát (vô hại). |
| BR-03 | **Thay đổi phát cập nhật:** đặt một lần; đặt chuỗi; khách huỷ đơn; khách huỷ buổi của chuỗi; Quản lý huỷ hộ đơn / chuỗi; ngừng khách kèm huỷ đơn; và nhóm cấu hình AC-04.2 (Q3). **Không phát:** tạo cụm, tạo môn, đổi tên môn; check-in (vẫn giữ chỗ), đổi ghi chú / công việc / người dùng, ô "Đã qua" theo thời gian (tự đúng ở lần làm mới). **Seed / cron mỗi giờ** chạy ở tiến trình khác nên không phát được: chênh lệch tự hết ở lần làm mới khi xoay luồng (≤ ~105 giây tính cả trễ nối lại, BR-06). |
| BR-04 | **Riêng tư.** Sự kiện công khai chỉ báo "lưới của cụm X, (các) ngày D đã đổi" hoặc "cụm X đã đổi cấu hình"; **không** có người đặt, mã đơn / mã chuỗi, giá, lý do huỷ, đặt hay huỷ, một lần hay định kỳ, sân con, khung giờ. Chỉ gồm ngày trong 14 ngày của lưới: buổi của chuỗi ngoài khoảng này không được nhắc tới (tránh lộ lịch dài hạn; xem trước chuỗi vốn cần đăng nhập). Trạng thái ô lấy qua API lưới công khai hiện có (BR-10 `venue-browse`). Không log IP kèm cụm đang xem ngoài log truy cập hiện có. |
| BR-05 | **Độ trễ và tải:** ≤ 3 giây từ lúc API trả kết quả đặt / huỷ tới lúc ô đổi trên màn hình, **chỉ cho thay đổi đầu trong cửa sổ 10 giây** (mạng bình thường, qua Vercel; đã đo SSE ~0,8 giây, API lưới phải đọc mới, không cache). Nhiều thay đổi dồn dập: gộp, mỗi tab tải lưới tối đa **1 lần / 10 giây** (thay đổi đầu phản ứng ngay, thay đổi cuối không bị bỏ; các thay đổi sau trễ tới ~13 giây). Lệch ngẫu nhiên 0–1 giây giữa các tab để không dồn cùng lúc. Tối đa **110 request / 15 phút / tab** (90 lưới do cập nhật + 10 lưới sau xoay + 10 luồng; rảnh: 20). 3 tab dồn dập chung IP đã vượt trần chung 300, nên API lưới có **bộ đếm IP riêng 1500 / 15 phút**, mở luồng có bộ đếm riêng 60 / phút / IP; cả hai không tính vào mức chung nên không chặn đặt sân. **API lưới** trả 429 khi luồng đang mở: giữ lưới cũ, không báo lỗi, luồng vẫn mở; mọi lần làm mới tiếp theo (kể cả do sự kiện) không sớm hơn **60 giây** kể từ lần 429. **Luồng** bị 429: theo AC-03.2. |
| BR-06 | **Kết nối:** mở cho mọi người không cần đăng nhập, theo cụm (mọi ngày), sau khi lưới tải xong lần đầu và trang đã rảnh; đóng khi rời trang, vào màn thành công, tab ẩn > 60 giây. Mỗi lần nối (kể cả xoay 90 ± 10 giây) xong làm mới ngầm một lần; không cần gửi bù. Mở luồng không sinh truy vấn DB theo từng người nghe khi phát. |
| BR-07 | **Giờ đang chọn bị mất do cập nhật:** nếu khoảng đã chọn chạm ô không còn Trống thì bỏ giờ bắt đầu + thông báo + gợi ý; không tự đổi giờ, sân, thời lượng. Không áp khi đang gửi (AC-02.4) hoặc đang chờ "Thử lại" (AC-02.5). Mẫu câu: "Khung giờ {HH:mm – HH:mm} {lý do}. Vui lòng chọn giờ khác" (`role="alert"`). Lý do theo ô không Trống đầu tiên: "Đã đặt" → "vừa được đặt"; "Nghỉ" / sân ngừng → "không còn nhận đặt"; "Đã qua" → dùng riêng cả câu "Giờ này đã qua, vui lòng chọn giờ khác". Áp cho mọi lần làm mới ngầm (SSE, 60 giây, quay lại tab). Lần nạp đầu từ link có giờ không hợp lệ: chuẩn hoá như hiện nay, riêng ô "Đã đặt" thì hiện thông báo (AC-01.5). |
| BR-08 | **Trần luồng [Đã chốt Q1]:** kênh công khai tối đa **500 luồng / tiến trình** và **10 luồng / IP**; chat giữ phần còn lại (20 / IP và 80 % như ADR-0017, đếm riêng với kênh công khai) nên khách vãng lai không chiếm chỗ của chat. Mỗi tab tối đa 1 luồng lưới + 1 luồng chat; nhiều nơi trong một tab dùng chung. Vượt trần → 503 và áp AC-03.2. Hạn chế đã biết: nhiều người chung một IP (Wi-Fi trường) chung 10 luồng. Mở / đóng liên tục vẫn qua rate limit; nối lại do xoay luồng không được làm cạn hạn mức gọi API của người dùng bình thường. |
| BR-09 | **Giao diện:** 375px trước; thông báo AC-02.1 không che ô giờ và thanh xác nhận dưới đáy, vùng bấm ≥ 44px. Nền nhấn 2 giây đủ tương phản ở sáng và tối, tắt theo `prefers-reduced-motion`. Không tự cuộn, trừ cuộn tới khối gợi ý như hiện có. Làm mới ngầm không hiện vòng quay ở tiêu đề "Lịch sân". Dòng dưới lưới: "Lịch tự cập nhật. Cập nhật lúc HH:mm" / "Lịch tự làm mới mỗi phút. Cập nhật lúc HH:mm", không phải vùng live. Trang công khai chỉ đọc ô đang focus (Q5). |
| BR-10 | **SEO / hiệu năng:** `/venues/[slug]` giữ Server Component, ISR 300 giây, HTML / metadata / JSON-LD không đổi; real-time chỉ ở client và không cản tải ban đầu. Lighthouse `/venues/[slug]` Mobile ≥ 90 cả 4 hạng mục (Performance lần đo gần nhất 2026-11-30: **91**, biên mỏng), JS thêm vào trang công khai ≤ 3 KB gzip, không lỗi console khi mất kết nối ngoài lỗi mạng của trình duyệt. Khách chưa đăng nhập không nạp mã chat. |

**Ngoài phạm vi:** giữ chỗ tạm khi đang chọn (bước thanh toán), hiện "n người đang xem", real-time cho `/`, `/venues`, `/staff`, `/admin/calendar`, `/account/bookings`, âm thanh / push, báo khi một khung cụ thể trống lại, nhiều instance API (Redis), phát sự kiện từ seed / cron.

## 3. Sơ đồ luồng

```mermaid
flowchart TD
    A[Mở chi tiết cụm hoặc trang đặt sân, lưới tải xong] --> B{Mở được luồng công khai?}
    B -- Cụm không có / tham số sai --> B1[404 / 400, không mở luồng]
    B -- 503, 429, lỗi mạng --> F[Làm mới 60 giây + khi quay lại tab, vẫn thử nối lại]
    F -- Nối lại được --> C
    B -- Được --> C[Nghe cập nhật, làm mới ngầm một lần]
    C -- Đứt / xoay / tab hiện lại --> B
    P[Đặt / huỷ / Quản lý đổi cấu hình] --> Q{Commit và có thay đổi?}
    Q -- Không --> Q1[Không phát]
    Q -- Có --> R[Phát: cụm + ngày trong 14 ngày, không thông tin cá nhân]
    R --> D{Đúng ngày đang xem hoặc đổi cấu hình?}
    C --> D
    D -- Không --> C
    D -- Có --> E[Làm mới ngầm, gộp tối đa 1 lần / 10 giây]
    F --> E
    E -- Lỗi --> E1[Giữ lưới cũ, thử lại nhịp sau]
    E -- OK --> G[Ô đổi trạng thái, nhấn 2 giây]
    G --> H{Trang đặt sân và khoảng đã chọn không còn trống?}
    H -- Không --> C
    H -- Có --> I{Đang gửi đơn hoặc chờ Thử lại?}
    I -- Có --> J[Giữ lựa chọn, chờ kết quả máy chủ]
    I -- Không --> K[Bỏ giờ, báo vừa được đặt, gợi ý tối đa 3 giờ]
    K --> L[Khách chọn giờ khác và xác nhận]
    L --> M{Transaction: khoá sân, kiểm trùng}
    J --> M
    M -- Trống --> N[Tạo đơn, phát cập nhật]
    M -- Đơn của chính mình --> N1[ALREADY_BOOKED]
    M -- Trùng --> O[409 BOOKING_CONFLICT, báo + gợi ý một lần]
    N --> R
```

## 4. Câu hỏi mở (đã chốt hết 2026-12-04, theo đề xuất)

- [x] **Q1 – Trần luồng công khai:** hiện hub có 1000 luồng / tiến trình, 20 / IP, đều dành cho người đã đăng nhập. Đề xuất đếm riêng: công khai **500 / tiến trình, 10 / IP**; chat giữ nguyên trần (BR-08). Phương án khác: gộp lưới + chat vào một luồng mỗi tab – tiết kiệm kết nối nhưng trộn kênh công khai với kênh có phiên, phức tạp hơn. → **Chốt:** tách riêng, 500 / 10.
- [x] **Q2 – Giờ đang chọn bị mất một phần** (chọn 90 phút, chỉ 30 phút cuối bị đặt): đề xuất **bỏ chọn giờ, báo và gợi ý**, không tự rút xuống 60 phút (khách không bất ngờ vì giờ / giá đổi). Hiện code tự hạ thời lượng trong im lặng khi lưới đổi. → **Chốt:** bỏ chọn giờ, báo và gợi ý.
- [x] **Q3 – Thay đổi cấu hình của Quản lý** (giá, giờ mở cửa, ngừng sân / cụm / môn) có phát không? Đề xuất **có** (AC-04.2) vì chỉ thêm một lần phát sau commit; bỏ thì gọn hơn, lưới tự đúng sau ≤ ~105 giây nhờ xoay luồng. → **Chốt:** có, trừ tạo cụm, tạo môn, đổi tên môn.
- [x] **Q4 – Báo người dùng khi không có real-time:** đề xuất chỉ đổi dòng chữ nhỏ dưới lưới, không toast / cảnh báo (AC-03.2). → **Chốt:** chỉ dòng chữ, không thêm chấm trạng thái.
- [x] **Q5 – Trình đọc màn hình ở trang chi tiết cụm:** đề xuất chỉ đọc khi ô đang focus đổi (AC-01.7). Phương án khác: đọc gộp "Lịch sân vừa cập nhật" tối đa 1 lần / 60 giây – đầy đủ hơn nhưng dễ gây phiền. → **Chốt:** chỉ đọc ô đang focus.
- [x] **Q6 – Nội dung sự kiện:** đề xuất chỉ báo "cụm + ngày đã đổi" rồi tab tải lại lưới (BR-04): riêng tư nhất, một nguồn tính trạng thái ô; đổi lại mỗi thay đổi sinh một request cho mỗi tab đang xem. Phương án khác: gửi kèm sân con + khung giờ để web tự tô ô (ít request, nhưng phải tính trạng thái ở hai nơi). → **Chốt:** chỉ báo "cụm + ngày đã đổi" rồi tải lại.
