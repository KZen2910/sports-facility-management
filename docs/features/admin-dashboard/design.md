# Thiết kế: Trang tổng quan admin

- **Slug:** `admin-dashboard`
- **Trạng thái:** Đã duyệt (2026-11-26, cùng [requirements.md](requirements.md))
- **Yêu cầu:** [requirements.md](requirements.md) – Q1–Q14 và TL-1..TL-10 đã chốt theo đề xuất mặc định; chỗ phụ thuộc ghi `[Qn]`
- **Câu hỏi QA:** Q-QA-01..08 ([test-cases.md](test-cases.md)) đã chốt 2026-11-26 theo đề xuất – cập nhật vào các mục dưới, ghi nguồn `[Q-QA-xx]`; tóm tắt ở mục 9
- **Google Doc:** KHÔNG DÙNG
- **Giao diện:** [ui-design.md](ui-design.md) – **đã duyệt 2026-11-26** (9/9 frame, kèm các điểm designer tự quyết ở mục 4.5). Figma: Section `admin-dashboard` trên Page `tasks` của file `ekUs10jlUfl94bco1ktTFP` (phương án B – gói Starter giới hạn 3 Page, không tạo Page riêng)

## 1. Tóm tắt giải pháp

Module mới `api/src/modules/admin-dashboard/` có **4 API chỉ đọc** dưới `/api/admin/dashboard` (doanh thu, hôm nay, lấp đầy, việc quá hạn), mỗi API là **một câu SQL tổng hợp** (`SUM` / `COUNT` / `GROUP BY` qua `$queryRaw` tham số hoá) cộng tối đa một câu đọc cụm – số câu cố định, không tải từng đơn về cộng trong code. Kỳ tính theo ngày VN bằng hàm có sẵn (`vietnamDateString`, `addDaysToDateString`, `vietnamDayStartUtc`, `vnDateRange`, `weekStartOf`); tiền cộng bằng `DECIMAL` trong MySQL, đọc về `Prisma.Decimal`, trả chuỗi số nguyên VND. Trang `/admin` thay `ComingSoon` bằng 6 khối độc lập (mỗi khối một `useQuery`, đủ 4 trạng thái riêng – BR-11); biểu đồ lấp đầy **tự vẽ bằng `div` + Tailwind** (không thêm thư viện), cột dọc trên máy tính, thanh ngang trên 375 px, kèm bảng dữ liệu thay thế. Thêm 2 index `bookings(created_at)`, `bookings(cancelled_at)` cho 2 số "Mới đặt / Đã huỷ hôm nay".

## 2. API

| Method | Đường dẫn | Quyền | Mô tả | User story |
| --- | --- | --- | --- | --- |
| GET | `/api/admin/dashboard/revenue?venueId` | ADMIN | Doanh thu + số đơn hôm nay / tuần này / tháng này, kèm kỳ trước | US-01, US-04 |
| GET | `/api/admin/dashboard/today?venueId` | ADMIN | 4 số của hôm nay + tối đa 5 đơn sắp diễn ra | US-02, US-04 |
| GET | `/api/admin/dashboard/occupancy?venueId&range=7\|30` | ADMIN | Tỷ lệ lấp đầy theo khung 60 phút | US-03, US-04 |
| GET | `/api/admin/dashboard/overdue-tasks` | ADMIN | Số việc quá hạn toàn hệ thống (không nhận `venueId`) | US-05 |

Danh sách cụm cho ô chọn và trạng thái "Chưa có cụm sân": dùng lại `GET /api/admin/venues?status=all&page=1&pageSize=50` (đã có).

### 2.0 Vì sao tách 4 API thay vì gộp 1 `[Q13]` (TL-1)

- **BR-11:** mỗi khối có 4 trạng thái riêng, một khối lỗi không làm hỏng khối khác. Gộp 1 API thì một câu SQL lỗi / chậm làm cả trang lỗi; muốn "lỗi từng phần" phải tự chế response `{ revenue: {error} … }` – lệch quy ước `{ error: { code, message } }`.
- **Đổi khoảng 7 ↔ 30 chỉ tải lại khối lấp đầy**; đổi cụm không tải lại việc quá hạn (không theo cụm – BR-12). Mỗi query key TanStack chỉ chứa tham số khối đó dùng.
- **Dễ test và đo:** mỗi API ≤ 1 giây đo riêng (BR-13).
- Cái giá: mở trang = 5 request (4 + danh sách cụm), song song qua HTTP/1.1 keep-alive / HTTP/2 – vẫn xa trần 300 / 15 phút / IP (~60 lần làm mới). Không gộp tiếp "hôm nay" vào "doanh thu" vì hai khối có thông báo lỗi khác nhau (AC-01.5 / AC-02).

### 2.1 Router, schema Zod (`admin-dashboard/dashboard.routes.ts`, `dashboard.schema.ts`)

- Một router gắn ở `app.ts`: `app.use("/api/admin/dashboard", adminDashboardRouter)`, theo mẫu `adminOnly()` của admin-bookings: `router.use(noStore, requireAuth, requireRole(Role.ADMIN))` **trước** `validate` (BR-01; mọi response kể cả 401 / 403 / 400 đều `Cache-Control: no-store` vì có họ tên khách).
- Không route ghi → không cần demo guard; tài khoản Quản lý demo xem như Quản lý thường `[Q11]` (BR-10).

```ts
// dashboard.schema.ts
export const DASHBOARD_RANGES = ["7", "30"] as const;          // [Q4]
export const venueQuerySchema = z.object({
  venueId: positiveIntId.optional(),                           // lib/commonSchemas: "abc", "1e1", " 2", mảng ?venueId=1&venueId=2 → 400
});
export const occupancyQuerySchema = venueQuerySchema.extend({
  range: z.enum(DASHBOARD_RANGES, { error: "Khoảng thời gian không hợp lệ" })
    .default("7").transform(Number),                           // "15", "07", mảng → 400
});
// overdue-tasks: không validate query (không nhận tham số; tham số lạ bị bỏ qua)
```

Tham số lạ bị `z.object` bỏ. Controller đọc `req.validated.query`, truyền `now = new Date()` vào service (service nhận `now` làm tham số để test cố định giờ, như `getAdminCalendar`). Mọi response 200 có `meta: { serverTime }` (ISO UTC) – web hiện "Cập nhật lúc HH:mm" theo giờ VN.

### 2.2 Hàm thuần (`dashboard.periods.ts`, `dashboard.calc.ts`) – không đọc DB, không phụ thuộc TZ máy

| Hàm | Làm gì |
| --- | --- |
| `revenuePeriods(today)` | Từ ngày VN `today` (= `vietnamDateString(now)`) trả 3 cặp kỳ `{ key, from, to, prevFrom, prevTo }` dạng `yyyy-MM-dd` (bảng dưới). |
| `monthStartOf(d)`, `addMonthsToMonthStart(m, n)`, `lastDayOfMonth(m)` | Tháng lịch bằng `Date.UTC` (đúng năm nhuận, tháng 1 → tháng 12 năm trước). |
| `occupancyRange(today, range)` | `{ from: today − (range − 1), to: today }` (BR-07). |
| `comparePeriods(current, previous: Decimal)` | `{ direction: "up" \| "down" \| "same", changePercent: number \| null }` – xem 2.3. |
| `hourAxis(venues)` | Trục khung giờ: `floor(min open / 60)` … `ceil(max close / 60) − 1` của các cụm có ≥ 1 sân con đang hoạt động (BR-06, `[Q5]`). |
| `capacityByHour(venues, days)` | `Map<hour, phút>`: Σ theo cụm `max(0, min(close, 60(h+1)) − max(open, 60h)) × số sân đang hoạt động × days` (cụm mở `06:30` → khung `06:00` chỉ 30 phút / sân). |
| `buildOccupancy(axis, capacity, booked)` | Ghép kết quả SQL: mỗi khung `rate = round(min(booked, cap) / cap × 100)`, `cap = 0` → `rate: null` ("Đóng cửa"); tổng = Σ `min(booked_h, cap_h)` ÷ Σ `cap_h`. Làm tròn số nguyên **nửa lên** (74,5 → 75; 0 < x < 0,5 → `0`; 99,5 ≤ x < 100 → `100`), không có "dưới 1%" như dòng so sánh doanh thu `[Q-QA-04]`. Tính bằng số nguyên phút (`Math.round(booked × 100 / cap)` – tử, mẫu đều ≥ 0 nên `Math.round` đúng nửa lên). |

Kỳ của `revenuePeriods` (ví dụ hôm nay Thứ Năm 26/11/2026) `[Q2, Q3]`:

| key | Kỳ này | Kỳ trước |
| --- | --- | --- |
| `today` | 26/11 – 26/11 | 25/11 – 25/11 |
| `week` | `weekStartOf(today)` 23/11 – 29/11 (Thứ Hai – Chủ Nhật) | 16/11 – 22/11 |
| `month` | 01/11 – 30/11 (trọn tháng) | 01/10 – 31/10 |

Đổi sang UTC bằng `vnDateRange(from, to)` (= `[00:00 VN from, 00:00 VN to+1)`). `weekStartOf` / `vnDateRange` hiện ở `admin-bookings/adminBookings.view.ts` – import trực tiếp (hàm thuần, tiền lệ adminCalendar import `staff.view`); không chuyển file để khỏi đụng admin-bookings.

### 2.3 `GET /api/admin/dashboard/revenue` (US-01)

- **Query:** `venueId?`
- **Xử lý:**
  1. `venueId` có → `prisma.venue.findUnique({ where: { id }, select: { id, courts: { select: { id } } } })`; không có → 404 `VENUE_NOT_FOUND`. Lấy **mọi** sân con của cụm (kể cả sân / cụm ngừng – BR-03). Cụm không có sân con → trả 0 cho mọi kỳ, không chạy câu 2.
  2. **Một câu** cho cả 6 kỳ (3 kỳ này + 3 kỳ trước), quét một khoảng `[min(from), max(to))`:

```sql
SELECT
  COALESCE(SUM(CASE WHEN b.start_at >= ${t0} AND b.start_at < ${t1} THEN b.total_price END), 0) AS today_amount,
  COUNT(CASE WHEN b.start_at >= ${t0} AND b.start_at < ${t1} THEN 1 END)                      AS today_count,
  -- … lặp cho yesterday, week, prev_week, month, prev_month (12 cột)
FROM bookings b
WHERE b.start_at >= ${scanFrom} AND b.start_at < ${scanTo}
  AND b.status IN (${Prisma.join(REVENUE_STATUSES)})         -- CONFIRMED, CHECKED_IN [Q1]
  ${courtIds ? Prisma.sql`AND b.court_id IN (${Prisma.join(courtIds)})` : Prisma.empty}
```

  - `REVENUE_STATUSES = [CONFIRMED, CHECKED_IN]` khai báo trong `lib/bookingStatus.ts` cạnh `HOLDING_STATUSES` (BR-02).
  - `SUM(DECIMAL(12,0))` trả `DECIMAL` → đọc qua `new Prisma.Decimal(String(v))`; số đếm (`BIGINT`) qua `Number(v)`. **Không** chuyển tiền sang `number` ở bất kỳ bước nào.
  - Đơn không qua nửa đêm (ADR-0004) nên lọc theo `start_at` là đủ để mỗi đơn thuộc đúng một ngày; đơn `23:00 – 24:00` Chủ Nhật thuộc tuần đó.
  3. `comparePeriods`: `diff = cur − prev`; `direction` theo **dấu chính xác** của `diff` (Decimal). `prev = 0` → `changePercent: null` (web: `cur > 0` → "Kỳ trước chưa có doanh thu", `cur = 0` → "Không đổi"). Ngược lại `changePercent = diff × 100 / prev` làm tròn số nguyên `ROUND_HALF_UP` (xa số 0: −4,5 → −5) – TL-5.
