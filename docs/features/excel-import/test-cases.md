# Test case: Nhập sân con và bảng giá từ Excel (excel-import)

- **Slug:** `excel-import` (roadmap bước 21)
- **Yêu cầu:** [requirements.md](requirements.md) · **Thiết kế:** [design.md](design.md) · **Giao diện:** [ui-design.md](ui-design.md) · **ADR:** [ADR-0020](../../adr/0020-doc-xlsx-tai-len-bang-fflate-saxes-trong-bo-nho.md)
- **Đã duyệt:** requirements + design 2026-12-06 (Q1–Q11, TL-1..TL-12 theo đề xuất); Figma 2026-12-08 (giữ câu phụ hộp thoại "Thay bảng giá 7 ngày của Sân 1 và Sân 3. Sân 2 không đổi.", giữ các chữ designer viết thêm, màu theo thang Tailwind).
- **Phạm vi:** 3 API `GET .../template`, `POST .../preview`, `POST /confirm` (module `admin-imports`), bộ đọc `xlsxReader.ts` (`fflate` + `saxes`), kế hoạch thuần `imports.plan.ts`, store bản xem trước trong bộ nhớ, màn `/admin/import?venueId=`, nút "Nhập từ Excel" ở `/admin/pricing` và `/admin/venues/[id]`, code dùng chung tách ra (design 3.9). Không đổi database, không bài Rái Cá (Q10).
- **Lần chạy gần nhất:** 2026-12-08 (QA chạy test, branch `feature/excel-import`): **256 TC = 222 Pass · 0 Fail · 21 Chờ CI (E2E: 20 nhóm L + TC-N08, `playwright test --list` thấy 42 test = 21 × 2 project; không có `E2E_DATABASE_URL` nên chạy ở CI) · 13 Thủ công – chờ nghiệm thu.** Lệnh api / web đều xanh (bảng cuối file). Thêm TC-F15, TC-K31 (`readOnly`).
- **Test theo design khi requirements và design lệch nhau:** (1) thiếu **một** trong hai sheet vẫn đọc được, chỉ thiếu **cả hai** mới là sai mẫu (TL-11, requirements AC-02.3 viết "và"); (2) các mã `IMPORT_*`, `SERVER_BUSY`, 429 `IMPORT_IN_PROGRESS` chỉ có trong design (3.7); (3) lỗi dòng trả **200** kèm `previewId: null` (TL-10); (4) xem trước hỏng bản đang có thì bản cũ của tài khoản bị thay (design 3.4); (5) bản xem trước của người khác / hết hạn / đã dùng đều trả cùng 410 (không dò được token).

## Quy ước

**Loại test** (mỗi TC đúng một loại để đếm):

| Loại | Ý nghĩa | File dự kiến |
| --- | --- | --- |
| **Unit** | Hàm thuần, dựng file thử trong bộ nhớ, đồng hồ giả, không DB (API: Vitest; web: Vitest môi trường `node`) | `api/src/modules/admin-imports/*.test.ts` |
| **Unit (tĩnh)** | Quét mã nguồn, `package.json`, tài liệu | `imports.static.test.ts` |
| **Int** | Vitest + Supertest, **MySQL thật**, gửi body bằng `.set("Content-Type", XLSX_MIME).send(buffer)` | `api/src/modules/admin-imports/*.int.test.ts` (`imports.authz`, `preview`, `confirm`, `concurrency`, `rollback`, `limits`, `log`, `perf`) |
| **Component** | Vitest + Testing Library `jsdom`, `fetch` giả, timer giả | `web/src/features/excel-import/**/*.test.tsx` |
| **E2E** | Playwright (`next start` + API, database `_e2e`, `workers: 1`), chromium, 2 project (375px và máy tính) | `web/e2e/excel-import.spec.ts` |
| **Hiệu năng** | Đo thời gian giữ khoá, RSS, độ trễ `GET /api/health` | `imports.perf.int.test.ts` |
| **Thủ công** | Excel 365, LibreOffice, Google Sheets, WPS, thiết bị thật, trình đọc màn hình, Postman | – |

**Mã TC:** nhóm chữ + số. Tên test ghi tiền tố `excel-import TC-xxx`. Nhóm A–E, N là Unit (N08 là E2E hồi quy); F–J là Int / Hiệu năng / Unit tĩnh; K là Component; L là E2E; M là Thủ công.

### Dữ liệu dùng chung

- **Tài khoản demo** (mật khẩu `Demo@12345`, xem `docs/api/README.md`): **K1** `customer@demo.local`, **NV** `staff@demo.local`, **QL-demo** `admin@demo.local` (là demo khi `DEMO_READONLY_EMAILS` / chế độ demo bật). **QL-thường 1, 2, 3**: Quản lý do test tự tạo trong `beforeAll` (email ngẫu nhiên, role ADMIN, không nằm trong `DEMO_READONLY_EMAILS`); dùng cho mọi test ghi.
- **Cụm V7** "CLB Pickleball Sao Mai" (slug `clb-pickleball-sao-mai`, mở `06:00 – 23:00`) do test dựng bằng Prisma trong `beforeEach` (không dùng seed): "Sân 1" (Pickleball, **21 khung** = 7 ngày × 3 khung), "Sân 2" (Pickleball, 14 khung), môn Pickleball và Cầu lông đang hoạt động, môn "Bóng đá mini" đã **ngừng**. `now` cố định = **Thứ Bảy 2026-12-05 10:00 giờ VN** (`vi.setSystemTime`, truyền `now` vào service; store nhận đồng hồ giả).
- **Dựng file thử:** `test-support/makeXlsx.ts` (`fflate.zipSync` từ XML viết tay hoặc từ file mẫu thật). Không commit file nhị phân lớn; bomb dựng lúc chạy bằng `Uint8Array.fill` (khoảng 30 MB, nén còn khoảng 30 KB). Các file chính:
  - **F-OK:** AC-02.1 – sheet "Sân con" thêm "Sân 3" (Pickleball); sheet "Bảng giá" 7 ngày × 2 khung cho "Sân 1" và "Sân 3" (28 khung), không có dòng của "Sân 2".
  - **F-SAME:** file mẫu tải về từ V7 giữ nguyên.
  - **F-ERR:** 6 lỗi trên 5 dòng (dòng 15 có 2 lỗi), như frame "loi-dong" của Figma.
  - **F-MAX:** 50 sân con + 2.000 khung.
- **Chuỗi canary** (thử log và rò dữ liệu): `CANARY-COURT-77` (tên sân), `CANARY-SPORT-77` (tên môn), giá `987000`, `CANARY-FILE-77.xlsx` (tên file gửi trong header), `/etc/passwd` (XXE).
- **Fixture "độc" cho file mẫu:** tên sân / môn / cụm = `=HYPERLINK("http://x.y","Bấm")`, `+1+1`, `-2+3`, `@SUM(A1)`, `\t=1`, `\r=1`, ` =1`, `=cmd|' /C calc'!A0`.
- **Tiền** so bằng `Prisma.Decimal` hoặc chuỗi, không `Number`. **Giờ** là chuỗi `HH:mm` (giờ VN trong ngày, ADR-0004), không qua `Date`.
- Factory test: `createAdminImportRouter({ limiter, lock, store, timeoutMs, clock })` (design 3.1). `afterEach`: reset store, khoá đọc, `getDeadlockRetryCount()` về 0. `captureLogs` như `exports.log`.

### E2E không phụ thuộc giờ chạy

CI chạy mọi giờ. Nguồn lệch giờ và cách xử lý (mỗi TC E2E ghi ký hiệu ở cột "Dữ liệu và bước"):

| Nguồn lệch | Hệ quả nếu không xử lý | Cách xử lý (ký hiệu) |
| --- | --- | --- |
| Dữ liệu seed đổi theo ngày chạy, tên sân / giá khác nhau | So số khung, số đơn với hằng số bị lệch | **[V]** `beforeAll` dựng **cụm riêng** bằng API admin (tên + slug ngẫu nhiên `e2e-import-<rand>`, mở `06:00 – 23:00`, 2 sân Pickleball, bảng giá cố định 3 khung / ngày). Mọi số trong test lấy từ chính dữ liệu vừa dựng, **không** dùng "Sân 1" của seed |
| Bản xem trước hết hạn sau 30 phút | Chờ thật 30 phút | **[C]** `page.clock.install()` + `fastForward`; không `waitForTimeout` dài. Hạn tính bằng `expiresAt` của API chứ không so với giờ máy |
| "Đơn sắp tới" phụ thuộc "bây giờ" | Cảnh báo thay đổi theo giờ chạy | **[B]** tạo đơn bằng API ở `vnDate(3)` (luôn > 24 giờ, huỷ / đặt được) cho sân của cụm [V]; số đơn đếm lại bằng `GET` danh sách đơn, không hằng số |
| Chồng lấn giữa các test (store 1 bản / tài khoản, limiter 20 / 15 phút) | Test này làm mất bản xem trước của test khác, hoặc 429 giả | Mỗi test dùng **tài khoản Quản lý riêng** (tạo trong `beforeAll`, 1 người / test file nhóm) và cụm [V] riêng; `E2E_RELAX_RATE_LIMIT=1` (TL-7). Tổng số lần xem trước + xác nhận thật khoảng 14 / lượt chạy, dưới 20 kể cả khi không nới limiter |
| Múi giờ trình duyệt | "Hết hạn lúc HH:mm" lệch | **[Z]** chạy cặp `timezoneId` `America/New_York` và `Asia/Ho_Chi_Minh`; so chuỗi giờ với `expiresAt` của API đổi sang giờ VN, không dùng giờ máy |
| Quản lý demo | E2E không có Quản lý demo thật nếu `DEMO_READONLY_EMAILS` rỗng | **[D]** nhánh demo thật bảo đảm bằng Int (TC-F07..F09); E2E mô phỏng bằng `page.route` (chỉ mock `GET /api/auth/me` và `POST /confirm`). Xem Câu hỏi 10 |
| Lỗi hạ tầng (429, 503, 500, mạng) | Khó ép bằng dữ liệu thật | **[M]** `page.route` chỉ mock request **POST** `/preview` và `/confirm` hoặc GET cụm; không mock request ghi khác |

Dọn dẹp: cụm [V], tài khoản QL, KD là dùng một lần; database `_e2e` tạo lại mỗi lần (`e2e-prepare`).

## Danh sách test case

### A. Đọc ô và chuẩn hoá giá trị (`imports.cells.ts`) (Unit; BR-02, BR-05, AC-03.2, AC-03.6)

Mọi TC nhóm A chạy **lặp với `TZ`** = `UTC`, `America/New_York`, `Asia/Tokyo`, `Asia/Ho_Chi_Minh` (giờ và giá không được phụ thuộc `Date`).

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-A01 | BR-05, ADR-0004 | Unit | Ô giờ **chữ** (cột "Bắt đầu" / "Kết thúc"): `6:00`, `06:00`, `6:30`, `00:00` (bắt đầu), `23:30`, `24:00` (kết thúc), ` 18:00 ` (khoảng trắng), `18:00` dạng NFD | Chuẩn hoá `06:00`, `06:00`, `06:30`, `00:00`, `23:30`, `24:00`, `18:00`, `18:00`; không đổi sang `Date` | `imports.cells.test.ts` | Pass |
| TC-A02 | AC-03.2 | Unit | Ô giờ chữ sai: `17:15`, `17:45`, `6`, `6:5`, `25:00`, `18:60`, `abc`, `18h`, `24:30`, `24:00` ở cột "Bắt đầu", `00:00` ở cột "Kết thúc", kết thúc ≤ bắt đầu (`18:00`/`18:00`, `19:00`/`18:00`) | Mốc sai → "Giờ phải là mốc 00 hoặc 30 phút" (cùng câu `ruleSchema`); `24:00` bắt đầu → cùng câu; kết thúc ≤ bắt đầu hoặc `00:00` → "Giờ kết thúc phải sau giờ bắt đầu"; không ném lỗi 500 | `imports.cells.test.ts` | Pass |
| TC-A03 | BR-05, design 3.6 (giờ số) | Unit | Ô giờ **kiểu số** (`<v>`): `0.75` → 18:00; `0.25` → 06:00; `0.7708333333333334` → 18:30 (sai số `× 1440`); `0` (bắt đầu) → `00:00`; `1` ở cột "Kết thúc" → `24:00`; `0.9791666666666666` → 23:30 | Kết quả đúng `HH:mm`; `1` ở cột "Kết thúc" → `24:00` | `imports.cells.test.ts` | Pass |
| TC-A04 | AC-03.2 (giờ số sai) | Unit | `0.7500001` (cách mốc 1,4e-4 phút), `0.76`, `45000.5` (có phần ngày), `-0.1`, `1.5`, `1` ở cột "Bắt đầu", `0.0001` | Mỗi cái là lỗi dòng (không đoán, không làm tròn); `1` bắt đầu → lỗi; câu theo Câu hỏi 5 | `imports.cells.test.ts` | Pass |
| TC-A05 | AC-03.2, BR-05 (giá hợp lệ) | Unit | Ô số `10000`, `300000`, `10000000`, `1000`×10, `300000.0`, `3E5` (`<v>3E5</v>`), `1E7` | Hợp lệ, `Prisma.Decimal` bằng `10000`, `300000`, `10000000`, `10000`, `300000`, `300000`, `10000000`; `3E5` theo Câu hỏi 6 | `imports.cells.test.ts` | Pass |
| TC-A06 | AC-03.2 (giá sai) | Unit | Ô số `0`, `5000`, `9999`, `10001`, `10000001`, `300500`, `300000.5`, `300000.0000000001`, `-300000`, `1e308`, `NaN` | Tất cả lỗi `PRICING_MESSAGES.priceRange` ("Giá từ 10.000 ₫ đến 10.000.000 ₫ mỗi giờ, là bội số của 1.000 ₫"); `300000.0000000001` bị từ chối (không bị làm tròn thành `300000`) | `imports.cells.test.ts` | Pass |
| TC-A07 | Rủi ro "tiền qua Float", BR-05 | Unit (tĩnh) | Quét `imports.cells.ts`, `imports.plan.ts`, `imports.service.ts` | Không có `parseFloat`, `Number(`, `parseInt`, toán tử `+` đổi chuỗi sang số, `Math.round` trên giá; giá đi `new Prisma.Decimal(chuỗi gốc)` | `imports.static.test.ts` | Pass |
| TC-A08 | AC-03.2, Q8 | Unit | Giá là ô chữ `"300.000"`, `"300000"`, `"300.000 ₫"`, `" 300000 "`; ô giá trống; ô giá chỉ có khoảng trắng | Ô chữ → "Giá phải là ô số" (kể cả chữ toàn chữ số); trống / khoảng trắng → "Vui lòng nhập giá" | `imports.cells.test.ts` | Pass |
| TC-A09 | AC-03.6, Q7 | Unit | Ô `<c><f>200000*1.5</f><v>300000</v></c>`; ô `<f>1+1</f><v>300000</v>` (công thức không khớp kết quả lưu) | Dùng `300000` ở cả hai (đọc `<v>`, **không tính lại**: ô thứ hai không thành `2`); không có chỗ nào gọi `eval` / `Function` | `imports.cells.test.ts` | Pass |
| TC-A10 | AC-03.6 | Unit | Ô có `<f>` mà không có `<v>` (hoặc `<v></v>`) ở: giá, giờ bắt đầu, "Thứ", tên sân, tên môn | Lỗi dòng "Ô chứa công thức chưa có kết quả, vui lòng dán dạng giá trị (Paste Values)" ở mọi cột; không gọi bộ tính công thức | `imports.cells.test.ts` | Pass |
| TC-A11 | AC-03.6 | Unit | Công thức cho kết quả **chữ**: `t="str"`, `<f>CONCAT("Sân ",1)</f><v>Sân 1</v>` | Đọc `<v>` = "Sân 1" (không tính lại, khớp được sân con) | `imports.cells.test.ts` | Pass |
| TC-A12 | Rủi ro "lỗi #N/A", TL-12 | Unit | Ô `t="e"` với `<v>#N/A</v>`, `#DIV/0!`, `#REF!`, `#VALUE!`; ô có `<f>` + `t="e"` | Lỗi dòng "Ô có lỗi công thức (#N/A…), vui lòng sửa trong Excel" (không nhầm sang "chưa có kết quả", không báo "Giá phải là ô số") | `imports.cells.test.ts` | Pass |
| TC-A13 | design 3.6 | Unit | Ô `t="b"` (`TRUE`), `t="d"` (ngày ISO) ở giá / giờ / tên | Lỗi dòng "Ô có kiểu dữ liệu không hợp lệ" | `imports.cells.test.ts` | Pass |
| TC-A14 | AC-03.2 ("Thứ") | Unit | `Thứ 2`…`Thứ 7`, `Chủ nhật`, `chủ nhật`, `Chủ Nhật`, ` THỨ 3 `, `Thứ 2` dạng NFD; sai: `CN`, `Thứ 8`, `Thứ 1`, `2`, `Monday`, trống, `Thu 2` | Hợp lệ → 1..6 và 0 (`Chủ nhật` = 0, pricing BR-02); sai → "Thứ phải là Thứ 2 … Thứ 7 hoặc Chủ nhật" | `imports.cells.test.ts` | Pass |
| TC-A15 | BR-02, AC-05.3 (ô dài) | Unit | Ô chữ NFD → NFC, cắt khoảng trắng đầu / cuối; chuỗi đúng **1.000** ký tự; **1.001** ký tự; chỉ khoảng trắng | NFC + trim; 1.000 hợp lệ (vào bước kiểm tên); 1.001 → "Ô quá dài (tối đa 1.000 ký tự)"; chỉ khoảng trắng → coi là trống | `imports.cells.test.ts` | Pass |
| TC-A16 | AC-03.2 (tên, môn) | Unit | Tên sân trống; 1 ký tự; đúng 50; 51 ký tự; 50 ký tự có dấu NFD (NFC còn 50); chỉ khoảng trắng; ô môn trống | Trống → "Vui lòng nhập tên sân con"; 51 → "Tên sân con tối đa 50 ký tự"; 50 hợp lệ (đếm sau NFC); môn trống → lỗi dòng theo Câu hỏi 11 | `imports.cells.test.ts` | Pass |
| TC-A17 | design 3.6 (kiểu chữ) | Unit | Shared string có rich text (nhiều `<r><t>`), có `<rPh>`; `inlineStr`; `t="s"` chỉ số vượt bảng | Ghép mọi `<t>`, bỏ `<rPh>`; chỉ số vượt → lỗi dòng "Ô có kiểu dữ liệu không hợp lệ" (không ném 500) | `imports.cells.test.ts` | Pass |
| TC-A18 | design 3.6 (`n` / không `t`) | Unit | Ô không `t`, `<v>300000</v>`; ô `t="n"`; ô `<v></v>`; ô số nằm ở cột tên | Giữ **chuỗi số gốc** (không `parseFloat`); `<v>` rỗng = ô trống; số ở cột tên → chữ "300000" (hợp lệ nếu qua kiểm tên), ở cột "Thứ" → lỗi "Thứ phải là…" | `imports.cells.test.ts` | Pass |
| TC-A19 | C-1 (ReDoS) | Unit | 2.000 ô số `"1"×999 + "x"`; chuỗi số 41 ký tự đúng cú pháp; 40 ký tự | Tổng < 200 ms, báo lỗi như số không hợp lệ; > 40 ký tự bị từ chối, ≤ 40 xét như cũ | `imports.cells.test.ts` | Pass |

