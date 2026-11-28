# Đợt 3 – Luồng đặt sân

Cập nhật: 2026-11-28. Chủ dự án chọn làm đủ 5 mục của đợt 3 (mục 5, 6, 7, 8 và phần "số sân trống tối nay" của mục 3 trong danh sách 20 mục). Không vẽ lại Figma; chỗ lệch so với `docs/features/booking/ui-design.md` và `venue-browse/ui-design.md` ghi vào mục 4.

Đã có sẵn (không làm lại): thanh dính đáy trên điện thoại có nút "Xác nhận đặt sân" (`confirm-bar.tsx`), khối thành công sau khi đặt (`booking-success.tsx`, `recurring-success.tsx`), API lưới giờ trống `GET /api/venues/:slug/availability?date=`.

## 1. Thay đổi API: số sân trống tối nay

Mở rộng `GET /api/venues` (danh sách cụm sân, dùng ở trang chủ và `/venues`). Mỗi cụm thêm:

```jsonc
{ "freeCourtsTonight": 3 }   // hoặc null
```

Định nghĩa (một chỗ trong code, có test):
- **"Tối nay"** = khung 17:00–22:00 giờ VN của **hôm nay**, giao với giờ mở cửa của cụm.
- Một sân con được tính là **trống tối nay** khi sân đang hoạt động và còn ít nhất **một khoảng trống liền 60 phút** trong khung trên, bắt đầu ở mốc 30 phút (`:00` / `:30`), **bắt đầu không sớm hơn bây giờ** (làm tròn lên mốc 30 phút kế tiếp). Đơn `CANCELLED` không chiếm chỗ (giống quy tắc chống trùng).
- Khoảng 60 phút phải **có giá trọn vẹn** theo bảng giá của sân cho ngày hôm nay; chạm phần chưa có giá thì không tính là trống (giống ô `UNAVAILABLE` của lưới giờ trống, khách mở ra đặt được). Chủ dự án chọn 2026-11-28.
- Khi danh sách đang lọc theo môn (`sportId`) thì chỉ đếm sân con của môn đó.
- `null` khi khung tối nay của cụm không còn khoảng 60 phút nào có thể bắt đầu (đã quá 21:00, hoặc cụm đóng cửa trước 18:00) – giao diện không hiện dòng này. `0` khi còn khung nhưng mọi sân đã kín.
- Hiệu năng: **một câu truy vấn** lấy đơn tối nay của mọi sân con thuộc các cụm trong trang kết quả (index `courtId, startAt, endAt`), tính trong bộ nhớ; không truy vấn theo từng cụm.
- Không đổi quyền (công khai), không đổi query string, các trường cũ giữ nguyên. Cập nhật OpenAPI, Postman, `docs/features/venue-browse/design.md` (ghi "mở rộng ở ui-polish đợt 3").
- Số liệu có thể cũ tối đa bằng thời gian cache của trang công khai; giao diện ghi "còn n sân trống tối nay", không hứa chắc chắn.

## 2. Giao diện

