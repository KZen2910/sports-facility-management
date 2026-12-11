# Yêu cầu: Noel nâng cao

- **Slug:** `noel-nang-cao` · **Trạng thái:** Đã duyệt (2026-12-12) – chủ dự án đồng ý toàn bộ Q1–Q12 và TQ-1..10 (design.md) theo đề xuất · **Màn hình:** `/` (Hero), `/venues`, `/venues/[slug]`, `/booking/new` (Giờ bắt đầu, tiến trình, Chi phí, Thông tin liên hệ, màn hình thành công), `/account`, `/account/bookings`, hộp thoại "Mã check-in", `/admin` (Tổng quan), `/staff`, `/staff/inbox`, `/staff/scan`, `/staff/tasks`
- **Kế thừa:** `docs/features/seasonal-themes/` (requirements BR-01..15, Q1–Q23; design.md mục 4.4–4.8; ADR-0025). Mọi quy tắc ở đó **giữ nguyên**, trừ các điểm ghi rõ ở BR-02. Mức độ dùng tên kỹ thuật: `TOGGLE` (Chỉ nút gạt), `SITE` (Cả trang), `SITE_FX` (Cả trang + hiệu ứng).
- **Nguồn hình:** SVG do Antigravity vẽ (chủ dự án nhờ), đặt trong `docs/features/noel-nang-cao/assets/`; Claude viết code. Không cấu hình mới, không mức độ mới: chỉ là lớp trang trí thêm cho `SITE` / `SITE_FX`.
- **Hạn:** mùa Noel mặc định 01/12–06/01 → chia 2 đợt theo Q9; hình Antigravity theo design.md mục 5 (17 hình, hạn 15/12 và 19/12 – Q12).

## 1. User story và tiêu chí chấp nhận

Điều kiện chung cho mọi AC dưới đây (không nhắc lại): "trong mùa" = Noel đang hiện theo cấu hình hoặc đang xem trước (seasonal-themes BR-02, BR-05); mức áp dụng theo bảng BR-03; ngoài mùa / chế độ Tắt / mức `TOGGLE` → giao diện **y như trước chức năng này** (BR-04).

### US-01: Banner Hero trang chủ đổi theo Sáng / Tối
**Là** Khách hàng, **tôi muốn** thấy Hero trang chủ là một cảnh Noel hợp với giao diện Sáng hoặc Tối **để** cảm nhận không khí lễ hội ngay khi vào web.

- **AC-01.1** Given trong mùa, mức `SITE` trở lên, giao diện Sáng When mở `/` Then Hero có cảnh sân cỏ ban ngày (trời xanh đậm để chữ trắng đạt AA – TQ-4), mặt trời mùa đông, cây thông có tuyết đọng trên cành (hình tĩnh, BR-02 mục 2, Q1); không có tuyết rơi.
- **AC-01.2** Given như trên, giao diện Tối (đã quy đổi, `html.dark` – Q16 cũ) Then cảnh đêm có trăng, đèn trên cây nhấp nháy ấm, ngôi sao đỉnh cây phát sáng; nhấp nháy theo BR-07.
- **AC-01.3** (lần tải đầu) Given giao diện đã lưu là Tối When tải `/` Then ngay khung hình đầu là cảnh đêm (không hiện cảnh ngày rồi đổi); kiểm như Q17 cũ (thuộc tính `<html>` + ảnh chụp).
- **AC-01.4** (chuyển cảnh) Given mức `SITE_FX`, không bật giảm chuyển động When bấm nút gạt Sáng ↔ Tối Then cảnh Hero chuyển dần trong **0,6 s (±0,1 s)**; phần còn lại của trang đổi màu như hiện nay. Given mức `SITE` Then đổi cảnh tức thì, không chuyển dần; đèn cây vẫn nhấp nháy tối đa **5 s** rồi sáng tĩnh như ở `SITE_FX` (BR-03, BR-07, TQ-1). Given bật `prefers-reduced-motion` Then đổi cảnh tức thì, đèn cây **đứng yên hoàn toàn** ngay từ đầu (sáng tĩnh, không nhấp nháy lần nào), sao giữ sáng tĩnh.
- **AC-01.5** (bố cục, đọc được) `h1`, mô tả, pill "Mùa Giáng Sinh", SearchForm giữ nguyên vị trí và chữ; chiều cao Hero không đổi (CLS = 0); chữ trên cảnh đạt AA (4.5:1) ở cả Sáng và Tối; cảnh là trang trí (`aria-hidden`, không nhận click). Ở 375px không có thanh cuộn ngang, cảnh không đè lên chữ / ô nhập (bản rút gọn theo Q3).
- **AC-01.6** (hiệu năng) Lighthouse `/` ≥ **90** cả 4 hạng mục ở mức `SITE` và `SITE_FX`, cả Sáng và Tối, tính theo **trung vị 3 lần đo trên production** (không đo local – BR-09); LCP không phải là hình cảnh Hero (BR-09).

