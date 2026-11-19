# Thiết kế: Đặt sân một lần

- **Slug:** `booking`
- **Trạng thái:** Đã duyệt (2026-11-12; Q1–Q15 và TL-1..TL-13 chốt theo đề xuất). Cập nhật 2026-11-12 theo Q-QA-01..11 (test-cases.md, chốt theo đề xuất QA) và quyết định Figma UI-1..3 (mục 9)
- **Yêu cầu:** [requirements.md](requirements.md) (Q1–Q15 chưa duyệt; thiết kế theo **đề xuất mặc định**, chỗ ghi `[Qn]` phụ thuộc đề xuất đó)
- **Google Doc:** không dùng
- **Giao diện:** [ui-design.md](ui-design.md) (sau bước Figma) – **Đặt sân** (`/booking/new`) thuộc 5 màn hình chính cần Figma
- **ADR mới:** [ADR-0007](../../adr/0007-dat-san-khoa-khach-gia-ky-vong-bam-hai-lan.md) (khoá dòng `users` cho giới hạn đơn, kiểm giá kỳ vọng, chống bấm 2 lần không cần idempotency key)

## 1. Tóm tắt giải pháp

Hoàn thiện `POST /api/bookings` (đã có transaction + `FOR UPDATE`): thêm kiểm tra cửa sổ 14 ngày, giờ mở cửa (đọc dưới khoá), giới hạn 10 đơn sắp tới (khoá thêm dòng `users` theo thứ tự cố định để không deadlock), kiểm giá kỳ vọng `PRICE_CHANGED`, phân biệt `ALREADY_BOOKED` (bấm 2 lần) với `BOOKING_CONFLICT`, trạng thái `CONFIRMED`, rate limit 20 / 15 phút / tài khoản. Thêm 2 route **công khai, chỉ đọc**: báo giá có chi tiết theo khung (dùng chung hàm tính giá) và ngữ cảnh đặt sân theo `courtId` (cụm + các sân con cùng cụm); lưới giờ dùng lại nguyên `GET /api/venues/:slug/availability` của `venue-browse`. Một migration nhỏ: index `bookings(user_id, start_at)`. Frontend: trang client `/booking/new` (RHF + Zod, TanStack Query) chọn sân con / ngày / giờ bắt đầu / thời lượng, báo giá từ máy chủ, xác nhận chống bấm 2 lần, hiện kết quả ngay trên trang.

## 2. API

Quy ước chung (giống các module trước):
- Tiền trong response là **chuỗi Decimal** (`"300000"`). Thời điểm là ISO UTC (`startAt`, `endAt`); giờ trong ngày là `HH:mm` giờ VN (`24:00` giữ nguyên, ADR-0004); ngày là `yyyy-MM-dd` giờ VN.
- Body / query qua `validate(schema)`; giá, trạng thái, `userId` không bao giờ lấy từ request (BR-09).
- Route công khai mới đặt `Cache-Control: no-store` (middleware `noStore` của browse đặt đầu router).

| Method | Đường dẫn | Quyền | Mô tả | User story |
| --- | --- | --- | --- | --- |
| POST | `/api/bookings` | `requireAuth` + `requireRole(CUSTOMER)` + `bookingLimiter` | Tạo đơn một lần (hoàn thiện) | US-03, US-04, US-05 |
| GET | `/api/bookings/quote?courtId&startAt&endAt` | Công khai `[TL-5]` | Báo giá: tổng + chi tiết theo khung giá, không khoá, không tạo đơn `[Q7]` | US-02 |
| GET | `/api/courts/:id/booking-context` | Công khai `[TL-5]` | Sân con + cụm + các sân con hiển thị cùng cụm `[Q14]` | US-01, US-02 |
| GET | `/api/venues/:slug/availability?date=` | Công khai (đã có) | Lưới ô 30 phút – dùng lại, không đổi | US-02 |

### 2.1 Schema Zod (`booking.schema.ts`)

```ts
// Dùng chung cho POST và quote
const isoInstant = z.iso.datetime({ offset: true }).transform((s) => new Date(s)); // thay z.coerce.date [TL-12]

// [Q-QA-04] KHÔNG dùng z.coerce.number() (nó đổi true → 1, [5] → 5, "0x10" → 16, "1e1" → 10, " 5 " → 5).
// Chỉ nhận số nguyên dương hoặc chuỗi chỉ gồm chữ số; body "5" vẫn nhận (cùng schema với query / params).
export const positiveIntId = z
  .union([z.number(), z.string().regex(/^\d+$/, "Mã không hợp lệ").transform(Number)])
  .pipe(z.number().int().positive().max(MAX_INT_ID));

export const bookingSlotSchema = z.object({
  courtId: positiveIntId,
  startAt: isoInstant,
  endAt: isoInstant,
}).refine(endAfterStart, { path: ["endAt"], message: "Giờ kết thúc phải sau giờ bắt đầu" })
  // [Q-QA-03] kiểm CẢ startAt và endAt (BR-02): sai mốc → 400 tại field tương ứng
  .refine((v) => on30MinuteMark(v.startAt), { path: ["startAt"], message: "Chỉ đặt theo mốc 30 phút (ví dụ 18:00, 18:30)" })
  .refine((v) => on30MinuteMark(v.endAt), { path: ["endAt"], message: "Chỉ đặt theo mốc 30 phút (ví dụ 18:00, 18:30)" });

export const createBookingSchema = bookingSlotSchema.and(z.object({
  // [Q8] Tổng khách đã thấy ở báo giá. Tuỳ chọn [TL-1]: thiếu → không kiểm (Postman, test cũ).
  // [Q-QA-05] Không số 0 ở đầu ("0300000" → 400), tối đa 12 chữ số. Service so bằng Decimal.equals, không so chuỗi.
  expectedPrice: z.string().regex(/^(0|[1-9]\d{0,11})$/, "Giá không hợp lệ").optional(),
}));
export const quoteQuerySchema = bookingSlotSchema;          // validate(…, "query")
export const courtIdParamSchema = z.object({ id: positiveIntId });   // booking-context
```

`on30MinuteMark(d)`: giây và mili giây bằng 0, phút UTC ∈ {0, 30} (VN là +07:00 nên mốc 30 phút VN trùng mốc UTC; `"…+05:45"` bị chặn đúng). Hệ quả phân loại thời lượng `[Q-QA-03]`:

| Thời lượng | Kết quả |
| --- | --- |
| 59, 75, 241 phút (không phải bội 30) | `400 BAD_REQUEST` "Chỉ đặt theo mốc 30 phút…" ở field `endAt` (mốc `startAt` đúng) |
| 30, 270, 300 phút (bội 30 ngoài 60–240) | `422 INVALID_DURATION` |
| 60 … 240 bước 30 | qua bước kiểm thời lượng |

Hàm thuần `assertBookingWindow` (2.2) vẫn ném `INVALID_DURATION` cho mọi giá trị ngoài [60, 240] kể cả 59 / 241 khi gọi trực tiếp (unit test); qua HTTP thì `validate` chặn trước.

Hằng số dùng chung (export, web dùng cùng giá trị): `MIN_DURATION_MINUTES = 60`, `MAX_DURATION_MINUTES = 240`, `SLOT_MINUTES = 30`, `MAX_DAYS_AHEAD = 13` (lấy từ `browse.schema.ts`), `UPCOMING_BOOKING_LIMIT = 10`.

### 2.2 Hàm thuần mới (`booking.rules.ts`, test `booking.rules.test.ts`)

Tách phần kiểm tra không cần DB để POST và quote dùng chung, test nhanh không cần MySQL:

```ts
// Bước 2–4 của BR-06 (ngoài transaction). Ném AppError theo đúng thứ tự.
assertBookingWindow(startAt: Date, endAt: Date, now: Date): void
//   60 ≤ phút ≤ 240           → 422 INVALID_DURATION
//   startAt > now              → 422 PAST_TIME                [Q4: không thêm thời gian tối thiểu]
//   ngày VN của startAt ∈ [hôm nay VN, hôm nay VN + 13] → 422 OUT_OF_BOOKING_WINDOW   [Q5]

// Bước 7: khung [start, end) theo phút trong ngày VN của startAt, nằm trọn [open, close].
// end = start + số phút đơn, nên đơn qua nửa đêm có end > 1440 ≥ close → luôn bị từ chối.
assertWithinOpeningHours(startAt: Date, endAt: Date, openTime: string, closeTime: string): void
//   dùng toVietnamParts + isWithinHours (pricing.calc) → 422 OUTSIDE_OPENING_HOURS
//   message: `Khung giờ này nằm ngoài giờ mở cửa của sân (${formatRange(open, close)})`
```

Trong `pricing.calc.ts` thêm `priceBreakdown(rules, start, end)` – cùng vòng quét con trỏ với `calcPriceFromRules`, trả `Array<{ start, end, pricePerHour, amount }>` (đoạn liên tiếp của cùng một khung), `null` khi có phút chưa có giá. `amount = pricePerHour × phút / 60`. Giá là bội 1.000 (pricing `PRICE_STEP`) và phút là bội 30 nên mỗi `amount` là số nguyên; test bắt buộc: `Σ amount === calcPriceFromRules(...)` trên các ca TC-080..086. Hàm service `quoteBookingPrice` giữ nguyên chữ ký (trả tổng), thêm `quoteBookingPriceDetail(tx, courtId, startAt, endAt)` trả `{ totalPrice, breakdown }`.

### 2.3 `POST /api/bookings` (US-03, US-04, US-05)

