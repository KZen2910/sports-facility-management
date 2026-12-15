# Test case: Trang thống kê admin (admin-analytics)

- **Slug:** `admin-analytics`
- **Yêu cầu:** [requirements.md](requirements.md) · **Thiết kế:** [design.md](design.md) · **ADR:** [ADR-0032](../../adr/0032-chi-phi-theo-cum-thang-phan-bo-deu-theo-ngay.md), [ADR-0033](../../adr/0033-bieu-do-tu-ve-svg-khong-them-thu-vien.md)
- **Lần chạy gần nhất:** 2026-12-15, commit `f752538a` (bước 7: QA chạy test). API: lint, typecheck xanh; vitest 5.881 pass, 1 fail ngoài phạm vi (flaky, qua khi chạy riêng), 4 skip (cờ `RUN_PERF` / `RUN_EXPORT_LOAD`). Web: lint, `tsc --noEmit` xanh; vitest 417 file, 5.440 pass, 0 fail, 0 skip (3 file parity chạy thật). E2E chỉ xem kết quả CI của PR #101 (không chạy ở máy). Chi tiết ở mục "Kết quả lệnh".
- **Phạm vi:** API 6 route thống kê (A1–A6) + 6 route chi phí (E1–E6), hàm thuần `periods` / `cost` / `calc`, mở rộng `admin-dashboard` (thêm cột, lọc môn, bảng theo thứ), 2 bảng mới, seed chi phí; web `/admin/analytics`, `/admin/analytics/expenses`, `components/charts/`, menu. Số TC bắt đầu từ TC-1108 (TC-984..1107 thuộc `forgot-password-otp`).

**Quy ước cột "Loại":** `A` = Vitest + Supertest API / tích hợp (DB test thật) · `V` = Vitest web (hàm thuần / Testing Library / axe / test tĩnh) · `E` = E2E Playwright (**chỉ chạy trên CI**) · `T` = Thủ công, chờ nghiệm thu.
Nhóm ghi ở đầu cột "AC / BR": [TC] thành công · [L] lỗi · [B] biên · [BM] bảo mật. Tên file test là dự kiến. "Kết quả" ban đầu là `Chưa chạy` (hoặc `Thủ công – chờ nghiệm thu`).

File dự kiến viết tắt. Thư mục `api/src/modules/admin-analytics/`: `an.periods` = `analytics.periods.test.ts`; `an.cost` = `analytics.cost.test.ts`; `an.calc` = `analytics.calc.test.ts`; `an.schema` = `analytics.schema.test.ts`; `an.authz` = `analytics.authz.int.test.ts`; `an.summary` = `analytics.summary.int.test.ts`; `an.ts` = `analytics.timeseries.int.test.ts`; `an.break` = `analytics.breakdown.int.test.ts`; `an.occ` = `analytics.occupancy.int.test.ts`; `an.cust` = `analytics.customers.int.test.ts`; `an.xview` = `analytics.export.view.test.ts`; `an.xint` = `analytics.export.int.test.ts`; `an.perf` = `analytics.perf.int.test.ts`; `an.static` = `analytics.static.test.ts`. Thư mục `api/src/modules/admin-expenses/`: `ex.schema` = `expenses.schema.test.ts`; `ex.authz` = `expenses.authz.int.test.ts`; `ex.crud` = `expenses.crud.int.test.ts`; `ex.race` = `expenses.concurrency.int.test.ts`; `ex.db` = `expenses.db.int.test.ts`. Khác: `dash.weekday` = `admin-dashboard/dashboard.weekday.int.test.ts`; `seed.exp` = `api/prisma/seedExpenses.test.ts`. Web: `components/charts/*.test.tsx` (`scale`, `bar-list`, `time-series-chart`, `heatmap`, `stacked-bars`, `chart-frame`); `web/src/features/admin-analytics/` (`search-params.test.ts`, `periods.parity.test.ts`, `analytics-toolbar.test.tsx`, `analytics-page.test.tsx`, `kpi-cards.test.tsx`, `cost-notices.test.tsx`, `blocks.test.tsx`, `analytics-export.test.tsx`, `api.test.ts`); `web/src/features/admin-expenses/` (`expenses-page.test.tsx`, `expense-form-dialog.test.tsx`, `money-field.test.tsx`); `web/src/lib/format.test.ts`; E2E `web/e2e/admin-analytics.spec.ts` (`an.e2e`).
Tài khoản: ADMIN / STAFF / CUSTOMER tạo trong test; DEMO = email trong `DEMO_READONLY_EMAILS` (xem `docs/api/README.md`). "Bây giờ" cố định bằng `vi.setSystemTime` / tham số `now` = Thứ Hai 14/12/2026 10:00 giờ VN. Mọi test thuần chạy thêm với `TZ=America/Los_Angeles` và `TZ=Asia/Tokyo` để chứng minh không phụ thuộc múi giờ máy.

## Danh sách test case

### 1. Hàm thuần kỳ và độ chia (`analytics.periods.ts`; BR-04, BR-05, BR-11)

| Mã | AC / BR | Loại | Bước | Kết quả mong đợi | Cách chạy | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-1108 | [B] BR-05 | A | `autoGroup(days)` với 1, 31, 32, 92, 93, 366 ngày | 1 và 31 → `day`; 32 và 92 → `week`; 93 và 366 → `month` | `an.periods` | Pass |
| TC-1109 | [TC] AC-02.1, BR-05 | A | `buckets("2026-12-01","2026-12-31","week")` | Đúng 5 điểm: 01/12–06/12 (một phần), 07/12–13/12, 14/12–20/12, 21/12–27/12, 28/12–31/12 (một phần); `key` là ngày Thứ Hai; `partial` đúng ở điểm đầu và cuối | `an.periods` | Pass |
| TC-1110 | [TC] BR-05 | A | `buckets` độ chia `day` (kỳ 1 ngày và 92 ngày) và `month` (kỳ 15/11–14/12) | Ngày: số điểm = số ngày, `partial=false`; tháng: 2 điểm đều `partial=true` (15/11–30/11, 01/12–14/12), `key` là ngày 1 | `an.periods` | Pass |
| TC-1111 | [B] BR-04, BR-05 | A | `buckets` tuần vắt qua năm (28/12/2026–03/01/2027); tháng 2 năm nhuận 2028; kỳ đúng 366 ngày theo `week` và `month` | Tuần vắt năm đúng khoá Thứ Hai; tháng 2/2028 có 29 ngày; 366 ngày: ≤ 53 điểm tuần, ≤ 13 điểm tháng; điểm liền nhau không hở, không chồng | `an.periods` | Pass |
| TC-1112 | [TC] BR-11 | A | `previousPeriod("2026-11-15","2026-12-14")` (30 ngày gần nhất) | `16/10/2026 – 14/11/2026` (cùng 30 ngày, liền ngay trước) | `an.periods` | Pass |
| TC-1113 | [B] BR-11, TQ-2 | A | `previousPeriod` với trọn tháng 28 / 29 / 30 / 31 ngày (03/2027, 03/2028, 05/2026, 12/2026); trọn năm 2026; khoảng tuỳ chọn 01/11–30/11 | Trọn tháng → trọn tháng liền trước (dù khác số ngày; 03/2028 → 29 ngày của 02/2028); trọn năm → năm trước; 01/11–30/11 tuỳ chọn cũng so với trọn tháng 10 | `an.periods` | Pass |
| TC-1114 | [B] BR-11 | A | `previousPeriod` khi kỳ trước bắt đầu trước 01/01/2000: `01/01/2000–30/01/2000`; trọn tháng 01/2000; trọn năm 2000 | Cả ba trả `null` ("Không có kỳ trước"); kỳ 05/01/2000–31/01/2000 vẫn `null` vì kỳ trước vượt 2000 | `an.periods` | Pass |
| TC-1115 | [TC] design 2.3 | A | `weekdayCounts` cho kỳ 14/12–20/12 và 01/12–31/12; `monthsOverlapping` cho kỳ 366 ngày | Mỗi thứ 1 ngày; 01/12–31/12 có thứ Ba, Tư, Năm = 5 ngày, còn lại 4; `monthsOverlapping` ≤ 13 tháng, đúng định dạng `yyyy-MM` | `an.periods` | Pass |

### 2. Hàm thuần phân bổ chi phí bằng Decimal (`analytics.cost.ts`; BR-10, ADR-0032)

| Mã | AC / BR | Loại | Bước | Kết quả mong đợi | Cách chạy | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-1116 | [TC] AC-04.1, BR-10 | A | `allocatedCost(31.000.000, "2026-12-01", "2026-12-14", "2026-12-20")` | `7.000.000` (7 ngày × 1.000.000), không có phần dư vì kỳ không chứa ngày 31 | `an.cost` | Pass |
| TC-1117 | [TC] BR-10 | A | C = 10.000.000, tháng 12 (31 ngày): chi phí một ngày 1..30 và ngày 31 | Ngày 1–30 mỗi ngày `322.580`; ngày 31 là `322.600`; Σ 31 ngày = `10.000.000` | `an.cost` | Pass |
| TC-1118 | [B] AC-04.2, BR-10 | A | Kỳ trọn tháng, với tháng 28 / 29 / 30 / 31 ngày và C = 1, 30, 31.000.000, 9.999.999.999, 10.000.000.000 | Chi phí kỳ = **đúng** C (không lệch 1 đồng); kiểm thêm 200 giá trị C ngẫu nhiên cố định seed | `an.cost` | Pass |
| TC-1119 | [B] BR-10 | A | Kỳ cắt ngang tháng: (a) 20/12–30/12 (không chứa ngày cuối); (b) 30/12–31/12; (c) 25/11–05/12 (hai tháng) | (a) `11 × base`, không cộng phần dư; (b) `base + (base + rem)`; (c) Σ phần tháng 11 (6 ngày, có ngày cuối nên có dư) + phần tháng 12 (5 ngày, không dư) | `an.cost` | Pass |
| TC-1120 | [B] BR-08, BR-10 | A | `costByBucket` với nhiều cụm – tháng, độ chia ngày / tuần / tháng, kỳ cắt ngang hai tháng | Σ chi phí các điểm = chi phí cả kỳ cho cả 3 độ chia; điểm tuần một phần đúng; cụm – tháng chưa nhập tính 0 | `an.cost` | Pass |
| TC-1121 | [TC] ADR-0032 | A | `apportionByCategory` chia phần kỳ P cho các danh mục (ví dụ P = 100, danh mục 1 / 1 / 1 đồng ra 34 / 33 / 33) | Phương pháp phần dư lớn nhất: Σ danh mục = P đúng từng đồng; kỳ trọn tháng → đúng số đã nhập của từng danh mục | `an.cost` | Pass |
| TC-1122 | [B] ADR-0032 | A | `apportionByCategory` khi phần lẻ bằng nhau; khi P = 0; khi chỉ 1 danh mục; khi C = 0 (không chia cho 0) | Hoà → theo thứ tự `EXPENSE_CATEGORIES`; kết quả ổn định giữa các lần chạy; P = 0 → toàn 0; không ném lỗi chia cho 0 | `an.cost` | Pass |
| TC-1123 | [BM] BR-10 | A | Tổng chi phí > `Number.MAX_SAFE_INTEGER` (12 cụm × 10.000.000.000 × 13 tháng); quét tĩnh `analytics.cost.ts` | Kết quả chính xác từng đồng (so với `BigInt`); file không có `parseFloat`, `Number(`, `Math.round` trên tiền | `an.cost`, `an.static` | Pass |
| TC-1124 | [TC] AC-04.5, BR-13 | A | `missingCostNotices`: tháng 11 (đã qua) chưa nhập; tháng 12 (hiện tại) chưa nhập; tháng 01/2027 (tương lai) | 11 → `warning`; 12 → `info`; 01/2027 → không báo | `an.cost` | Pass |
| TC-1125 | [B] BR-13 | A | `missingCostNotices`: cụm ngừng không doanh thu trong tháng; cụm ngừng có doanh thu; cụm – tháng có khoản; cụm – tháng đã "không có chi phí" | Cụm ngừng không doanh thu: không báo; cụm ngừng có doanh thu: báo; có khoản hoặc có dấu: không báo | `an.cost` | Pass |
| TC-1268 | [B] BR-13, QB-1 | A | `missingCostNotices`: cụm đang hoạt động tạo 05/12 (giờ VN), kỳ 01/11–14/12, không có doanh thu tháng 11; cùng cụm nhưng có doanh thu tháng 11; cụm tạo 30/11 23:30 và 01/12 00:30 giờ VN | Không doanh thu: không báo tháng 11; có doanh thu: báo; tạo 30/11 23:30: báo tháng 11; tạo 01/12 00:30: không báo tháng 11 | `an.cost` | Pass |

