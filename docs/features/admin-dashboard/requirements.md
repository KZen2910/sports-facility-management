# Yêu cầu: Trang tổng quan admin

- **Slug:** `admin-dashboard` · **Trạng thái:** Đã duyệt (2026-11-26, cùng [design.md](design.md); Q1–Q14 chốt theo đề xuất; Q-QA-01..08 của QA chốt 2026-11-26 theo đề xuất – mục 5) · **Màn hình:** `/admin` (mục 3 `docs/plan.md` "Admin – Tổng quan"; bước 13 `docs/roadmap.md`; màn hình chính → Figma "Tổng quan admin")
- **Liên quan:** bảng `bookings` (`totalPrice` `Decimal(12,0)`, `status`, `startAt` / `endAt` UTC, `createdAt`, `cancelledAt`); giờ mở cửa cụm `openTime` / `closeTime` (venues BR-04, tối đa `24:00`, không qua nửa đêm – ADR-0004); cụm / sân con ngừng hoạt động (ADR-0003); đơn mới là `CONFIRMED`, `PENDING` để dành cho bản 2 (booking BR-08); tuần bắt đầu Thứ Hai (admin-bookings Q13); việc quá hạn (tasks BR-08); tài khoản demo (admin-bookings BR-15, people BR-12). Trang `/admin` hiện là trang tạm `ComingSoon` – bước này thay thế.
- Ví dụ dưới đây lấy "bây giờ" là **Thứ Năm 26/11/2026 10:00 giờ VN**: tuần này 23/11 – 29/11, tháng này 01/11 – 30/11.

## 1. User story và tiêu chí chấp nhận

### US-01: Xem doanh thu hôm nay / tuần này / tháng này
**Là** Quản lý, **tôi muốn** mở `/admin` là thấy ngay doanh thu và số đơn của hôm nay, tuần này, tháng này **để** biết tình hình kinh doanh mà không phải cộng tay ở danh sách đơn.

- **AC-01.1** Given hôm nay có đơn A `CONFIRMED` 300.000 ₫ (18:00), đơn B `CHECKED_IN` 450.000 ₫ (07:00), đơn C `CANCELLED` 200.000 ₫ When Quản lý mở `/admin` Then thấy `h1` "Tổng quan", thẻ "Hôm nay" ghi **750.000 ₫** và "2 đơn" (C không tính – BR-02, BR-03). Thẻ "Tuần này" (23/11 – 29/11) và "Tháng này" (01/11 – 30/11) tính cùng cách, **gồm cả đơn đã đặt cho những ngày còn lại của kỳ** (Q1, Q2).
- **AC-01.2** Mỗi thẻ có dòng so sánh với kỳ trước cùng loại (hôm qua / tuần trước / tháng trước, cả kỳ): tăng → "▲ 12% so với tuần trước", giảm → "▼ 5% …", thay đổi khác 0 nhưng làm tròn ra 0% → "▲ dưới 1% …" / "▼ dưới 1% …", bằng đúng → "Không đổi"; kỳ trước 0 ₫ và kỳ này > 0 → "Kỳ trước chưa có doanh thu" (không chia cho 0). Mũi tên luôn kèm chữ, không chỉ dùng màu (BR-04, Q3).
- **AC-01.3** Dưới mỗi số tiền có ghi chú "Tạm tính theo ngày chơi, gồm đơn chưa diễn ra" (bản 1 trả tiền tại sân – Q1).
- **AC-01.4** (rỗng) Kỳ không có đơn → thẻ ghi `0 ₫`, "0 đơn" (không coi là lỗi). Hệ thống chưa có cụm sân nào → thay toàn trang bằng "Chưa có cụm sân" kèm link "Thêm cụm sân" tới `/admin/venues`.
- **AC-01.5** (tải / lỗi) Đang tải → skeleton 3 thẻ; lỗi → "Không tải được số liệu doanh thu" kèm nút "Thử lại"; khối khác trên trang vẫn hiện nếu tải được (BR-11).
- **AC-01.6** (không có quyền) Chưa đăng nhập → `/login`, đăng nhập xong quay lại `/admin` (kể cả `?venueId=`). Khách hàng / Nhân viên mở `/admin` → trang "Không có quyền"; gọi thẳng API thống kê → 403, không trả số liệu (BR-01).

