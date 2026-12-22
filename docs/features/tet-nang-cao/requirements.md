# Yêu cầu: Tết nâng cao (bổ sung 12 điểm trang trí Tết Đinh Mùi 2027)

- **Slug:** `tet-nang-cao` · **Branch:** `feature/tet-nang-cao` · **Trạng thái:** Đã duyệt (chủ dự án, 2026-12-22, theo đề xuất Q1–Q11 và TQ-1..8) · **Màn hình:** `/` (SearchForm), `/venues` (bộ lọc), `/venues/[slug]` (lưới giờ, bảng giá), `/booking/new` (Giờ bắt đầu, tiến trình, Chi phí, Thông tin liên hệ), thanh đầu trang và chân trang mọi trang, thanh bên `/admin/*`, đầu trang `/admin`, `/staff`, `/staff/inbox`, `/staff/tasks`, `/account/bookings`.
- **Nguồn:** chủ dự án đồng ý làm **cả 12 điểm** (A–L) mà Noel có nhưng Tết chưa có, chia **2 PR** trên một bộ tài liệu, duyệt một lần. Mỗi US ghi **[PR A]** (luồng đặt sân: F, G, H, I, D, C) hoặc **[PR B]** (khung chung, khu Nhân viên / Quản lý: A, B, E, J, K, L).
- **Duyệt hình trước khi code:** trang xem trước HTML ở `docs/features/tet-nang-cao/preview/` (designer làm song song). Chủ dự án duyệt trang này rồi mới code; phần nào tài liệu không tả thì làm theo trang xem trước (như tet-theme `preview-v3/`).
- **Kế thừa (không định nghĩa lại):** tet-theme BR-01, BR-03..BR-05, BR-07, BR-09..BR-15 (mùa theo âm lịch, phân mức, GSAP chỉ ở trang khách, bảng màu, phong cách hình v3, ngân sách); noel-nang-cao BR-05..BR-08, BR-10 (không đổi bố cục, ô giờ giữ nhận biết, chuyển động, QR, khu `/admin` `/staff`); seasonal-themes BR-01..BR-15. Mâu thuẫn thì tài liệu này thắng **chỉ** ở các điểm ghi trong BR-02.
- **Mức độ** dùng tên kỹ thuật: `TOGGLE` (Chỉ nút gạt), `SITE` (Cả trang), `SITE_FX` (Cả trang + hiệu ứng). "Trong mùa" = Tết đang hiện theo cấu hình (2027: 30/01 → 12/02) hoặc đang xem trước.

## 1. User story và tiêu chí chấp nhận

Điều kiện chung cho mọi AC (không nhắc lại): trang trí `aria-hidden`, `pointer-events: none`, không che chữ / giá / nút / vòng focus; CLS = 0; chữ, thứ tự, kích thước khối không đổi; màu trạng thái không đổi (BR-05); ngoài mùa, chế độ Tắt hoặc mức `TOGGLE` → giao diện **y như trước chức năng này** (BR-04). Mỗi điểm được kiểm 8 tổ hợp {375px, 1280px} × {`SITE`, `SITE_FX`} × {Sáng, Tối} (tet-theme BR-10), cộng `prefers-reduced-motion`.

### US-01: Ô giờ kiểu bao lì xì mà vẫn đọc đúng trạng thái [PR A] (điểm F)
**Là** Khách hàng, **tôi muốn** ô giờ trông như bao lì xì **để** việc chọn giờ dịp Tết vui hơn, nhưng vẫn nhận ra ngay ô nào trống, ô nào đã đặt.

