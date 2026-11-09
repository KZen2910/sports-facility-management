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
| `customer@demo.local` | Khách hàng |

## Thư mục Admin – Cụm sân / Sân con / Môn
- Đăng nhập `admin@demo.local` trước (sửa email trong request **Xác thực → Đăng nhập**).
- Chạy theo thứ tự **Thêm môn → Thêm cụm sân → Thêm sân con**: id mới được lưu vào biến collection `adminSportId`, `adminVenueId`, `adminCourtId` để các request sửa / ngừng hoạt động dùng.
- Dữ liệu seed có sẵn cụm ngừng hoạt động **Sân bóng Hoàng Hôn** và sân con ngừng **Sân cầu lông 2** (trong Sân thể thao Ánh Dương). Đặt sân vào sân con / cụm / môn đang ngừng → `422 COURT_UNAVAILABLE`.
- Không có route xoá: chỉ ngừng hoạt động / mở lại (`PATCH .../status`).

## Quy ước
- Đăng nhập dùng cookie httpOnly; Postman tự lưu và gửi cookie. Thử trạng thái chưa đăng nhập: xoá cookie `localhost` trong mục **Cookies**.
- Giờ gửi lên API là ISO UTC: 18:00 giờ Việt Nam = `11:00:00.000Z`.
- Thêm endpoint mới → thêm request vào đúng thư mục trong Postman → **Export** (Collection v2.1) đè lên file collection ở đây và commit.
- **Không** commit environment có mật khẩu hay token thật. Environment cho server thật (nếu có) để ngoài repo.