### US-02: Xem số đơn trong ngày
**Là** Quản lý, **tôi muốn** biết hôm nay có bao nhiêu đơn sẽ chơi, đã nhận sân, mới đặt và bị huỷ **để** nắm nhanh hoạt động trong ngày.

- **AC-02.1** Given hôm nay có 8 đơn chưa huỷ chơi trong ngày (3 đã nhận sân), 5 đơn được tạo hôm nay (cho bất kỳ ngày chơi nào), 2 đơn bị huỷ trong hôm nay When mở `/admin` Then khối "Hôm nay" hiện: "Đơn chơi hôm nay **8**", "Đã nhận sân **3**", "Mới đặt hôm nay **5**", "Đã huỷ hôm nay **2**" (BR-05).
- **AC-02.2** Khối "Sắp diễn ra hôm nay" liệt kê tối đa **5** đơn chưa huỷ, chưa nhận sân, có `startAt ≥ bây giờ` trong hôm nay, sắp theo giờ bắt đầu: `18:00 – 19:30 · Cụm Ánh Dương – Sân 1 · Nguyễn Văn An`. Đơn đã tới giờ bắt đầu mà chưa nhận sân **không** hiện ở khối này (Nhân viên theo dõi ở `/staff` – TL-7). Bấm một dòng → `/admin/bookings?bookingId=<id>`; link "Xem tất cả" → `/admin/bookings?from=<hôm nay>&to=<hôm nay>` (thêm `&venueId=` khi đang lọc cụm – TL-10). Không có → "Không còn đơn nào sắp diễn ra hôm nay" (Q8).
- **AC-02.3** (tài khoản demo) Khối này chỉ hiện họ tên khách, **không** hiện số điện thoại / email cho mọi người xem, nên không cần che (BR-10).

### US-03: Xem tỷ lệ lấp đầy theo khung giờ
**Là** Quản lý, **tôi muốn** thấy biểu đồ tỷ lệ lấp đầy theo từng khung giờ **để** biết giờ nào vắng, giờ nào kín mà điều chỉnh giá hoặc khuyến mãi.

- **AC-03.1** Given cụm "Ánh Dương" có 2 sân con đang hoạt động, mở 06:00 – 22:00, khoảng "7 ngày gần nhất" (20/11 – 26/11) When chọn cụm này Then biểu đồ cột có 16 cột `06:00`, `07:00` … `21:00`; cột `18:00` có tổng 630 phút đã đặt trên sức chứa 2 × 60 × 7 = 840 phút → **75%** (BR-06). Trên cùng biểu đồ ghi tỷ lệ chung cả ngày của khoảng, ví dụ "Lấp đầy trung bình 42%". Khung giờ không cụm nào đang xét mở cửa (ví dụ cụm A 06–12, cụm B 14–22 → khung `12:00`, `13:00`) vẫn hiện trên trục với chữ "Đóng cửa", không vẽ thanh, không tính vào trung bình (TL-6).
- **AC-03.2** Ô chọn khoảng "7 ngày gần nhất" (mặc định) / "30 ngày gần nhất"; khoảng tính tới hết hôm nay, gồm đơn đã đặt cho phần còn lại của hôm nay (BR-07, Q4). Đổi khoảng → biểu đồ tải lại, khoảng nằm trên URL (`?range=7` / `?range=30`).
- **AC-03.3** Đơn nằm một phần trong khung giờ chỉ tính phần giao (ví dụ đơn 18:30 – 19:30 cộng 30 phút vào `18:00` và 30 phút vào `19:00`). Đơn `CANCELLED`, đơn trên sân con / cụm đã ngừng hoạt động không tính; phần đơn nằm ngoài giờ mở cửa hiện tại không tính; tỷ lệ mỗi cột không vượt 100% (BR-06, Q6).
- **AC-03.4** (a11y) Dưới biểu đồ có nút "Xem dạng bảng" mở bảng `Khung giờ | Đã đặt (giờ) | Sức chứa (giờ) | Tỷ lệ`; mỗi cột biểu đồ có nhãn % đọc được bằng trình đọc màn hình; cột < 30% (so trên tỷ lệ **đã làm tròn** đang hiển thị: 29% là vắng, 30% không; khung có sức chứa mà 0% cũng là vắng; khung "Đóng cửa" không phải vắng – Q-QA-03) tô màu "vắng" và có chú thích chữ, không chỉ dùng màu (BR-09).
- **AC-03.5** (375px) Trên điện thoại biểu đồ chuyển thành **thanh ngang**, mỗi dòng một khung giờ (`18:00 ▇▇▇▇▇▇ 75%`), không cuộn ngang trang (BR-09, Q9).
- **AC-03.6** (rỗng / tải / lỗi) Khoảng không có đơn → biểu đồ đủ cột 0% kèm "Chưa có đơn nào trong khoảng này", dòng "Lấp đầy trung bình 0%" vẫn hiện; không có sân con đang hoạt động (trong cụm đã chọn hoặc toàn hệ thống) → "Chưa có sân con đang hoạt động" thay cho biểu đồ, ẩn dòng trung bình (Q-QA-07); đang tải → skeleton biểu đồ; lỗi → "Không tải được tỷ lệ lấp đầy" kèm "Thử lại".

