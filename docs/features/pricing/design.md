# Thiết kế: Admin quản lý bảng giá

- **Slug:** `pricing`
- **Trạng thái:** Đã duyệt (2026-11-09; Q1–Q13 và TL-1..TL-9 chốt theo đề xuất). Cập nhật 2026-11-09 theo Q-QA-01..07 (`test-cases.md`) – xem mục 9
- **Yêu cầu:** [requirements.md](requirements.md) (Q1–Q13 chưa duyệt; thiết kế theo **đề xuất mặc định**, chỗ ghi `[Qn]` phụ thuộc đề xuất đó)
- **Google Doc:** không dùng
- **Giao diện:** không có màn hình Figma (bước 3 lộ trình: Figma "Không"; `/admin/pricing` không thuộc 5 màn hình chính)
- **ADR mới:** [ADR-0005](../../adr/0005-bang-gia-khoa-dong-san-va-tinh-gia-theo-phut.md) (ghi bảng giá dưới khoá dòng sân, thay thế cả ngày, tính giá theo phút qua nhiều khung)

## 1. Tóm tắt giải pháp

Thêm module backend `pricing` với 5 route quản trị dưới `/api/admin/courts/:id/price-rules` (xem, lưu cả ngày, sao chép sang ngày khác, sao chép sang sân khác, danh sách sân đích). Mọi lệnh ghi `price_rules` chạy trong transaction đã khoá dòng `courts` bằng `FOR UPDATE` (cùng khoá với đặt sân, ADR-0001), ghi theo kiểu **thay thế cả ngày**, tất cả hoặc không. Hàm tính giá mới là hàm thuần `calcPriceFromRules` (tách theo phút qua nhiều khung, làm tròn một lần) thay cho `calcPrice` trong `booking.service.ts`. **Không cần migration** `[Q6]`. Frontend thêm trang `/admin/pricing` trong khung admin có sẵn: chọn cụm + sân con (trên URL), xem 7 ngày (375px: tab), sửa một ngày trong dialog bằng RHF `useFieldArray`.

## 2. API

Quy ước chung (giống `venues`, design 2):
- Router `adminPricingRouter = Router({ mergeParams: true })`, gắn tại `app.use("/api/admin/courts/:id/price-rules", adminPricingRouter)` **trước** `adminCourtRouter` (để `requireAuth` không chạy hai lần). Mở đầu bằng `router.use(requireAuth, requireRole(Role.ADMIN))`, rồi `validate(..., "params")`, `validate(body)`, controller. Chưa đăng nhập → 401; sai vai trò → 403 `FORBIDDEN` (AC-01.6).
- `:id` = mã sân con, dùng `idParamSchema` (`lib/commonSchemas.ts`). Sân con không có → 404 `COURT_NOT_FOUND` "Không tìm thấy sân con" (AC-02.7).
- Giá trong **request** là số nguyên (`300000`); trong **response** là chuỗi Decimal (`"300000"`), giống `totalPrice` của đơn. Web hiển thị bằng `formatVnd`.
- Giờ `HH:mm` giờ Việt Nam, `24:00` là cuối ngày (ADR-0004). `dayOfWeek` 0 = Chủ nhật … 6 = Thứ bảy (BR-02); API trả theo 0..6, web tự sắp Thứ 2 → Chủ nhật.
- Sân / cụm / môn đang ngừng vẫn xem, sửa, sao chép được (BR-11).

| Method | Đường dẫn | Quyền | Mô tả | User story |
| --- | --- | --- | --- | --- |
| GET | `/api/admin/courts/:id/price-rules` | ADMIN | Bảng giá 7 ngày của sân con + thông tin sân / cụm / môn, khoảng chưa có giá, khung ngoài giờ mở cửa | US-01 |
| PUT | `/api/admin/courts/:id/price-rules/days/:dayOfWeek` | ADMIN | Lưu cả ngày: thay toàn bộ khung của ngày bằng danh sách mới (rỗng = xoá hết) | US-02 |
| POST | `/api/admin/courts/:id/price-rules/copy-days` | ADMIN | Sao chép khung của một ngày sang các ngày khác của cùng sân | US-03 |
| GET | `/api/admin/courts/:id/price-rules/copy-targets` | ADMIN | Sân con cùng môn (mọi cụm) có thể nhận bản sao `[Q2]` | US-04 |
| POST | `/api/admin/courts/:id/price-rules/copy-courts` | ADMIN | Sao chép bảng giá 7 ngày sang các sân con khác cùng môn | US-04 |

### 2.1 Schema Zod (`pricing.schema.ts`)

Bản giống hệt ở `web/src/lib/validation/pricing.ts` (cùng câu thông báo), có `pricing.parity.test.ts` như `venues.parity.test.ts`.

| Trường | Ràng buộc | Thông báo |
| --- | --- | --- |
| `startTime` | `string`, regex `^([01]\d\|2[0-3]):(00\|30)$` (`00:00`–`23:30`) | "Giờ phải là mốc 00 hoặc 30 phút" |
| `endTime` | `string`, regex `^(([01]\d\|2[0-3]):(00\|30)\|24:00)$` – **nhận cả `00:00` về định dạng** (Q-QA-01); `00:00` bị chặn ở refine dưới | "Giờ phải là mốc 00 hoặc 30 phút" |
| (refine từng khung) | `hhmmToMinutes(end) > hhmmToMinutes(start)` → `path: ["endTime"]`. `endTime = "00:00"` (0 phút) hoặc ≤ `startTime` (kể cả qua nửa đêm `23:30–00:30`) đều rơi vào đây (khung tối thiểu 30 phút là hệ quả của lưới 30 phút) | "Giờ kết thúc phải sau giờ bắt đầu" |
| `pricePerHour` | `z.number({ error: "Vui lòng nhập giá" })` rồi **một** `.refine(isValidPrice, { error: <câu giới hạn> })` với `isValidPrice = v => Number.isInteger(v) && v >= 10_000 && v <= 10_000_000 && v % 1_000 === 0` `[Q8]` (Q-QA-03) | Thiếu / `null` / chuỗi / sai kiểu: "Vui lòng nhập giá"; `0`, âm, lẻ, ngoài biên: "Giá từ 10.000 ₫ đến 10.000.000 ₫ mỗi giờ, là bội số của 1.000 ₫" |
| `rules` (body PUT) | mảng `0..48` phần tử (rỗng hợp lệ = xoá cả ngày) | "Mỗi ngày tối đa 48 khung giá" |
| (refine `rules`) | sắp theo `start`, khung chồng khi `overlaps(aStart, aEnd, bStart, bEnd)` trên số phút (BR-04); lỗi gắn `path: ["rules", i, "startTime"]` của khung **bắt đầu sau** | "Khung giờ bị chồng với khung 06:00 – 17:00" (giờ của khung kia) |
| `dayOfWeek` (params) | `z.coerce.number().int().min(0).max(6)`; schema `dayParamSchema = idParamSchema.extend({ dayOfWeek })` | "Ngày trong tuần không hợp lệ" |
| `fromDay` (copy-days) | int 0–6 | "Ngày trong tuần không hợp lệ" |
| `toDays` (copy-days) | mảng int 0–6, `1..6` phần tử, không trùng nhau, không chứa `fromDay` | "Chọn ít nhất một ngày"; "Ngày đích không được trùng ngày nguồn"; "Danh sách ngày bị trùng" |
| `targetCourtIds` (copy-courts) | mảng id (như `idParamSchema`), `1..50` phần tử, không trùng (BR-13) | "Chọn ít nhất một sân con"; "Tối đa 50 sân con mỗi lần"; "Danh sách sân con bị trùng" |

- **Cách viết Zod để ra đúng câu (Zod 4, Q-QA-01, Q-QA-03):**
  ```ts
  const ruleSchema = z
    .object({
      startTime: z.string().regex(START_RE, { error: MSG.timeStep }),
      endTime: z.string().regex(END_RE, { error: MSG.timeStep }),   // END_RE nhận 00:00..23:30 và 24:00
      pricePerHour: z
        .number({ error: MSG.priceRequired })                       // undefined, null, "300000", true, [..], NaN
        .refine(isValidPrice, { error: MSG.priceRange }),           // 0, -300000, 9000, 10500, 300000.5, 1e20
    })
    .superRefine((r, ctx) => {
      // Zod 4 chỉ chạy refine của object khi mọi trường đã hợp lệ, nên ở đây cả hai giờ đúng định dạng
      if (hhmmToMinutes(r.endTime) <= hhmmToMinutes(r.startTime))
        ctx.addIssue({ code: "custom", path: ["endTime"], message: MSG.endAfterStart });
    });
  ```
  - Không dùng `z.coerce.number()` và không `z.preprocess`: chuỗi `"300000"` phải báo "Vui lòng nhập giá" (TC-017). Ô giá ở web tự parse sang `number` trước khi đưa vào form, chuỗi rỗng → `undefined`.
  - Một `refine` gộp thay cho chuỗi `.int().min().max().multipleOf()` để mỗi ô chỉ có **một** câu lỗi (TC-016).
  - Refine chồng nhau của `rules` (dòng dưới cùng bảng) cũng là `superRefine` ở mức mảng, chỉ chạy khi mọi khung đã hợp lệ; dùng `findOverlap` (2.2) nên chỉ báo **cặp đầu tiên** (Q-QA-04, chấp nhận ở bản 1).
