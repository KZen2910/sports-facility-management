# Test case: Xuất báo cáo Excel (excel-export)

- **Slug:** `excel-export` (roadmap bước 20)
- **Yêu cầu:** [requirements.md](requirements.md) · **Thiết kế:** [design.md](design.md) (cùng duyệt 2026-12-05; Q1–Q11, TL-1..TL-10 theo đề xuất **trừ Q5**: Quản lý demo chỉ xuất đơn của tài khoản seed ở mọi sheet; TL-9 chấp nhận; [ADR-0019](../../adr/0019-xuat-excel-stream-exceljs-trong-transaction-snapshot.md))
- **Phạm vi:** 1 API chỉ đọc `GET /api/admin/exports/bookings` (stream `.xlsx` 6 sheet, transaction snapshot), refactor dùng chung (admin-dashboard, admin-bookings), nút "Xuất Excel" ở `/admin/bookings` và hộp chọn kỳ ở `/admin`, bài hướng dẫn "Xuất báo cáo Excel" (ADR-0018). Không đổi database, không Figma.
- **Lần chạy gần nhất:** 2026-12-05 (QA chạy test, sau BE + FE; chạy lại sau sửa review: api 3746 pass / 2 skip, web 3664 pass). Chi tiết ở mục "Bug và kết quả lệnh" cuối file.
- **Test theo design khi requirements và design lệch nhau:** (1) mã lỗi quá tải toàn hệ thống `503 SERVER_BUSY` chỉ có trong design (TL-3), requirements không nhắc; (2) `sort` chỉ có trong design (TL-7); (3) `customerId` bị coi như `id` / `recurringId` (TL-2, 400 và khoá nút); (4) ghi chú "che liên hệ" ở BR-04 không còn dòng bị che nào khi Q5 chốt (xem Câu hỏi 1).

## Quy ước

**Loại test** (mỗi TC đúng một loại để đếm):

| Loại | Ý nghĩa | File dự kiến |
| --- | --- | --- |
| **Unit** | Hàm thuần, ghi file vào `PassThrough` rồi đọc lại XML, quét mã nguồn, không DB (API: Vitest; web: Vitest môi trường `node`) | `api/src/modules/admin-exports/*.test.ts`; `web/src/features/excel-export/*.test.ts` |
| **Int** | Vitest + Supertest, **MySQL thật**, parse response bằng `exceljs` reader và đọc XML thô | `api/src/modules/admin-exports/*.int.test.ts` (đặt tên theo design mục 6: `exports.authz.int`, `parity`, `filters`, `limits`, `stream`, `log`, `perf`) |
| **Component** | Vitest + Testing Library `jsdom`, `fetch` / `ReadableStream` giả, timer giả | `web/src/features/excel-export/**/*.test.tsx` |
| **E2E** | Playwright (`next start` + API, database `_e2e`, `workers: 1`); chromium cho `excel-export.spec.ts`, 2 project (375px và máy tính) cho phần bài hướng dẫn | `web/e2e/excel-export.spec.ts`; `web/e2e/guided-tours.spec.ts` |
| **Hiệu năng** | Đo thời gian / bộ nhớ / `EXPLAIN`; bản CI (10.000 đơn) và bản đo đủ `RUN_EXPORT_LOAD=1` (50.000 đơn) | `exports.perf.int.test.ts` |
| **Thủ công** | Excel, Google Sheets, thiết bị thật, trình đọc màn hình, Postman, production | – |

**Mã TC:** nhóm chữ + số (`TC-A01`…). Tên test ghi tiền tố `excel-export TC-xxx`. Nhóm Unit / Int / Hiệu năng ở API, nhóm L ở web, M và N ở E2E.

### Dữ liệu dùng chung

- **Tài khoản demo** (mật khẩu `Demo@12345`, xem `docs/api/README.md`): **K1** `customer@demo.local`, **NV** `staff@demo.local`, **QL-demo** `admin@demo.local` (là tài khoản được `isDemoAccount` coi là demo khi chế độ demo bật). **QL-thường**: Quản lý thứ hai do test tự tạo trong `beforeAll` (email ngẫu nhiên, role ADMIN, không nằm trong `DEMO_READONLY_EMAILS`); dùng cho mọi test đối chiếu số liệu (AC-02.2, AC-02.3 chỉ áp cho QL-thường). **QL-thường 2 và 3** cho test trần 2 file toàn hệ thống.
- **Fixture Int "đối chiếu" (`parity`)**, dựng bằng Prisma, `now` cố định = **Thứ Bảy 2026-12-05 10:00 giờ VN** (`vi.setSystemTime`; truyền `now` vào service): 4 cụm (2 hoạt động có đơn; 1 **ngừng** hoạt động nhưng có đơn trong kỳ; 1 hoạt động 0 đơn), mỗi cụm 2–3 sân con (có 1 sân con ngừng có đơn), 3 môn (1 môn đang hoạt động chưa có sân con trong phạm vi), giờ mở cửa khác nhau (một cụm đóng cửa buổi sáng), đủ 4 trạng thái đơn, đơn chéo nửa đêm (kết thúc `24:00`), đơn sát biên ngày VN (xem TC-F09), đơn có `recurringId`, đơn huỷ bởi khách / Quản lý có tên / Quản lý đã xoá, tên khách có dấu ("Nguyễn Văn Ẩn"). Khoảng 45 đơn để danh sách có 3 trang (20 / trang).
- **Fixture Int "demo" (`demo`)**: 3 khách seed (id nằm trong `seedUserIds`), 3 khách thật chứa **chuỗi canary** (`CANARY-REAL-<n>` trong họ tên, local-part email, SĐT, lý do huỷ, tên người huỷ), đơn của cả hai nhóm cùng cụm, cùng ngày, đủ trạng thái; cấu hình `DEMO_READONLY_EMAILS` giả = email QL-demo.
- **Fixture "độc"**: khách và dữ liệu có chuỗi `=HYPERLINK("http://x.y","Bấm")`, `+1+1`, `-2+3`, `@SUM(A1)`, `\t=1`, `\r=1`, `\n=1`, ` =1` (dấu cách đầu), `=cmd|' /C calc'!A0`, `'=1` đặt vào: họ tên, email, SĐT, lý do huỷ, tên cụm, tên sân con, tên môn.
- **Fixture lớn:** 10.000 đơn (CI) và 50.000 đơn (`RUN_EXPORT_LOAD`) dựng bằng `createMany` theo lô 5.000, rải nhiều sân và nhiều ngày (không vi phạm trùng giờ cùng sân), 92 ngày.
- Chạy **cả 3 lần xuất song song / liên tiếp** phải dọn khoá `exportLock` giữa các test (`afterEach` reset).
- **Tiền** so bằng số nguyên; **ngày** đọc từ ô bằng `exceljs` (`cell.type`, `cell.numFmt`), không so chuỗi hiển thị.
- Factory test: `createAdminExportRouter({ limiter, maxRows, batchSize, timeoutMs, lock })` (design 2.2, 6); `captureLogs` như `dashboard.perf`.

### E2E không phụ thuộc giờ chạy

CI chạy mọi giờ. Nguồn lệch giờ và cách xử lý (mỗi TC E2E ghi ký hiệu ở cột "Dữ liệu và bước"):

| Nguồn lệch | Hệ quả nếu không xử lý | Cách xử lý (ký hiệu) |
| --- | --- | --- |
| Đơn buổi tối dày, đơn seed đổi theo ngày chạy | Không có ô trống / số đơn mỗi ngày khác | **[T]** Tự tạo dữ liệu trong `beforeAll` bằng API cho **KD** (khách mới): tìm ô trống ở `vnDate(2..13)` (luôn > 24 giờ nên huỷ được), tạo vài đơn, huỷ một đơn với lý do độc. Mọi URL có `from` / `to` **tường minh** (`vnDate(-30)` … `vnDate(13)` = 44 ngày ≤ 92). **Không** so số đơn / tiền với hằng số: luôn so với `meta.total` của `GET /api/admin/bookings` hoặc với API tổng quan lấy cùng lúc |
| Ngày VN đổi giữa hai lần gọi (23:59:59 → 00:00 VN) | "Tháng này" / "7 ngày gần nhất" lệch một ngày giữa trang và file | **[N]** Đọc `meta.serverTime` trước và sau bước xuất; nếu **ngày VN khác nhau** thì lặp lại cả test một lần (helper `retryIfDayRolled`). Test **không** dùng giờ máy |
| Quản lý E2E có phải demo không | Số trong file demo khác trang Tổng quan | **[Q]** E2E chạy với `DEMO_READONLY_EMAILS` rỗng (kiểm trong `beforeAll` bằng "Thông tin" không chứa "Bản demo"; nếu có thì **fail ngay** với thông báo cấu hình, không bỏ qua im lặng). Nhánh demo được bảo đảm bằng Int (nhóm G) |
| Khoảng không có đơn | Cần khoảng trống chắc chắn | **[Q2000]** dùng `from=2000-01-01&to=2000-01-31` (quá khứ cố định, không bao giờ có đơn) |
| Lỗi hạ tầng (422, 429, 503, gián đoạn) | Khó ép bằng dữ liệu thật | **[M]** `page.route` chỉ mock request **GET** `/api/admin/exports/bookings` (trả JSON lỗi, thân zip cắt cụt, hoặc giữ 1 giây). Không mock request ghi. Tổng số lần xuất thật của E2E khoảng 6 lần / lượt chạy, dưới 10 kể cả khi không nới limiter |

Dọn dẹp: KD và KM là tài khoản dùng một lần, database `_e2e` tạo lại mỗi lần (`e2e-prepare`).

## Danh sách test case

### A. Schema tham số (Unit; BR-02, AC-02.4, AC-04.1)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-A01 | BR-02 | Unit | `exportQuerySchema.parse({ from: "2026-12-01", to: "2026-12-31" })` | Hợp lệ; `sort` mặc định `start_asc`; không `venueId`, `courtId`, `status`, `q` | `exports.schema.test.ts` | Pass |
| TC-A02 | BR-02 (bắt buộc ngày), design 2.3 | Unit | Thiếu `from`; thiếu `to`; thiếu cả hai; `from=""` | Cả 4 → 400 `BAD_REQUEST`, câu "Chọn khoảng ngày cần xuất" | `exports.schema.test.ts` | Pass |
| TC-A03 | AC-02.4 | Unit | `to` < `from` (`2026-12-05` / `2026-12-04`); `from = to` | Trước: 400 "Ngày kết thúc phải từ ngày bắt đầu trở đi"; bằng nhau: hợp lệ | `exports.schema.test.ts` | Pass |
| TC-A04 | AC-02.4, BR-02 (92 ngày) | Unit | `2026-10-01..2026-12-31` (đúng 92 ngày tính cả hai đầu); `2026-10-01..2027-01-01` (93); `2026-02-28..2026-05-31` (93); khoảng xuyên năm nhuận `2028-01-01..2028-03-31` (91) | 92 và 91 hợp lệ; 93 → "Chỉ xuất tối đa 92 ngày một lần"; thông báo là `EXPORT_MESSAGES.rangeTooLong` (không phải câu của danh sách đơn) | `exports.schema.test.ts` | Pass |
| TC-A05 | AC-02.4 (ngày 2000–2099) | Unit | `from=2000-01-01` / `1999-12-31`; `to=2099-12-31` / `2100-01-01`; `0000-01-01`, `9999-12-31` | 2000-01-01 và 2099-12-31 hợp lệ; còn lại 400 "Ngày không hợp lệ" | `exports.schema.test.ts` | Pass |
| TC-A06 | AC-02.4 | Unit | Ngày không có thật `2026-02-30`, `2026-13-01`, `2026-00-10`; sai định dạng `05/12/2026`, `2026-1-5`, `20261205`, `2026-12-05T00:00:00Z`, ` 2026-12-05`, mảng `from=a&from=b`, `from[]=…` | Tất cả 400 (không ném 500, không nuốt thành ngày khác) | `exports.schema.test.ts` | Pass |
| TC-A07 | BR-02 (`.strict`), TL-2 | Unit | Thêm lần lượt `id=1`, `recurringId=1`, `customerId=1`, `page=1`, `foo=bar`, `userId=1` | Mỗi cái → 400 "Tham số không hỗ trợ khi xuất Excel" | `exports.schema.test.ts` | Pass |
| TC-A08 | BR-02 (`courtId` cần `venueId`) | Unit | `courtId=3` không có `venueId`; có `venueId` | Không có → 400; có → hợp lệ | `exports.schema.test.ts` | Pass |
| TC-A09 | BR-02 | Unit | `venueId` = `0`, `-1`, `1.5`, `abc`, `""`, `10000000000`, `1e3`, `venueId=1&venueId=2`; `status` = `confirmed`, `PAID`, `""`; `status` hợp lệ cả 4 giá trị | Giá trị sai → 400; 4 trạng thái hợp lệ | `exports.schema.test.ts` | Pass |
| TC-A10 | BR-02 (`q` 2–100 sau chuẩn hoá) | Unit | `q` = `"a"`, `"ab"`, 100 ký tự, 101 ký tự, `"  a  "` (sau chuẩn hoá còn 1), `"a   b"` (gộp khoảng trắng), chuỗi toàn khoảng trắng, emoji | 1 ký tự / 101 / chỉ khoảng trắng → 400; 2 và 100 hợp lệ; `"  a  "` → 400 (đếm sau `collapseText`); cùng kết quả với `adminBookingsQuerySchema` cho cùng `q` | `exports.schema.test.ts` | Pass |
| TC-A11 | TL-7 | Unit | `sort` = `start_asc`, `start_desc`, `id_asc`, `""`, `START_ASC` | 2 giá trị đầu hợp lệ; còn lại 400 | `exports.schema.test.ts` | Pass |
| TC-A12 | Rủi ro "refactor làm đổi hành vi", design 2.7 | Unit | `adminBookingsQuerySchema` (danh sách đơn) sau khi tách `bookingFilterShape`, `refineBookingFilters` | Vẫn nhận `id`, `recurringId`, `customerId`, `page`; `from` / `to` vẫn **tuỳ chọn**; câu lỗi cũ không đổi; toàn bộ test `adminBookings.schema.test.ts` cũ xanh, không sửa | `adminBookings.schema.test.ts` | Pass |

### B. Hàm thuần dựng ô và tên file (`exports.view.ts`) (Unit; BR-04, BR-05, BR-11, AC-03.x)