- **Middleware:** `requireAuth` → `requireRole(CUSTOMER)` → `bookingLimiter` → `validate(createBookingSchema)` → controller.
- **Body:** `{ courtId: 5, startAt: "2026-11-12T11:00:00.000Z", endAt: "2026-11-12T12:00:00.000Z", expectedPrice: "300000" }`. Trường khác bị bỏ (BR-09).
- **201:**
  ```json
  { "data": { "id": 123, "courtId": 5, "startAt": "…", "endAt": "…", "totalPrice": "300000",
      "status": "CONFIRMED",
      "court": { "id": 5, "name": "Sân 1", "sport": { "id": 2, "name": "Pickleball" } },
      "venue": { "id": 1, "slug": "clb-pickleball-sao-mai", "name": "CLB Pickleball Sao Mai", "address": "…" } } }
  ```
  `status` đặt tường minh `CONFIRMED` trong service `[Q3]`; `recurringId` để trống (BR-08). `court`, `venue` lấy bằng `select` lồng trong `tx.booking.create` (không thêm round-trip đáng kể) để màn thành công dùng dữ liệu máy chủ.
- **Rate limit `[Q6]`:** `bookingLimiter = createRateLimiter({ windowMs: 15 phút, limit: 20, keyGenerator: (req) => \`user:${req.user.id}\` })` – thêm tuỳ chọn `keyGenerator` vào `createRateLimiter` (mặc định vẫn theo IP). Đếm mọi request POST (cả thất bại) `[TL-8]`. `NODE_ENV=test` → 1000; test 429 dựng limiter riêng với limit nhỏ (như auth).

#### Thứ tự kiểm tra (BR-06, đã mở rộng)

| # | Ở đâu | Kiểm tra | Lỗi |
| --- | --- | --- | --- |
| 0 | middleware | chưa đăng nhập / phiên hỏng; sai vai trò; quá 20 request | 401 `UNAUTHORIZED` / `SESSION_EXPIRED`; 403 `FORBIDDEN`; 429 `TOO_MANY_REQUESTS` |
| 1 | `validate` | kiểu dữ liệu (`courtId` số nguyên dương / chuỗi `^\d+$`), ISO có múi giờ, `endAt > startAt`, mốc 30 phút của **cả** `startAt` và `endAt`, `expectedPrice` `^(0\|[1-9]\d{0,11})$` | 400 `BAD_REQUEST` (`details[]`) |
| 2 | service, ngoài tx | thời lượng 60–240 | 422 `INVALID_DURATION` |
| 3 | service, ngoài tx | `startAt ≤ now` | 422 `PAST_TIME` |
| 4 | service, ngoài tx | ngày VN ngoài [hôm nay, +13] | 422 `OUT_OF_BOOKING_WINDOW` |
| – | **tx câu 1** | `FOR UPDATE OF c FOR SHARE OF v, s` – khoá sân, đọc cờ + **giờ mở cửa** | |
| 5 | tx | không có dòng | 404 `NOT_FOUND` "Sân không tồn tại" |
| 6 | tx | sân / cụm / môn ngừng | 422 `COURT_UNAVAILABLE` |
| 7 | tx | ngoài giờ mở cửa (từ câu 1) | 422 `OUTSIDE_OPENING_HOURS` |
| – | **tx câu 2** | `SELECT id FROM users WHERE id = ? FOR UPDATE` – khoá khách | |
| 8 | tx (câu đọc thường đầu tiên → snapshot) | đơn chưa huỷ trùng giờ cùng sân. Nếu đơn trùng **của chính khách, cùng sân, đúng `startAt` và `endAt`** → `ALREADY_BOOKED` `[Q10]`, ngược lại `BOOKING_CONFLICT` | 409 `ALREADY_BOOKED` (kèm `details.booking`) / 409 `BOOKING_CONFLICT` |
| 8b | tx | số đơn của khách: `status ∈ HOLDING_STATUSES` và `startAt > now` ≥ 10 `[Q6]` | 422 `BOOKING_LIMIT_REACHED` |
| 9 | tx | bảng giá không phủ kín | 422 `NO_PRICE_RULE` |
| 10 | tx | có `expectedPrice` và `!new Prisma.Decimal(expectedPrice).equals(totalPrice)` `[Q8]` `[Q-QA-05]` | 409 `PRICE_CHANGED` "Giá sân vừa thay đổi, vui lòng xác nhận lại" `[Q-QA-10]` (`details.totalPrice`, `details.breakdown`) |
| – | tx | `INSERT` đơn, commit → 201 | chờ khoá > 5 s / tx > 10 s → 503 `SERVER_BUSY` (không tự thử lại) |

Vì sao 8b đứng sau 8: request gửi lại của đơn thứ 10 vừa tạo phải nhận `ALREADY_BOOKED`, không phải "đã đủ 10 đơn". Vì sao 7 dùng giờ mở cửa từ câu khoá: `venues` đang được giữ `FOR SHARE`, Quản lý không đổi được giờ giữa lúc kiểm và lúc ghi.

#### Mã lỗi (thông báo web lấy theo `error.code`, `features/booking/errors.ts`)

| HTTP | `error.code` | Thông báo hiển thị | Web làm gì thêm |
| --- | --- | --- | --- |
| 400 | `BAD_REQUEST` | Không đặt được sân, vui lòng thử lại | (web đã kiểm trước, hiếm gặp) |
| 401 | `UNAUTHORIZED`, `SESSION_EXPIRED` | – | chuyển `/login?next=<URL hiện tại có duration>` |
| 403 | `FORBIDDEN` | Chỉ tài khoản khách hàng được đặt sân | |
| 404 | `NOT_FOUND`, `COURT_NOT_FOUND` | Không tìm thấy sân để đặt | khối "Không tìm thấy sân" + "Tìm sân khác" (cả hai mã ánh xạ chung một câu `[Q-QA-06]`) |
| 409 | `BOOKING_CONFLICT` | Khung giờ này đã có người đặt, vui lòng chọn giờ khác | tải lại lưới, bỏ chọn giờ |
| 409 | `ALREADY_BOOKED` | Bạn đã đặt khung giờ này rồi | hiện khối kết quả từ `details.booking` |
| 409 | `PRICE_CHANGED` | Giá sân vừa thay đổi, tổng mới là {formatVnd(details.totalPrice)}. Vui lòng xác nhận lại (web tự ghép; `message` API chỉ là "Giá sân vừa thay đổi, vui lòng xác nhận lại", không định dạng tiền `[Q-QA-10]`) | cập nhật báo giá, tổng cũ gạch + tổng mới, nút đổi thành "Xác nhận với giá mới" |
| 422 | `INVALID_DURATION` | Mỗi lần đặt từ 1 đến 4 giờ | |
| 422 | `PAST_TIME` | Không thể đặt khung giờ đã qua | tải lại lưới |
| 422 | `OUT_OF_BOOKING_WINDOW` | Chỉ đặt được từ hôm nay đến 13 ngày tới | chọn hôm nay, bỏ chọn giờ. Web dùng lại nhánh này khi kiểm tra cuối ở trình duyệt thấy ngày đã ra ngoài cửa sổ (tab mở qua nửa đêm), không gửi request (4.8) |
| 422 | `COURT_UNAVAILABLE` | Sân này đang tạm ngừng nhận đặt, vui lòng chọn sân khác | **chỉ tải lại lưới** (lưới mới không còn sân này → sân bị ẩn khỏi danh sách, bỏ chọn sân); không tải lại ngữ cảnh (4.8) |
| 422 | `OUTSIDE_OPENING_HOURS` | (dùng `message` của API, có giờ mở cửa thật) | |
| 422 | `NO_PRICE_RULE` | Sân chưa có giá cho khung giờ này | tải lại báo giá (thẻ Chi phí hiện câu lỗi nghiệp vụ, nút Xác nhận khoá) (4.8) |
| 422 | `BOOKING_LIMIT_REACHED` | Bạn đã có 10 đơn sắp tới, hãy huỷ bớt hoặc chờ sau khi chơi | khoá nút Xác nhận + link "Xem đơn của tôi →" (`/account/bookings`) |
| 429 | `TOO_MANY_REQUESTS` | Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút | |
| 503 | `SERVER_BUSY` | Hệ thống đang bận, vui lòng thử lại sau ít giây | nút chính đổi chữ thành "Thử lại" (không thêm nút riêng), gửi lại đúng dữ liệu |
| 500 / mạng | `INTERNAL_ERROR`, `NETWORK_ERROR` | Không đặt được sân, vui lòng thử lại | |

API cũng đổi `message` của `BOOKING_CONFLICT` thành câu đầy đủ ở bảng trên; `message` của `PRICE_CHANGED` là "Giá sân vừa thay đổi, vui lòng xác nhận lại" `[Q-QA-10]`. `details` chỉ có ở `ALREADY_BOOKED` (`{ booking: <như data của 201> }` – chỉ đơn của chính người gọi) và `PRICE_CHANGED` (`{ totalPrice, breakdown }` – dữ liệu công khai). Không trả đơn của người khác trong bất kỳ lỗi nào.

#### Luồng xử lý