### US-02: Mũ Santa nổi bật trên thẻ cụm sân và trang chi tiết sân
**Là** Khách hàng, **tôi muốn** thẻ cụm sân và ảnh lớn ở trang chi tiết "đội" mũ Santa rõ ràng **để** trang có điểm nhấn Noel mà vẫn dễ dùng.

- **AC-02.1** Given mức `SITE` trở lên When xem thẻ cụm sân ở `/` và `/venues` Then mũ to ≈ **1,5 lần** bản hiện tại (BR-12), vẫn tràn ra ngoài viền thẻ ở góc trên trái, không che tên cụm sân, giá, nút.
- **AC-02.2** (luôn ở trên) When rê chuột lên thẻ hoặc dùng Tab để focus vào thẻ Then mũ **vẫn nằm trên** thẻ (không lùi ra sau như bản hiện tại khi `:focus-within`) và **vòng focus nhìn thấy đủ, không bị mũ che đoạn nào**. Cách kiểm: test tự động kiểm thứ tự lớp (z-index / lớp vẽ của vòng focus trên mũ) và hộp bao (hộp của mũ không giao với dải vòng focus), Sáng và Tối; chủ dự án nhìn bằng mắt thêm lúc nghiệm thu.
- **AC-02.3** (khoảng cách) Mũ hàng dưới không đè nội dung thẻ hàng trên; khoảng trống thêm của lưới được dành sẵn trước lần vẽ đầu (CLS = 0, kể cả Firefox lần đầu – TQ-3 cũ); 375px không cuộn ngang.
- **AC-02.4** (trang chi tiết) Given mức `SITE` trở lên When mở `/venues/[slug]` Then mũ cỡ lớn (BR-12) đội lên góc trên trái **ảnh lớn**, **tràn ra ngoài khung ảnh**; không che `h1`, breadcrumb, bộ ảnh nhỏ (TQ-6; sau này thêm nút trên ảnh thì xem lại vị trí mũ); 375px không cuộn ngang. Đợt 1 dùng lại mũ hiện có phóng to; có `santa-hat-lg` thì thay (TQ-8). Tuyết đọng góc ảnh giữ như Q23 cũ (Tối + khu khách).
- **AC-02.5** Ngoài mùa / `TOGGLE`: không mũ, không khoảng trống thêm.

### US-03: Ô giờ kiểu hộp quà mà vẫn đọc đúng trạng thái
**Là** Khách hàng, **tôi muốn** ô giờ trông như hộp quà **để** việc chọn giờ vui hơn, nhưng vẫn nhận ra ngay ô nào trống, ô nào đã đặt.

