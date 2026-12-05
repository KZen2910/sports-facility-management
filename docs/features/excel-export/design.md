# Thiết kế: Xuất báo cáo Excel

- **Slug:** `excel-export`
- **Trạng thái:** Đã duyệt 2026-12-05 (cùng [requirements.md](requirements.md); Q5 đổi – mục 10)
- **Yêu cầu:** [requirements.md](requirements.md) – Q1–Q11 và TL-1..TL-10 chốt theo đề xuất, **trừ Q5** (Quản lý demo chỉ xuất dữ liệu đơn của tài khoản seed, mọi sheet – mục 2.8); dấu `[Qn]` giữ lại để truy nguồn
- **Google Doc:** KHÔNG DÙNG
- **Giao diện:** không vẽ Figma (roadmap bước 20: "Không"). `/admin` là màn hình chính có Figma nhưng chỉ thêm 1 nút + 1 hộp thoại shadcn, dựng thẳng theo mục 4
- **ADR:** [ADR-0019](../../adr/0019-xuat-excel-stream-exceljs-trong-transaction-snapshot.md)

## 1. Tóm tắt giải pháp

Một API chỉ đọc `GET /api/admin/exports/bookings` trả file `.xlsx` **stream** bằng `exceljs` (`stream.xlsx.WorkbookWriter`). Toàn bộ phần đọc DB chạy trong **một transaction đọc (REPEATABLE READ, snapshot InnoDB, không khoá dòng)**, nên số đếm, 5 sheet tổng hợp và 50.000 dòng danh sách khớp nhau tuyệt đối. Số liệu doanh thu / lấp đầy gọi **đúng các hàm của admin-dashboard**, bộ lọc danh sách và che liên hệ gọi **đúng hàm của admin-bookings**. Hai hàm này được tách ra để dùng chung, không viết lại công thức. API đếm và tính tổng hợp **trước byte đầu tiên**, nên mọi lỗi 4xx vẫn là JSON. Sau đó API ghi từng lô 1.000 đơn theo con trỏ `(start_at, id)`, chờ `drain` giữa các lô; nếu client ngắt kết nối hoặc gặp lỗi giữa chừng thì API phá socket để không bao giờ gửi file thiếu. Web tải bằng `fetch` + đọc stream + `Blob`, chỉ lưu file khi đã nhận đủ byte (có kiểm tra phần kết thúc của file zip). Người xuất là Quản lý demo thì mọi câu đọc (đếm, tổng hợp, danh sách) thêm điều kiện `user_id IN (seedUserIds)` (Q5, mục 2.8).

## 2. API

| Method | Đường dẫn | Quyền | Mô tả | User story |
| --- | --- | --- | --- | --- |
| GET | `/api/admin/exports/bookings?from&to&venueId&courtId&status&q&sort` | ADMIN | Tải file `.xlsx` 6 sheet | US-01..US-05 |

Không thêm API cho hộp `/admin`: web đổi kỳ ra `from`–`to` rồi gọi cùng API này `[Q1]`.

### 2.1 Thư viện xlsx (ghim phiên bản)

| | **exceljs 4.4.0** (chọn) | SheetJS `xlsx` 0.18.5 (npm) | `write-excel-file` 4.1.1 |
| --- | --- | --- | --- |
| Giấy phép | MIT | Apache-2.0 | MIT |
| Ghi stream thật | Có: `WorkbookWriter` + `row.commit()`, ghi từng dòng vào zip | Không có cho xlsx (chỉ CSV/HTML stream); bản mới hơn chỉ phát hành trên CDN riêng, không qua npm | Không: dựng toàn bộ XML trong bộ nhớ |
| Freeze / autofilter / numFmt / ngày | Có cả 4 (đã thử, mục 2.6) | Bản cộng đồng hạn chế style | Có, nhưng không stream |
| `npm audit` | 7 moderate (gián tiếp, mục 2.1.1) | Có CVE prototype pollution / ReDoS ở 0.18.5, không có bản sửa trên npm | Sạch |
| Kích thước | 23 MB (có bản trình duyệt `dist/`, API không dùng); thêm khoảng 46 MB vào `node_modules` | 7,5 MB | 1,8 MB |

- Đã chạy thử trên máy (Node 24, `exceljs@4.4.0`, `useSharedStrings: false`): 50.000 dòng × 6 cột tạo trong **1,2 giây**, heap tăng **17 MB**, file 1,5 MB. 10.000 dòng: 0,27 giây.
- **Ghim chính xác** `"exceljs": "4.4.0"` (không `^`) ở `api/package.json`. Đây là bản ổn định mới nhất; bản 4.4.0 phát hành 10/2023, metadata npm cập nhật 12/2024. E2E của web đọc lại file bằng `exceljs` / `jszip` nạp từ `api/node_modules` (`web/e2e/xlsx.ts`, `createRequire` theo `__dirname`) thay vì thêm devDependency cho web (đổi khi làm FE-6; CI job e2e cài api trước web nên chạy được). Không nằm trong bundle.
- Chỉ **một file** import `exceljs`: `api/src/modules/admin-exports/xlsxWriter.ts`. Muốn đổi thư viện thì chỉ sửa file này.

#### 2.1.1 Kết quả `npm audit` và cách xử lý
- Gốc API hiện có 1 lỗ hổng mức low (minimatch). Thêm exceljs làm phát sinh thêm: `uuid <11.1.1` (GHSA-w5hq-g745-h8pq, chỉ xảy ra với v3/v5/v6 khi truyền `buf`; exceljs chỉ gọi `v4()` trong phần định dạng có điều kiện, không dùng) và chuỗi `glob`/`minimatch` qua `archiver-utils@2`, `zip-stream@4`, `unzipper → fstream → rimraf` (chỉ chạy khi nén thư mục hoặc dùng glob, hay khi giải nén ra đĩa; ta chỉ `append` stream).
- Xử lý: thêm `"overrides": { "exceljs": { "uuid": "11.1.1" } }` (đã thử: chạy đúng, giảm còn 6 moderate). **Không** override `archiver@7`: đã thử, bị lỗi `INPUTSTEAMBUFFERREQUIRED`. Phần còn lại không khai thác được qua cách dùng này; chấp nhận theo TL-9 (chốt), ghi ở ADR-0019 và theo dõi bằng Dependabot.

### 2.2 Router và middleware (`api/src/modules/admin-exports/`)

Module mới gồm: `exports.routes.ts`, `exports.controller.ts`, `exports.service.ts`, `exports.schema.ts`, `exports.view.ts` (hàm thuần: dòng → ô), `xlsxWriter.ts`, `exports.rateLimit.ts`, `exports.lock.ts`. Gắn ở `app.ts`: `app.use("/api/admin/exports", adminExportRouter)`.

```
noStore → requireAuth → requireRole(ADMIN) → exportLimiter (10 / 15 phút / tài khoản)
        → exportLock (1 file đang tạo / tài khoản) → validate(exportQuerySchema, "query") → controller.bookings
```