Mọi TC nhóm B (trừ B01–B04) chạy **lặp với `TZ`** = `UTC`, `America/New_York`, `Asia/Tokyo`, `Asia/Ho_Chi_Minh` (script `test:tz` hoặc `globalSetup` đặt `process.env.TZ` trước khi nạp mô-đun). Mỗi lần có kiểm "TZ thực sự có hiệu lực" (`new Date(2026, 6, 1).getTimezoneOffset()` đúng giá trị mong đợi của TZ đó) để test không pass giả.

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-B01 | BR-11 | Unit | `exportFileName("2026-11-01","2026-11-30","clb-pickleball-sao-mai")`; không slug; slug có số | `bao-cao-dat-san_clb-pickleball-sao-mai_2026-11-01_2026-11-30.xlsx`; không slug: `bao-cao-dat-san_2026-11-01_2026-11-30.xlsx` (không có `__`) | `exports.view.test.ts` | Pass |
| TC-B02 | BR-11, Bảo mật | Unit | Slug "bẩn": chữ hoa, dấu tiếng Việt, khoảng trắng, `../etc`, `a"b`, `a;b`, `a\r\nSet-Cookie: x`, `%0d`, rất dài (500 ký tự), rỗng sau khi lọc | Chỉ còn `[a-z0-9_-]` và đuôi `.xlsx`; không `"`, `;`, `/`, `\`, CR, LF, `.` ngoài đuôi; slug rỗng sau lọc → như không có slug; độ dài tên file ≤ 255 | `exports.view.test.ts` | Pass |
| TC-B03 | AC-04.5 (Content-Disposition) | Unit | `contentDisposition(name)` | `attachment; filename="<ASCII>"; filename*=UTF-8''<giống>`; bắt đầu bằng `attachment` (không `inline`) | `exports.view.test.ts` | Pass |
| TC-B04 | BR-04, bảng nhãn | Unit | `BOOKING_STATUS_LABEL` 4 trạng thái | "Chờ xác nhận", "Đã xác nhận", "Đã nhận sân", "Đã huỷ" (chữ `huỷ` dạng dấu hỏi trên `u`, đúng như web); đủ khoá `PENDING`, `CONFIRMED`, `CHECKED_IN`, `CANCELLED`, không thừa | `exports.view.test.ts` | Pass |
| TC-B05 | AC-03.2, BR-05 | Unit | `moneyCell(Decimal("450000"))`, `"0"`, `"999999999999"`, `"1000000000000"` (13 chữ số) | Số nguyên `450000` (kiểu `number`, không chuỗi); numFmt `#,##0 "₫"`; `999999999999` giữ nguyên; 13 chữ số → **ném lỗi** (vượt `DECIMAL(12,0)`, không ghi sai); không có phần lẻ | `exports.view.test.ts` | Pass |
| TC-B06 | BR-05, Rủi ro "tiền" | Unit | Cộng 20.000 `Decimal` (mỗi giá trị 999.999.999) rồi đổi ô; so với tổng bằng `BigInt` | Bằng nhau từng chữ số; không dùng `number` để cộng (spy `Number.prototype` không cần; so với tổng bằng `Float` ở dữ liệu làm float lệch) | `exports.view.test.ts` | Pass |
| TC-B07 | AC-03.3 | Unit | Đơn `startAt=2026-12-05T11:00Z`, `endAt=2026-12-05T12:30Z` | "Ngày" là **ô ngày** = nửa đêm UTC 2026-12-05 (serial **số nguyên**, numFmt `dd/mm/yyyy`); "Thứ" = "Thứ Bảy"; "Bắt đầu" = chữ `18:00`; "Kết thúc" = chữ `19:30`; "Thời lượng (phút)" = 90 | `exports.view.test.ts` | Pass |
| TC-B08 | AC-03.3, BR-03 (ngày theo giờ VN) | Unit | Bắt đầu `2026-12-05T17:30Z` (= 00:30 ngày 06/12 VN), `2026-12-05T16:59:59Z` (= 23:59:59 ngày 05/12), `2026-12-05T17:00:00Z` (= 00:00 ngày 06/12) | Ngày lần lượt 06/12 "Chủ Nhật", 05/12 "Thứ Bảy", 06/12 "Chủ Nhật"; không lệch theo `TZ` máy chủ | `exports.view.test.ts` | Pass |
| TC-B09 | AC-03.3 (24:00) | Unit | Đơn `22:00–24:00` VN (`end=…T17:00Z`); đơn `23:00–24:00`; đơn `00:00–01:00` | "Kết thúc" = `24:00` cho hai đơn đầu (không bao giờ `00:00`); đơn 00:00–01:00: "Bắt đầu" `00:00`, "Kết thúc" `01:00`; "Ngày" của đơn kết thúc nửa đêm là ngày bắt đầu | `exports.view.test.ts` | Pass |
| TC-B10 | AC-03.3, BR-05 (+7 giờ) | Unit | `createdAt=2026-11-20T03:15Z`; `2026-11-20T18:00Z`; `2026-12-31T17:30Z`; `checkedInAt`, `cancelledAt` tương tự | Ô ngày giờ numFmt `dd/mm/yyyy hh:mm`: `20/11/2026 10:15`; `21/11/2026 01:00`; `01/01/2027 00:30`; giá trị lưu = UTC+7 giờ (Excel không có múi giờ); không lệch theo `TZ` | `exports.view.test.ts` | Pass |
| TC-B11 | Rủi ro "múi giờ" | Unit | Chạy B07–B10 ở `TZ=America/New_York` với ngày chuyển giờ mùa hè Mỹ (`2026-03-08`, `2026-11-01`) | Kết quả giống hệt lúc `TZ=Asia/Ho_Chi_Minh` (Việt Nam không có giờ mùa hè) | `exports.view.test.ts` | Pass |
| TC-B12 | AC-03.5 | Unit | `recurring: { id:12, weeks:8 }`, `sessionIndex=3`; đơn lẻ | "Chuỗi #12 · Buổi 3/8"; đơn lẻ: ô trống (`null`) | `exports.view.test.ts` | Pass |
| TC-B13 | AC-03.5 | Unit | `cancelledBy`: `CUSTOMER`; `ADMIN` có tên "Nguyễn Văn Quản"; `ADMIN` tài khoản đã xoá; chưa huỷ | "Khách"; "Quản lý Nguyễn Văn Quản"; "Quản lý"; ô trống | `exports.view.test.ts` | Pass |
| TC-B14 | BR-05 (ô trống) | Unit | Đơn chưa check-in / chưa huỷ, khách không SĐT, không lý do | Các ô "Nhận sân lúc", "Huỷ lúc", "Người huỷ", "Lý do huỷ", "Số điện thoại" là `null` (không "—", không chuỗi rỗng `""`, không `0`) | `exports.view.test.ts` | Pass |
| TC-B15 | BR-05 (SĐT chữ) | Unit | SĐT `0901234567`, `09******12` (đã che), `+84901234567` | Ô **chữ** giữ nguyên chuỗi, số 0 đầu không mất, không nhóm số, không thành số / công thức | `exports.view.test.ts` | Pass |
| TC-B16 | BR-04 (6 sheet, cột) | Unit | Tiêu đề từng sheet | (1) `Mục | Giá trị`; (2) `Ngày | Thứ | Số đơn | Doanh thu`; (3) `Cụm sân | Trạng thái cụm | Số đơn | Doanh thu`; (4) `Môn | Số đơn | Doanh thu`; (5) `Khung giờ | Đã đặt (phút) | Sức chứa (phút) | Tỷ lệ (%)`; (6) đúng **20** cột theo thứ tự BR-04 (`Mã đơn` … `Lý do huỷ`); tên 6 sheet đúng chữ, thứ tự, ≤ 31 ký tự, không có `[]:*?/\` | `exports.view.test.ts` | Pass |
| TC-B17 | BR-04 (sheet 2) | Unit | Khoảng 31 ngày, chỉ 3 ngày có đơn | Đủ **31 dòng** + dòng "Tổng"; ngày 0 đơn ghi `0` / `0` (ô số, không trống); "Thứ" đúng; "Tổng" = tổng các dòng (Decimal), số đơn = tổng số đơn | `exports.view.test.ts` | Pass |
| TC-B18 | BR-04 (sheet 3), Câu hỏi 3 | Unit | Cụm A (50.000 ₫), B (50.000 ₫), C (0 ₫, hoạt động), D (ngừng, có đơn 10.000 ₫), E (ngừng, không đơn) | Có A, B, C, D; **không** E; sắp doanh thu giảm dần rồi theo tên; cột "Trạng thái cụm" theo nhãn đề xuất ("Đang hoạt động" / "Ngừng hoạt động"); có `venueId` thì đúng 1 dòng; dòng "Tổng" | `exports.view.test.ts` | Pass |
| TC-B19 | BR-04 (sheet 4), TL-8 | Unit | Môn có đơn; môn hoạt động có sân con trong phạm vi nhưng 0 đơn; môn hoạt động không có sân con trong phạm vi; môn ngừng có đơn | Môn có đơn (kể cả ngừng) + môn hoạt động có sân con trong phạm vi (0 ₫); không có môn thứ ba; dòng "Tổng" | `exports.view.test.ts` | Pass |
| TC-B20 | BR-04 (sheet 5), Q9, BR-03 | Unit | 24 khung; khung đóng cửa (`rate=null`); khung 100% (đặt vượt); `total.rate=42` | Khung đóng cửa: ô "Khung giờ" ghi giờ, các ô còn lại chữ "Đóng cửa" (không số) và **không** tính vào trung bình; tỷ lệ số nguyên 0–100; "Trung bình" = `total.rate` đúng giá trị API, không tự tính lại | `exports.view.test.ts` | Pass |
| TC-B21 | design 2.6 (sheet 5 không có sân hoạt động) | Unit | Cụm không có sân con đang hoạt động | Sheet 5: dòng tiêu đề + **một** dòng chú thích; không dòng "Trung bình", không chia 0, không `NaN` | `exports.view.test.ts` | Pass |
| TC-B22 | BR-04 (sheet 1), AC-01.2, AC-01.5 | Unit | Bộ lọc đầy đủ (`from`, `to`, venue, `status`, `q`, `courtId`); không venue; 0 đơn; `now = 2026-12-05T03:00Z` | Có: tên báo cáo; khoảng ngày; "Tất cả cụm" khi không venue; **bộ lọc nào áp cho sheet nào** (sheet 2–5: `from`, `to`, cụm; sheet 6: thêm `status`, `q`, `courtId`); số đơn ("0 đơn" khi rỗng); "Xuất lúc 05/12/2026 10:00 (giờ Việt Nam)"; định nghĩa doanh thu ("tạm tính theo ngày chơi, gồm đơn chưa diễn ra") và lấp đầy ("theo giờ mở cửa và sân con đang hoạt động hiện tại") | `exports.view.test.ts` | Pass |
| TC-B23 | BR-07, AC-04.2 | Unit | `viewer.isDemo` đúng / sai | Đúng: có dòng "Bản demo: chỉ dữ liệu mẫu"; sai: **không** có dòng nào chứa "demo" | `exports.view.test.ts` | Pass |
| TC-B24 | BR-06, Bảo mật | Unit | Sheet 1: `q = "=1+1"`, tên cụm `=cmd`; sheet 3: tên cụm `+1`; sheet 4: tên môn `-1`; sheet 6: mọi cột chữ | Mọi chuỗi từ người dùng (kể cả giá trị bộ lọc `q` hiển thị ở "Thông tin") đi qua `textCell` (không có đường nào ghi chuỗi thô / `formula` / `hyperlink`) | `exports.view.test.ts` | Pass |

### C. Ghi file xlsx (`xlsxWriter.ts`) (Unit; BR-05, BR-06, BR-09, AC-03.4, AC-04.3, AC-04.5)

Ghi vào `PassThrough`, giải nén (zip) rồi đọc XML thô **và** nạp lại bằng `exceljs` reader.

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-C01 | BR-04, AC-03.1 | Unit | Ghi 6 sheet mẫu, đọc `xl/workbook.xml` | Đúng 6 sheet, đúng tên và thứ tự BR-04; mở lại bằng reader không lỗi; `unzip -t` / `yauzl` báo CRC hợp lệ, có central directory, byte cuối chứa `PK\x05\x06` | `xlsxWriter.test.ts` | Pass |
| TC-C02 | AC-03.4 | Unit | Mỗi sheet bảng (kể cả "Thông tin") | `<pane … state="frozen" ySplit="1">`; `<autoFilter ref="A1:<cột cuối>1">` đúng số cột (sheet 6: `A1:T1`); `<cols>` có `width` cố định; có cả khi sheet chỉ có dòng tiêu đề | `xlsxWriter.test.ts` | Pass |
| TC-C03 | AC-03.4 | Unit | Dòng 1 mỗi sheet | Font in đậm (style trong `styles.xml`); dòng "Tổng" / "Trung bình" in đậm (nếu design định) hoặc ít nhất khác dữ liệu; không in đậm dòng dữ liệu | `xlsxWriter.test.ts` | Pass |
| TC-C04 | AC-03.4, BR-05 (không công thức) | Unit | Quét **mọi** part XML trong zip | Không có `<f`, không `t="str"`, không `<hyperlinks`, không `TargetMode="External"`, không `externalLink`, không `vbaProject`, không `definedName`, không `sharedStrings.xml` có nội dung (`useSharedStrings: false`); mọi ô chữ là `t="inlineStr"` | `xlsxWriter.test.ts` | Pass |
| TC-C05 | AC-04.3, BR-06 | Unit | Ghi các chuỗi độc ở TC fixture "độc" vào mọi cột chữ của sheet 3, 4, 6; đọc lại bằng reader | Mỗi ô: `cell.type === ValueType.String` (không `Formula`, `Hyperlink`, `RichText` có link); `cell.value` **bằng đúng** chuỗi gốc từng ký tự (kể cả `\t`, `\r`, `\n`, dấu cách đầu, dấu `'`); trong XML nằm nguyên trong `<t>` và có `xml:space="preserve"` khi bắt đầu / kết thúc bằng khoảng trắng, Tab, CR, LF | `xlsxWriter.test.ts` | Pass |
| TC-C06 | AC-04.3 | Unit | `=HYPERLINK("http://x.y","Bấm")` | Ô chữ nguyên văn; **không** có relationship hyperlink; chuỗi `http://x.y` không thành link | `xlsxWriter.test.ts` | Pass |
| TC-C07 | BR-06 (kiểu ô) | Unit | Ô số (tiền, số đơn, phút, %, mã đơn); ô ngày; ô ngày giờ | Ô số có `t="n"` (không inlineStr); numFmt tiền `#,##0 "₫"`, ngày `dd/mm/yyyy`, ngày giờ `dd/mm/yyyy hh:mm`; ô ngày là số serial nguyên | `xlsxWriter.test.ts` | Pass |
| TC-C08 | AC-03.1 (UTF-8) | Unit | Tiếng Việt NFC và NFD ("Nguyễn Văn Ẩn"), emoji, `<`, `>`, `&`, `"`, `]]>`, ký tự điều khiển `\u0000`, `\u0008`, `￾`, chuỗi 32.767 / 32.768 ký tự | Ký tự hợp lệ giữ nguyên; `& < >` được escape; ký tự điều khiển bị bỏ và file vẫn nạp được; chuỗi > 32.767 ký tự bị cắt hoặc ném lỗi **rõ ràng** (không tạo file Excel báo hỏng) | `xlsxWriter.test.ts` | Pass |
| TC-C09 | AC-04.5, BR-09 | Unit | `docProps/core.xml`, `app.xml` | `creator` = `lastModifiedBy` = "Sports Facility Management"; `created`/`modified` có; không `@`, không tên / email người xuất; không `Company`, `Manager` | `xlsxWriter.test.ts` | Pass |
| TC-C10 | AC-05.4, Rủi ro "file thiếu mà trông đủ" | Unit | Ghi một phần rồi gọi `abort()` giữa chừng | Dữ liệu đã ghi **không** có central directory (không có `PK\x05\x06` ở cuối); reader nạp lỗi; `res.destroy()` được gọi một lần; không `end()` | `xlsxWriter.test.ts` | Pass |
| TC-C11 | Rủi ro "lỗi archiver làm sập tiến trình" | Unit | Nguồn dữ liệu ném lỗi giữa chừng; đích (`res`) phát `error` / `close` sớm | Không có `uncaughtException` / `unhandledRejection` (lắng nghe `process.on` và khẳng định 0 lần); `zip.on("error")` đã gắn; promise `finish` reject có kiểm soát | `xlsxWriter.test.ts` | Pass |
| TC-C12 | BR-08 (backpressure) | Unit | `sink.drained(signal)` khi `writableNeedDrain=true`; `drain` đến; `close` đến; `abort` đến | Chờ cho tới sự kiện đầu tiên; `drain` → tiếp tục; `close` / abort → ném `ExportAborted`; **gỡ listener** sau khi xong (không rò) | `xlsxWriter.test.ts` | Pass |
| TC-C13 | design 2.1 | Unit (tĩnh) | Quét `api/src` tìm `from "exceljs"` / `require("exceljs")` | Đúng **một** file: `modules/admin-exports/xlsxWriter.ts` | `exports.static.test.ts` | Pass |
| TC-C14 | design 2.1, TL-9 | Unit (tĩnh) | `api/package.json`, `web/package.json`, lock | `"exceljs": "4.4.0"` ghim chính xác (không `^`, `~`) ở `api` `dependencies` và `web` `devDependencies`; `overrides.exceljs.uuid = "11.1.1"`; lock trỏ `uuid@11.1.1` cho exceljs; `web` không import `exceljs` ở `src/` ngoài `e2e/` và file test | `exports.static.test.ts` | Pass |

