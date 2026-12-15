# Yêu cầu: Nâng cấp giao diện đợt 2 (bảng giá, thẻ, hiệu ứng check-in)

- **Slug:** `ui-polish-2` · **Trạng thái:** Đã duyệt (2026-12-15) – Q1–Q12 theo đề xuất, TQ-1..TQ-9 (design.md) theo đề xuất · **Màn hình:** `/venues/[slug]` (bảng giá, bố cục), `/` và `/venues` (thẻ cụm sân), `/staff/scan` (thông báo, hiệu ứng khi quét / check-in) **[Đề xuất Q4, Q5]**. Không Figma (chủ dự án: không cần Figma cho lộ trình nâng cấp).
- **Loại:** chỉ frontend (`web/`), **không** đổi API, database, quyền.
- **Nguồn:** chức năng số 6 (cuối) của lộ trình nâng cấp giao diện chủ dự án chốt 2026-12-12. Nguyên văn: "thiết kế lại bảng giá trang user đẹp hơn ( để này nhỏ gọn quá )"; "có thể thiết kế lại các card đẹp hơn, nâng cấp hiệu ứng cho trang, bố cục hợp lý hơn"; "Trang quét mã checkin khi quét thành công sẽ có thông báo và hiệu ứng khi quét thành công". Phạm vi khi chia: "bảng giá trang khách, thẻ, hiệu ứng check-in thành công".
- **Bối cảnh:** từng hẹn làm sau 06/01 vì đụng trang trí Noel; ngày 15/12/2026 (đang mùa Noel) chủ dự án chọn làm ngay. Vì vậy mọi thay đổi phải đúng ở **cả** giao diện mặc định (ngoài mùa, chế độ Tắt, mức `TOGGLE`) **và** giao diện Noel (`html[data-season="noel"]`, mức `SITE` / `SITE_FX`), ở cả Sáng và Tối.
- **Liên quan (phải khớp, không định nghĩa lại):** seasonal-themes BR-01..15; noel-nang-cao BR-01..12 (đặc biệt BR-03 phân mức, BR-05 không đổi bố cục, BR-07 chuyển động, BR-10 khu `/staff` không chuyển động mới); ui-shell US-06 (hiện dần khi cuộn, `reveal.css`), ui-polish design-wave4 mục 4.8 (chuyển động nhẹ), design-wave6 (QR check-in, ADR-0015: **quét không tự check-in**); venue-browse AC-05.1 (bảng giá của mọi sân có sẵn trong HTML); media-upload (ảnh bìa tải lên qua `resolveVenueImage`); ux-power (toast "Hoàn tác" check-in 15 giây); guided-tours (các móc `data-tour`).

**Hiện trạng (đọc từ code, 2026-12-15):**
- **Bảng giá trang khách** – `web/src/features/browse/components/price-table.tsx`, đặt **cuối** trang `/venues/[slug]` sau lưới giờ. Mỗi sân con một `section` (sân không chọn bị `hidden`, theo sân đang chọn ở lưới giờ – `useCourtSelection`), `h2` "Bảng giá · Sân 1 · Pickleball". Trong là một khung viền, mỗi nhóm ngày ("Thứ 2 – Thứ 6", "Thứ 7, Chủ nhật", "Cả tuần") một cột (≥ 640px) hoặc một khối (375px); mỗi khung giờ một dòng chữ `text-sm` (14px): `05:00 – 17:00 ........ 120.000 ₫/giờ`. Nhóm không có giá → "Chưa nhận đặt". Nhãn "Cao điểm" (`peakSlotStarts`, noel-nang-cao Q6) **chỉ hiện trong mùa Noel** (`data-season-part="noel"`, ngoài mùa `display:none`). Noel ghi đè qua `data-season-slot="price-table"` trong `web/public/themes/noel.css`: viền kẹo gậy (`::before`) + đuôi ruy băng chữ V cho nhãn "Cao điểm". Móc tour `venue-price-table`.
- **Thẻ cụm sân** – `venue-card.tsx`, dùng chung `/` ("Cụm sân nổi bật", 6 thẻ, lưới 1/2/3 cột) và `/venues` (12 thẻ / trang, 1/2/3/4 cột). Server Component, cả thẻ là một link (lớp phủ `after`). Thứ tự: ảnh 16:10 (ảnh thư viện / ảnh tải lên qua `next/image`, hoặc minh hoạ SVG theo môn) → tên (Barlow Condensed) → địa chỉ, giờ mở cửa → chip môn → "Còn 3 sân trống tối nay" → "Từ 120.000 ₫/giờ". Hiệu ứng: rê chuột nhấc 2px + bóng + ảnh phóng 1,03; hiện dần khi cuộn (`data-reveal`). Noel: mũ Santa 1,5x tràn góc trên trái ở lớp bọc `data-season-slot="venue-card"`, vòng focus vẽ đè lên mũ, lưới chừa thêm khoảng trên (`venue-grid`), tuyết đọng góc ảnh ở Tối (`venue-cover`). Có `VenueCardSkeleton`, `VenueGridSkeleton`.
- **Quét check-in** – `/staff/scan` (`features/check-in/components/scan-page.tsx`, `scan-result-card.tsx`). Hai bước: (1) quét / nhập mã → xác minh API → hiện **thẻ đơn** (mã đơn, nhãn trạng thái, tên khách, sân · cụm, giờ, khung check-in, SĐT, tổng tiền) + nút "Check-in" cao 56px; (2) bấm "Check-in" → thẻ đổi nhãn "Đã nhận sân" + dòng "Đã check-in lúc …" + **toast** "Đã check-in đơn #000123 – Nguyễn Văn An" kèm "Hoàn tác" (15 giây). **Không** có hiệu ứng, âm thanh, rung. Lỗi xác minh: một khối viền đứt, icon tam giác đỏ, một câu theo `error.code` (`INVALID_CHECK_IN_CODE`, `CHECK_IN_CODE_EXPIRED`, `CHECK_IN_CODE_NOT_TODAY`, `CHECK_IN_CODE_UNAVAILABLE` = đã huỷ / đã nhận sân, `NOT_FOUND` = không thuộc cụm được phân công) + "Quét mã khác" (lỗi tạm thời thêm "Thử lại") – mọi loại lỗi **trông giống nhau**. Vùng `aria-live="polite"` bọc kết quả. Noel ở trang này: chỉ minh họa đầu trang ≥ 1024px (noel-nang-cao BR-10), không gì trong khung camera.
- **Hiệu ứng trang đã có:** hiện dần khi cuộn (ui-shell US-06, chỉ `opacity` + `translate`, không dùng `transform`), thanh tải khi chuyển trang, nhấc thẻ khi rê chuột, nút `active:scale-[0.98]`, trang riêng tư mờ dần 150 ms; mọi thứ tắt khi `prefers-reduced-motion`. Confetti / hộp quà khi đặt sân thành công chỉ có ở Noel `SITE_FX`.

