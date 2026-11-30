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
| `staff@demo.local` | Nhân viên (gán 3 cụm: Ánh Dương, Sao Mai, Đêm Xanh) |
| `customer@demo.local` | Khách hàng (mọi đơn, 2 đơn Quản lý huỷ hộ, 1 chuỗi định kỳ 4 tuần; làm mới theo giờ chạy seed) |
| `khach2@demo.local` | Khách hàng (đơn mẫu cho lưới giờ trống, lịch nhân viên hôm nay; chuỗi 4 tuần còn buổi tương lai để thử Quản lý huỷ chuỗi) |
| `staff2@demo.local` | Nhân viên (chỉ gán **Nhà thi đấu Bình Minh** – cụm khác `staff@`; thử gán / gỡ cụm) |
| `khach-ngung@demo.local` | Khách hàng **đang ngừng hoạt động** (1 đơn đã qua): đăng nhập đúng mật khẩu → `403 ACCOUNT_DISABLED` |

Ngoài bảng trên, seed tạo thêm `khach3@demo.local`, `khach4@demo.local`, `khach5@demo.local` – **khach3–5: chủ đơn mẫu cho trang tổng quan, KHÔNG đăng nhập được** (admin-dashboard Q14, TL-9; review bảo mật M-1): mỗi lần seed đặt cho 3 tài khoản này một **mật khẩu ngẫu nhiên mới** (32 byte `crypto.randomBytes`, hash bcrypt, không in ra log, không lưu ở đâu khác) – `Demo@12345` trả `401 INVALID_CREDENTIALS`. Mỗi lần seed xoá mọi đơn của 3 tài khoản này (trừ đơn đã gắn công việc) **trước** các đơn mẫu khác, rồi tạo lại ~1.400–1.500 đơn rải từ ngày 1 tháng trước tới hết tháng này trên các sân con đang hoạt động (dày 17:00–21:00 và cuối tuần, thưa buổi trưa; đơn đã qua phần lớn "đã nhận sân", ~10% đã huỷ; vài đơn tạo / huỷ hôm nay), không trùng giờ đơn nào có sẵn (kể cả đơn đã huỷ) – chạy lại không nhân đôi. Ba tài khoản này cũng được ghi đè (vai trò, họ tên, số điện thoại, trạng thái, mật khẩu ngẫu nhiên) và tăng `token_version` như các tài khoản trên – người lạ đã đăng ký trước một email này trên bản demo mất phiên và mật khẩu.

Mỗi lần seed **ghi đè** cả 6 tài khoản trên về đúng vai trò, họ tên, số điện thoại, mật khẩu `Demo@12345`, trạng thái hoạt động (`khach-ngung` luôn về "ngừng", các tài khoản khác về "đang hoạt động") và **tăng `token_version`** – mọi phiên đang mở của tài khoản demo hết hạn (`401`), kể cả khi người lạ đã đăng ký trước một email seed trên bản demo (people BR-18). Đơn của `khach-ngung` được xoá và tạo lại (đúng 1 đơn đã qua); đơn / chuỗi lạ của `staff2@` (ví dụ người lạ đăng ký trước email này rồi đặt sân) bị xoá.

**Bản demo công khai** đặt `DEMO_READONLY_EMAILS=admin@demo.local,staff@demo.local,staff2@demo.local,customer@demo.local,khach2@demo.local` (checklist deploy ở `docs/features/auth/design.md`). Khi biến này khác rỗng, **mọi tài khoản seed vai trò Nhân viên / Quản lý** (`admin@`, `staff@`, `staff2@` – danh sách `api/src/lib/seedAccounts.ts`) **tự động** là tài khoản demo dù quên ghi vào biến (people H-1): không đổi được hồ sơ / mật khẩu (`403 DEMO_ACCOUNT_READONLY`), thấy email / SĐT khách thật đã che, không thao tác ghi ở `/api/admin/staff`, `/api/admin/customers`, chỉ huỷ hộ và check-in được đơn của tài khoản seed. Khách seed phải ghi vào biến mới bị chặn đổi hồ sơ / mật khẩu. Máy dev không đặt biến → không che, không chặn.

**Đăng nhập sai:** tối đa 10 lần / 15 phút / IP **và** 5 lần / 15 phút / email (email chưa đăng ký cũng đếm; đếm cả `403 ACCOUNT_DISABLED`; đăng nhập đúng không đếm và không xoá số lần sai) → `429`. Bộ đếm trong bộ nhớ: khởi động lại API là reset (ví dụ khi chạy Postman nhiều lần với mật khẩu sai).

> **Chạy lại `cd api && npm run db:seed` trước khi nghiệm thu / chạy Postman.** Đơn mẫu của `customer@demo.local` tính theo giờ chạy seed (đơn "trong 24 giờ tới" sẽ thành đơn đã qua nếu để lâu), và Postman huỷ mất đơn "huỷ được".

**Mọi đơn** của `customer@demo.local` được xoá và tạo lại theo giờ chạy mỗi lần seed (gồm cả đơn tạo khi chạy thử Postman / nghiệm thu; chạy lại không nhân đôi), để thử đủ trường hợp của **Đơn của tôi** mà không chạm giới hạn 10 đơn sắp tới (`BOOKING_LIMIT_REACHED`). Giá theo bảng giá seed; khung đã có khách khác đặt thì bỏ. Mọi đơn seed dài ≤ 240 phút (seed tự kiểm).

| Tab | Đơn | Dùng để thử |
| --- | --- | --- |
| Sắp tới | Ngày mai `18:00–19:30`, **Sân 1 – CLB Pickleball Sao Mai**, đã xác nhận | huỷ được hay không tuỳ giờ chạy seed (trước / sau 18:00) |
| Sắp tới | +3 ngày `19:00–20:00`, **Sân bóng 1 – Sân thể thao Ánh Dương**, chờ xác nhận | **huỷ được** (`200`) |
| Sắp tới | Mốc 30 phút kế tiếp sau giờ chạy seed + 2 giờ, dài 60 phút, **Sân 2 – CLB Pickleball Sao Mai** (ngoài giờ mở cửa thì dùng **Sân cầu lông 1 – Đêm Xanh**, mở tới 24:00; vẫn không được thì bỏ và in cảnh báo) | trong 24 giờ tới → `422 CANCEL_DEADLINE_PASSED` |
| Đã qua | 12 đơn `07:00–08:00` của 12 ngày trước, **Sân 1 – Sao Mai** (đơn hôm qua là `CHECKED_IN`, còn lại đã xác nhận) | phân trang (trang 2 có 2 đơn), `422 BOOKING_NOT_CANCELLABLE` |
| Đã huỷ | +5 ngày `18:00–19:00`, **Sân 1 – Sao Mai**, `cancelled_at` = giờ chạy seed − 1 giờ, `cancelled_by = CUSTOMER` | dòng "Đã huỷ lúc …" |
| Đã huỷ | +6 ngày `18:00–19:30`, **Sân 1 – Sao Mai**, `cancelled_by = ADMIN`, `cancelled_by_id` = `admin@demo.local`, lý do "Sân bảo trì lưới" | "Sân đã huỷ đơn này: Sân bảo trì lưới" (admin-bookings Q4); chi tiết đơn ở `/admin/bookings` ghi "bởi Quản lý Quản lý Demo" |
| Đã huỷ | −3 ngày `19:00–20:00`, **Sân 1 – Sao Mai**, Quản lý huỷ hộ như trên (đơn đã qua) | lọc `status=CANCELLED` ở `/admin/bookings` |

**Chuỗi định kỳ** của `customer@demo.local` (recurring-booking TL-10) cũng được xoá và tạo lại mỗi lần seed: 1 chuỗi **4 tuần đang hoạt động** ở **Sân 2 – CLB Pickleball Sao Mai**, buổi đầu = hôm nay + 4 ngày (giờ VN) `19:00–20:30` (trùng giờ thì thử Sân 3 `19:00`, rồi Sân 2 `07:00`), mỗi buổi là một đơn `CONFIRMED` có `recurringId`. Cả 4 buổi còn ≥ 3 ngày nên **huỷ được** (`cancellableCount 4`) – thử nhãn "Định kỳ", "Buổi k/4" ở **Đơn của tôi** và **Huỷ cả chuỗi**. Buổi định kỳ **không** tính vào giới hạn 10 đơn sắp tới; khách demo còn đặt được 2 chuỗi nữa (tối đa 3 chuỗi đang hoạt động, mỗi cụm 1 chuỗi – nên đặt ở cụm khác Sao Mai).