- `z.object` bỏ trường lạ (`id`, `courtId`, `label`…): client không chọn được sân / ngày qua body, chỉ qua đường dẫn.
- Kiểm tra giờ mở cửa (BR-03 vế sau) cần dữ liệu DB nên làm ở service (2.4), không ở Zod. Web có thêm refine giờ mở cửa phía client với cùng câu (2.1 bản web nhận `openTime`, `closeTime` qua hàm `makeDayRulesFormSchema(open, close)`).
- Không có cột `label` `[Q6]`.

### 2.2 Hàm thuần dùng chung (`pricing.calc.ts`, test riêng `pricing.calc.test.ts`)

Mọi hàm làm việc trên **phút trong ngày** (0–1440), không đụng DB, không đụng `Date`:

```ts
type Slot = { start: number; end: number };                       // phút, nửa mở [start, end)
type PricedSlot = Slot & { pricePerHour: Prisma.Decimal };

// BR-07. null khi có phút nào của [start, end) không thuộc khung nào.
calcPriceFromRules(rules: PricedSlot[], start: number, end: number): Prisma.Decimal | null
// BR-09. Các khoảng trong [open, close) chưa được khung nào phủ.
findGaps(rules: Slot[], open: number, close: number): Slot[]
// BR-03. Khung có nằm trong giờ mở cửa không: open <= start && end <= close.
isWithinHours(rule: Slot, open: number, close: number): boolean
// BR-04. Cặp (i, j) chồng nhau đầu tiên theo thứ tự giờ bắt đầu, hoặc null. Zod refine dùng lại.
// Chỉ báo một cặp (Q-QA-04): 3 khung chồng nhau thì sửa xong cặp đầu mới thấy cặp sau.
findOverlap(rules: Slot[]): { index: number; otherIndex: number } | null
```

**Thuật toán `calcPriceFromRules`** (quét một lần, không cộng trùng kể cả khi dữ liệu cũ lỡ chồng nhau):
1. Sắp `rules` theo `start`. `cursor = start`, `sum = Decimal(0)` (đơn vị: đồng × phút / giờ).
2. Với mỗi khung có `end > cursor` và `start < end_đơn`: nếu `rule.start > cursor` → có khoảng hở → trả `null`. Ngược lại `segEnd = min(rule.end, end_đơn)`; `sum += pricePerHour × (segEnd − cursor)`; `cursor = segEnd`; dừng khi `cursor >= end_đơn`.
3. Hết vòng mà `cursor < end_đơn` → `null`.
4. Trả `sum.div(60).toDecimalPlaces(0, Prisma.Decimal.ROUND_HALF_UP)` – làm tròn **một lần** ở tổng `[Q5]`.

Ví dụ test bắt buộc (AC-05.x): `[06:00–17:00 = 200k, 17:00–23:00 = 300k]`: `16:00–18:00` → 500.000; `16:30–18:00` → 400.000; `18:00–20:00` → 600.000; `[21:00–24:00 = 250k]`, `22:00–24:00` (end = 1440) → 500.000; chỉ có khung tới `17:00`, `16:00–18:00` → `null`; khoảng hở giữa hai khung → `null`; khung kề nhau đúng mốc → không coi là hở; giá 125.000 × 30 phút → 62.500 (không làm tròn sai); dữ liệu chồng nhau không bị tính hai lần.

**Hàm có DB** `quoteBookingPrice(tx, courtId, startAt, endAt)` trong `pricing.service.ts`:
```
{ dayOfWeek, minuteOfDay } = toVietnamParts(startAt)        // ngày tính giá = ngày của giờ bắt đầu (giờ VN)
end = minuteOfDay + diffMinutes(startAt, endAt)             // ADR-0004: có thể là 1440; KHÔNG đổi endAt sang giờ VN
rules = tx.priceRule.findMany({ where: { courtId, dayOfWeek } })
total = calcPriceFromRules(rules → phút, minuteOfDay, end)
total === null → throw unprocessable("NO_PRICE_RULE", "Sân chưa có giá cho khung giờ này")
```
- **Đơn qua nửa đêm** (`end > 1440`, ví dụ 23:00–01:00): khung giá không vượt `24:00` nên luôn thiếu phút → 422 `NO_PRICE_RULE`. Không tách đơn sang ngày hôm sau (TL-4). Bước 5 chặn đơn ngoài giờ mở cửa (`OUTSIDE_OPENING_HOURS`) trước khi tới bước tính giá.
- Khung nằm ngoài giờ mở cửa hiện tại (BR-10) vẫn được dùng để tính giá; việc chặn đơn ngoài giờ mở cửa thuộc bước 5 `[Q9]`.

### 2.3 `GET /api/admin/courts/:id/price-rules`

- Đọc sân con kèm `venue`, `sport` và `priceRules` (sắp `dayOfWeek, startTime`); không khoá. `findGaps` / `isWithinHours` tính theo giờ mở cửa **hiện tại** của cụm.
- **200:**
```json
{
  "data": {
    "court": {
      "id": 5, "name": "Sân 1", "isActive": true, "bookable": true,
      "sport": { "id": 2, "name": "Pickleball", "isActive": true },
      "venue": { "id": 2, "name": "CLB Pickleball Sao Mai", "openTime": "06:00", "closeTime": "23:00", "isActive": true }
    },
    "days": [
      { "dayOfWeek": 0, "rules": [], "gaps": [{ "startTime": "06:00", "endTime": "23:00" }] },
      { "dayOfWeek": 1,
        "rules": [
          { "id": 11, "startTime": "06:00", "endTime": "17:00", "pricePerHour": "120000", "outsideOpeningHours": false }
        ],
        "gaps": [{ "startTime": "17:00", "endTime": "23:00" }] }
    ]
  }
}
```
  `days` luôn đủ 7 phần tử, thứ tự `dayOfWeek` 0..6. `bookable` tính bằng `court.policy.ts` (AC-01.4: web hiện "Sân đang ngừng nhận đơn" khi `false`). Kiểu `DayPricing = { dayOfWeek, rules, gaps }` dùng lại ở 2.4.

### 2.4 `PUT /api/admin/courts/:id/price-rules/days/:dayOfWeek` – lưu cả ngày (BR-12)

- **Body:** `{ rules: [{ startTime, endTime, pricePerHour }] }` (2.1). Rỗng → xoá hết khung của ngày (AC-02.3).
- **Xử lý** (một `prisma.$transaction`, xem sơ đồ 2.8):
  1. Khoá: `SELECT c.id, v.open_time, v.close_time FROM courts c JOIN venues v ON v.id = c.venue_id WHERE c.id = ? FOR UPDATE OF c FOR SHARE OF v`. Không có dòng → 404 `COURT_NOT_FOUND`.
  2. Mỗi khung phải `isWithinHours` theo giờ mở cửa vừa đọc; sai → 422 `PRICE_OUTSIDE_OPENING_HOURS`, `details: [{ field: "rules.1.startTime", message: "Khung giờ phải nằm trong giờ mở cửa 06:00 – 23:00" }]` (liệt kê mọi khung sai) (AC-02.5).
  3. Xoá **theo khoá chính** (2.12): `ids = priceRule.findMany({ where: { courtId, dayOfWeek }, select: { id } })` (đọc thường), có id thì `priceRule.deleteMany({ where: { id: { in: ids } } })`; rồi `priceRule.createMany(rules đã sắp theo start)`. Không dùng `deleteMany({ where: { courtId, dayOfWeek } })`.
  4. Đọc lại khung của ngày, trả `DayPricing`.
- **200:** `{ data: DayPricing }`. Gọi lại cùng body → cùng kết quả (idempotent), nên bấm "Lưu" hai lần không tạo trùng (AC-02.7; web vẫn khoá nút khi đang gửi).
- Hai Quản lý cùng lưu một ngày: lần sau chờ khoá rồi ghi đè `[Q10]`; không bao giờ ra khung chồng nhau vì "xoá + tạo" của hai bên không xen kẽ.

### 2.5 `POST /api/admin/courts/:id/price-rules/copy-days` (US-03, BR-13)

- **Body:** `{ fromDay: 1, toDays: [2, 3, 4, 5] }`.
- **Xử lý:** khoá như 2.4 → đọc khung của `fromDay`; rỗng → 422 `PRICE_SOURCE_EMPTY` "Ngày này chưa có khung giá để sao chép" (AC-03.3). Khung nguồn phải nằm trong giờ mở cửa (nguồn có khung "Ngoài giờ mở cửa" do BR-10) → 422 `PRICE_OUTSIDE_OPENING_HOURS` "Khung 05:00 – 06:00 nằm ngoài giờ mở cửa 06:00 – 23:00, hãy sửa ngày nguồn trước". Rồi xoá theo khoá chính các khung của `toDays` (đọc id trước, như 2.4 bước 3) + `createMany` (khung nguồn × mỗi ngày đích).
- `PRICE_SOURCE_EMPTY`: API dùng **một mã** cho cả 2.5 và 2.7, `message` khác nhau chỉ để đọc log / Postman; web không hiện `message` mà chọn câu theo dialog đang mở (Q-QA-02, mục 4).
- **200:** `{ data: PricingTable }` (giống 2.3) để web thay cache một lần. Hộp thoại "sẽ bị thay thế" (AC-03.2) tính ở web từ dữ liệu đang có.

### 2.6 `GET /api/admin/courts/:id/price-rules/copy-targets` (US-04, `[Q2]`)

