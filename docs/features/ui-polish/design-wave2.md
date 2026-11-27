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

Frontend làm xong 2026-11-28 (không vẽ lại Figma). Chỗ lệch:

- **Thanh công cụ (2):** h1 rồi một thanh: Cụm sân · Khoảng · "Cập nhật lúc" (dồn phải từ 1024px) · Làm mới. Nút Làm mới không còn nằm cạnh h1. Thẻ biểu đồ mất ô Khoảng.
- **Biểu đồ (3, 8, 10):** đường kẻ mờ, "Cao điểm", tooltip và vạch "Bây giờ" đầy đủ từ 1024px (cột dọc). Dưới 1024px (thanh ngang) chỉ có "Cao điểm" bằng chữ cạnh %, chấm cờ góc ở khung đang diễn ra và mục chú giải; tooltip không hiện vì mỗi hàng đã đủ giờ và %. Thang vẫn 0–100%; "giảm khoảng trống cột thấp" làm bằng cách hạ vùng cột 180px xuống 160px. Cột thường nhạt (`chart-1` 60%), cao điểm đậm. Mỗi khung là một điểm Tab (kể cả dưới 1024px, nơi tooltip ẩn).
- **Lối tắt (4):** nút "Thêm việc" (không phải "Tạo việc") cho khớp nút trên Kanban; mở `/admin/tasks?new=1`, trang Kanban đọc tham số rồi xoá khỏi URL. Khối ẩn từ `lg`, tiêu đề "Lối tắt".
- **Ô rỗng (5):** link "Xem lịch ngày mai" mở `/admin/calendar?week=<thứ Hai>&day=<mai>` (giữ cụm).
- **Cân cột (6):** lưới `items-stretch`, thẻ "Hôm nay" giãn bằng thẻ biểu đồ. Khối "Sắp diễn ra" trải 3 cột từ 1024px vì cột phải không còn "Truy cập nhanh".
- **Sparkline (7):** trục x theo cả kỳ (đường dừng ở hôm nay, phần sau để trống), trục y từ ngày thấp nhất tới cao nhất (thang từ 0 làm đường gần phẳng); mọi ngày 0 thì phẳng sát đáy. Dưới 2 ngày tới hôm nay (ví dụ Thứ Hai) không vẽ.
- **Footer (9):** `HideInAdmin` ẩn footer ở `/admin/*`; ba link chính sách nằm cuối menu trái và cuối ngăn kéo. `/staff`, `/account` vẫn có footer.
- **Số tiền (10):** từ 1024px tới dưới 1280px cỡ số tiền 32px (thay 44px) vì thẻ hẹp 229px làm "167.465.000 ₫" tràn (cuộn ngang 3px); từ 1280px giữ 44px.
- **Skeleton:** thẻ doanh thu thêm dải sparkline và dòng chú thích; biểu đồ có cùng đệm / chú thích / nút để giảm CLS.
- **Khung "Vắng" (3, chủ dự án duyệt 2026-11-28):** bỏ màu cam (`chart-4`) ở cột và nhãn %: cột vắng là `chart-1` 35% (nhạt hơn cột thường 60%), nhãn % màu chữ phụ như khung thường. Dưới 1024px bỏ chữ "Vắng" hiện trên từng hàng, thay bằng vòng rỗng nhỏ cạnh % (hình, không chỉ màu); chữ "Vắng" vẫn đọc cho trình đọc màn hình và vẫn có trong bảng "Xem dạng bảng". Chú giải "Vắng (dưới 30%)" dùng cùng ký hiệu. Lý do: sân vắng phần lớn giờ nên biểu đồ gần như toàn cam, mắt không dồn vào giờ cao điểm; màu Cờ góc chỉ dùng cho điểm nhấn nhỏ (design-direction.md).
- **"Xem tất cả" ở "Sắp diễn ra hôm nay":** thẳng hàng với tiêu đề thẻ (`-my-2.5`, vùng bấm vẫn 44px).