- **200:**

```json
{
  "data": {
    "venueId": 2,
    "periods": [
      {
        "key": "today", "from": "2026-11-26", "to": "2026-11-26",
        "amount": "750000", "count": 2,
        "previous": { "from": "2026-11-25", "to": "2026-11-25", "amount": "600000", "count": 3 },
        "direction": "up", "changePercent": 25
      },
      { "key": "week", "...": "..." },
      { "key": "month", "...": "..." }
    ]
  },
  "meta": { "serverTime": "2026-11-26T03:00:00.000Z" }
}
```

`amount` là chuỗi chỉ gồm chữ số (`Decimal.toFixed(0)`), không có `.00` – BR-04 `[Q3]`.

**Mở rộng ở ui-polish đợt 2:** mỗi kỳ có thêm `series: { date: "yyyy-MM-dd", amount: string }[]` (doanh thu từng ngày cho sparkline). `today` = 7 ngày `today−6 … today`; `week` / `month` = `from … to` của kỳ. Cùng định nghĩa với `amount` (`REVENUE_STATUSES`, ngày chơi giờ VN, lọc cụm); đủ ngày, ngày không có đơn là `"0"`; tổng `series` của `week` / `month` bằng `amount`. Thêm một câu SQL `GROUP BY` ngày (`dailyRevenue` trong `dashboard.sql.ts`), cụm không có sân con thì không chạy. Không đổi các trường cũ, quyền, query. Chi tiết: `docs/features/ui-polish/design-wave2.md` mục 1.

### 2.4 `GET /api/admin/dashboard/today` (US-02)

- **Query:** `venueId?` (cùng bước 1 của 2.3; 404 `VENUE_NOT_FOUND`).
- **Câu 1 – 4 số** (một câu, 3 truy vấn con, mỗi truy vấn con đi một index):

```sql
SELECT
  (SELECT COUNT(*) FROM bookings b
     WHERE b.start_at >= ${d0} AND b.start_at < ${d1}
       AND b.status IN (${HOLDING})        ${courtFilter}) AS playing,      -- PENDING, CONFIRMED, CHECKED_IN
  (SELECT COUNT(*) FROM bookings b
     WHERE b.start_at >= ${d0} AND b.start_at < ${d1}
       AND b.status = 'CHECKED_IN'          ${courtFilter}) AS checked_in,
  (SELECT COUNT(*) FROM bookings b
     WHERE b.created_at >= ${d0} AND b.created_at < ${d1}   ${courtFilter}) AS created,      -- mọi trạng thái, mọi ngày chơi
  (SELECT COUNT(*) FROM bookings b
     WHERE b.cancelled_at >= ${d0} AND b.cancelled_at < ${d1} ${courtFilter}) AS cancelled   -- khách huỷ hoặc Quản lý huỷ hộ
```

  `[d0, d1) = vnDateRange(today, today)`; `courtFilter` = `AND b.court_id IN (…)` khi lọc cụm (BR-05, `[Q7]`). Mỗi buổi của chuỗi định kỳ là một dòng `bookings` → tự đếm 1 đơn.
  **Đơn trên sân con / cụm đã ngừng hoạt động vẫn được tính** ở cả 4 số và khối sắp diễn ra (đơn còn giữ, khách vẫn tới) – không lọc `courts.is_active` / `venues.is_active`, `courtFilter` lấy **mọi** sân con của cụm như 2.3 bước 1; không thêm nhãn riêng `[Q-QA-02]`.
- **Câu 2 – sắp diễn ra** `[Q8]`: `prisma.booking.findMany({ where: { startAt: { gte: now, lt: d1 }, status: { in: [PENDING, CONFIRMED] }, courtId?: { in } }, orderBy: [{ startAt: "asc" }, { id: "asc" }], take: 5, select: { id, startAt, endAt, status, court: { select: { id, name, venue: { select: { id, name } } } }, user: { select: { name: true } } } })`. **Không** select `phone`, `email` (BR-10, AC-02.3).
- **200:**

```json
{
  "data": {
    "date": "2026-11-26",
    "counts": { "playing": 8, "checkedIn": 3, "created": 5, "cancelled": 2 },
    "upcoming": [
      { "id": 123, "startAt": "…Z", "endAt": "…Z", "startTime": "18:00", "endTime": "19:30",
        "status": "CONFIRMED", "venue": { "id": 2, "name": "Cụm Ánh Dương" },
        "court": { "id": 5, "name": "Sân 1" }, "customerName": "Nguyễn Văn An" }
    ]
  },
  "meta": { "serverTime": "…" }
}
```

`startTime` / `endTime` qua `minutesToHhmm(toVietnamParts(...).minuteOfDay)`; kết thúc 00:00 hôm sau → `"24:00"` (ADR-0004) – dùng lại cách của `adminBookings.view`.

### 2.5 `GET /api/admin/dashboard/occupancy` (US-03)

- **Query:** `venueId?`, `range` (`7` mặc định | `30`).
- **Xử lý:**
  1. **Câu cụm:** `prisma.venue.findMany({ where: { isActive: true, id?: venueId }, select: { id, openTime, closeTime, courts: { where: { isActive: true }, select: { id: true } } } })`. Khi có `venueId`: kiểm tồn tại trước bằng `findUnique` (404 `VENUE_NOT_FOUND`); cụm ngừng → danh sách rỗng → `hasActiveCourts: false` (BR-08). Giữ cụm có ≥ 1 sân con đang hoạt động (cả tử và mẫu – `[Q6]`).
  2. Không còn sân nào → trả `hasActiveCourts: false, hours: []`, không chạy câu 3.
  3. `hourAxis`, `capacityByHour(venues, range)` trong code (dữ liệu nhỏ: số cụm × 24).
  4. **Một câu tổng hợp** phút đã đặt theo giờ:

```sql
WITH RECURSIVE hours (h) AS (
  SELECT ${axisStart} UNION ALL SELECT h + 1 FROM hours WHERE h + 1 < ${axisEnd}
),
spans AS (
  SELECT
    GREATEST(x.s, x.open_min)          AS cs,   -- chỉ phần trong giờ mở cửa HIỆN TẠI [Q6]
    LEAST(x.s + x.dur, x.close_min)    AS ce
  FROM (
    SELECT
      (HOUR(b.start_at) * 60 + MINUTE(b.start_at) + 420) % 1440                    AS s,   -- phút trong ngày giờ VN (UTC+7, không giờ mùa hè)
      TIMESTAMPDIFF(MINUTE, b.start_at, b.end_at)                                  AS dur, -- ≤ 1440, không qua nửa đêm (ADR-0004)
      CAST(SUBSTRING(v.open_time, 1, 2) AS UNSIGNED) * 60 + CAST(SUBSTRING(v.open_time, 4, 2) AS UNSIGNED)   AS open_min,
      CAST(SUBSTRING(v.close_time, 1, 2) AS UNSIGNED) * 60 + CAST(SUBSTRING(v.close_time, 4, 2) AS UNSIGNED) AS close_min  -- "24:00" → 1440
    FROM bookings b
    JOIN courts c ON c.id = b.court_id
    JOIN venues v ON v.id = c.venue_id
    WHERE b.start_at >= ${from} AND b.start_at < ${to}
      AND b.status IN (${Prisma.join(HOLDING_STATUSES)})
      AND b.court_id IN (${Prisma.join(activeCourtIds)})      -- sân đang hoạt động của cụm đang hoạt động (câu 1)
  ) x
)
SELECT hours.h AS hour,
       COALESCE(SUM(LEAST(sp.ce, (hours.h + 1) * 60) - GREATEST(sp.cs, hours.h * 60)), 0) AS booked_minutes,
       COUNT(sp.cs) AS booking_parts
FROM hours
LEFT JOIN spans sp ON sp.cs < (hours.h + 1) * 60 AND sp.ce > hours.h * 60   -- chỉ phần giao (AC-03.3)
GROUP BY hours.h
ORDER BY hours.h
```

  - Đơn `18:30 – 19:30` → 30 phút vào `18`, 30 phút vào `19`; phần ngoài giờ mở cửa bị cắt (`ce ≤ cs` → không khớp điều kiện JOIN).
  - `[from, to) = vnDateRange(today − (range − 1), today)`, gồm đơn đã đặt cho phần còn lại của hôm nay `[Q4]`.
  5. `buildOccupancy` kẹp mỗi khung ≤ 100% – từ 2026-11-26 (sửa theo review, mục 10.3) kẹp luôn `bookedMinutes ≤ capacityMinutes` của khung (phòng dữ liệu lỗi; về lý thuyết không vượt vì cả tử và mẫu cùng tính trên sân đang hoạt động, giờ mở cửa hiện tại, đơn không chồng nhau).
- **200:**

```json
{
  "data": {
    "range": 7, "from": "2026-11-20", "to": "2026-11-26",
    "hasActiveCourts": true, "activeCourtCount": 2, "hasBookings": true,
    "hours": [
      { "hour": 18, "label": "18:00", "bookedMinutes": 630, "capacityMinutes": 840, "rate": 75 },
      { "hour": 12, "label": "12:00", "bookedMinutes": 0, "capacityMinutes": 0, "rate": null }
    ],
    "total": { "bookedMinutes": 4116, "capacityMinutes": 9800, "rate": 42 }
  },
  "meta": { "serverTime": "…" }
}
```

`hours` sắp tăng dần theo `hour`, đủ mọi khung trên trục (kể cả 0%). `rate: null` chỉ khi khung không có cụm nào mở (ví dụ cụm A 06–12, cụm B 14–22 → khung 12, 13) – TL-6. `hasBookings = Σ bookedMinutes > 0` (AC-03.6 "Chưa có đơn nào trong khoảng này").

### 2.6 `GET /api/admin/dashboard/overdue-tasks` (US-05)

- `prisma.task.count({ where: { dueAt: { lt: now }, status: { not: TaskStatus.DONE } } })` – đúng định nghĩa `boardFilter` `due=overdue` của tasks (BR-12, `[Q10]`). Chỉ đọc, không khoá `task_boards` (ADR-0013 chỉ ràng buộc lệnh ghi).
- **200:** `{ "data": { "count": 3 }, "meta": { "serverTime": "…" } }`

### 2.7 Lỗi (chung cho 4 API)

| HTTP | `error.code` | Khi nào | Thông báo hiển thị |
| --- | --- | --- | --- |
| 400 | `BAD_REQUEST` | `venueId` / `range` sai định dạng, lặp tham số | Web lọc mềm trước nên không gặp; nếu gặp → như lỗi khối |
| 401 | `UNAUTHORIZED` / `SESSION_EXPIRED` | Chưa đăng nhập, phiên hết | Chuyển `/login?next=/admin…` (giữ `venueId`, `range`) |
| 403 | `FORBIDDEN` | Vai trò khác ADMIN | "Bạn không có quyền xem trang này" (AreaGate) |
| 404 | `VENUE_NOT_FOUND` | `venueId` không tồn tại (revenue, today, occupancy) | Toast "Không tìm thấy cụm sân, đang hiện tất cả" + bỏ `venueId` khỏi URL |
| 500 / mạng | `INTERNAL_ERROR` | Lỗi DB | Theo khối: "Không tải được số liệu doanh thu" / "… số đơn hôm nay" / "… tỷ lệ lấp đầy" / "… việc quá hạn" + "Thử lại" |

