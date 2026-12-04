# Thiết kế: Trang chủ, tìm sân, chi tiết cụm sân

- **Slug:** `venue-browse`
- **Trạng thái:** Đã duyệt (2026-11-09; Q1–Q15 và TL-1..TL-11 chốt theo đề xuất). **Cập nhật 2026-11-11:** theo Q-QA-01..13 (cuối [test-cases.md](test-cases.md), chốt theo đề xuất của QA) và quyết định Figma trong [ui-design.md](ui-design.md); các chỗ đổi ghi `[Q-QA-n]`
- **Yêu cầu:** [requirements.md](requirements.md) (Q1–Q15, Q3b, Q7b chưa duyệt; thiết kế theo **đề xuất mặc định**, chỗ ghi `[Qn]` phụ thuộc đề xuất đó)
- **Google Doc:** không dùng
- **Giao diện:** [ui-design.md](ui-design.md) (sau bước Figma) – **Trang chủ** và **Chi tiết cụm sân** thuộc 5 màn hình chính cần Figma; `/venues` dựng thẳng bằng shadcn/ui
- **ADR mới:** [ADR-0006](../../adr/0006-trang-cong-khai-isr-va-du-lieu-tuoi.md) (trang công khai: HTML render trên server có cache, lưới giờ tươi phía trình duyệt; server Next gọi API bằng khoá nội bộ có hạn mức riêng)

## 1. Tóm tắt giải pháp

Thêm module backend `browse` với 5 route **công khai, chỉ đọc** tách khỏi `/api/admin/*` (venues TL-3): danh sách môn, danh sách cụm (lọc môn / từ khoá / giá / giờ trống, phân trang 12), chi tiết cụm theo slug (sân con hiển thị + bảng giá đã gom ngày + "giá từ"), lưới giờ trống 1 cụm × 1 ngày (ô 30 phút, 4 trạng thái, không lộ người đặt) và danh sách slug cho sitemap. Mọi phép tính là **hàm thuần** dùng lại `calcPriceFromRules` / `findGaps` / `isWithinHours` / `overlaps`; mỗi request tối đa 3 câu truy vấn (không N+1). **Không cần migration** `[Q1]`. Frontend: `/`, `/venues`, `/venues/[slug]` là Server Component có metadata, Open Graph, canonical, JSON-LD, sitemap; `/venues/[slug]` dùng ISR 300 giây, còn lưới giờ là client component gọi API bằng TanStack Query (luôn tươi, `no-store`).

## 2. API

Quy ước chung:
- Không `requireAuth`: khách vãng lai và mọi vai trò nhận cùng dữ liệu (BR-01, `[Q7b]`). Không đọc cookie, không trả cờ nội bộ (`isActive`, `createdAt`), không trả thông tin người đặt (BR-10). Chỉ `GET`; không có route ghi.
- Mọi query / params qua `validate(schema, "query" | "params")`; controller đọc `req.validated` (BR-15).
- **"Sân con hiển thị"** (BR-02) = `court.isActive && venue.isActive && sport.isActive`. Một `where` dùng chung trong service: `visibleCourtWhere(sportId?) = { isActive: true, sport: { isActive: true, ...(sportId && { id: sportId }) } }`. **"Cụm hiển thị"** = `venue.isActive && courts.some(visibleCourtWhere())`.
- Tiền trong response là **chuỗi Decimal** (`"120000"`), `null` khi chưa có giá – giống pricing TL-9. Giờ là `HH:mm` giờ Việt Nam, `24:00` giữ nguyên (ADR-0004). Ngày là `yyyy-MM-dd` theo giờ Việt Nam.
- Router mount trong `app.ts` (thay dòng chú thích "Bước 4"): `app.use("/api/sports", publicSportRouter)`, `app.use("/api/venues", publicVenueRouter)`, `app.use("/api/sitemap", sitemapRouter)`. Không đụng `/api/admin/sports` (khác tiền tố).
- **Cache-Control** (middleware nhỏ `cacheControl(value)` trong `browse.routes.ts`): response 200 của danh sách môn / cụm / chi tiết / sitemap `public, max-age=60`; lưới giờ `no-store` (AC-04.8). **Mọi response lỗi** (400, 404, 429, 500) của 5 route công khai trả `Cache-Control: no-store` tường minh `[Q-QA-11]` – tránh CDN cache 404 / 429 sau này. Cách làm:
  - Middleware `noStore` gắn **đầu** mỗi router công khai (trước `validate`) đặt `Cache-Control: no-store` → lỗi 400 từ `validate`, 404 / 500 qua `errorHandler` đều mang header này.
  - Chỉ khi thành công, controller ghi đè bằng helper `sendJson(res, body, cache)` (`cache` = `"public, max-age=60"` hoặc `"no-store"`) ngay trước `res.json`. Không đặt `public` ở middleware (lỗi phát sinh sau đó sẽ mang nhầm header).
  - 429 do `globalLimiter` trả **trước** router: handler 429 trong `createRateLimiter` thêm `res.set("Cache-Control", "no-store")` (áp cho mọi route, vô hại).
  - Test: 200 đúng giá trị; 400 / 404 / 429 có `no-store`, không có `public` / `max-age`. Server Next tự cache bằng `fetch(..., { next: { revalidate } })` (mục 4.1), header này chỉ có tác dụng khi trình duyệt gọi trực tiếp.
- **Rate limit:** dùng `globalLimiter` chung (BR-15, 300 / 15 phút / IP người dùng). Thêm một quy tắc cho request **render của server Next** – xem 2.8 và ADR-0006.

| Method | Đường dẫn | Quyền | Mô tả | User story |
| --- | --- | --- | --- | --- |
| GET | `/api/sports` | Công khai | Môn đang hoạt động có ≥ 1 sân con hiển thị `[TL-6]` (ô chọn môn) | US-01, US-02 |
| GET | `/api/venues` | Công khai | Danh sách cụm hiển thị: lọc `sport`, `q`, `minPrice`/`maxPrice`, `date`+`time`; sắp `name` hoặc `newest`; phân trang (trang chủ dùng `?sort=newest&pageSize=6`) | US-01, US-02 |
| GET | `/api/venues/:slug` | Công khai | Chi tiết cụm + sân con hiển thị + bảng giá đã gom ngày + giá từ | US-03, US-05 |
| GET | `/api/venues/:slug/availability` | Công khai | Lưới ô 30 phút của mọi sân con hiển thị trong cụm cho 1 ngày | US-04 |
| GET | `/api/sitemap/venues` | Công khai | `slug` + `updatedAt` của mọi cụm hiển thị (cho `app/sitemap.ts`) | US-05 |

### 2.1 Schema Zod (`browse.schema.ts`)

Bản cho web nằm ở `web/src/features/browse/search-params.ts` (lọc **mềm**: bỏ tham số sai thay vì báo lỗi, AC-02.6); API thì **chặt** (400). Hai bên dùng chung hằng số (`PAGE_SIZE = 12`, `MAX_DAYS_AHEAD = 13`, mốc giá) và có test cùng bộ ca (`browse.parity.test.ts` phía web, như `venues.parity.test.ts`).

| Trường | Ràng buộc | Thông báo (400 `BAD_REQUEST`, `details[].field`) |
| --- | --- | --- |
| `sport` | `z.coerce` số nguyên 1..`MAX_INT_ID`, tuỳ chọn | "Môn không hợp lệ" |
| `q` | `toNfc` + trim, rỗng → bỏ; 2–100 ký tự `[Q3b]` | "Từ khoá cần từ 2 đến 100 ký tự" |
| `minPrice`, `maxPrice` | `z.coerce` số nguyên 0..10.000.000, bội số 1.000, tuỳ chọn; refine `minPrice ≤ maxPrice` | "Khoảng giá không hợp lệ" |
| `date` | `browseDateSchema`: regex `^\d{4}-\d{2}-\d{2}$`, là ngày có thật (chặn `2026-02-30`), nằm trong `[hôm nay VN, hôm nay VN + 13]` (BR-07, `[Q6]`) | "Chỉ xem được từ hôm nay đến 13 ngày tới" |
| `time` | regex `^([01]\d\|2[0-3]):(00\|30)$` | "Giờ phải là mốc 00 hoặc 30 phút" |
| `date` + `time` (list) | refine: có `time` thì phải có `date`. Có `date` mà không có `time` → không lọc (web chỉ dùng `date` để gắn vào link) | "Vui lòng chọn ngày" (field `date`) |
| `page` | `z.coerce` số nguyên 1..`MAX_PAGE` (10.000), mặc định 1 | "Số trang không hợp lệ" |
| `pageSize` | `z.coerce` số nguyên 1..12, mặc định 12 `[Q11]` | "Số cụm mỗi trang cần từ 1 đến 12" |
| `sort` | `enum ["name", "newest"]`, mặc định `name` | "Cách sắp xếp không hợp lệ" |
| `:slug` | `SLUG_PATTERN` + 3–100 ký tự (dùng lại từ `venue.schema.ts`), **không** `toLowerCase` (URL phân biệt hoa thường) | "Đường dẫn không hợp lệ" |

`browseDateSchema` đọc "hôm nay" lúc parse (`Date.now()`); test dùng `vi.useFakeTimers`. Hàm ngày mới đặt trong `utils/time.ts` (bước 5, 7 dùng lại):

```ts
vietnamDateString(at: Date): string                 // "2026-11-12" theo giờ VN
addDaysToDateString(date: string, days: number): string
vietnamDayStartUtc(date: string): Date              // 00:00 giờ VN của ngày đó, dạng UTC (= date 00:00Z − 7h)
dayOfWeekOfDateString(date: string): number         // 0 = Chủ nhật … 6 = Thứ 7 (Date.UTC(...).getUTCDay())
isRealDateString(date: string): boolean             // khứ hồi qua Date.UTC giữ nguyên y/m/d
```

### 2.2 Hàm thuần (`browse.calc.ts`, test `browse.calc.test.ts`)

Làm việc trên phút trong ngày (0–1440) và `Date` truyền vào; không đụng DB, không gọi `new Date()` (nhận `now`).

