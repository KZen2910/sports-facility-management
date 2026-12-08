# Thiết kế: Nhập sân con và bảng giá từ Excel

- **Slug:** `excel-import`
- **Trạng thái:** Đã duyệt 2026-12-06 cùng [requirements.md](requirements.md) (Q1–Q11, TL-1..TL-12 theo đề xuất)
- **Yêu cầu:** [requirements.md](requirements.md). Q1–Q11 chưa chốt: thiết kế theo **đề xuất của BA**. Chỗ nào đổi khi chủ dự án chọn khác thì ghi `[Qn → …]`
- **Google Doc:** KHÔNG DÙNG
- **Giao diện:** roadmap bước 21 có màn "Nhập Excel (xem trước)" cần **Figma** (mục 5). Kết quả ghi vào [ui-design.md](ui-design.md) sau bước UI/UX
- **ADR:** [ADR-0020](../../adr/0020-doc-xlsx-tai-len-bang-fflate-saxes-trong-bo-nho.md) (mới, nháp). Cập nhật điều kiện (3) của [ADR-0019](../../adr/0019-xuat-excel-stream-exceljs-trong-transaction-snapshot.md)

## 1. Tóm tắt giải pháp

Ba API trong module mới `admin-imports`: **tải file mẫu** (exceljs ghi, dùng lại `xlsxWriter.ts`), **xem trước** (nhận file `.xlsx` thô ≤ 1 MB, đọc bằng `fflate` + `saxes` trong bộ nhớ với giới hạn giải nén 20 MB, kiểm mọi dòng bằng đúng schema / thông báo của pricing và courts, **không ghi DB**) và **xác nhận** (chỉ nhận `previewId`). Bản xem trước (các dòng đã chuẩn hoá, không phải file) lưu **trong bộ nhớ tiến trình** 30 phút, gắn với tài khoản + cụm, dùng **một lần**. Xác nhận chạy **một transaction**: khoá `courts` của cụm theo id tăng dần → `venues FOR SHARE` → `sports FOR SHARE` (ADR-0005), dựng lại kế hoạch bằng **cùng hàm thuần** với dữ liệu sau khoá. Kế hoạch khác lúc xem trước thì trả 409 `IMPORT_STALE`, không ghi gì. Giống thì tạo sân con mới, xoá `price_rules` của các sân bị thay theo khoá chính, rồi chèn khung mới bằng `createRules` sẵn có. Không đổi schema DB.

## 2. Thư viện đọc xlsx (đánh giá lại theo ADR-0019 điều kiện (3))

### 2.1 So sánh

| | exceljs 4.4.0 `xlsx.load` | exceljs `WorkbookReader` | **`fflate` 0.8.3 + `saxes` 6.0.0 (chọn)** | SheetJS 0.20 (CDN) |
| --- | --- | --- | --- | --- |
| Giới hạn byte giải nén | Không có. Giải nén **mọi** entry thành chuỗi | Không có | Tự đếm byte thật, `terminate()` ở 20 MB | Không có |
| Ghi ra đĩa | Không | **Có**: sheet nằm trước `sharedStrings.xml` thì ghi file tạm (gói `tmp`) | Không | Không |
| DOCTYPE / entity | `saxes` không mở rộng, báo lỗi "undefined entity" | như cột trái | Từ chối ngay khi có `DOCTYPE` | tự viết parser |
| Macro, đường dẫn lạ trong zip | Đọc bình thường, không báo | – | Từ chối | – |
| Ô giờ kiểu số | Đổi thành `Date` 1899-12-30 | – | Giữ chuỗi số gốc, tự đổi | – |
| `npm audit` | 6 moderate (đã chấp nhận cho đường ghi) | như cột trái + **đường `unzipper → fstream → rimraf` có dữ liệu ngoài** | **0** | Không theo dõi được (không nằm trên registry) |
| Kích thước | (đã có) | (đã có) | 833 KB + 172 KB + 104 KB (`xmlchars`) | ~7,5 MB |

### 2.2 Số đo trên máy (2026-12-06, Node 24.13)

Thử trong thư mục tạm, không cài vào `api/`, không đụng `node_modules` của repo. File thử: file mẫu thật 50 sân con + 2.000 khung (exceljs ghi, 48 KB) và các file độc dựng bằng `fflate.zipSync`.

| File | exceljs `load` | `fflate` + `saxes` (nguyên mẫu ~150 dòng) |
| --- | --- | --- |
| Mẫu 50 + 2.000 dòng | 85–110 ms, RSS +6 MB | **45–67 ms**, RSS +10–12 MB |
| Bomb 1,0 MB → 960 MB (entry lạ) | 5,3 giây, **RSS +1.130 MB** | 48 ms (entry không cần thì không giải nén) |
| Bomb 254 KB → 200 MB trong sheet | 1,8 giây, RSS +486 MB. `WorkbookReader`: ghi file tạm → `ENOSPC` | **114 ms, RSS +35 MB**, dừng ở 20 MB |
| Billion laughs, XXE `SYSTEM "file:///…"` | lỗi "undefined entity" (an toàn) | từ chối `DOCTYPE` |
| Entry `../../evil.txt` | bỏ qua im lặng | từ chối |
| `xl/vbaProject.bin` | đọc bình thường | từ chối |
| Có mật khẩu (CFB) | lỗi zip | nhận ra bằng 4 byte đầu |
| Công thức có / không có `<v>` | `{formula, result}` / `{formula}` | `"300000"` / biết thiếu kết quả |
| Ô `0.75` định dạng `hh:mm` | `Date` | `"0.75"` → `18:00` |
| XML 19,5 MB toàn ô nhỏ (730.000 ô), `saxes` | – | 330–357 ms. Với trần 60.000 ô thì dừng sau khoảng 30 ms |

`npm audit` thư mục thử: exceljs 4.4.0 + override `uuid` → 6 moderate (giống ADR-0019). `fflate` + `saxes` → **found 0 vulnerabilities**.

### 2.3 Kết luận
Chọn **`fflate` + `saxes`** (ADR-0020 mới, nháp đã viết). Không dùng exceljs để đọc: bomb 1 MB đẩy RSS lên hơn 1 GB, còn bản stream lại ghi dữ liệu tải lên ra đĩa. Cả hai trái BR-02 / AC-05.3. exceljs vẫn dùng để **ghi** (file mẫu) theo ADR-0019. Việc cần làm với ADR-0019 (BE-1): sửa dòng "Xem lại khi (3)" thành "Đã xem lại 2026-12-06 → ADR-0020" và sửa câu "Bước 21 dùng cùng thư viện để đọc" trong phần Hệ quả.

## 3. API

| Method | Đường dẫn | Quyền | Mô tả | User story |
| --- | --- | --- | --- | --- |
| GET | `/api/admin/imports/venues/:venueId/template` | ADMIN (cả demo) | Tải file mẫu điền sẵn dữ liệu của cụm | US-01 |
| POST | `/api/admin/imports/venues/:venueId/preview` | ADMIN (cả demo) | Body là file `.xlsx` thô; trả xem trước, **không ghi** | US-02, US-03, US-05 |
| POST | `/api/admin/imports/confirm` | ADMIN, **không phải demo** `[Q4]` | Body `{ previewId }`; ghi trong 1 transaction | US-04, US-05 |

Không có `[Q1]` một file nhiều cụm. `[Q1 → nhiều cụm]` thì bỏ `:venueId`, thêm cột "Cụm sân" (slug), khoá `courts` của mọi cụm trong một câu id tăng dần rồi `venues` id tăng dần. Đổi mục 3.5, 3.6, 3.7.

### 3.1 Router và middleware (`api/src/modules/admin-imports/`)

Các file trong module: `imports.routes.ts`, `imports.controller.ts`, `imports.service.ts`, `imports.schema.ts`, `xlsxReader.ts` (**file duy nhất** import `fflate` / `saxes`), `imports.cells.ts` (ô → giá trị, thuần), `imports.plan.ts` (kế hoạch + lỗi + cảnh báo, thuần), `imports.template.ts`, `imports.store.ts`, `imports.lock.ts`, `imports.rateLimit.ts`, `imports.messages.ts`. Gắn ở `app.ts` bằng `app.use("/api/admin/imports", adminImportRouter)`.

```
router.use(noStore, requireAuth, requireRole(ADMIN))
GET  /venues/:venueId/template  → validate(venueParamSchema, "params") → controller.template
POST /venues/:venueId/preview   → importLimiter → importLock → startDeadline(10 s) → validate(params)
                                  → readXlsxBody (express.raw 1 MB, inflate: false) → controller.preview
POST /confirm                   → demoReadonly → importLimiter → validate(confirmSchema) → controller.confirm
```