- **AC-01.1** Given mức áp dụng (BR-03, Q3) When xem lưới giờ ở `/venues/[slug]` (4 trạng thái) và "Giờ bắt đầu" ở `/booking/new` (7 trạng thái) Then ô có nét bao lì xì theo trạng thái: **Trống** = bao đóng (nắp tam giác + nút tròn vàng); **Đã chọn** = bao mở nắp; **Cùng lượt** = bao đóng viền đậm; **Đã đặt** = bao đã niêm (nắp đóng, giữ biểu tượng ổ khoá); **Nghỉ**, **Đã qua**, **< 1 giờ** = không có nét bao (Q4).
- **AC-01.2** (giữ nhận biết, như noel-nang-cao BR-06) Mỗi ô **giữ nguyên** màu nền, viền, biểu tượng (dấu tích, ổ khoá, cấm, đồng hồ, đồng hồ cát), chữ trạng thái, cỡ chữ, kích thước ô và tên đọc cho trình đọc màn hình. Nét bao chỉ là lớp thêm (nắp, nút tròn, viền góc), **không tô nền đỏ** lên ô (BR-06). Kiểm: ảnh chụp lưới khi **ẩn hết nét bao** và khi **chuyển sang thang xám** vẫn phân biệt được đủ trạng thái bằng chữ + biểu tượng.
- **AC-01.3** (tương phản) Hộp bao của nắp / nút tròn **không giao** hộp bao của chữ trạng thái và biểu tượng; axe không báo `color-contrast` trên lưới; vòng focus ô Trống / Đã chọn nhìn thấy đủ; ô đổi trạng thái realtime vẫn thấy rõ: viền (outline) + bóng của ô đã chọn / ô vừa đổi giữ nguyên, không bị hình Tết cắt hay che; chữ trạng thái giữ mức AA như hiện nay. Không thêm ngưỡng tương phản riêng.
- **AC-01.4** (chuyển động) Given `SITE_FX`, không giảm chuyển động When chọn một ô Then nắp bao mở trong ≤ **0,3 s**. Given giảm chuyển động Then đổi sang "bao mở" tức thì.
- **AC-01.5** (375px) Lưới vừa 375px như hiện tại: không thanh cuộn ngang mới, **không tăng chiều cao ô**; nét bao thu nhỏ theo ô, không chìa ra ngoài ô.
- **AC-01.6** Chú giải cạnh lưới dùng cùng nét bao với ô. Lưới chuyển giờ của Quản lý (`/admin/bookings`) và lịch tổng **không** đổi.

### US-02: Trang đặt sân có bảng giá, tiến trình và thẻ mang không khí Tết [PR A] (điểm G, H, I)
**Là** Khách hàng, **tôi muốn** bảng giá, thanh tiến trình, thẻ Chi phí và Thông tin liên hệ được trang trí Tết **để** cả hành trình đặt sân liền mạch không khí năm mới.

- **AC-02.1** (G – bảng giá, `/venues/[slug]`) Given mức `SITE` trở lên Then bảng giá có **viền hoa văn** đỏ / vàng (mây cuộn hoặc ô thoi, theo trang xem trước) và nhãn "Cao điểm" kiểu **câu đối** (nền giấy đỏ, chữ vàng hoặc trắng ngà, đầu / cuối nhãn có nét cuộn giấy). Nhãn là **chữ thật**, đọc được bằng trình đọc màn hình, đạt AA (4,5:1); nhãn "Giá tốt" không đổi. Giá, định dạng `120.000 ₫/giờ`, thứ tự khung giờ, căn cột không đổi. 375px: viền nằm trong mép thẻ, không cuộn ngang; nhãn không xuống dòng thêm.
- **AC-02.2** (H – tiến trình, `/booking/new`) Given mức `SITE` trở lên Then thanh tiến trình thành **chuỗi đèn lồng** (Q1): bước xong = đèn lồng đỏ **sáng**, bước hiện tại = đèn sáng + quầng vàng nhẹ, bước sau = đèn **tắt** (viền, không tô); đèn màu đỏ theo trang xem trước đã duyệt (TQ-2). Trạng thái bước **không** chỉ nhận biết bằng màu: bước xong có dấu tích, bước hiện tại chữ đậm + `aria-current="step"`, như hiện nay. Số thứ tự, chữ "Chọn giờ / Xác nhận / Xong", dấu tích của bước xong, `nav aria-label="Tiến trình đặt sân"`, `aria-current="step"` giữ nguyên; đèn `aria-hidden`.
- **AC-02.3** (H – chuyển động) Given `SITE_FX`, không giảm chuyển động When vào một bước Then quầng sáng của đèn hiện tại sáng / mờ nhẹ ≤ **1 lần / giây**, tối đa **5 s** rồi sáng tĩnh (BR-07, Q6). Given `SITE` hoặc giảm chuyển động Then quầng sáng **tĩnh** ngay từ đầu.
- **AC-02.4** (H – 375px) Ba đèn vừa một hàng như hiện tại, không cuộn ngang, chiều cao thanh không đổi; quả đèn không che số / chữ bước.
- **AC-02.5** (I – Chi phí, Thông tin liên hệ) Given mức `SITE` trở lên Then hai thẻ có minh hoạ nhỏ ở khoảng trống: thẻ **Chi phí** – bánh chưng + bao lì xì; thẻ **Thông tin liên hệ** – cành mai. Minh hoạ **không che** giá từng khung, tổng tiền, nút sửa / xác nhận, gợi ý thiếu số điện thoại, thông báo lỗi; thẻ không đổi kích thước. Minh hoạ tĩnh ở mọi mức (không chuyển động).
- **AC-02.6** (I – 375px) Khoảng trống không đủ cho minh hoạ mà không giao vùng chữ / nút thì **ẩn** minh hoạ (như noel-nang-cao AC-04.3); không cuộn ngang. Áp **cả hai** điều kiện: luôn ẩn ở bề rộng < 360 px; từ 360 px trở lên vẫn ẩn ở bất kỳ chỗ nào hộp minh hoạ giao hộp chữ / nút (đo hình học).

