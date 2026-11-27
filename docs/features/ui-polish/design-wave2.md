# Đợt 2 – Trang Tổng quan `/admin` (10 điểm)

Cập nhật: 2026-11-27. Chủ dự án chọn làm cả 10 điểm ("làm đợt 2"). Không vẽ lại Figma; chỗ lệch so với `docs/features/admin-dashboard/ui-design.md` ghi vào mục 4 của file này.

## 1. Thay đổi API: chuỗi doanh thu theo ngày (điểm 7 – sparkline)

Mở rộng `GET /api/admin/dashboard/revenue` (không thêm endpoint, trang chỉ gọi một lần như cũ). Mỗi phần tử `periods[]` thêm trường `series`:

```jsonc
{
  "key": "week",
  "from": "2026-11-23",
  "to": "2026-11-29",
  "amount": "4200000",
  "count": 31,
  "previous": { "...": "không đổi" },
  "direction": "up",
  "changePercent": 12.5,
  "series": [
    { "date": "2026-11-23", "amount": "540000" },
    { "date": "2026-11-24", "amount": "0" }
    // ... mỗi ngày một phần tử, đủ ngày, tăng dần
  ]
}
```

| Kỳ | `series` gồm các ngày | Số phần tử |
| --- | --- | --- |
| `today` | 7 ngày gần nhất tính tới hôm nay: `today − 6` … `today` (thẻ "Hôm nay" có xu hướng tuần) | 7 |
| `week` | `from` … `to` của kỳ (Thứ Hai – Chủ Nhật, có cả ngày chưa tới) | 7 |
| `month` | `from` … `to` của kỳ (trọn tháng lịch, có cả ngày chưa tới) | 28–31 |

Quy tắc:
- **Cùng định nghĩa doanh thu với `amount`**: theo ngày chơi (giờ VN) của `start_at`, cùng `REVENUE_STATUSES`, cùng bộ lọc `venueId` (mọi sân con, kể cả sân ngừng). Tổng `series` của `week` và `month` phải bằng đúng `amount` của kỳ đó (test bắt buộc).
- Ngày không có đơn → `"0"` (không bỏ ngày). Tiền là chuỗi chữ số (Decimal `toFixed(0)`), không `Float`.
- Ngày VN: Việt Nam không có giờ mùa hè, nhóm theo `DATE(b.start_at + INTERVAL 7 HOUR)` hoặc tương đương; điều kiện lọc vẫn là khoảng `start_at` (UTC) để dùng index.
- **Một câu SQL thêm** (GROUP BY ngày) trên khoảng `[min(today−6, week.from, month.from), max(week.to, month.to)]`; cụm không có sân con → mọi ngày `"0"`, không chạy câu.
- Không đổi quyền (ADMIN), không đổi query string, không đổi các trường cũ (client cũ vẫn chạy).
- Cập nhật OpenAPI, Postman, `docs/features/admin-dashboard/design.md` (ghi chú mở rộng ở mục API doanh thu).

## 2. Mười điểm giao diện

| # | Điểm | Cách làm |
| --- | --- | --- |
| 1 | Bỏ câu "Tạm tính theo ngày chơi, gồm đơn chưa diễn ra" lặp ở 3 thẻ | Một dòng chú thích chung dưới hàng thẻ doanh thu |
| 2 | Gom thanh công cụ | Một hàng: Cụm sân · Khoảng (7 / 30 ngày, chuyển ra từ thẻ biểu đồ) · "Cập nhật lúc HH:mm" + nút Làm mới. Mobile 375px: xuống dòng gọn, không cuộn ngang |
| 3 | Biểu đồ lấp đầy dễ đọc | Đường kẻ mờ 25 / 50 / 75 / 100 %; cột cao nhất (giờ cao điểm) đậm hơn + nhãn "Cao điểm"; nhãn % khác nhạt đi; tooltip khi rê chuột **và khi focus bằng bàn phím** ("18:00 · 84% · 352/420 phút"); giảm khoảng trống trên cột thấp. Bảng / `sr-only` cho trình đọc màn hình vẫn giữ |
| 4 | Bỏ "Truy cập nhanh" trên máy tính | Từ `lg` (menu trái hiện) ẩn khối; dưới `lg` giữ, đổi thành lối tắt hành động: "+ Tạo việc", "Đơn hôm nay", "Lịch tổng" |
| 5 | Ô "Sắp diễn ra hôm nay" khi rỗng | Một dòng: "Không còn đơn nào hôm nay · Xem lịch ngày mai →" (link `/admin/calendar` ngày mai) thay khung viền đứt |
| 6 | Cân chiều cao cột | Cột phải giãn bằng thẻ biểu đồ (grid `items-stretch`), không để khoảng trống dưới |
| 7 | Sparkline trong 3 thẻ doanh thu | SVG thuần (không thêm thư viện), dữ liệu `series`; đường màu `--primary`, ngày tương lai không vẽ (cắt ở hôm nay); `aria-hidden` + câu `sr-only` tóm tắt ("Cao nhất 1.200.000 ₫ ngày 25/11"); 0 đơn → đường phẳng |
| 8 | Vạch "giờ hiện tại" trên biểu đồ | Khi khoảng gồm hôm nay: vạch dọc mảnh ở vị trí giờ VN hiện tại, nhãn "Bây giờ" |
| 9 | Ẩn footer chính sách ở khu quản trị | `/admin/*` không hiện footer khách (hoặc footer một dòng mảnh); link chính sách vẫn có trong menu tài khoản / cuối menu trái |
| 10 | Hiệu ứng khi số liệu cập nhật | Số tiền đếm lên (≤ 600 ms), cột mọc lên lúc tải lần đầu; tắt hẳn khi `prefers-reduced-motion: reduce`; không gây CLS |

Ràng buộc chung: 4 trạng thái (skeleton khớp bố cục mới, lỗi có thử lại, rỗng, có dữ liệu) giữ nguyên; định dạng tiền / ngày / giờ qua `web/src/lib/format.ts`; màu theo token Sân cỏ (`design-direction.md`); axe 0 lỗi nghiêm trọng ở 375 / 1024 / 1440 / 1920px; không cuộn ngang.

## 3. Chia việc

- **Backend** (`api/`): mục 1 + test tích hợp (tổng series = amount cho week / month; today 7 ngày; ngày 0; lọc cụm; cụm không sân; ranh giới nửa đêm VN; đơn huỷ không tính).
- **Frontend** (`web/`): mục 2, kiểu dữ liệu `series` (optional để chạy được cả khi API chưa có), test Vitest, Playwright + axe, ảnh chụp trước / sau.

## 4. Lệch so với Figma đã duyệt (`admin-dashboard/ui-design.md`)

Frontend ghi vào đây khi làm xong.