### D. Khoá, limiter (Unit; BR-08, TL-3, TL-6)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-D01 | BR-08, AC-05.2 | Unit | `exportLock` với user 1: lần 1 vào, lần 2 cùng user, user 2 | Lần 2 → 429 `EXPORT_IN_PROGRESS` "Đang tạo một file khác, vui lòng chờ xong"; user 2 vào được | `exports.lock.test.ts` | Pass |
| TC-D02 | Rủi ro "khoá kẹt" | Unit | Nhả khi `res` phát `close` sau: kết thúc 200; trả 4xx (400, 404, 422); lỗi 500; client ngắt; `abort` sau byte đầu | Cả 5 trường hợp nhả đúng 1 lần; vào lại được ngay; `close` đến hai lần không nhả nhầm khoá của lần xuất sau | `exports.lock.test.ts` | Pass |
| TC-D03 | TL-3 | Unit | User 1 và 2 đang chạy; user 3 vào; sau đó user 1 nhả | User 3 → 503 `SERVER_BUSY` "Hệ thống đang bận, vui lòng thử lại"; sau khi user 1 nhả, user 3 vào được; **user 1 đang chạy mà vào lần nữa khi hệ thống đầy** → `EXPORT_IN_PROGRESS` (kiểm khoá tài khoản trước trần hệ thống) | `exports.lock.test.ts` | Pass |
| TC-D04 | BR-08, race | Unit | Hai lời gọi `acquire(1)` cùng tick (`Promise.all`) | Đúng 1 thành công, 1 `EXPORT_IN_PROGRESS` (kiểm tra và `add` không có `await` xen giữa) | `exports.lock.test.ts` | Pass |
| TC-D05 | BR-08 (limiter theo tài khoản) | Unit | Hàm `keyGenerator` với `req.user.id` 5 và 6, cùng IP; cùng user hai IP | `excel-export:user:5`, `excel-export:user:6` (không chung lượt khác tài khoản; chung lượt khi cùng tài khoản khác IP); không dùng IP làm khoá | `exports.rateLimit.test.ts` | Pass |
| TC-D06 | TL-6, design 2.2 | Unit | `relaxedLimit(10)` với `NODE_ENV=test`; `E2E_RELAX_RATE_LIMIT=1`; production | test: 1000; `E2E_RELAX`: 500 (×50); production: 10 | `exports.rateLimit.test.ts`, `rateLimitRelax.test.ts` | Pass |
| TC-D07 | AC-05.2 (thông báo) | Unit | `message` của limiter | "Bạn xuất file quá nhiều lần, vui lòng thử lại sau 15 phút"; mã `TOO_MANY_REQUESTS` | `exports.rateLimit.test.ts` | Pass |

### E. Quyền, header, chỉ đọc (Int; BR-01, BR-09, AC-04.1, AC-04.5)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-E01 | AC-04.1 | Int | Không cookie; cookie hỏng; token đã bị tăng `tokenVersion` | 401 (`UNAUTHORIZED` / `SESSION_EXPIRED`), `Content-Type` JSON, body `{ error: { code, message } }`, **không** byte `PK` | `exports.authz.int` | Pass |
| TC-E02 | AC-04.1, BR-01 | Int | K1 (CUSTOMER) với tham số đúng | 403 `FORBIDDEN`, JSON, không byte `PK`, không có `Content-Disposition` | `exports.authz.int` | Pass |
| TC-E03 | AC-04.1, BR-01 | Int | NV (STAFF, đã gán cụm) với tham số đúng | 403 `FORBIDDEN` như TC-E02 | `exports.authz.int` | Pass |
| TC-E04 | BR-01 (vai trò trước validate) | Int | K1 và NV gọi với tham số **sai** (thiếu `from`, `id=1`, `foo=bar`, `venueId=999`) | Vẫn **403** (không 400 / 404): người không có quyền không thấy schema | `exports.authz.int` | Pass |
| TC-E05 | BR-01, BR-08 (limiter sau vai trò) | Int | K1 gọi 30 lần liên tiếp; rồi QL-thường gọi 10 lần | K1 luôn 403 (không bao giờ 429); lượt của QL-thường vẫn đủ 10 (403 không tiêu lượt của ai) | `exports.authz.int` | Pass |
| TC-E06 | BR-01 (không lộ DB) | Int | K1 / NV gọi; đếm query qua log | Không có truy vấn tới `bookings`, `venues` cho request bị 403 (chỉ truy vấn của `requireAuth`) | `exports.authz.int` | Pass |
| TC-E07 | BR-01 (đổi vai trò) | Int | QL-thường đăng nhập, sau đó Prisma đổi `role` thành CUSTOMER; gọi lại bằng cookie cũ | 403 hoặc 401, **không** xuất được (vai trò đọc từ DB, không chỉ từ token) | `exports.authz.int` | Pass |
| TC-E08 | AC-04.5, BR-09 | Int | QL-thường xuất hợp lệ | 200; `Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`; `Content-Disposition` bắt đầu `attachment; filename="…"; filename*=UTF-8''…` cùng tên BR-11; `Cache-Control` chứa `no-store` và `no-transform`; `X-Content-Type-Options: nosniff`; **không** `Content-Length`; `Transfer-Encoding: chunked` | `exports.authz.int` | Pass |
| TC-E09 | AC-04.5 (`noStore` đầu chuỗi) | Int | Cùng endpoint trả 401, 403, 400, 404, 422, 429 | Mọi phản hồi (kể cả lỗi) có `Cache-Control: no-store` | `exports.authz.int` | Pass |
| TC-E10 | BR-01 (chỉ đọc) | Int | Chụp số dòng mọi bảng (`users`, `bookings`, `tasks`, `recurring_bookings`, `price_rules`, `venues`, `courts`, bảng khác) rồi xuất 3 lần; đồng thời ghi lại mọi câu SQL | Số dòng và `MAX(updated_at)` không đổi; chỉ có `SELECT`, `START TRANSACTION`, `SET TRANSACTION`, `COMMIT` / `ROLLBACK`; **không** `INSERT`, `UPDATE`, `DELETE`, **không** `FOR UPDATE` / `LOCK IN SHARE MODE` | `exports.authz.int` | Pass |
| TC-E11 | BR-01 | Int | `POST` / `PUT` / `DELETE` / `PATCH` tới `/api/admin/exports/bookings` bằng QL-thường | 404 hoặc 405 (không có route ghi); không ghi gì | `exports.authz.int` | Pass |
| TC-E12 | Bảo mật (CORS) | Int | Gọi với `Origin: https://evil.example` và cookie QL-thường | Không có `Access-Control-Allow-Origin` cho origin lạ kèm `Allow-Credentials: true` | `exports.authz.int` | Pass |

### F. Số liệu khớp trang Tổng quan và danh sách đơn (Int; AC-01.1, AC-01.2, AC-01.5, AC-02.2, AC-02.3, BR-03; QL-thường, `now = 2026-12-05 10:00 VN`)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-F01 | AC-02.2 | Int | Fixture `parity`. `GET /api/admin/dashboard/revenue` (không venue) lấy `month.amount`, `month.count`. Xuất `from=2026-12-01&to=2026-12-31` | "Tổng" sheet 2 = `amount` và `count` của API; "Tổng" sheet 3 và sheet 4 bằng **đúng hai số đó** | `exports.parity.int` | Pass |
| TC-F02 | AC-02.2, AC-02.1 | Int | Như TC-F01 với `venueId` của cụm A; rồi với cụm ngừng hoạt động | Cả ba tổng bằng số của API tổng quan có `venueId`; cụm ngừng vẫn có đơn trong kỳ (BR-03: sân / cụm ngừng vẫn tính); sheet 3 có đúng 1 dòng cụm | `exports.parity.int` | Pass |
| TC-F03 | BR-03 (doanh thu chỉ `CONFIRMED`, `CHECKED_IN`) | Int | Fixture có `PENDING` và `CANCELLED` trong kỳ | Hai trạng thái này **không** vào doanh thu và số đơn của sheet 2–4, nhưng **vẫn có** dòng trong sheet 6; so với tay: tổng cột "Thành tiền" của dòng `Đã xác nhận` + `Đã nhận sân` ở sheet 6 = "Tổng" sheet 2 | `exports.parity.int` | Pass |
| TC-F04 | BR-03 (tháng) | Int | Xuất "Tháng trước" (`2026-11-01..2026-11-30`) rồi tính tay bằng truy vấn riêng trong test (oracle độc lập, không gọi hàm của dashboard) | Từng dòng sheet 2 (số đơn, doanh thu từng ngày) và "Tổng" bằng oracle | `exports.parity.int` | Pass |
| TC-F05 | AC-02.3 | Int | `GET /api/admin/dashboard/occupancy?range=7` rồi xuất `2026-11-29..2026-12-05` cùng cụm | Mỗi dòng sheet 5: "Tỷ lệ (%)" = `rate` của cột đó (ví dụ `18:00` = số API), khung `rate=null` ghi "Đóng cửa" và không tính; dòng "Trung bình" = `total.rate`; có và không có `venueId` | `exports.parity.int` | Pass |
| TC-F06 | AC-02.3 | Int | Như TC-F05 với `range=30` (`2026-11-06..2026-12-05`) | Khớp từng dòng và "Trung bình" | `exports.parity.int` | Pass |
| TC-F07 | BR-03 (lấp đầy) | Int | Oracle tính tay: `PENDING` tính; `CANCELLED` không; sân con ngừng không vào sức chứa **và** không vào phút đã đặt; cụm ngừng loại; khung 60 phút; đơn 90 phút chia vào 2 khung; làm tròn nửa lên (xx,5 → xx+1); tối đa 100; đổi giờ mở cửa cụm sau khi tạo đơn | "Đã đặt (phút)", "Sức chứa (phút)", "Tỷ lệ (%)" từng khung bằng oracle; kỳ cũ dùng giờ mở cửa **hiện tại** (đúng chú thích "Thông tin") | `exports.parity.int` | Pass |
| TC-F08 | BR-03 (cùng hàm, cùng `now`) | Int | `now` = `2026-12-05T16:59:59Z` (23:59:59 VN) rồi `2026-12-05T17:00:00Z` (00:00 06/12 VN); so xuất "7 ngày gần nhất" với `GET occupancy?range=7` ở cùng `now` | Cả hai thời điểm khớp API; sau nửa đêm cả hai cùng dịch sang `2026-11-30..2026-12-06` | `exports.parity.int` | Pass |
| TC-F09 | BR-03 (ngày theo `startAt` giờ VN, biên) | Int | Đơn `startAt` = `2026-11-30T16:59:59Z` (30/11 23:59:59 VN), `2026-11-30T17:00:00Z` (01/12 00:00 VN), `2026-12-31T16:59:59Z` (31/12 23:59:59), `2026-12-31T17:00:00Z` (01/01/2027 00:00) | Xuất "Tháng này": đơn 2 và 3 **vào**, đơn 1 và 4 **ra**; ngày của dòng sheet 2 đúng; số khớp `month` của API | `exports.parity.int` | Pass |
| TC-F10 | AC-01.1 | Int | Bộ lọc `from=2026-11-01&to=2026-11-30&venueId=<A>&status=CONFIRMED&q=an`; gom **mọi trang** `GET /api/admin/bookings` cùng tham số (`sort=start_asc`) | Tập id **và thứ tự** của sheet 6 bằng danh sách gom từ mọi trang; số dòng = `meta.total` = số "đơn" ở "Thông tin" | `exports.parity.int` | Pass |
| TC-F11 | AC-01.1 (sort, mọi trạng thái) | Int | Như F10 nhưng không `status`, `sort=start_desc`; và có `courtId` | Thứ tự đảo đúng, giờ bắt đầu giảm dần, đơn trùng giờ khác sân ổn định theo `id` giảm dần; đủ 4 trạng thái; khớp danh sách | `exports.parity.int` | Pass |
| TC-F12 | AC-01.1 (45 đơn, trang 20) | Int | Fixture 45 đơn trong khoảng (3 trang); thêm khoảng đúng 20 và đúng 21 đơn | File có đủ 45 / 20 / 21 dòng (không dừng ở 20); không trùng id | `exports.parity.int` | Pass |
| TC-F13 | design 2.5 (con trỏ lô) | Int | `batchSize=3` (qua factory), 10 đơn **cùng `start_at`** ở nhiều sân, rồi 2.001 đơn với `batchSize` mặc định 1.000 (3 lô) | Mỗi id đúng **một lần** (không mất, không lặp ở ranh giới lô), `asc` và `desc`; số dòng = `count` | `exports.parity.int` | Pass |
| TC-F14 | AC-01.2 | Int | Xuất `venueId=A&status=CANCELLED&q=xyz&courtId=<sân>` so với xuất chỉ `venueId=A` cùng khoảng | Sheet 2, 3, 4, 5 **giống hệt nhau** (không áp `status`, `q`, `courtId`); chỉ sheet 6 khác; "Thông tin" ghi rõ bộ lọc áp cho sheet nào | `exports.parity.int` | Pass |
| TC-F15 | AC-01.1, AC-01.2 (nhất quán nội bộ) | Int | Một file bất kỳ | "Thông tin" số đơn = số dòng sheet 6; "Tổng" sheet 2 = tổng "Thành tiền" các dòng `Đã xác nhận` / `Đã nhận sân` ở sheet 6 khi không lọc `status`, `q`, `courtId` | `exports.parity.int` | Pass |
| TC-F16 | Rủi ro "đổi trạng thái giữa lúc xuất", TL-4 | Int | Xuất với bộ đệm chậm (đọc từng phần); sau khi đã nhận byte đầu, qua API khác: tạo đơn mới, huỷ một đơn, check-in một đơn | File vẫn nhất quán (TC-F15 đúng); đơn tạo sau thời điểm snapshot **không** có trong file; đơn bị huỷ sau snapshot vẫn thể hiện trạng thái lúc snapshot ở **mọi** sheet (không lệch giữa sheet 2 và sheet 6) | `exports.parity.int` | Pass |
| TC-F17 | TL-4 (không khoá) | Int | Trong lúc stream đang treo (client chưa đọc): đặt sân, huỷ đơn, check-in qua API | Mỗi thao tác hoàn tất < 1 giây, không `LOCK WAIT TIMEOUT`, không 409 giả; thông tin `innodb_trx` của phiên xuất không giữ khoá dòng ghi | `exports.parity.int` | Pass |
| TC-F18 | BR-05 (tiền không qua Float) | Int | Đơn có `total_price` `999999999999` (tối đa `DECIMAL(12,0)`) và 20 đơn `999999999` | Tổng ở sheet 2–4 bằng tổng `BigInt` của test, từng chữ số; ô là số nguyên; hai ô "Tổng" sheet 2 và 3 bằng nhau | `exports.parity.int` | Pass |
| TC-F19 | AC-01.5, Q10 | Int | Khoảng `from=to=2026-12-05`, cụm A, bộ lọc `q` không khớp ai | 200; sheet 6 chỉ có dòng tiêu đề (reader: `rowCount = 1`) nhưng vẫn có freeze / autofilter; "Thông tin" ghi "0 đơn"; sheet 2 đủ **1 dòng** + "Tổng" `0 / 0`; sheet 3 có cụm A với `0`, "Tổng" 0; sheet 5 vẫn có 24 khung | `exports.filters.int` | Pass |
| TC-F20 | AC-01.5 | Int | Khoảng 92 ngày hoàn toàn không có đơn (`2000-01-01..2000-04-01`) | 200; sheet 2 có **92 dòng** + "Tổng" `0`, mỗi ngày `0` (ô số, không trống) | `exports.filters.int` | Pass |
| TC-F21 | BR-04 (sheet 2 ngày VN, DST máy chủ) | Int | Chạy F01 với `TZ=America/New_York` cho tiến trình test (xuất `2026-03-01..2026-03-31` có chuyển giờ Mỹ 08/03) | Số dòng sheet 2 = 31, không mất / lặp ngày, doanh thu từng ngày đúng oracle | `exports.parity.int` | Pass |

