# Thiết kế: Lưới giờ trống real-time

- **Slug:** `realtime-slots` · **Trạng thái:** Đã duyệt (2026-12-04) cùng [requirements.md](requirements.md); Q1–Q6, TQ-1..TQ-5 chốt theo đề xuất
- **Liên quan:** [ADR-0017](../../adr/0017-real-time-sse-cung-ten-mien-va-hub-trong-tien-trinh.md) (mục "Cập nhật 2026-12-04 (chấp nhận)"), ADR-0001, 0006, 0007; design `live-chat`, `venue-browse`, `booking`, `recurring-booking`
- **Figma:** không. Hai màn hình này thuộc 5 màn hình chính đã vẽ nhưng bố cục không đổi (roadmap bước 18: không cần Figma).

## 1. Tóm tắt giải pháp

Mở một luồng SSE **công khai theo cụm**, chỉ báo "ngày D của cụm này đã đổi" hoặc "cấu hình cụm đã đổi". Tab nghe được thì tải lại ngầm API lưới hiện có. Luồng công khai nằm ở **một hub riêng** (`publicHub`), không chung bộ đếm với hub chat. Sự kiện phát bằng `publishSlots()` sau commit, cùng quy tắc với `notify()` / `publishChat()`. Database không đổi.

**Phần phụ thuộc câu hỏi của BA** (Q1–Q6 đã chốt 2026-12-04 theo đề xuất; cột "Nếu chọn khác" chỉ để tham khảo):

| Câu                              | Phần thiết kế chịu ảnh hưởng     | Nếu chọn khác                                                                                     |
| -------------------------------- | -------------------------------- | ------------------------------------------------------------------------------------------------- |
| Q1 trần 500 / 10                 | 2.2, hằng số `publicHub`         | Đổi hằng số. Gộp luồng với chat: **không khuyến nghị** (trộn kênh có phiên và không phiên)        |
| Q2 bỏ giờ thay vì rút thời lượng | 4.3                              | Giữ `fitDuration` khi lưới đổi, bỏ nhánh "mất một phần"                                           |
| Q3 phát khi đổi cấu hình         | điểm phát 8–16, `scope: "venue"` | Bỏ BE-5, sự kiện chỉ còn `dates`                                                                  |
| Q4 chỉ đổi dòng chữ              | 4.2                              | Thêm chấm trạng thái cạnh dòng chữ                                                                |
| Q5 chỉ đọc ô focus               | 4.4                              | Thêm một vùng live đọc gộp 60 giây                                                                |
| Q6 báo "đã đổi" rồi tải lại      | 2.1, mục 3                       | Gửi khung giờ: ít request, nhưng lộ nhiều hơn và tính trạng thái ô hai nơi. **Không khuyến nghị** |

## 2. API và hub

| Method | Đường dẫn                               | Quyền                           | Mô tả                 | Story     |
| ------ | --------------------------------------- | ------------------------------- | --------------------- | --------- |
| GET    | `/api/venues/:slug/availability/stream` | Công khai, **không đọc cookie** | Luồng SSE của một cụm | US-01..04 |

API lưới `GET /api/venues/:slug/availability?date=` **không đổi** request / response, vẫn `no-store`; chỉ đổi bộ đếm rate limit (2.3).

### 2.1 `GET /api/venues/:slug/availability/stream`

- **Zod:** `validate(slugParamSchema, "params")` dùng lại. Query duy nhất là `tab` tuỳ chọn (cập nhật 2026-12-04, mục 8): UUID v4 chữ thường, đọc bằng `streamTabSchema.safeParse`, **không** qua `validate()` (ngoại lệ có chủ ý: sai thì bỏ qua, không 400); sai / thiếu / lặp thì bỏ qua như không có. Không body, không `Last-Event-ID` (không gửi bù). `HEAD` → 405, vì Express cho GET nhận HEAD và sẽ mở luồng.
- **200:** `text/event-stream`, `STREAM_HEADERS` như chat. Trình tự: `retry: 2000` → `ready` → comment `: open` sau **250 ms** (bắt buộc, đo production: Vercel giữ phần mở đầu tới lần ghi tách rời) → `: ping` mỗi 20 giây → `rotate` và đóng sau 90 ± 10 giây (rewrite Vercel tối đa 120 giây).
- **Sự kiện** (toàn bộ, không trường nào khác):

| `event`  | `data`                                          | Khi nào                                                                                        |
| -------- | ----------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `ready`  | `{}`                                            | Đã đăng ký xong trong hub; web làm mới ngầm một lần                                            |
| `slots`  | `{ "scope": "dates", "dates": ["2026-12-12"] }` | Đơn đổi. `dates` tăng dần, không trùng, chỉ trong `[hôm nay, +13]` giờ VN; rỗng thì không phát |
| `slots`  | `{ "scope": "venue" }`                          | Cấu hình của cụm đổi                                                                           |
| `rotate` | `{}`                                            | Xoay / API tắt                                                                                 |

- **Lỗi** (JSON trước khi mở luồng, `no-store`):