### 3. Hàm thuần tính chỉ số (`analytics.calc.ts`; BR-03, BR-11, AC-04)

| Mã | AC / BR | Loại | Bước | Kết quả mong đợi | Cách chạy | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-1126 | [TC] AC-04.1, AC-04.3 | A | `marginRate(5.000.000, 12.000.000)`; `marginRate(-3.800.000, 3.200.000)`; doanh thu 0 | 42 (41,67 làm tròn nửa lên); −119 (−118,75); `null` | `an.calc` | Pass |
| TC-1127 | [TC] AC-01.3, BR-03 | A | `average(12.450.000, 86)`; `average(x, 0)`; số có phần .5 | `144.767`; `null`; làm tròn nửa lên tới đồng | `an.calc` | Pass |
| TC-1128 | [B] AC-04.4, BR-11 | A | `metric(cur, prev)` các ca: tăng 12%, giảm, thay đổi < 1%, bằng nhau, kỳ trước 0 và kỳ này > 0, `prev = null`; `rateDiff` với hai số đã làm tròn; chênh lệch lợi nhuận bằng tiền khi kỳ trước âm | Dùng đúng quy tắc admin-dashboard BR-04 ("dưới 1%", "Không đổi", "Kỳ trước chưa có"); không chia cho 0; `rateDiff` null khi một bên null; lợi nhuận không dùng % | `an.calc` | Pass |
| TC-1129 | [B] AC-02.2, TQ-9 | A | `percentOfTotal` (1/3, 2/3, tổng 0); `rollUpCourts` với 12 sân có 2 sân bằng tiền và tên có dấu | % nguyên nửa lên (tổng % có thể 99 hoặc 101, không ép 100); tổng 0 → không chia cho 0; top 10 theo `amount` giảm dần, bằng nhau theo `localeCompare("vi")`; sân 11–12 gộp "Khác" với `courtCount`, Σ = tổng | `an.calc` | Pass |
| TC-1130 | [B] AC-02.2 | A | `rollUpCourts` với đúng 10 sân và với 0 sân | 10 sân: `otherCourts = null`; 0 sân: danh sách rỗng, total 0 | `an.calc` | Pass |

### 4. Kiểm dữ liệu vào, quyền, header (BR-01, BR-04, BR-05, BR-06)

| Mã | AC / BR | Loại | Bước | Kết quả mong đợi | Cách chạy | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-1131 | [L] AC-01.5, BR-04 | A | Gọi A1–A5 với: `to` < `from`; khoảng 367 ngày; `from=1999-12-31`; `to=2100-01-01`; `2026-02-30`; thiếu `from` / `to`; `group=year` | 400 `BAD_REQUEST` với đúng câu: "Ngày kết thúc phải từ ngày bắt đầu trở đi" / "Chỉ xem tối đa 366 ngày một lần" / "Ngày không hợp lệ" / "Cách xem không hợp lệ"; không truy vấn DB | `an.schema` | Pass |
| TC-1132 | [B] BR-04, BR-05 | A | Khoảng đúng 366 ngày; `group=day` ở 92 và 93 ngày; `2000-01-01` và `2099-12-31`; `from = to` (1 ngày) | 366 ngày hợp lệ; day 92 hợp lệ, day 93 → 400 "Khoảng dài hơn 92 ngày, hãy xem theo tuần hoặc tháng"; hai ngày biên hợp lệ; 1 ngày hợp lệ; `group` thiếu → `autoGroup` | `an.schema` | Pass |
| TC-1133 | [L] BR-06 | A | `venueId` / `sportId` = `0`, `-1`, `abc`, `1.5`; cụm / môn không tồn tại (`999999`) | Sai định dạng → 400; không tồn tại → 404 `VENUE_NOT_FOUND` / `SPORT_NOT_FOUND` (A1, A3, A4, A5, A6, A2) | `an.schema`, `an.summary` | Pass |
| TC-1134 | [B] design 2.2 | A | A1–A5 gửi tham số lạ (`foo=1`); A6 gửi tham số lạ | A1–A5 bỏ qua tham số lạ, 200; A6 (strictObject) → 400 | `an.schema`, `an.xint` | Pass |
| TC-1135 | [BM] BR-01, AC-01.7 | A | 12 route (A1–A6, E1–E6): chưa đăng nhập; CUSTOMER; STAFF; kèm query / body **sai** | Chưa đăng nhập 401; CUSTOMER / STAFF 403 `FORBIDDEN`, không trả số liệu; quyền kiểm **trước** `validate` nên không bao giờ 400 cho người không có quyền | `an.authz`, `ex.authz` | Pass |
| TC-1136 | [BM] BR-01 | A | Header mọi response (200, 400, 401, 403, 404) của 12 route | `Cache-Control: no-store`; response 200 của A1–A5 có `meta.serverTime` | `an.authz`, `ex.authz` | Pass |
| TC-1137 | [BM] BR-16 | A | Quản lý demo gọi A1–A5, E1 (đọc); quét JSON response tìm email / SĐT khách | Cả 6 route 200; response không có email, SĐT, tên khách (A5 chỉ có số đếm) | `an.authz` | Pass |
| TC-1138 | [BM] design 2.14 | A | Test tĩnh quét `admin-analytics/` và `admin-expenses/`; kiểm limiter của A1–A5, E1–E6 và A6 | Không có `$queryRawUnsafe`, `Prisma.raw`, `CONVERT_TZ`, `DATE(` bọc cột trong `WHERE`; A1–A5 và E1–E6 không có limiter riêng; A6 dùng **cùng instance** `exportLimiter` và `exportLock` của `admin-exports` | `an.static` | Pass |

### 5. A1 `summary` – chỉ số, chi phí, lợi nhuận, kỳ trước (US-01, US-03, US-04)

| Mã | AC / BR | Loại | Bước | Kết quả mong đợi | Cách chạy | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-1139 | [TC] AC-01.3, BR-03 | A | Seed kỳ 01/11–30/11: 86 đơn tính doanh thu (tổng 12.450.000, 7.290 phút) + 4 đơn huỷ (3 khách, 1 Quản lý) | `revenue.value="12450000"`, `bookings.value=86`, `soldMinutes.value=7290`, `averageOrder="144767"`, `cancellation` = 4 / 90 → `rate=4`, `byCustomer=3`, `byAdmin=1` | `an.summary` | Pass |
| TC-1140 | [TC] BR-02, AC-01.3 | A | Cùng dữ liệu (có `PENDING`, `CANCELLED`, đơn sân ngừng, cụm ngừng, buổi định kỳ): so A1 với `getRevenue` của `/admin` cho "Tháng này", cùng cụm và không lọc cụm | `revenue` và `bookings` **bằng nhau** từng đồng; `CANCELLED`, `PENDING` không tính; sân / cụm ngừng vẫn tính; mỗi buổi chuỗi định kỳ là 1 đơn; `totalPrice` đã lưu (đổi bảng giá sau đó không đổi số) | `an.summary` | Pass |
| TC-1141 | [TC] BR-02, AC-06.2 | A | Cùng kỳ, cùng cụm: so A1 với file `/api/admin/exports/bookings` (sheet doanh thu theo ngày, cụm, môn) của excel-export, người xem không phải demo | Dòng "Tổng" của sheet doanh thu và số đơn = A1 `revenue`, `bookings`; tổng sheet cụm và môn cũng bằng | `an.summary` | Pass |
| TC-1142 | [TC] BR-08, AC-02.2 | A | Cùng kỳ và bộ lọc: lấy A1, A2, A3 | `revenue` A1 = `totals.revenue` A2 = `total` A3 = Σ theo cụm = Σ theo môn = Σ theo sân con (gồm "Khác"); tương tự số đơn và giờ | `an.summary` | Pass |
| TC-1143 | [B] BR-04, BR-02 | A | Đơn lúc 23:30 VN ngày `to` (16:30 UTC); 00:30 VN ngày `to + 1` (17:30 UTC ngày `to`); 00:30 VN ngày `from` (17:30 UTC ngày `from − 1`); 23:30 VN ngày `from − 1` | Tính vào kỳ: 23:30 ngày `to`, 00:30 ngày `from`; không tính: 00:30 ngày `to + 1`, 23:30 ngày `from − 1` (ngày chơi theo `startAt` giờ VN) | `an.summary` | Pass |
| TC-1144 | [TC] AC-01.6 | A | Kỳ không có đơn nào; cụm có sân con | `revenue=0`, `bookings=0`, `averageOrder.value=null`, `cancellation.rate=null`, `margin.rate=null`, không lỗi chia cho 0 | `an.summary` | Pass |
| TC-1145 | [TC] AC-03.1, BR-06 | A | Lọc `venueId` + `sportId` cùng lúc (Sao Mai + Pickleball) | Chỉ tính đơn của sân con thuộc cụm đó **và** môn đó (AND); khác với chỉ lọc một trong hai | `an.summary` | Pass |
| TC-1146 | [B] AC-03.4 | A | Lọc cụm không có sân con của môn đã chọn | Các số tiền, đơn bằng 0, không lỗi, `courtIds=[]` bỏ qua truy vấn doanh thu; 200 | `an.summary` | Pass |
| TC-1147 | [TC] AC-04.1 | A | Cụm A: chi phí 11/2026 = 30.000.000, 12/2026 = 31.000.000; kỳ 14/12–20/12, doanh thu 12.000.000; lọc cụm A | `cost.value="7000000"`, `profit.value="5000000"`, `margin.rate=42` | `an.summary` | Pass |
| TC-1148 | [TC] AC-04.2, BR-12 | A | Kỳ 01/11–30/11; không lọc cụm (có cụm A, cụm B có khoản và một cụm ngừng có khoản) | Chi phí = Σ đã nhập của mọi cụm trong tháng 11 đúng từng đồng (kể cả cụm ngừng); lọc cụm A → chỉ chi phí cụm A | `an.summary` | Pass |
| TC-1149 | [TC] AC-04.3 | A | Doanh thu 3.200.000, chi phí 7.000.000; và ca doanh thu 0 | `profit.value="-3800000"` (chuỗi có dấu `-`), `margin.rate=-119`; doanh thu 0 → `margin.rate=null` | `an.summary` | Pass |
| TC-1150 | [BM] BR-12, AC-03.2 | A | Lọc `sportId` (kèm hoặc không kèm `venueId`) | `cost=null`, `profit=null`, `margin=null`; không có `byCategory` và `notices`; các chỉ số khác vẫn có | `an.summary` | Pass |
| TC-1151 | [TC] AC-04.4, BR-11 | A | Kỳ 01/12–31/12 (tháng này), 15/11–14/12 (30 ngày), 01/01–31/12 (năm nay) | `previous` đúng: 01/11–30/11; 16/10–14/11; năm 2025; mỗi chỉ số có `previous`, `direction`, `changePercent`; `profit.diff` bằng tiền; `cancellation.diffPoints`, `margin.diffPoints` là điểm % | `an.summary` | Pass |
| TC-1152 | [B] BR-11 | A | Kỳ 01/01/2000–31/12/2000 (kỳ trước trước 2000); kỳ trước 0 ₫ và kỳ này > 0 | `previous=null` và các trường so sánh `null` ("Không có kỳ trước"); kỳ trước 0 → trạng thái "Kỳ trước chưa có" như dashboard, không chia cho 0 | `an.summary` | Pass |
| TC-1153 | [TC] AC-04.5, BR-13 | A | Kỳ 01/11–14/12; cụm B chưa có khoản nào tháng 11; tháng 12 cụm B chưa nhập | `notices` có `{venueName:"Cụm B", month:"2026-11", level:"warning"}` và tháng 12 `level:"info"`; chi phí cụm B tháng 11 tính 0 | `an.summary` | Pass |
| TC-1154 | [B] BR-13 | A | Cụm B được đánh dấu "không có chi phí" tháng 11; kỳ có tháng 01/2027 (tương lai); cụm ngừng không doanh thu | Không còn cảnh báo cụm B tháng 11; tháng tương lai không báo; cụm ngừng không doanh thu không báo | `an.summary` | Pass |
| TC-1155 | [B] BR-03 | A | Đơn `CANCELLED` có `startAt` trong kỳ nhưng huỷ sau kỳ; đơn huỷ có `startAt` ngoài kỳ nhưng huỷ trong kỳ; đơn `PENDING` | Tỷ lệ huỷ tính theo ngày chơi (`startAt`), không theo lúc huỷ; `PENDING` không nằm trong mẫu số; mẫu 0 → `rate=null` | `an.summary` | Pass |
| TC-1156 | [B] AC-01.4 | A | Kỳ có ngày tương lai (14/12–20/12 lúc 14/12); kỳ hoàn toàn trong quá khứ | `includesFuture=true` / `false`; đơn chưa diễn ra vẫn tính doanh thu | `an.summary` | Pass |
| TC-1157 | [B] design 6 | A | 12 cụm × khoản 10.000.000.000 × nhiều tháng và doanh thu rất lớn | Tiền trả dạng chuỗi nguyên chính xác (có thể có dấu `-`), vượt `MAX_SAFE_INTEGER` không lệch; số đơn và số phút là `number` | `an.summary` | Pass |
| TC-1158 | [TC] AC-02.5, ADR-0032 | A | `cost.byCategory` cho kỳ cắt ngang tháng và kỳ trọn tháng | Σ danh mục = `cost.value` đúng từng đồng; sắp giảm dần; bỏ danh mục 0; trọn tháng → đúng số đã nhập mỗi danh mục | `an.summary` | Pass |