**Từ ngữ:** "Hai giao diện" = mặc định (không có `data-season`) và Noel (`SITE` / `SITE_FX`); mỗi giao diện có Sáng và Tối → **6 tổ hợp kiểm**: Mặc định Sáng / Tối, Noel `SITE` Sáng / Tối, Noel `SITE_FX` Sáng / Tối. "Xác minh được" = API xác minh mã trả đơn (bước 1). "Check-in thành công" = API check-in trả 200 (bước 2).

## 1. User story và tiêu chí chấp nhận

### US-01: Bảng giá dễ đọc, rõ giờ đắt / rẻ
**Là** Khách hàng, **tôi muốn** xem bảng giá to, rõ, thấy ngay khung giờ nào cao điểm, khung nào rẻ **để** chọn giờ hợp túi tiền mà không phải dò từng dòng chữ nhỏ.

- **AC-01.1** Given `/venues/[slug]` có sân "Sân 1 · Pickleball" với nhóm "Thứ 2 – Thứ 6" (05:00 – 17:00 `120.000 ₫/giờ`, 17:00 – 22:00 `180.000 ₫/giờ`) và "Thứ 7, Chủ nhật" (05:00 – 22:00 `200.000 ₫/giờ`) When xem bảng giá Then mỗi nhóm ngày là **một thẻ** có tiêu đề nhóm, mỗi khung giờ là **một hàng**: giờ `05:00 – 17:00` (≥ 14px, `tabular-nums`) và giá `120.000 ₫` (≥ **18px**, đậm) kèm "/giờ" nhỏ hơn; hàng cao ≥ **44px** **[Đề xuất Q3]**.
- **AC-01.2** (nhãn) Khung có giá cao nhất trong nhóm (công thức `peakSlotStarts` hiện có) mang nhãn chữ **"Cao điểm"**; khung có giá thấp nhất mang nhãn **"Giá tốt"**, chỉ khi nhóm có ≥ 2 mức giá khác nhau. Nhãn hiện ở **cả hai giao diện** (không còn chỉ trong Noel) **[Đề xuất Q6]**; nhãn là chữ thật, đạt AA, không chỉ dựa vào màu. Nhóm chỉ một mức giá → không nhãn.
- **AC-01.3** (đổi sân) Bấm chọn sân khác ở lưới giờ (hoặc ở bộ chọn sân ngay trong khối bảng giá – BR-04) Then bảng giá đổi sang sân đó, tiêu đề "Bảng giá · Sân 2 · Cầu lông"; chuyển mượt ≤ **0,2 s** (mờ dần), không nhảy bố cục làm trang cuộn lệch.
- **AC-01.4** (rỗng) Nhóm không có khung giá → thẻ ghi "Chưa nhận đặt" (giữ chữ hiện tại); sân không có nhóm nào có giá → "Sân này chưa có bảng giá"; cụm không có sân → giữ trạng thái rỗng hiện có của trang.
- **AC-01.5** (375px) Thẻ nhóm xếp dọc, rộng 100%, không cuộn ngang; **640–1023px** (bảng giá nằm dưới lưới giờ, khối rộng ≥ 544px) xếp cạnh nhau (2–3 cột), các thẻ cao bằng nhau; **≥ 1024px** thẻ nhóm **xếp dọc** trong cột phải dính (340–380px) để giá vẫn ≥ 18px, không cuộn ngang **[TQ-4]**. Bảng giá dính cao hơn màn hình (sân nhiều khung giờ) → cột giới hạn chiều cao `100dvh − 48px` và **cuộn bên trong cột**, vùng cuộn nhận focus bằng Tab chỉ khi bị tràn **[TQ-5]**. Không có trạng thái tải / lỗi riêng: bảng giá render trên server cùng trang (ISR) như hiện tại.
- **AC-01.6** (SEO, a11y) HTML server vẫn chứa bảng giá của **mọi** sân (sân không chọn ẩn bằng `hidden`) – venue-browse AC-05.1; mỗi trang vẫn đúng một `h1`; mỗi khối bảng giá có `h2`, mỗi thẻ nhóm có `h3`; trình đọc màn hình đọc mỗi hàng thành câu liền mạch "05:00 đến 17:00, 120.000 đồng một giờ, Giá tốt" (cấu trúc danh sách hoặc bảng do Tech Lead chọn).
- **AC-01.7** (Noel) Given Noel `SITE` trở lên Then thẻ bảng giá vẫn có viền kẹo gậy và nhãn "Cao điểm" kiểu ruy băng như noel-nang-cao AC-04.1 (áp lên bố cục mới), không che giá / giờ / nhãn "Giá tốt"; ngoài mùa / `TOGGLE` không còn viền kẹo gậy, ruy băng **[Đề xuất Q1]**.