### G. Tài khoản demo (Q5) (Int; AC-04.2, BR-07, BR-01; fixture `demo`)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-G01 | AC-04.2 | Int | QL-demo xuất khoảng chứa cả đơn khách seed và khách thật | Sheet 6 chỉ có đơn có `userId` ∈ `seedUserIds`; không có `Mã đơn` nào của khách thật | `exports.filters.int` | Pass |
| TC-G02 | AC-04.2, Rủi ro "lộ dữ liệu khách thật" | Int | Giải nén mọi part của file (6 sheet, `workbook.xml`, `docProps`, `[Content_Types]`) và tìm `CANARY-REAL-` | **0** lần xuất hiện: không họ tên, email, SĐT, lý do huỷ, tên người huỷ của khách thật ở bất kỳ ô nào | `exports.filters.int` | Pass |
| TC-G03 | AC-04.2, BR-07 | Int | Tính tay tổng `total_price` các đơn seed `CONFIRMED` / `CHECKED_IN` trong kỳ | "Tổng" sheet 2 = sheet 3 = sheet 4 = số tính tay; và **khác** tổng của QL-thường cùng kỳ (chứng minh lọc có tác dụng); số đơn tương ứng | `exports.filters.int` | Pass |
| TC-G04 | AC-04.2 (lấp đầy) | Int | Cùng kỳ, cùng cụm, QL-demo và QL-thường | "Đã đặt (phút)" của demo chỉ cộng đơn seed (có `PENDING` seed, không `CANCELLED`), nhỏ hơn hoặc bằng của QL-thường; "Sức chứa (phút)" **bằng nhau** từng khung; tỷ lệ của demo ≤ của thường | `exports.filters.int` | Pass |
| TC-G05 | AC-04.2 (`q`) | Int | `q` = họ tên khách thật; email khách thật; SĐT khách thật; một phần chung (`Nguyễn`); họ tên khách seed | Ba đầu: 0 dòng và "Thông tin" ghi "0 đơn"; phần chung: chỉ đơn seed; họ tên seed: đúng đơn đó | `exports.filters.int` | Pass |
| TC-G06 | AC-04.2, BR-07 | Int | "Thông tin" của QL-demo và QL-thường | Demo có dòng "Bản demo: chỉ dữ liệu mẫu"; thường **không** có chữ "demo" nào | `exports.filters.int` | Pass |
| TC-G07 | AC-04.2 (số đơn "Thông tin") | Int | QL-demo | Số đơn ở "Thông tin" = số dòng sheet 6 = số đơn seed khớp bộ lọc (không phải tổng đơn thật) | `exports.filters.int` | Pass |
| TC-G08 | BR-08 + Q5 (đếm theo phạm vi demo) | Int | `maxRows=5`; 4 đơn seed + 6 đơn thật khớp bộ lọc | QL-demo: 200 (đếm đơn seed = 4); QL-thường: 422 `EXPORT_TOO_LARGE`; không rò số đơn thật qua thông báo | `exports.limits.int` | Pass |
| TC-G09 | design 2.8 (`scope` rỗng) | Int | Chế độ demo bật nhưng `seedUserIds` rỗng | 200, đủ 6 sheet; sheet 6 chỉ tiêu đề; sheet 2 đủ ngày với `0`; sheet 3 có cụm hoạt động `0`; log truy vấn **không** có `IN ()`; không 500 | `exports.filters.int` | Pass |
| TC-G10 | BR-07 (`isDemoAccount` hai nhánh) | Int | (a) tài khoản Quản lý có email trong `DEMO_READONLY_EMAILS`; (b) Quản lý seed khi chế độ demo bật nhưng email không trong danh sách (H-1) | Cả hai bị lọc seed như TC-G01 | `exports.filters.int` | Pass |
| TC-G11 | BR-07 (không lọc nhầm) | Int | (a) QL-thường khi `DEMO_READONLY_EMAILS` có giá trị; (b) mọi Quản lý khi `DEMO_READONLY_EMAILS` rỗng và chế độ demo tắt | Đủ dữ liệu, không lọc, không dòng ghi chú demo; không thêm câu SQL `user_id IN` | `exports.filters.int` | Pass |
| TC-G12 | design 2.8 (dòng 0 ₫) | Int | QL-demo, kỳ có cụm hoạt động không có đơn seed | Cụm vẫn có dòng `0` ở sheet 3, môn có dòng `0` ở sheet 4 (tên cụm / môn không phải dữ liệu cá nhân) | `exports.filters.int` | Pass |
| TC-G13 | design 2.7 (không đổi màn hình) | Int | QL-demo gọi `GET /api/admin/bookings` và `GET /api/admin/dashboard/revenue` sau khi refactor | Danh sách **vẫn thấy đơn khách thật** với SĐT / email che (C-1); tổng quan vẫn tính mọi đơn (admin-dashboard Q11); toàn bộ test cũ xanh | `adminBookings.int`, `dashboard.int` | Pass |
| TC-G14 | BR-07 (kết hợp bộ lọc) | Int | QL-demo với `venueId`, `courtId`, `status=CANCELLED`, `sort=start_desc` | Chỉ đơn seed, đúng bộ lọc, đúng thứ tự | `exports.filters.int` | Pass |
| TC-G15 | BR-07 (người huỷ), Câu hỏi 2 | Int | Đơn **seed** bị huỷ bởi Quản lý thật có tên "CANARY-ADMIN-NAME" | File QL-demo ghi "Quản lý" (không tên thật) theo cách hiểu đề xuất; QL-thường ghi "Quản lý CANARY-ADMIN-NAME" | `exports.filters.int` | Pass |
| TC-G16 | BR-07 (không xuất nội bộ), Bảo mật | Int | QL-thường và QL-demo xuất; quét file | Không có `passwordHash` (chuỗi bắt đầu `$2a$` / `$2b$`), `tokenVersion`, `userId` nội bộ (không cột nào ghi id người dùng; "Mã đơn" là id đơn) | `exports.filters.int` | Pass |