### B. Đọc file và file độc (`xlsxReader.ts`) (Unit; BR-02, AC-02.3, AC-05.3, ADR-0020)

Mỗi TC kiểm đúng `code` (và HTTP status) ở cột "Kết quả mong đợi". File dựng bằng `makeXlsx.ts`.

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-B01 | BR-02, BR-03 | Unit | File mẫu thật (exceljs ghi): 50 sân con + 2.000 khung; và file nhỏ F-OK | Đọc đủ `courtRows` / `priceRows` với số dòng Excel đúng (dòng 2 là dữ liệu đầu); sheet "Hướng dẫn" bị bỏ qua dù chứa chữ lạ / công thức | `imports.reader.test.ts` | Pass |
| TC-B02 | AC-02.3 (không phải xlsx) | Unit | Body rỗng; CSV; văn bản; PNG đổi đuôi; PDF; `{}` JSON; 3 byte `PK\x03` | Tất cả 415 `IMPORT_NOT_XLSX` ("Chỉ nhận file .xlsx theo mẫu"); không ném lỗi không bắt | `imports.reader.test.ts` | Pass |
| TC-B03 | AC-02.3 (`.xls`, mật khẩu) | Unit | 4 byte đầu `D0 CF 11 E0` (BIFF `.xls`; file xlsx có mật khẩu là CFB) | 422 `IMPORT_UNREADABLE` ("Không đọc được file, vui lòng lưu lại bằng Excel rồi thử lại") | `imports.reader.test.ts` | Pass |
| TC-B04 | AC-02.3 (hỏng) | Unit | Zip cắt đôi; zip rỗng (chỉ EOCD); CRC sai; central directory trỏ lệch; entry nén kiểu lạ | 422 `IMPORT_UNREADABLE`, không ném lỗi không bắt, không treo | `imports.reader.test.ts` | Pass |
| TC-B05 | BR-02 (kiểm bằng nội dung) | Unit | Zip OOXML **không** có `xl/workbook.xml` (docx, pptx); zip thường chứa `a.txt` | 415 `IMPORT_NOT_XLSX` (theo Câu hỏi 4); đuôi / MIME không được dùng để quyết định | `imports.reader.test.ts` | Pass |
| TC-B06 | AC-05.3 (macro), BR-02 | Unit | `.xlsm` có `xl/vbaProject.bin`; content type `application/vnd.ms-excel.sheet.macroEnabled.main+xml`; `.xltx` (template) | 415 `IMPORT_NOT_XLSX`; không giải nén nội dung `vbaProject.bin` | `imports.reader.test.ts` | Pass |
| TC-B07 | AC-05.3 (zip bomb) | Unit | Sheet `sheet1.xml` hợp lệ về cấu trúc nhưng chứa 30 MB khoảng trắng (nén ≈ 30 KB); đo thời gian, RSS, trễ vòng lặp sự kiện | 413 `IMPORT_FILE_TOO_LARGE`; dừng ở 20 MB (đếm byte thật); < 1 giây; **RSS tăng < 64 MB**; timer 10 ms trong lúc đọc không trễ > 100 ms | `imports.reader.test.ts` | Pass |
| TC-B08 | AC-05.3, design 2.3 | Unit | Bomb 960 MB nằm trong entry **không cần đọc** (ví dụ `xl/media/bomb.bin`) | Đọc bình thường (entry không được giải nén); đo số byte giải nén thật ≤ vài chục KB | `imports.reader.test.ts` | Pass |
| TC-B09 | AC-05.3 (header khai sai) | Unit | Local header / central directory khai `uncompressedSize` = 1 KB nhưng dữ liệu thật 30 MB | Vẫn dừng ở 20 MB → 413 (không tin kích thước khai) | `imports.reader.test.ts` | Pass |
| TC-B10 | BR-02 (biên 20 MB) | Unit | Tổng giải nén đúng **20 MiB**; **20 MiB + 1** byte (XML hợp lệ, dồn khoảng trắng) | 20 MiB: đọc được (hoặc lỗi cấu trúc, **không** 413); +1 → 413 `IMPORT_FILE_TOO_LARGE` | `imports.reader.test.ts` | Pass |
| TC-B11 | BR-02 (số entry) | Unit | 200 entry; 201 entry | 200 đọc được; 201 → 422 `IMPORT_UNREADABLE` | `imports.reader.test.ts` | Pass |
| TC-B12 | AC-05.3 (đường dẫn `../`) | Unit | Entry `../../evil.txt`, `/etc/passwd`, `a\b.xml`, `xl/../../x`, `C:/x`, tên chứa `\u0000`; theo dõi `fs` (spy) | Mỗi cái → 422 `IMPORT_UNREADABLE`; **không có** lời gọi `fs.writeFile` / `createWriteStream` / `mkdir`; không có file mới trong thư mục tạm | `imports.reader.test.ts` | Pass |
| TC-B13 | AC-05.3 (XXE) | Unit | `<!DOCTYPE x [<!ENTITY e SYSTEM "file:///etc/passwd">]>` trong `sheet1.xml`; trong `sharedStrings.xml`; trong `workbook.xml`; entity `SYSTEM "http://127.0.0.1:1/x"`; spy `fs.readFile` / `net` | 422 `IMPORT_UNREADABLE` ngay khi gặp `DOCTYPE`; nội dung `/etc/passwd` / `root:` không xuất hiện ở kết quả, thông báo, log; không có kết nối mạng, không đọc file ngoài | `imports.reader.test.ts` | Pass |
| TC-B14 | AC-05.3 (billion laughs) | Unit | 10 tầng `<!ENTITY lol9 "&lol8;&lol8;…">` trong sheet; đo RSS và thời gian | 422 `IMPORT_UNREADABLE` < 200 ms, RSS không phình | `imports.reader.test.ts` | Pass |
| TC-B15 | AC-05.3 (liên kết ngoài) | Unit | Có `xl/externalLinks/externalLink1.xml`; `Target` của rels dạng `http://…` / `file:///…` | 422 `IMPORT_TEMPLATE_MISMATCH`; không có kết nối nào | `imports.reader.test.ts` | Pass |
| TC-B16 | AC-05.3, BR-02 (10 sheet) | Unit | `workbook.xml` 10 sheet (có "Sân con", "Bảng giá"); 11 sheet | 10: đọc được; 11 → 413 `IMPORT_FILE_TOO_LARGE` | `imports.reader.test.ts` | Pass |
| TC-B17 | AC-02.3 (sai mẫu), TL-11 | Unit | Thiếu **cả hai** sheet "Sân con" và "Bảng giá" (chỉ "Hướng dẫn", "Sheet1"); tên sheet sai chính tả ("San con", "Bang gia") | 422 `IMPORT_TEMPLATE_MISMATCH` ("File không đúng mẫu, vui lòng tải file mẫu mới"); tên sheet so sau NFC (NFD vẫn khớp) | `imports.reader.test.ts` | Pass |
| TC-B18 | TL-11 | Unit | Chỉ có sheet "Bảng giá" (thiếu "Sân con"); chỉ có "Sân con" (thiếu "Bảng giá") | Đọc được, sheet thiếu coi là rỗng; không lỗi cấp file | `imports.reader.test.ts` | Pass |
| TC-B19 | AC-02.3 (tiêu đề), BR-03 | Unit | Dòng 1 đổi thứ tự cột; thiếu cột "Kết thúc"; "Giá mỗi giờ" thay bằng "Giá"; tiêu đề viết hoa / thừa khoảng trắng / NFD; có thêm cột F, G dữ liệu | Sai thứ tự / thiếu / tên khác → `IMPORT_TEMPLATE_MISMATCH`; khác hoa thường, khoảng trắng, NFD → hợp lệ; cột sau E bị bỏ qua | `imports.reader.test.ts` | Pass |
| TC-B20 | design 3.6 (rels) | Unit | `Target` của `workbook.xml.rels` trỏ `../../x.xml`, `/etc/x`, ra ngoài `xl/` | 422 `IMPORT_TEMPLATE_MISMATCH`; không đọc entry ngoài `xl/` | `imports.reader.test.ts` | Pass |
| TC-B21 | AC-02.3, BR-02 (số dòng, biên) | Unit | Sân con: 50 và 51 dòng; bảng giá: 2.000 và 2.001 dòng có dữ liệu; 3.000 dòng trống hoàn toàn xen kẽ | 50 / 2.000 đọc được; 51 / 2.001 → 422 `IMPORT_TOO_MANY_ROWS` ("File có quá nhiều dòng (tối đa 50 sân con, 2.000 khung giá)"); dòng trống không tính | `imports.reader.test.ts` | Pass |
| TC-B22 | AC-05.3, design 3.6 (60.000 ô) | Unit | Sheet có 60.000 thẻ `<c>` và 60.001 thẻ `<c>` (ô trống / ô một ký tự, vài dòng); đếm số event `saxes` đã xử lý | 60.001 → 422 `IMPORT_TOO_MANY_ROWS`; dừng **sớm** (số event xử lý ≈ trần, không đọc hết file); < 100 ms | `imports.reader.test.ts` | Pass |
| TC-B23 | AC-02.3 (không dữ liệu) | Unit | Hai sheet chỉ có dòng tiêu đề; có dòng nhưng mọi ô A–E trống; ô chỉ có khoảng trắng | 422 `IMPORT_EMPTY` ("File không có dữ liệu để nhập") | `imports.reader.test.ts` | Pass |
| TC-B24 | AC-02.3, design 3.6 | Unit | UTF-8 sai (byte `0xC3 0x28`); XML không đóng thẻ; entity không định nghĩa `&nbsp;`; XML rỗng; BOM lạ | 422 `IMPORT_UNREADABLE` (không 500, không ném lỗi không bắt) | `imports.reader.test.ts` | Pass |
| TC-B25 | BR-10 (10 giây) | Unit | `signal` đã huỷ trước khi đọc; huỷ giữa chừng khi đang phân tích file lớn; đồng hồ giả qua 10 giây | 422 `IMPORT_UNREADABLE` (log `TIMEOUT`); không còn timer / listener treo (`process._getActiveHandles` không tăng) | `imports.reader.test.ts` | Pass |
| TC-B26 | AC-05.3 (chuỗi dài) | Unit | Shared string 32.767 và 32.768 ký tự; ô 1.001 ký tự | 32.768 → 422 `IMPORT_UNREADABLE`; 32.767 vào bước kiểm ô → "Ô quá dài (tối đa 1.000 ký tự)" (TC-A15) | `imports.reader.test.ts` | Pass |
| TC-B27 | design 3.6 (tương thích) | Unit | Strict OOXML (namespace `purl.oclc.org`); tiền tố `x:c`; ô không có `r`; dòng không có `r`; dòng ẩn `hidden="1"`; ô cuối dòng thiếu | Đọc đúng; dòng ẩn **vẫn đọc**; vị trí ô theo thứ tự khi thiếu `r`; số dòng báo lỗi là số dòng Excel | `imports.reader.test.ts` | Pass |
| TC-B28 | BR-02 (không ghi đĩa) | Unit | Đọc mọi file độc của B02..B26 (và file hợp lệ) với spy `fs`, `os.tmpdir()` đếm file trước / sau, cwd đếm file trước / sau | Không có file nào được tạo / ghi; không có `tmp` / `unzipper` / `fstream` được nạp | `imports.reader.test.ts` | Pass |
| TC-B29 | BR-10 (nhả vòng lặp) | Unit | Đọc F-MAX; chạy `setInterval(…, 10)` ghi độ trễ lớn nhất | Trễ lớn nhất < 100 ms (phân tích theo khúc 256 KB, `setImmediate` giữa các khúc); đọc xong < 500 ms | `imports.reader.test.ts` | Pass |
| TC-B30 | T-2 (đường dẫn sheet) | Unit | `Target` = `sharedStrings.xml`, `worksheets/sub/sheet2.xml`, `worksheets/sheet2.txt`, `workbook.xml`; `Target` có `..` nhưng về đúng `xl/worksheets/` | 4 ca đầu 422 `IMPORT_TEMPLATE_MISMATCH`; ca cuối đọc được | `imports.reader.test.ts` | Pass |
| TC-B31 | review 8 (`<row r>` tăng ngặt) | Unit | `r` trùng (3, 3), lùi (4, 3), bằng dòng tiêu đề (1); `r` cách quãng tăng dần (2, 5, 9) | 3 ca đầu 422 `IMPORT_UNREADABLE`; ca cuối đọc được | `imports.reader.test.ts` | Pass |

### C. Kiểm dòng, kế hoạch, cảnh báo (`imports.plan.ts`) (Unit; BR-04..BR-07, AC-02.1, AC-02.2, AC-03.x)