### US-03: Ô tìm sân và bộ lọc có viền Tết [PR A] (điểm C, D)
**Là** Khách hàng, **tôi muốn** ô tìm sân ở trang chủ và bộ lọc ở trang kết quả có nét trang trí Tết **để** cảm thấy không khí Tết từ bước tìm sân.

- **AC-03.1** (C – SearchForm `/`) Given mức `SITE` trở lên Then khung SearchForm có **viền hoa văn mây cuộn đỏ / vàng** (Sáng và Tối có màu phù hợp, theo trang xem trước). Ô nhập (môn, ngày, giờ), nhãn, nút "Tìm sân", thông báo lỗi kiểm tra dữ liệu **không** bị trang trí (tet-theme BR-06 "không trang trí ô nhập"); vòng focus từng ô nhìn thấy đủ.
- **AC-03.2** (C – 375px, chuyển động) Viền nằm trong mép khung, không cuộn ngang, chiều cao Hero không đổi. Viền tĩnh ở cả `SITE` và `SITE_FX`.
- **AC-03.3** (D – bộ lọc `/venues`) Given mức `SITE` trở lên, màn hình ≥ **1024 px** (khung lọc bên trái) Then khung lọc có **4 góc hoa văn** (góc mây cuộn vàng, cỡ ≤ **24 px**), không che nhãn, ô chọn, nút "Áp dụng" / "Xoá lọc". Hoa văn tĩnh.
- **AC-03.4** (D – 375px) Ở màn hình < 1024 px bộ lọc nằm trong ngăn kéo (Sheet): ngăn kéo **không** có hoa văn (Q8); nút mở bộ lọc không đổi.

### US-04: Khung chung (logo, dây đèn lồng, chân trang) đón Tết [PR B] (điểm A, B, E)
**Là** Khách hàng, **tôi muốn** logo, thanh điều hướng và chân trang có nét Tết **để** trang nào cũng thấy không khí năm mới.