- Sân con **cùng môn** với sân nguồn, ở **mọi cụm**, trừ chính nó; gồm cả sân / cụm đang ngừng (có cờ). Sắp theo tên cụm, rồi tên sân (`Intl.Collator("vi", { numeric: true })` ở web).
- **200:**
```json
{ "data": [
  { "id": 6, "name": "Sân 2", "isActive": true,
    "venue": { "id": 2, "name": "CLB Pickleball Sao Mai", "openTime": "06:00", "closeTime": "23:00", "isActive": true },
    "sameVenue": true, "ruleCount": 11, "fitsOpeningHours": true }
] }
```
  `fitsOpeningHours` = mọi khung **hiện tại** của sân nguồn nằm trong giờ mở cửa của cụm đích; web hiện mục `false` mờ kèm lý do để Quản lý biết trước (AC-04.3). Server vẫn kiểm tra lại khi sao chép.

### 2.7 `POST /api/admin/courts/:id/price-rules/copy-courts` (US-04, BR-13)

- **Body:** `{ targetCourtIds: [6, 7] }`.
- **Trước transaction** (cập nhật sau review, mục 10): đọc bảng giá nguồn (đọc thường, không khoá) và dựng sẵn danh sách dòng cần ghi (khung nguồn × đích). Đây chỉ là **bản nháp** để rút ngắn thời gian giữ khoá; mọi quyết định dựa trên bản đọc sau khoá ở bước 3.
- **Xử lý** (một transaction):
  1. Khoá **sân nguồn + mọi sân đích** trong một câu, theo `id` tăng dần: `SELECT id, name, venue_id, sport_id FROM courts WHERE id IN (...) ORDER BY id FOR UPDATE` (không JOIN để thứ tự khoá chắc chắn theo khoá chính). Kiểm tra bước 2, **rồi** mới `SELECT id, name, open_time, close_time FROM venues WHERE id IN (<cụm của các sân đích>) ORDER BY id FOR SHARE` – chỉ khoá cụm **đích** (cụm nguồn không tham gia kiểm tra, Q-QA-07). Thứ tự "mọi `courts` theo id → mọi `venues` theo id" là bắt buộc (2.12).
  2. Không có sân nguồn → 404 `COURT_NOT_FOUND`. Thiếu sân đích nào, hoặc đích chứa chính sân nguồn → 422 `INVALID_TARGET_COURT` "Danh sách sân con không hợp lệ, vui lòng tải lại". Đích khác môn → 422 `SPORT_MISMATCH` "Chỉ sao chép được sang sân con cùng môn" (AC-04.2).
  3. Đọc lại khung của sân nguồn **sau khoá** (lần đọc thường đầu tiên của transaction nên thấy bản đã commit mới nhất). Rỗng → 422 `PRICE_SOURCE_EMPTY` "Sân con chưa có bảng giá để sao chép". Khác bản nháp (id, ngày, giờ, giá hoặc thứ tự) → dựng lại dữ liệu ghi từ bản sau khoá; giống → dùng bản nháp.
  4. Với **mọi** đích, mọi khung nguồn phải nằm trong giờ mở cửa của cụm đích; gom tất cả lỗi → 422 `PRICE_OUTSIDE_OPENING_HOURS`, `message` = câu đầu tiên, `details: [{ field: "targetCourtIds", message: "Sân 5 (Cụm XYZ): khung 05:00 – 06:00 nằm ngoài giờ mở cửa" }, ...]` – không sao chép đích nào (AC-04.3). **Chỉ kiểm giờ mở cửa của cụm đích** (Q-QA-07): khung nguồn nằm ngoài giờ cụm nguồn (ví dụ `05:00–06:00` khi cụm nguồn mở `06:00`) vẫn sao chép được sang cụm đích mở từ `05:00`. Khác copy-days (2.5, TL-8) vì ở đó ngày đích dùng chung giờ mở cửa với nguồn.
  5. Xoá theo khoá chính mọi khung của các sân đích (đọc id trước, như 2.4 bước 3) + ghi khung nguồn × đích (tối đa 50 × 7 × 48 = 16.800 dòng), **chia lô 2.000 dòng** (2.000 × 5 cột = 10.000 tham số mỗi câu, dưới giới hạn 65.535 placeholder của MySQL). Ghi bằng `INSERT ... VALUES (...), (...)` có tham số (`Prisma.sql` / `Prisma.join`, không ghép chuỗi) thay cho `createMany`: 16.800 dòng qua `createMany` + driver adapter mất ~2,4 giây giữ khoá, câu INSERT thô ~0,5 giây. Áp dụng cho mọi lệnh ghi `price_rules` (2.4, 2.5, 2.7).
- **200:** `{ data: { courtCount: 2, ruleCount: 22 } }` → toast "Đã sao chép bảng giá sang 2 sân" (AC-04.1).

### 2.8 Luồng lưu cả ngày – khoá cùng dòng với đặt sân

```mermaid
sequenceDiagram
    participant C as Client (admin)
    participant A as API
    participant D as MySQL
    C->>A: PUT /api/admin/courts/5/price-rules/days/1 {rules}
    A->>A: requireAuth, requireRole(ADMIN), validate params + body (định dạng, giá, chồng nhau)
    alt Dữ liệu sai
        A-->>C: 400 BAD_REQUEST {details}
    end
    A->>D: BEGIN; SELECT c.id, v.open_time, v.close_time ... FOR UPDATE OF c FOR SHARE OF v
    Note over A,D: Lần lưu khác / đơn đặt cùng sân 5 phải chờ tới COMMIT
    alt Không có sân
        A->>D: ROLLBACK
        A-->>C: 404 COURT_NOT_FOUND
    else Có khung ngoài giờ mở cửa
        A->>D: ROLLBACK
        A-->>C: 422 PRICE_OUTSIDE_OPENING_HOURS {details}
    else Hợp lệ
        A->>D: DELETE FROM price_rules WHERE court_id = 5 AND day_of_week = 1
        A->>D: INSERT price_rules (danh sách mới)
        A->>D: COMMIT
        A-->>C: 200 { data: DayPricing }
    end
```

Sao chép (2.5, 2.7) đi theo cùng khung: khoá → kiểm tra mọi đích → xoá + tạo → commit, lỗi ở bất kỳ đích nào thì rollback toàn bộ. Cả ba route ghi chạy trong `withDeadlockRetry` (2.12): MySQL báo deadlock (1213) thì chạy lại **cả transaction** từ câu khoá, tối đa 3 lần.

### 2.9 Sửa `POST /api/bookings` (code có sẵn) – tính giá nhiều khung (BR-07, ADR-0005)

Trong `api/src/modules/bookings/booking.service.ts`:
- Xoá hàm `calcPrice` và dòng TODO; import `quoteBookingPrice` từ `../pricing/pricing.service`.
- Giữ nguyên thứ tự: câu khoá `FOR UPDATE OF c FOR SHARE OF v, s` (**phải là câu đầu tiên** của transaction, thêm ghi chú) → kiểm tra `isBookable` → tìm đơn trùng → `quoteBookingPrice(tx, courtId, startAt, endAt)` → `booking.create`.
- **Không cần khoá thêm** (ADR-0005): mọi đường ghi `price_rules` đều khoá `FOR UPDATE` dòng `courts` trước, nên ghi giá và đặt sân **cùng sân** xếp hàng nhau. Snapshot REPEATABLE READ của transaction đặt sân được tạo ở lần đọc thường đầu tiên (tìm đơn trùng), tức là sau khi đã có khoá, nên đơn luôn đọc bảng giá đã commit mới nhất: đơn chạy xong trước khi lưu giá → giá cũ; sau → giá mới. Đơn đã tạo không bị tính lại (BR-08).

```mermaid
sequenceDiagram
    participant K as Client (khách)
    participant Q as Client (admin)
    participant A as API
    participant D as MySQL
    K->>A: POST /api/bookings {courtId:5, 16:00–18:00}
    A->>D: BEGIN; SELECT ... courts c ... FOR UPDATE OF c FOR SHARE OF v, s
    Q->>A: PUT /api/admin/courts/5/price-rules/days/2
    A->>D: BEGIN; SELECT ... FOR UPDATE OF c (chờ)
    A->>D: (đơn) tìm đơn trùng, đọc price_rules ngày 2
    alt Thiếu phút có giá
        A->>D: ROLLBACK (đơn)
        A-->>K: 422 NO_PRICE_RULE
    else Đủ
        A->>A: calcPriceFromRules → 500.000
        A->>D: INSERT booking; COMMIT
        A-->>K: 201 { totalPrice: "500000" }
    end
    D-->>A: (admin) có khoá, đọc giờ mở cửa
    A->>D: DELETE + INSERT price_rules; COMMIT
    A-->>Q: 200 (đơn vừa tạo vẫn giữ 500.000)
```

### 2.10 Bảng mã lỗi

