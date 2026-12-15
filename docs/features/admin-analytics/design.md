# Thiết kế: Trang thống kê admin (doanh thu, chi phí, lợi nhuận)

- **Slug:** `admin-analytics`
- **Trạng thái:** Đã duyệt (2026-12-14, TQ-1..TQ-10 theo đề xuất). Viết theo đề xuất Q1–Q14 của [requirements.md](requirements.md); chỗ phụ thuộc có ghi `[Qn]`. Câu hỏi kỹ thuật ở mục 8 (TQ-1..TQ-10).
- **Yêu cầu:** [requirements.md](requirements.md)
- **Google Doc:** KHÔNG DÙNG
- **Giao diện:** không Figma (chủ dự án đã bỏ Figma cho lộ trình nâng cấp). Dùng khung `/admin` của `ui-shell`.
- **ADR:** [ADR-0032](../../adr/0032-chi-phi-theo-cum-thang-phan-bo-deu-theo-ngay.md) (chi phí theo cụm – tháng, phân bổ theo ngày, khoá lạc quan) · [ADR-0033](../../adr/0033-bieu-do-tu-ve-svg-khong-them-thu-vien.md) (biểu đồ tự vẽ SVG, không thêm thư viện)

## 1. Tóm tắt giải pháp

Có hai module API mới.

- **`admin-analytics`** gồm 5 API đọc và 1 API xuất Excel. Doanh thu, số đơn và lấp đầy dùng **đúng các hàm SQL và hàm tính của `admin-dashboard`**. Những hàm này được mở rộng theo kiểu chỉ thêm: thêm cột `minutes`, lọc theo môn, và thêm một hàm gom theo thứ trong tuần dùng chung đoạn CTE `spans`.
- **`admin-expenses`** là CRUD chi phí theo cụm – tháng, có khoá lạc quan bằng `version` và chặn tài khoản demo.

Cách tính:

- SQL chỉ gom tới **mức ngày VN** (tối đa 366 dòng). Việc gom tiếp thành tuần hoặc tháng và phân bổ chi phí làm bằng **hàm thuần** trong Node, dùng `Decimal`. Nhờ vậy tổng các điểm luôn bằng thẻ chỉ số, đúng tới từng đồng.
- Riêng "khách mới / quay lại" gom thẳng trong SQL theo điểm, vì số người khác nhau không cộng dồn được.

Database thêm 2 bảng (`venue_expenses`, `venue_expense_free_months`) và 1 enum. Migration chỉ thêm, không sửa bảng cũ.

Web có 2 trang `/admin/analytics` và `/admin/analytics/expenses`, đổi qua lại bằng tab. Biểu đồ **tự vẽ bằng SVG / `div`**, không thêm thư viện (ADR-0033). Mỗi khối có `useQuery` riêng và đủ 4 trạng thái.

## 2. API

| # | Method | Đường dẫn | Quyền | Mô tả | US |
| --- | --- | --- | --- | --- | --- |
| A1 | GET | `/api/admin/analytics/summary` | ADMIN | Thẻ chỉ số kỳ này và kỳ trước: doanh thu, đơn, giờ, giá trị trung bình, huỷ, chi phí, lợi nhuận, biên, chi phí theo danh mục, cụm – tháng chưa nhập | US-01, US-04, AC-02.5 |
| A2 | GET | `/api/admin/analytics/timeseries` | ADMIN | Các điểm theo ngày / tuần / tháng: đơn, giờ, doanh thu, chi phí, lợi nhuận, doanh thu kỳ trước | US-02 (AC-02.1), AC-04.4 |
| A3 | GET | `/api/admin/analytics/breakdown` | ADMIN | Doanh thu theo cụm, theo môn, theo sân con (top 10 + "Khác") | AC-02.2 |
| A4 | GET | `/api/admin/analytics/occupancy` | ADMIN | Tỷ lệ lấp đầy của kỳ và kỳ trước, bảng nhiệt thứ × khung giờ | AC-01.3, AC-02.3 |
| A5 | GET | `/api/admin/analytics/customers` | ADMIN | Khách mới / quay lại theo điểm và cả kỳ | AC-02.4 |
| A6 | GET | `/api/admin/analytics/export` | ADMIN | File `.xlsx` 4 sheet (stream) `[Q8]` | US-06 |
| E1 | GET | `/api/admin/expenses?month&venueId` | ADMIN | Khoản chi của một tháng, nhóm theo cụm, kèm trạng thái cụm – tháng | AC-05.1 |
| E2 | POST | `/api/admin/expenses` | ADMIN (chặn demo) | Thêm khoản chi; tự bỏ đánh dấu "không có chi phí" | AC-05.2 |
| E3 | PUT | `/api/admin/expenses/:id` | ADMIN (chặn demo) | Sửa danh mục, số tiền, ghi chú (kèm `version`) | AC-05.3, AC-05.5 |
| E4 | DELETE | `/api/admin/expenses/:id?version=` | ADMIN (chặn demo) | Xoá hẳn | AC-05.3, AC-05.5 |
| E5 | PUT | `/api/admin/expenses/no-expense` | ADMIN (chặn demo) | Đánh dấu cụm – tháng "không có chi phí" | AC-05.1, BR-13 |
| E6 | DELETE | `/api/admin/expenses/no-expense?month&venueId` | ADMIN (chặn demo) | Bỏ đánh dấu | AC-05.1 |

API dùng lại, không đổi: `GET /api/admin/venues?status=all&page=1&pageSize=50` cho ô cụm, `GET /api/admin/sports` cho ô môn.

### 2.0 Vì sao tách 5 API đọc

Lý do giống admin-dashboard TL-1:

- Mỗi khối có 4 trạng thái riêng, nên một câu SQL chậm hoặc lỗi không kéo cả trang (AC-02.8).
- Đổi độ chia chỉ tải lại A2 và A5. A1, A3, A4 không phụ thuộc `group`.

Có hai chỗ gộp có chủ đích (TQ-6):

- 3 biểu đồ doanh thu theo cụm / môn / sân dùng chung A3. A3 chạy **một** câu gom theo sân con rồi cộng lên cụm và môn, nên tổng 3 biểu đồ chắc chắn bằng nhau.
- Thẻ "Tỷ lệ lấp đầy" lấy từ A4 (cùng nguồn với bảng nhiệt), không lấy từ A1. Nhờ đó câu lấp đầy, là câu nặng nhất, không làm chậm các thẻ tiền.

### 2.1 Router và middleware

- `app.use("/api/admin/analytics", adminAnalyticsRouter)` và `app.use("/api/admin/expenses", adminExpenseRouter)`.
- Thứ tự middleware giống admin-dashboard: `router.use(noStore, requireAuth, requireRole(Role.ADMIN))` đứng **trước** `validate`, nên người không có quyền nhận 403 chứ không nhận 400 (BR-01) `[Q3]`.
- **Route ghi E2–E6:** `noStore → requireAuth → requireRole(ADMIN) → demoGuard → validate → controller`. Trong đó `demoGuard = createDemoReadonlyGuard(env.DEMO_READONLY_EMAILS, "Tài khoản demo không được thực hiện thao tác này")`, đặt trước `validate` theo mẫu `imports.routes.ts` (BR-16) `[Q10]`.
- **Rate limit:**
  - A1–A5 và E1–E6 dùng mức chung 300 / 15 phút / IP.
  - **Trần đồng thời A1–A5** (review bảo mật, `analytics.lock.ts`): khoá RIÊNG dựng bằng `createInFlightLock`, tách khỏi `exportLock`. Mỗi tài khoản tối đa **6** request đang chạy, toàn hệ thống tối đa **6**. Lý do: pool Prisma 10 kết nối, mỗi request đọc giữ 1 kết nối; 6 + tối đa 2 file Excel (ADR-0019) = 8, luôn còn ≥ 2 cho đặt sân. Một lần mở trang gọi 5 API song song; 6 chừa 1 chỗ cho request cũ còn chạy ở server sau khi đổi bộ lọc nhanh. Vì `perUser = global`, một tài khoản gửi dồn dập nhận 429 (do chính mình), tài khoản khác nhận 503 khi hệ thống đầy.
    - **429 `TOO_MANY_REQUESTS`** "Bạn đang tải quá nhiều số liệu cùng lúc, vui lòng thử lại sau giây lát": tài khoản này đã có 6 request thống kê đang chạy.
    - **503 `SERVER_BUSY`** "Hệ thống đang bận, vui lòng thử lại": toàn hệ thống đã có 6 request thống kê đang chạy.
    - Cả hai: web thử lại sau giây lát. Khoá lấy SAU `validate` (request sai 400 không tốn chỗ) và nhận quyền sở hữu ngay trong `holdUntilDone`, nhả trong `finally` sau khi truy vấn xong, KHÔNG nhả khi socket đóng (nhả lúc đó thì client ngắt sớm lách được trần trong khi truy vấn cũ còn giữ kết nối). Không thêm limiter theo tài khoản: số request đã bị chặn bởi mức 300 / 15 phút / IP và trần đồng thời này.
  - A6 dùng **chung instance** `exportLimiter` (10 / 15 phút / tài khoản) và `exportLock` (1 file / tài khoản, trần 2 file toàn hệ thống) với `admin-exports`. Hai loại file cộng chung lượt (excel-export BR-08) – TQ-4.
- Mọi response có `Cache-Control: no-store`. Response 200 có `meta: { serverTime }`.
- Controller lấy `now = new Date()` rồi truyền vào service, để test cố định được giờ.

### 2.2 Schema Zod (`admin-analytics/analytics.schema.ts`)

```ts
export const ANALYTICS_MESSAGES = {
  dateInvalid: "Ngày không hợp lệ",                       // = ADMIN_BOOKINGS_MESSAGES.dateInvalid (dùng lại dateString)
  toBeforeFrom: "Ngày kết thúc phải từ ngày bắt đầu trở đi",
  rangeTooLong: "Chỉ xem tối đa 366 ngày một lần",
  dayTooLong: "Khoảng dài hơn 92 ngày, hãy xem theo tuần hoặc tháng",
  groupInvalid: "Cách xem không hợp lệ",
} as const;
export const MAX_ANALYTICS_DAYS = 366;
export const MAX_DAY_GROUP_DAYS = 92;
export const ANALYTICS_GROUPS = ["day", "week", "month"] as const;

const base = {
  from: dateString,                  // admin-bookings: "yyyy-MM-dd" có thật, 2000-01-01..2099-12-31
  to: dateString,
  venueId: positiveIntId.optional(),
  sportId: positiveIntId.optional(),
};
// A1, A3, A4: base. A2, A5 thêm group; A2 thêm compare.
export const rangeQuerySchema = z.object(base).superRefine(refineRange);
export const groupedQuerySchema = z.object({
  ...base,
  group: z.enum(ANALYTICS_GROUPS, { error: ANALYTICS_MESSAGES.groupInvalid }).optional(), // thiếu → autoGroup (BR-05)
}).superRefine(refineRange).superRefine(refineGroup);
// Zod 4 không .extend được schema đã superRefine → khai báo shape trước, refine sau:
const groupShape = { ...base, group: z.enum(ANALYTICS_GROUPS, { error: ANALYTICS_MESSAGES.groupInvalid }).optional() };
const compare = z.enum(["0", "1"]).default("1");
export const timeseriesQuerySchema = z.object({ ...groupShape, compare }).superRefine(refineRange).superRefine(refineGroup);
export const exportQuerySchema = z.strictObject({ ...groupShape, compare }).superRefine(refineRange).superRefine(refineGroup); // tham số lạ → 400 như excel-export
```