### US-02: Thẻ cụm sân đẹp hơn mà vẫn nhanh
**Là** Khách hàng, **tôi muốn** thẻ cụm sân ở trang chủ và trang tìm sân trông hấp dẫn, nổi bật giá và tình trạng còn sân **để** quyết định vào xem cụm nào nhanh hơn.

- **AC-02.1** Given thẻ cụm sân ở `/` và `/venues` Then thẻ hiện **đúng dữ liệu đang có** (không thêm trường API): ảnh bìa 16:10, tên, địa chỉ (1 dòng, cắt "…", có `title`), giờ mở cửa, chip môn, dòng "Còn 3 sân trống tối nay" / "Tối nay đã kín sân", giá "Từ 120.000 ₫/giờ" (hoặc "Chưa có giá"). Bố cục mới do Tech Lead đề xuất theo BR-05; giá và tình trạng tối nay phải nằm trong vùng nhìn đầu tiên của thẻ ở 375px **[Đề xuất Q4]**.
- **AC-02.2** (tương tác) Cả thẻ vẫn là **một** link (một điểm dừng Tab, tên đọc = tên cụm sân); rê chuột / focus: thẻ nhấc nhẹ ≤ **4px** + bóng + ảnh phóng ≤ 1,05 trong ≤ **0,3 s**; vòng focus nhìn thấy đủ ở 6 tổ hợp giao diện.
- **AC-02.3** (ảnh) Ảnh vẫn `next/image`, giữ `sizes`, `priority` cho thẻ đầu khi là LCP; ảnh tải lên (media-upload), ảnh thư viện, minh hoạ SVG khi không có ảnh đều hiển thị đúng; tỉ lệ 16:10 giữ nguyên (CLS = 0).
- **AC-02.4** (skeleton) `VenueCardSkeleton` khớp bố cục mới (cùng chiều cao ± **4px**) để khi dữ liệu về không nhảy; trạng thái lỗi, rỗng của `/` và `/venues` giữ như hiện tại.
- **AC-02.5** (375px) Thẻ rộng 100% (lề 16px), không cuộn ngang; tên dài 2 dòng thì cắt "…"; chip môn xuống dòng, không tràn.
- **AC-02.6** (Noel) Given Noel `SITE` trở lên Then mũ Santa vẫn tràn góc trên trái, luôn ở trên thẻ, không che tên / giá / chip / nhãn mới đặt trên ảnh (nếu có nhãn trên ảnh thì đặt ngoài góc trên trái); vòng focus vẽ đè lên mũ (noel-nang-cao AC-02.2); tuyết đọng góc ảnh chỉ ở Tối; lưới chừa khoảng cho mũ trước lần vẽ đầu (CLS = 0). Ngoài mùa không có mũ, không khoảng trống thêm.

### US-03: Trang công khai có bố cục hợp lý và chuyển động mượt
**Là** Khách hàng, **tôi muốn** trang chi tiết cụm sân sắp xếp hợp lý và có chuyển động nhẹ nhàng **để** tìm thông tin nhanh và thấy web chuyên nghiệp.

- **AC-03.1** (bố cục `/venues/[slug]`) Given máy tính ≥ 1024px Then bảng giá nằm ở vị trí dễ thấy hơn hiện tại (không còn chỉ ở cuối trang) theo phương án Q5; ở 375px thứ tự đọc hợp lý: thông tin cụm → lưới giờ → bảng giá, có link nhảy "Xem bảng giá" ở đầu trang **[Đề xuất Q5]**. Thứ tự DOM = thứ tự đọc = thứ tự Tab.
- **AC-03.2** (chuyển động) Hiệu ứng mới chỉ dùng `opacity` và `translate` / `scale` riêng (không đè `transform` của mũ Noel), ≤ **0,4 s** mỗi hiệu ứng; thẻ trong lưới hiện dần lần lượt cách nhau ≤ **60 ms**, tối đa 6 thẻ có độ trễ (thẻ thứ 7 trở đi không trễ thêm). Không hiệu ứng nào trên phần tử LCP, `h1`, ô tìm kiếm.
- **AC-03.3** (giảm chuyển động) Given bật `prefers-reduced-motion: reduce` Then không có chuyển động nào của chức năng này; nội dung hiện ngay ở trạng thái cuối.
- **AC-03.4** (không đổi) `h1`, metadata, Open Graph, JSON-LD, breadcrumb, sitemap của `/`, `/venues`, `/venues/[slug]` **không đổi**; trang vẫn Server Component / ISR (BR-02).

### US-04: Biết ngay check-in thành công qua hình, chữ, rung và tiếng
**Là** Nhân viên, **tôi muốn** khi check-in thành công có thông báo nổi bật kèm hiệu ứng (và rung / tiếng nếu tôi bật) **để** biết chắc đã xong mà không cần nhìn kỹ màn hình, rồi quét khách tiếp theo.