Đơn **tương lai** và đơn **hôm nay** (kể cả đã kết thúc) cùng **chuỗi định kỳ** của `khach2@demo.local` được xoá và tạo lại theo giờ chạy mỗi lần seed (chạy lại trong ngày không nhân đôi; đơn của `admin`, `staff` và khách khác không đổi): hôm nay ở **Sân 1 – CLB Pickleball Sao Mai** (bắt đầu ở mốc 30 phút kế tiếp sau giờ chạy seed + 2 giờ, dài 60 phút; bỏ qua nếu vượt giờ đóng cửa hoặc trùng đơn lịch nhân viên bên dưới), và ở **Sân cầu lông 1 – Nhà thi đấu Bình Minh**: ngày mai `18:00–19:30` (đã xác nhận), ngày mai `20:00–21:00` (đã huỷ), +5 ngày `19:00–20:00` (chờ xác nhận), +12 ngày `07:00–08:00` (đã xác nhận).

**Lưu ý:** mỗi lần seed `khach2` **mất toàn bộ lịch sử đặt định kỳ** (mọi chuỗi và mọi buổi, kể cả buổi đã qua / đã huỷ), chỉ còn chuỗi mẫu 4 tuần tạo lại bên dưới. Muốn giữ lịch sử định kỳ để thử, dùng tài khoản khách khác.

**Lịch nhân viên hôm nay** (staff-schedule, `/staff`): `staff@demo.local` chỉ được gán **Sân thể thao Ánh Dương**, **CLB Pickleball Sao Mai**, **Sân cầu lông Đêm Xanh** (seed xoá mọi dòng gán khác) → **Nhà thi đấu Bình Minh** dùng để thử "không được phân công" (`404 VENUE_NOT_FOUND`). Đơn hôm nay của `khach2` tính theo mốc `t0` = mốc 30 phút kế tiếp sau giờ chạy seed:

| Cụm / sân | Giờ | Trạng thái | Dùng để thử |
| --- | --- | --- | --- |
| Sao Mai – Sân 1 | `t0 − 150'` → `t0 − 60'` | `CHECKED_IN` (lúc `start − 8'`, bởi Nhân viên Demo) | "Đã nhận sân lúc … – bởi Nhân viên Demo" |
| Sao Mai – Sân 2 | `t0 − 60'` → `t0 + 30'` | `CONFIRMED` | đang diễn ra, khách tới muộn → check-in được |
| Sao Mai – Sân 3 | `t0` → `t0 + 60'` | `CONFIRMED` | trong cửa sổ 30 phút → check-in được |
| Sao Mai – Sân 1 | `t0 + 120'` → `t0 + 210'` | `CONFIRMED` | chưa tới giờ → `422 CHECK_IN_TOO_EARLY` |
| Sao Mai – Sân 2 | `t0 + 180'` → `t0 + 240'` | `CANCELLED` | không hiện trên lịch |
| Sao Mai – Sân 3 | `t0 + 150'`, 90 phút | chuỗi 4 tuần bắt đầu hôm nay − 7 ngày: buổi 1 `CHECKED_IN`, buổi 2 (hôm nay) `CONFIRMED` | nhãn "Định kỳ 2/4" |
| Ánh Dương – Sân bóng 1 | `t0 + 60'` → `t0 + 150'` | `CONFIRMED` | cụm thứ hai trong ô chọn |
| Ánh Dương – Sân cầu lông 2 (ngừng) | `t0 + 90'` → `t0 + 150'` | `CONFIRMED` | cột sân ngừng có nhãn, vẫn check-in được |

> **Trước khi demo / nghiệm thu `/staff`: chạy `cd api && npm run db:seed` trong khung `08:00 – 19:00` giờ VN.** Ngoài khung đó, đơn ngoài giờ mở cửa (`06:00 – 23:00`) hoặc sang ngày hôm sau bị **bỏ** và seed in lý do ra console (không lỗi). Mọi lần seed đều không tạo 2 đơn giữ chỗ chồng giờ trên cùng sân.

**Công việc mẫu** (tasks, bước 11, `/admin/tasks`, `/staff/tasks`): mỗi lần seed **xoá mọi việc do tài khoản seed tạo** (kể cả việc người xem demo tạo bằng `admin@`) **trước** khi làm mới đơn mẫu, rồi tạo lại 11 việc do `admin@demo.local` tạo, giờ theo lúc chạy seed (chạy lại không nhân đôi). Việc do Quản lý **khác** (không phải seed) tạo được giữ; đơn mẫu của `khach2` đang được việc đó gắn cũng được **giữ** (không làm mới) và seed in cảnh báo (tasks Q-QA-09).

| Cột | Việc | Dùng để thử |
| --- | --- | --- |
| Mới | "Thay bóng đèn khu gửi xe" (không gắn, không hạn) · "Kiểm tra lưới Sân bóng 2" (Ánh Dương, hạn +2 ngày) · "Chuẩn bị bóng cho đơn của khach2" (gắn đơn sắp tới gần nhất của `khach2`) | kéo khỏi Mới → chọn người làm (`422 TASK_ASSIGNEE_REQUIRED` nếu thiếu) |
| Đã giao | "Thay lưới sân 2" (`staff@`, Sân 2 – Sao Mai, hạn = lúc seed − 1 giờ → **Quá hạn**) · "Dọn Sân 1 sau ca tối" (`staff@`, Sân 1 – Sao Mai, hạn +1 giờ → **Sắp đến hạn**) · "Kiểm tra đèn nhà thi đấu" (`staff2@`, Bình Minh) | lọc `due=overdue`, nhân viên "Bắt đầu", việc của người khác → `404` |
| Đang làm | "Bơm bóng pickleball" (`staff@`) · "Sơn lại vạch sân" (`staff2@`, Bình Minh, hạn +3 ngày) | "Hoàn thành" / "Hoàn tác" |
| Xong | "Dọn kho dụng cụ" (`staff2@`, xong − 2 giờ) · "Kiểm tra đèn sân cầu lông" (`staff@`, xong − 1 ngày) · "Thay khăn lưới" (`staff@`, xong − 10 ngày – **không** hiện ở `/staff/tasks`, chỉ Xong 7 ngày) | cột Xong theo giờ xong mới nhất |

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
- Quy tắc: `startAt` / `endAt` là ISO 8601 **có múi giờ**, theo mốc 30 phút, dài 1–4 giờ, bắt đầu sau hiện tại và trong 14 ngày tới (giờ VN), nằm trọn giờ mở cửa; mỗi khách tối đa 10 đơn **một lần** sắp tới (`422 BOOKING_LIMIT_REACHED`; buổi của chuỗi định kỳ không tính – ADR-0010); rate limit 20 request / 15 phút / tài khoản (`429`, chung với đặt định kỳ).