- **Kiểm vai trò trước** limiter, trước khi đọc body và trước `validate` (BR-01). Khách / nhân viên nhận 403, API không đọc byte nào của file.
- `importLimiter`: `createRateLimiter({ windowMs: 15 phút, limit: relaxedLimit(20), keyGenerator: req => "excel-import:user:<id>", message: "Bạn thao tác quá nhanh, vui lòng thử lại sau 15 phút" })`. **Một bộ đếm chung** cho xem trước + xác nhận, đếm mọi kết quả. `NODE_ENV=test` → 1000; test 429 dựng router với limiter nhỏ (`createAdminImportRouter({ limiter, … })`). Có nới khi E2E (TL-7). Vẫn tính chung mức 300 / 15 phút / IP. Tải mẫu không dùng limiter này (file nhỏ, chỉ đọc); chỉ chịu mức chung.
- `importLock`: tối đa **1** lần đọc đang chạy cho mỗi tài khoản → 429 `IMPORT_IN_PROGRESS`; tối đa **2** trên toàn hệ thống → 503 `SERVER_BUSY` (TL-8). Dựng theo mẫu `exports.lock.ts` (nhả trong `finally` của controller, request đóng trước khi tới khoá thì không lấy khoá).
- `demoReadonly = createDemoReadonlyGuard(env.DEMO_READONLY_EMAILS, "Tài khoản demo chỉ xem trước được, không nhập dữ liệu")`. Chỉ gắn cho `/confirm`, **trước** limiter / validate `[Q4]`. `[Q4 → cho demo nhập]` thì bỏ guard. `[Q4 → chỉ nhập vào cụm seed]` thì guard đổi thành kiểm `venueId` trong service.
- `readXlsxBody` = `express.raw({ type: XLSX_MIME, limit: "1mb" })` bọc thêm phần đổi lỗi: lỗi 413 của body-parser (đã kiểm `Content-Length` trước khi đọc, và đếm byte khi chunked) → 413 `IMPORT_FILE_TOO_LARGE`. `Content-Type` khác `XLSX_MIME` → body không được đọc → 415 `IMPORT_NOT_XLSX`. Body không bao giờ ghi ra đĩa.
- **Hạn 10 giây tính từ lúc lấy khoá đọc** (middleware `startDeadline`, `imports.deadline.ts`), không phải từ lúc controller chạy: thời gian chờ body nằm trong hạn, controller chỉ nhận phần còn lại. Body chưa xong khi hết hạn (client gửi chậm giữ khoá) → trả 422 `IMPORT_UNREADABLE` (log `result: TIMEOUT`), `Connection: close`, rồi `req.destroy()`; khoá nhả khi response đóng. Không thêm mã lỗi mới.
- `express.raw` đặt `inflate: false`: body có `Content-Encoding` (gzip, deflate, br) → 415 `IMPORT_NOT_XLSX`, không giải nén (xlsx vốn đã là zip; nén thêm chỉ để qua mặt trần 1 MB).
- `drainThenFail` (rút nốt body trong tối đa 2 giây trước khi trả 403 / 415 / 413 / 429...) chỉ chạy với request đã đăng nhập; 401 trả ngay.

### 3.2 Upload: gửi file thô, không dùng multipart (TL-1)

Repo **chưa có** thư viện multipart trong `dependencies`. `formidable` trong `api/node_modules` chỉ là phụ thuộc gián tiếp của `supertest` (dev). Đề xuất: web gửi `fetch(url, { method: "POST", body: file, headers: { "Content-Type": XLSX_MIME } })`. Lý do:
- Không thêm gói nào. `express.raw` (body-parser có sẵn trong Express 5) chặn kích thước ở tầng nhận.
- Không có tên file gốc đi vào API, nên không có gì để lỡ ghi log (AC-05.5).
- Một route, một file: multipart không đem lại gì thêm.

Next rewrites `/api/*` → API: 1 MB nằm dưới giới hạn body mặc định của proxy Next (10 MB). FE-1 thử với file 1 MB qua `next start`.

### 3.3 `GET /api/admin/imports/venues/:venueId/template`

- **Params:** `venueId` dùng `idParamSchema`-style (`z.coerce.number().int().positive().max(MAX_INT_ID)`).
- **200:** file `mau-nhap_<slug>.xlsx`. Header giống excel-export 2.4 (`Content-Disposition` có `filename*`, `Cache-Control: no-store, no-transform`) và có thêm `Content-Length`. File nhỏ (≤ ~100 KB) nên ghi bằng `createXlsxWriter` vào bộ đệm rồi `res.send`. Nhờ vậy mọi lỗi vẫn là JSON, không cần `destroy`.
- **Nội dung (BR-03, AC-01.x):**
  - Sheet **Hướng dẫn**: quy tắc BR-04..BR-07 bằng tiếng Việt, có câu "Xoá hết dòng của một sân con trong sheet Bảng giá = **giữ nguyên** bảng giá của sân đó, không phải xoá". Cụm, giờ mở cửa, "Tạo lúc dd/MM/yyyy HH:mm". Cột F "Môn đang hoạt động" là nguồn cho danh sách chọn.
  - Sheet **Sân con**: `Tên sân con | Môn`. Có mọi sân con của cụm (kể cả đang ngừng), sắp `Intl.Collator("vi", { numeric: true })`.
  - Sheet **Bảng giá**: `Sân con | Thứ | Bắt đầu | Kết thúc | Giá mỗi giờ (₫)`. Có mọi khung, sắp sân → Thứ 2..Chủ nhật → giờ bắt đầu `[Q6]`.
  - Danh sách chọn (data validation, TL-9): "Môn" → `'Hướng dẫn'!$F$2:$F$<n>`. "Thứ" → danh sách cố định `"Thứ 2,…,Chủ nhật"`. "Sân con" (Bảng giá) → `'Sân con'!$A$2:$A$51`, nên sân mới gõ ở sheet Sân con cũng có trong danh sách. Không thêm sheet thứ 4.
  - Kiểu ô: mọi chữ ghi bằng `textCell` (inlineStr, chống công thức độc – excel-export BR-06, AC-01.3). Cột C–D định dạng `@` (chữ) để gõ `24:00` không bị đổi. Cột E là số, `#,##0 "₫"`. Dòng 1 in đậm, cố định.
  - Cụm chưa có sân con (AC-01.4): mỗi sheet 1 dòng ví dụ, tên sân `Sân ví dụ – xoá dòng này` (hằng `EXAMPLE_COURT_NAME`). Khi nhập mà còn tên này → lỗi dòng "Dòng ví dụ, vui lòng xoá trước khi nhập".
- `[Q6 → có thêm mẫu trống]` thì thêm query `?blank=1`.
- **Lỗi:** 404 `VENUE_NOT_FOUND`; 401 / 403 như 3.7.
- BE-4 kiểm `WorksheetWriter` của exceljs ghi được `dataValidations` tham chiếu sheet khác (mã nguồn có `DataValidationsXform`). Không được thì thay bằng danh sách cố định, giới hạn 255 ký tự (Môn, Thứ), còn cột "Sân con" thì không có danh sách chọn.

### 3.4 `POST /api/admin/imports/venues/:venueId/preview`

- **Body:** byte của file, `Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`, ≤ 1 MB.
- **Xử lý** (service `previewImport(userId, venueId, buf, now, signal)`):
  1. `readXlsx(buf, { signal })` (3.6) → `ParsedFile { courtRows, priceRows }` hoặc ném `ImportFileError(code)`. Hạn **10 giây** (AbortController, kiểm giữa các khúc).
  2. Đọc DB, **không transaction, không khoá** (`loadVenueState(db, venueId)`):
     - cụm (`id, name, slug, openTime, closeTime, isActive`); không có → 404;
     - mọi sân con của cụm (`id, name, sportId, isActive`) và mọi môn (`id, name, isActive`);
     - `price_rules` của mọi sân trong cụm;
     - số đơn sắp tới của từng sân (`courtBookingCounts`).
  3. `buildPlan(parsed, state)` (thuần, 3.6) → `{ errors, warnings, courts, summary, planKey }`.
  4. Không lỗi và có ít nhất 1 thay đổi → `store.put(userId, { venueId, parsed, planKey })` → `previewId`. Mỗi tài khoản chỉ giữ **bản mới nhất**: tải file khác thì bản cũ bị xoá (AC-02.4).
- **200** (cả khi có lỗi dòng – TL-10):