- Kiểm vai trò **trước** limiter và validate (BR-01): khách và nhân viên nhận 403, không tốn lượt của ai và không thấy schema.
- `exportLimiter = createRateLimiter({ windowMs: 15 phút, limit: relaxedLimit(10), keyGenerator: req => "excel-export:user:<id>", message: "Bạn xuất file quá nhiều lần, vui lòng thử lại sau 15 phút" })`. Đếm mọi kết quả (200 / 4xx). `NODE_ENV=test` → 1000; test 429 dựng router với limiter nhỏ (`createAdminExportRouter({ limiter, maxRows })`, giống `createAdminBookingRouters`). **Có nới theo `E2E_RELAX_RATE_LIMIT` (×50)**, vì đây là limiter chống tốn tài nguyên chứ không phải chốt bảo mật như đăng nhập hay huỷ hộ. Cập nhật danh sách trong chú thích của `config/rateLimitRelax.ts` (TL-6). Vẫn tính chung mức 300 / 15 phút / IP.
- `exportLock`: `Set<number>` trong bộ nhớ của tiến trình (bản 1 chạy một tiến trình, giống các limiter). Nếu đã có id → 429 `EXPORT_IN_PROGRESS`. Nếu chưa → `add`, rồi `res.once("close", () => set.delete(id))`. Sự kiện `close` luôn chạy (200, 4xx, lỗi, client ngắt) nên khoá không bị kẹt. Thêm trần **2 file đang tạo trên toàn hệ thống** → 503 `SERVER_BUSY` (TL-3, bảo vệ pool 10 kết nối).
  - **Cập nhật sau review (2026-12-05):** khoá phải giữ tới khi việc xuất **thật sự kết thúc**, không phải khi client ngắt (nếu nhả lúc `close` thì transaction vẫn đang giữ kết nối, bấm xuất – huỷ – bấm lại sẽ vượt trần 2). Vòng đời mới: middleware lấy khoá và nghe `close`; controller gọi `takeExportLock(res)` ngay đầu để nhận quyền sở hữu, rồi nhả trong `finally` sau khi `exportBookings` settle (luôn settle nhờ hạn 60 giây). `close` chỉ nhả khi controller chưa nhận (request bị chặn trước controller, ví dụ 400 validate). Socket đã đóng trước khi tới middleware khoá (client ngắt trong lúc `requireAuth` / limiter đang `await`) → không lấy khoá, không gọi `next` (trước đây trường hợp này làm khoá kẹt tới khi khởi động lại API). Dùng sự kiện `close` của Node thay vì gói `on-finished` (chỉ là phụ thuộc gián tiếp).
- Không demo guard: đây là thao tác đọc. Quản lý demo được xuất nhưng chỉ dữ liệu đơn của tài khoản seed (Q5 chốt, mục 2.8).

### 2.3 Schema Zod (`exports.schema.ts`), dùng lại bộ lọc admin-bookings

Tách phần dùng chung trong `admin-bookings/adminBookings.schema.ts` (giữ hành vi cũ, test hiện có phải còn xanh):

```ts
// admin-bookings: tách ra để export dùng lại
export const bookingFilterShape = { venueId, courtId, status, q } ;        // cùng validator như cũ
export const refineBookingFilters = (rangeMessage: string) => (v, ctx) => { /* to ≥ from, ≤ 92 ngày, courtId cần venueId */ };
export const adminBookingsQuerySchema = z.object({ from?, to?, ...bookingFilterShape, id?, recurringId?, customerId?, sort, page })
  .superRefine(refineBookingFilters(ADMIN_BOOKINGS_MESSAGES.rangeTooLong));

// admin-exports
export const EXPORT_MESSAGES = { rangeTooLong: "Chỉ xuất tối đa 92 ngày một lần", unsupported: "Tham số không hỗ trợ khi xuất Excel", dateRequired: "Chọn khoảng ngày cần xuất" };
export const exportQuerySchema = z
  .object({ from: dateString, to: dateString, ...bookingFilterShape, sort: sortSchema.default("start_asc") })
  .strict({ error: EXPORT_MESSAGES.unsupported })                   // id, recurringId, customerId, page → 400
  .superRefine(refineBookingFilters(EXPORT_MESSAGES.rangeTooLong));
```

| Trường | Ràng buộc | Lỗi |
| --- | --- | --- |
| `from`, `to` | **bắt buộc**, `yyyy-MM-dd` có thật, 2000-01-01..2099-12-31, `to ≥ from`, ≤ `MAX_EXPORT_DAYS = 92` ngày tính cả hai đầu `[Q2]` | 400 theo ô (AC-02.4) |
| `venueId`, `courtId`, `status`, `q`, `sort` | như admin-bookings BR-03 (`q` 2–100 ký tự sau `collapseText`); `courtId` cần `venueId` | 400 |
| tham số lạ (`id`, `recurringId`, `customerId`, `page`…) | `.strict()` | 400 "Tham số không hỗ trợ khi xuất Excel" |

`sort` được nhận để file sắp đúng như danh sách đang xem (TL-7). Nếu Q2 chọn 365 ngày thì chỉ đổi `MAX_EXPORT_DAYS` và câu thông báo.

### 2.4 Response

- **200**, header đặt ngay trước byte đầu:
  - `Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`
  - `Content-Disposition: attachment; filename="bao-cao-dat-san_clb-pickleball-sao-mai_2026-11-01_2026-11-30.xlsx"; filename*=UTF-8''bao-cao-dat-san_clb-pickleball-sao-mai_2026-11-01_2026-11-30.xlsx`
  - `Cache-Control: no-store, no-transform`. `no-transform` để `next start` không nén hay gom buffer khi đi qua rewrite (bài học live-chat); xlsx vốn đã là zip.
  - Không có `Content-Length` (chunked). `X-Content-Type-Options: nosniff` đã có sẵn từ Helmet.
- **Tên file (BR-11):** `exportFileName(from, to, venueSlug?)`. Slug đã khớp `SLUG_PATTERN` (`^[a-z0-9]+(?:-[a-z0-9]+)*$`), nhưng vẫn lọc lại bằng `/[^a-z0-9-]/g` cho chắc. Cả hai tham số đều ASCII nên `filename*` trùng giá trị `filename`. Vẫn ghi `filename*` để sau này đổi sang tên có dấu thì không phải sửa web.
- **Thuộc tính file:** `creator = lastModifiedBy = "Sports Facility Management"`, `created = modified = now`, không `company` / `manager` (BR-09).

| HTTP | `error.code` | Khi nào | Thông báo hiển thị (web) |
| --- | --- | --- | --- |
| 400 | `BAD_REQUEST` | Tham số sai (2.3) | Câu theo ô; từ `/admin/bookings` tham số sai đã được bỏ trước khi gọi |
| 401 | `UNAUTHORIZED` / `SESSION_EXPIRED` | Chưa đăng nhập / hết phiên | Chuyển `/login?next=<URL hiện tại>` |
| 403 | `FORBIDDEN` | Khách, Nhân viên | "Bạn không có quyền xuất báo cáo" |
| 404 | `VENUE_NOT_FOUND` | `venueId` không tồn tại (khác danh sách đơn: danh sách trả 200 rỗng) | "Không tìm thấy cụm sân" |
| 422 | `EXPORT_TOO_LARGE` | `count > MAX_EXPORT_ROWS = 50.000` `[Q2]` | "Quá nhiều đơn để xuất (tối đa 50.000), vui lòng thu hẹp khoảng ngày hoặc lọc theo cụm" |
| 429 | `TOO_MANY_REQUESTS` | > 10 lần / 15 phút / tài khoản | "Bạn xuất file quá nhiều lần, vui lòng thử lại sau 15 phút" |
| 429 | `EXPORT_IN_PROGRESS` | Tài khoản đang có một file đang tạo | "Đang tạo một file khác, vui lòng chờ xong" |
| 503 | `SERVER_BUSY` | Đã có 2 file đang tạo trên toàn hệ thống (TL-3); hoặc không lấy được kết nối hay quá thời gian transaction **trước** byte đầu | "Hệ thống đang bận, vui lòng thử lại" |
| (socket bị huỷ) | – | Lỗi **sau** byte đầu, quá 60 giây | "Xuất file bị gián đoạn, vui lòng thử lại" |

### 2.5 Luồng xử lý