- **AC-03.1** Given mức áp dụng (BR-03, Q4) When xem lưới giờ ở `/venues/[slug]` và "Giờ bắt đầu" ở `/booking/new` Then ô có hình hộp quà theo trạng thái (BR-06): Trống = hộp thắt nơ; Đã chọn = nắp mở; Đã đặt = hộp gói kèm ổ khoá; các trạng thái còn lại theo Q5.
- **AC-03.2** (giữ nhận biết) Mỗi ô **giữ nguyên** màu nền, viền, biểu tượng, chữ trạng thái ("Trống", "Đã đặt", "Nghỉ", "Đã qua", "Đã chọn", "Cùng lượt", "< 1 giờ"), cỡ chữ và kích thước ô như hiện tại; tên đọc cho trình đọc màn hình không đổi; hình hộp quà `aria-hidden`. Kiểm: ảnh chụp lưới khi **ẩn hết hình hộp quà** và khi **chuyển ảnh sang thang xám** vẫn phân biệt được 7 trạng thái bằng chữ + biểu tượng.
- **AC-03.3** Chữ trạng thái đạt AA trên nền của nó. Cách kiểm (không đo pixel): (a) hình học – hộp bao của nơ / dây ruy băng **không giao** hộp bao của chữ trạng thái và biểu tượng; (b) axe không báo lỗi `color-contrast` trên lưới; vòng focus ô Trống nhìn thấy đủ; nhấn ô đổi trạng thái realtime (2 giây) vẫn thấy rõ.
- **AC-03.4** (375px) Lưới vừa màn hình 375px như hiện tại, không cuộn ngang thêm, không tăng chiều cao ô.
- **AC-03.5** (chuyển động) Chọn ô → nắp mở trong ≤ **0,3 s** ở `SITE_FX`; `SITE` hoặc giảm chuyển động → đổi sang hình "nắp mở" tức thì.
- **AC-03.6** Chú giải cạnh lưới dùng cùng hình với ô. Lưới chuyển giờ của Quản lý (`/admin/bookings`) **không** đổi.

### US-04: Trang đặt sân có trang trí Noel đồng bộ
**Là** Khách hàng, **tôi muốn** bảng giá, tiến trình đặt sân, thẻ Chi phí và Thông tin liên hệ được trang trí Noel **để** cả hành trình đặt sân liền mạch không khí lễ hội.

- **AC-04.1** (bảng giá, `/venues/[slug]`) Given mức `SITE` trở lên Then bảng giá có viền kẹo gậy, nhãn ruy băng "Cao điểm" ở khung giờ cao điểm (định nghĩa theo Q6), số giờ / giá căn cột (`tabular-nums`); giá, định dạng `120.000 ₫/giờ`, thứ tự khung giờ không đổi; nhãn ruy băng là chữ thật đọc được (không chỉ là hình), đạt AA.
- **AC-04.2** (tiến trình) Given mức `SITE` trở lên When ở `/booking/new` Then thanh tiến trình như dây đèn: bước xong = bóng sáng, bước hiện tại = bóng nhấp nháy nhẹ (BR-07), bước sau = bóng tắt. `nav aria-label="Tiến trình đặt sân"`, `aria-current="step"`, số thứ tự + chữ + dấu tích của bước xong giữ nguyên; bóng đèn `aria-hidden`; giảm chuyển động → bóng hiện tại sáng tĩnh. 375px không cuộn ngang.
- **AC-04.3** (Chi phí, Thông tin liên hệ) Given mức `SITE` trở lên Then hai thẻ có minh họa SVG (tất, cành thông, chuông) ở khoảng trống; không che giá, tổng tiền, nút sửa, gợi ý thiếu số điện thoại; thẻ không đổi kích thước; ở 375px thiếu chỗ thì ẩn minh họa. Minh họa này thay cho tất + kẹo gậy hiện có ở thẻ Chi phí (BR-02).

### US-05: Đặt sân thành công như mở quà
**Là** Khách hàng, **tôi muốn** màn hình đặt sân thành công có hộp quà mở ra và thẻ đơn trồi lên như phiếu quà **để** khoảnh khắc đặt được sân thêm vui.

- **AC-05.1** Given mức `SITE_FX`, không giảm chuyển động When đặt sân thành công (một lần hoặc định kỳ, đơn mới) Then hộp quà mở và thẻ đơn trồi lên kiểu phiếu quà, tổng thời gian ≤ **1,2 s**; confetti bắn **một lần** kéo dài **3–4 s** (thay 1,8 s cũ) rồi gỡ khỏi DOM.
- **AC-05.2** (dùng được ngay) Trong lúc chạy hiệu ứng: mã đơn, thông tin đơn, nút "Xem đơn" / "Đặt tiếp" đọc và bấm được ngay từ khung hình đầu; vị trí focus và thông báo cho trình đọc màn hình như hiện tại; confetti `pointer-events: none`, không chặn thao tác; CLS = 0 (chỉ dùng transform / opacity).
- **AC-05.3** (một lần) Tải lại (F5) hoặc quay lại màn hình thành công cùng tab, hoặc API trả `already` → **không** chạy lại hộp quà mở lẫn confetti; hiện ngay trạng thái cuối (hộp đã mở, thẻ ở vị trí). Khoá "đã chạy" chỉ ghi khi thật sự chạy (như Q19 cũ).
- **AC-05.4** Given mức `SITE` hoặc giảm chuyển động Then hiện tĩnh hộp quà đã mở + thẻ phiếu quà, không confetti, không tải script hiệu ứng. Given đặt lỗi (vd 409 `BOOKING_CONFLICT`) Then không có hộp quà / confetti, thông báo lỗi như hiện tại.