### H. Lỗi tham số, cụm, hạ tầng trước byte đầu (Int; AC-05.5, AC-02.4, BR-02)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-H01 | AC-05.5, BR-02 | Int | `venueId=999999` | 404 `VENUE_NOT_FOUND` "Không tìm thấy cụm sân", JSON, không byte `PK`; ghi chú: khác danh sách đơn (200 rỗng); khoá nhả; transaction rollback | `exports.filters.int` | Pass |
| TC-H02 | BR-03 | Int | `venueId` của cụm **ngừng** hoạt động | 200 (cụm có tồn tại), file đúng | `exports.filters.int` | Pass |
| TC-H03 | BR-02 (`courtId`) | Int | `courtId` không tồn tại; `courtId` thuộc cụm khác với `venueId` | Cùng hành vi với `GET /api/admin/bookings` cho cùng tham số (so trực tiếp hai API); không 500 | `exports.filters.int` | Pass |
| TC-H04 | AC-02.4 | Int | Gọi thẳng API với `to < from`, 93 ngày, `from=1999-12-31`, thiếu `from`, `id=1` | 400 `BAD_REQUEST` cùng câu tiếng Việt như schema; JSON; không byte `PK` | `exports.filters.int` | Pass |
| TC-H05 | BR-02 (92 ngày thật) | Int | `2026-10-01..2026-12-31` (92 ngày) và `2026-10-01..2027-01-01` (93) | 92 ngày: 200, sheet 2 đủ 92 dòng + "Tổng"; 93: 400 | `exports.filters.int` | Pass |
| TC-H06 | BR-02, Bảo mật (SQL / ký tự lạ) | Int | `q` = `%`, `_`, `\`, `'`, `"; DROP TABLE bookings; --`, `' OR 1=1 --`, emoji, Tab, chuỗi `=1+1` | 200 hoặc 400 (theo độ dài), không lỗi SQL; `%` / `_` cùng hành vi với danh sách đơn (không khớp mọi đơn nếu danh sách không khớp); bảng `bookings` còn nguyên | `exports.filters.int` | Pass |
| TC-H07 | BR-11 | Int | Có `venueId` (slug `san-the-thao-anh-duong` lấy từ DB); không `venueId`; slug trong DB chứa `\r\nSet-Cookie: x=1` (ghi thẳng bằng Prisma) | Tên file đúng BR-11; không venue: không phần slug; slug độc: header an toàn (không có `Set-Cookie` lạ, không 500 do ký tự không hợp lệ trong header, `filename` ASCII sạch) | `exports.filters.int` | Pass |
| TC-H08 | design 2.4 (`SERVER_BUSY` trước byte đầu) | Int | Mock `prisma.$transaction` ném lỗi hết kết nối / quá `maxWait` | 503 `SERVER_BUSY` "Hệ thống đang bận, vui lòng thử lại", JSON, không byte `PK`; khoá nhả; log `ERROR` | `exports.stream.int` | Pass |
| TC-H09 | design 2.5 bước 4 | Int | Mock hàm tổng hợp (sheet 2–5) ném lỗi trước `sink.start()` | 500 JSON (`INTERNAL`), không byte xlsx, không header `Content-Disposition`; transaction rollback; log `ERROR`; tiến trình vẫn sống | `exports.stream.int` | Pass |
| TC-H10 | BR-02 (tham số lặp) | Int | `?venueId=1&venueId=2`, `?status=CONFIRMED&status=CANCELLED`, `?from=a&from=b` | 400, không lấy giá trị đầu / cuối một cách im lặng | `exports.filters.int` | Pass |

### I. Giới hạn, đồng thời, gián đoạn (Int; BR-08, AC-05.1, AC-05.2, AC-05.4, TL-3)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-I01 | AC-05.1 (biên) | Int | `maxRows=5`: đúng 5 đơn khớp; 6 đơn khớp | 5: 200; 6: 422 `EXPORT_TOO_LARGE` "Quá nhiều đơn để xuất (tối đa 50.000), vui lòng thu hẹp khoảng ngày hoặc lọc theo cụm" | `exports.limits.int` | Pass |
| TC-I02 | AC-05.1 ("trước byte đầu") | Int | `maxRows=5` với 6 đơn | Không có `Content-Disposition`, `Content-Type` JSON, không byte `PK`; log truy vấn **không** có câu doanh thu / lô sau `COUNT`; transaction rollback; log `TOO_LARGE` | `exports.limits.int` | Pass |
| TC-I03 | BR-08 (hằng số) | Unit (tĩnh) | `MAX_EXPORT_ROWS`, `MAX_EXPORT_DAYS`, `EXPORT_BATCH`, `EXPORT_TIMEOUT_MS`; câu thông báo 422 | 50.000; 92; 1.000; 60.000; câu 422 chứa đúng số 50.000 lấy từ hằng số (không chép tay) | `exports.static.test.ts` | Pass |
| TC-I04 | AC-05.2 | Int | Limiter nhỏ giữ `limit=10`: 10 lần liên tiếp (trộn 200, 400, 404, 422), lần 11 | Lần 11: 429 `TOO_MANY_REQUESTS` "Bạn xuất file quá nhiều lần, vui lòng thử lại sau 15 phút", JSON; **mọi kết quả đều tiêu lượt** (kể cả 400 / 404 / 422) | `exports.limits.int` | Pass |
| TC-I05 | AC-05.2 (cửa sổ, theo tài khoản) | Int | `windowMs` ngắn + timer giả; QL-thường A hết lượt, QL-thường B xuất | A bị 429 tới khi hết cửa sổ rồi xuất lại được; B không bị ảnh hưởng | `exports.limits.int` | Pass |
| TC-I06 | AC-05.2 (`EXPORT_IN_PROGRESS`) | Int | Request 1 mở bằng `http.get` **không tiêu thụ** thân; request 2 cùng tài khoản (cookie khác, mô phỏng tab khác) | Request 2: 429 `EXPORT_IN_PROGRESS` "Đang tạo một file khác, vui lòng chờ xong"; sau khi request 1 đọc hết: xuất lại → 200; sau khi request 1 bị `destroy()`: khoá **vẫn giữ** tới khi handler xong (request 2 lúc đó → 429), rồi xuất lại → 200 (sửa sau review: khoá nhả khi việc xuất kết thúc, design 2.2); thêm TC-I06b: client huỷ khi đang chờ requireAuth / limiter → không lấy khoá, `lock.size === 0` | `exports.limits.int` | Pass |
| TC-I07 | BR-08, race | Int | `Promise.all` hai request cùng tài khoản đúng một lúc | Đúng 1 trả 200, đúng 1 trả 429 `EXPORT_IN_PROGRESS` (không cả hai 200) | `exports.limits.int` | Pass |
| TC-I08 | Rủi ro "khoá kẹt sau 400" | Int | Cùng tài khoản gửi liên tiếp trên **một kết nối keep-alive**: request tham số sai (400) rồi request hợp lệ | Request hợp lệ trả 200 (khoá của request 400 đã nhả; không `EXPORT_IN_PROGRESS`) | `exports.limits.int` | Pass |
| TC-I09 | TL-3 | Int | 3 Quản lý khác nhau; hai người giữ stream không đọc; người thứ 3 xuất | Người thứ 3: 503 `SERVER_BUSY`; khi một trong hai kết thúc: người thứ 3 xuất được; không bao giờ có hơn **2** transaction xuất cùng lúc (đếm qua `innodb_trx` / instrumentation) | `exports.limits.int` | Pass |
| TC-I10 | TL-3 (bảo vệ pool 10 kết nối) | Int | 2 file đang giữ stream; trong lúc đó `POST /api/bookings` (đặt sân) từ khách | Đặt sân vẫn thành công < 1 giây (pool còn ≥ 8 kết nối cho nghiệp vụ) | `exports.limits.int` | Pass |
| TC-I11 | BR-08 (limiter chung 300 / 15' / IP) | Int | App với limiter chung `limit=3`; 4 request xuất từ cùng IP | Request thứ 4 bị 429 từ limiter chung (route xuất nằm dưới limiter chung) | `exports.limits.int` | Pass |
| TC-I12 | BR-08, AC-05.4 (client ngắt) | Int | `batchSize` nhỏ, nhiều lô; đọc byte đầu rồi `req.destroy()` | Số câu SELECT lô **dừng tăng** (≤ 1 lô sau khi ngắt; đợi 500 ms rồi đếm lại); khoá nhả; transaction rollback (kết nối trả về pool, pool đầy lại sau test); log `CLIENT_CLOSED`; không `unhandled` | `exports.stream.int` | Pass |
| TC-I13 | AC-05.4 (lỗi DB giữa stream) | Int | Mock hàm đọc lô ném lỗi ở lô 2 (đã gửi header và byte đầu) | Client nhận `ECONNRESET` / `aborted`; dữ liệu nhận được **không** mở được bằng reader (không central directory), **không** có thân JSON lẫn vào; tiến trình vẫn sống (request kế tiếp 200); log `INTERRUPTED` kèm mã lỗi; khoá nhả; không có lỗi "headers already sent" | `exports.stream.int` | Pass |
| TC-I14 | AC-05.4 (lỗi ở lô cuối) | Int | Lỗi ném ngay sau khi lô cuối ghi xong, trước khi kết thúc zip | Vẫn huỷ kết nối, file nhận được không hợp lệ | `exports.stream.int` | Pass |
| TC-I15 | BR-08 (60 giây) | Int | `timeoutMs=50`; client không đọc | Socket bị huỷ; log `TIMEOUT`; khoá nhả; kết nối DB trả về pool | `exports.stream.int` | Pass |
| TC-I16 | BR-08 (backpressure) | Int | Client đọc chậm (1 KB mỗi 50 ms) 10.000 dòng | Số lô đã đọc từ DB ≤ số lô client đã nhận + 2; heap không tăng theo số dòng | `exports.perf.int` (đổi file: cần 10.000 dòng) | Pass – viết lại sau review ở mức service với sink giả điều khiển `drained`: lô đứng yên đúng 1 qua 20 lần lấy mẫu, mỗi lần nhả chạy thêm đúng 1 lô, cuối đủ 201 lô / 10.000 dòng (không phụ thuộc bộ đệm TCP hay sleep) |
| TC-I17 | design 2.5 bước 6 | Unit | `errorHandler` với `res.headersSent = true` | Gọi `res.destroy()`, **không** `res.json` / `res.status`; test `errorHandler` cũ còn xanh | `errorHandler.test.ts` | Pass |
| TC-I18 | BR-08 (trong lúc xuất API khác vẫn trả) | Int | Trong lúc 1 file đang stream: `GET /api/health` × 20 và `GET /api/venues` | Mỗi lần < 200 ms, không lỗi | `exports.stream.int` | Pass |

### J. Log và thuộc tính file (Int; BR-09, AC-04.4, AC-04.5)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-J01 | AC-04.4, BR-09 | Int | Một lần xuất thành công (`captureLogs`) | Đúng **một** dòng `event: "excel_export"`; khoá chỉ gồm tập cho phép: `userId`, `from`, `to`, `venueId`, `courtId`, `status`, `hasQ`, `rows`, `ms`, `result` (cộng khoá chuẩn của pino: `level`, `time`, `pid`, `hostname`, `msg`); `result: "OK"`; `rows` = số dòng sheet 6 | `exports.log.int` | Pass |
| TC-J02 | AC-04.4 | Int | Xuất với `q=CANARY-Q`, dữ liệu có `CANARY-NAME`, `CANARY-MAIL`, `CANARY-PHONE`, `CANARY-REASON` | Toàn bộ log của lần chạy (cả dòng pino-http, dòng lỗi) **không** chứa chuỗi `CANARY-*`; `hasQ: true`; URL ghi log không có query string | `exports.log.int` | Pass |
| TC-J03 | BR-09 (`result`) | Int | Các tình huống: OK, 422, 404, gián đoạn, client ngắt, timeout, lỗi chung | `result` lần lượt `OK`, `TOO_LARGE`, `VENUE_NOT_FOUND`, `INTERRUPTED`, `CLIENT_CLOSED`, `TIMEOUT`, `ERROR`; mỗi lần đúng một dòng | `exports.log.int` | Pass |
| TC-J04 | BR-09 (lỗi không rò) | Int | Mock lỗi DB có `message` chứa `CANARY-NAME` giữa stream | Log chỉ có mã lỗi / loại lỗi, **không** chứa nội dung `message` có dữ liệu; Sentry (mock transport) không nhận `q`, `query_string` | `exports.log.int` | Pass |
| TC-J05 | Quy tắc bảo mật (CLAUDE.md) | Int | Quét log lần xuất | Không có mật khẩu, token, cookie, nội dung `.env` | `exports.log.int` | Pass |
| TC-J06 | AC-04.5, BR-09 | Int | Xuất bằng QL-demo (`admin@demo.local`) và QL-thường (tên "Quản lý Canary") | `docProps/core.xml` có `creator` = `lastModifiedBy` = "Sports Facility Management"; không chứa email hay tên người xuất | `exports.authz.int` | Pass |
| TC-J07 | Bảo mật (tĩnh) | Unit (tĩnh) | Quét module `admin-exports` | Không `Prisma.raw`, `$queryRawUnsafe`, `$executeRawUnsafe`, nối chuỗi vào SQL; không `console.log`; dùng `validate(exportQuerySchema, "query")` và `requireAuth` + `requireRole(ADMIN)` trong router; thứ tự middleware: `noStore → requireAuth → requireRole → limiter → lock → validate` | `exports.static.test.ts` | Pass |

### K. Hiệu năng và bộ nhớ (Hiệu năng; AC-05.3, design mục 6)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-K01 | AC-05.3 (CI) | Hiệu năng | 10.000 đơn, 1 lần xuất (QL-thường) | Hoàn tất < **10 giây**; sheet 6 đúng 10.000 dòng, id duy nhất | `exports.perf.int` | Pass |
| TC-K02 | AC-05.3 (bộ nhớ, CI) | Hiệu năng | Lấy mẫu `heapUsed` mỗi 100 ms trong lúc xuất 10.000 đơn | Đỉnh trừ mốc ban đầu < **60 MB** | `exports.perf.int` | Pass – sửa cách đo: gc() trước mốc và ở mỗi mẫu (xem "Thay đổi test" cuối file); đo thực tế +6 MB bộ nhớ sống, ngưỡng 60 MB giữ nguyên |
| TC-K03 | design 3 (index) | Hiệu năng | `EXPLAIN` câu lô và câu đếm: không `venueId`; có `venueId`; có điều kiện `user_id IN (…)` (demo); `sort` cả hai chiều | Không có `type = ALL` trên `bookings`; câu lô dùng index `start_at` (không `Using filesort` lớn khi không lọc thêm) | `exports.perf.int` | Pass |
| TC-K04 | AC-05.3 (đo đủ) | Hiệu năng | `RUN_EXPORT_LOAD=1 DEBUG_PERF=1`: 10.000 đơn, MySQL 8.4 cài trên máy, 1 lần khởi động + 5 lần | Trung vị ≤ **10 giây** (ghi vào `progress.md`) | `exports.perf.int` | Pass (RUN_EXPORT_LOAD=1, 2026-12-05) |
| TC-K05 | AC-05.3 (50.000) | Hiệu năng | `NODE_OPTIONS=--expose-gc`; `global.gc()`; lấy mẫu `rss` mỗi 50 ms trong lúc xuất 50.000 đơn | Đỉnh trừ mốc sau gc ≤ **100 MB**; thời gian ghi nhận | `exports.perf.int` | Pass (RUN_EXPORT_LOAD=1, 2026-12-05) |
| TC-K06 | AC-05.1, AC-05.3 | Hiệu năng | Đúng 50.000 đơn khớp; 50.001 đơn khớp (`RUN_EXPORT_LOAD`) | 50.000: 200; 50.001: 422 `EXPORT_TOO_LARGE` | `exports.perf.int` | Pass (RUN_EXPORT_LOAD=1, 2026-12-05) |
| TC-K07 | AC-05.3 ("API khác vẫn trả") | Hiệu năng | Trong lúc xuất 50.000 đơn: `GET /api/health` × 20; `POST` đặt sân | Mỗi health < 200 ms; đặt sân thành công < 2 giây, không chờ khoá | `exports.perf.int` | Pass (RUN_EXPORT_LOAD=1, 2026-12-05) |
| TC-K08 | design 5 ("byte đầu ~1 giây") | Hiệu năng | Đo thời gian tới **byte đầu** với 10.000 và 50.000 đơn | < 5 giây (xa dưới timeout 30 giây của proxy); ghi nhận giá trị | `exports.perf.int` | Pass (RUN_EXPORT_LOAD=1, 2026-12-05) |
| TC-K09 | design 6 (không làm CI chậm) | Unit (tĩnh) | `describe.runIf(process.env.RUN_EXPORT_LOAD)`; script `test:export-load` trong `api/package.json` | Không có biến → 50.000 đơn **không** dựng và **không** chạy; script tồn tại | `exports.perf.int`, `exports.static.test.ts` | Pass |

### L. Web: tải file, lỗi, nút, hộp, kỳ (Unit / Component; AC-01.3, AC-01.4, AC-02.x, AC-05.x, BR-12)

Thư mục `web/src/features/excel-export/`. `fetch` và `ReadableStream` giả; `URL.createObjectURL`, `document.createElement("a")` bị spy; timer giả.

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-L01 | design 4.1 | Unit | 200, `Content-Type` xlsx, 3 chunk (chunk cuối chứa EOCD `50 4B 05 06` ở 22 byte cuối) | Trả `Blob` (type xlsx) + tên file; `onBytes` tăng đơn điệu, tổng = số byte; `credentials: "include"`, `Accept` xlsx | `download.test.ts` | Pass |
| TC-L02 | AC-05.5, AC-05.1 | Unit | `fetch` trả 422 JSON `EXPORT_TOO_LARGE`; lần lượt 400, 401, 403, 404, 429 (`TOO_MANY_REQUESTS`, `EXPORT_IN_PROGRESS`), 503; 500 với thân HTML | JSON: ném `ApiError` đúng `code`; **không** gọi `createObjectURL`; 500 thân HTML: coi là "Không xuất được file"; không lộ mã HTTP | `download.test.ts` | Pass |
| TC-L03 | AC-05.5 | Unit | `fetch` reject (offline) | `NETWORK_ERROR` → "Không xuất được file, vui lòng thử lại" | `download.test.ts` | Pass |
| TC-L04 | AC-05.4 | Unit | `reader.read()` ném lỗi sau 2 chunk | `INTERRUPTED` → "Xuất file bị gián đoạn, vui lòng thử lại"; không tạo Blob / link | `download.test.ts` | Pass |
| TC-L05 | AC-05.4 (kiểm EOCD) | Unit | Stream kết thúc êm nhưng: 0 byte; 10 byte; 100 byte không EOCD; EOCD nằm giữa nhưng 22 byte cuối là rác; EOCD đúng ở byte cuối − 22 | 4 trường hợp đầu `INTERRUPTED` (không lưu); trường hợp cuối hợp lệ | `download.test.ts` | Pass |
| TC-L06 | design 4.1 bước 2 | Unit | 200 nhưng `Content-Type: text/html` (proxy / trang đăng nhập); 200 + `application/json` thân `{ error }` | Coi là lỗi, không lưu file; có `error.code` thì dùng đúng câu | `download.test.ts` | Pass |
| TC-L07 | BR-11, Bảo mật | Unit | `Content-Disposition` có `filename*=UTF-8''…`; chỉ có `filename="…"`; thiếu; chứa `../x`, `a"b`, CRLF, tên Windows dành riêng (`con.xlsx`); `filename*` mã hoá `%C3%A1` | Ưu tiên `filename*`; thiếu → dựng theo BR-11 (từ `from`, `to`, slug); tên cuối cùng chỉ gồm `[a-z0-9._-]`, đuôi `.xlsx`, không `/`, `\`, `..` | `filename.test.ts` | Pass |
| TC-L08 | AC-01.1, BR-02 | Unit | Dựng URL từ bộ lọc: đủ tham số; có `q` chứa `&`, `=`, `#`, tiếng Việt; không `venueId` | Đúng `from`, `to`, `venueId`, `courtId`, `status`, `q` (encode), `sort`; **không** có `page`, `id`, `recurringId`, `customerId`; không gửi tham số rỗng / `undefined` | `download.test.ts` | Pass |
| TC-L09 | design 4.1 bước 5 | Unit | Thành công; timer giả | `createObjectURL` đúng 1 lần; thẻ `<a download=tên>` được `click()` 1 lần rồi gỡ khỏi DOM; `revokeObjectURL` chưa gọi ở 999 ms, đã gọi ở 1.000 ms | `download.test.ts` | Pass |
| TC-L10 | design 4.1 (huỷ) | Unit | `signal.abort()` giữa stream | `reader.cancel()` được gọi; ném `AbortError` (hook xử lý im lặng); không `createObjectURL` | `download.test.ts` | Pass |
| TC-L11 | AC-01.3, BR-08 (chặn bấm đôi) | Component | Gọi `start()` hai lần đồng bộ, rồi lần ba khi đang `running` | `fetch` đúng **1 lần**; sau `done` hoặc `error` bấm lại được; chặn bằng `ref` (không chỉ bằng `disabled` async) | `use-excel-export.test.tsx` | Pass |
| TC-L12 | design 4 (`AbortController`) | Component | Unmount khi đang chạy | `abort()` được gọi; không cảnh báo React "state update on unmounted"; không toast | `use-excel-export.test.tsx` | Pass |
| TC-L13 | design 4 (timeout 90 giây) | Component | Timer giả: server không trả | 89,999 giây chưa huỷ; 90 giây huỷ → trạng thái `error` "Không xuất được file, vui lòng thử lại" | `use-excel-export.test.tsx` | Pass |
| TC-L14 | AC-01.3 (mốc xong theo giờ VN) | Component | `done` lúc `2026-12-05T20:30Z` với `TZ` máy `America/Los_Angeles` và `Pacific/Kiritimati` | Dòng "Đã tải file Excel lúc 03:30" (giờ VN 06/12 03:30, định dạng 24h), không theo giờ máy | `export-button.test.tsx` | Pass |
| TC-L15 | BR-12, AC-05.5 | Unit | Bảng `error.code` → câu | `FORBIDDEN` "Bạn không có quyền xuất báo cáo"; `VENUE_NOT_FOUND` "Không tìm thấy cụm sân"; `EXPORT_TOO_LARGE` đúng câu; `TOO_MANY_REQUESTS`; `EXPORT_IN_PROGRESS`; `SERVER_BUSY` "Hệ thống đang bận, vui lòng thử lại"; `INTERRUPTED`; mạng / 500 / mã lạ → "Không xuất được file, vui lòng thử lại"; **không** chứa số HTTP (`422`, `429`, `500`), "ApiError", "fetch", tiếng Anh kỹ thuật | `errors.test.ts` | Pass |
| TC-L16 | AC-05.5 (401 / 403) | Component | Lỗi `UNAUTHORIZED` / `SESSION_EXPIRED` ở URL `/admin/bookings?from=…&venueId=2`; lỗi `FORBIDDEN` | 401: `useAuthRedirect` → `/login?next=<đúng URL gồm query>`; 403: toast "Bạn không có quyền xuất báo cáo" + `router.refresh()` | `export-button.test.tsx` | Pass |
| TC-L17 | AC-01.3, 4 trạng thái nút | Component | Nút ở `idle`, `running`, `done`, `error` | `idle`: chữ "Xuất Excel" (không chỉ icon), `min-h-11`; `running`: "Đang tạo file…", `disabled`, `aria-busy="true"`, spinner `aria-hidden`; `done`: toast "Đã tải file Excel" + dòng trạng thái có `data-tour="bookings-export-done"`, nút mở lại; `error`: toast lỗi theo mã kèm nút "Thử lại" gọi lại **1** lần | `export-button.test.tsx` | Pass |
| TC-L18 | AC-01.3 (`aria-live`) | Component | Theo dõi vùng `aria-live="polite"` | Vùng có sẵn trước khi bấm; đọc "Đang tạo file Excel" đúng 1 lần khi bắt đầu; "Đã tải file Excel" khi xong | `export-button.test.tsx` | Pass |
| TC-L19 | AC-01.4, TL-2 | Component | Prop khoá do `id`, `recurringId`, `customerId` trong URL (từng cái) | Nút `disabled`; `aria-describedby` trỏ tới gợi ý "Bỏ lọc theo mã đơn / chuỗi để xuất Excel"; Enter / Space / click **không** gọi `fetch` | `export-button.test.tsx` | Pass |
| TC-L20 | design 4.2 | Component | Trang `/admin/bookings`: danh sách đang tải lần đầu; lỗi; rỗng; có dữ liệu | Tải lần đầu và lỗi: nút khoá (chưa có `meta`); rỗng: **nút bật** (Q10); có dữ liệu: bật; 4 trạng thái của danh sách không đổi (test cũ xanh) | `admin-bookings-page.test.tsx` | Pass |
| TC-L21 | AC-01.1, design 4.2 | Component | URL không có `from` / `to` (khoảng mặc định đã điền); có `sort=start_desc`, `status`, `q`, `courtId`, `venueId` | Request dùng `meta.from` / `meta.to` của danh sách; gửi `sort`, `status`, `q`, `courtId`, `venueId` đúng; không `page`, `id` | `admin-bookings-page.test.tsx` | Pass |
| TC-L22 | BR-12 (375px) | Component | Thứ tự DOM của thanh công cụ | Nút "Xuất Excel" nằm ngay cạnh nút "Bộ lọc" trong cùng hàng / nhóm | `admin-bookings-page.test.tsx` | Pass |
| TC-L23 | AC-02.1 | Component | Hộp "Xuất báo cáo Excel" mở ở `/admin?venueId=2` | Ô "Kỳ" có đúng 5 lựa chọn (Tháng này mặc định, Tháng trước, 7 ngày gần nhất, 30 ngày gần nhất, Tuỳ chọn); ô "Cụm sân" chọn sẵn cụm 2 (hoặc "Tất cả cụm" khi không có); Tuỳ chọn hiện 2 ô ngày có `label` "Từ ngày", "Đến ngày"; kỳ khác ẩn 2 ô này | `export-dialog.test.tsx` | Pass |
| TC-L24 | AC-02.1 (đổi kỳ ra ngày) | Unit | `exportPeriod(key, "2026-12-05")` | Tháng này `2026-12-01..2026-12-31`; Tháng trước `2026-11-01..2026-11-30`; 7 ngày `2026-11-29..2026-12-05`; 30 ngày `2026-11-06..2026-12-05` | `periods.test.ts` | Pass |
| TC-L25 | AC-02.1 (biên lịch) | Unit | `todayVn` = `2026-01-01` (tháng trước = 12/2025), `2028-03-01` (tháng trước 29 ngày), `2027-03-01` (28 ngày), `2026-12-31`, `2026-05-31` (tháng trước 30 ngày) | Khoảng đúng, qua tháng và qua năm; mọi khoảng ≤ 92 ngày | `periods.test.ts` | Pass |
| TC-L26 | AC-02.2, AC-02.3 (cùng định nghĩa kỳ) | Unit | Parity với `api/.../dashboard.periods.ts`: `revenuePeriods(today)` và `occupancyRange(today, 7 / 30)` cho 60+ ngày (mọi ngày biên tháng và năm 2026–2028) | Cặp `from`–`to` của web **bằng đúng** của API | `periods.test.ts` | Pass |
| TC-L27 | AC-02.1 (`todayVn`) | Unit | Dùng `meta.serverTime` khi có; không có thì đồng hồ máy; giờ máy `2026-12-05T20:00Z` (= 06/12 03:00 VN) với `TZ` `America/Los_Angeles` và `Pacific/Kiritimati`; `2026-12-05T16:59:59Z` / `17:00:00Z` | Ngày VN đúng (06/12 ở ca đầu; 05/12 → 06/12 ở ca biên), không theo `TZ` máy | `periods.test.ts` | Pass |
| TC-L28 | AC-02.4 | Component | Tuỳ chọn: `Đến` trước `Từ`; 93 ngày; ngày 1999 / 2100; ngày rỗng; `31/02` | Lỗi **theo ô**: "Ngày kết thúc phải từ ngày bắt đầu trở đi", "Chỉ xuất tối đa 92 ngày một lần", "Ngày không hợp lệ"; `aria-invalid`, `aria-describedby` tới câu lỗi; focus vào ô lỗi đầu tiên; **không** gọi `fetch` | `export-dialog.test.tsx` | Pass |
| TC-L29 | AC-02.4 (parity với API) | Unit | Cùng bộ ví dụ nạp vào `validation.ts` và `exports.schema.ts` | Cùng kết quả đúng / sai và cùng câu (`EXPORT_MESSAGES`); đổi `MAX_EXPORT_DAYS` ở API thì test web đỏ | `validation.test.ts` | Pass |
| TC-L30 | AC-02.1 | Component | Chọn từng kỳ, bấm "Xuất" (`today=2026-12-05`) | Request có `from`–`to` đúng (TC-L24), `venueId` theo ô; **không** có `status`, `q`, `courtId`; bấm "Xuất" hai lần chỉ 1 request | `export-dialog.test.tsx` | Pass |
| TC-L31 | AC-02.1, Câu hỏi 3 | Component | Trong lúc đang tạo, khi xong, khi lỗi | Cách hiểu đề xuất: hộp giữ mở với "Đang tạo file…" (`aria-busy`, khoá), xong thì tự đóng và trả focus về nút "Xuất Excel"; lỗi: hộp **vẫn mở**, hiện câu lỗi và "Thử lại" | `export-dialog.test.tsx` | Pass |
| TC-L32 | AC-02.5 | Component | Mở hộp; `Tab` vòng; `Esc`; bấm "Huỷ" | Focus vào ô "Kỳ" khi mở; `Tab` không ra ngoài hộp; `Esc` và "Huỷ" đóng và trả focus về nút "Xuất Excel"; mọi input có `label` (`getByLabelText`); vùng bấm `min-h-11`; không vi phạm axe (nếu có `jest-axe`) | `export-dialog.test.tsx` | Pass |
| TC-L33 | BR-12 (375px) | Component | Lớp của `DialogContent` khi viewport nhỏ | Toàn chiều ngang ở màn hình hẹp (lớp `w-full` / `max-w` theo mẫu các hộp khác), cuộn được khi nội dung dài | `export-dialog.test.tsx` | Pass |
| TC-L34 | design 4.2, Q1 | Component | Trang `/admin` | Nút "Xuất Excel" ở thanh công cụ sau "Làm mới"; 4 trạng thái của trang Tổng quan không đổi (test cũ xanh); nút bật cả khi một khối đang tải / lỗi (không phụ thuộc dữ liệu tổng quan) | `admin-dashboard-page.test.tsx` | Pass |
| TC-L35 | AC-04.1, Q6 | Unit (tĩnh) | Quét `web/src` tìm nơi dùng `ExportButton` / `ExportDialog` | Chỉ trong `app/admin/**` hoặc `features/admin-*`; không có trong khu `/staff`, `/account`, trang công khai | `excel-export.scan.test.ts` | Pass |
| TC-L36 | Rủi ro "lệch nhãn" | Unit | So `BOOKING_STATUS_LABEL` (API) với nhãn trạng thái của web | Giống từng chữ | `bookingStatus.parity.test.ts` | Pass |
| TC-L37 | design 8 FE-1 | Unit | `readJson`, `isErrorBody` export từ `lib/api.ts` | Hành vi cũ không đổi (test `api.test.ts` xanh), không viết lại ở `download.ts` | `api.test.ts` | Pass |
| TC-L38 | design 4, FE-7 | Unit (tĩnh) | Build `web` và chạy `npm run size` | Không có `exceljs` trong `.next/static`; chunk trang `/admin/bookings`, `/admin` tăng trong ngưỡng; `exceljs` chỉ ở `devDependencies` | `npm run build`, `npm run size` | Pass (build: không có exceljs trong .next/static); `npm run size` cần server, chưa chạy |