- **AC-04.1** Given đã quét đơn #000123 của "Nguyễn Văn An", Sân 1, 18:00 – 19:00 hôm nay, trong giờ check-in When bấm "Check-in" và API trả thành công Then trong ≤ **0,3 s** thẻ chuyển sang trạng thái thành công: dải / biểu tượng dấu tích lớn màu xanh lá + chữ lớn **"Đã check-in"**, kèm "Nguyễn Văn An · Sân 1 · 18:00 – 19:00"; hiệu ứng dấu tích vẽ ra + vòng lan **một lần**, tổng ≤ **1,0 s**; sau đó đứng yên đến khi bấm "Quét tiếp" **[Đề xuất Q7, Q8]**.
- **AC-04.2** (trình đọc màn hình) Thông báo "Đã check-in đơn #000123 – Nguyễn Văn An" được đọc **đúng một lần** (không đọc đôi giữa vùng `aria-live` của trang và toast); lỗi đọc qua `role="alert"` như hiện tại. Sau khi thành công, focus chuyển tới nút **"Quét tiếp"** (không tới tiêu đề "Đã check-in", tránh đọc trùng với câu toast) **[TQ-3]**; Tab tới được "Hoàn tác".
- **AC-04.3** (rung, tiếng) Given máy hỗ trợ rung và cài đặt "Rung" đang bật Then thành công rung **1** lần **200 ms**. Given cài đặt "Âm thanh" đang bật Then phát một tiếng "ting" ngắn ≤ **0,3 s**. Mặc định: Rung **bật**, Âm thanh **tắt** **[Đề xuất Q9]**. Trình duyệt chặn phát âm thanh / không hỗ trợ rung (iOS Safari) → bỏ qua im lặng, không báo lỗi, không ảnh hưởng check-in. Lần quét đầu bằng camera ngay khi mở trang **có thể không rung** nếu nhân viên chưa chạm màn hình (Chrome chỉ cho rung sau cử chỉ người dùng) – chấp nhận, không thêm nút "Bắt đầu ca" **[TQ-6]**.
- **AC-04.4** (tắt được) Trang `/staff/scan` có 2 công tắc "Âm thanh" và "Rung" (`role="switch"`, có nhãn chữ, vùng bấm ≥ 44px); lựa chọn lưu trên thiết bị (localStorage), mở lại trang vẫn giữ. Máy không hỗ trợ rung → công tắc "Rung" ẩn hoặc ghi "Thiết bị không hỗ trợ".
- **AC-04.5** (hoàn tác) Toast "Hoàn tác" 15 giây vẫn hiện, không bị hiệu ứng che; bấm "Hoàn tác" thành công → thẻ về "Đã xác nhận", **không** phát lại hiệu ứng / rung / tiếng; check-in lại → chạy lại hiệu ứng như lần mới.
- **AC-04.6** (một lần) Hiệu ứng chạy một lần cho mỗi lần check-in thành công; quét lại mã của đơn **đã** check-in → **không** chạy hiệu ứng thành công (xem AC-05.3).
- **AC-04.7** (giảm chuyển động) Given `prefers-reduced-motion: reduce` Then hiện ngay dấu tích tĩnh + chữ "Đã check-in", không vẽ / lan; rung và tiếng vẫn theo công tắc.
- **AC-04.8** (Noel, tối) Given 6 tổ hợp giao diện Then màu xanh thành công, chữ, biểu tượng giống nhau (seasonal-themes: không đổi màu trạng thái), đạt AA; trong mùa Noel không thêm trang trí vào khung camera hay thẻ kết quả **[Đề xuất Q2]**.

### US-05: Phân biệt rõ mã hợp lệ, mã sai, mã đã dùng, sai cụm sân
**Là** Nhân viên, **tôi muốn** mỗi kết quả quét có màu, biểu tượng, tiêu đề, rung khác nhau **để** nhận ra ngay khách nào vào được, khách nào phải xử lý.

- **AC-05.1** (xác minh được) Mã hợp lệ → thẻ đơn hiện với viền / nhãn đầu thẻ "Mã hợp lệ" màu xanh dương, hiện dần ≤ **0,3 s**; rung ngắn **50 ms** (nếu bật), **không có tiếng** (tiếng chỉ dùng cho check-in thành công và lỗi, để "ting" luôn nghĩa là đã check-in xong) **[TQ-7]**; **không** dùng hiệu ứng "Đã check-in" (vì chưa check-in – ADR-0015: quét không tự check-in) **[Đề xuất Q7]**.
- **AC-05.2** (lỗi) Mỗi nhóm có tiêu đề + biểu tượng + màu riêng (màu luôn kèm chữ), câu chi tiết giữ như `VERIFY_ERROR_MESSAGES`. Phân loại làm ở web từ mã lỗi / trạng thái API đã có, **không thêm mã lỗi API** (ADR-0034) **[TQ-1, TQ-2, TQ-9]**:

  | Nhóm | Nguồn | Tiêu đề | Kiểu |
  | --- | --- | --- | --- |
  | Mã sai | verify lỗi `INVALID_CHECK_IN_CODE`, `BAD_REQUEST` | "Mã không hợp lệ" | đỏ, dấu X |
  | Mã đã dùng | verify **200** với `status = CHECKED_IN` | "Mã đã dùng" (+ "Đơn này đã check-in lúc HH:mm" – AC-05.3) | xám, biểu tượng thông tin |
  | Đơn đã huỷ | verify **200** với `status = CANCELLED` | "Đơn đã huỷ" | xám, biểu tượng thông tin |
  | Mã đã dùng (phòng hờ) | verify lỗi `CHECK_IN_CODE_UNAVAILABLE` (hiện API verify không trả, giữ ánh xạ phòng hờ) | "Mã đã dùng hoặc đơn đã huỷ" | xám, biểu tượng thông tin |
  | Đơn chưa xác nhận | verify **200** với `status = PENDING` | "Đơn chưa xác nhận" (nút "Check-in" khoá như hiện tại) | cam, đồng hồ |
  | Sai cụm sân | verify lỗi `NOT_FOUND` (chữ ký mã hợp lệ nên 404 chỉ còn nghĩa "ngoài cụm được phân công"; web ánh xạ) | "Đơn không thuộc cụm sân của bạn" | cam, biểu tượng cảnh báo |
  | Sai ngày / hết hạn | verify lỗi `CHECK_IN_CODE_NOT_TODAY`, `CHECK_IN_CODE_EXPIRED` | "Không đúng ngày chơi" / "Mã đã hết hạn" | cam, đồng hồ |
  | Lỗi tạm thời | mạng, 5xx, 429 | "Chưa kiểm tra được mã" | xám, có "Thử lại" |

  "Mã đã dùng", "Đơn đã huỷ", "Đơn chưa xác nhận" tuy là verify 200 nhưng **phản hồi như lỗi** (rung lỗi, tiếng lỗi). Ngoài ra, bấm "Check-in" mà API trả 409 `BOOKING_ALREADY_CHECKED_IN` (người khác vừa check-in trước) → xử lý như AC-05.5. Lỗi rung **2** lần (100 ms – nghỉ 80 ms – 100 ms) nếu bật; tiếng báo lỗi (khác tiếng thành công) nếu bật âm thanh. Đỏ chỉ dùng cho "Mã không hợp lệ" **[Q10]**.