Trạng thái DB giả (không DB): V7 như "Dữ liệu dùng chung"; hàm thuần `buildPlan(parsed, state)`.

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-C01 | AC-02.1 | Unit | F-OK với V7 | `errors` rỗng; `courtsCreated = 1`, `courtsReplaced = 2` (Sân 1, Sân 3), `rulesWritten = 28`, `courtsUnchanged = 1`; theo Câu hỏi 2 | `imports.plan.test.ts` | Pass |
| TC-C02 | AC-02.1 (danh sách theo sân) | Unit | Như C01 | Sân 1: `REPLACE`, `ruleCountBefore 21`, `ruleCountAfter 14`; Sân 3: `NEW`, `ruleCountAfter 14`, sport "Pickleball"; Sân 2: `UNCHANGED`; sắp theo tên `vi` numeric ("Sân 2" trước "Sân 10"); `pricePerHour` là chuỗi Decimal | `imports.plan.test.ts` | Pass |
| TC-C03 | AC-02.2 (khoảng trống giá) | Unit | Sân 3, Chủ nhật chỉ có `06:00 – 21:00` | Cảnh báo `PRICE_GAP` "Sân 3 – Chủ nhật: Chưa có giá 21:00 – 23:00" (theo giờ mở cửa hiện tại); `days[].gaps` có `21:00 – 23:00`; không lỗi | `imports.plan.test.ts` | Pass |
| TC-C04 | AC-02.2 (ngày bị trống) | Unit | Sân 1 hiện có khung Thứ 7; file có dòng của Sân 1 nhưng **không** có dòng Thứ 7 | Cảnh báo `DAY_EMPTIED` "Sân 1 – Thứ 7: sẽ không còn khung giá nào"; ngày vốn đã trống và vẫn trống → **không** có `DAY_EMPTIED` | `imports.plan.test.ts` | Pass |
| TC-C05 | AC-02.2, pricing BR-11 | Unit | Sân 1 `isActive=false` bị thay giá; cụm `isActive=false` | Cảnh báo `COURT_INACTIVE` ("Sân đang ngừng nhận đơn") và `VENUE_INACTIVE`; không lỗi, vẫn có `previewId` | `imports.plan.test.ts` | Pass |
| TC-C06 | AC-02.2, pricing BR-08 | Unit | Sân 1 có 5 đơn sắp tới (`courtBookingCounts`); sân NEW; sân UNCHANGED có đơn | `UPCOMING_BOOKINGS` "Sân 1 có 5 đơn sắp tới, giữ nguyên giá đã đặt" chỉ cho sân bị **thay**; sân NEW không có; sân UNCHANGED không cảnh báo; đơn đã huỷ / quá khứ không đếm (xem TC-G14) | `imports.plan.test.ts` | Pass |
| TC-C07 | AC-02.2 (không chặn) | Unit | File chỉ có cảnh báo (cả 5 loại cùng lúc) | `errors` rỗng, `warnings` đủ, `previewId` hợp lệ (xác nhận được) | `imports.plan.test.ts` | Pass |
| TC-C08 | AC-03.4 (chồng, báo cả hai) | Unit | Sân 1, Thứ 2: dòng 5 `06:00 – 17:00`, dòng 9 `16:00 – 20:00` | Dòng 5: "Khung giờ bị chồng với dòng 9"; dòng 9: "Khung giờ bị chồng với dòng 5"; cột "Bắt đầu" hoặc "Kết thúc"; **cả hai** dòng đều có lỗi | `imports.plan.test.ts` | Pass |
| TC-C09 | AC-03.4, design 3.6 (mọi cặp) | Unit | 3 khung chồng đôi một (A∩B, B∩C, A∩C); khung dài chứa khung ngắn; 2 dòng **giống hệt**; cùng giờ nhưng khác sân / khác thứ | Mỗi dòng nêu **mọi** dòng chồng với nó (đủ mọi cặp, không dừng ở cặp đầu); hai dòng giống hệt là chồng; khác sân / khác thứ không chồng | `imports.plan.test.ts` | Pass |
| TC-C10 | AC-03.4 (kề nhau) | Unit | `06:00 – 17:00` và `17:00 – 23:00` cùng sân + ngày; `22:00 – 24:00` + `00:00` | Hợp lệ (`overlaps` dùng `[start, end)`) | `imports.plan.test.ts` | Pass |
| TC-C11 | BR-06 (48 khung / ngày) | Unit | Sân 1, Thứ 2: 48 khung 30 phút (24 giờ mở cửa `00:00 – 24:00`); 49 khung (cụm 24/7 bị chia nhỏ) | 48 hợp lệ; 49 → `rulesMax` trên **mọi** dòng của ngày đó | `imports.plan.test.ts` | Pass |
| TC-C12 | AC-03.3 (giờ mở cửa) | Unit | Cụm `06:00 – 23:00`: `05:00 – 07:00`, `22:00 – 24:00`, `06:00 – 23:30`, `06:00 – 23:00`, `06:30 – 22:30`; cụm `00:00 – 24:00` nhận `00:00 – 24:00` | Ba dòng đầu: "Khung giờ phải nằm trong giờ mở cửa 06:00 – 23:00"; hai dòng sau hợp lệ; cụm 24/7 hợp lệ | `imports.plan.test.ts` | Pass |
| TC-C13 | AC-03.3, BR-06, Q6 | Unit | Khung có sẵn trong DB của Sân 1 là `05:00 – 07:00` (ngoài giờ) xuất ra file mẫu rồi nhập lại; sân khác có dòng hợp lệ | Sân 1: lỗi dòng giờ mở cửa; **sân không có dòng nào** thì bỏ qua, không lỗi dù DB có khung ngoài giờ (BR-07 giữ nguyên) | `imports.plan.test.ts` | Pass |
| TC-C14 | AC-03.4 (tên trùng trong file) | Unit | Sheet "Sân con": dòng 3 `Sân 3`, dòng 4 `sân 3 `; NFD `Sân 3`; `SÂN 3` | Cả hai dòng: "Tên sân con bị trùng với dòng 4" / "… với dòng 3" (NFC, trim, không phân biệt hoa thường); không báo cặp với chính nó | `imports.plan.test.ts` | Pass |
| TC-C15 | TL-5 (tên khác dấu trong file) | Unit | Dòng `Sân 3` và `San 3`; `Sân Đức` và `San Duc` | Trùng theo `foldKey` (khớp `utf8mb4_unicode_ci`) → cả hai báo trùng | `imports.plan.test.ts` | Pass |
| TC-C16 | TL-5 (gần trùng với DB) | Unit | Sân con `San 1` (khác dấu với "Sân 1" trong DB); `SÂN 1` (chỉ khác hoa thường); `Sân 1 ` (thừa khoảng trắng) | `San 1` → "Tên sân con gần trùng với 'Sân 1' đã có trong cụm, hãy ghi đúng tên" và **không** tự ghép vào Sân 1; `SÂN 1` / `Sân 1 ` khớp bằng `nameKey` → `UNCHANGED`, không lỗi | `imports.plan.test.ts` | Pass |
| TC-C17 | AC-03.5, BR-04 (khác môn) | Unit | Sheet "Sân con": "Sân 1" môn "Cầu lông" (DB: Pickleball); "Sân 1" môn "pickleball" (chữ thường) | Môn khác → "Sân con đã có với môn Pickleball; đổi môn ở trang Cụm sân"; cùng môn (không phân biệt hoa thường) → "không đổi", không lỗi | `imports.plan.test.ts` | Pass |
| TC-C18 | AC-03.2, BR-04 (môn) | Unit | Sân mới môn "Tenis" (không có); môn "Bóng đá mini" (ngừng); môn "CẦU LÔNG" (chữ hoa); sân **đã có** (khớp) cùng môn mà môn đã ngừng | "Không tìm thấy môn 'Tenis'"; "Môn này đang ngừng hoạt động"; "CẦU LÔNG" hợp lệ; sân đã có + môn ngừng cùng môn → không lỗi (chỉ sân **mới** cần môn đang hoạt động); không tạo môn mới | `imports.plan.test.ts` | Pass |
| TC-C19 | AC-03.5, BR-05 | Unit | Bảng giá ghi "Sân 9" không có trong cụm và không có ở sheet "Sân con"; "Sân 3" có ở sheet "Sân con" | Sân 9 → "Không tìm thấy sân con 'Sân 9' trong cụm hoặc trong sheet Sân con"; Sân 3 hợp lệ | `imports.plan.test.ts` | Pass |
| TC-C20 | design 3.6 (không lỗi dây chuyền) | Unit | Sân mới "Sân 3" có dòng lỗi ở sheet "Sân con" (môn "Tenis"); các dòng giá của "Sân 3" hợp lệ | Chỉ báo lỗi ở sheet "Sân con"; các dòng giá của "Sân 3" **không** báo "Không tìm thấy sân con" | `imports.plan.test.ts` | Pass |
| TC-C21 | BR-05 (dòng ví dụ) | Unit | Tên `Sân ví dụ – xoá dòng này` còn ở sheet "Sân con" và ở sheet "Bảng giá" | Cả hai dòng: "Dòng ví dụ, vui lòng xoá trước khi nhập"; không tạo sân con | `imports.plan.test.ts` | Pass |
| TC-C22 | BR-01, BR-05 (khoá theo cụm) | Unit | Bảng giá ghi sân có ở **cụm khác** (không có ở V7); sân con tên trùng ở cụm khác | Báo "Không tìm thấy sân con…"; sân tên trùng cụm khác vẫn là sân **mới** của V7 (khoá `venueId` + tên) | `imports.plan.test.ts` | Pass |
| TC-C23 | AC-03.1 (báo mọi lỗi) | Unit | F-ERR: 6 lỗi trên 5 dòng (dòng 15 có 2 lỗi); thêm dòng 12 giá `5000` | `errors` có **đủ** 6 mục (không dừng ở lỗi đầu); `errorCount` = số **dòng** lỗi (5); mỗi mục có `sheet`, `row`, `column`, `message`; sắp theo sheet rồi dòng; dòng 15 liệt kê cả hai lỗi | `imports.plan.test.ts` | Pass |
| TC-C24 | BR-05 (500 lỗi) | Unit | 600 dòng, mỗi dòng 1 lỗi; 500 và 501 lỗi | 600: `errors.length = 500`, `errorsTruncated = 100`, `errorCount = 600`; 500: `errorsTruncated = 0`; 501: 500 + 1; số trong "và N lỗi khác" theo Câu hỏi 8 | `imports.plan.test.ts` | Pass |
| TC-C25 | BR-07 (thay cả 7 ngày) | Unit | Sân 1 có 21 khung 7 ngày; file có dòng của Sân 1 cho 5 ngày | `REPLACE`; `days` đủ 7 phần tử; 2 ngày không có dòng có `rules: []` (và `DAY_EMPTIED` ở ngày vốn có khung) | `imports.plan.test.ts` | Pass |
| TC-C26 | BR-07 (không dòng = giữ nguyên) | Unit | Sân 2 không có dòng nào trong sheet "Bảng giá"; Sân 2 cũng có ở sheet "Sân con" | `UNCHANGED`, không có `days`; bảng giá không bị xoá; không cảnh báo `DAY_EMPTIED` | `imports.plan.test.ts` | Pass |
| TC-C27 | TL-4 (nhập lại nguyên mẫu) | Unit | F-SAME (mọi sân + mọi khung); đổi thứ tự dòng; đổi 1 giá; giá `300000` so với DB `300000.00`; đổi khung `24:00` | Nguyên mẫu / đổi thứ tự dòng → mọi sân `UNCHANGED`, `NO_CHANGES`, `previewId: null`; đổi 1 giá → `REPLACE`; `Decimal` bằng nhau coi là giống; `24:00` so đúng | `imports.plan.test.ts` | Pass |
| TC-C28 | BR-04 (sân mới 0 khung) | Unit | "Sân 3" chỉ có ở sheet "Sân con", không có dòng giá | `NEW`, `ruleCountAfter = 0`; có cảnh báo "chưa có bảng giá" (một cảnh báo, `dayOfWeek: null`) theo Câu hỏi 3; vẫn xác nhận được | `imports.plan.test.ts` | Pass |
| TC-C29 | TL-11, AC-02.3 | Unit | File chỉ có sheet "Bảng giá" (đổi giá Sân 1); file chỉ có sheet "Sân con" (thêm Sân 3) | Cả hai hợp lệ: lần đầu `REPLACE` Sân 1; lần hai `NEW` Sân 3 (0 khung) | `imports.plan.test.ts` | Pass |
| TC-C30 | BR-05 (khớp tên sân ở sheet giá) | Unit | Sheet giá ghi `sân 1 `, `SÂN 1`, `Sân 1` (NFD) | Cùng khớp "Sân 1" (NFC, trim, không phân biệt hoa thường); `San 1` (khác dấu) → "gần trùng" như TC-C16 | `imports.plan.test.ts` | Pass |
| TC-C31 | BR-05 (ngày → số) | Unit | 7 dòng mỗi thứ | Ghi `dayOfWeek` 1..6 và 0 (Chủ nhật), khớp pricing BR-02 | `imports.plan.test.ts` | Pass |
| TC-C32 | design 3.5 (`planKey`) | Unit | Cùng đầu vào hai lần; đổi cảnh báo (thêm đơn, sân ngừng, cụm ngừng); đổi giờ mở cửa; thêm sân con; đổi môn của sân; đổi 1 khung của sân **bị thay**; đổi 1 khung của sân **không bị thay** | Cùng đầu vào → cùng khoá; đổi chỉ cảnh báo → **không đổi**; giờ mở cửa / thêm sân / đổi môn / đổi khung sân bị thay → **đổi**; đổi khung sân không bị thay → không đổi | `imports.plan.test.ts` | Pass |
| TC-C33 | BR-10 (hiệu năng thuần) | Unit | F-MAX (50 sân, 2.000 khung) | `buildPlan` < 200 ms; bộ nhớ không phình (không đệ quy sâu); kết quả đúng | `imports.plan.test.ts` | Pass |
| TC-C34 | TB-1 (giới hạn thông báo) | Unit | 12 khung cùng giờ cùng (sân, thứ) | 12 lỗi; mỗi thông báo liệt kê 5 dòng + "và 6 dòng khác" (< 80 ký tự) | `imports.plan.test.ts` | Pass |
| TC-C35 | TB-1 (nhóm quá 48 khung) | Unit | 2.000 khung cùng giờ cùng (sân, thứ) | Chỉ lỗi `rulesMax` trên 2.000 dòng, không có lỗi chồng; < 300 ms; JSON kế hoạch < 100 KB | `imports.plan.test.ts` | Pass |

### D. File mẫu (`imports.template.ts`) (Unit; BR-03, AC-01.x)

Ghi vào bộ đệm rồi giải nén XML thô **và** nạp lại bằng `exceljs` reader.

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-D01 | AC-01.1, BR-03 | Unit | File mẫu của V7; tên file | Đúng 3 sheet theo thứ tự "Hướng dẫn", "Sân con", "Bảng giá"; tiêu đề `Tên sân con | Môn` và `Sân con | Thứ | Bắt đầu | Kết thúc | Giá mỗi giờ (₫)`; tên file `mau-nhap_clb-pickleball-sao-mai.xlsx` | `imports.template.test.ts` | Pass |
| TC-D02 | AC-01.1, Q6 | Unit | V7 có thêm 1 sân **đang ngừng** | Sheet "Sân con": "Sân 1", "Sân 2", sân ngừng + môn (sắp `Intl.Collator("vi", { numeric: true })`); sheet "Bảng giá": mọi khung, sắp sân → Thứ 2..Chủ nhật → giờ bắt đầu; số dòng = tổng khung | `imports.template.test.ts` | Pass |
| TC-D03 | AC-01.2 (danh sách chọn) | Unit | `dataValidations` trong XML | "Môn" tham chiếu `'Hướng dẫn'!$F$2:$F$<n>` (môn đang hoạt động); "Thứ" = `Thứ 2,…,Chủ nhật`; "Sân con" (Bảng giá) = `'Sân con'!$A$2:$A$51`; nếu exceljs không ghi được thì phương án dự phòng (design 3.3) | `imports.template.test.ts` | Pass |
| TC-D04 | AC-01.2 (kiểu ô) | Unit | numFmt, kiểu ô, dòng 1 | Cột C, D định dạng `@` (chữ), ghi `24:00` giữ nguyên; cột E số, numFmt `#,##0 "₫"`; dòng 1 in đậm và cố định; giờ là **chữ** `HH:mm` (không số serial) | `imports.template.test.ts` | Pass |
| TC-D05 | AC-01.2 (hướng dẫn) | Unit | Sheet "Hướng dẫn" | Có quy tắc BR-04..BR-07 tiếng Việt; câu nguyên văn "Xoá hết dòng của một sân con trong sheet Bảng giá = **giữ nguyên** bảng giá của sân đó, không phải xoá"; tên cụm, giờ mở cửa `06:00 – 23:00`, "Tạo lúc 05/12/2026 10:00"; cột F là môn đang hoạt động (không có "Bóng đá mini") | `imports.template.test.ts` | Pass |
| TC-D06 | AC-01.3 (chống công thức độc) | Unit | Tên sân / môn / cụm = fixture "độc"; quét **mọi** part XML | Không có `<f`, không `t="str"`, không `<hyperlinks`, không `TargetMode="External"`; mọi chữ là `t="inlineStr"`; nạp lại bằng reader: ô `ValueType.String` bằng **đúng** chuỗi gốc (kể cả `\t`, `\r`, dấu cách đầu, `'`) | `imports.template.test.ts` | Pass |
| TC-D07 | AC-01.4 | Unit | Cụm chưa có sân con | Mỗi sheet 1 dòng ví dụ (`Sân ví dụ – xoá dòng này`) có đánh dấu "Dòng ví dụ – xoá trước khi nhập"; đọc lại bằng `xlsxReader` + `buildPlan` → lỗi "Dòng ví dụ, vui lòng xoá trước khi nhập" ở cả 2 sheet (xem Câu hỏi 13) | `imports.template.test.ts` | Pass |
| TC-D08 | design 7 (vòng tròn ghi – đọc) | Unit | File mẫu của V7 (có khung `24:00`, sân ngừng, tên có dấu NFD, 21 + 14 khung) → `xlsxReader` → `buildPlan` | `errors` rỗng và **mọi sân `UNCHANGED`**, `NO_CHANGES` (nhập lại nguyên mẫu không đổi gì) | `imports.template.test.ts` | Pass |
| TC-D09 | AC-03.3, Q6 | Unit | DB có khung `05:00 – 07:00` ngoài giờ; xuất mẫu rồi đọc lại | Nhập lại báo lỗi AC-03.3 cho đúng dòng đó (hệ quả đã chấp nhận ở Q6); sheet "Hướng dẫn" có nhắc | `imports.template.test.ts` | Pass |
| TC-D10 | Rủi ro "mẫu xuất rồi không nhập lại được" | Unit | Cụm 51 sân con; cụm 2.001 khung | Mẫu vẫn tạo được; nhập lại nguyên mẫu → `IMPORT_TOO_MANY_ROWS`; sheet "Hướng dẫn" nêu cách xoá sân không cần sửa | `imports.template.test.ts` | Pass |
| TC-D11 | Bảo mật | Unit | Tên sân chứa `\u0000`, `\u0008`, `]]>`, `<`, `&`, chuỗi 32.768 ký tự; cụm khác (không phải `venueId`) | Ký tự điều khiển bị bỏ, `& < >` escape, file vẫn nạp được; **không** có dữ liệu cụm khác | `imports.template.test.ts` | Pass |