### US-04: Lọc theo cụm sân và làm mới
**Là** Quản lý, **tôi muốn** xem số liệu của một cụm sân hoặc tất cả **và** làm mới khi cần **để** so sánh từng cụm.

- **AC-04.1** Given có 3 cụm When chọn "Cụm Sao Mai" ở ô "Cụm sân" Then mọi khối (doanh thu, số đơn hôm nay, sắp diễn ra, lấp đầy) chỉ tính đơn của sân con thuộc cụm đó; URL thành `/admin?venueId=2`; tải lại hoặc gửi link giữ nguyên. Mặc định "Tất cả cụm sân". Ô chọn liệt kê cụm đang hoạt động trước, sau đó cụm ngừng hoạt động có nhãn "Ngừng hoạt động" (BR-08).
- **AC-04.2** (URL sai) `?venueId=abc`, `?range=15` → giao diện bỏ tham số sai, dùng mặc định; `venueId` không tồn tại → dùng "Tất cả cụm sân" kèm báo "Không tìm thấy cụm sân, đang hiện tất cả". Gọi thẳng API: sai định dạng → 400; cụm không tồn tại → 404 `VENUE_NOT_FOUND` (BR-08, Q12, TL-2).
- **AC-04.3** Góc trên có "Cập nhật lúc 10:00" và nút "Làm mới" (có `aria-label`); bấm → tải lại mọi khối, nút khoá khi đang tải. Trang **không** tự cập nhật real-time (BR-11).

### US-05: Thấy việc cần chú ý và đi nhanh tới trang quản lý
**Là** Quản lý, **tôi muốn** thấy số việc quá hạn và có lối tắt tới các trang quản lý **để** không bỏ sót việc và thao tác nhanh.

- **AC-05.1** Given có 3 việc có hạn, `dueAt < bây giờ`, chưa Xong When mở `/admin` Then thẻ "Việc quá hạn **3**" màu đỏ kèm chữ, bấm → `/admin/tasks?due=overdue` (bộ lọc việc quá hạn đã có – TL-10). 0 việc → "Không có việc quá hạn". Số này luôn tính toàn hệ thống, **không** theo bộ lọc cụm (BR-12, Q10).
- **AC-05.2** Khối "Truy cập nhanh" có link tới Đơn đặt sân, Lịch tổng, Công việc, Cụm sân, Bảng giá, Nhân viên, Khách hàng; mỗi link có chữ (không chỉ icon), vùng bấm ≥ 44px.