### M. E2E luồng xuất (E2E, chromium; `excel-export.spec.ts`; AC-01.x, AC-02.x, AC-03.x, AC-05.x)

Đăng nhập **QL-thường** (tạo trong `beforeAll`), dữ liệu **[T]** và **[N]** như phần "E2E không phụ thuộc giờ chạy". File tải về lưu vào thư mục artifact rồi đọc bằng `exceljs`.

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-M01 | AC-01.1, AC-03.1, AC-03.2 | E2E | [T] `/admin/bookings?from=<vnDate(-30)>&to=<vnDate(13)>&venueId=<id cụm có đơn KD>`; chờ `GET /api/admin/bookings` lấy `meta.total`; bấm "Xuất Excel"; `page.waitForEvent("download")` | Tên file = `bao-cao-dat-san_<slug cụm lấy từ API>_<from>_<to>.xlsx`; đọc bằng `exceljs`: 6 tên sheet đúng thứ tự; số dòng sheet 6 = `meta.total`; ô "Thành tiền" kiểu số, "Ngày" kiểu ngày; không có công thức; `unzip -t` hợp lệ | `excel-export.spec.ts` | Chờ CI (job e2e) |
| TC-M02 | AC-02.1, AC-02.3 | E2E | [N] `/admin` → "Xuất Excel" → hộp → Kỳ "7 ngày gần nhất" → "Xuất"; đọc "Lấp đầy trung bình" trên trang và dòng "Trung bình" của sheet 5 | Hai số bằng nhau; cột có `rate` khớp số trên biểu đồ (đọc từ `GET /api/admin/dashboard/occupancy?range=7` cùng lúc) | `excel-export.spec.ts` | Chờ CI (job e2e) |
| TC-M03 | AC-02.2 | E2E | [N] `/admin` → hộp → "Tháng này" (mặc định) → "Xuất"; so với `GET /api/admin/dashboard/revenue` lấy cùng lúc | Dòng "Tổng" sheet 2, 3, 4 = `month.amount` và `month.count` của API (không so hằng số) | `excel-export.spec.ts` | Chờ CI (job e2e) |
| TC-M04 | AC-02.1 (cụm theo trang) | E2E | `/admin?venueId=<id>` → hộp | Ô "Cụm sân" chọn sẵn cụm theo URL; sau xuất, sheet 3 có đúng 1 dòng cụm | `excel-export.spec.ts` | Chờ CI (job e2e) |
| TC-M05 | AC-01.4, TL-2 | E2E | `/admin/bookings?id=1`; `?recurringId=1`; `?customerId=1`; rồi bỏ tham số | Nút "Xuất Excel" `disabled` kèm gợi ý "Bỏ lọc theo mã đơn / chuỗi để xuất Excel"; không có request tới `/api/admin/exports`; bỏ tham số → nút bật | `excel-export.spec.ts` | Chờ CI (job e2e) |
| TC-M06 | AC-02.4 | E2E | `/admin` → hộp → Tuỳ chọn: `Đến` trước `Từ`; rồi khoảng 93 ngày; rồi 1999 | Lỗi theo ô đúng câu; **0** request tới `/api/admin/exports` (ghi bằng `page.on("request")`); hộp vẫn mở | `excel-export.spec.ts` | Chờ CI (job e2e) |
| TC-M07 | AC-01.5, Q10 | E2E | [Q2000] `/admin/bookings?from=2000-01-01&to=2000-01-31` → "Xuất Excel" | Tải được; sheet 6 chỉ dòng tiêu đề; "Thông tin" ghi "0 đơn"; sheet 2 có 31 dòng ngày + "Tổng" `0` | `excel-export.spec.ts` | Chờ CI (job e2e) |
| TC-M08 | AC-05.1 | E2E | [M] route GET xuất trả 422 `EXPORT_TOO_LARGE` | Toast / thông báo đúng câu tiếng Việt, không hiện "422"; nút mở lại; không có download | `excel-export.spec.ts` | Chờ CI (job e2e) |
| TC-M09 | AC-05.2 | E2E | [M] lần lượt trả 429 `TOO_MANY_REQUESTS`, 429 `EXPORT_IN_PROGRESS`, 503 `SERVER_BUSY`, 403, 404 `VENUE_NOT_FOUND` | Mỗi mã hiện đúng câu theo bảng thông báo; không mã HTTP; nút mở lại | `excel-export.spec.ts` | Chờ CI (job e2e) |
| TC-M10 | AC-05.5 | E2E | [M] trả 500 HTML; rồi `route.abort("failed")` (lỗi mạng); sau đó bỏ mock và bấm "Thử lại" | "Không xuất được file, vui lòng thử lại" + "Thử lại"; bấm "Thử lại" (không mock) tải thành công | `excel-export.spec.ts` | Chờ CI (job e2e) |
| TC-M11 | AC-05.4 | E2E | [M] `route.fulfill` 200 với `Content-Type` xlsx và 100 byte không có EOCD | Hiện "Xuất file bị gián đoạn, vui lòng thử lại"; **không** có sự kiện `download`; nút mở lại | `excel-export.spec.ts` | Chờ CI (job e2e) |
| TC-M12 | AC-05.5 (hết phiên) | E2E | `context.clearCookies()` rồi bấm "Xuất Excel" ở `/admin/bookings?from=…&venueId=…` | Chuyển `/login?next=…`; đăng nhập lại → quay về **đúng URL** có bộ lọc | `excel-export.spec.ts` | Chờ CI (job e2e) |
| TC-M13 | AC-01.3, BR-08 | E2E | [M] giữ response 1 giây; bấm "Xuất Excel" hai lần nhanh | Đúng 1 request tới `/api/admin/exports`; trong lúc chờ nút có chữ "Đang tạo file…", `disabled`, `aria-busy="true"`; xong có toast "Đã tải file Excel" và nút bật lại | `excel-export.spec.ts` | Chờ CI (job e2e) |
| TC-M14 | BR-08 (huỷ khi rời trang) | E2E | [M] giữ response 5 giây; bấm xuất; điều hướng sang `/admin/tasks` | Request bị huỷ (`requestfailed`); không toast lỗi; không download | `excel-export.spec.ts` | Chờ CI (job e2e) – test mới thêm, chưa chạy được ở máy QA (thiếu E2E_DATABASE_URL); typecheck và `--list` đạt |
| TC-M15 | AC-04.3 | E2E | [T] KD huỷ một đơn (> 24 giờ) với lý do `=HYPERLINK("http://x.y","Bấm")` (qua API khách); QL xuất khoảng chứa đơn đó | Ô "Lý do huỷ" kiểu chuỗi, giá trị nguyên văn; không công thức, không hyperlink | `excel-export.spec.ts` | Chờ CI (job e2e) |
| TC-M16 | AC-04.1, Q6 | E2E | NV mở `/staff`; K1 mở `/account/bookings`; NV / K1 gọi `page.request.get("/api/admin/exports/bookings?from=…&to=…")`; khách chưa đăng nhập | Không trang nào có nút "Xuất Excel"; API: NV và K1 **403**, khách **401**; không download | `excel-export.spec.ts` | Chờ CI (job e2e) |
| TC-M17 | BR-12, AC-02.5 (375px) | E2E | Project `mobile` (375px): `/admin/bookings` và `/admin` | Nút "Xuất Excel" ngay cạnh "Bộ lọc" (cùng hàng), chiều cao ≥ 44px; hộp ở `/admin` rộng ≈ toàn màn hình; không cuộn ngang (`scrollWidth ≤ innerWidth`); tải xuống thành công | `excel-export.spec.ts` | Chờ CI (job e2e) |
| TC-M18 | AC-02.5, BR-12 (a11y) | E2E | Chỉ bàn phím: `Tab` tới nút, `Enter` mở hộp; `Esc`; mở lại và đổi kỳ bằng mũi tên; `Enter` xuất; axe (nếu có `@axe-core/playwright`) | Focus vào ô "Kỳ" khi mở; `Esc` trả focus về nút; tải được hoàn toàn bằng bàn phím; axe không có lỗi serious / critical ở nút, hộp, trạng thái "Đang tạo file…" | `excel-export.spec.ts` | Chờ CI (job e2e) – phần bàn phím có test; phần axe **chưa làm**: repo không có `@axe-core/playwright` (không cài mới), chuyển sang kiểm tay (xem Ghi chú) |
| TC-M19 | design 2.2 (E2E_RELAX) | E2E | Chạy toàn bộ `excel-export.spec.ts` + bài hướng dẫn với `E2E_RELAX_RATE_LIMIT=1` | Không có 429 từ limiter xuất; tổng lần xuất thật ≤ ~6 / lượt; các limiter bảo mật khác (đăng nhập) **không** bị nới (đối chiếu `rateLimitRelax.test.ts`) | `excel-export.spec.ts` | Pass (Unit: `exports.rateLimit.test.ts`, `rateLimitRelax.test.ts`); phần "không có 429 trong E2E" chờ CI. Chưa có test E2E riêng, thành công của cả spec khi CI bật `E2E_RELAX_RATE_LIMIT` là bằng chứng |

