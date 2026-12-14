# ADR-0032: Chi phí nhập theo cụm – tháng, phân bổ đều theo ngày bằng Decimal, khoá lạc quan bằng `version`

- **Ngày:** 2026-12-14
- **Trạng thái:** Chấp nhận (2026-12-14, duyệt cùng `docs/features/admin-analytics/design.md`)

## Bối cảnh
Trang thống kê (`admin-analytics`) phải tính lợi nhuận = doanh thu − chi phí:

- theo ngày, tuần, tháng;
- cho một khoảng ngày bất kỳ, dài tối đa 366 ngày.

Chủ dự án đã chốt cách nhập chi phí: Quản lý nhập **theo tháng và theo cụm sân**. Doanh thu thì tính theo ngày chơi, giờ VN.

Vì vậy cần một quy tắc chuyển chi phí tháng xuống từng ngày, và quy tắc đó phải:
1. cho tổng các ngày của một tháng đúng bằng số đã nhập, đúng tới từng đồng;
2. cho kết quả ổn định, tức số của ngày đã qua không đổi khi có thêm đơn mới;
3. dễ giải thích và dễ test.

Ngoài ra còn hai việc:
- Hai Quản lý có thể cùng sửa một khoản chi, cần phát hiện và báo cho người lưu sau.
- Đây là bảng tiền đầu tiên không gắn với đơn đặt sân. Cách lưu "tháng" và cách phân bổ sẽ được các chức năng sau dùng lại: ngân sách, báo cáo năm, AI gợi ý giá.

## Các phương án

**Cách lưu tháng:**
1. `CHAR(7)` `"yyyy-MM"`. Dễ đọc, nhưng không có kiểu ngày nên DB không kiểm được, và so khoảng phải dựa vào so chuỗi.
2. `INT` `yyyymm`. Gọn, nhưng tháng 13 vẫn lưu được, và phải tự đổi qua lại.
3. **`DATE` = ngày 1 của tháng** (`toDbDate("yyyy-MM-01")`) kèm `CHECK (DAY(month) = 1)`. So khoảng và sắp xếp tự nhiên, cùng quy ước với `birth_date` và `recurring_bookings`.

**Phân bổ xuống ngày (Q5 của requirements):**
- A. **Chia đều theo ngày lịch.** Mỗi ngày nhận `floor(C ÷ n)`, ngày cuối tháng nhận thêm phần dư.
- B. Theo tỷ lệ doanh thu hoặc giờ đã bán của từng ngày. Số không ổn định: ngày đã qua đổi khi có đơn mới. Ngày vắng gần như không chịu chi phí, lệch thực tế với chi phí cố định như tiền thuê.
- C. Không phân bổ: chỉ hiện lợi nhuận khi xem theo tháng. Mất phần "lợi nhuận theo tuần" mà chủ dự án đã nêu.
- D. Kết hợp: danh mục cố định chia theo ngày, danh mục biến đổi chia theo giờ. Khó giải thích, khó test.

**Nơi tính phân bổ:**
1. Trong SQL: nối với bảng lịch hoặc CTE đệ quy sinh ngày. Câu SQL dài và khó test, phép chia trên `DECIMAL` của MySQL cần cẩn thận về số chữ số.
2. **Trong Node bằng `Prisma.Decimal`**, chạy trên các tổng (cụm, tháng, danh mục). Mỗi kỳ có tối đa 13 tháng × số cụm × 8 danh mục, tức vài trăm dòng.

**Chia phần của kỳ cho từng danh mục** (biểu đồ chi phí theo danh mục):
1. Phân bổ riêng từng (cụm, tháng, danh mục) theo cách A. Tổng các danh mục có thể lệch vài đồng so với phân bổ tổng cụm – tháng.
2. **Phân bổ tổng cụm – tháng theo cách A, rồi chia phần đó cho danh mục bằng phương pháp phần dư lớn nhất.** Tổng các danh mục luôn bằng thẻ Chi phí.

**Phát hiện hai người cùng sửa:**
1. Khoá bi quan (`SELECT … FOR UPDATE` lúc mở form). Không làm được qua HTTP không trạng thái.
2. So `updated_at`. Độ chính xác mili giây vẫn có thể trùng; lại phụ thuộc đồng hồ.
3. **Cột `version INT`**: `UPDATE … SET version = version + 1 WHERE id = ? AND version = ?`, 0 dòng bị sửa thì 409. Cách này đã dùng ở `tasks` và `seasonal_themes`.

## Quyết định
- Tháng lưu kiểu **`DATE` ngày 1** (phương án lưu số 3).
- Phân bổ theo **cách A**, tính **trong Node bằng `Decimal`**. Quy ước cụ thể:
  - Gọi `base = C.divToInt(n)`, `rem = C − base × n`.
  - Chi phí của một khoảng = `base × (số ngày của tháng nằm trong khoảng)`, cộng thêm `rem` nếu khoảng chứa ngày cuối tháng.
  - Phép phân bổ có tính cộng dồn theo ngày, nên Σ các điểm (ngày / tuần / tháng) = chi phí của cả kỳ. Kỳ trùng trọn tháng thì ra đúng số đã nhập.
- Chi phí theo danh mục dùng **phương pháp chia số 2** (phần dư lớn nhất). Hoà thì theo thứ tự cố định của enum.
- Khoá lạc quan bằng **`version`**:
  - Phân biệt 404 và 409 bằng một câu đọc lại `id`.
  - Tháng và cụm của một khoản chi **không sửa được**: muốn đổi thì xoá rồi thêm lại.
- Cụm – tháng "không có chi phí" lưu ở bảng riêng `venue_expense_free_months`, khoá chính `(venue_id, month)`. Thêm khoản chi đầu tiên thì xoá dấu ngay trong cùng transaction. Hai bên chạy đua chỉ để lại một dấu thừa, và mọi chỗ đọc đều coi "có khoản" là đã nhập, nên không cần khoá.

## Hệ quả
- **Dễ hơn:**
  - Tổng luôn khớp: thẻ = Σ điểm = Σ danh mục = file Excel.
  - Hàm phân bổ là hàm thuần nên test được bằng ví dụ cụ thể: 31.000.000 ₫ tháng 12, kỳ 7 ngày = 7.000.000 ₫; 10.000.000 ₫ tháng 12 → 322.580 / 322.600 ₫.
  - Chức năng sau (ngân sách, so sánh năm) dùng lại được `allocatedCost`.
- **Khó hơn / hạn chế:**
  - Ngày cuối tháng "gánh" vài đồng dư, nên khi xem theo ngày có thể lệch nhẹ.
  - Chi phí biến đổi (điện theo giờ chơi) bị dàn đều.
  - Không có chi phí theo môn hay theo sân con. Khi lọc theo môn thì ẩn lợi nhuận (BR-12).
- **Việc cần làm thêm:**
  - Kiểm CHECK được thêm tay trong migration không gây drift với Prisma.
  - Nếu sau này cần chi phí theo ngày thật, có thể thêm cột ngày tuỳ chọn mà không phá quy ước tháng. Khi đó viết ADR mới thay thế phần phân bổ.