### US-06: Đơn của tôi, Hồ sơ và Mã check-in kiểu thiệp Noel
**Là** Khách hàng, **tôi muốn** trang đơn của tôi, hồ sơ và mã check-in có trang trí Noel **để** xem lại đơn cũng thấy không khí lễ hội, mà mã QR vẫn quét được.

- **AC-06.1** Given mức `SITE` trở lên When mở `/account/bookings`, `/account` Then đầu trang có minh họa nhỏ (chỉ màn hình ≥ **1024** px, nhỏ hơn thì ẩn – TQ-9); thẻ đơn kiểu cuống vé: **khuyết bán nguyệt ở hai mép trái / phải** (TQ-10) + tem Noel ở góc, tem **nằm hẳn trong khung thẻ** (không chìa ra ngoài viền), không gây cuộn ngang ở 375px. Nhãn trạng thái đơn (màu + chữ), giá, giờ, nút Huỷ / Mã check-in giữ nguyên và không bị tem / chỗ khuyết che; vòng focus của nút trong thẻ không bị cắt; thẻ không đổi kích thước.
- **AC-06.2** (rỗng) Given chưa có đơn ở tab đang xem Then trạng thái rỗng có Rái Cá ôm quà (`noel-otter-gift.svg` đã có); chữ hướng dẫn và nút "Tìm sân" vẫn như cũ.
- **AC-06.3** (QR) Given mức `SITE` trở lên When mở hộp thoại "Mã check-in" ở Đơn của tôi Then khung quanh mã kiểu thiệp Noel (ruy băng, nhành thông). Khung thiệp **chỉ** ở hộp thoại này (màn hình đặt thành công không có mã check-in – Q8, TQ-2; không áp ở `/staff/scan`). Trang trí chỉ nằm **ngoài** toàn bộ hộp trắng chứa ảnh mã (BR-08); ảnh, cỡ (≥ 256 px), nền trắng, module đen giữ nguyên.
- **AC-06.4** (quét được) QA quét thành công QR có khung Noel: (a) tự động – giải mã ảnh chụp hộp thoại ở 375px và 1280px, cả Sáng và Tối, ra đúng mã check-in; (b) thủ công – quét bằng `/staff/scan` trên điện thoại thật (Sáng và Tối), cả 2 lần đều nhận đúng đơn. Không quét được → không đạt, bỏ khung chứ không sửa QR.

### US-07: Minh họa nhỏ ở khu Nhân viên và Quản lý
**Là** Nhân viên / Quản lý, **tôi muốn** đầu trang và trạng thái rỗng có minh họa Noel nhỏ **để** có không khí lễ hội mà không vướng việc.

- **AC-07.1** Given mức `SITE` trở lên When mở `/admin` (Tổng quan), `/staff` (Lịch sân hôm nay), `/staff/inbox`, `/staff/scan`, `/staff/tasks` Then đầu trang có một minh họa nhỏ, chỉ ở màn hình ≥ **1024** px (BR-10, TQ-9); trạng thái rỗng của `/staff/inbox`, `/staff/tasks` có minh họa phía trên chữ hướng dẫn.
- **AC-07.2** (không vướng) **Không** có minh họa trong bảng lịch sân, Kanban, lịch tổng, bảng / danh sách dữ liệu, khung camera quét QR; không đẩy nội dung xuống (CLS = 0); ở 375px thiếu chỗ thì ẩn. Không có tuyết (cả Sáng và Tối), không hiệu ứng chuyển động mới.
- **AC-07.3** Ngoài mùa / `TOGGLE` → không minh họa. Quyền truy cập các trang không đổi (Khách hàng mở `/staff`, `/admin` vẫn bị chặn như hiện tại).

### US-08: Quản lý biết mức nào hiện phần nào
**Là** Quản lý, **tôi muốn** các trang trí mới tuân theo mức độ và xem trước đã có **để** bật / tắt toàn bộ ở một chỗ.