### E. Store, khoá đọc, limiter (Unit; BR-08, BR-10, AC-04.5, AC-05.4)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-E01 | AC-04.5, BR-08 | Unit | `take(id, userId)` gọi 2 lần **cùng tick** (không `await` giữa) | Lần 1 lấy được (`READY → IN_FLIGHT`); lần 2 → `IMPORT_IN_PROGRESS` | `imports.store.test.ts` | Pass |
| TC-E02 | AC-04.5, Q9 (30 phút) | Unit | Đồng hồ giả: `put`, `take` ở +29:59 và ở +30:00 (entry mới) | +29:59 lấy được; +30:00 coi là hết hạn (theo Câu hỏi 12) → `IMPORT_PREVIEW_EXPIRED`; `expiresAt` = `put` + 30 phút | `imports.store.test.ts` | Pass |
| TC-E03 | design 3.5 (không dò token) | Unit | `take` với id của người khác; id không có; id đã hết hạn; id đã xác nhận xong | Cả 4 → **cùng** một lỗi `IMPORT_PREVIEW_EXPIRED` (cùng thông báo); entry của người khác vẫn còn `READY` | `imports.store.test.ts` | Pass |
| TC-E04 | AC-02.4, design 3.4 | Unit | Cùng tài khoản `put` lần 2 (cụm khác hoặc cùng cụm) | Bản cũ bị xoá (chỉ giữ bản mới nhất); tài khoản khác không bị ảnh hưởng | `imports.store.test.ts` | Pass |
| TC-E05 | design 3.5 (trần 50) | Unit | 51 tài khoản `put` | Bản cũ nhất bị bỏ, còn 50 entry; entry `IN_FLIGHT` không bị bỏ nhầm | `imports.store.test.ts` | Pass |
| TC-E06 | design 3.5 (trả / xoá) | Unit | `release` sau 503 / 500; xoá sau thành công và sau `IMPORT_STALE` | Sau 503 / 500: `READY`, lấy lại được khi còn hạn; sau thành công / STALE: không còn | `imports.store.test.ts` | Pass |
| TC-E07 | design 3.5 (dọn rác) | Unit | Đồng hồ giả qua 1 phút với entry hết hạn; kiểm `setInterval(…).unref()` | Entry hết hạn bị dọn; timer `unref` (không giữ tiến trình sống) | `imports.store.test.ts` | Pass |
| TC-E08 | design 3.5 (`previewId`) | Unit | Sinh 10.000 id | Đúng 22 ký tự `[A-Za-z0-9_-]`, không trùng, từ `randomBytes(16)` (không `Math.random`) | `imports.store.test.ts` | Pass |
| TC-E09 | BR-10, TL-8 | Unit | `importLock`: user 1 vào 2 lần; user 1 và 2 đang chạy, user 3 vào; user 1 đang chạy mà vào lại khi hệ thống đầy; nhả ở 200, 4xx, 500, client ngắt **trước** khi tới khoá | Cùng user lần 2 → 429 `IMPORT_IN_PROGRESS` ("Đang đọc một file khác, vui lòng chờ"); user thứ 3 → 503 `SERVER_BUSY`; user đang chạy vào lại → `IMPORT_IN_PROGRESS` (kiểm tài khoản trước trần hệ thống); mọi trường hợp nhả đúng 1 lần, request đóng trước khi tới khoá thì không lấy khoá | `imports.lock.test.ts` | Pass |
| TC-E10 | AC-05.4, TL-7 | Unit | `keyGenerator`; `message`; `relaxedLimit(20)` ở `NODE_ENV=test`, `E2E_RELAX_RATE_LIMIT=1`, production | Khoá `excel-import:user:<id>` (không dùng IP, hai IP cùng tài khoản dùng chung lượt); message "Bạn thao tác quá nhanh, vui lòng thử lại sau 15 phút", mã `TOO_MANY_REQUESTS`; test: 1000, E2E: 1000 (×50), production: 20 | `imports.rateLimit.test.ts`, `rateLimitRelax.test.ts` | Pass |

### F. Quyền và tài khoản demo (Int; BR-01, BR-10, AC-05.1, AC-05.2)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-F01 | AC-05.1 (chưa đăng nhập) | Int | Cả 3 route không cookie; cookie hỏng; token đã bị tăng `tokenVersion` | 401 (`UNAUTHORIZED` / `SESSION_EXPIRED`), JSON `{ error: { code, message } }`, `Cache-Control: no-store`; không đọc body | `imports.authz.int` | Pass |
| TC-F02 | AC-05.1, BR-01 (khách) | Int | K1 gọi template, preview (body 5 MB + `Content-Type` xlsx), confirm | 403 `FORBIDDEN` "Bạn không có quyền thực hiện thao tác này" cả 3; preview **không** trả 413 (không đọc body); spy `readXlsx` / `express.raw` không được gọi | `imports.authz.int` | Pass |
| TC-F03 | AC-05.1, BR-01 (nhân viên) | Int | NV (đã gán cụm V7) như TC-F02 | 403 như TC-F02; DB không đổi (đếm `courts`, `price_rules`) | `imports.authz.int` | Pass |
| TC-F04 | BR-01 (vai trò trước validate) | Int | K1 và NV với `venueId=abc`, `venueId=999999`, `previewId` sai định dạng, body sai MIME | Luôn 403 (không 400 / 404 / 413 / 415): người không có quyền không thấy schema, không biết cụm có tồn tại | `imports.authz.int` | Pass |
| TC-F05 | BR-10 (limiter sau vai trò) | Int | K1 gọi 30 lần; rồi QL-thường gọi 20 preview (limiter thật 20) | K1 luôn 403, không bao giờ 429; K1 không tiêu lượt của ai; QL-thường vẫn đủ 20 lượt | `imports.authz.int` | Pass |
| TC-F06 | BR-01 (đổi vai trò) | Int | QL-thường đăng nhập; Prisma đổi `role` → CUSTOMER; gọi lại bằng cookie cũ | 403 hoặc 401, không nhập được (vai trò đọc từ DB) | `imports.authz.int` | Pass |
| TC-F07 | AC-05.2, BR-10 (demo) | Int | QL-demo: template, preview F-OK, confirm với `previewId` hợp lệ; đếm `courts`, `price_rules` | Template 200; preview 200 có `previewId`; confirm → 403 `DEMO_ACCOUNT_READONLY` "Tài khoản demo chỉ xem trước được, không nhập dữ liệu"; DB không đổi; entry vẫn `READY` (không bị tiêu) | `imports.authz.int` | Pass |
| TC-F08 | BR-10 (guard trước limiter / validate) | Int | QL-demo confirm với `previewId` thiếu / sai định dạng / body lạ; QL-demo đã dùng hết lượt limiter nhỏ | Luôn **403 `DEMO_ACCOUNT_READONLY`** (không 400, không 429); guard không tiêu lượt limiter | `imports.authz.int` | Pass |
| TC-F09 | BR-10, people BR-12 + H-1 | Int | (a) Quản lý có email trong `DEMO_READONLY_EMAILS`; (b) Quản lý seed khi chế độ demo bật nhưng không trong danh sách (H-1); (c) QL-thường khi `DEMO_READONLY_EMAILS` có giá trị; (d) mọi Quản lý khi danh sách rỗng và chế độ demo tắt | (a)(b) bị chặn confirm; (c)(d) confirm bình thường 200 | `imports.authz.int` | Pass |
| TC-F10 | AC-05.2, F-OK | Int | Quản lý demo preview file có **lỗi** | Vẫn 200 với `errors` (xem trước không bị chặn theo vai trò demo) | `imports.authz.int` | Pass |
| TC-F11 | BR-08 (chỉ nhận `previewId`) | Int | confirm với `{ previewId, venueId: 9 }`, `{ previewId, courts: […] }`, `{ rows: […] }`, body mảng, không body; `previewId` là số / mảng / 21 và 23 ký tự / ký tự `+/=` | Mọi cái → 400 `BAD_REQUEST` ("Không nhập được, vui lòng thử lại"); không có đường nào nhận dữ liệu đã sửa từ trình duyệt | `imports.authz.int` | Pass |
| TC-F12 | BR-01 (phương thức) | Int | `GET /preview`, `PUT /confirm`, `DELETE /venues/:id/template`, `POST /venues/:id/template` | 404 hoặc 405, không ghi gì | `imports.authz.int` | Pass |
| TC-F13 | AC-05.1, design 3.5 | Int | QL-thường 2 gửi `previewId` của QL-thường 1 | 410 `IMPORT_PREVIEW_EXPIRED`; bản của QL-thường 1 **vẫn dùng được** sau đó | `imports.authz.int` | Pass |
| TC-F14 | Bảo mật (CORS), header | Int | Cả 3 route với `Origin: https://evil.example` + cookie QL-thường; mọi phản hồi lỗi | Không có `Access-Control-Allow-Origin` cho origin lạ kèm `Allow-Credentials: true`; mọi phản hồi (kể cả 400, 401, 403, 404, 410, 413, 415, 422, 429, 503) có `Cache-Control: no-store` | `imports.authz.int` | Pass |
| TC-F15 | AC-05.2, design 3.4 (`readOnly`) | Int | Preview F-OK và F-ERR bằng QL-demo (email trong `DEMO_READONLY_EMAILS`), QL-thường, và khi danh sách rỗng + chế độ demo tắt | `data.readOnly === true` cho QL-demo (kể cả khi file có lỗi dòng, `previewId: null`); `false` cho QL-thường và khi tắt demo; xem trước vẫn 200 | `imports.authz.int` | Pass |

### G. Tải mẫu và xem trước (Int; AC-01.x, AC-02.x, AC-03.x, AC-05.3)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-G01 | AC-02.1, BR-08 | Int | QL-thường preview F-OK vào V7; đếm `courts`, `price_rules`, `MAX(updated_at)` trước / sau | 200 đúng JSON (design 3.4): `summary`, `courts`, `warnings`, `previewId` 22 ký tự, `expiresAt` = now + 30 phút; **DB không đổi**; không `INSERT` / `UPDATE` / `DELETE` / `FOR UPDATE` trong log SQL | `imports.preview.int` | Pass |
| TC-G02 | AC-01.1, AC-01.2 | Int | `GET .../template` V7 | 200; `Content-Type` xlsx; `Content-Disposition: attachment; filename="mau-nhap_clb-pickleball-sao-mai.xlsx"; filename*=UTF-8''…`; `Cache-Control: no-store, no-transform`; `Content-Length` = số byte thật; mở lại bằng `exceljs` đọc được; slug có ký tự bẩn không lọt vào header | `imports.preview.int` | Pass |
| TC-G03 | AC-01.5, AC-05.1 | Int | template và preview với `venueId=999999`; `0`, `-1`, `abc`, `1.5`, `99999999999`, `1e3` | 999999: 404 `VENUE_NOT_FOUND` "Không tìm thấy cụm sân"; còn lại 400 `BAD_REQUEST` (preview không đọc body khi tham số sai) | `imports.preview.int` | Pass |
| TC-G04 | AC-02.3, BR-02 (1 MB biên) | Int | Body 1.048.576 byte (xlsx hợp lệ đệm cuối); +1 byte; `Content-Length` khai 2 MB; **chunked** không `Content-Length` gửi 2 MB; 5 MB | Đúng 1 MiB: chấp nhận (không 413); +1, 2 MB, 5 MB (cả `Content-Length` và chunked) → 413 `IMPORT_FILE_TOO_LARGE` ("File quá lớn (tối đa 1 MB)"); body không ghi ra đĩa | `imports.preview.int` | Pass |
| TC-G05 | AC-02.3 (MIME sai) | Int | `Content-Type`: `text/csv`, `application/json`, `application/octet-stream`, `application/vnd.ms-excel`, `application/vnd.ms-excel.sheet.macroEnabled.12`, `multipart/form-data`, không có | 415 `IMPORT_NOT_XLSX` ("Chỉ nhận file .xlsx theo mẫu"); body không được đọc | `imports.preview.int` | Pass |
| TC-G06 | AC-02.3 (MIME đúng, nội dung sai) | Int | MIME xlsx nhưng nội dung: CSV, PNG, `.xls` (CFB), docx, zip hỏng, file chỉ có sheet "Hướng dẫn", hai sheet rỗng, 51 sân con, 2.001 khung | 415 / 422 đúng mã theo TC-B02..B23; thông báo tiếng Việt đúng bảng design 3.7; không hiện mã HTTP / mã `IMPORT_*` trong `message` | `imports.preview.int` | Pass |
| TC-G07 | AC-05.3 (file độc qua HTTP) | Int | Gửi lần lượt: zip bomb 30 MB nén, XXE `SYSTEM file:///etc/passwd`, `../../evil.txt`, `vbaProject.bin`, billion laughs, 11 sheet, 60.001 ô, có mật khẩu (CFB); sau mỗi cái gọi `GET /api/health` và một API khác | Mỗi cái đúng mã (413 / 415 / 422); `/etc/passwd` / `root:` không có trong response; `/api/health` vẫn trả < 200 ms; không treo; không file mới trong thư mục tạm | `imports.preview.int` | Pass |
| TC-G08 | AC-03.1, TL-10 | Int | F-ERR (4 dòng lỗi, có "Bảng giá · Dòng 12 · giá `5000`") | HTTP **200**; `previewId: null`, `expiresAt: null`; `errors` đủ; `errorCount = 4`; thông điệp dòng 12: "Giá từ 10.000 ₫ đến 10.000.000 ₫ mỗi giờ, là bội số của 1.000 ₫"; **không** lưu vào store (confirm sau đó → 410) | `imports.preview.int` | Pass |
| TC-G09 | AC-02.1 (không đổi), TL-4 | Int | Tải mẫu V7 rồi preview chính file đó | 200, `previewId: null`, `summary` mọi số 0 trừ `courtsUnchanged`, `errors` rỗng; log `NO_CHANGES` | `imports.preview.int` | Pass |
| TC-G10 | AC-02.4, design 3.4 | Int | QL-thường preview lần 1 (id1), lần 2 (id2) | confirm id1 → 410; confirm id2 → 200; bản của QL-thường 2 không bị ảnh hưởng | `imports.preview.int` | Pass |
| TC-G11 | BR-01 (cụm ngừng) | Int | V7 `isActive=false`; preview F-OK | 200 có `VENUE_INACTIVE`; vẫn có `previewId` | `imports.preview.int` | Pass |
| TC-G12 | AC-01.1, AC-02.1 (vòng tròn qua HTTP) | Int | Tải mẫu → sửa 1 giá bằng `exceljs` → preview | Tóm tắt "thay 1 sân con" đúng; `ruleCountBefore` / `After` đúng | `imports.preview.int` | Pass |
| TC-G13 | BR-01, BR-04 (khoá theo cụm) | Int | Cụm V8 khác có "Sân 1" riêng; preview file của V7 vào V8 | Sân tên trùng ở V8 được khớp theo `venueId` của V8, không đụng V7 | `imports.preview.int` | Pass |
| TC-G14 | AC-02.2 (đơn sắp tới) | Int | Sân 1: 5 đơn `PENDING` / `CONFIRMED` tương lai, 2 đơn `CANCELLED` tương lai, 3 đơn quá khứ, 1 đơn `CHECKED_IN` hôm nay (đã qua) | `UPCOMING_BOOKINGS` = "Sân 1 có 5 đơn sắp tới, giữ nguyên giá đã đặt"; đếm theo `now` truyền vào | `imports.preview.int` | Pass |
| TC-G15 | BR-10 (10 giây) | Int | Factory `timeoutMs` nhỏ + file lớn | 422 `IMPORT_UNREADABLE` ("Không đọc được file…"); khoá đọc đã nhả; log `TIMEOUT` | `imports.preview.int` | Pass |
| TC-G16 | BR-02 (không lưu file) | Int | Đếm file trong `os.tmpdir()` và thư mục làm việc trước / sau mỗi preview (cả lỗi) | Không có file mới | `imports.preview.int` | Pass |

