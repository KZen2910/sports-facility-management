# ADR-0033: Biểu đồ tự vẽ bằng SVG / `div` trong `components/charts/`, không thêm thư viện biểu đồ

- **Ngày:** 2026-12-14
- **Trạng thái:** Chấp nhận (2026-12-14, duyệt cùng `docs/features/admin-analytics/design.md`)

## Bối cảnh
Trang `/admin` (admin-dashboard TL-4) hiện tự vẽ hai biểu đồ:
- biểu đồ lấp đầy bằng `div`;
- sparkline bằng SVG.

Lúc đó đã ghi lại: khi cần biểu đồ đường hoặc nhiều chuỗi thì mới cân nhắc thư viện, và phải ghi ADR. Trang thống kê (`admin-analytics`) chính là lúc đó. Trang cần các dạng sau:
- cột đôi + đường + đường nét đứt của kỳ trước, có giá trị âm;
- thanh ngang;
- bảng nhiệt thứ × giờ;
- cột chồng.

Ràng buộc:
- dùng được ở màn 375 px;
- dùng được bằng bàn phím, nhãn là chữ thật, có bảng thay thế (AC-02.6);
- ngân sách JS (`npm run size`, ADR-0027);
- dự án portfolio Frontend nên code phải dễ giải thích.

## Các phương án
1. **Recharts 3.** Có sẵn nhiều dạng biểu đồ. Nhược điểm:
   - thêm khoảng 100 KB gzip (d3-*, lodash), dù chỉ nạp ở `/admin/analytics` qua `next/dynamic`;
   - `ResponsiveContainer` đo kích thước ở client;
   - a11y và tooltip theo bàn phím phải tự cấu hình;
   - bảng nhiệt không có sẵn, vẫn phải tự vẽ.
2. **Chart.js / ECharts.** Vẽ trên canvas nên trình đọc màn hình không đọc được nhãn. Cũng phải tự làm bảng thay thế. Bundle bằng hoặc lớn hơn phương án 1.
3. **Tự vẽ bằng SVG / `div`** với một bộ khung nhỏ dùng chung:
   - `scale.ts` (thuần): `linearScale`, `niceTicks`;
   - `ChartFrame`: figure, caption, chú giải chữ, "Xem dạng bảng", 4 trạng thái;
   - các component `TimeSeriesChart`, `BarList`, `Heatmap`, `StackedBars`.

   Ưu: 0 KB phụ thuộc, tự quản a11y, cùng cách làm với `/admin`, test bằng Testing Library và axe. Nhược: thêm khoảng 600–800 dòng TSX + test, tự lo phần chia trục và tooltip.

## Quyết định
Chọn phương án 3. Các quy ước:
- **Vị trí và tái sử dụng:** mọi biểu đồ nằm trong `web/src/components/charts/`. `BlockError` / `BlockEmpty` của admin-dashboard chuyển sang đây, chỗ cũ re-export lại.
- **Dữ liệu hiển thị:**
  - Số và nhãn là văn bản thật; phần màu có `aria-hidden`.
  - Mỗi điểm dữ liệu focus được và có `aria-label` đủ câu.
  - Biểu đồ nào cũng có bảng thay thế.
- **Màu:** lấy từ token `--chart-*`. Màu luôn đi kèm chữ hoặc dấu (−, "Lỗ", "Đóng cửa").
- **Kích thước:** SVG dùng `viewBox` với độ rộng điểm tối thiểu. Quá nhiều điểm thì cuộn ngang bên trong khung. Không đo `window` lúc render, nên không lệch hydrate.

## Hệ quả
- **Dễ hơn:**
  - Không tăng bundle.
  - Kiểm soát hoàn toàn a11y và bố cục mobile.
  - Trang sau (báo cáo năm, AI gợi ý giờ vắng) dùng lại được bộ component.
- **Khó hơn:**
  - Tự bảo trì phép chia trục và tooltip.
  - Dạng biểu đồ phức tạp (tròn, vùng chồng, zoom) sẽ tốn công. Nếu sau này cần nhiều dạng như vậy thì viết ADR mới, cân nhắc lại phương án 1 và chỉ nạp ở trang cần.
- **Việc cần làm thêm:** ghi kích thước chunk `/admin/analytics` bằng `npm run size` khi hoàn thành FE.