- **AC-05.3** (đơn đã check-in) Xác minh trả 200 với đơn trạng thái "Đã nhận sân" (`CHECKED_IN`) → thẻ tiêu đề "Mã đã dùng", ghi rõ "Đơn này đã check-in lúc HH:mm", màu xám; **không** hiệu ứng thành công, không rung / tiếng thành công (rung / tiếng lỗi nếu bật).
- **AC-05.4** (chưa tới giờ / đã kết thúc) Thẻ đơn có nút "Check-in" bị khoá + "Mở check-in lúc 17:45" hoặc "Đơn đã kết thúc" như hiện tại, kèm biểu tượng đồng hồ; không coi là lỗi, không rung lỗi.
- **AC-05.5** (check-in lỗi) Bấm "Check-in" mà API lỗi (đơn vừa bị huỷ, tài khoản demo, mạng) → câu lỗi trong thẻ như hiện tại, rung lỗi nếu bật, **không** hiệu ứng thành công.
- **AC-05.6** (không có quyền) Khách hàng mở `/staff/scan` → bị chặn như hiện tại; phiên hết hạn → chuyển `/login`. Chức năng này không đổi quyền.
- **AC-05.7** (375px, bàn phím) Kết quả và nút "Quét tiếp" / "Quét mã khác" / "Thử lại" nằm trong màn hình 375px không cần cuộn ngang; mọi nút dùng được bằng Tab / Enter / Space, vùng bấm ≥ 44px; nhập mã tay rồi Enter cho kết quả giống quét camera.

## 2. Quy tắc nghiệp vụ