```mermaid
sequenceDiagram
    participant C as Client
    participant A as API
    participant D as MySQL
    C->>A: POST /api/bookings {courtId, startAt, endAt, expectedPrice}
    A->>A: requireAuth, requireRole(CUSTOMER), bookingLimiter (20/15 phút/tài khoản)
    A->>A: validate → INVALID_DURATION / PAST_TIME / OUT_OF_BOOKING_WINDOW
    A->>D: BEGIN
    A->>D: SELECT cờ + open/close FROM courts c JOIN venues v JOIN sports s WHERE c.id=? FOR UPDATE OF c FOR SHARE OF v, s
    alt chờ khoá > 5 s
        D-->>A: 1205
        A-->>C: 503 SERVER_BUSY
    end
    alt không có dòng / ngừng / ngoài giờ mở cửa
        A->>D: ROLLBACK
        A-->>C: 404 NOT_FOUND / 422 COURT_UNAVAILABLE / 422 OUTSIDE_OPENING_HOURS
    end
    A->>D: SELECT id FROM users WHERE id=? FOR UPDATE
    A->>D: SELECT đơn chưa huỷ trùng giờ trên sân (snapshot tạo ở đây)
    alt trùng đúng khung, cùng khách
        A-->>C: 409 ALREADY_BOOKED {details.booking}
    else trùng đơn khác
        A-->>C: 409 BOOKING_CONFLICT
    end
    A->>D: COUNT đơn sắp tới của khách
    alt ≥ 10
        A-->>C: 422 BOOKING_LIMIT_REACHED
    end
    A->>D: SELECT price_rules của sân, thứ của startAt
    alt thiếu giá
        A-->>C: 422 NO_PRICE_RULE
    else giá ≠ expectedPrice
        A-->>C: 409 PRICE_CHANGED {details.totalPrice, breakdown}
    end
    A->>D: INSERT bookings (status CONFIRMED); COMMIT
    A-->>C: 201 {data}
```
(Mọi nhánh lỗi sau `BEGIN` đều `ROLLBACK`, nhả khoá.)

#### Chiến lược khoá (ADR-0001, ADR-0005, ADR-0007)

1. **Câu 1 = câu khoá sân, giữ nguyên là câu đầu tiên** của transaction; thêm `v.open_time, v.close_time` vào `SELECT`. Hai đơn cùng sân xếp hàng; sân khác chạy song song.
2. **Câu 2 = khoá dòng `users` của khách** (`FOR UPDATE`, theo khoá chính – chỉ khoá đúng 1 dòng, không gap lock). Mục đích: hai đơn của **cùng một khách** ở **hai sân khác nhau** xếp hàng ở bước đếm, nên giới hạn 10 đơn chính xác (không lọt 11). Chỉ chạy khi 5–7 đã qua (lỗi sớm không giữ khoá khách).
3. **Câu đọc thường đầu tiên (tìm trùng) đứng sau cả hai câu khoá.** InnoDB REPEATABLE READ tạo snapshot ở câu đọc thường đầu tiên, nên cả tìm trùng, đếm đơn và đọc bảng giá đều thấy dữ liệu đã commit mới nhất sau khi có khoá. Nếu khoá `users` sau câu đọc thường, phép đếm sẽ đọc snapshot cũ → giới hạn bị lọt. Ghi chú này vào code cạnh câu khoá.
4. **Thứ tự khoá toàn hệ thống** (mở rộng ADR-0005): `courts` (id tăng dần, `FOR UPDATE`) → `venues` / `sports` (`FOR SHARE`) → `users` (`FOR UPDATE`). Không đường nào giữ `users` rồi xin `courts`. Vì sao không deadlock: transaction đang giữ khoá khách X chỉ còn làm việc trên sân nó đã khoá sẵn (đọc, `INSERT`), không xin khoá sân nào nữa; transaction khác của X ở sân B giữ sân B và chờ X – chờ một chiều, không có vòng. Lệnh admin (bảng giá, ngừng sân / cụm / môn) không bao giờ khoá `users`; sửa hồ sơ (bước 6) chỉ `UPDATE users` một dòng, không giữ khoá nào khác.
5. `INSERT bookings` chỉ lấy insert-intention lock; các câu đọc trùng / đếm là đọc thường (không `FOR UPDATE` trên `bookings`) → không gap lock trên `bookings`. Lưới an toàn: bọc cả transaction trong `withDeadlockRetry({ label: "booking.create" })` `[TL-11]`; test đồng thời kỳ vọng **0 lần thử lại** (`getDeadlockRetryCount`).
6. Giữ `LOCKING_TX_OPTIONS` (maxWait 2 s, timeout 10 s) và `innodb_lock_wait_timeout = 5`; 1205 / P2028 → 503 không thử lại.

### 2.4 `GET /api/bookings/quote` (US-02, `[Q7]`)

- **Quyền:** công khai `[TL-5]` – chỉ trả dữ liệu đã công khai trên trang cụm (bảng giá), không cần cookie; trang `/booking/new` vẫn chỉ Khách hàng mở được. Rate limit chung 300 / 15 phút / IP.
- **Query:** `courtId`, `startAt`, `endAt` (`quoteQuerySchema`, cùng quy tắc với POST: `courtId` chỉ `^\d+$`, mốc 30 phút cả hai đầu).
- **Xử lý:** `assertBookingWindow` (2–4) → 1 câu `court.findUnique` (cờ sân / cụm / môn + giờ mở cửa) → 404 / 422 như bước 5–7 → `price_rules` của thứ đó → `priceBreakdown`. **Không** transaction, **không** khoá, **không** kiểm trùng giờ (lưới lo phần gợi ý; POST kiểm lại dưới khoá).
- **200** (`Cache-Control: no-store`):
  ```json
  { "data": { "courtId": 5, "startAt": "…", "endAt": "…", "durationMinutes": 120, "totalPrice": "500000",
      "breakdown": [ { "start": "16:00", "end": "17:00", "pricePerHour": "200000", "amount": "200000" },
                     { "start": "17:00", "end": "18:00", "pricePerHour": "300000", "amount": "300000" } ] } }
  ```
- **Lỗi:** 400, 404 `NOT_FOUND`, 422 `INVALID_DURATION` / `PAST_TIME` / `OUT_OF_BOOKING_WINDOW` / `COURT_UNAVAILABLE` / `OUTSIDE_OPENING_HOURS` / `NO_PRICE_RULE`, 429.
- Route khai báo **trước** `POST /` trong `booking.routes.ts` (không có `requireAuth` ở mức router).
- **Phân biệt `404 NOT_FOUND` / `422 COURT_UNAVAILABLE` được chấp nhận** `[Q-QA-06]`: sân tạm ngừng không phải thông tin nhạy cảm (lưới và trang cụm vốn đã ẩn sân ngừng), và trang đặt cần câu riêng "Sân này đang tạm ngừng nhận đặt". Web ánh xạ `NOT_FOUND` của báo giá và `COURT_NOT_FOUND` của booking-context về **cùng một câu** "Không tìm thấy sân để đặt".

### 2.5 `GET /api/courts/:id/booking-context` (US-01, `[Q14]`)

- **Quyền:** công khai `[TL-5]`; module `browse` (thêm `publicCourtRouter`, mount `app.use("/api/courts", publicCourtRouter)` – khác tiền tố `/api/admin/courts`). `Cache-Control: no-store`.
- **1 câu truy vấn:** `court.findFirst({ where: { id, ...visibleCourtWhere(), venue: { isActive: true } }, select: { id, venue: { select: { id, slug, name, address, openTime, closeTime, courts: { where: visibleCourtWhere(), select: { id, name, sport } } } } } })`.
- **200:**
  ```json
  { "data": { "courtId": 5,
      "venue": { "id": 1, "slug": "clb-pickleball-sao-mai", "name": "…", "address": "…", "openTime": "06:00", "closeTime": "23:00" },
      "courts": [ { "id": 5, "name": "Sân 1", "sport": { "id": 2, "name": "Pickleball" } }, … ] } }
  ```
  `courts` sắp như trang chi tiết (`byCourtOrder`: tên môn rồi tên sân, `numeric`), luôn chứa `courtId`. Web nhóm theo môn.
- **Lỗi:** 400 (`:id` sai – `positiveIntId`, `"1e1"`, `"0x10"` cũng 400), 404 `COURT_NOT_FOUND` "Không tìm thấy sân con" (không có / sân, cụm hoặc môn ngừng). Gộp một mã vì **giao diện chỉ cần một trạng thái** ("Không tìm thấy sân để đặt" + "Tìm sân khác"), không phải để giấu trạng thái: báo giá vẫn phân biệt `NOT_FOUND` / `COURT_UNAVAILABLE` (2.4, `[Q-QA-06]`).
- **Lưới giờ:** web gọi tiếp `GET /api/venues/:slug/availability?date=` bằng hook `useAvailability` có sẵn (cùng query key với trang cụm → đặt xong invalidate một chỗ, cả hai trang đều tươi). Không viết lại `buildCourtCells`. Lý do không gộp ô giờ vào route này: đổi ngày chỉ gọi lại lưới, không tải lại thông tin cụm.

### 2.6 Cấu trúc module

```
api/src/modules/bookings/
  booking.routes.ts      GET /quote (công khai), POST / (auth + role + bookingLimiter + validate)
  booking.controller.ts  create, quote
  booking.service.ts     createBooking (mục 2.3), quoteBooking (2.4); nhận `now` để test
  booking.schema.ts      2.1 + hằng số
  booking.rules.ts       assertBookingWindow, assertWithinOpeningHours (hàm thuần)
  booking.rateLimit.ts   BOOKING_LIMIT, bookingLimiter
api/src/modules/browse/  publicCourtRouter + getBookingContext
api/src/modules/pricing/pricing.calc.ts      calcPriceDetail (tổng + breakdown một vòng quét)
api/src/modules/pricing/pricing.service.ts   quoteBookingPriceDetail
api/src/middlewares/rateLimit.ts             tuỳ chọn keyGenerator
api/src/lib/http.ts                          PUBLIC_CACHE, NO_STORE, sendJson, noStore (dùng chung)
api/src/lib/commonSchemas.ts                 positiveIntId, courtIdParamSchema
api/src/lib/bookingStatus.ts                 HOLDING_STATUSES
```