- `refineRange`: kiểm `to ≥ from` và số ngày (tính cả hai đầu) ≤ 366.
- `refineGroup`: `group = "day"` mà khoảng > 92 ngày thì báo 400 với câu `dayTooLong`.
- `group` thiếu thì service gọi `autoGroup(days)`: ≤ 31 ngày → `day`, 32–92 → `week`, > 92 → `month`.
- `z.object` bỏ qua tham số lạ, riêng A6 dùng `strictObject`.
- Mọi lỗi validate trả **400 `BAD_REQUEST`** với câu của ô sai.

`admin-expenses/expenses.schema.ts`:

```ts
export const EXPENSE_CATEGORIES = ["ELECTRICITY","WATER","LABOR","RENT","MAINTENANCE","SUPPLIES","MARKETING","OTHER"] as const; // [Q4]
export const EXPENSE_MESSAGES = {
  monthInvalid: "Tháng không hợp lệ",
  venueRequired: "Vui lòng chọn cụm sân",
  categoryRequired: "Vui lòng chọn danh mục",
  amountRequired: "Số tiền phải lớn hơn 0",
  amountInteger: "Số tiền phải là số nguyên (đồng)",
  amountMax: "Số tiền tối đa 10.000.000.000 ₫",
  noteMax: "Ghi chú tối đa 200 ký tự",
  noteInvalidChars: "Ghi chú chứa ký tự không hợp lệ", // /\p{C}/u như reasonSchema (review T-4)
  noteRequiredForOther: "Vui lòng ghi rõ khoản chi ở ghi chú",
  versionInvalid: "Phiên bản không hợp lệ",
  immutable: "Không đổi được tháng hoặc cụm sân của khoản chi, hãy xoá và thêm lại",
  demo: "Tài khoản demo không được thực hiện thao tác này",
} as const;
export const MAX_EXPENSE_AMOUNT = 10_000_000_000n;

// "2026-12"; phạm vi 2000-01 .. tháng hiện tại VN + 1 [Q12] – kiểm ở superRefine với `now` lấy lúc
// validate (hàm monthInAllowedRange(month, now) thuần, test cố định giờ qua vi.setSystemTime)
const monthKey = z.string({ error: m.monthInvalid }).regex(/^\d{4}-(0[1-9]|1[0-2])$/, m.monthInvalid);
// Số tiền: number nguyên an toàn HOẶC chuỗi chỉ gồm chữ số (web gửi chuỗi để không lệch số lớn) → bigint
const amount = z.union([z.number(), z.string()]) ... → 1..10_000_000_000, nguyên
const note = z.string().transform(collapseText).pipe(z.string().max(200, m.noteMax).refine(không có /\p{C}/u, m.noteInvalidChars)).optional() // "" → null
// Ghi chú chỉ gồm ký tự zero-width (U+200B...) bị từ chối ở bước này nên không được tính là "có ghi chú" của danh mục "Khác".
const category = z.enum(EXPENSE_CATEGORIES, { error: m.categoryRequired });

export const listQuerySchema = z.object({ month: monthKey.optional() /* thiếu → tháng hiện tại */, venueId: positiveIntId.optional() });
export const createBodySchema = z.strictObject({ month: monthKey, venueId: positiveIntId /* lỗi → venueRequired */, category, amount, note })
  .superRefine(otherNeedsNote).superRefine(monthInRange);
export const updateBodySchema = z.strictObject({ version: z.number().int().min(1), category, amount, note }, { error: m.immutable })
  .superRefine(otherNeedsNote);            // gửi month / venueId → 400 immutable (TQ-5)
export const deleteQuerySchema = z.object({ version: z.string().regex(/^\d+$/).transform(Number) });
export const noExpenseSchema = z.strictObject({ month: monthKey, venueId: positiveIntId }).superRefine(monthInRange); // body E5, query E6
```

Web dùng **cùng** các câu báo lỗi qua test parity: nạp thẳng `expenses.schema.ts` và `analytics.schema.ts` từ API, giống `excel-export/validation.ts`.

### 2.3 Hàm thuần (không đọc DB, không phụ thuộc múi giờ của máy)

| File | Hàm | Làm gì |
| --- | --- | --- |
| `analytics.periods.ts` | `daysBetween(from, to)` | Số ngày, tính cả hai đầu |
| | `autoGroup(days)` | Theo BR-05 |
| | `buckets(from, to, group)` | `[{ key, from, to, partial }]`. `key` của ngày là chính ngày đó, của tuần là ngày Thứ Hai (`weekStartOf`), của tháng là ngày 1 (`monthStartOf`). `from` / `to` của điểm là **phần trong kỳ**; `partial = true` khi điểm bị kỳ cắt (BR-05). Ví dụ kỳ 01/12 – 31/12 theo tuần cho 5 điểm như AC-02.1. |
| | `previousPeriod(from, to)` | Kỳ trước theo BR-11. Hàm suy ra từ **hình dạng** của khoảng, không cần tham số preset (TQ-2): <br>• `from` là ngày 1 và `to` là ngày cuối **cùng tháng** → trọn tháng liền trước<br>• `from` = 01/01 và `to` = 31/12 **cùng năm** → năm liền trước<br>• còn lại → cùng số ngày, liền ngay trước `from`<br>Kỳ trước bắt đầu trước 2000-01-01 → `null` ("Không có kỳ trước"). |
| | `weekdayCounts(from, to)` | `Map<0..6, số ngày>` (0 = Chủ Nhật, giống `dayOfWeekOfDateString`) – mẫu số của bảng nhiệt |
| | `monthsOverlapping(from, to)` | Các `yyyy-MM` giao với kỳ (tối đa 13 tháng) |
| `analytics.cost.ts` | `allocatedCost(C, monthStart, from, to)` | Chi phí của một cụm – tháng rơi vào `[from, to]`. Gọi `n` = số ngày của tháng, `base = C.divToInt(n)`, `rem = C − base × n`, `k` = số ngày của tháng nằm trong `[from, to]`. Kết quả = `base × k`, cộng thêm `rem` nếu `[from, to]` chứa ngày cuối tháng (BR-10, ADR-0032). `Decimal`, không `Float`. |
| | `costByBucket(monthTotals, buckets)` | Gọi `allocatedCost` cho từng (cụm – tháng, điểm). Vì chia theo ngày có tính cộng dồn, Σ các điểm = chi phí của cả kỳ. |
| | `apportionByCategory(periodShare, categoryAmounts)` | Chia phần chi phí của một cụm – tháng trong kỳ cho từng danh mục theo tỷ lệ, dùng phương pháp **phần dư lớn nhất** (largest remainder): mỗi danh mục lấy phần nguyên `floor(P × c_k ÷ C)`, phần còn thiếu chia cho các danh mục có phần lẻ lớn nhất, hoà thì theo thứ tự `EXPENSE_CATEGORIES`. Σ danh mục = `P` đúng tới từng đồng (ADR-0032). Kỳ trọn tháng → đúng số đã nhập của từng danh mục. |
| | `missingCostNotices({ months, venues, entered, revenueVenueMonths, currentMonth })` | Theo BR-13. Tháng < tháng hiện tại → `warning`, chỉ báo cho cụm đang hoạt động có `createdAt` không muộn hơn cuối tháng đó (giờ VN), hoặc cụm có doanh thu trong tháng đó (QB-1). Tháng = tháng hiện tại → `info`. Tháng tương lai → không báo. |
| `analytics.calc.ts` | `metric(cur, prev)` | `{ value, previous, direction, changePercent }`, dùng lại `comparePeriods` của dashboard (BR-04 / AC-04.4). `prev = null` → không so. |
| | `rateDiff(cur, prev)` | Chênh lệch điểm % giữa hai số **đã làm tròn** (`null` khi một bên là `null`) |
| | `average(amount, count)` | `amount ÷ count`, `ROUND_HALF_UP` tới đồng; `count = 0` → `null` |
| | `marginRate(profit, revenue)` | `profit × 100 ÷ revenue`, `ROUND_HALF_UP` số nguyên (−118,75 → −119; 41,67 → 42); `revenue = 0` → `null` |
| | `percentOfTotal(part, total)` | Số nguyên làm tròn nửa lên (TQ-9) |
| | `rollUpCourts(rows, courts)` | Từ doanh thu theo sân con, cộng lên theo cụm và theo môn. Sân con lấy top 10 theo `amount` giảm dần, bằng nhau thì `localeCompare(…, "vi")`; phần còn lại gộp `other`. |

### 2.4 Code dùng chung với admin-dashboard

Mọi thay đổi chỉ là **thêm**, và test cũ của dashboard / exports phải còn xanh.

| File | Thay đổi | Vì sao |
| --- | --- | --- |
| `dashboard.sql.ts` `dailyRevenue` | SELECT thêm cột `SUM(TIMESTAMPDIFF(MINUTE, b.start_at, b.end_at)) AS minutes`. Điều kiện WHERE giữ nguyên. | "Giờ đã bán" dùng **cùng** câu với doanh thu (BR-03). Nơi gọi cũ bỏ qua cột này. |
| `dashboard.sql.ts` | Tách đoạn `spans` của `bookedMinutesByHour` thành fragment `spansSql(range, activeCourtIds, userIds, { withWeekday })`, thêm cột `dow = DAYOFWEEK(b.start_at + INTERVAL 7 HOUR) − 1`. Thêm hàm `bookedMinutesByWeekdayHour(...)` có `GROUP BY sp.dow, hours.h`. | Bảng nhiệt dùng đúng công thức phút đã đặt của BR-06; không viết lại phép kẹp giờ mở cửa. |
| `dashboard.sql.ts` | Thêm `revenueByCourt(range, courtIds, db, userIds)`, có cùng WHERE với `revenueByVenue` / `revenueBySport`. | Cho A3. |
| `dashboard.service.ts` | Thêm `courtIdsOf({ venueId, sportId }, db)`. Hàm này lấy **mọi** sân con, kể cả sân đã ngừng (BR-03 / BR-06), khớp với cụm **và** môn. Cụm không tồn tại → `VENUE_NOT_FOUND`; môn không tồn tại → `SPORT_NOT_FOUND`; không có bộ lọc → `null`. `courtIdsOfVenue` giữ nguyên chữ ký, bên trong gọi hàm mới. | Lọc theo môn (BR-06) mà không nhân bản `courtFilter`. |
| `dashboard.service.ts` `computeOccupancy` | Thêm tham số `sportId?`: `courts: { where: { isActive: true, ...(sportId && { sportId }) } }`, áp cho cả tử và mẫu (BR-07). Phần chọn cụm / sân con đang hoạt động tách thành `loadOccupancyScope` (trả `venues` và `activeCourtIds`) để A4 dựng mẫu số cho bảng nhiệt; `computeOccupancy` không đổi kiểu trả về. | Lọc môn ở phần lấp đầy |
| `lib/errors.ts` | Thêm `sportNotFound()` → 404 `SPORT_NOT_FOUND` "Không tìm thấy môn". Nếu module sports đã có hàm tương đương thì dùng lại. | |
| `admin-exports` | Không sửa. A6 import `createHttpXlsxSink`, `writeSheet`, các `*Cell`, `contentDisposition`, `exportLimiter`, `exportLock`, `takeExportLock`, `EXPORT_TX_OPTIONS`. | ADR-0019 |

### 2.5 A1 `GET /api/admin/analytics/summary` (US-01, US-04)