### 6. A2 `timeseries` – biểu đồ theo thời gian (US-02)

| Mã | AC / BR | Loại | Bước | Kết quả mong đợi | Cách chạy | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-1159 | [TC] AC-02.1 | A | Kỳ 01/12–31/12, `group=week`, tuần 07/12–13/12 và 14/12–20/12 có đơn, các tuần khác không | 5 điểm đúng khoảng và `partial`; điểm không có đơn ghi 0 (không bỏ trống); `key` điểm tuần là ngày Thứ Hai | `an.ts` | Pass |
| TC-1160 | [TC] BR-08 | A | Kỳ cắt ngang hai tháng, mỗi `group` day / week / month; có chi phí nhiều cụm | `totals` (count, minutes, revenue, cost, profit) **bằng** A1 cùng bộ lọc; Σ điểm = `totals`; lợi nhuận điểm = doanh thu − chi phí điểm | `an.ts` | Pass |
| TC-1161 | [B] BR-04, BR-05 | A | Đơn Chủ Nhật 23:30 VN và Thứ Hai 00:30 VN; đơn 31/12 23:30 VN và 01/01 00:30 VN; đơn 00:00 VN đúng | Hai đơn rơi vào **hai điểm khác nhau** của tuần / tháng / ngày tương ứng; đơn 00:00 VN thuộc ngày mới | `an.ts` | Pass |
| TC-1162 | [B] BR-05 | A | `group` thiếu cho kỳ 20 / 60 / 200 ngày; `group=day` kỳ 92 và 93 ngày; kỳ 366 ngày theo `week` và `month` | Thiếu → day / week / month; 93 ngày day → 400; 366 ngày: ≤ 53 và ≤ 13 điểm | `an.ts` | Pass |
| TC-1163 | [TC] AC-04.4, TQ-2 | A | `compare=1` (mặc định) kỳ 30 ngày; kỳ trước dài hơn / ngắn hơn số điểm; `compare=0`; kỳ trước `null` | Điểm `i` gắn `previousRevenue` của điểm `i` kỳ trước; điểm thừa bỏ, thiếu → `null`; `compare=0` hoặc không có kỳ trước → mọi `previousRevenue` là `null` | `an.ts` | Pass |
| TC-1164 | [BM] BR-12 | A | Lọc `sportId` | Mọi điểm có `cost=null`, `profit=null`, `totals.cost=null`; `revenue`, `count`, `minutes` vẫn có | `an.ts` | Pass |
| TC-1165 | [B] BR-10 | A | Chi phí cụm A 31.000.000 (tháng 12), kỳ 28/12–03/01 theo tuần | Điểm 28/12–03/01 (một phần theo kỳ): chi phí = 4 ngày tháng 12 (gồm ngày 31 nhận phần dư) + 3 ngày tháng 1 theo chi phí tháng 1 (0 nếu chưa nhập); không làm tròn lệch | `an.ts` | Pass |

### 7. A3 `breakdown` và A4 `occupancy`, mở rộng dashboard (AC-02.2, AC-02.3, AC-03.4, BR-07)

| Mã | AC / BR | Loại | Bước | Kết quả mong đợi | Cách chạy | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-1166 | [TC] AC-02.2 | A | 12 sân con có doanh thu khác nhau, 2 sân bằng tiền (tên có dấu); gọi A3 | `courts` đúng 10 sân giảm dần, bằng nhau theo tên `localeCompare("vi")`; `otherCourts` gộp 2 sân còn lại; `total` bằng A1; Σ cụm = Σ môn = Σ sân + Khác = `total`; chỉ trả mục có doanh thu > 0 | `an.break` | Pass |
| TC-1167 | [B] AC-02.2, TQ-9 | A | Ba cụm doanh thu 1 / 1 / 1 đồng; sân con và cụm đã ngừng có đơn | `percent` nguyên làm tròn nửa lên (tổng 99 hoặc 101 chấp nhận được); cụm, sân ngừng vẫn có mặt với `isActive=false`; lọc `venueId` / `sportId` chỉ tính phần khớp | `an.break` | Pass |
| TC-1168 | [TC] AC-02.3, BR-07 | A | Kỳ 7 ngày (14/12–20/12) lọc cụm; so A4 `rate` với `computeOccupancy` của dashboard cùng kỳ, cùng cụm | `rate` bằng nhau; `hours` trục giờ bằng dashboard; `previousRate`, `diffPoints` khớp `computeOccupancy` kỳ trước | `an.occ` | Pass |
| TC-1169 | [TC] design 2.4 | A | `bookedMinutesByWeekdayHour` với dữ liệu 30 ngày | Σ phút của 7 thứ theo từng khung giờ = `bookedMinutesByHour` của dashboard; `dow` tính theo `start_at + 7 giờ` (đơn Thứ Bảy 23:30 VN thuộc Thứ Bảy, không phải Chủ Nhật) | `dash.weekday` | Pass |
| TC-1170 | [B] AC-02.3, BR-07 | A | Kỳ 01/12–31/12; ô Thứ Ba 18:00; khung ngoài giờ mở cửa; đơn `PENDING`, `CANCELLED`, đơn vượt giờ mở; ô đạt hơn 100% | Mẫu số = số ngày Thứ Ba trong kỳ (5) × số sân × 60; khung ngoài giờ → `rate=null` ("Đóng cửa", không tô màu); `PENDING` tính, `CANCELLED` không; phần ngoài giờ mở cửa bị kẹp; mỗi ô ≤ 100; làm tròn nửa lên | `an.occ` | Pass |
| TC-1171 | [B] AC-02.3 | A | Kỳ 1 ngày (Thứ Hai 14/12): các thứ khác có `dayCount=0` | Hàng có `dayCount=0` không chia cho 0, không lỗi, trả `dayCount=0` để web phân biệt với "Đóng cửa" (QB-2); thứ tự hàng Thứ Hai … Chủ Nhật (`dayOfWeek` 1..6 rồi 0) | `an.occ` | Pass |
| TC-1172 | [TC] AC-03.4, BR-07 | A | Lọc môn: cụm chỉ có sân Pickleball, lọc Bóng đá; lọc môn có sân ngừng; lọc cụm ngừng | `hasActiveCourts=false`, `days=[]` ("Không có sân con phù hợp"); lọc môn áp cho cả tử và mẫu; sân con ngừng và cụm ngừng không vào mẫu số | `an.occ` | Pass |
| TC-1173 | [B] BR-07, BR-18 | A | Chạy lại toàn bộ test hiện có của `admin-dashboard` và `admin-exports` sau khi thêm cột `minutes`, `spansSql`, `courtIdsOf`, tham số `sportId` | Tất cả xanh (thay đổi chỉ thêm, hồi quy không đổi); `courtIdsOfVenue` giữ chữ ký; `sportNotFound()` trả 404 `SPORT_NOT_FOUND` | test `admin-dashboard`, `admin-exports` (chạy lại) | Pass |

### 8. A5 `customers` – khách mới / quay lại (AC-02.4, BR-09, Q14)

| Mã | AC / BR | Loại | Bước | Kết quả mong đợi | Cách chạy | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-1174 | [TC] AC-02.4, BR-09 | A | Kỳ 01/12–31/12 theo tuần; khách X có đơn tháng 10 và tuần 07/12; khách Y chỉ có đơn tuần 07/12 và tuần 14/12; khách Z đơn đầu tiên tuần 21/12 | Tuần 07/12: X quay lại, Y mới; tuần 14/12: Y quay lại; tuần 21/12: Z mới; điểm không có khách ghi 0 | `an.cust` | Pass |
| TC-1175 | [B] BR-09 | A | Cùng dữ liệu, `totals` cả kỳ | Mỗi khách đếm một lần theo đơn đầu tiên so với ngày đầu kỳ (Y, Z mới; X quay lại); Σ điểm có thể lớn hơn `totals`; một khách nhiều đơn trong cùng điểm chỉ đếm 1 | `an.cust` | Pass |
| TC-1176 | [B] BR-09 | A | Khách chỉ có đơn `CANCELLED` / `PENDING` trước đó; có đơn `CANCELLED` trong kỳ | Đơn huỷ và `PENDING` không làm khách thành "quay lại" và không tính là khách trong kỳ | `an.cust` | Pass |
| TC-1177 | [B] Q14, BR-09 | A | Khách quen cụm A, lần đầu đặt cụm B: gọi có và không lọc `venueId` | Lọc cụm B → "mới"; không lọc → "quay lại" (theo cùng bộ lọc); lọc môn tương tự | `an.cust` | Pass |
| TC-1178 | [BM] design 6 | A | Test parity `point_start` trong SQL với `buckets()[i].from` cho `group` day / week / month, gồm tuần vắt năm và tháng cắt ngang kỳ; đơn 23:30 / 00:30 VN | Điểm bắt đầu SQL = `buckets()` mọi trường hợp; không điểm nào bị lạc khỏi `points` | `an.cust` | Pass |
| TC-1179 | [BM] BR-09, BR-16 | A | Quét JSON của A5 | Không có tên, id, email, SĐT khách; chỉ `newCustomers` / `returningCustomers` | `an.cust` | Pass |

### 9. Chi phí – kiểm dữ liệu (`expenses.schema.ts`; AC-05.4, BR-14)