| HTTP | `error.code`                     | Khi nào                           | Web                                   |
| ---- | -------------------------------- | --------------------------------- | ------------------------------------- |
| 400  | `BAD_REQUEST`                    | slug sai                          | quay về 60 giây                       |
| 404  | `VENUE_NOT_FOUND` (như API lưới) | không có / ngừng                  | quay về 60 giây, lưới tự hiện lỗi 404 |
| 429  | `TOO_MANY_REQUESTS`              | vượt `slotsStreamLimiter`         | quay về 60 giây                       |
| 503  | `SERVER_BUSY`                    | đủ 500, đủ 10 / IP, hoặc đang tắt | quay về 60 giây                       |

- **Thứ tự xử lý:** limiter → Zod → `canAdmit` (từ chối rẻ, trước DB) → **1** câu `SELECT id FROM venues WHERE slug AND is_active` → nếu `res.destroyed` thì thôi → `canAdmit` lần hai và `add` **không có `await` ở giữa** (không vượt trần khi nhiều request song song) → gắn `res.on("close")` → `ready`. Kênh khoá theo **id cụm** (slug có thể bị sửa).
- Controller trong `modules/browse/slots.stream.ts`; route trong `browse.routes.ts`.

### 2.2 Hub công khai – không làm yếu chat

- Tách phần chung của `hub.ts` sang `lib/realtime/sse.ts`: `SseSink`, `formatEvent`, `rotateDelayMs`, ghi có kiểm buffer 64 KB, heartbeat / xoay, và `openSse(res)` (header, `setNoDelay`, `retry`, cờ 250 ms). `hub.ts` giữ nguyên API và **re-export**; `hub.test.ts`, `chat.stream.int.test.ts` phải pass **không sửa**.
- `lib/realtime/public-hub.ts`: `PublicHub` với `Map<venueId, Set<client>>` và `Map<ipKey, number>`. Hàm: `canAdmit(ipKey)`, `add(sink, {topic, ipKey})`, `remove`, `broadcast(topic, frame)` (dựng khung một lần, không DB), `topicSize(topic)`, `size()`, `shutdown()`, `configure()` cho test. Client **không có `userId`, vai trò, phiên**: không thể lọt vào `hub.send()` của chat, và `broadcast` không thấy client chat.
- **Trần:** 500 / tiến trình, **10 / IP** (`clientKey`: tin `x-client-ip` chỉ khi đúng khoá nội bộ; gọi thẳng Railway thì theo `req.ip`; IPv6 gom /56). Không đá luồng cũ (nhiều người chung Wi-Fi sẽ đá nhau liên tục), chỉ 503.
- Chat giữ nguyên 1000 / 20 / 80 % vì nằm ở đối tượng khác. Kẻ ẩn danh mở đủ 500 luồng (cần ≥ 50 IP) chỉ làm **lưới** của người khác quay về 60 giây; chat, đặt sân không bị ảnh hưởng.
- `server.ts`: gọi `publicHub.shutdown()` cạnh `hub.shutdown()`, trước `server.close()`.

### 2.3 Rate limit (số liệu ở mục 3)

Nhánh mới trong hàm chọn limiter ở `/api` (bọc thêm `withSlotsIpLimit` bên ngoài `withSessionIpLimit`), so **đúng GET và đúng đường dẫn**, không phân biệt hoa thường như Express, chấp nhận `/` cuối:

| Đường dẫn                            | Bộ đếm mới                                                   | Mức            |
| ------------------------------------ | ------------------------------------------------------------ | -------------- |
| `GET /api/venues/:slug/availability` | `slotsGridLimiter` theo IP, **không** tính vào mức chung 300 | 1500 / 15 phút |
| `GET …/availability/stream`          | `slotsStreamLimiter` theo IP, **không** tính vào mức chung   | 60 / phút      |

Đường dẫn khác giữ mức chung. `NODE_ENV=test` nới như các limiter khác. Lý do: nếu chung 300, xem lưới làm cạn lượt và **chặn cả `POST /api/bookings`** của người cùng IP.

### 2.4 Phát sự kiện: `modules/browse/slots.events.ts`

```ts
type SlotsChange =
  | { kind: "bookings"; bookingIds: number[] }
  | { kind: "series"; recurringId: number }
  | { kind: "courts"; courtIds: number[] }
  | { kind: "venue"; venueId: number }
  | { kind: "sport"; sportId: number };
export const publishSlots: (change: SlotsChange) => void; // đồng bộ, không await, không ném
```

- `publicHub.size() === 0` → trả ngay, **0 truy vấn**. Ngược lại chạy nền (`setImmediate`, mọi promise có `.catch` → `logger.warn` chỉ tên lỗi).
- Tối đa **1 câu đọc / lần phát** để suy ra `venueId` + ngày (VN), không theo số người nghe; nhóm theo cụm rồi `broadcast`. `sport` đọc danh sách cụm có sân môn đó, gồm cả sân đang ngừng (phát dư vô hại).
- Với huỷ hàng loạt, `candidateIds` có thể dư vài đơn không đổi: phát dư vô hại.
- Không log IP, slug kèm người xem.

**Điểm phát** (tất cả SAU commit, NGOÀI `$transaction` và `withDeadlockRetry`, cạnh `notify()` nếu có):