Mã 404 là `VENUE_NOT_FOUND` (đã có `venueNotFound()` trong `lib/errors.ts`, dùng ở lịch tổng; web đã có `isVenueNotFound`) – TL-2, requirements BR-08 / Q12 đã sửa theo.

### 2.8 Luồng xử lý `occupancy`

```mermaid
sequenceDiagram
    participant C as Client
    participant A as API
    participant D as MySQL
    C->>A: GET /api/admin/dashboard/occupancy?venueId=2&range=7
    A->>A: noStore → requireAuth → requireRole(ADMIN) → validate
    alt Chưa đăng nhập / sai vai trò / sai tham số
        A-->>C: 401 / 403 / 400
    end
    opt Có venueId
        A->>D: SELECT venues WHERE id = ?
        alt Không có
            A-->>C: 404 VENUE_NOT_FOUND
        end
    end
    A->>D: SELECT cụm is_active + sân con is_active (giờ mở cửa)
    alt Không có sân con đang hoạt động
        A-->>C: 200 { hasActiveCourts: false, hours: [] }
    else Có
        A->>A: hourAxis, capacityByHour (code)
        A->>D: WITH RECURSIVE hours … SUM phút giao GROUP BY hour (không khoá, đọc nhất quán)
        A->>A: buildOccupancy (kẹp ≤ 100%, cap 0 → null)
        A-->>C: 200 { hours, total }
    end
```

Không có transaction / `FOR UPDATE`: chỉ đọc, `SELECT` thường của InnoDB không lấy khoá dòng nên không chặn đặt sân, huỷ, check-in.

### 2.9 Cấu trúc module, số câu SQL, EXPLAIN dự kiến

```
api/src/modules/admin-dashboard/
  dashboard.routes.ts  dashboard.controller.ts  dashboard.schema.ts
  dashboard.service.ts      # 4 hàm getRevenue / getToday / getOccupancy / getOverdueTasks
  dashboard.periods.ts      # hàm ngày thuần (2.2)
  dashboard.calc.ts         # comparePeriods, hourAxis, capacityByHour, buildOccupancy
  dashboard.sql.ts          # 3 câu $queryRaw (Prisma.sql, Prisma.join; KHÔNG Prisma.raw với dữ liệu người dùng)
```

| API | Số câu SQL (cố định) | EXPLAIN dự kiến cho `bookings` |
| --- | --- | --- |
| revenue | 1 (+1 cụm nếu lọc) | `range` trên `bookings_start_at_idx` (không lọc cụm) hoặc `bookings_court_id_start_at_end_at_status_idx` (lọc cụm, `Using index condition`); khoảng quét lớn nhất ~ 2 tháng lịch + 1 tuần |
| today | 2 (+1 cụm) | truy vấn con 1–2: `range` trên `start_at` / `(court_id, start_at…)`; 3: `range` trên `bookings_created_at_idx` (mới); 4: `range` trên `bookings_cancelled_at_idx` (mới); upcoming: `range` trên `start_at`, `LIMIT 5` |
| occupancy | 2 (+1 kiểm cụm) | `b`: `range` trên `start_at` hoặc `(court_id, start_at…)`; `c`, `v`: `eq_ref PRIMARY`; `hours`: `Recursive`, ≤ 24 dòng |
| overdue-tasks | 1 | `tasks`: `range` / `ALL` trên bảng nhỏ (việc chỉ vài trăm); không thêm index |

Câu cụm Prisma có `courts` lồng có thể thành 2 câu (Prisma tách quan hệ) – vẫn cố định, không phụ thuộc số đơn. Không có `type: ALL` trên `bookings` (test 6.x kiểm).

**Cách đo BR-13** `[Q-QA-06]`: đo trên **MySQL 8.4 cài trực tiếp trên máy (không Docker)** với 10.000 đơn rải 70 ngày quanh "bây giờ" trên 20 sân / 4 cụm; mỗi API (có / không `venueId`, `range` 7 và 30) gọi **1 lần khởi động** rồi đo **5 lần**, lấy **trung vị < 1.000 ms**; kèm `EXPLAIN` (không `ALL` trên `bookings`) để kết quả không phụ thuộc máy nhanh / chậm. Ghi số đo vào test-cases TC-095.

### 2.10 Postman

Thêm thư mục **"Quản lý – Tổng quan"** vào `docs/api/sports-facility.postman_collection.json`: đăng nhập `admin@demo.local` (dùng lại request có sẵn), 4 request 200 (có / không `venueId`, `range=30`), 1 request 400 (`range=15`), 1 request 404 (`venueId=999999`), 1 request 403 (đăng nhập `staff@demo.local`). Test script kiểm `Cache-Control: no-store`, `amount` khớp `/^\d+$/`, `rate` ≤ 100.

## 3. Database

- **Thêm 2 index trên `bookings`** (TL-3):
  - `@@index([createdAt])` → `bookings_created_at_idx` – "Mới đặt hôm nay". `created_at` chỉ ghi khi `INSERT`, không bao giờ đổi.
  - `@@index([cancelledAt])` → `bookings_cancelled_at_idx` – "Đã huỷ hôm nay". Huỷ (khách / huỷ hộ / ngừng khách) sẽ sửa thêm một mục index phụ.
- **Kiểm bất biến khoá:** cả hai index có cột đầu **không** phải khoá ngoại → không vi phạm ADR-0012 / ADR-0009 (không thêm `status` hay cột đổi khi huỷ vào index có cột đầu `court_id` / `user_id`); `UPDATE … SET cancelled_at` không kiểm khoá ngoại, không xin khoá S `courts` / `users`. Không câu khoá nào (`FOR UPDATE`) quét theo `cancelled_at` / `created_at` nên không có gap lock trên hai index mới chặn `INSERT` / huỷ. Không đổi index nào khác, không thêm cột.
- **Không cần index mới** cho doanh thu / lấp đầy: `bookings(start_at)` và `bookings(court_id, start_at, end_at, status)` đã có (BR-13). Không thêm index `tasks` (bảng nhỏ).
- **Tên migration:** `admin_dashboard_indexes` (`npx prisma migrate dev --name admin_dashboard_indexes` rồi `npx prisma generate`). Ghi chú trong `schema.prisma` cạnh 2 index: lý do + "không có cột khoá ngoại đầu".

```mermaid
erDiagram
    venues ||--o{ courts : "có"
    courts ||--o{ bookings : "được đặt"
    users ||--o{ bookings : "đặt"
    courts |o--o{ tasks : "gắn"
    bookings |o--o{ tasks : "gắn"
    venues {
        int id PK
        varchar name
        char open_time "HH:mm giờ VN"
        char close_time "tối đa 24:00"
        boolean is_active
    }
    courts {
        int id PK
        int venue_id FK
        varchar name
        boolean is_active
    }
    users {
        int id PK
        varchar name
        enum role
    }
    bookings {
        int id PK
        int user_id FK
        int court_id FK
        datetime start_at "UTC, index start_at"
        datetime end_at "UTC"
        decimal total_price "DECIMAL(12,0) VND"
        enum status
        datetime cancelled_at "UTC, INDEX MOI"
        datetime created_at "UTC, INDEX MOI"
    }
    tasks {
        int id PK
        enum status
        datetime due_at "UTC"
        int court_id FK
        int booking_id FK
    }
```

### 3.1 Seed `[Q14]` (`api/prisma/seedDashboard.ts` + test)

- Hàm thuần `planDashboardBookings({ now, courts, customerIds, existing, rng })` sinh đơn từ **ngày 1 tháng trước tới hết tháng này** (giờ VN) trên các sân con đang hoạt động: mỗi sân mỗi ngày 2–5 đơn 60 / 90 phút, dày hơn ở 17:00–21:00 và cuối tuần, thưa buổi trưa (để biểu đồ có giờ "vắng" < 30%). PRNG có hạt giống cố định (số liệu ổn định giữa các lần seed cùng ngày).
- Trạng thái: đơn đã qua → ~85% `CHECKED_IN` (`checkedInAt` = `startAt − 5 phút`), ~10% `CANCELLED` (`cancelledAt` vài ngày trước `startAt`, `cancelledBy = CUSTOMER`), còn lại `CONFIRMED`; đơn tương lai → `CONFIRMED`, ~5% `CANCELLED`. `createdAt` = 1–7 ngày trước `startAt` (không sau `now`); thêm 3–5 đơn có `createdAt` hôm nay và 1–2 đơn `cancelledAt` hôm nay để 4 số "hôm nay" khác 0.
- `totalPrice` tính bằng hàm báo giá có sẵn (`priceOf` của seed / `pricing.calc`) theo bảng giá seed – không gõ tay.
- Bỏ khung trùng với đơn seed khác (`existing` nạp một lần trong khoảng, kiểm `overlaps` trong bộ nhớ), chạy **sau** các seed đơn hiện có.
- Chủ đơn: **3 tài khoản khách seed mới** (`khach3@demo.local` … `khach5@demo.local`, họ tên tiếng Việt, mật khẩu demo) – TL-9. **Thêm cả 3 email vào `SEED_ACCOUNT_EMAILS`** (`api/src/lib/seedAccounts.ts`) và `SEED_USERS` (`prisma/seedUsers.ts`) để trên bản demo công khai liên hệ của họ không bị che và Quản lý demo huỷ hộ / check-in được đơn mẫu như các tài khoản seed khác `[Q-QA-01]`. `docs/api/README.md`: sửa câu "Tài khoản seed = 6 email ở bảng trên" thành 9 email, thêm một dòng "khach3–5: chủ đơn mẫu cho trang tổng quan, không dùng để đăng nhập thử" (không đưa vào bảng tài khoản thử). Idempotent: xoá đơn của 3 tài khoản này (không có việc gắn) rồi tạo lại bằng `createMany`, giống `seedKhach2Bookings`.
- Dự kiến ~1.000–1.500 đơn. Test thuần `seedDashboard.test.ts`: không chồng giờ trên cùng sân, mọi đơn trong giờ mở cửa, `createdAt ≤ now`, đủ tháng trước + tháng này, có đơn hôm nay.

## 4. Frontend

| Màn hình | Đường dẫn | Server / Client | API dùng | Ghi chú (SEO, 4 trạng thái) |
| --- | --- | --- | --- | --- |
| **Tổng quan admin – màn hình chính, cần Figma** | `/admin?venueId=&range=` | `page.tsx` Server (`requireArea("/admin")`, `metadata: { title: "Tổng quan" }`) + `<Suspense>` bọc `AdminDashboardPage` (Client) | 4 API ở mục 2 + `GET /api/admin/venues?status=all&pageSize=50` | `noindex` có sẵn ở layout `/admin`; mỗi khối 4 trạng thái riêng |

### 4.1 Bố cục (`web/src/features/admin-dashboard/`)