- **Query:** `from`, `to`, `venueId?`, `sportId?`
- **Xử lý:** đọc tuần tự, mỗi request chỉ giữ 1 kết nối (TQ-8).
  1. `courtIds = courtIdsOf({ venueId, sportId })`. Gặp 404 thì dừng ở đây. `courtIds = []` → mọi số bằng 0, bỏ qua bước 2 và 3.
  2. `prev = previousPeriod(from, to)`. Gọi **một** `dailyRevenue(vnDateRange(prev?.from ?? from, to), courtIds)`. Kỳ trước luôn liền ngay trước `from`, nên chỉ cần quét một khoảng rồi chia các dòng ngày vào kỳ này / kỳ trước bằng so chuỗi. Tổng của A1 vì vậy là **cùng** dữ liệu với A2.
  3. `cancelStats(scan, courtIds)`: một câu đếm theo `CASE`, trả `cancelled_customer`, `cancelled_admin`, `revenue_count` cho từng kỳ. Điều kiện: `status IN (CANCELLED, CONFIRMED, CHECKED_IN)` và `start_at` trong kỳ (BR-03).
  4. Không lọc môn thì tính thêm chi phí:
     - đọc `venue_expenses` của các tháng giao với kỳ này hoặc kỳ trước: `GROUP BY venue_id, month, category`, `SUM(amount)`;
     - đọc `venue_expense_free_months`;
     - chạy `venueMonthsWithRevenue(range kỳ này)`: `SELECT DISTINCT c.venue_id, DATE_FORMAT(b.start_at + INTERVAL 7 HOUR, '%Y-%m')`, cùng điều kiện doanh thu;
     - tính `allocatedCost`, `apportionByCategory`, `missingCostNotices`.
- **200:**

```jsonc
{ "data": {
  "from": "2026-11-01", "to": "2026-11-30", "days": 30, "includesFuture": false,
  "previous": { "from": "2026-10-01", "to": "2026-10-31" },            // null nếu không có kỳ trước
  "revenue":   { "value": "12450000", "previous": "11100000", "direction": "up", "changePercent": 12 },
  "bookings":  { "value": 86, "previous": 80, "direction": "up", "changePercent": 8 },
  "soldMinutes": { "value": 7290, "previous": 6900, "direction": "up", "changePercent": 6 },
  "averageOrder": { "value": "144767", "previous": "138750", "direction": "up", "changePercent": 4 },   // value null khi 0 đơn
  "cancellation": { "cancelled": 4, "base": 90, "byCustomer": 3, "byAdmin": 1, "rate": 4, "previousRate": 6, "diffPoints": -2 },
  "cost": {                                                              // null khi có sportId (BR-12)
    "value": "30000000", "previous": "31000000", "direction": "down", "changePercent": -3,
    "byCategory": [{ "category": "RENT", "amount": "15000000" }, …],     // giảm dần, bỏ danh mục 0
    "notices": [{ "venueId": 4, "venueName": "Cụm B", "month": "2026-11", "level": "warning" }]
  },
  "profit": { "value": "-17550000", "previous": "…", "diff": "2000000" }, // null khi sportId
  "margin": { "rate": -141, "previousRate": -150, "diffPoints": 9 }       // rate null khi doanh thu 0
}, "meta": { "serverTime": "…" } }
```

  Tiền trả dạng chuỗi số nguyên, có thể có dấu `-`. Số đơn và số phút là `number`.
- **Lỗi:** 400 `BAD_REQUEST` · 401 · 403 `FORBIDDEN` · 404 `VENUE_NOT_FOUND` / `SPORT_NOT_FOUND`

### 2.6 A2 `GET /api/admin/analytics/timeseries` (AC-02.1, BR-08)

- **Query:** `from`, `to`, `group?`, `venueId?`, `sportId?`, `compare=0|1` (mặc định 1)
- **Xử lý:** câu `dailyRevenue` giống A1. Hàm `buckets()` cộng các dòng ngày vào từng điểm. Chi phí từng điểm lấy từ `costByBucket` (chỉ đọc chi phí của chính kỳ này; chi phí kỳ trước không hiện trên biểu đồ nên A2 không đọc). Lợi nhuận của điểm = doanh thu − chi phí. Khi `compare=1` và có kỳ trước, điểm thứ `i` của kỳ trước gắn vào điểm thứ `i` của kỳ này; thừa thì bỏ, thiếu thì `null` (TQ-2).
- **200:** `{ data: { group, previous: {from,to}|null, points: [{ key, from, to, partial, count, minutes, revenue, cost|null, profit|null, previousRevenue|null }], totals: { count, minutes, revenue, cost|null, profit|null } } }`. Mọi điểm đều có mặt, điểm không có đơn ghi 0. `totals` phải bằng A1 (có test).

### 2.7 A3 `GET /api/admin/analytics/breakdown` (AC-02.2)

- **Xử lý:**
  - `revenueByCourt(range, courtIds)` trả số dòng bằng số sân con, gom theo `court_id`.
  - Một câu `court.findMany({ where: { id: { in } }, select: id, name, isActive, venue{id,name,isActive}, sport{id,name} })`.
  - `rollUpCourts` cộng lên cụm và môn.
- **200:** `{ data: { total, venues: [{ id, name, isActive, amount, count, percent }], sports: [...], courts: [{ id, name, venueName, amount, count, percent }], otherCourts: { amount, count, percent, courtCount } | null } }`. Chỉ trả cụm / môn / sân con có doanh thu > 0. Có test: Σ của mỗi danh sách = `total` = doanh thu của A1.

### 2.8 A4 `GET /api/admin/analytics/occupancy` (AC-02.3, BR-07)

- **Xử lý:**
  1. Kiểm cụm / môn có tồn tại (404).
  2. Đọc cụm đang hoạt động và sân con đang hoạt động (theo môn nếu có), giống phần đầu của `computeOccupancy`. Có `axis = hourAxis(venues)`.
  3. `bookedMinutesByWeekdayHour(vnDateRange(from,to), axis, activeCourtIds)` trả tối đa 7 × 24 dòng.
  4. **Thẻ tỷ lệ của kỳ:** cộng phút đã đặt của các thứ theo từng khung giờ. Kết quả bằng đúng `bookedMinutesByHour` vì dùng cùng `spans`. Sau đó gọi `buildOccupancy(axis, capacityByHour(venues, days), booked)`, tức đúng công thức và đúng phép kẹp của dashboard.
  5. **Ô bảng nhiệt (thứ `d`, giờ `h`):** `buildOccupancy` cho riêng một thứ, với `capacityByHour(venues, weekdayCounts[d])`. Ô có `rate: null` hiện "Đóng cửa"; hàng có `dayCount = 0` hiện "Không có ngày trong kỳ" (QB-2).
  6. **Kỳ trước:** `computeOccupancy({ from: prev.from, to: prev.to, venueId, sportId }).total.rate`.
- **200:** `{ data: { hasActiveCourts, activeCourtCount, rate, previousRate, diffPoints, hours: [6,…,22], days: [{ dayOfWeek: 1, dayCount: 5, cells: [{ hour, bookedMinutes, capacityMinutes, rate|null }] }, … dayOfWeek 0 cuối] } }`. Thứ tự hàng: Thứ Hai … Chủ Nhật. Không có sân con phù hợp → `hasActiveCourts: false`, `days: []` (AC-03.4).

### 2.9 A5 `GET /api/admin/analytics/customers` (AC-02.4, BR-09) `[Q14]`

Một câu duy nhất. `bucketSql(group)` là fragment tĩnh, không có giá trị người dùng nào nằm trong SQL thô:

```sql
WITH inrange AS (                       -- (khách, ngày VN) có đơn tính doanh thu trong kỳ
  SELECT DISTINCT b.user_id, DATE(b.start_at + INTERVAL 7 HOUR) AS d
  FROM bookings b
  WHERE b.start_at >= :gte AND b.start_at < :lt AND b.status IN (:REVENUE) ${courtFilter}
),
firsts AS (                             -- đơn tính doanh thu đầu tiên của khách (cùng bộ lọc)
  SELECT b.user_id, DATE(MIN(b.start_at) + INTERVAL 7 HOUR) AS first_d
  FROM bookings b
  WHERE b.user_id IN (SELECT user_id FROM inrange) AND b.status IN (:REVENUE) ${courtFilter}
  GROUP BY b.user_id
),
pts AS (
  SELECT i.user_id, GREATEST(${bucketSql}, :fromDate) AS point_start   -- ngày đầu của điểm (đã cắt theo kỳ)
  FROM inrange i GROUP BY i.user_id, point_start
)
SELECT DATE_FORMAT(p.point_start, '%Y-%m-%d') AS point_start,
       SUM(f.first_d >= p.point_start) AS new_customers,
       SUM(f.first_d <  p.point_start) AS returning_customers
FROM pts p JOIN firsts f ON f.user_id = p.user_id
GROUP BY p.point_start
```

- `bucketSql` theo độ chia:
  - `day` → `i.d`
  - `week` → `DATE_SUB(i.d, INTERVAL WEEKDAY(i.d) DAY)` (Thứ Hai, vì `WEEKDAY` cho Thứ Hai = 0)
  - `month` → `DATE_FORMAT(i.d, '%Y-%m-01')`
- Tổng cả kỳ dùng một câu con cùng `inrange` / `firsts`: `COUNT(*)` chia theo `first_d >= :fromDate`.
- Node ghép kết quả theo `key` của `buckets()`; điểm không có dòng nào ghi 0.
- Test parity: điểm bắt đầu trong SQL phải bằng `buckets()[i].from` với mọi `group`.
- **200:** `{ data: { group, points: [{ key, from, to, partial, newCustomers, returningCustomers }], totals: { newCustomers, returningCustomers } } }`. `group` là độ chia đã dùng (`day` / `week` / `month`; khi request không gửi `group` thì là kết quả `autoGroup`); web dùng `data.group` để đặt nhãn điểm. Không trả tên hay id khách.

### 2.10 A6 `GET /api/admin/analytics/export` (US-06) `[Q8]`

- **Middleware:** `noStore → requireAuth → requireRole(ADMIN) → exportLimiter → exportLock.middleware → validate(exportQuerySchema) → controller`
- **Xử lý (ADR-0019):**
  1. Mọi câu đọc của A1, A2 (theo `group`) và danh sách khoản chi chạy trong **một** `prisma.$transaction(fn, EXPORT_TX_OPTIONS)` REPEATABLE READ. Đây là snapshot, không khoá dòng. Các hàm service nhận tham số `db` (dashboard đã có sẵn kiểu `DbClient`).
  2. Xong bước 1 mới `sink.start()` rồi ghi 4 sheet. Vì thế mọi lỗi 4xx vẫn trả JSON.
- **Nội dung file (`analytics.export.view.ts`, thuần):**

  | Sheet | Nội dung |
  | --- | --- |
  | Thông tin | Kỳ, độ chia, bộ lọc, định nghĩa từng chỉ số, các cụm – tháng chưa nhập chi phí, "Xuất lúc dd/MM/yyyy HH:mm (giờ Việt Nam)" |
  | Chỉ số | Mỗi chỉ số một dòng: kỳ này / kỳ trước / chênh lệch. Thứ tự: Doanh thu, Số đơn, Giờ đã bán, Giá trị trung bình / đơn, **Tỷ lệ lấp đầy (%)**, Tỷ lệ huỷ (%), Chi phí, Lợi nhuận, Biên lợi nhuận (%). Tỷ lệ lấp đầy lấy từ `getOccupancy(…, tx)` (A4) trong CÙNG snapshot nên khớp thẻ trên màn hình; `null` (không có sân con / không có kỳ trước) → ô trống |
  | Theo thời gian | `Kỳ \| Số đơn \| Giờ đã bán \| Doanh thu \| Chi phí \| Lợi nhuận`, kèm dòng "Tổng". Cột Kỳ: độ chia **Ngày** là ô ngày (`dateCell`, định dạng dd/mm/yyyy); Tuần / Tháng là nhãn chữ ("14/12 – 20/12 (một phần)", "12/2026") |
  | Chi phí | `Tháng \| Cụm sân \| Danh mục \| Số tiền \| Ghi chú` của các tháng giao với kỳ |

  - Kiểu ô: tiền dùng `moneyCell`, ngày dùng `dateCell`, chữ dùng `textCell` (`inlineStr`, chống công thức – excel-export BR-05 / BR-06).
  - Lọc theo môn: sheet Chi phí ghi một dòng "Chi phí nhập theo cụm sân nên không tính lợi nhuận theo môn"; các cột Chi phí / Lợi nhuận để trống.