```mermaid
sequenceDiagram
    participant C as Client (web)
    participant A as API
    participant D as MySQL
    C->>A: GET /api/admin/exports/bookings?from&to&venueId…
    Note over A: noStore → requireAuth → requireRole(ADMIN)<br/>→ limiter 10/15' → lock 1 file/tài khoản → validate
    alt Sai quyền / vượt lượt / đang có file / tham số sai
        A-->>C: 401 / 403 / 429 / 400 JSON
    else Hợp lệ
        A->>D: BEGIN (REPEATABLE READ, chỉ SELECT, không FOR UPDATE)
        A->>D: venue theo id (404?), id sân của cụm
        A->>D: COUNT(*) đơn khớp bộ lọc (mở snapshot)
        alt Cụm không có / > 50.000 đơn
            A->>D: ROLLBACK
            A-->>C: 404 VENUE_NOT_FOUND / 422 EXPORT_TOO_LARGE (JSON)
        else Được
            A->>D: dailyRevenue, revenueByVenue, revenueBySport, occupancy (hàm admin-dashboard)
            A-->>C: 200 + header xlsx (byte đầu tiên)
            A-->>C: stream sheet 1–5
            loop Mỗi lô 1.000 đơn, con trỏ (start_at, id)
                A->>D: SELECT … WHERE bộ lọc AND (start_at,id) > con trỏ ORDER BY start_at,id LIMIT 1000
                A->>D: tên người huỷ của lô (1 câu IN)
                A-->>C: ghi dòng; chờ 'drain' nếu bộ đệm đầy
                opt Client ngắt / quá 60 giây / lỗi DB
                    A->>D: ROLLBACK
                    A--xC: res.destroy() – không có central directory zip, trình duyệt báo tải hỏng
                end
            end
            A->>D: COMMIT
            A-->>C: kết thúc zip, end()
        end
    end
    Note over A: log 1 dòng: userId, from, to, venueId, courtId, status, hasQ, rows, ms, result
```

Chi tiết từng bước:

1. **Controller** (`exports.controller.ts`) tạo `AbortController`:
   - `req.once("close")` khi `!res.writableFinished` thì `abort("CLIENT_CLOSED")`;
   - `setTimeout(EXPORT_TIMEOUT_MS = 60_000)` thì `abort("TIMEOUT")`.

   Sau đó gọi `service.exportBookings(query, req.user.id, new Date(), sink, signal)`. Trong đó `sink = createHttpXlsxSink(res)` và `start()` mới đặt header.
2. **Transaction đọc:** gọi `prisma.$transaction(fn, { maxWait: 2_000, timeout: 65_000 })`. Mức cô lập mặc định của MySQL là REPEATABLE READ, nên câu SELECT đầu tiên mở snapshot nhất quán: đơn đặt hoặc huỷ trong lúc xuất không làm lệch số giữa các sheet. Transaction không khoá dòng nên không chặn đặt sân / huỷ / check-in. Giữ 1 kết nối tối đa khoảng 60 giây, đã chặn bằng lock theo tài khoản và trần 2 file trên toàn hệ thống (TL-3, TL-4).
3. **Đếm trước byte đầu:**
   - Nếu `count > maxRows` → `throw unprocessable("EXPORT_TOO_LARGE", …)`. Lúc này chưa gọi `sink.start()`, nên `errorHandler` trả JSON như thường.
   - Bộ lọc dùng `buildBookingWhere(filters, viewer, db)` tách từ `adminBookings.service.ts` (mục 2.7).
4. **Tổng hợp trước byte đầu:** sheet 2–5 nhỏ (≤ 92 ngày, số cụm, số môn, ≤ 24 khung), tính xong rồi mới `sink.start()`. Mọi lỗi DB ở bước này vẫn là JSON 500 / 503.
5. **Stream danh sách theo lô:**
   - Mỗi lần lấy `take: EXPORT_BATCH = 1_000`, `orderBy: [{ startAt: dir }, { id: dir }]`, điều kiện con trỏ `OR: [{ startAt: { gt: s } }, { startAt: s, id: { gt: id } }]` (đổi `lt` khi `start_desc`).
   - Dùng con trỏ `(start_at, id)` thay vì chỉ `id`: thứ tự file phải là giờ bắt đầu như danh sách. Index `bookings(start_at)` của InnoDB đã chứa khoá chính nên khớp thứ tự `(start_at, id)`, không cần index mới. Không dùng `skip` (OFFSET chậm dần theo số trang).
   - Mỗi lô gọi `loadUserNames(cancelledById của lô)`: một câu IN, không N+1.
   - **Backpressure:** sau mỗi lô `await sink.drained(signal)`. Nếu `res.writableNeedDrain` thì chờ `drain` (hoặc `close` / abort). Bộ đệm chỉ giữ khoảng 1 lô.
   - **Huỷ truy vấn:** đầu mỗi lô kiểm `signal.aborted` rồi ném `ExportAborted`. Transaction rollback và kết nối trả về pool. Câu SELECT đang chạy dở (một lô, vài ms) không bị KILL mà chạy nốt; như vậy là đủ, không cần `KILL QUERY`.
6. **Lỗi sau byte đầu:** controller bắt lỗi. Nếu `res.headersSent` thì gọi `sink.abort()` (`wb.zip.abort()` + `res.destroy()`), ghi log `result: "INTERRUPTED"` kèm mã lỗi, **không** gọi `next(err)`. Thêm vào `errorHandler` một lưới an toàn: `if (res.headersSent) { res.destroy(); return; }` (hiện chưa có). Socket bị huỷ khi chunked chưa kết thúc → `fetch` ở trình duyệt nhận lỗi đọc stream, và file zip thiếu central directory nên không mở được. Không bao giờ có file "trông như đủ".
7. **Log (BR-09):** gọi `logger.info({ event: "excel_export", userId, from, to, venueId, courtId, status, hasQ: q !== undefined, rows, ms, result })`, với `result` ∈ `OK | TOO_LARGE | VENUE_NOT_FOUND | INTERRUPTED | CLIENT_CLOSED | TIMEOUT | ERROR`. Không ghi `q`, họ tên, email, SĐT, lý do. pino-http đã bỏ query string khỏi URL và Sentry đã xoá `query_string` (sẵn có).

### 2.6 Nội dung file (`exports.view.ts` thuần + `xlsxWriter.ts`)

**Ô chữ chống công thức độc (BR-06), cách đã chọn:**
- Mọi chuỗi (tiêu đề, nhãn và mọi giá trị người dùng nhập) đều ghi qua `textCell(s)`, tức `{ richText: [{ text: s }] }`. exceljs ghi kiểu này thành `t="inlineStr"` + `<is><r><t>…</t></r></is>`, là ô chữ đúng chuẩn OOXML. Nội dung được escape XML; ký tự điều khiển không hợp lệ trong XML bị bỏ; Tab, CR, LF đầu chuỗi được giữ nhờ `xml:space="preserve"`.
- **Không** truyền chuỗi thô: đã thử thấy exceljs ghi chuỗi thô thành `t="str"`, là kiểu "kết quả công thức dạng chuỗi", nên tránh. Không bao giờ dùng `{ formula }` hay `{ hyperlink }`.
- Excel và Google Sheets đọc ô `inlineStr` là chữ, không tính lại. **Không** thêm ký tự `'` vào nội dung (sẽ hiện thành ký tự thật trên Google Sheets và làm sai dữ liệu). exceljs không hỗ trợ `quotePrefix`. Rủi ro còn lại: người dùng tự sửa ô (F2 + Enter) thì Excel đọc lại như gõ tay. Điều này giống mọi ô chữ khác và ghi nhận ở mục 5.
- Kiểm bằng test tự động: giải nén file, kiểm không có `<f>`, không có `t="str"`, chuỗi độc nằm nguyên văn trong `<t>`. QA mở tay bằng Excel 2016+ và Google Sheets theo AC-03.1, AC-04.3.

**Kiểu ô:**