| Khối (component) | Nội dung | Rỗng | Lỗi (+ "Thử lại" chỉ khối đó) |
| --- | --- | --- | --- |
| Đầu trang (`dashboard-header.tsx`) | `h1` "Tổng quan"; "Cập nhật lúc 10:00" (serverTime mới nhất trong các khối đã tải, `formatTime`); nút "Làm mới" (icon `RotateCcw` + chữ "Làm mới" trên ≥ 640 px, **dưới 640 px chỉ icon** – mục 4.5; `aria-label="Làm mới số liệu"`, khoá khi `useIsFetching({ queryKey: ["admin-dashboard"] }) > 0`); ô "Cụm sân" (shadcn `Select`, `label`) | – | Danh sách cụm lỗi → ô chọn chỉ còn "Tất cả cụm sân" + chữ nhỏ "Không tải được danh sách cụm" |
| Doanh thu (`revenue-cards.tsx`) | 3 thẻ Hôm nay / Tuần này (23/11 – 29/11) / Tháng này (11/2026): `formatVnd(amount)`, "n đơn", dòng so sánh (`compareText` thuần: "▲ 12% so với tuần trước", "▼ 5% …", "▲ dưới 1% …", "Không đổi", "Kỳ trước chưa có doanh thu"; màu xanh / đỏ **kèm** mũi tên chữ; % lớn hiện **đủ số** có ngăn nghìn qua `formatInteger`, ví dụ "▲ 23.900% so với tháng trước", không rút gọn "> 999%" `[Q-QA-05]`), ghi chú "Tạm tính theo ngày chơi, gồm đơn chưa diễn ra" | `0 ₫`, "0 đơn" (dữ liệu bình thường) | "Không tải được số liệu doanh thu" |
| Hôm nay (`today-stats.tsx`) | 4 ô số: Đơn chơi hôm nay / Đã nhận sân / Mới đặt hôm nay / Đã huỷ hôm nay (`formatInteger`) | 4 số 0 | "Không tải được số đơn hôm nay" |
| Sắp diễn ra (`upcoming-list.tsx`) | ≤ 5 dòng `18:00 – 19:30 · Cụm Ánh Dương – Sân 1 · Nguyễn Văn An`, mỗi dòng là `Link` → `/admin/bookings?bookingId=<id>`; "Xem tất cả" → `/admin/bookings?from=<today>&to=<today>[&venueId=]` | "Không còn đơn nào sắp diễn ra hôm nay" | dùng chung lỗi khối Hôm nay (cùng API) |
| Lấp đầy (`occupancy-chart.tsx`, `occupancy-table.tsx`) | Tiêu đề + ô "Khoảng" (7 / 30 ngày gần nhất) + "Lấp đầy trung bình 42%"; biểu đồ; chú thích "■ Vắng (dưới 30%)"; nút "Xem dạng bảng" (`aria-expanded`) mở `<table>` `Khung giờ \| Đã đặt (giờ) \| Sức chứa (giờ) \| Tỷ lệ` (giờ = phút / 60, 1 chữ số thập phân, `formatDuration` hoặc `Intl` vi-VN) | Đủ cột 0% + "Chưa có đơn nào trong khoảng này", **vẫn hiện "Lấp đầy trung bình 0%"** cạnh câu đó; `hasActiveCourts: false` → "Chưa có sân con đang hoạt động" + link "Quản lý cụm sân", **ẩn** dòng trung bình `[Q-QA-07]` | "Không tải được tỷ lệ lấp đầy" |
| Việc quá hạn (`overdue-card.tsx`) | "Việc quá hạn **3**" nền đỏ nhạt + icon + chữ, cả thẻ là `Link` → `/admin/tasks?due=overdue` | "Không có việc quá hạn" (màu trung tính) | "Không tải được việc quá hạn" |
| Truy cập nhanh (`quick-links.tsx`) | 7 link có chữ + icon `aria-hidden` (lấy từ `ADMIN_NAV` bỏ "Tổng quan"), `min-h-11` (≥ 44 px) | – | – (tĩnh) |

- **Toàn trang "Chưa có cụm sân"** (AC-01.4): danh sách cụm tải xong với `total = 0` → `EmptyState` "Chưa có cụm sân" + link "Thêm cụm sân" → `/admin/venues` (đúng AC-01.4); thay toàn trang, không render 6 khối. 4 API vẫn gọi song song với danh sách cụm ngay khi mở trang (không chờ nhau để khỏi chậm trang có dữ liệu); kết quả của chúng chỉ bị bỏ khi `total = 0`.
- **Bố cục 375 px trước** (thứ tự đọc trên điện thoại): đầu trang → 3 thẻ doanh thu xếp dọc → Việc quá hạn → Hôm nay (lưới 2 × 2) → Sắp diễn ra → Lấp đầy (thanh ngang) → Truy cập nhanh (lưới 2 cột). **≥ 1024 px:** hàng 1: 3 thẻ doanh thu; hàng 2: Lấp đầy (2/3) | cột phải Hôm nay + Việc quá hạn (1/3); hàng 3: Sắp diễn ra (2/3) | Truy cập nhanh (1/3). Không cuộn ngang trang.
- **Skeleton:** mỗi khối có skeleton cùng kích thước khối (3 thẻ, 4 ô số, 5 dòng, khung biểu đồ 16 cột / 16 dòng) để không nhảy bố cục.

### 4.2 Biểu đồ: tự vẽ bằng `div`, không thêm thư viện `[Q9]` (TL-4)

- **Chọn:** component `OccupancyChart` thuần React + Tailwind, **một DOM cho cả hai hướng**: `<ul>` mỗi khung một `<li>`; dưới `lg` là thanh ngang (nhãn giờ trái, thanh `width: rate%`, chữ "75%" phải); từ `lg` đổi sang `flex-row items-end` cột dọc (`height: rate%`, nhãn % trên cột, nhãn giờ dưới). Chuyển hướng bằng class `lg:` (CSS) – không đo `window.innerWidth`, không lệch hydrate.
- **Vì sao không Recharts (ví dụ `recharts@2.15.4`):** chỉ có **một** biểu đồ cột đơn giản; Recharts kéo theo các module d3 + lodash, thêm cỡ ~100 KB gzip vào bundle trang `/admin`, render SVG cần đo kích thước ở client (`ResponsiveContainer`), khó có thanh ngang + cột dọc chung một DOM và nhãn đọc được bằng trình đọc màn hình mà không cấu hình thêm. Tự vẽ: 0 KB phụ thuộc, a11y tự kiểm soát, dễ test bằng Testing Library, dễ giải thích khi phỏng vấn. Khi bản 2 cần biểu đồ đường / nhiều chuỗi (thống kê nâng cao) mới cân nhắc thư viện – lúc đó ghi ADR.
- **A11y (AC-03.4, BR-09):** `<figure>` có `<figcaption>` "Tỷ lệ lấp đầy theo khung giờ, 7 ngày gần nhất"; mỗi `<li>` có chữ hiển thị "18:00" và "75%" (không chỉ `aria-label`), thanh màu `aria-hidden`; cột "vắng" = `rate` **đã làm tròn** < 30 (29% → Vắng, 30% → không; khung có sức chứa mà 0% cũng là Vắng; `rate: null` không phải Vắng) `[Q-QA-03]` – dùng màu "vắng" (amber, tương phản ≥ 3:1 với nền) **và** thêm chữ "Vắng" (ẩn trực quan trên cột dọc hẹp bằng `sr-only`, hiện ở thanh ngang); `rate: null` → chữ "Đóng cửa", không vẽ thanh. Bảng thay thế là `<table>` có `<caption>` và `<th scope>`.
- Màu lấy từ token theme – không mã màu cứng: `--chart-1` = neutral-700 `#404040` (cột thường), `--chart-4` = amber-600 `#D97706` (cột vắng); chữ % của cột vắng amber-800 `#92400E` (đã duyệt cùng Figma – mục 4.5).

### 4.3 URL, dữ liệu, trạng thái

- **URL là nguồn trạng thái** (`search-params.ts`, đọc mềm như admin-bookings): `venueId` chỉ nhận chuỗi chữ số 1..`MAX_INT_ID` (dùng `isPositiveIntString`), `range` chỉ `"7"` / `"30"`; sai / lặp → bỏ tham số (thay URL bằng `replaceState`, không báo lỗi – AC-04.2). Đổi cụm / khoảng → `history.pushState` (như lịch tổng; trang `force-dynamic` không render lại server). `range` mặc định không ghi lên URL.
- **API 404 `VENUE_NOT_FOUND`** ở bất kỳ khối nào → `toast` một lần "Không tìm thấy cụm sân, đang hiện tất cả" + `replaceState` bỏ `venueId` (các khối tự tải lại với "Tất cả").
- **Ô chọn cụm** (AC-04.1): cụm đang hoạt động A→Z trước, rồi cụm ngừng kèm nhãn "Ngừng hoạt động" (sắp ở client từ danh sách `status=all`); `venueId` hợp lệ nhưng ngoài 50 cụm đầu vẫn hiện một mục riêng "Cụm #id" (như lịch tổng, TL-8).
- **Query (`api.ts`):** key gốc `["admin-dashboard"]` (bị `startSession` xoá khi đổi tài khoản) – `["admin-dashboard","revenue",venueId]`, `["admin-dashboard","today",venueId]`, `["admin-dashboard","occupancy",venueId,range]`, `["admin-dashboard","overdue"]`. `staleTime: 0`, `cache: "no-store"`, **không** `refetchInterval` (BR-11). Đổi khoảng dùng `placeholderData: keepPreviousData` cho khối lấp đầy (mờ + `aria-busy`, không nháy skeleton). "Làm mới" = `queryClient.refetchQueries({ queryKey: ["admin-dashboard"] })`.
- **401 / 403:** `useAuthRedirect` (đã có) → `/login?next=` giữ nguyên query; 403 → `router.refresh()` để `AreaGate` hiện "Không có quyền" (như lịch tổng).
- **Định dạng:** chỉ dùng `web/src/lib/format.ts` (`formatVnd`, `formatInteger`, `formatTime`, `formatDayMonthString`, `formatTimeRange`). Thêm hàm thuần `compareText(period)` và `periodCaption(key, from, to)` trong `features/admin-dashboard/format.ts` (có test), không viết `Intl` trong component.
- **Kiểu dữ liệu:** `types.ts` khớp response mục 2 (`amount: string`).

### 4.4 Figma – frame cần vẽ (Section `admin-dashboard` trên Page `tasks`, file `ekUs10jlUfl94bco1ktTFP`; gói Starter tối đa 3 Page)

| # | Frame | Nội dung |
| --- | --- | --- |
| 1 | Desktop 1280 – Có dữ liệu | Tất cả cụm sân, 3 thẻ (một tăng, một giảm, một "Kỳ trước chưa có doanh thu"), biểu đồ cột 16 khung có cột "Vắng", 2–3 việc quá hạn, 5 đơn sắp diễn ra |
| 2 | Desktop 1280 – Lọc một cụm + bảng thay thế mở | Ô cụm đang mở (có mục "Ngừng hoạt động"), khoảng 30 ngày, bảng `Khung giờ \| Đã đặt \| Sức chứa \| Tỷ lệ` |
| 3 | Desktop 1280 – Đang tải | Skeleton từng khối, nút "Làm mới" khoá |
| 4 | Desktop 1280 – Lỗi một khối + rỗng | Khối lấp đầy lỗi ("Thử lại"), doanh thu `0 ₫`, "Không còn đơn nào sắp diễn ra hôm nay", "Không có việc quá hạn" |
| 5 | Mobile 375 – Có dữ liệu (dài) | Thẻ xếp dọc, lấp đầy thanh ngang, truy cập nhanh 2 cột |
| 6 | Mobile 375 – Đang tải | Skeleton |
| 7 | Mobile 375 – Rỗng / lỗi | "Chưa có sân con đang hoạt động", lỗi khối doanh thu, toast "Không tìm thấy cụm sân, đang hiện tất cả" |
| 8 | Mobile 375 – Chưa có cụm sân | Trạng thái toàn trang + nút "Thêm cụm sân" |
| C | Component | Thẻ doanh thu (4 biến thể so sánh), cột / thanh lấp đầy (thường / vắng / đóng cửa), ô số hôm nay, dòng đơn sắp diễn ra |