## Thư mục Khách – Tài khoản
- Đơn của tôi, huỷ đơn, hồ sơ, đổi mật khẩu (`/api/me`). Mọi response `Cache-Control: no-store`. **Chạy lại `npm run db:seed` ngay trước khi chạy thư mục** (xem trên).
- Chạy từ trên xuống: đăng nhập `khach2` để lưu `otherBookingId` (đơn của khách khác → `404`), rồi đăng nhập `customer`. Request **Đơn của tôi** lưu mã đơn **động** vào biến collection: `cancellableBookingId` (đơn đầu tiên `cancellable: true`), `lateBookingId` (đơn sắp tới `cancellable: false`), `checkedInBookingId` (đơn `CHECKED_IN` ở tab Đã qua) – không ghi cứng id.
- `GET /api/me/bookings?tab=upcoming|past|cancelled&page=` – chỉ `CUSTOMER` (nhân viên / quản lý → `403`), 10 đơn / trang, trang vượt → trang cuối; mỗi đơn có `cancellable`, `cancelDeadline` (= giờ chơi − 24 giờ), `meta.serverTime`.
- `POST /api/me/bookings/:id/cancel` – không body. `200` đơn đã huỷ; `404` (không có / của người khác); `409 BOOKING_ALREADY_CANCELLED`; `422 BOOKING_NOT_CANCELLABLE` / `CANCEL_DEADLINE_PASSED`. Biên 24 giờ so tới mili giây.
- `GET /api/me/bookings/:id/check-in-code` – chỉ `CUSTOMER`, chỉ chủ đơn (ADR-0015, đợt 6). `200 { data: { code, expiresAt } }` cho đơn `CONFIRMED` chưa kết thúc; `code` dạng `SFC1.<bookingId>.<exp>.<sig>` (ký HMAC bằng `CHECKIN_QR_SECRET`, không lưu DB, `exp` = giờ kết thúc đơn tính bằng giây Unix, `expiresAt` = cùng mốc dạng ISO). `404 NOT_FOUND` (đơn của người khác và đơn không có cùng một body); `409 CHECK_IN_CODE_UNAVAILABLE` (đơn huỷ / đã check-in / chờ xác nhận / đã kết thúc). Request lưu `checkInCode` để thư mục Nhân viên dùng.
- `PATCH /api/me` – mọi vai trò, `{ name, phone }` (thiếu `phone` = xoá số). `POST /api/me/password` – `{ currentPassword, newPassword, confirmPassword }` → `204` + cookie mới, phiên khác bị `401`; sai mật khẩu hiện tại `422 INVALID_CURRENT_PASSWORD` (5 lần / 15 phút / tài khoản → `429`); đổi song song ở nơi khác `409 PASSWORD_CHANGE_CONFLICT`. Thư mục đổi sang `Demo@12346` rồi **đổi lại `Demo@12345`**; nếu chạy dở giữa chừng, chạy lại seed để đặt lại mật khẩu demo.

## Thư mục Khách – Đặt định kỳ
- Đặt sân định kỳ hằng tuần (`/api/recurring-bookings`, `/api/me/recurring-bookings`). Mọi response `Cache-Control: no-store`; chỉ `CUSTOMER` (nhân viên / quản lý → `403`). **Chạy ngay sau `npm run db:seed`**, từ trên xuống: request đầu lưu mã **Sân pickleball 1 – Nhà thi đấu Bình Minh** vào `rcCourtId` (cụm chưa có chuỗi seed: mỗi khách tối đa 1 chuỗi đang hoạt động / cụm) và tính buổi đầu = hôm nay + 2 ngày `08:00–09:30` giờ VN (`rcStartAt`, `rcEndAt`); mã chuỗi lưu động vào `rcRecurringId` – không ghi cứng ngày hay id.
- `GET /api/recurring-bookings/preview?courtId&startAt&endAt&weeks` – xem trước: từng buổi (`AVAILABLE` / `BOOKED` / `MINE`), giá mỗi buổi, tổng, `conflictDates`. Không khoá, không tạo gì, không tiêu lượt rate limit đặt sân; rate limit riêng 120 request / 15 phút / tài khoản (`429`). `weeks` 2–12.
- `POST /api/recurring-bookings` – `{ courtId, startAt, endAt, weeks, expectedTotal? }` (buổi đầu; thứ và giờ suy ra theo giờ VN). **Tất cả hoặc không**: có buổi trùng → `409 BOOKING_CONFLICT` + `details.conflictDates`, không tạo buổi nào. Gửi lại đúng chuỗi → `409 ALREADY_BOOKED` + `details.recurring`. Tổng khác `expectedTotal` → `409 PRICE_CHANGED`. Tối đa **3 chuỗi đang hoạt động** → `422 RECURRING_LIMIT_REACHED`; tối đa **1 chuỗi đang hoạt động mỗi cụm sân** → `422 RECURRING_VENUE_LIMIT_REACHED`; tối đa **5 chuỗi tạo trong 24 giờ** (kể cả chuỗi đã huỷ) → `422 RECURRING_DAILY_LIMIT_REACHED` (cả ba kiểm SAU trùng, theo thứ tự đó – ADR-0010). Ngày bắt đầu trong 14 ngày tới; các buổi sau được vượt (`422 OUT_OF_BOOKING_WINDOW` "Ngày bắt đầu chỉ được từ hôm nay đến 13 ngày tới"). Dùng chung rate limit 20 request / 15 phút / tài khoản với đặt một lần (một chuỗi = 1 lượt).
- `GET /api/me/recurring-bookings/:id` – một chuỗi của mình + mọi buổi, `cancellable` từng buổi, `cancellableCount`. `POST /api/me/recurring-bookings/:id/cancel` – không body; huỷ mọi buổi còn huỷ được (trước giờ chơi ≥ 24 giờ), giữ buổi trong 24 giờ / đã nhận sân / đã qua; `meta.cancelledCount`; không còn gì → `422 NOTHING_TO_CANCEL`. Chuỗi của người khác / không tồn tại → cùng `404`.
- `GET /api/me/bookings`: mỗi đơn thêm `recurring` (`null` với đơn một lần) = `{ id, index, weeks, dayOfWeek, startTime, endTime, cancellableCount }` ("Buổi k/n"). Huỷ một buổi của chuỗi dùng `POST /api/me/bookings/:id/cancel` như cũ.
- Thư mục huỷ hết chuỗi vừa tạo ở cuối, nên chạy lại không làm khách demo chạm giới hạn 3 chuỗi (chuỗi seed vẫn còn). Request "Chuỗi thứ 2 cùng cụm" đặt ở **Sân 3 – CLB Pickleball Sao Mai** (cụm có chuỗi seed) để thấy `422 RECURRING_VENUE_LIMIT_REACHED`. Chuỗi đã huỷ vẫn tính vào giới hạn 5 chuỗi / 24 giờ: chạy thư mục quá 4 lần trong 24 giờ thì chạy lại `npm run db:seed` (seed xoá chuỗi của khách demo).

## Thư mục Nhân viên – Lịch sân
- Lịch sân hôm nay và check-in (`/api/staff`), chỉ `STAFF` và `ADMIN` (khách → `403`). Mọi response (kể cả lỗi) `Cache-Control: no-store` vì có số điện thoại khách. Rate limit theo **tài khoản**: 300 request / 15 phút cho mọi route `/api/staff`, thêm 60 check-in / phút (`429`); request có phiên hợp lệ tính vào trần riêng 1500 / 15 phút / IP thay cho mức chung 300. **Chạy ngay sau `npm run db:seed`** (trong `08:00 – 19:00` giờ VN), từ trên xuống.
- `GET /api/staff/venues` – cụm hiện trong ô chọn, sắp A→Z kiểu tiếng Việt: `STAFF` theo cụm được gán, `ADMIN` mọi cụm; cụm ngừng chỉ hiện khi hôm nay còn đơn chưa huỷ. Mảng rỗng = chưa được gán.
- `GET /api/staff/venues/:slug/schedule` – lịch **hôm nay** (giờ VN): `gridStart` / `gridEnd` (mở rộng nếu có đơn ngoài giờ mở cửa), sân con (sân ngừng chỉ hiện khi có đơn), đơn chưa huỷ kèm họ tên + số điện thoại khách (**không** email), `recurring { index, weeks }`, `checkIn { opensAt, closesAt }`, `checkedInAt`, `checkedInBy { name }` (không id tài khoản), `summary { total, checkedIn }`, `meta.serverTime`. Cụm không được gán / không tồn tại → cùng `404 VENUE_NOT_FOUND`.
- `POST /api/staff/bookings/:id/check-in` – không body, người check-in là tài khoản đang đăng nhập. Chỉ đơn `CONFIRMED` trong cửa sổ `startAt − 30'` ≤ bây giờ < `endAt`. Lỗi theo thứ tự: `400` (mã sai) → (`403 DEMO_ACCOUNT_READONLY` "Tài khoản demo không được check-in đơn này" – bản demo, người check-in là tài khoản demo, đơn trong cụm được gán nhưng của khách **không phải** tài khoản seed; people H-1) → `404 NOT_FOUND` (không có / cụm không được gán) → `409 BOOKING_ALREADY_CHECKED_IN` → `409 BOOKING_ALREADY_CANCELLED` → `422 BOOKING_NOT_CHECKINABLE` (`PENDING`) → `422 CHECK_IN_TOO_EARLY` (`details.opensAt`) / `422 CHECK_IN_TOO_LATE`.
- `POST /api/staff/check-in-codes/verify` – body `{ code }` (≤ 100 ký tự), `STAFF` / `ADMIN`, **chỉ đọc** (check-in vẫn qua `POST /api/staff/bookings/:id/check-in`), dùng chung giới hạn 60 lần / phút / tài khoản với check-in (`429`). `200 { data, meta.serverTime }`: `data` là đơn như lịch hôm nay kèm `court { id, name }` và `venue { slug, name }`, số điện thoại che với tài khoản demo. Lỗi theo thứ tự: `400` (body sai) → `400 INVALID_CHECK_IN_CODE` (sai định dạng / sai chữ ký, một mã chung, không nói lý do) → `401` / `403` → `422 CHECK_IN_CODE_EXPIRED` (từ giờ kết thúc đơn) → `404 NOT_FOUND` (đơn không có / ngoài cụm được gán) → `422 CHECK_IN_CODE_NOT_TODAY` (đơn không phải hôm nay theo giờ VN, `details.date`; nhân viên chỉ xem đơn hôm nay như lịch sân). Mã của đơn đã huỷ sau khi phát vẫn xác minh được và trả `status: CANCELLED`; check-in sẽ bị chặn ở endpoint check-in.
- Request **Lịch hôm nay – Sao Mai** lưu động vào `staffBookingId` một đơn `CONFIRMED` đang trong cửa sổ check-in; không có (seed chạy ngoài khung giờ) thì 2 request check-in **bị bỏ qua** kèm ghi chú trong console, không báo lỗi giả. Check-in làm đơn đổi trạng thái: chạy lại thư mục cần seed lại.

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