- **AC-04.1** (A – logo) Given mức `SITE` trở lên Then góc trên logo có **một bông mai** nhỏ (Q2), cỡ ≈ **16–20 px**, giống vị trí mũ Santa của Noel; không che chữ "Đặt Sân", không đổi kích thước logo / thanh đầu trang; ở mọi nơi có logo (thanh đầu trang, trang đăng nhập…). 375px: vẫn hiện, không đẩy menu tài khoản, không cuộn ngang. Tĩnh ở mọi mức.
- **AC-04.2** (B – dây đèn lồng) Given mức `SITE` trở lên Then dưới thanh điều hướng có **dây đèn lồng nhỏ** (Q1) nằm ngay mép dưới header (cao ≤ **14 px** như dây đèn Noel), đèn sáng tĩnh. Dây không che thanh tiến trình chuyển trang (nav-progress), menu xổ xuống, thông báo (toast); vạch vàng dưới header của tet-theme vẫn giữ.
- **AC-04.3** (B – chuyển động) Given `SITE_FX`, không giảm chuyển động When tải trang Then đèn lồng đung đưa / sáng nhẹ **3 lần** (≤ 1 lần / giây) rồi đứng yên (tet-theme BR-09: đèn lồng chạy 3 lần). Given `SITE` hoặc giảm chuyển động Then **không** chuyển động. Không có nhấp nháy liên tục ở bất kỳ mức nào (khác Noel). Dây đèn **hiện ở mọi khu**, nhưng **chỉ đung đưa ở khu khách**; ở `/admin`, `/staff` dây luôn đứng yên ở mọi mức (TQ-3, đã duyệt).
- **AC-04.4** (B – 375px) Khoảng cách giữa đèn giãn theo bề rộng, không cuộn ngang, không đè chữ đầu trang của nội dung (`h1`) quá mức của dây đèn Noel hiện tại. Dây đèn lồng cao ≤ **14 px** (theo design); phần dây Tết đè lên `h1` (px) không lớn hơn phần dây Noel đè lên `h1` khi đo ở **cùng trang, cùng bề rộng** (TC-1716 đo cả hai rồi so).
- **AC-04.5** (E – chân trang) Given mức `SITE` trở lên Then mép trên chân trang có **dải hoa văn** (ô thoi / mây cuộn đỏ – vàng, cao ≤ **8 px**) và **một cành mai** ở góc phải chồi lên ≤ **36 px** (như cây thông Noel). Liên kết chính sách, thông tin liên hệ không bị che. Kích thước theo design: bề rộng ≥ 640 px chồi ≤ **36 px**; < 640 px thu nhỏ, chồi ≤ **20 px**; < 360 px **ẩn**. Không cuộn ngang. Tĩnh ở mọi mức.
- **AC-04.6** Thanh đầu trang và chân trang hiện ở **mọi khu** (kể cả `/admin`, `/staff`): A, B, E **hiện** ở mọi khu; riêng chuyển động đung đưa của B chỉ có ở khu khách, ở `/admin`, `/staff` dây đứng yên (xem AC-04.3, TQ-3); GSAP **không** được dùng cho các điểm này (CSS thuần, BR-07).

### US-05: Thanh bên và đầu trang khu làm việc có nét Tết nhỏ [PR B] (điểm J, K)
**Là** Quản lý / Nhân viên, **tôi muốn** mục đang chọn ở thanh bên và đầu trang có nét Tết nhỏ **để** có không khí Tết mà không vướng việc.

- **AC-05.1** (J – thanh bên `/admin/*`) Given mức `SITE` trở lên When mở bất kỳ trang `/admin/*` (≥ 1024 px, thanh bên hiện) Then **chỉ mục đang chọn** (`aria-current="page"`) có nền vàng mai nhạt + vạch trái vàng + **một bông mai nhỏ** (≤ **14 px**) ở mép phải mục. Chữ mục đạt AA trên nền mới; biểu tượng, chữ, vòng focus các mục không đổi; nền thanh bên không đổi.
- **AC-05.2** (J – thu gọn) Given thanh bên thu gọn (64 px) Then giữ nền + vạch trái, **ẩn bông mai** để không che biểu tượng. Menu Quản lý ở màn hình < 1024 px (ngăn kéo) **không** đổi (Q8).
- **AC-05.3** (K – đầu trang) Given mức `SITE` trở lên, màn hình ≥ **1024 px** When mở `/admin` (Tổng quan), `/staff` (Lịch sân hôm nay), `/staff/inbox`, `/staff/tasks` Then đầu trang có **một minh hoạ nhỏ** (cành mai + đèn lồng hoặc câu đối nhỏ, cao ≈ **32 px**) trong dải đệm phía trên tiêu đề, như Noel BR-10. < 1024 px → ẩn.
- **AC-05.4** (K – không vướng) **Không** có trang trí trong bảng lịch sân, Kanban, lịch tổng, bảng / danh sách dữ liệu, biểu đồ, khung camera; không đẩy nội dung xuống (CLS = 0); không chuyển động, không cánh hoa rơi, không tải GSAP ở `/admin`, `/staff` (tet-theme BR-09). `/staff/scan` giữ dải tiêu đề của tet-theme PR3, **không** thêm minh hoạ K.
- **AC-05.5** (quyền) Quyền truy cập không đổi: Khách hàng mở `/staff`, `/admin` vẫn bị chặn như hiện tại.

### US-06: Đầu trang "Đơn của tôi" có minh hoạ Tết [PR B] (điểm L)
**Là** Khách hàng, **tôi muốn** đầu trang Đơn của tôi có minh hoạ Tết **để** xem lại đơn cũng thấy không khí năm mới.