```ts
type RuleRow = { dayOfWeek: number; startTime: string; endTime: string; pricePerHour: Prisma.Decimal };

// BR-06. Giá mỗi giờ thấp nhất trong các khung có phần nằm trong giờ mở cửa
// (rule.start < close && rule.end > open), mọi ngày trong tuần. null khi không có khung nào.
minPriceWithinHours(rules: RuleRow[], open: number, close: number): Prisma.Decimal | null

// BR-08, [Q9]. Bảng giá công khai của 1 sân con: cắt khung về [open, close), bỏ khung nằm ngoài,
// sắp theo giờ; gom các ngày có danh sách khung giống hệt nhau; thứ tự nhóm theo ngày đầu tiên,
// Thứ 2 → Chủ nhật. Ngày không có khung nào → nhóm có slots [] (web hiện "Chưa nhận đặt").
// `days` sắp theo DAY_ORDER (1,2,3,4,5,6,0), ví dụ [6,0]. API KHÔNG trả nhãn; nhãn do web tạo (dưới).
groupPriceTable(rules: RuleRow[], open: number, close: number):
  Array<{ days: number[]; slots: Array<{ startTime: string; endTime: string; pricePerHour: string }> }>

// BR-04, [Q4]. Sân con còn trống trọn khung [start, start + 60) ngày đó không:
// trong giờ mở cửa (isWithinHours), khung giá phủ kín (calcPriceFromRules ≠ null), start > now,
// không trùng (overlaps) đơn nào trong `bookings` (đã lọc bỏ CANCELLED ở câu truy vấn).
isCourtFreeFor(args: { rules: PricedSlot[]; open: number; close: number;
  slotStartUtc: Date; slotEndUtc: Date; startMinute: number; now: Date;
  bookings: Array<{ startAt: Date; endAt: Date }> }): boolean

// BR-09. Ô 30 phút từ open tới close (ô cuối bắt đầu close − 30). Trạng thái ưu tiên:
// PAST (ô bắt đầu ≤ now) → BOOKED (overlaps một đơn) → UNAVAILABLE (ô chạm khoảng findGaps)
// → AVAILABLE.
buildCourtCells(args: { dayStartUtc: Date; open: number; close: number; rules: Slot[];
  bookings: Array<{ startAt: Date; endAt: Date }>; now: Date }):
  Array<{ start: string; status: "AVAILABLE" | "BOOKED" | "UNAVAILABLE" | "PAST" }>
```

**Nhãn nhóm ngày** `[Q-QA-05]` – hàm thuần `priceGroupLabel(days)` ở web (`features/browse/price-groups.ts`, test TC-115), áp lên `days` của `groupPriceTable`:
1. Đủ 7 ngày → **"Cả tuần"**.
2. Còn lại: sắp theo `DAY_ORDER` (Thứ 2 → Chủ nhật, **không** vòng Chủ nhật → Thứ 2), tách thành các đoạn ngày liên tiếp. Đoạn 1 ngày → "Thứ 4"; đoạn **2 ngày** → nối ", " ("Thứ 7, Chủ nhật"); đoạn **≥ 3 ngày** → "ngày đầu – ngày cuối" ("Thứ 2 – Thứ 6"). Các đoạn nối với nhau bằng ", ".
3. Ví dụ: `[1,2,3,4,5]` "Thứ 2 – Thứ 6"; `[6,0]` "Thứ 7, Chủ nhật"; `[1,3,5]` "Thứ 2, Thứ 4, Thứ 6"; `[1,2,3,5]` "Thứ 2 – Thứ 4, Thứ 6"; `[1,2,5,6]` "Thứ 2, Thứ 3, Thứ 6, Thứ 7"; `[0,1]` "Thứ 2, Chủ nhật". Tên ngày dùng `dayLabel` của `features/pricing/days.ts`.

Ghi chú: `UNAVAILABLE` dùng `findGaps(rulesCuaNgay, open, close)` một lần cho mỗi sân rồi `overlaps` từng ô với các khoảng hở (O(ô + khung)), không gọi `calcPriceFromRules` 48 lần. Ô của ngày `date` có thời điểm UTC = `vietnamDayStartUtc(date) + phút × 60.000`. Ca test bắt buộc: `closeTime = 24:00` (ô cuối `23:30`), đơn `18:00–19:30` phủ 3 ô, đơn chạm mép `19:30` không phủ ô `19:30`, đơn `CANCELLED` không tính (lọc ở truy vấn – test tích hợp), `now = 14:10` → ô `14:00` PAST, ô `14:30` theo trạng thái thật, khung giá có khoảng hở `11:00–13:00` → 4 ô UNAVAILABLE, khung "ngoài giờ mở cửa" không tạo thêm ô.

### 2.3 `GET /api/sports`
- **200:** `{ data: [{ id, name }] }` – môn `isActive` **và** có ≥ 1 sân con hiển thị `[TL-6]`, sắp theo `name`. `Cache-Control: public, max-age=60`.

### 2.4 `GET /api/venues` (US-01, US-02)
- **Query:** `sport?`, `q?`, `minPrice?`, `maxPrice?`, `date?`, `time?`, `page`, `pageSize`, `sort` (2.1).
- **200:**
  ```json
  { "data": [{ "id": 1, "slug": "clb-pickleball-sao-mai", "name": "CLB Pickleball Sao Mai",
      "address": "…", "openTime": "06:00", "closeTime": "23:00",
      "sports": [{ "id": 2, "name": "Pickleball" }], "fromPrice": "120000",
      "freeCourtsTonight": 3 }],
    "meta": { "page": 1, "pageSize": 12, "total": 3, "totalPages": 1,
      "availableSlot": { "date": "2026-11-12", "start": "18:00", "end": "19:00" },
      "truncated": false } }
  ```
  - `meta.truncated` (review TH-3): `true` khi có lọc giá / giờ trống và số cụm khớp `q` + `sport` vượt `MAX_BROWSE_CANDIDATES` (500) – kết quả (kể cả `total`) chỉ tính trên 500 cụm đầu theo thứ tự sắp xếp. Luôn `false` khi không lọc giá / giờ (phân trang trong DB, `total` chính xác). Web có thể hiện "Kết quả có thể chưa đầy đủ, hãy thêm từ khoá hoặc môn".
  - `meta.availableSlot` `[Q-QA-09]`: khung **thực sự dùng để lọc** giờ trống (`end = start + AVAILABILITY_FILTER_MINUTES` = 60, `time=23:30` → `end: "24:00"`), `null` khi không lọc giờ. Web dựng dòng tóm tắt "Còn trống 18:00 – 19:00, 12/11/2026" từ trường này (không tự cộng 60 phút), nên câu luôn khớp điều kiện API.
  - `sports`: mọi môn có sân con hiển thị của cụm (nhãn trên thẻ), sắp theo tên. `fromPrice` (BR-06): chỉ xét sân con đúng môn khi có `sport`.
  - `page` lớn hơn `totalPages` → API **trả trang cuối** và `meta.page` là trang thực trả (AC-02.6). `total = 0` → `data: []`, `meta.page = 1`, `totalPages = 0`.
- **Hai nhánh (review TH-2, TH-3):**
  - **Không lọc giá và không lọc giờ trống** (không có `minPrice`/`maxPrice`, không đủ `date` + `time`): `venue.count({ where })` → kẹp trang → `venue.findMany({ where, select, orderBy, skip: (trangThực − 1) × pageSize, take: pageSize })`. Không nạp ứng viên vào bộ nhớ; `total = 0` thì bỏ câu `findMany`. "Giá từ" chỉ tính cho cụm của trang đó.
  - **Có lọc** – như mô tả dưới đây (trần 500 ứng viên). Code: `listVenues` chỉ điều phối; `filterByPrice(candidates, minPrice, maxPrice)` và `filterByAvailability(candidates, date, time, now)` → `{ matched, availableSlot }`.
- **Truy vấn khi có lọc (tối đa 2 câu, không N+1):**
  1. `venue.findMany` – `where: { isActive: true, courts: { some: visibleCourtWhere(sport) }, OR q: [name contains, address contains] }` (`escapeLike` – chuyển từ `venue.service.ts` sang `lib/like.ts` để hai module dùng chung), `select` cột công khai + `courts: { where: visibleCourtWhere(), select: { id, sportId, sport: { id, name }, priceRules: { select: { dayOfWeek, startTime, endTime, pricePerHour } } } }`, `orderBy` `[{ name: "asc" }, { id: "asc" }]` hoặc `[{ createdAt: "desc" }, { id: "desc" }]`, `take: MAX_BROWSE_CANDIDATES + 1` (500). Prisma nạp quan hệ bằng câu `IN (...)` theo lô, không theo từng cụm.
  2. Chỉ khi có `date` + `time`: tính `slotStartUtc`, `slotEndUtc = +60 phút`; nếu `slotStartUtc ≤ now` → không cụm nào khớp, bỏ câu 2. Ngược lại lọc trong bộ nhớ các sân con có thể trống (giờ mở cửa + khung giá ngày `dayOfWeekOfDateString(date)`), rồi **một** câu `booking.findMany({ where: { courtId: { in: ids }, status: { in: HOLDING_STATUSES }, startAt: { lt: slotEndUtc }, endAt: { gt: slotStartUtc } }, select: { courtId, startAt, endAt } })` – đi đúng index `bookings(court_id, start_at, end_at)`.
  3. Trong bộ nhớ: `minPriceWithinHours` → lọc giá (cụm `fromPrice = null` bị loại khi có `minPrice`/`maxPrice`, AC-02.3) → lọc giờ trống (`isCourtFreeFor` cho ít nhất 1 sân đúng môn) → giữ thứ tự câu 1 → cắt trang.
  - Vượt 500 ứng viên (chỉ nhánh có lọc): ghi log cảnh báo (không log query người dùng), trả kết quả từ 500 cụm đầu kèm `meta.truncated: true` – giới hạn đã biết của bản 1 (mục 5.1).
  - `HOLDING_STATUSES = [PENDING, CONFIRMED, CHECKED_IN]` (`browse.service.ts`) là định nghĩa "đơn còn giữ chỗ" dùng chung cho lọc giờ trống (2.4) và lưới giờ (2.6).
  - `q` và `sort=name` dựa vào collation `utf8mb4_unicode_ci` của bảng: "binh minh" khớp "Bình Minh" (không phân biệt dấu); "d"/"đ" và vị trí "Đ" khi sắp A→Z theo collation, không theo từ điển tiếng Việt – giới hạn đã biết `[Q-QA-06]` (5.1).
- **Mở rộng ở ui-polish đợt 3 – `freeCourtsTonight`:** mỗi cụm thêm `freeCourtsTonight` (số nguyên | `null`) = số sân con còn ít nhất một khoảng trống liền 60 phút, bắt đầu ở mốc 30 phút, trong khung 17:00–22:00 giờ VN của hôm nay (giao giờ mở cửa), bắt đầu sau bây giờ (làm tròn lên mốc kế tiếp); chỉ đếm sân đúng môn khi có `sport`; đơn `CANCELLED` không chiếm chỗ. `null` khi không còn khoảng 60 phút nào (quá 21:00, hoặc cụm đóng cửa trước 18:00); `0` khi còn khung nhưng mọi sân kín. Khoảng chạm phần chưa có giá của hôm nay không tính là trống (giống ô `UNAVAILABLE` của lưới giờ trống; chủ dự án chọn 2026-11-28), dùng khung giá đã nạp cùng cụm nên không thêm câu truy vấn. Code: `tonightStarts`, `countFreeCourtsTonight` (`browse.calc.ts`), `tonightCounts` (`browse.service.ts`). Thêm đúng **1 câu** `bookings` (`court_id IN (...)`, `HOLDING_STATUSES`, 3 cột) cho cả trang kết quả, bỏ qua khi không cụm nào còn khung. Chi tiết: `docs/features/ui-polish/design-wave3.md` mục 1.
- **Lỗi:** 400 `BAD_REQUEST` (2.1), 429 `TOO_MANY_REQUESTS`.