### 2.7 Chỗ backend khác design (ghi lại sau review)

| Chỗ | Design ghi | Code thực tế | Lý do |
| --- | --- | --- | --- |
| Câu `SERVER_BUSY` | "Hệ thống đang bận, vui lòng thử lại sau ít giây" (bảng 2.3) | Giữ câu cũ của `errors.ts`: "Hệ thống đang bận, vui lòng thử lại" | Mã lỗi dùng chung với `pricing` / `venues` đã có test; web hiển thị câu theo `error.code` nên không ảnh hưởng người dùng |
| Router đặt sân | `booking.routes.ts` export router | `createBookingRouter(limiter = bookingLimiter)` + `bookingRouter = createBookingRouter()` | Test 429 dựng router với limiter nhỏ (TC-050) mà không phải gửi 20 request; app vẫn mount `bookingRouter` |
| Migration `booking_user_start_index` | Kiểm thứ tự SQL Prisma sinh | Prisma chỉ sinh `CREATE INDEX`; câu `DROP INDEX bookings_user_id_idx` **thêm tay** sau `CREATE INDEX` | MySQL không cho xoá index đang phục vụ khoá ngoại khi chưa có index thay thế (mục 3, TC-110) |
| Helper dùng chung | `NO_STORE` / `sendJson` ở `browse.controller`, `positiveIntId` / `courtIdParamSchema` ở `booking.schema`, `HOLDING_STATUSES` ở `browse.service` | Chuyển sang `lib/http.ts`, `lib/commonSchemas.ts`, `lib/bookingStatus.ts` (review Nên sửa 6) | Hết import controller ↔ controller và vòng `bookings` ↔ `browse`; còn một chiều `booking.schema` → hằng số `SLOT_MINUTES`, `MAX_DAYS_AHEAD` của browse |
| Tính giá | `priceBreakdown` + `calcPriceFromRules` (hai lần quét), `quoteBookingPrice` | `calcPriceDetail` quét một lần: tổng = Σ (giá × phút) / 60 làm tròn một lần; `amount` mỗi dòng luôn nguyên (dữ liệu cũ giá lẻ: dòng cuối nhận phần chênh) nên Σ amount = tổng; xoá `quoteBookingPrice` không dùng (review Nên sửa 7, gợi ý 9) | Không bao giờ lệch tổng và chi tiết; không có số lẻ trong `breakdown` |
| Tài khoản bị xoá giữa lúc đặt | Không nói | Câu `SELECT id FROM users … FOR UPDATE` không có dòng → 401 `SESSION_EXPIRED` (xoá cookie) (bảo mật T-4) | Trước đây `INSERT` vướng khoá ngoại `user_id` → 500 |

### 2.8 Test đồng thời tất định và mutation test (review Nên sửa 2)

Test `Promise.all` cũ (TC-060, TC-066) chỉ **thường** chạy chồng nhau; thêm hai ca **tất định** trong `booking.concurrency.int.test.ts`:

- **TC-060b**: test giữ khoá dòng `courts` (`hold()`), bắn 2 request cùng sân cùng giờ, poll `information_schema.innodb_trx` (`trx_state = 'LOCK WAIT'`) tới khi **cả 2** đang chờ khoá rồi mới nhả → kỳ vọng `[201, 409 BOOKING_CONFLICT]`, đúng 1 đơn.
- **TC-066b**: khách có 9 đơn, test giữ khoá dòng `users` của khách, bắn 2 request ở 2 sân khác nhau (mỗi request đã khoá được sân của mình), chờ cả 2 đang chờ, nhả → `[201, 422 BOOKING_LIMIT_REACHED]`, đúng 10 đơn.
- Poll mỗi 100 ms, tối đa 3 s (< `LOCK_WAIT_TIMEOUT_SECONDS` = 5). Đo trên Windows: poll 20 ms liên tục thì request supertest không chen vào được, cả 3 s không thấy transaction nào chờ.
- **T-4**: dùng cùng cách giữ khoá sân; xoá tài khoản khi request đang chờ, nhả → 401 `SESSION_EXPIRED`, không tạo đơn (trước khi sửa: 500).

**Mutation test bằng tay (2026-11-12)**, mỗi lần sửa tạm `booking.service.ts` rồi hoàn lại:

| Đột biến | TC-060b | TC-066b | Test cũ | Giải thích |
| --- | --- | --- | --- | --- |
| Bỏ `FOR UPDATE OF c` (còn `FOR SHARE OF v, s`) | **Đỏ** `[201, 201]` | **Đỏ** `[201, 201]` | TC-060 đỏ | Request không chờ ở câu khoá sân; cả hai đọc "không trùng" rồi `INSERT` (chỉ chờ khoá ngoại tới khi test nhả) → 2 đơn. Ở TC-066b, bảng `courts` thành đọc thường nên snapshot tạo ngay câu 1, trước khoá users → phép đếm thấy 9 |
| Dời câu khoá `users` xuống sau câu đọc thường đầu tiên (`findMany` kiểm trùng) | Xanh (đúng: khoá sân vẫn còn) | **Đỏ** `[201, 201]` → 11 đơn | TC-066 đỏ | Snapshot của request thứ hai tạo trước khi request thứ nhất commit; phép đếm đọc snapshot cũ |
| Code gốc | Xanh | Xanh | Xanh | `getDeadlockRetryCount() === 0` |

TC-069 (5 khách cùng khung) bỏ ngưỡng 5 s, chỉ kiểm không có 5xx (gợi ý 14): ngưỡng thời gian làm test chập chờn trên máy chậm.

## 3. Database

**Không thêm bảng / cột.** Một migration index:

- `Booking`: thay `@@index([userId])` bằng `@@index([userId, startAt])` – phục vụ đếm đơn sắp tới (`user_id = ? AND start_at > ?`) và trang "Đơn của tôi" bước 6 (sắp theo giờ). Cột đầu vẫn là `user_id` nên vẫn đáp ứng khoá ngoại.
- Tên migration: `booking_user_start_index`. **Lưu ý MySQL:** không xoá được index đang phục vụ khoá ngoại khi chưa có index thay thế – kiểm tra SQL sinh ra có `CREATE INDEX` mới **trước** `DROP INDEX` cũ; nếu Prisma sinh ngược thứ tự, sửa tay file migration trước khi chạy.
- `status @default(PENDING)` **giữ nguyên** `[TL-9]`: service ghi tường minh `CONFIRMED` `[Q3]`; `PENDING` để dành giữ chỗ chờ VNPay (bản 2). Không đổi default để tránh migration và để bản 2 không phải đổi lại.

```mermaid
erDiagram
    users ||--o{ bookings : "đặt"
    courts ||--o{ bookings : "được đặt"
    venues ||--o{ courts : "có"
    sports ||--o{ courts : "môn"
    courts ||--o{ price_rules : "giá"
    users {
        int id PK
        varchar email
        varchar name
        varchar phone
        enum role
    }
    venues {
        int id PK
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
        int user_id FK "index (user_id, start_at) MỚI"
        int court_id FK "index (court_id, start_at, end_at)"
        datetime start_at
        datetime end_at
        decimal total_price
        enum status "service ghi CONFIRMED"
        int recurring_id FK "NULL"
    }
```

**Seed `[Q15]` `[TL-7]`:** thêm cụm **đang hoạt động** mở `06:00 – 24:00` (ví dụ "Sân cầu lông Đêm Xanh", slug `san-cau-long-dem-xanh`, 1 sân cầu lông, bảng giá phủ kín tới `24:00`) để thử `23:00 – 24:00` và từ chối qua nửa đêm từ giao diện. Khung giá thiếu đã có sẵn ("Nhà thi đấu Bình Minh / **Sân cầu lông 2**", trống `11:00 – 13:00` mọi ngày – đã đối chiếu `seed.ts`, `[Q-QA-09]`) – lưới hiện "Nghỉ" nên giao diện không chọn được; `NO_PRICE_RULE` thử bằng Postman. Không sửa cụm cũ (test-cases `venue-browse` đang dùng). Đơn mẫu hiện có của `customer@demo.local` (2) và `khach2` (≤ 5) dưới giới hạn 10.

## 4. Frontend

| Màn hình | Đường dẫn | Server / Client | API dùng | Figma | Ghi chú |
| --- | --- | --- | --- | --- | --- |
| Đặt sân | `/booking/new` | `page.tsx` server (gọi `requireArea("/booking/new")`, đọc `searchParams`), nội dung là client component | `/api/courts/:id/booking-context`, `/api/venues/:slug/availability`, `/api/bookings/quote`, `POST /api/bookings` | **Có** (màn hình chính) | Riêng tư: layout có sẵn `privateMetadata` (noindex) + `AreaGate`; `robots.ts` đã chặn `/booking` – kiểm lại |

Lưới `venue-browse`: **không đổi link** – `bookingHref(courtId, date, start)` đủ dùng vì trang đặt tự tra cụm từ `courtId` (2.5) và thời lượng mặc định 60 `[Q1]`.

### 4.1 URL và tham số (`features/booking/search-params.ts`, lọc **mềm**)