### 4.5 Điểm designer tự quyết – đã duyệt cùng Figma (2026-11-26)

Chi tiết từng component trong [ui-design.md](ui-design.md); frontend làm theo các điểm sau:

- **Màu biểu đồ:** gán `--chart-1` = neutral-700 `#404040` (cột / thanh thường), `--chart-4` = amber-600 `#D97706` (vắng, ≥ 3:1 với nền trắng); chữ % / "Vắng" amber-800 `#92400E`. Tăng / giảm ở thẻ doanh thu green-700 `#15803D` / red-700 `#B91C1C`, luôn kèm "▲" / "▼". Khai báo token trong theme, không viết mã màu trong component.
- **Chữ nút:** "Xem dạng bảng" (icon chevron xuống, `aria-expanded="false"`) → khi mở đổi thành **"Ẩn bảng"** (chevron lên, `aria-expanded="true"`); thẻ Việc quá hạn có chữ **"Xem việc →"** (cả thẻ là link); khối lỗi dùng "Thử lại" kèm mô tả "Kiểm tra kết nối mạng rồi bấm Thử lại.".
- **Nút làm mới:** máy tính là nút outline cao 44 có icon + chữ "Làm mới"; **mobile chỉ icon** (`IconButton` outline, vẫn `aria-label="Làm mới số liệu"`, vùng bấm ≥ 44 px).
- **"Chưa có cụm sân" (toàn trang):** chỉ còn `h1` (ẩn ô cụm, nút làm mới, "Cập nhật lúc"); ô rỗng viền nét đứt có icon, tiêu đề "Chưa có cụm sân", **câu gợi ý "Thêm cụm sân đầu tiên để bắt đầu nhận đặt sân và xem số liệu."** và nút "Thêm cụm sân" → `/admin/venues`.
- **Toast cụm không tồn tại:** mobile ở đáy màn hình, máy tính góc dưới phải.
- **Lỗi khối doanh thu:** một khối lỗi thay cả hàng 3 thẻ (một nút "Thử lại").
- **Bảng thay thế:** tỷ lệ < 30% thêm chữ "(Vắng)" màu amber-800; giờ 1 chữ số thập phân kiểu vi-VN ("73,8").

## 5. Rủi ro và cách xử lý

| Rủi ro | Cách xử lý |
| --- | --- |
| **Lệch múi giờ** (đơn 23:30 VN = 16:30 UTC rơi sai ngày / tuần) | Mọi mốc kỳ đổi qua `vnDateRange` / `vietnamDayStartUtc`; phút trong ngày ở SQL cộng 420 rồi `% 1440` (VN không giờ mùa hè). Không dùng `CONVERT_TZ` (bảng múi giờ MySQL có thể trống), không dùng `DATE()` trên cột (mất index). Test biên 16:59:59.999Z / 17:00:00Z, Chủ Nhật → Thứ Hai, 31/12 → 01/01, tháng 2. |
| **Tiền** cộng sai / mất chính xác | `SUM` trên `DECIMAL(12,0)` trong MySQL, đọc `Prisma.Decimal`, so sánh % bằng Decimal; API trả chuỗi; web chỉ `formatVnd`. Test tổng 10 × `999999999999` ra đúng chuỗi `"9999999999990"`. |
| **Tỷ lệ > 100%** (giờ mở cửa đổi, sân ngừng giữa khoảng, dữ liệu lỗi) | Cả tử và mẫu theo trạng thái / giờ mở cửa **hiện tại** `[Q6]`; cắt phần ngoài giờ mở cửa trong SQL; kẹp `min(booked, cap)` khi ghép. Chấp nhận sai số: sân mới thêm giữa khoảng vẫn tính sức chứa đủ ngày (ghi chú dưới biểu đồ không cần ở bản 1). |
| **Phân quyền** | Router `noStore → requireAuth → requireRole(ADMIN)` trước `validate`; test 401 / 403 cho cả 4 API với CUSTOMER, STAFF; Nhân viên không có API thống kê. |
| **SQL injection** trong câu raw | Chỉ `$queryRaw` dạng tagged template, `Prisma.join` / `Prisma.sql` / `Prisma.empty`; `venueId` đã qua Zod; `range` là hằng 7 / 30. Cấm `Prisma.raw` / `$queryRawUnsafe` (review kiểm). |
| **Hiệu năng** khi dữ liệu lớn | Số câu cố định, chỉ quét theo khoảng `start_at` có index; test 10.000 đơn: trung vị 5 lần đo (sau 1 lần khởi động) < 1.000 ms / API trên MySQL 8.4 cài trực tiếp trên máy, không Docker `[Q-QA-06]`, và EXPLAIN không `ALL` trên `bookings`. Không cache phía máy chủ `[Q13]`. |
| **Tài khoản Quản lý demo** xem số liệu | Chỉ số tổng hợp + họ tên khách (không SĐT / email – không select hai cột này), giống quy tắc admin-bookings (họ tên luôn hiện, liên hệ che). Không có route ghi. `[Q11]` |
| **Index mới làm chậm / khoá lệch** huỷ, đặt sân | Hai index không có cột khoá ngoại đầu (bất biến ADR-0012 giữ nguyên); chạy lại `deadlock.int.test.ts`, test đồng thời huỷ / check-in / đặt sân hiện có sau migration. |
| **Lệch giờ máy khách** khi hiện "Cập nhật lúc" | Lấy `meta.serverTime`, không lấy `Date.now()`. |

## 6. Danh sách task

### Backend (9 task)
- [x] **BE-1** Migration `admin_dashboard_indexes`: `@@index([createdAt])`, `@@index([cancelledAt])` + ghi chú trong `schema.prisma`; `prisma generate`; chạy lại test khoá / đồng thời hiện có.
- [x] **BE-2** `REVENUE_STATUSES` trong `lib/bookingStatus.ts`; `dashboard.periods.ts` + test thuần (ngày, tuần Thứ Hai, tháng lịch, biên năm / tháng 2 / tuần vắt hai tháng, `occupancyRange`).
- [x] **BE-3** `dashboard.calc.ts` + test thuần: `comparePeriods` (prev 0, âm, < 1%, làm tròn xa 0), `hourAxis`, `capacityByHour` (mở 06:30, đóng 24:00, nhiều cụm khác giờ, khung không cụm nào mở), `buildOccupancy` (kẹp 100%, `null`, tổng).
- [x] **BE-4** `dashboard.schema.ts`, `dashboard.routes.ts`, `dashboard.controller.ts`, gắn `app.ts`; test schema (`venueId` "abc" / "1e1" / lặp / > INT, `range` "15" / "07" / thiếu → 7) và test quyền + `no-store` (401, 403 CUSTOMER / STAFF, 400, demo ADMIN 200).
- [x] **BE-5** `getRevenue` + `dashboard.revenue.int.test.ts`: AC-01.1 (750.000 ₫ / 2 đơn), bỏ `CANCELLED` / `PENDING`, đơn sân ngừng vẫn tính, đơn 23:00–24:00 Chủ Nhật thuộc tuần đó, 00:00 Thứ Hai thuộc tuần sau, lọc cụm, 404, tổng Decimal lớn.
- [x] **BE-6** `getToday` + test: 4 số (AC-02.1, `createdAt` / `cancelledAt` sát nửa đêm VN, lọc cụm), upcoming ≤ 5 / sắp xếp / bỏ `CHECKED_IN` và đơn đã bắt đầu, response không có `phone` / `email`.
- [x] **BE-7** `getOccupancy` + test: AC-03.1 (75%, trục 16 khung), phần giao 18:30–19:30, cắt ngoài giờ mở cửa, sân / cụm ngừng, đơn huỷ, kết thúc 24:00, cụm ngừng → `hasActiveCourts: false`, **đối chiếu SQL với hàm tham chiếu JS** trên 300 đơn ngẫu nhiên (hạt giống cố định).
- [x] **BE-8** `getOverdueTasks` + test; `dashboard.perf.int.test.ts`: tạo 10.000 đơn (`createMany`), 1 lần khởi động + 5 lần đo, trung vị mỗi API < 1.000 ms (chạy trên MySQL 8.4 cài trực tiếp trên máy, không Docker – `[Q-QA-06]`; ghi số đo), `EXPLAIN` không `type = ALL` trên `bookings`, đếm số câu SQL cố định (theo mẫu `*.query.int.test.ts`); Postman thư mục "Quản lý – Tổng quan".
- [x] **BE-9** Seed `seedDashboard.ts` + `seedDashboard.test.ts` + 3 tài khoản khách seed `khach3`…`khach5@demo.local`: thêm vào `SEED_USERS` **và** `SEED_ACCOUNT_EMAILS` (`seedUsers.test.ts` kiểm hai danh sách khớp); sửa `docs/api/README.md` câu "Tài khoản seed = 6 email" → 9 email + dòng ghi chú khach3–5 `[Q-QA-01]`.

### Frontend (8 task)
- [x] **FE-1** `features/admin-dashboard/types.ts`, `search-params.ts` (+ test đọc mềm `venueId` / `range`), `format.ts` (`compareText`, `periodCaption` + test: tăng / giảm / dưới 1% / không đổi / kỳ trước 0).
- [x] **FE-2** `api.ts`: 4 hook TanStack Query + key `["admin-dashboard", …]`, hook "Làm mới", xử lý 404 cụm (toast + bỏ `venueId`) + test.
- [x] **FE-3** `AdminDashboardPage` + `dashboard-header.tsx` (h1, Cập nhật lúc, Làm mới, ô cụm sắp đang hoạt động / ngừng), `app/admin/page.tsx` thay `ComingSoon` (Suspense + skeleton), trạng thái "Chưa có cụm sân".
- [x] **FE-4** `revenue-cards.tsx` (4 trạng thái, ghi chú "Tạm tính").
- [x] **FE-5** `today-stats.tsx` + `upcoming-list.tsx` (link `bookingId`, "Xem tất cả").
- [x] **FE-6** `occupancy-chart.tsx` + `occupancy-table.tsx` + ô khoảng: một DOM hai hướng, nhãn %, "Vắng", "Đóng cửa", bảng thay thế, rỗng / không sân / tải / lỗi; test Testing Library (đọc được "18:00 75%", nút "Xem dạng bảng" `aria-expanded`, không có cột nào > 100%).
- [x] **FE-7** `overdue-card.tsx` + `quick-links.tsx` (từ `ADMIN_NAV`, ≥ 44 px).
- [x] **FE-8** Test trang: một khối 500 các khối khác vẫn hiện; đổi cụm cập nhật URL và 3 khối (không gọi lại việc quá hạn); đổi khoảng chỉ gọi lại lấp đầy; "Làm mới" khoá khi đang tải; 375 px không cuộn ngang (kiểm class); `npm run lint`, `typecheck`, `test`, `build`.

## 7. Quyết định kiến trúc

Không có ADR mới: 4 API chỉ đọc, không khoá, không đổi luồng ghi. Hai index mới tuân thủ bất biến đã có của ADR-0012 / ADR-0009 (mục 3). Biểu đồ tự vẽ là lựa chọn cục bộ của một màn hình (mục 4.2); nếu bản 2 thêm thư viện biểu đồ cho nhiều màn hình thì ghi ADR khi đó.