## 2. Quy tắc nghiệp vụ

| Mã | Quy tắc |
| --- | --- |
| BR-01 | **Quyền:** mọi API thống kê dùng `requireAuth` + `requireRole(ADMIN)`; chưa đăng nhập → 401, vai trò khác → 403. Chỉ đọc, không có thao tác ghi. Trang `/admin` có `robots: { index: false }` (layout `/admin` đã có). Response `Cache-Control: no-store` (có họ tên khách ở khối sắp diễn ra). |
| BR-02 | **Đơn được tính doanh thu:** `status ∈ {CONFIRMED, CHECKED_IN}`. `CANCELLED` không tính. `PENDING` không tính (bản 1 không tạo; bản 2 là giữ chỗ chờ thanh toán) (Q1). Số tiền là `totalPrice` đã lưu lúc đặt, không tính lại theo bảng giá hiện tại. |
| BR-03 | **Kỳ tính theo ngày chơi giờ VN:** đơn thuộc kỳ khi `startAt` nằm trong `[00:00 ngày đầu, 24:00 ngày cuối)` giờ Asia/Ho_Chi_Minh (Q2). Hôm nay = ngày lịch VN hiện tại; tuần này = **Thứ Hai – Chủ Nhật** chứa hôm nay; tháng này = ngày 1 – ngày cuối tháng lịch. Mỗi kỳ tính **trọn kỳ** (gồm đơn đã đặt cho những ngày còn lại). Đơn không qua nửa đêm (giờ đóng tối đa `24:00`), nên mỗi đơn thuộc đúng một ngày. Đơn của sân / cụm đã ngừng hoạt động **vẫn tính** doanh thu (đơn đã diễn ra hoặc vẫn giữ). |
| BR-04 | **So sánh kỳ trước:** hôm qua / tuần trước (Thứ Hai – Chủ Nhật) / tháng trước (trọn tháng, dù khác số ngày). `% = (kỳ này − kỳ trước) / kỳ trước × 100`, làm tròn số nguyên `ROUND_HALF_UP` (xa số 0: −4,5 → −5); chiều tăng / giảm lấy theo số chính xác, nên thay đổi khác 0 mà làm tròn ra 0 hiện "▲ / ▼ dưới 1%", "Không đổi" chỉ khi bằng đúng (TL-5); kỳ trước = 0 → không tính % (AC-01.2). % rất lớn hiện đủ số có ngăn nghìn kiểu Việt Nam ("▲ 23.900% so với tháng trước"), không rút gọn (Q-QA-05). Tính bằng `Decimal`, không dùng `Float`; API trả tiền dạng chuỗi số nguyên VND (Tech Lead chốt định dạng) (Q3). |
| BR-05 | **Số đơn hôm nay:** "Đơn chơi hôm nay" = đơn chưa huỷ (`PENDING`, `CONFIRMED`, `CHECKED_IN`) có `startAt` trong hôm nay; "Đã nhận sân" = trong số đó `CHECKED_IN`; "Mới đặt hôm nay" = đơn có `createdAt` trong hôm nay, mọi trạng thái, mọi ngày chơi (mỗi buổi của chuỗi định kỳ đếm 1 đơn); "Đã huỷ hôm nay" = đơn có `cancelledAt` trong hôm nay (khách tự huỷ hoặc Quản lý huỷ hộ) (Q7). Lọc cụm áp cho cả 4 số. Đơn trên sân con / cụm đã ngừng hoạt động **vẫn tính** ở 4 số này và khối "Sắp diễn ra" (đơn còn giữ, khách vẫn tới), không gắn nhãn riêng (Q-QA-02). Ghi chú: "n đơn" ở thẻ doanh thu "Hôm nay" bỏ `PENDING` (BR-02) còn "Đơn chơi hôm nay" tính `PENDING`; bản 1 không tạo `PENDING` nên hai số luôn bằng nhau – giữ nguyên ở bản 1, **bản 2** (giữ chỗ VNPay) xem lại nhãn, ví dụ "n đơn đã xác nhận" (Q-QA-08). |
| BR-06 | **Tỷ lệ lấp đầy khung giờ h** (khung 60 phút `[h:00, h+1:00)` giờ VN) = Σ số phút giao giữa đơn chưa huỷ (`PENDING`, `CONFIRMED`, `CHECKED_IN`) và khung h, chỉ phần nằm trong giờ mở cửa hiện tại của cụm ÷ Σ số phút cụm mở cửa trong khung h × số sân con đang hoạt động × số ngày của khoảng. Chỉ tính sân con `isActive` thuộc cụm `isActive` (cả tử và mẫu – Q6). Cụm mở `06:30` → khung `06:00` chỉ có 30 phút sức chứa mỗi sân. Mỗi khung tối đa 100%; làm tròn số nguyên **nửa lên** (74,5% → 75%; dưới 0,5% hiện "0%", từ 99,5% hiện "100%"; không dùng "dưới 1%" như dòng so sánh doanh thu – Q-QA-04). Khung "vắng" = tỷ lệ đã làm tròn < 30%, gồm khung có sức chứa mà 0% (Q-QA-03). Trục khung giờ = từ giờ mở sớm nhất đến giờ đóng muộn nhất của các cụm đang xét. "Lấp đầy trung bình" = Σ phút đã đặt ÷ Σ sức chứa của cả khoảng. Khung sức chứa 0 (không cụm nào mở) hiện "Đóng cửa", không tính vào trung bình (TL-6). Khung giờ 60 phút, không gộp sáng / chiều / tối (Q5). |
| BR-07 | **Khoảng lấp đầy:** `range` chỉ nhận `7` (mặc định) hoặc `30` ngày, tính từ `hôm nay − (range − 1)` đến hết hôm nay giờ VN (Q4). Không cho chọn ngày tuỳ ý ở bản 1 (bản 2 thống kê nâng cao). |
| BR-08 | **Lọc cụm:** `venueId` số nguyên dương, tuỳ chọn; trống = tất cả cụm. Áp cho BR-02 – BR-07 và khối sắp diễn ra; không áp cho việc quá hạn (BR-12). Cụm ngừng hoạt động vẫn chọn được để xem doanh thu cũ; lấp đầy của cụm ngừng → trạng thái "Chưa có sân con đang hoạt động". Dữ liệu gửi lên qua `validate(schema)`; sai định dạng → 400, không tồn tại → 404 `VENUE_NOT_FOUND` (Q12, TL-2). |
| BR-09 | **Hiển thị:** tiền `750.000 ₫`, ngày `dd/MM/yyyy`, giờ 24h giờ VN, dùng hàm trong `web/src/lib/format.ts`; 375px trước: thẻ xếp dọc, lấp đầy là thanh ngang; ≥ 1024px: 3 thẻ doanh thu một hàng, biểu đồ cột dọc. Biểu đồ có bảng dữ liệu thay thế và nhãn % bằng chữ; màu luôn kèm chữ. Thư viện biểu đồ do Tech Lead chọn (Q9). |
| BR-10 | **Tài khoản demo:** Quản lý demo (`DEMO_READONLY_EMAILS`, people BR-12) xem được toàn bộ trang như Quản lý thường. Số liệu là số tổng hợp; khối sắp diễn ra chỉ có họ tên (không SĐT / email), nên không che thêm (Q11). |
| BR-11 | **Làm mới:** tải khi mở trang và khi bấm "Làm mới"; không tự làm mới định kỳ, không real-time (bản 2). Mỗi khối có đủ 4 trạng thái riêng (tải, lỗi + "Thử lại", rỗng, có dữ liệu); một khối lỗi không làm hỏng khối khác. Không cache phía máy chủ ở bản 1 (Q13). |
| BR-12 | **Việc quá hạn:** đếm việc có `dueAt < bây giờ` và `status ≠ DONE` (đúng định nghĩa tasks BR-08), toàn hệ thống (Q10). |
| BR-13 | **Hiệu năng:** mỗi API thống kê trả trong ≤ 1 giây với khoảng 10.000 đơn (dữ liệu seed mở rộng để thử); dùng truy vấn tổng hợp (`SUM`, `COUNT`, `GROUP BY`) trên index `bookings(startAt)` đã có, không tải từng đơn về để cộng trong code. Khoảng lớn nhất là 1 tháng lịch (doanh thu) / 30 ngày (lấp đầy). Cách đo: **MySQL 8.4 cài trực tiếp trên máy (không Docker)**, 10.000 đơn; mỗi API gọi 1 lần khởi động rồi đo 5 lần, **trung vị < 1.000 ms**, kèm `EXPLAIN` (Q-QA-06). Rate limit chung (300 yêu cầu / 15 phút / IP). |