## Thư mục Quản lý – Đơn đặt sân
- Danh sách, chi tiết, huỷ hộ, huỷ chuỗi, lịch tuần (admin-bookings, bước 9), chỉ `ADMIN` (nhân viên, khách → `403`, vai trò kiểm trước `validate`). Mọi response (kể cả lỗi) `Cache-Control: no-store` vì có số điện thoại, email khách. Rate limit chung 300 / 15 phút / IP; hai route huỷ hộ thêm **30 lần / 15 phút / tài khoản** (một bộ đếm chung, `429`). **Bản demo công khai** (`DEMO_READONLY_EMAILS` có `admin@demo.local`, `staff@demo.local`; review bảo mật C-1, TB-1 – thay một phần Q18): người xem là tài khoản demo thấy email / số điện thoại của khách **không phải tài khoản seed** đã che (`n***@gmail.com`, `09******12`, kèm `customer.contactMasked: true`) ở danh sách, chi tiết, lịch tuần và lịch nhân viên `/api/staff`; ô tìm `q` chỉ khớp email / số điện thoại của tài khoản seed (họ tên khớp mọi khách); Quản lý demo chỉ huỷ hộ được đơn / chuỗi của tài khoản seed, còn lại `403 DEMO_ACCOUNT_READONLY` "Tài khoản demo không được huỷ đơn này". Tài khoản seed = 9 email (6 email ở bảng trên + `khach3`…`khach5@demo.local`; danh sách cố định `api/src/lib/seedAccounts.ts`). Máy dev không đặt biến → không che, không chặn. **Chạy ngay sau `npm run db:seed`** (trong `08:00 – 19:00` giờ VN để `khach2` có chuỗi), từ trên xuống; id lấy động từ response (`abBookingId`, `abVenueId`, `abCancellableId`, `abRecurringId`), thiếu dữ liệu thì request bị bỏ qua kèm ghi chú.
- `GET /api/admin/bookings` – lọc `from`, `to` (ngày VN `yyyy-MM-dd`, 2000-01-01..2099-12-31; thiếu cả hai → hôm nay … +6; chỉ có một đầu → khoảng 7 ngày; tối đa 92 ngày), `venueId`, `courtId` (bắt buộc kèm `venueId`), `status`, `q` (họ tên / email / số điện thoại, 2–100 ký tự sau khi cắt + gộp khoảng trắng), `id` (mã đơn – bỏ qua mọi lọc khác), `recurringId` (mọi buổi của chuỗi, bỏ qua khoảng ngày), `sort` (`start_asc` mặc định / `start_desc`), `page` (20 đơn / trang, trang vượt → `data: []`, không kẹp). Tham số sai → `400` kể cả khi có `id`. Item không có email; `customer` = `{ name, phone, contactMasked }`.
- `GET /api/admin/bookings/:id` – chi tiết: khách kèm email (`customer` = `{ name, phone, email, contactMasked }`), `checkedInBy` / `cancelledByUser` chỉ `{ name }`, `cancelReason`, `cancellable`, khối `recurring` kèm `cancellableCount`, `cancellableFrom`, `cancellableTo`.
- `POST /api/admin/bookings/:id/cancel` – body `{ "reason": "…" }` (5–300 ký tự theo `.length` sau NFC, xuống dòng gộp thành dấu cách; tối thiểu 5 không tính dấu kết hợp; ký tự điều khiển / ẩn / surrogate lẻ / chưa gán hoặc từ 4 dấu kết hợp liên tiếp → `400` "Lý do huỷ chứa ký tự không hợp lệ"; body không phải object, kể cả `[]` → lỗi ở trường `reason`). Huỷ được khi `PENDING` / `CONFIRMED` và chưa tới giờ bắt đầu (không áp 24 giờ). Lỗi: `400` → `404 NOT_FOUND` → (`403 DEMO_ACCOUNT_READONLY` – tài khoản demo, đơn không phải của tài khoản seed) → `409 BOOKING_ALREADY_CANCELLED` → `422 BOOKING_NOT_CANCELLABLE`; chờ khoá > 5 s → `503 SERVER_BUSY`.
- `POST /api/admin/recurring-bookings/:id/cancel` – cùng body; huỷ mọi buổi còn huỷ được, trả `{ recurringId, cancelledCount }`; không còn buổi nào → `422 NOTHING_TO_CANCEL`; chuỗi không tồn tại → `404`.
- `GET /api/admin/calendar?venueId=&week=` – 7 ngày Thứ Hai → Chủ Nhật giờ VN (`week` giữa tuần tự lùi về Thứ Hai), đơn chưa huỷ theo sân, `summary { total, checkedIn, totalAmount }` (tạm tính). Cụm không có → `404 VENUE_NOT_FOUND`.
- Huỷ hộ làm đổi dữ liệu: chạy lại thư mục cần seed lại. `GET /api/me/bookings` của khách nay có `cancelledBy`, `cancelReason` (chỉ khi Quản lý huỷ hộ).