- **Tên file:** `thong-ke_<slug cụm|tat-ca>_<from>_<to>.xlsx`, đặt qua `contentDisposition`.
- **Lỗi:** giống A1, thêm:
  - 429 `TOO_MANY_REQUESTS` / `EXPORT_IN_PROGRESS`
  - 503 `SERVER_BUSY`
- **Tài khoản demo:** xem TQ-3 (đã chốt): file **không** lọc theo khách seed, tức file khớp màn hình. Riêng sheet Chi phí áp quy tắc che của E1 (T-1, bên dưới): `note` của khoản do tài khoản ngoài seed tạo / sửa lần cuối để trống.
- **Khung chạy chung:** `runExport` (`admin-exports/exports.run.ts`) giữ AbortController, hạn cứng, sink, xử lý lỗi theo giai đoạn và log `err.code` của lỗi DB; `admin-exports` và `admin-analytics` chỉ truyền `execute`, `classify`, `log`. Khoá `takeExportLock` vẫn nhả ở controller trong `finally`.

### 2.11 E1–E6 chi phí (US-05)

**E1 `GET /api/admin/expenses?month=2026-12&venueId=`**

- Danh sách cụm hiện ra gồm:
  - cụm đang hoạt động;
  - cụm đã ngừng nhưng có khoản chi hoặc dấu "không có chi phí" trong tháng đó.

  Có `venueId` thì chỉ lấy cụm đó (không có → 404).
- Mỗi cụm có `status`:
  - `ENTERED`: có ≥ 1 khoản;
  - `NO_EXPENSE`: không có khoản nào và đã được đánh dấu;
  - `MISSING`: còn lại.

  Dấu cũ còn sót lại khi đã có khoản thì bị bỏ qua (TQ-5).
- **200:**

```jsonc
{ "data": { "month": "2026-12", "total": "38500000", "venues": [{
    "id": 2, "name": "Sao Mai", "isActive": true, "status": "ENTERED", "total": "21000000",
    "items": [{ "id": 15, "category": "ELECTRICITY", "amount": "4500000", "note": "Hoá đơn EVN", "version": 1,
                "updatedAt": "2026-12-14T03:05:00.000Z", "updatedBy": { "id": 1, "name": "Quản lý" } }] }] },
  "meta": { "serverTime": "…" } }
```

- Cụm sắp A→Z, cụm đang hoạt động đứng trước. Khoản chi sắp theo thứ tự danh mục, rồi `id`.
- **Không** trả email người sửa.
- **Người xem là tài khoản demo** (cùng nhận diện với `demoGuard`: `loadDemoViewer`) (review T-1, BR-16): với khoản do tài khoản **ngoài seed** tạo hoặc sửa lần cuối, `note` trả `""` (giữ nguyên kiểu; `null` vẫn `null`) và `updatedBy.name` trả `"Quản lý"` nếu người sửa không phải tài khoản seed. Người xem không phải demo: không đổi. Cùng quy tắc cho sheet Chi phí của A6.

**E2 `POST /api/admin/expenses`**

- **Body:** `{ month, venueId, category, amount, note? }`
- **Xử lý:** `$transaction`:
  1. Kiểm cụm tồn tại (404 `VENUE_NOT_FOUND`).
  2. `INSERT venue_expenses` với `version = 1`, `created_by_id = updated_by_id = người gọi`.
  3. `DELETE FROM venue_expense_free_months WHERE venue_id = ? AND month = ?` (AC-05.1: thêm khoản đầu tiên thì tự bỏ đánh dấu).
- **201:** `{ data: item }`

**E3 `PUT /api/admin/expenses/:id`**

- **Body:** `{ version, category, amount, note }`
- **Xử lý:** `updateMany({ where: { id, version }, data: { …, updatedById, version: { increment: 1 } } })`.
  - `count = 0` → `findUnique(id)`: không có thì 404 `EXPENSE_NOT_FOUND`, có thì 409 `EXPENSE_CHANGED`.
  - Ghi xong đọc lại trong cùng transaction, giống mẫu `seasonal-themes.service.ts`.
- **200:** `{ data: item }`

**E4 `DELETE /api/admin/expenses/:id?version=3`**

- **Xử lý:** `deleteMany({ where: { id, version } })`, phân nhánh `count = 0` giống E3.
- **204**
- Trong cùng transaction, xoá luôn dòng `venue_expense_free_months` của cùng cụm – tháng (review G1): sau lần đua "đánh dấu" với "thêm khoản", khoản duy nhất bị xoá không để cụm – tháng thành `NO_EXPENSE` và mất cảnh báo; nó trở về `MISSING`.

**E5 `PUT /api/admin/expenses/no-expense`**

- **Body:** `{ month, venueId }`
- **Xử lý:**
  1. Kiểm cụm tồn tại.
  2. Cụm – tháng đã có khoản chi → 409 `EXPENSE_MONTH_HAS_ITEMS`.
  3. Ngược lại `upsert` (idempotent).
- **200:** `{ data: { month, venueId, status: "NO_EXPENSE" } }`

**E6 `DELETE /api/admin/expenses/no-expense?month&venueId`**

- Xoá dấu nếu có (idempotent).
- **204**

Route `/no-expense` khai báo **trước** `/:id`.

**Mã lỗi chi phí:**

| HTTP | `error.code` | Khi nào | Thông báo hiển thị |
| --- | --- | --- | --- |
| 400 | `BAD_REQUEST` | Sai dữ liệu: câu theo từng ô (AC-05.4); gửi `month` / `venueId` khi sửa | Câu theo ô / "Không đổi được tháng hoặc cụm sân của khoản chi, hãy xoá và thêm lại" |
| 401 | `UNAUTHORIZED` / `SESSION_EXPIRED` | Chưa đăng nhập | Chuyển `/login` |
| 403 | `FORBIDDEN` | Không phải ADMIN | "Bạn không có quyền xem trang này" |
| 403 | `DEMO_ACCOUNT_READONLY` | Quản lý demo gọi E2–E6 | "Tài khoản demo không được thực hiện thao tác này" |
| 404 | `VENUE_NOT_FOUND` | Cụm không tồn tại | "Không tìm thấy cụm sân" |
| 404 | `EXPENSE_NOT_FOUND` | Khoản đã bị xoá | "Khoản chi phí không còn tồn tại" (web tải lại danh sách) |
| 409 | `EXPENSE_CHANGED` | `version` lệch | "Khoản chi phí vừa được người khác sửa, vui lòng tải lại" |
| 409 | `EXPENSE_MONTH_HAS_ITEMS` | Đánh dấu "không có chi phí" khi cụm – tháng đã có khoản | "Cụm sân này đã có khoản chi phí trong tháng" |

**Nhật ký thao tác ghi (review T-3):** sau khi E2–E6 thành công, service ghi MỘT dòng pino có cấu trúc `{ event, userId, expenseId, venueId, month }` với `event` là `expense_created`, `expense_updated`, `expense_deleted`, `expense_no_expense_marked`, `expense_no_expense_unmarked` (`expenseId = null` cho E5, E6; `month` dạng `yyyy-MM`). KHÔNG ghi `note` và số tiền. Thao tác lỗi (400, 404, 409) không ghi.

### 2.12 Luồng sửa chi phí (khoá lạc quan)

```mermaid
sequenceDiagram
    participant C as Client (Quản lý)
    participant A as API
    participant D as MySQL
    C->>A: PUT /api/admin/expenses/15 { version: 1, amount: "4800000", ... }
    A->>A: requireAuth, requireRole(ADMIN), demoGuard, validate
    alt Tài khoản demo
        A-->>C: 403 DEMO_ACCOUNT_READONLY
    else Dữ liệu sai
        A-->>C: 400 BAD_REQUEST (câu theo ô)
    else Hợp lệ
        A->>D: BEGIN
        A->>D: UPDATE venue_expenses SET ..., version = version + 1 WHERE id = 15 AND version = 1
        alt 1 dòng bị sửa
            A->>D: SELECT khoản + người sửa; COMMIT
            A-->>C: 200 { data: item (version 2) }
        else 0 dòng
            A->>D: SELECT id FROM venue_expenses WHERE id = 15; ROLLBACK
            alt Không còn
                A-->>C: 404 EXPENSE_NOT_FOUND
            else Còn nhưng version khác
                A-->>C: 409 EXPENSE_CHANGED
            end
        end
    end
```

### 2.13 Lỗi chung của A1–A5

| HTTP | `error.code` | Khi nào | Web |
| --- | --- | --- | --- |
| 400 | `BAD_REQUEST` | Ngày sai, khoảng > 366 ngày, `day` > 92 ngày, `group` / `venueId` / `sportId` sai định dạng | Web chặn trước bằng câu ở AC-01.5. Tham số sai trên URL → bỏ tham số đó, dùng mặc định |
| 401 / 403 | `UNAUTHORIZED` / `FORBIDDEN` | | `useAuthRedirect` / trang "Không có quyền" |
| 404 | `VENUE_NOT_FOUND` / `SPORT_NOT_FOUND` | | Toast một lần "Không tìm thấy cụm sân / môn, đang hiện tất cả" + `replaceState` bỏ tham số |
| 500 / mạng | | | "Không tải được <tên khối>" + "Thử lại" |

### 2.14 Cấu trúc module, số câu SQL

```
api/src/modules/admin-analytics/
  analytics.routes.ts  analytics.controller.ts  analytics.schema.ts
  analytics.periods.ts analytics.cost.ts        analytics.calc.ts      (thuần)
  analytics.sql.ts     (cancelStats, customerBuckets, venueMonthsWithRevenue, expenseTotals)
  analytics.service.ts (A1–A5, nhận db)          analytics.export.ts + analytics.export.view.ts (A6)
api/src/modules/admin-expenses/
  expenses.routes.ts expenses.controller.ts expenses.schema.ts expenses.service.ts expenses.errors.ts
```

Quy tắc SQL giống `dashboard.sql.ts`:

- Chỉ dùng `$queryRaw` dạng tagged template, kết hợp `Prisma.sql`, `Prisma.join`, `Prisma.empty`.
- Không dùng `Prisma.raw`, không dùng `$queryRawUnsafe`. Test quét tĩnh mở rộng sang 2 module mới.
- Không `CONVERT_TZ`, không bọc `DATE()` quanh cột ở mệnh đề `WHERE`.

| API | Số câu (kỳ 366 ngày) |
| --- | --- |
| A1 | ≤ 7: cụm / môn, `dailyRevenue`, `cancelStats`, `expenseTotals`, `free_months`, `venueMonthsWithRevenue`, tên cụm |
| A2 | ≤ 4 |
| A3 | 3 |
| A4 | 4: cụm, bảng nhiệt, cụm kỳ trước, lấp đầy kỳ trước |
| A5 | 2 |

Số câu cố định, không phụ thuộc số đơn.

## 3. Database

### 3.1 Thay đổi

- **Enum `ExpenseCategory`:** `ELECTRICITY` (Điện), `WATER` (Nước), `LABOR` (Nhân công), `RENT` (Thuê mặt bằng), `MAINTENANCE` (Bảo trì – sửa chữa), `SUPPLIES` (Dụng cụ – vật tư), `MARKETING`, `OTHER` (Khác) `[Q4]`. Nhãn tiếng Việt nằm trong `api/src/lib/expenseCategory.ts`; web có bản giống hệt, kiểm bằng test parity.
- **Model `VenueExpense` → bảng `venue_expenses`:**

