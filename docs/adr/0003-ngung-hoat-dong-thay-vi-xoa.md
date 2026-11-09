# ADR-0003: Ngừng hoạt động thay vì xoá; điều kiện một sân nhận đơn mới

- **Ngày:** 2026-11-08
- **Trạng thái:** Chấp nhận (2026-11-08, duyệt cùng `docs/features/venues/design.md`)

## Bối cảnh
Cụm sân, sân con và môn được nhiều bảng tham chiếu (`bookings`, `recurring_bookings`, `price_rules`, `tasks`, `staff_venues`). Xoá cứng làm mất lịch sử đơn và doanh thu, hoặc bị khoá ngoại chặn. Đồng thời nhiều chức năng sau (đặt sân, đặt định kỳ, trang công khai, sitemap, lịch nhân viên) cần một định nghĩa chung "sân nào đang nhận đơn". Một đơn có thể được tạo đúng lúc Quản lý ngừng hoạt động cụm sân.

## Các phương án
1. **Xoá cứng có cascade**: đơn giản, nhưng mất lịch sử đơn – không chấp nhận được.
2. **Xoá mềm bằng `deleted_at`**: giữ dữ liệu, nhưng "đã xoá" khó mở lại và dễ quên lọc ở mọi truy vấn.
3. **Cờ `is_active` trên `venues`, `courts`, `sports`, không có thao tác xoá**: mở lại được; mỗi cấp giữ cờ riêng (ngừng cụm không ghi đè cờ sân con).

## Quyết định
Chọn phương án 3. Một sân con **nhận đơn mới** khi `courts.is_active AND venues.is_active AND sports.is_active`. Điều kiện này:
- viết một lần ở `api/src/modules/courts/court.policy.ts` (`bookableCourtWhere`) cho các truy vấn đọc (trang công khai, tìm sân);
- được kiểm tra **trong cùng câu khoá dòng** khi tạo đơn: `SELECT ... FROM courts c JOIN venues v ... JOIN sports s ... WHERE c.id = ? FOR UPDATE OF c FOR SHARE OF v, s`. Khoá chia sẻ trên cụm / môn không làm các đơn chặn nhau, nhưng lệnh `UPDATE ... SET is_active = false` của Quản lý phải chờ các đơn đang chạy commit (mở rộng ADR-0001).

## Hệ quả
- Không có route `DELETE` cho cụm sân, sân con, môn.
- Mọi chỗ tạo đơn (đặt một lần, định kỳ, admin đặt hộ) dùng cùng câu khoá trên; sân không nhận đơn → 422 `COURT_UNAVAILABLE`.
- Đơn đã có trước khi ngừng hoạt động vẫn giữ nguyên; huỷ hàng loạt là việc của chức năng quản lý đơn.
- Trang công khai và sitemap (bước 4) phải lọc bằng `bookableCourtWhere` / `venues.is_active`.
