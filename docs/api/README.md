# Gọi thử API bằng Postman

1. Mở Postman → **Import** → chọn 2 file trong thư mục này:
   - `sports-facility.postman_collection.json` – bộ request
   - `sfm-local.postman_environment.json` – biến môi trường cho máy dev
2. Góc trên bên phải, chọn environment **SFM – Local**.
3. Chạy API (`cd api && npm run dev`), rồi gọi **Hệ thống → Health check**.

## Tài khoản demo
Sau khi chạy `cd api && npm run db:seed` (mật khẩu chung `Demo@12345`, chỉ dùng cho dev):

| Email | Vai trò |
| --- | --- |
| `admin@demo.local` | Quản lý |
| `staff@demo.local` | Nhân viên |
| `customer@demo.local` | Khách hàng (đơn tương lai làm mới mỗi lần seed) |
| `khach2@demo.local` | Khách hàng (đơn mẫu cho lưới giờ trống) |

Đơn **tương lai** của `customer@demo.local` được xoá và tạo lại mỗi lần seed (gồm cả đơn tạo khi chạy thử Postman / nghiệm thu), để khách demo không chạm giới hạn 10 đơn sắp tới (`BOOKING_LIMIT_REACHED`): còn đúng 2 đơn mẫu, ngày mai `18:00–19:30` ở **Sân 1 – CLB Pickleball Sao Mai** (đã xác nhận) và +3 ngày `19:00–20:00` ở **Sân bóng 1 – Sân thể thao Ánh Dương** (chờ xác nhận); giá theo bảng giá seed; khung nào đã có khách khác đặt thì bỏ. Đơn đã qua giữ nguyên. Chạy thư mục **Khách – Đặt sân** nhiều lần mà gặp `BOOKING_LIMIT_REACHED` → chạy lại `npm run db:seed`.

Đơn **tương lai** của `khach2@demo.local` cũng được xoá và tạo lại theo ngày chạy mỗi lần seed (đơn của `admin`, `staff` và khách khác không đổi): hôm nay ở **Sân 1 – CLB Pickleball Sao Mai** (bắt đầu ở mốc 30 phút kế tiếp sau giờ chạy seed + 2 giờ, dài 60 phút; bỏ qua nếu vượt giờ đóng cửa), và ở **Sân cầu lông 1 – Nhà thi đấu Bình Minh**: ngày mai `18:00–19:30` (đã xác nhận), ngày mai `20:00–21:00` (đã huỷ), +5 ngày `19:00–20:00` (chờ xác nhận), +12 ngày `07:00–08:00` (đã xác nhận).

## Thư mục Công khai – Tìm sân
- Không cần đăng nhập (xoá cookie `localhost` để thử như khách vãng lai); chỉ có `GET`.
- Biến collection `slug` (mặc định `nha-thi-dau-binh-minh`) và `date` (pre-request script của thư mục tự đặt là **ngày mai giờ VN**, vì API chỉ nhận hôm nay → 13 ngày tới).
- Dữ liệu seed để thử: **Nhà thi đấu Bình Minh** (`05:00–22:00`, Sân cầu lông 2 không nhận đặt `11:00–13:00` mọi ngày → ô `UNAVAILABLE`); **Sân Pickleball Gió Nam** (đang hoạt động nhưng mọi sân con ngừng → chi tiết `200` với `courts: []`, không có trong danh sách / sitemap); **Sân bóng Hoàng Hôn** ngừng hoạt động → `404 VENUE_NOT_FOUND`.
- `Cache-Control`: `200` của môn / danh sách / chi tiết / sitemap là `public, max-age=60`; lưới giờ `no-store`; mọi lỗi (400, 404, 429) `no-store`.
- Lọc giờ trống ở **Tìm cụm sân** cần cả `date` và `time`, kiểm khung 60 phút; `meta.availableSlot` cho biết khung đã dùng để lọc.

