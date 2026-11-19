# Thiết kế: Đặt sân định kỳ hằng tuần

- **Slug:** `recurring-booking`
- **Trạng thái:** Đã duyệt (2026-11-15; Q1–Q18 và TL-1..TL-13 chốt theo đề xuất). Cập nhật 2026-11-19 sau review bảo mật + review code (mục 2.12): C-1 phương án B (giới hạn chuỗi theo cụm và theo 24 giờ), TB-2 (index có `status`, có migration), T-1 (limiter xem trước)
- **Yêu cầu:** [requirements.md](requirements.md) (Q1–Q18 đã chốt theo đề xuất 2026-11-15; chỗ ghi `[Qn]` là đề xuất đã chốt đó)
- **Google Doc:** không dùng
- **Giao diện:** không vẽ Figma mới. `/booking/new` thuộc 5 màn hình chính nhưng chỉ thêm một khối dựng bằng component có sẵn (mô tả bố cục ở 4.2); `/account/bookings` không phải màn hình chính
- **ADR mới:** [ADR-0010](../../adr/0010-dat-dinh-ky-tat-ca-hoac-khong-va-gioi-han-chuoi.md) (chuỗi định kỳ: tất cả hoặc không trong một transaction, trần riêng 3 chuỗi đang hoạt động + 1 chuỗi / cụm + 5 chuỗi tạo / 24 giờ, giới hạn 10 chỉ đếm đơn một lần, huỷ chuỗi bằng `UPDATE` có điều kiện theo khoá chính)

## 1. Tóm tắt giải pháp

Module API mới `recurring` (mount `/api/recurring-bookings`) cho 2 route: **xem trước chuỗi** (chỉ đọc, chỉ khách đã đăng nhập: từng buổi + tình trạng + giá + tổng) và **đặt chuỗi**. Đặt chuỗi dùng đúng khuôn của đặt một lần: một `prisma.$transaction`, câu đầu tiên khoá sân `FOR UPDATE OF c FOR SHARE OF v, s`, câu thứ hai khoá dòng `users`, rồi **một** câu đọc thường lấy mọi đơn giữ chỗ trong khoảng bao của chuỗi và lọc trùng từng buổi trong bộ nhớ bằng `overlaps`; có buổi trùng → 409, không tạo gì (**tất cả hoặc không** `[Q1]`); đủ điều kiện → 1 dòng `recurring_bookings` + *n* dòng `bookings` `CONFIRMED` (`createMany`). Giới hạn: tối đa **3 chuỗi đang hoạt động** / khách, **1 chuỗi đang hoạt động / cụm sân** và **5 chuỗi tạo trong 24 giờ** (C-1, mục 2.12); giới hạn 10 đơn của `POST /api/bookings` **đổi sang chỉ đếm đơn một lần** (`recurring_id IS NULL`) `[Q3]`. Thêm 2 route trong `/api/me`: xem một chuỗi của mình và **huỷ cả chuỗi** (đọc id buổi, rồi một câu `UPDATE … WHERE id IN (…) AND user_id AND status AND start_at ≥ now + 24h` – khoá theo khoá chính, ADR-0009). `GET /api/me/bookings` trả thêm khối `recurring` (Buổi k/n). Bước BE ban đầu không có migration; sau review có **một migration index** (mục 3): `bookings(court_id, start_at, end_at, status)` thay index cũ, `bookings(court_id)` riêng cho khoá ngoại, `recurring_bookings(user_id, created_at)`. Web: `/booking/new` thêm lựa chọn "Một lần / Định kỳ hằng tuần" + số tuần + bảng xem trước; "Đơn của tôi" thêm nhãn "Định kỳ", "Buổi k/n", nút "Huỷ cả chuỗi".

## 2. API

Quy ước chung (giống các module trước):
- Tiền là **chuỗi Decimal** (`"450000"`); thời điểm là ISO UTC; ngày là `yyyy-MM-dd` **giờ VN**; giờ trong ngày `HH:mm` giờ VN (`24:00` giữ nguyên, ADR-0004); `dayOfWeek` 0 = Chủ nhật … 6 = Thứ Bảy (như `price_rules`).
- Body / query / params qua `validate(schema)`. `userId` luôn từ `req.user.id`; giá, trạng thái, `recurringId`, `dayOfWeek`, `startTime`, `endTime`, `startDate` **không bao giờ** lấy từ request (BR-02, `[Q16]`): trường lạ bị Zod bỏ.
- Mọi route mới đặt `noStore` (`Cache-Control: no-store`) ở đầu router.

| Method | Đường dẫn | Quyền | Mô tả | User story |
| --- | --- | --- | --- | --- |
| GET | `/api/recurring-bookings/preview?courtId&startAt&endAt&weeks` | `requireAuth` + `requireRole(CUSTOMER)` `[Q17]` + `recurringPreviewLimiter` (120 / 15 phút / tài khoản, T-1) | Xem trước: từng buổi, tình trạng, giá, tổng. Không khoá, không tạo | US-01 |
| POST | `/api/recurring-bookings` | `requireAuth` + `requireRole(CUSTOMER)` + `bookingLimiter` (dùng chung với đặt một lần) | Đặt cả chuỗi, tất cả hoặc không | US-02 |
| GET | `/api/me/recurring-bookings/:id` | `requireAuth` + `requireRole(CUSTOMER)` | Một chuỗi của mình + mọi buổi + `cancellable` từng buổi (hộp "Huỷ cả chuỗi") `[TL-3]` | US-03, US-04 |
| POST | `/api/me/recurring-bookings/:id/cancel` | `requireAuth` + `requireRole(CUSTOMER)` | Huỷ mọi buổi còn huỷ được của chuỗi `[Q8]` | US-04 |
| GET | `/api/me/bookings` (**đổi**) | như cũ | Mỗi đơn thêm `recurring` (null với đơn một lần) | US-03 |
| POST | `/api/bookings` (**đổi**) | như cũ | Giới hạn 10 đơn chỉ đếm đơn một lần `[Q3]` | – |
| POST | `/api/me/bookings/:id/cancel` | như cũ, **không đổi** | Huỷ một buổi trong chuỗi `[Q9]` | US-05 |

### 2.1 Schema Zod (`api/src/modules/recurring/recurring.schema.ts`)

```ts
export const RECURRING_MIN_WEEKS = 2;
export const RECURRING_MAX_WEEKS = 12;
export const RECURRING_DEFAULT_WEEKS = 4;          // chỉ web dùng làm mặc định
export const ACTIVE_RECURRING_LIMIT = 3;           // [Q3]
export const VENUE_ACTIVE_RECURRING_LIMIT = 1;     // C-1: chuỗi đang hoạt động / khách / cụm sân
export const DAILY_RECURRING_LIMIT = 5;            // C-1: chuỗi TẠO trong 24 giờ / khách (gồm chuỗi đã huỷ)
export const DAILY_RECURRING_WINDOW_HOURS = 24;

export const RECURRING_MESSAGES = {
  weeksInvalid: "Số tuần từ 2 đến 12",
  totalInvalid: "Tổng tiền không hợp lệ",
} as const;

// Body (POST): số nguyên JSON 2..12. "4", 2.5, 1, 13 → 400 weeksInvalid
const weeksBody = z.number({ error: RECURRING_MESSAGES.weeksInvalid }).int(RECURRING_MESSAGES.weeksInvalid)
  .min(RECURRING_MIN_WEEKS, RECURRING_MESSAGES.weeksInvalid).max(RECURRING_MAX_WEEKS, RECURRING_MESSAGES.weeksInvalid);
// Query (preview): chuỗi chỉ gồm chữ số (không z.coerce – cùng lý do booking Q-QA-04) → số → 2..12
const weeksQuery = z.string().regex(/^\d+$/, RECURRING_MESSAGES.weeksInvalid).transform(Number).pipe(weeksBody);

// Buổi đầu: DÙNG LẠI slotFields + checkSlot của booking.schema.ts (export thêm 2 thứ này):
// courtId số nguyên dương, startAt / endAt ISO có múi giờ, endAt > startAt, mốc 30 phút cả hai đầu.
export const recurringPreviewQuerySchema = z.object({ ...slotFields, weeks: weeksQuery }).superRefine(checkSlot);
export const createRecurringSchema = z.object({
  ...slotFields,
  weeks: weeksBody,
  // [Q14] Tổng chuỗi khách đã thấy ở xem trước. Tuỳ chọn (thiếu → không kiểm), web luôn gửi.
  // Không số 0 ở đầu; tối đa 14 chữ số (12 buổi × DECIMAL(12,0) có thể vượt 12 chữ số). So bằng Decimal.equals.
  expectedTotal: z.string({ error: RECURRING_MESSAGES.totalInvalid })
    .regex(/^(0|[1-9]\d{0,13})$/, RECURRING_MESSAGES.totalInvalid).optional(),
}).superRefine(checkSlot);

// /api/me/recurring-bookings/:id – dùng lại positiveIntId (lib/commonSchemas)
export const recurringIdParamSchema = z.object({ id: positiveIntId });
```

`dayOfWeek`, `startTime`, `endTime` gửi kèm bị bỏ (không nhận, không báo lỗi) `[Q16]`: thứ và giờ luôn suy ra từ `startAt` / `endAt` theo giờ VN.

### 2.2 Hàm thuần (`recurring.rules.ts`, test `recurring.rules.test.ts`, chạy cả với `TZ=America/New_York`)

```ts
type Occurrence = { index: number; date: string; startAt: Date; endAt: Date };   // index 1..weeks, date yyyy-MM-dd giờ VN

buildOccurrences(startAt: Date, endAt: Date, weeks: number): Occurrence[]
//   date0 = vietnamDateString(startAt); m = toVietnamParts(startAt).minuteOfDay; d = diffMinutes(startAt, endAt)
//   buổi k (k = 0..weeks−1): date_k = addDaysToDateString(date0, 7k)
//                            startAt_k = vietnamDayStartUtc(date_k) + m phút;  endAt_k = startAt_k + d phút
seriesShape(startAt, endAt): { dayOfWeek; startTime: "HH:mm"; endTime: "HH:mm" (có thể "24:00"); startDate: string }
//   dùng minutesToHhmm(m), minutesToHhmm(m + d) của pricing.calc – cùng cách viết "24:00" với bảng giá
findConflicts(occ: Occurrence[], rows: Clash[]): Map<index, Clash[]>   // lọc bằng overlaps(start, end, otherStart, otherEnd)
ownSeriesIdOf(clashes, userId): number | null   // BR-09 bước 1: mọi dòng trùng cùng một chuỗi R của chính khách → R
isSameSeries(stored: SeriesKey, wanted: SeriesKey): boolean   // BR-09 bước 2: cùng sân, thứ, giờ, ngày bắt đầu, số tuần
seriesStatus(sessions, now): "ACTIVE" | "CANCELLED" | "ENDED"           // BR-08 [Q11]
// utils/time.ts (dùng chung, bookings không import recurring – review Nên sửa 2):
sessionIndex(startDate: string, startAt: Date): number          // (số ngày từ startDate tới ngày VN của startAt) / 7 + 1
toDbDate("2026-11-17") → new Date("2026-11-17T00:00:00.000Z");  fromDbDate(d) → d.toISOString().slice(0, 10);  MINUTE_MS
```

**Vì sao cộng 7 ngày theo lịch VN, không cộng 168 giờ UTC.** Việt Nam không có giờ mùa hè (UTC+7 cố định) nên hôm nay hai cách cho cùng kết quả – BR-02 ghi đúng. Thiết kế vẫn chọn cộng ngày trên lịch VN vì: (1) code nói đúng quy tắc nghiệp vụ "cùng thứ, cùng giờ VN mỗi tuần", không dựa vào một sự thật địa lý ngầm; (2) dùng lại đúng các hàm ngày VN đã có (`addDaysToDateString`, `vietnamDayStartUtc` – chỉ dùng `Date.UTC` / `getUTC*`), không pha phép tính mili giây; (3) nếu sau này có cụm sân ở múi giờ có giờ mùa hè, hoặc ai đó "tối ưu" bằng `setDate` theo giờ máy, cộng 168 giờ sẽ lệch 1 giờ ở tuần qua mốc đổi giờ – test bắt lỗi này: chuỗi 12 tuần qua 14/03/2027 (Mỹ đổi giờ) chạy với `TZ=America/New_York` mọi buổi vẫn đúng 18:00 Thứ Ba giờ VN.

**`start_date` (`DATE`) lưu nửa đêm UTC của ngày VN** (`toDbDate`), **không** dùng `vietnamDayStartUtc` (17:00 UTC hôm trước → MySQL cắt thành ngày hôm trước). Test khứ hồi: ghi `2026-11-17`, đọc lại vẫn `2026-11-17`.