| Mã | Quy tắc |
| --- | --- |
| BR-01 | **Hai giao diện:** mọi thay đổi kiểm ở **6 tổ hợp** (Mặc định Sáng / Tối, Noel `SITE` Sáng / Tối, Noel `SITE_FX` Sáng / Tối) + mức `TOGGLE`. Sửa **bản mặc định** (lớp gốc); lớp Noel tiếp tục áp lên qua các móc hiện có và chỉ chỉnh vị trí / cỡ cho khớp bố cục mới, không thêm trang trí Noel mới **[Đề xuất Q1, Q2]**. Giữ nguyên các móc: `data-season-slot` (`price-table`, `venue-card`, `venue-cover`, `venue-grid`, `venues-empty`, `page-head`), `data-season-part`, `data-season-deco`; các móc tour `venue-price-table`, `venue-card`, `scan-camera-start`, `scan-manual-code`. Không xoá / làm hỏng trang trí nào của seasonal-themes, noel-nang-cao; test Noel hiện có phải vẫn pass (sửa test chỉ khi bố cục đổi có chủ đích, ghi lý do). Đã duyệt sửa có chủ đích **TC-532, TC-533, TC-534** (noel-nang-cao) vì nhãn "Cao điểm" nay hiện quanh năm (Q6) và hàng bảng giá đổi cấu trúc; ghi lý do trong commit và test-cases.md **[TQ-8]**. |
| BR-02 | **SEO giữ nguyên:** `/`, `/venues`, `/venues/[slug]` vẫn Server Component, `/venues/[slug]` vẫn ISR 300 giây, không gọi `headers()` / `cookies()`; metadata, Open Graph, JSON-LD, sitemap, robots không đổi; bảng giá mọi sân có trong HTML server; một `h1` mỗi trang. Thẻ cụm sân giữ là Server Component. |
| BR-03 | **Hiệu năng:** Lighthouse `/` và `/venues/[slug]` ≥ **90** cả 4 hạng mục, ở giao diện mặc định và Noel `SITE_FX`, Sáng và Tối, **trung vị 3 lần đo trên production** (như noel-nang-cao BR-09). CLS do chức năng này gây ra = **0** (chỉ `opacity` / `translate` / `scale`, khung ảnh giữ tỉ lệ, skeleton cùng chiều cao). JS gửi xuống trang công khai tăng ≤ **5 KB** gzip mỗi trang; `/staff/scan` ≤ **10 KB** gzip. **Không** thêm thư viện hoạt ảnh / âm thanh / confetti (framer-motion, lottie, howler…); dùng CSS, Web Animations, Web Audio, `navigator.vibrate` có sẵn. Âm thanh (nếu dùng file) ≤ **10 KB** mỗi file, chỉ tải ở `/staff/scan` khi công tắc "Âm thanh" bật. |
| BR-04 | **Bảng giá:** dữ liệu và cách nhóm ngày giữ nguyên (`priceTable`, `priceGroupLabel`); giá định dạng `Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' })` → `120.000 ₫` qua `web/src/lib/format.ts`; giờ 24h `05:00 – 17:00`. "Cao điểm" = công thức `peakSlotStarts` hiện có; "Giá tốt" = khung có giá thấp nhất của nhóm, chỉ khi nhóm có ≥ 2 mức giá; nhiều khung cùng mức thì gắn cả. Không đổi API. Bảng giá theo sân đang chọn, đồng bộ hai chiều với lưới giờ; có thêm bộ chọn sân (chip / tab theo sân con, ghi môn) ngay trong khối bảng giá **[Đề xuất Q3]**. |
| BR-05 | **Thẻ:** chỉ dùng dữ liệu đang có (không thêm đánh giá sao, khoảng cách, giảm giá – chưa có dữ liệu). Thẻ làm lại trong đợt này: **thẻ cụm sân** (`/`, `/venues`) và **thẻ kết quả quét** (`/staff/scan`); thẻ khác ngoài phạm vi **[Đề xuất Q4]**. Ảnh giữ 16:10; giữ mẫu "cả thẻ là một link". |
| BR-06 | **Chuyển động:** mỗi hiệu ứng ≤ **0,4 s** (riêng thành công check-in ≤ **1,0 s**), chạy một lần, không lặp vô hạn, không nhấp nháy quá **3 lần / giây** (WCAG 2.3.1). `prefers-reduced-motion: reduce` → không chuyển động, hiện trạng thái cuối (rung / tiếng không phải chuyển động, vẫn theo công tắc). Không hiệu ứng trên phần tử LCP. Không thay đổi hiệu ứng đã nghiệm thu của ui-shell / noel-nang-cao (hiện dần, mũ, hộp quà, confetti). |
| BR-07 | **Âm thanh / rung (`/staff/scan`):** chỉ ở trang này. Có công tắc riêng, lưu localStorage theo thiết bị; mặc định Rung bật, Âm thanh tắt **[Đề xuất Q9]**. Không tự phát khi bị chặn: lỗi phát / không hỗ trợ → bỏ qua im lặng (không `console.error` gây ồn, không toast). Mẫu: thành công rung 200 ms + tiếng "ting"; mã hợp lệ rung 50 ms, **không tiếng** **[TQ-7]**; lỗi 100–80–100 ms + tiếng lỗi. Không phát khi tab đang ẩn. Lần quét đầu trước cử chỉ người dùng có thể không rung – chấp nhận **[TQ-6]**. |
| BR-08 | **Thành công check-in** chỉ khi API check-in trả thành công cho đơn đang xem; xác minh mã thành công **không** phải check-in (ADR-0015, quét không tự check-in). Hiệu ứng không chặn thao tác: "Hoàn tác", "Quét tiếp" bấm được ngay từ khung hình đầu; lớp hiệu ứng `pointer-events: none`, `aria-hidden`. |
| BR-09 | **Truy cập:** mọi thông tin quan trọng có chữ (không chỉ màu / tiếng / rung); chữ và biểu tượng đạt AA (4.5:1 chữ, 3:1 thành phần) ở 6 tổ hợp; thông báo check-in thành công đọc đúng một lần; dùng được bằng bàn phím; vùng bấm ≥ 44px ở 375px. axe 0 lỗi nghiêm trọng trên 3 trang công khai và `/staff/scan`. |
| BR-10 | **375px trước:** không cuộn ngang ở 375px trên mọi màn hình đổi; sau đó mở rộng 640 / 1024 / 1280px. |

**Ngoài phạm vi:** đổi API / database / quyền; thêm dữ liệu cho thẻ (đánh giá, khoảng cách, ưu đãi); thẻ đơn `/account/bookings`, thẻ việc Kanban, thẻ chỉ số `/admin`, thẻ khu admin khác; trang trí Noel mới hoặc chủ đề Tết; tự check-in khi quét; hiệu ứng ở hộp check-in của `/staff` (lịch sân) **[Đề xuất Q11]**; âm thanh / rung ở trang khác; bảng giá trang admin `/admin/pricing`; dark mode / PWA mới.

## 3. Sơ đồ luồng