- **AC-08.1** Given ngoài mùa When bấm "Xem trước" mức `SITE` hoặc `SITE_FX` ở `/admin/settings` Then thấy đúng các phần của mức đó theo BR-03 trên mọi trang trong tab.
- **AC-08.2** Given mức `TOGGLE`, chế độ Tắt hoặc ngoài mùa When mở bất kỳ trang nào Then không có phần trang trí mới nào (kiểm bằng DOM như BR-04) và tab Network không có request tới hình / CSS / script của chức năng này (BR-04).
- **AC-08.3** Câu mô tả dưới mức "Cả trang + hiệu ứng" ở `/admin/settings` cập nhật thêm hiệu ứng mới (nội dung theo Q10).

## 2. Quy tắc nghiệp vụ

| Mã | Quy tắc |
| --- | --- |
| BR-01 | **Kế thừa** mọi quy tắc seasonal-themes: chỉ hiện trong mùa hoặc xem trước; không đổi `--primary`, màu trạng thái (lỗi, thành công, cảnh báo, nhãn đơn, ô giờ, cột Kanban, biểu đồ), màu tên sân / `h1` / tiêu đề; không tuyết rơi ở `/admin`, `/staff`; tuyết rơi chỉ khi `SITE_FX` + Tối + khu khách + không giảm chuyển động; trang trí `aria-hidden`, `pointer-events: none`, không che chữ / nút; 375px trước, không cuộn ngang; AA ở cả Sáng và Tối; CLS = 0; trang công khai vẫn tĩnh / ISR. |
| BR-02 | **Điểm thay đổi so với seasonal-themes** (chức năng này thắng): (1) có banner Hero Noel (trước đây ngoài phạm vi); (2) tuyết đọng **vẽ trên cành cây** trong cảnh Hero Sáng được phép (ngoại lệ của "Sáng không có tuyết ở đâu cả" – Q1); tuyết rơi và tuyết đọng góc ảnh thẻ vẫn không có ở Sáng; (3) mũ trên thẻ to ≈ 1,5 lần và luôn ở trên thẻ khi hover / focus (bỏ quy tắc "hạ mũ ra sau khi `:focus-within`"); (4) mũ ở `/venues/[slug]` to hơn và **tràn ra ngoài** khung ảnh (bỏ "nằm trong góc ảnh"); (5) confetti 3–4 s thay ≈ 1,8 s; (6) thẻ Chi phí dùng minh họa tất / cành thông / chuông thay tất + kẹo gậy; đầu trang `/account` dùng minh họa mới. |
| BR-03 | **Phân mức** (Q2): `SITE` = mọi hình tĩnh + nhấp nháy nhẹ kiểu dây đèn: cảnh Hero Sáng / Tối (đổi tức thì, đèn cây nhấp nháy, sao sáng), mũ thẻ 1,5x, mũ trang chi tiết, bảng giá kẹo gậy + ruy băng, tiến trình dây đèn, minh họa Chi phí / Liên hệ, hộp quà mở **tĩnh** ở màn hình thành công, đơn của tôi / hồ sơ (thẻ khuyết bán nguyệt hai mép, tem, Rái Cá rỗng), khung thiệp quanh QR ở hộp thoại "Mã check-in", minh họa `/admin` / `/staff`. `SITE_FX` = `SITE` + chuyển động một lần: chuyển cảnh Hero 0,6 s, ô giờ hộp quà (Q4) + nắp mở 0,3 s, hộp quà mở + phiếu trồi lên 1,2 s, confetti 3–4 s. `TOGGLE` = không phần nào của chức năng này. |
| BR-04 | **Ngoài mùa / Tắt / `TOGGLE`:** giao diện y hệt trước chức năng này. Cách kiểm bằng **DOM** (không so ảnh pixel): `<html>` không có thuộc tính `data-season*` của trang trí và trang không có phần tử / móc trang trí nào của chức năng này đang hiện; **0** request tới hình / CSS / script mới (phần nhỏ trong `globals.css` như seasonal-themes BR-09a được phép). |
| BR-05 | **Không đổi bố cục và nội dung:** không đổi chữ, thứ tự, kích thước khối, chiều cao Hero, kích thước ô giờ / thẻ; khoảng trống cho mũ thẻ được dành trước lần vẽ đầu. Mỗi trang vẫn đúng một `h1`. |
| BR-06 | **Ô giờ hộp quà:** trạng thái nhận biết được **không cần** hình hộp quà: giữ nguyên màu nền / viền, biểu tượng (dấu tích, ổ khoá, cấm, đồng hồ, cát…), chữ trạng thái và tên đọc. Hình hộp quà chỉ thêm (dây ruy băng, nơ, nắp), `aria-hidden`, không nằm dưới chữ làm giảm tương phản dưới 4.5:1. Áp cho 4 trạng thái lưới `/venues/[slug]` và 7 trạng thái "Giờ bắt đầu"; không áp lưới của Quản lý. |
| BR-07 | **Chuyển động:** chuyển cảnh Hero **0,6 s**; nắp mở **≤ 0,3 s**; hộp quà mở + phiếu trồi lên **≤ 1,2 s**, mỗi đơn một lần trong tab (như Q14 cũ); confetti **3–4 s**, mỗi đơn một lần. Nhấp nháy (đèn cây Hero, bóng tiến trình) **≤ 1 lần / giây**, không chớp sáng mạnh (WCAG 2.3.1); ở cả `SITE` và `SITE_FX`, đèn cây Hero (tính từ lúc tải trang / đổi sang Tối) và bóng tiến trình (tính từ lúc vào bước) nhấp nháy tối đa **5 s** rồi sáng tĩnh (WCAG 2.2.2, Q7, TQ-1). `prefers-reduced-motion: reduce` → không chuyển động nào, hiện ngay trạng thái cuối, không tải script hiệu ứng. Chỉ dùng transform / opacity; không thư viện hoạt ảnh mới. |
| BR-08 | **QR quét được:** không sửa module mã, không đổi thư viện / dữ liệu QR; ảnh QR ≥ **256** px, nền trắng kể cả giao diện Tối; quiet zone lấy **hiện trạng** làm chuẩn (lề 2 module trong ảnh + đệm trắng 8 px ≈ 3,5–4 module tuỳ độ dài mã – TQ-3), không đổi; **toàn bộ hộp trắng hiện có** là vùng cấm trang trí – không hình nào chồng lên (kể cả bán trong suốt). Đạt khi qua cả 2 cách quét ở AC-06.4. |
| BR-09 | **Hiệu năng:** hình chỉ tải khi trong mùa / xem trước và đúng mức cần; cảnh Hero mỗi biến thể (Sáng, Tối) ≤ **20 KB** nén gzip, minh họa khác ≤ **8 KB** nén mỗi file (Q11); hình Hero không là phần tử LCP, không chặn vẽ `h1`. Lighthouse `/` và `/venues/[slug]` ≥ **90** cả 4 hạng mục, đo ở `SITE` và `SITE_FX`, Sáng và Tối; lấy **trung vị 3 lần đo trên production** (bản deploy), không đo local. |
| BR-10 | **Khu `/admin`, `/staff`:** chỉ 1 minh họa đầu trang, **chỉ ở màn hình ≥ 1024 px** (cao ≈ **32** px trong dải đệm 40 px; < 1024 px ẩn – TQ-9; cùng quy tắc cho đầu trang `/account*`) và minh họa trạng thái rỗng (≤ **120** px); không trong bảng, lịch, Kanban, danh sách, khung camera; không tuyết, không chuyển động mới. |
| BR-11 | **Nguồn hình:** Antigravity vẽ SVG tự thiết kế (không nhân vật / logo thương hiệu khác), lưu ở `docs/features/noel-nang-cao/assets/`; Frontend chép sang `web/public/themes/noel/`. Danh sách **17 hình** và quy ước vẽ theo design.md mục 5: hình 1–10 hạn **15/12** (đợt 1), 11–17 hạn **19/12** (đợt 2); phần trời / cỏ Hero, viền kẹo gậy, ruy băng "Cao điểm", dây ruy băng ô giờ, bóng tiến trình, vành khung QR, khuyết vé, confetti làm bằng CSS. Thiếu hình Hero 1–5 thì giữ Hero hiện tại. Hình nào chưa có khi code xong thì phần đó **không hiện** (không để khung trống / hình vỡ) và ghi vào progress.md. |
| BR-12 | **Cỡ mũ Santa:** thẻ cụm sân ≈ **42–48** px (1,5 × 28–32 px), chồi lên trên viền thẻ ≤ **24** px, nghiêng 15–20°; trang chi tiết ≈ **72** px máy tính / **48** px ở 375px (Q3 xác nhận), tràn ra ngoài khung ảnh ≤ **24** px. |