Thông báo theo mã lỗi:

| Mã | Thông báo |
| --- | --- |
| 400 `BAD_REQUEST` | Giao diện bỏ tham số sai, dùng mặc định (không hiện lỗi) |
| 401 | Chuyển `/login` rồi quay lại `/admin` |
| 403 `FORBIDDEN` | Bạn không có quyền xem trang này |
| 404 `VENUE_NOT_FOUND` | Không tìm thấy cụm sân, đang hiện tất cả |
| lỗi mạng / 500 | Không tải được số liệu doanh thu / tỷ lệ lấp đầy / … kèm "Thử lại" |

**Ngoài phạm vi:** chọn khoảng ngày tuỳ ý, biểu đồ doanh thu theo ngày, thống kê theo môn / sân con / khách, tỷ lệ huỷ, xuất CSV / Excel / PDF, real-time hay tự làm mới, gửi báo cáo qua email, cache phía máy chủ, doanh thu thực thu / hoàn tiền (bản 2 VNPay), thống kê cho Nhân viên.

## 3. Sơ đồ luồng

```mermaid
flowchart TD
    A[Mở /admin, có thể kèm ?venueId= &range=] --> B{Đã đăng nhập?}
    B -- Chưa --> B1[Chuyển /login, quay lại đúng URL] --> A
    B -- Rồi --> C{Vai trò Quản lý?}
    C -- Không --> C1[Trang Không có quyền / API 403]
    C -- Có --> D{Có cụm sân nào?}
    D -- Không --> D1[Chưa có cụm sân + link /admin/venues]
    D -- Có --> E{Tham số URL hợp lệ?}
    E -- Sai định dạng --> E1[Bỏ tham số sai, dùng mặc định] --> F
    E -- Cụm không tồn tại --> E2[Báo Không tìm thấy cụm sân, hiện tất cả] --> F
    E -- Hợp lệ --> F[Tải song song các khối: doanh thu, hôm nay, sắp diễn ra, lấp đầy, việc quá hạn]
    F --> G{Từng khối tải được?}
    G -- Lỗi --> G1[Khối đó: Không tải được + Thử lại] --> F
    G -- Rỗng --> G2[0 ₫ / 0 đơn / biểu đồ 0% / Không có việc quá hạn]
    G -- Có dữ liệu --> H[Hiện thẻ doanh thu kèm so sánh kỳ trước, biểu đồ lấp đầy + bảng thay thế]
    H --> I{Quản lý thao tác}
    I -- Đổi cụm / khoảng --> F
    I -- Làm mới --> F
    I -- Bấm đơn / việc quá hạn / link nhanh --> J[Sang /admin/bookings, /admin/tasks, ...]
```