## Thư mục Quản lý – Nhân viên, khách hàng
- Quản lý nhân viên và khách hàng (people, bước 10), chỉ `ADMIN` (nhân viên, khách → `403`, vai trò kiểm trước mọi thứ khác). Mọi response (kể cả lỗi) `Cache-Control: no-store` (email, số điện thoại, mật khẩu tạm). **Chạy ngay sau `npm run db:seed`**, từ trên xuống, đăng nhập `admin@demo.local`. Id lấy động: nhân viên tạo mới → `peopleStaffId`, khách tạo tạm → `peopleTempCustomerId`, `customer@demo.local` → `peopleCustomerId`. Thao tác ghi **chỉ nhắm tài khoản vừa tạo**, không ngừng / đặt lại mật khẩu tài khoản seed.
- **Giới hạn ghi: 30 thao tác / 15 phút / tài khoản Quản lý**, một bộ đếm chung cho 5 route ghi (`POST /api/admin/staff`, `PUT …/:id/venues`, `POST …/:id/reset-password`, `PATCH /api/admin/staff/:id/status`, `PATCH /api/admin/customers/:id/status`), **đếm cả lần lỗi** `400` / `404` / `409`; vượt → `429 TOO_MANY_REQUESTS` "Bạn thao tác quá nhanh, vui lòng thử lại sau". Các `GET` chỉ theo giới hạn chung 300 / 15 phút / IP. Bộ đếm nằm trong bộ nhớ của API: **reset = khởi động lại API** (`Ctrl+C` rồi `npm run dev`). Không có biến môi trường để đổi giới hạn. Khi nghiệm thu, chia lượt: chạy thư mục Postman (~14 thao tác ghi) rồi thao tác tay trên web; chạm `429` thì khởi động lại API.
- **Bản demo** (`DEMO_READONLY_EMAILS`): Quản lý demo **không** thực hiện được thao tác ghi nào ở đây, kể cả với tài khoản seed → `403 DEMO_ACCOUNT_READONLY` "Tài khoản demo không được thực hiện thao tác này" (chặn trước giới hạn và trước kiểm dữ liệu); xem được nhưng email / số điện thoại người không phải seed bị che như thư mục Đơn đặt sân.
- `GET /api/admin/staff?q=&status=ACTIVE|INACTIVE&venueId=&page=` – chỉ `STAFF`, sắp họ tên A–Z rồi mã, 20 / trang, trang vượt → `data: []`. Item `{ id, name, email, phone, isActive, createdAt, contactMasked, venues: [{ id, name, isActive }] }`; `meta { page, pageSize, total, totalPages }` (rỗng → `total 0, totalPages 0`).
- `POST /api/admin/staff` – body **chỉ** `{ name, email, phone?, venueIds? }` (trường lạ như `role`, `isActive`, `password` → `400` "Dữ liệu có trường không được phép"). `201 { data: { staff, temporaryPassword } }` – mật khẩu tạm 12 ký tự, **chỉ hiện một lần**. Email đã có (mọi vai trò) → `409 EMAIL_TAKEN`; cụm không tồn tại → `404 VENUE_NOT_FOUND`; cụm ngừng → `422 VENUE_INACTIVE`.
- `PUT /api/admin/staff/:id/venues` – `{ venueIds: [...] }` là danh sách **cuối cùng** (`[]` = gỡ hết); thêm cụm ngừng → `422`, cụm ngừng đã gán giữ / gỡ được; không phải nhân viên → `404 STAFF_NOT_FOUND`. Có hiệu lực ở request kế tiếp của nhân viên, không đăng xuất.
- `POST /api/admin/staff/:id/reset-password` – không body; `200 { data: { id, temporaryPassword } }`, mọi phiên của nhân viên hết hạn. Khách / Quản lý → `404`.
- `PATCH /api/admin/staff/:id/status` – `{ isActive }`. Ngừng: mọi phiên `401`, đăng nhập đúng mật khẩu → `403 ACCOUNT_DISABLED`. Mở lại: mật khẩu cũ dùng được, phiên cũ vẫn hỏng. Đã ở trạng thái đó → `409 ACCOUNT_STATUS_CHANGED`. Quản lý (kể cả chính mình) → `404`.
- `GET /api/admin/customers?q=&status=&sort=created_desc|name_asc|upcoming_desc&page=` – item kèm `stats { bookedCount, upcomingCount, lastPlayedAt }` (`lastPlayedAt` = giờ bắt đầu đơn **đã check-in** gần nhất); `meta` thêm `sort`, `serverTime`.
- `GET /api/admin/customers/:id` – `stats { bookedCount, upcomingCount, pastCount, cancelledCount, activeSeriesCount, lastPlayedAt }`, `recentBookings` (5 đơn gần nhất, cùng dạng item của `/api/admin/bookings`). Không phải khách → `404 CUSTOMER_NOT_FOUND`.
- `PATCH /api/admin/customers/:id/status` – `{ isActive, cancelUpcoming?, reason? }`; `cancelUpcoming: true` (chỉ khi ngừng) bắt buộc `reason` 5–300 ký tự, huỷ mọi đơn `PENDING` / `CONFIRMED` chưa bắt đầu cùng lúc với ngừng. Response luôn `{ data: { customer, cancelledCount } }`.
- `GET /api/admin/bookings?customerId=` – mọi đơn của một khách (bỏ khoảng ngày; đi cùng `recurringId` → AND), `meta.customer { id, name }` (`null` khi mã không phải khách).

## Thư mục Quản lý – Công việc
- Bảng Kanban (tasks, bước 11), chỉ `ADMIN` (nhân viên, khách → `403`, vai trò kiểm trước giới hạn và `validate`). Mọi response (kể cả lỗi) `Cache-Control: no-store`. **Chạy ngay sau `npm run db:seed`**, từ trên xuống, đăng nhập `admin@demo.local`. Id lấy động theo tiêu đề việc mẫu (`tkNetTaskId`, `tkUnassignedTaskId`, `tkOtherStaffTaskId`, `tkSaoMaiVenueId`, `tkSaoMaiCourtId`, `tkStaffId`); việc tạo mới → `tkTaskId`, `tkTaskVersion` và **bị xoá ở cuối thư mục** (chạy lại không tích việc).
- **Giới hạn ghi: 120 thao tác / 15 phút / tài khoản**, MỘT bộ đếm chung cho 5 route ghi của cả Quản lý và Nhân viên (`POST /api/admin/tasks`, `PATCH /api/admin/tasks/:id`, `POST …/:id/move`, `DELETE …/:id`, `POST /api/staff/tasks/:id/transition`), **đếm mọi kết quả** kể cả lần lỗi `400` / `404` / `409` / `422` và `403 DEMO_ACCOUNT_READONLY`; vượt → `429 TOO_MANY_REQUESTS` "Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút". `GET` chỉ theo giới hạn chung 300 / 15 phút / IP. Bộ đếm trong bộ nhớ: **reset = khởi động lại API**; không có biến môi trường để đổi. Thư mục Postman dùng ~14 lượt ghi của `admin@`, thư mục Nhân viên ~6 lượt của `staff@`.
- **Bản demo** (`DEMO_READONLY_EMAILS`): Quản lý demo **được** tạo / sửa / kéo / xoá việc do tài khoản seed tạo **và** có người làm hiện tại là nhân viên seed (hoặc chưa giao), và chỉ giao cho nhân viên seed (`staff@`, `staff2@`); còn lại → `403 DEMO_ACCOUNT_READONLY` "Tài khoản demo không được thực hiện thao tác này" (kiểm ở service, sau `404`, trước `409`). Gắn đơn của khách thật được (thẻ chỉ có mã đơn, sân, giờ). Nhân viên demo chuyển bước việc của mình như thường. Thêm (sửa theo review bảo mật 2026-11-25): việc **chưa Xong do tài khoản seed tạo tối đa 50** – tạo mới hoặc đưa việc seed ra khỏi Xong (kể cả nhân viên Hoàn tác, kể cả Quản lý thật) khi đã đủ 50 → `422 TASK_LIMIT_REACHED` "Bản demo đã đạt giới hạn 50 công việc chưa xong" (M-2); người xem demo **không thấy mô tả** của việc không do tài khoản seed tạo: `description: null`, `descriptionHidden: true` (M-3). Máy dev (biến rỗng) không có hai quy tắc này và không tốn câu SQL nào thêm.
- `GET /api/admin/tasks?venueId=&assigneeId=&due=&doneLimit=` – `{ data: { columns: { NEW, ASSIGNED, IN_PROGRESS, DONE }, counts, openTotal, openLimit: 500, doneLimit }, meta: { serverTime } }`. Thẻ trên bảng **không có** `description` / `descriptionHidden` (L-5) – mô tả chỉ ở `GET /:id`, response tạo / sửa / kéo và Việc của tôi. Lọc AND: `venueId` (số | `none`), `assigneeId` (số | `unassigned` | `inactive`), `due` (`overdue` | `today` | `next7` | `none`; chỉ `overdue` loại việc Xong). **Giá trị sai bị bỏ qua, không `400`.** Cột Xong theo giờ xong mới nhất, `doneLimit` bội 20 (20..500, sai → 20); 3 cột còn lại trả đủ.
- `TaskView`: `{ id, title, description, descriptionHidden, status, version, dueAt, completedAt, createdAt, updatedAt, createdBy { id, name }, assignee { id, name, isActive } | null, attachment }` – `attachment` = `null` | `{ type: "COURT", court, venue }` | `{ type: "BOOKING", booking { id, startAt, endAt, cancelled }, court, venue }` (`court` / `venue` = `{ id, name, isActive }`). Không có `position`, không thông tin khách, không email / SĐT người làm.
- `GET /api/admin/tasks/assignees?venueId=` – nhân viên đang hoạt động (của cụm), `[{ id, name, venues: [{ id, name }] }]`, tối đa 200; `venueId` sai → `400`. `GET /api/admin/tasks/:id` – một `TaskView`, không có → `404 TASK_NOT_FOUND`.
- `POST /api/admin/tasks` – body strict `{ title, description?, courtId? | bookingId?, dueAt?, assigneeId? }` → `201`. Tiêu đề 3–120 ký tự (đếm `.length`, gộp khoảng trắng, không xuống dòng); mô tả ≤ 2.000, giữ xuống dòng; `dueAt` ISO có múi giờ, bước 15 phút, sau hiện tại, ≤ 90 ngày. Không người làm → đầu cột Mới; có → đầu Đã giao.
- `PATCH /api/admin/tasks/:id` – `{ version, …ít nhất một trường }` (gửi `courtId` hoặc `bookingId` → thay cả gắn kèm; `null` = bỏ). Giao / đổi người → đầu Đã giao (xoá giờ xong); `assigneeId: null` → đầu Mới. Bỏ gắn kèm không kiểm lại người làm (người làm đã ngừng hoạt động vẫn bỏ gắn được). Mọi trường gửi lên bằng giá trị đang lưu → `200` việc hiện tại, không ghi, **không tăng `version`**. `POST /api/admin/tasks/:id/move` – `{ version, status, afterId (null = đầu cột), assigneeId? }`: cùng cột chỉ đổi thứ tự (không kiểm / không tăng `version`); khác cột kiểm `version`; vào Xong luôn lên đầu; Xong → Xong không đổi gì; `afterId` không ở cột đích → đầu cột; `afterId` = chính nó → `400`. `DELETE /api/admin/tasks/:id?version=` → `204`.
- Thứ tự lỗi: `401` → `403 FORBIDDEN` → `429` → `400` (schema) → `400` (`afterId` = chính nó) → `404 TASK_NOT_FOUND` → `403 DEMO_ACCOUNT_READONLY` → `409 TASK_CHANGED` → `400` phụ thuộc dữ liệu (hạn quá khứ / > 90 ngày, đổi người qua `move`) → `422` (`TASK_ASSIGNEE_INVALID`, `TASK_ASSIGNEE_REQUIRED`, `TASK_COURT_NOT_FOUND`, `TASK_COURT_INACTIVE`, `TASK_BOOKING_NOT_FOUND`, `TASK_BOOKING_CANCELLED`, `TASK_LIMIT_REACHED` – tối đa 500 việc chưa Xong, áp khi tạo và mọi đường rời Xong). Chờ khoá quá lâu → `503 SERVER_BUSY`. Method / đường dẫn không có dưới `/api/admin/tasks` → `404 NOT_FOUND` ngay trong router (sau `401` / `403`).