## 8. Câu hỏi của Tech Lead (đã chốt 2026-11-26: mọi câu theo đề xuất)

- [x] **TL-1 – Gộp 1 API hay tách?** Đề xuất: **tách 4 API** theo khối (mục 2.0) để đúng BR-11 và đổi khoảng / cụm chỉ tải lại khối liên quan. Phương án khác: 1 API `GET /api/admin/dashboard?venueId&range` (5 câu SQL một request, nhưng một khối lỗi là cả trang lỗi).
- [x] **TL-2 – Mã lỗi cụm không tồn tại:** Đề xuất: `404 VENUE_NOT_FOUND` (đã có, lịch tổng đang dùng, web đã có `isVenueNotFound`) thay cho `NOT_FOUND` ở BR-08 / Q12 / bảng mã lỗi – sửa chữ trong requirements khi duyệt.
- [x] **TL-3 – Thêm 2 index `bookings(created_at)`, `bookings(cancelled_at)`?** Đề xuất: **thêm** (rẻ, không đụng bất biến khoá; không có thì 2 số "Mới đặt / Đã huỷ hôm nay" quét toàn bảng – 10.000 đơn vẫn < 50 ms nhưng tăng tuyến tính). Phương án khác: không thêm ở bản 1, ghi nợ kỹ thuật.
- [x] **TL-4 – Thư viện biểu đồ `[Q9]`:** Đề xuất: **tự vẽ bằng `div` + Tailwind** (mục 4.2). Phương án khác: `recharts@2.15.4` (nhiều tính năng hơn, ~100 KB gzip, cần đo kích thước client).
- [x] **TL-5 – Làm tròn % so sánh `[Q3]`:** Đề xuất: làm tròn số nguyên `ROUND_HALF_UP` (xa số 0); chiều tăng / giảm lấy theo số chính xác, nên +0,3% hiện "▲ dưới 1%" chứ không "Không đổi"; "Không đổi" chỉ khi bằng đúng.
- [x] **TL-6 – Khung giờ không cụm nào mở** (nhiều cụm khác giờ, có khoảng trống giữa trục): Đề xuất: vẫn hiện trên trục với chữ "Đóng cửa" (`rate: null`), không tính vào trung bình. Phương án khác: bỏ khung đó khỏi trục.
- [x] **TL-7 – Khối "Sắp diễn ra" `[Q8]`:** AC-02.2 lấy `startAt ≥ bây giờ`, nên đơn đã tới giờ mà khách chưa tới (chưa nhận sân) biến mất khỏi khối. Đề xuất: **giữ đúng AC** ở bản 1 (Nhân viên theo dõi ở `/staff`). Phương án khác: gồm cả đơn đang diễn ra chưa nhận sân (`endAt > bây giờ`), gắn nhãn "Chưa nhận sân".
- [x] **TL-8 – Ô chọn cụm tối đa 50 cụm** (pageSize tối đa của `/api/admin/venues`, giống lịch tổng TL-3): Đề xuất: chấp nhận ở bản 1; cụm ngoài 50 vẫn xem được qua `?venueId=`.
- [x] **TL-9 – Seed `[Q14]`:** Đề xuất: **3 tài khoản khách seed mới** (`khach3`…`khach5@demo.local`) làm chủ ~1.000–1.500 đơn rải tháng trước + tháng này, để không đụng số đơn / giới hạn 10 đơn sắp tới của `customer@` và `khach2@` mà các test seed khác đang dựa vào. Phương án khác: dùng `khach2@demo.local` (ít tài khoản hơn nhưng tài khoản này sẽ vượt giới hạn 10 đơn sắp tới).
- [x] **TL-10 – "Xem tất cả" của Sắp diễn ra:** Đề xuất: `/admin/bookings?from=<hôm nay>&to=<hôm nay>[&venueId=]` (danh sách mặc định sắp theo giờ bắt đầu); việc quá hạn link `/admin/tasks?due=overdue` (bộ lọc đã có) thay vì `/admin/tasks` trơn như AC-05.1.

## 9. Câu hỏi QA đã chốt (2026-11-26: mọi câu theo đề xuất của QA)

Nguồn: mục "Câu hỏi cho BA" trong [test-cases.md](test-cases.md).

| Mã | Chốt | Cập nhật ở |
| --- | --- | --- |
| Q-QA-01 | `khach3`…`khach5@demo.local` thuộc `SEED_ACCOUNT_EMAILS` (+ `SEED_USERS`); README "6 email" → 9 email + dòng ghi chú khach3–5 | 3.1, BE-9; requirements Q14 |
| Q-QA-02 | "Hôm nay" (4 số) và "Sắp diễn ra" **tính** đơn trên sân con / cụm đã ngừng, không nhãn riêng | 2.4; requirements BR-05 |
| Q-QA-03 | Ngưỡng "Vắng" so trên `rate` đã làm tròn (< 30); khung có sức chứa mà 0% là Vắng; "Đóng cửa" không Vắng | 4.2; requirements BR-06, AC-03.4 |
| Q-QA-04 | Tỷ lệ lấp đầy làm tròn số nguyên nửa lên; không có "dưới 1%" | 2.2; requirements BR-06 |
| Q-QA-05 | % so sánh lớn hiện đủ số có ngăn nghìn ("▲ 23.900% …"), không rút gọn | 4.1; requirements BR-04 |
| Q-QA-06 | Đo BR-13 trên MySQL 8.4 cài trực tiếp trên máy (không Docker): 1 lần khởi động + 5 lần, trung vị < 1.000 ms mỗi API, kèm `EXPLAIN` | 2.9, 5, BE-8; requirements BR-13 |
| Q-QA-07 | Khoảng chưa có đơn: vẫn hiện "Lấp đầy trung bình 0%" cạnh câu rỗng; "Chưa có sân con đang hoạt động" thì ẩn dòng trung bình | 4.1; requirements AC-03.6 |
| Q-QA-08 | Giữ BR-02 / BR-05 ở bản 1 ("n đơn" của thẻ doanh thu bỏ `PENDING`, "Đơn chơi hôm nay" tính `PENDING` – bản 1 không tạo `PENDING` nên luôn bằng nhau). **Ghi chú bản 2** (giữ chỗ VNPay): xem lại nhãn, ví dụ "n đơn đã xác nhận". Không đổi code | requirements BR-05 |

## 10. Ghi chú hiện thực Backend (2026-11-26)

Backend làm xong BE-1..BE-9. Các chỗ khác hoặc chi tiết hơn so với mục 2–3 (không đổi đường dẫn, quyền, mã lỗi):

| # | Chỗ | Thiết kế | Hiện thực | Lý do |
| --- | --- | --- | --- | --- |
| D-1 | SQL lấp đầy (2.5 bước 4) | `LEFT JOIN spans sp ON sp.cs < (h+1)·60 AND sp.ce > h·60`; `CAST(... AS UNSIGNED)`; `SELECT ${axisStart}`; cột `booking_parts` | Thêm `sp.ce > sp.cs` vào điều kiện nối; `CAST(... AS SIGNED)`; `SELECT CAST(${axisStart} AS SIGNED)`; bỏ cột `booking_parts` (không dùng) | Đơn nằm trọn ngoài giờ mở cửa nhưng cùng khung giờ với mốc mở / đóng (ví dụ mở 09:30, đơn 09:00–09:20) có `ce < cs` mà vẫn khớp 2 điều kiện cũ → cộng số âm; phép trừ trên UNSIGNED âm thì MySQL báo lỗi tràn. Kiểu cột của CTE đệ quy lấy theo vế đầu nên ép SIGNED cho chắc |
| D-2 | Response `occupancy` khi `hasActiveCourts: false` (2.5 bước 2) | `hasActiveCourts: false, hours: []` | Đủ khoá như ca có dữ liệu: `activeCourtCount: 0`, `hasBookings: false`, `hours: []`, `total: { bookedMinutes: 0, capacityMinutes: 0, rate: null }` | Web dùng một kiểu dữ liệu; `total.rate` kiểu `number \| null` (chỉ `null` khi sức chứa 0 – web ẩn dòng trung bình, Q-QA-07) |
| D-3 | Response `revenue` | `data.venueId` (ví dụ có lọc) | `venueId: null` khi không lọc cụm | Rõ ràng cho web |
| D-4 | Số câu SQL (2.9) | RV 1 (+1), TD 2 (+1), OC 2 (+1) | Đo bằng log query (TC-097, giống nhau giữa 1 và 1.000 đơn): RV **1** (+2 khi có `venueId`: `venues` + `courts`), TD **5** (câu 4 số + upcoming 4 câu vì Prisma đọc `court` / `venue` / `user` bằng câu `IN` riêng) (+2), OC **3** (`venues` + `courts` + câu tổng hợp) (+1 kiểm cụm), OT **1** | Prisma 7 không bật `relationJoins`, mỗi quan hệ lồng là một câu – vẫn cố định, không theo số đơn |
| D-5 | EXPLAIN doanh thu mọi cụm (2.9, TC-096) | `range` trên `bookings_start_at_idx` | Dữ liệu TC-095 (10.000 đơn chỉ trong 70 ngày): MySQL chọn `ALL` cho câu doanh thu **không lọc cụm** – khoảng quét 01/10 – 01/12 chiếm ≈ 87% bảng; thử thêm 40.000 đơn lịch sử năm 2025 (khoảng quét ≈ 18% bảng) MySQL **vẫn** chọn `ALL` vì câu cần `total_price`, `status` không có trong index `start_at` (tra index rồi đọc lại từng dòng đắt hơn quét bảng ở cỡ này). Câu vẫn đi được index (`possible_keys = bookings_start_at_idx`), thời gian 18 ms. Mọi câu khác `range` (xem bảng đo). Test TC-096 kiểm: chỉ câu RV mọi cụm được `ALL`, khi khoảng quét > 50% bảng và `possible_keys` có `bookings_start_at_idx` | **Cần chủ dự án chọn** (không chặn bước sau): (a) chấp nhận – thời gian đạt BR-13 với dư địa lớn, khi bảng lớn dần tới nhiều năm MySQL tự chuyển sang `range`; (b) thêm index phủ `bookings(start_at, status, total_price)` cho riêng câu này (migration mới, không đụng bất biến khoá ngoại). Backend đề xuất (a) |
| D-6 | EXPLAIN lấp đầy (2.9) | `c`, `v`: `eq_ref PRIMARY` | OC 30 ngày mọi cụm: MySQL có thể bắt đầu từ `venues` (bảng nhỏ, `ALL`) → `courts` `ref` → `bookings` `ref` trên `(court_id, start_at, …)`; các ca khác `eq_ref` | `bookings` vẫn đi index; `venues` chỉ vài chục dòng |
| D-7 | Quét tĩnh `$queryRawUnsafe` / `Prisma.raw` (TC-098) | `admin-dashboard/**` | Quét mọi file mã nguồn của module, **trừ** `*.test.ts` | Test EXPLAIN chạy lại câu đã log bằng `$queryRawUnsafe` (như các `*.query.int.test.ts` khác) |
| D-8 | Seed (3.1) | Xoá đơn khach3–5 rồi tạo lại, chạy sau các seed đơn khác | Xoá đơn khach3–5 **ở đầu** (trước seed đơn customer / khach2), tạo lại **ở cuối**; `existing` gồm cả đơn **đã huỷ** (ô "Trống" mẫu của khach2 / customer giữ trống); chỉ cụm seed đang hoạt động; mỗi sân mỗi ngày: ngày thường 2 đơn, cuối tuần 3–5, đơn đầu mỗi ngày quanh 18:00 → **1.468 đơn** (seed 3 lần liên tiếp đều 1.468, 0 đơn chồng giờ); `checkedInById` = `staff@`; đơn tương lai có `createdAt` rải trong 6 ngày trước hôm nay (chỉ 3–5 đơn chọn riêng có `createdAt` hôm nay) | Nếu xoá ở cuối, lần seed thứ hai các đơn mẫu của customer / khach2 (tạo lại theo giờ chạy) bị đơn tổng quan cũ chiếm giờ và bị bỏ. "2–5 đơn / sân / ngày" với 10 sân × 61 ngày cho ~2.100 đơn, vượt ~1.000–1.500 nên ngày thường giữ mức thấp |
| D-10 | Test cũ (TC-118 "không sửa") | Mọi test cũ pass không sửa | Sửa **một** test cũ: `people.query.int.test.ts` people TC-115 cố định danh sách index `bookings` tại bước people → thêm `bookings_created_at_idx`, `bookings_cancelled_at_idx` (kèm chú thích). Ý của test – migration people không chạm `bookings` – giữ nguyên | Danh sách index cố định thì mọi index mới đều làm test này đỏ; bất biến khoá ngoại vẫn kiểm ở people TC-116 và admin-dashboard TC-103 |
| D-9 | Test thêm | – | `dashboard.sql.test.ts` (unit `rawDecimal`: tổng vượt 2^53 đúng từng chữ số), `test/dashboardFixtures.ts` | Bắt đột biến "tiền đổi qua `Number`" (số tiền trong test tích hợp đều < 2^53 nên không bắt được) |