| #   | File (`api/src/modules/`) · hàm                                                             | Phát                    |
| --- | ------------------------------------------------------------------------------------------- | ----------------------- |
| 1   | `bookings/booking.service.ts` · `createBooking`                                             | `bookings [view.id]`    |
| 2   | `recurring/recurring.service.ts` · `createRecurring`                                        | `series`                |
| 3   | `bookings/booking.cancel.service.ts` · `cancelBooking` (cả buổi của chuỗi)                  | `bookings`              |
| 4   | như trên · `cancelBookingAsAdmin`                                                           | `bookings`              |
| 5   | `recurring/recurring.cancel.service.ts` · `cancelRecurring`                                 | `bookings candidateIds` |
| 6   | như trên · `cancelRecurringAsAdmin`                                                         | `bookings candidateIds` |
| 7   | `people/people.customer.service.ts` · `setCustomerStatus`, trong nhánh `cancelledCount > 0` | `bookings candidateIds` |
| 8   | `pricing/pricing.service.ts` · `saveDay`                                                    | `courts [courtId]`      |
| 9   | như trên · `copyDays`                                                                       | `courts [courtId]`      |
| 10  | như trên · `copyToCourts`                                                                   | `courts` mọi sân đích   |
| 11  | `venues/venue.service.ts` · `updateVenue`                                                   | `venue`                 |
| 12  | như trên · `setVenueStatus`                                                                 | `venue`                 |
| 13  | `courts/court.service.ts` · `createCourt`                                                   | `venue`                 |
| 14  | như trên · `updateCourt`                                                                    | `courts`                |
| 15  | như trên · `setCourtStatus`                                                                 | `courts`                |
| 16  | `sports/sport.service.ts` · `setSportStatus`                                                | `sport`                 |

Không phát: `createVenue`, `createSport` (chưa có người xem), `updateSport` (tên môn lấy từ trang ISR, lưới chỉ có `sportId`), check-in, công việc, chat; `cancelUpcomingOfCustomerAsAdmin` chạy **trong** transaction nên không tự phát (điểm 7 phát thay). 8–16 thuộc Q3.

**Chống quên phát:**

1. Test quét mã `slots.coverage.test.ts`: dùng TypeScript AST tìm mọi lệnh ghi Prisma (`create*/update*/upsert/delete*`) trên `booking`, `recurringBooking`, `court`, `venue`, `sport`, `priceRule` và SQL thô `INSERT/UPDATE/DELETE` các bảng đó trong `api/src` (trừ `generated`, test). Mỗi lệnh phải nằm trong bảng khai báo `{ file, hàm, điểm phát hoặc lý do miễn }`; thêm lệnh mới mà không khai báo → đỏ. Test cũng kiểm hàm điểm phát có gọi `publishSlots` và lời gọi không nằm trong callback `$transaction`.
2. Test int mỗi điểm phát: luồng thật nhận đúng sự kiện; nhánh lỗi / rollback không phát.

Không dùng Prisma `$extends` để tự phát: nó chạy cả trong transaction chưa commit.

```mermaid
sequenceDiagram
    participant B as Trình duyệt B
    participant API
    participant DB as MySQL
    participant A as Tab A
    A->>API: GET stream, đăng ký publicHub (IP, cụm)
    API-->>A: ready, 250 ms sau là open
    A->>API: GET availability (làm mới ngầm)
    B->>API: POST /api/bookings
    API->>DB: BEGIN, FOR UPDATE courts, kiểm trùng
    alt Trùng / lỗi
        API->>DB: ROLLBACK
        API-->>B: 409, không phát
    else Trống
        API->>DB: INSERT, COMMIT
        API-->>B: 201
        Note over API: publishSlots nền, lỗi chỉ log
        API->>DB: 1 câu đọc cụm + ngày
        API-->>A: slots, dates 12/12
        Note over A: đúng ngày đang xem, chờ 0-1 giây, gộp 10 giây
        A->>API: GET availability 12/12
        API-->>A: lưới mới
    end
```

### 2.5 Dò quét, DoS, lộ nhịp đặt

| Rủi ro                   | Đánh giá và xử lý                                                                                                                                                                                                                                                                                                             |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dò slug                  | Slug đã công khai ở sitemap; 404 tính vào 60 / phút / IP. Không lộ thêm                                                                                                                                                                                                                                                       |
| Giữ luồng hàng loạt      | Trần IP, trần tổng riêng, xoay 90 giây, ngắt client chậm > 64 KB; sập kênh này không kéo chat                                                                                                                                                                                                                                 |
| Dồn request lưới từ 1 IP | ≤ 1500 / 15 phút = 1,7 req/giây × 2 câu đọc có index. Tăng 5 lần so với trước nhưng có trần                                                                                                                                                                                                                                   |
| Lộ nhịp đặt của cụm      | Người nghe biết **thời điểm** có thay đổi và ngày liên quan, không biết ai / sân / giờ / đặt hay huỷ. Poll API lưới (vốn công khai) cho biết chi tiết hơn; SSE chỉ tăng độ chính xác thời gian. Đối chiếu hai lần tải lưới vẫn suy ra được sân và giờ như trước nay. **Chấp nhận**, không thêm bộ đếm / số thứ tự vào sự kiện |
| Lộ lịch dài hạn          | Lọc 14 ngày ở máy chủ, dãy rỗng không phát                                                                                                                                                                                                                                                                                    |
| XSS / dữ liệu lạ         | `data` chỉ gồm enum và chuỗi ngày; web kiểm kiểu, dữ liệu lạ → coi như `venue` đổi (tải lại, vẫn qua bộ gộp), không hiển thị                                                                                                                                                                                                  |