## 4. Câu hỏi (đã chốt 2026-11-26)

Đã chốt 2026-11-26: mọi câu theo **đề xuất mặc định**; mục 1–3 viết theo các đề xuất này (kèm chỉnh theo TL-2, TL-5, TL-6, TL-7, TL-9, TL-10 của design.md).

- [x] **Q1 – Đơn nào được tính doanh thu?** Đề xuất: `CONFIRMED` + `CHECKED_IN`, bỏ `CANCELLED` và `PENDING`; ghi rõ "Tạm tính" vì bản 1 trả tiền tại sân, gồm cả đơn chưa diễn ra. Phương án khác: chỉ `CHECKED_IN` ("đã thu" – nhưng đơn khách chơi mà nhân viên quên check-in sẽ mất); hoặc tách 2 số "Đã nhận sân" và "Dự kiến".
- [x] **Q2 – Tính theo ngày chơi (`startAt`) hay ngày đặt (`createdAt`)?** Đề xuất: **ngày chơi** (doanh thu thuộc ngày sân được dùng; khớp tóm tắt "tạm tính" của lịch tổng). Kỳ tính trọn kỳ, gồm đơn tương lai đã đặt trong kỳ. Phương án khác: chỉ tính tới bây giờ ("to-date").
- [x] **Q3 – "Tuần" / "tháng" và so sánh kỳ trước?** Đề xuất: tuần **Thứ Hai – Chủ Nhật**, tháng **theo lịch**; có dòng % so với kỳ trước trọn kỳ (hôm qua, tuần trước, tháng trước). Phương án khác: 7 / 30 ngày gần nhất; hoặc bỏ so sánh để gọn (bớt 3 truy vấn).
- [x] **Q4 – Khoảng tính tỷ lệ lấp đầy?** Đề xuất: chọn **7 ngày gần nhất** (mặc định) hoặc **30 ngày gần nhất**, tính tới hết hôm nay. Phương án khác: 7 ngày tới (xem trước độ kín sắp tới), hoặc cho chọn ngày tuỳ ý (để bản 2).
- [x] **Q5 – Khung giờ theo từng giờ hay theo nhóm?** Đề xuất: **từng giờ (60 phút)**, trục từ giờ mở sớm nhất tới giờ đóng muộn nhất (thường 06:00 – 22:00, 16 cột); rõ giờ cao điểm hơn nhóm sáng / chiều / tối. Chưa tách ngày thường / cuối tuần (bản 2).
- [x] **Q6 – Sân con / cụm đã ngừng và đơn nằm ngoài giờ mở cửa hiện tại?** Đề xuất: lấp đầy chỉ tính sân **đang hoạt động** theo trạng thái hiện tại (cả tử và mẫu, không lưu lịch sử trạng thái); phần đơn ngoài giờ mở cửa hiện tại bỏ qua, mỗi khung tối đa 100%. Doanh thu thì vẫn tính đơn của sân / cụm đã ngừng.
- [x] **Q7 – Số đơn hiện những gì?** Đề xuất: 4 số của hôm nay (chơi hôm nay, đã nhận sân, mới đặt hôm nay, đã huỷ hôm nay) + số đơn trong 3 thẻ doanh thu. Mỗi buổi của chuỗi định kỳ đếm là 1 đơn.
- [x] **Q8 – Có khối "Sắp diễn ra hôm nay"?** Đề xuất: **có**, tối đa 5 đơn, chỉ họ tên khách, link sang chi tiết đơn ở `/admin/bookings`. Phương án khác: bỏ để gọn (đã có `/staff` và lịch tổng). **Chốt:** có; chỉ đơn `startAt ≥ bây giờ` (TL-7).
- [x] **Q9 – Thư viện biểu đồ và cách hiện trên 375px?** Đề xuất: Tech Lead chọn (ví dụ Recharts, hoặc tự vẽ bằng thẻ `div` / SVG vì chỉ có một biểu đồ cột – nhẹ hơn, dễ đạt a11y); điện thoại dùng thanh ngang, có bảng dữ liệu thay thế. **Chốt (TL-4):** tự vẽ bằng `div` + Tailwind, không thêm thư viện.
- [x] **Q10 – Thẻ việc quá hạn?** Đề xuất: **có**, đếm toàn hệ thống, không theo cụm (việc có thể không gắn sân). Phương án khác: theo cụm khi việc gắn sân / đơn của cụm, việc không gắn gì luôn tính.
- [x] **Q11 – Tài khoản Quản lý demo có xem trang này?** Đề xuất: **có**, không che gì (chỉ số tổng hợp + họ tên khách, giống danh sách đơn). Doanh thu demo là dữ liệu seed / người thử nên không nhạy cảm.
- [x] **Q12 – `venueId` không tồn tại?** Đề xuất: API 404 `VENUE_NOT_FOUND` (mã đã có, lịch tổng đang dùng – TL-2); giao diện báo nhẹ và hiện tất cả cụm. Phương án khác: 200 số liệu rỗng như `customerId` sai ở people TL-8. **Chốt:** 404 `VENUE_NOT_FOUND`.
- [x] **Q13 – Cache và giới hạn hiệu năng?** Đề xuất: **không cache** phía máy chủ ở bản 1 (truy vấn tổng hợp trên index `startAt` đủ nhanh), mục tiêu ≤ 1 giây với ~10.000 đơn; Tech Lead xác nhận có cần thêm index (ví dụ cho `createdAt`, `cancelledAt` ở BR-05) và có gộp thành 1 API hay tách theo khối. Phương án khác: cache 60 giây trong bộ nhớ. **Chốt:** không cache; tách 4 API theo khối (TL-1); thêm index `bookings(created_at)`, `bookings(cancelled_at)` (TL-3).
- [x] **Q14 – Dữ liệu seed cho trang tổng quan?** Đề xuất: seed thêm đơn rải trong 2 tháng (tháng trước + tháng này) ở nhiều khung giờ để biểu đồ và so sánh kỳ trước có số liệu khi demo; giữ tài khoản demo như hiện có. **Chốt (TL-9):** chủ các đơn này là 3 tài khoản khách seed mới `khach3@demo.local` … `khach5@demo.local` (không dùng `customer@` / `khach2@` để khỏi đụng giới hạn 10 đơn sắp tới và các test seed hiện có; không đưa vào bảng tài khoản thử ở README). **Bổ sung (Q-QA-01):** 3 email này thuộc danh sách tài khoản seed `SEED_ACCOUNT_EMAILS`, để trên bản demo công khai liên hệ của họ không bị che và Quản lý demo huỷ hộ / check-in được đơn mẫu; README ghi một dòng "khach3–5: chủ đơn mẫu cho trang tổng quan, không dùng để đăng nhập thử" và câu "Tài khoản seed = 6 email" thành 9 email.