Bất biến "mọi đơn ≤ 240 phút" (my-account `[Q-QA-05]`) giữ nguyên: buổi đầu qua `assertBookingWindow` (thời lượng 60–240), mọi buổi sau cùng thời lượng. Sau review (Nên sửa 1) tách hằng số **`MAX_STORED_BOOKING_MINUTES = 240`** (`booking.schema.ts`) – độ dài tối đa của đơn **đã lưu**, dùng cho cận dưới thừa của `findHoldingInRange` và tab "Sắp tới"; `MAX_DURATION_MINUTES` là luật nhận đơn **mới**. Đơn cũ vẫn nằm trong DB nên `MAX_STORED_BOOKING_MINUTES` **chỉ được tăng** (muốn cho đặt dài hơn thì tăng nó trước); test `MAX_STORED_BOOKING_MINUTES >= MAX_DURATION_MINUTES` (ADR-0010).

### 2.3 `GET /api/recurring-bookings/preview` (US-01)

- **Middleware:** `noStore` → `requireAuth` → `requireRole(CUSTOMER)` → `recurringPreviewLimiter` → `validate(recurringPreviewQuerySchema, "query")` → controller. Không qua `bookingLimiter`; limiter **riêng** theo tài khoản (`recurring-preview:user:<id>`, 120 / 15 phút, `recurring.rateLimit.ts`; T-1) – đặt trước `validate` nên request sai cũng bị đếm; 429 `TOO_MANY_REQUESTS` như các limiter khác.
- **Xử lý** (không transaction, không khoá – POST kiểm lại dưới khoá):
  1. `assertBookingWindow(startAt, endAt, now)` cho **buổi đầu**: thời lượng, đã qua, cửa sổ 14 ngày chỉ áp cho **ngày bắt đầu** `[Q2]`.
  2. `court.findUnique` (cờ sân / cụm / môn + giờ mở cửa, như `quoteBooking`) → 404 / 422 `COURT_UNAVAILABLE` / 422 `OUTSIDE_OPENING_HOURS` (giờ mở cửa của cụm không theo ngày nên kiểm một lần cho cả chuỗi `[Q6]`).
  3. Giá: `quoteBookingPriceDetail(prisma, courtId, startAt, endAt)` **một lần** – các buổi cùng thứ, cùng giờ nên cùng giá `[Q4]`; tổng = giá × `weeks` (`Decimal.mul`). Thiếu giá → 422 `NO_PRICE_RULE`. (Nếu sau này có giá theo ngày lễ thì đổi sang tính từng buổi – ghi chú trong code.)
  4. `buildOccurrences`, rồi **cùng câu tìm trùng của POST** (2.4 bước 8, hàm `findHoldingInRange` dùng chung) để gắn tình trạng từng buổi.
- **200:**
  ```json
  { "data": {
      "courtId": 5, "weeks": 8, "dayOfWeek": 2, "startTime": "18:00", "endTime": "19:30",
      "startDate": "2026-11-17", "endDate": "2027-01-05", "durationMinutes": 90,
      "pricePerSession": "450000", "totalPrice": "3600000",
      "breakdown": [ { "start": "18:00", "end": "19:30", "pricePerHour": "300000", "amount": "450000" } ],
      "sessions": [
        { "index": 1, "date": "2026-11-17", "startAt": "2026-11-17T11:00:00.000Z", "endAt": "2026-11-17T12:30:00.000Z",
          "price": "450000", "availability": "AVAILABLE" },
        { "index": 4, "date": "2026-12-08", "startAt": "…", "endAt": "…", "price": "450000", "availability": "BOOKED" } ],
      "conflictCount": 1, "conflictDates": ["2026-12-08"] } }
  ```
  `availability`: `AVAILABLE` (Trống) · `BOOKED` (Đã có người đặt – không nói ai) · `MINE` (trùng đơn của **chính** khách – "Bạn đã có đơn giờ này") `[TL-2]`. Không trả mã đơn, `userId` hay bất kỳ dữ liệu nào của đơn gây trùng. `totalPrice` luôn là tổng của đủ `weeks` buổi (là số tiền nếu đặt được).
- **Lỗi:** 400 (`details[]`, gồm "Số tuần từ 2 đến 12"), 401, 403, 404 `NOT_FOUND`, 422 `INVALID_DURATION` / `PAST_TIME` / `OUT_OF_BOOKING_WINDOW` / `COURT_UNAVAILABLE` / `OUTSIDE_OPENING_HOURS` / `NO_PRICE_RULE`, 429. Tuần trùng **không** là lỗi ở xem trước.

### 2.4 `POST /api/recurring-bookings` (US-02)

- **Middleware:** `noStore` → `requireAuth` → `requireRole(CUSTOMER)` → `bookingLimiter` (**cùng một instance** với `POST /api/bookings` → chung bộ đếm `user:<id>`, một yêu cầu đặt chuỗi = 1 lượt trong 20 / 15 phút, BR-10) → `validate(createRecurringSchema)` → controller.
- **Body:** `{ "courtId": 5, "startAt": "2026-11-17T11:00:00.000Z", "endAt": "2026-11-17T12:30:00.000Z", "weeks": 8, "expectedTotal": "3600000" }`.
- **201:** `{ data: RecurringView }` (cùng dạng với 2.6):
  ```json
  { "data": { "id": 12, "dayOfWeek": 2, "startTime": "18:00", "endTime": "19:30", "startDate": "2026-11-17",
      "endDate": "2027-01-05", "weeks": 8, "status": "ACTIVE", "totalPrice": "3600000",
      "court": { "id": 5, "name": "Sân 1", "sport": { "id": 2, "name": "Pickleball" } },
      "venue": { "id": 1, "slug": "…", "name": "CLB Pickleball Sao Mai", "address": "…", "isActive": true },
      "sessions": [ { "id": 301, "index": 1, "startAt": "…", "endAt": "…", "totalPrice": "450000",
                      "status": "CONFIRMED", "cancellable": true, "cancelDeadline": "…" } ],
      "cancellableCount": 8 },
    "meta": { "serverTime": "…" } }
  ```
  `totalPrice` của chuỗi = Σ giá các buổi **chưa huỷ**, tính khi trả về, không lưu cột `[Q5]`.

#### Thứ tự kiểm tra (kế thừa booking BR-06, áp cho từng buổi)

| # | Ở đâu | Kiểm tra | Lỗi |
| --- | --- | --- | --- |
| 0 | middleware | chưa đăng nhập / phiên hỏng; sai vai trò; quá 20 yêu cầu đặt | 401 / 403 `FORBIDDEN` / 429 |
| 1 | `validate` | như 2.1 (gồm `weeks` 2–12, `expectedTotal`) | 400 `BAD_REQUEST` |
| 2 | ngoài tx | thời lượng 60–240 (buổi đầu = mọi buổi) | 422 `INVALID_DURATION` |
| 3 | ngoài tx | buổi đầu `startAt ≤ now` `[Q7]` | 422 `PAST_TIME` |
| 4 | ngoài tx | **ngày bắt đầu** ngoài [hôm nay, +13] giờ VN; các buổi sau được vượt `[Q2]` | 422 `OUT_OF_BOOKING_WINDOW` |
| – | ngoài tx | `buildOccurrences` (thuần) | |
| – | **tx câu 1** | `SELECT v.id AS venueId, … FROM courts c JOIN venues v JOIN sports s WHERE c.id = ? FOR UPDATE OF c FOR SHARE OF v, s` (y hệt `createBooking`; đọc thêm `venueId` cho 8c) | |
| 5 | tx | không có dòng | 404 `NOT_FOUND` "Sân không tồn tại" |
| 6 | tx | sân / cụm / môn ngừng | 422 `COURT_UNAVAILABLE` |
| 7 | tx | ngoài giờ mở cửa – kiểm `assertWithinOpeningHours` cho **mọi** buổi (rẻ, phòng sau này có giờ theo ngày) | 422 `OUTSIDE_OPENING_HOURS` |
| – | **tx câu 2** | `SELECT id FROM users WHERE id = ? FOR UPDATE` (không còn dòng → 401 `SESSION_EXPIRED`) | |
| 8 | tx, **câu đọc thường đầu tiên** | đơn giữ chỗ trùng bất kỳ buổi nào (mục dưới). Trùng **chỉ** với đúng chuỗi này của chính khách → `ALREADY_BOOKED` `[Q13]`; còn lại → `BOOKING_CONFLICT` | 409 `ALREADY_BOOKED` (`details.recurring`) / 409 `BOOKING_CONFLICT` (`details.conflictDates`) |
| 8b | tx | số chuỗi đang hoạt động của khách ≥ 3 `[Q3]` | 422 `RECURRING_LIMIT_REACHED` |
| 8c | tx | khách đã có ≥ 1 chuỗi **đang hoạt động** ở **cùng cụm sân** (C-1) | 422 `RECURRING_VENUE_LIMIT_REACHED` "Bạn đã có một chuỗi định kỳ đang hoạt động ở cụm sân này, hãy huỷ chuỗi đó trước khi đặt thêm" |
| 8d | tx | khách đã **tạo** ≥ 5 chuỗi trong 24 giờ qua (`created_at > now − 24h`, gồm chuỗi đã huỷ) (C-1) | 422 `RECURRING_DAILY_LIMIT_REACHED` "Bạn đã tạo 5 chuỗi định kỳ trong 24 giờ qua, vui lòng thử lại sau" |
| 9 | tx | bảng giá không phủ kín (một lần, `[Q4]`) | 422 `NO_PRICE_RULE` |
| 10 | tx | có `expectedTotal` và `!Decimal(expectedTotal).equals(giá × weeks)` `[Q14]` | 409 `PRICE_CHANGED` (`details.totalPrice`, `details.pricePerSession`, `details.breakdown`) |
| – | tx | `INSERT recurring_bookings`; `createMany` *n* `bookings`; đọc lại; commit → 201 | 503 `SERVER_BUSY` khi chờ khoá > 5 s |

**Vì sao 8b–8d sau 8** (TL-7): khách đang có 2 chuỗi, đặt chuỗi thứ 3 thành công, trình duyệt gửi lại → phải nhận `ALREADY_BOOKED` ("Bạn đã đặt chuỗi này rồi"), không phải "đã có 3 chuỗi" / "đã có chuỗi ở cụm này" / "đã tạo 5 chuỗi". Giống booking 8 → 8b.

**Thứ tự 8b → 8c → 8d** (C-1): 8b giữ nguyên câu đã chốt ở QA (TC-027, TC-039, TC-083); 8c trước 8d vì khách sửa được ngay (huỷ chuỗi ở cụm đó); 8d chỉ chặn vòng "đặt rồi huỷ" lặp lại, khách bình thường không chạm tới. **422 chứ không 429** cho 8d: là luật nghiệp vụ suy ra từ dữ liệu đã lưu, kiểm trong transaction rồi rollback (như `RECURRING_LIMIT_REACHED`, `BOOKING_LIMIT_REACHED`); 429 `TOO_MANY_REQUESTS` để dành cho limiter đếm request – web hiểu là "thao tác quá nhanh, thử lại sau ít phút", sai nghĩa với cửa sổ 24 giờ.

**Bước 8 – một câu tìm trùng cho cả chuỗi** (`findHoldingInRange(db, courtId, first.startAt, last.endAt)`, dùng chung với xem trước và – sau TB-2 – với đặt một lần):
```ts
tx.booking.findMany({
  where: {
    courtId, status: { in: HOLDING_STATUSES },
    startAt: { lt: last.endAt, gt: subMinutes(first.startAt, MAX_STORED_BOOKING_MINUTES) }, // cận dưới THỪA
    endAt:   { gt: first.startAt },
  },
  select: { id: true, userId: true, startAt: true, endAt: true, recurringId: true },
});
// rồi findConflicts(occurrences, rows): giữ dòng overlaps với ÍT NHẤT một buổi
```
- Chọn **khoảng bao + lọc trong bộ nhớ** thay vì `OR` 12 khoảng: một câu đơn giản, kế hoạch truy vấn dễ đoán (range trên `bookings(court_id, start_at, end_at, status)` – TB-2), dễ giải thích. Cận dưới `start_at > first.startAt − 240'` là **điều kiện thừa** đúng nhờ bất biến đơn ≤ 240 phút (như tab "Sắp tới" của my-account), để MySQL quét đúng ~12 tuần của một sân thay vì toàn bộ lịch sử sân đó. Số dòng tối đa ≈ 84 ngày × ~34 đơn/ngày – vài nghìn dòng nhỏ, chấp nhận; thường chỉ vài trăm.
- Đơn **ngày khác** trong khoảng bao (ví dụ Thứ Tư) bị lọc bỏ ở bộ nhớ – có test riêng (mutation: bỏ lọc → test đỏ).
- Đọc thường, không `FOR UPDATE` trên `bookings` → không gap lock (như ADR-0001 / 0007).