| Mã | AC / BR | Loại | Bước | Kết quả mong đợi | Cách chạy | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-1180 | [L] AC-05.4 | A | `amount`: thiếu, `""`, `0`, `-1`, `1.5`, `"1.5"`, `"abc"`, `10000000001`, `"10000000001"` | 400 `BAD_REQUEST` đúng câu: "Số tiền phải lớn hơn 0" / "Số tiền phải là số nguyên (đồng)" / "Số tiền tối đa 10.000.000.000 ₫" | `ex.schema` | Pass |
| TC-1181 | [B] BR-14 | A | `amount` = `1`, `10000000000` (số và chuỗi), `"4500000"` | Hợp lệ; lưu `Decimal(12,0)` và đọc lại đúng chuỗi, không lệch số lớn | `ex.schema`, `ex.crud` | Pass |
| TC-1182 | [L] AC-05.4, BR-14 | A | `month`: `"2026-13"`, `"2026-00"`, `"12/2026"`, `"1999-12"`, thiếu | 400 "Tháng không hợp lệ" | `ex.schema` | Pass |
| TC-1183 | [B] BR-14, Q12 | A | `vi.setSystemTime` 14/12/2026 VN và 31/12/2026 23:30 VN (đã sang tháng mới theo giờ VN, vẫn là tháng cũ theo UTC): `month` = `2000-01`, `2027-01`, `2027-02` | `2000-01` hợp lệ; `2027-01` hợp lệ (tháng hiện tại + 1); `2027-02` → 400; tháng hiện tại tính theo giờ VN, không theo giờ máy | `ex.schema` | Pass |
| TC-1184 | [L] AC-05.4 | A | `note` 201 ký tự; 200 ký tự; chỉ khoảng trắng; `""`; có khoảng trắng đầu cuối | 201 → "Ghi chú tối đa 200 ký tự"; 200 hợp lệ; chuỗi rỗng / khoảng trắng lưu `null`; cắt khoảng trắng | `ex.schema` | Pass |
| TC-1185 | [L] AC-05.4 | A | `category=OTHER` không ghi chú và ghi chú toàn khoảng trắng; `category` sai / thiếu; `venueId` thiếu / `0` | "Vui lòng ghi rõ khoản chi ở ghi chú" / "Vui lòng chọn danh mục" / "Vui lòng chọn cụm sân"; `OTHER` kèm ghi chú hợp lệ | `ex.schema` | Pass |
| TC-1186 | [L] BR-15, TQ-5 | A | PUT với `month` hoặc `venueId` trong body; PUT thiếu / `0` `version`; trường lạ | 400 "Không đổi được tháng hoặc cụm sân của khoản chi, hãy xoá và thêm lại" / "Phiên bản không hợp lệ"; E4 thiếu `version` → 400 | `ex.schema` | Pass |

### 10. Chi phí – thêm, sửa, xoá, đánh dấu (E1–E6; US-05)

| Mã | AC / BR | Loại | Bước | Kết quả mong đợi | Cách chạy | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-1187 | [TC] AC-05.2 | A | POST `{month:"2026-12", venueId:A, category:ELECTRICITY, amount:"4500000", note:"Hoá đơn EVN"}` | 201, `version=1`, `createdBy` = `updatedBy` = Quản lý gọi; `month` lưu ngày 1; E1 sau đó có khoản, tổng cụm và tổng tháng cập nhật | `ex.crud` | Pass |
| TC-1188 | [B] BR-14 | A | Thêm 2 khoản `ELECTRICITY` cho cùng cụm – tháng | Cả hai lưu (không unique); tổng cộng cả hai; sắp theo thứ tự danh mục rồi `id` | `ex.crud` | Pass |
| TC-1189 | [TC] AC-05.1, BR-13 | A | Cụm – tháng đã đánh dấu "không có chi phí", rồi POST khoản đầu tiên | Dòng `venue_expense_free_months` bị xoá trong cùng transaction; E1 trả `status=ENTERED` | `ex.crud` | Pass |
| TC-1190 | [L] AC-05.5, BR-15 | A | POST với cụm không tồn tại; cụm đã ngừng hoạt động | Không tồn tại → 404 `VENUE_NOT_FOUND` "Không tìm thấy cụm sân"; cụm ngừng thêm được | `ex.crud` | Pass |
| TC-1191 | [TC] AC-05.1 | A | E1 `month=2026-12`: cụm có khoản, cụm chưa nhập, cụm đã đánh dấu, cụm ngừng có khoản, cụm ngừng không có gì | `status` ENTERED / MISSING / NO_EXPENSE; cụm ngừng chỉ hiện khi có khoản hoặc dấu; cụm sắp A→Z, đang hoạt động trước; `total` mỗi cụm và tháng đúng | `ex.crud` | Pass |
| TC-1192 | [B] AC-05.1, TQ-5 | A | E1 thiếu `month`; `venueId` tồn tại / không tồn tại; dấu cũ còn sót khi đã có khoản | Thiếu tháng → tháng hiện tại VN; `venueId` lọc một cụm, không có → 404; dấu sót + có khoản → `ENTERED`; response không có email người sửa | `ex.crud` | Pass |
| TC-1193 | [TC] AC-05.3 | A | PUT `{version:1, amount:"4800000", ...}` | 200, `version=2`, `updatedBy` = người sửa, `updatedAt` đổi, `createdBy` giữ nguyên; E1 hiện số mới | `ex.crud` | Pass |
| TC-1194 | [L] AC-05.5, BR-15 | A | PUT với `version` lệch (cũ); PUT khoản đã bị xoá | `version` lệch → 409 `EXPENSE_CHANGED` "Khoản chi phí vừa được người khác sửa, vui lòng tải lại", không đổi dữ liệu; đã xoá → 404 `EXPENSE_NOT_FOUND` "Khoản chi phí không còn tồn tại" | `ex.crud` | Pass |
| TC-1195 | [TC] AC-05.3 | A | DELETE `?version=2` đúng; sai `version`; đã xoá | 204 và khoản biến mất; sai `version` → 409; đã xoá → 404 | `ex.crud` | Pass |
| TC-1196 | [TC] AC-05.1, BR-13 | A | E5 PUT `no-expense` cụm MISSING; gọi lại lần 2; E6 DELETE bỏ đánh dấu (có và không có dấu) | E5 200 `status:"NO_EXPENSE"`, lần 2 vẫn 200 (idempotent); E6 204 cả hai trường hợp; route `/no-expense` không bị `/:id` nuốt (không 400 do `id` sai) | `ex.crud` | Pass |
| TC-1197 | [L] BR-13 | A | E5 khi cụm – tháng đã có khoản; E5 cụm không tồn tại; `month` ngoài phạm vi | 409 `EXPENSE_MONTH_HAS_ITEMS` "Cụm sân này đã có khoản chi phí trong tháng"; 404 `VENUE_NOT_FOUND`; 400 "Tháng không hợp lệ" | `ex.crud` | Pass |
| TC-1198 | [B] design 5 | A | 2 PUT song song cùng `version` (`Promise.all`) | Đúng 1 request 200, 1 request 409 `EXPENSE_CHANGED`; `version` cuối = 2 (không 3) | `ex.race` | Pass |
| TC-1199 | [B] design 5 | A | PUT chạy ngay sau DELETE; 2 DELETE song song | PUT → 404 `EXPENSE_NOT_FOUND`; 2 DELETE: một 204, một 404 hoặc 409, không 500 | `ex.race` | Pass |
| TC-1200 | [B] design 5 | A | E5 (đánh dấu) song song với E2 (thêm khoản) cùng cụm – tháng | Không 500; kết quả cuối E1 `status=ENTERED`; chỗ đọc khác (A1) coi là "đã nhập" | `ex.race` | Pass |
| TC-1201 | [BM] BR-16, AC-05.6 | A | DEMO gọi E2–E6; thử body hợp lệ và body **sai** | Cả 5 route 403 `DEMO_ACCOUNT_READONLY` "Tài khoản demo không được thực hiện thao tác này", kể cả body sai (guard trước `validate`); DB không đổi; DEMO gọi E1 vẫn 200 | `ex.authz` | Pass |
| TC-1202 | [BM] BR-14, ADR-0032 | A | Ghi chú `=HYPERLINK("http://x")`, `+1`, `-1`, `@a`; ghi chú có `<script>` | Lưu nguyên văn; E1 trả lại nguyên văn dạng chuỗi (không thực thi) | `ex.crud` | Pass |
| TC-1203 | [BM] design 3.1 | A | INSERT trực tiếp `month` ngày 2; `amount = 0`; xoá cụm đang có khoản (khoá ngoại) | `CHECK` chặn ngày ≠ 1 và `amount ≤ 0` (nếu giữ CHECK; `prisma migrate diff` không drift); khoá ngoại chặn xoá cụm còn khoản | `ex.db` | Pass |
| TC-1204 | [TC] AC-05.2, design 4.3 | A | Thêm khoản rồi gọi A1 / A2 cùng kỳ | Chi phí, lợi nhuận, `byCategory` đổi đúng bằng số vừa thêm; sửa / xoá khoản cũng phản ánh ngay | `an.summary` | Pass |

### 11. Xuất Excel A6 (US-06, TQ-3, TQ-4)

| Mã | AC / BR | Loại | Bước | Kết quả mong đợi | Cách chạy | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-1205 | [TC] AC-06.1 | A | GET export `from=2026-11-01&to=2026-11-30&group=week&venueId=2` | 200 `.xlsx`, tên `thong-ke_<slug>_2026-11-01_2026-11-30.xlsx` (không lọc cụm → `tat-ca`); đúng 4 sheet theo thứ tự Thông tin, Chỉ số, Theo thời gian, Chi phí | `an.xint` | Pass |
| TC-1206 | [TC] AC-06.2 | A | Đọc file lại (thư viện đọc xlsx) | Số trong sheet "Chỉ số", "Theo thời gian" (kể cả dòng "Tổng") **khớp** A1 / A2 cùng bộ lọc; sheet "Chi phí" = khoản chi các tháng giao với kỳ; tiền là ô số nguyên, ngày là ô ngày, **không có công thức**; sheet Thông tin có "Xuất lúc … (giờ Việt Nam)" và cụm – tháng chưa nhập | `an.xint`, `an.xview` | Pass |
| TC-1207 | [BM] AC-06.2, BR-14 | A | Ghi chú và tên cụm bắt đầu bằng `=`, `+`, `-`, `@` | Ô là chuỗi `inlineStr` hiện nguyên văn, không thành công thức | `an.xview` | Pass |
| TC-1208 | [BM] BR-12 | A | Xuất khi lọc `sportId` | Sheet "Chi phí" có dòng "Chi phí nhập theo cụm sân nên không tính lợi nhuận theo môn"; cột Chi phí / Lợi nhuận trống | `an.xview`, `an.xint` | Pass |
| TC-1209 | [L] BR-08 (excel-export), TQ-4 | A | 10 lượt xuất lẫn lộn `/exports/bookings` và analytics trong 15 phút; lượt 11; 2 request song song cùng tài khoản; đủ 2 file toàn hệ thống | Lượt 11 → 429 `TOO_MANY_REQUESTS` "Bạn xuất file quá nhiều lần, vui lòng thử lại sau 15 phút"; song song → 429 `EXPORT_IN_PROGRESS`; trần 2 file → 503 `SERVER_BUSY`; hai loại file dùng **chung** bộ đếm và khoá | `an.xint` | Pass |
| TC-1210 | [L] design 2.10 | A | Xuất với tham số sai (400), cụm không tồn tại (404), CUSTOMER / STAFF (403), chưa đăng nhập (401) | Mọi lỗi trả **JSON** (chưa gửi byte nào của file); AC-06.3: không có sheet danh sách đơn | `an.xint` | Pass |
| TC-1211 | [B] ADR-0019 | A | Ghi thêm đơn / khoản chi giữa lúc đang đọc dữ liệu xuất (hook giữa các câu truy vấn) | Các sheet nhất quán với nhau (snapshot REPEATABLE READ): Σ "Theo thời gian" = "Chỉ số" | `an.xint` | Pass |
| TC-1212 | [B] TQ-3, BR-16 | A | Quản lý demo xuất, so với màn hình cùng bộ lọc | File **không** lọc theo khách seed, khớp A1 / A2 của chính tài khoản demo; không có email, SĐT khách | `an.xint` | Pass |

### 12. Hiệu năng và seed (BR-18, BR-16)