| HTTP | `error.code` | Khi nào | Thông báo hiển thị (frontend) |
| --- | --- | --- | --- |
| 400 | `BAD_REQUEST` | Dữ liệu sai, chồng nhau (`details` theo trường) | Câu dưới từng ô (2.1) |
| 401 | `UNAUTHORIZED` / `SESSION_EXPIRED` | Chưa đăng nhập / phiên hết | "Bạn cần đăng nhập" (chuyển `/login?next=`) |
| 403 | `FORBIDDEN` | Không phải ADMIN (AC-01.6) | "Bạn không có quyền thực hiện thao tác này" |
| 404 | `COURT_NOT_FOUND` | Sân con không có (AC-02.7) | "Không tìm thấy sân con" |
| 422 | `PRICE_OUTSIDE_OPENING_HOURS` | Khung ngoài giờ mở cửa của cụm (đích) (AC-02.5, AC-04.3) | Câu trong `details` (dưới khung lỗi / trong hộp thoại sao chép) |
| 422 | `PRICE_SOURCE_EMPTY` | Ngày / sân nguồn chưa có khung (AC-03.3). Một mã cho cả hai route (Q-QA-02) | Web chọn theo dialog: copy-days → "Ngày này chưa có khung giá để sao chép"; copy-courts → "Sân con chưa có bảng giá để sao chép" |
| 503 | `SERVER_BUSY` | Hết 3 lần thử lại do deadlock (2.12, đường lui, không mong đợi xảy ra); chờ khoá dòng quá `innodb_lock_wait_timeout` (MySQL 1205) hoặc transaction quá `timeout` / `maxWait` (Prisma P2028) – áp dụng cho **mọi** route, kể cả `POST /api/bookings` (2.12 (4)) | "Hệ thống đang bận, vui lòng thử lại" |
| 422 | `INVALID_TARGET_COURT` | Sân đích không tồn tại / là sân nguồn | "Danh sách sân con không hợp lệ, vui lòng tải lại" |
| 422 | `SPORT_MISMATCH` | Sân đích khác môn (AC-04.2) | "Chỉ sao chép được sang sân con cùng môn" |
| 422 | `NO_PRICE_RULE` | **(đặt sân)** có phút của đơn chưa có giá (AC-05.5) | "Sân chưa có giá cho khung giờ này" |

### 2.11 Cấu trúc module backend

```
api/src/modules/pricing/
  pricing.routes.ts      adminPricingRouter (mergeParams), 5 route
  pricing.controller.ts  đọc req.validated.params / req.body, trả { data }
  pricing.service.ts     getPricing, saveDay, copyDays, listCopyTargets, copyToCourts, quoteBookingPrice
  pricing.schema.ts      ruleSchema, saveDaySchema, dayParamSchema, copyDaysSchema, copyCourtsSchema, PRICING_MESSAGES
  pricing.calc.ts        hàm thuần 2.2 (+ toSlot: đổi dòng price_rules sang phút bằng hhmmToMinutes)
  pricing.calc.test.ts · pricing.schema.test.ts · pricing.int.test.ts · pricing.concurrency.int.test.ts
```
- Tận dụng: `idParamSchema` (`lib/commonSchemas.ts`), `validate(schema, "params")`, `hhmmToMinutes`, `toVietnamParts`, `diffMinutes`, `isBookable` / `toCourtItem` (`court.policy.ts`), `AppError` helpers (`unprocessable`, `notFound` – thêm `AppError(404, "COURT_NOT_FOUND", …)` như module `courts`).
- `utils/time.ts`: `overlaps` có **hai overload** (4 tham số `number`, hoặc 4 tham số `Date`) để dùng cho cả phút (khung giá) và `Date` (đơn); trộn số với `Date` là lỗi biên dịch (bản đầu dùng generic `<T extends number | Date>`, đổi sau review). Test cũ giữ nguyên, thêm ca số phút. Không viết lại phép so sánh chồng nhau ở chỗ khác.
- Helper `formatRange(start, end)` → `"06:00 – 17:00"` trong `pricing.calc.ts` để ghép câu lỗi tiếng Việt.

### 2.12 Thứ tự khoá và deadlock (Q-QA-06)

**Deadlock không được chấp nhận**: TC-104 (copy-courts song song, 10 vòng) ra `500` / 1213 là Fail. Bỏ cách "trả 500 cho người dùng thử lại" của bản trước. Giải pháp có 3 lớp:

**(1) Một thứ tự khoá chung cho mọi transaction đụng tới sân:** `courts` (theo `id` tăng dần) → `venues` / `sports` (`FOR SHARE`, theo `id` tăng dần). Rà các transaction hiện có:

| Transaction | Khoá theo thứ tự | Ghi chú |
| --- | --- | --- |
| Đặt sân (`booking.service.ts`) | 1 `courts` X → `venues` S, `sports` S | Một câu JOIN `WHERE c.id = ?`: khoá dòng `venues` / `sports` phụ thuộc `c.venue_id`, `c.sport_id` nên InnoDB luôn đọc (khoá) `courts` trước. Đọc `bookings`, `price_rules` là đọc thường (không khoá) |
| Lưu ngày 2.4, copy-days 2.5 | 1 `courts` X → `venues` S | Cùng dạng câu JOIN với đặt sân |
| copy-courts 2.7 | n `courts` X theo id → các `venues` S theo id | Hai câu riêng, `ORDER BY id` |
| Sửa sân con (`court.service.ts`) | 1 `courts` X → `sports` S | Không đụng `venues`, `price_rules` |
| Sửa cụm (`venue.service.ts`) | 1 `venues` X, không khoá `courts` | Chỉ đọc thường `bookings` rồi `UPDATE venues` |
| Ngừng cụm / sân / môn | Một câu `UPDATE` một dòng | Không giữ khoá thứ hai |

Không transaction nào giữ khoá `venues` / `sports` rồi xin khoá `courts`, và mọi transaction khoá nhiều sân đều xin theo `id` tăng dần, nên không có vòng chờ giữa các dòng `courts` / `venues` / `sports`. Đặt sân chỉ khoá một sân, chờ copy-courts thì chưa giữ khoá nào khác → không tạo vòng.

**(2) Không để `price_rules` sinh gap lock:** `DELETE ... WHERE court_id = ? AND day_of_week = ?` trên index không duy nhất ở REPEATABLE READ lấy **gap lock** tới bản ghi kế tiếp, mà bản ghi đó có thể thuộc **sân khác**. Hai transaction ghi giá cho hai sân **khác nhau** đang chưa có khung (ví dụ copy-courts sang sân 4 và lưu ngày cho sân 6, khung kế tiếp thuộc sân 7) cùng giữ gap lock trên một khe rồi cùng `INSERT` vào khe đó → deadlock 1213, khoá dòng `courts` không ngăn được. Vì vậy mọi lệnh xoá `price_rules` làm theo **khoá chính**: đọc thường lấy `id` (an toàn vì đã giữ khoá dòng sân, không ai khác ghi giá sân này; snapshot tạo sau câu khoá) → `DELETE ... WHERE id IN (...)` (chỉ khoá đúng các dòng đó) → `INSERT`. Không còn ai lấy gap lock trên `price_rules` (đặt sân và GET chỉ đọc thường), nên `INSERT` của các sân khác nhau không chặn nhau. Khoá kiểm khoá ngoại khi `INSERT` (S trên dòng `courts` cha) rơi vào dòng mình đã giữ X.

**(3) Lưới an toàn – thử lại có giới hạn:** (1) và (2) loại bỏ mọi vòng chờ đã biết, nhưng không chứng minh được tuyệt đối với InnoDB (kế hoạch truy vấn, purge bản ghi đã xoá, đường ghi mới sau này). Nên 3 route ghi của pricing bọc transaction bằng `withDeadlockRetry`:
- `api/src/lib/transaction.ts`: `withDeadlockRetry<T>(run: () => Promise<T>, { label, maxAttempts = 3 })`; `label` (ví dụ `"pricing.copyToCourts"`) chỉ để ghi log; `run` mở `prisma.$transaction` mới mỗi lần (thử lại **cả transaction** từ câu khoá, không thử lại từng câu).
- Bộ đếm số lần thử lại (`getDeadlockRetryCount` / `resetDeadlockRetryCount`) **chỉ phục vụ test** đồng thời (kỳ vọng 0); code chạy thật không đọc giá trị này.
- Nhận diện deadlock bằng `isDeadlock(err)` trong `lib/prismaErrors.ts` (cạnh `isUniqueViolation`): Prisma `P2034` hoặc mã MySQL gốc `1213` / `ER_LOCK_DEADLOCK` trong lỗi của driver adapter (BE viết test đơn vị với lỗi thật lấy từ một deadlock dựng tay). Chỉ thử lại deadlock; **không** thử lại `1205` (lock wait timeout), `AppError` hay lỗi khác.
- Chờ ngẫu nhiên 20–80 ms trước lần thử lại; ghi log cảnh báo (tên route, lần thử, không ghi body).
- Hết 3 lần vẫn deadlock → 503 `SERVER_BUSY` "Hệ thống đang bận, vui lòng thử lại". Mã này chỉ là đường lui; QA vẫn coi 503 trong TC-104 là Fail.
- Không bọc `POST /api/bookings` ở chức năng này: theo bảng (1) đặt sân không thể nằm trong vòng chờ với các route pricing; thêm retry cho đặt sân là thay đổi hành vi bước 5, để quyết định ở đó nếu cần.