**`ALREADY_BOOKED` cho chuỗi** (BR-09, `ownSeriesIdOf` + `isSameSeries`): mọi dòng trùng có cùng `recurringId = R ≠ null` **và** `userId` = khách (`ownSeriesIdOf`) **và** dòng `recurring_bookings` R (đọc theo khoá chính **và** `userId`) có cùng `courtId`, `dayOfWeek`, `startTime`, `endTime`, `startDate`, `weeks` → 409 `ALREADY_BOOKED` "Bạn đã đặt chuỗi này rồi", `details.recurring` = `RecurringView` của R (chỉ chuỗi của chính khách). Chuỗi R đã bị huỷ vài buổi vẫn tính là "đã đặt" `[TL-6]`. Trùng đơn một lần / chuỗi khác của chính khách → `BOOKING_CONFLICT` như thường.

**`BOOKING_CONFLICT`** dùng lại mã của đặt một lần (web phân biệt theo màn / `details`) `[TL-4]`: message "Có buổi đã có người đặt, chưa có buổi nào được đặt", `details.conflictDates` = ngày VN `yyyy-MM-dd` của các **buổi của chuỗi** bị trùng, tăng dần, không trùng lặp. Không trả gì về đơn gây trùng.

**Bước 8b – đếm chuỗi đang hoạt động** (sau khoá `users`, nên chính xác khi cùng khách đặt song song 2 chuỗi ở 2 sân):
```ts
tx.recurringBooking.count({ where: { userId,
  bookings: { some: { status: { in: HOLDING_STATUSES }, endAt: { gt: now } } } } })   // BR-08 "Đang hoạt động"
```
SQL: `… FROM recurring_bookings r WHERE r.user_id = ? AND EXISTS (SELECT 1 FROM bookings b WHERE b.recurring_id = r.id AND …)` – dùng index `recurring_bookings(user_id, created_at)` (cột đầu `user_id`, thay index ngầm của khoá ngoại) và `bookings(recurring_id)` (mục 3). Chuỗi đã huỷ hết / đã chơi hết tự rời hạn mức (BR-13), không cần cột trạng thái `[Q11]`.

**Bước 8c, 8d** (`assertSeriesLimits`, cùng hàm với 8b; sau khoá `users` nên chính xác khi cùng khách gửi song song nhiều chuỗi ở nhiều sân / cụm):
```ts
tx.recurringBooking.count({ where: { userId, court: { venueId }, bookings: active } })        // 8c ≥ 1 → VENUE
tx.recurringBooking.count({ where: { userId, createdAt: { gt: now − 24h } } })               // 8d ≥ 5 → DAILY
```
8c: `LEFT JOIN courts` theo khoá chính + `EXISTS` như 8b. 8d: range trên `recurring_bookings(user_id, created_at)`. `created_at` do `insertSeries` ghi **= `now` của request** (cùng đồng hồ với cửa sổ 24 giờ; mutation bỏ dòng này là đột biến tương đương vì Prisma điền `now()` theo đồng hồ JS).

**Ghi:** `tx.recurringBooking.create({ data: { userId, courtId, dayOfWeek, startTime, endTime, startDate: toDbDate(startDate), weeks, createdAt: now }, select: { id } })` → `tx.booking.createMany({ data: occurrences.map(o => ({ userId, courtId, startAt: o.startAt, endAt: o.endAt, totalPrice: pricePerSession, status: CONFIRMED, recurringId })) })` (một câu `INSERT` nhiều dòng) → đọc lại chuỗi bằng `select` của 2.6 (theo khoá chính / `recurring_id`, đọc thường). Bọc `withDeadlockRetry({ label: "booking.createRecurring" })`, `LOCKING_TX_OPTIONS` như đặt một lần (timeout nâng 10 → **12 giây** sau review: transaction có thể chờ 2 khoá – `courts` rồi `users` – mỗi lần tối đa 5 giây; 12 giây giữ "MySQL trả 1205 trước khi Prisma cắt P2028").

**Cấu trúc code** (review Nên sửa 3): `createRecurring` chỉ còn khung transaction; các bước tách thành `assertNoConflict` (8), `assertSeriesLimits` (8b–8d), `priceSeries` (9, 10), `insertSeries` (ghi + đọc lại).

#### Chiến lược khoá (ADR-0001, 0005, 0007, 0009, 0010)

1. **Câu 1 là câu khoá sân**, y hệt `createBooking` (đọc luôn cờ hoạt động + giờ mở cửa dưới `FOR SHARE` của `venues` / `sports`). Một chuỗi chỉ ở **một** sân → mỗi transaction khoá đúng một dòng `courts`.
2. **Câu 2 khoá `users`** của khách, đứng **trước câu đọc thường đầu tiên** (InnoDB REPEATABLE READ tạo snapshot ở câu đọc thường đầu tiên; khoá sau đó thì phép đếm 8b đọc snapshot cũ). Hai chuỗi của cùng khách ở hai sân xếp hàng ở đây → đếm 3 chuỗi chính xác.
3. **Thứ tự khoá toàn hệ thống không đổi:** `courts` → `venues` / `sports` → `users` → dòng `bookings` (theo khoá chính). `INSERT recurring_bookings` / `bookings` lấy khoá S khoá ngoại trên `users`, `courts` (đang giữ X) và trên dòng `recurring_bookings` vừa tạo (của chính mình) – không xin khoá mới của ai khác → không có vòng chờ.
4. Không câu nào khoá `bookings` có sẵn (đọc thường + `INSERT`); huỷ chuỗi chỉ khoá dòng `bookings` theo khoá chính (2.7) → đặt chuỗi và huỷ không chờ nhau ngoài khe `INSERT` ngắn.
5. Test đồng thời kỳ vọng `getDeadlockRetryCount() === 0`.

#### Luồng xử lý

```mermaid
sequenceDiagram
    participant C as Client
    participant A as API
    participant D as MySQL
    C->>A: POST /api/recurring-bookings {courtId, startAt, endAt, weeks, expectedTotal}
    A->>A: requireAuth, requireRole(CUSTOMER), bookingLimiter, validate
    alt body sai
        A-->>C: 400 BAD_REQUEST
    end
    A->>A: assertBookingWindow(buổi đầu) – thời lượng, đã qua, ngày bắt đầu trong 14 ngày
    alt sai
        A-->>C: 422 INVALID_DURATION / PAST_TIME / OUT_OF_BOOKING_WINDOW
    end
    A->>A: buildOccurrences (cộng 7 ngày theo lịch VN)
    A->>D: BEGIN; SELECT … FROM courts c JOIN venues v JOIN sports s WHERE c.id=? FOR UPDATE OF c FOR SHARE OF v, s
    Note over D: yêu cầu khác trên CÙNG sân (chuỗi hoặc đơn lẻ) chờ ở đây
    alt không có sân / ngừng / ngoài giờ mở cửa
        A->>D: ROLLBACK
        A-->>C: 404 NOT_FOUND / 422 COURT_UNAVAILABLE / 422 OUTSIDE_OPENING_HOURS
    end
    A->>D: SELECT id FROM users WHERE id=? FOR UPDATE
    A->>D: SELECT đơn giữ chỗ cùng sân trong khoảng bao (câu đọc thường đầu tiên → snapshot)
    A->>A: findConflicts: overlaps với từng buổi
    alt trùng, đúng chuỗi này của chính khách
        A->>D: SELECT chuỗi R; ROLLBACK
        A-->>C: 409 ALREADY_BOOKED {details.recurring}
    else trùng khác
        A->>D: ROLLBACK
        A-->>C: 409 BOOKING_CONFLICT {details.conflictDates}
    end
    A->>D: COUNT chuỗi đang hoạt động của khách (cả tài khoản, rồi cùng cụm); COUNT chuỗi tạo trong 24 giờ
    alt >= 3 / >= 1 ở cụm này / >= 5 trong 24 giờ
        A->>D: ROLLBACK
        A-->>C: 422 RECURRING_LIMIT_REACHED / RECURRING_VENUE_LIMIT_REACHED / RECURRING_DAILY_LIMIT_REACHED
    end
    A->>D: SELECT price_rules (thứ của chuỗi)
    alt thiếu giá / tổng khác expectedTotal
        A->>D: ROLLBACK
        A-->>C: 422 NO_PRICE_RULE / 409 PRICE_CHANGED {details.totalPrice}
    end
    A->>D: INSERT recurring_bookings; INSERT bookings (n dòng, CONFIRMED, recurring_id)
    A->>D: SELECT chuỗi + buổi; COMMIT
    A-->>C: 201 { data: RecurringView }
```

### 2.5 Thay đổi `POST /api/bookings` (bước 5) `[Q3]`

- **Bước 8 (TB-2, sau review):** câu tìm trùng của đặt một lần đổi sang `findHoldingInRange(tx, courtId, startAt, endAt)` (cùng điều kiện trùng, thêm cận dưới thừa `start_at > startAt − 240'`). Không có cận dưới, MySQL chọn `ref` trên index `court_id` (quét cả lịch sử sân); có cận dưới → `range` trên index có `status` (EXPLAIN mục 2.12).
- **8b** đếm thêm điều kiện `recurringId: null`: `count({ where: { userId, recurringId: null, status: { in: HOLDING_STATUSES }, startAt: { gt: now } } })`. Sửa comment "đơn định kỳ cũng tính, TL-3" thành trỏ về ADR-0010. Index `bookings(user_id, start_at)` vẫn dùng được (lọc `recurring_id` trên số ít dòng của một khách).
- Câu thông báo `BOOKING_LIMIT_REACHED` giữ nguyên ("Bạn đã có 10 đơn sắp tới…"); web thêm ý "đơn định kỳ không tính" chỉ trong tài liệu, không đổi câu.
- Đặt một lần **đúng khung** của một buổi trong chuỗi của chính khách → vẫn `ALREADY_BOOKED` trả về buổi đó (hành vi cũ, đúng nghĩa "bạn đã đặt khung này") `[TL-11]`.
- **Test cũ phải sửa:** `booking.create.int.test.ts` **TC-032** (đang khẳng định đơn định kỳ được đếm) → viết lại: 9 đơn lẻ + 1 chuỗi 3 buổi sắp tới → đơn lẻ thứ 10 `201`, thứ 11 `422`; thêm ca "10 đơn lẻ + chuỗi" → chuỗi vẫn đặt được (giới hạn riêng). Chạy lại toàn bộ `booking.*.int.test.ts`, `me.bookings.int.test.ts` (TC-014 có đơn định kỳ trong đếm). Cập nhật `docs/features/booking/design.md` mục 8 TL-3 (ghi "đổi ở bước 7, xem ADR-0010").

### 2.6 `GET /api/me/recurring-bookings/:id` (US-03, US-04) `[TL-3]`

- **Middleware:** (router `me`: `noStore`, `requireAuth`) → `requireRole(CUSTOMER)` → `validate(recurringIdParamSchema, "params")`.
- **Service** `getMyRecurring(userId, id, now)` (`recurring.mine.service.ts`): `recurringBooking.findFirst({ where: { id, userId }, select: recurringViewSelect })` – không có dòng (gồm chuỗi của người khác) → **404 `NOT_FOUND` "Không tìm thấy chuỗi định kỳ"**, cùng phản hồi.
- `recurringViewSelect`: `id, dayOfWeek, startTime, endTime, startDate, weeks, court { id, name, sport, venue { id, slug, name, address, isActive } }, bookings { id, startAt, endAt, totalPrice, status, cancelledAt } orderBy startAt` – không có `userId`, `createdAt`.
- **200:** `RecurringView` như 2.4 (+ `meta.serverTime`). Mỗi buổi `cancellable`, `cancelDeadline` tính bằng **`cancelPolicy`** của `booking.cancel.rules.ts` (cùng quy tắc với huỷ một buổi, so tới mili giây); `index` = `sessionIndex`; `status` của chuỗi = `seriesStatus`; `cancellableCount` = số buổi `cancellable`.

### 2.7 `POST /api/me/recurring-bookings/:id/cancel` (US-04) `[Q8]` `[Q10]`

- **Middleware:** như 2.6. Không body. Rate limit chung theo IP.
- **Service** `cancelRecurring({ recurringId, actor: { userId, kind: "CUSTOMER" }, now })` (`recurring.cancel.service.ts`), theo ADR-0009 – **không** transaction dài, **không** khoá sân / khách:
  1. **Đọc** (thường) `findFirst({ where: { id, userId }, select: { bookings: { select: { id, status, startAt } } } })`. Không có → **404**. Ứng viên = buổi có `cancelPolicy(b, now).cancellable`. Không có ứng viên → **422 `NOTHING_TO_CANCEL`**.
  2. **Một câu ghi có điều kiện** (autocommit):
     ```ts
     prisma.booking.updateMany({
       where: { id: { in: candidateIds }, recurringId, userId,
                status: { in: CANCELLABLE_STATUSES }, startAt: { gte: earliestCancellableStart(now) } },
       data:  { status: CANCELLED, cancelledAt: now, cancelledBy: CANCELLED_BY[actor.kind] },
     });
     ```
     Điều kiện trạng thái / 24 giờ nằm **trong `WHERE`** → buổi vừa bị huỷ lẻ ở tab khác, vừa check-in, hoặc vừa qua mốc 24 giờ giữa bước 1 và 2 tự bị loại; mỗi buổi chỉ bị huỷ một lần (BR-12). Một câu `UPDATE` là nguyên tử: hoặc mọi buổi khớp đổi, hoặc lỗi thì không buổi nào đổi (AC-04.5).
  3. `count = 0` (yêu cầu song song đã huỷ hết) → **422 `NOTHING_TO_CANCEL`**. `count ≥ 1` → đọc lại chuỗi (2.6) → **200** `{ data: RecurringView, meta: { serverTime, cancelledCount: count } }`.