| # | Mục | Cách làm |
| --- | --- | --- |
| 5 | Thanh tiến trình | Trên `/booking/new`: 3 bước "Chọn giờ → Xác nhận → Xong". Bước hiện tại có `aria-current="step"`; chữ + số thứ tự, không chỉ màu. Mobile 375px một hàng gọn |
| 6 | Thanh tóm tắt dính đáy (mobile) | Mở rộng `confirm-bar` hiện có: thêm một dòng tóm tắt "Sân 1 · T3 02/12 · 18:00–19:30" phía trên tổng tiền + nút. Không che nội dung cuối trang (đệm đáy bằng chiều cao thanh), tôn trọng `env(safe-area-inset-bottom)` |
| 7 | Trang đặt thành công | Mở rộng `booking-success` (và `recurring-success` nếu hợp): dấu tích, **mã đơn** (dạng `#000123` từ `id`), nút **"Thêm vào lịch"** tải file `.ics` (tạo phía trình duyệt, giờ UTC `Z`, `UID` ổn định theo mã đơn, tên sân + địa chỉ cụm trong `LOCATION`, chuỗi định kỳ: một file nhiều `VEVENT` hoặc `RRULE` – chọn cách đúng với dữ liệu thật), nút **"Chỉ đường"** mở Google Maps tìm theo địa chỉ cụm (`https://www.google.com/maps/search/?api=1&query=<địa chỉ mã hoá>`, `target="_blank"` + `rel="noopener noreferrer"`), nút **"Xem đơn của tôi"**. Hàm tạo `.ics` là hàm thuần có test (escape `,` `;` `\` xuống dòng, gập dòng 75 ký tự) |
| 8 | Gợi ý giờ khi bị trùng | Khi API trả `409 BOOKING_CONFLICT` (đặt một lần): lấy lại lưới giờ trống của ngày đó (API sẵn có) và hiện tối đa **3 gợi ý gần giờ đã chọn nhất**, cùng thời lượng: ưu tiên cùng sân, sau đó sân khác cùng môn cùng giờ. Bấm gợi ý → điền sẵn sân / giờ vào form (vẫn phải bấm Xác nhận). Không có gợi ý → giữ thông báo cũ kèm link "Xem lịch sân". Hàm chọn gợi ý là hàm thuần có test. Không áp dụng cho đặt định kỳ (đã có danh sách ngày trùng) |
| 3b | Số sân trống tối nay trên thẻ cụm sân | Dòng nhỏ trên `venue-card`: "Còn 3 sân trống tối nay" (màu `--primary`), `0` → "Tối nay đã kín sân" (chữ phụ), `null` hoặc thiếu trường → không hiện. Không đổi chiều cao thẻ giữa các thẻ trong cùng hàng (lưới `h-full`) |

Ràng buộc chung: 4 trạng thái giữ nguyên; tiền / ngày / giờ qua `web/src/lib/format.ts`, giờ VN; thông báo tiếng Việt; axe 0 lỗi ở 375 / 1024 / 1440px; không cuộn ngang; Lighthouse `/` và `/venues/[slug]` vẫn ≥ 90.

## 3. Chia việc

- **Backend** (`api/`): mục 1 + test tích hợp (sân trống / kín / đơn huỷ không chiếm / đơn chồng một phần chỉ còn 30 phút → không tính / lọc môn / sân ngừng không tính / trước 17:00 / sau 21:00 → `null` / cụm đóng cửa 18:00 → `null` / giờ mở cửa cắt khung) và test số câu truy vấn không tăng theo số cụm.
- **Frontend** (`web/`): mục 2 (trường `freeCourtsTonight` optional để chạy được khi API chưa có), test Vitest, Playwright + axe, ảnh chụp trước / sau, Lighthouse lại 2 trang.

## 4. Lệch so với Figma đã duyệt

Đã làm xong phần giao diện (2026-11-28). Figma không vẽ lại ở đợt này, nên các điểm dưới đây là chỗ làm khác bản Figma cũ hoặc chỗ design chưa nói rõ:

- **Thanh tiến trình** (mới, không có trên Figma): nằm giữa đầu trang và form. Bước 2 "Xác nhận" thành bước hiện tại ngay khi khách chọn xong giờ bắt đầu (form chỉ có một màn hình, không có màn "xác nhận" riêng); bước 1 đã qua có dấu tích. Trang thành công ở bước 3.
- **Thanh dính đáy**: giữ `sticky bottom-0` như cũ (không đổi sang `fixed`) nên tự nó không che nội dung cuối trang, không cần thêm đệm. Dòng tóm tắt thêm phía trên "Tổng", cắt bằng dấu "…" khi quá dài; chưa chọn giờ thì ghi "Chưa chọn giờ bắt đầu" để chiều cao thanh không nhảy. Đặt định kỳ: "Sân 1 · từ T3 01/12 · 18:00–19:30". Ví dụ "T3 02/12" trong bảng mục 2 chỉ là minh hoạ: 02/12/2026 là thứ Tư.
- **Mã đơn** (chủ dự án chọn đồng bộ 2026-11-28): mọi chỗ hiện mã đơn dùng `formatBookingCode` → `#000123`: trang thành công, từng buổi của chuỗi, "Đơn của tôi", hộp thoại và toast huỷ, danh sách / chi tiết / huỷ đơn ở admin, chi tiết và check-in ở `/staff`, đơn gắn với công việc. Mã chuỗi định kỳ vẫn ghi "Chuỗi #12" (không phải mã đơn).
- **Trang thành công trên máy tính** (chủ dự án duyệt 2026-11-28): thanh tiến trình và khối thành công nằm chung một cột 560px đặt giữa (trước đây khối lệch trái, thanh tiến trình trải hết bề ngang). Tiêu đề trang vẫn căn trái như bước 1–2.
- **.ics của chuỗi định kỳ**: chọn nhiều `VEVENT` (mỗi buổi chưa huỷ một sự kiện, UID theo mã buổi) thay vì `RRULE`, vì từng buổi có thể bị huỷ lẻ và API đã trả sẵn danh sách buổi.
- **Gợi ý giờ**: khối "Giờ trống gần nhất" nằm trong cột chính, ngay dưới phần "Giờ bắt đầu" (cả mobile lẫn desktop), không nằm trong khối báo lỗi, để không làm thanh dính đáy cao thêm; tự cuộn tới khối khi có gợi ý. Thứ tự đúng như design: cùng sân (gần giờ đã chọn nhất) trước, rồi sân khác cùng môn đúng giờ, rồi sân khác giờ gần nhất. Hệ quả: nếu cùng sân còn đủ 3 giờ trống thì không thấy sân khác. Không có gợi ý: câu cũ kèm link "Xem lịch sân →" (trang cụm sân đúng ngày).
- **Số sân trống tối nay**: dòng nằm giữa chip môn và dòng giá. Màu chữ `--primary` (axe 0 lỗi tương phản ở 375 / 1024 / 1440px).