| Mã | AC / BR | Loại | Bước | Kết quả mong đợi | Cách chạy | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-1213 | [B] BR-18 | A | Seed 10.000 đơn rải 366 ngày trên MySQL máy local; đo từng API A1–A5 (kỳ 366 ngày, `group=week`): 1 lần khởi động + 5 lần đo, lấy **trung vị** (cách đo admin-dashboard BR-13); chạy `EXPLAIN` các câu nặng | Trung vị mỗi API ≤ **1.500 ms**; ghi số đo và EXPLAIN vào mục "Kết quả lệnh". Test chỉ chạy local (đặt cờ `RUN_PERF=1`), không chạy trên CI | `an.perf` | Pass (đo local, RUN_PERF=1, số đo ở mục Kết quả lệnh) |
| TC-1214 | [B] BR-18, TQ-8 | A | Đếm số câu SQL mỗi request với 100 đơn và 10.000 đơn | Số câu **bằng nhau** (A1 ≤ 7, A2 ≤ 4, A3 = 3, A4 = 4, A5 = 2); không tải từng đơn về Node; mỗi request giữ 1 kết nối (chạy tuần tự) | `an.perf` | Pass |
| TC-1215 | [TC] BR-16, Q10 | A | `planVenueExpenses({now, venues})` với các cụm seed | Đủ **2 tháng** (tháng trước, tháng này giờ VN) × **mọi cụm**; `amount` > 0 và nguyên; `month` là ngày 1; có đủ danh mục chính; có 1 khoản điện tách 2 hoá đơn; **không** có cụm – tháng nào thiếu chi phí | `seed.exp` | Pass |
| TC-1216 | [B] BR-16 | A | Dữ liệu seed: so tổng chi với doanh thu dự kiến theo cụm; chạy `db:seed` hai lần | Có **ít nhất một cụm lỗ** (chi > doanh thu); chạy lại không nhân đôi khoản chi, không đụng khoản của cụm không phải seed | `seed.exp` | Pass (thêm kiểm bằng dữ liệu: TC-1282) |

### 13. Web: định dạng, kỳ, URL, biểu đồ nền (BR-17, AC-01.1, AC-01.2, AC-01.5)

| Mã | AC / BR | Loại | Bước | Kết quả mong đợi | Cách chạy | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-1217 | [TC] BR-17, AC-04.3 | V | `formatSignedVnd("-3800000")`, `"3800000"`, `"0"`, chuỗi > `MAX_SAFE_INTEGER`; `formatMonthKey("2026-12")`; `formatSoldHours(7290)`; `formatPoints(-3)` | `"−3.800.000 ₫"` (dấu U+2212, không phải `-`); `"3.800.000 ₫"`; `"0 ₫"`; số lớn chính xác (BigInt); `"12/2026"`; `"121,5 giờ"`; `"−3 điểm %"`; hàm nằm trong `lib/format.ts` | `format.test.ts` | Pass |
| TC-1218 | [BM] BR-17 | V | Quét tĩnh `features/admin-analytics`, `features/admin-expenses`, `components/charts` | Không có `Intl.NumberFormat` hay `toLocaleString` viết lại ngoài `lib/format.ts`; không mã màu cứng trong biểu đồ (dùng `--chart-*`) | test tĩnh trong `blocks.test.tsx` | Pass |
| TC-1219 | [TC] AC-01.2, BR-04 | V | `periods.ts` với "bây giờ" = Thứ Hai 14/12/2026 10:00 VN (chạy cả `TZ=America/Los_Angeles`) | 7 ngày 08/12–14/12; 30 ngày 15/11–14/12; Tuần này 14/12–20/12; Tuần trước 07/12–13/12; Tháng này 01/12–31/12; Tháng trước 01/11–30/11; Năm nay 01/01–31/12; độ chia tự đặt ≤ 31 → Ngày, 32–92 → Tuần, > 92 → Tháng | `search-params.test.ts` | Pass |
| TC-1220 | [B] BR-04 | V | "Bây giờ" = Chủ Nhật 20/12 23:59 VN và Thứ Hai 21/12 00:00 VN (và 17:00 UTC ngày 20/12) | Tuần này đổi đúng lúc 00:00 giờ VN, không theo giờ máy hay UTC | `search-params.test.ts` | Pass |
| TC-1221 | [BM] design 4.3 | V | Parity: nạp `analytics.periods.ts` của API và so với `periods.ts` web (`previousPeriod`, `autoGroup`, `buckets`) trên lưới ví dụ (BR-11, AC-02.1, tháng nhuận, trước 2000) | Kết quả giống hệt mọi ca | `periods.parity.test.ts` | Pass (chỉ so `autoGroup`: web không còn `buckets` / `previousPeriod`, xem ghi chú) |
| TC-1222 | [L] AC-01.5 | V | `search-params`: `from` sai định dạng; `to` < `from`; khoảng 367 ngày; ngoài 2000–2099; `group=day` cho 93 ngày; `group=abc`; `venueId=abc`; `compare=1` | Tham số sai bị bỏ (`from`/`to` bỏ **cả hai**), dùng mặc định; `group` sai → `autoGroup`; `compare` chỉ nhận `"0"`; gọi `replaceState` khi bỏ, `pushState` khi người dùng đổi | `search-params.test.ts` | Pass |
| TC-1223 | [TC] AC-01.1 | V | Mở `/admin/analytics` không tham số (mock đồng hồ 14/12/2026) | URL được ghi thành `?from=2026-11-15&to=2026-12-14&group=day`; `h1` "Thống kê" (đúng một `h1`); tải lại giữ nguyên | `analytics-page.test.tsx` | Pass |
| TC-1224 | [TC] AC-01.2 | V | Toolbar: mở ô "Kỳ", chọn từng mục; chọn "Tuỳ chọn"; nhập ngày khớp một kỳ nhanh | Có đủ 8 lựa chọn; ô hiện tên kỳ nhanh khi khớp, không khớp → "Tuỳ chọn"; chọn kỳ nhanh thì "Xem theo" tự đặt; người dùng đổi lại được trong giới hạn | `analytics-toolbar.test.tsx` | Pass |
| TC-1225 | [L] AC-01.5 | V | Toolbar: Đến ngày < Từ ngày; khoảng 367 ngày; ngày ngoài 2000–2099; chọn kỳ 93 ngày | Báo đúng câu của từng lỗi; **không gọi API**; nút "Ngày" bị khoá kèm gợi ý "Khoảng dài hơn 92 ngày, hãy xem theo tuần hoặc tháng"; hợp lệ ở đúng 92 ngày | `analytics-toolbar.test.tsx` | Pass |
| TC-1226 | [TC] AC-03.1 | V | Ô "Cụm sân" với cụm đang hoạt động và ngừng; ô "Môn"; chọn cụm + môn | Cụm hoạt động trước, cụm ngừng sau kèm "Ngừng hoạt động"; URL thêm `venueId`, `sportId`; danh sách cụm / môn lỗi → chỉ còn "Tất cả" | `analytics-toolbar.test.tsx` | Pass |
| TC-1227 | [L] AC-03.3 | V | Mock A1 trả 404 `VENUE_NOT_FOUND` / `SPORT_NOT_FOUND` | Toast **một lần** "Không tìm thấy cụm sân / môn, đang hiện tất cả"; tham số bị bỏ khỏi URL (`replaceState`); hiện số liệu "Tất cả" | `analytics-page.test.tsx` | Pass |
| TC-1228 | [L] AC-01.6 | V | Danh sách cụm trả `total = 0` | Cả trang thay bằng "Chưa có cụm sân" + link "Thêm cụm sân" | `analytics-page.test.tsx` | Pass |
| TC-1229 | [TC] design 4.1 | V | `scale.ts`: `linearScale`, `niceTicks`; miền có số âm; mọi giá trị 0; một điểm | Miền luôn chứa 0 khi có số âm; mọi giá trị 0 vẫn ra trục hợp lệ; tick "đẹp", không NaN | `scale.test.ts` | Pass |

### 14. Web: thẻ chỉ số, cảnh báo, biểu đồ, 4 trạng thái (US-01..US-04)

| Mã | AC / BR | Loại | Bước | Kết quả mong đợi | Cách chạy | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-1230 | [TC] AC-01.3, AC-01.4 | V | Render thẻ với dữ liệu AC-01.3 (mock A1, A4) | 9 thẻ đúng: 12.450.000 ₫ · 86 · 121,5 giờ · 144.767 ₫ · lấp đầy · huỷ 4% (4 / 90, khách 3, Quản lý 1) · chi phí · lợi nhuận · biên; ghi chú "Tạm tính theo ngày chơi, gồm đơn chưa diễn ra", "Gồm ngày chưa tới" khi có ngày tương lai, "Theo ngày chơi" dưới tỷ lệ huỷ | `kpi-cards.test.tsx` | Pass |
| TC-1231 | [TC] AC-01.6 | V | Dữ liệu rỗng (0 đơn) | `0 ₫`, `0 đơn`; giá trị trung bình và tỷ lệ huỷ hiện "—"; biên "—" | `kpi-cards.test.tsx` | Pass |
| TC-1232 | [TC] AC-04.3, AC-02.6 | V | Lợi nhuận −3.800.000, biên −119 | Hiện "−3.800.000 ₫ (Lỗ)" và "−119%"; dấu và chữ "Lỗ" luôn có (không chỉ màu), cả trong biểu đồ và bảng thay thế | `kpi-cards.test.tsx`, `time-series-chart.test.tsx` | Pass |
| TC-1233 | [TC] AC-04.4 | V | Dòng so sánh: doanh thu tăng 12%; lợi nhuận tăng 2.000.000; biên giảm 3 điểm; `previous=null`; công tắc "So với kỳ trước" tắt | "▲ 12% so với kỳ trước"; "▲ 2.000.000 ₫ so với kỳ trước"; "▼ 3 điểm %"; "Không có kỳ trước"; tắt → thêm `compare=0` vào URL, mất dòng so sánh và đường nét đứt | `kpi-cards.test.tsx`, `analytics-toolbar.test.tsx` | Pass |
| TC-1234 | [TC] AC-03.2, BR-12 | V | Lọc theo môn (mock `cost=null`) | Ẩn thẻ Chi phí, Lợi nhuận, Biên và khối chi phí theo danh mục; hiện ghi chú "Chi phí nhập theo cụm sân nên không tính lợi nhuận theo môn" | `kpi-cards.test.tsx`, `blocks.test.tsx` | Pass |
| TC-1235 | [TC] AC-04.5 | V | `notices` có `warning` (cụm B tháng 11) và `info` (tháng 12) | `warning`: biểu tượng + chữ + link "Nhập chi phí" tới `/admin/analytics/expenses?month=2026-11&venueId=…`; `info`: nhãn trung tính "Tháng 12/2026 chưa nhập chi phí", không đỏ | `cost-notices.test.tsx` | Pass |
| TC-1236 | [TC] AC-02.1, AC-02.6 | V | `TimeSeriesChart` với điểm có lợi nhuận âm, có kỳ trước | Cột Doanh thu / Chi phí, đường Lợi nhuận, đường nét đứt kỳ trước kèm chú giải **chữ**; có đường 0 khi âm; mỗi điểm focus được bằng Tab, `aria-label` đủ câu "14/12 – 20/12: Doanh thu 3.200.000 ₫, Chi phí 7.000.000 ₫, Lợi nhuận −3.800.000 ₫"; tooltip hiện khi hover và focus; không lỗi `axe` | `time-series-chart.test.tsx` | Pass |
| TC-1237 | [B] AC-02.7 | V | `TimeSeriesChart` với 14 và 15 điểm; tất cả giá trị 0 | 15 điểm: có vùng `overflow-x-auto` bên trong khung (`tabIndex=0`, `aria-label`), mỗi điểm rộng ≥ 44 px; 14 điểm không cuộn; toàn 0 vẫn đủ trục, kèm "Chưa có đơn nào trong kỳ này" | `time-series-chart.test.tsx` | Pass (hành vi đã đổi: vùng cuộn luôn có, mỗi điểm ≥ 44 px, xem ghi chú) |
| TC-1238 | [TC] AC-02.6 | V | `ChartFrame`: bấm "Xem dạng bảng" | `aria-expanded` đổi; hiện `<table>` có `<caption>`, `<th scope>`, giá trị tiền đầy đủ; mỗi biểu đồ (thời gian, cụm, môn, sân, bảng nhiệt, khách, danh mục) có nút này và tiêu đề | `chart-frame.test.tsx` | Pass |
| TC-1239 | [TC] AC-02.2 | V | `BarList` cụm / môn / sân với mục "Khác" | Chữ thật (tiền và %), thanh màu `aria-hidden`; sắp giảm dần; "Khác" ghi số sân gộp; có `venueId` → ẩn "Theo cụm", có `sportId` → ẩn "Theo môn" (TQ-10) | `bar-list.test.tsx`, `analytics-page.test.tsx` | Pass |
| TC-1240 | [TC] AC-02.3 | V | `Heatmap` với dữ liệu 7 hàng × khung giờ, ô `rate=null` | Hàng Thứ Hai … Chủ Nhật; ô ghi % và 5 bậc màu; ô "Đóng cửa" chỉ có chữ, không tô; hàng `dayCount=0` ghi "Không có ngày trong kỳ", không tô (QB-2); bảng thay thế đủ số | `heatmap.test.tsx` | Pass |
| TC-1241 | [B] AC-02.7 | V | `Heatmap` ở viewport 375px | Chuyển thành ô chọn "Thứ" + thanh ngang theo khung giờ; đổi Thứ cập nhật thanh; vùng bấm ≥ 44 px | `heatmap.test.tsx` | Pass |
| TC-1242 | [TC] AC-02.4 | V | `StackedBars` + dòng tổng | Mỗi cột có số chữ; dòng "Khách mới 12 · Khách quay lại 30" lấy từ `totals` (không cộng các điểm) | `stacked-bars.test.tsx` | Pass |
| TC-1243 | [TC] AC-02.8 | V | Mỗi khối (thẻ chỉ số, thời gian, cụm / môn / sân, bảng nhiệt, khách, chi phí theo danh mục): (a) đang tải, (b) mock lỗi riêng một khối, (c) rỗng, (d) có dữ liệu | (a) skeleton; (b) "Không tải được <tên khối>" + "Thử lại" chỉ gọi lại khối đó, **các khối khác không đổi**; (c) câu rỗng đúng: "Chưa có doanh thu trong kỳ này" / "Không có sân con phù hợp bộ lọc" / "Chưa nhập chi phí trong kỳ này"; (d) hiện số liệu | `blocks.test.tsx` | Pass |
| TC-1244 | [TC] AC-02.8 | V | Nút "Làm mới"; đổi bộ lọc khi đang có dữ liệu cũ | Nút có `aria-label="Làm mới số liệu"`, gọi `refetchQueries(["admin-analytics"])`, cập nhật "Cập nhật lúc HH:mm"; **không** có `refetchInterval`; dữ liệu cũ mờ với `aria-busy`, không nháy skeleton | `analytics-page.test.tsx`, `api.test.ts` | Pass |
| TC-1245 | [BM] AC-01.7 | V | Mock 401 và 403 ở A1; đổi tài khoản (`startSession`) | 401 → `/login` giữ nguyên query, đăng nhập xong quay lại đúng URL; 403 → trang "Không có quyền"; `startSession` xoá khoá `["admin-analytics"]` và `["admin-expenses"]` (không lộ số liệu của tài khoản trước) | `api.test.ts`, `analytics-page.test.tsx` | Pass |
| TC-1246 | [TC] design 4, TQ-7 | V | `ADMIN_NAV`; `isNavItemActive("/admin/analytics/expenses")`; khối "Truy cập nhanh" của `/admin`; layout `/admin/analytics` | "Thống kê" đứng ngay sau "Tổng quan"; sáng ở cả trang Chi phí; "Truy cập nhanh" có link Thống kê; test và số liệu của `/admin` hiện có vẫn xanh; thanh tab `nav` có `aria-label`, `aria-current="page"`, `min-h-11`; mỗi trang một `h1` ("Thống kê" / "Chi phí"); `metadata.title`; không có trong sitemap, `robots` chặn `/admin` | `nav-items.test.ts`, test `quick-links`, `analytics-page.test.tsx` | Pass |
| TC-1247 | [TC] AC-06.1 | V | Bấm "Xuất Excel" khi đang xem `from=2026-11-01&to=2026-11-30&group=week&venueId=2` | Gọi `/api/admin/analytics/export?` với đúng tham số đang xem; nút "Đang tạo file…" khoá, `aria-busy`, chỉ 1 request khi bấm nhiều lần; lỗi 429 / 503 hiện câu tiếng Việt + "Thử lại" | `analytics-export.test.tsx` | Pass |