## Thư mục Khách – Đặt sân
- **Ngữ cảnh đặt sân** (`GET /api/courts/:id/booking-context`) và **Báo giá** (`GET /api/bookings/quote?courtId&startAt&endAt`) công khai, không cần đăng nhập, `Cache-Control: no-store`. Báo giá trả tổng + chi tiết theo khung giá (`breakdown`), không khoá, không kiểm trùng.
- Các request `POST /api/bookings` cần đăng nhập `customer@demo.local` (nhân viên / quản lý → `403`). Chạy thư mục từ trên xuống: 3 request đầu lưu mã sân seed vào biến `bkCourtId`, `bkGapCourtId`, `bkNightCourtId`; pre-request script tự tính `bkStartAt`, `bkEndAt` (hôm nay + 3 ngày, giờ VN → ISO UTC).
- **Đặt sân một lần** gửi `expectedPrice` = tổng ở **Báo giá**; đơn mới có trạng thái `CONFIRMED`. Gửi lại y hệt → `409 ALREADY_BOOKED` kèm đơn đã có; giá khác giá server tính → `409 PRICE_CHANGED` kèm `details.totalPrice`, `details.breakdown`.
- Dữ liệu seed để thử: **Sân cầu lông Đêm Xanh** (`san-cau-long-dem-xanh`, mở `06:00–24:00`): `23:00–24:00` đặt được, `23:30–00:30` → `422 OUTSIDE_OPENING_HOURS`; **Nhà thi đấu Bình Minh – Sân cầu lông 2** `11:00–12:00` → `422 NO_PRICE_RULE`; **Sân cầu lông 2 – Sân thể thao Ánh Dương** (ngừng) → `422 COURT_UNAVAILABLE` (biến `bkInactiveCourtId` mặc định `0`: pre-request tự dò mã sân ngừng bằng **Báo giá**; không dò được thì đặt tay).
- Quy tắc: `startAt` / `endAt` là ISO 8601 **có múi giờ**, theo mốc 30 phút, dài 1–4 giờ, bắt đầu sau hiện tại và trong 14 ngày tới (giờ VN), nằm trọn giờ mở cửa; mỗi khách tối đa 10 đơn sắp tới (`422 BOOKING_LIMIT_REACHED`); rate limit 20 request / 15 phút / tài khoản (`429`).

## Thư mục Admin – Cụm sân / Sân con / Môn
- Đăng nhập `admin@demo.local` trước (sửa email trong request **Xác thực → Đăng nhập**).
- Chạy theo thứ tự **Thêm môn → Thêm cụm sân → Thêm sân con**: id mới được lưu vào biến collection `adminSportId`, `adminVenueId`, `adminCourtId` để các request sửa / ngừng hoạt động dùng.
- Dữ liệu seed có sẵn cụm ngừng hoạt động **Sân bóng Hoàng Hôn** và sân con ngừng **Sân cầu lông 2** (trong Sân thể thao Ánh Dương). Đặt sân vào sân con / cụm / môn đang ngừng → `422 COURT_UNAVAILABLE`.
- Không có route xoá: chỉ ngừng hoạt động / mở lại (`PATCH .../status`).

## Thư mục Admin – Bảng giá
- Đăng nhập `admin@demo.local` trước. Biến collection `pricingCourtId` là mã sân con cần sửa giá (mặc định `1` = **Sân bóng 1** của Sân thể thao Ánh Dương trong dữ liệu seed; xem id khác bằng **Admin → Chi tiết cụm sân**).
- **Lưu cả ngày** thay toàn bộ khung của một ngày (`.../days/:dayOfWeek`, `0` = Chủ nhật … `6` = Thứ bảy); gửi `rules: []` để xoá hết khung của ngày. Giá gửi số nguyên (`300000`), response trả chuỗi (`"300000"`).
- Chạy **Sân đích có thể sao chép** trước **Sao chép sang sân khác**: id sân đích đầu tiên được lưu vào biến `pricingTargetCourtId`.
- Seed sinh bảng giá theo giờ mở cửa của từng cụm, phủ kín (ngày thường tách tại `17:00`, T7 / CN một khung), nên đặt sân demo không gặp `422 NO_PRICE_RULE`. Đặt sân tính giá theo phút qua từng khung: `16:00–18:00` khi `06:00–17:00 = 200.000 ₫`, `17:00–23:00 = 300.000 ₫` → `500.000 ₫`.

## Quy ước
- Đăng nhập dùng cookie httpOnly; Postman tự lưu và gửi cookie. Thử trạng thái chưa đăng nhập: xoá cookie `localhost` trong mục **Cookies**.
- Giờ gửi lên API là ISO 8601 có múi giờ: 18:00 giờ Việt Nam = `11:00:00.000Z` (hoặc `18:00:00+07:00`).
- Thêm endpoint mới → thêm request vào đúng thư mục trong Postman → **Export** (Collection v2.1) đè lên file collection ở đây và commit.
- **Không** commit environment có mật khẩu hay token thật. Environment cho server thật (nếu có) để ngoài repo.