| Loại | Cách ghi | Định dạng |
| --- | --- | --- |
| Tiền | `Number(decimal.toFixed(0))`. Đã kiểm `≤ Number.MAX_SAFE_INTEGER`, nếu vượt thì ném lỗi (không xảy ra với `DECIMAL(12,0)`). Tổng cộng bằng `Prisma.Decimal` rồi mới đổi | `#,##0 "₫"` |
| Ngày | `toDbDate(vietnamDateString(startAt))`: nửa đêm UTC của ngày VN, nên số serial Excel là số nguyên | `dd/mm/yyyy` |
| Ngày giờ (`Đặt lúc`, `Nhận sân lúc`, `Huỷ lúc`, `Xuất lúc`) | `new Date(utc.getTime() + 7 giờ)`: Excel không có múi giờ, dịch sẵn sang giờ VN `[Q8]` | `dd/mm/yyyy hh:mm` |
| `Bắt đầu` / `Kết thúc` | chữ `HH:mm` từ `vnTimes` của admin-bookings (`24:00` cho đơn tới nửa đêm) `[Q8]` | chữ |
| Số đơn, phút, %, mã đơn | số nguyên | `0` |
| Trống | `null` (không ghi "—") | |

Mỗi sheet bảng: dòng 1 in đậm, `views: [{ state: "frozen", ySplit: 1 }]`, `autoFilter` theo số cột, `width` cố định theo cột (không đo nội dung khi stream; bảng độ rộng nằm trong `exports.view.ts`). Thứ tự và cột theo BR-04:

| # | Sheet | Nguồn số liệu (dùng chung) | Ghi chú |
| --- | --- | --- | --- |
| 1 | Thông tin | – | 2 cột `Mục | Giá trị`: tên báo cáo, khoảng ngày, cụm, bộ lọc áp cho từng sheet, `count`, "Xuất lúc 05/12/2026 10:00 (giờ Việt Nam)" (`formatDateTimeVn`), định nghĩa doanh thu / lấp đầy, khi người xuất là demo thêm dòng "Bản demo: chỉ dữ liệu mẫu" (mục 2.8) |
| 2 | Doanh thu theo ngày | `dailyRevenue(range, courtIds, db)` (mở rộng thêm cột `count`) + `dateList(from, to)` | đủ mọi ngày (0 đơn ghi 0), `Thứ` = `formatWeekday`, dòng "Tổng" |
| 3 | Doanh thu theo cụm | `revenueByVenue` (câu mới trong `dashboard.sql.ts`, cùng `REVENUE_STATUSES` + `inRange` + `courtFilter`) | cụm đang hoạt động (kể cả 0 ₫) + cụm ngừng có đơn; doanh thu giảm dần rồi theo tên; có `venueId` thì 1 dòng |
| 4 | Doanh thu theo môn | `revenueBySport` (câu mới, cùng file và cùng điều kiện) | môn có đơn + môn đang hoạt động có sân con trong phạm vi (0 ₫) (TL-8); dòng "Tổng" |
| 5 | Lấp đầy theo khung giờ | `computeOccupancy({ from, to, venueId }, db)` tách từ `getOccupancy` | `rate = null` thì ghi chữ "Đóng cửa" và không tính vào trung bình; dòng "Trung bình" = `total.rate`; không có sân đang hoạt động thì ghi 1 dòng chú thích `[Q9]` |
| 6 | Danh sách đơn | `buildBookingWhere` + điều kiện seed (2.8) + `exportBookingSelect` + `toAdminBookingItem(row, viewer)` + `maskEmail`/`hidesContactOf` (vẫn gọi như lưới an toàn; với điều kiện seed thì không còn dòng nào bị che) | 20 cột BR-04 `[Q4]`; trạng thái tiếng Việt `BOOKING_STATUS_LABEL`; `Định kỳ` = "Chuỗi #12 · Buổi 3/8" (`sessionIndex`); `Người huỷ` = "Khách" / "Quản lý <tên>" / "Quản lý" (tài khoản đã xoá) |

`exportBookingSelect` = `adminBookingSelect` + `user.email`, `checkedInAt`, `cancelledAt`, `cancelledBy`, `cancelledById`, `cancelReason`. **Không** lấy `passwordHash`, `tokenVersion`. `userId` chỉ dùng để quyết định che, không ghi ra file (BR-07). SĐT ghi chuỗi nguyên như DB hoặc đã che (`09******12`), không nhóm số.

### 2.7 Thay đổi code dùng chung (giữ hành vi cũ, test cũ phải còn xanh)

| File | Thay đổi |
| --- | --- |
| `admin-dashboard/dashboard.sql.ts` | Thêm tham số cuối `db: DbClient = prisma` cho `dailyRevenue`, `bookedMinutesByHour` (`DbClient = Pick<PrismaClient, "$queryRaw">`, transaction client cũng thoả). `dailyRevenue` thêm `COUNT(*) AS count` (trang tổng quan bỏ qua cột này). Thêm `revenueByVenue`, `revenueBySport`, dùng lại `inRange` / `courtFilter` / `REVENUE_STATUSES`. Cả 4 câu (`dailyRevenue`, `revenueByVenue`, `revenueBySport`, `bookedMinutesByHour`) nhận thêm `userIds: readonly number[] | null = null` → `userFilter(userIds)` = `AND b.user_id IN (…)` hoặc `Prisma.empty` (trang tổng quan truyền `null`, không đổi kết quả) |
| `admin-dashboard/dashboard.service.ts` | Tách `computeOccupancy({ from, to, venueId, userIds }, db)` khỏi `getOccupancy`. `getOccupancy` chỉ tính `occupancyRange(today, range)` rồi gọi hàm này. `courtIdsOfVenue(venueId, db)` export ra |
| `admin-bookings/adminBookings.service.ts` | Tách `buildWhere` thành `buildBookingWhere(filters, viewer, db)` export ra (nhánh khoảng ngày + cụm + trạng thái + `q` có quy tắc demo C-1). `listAdminBookings` gọi lại hàm này. **Không** đưa điều kiện seed vào hàm này: danh sách đơn trên màn hình giữ hành vi C-1 (thấy đơn khách thật, che liên hệ); điều kiện seed chỉ thêm ở service xuất |
| `admin-bookings/adminBookings.schema.ts` | `bookingFilterShape`, `refineBookingFilters(message)` (mục 2.3); export thêm `dateString`, `sortSchema` (đang là hằng nội bộ) |
| `lib/demoViewer.ts` | Hàm thuần `demoUserScope(viewer): readonly number[] | null` → `[...seedUserIds]` khi `isDemo`, ngược lại `null`. Một định nghĩa dùng cho mọi câu đọc của file xuất (cùng `seedUserIds` live-chat TQ-1 dùng) |
| `lib/bookingStatus.ts` | `BOOKING_STATUS_LABEL` ("Chờ xác nhận", "Đã xác nhận", "Đã nhận sân", "Đã huỷ"). Test parity bên web so với nhãn web |
| `middlewares/errorHandler.ts` | Lưới an toàn `headersSent` thì `res.destroy()` |
| `config/rateLimitRelax.ts` | Thêm limiter xuất Excel vào chú thích danh sách được nới |

### 2.8 Quản lý demo chỉ xuất dữ liệu đơn của tài khoản seed (Q5 chốt 2026-12-05)

- "Demo" = `loadDemoViewer(req.user.id).isDemo` (`isDemoAccount`: email trong `DEMO_READONLY_EMAILS`, hoặc tài khoản Quản lý seed khi chế độ demo bật – people BR-12, H-1). Gọi **một lần** đầu service, trong transaction đọc. `DEMO_READONLY_EMAILS` rỗng → `NOT_DEMO`, không thêm câu SQL nào.
- `scope = demoUserScope(viewer)`. Khác `null` thì áp cho **mọi sheet**, nhất quán trong cùng snapshot:
  - **Đếm + danh sách (sheet 6):** `where = { AND: [buildBookingWhere(...).where, { userId: { in: scope } }] }`. Áp sau `q` nên `q` theo tên / email / SĐT chỉ khớp trong đơn của khách seed.
  - **Doanh thu theo ngày / cụm / môn (sheet 2–4):** truyền `userIds = scope` vào câu SQL (`AND b.user_id IN (…)`).
  - **Lấp đầy (sheet 5):** phút đã đặt chỉ cộng đơn của khách seed (`bookedMinutesByHour(…, userIds)`); **sức chứa không đổi** (giờ mở cửa × sân đang hoạt động), nên tỷ lệ của file demo thấp hơn trang Tổng quan.
  - Danh sách cụm / môn với dòng 0 ₫ vẫn theo quy tắc chung (tên cụm, môn không phải dữ liệu cá nhân).
  - **Thông tin (sheet 1):** thêm dòng "Bản demo: chỉ dữ liệu mẫu".