### 15. Web: trang Chi phí (US-05)

| Mã | AC / BR | Loại | Bước | Kết quả mong đợi | Cách chạy | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-1248 | [TC] AC-05.1 | V | Mở `/admin/analytics/expenses` (mock E1) | Tháng hiện tại `MM/yyyy`, danh sách nhóm theo cụm với tổng cụm và tổng tháng, cột `Danh mục / Số tiền / Ghi chú / Sửa lần cuối`; cụm `MISSING` hiện "Chưa nhập chi phí" + nút "Đánh dấu tháng này không có chi phí"; `NO_EXPENSE` hiện "Không có chi phí" + "Bỏ đánh dấu"; URL `?month&venueId` | `expenses-page.test.tsx` | Pass |
| TC-1249 | [B] design 4.4, Q12 | V | Ô "Tháng" và nút tháng trước / sau tại 01/2000 và tháng hiện tại + 1 | Ô chọn chỉ từ 01/2000 đến tháng hiện tại + 1; nút có `aria-label` và khoá ở hai đầu | `expenses-page.test.tsx` | Pass |
| TC-1250 | [TC] AC-05.2, AC-05.4 | V | Form: nhập hợp lệ rồi Lưu; để trống số tiền, `0`, quá 10 tỷ, ghi chú 201 ký tự, "Khác" không ghi chú | Gửi `amount` dạng chuỗi chữ số; toast "Đã thêm chi phí"; lỗi hiện **dưới đúng ô** với câu của API (parity); bộ đếm "n/200"; cụm bị khoá khi sửa | `expense-form-dialog.test.tsx` | Pass |
| TC-1251 | [B] design 4.4 | V | `MoneyField`: gõ `4500000`, dán `4.500.000`, gõ chữ, `10000000000`, xoá hết | Hiện `4.500.000` (ngăn nghìn Việt Nam) khi gõ; chữ bị bỏ; giá trị là chuỗi chữ số; `inputMode="numeric"`, có `label`; vị trí con trỏ không nhảy | `money-field.test.tsx` | Pass |
| TC-1252 | [TC] AC-05.3 | V | Sửa 4.500.000 → 4.800.000; xoá khoản; huỷ hộp xoá | Cột "Sửa lần cuối" "14/12/2026 10:05 · <tên>"; hộp "Xoá khoản Điện 4.800.000 ₫ của Cụm A tháng 12/2026?"; xác nhận → toast "Đã xoá chi phí"; huỷ → không đổi, focus quay về nút vừa bấm | `expenses-page.test.tsx` | Pass |
| TC-1253 | [L] AC-05.5, AC-05.6 | V | Mock lỗi mutation: 409 `EXPENSE_CHANGED`, 404 `EXPENSE_NOT_FOUND`, 403 `DEMO_ACCOUNT_READONLY`, 400, lỗi mạng | 409 / 404: toast đúng câu rồi tải lại danh sách; 403: toast "Tài khoản demo không được thực hiện thao tác này"; 400: lỗi đặt vào từng ô; mạng: "Không lưu được chi phí" + "Thử lại"; không hiện mã HTTP | `expenses-page.test.tsx`, `expense-form-dialog.test.tsx` | Pass |
| TC-1254 | [TC] AC-05.7 | V | 4 trạng thái; 375px; a11y | Skeleton 3 cụm; "Không tải được danh sách chi phí" + "Thử lại"; rỗng "Tháng 12/2026 chưa có khoản chi phí nào" + "Thêm chi phí"; 375px mỗi khoản là một thẻ, nút Sửa / Xoá có `aria-label="Sửa khoản Điện 4.500.000 ₫"` và `min-h-11`, form toàn màn hình; mọi input có `label`; `axe` sạch | `expenses-page.test.tsx` | Pass |
| TC-1255 | [BM] design 2.2 | V | Parity: nạp `expenses.schema.ts`, `analytics.schema.ts` từ API; so nhãn `EXPENSE_CATEGORIES` API và web | Câu lỗi web = câu `EXPENSE_MESSAGES` / `ANALYTICS_MESSAGES`; nhãn tiếng Việt 8 danh mục giống nhau; sau mutation `invalidateQueries` cả `["admin-expenses"]` và `["admin-analytics"]` | `web/src/lib/validation/expenses.parity.test.ts` | Pass |

### 16. E2E (chỉ chạy trên CI; DB `*_e2e`)

| Mã | AC / BR | Loại | Bước | Kết quả mong đợi | Cách chạy | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-1256 | [TC] US-05, AC-05.2 | E | Quản lý đăng nhập → `/admin/analytics/expenses` → "Thêm chi phí" (Điện, 4.500.000) → sang tab Thống kê → "Làm mới" | Khoản hiện trong danh sách kèm toast; chi phí và lợi nhuận trên Thống kê đổi đúng số vừa thêm | `an.e2e` | Pass (CI run 49488461203, commit f752538a) |
| TC-1257 | [B] AC-02.7 | E | Viewport 375px: mở hai trang; kiểm `scrollWidth ≤ clientWidth`; biểu đồ > 14 điểm; mở bộ lọc bằng nút "Bộ lọc" | Trang không cuộn ngang; chỉ khung biểu đồ cuộn ngang bên trong; thẻ 2 cột; vùng bấm ≥ 44 px | `an.e2e` | Pass (E2E trên CI, sau sửa 7429eb96, 055da42c) |
| TC-1258 | [BM] AC-05.6 | E | Quản lý demo mở trang Chi phí, bấm "Thêm chi phí" rồi Lưu | Xem được trang; toast "Tài khoản demo không được thực hiện thao tác này"; danh sách không đổi | `an.e2e` | Pass (CI run 49488461203, commit f752538a) |
| TC-1259 | [BM] AC-01.7 | E | Chưa đăng nhập mở `/admin/analytics?from=…&venueId=2`; CUSTOMER và STAFF mở hai trang | Chuyển `/login`, đăng nhập xong về đúng URL kèm query; Khách / Nhân viên thấy "Không có quyền" | `an.e2e` | Pass (CI run 49488461203, commit f752538a) |
| TC-1260 | [TC] AC-02.6 | E | `axe` trên 2 trang; Tab tới một điểm biểu đồ; bấm "Xem dạng bảng" | Không lỗi a11y nghiêm trọng; tooltip hiện khi focus bằng bàn phím; bảng thay thế mở được | `an.e2e` | Pass (E2E trên CI, sau sửa 7429eb96) |
| TC-1261 | [TC] AC-01.1, AC-06.1 | E | Đổi kỳ, độ chia, cụm; tải lại; bấm "Xuất Excel" | URL phản ánh bộ lọc và giữ sau tải lại; tải về `.xlsx` đúng tên `thong-ke_<slug>_<from>_<to>.xlsx` (cẩn thận giới hạn 10 lượt, ≤ 3 lượt xuất mỗi lần chạy) | `an.e2e` | Pass (CI run 49488461203, commit f752538a) |
| TC-1262 | [B] AC-05.5 | E | Hai ngữ cảnh trình duyệt cùng mở một khoản; ngữ cảnh 1 sửa, ngữ cảnh 2 sửa sau | Ngữ cảnh 2 thấy toast "Khoản chi phí vừa được người khác sửa, vui lòng tải lại" và danh sách tải lại | `an.e2e` | Pass (CI run 49488461203, commit f752538a) |

### 17. Thủ công, chờ nghiệm thu