- **AC-06.1** Given mức `SITE` trở lên, màn hình ≥ **1024 px** When mở `/account/bookings` Then đầu trang có một minh hoạ nhỏ (bao lì xì + cành mai, cao ≈ **32 px**) trong dải đệm phía trên `h1`, không che tab "Sắp tới / Đã qua", không đổi chiều cao đầu trang. < 1024 px (kể cả 375px) → ẩn.
- **AC-06.2** Thẻ đơn, triện, hộp thoại "Mã check-in", trạng thái rỗng của tet-theme PR2 **giữ nguyên**; QR vẫn quét được (tet-theme BR-11) – chức năng này không chạm hộp thoại QR. Màn hình đang tải dùng triện "Xuân" như cũ.

### US-07: Quản lý bật / tắt toàn bộ ở một chỗ [PR A + PR B]
**Là** Quản lý, **tôi muốn** 12 điểm trang trí mới theo đúng mức độ và xem trước đã có **để** bật / tắt toàn bộ ở `/admin/settings`.

- **AC-07.1** Given ngoài mùa When bấm "Xem trước" Tết mức `SITE` hoặc `SITE_FX` ở `/admin/settings` Then thấy đúng các điểm của mức đó theo BR-03 trên mọi trang trong tab; điểm nào hiện ở trang nào theo bảng mục 4.1 "Màn hình bị ảnh hưởng" của [design.md](design.md).
- **AC-07.2** (lỗi / tắt) Given mức `TOGGLE`, chế độ Tắt hoặc ngoài mùa When mở bất kỳ trang nào Then không có điểm trang trí mới nào (kiểm bằng DOM như noel-nang-cao BR-04) và tab Network **không** có request tới hình mới của chức năng này.
- **AC-07.3** (Noel không đổi) Given Noel đang hiện Then mọi trang trí Noel hiện có vẫn đúng như cũ, test Noel hiện có vẫn pass; Tết và Noel không hiện cùng lúc (tet-theme BR-05).
- **AC-07.4** Câu mô tả mức ở `/admin/settings` cho Tết cập nhật theo Q9.

## 2. Quy tắc nghiệp vụ