## 5. Câu hỏi QA đã chốt (2026-11-26)

Nguồn: mục "Câu hỏi cho BA" trong [test-cases.md](test-cases.md). Chủ dự án đồng ý mọi đề xuất của QA; mục 1–2 đã cập nhật theo.

- [x] **Q-QA-01** – `khach3`…`khach5@demo.local` thuộc `SEED_ACCOUNT_EMAILS`; cập nhật câu "6 email" ở `docs/api/README.md` (Q14).
- [x] **Q-QA-02** – "Hôm nay" và "Sắp diễn ra" tính cả đơn trên sân con / cụm đã ngừng (BR-05).
- [x] **Q-QA-03** – Ngưỡng "Vắng" so trên tỷ lệ đã làm tròn; khung có sức chứa mà 0% là Vắng (AC-03.4, BR-06).
- [x] **Q-QA-04** – Tỷ lệ lấp đầy làm tròn nửa lên, không có "dưới 1%" (BR-06).
- [x] **Q-QA-05** – % so sánh lớn hiện đủ số, ngăn nghìn kiểu Việt Nam (BR-04).
- [x] **Q-QA-06** – Đo hiệu năng trên MySQL 8.4 cài trực tiếp trên máy (không Docker): 1 lần khởi động + 5 lần, trung vị < 1.000 ms mỗi API, kèm `EXPLAIN` (BR-13).
- [x] **Q-QA-07** – "Lấp đầy trung bình 0%" hiện cạnh câu rỗng; ẩn khi chưa có sân con hoạt động (AC-03.6).
- [x] **Q-QA-08** – Giữ BR-02 / BR-05 ở bản 1; ghi chú bản 2 xem lại nhãn "n đơn" (BR-05).