### H. Xác nhận nhập (Int; AC-04.x, BR-07, BR-08, BR-09)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-H01 | AC-04.1, BR-07 | Int | QL-thường preview F-OK rồi confirm | 200 `{ venueId, courtsCreated: 1, courtsReplaced: 2, rulesWritten: 28 }`; "Sân 3" tạo mới `isActive=true`, môn Pickleball; Sân 1 có đúng 14 khung 7 ngày; Sân 3 14 khung; **Sân 2 giữ nguyên** (cùng id, cùng 14 khung, cùng giá) | `imports.confirm.int` | Pass |
| TC-H02 | BR-05 (tiền không qua Float) | Int | Giá `10000`, `300000`, `10000000`; đọc `price_per_hour` từ DB | Bằng đúng `Decimal`, không phần lẻ; so từng chữ số | `imports.confirm.int` | Pass |
| TC-H03 | AC-04.2, pricing BR-08 | Int | Sân 1 có đơn cũ (giá cũ `totalPrice`); sau nhập đặt đơn mới cùng khung qua `POST /api/bookings` | Đơn cũ giữ nguyên `totalPrice`; đơn mới tính theo giá mới; `GET` lưới giờ / báo giá của V7 phản ánh giá mới | `imports.confirm.int` | Pass |
| TC-H04 | BR-09 | Int | Spy `publishSlots` | Gọi đúng 1 lần `{ kind: "venue", venueId }` **sau** commit; không gọi khi 409 / 410 / 503 / rollback | `imports.confirm.int` | Pass |
| TC-H05 | AC-04.5 (dùng 1 lần) | Int | confirm 2 lần liên tiếp cùng `previewId` | Lần 2 → 410 `IMPORT_PREVIEW_EXPIRED` ("Bản xem trước đã hết hạn, vui lòng tải lại file"); số `courts` / `price_rules` không đổi sau lần 2 (không sân nhân đôi) | `imports.confirm.int` | Pass |
| TC-H06 | AC-04.5, Q9 | Int | Đồng hồ giả của store: confirm ở +29:59 và +30:00 | +29:59 → 200; +30:00 → 410; DB không đổi ở ca 410 | `imports.confirm.int` | Pass |
| TC-H07 | design 3.5 | Int | `previewId` đúng định dạng nhưng chưa từng có; sau khi khởi động lại store (xoá Map) | 410 (không 404 / 500) | `imports.confirm.int` | Pass |
| TC-H08 | AC-04.3 (thêm Sân 3) | Int | Sau preview, QL-thường 2 tạo "Sân 3" qua `POST /api/admin/venues/:id/courts`; QL-thường 1 confirm | 409 `IMPORT_STALE` ("Dữ liệu đã thay đổi từ lúc xem trước, vui lòng tải lại file để xem trước lần nữa"); **không ghi gì** (Sân 1 vẫn 21 khung); entry bị xoá → confirm lại → 410 | `imports.confirm.int` | Pass |
| TC-H09 | AC-04.3 (giờ mở cửa) | Int | Sau preview đổi giờ mở cửa V7 thành `07:00 – 22:00` (có / không có khung nằm ngoài giờ mới); confirm | 409 `IMPORT_STALE`; DB không đổi | `imports.confirm.int` | Pass |
| TC-H10 | TL-3 | Int | Sau preview: (a) sửa 1 khung của Sân 1 (sân **bị thay**); (b) sửa 1 khung của Sân 2 (sân **không bị thay**); confirm riêng từng ca | (a) 409 `IMPORT_STALE`; (b) vẫn 200 | `imports.confirm.int` | Pass |
| TC-H11 | AC-04.3 (đổi môn / ngừng môn) | Int | Sau preview: đổi môn Sân 1 sang Cầu lông (chỉ khi không đơn); ngừng môn Pickleball khi Sân 3 là sân mới | Ca 1: 409; ca 2: 409 (môn ngừng, `sports FOR SHARE`); DB không đổi | `imports.confirm.int` | Pass |
| TC-H12 | design 3.5 (chỉ cảnh báo đổi) | Int | Sau preview: khách đặt thêm 1 đơn vào Sân 1; ngừng Sân 2 (không bị thay); confirm | 200 (đơn đặt thêm / đổi trạng thái sân chỉ đổi **cảnh báo**, không nằm trong `planKey`); số "đơn sắp tới" ở kết quả không còn liên quan | `imports.confirm.int` | Pass |
| TC-H13 | design 3.5 bước 5 (P2002) | Int | Mock chèn "Sân 3" bằng kết nối riêng **giữa** bước dựng lại kế hoạch và `createMany` | 409 `IMPORT_STALE` (bắt P2002 `courts_venue_id_name_key`), rollback: không có khung nào bị xoá / chèn | `imports.confirm.int` | Pass |
| TC-H14 | TL-5 (tên khác dấu sau xem trước) | Int | Sau preview có người tạo sân "San 3" (khác dấu với "Sân 3" sắp thêm) | confirm → 409 `IMPORT_STALE` (kế hoạch dựng lại báo "gần trùng"); không tạo sân | `imports.confirm.int` | Pass |
| TC-H15 | BR-01 (cụm ngừng) | Int | V7 `isActive=false`; preview rồi confirm | 200, ghi bình thường (cụm ngừng vẫn nhập được, pricing BR-11) | `imports.confirm.int` | Pass |
| TC-H16 | design 3.5 bước 1 (cụm chưa có sân) | Int | Cụm V9 chưa có sân con; file thêm "Sân 1" + 7 ngày khung | Bỏ qua câu khoá `courts` (không `IN ()`), 200; có sân mới + khung | `imports.confirm.int` | Pass |
| TC-H17 | AC-04.1, BR-08 (file lớn nhất) | Int | F-MAX (50 sân mới, 2.000 khung; và 6 sân × 7 ngày thay giá) | Ghi đủ (đếm `courts`, `price_rules` đúng từng sân); response số đúng; nhiều lô `INSERT` (chia 2.000) | `imports.confirm.int` | Pass |
| TC-H18 | AC-04.1 (không đổi sân ngoài file) | Int | Sân 2 có `isActive=false`, tên / môn giữ; sân ngoài file | Không đổi tên, không đổi môn, không mở lại / ngừng, không xoá sân con nào (venues BR-07) | `imports.confirm.int` | Pass |
| TC-H19 | design 3.6 (một sân mới + môn so không phân biệt hoa) | Int | Sân mới môn "CẦU LÔNG"; xác nhận | Sân tạo với `sportId` của "Cầu lông" | `imports.confirm.int` | Pass |
| TC-H20 | AC-04.5 (hai tài khoản, hai bản) | Int | QL-thường 1 và 2 cùng preview file khác nhau cùng cụm; 1 confirm xong; 2 confirm | Lần 2 → 409 `IMPORT_STALE` (khoá `planKey` đổi do bảng giá bị thay); không ghi đè mù | `imports.confirm.int` | Pass |

### I. Song song, khoá, rollback (Int; AC-04.4, AC-04.5, AC-04.6, ADR-0001, ADR-0005)

Mọi TC kết thúc bằng `getDeadlockRetryCount() === 0`, trừ TC-I11 (cố ý gây deadlock).

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-I01 | AC-04.5 (bấm song song) | Int | `Promise.all` 2 confirm **cùng** `previewId`; lặp 20 lần (preview mới mỗi lần) | Đúng 1 × 200 và 1 × (409 `IMPORT_IN_PROGRESS` hoặc 410); DB ghi **một lần** (không nhân đôi sân / khung) | `imports.concurrency.int` | Pass |
| TC-I02 | AC-04.5 | Int | `Promise.all` 10 confirm cùng `previewId` | Đúng 1 × 200; 9 request còn lại 409 / 410; không 500 | `imports.concurrency.int` | Pass |
| TC-I03 | AC-04.6, ADR-0001, ADR-0005 | Int | Giữ một transaction đặt sân Sân 1 chưa commit (đã `FOR UPDATE`); bắt đầu confirm; sau đó commit đặt sân; rồi đặt thêm một đơn sau khi confirm xong | Confirm **chờ** khoá; đơn đặt trước nhận **giá cũ**, đơn đặt sau nhận **giá mới**; không 500, không 503, không deadlock | `imports.concurrency.int` | Pass |
| TC-I04 | AC-04.6 | Int | `Promise.all` confirm ∥ 5 `POST /api/bookings` vào Sân 1 (các khung khác nhau); lặp 10 lần | Mọi đơn có `totalPrice` bằng đúng **giá cũ hoặc giá mới** theo thứ tự khoá (không trộn); không 500; không đơn trùng giờ | `imports.concurrency.int` | Pass |
| TC-I05 | design 3.5 (thứ tự khoá) | Int | confirm ∥ `copy-courts` vào cùng sân đích; ∥ copy-courts từ sân bị thay; lặp 10 lần | Không deadlock (`getDeadlockRetryCount() === 0`); kết quả cuối nhất quán | `imports.concurrency.int` | Pass |
| TC-I06 | design 3.5 | Int | confirm ∥ `POST /venues/:id/courts` cùng tên mới "Sân 3" | Một bên thành công, bên kia 409 (`IMPORT_STALE` hoặc `COURT_NAME_TAKEN`); không 500; không có hai "Sân 3" | `imports.concurrency.int` | Pass |
| TC-I07 | pricing BR-13 | Int | confirm ∥ `PUT` sửa giá cùng sân (pricing) | Nối tiếp theo khoá: bảng giá cuối **thuần** từ một bên (không trộn nửa file nửa sửa tay); không deadlock | `imports.concurrency.int` | Pass |
| TC-I08 | design 3.5 | Int | confirm ∥ đổi giờ mở cửa cụm; ∥ ngừng môn của sân mới | Không deadlock; kết quả hoặc 200 hoặc 409 `IMPORT_STALE`; DB nhất quán | `imports.concurrency.int` | Pass |
| TC-I09 | design 3.5 (khoá theo cụm) | Int | Hai Quản lý confirm hai cụm khác nhau song song | Cả hai 200, không chờ lẫn nhau lâu (< 1 giây chênh) | `imports.concurrency.int` | Pass |
| TC-I10 | AC-04.4 (rollback) | Int | Mock `createRules` ném lỗi ở **lô cuối** (2.001 khung, lô 2.000) | 500 "Không nhập được, vui lòng thử lại"; `courts` và `price_rules` y nguyên (không sân mới, không khung bị xoá); entry về `READY`; bỏ mock → confirm lại 200 | `imports.rollback.int` | Pass |
| TC-I11 | AC-04.4, ADR-0005 (retry) | Int | Giả `ER_LOCK_DEADLOCK` (1213) lần 1 rồi thành công; giả 3 lần liên tiếp | Lần 1: tự thử lại và 200 (`getDeadlockRetryCount() === 1`, nhãn `import.confirm`); 3 lần liên tiếp: 503 `SERVER_BUSY` ("Máy chủ đang bận, vui lòng thử lại"), rollback, entry `READY` | `imports.rollback.int` | Pass |
| TC-I12 | AC-04.4 (hết hạn chờ khoá) | Int | Giả lỗi 1205 (`Lock wait timeout`) / Prisma `P2028` | 503 `SERVER_BUSY`, rollback hoàn toàn, entry `READY`; xác nhận lại sau khi hết giả → 200 | `imports.rollback.int` | Pass |
| TC-I13 | AC-04.5 (client ngắt) | Int | Client đóng kết nối ngay sau gửi confirm | Server vẫn hoàn tất **hoặc** rollback hoàn toàn (không dở dang); xác nhận lại không ghi lần 2 (410 nếu đã xong); khoá đọc / store không kẹt | `imports.rollback.int` | Pass |
| TC-I14 | ADR-0005 (thứ tự SQL) | Int | Ghi lại mọi câu SQL của confirm có sân | Thứ tự: `SELECT id FROM courts WHERE id IN (...) ORDER BY id FOR UPDATE` là câu **đầu tiên**; rồi `venues … FOR SHARE`; rồi `sports … ORDER BY id FOR SHARE`; `DELETE FROM price_rules WHERE id IN (...)` theo **khoá chính** (không `WHERE court_id`); `INSERT` theo lô | `imports.concurrency.int` | Pass |

### J. Giới hạn, log, hiệu năng, tĩnh (Int / Hiệu năng / Unit tĩnh; BR-10, AC-05.4, AC-05.5)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-J01 | AC-05.4, BR-10 | Int | Factory limiter `limit: 3`; QL-thường: preview, preview, confirm, preview | Lượt 4 → 429 `TOO_MANY_REQUESTS` "Bạn thao tác quá nhanh, vui lòng thử lại sau 15 phút" (xem trước + xác nhận **chung** một bộ đếm); QL-thường 2 không bị ảnh hưởng; template không tiêu lượt | `imports.limits.int` | Pass |
| TC-J02 | AC-05.4 (đếm mọi kết quả) | Int | `limit: 5`: 2 × 413, 1 × 415, 1 × 422, 1 × 409 | Lượt thứ 6 → 429 (lỗi cũng tiêu lượt, không có "thử vô hạn file độc") | `imports.limits.int` | Pass |
| TC-J03 | AC-05.4 (20 lượt thật) | Int | Cấu hình production giả (limiter 20) + 21 preview rẻ (file nhỏ) | Lượt 21 → 429; mức chung 300 / IP vẫn áp dụng | `imports.limits.int` | Pass |
| TC-J04 | BR-10 (1 file / tài khoản) | Int | 2 preview song song cùng tài khoản (file đọc chậm bằng factory) | 1 × 200, 1 × 429 `IMPORT_IN_PROGRESS` ("Đang đọc một file khác, vui lòng chờ"); xong rồi preview tiếp được (khoá nhả) | `imports.limits.int` | Pass |
| TC-J05 | TL-8 | Int | 3 tài khoản preview song song (đọc chậm) | 2 × 200 và 1 × 503 `SERVER_BUSY`; sau khi xong lại preview được | `imports.limits.int` | Pass |
| TC-J06 | AC-05.5 | Int | `captureLogs`: preview OK, confirm OK | Mỗi lần đúng **một** dòng `event: "excel_import"` có `phase`, `userId`, `venueId`, `bytes`, `courtRows`, `priceRows`, `errorRows`, `courtsCreated`, `courtsReplaced`, `rulesWritten`, `ms`, `result` (`OK`) | `imports.log.int` | Pass |
| TC-J07 | AC-05.5, BR-10 (không log nội dung) | Int | File có tên sân `CANARY-COURT-77`, môn `CANARY-SPORT-77`, giá `987000`; header `Content-Disposition: attachment; filename="CANARY-FILE-77.xlsx"` và `X-File-Name`; chạy preview OK, preview lỗi dòng, confirm, và các lỗi cấp file | Toàn bộ log (kể cả pino-http, log lỗi 4xx / 5xx) **không chứa** `CANARY-COURT-77`, `CANARY-SPORT-77`, `987000`, `CANARY-FILE-77`, `previewId`, email, nội dung `/etc/passwd`, mật khẩu, token | `imports.log.int` | Pass |
| TC-J08 | AC-05.5 (`result`) | Int | Mỗi tình huống một lần | `result` đúng: `OK`, `ROW_ERRORS`, `NO_CHANGES`, `NOT_XLSX`, `TOO_LARGE`, `UNREADABLE`, `TEMPLATE_MISMATCH`, `TOO_MANY_ROWS`, `EMPTY`, `TIMEOUT`, `STALE`, `EXPIRED`, `BUSY`, `ERROR`; `ms` là số ≥ 0 | `imports.log.int` | Pass |
| TC-J09 | BR-10 (500 lỗi nội bộ) | Int | Ép lỗi 500 trong service (ví dụ mock DB ném chuỗi chứa `CANARY-COURT-77`) | Response JSON `INTERNAL_ERROR` "Không nhập được, vui lòng thử lại" không lộ `stack` / SQL / chuỗi canary; log có `result: ERROR`, không canary | `imports.log.int` | Pass |
| TC-J10 | BR-08, BR-10 (thời gian khoá) | Hiệu năng | F-MAX: 50 sân + 2.000 khung; lặp 5 lần | Preview < 2 giây; confirm **giữ khoá < 2,5 giây** (đo từ câu khoá `courts` tới commit); số dòng đúng | `imports.perf.int.test.ts` | Pass (ghi chú 3) |
| TC-J11 | AC-05.3, BR-10 | Hiệu năng | Trong lúc preview bomb 30 MB, `GET /api/health` 10 lần song song; đo RSS | Mỗi lần < 200 ms; RSS tăng < 64 MB; request khác không bị 5xx | `imports.perf.int.test.ts` | Pass |
| TC-J12 | BR-10 (confirm lớn song song đặt sân) | Hiệu năng | confirm F-MAX ∥ 20 `POST /api/bookings` vào sân khác của cùng cụm | Không đơn nào nhận 503 do giữ khoá quá lâu; độ trễ đặt sân lớn nhất < 3 giây | `imports.perf.int.test.ts` | Pass |
| TC-J13 | design 7 (tĩnh) | Unit (tĩnh) | Quét `api/src` | Chỉ `xlsxReader.ts` import `fflate` / `saxes`; chỉ `xlsxWriter.ts` import `exceljs`; trong `admin-imports` không có `$queryRawUnsafe`, `$executeRawUnsafe`, `Prisma.raw`, `eval`, `new Function`, `multer`, `formidable`, `unzipper`, `tmp`; câu raw dùng tham số | `imports.static.test.ts` | Pass |
| TC-J14 | design 3.9, BR-10 | Unit (tĩnh) | `api/package.json`, lock, `npm audit --omit=dev` | `"fflate": "0.8.3"`, `"saxes": "6.0.0"` ghim chính xác (không `^`, `~`); `exceljs` vẫn `4.4.0`; `npm audit --omit=dev`: fflate + saxes **không thêm** lỗ hổng; số **high** (2) chỉ đến từ chuỗi `exceljs` → `unzipper` (advisory GHSA-2756-j7rr-9464, có sẵn trên `main`, chủ dự án đã chấp nhận – ADR-0019 mục "Xem lại 2026-12-08"); hiện 2 high + 5 moderate + 1 low; `exports.static.test.ts` chặn mã đọc bằng exceljs / import `unzipper`; `web/` không import `exceljs` / `fflate` / `saxes` ở `src/` | `imports.static.test.ts`, `exports.static.test.ts` (chặn exceljs đọc / unzipper) | Pass (ghi chú 1) |
| TC-J15 | BR-01, quy tắc bảo mật | Unit (tĩnh) | Quét `imports.routes.ts`, controller, service | Mọi route qua `requireAuth` + `requireRole(ADMIN)`; confirm có `validate(confirmSchema)` `.strict()`; `req.body` không truyền thẳng vào Prisma (chỉ `previewId` đã qua schema); thứ tự middleware đúng design 3.1; `noStore` đầu chuỗi | `imports.static.test.ts` | Pass |
| TC-J16 | design 4 | Unit (tĩnh) | `git diff main -- api/prisma` | Rỗng: không đổi schema, không migration | – | Pass (ghi chú 4) |
| TC-J17 | design 8 | Unit | `openapi.test.ts`; `npm run openapi`; Postman | Có 3 path; body preview `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` `format: binary`; template trả binary; có lỗi 400 / 401 / 403 / 404 / 409 / 410 / 413 / 415 / 422 / 429 / 503; `docs/api/openapi.json` đã cập nhật (`git diff` sau chạy lại rỗng); Postman có thư mục "Admin – Nhập Excel" (confirm dùng `{{previewId}}`) | `openapi.test.ts` | Pass |
| TC-J18 | design 3.9, TL-7 | Unit | `rateLimitRelax.test.ts` + chú thích `config/rateLimitRelax.ts` | Có limiter nhập Excel trong danh sách nới; limiter đăng nhập / đăng ký / huỷ hộ / xuất Excel **không** đổi | `rateLimitRelax.test.ts` | Pass |
| TC-J19 | BR-10, TB-2 (hạn gồm cả chờ body) | Int | `timeoutMs` 400 ms; gửi body chunked chậm (1 khúc / 100 ms, không kết thúc) | 422 `IMPORT_UNREADABLE`, `Connection: close`, trả lời < 1,5 s; khoá nhả (`lock.size` = 0); xem trước tiếp theo 200 | `imports.body.int.test.ts` | Pass |
| TC-J20 | review 4 (`drainThenFail`) | Int | Khách (403) gửi body chunked chậm, `Connection: close` | Nhận đủ JSON 403 sau ~2 s (DRAIN_MS), không ECONNRESET | `imports.body.int.test.ts` | Pass |
| TC-J21 | review 4 | Int | Khách (403), body ngắn kết thúc sau ~100 ms | Nhận đủ JSON 403 ngay (< 1 s), không chờ đủ DRAIN_MS | `imports.body.int.test.ts` | Pass |
| TC-J22 | T-3 | Int | Chưa đăng nhập (401), body chunked chậm | 401 trả ngay (< DRAIN_MS − 0,5 s), không rút body | `imports.body.int.test.ts` | Pass |
| TC-J23 | review 9 (`inflate: false`) | Int | `Content-Encoding: gzip` + body gzip | 415 `IMPORT_NOT_XLSX`; không có bản xem trước | `imports.body.int.test.ts` | Pass |
| TC-J24 | review 4 | Unit | `drainThenFail` với request giả (fake timers) | `next` đúng một lần ở cả 3 đường (xong / hết 2 s / ngắt); không còn timer, listener; 401 (không `user`) → `next` ngay | `imports.drain.test.ts` | Pass |