- **Vì sao lọc theo danh sách `id` (khoá chính)** thay vì `WHERE recurring_id = ?` `[TL-5]`: `UPDATE` quét theo index phụ `recurring_id` ở REPEATABLE READ lấy **next-key lock** (cả khoảng trống) trên index đó, có thể chặn `INSERT` buổi của chuỗi khác đang tạo. Lọc `id IN (…)` (≤ 12 khoá chính) chỉ khoá đúng các dòng – giống huỷ một đơn. Chuỗi không bao giờ được thêm buổi sau khi tạo `[Q15]`, nên danh sách đọc ở bước 1 là đầy đủ. `recurringId`, `userId` vẫn nằm trong `WHERE` (phòng thủ chiều sâu chống IDOR). BE kiểm bằng `EXPLAIN` / log query: `key = PRIMARY`; nếu MySQL chọn index khác → `$executeRaw` với `FORCE INDEX (PRIMARY)`.
- **Mã lỗi:**

| # | Điều kiện | HTTP | `error.code` | `message` |
| --- | --- | --- | --- | --- |
| 0 | chưa đăng nhập / sai vai trò | 401 / 403 | | |
| 1 | `:id` không phải số nguyên dương | 400 | `BAD_REQUEST` | Mã không hợp lệ |
| 2 | không có chuỗi `(id, userId)` – gồm chuỗi người khác | 404 | `NOT_FOUND` | Không tìm thấy chuỗi định kỳ |
| 3 | không còn buổi huỷ được (trước hoặc sau câu `UPDATE`) | 422 | `NOTHING_TO_CANCEL` | Chuỗi không còn buổi nào huỷ được (chỉ huỷ được buổi trước giờ chơi 24 giờ) |
| – | chờ khoá dòng > 5 s | 503 | `SERVER_BUSY` | |

- Cụm / sân ngừng hoạt động: huỷ **vẫn được** (không lọc `isActive`), như my-account `[Q-QA-06]`, BR-14.

```mermaid
sequenceDiagram
    participant C as Client
    participant A as API
    participant D as MySQL
    C->>A: POST /api/me/recurring-bookings/12/cancel
    A->>A: requireAuth, requireRole(CUSTOMER), validate :id
    A->>D: SELECT buổi của chuỗi WHERE r.id=12 AND r.user_id=? (đọc thường)
    alt không có chuỗi (không tồn tại / của người khác)
        A-->>C: 404 NOT_FOUND
    else không có buổi cancellable (cancelPolicy)
        A-->>C: 422 NOTHING_TO_CANCEL
    end
    A->>D: UPDATE bookings SET CANCELLED, cancelled_at, cancelled_by WHERE id IN (…) AND recurring_id=12 AND user_id=? AND status IN (PENDING, CONFIRMED) AND start_at >= now+24h
    Note over D: autocommit, khoá X theo khoá chính từng dòng;<br/>huỷ lẻ / huỷ chuỗi song song chờ dòng rồi đánh giá lại điều kiện
    alt affectedRows = 0
        A-->>C: 422 NOTHING_TO_CANCEL
    else affectedRows >= 1
        A->>D: SELECT chuỗi + buổi
        A-->>C: 200 { data: RecurringView, meta.cancelledCount }
    end
```

### 2.8 Thay đổi `GET /api/me/bookings` (bước 6) (US-03, BR-11)

- `myBookingSelect` thêm `recurring: { select: { id, weeks, dayOfWeek, startTime, endTime, startDate } }`. Mỗi item thêm:
  ```json
  "recurring": { "id": 12, "index": 3, "weeks": 8, "dayOfWeek": 2, "startTime": "18:00", "endTime": "19:30",
                 "cancellableCount": 6 }
  ```
  `null` với đơn một lần. `index` = `sessionIndex(startDate, startAt)` (thuần). `cancellableCount` = số buổi của chuỗi còn huỷ được lúc `now` – **một** câu thêm, chỉ khi trang có đơn thuộc chuỗi: `booking.groupBy({ by: ["recurringId"], where: { recurringId: { in: ids }, userId, status: { in: CANCELLABLE_STATUSES }, startAt: { gte: earliestCancellableStart(now) } }, _count: true })`. Web hiện nút "Huỷ cả chuỗi" khi `> 0`.
- Lọc tab, sắp xếp, phân trang, `cancellable` của từng đơn **không đổi**. Huỷ một buổi (US-05) dùng nguyên `POST /api/me/bookings/:id/cancel`; "Buổi k/n" không đổi sau khi huỷ lẻ (n = `weeks`).
- **Test cũ phải sửa:** `me.bookings.int.test.ts` **TC-015** (`ITEM_KEYS` thêm `recurring`; kiểm `recurring.index`, không có `userId` trong khối mới). Web `features/my-bookings/types.ts` thêm `recurring`.

### 2.9 Test (`recurring.*.test.ts`)

**Unit (`recurring.rules.test.ts`, `recurring.schema.test.ts`):** `buildOccurrences` (8 buổi ví dụ của requirements; buổi kết thúc `24:00`; chuỗi qua năm mới; chuỗi qua 14/03/2027 với `TZ=America/New_York`); `seriesShape` ("Thứ Ba", `18:00`, `19:30`); `toDbDate` / `fromDbDate` khứ hồi; `sessionIndex`; `findConflicts` (chạm mép không trùng, đơn Thứ Tư không trùng, đơn `CANCELLED` không có trong input); `isSameSeriesResubmit` (cùng chuỗi → true; khác `weeks` / khác ngày bắt đầu / có thêm đơn lẻ trùng / chuỗi người khác → false); `seriesStatus`; schema: `weeks` 1 / 13 / 2.5 / `"4"` (body) / `"abc"` → 400, `expectedTotal` `"03600000"` → 400, trường lạ bị bỏ.

**Tích hợp (`recurring.create.int.test.ts`, `recurring.preview.int.test.ts`, `recurring.cancel.int.test.ts`):** đủ mã lỗi bảng 2.4 / 2.7; 403 cho STAFF / ADMIN; chuỗi 8 buổi tạo đúng 1 + 8 dòng, `recurring_id`, `CONFIRMED`, giá từng buổi; trùng 1 buổi → 409 + `conflictDates`, **0 dòng** mới ở cả 2 bảng; ngày bắt đầu hôm nay + 13 với 12 tuần → 201 (buổi cuối ngoài 14 ngày); `PRICE_CHANGED` không tạo gì; xem trước trả `BOOKED` / `MINE` đúng và không lộ dữ liệu đơn khác; huỷ chuỗi: 6 huỷ / 1 giữ (24 giờ) / 1 đã qua như AC-04.1, `cancelled_by = CUSTOMER`, lưới availability trống lại, chuỗi rời hạn mức khi hết buổi sắp tới; 404 chuỗi người khác (cùng body với không tồn tại, chuỗi không đổi); 422 khi không còn buổi; huỷ ở cụm ngừng → 200. Log query: tìm trùng là **một** `SELECT` có `court_id = ? AND start_at > ? AND start_at < ?` (EXPLAIN `key = bookings_court_id_start_at_end_at_status_idx` sau TB-2, `type = range`); huỷ chuỗi là **một** `UPDATE` với `key = PRIMARY`.

**Đồng thời (`recurring.concurrency.int.test.ts`)** – mỗi ca ≥ 10 vòng, kiểm DB sau mỗi vòng (không có 2 đơn giữ chỗ chồng giờ trên cùng sân – câu SQL tự nối), có ca `Promise.all` và **ca tất định** theo kỹ thuật booking 2.8 (test giữ khoá dòng, poll `information_schema.innodb_trx` tới khi đủ yêu cầu `LOCK WAIT`, rồi nhả):

| # | Ca | Kỳ vọng | Tất định |
| --- | --- | --- | --- |
| 1 | 2 khách đặt 2 chuỗi chồng nhau ở ≥ 1 buổi, cùng sân | `[201, 409 BOOKING_CONFLICT]`; bên thua 0 dòng `recurring_bookings`, 0 `bookings` | giữ khoá `courts`, chờ cả 2 `LOCK WAIT`, nhả |
| 2 | Chuỗi song song với đơn một lần trùng đúng 1 buổi (cả hai thứ tự) | đúng 1 thành công, bên kia 409 | giữ `courts`, chờ cả 2, nhả |
| 3 | Bấm 2 lần cùng chuỗi (cùng khách) | `[201, 409 ALREADY_BOOKED]`, `details.recurring.id` = chuỗi vừa tạo, đúng 1 chuỗi | giữ `courts`, chờ cả 2, nhả |
| 4 | Khách đang có 2 chuỗi, gửi song song 2 chuỗi nữa ở **2 sân khác nhau** | `[201, 422 RECURRING_LIMIT_REACHED]`, đúng 3 chuỗi đang hoạt động | giữ khoá `users` của khách sau khi cả 2 đã khoá được sân của mình, chờ cả 2, nhả |
| 5 | Huỷ cả chuỗi song song với huỷ một buổi X của chuỗi (2 tab) | không 5xx; X có `cancelled_at` ghi đúng 1 lần; kết quả ∈ {chuỗi `200` (`cancelledCount = n`) + lẻ `409 BOOKING_ALREADY_CANCELLED`, chuỗi `200` (`cancelledCount = n − 1`) + lẻ `200`}; tổng số buổi bị huỷ luôn = n ứng viên | giữ `SELECT … FROM bookings WHERE id = X FOR UPDATE`, chờ cả 2, nhả |
| 6 | 2 lần huỷ cả chuỗi | `[200, 422 NOTHING_TO_CANCEL]`; mỗi buổi huỷ đúng 1 lần | giữ khoá 1 dòng buổi, chờ cả 2, nhả |
| 7 | Huỷ chuỗi song song với khách khác đặt chuỗi vào đúng các khung đó | ∈ `{[200, 201], [200, 409]}`, không bao giờ chồng giờ | giữ `courts` → đặt chờ; huỷ trả **200 ngay** (không cần khoá sân); nhả → đặt **201** |
| 8 | Khách có 10 đơn lẻ sắp tới + đặt chuỗi; song song đặt đơn lẻ thứ 11 | chuỗi 201, đơn lẻ 422 `BOOKING_LIMIT_REACHED` (hai giới hạn độc lập) | – |

Mọi ca: `getDeadlockRetryCount() === 0`.

**Mutation test bằng tay** (ghi kết quả vào mục 2.10 khi BE xong):

| Đột biến | Test phải đỏ |
| --- | --- |
| Bỏ `FOR UPDATE OF c` ở câu khoá sân | ca 1, 2 (tất định) |
| Dời câu khoá `users` xuống sau câu tìm trùng | ca 4 (tất định): 4 chuỗi |
| Bỏ lọc `findConflicts` (mọi dòng trong khoảng bao là trùng) | tích hợp "đơn Thứ Tư không chặn chuỗi Thứ Ba" |
| Đếm trùng chỉ với buổi đầu | tích hợp "trùng buổi 4" → phải 409 |
| Bỏ `status IN (…)` khỏi `UPDATE` huỷ chuỗi | ca 5, 6 |
| Bỏ `userId` khỏi `UPDATE` / câu đọc huỷ chuỗi | tích hợp "huỷ chuỗi người khác → 404, không đổi" |
| Bỏ `recurringId: null` khỏi đếm 10 đơn (2.5) | TC-032 mới, ca 8 |
| `startDate` dùng `vietnamDayStartUtc` | unit khứ hồi `toDbDate` + tích hợp `startDate` trả về |

### 2.10 Cấu trúc module