```prisma
model VenueExpense {
  id          Int             @id @default(autoincrement())
  venueId     Int             @map("venue_id")
  venue       Venue           @relation(fields: [venueId], references: [id])
  month       DateTime        @db.Date            // NGÀY 1 của tháng, ghi bằng toDbDate("yyyy-MM-01") (ADR-0032)
  category    ExpenseCategory
  amount      Decimal         @db.Decimal(12, 0)  // VND, 1..10.000.000.000
  note        String?         @db.VarChar(200)
  version     Int             @default(1)         // khoá lạc quan, +1 mỗi lần sửa
  createdById Int             @map("created_by_id")
  createdBy   User            @relation("ExpenseCreator", fields: [createdById], references: [id])
  updatedById Int             @map("updated_by_id")
  updatedBy   User            @relation("ExpenseEditor", fields: [updatedById], references: [id])
  createdAt   DateTime        @default(now()) @map("created_at") @db.DateTime(3)
  updatedAt   DateTime        @updatedAt @map("updated_at") @db.DateTime(3)

  @@index([venueId, month])   // E1 lọc cụm; đồng thời là index của khoá ngoại venue_id
  @@index([month])            // A1 / A2 quét theo khoảng tháng, mọi cụm
  @@map("venue_expenses")
}

// Cụm – tháng được Quản lý đánh dấu "không có chi phí" (BR-13). Có dòng = đã đánh dấu.
model VenueExpenseFreeMonth {
  venueId    Int      @map("venue_id")
  venue      Venue    @relation(fields: [venueId], references: [id])
  month      DateTime @db.Date
  markedById Int      @map("marked_by_id")
  markedBy   User     @relation("ExpenseFreeMarker", fields: [markedById], references: [id])
  markedAt   DateTime @default(now()) @map("marked_at") @db.DateTime(3)

  @@id([venueId, month])
  @@map("venue_expense_free_months")
}
```

- Thêm quan hệ ngược `expenses`, `expenseFreeMonths` vào `Venue`, và 3 quan hệ có tên vào `User`. Đây chỉ là thay đổi ở Prisma Client; DB không đổi gì trên `venues` / `users`.
- **Vì sao tháng lưu kiểu `DATE`** (ngày 1 của tháng), không dùng `CHAR(7)` hay `INT yyyymm`:
  - so khoảng và sắp xếp tự nhiên;
  - cùng quy ước `toDbDate` / `fromDbDate` với `birth_date` và `recurring_bookings`;
  - Prisma đọc ra `Date` nửa đêm UTC, đổi thành chuỗi bằng `fromDbDate(d).slice(0, 7)`.
- **Ràng buộc thêm tay trong `migration.sql`:** `CHECK (DAY(month) = 1)` và `CHECK (amount > 0)` trên `venue_expenses`, `CHECK (DAY(month) = 1)` trên `venue_expense_free_months`.
  - Cột `month` không có hành động khoá ngoại, nên MySQL cho phép CHECK.
  - Prisma không quản lý CHECK. Sau khi thêm tay, BE chạy `prisma migrate diff`; nếu báo drift thì bỏ CHECK, vì Zod và service vẫn chặn.
- **Khoá:** không transaction đặt sân / huỷ / check-in nào đụng tới 2 bảng mới. INSERT khoản chi chỉ xin khoá S rất ngắn trên dòng `venues` / `users` (để kiểm khoá ngoại); đặt sân khoá `courts` / `users` theo ADR-0009 / ADR-0010 và không chờ khoá S này. Bất biến ADR-0012 không bị vi phạm: index `(venue_id, month)` không chứa cột nào thay đổi khi sửa khoản chi, vì `month` / `venue_id` không sửa được (TQ-5).
- **Không thêm index trên `bookings`:**
  - Doanh thu dùng `bookings(start_at)` hoặc `(court_id, start_at, end_at, status)`.
  - Khách mới / quay lại dùng `bookings(user_id, start_at)` cho `MIN(start_at)` theo khách.
- **Migration:** `admin_analytics_expenses`. Chạy `npx prisma migrate dev --name admin_analytics_expenses` rồi `npx prisma generate`. Migration chỉ có `CREATE TABLE` cùng khoá ngoại, index và CHECK.

### 3.2 ERD

```mermaid
erDiagram
    venues ||--o{ courts : "có"
    sports ||--o{ courts : "môn"
    courts ||--o{ bookings : "được đặt"
    users ||--o{ bookings : "đặt"
    venues ||--o{ venue_expenses : "chi phí tháng"
    venues ||--o{ venue_expense_free_months : "tháng không có chi phí"
    users ||--o{ venue_expenses : "tạo / sửa"
    users ||--o{ venue_expense_free_months : "đánh dấu"
    venues {
        int id PK
        varchar name
        varchar slug
        char open_time
        char close_time
        boolean is_active
    }
    sports {
        int id PK
        varchar name
        boolean is_active
    }
    courts {
        int id PK
        int venue_id FK
        int sport_id FK
        varchar name
        boolean is_active
    }
    bookings {
        int id PK
        int user_id FK
        int court_id FK
        datetime start_at "UTC"
        datetime end_at "UTC"
        decimal total_price "DECIMAL(12,0)"
        enum status
        enum cancelled_by
    }
    users {
        int id PK
        varchar name
        enum role
    }
    venue_expenses {
        int id PK
        int venue_id FK
        date month "ngay 1 cua thang"
        enum category
        decimal amount "DECIMAL(12,0) VND"
        varchar note "toi da 200"
        int version "khoa lac quan"
        int created_by_id FK
        int updated_by_id FK
        datetime created_at "UTC"
        datetime updated_at "UTC"
    }
    venue_expense_free_months {
        int venue_id PK, FK
        date month PK "ngay 1 cua thang"
        int marked_by_id FK
        datetime marked_at "UTC"
    }
```

### 3.3 Seed `[Q10]` (`api/prisma/seedExpenses.ts` + `seedExpenses.test.ts`)

- Hàm thuần `planVenueExpenses({ now, venues })` sinh khoản chi cho **mọi cụm seed** ở **tháng trước và tháng này** (giờ VN).
  - Danh mục dùng: Thuê mặt bằng, Nhân công, Điện, Nước, Bảo trì – sửa chữa; thỉnh thoảng thêm Dụng cụ – vật tư.
  - Số tiền là số tròn nghìn, theo quy mô cụm (số sân con), để cụm lớn có lãi, còn **một cụm nhỏ lỗ nhẹ** (demo được nhãn "Lỗ").
  - Thêm 1 khoản điện tách 2 hoá đơn, để demo việc một danh mục có nhiều khoản.
- Người tạo / người sửa là Quản lý seed. Chạy lại được nhiều lần: xoá khoản chi và dấu "không có chi phí" của các cụm seed trong 2 tháng đó, rồi `createMany` lại.
- Không seed tháng nào bị thiếu chi phí, để demo không hiện cảnh báo đỏ ngay khi mở.
- Gọi trong `seed.ts` sau `seedDashboardBookings`.
- **Test thuần:** đủ 2 tháng × mọi cụm; mọi `amount` > 0 và là số nguyên; `month` là ngày 1; có ít nhất một cụm có tổng chi > doanh thu dự kiến.

## 4. Frontend

| Màn hình | Đường dẫn | Server / Client | API dùng | Ghi chú |
| --- | --- | --- | --- | --- |
| Thống kê | `/admin/analytics?from&to&group&venueId&sportId&compare` | `page.tsx` là Server (`requireArea("/admin")`, `metadata.title = "Thống kê"`), bọc `<Suspense>` quanh `AnalyticsPage` (Client) | A1–A6, danh sách cụm, môn | `noindex` đã có ở layout `/admin`. Mỗi khối có 4 trạng thái riêng. **Không cần Figma** |
| Chi phí | `/admin/analytics/expenses?month&venueId` | Server + `ExpensesPage` (Client) | E1–E6, danh sách cụm | Như trên |

- **Menu:** thêm `{ href: "/admin/analytics", label: "Thống kê" }` vào `ADMIN_NAV` ngay sau "Tổng quan". `isNavItemActive` đã khớp cả trang con, nên `/admin/analytics/expenses` vẫn sáng mục "Thống kê". Khối "Truy cập nhanh" của `/admin` lấy từ `ADMIN_NAV` nên sẽ tự có thêm link này (TQ-7). **Ghi chú hiện thực:** khối này trước đó đã đổi thành "Lối tắt" với 3 hành động cố định, không còn lấy từ `ADMIN_NAV`, nên link không tự xuất hiện; `/admin` giữ nguyên, chờ chủ dự án xác nhận khi nghiệm thu.
- **`app/admin/analytics/layout.tsx`:** thanh tab `<nav aria-label="Thống kê và chi phí">` gồm 2 `Link` "Thống kê" / "Chi phí", tab đang mở có `aria-current="page"` và `min-h-11`. Mỗi trang có một `h1` riêng: "Thống kê" và "Chi phí".

### 4.1 Thư viện biểu đồ: tự vẽ, không thêm thư viện (ADR-0033, TQ-1)

`web/` hiện **không có** thư viện biểu đồ nào. `/admin` tự vẽ bằng `div` (`occupancy-chart.tsx`) và SVG (`sparkline.tsx`). Trang thống kê cần 5 dạng biểu đồ; tất cả đặt trong `web/src/components/charts/` để các trang sau dùng lại:

| Component | Dạng | Kỹ thuật |
| --- | --- | --- |
| `scale.ts` (thuần) | `linearScale(domain, range)`, `niceTicks(min, max, count)`, miền giá trị luôn chứa 0 (lợi nhuận âm) | Có test |
| `ChartFrame` | `<figure>` + `<figcaption>`, chú giải bằng chữ, nút "Xem dạng bảng" (`aria-expanded`) mở `<table>` (có `<caption>`, `<th scope>`), cùng 4 trạng thái: skeleton / lỗi + "Thử lại" / rỗng / có dữ liệu | Dùng lại kiểu `BlockError` / `BlockEmpty` của admin-dashboard (chuyển hai component này sang `components/charts/` và re-export ở chỗ cũ để không đổi hành vi) |
| `TimeSeriesChart` | Hai cột Doanh thu / Chi phí cạnh nhau, đường Lợi nhuận, đường nét đứt Doanh thu kỳ trước, có đường 0 khi có số âm | SVG theo `viewBox`, mỗi điểm rộng tối thiểu 44 px. Quá 14 điểm trên màn hẹp thì cuộn ngang **bên trong** khung (`overflow-x-auto`, có `tabIndex=0` và `aria-label`). Mỗi điểm là một `<g tabIndex=0>` có `aria-label` đủ câu AC-02.6; tooltip hiện khi hover hoặc focus |
| `BarList` | Thanh ngang kèm tiền và % (theo cụm / môn / sân, chi phí theo danh mục) | `div` + Tailwind, chữ là văn bản thật, thanh màu có `aria-hidden` |
| `Heatmap` | Lưới 7 × khung giờ, chữ % trong ô, màu theo 5 bậc | CSS grid. Ô "Đóng cửa" và hàng "Không có ngày trong kỳ" (`dayCount = 0`, QB-2) chỉ có chữ, không tô. Dưới `md` chuyển thành ô chọn "Thứ" + `BarList` theo khung giờ (AC-02.7) |
| `StackedBars` | Khách mới / quay lại theo điểm | SVG giống `TimeSeriesChart` (dùng chung `scale.ts`), mỗi cột có số chữ |