### K. Giao diện web (Component; BR-11, AC-01.5, AC-02.4, AC-02.5, AC-03.1, AC-04.x, AC-05.2)

`fetch` giả, timer giả. Mọi TC kiểm cả văn bản tiếng Việt đúng chữ trong requirements / Figma.

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-K01 | design 3.2 | Component | `uploadPreview(file)` | `fetch` POST tới `/api/admin/imports/venues/7/preview` với `body` = `File` (byte thô), `Content-Type` = XLSX MIME, `credentials: include`; **không** `FormData`; tên file không có trong URL / header | `api.test.ts` | Pass |
| TC-K02 | BR-11, design 5 (parity) | Component | `constants.ts` so với hằng số API | 1 MB, 50 sân con, 2.000 khung, 30 phút, 500 lỗi khớp `imports.messages.ts` / hằng số API | `constants.test.ts` | Pass |
| TC-K03 | BR-11, design 3.7 | Component | `errors.ts` với mọi `error.code` của bảng 3.7 | Mỗi mã → đúng câu tiếng Việt của bảng (kể cả "Đang nhập, vui lòng chờ" cho 409 `IMPORT_IN_PROGRESS` của confirm); mã lạ / 500 / lỗi mạng → "Không nhập được, vui lòng thử lại"; câu **không** chứa mã HTTP, `IMPORT_`, `Error`, `fetch` | `errors.test.ts` | Pass |
| TC-K04 | AC-02.5, BR-11 (a11y) | Component | `upload-zone` render idle | Có `<label>` "Chọn file" gắn `<input type="file" accept=".xlsx">`; Tab tới nút, Enter / Space mở hộp chọn; vùng bấm có chiều cao ≥ 44px (lớp `min-h-11`); gợi ý "Chỉ nhận file .xlsx theo mẫu · tối đa 1 MB" | `upload-zone.test.tsx` | Pass |
| TC-K05 | AC-02.5 (kéo thả) | Component | Kéo file vào / ra; thả 1 file; thả 2 file; thả thư mục | Kéo vào: viền `primary`, nền `muted`; thả 1 file → gọi xem trước; thả nhiều file → chỉ nhận 1 hoặc báo câu rõ (không crash) | `upload-zone.test.tsx` | Pass |
| TC-K06 | design 5.1 (kiểm sớm) | Component | File `.xls`, `.csv`, `.xlsm`, `.XLSX` (hoa), đúng 1.048.576 byte, 1.048.577 byte, file rỗng 0 byte | `.xls` / `.csv` / `.xlsm` → "Chỉ nhận file .xlsx theo mẫu"; 1 MiB + 1 → "File quá lớn (tối đa 1 MB)"; 0 byte → câu lỗi file; cả ca này **không** gọi API; `.XLSX` hoa và đúng 1 MiB → gọi API | `upload-zone.test.tsx` | Pass |
| TC-K07 | AC-02.4 | Component | Trạng thái `reading` | Hiện "Đang đọc file…", `aria-busy="true"`, input và nút "Chọn file" `disabled`, không chọn được file khác (theo Câu hỏi 1); skeleton gồm thẻ tóm tắt + 2 thẻ sân | `upload-zone.test.tsx`, `use-import.test.tsx` | Pass |
| TC-K08 | AC-02.4 | Component | Đã có xem trước, chọn file mới; request cũ trả muộn sau request mới | Bản cũ bị bỏ ngay khi chọn file mới; `AbortController` huỷ request cũ; kết quả muộn của request cũ **không** ghi đè state mới (race) | `use-import.test.tsx` | Pass |
| TC-K09 | design 5.1 (máy trạng thái) | Component | `use-import` | `idle → reading → fileError | preview(errors | noChange | ready) → confirming → done`; không có chuyển trạng thái ngoài sơ đồ; `done` về `idle` khi chọn file mới | `use-import.test.tsx` | Pass |
| TC-K10 | BR-11 (4 trạng thái cụm) | Component | `GET /api/admin/venues/:id`: đang tải; 500 rồi thử lại; 404; không có cụm nào; không có `venueId` | Đang tải: skeleton tên cụm + giờ mở cửa, bước 1–2 hiện nhưng khoá; lỗi: "Không tải được cụm sân" + "Thử lại" (bấm gọi lại, thành công thì thay); 404: "Không tìm thấy cụm sân" + link `/admin/venues`; không có cụm: "Chưa có cụm sân" + "Thêm cụm sân"; không `venueId`: `SelectField` "Cụm sân", bước 1–3 ẩn tới khi chọn | `import-page.test.tsx` | Pass |
| TC-K11 | BR-11 (trạng thái rỗng) | Component | Chưa chọn file | Hướng dẫn 3 bước (trạng thái rỗng), **không** có thanh xác nhận; `h1` "Nhập từ Excel", tên cụm, giờ mở cửa `06:00 – 23:00`; đúng **một** `h1` | `import-page.test.tsx` | Pass |
| TC-K12 | AC-02.3, AC-02.5 | Component | Lỗi cấp file: 413, 415, 422 ×4 mã, 429 (2 loại), 503 | Khung đỏ `role="alert"` với đúng câu từng mã (bảng 3.7); nút "Chọn file khác" (≥ 44px); **không** có bảng xem trước, **không** có thanh xác nhận; không hiện mã HTTP | `import-page.test.tsx` | Pass |
| TC-K13 | AC-03.1 | Component | `errorCount: 4`, 6 lỗi; `errorCount: 1` | Băng đỏ "Có 4 dòng lỗi, chưa nhập được. Sửa trong Excel rồi tải lại file" (số ít: "Có 1 dòng lỗi…"); mỗi lỗi "Bảng giá · Dòng 12 · Giá mỗi giờ: Giá từ 10.000 ₫ đến 10.000.000 ₫ mỗi giờ, là bội số của 1.000 ₫"; nhóm theo sheet, sắp theo dòng; dòng nhiều lỗi liệt kê đủ; nút "Xác nhận nhập" `disabled` / `aria-disabled`, chú thích "Sửa lỗi trong Excel rồi chọn file khác" | `row-error-list.test.tsx` | Pass |
| TC-K14 | BR-05 (500 lỗi) | Component | `errors.length = 500`, `errorsTruncated = 37` | Cuối danh sách "và 37 lỗi khác" (`caption`); không hiện khi `errorsTruncated = 0` | `row-error-list.test.tsx` | Pass |
| TC-K15 | AC-02.5 (bộ lọc) | Component | `FilterGroup`: Tất cả / Chỉ dòng lỗi / Chỉ cảnh báo | `role="radiogroup"`, mỗi ô `role="radio"`, mũi tên trái / phải đổi chọn; "Chỉ dòng lỗi" chỉ giữ lỗi; "Chỉ cảnh báo" chỉ giữ thẻ sân có cảnh báo; không có cảnh báo → "Không có cảnh báo"; chỉ lọc ở client (không gọi API) | `row-error-list.test.tsx` | Pass |
| TC-K16 | BR-11 (không thay đổi) | Component | `previewId: null`, không lỗi | `Alert` "File không có thay đổi nào so với dữ liệu hiện tại"; nút xác nhận khoá; chú thích đổi thành chính câu đó | `import-page.test.tsx` | Pass |
| TC-K17 | AC-02.1 | Component | `summary` F-OK | "Thêm 1 sân con · Thay bảng giá của 2 sân con (28 khung giá) · 1 sân con giữ nguyên"; 3 ô số (1 / 2 / 28); chỉ thêm sân → không vế "Thay bảng giá…"; không có "0 sân con" / "Thêm 0"; dòng "N cảnh báo · vẫn xác nhận được" khi có cảnh báo; nút "Xác nhận nhập" bật | `preview-summary.test.tsx` | Pass |
| TC-K18 | AC-02.1, AC-02.2 | Component | Thẻ sân Sân 1 (`REPLACE`), Sân 3 (`NEW`), Sân 2 (`UNCHANGED`) | Badge "Thay bảng giá" / "Mới" / "Không đổi"; "Pickleball · thay 21 khung bằng 14 khung" / "mới, 14 khung" / "không có dòng trong sheet Bảng giá, giữ nguyên bảng giá"; `WarningLine` (5 đơn sắp tới, "Chưa có giá 21:00 – 23:00"); "Xem 7 ngày" `aria-expanded`; `DayRow` mở khung giá; cột **Trước / Sau**; tiền `300.000 ₫`; khung `22:00 – 24:00` hiện đúng `24:00`; gap "Chưa có giá"; thẻ Không đổi không mở | `preview-court-card.test.tsx` | Pass |
| TC-K19 | BR-11 (định dạng) | Component | Quét `features/excel-import` | Tiền chỉ qua `formatVnd`, giờ chỉ qua `lib/format.ts`; không `Intl.NumberFormat` / `toLocaleString` trực tiếp; chạy lặp `TZ` khác nhau: "Bản xem trước hết hạn lúc HH:mm" luôn theo giờ VN (`expiresAt` UTC → VN) | `import-format.test.tsx` | Pass |
| TC-K20 | design 5.1 (hết hạn) | Component | Timer giả: còn 6 phút; còn 5 phút; còn 1 giây; hết hạn | Chú thích "Bản xem trước hết hạn lúc HH:mm" (≤ 5 phút đổi màu amber-800); hết hạn → bỏ bản xem trước, quay về bước 2, toast "Bản xem trước đã hết hạn, vui lòng tải lại file" | `confirm-bar.test.tsx` | Pass |
| TC-K21 | AC-04.1, ui-design (hộp thoại) | Component | Bấm "Xác nhận nhập" ở F-OK; ca chỉ thêm sân; ca chỉ thay giá | `AlertDialog` có **câu chính** "Thêm 1 sân con và thay bảng giá của 2 sân con? Đơn đã đặt giữ nguyên giá." và **câu phụ** "Thay bảng giá 7 ngày của Sân 1 và Sân 3. Sân 2 không đổi."; "Huỷ" đóng và trả focus về nút; Esc đóng; focus trap; biến thể câu cho ca khác theo Câu hỏi 14 | `confirm-dialog.test.tsx` | Pass |
| TC-K22 | AC-04.5 (single-flight) | Component | Bấm "Xác nhận nhập" 2 lần liên tiếp rất nhanh (trong hộp thoại và ngoài) | Đúng **1** request `POST /confirm`; nút khoá `aria-busy`, `ConfirmBar mode=busy` "Đang nhập…", 2 nút khoá | `use-import.test.tsx` | Pass |
| TC-K23 | AC-04.1, AC-04.2 | Component | confirm 200 `{ courtsCreated: 1, courtsReplaced: 2, rulesWritten: 28 }` | Khung xanh `role="status"` "Đã nhập: 1 sân con mới, bảng giá của 2 sân con" + "28 khung giá đã được ghi."; link "Xem bảng giá" → `/admin/pricing?venueId=7`; vùng tải lên về `idle`; `invalidateQueries` của `venues`, `pricing`, `courts` | `import-page.test.tsx` | Pass |
| TC-K24 | AC-04.3, AC-04.4, AC-05.2 | Component | confirm trả: 409 `IMPORT_STALE`; 410; 503; 500; lỗi mạng; 403 `DEMO_ACCOUNT_READONLY`; 403 `FORBIDDEN`; 401 | 409 / 410: toast câu theo mã, **bỏ** bản xem trước, về bước 2; 503: toast "Máy chủ đang bận, vui lòng thử lại" + "Thử lại", bản xem trước **giữ**; 500 / mạng: "Không nhập được, vui lòng thử lại" + "Thử lại"; demo: toast "Tài khoản demo chỉ xem trước được, không nhập dữ liệu"; `FORBIDDEN` → `router.refresh()`; 401 → `/login?next=<URL hiện tại>` | `use-import.test.tsx` | Pass |
| TC-K25 | AC-05.2, Q4 | Component | Quản lý demo (`isDemo`) với bản xem trước sẵn sàng | `Alert neutral` "Bản demo: chỉ xem trước" + "Tài khoản demo chỉ xem trước được, không nhập dữ liệu"; `ConfirmBar mode=demo`: nút "Xác nhận nhập" **vẫn hiện**, mờ, có icon khoá, `aria-describedby` trỏ chú thích "Bản demo: chỉ xem trước"; hành vi khi bấm theo Câu hỏi 9 | `confirm-bar.test.tsx` | Pass |
| TC-K26 | BR-11 (rời trang) | Component | Có bản xem trước chưa xác nhận: bấm "← Bảng giá"; bấm "Chọn file khác"; `beforeunload`; trạng thái lỗi / chưa có file / đã nhập xong | Hộp "Bạn chưa xác nhận nhập. Bỏ bản xem trước?" (Giữ / Bỏ); `useUnsavedChangesGuard(previewReady && !done)` chỉ bật ở trạng thái sẵn sàng; **không** hỏi ở idle, lỗi cấp file, lỗi dòng, đã nhập xong | `import-page.test.tsx` | Pass |
| TC-K27 | AC-01.5 | Component | "Tải file mẫu": thành công; 404; 500; thân zip cụt (thiếu EOCD) | Dùng `fetchXlsx` + `saveBlob`, tên `mau-nhap_<slug>.xlsx`; 404 → "Không tìm thấy cụm sân"; 500 / cụt → toast "Không tải được file mẫu, vui lòng thử lại" + "Thử lại" (bấm gọi lại) | `import-page.test.tsx` | Pass |
| TC-K28 | AC-02.5, BR-11 (a11y) | Component | Toàn trang ở mọi trạng thái | Input có label; nút chỉ có icon có `aria-label`; trạng thái lỗi không chỉ dựa vào màu (có icon + chữ); thứ tự Tab hợp lý (tải mẫu → chọn file → bộ lọc → thanh dưới); `role="alert"` / `status` đúng chỗ | `import-page.test.tsx` | Pass |
| TC-K29 | design 5 (nút mở màn) | Component | `/admin/pricing` và `/admin/venues/[id]` | Có nút / link "Nhập từ Excel" → `/admin/import?venueId=<cụm đang chọn>`; ở 375px nút nằm trong menu "…" của `/admin/pricing`; cạnh "Thêm sân con" ở chi tiết cụm; không thêm mục menu admin (Q2) | `pricing-toolbar.test.tsx`, `venue-detail.test.tsx` | Pass (ghi chú 2) |
| TC-K30 | design 5, quy tắc SEO | Component | `app/admin/import/page.tsx` | Server Component với `requireArea` (chỉ ADMIN), `metadata.title = "Nhập từ Excel"`; nằm dưới `/admin` nên `noindex`; `robots.ts` chặn `/admin`; **không** có trong `sitemap.ts` | `import-page.test.tsx`, `robots.test.ts` | Pass |
| TC-K31 | AC-05.2, design 3.4 (`readOnly`) | Component | Preview trả `readOnly: true` (sẵn sàng và có lỗi dòng); `readOnly: false` | `true` → vào chế độ demo **ngay khi xem trước** (Alert "Bản demo: chỉ xem trước", nút `aria-disabled`, bấm vẫn mở hộp thoại rồi nhận toast 403), không cần chờ 403; `false` → nút bình thường | `use-import.test.tsx`, `import-page.test.tsx` | Pass |

### L. E2E (Playwright; US-01..US-05, AC-02.5, BR-11)