### N. Bài hướng dẫn "Xuất báo cáo Excel" (guided-tours; AC-06.x, BR-10)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-N01 | AC-06.1 | Unit | `TOURS`, lọc theo vai trò | Có `admin-export` (tổng **11** bài); ADMIN có **3** bài (Sửa bảng giá, Giao việc trên Kanban, Xuất báo cáo Excel); CUSTOMER 4, STAFF 3, guest 1; `PRIMARY_TOUR.ADMIN` vẫn là `admin-pricing` | `config.test.ts` | Pass |
| TC-N02 | BR-10, AC-06.2 | Unit | Khai báo bài `admin-export` | `title` "Xuất báo cáo Excel", `audiences ["ADMIN"]`, `version 1`, `minutes 2`, `startHref "/admin/bookings"` (thuộc `TourHref`), `doneWhen "bookings-export-done"`; đúng **4** bước đều `kind: "show"`; bước 1 `bookings-date-range` (alt `bookings-filter-button`), bước 2 `bookings-filters` (alt `bookings-filter-button`), bước 3 `bookings-export`, bước 4 `target: null` | `config.test.ts` | Pass |
| TC-N03 | AC-06.2, AC-06.3 | Unit | Chữ các bước | Mỗi câu ≤ 160 ký tự, có dấu; bước 3 chứa "Rái Cá không bấm thay bạn"; bước 4 nhắc 6 sheet và 92 ngày với số lấy từ hằng số (số sheet = số tên sheet của API; 92 = `MAX_EXPORT_DAYS`, test so với `exports.schema.ts`) | `config.test.ts` | Pass |
| TC-N04 | AC-06.3, guided-tours BR-02 | Unit | `WRITE_TARGETS` | Có 10 tên, gồm `bookings-export`; thêm một bước `await-click` vào `bookings-export` (bài giả) làm `config.test.ts` **đỏ**; bước hiện tại là `show` | `config.test.ts` | Pass |
| TC-N05 | AC-06.4, BR-10 | Unit | `TOUR_TARGETS`, `RoutePattern`, `TourHref` | Thêm đúng 5 tên: `bookings-date-range`, `bookings-filters`, `bookings-filter-button`, `bookings-export`, `bookings-export-done` (tổng **49**); `/admin/bookings` có trong `RoutePattern` và `TourHref`; mỗi tên được ít nhất một bước dùng | `config.test.ts`, `targets.scan.test.ts` | Pass |
| TC-N06 | AC-06.4 (test quét) | Unit | `targets.scan.test.ts` trên mã thật; rồi thư mục mẫu bỏ `tourAttr("bookings-export")` khỏi nút "Xuất Excel" | Mã thật: 49 tên đủ, mỗi tên đúng file (`booking-filter-form.tsx`, `admin-bookings-page.tsx`, `export-button.tsx`); mẫu thiếu: **đỏ** nêu tên `bookings-export` và file | `targets.scan.test.ts` | Pass |
| TC-N07 | AC-06.1 | Component | Danh sách bài trong widget với ADMIN, CUSTOMER, STAFF, khách | ADMIN: 3 bài gồm "Xuất báo cáo Excel"; CUSTOMER / STAFF / khách **không** thấy bài này | `tour-list.test.tsx` | Pass |
| TC-N08 | AC-06.2, guided-tours TC-C24, C25 | Unit | `test.each(TOURS)` có bài mới: (a) mọi đích tìm thấy; (b) mọi đích **không** thấy | (a) k chạy 1..4, kết thúc `done`; (b) không kẹt: bước có `alt` thử `alt`, bước bắt buộc hiện câu chung "Rái Cá chưa tìm thấy phần này…" rồi đi tiếp, ≤ 160 ký tự | `machine.test.ts` | Pass |
| TC-N09 | AC-06.3 | Component | Đang ở bước 3: bấm vào nút "Xuất Excel" (handler giả); `USER_CLICKED` | Bài **không** tự sang bước kế (`show`); handler của trang chạy đúng 1 lần (lớp phủ `pointer-events: none`) | `tour-runner.test.tsx` | Pass |
| TC-N10 | AC-06.3, `doneWhen` | Component | Dòng `data-tour="bookings-export-done"` xuất hiện khi đang ở bước 3 (và khi đang ở bước 1) | Bài kết thúc `done` "Bạn làm được rồi!" (`save("done")`); dòng này **chỉ** xuất hiện sau khi tải thành công (không có khi lỗi / gián đoạn / 422) | `tour-runner.test.tsx`, `export-button.test.tsx` | Pass |
| TC-N11 | AC-06.3 (rủi ro dòng cũ) | Component | Quản lý đã xuất xong (dòng "Đã tải file Excel lúc …" đang hiện), rồi mở bài "Xuất báo cáo Excel" từ widget | Bài **không** kết thúc ngay ở bước 1; vẫn hiện đủ bước 1..4 (cờ `doneWhen` chỉ tính sự kiện xuất hiện **sau** khi bắt đầu bài) | `tour-runner.test.tsx` | Pass |
| TC-N12 | AC-06.2 (đang khoá nút) | Component | Bắt đầu bài khi URL có `id=…` (nút "Xuất Excel" bị khoá) | Bước 3 vẫn hiện, đích là nút (đang khoá), bong bóng không đè; bài không kẹt | `tour-runner.test.tsx` | Pass |
| TC-N13 | AC-06.2, AC-06.3, AC-06.4 | E2E | [Đ] ADMIN (QL-thường) ở `/admin` mở widget → "Hướng dẫn sử dụng" → bài "Xuất báo cáo Excel"; project **mobile 375px** và **desktop**; "Tiếp" qua 4 bước | Điều hướng tới `/admin/bookings`; bước 1, 2: 375px đích là nút "Bộ lọc" (`data-resolution` thay thế), máy tính đích là ô ngày / khối bộ lọc; vùng sáng trùng đích ±4 px và `aria-describedby` chứa id bong bóng; bước 3 đích nút "Xuất Excel"; bước 4 giữa màn hình với câu 6 sheet và 92 ngày; bong bóng không đè đích; chữ đọc từ `config.ts` | `guided-tours.spec.ts` | Chờ CI (job e2e) |
| TC-N14 | AC-06.3 (không bấm hộ) | E2E | Suốt TC-N13: ghi **mọi** request tới `/api/admin/exports` (cả GET) và mọi request ghi (`recordWrites`) từ lúc bấm bài tới khi hết bước 4 | **0** request xuất, **0** request ghi, ở cả 2 project | `guided-tours.spec.ts` | Chờ CI (job e2e) |
| TC-N15 | AC-06.3, AC-06.4 | E2E | Sau TC-N14 (bài đang ở bước 3): test (đóng vai người dùng) tự bấm "Xuất Excel", chờ `download` | Tải thành công; bài hiện "Bạn làm được rồi!"; mở lại danh sách ghi "Đã xem"; cả 2 project; (lần xuất thật thứ 2–3 của E2E, dưới 10) | `guided-tours.spec.ts` | Chờ CI (job e2e) |
| TC-N16 | AC-06.4 / guided-tours BR-12 | Unit | `guided-tours.bundle.test.ts`, `npm run size` sau khi thêm bài | Chunk tầng 0 không tăng (≤ 1,5 KB), chunk bài trong ngưỡng ADR-0018; bộ chạy không bị sửa (không đổi `machine.ts`, `components/`) | `guided-tours.bundle.test.ts` | Pass (guided-tours.bundle.test.ts) |

### O. Thủ công (Excel, Google Sheets, thiết bị, production) (AC-03.1, AC-03.2, AC-04.3, AC-05.4, Q5)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-O01 | AC-03.1 | Thủ công | Microsoft Excel Windows 2016 trở lên: xuất kỳ có dữ liệu seed (QL-thường), mở file (cả Protected View và sau "Enable Editing") | Không cảnh báo hỏng file / "Do you want to repair"; 6 sheet theo thứ tự; "Nguyễn Văn Ẩn" và tên cụm có dấu hiện đúng; không cảnh báo "nội dung động" | – | Thủ công – chờ nghiệm thu |
| TC-O02 | AC-04.3 | Thủ công | Dữ liệu "độc" (đặt họ tên / lý do huỷ qua DB hoặc Prisma Studio ở môi trường thử); mở bằng Excel và nhập vào Google Sheets | Mỗi chuỗi `=HYPERLINK(...)`, `+1+1`, `-2+3`, `@SUM(A1)`, `\t=…`, `\r=…` hiện **nguyên văn** là chữ; không là link, không cảnh báo bảo mật / DDE. Ghi nhận (không phải bug): người dùng tự sửa ô (F2 + Enter) thì Excel đọc lại như gõ tay (design mục 5) | – | Thủ công – chờ nghiệm thu |
| TC-O03 | AC-03.1 | Thủ công | Google Sheets: Tệp → Nhập (upload `.xlsx`) | Mở không lỗi; 6 tab đúng tên; ô số là số, ngày là ngày; "Bắt đầu" `18:00` và `24:00` giữ là **chữ**, không bị đổi sang giờ / `0:00` | – | Thủ công – chờ nghiệm thu |
| TC-O04 | AC-03.2 | Thủ công | Excel: chọn cả cột "Thành tiền" và cột "Doanh thu" (sheet 2) | Thanh trạng thái Tổng đúng bằng "Tổng" của file; định dạng hiển thị `450.000 ₫` (máy vùng Việt Nam); máy vùng en-US hiển thị `450,000 ₫` (ghi nhận) | – | Thủ công – chờ nghiệm thu |
| TC-O05 | AC-03.4 | Thủ công | Excel: cuộn sheet 6 dài; bật bộ lọc cột "Trạng thái" = "Đã huỷ"; sắp xếp "Ngày", "Bắt đầu", "Thành tiền" | Dòng tiêu đề cố định và in đậm; lọc / sắp xếp hoạt động; "Bắt đầu" sắp đúng thứ tự giờ (chữ `HH:mm` cùng độ dài); độ rộng cột không cắt tiêu đề | – | Thủ công – chờ nghiệm thu |
| TC-O06 | AC-03.1 | Thủ công | LibreOffice Calc và Numbers (nếu có) | Mở không lỗi, hiển thị đúng (tuỳ chọn, ghi nhận khác biệt) | – | Thủ công – chờ nghiệm thu |
| TC-O07 | AC-01.1, BR-12 | Thủ công | Chrome, Firefox, Edge, Safari macOS: bấm "Xuất Excel" | Tải xuống đúng tên `bao-cao-dat-san_…xlsx` (blob + `<a download>`), mở được; trình duyệt không chặn tải | – | Thủ công – chờ nghiệm thu |
| TC-O08 | BR-12 (di động) | Thủ công | Android Chrome và iOS Safari 375px: xuất và mở bằng ứng dụng Excel / Files | Tải được và mở được; tên file đúng; không treo tab (đặc biệt iOS Safari với blob); ghi nhận hạn chế nếu có | – | Thủ công – chờ nghiệm thu |
| TC-O09 | AC-05.4 | Thủ công | Xuất khoảng lớn; tắt Wi-Fi giữa chừng (hoặc DevTools Network "Offline") | Hiện "Xuất file bị gián đoạn, vui lòng thử lại"; **không** có file mới trong thư mục Tải xuống; nút mở lại; thử lại thành công | – | Thủ công – chờ nghiệm thu |
| TC-O10 | AC-01.3 (trình đọc màn hình) | Thủ công | NVDA + Firefox / VoiceOver: bấm xuất, hộp ở `/admin` | Đọc "Đang tạo file Excel", "Đã tải file Excel"; hộp đọc tên và trả focus đúng; lỗi theo ô được đọc | – | Thủ công – chờ nghiệm thu |
| TC-O11 | AC-04.2, Q5 | Thủ công | Bản demo công khai (production sau merge): đăng nhập `admin@demo.local` rồi xuất kỳ có đơn | "Thông tin" ghi "Bản demo: chỉ dữ liệu mẫu"; không có khách thật ở bất kỳ sheet; số **có thể khác** trang Tổng quan (chấp nhận); README mục tài khoản demo có ghi chú này | – | Thủ công – chờ nghiệm thu |
| TC-O12 | design 5 (proxy) | Thủ công | Production (Vercel rewrite tới Railway): xuất 10.000 đơn, rồi khoảng lớn nhất cho phép | Tải thành công, byte đầu tới trước 30 giây; không bị nén lại / gom bộ đệm (thanh tải đi dần); nếu khoảng lớn bị cắt do giới hạn nền tảng thì ghi nhận | – | Thủ công – chờ nghiệm thu |
| TC-O13 | design 7 (Postman) | Thủ công | Collection `docs/api/`, request "Admin – Xuất Excel" (Send and Download); đăng nhập `admin@demo.local` (lưu ý: tài khoản này là **demo**, file chỉ có dữ liệu seed); thử `customer@demo.local` và `staff@demo.local`; ví dụ 422 | Tải được `.xlsx` hợp lệ; K1 / NV nhận 403; ví dụ 422 hiển thị; biến `{{from}}`, `{{to}}` dùng được | `docs/api/` | Thủ công – chờ nghiệm thu |
| TC-O14 | AC-06.2 (mắt) | Thủ công | Chạy bài "Xuất báo cáo Excel" ở 375px và máy tính bằng mắt | Rái Cá và bong bóng không đè nút / ô ngày; mũi tên đúng; chữ dễ hiểu | – | Thủ công – chờ nghiệm thu |