**Ngoài phạm vi:** khung xem ảnh phóng to (chức năng riêng), Rái Cá 3D, chủ đề khác ngoài Noel (Tết…), mức độ hay cấu hình mới, thay đổi API / database, âm thanh, trang trí trong bảng lịch / Kanban / danh sách dày dữ liệu, lưới giờ của Quản lý.

## 3. Sơ đồ luồng

```mermaid
flowchart TD
    A[Người xem mở trang] --> B{Trong mùa hoặc đang xem trước?}
    B -- Không / chế độ Tắt --> Z[Giao diện như cũ, 0 request tài nguyên mới]
    B -- Có --> C{Mức độ?}
    C -- TOGGLE --> Z
    C -- SITE --> D[Hình tĩnh + nhấp nháy nhẹ: Hero Sáng/Tối, mũ 1,5x, mũ trang chi tiết, bảng giá, tiến trình dây đèn, minh họa thẻ, thẻ đơn khuyết hai mép, khung thiệp hộp thoại Mã check-in, minh họa đầu trang ≥ 1024px]
    C -- SITE_FX --> E[Như SITE + chuyển động một lần]
    E --> D
    D --> F{Khu /admin hoặc /staff?}
    F -- Có --> F1[Chỉ minh họa đầu trang / trạng thái rỗng, không tuyết, không trong bảng / Kanban]
    F -- Không --> G[Trang trí khu khách theo màn hình]
    E --> RM{prefers-reduced-motion?}
    RM -- Có --> RM1[Không chuyển động, hiện trạng thái cuối, không tải script hiệu ứng]
    RM -- Không --> H{Sự kiện?}
    H -- Đổi Sáng/Tối ở trang chủ --> H1[Chuyển cảnh Hero 0,6 s]
    H -- Chọn ô giờ --> H2[Nắp hộp quà mở ≤ 0,3 s, chữ/biểu tượng/màu trạng thái giữ nguyên]
    H -- Gửi đặt sân --> I{Kết quả API?}
    I -- Lỗi, vd 409 BOOKING_CONFLICT --> I1[Thông báo lỗi như cũ, không quà, không confetti]
    I -- Thành công, đơn đã có sẵn already --> I2[Hiện tĩnh trạng thái cuối]
    I -- Thành công, đơn mới --> J{Đã chạy cho đơn này trong tab?}
    J -- Rồi: F5 / quay lại --> I2
    J -- Chưa --> K[Hộp quà mở + phiếu trồi lên ≤ 1,2 s, confetti 3–4 s, thông tin đơn và nút dùng được ngay]
    G --> Q{Hộp thoại Mã check-in?}
    Q -- Có --> Q1{Giải mã ảnh chụp + quét bằng /staff/scan đều đúng mã?}
    Q1 -- Không --> Q2[Không đạt: bỏ khung thiệp, giữ QR gốc]
    Q1 -- Có --> Q3[Hiện khung thiệp Noel ngoài quiet zone]
```