`?courtId=5&date=2026-11-12&start=18:00&duration=90`
- `courtId` thiếu / không khớp `^\d+$` hoặc ≤ 0 → khối "Không tìm thấy sân để đặt" + link "Tìm sân khác" (`/venues`), không gọi API. API trả 404 → cùng khối.
- `date` sai / ngoài 14 ngày → hôm nay (`vnToday()`), không báo lỗi.
- `start` không phải mốc 30 phút / ô không chọn được theo lưới → để trống.
- `duration` (mới, tuỳ chọn `[Q1]`) ∉ {60, 90, …, 240} → 60; nếu thời lượng không hợp với giờ bắt đầu đã chọn → hạ về thời lượng hợp lệ lớn nhất ≤ giá trị cũ (tối thiểu 60).
- Mọi thay đổi lựa chọn → `window.history.replaceState` (không thêm lịch sử) cập nhật đủ 4 tham số, để tải lại / đăng nhập lại giữ nguyên lựa chọn (AC-02.1, AC-04.6). Design ban đầu ghi `router.replace`; đổi vì lý do ở 4.8.

### 4.2 Hàm thuần (`features/booking/options.ts`, có unit test)

```ts
startOptions(cells: Cell[]): Array<{ start: string; selectable: boolean; reason?: "PAST" | "BOOKED" | "UNAVAILABLE" | "TOO_SHORT" }>
//   selectable khi ô start và ô start+30 đều AVAILABLE (đủ 60 phút trước giờ đóng cửa, AC-02.2, AC-02.3)
//   Lý do khi không chọn được [Q-QA-07], theo thứ tự:
//     1. ô start tự nó không AVAILABLE → lý do của chính ô đó (PAST / BOOKED / UNAVAILABLE)
//     2. ô start AVAILABLE nhưng không đủ 60 phút liền nhau (ô start+30 Đã đặt / Nghỉ / Đã qua,
//        hoặc không có trong lưới vì chạm giờ đóng cửa) → "TOO_SHORT" (ô hiện "< 1 giờ")
durationOptions(cells: Cell[], start: string): Array<{ minutes: number; selectable: boolean }>
//   60..240 bước 30; selectable khi mọi ô trong [start, start+minutes) có trong lưới và AVAILABLE
slotView(option, selection: { start: string; minutes: number } | null): "available" | "selected" | "in-range" | "booked" | "past" | "unavailable" | "too-short"
//   [UI-1] ô = start → "selected"; ô nằm trong (start, start+minutes) → "in-range" (ưu tiên hơn too-short,
//   vì ô sau giờ bắt đầu có thể bị đánh TOO_SHORT khi tính như giờ bắt đầu riêng); còn lại theo selectable / reason
toInstantRange(date: string, start: string, minutes: number): { startAt: string; endAt: string }
//   `${date}T${start}:00+07:00` → ISO UTC; endAt = startAt + minutes (không tự tính "24:00")
```
Lưới chỉ là gợi ý; máy chủ kiểm lại mọi thứ (BR-06).

**Hàm định dạng mới trong `lib/format.ts`** (dùng chung cho cả bước 6, có unit test, chạy đúng khi `TZ` máy khác VN):
- `formatWeekdayDate("2026-11-12") → "Thứ Năm 12/11/2026"`; chữ đầy đủ "Thứ Hai" … "Thứ Bảy", "Chủ nhật" `[Q-QA-01]` (dải ngày `DateStrip` giữ dạng ngắn của browse).
- `formatTimeRange(startAt, endAt)` (ISO UTC) → `"18:00 – 19:30"`; khi `endAt` rơi đúng 00:00 VN của **ngày sau ngày bắt đầu** thì hiện `"24:00"` → `"23:00 – 24:00"`, ngày hiển thị là ngày bắt đầu `[Q-QA-02]` (khớp ADR-0004 và `breakdown.end "24:00"` của API). Dùng ở giờ kết thúc dưới thời lượng, thẻ Chi phí, khối thành công. Phiên bản theo `HH:mm` + phút (`formatRangeFrom(start, minutes)`) cho giao diện trước khi có ISO, cùng quy tắc `24:00`.

### 4.3 Form (Zod, `features/booking/schema.ts`; không dùng RHF – lý do ở 4.8)

`bookingFormSchema = { courtId: number, date: string (isBrowseDate), start: HH:mm (00|30), duration: 60..240 bước 30 }` dùng cùng hằng số với API (2.1). Test parity `booking.parity.test.ts` (web) cùng bộ ca với `booking.schema.test.ts` + `booking.rules.test.ts` (API): thời lượng 30 / 60 / 240 / 270 (`INVALID_DURATION`) và 59 / 75 / 241 (sai mốc `endAt`, 400), mốc `18:15`, ngày biên 0 / 13 / 14, `2026-02-30`.

### 4.4 Dữ liệu (TanStack Query, `features/booking/api.ts`)

| Hook | Key | Ghi chú |
| --- | --- | --- |
| `useBookingContext(courtId)` | `["booking", "context", courtId]` | staleTime 60 s; 404 → khối "Không tìm thấy sân" |
| `useAvailability(slug, date)` (browse, có sẵn) | `availabilityKey(slug, date)` | chỉ bật khi có `slug`; staleTime 0 |
| `useQuote({courtId, startAt, endAt})` | `["booking", "quote", courtId, startAt, endAt]` | chỉ bật khi tổ hợp hợp lệ trên giao diện; staleTime 30 s; `keepPreviousData` để tổng không nháy; tham số debounce 200 ms (bấm đổi thời lượng liên tục chỉ gọi một lần) |
| `useCreateBooking()` | mutation | thành công / `BOOKING_CONFLICT` / `PAST_TIME` → `invalidateQueries(availabilityKey(slug, date))` |

### 4.5 Bố cục và component (`features/booking/components/`)