Màu lấy từ token `--chart-1..5` của theme, không mã màu cứng. Chi phí và lợi nhuận âm luôn có thêm dấu "−" và chữ "Lỗ" (AC-02.6).

### 4.2 Trang Thống kê (`web/src/features/admin-analytics/`)

| Khối | Nội dung | Rỗng | Lỗi |
| --- | --- | --- | --- |
| Thanh công cụ (`analytics-toolbar.tsx`) | Ô "Kỳ" (8 lựa chọn, AC-01.2), 2 ô ngày khi chọn Tuỳ chọn, nhóm nút "Xem theo" Ngày / Tuần / Tháng (nút "Ngày" bị khoá kèm gợi ý khi khoảng > 92 ngày), ô "Cụm sân", ô "Môn", công tắc "So với kỳ trước", "Cập nhật lúc HH:mm", nút "Làm mới" (`aria-label="Làm mới số liệu"`), nút "Xuất Excel" | – | Danh sách cụm / môn lỗi → chỉ còn mục "Tất cả" |
| Thẻ chỉ số (`kpi-cards.tsx`) | 9 thẻ: dòng so sánh (`compareText` của dashboard với tiền / số; "▼ 3 điểm %" với tỷ lệ; "▲ 2.000.000 ₫" với lợi nhuận), ghi chú dưới thẻ (AC-01.4, BR-03, BR-07, BR-10). Thẻ lấp đầy lấy từ A4 | `0 ₫`, "—" (AC-01.6) | "Không tải được chỉ số" (thẻ lấp đầy có lỗi riêng) |
| Cảnh báo chi phí (`cost-notices.tsx`) | `warning`: icon + chữ đỏ + link "Nhập chi phí" tới `/admin/analytics/expenses?month=&venueId=`. `info`: nhãn trung tính | – | Theo A1 |
| Doanh thu, chi phí, lợi nhuận theo thời gian | `TimeSeriesChart` từ A2 | Đủ trục, giá trị 0, kèm "Chưa có đơn nào trong kỳ này" | "Không tải được biểu đồ theo thời gian" |
| Theo cụm / môn / sân con | 3 `BarList` từ A3. Có lọc cụm thì ẩn "Theo cụm", có lọc môn thì ẩn "Theo môn" (TQ-10) | "Chưa có doanh thu trong kỳ này" | Lỗi riêng từng biểu đồ (dùng chung một query, nút "Thử lại" gọi `refetch`) |
| Lấp đầy thứ × giờ | `Heatmap` từ A4 | `hasActiveCourts: false` → "Không có sân con phù hợp bộ lọc" | "Không tải được tỷ lệ lấp đầy" |
| Khách mới / quay lại | `StackedBars` từ A5 + dòng tổng "Khách mới 12 · Khách quay lại 30" | 0 | "Không tải được số khách" |
| Chi phí theo danh mục | `BarList` từ `summary.cost.byCategory`. Có lọc môn thì thay bằng ghi chú BR-12 | "Chưa nhập chi phí trong kỳ này" | Theo A1 |
| Toàn trang | Danh sách cụm tải xong mà `total = 0` → "Chưa có cụm sân" + link "Thêm cụm sân" | | |

- **Bố cục 375 px:**
  - Thanh công cụ thu thành nút "Bộ lọc" mở `Sheet`. Kỳ và Xem theo luôn hiện.
  - Thẻ chỉ số xếp lưới 2 cột; biểu đồ rộng 100%; trang không cuộn ngang.
- **Bố cục ≥ 1024 px:**
  - Thẻ chỉ số xếp lưới 3 cột (hoặc 5 cột ở `xl`).
  - Biểu đồ thời gian rộng hết hàng.
  - Hàng tiếp theo chia 2 cột: (Theo cụm | Theo môn), (Theo sân con | Chi phí theo danh mục).
  - Bảng nhiệt rộng hết hàng, sau đó là khách mới / quay lại.

### 4.3 URL, dữ liệu, query keys

- **URL là nguồn trạng thái** (`search-params.ts`, đọc mềm như admin-dashboard):
  - `from` / `to` phải đúng dạng, nằm trong 2000–2099, `to ≥ from`, khoảng ≤ 366 ngày; nếu sai thì bỏ **cả hai**.
  - `group` sai hoặc không được phép → bỏ, dùng `autoGroup`.
  - `venueId` / `sportId` phải là chuỗi chữ số.
  - `compare` chỉ nhận `"0"`.
  - Có tham số sai → `replaceState` bỏ tham số đó. Người dùng đổi bộ lọc → `pushState`.
  - Mặc định (30 ngày gần nhất, `group` theo `autoGroup`) **vẫn được ghi** lên URL như AC-01.1.
- **Kỳ nhanh (`periods.ts`):** tính từ `todayVn`, lấy từ `meta.serverTime` của query gần nhất, không có thì dùng đồng hồ máy theo giờ VN. Ô "Kỳ" hiện tên kỳ nhanh khi `from` / `to` khớp đúng, không khớp thì hiện "Tuỳ chọn". Test parity với `analytics.periods.ts` của API (`previousPeriod`, `autoGroup`, `buckets`).
- **Query (`api.ts`):** khoá gốc là `["admin-analytics"]`; thêm khoá này vào danh sách bị xoá khi `startSession` đổi tài khoản, cạnh `["admin-dashboard"]`.

  | Khối | Query key |
  | --- | --- |
  | A1 | `["admin-analytics","summary",{from,to,venueId,sportId}]` |
  | A2 | `["admin-analytics","timeseries",{from,to,group,venueId,sportId,compare}]` |
  | A3 | `["admin-analytics","breakdown",{from,to,venueId,sportId}]` |
  | A4 | `["admin-analytics","occupancy",{from,to,venueId,sportId}]` |
  | A5 | `["admin-analytics","customers",{from,to,group,venueId,sportId}]` |
  | Chi phí | `["admin-expenses",{month,venueId}]` |

  - `staleTime: 0`, `cache: "no-store"`, không đặt `refetchInterval`.
  - `placeholderData: keepPreviousData`: dữ liệu cũ mờ đi kèm `aria-busy`, không nháy skeleton.
  - "Làm mới" gọi `refetchQueries({ queryKey: ["admin-analytics"] })`.
  - Mutation chi phí xong thì `invalidateQueries` cả `["admin-expenses"]` lẫn `["admin-analytics"]`.
- **Lỗi:** 401 → `useAuthRedirect` (giữ query); 403 → `router.refresh()`; 404 cụm / môn → toast + bỏ tham số (mục 2.13).
- **Định dạng:** chỉ dùng `web/src/lib/format.ts`. Thêm vào đó:
  - `formatSignedVnd("-3800000")` → `"−3.800.000 ₫"` (dấu U+2212). Phải sửa `INTEGER_STRING` để nhận dấu âm, dùng BigInt.
  - `formatMonthKey("2026-12")` → `"12/2026"`.
  - `formatSoldHours(7290)` → `"121,5 giờ"`.
  - `formatPoints(-3)` → `"−3 điểm %"`.

  Chữ so sánh và nhãn điểm ("14/12 – 20/12 (một phần)") nằm trong `features/admin-analytics/format.ts`.
- **Xuất Excel:** dùng lại `features/excel-export` (`useExcelExport`, `ExportButton`, `downloadXlsx`, bảng lỗi), URL là `/api/admin/analytics/export?` + tham số đang xem. Mỗi bảng lỗi chỉ thêm câu riêng nếu có.

### 4.4 Trang Chi phí (`web/src/features/admin-expenses/`)

- **Đầu trang:**
  - `h1` "Chi phí".
  - Ô "Tháng" (`Select` `MM/yyyy`, từ 01/2000 tới tháng hiện tại + 1) kèm 2 nút "Tháng trước" / "Tháng sau" (`aria-label`, khoá ở hai đầu).
  - Ô "Cụm sân".
  - Nút "Thêm chi phí".
  - Tổng tháng.
- **Danh sách:**
  - Mỗi cụm là một `section` có tiêu đề gồm tên cụm, tổng cụm và nhãn trạng thái.
  - Từ `md` trở lên: bảng `Danh mục | Số tiền | Ghi chú | Sửa lần cuối | (Sửa, Xoá)`.
  - Trên 375 px: mỗi khoản là một thẻ; nút "Sửa" / "Xoá" chỉ có icon nên có `aria-label="Sửa khoản Điện 4.500.000 ₫"`, `min-h-11`.
  - Cụm `MISSING`: dòng "Chưa nhập chi phí" + nút "Đánh dấu tháng này không có chi phí".
  - Cụm `NO_EXPENSE`: nhãn "Không có chi phí" + nút "Bỏ đánh dấu".
- **Form (`expense-form-dialog.tsx`):**
  - shadcn `Dialog`; dưới `md` mở toàn màn hình.
  - RHF + Zod, schema dùng chung câu lỗi với API (test parity).
  - Các ô: Tháng, Cụm sân (khoá khi sửa), Danh mục, Số tiền, Ghi chú (có bộ đếm "n/200").
  - Component `MoneyField` mới (`components/form/money-field.tsx`): hiện ngăn nghìn kiểu Việt Nam khi gõ, giữ giá trị là chuỗi chữ số và gửi chuỗi đó lên API; có `inputMode="numeric"` và `label`.
  - Danh mục "Khác" mà chưa có ghi chú → báo lỗi ở ô Ghi chú.
- **Xoá:** `AlertDialog` "Xoá khoản Điện 4.800.000 ₫ của Cụm A tháng 12/2026?". Đóng hộp xong thì focus quay về nút vừa bấm.
- **Lỗi mutation:**
  - 409 / 404 → toast theo mã lỗi rồi `invalidateQueries`.
  - 403 demo → toast "Tài khoản demo không được thực hiện thao tác này".
  - 400 → đặt lỗi vào từng ô qua `form-errors.ts`.
- **4 trạng thái:**
  - đang tải → skeleton 3 cụm;
  - lỗi → "Không tải được danh sách chi phí" + "Thử lại";
  - rỗng (không cụm nào có khoản) → "Tháng 12/2026 chưa có khoản chi phí nào" + nút "Thêm chi phí";
  - có dữ liệu.

## 5. Rủi ro và cách xử lý

