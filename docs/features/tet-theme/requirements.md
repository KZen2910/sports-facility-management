# Yêu cầu: Giao diện Tết (Tết Đinh Mùi 2027, năm con Dê)

- **Slug:** `tet-theme` · **Branch:** `feature/tet-theme` · **Trạng thái:** Đã duyệt (chủ dự án, 2026-12-18; Q1–Q17, TQ-A..TQ-D và TQ-1..TQ-8 theo đề xuất; câu đối "Vợt vung đón lộc / Bóng lăn gọi xuân"; bảng màu Sáng dùng Vàng mai đậm #8A6500, Hồng đào đậm #B03A55 cho chữ / nét – TQ-5) · **Màn hình:** `/admin/settings` (mục "Chủ đề theo mùa"); nút gạt Sáng / Tối mọi trang; `/` (Hero, thẻ cụm sân), `/venues` (thẻ, trạng thái rỗng), `/venues/[slug]` (ảnh bìa), `/booking/new` (màn hình thành công), `/account/bookings` (thẻ đơn, hộp thoại "Mã check-in", trạng thái rỗng), trang 404, màn hình đang tải, Rái Cá; `/staff/scan`; đầu trang hồ sơ `/account/<tab>` của cả 3 vai trò.
- **Nguồn:** chủ dự án chốt phạm vi 2026-12-18: chia **3 PR** trên cùng một bộ tài liệu, duyệt một lần; khoảng ngày theo âm lịch bằng **bảng ngày Tết có sẵn trong code** (cách b); định hướng hình ảnh theo skill frontend-design (BR-12..BR-14).
- **Kế thừa (không định nghĩa lại):** seasonal-themes BR-01..BR-15 (chế độ, 3 mức, xem trước, quyền, API công khai, không nháy, ưu tiên khi trùng, AC-04.1 hướng dẫn thêm chủ đề 3 bước); noel-nang-cao BR-03..BR-09 (phân mức, không đổi bố cục, chuyển động, QR quét được, hiệu năng); ui-polish-2 US-04/05, BR-06..BR-09 (màn quét mã: màu kết quả, rung, âm, đọc một lần); account-tabs US-04/05, BR-06 (đầu trang hồ sơ, ảnh bìa ADMIN / STAFF); venue-lightbox AC-05.2 (khung xem ảnh không trang trí). Mâu thuẫn thì tài liệu này thắng **chỉ** ở các điểm ghi rõ trong BR-02.
- **Mức độ** dùng tên kỹ thuật: `TOGGLE` (Chỉ nút gạt), `SITE` (Cả trang), `SITE_FX` (Cả trang + hiệu ứng). "Trong mùa" = Tết đang hiện theo cấu hình hoặc đang xem trước.
- **Chia PR:** mỗi US ghi **[PR1]**, **[PR2]** hoặc **[PR3]**. PR1 – Nền Tết; PR2 – Trang công khai + vé + bộ Dê Đinh Mùi; PR3 – Khu riêng tư (`/staff/scan`, hồ sơ).

## 1. User story và tiêu chí chấp nhận

Điều kiện chung (không nhắc lại ở từng AC): ngoài mùa / chế độ Tắt / mức `TOGGLE` → không có phần trang trí nào của chức năng này ngoài nút gạt (`TOGGLE`), kiểm bằng DOM như noel-nang-cao BR-04, tab Network không có request tới hình / CSS / script Tết. Mọi trang trí `aria-hidden`, `pointer-events: none`, không che chữ / nút / giá / tên, CLS = 0, 375px không cuộn ngang.

### US-01: Quản lý cấu hình chủ đề Tết theo âm lịch [PR1]
**Là** Quản lý, **tôi muốn** thấy chủ đề "Tết" trong `/admin/settings` với khoảng ngày tự tính theo âm lịch **để** web tự mặc "áo Tết" đúng dịp mỗi năm mà không phải tra lịch.

- **AC-01.1** Given đã đăng nhập Quản lý When mở `/admin/settings` Then thấy thêm chủ đề "Tết" cạnh "Noel", có chế độ (Tự động theo lịch / Luôn bật / Tắt), 3 mức độ, người và thời điểm sửa gần nhất như Noel; thay cho 2 ô ngày `dd/MM` là dòng chỉ đọc "Theo âm lịch: 23 tháng Chạp → mùng 7 tháng Giêng · Tết Đinh Mùi: 30/01/2027 → 12/02/2027" (ngày dương lấy từ bảng ngày Tết – BR-03) **[Q1, Q2]**.
- **AC-01.2** Given Tết "Tự động" When xem dòng trạng thái vào 18/12/2026 Then "Chưa tới mùa, bắt đầu 30/01/2027"; vào 05/02/2027 Then "Đang hiện từ 30/01/2027 đến 12/02/2027"; chế độ Tắt Then "Đang tắt".
- **AC-01.3** Given đổi mức độ Tết sang "Cả trang" và bấm "Lưu" Then báo "Đã lưu cấu hình chủ đề. Người xem khác thấy thay đổi trong khoảng 5 phút" như Noel; câu mô tả dưới từng mức là câu riêng của Tết (BR-08) **[Q14]**.
- **AC-01.4** (năm không có trong bảng) Given hôm nay sau mùng 7 Tết của năm cuối cùng trong bảng (vd 2036) When mở `/admin/settings` Then dòng trạng thái báo "Chưa có ngày Tết các năm sau trong hệ thống – Tết sẽ không tự hiện. Cần cập nhật bảng ngày Tết"; chế độ "Tự động" coi như ngoài mùa; "Luôn bật" và "Xem trước" vẫn hiện lớp Tết chung (BR-04) **[Q3]**.
- **AC-01.5** (trùng Noel) Given Quản lý kéo ngày kết thúc Noel tới 31/01 When lưu Then cảnh báo "Noel và Tết trùng ngày 30/01–31/01/2027, chỉ Tết được hiện" (vẫn cho lưu) theo thứ tự ưu tiên BR-05 **[Q4]**.
- **AC-01.6** (dữ liệu sai / không có quyền) Gửi ngày bắt đầu / kết thúc cho Tết qua API → không làm thay đổi khoảng âm lịch (cách xử lý cụ thể: TQ-A); chế độ / mức độ ngoài danh sách → lỗi dưới trường, không lưu. Khách hàng / Nhân viên mở trang hoặc gọi API sửa → 403 "Bạn không có quyền thực hiện thao tác này"; Quản lý demo lưu → 403 `DEMO_ACCOUNT_READONLY`; hai Quản lý cùng sửa → `SEASONAL_THEME_CHANGED` (giữ nguyên seasonal-themes).
- **AC-01.7** (xem trước) Given đang là tháng 12/2026 (ngoài mùa Tết, trong mùa Noel) When bấm "Xem trước" Tết mức `SITE_FX` Then tab của tôi hiện Tết (không phải Noel) với bộ Dê Đinh Mùi (BR-04), thanh "Đang xem trước chủ đề Tết · Tắt xem trước" hiện ở mọi trang; người khác vẫn thấy Noel.

### US-02: Khách thấy nền Tết đúng dịp, không nháy [PR1]
**Là** Khách hàng (kể cả chưa đăng nhập), **tôi muốn** web đổi sang màu Tết và nút gạt Sáng / Tối có cành mai / đèn lồng đúng dịp Tết **để** cảm nhận không khí năm mới ngay khi mở trang.

- **AC-02.1** (biên ngày, Tết 2027) Given Tết "Tự động", mùng 1 = 06/02/2027, 23 tháng Chạp = 30/01/2027 (TQ-B đối chiếu lịch) Then theo giờ VN: 29/01/2027 23:59 → chưa hiện; 30/01/2027 00:00 → hiện; 12/02/2027 23:59 (mùng 7) → hiện; 13/02/2027 00:00 → không hiện.
- **AC-02.2** (nút gạt, mức `TOGGLE` trở lên) Given trong mùa When xem nút gạt Sáng / Tối Then giao diện Sáng có cành mai, giao diện Tối có đèn lồng phát sáng vàng mai (tĩnh); kích thước, nhãn, `aria-label`, vùng bấm của nút gạt không đổi; không còn trang trí Noel trên nút.
- **AC-02.3** (màu, mức `SITE` trở lên) Then điểm nhấn nhỏ (gạch chân mục đang chọn trên thanh điều hướng, viền nhấn, biểu tượng) dùng Vàng mai / Hồng đào theo BR-12; `--primary`, nút chính, liên kết, vòng focus vẫn xanh Lá non `#0F6B3A`; màu trạng thái (lỗi, thành công, cảnh báo, nhãn đơn, ô giờ) và màu `h1` không đổi; mọi cặp chữ / nền ≥ 4,5:1 ở Sáng và Tối.
- **AC-02.4** (không nháy) Given giao diện đã lưu là Tối, trong mùa Tết When tải `/` Then `<html data-season="tet">` + mức độ + `class="dark"` có sẵn trước lần vẽ đầu (kiểm như seasonal-themes Q17); không có khung hình hiện bản thường / bản Noel rồi mới đổi sang Tết; trang công khai vẫn tĩnh / ISR.
- **AC-02.5** (API lỗi) API cấu hình lỗi / quá 3 giây / sai dạng → dùng mặc định trong code (Tết "Tự động", mức theo Q5) cùng bảng ngày Tết trong code; trang không báo lỗi gì cho khách.

### US-03: Trang công khai mang không khí Tết Đinh Mùi [PR2]
**Là** Khách hàng, **tôi muốn** trang chủ, danh sách và trang chi tiết cụm sân có dê con, cành mai, câu đối **để** thấy web "đón Tết" mà vẫn tìm và xem sân dễ như thường.

- **AC-03.1** (Hero) Given mức `SITE` trở lên When mở `/` Then Hero có cảnh dê con (dê Việt có râu, sừng cong – BR-13) cầm vợt đứng trên đồi cỏ cạnh cành mai; Sáng = cảnh ngày, Tối = cảnh đêm có đèn lồng phát sáng vàng mai. `h1`, mô tả, SearchForm giữ nguyên vị trí và chữ, chiều cao Hero không đổi, hình Hero không phải LCP; 375px dùng bản cắt gọn (dê + mai thu nhỏ ở góc, không đè chữ / ô nhập). Ở `SITE_FX` đổi Sáng ↔ Tối thì chuyển cảnh **0,6 s**; ở `SITE` / giảm chuyển động đổi tức thì. Năm không có bộ hình con giáp → Hero chỉ có cành mai + đèn lồng (BR-04) **[Q6]**.
- **AC-03.2** (thẻ cụm sân) Given mức `SITE` trở lên When xem thẻ ở `/` và `/venues` Then **chỉ** có cành mai nhỏ ở góc trên phải ảnh, nằm **trong** khung ảnh (không tràn, không cần khoảng trống thêm cho lưới), không câu đối; không che chip môn, nhãn "Còn … sân trống", tên, giá; vòng focus của thẻ nhìn thấy đủ.
- **AC-03.3** (ảnh bìa trang chi tiết) Given mức `SITE` trở lên When mở `/venues/[slug]` Then ảnh bìa (kể cả khi là minh hoạ SVG theo môn) có cành mai ở góc + cặp câu đối nhỏ dạng hai dải giấy điệp dọc sát mép trái / phải, chữ là hình SVG vẽ sẵn (BR-14) **[Q7]**; ảnh bìa vẫn là LCP; không che `h1`, breadcrumb, bộ ảnh nhỏ, biểu tượng phóng to; bấm lên vùng trang trí vẫn mở khung xem ảnh; vòng focus nút ảnh bìa vẽ đè lên trang trí.
- **AC-03.4** (khung xem ảnh) When mở khung xem ảnh phóng to Then **không** có mai, câu đối, cánh mai rơi hay lớp Tết nào trên khung (giữ venue-lightbox AC-05.2, BR-05).
- **AC-03.5** (trạng thái rỗng, 404, đang tải) Given mức `SITE` trở lên Then: `/venues` không có kết quả và `/account/bookings` chưa có đơn → dê con cầm bao lì xì rỗng phía trên chữ hướng dẫn (chữ và nút "Tìm sân" giữ nguyên); trang 404 → dê con ngơ ngác cầm vợt, chữ và link về trang chủ giữ nguyên; màn hình đang tải → skeleton giữ nguyên, chỉ thêm một bông mai nhỏ tĩnh **[Q8]**. Năm không có bộ con giáp → thay dê bằng bao lì xì / cành mai (lớp chung).
- **AC-03.6** (Rái Cá) Given mức `SITE` trở lên Then `OtterBadge` và `OtterFlat` mặc áo dài (màu Vàng mai, hoa văn mảnh) + khăn đóng ở cả 7 tư thế, kích thước nút nổi và khung chat không đổi, không che nút đóng / ô nhập chat; không có mũ / khăn / hộp quà Noel **[Q9]**. `OtterModel` 3D không đổi.
- **AC-03.7** Các vị trí trang trí Noel không có trong danh sách BR-06 (mũ logo, dây đèn dưới thanh điều hướng, viền kẹo gậy SearchForm, bảng giá, ô giờ, tiến trình, thẻ Chi phí / Liên hệ, minh hoạ `/admin`, `/staff`, mục đang chọn thanh bên `/admin`) **không** có bản Tết và không hiện gì khi Tết đang hiện.

### US-04: Đặt sân thành công đón lộc đầu năm [PR2]
**Là** Khách hàng, **tôi muốn** màn hình đặt sân thành công có dê con trao bao lì xì và cánh mai bay **để** khoảnh khắc đặt được sân dịp Tết thêm vui.

- **AC-04.1** Given mức `SITE_FX`, không giảm chuyển động When đặt sân thành công (một lần hoặc định kỳ, đơn mới) Then dê con trao bao lì xì (Son triện) trồi lên trong ≤ **1,2 s**; confetti cánh mai / cánh đào bắn **một lần** **3–4 s** rồi gỡ khỏi DOM; mã đơn, thông tin đơn, nút "Xem đơn" / "Đặt tiếp" đọc và bấm được ngay từ khung hình đầu; focus và thông báo cho trình đọc màn hình như hiện tại.
- **AC-04.2** (một lần) F5, quay lại màn hình thành công cùng tab, hoặc API trả `already` → không chạy lại, hiện ngay trạng thái cuối (khoá "đã chạy" chỉ ghi khi thật sự chạy – như noel-nang-cao AC-05.3).
- **AC-04.3** Given mức `SITE` hoặc giảm chuyển động Then hiện tĩnh dê con cầm bao lì xì, không confetti, không tải script hiệu ứng. Given đặt lỗi (vd 409 `BOOKING_CONFLICT`) Then không có dê / lì xì / confetti, thông báo lỗi như hiện tại. Năm không có bộ con giáp → chỉ bao lì xì + cánh mai.
- **AC-04.4** (cánh mai rơi) Given mức `SITE_FX` + giao diện Tối (đã quy đổi, `html.dark`) + khu khách + không giảm chuyển động Then cánh mai / đào rơi nhẹ toàn trang thay tuyết, tối đa **30** cánh (> 640px) / **15** cánh (≤ 640px); Sáng, `/admin`, `/staff`, `/account/*` → không có; đổi sang Sáng thì dừng ngay (công tắc theo WCAG 2.2.2); dừng khi tab ẩn; nằm dưới khung xem ảnh; click xuyên qua được **[Q10]**.

### US-05: Vé và mã QR check-in có dấu triện Xuân [PR2]
**Là** Khách hàng, **tôi muốn** thẻ đơn và mã QR check-in có góc hoa văn và dấu triện "XUÂN / ĐINH MÙI" **để** vé đi chơi đầu năm trông như thiếp Tết, mà nhân viên vẫn quét được ngay.

- **AC-05.1** Given mức `SITE` trở lên When mở hộp thoại "Mã check-in" ở `/account/bookings` Then khung quanh mã có góc hoa văn (Mực tàu / Vàng mai) và một dấu triện Son triện chữ "XUÂN / ĐINH MÙI" (hình SVG); toàn bộ hộp trắng chứa ảnh mã là **vùng cấm**: không hình nào chồng lên, kể cả bán trong suốt; ảnh mã ≥ **256** px, nền trắng kể cả Tối, quiet zone giữ hiện trạng (noel-nang-cao BR-08). Năm không có bộ con giáp → triện chỉ "XUÂN".
- **AC-05.2** (thẻ đơn) Given mức `SITE` trở lên When xem `/account/bookings` Then thẻ đơn có góc hoa văn + triện nhỏ nằm hẳn trong thẻ; nhãn trạng thái (màu + chữ), giá, giờ, nút Huỷ / Mã check-in giữ nguyên và không bị che; thẻ không đổi kích thước; vòng focus không bị cắt **[Q11]**.
- **AC-05.3** (quét được) QA: (a) tự động giải mã ảnh chụp hộp thoại ở 8 tổ hợp (BR-10) ra đúng mã check-in; (b) thủ công quét bằng `/staff/scan` trên điện thoại thật, Sáng và Tối, đều nhận đúng đơn. Không đạt → bỏ khung / triện, không sửa QR.

### US-06: Màn quét mã check-in có không khí Tết mà không vướng việc [PR3]
**Là** Nhân viên, **tôi muốn** màn quét mã có hoa văn Tết ở viền và lời chúc khi check-in thành công **để** đón khách đầu năm vui hơn, mà vẫn quét và đọc kết quả nhanh như thường.

- **AC-06.1** Given mức `SITE` trở lên When mở `/staff/scan` Then: góc hoa văn quanh khung camera nằm **ngoài** khung video (không chồng lên video kể cả bán trong suốt); dải hoa văn "Xuân Đinh Mùi" (chữ SVG) làm nền cho hàng tiêu đề hiện có, không thêm chiều cao, `h1` đạt 4,5:1 trên dải; dê con nhỏ (≤ **64** px) ở trạng thái chờ (chưa có kết quả quét), ngoài khung camera, ẩn khi có kết quả **[Q12]**. Khung camera giữ nguyên kích thước và vị trí; công tắc "Âm thanh" / "Rung", nút "Bật camera", ô nhập mã không bị che hay đẩy đi.
- **AC-06.2** (check-in thành công) Given bấm "Check-in" và API trả thành công Then hiệu ứng dấu tích xanh + chữ "Đã check-in" giữ nguyên (ui-polish-2 AC-04.1), **thêm** cánh mai cạnh dấu tích và câu "Chúc khách năm mới vui khoẻ" trong thẻ thành công; `SITE_FX` không giảm chuyển động → cánh mai bung ra một lần trong thẻ, hiệu ứng tổng ≤ **1,0 s**; `SITE` / giảm chuyển động → tĩnh. Thông báo cho trình đọc màn hình vẫn đúng một lần, nội dung như cũ (câu chúc `aria-hidden`); focus tới "Quét tiếp"; toast "Hoàn tác" không bị che.
- **AC-06.3** (giữ nguyên tín hiệu) Màu kết quả (xanh thành công, xanh dương "Mã hợp lệ", đỏ "Mã không hợp lệ", cam cảnh báo, xám "Mã đã dùng" / "Đơn đã huỷ"), biểu tượng, chữ, rung, tiếng **y như** ui-polish-2; không thêm nhạc. Thẻ lỗi / cảnh báo / "Mã hợp lệ" **không** có trang trí Tết. Hoàn tác thành công → không phát lại cánh mai.
- **AC-06.4** (không có quyền) Khách hàng mở `/staff/scan` → bị chặn như hiện tại; chức năng này không đổi quyền. Ngoài mùa / `TOGGLE` → màn hình y như trước.

### US-07: Trang hồ sơ đón Tết cho cả 3 vai trò [PR3]
**Là** Khách hàng / Nhân viên / Quản lý, **tôi muốn** đầu trang hồ sơ có cành mai, câu đối hoặc lời chúc năm mới **để** trang cá nhân cũng có không khí Tết, mà các phần bảo mật vẫn nghiêm túc, rõ ràng.

- **AC-07.1** (ảnh bìa, Nhân viên / Quản lý) Given mức `SITE` trở lên When mở `/account/<tab>` Then ảnh bìa (ảnh tải lên hoặc nền mặc định) có cành mai + cặp câu đối nhỏ ở mép (BR-14); không che avatar, nút "Đổi ảnh bìa" / "Xoá ảnh bìa", họ tên, email; ảnh không bị cắt thêm (vẫn 3:1).
- **AC-07.2** (Khách hàng) Khách không có ảnh bìa → dải tiêu đề nền mặc định có hoa văn + chữ SVG "Chúc mừng năm mới"; họ tên, email, avatar đọc rõ (≥ 4,5:1).
- **AC-07.3** (avatar, tab) Avatar trên trang hồ sơ có viền hoa mai bao **ngoài** vòng tròn (không che ảnh / chữ cái đầu, không đổi cỡ 96–128 px, không chồng nút đổi ảnh); avatar 32 px ở header **không** có viền. Tab đang chọn có thêm một điểm nhấn nhỏ (bông mai / vạch Vàng mai) **bên cạnh** chỉ báo hiện có; `aria-current="page"`, màu chữ, vòng focus giữ nguyên; 375px thanh tab vẫn cuộn ngang như cũ.
- **AC-07.4** (không trang trí) Ô nhập, nút Lưu, thông báo lỗi / thành công, toàn bộ nội dung tab Đổi mật khẩu và Phiên đăng nhập **không** có trang trí Tết (đầu trang dùng chung vẫn có) **[Q13]**. Trạng thái rỗng trong khu hồ sơ không thuộc các tab này → dê con (lớp chung: bao lì xì).
- **AC-07.5** (dùng chung) Phần khung trang trí hồ sơ và màn quét mã được làm dạng dùng chung cho mọi chủ đề (Noel / chủ đề sau chỉ cần thêm hình); trong phạm vi này chỉ có hình Tết, Noel ở các vị trí này giữ như hiện tại **[Q15]**.

## 2. Quy tắc nghiệp vụ

| Mã | Quy tắc |
| --- | --- |
| BR-01 | **Kế thừa** mọi quy tắc seasonal-themes và noel-nang-cao: chỉ hiện trong mùa hoặc xem trước; một thời điểm tối đa 1 chủ đề; không đổi `--primary`, màu trạng thái, màu `h1` / tiêu đề; trang trí `aria-hidden`, `pointer-events: none`; 375px trước; AA Sáng và Tối; CLS = 0; trang công khai tĩnh / ISR; không nháy (seasonal BR-07). |
| BR-02 | **Điểm khác so với seasonal-themes** (tài liệu này thắng): (1) Tết là chủ đề **theo âm lịch**: khoảng ngày tính từ bảng ngày Tết (BR-03), không phải `dd/MM` cố định lặp hằng năm; giới hạn 1–62 ngày (seasonal BR-03) không áp; (2) có thêm lớp "con giáp theo năm" (BR-04); (3) `/staff/scan` và đầu trang hồ sơ được trang trí (ngoại lệ của noel-nang-cao BR-10 và ui-polish-2 Q2 – chỉ cho Tết và chỉ ở vị trí BR-06); (4) cánh mai rơi thay tuyết với giới hạn số lượng riêng (BR-09). |
| BR-03 | **Bảng ngày Tết trong code:** **10** năm âm lịch 2027–2036 (Đinh Mùi, Mậu Thân, Kỷ Dậu, Canh Tuất, Tân Hợi, Nhâm Tý, Quý Sửu, Giáp Dần, Ất Mão, Bính Thìn), mỗi năm ghi ngày dương của **mùng 1 Tết**, ngày dương của **23 tháng Chạp** năm trước đó, tên năm can chi và con giáp; ngày theo **lịch Việt Nam (UTC+7)** – có năm khác lịch Trung Quốc, Tech Lead đối chiếu nguồn (TQ-B). Năm 2027: 23 tháng Chạp = **30/01/2027**, mùng 1 = **06/02/2027**. Khoảng hiện mặc định: **00:00 ngày 23 tháng Chạp → 23:59:59 mùng 7 tháng Giêng** giờ VN (2027: 30/01 → 12/02, 14 ngày) **[Q1]**. Quản lý không sửa khoảng này (chỉ chế độ + mức độ) **[Q2]**. Test tự động báo đỏ khi bảng còn dưới **2** năm phía trước. |
| BR-04 | **Hai lớp hình:** (a) **lớp Tết chung** dùng mọi năm: màu, cành mai, đèn lồng, câu đối, góc hoa văn, triện "XUÂN", bao lì xì, cánh mai rơi, Rái Cá áo dài, chữ "Chúc mừng năm mới"; (b) **lớp con giáp** theo năm: dê con (Hero, đặt sân thành công, trạng thái rỗng, 404, màn quét mã), triện "XUÂN / ĐINH MÙI", dải "Xuân Đinh Mùi". Hiện chỉ có bộ **2027 = Dê**. Năm chưa có bộ hình → chỉ lớp chung, chỗ của con giáp ẩn hoặc thay bằng hình chung (triện → "XUÂN"; dải quét mã → "Mừng Xuân"), không khung trống, không lỗi. **Năm dùng để chọn con giáp:** Tết sắp tới hoặc đang diễn ra = năm đầu tiên trong bảng có mùng 7 ≥ hôm nay (giờ VN); áp cả "Luôn bật" và xem trước (vd xem trước ngày 18/12/2026 → Đinh Mùi). Năm nằm ngoài bảng → không có con giáp **[Q3]**. |
| BR-05 | **Trùng Noel:** Noel mặc định 01/12 → 06/01 không trùng Tết (23 tháng Chạp sớm nhất vẫn sau 06/01); chỉ trùng khi Quản lý kéo dài Noel. Khi trùng cùng chế độ → **Tết thắng** (số ưu tiên nhỏ hơn Noel); "Luôn bật" vẫn thắng "Tự động" như seasonal BR-04 **[Q4]**. |
| BR-06 | **Vị trí trang trí Tết (đủ, không thêm):** PR1 – nút gạt (Sáng cành mai / Tối đèn lồng), điểm nhấn màu nhỏ; PR2 – Hero `/`, góc ảnh thẻ cụm sân (chỉ cành mai), ảnh bìa `/venues/[slug]` (mai + câu đối), màn hình đặt sân thành công, thẻ đơn + hộp thoại "Mã check-in", trạng thái rỗng `/venues` và `/account/bookings`, trang 404, màn hình đang tải, Rái Cá, cánh mai rơi; PR3 – `/staff/scan` (viền camera, dải tiêu đề, dê chờ, thẻ check-in thành công), đầu trang hồ sơ (ảnh bìa / dải tiêu đề, viền avatar, tab đang chọn), trạng thái rỗng khu hồ sơ. **Không** trang trí: khung xem ảnh phóng to, ô nhập, nút Lưu, thông báo lỗi, nội dung tab Đổi mật khẩu / Phiên đăng nhập, thẻ kết quả lỗi / cảnh báo ở quét mã, khung video camera, mọi trang làm việc `/admin` và `/staff` khác. |
| BR-07 | **Phân mức:** `TOGGLE` = chỉ nút gạt. `SITE` = nút gạt + màu nhấn + **mọi hình tĩnh** ở BR-06 (gồm dê trao lì xì tĩnh, cánh mai tĩnh ở check-in). `SITE_FX` = `SITE` + chuyển động một lần: chuyển cảnh Hero **0,6 s**; dê trao lì xì **≤ 1,2 s** + confetti cánh mai **3–4 s** (mỗi đơn một lần trong tab); cánh mai bung ở check-in thành công (nằm trong tổng **≤ 1,0 s** của ui-polish-2); cánh mai rơi (BR-09). `SITE_FX` **không** ghi đè màu nền `--background`, `--card`, `--turf` như Noel (giấy điệp không làm nền trang) **[Q14]**. |
| BR-08 | **Câu mô tả mức ở `/admin/settings` cho Tết** (đề xuất): `TOGGLE` "Chỉ trang trí nút Sáng / Tối: cành mai, đèn lồng"; `SITE` "Thêm màu Tết, dê con, cành mai, câu đối, dấu triện trên vé ở trang khách, màn quét mã và trang hồ sơ"; `SITE_FX` "Gồm Cả trang, thêm chuyển cảnh trang chủ, dê con trao lì xì và cánh mai khi đặt sân / check-in thành công, cánh mai rơi khi xem ở giao diện Tối (trang khách). Người bật giảm chuyển động sẽ không thấy chuyển động." **[Q14]** |
| BR-09 | **Chuyển động:** chỉ một khoảnh khắc chính mỗi luồng (đặt sân thành công; check-in thành công). Cánh mai rơi chỉ khi đủ 4 điều kiện: `SITE_FX` + Tối + khu khách (không `/admin`, `/staff`, `/account/*`) + không giảm chuyển động; tối đa **30** cánh (> 640px) / **15** (≤ 640px); dừng khi tab ẩn. Không nhấp nháy quá **3 lần / giây**; đèn lồng phát sáng tĩnh. `prefers-reduced-motion: reduce` → không chuyển động, hiện trạng thái cuối, không tải script hiệu ứng. Chỉ transform / opacity; không thư viện hoạt ảnh mới. Không nhạc / âm thanh Tết; rung và tiếng của `/staff/scan` giữ nguyên ui-polish-2 BR-07. |
| BR-10 | **Kiểm 8 tổ hợp** cho mọi màn hình có trang trí: khổ {375px, 1280px} × mức {`SITE`, `SITE_FX`} × {Sáng, Tối} (giống TC-552 Noel); thêm `TOGGLE`, ngoài mùa / Tắt (kiểm DOM + Network) và `prefers-reduced-motion`. Test Noel hiện có vẫn pass. |
| BR-11 | **QR quét được:** giữ noel-nang-cao BR-08 (không sửa module, ảnh ≥ 256 px, nền trắng, hộp trắng là vùng cấm); triện và hoa văn chỉ ở ngoài hộp trắng; đạt khi qua cả quét tự động 8 tổ hợp và quét tay (AC-05.3). |
| BR-12 | **Bảng màu Tết** (đặt tên, dùng đúng vai): Vàng mai `#F2B705` (điểm nhấn chính, đèn lồng phát sáng), Hồng đào `#E8899A` (phụ), Lá non = `#0F6B3A` màu thương hiệu (giữ nút, liên kết, focus), Mực tàu `#1F1A17` (nét vẽ, chữ câu đối), Giấy điệp `#F6EEDC` (**chỉ** vật liệu giấy: câu đối, vé, triện – không làm nền cả trang), Son triện `#B8322A` (**chỉ** dấu triện và bao lì xì – đỏ còn nghĩa lỗi / đã đặt). Vàng mai và Hồng đào **không** dùng làm màu chữ trên nền sáng (tương phản ≈ 1,9:1 và 2,4:1 – BA ước lượng); chữ trên nền Vàng mai dùng Mực tàu. Mọi cặp chữ / nền ≥ **4,5:1** (chữ lớn, thành phần giao diện ≥ 3:1) ở Sáng và Tối – Tech Lead kiểm số. Tối: giữ nền tối hiện có. |
| BR-13 | **Phong cách hình (chữ ký):** minh hoạ kiểu **tranh dân gian Đông Hồ** – mảng màu phẳng, nét mực đậm, nền giấy điệp ánh nhũ – nội dung **nguyên bản** của dự án (dê con chơi thể thao), không sao chép bức tranh có sẵn nào, không nhân vật / logo thương hiệu khác. Dê con là **dê Việt có râu, sừng cong**, không vẽ thành cừu (không lông xoăn). Dê và Rái Cá áo dài **vẽ trên Figma trước khi code PR2**. Mọi chỗ khác giữ yên, gọn. |
| BR-14 | **Chữ:** không thêm font (giữ Barlow Condensed + Be Vietnam Pro). Câu đối, chữ trong triện, "Chúc mừng năm mới", "Xuân Đinh Mùi" là **hình SVG vẽ sẵn**, `aria-hidden`; câu đối ngắn (4 chữ mỗi vế), gần thể thao, chọn từ phương án ở Q7. Câu chúc check-in "Chúc khách năm mới vui khoẻ" là chữ thật dùng font hiện có, `aria-hidden`. |
| BR-15 | **Hiệu năng (đề xuất, Tech Lead kiểm):** tài nguyên Tết chỉ tải khi Tết đang hiện / xem trước và đúng mức cần; mỗi SVG ≤ **8 KB** gzip sau SVGO; mỗi biến thể Hero (Sáng, Tối) ≤ **20 KB** gzip; tổng hình Tết tải trên một trang ≤ **40 KB** gzip; JS thêm ≤ **5 KB** gzip mỗi trang công khai và `/staff/scan`, ≤ **3 KB** ở `/account/*`; CSS nhỏ trong `globals.css` ≤ **2 KB** chưa nén (như seasonal BR-09a); bảng ngày Tết ≤ **1 KB**. Không thêm thư viện. Lighthouse `/` và `/venues/[slug]` ≥ **90** cả 4 hạng mục ở `SITE` và `SITE_FX`, Sáng và Tối, trung vị 3 lần đo trên production; ảnh bìa vẫn là LCP, hình Hero không là LCP. **[Q16]** |

**Ngoài phạm vi:** các trang làm việc admin / staff (Kanban, Thống kê, Lịch tổng, Đơn đặt sân, Bảng giá, Lịch sân hôm nay…), giá ngày Tết / lịch nghỉ Tết / mã lì xì, nhạc / âm thanh Tết, email Tết, Quản lý sửa khoảng ngày âm lịch hoặc bảng ngày Tết trên giao diện, bộ hình con giáp các năm sau 2027, Rái Cá 3D, trang trí Noel mới.

## 3. Sơ đồ luồng

```mermaid
flowchart TD
    A[Người xem mở trang] --> B{Đang xem trước?}
    B -- Có --> S[Chủ đề và mức theo xem trước]
    B -- Không --> C{Cấu hình hợp lệ từ API?}
    C -- Không --> C1[Dùng mặc định trong code + bảng ngày Tết]
    C -- Có --> D[Dùng cấu hình từ API]
    C1 --> E{Tết Luôn bật, hoặc Tự động và hôm nay giờ VN trong 23 Chạp - mùng 7 theo bảng?}
    D --> E
    E -- "Năm không có trong bảng / Tắt / ngoài khoảng" --> N{Noel đang hiện?}
    N -- Có --> N1[Giao diện Noel như cũ]
    N -- Không --> Z[Giao diện thường, 0 request tài nguyên Tết]
    E -- Có, trùng Noel thì Tết thắng --> S
    S --> Y{Năm Tết có bộ con giáp?}
    Y -- Có, 2027 Dê --> Y1[Lớp chung + lớp Dê Đinh Mùi]
    Y -- Không --> Y2[Chỉ lớp Tết chung, triện XUÂN]
    Y1 --> L{Mức độ?}
    Y2 --> L
    L -- TOGGLE --> L1[Chỉ nút gạt: Sáng cành mai, Tối đèn lồng]
    L -- SITE --> L2[Hình tĩnh theo BR-06]
    L -- SITE_FX --> L3[SITE + chuyển động một lần]
    L3 --> L2
    L2 --> P{Khu vực?}
    P -- "/staff/scan" --> P1{Vai trò Nhân viên / Quản lý?}
    P1 -- Không --> P2[Bị chặn như hiện tại]
    P1 -- Có --> P3{Kết quả check-in?}
    P3 -- "Lỗi / cảnh báo / Mã hợp lệ" --> P4[Màu, rung, tiếng như cũ, không trang trí Tết]
    P3 -- Thành công --> P5[Dấu tích xanh + cánh mai + câu chúc, đọc 1 lần]
    P -- "/account/*" --> H[Đầu trang: ảnh bìa hoặc dải Chúc mừng năm mới, viền avatar, tab đang chọn; tab bảo mật không trang trí]
    P -- Trang khách --> G{Sự kiện?}
    G -- Mở khung xem ảnh --> G1[Khung xem không trang trí]
    G -- Mở Mã check-in --> Q{Giải mã tự động + quét tay đúng mã?}
    Q -- Không --> Q1[Không đạt: bỏ khung và triện]
    Q -- Có --> Q2[Góc hoa văn + triện ngoài hộp trắng]
    G -- Gửi đặt sân --> K{Kết quả API?}
    K -- Lỗi, vd 409 BOOKING_CONFLICT --> K1[Lỗi như cũ, không dê, không confetti]
    K -- Thành công --> K2{SITE_FX, không giảm chuyển động, đơn mới chưa chạy trong tab?}
    K2 -- Có --> K3[Dê trao lì xì 1,2 s + confetti cánh mai 3-4 s]
    K2 -- Không --> K4[Hiện tĩnh trạng thái cuối]
```

## 4. Câu hỏi mở

Mỗi câu kèm đề xuất của BA; chủ dự án trả lời "đồng ý đề xuất" hoặc chọn phương án khác.

- [x] **Q1 – Khoảng hiện mặc định:** Đề xuất **23 tháng Chạp → mùng 7 tháng Giêng** (2027: 30/01 → 12/02, 14 ngày) – ngày ông Công ông Táo mở đầu không khí Tết, mùng 7 hạ nêu. Phương án khác: 15 tháng Chạp → rằm tháng Giêng (dài hơn ≈ 1 tháng, trùng lịch nghiệp vụ đầu năm lâu hơn). **Đã chốt 2026-12-18: theo đề xuất.**
- [x] **Q2 – Quản lý có chỉnh khoảng ngày Tết không:** Đề xuất **không** – chỉ chỉnh chế độ + mức độ; `/admin/settings` hiện dòng chỉ đọc "Theo âm lịch: 23 tháng Chạp → mùng 7 tháng Giêng · năm nay dd/MM/yyyy → dd/MM/yyyy". Phương án khác: cho chỉnh số ngày trước mùng 1 (1–30) và sau mùng 1 (0–15) (cần thêm cột và kiểm dữ liệu – xem TQ-A). **Đã chốt 2026-12-18: theo đề xuất.**
- [x] **Q3 – Năm không có trong bảng:** Đề xuất: "Tự động" coi như ngoài mùa (không hiện), "Luôn bật" / xem trước vẫn hiện lớp Tết chung không con giáp; `/admin/settings` báo cần cập nhật bảng; test tự động đỏ khi bảng còn dưới 2 năm phía trước. Phương án khác: tự ước lượng ngày Tết bằng thuật toán âm lịch (tốn công, dễ sai lệch lịch VN). **Đã chốt 2026-12-18: theo đề xuất.**
- [x] **Q4 – Trùng Noel:** Đề xuất **Tết thắng** khi cùng chế độ (Tết ưu tiên cao hơn Noel). Phương án khác: giữ Noel thắng như chủ đề có trước. **Đã chốt 2026-12-18: theo đề xuất.**
- [x] **Q5 – Mặc định khi chưa có cấu hình / API lỗi:** Đề xuất Tết "Tự động" mức **Chỉ nút gạt** (giống Noel, an toàn); Quản lý bật "Cả trang" / "Cả trang + hiệu ứng" trên `/admin/settings` trước 30/01/2027. Phương án khác: mặc định "Cả trang" để bản demo luôn thấy dê dù chưa ai cấu hình. **Đã chốt 2026-12-18: theo đề xuất.**
- [x] **Q6 – Pill trong Hero:** Đề xuất **có** pill nhỏ "Mừng Xuân Đinh Mùi" (lớp chung: "Mừng Xuân") ở chỗ pill "Mùa Giáng Sinh" của Noel, chữ thật đạt AA. Phương án khác: không pill, chỉ có hình. **Đã chốt 2026-12-18: theo đề xuất.**
- [x] **Q7 – Câu đối (chọn 1 cặp, dùng cho ảnh bìa trang chi tiết và hồ sơ):** (a) "Xuân sang sân mới / Tết đến vận hay" (chủ dự án gợi ý); (b) "Xuân về sân rộn / Tết đến người vui"; (c) "Vợt vung đón lộc / Bóng lăn gọi xuân". Đề xuất **(c)** – gắn thể thao rõ nhất, không phụ thuộc con giáp nên dùng được mọi năm. Hồ sơ có thể dùng cặp khác với trang chi tiết nếu chủ dự án muốn. **Đã chốt 2026-12-18: theo đề xuất.**
- [x] **Q8 – 404 và đang tải:** Đề xuất 404 có dê con ngơ ngác cầm vợt; màn hình đang tải giữ skeleton, chỉ thêm một bông mai nhỏ **tĩnh** (không xoay để không thành chuyển động lặp). Phương án khác: đang tải không trang trí gì. **Đã chốt 2026-12-18: theo đề xuất.**
- [x] **Q9 – Rái Cá áo dài:** Đề xuất áo dài Vàng mai + khăn đóng, **vẫn cầm quả bóng** (giữ chất thể thao, không dùng đỏ). Phương án khác: cầm bao lì xì thay quả bóng (giống cách Noel ôm quà). **Đã chốt 2026-12-18: theo đề xuất.**
- [x] **Q10 – Cánh mai rơi:** Đề xuất theo đúng cách tuyết Noel: chỉ `SITE_FX` + Tối + khu khách + không giảm chuyển động, tối đa 30 / 15 cánh (ít hơn tuyết 50 / 25 vì cánh to hơn); nút gạt sang Sáng là công tắc dừng. Phương án khác: rơi ở cả Sáng (khi đó cần nút dừng riêng để đạt WCAG 2.2.2). **Đã chốt 2026-12-18: theo đề xuất.**
- [x] **Q11 – Triện trên thẻ đơn:** Đề xuất có triện nhỏ + góc hoa văn trên thẻ đơn `/account/bookings`, ngoài khung QR trong hộp thoại. Phương án khác: chỉ hộp thoại "Mã check-in" có triện, thẻ đơn chỉ có góc hoa văn. **Đã chốt 2026-12-18: theo đề xuất.**
- [x] **Q12 – Vị trí dê con ở `/staff/scan`:** Đề xuất dê nhỏ ≤ 64 px cạnh khối nhập mã tay (ngoài khung camera), chỉ khi chưa có kết quả quét. Phương án khác: đặt trong khung camera khi camera **chưa bật** (chỗ trống lớn hơn, nhưng là "vùng camera" đã chốt giữ nguyên). **Đã chốt 2026-12-18: theo đề xuất.**
- [x] **Q13 – Tab "Bảo mật":** Hồ sơ hiện có các tab Thông tin cá nhân, Đổi mật khẩu, Phiên đăng nhập, Thông báo, Kết nối ứng dụng AI, Đơn đặt – không có tab tên "Bảo mật". Đề xuất hiểu "Bảo mật" là tab **Kết nối ứng dụng AI** (quản lý token) → không trang trí nội dung tab này; trạng thái rỗng có dê chỉ còn ở Đơn đặt (đã ở PR2). Đầu trang dùng chung (ảnh bìa, avatar, tab đang chọn) vẫn hiện ở mọi tab. Phương án khác: tab Kết nối ứng dụng AI được trang trí trạng thái rỗng "chưa có token". **Đã chốt 2026-12-18: theo đề xuất.**
- [x] **Q14 – Mức `SITE_FX` có đổi màu nền không và câu mô tả mức:** Đề xuất **không** ghi đè `--background`, `--card`, `--turf` (khác Noel) – `SITE_FX` chỉ thêm chuyển động; dùng câu mô tả ở BR-08. Phương án khác: `SITE_FX` thêm "màu Tết đậm" (vd `--turf` ngả vàng mai ở Hero) – cần kiểm tương phản thêm. **Đã chốt 2026-12-18: theo đề xuất.**
- [x] **Q15 – Khung trang trí dùng chung cho Noel:** Đề xuất làm khung dùng chung (hồ sơ + màn quét mã) nhưng **chưa** vẽ phần Noel; Noel mùa 2027 bổ sung hình sau (Noel 2026 sắp hết, 06/01). Phương án khác: làm phần Noel luôn trong PR3 (thêm ≈ 4–5 hình và test, nguy cơ trễ Tết). **Đã chốt 2026-12-18: theo đề xuất.**
- [x] **Q16 – Ngân sách dung lượng:** Đề xuất như BR-15 (SVG ≤ 8 KB, Hero ≤ 20 KB mỗi biến thể, tổng ≤ 40 KB / trang, JS ≤ 5 KB). Tech Lead kiểm lại với hình Figma thật. **Đã chốt 2026-12-18: theo đề xuất.**
- [x] **Q17 – Hạn từng PR (Tết bắt đầu hiện 30/01/2027):** Đề xuất PR1 xong trước **05/01/2027**, PR2 trước **20/01/2027**, PR3 trước **28/01/2027**; PR3 trễ thì phát hành Tết với PR1 + PR2, PR3 để năm sau. Chủ dự án chốt ngày. **Đã chốt 2026-12-18: theo đề xuất.**

**Câu hỏi cho Tech Lead (TQ):**

- [x] **TQ-A – Chủ đề theo âm lịch trong mô hình cấu hình hiện tại:** seasonal BR-03 / API hiện lưu `start`, `end` dạng `dd/MM` và kiểm 1–62 ngày. Với Tết: API nhận `start` / `end` thì bỏ qua hay trả 400? DB lưu gì cho hai cột này? Danh mục cần thêm loại khoảng ngày (cố định / âm lịch)? `/admin/settings` hiển thị dòng chỉ đọc thế nào? Hướng dẫn "thêm chủ đề 3 bước" (seasonal AC-04.1, TQ-4) cập nhật cho loại âm lịch. **Đã chốt 2026-12-18: theo đề xuất.**
- [x] **TQ-B – Nguồn ngày Tết:** chọn nguồn lịch Việt Nam (UTC+7) để điền bảng 2027–2036 (mùng 1 + 23 tháng Chạp), xác nhận 23 tháng Chạp Đinh Mùi = 30/01/2027; ghi nguồn trong comment bảng. **Đã chốt 2026-12-18: theo đề xuất.**
- [x] **TQ-C – Tương phản và ngân sách:** kiểm số mọi cặp màu BR-12 (đặc biệt `h1` trên dải "Xuân Đinh Mùi", chữ trên ảnh bìa có câu đối, Son triện trên Giấy điệp), xác nhận ngân sách BR-15 và cách tải lười để ảnh bìa vẫn là LCP. **Đã chốt 2026-12-18: theo đề xuất.**
- [x] **TQ-D – Dùng lại móc Noel:** Tết dùng lại móc `data-season-slot` / `data-season-part` hiện có (Hero, `venue-card`, `venue-cover`, `qr-frame`, `page-head`…) hay thêm móc mới cho `/staff/scan` và đầu trang hồ sơ; cách ẩn các móc Noel không có bản Tết (AC-03.7) mà không phá test Noel. **Đã chốt 2026-12-18: theo đề xuất.**