- `booking-page.tsx` – điều phối 4 trạng thái: **đang tải** (`booking-skeleton.tsx`: khối cụm, hàng chip, lưới ô, thẻ tổng); **lỗi** ("Không tải được thông tin sân" + "Thử lại"); **không tìm thấy** ("Không tìm thấy sân để đặt" + "Tìm sân khác"); **có dữ liệu** (form).
- `venue-summary.tsx` – link quay lại "‹ Về <tên cụm>" (cao 44 px, `/venues/[slug]`) đặt **trên** `h1` (theo Figma); tên cụm (link về `/venues/[slug]`), địa chỉ (`MapPin`), giờ mở cửa (`Clock`, `formatOpeningHours`). Trang có đúng một `h1` "Đặt sân".
- `court-picker.tsx` – radiogroup sân con, nhóm theo môn (chip, cuộn ngang ở 375px).
- `DateStrip` (dùng lại từ browse) – 14 ngày.
- `start-time-picker.tsx` – radiogroup ô giờ 30 phút (4 cột ở mobile, 8 cột desktop), mỗi ô ≥ 44 × 44 px (Figma: cao 52 px); 7 trạng thái theo `slotView` (4.2), màu / icon theo bảng `StartSlot` ở ui-design.md: Trống, **Đã chọn** (nền emerald-700, chữ trắng, `CircleCheck` – `[UI-3]`, không dùng primary đen để khỏi lẫn "Đã đặt" #404040), **Trong khoảng đã chọn** (`in-range`, `[UI-1]`: các ô sau ô bắt đầu trong `[start, start+duration)`, ví dụ 18:30 khi chọn 18:00 – 19:00; tô nhạt hơn "Đã chọn", gợi ý nền emerald-100 viền emerald-700, không phải nút chọn riêng – bấm vào thì chọn lại giờ bắt đầu tại ô đó; sr-only "trong khoảng đã chọn"), Đã đặt, Đã qua, Nghỉ, Không đủ 1 giờ (`too-short`, viền nét đứt, `Hourglass`, chữ ngắn "< 1 giờ"; chú giải và sr-only ghi đầy đủ "không đủ 1 giờ liền nhau"); chú giải liệt kê đủ các trạng thái; ô không chọn được `aria-disabled` + chữ sr-only lý do; phím mũi tên như `DateStrip`. Hết ô chọn được → "Ngày này đã hết giờ trống, hãy chọn ngày khác hoặc sân khác" (AC-02.6). Lỗi lưới → khối lỗi + "Thử lại" (dùng `SectionError` của browse).
- `duration-picker.tsx` – nhóm nút 1 giờ / 1 giờ 30 / … / 4 giờ, lựa chọn không hợp lệ bị khoá (nét đứt + chữ gạch); hiện "Giờ chơi: 18:00 – 19:30" ngay (`formatRangeFrom`, đơn kết thúc nửa đêm hiện "23:00 – 24:00" `[Q-QA-02]`).
- `price-summary.tsx` – "16:00 – 18:00, Thứ Năm 12/11/2026", "Sân 1 · Pickleball · 2 giờ", danh sách `breakdown` ("16:00 – 17:00 · 200.000 ₫/giờ … 200.000 ₫"), **Tổng** 20 px đậm; đang tải → skeleton dòng; chưa chọn giờ → "Chọn giờ bắt đầu". **Lỗi báo giá chia 2 nhóm** `[Q-QA-08]`:
  - mạng / `500` / `429` → "Không lấy được giá, vui lòng thử lại" + nút "Thử lại" (AC-02.7);
  - lỗi nghiệp vụ (`NO_PRICE_RULE`, `PAST_TIME`, `OUT_OF_BOOKING_WINDOW`, `INVALID_DURATION`, `COURT_UNAVAILABLE`, `OUTSIDE_OPENING_HOURS`, `NOT_FOUND`) → câu theo bảng mã lỗi 2.3 (cùng `errors.ts`), **không** có "Thử lại"; hành động như khi xác nhận (`PAST_TIME` → tải lại lưới, bỏ chọn giờ; `COURT_UNAVAILABLE` / `NOT_FOUND` → tải lại ngữ cảnh; `OUT_OF_BOOKING_WINDOW` → về hôm nay). Nút Xác nhận khoá khi chưa có báo giá hợp lệ. Hàm `isRetryableError(code)` trong `errors.ts` quyết định nhóm (dùng chung cho `booking-alert`).
- `customer-info.tsx` `[Q11]` – họ tên, email, số điện thoại (nếu có) từ `CurrentUser` (truyền từ `requireArea`); trống số điện thoại → gợi ý "Thêm số điện thoại ở Hồ sơ" (link `/account`).
- `confirm-bar.tsx` – mobile: thanh dính đáy (`sticky bottom-0`, không `fixed` – 4.8) (Tổng + nút "Xác nhận đặt sân" cao 48 px, `padding-bottom: env(safe-area-inset-bottom)`); desktop: nằm trong cột phải. Nút khoá khi: chưa đủ lựa chọn, chưa có báo giá, đang gửi. **Chống bấm 2 lần:** `useRef` cờ đang gửi (đặt đồng bộ trước `mutate`, vì `isPending` cập nhật sau một lần render) + `disabled` + `aria-busy`, chữ "Đang đặt sân…" (AC-03.3). Gửi kèm `expectedPrice = quote.totalPrice`.
- `booking-alert.tsx` – khối báo lỗi (`role="alert"`, focus chuyển vào khối) theo bảng 2.3, kiểu shadcn `Alert` destructive / warning / neutral. **Vị trí `[UI-2]`:** mobile nằm **trong vùng dính đáy, ngay trên thanh xác nhận** (thấy ngay không cần cuộn; trang tăng `padding-bottom` tương ứng để footer không bị che); desktop nằm trong thẻ cột phải, ngay trên nút. `BOOKING_CONFLICT`: tải lại lưới, ô vừa chọn thành "Đã đặt", bỏ chọn giờ, thẻ Chi phí về "Chọn giờ bắt đầu". `PRICE_CHANGED`: cảnh báo vàng, nhãn "Giá mới", tổng cũ gạch + tổng mới đậm, refetch báo giá, nút chính đổi thành "Xác nhận với giá mới" (gửi `expectedPrice` mới). `SERVER_BUSY`: giữ lựa chọn, **nút chính đổi chữ thành "Thử lại"** (không thêm nút thứ hai), bấm gửi lại đúng dữ liệu. `BOOKING_LIMIT_REACHED`: khoá nút Xác nhận, khối lỗi có link "Xem đơn của tôi →" (`/account/bookings`). 401: `router.push("/login?next=" + encodeURIComponent(pathname + search))`.
- `booking-success.tsx` – thay form sau 201 (hoặc `ALREADY_BOOKED`, tiêu đề "Bạn đã đặt khung giờ này rồi"): biểu tượng thành công, "Đặt sân thành công", mã đơn `#123`, cụm, sân con (môn), ngày dạng `formatWeekdayDate` "Thứ Sáu 13/11/2026" (cùng dạng với thẻ Chi phí, 4.8), giờ `18:00 – 19:00`, tổng, trạng thái "Đã xác nhận"; nút "Đặt thêm sân" (về form, giữ cụm và ngày, bỏ giờ) và "Xem đơn của tôi" → `/account/bookings` `[Q9]` (trang giữ chỗ đã có, bước 6 thay nội dung). Focus chuyển vào tiêu đề kết quả (`tabIndex=-1`). Tải lại trang sau khi đặt → về form (không có API xem đơn tới bước 6) `[TL-10]`.
- Bố cục desktop (≥ 1024 px): 2 cột – trái (2/3) các bước chọn, phải (1/3) thẻ tóm tắt + giá + khách + nút, `sticky top`.

Định dạng tiền / ngày / giờ qua `lib/format.ts` (`formatVnd`, `formatWeekdayDate`, `formatTimeRange`, `formatRangeFrom` – mục 4.2). Khối thành công hiện giờ bằng `formatTimeRange` ("23:00 – 24:00 (1 giờ)").

### 4.6 Mô tả cho Figma (màn hình chính "Đặt sân")

> Đã vẽ và duyệt: xem [ui-design.md](ui-design.md). Các chỗ Figma khác bản mô tả dưới đây đã đưa vào 4.5 và mục 9.

Vẽ **mobile 375 px** và **desktop 1280 px**, dùng token / component đã có ở file Figma của dự án (Trang chủ, Chi tiết cụm sân):
1. **Mặc định có dữ liệu** – từ ô Trống: sân "Sân 1 · Pickleball", hôm nay, `18:00`, 60 phút; thẻ giá 1 dòng; thanh xác nhận dính đáy (mobile).
2. **Đơn qua 2 khung giá** – `16:00`, 120 phút, chi tiết 2 dòng, Tổng 500.000 ₫.
3. **Ô giờ** – đủ 7 trạng thái (Trống, Đã chọn, Trong khoảng đã chọn `[UI-1]`, Đã đặt, Đã qua, Nghỉ, Không đủ 1 giờ) + chú giải; thời lượng có lựa chọn bị khoá.
4. **Đang tải** (skeleton) và **lỗi tải** (Thử lại); **không tìm thấy sân**; **ngày hết giờ trống**.
5. **Đang gửi** – nút "Đang đặt sân…" khoá.
6. **Thành công** – khối kết quả + 2 nút.
7. **Lỗi chính** – `BOOKING_CONFLICT` (khối đỏ, ô vừa chọn chuyển "Đã đặt"), `PRICE_CHANGED` (tổng cũ gạch, tổng mới, nút "Xác nhận với giá mới"), `SERVER_BUSY` (Thử lại), `BOOKING_LIMIT_REACHED`.
Yêu cầu: vùng chạm ≥ 44 px, tương phản AA, mọi lựa chọn dùng được bằng bàn phím.

### 4.7 Tổ chức code `web/src/features/booking/`

`types.ts`, `api.ts`, `schema.ts`, `search-params.ts`, `options.ts`, `errors.ts`, `price-state.ts` (`derivePriceState`, hàm thuần), `use-booking-selection.ts` (lựa chọn + chuẩn hoá theo lưới + URL; `deriveSelection` thuần), `use-booking-quote.ts` (báo giá + làm tươi theo lỗi báo giá), `use-booking-submit.ts` (gửi đơn; `ERROR_ACTIONS`: mã lỗi → hành động), `components/` (mục 4.5; `booking-page.tsx` chỉ ghép giao diện), test: `options.test.ts`, `search-params.test.ts`, `errors.test.ts`, `price-state.test.ts`, `use-booking-selection.test.ts`, `booking.parity.test.ts`, test component `confirm-bar` (bấm 2 lần chỉ gọi 1 lần; kiểm tra cuối thất bại thì lần bấm sau vẫn gửi được). `app/booking/new/page.tsx` thay `ComingSoon`.

### 4.8 Chỗ web khác design (ghi lại sau review, 2026-11-13)

| Design ghi | Code làm | Lý do |
| --- | --- | --- |
| 4.1: đồng bộ URL bằng `router.replace` | `window.history.replaceState` (trong `useBookingSelection`) | `/booking/new` là trang `force-dynamic`; `router.replace` bắt server render lại, gọi lại `requireArea` → `/api/auth/me` mỗi lần bấm ô giờ. `replaceState` vẫn không thêm lịch sử, tải lại / đăng nhập lại giữ lựa chọn; Next 16 đồng bộ `useSearchParams` với `replaceState` |
| 1, 4.3: form dùng React Hook Form + Zod | Không dùng RHF; state lựa chọn trong `useBookingSelection`, `bookingFormSchema` (Zod) làm lớp kiểm tra cuối trước khi gửi | Form không có ô nhập chữ: mọi lựa chọn là radiogroup bị lưới giờ ràng buộc và phải chuẩn hoá theo dữ liệu máy chủ (giờ bị đặt → bỏ, thời lượng hạ mức). RHF thêm một nguồn state thứ hai phải đồng bộ với lưới mà không có lợi ích (không có lỗi từng ô để hiện). Quy tắc "form dùng RHF + Zod" vẫn áp dụng cho form có ô nhập (login, register, admin) |
| 4.5: thanh xác nhận mobile "dính đáy" (Figma vẽ như `fixed`) | `sticky bottom-0` | Cuộn tới cuối trang thì thanh nằm đúng chỗ, không che nội dung cuối / footer, không cần tính `padding-bottom` bù |
| Bảng 2.3: `COURT_UNAVAILABLE` → tải lại ngữ cảnh | Chỉ tải lại lưới | Ngữ cảnh (`booking-context`) chỉ đổi khi cụm / sân bị xoá hẳn; sân tạm ngừng biến mất khỏi lưới, `deriveSelection` ẩn sân đó và bỏ chọn. `NOT_FOUND` vẫn tải lại ngữ cảnh |
| Bảng 2.3: `NO_PRICE_RULE` không có hành động | Tải lại báo giá | Báo giá mới trả lại `NO_PRICE_RULE` → thẻ Chi phí hiện câu lỗi nghiệp vụ, nút Xác nhận khoá (không gửi lại vô ích) |
| 4.5: khối thành công hiện ngày `dd/MM/yyyy` | "Thứ Sáu 13/11/2026" (`formatWeekdayDate(vnDateOf(startAt))`) | Cùng dạng với thẻ Chi phí và tiêu đề bước "Giờ bắt đầu" `[Q-QA-01]`; khách thấy cùng một cách viết ngày trước và sau khi đặt |
| (mới) | Kiểm tra cuối ở trình duyệt thất bại (tab mở qua nửa đêm, ngày đã ra ngoài 14 ngày) → xử lý như `OUT_OF_BOOKING_WINDOW` (về hôm nay + thông báo), không gửi request; `useSubmitGuard` mở cổng lại ngay (`onSubmit` trả `false`) | Trước đây cổng chỉ mở khi `isPending` về `false`; không có request thì nút khoá vĩnh viễn |
| (mới) | `details` của `PRICE_CHANGED` / `ALREADY_BOOKED` kiểm bằng schema Zod (`errors.ts`) | Dữ liệu từ mạng, không ép kiểu `as`; sai dạng → coi như không có `details` |

## 5. Rủi ro và cách xử lý

| Rủi ro | Cách xử lý |
| --- | --- |
| Đặt trùng khi 2 khách gửi cùng lúc | Transaction + `FOR UPDATE` sân là câu đầu (ADR-0001); test `Promise.all` lặp ≥ 10 vòng |
| Giới hạn 10 đơn bị lọt khi khách đặt song song 2 sân | Khoá dòng `users` sau khoá sân, trước câu đọc thường đầu tiên (2.3, ADR-0007); test song song |
| Deadlock do thêm khoá `users` | Thứ tự khoá cố định courts → venues/sports → users; không đường nào khoá ngược; `withDeadlockRetry` chỉ là lưới an toàn, test kỳ vọng 0 lần thử lại |
| Bấm 2 lần / trình duyệt gửi lại tạo 2 đơn | Không thể (bước 8 chặn); request thứ 2 nhận `ALREADY_BOOKED` kèm đơn → giao diện hiện như thành công; nút khoá bằng `useRef` |
| Giá đổi giữa xem và xác nhận | `expectedPrice` so trong transaction sau khoá → `PRICE_CHANGED`, không tạo đơn |
| Múi giờ: máy khách lệch, qua nửa đêm, `24:00` | Web gửi ISO dựng từ `+07:00` cố định; máy chủ tính ngày / phút theo VN (`toVietnamParts`), kiểm cửa sổ 14 ngày theo `vietnamDateString(now)`; đơn qua nửa đêm bị `OUTSIDE_OPENING_HOURS` |
| Đồng hồ máy khách lệch làm "hôm nay" khác máy chủ | `PAST_TIME` / `OUT_OF_BOOKING_WINDOW` → web tải lại lưới, về hôm nay; lưới (`now` của API) là nguồn chính cho ô "Đã qua" |
| Tiền lệch giữa chi tiết và tổng | Chi tiết và tổng cùng một vòng quét; giá bội 1.000, phút bội 30 → không làm tròn từng dòng; test `Σ amount = total` |
| Giữ khoá sân lâu làm đơn khác chờ | Transaction chỉ 5–6 câu ngắn; timeout chờ khoá 5 s → 503 |
| Spam đặt / huỷ chiếm sân | 20 request / 15 phút / tài khoản + 10 đơn sắp tới |
| Lộ thông tin người đặt khác | `BOOKING_CONFLICT` không kèm dữ liệu; `ALREADY_BOOKED` chỉ trả đơn của chính người gọi; quote / context chỉ dữ liệu công khai |

## 6. Danh sách task

### Backend
- [x] BE-1 Migration `booking_user_start_index` (`@@index([userId, startAt])` thay `@@index([userId])`, kiểm thứ tự SQL), `npx prisma generate`
- [x] BE-2 `pricing.calc.ts`: `priceBreakdown` + unit test (ca TC-080..086, `Σ amount = calcPriceFromRules`); `pricing.service.ts`: `quoteBookingPriceDetail`
- [x] BE-3 `booking.schema.ts` (2.1: ISO có múi giờ; `positiveIntId` – số nguyên dương hoặc chuỗi `^\d+$`, **không** `z.coerce` – dùng cho POST, quote, booking-context; mốc 30 phút cả `startAt` và `endAt`; `expectedPrice` `^(0|[1-9]\d{0,11})$`; hằng số) + `booking.schema.test.ts` (TC-005, TC-006: `true`, `[5]`, `"0x10"`, `"1e1"`, `" 5 "` → 400, `"5"` → nhận; TC-007: `"0300000"` → 400; 59 / 75 / 241 phút → 400)
- [x] BE-4 `booking.rules.ts`: `assertBookingWindow`, `assertWithinOpeningHours` + unit test (biên 60 / 240, `now`, ngày 0 / 13 / 14 theo giờ VN quanh nửa đêm, `24:00`, qua nửa đêm, mở `05:30`)
- [x] BE-5 `createRateLimiter` thêm `keyGenerator`; `booking.rateLimit.ts` (20 / 15 phút / `user:<id>`, test 1000) + test 429 bằng limiter limit nhỏ (khoá theo tài khoản: 2 tài khoản cùng IP không chặn nhau)
- [x] BE-6 `createBooking` theo bảng 2.3: câu khoá sân thêm giờ mở cửa; câu khoá `users`; `ALREADY_BOOKED` (details.booking); `BOOKING_LIMIT_REACHED`; `PRICE_CHANGED` (so `Decimal.equals`, message "Giá sân vừa thay đổi, vui lòng xác nhận lại"); `status: CONFIRMED`; response có `court`, `venue`; message `BOOKING_CONFLICT` mới; `withDeadlockRetry`; ghi chú code về snapshot + thứ tự khoá
- [x] BE-7 Test tích hợp đơn lẻ: mỗi mã lỗi 401 / 403 / 400 / 422×7 / 409×3 / 404, **thứ tự kiểm tra** (ví dụ sân ngừng + ngoài giờ → `COURT_UNAVAILABLE`; ngoài giờ + trùng → `OUTSIDE_OPENING_HOURS`; trùng + đủ 10 đơn → `BOOKING_CONFLICT`; đủ 10 đơn + thiếu giá → `BOOKING_LIMIT_REACHED`), đơn `CANCELLED` không trùng, liền kề được, `23:00–24:00` ở cụm mở `24:00`, trường lạ (`totalPrice`, `status`, `userId`) bị bỏ, đơn hết hạn / đã bắt đầu không tính vào giới hạn
- [x] BE-8 Test đồng thời (≥ 10 vòng mỗi ca, kiểm DB sau mỗi vòng, `getDeadlockRetryCount() === 0`): (a) 2 khách cùng sân cùng giờ → `[201, 409 BOOKING_CONFLICT]`, đúng 1 đơn; (b) chồng một phần `18:00–19:30` / `19:00–20:00` → đúng 1 thành công; (c) liền kề → 2 × 201; (d) 2 sân khác nhau cùng giờ → 2 × 201; (e) cùng khách bấm 2 lần cùng khung → `[201, 409 ALREADY_BOOKED]`, `details.booking.id` = id đơn đã tạo; (f) khách đang có 9 đơn đặt song song 2 sân → `[201, 422 BOOKING_LIMIT_REACHED]`, đúng 10 đơn; (g) đặt kèm `expectedPrice` song song với `PUT` bảng giá → 201 với giá = expected **hoặc** 409 `PRICE_CHANGED`, không bao giờ 201 với giá khác; (h) giữ nguyên TC-170..176 (ngừng sân / cụm / môn, đổi môn) với status mới
- [x] BE-9 `GET /api/bookings/quote` (route, controller, service) + test (200 chi tiết 2 khung, các lỗi, không cần cookie, `no-store`)
- [x] BE-10 `publicCourtRouter` + `getBookingContext` + mount `/api/courts` + test (200, 404 cho sân / cụm / môn ngừng, thứ tự sân, không trả `isActive`, `no-store`)
- [x] BE-10b **Sửa kỳ vọng test cũ của `pricing` trong cùng PR** `[Q-QA-11]`: `pricing` TC-086 (23:00–01:00 → nay `422 OUTSIDE_OPENING_HOURS` thay vì `NO_PRICE_RULE`) và TC-089 (05:00–06:00 ở cụm mở 06:00 → nay `422 OUTSIDE_OPENING_HOURS` thay vì `201`); ghi chú trong test "đổi theo booking BR-04"; thêm một dòng ghi nhận vào `docs/features/pricing/test-cases.md`
- [x] BE-11 Seed: cụm "Đêm Xanh" `06:00 – 24:00` `[TL-7]`; cập nhật `docs/api/README.md` nếu có tài khoản / dữ liệu mới (README đã đúng: sân thiếu giá là "Sân cầu lông 2" của Bình Minh)
- [x] BE-12 Postman: thêm quote, booking-context, các ca lỗi POST (`expectedPrice`, `ALREADY_BOOKED`)

### Frontend
- [x] FE-1 `features/booking/types.ts`, `errors.ts` (bảng 2.3; `NOT_FOUND` và `COURT_NOT_FOUND` cùng câu; `isRetryableError`) + test; `lib/format.ts`: `formatWeekdayDate` (chữ đầy đủ), `formatTimeRange` / `formatRangeFrom` ("23:00 – 24:00") + test chạy với `TZ=America/New_York` (TC-126)
- [x] FE-2 `search-params.ts` (lọc mềm 4.1) + `options.ts` (4.2: lý do `TOO_SHORT` theo Q-QA-07, `slotView` có `in-range`) + `schema.ts` + test, `booking.parity.test.ts`
- [x] FE-3 `api.ts`: `useBookingContext`, `useQuote`, `useCreateBooking` (invalidate lưới)
- [x] FE-4 `app/booking/new/page.tsx`: `requireArea`, đọc `searchParams`, truyền `CurrentUser`; khung `booking-page.tsx` 4 trạng thái + skeleton + "Không tìm thấy sân"
- [x] FE-5 `venue-summary` (link "‹ Về <tên cụm>"), `court-picker`, `DateStrip`, `start-time-picker` (7 trạng thái: Đã chọn emerald-700, Trong khoảng đã chọn, "< 1 giờ"; tách `SlotBadge` dùng chung với `SlotCell` của browse nếu gọn), `duration-picker` – đồng bộ URL bằng `router.replace` – theo Figma
- [x] FE-6 `price-summary` (lỗi báo giá 2 nhóm: chỉ mạng / 500 / 429 có "Thử lại"), `customer-info`, `confirm-bar` (chống bấm 2 lần bằng `useRef`, `expectedPrice`; chữ nút theo trạng thái: "Xác nhận đặt sân" / "Đang đặt sân…" / "Xác nhận với giá mới" / "Thử lại") + test component
- [x] FE-7 `booking-alert` (mọi mã lỗi; mobile trong vùng dính đáy trên thanh xác nhận, desktop trên nút trong thẻ phải; `PRICE_CHANGED` tổng cũ gạch; `SERVER_BUSY` nút chính "Thử lại"; `BOOKING_LIMIT_REACHED` khoá nút + link "Xem đơn của tôi →"; 401 → `/login?next=`), `booking-success` (cả `ALREADY_BOOKED`, focus, giờ "23:00 – 24:00") – theo Figma
- [x] FE-8 Kiểm tra 375 px, vùng chạm 44 px, bàn phím, `robots.ts` chặn `/booking`; `npm run lint`, `npm run build`

## 7. Quyết định kiến trúc

- [ADR-0007 – Đặt sân: khoá dòng khách cho giới hạn đơn, kiểm giá kỳ vọng, chống bấm 2 lần không cần idempotency key](../../adr/0007-dat-san-khoa-khach-gia-ky-vong-bam-hai-lan.md) (Đề xuất – duyệt cùng thiết kế này)
- Dùng lại: [ADR-0001](../../adr/0001-chong-dat-trung-bang-khoa-dong.md), [ADR-0003](../../adr/0003-ngung-hoat-dong-thay-vi-xoa.md), [ADR-0004](../../adr/0004-gio-trong-ngay-hhmm-va-2400.md), [ADR-0005](../../adr/0005-bang-gia-khoa-dong-san-va-tinh-gia-theo-phut.md) (thứ tự khoá được mở rộng thêm `users` ở cuối), [ADR-0006](../../adr/0006-trang-cong-khai-isr-va-du-lieu-tuoi.md) (lưới luôn tươi phía trình duyệt).

## 8. Câu hỏi mở của Tech Lead

Mỗi câu kèm đề xuất; không có ý kiến khác thì làm theo đề xuất. Q1–Q15 của requirements: thiết kế đã theo đề xuất mặc định.

- [x] **TL-1 – `expectedPrice` tuỳ chọn hay bắt buộc?** Đề xuất **tuỳ chọn** ở API (Postman, test cũ, bước 7 không vỡ), web luôn gửi. Bắt buộc thì chặt hơn nhưng phải sửa toàn bộ test đặt sân hiện có.
- [x] **TL-2 – `ALREADY_BOOKED` chỉ khi trùng *đúng* khung** (cùng sân, cùng `startAt`, `endAt`). Khách tự chồng một phần lên đơn của mình (ví dụ đã có `18:00–19:00`, đặt `18:30–19:30`) → `BOOKING_CONFLICT` "đã có người đặt". Đề xuất chấp nhận; nếu muốn câu riêng ("Bạn đã có đơn chồng giờ này") thì thêm mã `OWN_BOOKING_OVERLAP` – rẻ, nhưng thêm một nhánh test.
- [x] **TL-3 – Định nghĩa "đơn sắp tới" cho giới hạn 10:** `status ∈ {PENDING, CONFIRMED, CHECKED_IN}` và `startAt > now`. **Ảnh hưởng bước 7:** một chuỗi định kỳ 8 tuần đã là 8 đơn → gần chạm trần. Đề xuất bước 7 quyết định riêng (ví dụ chuỗi định kỳ tính 1, hoặc trần riêng); bước này chỉ áp cho đơn một lần nhưng đếm mọi đơn. **Đổi ở bước 7 (recurring-booking, ADR-0010):** giới hạn 10 chỉ đếm đơn một lần (`recurring_id IS NULL`); chuỗi định kỳ có trần riêng 3 chuỗi đang hoạt động. TC-032 viết lại theo đó.
- [x] **TL-4 – Khoá dòng `users` để giới hạn chính xác** (ADR-0007) thay vì chấp nhận "giới hạn mềm" (đôi khi lọt 11 đơn khi bấm song song 2 sân). Đề xuất khoá: thêm 1 câu theo khoá chính, giải thích được, có test.
- [x] **TL-5 – Báo giá và ngữ cảnh đặt sân là route công khai** (không cần đăng nhập): chỉ chứa dữ liệu đã công khai trên trang cụm, không phải xử lý 401 khi khách đang chọn. Đề xuất đồng ý.
- [x] **TL-6 – Index `(user_id, start_at)` thêm ngay ở bước này** (cần cho bước 6) thay vì để bước 6. Đề xuất đồng ý (một migration nhỏ).
- [x] **TL-7 – Seed cụm mới "Đêm Xanh" mở `06:00 – 24:00`** thay vì đổi giờ cụm cũ (cụm `24:00` hiện có "Hoàng Hôn" đang ngừng hoạt động). Đề xuất đồng ý.
- [x] **TL-8 – Rate limit đặt sân đếm cả request thất bại** (20 / 15 phút / tài khoản). Đề xuất đồng ý: khách bình thường không chạm; người cố dò giờ trống bằng API bị chặn.
- [x] **TL-9 – Không đổi `@default(PENDING)`**, service ghi `CONFIRMED`. Đề xuất đồng ý.
- [x] **TL-10 – Màn thành công không giữ khi tải lại trang** (chưa có `GET /api/bookings/:id` tới bước 6). Đề xuất chấp nhận; bước 6 có thể thêm `?booked=<id>`.
- [x] **TL-11 – Bọc đặt sân trong `withDeadlockRetry`** (ADR-0005 để bước này quyết). Đề xuất có, như lưới an toàn; test kỳ vọng 0 lần thử lại.
- [x] **TL-12 – Siết `startAt` / `endAt` thành ISO 8601 có múi giờ** (`z.iso.datetime({ offset: true })`) thay vì `z.coerce.date` (đang nhận cả `1731400000000`, `"2026"`). Đề xuất đồng ý; test hiện có gửi `toISOString()` nên không vỡ.
- [x] **TL-13 – Sai sót trong requirements (không tự sửa):** AC-02.4 và ví dụ trong requirements ghi "Thứ 3 12/11/2026" nhưng 12/11/2026 là **Thứ Năm**. Đề xuất QA dùng thứ đúng của ngày test (giá chọn theo thứ thật).

## 9. Thay đổi sau câu hỏi QA và Figma (2026-11-12)

Chủ dự án chốt Q-QA-01..11 theo đề xuất QA và duyệt Figma với UI-1..3. Tóm tắt chỗ đã sửa trong tài liệu này:

| Mã | Quyết định | Mục |
| --- | --- | --- |
| Q-QA-01 | Thứ viết đầy đủ "Thứ Năm 12/11/2026", "Chủ nhật" | 4.2 |
| Q-QA-02 | Đơn kết thúc nửa đêm hiện "23:00 – 24:00", ngày là ngày bắt đầu | 4.2, 4.5 |
| Q-QA-03 | Mốc 30 phút kiểm cả `startAt`, `endAt` → 59 / 75 / 241 phút là 400; `INVALID_DURATION` chỉ cho bội 30 ngoài 60–240 | 2.1, 2.3 |
| Q-QA-04 | `courtId` chỉ số nguyên dương / chuỗi `^\d+$`, không `z.coerce` (POST, quote, booking-context) | 2.1, 2.5 |
| Q-QA-05 | `expectedPrice` `^(0\|[1-9]\d{0,11})$`, so bằng `Decimal.equals` | 2.1, 2.3 |
| Q-QA-06 | Báo giá phân biệt `NOT_FOUND` / `COURT_UNAVAILABLE` được chấp nhận; web ánh xạ `NOT_FOUND` và `COURT_NOT_FOUND` về một câu | 2.3, 2.4, 2.5 |
| Q-QA-07 | Ô Trống không đủ 60 phút liền nhau → `TOO_SHORT`; ô tự không Trống → lý do của chính ô | 4.2 |
| Q-QA-08 | Lỗi nghiệp vụ của báo giá không có "Thử lại" | 4.5 |
| Q-QA-09 | Sân thiếu giá là "Sân cầu lông 2" của Bình Minh (theo `seed.ts`) | 3 |
| Q-QA-10 | `message` của `PRICE_CHANGED`: "Giá sân vừa thay đổi, vui lòng xác nhận lại" | 2.3 |
| Q-QA-11 | BE sửa kỳ vọng `pricing` TC-086 / TC-089 trong cùng PR | 6 (BE-10b) |
| UI-1 | Tô cả khoảng giờ đã chọn: thêm trạng thái ô `in-range` | 4.2, 4.5 |
| UI-2 | Mobile: khối lỗi trong vùng dính đáy, ngay trên nút | 4.5 |
| UI-3 | Ô "Đã chọn" nền emerald-700 | 4.5 |
| Figma | Link "‹ Về <cụm>"; ô "< 1 giờ"; `SERVER_BUSY` nút chính đổi thành "Thử lại"; `BOOKING_LIMIT_REACHED` khoá nút + link "Xem đơn của tôi →" | 2.3, 4.5 |

Không đổi API (đường dẫn, response), database hay ADR-0007 về bản chất; chỉ siết validate và chốt câu chữ / giao diện.