### 2.5 `GET /api/venues/:slug` (US-03, US-05)
- **200:**
  ```json
  { "data": { "id": 1, "slug": "…", "name": "…", "address": "…", "description": "Dòng 1\nDòng 2",
      "openTime": "06:00", "closeTime": "23:00", "updatedAt": "2026-11-09T03:00:00.000Z",
      "fromPrice": "120000", "sports": [{ "id": 2, "name": "Pickleball" }],
      "courts": [{ "id": 5, "name": "Sân 1", "sport": { "id": 2, "name": "Pickleball" },
        "fromPrice": "120000",
        "priceTable": [{ "days": [1,2,3,4,5], "slots": [{ "startTime": "06:00", "endTime": "17:00", "pricePerHour": "120000" }] },
                       { "days": [6,0], "slots": [ … ] }] }] } }
  ```
  - `courts`: chỉ sân con hiển thị, sắp theo tên môn rồi tên sân (`Intl.Collator("vi", { numeric: true })` – "Sân 2" trước "Sân 10"). Rỗng khi cụm đang hoạt động nhưng không có sân con hiển thị (AC-03.4, `[Q2]`).
  - `description` trả nguyên văn bản (đã lưu NFC); web tự hiển thị dạng văn bản thuần (BR-12).
- **Truy vấn:** 1 câu `venue.findFirst({ where: { slug, isActive: true }, select: … courts: { where: visibleCourtWhere(), … priceRules } })`.
- **Lỗi:** 400 `BAD_REQUEST` (slug sai định dạng); 404 `VENUE_NOT_FOUND` "Không tìm thấy cụm sân" (không có / ngừng hoạt động / slug cũ – `[Q13]`).

### 2.6 `GET /api/venues/:slug/availability?date=yyyy-MM-dd` (US-04)
- **Query:** `date` bắt buộc (`browseDateSchema`). Mỗi lần gọi đúng 1 cụm × 1 ngày (BR-15).
- **200** (`Cache-Control: no-store`):
  ```json
  { "data": { "date": "2026-11-12", "slotMinutes": 30, "openTime": "06:00", "closeTime": "23:00",
      "generatedAt": "2026-11-12T07:10:00.000Z",
      "courts": [{ "id": 5, "name": "Sân 1", "sportId": 2,
        "cells": [{ "start": "06:00", "status": "PAST" }, { "start": "18:00", "status": "BOOKED" }, …] }] } }
  ```
  Không có mã đơn, người đặt, giá đơn (BR-10). `courts` cùng thứ tự với 2.5. Cụm không có sân con hiển thị → `courts: []`.
- **Truy vấn (2 câu):** (1) `venue.findFirst` theo slug + đang hoạt động, kèm sân con hiển thị và `priceRules` **chỉ của `dayOfWeek` ngày đó**; (2) `booking.findMany({ courtId in ids, status in [PENDING, CONFIRMED, CHECKED_IN], startAt < dayStart + close, endAt > dayStart + open }, select { courtId, startAt, endAt })`. Sau đó `buildCourtCells` cho từng sân. Không transaction, không khoá: chỉ đọc, kết quả là ảnh chụp tại thời điểm gọi; bước 5 kiểm tra lại dưới khoá dòng sân (ADR-0001).
- **Lỗi:** 400 `BAD_REQUEST` (ngày sai / ngoài 14 ngày); 404 `VENUE_NOT_FOUND`.
  - Ngày sai / ngoài 14 ngày (gợi ý 14): phần tử `details` có thêm `today` – ngày hôm nay giờ VN theo đồng hồ API (`yyyy-MM-dd`), để web chuyển lưới về đúng "hôm nay" khi đồng hồ máy khách lệch:
    ```json
    { "error": { "code": "BAD_REQUEST", "message": "Dữ liệu không hợp lệ",
        "details": [{ "field": "date", "message": "Chỉ xem được từ hôm nay đến 13 ngày tới", "today": "2026-11-12" }] } }
    ```
    Thiếu `date` → `details: [{ field: "date", message: "Vui lòng chọn ngày" }]` (không có `today`). Chỉ áp dụng cho `/availability`; `GET /api/venues?date=` giữ `details` như cũ. Cơ chế: issue Zod `custom` có `params` → middleware `validate` chỉ đưa các khoá trong danh sách cho phép `ALLOWED_DETAIL_PARAMS` (hiện chỉ `today`, giá trị chuỗi / số / boolean) vào phần tử `details`; khoá khác bị bỏ, không đặt dữ liệu nội bộ vào `params`.

```mermaid
sequenceDiagram
    participant B as Trình duyệt (TanStack Query)
    participant N as Next (proxy.ts + rewrites)
    participant A as API browse
    participant D as MySQL
    B->>N: GET /api/venues/:slug/availability?date=2026-11-12
    N->>A: chuyển tiếp + x-internal-key + x-client-ip (CAO-1)
    A->>A: globalLimiter theo IP người dùng; validate params + query
    alt date sai / ngoài 14 ngày
        A-->>B: 400 BAD_REQUEST (details)
    else hợp lệ
        A->>D: SELECT venue (slug, is_active) + courts hiển thị + price_rules của thứ đó
        alt không có / ngừng hoạt động
            A-->>B: 404 VENUE_NOT_FOUND
        else có
            A->>D: SELECT court_id, start_at, end_at FROM bookings WHERE court_id IN (...) AND status <> CANCELLED AND start_at < closeUtc AND end_at > openUtc
            A->>A: buildCourtCells (PAST → BOOKED → UNAVAILABLE → AVAILABLE)
            A-->>B: 200 { data } + Cache-Control no-store
        end
    end
```

```mermaid
sequenceDiagram
    participant S as Server Next (/venues, force-dynamic)
    participant A as API browse
    participant D as MySQL
    S->>A: GET /api/venues?sport=2&date=2026-11-12&time=18:00&page=1 (+ khoá + IP người dùng)
    A->>D: (1) venues hiển thị + courts hiển thị + price_rules (lọc sport, q)
    A->>A: slot 18:00–19:00 VN đã qua? → có: kết quả rỗng
    A->>A: lọc sân có giờ mở cửa + khung giá phủ kín khung đó
    A->>D: (2) bookings chưa huỷ trùng khung của các sân đó (1 câu IN)
    A->>A: fromPrice, lọc giá, lọc giờ trống, cắt trang (giữ thứ tự câu 1)
    A-->>S: 200 { data, meta }
```

### 2.7 `GET /api/sitemap/venues`
- **200:** `{ data: [{ slug, updatedAt }] }` – mọi cụm hiển thị (BR-02, `[Q2]`), sắp theo `slug`, `take: 5000`. `updatedAt` là của bảng `venues` (đổi giá / sân con không làm đổi – chấp nhận, `[TL-9]`).

### 2.8 Rate limit cho request render của server Next (ADR-0006)

Trang ISR (`/venues/[slug]`) và `sitemap.ts` **không được đọc `headers()`** (đọc là trang thành động, mất ISR), nên không có IP người dùng để gửi. Khi đó API thấy IP của server Next cho mọi lần render; với 300 / 15 phút, sitemap + render lại hàng loạt trang có thể chạm giới hạn và làm cả web công khai báo lỗi.

Sửa `middlewares/rateLimit.ts`:
- `clientKey` trả khoá riêng `"internal-render"` khi **khoá nội bộ đúng và không có `x-client-ip`** (hiện đang rơi về `req.ip`).
- `globalLimiter` dùng `limit` dạng hàm: khoá `"internal-render"` → `INTERNAL_RENDER_LIMIT = 3000` / 15 phút; còn lại 300 như cũ. Không bỏ qua hẳn (khoá lộ vẫn bị chặn ở mức hữu hạn).
- Máy dev / CI không có `INTERNAL_API_KEY`: vẫn đếm theo IP server Next như hiện tại (đủ cho dev; `NODE_ENV=test` đã nới).
- Test: khoá đúng + không IP → đếm vào `internal-render` với hạn mức 3000; khoá sai + không IP → `req.ip`, hạn mức 300; khoá đúng + IP → IP người dùng (giữ hành vi cũ).

### 2.9 Bảng mã lỗi

| HTTP | `error.code` | Khi nào | Thông báo web (`features/browse/errors.ts`) |
| --- | --- | --- | --- |
| 400 | `BAD_REQUEST` | Query / slug sai (2.1). Web đã lọc tham số trước khi gọi nên hiếm gặp; ngày lệch do qua nửa đêm / đồng hồ máy khách lệch | Lưới: tự chuyển về `details[0].today` (có ở `/availability`); danh sách: bỏ bộ lọc sai |
| 404 | `VENUE_NOT_FOUND` | Slug không có / cụm ngừng hoạt động / slug cũ | Trang 404 "Không tìm thấy cụm sân" |
| 429 | `TOO_MANY_REQUESTS` | Vượt rate limit | "Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút" |
| 500 / mạng | `INTERNAL_ERROR`, `NETWORK_ERROR`, `INVALID_RESPONSE` | API lỗi / không chạy | "Không tải được lịch sân" / "Không tải được danh sách cụm sân" + "Thử lại" |

### 2.10 Cấu trúc module backend

```
api/src/modules/browse/
  browse.routes.ts      publicSportRouter, publicVenueRouter, sitemapRouter; validate + cacheControl
  browse.controller.ts  đọc req.validated, gọi service, res.json
  browse.service.ts     listSports, listVenues, getVenueBySlug, getAvailability, listSitemapVenues
                        (nhận `now: Date = new Date()` để test cố định giờ)
  browse.schema.ts      schema 2.1 + BROWSE_MESSAGES + hằng số dùng chung
  browse.calc.ts        hàm thuần 2.2
  *.test.ts             browse.calc.test.ts, browse.schema.test.ts, browse.int.test.ts, browse.query.int.test.ts
api/src/lib/like.ts     escapeLike (chuyển từ venue.service.ts, venue.service import lại)
api/src/utils/time.ts   thêm 5 hàm ngày (2.1)
```

## 3. Database

**Không có thay đổi schema, không migration.**
- `[Q1]` Cụm nổi bật = 6 cụm hiển thị **mới tạo nhất** (`sort=newest`). Không cần index `venues.created_at`: lọc / sắp / cắt trang làm trên tối đa 500 ứng viên trong bộ nhớ (2.4), bảng `venues` của bản 1 chỉ vài chục dòng. Khi cần (hàng nghìn cụm) mới thêm `@@index([isActive, createdAt])` cùng việc chuyển "giá từ" vào SQL (mục 5).
- Lưới giờ và lọc giờ trống dùng index có sẵn `bookings(court_id, start_at, end_at)`: điều kiện `court_id IN (...) AND start_at < ? AND end_at > ?` – MySQL dùng cột đầu `court_id` + khoảng `start_at`.
- Chi tiết theo slug dùng unique `venues.slug`; `price_rules(court_id, day_of_week)` phục vụ nạp bảng giá theo sân / theo thứ.
- `[Q3b]` không thêm cột quận / thành phố; `[Q8]` không thêm slug môn.