## 3. Chi phí

Ký hiệu: 1 lần tải lưới = 1 request + **2** câu đọc; mở luồng = 1 request + 1 câu đọc. 15 phút có 10 lần xoay.

| Trường hợp                                     | Request / 15 phút                   | Ghi chú                                                          |
| ---------------------------------------------- | ----------------------------------- | ---------------------------------------------------------------- |
| 1 tab, không ai đặt                            | 10 luồng + 10 lưới = **20**         |                                                                  |
| 1 tab, cụm bận (1 thay đổi đúng ngày / 5 phút) | **23**                              | thực tế                                                          |
| 1 tab, dồn dập tối đa (1 lần / 10 giây)        | 90 + 10 + 10 = **110**              | BA ước "≤ 100" là **thiếu** phần luồng + làm mới sau xoay        |
| 1 tab chế độ 60 giây                           | 15 lưới + 15 lần thử luồng = **30** |                                                                  |
| 10 tab chung IP, rảnh / dồn dập                | **200 / 1100**                      | mức chung 300: rảnh hết 67 %, dồn dập **vượt ở tab thứ 3** (330) |
| 10 tab SSE rảnh + 40 tab chế độ 60 giây        | lưới 700; luồng ≈ 47 / phút         | dưới 1500 và 60 / phút                                           |

→ **Dùng chung 300 là vượt**; vì vậy có bộ đếm riêng 2.3. 1500 đủ cho 10 tab dồn dập (1000 lưới) + 33 tab 60 giây. Trên mức đó nhận 429: giữ lưới cũ, nhịp 60 giây, API đặt sân vẫn dùng bộ đếm khác.

**Một đơn được đặt, N tab cùng cụm và cùng ngày** (trải đều 0–1 giây):

| N            | Request lưới | Câu đọc lưới | Câu đọc khi phát | Đỉnh                                                            |
| ------------ | ------------ | ------------ | ---------------- | --------------------------------------------------------------- |
| 20 (thực tế) | 20           | 40           | 1                | 40 câu/giây                                                     |
| 100          | 100          | 200          | 1                | 200 câu/giây                                                    |
| 500 (trần)   | 500          | 1000         | 1                | 1000 câu/giây, tối đa lặp mỗi 10 giây → trung bình 100 câu/giây |

Tab xem ngày khác: 0 request. Đổi cấu hình: mọi tab của cụm tải lại. API khởi động lại với 500 tab: nối lại trải trong 2–5 giây, 500 luồng + 500 lưới = 1500 câu đọc trong ~4 giây.

- Pool API 10 kết nối; câu đọc có index nên N ≤ 100 không đáng lo. N = 500 **chưa đo**; điểm nghẽn có thể là CPU dựng ô của một tiến trình Node. BE-7 đo. Nếu p95 > 1 giây: gộp **single-flight** theo `(venueId, date, phiên bản)`, phiên bản tăng trong `publishSlots` (không TTL, request sau commit không nhập vào lần đọc bắt đầu trước commit). Chưa làm vì BR-05 đòi đọc mới và quy mô thật ≤ 20 tab.
- **Cache hiện có không giúp:** lưới `no-store` cả API lẫn web; ISR 300 giây chỉ cho HTML. Vercel: mỗi request qua `proxy.ts` + rewrite, 1 tab mở liên tục = 80 request / giờ, 1.000.000 request / tháng ≈ 12.500 tab-giờ (hạn mức gói cần xem trên dashboard).
- Xoay luồng **không** dùng rate limit của chat / đặt sân.

## 4. Frontend

| Màn hình                   | Đường dẫn        | Server / Client                       | API                          | Ghi chú                             |
| -------------------------- | ---------------- | ------------------------------------- | ---------------------------- | ----------------------------------- |
| Chi tiết cụm (Figma đã có) | `/venues/[slug]` | Server ISR 300 giây, khối lưới Client | lưới, stream                 | HTML / metadata / JSON-LD không đổi |
| Đặt sân (Figma đã có)      | `/booking/new`   | Client                                | lưới, stream, quote, preview | noindex như cũ                      |

### 4.1 Tách event-stream