| Mã | Quy tắc |
| --- | --- |
| BR-01 | **Kế thừa** tet-theme BR-01 và các quy tắc ở dòng "Kế thừa" phía trên: chỉ hiện trong mùa (2027: 00:00 30/01 → 23:59:59 12/02 giờ VN) hoặc xem trước; tối đa 1 chủ đề; trang trí `aria-hidden`, `pointer-events: none`; 375px trước, không cuộn ngang; AA (4,5:1 chữ, 3:1 thành phần giao diện) ở Sáng và Tối; CLS = 0; trang công khai vẫn tĩnh / ISR; mỗi trang đúng một `h1`. |
| BR-02 | **Điểm thay đổi so với tet-theme** (tài liệu này thắng): (1) danh sách vị trí "đủ, không thêm" của tet-theme BR-06 được **mở rộng** thêm 12 điểm A–L; (2) tet-theme AC-03.7 (các vị trí chỉ Noel có thì Tết không hiện gì) **bỏ** cho: logo, dưới thanh điều hướng, SearchForm, bộ lọc, bảng giá, ô giờ, tiến trình, thẻ Chi phí / Liên hệ, chân trang, thanh bên `/admin`, đầu trang `/admin` `/staff` `/account/bookings`; (3) "không trang trí trang làm việc `/admin`, `/staff`" của tet-theme BR-06 có ngoại lệ **chỉ** ở mục đang chọn thanh bên (J) và minh hoạ đầu trang ≥ 1024 px (K), như noel-nang-cao BR-10; (4) dây đèn lồng dưới thanh điều hướng được phép (tet.css hiện ghi "không dây đèn") nhưng **không nhấp nháy liên tục**. Trang trí Noel không đổi. |
| BR-03 | **Phân mức:** `TOGGLE` = không điểm nào của chức năng này. `SITE` = mọi hình **tĩnh**: A bông mai logo, B dây đèn lồng sáng tĩnh, C viền SearchForm, D góc bộ lọc, E dải + cành mai chân trang, G viền + nhãn câu đối bảng giá, H chuỗi đèn lồng tiến trình (quầng tĩnh), I minh hoạ Chi phí / Liên hệ, J mục đang chọn thanh bên, K và L minh hoạ đầu trang. `SITE_FX` = `SITE` + ô giờ bao lì xì F (Q3) + chuyển động chạy rồi dừng: nắp bao mở ≤ 0,3 s (F), quầng đèn tiến trình ≤ 5 s (H), dây đèn lồng 3 lần (B). |
| BR-04 | **Ngoài mùa / Tắt / `TOGGLE`:** giao diện y hệt trước chức năng này; kiểm bằng DOM (không so ảnh pixel): không phần tử / móc trang trí nào của chức năng này đang hiện; **0** request tới hình mới. |
| BR-05 | **Không đổi màu mang nghĩa:** không đổi `--primary`, màu nút, liên kết, focus (vẫn xanh thương hiệu), màu trạng thái ô giờ (Trống xanh, Đã chọn xanh đậm, Đã đặt xám đậm + ổ khoá, Nghỉ sọc, Đã qua, < 1 giờ), nhãn trạng thái đơn, thông báo lỗi / thành công, cột Kanban, biểu đồ. Nhãn "Cao điểm" của bảng giá được đổi kiểu (G) như Noel đã làm, vẫn là chữ "Cao điểm", AA. |
| BR-06 | **Màu Tết:** chỉ dùng bảng tet-theme BR-13 – Đỏ son `#C8102E`, Đỏ thẫm `#8E0E1C`, Vàng kim `#F5C518`, Vàng nhũ `#C8962E`, Mực đen `#1A1210`, Trắng ngà `#FFF8EC` – và hoa văn (mây cuộn, ô thoi, cánh mai). Không thêm màu khác. Đỏ **không** tô nền ô giờ, nút, nhãn trạng thái (đỏ còn nghĩa lỗi); trong ô giờ đỏ / vàng chỉ dùng ở nét nhỏ (nắp, nút tròn, góc). Vàng kim không làm màu chữ trên nền sáng (tet-theme BR-12). |
| BR-07 | **Chuyển động:** chỉ CSS (transform / opacity), **không** GSAP cho 12 điểm này; nắp bao mở ≤ **0,3 s**; quầng đèn tiến trình sáng / mờ ≤ **1 lần / giây**, tối đa **5 s** rồi tĩnh; dây đèn lồng **3 lần** rồi đứng yên; không hình nào nhấp nháy quá 3 lần / giây (WCAG 2.3.1); vòng lặp dừng khi tab ẩn. `prefers-reduced-motion: reduce` → không chuyển động nào, hiện ngay trạng thái cuối. |
| BR-08 | **Minh hoạ đầu trang (K, L):** chỉ ở màn hình ≥ **1024 px**, cao ≈ **32 px** trong dải đệm phía trên tiêu đề (cùng quy tắc noel-nang-cao BR-10, TQ-9); < 1024 px ẩn. Minh hoạ trong thẻ (I) và chân trang (E) ẩn khi giao vùng chữ / nút. |
| BR-09 | **Hiệu năng:** hình mới chỉ tải khi Tết đang hiện / xem trước **và** đúng mức cần (hình chỉ của F không tải ở `SITE`; hình K / L không tải ở < 1024 px nếu làm được – Tech Lead quyết). Mỗi SVG mới ≤ **8 KB** gzip; tổng hình Tết trên một trang vẫn ≤ **80 KB** gzip (tet-theme BR-15); ưu tiên dùng lại hình có sẵn (`bong-mai`, `vien-mai`, `goc-may-cuon`, đèn lồng, bao lì xì) và vẽ hoa văn bằng CSS. JS Tết trong JS ban đầu không tăng quá ngân sách tet-theme BR-15 (≤ 5 KB trang công khai, ≤ 3 KB `/account/*`). Lighthouse `/` và `/venues/[slug]` ≥ **90** cả 4 hạng mục ở `SITE` và `SITE_FX`, Sáng và Tối, trung vị 3 lần đo trên production. |
| BR-10 | **Giới hạn CSS Tết:** `web/public/themes/tet.css` hiện ≈ **6,9 KB** gzip (đo 6.954 B) trên trần **7 KB** (7.168 B, test TC-1543 / TC-1544) – chỉ còn ≈ 0,2 KB. 12 điểm mới **không** được làm vỡ trần này mà không có quyết định của Tech Lead (tách file, nâng trần, hay chuyển luật về CSS theo trang – Q10). Danh sách slot cho phép / slot "chỉ Noel" trong test `tet-assets.test.ts` cập nhật theo BR-02. |
| BR-11 | **QR, ô nhập, lỗi:** chức năng này không chạm hộp thoại "Mã check-in", `/staff/scan` (QR quét được theo tet-theme BR-11); không trang trí ô nhập, nút Lưu / Xác nhận, thông báo lỗi, khung camera, khung xem ảnh phóng to. |
| BR-12 | **Nguồn hình:** vẽ theo phong cách v3 (tet-theme BR-13: phẳng, hai tông, không viền đen, bo mềm), nội dung nguyên bản; bản chính là trang xem trước `docs/features/tet-nang-cao/preview/`. Hình nào chưa có khi code xong thì điểm đó **không hiện** (không khung trống / hình vỡ) và ghi vào progress.md. |
| BR-13 | **Thứ tự và hạn:** PR A (F, G, H, I, D, C) trước, PR B (A, B, E, J, K, L) sau; cả hai merge trước **30/01/2027** (ngày đầu mùa Tết). Chưa xong điểm nào thì điểm đó để năm sau, không chặn PR còn lại. |