```mermaid
flowchart TD
    A[Mở /staff/scan] --> B{Đã đăng nhập, là Nhân viên / Quản lý?}
    B -- Chưa đăng nhập --> B1[Chuyển /login rồi quay lại]
    B -- Khách hàng --> B2[Bị chặn như hiện tại]
    B -- Có --> C[Bật camera hoặc nhập mã tay]
    C --> D[Gửi mã xác minh]
    D --> E{Kết quả xác minh}
    E -- Mã sai --> E1[Đỏ, dấu X: Mã không hợp lệ + rung lỗi / tiếng lỗi nếu bật]
    E -- CHECK_IN_CODE_UNAVAILABLE phòng hờ --> E2[Xám: Mã đã dùng hoặc đơn đã huỷ]
    E -- NOT_FOUND: sai cụm sân --> E3[Cam: Đơn không thuộc cụm sân của bạn]
    E -- Sai ngày / hết hạn --> E4[Cam, đồng hồ: Không đúng ngày chơi / Mã đã hết hạn]
    E -- Lỗi mạng / máy chủ --> E5[Chưa kiểm tra được mã + Thử lại] --> D
    E1 & E2 & E3 & E4 --> R[Quét mã khác] --> C
    E -- 200 --> G{Trạng thái đơn / giờ check-in}
    G -- CHECKED_IN --> G1[Xám: Mã đã dùng + Đơn này đã check-in lúc HH:mm, rung / tiếng lỗi]
    G -- CANCELLED --> G3[Xám: Đơn đã huỷ, rung / tiếng lỗi]
    G -- PENDING --> G4[Cam: Đơn chưa xác nhận, nút khoá, rung / tiếng lỗi]
    G -- CONFIRMED --> F[Thẻ đơn + nhãn Mã hợp lệ, rung 50 ms nếu bật, không tiếng]
    F --> F1{Giờ check-in}
    F1 -- Chưa tới giờ / đã kết thúc --> G2[Nút khoá + giờ mở check-in]
    F1 -- Đủ điều kiện --> H[Nhân viên bấm Check-in]
    H --> I{API check-in}
    I -- Lỗi, gồm 409 BOOKING_ALREADY_CHECKED_IN --> I1[Câu lỗi trong thẻ, rung lỗi nếu bật, không hiệu ứng]
    I -- Thành công --> J{Giảm chuyển động?}
    J -- Có --> J1[Dấu tích tĩnh + Đã check-in]
    J -- Không --> J2[Dấu tích vẽ + vòng lan ≤ 1,0 s]
    J1 & J2 --> K[Đọc 1 lần: Đã check-in đơn #000123 – tên khách; focus tới Quét tiếp; rung 200 ms / tiếng nếu bật; toast Hoàn tác 15 giây]
    K --> L{Thao tác}
    L -- Hoàn tác --> L1[Thẻ về Đã xác nhận, không phát lại hiệu ứng]
    L -- Quét tiếp --> C
    G1 & G2 & G3 & G4 --> R
```

## 4. Câu hỏi mở

**Đã chốt 2026-12-15:** chủ dự án duyệt **Q1–Q12 theo đề xuất** (mục 1–3 viết theo đề xuất, chỗ đánh dấu **[Đề xuất Qn]** nay là quyết định đã chốt) và **TQ-1..TQ-9** trong design.md theo đề xuất (đã đưa vào AC-01.5, AC-04.2, AC-04.3, AC-05.1, AC-05.2, AC-05.3, BR-01, BR-07, sơ đồ luồng). Không còn câu hỏi mở.