## Thư mục Nhân viên – Công việc
- Việc của tôi (tasks, bước 11), chỉ `STAFF` (Quản lý, khách → `403`). **Chạy riêng được** ngay sau `npm run db:seed`: thư mục tự đăng nhập `staff2@demo.local` lấy mã việc "Kiểm tra đèn nhà thi đấu" (`tkOtherStaffTaskId`) rồi đăng nhập lại `staff@` (BUG-02). Chạy cả hai thư mục một lệnh: `npx newman run docs/api/sports-facility.postman_collection.json -e docs/api/sfm-local.postman_environment.json --folder "Quản lý – Công việc" --folder "Nhân viên – Công việc"`; chạy riêng: chỉ `--folder "Nhân viên – Công việc"`. Đường dẫn không có dưới `/api/staff/tasks` → `404 NOT_FOUND` ngay (không rơi xuống `/api/staff`, không đếm bộ đếm 300 hai lần). Dùng chung bộ đếm 300 / 15 phút / tài khoản với `/api/staff` (lịch sân) và trần IP riêng; lệnh chuyển bước tính thêm vào bộ đếm ghi 120 ở trên.
- `GET /api/staff/tasks` – `{ data: { ASSIGNED, IN_PROGRESS, DONE, doneTotal, doneLimit: 50 }, meta: { serverTime } }`: chỉ việc giao cho mình (bị gỡ cụm vẫn thấy); Đã giao / Đang làm theo thứ tự Quản lý xếp, Xong chỉ việc xong trong 7 ngày, mới nhất trước, **tối đa 50 việc** (M-1); `doneTotal` = tổng việc Xong trong 7 ngày (web hiện "còn n việc" khi lớn hơn `DONE.length`).
- `POST /api/staff/tasks/:id/transition` – `{ version, status }` (`ASSIGNED` | `IN_PROGRESS` | `DONE`; `NEW` → `400`). Chỉ một bước: Đã giao → Đang làm, Đang làm → Xong, Đang làm → Đã giao, Xong → Đang làm; khác (kể cả cùng trạng thái) → `422 TASK_TRANSITION_INVALID`. Việc của người khác / không tồn tại → cùng `404 TASK_NOT_FOUND`; `version` cũ → `409 TASK_CHANGED`; Hoàn tác Xong khi đã đủ 500 việc chưa Xong → `422 TASK_LIMIT_REACHED`.

## Thư mục Quản lý – Tổng quan
- Trang tổng quan admin (admin-dashboard, bước 13): 4 API **chỉ đọc**, chỉ `ADMIN` (nhân viên, khách → `403`, vai trò kiểm **trước** `validate`; chưa đăng nhập → `401`). Mọi response (kể cả lỗi) `Cache-Control: no-store` (khối sắp diễn ra có họ tên khách). Rate limit chung 300 / 15 phút / IP, không bộ đếm riêng. Quản lý demo xem như Quản lý thường (không có route ghi; không trả SĐT / email). Mọi response 200 có `meta.serverTime` (ISO UTC). **Chạy riêng được** ngay sau `npm run db:seed`: `npx newman run docs/api/sports-facility.postman_collection.json -e docs/api/sfm-local.postman_environment.json --folder "Quản lý – Tổng quan"` (id cụm lấy động vào `dbVenueId`; request cuối đăng nhập `staff@` để thử `403`).
- `GET /api/admin/dashboard/revenue?venueId=` – 3 kỳ `today` / `week` (Thứ Hai – Chủ Nhật) / `month` (trọn tháng lịch) theo **ngày chơi** giờ VN, gồm cả đơn đã đặt cho phần còn lại của kỳ; chỉ đơn `CONFIRMED` + `CHECKED_IN`; đơn của sân / cụm đã ngừng vẫn tính. Mỗi kỳ: `amount` (chuỗi chữ số VND, ví dụ `"750000"`), `count`, `previous { from, to, amount, count }` (hôm qua / tuần trước / tháng trước), `direction` (`up` / `down` / `same` theo số chính xác), `changePercent` (số nguyên làm tròn nửa xa 0; `null` khi kỳ trước 0 ₫).
- `GET /api/admin/dashboard/today?venueId=` – `date`, `counts { playing, checkedIn, created, cancelled }` (đơn chưa huỷ chơi hôm nay / trong đó đã nhận sân / tạo hôm nay mọi trạng thái / huỷ hôm nay), `upcoming` tối đa 5 đơn `PENDING` / `CONFIRMED` bắt đầu từ bây giờ tới hết hôm nay (`startTime`, `endTime` giờ VN, `"24:00"` khi kết thúc nửa đêm; `venue`, `court`, `customerName` – không SĐT / email).
- `GET /api/admin/dashboard/occupancy?venueId=&range=7|30` – tỷ lệ lấp đầy theo khung 60 phút, `range` ngày gần nhất tới hết hôm nay (mặc định 7). Chỉ sân con đang hoạt động của cụm đang hoạt động, chỉ phần đơn nằm trong giờ mở cửa hiện tại; mỗi khung `{ hour, label, bookedMinutes, capacityMinutes, rate }`, `rate` ≤ 100 hoặc `null` (không cụm nào mở – "Đóng cửa"); `total` (`rate` = Σ phút đã đặt ÷ Σ sức chứa); `hasActiveCourts: false` + `hours: []` khi không có sân con đang hoạt động (kể cả cụm ngừng).
- `GET /api/admin/dashboard/overdue-tasks` – `{ count }` việc có hạn < bây giờ, chưa Xong, toàn hệ thống (không nhận tham số; tham số lạ bị bỏ).
- Lỗi: `venueId` / `range` sai định dạng hoặc lặp → `400 BAD_REQUEST` (`details[0].field`); cụm không tồn tại → `404 VENUE_NOT_FOUND`.

## Thư mục Live chat