```
api/src/modules/recurring/
  recurring.routes.ts          createRecurringRouter({ limiter = bookingLimiter, previewLimiter = recurringPreviewLimiter }) – noStore; GET /preview; POST /
  recurring.rateLimit.ts       recurringPreviewLimiter (recurring-preview:user:<id>, 120 / 15 phút)
  recurring.controller.ts      preview, create
  recurring.service.ts         previewRecurring(userId, input, now), createRecurring(userId, input, now)
                               = khung tx + assertNoConflict, assertSeriesLimits, priceSeries, insertSeries
  recurring.schema.ts          2.1 + hằng số
  recurring.rules.ts           2.2 (thuần)
  recurring.view.ts            recurringViewSelect, toRecurringView(row, now) – dùng chung create / mine / cancel
  recurring.mine.service.ts    getMyRecurring
  recurring.cancel.service.ts  cancelRecurring
api/src/modules/bookings/
  booking.schema.ts            export slotFields, checkSlot; MAX_STORED_BOOKING_MINUTES
  booking.rules.ts             assertBookingWindow(startAt, endAt, now, outOfWindow = outOfBookingWindow)
  booking.service.ts           8b thêm recurringId: null (2.5); lockBookableCourt trả thêm venueId; bước 8 dùng findHoldingInRange
  booking.overlap.ts           findHoldingInRange(db, courtId, from, to) – câu tìm trùng theo khoảng bao (2.4 bước 8),
                               dùng chung xem trước, đặt chuỗi và đặt một lần (TB-2)
  booking.mine.service.ts      myBookingSelect + recurring, cancellableCount (groupBy); sessionIndex / fromDbDate từ utils/time
api/src/utils/time.ts          + MINUTE_MS, toDbDate, fromDbDate, sessionIndex (chuyển từ recurring.rules)
api/src/modules/me/me.routes.ts  GET /recurring-bookings/:id, POST /recurring-bookings/:id/cancel (requireRole CUSTOMER)
app.ts: app.use("/api/recurring-bookings", recurringRouter)
```
Phụ thuộc một chiều: `me` → `recurring` → `bookings` / `pricing` → `utils`; `bookings` không import `recurring` (đã bỏ chiều ngược của 2.11). Mỗi hàm nhận `now`.

### 2.11 Kết quả mutation test (BE-10, TC-096 – chạy tay 2026-11-17)

Mỗi đột biến áp vào code, chạy test liên quan, rồi `git checkout` hoàn tác. Tất cả 10 đột biến (thêm 6b) đều làm test đỏ.

| # | Đột biến | Test đỏ |
| --- | --- | --- |
| 1 | Bỏ `FOR UPDATE OF c` ở câu khoá sân (`lockBookableCourt`) | TC-080, TC-080 tất định, TC-081, TC-081 tất định (cả 2 thứ tự) |
| 2 | Dời câu khoá `users` xuống sau câu tìm trùng | TC-083, TC-083 tất định (khách có 4 chuỗi) |
| 3 | Bỏ lọc `findConflicts` (mọi dòng trong khoảng bao là trùng) | TC-006, TC-007 (Thứ Tư / chạm mép chặn chuỗi), TC-024..TC-026, TC-036, TC-039, TC-046, unit `findConflicts` |
| 4 | Kiểm trùng chỉ với buổi đầu (`occurrences.slice(0, 1)`) | TC-025 (ca "chỉ trùng buổi 4"), TC-024, TC-027, TC-036..TC-038 |
| 5 | Bỏ `status IN (…)` khỏi `UPDATE` huỷ chuỗi | TC-084, TC-085 |
| 6 | Bỏ `userId` khỏi câu đọc + `UPDATE` + đọc lại của huỷ chuỗi | TC-064 (chuỗi KB bị huỷ) |
| 6b | Chỉ bỏ `userId` khỏi `UPDATE` (câu đọc vẫn lọc – phòng thủ chiều sâu, hành vi không đổi) | TC-067 (WHERE của `UPDATE` phải có `user_id`) |
| 7 | Bỏ `recurringId: null` khỏi đếm 10 đơn (2.5) | `booking` TC-032 viết lại (= recurring TC-045). TC-087 **không** đỏ: khách đã có đủ 10 đơn lẻ nên đơn thứ 11 vẫn 422 dù đếm cả buổi định kỳ – ca này kiểm hai giới hạn độc lập khi chạy song song, không bắt được đột biến này |
| 8 | `toDbDate` dùng `vietnamDayStartUtc` | unit khứ hồi `toDbDate`, TC-010, TC-011, TC-013, TC-015, TC-022, TC-027, TC-035, TC-038 (`startDate` lệch → không nhận ra "gửi lại") |
| 9 | Sinh buổi bằng `setDate(getDate() + 7k)` theo giờ máy | TC-013 (`TZ=America/New_York`), unit TC-090 "12 tuần qua 14/03/2027" |
| 10 | `overlaps` đổi `<` / `>` thành `<=` / `>=` | TC-007, TC-026 (chạm mép thành trùng), unit `findConflicts` |

Bổ sung 2026-11-19 (C-1, TB-2; chạy bằng script áp đột biến → `vitest -t` → khôi phục):

| # | Đột biến | Test đỏ |
| --- | --- | --- |
| 11 | Bỏ kiểm 8c (1 chuỗi / cụm) | C1-01, C1-07 (cả ca tất định) |
| 12 | 8c đếm cả chuỗi không còn hoạt động (bỏ điều kiện buổi giữ chỗ `end_at > now`) | C1-02 |
| 13 | Bỏ kiểm 8d (5 chuỗi / 24 giờ) | C1-04, C1-05, C1-08 |
| 14 | 8d chỉ đếm chuỗi đang hoạt động (bỏ qua chuỗi đã huỷ) | C1-04, C1-05, C1-08 |
| 15 | Cửa sổ 8d tính cả mốc đúng 24 giờ (`gte`) | C1-04, C1-05 |
| 16 | Dời khoá `users` xuống sau kiểm trùng + giới hạn | C1-07, C1-08, TC-083, TC-083 tất định |
| 17 | 8d đếm theo cụm (thêm `court: { venueId }`) | C1-04, C1-05, C1-08 |
| 18 | Không ghi `createdAt: now` (để Prisma điền `now()`) | **không đỏ – đột biến tương đương**: Prisma 7 điền `@default(now())` bằng đồng hồ JS (test giả `Date` vẫn khớp); giữ dòng ghi tường minh để cửa sổ dùng đúng `now` của request |
| 19 | Khoá ngoại `bookings_court_id_fkey` gắn vào index có `status` (migration không có index `court_id` riêng) | TC-086 tất định (huỷ chuỗi chờ khoá sân → 503), TB-2 "huỷ không chờ khoá sân" |

**Ghi chú kỹ thuật test:** `information_schema.innodb_trx` là bộ đệm InnoDB làm mới tối đa mỗi 100 ms; đọc ngay sau vòng trước có thể còn thấy transaction đã xong. Ca tất định gọi `waitForNoLockWaits()` (mới, `test/lockFixtures.ts`) trước khi giữ khoá để đếm "1 rồi 2 request chờ" bắt đầu từ 0 thật.

**Khác thiết kế / test case khi hiện thực BE (2026-11-17):**
- Mỗi buổi trong `RecurringView.sessions` có thêm `cancelledAt` (đã có trong `recurringViewSelect`; web hiện "Đã huỷ lúc …" không cần gọi thêm).
- Câu khoá sân / đọc cờ sân của `createBooking` và `quoteBooking` tách thành `lockBookableCourt` / `readBookableCourt` trong `booking.service.ts` (SQL không đổi) để đặt chuỗi và xem trước dùng đúng một câu.
- ~~`booking.mine.service.ts` import hàm thuần `sessionIndex`, `fromDbDate` của `recurring.rules.ts` – chiều `bookings → recurring.rules` ngược với 2.10.~~ Đã sửa 2026-11-19 (review Nên sửa 2): hai hàm (cùng `toDbDate`, `MINUTE_MS`) chuyển sang `utils/time.ts`.
- Huỷ chuỗi bước 1: Prisma sinh 2 câu `SELECT` (`recurring_bookings WHERE id AND user_id`, rồi `bookings WHERE recurring_id IN (…)`), không phải 1 câu như TC-067 ghi; test kiểm câu đọc chuỗi có cả `id` và `user_id`.
- Ngày trong test case nằm ngoài cửa sổ 14 ngày được dời: TC-016 xem lưới 08/12 với "bây giờ" 01/12; TC-066 xem lưới ngày 01/12 (08/12 là +15 so với 23/11); TC-080 chuỗi của KB bắt đầu 24/11 (thay 01/12); TC-081 đơn lẻ trùng buổi 2 (24/11, thay 15/12).
- Postman chưa chạy bằng newman (không bật server ở bước BE).

### 2.12 Sửa sau review bảo mật và review code (2026-11-19)

| Mục | Sửa | Test |
| --- | --- | --- |
| **C-1** (phương án B, chủ dự án chọn 2026-11-19) | 8c `RECURRING_VENUE_LIMIT_REACHED`, 8d `RECURRING_DAILY_LIMIT_REACHED` (2.4); `lockBookableCourt` đọc `venueId`; `created_at = now`; index `recurring_bookings(user_id, created_at)`. Phần còn lại (nhiều tài khoản) – ADR-0010 | `recurring.create.int.test.ts` C1-01..C1-06; `recurring.concurrency.int.test.ts` C1-07 (2 chuỗi cùng cụm song song → `[201, 422]`), C1-08 (chuỗi 5 và 6 trong 24 giờ song song → `[201, 422]`), cả hai có ca tất định giữ khoá `users`; mutation 11–18 |
| **TB-2** | Index `bookings(court_id, start_at, end_at, status)` thay `(court_id, start_at, end_at)`; index **riêng** `bookings(court_id)` tạo trước cho khoá ngoại (mục 3); đặt một lần dùng `findHoldingInRange` | `recurring.query.int.test.ts`: EXPLAIN đặt chuỗi và đặt một lần `range` trên index mới; SHOW INDEX + 5 khoá ngoại còn đủ; `recurring.concurrency` "TB-2: huỷ không chờ khoá sân"; mutation 19 |
| **T-1** | `recurringPreviewLimiter` (2.3) | `recurring.rateLimit.test.ts` (120 / 15 phút, khoá `recurring-preview:user:<id>`); `recurring.preview.int.test.ts` (limit 3 → lượt 4 = 429 `no-store`, request 400 vẫn bị đếm, POST và khách khác không ảnh hưởng, 401 trước limiter) |
| **TB-1** | Checklist deploy: chạy lại seed tài khoản demo theo lịch (`docs/features/auth/design.md` 2.12, roadmap bước 14) | – |
| **Nên sửa 1** | `MAX_STORED_BOOKING_MINUTES` (2.2) | `booking.schema.test.ts` `MAX_STORED >= MAX_DURATION` |
| **Nên sửa 2** | `toDbDate`, `fromDbDate`, `sessionIndex`, `MINUTE_MS` → `utils/time.ts` (2.2, 2.10) | unit TC-091 import từ `utils/time` |
| **Nên sửa 3** | `createRecurring` tách 4 hàm (2.4); `ownSeriesIdOf` + `isSameSeries` thay `commonRecurringId` + `isSameSeriesResubmit` (bỏ `series.userId === userId` luôn đúng, bỏ kiểm `recurringId` lặp, bỏ `stored !== null` lặp) | unit TC-092 viết lại |
| Gợi ý 2, 3, 4 | Bỏ `export` không dùng ngoài file (`SeriesShape`, `RecurringPreview`, `RecurringSessionView`, `CancelRecurringResult`, `RECURRING_NOT_FOUND_MESSAGE`, `HoldingRow`, `holdingRowSelect`, `SessionAvailability`, `PreviewSession`); `assertBookingWindow(…, outOfWindow)` thay try/catch; `LOCKING_TX_OPTIONS.timeout` 12 giây (2.4) | toàn bộ test |

**EXPLAIN (DB test, có dữ liệu nền 600 đơn / sân và 200 chuỗi cũ, `ANALYZE TABLE`):**

| Câu | `type` | `key` | Ghi chú |
| --- | --- | --- | --- |
| Tìm trùng đặt chuỗi (khoảng bao) | `range` | `bookings_court_id_start_at_end_at_status_idx` | rows 8, `Using index condition` (lọc `status` trên index) |
| Tìm trùng đặt một lần (sau khi dùng `findHoldingInRange`) | `range` | `bookings_court_id_start_at_end_at_status_idx` | rows 1. Câu cũ không có cận dưới → `ref` trên `bookings_court_id_idx` (quét cả lịch sử sân) |
| 8b đếm chuỗi đang hoạt động | `ref` | `recurring_bookings_user_id_created_at_idx` + `bookings_recurring_id_fkey` (`range`) | |
| 8c đếm chuỗi đang hoạt động cùng cụm | `ref` | `recurring_bookings_user_id_created_at_idx` + `courts` `PRIMARY` (`eq_ref`) + `bookings_recurring_id_fkey` | |
| 8d đếm chuỗi tạo trong 24 giờ | `range` | `recurring_bookings_user_id_created_at_idx` | `Using index` |
| Huỷ chuỗi `UPDATE … id IN (…)` | `range` | `PRIMARY` | không đổi |

## 3. Database

Bước BE ban đầu **không có migration**; sau review có migration `20261119083031_booking_status_index_and_recurring_created` (viết tay – Prisma sinh `DROP FOREIGN KEY bookings_court_id_fkey` và thêm lại `courts_venue_id_fkey` sai tên):

```sql
CREATE INDEX `bookings_court_id_idx` ON `bookings`(`court_id`);                                   -- 1. index khoá ngoại, TRƯỚC
CREATE INDEX `bookings_court_id_start_at_end_at_status_idx` ON `bookings`(`court_id`, `start_at`, `end_at`, `status`);
DROP INDEX `bookings_court_id_start_at_end_at_idx` ON `bookings`;                                  -- 3. xoá index cũ SAU
CREATE INDEX `recurring_bookings_user_id_created_at_idx` ON `recurring_bookings`(`user_id`, `created_at`);
```