- [x] **Q1 – Sửa bản mặc định, bản Noel hay cả hai?** **Đã chốt: theo đề xuất.** Đề xuất: **sửa bản mặc định** (bố cục, cỡ chữ, nhãn, thẻ, hiệu ứng) và **giữ lớp Noel đang có** áp lên trên, chỉ chỉnh vị trí / cỡ của viền kẹo gậy, ruy băng, mũ Santa cho khớp bố cục mới; kiểm cả 6 tổ hợp. Lý do: đang mùa Noel nên chủ dự án thấy ngay bản Noel, sau 06/01 bản mặc định vẫn đẹp. Phương án khác: (a) chỉ sửa bản mặc định, tạm chấp nhận bản Noel lệch nhẹ đến 06/01 (ít việc nhất, nhưng 3 tuần tới người xem thấy bản lệch); (b) thiết kế lại cả bản Noel cho bảng giá / thẻ (thêm hình mới, thêm việc và rủi ro hỏng phần Noel đã nghiệm thu).
- [x] **Q2 – Trang trí Noel cho hiệu ứng check-in?** **Đã chốt: theo đề xuất.** Đề xuất: **không** – `/staff/scan` dùng chung hiệu ứng dấu tích xanh ở cả hai giao diện (noel-nang-cao BR-10: khu `/staff` không chuyển động mới, không trang trí trong khung camera). Phương án khác: trong mùa Noel thêm vài bông tuyết / ngôi sao nhỏ quanh dấu tích ở mức `SITE_FX` (vui hơn, nhưng sửa quy tắc BR-10 đã chốt).
- [x] **Q3 – Bảng giá dạng gì?** **Đã chốt: theo đề xuất.** Đề xuất: **(A) thẻ theo nhóm ngày**, mỗi khung giờ một hàng, giá to 18px đậm, nhãn "Cao điểm" / "Giá tốt", kèm bộ chọn sân (chip theo sân con, ghi môn) ngay trong khối bảng giá, đồng bộ với lưới giờ. Phương án khác: (B) **bảng ma trận** khung giờ × nhóm ngày (so sánh ngày thường / cuối tuần nhanh, nhưng ở 375px phải cuộn ngang hoặc gập); (C) **tab theo môn** rồi đến sân (hợp cụm nhiều môn, thêm một tầng bấm); (D) thanh dòng thời gian 05:00–22:00 tô màu theo giá (trực quan nhất nhưng khó đọc giá chính xác, khó cho trình đọc màn hình).
- [x] **Q4 – Thẻ nào làm lại?** **Đã chốt: theo đề xuất.** Đề xuất: **thẻ cụm sân** (`/`, `/venues`) và **thẻ kết quả quét** (`/staff/scan`, gắn với US-04/05). Thẻ cụm sân: ảnh 16:10, chip môn và "Còn 3 sân trống tối nay" thành nhãn nổi trên mép dưới ảnh, tên to hơn, hàng cuối "Từ 120.000 ₫/giờ" + chữ "Xem sân →". Phương án khác: thêm thẻ đơn ở `/account/bookings` (đang có kiểu vé Noel, dễ đụng), thẻ việc Kanban, thẻ chỉ số `/admin` (mỗi loại thêm khoảng 15–20% khối lượng).
- [x] **Q5 – Bố cục trang `/venues/[slug]`?** **Đã chốt: theo đề xuất.** Đề xuất: ≥ 1024px chia **2 cột**: trái là thông tin + lưới giờ, phải là **bảng giá dính** (sticky) khi cuộn; < 1024px giữ một cột (thông tin → lưới giờ → bảng giá) và thêm link "Xem bảng giá" ở đầu trang. Phạm vi "bố cục hợp lý hơn" chỉ gồm `/venues/[slug]`; `/` và `/venues` chỉ đổi thẻ + khoảng cách. Phương án khác: (a) chuyển bảng giá lên **trên** lưới giờ (đơn giản, nhưng đẩy lưới giờ – việc chính – xuống dưới); (b) bảng giá trong tab "Lịch trống / Bảng giá" (gọn, nhưng nội dung tab ẩn vẫn phải có trong HTML cho SEO); (c) giữ vị trí cũ, chỉ làm đẹp.
- [x] **Q6 – Nhãn "Cao điểm" quanh năm?** **Đã chốt: theo đề xuất.** Đề xuất: **có** – hiện "Cao điểm" và "Giá tốt" ở cả giao diện mặc định (hiện "Cao điểm" chỉ có trong Noel); Noel giữ kiểu ruy băng. Phương án khác: giữ "Cao điểm" chỉ trong Noel, ngoài mùa không nhãn; hoặc chỉ "Cao điểm", không "Giá tốt".
- [x] **Q7 – "Quét thành công" là lúc nào?** **Đã chốt: theo đề xuất.** Đề xuất: hiệu ứng lớn + "Đã check-in" khi **check-in thành công** (bấm nút, API 200); lúc **xác minh mã** chỉ có tín hiệu nhẹ "Mã hợp lệ" (viền xanh dương, rung 50 ms). Lý do: theo ADR-0015 quét không tự check-in; báo "thành công" lúc mới quét dễ khiến nhân viên quên bấm Check-in. Phương án khác: (a) hiệu ứng lớn ngay khi xác minh được mã, check-in chỉ toast như cũ; (b) đổi luồng thành **quét là tự check-in** khi đơn đủ điều kiện (nhanh nhất ở cổng, nhưng đổi quyết định ADR-0015, cần Tech Lead + review bảo mật, khó hoàn tác nhầm).
- [x] **Q8 – Mức "hoành tráng" của hiệu ứng thành công?** **Đã chốt: theo đề xuất.** Đề xuất: **vừa** – dấu tích xanh vẽ ra + một vòng lan, ≤ 1,0 s, nằm trong thẻ (không phủ toàn màn hình), không confetti. Phương án khác: (a) **nhẹ** – chỉ đổi màu thẻ + dấu tích tĩnh; (b) **mạnh** – phủ xanh toàn màn hình 0,6 s rồi thu về thẻ + confetti nhỏ (dễ thấy từ xa khi cầm máy ở cổng, nhưng che thông tin, nặng hơn, cần cẩn thận nhấp nháy).
- [x] **Q9 – Âm thanh, rung mặc định?** **Đã chốt: theo đề xuất.** Đề xuất: **Rung bật, Âm thanh tắt** mặc định, có 2 công tắc trên trang, lưu theo thiết bị; tiếng tạo bằng Web Audio (không tải file). Phương án khác: (a) âm thanh bật mặc định (quầy ồn dễ nghe, nhưng lần đầu có thể bị trình duyệt chặn và gây giật mình); (b) không làm âm thanh, chỉ rung; (c) không âm thanh, không rung.
- [x] **Q10 – Màu cho từng loại lỗi?** **Đã chốt: theo đề xuất.** Đề xuất: theo bảng AC-05.2 – đỏ chỉ cho "Mã không hợp lệ"; "Mã đã dùng" kiểu thông tin (xám / xanh dương); "Sai cụm sân", "Sai ngày / hết hạn" màu cam cảnh báo. Phương án khác: mọi lỗi cùng màu đỏ, chỉ khác tiêu đề + biểu tượng (đơn giản hơn, kém phân biệt hơn).
- [x] **Q11 – Check-in ở `/staff` (lịch sân) có hiệu ứng không?** **Đã chốt: theo đề xuất.** Đề xuất: **không** – chỉ `/staff/scan` như yêu cầu gốc; hộp check-in ở `/staff` giữ toast "Hoàn tác" như hiện tại. Phương án khác: dùng chung thành phần hiệu ứng cho cả hộp check-in ở `/staff` (đồng nhất, thêm khoảng 10% khối lượng và test).
- [x] **Q12 – Thời điểm merge trong mùa Noel?** **Đã chốt: theo đề xuất.** Đề xuất: làm và merge ngay khi nghiệm thu đạt ở cả 6 tổ hợp, nghiệm thu ưu tiên xem bản Noel (đang hiện thật) rồi bật "Tắt" ở `/admin/settings` để xem bản mặc định. Phương án khác: làm xong nhưng giữ PR, merge sau 06/01 như hẹn ban đầu (an toàn cho phần Noel nhưng chủ dự án không thấy kết quả trong mùa).