| Rủi ro | Cách xử lý |
| --- | --- |
| **Số trên trang lệch với `/admin` hoặc file Excel** | Chỉ gọi các hàm SQL đã có của dashboard (`dailyRevenue`, `spans`, `buildOccupancy`, `comparePeriods`). Có test int so A1 với `getRevenue` (tháng này, cùng cụm) và so A1 với Σ A2 với Σ A3. A6 tính số bằng chính service của A1 / A2. |
| **Múi giờ** (DB lưu UTC, kỳ tính theo ngày VN) | Ranh giới kỳ dùng `vnDateRange`. Ngày VN trong SQL là `start_at + INTERVAL 7 HOUR` (VN không đổi giờ mùa hè, cùng giả định với dashboard). Đơn không qua nửa đêm (ADR-0004). Tuần trong SQL (`WEEKDAY`) và trong Node (`weekStartOf`) được kiểm khớp bằng test parity. Test có đơn lúc 23:30 VN ngày cuối kỳ và 00:00 VN ngày đầu kỳ. |
| **Tiền** | `Decimal(12,0)`. Tổng đọc bằng `rawDecimal`, trả JSON dạng chuỗi. Phân bổ dùng `divToInt`, phần dư dồn vào ngày cuối tháng, chia theo danh mục bằng phần dư lớn nhất, nên Σ luôn đúng tới từng đồng. Web định dạng bằng BigInt. Test có tổng > `Number.MAX_SAFE_INTEGER` (12 cụm × 10 tỷ). |
| **Hiệu năng BR-18** (366 ngày, 10.000 đơn, ≤ 1,5 giây) | Gom trong SQL tới mức ngày (≤ 366 dòng); không tải từng đơn về Node. Câu nặng nhất là bảng nhiệt (giống câu lấp đầy 30 ngày của dashboard, đo được 209 ms với 10.000 đơn), dự kiến 300–500 ms. Có test `analytics.perf.int.test.ts` đo theo cách của dashboard BR-13. Nếu A4 vượt ngưỡng: thu khoảng quét theo `activeCourtIds`, hoặc gom theo ngày trước rồi mới nối với `hours`. |
| **Pool 10 kết nối bị chiếm** (mở trang gọi 5 API song song) | Trong mỗi request các câu chạy **tuần tự**, nên một lần mở trang chiếm tối đa 5 kết nối trong vài trăm ms. Đặt sân vẫn còn ít nhất 5 kết nối. A6 vẫn có trần 2 file (ADR-0019) (TQ-8). |
| **Phân quyền** | `requireRole(ADMIN)` ở `router.use` trước `validate`. Route ghi có `demoGuard`. Có test authz đủ 12 route × (khách, chưa đăng nhập, nhân viên, Quản lý demo). Response không có email / SĐT khách; A5 chỉ trả số đếm. |
| **Hai Quản lý sửa cùng một khoản chi** | `version` + `updateMany … WHERE version = ?` → 409 `EXPENSE_CHANGED`; phân biệt 404 bằng một câu đọc lại. Có test song song (`Promise.all`) 2 lệnh PUT cùng `version` → một 200, một 409. |
| **Đánh dấu "không có chi phí" chạy đua với "Thêm khoản"** | Không khoá. Nếu cả hai cùng lọt, kết quả là có khoản và còn dấu cũ. Mọi chỗ đọc đều coi "có khoản" là `ENTERED` và bỏ qua dấu, nên không sai số (BR-13 cũng coi cả hai trường hợp là "đã nhập"). Lần thêm khoản sau sẽ xoá dấu. |
| **SQL injection** | Chỉ dùng tagged template. Fragment `bucketSql` chọn từ 3 hằng theo enum đã qua Zod. Test quét tĩnh. |
| **Formula injection trong Excel** (ghi chú do người dùng nhập) | Dùng `textCell` (`inlineStr`). Có test với ghi chú `=HYPERLINK(...)`. |
| **Hai giới hạn lượt xuất Excel bị cộng chung** | Có chủ đích (TQ-4). Câu lỗi 429 giữ nguyên. |

## 6. Kế hoạch test (tóm tắt, QA viết chi tiết ở test-cases.md)

- **Thuần (Vitest):**
  - `analytics.periods`: `buckets` (5 điểm của AC-02.1, tuần vắt qua năm, tháng 2 năm nhuận, đúng 366 ngày); `previousPeriod` (trọn tháng 28/29/30/31 ngày, năm nhuận, 30 ngày gần nhất, trước năm 2000 → `null`).
  - `analytics.cost`: AC-04.1 (31.000.000 ₫ tháng 12, kỳ 14–20/12 = 7.000.000 ₫), AC-04.2, ví dụ của BR-10 (322.580 / 322.600), phần dư lớn nhất.
  - `analytics.calc`: −119%, 42%, giá trị trung bình 144.767.
  - `missingCostNotices`.
- **Int (Supertest + MySQL):** mỗi API kiểm số theo AC-01.3, AC-02.x, AC-03.x, AC-04.x, AC-05.x. Thêm các kiểm parity với dashboard, 409 song song, demo 403, test hiệu năng, test quét tĩnh.
- **Web (Vitest + Testing Library):** `scale`, 5 component biểu đồ (có `axe`), `search-params`, parity của `periods`, `format`, thẻ chỉ số, form chi phí (câu lỗi parity), `MoneyField`.
- **E2E (Playwright):** đăng nhập Quản lý → thêm khoản chi → trang Thống kê sau "Làm mới" có lợi nhuận đổi. Ở 375 px: `scrollWidth ≤ clientWidth`. Quản lý demo bấm "Thêm" → toast 403.

## 7. Danh sách task

### Backend (14 task)

- [x] **BE-1** Schema và migration.
  - Thêm enum `ExpenseCategory`, model `VenueExpense`, `VenueExpenseFreeMonth`, các quan hệ ngược.
  - Migration `admin_analytics_expenses`, thêm tay CHECK, kiểm `migrate diff` không drift.
  - Tạo `lib/expenseCategory.ts` (nhãn tiếng Việt).
  - *File:* `api/prisma/schema.prisma`, `api/prisma/migrations/*_admin_analytics_expenses/`, `api/src/lib/expenseCategory.ts`.
  - *Test:* `expenses.db.int.test.ts` (CHECK chặn `month` ngày 2 và `amount` 0 nếu giữ CHECK).
- [x] **BE-2** Mở rộng code dùng chung của dashboard theo mục 2.4.
  - *File:* `dashboard.sql.ts`, `dashboard.service.ts`, `lib/errors.ts`.
  - *Test:* toàn bộ test `admin-dashboard` và `admin-exports` cũ phải xanh; thêm `dashboard.weekday.int.test.ts` (Σ theo thứ = `bookedMinutesByHour`), `courtIdsOf` theo môn, `computeOccupancy` theo môn.
- [x] **BE-3** Hàm thuần `analytics.periods.ts`.
  - *Test:* `analytics.periods.test.ts`.
- [x] **BE-4** Hàm thuần `analytics.cost.ts` và `analytics.calc.ts`.
  - *Test:* `analytics.cost.test.ts`, `analytics.calc.test.ts` (đủ các ví dụ ở mục 6).
- [x] **BE-5** `analytics.schema.ts`, router và controller khung, gắn vào `app.ts`.
  - *Test:* `analytics.schema.test.ts` (đủ các câu ở AC-01.5), `analytics.authz.int.test.ts` (401 / 403 trước 400, `no-store`).
- [x] **BE-6** A1 summary, gồm `cancelStats`, `expenseTotals`, `venueMonthsWithRevenue`.
  - *File:* `analytics.sql.ts`, `analytics.service.ts`.
  - *Test:* `analytics.summary.int.test.ts` (AC-01.3, AC-01.6, AC-03.x, AC-04.1–04.5, parity với `getRevenue`).
- [x] **BE-7** A2 timeseries.
  - *Test:* `analytics.timeseries.int.test.ts` (5 điểm tuần một phần, Σ = A1, `compare=0`, đơn 23:30 / 00:00 VN).
- [x] **BE-8** A3 breakdown và A4 occupancy.
  - *Test:* `analytics.breakdown.int.test.ts` (top 10 + Khác, Σ = A1, sắp theo tên tiếng Việt); `analytics.occupancy.int.test.ts` (ô "Đóng cửa", mẫu số theo số ngày cùng thứ, tỷ lệ = dashboard khi cùng kỳ 7 ngày).
- [x] **BE-9** A5 customers.
  - *Test:* `analytics.customers.int.test.ts` (mới / quay lại theo điểm, tổng kỳ đếm mỗi khách một lần, bộ lọc cụm, đơn huỷ không tính, parity điểm bắt đầu tuần / tháng).
- [x] **BE-10** Module `admin-expenses` (E1–E6, `demoGuard`, `version`).
  - *Test:* `expenses.schema.test.ts`, `expenses.authz.int.test.ts`, `expenses.crud.int.test.ts` (AC-05.1–05.6, tự bỏ dấu, 409 `EXPENSE_MONTH_HAS_ITEMS`), `expenses.concurrency.int.test.ts` (2 PUT song song → 200 + 409; PUT sau DELETE → 404).
- [x] **BE-11** A6 export.
  - *File:* `analytics.export.ts`, `analytics.export.view.ts`.
  - *Test:* `analytics.export.view.test.ts` (ô số, ô ngày, ghi chú `=…`), `analytics.export.int.test.ts` (4 sheet, số khớp A1 / A2, tên file, limiter và khoá dùng chung với `/exports/bookings`, 403 khách).
- [x] **BE-12** Seed `seedExpenses.ts`, gọi trong `seed.ts`.
  - *Test:* `seedExpenses.test.ts`.
- [x] **BE-13** Hiệu năng và bảo mật tĩnh.
  - `analytics.perf.int.test.ts`: 10.000 đơn rải 366 ngày, 1 lần khởi động + 5 lần đo, lấy trung vị ≤ 1.500 ms cho từng API A1–A5.
  - Ghi kết quả EXPLAIN vào mục ghi chú hiện thực.
  - Mở rộng test quét tĩnh (`$queryRawUnsafe` / `Prisma.raw`) sang 2 module mới.
- [x] **BE-14** Tài liệu API.
  - Thêm 12 route vào `api/src/docs/openapi.routes.ts`, chạy `npm run openapi` để cập nhật `docs/api/openapi.json`.
  - Postman: thêm thư mục "Quản lý – Thống kê, chi phí" (ví dụ cho từng route, gồm 409 / 403 demo).
  - `docs/api/README.md`: thêm mục "Thư mục Quản lý – Thống kê, chi phí", ghi chú dữ liệu chi phí seed 2 tháng.
  - *Test:* `openapi.test.ts` xanh.


### Ghi chú hiện thực backend (2026-12-14)

- **Migration:** `20261214100000_admin_analytics_expenses` (2 `CREATE TABLE`, khoá ngoại, 3 CHECK viết tay). `prisma migrate diff --from-config-datasource --to-schema` sau khi áp cho DB dev: "empty migration", tức CHECK không gây drift nên giữ cả 3. Áp bằng `prisma migrate deploy` (dev) và `npm run test:db:prepare` (test), không reset.
- **Lệch nhỏ so với thiết kế (không đổi contract response):**
  - `computeOccupancy` không trả thêm `venues` (sẽ lọt vào response `/admin`). Thay vào đó có `loadOccupancyScope` (trả `venues` và `activeCourtIds`, A4 dùng); `computeOccupancy` gọi nó và vẫn trả đúng kiểu cũ, chỉ thêm tham số `sportId` (đã bỏ `computeOccupancyDetail` sau review N11).
  - `sportNotFound()` chuyển vào `lib/errors.ts`; `sport.service.ts` re-export nên chỗ cũ không đổi.
  - A3: tên sân con, cụm, môn lấy bằng **một câu JOIN** (`courtInfos`) thay cho `court.findMany` lồng, vì Prisma tách quan hệ lồng thành 3 câu. Mục `courts` đúng như design (không có `isActive`).
  - A4: kỳ trước dùng `bookedMinutesByHour` trên **cùng** cụm / sân con của kỳ này (cấu hình giờ mở cửa hiện tại, không có lịch sử) thay vì gọi lại `computeOccupancy`, nên A4 còn 4 câu; test so với `computeOccupancy` kỳ trước ra cùng số.
  - A5 trả thêm trường `group` (đã chọn sau `autoGroup`), A2 giữ `group` như design.
  - `metric()`: không có kỳ trước → `previous`, `direction`, `changePercent` đều `null`. `averageOrder` có `previous = null` khi kỳ trước 0 đơn.
  - Số tiền `"abc"` ở form chi phí báo "Số tiền phải là số nguyên (đồng)"; thiếu / rỗng / ≤ 0 báo "Số tiền phải lớn hơn 0".
  - `getTimeseries(query, db)` không nhận `now`.