- **CREATE trước DROP:** khoá ngoại `bookings_court_id_fkey` cần luôn có một index có cột đầu `court_id`.
- **Vì sao index `court_id` riêng, tạo trước index có `status`:** InnoDB gắn khoá ngoại vào index đầu tiên (theo thứ tự tạo) có cột đầu `court_id`. Nếu đó là index có `status` thì mọi `UPDATE status` (huỷ đơn, huỷ chuỗi, check-in) sửa index của khoá ngoại → InnoDB kiểm khoá ngoại → xin khoá S trên dòng `courts`: huỷ phải chờ transaction đặt sân / bảng giá đang giữ khoá sân, và đảo thứ tự khoá (`bookings` → `courts`) – nguy cơ deadlock với bước 9. Phát hiện khi chạy TC-086 tất định (huỷ chuỗi 503 khi sân đang bị khoá). Index `court_id` riêng tốn thêm ít chỗ (INT + khoá chính) và giữ "huỷ không khoá sân" (ADR-0009).
- `recurring_bookings(user_id, created_at)`: cột đầu `user_id` nên MySQL dùng nó cho khoá ngoại `recurring_bookings_user_id_fkey` và tự bỏ index ngầm cùng tên. `created_at` không bao giờ bị `UPDATE` nên không có vấn đề như trên.

Rà bảng (cập nhật sau migration):

| Bảng / cột | Hiện có | Kết luận |
| --- | --- | --- |
| `recurring_bookings.user_id`, `court_id`, `created_at` | `INT NOT NULL`, khoá ngoại; index `(user_id, created_at)` (mới, thay index ngầm `…_user_id_fkey`), index ngầm `…_court_id_fkey` | Đếm chuỗi theo khách (8b, 8c), đếm chuỗi tạo trong 24 giờ (8d); tìm chuỗi theo `(id, user_id)` (khoá chính) |
| `day_of_week` `INT`, `start_time` / `end_time` `CHAR(5)`, `start_date` `DATE`, `weeks` `INT` | đúng kiểu cần | Ghi đủ để đối chiếu `ALREADY_BOOKED` và hiển thị "Thứ Ba hằng tuần, 18:00 – 19:30"; `start_date` = ngày VN (2.2) |
| `recurring_bookings.status` / `cancelled_at` | không có | **Không thêm** `[Q11]`: trạng thái suy ra từ buổi; lúc huỷ nằm ở `bookings.cancelled_at` |
| `recurring_bookings` tổng tiền | không có | **Không thêm** `[Q5]` |
| `bookings.recurring_id` | `INT NULL`, khoá ngoại `ON DELETE SET NULL`, index `bookings_recurring_id_fkey` (tự tạo) | Đủ cho đọc buổi của chuỗi, `EXISTS` ở 8b, `groupBy` 2.8. Không bao giờ xoá `recurring_bookings` (BR-13) |
| `bookings(court_id, start_at, end_at, status)` | mới (thay `(court_id, start_at, end_at)`) | Câu tìm trùng của đặt chuỗi, xem trước và đặt một lần (2.4 bước 8, 2.5) |
| `bookings(court_id)` | mới | Chỉ cho khoá ngoại `bookings_court_id_fkey` (xem trên) |
| `bookings(user_id, start_at)` | có | Đếm 10 đơn lẻ (2.5) |

- Ở bước BE ban đầu **không thêm `@@index` tường minh** cho cột khoá ngoại (MySQL đã có index ngầm). Sau review chỉ thêm 3 index ở trên; `recurring.query.int.test.ts` kiểm `SHOW INDEX`, 5 khoá ngoại còn đủ và `EXPLAIN` (mục 2.12).
- `schema.prisma`: chỉ thêm comment cho model `RecurringBooking` (không đổi SQL): `startDate` là ngày VN lưu nửa đêm UTC; `startTime` / `endTime` giờ VN; trạng thái suy ra (ADR-0010).
- **Seed** `[TL-10]`: `customer@demo.local` có 1 chuỗi 4 tuần đang hoạt động (buổi đầu ≥ 3 ngày sau lúc chạy seed, cụm mặc định) để thử "Đơn của tôi" và "Huỷ cả chuỗi"; tổng đơn lẻ sắp tới vẫn < 10. Cập nhật `docs/api/README.md`.

```mermaid
erDiagram
    users ||--o{ recurring_bookings : "đặt chuỗi"
    courts ||--o{ recurring_bookings : "sân của chuỗi"
    recurring_bookings ||--o{ bookings : "sinh ra các buổi"
    users ||--o{ bookings : "đặt"
    courts ||--o{ bookings : "được đặt"
    venues ||--o{ courts : "có"
    sports ||--o{ courts : "môn"
    courts ||--o{ price_rules : "bảng giá"
    recurring_bookings {
        int id PK
        int user_id FK "index (user_id, created_at)"
        int court_id FK "index ngầm của khoá ngoại"
        int day_of_week "0 = CN ... 6 = T7, giờ VN"
        char start_time "HH:mm giờ VN"
        char end_time "HH:mm giờ VN, có thể 24:00"
        date start_date "ngày VN của buổi đầu"
        int weeks "2..12"
        datetime created_at "= now của request (8d)"
    }
    bookings {
        int id PK
        int user_id FK "index (user_id, start_at)"
        int court_id FK "index (court_id) + (court_id, start_at, end_at, status)"
        datetime start_at "UTC"
        datetime end_at "UTC"
        decimal total_price "giá buổi lúc tạo chuỗi"
        enum status
        datetime cancelled_at
        enum cancelled_by "CUSTOMER | ADMIN"
        int recurring_id FK "NULL = đơn một lần; index ngầm"
    }
    users {
        int id PK
        enum role
        int token_version
    }
    courts {
        int id PK
        int venue_id FK
        int sport_id FK
        boolean is_active
    }
    venues {
        int id PK
        char open_time
        char close_time
        boolean is_active
    }
    sports {
        int id PK
        boolean is_active
    }
    price_rules {
        int id PK
        int court_id FK
        int day_of_week
        char start_time
        char end_time
        decimal price_per_hour
    }
```

## 4. Frontend

| Màn hình | Đường dẫn | Server / Client | API dùng | Figma | Ghi chú |
| --- | --- | --- | --- | --- | --- |
| Đặt sân (thêm khối định kỳ) | `/booking/new?…&mode=recurring&weeks=8` | như bước 5 (server `requireArea`, nội dung client) | thêm `GET /api/recurring-bookings/preview`, `POST /api/recurring-bookings` | Màn hình chính, **không vẽ mới** (khối dùng component có sẵn) | Riêng tư (noindex có sẵn); 4 trạng thái cho bảng xem trước |
| Đơn của tôi | `/account/bookings` | như bước 6 | `GET /api/me/bookings` (khối `recurring`), `GET /api/me/recurring-bookings/:id`, `POST /api/me/recurring-bookings/:id/cancel` | Không | Nhãn "Định kỳ", "Buổi k/n", nút + hộp "Huỷ cả chuỗi" |

### 4.1 URL (`features/booking/search-params.ts`, lọc **mềm**) `[Q18]`

- `mode` ∈ {`once`, `recurring`}; thiếu / sai → `once`. Link từ lưới giờ (`bookingHref`) **không đổi** → luôn mở "Một lần".
- `weeks`: chỉ đọc khi `mode=recurring`; số nguyên 2–12, sai → `4`. Chuyển về "Một lần" → bỏ `weeks` khỏi URL.
- Đồng bộ bằng `window.history.replaceState` như các tham số khác (booking 4.8) → tải lại / đăng nhập lại giữ chế độ định kỳ (AC-02.7).

### 4.2 Bố cục khối định kỳ (không Figma mới)

Thứ tự trên trang (mobile 375 px trước): cụm → sân con → ngày → giờ bắt đầu → thời lượng → **Kiểu đặt** (mới) → [khi Định kỳ] **Số tuần** + **Các buổi** (thay thẻ Chi phí) → khách → thanh xác nhận dính đáy.

- `booking-mode-picker.tsx` – `fieldset` + `legend` "Kiểu đặt", radiogroup 2 lựa chọn "Một lần" / "Định kỳ hằng tuần" (mặc định "Một lần"), cùng kiểu chip của `duration-picker`, cao ≥ 44 px, phím mũi tên. Ngày đã chọn ở `DateStrip` là **ngày bắt đầu** (tiêu đề bước ngày đổi thành "Ngày bắt đầu" khi Định kỳ); thứ suy ra từ ngày, không có ô chọn thứ `[Q16]`.
- `weeks-picker.tsx` – `<select>` gốc có `label` "Số tuần" (2–12, mặc định 4; 44 px). Ngay dưới: dòng tóm tắt `formatRecurrence` → "Thứ Ba hằng tuần, 18:00 – 19:30, từ 17/11/2026 đến 05/01/2027 (8 buổi)".
- `recurring-preview.tsx` – thẻ "Các buổi", 4 trạng thái:
  - **Chưa đủ lựa chọn:** "Chọn giờ bắt đầu để xem các buổi".
  - **Đang tải:** skeleton `weeks` dòng; nút xác nhận khoá.
  - **Lỗi:** mạng / 500 / 429 → `SectionError` "Không lấy được thông tin các buổi" + "Thử lại"; lỗi nghiệp vụ → câu theo mã (4.4), không "Thử lại", hành động như đặt một lần (`PAST_TIME` → tải lại lưới, bỏ giờ…).
  - **Có dữ liệu:** `ol` danh sách thẻ dọc (mobile) / bảng gọn (≥ 768 px): "Buổi 4 · Thứ Ba 08/12/2026 · 18:00 – 19:30 · 450.000 ₫" + nhãn tình trạng – `AVAILABLE` "Trống" (`CircleCheck`), `BOOKED` "Đã có người đặt" (`CircleX`, viền + nền đỏ nhạt), `MINE` "Bạn đã có đơn giờ này" (`CircleAlert`) – luôn chữ + icon, không chỉ màu. Có buổi trùng → `booking-alert` (warning) phía trên danh sách: "1 buổi bị trùng: Thứ Ba 08/12/2026. Hãy đổi giờ, sân, ngày bắt đầu hoặc số tuần" và nút xác nhận khoá (AC-01.3). Cuối thẻ: "Tổng 8 buổi" `3.600.000 ₫` (20 px đậm) + "Thanh toán tại sân, theo từng buổi". Chi tiết theo khung giá (`breakdown`) hiện một lần "Giá mỗi buổi".
- `confirm-bar.tsx` – Định kỳ: tổng chuỗi + nút "Xác nhận đặt 8 buổi"; khoá khi chưa có xem trước hợp lệ / có buổi trùng / đang gửi ("Đang đặt…", `useRef` chống bấm 2 lần như cũ). Gửi `expectedTotal = preview.totalPrice`.
- `recurring-success.tsx` – thay form sau 201 (hoặc `ALREADY_BOOKED` với tiêu đề "Bạn đã đặt chuỗi này rồi", dữ liệu `details.recurring`): "Đặt chuỗi định kỳ thành công", "Chuỗi #12", cụm, "Sân 1 · Pickleball", "Thứ Ba hằng tuần, 18:00 – 19:30", danh sách buổi ("Buổi 1 · Thứ Ba 17/11/2026 · #301"), tổng, "Thanh toán tại sân"; nút "Xem đơn của tôi" (`/account/bookings`) và "Đặt thêm sân". Focus vào tiêu đề.
- Desktop ≥ 1024 px: khối "Kiểu đặt" + "Số tuần" ở cột trái, thẻ "Các buổi" thay thẻ Chi phí ở cột phải (sticky; danh sách cuộn trong thẻ, tối đa ~60vh).

### 4.3 Dữ liệu (`features/booking/api.ts`)

| Hook | Key | Ghi chú |
| --- | --- | --- |
| `useRecurringPreview({ courtId, startAt, endAt, weeks })` | `["booking", "recurring-preview", courtId, startAt, endAt, weeks]` | bật khi `mode=recurring` và lựa chọn hợp lệ; staleTime 15 s; `keepPreviousData`; debounce 200 ms; 401 → `/login?next=…` |
| `useCreateRecurring()` | mutation | 201 / `BOOKING_CONFLICT` / `PRICE_CHANGED` / `PAST_TIME` → invalidate preview + `availabilityKey(slug, ngày bắt đầu)`; 201 → invalidate `["my-bookings"]` |
| `useMyRecurring(id)` (`features/my-bookings/api.ts`) | `["my-bookings", "recurring", id]` | chỉ bật khi hộp "Huỷ cả chuỗi" mở; staleTime 0 |
| `useCancelRecurring()` | mutation | 200 → invalidate `["my-bookings"]` và `["public", "availability", slug]` (cả cụm – nhiều ngày) |