## 4. Câu hỏi mở

Chủ dự án duyệt ngày 2026-12-12: đồng ý toàn bộ đề xuất Q1–Q12 và TQ-1..10 của Tech Lead (design.md mục 8); đề xuất được giữ làm câu trả lời.

- [x] **Q1 – Tuyết đọng trên cây ở Hero Sáng:** Đã chốt – cho phép, là một phần hình vẽ cây (tĩnh, chỉ trong Hero); Sáng vẫn không tuyết rơi, không tuyết đọng góc ảnh thẻ (BR-02).
- [x] **Q2 – Phân mức `SITE` / `SITE_FX`:** Đã chốt – như BR-03.
- [x] **Q3 – Ở 375px:** Đã chốt – Hero dùng bản cắt gọn (cây thu nhỏ ở góc, sau SearchForm không có chi tiết); mũ trang chi tiết 48 px.
- [x] **Q4 – Ô giờ hộp quà:** Đã chốt – chỉ `SITE_FX`; `SITE` giữ ô như hiện tại.
- [x] **Q5 – Hình cho trạng thái còn lại:** Đã chốt – "Cùng lượt" = hộp thắt nơ viền đậm; "Nghỉ", "Đã qua", "< 1 giờ" không có hình hộp quà.
- [x] **Q6 – "Giờ cao điểm":** Đã chốt – khung có giá / giờ cao nhất trong mỗi nhóm ngày, chỉ khi cao hơn khung rẻ nhất của nhóm; tính ở frontend, không đổi API.
- [x] **Q7 – Đèn cây Hero:** Đã chốt – nhấp nháy tối đa 5 s rồi sáng tĩnh, ở cả `SITE` và `SITE_FX` (BR-07, TQ-1).
- [x] **Q8 – Khung thiệp quanh QR:** Đã chốt – chỉ hộp thoại "Mã check-in"; màn hình đặt thành công không có QR (TQ-2); không áp ở `/staff/scan`.
- [x] **Q9 – Thứ tự khi gấp:** Đã chốt – đợt 1 (mục tiêu 18/12): Hero, mũ, bảng giá, tiến trình, thẻ Chi phí / Liên hệ, khung QR; đợt 2 (mục tiêu 23/12): ô giờ hộp quà, mở quà, Đơn của tôi / Hồ sơ, admin / staff. Chưa xong trước 24/12 thì để mùa sau.
- [x] **Q10 – Câu mô tả mức "Cả trang + hiệu ứng":** Đã chốt – "Gồm Cả trang, thêm màu Noel đậm, tuyết rơi khi xem ở giao diện Tối (trang khách), chuyển cảnh trang chủ, ô giờ hộp quà, mở quà và pháo giấy khi đặt sân thành công. Người bật giảm chuyển động sẽ không thấy chuyển động."
- [x] **Q11 – Ngân sách dung lượng:** Đã chốt – mỗi biến thể Hero (tổng các mảnh) ≤ 20 KB gzip, mỗi file khác ≤ 8 KB, sau SVGO.
- [x] **Q12 – Hình từ Antigravity:** Đã chốt – theo design.md mục 5: 17 hình, hình 1–10 hạn 15/12, 11–17 hạn 19/12; Rái Cá ôm quà dùng lại hình đã có; mũ cỡ lớn đợt 1 dùng lại `noel-santa-hat.svg` (TQ-8).