```ts
{ data: {
  previewId: string | null,          // null khi có lỗi dòng hoặc không có thay đổi nào
  expiresAt: string | null,          // ISO, now + 30 phút [Q9]
  venue: { id, name, slug, openTime, closeTime, isActive },
  summary: { courtsCreated, courtsReplaced, rulesWritten, courtsUnchanged, errorCount, warningCount },
  courts: Array<{
    name: string, sportName: string, isActive: boolean,
    status: "NEW" | "REPLACE" | "UNCHANGED",
    ruleCountBefore: number, ruleCountAfter: number, upcomingBookingCount: number,
    days: Array<{ dayOfWeek: 0..6, rules: { startTime, endTime, pricePerHour: string }[],
                  gaps: { startTime, endTime }[] }>   // chỉ với NEW / REPLACE
  }>,
  errors: Array<{ sheet: "Sân con" | "Bảng giá", row: number, column: string | null, message: string }>,
  errorsTruncated: number,           // số lỗi không trả (giữ 500 lỗi đầu, BR-05)
  warnings: Array<{ courtName: string, dayOfWeek: number | null,
                    code: "PRICE_GAP" | "DAY_EMPTIED" | "COURT_INACTIVE" | "VENUE_INACTIVE" | "UPCOMING_BOOKINGS",
                    message: string }>,
  readOnly: boolean                  // true khi người gọi là tài khoản demo; có cả khi previewId = null
} }
```

  - `readOnly`: thêm 2026-12-08 sau khi FE phát hiện thiếu. `true` khi người gọi là tài khoản demo, tính bằng cùng hàm kiểm `createDemoCheck` với `demoReadonly` của confirm (`isDemoAccount` + `DEMO_READONLY_EMAILS`); web dùng cờ này để hiện "Bản demo: chỉ xem trước". Không đổi confirm (vẫn 403 `DEMO_ACCOUNT_READONLY`).
  - `pricePerHour` là chuỗi Decimal (như pricing TL-9). `courts` sắp theo tên (`Intl.Collator vi numeric`); thứ tự này không cần khớp với file.
  - `errorCount` = số **dòng** có lỗi (khớp câu "Có N dòng lỗi"). `errors` liệt kê từng lỗi (một dòng có thể có nhiều lỗi).

### 3.5 `POST /api/admin/imports/confirm`

- **Body (Zod):** `{ previewId: z.string().regex(/^[A-Za-z0-9_-]{22}$/) }` (`randomBytes(16)` mã hoá base64url). `.strict()`: không nhận lại dữ liệu từ trình duyệt (BR-08).
- **200:** `{ data: { venueId, courtsCreated, courtsReplaced, rulesWritten } }`.
- **Store (`imports.store.ts`, TL-2):** `Map<previewId, Entry>`, `Entry = { userId, venueId, parsed, planKey, expiresAt, state: "READY" | "IN_FLIGHT" }`.
  - `take(previewId, userId)`: chỉ nhận khi entry tồn tại, chưa hết hạn, đúng `userId` và đang `READY`. Khi đó đổi sang `IN_FLIGHT` (đồng bộ, không `await` ở giữa, nên 2 request song song chỉ 1 request qua).
  - Không có / hết hạn / của người khác → 410 `IMPORT_PREVIEW_EXPIRED`, cùng một câu để không dò được token của người khác. Đang `IN_FLIGHT` → 409 `IMPORT_IN_PROGRESS`.
  - Ghi xong → xoá entry (AC-04.5: xác nhận lại → 410). `IMPORT_STALE` → xoá. `SERVER_BUSY` / lỗi 500 → trả về `READY` để bấm thử lại khi còn hạn.
  - Trần 50 entry toàn hệ thống (đầy thì bỏ bản cũ nhất). Dọn hết hạn bằng `setInterval(…).unref()` mỗi phút. Khởi động lại API → mất hết → 410 (chấp nhận).
- **Transaction** (`withDeadlockRetry(…, { label: "import.confirm" })` + `LOCKING_TX_OPTIONS`):
  0. Ngoài transaction: `draftIds` = id sân con của cụm (đọc thường). Không quyết định gì dựa trên bản này.
  1. **Câu đầu tiên:** `SELECT id FROM courts WHERE id IN (draftIds) ORDER BY id FOR UPDATE`. Khoá theo khoá chính, id tăng dần, giống `lockCourtsById` của copy-courts. Không khoá qua index `venue_id` vì index đó khoá theo thứ tự tên, khác thứ tự id của copy-courts nên có thể deadlock. Cụm chưa có sân thì bỏ câu này.
  2. `SELECT id, open_time, close_time, is_active FROM venues WHERE id = ? FOR SHARE`.
  3. `SELECT id, name, is_active FROM sports WHERE id IN (môn của sân mới) ORDER BY id FOR SHARE`. Khoá các môn cần dùng để lệnh ngừng môn phải chờ, giống `lockSelectableSport`.
  4. Đọc thường (snapshot tạo **sau** khoá): sân con của cụm, môn, `price_rules` của các sân trong cụm → `state`. `buildPlan(entry.parsed, state)`. Có lỗi **hoặc** `planKey` khác `entry.planKey` → 409 `IMPORT_STALE`.
  5. Tạo sân con mới: `tx.court.createMany` rồi đọc lại id theo `(venueId, name IN …)`. Gặp P2002 (`courts_venue_id_name_key`, có người vừa tạo cùng tên) → 409 `IMPORT_STALE`.
  6. `deleteRulesByPk(tx, { courtId: { in: idsBịThay } })` rồi `createRules(tx, mọi khung của sân REPLACE + NEW)`. Hai hàm này chuyển từ `pricing.service.ts` sang `pricing.write.ts` để dùng chung (chia lô 2.000, `INSERT` nhiều dòng có tham số).
  7. Sau commit: `publishSlots({ kind: "venue", venueId })` (giống thêm sân con / sửa giá, BR-09). Trang công khai ISR tự làm mới theo `revalidate` (ADR-0006), không cần thêm gì.
- **`planKey`** = SHA-256 của JSON chuẩn hoá gồm:
  - giờ mở cửa;
  - danh sách sân con của cụm `(id, name, sportId)` sắp theo id;
  - các sân sẽ tạo `(name, sportId)`;
  - với mỗi sân REPLACE: `(courtId, khung cũ (id, ngày, giờ, giá), khung mới)`.

  Đơn đặt mới hay sân đổi trạng thái chỉ đổi **cảnh báo**, không có trong khoá, nên không gây 409. Có người sửa bảng giá của sân sắp bị thay → 409 (TL-3).
- **Thời gian giữ khoá:** tối đa 50 sân + xoá / chèn 2.000 dòng. Copy-courts đã đo 16.800 dòng ≈ 0,5 giây, nên trường hợp này dưới xa ngưỡng 2,5 giây; có test hiệu năng (mục 7).
- **Đặt sân song song (AC-04.6):** đặt sân khoá cùng dòng `courts` `FOR UPDATE` rồi mới đọc giá (ADR-0005). Đơn commit trước khi nhập nhận giá cũ, sau thì giá mới.

### 3.6 Đọc file và kiểm dữ liệu

**`xlsxReader.ts` (ADR-0020), kiểm theo thứ tự, dừng ở lỗi cấp file đầu tiên:**