Ở chế độ Định kỳ **không** gọi `GET /api/bookings/quote` (xem trước đã có giá).

### 4.4 Thông báo theo mã lỗi (đặt chuỗi; `features/booking/errors.ts` thêm bảng theo `mode`)

| `error.code` | Thông báo | Web làm gì |
| --- | --- | --- |
| `BOOKING_CONFLICT` + `conflictDates` | Có *n* buổi đã có người đặt: Thứ Ba 01/12/2026, … Chưa có buổi nào được đặt | tải lại xem trước (buổi trùng tự đánh dấu) |
| `ALREADY_BOOKED` + `details.recurring` | Bạn đã đặt chuỗi này rồi | hiện `recurring-success` |
| `RECURRING_LIMIT_REACHED` | Bạn đã có 3 chuỗi định kỳ đang hoạt động, hãy huỷ bớt trước khi đặt thêm | khoá nút, link "Xem đơn của tôi →" |
| `RECURRING_VENUE_LIMIT_REACHED` (mới, C-1) | Bạn đã có một chuỗi định kỳ đang hoạt động ở cụm sân này, hãy huỷ chuỗi đó trước khi đặt thêm | khoá nút, link "Xem đơn của tôi →" (chọn cụm khác vẫn đặt được) |
| `RECURRING_DAILY_LIMIT_REACHED` (mới, C-1) | Bạn đã tạo 5 chuỗi định kỳ trong 24 giờ qua, vui lòng thử lại sau | khoá nút; không "Thử lại" |
| `OUT_OF_BOOKING_WINDOW` | Ngày bắt đầu chỉ được từ hôm nay đến 13 ngày tới | về hôm nay |
| `PRICE_CHANGED` + `details.totalPrice` | Giá sân vừa thay đổi, tổng mới là 4.000.000 ₫. Vui lòng xác nhận lại | tải lại xem trước, nút "Xác nhận với giá mới" |
| `BAD_REQUEST` (số tuần) | Số tuần từ 2 đến 12 | |
| `NOTHING_TO_CANCEL` | Chuỗi không còn buổi nào huỷ được (chỉ huỷ được buổi trước giờ chơi 24 giờ) | đóng hộp, toast, refetch |
| `NOT_FOUND` (chuỗi) | Không tìm thấy chuỗi định kỳ | đóng hộp, toast, refetch |
| Mã khác | như bảng `booking` (đặt) / `my-account` (huỷ một buổi) | |
| mạng / 500 / 503 | Không đặt được chuỗi, vui lòng thử lại / Không huỷ được chuỗi, vui lòng thử lại | giữ lựa chọn / giữ hộp mở |
| 429 ở **xem trước** (mới, T-1: 120 lần / 15 phút / tài khoản) | như lỗi mạng của xem trước (`SectionError` + "Thử lại") | không đổi so với 4.2 |

`details` của `ALREADY_BOOKED`, `BOOKING_CONFLICT`, `PRICE_CHANGED` kiểm bằng schema Zod (như booking 4.8), sai dạng → coi như không có.

### 4.5 "Đơn của tôi" (US-03, US-04)

- `booking-card.tsx`: `recurring ≠ null` → nhãn "Định kỳ" (`Repeat`, xám đậm, chữ + icon) cạnh nhãn trạng thái; dòng "Buổi 3/8 · Thứ Ba hằng tuần, 18:00 – 19:30" (`formatRecurrence`). Chân thẻ tab "Sắp tới": "Huỷ đơn" (như cũ, khi `cancellable`) và "Huỷ cả chuỗi" (outline destructive, `aria-label="Huỷ cả chuỗi định kỳ #12"`) khi `recurring.cancellableCount > 0`; 375 px: 2 nút xếp hàng, mỗi nút ≥ 44 px, xuống dòng khi thiếu chỗ. Không có nút chuỗi ở tab "Đã qua" / "Đã huỷ" (AC-03.2).
- `cancel-series-dialog.tsx` (dùng `ConfirmDialog`): mở → `useMyRecurring(id)`; đang tải → skeleton 2 dòng trong hộp, nút khoá; lỗi → "Không tải được thông tin chuỗi" + "Thử lại". Có dữ liệu – nội dung từ hàm thuần `seriesCancelSummary(view)` (`features/my-bookings/recurring.ts`, có test), dựa trên `cancellable` **máy chủ** trả:
  - tiêu đề "Huỷ chuỗi định kỳ #12?"
  - "Sẽ huỷ 6 buổi (01/12/2026 – 05/01/2027). Giữ lại 1 buổi trong 24 giờ tới (24/11/2026) và các buổi đã qua." (bỏ vế không có)
  - nút "Huỷ chuỗi" (`destructiveSolid`) / "Giữ lại"; đang gửi "Đang huỷ…", không đóng được; `useRef` chống bấm 2 lần. `cancellableCount = 0` → "Chuỗi không còn buổi nào huỷ được", nút khoá.
  - 200 → đóng, toast "Đã huỷ 6 buổi của chuỗi #12" (`meta.cancelledCount`), refetch, focus `h1`. 404 / 422 → đóng, toast, refetch. 401 → `/login?next=…`. Mạng / 5xx / 429 → giữ hộp, lỗi trong hộp.

### 4.6 Hàm định dạng / validation (web)

- `lib/format.ts`: `formatRecurrence(dayOfWeek, startTime, endTime)` → "Thứ Ba hằng tuần, 18:00 – 19:30"; `formatWeekday(dayOfWeek)` (dùng chung bảng chữ "Thứ Hai"… "Chủ nhật" của `formatWeekdayDate`). Test chạy với `TZ=America/New_York`.
- `features/booking/constants.ts`: `RECURRING_MIN_WEEKS`, `RECURRING_MAX_WEEKS`, `RECURRING_DEFAULT_WEEKS`, `ACTIVE_RECURRING_LIMIT`. `schema.ts`: `recurringFormSchema` (bookingFormSchema + `weeks`). **Parity** `booking.parity.test.ts` thêm ca `weeks` 1 / 2 / 12 / 13 / 2.5 và hằng số khớp `recurring.schema.ts`.
- Hàm thuần web `sessionDates(date, weeks)` chỉ để hiện tóm tắt "đến 05/01/2027" trước khi có xem trước (cộng 7 ngày bằng `addDays` của browse – theo lịch, không theo mili giây); danh sách buổi luôn lấy từ máy chủ.

### 4.7 Tổ chức code web

`features/booking/`: `components/booking-mode-picker.tsx`, `weeks-picker.tsx`, `recurring-preview.tsx`, `recurring-success.tsx`; `use-booking-selection.ts` thêm `mode`, `weeks`; `use-booking-submit.ts` chọn mutation theo `mode`; test `search-params.test.ts` (mode / weeks), `errors.test.ts`, test component `recurring-preview` (4 trạng thái, buổi trùng khoá nút), `confirm-bar` (định kỳ, bấm 2 lần).
`features/my-bookings/`: `types.ts` (`recurring`), `recurring.ts` (`seriesCancelSummary`), `api.ts` (2 hook), `components/cancel-series-dialog.tsx`; test `recurring.test.ts`, `booking-card.test.tsx` (nhãn, Buổi k/n, nút chuỗi theo `cancellableCount` / tab), `cancel-series-dialog.test.tsx`.

### 4.8 Chỗ khác thiết kế khi hiện thực FE (2026-11-19)

- **Tải lại lưới cả cụm** sau đặt chuỗi (`["public", "availability", slug]`), không chỉ ngày bắt đầu như 4.3: buổi 2 của chuỗi vẫn nằm trong dải 14 ngày, chỉ tải lại một ngày thì lưới ngày đó còn cũ.
- **Danh sách buổi ở desktop cuộn tối đa `45vh`** (thay ~60vh): với 60vh, ở màn cao 720 px nút xác nhận rơi khỏi khung nhìn.
- **Từ 768 px đến dưới 1024 px mỗi buổi là một hàng ngang** trong `ol` (thay bảng); từ 1024 px thẻ chỉ rộng 320 px nên quay lại xếp dọc.
- **"Kiểu đặt" dùng `input type="radio"` gốc** trong `fieldset` (`role="radiogroup"`), hình thức như chip của `duration-picker`: phím mũi tên và nhãn có sẵn.
- **Nút xác nhận khoá cả khi xem trước đang tải lại**, để không gửi `expectedTotal` cũ. Trạng thái "có buổi trùng" được tính trong `useRecurringBooking` (`request = null`), không qua callback từ `recurring-preview` như TC-104 mô tả.
- **503 khi đặt chuỗi** hiện câu chung của 4.4, nút giữ nguyên chữ (không có chế độ "Thử lại" như đặt một lần).
- **Hộp "Huỷ cả chuỗi":** chỉ 1 buổi huỷ được thì ghi một ngày ("Sẽ huỷ 1 buổi (05/01/2027)."); mỗi lần mở đều tải lại chuỗi, tải lỗi thì không dùng dữ liệu cũ trong cache. 429 dùng câu chung "Không huỷ được chuỗi…" theo TC-132.
- **Màn kết quả** ghi thêm "Đã huỷ" cho buổi đã huỷ lẻ (gặp ở `ALREADY_BOOKED`, TL-6).
- `applyCancelled` bỏ qua key `["my-bookings", "recurring", id]`: key này cùng tiền tố nhưng dữ liệu khác dạng danh sách.
- **Sau review (2026-11-19, mục 2.12):**
  - `RECURRING_VENUE_LIMIT_REACHED` và `RECURRING_DAILY_LIMIT_REACHED` khoá nút **tới khi tải lại trang** như `RECURRING_LIMIT_REACHED` (`SERIES_LOCK_CODES`): câu báo giữ nguyên khi đổi sân / ngày / số tuần, vì trang chỉ có một cụm (giới hạn theo cụm vẫn đúng với mọi sân con) và giới hạn 24 giờ không gỡ được bằng thao tác trên trang. Link "Xem đơn của tôi →" chỉ có ở giới hạn 3 chuỗi và giới hạn theo cụm (`LIMIT_LINK_CODES`); giới hạn 24 giờ không có link (huỷ chuỗi không làm giảm số chuỗi đã tạo).
  - Câu `RECURRING_DAILY_LIMIT_REACHED` ghép từ hằng số web `DAILY_RECURRING_LIMIT`, `DAILY_RECURRING_WINDOW_HOURS` (parity với `recurring.schema.ts`), không dùng `message` của API.
  - 429 của xem trước không cần sửa: `TOO_MANY_REQUESTS` đã là lỗi tạm thời (`SectionError` + "Thử lại").
  - Thanh dính đáy ở chế độ Định kỳ ghi "Tổng · *n* buổi" theo `weeks` của xem trước đang hiện (không theo ô Số tuần), để số buổi luôn khớp tổng tiền khi đang tải xem trước mới. Chữ nút vẫn theo ô Số tuần (nút khoá trong lúc tải).
  - Thẻ tóm tắt + thanh xác nhận theo kiểu đặt tách sang `components/booking-summary.tsx` (`SummaryCard`, `SummaryBar`); `formatSessionDates` chuyển sang `lib/format.ts`.

## 5. Rủi ro và cách xử lý

| Rủi ro | Cách xử lý |
| --- | --- |
| Hai chuỗi / chuỗi và đơn lẻ đặt chồng nhau | Một transaction, khoá dòng sân trước, kiểm trùng **mọi** buổi trong cùng transaction (ADR-0001); test đồng thời ca 1–3 có ca tất định + mutation |
| Tạo một nửa chuỗi khi lỗi giữa chừng | Tạo chuỗi + mọi buổi trong cùng transaction; mọi lỗi (409 / 422 / 503) đều rollback; test đếm 0 dòng ở cả 2 bảng sau lỗi |
| Vượt 3 chuỗi khi khách đặt song song ở nhiều sân | Khoá `users` trước câu đọc thường đầu tiên rồi mới đếm (ADR-0007); test ca 4 tất định |
| Deadlock giữa đặt chuỗi, đặt lẻ, huỷ | Cùng thứ tự khoá `courts` → `venues`/`sports` → `users` → dòng `bookings`; huỷ chuỗi chỉ khoá theo khoá chính; `withDeadlockRetry` + kỳ vọng 0 lần thử lại |
| Gap lock khi huỷ chuỗi theo `recurring_id` chặn `INSERT` | `UPDATE … WHERE id IN (…)` theo khoá chính; kiểm `EXPLAIN key = PRIMARY` (2.7) |
| Lệch ngày / giờ (múi giờ máy, giờ mùa hè, `DATE`) | Cộng ngày theo lịch VN bằng hàm UTC thuần; `start_date` = nửa đêm UTC của ngày VN; test với `TZ=America/New_York` qua mốc đổi giờ Mỹ |
| Câu tìm trùng quét cả lịch sử sân | Cận dưới thừa `start_at > first − 240'` (bất biến ≤ 240 phút); EXPLAIN `range` |
| Lọc trùng trong bộ nhớ sai (bắt nhầm ngày khác / bỏ sót buổi sau) | `findConflicts` thuần dùng `overlaps`, unit test + mutation |
| Tiền | `Decimal` (`mul`, `equals`), chuỗi trong JSON, không `Float`; `expectedTotal` ≤ 14 chữ số |
| IDOR chuỗi của người khác | `userId` từ phiên trong `where` của đọc chuỗi, đọc huỷ và câu `UPDATE`; người khác = 404 giống không tồn tại; xem trước không lộ dữ liệu đơn gây trùng |
| Giữ sân dài hạn quá mức (một tài khoản / nhiều tài khoản – C-1) | Trần 3 chuỗi × 12 tuần, **1 chuỗi đang hoạt động / cụm**, **5 chuỗi tạo / 24 giờ** (chặn vòng đặt rồi huỷ), ngày bắt đầu ≤ 13 ngày; xem trước chỉ cho khách đã đăng nhập, limiter riêng 120 / 15 phút; đặt chuỗi chung rate limit 20 / 15 phút. Nhiều tài khoản: chờ bước 9 (Quản lý huỷ hộ) và bản 2 (thanh toán giữ chỗ) – ADR-0010 |
| Đổi `status` phải kiểm khoá ngoại `court_id` (khoá dòng `courts` khi huỷ) | Index `court_id` riêng tạo trước index có `status` (mục 3); test "huỷ không chờ khoá sân" |
| Đổi hành vi giới hạn 10 đơn làm hỏng test bước 5 / 6 | Liệt kê test cần sửa (2.5, 2.8); chạy lại toàn bộ test API |
| Biên 24 giờ khi huỷ chuỗi | Cùng `cancelPolicy` / `earliestCancellableStart` (so tới mili giây) với huỷ một buổi; điều kiện nằm trong `UPDATE` |