- `web/src/lib/realtime/sse-client.ts` (mới, **không import chat**): máy trạng thái EventSource dùng chung cho luồng công khai: đóng và tự mở lại (không để trình duyệt tự nối), backoff 2/4/8/16/30 giây, tab ẩn 60 giây, đếm nơi đăng ký, `pagehide` đóng / `pageshow` (persisted) mở lại để không chặn bfcache. Tham số: `getUrl`, danh sách sự kiện, `rotateEvent`, `jitterMs`.
- `event-stream.ts` (chat) **không viết lại trên lõi này** (đã quyết khi làm FE-1, theo nhánh "chênh hành vi khó giữ thì ưu tiên không động chat"): chat có thêm Last-Event-ID, dò `/unread`, `expired`, resync mà lõi công khai không cần. Hậu quả: hai máy trạng thái EventSource song song (nợ kỹ thuật, ghi ở progress.md): gộp ở một PR `refactor(web)` riêng, lấy `event-stream.test.ts` (không sửa) làm lưới an toàn.
- `web/src/features/browse/slots-stream.ts`: kho luồng theo slug trong một tab, nhiều nơi đăng ký dùng chung, nạp bằng `import()`. Nối lại sau xoay / lỗi = 2 giây + ngẫu nhiên 0–3 giây. Bị từ chối (`readyState` CLOSED, EventSource không cho biết mã): thử lại mỗi **60 giây** thay vì 30 giây, để tab quá trần không đập máy chủ.
- `useSlotsRealtime({ slug, date, enabled })` trả `mode: "live" | "poll" | "pending"`.

### 4.2 Làm mới ngầm

- **Khi nào mở:** lưới tải xong lần đầu **và** khối lưới từng vào khung nhìn (IntersectionObserver, `rootMargin 300px`; `/booking/new` bỏ điều kiện này) **và** `requestIdleCallback` (timeout 3 giây, dự phòng `setTimeout` 1,5 giây). Đóng khi unmount, màn thành công, tab ẩn > 60 giây.
- **Tải lại:** `refetchQueries({ queryKey: availabilityKey(slug, date), type: "active" })`, giữ `cancelRefetch` mặc định để request đang bay (có thể đọc trước commit) bị huỷ. Ngày khác: `staleTime 0` nên đổi ngày tự tải, không cần làm gì.
- **Bộ gộp (hàm thuần `createRefetchGate`)**: sự kiện đầu chạy sau 0–1 giây; trong 10 giây kế tiếp gộp thành một lần ở cuối; không bỏ lần cuối. Làm mới do `ready` / `focus` **không** tính vào cửa sổ, nếu không sự kiện ngay sau xoay bị trễ 10 giây và vỡ AC-01.1. Đổi ngày → đặt lại.
- **Tự fallback:** `poll` khi không `ready` trong 10 giây, bị từ chối, hoặc không có `EventSource`: `refetchInterval` 60 giây, `refetchIntervalInBackground: false`. `ready` → `live`, tắt interval. Khoảng xoay thường (2–5 giây + 0,8–1,8 giây) không chạm ngưỡng.
- Lỗi làm mới ngầm: giữ lưới, không alert. **Ngoại lệ:** 404 cụm ngừng → khối lỗi hiện có (AC-04.2); 400 ngày vẫn theo `useDateRecovery`. 429 → nhịp 60 giây.
- **Không đọc lại:** `Heading busy = isFetching && isPlaceholderData` (chỉ khi đổi ngày); skeleton chỉ khi `isPending`; lưới không mờ khi làm mới ngầm.
- Dòng dưới lưới: component `GridFreshness` dùng ở cả hai trang (không phải vùng live). `pending` dùng câu "Lịch tự làm mới…" chỉ sau khi đã vào `poll`; trước đó chỉ "Cập nhật lúc HH:mm" (tránh nháy).
- **Nền nhấn:** `useChangedCells(data)` so hai bản **cùng ngày**, trả `Set<courtId|start>` trong 2 giây; chỉ đổi `outline`/nền (không đổi kích thước); CSS trong `prefers-reduced-motion: no-preference`.

### 4.3 Giờ đang chọn bị mất (`/booking/new`)

- Hiện trạng: `deriveSelection` bỏ giờ / hạ thời lượng **im lặng**. Thêm hàm thuần `detectLostSelection(prev, next, sel, hold)`:
  - chỉ xét khi **lưới đổi mà lựa chọn không đổi** (cùng sân, ngày, giờ, thời lượng, từng hợp lệ ở lưới trước) và khoảng đã chọn chạm ô không Trống;
  - khách tự đổi giờ / sân / ngày → vẫn `fitDuration` như cũ;
  - lần nạp đầu: chỉ báo khi ô bắt đầu là `BOOKED` (AC-01.5).
- Kết quả: `start: null`, **giữ `duration`**, đặt `lost { courtId, date, start, duration, reason }`. Lý do theo ô không Trống đầu tiên: `BOOKED` / `UNAVAILABLE` hoặc sân biến mất / `PAST` → ba câu ở BR-07.
- **`hold`** (BookingForm giữ, hai hook gửi báo lên): true từ lúc gửi; giữ khi thành công / `ALREADY_BOOKED` và khi lỗi mơ hồ `SERVER_BUSY`, `NETWORK_ERROR`, `INVALID_RESPONSE`; false khi lỗi khác, khách đổi lựa chọn, "Đặt thêm sân". Khi hold: `deriveSelection` **không** bỏ `start`, không hạ thời lượng. Đặt `hold` trong cùng hàm xử lý gửi, trước `mutate`.
- Lỗi mạng hiện chưa có chế độ "Thử lại" (chỉ `SERVER_BUSY`), và đặt chuỗi không có: thêm `retry` + `lastBody` cho cả ba mã ở **cả hai** hook. Với chuỗi, xem trước có thể báo chính buổi của mình trùng; `retry` gửi `lastBody` và bỏ qua `conflictCount`.
- 409 đến trước thông báo mất giờ: một ô thông báo duy nhất, `conflict` ưu tiên, đặt `conflict` thì xoá `lost`; lưới tải lại sau 409 thấy `start` đã null nên không sinh `lost`.
- Dùng lại `suggestAlternatives` + `ConflictSuggestions` cho `lost` (cả Một lần và Định kỳ). Gợi ý hiện đang ẩn khi `isFetching`: đổi thành chỉ ẩn khi chưa có dữ liệu, để không nháy lúc làm mới ngầm. `update()` xoá `lost`.
- **Định kỳ:** buổi đầu theo lưới. Sự kiện trúng một buổi khác trong 14 ngày (tối đa **1** buổi: +7) → tải lại `RECURRING_PREVIEW_KEY`, gộp **20 giây** (≤ 45 / 15 phút, dưới `recurringPreviewLimiter` 120 / tài khoản dùng chung với thao tác của khách). `ready` cũng tải lại xem trước.
- `scope: "venue"`: thêm invalidate `["booking","quote"]`, xem trước, `bookingContextKey`. `dates` không đụng báo giá.