**(4) Chờ khoá quá lâu và thời gian transaction (cập nhật sau review, mục 10):** deadlock đã được loại trừ, nhưng một lệnh vẫn có thể phải **chờ** khoá dòng sân lâu (ví dụ đặt sân vào đúng sân đang được sao chép 16.800 dòng). Quy tắc:
- `innodb_lock_wait_timeout = 5` giây cho mọi kết nối của app (`initSql` trong `lib/prisma.ts`, hằng `LOCK_WAIT_TIMEOUT_SECONDS`; mặc định MySQL là 50 giây).
- Mọi transaction có khoá dòng – ghi bảng giá, **đặt sân**, sửa sân con, sửa cụm – dùng `LOCKING_TX_OPTIONS = { maxWait: 2_000, timeout: 10_000 }` (pricing trước đây `{ maxWait: 5_000, timeout: 15_000 }`, đặt sân / sân con / cụm dùng mặc định `{ 2_000, 5_000 }`).
- Lý do `timeout` (10 giây) > chờ khoá (5 giây) + thời gian làm việc (sao chép tối đa đo được ~1–1,3 giây): chờ quá lâu thì **MySQL** huỷ câu đang chờ và trả 1205, transaction rollback và kết nối về pool ngay. Nếu ngược lại (Prisma cắt transaction trước, P2028) thì câu đang chờ vẫn treo trên kết nối tới khi MySQL tự hết hạn, chiếm một trong 10 kết nối của pool. Với đặt sân trước đây, mặc định 5 giây của Prisma < 50 giây của MySQL → luôn rơi vào trường hợp xấu đó và trả 500.
- 1205 và P2028 → `errorHandler` trả 503 `SERVER_BUSY` (không lộ chi tiết, log một dòng: lý do + method + path, không có message gốc / tham số). **Không** thử lại tự động (kể cả đặt sân): chờ thêm một lượt 5 giây nữa chỉ làm request treo lâu hơn; người dùng bấm lại.
- Ngưỡng hiệu năng (L1): copy-courts tải tối đa phải xong dưới **2,5 giây** = một nửa thời gian chờ khoá, để đơn đặt sân chờ sau nó không bao giờ chạm 1205 (`pricing.load.int.test.ts`, kèm một đơn đặt song song → 201).
- Test (BE-8): copy-courts song song tập đích giao nhau **và** sang các sân chưa có khung (khe trống liền nhau), lưu ngày cho hai sân khác nhau chưa có khung, copy-courts + đặt sân + sửa giờ mở cửa cụm cùng lúc – 10 vòng, không có 500 / 503, và đếm số lần `withDeadlockRetry` phải thử lại (kỳ vọng 0; > 0 thì báo bug để xem lại thứ tự khoá, retry chỉ che chứ không phải lời giải).

## 3. Database

**Không đổi schema, không có migration** `[Q6]`. Đã rà `price_rules`:

| Cột / index | Hiện có | Kết luận |
| --- | --- | --- |
| `start_time`, `end_time` | `CHAR(5)` `HH:mm` giờ VN | Giữ (ADR-0004); `end_time` nhận `24:00` |
| `price_per_hour` | `DECIMAL(12,0)` | Đúng quy tắc tiền (VND, không `Float`); 10.000.000 ≪ 10^12 |
| `day_of_week` | `INT` | Giữ; giới hạn 0–6 bằng Zod |
| `@@index([courtId, dayOfWeek])` | có | Đủ cho mọi truy vấn (đọc theo sân, theo sân + ngày; xoá theo sân + ngày / theo danh sách sân) |
| FK `court_id` `onDelete: Cascade` | có | Không ảnh hưởng (sân con không xoá cứng, ADR-0003) |

- Không thêm ràng buộc DB cho "không chồng nhau" (MySQL không hỗ trợ ràng buộc khoảng); bảo đảm bằng kiểm tra trong transaction có khoá (ADR-0005). Không thêm unique `(court_id, day_of_week, start_time)`: chỉ bắt được trùng y hệt, không bắt được chồng một phần.
- Nếu chủ dự án chọn có nhãn khung (Q6 = có): migration `price_rule_label` thêm `label VARCHAR(30) NULL` (`label String? @db.VarChar(30)`), Zod `optionalNfcText(30, …)`, hiện cạnh giờ; không ảnh hưởng tính giá.

```mermaid
erDiagram
    venues ||--o{ courts : "có"
    sports ||--o{ courts : "thuộc môn"
    courts ||--o{ price_rules : "có giá"
    courts ||--o{ bookings : "được đặt"
    venues {
        int id PK
        varchar name "150"
        char open_time "HH:mm giờ VN"
        char close_time "HH:mm, tối đa 24:00"
        boolean is_active
    }
    sports {
        int id PK
        varchar name UK "50"
        boolean is_active
    }
    courts {
        int id PK
        varchar name "50"
        boolean is_active
        int venue_id FK
        int sport_id FK
    }
    price_rules {
        int id PK
        int court_id FK "index (court_id, day_of_week)"
        int day_of_week "0 = CN ... 6 = T7"
        char start_time "HH:mm giờ VN, 00:00-23:30"
        char end_time "HH:mm giờ VN, 00:30-24:00"
        decimal price_per_hour "12,0 - VND mỗi giờ"
    }
    bookings {
        int id PK
        int court_id FK
        datetime start_at "UTC"
        datetime end_at "UTC"
        decimal total_price "12,0 - chốt lúc đặt (BR-08)"
        enum status
    }
```

**Seed (`api/prisma/seed.ts`, Q13):** hiện `priceRulesFor` cố định `06:00–17:00` / `17:00–23:00` / cuối tuần `06:00–23:00`, nên cụm "Sân bóng Hoàng Hôn" (`05:30–24:00`) thiếu giá `05:30–06:00` và `23:00–24:00`. Sửa:
- `priceRulesFor(courtId, price, openTime, closeTime)`: ngày thường `open – 17:00` giá thường, `17:00 – close` cao điểm; T7, CN `open – close` giá cuối tuần (nếu `close <= 17:00` thì chỉ một khung).
- Sau khi tạo, seed tự kiểm: `findGaps` rỗng và `findOverlap` null cho mọi sân, sai thì `throw` (dùng hàm thuần của 2.2).
- Hai đơn mẫu giữ nguyên giá (270.000 ₫ và 450.000 / 500.000 ₫) – khớp cách tính mới vì nằm gọn trong một khung. Seed ghi `price_rules` trực tiếp, không cần khoá (chạy một mình).

## 4. Frontend

Không có màn hình nào thuộc **5 màn hình chính cần Figma**; dựng thẳng bằng shadcn/ui. Thêm component shadcn: `checkbox`.

| Màn hình | Đường dẫn | Server / Client | API dùng | Ghi chú (4 trạng thái) |
| --- | --- | --- | --- | --- |
| Bảng giá | `/admin/pricing?venueId=&courtId=&day=` | `app/admin/pricing/page.tsx` (Server): `await requireArea("/admin/pricing")` đầu tiên, `metadata = { title: "Bảng giá" }` (noindex có sẵn ở layout admin); render `PricingPage` (client) | `GET /api/admin/venues?pageSize=50` (ô chọn cụm, TL-1), `GET /api/admin/venues/:id` (sân con), `GET /api/admin/courts/:id/price-rules` | Xem chi tiết dưới bảng |
| Dialog sửa ngày | (trong trang) | Client | `PUT .../days/:dayOfWeek` | RHF + `useFieldArray` |
| Dialog áp dụng cho ngày khác | (trong trang) | Client | `POST .../copy-days` | Checkbox 7 ngày |
| Dialog sao chép sang sân khác | (trong trang) | Client | `GET .../copy-targets`, `POST .../copy-courts` | Danh sách sân đích |

**Trang `/admin/pricing`** (`features/pricing/components/pricing-page.tsx`):
- **Chọn cụm + sân con** (`court-picker.tsx`): hai `Select` (`TOUCH_SELECT`, có `label`), mục đang ngừng có nhãn "Ngừng hoạt động" (AC-01.4). Giá trị nằm trên URL (`router.replace`, F5 / chia sẻ giữ nguyên); URL thiếu / sai → tự chọn cụm đầu tiên và sân con đầu tiên (sắp `Intl.Collator("vi", { numeric: true })`). Đọc / ghi URL trong `features/pricing/nav.ts` (hàm thuần, có test, giống `features/venues/nav.ts`).
- **Đầu bảng giá:** tên sân, môn, "Giờ mở cửa 06:00 – 23:00" (`formatOpeningHours`); `bookable = false` → chú thích "Sân đang ngừng nhận đơn" (AC-01.4). Nút "Sao chép sang sân khác" (vô hiệu khi sân chưa có khung nào).
- **7 ngày** (`week-view.tsx`, thứ tự `DAY_ORDER = [1,2,3,4,5,6,0]`, nhãn "Thứ 2"…"Chủ nhật", tắt "T2"…"CN" trong `features/pricing/days.ts`):
  - < 1024px (ưu tiên 375px): `Tabs` theo ngày (nhãn tắt, cuộn ngang **trong** thanh tab, không cuộn cả trang), ngày đang xem giữ trên URL `day=`.
  - ≥ 1024px: lưới 7 thẻ ngày (`grid-cols-7` hoặc 4 + 3 nếu hẹp).
  - Thẻ ngày (`day-card.tsx`): danh sách `17:00 – 21:00 · 300.000 ₫/giờ` (sắp theo giờ bắt đầu), khung có `outsideOpeningHours` hiện `Badge` "Ngoài giờ mở cửa" (AC-01.3), cảnh báo "Chưa có giá: 17:00 – 23:00" từ `gaps` (AC-01.2, BR-09); nút "Sửa" và "Áp dụng cho ngày khác" (vô hiệu + gợi ý "Ngày này chưa có khung giá để sao chép" khi ngày trống, AC-03.3). Mọi nút `TOUCH_TARGET`; nút chỉ có icon có `aria-label`.
- **4 trạng thái:**
  - Đang tải: skeleton ô chọn + 7 thẻ (mobile: 1 thẻ).
  - Lỗi: danh sách cụm / sân con / bảng giá lỗi → "Không tải được bảng giá" + "Thử lại" (`refetch` đúng query lỗi) (AC-01.5); 404 `COURT_NOT_FOUND` (URL cũ) → "Không tìm thấy sân con" + tự về sân con đầu tiên.
  - Rỗng: chưa có cụm → "Chưa có cụm sân nào" + link `/admin/venues`; cụm chưa có sân con → "Cụm sân chưa có sân con" + link `/admin/venues/[id]`; sân con chưa có khung nào → "Sân con chưa có bảng giá" + nút "Thêm khung giá" (mở dialog Thứ 2) (AC-01.2).
  - Có dữ liệu: như trên.