| Mã | AC / BR | Loại | Bước | Kết quả mong đợi | Cách chạy | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-1263 | [TC] BR-02, AC-01.3 | T | Đăng nhập Quản lý (không phải demo), so thẻ "Tháng này" trên `/admin` với `/admin/analytics` kỳ Tháng này cùng cụm, rồi xuất Excel của `/admin/bookings` cùng kỳ | Doanh thu và số đơn **bằng nhau** ở cả ba nơi | Thủ công (giao diện) | Pass (nghiệm thu 2026-12-15) |
| TC-1264 | [TC] BR-16, Q10 | T | Đăng nhập Quản lý demo (`docs/api/README.md`): xem Thống kê và Chi phí; thử Thêm / Sửa / Xoá | Thấy lợi nhuận, **có một cụm "Lỗ"**, không cảnh báo đỏ ngay khi mở; thao tác ghi báo "Tài khoản demo không được thực hiện thao tác này" | Thủ công (demo) | Pass (nghiệm thu 2026-12-15) |
| TC-1265 | [TC] AC-06.2, AC-02.7 | T | Mở file xuất bằng Microsoft Excel và Google Sheets; mở trang trên điện thoại thật (Chrome Android / Safari iOS) | File mở không cảnh báo hỏng, tiếng Việt đúng, số là ô số; điện thoại: bố cục 375px dễ dùng, biểu đồ cuộn trong khung, bảng nhiệt chuyển được | Thủ công | Thủ công – để sau (thiết bị thật, trình đọc màn hình, Postman) |
| TC-1266 | [TC] AC-02.6 | T | Trình đọc màn hình (NVDA / VoiceOver): đọc `aria-label` điểm biểu đồ, "Xem dạng bảng"; kiểm độ tương phản màu 5 bậc bảng nhiệt, số âm có "−" và "Lỗ" khi không phân biệt màu | Đọc đủ câu giá trị; không thông tin nào chỉ truyền bằng màu | Thủ công (cần trình đọc màn hình / thiết bị thật) | Thủ công – để sau (thiết bị thật, trình đọc màn hình, Postman) |
| TC-1267 | [TC] BR-14 (docs) | T | Postman (`docs/api/`): thư mục "Quản lý – Thống kê, chi phí" có đủ 12 request kể cả 409 và 403 demo; `docs/api/README.md` có mục mới và ghi chú chi phí seed; `npm run openapi` không đổi `openapi.json` sau khi sinh lại | Đủ 12 request chạy được với tài khoản Quản lý demo (đọc) và Quản lý thường (ghi); README đủ | Thủ công (Postman) | Thủ công – để sau (thiết bị thật, trình đọc màn hình, Postman) |

### 18. Bổ sung sau review code và bảo mật (TC-1269..TC-1283)

Thêm ở bước 7 cho các thay đổi sau bước 5–6 (commit aacf0d83..b3780855 và 749fcf2c..5079390c).

| Mã | AC / BR | Loại | Bước | Kết quả mong đợi | Cách chạy | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-1269 | [BM] review bảo mật | A | Khoá đồng thời A1–A5 với cấu hình **thật**: 6 request của một tài khoản; request thứ 7; 6 request của nhiều tài khoản rồi tài khoản khác gọi; nhả hai lần | Hằng số 6 / 6; thứ 7 của cùng tài khoản → 429 `TOO_MANY_REQUESTS`; hệ thống đầy → 503 `SERVER_BUSY`; nhả hai lần chỉ tính một | `analytics.lock.test.ts` (QA thêm) | Pass |
| TC-1270 | [BM] review bảo mật | A | Khoá nhỏ (2 / 3) gắn vào router: vượt tài khoản, vượt hệ thống; client ngắt giữa chừng; lỗi 404; validate sai 400; A6 song song | 429 / 503 đúng mã, request bị chặn không chạm service; ngắt giữa chừng KHÔNG nhả khoá (nhả khi truy vấn xong); 404 vẫn nhả; 400 không tốn chỗ; khoá tách khỏi xuất Excel | `analytics.lock.int.test.ts` | Pass |
| TC-1271 | [TC] TB-1, N10 | V | Mock 429 `TOO_MANY_REQUESTS` và 503 `SERVER_BUSY` ở A1; 400; thành công ở lần thử lại; khối A5 bận; nút Xuất Excel gặp 503 | Gọi tổng 3 lần (1 + 2 lần thử lại, lùi 1 s rồi 2 s) rồi mới báo lỗi; 400 không thử lại; khối hiện "Hệ thống đang bận, vui lòng thử lại" kèm Thử lại; không tự làm mới khi quay lại cửa sổ | `api.test.tsx`, `blocks.test.tsx`, `analytics-export.test.tsx` | Pass |
| TC-1272 | [BM] T-1, BR-16 | A | Quản lý demo gọi E1 khi có khoản do người ngoài seed tạo, khoản do seed tạo rồi người ngoài sửa; Quản lý thường gọi E1 | Với demo: tên người sửa thành "Quản lý", ghi chú rỗng (khoản chưa có ghi chú giữ `null`); khoản seed giữ nguyên; ghi chú vẫn bị che khi tạo HOẶC sửa lần cuối là người ngoài seed; Quản lý thường thấy đủ | `expenses.demoMask.int.test.ts` | Pass |
| TC-1273 | [BM] T-1, BR-16 | A | Quản lý demo xuất Excel (A6), sheet Chi phí | Ghi chú của người ngoài seed để trống, của seed còn; Quản lý thường thấy đủ ghi chú | `expenses.demoMask.int.test.ts` | Pass |
| TC-1274 | [BM] T-3 | A | Thêm, sửa, xoá, đánh dấu, bỏ đánh dấu chi phí; rồi các thao tác thất bại (409, 400, 404) | Mỗi thao tác thành công đúng một dòng log `expense_*`, KHÔNG có ghi chú và số tiền; thao tác thất bại không ghi dòng `expense_*` | `expenses.review.int.test.ts` | Pass |
| TC-1275 | [TC] AC-01.3, AC-06.1 | A | Đọc file Excel: sheet Chỉ số; sheet Theo thời gian độ chia Ngày / Tuần / Tháng | Có hàng "Tỷ lệ lấp đầy" sau "Giá trị trung bình", trước "Tỷ lệ huỷ"; giá trị `null` → ô trống (không ghi 0); độ chia Ngày ghi ô **ngày**, Tuần / Tháng ghi nhãn chữ | `analytics.export.view.test.ts`, `analytics.export.int.test.ts` | Pass |
| TC-1276 | [B] G1, BR-13 | A | Cụm – tháng có đúng 1 khoản và dấu "không có chi phí" còn sót; xoá khoản; xoá với sai `version`; xoá khoản không tồn tại; dấu của cụm / tháng khác | Xoá xong cụm – tháng là `MISSING` (không phải `NO_EXPENSE`); dấu của cụm / tháng khác giữ nguyên; xoá thất bại giữ dấu; không tồn tại → 404 `EXPENSE_NOT_FOUND` không đụng dấu | `expenses.review.int.test.ts` | Pass |
| TC-1277 | [L] T-4, BM | A, V | Ghi chú có ký tự điều khiển (U+0007), ký tự vô hình (U+200B); "Khác" chỉ có U+200B; POST qua API | API 400 "Ghi chú chứa ký tự không hợp lệ", không tạo khoản; form web cho **cùng** câu lỗi tại ô ghi chú (parity chạy thật, không skip) | `expenses.schema.test.ts`, `expenses.review.int.test.ts`, `expenses.parity.test.ts` (17 ca) | Pass |
| TC-1278 | [B] P3 | V | `MoneyField`: gõ chữ, giá trị thô không phải số hợp lệ, dán `4.500.000`, xoá hết | Chuỗi thô hiện nguyên trong ô và là giá trị gửi lên (để Zod báo lỗi đúng chỗ); dán ra cùng giá trị; xoá hết về rỗng; nhận `ref` và `disabled` | `money-field.test.tsx` | Pass |
| TC-1279 | [B] P2 | V | Trang Chi phí đổi sang tháng mới khi dữ liệu tháng mới chưa về; đang mở hộp xoá thì URL đổi tháng | Nhãn theo `data.month`, nút ghi bị khoá, khối mờ + `aria-busy`, bấm không gọi API; hộp xoá giữ đúng tháng của khoản; dữ liệu mới về thì mở khoá | `expenses-page.test.tsx` | Pass |
| TC-1280 | [L] N5, N6 | V | Trang Chi phí: `venueId` không tồn tại (404); danh sách cụm lỗi; đánh dấu lỗi mạng | Báo một lần, bỏ tham số, hiện lại "Tất cả cụm sân"; hộp Thêm chi phí giải thích kèm Thử lại; đánh dấu lỗi mạng có câu riêng, không còn "Không xoá được chi phí" | `expenses-page.test.tsx` | Pass |
| TC-1281 | [BM] hợp đồng | A | **QA thêm:** gọi A1–A5, E1, E2 thật (DB test) rồi so hình dạng (tên khoá, kiểu) với `fixtures.ts` của web; kiểm `notices` có đủ `venueId, venueName, month, level`; lọc môn → `cost / profit / margin = null` | Không lệch tên, kiểu, `null` giữa response thật và kiểu / mock của web; `{ data, meta: { serverTime } }` | `analytics.contract.int.test.ts` (QA thêm) | Pass |
| TC-1282 | [B] BR-16, Q10 | A | **QA thêm:** chạy `planDashboardBookings` (đúng bộ sinh đơn của seed, hạt giống theo ngày 14/12/2026) trên các cụm, sân, bảng giá giống `seed.ts`, so doanh thu thật (CONFIRMED + CHECKED_IN) với chi phí của `planVenueExpenses` theo tháng | Có ít nhất một cụm **đang hoạt động** lỗ thật ở cả tháng trước và tháng này (Đêm Xanh); có ít nhất 2 cụm lãi; chi phí đúng `monthlyExpenseOf` | `seedExpenses.revenue.test.ts` (QA thêm; không chạm DB) | Pass |
| TC-1283 | [B] P1 | E | E2E biểu đồ thời gian cao cố định với 1 và 5 điểm (không phình theo bề rộng khung) | Chiều cao SVG biểu đồ trong khoảng 200–300 px và bằng nhau ở 1 và 5 điểm | `web/e2e/admin-analytics.spec.ts` | Pass (E2E trên CI, sau sửa 7429eb96) |

## Thống kê

Tổng **176** TC (TC-1108..TC-1283; 161 TC gốc + 15 TC bổ sung ở mục 18). Theo nhóm: thành công 73 · lỗi 17 · biên 51 · bảo mật 20. Theo loại: A (API) 110 · V (web) 39 · E (E2E, chỉ CI) 7 · T (thủ công) 5.
**Kết quả bước 7 (cập nhật sau nghiệm thu 2026-12-15):** 173 Pass (TC-1257, TC-1260, TC-1283 xanh trên CI sau khi sửa B-1..B-3; TC-1263, 1264 nghiệm thu) · 3 thủ công để sau (TC-1265..1267) · 0 chờ CI. 0 bug ở code chức năng.
Theo mục: 1 periods 8 · 2 cost 10 · 3 calc 5 · 4 kiểm dữ liệu / quyền 8 · 5 A1 20 · 6 A2 7 · 7 A3 + A4 8 · 8 A5 6 · 9 chi phí – kiểm dữ liệu 7 · 10 chi phí CRUD 18 · 11 xuất Excel 8 · 12 hiệu năng + seed 4 · 13 web nền 13 · 14 web khối 18 · 15 web Chi phí 8 · 16 E2E 7 · 17 thủ công 5.

## Độ phủ