- Chạy từ trên xuống: đăng nhập `customer@demo.local` (không có cuộc chat mở sau seed) → **start** → **Tạo cuộc** → gửi tin, gửi lại cùng `clientMsgId` (200, không tin trùng), tin sai (400), đang gõ, đã đọc → đăng nhập `staff@demo.local` → **Hộp thư** (danh sách, chi tiết có SĐT, trả lời, kết thúc) → đăng nhập lại khách để thấy `409 CHAT_CLOSED` và lịch sử 30 ngày.
- Biến collection: `chatVenueId`, `chatConvId`, `chatMsgId` (pre-request tự sinh `{{$guid}}`), `chatLastMsgId`, `chatInboxConvId`. Chạy lại khi cuộc cũ còn mở: `Tạo cuộc` trả `409 CHAT_ALREADY_OPEN` và tự lấy lại mã cuộc.
- Giới hạn: tin 1–1.000 ký tự; khách 10 tin / phút, nhân viên 30 tin / phút (tin đầu tạo cuộc tính chung); 5 cuộc mới / 24 giờ / khách; mỗi khách 1 cuộc mở. Cuộc 24 giờ không có tin chữ tự kết thúc; cuộc đã kết thúc lưu 90 ngày.
- Seed: `khach2@` có 1 cuộc đang mở ở Ánh Dương (1 tin chưa đọc cho `staff@`), `customer@` có 1 cuộc đã kết thúc hôm qua. Mỗi lần seed xoá và tạo lại chat của tài khoản seed; cuộc chat của khách thật không bị đụng. Trên bản demo công khai, Nhân viên / Quản lý demo chỉ thấy (và chỉ trả lời / kết thúc được) cuộc của khách seed.

## Real-time (SSE)

`GET /api/chat/stream` (khách, nhân viên, Quản lý; cần cookie phiên, chưa đăng nhập → `401` JSON) trả `text/event-stream`. Thử bằng `curl` (đăng nhập trước để có cookie):

```bash
curl -c cookies.txt -H "Content-Type: application/json" \
  -d '{"email":"customer@demo.local","password":"Demo@12345"}' http://localhost:5000/api/auth/login
curl -N -b cookies.txt http://localhost:5000/api/chat/stream
# nối lại kèm tin đã nhận cuối cùng:
curl -N -b cookies.txt -H "Last-Event-ID: 123" http://localhost:5000/api/chat/stream
```

| Sự kiện | Ý nghĩa |
| --- | --- |
| `retry: 2000` | Trình duyệt nối lại sau 2 giây |
| `ready` | `{ serverTime, resume: "ok" \| "resync" }`; `resync` = web phải tải lại toàn bộ (mốc `Last-Event-ID` đã mất hoặc quá 200 tin) |
| `message` | Tin mới (MessageDto + `venueId`); **chỉ sự kiện này có `id:`** (= id tin) để `Last-Event-ID` bắt kịp |
| `read`, `typing`, `conversation` | Đã xem, đang gõ, cuộc mới / đã kết thúc (sự kiện tạm, không bắt kịp; web tải lại sau khi nối lại) |
| `: ping` | Heartbeat mỗi 20 giây giữ kết nối qua proxy |
| `rotate` | Máy chủ sắp đóng luồng (sau khoảng 90 giây ± 10, hoặc deploy lại, hoặc luồng thứ 6 của tài khoản): trình duyệt tự nối lại, quyền được kiểm lại |
| `session-expired` | Phiên hết hạn / tài khoản bị ngừng: đóng luồng, mời đăng nhập lại |

Giới hạn: 5 luồng / tài khoản (luồng thứ 6 đóng luồng cũ nhất bằng `rotate`), 1.000 luồng / tiến trình (hết chỗ → `503 SERVER_BUSY`), 20 lần nối / phút / tài khoản. Chỉ chạy 1 instance API (xem `docs/deploy.md`).

## Email khi chạy dev (Mailpit)
Bước 12 (`docs/features/email/`): API gửi email sau khi **đặt sân, đặt chuỗi, khách huỷ đơn / chuỗi, Quản lý huỷ hộ đơn / chuỗi, ngừng khách kèm huỷ** – 7 sự kiện, mỗi thao tác tối đa 1 thư, gửi **sau commit** và **không chờ** (response đặt / huỷ không đổi). Không có endpoint mới: dùng các request đặt / huỷ có sẵn trong collection rồi xem thư ở Mailpit.

**Biến môi trường** (`api/.env`, mẫu ở khối "Email (bước 12)" trong `api/.env.example`):

| Biến | Mặc định | Ghi chú |
| --- | --- | --- |
| `SMTP_HOST` | (trống) | **Trống = tắt email**: API vẫn chạy, log 1 dòng `Email đang tắt (thiếu SMTP_HOST)` lúc khởi động. Mailpit: `127.0.0.1` |
| `SMTP_PORT` | `1025` | Số nguyên 1–65535 |
| `SMTP_SECURE` | `false` | `"true"` / `"false"`. `true` = TLS ngay từ đầu (465); `false` = STARTTLS (587). Mailpit: `false`. **Production:** `false` thì **bắt buộc** STARTTLS (`requireTLS` – máy chủ không hỗ trợ thì lỗi, không gửi dạng rõ); cả hai cách TLS tối thiểu 1.2, luôn kiểm chứng chỉ. Dev không ép TLS |
| `SMTP_USER`, `SMTP_PASS` | (trống) | Có cả hai hoặc để trống cả hai (Mailpit không cần). Không bao giờ in ra log |
| `SMTP_FROM` | `Sân thể thao <no-reply@sfm.local>` | `email` hoặc `Tên <email>`, không xuống dòng, không có `,` `;` `"` (kể cả trong tên hiển thị) |
| `WEB_URL` | `http://localhost:3000` | Chỉ origin, để dựng link "Xem đơn của tôi" / "Đặt sân khác". Có đường dẫn / query → API không khởi động; `/` cuối được tự bỏ |
| `EMAIL_DAILY_LIMIT` | `200` | Số nguyên ≥ 1: tổng email / 24 giờ (cửa sổ trượt) cho **cả hệ thống**. Vượt → bỏ qua, log `skipped reason=global_limit`, đặt / huỷ vẫn thành công. Đếm trong bộ nhớ |

Production **có** `SMTP_HOST` thì bắt buộc tự khai báo `SMTP_PORT`, `SMTP_FROM` (tên miền không phải `sfm.local`), `WEB_URL` dạng `https://` – sai thì API dừng với lỗi cấu hình (không in giá trị bí mật). Production **không** `SMTP_HOST` → email tắt, không bắt gì thêm (CI "chạy thử server production" không cần secret SMTP). Checklist deploy: `docs/features/auth/design.md` mục 2.12.

**Cài Mailpit trên Windows (không Docker).** Các chỗ ghi *(cần kiểm khi chạy)* chưa được chạy thử – xác nhận bằng trang release hoặc `mailpit.exe --help`.
1. Tải bản mới nhất ở `https://github.com/axllent/mailpit/releases`: `mailpit-windows-amd64.zip` (máy ARM: `mailpit-windows-arm64.zip`) *(cần kiểm khi chạy: tên tệp trên trang release)*. Hoặc Scoop: `scoop install mailpit` *(cần kiểm khi chạy: `scoop search mailpit` để biết bucket)*.
2. Giải nén vào `C:\tools\mailpit\` (có `mailpit.exe`); có thể thêm thư mục này vào `PATH`.
3. Chạy trong một terminal riêng, **chỉ nghe trên máy mình** (mặc định Mailpit nghe mọi giao diện mạng):
   ```
   C:\tools\mailpit\mailpit.exe --smtp 127.0.0.1:1025 --listen 127.0.0.1:8025
   ```
   `--smtp` là địa chỉ SMTP, `--listen` là giao diện web. Windows Firewall hỏi quyền thì chọn Cancel. `Ctrl+C` để tắt.
4. Mở `http://localhost:8025` để xem thư (xem trước HTML, bản text, "HTML Check", "Raw").
5. Mặc định Mailpit **xoá thư khi tắt**; muốn giữ thì thêm `--database C:\tools\mailpit\mailpit.db` (mặc định giữ 500 thư gần nhất, cờ `--max`) *(cần kiểm khi chạy: tên cờ bằng `mailpit.exe --help`)*.
6. Tự sửa `api/.env` theo `.env.example`: `SMTP_HOST=127.0.0.1`, `SMTP_PORT=1025`, `SMTP_SECURE=false`, `SMTP_USER=` và `SMTP_PASS=` để trống, `SMTP_FROM="Sân thể thao <no-reply@sfm.local>"`, `WEB_URL=http://localhost:3000`. Khởi động lại `npm run dev`.
7. Postman **Khách – Đặt sân → Đặt sân một lần** bằng `customer@demo.local` → thư "Xác nhận đặt sân – Đơn #… – dd/MM/yyyy" hiện trong Mailpit (máy dev **vẫn gửi** tới `@demo.local`; chỉ production mới bỏ qua tên miền này).
8. Thử SMTP lỗi: tắt Mailpit rồi đặt đơn → API vẫn trả `201` ngay; terminal API có dòng `[email] … attempt=1 error=ECONNECTION retry_in=30s …`, khoảng 2,5 phút sau có `result=failed attempts=3`. Bật lại Mailpit trong vòng 2 phút sau lần lỗi đầu → thư đến ở lần thử sau. SMTP **treo** (nhận kết nối nhưng không trả lời) thì Nodemailer tự báo `ETIMEDOUT` sau 5 / 5 / 8 giây (kết nối / chào / socket) và được thử lại; nếu tới 10 giây vẫn chưa xong thì log `result=failed attempts=1 error=ETIMEOUT_LOCAL reason=timeout_unknown` và **không thử lại** (thư có thể đã tới – tránh gửi 2 thư, BUG-01).