Bảng liên quan (chỉ đọc):

```mermaid
erDiagram
    venues ||--o{ courts : "có"
    sports ||--o{ courts : "thuộc môn"
    courts ||--o{ price_rules : "bảng giá"
    courts ||--o{ bookings : "được đặt"
    venues {
        int id PK
        varchar name
        varchar slug UK
        varchar address
        text description
        char open_time
        char close_time
        boolean is_active
        datetime created_at
        datetime updated_at
    }
    sports {
        int id PK
        varchar name UK
        boolean is_active
    }
    courts {
        int id PK
        varchar name
        boolean is_active
        int venue_id FK
        int sport_id FK
    }
    price_rules {
        int id PK
        int court_id FK
        int day_of_week
        char start_time
        char end_time
        decimal price_per_hour
    }
    bookings {
        int id PK
        int court_id FK
        datetime start_at
        datetime end_at
        enum status
    }
```

**Seed (`[Q15]`, BE-9)** – giữ cơ chế `seedPolicy`, `priceRulesFor`, `assertFullCoverage` hiện có:
- Cụm hiển thị ≥ 3, đủ 3 môn: giữ "Sân thể thao Ánh Dương" (bóng đá + cầu lông) và "CLB Pickleball Sao Mai"; thêm **"Nhà thi đấu Bình Minh"** (cầu lông + pickleball, `05:00 – 22:00`, mô tả nhiều dòng). Một sân của cụm này cố ý **thiếu giá `11:00 – 13:00` mọi ngày** (cờ `priceGap` trong dữ liệu seed, bỏ qua `assertFullCoverage` cho đúng sân đó) để lưới có trạng thái "Không nhận đặt".
- Thêm **"Sân Pickleball Gió Nam"** đang hoạt động nhưng mọi sân con ngừng → kiểm AC-03.4 và ẩn khỏi danh sách / sitemap. Giữ "Sân bóng Hoàng Hôn" ngừng hoạt động (404).
- Đơn cho lưới: thêm tài khoản demo **`khach2@demo.local`** (CUSTOMER, cùng mật khẩu demo; bước 6 dùng để kiểm "chỉ xem đơn của mình"). Mỗi lần chạy seed: xoá đơn **tương lai của riêng khach2** rồi tạo lại theo ngày chạy: **đơn "hôm nay"** `[Q-QA-10]` – bắt đầu = mốc 30 phút (`:00` / `:30` giờ VN) **kế tiếp sau `now + 2 giờ`** (đúng mốc thì lấy chính mốc đó), dài 60 phút, CONFIRMED, ở **sân Pickleball đầu tiên** (theo tên, `numeric`). Đề xuất QA ghi "của Ánh Dương" nhưng seed hiện tại Ánh Dương **không có sân Pickleball** (chỉ bóng đá + cầu lông) → dùng "Sân 1" của **"CLB Pickleball Sao Mai"** (xem TL-12). **Bỏ qua** đơn này nếu giờ kết thúc vượt giờ đóng cửa, bắt đầu trước giờ mở cửa, rơi sang ngày VN hôm sau, khung không phủ kín giá, hoặc trùng đơn chưa huỷ khác (log 1 dòng "bỏ đơn hôm nay"); ngày mai `18:00–19:30` CONFIRMED, +5 ngày `19:00–20:00` PENDING, +12 ngày `07:00–08:00` CONFIRMED, và 1 đơn `CANCELLED` ngày mai `20:00–21:00` (ô đó phải hiện Trống). Giá tính bằng `calcPriceFromRules`. Chọn sân / giờ không trùng đơn mẫu của khách demo cũ. Cập nhật `docs/api/README.md` (tài khoản demo).

## 4. Frontend

| Màn hình | Đường dẫn | Server / Client | API dùng | Figma | Ghi chú |
| --- | --- | --- | --- | --- | --- |
| Trang chủ | `/` | Server, `dynamic = "force-dynamic"`, dữ liệu cache 60 giây `[TL-3]` | `/api/sports`, `/api/venues?sort=newest&pageSize=6` | **Có** (màn hình chính) | Ô tìm là client component |
| Kết quả tìm kiếm | `/venues` | Server, động (đọc `searchParams`), `no-store` | `/api/sports`, `/api/venues?…` | Không | Bộ lọc client, phân trang bằng link |
| Chi tiết cụm sân | `/venues/[slug]` | Server, ISR `revalidate = 300`, `generateStaticParams` trả `[]`; lưới giờ client | `/api/venues/:slug` (server), `/api/venues/:slug/availability` (trình duyệt) | **Có** (màn hình chính) | JSON-LD, 404 riêng |
| Sitemap | `/sitemap.xml` | `app/sitemap.ts`, `force-dynamic`, dữ liệu cache 5 phút (TB-1) | `/api/sitemap/venues` | – | |

### 4.1 Lấy dữ liệu trên server (`web/src/features/browse/server.ts`, `import "server-only"`)

```ts
publicApiGet<T>(path: string, opts: { revalidate: number | false; forwardClientIp: boolean }): Promise<T | null>
// fetch(`${resolveApiUrl(process.env)}${path}`, { headers: { accept, ...internalApiHeaders(src) },
//   ...(revalidate === false ? { cache: "no-store" } : { next: { revalidate } }) })
// src = forwardClientIp ? await headers() : new Headers()   ← ISR / sitemap KHÔNG gọi headers()
// 404 → null; lỗi khác → ném ApiError (error.tsx / khối lỗi bắt).
getSports()               revalidate 300, không IP
getFeaturedVenues()       revalidate 60,  không IP
searchVenues(params)      no-store,       có IP (trang /venues đã động)
getVenue(slug)            revalidate 300, không IP; bọc React `cache` để generateMetadata + page gọi API 1 lần;
                          slug không có trong getSitemapVenues() → null, không gọi API chi tiết (TB-1)
getSitemapVenues()        revalidate 300, tag `public-venue-slugs`, không IP (sitemap + danh sách slug của getVenue)
```
- Dùng lại `resolveApiUrl`, `internalApiHeaders` (khoá + IP, chỉ server – `server-only` chặn import nhầm vào client). Gửi khoá không kèm IP → API đếm vào hạn mức `internal-render` (2.8).
- Vì sao `/` không ISR: CI build web **không chạy API** (`ci.yml`), trang tĩnh sẽ gọi API lúc build và hỏng build. `force-dynamic` + data cache 60 giây vẫn cho HTML render trên server (SEO), không gọi API lúc build. `/venues/[slug]` có `generateStaticParams` trả `[]` nên cũng không render lúc build (ISR khi có người mở lần đầu).
- `metadataBase`: thêm `SITE_URL` (server, mặc định `http://localhost:3000`) vào `lib/site.ts` + `.env.example`; dùng cho canonical, Open Graph, sitemap, JSON-LD, dòng `sitemap:` trong `robots.ts`.

### 4.2 Trang chủ `/` (Figma)

- Ô Ngày chỉ có 14 mục nên không chọn được ngày ngoài khoảng; câu "Chỉ xem được từ hôm nay đến 13 ngày tới" chỉ là message 400 của API, web không hiện câu này (URL `/venues?date=` ngoài khoảng bị bỏ qua, AC-02.6) `[Q-QA-03]`.
- **Metadata:** giữ title / description hiện có; `alternates.canonical: "/"`; Open Graph lấy từ root (ảnh `app/opengraph-image.tsx`, 4.6).
- **Bố cục (mobile 375px trước):**
  1. **Hero** (`section`): `h1` "Đặt sân thể thao online, xem giờ trống ngay", 1 dòng mô tả. **Ô tìm sân** (`SearchForm`, client, thẻ nổi trên nền hero): Môn (`Select`: "Tất cả môn" + môn từ API), Ngày (`Select` 14 mục "Hôm nay, 09/11", "Thứ 3, 10/11"… – không dùng `<input type="date">` vì trình duyệt tiếng Anh hiện `MM/dd/yyyy`; hôm nay → +13 nên không chọn được ngày sai, AC-01.5), Giờ (`Select` tuỳ chọn "Giờ bất kỳ" + mốc 30 phút `05:00`…`23:00` `[TL-8]`), nút "Tìm sân" (chính, rộng hết hàng trên mobile). Mỗi ô có `label`, cao 44px. Mobile: 4 hàng dọc; desktop: 1 hàng ngang 4 cột. Bấm → `router.push("/venues?" + buildVenueSearch(...))` (AC-01.2). Ngày mặc định tính lại ở trình duyệt (`vnToday()`), tránh lệch khi trang cache qua nửa đêm.
  2. **Cụm sân nổi bật** (`section`, `h2`): tối đa 6 `VenueCard` (1 cột mobile, 2 cột ≥ 640px, 3 cột ≥ 1024px) + link "Xem tất cả cụm sân" → `/venues`.
  3. **Các môn** (`section`, `h2`, giữ phần đang có): 3 thẻ môn, mỗi thẻ là link `/venues?sport=<id>` (id lấy từ `/api/sports`, khớp theo tên `[TL-5]`).
- **VenueCard** (`features/browse/components/venue-card.tsx`, Server Component dùng chung với `/venues`): `article` toàn thẻ là một link; ảnh minh hoạ theo môn (`<svg>` vẽ thẳng trong HTML – `SportIllustration`, tỉ lệ 16:9, `role="img"` + `aria-label` "Minh hoạ sân <môn>"; xem 4.6), tên (`h3`), địa chỉ (1 dòng, cắt `…`), nhãn môn (`Badge`), "Giá từ 120.000 ₫/giờ" (`formatPricePerHour`) hoặc "Chưa có giá", ở `/venues` thêm "06:00 – 23:00" (`formatOpeningHours`).
- **Trạng thái của mục nổi bật** (async Server Component `FeaturedVenues`, **không** bọc `Suspense` – BUG-02, BUG-03: thẻ có sẵn trong HTML ban đầu, tắt JS vẫn thấy, không chờ đoạn stream):
  - Đang tải: không có skeleton; HTML trả về đã có dữ liệu (data cache 60 giây, hết hạn thì Next trả bản cũ và tải lại nền), nên chỉ lần đầu sau khởi động phải chờ API.
  - Lỗi: `try/catch` trong component → khối nhỏ "Không tải được cụm sân nổi bật" + "Thử lại" (`router.refresh()`), ô tìm vẫn dùng được.
  - Rỗng: ẩn lưới thẻ, hiện "Chưa có cụm sân nào nhận đặt" (AC-01.4).
  - Có dữ liệu: lưới thẻ.
  - Ô chọn môn khi `/api/sports` lỗi: chỉ còn "Tất cả môn" (không chặn tìm).

### 4.3 Kết quả tìm kiếm `/venues` (shadcn, không Figma)