`web/e2e/excel-import.spec.ts`; mỗi TC ghi ký hiệu độc lập giờ chạy (xem bảng trên). Tải mẫu và sửa file bằng `exceljs` nạp từ `api/node_modules` (`web/e2e/xlsx.ts`, như excel-export).

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-L01 | US-01..US-04 (luồng chính) **[V]** | E2E | Quản lý riêng; cụm [V]. Từ `/admin/pricing` bấm "Nhập từ Excel" → `/admin/import?venueId=` → "Tải file mẫu" → đọc file bằng `exceljs` (3 sheet, tên `mau-nhap_<slug>.xlsx`) → đổi giá **1 ô** → `setInputFiles` → xem trước → "Xác nhận nhập" → xác nhận hộp thoại → "Xem bảng giá" | Xem trước "Thay bảng giá của 1 sân con"; thành công "Đã nhập: bảng giá của 1 sân con"; `/admin/pricing?venueId=` hiện giá mới; số khung khớp dữ liệu [V] vừa dựng | `excel-import.spec.ts` | Chờ CI (E2E) |
| TC-L02 | US-03 (file lỗi) **[V]** | E2E | File sửa 3 chỗ: giá `5000`, giờ `17:15`, sân `Sân 9`; `setInputFiles` | Băng đỏ "Có 3 dòng lỗi, chưa nhập được…"; mỗi lỗi có sheet + dòng + cột + câu; "Xác nhận nhập" khoá; sửa file (đủ) → chọn lại → hết lỗi, nút bật | `excel-import.spec.ts` | Chờ CI (E2E) |
| TC-L03 | AC-05.2 **[D]** | E2E | Mô phỏng Quản lý demo: `page.route` đổi response `POST /preview` thật thành `readOnly: true` (API chỉ trả true cho tài khoản demo) và mock `POST /confirm` → 403 `DEMO_ACCOUNT_READONLY`; xem trước thật bằng QL-thường | Hiện `Alert` "Bản demo: chỉ xem trước"; bấm xác nhận → toast "Tài khoản demo chỉ xem trước được, không nhập dữ liệu"; DB không đổi; (nhánh thật: TC-F07..F09) | `excel-import.spec.ts` | Chờ CI (E2E) |
| TC-L04 | AC-02.3, AC-05.3 **[V]** | E2E | Chọn lần lượt: `.csv` đổi đuôi `.xlsx`; file 1,1 MB; `.xls`; file hỏng (cắt đôi); file đúng mẫu nhưng 2 sheet rỗng | Câu: "Chỉ nhận file .xlsx theo mẫu" / "File quá lớn (tối đa 1 MB)" (từ kiểm sớm, không gọi API) / "Chỉ nhận file .xlsx theo mẫu" / "Không đọc được file, vui lòng lưu lại bằng Excel rồi thử lại" / "File không có dữ liệu để nhập"; không bảng xem trước; "Chọn file khác" dùng được | `excel-import.spec.ts` | Chờ CI (E2E) |
| TC-L05 | AC-02.1 (không đổi) **[V]** | E2E | Tải mẫu rồi chọn chính file đó | "File không có thay đổi nào so với dữ liệu hiện tại"; "Xác nhận nhập" khoá | `excel-import.spec.ts` | Chờ CI (E2E) |
| TC-L06 | AC-02.1, AC-02.2, AC-04.1 **[V]** | E2E | Thêm "Sân 3" (Pickleball) + 7 ngày × 2 khung cho Sân 3, thiếu `21:00 – 23:00` Chủ nhật; xác nhận | Thẻ Sân 3 "Mới" + cảnh báo "Sân 3 – Chủ nhật: Chưa có giá 21:00 – 23:00"; sau nhập `/admin/venues/[id]` có "Sân 3" đang hoạt động; `GET` lưới giờ / giá của cụm qua API có Sân 3 (không dựa vào ISR) | `excel-import.spec.ts` | Chờ CI (E2E) |
| TC-L07 | AC-04.5 (hết hạn) **[C]** | E2E | Xem trước hợp lệ; `page.clock.fastForward` 26 phút → kiểm đếm lùi; tiếp 5 phút (qua 30) → bấm "Xác nhận nhập" | Còn ≤ 5 phút: chú thích amber "Bản xem trước hết hạn lúc HH:mm" (HH:mm = `expiresAt` đổi sang giờ VN); sau 30 phút: câu "Bản xem trước đã hết hạn, vui lòng tải lại file", quay về bước 2, DB không đổi | `excel-import.spec.ts` | Chờ CI (E2E) |
| TC-L08 | AC-04.3 **[V]** | E2E | Xem trước hợp lệ; qua API (QL khác) thêm "Sân 3" vào cụm [V]; bấm xác nhận | Toast "Dữ liệu đã thay đổi từ lúc xem trước, vui lòng tải lại file để xem trước lần nữa"; bản xem trước bỏ; quay về bước 2; giá Sân 1 không đổi | `excel-import.spec.ts` | Chờ CI (E2E) |
| TC-L09 | AC-05.1 **[V]** | E2E | (a) chưa đăng nhập mở URL; (b) Khách; (c) Nhân viên; (d) gọi thẳng 3 API bằng `request` | (a) `/login?next=/admin/import?venueId=…` rồi sau đăng nhập về **đúng URL**; (b)(c) "Bạn không có quyền truy cập trang này"; (d) 401 / 403, dữ liệu không đổi | `excel-import.spec.ts` | Chờ CI (E2E) |
| TC-L10 | BR-11 (rời trang) **[V]** | E2E | Có xem trước sẵn sàng; bấm "← Bảng giá" → "Giữ lại"; bấm lại → "Bỏ" | Hộp "Bạn chưa xác nhận nhập. Bỏ bản xem trước?"; Giữ: còn ở màn nhập, xem trước còn; Bỏ: sang `/admin/pricing` | `excel-import.spec.ts` | Chờ CI (E2E) |
| TC-L11 | AC-02.5 (375px) **[V]** | E2E | Project 375px, các trạng thái: chưa chọn, đang đọc, lỗi cấp file, lỗi dòng, sẵn sàng (mở 1 thẻ 7 ngày), hộp thoại, thành công | `document.documentElement.scrollWidth <= clientWidth` (không cuộn ngang trang); lỗi dòng dạng thẻ (không bảng); thanh dưới cố định cuối màn, 2 nút cao ≥ 44px (`boundingBox`), nội dung cuối vẫn cuộn tới được (không bị thanh che); "Chọn file" cao ≥ 44px | `excel-import.spec.ts` | Chờ CI (E2E) |
| TC-L12 | BR-11 (máy tính) **[V]** | E2E | Project desktop 1280px | Cột trái bước 1–2, cột phải xem trước; lỗi dòng dạng bảng `Sheet | Dòng | Cột | Lỗi`; `ConfirmBar` sticky cuối cột phải | `excel-import.spec.ts` | Chờ CI (E2E) |
| TC-L13 | BR-11 (bàn phím, a11y) **[V]** | E2E | Chỉ bàn phím: Tab tới "Chọn file", Enter mở `filechooser`; Tab tới bộ lọc, mũi tên đổi; mở hộp thoại, Tab xoay vòng, Esc đóng và trả focus | Dùng được hoàn toàn bằng bàn phím; focus nhìn thấy; hộp thoại bẫy focus; vùng alert đọc được (`role`) | `excel-import.spec.ts` | Chờ CI (E2E) |
| TC-L14 | AC-04.5 **[V]** | E2E | Bấm đúp nhanh "Xác nhận nhập" trong hộp thoại (đếm request bằng `page.on("request")`) | Đúng **1** request `POST /api/admin/imports/confirm`; giao diện báo thành công một lần | `excel-import.spec.ts` | Chờ CI (E2E) |
| TC-L15 | AC-04.4, AC-05.4 **[M]** | E2E | `page.route` POST `/confirm` trả 503; trả 500; `abort` (mạng); POST `/preview` trả 429 | 503: toast "Máy chủ đang bận, vui lòng thử lại" + "Thử lại", bản xem trước **giữ**; 500 / mạng: "Không nhập được, vui lòng thử lại"; 429: "Bạn thao tác quá nhanh, vui lòng thử lại sau 15 phút" ở khung lỗi; không hiện "503" / "429" | `excel-import.spec.ts` | Chờ CI (E2E) |
| TC-L16 | BR-11 (4 trạng thái) **[M]** | E2E | `page.route` GET `/api/admin/venues/:id`: giữ 1 giây; 500 rồi cho qua; `venueId=999999` | Skeleton khi tải; lỗi "Không tải được cụm sân" + "Thử lại" (bấm → thành công); 404 "Không tìm thấy cụm sân" + link `/admin/venues` | `excel-import.spec.ts` | Chờ CI (E2E) |
| TC-L17 | AC-02.2, pricing BR-08 **[B]** | E2E | Tạo 1 đơn vào Sân 1 cụm [V] ở `vnDate(3)`; xem trước file đổi giá Sân 1; xác nhận | Cảnh báo "Sân 1 có 1 đơn sắp tới, giữ nguyên giá đã đặt" (số đơn lấy lại từ API đơn); sau nhập đơn đó giữ `totalPrice` cũ (đọc lại bằng `GET /api/admin/bookings?id=`, so với giá 10:00 trước khi tăng) | `excel-import.spec.ts` | Chờ CI (E2E) |
| TC-L18 | AC-04.2 **[V]** | E2E | Sau nhập, đặt 1 sân vào khung vừa đổi giá (qua API, `vnDate(2)`) | `totalPrice` của đơn mới = giá mới × giờ (tính từ dữ liệu [V]) | `excel-import.spec.ts` | Chờ CI (E2E) |
| TC-L19 | BR-11, múi giờ **[Z]** | E2E | Chạy cặp `timezoneId`: `America/New_York`, `Asia/Ho_Chi_Minh`; đọc "hết hạn lúc HH:mm" | Chuỗi giờ luôn là giờ VN của `expiresAt` (không phụ thuộc múi giờ trình duyệt) | `excel-import.spec.ts` | Chờ CI (E2E) |
| TC-L20 | design 3.4 (1 bản / tài khoản) **[V]** | E2E | Hai tab cùng tài khoản: tab A xem trước, tab B xem trước (cụm khác hoặc cùng cụm), tab A xác nhận | Tab A nhận câu "Bản xem trước đã hết hạn, vui lòng tải lại file" (hành vi đã chấp nhận, Câu hỏi 11); tab B xác nhận được | `excel-import.spec.ts` | Chờ CI (E2E) |

### M. Thủ công (nghiệm thu; chờ chủ dự án)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-M01 | AC-01.2, AC-01.3 | Thủ công | Excel 365: tải file mẫu cụm có tên `=HYPERLINK(...)`, `+1+1`; mở file | Không cảnh báo hỏng / chế độ an toàn; ô tên hiện **nguyên văn**, không thành công thức / liên kết; danh sách chọn "Môn", "Thứ", "Sân con" hiện đúng; gõ `24:00` ở "Kết thúc" giữ nguyên; giá hiện `300.000 ₫` | – | Thủ công – chờ nghiệm thu |
| TC-M02 | AC-01.2, BR-02 | Thủ công | LibreOffice Calc: mở mẫu, sửa 1 giá, lưu lại `.xlsx`, nhập | Danh sách chọn hoạt động; file lưu lại nhập được (đọc đúng giờ chữ / giá số); xem trước đúng | – | Thủ công – chờ nghiệm thu |
| TC-M03 | BR-02, design 6 | Thủ công | Google Sheets: tải lên mẫu, sửa, tải xuống `.xlsx`, nhập | Đọc được; ghi lại công thức có / không giá trị lưu; cột giờ nếu bị đổi sang kiểu giờ vẫn được đọc đúng | – | Thủ công – chờ nghiệm thu |
| TC-M04 | design 6 (WPS) | Thủ công | WPS Office (nếu có): mở, sửa, lưu, nhập | Đọc được; nếu không, báo `IMPORT_UNREADABLE` rõ ràng (không đoán dữ liệu) | – | Thủ công – chờ nghiệm thu |
| TC-M05 | AC-03.6, Q7 | Thủ công | Excel: ô giá `=200000*1,5` (dấu phẩy theo máy Việt) rồi lưu; ô công thức tham chiếu ô khác | Nhập dùng giá trị kết quả `300000`; xem trước hiện `300.000 ₫` | – | Thủ công – chờ nghiệm thu |
| TC-M06 | AC-03.2, Rủi ro "giờ kiểu số" | Thủ công | Excel: đổi định dạng cột "Bắt đầu" / "Kết thúc" sang kiểu **Giờ**; nhập `18:00`, `24:00` | `18:00` đọc đúng; `24:00` Excel đổi thành `00:00` → báo rõ "Giờ kết thúc phải sau giờ bắt đầu" (không im lặng ghi sai); ghi nhận hành vi | – | Thủ công – chờ nghiệm thu |
| TC-M07 | AC-02.3 | Thủ công | Excel: đặt mật khẩu; lưu `.xlsm` có macro; lưu `.xls`, `.csv`; chọn từng file | Mỗi cái đúng câu lỗi (AC-02.3); file có mật khẩu: "Không đọc được file, vui lòng lưu lại bằng Excel rồi thử lại" | – | Thủ công – chờ nghiệm thu |
| TC-M08 | AC-02.5, BR-11 | Thủ công | iPhone Safari và Android Chrome (375px thật): chọn file từ Files / Drive, xem trước, xác nhận | Vùng bấm đủ lớn; thanh dưới không bị thanh địa chỉ / thanh home che (safe area); không cuộn ngang; hộp thoại dễ dùng | – | Thủ công – chờ nghiệm thu |
| TC-M09 | BR-11 (a11y) | Thủ công | NVDA / VoiceOver + Lighthouse / axe trên `/admin/import` (các trạng thái) | "Đang đọc file…" `aria-busy` được đọc; lỗi `role="alert"` đọc ngay; bộ lọc `radiogroup`; hộp thoại có tiêu đề; Accessibility ≥ 90; không lỗi axe nghiêm trọng (`@axe-core/playwright` chưa có trong repo) | – | Thủ công – chờ nghiệm thu |
| TC-M10 | AC-05.1, AC-05.2, Postman | Thủ công | Postman thư mục "Admin – Nhập Excel" (`docs/api/`): template ("Send and Download"), preview (Body → binary, chọn file), confirm (`{{previewId}}` từ script test). Tài khoản: Quản lý thường để ghi (xem `docs/api/README.md`); `admin@demo.local` (Quản lý demo) cho nhánh chỉ xem trước; `customer@demo.local`, `staff@demo.local` cho 403 | Quản lý thường: 200 cả 3; demo: template / preview 200, confirm 403 `DEMO_ACCOUNT_READONLY`; khách / nhân viên: 403 cả 3; không cookie: 401 | – | Thủ công – chờ nghiệm thu |
| TC-M11 | AC-04.2, ISR | Thủ công | Sau nhập, mở `/venues/<slug>` và lưới giờ trống; chờ qua `revalidate` | Giá và sân mới hiện trên trang công khai (ISR, ADR-0006) và lưới giờ như khi sửa giá ở `/admin/pricing` | – | Thủ công – chờ nghiệm thu |
| TC-M12 | US-01..US-04 (dữ liệu thật) | Thủ công | Cụm thật 6 sân × 7 ngày (khoảng 2.000 khung): tải mẫu, sửa vài ô, nhập; so từng sân với `/admin/pricing` bằng mắt | Khớp từng khung; đơn đã đặt trước đó giữ giá; thời gian xem trước / xác nhận cảm nhận < 3 giây | – | Thủ công – chờ nghiệm thu |
| TC-M13 | FE-1 (proxy) | Thủ công | Bản `next start` / production (Vercel + Railway): tải file gần 1 MB | Qua proxy `/api/*` thành công, không bị cắt (giới hạn proxy > 1 MB); 413 vẫn trả JSON đúng khi > 1 MB | – | Thủ công – chờ nghiệm thu |

### N. Hồi quy sau khi tách code dùng chung (design 3.9; Unit)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-N01 | design 3.9 (BE-2) | Unit | `pricing.write.ts` (`deleteRulesByPk`, `createRules`, `lockCourtsById`, `lockVenuesById`, chia lô 2.000) | Hành vi giống hệt trước khi tách; toàn bộ test cũ của pricing / courts / copy-courts **xanh, không sửa** | `pricing.*.test.ts`, `pricing.*.int` | Pass (ghi chú 5) |
| TC-N02 | design 3.9 | Unit | `findAllOverlaps(slots)`: so với vét cạn mọi cặp trên 200 mảng ngẫu nhiên (seed cố định); `withinHoursMessage` / `hoursText` chuyển vào `pricing.calc.ts` | Tập cặp bằng đúng vét cạn dùng `overlaps` (kề nhau không tính); câu "Khung giờ phải nằm trong giờ mở cửa 06:00 – 23:00" không đổi | `pricing.calc.test.ts` | Pass |
| TC-N03 | design 3.9 | Unit | `createInFlightLock({ perUser, global, code, message })` | Test cũ `exports.lock.test.ts` (TC-D01..D04 của excel-export) vẫn xanh; excel-export không đổi thông báo | `exports.lock.test.ts` | Pass (ghi chú 5) |
| TC-N04 | design 3.9 | Unit | `xlsxWriter.ts` mở rộng (`dataValidations`, `numFmt: "@"`, `writeXlsxToBuffer`) | Mọi test excel-export TC-C01..C14 vẫn xanh; vẫn là file duy nhất import `exceljs` | `xlsxWriter.test.ts` | Pass (ghi chú 5) |
| TC-N05 | design 3.9 | Unit | `court.service.ts` export `SPORT_INACTIVE_MESSAGE`, `COURT_NAME_INDEX` | Test venues / courts cũ xanh; câu "Môn này đang ngừng hoạt động" khớp giữa sửa tay và nhập file | `court.service.test.ts` | Pass (ghi chú 5) |
| TC-N06 | Q10 | Unit | Hằng số guided-tours (`config.test.ts`) | **Không đổi** (không thêm bài, không thêm `data-tour`, `WRITE_TARGETS` giữ nguyên); nút "Nhập từ Excel" không dùng `data-tour` | `config.test.ts` | Pass (ghi chú 5) |
| TC-N07 | design 11 | Unit (tĩnh) | ADR-0019 và ADR-0020 | ADR-0019 dòng "Xem lại khi (3)" ghi "Đã xem lại 2026-12-06 → ADR-0020"; câu "Bước 21 dùng cùng thư viện để đọc" đã sửa; ADR-0020 ở trạng thái "Chấp nhận" | `imports.static.test.ts` | Pass |
| TC-N08 | Hồi quy E2E | E2E | E2E cũ: auth, booking, mobile, staff-checkin, admin-kanban, chat-widget, realtime-slots, live-chat, guided-tours, excel-export | Xanh, không bị `E2E_RELAX` hay thay đổi `getErrorMessage` ảnh hưởng | `web/e2e/*.spec.ts` | Chờ CI (E2E) |

## Bảng phủ