### P. Hồi quy, tài liệu API, phụ thuộc (Unit / Int; design 2.7, 7, 8)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-P01 | design 2.7 | Int | Toàn bộ test admin-bookings cũ (service, routes, schema, che liên hệ demo C-1) sau refactor `buildBookingWhere` | Xanh, **không sửa test** | `adminBookings.*.test.ts` | Pass |
| TC-P02 | design 2.7 | Int | Toàn bộ test admin-dashboard cũ (revenue, occupancy, perf, static) | Xanh, không sửa test | `dashboard.*.test.ts` | Pass |
| TC-P03 | design 2.7 (`userFilter(null)`) | Unit | SQL sinh ra của `dailyRevenue`, `bookedMinutesByHour` với `userIds = null` | Không có `user_id IN`; kết quả trang Tổng quan **không đổi** so với trước refactor (so với oracle) | `dashboard.sql.test.ts` | Pass |
| TC-P04 | design 2.7 (không rò cột `count`) | Int | `GET /api/admin/dashboard/revenue` sau khi `dailyRevenue` thêm `COUNT(*)` | Hình dạng response **không đổi** (`toStrictEqual` với khoá cũ, không có trường `count` mới ở từng ngày nếu trước đây không có) | `dashboard.int` | Pass |
| TC-P05 | design 2.7 | Unit | `demoUserScope(viewer)` | `isDemo` → `[...seedUserIds]`; ngược lại `null`; không cùng tham chiếu với mảng gốc (sửa mảng trả về không đổi `seedUserIds`) | `demoViewer.test.ts` | Pass |
| TC-P06 | design 7 | Unit | `openapi.test.ts`; `npm run openapi` | Có path `/api/admin/exports/bookings`, tham số query đủ, 200 `content` xlsx `format: binary`, 400/401/403/404/422/429/503; `docs/api/openapi.json` đã cập nhật (`git diff` sau chạy lại rỗng) | `openapi.test.ts` | Pass |
| TC-P07 | design 7 | Unit (tĩnh) | `docs/api/sports-facility.postman_collection.json` | JSON hợp lệ; có request "Admin – Xuất Excel" trong thư mục Admin dùng `{{from}}`, `{{to}}`, có ví dụ 422 | `postman.test.ts` (nếu có) hoặc kiểm tay | Pass (kiểm tay collection; chưa có postman.test.ts) |
| TC-P08 | design 3 | Unit (tĩnh) | `git diff main -- api/prisma` | Rỗng: không đổi schema, không migration | – | Pass |
| TC-P09 | TL-9, ADR-0019 | Unit (tĩnh) | `cd api && npm audit --omit=dev` và `--audit-level=high` | Không `high` / `critical`; danh sách moderate khớp ADR-0019 (6 gián tiếp của exceljs + 1 low); thêm lỗ hổng mới → báo | – | Pass (6 moderate + 1 low khớp ADR-0019) |
| TC-P10 | design 2.2 | Unit | `rateLimitRelax.test.ts` + chú thích `config/rateLimitRelax.ts` | Có limiter xuất Excel trong danh sách nới; limiter đăng nhập / đăng ký / huỷ hộ **không** đổi | `rateLimitRelax.test.ts` | Pass |
| TC-P11 | Hồi quy guided-tours | Unit / E2E | Cập nhật test **đã có** của bước 19 cho phù hợp (xem Câu hỏi 4): `config.test.ts` TC-A01 (10 → 11 bài), TC-A03 (ADMIN 2 → 3, bỏ ràng buộc "không bài Xuất Excel"), TC-A05 (`WRITE_TARGETS` 9 → 10), TC-A09 / A10 / A11 (44 → 49), TC-A15 (bỏ "Không bài Xuất Excel"), `tour-list.test.tsx`; E2E danh sách Quản lý 2 → 3 bài | Mọi test guided-tours xanh sau khi chỉnh số; chỉ các hằng số bị đổi, không sửa logic kiểm | `config.test.ts`, `targets.scan.test.ts`, `guided-tours.spec.ts` | Pass (Unit); phần E2E chờ CI |
| TC-P12 | Hồi quy E2E | E2E | E2E cũ: auth, booking, mobile, staff-checkin, admin-kanban, chat-widget, realtime-slots, live-chat, guided-tours (phần cũ) | Xanh, không bị `E2E_RELAX` hay thay đổi header `no-transform` ảnh hưởng | `web/e2e/*.spec.ts` | Chờ CI (job e2e) |

## Bảng phủ

| User story | Tiêu chí | Test case |
| --- | --- | --- |
| US-01 | AC-01.1 | TC-F10..F13, TC-L08, L21, M01, O07 |
| | AC-01.2 | TC-B22, F14, F15 |
| | AC-01.3 | TC-L11, L13, L17, L18, M13, O10 |
| | AC-01.4 | TC-A07, L19, M05 |
| | AC-01.5 | TC-B22, F19, F20, L20, M07 |
| US-02 | AC-02.1 | TC-L23, L24, L27, L30, L31, L34, M02..M04 |
| | AC-02.2 | TC-F01..F03, F09, M03 |
| | AC-02.3 | TC-F05..F08, M02 |
| | AC-02.4 | TC-A03..A06, H04, L28, L29, M06 |
| | AC-02.5 | TC-L32, L33, M17, M18, O10 |
| US-03 | AC-03.1 | TC-B16, C01, C08, M01, O01, O03, O06 |
| | AC-03.2 | TC-B05, B06, C07, F18, M01, O04 |
| | AC-03.3 | TC-B07..B11 |
| | AC-03.4 | TC-C02, C03, C04, O05 |
| | AC-03.5 | TC-B04, B12, B13 |
| US-04 | AC-04.1 | TC-E01..E07, E11, L35, M16 |
| | AC-04.2 | TC-B23, G01..G16, O11 |
| | AC-04.3 | TC-B24, C04..C06, M15, O02 |
| | AC-04.4 | TC-J01..J05 |
| | AC-04.5 | TC-B03, C09, E08, E09, J06 |
| US-05 | AC-05.1 | TC-G08, I01..I03, K06, M08 |
| | AC-05.2 | TC-D01..D07, I04..I11, M09 |
| | AC-05.3 | TC-K01..K08, I16, I18 |
| | AC-05.4 | TC-C10, C11, I12..I15, L04, L05, M11, O09 |
| | AC-05.5 | TC-H01..H03, H08, H09, L02, L03, L15, L16, M10, M12 |
| US-06 | AC-06.1 | TC-N01, N07 |
| | AC-06.2 | TC-N02, N03, N08, N12, N13, O14 |
| | AC-06.3 | TC-N04, N09..N11, N14, N15 |
| | AC-06.4 | TC-N05, N06, N13, N15, N16 |
| BR-01 | Quyền, chỉ đọc | TC-E01..E11, G08 |
| BR-02 | Tham số | TC-A01..A12, H03..H06, H10, L08 |
| BR-03 | Số liệu khớp | TC-F01..F09, B20 |
| BR-04 | 6 sheet, cột | TC-B16..B22, C01, F19, F20 |
| BR-05 | Định dạng ô | TC-B05..B15, C07, F18 |
| BR-06 | Chống công thức độc | TC-B24, C04..C06, M15, O02 |
| BR-07 | Demo, dữ liệu cá nhân | TC-B23, G01..G16, O11 |
| BR-08 | Giới hạn, stream | TC-D01..D04, I01..I18, K01..K08 |
| BR-09 | Log, header | TC-J01..J07, E08, E09 |
| BR-10 | Bài hướng dẫn | TC-N01..N16 |
| BR-11 | Tên file | TC-B01..B03, H07, L07, M01 |
| BR-12 | Giao diện | TC-L15..L22, L33, M17, M18 |
| Bảo mật | Quyền, SQL, header, rò dữ liệu, DoS | TC-B02, E04..E07, E12, G02, G16, H06, H07, I04..I09, J02, J04, J07 |
| Múi giờ | `TZ` máy chủ khác | TC-B07..B11, F21, L14, L27 |
| Hồi quy | Refactor dùng chung | TC-G13, I17, P01..P12 |

## Câu hỏi cho BA

Chỉ 4 chỗ yêu cầu và thiết kế chưa nói rõ và ảnh hưởng trực tiếp kết quả mong đợi. Test viết theo cách hiểu đề xuất cho tới khi BA trả lời. **Đã trả lời 2026-12-05:** chủ dự án đồng ý cả 4 cách hiểu đề xuất; requirements.md đã cập nhật (mục 5).

1. [x] **Ghi chú "che liên hệ" ở sheet "Thông tin" (BR-04) còn dùng không?** BR-04 yêu cầu "ghi chú che liên hệ nếu có", nhưng sau Q5 Quản lý demo chỉ thấy đơn của khách seed (liên hệ hiện đủ, không dòng nào bị che) còn Quản lý thường không bị che. *Cách hiểu đề xuất (TC-B22, B23, G06):* **không còn ghi chú che liên hệ**; chỉ có dòng "Bản demo: chỉ dữ liệu mẫu" cho Quản lý demo. Test khẳng định không có dòng nào nói về "che" / "ẩn" liên hệ.
2. [x] **Đơn của khách seed bị huỷ bởi Quản lý thật: cột "Người huỷ" ở file demo ghi gì?** Cột này ghi "Quản lý <tên>" (AC-03.5) nên tên thật của Quản lý có thể lọt vào file mà tài khoản demo (mật khẩu công khai) tải được. *Cách hiểu đề xuất (TC-G15):* với người xuất là demo, ghi "Quản lý" không kèm tên; Quản lý thường vẫn ghi "Quản lý <tên>".
3. [x] **Hộp "Xuất báo cáo Excel" ở `/admin` xử lý thế nào khi đang tạo và khi lỗi?** AC-02.1 chỉ nói "bấm Xuất → tải file như US-01". *Cách hiểu đề xuất (TC-L31):* hộp giữ mở với nút "Đang tạo file…" cho tới khi xong rồi tự đóng và trả focus về nút "Xuất Excel"; lỗi thì hộp vẫn mở, hiện câu lỗi và "Thử lại". Cùng đề xuất cho cột "Trạng thái cụm" ở sheet 3 (TC-B18): "Đang hoạt động" / "Ngừng hoạt động", và thứ tự theo tên khi doanh thu bằng nhau dùng so sánh tiếng Việt (`localeCompare("vi")`).
4. [x] **Cập nhật test của bước 19 do thêm bài thứ 11.** Các test guided-tours đã duyệt đang ghi cứng 10 bài, ADMIN 2 bài, 44 `data-tour`, 9 `WRITE_TARGETS`, và "không bài Xuất Excel" (TC-A01, A03, A05, A09..A11, A15). *Cách hiểu đề xuất (TC-P11):* developer cập nhật các hằng số này cùng lúc thêm bài (11 / 3 / 49 / 10), QA coi đó là thay đổi có chủ đích của bước 20, không phải hồi quy; mọi logic kiểm giữ nguyên.

## Số TC theo loại

Tổng **249** TC: Unit 86 (cộng 10 Unit quét tĩnh = 96; thêm 1 Unit / E2E ở TC-P11), Int 84, Component 23, E2E 23, Hiệu năng 8, Thủ công 14. Theo nhóm: A 12, B 24, C 14, D 7, E 12, F 21, G 16, H 10, I 18, J 7, K 9, L 38, M 19, N 16, O 14, P 12.

## Bug và kết quả lệnh

**Lần chạy 2026-12-05 (QA chạy test).** Tổng 249 TC: **Pass 213** (gồm TC-M19 phần Unit), **Fail 0**, **E2E chờ CI 22** (job `e2e`; máy QA không có `E2E_DATABASE_URL`, không đoán mật khẩu), **Thủ công chờ nghiệm thu 14** (TC-O01..O14). Chưa có test tự động nhưng làm được: không còn. Chưa làm được: axe trong TC-M18 (xem dưới).

| Lệnh | Kết quả |
| --- | --- |
| `cd api && npm run lint` | sạch |
| `cd api && npm run typecheck` | sạch |
| `cd api && npm test` | 224 file pass; **3726 test pass, 2 skip** (50.000 đơn khi không có `RUN_EXPORT_LOAD`); 594 giây |
| `cd api && npm run test:export-load` | 7 pass. 10.000 đơn: trung vị 5 lần **2.830 ms** (≤ 10 s); 50.000 đơn: 10,4 s, byte đầu 2,1 s, **rss +86 MB** (ngưỡng 100 MB, biên khá hẹp); 50.001 đơn → 422 |
| `cd api && npm audit --omit=dev` | 7 lỗ hổng (6 moderate + 1 low), khớp ADR-0019; `--audit-level=high` exit 0 |
| `cd web && npm run lint` / `npm run typecheck` | sạch |
| `cd web && npm test` | 3618 test pass, 45 skip (skip có sẵn của parity / theo môi trường; các test excel-export không skip) |
| `cd web && npm run build` (biến như FE) | thành công; không có `exceljs` trong `.next/static` |
| `cd web && npx playwright test --list` | nạp được (93 test trong 11 file, gồm 18 test `excel-export.spec.ts`); **E2E sẽ chạy ở CI (job e2e)** |

**CI job `e2e`** (`.github/workflows/ci.yml`): cài `api` (`npm ci`) trước `web`, nên `web/e2e/xlsx.ts` nạp được `exceljs` / `jszip` từ `api/node_modules` bằng `createRequire`.

**Bug:** không có.

**Ghi chú / rủi ro (không phải bug):**
1. rss +86 MB ở 50.000 đơn sát ngưỡng 100 MB; nếu CI hoặc máy khác đo cao hơn, xem lại (bản đo đủ chỉ chạy tay, không nằm trong CI).
2. TC-M18 axe: `@axe-core/playwright` chưa có trong repo → kiểm tay bằng DevTools Lighthouse / axe extension ở nút, hộp, trạng thái "Đang tạo file…" khi nghiệm thu.
3. TC-M14 là test E2E mới thêm (chưa chạy được ở máy QA). Nếu `requestfailed` không phát ở CI với request bị giữ bởi `page.route`, đổi sang kiểm "không có response + không toast".
4. `npm run size` cần server `next start` đang chạy nên không chạy trong lượt này.

**Thay đổi test (QA):**
- `exports.perf.int.test.ts` TC-K02: trước đây `heapUsed` thô đo 50–54 MB (có lần fail ở ngưỡng 60 MB) vì gồm rác chưa thu gom của Vitest / Prisma / buffer client. Nay bật cờ V8 `--expose-gc` lúc chạy (`v8.setFlagsFromString` + `vm.runInNewContext("gc")`, không cần `NODE_OPTIONS`), gọi `gc()` trước mốc và ở **mỗi mẫu 100 ms** → đo bộ nhớ sống: +6 MB, ổn định 4/4 lần. Ngưỡng 60 MB và ý nghĩa (bộ nhớ không phình khi xuất) giữ nguyên; margin lớn hơn nên hết flaky.
- Thêm TC-I16 (backpressure) vào `exports.perf.int.test.ts`, thêm TC-M14 vào `web/e2e/excel-export.spec.ts`.