### 10.1 Hiệu năng (BR-13, TC-095) – MySQL 8.4.13 cài trực tiếp trên máy (Windows, không Docker)

10.002 đơn (10.000 đơn rải 70 ngày quanh N0 trên 20 sân / 4 cụm + 2 đơn sẵn có), 500 việc; 1 lần khởi động + 5 lần đo qua Supertest (gồm `requireAuth`), đơn vị ms:

| API | 5 lần đo | Trung vị |
| --- | --- | --- |
| RV | 26, 17, 19, 19, 19 | 19 |
| RV `venueId` | 17, 17, 16, 15, 15 | 16 |
| TD | 17, 15, 12, 14, 12 | 14 |
| TD `venueId` | 15, 17, 15, 15, 14 | 15 |
| OC 7 | 39, 42, 39, 39, 39 | 39 |
| OC 7 `venueId` | 19, 16, 19, 17, 15 | 17 |
| OC 30 | 213, 217, 204, 207, 209 | 209 |
| OC 30 `venueId` | 38, 40, 38, 37, 38 | 38 |
| OT | 6, 6, 7, 6, 6 | 6 |

EXPLAIN (bảng `bookings`): RV mọi cụm `ALL` (D-5); RV `venueId` `range bookings_court_id_start_at_end_at_status_idx`; TD: `playing` / `checked_in` `range bookings_start_at_idx` (có `venueId`: `range (court_id, start_at, …)`), `created` `range bookings_created_at_idx`, `cancelled` `range bookings_cancelled_at_idx`, upcoming `range bookings_start_at_idx`; OC `range` / `ref` trên `bookings_court_id_start_at_end_at_status_idx`, `hours` CTE ≤ 24 dòng.

### 10.2 Mutation test (TC-110) – `cd api && npx tsx scripts/mutate-dashboard.ts` (MUTATION_SET=dashboard), 2026-11-26: **30 / 30 bị bắt** (chạy lại sau sửa theo review 10.3: vẫn 30 / 30, số test đỏ từng đột biến không đổi; (14) nay thay `const used = Math.min(booked.get(hour) ?? 0, cap);`)

| Đột biến | Kết quả | Số test đỏ | File test bắt |
| --- | --- | --- | --- |
| (1) REVENUE_STATUSES thêm PENDING | Bị bắt | 2 test đỏ | dashboard.calc.test.ts, dashboard.revenue.int.test.ts |
| (2) bỏ lọc trạng thái doanh thu | Bị bắt | 2 test đỏ | dashboard.revenue.int.test.ts |
| (3) start_at <= t1 thay < | Bị bắt | 3 test đỏ | dashboard.revenue.int.test.ts |
| (4) bỏ + 420 (giờ VN) ở SQL lấp đầy | Bị bắt | 10 test đỏ | dashboard.occupancy.int.test.ts |
| (5) tuần bắt đầu Chủ Nhật | Bị bắt | 20 test đỏ | dashboard.periods.test.ts, dashboard.revenue.int.test.ts |
| (6) tháng trước = 30 ngày trước | Bị bắt | 18 test đỏ | dashboard.periods.test.ts, dashboard.revenue.int.test.ts |
| (7) scanTo = cuối tháng thay max(to) | Bị bắt | 2 test đỏ | dashboard.periods.test.ts, dashboard.revenue.int.test.ts |
| (8) làm tròn ROUND_HALF_EVEN (−4,5 → −4) | Bị bắt | 3 test đỏ | dashboard.calc.test.ts, dashboard.revenue.int.test.ts |
| (9) direction lấy theo changePercent đã làm tròn | Bị bắt | 2 test đỏ | dashboard.calc.test.ts, dashboard.revenue.int.test.ts |
| (10) kỳ trước 0 → changePercent 0 thay null | Bị bắt | 4 test đỏ | dashboard.calc.test.ts, dashboard.revenue.int.test.ts |
| (11) tiền đổi qua Number | Bị bắt | 3 test đỏ | dashboard.sql.test.ts, dashboard.revenue.int.test.ts |
| (12) bỏ GREATEST(s, open_min) | Bị bắt | 2 test đỏ | dashboard.occupancy.int.test.ts |
| (13) bỏ LEAST(…, close_min) | Bị bắt | 1 test đỏ | dashboard.occupancy.int.test.ts |
| (14) bỏ kẹp min(booked, cap) | Bị bắt | 2 test đỏ | dashboard.calc.test.ts, dashboard.occupancy.int.test.ts |
| (15) sức chứa đếm cả sân ngừng | Bị bắt | 4 test đỏ | dashboard.occupancy.int.test.ts |
| (16) không loại cụm ngừng | Bị bắt | 3 test đỏ | dashboard.occupancy.int.test.ts |
| (17) lấp đầy tính đơn CANCELLED | Bị bắt | 2 test đỏ | dashboard.occupancy.int.test.ts |
| (18) upcoming bỏ gte: now | Bị bắt | 1 test đỏ | dashboard.today.int.test.ts |
| (19) upcoming gồm CHECKED_IN | Bị bắt | 2 test đỏ | dashboard.today.int.test.ts |
| (20) take: 6 | Bị bắt | 1 test đỏ | dashboard.today.int.test.ts |
| (21) select thêm email / phone | Bị bắt | 1 test đỏ | dashboard.query.int.test.ts |
| (22) created đếm theo start_at | Bị bắt | 4 test đỏ | dashboard.today.int.test.ts |
| (23) cancelled không lọc cụm | Bị bắt | 1 test đỏ | dashboard.today.int.test.ts |
| (24) OT lte: now | Bị bắt | 1 test đỏ | dashboard.overdue.int.test.ts |
| (25) OT bỏ status ≠ DONE | Bị bắt | 1 test đỏ | dashboard.overdue.int.test.ts |
| (26) bỏ requireRole | Bị bắt | 3 test đỏ | dashboard.authz.int.test.ts |
| (27) bỏ noStore | Bị bắt | 45 test đỏ | dashboard.authz.int.test.ts |
| (28) validate đặt trước requireRole | Bị bắt | 2 test đỏ | dashboard.authz.int.test.ts |
| (29) 404 cụm không tồn tại đổi thành 200 rỗng | Bị bắt | 3 test đỏ | dashboard.authz.int.test.ts |
| (30) range mặc định 30 | Bị bắt | 8 test đỏ | dashboard.schema.test.ts, dashboard.occupancy.int.test.ts |

### 10.3 Sửa theo review (2026-11-26)

Theo "Quyết định sau review" trong `progress.md` (chủ dự án đồng ý). Không đổi đường dẫn, quyền, mã lỗi.

| # | Chỗ | Sửa | Shape response |
| --- | --- | --- | --- |
| M-1 | Seed `khach3/4/5@demo.local` | `SeedUser.demoLogin: false` → mỗi lần seed mật khẩu ngẫu nhiên mới (`seedPasswordOf`: 32 byte `crypto.randomBytes`, base64url, hash bcrypt 10, không in ra), vẫn ghi đè và tăng `token_version`. `DEMO_PASSWORD` chuyển sang `prisma/seedUsers.ts` (một nguồn). Test `prisma/seedUsers.test.ts`: chỉ khach3–5 `demoLogin: false`, `bcrypt.compare("Demo@12345", …)` sai với 3 tài khoản này (đúng với `customer@`), 20 lần sinh khác nhau, `seed.ts` hash theo `seedPasswordOf` và không log nó. README `docs/api/README.md` ghi khach3–5 không đăng nhập được | Không đổi |
| L-1 | Checklist deploy `docs/features/auth/design.md` 2.12 | Chạy `npm run db:seed` ngay sau khi deploy branch này; trước đó kiểm DB production đã có `khach3/4/5@demo.local` do người lạ đăng ký chưa | – |
| L-2 | Quét tĩnh TC-098 | Chuyển từ `dashboard.query.int.test.ts` sang unit `dashboard.static.test.ts` (không cần DB). Bắt thêm `Prisma?.raw`, `Prisma["raw"]` / `` Prisma[`raw`] ``, tham chiếu `Prisma.raw` không gọi, `import { raw }` / `{ raw as … }`, `const { raw } = Prisma`, `sql-template-tag`; bỏ chú thích dòng và khối; có test tự kiểm bộ quét (mẫu cấm phải bị bắt, chú thích / `$queryRaw` tagged template / `rawDecimal` không bị bắt) | – |
| Nên sửa 2 | `getRevenue` | Bỏ bảng `columns` (tuple `unknown`). `RevenueRow = Record<RevenueColumn, unknown>` với ``RevenueColumn = `${"" \| "prev_"}${PeriodKey}_${"amount" \| "count"}` `` (`dashboard.sql.ts`); `toPeriodItem(p, row)` đọc `` row[`${p.key}_amount`] `` / `` row[`prev_${p.key}_amount`] `` – sai tên cột là lỗi biên dịch | Không đổi |
| Nên sửa 3 | `api/src/lib/vnFormat.ts` `formatVnd` | Chuỗi số nguyên (kể cả `Prisma.Decimal` số nguyên) định dạng qua `BigInt` như `web/src/lib/format.ts`: `"99999999999999999"` đúng từng chữ số, `"-0"` → `0 ₫`. Test `vnFormat.test.ts` + 5 ca mới trong `web/src/lib/format.parity.test.ts` (`"-50000"`, `"-0"`, `" 120000 "`, 17 và 21 chữ số) | – (chỉ email) |
| Gợi ý | Hàm thời gian | `vnDateRange`, `weekStartOf` (từ `admin-bookings/adminBookings.view`) và `minutesToHhmm` (từ `pricing/pricing.calc`) chuyển về `src/utils/time.ts`; mọi module đổi import (không re-export), không đổi hành vi. `revenuePeriods` trả tuple `RevenuePeriods` 3 kỳ nên bỏ câu chặn `if (!today …)` | Không đổi |
| Gợi ý | `buildOccupancy` | Kẹp `bookedMinutes` từng khung ≤ `capacityMinutes` (trước: trả số chưa kẹp, chỉ `rate` và `total` dùng `min`). Nay `total.bookedMinutes = Σ hours[].bookedMinutes`, `percentOf` không cần `min` nữa | **Đổi giá trị** (khoá không đổi): `hours[].bookedMinutes` không còn > `capacityMinutes` (chỉ xảy ra khi dữ liệu lỗi có đơn chồng giờ). `rate`, `total` không đổi. Web hiện số giờ đã đặt theo khung (`occupancy-table.tsx`) – nay không bao giờ vượt sức chứa; không phải sửa web |