**Ngoài phạm vi:** trang trí Noel mới; đổi hộp thoại QR, `/staff/scan`, đầu trang hồ sơ `/account/<tab>`, Hero, lề hai bên, thẻ cụm sân đã có ở tet-theme; lưới giờ / bảng của Quản lý; ngăn kéo bộ lọc và menu Quản lý trên điện thoại; mức độ hay cấu hình mới; thay đổi API / database; âm thanh; bộ hình con giáp năm sau.

## 3. Sơ đồ luồng

```mermaid
flowchart TD
    A[Người xem mở trang] --> B{Tết đang hiện hoặc đang xem trước?}
    B -- Không / chế độ Tắt --> Z[Giao diện như cũ, 0 request hình mới]
    B -- Có --> C{Mức độ?}
    C -- TOGGLE --> Z
    C -- SITE --> D[Hình tĩnh: bông mai logo, dây đèn lồng tĩnh, viền SearchForm, góc bộ lọc, chân trang, bảng giá câu đối, tiến trình đèn lồng, minh hoạ Chi phí / Liên hệ]
    C -- SITE_FX --> E[Như SITE + ô giờ bao lì xì + chuyển động chạy rồi dừng]
    E --> D
    D --> F{Khu nào?}
    F -- /admin, /staff --> F1{Màn hình >= 1024 px?}
    F1 -- Có --> F2[Mục đang chọn thanh bên + minh hoạ đầu trang; không trong bảng / Kanban / lịch / camera]
    F1 -- Không --> F3[Chỉ logo, dây đèn, chân trang]
    F -- Khách --> G{Màn hình >= 1024 px?}
    G -- Có --> G1[Thêm góc bộ lọc /venues, minh hoạ đầu trang /account/bookings]
    G -- Không 375px --> G2[Ẩn minh hoạ không đủ chỗ; không cuộn ngang, ô giờ không cao thêm]
    E --> RM{prefers-reduced-motion?}
    RM -- Có --> RM1[Không chuyển động, hiện trạng thái cuối]
    RM -- Không --> H{Sự kiện?}
    H -- Chọn ô giờ Trống --> H1[Nắp bao mở <= 0,3 s; màu, chữ, biểu tượng trạng thái giữ nguyên]
    H -- Chọn ô Đã đặt / Nghỉ / Đã qua --> H2[Không chọn được như hiện tại, không hiệu ứng]
    H -- Vào bước đặt sân --> H3[Quầng đèn bước hiện tại sáng nhẹ <= 5 s rồi tĩnh]
    H -- Tải trang --> H4[Dây đèn lồng đung đưa 3 lần rồi đứng yên]
    H -- Đặt sân lỗi, vd 409 BOOKING_CONFLICT --> H5[Thông báo lỗi như cũ, không trang trí trên thông báo]
```

## 4. Câu hỏi mở

Mỗi câu có **đề xuất của BA**; chủ dự án đồng ý hoặc sửa. Tài liệu trên đã viết theo đề xuất.