- **Metadata** (`generateMetadata`): title "Tìm sân thể thao", description cố định. **Canonical** `[TL-7]`, `[Q-QA-07]` – hàm thuần `venuesCanonical(search, actualPage)` trong `seo.ts` (test TC-132):
  - Có **bất kỳ** bộ lọc nào (`sport`, `q`, `maxPrice`, `date`, `time` hợp lệ sau `parseVenueSearch`) → `/venues`.
  - Không lọc, trang thực = 1 (gồm `?page=1`, `total = 0`) → `/venues`.
  - Không lọc, trang thực ≥ 2 → `/venues?page=<trang thực>`; **trang thực** = `meta.page` API trả (đã kẹp: `?page=99` khi chỉ có 3 trang → `/venues?page=3`).
  - **Không** chuyển hướng `?page=99`: giữ URL, hiện trang cuối. Vì canonical cần `meta.page`, `generateMetadata` và page dùng chung `searchVenues` bọc React `cache` (1 lần gọi API). URL tuyệt đối nhờ `metadataBase`.
- **Đọc URL:** `parseVenueSearch(searchParams, { sports, now })` (hàm thuần, có test) bỏ tham số sai (AC-02.6): `sport` không có trong `/api/sports`, `q` < 2 hoặc > 100 ký tự, giá không thuộc mốc, `date` ngoài 14 ngày, `time` không phải mốc 30 phút, `time` không có `date`, `page < 1`. **Luôn bỏ `minPrice`** `[Q-QA-08]` (giao diện không có ô tương ứng, tránh bộ lọc ẩn người dùng không xoá được); API vẫn nhận `minPrice` cho client khác. Sau đó mới gọi API (API chặt, web mềm).
- **Bố cục:** `h1` "Tìm sân thể thao"; dưới đó dòng tóm tắt bộ lọc và số kết quả. Khi lọc giờ `[Q-QA-09]`: **"Còn trống 18:00 – 19:00, 12/11/2026"** dựng từ `meta.availableSlot` của API (2.4) – giờ giữ nguyên chuỗi `HH:mm` (kể cả `24:00`), ngày đổi `yyyy-MM-dd` → `dd/MM/yyyy` bằng hàm mới `formatDateString` trong `lib/format.ts` (tách chuỗi, không qua `Date` để khỏi lệch múi giờ) (AC-02.4). Câu nói rõ khung 60 phút nên khớp việc cụm có ô `18:00` Trống mà `18:30` Đã đặt không nằm trong danh sách (5.1). **Bộ lọc** (`VenueFilters`, client): ô từ khoá "Tên hoặc địa chỉ" `[Q3b]`, Môn, Giá ("Tất cả", "Đến 100.000 ₫", "Đến 150.000 ₫", "Đến 200.000 ₫", "Đến 300.000 ₫" `[TL-4]` → `maxPrice`), Ngày, Giờ, nút "Lọc" và "Xoá bộ lọc". Mobile: nút "Bộ lọc (2)" mở `Sheet` từ dưới; ≥ 1024px: cột trái cố định. Áp dụng = `router.push` URL mới (về `page=1`). Form vẫn là `<form method="get" action="/venues">` để chạy được khi chưa có JS.
- **Danh sách:** lưới `VenueCard` (link mang `?date=` khi URL có `date`, AC-02.4). **Phân trang**: `nav aria-label="Phân trang"` với link `<a href="/venues?…&page=n">` (Google đọc được, `[Q11]`), "Trang trước / Trang sau", trang hiện tại `aria-current="page"`.
- **4 trạng thái:**
  - Đang tải: **không** dùng `loading.tsx` / `Suspense` (BUG-02: nội dung nằm trong `<div hidden>` chờ JS, tắt JS chỉ thấy skeleton). HTML ban đầu có sẵn bộ lọc + kết quả. Đổi bộ lọc / sang trang khi có JS: `SearchTransitionProvider` (`components/search-transition.tsx`) chạy `router.push` trong `startTransition`, vùng kết quả hiện skeleton 6 thẻ khi đang chờ (AC-02.7); link phân trang và "Xoá bộ lọc" là `SearchLink` (thẻ `a` có `href` thật). Tắt JS trên mobile: `<noscript>` hiện form cột trái thay nút mở `Sheet`.
  - Heading: `h2` sr-only "Kết quả tìm kiếm" để thứ tự h1 → h2 → h3 (tên cụm).
  - Lỗi: `app/venues/error.tsx` → `ErrorState` "Không tải được danh sách cụm sân" + "Thử lại" (`reset` + `router.refresh`).
  - Rỗng: `EmptyState` "Không tìm thấy cụm sân phù hợp" + nút "Xoá bộ lọc" (link `/venues`) (AC-02.5).
  - Có dữ liệu: như trên.

### 4.4 Chi tiết cụm sân `/venues/[slug]` (Figma)

- **Route config:** `export const revalidate = 300` `[Q10]`, `generateStaticParams = async () => []`. Không đọc `searchParams` / `headers()` / `cookies()` ở server (giữ ISR); `?date=` đọc phía trình duyệt bằng `useSearchParams` **trong `Suspense`** (nếu không, Next bỏ render server của cả trang).
- `getVenue(slug)` trả `null` (404 / 400) → `notFound()` → `app/venues/[slug]/not-found.tsx`: `h1` "Không tìm thấy cụm sân", link "Xem các cụm sân khác" → `/venues`; Next tự thêm `noindex` cho 404 (AC-03.3).
- **`generateMetadata`:** title tuyệt đối "<Tên> – Đặt sân online, giá từ 120.000 ₫/giờ" (bỏ vế giá khi `fromPrice = null`); description = `venueDescription` `[Q-QA-12]`: chuẩn hoá NFC, gộp mọi khoảng trắng / xuống dòng thành 1 dấu cách, trim; đếm độ dài theo **ký tự NFC** (`Array.from(s).length`, không theo UTF-16 / byte). ≤ 160 → giữ nguyên, không thêm "…". > 160 → cắt sao cho **tổng kể cả "…" (1 ký tự U+2026) ≤ 160**: lấy 159 ký tự đầu, lùi về dấu cách cuối cùng (bỏ dấu câu / khoảng trắng thừa ở cuối) rồi thêm "…"; không có dấu cách nào (1 từ dài) → cắt cứng 159 ký tự + "…". Mô tả rỗng / `null` → "<tên> tại <địa chỉ>, mở cửa 06:00 – 23:00"; `alternates.canonical: "/venues/<slug>"`; `openGraph` (type `website`, url, title, description, ảnh mặc định) (AC-05.2).
- **JSON-LD** (`components/json-ld.tsx`, Server Component): `<script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />` (BR-11, AC-05.3). Dữ liệu từ hàm thuần `venueJsonLd(venue, siteUrl)` (có test, gồm ca mô tả chứa `</script>`):
  `@context` schema.org, `@type: "SportsActivityLocation"`, `name`, `description`, `url`, `image` (ảnh OG), `address: { @type: "PostalAddress", streetAddress: address, addressCountry: "VN" }`, `openingHoursSpecification` 7 ngày `opens`/`closes` (`24:00` → `23:59`), `priceRange: "Từ 120.000 ₫/giờ"` (bỏ khi không có giá).