Mutation (14) đổi đoạn thay cho khớp mã mới (`const used = Math.min(booked.get(hour) ?? 0, cap);` → bỏ `Math.min`). Chạy lại `npx tsx scripts/mutate-dashboard.ts` sau mọi sửa: **30 / 30 bị bắt**, số test đỏ giống bảng 10.2. Kiểm: `npm run lint`, `npm run typecheck`, `npm test` (164 file, 3.047 test) pass; parity web `format.parity.test.ts` 89 pass.

## 11. Ghi chú hiện thực Frontend (2026-11-26)

Frontend làm xong FE-1..FE-8 (`web/src/features/admin-dashboard/`, `web/src/app/admin/page.tsx`). Không thêm thư viện biểu đồ (TL-4). Các chỗ khác hoặc chi tiết hơn so với mục 4 và Figma:

| # | Chỗ | Thiết kế / Figma | Hiện thực | Lý do |
| --- | --- | --- | --- | --- |
| F-1 | Toast "Không tìm thấy cụm sân, đang hiện tất cả" (4.5) | Mobile đáy màn hình, máy tính góc dưới phải | Dùng `Toaster` chung của web (`top-center`, `layout.tsx`) | Đổi vị trí chung ảnh hưởng mọi trang; sonner không đặt vị trí riêng cho từng toast. Chờ chủ dự án chọn có đổi vị trí chung không |
| F-2 | Nhãn giờ cột dọc (≥ 1024px) | "18:00" dưới mỗi cột | Hiện "18", phần ":00" `sr-only` (trình đọc màn hình vẫn đọc "18:00") ở **mọi** khổ ≥ 1024px (bỏ mở lại ":00" từ 1536px, xem 11.2); chữ % cột dọc 11px | Trang `/admin` có menu quản trị bên trái (Figma không vẽ menu): ở 1280px thẻ lấp đầy chỉ ~645px, seed có 19 khung (05:00–23:00) → "18:00" chồng lên nhau. Thanh ngang (< 1024px) và bảng thay thế vẫn "18:00" |
| F-3 | Màu chữ nhãn ô số "Hôm nay" và đầu bảng thay thế | `muted-foreground` #737373 trên nền `muted` | `text-neutral-600` (#525252) | axe `color-contrast`: #737373 trên #F5F5F5 chỉ ~4.3:1 (< 4.5:1) |
| F-4 | Bố cục máy tính | 1280 không menu: lấp đầy 800 / cột phải 400 | Lưới 3 cột trong vùng nội dung (cạnh menu): 2/3 | 1/3 | Cùng tỷ lệ 2:1; vì hẹp hơn nên vài nhãn ("Đơn chơi hôm nay", "Đơn đặt sân") xuống 2 dòng |
| F-5 | Thẻ Việc quá hạn "không có việc" | ui-design: cả thẻ là link | Có việc → cả thẻ là link `/admin/tasks?due=overdue`; 0 việc → thẻ thường (không link) | Link tới bộ lọc rỗng không có ích |
| F-6 | Ô chọn cụm, ô Khoảng | shadcn `Select` | Radix `Select` (shadcn) – axe báo `aria-hidden-focus` khi listbox ĐANG MỞ | Do Radix ẩn phần còn lại của trang bằng `aria-hidden` khi mở (focus bị giữ trong listbox); trang `/admin/pricing` có sẵn cũng báo y hệt – không phải lỗi mới của trang này |
| F-7 | Tiêu đề khối sắp diễn ra | "Sắp diễn ra" | "Sắp diễn ra hôm nay" | Theo Figma |
| F-8 | `formatVnd` (lib/format.ts) | `Number(amount)` | Chuỗi số nguyên định dạng qua `BigInt` | TC-127: tổng vượt `Number.MAX_SAFE_INTEGER` phải đúng từng chữ số. Thêm `formatHours` (phút → giờ "10,5") |
| F-9 | Token theme | `--chart-1`, `--chart-4` | Thêm `--chart-4-foreground` (#92400E, chữ % / "Vắng") | Không viết mã màu trong component |

**Đối chiếu Figma:** đọc 3 frame theo yêu cầu tiết kiệm lượt (gói Starter): `tong-quan/desktop` (`get_design_context`), `tong-quan/mobile` và `Thành phần (admin-dashboard)` (`get_screenshot`). Không hết lượt. 6 frame còn lại (loc-cum-bang/desktop, dang-tai ×2, loi-rong/desktop, rong-loi/mobile, chua-co-cum/mobile) **chưa đối chiếu trực tiếp**, dựng theo ui-design.md (chữ, trạng thái, vị trí đã ghi đủ ở đó). Icon dùng `lucide-react` (cùng bộ icon Figma), không tải tài sản từ Figma.

**Thử trình duyệt** (playwright-core + axe-core, `next start` + API riêng, seed demo, 375 × 812 và 1280 × 800): 53/55 kiểm tra đạt; 2 "không đạt" là F-6 (listbox đang mở). axe WCAG 2.1 AA 0 lỗi critical / serious ở: đang tải, có dữ liệu, bảng mở, lỗi một khối, chưa có cụm sân (cả hai khổ). Không cuộn ngang ở 375 (kể cả bảng mở); mọi link / nút trong `main` ≥ 44px; đúng một `h1`; thứ tự 375 doanh thu → việc quá hạn → hôm nay → sắp diễn ra → lấp đầy → truy cập nhanh; 1280 đúng 3 hàng; đổi khoảng chỉ gọi lấp đầy, đổi cụm không gọi việc quá hạn; 404 → toast + URL `/admin`; tham số sai bị bỏ; staff / customer thấy "Không có quyền"; chưa đăng nhập → `/login?next=/admin?venueId=2&range=30`.

### 11.1 Sửa theo review (2026-11-26)

Không đổi giao diện nhìn thấy, không đổi API gọi.

| # | Chỗ | Sửa |
| --- | --- | --- |
| Nên sửa 1 | `occupancy-chart.tsx` | Tách `RangeSelect` (ô Khoảng) và `OccupancyBody` (biểu đồ, chú thích, chú giải Vắng, nút + bảng thay thế); `OccupancyChart` chỉ chọn nhánh trạng thái. Trạng thái mở bảng vẫn ở `OccupancyChart` nên bảng không tự đóng khi khối tải lại |
| Gợi ý 4 | `lib/format.ts` | Thêm `formatDateRangeString(from, to)` ("23/11 – 29/11", vắt năm "28/12/2026 – 03/01/2027") và `formatMonthString` ("11/2026"), có test. `periodCaption`, `occupancyCaption` dùng hai hàm này; bỏ regex `DATE_STRING` lặp ở `features/admin-dashboard/format.ts` |
| Gợi ý 5 | `api.ts` | `occupancyKeyVenueId(key)` đặt cạnh `dashboardKeys` (kiểu tuple của key), `placeholderData` dùng nó thay `queryKey[2]`; test `api.test.ts` |
| Gợi ý 6 | `block-states.tsx` | Bỏ prop `className` không dùng của `DashboardCard` |
| Gợi ý 7 | `dashboard-title.tsx` | `DashboardTitle` (h1 "Tổng quan", không "use client") dùng ở `app/admin/page.tsx`, `admin-dashboard-page.tsx`, `dashboard-header.tsx` |
| Gợi ý 8 | `types.ts` | `UpcomingItem.status: "PENDING" \| "CONFIRMED"` (API chỉ lọc hai trạng thái này) |
| Gợi ý 9 | `use-dashboard-state.ts` | Tách `useVenueNotFoundFallback(venueId, range, blockErrors)`: toast một lần mỗi venueId, `replaceState` bỏ venueId, trả `venueMissing` |

### 11.2 Khu quản trị toàn màn hình (fix/admin-full-width, 2026-11-26)

Chủ dự án chọn cách 1: chỉ chỉnh bố cục, giữ nguyên màu, font, component, token.

| # | Chỗ | Figma (desktop 1280) | Hiện thực | Lý do |
| --- | --- | --- | --- | --- |
| W-1 | Khung `/admin/*` (`AdminShell`) | Frame 1280px, không vẽ menu | Bỏ `max-w-7xl` (1280px): menu trái bám mép trái, nội dung giãn hết phần còn lại, cả khung chặn ở 1920px (`max-w-[1920px]`, canh giữa trên màn rộng hơn). Menu lề `px-5` + mục `px-3` = 32px | Màn 1920px trước đây để trống ~640px hai bên. Dưới 1024px giữ nguyên Sheet "Mở menu" |
| W-2 | Header + footer khu riêng | `SiteHeader` 1280 | `/admin`, `/staff`, `/account`: khổ tới 1920px, lề `px-4 lg:px-8` → logo thẳng hàng icon menu, "Quản lý Demo" sát mép phải nội dung. Trang công khai (`/`, `/venues`, `/venues/[slug]`, `/booking`, `/login`, `/register`, pháp lý) giữ `max-w-5xl` như cũ | Header nằm ở layout gốc nên layout khu riêng không truyền prop lên được; `SiteWidthFrame` (client) đọc `usePathname()` – có giá trị khi render trên server nên không lệch hydrate. Hàm thuần `isWideAreaPath` / `siteWidthClass` (`components/layout/site-width.ts`) có test |
| W-3 | Trang trong khung admin | Nội dung rộng 1280 − lề | Bỏ `mx-auto max-w-6xl/7xl/[1280px]` ở Tổng quan, Đơn đặt sân, Lịch tổng, Công việc, Nhân viên, Khách hàng, Cụm sân, Bảng giá; lề `px-4 lg:px-8` | Tránh nội dung 1152px canh giữa giữa vùng 1680px (lệch so với header). Form hẹp (`/admin/venues/new`, `/admin/venues/[id]`) giữ khổ đọc dễ |
| W-4 | `/staff` (lịch sân hôm nay) | – | `max-w-[1920px]` thay `max-w-6xl`, lề `lg:px-8` | Lưới sân × giờ dùng được thêm bề ngang, thẳng hàng header khu riêng. `/staff/tasks` (danh sách) và `/account` (form) giữ khổ hẹp canh giữa |
| W-5 | Biểu đồ lấp đầy (F-2) | "18:00" | Cột dọc luôn "18" + ":00" `sr-only` | Ở 1920px trục giờ từng hiện "05:0006:0007:00…" dính nhau vì ":00" mở lại theo **khổ màn hình** (≥ 1536px) trong khi bề rộng cột phụ thuộc số khung (tới 19) và khung trang. Thanh ngang (< 1024px) và bảng thay thế vẫn "18:00" |

Thử trình duyệt (playwright-core + axe-core, `next start` + API riêng, seed demo) ở 375, 1024, 1280, 1920, 2560px: xem báo cáo trong PR.