**Log:** mỗi thư một dòng `[email] kind=… ref=booking:<id>|recurring:<id>|customer:<id> result=sent|failed|skipped …`, địa chỉ đã che (`c***@demo.local`), chỉ mã lỗi SMTP – không mật khẩu, tiêu đề hay nội dung thư.

**Giới hạn đã chấp nhận (ADR-0014):** thư gửi ngay trong tiến trình API (không có bảng outbox) – API khởi động lại / deploy lúc còn thư chờ thử lại thì **mất thư đó**; quá 10 giây chưa gửi xong thì **không thử lại** (tối đa 1 lần – có thể mất thư, không gửi trùng). Hạn mức **20 thư / người nhận / 24 giờ** (khoá đếm chuẩn hoá theo hộp thư: bỏ `+tag`; Gmail / Googlemail bỏ thêm dấu chấm – thư vẫn gửi tới đúng địa chỉ gốc), **10 thư / tài khoản / 24 giờ**, **`EMAIL_DAILY_LIMIT` (mặc định 200) thư / 24 giờ cho cả hệ thống** (chạm thì log `warn` "global_limit reached" tối đa 1 lần / giờ); thư do Quản lý gây ra (huỷ hộ, ngừng khách kèm huỷ) không bị chặn và không bị tính và hàng đợi **tối đa 500 việc** đếm trong bộ nhớ (đặt lại khi khởi động lại). Thư chào "Chào bạn," – không chèn họ tên khách (người lạ đăng ký bằng email người khác không đưa được chữ tuỳ ý vào thư). Rủi ro còn lại: kẻ xấu có thể tiêu hết hạn mức để khách thật không nhận thư do chính khách đặt / huỷ (đơn vẫn thành công, xem ở "Đơn của tôi"); triệt để cần xác minh email khi đăng ký (bản 2). Trên bản demo production, **tài khoản `@demo.local` không nhận email** (log `skipped reason=demo_domain`); muốn giới thiệu email thì dùng ảnh chụp Mailpit hoặc tự đăng ký bằng email thật.

## Tài liệu API (OpenAPI / Swagger UI)
- Máy dev: chạy `cd api && npm run dev` rồi mở **http://localhost:5000/api/docs** (Swagger UI). File OpenAPI 3.1: `GET /api/docs/openapi.json`. Bản đã xuất nằm ở `docs/api/openapi.json` (import được vào Postman, Insomnia, Redocly…).
- Schema request (body, query, tham số đường dẫn) sinh **từ chính schema Zod** mà `validate()` dùng (`z.toJSONSchema` của Zod 4, không thư viện ngoài). Đường dẫn, quyền và mã lỗi chính khai báo trong `api/src/docs/openapi.routes.ts`; mã lỗi chung tự thêm: 400 `BAD_REQUEST` (có dữ liệu vào), 401 `UNAUTHORIZED` / `SESSION_EXPIRED` (cần đăng nhập), 403 `FORBIDDEN` (giới hạn vai trò), 429 `TOO_MANY_REQUESTS`, 500 `INTERNAL_ERROR`.
- **Thêm / đổi route hoặc schema:** sửa `openapi.routes.ts` nếu cần, chạy `cd api && npm run openapi` để ghi lại `docs/api/openapi.json` và commit. Test `src/docs/openapi.test.ts` báo đỏ khi file đã commit lệch với code, và gọi thử mọi route cần đăng nhập (phải trả 401, không 404).
- "Try it out": đăng nhập trước bằng `POST /api/auth/login` ngay trên trang (cookie `access_token` cùng origin được trình duyệt gửi kèm).
- Bật / tắt: mặc định **bật** khi `NODE_ENV` khác `production`, **tắt** khi production (`/api/docs` trả 404). Ghi đè bằng `API_DOCS_ENABLED=true|false`. Swagger UI lấy từ gói `swagger-ui-dist` và phục vụ từ chính API (không CDN, không script inline) nên Helmet CSP mặc định không phải nới.

## Log (pino)
- API log bằng **pino** (`api/src/lib/logger.ts`), mỗi request một dòng qua **pino-http** (method, đường dẫn **không có query**, mã trạng thái, thời gian; 4xx mức `warn`, 5xx mức `error`; `/api/health` không log).
- Dev: hiển thị dễ đọc bằng `pino-pretty`. Production: JSON một dòng / bản ghi (Railway / Render lọc được theo `level`). Mức log: `LOG_LEVEL` (mặc định `info`).
- **Không log body request.** Header `cookie`, `authorization`, `x-internal-key`, `set-cookie` và các trường `password*`, `token`, `SMTP_PASS`, `JWT_SECRET`… bị thay bằng `[REDACTED]` (redact của pino, có test).
- Dòng `[email] …` của thông báo email giữ nguyên nội dung (địa chỉ đã che), chỉ chuyển sang logger. Test đọc log bằng `captureLogs()` (khi `NODE_ENV=test` log ghi vào bộ nhớ, không in ra màn hình).

## Theo dõi lỗi (Sentry)
- Tuỳ chọn: chỉ bật khi đặt `SENTRY_DSN` (khởi tạo trong `api/src/instrument.ts`, nạp đầu tiên trong `server.ts`). Không có DSN → không làm gì; máy dev và CI không cần secret.
- Chỉ gửi **lỗi 500** (từ `errorHandler`) và **lỗi không bắt** (uncaughtException / unhandledRejection). Lỗi 4xx (`AppError`, body hỏng) và 503 `SERVER_BUSY` không gửi. Lỗi Prisma chỉ gửi tên + mã (message gốc có thể chứa tham số truy vấn).
- Không gửi dữ liệu cá nhân: `dataCollection` (tên mới của `sendDefaultPii` ở `@sentry/node` 11) tắt user, cookie, body, query, biến cục bộ; `beforeSend` xoá thêm cookie, header xác thực, body, query string, IP, email và bỏ query khỏi URL / transaction / breadcrumb.
- `SENTRY_ENVIRONMENT` (mặc định = `NODE_ENV`), `SENTRY_RELEASE` (Railway: tự lấy `RAILWAY_GIT_COMMIT_SHA`).
- Cần chủ dự án: tạo project **Node.js** trên sentry.io (gói miễn phí), lấy DSN ở *Settings → Client Keys (DSN)*, đặt `SENTRY_DSN` làm biến bí mật trên Railway. Thử: tạm gây lỗi 500 trên bản demo rồi xem issue trên Sentry – không được có cookie, token, body.

## Quy ước
- Đăng nhập dùng cookie httpOnly; Postman tự lưu và gửi cookie. Thử trạng thái chưa đăng nhập: xoá cookie `localhost` trong mục **Cookies**.
- Giờ gửi lên API là ISO 8601 có múi giờ: 18:00 giờ Việt Nam = `11:00:00.000Z` (hoặc `18:00:00+07:00`).
- Thêm endpoint mới → thêm request vào đúng thư mục trong Postman → **Export** (Collection v2.1) đè lên file collection ở đây và commit.
- **Không** commit environment có mật khẩu hay token thật. Environment cho server thật (nếu có) để ngoài repo.