### 4.4 Accessibility

- Ô Trống là link, ô khác là `span`: đổi trạng thái **gỡ phần tử đang focus**. Ô đang focus khi mất: thay bằng `span role="group" tabIndex={-1}` có `aria-label` "18:00, vừa được đặt", chuyển focus trong layout effect với `preventScroll` (đọc đúng một lần, **không** thêm vùng live). Hết focus → span thường. Chiều ngược lại focus chuyển sang link. Phải thử tay NVDA / VoiceOver.
- `StartTimePicker` giữ nguyên thẻ `button` nên không mất focus. Thông báo mất giờ: `role="alert"`, vùng chứa luôn có trong DOM.

### 4.5 Hiệu năng, kết nối

- Ngân sách: +≤ 3 KB gzip JS cho trang công khai (tính cả chunk lười; Turbopack có thể nhân bản module), chunk chat không nạp cho khách vãng lai (mở rộng `chat-widget.bundle.test.ts` + `chunk-sizes.mjs`). Không thêm thư viện.
- Lighthouse Mobile ≥ 90 cả bốn mục, đo trung vị 5 lần (lần gần nhất Bình Minh **91**, ngày 2026-11-30, không phải 96–98, nên biên mỏng). Luồng mở sau rảnh nên không cản LCP; 503 / 404 của EventSource ghi lỗi mạng ở console: đo lúc luồng thành công.
- HTTP/2 tới Vercel: nhiều luồng ghép một kết nối, không vướng 6 kết nối. `next start` / gọi thẳng API là HTTP/1.1: ≥ 6 luồng (3 tab có cả chat) sẽ nghẽn, chỉ ảnh hưởng dev. Mỗi tab ≤ 2 luồng; không SharedWorker / BroadcastChannel; tab ẩn tự đóng.

## 5. Database

**Không đổi schema, không migration** (đã đối chiếu `schema.prisma`). Câu đọc khi phát dùng khoá chính `bookings` / `courts` và index `bookings.recurring_id` sẵn có của khoá ngoại. ERD liên quan, chỉ đọc:

```mermaid
erDiagram
    venues ||--o{ courts : "có"
    sports ||--o{ courts : "thuộc môn"
    courts ||--o{ bookings : "được đặt"
    courts ||--o{ price_rules : "có giá"
    recurring_bookings ||--o{ bookings : "sinh ra"
    venues {
        int id PK
        string slug
        boolean is_active
    }
    courts {
        int id PK
        int venue_id FK
        int sport_id FK
    }
    bookings {
        int id PK
        int court_id FK
        int recurring_id FK
        datetime start_at
        datetime end_at
    }
```

**Tài liệu:** `openapi.routes.ts` + `npm run openapi` (kiểu trả `text/event-stream`); Postman thêm request stream và sửa mô tả lưới; `docs/api/README.md`, `docs/deploy.md` (1 instance, seed / cron không phát); cập nhật câu cũ ở `venue-browse` (lưới không real-time). Không biến môi trường mới.

**Seed / cron:** tiến trình khác, không phát; tự đúng ở lần làm mới sau xoay (≤ ~105 giây tính cả trễ nối lại), chế độ poll ≤ 60 giây. Seed tạo lại dữ liệu làm **id cụm đổi**: luồng cũ nghe kênh id cũ tới lần xoay (≤ 100 giây), nối lại tự đúng.

## 6. Kế hoạch test