- `scope` rỗng (demo bật nhưng chưa seed) → bỏ qua câu đếm / tổng hợp / lô, trả file đủ 6 sheet với 0 đơn (không sinh `IN ()` sai cú pháp).
- **Hệ quả (đã chấp nhận):** số trong file của tài khoản demo có thể khác trang Tổng quan (trang Tổng quan vẫn tính mọi đơn cho Quản lý demo – admin-dashboard Q11). AC-02.2 / AC-02.3 và test đối chiếu số liệu chỉ chạy với Quản lý **không** phải demo.
- Cột "Số điện thoại" / "Email" của khách seed hiện đủ (đó là dữ liệu mẫu). `hidesContactOf` vẫn được gọi nhưng không còn dòng nào bị che.
- **Cột "Lý do huỷ" (cập nhật sau review bảo mật 2026-12-05):** đơn do Quản lý huỷ mà người huỷ không phải tài khoản seed (kể cả `cancelledById` null) → ô để trống trong file của tài khoản demo, vì lý do đó do Quản lý thật nhập. Đơn do khách huỷ hoặc do tài khoản seed huỷ giữ nguyên.
- `loadDemoViewer(..., db)` nhận client transaction và chạy trong transaction đọc.

## 3. Database

**Không thay đổi schema, không migration.** Chỉ đọc. Các index sẵn có đủ dùng: `bookings(start_at)` cho khoảng ngày và con trỏ; `bookings(court_id, start_at, end_at, status)` khi lọc cụm (`court_id IN (…)`). Test hiệu năng chạy `EXPLAIN` cho câu lô và câu đếm, kiểm không có `type = ALL` trên `bookings`.

Các bảng được đọc (tham khảo):

```mermaid
erDiagram
    users ||--o{ bookings : "đặt"
    courts ||--o{ bookings : "được đặt"
    venues ||--o{ courts : "có"
    sports ||--o{ courts : "môn"
    recurring_bookings ||--o{ bookings : "sinh ra"
    bookings {
        int id PK
        int user_id FK
        int court_id FK
        datetime start_at
        datetime end_at
        decimal total_price
        enum status
        datetime created_at
        datetime checked_in_at
        datetime cancelled_at
        enum cancelled_by
        int cancelled_by_id
        varchar cancel_reason
        int recurring_id FK
    }
    users {
        int id PK
        varchar email
        varchar name
        varchar phone
        enum role
    }
    courts {
        int id PK
        varchar name
        boolean is_active
        int venue_id FK
        int sport_id FK
    }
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
    recurring_bookings {
        int id PK
        date start_date
        int weeks
    }
```

## 4. Frontend

Không có route mới. Không phải trang công khai nên không cần SEO (`/admin` đã `noindex`). Module mới `web/src/features/excel-export/`:

| File | Nội dung |
| --- | --- |
| `download.ts` | `downloadXlsx(url, { signal, onBytes })`, xem 4.1 |
| `use-excel-export.ts` | Trạng thái `idle | running | done | error`, chặn bấm lần 2 (single-flight bằng ref, AC-01.3), `AbortController` huỷ khi unmount, timeout phía client 90 giây (`AbortSignal.any`) |
| `export-button.tsx` | Nút "Xuất Excel" (icon `FileSpreadsheet` + chữ, `min-h-11`), `aria-busy`, vùng `aria-live="polite"`, dòng trạng thái "Đã tải file Excel" có `data-tour="bookings-export-done"` |
| `export-dialog.tsx` | Hộp ở `/admin` (shadcn `Dialog`, RHF + Zod) |
| `periods.ts` | `exportPeriod(key, todayVn)` → `{ from, to }`; có test parity với `api/.../dashboard.periods.ts` (`revenuePeriods`, `occupancyRange`) |
| `errors.ts` | Bảng `error.code` → câu (mục 2.4), dùng `getErrorMessage` |
| `filename.ts` | Đọc `filename*` rồi `filename` từ `Content-Disposition`; nếu không có thì tự dựng theo BR-11 |
| `validation.ts` | Schema form dùng lại câu và giới hạn của API (parity test nạp `exports.schema.ts` như các module khác) |

### 4.1 Cách tải file: `fetch` + stream + `Blob` (không dùng link trực tiếp)

| | Link trực tiếp `<a href download>` | **`fetch` + Blob (chọn)** |
| --- | --- | --- |
| Cookie phiên | tự gửi (cùng domain qua rewrite) | tự gửi (`credentials: "include"`, cùng domain) |
| Lỗi JSON 4xx trước byte đầu | trình duyệt lưu file JSON hoặc chuyển trang, không hiện được câu tiếng Việt | đọc `response.ok` và `Content-Type`; nếu không phải xlsx thì parse `{ error }` → `ApiError` → câu theo mã |
| Trạng thái "Đang tạo file…", toast, `aria-live`, chặn bấm 2 lần | không biết khi nào xong | có |
| Gián đoạn giữa chừng | thanh tải của trình duyệt báo "Lỗi mạng", giao diện không biết | `reader.read()` ném lỗi → "Xuất file bị gián đoạn" (AC-05.4), không lưu gì |
| Bộ nhớ trình duyệt | không | giữ cả file trước khi lưu; 50.000 đơn × 20 cột khoảng 5–8 MB là chấp nhận được |

Các bước của `downloadXlsx`:
1. `fetch(url, { credentials: "include", signal, headers: { Accept: XLSX_MIME } })`. Nếu lỗi mạng hoặc fetch bị reject → `NETWORK_ERROR`.
2. Nếu `!ok` hoặc `Content-Type` không phải XLSX_MIME thì dựng lỗi bằng `readJson` + `isErrorBody` (export từ `lib/api.ts`, không viết lại) rồi ném `ApiError`.
3. Đọc `response.body.getReader()`, gom các chunk `Uint8Array`, gọi `onBytes(total)`. Không có `Content-Length` nên chỉ hiện trạng thái không xác định, không hiện %.
4. Kiểm phần kết thúc zip: 22 byte cuối phải chứa chữ ký EOCD `50 4B 05 06`. Nếu không có thì coi là `INTERRUPTED`.
5. Tạo `new Blob(chunks, { type: XLSX_MIME })`, rồi `URL.createObjectURL`, gắn `<a download={filename}>`, gọi `.click()`, gỡ phần tử, `revokeObjectURL` sau 1 giây.

Huỷ: không có nút "Huỷ" (AC-01.3 chỉ khoá nút). Rời trang thì `abort()` → server nhận `close` → dừng ở lô kế tiếp.

### 4.2 Màn hình