| Kiểm | Lỗi |
| --- | --- |
| Body rỗng, `Content-Type` sai, 4 byte đầu không phải `PK\x03\x04` | 415 `IMPORT_NOT_XLSX` |
| 4 byte đầu `D0 CF 11 E0` (có mật khẩu hoặc `.xls`) | 422 `IMPORT_UNREADABLE` |
| > 200 entry; tên entry có `..`, `\`, bắt đầu bằng `/` | 422 `IMPORT_UNREADABLE` |
| Có `xl/vbaProject.bin` hoặc content type `macroEnabled` / `template` | 415 `IMPORT_NOT_XLSX` |
| Có `xl/externalLinks/` | 422 `IMPORT_TEMPLATE_MISMATCH` |
| Chỉ giải nén 5 loại entry (mục 2); tổng byte giải nén thật > 20 MB | 413 `IMPORT_FILE_TOO_LARGE` |
| Zip hỏng, UTF-8 sai, XML sai, có `DOCTYPE`, shared string > 32.767 ký tự, `<row r>` không tăng ngặt (trùng / lùi), quá 10 giây (kể cả chờ body) | 422 `IMPORT_UNREADABLE` |
| `workbook.xml` > 10 sheet | 413 `IMPORT_FILE_TOO_LARGE` |
| Thiếu sheet "Sân con" **và** "Bảng giá" (so tên sau NFC); `Target` của rels ra ngoài `xl/` hoặc đường dẫn sheet không khớp `^xl/worksheets/[^/]+\.xml$`; tiêu đề dòng 1 sai (so sau NFC + trim, không phân biệt hoa thường; bỏ qua cột sau E) | 422 `IMPORT_TEMPLATE_MISMATCH` |
| > 50 dòng sân con hoặc > 2.000 dòng giá **có dữ liệu**; > 60.000 thẻ `<c>` mỗi sheet (dừng sớm) | 422 `IMPORT_TOO_MANY_ROWS` |
| Hai sheet không có dòng dữ liệu nào | 422 `IMPORT_EMPTY` |

- Thiếu **một** trong hai sheet: vẫn đọc được (ví dụ chỉ có "Bảng giá" để sửa giá). Requirements chỉ coi "thiếu cả hai" là sai mẫu. Xem TL-11.
- Phân tích theo khúc 256 KB, nhả event loop bằng `setImmediate` giữa các khúc. Đo được: XML 19,5 MB tệ nhất mất khoảng 350 ms nếu không có trần ô; có trần 60.000 ô thì vài chục ms. Không cần `worker_threads` (TL-6).
- Tên phần tử bỏ tiền tố namespace (`x:c` → `c`), nên đọc được cả Strict OOXML. Ô không có thuộc tính `r` thì lấy theo vị trí; dòng không có `r` thì đếm tiếp. Dòng ẩn vẫn đọc. Dòng mà A–E đều trống thì bỏ qua.

**Ô → giá trị (`imports.cells.ts`, thuần):**

| Kiểu ô (`t`) | Cách đọc |
| --- | --- |
| `s` | shared string (ghép mọi `<t>` của `<si>`, bỏ `<rPh>`) |
| `inlineStr` | `<is><t>` |
| `str` (kết quả công thức dạng chữ) | `<v>` |
| `n` / không có | **chuỗi số gốc** trong `<v>`, không `parseFloat` |
| `b`, `e`, `d` | lỗi dòng: "Ô có kiểu dữ liệu không hợp lệ" (`e` = "Ô có lỗi công thức (#N/A…), vui lòng sửa trong Excel") |
| có `<f>` mà không có `<v>` | lỗi dòng "Ô chứa công thức chưa có kết quả, vui lòng dán dạng giá trị (Paste Values)" `[Q7]` |

- Chữ: NFC + trim; > 1.000 ký tự → "Ô quá dài (tối đa 1.000 ký tự)".
- **Giờ** (cột C, D): ô chữ `H:mm` / `HH:mm` → đệm 2 chữ số. Ô số `x` trong `[0, 1]` → `x × 1440` phải cách số nguyên < 1e-6 → `HH:mm`; riêng `1` ở cột "Kết thúc" → `24:00`. Kết quả đưa vào `START_TIME_PATTERN` / `END_TIME_PATTERN` / kiểm "kết thúc sau bắt đầu" của `ruleSchema` (cùng câu: "Giờ phải là mốc 00 hoặc 30 phút", "Giờ kết thúc phải sau giờ bắt đầu").
- **Giá** (cột E) `[Q8]`: chỉ nhận ô số. Ô chữ → "Giá phải là ô số"; ô trống → "Vui lòng nhập giá". Chuỗi số gốc → `new Prisma.Decimal(text)`. Không nguyên, < 10.000, > 10.000.000 hoặc không chia hết cho 1.000 → `PRICING_MESSAGES.priceRange`. Ghi DB bằng chính `Decimal` đó, không đi qua `Float`. `[Q8 → nhận chữ]` thì `parsePriceCell` nhận thêm chữ khớp `^\d{1,3}([.\s]\d{3})*\s*₫?$`.
- **Thứ:** NFC + trim + không phân biệt hoa thường: `Thứ 2..Thứ 7` → 1..6, `Chủ nhật` → 0. Sai → "Thứ phải là Thứ 2 … Thứ 7 hoặc Chủ nhật".

**Kế hoạch (`imports.plan.ts`, thuần – dùng cho cả xem trước lẫn xác nhận):**
- **Khoá tên sân:** `nameKey` = NFC + trim + `toLocaleLowerCase("vi")`. `foldKey` = `nameKey` bỏ dấu (NFD, bỏ `\p{M}`, `đ` → `d`), xấp xỉ collation `utf8mb4_unicode_ci` của cột `courts.name` (TL-5).
- **Sheet "Sân con":**
  - tên kiểm bằng `courtSchema.shape.name` (`nfcText(1, 50)`, `COURT_MESSAGES`);
  - hai dòng cùng `foldKey` → **cả hai** "Tên sân con bị trùng với dòng N";
  - khớp `nameKey` với sân trong DB: cùng môn → giữ nguyên; khác môn → "Sân con đã có với môn X; đổi môn ở trang Cụm sân";
  - chỉ khớp `foldKey` (khác dấu) → "Tên sân con gần trùng với 'Sân 1' đã có trong cụm, hãy ghi đúng tên" (TL-5);
  - tên mới → môn phải có (so tên môn không phân biệt hoa thường) → "Không tìm thấy môn 'Tenis'". Môn đang ngừng → "Môn này đang ngừng hoạt động" (cùng câu `SPORT_INACTIVE`);
  - `EXAMPLE_COURT_NAME` → "Dòng ví dụ, vui lòng xoá trước khi nhập".
- **Sheet "Bảng giá":**
  - "Sân con" phải là sân trong DB (khớp `nameKey`) hoặc tên ở sheet "Sân con" (kể cả dòng đang lỗi, để không báo lỗi dây chuyền). Không thì "Không tìm thấy sân con 'Sân 9' trong cụm hoặc trong sheet Sân con";
  - từng dòng kiểm như trên;
  - rồi theo (sân, thứ): > 48 khung → `rulesMax` trên mọi dòng của ngày đó; chồng nhau → **mọi cặp**, mỗi dòng nêu dòng kia ("Khung giờ bị chồng với dòng 9"); **mỗi thông báo liệt kê tối đa 5 dòng**, phần còn lại ghi "và X dòng khác"; nhóm (sân, thứ) > 48 khung chỉ báo `rulesMax`, **không kiểm cặp** (số cặp tăng bậc 2, từng gây ~1,4 s và phản hồi ~5,5 MB). Số ô dạng số dài hơn 40 ký tự bị coi là không hợp lệ trước khi chạy regex (chống ReDoS). Dùng hàm mới `findAllOverlaps(slots)` trong `pricing.calc.ts` (quét theo giờ bắt đầu, dùng `overlaps`). Khung ngoài giờ mở cửa → `withinHoursMessage(open, close)` (chuyển từ `pricing.service.ts` sang `pricing.calc.ts` để dùng chung).
- **Quyết định theo sân (BR-07 `[Q3]`):**
  - sân có ≥ 1 dòng giá → bảng giá mới = đúng các dòng đó cho cả 7 ngày. Nếu **trùng hệt** bảng giá hiện tại (cùng tập (ngày, giờ, giá)) thì là `UNCHANGED`, không ghi (TL-4); khác thì là `REPLACE`;
  - sân mới → `NEW` (có thể có 0 khung);
  - sân không có dòng giá → `UNCHANGED`.

  `[Q3 → (a) thay theo ngày]`: chỉ xoá / ghi các ngày có dòng, đổi `planKey` + bước 6 theo `(courtId, dayOfWeek)` (vẫn xoá theo khoá chính). `[Q3 → (b) chỉ thêm]`: thêm kiểm chồng với khung DB, không xoá. `[Q3 → (c) cả cụm]`: mọi sân của cụm thành REPLACE.
- **Cảnh báo (không chặn, AC-02.2):**
  - `PRICE_GAP`: `findGaps` theo giờ mở cửa hiện tại, từng ngày của sân NEW / REPLACE;
  - `DAY_EMPTIED`: ngày đang có khung mà bản mới không còn khung nào;
  - `COURT_INACTIVE` / `VENUE_INACTIVE` (pricing BR-11);
  - `UPCOMING_BOOKINGS`: "Sân 1 có 5 đơn sắp tới, giữ nguyên giá đã đặt".
- **Không có thay đổi nào** (mọi sân `UNCHANGED`, không có sân mới): `previewId: null`, web hiện "File không có thay đổi nào so với dữ liệu hiện tại".

### 3.7 Mã lỗi

| HTTP | `error.code` | Khi nào | Thông báo hiển thị (web) |
| --- | --- | --- | --- |
| 400 | `BAD_REQUEST` | `venueId` / `previewId` sai định dạng | "Không nhập được, vui lòng thử lại" (đường dẫn sai: "Không tìm thấy cụm sân") |
| 401 | `UNAUTHORIZED` / `SESSION_EXPIRED` | Chưa đăng nhập / hết phiên | Chuyển `/login?next=<URL>` |
| 403 | `FORBIDDEN` | Khách, Nhân viên | "Bạn không có quyền thực hiện thao tác này" |
| 403 | `DEMO_ACCOUNT_READONLY` | Quản lý demo bấm xác nhận `[Q4]` | "Tài khoản demo chỉ xem trước được, không nhập dữ liệu" |
| 404 | `VENUE_NOT_FOUND` | Cụm không có | "Không tìm thấy cụm sân" |
| 409 | `IMPORT_STALE` | Dữ liệu sau khoá khác lúc xem trước; tên trùng khi tạo | "Dữ liệu đã thay đổi từ lúc xem trước, vui lòng tải lại file để xem trước lần nữa" |
| 409 | `IMPORT_IN_PROGRESS` | Bản xem trước đang được ghi (bấm 2 lần) | Không hiện (nút đã khoá); nếu lọt thì "Đang nhập, vui lòng chờ" |
| 410 | `IMPORT_PREVIEW_EXPIRED` | Hết 30 phút / đã dùng / không phải của mình / API khởi động lại | "Bản xem trước đã hết hạn, vui lòng tải lại file" |
| 413 | `IMPORT_FILE_TOO_LARGE` | > 1 MB, > 20 MB giải nén, > 10 sheet | "File quá lớn (tối đa 1 MB)" |
| 415 | `IMPORT_NOT_XLSX` | Không phải xlsx thật, `.xlsm` / macro | "Chỉ nhận file .xlsx theo mẫu" |
| 422 | `IMPORT_UNREADABLE` | Hỏng, có mật khẩu, XML lạ, quá 10 giây | "Không đọc được file, vui lòng lưu lại bằng Excel rồi thử lại" |
| 422 | `IMPORT_TEMPLATE_MISMATCH` | Sai mẫu | "File không đúng mẫu, vui lòng tải file mẫu mới" |
| 422 | `IMPORT_TOO_MANY_ROWS` | Quá số dòng | "File có quá nhiều dòng (tối đa 50 sân con, 2.000 khung giá)" |
| 422 | `IMPORT_EMPTY` | Không có dòng dữ liệu | "File không có dữ liệu để nhập" |
| 429 | `TOO_MANY_REQUESTS` | > 20 lần / 15 phút / tài khoản | "Bạn thao tác quá nhanh, vui lòng thử lại sau 15 phút" |
| 429 | `IMPORT_IN_PROGRESS` | Tài khoản đang có 1 file đang đọc | "Đang đọc một file khác, vui lòng chờ" |
| 503 | `SERVER_BUSY` | 2 file đang đọc trên toàn hệ thống; hết lượt deadlock, 1205, P2028 | "Máy chủ đang bận, vui lòng thử lại" |
| 500 | `INTERNAL_ERROR` | Khác | "Không nhập được, vui lòng thử lại" |

Lỗi dòng không phải mã HTTP: trả trong `errors` của 200 (3.4). Câu "Có N dòng lỗi, chưa nhập được. Sửa trong Excel rồi tải lại file" do web dựng từ `summary.errorCount`.

### 3.8 Luồng xử lý

```mermaid
sequenceDiagram
    participant C as Client (web)
    participant A as API
    participant S as Store (bộ nhớ)
    participant D as MySQL
    C->>A: POST /imports/venues/:id/preview (byte xlsx)
    Note over A: noStore → requireAuth → requireRole(ADMIN)<br/>→ limiter 20/15' → khoá đọc → validate → express.raw 1 MB
    alt Sai quyền / vượt lượt / quá 1 MB / không phải xlsx
        A-->>C: 401 / 403 / 429 / 413 / 415 JSON (chưa đọc file)
    else
        A->>A: readXlsx: 4 byte đầu, entry, giải nén ≤ 20 MB, saxes (từ chối DOCTYPE), ≤ 10 giây
        alt Lỗi cấp file
            A-->>C: 413 / 415 / 422 IMPORT_* JSON
        else Đọc được
            A->>D: SELECT cụm, sân con, môn, price_rules, số đơn sắp tới (không khoá)
            A->>A: buildPlan (thuần) → lỗi dòng, cảnh báo, planKey
            opt Không lỗi và có thay đổi
                A->>S: put(userId → previewId, parsed, planKey, hết hạn 30')
            end
            A-->>C: 200 { previewId | null, summary, courts, errors, warnings }
        end
    end
    C->>A: POST /imports/confirm { previewId }
    Note over A: requireRole(ADMIN) → demoReadonly → limiter → validate
    A->>S: take(previewId, userId) → IN_FLIGHT
    alt Không có / hết hạn / của người khác
        A-->>C: 410 IMPORT_PREVIEW_EXPIRED
    else Đang ghi
        A-->>C: 409 IMPORT_IN_PROGRESS
    else READY
        A->>D: BEGIN
        A->>D: SELECT id FROM courts WHERE id IN (…) ORDER BY id FOR UPDATE
        A->>D: SELECT … FROM venues WHERE id = ? FOR SHARE
        A->>D: SELECT … FROM sports WHERE id IN (…) ORDER BY id FOR SHARE
        A->>D: Đọc sân con, môn, price_rules (snapshot sau khoá)
        A->>A: buildPlan lại, so planKey
        alt Có lỗi hoặc planKey khác
            A->>D: ROLLBACK
            A->>S: xoá entry
            A-->>C: 409 IMPORT_STALE
        else Khớp
            A->>D: INSERT courts mới (P2002 → ROLLBACK, 409 IMPORT_STALE)
            A->>D: DELETE price_rules WHERE id IN (…) (theo khoá chính, lô 2.000)
            A->>D: INSERT price_rules … (lô 2.000)
            alt Deadlock (thử lại ≤ 3) hết lượt / 1205 / P2028
                A->>D: ROLLBACK
                A->>S: trả về READY
                A-->>C: 503 SERVER_BUSY
            else
                A->>D: COMMIT
                A->>S: xoá entry
                A->>A: publishSlots(venue)
                A-->>C: 200 { courtsCreated, courtsReplaced, rulesWritten }
            end
        end
    end
```

### 3.9 Code dùng chung (giữ hành vi cũ, test cũ phải còn xanh)

| File | Thay đổi |
| --- | --- |
| `pricing/pricing.write.ts` (mới) | Chuyển `deleteRulesByPk`, `createRules`, `WRITE_CHUNK`, `lockCourtsById`, `lockVenuesById` từ `pricing.service.ts` ra, export. `pricing.service.ts` import lại |
| `pricing/pricing.calc.ts` | Thêm `findAllOverlaps(slots) → [i, j][]` (mọi cặp); chuyển `withinHoursMessage` / `hoursText` vào đây |
| `courts/court.service.ts` | Export câu `SPORT_INACTIVE_MESSAGE`, `COURT_NAME_INDEX` |
| `admin-exports/xlsxWriter.ts` | `SheetData` thêm tuỳ chọn `dataValidations`, `columns[].numFmt` (`@`); thêm `writeXlsxToBuffer(build)` cho file nhỏ. Vẫn là file duy nhất import exceljs |
| `admin-exports/exports.lock.ts` | Tổng quát thành `createInFlightLock({ perUser: 1, global: 2, code, message })` để import dùng lại (giữ test cũ) |
| `config/rateLimitRelax.ts` | Thêm limiter nhập Excel vào chú thích danh sách được nới (TL-7) |
| `api/package.json` | `"fflate": "0.8.3"`, `"saxes": "6.0.0"` (ghim chính xác) |

### 3.10 Log (AC-05.5)
`logger.info({ event: "excel_import", phase: "preview" | "confirm", userId, venueId, bytes, courtRows, priceRows, errorRows, courtsCreated, courtsReplaced, rulesWritten, ms, result })`. `result` ∈ `OK | ROW_ERRORS | NO_CHANGES | NOT_XLSX | TOO_LARGE | UNREADABLE | TEMPLATE_MISMATCH | TOO_MANY_ROWS | EMPTY | TIMEOUT | STALE | EXPIRED | BUSY | ERROR`. **Không** ghi nội dung ô, tên sân / môn, tên file, `previewId`. pino-http không log body (sẵn có).

## 4. Database

**Không thay đổi schema, không migration** (`[Q5]` không lưu lịch sử). Ghi vào `courts` (thêm) và `price_rules` (xoá theo khoá chính + thêm). Đọc `venues`, `sports`, `bookings` (đếm đơn sắp tới). Index sẵn có đủ dùng: `courts(venue_id, name)` unique, `price_rules(court_id, day_of_week)`, `bookings(court_id, start_at, end_at, status)`.

`[Q5 → có lịch sử]`: thêm bảng `import_logs` (`id`, `user_id` FK, `venue_id` FK, `court_rows`, `price_rows`, `courts_created`, `courts_replaced`, `rules_written`, `result`, `created_at`), migration `excel_import_logs`, ghi trong cùng transaction xác nhận, cộng thêm một màn danh sách.

```mermaid
erDiagram
    venues ||--o{ courts : "có"
    sports ||--o{ courts : "môn"
    courts ||--o{ price_rules : "bảng giá (thay khi nhập)"
    courts ||--o{ bookings : "được đặt (chỉ đếm)"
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
        varchar name "unique (venue_id, name)"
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

## 5. Frontend

Module mới `web/src/features/excel-import/`. Trang `/admin/import` nằm dưới `/admin` nên đã `noindex` và đã bị chặn trong `robots.ts`. Thêm vào danh sách vùng của `requireArea` (ADMIN). Không thêm mục menu `[Q2]`.

| Màn hình | Đường dẫn | Server / Client | API dùng | Ghi chú (4 trạng thái) |
| --- | --- | --- | --- | --- |
| **Nhập từ Excel (xem trước)** – **cần Figma** (roadmap bước 21) | `/admin/import?venueId=<id>` `[Q2]` | Server (`requireArea`, `metadata.title = "Nhập từ Excel"`) bọc Client | `GET /api/admin/venues/:id` (có sẵn) để lấy tên + giờ mở cửa; 3 API ở mục 3 | Mục 5.1 |
| Bảng giá: thêm nút "Nhập từ Excel" | `/admin/pricing` | Client (có sẵn) | – | Link tới `/admin/import?venueId=<cụm đang chọn>`; nằm trong thanh công cụ, ở 375px thì vào menu "…" |
| Chi tiết cụm: thêm nút "Nhập từ Excel" | `/admin/venues/[id]` | Client (có sẵn) | – | Cạnh "Thêm sân con" |

`[Q2 → hộp thoại toàn màn trên /admin/pricing]`: giữ nguyên các component, chỉ đổi chỗ gắn (Dialog `fullscreen` ở 375px); không cần route mới.

### 5.1 Màn "Nhập từ Excel"

Bố cục 375px trước. Máy tính ≥ 1024px: cột trái là bước 1–2, cột phải là xem trước.
- **Đầu trang:** `h1` "Nhập từ Excel", tên cụm, giờ mở cửa, link "← Bảng giá".
  - Không có `venueId` → ô chọn cụm (dùng lại `venueOptions`).
  - Đang tải cụm → skeleton. Lỗi → "Không tải được cụm sân" + "Thử lại". 404 → "Không tìm thấy cụm sân" + link về `/admin/venues`. Không có cụm nào → hướng dẫn tạo cụm.
- **Bước 1 – Tải file mẫu:** nút "Tải file mẫu" dùng lại `fetchXlsx` + `saveBlob` của excel-export (kiểm EOCD). Lỗi → toast "Không tải được file mẫu, vui lòng thử lại" + "Thử lại".
- **Bước 2 – Chọn file (`upload-zone.tsx`):** `<input type="file" accept=".xlsx">` có `<label>` "Chọn file", và vùng kéo thả (vùng bấm ≥ 44px, dùng được bằng bàn phím).
  - Kiểm sớm ở trình duyệt: đuôi `.xlsx`, ≤ 1 MB. Cùng câu với API; API vẫn là nơi kiểm chính.
  - Đang đọc → "Đang đọc file…", `aria-busy="true"`, input `disabled`. Chọn file mới thì huỷ request cũ (`AbortController`) và bỏ bản xem trước cũ.
- **Bước 3 – Xem trước (các trạng thái):**

| Trạng thái | Giao diện |
| --- | --- |
| Chưa có file | Hướng dẫn 3 bước ngắn (trạng thái rỗng) |
| Đang đọc | Skeleton của thẻ tóm tắt + 2 thẻ sân |
| Lỗi cấp file | Khung đỏ với câu theo mã (3.7) + nút "Chọn file khác" |
| Có lỗi dòng | Băng đỏ "Có N dòng lỗi, chưa nhập được. Sửa trong Excel rồi tải lại file". Danh sách "Bảng giá · Dòng 12 · Giá mỗi giờ: …" (nhóm theo sheet, sắp theo dòng); quá 500 lỗi thì "và N lỗi khác". Nút xác nhận khoá |
| Không có thay đổi | "File không có thay đổi nào so với dữ liệu hiện tại"; nút xác nhận khoá |
| Sẵn sàng | Thẻ tóm tắt "Thêm 1 sân con · Thay bảng giá của 2 sân con (28 khung giá) · 1 sân con giữ nguyên". Mỗi sân một thẻ (`preview-court-card.tsx`): nhãn Mới / Thay / Không đổi, "thay 21 khung bằng 14 khung", cảnh báo vàng. Bấm mở xem 7 ngày (dùng lại cách hiển thị ngày của `week-view` pricing, chỉ đọc; `24:00` hiện đúng, tiền `formatVnd`) |

  - Bộ lọc "Tất cả / Chỉ dòng lỗi / Chỉ cảnh báo" (nhóm nút `role="radiogroup"`).
  - Thanh dưới cố định (`confirm-bar.tsx`): "Xác nhận nhập" + "Chọn file khác", cao ≥ 44px, chừa `safe-area-inset-bottom`. Quản lý demo thấy thêm chú thích "Bản demo: chỉ xem trước" (`aria-describedby`) `[Q4]`; `readOnly` từ response preview, thêm 2026-12-08 sau khi FE phát hiện thiếu (`/api/auth/me` không có cờ demo).
  - Hết hạn: hiện đếm lùi ở thanh dưới khi còn ≤ 5 phút ("Bản xem trước hết hạn lúc HH:mm").
- **Xác nhận:** `AlertDialog` "Thêm 1 sân con và thay bảng giá của 2 sân con? Đơn đã đặt giữ nguyên giá." → `useMutation`, nút khoá + `aria-busy` (single-flight bằng ref).
  - Thành công → khung xanh "Đã nhập: 1 sân con mới, bảng giá của 2 sân con" + link "Xem bảng giá" (`/admin/pricing?venueId=`); `invalidateQueries` khoá `venues` / `pricing` / `courts`.
  - 409 `IMPORT_STALE` / 410 → câu theo mã, bỏ bản xem trước, quay về bước 2.
  - 503 / 500 / lỗi mạng → toast + "Thử lại" (bản xem trước vẫn còn).
- **Rời trang:** dùng `useUnsavedChangesGuard(previewReady && !done)` có sẵn (chỉ `beforeunload`; App Router không chặn được chuyển trang trong ứng dụng – giống pricing TL-6). Link "← Bảng giá" và 2 nút ở thanh dưới tự hỏi "Bạn chưa xác nhận nhập. Bỏ bản xem trước?" bằng `AlertDialog`.
- **Lỗi:** `errors.ts` ánh xạ `error.code` → câu (3.7) bằng `getErrorMessage`. 401 → `useAuthRedirect`; 403 `FORBIDDEN` → `router.refresh()`.
- **Không có bài hướng dẫn Rái Cá** `[Q10]`. `[Q10 → có]`: thêm 4 mốc `data-tour` (`import-template`, `import-upload`, `import-errors`, `import-confirm` – cái cuối nằm trong `WRITE_TARGETS`) và bài `admin-import` trong `config.ts`.

Các file: `api.ts` (`uploadPreview`, `confirmImport`, `templateUrl`), `types.ts`, `errors.ts`, `use-import.ts` (máy trạng thái `idle → reading → fileError | preview(errors | noChange | ready) → confirming → done`), `upload-zone.tsx`, `preview-summary.tsx`, `preview-court-card.tsx`, `row-error-list.tsx`, `confirm-bar.tsx`, `import-page.tsx`, `constants.ts` (1 MB, 50, 2.000, 30 phút – test parity với `imports.messages.ts` / hằng số API như các module khác).

**Figma (ui-designer):** 1 màn, 2 khổ (375px, 1280px). Các khung cần vẽ: chưa chọn file; đang đọc; lỗi cấp file; có lỗi dòng (bộ lọc "Chỉ dòng lỗi"); sẵn sàng có cảnh báo (thẻ sân mở 1 ngày); hộp thoại xác nhận; thành công; biến thể Quản lý demo.

## 6. Rủi ro và cách xử lý

| Rủi ro | Cách xử lý |
| --- | --- |
| Zip bomb / XML lớn làm sập hoặc treo API | `fflate` đếm byte thật, dừng ở 20 MB; chỉ giải nén 5 loại entry; ≤ 200 entry, 10 sheet, 60.000 ô; phân tích theo khúc, nhả event loop; hạn 10 giây; 1 lần đọc / tài khoản, 2 / hệ thống. Đo: bomb 200 MB bị chặn trong 114 ms, RSS +35 MB |
| XXE / billion laughs | Có `DOCTYPE` là từ chối; `saxes` vốn không mở rộng entity |
| Ghi dữ liệu tải lên ra đĩa | Không dùng `WorkbookReader` (đã tái hiện việc nó ghi file tạm); `express.raw` giữ trong bộ nhớ |
| Macro, liên kết ngoài, file có mật khẩu | Kiểm entry và 4 byte đầu (3.6) |
| Công thức độc trong file mẫu | `textCell` inlineStr như excel-export (không `<f>`, không `t="str"`); test XML |
| Tính công thức | Không bao giờ; chỉ đọc `<v>` |
| Tiền qua `Float` | Chuỗi `<v>` → `Prisma.Decimal`, ghi bằng `Decimal`; có test `300000.0000000001` |
| Ô giờ kiểu số, `24:00`, múi giờ | Giờ là "giờ VN trong ngày" (ADR-0004), không đụng `Date`; ô số đổi bằng phép nhân `× 1440` có kiểm sai số |
| Dữ liệu đổi giữa xem trước và xác nhận | Dựng lại kế hoạch sau khoá + `planKey`; P2002 → 409 |
| Deadlock với copy-courts / sửa sân / đặt sân | Khoá `courts` theo PK id tăng dần → `venues` → `sports`, xoá theo PK, `withDeadlockRetry`; test song song kỳ vọng 0 lần thử lại |
| Giữ khoá lâu làm đơn đặt nhận 503 | Dựng dữ liệu trước; trong transaction chỉ khoá + so + ghi; tối đa 2.000 dòng; test < 2,5 giây |
| Bấm xác nhận 2 lần / 2 tab | `take()` đồng bộ (`READY → IN_FLIGHT`), web single-flight |
| Mất bản xem trước khi khởi động lại / chạy nhiều tiến trình | Bản 1 chạy 1 tiến trình: chấp nhận 410. Nhiều tiến trình thì chuyển store sang Redis / DB (ADR-0020) |
| Tên khác dấu bị unique index coi là trùng | `foldKey` + lỗi "gần trùng" (TL-5); P2002 vẫn được bắt |
| Mất giá cả tuần của một sân vì người dùng xoá bớt dòng | Thay **cả 7 ngày** chỉ khi sân có dòng; cảnh báo `DAY_EMPTIED`; sheet Hướng dẫn giải thích |
| Cụm > 50 sân hoặc > 2.000 khung: file mẫu xuất ra rồi không nhập lại được | Hiếm (6 sân × 48 khung × 7 ≈ 2.016). Báo "quá nhiều dòng"; Quản lý xoá các sân không cần sửa khỏi file (sân không có dòng thì giữ nguyên) |
| Bộ đọc tự viết không hiểu file của công cụ khác | Test với file từ Excel 365, LibreOffice, Google Sheets, WPS (QA tay + fixture); không hiểu thì báo `IMPORT_UNREADABLE`, không đoán |
| Tài khoản demo thay hết giá của bản demo | `[Q4]` chặn xác nhận. `/admin/pricing` vẫn chưa chặn (ghi trong requirements Q4) |

## 7. Kế hoạch test

**Bộ dựng file thử** `api/src/modules/admin-imports/test-support/makeXlsx.ts`: dựng zip trong bộ nhớ bằng `fflate.zipSync` từ XML viết tay hoặc lấy từ file mẫu thật (exceljs ghi). Không commit file nhị phân lớn; bomb được dựng lúc chạy test bằng `Uint8Array.fill` (khoảng 30 MB, nén còn khoảng 30 KB). Chỉ dùng trong test.

**Unit (không DB):**
- `imports.reader.test.ts` (file độc – ADR-0020):
  - bomb trong sheet (dừng ở 20 MB, đo RSS tăng < 64 MB); bomb trong entry không cần (không giải nén, đọc OK);
  - **kích thước khai trong header sai** (nhỏ hơn thật);
  - 201 entry; `../x`, `/x`, `a\b`; `vbaProject.bin`; content type `macroEnabled`; `externalLinks`;
  - CFB `D0 CF 11 E0`; `.xls` BIFF; CSV; PNG đổi đuôi; zip rỗng; zip hỏng (cắt đôi);
  - billion laughs; XXE `SYSTEM`; UTF-8 sai; XML không đóng thẻ;
  - 11 sheet; thiếu cả 2 sheet; tiêu đề sai; `Target` rels ra ngoài `xl/`;
  - 60.001 ô; 51 sân / 2.001 khung (dòng trống không tính); hai sheet rỗng;
  - quá hạn (giả `signal` đã huỷ);
  - Strict OOXML / tiền tố `x:`; ô không có `r`; shared string có rich text + `rPh`.

  Mỗi trường hợp kiểm đúng `code`.
- `imports.cells.test.ts`:
  - giờ chữ `6:00`, `06:00`, `17:15`, `24:00`, `00:00`; giờ số `0.75`, `1` (kết thúc → `24:00`, bắt đầu → lỗi), `0.7500001`, `45000.5` (có ngày);
  - giá số `300000`, `5000`, `300500`, `300000.5`, `300000.0000000001`, `3E5`, ô chữ `"300.000"`, trống;
  - ô `b`/`e`/`d`; công thức có / không `<v>`; thứ `thứ 2`, `Chủ Nhật`, `CN`; chuỗi 1.001 ký tự.
- `imports.plan.test.ts` (dữ liệu AC):
  - AC-02.1: tóm tắt đúng số; AC-02.2: đủ 4 loại cảnh báo; AC-03.4: chồng nhau báo **cả hai** dòng, 3 khung chồng nhau báo đủ mọi cặp, khung kề nhau hợp lệ;
  - tên trùng NFC / NFD / hoa thường / khác dấu; AC-03.5: sân không có, khác môn;
  - môn ngừng; dòng ví dụ; file y hệt DB → `NO_CHANGES`;
  - `planKey` giữ nguyên khi chỉ cảnh báo đổi, đổi khi giờ mở cửa / sân / khung đổi.
- `imports.store.test.ts`: hết hạn (giả đồng hồ); `take` 2 lần đồng bộ → lần 2 `IN_FLIGHT`; người khác → không thấy; bản mới thay bản cũ; trần 50; `release` khi 503.
- `imports.template.test.ts`: giải nén XML file mẫu → 3 sheet đúng thứ tự, có `dataValidation`, cột C–D `@`, không có `<f>` / `t="str"`, tên `=HYPERLINK(…)` / `+1` / `@SUM` còn nguyên văn; cụm rỗng có dòng ví dụ; **đọc lại file mẫu bằng `xlsxReader` → `NO_CHANGES`** (vòng tròn ghi – đọc).
- `pricing.calc.test.ts` thêm `findAllOverlaps`. Test cũ của pricing / courts / exports phải xanh sau khi tách code (3.9).
- Web (Vitest + RTL):
  - `use-import.test.tsx` (máy trạng thái, huỷ request cũ, single-flight);
  - `upload-zone.test.tsx` (label, bàn phím, kéo thả, kiểm sớm 1 MB / đuôi);
  - `row-error-list.test.tsx` (bộ lọc, "và N lỗi khác");
  - `errors.test.ts`; parity hằng số / câu với API.

**Tích hợp (MySQL thật, Supertest; gửi body bằng `.set("Content-Type", XLSX_MIME).send(buffer)`):**
- `imports.authz.int`:
  - 401; khách / nhân viên 403 ở cả 3 route, **API không đọc body** (gửi body 5 MB vẫn 403, không phải 413);
  - Quản lý demo: template + preview 200, confirm 403 `DEMO_ACCOUNT_READONLY`, DB không đổi.
- `imports.preview.int`:
  - AC-02.1 trả đúng JSON; DB không đổi sau preview (đếm `courts` / `price_rules`);
  - > 1 MB → 413 (cả `Content-Length` lẫn chunked); `Content-Type` sai → 415; venue không có → 404.
- `imports.confirm.int`:
  - AC-04.1 ghi đủ (sân mới đang hoạt động, 7 ngày mới, sân không có dòng giữ nguyên);
  - đơn cũ giữ `total_price`; xác nhận lần 2 → 410; hết hạn (store có đồng hồ giả) → 410; `previewId` của người khác → 410;
  - AC-04.3: sau preview thêm "Sân 3" / đổi giờ mở cửa / sửa 1 khung của sân bị thay → 409, DB không đổi.
- `imports.concurrency.int`:
  - 2 confirm song song cùng `previewId` → 1 thành công + 1 409 `IMPORT_IN_PROGRESS` / 410;
  - confirm ∥ `POST /api/bookings` cùng sân (đơn nhận giá cũ hoặc mới, không 500);
  - confirm ∥ `copy-courts` vào cùng sân;
  - confirm ∥ `POST /venues/:id/courts` cùng tên mới → 1 bên 409;
  - mọi ca: `getDeadlockRetryCount() === 0`.
- `imports.rollback.int`: mock `createRules` ném lỗi ở lô cuối → không có sân / khung nào đổi; 1205 giả → 503, entry trở lại `READY`, confirm lại thành công.
- `imports.limits.int`:
  - limiter nhỏ: lần 21 → 429 (preview + confirm chung bộ đếm);
  - 2 preview song song cùng tài khoản → 429 `IMPORT_IN_PROGRESS`; 3 tài khoản → 503.
- `imports.log.int` (`captureLogs`): đúng khoá; không chứa tên sân, môn, giá, `previewId`.
- `imports.perf.int`: file 50 sân + 2.000 khung: preview < 2 giây, confirm < 2,5 giây (thời gian giữ khoá đo từ câu khoá tới commit); trong lúc preview bomb, `GET /api/health` 10 lần đều < 200 ms.
- `imports.static.test`: chỉ `xlsxReader.ts` import `fflate` / `saxes`; chỉ `xlsxWriter.ts` import `exceljs`; không `$queryRawUnsafe` / `Prisma.raw`.

**E2E (Playwright):** `excel-import.spec.ts` (chromium, 375px + máy tính):
- (a) từ `/admin/pricing` → "Nhập từ Excel" → tải mẫu (đọc lại bằng exceljs nạp từ `api/node_modules` như excel-export) → sửa giá 1 ô bằng exceljs → `setInputFiles` → xem trước "Thay bảng giá của 1 sân con" → xác nhận → `/admin/pricing` thấy giá mới;
- (b) file có lỗi → danh sách lỗi, nút khoá;
- (c) Quản lý demo → nút xác nhận báo câu demo.

**QA tay:** mở file mẫu bằng Excel 365, LibreOffice, Google Sheets (danh sách chọn, `24:00`, chữ `=…`), lưu lại bằng từng công cụ rồi nhập. Thêm 1 file từ WPS nếu có.

## 8. Tài liệu API
- `api/src/docs/openapi.routes.ts`: 3 path. Request body của preview `content: { "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": { schema: { type: "string", format: "binary" } } }`. Response template dạng binary. Các lỗi ở 3.7. Thêm vào `openapi.test.ts`, chạy `npm run openapi`.
- Postman: thư mục "Admin – Nhập Excel": tải mẫu ("Send and Download"), preview (Body → binary), confirm (`{{previewId}}` lấy bằng script test của preview).

## 9. Danh sách task

### Backend
- [ ] BE-1 Thêm `fflate@0.8.3`, `saxes@6.0.0` (ghim); `npm audit` (kỳ vọng không tăng) ghi vào PR. Cập nhật ADR-0019 (điều kiện (3), Hệ quả), đổi ADR-0020 sang Chấp nhận
- [ ] BE-2 Tách code dùng chung (3.9): `pricing.write.ts`, `findAllOverlaps`, `withinHoursMessage`, hằng số courts, `createInFlightLock`. Test cũ xanh
- [ ] BE-3 `xlsxReader.ts` + `test-support/makeXlsx.ts` + `imports.reader.test.ts` (đủ file độc mục 7)
- [ ] BE-4 `imports.cells.ts` + `imports.messages.ts` + test
- [ ] BE-5 `imports.plan.ts` (lỗi, cảnh báo, NEW / REPLACE / UNCHANGED, `planKey`) + test theo AC
- [ ] BE-6 `xlsxWriter.ts` mở rộng (`dataValidations`, numFmt `@`, ghi vào bộ đệm) + `imports.template.ts` + route template + test XML / vòng tròn ghi – đọc
- [ ] BE-7 `imports.store.ts`, `imports.rateLimit.ts`, khoá đọc + unit test
- [ ] BE-8 Route preview (`express.raw` + đổi lỗi 413 / 415) + service `previewImport` + controller (AbortController 10 giây, log)
- [ ] BE-9 Route confirm (demo guard) + transaction (khoá, dựng lại, ghi) + `publishSlots` + log
- [ ] BE-10 Test tích hợp: authz, preview, confirm, concurrency, rollback, limits, log, perf, static
- [ ] BE-11 OpenAPI + `openapi.json` + Postman; chú thích `rateLimitRelax.ts`

### Frontend
- [ ] FE-1 `features/excel-import/api.ts` (POST byte thô, dùng `apiFetch` với `body: file`), `types.ts`, `errors.ts`, `constants.ts` + parity test. Thử file 1 MB qua `next start` (rewrites)
- [ ] FE-2 `use-import.ts` (máy trạng thái, huỷ, single-flight) + test
- [ ] FE-3 `upload-zone.tsx` (label, `accept`, kéo thả, kiểm sớm) + test
- [ ] FE-4 `preview-summary.tsx`, `preview-court-card.tsx` (7 ngày chỉ đọc, dùng lại hiển thị ngày của pricing), `row-error-list.tsx` (bộ lọc), `confirm-bar.tsx`, hộp thoại xác nhận, kết quả
- [ ] FE-5 Trang `app/admin/import/page.tsx` (`requireArea`, `metadata`), `import-page.tsx` (chọn cụm, 4 trạng thái, tải mẫu dùng `fetchXlsx`, hỏi khi rời trang) – theo Figma
- [ ] FE-6 Nút "Nhập từ Excel" ở `/admin/pricing` và `/admin/venues/[id]`
- [ ] FE-7 E2E `excel-import.spec.ts`; `npm run lint`, `typecheck`, `test`, `build`

## 10. Câu hỏi kỹ thuật (TL-n, kèm đề xuất)

- [ ] **TL-1 – Cách gửi file:** đề xuất gửi **byte thô** (`Content-Type` xlsx, `express.raw` 1 MB), không thêm thư viện multipart (repo chưa có; `formidable` chỉ là gói dev gián tiếp). Phương án khác: `multer@2` `memoryStorage` + `limits.fileSize` (thêm khoảng 6 gói, cần kiểm audit).
- [ ] **TL-2 – Nơi lưu bản xem trước:** đề xuất **bộ nhớ tiến trình** (giống rate limit, khoá xuất Excel); khởi động lại thì 410. Phương án khác: bảng `import_previews` (migration, dọn rác), hoặc bắt gửi lại file kèm token HMAC (vẫn cần nơi lưu "đã dùng").
- [ ] **TL-3 – Bảng giá của sân sắp bị thay đổi sau xem trước:** đề xuất **409** (nằm trong `planKey`), chặt hơn "lần sau ghi đè" của pricing Q10, vì Quản lý đã thấy "thay 21 khung" trên màn xem trước. Phương án khác: không tính, ghi đè.
- [ ] **TL-4 – Sân có dòng trong file nhưng bảng giá y hệt DB:** đề xuất coi là **"không đổi"**, không ghi. Nhờ vậy nhập lại nguyên file mẫu → "File không có thay đổi nào". BR-07 hiểu theo chữ thì là "thay 21 bằng 21".
- [ ] **TL-5 – Tên khác dấu:** cột `courts.name` dùng `utf8mb4_unicode_ci`, coi "San 1" = "Sân 1" (venues TL-2). Đề xuất: trong file thì báo trùng; với sân đã có trong DB thì báo lỗi dòng "gần trùng", **không** tự ghép vào sân đó.
- [ ] **TL-6 – Phân tích trên luồng chính hay `worker_threads`:** đề xuất **luồng chính** chia khúc + trần 60.000 ô (tệ nhất khoảng vài chục ms mỗi khúc). Worker (có `resourceLimits`, `terminate()` khi quá hạn) cách ly tốt hơn nhưng phức tạp khi build `tsx` / `dist`.
- [ ] **TL-7 – Nới limiter 20 / 15 phút khi chạy E2E (×50):** đề xuất **có** (limiter chống tốn tài nguyên, giống excel-export TL-6); hành vi 429 kiểm bằng test tích hợp với limiter nhỏ.
- [ ] **TL-8 – Trần toàn hệ thống:** đề xuất tối đa **2 lần đọc file cùng lúc** → 503 (requirements chỉ có 1 / tài khoản).
- [ ] **TL-9 – Danh sách chọn trong file mẫu:** đề xuất tham chiếu vùng ô (`'Sân con'!A2:A51`, cột F của sheet Hướng dẫn) thay vì thêm sheet ẩn. File vẫn 3 sheet như BR-03, và sân mới gõ ở sheet Sân con có ngay trong danh sách chọn của Bảng giá.
- [ ] **TL-10 – Lỗi dòng trả 200 (kèm `previewId: null`), không phải 422:** đề xuất 200, vì xem trước đã chạy xong và kết quả là danh sách lỗi. 4xx chỉ dùng cho lỗi cấp file.
- [ ] **TL-11 – Thiếu một trong hai sheet:** AC-02.3 ghi "thiếu sheet 'Sân con' **và** 'Bảng giá'". Đề xuất: thiếu **cả hai** mới là sai mẫu; thiếu một thì coi sheet đó rỗng (ví dụ chỉ sửa giá). Nếu muốn chặt (thiếu một cũng là sai mẫu), chỉ đổi một điều kiện.
- [ ] **TL-12 – Câu thông báo mới chưa có trong requirements:** "Ô có kiểu dữ liệu không hợp lệ", "Ô có lỗi công thức (#N/A…), vui lòng sửa trong Excel", "Ô quá dài (tối đa 1.000 ký tự)", "Tên sân con gần trùng với '…' đã có trong cụm, hãy ghi đúng tên", "Đang đọc một file khác, vui lòng chờ". Quá 10 giây dùng câu "Không đọc được file…". Cần chủ dự án / BA duyệt câu chữ.

## 11. Quyết định kiến trúc
- [ADR-0020](../../adr/0020-doc-xlsx-tai-len-bang-fflate-saxes-trong-bo-nho.md) (nháp): đọc xlsx tải lên bằng `fflate` + `saxes` trong bộ nhớ, có giới hạn; exceljs chỉ để ghi; bản xem trước lưu trong tiến trình.
- [ADR-0019](../../adr/0019-xuat-excel-stream-exceljs-trong-transaction-snapshot.md): sửa điều kiện xem lại (3) và câu Hệ quả về bước 21 khi duyệt (BE-1).
- [ADR-0005](../../adr/0005-bang-gia-khoa-dong-san-va-tinh-gia-theo-phut.md): áp nguyên thứ tự khoá và xoá theo khoá chính, không đổi ADR.