- **Khớp số với `/admin` và excel-export:** TC-1140, 1141, 1142, 1168, 1206, 1263.
- **Phân bổ Decimal:** phần dư ngày cuối tháng TC-1117; trọn tháng TC-1118; kỳ cắt ngang TC-1119, 1120, 1165; phần dư lớn nhất TC-1121, 1122, 1158; số lớn TC-1123, 1157.
- **Ranh giới giờ VN:** TC-1143, 1161, 1169, 1178, 1220, 1183; nhãn "(một phần)" TC-1109, 1110, 1159.
- **Giới hạn 366 / 92 ngày:** TC-1108, 1131, 1132, 1162, 1222, 1225.
- **Kỳ trước:** TC-1112, 1113, 1114, 1151, 1152, 1163.
- **Chi phí:** kiểm dữ liệu TC-1180..1186; 409 / 404 / `EXPENSE_MONTH_HAS_ITEMS` TC-1194, 1195, 1197; đánh dấu / bỏ đánh dấu TC-1189, 1196; demo TC-1201 (guard trước `validate`).
- **Quyền, `no-store`:** TC-1135..1137, 1210, 1245, 1259. **Lọc môn ẩn chi phí:** TC-1150, 1164, 1208, 1234. **Cảnh báo cụm – tháng:** TC-1124, 1125, 1153, 1154, 1235.
- **Khách mới / quay lại:** TC-1174..1179. **Bảng nhiệt, top 10 + Khác:** TC-1166, 1167, 1170..1172, 1239..1241.
- **Excel 4 sheet, chung limiter và khoá:** TC-1205..1212, 1247. **BR-18:** TC-1213, 1214 (đo local, cách đo ghi tại TC-1213). **Seed:** TC-1215, 1216, 1264.
- **Giao diện:** 4 trạng thái TC-1243, 1254; 375px TC-1237, 1241, 1257; "Xem dạng bảng" TC-1238; `aria-label` TC-1236, 1254; tiền âm TC-1217, 1232; menu và "Truy cập nhanh" TC-1246; bộ lọc trên URL TC-1222, 1223, 1261. **E2E chỉ CI:** TC-1256..1262.


## Câu hỏi cho BA

Chốt 2026-12-14: chủ dự án đồng ý mọi đề xuất, ghi thành QB-1..7 trong requirements.md (Hỏi 3 = QB-4, Hỏi 4 = QB-5, Hỏi 5 = QB-3). Đã thêm TC-1268.
- [x] **Hỏi 1 – Cụm mới tạo giữa chừng bị cảnh báo thiếu chi phí các tháng trước đó (BR-13).** BR-13 báo cho "cụm đang hoạt động hoặc có doanh thu trong tháng đó". Cụm tạo ngày 05/12 mà kỳ xem gồm tháng 11 sẽ bị báo "chưa nhập chi phí tháng 11" dù cụm chưa tồn tại. **Đề xuất:** chỉ báo cụm có `createdAt` không muộn hơn cuối tháng đó, hoặc có doanh thu trong tháng đó. TC-1125 hiện viết theo quy tắc nguyên văn của BR-13; nếu BA đồng ý đề xuất sẽ thêm 1 TC.
- [x] **Hỏi 2 – Ô bảng nhiệt của thứ không có ngày nào trong kỳ (AC-02.3, BR-07).** Kỳ ngắn (ví dụ 1 hoặc 3 ngày) làm một số thứ có `dayCount = 0`, mẫu số 0. Design chỉ nói ô `rate: null` hiện "Đóng cửa", như vậy dễ hiểu nhầm. **Đề xuất:** hàng đó hiện "Không có ngày trong kỳ" (chữ khác "Đóng cửa", không tô màu). TC-1171 hiện chỉ kiểm không lỗi chia cho 0 và đúng thứ tự hàng.
- [x] **Hỏi 3 – Chi phí tháng tương lai đã nhập có tính vào kỳ gồm ngày tương lai không (BR-10, Q12, BR-13).** Q12 cho nhập đến tháng hiện tại + 1, BR-13 không cảnh báo tháng tương lai, nhưng chưa nói chi phí đó có cộng vào kỳ vắt sang tương lai (ví dụ "Năm nay"). **Đề xuất:** có, phân bổ đủ các ngày của kỳ như mọi tháng khác (nhất quán với doanh thu tạm tính theo ngày chơi). TC-1165 và TC-1204 kiểm theo hướng này.
- [x] **Hỏi 4 – Tổng phần trăm trên biểu đồ cụm / môn / sân (AC-02.2, TQ-9).** AC-02.2 nói "tổng mỗi biểu đồ bằng đúng thẻ Doanh thu" nhưng TQ-9 chấp nhận tổng % là 99 hoặc 101. **Đề xuất:** hiểu "tổng" là **tổng tiền** (kể cả mục "Khác"), kiểm đúng từng đồng; % không bắt buộc cộng ra 100 (TC-1129, 1167).
- [x] **Hỏi 5 – So sánh kỳ trước khi kỳ nhanh "Tháng này" / "Năm nay" còn ngày chưa tới (BR-11, AC-04.4).** Tháng này (gồm ngày tương lai) so với trọn tháng trước dễ cho "▼" giữa tháng. **Đề xuất:** giữ đúng BR-11 (so trọn kỳ, doanh thu vốn "tạm tính"); dòng ghi chú "Gồm ngày chưa tới" (AC-01.4) đã đủ cảnh báo, không thêm TC.
- [x] **Hỏi 6 – Test hiệu năng BR-18 chạy ở đâu.** Số đo 1,5 giây phụ thuộc máy, không ổn định trên CI. **Đề xuất:** `analytics.perf.int.test.ts` chỉ chạy local khi `RUN_PERF=1` (cách đo ở TC-1213), QA ghi kết quả vào "Kết quả lệnh"; CI chỉ kiểm cấu trúc (số câu SQL cố định, TC-1214).
- [x] **Hỏi 7 – A6 có trần số dòng như excel-export (EXPORT_TOO_LARGE 50.000 đơn) không (AC-06.2).** Xuất thống kê chỉ có số tổng hợp (tối đa 366 dòng thời gian + khoản chi) nên không cần trần theo đơn. **Đề xuất:** không có trần theo số đơn; chỉ giới hạn lượt và khoá chung (TQ-4). Không có TC cho `EXPORT_TOO_LARGE`.

## Bug

Không có bug ở **code chức năng** (API và web). Có 3 lỗi trong kịch bản E2E làm CI đỏ (E2E shard 1/4 và 4/4 trên commit `f752538a`), cộng 1 test không ổn định ngoài phạm vi:

- **Đã sửa (commit `7429eb96`, chờ CI xác nhận):** B-1 do code – nút đổi tên thành "Ẩn dạng bảng" khi mở, nay giữ tên cố định, trạng thái qua `aria-expanded`; B-2 do test – đo nhầm icon 14px, nay đo SVG trong `chart-scroll`; B-3 do giao diện – hộp ghép class trên nền hộp căn giữa, nay dùng `FULLSCREEN_DIALOG_NARROW` (kín màn hình dưới 640px).
- **B-1 (Trung bình) – TC-1260 fail trên CI, nghi lỗi kịch bản.** Tái hiện: chạy `web/e2e/admin-analytics.spec.ts` test TC-1260. Mong đợi: bấm "Xem dạng bảng" rồi `aria-expanded="true"`, bảng hiện. Thực tế: `toggle` được tìm theo tên "Xem dạng bảng", sau khi bấm nút đổi tên thành "Ẩn dạng bảng" (`chart-frame.tsx` dòng 143) nên locator không còn tìm thấy (`element(s) not found`, spec dòng 172). Đề xuất: giữ locator qua `getByTestId` hoặc `getByRole("button", { name: /dạng bảng/ })`.
- **B-2 (Trung bình) – TC-1283 (P1) fail trên CI, nghi lỗi kịch bản.** Tái hiện: test "P1 biểu đồ giữ chiều cao cố định" (spec dòng 257). Mong đợi: SVG biểu đồ cao 200–300 px. Thực tế: nhận 14. `chart.locator("svg").first()` lấy SVG đầu tiên trong khối (nhiều khả năng biểu tượng nhỏ), không phải SVG biểu đồ. Đề xuất: chọn SVG theo `data-testid` của biểu đồ. Test đơn vị tương ứng (`time-series-chart.test.tsx`, cao 240 với 1, 5, 14, 15, 40 điểm) xanh.
- **B-3 (Thấp đến Trung bình) – TC-1257 (mobile) fail trên CI.** Tái hiện: `web/e2e/admin-analytics.mobile.spec.ts` dòng 87. Mong đợi: hộp "Thêm chi phí" rộng ≥ 370 px ở viewport 375 px (toàn màn hình). Thực tế: 360,39 px. Lớp CSS của hộp có `max-md:max-w-none max-md:h-dvh` nên nhiều khả năng đo giữa lúc hiệu ứng zoom-in (375 × ~0,96) đang chạy. Chưa xác định được nếu không chạy E2E ở máy: cần chạy lại trên CI sau khi chờ hết animation (`toHaveCSS` / chờ ổn định) để loại trừ lỗi giao diện thật.
- **Ngoài phạm vi (Thấp):** `recurring.concurrency.int.test.ts` TC-082 hết 60 s khi chạy cả bộ API (409 worker song song, 2.024 s), qua khi chạy riêng (19/19 cùng `seedExpenses.revenue`). Trên CI shard cùng commit, 4/4 shard API xanh. E2E shard 1/4 còn một test của `excel-import` (TC-L01) fail ở `toHaveURL`; không thuộc chức năng này.

Ghi chú lệch so với TC gốc (không phải bug, hành vi đã đổi có chủ đích ở bước sửa review):
- TC-1221: `periods.parity` chỉ còn so `autoGroup`; web không còn `buckets` / `previousPeriod` (API chia sẵn điểm và kỳ trước). Độ phủ `buckets` / `previousPeriod` nằm ở `analytics.periods.test.ts` (TC-1109..1115).
- TC-1237: biểu đồ thời gian luôn nằm trong vùng cuộn (`tabIndex=0`) với mỗi điểm rộng ≥ 44 px ở mọi số điểm (1, 5, 14, 15, 40), thay vì chỉ cuộn từ 15 điểm; khung rộng thì cột dãn tới 120 px.
- TC-1215: `seedExpenses.test.ts` dùng danh sách cụm tự khai (Sao Mai 2 sân, Hoàng Hôn 0 sân) hơi lệch `seed.ts` thật (Sao Mai 3 sân đang hoạt động, Hoàng Hôn 1 sân); không đổi kết luận. TC-1282 kiểm lại theo dữ liệu seed thật.

## Kết quả lệnh
```
Commit f752538a, 2026-12-15 (Windows, MySQL 8.4.13 local, DB test).

api:  npm run lint        -> pass
      npm run typecheck   -> pass
      npm test            -> 409 file: 408 pass, 1 fail; 5.886 test: 5.881 pass, 1 fail, 4 skip, 2.024 s
        fail: recurring.concurrency TC-082 (hết 60 s khi cả bộ chạy song song; chạy riêng 19/19 pass) - ngoài phạm vi
        skip: analytics.perf TC-1213 (2, cờ RUN_PERF), exports.perf K04..K08 (2, cờ RUN_EXPORT_LOAD)
      QA thêm 3 file: analytics.contract.int (10), analytics.lock (5), seedExpenses.revenue (2) -> 17 pass
      TZ=America/Los_Angeles và TZ=Asia/Tokyo: periods, cost, calc, schema, export.view, static, expenses.schema, seedExpenses
        -> 9 file, 200 test pass mỗi múi giờ
      RUN_PERF=1 analytics.perf -> 3 pass (TC-1213, TC-1214). 10.000 đơn, kỳ 366 ngày, trung vị 5 lần đo (ms):
        A1 51 · A1 venueId 33 · A2 week 43 · A2 month 27 · A3 19 · A4 474 · A4 venueId 79 · A5 week 37 · A5 month 33
        (trần 1.500 ms; chậm nhất là A4). EXPLAIN: A1, A2, A5 quét toàn bảng bookings (type ALL ~9.964 dòng) nhưng vẫn <= 51 ms;
        A3 dùng index bookings_court_id_idx, A4 dùng index court_id_start_at_end_at_status và start_at.

web:  npm run lint        -> pass
      tsc --noEmit        -> pass (không chạy next typegen để khỏi ghi vào .next của dev server)
      npm test            -> 417 file, 5.440 test pass, 0 fail, 0 skip
        parity chạy thật (không skip): periods.parity 1, validation.parity 13, expenses.parity 17 (gồm 3 ca ký tự T-4)
      TZ=America/Los_Angeles và TZ=Asia/Tokyo: features/admin-analytics, admin-expenses, lib/format, lib/validation,
        components/charts, components/form -> 41 file, 1.080 test pass mỗi múi giờ

E2E (không chạy ở máy; kết quả CI PR #101, run 49488461203, commit f752538a):
      TC-1256, 1258, 1259, 1261, 1262 pass; TC-1257, 1260, 1283 fail (B-3, B-1, B-2)
```