| Tầng              | Nội dung                                                                                                                                                                                                                                                                                                                                                           |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Unit API          | `publicHub`: trần tổng / IP, trả chỗ khi `close` kể cả lặp, buffer chậm, heartbeat, xoay, shutdown, hai kênh không lẫn, `broadcast` không chạm `hub`; `datesInWindow` (biên 13 / 14, nửa đêm VN, trùng, rỗng); limiter khớp đúng đường dẫn; `slots.coverage`                                                                                                       |
| Int MySQL thật    | 16 điểm phát × (thành công phát đúng **một** lần cụm + ngày); rollback, 409, `ALREADY_BOOKED`, huỷ lặp, ngừng khách không huỷ, check-in → không phát; chuỗi 8 tuần chỉ phát 14 ngày; phát lỗi (DB đọc hỏng, sink ném) → API vẫn 201; 0 người nghe → 0 truy vấn; 50 người nghe → 1 truy vấn; **đặt trùng song song `Promise.all` vẫn 1 thành công, đúng 1 sự kiện** |
| SSE HTTP          | header, `ready`, `: open` ở ~250 ms, ping, rotate; 400 / 404 / 405 / 429 / 503; payload đúng khoá cho phép (so nguyên khung); không cần cookie; request song song không vượt trần; luồng thứ 11 cùng IP bị từ chối, IP khác được; ngắt giữa lúc tra cụm không rò luồng; đầy 500 luồng công khai → **chat STAFF vẫn mở được**                                       |
| Unit web          | `createRefetchGate` (timer giả), `sse-client`, `slots-stream` (poll ↔ live, 60 giây, ẩn / hiện, pagehide), `detectLostSelection` (bảng), `useChangedCells`                                                                                                                                                                                                         |
| Component         | làm mới ngầm không skeleton / "Đang tải" / mờ; lỗi ngầm giữ lưới, 404 hiện lỗi; mất giờ 3 lý do; liền kề không mất; đang gửi; lỗi mơ hồ + "Thử lại" (Một lần, Định kỳ); 409 chỉ một alert; focus giữ ở ô; reduced motion                                                                                                                                           |
| E2E 2 trình duyệt | A khách vãng lai mở cụm, B đăng nhập đặt qua API / giao diện → ô của A "Đã đặt" **≤ 3 giây**, không reload; B huỷ → "Trống" (chờ ≤ 13 giây do gộp); A ở `/booking/new` bị mất giờ → alert + gợi ý → đặt giờ khác thành công; chặn luồng (route abort) → dòng "tự làm mới mỗi phút" và đặt vẫn được; 375px; không lỗi console                                       |
| Hồi quy           | toàn bộ test chat, `live-chat.spec.ts`, rate limit nhân viên; Lighthouse + chunk                                                                                                                                                                                                                                                                                   |
| Sau deploy        | đo qua Vercel: độ trễ, xoay 120 giây, **máy chủ thấy ngắt sau bao lâu khi tab đóng / tải lại** (đã đo: không thấy, nên dùng `?tab`; kiểm lại bằng TC-N15)                                                                                                                                                                                                          |

## 7. Danh sách task

### Backend

- [ ] **BE-1** Tách `sse.ts` khỏi `hub.ts` + `chat.stream.ts`; test chat không sửa vẫn pass.
- [ ] **BE-2** `PublicHub` + unit; `server.ts` shutdown.
- [ ] **BE-3** Route stream, `slotsStreamLimiter`, `slotsGridLimiter`; test SSE / limiter.
- [ ] **BE-4** `publishSlots` + điểm phát 1–7; test int.
- [ ] **BE-5** (Q3) điểm phát 8–16; test int.
- [ ] **BE-6** `slots.coverage.test.ts`; test đặt trùng song song và cô lập chat.
- [ ] **BE-7** Đo 100 / 500 GET lưới song song (script tạm, ghi số vào progress); quyết định single-flight.
- [ ] **BE-8** OpenAPI, Postman, README API, `docs/deploy.md`; lint, typecheck, test.

### Frontend

- [x] **FE-1** `sse-client.ts` (lõi mới). Chuyển `event-stream.ts` sang lõi: **hoãn**, xem 4.1 và nợ kỹ thuật ở progress.md.
- [ ] **FE-2** `createRefetchGate`, `slots-stream`, `useSlotsRealtime` + test.
- [ ] **FE-3** `AvailabilitySection` / Body: làm mới ngầm, `GridFreshness`, lỗi ngầm, mở lười.
- [ ] **FE-4** `useChangedCells`, nền nhấn, giữ focus, reduced motion.
- [ ] **FE-5** `detectLostSelection`, `hold`, thông báo + gợi ý ở `/booking/new`.
- [ ] **FE-6** `retry` cho lỗi mơ hồ ở hai hook gửi; làm mới xem trước; `scope: venue`.
- [ ] **FE-7** E2E 2 trình duyệt; `build.mjs` / `chunk-sizes.mjs`, test ranh giới, Lighthouse, `docs/lighthouse.md`.
- [ ] **FE-8** Kiểm production sau merge (bảng mục 6); lint, typecheck, test, build.

## 8. Rủi ro và cách xử lý