- **Số câu SQL mỗi request** (không tính xác thực, đo bằng test TC-1214; `findUnique` + `include` của Prisma tính 2 câu): A1 ≤ 7 (8 khi lọc cụm), A2 ≤ 4, A3 = 2, A4 = 4, A5 = 2 (+ câu kiểm cụm khi có `venueId`). Bằng nhau giữa 100 và 10.000 đơn.
- **Hiệu năng BR-18** (`RUN_PERF=1`, MySQL 8.4.13 cài trực tiếp, 10.000 đơn rải 365 ngày, 20 sân, 50 khách, 104 khoản chi; kỳ 15/12/2025 – 14/12/2026; 1 lần khởi động + 5 lần đo, ms): A1 tất cả cụm 168, 147, 178, 205, 190 (trung vị **178**); A1 một cụm **150**; A2 tuần 956, 615, 388, 479, 148 (**479**); A2 tháng **135**; A3 **68**; A4 tất cả cụm 796, 799, 1125, 829, 862 (**829**); A4 một cụm **197**; A5 tuần **143**; A5 tháng **99**. Mọi trung vị ≤ 1.500 ms; A4 là câu nặng nhất (đúng như dự kiến).
- **EXPLAIN** (cùng dữ liệu): các câu doanh thu theo ngày, đếm huỷ (A1, A2) và hai câu của A5 là `ALL` trên `bookings` vì kỳ 366 ngày phủ ≈ 97% bảng (đúng như `RV` của dashboard, MySQL chọn quét bảng rẻ hơn tra index); `venueMonthsWithRevenue` và hai câu lấp đầy của A4 dùng index (`ref` trên `bookings_court_id_start_at_end_at_status_idx`, `range` trên `bookings_start_at_idx`); A3 `index` trên `bookings_court_id_idx`. Không thêm index (BR-18 đạt).
- **Chưa chạy:** các test thuần với `TZ=America/Los_Angeles` / `TZ=Asia/Tokyo` (hàm chỉ dùng `Date.UTC` / `getUTC*` và chuỗi ngày, không đọc múi giờ máy). TC-1157 ở mức API dùng tổng ≈ 1,2 × 10^13 (giới hạn `Decimal(12,0)` nên không đạt `MAX_SAFE_INTEGER` với số đơn hợp lý); phần vượt `MAX_SAFE_INTEGER` được kiểm ở test thuần TC-1123.

### Frontend (10 task)

- [ ] **FE-1** Định dạng và menu.
  - Thêm `formatSignedVnd`, `formatMonthKey`, `formatSoldHours`, `formatPoints` vào `lib/format.ts`; thêm mục "Thống kê" vào `ADMIN_NAV`.
  - *Test:* `format.test.ts` (số âm dùng U+2212, BigInt), `nav-items.test.ts`, cập nhật test `quick-links` nếu có đếm số link.
- [ ] **FE-2** `components/charts/`: `scale.ts`, `ChartFrame`, `BarList`; chuyển `BlockError` / `BlockEmpty` sang đây và re-export ở chỗ cũ.
  - *Test:* `scale.test.ts`, `bar-list.test.tsx` (chữ thật, `aria-hidden` ở thanh, `axe`); test admin-dashboard cũ phải xanh.
- [ ] **FE-3** `TimeSeriesChart`, `StackedBars`, `Heatmap`.
  - *Test:* `time-series-chart.test.tsx` (đường 0 khi âm, điểm focus được và có `aria-label` đủ câu, > 14 điểm thì có vùng cuộn), `heatmap.test.tsx` (ô "Đóng cửa", chế độ 375 px chọn thứ), `stacked-bars.test.tsx`, `axe`.
- [ ] **FE-4** Nền `features/admin-analytics`: `types.ts`, `api.ts` (query keys, `startSession` xoá khoá), `search-params.ts`, `periods.ts`, `format.ts`, `errors.ts`.
  - *Test:* `search-params.test.ts`, `periods.parity.test.ts` (nạp `api/.../analytics.periods.ts`), `format.test.ts`, `api.test.ts`.
- [ ] **FE-5** Route và khung trang: `app/admin/analytics/layout.tsx` (tab), `page.tsx`, `AnalyticsPage`, `AnalyticsToolbar` (kỳ, độ chia, cụm, môn, so sánh, làm mới, URL).
  - *Test:* `analytics-toolbar.test.tsx` (AC-01.2, AC-01.5 khoá nút "Ngày", tự đặt độ chia), `analytics-page.test.tsx` (URL mặc định, tham số sai bị bỏ, 404 cụm → toast, "Chưa có cụm sân").
- [ ] **FE-6** Thẻ chỉ số và cảnh báo chi phí.
  - *Test:* `kpi-cards.test.tsx` (AC-01.3, AC-01.6 "—", AC-04.3 "(Lỗ)", AC-04.4 3 kiểu so sánh, lọc môn ẩn chi phí), `cost-notices.test.tsx` (`warning` / `info`, link đúng).
- [ ] **FE-7** Các khối biểu đồ: thời gian, cụm / môn / sân, bảng nhiệt, khách, chi phí theo danh mục, đều có 4 trạng thái và "Xem dạng bảng".
  - *Test:* một test cho mỗi khối (skeleton, lỗi + thử lại chỉ khối đó, rỗng, có dữ liệu).
- [ ] **FE-8** Trang Chi phí: `app/admin/analytics/expenses/page.tsx`, `ExpensesPage`, `MonthPicker`, `ExpenseFormDialog`, `DeleteExpenseDialog`, nút đánh dấu, `components/form/money-field.tsx`, `lib/validation/expenses.ts`.
  - *Test:* `expenses-page.test.tsx` (AC-05.1–05.7), `expense-form-dialog.test.tsx` (câu lỗi parity với API, "Khác" cần ghi chú), `money-field.test.tsx`, xử lý 409 / 404 / 403.
- [ ] **FE-9** Nút "Xuất Excel" dùng lại `features/excel-export`.
  - *Test:* `analytics-export.test.tsx` (URL đúng tham số, trạng thái nút).
- [ ] **FE-10** E2E `web/e2e/admin-analytics.spec.ts`.
  - Luồng nhập chi phí → lợi nhuận đổi; 375 px không cuộn ngang; demo bị 403; `axe` trên 2 trang.
  - Cuối cùng chạy `npm run lint`, `typecheck`, `test`, `build`, `size` (ghi chunk `/admin/analytics`).

## 8. Câu hỏi kỹ thuật cho chủ dự án (TQ)

Chốt 2026-12-14: chủ dự án đồng ý mọi đề xuất (TQ-1..TQ-10).

| Mã | Câu hỏi | Đề xuất | Phương án khác |
| --- | --- | --- | --- |
| TQ-1 | Dùng thư viện biểu đồ nào? | **Tự vẽ SVG / `div`**, gom vào `components/charts/` (ADR-0033). Tốn 0 KB phụ thuộc, tự quản a11y (chữ thật, phím Tab, bảng thay thế), cùng cách với `/admin`, dễ giải thích khi phỏng vấn. Chi phí: thêm khoảng 600–800 dòng TSX + test. | Recharts 3: thêm khoảng 100 KB gzip, chỉ nạp ở `/admin/analytics` qua `next/dynamic`. Viết nhanh hơn, nhưng a11y và bố cục 375 px phải tự cấu hình thêm, và `ResponsiveContainer` cần đo kích thước ở client. |
| TQ-2 | Kỳ trước dựa vào đâu? | **Suy ra từ hình dạng khoảng ngày:** trọn tháng → tháng trước, trọn năm → năm trước, còn lại → cùng số ngày. Không cần tham số `preset` trên URL. Hệ quả: khoảng tuỳ chọn 01/11 – 30/11 cũng so với trọn tháng 10, đúng ý BR-11. Biểu đồ: điểm `i` so với điểm `i` của kỳ trước. | Thêm tham số `preset` trên URL, đúng từng chữ của BR-11 nhưng URL dài hơn và phải xử lý khi `preset` mâu thuẫn với `from` / `to`. |
| TQ-3 | Quản lý demo xuất Excel thống kê có lọc theo khách seed không (BR-16 và excel-export BR-07)? | **Không lọc**: file khớp màn hình. File thống kê chỉ có số tổng hợp, không có dòng đơn hay thông tin khách, nên lý do che dữ liệu của excel-export không áp dụng. Bỏ được khoảng 1 task (truyền `userIds` qua mọi câu). | Giữ đúng BR-16: thêm `userIds` cho A1–A5 khi xuất, sheet Thông tin ghi "Bản demo: chỉ dữ liệu mẫu". Khi đó số trong file khác màn hình đối với tài khoản demo. |
| TQ-4 | Giới hạn xuất Excel | **Dùng chung** limiter (10 / 15 phút / tài khoản) và khoá 1 file của excel-export, để bảo vệ pool. | Mỗi loại file một bộ đếm riêng (20 lượt cộng lại). |
| TQ-5 | Có sửa được tháng / cụm của một khoản chi không? | **Không**: muốn đổi thì xoá rồi thêm lại. Lợi ích: không phải xử lý dấu "không có chi phí" ở hai cụm – tháng; index không đổi khi sửa. | Cho sửa: phải kiểm thêm dấu của cụm – tháng mới, dễ sai. |
| TQ-6 | Gộp API | 3 biểu đồ doanh thu (cụm / môn / sân) dùng chung A3; thẻ lấp đầy lấy từ A4. | Mỗi biểu đồ một API (thêm 2 request) / thẻ lấp đầy trong A1 (A1 chậm thêm khoảng 300 ms). |
| TQ-7 | `/admin` có tự hiện thêm link "Thống kê" ở khối "Truy cập nhanh" không? | **Có**: khối này lấy từ `ADMIN_NAV`. Chỉ thêm một link, không đổi số liệu; requirements ghi "Tổng quan không đổi" nên cần chủ dự án xác nhận. | Lọc bỏ "Thống kê" khỏi khối Truy cập nhanh. |
| TQ-8 | Chạy các câu SQL trong một request thế nào? | **Tuần tự**, mỗi request 1 kết nối, để giữ pool cho đặt sân. Tổng thời gian dự kiến vẫn dưới 1,5 giây. | `Promise.all` như dashboard: nhanh hơn khoảng 30%, nhưng một lần mở trang có thể chiếm cả 10 kết nối. |
| TQ-9 | Phần trăm trên tổng ở biểu đồ cụm / môn / sân | Làm tròn số nguyên nửa lên; tổng các % có thể là 99% hoặc 101%. Bảng thay thế ghi tiền đầy đủ. | 1 chữ số thập phân; hoặc dùng phần dư lớn nhất để tổng luôn là 100%. |
| TQ-10 | Requirements chưa nói rõ: khi đã lọc một cụm, biểu đồ "Theo cụm" chỉ còn 1 thanh 100%. | **Ẩn** "Theo cụm" khi có `venueId`, ẩn "Theo môn" khi có `sportId`. Chỗ trống nhường cho biểu đồ khác. | Vẫn hiện 1 thanh. |

Không có điểm mâu thuẫn chặn việc làm trong requirements. Ghi chú nhỏ cho BA: AC-02.2 nói "tổng mỗi biểu đồ bằng thẻ Doanh thu" – với biểu đồ sân con thì điều này đúng khi cộng cả mục "Khác" (thiết kế đã tính như vậy).

## 9. Quyết định kiến trúc

- [ADR-0032](../../adr/0032-chi-phi-theo-cum-thang-phan-bo-deu-theo-ngay.md): chi phí nhập theo cụm – tháng (`DATE` ngày 1), phân bổ đều theo ngày lịch tính trong Node bằng `Decimal`, phần dư dồn vào ngày cuối tháng, chia theo danh mục bằng phần dư lớn nhất; khoá lạc quan bằng `version`.
- [ADR-0033](../../adr/0033-bieu-do-tu-ve-svg-khong-them-thu-vien.md): biểu đồ tự vẽ bằng SVG / `div` trong `components/charts/`, không thêm thư viện.