**Câu hỏi kỹ thuật của Tech Lead (design.md mục 8)** – đã chốt theo đề xuất: TQ-1 (nhấp nháy ≤ 5 s ở cả `SITE` và `SITE_FX` – AC-01.4), TQ-2 (không QR ở màn hình thành công – AC-05.2, AC-06.3), TQ-3 (quiet zone theo hiện trạng, cả hộp trắng là vùng cấm – BR-08), TQ-4 (Hero ghép mảnh, trời Sáng xanh đậm – AC-01.1), TQ-5 (tải trước biến thể Hero còn lại sau `load` + idle ở `SITE_FX`), TQ-6 (AC-02.4 kiểm `h1`, breadcrumb, bộ ảnh nhỏ), TQ-7 (`pngjs` devDependency cho test giải mã QR), TQ-8 (dùng lại mũ hiện có), TQ-9 (minh họa đầu trang chỉ ≥ 1024 px – BR-10), TQ-10 (thẻ đơn khuyết bán nguyệt hai mép – AC-06.1).

**Câu hỏi QA** – chủ dự án đồng ý đề xuất (2026-12-12): (1) "giống trước chức năng" kiểm bằng DOM, không so ảnh pixel (BR-04, AC-08.2); (2) đèn cây nhấp nháy ≤ 5 s ở cả `SITE` và `SITE_FX`, đứng yên hoàn toàn khi giảm chuyển động (AC-01.4); (3) tem Noel nằm hẳn trong khung thẻ, không cuộn ngang ở 375px (AC-06.1); (4) vòng focus kiểm tự động bằng z-index + hộp bao, chủ dự án nhìn thêm lúc nghiệm thu (AC-02.2); (5) Lighthouse theo trung vị 3 lần đo trên production (AC-01.6, BR-09); (6) tương phản chữ ô giờ kiểm bằng hình học + axe, không đo pixel (AC-03.3).