**Dialog sửa ngày** (`day-editor-dialog.tsx`, mobile: dialog toàn màn hình):
- Form RHF + `zodResolver(makeDayRulesFormSchema(open, close))`, `useFieldArray({ name: "rules" })`. Mỗi dòng: `Select` giờ bắt đầu (`00:00`…`23:30`), `Select` giờ kết thúc (`00:30`…`24:00`) – mốc 30 phút, mặc định chỉ hiện mốc trong giờ mở cửa **cộng giá trị hiện tại** nếu nằm ngoài (BR-10); ô giá `inputMode="numeric"` hiện `300.000`, lưu số trong form (parse bỏ dấu chấm), hậu tố "₫/giờ"; nút xoá `aria-label="Xoá khung 06:00 – 17:00"`.
- "Thêm khung": giờ bắt đầu gợi ý = giờ kết thúc của khung cuối (hoặc giờ mở cửa). Tối đa 48.
- Xem trước trong dialog: "Chưa có giá: …" tính bằng `features/pricing/coverage.ts` (bản web của `findGaps`, test so khớp cùng bộ dữ liệu với API).
- Lỗi chồng nhau / ngoài giờ hiện dưới đúng khung (AC-02.4, AC-02.5). Lỗi máy chủ: `toFormError` – mở rộng để đọc `details` mảng của **mọi** mã lỗi (không chỉ `BAD_REQUEST`), field dạng `rules.1.startTime`.
- "Lưu": vô hiệu khi `isPending` hoặc `!isDirty` (AC-02.7). Thành công: toast "Đã lưu bảng giá", `setQueryData` ngày đó trong `["admin", "pricing", courtId]`, đóng dialog.
- **Rời trang chưa lưu** (AC-02.8, Q-QA-05): chặn đúng hai chỗ – (a) đóng dialog (nút X, nút "Huỷ", bấm ra ngoài, Esc) khi `isDirty` → `AlertDialog` "Bạn có thay đổi chưa lưu. Bỏ thay đổi?"; (b) tải lại / đóng tab → hook `useUnsavedChangesGuard(isDirty)` (`web/src/hooks/`) gắn `beforeunload`. Đổi ngày / sân con / bấm menu chỉ làm được sau khi đóng dialog (dialog là modal) nên đã nằm trong (a). **Không chặn nút Back** của trình duyệt (App Router không có API chặn, TL-6) – giới hạn đã chấp nhận.
- **Ô giá** (Q-QA-03): ô trống → giá trị form `undefined` → "Vui lòng nhập giá"; nhập `0` → câu giới hạn giá.

**Dialog áp dụng cho ngày khác** (`copy-days-dialog.tsx`): `Checkbox` 6 ngày còn lại (`label` từng ô), nút nhanh "Ngày thường (T2–T6)" và "Cuối tuần (T7, CN)" `[Q4]` (bỏ ngày nguồn). Ngày đích đã có khung → câu "Bảng giá hiện có của Thứ 3, Thứ 4 sẽ bị thay thế" trước nút "Áp dụng" (AC-03.2). Thành công → `setQueryData` cả bảng, toast "Đã áp dụng cho 4 ngày".

**Dialog sao chép sang sân khác** (`copy-courts-dialog.tsx`): tải `copy-targets` khi mở (4 trạng thái nhỏ: skeleton / lỗi + "Thử lại" / rỗng "Không có sân con nào cùng môn" / danh sách). Mặc định chỉ hiện sân cùng cụm; công tắc "Hiện sân ở cụm khác" `[Q2]`. Mỗi mục: tên sân, tên cụm, "Đã có bảng giá" nếu `ruleCount > 0`, nhãn "Ngừng hoạt động"; `fitsOpeningHours = false` → vô hiệu kèm "Ngoài giờ mở cửa của cụm". Bước xác nhận: "Bảng giá hiện có của N sân sẽ bị thay thế". Lỗi 422 → hiện danh sách câu trong `details`. Thành công → toast "Đã sao chép bảng giá sang N sân", invalidate `["admin", "pricing"]`.

**Tổ chức code `web/src/features/pricing/`:** `types.ts` (`PricingTable`, `DayPricing`, `PriceRuleItem`, `CopyTarget`), `api.ts` (`usePricing(courtId)`, `useSaveDay`, `useCopyDays`, `useCopyTargets`, `useCopyCourts`; query key `["admin", "pricing", courtId]`, `["admin", "pricing", courtId, "copy-targets"]`), `errors.ts` (`PRICING_ERROR_MESSAGES` theo 2.10, thêm `NO_PRICE_RULE` vào bảng lỗi đặt sân dùng ở bước 5; `PRICE_SOURCE_EMPTY` có hai khoá trong bảng web `PRICE_SOURCE_EMPTY_DAY` / `PRICE_SOURCE_EMPTY_COURT`, hàm `pricingErrorMessage(code, context: "copy-days" | "copy-courts" | "day-editor")` chọn câu theo dialog gọi – Q-QA-02), `days.ts`, `coverage.ts`, `nav.ts`, `components/`. Dùng lại `useVenueList` / `useVenue` của `features/venues/api.ts`.
- `web/src/lib/validation/pricing.ts` + `pricing.parity.test.ts` (cùng câu, cùng kết quả với API trên bộ ca: mốc 15 phút, `24:00`, `00:00` làm giờ kết thúc, chồng / kề nhau, giá 9.000 / 10.000 / 10.000.500 / 10.001.000).
- `web/src/lib/format.ts`: `formatPricePerHour(v)` → `"300.000 ₫/giờ"` (dựa trên `formatVnd`); dùng `formatOpeningHours` cho khoảng giờ.
- `components/layout/admin/nav-items.ts`: bỏ `comingSoon` của "Bảng giá" (AC-01.7), cập nhật `nav-items.test.ts`.

## 5. Rủi ro và cách xử lý

| Rủi ro | Cách xử lý |
| --- | --- |
| Hai Quản lý / hai tab / bấm 2 lần lưu cùng ngày → khung chồng nhau hoặc deadlock (ngày trống không có dòng để khoá) | Khoá dòng `courts` `FOR UPDATE` trước khi xoá + tạo (ADR-0005); thay thế cả ngày nên idempotent. Test song song `Promise.all` 2 PUT khác nhau → cả hai 200, kết quả bằng đúng một trong hai danh sách, không chồng |
| Đặt sân đúng lúc đổi giá | Cùng khoá dòng sân → xếp hàng; đơn đọc giá sau khoá (2.9). Test: PUT giá và POST đơn song song → `totalPrice` bằng giá cũ hoặc giá mới, không lẫn |
| Ai đó thêm câu đọc trước câu khoá trong transaction đặt sân → snapshot cũ | Ghi chú "câu khoá phải là câu đầu tiên" ở code + ADR-0005; review code kiểm tra |
| Deadlock khi sao chép / lưu giá song song (Q-QA-06, không chấp nhận) | 2.12: thứ tự khoá chung `courts` theo id → `venues` theo id; xoá `price_rules` theo khoá chính để không có gap lock giữa các sân; `withDeadlockRetry` tối đa 3 lần làm lưới an toàn, hết lượt → 503 `SERVER_BUSY`. Test song song 10 vòng, kỳ vọng 0 lần thử lại |
| Múi giờ: ngày tính giá, đơn kết thúc `24:00` | `toVietnamParts(startAt)` cho ngày và phút bắt đầu; phút kết thúc = bắt đầu + thời lượng (ADR-0004). Test đơn 22:00–24:00 và đơn bắt đầu 00:30 giờ VN (17:30 UTC hôm trước) |
| Đơn qua nửa đêm | Không tách; `NO_PRICE_RULE` (2.2, TL-4). Bước 5 chặn ngoài giờ mở cửa |
| Tiền: làm tròn, `Float` | `Prisma.Decimal` suốt từ DB tới tổng, làm tròn một lần `ROUND_HALF_UP`; request dùng số nguyên đã kiểm `int` + bội số 1.000; response chuỗi |
| Dữ liệu cũ lỡ chồng nhau | `calcPriceFromRules` quét bằng con trỏ, không tính một phút hai lần; GET vẫn hiển thị; lưu lại ngày sẽ bị Zod chặn cho tới khi sửa |
| Seed để lại khoảng trống → demo đặt sân lỗi `NO_PRICE_RULE` | Seed sinh khung theo giờ mở cửa từng cụm và tự kiểm `findGaps` (mục 3) |
| Phân quyền | Router-level `requireAuth` + `requireRole(ADMIN)`; test 401 / 403 (CUSTOMER, STAFF) cho cả 5 route, dữ liệu không đổi |
| Đổi `overlaps` (overload số / `Date`) làm hỏng chỗ dùng cũ | Test `time.test.ts` giữ nguyên + thêm ca số + ca `@ts-expect-error` trộn kiểu; typecheck |
| Payload sao chép lớn (50 × 7 × 48 = 16.800 dòng) giữ khoá lâu | Dựng dữ liệu trước transaction; INSERT có tham số chia lô 2.000 dòng; giới hạn 50 đích ở Zod; `express.json` 100kb không ảnh hưởng (body chỉ chứa id). Test tải tối đa < 2,5 giây (2.12 (4)) |
| Chờ khoá dòng sân quá lâu (đơn đặt / lưu giá xếp sau lệnh sao chép lớn) | Lock wait 5 giây < `timeout` transaction 10 giây; 1205 / P2028 → 503 `SERVER_BUSY`, không 500 (2.12 (4)) |

