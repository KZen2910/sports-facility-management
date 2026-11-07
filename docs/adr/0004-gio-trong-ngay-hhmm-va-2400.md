# ADR-0004: Giờ trong ngày lưu `HH:mm` giờ Việt Nam, `24:00` là cuối ngày

- **Ngày:** 2026-11-08
- **Trạng thái:** Chấp nhận (2026-11-08, duyệt cùng `docs/features/venues/design.md`)

## Bối cảnh
Giờ mở cửa (`venues.open_time`, `close_time`), bảng giá (`price_rules.start_time`, `end_time`) và đơn định kỳ lưu "giờ trong ngày" kiểu `CHAR(5)` theo giờ Việt Nam. Nhiều sân mở tới nửa đêm, nhưng `"HH:mm"` thông thường chỉ đi tới `23:59`; hàm `hhmmToMinutes` hiện chỉ nhận `00:00`–`23:59`.

## Các phương án
1. **Giới hạn tối đa `23:30`**: không phải sửa gì, nhưng mất ca cuối 23:00–24:00.
2. **Dùng `23:59`**: lệch lưới 30 phút, ca cuối lẻ 59 phút, giá tính sai.
3. **Cho phép `24:00` cho mốc kết thúc** (ISO 8601 cho phép), hiểu mọi khung là khoảng nửa mở `[start, end)` theo phút 0–1440.
4. **Đổi sang `TIME` hoặc số phút `SMALLINT`**: chặt kiểu hơn nhưng phải đổi schema nhiều bảng.

## Quyết định
Chọn phương án 3. Giữ `CHAR(5)`; mốc bắt đầu `00:00`–`23:30`, mốc kết thúc `00:30`–`24:00` (giờ mở cửa thêm ràng buộc riêng). `hhmmToMinutes("24:00") = 1440`. Không hỗ trợ khung qua nửa đêm.

## Hệ quả
- Một chỗ sửa (`api/src/utils/time.ts`) kèm test; bước 3 (bảng giá), 4 (lưới giờ trống), 7 (định kỳ) dùng chung.
- Khi so một đơn với khung giờ, tính phút kết thúc bằng `phút bắt đầu + thời lượng` thay vì đổi `endAt` sang giờ VN (đơn kết thúc 24:00 sẽ ra `00:00` ngày hôm sau).
- Giao diện hiển thị đúng chuỗi `24:00`, không đổi thành `00:00`.