- **Bố cục (mobile 375px trước):**
  1. `nav` breadcrumb "Trang chủ › Tìm sân › <Tên>" (link).
  2. `article` thông tin cụm: ảnh minh hoạ môn chính (`SportIllustration`, `<svg>` trong HTML, 16:9), `h1` tên cụm, địa chỉ (icon + chữ), "Mở cửa 06:00 – 23:00", nhãn môn, "Giá từ 120.000 ₫/giờ", mô tả (`whitespace-pre-line`, React tự escape, BR-12).
  3. `section` **"Lịch sân"** (`h2`) – `AvailabilitySection` (client):
     - **Dải ngày** 14 nút (`role="radiogroup"`, mỗi nút `role="radio"` + `aria-checked`, phím ← → chuyển ngày): nhãn 2 dòng "T5" / "12/11", "Hôm nay"; cuộn ngang **trong** dải, nút đang chọn tự cuộn vào giữa. Đổi ngày → `window.history.replaceState` cập nhật `?date=` (không tải lại trang) (AC-04.4).
     - **Chọn sân con** (< 1024px): nhóm nút `role="radiogroup"` (`CourtPicker` trong `court-grid.tsx`, phím ← → Home End, giống dải ngày) – **không** dùng `Tabs` (BUG-04: không có `TabsContent` nên `aria-controls` trỏ id không tồn tại), nhãn "Sân 1 · Pickleball", cuộn ngang trong thanh. Lưới ô của sân đang chọn: **4 cột**, mỗi ô ≥ 44 × 44px, hiện giờ "18:00" + nhãn ngắn / biểu tượng trạng thái.
     - **≥ 1024px:** bảng `table` hàng = sân con, cột = ô giờ; cột tên sân `sticky left-0` (168px); cuộn ngang trong khung bảng (AC-04.6). Bấm tên sân chọn sân cho bảng giá (hàng nền `muted` + chữ "Đang xem giá").
     - **Tự cuộn bảng desktop** `[Q-QA-04]` (`CourtTable`, `useLayoutEffect` sau khi có dữ liệu, `scrollLeft` của khung bảng, không cuộn trang, không animation): chỉ khi ngày đang xem là **hôm nay VN**. Đích = cột của **ô đầu tiên không phải `PAST`** (xét hàng tiêu đề giờ, chung mọi sân), đặt sát mép phải cột tên sân sticky. Trước giờ mở cửa (không ô nào `PAST`) → đầu bảng (`scrollLeft = 0`); sau giờ đóng cửa (mọi ô `PAST`) → cuối bảng. Chạy mỗi lần ngày chuyển **sang** hôm nay (kể cả chọn lại "Hôm nay" từ ngày khác); không chạy lại khi refetch cùng ngày (focus tab) để không giật vị trí người dùng đang xem. Ngày khác → đầu bảng (giờ mở cửa). **Mobile (< 1024px) không tự cuộn** (lưới 4 cột cuộn dọc theo trang). Hàm thuần `autoScrollTarget(cells): "start" | "end" | { index }` có test.
     - **Chú giải và ô** 4 trạng thái (màu + chữ + biểu tượng, không chỉ màu – AC-04.1; token theo ui-design.md, dùng thẳng lớp Tailwind, không thêm biến CSS):
       | Trạng thái | Ô | Chữ chú giải | Tên đọc (chữ hiện + `sr-only`, không `aria-label` – WCAG 2.5.3, 2026-11-27) |
       | --- | --- | --- | --- |
       | Trống | nền `emerald-50`, viền 1.5px `emerald-700`, giờ + icon `Check` + "Trống" màu `emerald-800`; hover `emerald-100`, `focus-visible` ring 2px | "Trống" | mobile "18:00 Trống, Sân 1"; desktop "Trống, Sân 1, 18:00" |
       | Đã đặt | nền `neutral-700`, chữ trắng, icon `Lock` | "Đã đặt" | "18:00 Đã đặt, Sân 1" |
       | Nghỉ `[Q-QA-01]` | nền `muted` + sọc chéo `neutral-300`, viền `border`, chữ `neutral-600` 11px, icon `Ban`, nhãn **"Nghỉ"** | "Nghỉ – không nhận đặt" | "18:00 Nghỉ, không nhận đặt, Sân 1" |
       | Đã qua `[Q-QA-02]` | nền trắng, viền `border`, chữ + icon `History` màu `muted-foreground` (#737373, tương phản 4.7:1), **không làm mờ** (không `opacity`), không bấm được | "Đã qua" | "18:00 Đã qua, Sân 1" |
     - **Ô Trống** là `Link` (`prefetch={false}` – trang riêng tư) tới `/booking/new?courtId=<id>&date=<yyyy-MM-dd>&start=<HH:mm>` (AC-04.5, BR-13); ô khác là `span` thường (không `aria-disabled` – span không phải phần tử điều khiển; câu đọc nằm trong chữ sr-only). Bàn phím: Tab đi qua các ô Trống (ô khác không nhận focus), Enter mở trang đặt.
     - Dòng chú thích: "Lịch cập nhật lúc 14:10. Ô vừa có người đặt sẽ được báo khi xác nhận." (AC-04.8).
  4. `section` **"Bảng giá"** (`h2`) – `PriceTable` theo sân đang chọn `[Q9]`: mỗi nhóm có nhãn theo `priceGroupLabel` (2.2: "Cả tuần", "Thứ 2 – Thứ 6", "Thứ 7, Chủ nhật") + danh sách "06:00 – 17:00 · 120.000 ₫/giờ"; nhóm không có khung → "Chưa nhận đặt" (AC-03.2). Server render bảng giá của **mọi** sân con (tab `forceMount`, sân không chọn bị ẩn bằng CSS) để nội dung có sẵn trong HTML (AC-05.1). Mobile: nằm dưới lưới; desktop: cột phải cạnh thông tin cụm hoặc dưới bảng lưới.
- **Dữ liệu lưới:** `useAvailability(slug, date)` – `queryKey: ["public", "availability", slug, date]`, `apiFetch` qua rewrites (proxy gắn khoá + IP), `staleTime: 0`, `refetchOnMount: "always"`, `refetchOnWindowFocus: true` (AC-04.8). Ngày mặc định: `?date=` hợp lệ (theo `browseDates(now)`), sai / ngoài khoảng → hôm nay VN. API trả 400 (lệch nửa đêm) → chuyển về hôm nay và tải lại 1 lần.
- **4 trạng thái của lưới** (phần thông tin cụm và bảng giá luôn hiển thị):
  - Đang tải: skeleton lưới (mobile 4 × 6 ô; desktop 3 hàng). Đổi ngày: giữ lưới cũ mờ + spinner nhỏ (`placeholderData: keepPreviousData`) để không nhảy bố cục.
  - Lỗi: khối "Không tải được lịch sân" + "Thử lại" (`refetch`) (AC-04.7); 404 (cụm vừa ngừng sau khi trang được cache) → "Cụm sân không còn nhận đặt".
  - Rỗng: `courts = []` → "Cụm sân tạm thời chưa có sân nhận đặt", ẩn lưới và bảng giá (AC-03.4); ngày có ô nhưng không ô nào Trống → vẫn hiện lưới + dòng "Ngày này đã hết giờ trống, hãy chọn ngày khác" (AC-04.7).
  - Có dữ liệu: như trên.

### 4.5 SEO chung
- `app/sitemap.ts`: `/` , `/venues`, `/venues/<slug>` (`lastModified = updatedAt`) của mọi cụm hiển thị (AC-05.4); `force-dynamic` + data cache 5 phút (dùng chung với `getVenue`, TB-1; không gọi API lúc build); API lỗi → để Next trả 500 (Google thử lại), không trả sitemap thiếu.
- `app/robots.ts` (đã có): giữ `disallow`, thêm `sitemap: ${SITE_URL}/sitemap.xml`.
- Mỗi trang đúng một `h1`; `nav` (header + breadcrumb + phân trang), `main` (root layout có sẵn), `article` cho thông tin cụm (AC-05.1). Không đổi `/login`, `/register`.

### 4.6 Ảnh (`[Q12]`, không vi phạm bản quyền)
- **Minh hoạ theo môn:** 3 file SVG **tự vẽ** bằng hình khối đơn giản (mặt sân + vạch kẻ + quả bóng / vợt pickleball / quả cầu), cùng bảng màu của web, trong `web/public/images/sports/{bong-da,pickleball,cau-long}.svg` + `san-the-thao.svg` dự phòng. Ghi chú nguồn "tự vẽ cho dự án" trong README. `next/image` hiển thị SVG ở chế độ `unoptimized` (Next tự bỏ tối ưu file `.svg`), luôn có `width`/`height` để không nhảy bố cục. Ánh xạ môn → ảnh bằng tên đã chuẩn hoá (bỏ dấu, chữ thường) trong `features/browse/sport-image.ts` `[TL-5]`.
- **Open Graph:** `app/opengraph-image.tsx` (`ImageResponse` 1200×630, `alt`, render lúc build – không gọi API): tên web + khẩu hiệu + 3 biểu tượng môn. Font Be Vietnam Pro dạng `.ttf` (giấy phép OFL) đặt trong `web/src/assets/fonts/` để có dấu tiếng Việt. Mọi trang dùng chung ảnh này (khai báo ở root, trang con kế thừa). Ảnh OG riêng cho từng cụm (có tên cụm) để sau `[TL-10]`.

### 4.7 Tổ chức code `web/src/features/browse/`
`types.ts` (`PublicVenueCard`, `PublicVenue`, `PublicCourt`, `PriceGroup`, `Availability`, `CellStatus`), `server.ts` (4.1), `api.ts` (`useAvailability`), `search-params.ts` (`parseVenueSearch`, `buildVenueSearch`, mốc giá, mốc giờ), `dates.ts` (`vnToday`, `browseDates(now)` 14 ngày, `isBrowseDate`, nhãn "Hôm nay" / "T5 12/11"), `price-groups.ts` (nhãn nhóm ngày, dùng `DAY_ORDER` / `dayLabel` của `features/pricing/days.ts`), `seo.ts` (`venueDescription`, `venueTitle`, `venueJsonLd`), `sport-image.ts`, `errors.ts`, `components/` (`search-form.tsx`, `venue-card.tsx`, `featured-venues.tsx`, `venue-filters.tsx`, `pagination.tsx`, `venue-info.tsx`, `availability-section.tsx`, `date-strip.tsx`, `court-grid.tsx`, `court-table.tsx`, `slot-cell.tsx`, `price-table.tsx`, `json-ld.tsx`). Thêm `features/browse/browse.parity.test.ts` (cùng bộ ca với `browse.schema.test.ts` của API: ngày biên 0 / 13 / 14, `2026-02-30`, mốc `18:15`, giá 150.500).

## 5. Rủi ro và cách xử lý

| Rủi ro | Cách xử lý |
| --- | --- |
| **Lộ thông tin người đặt** qua API công khai | `select` tường minh chỉ `courtId, startAt, endAt` cho đơn; response lưới chỉ có `start` + `status`. Test tích hợp so khớp đúng tập khoá của response (không có `userId`, `totalPrice`, `id` đơn) (BR-10) |
| **Lộ dữ liệu ngừng hoạt động** (cụm / sân / môn ngừng) | Một hàm `visibleCourtWhere` dùng ở mọi câu; test: cụm ngừng → 404 ở chi tiết + lưới, không có trong danh sách / sitemap; sân con ngừng / môn ngừng không có trong `courts`; cụm 0 sân hiển thị: chi tiết 200 `courts: []`, không có trong danh sách |
| **Múi giờ**: "hôm nay", ô đã qua, ngày trong tuần | Mọi ngày là chuỗi `yyyy-MM-dd` giờ VN; đổi sang UTC bằng `vietnamDayStartUtc` (UTC+7, không giờ mùa hè). `now` truyền vào hàm thuần. Test chạy với `TZ` máy bất kỳ: 23:30 VN (= 16:30 UTC cùng ngày), 00:10 VN (= 17:10 UTC hôm trước), ngày Chủ nhật lấy đúng `dayOfWeek = 0`, cụm đóng `24:00` |
| Trình duyệt và API lệch ngày lúc nửa đêm (trang mở từ 23:59) | API 400 → web tự chuyển về hôm nay và tải lại 1 lần (4.4); dải ngày tính lại khi tab được focus |
| **Tiền**: "giá từ", lọc giá | `Prisma.Decimal` suốt (so sánh bằng `.lte/.gte`), response chuỗi; web chỉ định dạng bằng `formatVnd`. Không tính giá đơn ở bước này |
| Lưới cũ → khách bấm ô vừa có người đặt | Lưới `no-store`, làm mới khi đổi ngày / focus tab; bước 5 kiểm tra trùng dưới `FOR UPDATE` và báo `BOOKING_CONFLICT` (ADR-0001). Ghi rõ "không real-time" (Socket.io bản 2). **Cập nhật 2026-12-04:** bước 18 (`realtime-slots`) thêm luồng SSE báo đổi, lưới tự làm mới; API lưới và quy tắc `BOOKING_CONFLICT` giữ nguyên |
| ISR giữ thông tin cũ ≤ 5 phút (cụm vừa ngừng vẫn hiện) | Chấp nhận `[Q10]`; lưới gọi API tươi nên trả 404 → "Cụm sân không còn nhận đặt"; trang đặt sân (bước 5) chặn sân không nhận đơn |
| Trang ISR lỡ gọi `headers()` / `cookies()` → thành trang động, mất cache | `server.ts` chỉ gọi `headers()` khi `forwardClientIp = true`; test build: `next build` in ra `/venues/[slug]` là ISR (●) – kiểm ở FE-12 |
| Render server bị rate limit chung chặn (mọi request ISR mang IP server Next) | Hạn mức riêng `internal-render` 3000 / 15 phút cho request có khoá đúng không kèm IP (2.8, ADR-0006) |
| Cào dữ liệu / gọi lưới dồn dập | Rate limit chung theo IP người dùng; mỗi request lưới chỉ 1 cụm × 1 ngày × ≤ 48 ô / sân; ngày giới hạn 14 ngày; `pageSize ≤ 12`, `page ≤ 10.000` |
| **Hiệu năng** danh sách khi nhiều cụm (lọc giá / giờ trống làm trong bộ nhớ) | Tối đa 2 câu truy vấn, không N+1; trần 500 ứng viên + log cảnh báo. Đủ cho bản 1 (vài chục cụm). Hướng mở rộng ghi trong ADR-0006: "giá từ" tính bằng SQL `MIN … GROUP BY venue_id` + index `venues(is_active, created_at)`, phân trang ở DB |
| `LIKE` với `%`, `_` trong từ khoá | `escapeLike` (chuyển sang `lib/like.ts`), test từ khoá `"50%"` |
| XSS qua mô tả / tên cụm, JSON-LD bị phá bởi `</script>` | React escape văn bản; không dùng `dangerouslySetInnerHTML` trừ JSON-LD đã thay `<` bằng `<`; test `venueJsonLd` với mô tả `</script><script>alert(1)</script>` |
| Bản đồ ảnh môn theo tên (không có slug môn) | Fallback ảnh chung khi không khớp; `[TL-5]` |
| Seed tạo đơn theo ngày chạy làm hỏng dữ liệu thử tay | Chỉ xoá / tạo lại đơn **tương lai của `khach2@demo.local`**; không đụng đơn của tài khoản khác; `seedPolicy` vẫn chặn production |
| CDN / trình duyệt cache nhầm response lỗi (404, 429) | Lỗi của route công khai luôn `Cache-Control: no-store`; chỉ 200 mới `public, max-age=60` `[Q-QA-11]` (mục 2) |

### 5.1 Giới hạn đã biết (bản 1)

- **Từ khoá và thứ tự tên theo collation** `utf8mb4_unicode_ci` `[Q-QA-06]`: tìm không dấu được ("binh minh" → "Bình Minh"), nhưng "d" và "đ" có thể không khớp nhau như người dùng mong đợi, và `sort=name` xếp "Đ" theo collation (lẫn với / cạnh "D") chứ không theo từ điển tiếng Việt (sau "D"). Không đổi collation, không sắp trong bộ nhớ ở bản 1. Test không phụ thuộc hành vi này (TC-010 dùng tên không dấu đầu).
- **Lọc giờ trống cần trọn 60 phút**, lưới hiện ô 30 phút `[Q-QA-09]`: cụm có ô `18:00` Trống nhưng `18:30` Đã đặt không có trong `/venues?time=18:00`. Dòng tóm tắt ghi "Còn trống 18:00 – 19:00, …" để khách hiểu.
- Danh sách có lọc giá / giờ trống: lọc trong bộ nhớ, trần 500 ứng viên, vượt trần trả `meta.truncated: true` (2.4, ADR-0006). Không lọc giá / giờ: phân trang trong DB, không giới hạn.
- **Slug trên URL** (BUG-01, `proxy.ts`): `/venues/<slug>` chỉ khác hoa thường → 308 về chữ thường (slug luôn chữ thường; một URL duy nhất cho SEO, người gõ / chia sẻ chữ hoa vẫn tới đúng trang). Sai định dạng khác (ký tự lạ, dấu, < 3 hoặc > 100 ký tự) → rewrite sang `/venues/_` (trang 404 của cụm sân, HTTP 404 + `noindex`); route ISR không bao giờ nhận slug sai nên không sinh file cache theo slug đó (ổ đĩa không phân biệt hoa thường từng làm `/venues/ABC` 404 đè lên `/venues/abc`). Slug đúng định dạng nhưng không tồn tại vẫn có một mục cache 404 (5 phút) mỗi slug, nhưng không gọi API (TB-1).
- **Danh sách slug được phép** (TB-1): `getVenue` chỉ gọi `GET /api/venues/:slug` khi slug có trong `getSitemapVenues()` (data cache 5 phút, tag `public-venue-slugs`), để slug bịa không tiêu hạn mức `internal-render` dùng chung (ADR-0006). **Đánh đổi:** cụm vừa tạo / vừa mở lại chỉ có trang chi tiết sau tối đa 5 phút (cộng thêm tối đa 5 phút nếu slug đó đã bị cache 404 trước khi cụm tạo xong); cụm vừa ngừng vẫn hiện ≤ 5 phút như trước. API danh sách lỗi → trang chi tiết báo lỗi (`error.tsx`; trang đã cache vẫn giữ bản cũ), không gọi thêm API chi tiết. Hướng làm sau: API gọi một route bí mật của web để `revalidateTag("public-venue-slugs")` khi Quản lý thêm / sửa cụm (chưa làm).
- **Cache 404 của ISR có thể phình khi tự host** (review bảo mật vòng 2, TB-2): mỗi slug đúng định dạng nhưng không tồn tại (`/venues/abc-123`, `/venues/xyz-456`…) vẫn sinh một mục cache 404 trên đĩa / bộ nhớ của server Next (5 phút, không gọi API nhờ TB-1). Kẻ gửi hàng loạt slug ngẫu nhiên có thể làm thư mục cache lớn dần trên máy tự host (Vercel quản lý cache riêng). Bản 1 dựa vào rate limit ở tầng CDN / reverse proxy (Nginx `limit_req`, Cloudflare) trước Next; chưa chặn trong `proxy.ts` (cần danh sách slug ở proxy – để sau).
- **Header nội bộ** (TH-1, TB-1 vòng 2): mọi request đọc header của trình duyệt (`/api/*` qua proxy, `searchVenues`, `getCurrentUser`) dùng `browserProxyHeaders` – không xác định được IP thì không gửi khoá; chỉ render ISR / sitemap gửi khoá không kèm IP (hạn mức `internal-render`).
- **Chuyển hướng ở `proxy.ts`** (TB-3, sửa BUG-booking-01 ngày 2026-11-12): 308 slug chữ hoa và 307 về `/login` dùng `Location` **tuyệt đối dựng từ `SITE_URL`** (`getSiteUrl()`), không dựng origin từ `Host` / `X-Forwarded-Host`. Bản đầu dùng `Location` tương đối nhưng Next 16.4.5 đọc Location của proxy bằng `new NextURL(location)` không có base → mọi trang riêng tư trả 500 khi chưa đăng nhập. Khi host của `SITE_URL` trùng host đang mở, Next tự rút Location về đường dẫn tương đối; vì vậy `SITE_URL` phải khớp origin thật (khác cổng → bị chuyển sang origin của `SITE_URL`). Test hồi quy dựng `NextURL` như adapter của Next (`proxy.test.ts`).
- **`meta.truncated`** (TH-3): `/venues` hiện "Kết quả có thể chưa đầy đủ, hãy thu hẹp bộ lọc (thêm từ khoá hoặc chọn môn)." dưới dòng tóm tắt (và trong khối rỗng nếu 0 kết quả).
- **Minh hoạ môn là `<svg>` trong HTML** (BUG-03), không qua `next/image`: file SVG tự vẽ ~1 KB nên chèn thẳng bớt request; `<svg>` không phải ứng viên LCP nên phần tử LCP là tiêu đề / tên cụm. Lighthouse Mobile trên localhost trước đó đo LCP của ảnh sau khi tải hết JavaScript (Performance 77–88); sau khi đổi: `/` 94–96, chi tiết 98–99. File trong `public/images/sports/` vẫn dùng cho ảnh Open Graph.
- Ô tìm trang chủ không dùng `zodResolver` (chỉ có 3 ô chọn trong danh sách cố định) để Zod không nằm trong JS trang chủ; hằng số / `isVenueSlug` dùng chung ở `lib/validation/venue-rules.ts` (không import Zod). CSS chèn inline (`experimental.inlineCss`), font không preload, `Toaster` tải sau hydrate.
- Trang chi tiết (ISR) trễ tối đa 5 phút với thông tin cụm / bảng giá; `lastModified` sitemap chỉ theo `venues.updated_at` `[TL-9]`.
- Lưới giờ không real-time (Socket.io để bản 2). **Cập nhật 2026-12-04:** đã làm ở bước 18 bằng SSE, xem `docs/features/realtime-slots/`.
- Ô Giờ ở trang chủ / bộ lọc chỉ có mốc `05:00`–`23:00` (TL-8). URL gõ tay `time=23:30` vẫn hợp lệ nhưng khung 60 phút vượt giờ đóng cửa của mọi cụm hiện có nên luôn rỗng – chấp nhận.
- Web chỉ nhận `maxPrice` đúng các mốc của bộ lọc (100k, 150k, 200k, 300k); giá khác mà API vẫn nhận (ví dụ `120000`) bị web bỏ khi gõ tay trên URL.
- Trang 404 của `/venues/[slug]` (ISR, `generateStaticParams` trả `[]`): HTTP 404 + `noindex` đúng, nhưng nội dung "Không tìm thấy cụm sân" do trình duyệt render từ payload RSC, không có sẵn trong HTML khi tắt JS (hành vi của Next 16 với `notFound()` ở route ISR).

## 6. Danh sách task

### Backend
- [x] BE-1 `utils/time.ts`: `vietnamDateString`, `addDaysToDateString`, `vietnamDayStartUtc`, `dayOfWeekOfDateString`, `isRealDateString` + test (biên nửa đêm VN, 29/02, `TZ` khác nhau)
- [x] BE-2 `lib/like.ts` (`escapeLike` chuyển từ `venue.service.ts`, sửa import, test cũ vẫn pass)
- [x] BE-3 `browse.calc.ts` + test: `minPriceWithinHours`, `groupPriceTable` (`days` theo `DAY_ORDER`), `isCourtFreeFor`, `buildCourtCells` với mọi ca ở 2.2
- [x] BE-4 `browse.schema.ts` + test: các schema 2.1, `BROWSE_MESSAGES`, ngày biên hôm nay / +13 / +14 / hôm qua (fake timers), `time` thiếu `date`, `minPrice > maxPrice`, giá lẻ 500, slug viết hoa
- [x] BE-5 `GET /api/sports` + `GET /api/sitemap/venues` (routes, controller, service), middleware `noStore` đầu router + helper `sendJson(res, body, cache)` (mục 2, `[Q-QA-11]`), handler 429 của `createRateLimiter` thêm `no-store`; mount `app.ts`; test tích hợp: môn ngừng / môn không có sân hiển thị bị ẩn; sitemap không có cụm ngừng và cụm 0 sân hiển thị; 200 `public, max-age=60`, 400 / 404 / 429 `no-store`
- [x] BE-6 `GET /api/venues`: 2 câu truy vấn (2.4), lọc `sport` / `q` / giá / giờ trống, `sort=newest`, phân trang + kẹp trang cuối, `meta.availableSlot` (`null` khi không lọc giờ, `23:30` → `end: "24:00"`) `[Q-QA-09]`; test tích hợp AC-02.1..02.6 (gồm đơn `CANCELLED` không chặn, khung đã qua, khung không phủ giá, khung vượt giờ đóng cửa), đếm số câu truy vấn không đổi khi thêm cụm (Prisma `$on("query")` hoặc spy)
- [x] BE-7 `GET /api/venues/:slug`: sân con hiển thị, sắp theo môn + tên (numeric), `priceTable`, `fromPrice`; 404 `VENUE_NOT_FOUND`; test AC-03.1..03.5 và response không có trường nội bộ
- [x] BE-8 `GET /api/venues/:slug/availability`: test AC-04.1..04.3 (ô `18:00–19:30` Đã đặt, huỷ không tính, `now` 14:10, `24:00`, khoảng hở giá), 400 ngày ngoài khoảng, 404, `Cache-Control: no-store`, không lộ thông tin đơn
- [x] BE-9 `middlewares/rateLimit.ts`: khoá `internal-render` + `limit` dạng hàm (2.8) + test 3 ca
- [x] BE-10 Seed `[Q15]` (mục 3): cụm "Nhà thi đấu Bình Minh" (sân thiếu giá 11:00–13:00), "Sân Pickleball Gió Nam" (0 sân hiển thị), `khach2@demo.local` + đơn tương lai làm mới mỗi lần seed (có 1 đơn `CANCELLED`; đơn "hôm nay" theo quy tắc `[Q-QA-10]` ở mục 3, tách hàm thuần `nextTodaySlot(now, venueHours, rules)` có test: làm tròn lên mốc 30 phút, bỏ khi vượt giờ đóng / sang ngày sau); chạy seed 2 lần không lỗi; cập nhật `docs/api/README.md`
- [x] BE-11 Postman: thư mục "Công khai – Tìm sân" (5 request, biến `slug`, `date`) trong `docs/api/sports-facility.postman_collection.json`
- [x] BE-12 `npm run lint`, `npm run typecheck`, `npm test` pass

### Frontend
- [x] FE-1 `lib/site.ts` thêm `url` từ `SITE_URL` (+ `.env.example`), `metadataBase` ở root layout; `robots.ts` thêm dòng `sitemap`; test
- [x] FE-2 `features/browse/dates.ts`, `search-params.ts` (bỏ `minPrice` `[Q-QA-08]`), `price-groups.ts` (`priceGroupLabel`: "Cả tuần", đoạn 2 ngày ", ", ≥ 3 ngày "–" `[Q-QA-05]`), `seo.ts` (`venueJsonLd` escape `<`; `venueDescription` ≤ 160 ký tự NFC **kể cả "…"** `[Q-QA-12]`; `venuesCanonical` `[Q-QA-07]`), `sport-image.ts` + test Vitest; `lib/format.ts` thêm `formatDateString` + test; `browse.parity.test.ts`
- [x] FE-3 `features/browse/server.ts` (`server-only`, 5 hàm 4.1; ISR không gọi `headers()`), `types.ts`, `errors.ts` + test (404 → null, gửi khoá không kèm IP khi `forwardClientIp = false`)
- [x] FE-4 Ảnh: 4 SVG tự vẽ trong `public/images/sports/`; `app/opengraph-image.tsx` + font Be Vietnam Pro `.ttf` (OFL)
- [x] FE-5 `VenueCard` + skeleton; Trang chủ: `SearchForm` (3 `Select` + nút, URL theo AC-01.2), `FeaturedVenues` 4 trạng thái, thẻ môn link `/venues?sport=` – theo Figma
- [x] FE-6 `/venues`: `parseVenueSearch` → `searchVenues`, `VenueFilters` (Sheet mobile / cột trái desktop, form GET), `Suspense key`, phân trang link, `loading.tsx`, `error.tsx`, rỗng + "Xoá bộ lọc", canonical theo `venuesCanonical` + `meta.page` (không redirect trang vượt), dòng "Còn trống HH:mm – HH:mm, dd/MM/yyyy" từ `meta.availableSlot`
- [x] FE-7 `/venues/[slug]`: `revalidate = 300`, `generateStaticParams` `[]`, `generateMetadata` (title, description 160 ký tự, canonical, OG), `not-found.tsx`, `venue-info.tsx` (`article`, mô tả `whitespace-pre-line`), breadcrumb, JSON-LD – theo Figma
- [x] FE-8 `useAvailability` + `AvailabilitySection` (`Suspense` quanh `useSearchParams`): dải 14 ngày (radiogroup, phím mũi tên, `replaceState ?date=`), tab sân con + lưới 4 cột (< 1024px), bảng sân × giờ cột tên sticky (≥ 1024px), ô Trống là link `/booking/new?courtId&date&start` (`prefetch={false}`), `aria-label` từng ô, `SlotCell` / `TableCell` + chú giải 4 trạng thái theo bảng 4.4 (Trống emerald + `Check`, Đã qua chữ #737373 không `opacity`, nhãn "Nghỉ" / chú giải "Nghỉ – không nhận đặt" `[Q-QA-01]`, `[Q-QA-02]`); tự cuộn bảng desktop theo `autoScrollTarget` (hôm nay, kể cả chọn lại; mobile không) `[Q-QA-04]` + test hàm thuần; 4 trạng thái lưới + "hết giờ trống"
- [x] FE-9 `PriceTable`: nhóm ngày, "Chưa nhận đặt", theo sân đang chọn, render sẵn mọi sân trong HTML
- [x] FE-10 `app/sitemap.ts` (`force-dynamic`, cache 1 giờ; sau TB-1: 5 phút)
- [x] FE-11 Kiểm tra 375px (không cuộn ngang trang, ô 44px), bàn phím, một `h1` mỗi trang, xem nguồn HTML có tên / địa chỉ / bảng giá / danh sách cụm khi tắt JS
- [ ] FE-12 *(lint, typecheck, test, build khi API tắt đã pass 2026-11-11, `/venues/[slug]` là ● ISR; còn thiếu đo Lighthouse – để bước QA)* `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` pass (build không cần API; kiểm `/venues/[slug]` được đánh dấu ISR); Lighthouse `/` và `/venues/[slug]` ≥ 90 ở 4 hạng mục (BR-14) – ghi điểm vào progress. **Điều kiện đo** `[Q-QA-13]`: Lighthouse trong Chrome DevTools, chế độ **Mobile** (mặc định, có giả lập mạng chậm) là điểm chấm; chạy trên `npm run build && npm run start` (không phải `npm run dev`) với API + dữ liệu seed; cửa sổ ẩn danh, không extension; trang chi tiết đo "Nhà thi đấu Bình Minh"; ghi thêm điểm Desktop để tham khảo

## 7. Quyết định kiến trúc

- [ADR-0006 – Trang công khai: HTML render trên server có cache, lưới giờ tươi phía trình duyệt, hạn mức riêng cho request render](../../adr/0006-trang-cong-khai-isr-va-du-lieu-tuoi.md) (Đề xuất – duyệt cùng thiết kế này)
- Dùng lại: [ADR-0001](../../adr/0001-chong-dat-trung-bang-khoa-dong.md) (lưới chỉ là ảnh chụp, bước 5 kiểm lại dưới khoá), [ADR-0002](../../adr/0002-phien-dang-nhap-jwt-cookie-httponly.md) (trình duyệt gọi `/api` qua rewrites), [ADR-0003](../../adr/0003-ngung-hoat-dong-thay-vi-xoa.md) (ẩn thay vì xoá), [ADR-0004](../../adr/0004-gio-trong-ngay-hhmm-va-2400.md) (`24:00`), [ADR-0005](../../adr/0005-bang-gia-khoa-dong-san-va-tinh-gia-theo-phut.md) (`calcPriceFromRules`, `findGaps`)

## 8. Câu hỏi mở của Tech Lead

Mỗi câu kèm đề xuất; không có ý kiến khác thì làm theo đề xuất. Các câu Q1–Q15 của requirements: thiết kế đã theo đề xuất mặc định.

- [ ] **TL-1 – Một route danh sách cho cả trang chủ và `/venues`:** cụm nổi bật = `GET /api/venues?sort=newest&pageSize=6` thay vì route `/featured` riêng `[Q1]`. Đề xuất đồng ý; đổi tiêu chí nổi bật sau này chỉ thêm giá trị `sort`.
- [ ] **TL-2 – Hạn mức riêng cho request render của server Next** (2.8): khoá nội bộ đúng + không có IP người dùng → 3000 / 15 phút thay vì 300. Đề xuất đồng ý (không bỏ qua hẳn rate limit).
- [ ] **TL-3 – `/` không dùng ISR mà dùng `force-dynamic` + data cache 60 giây** (CI build không có API; ISR lúc build sẽ gọi API và hỏng build). `/venues/[slug]` vẫn ISR 300 giây với `generateStaticParams` trả `[]`. Đề xuất đồng ý.
- [ ] **TL-4 – Mốc lọc giá:** AC-02.3 dùng ví dụ "Đến 150.000 ₫" nhưng Q3 đề xuất 100k / 200k / 300k. Đề xuất gộp: "Đến 100.000 ₫", "Đến 150.000 ₫", "Đến 200.000 ₫", "Đến 300.000 ₫", "Tất cả".
- [ ] **TL-5 – Ảnh minh hoạ theo môn khớp bằng tên môn** (bảng `sports` chưa có slug / icon, `[Q8]`): Đề xuất bản 1 khớp theo tên chuẩn hoá, môn lạ dùng ảnh chung. Bản 2 thêm cột `slug` / `icon` cho `sports`.
- [ ] **TL-6 – `GET /api/sports` chỉ trả môn có ≥ 1 sân con hiển thị** (AC-01.1 chỉ nói "môn đang hoạt động"): tránh khách chọn môn chắc chắn không có kết quả. Đề xuất đồng ý.
- [ ] **TL-7 – Canonical `/venues` trang ≥ 2:** BR-11 đặt canonical `/venues` cho mọi tham số; Google khuyên trang phân trang tự canonical. Đề xuất: bộ lọc → canonical `/venues`; riêng `page ≥ 2` không lọc → canonical `/venues?page=n` để Google đọc được các cụm ở trang sau. Nếu muốn giữ BR-11 nguyên văn thì sitemap vẫn đảm bảo Google thấy mọi cụm.
  - *Đã chốt 2026-11-11 `[Q-QA-07]`:* `page=1` → `/venues`; `page ≥ 2` không lọc → `/venues?page=<trang thực sau kẹp>`; có lọc → `/venues`; không redirect (chi tiết 4.3).
- [ ] **TL-8 – Mốc giờ ở ô tìm trang chủ:** Đề xuất `05:00`…`23:00` (mốc 30 phút); giờ ngoài khoảng này hiếm và vẫn xem được trên lưới.
- [ ] **TL-9 – `lastModified` của sitemap chỉ theo `venues.updated_at`** (đổi giá / sân con không cập nhật). Đề xuất chấp nhận ở bản 1.
- [ ] **TL-10 – Ảnh Open Graph:** Đề xuất một ảnh chung sinh bằng `app/opengraph-image.tsx` lúc build (không ảnh nhị phân trong repo, có dấu tiếng Việt nhờ font OFL). Ảnh riêng từng cụm (`app/venues/[slug]/opengraph-image.tsx` có tên cụm, ISR) làm khi còn thời gian – thêm khoảng nửa ngày.
- [ ] **TL-11 – Thêm tài khoản demo `khach2@demo.local` và làm mới đơn tương lai của tài khoản này mỗi lần seed** `[Q15]`: để lưới luôn có ô "Đã đặt" trong 14 ngày tới dù seed chạy lâu rồi. Đề xuất đồng ý.
- [ ] **TL-12 – Sân cho đơn seed "hôm nay"** (mới, 2026-11-11): Q-QA-10 chốt "sân Pickleball đầu tiên của Ánh Dương", nhưng seed hiện tại Ánh Dương chỉ có bóng đá + cầu lông. Đề xuất: dùng "Sân 1" của "CLB Pickleball Sao Mai" (giữ ý "sân Pickleball", không phải thêm sân mới cho Ánh Dương). Phương án khác: thêm sân Pickleball cho Ánh Dương (đổi dữ liệu seed các bước trước đang dùng – không khuyến nghị).