## 6. Danh sách task

### Backend
- [x] BE-1 Rà DB: `SHOW INDEX` xác nhận index khoá ngoại `recurring_bookings(user_id)`, `bookings(recurring_id)`; comment model `RecurringBooking` trong `schema.prisma` (không migration)
- [x] BE-2 `booking.schema.ts` export `slotFields`, `checkSlot`; `recurring.schema.ts` + `recurring.schema.test.ts`
- [x] BE-3 `recurring.rules.ts` (2.2) + unit test (gồm `TZ=America/New_York`, chuỗi qua 14/03/2027, `24:00`, khứ hồi `toDbDate`)
- [x] BE-4 `findHoldingInRange` (cận dưới thừa, một câu) + `recurring.view.ts` (`recurringViewSelect`, `toRecurringView` dùng `cancelPolicy`, `seriesStatus`)
- [x] BE-5 `previewRecurring` + route `GET /preview` (noStore, CUSTOMER) + test tích hợp (`AVAILABLE` / `BOOKED` / `MINE`, lỗi, không lộ dữ liệu)
- [x] BE-6 `createRecurring` (thứ tự 2.4, khoá, `ALREADY_BOOKED`, `RECURRING_LIMIT_REACHED`, `PRICE_CHANGED`, `createMany`, `withDeadlockRetry`) + route `POST /` (dùng chung `bookingLimiter`) + mount `app.ts` + test tích hợp + log query / EXPLAIN câu tìm trùng
- [x] BE-7 Sửa `POST /api/bookings` 8b (`recurringId: null`), comment; sửa TC-032 + ca mới; cập nhật booking design TL-3
- [x] BE-8 `GET /api/me/bookings` thêm `recurring` (`index`, `cancellableCount` bằng `groupBy`); sửa TC-015, thêm test
- [x] BE-9 `getMyRecurring` + `cancelRecurring` + 2 route trong `me.routes.ts`; test tích hợp (AC-04.1 6 huỷ / 1 giữ, 404 người khác, 422, cụm ngừng → 200); EXPLAIN `UPDATE` `key = PRIMARY`
- [x] BE-10 `recurring.concurrency.int.test.ts` 8 ca (2.9) + mutation test bằng tay, ghi kết quả vào design (mục 2.11 mới)
- [x] BE-11 Seed chuỗi demo + `docs/api/README.md`; Postman thư mục "Khách – Đặt định kỳ" (xem trước, đặt, trùng, bấm 2 lần, xem chuỗi, huỷ chuỗi – id lấy động từ response)
- [x] BE-12 `npm run lint`, `npm run typecheck`, `npm test` toàn bộ API
- [x] BE-13 (sau review, 2026-11-19) C-1, TB-2, T-1, TB-1, Nên sửa 1–3, gợi ý 2–4, 6 – mục 2.12

### Frontend
- [x] FE-1 `constants.ts` (hằng số định kỳ) + `schema.ts` `recurringFormSchema` + parity test; `lib/format.ts` `formatRecurrence`, `formatWeekday` + test `TZ`
- [x] FE-2 `search-params.ts` `mode`, `weeks` (lọc mềm) + test; `use-booking-selection.ts` giữ `mode` / `weeks` trên URL
- [x] FE-3 `types.ts` + `api.ts`: `useRecurringPreview`, `useCreateRecurring`; `errors.ts` bảng 4.4 + Zod cho `details` + test
- [x] FE-4 `booking-mode-picker`, `weeks-picker` (bàn phím, `label`, 44 px), tóm tắt chuỗi
- [x] FE-5 `recurring-preview` (4 trạng thái, buổi trùng có chữ + icon, cảnh báo, khoá nút) + test component
- [x] FE-6 `confirm-bar` chế độ định kỳ ("Xác nhận đặt n buổi", `expectedTotal`, chống bấm 2 lần) + `use-booking-submit` theo `mode` + `recurring-success` (201 và `ALREADY_BOOKED`)
- [x] FE-7 "Đơn của tôi": `types.ts` `recurring`; `booking-card` nhãn "Định kỳ", "Buổi k/n", nút "Huỷ cả chuỗi"; `recurring.ts` `seriesCancelSummary` + test; `cancel-series-dialog` + hook + test (bấm 2 lần, lỗi mạng giữ hộp, 0 buổi → khoá)
- [x] FE-8 Kiểm 375 px (danh sách buổi, 2 nút trên thẻ), vùng chạm 44 px, bàn phím, một `h1`; `npm run lint`, `npm run typecheck`, `npm run build`, test web

## 7. Quyết định kiến trúc

- [ADR-0010 – Đặt định kỳ: tất cả hoặc không, trần 3 chuỗi, giới hạn 10 chỉ đếm đơn lẻ, huỷ chuỗi theo khoá chính](../../adr/0010-dat-dinh-ky-tat-ca-hoac-khong-va-gioi-han-chuoi.md) (Chấp nhận 2026-11-15; cập nhật 2026-11-19: C-1 phương án B, index có `status`, `MAX_STORED_BOOKING_MINUTES`)
- Dùng lại: [ADR-0001](../../adr/0001-chong-dat-trung-bang-khoa-dong.md), [ADR-0005](../../adr/0005-bang-gia-khoa-dong-san-va-tinh-gia-theo-phut.md), [ADR-0007](../../adr/0007-dat-san-khoa-khach-gia-ky-vong-bam-hai-lan.md) (thứ tự khoá, `expectedTotal`, `ALREADY_BOOKED`), [ADR-0009](../../adr/0009-doi-trang-thai-don-bang-update-co-dieu-kien.md) (huỷ bằng `UPDATE` có điều kiện).

### 7.1 Đề xuất sửa `docs/plan.md` mục 5 (PM sửa sau khi duyệt)

Thay khối "Đặt định kỳ" bằng:

> **Đặt định kỳ (ví dụ: tối thứ 3, 8 tuần):**
> 1. Khách chọn buổi đầu (sân, ngày bắt đầu trong 14 ngày, giờ) và số tuần 2–12; xem trước từng buổi kèm tình trạng và giá.
> 2. Sinh danh sách buổi bằng cách cộng 7 ngày theo lịch Việt Nam (cùng thứ, cùng giờ VN).
> 3. Trong một transaction: khoá dòng sân `FOR UPDATE`, khoá dòng khách, rồi kiểm tra trùng cho **tất cả** buổi bằng một câu truy vấn.
> 4. Chính sách khi trùng: **tất cả hoặc không** – có buổi trùng thì trả 409 kèm danh sách ngày trùng, không tạo buổi nào (ADR-0010).
> 5. Tạo 1 dòng `recurring_bookings` và các dòng `bookings` trỏ về nó. Mỗi khách tối đa 3 chuỗi đang hoạt động; giới hạn 10 đơn sắp tới chỉ đếm đơn một lần.

Và bảng mục 4: `recurring_bookings` – "Đơn định kỳ: thứ, giờ VN, ngày bắt đầu, số tuần (2–12); trạng thái suy ra từ các buổi".

## 8. Câu hỏi mở của Tech Lead

Mỗi câu kèm đề xuất; không có ý kiến khác thì làm theo đề xuất. Q1–Q18 của requirements: thiết kế đã theo đề xuất mặc định.

- [ ] **TL-1 – Không có migration.** Bảng `recurring_bookings` đủ cột; index khoá ngoại MySQL tự tạo đủ cho mọi truy vấn mới. Không thêm `status`, `cancelled_at`, tổng tiền cho chuỗi (Q5, Q11). Đề xuất đồng ý.
- [ ] **TL-2 – Xem trước phân biệt `MINE`** ("Bạn đã có đơn giờ này") với `BOOKED` ("Đã có người đặt"): khách hiểu vì sao buổi bị khoá (thường là đơn lẻ của chính mình); không lộ dữ liệu người khác. Đề xuất đồng ý (requirements chỉ có "Đã có người đặt").
- [ ] **TL-3 – Thêm `GET /api/me/recurring-bookings/:id`** (requirements không ghi rõ, AC-03.3 nhắc "xem chuỗi"): hộp "Huỷ cả chuỗi" cần biết buổi nào huỷ / giữ (AC-04.1) mà danh sách đơn phân trang không đủ. Đề xuất đồng ý; không làm trang chi tiết chuỗi.
- [ ] **TL-4 – Trùng khi đặt chuỗi dùng lại `BOOKING_CONFLICT`** + `details.conflictDates` (không thêm mã mới); `NOTHING_TO_CANCEL`, `RECURRING_LIMIT_REACHED` là mã mới. Đề xuất đồng ý.
- [ ] **TL-5 – Huỷ chuỗi: đọc id buổi rồi `UPDATE … WHERE id IN (…)`** (2 câu, không transaction) thay vì một `UPDATE … WHERE recurring_id = ?`: tránh next-key lock trên index phụ. Đề xuất đồng ý (ADR-0010).
- [ ] **TL-6 – `ALREADY_BOOKED` vẫn áp khi chuỗi cũ đã bị huỷ lẻ vài buổi** (mọi buổi trùng thuộc đúng chuỗi đó). Chuỗi đã huỷ hết → đặt lại được như chuỗi mới. Đề xuất đồng ý.
- [ ] **TL-7 – Mâu thuẫn thứ tự kiểm tra trong requirements:** BR-06 xếp (8) giới hạn chuỗi **trước** (9) trùng, nhưng BR-09 / ADR-0007 cần request gửi lại nhận `ALREADY_BOOKED`. Thiết kế đặt **kiểm trùng trước, giới hạn sau** (như booking 8 → 8b). *Không tự sửa requirements* – đề xuất BA đổi BR-06.
- [ ] **TL-8 – BR-02 ghi "cộng 7 × 24 giờ ở UTC là đúng"**; thiết kế cộng 7 ngày theo lịch VN (kết quả giống hệt hôm nay, lý do ở 2.2). Đề xuất BA đổi câu cho khớp; không ảnh hưởng hành vi.
- [ ] **TL-9 – Xem trước không báo trước "đã đủ 3 chuỗi"** (chỉ POST trả 422): giữ xem trước đơn giản; trường hợp hiếm. Phương án khác: thêm `limitReached` vào xem trước (thêm 1 câu đếm). Đề xuất không thêm ở bản 1.
- [ ] **TL-10 – Seed thêm 1 chuỗi 4 tuần cho `customer@demo.local`** để thử "Đơn của tôi" / "Huỷ cả chuỗi". Đề xuất đồng ý.
- [ ] **TL-11 – Đặt một lần đúng khung một buổi của chuỗi của chính mình** → `ALREADY_BOOKED` trả buổi đó (hành vi bước 5 giữ nguyên). Đề xuất chấp nhận.
- [ ] **TL-12 – Tổng số buổi sắp tới tối đa của một khách** = 10 đơn lẻ + 3 × 12 buổi = 46. Đề xuất chấp nhận ở bản 1 (Quản lý huỷ hộ ở bước 9 nếu lạm dụng).
- [ ] **TL-13 – Giá tính một lần cho cả chuỗi** (cùng thứ, cùng giờ → cùng giá; Q4, Q6). Nếu bản sau có giá theo ngày / ngày lễ thì đổi sang tính từng buổi trong cùng transaction. Đề xuất đồng ý.