- [ ] **Q1 – Đèn lồng hay dây pháo cho B (dưới thanh điều hướng) và H (tiến trình)?** Đề xuất: **đèn lồng** cho cả hai. Lý do: đèn lồng có trạng thái "sáng / tắt" tự nhiên cho tiến trình; đã có hình đèn lồng trong tet-theme (nút gạt Tối, lề hai bên) nên đồng bộ và dùng lại được; dây pháo gợi tiếng nổ / đỏ dày đặc, dễ lẫn màu lỗi ở dải mỏng 14 px.
- [ ] **Q2 – Logo gắn bông mai hay đèn lồng nhỏ?** Đề xuất: **bông mai** (dùng lại `bong-mai.v1.svg`, 285 B gzip, gần như không tốn ngân sách); đèn lồng đã có ngay dưới header (B), gắn thêm ở logo sẽ lặp.
- [ ] **Q3 – Ô giờ bao lì xì (F) ở `SITE` hay chỉ `SITE_FX`?** Đề xuất: **chỉ `SITE_FX`**, giống Noel (noel-nang-cao Q4): lưới giờ là chỗ khách ra quyết định, mức `SITE` giữ ô như hiện tại cho chắc chắn dễ đọc.
- [ ] **Q4 – Nét bao cho "Nghỉ", "Đã qua", "< 1 giờ"?** Đề xuất: **không có nét bao** (như Noel Q5), để các ô không chọn được trông "trơn" và khác hẳn ô chọn được.
- [ ] **Q5 – Nhãn "Cao điểm" kiểu câu đối (G):** nền đỏ son chữ vàng có thể bị hiểu là "cảnh báo / lỗi"? Đề xuất: nền **Đỏ thẫm `#8E0E1C`** chữ **Trắng ngà `#FFF8EC`** (tương phản cao, BA ước lượng ≈ 8,9:1), viền vàng nhũ; Tech Lead kiểm số AA ở Sáng và Tối.
- [ ] **Q6 – Quầng đèn lồng có chuyển động không?** Đề xuất: **có, chỉ `SITE_FX`**: bước hiện tại sáng / mờ nhẹ ≤ 1 lần / giây, tối đa 5 s rồi tĩnh (như bóng đèn Noel, WCAG 2.2.2); dây đèn dưới header đung đưa 3 lần rồi dừng; `SITE` và giảm chuyển động hoàn toàn tĩnh. Không có nhấp nháy vô hạn như dây đèn Noel.
- [ ] **Q7 – Minh hoạ đầu trang K / L dùng hình gì?** Đề xuất: một hình chung "cành mai + đèn lồng" cho `/admin`, `/staff`, `/staff/inbox`, `/staff/tasks`; `/account/bookings` dùng "bao lì xì + cành mai" để khác khu làm việc. Mỗi hình ≤ 8 KB gzip.
- [ ] **Q8 – Ngăn kéo bộ lọc (`/venues` < 1024 px) và menu Quản lý trên điện thoại có trang trí không?** Đề xuất: **không** – ngăn kéo là vùng thao tác, giữ gọn ở 375px; D và J chỉ ở ≥ 1024 px.
- [ ] **Q9 – Câu mô tả mức ở `/admin/settings` cho Tết?** Đề xuất: `SITE` thêm "…, đèn lồng dưới thanh điều hướng, bảng giá câu đối, tiến trình đèn lồng ở trang đặt sân"; `SITE_FX` thêm "…, ô giờ kiểu bao lì xì mở nắp khi chọn". Chủ dự án duyệt chữ cuối cùng.
- [ ] **Q10 – Trần 7 KB gzip của `tet.css` (còn ≈ 0,2 KB):** để Tech Lead chọn: (a) tách luật của 12 điểm sang file CSS riêng tải cùng điều kiện (vd theo khu / trang), (b) nâng trần có lý do, hoặc (c) chuyển luật về CSS của từng trang như `home-tet.css`, `tet-li-xi.css` đã làm. BA đề xuất **(a) hoặc (c)**, giữ trần 7 KB cho file chung để trang không dùng điểm nào không phải tải thêm; ghi quyết định vào design.md / ADR.
- [ ] **Q11 – Duyệt hình:** trang xem trước `preview/` là bản chính của hình (như tet-theme `preview-v3/`)? Đề xuất: **có**; chủ dự án duyệt trang này cùng lúc với requirements + design, sau đó mới code.