| Màn hình | Đường dẫn | Server / Client | API dùng | Ghi chú (4 trạng thái) |
| --- | --- | --- | --- | --- |
| Đơn đặt sân, thêm nút "Xuất Excel" | `/admin/bookings` | Client (có sẵn) | `GET /api/admin/exports/bookings` với `from`/`to` = `meta.from`/`meta.to` của danh sách đang hiện (khoảng đã điền mặc định), cộng `venueId`, `courtId`, `status`, `q`, `sort` | Nút nằm cạnh "Bộ lọc" ở 375px, trong thanh công cụ ở máy tính. **Khoá** khi danh sách đang tải lần đầu hoặc lỗi (chưa có `meta`), và khi URL có `id` / `recurringId` / `customerId`, kèm gợi ý "Bỏ lọc theo mã đơn / chuỗi để xuất Excel" (`aria-describedby`) `[Q3]` (TL-2). Danh sách rỗng vẫn xuất được `[Q10]` |
| Tổng quan, thêm nút + hộp "Xuất báo cáo Excel" | `/admin` (màn hình chính Figma, không vẽ lại) | Client | như trên với `from`–`to` từ ô Kỳ, `venueId` từ ô Cụm | Nút ở thanh công cụ đầu trang (sau "Làm mới"). Hộp: ô "Kỳ" (Tháng này mặc định / Tháng trước / 7 ngày gần nhất / 30 ngày gần nhất / Tuỳ chọn), hai ô ngày khi chọn Tuỳ chọn, ô "Cụm sân" (dùng lại `venueOptions`). Lỗi theo ô (AC-02.4). Focus vào ô Kỳ khi mở; Esc / "Huỷ" trả focus về nút; 375px toàn chiều ngang. `todayVn` lấy từ `meta.serverTime` của query doanh thu nếu có, không thì lấy đồng hồ máy `[Q1]` |

Trạng thái của nút xuất (dùng chung cho 2 chỗ):

| Trạng thái | Giao diện |
| --- | --- |
| Rảnh | "Xuất Excel" |
| Đang tạo | "Đang tạo file…", có spinner, `disabled`, `aria-busy="true"`; `aria-live` đọc "Đang tạo file Excel" |
| Xong | toast "Đã tải file Excel"; dòng trạng thái nhỏ "Đã tải file Excel lúc HH:mm" (mốc `doneWhen` của bài hướng dẫn); nút mở lại |
| Lỗi | toast lỗi theo mã + nút "Thử lại" trong toast; 401 → `useAuthRedirect`; 403 → `router.refresh()` (như danh sách) |

### 4.3 Bài hướng dẫn "Xuất báo cáo Excel" (ADR-0018, BR-10) `[Q11]`

- `targets.ts`: thêm `bookings-date-range`, `bookings-filters`, `bookings-filter-button`, `bookings-export`, `bookings-export-done`. Đưa `bookings-export` vào `WRITE_TARGETS` (đổi chú thích thành "ghi dữ liệu hoặc gửi request nặng") để `config.test.ts` chặn mọi bước `await-click` vào nút này.
- `routes.ts`: thêm `"/admin/bookings"` vào `RoutePattern` và `TourHref`.
- `config.ts`: `TourId` thêm `"admin-export"`. Bài `{ id: "admin-export", title: "Xuất báo cáo Excel", audiences: ["ADMIN"], version: 1, minutes: 2, startHref: "/admin/bookings", doneWhen: "bookings-export-done" }`, 4 bước đều `kind: "show"`:
  1. `bookings-date-range` (alt `bookings-filter-button`): "Chọn Từ ngày – Đến ngày. File gồm đúng các đơn trong khoảng này, tối đa 92 ngày."
  2. `bookings-filters` (alt `bookings-filter-button`): "Lọc thêm cụm sân, trạng thái hoặc tên khách nếu cần."
  3. `bookings-export`: "Bấm để tải file theo bộ lọc này. Rái Cá không bấm thay bạn."
  4. `target: null`: "File có 6 sheet: thông tin, doanh thu theo ngày / cụm / môn, lấp đầy và danh sách đơn. Số khớp trang Tổng quan."

  Mỗi câu ≤ 160 ký tự. Các số 92 / 6 lấy từ hằng số, có test so lại như các bài khác.
- `data-tour` gắn bằng `tourAttr()`: ô khoảng ngày và khối bộ lọc trong `booking-filter-form.tsx` (layout inline), nút "Bộ lọc" và nút "Xuất Excel" trong `admin-bookings-page.tsx`, dòng trạng thái xong trong `export-button.tsx`. `targets.scan.test.ts` tự bắt khi thiếu.
- Không sửa bộ chạy. Danh sách bài Quản lý thành 3 bài (AC-06.1).

## 5. Rủi ro và cách xử lý

| Rủi ro | Cách xử lý |
| --- | --- |
| Số trong file lệch trang tổng quan | Gọi đúng hàm SQL / tính của admin-dashboard (2.7), không viết công thức mới. Test đối chiếu cùng dữ liệu, cùng `now` (mục 6) |
| Đơn đổi trạng thái trong lúc xuất làm "Thông tin" ≠ số dòng, tổng ≠ danh sách | Một transaction REPEATABLE READ (snapshot), không khoá dòng |
| Giữ kết nối DB tới 60 giây, cạn pool (10) | 1 file / tài khoản, 2 file / hệ thống (503), timeout 60 giây, 10 lần / 15 phút. Mỗi lô chỉ vài ms |
| Bộ nhớ tăng theo số dòng | `WorkbookWriter`, `useSharedStrings: false`, lô 1.000, chờ `drain`. Đo được 17 MB heap / 50.000 dòng × 6 cột; test đo ở mục 6 |
| File thiếu dòng mà trông như đủ | Lỗi sau byte đầu thì `res.destroy()` (không end, không có central directory). Web kiểm EOCD trước khi lưu |
| Lỗi chưa bắt từ `archiver` làm sập tiến trình (đã thấy khi thử: `Unhandled 'error' event`) | `xlsxWriter.ts` luôn gắn `zip.on("error")` + `pipeline(out, res)`. Có test ép lỗi giữa chừng mà tiến trình vẫn sống |
| Công thức độc | Mọi chuỗi ghi `inlineStr` (2.6), không `t="str"`, không `<f>`. Có test XML |
| Lộ dữ liệu khách thật qua file từ tài khoản demo (mật khẩu demo công khai) | Q5: mọi câu đọc của file xuất có `user_id IN (seedUserIds)` khi người xuất là demo (2.8). Test bảo đảm không có id / họ tên / email của khách thật trong cả 6 sheet |
| Số liệu file demo khác trang Tổng quan, người xem tưởng là lỗi | Sheet "Thông tin" ghi "Bản demo: chỉ dữ liệu mẫu"; ghi trong README phần tài khoản demo |
| Múi giờ | Ngày theo `vietnamDateString`; ô ngày giờ dịch +7 giờ (VN không có giờ mùa hè); `24:00` bằng `vnTimes`. Test với `TZ` khác (`process.env.TZ="America/New_York"` trong unit test) |
| Tiền | Cộng bằng `Decimal` trong MySQL / `Prisma.Decimal`, chỉ đổi `number` ở ô cuối, có kiểm giới hạn an toàn |
| Proxy (`next start` / Vercel) nén, gom buffer hoặc cắt kết nối | `no-transform`. Byte đầu đến sau khoảng 1 giây (đếm + tổng hợp) nên không chạm timeout chờ phản hồi của proxy (30 giây) |
| Lỗ hổng gián tiếp của exceljs | override `uuid`, phần còn lại không khai thác được (2.1.1), theo dõi bằng Dependabot |
| Người dùng tự sửa ô chữ bắt đầu bằng `=` | Nằm ngoài kiểm soát của file (giống gõ tay). Sheet "Thông tin" không cần ghi chú; QA ghi nhận |

## 6. Kế hoạch test

**Unit (không DB, chạy trong CI):**
- `exports.schema.test.ts`:
  - thiếu `from` / `to`; `to < from`; 93 ngày; năm 1999 / 2100; `courtId` không có `venueId`;
  - các tham số `id`, `recurringId`, `customerId`, `page` → 400 "Tham số không hỗ trợ khi xuất Excel";
  - câu "Chỉ xuất tối đa 92 ngày một lần";
  - `adminBookingsQuerySchema` cũ không đổi hành vi (test cũ).
- `exports.view.test.ts`:
  - `24:00`; ô ngày nửa đêm UTC; ô ngày giờ +7 giờ (chạy với `TZ=America/New_York`);
  - tiền là số, có numFmt; nhãn trạng thái; "Chuỗi #12 · Buổi 3/8"; người huỷ "Khách" / "Quản lý X" / "Quản lý";
  - tên file BR-11 (slug lạ bị lọc).