| User story | Tiêu chí | Test case |
| --- | --- | --- |
| US-01 | AC-01.1 | TC-D01, D02, G02, G12, K27, L01 |
| | AC-01.2 | TC-D03..D05, M01, M02 |
| | AC-01.3 | TC-D06, D11, M01 |
| | AC-01.4 | TC-C21, D07 |
| | AC-01.5 | TC-G03, K27 |
| US-02 | AC-02.1 | TC-C01, C02, C27, G01, G09, K17, K18, L05, L06 |
| | AC-02.2 | TC-C03..C07, C28, G11, G14, K18, L06, L17 |
| | AC-02.3 | TC-B02..B06, B16..B24, G04..G07, K06, K12, L04, M07 |
| | AC-02.4 | TC-G10, K07, K08, L20 |
| | AC-02.5 | TC-K04, K05, K13, K15, K28, L11, L13, M08, M09 |
| US-03 | AC-03.1 | TC-C23, G08, K13, L02 |
| | AC-03.2 | TC-A01..A06, A08, A14..A16, C18 |
| | AC-03.3 | TC-C12, C13, D09 |
| | AC-03.4 | TC-C08..C10, C14, C15 |
| | AC-03.5 | TC-C16, C17, C19, C20, C22 |
| | AC-03.6 | TC-A09..A13, M05 |
| US-04 | AC-04.1 | TC-H01, H16..H19, K21, K23 |
| | AC-04.2 | TC-H03, K23, L18, M11 |
| | AC-04.3 | TC-H08..H11, H14, L08 |
| | AC-04.4 | TC-I10..I12, K24, L15 |
| | AC-04.5 | TC-E01, E02, H05..H07, H20, I01, I02, I13, K20, K22, L07, L14 |
| | AC-04.6 | TC-I03, I04, J12 |
| US-05 | AC-05.1 | TC-F01..F06, F12, F13, L09 |
| | AC-05.2 | TC-F07..F10, F15, K24, K25, K31, L03, M10 |
| | AC-05.3 | TC-B07..B15, B22, B26, B28, G07, J11, L04 |
| | AC-05.4 | TC-E10, J01..J03, L15 |
| | AC-05.5 | TC-J06..J09 |
| BR-01 | Quyền, cụm | TC-F01..F14, G03, G13, H15, J15 |
| BR-02 | File, giới hạn, không công thức | TC-A07, A09..A13, B01..B29, G04..G06, G16 |
| BR-03 | Mẫu file | TC-D01..D11 |
| BR-04 | Sân con chỉ thêm | TC-C14..C18, H18, H19 |
| BR-05 | Kiểm từng dòng, Decimal | TC-A01..A18, C19..C24, H02 |
| BR-06 | Chồng, giờ mở cửa | TC-C08..C13 |
| BR-07 | Thay thế theo sân | TC-C25, C26, H01, H18 |
| BR-08 | Hai bước, một lần, 30 phút | TC-E01..E08, G01, H04..H12, I01..I14, J10 |
| BR-09 | Kết quả, tác động phụ | TC-H01, H04, K23 |
| BR-10 | Giới hạn, demo, log | TC-E09, E10, F05..F09, J01..J12 |
| BR-11 | Giao diện | TC-K01..K30, L10..L16, L19 |
| Bảo mật | File độc, rò dữ liệu, quyền | TC-B02..B15, B22, B26, B28, F02..F06, G07, J07, J09, J13..J15 |
| Múi giờ | `TZ` máy khác | TC-A01..A18 (lặp `TZ`), K19, L19 |
| Hồi quy | Tách code dùng chung | TC-N01..N08 |

## Câu hỏi cho BA

Test viết theo cách hiểu đề xuất cho tới khi BA / chủ dự án trả lời (cùng quy ước với bước 20). **Đã trả lời 2026-12-08: theo đề xuất QA cả 14 câu** (xem requirements.md mục 5, QA-1..QA-14).

1. [x] **Chọn file khác lúc đang đọc (AC-02.4 lệch design 5.1 / ui-design luồng 3).** AC-02.4: lúc đọc file "không chọn file khác được" (input `disabled`). Design / Figma luồng 3 lại ghi "chọn file khác lúc đang đọc thì huỷ request cũ". *Đề xuất (TC-K07, K08):* khoá chọn file khi đang đọc (đúng AC-02.4); chỉ huỷ request cũ khi **đã có** xem trước hoặc khi rời trang.
2. [x] **"Thay bảng giá của N sân con" có tính sân mới không?** AC-02.1 / AC-04.1 ghi "Thêm 1 sân con · Thay bảng giá của **2** sân con (28 khung)" trong khi chỉ Sân 1 là sân cũ bị thay, Sân 3 là sân mới có khung. *Đề xuất (TC-C01, K17):* `courtsReplaced` = số sân `REPLACE` **cộng** sân `NEW` có ≥ 1 khung (= 2); `courtsUnchanged` = sân cũ không đổi (= 1); sân mới không có khung chỉ nằm trong "Thêm N sân con".
3. [x] **Sân mới không có dòng giá có cảnh báo không?** AC-02.2 chỉ nêu cảnh báo theo ngày. *Đề xuất (TC-C28):* một cảnh báo gộp `PRICE_GAP` với `dayOfWeek: null` "Sân 3 – chưa có bảng giá" (không 7 cảnh báo); vẫn cho xác nhận.
4. [x] **Zip OOXML nhưng không phải xlsx (docx, pptx) trả mã nào?** Design 3.6 chỉ nêu "là zip OOXML có `xl/workbook.xml`". *Đề xuất (TC-B05):* 415 `IMPORT_NOT_XLSX` ("Chỉ nhận file .xlsx theo mẫu").
5. [x] **Ô giờ kiểu số không rơi đúng phút nguyên, hoặc có phần ngày (`0.7500001`, `45000.5`) báo câu nào?** *Đề xuất (TC-A04):* dùng câu sẵn có "Giờ phải là mốc 00 hoặc 30 phút" cho mọi giá trị không quy về mốc; không thêm câu mới.
6. [x] **Giá ô số lưu dạng khoa học (`3E5`, `1E7`).** Design nói đọc chuỗi `<v>` thành `Decimal`. *Đề xuất (TC-A05):* hợp lệ (`3E5` = 300.000); sau đó qua kiểm khoảng và bội số 1.000 như mọi giá.
7. [x] **Câu "File quá lớn (tối đa 1 MB)" cho > 10 sheet và > 20 MB giải nén có gây hiểu nhầm không?** File 50 KB nhưng 11 sheet vẫn nhận câu "tối đa 1 MB". *Đề xuất (TC-B07, B10, B16):* giữ nguyên theo bảng thông báo trong requirements (kiểm đúng mã `IMPORT_FILE_TOO_LARGE`); nếu muốn rõ hơn, đổi câu chung thành "File quá lớn hoặc có quá nhiều sheet (tối đa 1 MB, 10 sheet)".
8. [x] **"và N lỗi khác": N là số lỗi hay số dòng?** Có 500 lỗi hiển thị, `errorCount` đếm **dòng**. *Đề xuất (TC-C24, K14):* N = số **lỗi** không hiển thị (`errorsTruncated`); câu băng đỏ "Có N dòng lỗi" dùng `errorCount` theo dòng.
9. [x] **Quản lý demo bấm "Xác nhận nhập" khi nút "mờ" (ui-design frame 8 vs AC-05.2).** AC-05.2: nút vẫn hiện và bấm → 403; Figma vẽ nút mờ + icon khoá. *Đề xuất (TC-K25, L03):* nút `aria-disabled="true"` nhưng **vẫn bấm được** (không `disabled`), bấm mở hộp thoại, xác nhận → toast câu 403 của máy chủ; chú thích "Bản demo: chỉ xem trước" qua `aria-describedby`.
10. [x] **E2E có Quản lý demo thật không?** Bước 20 bắt buộc E2E chạy với `DEMO_READONLY_EMAILS` rỗng. *Đề xuất (TC-L03):* giữ rỗng; nhánh demo thật bảo đảm bằng Int (TC-F07..F09), E2E chỉ mô phỏng giao diện bằng `page.route`.
11. [x] **Ô "Môn" trống ở sheet "Sân con" (sân mới) báo câu nào?** AC-03.2 chỉ có "Không tìm thấy môn 'Tenis'". *Đề xuất (TC-A16):* "Vui lòng chọn môn" (cùng câu form thêm sân con của venues, nếu có; không thì "Không tìm thấy môn ''" là sai, nên dùng câu mới này).
12. [x] **Biên hết hạn đúng 30:00.** *Đề xuất (TC-E02, H06):* hết hạn khi `now ≥ expiresAt` (tức đúng 30:00 đã hết; 29:59 còn dùng được).
13. [x] **Tên và dấu của dòng ví dụ.** Requirements AC-01.4 ghi "Dòng ví dụ – xoá trước khi nhập"; design đặt tên sân `Sân ví dụ – xoá dòng này` (`EXAMPLE_COURT_NAME`). *Đề xuất (TC-D07, C21):* chấp nhận hai chữ khác nhau (đánh dấu bằng ô / chú thích "Dòng ví dụ – xoá trước khi nhập" cạnh dòng, tên sân theo design); test chỉ khẳng định dòng ví dụ còn nguyên thì báo lỗi.
14. [x] **Câu hộp thoại xác nhận cho các ca không phải "thêm + thay".** Requirements chỉ có câu cho ca thêm 1 sân và thay giá 2 sân; Figma đã duyệt câu phụ cho ca đó. *Đề xuất (TC-K21):* ghép theo phần có thật, ví dụ "Thêm 1 sân con? Đơn đã đặt giữ nguyên giá." (chỉ thêm) và "Thay bảng giá của 1 sân con? Đơn đã đặt giữ nguyên giá." (chỉ thay); câu phụ liệt kê tên sân bị thay và "X không đổi" (bỏ vế "không đổi" nếu không có sân nào không đổi).

## Số TC theo loại

Tổng **267** TC (254 viết ban đầu + TC-F15, TC-K31 thêm 2026-12-08 cho `readOnly` + 11 TC sau review: TC-A19, B30, B31, C34, C35, J19..J24; bảng phân loại bên dưới chưa cập nhật số theo loại): Unit 108, Unit (tĩnh) 6, Int 74, Hiệu năng 3, Component 31, E2E 21 (20 ở nhóm L + TC-N08), Thủ công 13. Theo nhóm: A 19, B 31, C 35, D 11, E 10, F 15, G 16, H 20, I 14, J 24, K 31, L 20, M 13, N 8. Theo hướng kiểm: thành công (luồng chính, AC-01.1, 02.1, 04.1..04.2) khoảng 40; lỗi / từ chối (lỗi dòng, lỗi cấp file, 4xx / 5xx) khoảng 110; biên (1 MB, 20 MB, 50 / 2.000, 48 khung, 30 phút, giờ `24:00`, 1.000 / 1.001 ký tự) khoảng 40; bảo mật và song song (file độc, quyền, demo, log, khoá, deadlock) khoảng 64.

## Bug và kết quả lệnh

### Kết quả lệnh (2026-12-08)

| Lệnh | Kết quả |
| --- | --- |
| `cd api && npm run lint` | Pass (eslint, không cảnh báo) |
| `cd api && npm run typecheck` | Pass (`tsc --noEmit && tsc -p tsconfig.test.json`) |
| `cd api && npm test` | **Test Files 242 passed (242) · Tests 4072 passed | 2 skipped (4074)** (MySQL thật, 11–12 phút) |
| `cd web && npm run lint` | Pass |
| `cd web && npm run typecheck` | Pass (`next typegen && tsc --noEmit`) |
| `cd web && npm test` | **Test Files 274 passed (274) · Tests 3790 passed (3790)** |
| `cd web && npm run build` (`API_URL=http://localhost:5100 SITE_URL=http://localhost:3100` và các biến Sentry / `INTERNAL_API_KEY` rỗng) | Pass (có route `/admin/import`) |
| `cd api && npm audit --omit=dev` | 8 vulnerabilities: **1 low, 5 moderate, 2 high** – 2 high đều là `unzipper` ≤ 0.12.3 (GHSA-2756-j7rr-9464) qua `exceljs`, đã chấp nhận (ADR-0019 "Xem lại 2026-12-08"); fflate + saxes không thêm lỗ hổng (TC-J14) |
| `cd web && E2E_DATABASE_URL=mysql://list:list@127.0.0.1:1/list_e2e npx playwright test --list` | Liệt kê được 135 test / 12 file (42 mục của `excel-import.spec.ts`). **E2E chạy ở CI** (không có `E2E_DATABASE_URL` thật ở máy QA) |

### Test tự động thêm trong lần chạy này

- `imports.stale.int.test.ts` – TC-H13 (P2002 giữa dựng lại kế hoạch và `createMany` → 409 `IMPORT_STALE`, rollback, bản xem trước bị xoá).
- `imports.sql.int.test.ts` – TC-G01 (quét log SQL của tải mẫu + xem trước: không INSERT / UPDATE / DELETE / FOR UPDATE / FOR SHARE; đối chứng: confirm thì có) và TC-F02 (Khách gửi body 5 MB: 403, `readXlsx` không được gọi, không câu SQL nào chạm `courts` / `price_rules`).
- `imports.concurrency.int.test.ts` – TC-I03 bổ sung ca đơn đặt **trong lúc giữ khoá** giữ giá cũ 200.000, đơn sau confirm nhận 180.000.
- `imports.limits.int.test.ts` – TC-J02 bổ sung ca 2 × 413, 415, 422, **409** rồi lượt 6 → 429 (bản cũ dùng 410 thay 409).
- `excel-import.spec.ts` – TC-L17 kiểm `totalPrice` đơn cũ giữ nguyên sau nhập (đọc lại bằng `GET /api/admin/bookings?id=`); sửa `getByLabel("Chọn file")` thành `{ exact: true }` (xem Bẫy E2E).
- Gắn tiền tố TC vào tên test: TC-F15 (`imports.authz.int`), TC-K31 (`use-import.test.tsx`, `import-page.test.tsx`).

### Bẫy E2E đã rà trong `excel-import.spec.ts` (chưa chạy được ở máy QA)

| Bẫy (bước 20) | Kết quả rà |
| --- | --- |
| `request.newContext` kế thừa phiên Quản lý | Đúng: TC-L09 truyền `storageState: NO_SESSION` cho cả `browser.newContext` và `request.newContext`; `apiAs` luôn nhận file phiên rõ ràng |
| `getByRole("alert")` trúng route announcer của Next | Không dùng `getByRole("alert")` trong spec; chỉ `alertdialog` (hộp thoại) và toast |
| Toast sonner cũ bị ẩn | Mọi kiểm toast qua `[data-sonner-toast][data-front="true"]` (`frontToast`) |
| Khung trống chồng giờ | Cụm [V] dựng mới mỗi test (tên / slug ngẫu nhiên) nên không chồng giờ với test khác; đơn thử ở `vnDate(3)` 10:00 |
| **Bẫy mới tìm ra: `getByLabel("Chọn file")` khớp nhiều phần tử** | `getByLabel` mặc định khớp chuỗi con và cả `aria-labelledby`: `<section aria-labelledby="import-step-2">` có heading "2. Chọn file đã sửa" cũng khớp → lỗi strict mode ở gần như mọi test. **Đã sửa** thành `{ exact: true }` (chỉ khớp `<label>` "Chọn file") |

### Ghi chú kết quả

1. **TC-J14:** nội dung TC đã sửa theo advisory mới (2 high từ `exceljs` → `unzipper`, đã chấp nhận). Phần "số lỗ hổng" kiểm bằng lệnh `npm audit` ở bảng trên (không có test tự động đếm); phần ghim phiên bản, web không import thư viện xlsx, và chặn exceljs đọc / `unzipper` do `imports.static.test.ts` và `exports.static.test.ts`.
2. **TC-K29:** thiết kế đã lệch TC (không có menu "…" ở 375px; nút `ImportLink` cao 44px đặt ở `pricing-page.tsx` và `court-list.tsx`). Kiểm bằng `import-link.test.tsx` (href theo cụm, `h-11`) và `excel-import.scan.test.ts` (nút có ở cả hai màn, không thêm mục menu admin). Không phải bug; cần chủ dự án nhìn bằng mắt khi nghiệm thu (TC-M).
3. **TC-J10:** test đo **cả request** xác nhận < 2,5 giây (chặt hơn đo "giữ khoá"); xem trước F-MAX < 2 giây.
4. **TC-J16:** `git diff main -- api/prisma` rỗng (test tự bỏ qua nếu CI shallow không có nhánh `main`).
5. **TC-N01, N03, N04, N05, N06:** hồi quy bằng toàn bộ bộ test cũ xanh. Test cũ của pricing / courts / exports.lock / guided-tours **không bị sửa** (chỉ `pricing.calc.test.ts`, `xlsxWriter.test.ts`, `exports.static.test.ts` được thêm ca mới và đổi dòng import).

### Bug

Không có bug ở chức năng excel-import.

| # | Mức | Mô tả | Ở đâu |
| --- | --- | --- | --- |
| B1 | Thấp (ngoài phạm vi excel-import, có sẵn trên `main`) | **Test xuất Excel để rác trong database test:** `exports.filters.int.test.ts` tạo 3 khách `canary-real-*@test.local` ("Nguyễn Khách Thật CANARY-REAL-n") mà `cleanupVenueData` không xoá. Mỗi lần chạy bộ test trên cùng database `_test` thêm 3 người; sau khoảng 12 lần (36 người) `people.query.int.test.ts` TC-118 hỏng ("expected key users_role_created_at_idx, nhận null": trình tối ưu bỏ index khi bảng `users` đủ nhiều người rác). Tái hiện: chạy `npm test` nhiều lần liên tiếp ở máy dev; CI không dính vì database tạo mới mỗi lần. QA đã xoá 36 người rác khỏi database test cục bộ (không đụng code) rồi chạy lại toàn bộ: xanh. **Cần developer sửa** `cleanupTestUsers` (hoặc `afterAll` của `exports.filters.int.test.ts`) để xoá cả email `canary-real-*`. |