## 6. Danh sách task

### Backend
- [x] BE-1 `utils/time.ts`: `overlaps` generic (`number | Date`), thêm test số phút; `npm run typecheck`
- [x] BE-2 `pricing.calc.ts` + `pricing.calc.test.ts`: `toSlot`, `formatRange`, `calcPriceFromRules`, `findGaps`, `isWithinHours`, `findOverlap` với mọi ca ở 2.2 (gồm `24:00`, khoảng hở, kề nhau, dữ liệu chồng, 30 phút lẻ)
- [x] BE-3 `pricing.schema.ts` + `pricing.schema.test.ts`: các schema 2.1 và `PRICING_MESSAGES`; ca chồng nhau báo đúng `path` và câu có giờ của khung kia (chỉ cặp đầu tiên); `endTime = "00:00"` → "Giờ kết thúc phải sau giờ bắt đầu"; giá `0` → câu giới hạn, chuỗi / `null` / thiếu → "Vui lòng nhập giá", mỗi ô một câu
- [x] BE-3b `lib/prismaErrors.ts` `isDeadlock` + `lib/transaction.ts` `withDeadlockRetry` (2.12) + test đơn vị: thử lại đúng 1213 / P2034, tối đa 3 lần, không thử lại `AppError` / 1205, hết lượt → 503 `SERVER_BUSY`
- [x] BE-4 `pricing.service.ts`: `getPricing` (2.3) + `saveDay` (2.4, khoá, `PRICE_OUTSIDE_OPENING_HOURS`, xoá theo khoá chính, bọc `withDeadlockRetry`), routes + controller, gắn `app.ts` trước `adminCourtRouter`; `pricing.int.test.ts`: 200, 404, 400, 422, ngày rỗng xoá hết, sân ngừng vẫn lưu được
- [x] BE-5 `copyDays` (2.5): `PRICE_SOURCE_EMPTY`, nguồn ngoài giờ, thay thế ngày đích, xoá theo khoá chính, bọc retry; test
- [x] BE-6 `listCopyTargets` (2.6) + `copyToCourts` (2.7): khoá `courts` rồi `venues` theo thứ tự id, `INVALID_TARGET_COURT`, `SPORT_MISMATCH`, `PRICE_OUTSIDE_OPENING_HOURS` gom mọi đích (chỉ theo giờ cụm đích – thêm ca khung `05:00–06:00` ngoài giờ cụm nguồn sao chép được sang cụm mở `05:00`), tất cả hoặc không, xoá theo khoá chính, bọc retry; test (một đích lỗi → không đích nào đổi)
- [x] BE-7 Sửa `booking.service.ts` theo 2.9: `quoteBookingPrice`, xoá `calcPrice` + TODO, ghi chú câu khoá đầu tiên; test tích hợp AC-05.1..05.5 (16:00–18:00 = 500.000, 16:30–18:00 = 400.000, 22:00–24:00, thiếu giá → 422 không tạo đơn)
- [x] BE-8 `pricing.concurrency.int.test.ts`: 2 PUT cùng ngày song song → không chồng; PUT giá + POST đơn song song → `totalPrice` là giá cũ hoặc mới; các ca deadlock của 2.12 (copy-courts tập đích giao nhau, đích chưa có khung liền nhau, 2 PUT cho 2 sân khác nhau chưa có khung, copy-courts + đặt sân + sửa giờ cụm) × 10 vòng → không 500 / 503, số lần thử lại = 0
- [x] BE-9 Test phân quyền: 5 route trả 401 khi chưa đăng nhập, 403 với CUSTOMER / STAFF, dữ liệu không đổi
- [x] BE-10 Seed (mục 3, Q13): khung theo giờ mở cửa từng cụm, tự kiểm `findGaps` / `findOverlap`; chạy seed 2 lần không lỗi
- [x] BE-11 Postman: thư mục "Admin – Bảng giá" (5 request) trong `docs/api/sports-facility.postman_collection.json`
- [x] BE-12 `npm run lint`, `npm run typecheck`, `npm test` pass

### Frontend
- [x] FE-1 Thêm shadcn `checkbox`; `formatPricePerHour` trong `lib/format.ts` + test
- [x] FE-2 `lib/validation/pricing.ts` (`ruleSchema`, `saveDaySchema`, `makeDayRulesFormSchema(open, close)`, copy schemas) + `pricing.parity.test.ts`
- [x] FE-3 `features/pricing/days.ts`, `coverage.ts`, `nav.ts` (URL `venueId`, `courtId`, `day`) + test Vitest (coverage cùng bộ ca với API)
- [x] FE-4 `types.ts`, `api.ts` (hook query / mutation, query key), `errors.ts` (`PRICING_ERROR_MESSAGES`, `pricingErrorMessage(code, context)` chọn câu `PRICE_SOURCE_EMPTY` theo dialog, `SERVER_BUSY`); `toFormError` đọc `details` của mã trong danh sách cho phép (`BAD_REQUEST`, `PRICE_OUTSIDE_OPENING_HOURS` – mục 10) + test (cả hai câu `PRICE_SOURCE_EMPTY`)
- [x] FE-5 `nav-items.ts`: bật "Bảng giá" (AC-01.7) + sửa test; `app/admin/pricing/page.tsx` gọi `requireArea("/admin/pricing")` đầu tiên
- [x] FE-6 `pricing-page.tsx` + `court-picker.tsx`: chọn cụm / sân con trên URL, tự chọn mặc định, 4 trạng thái (chưa có cụm, chưa có sân con, lỗi + Thử lại, 404)
- [x] FE-7 `week-view.tsx` + `day-card.tsx`: tab theo ngày ở 375px / lưới 7 thẻ ≥ 1024px, khoảng chưa có giá, nhãn "Ngoài giờ mở cửa", chú thích sân ngừng nhận đơn, trạng thái "Sân con chưa có bảng giá"
- [x] FE-8 `day-editor-dialog.tsx`: RHF `useFieldArray`, chọn giờ mốc 30 phút, ô giá định dạng, lỗi dưới từng khung (client + máy chủ), xem trước khoảng trống, khoá nút khi gửi, ô giá trống → `undefined`; cảnh báo bỏ thay đổi khi đóng dialog (X, Huỷ, bấm ngoài, Esc) + `useUnsavedChangesGuard` (`beforeunload`), không chặn Back
- [x] FE-9 `copy-days-dialog.tsx`: checkbox, chọn nhanh ngày thường / cuối tuần, cảnh báo ngày bị thay thế
- [x] FE-10 `copy-courts-dialog.tsx`: danh sách sân đích (cùng cụm mặc định, mở rộng cụm khác), mục không vừa giờ mở cửa bị vô hiệu, xác nhận, hiện lỗi `details`
- [x] FE-11 Kiểm tra 375px (không cuộn ngang trang, vùng bấm 44px, dialog toàn màn hình), bàn phím, `aria-label`; `npm run lint`, `npm test`, `npm run build` pass

## 7. Quyết định kiến trúc

- [ADR-0005 – Bảng giá: ghi dưới khoá dòng sân, thay thế cả ngày, tính giá theo phút qua nhiều khung](../../adr/0005-bang-gia-khoa-dong-san-va-tinh-gia-theo-phut.md) (đã chấp nhận 2026-11-09; cập nhật thời gian chờ khoá sau review)
- Dùng lại: [ADR-0001](../../adr/0001-chong-dat-trung-bang-khoa-dong.md) (khoá dòng sân), [ADR-0003](../../adr/0003-ngung-hoat-dong-thay-vi-xoa.md) (sân ngừng vẫn sửa giá được), [ADR-0004](../../adr/0004-gio-trong-ngay-hhmm-va-2400.md) (`24:00`)

## 8. Câu hỏi mở của Tech Lead

Mỗi câu kèm đề xuất; không có ý kiến khác thì làm theo đề xuất.

- [ ] **TL-1 – Ô chọn cụm sân dùng lại `GET /api/admin/venues?pageSize=50`** (API phân trang có sẵn, tối đa 50): Đề xuất đồng ý; khi `meta.total > 50` thì ô chọn có thêm ô tìm (`q`). Không thêm route "options" riêng ở bản 1.
- [ ] **TL-2 – Khoảng chưa có giá tính ở đâu:** Đề xuất API trả sẵn `gaps`, `outsideOpeningHours` (bước 4 dùng lại cho lưới "không nhận đặt"); web có bản `coverage.ts` chỉ để xem trước trong dialog, test so khớp cùng bộ ca.
- [ ] **TL-3 – Nhãn khung (Q6):** Đề xuất không lưu nhãn, không migration. Nếu muốn nhãn: migration `price_rule_label` (mục 3), thêm khoảng nửa ngày công.
- [ ] **TL-4 – Đơn qua nửa đêm** (requirements chưa nói): Đề xuất không tách sang ngày hôm sau; đơn vượt `24:00` → 422 `NO_PRICE_RULE` (thực tế bị chặn trước ở bước 5 vì giờ đóng cửa tối đa `24:00`).
- [ ] **TL-5 – Khoá lạc quan (Q10):** Đề xuất không làm; khoá dòng sân đã đủ để không hỏng dữ liệu, lần lưu sau ghi đè. Nếu sau này có nhiều Quản lý thật: thêm `updatedAt` của ngày vào body và trả 409.
- [ ] **TL-6 – Nút Back của trình duyệt khi đang sửa:** App Router không có API chặn chuyển trang; đề xuất chỉ chặn đóng dialog và `beforeunload` (tải lại / đóng tab). Back khi dialog mở sẽ mất thay đổi – chấp nhận ở bản 1.
- [ ] **TL-7 – Sao chép sang sân khác, phạm vi (Q2):** Đề xuất API trả sân cùng môn ở mọi cụm, giao diện mặc định chỉ hiện cùng cụm, có công tắc mở rộng. Nếu chọn "chỉ cùng cụm": API thêm điều kiện `venueId` và trả 422 `INVALID_TARGET_COURT` cho sân cụm khác.
- [ ] **TL-8 – Sao chép ngày khi ngày nguồn có khung "Ngoài giờ mở cửa"** (BR-10 + BR-13): Đề xuất từ chối (422 `PRICE_OUTSIDE_OPENING_HOURS`, yêu cầu sửa ngày nguồn trước) thay vì tự cắt khung, cho khớp quy tắc "không tự cắt" của Q9.
- [ ] **TL-9 – Giá trong JSON:** request là số nguyên, response là chuỗi Decimal (giống `totalPrice` hiện có). Đề xuất đồng ý.