- `xlsxWriter.test.ts`: ghi file vào `PassThrough` rồi giải nén bằng `exceljs` reader + đọc XML thô:
  - 6 sheet đúng thứ tự, có `<pane state="frozen">`, `<autoFilter>`, dòng 1 in đậm;
  - **không** có `<f>` và `t="str"` ở mọi sheet;
  - các chuỗi `=HYPERLINK(…)`, `+1+1`, `-2+3`, `@SUM(A1)`, `\t=1`, `\r=1` còn nguyên văn;
  - `docProps/core.xml` có creator và lastModifiedBy cố định, không có email.
- `exports.lock.test.ts`: khoá nhả khi `close` (200, lỗi, client ngắt); trần 2 file → 503.
- Web (Vitest + RTL):
  - `download.test.ts` (giả `fetch`/`ReadableStream`): JSON 422 → `ApiError`; stream lỗi giữa chừng → `INTERRUPTED`; thiếu EOCD → `INTERRUPTED`; đọc tên file từ `filename*`;
  - `export-button.test.tsx`: bấm 2 lần chỉ 1 request, `aria-busy`, khoá khi có `id`;
  - `export-dialog.test.tsx`: lỗi theo ô, focus, Esc;
  - `periods.test.ts` + parity với API;
  - `config.test.ts` / `targets.scan.test.ts` có sẵn tự kiểm bài mới.

**Tích hợp (MySQL thật, Supertest):** dùng một `beforeAll` dựng dữ liệu bằng `createMany` theo lô 5.000; parse response bằng `exceljs` reader.
- `exports.authz.int`: 401; khách / nhân viên 403 và body là JSON (không có byte `PK`); header `no-store, no-transform`, `attachment`, Content-Type.
- `exports.parity.int` (AC-02.2, AC-02.3), chạy với Quản lý **không** phải demo:
  - cố định `now = 2026-12-05 10:00 VN`;
  - gọi `getRevenue` / `GET /api/admin/dashboard/revenue` rồi xuất kỳ tháng này: "Tổng" của sheet 2 = sheet 3 = sheet 4 = `month.amount` / `month.count`, có và không có `venueId`;
  - xuất 7 ngày: từng dòng sheet 5 và "Trung bình" = `GET /occupancy?range=7`;
  - sheet 6: tập id và thứ tự = gom mọi trang `GET /api/admin/bookings` cùng bộ lọc (có `status`, `q`, `sort=start_desc`).
- `exports.filters.int`:
  - `venueId` không có → 404;
  - Quản lý demo (`DEMO_READONLY_EMAILS` giả + tài khoản Quản lý seed theo H-1), dữ liệu có cả khách seed và khách thật:
    - sheet 6 chỉ có đơn của khách seed; quét mọi ô của 6 sheet không có họ tên / email / SĐT / lý do huỷ của khách thật;
    - tổng sheet 2 = sheet 3 = sheet 4 = tổng `total_price` các đơn seed tính tay trong test; phút đã đặt sheet 5 chỉ từ đơn seed, sức chứa bằng của Quản lý thường;
    - `q` = tên / email khách thật → 0 dòng; "Thông tin" có "Bản demo: chỉ dữ liệu mẫu";
    - demo bật nhưng không có tài khoản seed → 200, 0 đơn;
    - cùng dữ liệu, Quản lý thường → đủ mọi đơn, không có dòng ghi chú demo;
  - `GET /api/admin/bookings` của Quản lý demo **không đổi** (vẫn thấy đơn khách thật, liên hệ bị che – test cũ của admin-bookings còn xanh);
  - khoảng rỗng → 200, sheet 2 đủ ngày, mỗi ngày 0.
- `exports.limits.int`:
  - `maxRows: 5` → 422 và không có byte xlsx;
  - limiter nhỏ: lần thứ 11 → 429 `TOO_MANY_REQUESTS`;
  - request 1 giữ stream (đọc chậm bằng `http.get` không tiêu thụ) thì request 2 → 429 `EXPORT_IN_PROGRESS`; sau khi request 1 kết thúc hoặc bị huỷ thì xuất lại được.
- `exports.stream.int`:
  - client huỷ sau byte đầu (`req.destroy()`): số câu lô (đếm qua log query như `dashboard.perf`) dừng tăng, khoá nhả, log `CLIENT_CLOSED`;
  - mock hàm đọc lô ném lỗi ở lô 2: client nhận `ECONNRESET` / `aborted`, file nhận được không mở được, không có JSON lẫn vào, tiến trình vẫn sống, log `INTERRUPTED`;
  - quá thời gian (`timeoutMs: 50` truyền qua factory) → `TIMEOUT`.
- `exports.log.int` (`captureLogs`): đúng các khoá cho phép, không chứa giá trị `q`, họ tên, email, SĐT, lý do.
- `exports.static.test`: mở rộng quét tĩnh của `dashboard.static.test.ts` sang module mới (không `Prisma.raw`, không `$queryRawUnsafe`).

**Hiệu năng và bộ nhớ (không làm CI chậm):**
- **CI** (`exports.perf.int`, mặc định chạy): 10.000 đơn (dựng dữ liệu khoảng 3–5 giây, dùng chung cho file):
  - 1 lần xuất, thời gian < 10 giây (ngưỡng rộng cho máy CI);
  - lấy mẫu `process.memoryUsage().heapUsed` mỗi 100 ms, đỉnh trừ mốc ban đầu < 60 MB;
  - `EXPLAIN` câu lô và câu đếm không có `ALL`.
- **Đo đủ theo AC-05.3** (`RUN_EXPORT_LOAD=1 DEBUG_PERF=1 npx vitest run exports.perf`, bỏ qua bằng `describe.runIf` khi không có biến):
  - MySQL 8.4 cài trên máy, 10.000 đơn: 1 lần khởi động + 5 lần, trung vị ≤ 10 giây;
  - 50.000 đơn: `global.gc` (chạy với `NODE_OPTIONS=--expose-gc`), lấy mẫu `rss` mỗi 50 ms, đỉnh trừ mốc sau gc ≤ 100 MB;
  - trong lúc xuất gọi song song `GET /api/health` 20 lần: mỗi lần < 200 ms.
  - Kết quả ghi vào `progress.md`. Thêm script `test:export-load` vào `api/package.json`.

**E2E (Playwright, `workers: 1`):**
- `excel-export.spec.ts` (chromium):
  - (a) `/admin/bookings?from&to&venueId` → bấm "Xuất Excel" → `page.waitForEvent("download")` → đọc file bằng `exceljs`: 6 tên sheet, số dòng sheet 6 = tổng đơn trang báo, ô "Thành tiền" kiểu số, tên file đúng BR-11;
  - (b) `/admin` → hộp → "7 ngày gần nhất" → tải → "Trung bình" = số "Lấp đầy trung bình" trên trang;
  - (c) URL có `id` → nút khoá kèm gợi ý.
- `guided-tours.spec.ts` (cả 2 project, 375px và máy tính):
  - chạy hết 4 bước bằng "Tiếp";
  - ghi **mọi** request tới `/api/admin/exports` (cả GET) lẫn request ghi: phải bằng 0 suốt bài;
  - sau đó test (đóng vai người dùng) tự bấm "Xuất Excel" → nhận `download` → bài hiện "Bạn làm được rồi!" và danh sách ghi "Đã xem".
- Tổng số lần xuất của E2E khoảng 5 lần / lượt chạy, dưới 10 ngay cả khi không nới limiter.

## 7. Tài liệu API
- `api/src/docs/openapi.routes.ts`: thêm path, các tham số query, response 200 `content: { "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": { schema: { type: "string", format: "binary" } } }`, các lỗi 400/401/403/404/422/429/503. Thêm vào danh sách của `openapi.test.ts`. Chạy `npm run openapi` để cập nhật `docs/api/openapi.json`.
- Postman `docs/api/sports-facility.postman_collection.json`: request "Admin – Xuất Excel" trong thư mục Admin, dùng biến `{{from}}`, `{{to}}`, ghi chú "Send and Download"; ví dụ 422.