| Rủi ro                                         | Cách xử lý                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Đặt trùng                                      | Không đụng transaction / khoá; SSE chỉ báo; test song song                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Phát trước commit                              | Quy tắc gọi + test quét + test rollback                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Lỡ sự kiện lúc đứt                             | `ready` luôn làm mới; request đang bay bị huỷ khi có sự kiện                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Hỏng chat khi tách lõi                         | Test cũ không sửa; BE-1 / FE-1 là commit riêng, hoàn tác được                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Vercel giữ luồng ma sau khi tab đóng / tải lại | Đo production 2026-12-04: Vercel không báo API khi trình duyệt đóng, mở / đóng 12 lần từ một IP → từ lần 10 `503`, 40–60 giây sau mới mở lại. **Đã chọn `?tab=<uuid v4>`**: web giữ mã trong bộ nhớ trang (nối lại trong cùng trang, chuyển SPA A→B) và qua lần TẢI LẠI bằng `sessionStorage` kiểu đọc-xong-xoá + ghi ở `pagehide`, nên nhân đôi tab vẫn ra mã khác (mã bị lấy đi khi đọc, tab nhân đôi không đọc lại được mã cũ). Server (`PublicHub`): khoá `ipKey\|tab`; luồng mới cùng khoá thì đóng luồng cũ **im lặng** rồi nhận luồng mới, **không tính thêm chỗ** kể cả khi IP đủ 10 hoặc tiến trình đủ 500 (`canAdmit(ip, tab)` = true khi khoá đang có luồng). **Bất biến: mỗi trang chỉ nghe một slug; khoá dedupe IP+tab không gồm cụm – cố ý để dọn luồng ma khi chuyển SPA A→B.** Đóng im lặng đúng hơn `rotate` vì luồng ma không đọc gì, nhưng không chặn được việc hai luồng cùng khoá đá nhau, nên cần bất biến trên (nếu một trang mở hai luồng cùng tab, chúng đá nhau). `tab` sai định dạng thì **bỏ qua, không 400** (ngoại lệ có chủ ý của quy tắc `validate()`: dùng `safeParse` để client lỗi vẫn được phục vụ như cũ); khoá gồm IP nên tab trùng của IP khác không đá được người khác. Rủi ro thấp chấp nhận: `tab` nằm trong URL nên lộ ở log Vercel / Railway (chỉ là mã ngẫu nhiên, không định danh người dùng); luồng thay thế được nhận cả khi tiến trình đủ 500. Test TC-D13..D17, TC-E24..E29, TC-N15 |
| Wi-Fi chung > 10 tab                           | Tự về 60 giây; đặt sân không bị 429 vì bộ đếm riêng                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Bộ nhớ / CPU                                   | 500 luồng + buffer 64 KB, tối đa ~32 MB buffer; BE-7                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Múi giờ                                        | Ngày tính bằng `vietnamDateString`; đơn không qua nửa đêm nên dùng `start_at`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Nhiều instance                                 | Ngoài phạm vi; thay ruột `publishSlots` bằng Redis (ADR-0017)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

## 9. Câu hỏi kỹ thuật (đã chốt 2026-12-04 theo đề xuất) và điểm lệch với BA

- [x] **TQ-1 Bộ đếm riêng cho lưới và luồng** (2.3). Đề xuất: **có**, 1500 / 15 phút và 60 / phút. Không có thì BR-05 / BR-08 không đạt.
- [x] **TQ-2 Hub riêng** thay vì "kênh trong cùng hub" (câu ở ADR-0017). Đề xuất: **riêng**.
- [x] **TQ-3 Trần 10 / IP.** Đề xuất: giữ 10, chốt lại sau khi đo luồng ma (nâng 20 như chat).
- [x] **TQ-4 Bỏ làm mới sau mỗi lần xoay khi chưa có gì đổi** (gửi một mã phiên bản ngẫu nhiên trong `ready`): giảm một nửa request khi rảnh, đổi lại chênh do seed kéo dài. Đề xuất: **chưa làm**.
- [x] **TQ-5 Single-flight lưới.** Đề xuất: chỉ khi BE-7 cho thấy cần.
- **Lệch với BA** (đã duyệt, đã sửa vào requirements.md 2026-12-04; nội dung dưới nói về bản cũ):
  1. BR-05 "≤ 100 request / 15 phút / tab, dưới 300" đúng cho một tab nhưng là tối đa 110, và 3 tab dồn dập chung IP đã vượt 300.
  2. ≤ 3 giây (AC-01.2, AC-02.1) chỉ đúng cho thay đổi **đầu tiên** trong cửa sổ 10 giây; QA tính theo BR-05 (≤ ~13 giây khi dồn dập).
  3. AC-03.5 (giữ lưới cũ) mâu thuẫn AC-04.2 (cụm ngừng hiện lỗi): thiết kế lấy 404 làm ngoại lệ.
  4. AC-02.5 nói giữ nút "Thử lại" sau lỗi mạng, nhưng code chỉ có nút này cho `SERVER_BUSY` ở đặt một lần: là phần việc mới (FE-6).
  5. AC-04.2 "thêm / sửa môn": đề xuất không phát khi tạo cụm, tạo môn, đổi tên môn. BR-02 "không đổi gì không phát": lưu cấu hình với giá trị y cũ vẫn phát (không đọc trước khi ghi), vô hại.
  6. BR-03 "≤ 100 giây" của seed là ~105 giây khi tính trễ nối lại.
  7. AC-03.2 / backoff 30 giây: khi bị máy chủ từ chối, thử lại mỗi 60 giây; lỗi mạng vẫn 2–30 giây.
  8. BR-10 ghi Performance hiện 96–98; số gần nhất trong `docs/lighthouse.md` là 91.

## 10. Quyết định kiến trúc

Không có ADR mới; ADR-0017 thêm mục "Cập nhật 2026-12-04 (chấp nhận)" (hub công khai riêng, trần, bộ đếm riêng), có hiệu lực từ 2026-12-04.