## 9. Cập nhật theo câu hỏi QA (Q-QA-01..07, chốt 2026-11-09)

| Câu | Quyết định | Chỗ sửa |
| --- | --- | --- |
| Q-QA-01 | `endTime = "00:00"` hoặc ≤ `startTime` → "Giờ kết thúc phải sau giờ bắt đầu" (regex nhận `00:00`, refine chặn) | 2.1, BE-3 |
| Q-QA-02 | API một mã `PRICE_SOURCE_EMPTY`; web chọn câu theo dialog | 2.5, 2.10, mục 4, FE-4 |
| Q-QA-03 | `0` → câu giới hạn; chuỗi / `null` / thiếu → "Vui lòng nhập giá"; `z.number` không coerce, một refine cho giới hạn | 2.1, mục 4, BE-3 |
| Q-QA-04 | `findOverlap` báo cặp chồng đầu tiên | 2.1, 2.2 |
| Q-QA-05 | Cảnh báo khi đóng dialog + `beforeunload`; không chặn Back | mục 4, FE-8 |
| Q-QA-06 | Deadlock không chấp nhận: thứ tự khoá chung, xoá `price_rules` theo khoá chính, `withDeadlockRetry` 3 lần làm lưới an toàn (503 `SERVER_BUSY` khi hết lượt) | 2.12, 2.4, 2.5, 2.7, mục 5, BE-3b, BE-8, ADR-0005 |
| Q-QA-07 | copy-courts chỉ kiểm giờ mở cửa cụm đích | 2.7, BE-6 |

## 10. Khác thiết kế ban đầu sau code review / review bảo mật (2026-11-09)

Code đã làm khác bản thiết kế được duyệt ở các điểm sau; các mục 2.7, 2.10, 2.11, 2.12, 5 ở trên đã sửa theo.

| Điểm | Thiết kế ban đầu | Code hiện tại | Lý do |
| --- | --- | --- | --- |
| Tuỳ chọn transaction | Mặc định Prisma; pricing có `TX_OPTIONS { maxWait: 5_000, timeout: 15_000 }` | `LOCKING_TX_OPTIONS { maxWait: 2_000, timeout: 10_000 }` cho mọi transaction có khoá (pricing, đặt sân, sửa sân con, sửa cụm) + `innodb_lock_wait_timeout = 5` giây cho mọi kết nối | 2.12 (4): chờ khoá quá lâu do MySQL cắt (1205) trước khi Prisma cắt (P2028), kết nối không bị treo |
| Ghi lô lớn | Một `createMany` | `INSERT` nhiều dòng có tham số, chia lô 2.000 dòng | Giới hạn tham số MySQL; `createMany` 16.800 dòng mất ~2,4 giây giữ khoá, INSERT thô ~0,5 giây |
| copy-courts: đọc nguồn | Trong transaction, sau khoá | Đọc nháp + dựng dữ liệu ghi **trước** transaction; sau khoá đọc lại, khác thì dùng bản sau khoá | Rút ngắn thời gian giữ khoá (review bảo mật M1); đúng đắn vẫn dựa trên bản đọc sau khoá |
| copy-courts: khoá `venues` | Ngay sau câu khoá `courts`, các cụm liên quan | Sau khi kiểm nguồn / đích / môn, **chỉ cụm đích** | Request sai bị từ chối mà không khoá cụm; cụm nguồn không tham gia kiểm tra (Q-QA-07). Thứ tự `courts` → `venues` giữ nguyên |
| `withDeadlockRetry` | `(run, maxAttempts = 3)` | `(run, { label, maxAttempts = 3 })` + bộ đếm số lần thử lại | `label` cho log; bộ đếm **chỉ phục vụ test** đồng thời (kỳ vọng 0) |
| P2028 / 1205 | Không nêu (rơi vào 500 `INTERNAL_ERROR`) | 503 `SERVER_BUSY`, log gọn không tham số | Hệ thống bận không phải lỗi code; client thử lại được (code review Nên sửa 1, bảo mật M1) |
| `overlaps` | Generic `<T extends number \| Date>` | Hai overload (số × 4, `Date` × 4) | Chặn trộn kiểu lúc biên dịch (gợi ý 5) |
| id từ `$queryRaw` | `Number(...)` rải rác khi so sánh | Kiểu thô `number \| bigint`, đổi sang `number` ngay sau truy vấn | Kiểu đúng, phần còn lại chỉ dùng `number` (gợi ý 8) |

### Phía web (`web/`)

| Điểm | Thiết kế ban đầu | Code hiện tại | Lý do |
| --- | --- | --- | --- |
| Chọn câu lỗi | `pricingErrorMessage(code, context)`, context `"copy-days" \| "copy-courts" \| "day-editor"` | `pricingErrorMessage(error, context)` nhận cả lỗi (không chỉ mã), thêm context `"load"` cho trạng thái tải lỗi | Một hàm cho mọi chỗ hiện lỗi, kể cả lỗi mạng / `SERVER_BUSY` khi tải |
| Bảng câu lỗi | 2.10 | Thêm khoá `VENUE_NOT_FOUND` ("Không tìm thấy cụm sân") | `venueId` sai trên URL (TC-135). `SERVER_BUSY` có ở cả bảng chung `lib/error-messages.ts` để màn hình cụm sân cũng hiện "Hệ thống đang bận, vui lòng thử lại" |
| `details` lên ô nhập | `toFormError` đọc `details` của mọi mã lỗi | Chỉ mã trong `FIELD_DETAIL_CODES` (`BAD_REQUEST`, `PRICE_OUTSIDE_OPENING_HOURS`); mã khác → thông báo chung | Review bảo mật L3, gợi ý 11. Venues chỉ dùng `details` dạng ô với `BAD_REQUEST`; `HOURS_CONFLICT_BOOKINGS` (`{ count }`) xử lý riêng |
| Gọi API admin | Không nêu | `adminFetch` của `features/venues/api.ts` được export và dùng lại trong `features/pricing/api.ts` | Một chỗ chuyển `/login` khi phiên hết |
| Chi tiết cụm | `useVenue(id)` | `useVenue(id, enabled)` | Chưa có cụm (danh sách rỗng / đang tải) thì không gọi API |
| Chọn cụm / sân trên URL | Trong trang | Hook `useCourtSelection(state, navigate)` (`features/pricing/use-court-selection.ts`) | Code review Nên sửa 3: tách logic chọn + báo "Không tìm thấy …" khỏi phần hiển thị |
| Lưới 7 ngày ≥ 1024px | `grid-cols-7` hoặc 4 + 3 | Luôn 4 + 3 cột (`lg:grid-cols-4`) | 7 cột quá hẹp cho danh sách khung và nút ở 1024–1280px |
| "Hiện sân ở cụm khác" | Công tắc (switch) | Checkbox + label, cao ≥ 44px | Dự án chưa có component Switch của shadcn; checkbox đủ nghĩa bật / tắt và dùng được bàn phím |
| Ô chọn cụm > 50 cụm (TL-1) | Có thêm ô tìm (`q`) khi `meta.total > 50` | **Chưa làm**: chỉ 50 cụm đầu; cụm trên URL nằm ngoài 50 cụm đầu vẫn được tin và thêm vào ô chọn | Dữ liệu bản 1 ít cụm; làm khi có nhu cầu thật |
| Tải bảng giá | Không nêu | `staleTime: 0` cho bảng giá và danh sách sân đích | Giờ mở cửa / trạng thái có thể vừa đổi ở trang cụm sân |
| Lỗi copy | "Lỗi 422 → hiện danh sách câu trong `details`" | Danh sách câu (`ErrorList`, `components/feedback/`) hiện **trong dialog**, không dùng toast | Người dùng đọc được từng sân / khung bị lỗi và sửa lựa chọn ngay |
| Giờ mở cửa vừa đổi | Không nêu | Lỗi `PRICE_OUTSIDE_OPENING_HOURS` / `COURT_NOT_FOUND` khi lưu / sao chép → tải lại bảng giá và danh sách sân đích; nội dung đang sửa trong dialog giữ nguyên. Dialog sao chép chỉ gửi sân `fitsOpeningHours` và bỏ chọn sân trở nên không hợp lệ sau khi tải lại | BUG-01, gợi ý 9 |
| Thành phần dùng chung | `EmptyState`, `ConfirmDialog` trong `features/venues` | `ErrorList`, `ConfirmDialog`, `EmptyState` ở `web/src/components/feedback/` | Gợi ý 10: dùng chung giữa cụm sân và bảng giá |