## 8. Danh sách task

### Backend
- [ ] BE-1 Thêm `exceljs@4.4.0` (ghim) + override `uuid@11.1.1`. Chạy `npm audit` và ghi kết quả vào PR
- [ ] BE-2 Tách code dùng chung (2.7), gồm `demoUserScope` và tham số `userIds` cho 4 câu SQL dashboard: `buildBookingWhere`, `bookingFilterShape`/`refineBookingFilters`, `computeOccupancy`, `courtIdsOfVenue`, tham số `db` cho các câu SQL dashboard, `dailyRevenue` thêm count. Toàn bộ test admin-bookings / admin-dashboard cũ xanh
- [ ] BE-3 `revenueByVenue`, `revenueBySport` (trong `dashboard.sql.ts`) + unit test SQL tĩnh
- [ ] BE-4 `exports.schema.ts` + unit test
- [ ] BE-5 `exports.view.ts` (hàm thuần: tên file, ô ngày / giờ / tiền, nhãn, các dòng sheet 1–6) + unit test (có `TZ` khác)
- [ ] BE-6 `xlsxWriter.ts` (WorkbookWriter, `textCell` inlineStr, style, freeze, autofilter, `zip.on("error")`, `abort()`) + test đọc lại XML (công thức độc)
- [ ] BE-7 `exports.rateLimit.ts` (relaxedLimit) + `exports.lock.ts` (theo tài khoản + trần 2) + unit test
- [ ] BE-8 `exports.service.ts` (transaction snapshot, đếm, tổng hợp, lô con trỏ, `drain`, `signal`) + controller (header, AbortController 60 giây, xử lý lỗi sau byte đầu, log 1 dòng) + routes + gắn `app.ts` + lưới `headersSent` ở `errorHandler`
- [ ] BE-9 Test tích hợp: authz, parity (Quản lý thường), filters / demo chỉ dữ liệu seed (2.8), limits, stream / gián đoạn, log
- [ ] BE-10 Test hiệu năng: 10.000 đơn trong CI + script `test:export-load` (50.000 đơn, `RUN_EXPORT_LOAD`)
- [ ] BE-11 OpenAPI + `openapi.json` + Postman; cập nhật chú thích `rateLimitRelax.ts`

### Frontend
- [ ] FE-1 Export `readJson` / `isErrorBody` từ `lib/api.ts`; `features/excel-export/download.ts` + `filename.ts` + test
- [ ] FE-2 `use-excel-export.ts` + `errors.ts` + `export-button.tsx` (4 trạng thái, `aria-live`, single-flight, mốc xong) + test
- [ ] FE-3 Gắn nút vào `/admin/bookings` (dùng `meta.from/to`, khoá khi có `id` / `recurringId` / `customerId` hoặc chưa có dữ liệu, cạnh "Bộ lọc" ở 375px)
- [ ] FE-4 `periods.ts` + `validation.ts` (parity với API) + `export-dialog.tsx` + gắn nút ở đầu `/admin` + test
- [ ] FE-5 Bài hướng dẫn: `targets.ts`, `routes.ts`, `config.ts`, `data-tour` cho 5 phần tử
- [ ] FE-6 E2E đọc file bằng `exceljs` nạp từ `api/node_modules` (không thêm devDependency web, xem 2.1); `excel-export.spec.ts` + bài mới trong `guided-tours.spec.ts`
- [ ] FE-7 `npm run lint`, `typecheck`, `test`, `build`, `npm run size` (chunk bài hướng dẫn không tăng quá mức ADR-0018)

## 9. Câu hỏi kỹ thuật (đã chốt 2026-12-05 theo đề xuất)

- [x] **TL-1 – Đường dẫn API:** đề xuất `GET /api/admin/exports/bookings` (module riêng `admin-exports`, chừa chỗ cho các file xuất sau). Phương án khác là `/api/admin/bookings/export`: phải khai báo trước `/:id` và chung router với danh sách.
- [x] **TL-2 – Lọc theo khách (`customerId`, people Q8):** requirements chỉ nói `id` / `recurringId`. Đề xuất coi `customerId` giống hai mã kia: API trả 400, nút khoá với cùng gợi ý, vì bộ lọc này bỏ khoảng ngày.
- [x] **TL-3 – Trần toàn hệ thống:** đề xuất tối đa **2 file đang tạo cùng lúc** → 503 `SERVER_BUSY` "Hệ thống đang bận, vui lòng thử lại", để giữ ít nhất 8/10 kết nối cho đặt sân. Requirements chưa có quy tắc này.
- [x] **TL-4 – Transaction snapshot:** đề xuất dùng (số khớp tuyệt đối, đổi lại giữ 1 kết nối tối đa 60 giây). Không dùng thì đơn mới hoặc huỷ trong lúc xuất có thể làm "Thông tin" lệch số dòng vài đơn.
- [x] **TL-5 – Ô `Bắt đầu` / `Kết thúc` `[Q8]`:** thiết kế theo đề xuất BA (chữ `HH:mm`). Nếu chủ dự án chọn ô ngày giờ thì chỉ sửa `exports.view.ts`, không ảnh hưởng phần khác.
- [x] **TL-6 – Nới limiter khi chạy E2E:** đề xuất **có** (×50, như các limiter tài nguyên khác), còn hành vi 429 kiểm bằng test tích hợp với limiter nhỏ. Nếu muốn coi đây là chốt bảo mật thì không nới; E2E vẫn đủ lượt (khoảng 5 lần / lượt chạy).
- [x] **TL-7 – Tham số `sort`:** đề xuất nhận `start_asc` / `start_desc` để file sắp đúng như màn hình (BR-02 chưa liệt kê).
- [x] **TL-8 – Danh sách môn ở sheet 4:** đề xuất gồm môn có đơn trong khoảng + môn đang hoạt động có ít nhất 1 sân con trong phạm vi (0 ₫), giống quy tắc cụm của sheet 3.
- [x] **TL-9 – Lỗ hổng gián tiếp:** chấp nhận 6 moderate còn lại của exceljs (không khai thác được qua cách dùng, mục 2.1.1) hay tìm thư viện khác? Đề xuất chấp nhận và ghi vào PR. Các thư viện khác hoặc không stream được, hoặc có lỗ hổng nặng hơn. **Chốt: (a) chấp nhận**; lý do, danh sách gói và điều kiện xem lại ghi ở ADR-0019.
- [x] **TL-10 – Q7 (demo chặt hơn):** nếu chọn 3 lần / 15 phút cho tài khoản demo thì `limit` của limiter thành hàm async đọc `loadDemoViewer` (thêm 1 câu SQL mỗi lần xuất, chỉ khi bật chế độ demo). Đề xuất giữ 10 lần cho mọi tài khoản, vì đã có khoá 1 file / tài khoản và trần 2 file / hệ thống. **Chốt: không có giới hạn riêng cho demo.**

## 10. Ghi chú duyệt (2026-12-05)

Chủ dự án duyệt design cùng requirements:
- Q1–Q11, TL-1..TL-10 theo đề xuất, **trừ Q5**.
- **Q5 (đổi):** Quản lý demo chỉ xuất được đơn của tài khoản seed, áp cho mọi sheet (mục 2.8). Hệ quả: số file demo có thể khác trang Tổng quan; sheet "Thông tin" ghi "Bản demo: chỉ dữ liệu mẫu"; test đối chiếu số liệu chạy với Quản lý không phải demo. Đã sửa: mục 1, 2.2, 2.6, 2.7, 2.8 (mới), 5, 6, 8.
- **Q7 / TL-10:** không có giới hạn riêng cho tài khoản demo.
- **TL-9:** chấp nhận 6 lỗ hổng moderate gián tiếp (ADR-0019 chuyển sang Chấp nhận).
