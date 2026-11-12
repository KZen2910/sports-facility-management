# Test case: Admin quản lý bảng giá

- **Slug:** `pricing`
- **Yêu cầu:** [requirements.md](requirements.md) (đã duyệt 2026-11-09, Q1–Q13 theo đề xuất mặc định) · **Thiết kế:** [design.md](design.md) (đã duyệt 2026-11-09, TL-1..TL-9 theo đề xuất; khoá dòng `courts` cho mọi lệnh ghi giá, tính giá theo phút theo [ADR-0005](../../adr/0005-bang-gia-khoa-dong-san-va-tinh-gia-theo-phut.md); `24:00` theo [ADR-0004](../../adr/0004-gio-trong-ngay-hhmm-va-2400.md))
- **Lần chạy gần nhất:** 2026-11-09, branch `feature/pricing` (commit `eb52bdc`). `api`: lint, typecheck pass, `npm test` **756/756** pass (36 file, MySQL test cổng 3307). `web`: lint, typecheck pass, `npm test` **683/683** pass (27 file), `npm run build` pass. Giao diện: Playwright (Chromium) với `next start -p 3800` + API `PORT=5200`, màn 375px và 1280px, dữ liệu seed (đã chạy lại `npm run db:seed` sau khi thử). Kết quả: **109 Pass / 1 Fail / 4 Thủ công – chờ nghiệm thu**; bug BUG-01 (Thấp), BUG-02 (Thấp).

## Quy ước

**Loại test** (ghi đầu cột "Tự động?"):

| Loại | Ý nghĩa | File dự kiến |
| --- | --- | --- |
| **Unit** | Gọi thẳng hàm thuần / schema Zod, không cần DB | `api/src/modules/pricing/pricing.calc.test.ts`, `pricing.schema.test.ts`, `api/src/utils/time.test.ts`; phía web: `web/src/lib/validation/pricing.parity.test.ts`, `web/src/features/pricing/coverage.test.ts`, `nav.test.ts`, `days.test.ts`, `errors.test.ts`, `web/src/lib/format.test.ts`, `web/src/components/layout/admin/nav-items.test.ts` |
| **API** | Vitest + Supertest gọi `app`, DB MySQL test thật | `api/src/modules/pricing/pricing.authz.int.test.ts` (hoặc thêm vào `admin.authz.int.test.ts`), `pricing.int.test.ts`, `pricing.concurrency.int.test.ts`, `api/src/modules/bookings/booking.int.test.ts` (tính giá khi đặt sân) |
| **Thủ công** | Postman collection `docs/api/sports-facility.postman_collection.json`, thư mục **Admin – Bảng giá** (developer thêm ở BE-11), tài khoản demo trong `docs/api/README.md` (`admin@demo.local`, `staff@demo.local`, `customer@demo.local`, mật khẩu `Demo@12345`); hoặc thử trên trình duyệt (DevTools 375px / ≥ 1024px) | – |

**Dữ liệu dùng chung trong test API:**
- User `ADMIN`, `STAFF`, `CUSTOMER` tạo bằng Prisma, email `qa-<uuid>@test.local`, đăng nhập qua `POST /api/auth/login` lấy cookie (`request.agent`).
- Cụm sân "QA Cụm <uuid>" giờ `06:00`–`23:00` (trừ khi ghi khác); môn "QA Pickleball <uuid>" và "QA Cầu lông <uuid>"; sân con `Sân 1`, `Sân 2`, `Sân 3` (Pickleball), `Sân CL` (Cầu lông).
- Ký hiệu khung: `06–17 @200k` = `{ startTime: "06:00", endTime: "17:00", pricePerHour: 200000 }`. Ngày: 0 = CN, 1 = T2 … 6 = T7.
- Đơn đặt: chọn ngày **tương lai** theo giờ VN đúng thứ cần test (ví dụ Thứ 3 gần nhất sau ngày mai), đổi sang UTC (`18:00` VN = `11:00Z`). Đơn cũ (để kiểm giá giữ nguyên) tạo qua `POST /api/bookings` rồi mới đổi giá.
- Dọn dữ liệu sau mỗi test: booking → price_rules → court → venue → sport → user.

**Ký hiệu:** `400 BAD_REQUEST` = `{ error: { code: "BAD_REQUEST", message, details: [{ field, message }] } }`. "Dữ liệu không đổi" = đọc lại `price_rules` của các sân liên quan bằng Prisma (sắp `courtId, dayOfWeek, startTime`, bỏ `id`), so `toEqual` với bản trước khi gọi.

**5 endpoint** (mục 2 design, ký hiệu P1..P5):
P1 `GET /api/admin/courts/:id/price-rules` · P2 `PUT /api/admin/courts/:id/price-rules/days/:dayOfWeek` · P3 `POST /api/admin/courts/:id/price-rules/copy-days` · P4 `GET /api/admin/courts/:id/price-rules/copy-targets` · P5 `POST /api/admin/courts/:id/price-rules/copy-courts`.

## Danh sách test case

### 1. Phân quyền và tham số đường dẫn (AC-01.6, BR-01, design 2)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-001 | AC-01.6, BR-01 (**bắt buộc**) | Không cookie, gọi P1..P5 (`it.each`) với sân con có thật, body hợp lệ (P2 `{ rules: [06–23 @200k] }`, P3 `{ fromDay: 1, toDays: [2] }`, P5 `{ targetCourtIds: [Sân 2] }`) | Cả 5: `401 UNAUTHORIZED`; `price_rules` không đổi | API – `pricing.authz.int.test.ts` | Pass |
| TC-002 | AC-01.6, BR-01 (**bắt buộc**) | Đăng nhập `CUSTOMER`, gọi P1..P5 như TC-001 | Cả 5: `403 FORBIDDEN`, `"Bạn không có quyền thực hiện thao tác này"`; P1, P4 không trả dữ liệu giá / sân; dữ liệu không đổi | API – `pricing.authz.int.test.ts` | Pass |
| TC-003 | AC-01.6, BR-01 (**bắt buộc**) | Đăng nhập `STAFF` (kể cả STAFF được gán vào cụm của sân qua `staff_venues`), gọi P1..P5 | Cả 5: `403 FORBIDDEN`; dữ liệu không đổi | API – `pricing.authz.int.test.ts` | Pass |
| TC-004 | Design 2 (quyền trước validate) | `STAFF` gọi P2 với body `{}` và `:dayOfWeek = 9`, P3 / P5 với body `{}`; không cookie gọi P1 với `:id = abc` | `403` / `401`, **không** `400`, không lộ `details` | API – `pricing.authz.int.test.ts` | Pass |
| TC-005 | D-1 của `auth` (vai trò đọc từ DB) | Đăng nhập `ADMIN`; đổi `role` thành `STAFF` bằng Prisma; dùng cookie cũ gọi P2 | `403 FORBIDDEN`, khung giá không đổi | API – `pricing.authz.int.test.ts` | Pass |
| TC-006 | Design 2.1 (params) | `ADMIN` gọi P1..P5 với `:id` = `abc`, `0`, `-1`, `1.5`, `99999999999`; P2 với `:dayOfWeek` = `7`, `-1`, `abc`, `1.5` | `400 BAD_REQUEST` (`:dayOfWeek` → `"Ngày trong tuần không hợp lệ"`); **không** `500` do tràn kiểu Int | API – `pricing.int.test.ts` | Pass |
| TC-007 | AC-02.7, design 2.10 | `ADMIN` gọi P1..P5 với `:id = 999999` (body hợp lệ) | Cả 5: `404 COURT_NOT_FOUND`, `"Không tìm thấy sân con"`; không có dòng `price_rules` mới | API – `pricing.int.test.ts` | Pass |
| TC-008 | Design 2.1 (mass assignment) | P2 cho Sân 1 ngày 1 với mỗi khung kèm `id: <khung của Sân 2>`, `courtId: <Sân 2>`, `dayOfWeek: 3`, `label: "VIP"`; body kèm `courtId`, `dayOfWeek` | `200`; chỉ Sân 1 ngày 1 đổi; Sân 2 và ngày 3 không đổi; khung của Sân 2 không bị ghi đè | API – `pricing.int.test.ts` | Pass |

### 2. Kiểm tra dữ liệu khung giá (AC-02.4..AC-02.6, BR-03..BR-05, design 2.1)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-010 | BR-03 | `startTime` hợp lệ: `"00:00"`, `"06:30"`, `"23:30"` (kèm `endTime` phù hợp) | Hợp lệ | Unit – `pricing.schema.test.ts` | Pass |
| TC-011 | AC-02.6, BR-03 (mốc 30 phút) | `startTime` sai: `"17:15"`, `"17:45"`, `"6:00"`, `"24:00"`, `"23:59"`, `"ab:cd"`, `"06:00:00"`, `""`, `600` (số), thiếu | Lỗi `startTime` `"Giờ phải là mốc 00 hoặc 30 phút"`, không ném exception | Unit – `pricing.schema.test.ts` | Pass |
| TC-012 | BR-03, ADR-0004 | `endTime` hợp lệ: `"00:30"`, `"23:30"`, `"24:00"` | Hợp lệ; `"24:00"` giữ nguyên chuỗi | Unit – `pricing.schema.test.ts` | Pass |
| TC-013 | BR-03, ADR-0004 | `endTime` sai: `"24:30"`, `"24:01"`, `"25:00"`, `"00:00"`, `"17:15"` | Lỗi `endTime` `"Giờ phải là mốc 00 hoặc 30 phút"` cho `"24:30"`, `"24:01"`, `"25:00"`, `"17:15"`; riêng `"00:00"` → `"Giờ kết thúc phải sau giờ bắt đầu"` (Q-QA-01 đã chốt) | Unit – `pricing.schema.test.ts` | Pass |
| TC-014 | AC-02.6, BR-03 (kết thúc sau bắt đầu, tối thiểu 30 phút, không qua nửa đêm) | `10:00–10:00`, `10:00–09:30`, `23:30–00:30` (qua nửa đêm), `23:00–01:00`; đối chứng `10:00–10:30`, `23:30–24:00`, `00:00–24:00` | 4 ca đầu: lỗi `path: ["endTime"]` `"Giờ kết thúc phải sau giờ bắt đầu"`; 3 ca sau hợp lệ (khung 30 phút là nhỏ nhất; khung < 30 phút như `10:00–10:15` bị chặn ở TC-013) | Unit – `pricing.schema.test.ts` | Pass |
| TC-015 | BR-05, Q8 (biên hợp lệ) | `pricePerHour`: `10000`, `10000000`, `300000`, `125000` | Hợp lệ | Unit – `pricing.schema.test.ts` | Pass |
| TC-016 | AC-02.6, BR-05, Q8 (biên sai) | `pricePerHour`: `9000`, `9999`, `10001000`, `10000500`, `10500` (không bội 1.000), `0`, `-300000`, `300000.5`, `1e20` | Lỗi `pricePerHour` `"Giá từ 10.000 ₫ đến 10.000.000 ₫ mỗi giờ, là bội số của 1.000 ₫"` (một câu, không hiện nhiều câu cho một ô); `0` thuộc câu này (Q-QA-03 đã chốt) | Unit – `pricing.schema.test.ts` | Pass |
| TC-017 | AC-02.6 (bỏ trống / sai kiểu) | `pricePerHour`: thiếu, `null`, `""`, `"300000"` (chuỗi), `"300.000"`, `true`, `[300000]` | Lỗi `pricePerHour` `"Vui lòng nhập giá"`; chuỗi **không** được tự đổi sang số (Q-QA-03 đã chốt) | Unit – `pricing.schema.test.ts` | Pass |
| TC-018 | AC-02.4, BR-04 (chồng nhau) | `rules`: (a) `[06–17, 16–20]`; (b) gửi lộn thứ tự `[16–20, 06–17]`; (c) khung lồng `[06–17, 08–10]`; (d) hai khung y hệt `[06–17, 06–17]`; (e) chồng ở biên 30 phút `[06–17, 16:30–20]` | Mỗi ca 1 lỗi gắn ở `startTime` của khung **bắt đầu sau** (a: `rules.1.startTime`; b: `rules.0.startTime`), câu có giờ của khung kia: `"Khung giờ bị chồng với khung 06:00 – 17:00"`. Có nhiều cặp chồng thì chỉ báo cặp đầu tiên (Q-QA-04 đã chốt) | Unit – `pricing.schema.test.ts` | Pass |
| TC-019 | AC-02.1, BR-04 (kề nhau hợp lệ) | `[06–17, 17–23]`, `[00:00–00:30, 00:30–24:00]`, `[17–23, 06–17]` (lộn thứ tự) | Hợp lệ, không báo chồng | Unit – `pricing.schema.test.ts` | Pass |
| TC-020 | BR-04 (48 khung), design 2.1 | `rules`: `[]`; 48 khung 30 phút liên tiếp `00:00`→`24:00`; 49 phần tử; thiếu `rules`; `rules: {}`; `rules: null` | `[]` và 48 hợp lệ; 49: `"Mỗi ngày tối đa 48 khung giá"`; 3 ca cuối lỗi `400` | Unit – `pricing.schema.test.ts` | Pass |
| TC-021 | Design 2.1 (copy-days) | `fromDay`: `7`, `-1`, `"1"`, thiếu; `toDays`: `[]`, `[1]` khi `fromDay = 1`, `[2, 2]`, `[7]`, `[2, 3, 4, 5, 6, 0, 1]`, `"2"` | `fromDay` sai: `"Ngày trong tuần không hợp lệ"`; `toDays`: `"Chọn ít nhất một ngày"` / `"Ngày đích không được trùng ngày nguồn"` / `"Danh sách ngày bị trùng"` / `"Ngày trong tuần không hợp lệ"` / lỗi; `[2,3,4,5,6,0]` với `fromDay = 1` hợp lệ | Unit – `pricing.schema.test.ts` | Pass |
| TC-022 | BR-13, design 2.1 (copy-courts) | `targetCourtIds`: `[]`, 50 id khác nhau, 51 id, `[6, 6]`, `[0]`, `[-1]`, `["abc"]`, `[1.5]` | `[]`: `"Chọn ít nhất một sân con"`; 50 hợp lệ; 51: `"Tối đa 50 sân con mỗi lần"`; trùng: `"Danh sách sân con bị trùng"`; còn lại lỗi | Unit – `pricing.schema.test.ts` | Pass |
| TC-023 | AC-02.6 "máy chủ cũng từ chối", BR-14 | API P2 (ADMIN) với `[{ "17:15"–"24:30", price 0 }, 06–17, 16–20]`; và body JSON hỏng `{"rules":` | `400`; `details` có `rules.0.startTime`, `rules.0.endTime`, `rules.0.pricePerHour`, `rules.2.startTime` với câu tiếng Việt như trên; JSON hỏng → `400`, không `500`; dữ liệu không đổi | API – `pricing.int.test.ts` | Pass |
| TC-024 | AC-02.5, BR-03 (ngoài giờ mở cửa) | Cụm `06:00–23:00`; P2 `[05:00–07:00 @200k, 07–22 @200k, 22:00–24:00 @300k]` | `422 PRICE_OUTSIDE_OPENING_HOURS`; `details` có **đủ 2** mục `rules.0.startTime` và `rules.2.startTime`, câu `"Khung giờ phải nằm trong giờ mở cửa 06:00 – 23:00"`; dữ liệu không đổi | API – `pricing.int.test.ts` | Pass |
| TC-025 | BR-03 (chạm mép giờ mở cửa) | Cụm `06:00–23:00`: P2 `[06–23]` → hợp lệ; `[05:30–06:00]` và `[23:00–23:30]` → sai. Cụm `05:30–24:00`: P2 `[05:30–06:00, 06–23, 23:00–24:00]` | Lần lượt `200`, `422`, `422`, `200`; GET trả lại `endTime: "24:00"` (không thành `00:00`) | API – `pricing.int.test.ts` | Pass |

### 3. Lưu cả ngày (US-02, BR-06, BR-08, BR-10..BR-12, design 2.4)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-030 | AC-02.1 | Sân 1 ngày 1 trống; P2 `[06–17 @200k, 17–23 @300k]` | `200`, `data = { dayOfWeek: 1, rules: [...], gaps: [] }`; giá là chuỗi `"200000"`, `"300000"`; mỗi khung `outsideOpeningHours: false`; DB đúng 2 dòng | API – `pricing.int.test.ts` | Pass |
| TC-031 | AC-02.2, BR-12 (dời mốc không báo chồng) | Ngày có `[06–17, 17–23]`; P2 `[06–18 @200k, 18–23 @300k]` | `200`, DB đúng 2 khung mới, không còn mốc `17:00`; không lỗi chồng ở bước trung gian | API – `pricing.int.test.ts` | Pass |
| TC-032 | AC-02.3, BR-09 | Ngày có `[06–17, 17–23]`; P2 `[06–17 @200k]` | `200`, `rules` còn 1, `gaps = [{ startTime: "17:00", endTime: "23:00" }]` | API – `pricing.int.test.ts` | Pass |
| TC-033 | BR-06, design 2.4 (mảng rỗng xoá hết) | Ngày 1 có 2 khung, ngày 2 có 1 khung, Sân 2 ngày 1 có 1 khung; P2 Sân 1 ngày 1 `{ rules: [] }` | `200`, `rules: []`, `gaps = [06:00–23:00]`; ngày 2 của Sân 1 và Sân 2 **không đổi** | API – `pricing.int.test.ts` | Pass |
| TC-034 | AC-02.7, design 2.4 (idempotent) | Gọi P2 cùng body `[06–17, 17–23]` hai lần liên tiếp | Cả hai `200`, `data` giống nhau (bỏ qua `id`); DB đúng 2 dòng (không nhân đôi) | API – `pricing.int.test.ts` | Pass |
| TC-035 | BR-12 (tất cả hoặc không) | Ngày có `[06–17 @200k, 17–23 @300k]`; P2 `[06–12 @150k, 12:00–23:30 @300k]` (khung 2 ngoài giờ) | `422 PRICE_OUTSIDE_OPENING_HOURS`; DB vẫn đúng 2 khung cũ (không bị xoá trước khi lỗi, không có khung `06–12`) | API – `pricing.int.test.ts` | Pass |
| TC-036 | Design 2.4 (sắp xếp) | P2 `[17–23 @300k, 06–17 @200k]` | `rules` trả về và DB sắp theo `startTime` tăng dần | API – `pricing.int.test.ts` | Pass |
| TC-037 | AC-01.4, BR-11 | Ngừng lần lượt sân con / cụm / môn; P1 và P2 | P1 `200`, `court.bookable = false` (và `isActive` tương ứng); P2 `200`, khung được lưu | API – `pricing.int.test.ts` | Pass |
| TC-038 | BR-10 (khung cũ ngoài giờ không tự xoá) | Ngày 1, 2 có `[06–23]`; đổi giờ cụm thành `07:00–22:00` (PUT venues); P2 ngày 1 gửi lại `[06–23]`; P2 ngày 1 `[07–22]` | Lần 1: `422 PRICE_OUTSIDE_OPENING_HOURS`, ngày 1 không đổi; lần 2: `200`; ngày 2 vẫn còn `06–23` (không bị cắt / xoá) | API – `pricing.int.test.ts` | Pass |
| TC-039 | Rủi ro mục 5 (dữ liệu cũ chồng nhau) | Ghi thẳng bằng Prisma ngày 1: `06–17 @200k`, `16–20 @300k`; P1; rồi P2 gửi lại đúng 2 khung đó | P1 `200` hiển thị cả 2 khung, không `500`; P2 `400` (lỗi chồng) | API – `pricing.int.test.ts` | Pass |

### 4. Xem bảng giá: gaps và outsideOpeningHours (US-01, BR-09, BR-10, design 2.2, 2.3)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-040 | AC-01.1, design 2.3 | Sân 1 có khung ở ngày 1 và 6; P1 | `200`; `court { id, name, isActive, bookable, sport { id, name, isActive }, venue { id, name, openTime, closeTime, isActive } }`; `days` đủ 7 phần tử, `dayOfWeek` 0..6 theo thứ tự; khung sắp theo `startTime`; giá là chuỗi | API – `pricing.int.test.ts` | Pass |
| TC-041 | AC-01.2, BR-09 (gaps) | Cụm `06–23`; ngày 0 trống; ngày 1 `[06–17]`; ngày 2 `[06–10, 12–23]`; ngày 3 `[08–23]`; ngày 4 `[06–23]` | `gaps`: ngày 0 `[06:00–23:00]`; ngày 1 `[17:00–23:00]`; ngày 2 `[10:00–12:00]`; ngày 3 `[06:00–08:00]`; ngày 4 `[]` | API – `pricing.int.test.ts` | Pass |
| TC-042 | AC-01.3, BR-10 (outsideOpeningHours) | Ghi bằng Prisma (giả lập cụm đã thu hẹp giờ) cụm `07:00–22:00`, ngày 1: `06–07`, `07–22`, `21–23` | `outsideOpeningHours`: `true`, `false`, `true`; `gaps = []` (chỉ tính trong `[07:00, 22:00)`, không ra khoảng âm hay ngoài giờ) | API – `pricing.int.test.ts` | Pass |
| TC-043 | ADR-0004 (đóng cửa `24:00`) | Cụm `05:30–24:00`, ngày 1 `[06–23]` | `gaps = [05:30–06:00, 23:00–24:00]` (chuỗi `"24:00"`) | API – `pricing.int.test.ts` | Pass |
| TC-044 | Design 2.2 `findGaps` | `findGaps(rules, 360, 1380)` với: `[]`; kín; hở đầu / giữa / cuối; khung kề đúng mốc; khung vượt ngoài `[open, close)`; khung chồng (dữ liệu cũ); `close = 1440` | Đúng danh sách khoảng (phút); kề nhau không tạo khoảng rỗng `[x, x)`; khung chồng không làm sai kết quả | Unit – `pricing.calc.test.ts` | Pass |
| TC-045 | Design 2.2 `isWithinHours`, `findOverlap` | `isWithinHours`: `[360,1380]` trong `360–1380` (chạm 2 mép) → `true`; `[330,…]`, `[…,1410]` → `false`. `findOverlap`: kề nhau → `null`; chồng → cặp đầu tiên theo giờ bắt đầu; 3 khung, chỉ khung 2–3 chồng → đúng cặp đó | Như mô tả | Unit – `pricing.calc.test.ts` | Pass |
| TC-046 | Design 2.11 (`overlaps` generic) | `overlaps` với số phút: `(360,1020,1020,1380)` → `false`; `(360,1020,960,1200)` → `true`; test cũ với `Date` giữ nguyên | Như mô tả; `npm run typecheck` pass | Unit – `api/src/utils/time.test.ts` | Pass |

### 5. Áp dụng cho ngày khác – copy-days (US-03, BR-13, TL-8, design 2.5)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-050 | AC-03.1 | Ngày 1 `[06–17 @200k, 17–23 @300k]`, ngày 2..5 trống, ngày 6 `[06–23 @350k]`; P3 `{ fromDay: 1, toDays: [2,3,4,5] }` | `200`, `data` dạng bảng 7 ngày (như P1); ngày 2..5 đúng 2 khung như ngày 1; ngày 6, 0 không đổi; ngày 1 không đổi | API – `pricing.int.test.ts` | Pass |
| TC-051 | AC-03.1, BR-13 (thay thế ngày đích) | Ngày 3 đang có `[06–10 @100k, 10–23 @150k, …]`; P3 `{ fromDay: 1, toDays: [3] }` | Ngày 3 chỉ còn đúng các khung của ngày 1 (không trộn khung cũ, không báo chồng với khung cũ) | API – `pricing.int.test.ts` | Pass |
| TC-052 | AC-03.3 | Ngày 0 trống; P3 `{ fromDay: 0, toDays: [6] }` | `422 PRICE_SOURCE_EMPTY`, `"Ngày này chưa có khung giá để sao chép"`; ngày 6 không đổi | API – `pricing.int.test.ts` | Pass |
| TC-053 | TL-8, BR-10, BR-13 (nguồn ngoài giờ, tất cả hoặc không) | Ghi bằng Prisma ngày 1 `[05:00–06:00, 06–23]` (cụm `06–23`), ngày 2, 3 có khung riêng; P3 `{ fromDay: 1, toDays: [2,3] }` | `422 PRICE_OUTSIDE_OPENING_HOURS`, câu `"Khung 05:00 – 06:00 nằm ngoài giờ mở cửa 06:00 – 23:00, hãy sửa ngày nguồn trước"`; ngày 2, 3 không đổi | API – `pricing.int.test.ts` | Pass |
| TC-054 | Q4 (cuối tuần) | Ngày 6 `[06–23 @350k]`; P3 `{ fromDay: 6, toDays: [0] }` | `200`; CN giống T7 | API – `pricing.int.test.ts` | Pass |

### 6. Sao chép sang sân khác – copy-targets, copy-courts (US-04, BR-11, BR-13, Q2, design 2.6, 2.7)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-060 | AC-04.2, Q2 | Cụm A (`06–23`): Sân 1, Sân 2 (ngừng), Sân 3 (Pickleball), Sân CL (Cầu lông); cụm B (`07–22`, ngừng): Sân 5 (Pickleball). Sân 1 có `[06–23]` ngày 1, Sân 3 có 4 khung. P4 cho Sân 1 | `200`; gồm Sân 2, Sân 3, Sân 5; **không** có Sân 1 (nguồn), Sân CL (khác môn); Sân 2 `isActive: false`; Sân 5 `sameVenue: false`, `venue.isActive: false`, `fitsOpeningHours: false`; Sân 3 `ruleCount: 4`, `fitsOpeningHours: true` | API – `pricing.int.test.ts` | Pass |
| TC-061 | AC-04.1 | Sân 1 có bảng giá 7 ngày (11 khung); Sân 2 trống, Sân 3 có khung cũ; P5 `{ targetCourtIds: [Sân 2, Sân 3] }` | `200`, `data = { courtCount: 2, ruleCount: 22 }`; Sân 2, Sân 3 có 7 ngày giống hệt Sân 1 (khung cũ của Sân 3 mất hết, kể cả ngày Sân 1 trống); Sân 1 không đổi | API – `pricing.int.test.ts` | Pass |
| TC-062 | AC-04.2 (`SPORT_MISMATCH`, tất cả hoặc không) | P5 `{ targetCourtIds: [Sân 3, Sân CL] }` | `422 SPORT_MISMATCH`, `"Chỉ sao chép được sang sân con cùng môn"`; Sân 3 và Sân CL không đổi | API – `pricing.int.test.ts` | Pass |
| TC-063 | Design 2.7 (`INVALID_TARGET_COURT`) | P5 với `[Sân 3, 999999]`; với `[Sân 1]` (chính nguồn); với `[Sân 3, Sân 1]` | Cả 3: `422 INVALID_TARGET_COURT`, `"Danh sách sân con không hợp lệ, vui lòng tải lại"`; Sân 3 không đổi | API – `pricing.int.test.ts` | Pass |
| TC-064 | Design 2.7 (`PRICE_SOURCE_EMPTY`) | Sân 3 chưa có khung nào; P5 từ Sân 3 sang `[Sân 2]` (Sân 2 đang có khung) | `422 PRICE_SOURCE_EMPTY`, `"Sân con chưa có bảng giá để sao chép"`; Sân 2 **không** bị xoá bảng giá | API – `pricing.int.test.ts` | Pass |
| TC-065 | AC-04.3, BR-13 (giờ mở cửa sân đích, tất cả hoặc không) | Sân 1 có `[06–07, 07–23]` ngày 1; cụm B `07–22` có Sân 5, cụm C `06–22` có Sân 6; P5 `[Sân 3, Sân 5, Sân 6]` | `422 PRICE_OUTSIDE_OPENING_HOURS`; `message` = câu đầu tiên; `details` gom **mọi** đích lỗi, `field: "targetCourtIds"`, câu dạng `"Sân 5 (<tên cụm B>): khung 06:00 – 07:00 nằm ngoài giờ mở cửa"` (Sân 5 có 2 khung lỗi, Sân 6 có 1); Sân 3 (hợp lệ) cũng **không** đổi | API – `pricing.int.test.ts` | Pass |
| TC-066 | Q2, BR-11 | P5 từ Sân 1 (`[07–22]`) sang Sân 5 (cụm khác, cụm đang ngừng) và Sân 2 (sân ngừng); thêm ca: Sân 1 có khung `05:00–06:00` ngoài giờ cụm nguồn ("Ngoài giờ mở cửa"), sao chép sang sân thuộc cụm mở `05:00` | `200`; cả hai nhận bảng giá; ca thêm: `200`, sân đích nhận cả khung `05:00–06:00` (chỉ kiểm giờ mở cửa cụm đích, BR-13, Q-QA-07 đã chốt) | API – `pricing.int.test.ts` | Pass |
| TC-067 | Thứ tự lỗi | P5 `/courts/999999/...` với `targetCourtIds: [999998]` | `404 COURT_NOT_FOUND` (nguồn) trước `INVALID_TARGET_COURT` | API – `pricing.int.test.ts` | Pass |
| TC-068 | BR-13 (biên 50 đích) | Sân nguồn có 7 ngày × 48 khung; tạo 50 sân đích cùng môn; P5 50 đích | `200`, `ruleCount = 16800`; xong trong thời gian timeout transaction (≤ 10 s), không `500` | API – `pricing.int.test.ts` | Pass |

### 7. Hàm tính giá `calcPriceFromRules` (US-05, BR-07, Q5, design 2.2)

Khung chuẩn `R = [06–17 @200k, 17–23 @300k]`; tham số là phút trong ngày.

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-070 | AC-05.3 (1 khung) | `R`, `18:00–20:00` (1080, 1200) | `600000` (kiểu `Prisma.Decimal`) | Unit – `pricing.calc.test.ts` | Pass |
| TC-071 | AC-05.1 (nhiều khung) | `R`, `16:00–18:00`; thêm `[06–17, 17–18, 18–23]` với `16:00–19:00` (qua 3 khung) | `500000`; ca 2 = tổng 3 đoạn đúng | Unit – `pricing.calc.test.ts` | Pass |
| TC-072 | AC-05.2 (90 phút) | `R`, `16:30–18:00` | `400000` | Unit – `pricing.calc.test.ts` | Pass |
| TC-073 | AC-05.4, ADR-0004 | `[21–24 @250k]`, `22:00–24:00` (1320, 1440) | `500000` | Unit – `pricing.calc.test.ts` | Pass |
| TC-074 | AC-05.5, Q3 (chạm khoảng trống → null) | `[06–17]` với `16:00–18:00`; `[06–10, 12–23]` với `09:00–13:00`; `R` với `05:30–06:30`; `[]` với `18:00–19:00` | Cả 4: `null` (không tính một phần) | Unit – `pricing.calc.test.ts` | Pass |
| TC-075 | TL-4 (qua nửa đêm) | `[06–24]`, `23:00–25:00` (1380, 1500) | `null` | Unit – `pricing.calc.test.ts` | Pass |
| TC-076 | Q5 (làm tròn một lần) | `[06–23 @125k]`, 30 phút → `62500`; dữ liệu cũ `[06–12 @10.001, 12–23 @10.001]` với `11:30–12:30` → `10001` (không phải `5001 + 5001 = 10002`); `[06–23 @10.001]` với 30 phút → `5001` (`5000,5` nửa lên) | Như mô tả | Unit – `pricing.calc.test.ts` | Pass |
| TC-077 | Rủi ro mục 5 (dữ liệu cũ chồng nhau) | `[06–17 @200k, 16–20 @300k]` với `16:00–18:00`; `[06–17, 06–17]` (trùng hệt) với `10:00–11:00` | `500000` (không phải `700000` hay `800000`); `200000` (không nhân đôi) | Unit – `pricing.calc.test.ts` | Pass |
| TC-078 | Design 2.2 (đầu vào chưa sắp, số lớn) | `R` truyền lộn thứ tự, `16:00–18:00`; `[00–24 @10.000.000]`, 240 phút | `500000`; `40000000` chính xác (không sai số `Float`) | Unit – `pricing.calc.test.ts` | Pass |

### 8. Đặt sân dùng bảng giá mới (US-05, BR-07, BR-08, design 2.9)

Gọi `POST /api/bookings` bằng khách đăng nhập; bảng giá tạo qua P2 (trừ khi ghi khác).

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-080 | AC-05.1 (**bắt buộc**) | Thứ 3 có `R`; đặt Thứ 3 tới `16:00–18:00` VN | `201`, `totalPrice: "500000"` | API – `booking.int.test.ts` | Pass |
| TC-081 | AC-05.2 | Như trên, đặt `16:30–18:00` | `201`, `"400000"` | API – `booking.int.test.ts` | Pass |
| TC-082 | AC-05.3 (hồi quy) | Đặt `18:00–20:00` | `201`, `"600000"` | API – `booking.int.test.ts` | Pass |
| TC-083 | AC-05.4, ADR-0004 | Cụm `06:00–24:00`; ngày d có `[21–24 @250k]`; ngày d+1 có `[00:00–24:00 @999k]`; đặt `22:00–24:00` VN ngày d (`endAt` = 00:00 VN ngày d+1) | `201`, `"500000"` (ngày tính giá là ngày của giờ bắt đầu) | API – `booking.int.test.ts` | Pass |
| TC-084 | BR-02, BR-07 (ngày theo giờ VN) | Cụm `00:00–24:00`; CN `[00–24 @100k]`, T7 `[00–24 @999k]`; đặt CN `00:30–01:30` VN (= T7 `17:30Z–18:30Z` UTC) | `201`, `"100000"` (dùng ngày CN theo giờ VN, không dùng ngày UTC) | API – `booking.int.test.ts` | Pass |
| TC-085 | AC-05.5 (**bắt buộc**) | Thứ 3 chỉ có `[06–17]`; đặt `16:00–18:00`; ngày có `[06–10, 12–23]`, đặt `09:00–13:00` (trong 4 giờ) | Cả hai `422 NO_PRICE_RULE`, `"Sân chưa có giá cho khung giờ này"`; không có booking mới | API – `booking.int.test.ts` | Pass |
| TC-086 | TL-4 (qua nửa đêm) | Cụm `00:00–24:00`, mọi ngày `[00–24]`; đặt `23:00–01:00` VN | `422 NO_PRICE_RULE` (bước 5 sẽ đổi thành `OUTSIDE_OPENING_HOURS` nếu chặn trước); không `500`, không tạo đơn | API – `booking.int.test.ts` | Pass |
| TC-087 | AC-02.3, AC-05.6, BR-08 (**bắt buộc**) | Đặt `16:00–18:00` (`500000`); rồi lần lượt: P2 đổi giá ngày đó `[06–17 @400k, 17–23 @600k]`; P3 chép ngày khác đè lên; P5 chép từ sân khác đè lên; P2 `{ rules: [] }` | Sau mỗi bước, đơn cũ vẫn `totalPrice = 500000`, `status` không đổi | API – `booking.int.test.ts` | Pass |
| TC-088 | BR-08 (đơn mới dùng giá mới) | Sau bước đổi giá ở TC-087, đặt khung khác cùng ngày `19:00–20:00` | `201`, `"600000"` | API – `booking.int.test.ts` | Pass |
| TC-089 | BR-10, Q9 | Ghi bằng Prisma khung `05:00–06:00 @150k` (cụm `06–23`); đặt `05:00–06:00` | `201`, `"150000"` (khung ngoài giờ vẫn dùng để tính giá ở bước này; bước 5 chặn ngoài giờ) | API – `booking.int.test.ts` | Pass |
| TC-090 | Thứ tự kiểm tra, design 2.9 | Sân ngừng + không có giá → đặt; sân hoạt động, đã có đơn trùng giờ, khung không có giá → đặt | Lần lượt `422 COURT_UNAVAILABLE`, `409 BOOKING_CONFLICT` (kiểm tra trạng thái → trùng giờ → giá) | API – `booking.int.test.ts` | Pass |
| TC-091 | Bảo mật (giá do máy chủ tính) | Body đặt sân kèm `totalPrice: 1`, `pricePerHour: 1` | `201`, `totalPrice` theo bảng giá (`"500000"`) | API – `booking.int.test.ts` | Pass |

> **Ghi nhận 2026-11-12 (booking Q-QA-11, BE-10b):** TC-086 và TC-089 đổi kỳ vọng theo booking BR-04 (giờ mở cửa kiểm ở bước 7, trước giá ở bước 9): TC-086 nay là `422 OUTSIDE_OPENING_HOURS` "(00:00 – 24:00)", TC-089 nay là `422 OUTSIDE_OPENING_HOURS` "(06:00 – 23:00)", không tạo đơn. Test giữ nguyên tên, sửa kỳ vọng trong `api/src/modules/bookings/booking.pricing.int.test.ts` kèm ghi chú.

### 9. Đồng thời (ADR-0001, ADR-0005, design 2.4, 2.8, 2.9, mục 5)

Mỗi test lặp 10 vòng bằng `Promise.all`. Ép thứ tự chắc chắn: mở transaction Prisma giữ `SELECT ... FROM courts WHERE id = ? FOR UPDATE`, bắn request, kiểm tra request chưa xong trong 300 ms, rồi commit. `500` hoặc lỗi MySQL `1213` (deadlock) ở bất kỳ vòng nào = **Fail**.

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-100 | Q10, BR-12 (**bắt buộc**) – 2 admin lưu cùng ngày | Ngày **trống** (không có dòng để khoá); `Promise.all` P2 `[06–17, 17–23]` và P2 `[06–12, 12–23]`; lặp lại với ngày đã có khung | Cả hai `200`; DB của ngày bằng **đúng một** trong hai danh sách (2 khung), không có khung chồng (`findOverlap = null`), không `500` / deadlock | API – `pricing.concurrency.int.test.ts` | Pass |
| TC-101 | AC-02.7 (bấm Lưu 2 lần) | `Promise.all` 2 P2 cùng body | Cả hai `200`; DB đúng 2 dòng | API – `pricing.concurrency.int.test.ts` | Pass |
| TC-102 | Rủi ro mục 5 (**bắt buộc**) – đặt sân song song đổi giá | Thứ 3 `R` (200k / 300k); `Promise.all([POST đơn 16:00–18:00, P2 [06–17 @400k, 17–23 @600k]])`; mỗi vòng dùng khung giờ / ngày khác | P2 `200`; đơn `201` với `totalPrice ∈ { "500000", "1000000" }` – **không** giá trộn (`"700000"`, `"800000"`); không `500` | API – `pricing.concurrency.int.test.ts` | Pass |
| TC-103 | ADR-0005 (ép thứ tự) | Transaction test giữ `FOR UPDATE` dòng sân; gọi P2; sau 300 ms commit. Lặp: giữ khoá, gọi `POST /api/bookings`, trong lúc chờ commit transaction test có `DELETE` + `INSERT` giá mới | P2 chưa trả trong 300 ms, sau commit `200`. Đơn chờ khoá rồi dùng **giá mới đã commit** (không dùng snapshot cũ) | API – `pricing.concurrency.int.test.ts` | Pass |
| TC-104 | Design 2.7 (**bắt buộc**) – 2 copy-courts song song | Sân A, B, C cùng môn, A và B có bảng giá khác nhau; `Promise.all([P5 A → [B, C], P5 B → [A, C]])` | Không `500`, không deadlock; cả hai `200` (hoặc lần sau `422 PRICE_SOURCE_EMPTY` nếu không xảy ra); sau cùng A, B, C có bảng giá giống nhau, mỗi ngày không chồng. `500` / deadlock ở bất kỳ vòng nào = **Fail**, ghi bug cho developer (Q-QA-06 đã chốt) | API – `pricing.concurrency.int.test.ts` | Pass |
| TC-105 | Design 2.7 – copy-courts song song đặt sân đích | `Promise.all([P5 A → [B], POST đơn trên B 16:00–18:00])` | Không `500`; đơn `201` với giá cũ của B hoặc giá của A, hoặc `422 NO_PRICE_RULE` nếu B trống trước đó; không trộn | API – `pricing.concurrency.int.test.ts` | Pass |
| TC-106 | ADR-0005 – P2 song song P3 cùng sân | `Promise.all([P2 ngày 2 [06–12, 12–23], P3 { fromDay: 1, toDays: [2] }])` | Cả hai `200`; ngày 2 bằng đúng một trong hai bản, không chồng | API – `pricing.concurrency.int.test.ts` | Pass |
| TC-107 | ADR-0001 (hồi quy) | `Promise.all` 2 khách đặt cùng sân, cùng `18:00–19:00` | 1 × `201`, 1 × `409 BOOKING_CONFLICT`; DB 1 đơn | API – `booking.int.test.ts` | Pass |

### 10. Dữ liệu mẫu, tiện ích web (Q13, design 3, 4)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-110 | Q13, BE-10 | `priceRulesFor(courtId, price, openTime, closeTime)` với `06:00–23:00`, `05:30–24:00`, `06:00–17:00`, `08:00–12:00` (đóng ≤ 17:00) | Mọi ngày: `findGaps` rỗng, `findOverlap` null; ngày thường tách tại `17:00` khi đóng > 17:00, một khung khi đóng ≤ 17:00; T7, CN một khung `open – close` | Unit – `api/prisma/seed.test.ts` (nếu `priceRulesFor` được export) | Pass |
| TC-111 | Q13, BE-10 | Chạy `npm run db:seed` 2 lần; P1 từng sân seed (hoặc Prisma Studio); đặt demo "Sân bóng Hoàng Hôn" `05:30–06:30` và `23:00–24:00` | Không lỗi; mọi sân seed không có `gaps`; đặt được, không `NO_PRICE_RULE`; 2 đơn mẫu giữ giá 270.000 ₫ và 450.000 / 500.000 ₫ | Thủ công | Thủ công – chờ nghiệm thu |
| TC-112 | Design 2.1 (parity) | Chạy cùng bộ dữ liệu TC-010..TC-022 (mốc 15 phút, `24:00`, `00:00` làm giờ kết thúc, chồng / kề nhau, giá 9.000 / 10.000 / 10.000.500 / 10.001.000) qua schema web và API | Hợp lệ / không hợp lệ và câu thông báo giống hệt | Unit – `web/src/lib/validation/pricing.parity.test.ts` | Pass |
| TC-113 | Design 4, TL-2 | `makeDayRulesFormSchema("06:00", "23:00")` với `[05:00–07:00]`; `coverage.ts` chạy cùng bộ ca TC-044 | Lỗi dưới khung, câu `"Khung giờ phải nằm trong giờ mở cửa 06:00 – 23:00"` (giống API); `coverage` ra cùng kết quả `findGaps` | Unit – `web/src/lib/validation/pricing.parity.test.ts`, `web/src/features/pricing/coverage.test.ts` | Pass |
| TC-114 | BR-14, design 4 | `formatPricePerHour(300000)`, `("10000000")`, `("125000")` | `"300.000 ₫/giờ"`, `"10.000.000 ₫/giờ"`, `"125.000 ₫/giờ"` (theo `formatVnd`) | Unit – `web/src/lib/format.test.ts` | Pass |
| TC-115 | Design 4 (`nav.ts`, `days.ts`) | Đọc URL: đủ `venueId, courtId, day`; thiếu; `day=7`, `day=abc`, `courtId=abc`; `DAY_ORDER`, nhãn | Giá trị sai → mặc định (cụm / sân đầu tiên, Thứ 2); `DAY_ORDER = [1,2,3,4,5,6,0]`, "Thứ 2"…"Chủ nhật", "T2"…"CN" | Unit – `web/src/features/pricing/nav.test.ts`, `days.test.ts` | Pass |
| TC-116 | Design 2.10, CLAUDE.md | `PRICING_ERROR_MESSAGES` đủ mọi mã ở 2.10 với câu tiếng Việt đúng bảng; `NO_PRICE_RULE` có trong bảng lỗi đặt sân; `toFormError` đọc `details` của `422` với `field: "rules.1.startTime"` → lỗi đúng ô; mã lạ → câu chung, không hiện mã HTTP; `PRICE_SOURCE_EMPTY` (API một mã) hiện "Ngày này chưa có khung giá để sao chép" khi dialog copy-days mở, "Sân con chưa có bảng giá để sao chép" khi dialog copy-courts mở (Q-QA-02 đã chốt) | Như mô tả | Unit – `web/src/features/pricing/errors.test.ts` | Pass |
| TC-117 | AC-01.7 | `nav-items` | "Bảng giá" không còn `comingSoon`, `href = "/admin/pricing"`, đang mở khi pathname bắt đầu `/admin/pricing` | Unit – `web/src/components/layout/admin/nav-items.test.ts` | Pass |

### 11. Giao diện `/admin/pricing` (`web/`)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-130 | AC-01.6 | Chưa đăng nhập mở `/admin/pricing?venueId=2&courtId=5&day=3` | Chuyển `/login?next=...`; đăng nhập admin xong quay lại đúng URL đó | Thủ công | Pass (Playwright 1280px: `/login?next=…`, đăng nhập xong về đúng URL có `venueId=2&courtId=5&day=3`) |
| TC-131 | AC-01.6, BR-01 (**bắt buộc**) | Đăng nhập `staff@demo.local`, rồi `customer@demo.local`, mở `/admin/pricing` | Trang "Bạn không có quyền truy cập trang này"; không có menu admin, không có dữ liệu giá trong HTML; tab Network không có request `/api/admin/*` trả `200` | Thủ công | Pass (Playwright: staff, customer thấy "Bạn không có quyền truy cập trang này"; HTML không có giá / tên sân; 0 request `/api/admin/*` trả 200) |
| TC-132 | AC-01.7 | Admin mở menu admin (desktop và 375px) | "Bảng giá" bấm được, không còn "Sắp có", có `aria-current="page"` khi ở `/admin/pricing` | Thủ công (+ TC-117) | Pass (Playwright 1280px + 375px menu: `aria-current="page"`, không "Sắp có") |
| TC-133 | AC-01.1 (≥ 1024px) | Admin chọn "CLB Pickleball Sao Mai" → "Sân 1" ở màn 1280px | Lưới 7 thẻ Thứ 2 → Chủ nhật; mỗi khung `17:00 – 21:00 · 300.000 ₫/giờ` sắp theo giờ; đầu bảng có tên sân, môn, "Giờ mở cửa 06:00 – 23:00"; đúng một `h1` | Thủ công | Pass (Playwright 1280px: 7 thẻ T2 → CN, khung `06:00 – 17:00 · 120.000 ₫/giờ`, "Giờ mở cửa 06:00 – 23:00", 1 `h1`) |
| TC-134 | AC-01.1 (375px) | DevTools 375px | Tab theo ngày (nhãn "T2"…"CN"), thanh tab cuộn ngang **bên trong**, trang không cuộn ngang; đổi tab cập nhật `day=` trên URL | Thủ công | Pass (Playwright 375px: tab T2…CN, trang không cuộn ngang, bấm T5 → `day=4`) |
| TC-135 | Design 4 (chọn cụm / sân trên URL), AC-01.4 | Chọn cụm, sân con; F5; copy URL sang tab mới; mở URL thiếu tham số, `courtId=abc`, `courtId=999999` | F5 / tab mới giữ nguyên lựa chọn; URL thiếu / sai → tự chọn cụm và sân đầu tiên ("Sân 2" trước "Sân 10"); `999999` → "Không tìm thấy sân con" rồi về sân đầu tiên; mục ngừng có nhãn "Ngừng hoạt động" | Thủ công | Pass (Playwright: F5 giữ ngày; `courtId=abc`, `day=7` → mặc định; `courtId=999999` → "Không tìm thấy sân con" rồi về sân đầu; `venueId=999999` → "Không tìm thấy cụm sân"; nhãn "Ngừng hoạt động" ở cụm và sân con; "Sân 2" trước "Sân 10" theo `nav.test.ts`) |
| TC-136 | AC-01.5 (4 trạng thái) | Network "Slow 3G"; chặn `GET /api/admin/courts/*/price-rules` trả 500 / mất mạng; DB không có cụm; cụm không có sân con; sân con không có khung | Skeleton (mobile 1 thẻ, desktop 7 thẻ); "Không tải được bảng giá" + "Thử lại" (bấm lại có dữ liệu, không hiện mã HTTP); "Chưa có cụm sân nào" + link `/admin/venues`; "Cụm sân chưa có sân con" + link; "Sân con chưa có bảng giá" + "Thêm khung giá" (mở dialog Thứ 2) | Thủ công | Pass (Playwright chặn mạng, 375px + 1280px: skeleton 1 / 7 thẻ; 500 và mất mạng → "Không tải được bảng giá" + câu tiếng Việt + "Thử lại" có dữ liệu; không có cụm / không có sân con / sân chưa có khung (giả lập response) đúng câu và link; "Thêm khung giá" mở dialog Thứ 2) |
| TC-137 | AC-01.2, BR-09 | Ngày có `[06–10, 12–17]` (cụm `06–23`) | Cảnh báo "Chưa có giá: 10:00 – 12:00, 17:00 – 23:00" (liệt kê từng khoảng); sau khi lưu đủ khung, cảnh báo biến mất | Thủ công | Pass (Playwright: "Chưa có giá: 10:00 – 12:00, 17:00 – 23:00"; lưu đủ khung → hết cảnh báo) |
| TC-138 | AC-01.3, AC-01.4, BR-10, BR-11 | Thu hẹp giờ cụm còn `07:00–22:00` ở `/admin/venues`; quay lại bảng giá; ngừng sân con | Khung `06:00 – 07:00` có nhãn "Ngoài giờ mở cửa"; chú thích "Sân đang ngừng nhận đơn"; vẫn sửa được | Thủ công | Pass (Playwright: cụm thu hẹp 07:00–22:00 → nhãn "Ngoài giờ mở cửa", dialog giữ giá trị 06:00 / 23:00; sân ngừng → "Sân đang ngừng nhận đơn (Sân con ngừng hoạt động). Vẫn sửa được giá.") |
| TC-139 | AC-02.1, design 4 (dialog sửa ngày – thêm / xoá dòng) | Mở "Sửa" Thứ 2 trống; "Thêm khung" 2 lần; nhập giá `200000`; xoá 1 dòng; thêm tới 48 dòng | Dòng mới gợi ý giờ bắt đầu = giờ kết thúc của dòng trước (dòng đầu = giờ mở cửa); ô giờ chỉ có mốc 30 phút trong giờ mở cửa (+ giá trị hiện tại nếu ngoài giờ); ô giá hiện `200.000`, hậu tố "₫/giờ"; nút xoá có `aria-label="Xoá khung 06:00 – 17:00"`; đủ 48 dòng thì "Thêm khung" bị khoá; Lưu → toast "Đã lưu bảng giá", dialog đóng, thẻ ngày cập nhật | Thủ công | Pass (Playwright 1280px: dòng đầu 06:00, dòng sau bắt đầu 17:00; 34 mốc 06:00…22:30; `200.000` + "₫/giờ"; `aria-label="Xoá khung 06:00 – 17:00"`; 48 dòng → khoá "Thêm khung"; Lưu → 1 PUT, toast, dialog đóng, thẻ cập nhật) |
| TC-140 | AC-02.4, AC-02.5, AC-02.6 (lỗi tiếng Việt dưới ô) | Trong dialog: để trống giá; giá `9.000`, `10.500`; giờ kết thúc ≤ giờ bắt đầu; hai khung `06–17`, `16–20`; khung `22:00 – 24:00` khi cụm đóng `23:00` | Không gửi request; câu dưới đúng ô: "Vui lòng nhập giá", câu giới hạn giá, "Giờ kết thúc phải sau giờ bắt đầu", "Khung giờ bị chồng với khung 06:00 – 17:00", "Khung giờ phải nằm trong giờ mở cửa 06:00 – 23:00"; ô lỗi có `aria-invalid` | Thủ công | Pass (Playwright: đủ 4 câu lỗi dưới đúng ô, `aria-invalid="true"`, 0 request PUT; khung `22:00 – 24:00` không nhập được vì ô kết thúc chỉ tới 23:00) |
| TC-141 | AC-02.6 (lỗi máy chủ) | Mở dialog, ở tab khác thu hẹp giờ cụm; quay lại bấm Lưu khung nay ngoài giờ | `422` hiện câu trong `details` dưới đúng khung, không toast chung, không mã HTTP | Thủ công | Pass (Playwright: đổi giờ cụm qua API khi dialog mở → 422, câu "Khung giờ phải nằm trong giờ mở cửa 07:00 – 22:00" dưới cả 2 khung, không toast, không mã HTTP). Xem BUG-01 |
| TC-142 | AC-02.7 (chặn bấm nhiều lần) | "Slow 3G", bấm "Lưu" 3 lần nhanh; mở dialog không sửa gì | Nút khoá khi đang gửi, đúng 1 request `PUT`; chưa sửa (`!isDirty`) → "Lưu" bị vô hiệu | Thủ công | Pass (Playwright: chưa sửa → "Lưu" vô hiệu; PUT chậm 2,5 s, bấm 3 lần + Enter → nút khoá, đúng 1 PUT) |
| TC-143 | AC-02.8, TL-6 ("Bỏ thay đổi?") | Sửa giá rồi: bấm đóng dialog; bấm Esc; bấm "Huỷ" trong hộp hỏi; bấm đồng ý; sửa rồi F5 | Hiện "Bạn có thay đổi chưa lưu. Bỏ thay đổi?"; Huỷ → giữ nguyên nội dung đã sửa; đồng ý → đóng, dữ liệu cũ; F5 / đóng tab → hộp thoại trình duyệt (`beforeunload`). Nút Back không chặn – giới hạn đã chấp nhận theo TL-6, AC-02.8 (Q-QA-05 đã chốt) | Thủ công | Pass (Playwright: Esc và nút đóng đều hỏi "Bạn có thay đổi chưa lưu. Bỏ thay đổi?"; Huỷ giữ 48 dòng đang sửa; đồng ý → dữ liệu cũ; F5 → `beforeunload`; đóng dialog rồi F5 không chặn) |
| TC-144 | AC-03.1..AC-03.3, Q4 | Thứ 2 có khung, Thứ 3, 4 có khung: "Áp dụng cho ngày khác" → "Ngày thường (T2–T6)" → "Áp dụng"; ngày trống bấm "Áp dụng cho ngày khác" | Checkbox 6 ngày (không có ngày nguồn), chọn nhanh tick T3–T6; câu "Bảng giá hiện có của Thứ 3, Thứ 4 sẽ bị thay thế"; toast "Đã áp dụng cho 4 ngày"; ngày trống: nút vô hiệu + "Ngày này chưa có khung giá để sao chép" | Thủ công | Pass (Playwright: 6 checkbox không có Thứ 2; "Ngày thường (T2–T6)" tick 4 ngày; "Bảng giá hiện có của Thứ 3, Thứ 4 sẽ bị thay thế"; toast "Đã áp dụng cho 4 ngày"; ngày trống → nút vô hiệu + câu gợi ý) |
| TC-145 | AC-04.1..AC-04.3, Q2 | "Sao chép sang sân khác" từ Sân 1; bật "Hiện sân ở cụm khác"; chọn Sân 2, Sân 3; xác nhận; thử sân có `fitsOpeningHours = false`; sân nguồn chưa có khung | Danh sách mặc định cùng cụm, cùng môn, không có sân nguồn; mục ngừng có nhãn; "Đã có bảng giá"; mục không vừa giờ mở cửa bị mờ kèm "Ngoài giờ mở cửa của cụm"; xác nhận "Bảng giá hiện có của 2 sân sẽ bị thay thế"; toast "Đã sao chép bảng giá sang 2 sân"; dialog có đủ skeleton / lỗi + "Thử lại" / rỗng "Không có sân con nào cùng môn"; sân nguồn trống → nút vô hiệu | Thủ công | Pass (Playwright: mặc định cùng cụm, không có sân nguồn, "Đã có bảng giá"; công tắc "Hiện sân ở cụm khác"; sân không vừa giờ bị khoá + "Ngoài giờ mở cửa của cụm"; xác nhận "Bảng giá hiện có của 2 sân sẽ bị thay thế"; toast "Đã sao chép bảng giá sang 2 sân"; skeleton / lỗi + "Thử lại" / rỗng "Không có sân con nào cùng môn") |
| TC-146 | CLAUDE.md, mục 6.2 plan (375px, TOUCH 44px) | DevTools 375px qua trang, dialog sửa ngày, 2 dialog sao chép; dùng bàn phím (Tab, Enter, Esc) | Không cuộn ngang trang; nút, ô chọn, checkbox, tab cao ≥ 44px (`TOUCH_TARGET` / `TOUCH_SELECT`); dialog toàn màn hình; mọi input có `label`; thao tác được bằng bàn phím | Thủ công | **Fail** – BUG-02 (Playwright 375px: trang, dialog sửa ngày, dialog áp dụng ngày đạt; dialog sao chép sang sân khác có vùng chạm ô chọn sân đích chỉ 14–16px) |
| TC-147 | BR-01, SEO | Xem nguồn `/admin/pricing`; mở `/robots.txt` | `<meta name="robots" content="noindex...">`; `title` "Bảng giá"; `robots.txt` chặn `/admin` | Thủ công (`app/private-pages.test.ts` đã kiểm layout `/admin`) | Pass (Playwright: `<meta name="robots" content="noindex…">`, title "Bảng giá | Đặt Sân Thể Thao", `robots.txt` có `Disallow: /admin`) |
| TC-148 | Phiên hết khi đang sửa | Mở dialog, xoá cookie trong DevTools, bấm "Lưu" | Chuyển `/login?next=/admin/pricing...`, không hiện lỗi kỹ thuật | Thủ công | Pass (Playwright: xoá cookie rồi Lưu → `/login?next=%2Fadmin%2Fpricing%3FvenueId%3D2%26courtId%3D6`, không hiện lỗi kỹ thuật) |

### 12. Kiểm tra bằng Postman (thủ công phía API)

Thư mục **Admin – Bảng giá** trong `docs/api/sports-facility.postman_collection.json`.

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-160 | AC-01.6 | Đăng nhập `customer@demo.local` rồi `staff@demo.local` (**Xác thực → Đăng nhập**), chạy 5 request thư mục **Admin – Bảng giá** | `403 FORBIDDEN`; xoá cookie → `401` | Thủ công | Thủ công – chờ nghiệm thu |
| TC-161 | US-01..US-04 | Đăng nhập `admin@demo.local`, chạy cả thư mục bằng Collection Runner | Mã trạng thái đúng mô tả từng request; không request nào `500` | Thủ công | Thủ công – chờ nghiệm thu |
| TC-162 | AC-05.1, AC-05.6 | Admin **Lưu cả ngày** cho sân seed `[06–17 @200k, 17–23 @300k]`; khách **Đặt sân → Tạo đơn** `16:00–18:00`; admin đổi giá; khách xem **Đơn của tôi** | Đơn `totalPrice: "500000"`; sau khi đổi giá đơn vẫn `"500000"` | Thủ công | Thủ công – chờ nghiệm thu |

## Bug (lần chạy 2026-11-09)

### BUG-01 – Sau lỗi 422 `PRICE_OUTSIDE_OPENING_HOURS`, dialog và trang vẫn giữ giờ mở cửa cũ (Thấp)
- **Trạng thái:** Đã sửa – chờ kiểm lại (commit `1911106`). Lỗi `PRICE_OUTSIDE_OPENING_HOURS` / `COURT_NOT_FOUND` của lưu ngày, áp dụng ngày, sao chép sân → invalidate bảng giá + danh sách sân đích (`isStaleDataError`, `features/pricing/errors.ts`). Dev thử lại 375px (Playwright, `next start -p 3800` + API `PORT=5200`): sau 422, mô tả dialog đổi thành "Giờ mở cửa 07:00 – 22:00", giá đang sửa giữ nguyên, ô bắt đầu chỉ còn mốc 07:00–21:30 (cộng giá trị đang chọn); đóng dialog → đầu trang "Giờ mở cửa 07:00 – 22:00", thẻ ngày có nhãn "Ngoài giờ mở cửa". Đã chạy lại `npm run db:seed`.
- **TC liên quan:** TC-141 (vẫn Pass vì câu lỗi đúng ô), TC-138.
- **File:** `web/src/features/pricing/components/day-editor-dialog.tsx` (`onError` của `save.mutate`), `web/src/features/pricing/api.ts` (`useSaveDay` không làm mới bảng giá khi lỗi).
- **Bước tái hiện:** admin mở `/admin/pricing?venueId=2&courtId=6`, bấm "Sửa Thứ 2" (khung `06:00–17:00`, `17:00–23:00`); trong lúc dialog mở, đổi giờ cụm thành `07:00–22:00` (admin khác, hoặc `PUT /api/admin/venues/2` với `confirmOutsideHours: true`) mà tab này không mất focus; sửa giá, bấm "Lưu"; đóng dialog (Bỏ thay đổi).
- **Mong đợi:** sau 422, dialog cập nhật giờ mở cửa mới (mô tả, ô chọn giờ chỉ còn mốc trong `07:00–22:00`), hoặc ít nhất bảng giá được tải lại khi đóng dialog để thẻ ngày hiện nhãn "Ngoài giờ mở cửa".
- **Thực tế:** lỗi dưới ô báo "…giờ mở cửa 07:00 – 22:00" nhưng mô tả dialog vẫn "Giờ mở cửa 06:00 – 23:00", dòng xem trước vẫn "Các khung đã phủ kín giờ mở cửa", ô bắt đầu vẫn cho chọn `06:00`. Đóng dialog: đầu trang vẫn "Giờ mở cửa 06:00 – 23:00", thẻ Thứ 2 không có nhãn "Ngoài giờ mở cửa" cho tới khi F5 (hoặc cửa sổ được focus lại). Dữ liệu không sai vì máy chủ chặn.
- **Gợi ý:** khi lỗi `PRICE_OUTSIDE_OPENING_HOURS` (và `COURT_NOT_FOUND`), `invalidateQueries(pricingKeys.table(courtId))`.

### BUG-02 – Dialog "Sao chép sang sân khác": vùng chạm của ô chọn sân đích nhỏ hơn 44px (Thấp)
- **Trạng thái:** Đã sửa – chờ kiểm lại (commit `358c95d`). Cả dòng (tên + mô tả) là `label` của checkbox, `TOUCH_MIN`; tên đọc qua `aria-labelledby`, mô tả qua `aria-describedby`. Dev thử lại 375px: dòng cao 60–76px, rộng 341px, chạm dòng mô tả / phần trống bên phải đều đổi `aria-checked`; dòng "Ngoài giờ mở cửa của cụm" chạm không chọn được; trang không cuộn ngang.
- **TC liên quan:** TC-146 (Fail).
- **File:** `web/src/features/pricing/components/copy-courts-dialog.tsx` (component dòng sân đích, khoảng dòng 270–290).
- **Bước tái hiện:** màn 375px, mở `/admin/pricing?venueId=2&courtId=6`, bấm "Sao chép sang sân khác"; chạm vào dòng mô tả "Đã có bảng giá" dưới tên "Sân 1", hoặc phần trống bên phải dòng.
- **Mong đợi:** cả dòng (cao ≥ 44px, `TOUCH_MIN`) bấm được để chọn sân, như dialog "Áp dụng cho ngày khác" (label có `TOUCH_MIN`).
- **Thực tế:** dòng cao 53px nhưng chỉ checkbox 16 × 16px và label chữ cao 14px bấm được; chạm dòng mô tả hoặc phần trống không chọn sân (Playwright: `aria-checked` vẫn `false`).
- **Gợi ý:** bọc cả dòng (tên + mô tả) trong `<Label htmlFor>` hoặc thêm `TOUCH_MIN` cho label.

### Ghi chú lần chạy
- Test tự động nằm đúng file dự kiến, trừ nhóm 8: TC-080..TC-091 ở `api/src/modules/bookings/booking.pricing.int.test.ts`; TC-107 (2 khách đặt song song) là test sẵn có trong `booking.int.test.ts`; TC-110 ở `api/prisma/seedPrices.test.ts`. Không cần viết thêm test tự động.
- TC-111: đã chạy `npm run db:seed` 2 lần không lỗi và đọc P1 của cả 8 sân seed: 0 `gaps`, 0 khung ngoài giờ. Bước "đặt Sân bóng Hoàng Hôn `05:30–06:30`, `23:00–24:00`" không làm được như mô tả vì cụm này là cụm **ngừng hoạt động** trong seed (đặt sẽ nhận `422 COURT_UNAVAILABLE`); khi nghiệm thu, mở lại cụm ở `/admin/venues` trước, hoặc bỏ bước này.
- DB dev có 2 cụm lạ `QA Bấm nhanh …`, `QA Sân Pickleball Ánh Dương` (ngừng hoạt động) không do lần chạy này tạo; seed không xoá chúng.

### TC thủ công chờ nghiệm thu
| Mã | Cách kiểm | Tài khoản |
| --- | --- | --- |
| TC-111 | `cd api && npm run db:seed` 2 lần; Postman **Admin – Bảng giá → Xem bảng giá sân con** cho từng sân (`pricingCourtId` 1..8); đặt thử qua **Đặt sân → Đặt sân một lần** (xem ghi chú trên về cụm Hoàng Hôn) | `admin@demo.local`, `customer@demo.local` |
| TC-160 | **Xác thực → Đăng nhập** bằng khách rồi nhân viên, chạy 5 request thư mục **Admin – Bảng giá** → `403`; xoá cookie `localhost` → `401` | `customer@demo.local`, `staff@demo.local` |
| TC-161 | Đăng nhập admin, Collection Runner cho thư mục **Admin – Bảng giá** (chạy **Sân đích có thể sao chép** trước **Sao chép sang sân khác**) | `admin@demo.local` |
| TC-162 | Admin **Lưu cả ngày** `[06–17 @200k, 17–23 @300k]` cho ngày của đơn; khách **Đặt sân → Đặt sân một lần** `16:00–18:00` VN → `totalPrice: "500000"`; admin **Lưu cả ngày** giá khác; xem lại đơn bằng `npx prisma studio` (bảng `bookings`) → vẫn `500000` (API chưa có route xem đơn) | `admin@demo.local`, `customer@demo.local` |

Mật khẩu chung `Demo@12345`. Chạy xong nên `npm run db:seed` để đưa bảng giá demo về ban đầu.

## Tổng hợp

| Nhóm | Số TC | Unit | API | Thủ công |
| --- | --- | --- | --- | --- |
| 1. Phân quyền, params | 8 | 0 | 8 | 0 |
| 2. Kiểm tra dữ liệu khung | 16 | 13 | 3 | 0 |
| 3. Lưu cả ngày | 10 | 0 | 10 | 0 |
| 4. Xem bảng giá, gaps | 7 | 3 | 4 | 0 |
| 5. copy-days | 5 | 0 | 5 | 0 |
| 6. copy-targets, copy-courts | 9 | 0 | 9 | 0 |
| 7. `calcPriceFromRules` | 9 | 9 | 0 | 0 |
| 8. Đặt sân dùng giá mới | 12 | 0 | 12 | 0 |
| 9. Đồng thời | 8 | 0 | 8 | 0 |
| 10. Seed, tiện ích web | 8 | 7 | 0 | 1 |
| 11. Giao diện | 19 | 0 | 0 | 19 |
| 12. Postman | 3 | 0 | 0 | 3 |
| **Tổng** | **114** | **32** | **59** | **23** |

Theo nhóm kết quả: **thành công** 44 (TC-010, 012, 015, 019, 030..034, 036, 037, 040, 041, 043..046, 050, 051, 054, 060, 061, 066, 070..073, 078, 080..084, 088, 089, 110..117, 162) · **lỗi** 28 (TC-011, 013, 014, 016..018, 020..024, 035, 038, 039, 052, 053, 062..065, 067, 074, 075, 085, 086, 090, 140, 141) · **biên** 18 (TC-025, 042, 068, 076, 077, 087, 100..107, 142, 143, 146, 148) · **bảo mật / phân quyền** 13 (TC-001..TC-008, TC-091, TC-130, TC-131, TC-147, TC-160) · giao diện còn lại 11 (TC-132..TC-139, TC-144, TC-145, TC-161).

## Câu hỏi cho BA

Mỗi câu kèm đề xuất; không có ý kiến khác thì QA viết test theo đề xuất.

**Đã chốt (2026-11-09):** chủ dự án chốt Q-QA-01..07 theo đề xuất; requirements.md đã cập nhật (AC-02.6, AC-02.4, AC-02.8, BR-13, mục ghi chú quyết định).

- [x] **Q-QA-01 (câu lỗi `endTime = "00:00"`)** Regex `endTime` loại `00:00` nên máy chủ báo "Giờ phải là mốc 00 hoặc 30 phút" – sai nghĩa với người dùng (00:00 đúng là mốc 00). Đề xuất: giữ regex nhưng báo "Giờ kết thúc phải sau giờ bắt đầu" cho `00:00`; nếu không muốn đổi code thì chấp nhận câu hiện tại vì giao diện dùng ô chọn, không chọn được `00:00` làm giờ kết thúc (TC-013 viết theo design hiện tại). **Đã chốt (2026-11-09):** `00:00` làm giờ kết thúc báo "Giờ kết thúc phải sau giờ bắt đầu" (TC-013).
- [x] **Q-QA-02 (một mã lỗi, hai câu)** `PRICE_SOURCE_EMPTY` dùng cho cả copy-days ("Ngày này chưa có khung giá để sao chép") và copy-courts ("Sân con chưa có bảng giá để sao chép"), nhưng quy tắc là giao diện hiện câu theo `error.code`. Đề xuất: `errors.ts` chọn câu theo ngữ cảnh dialog (2 khoá `PRICE_SOURCE_EMPTY_DAY` / `_COURT` trong bảng web), API giữ 1 mã; TC-116 kiểm cả hai câu. **Đã chốt (2026-11-09):** API giữ một mã `PRICE_SOURCE_EMPTY`; web chọn câu theo dialog đang mở (TC-116).
- [x] **Q-QA-03 (giá 0 và giá chuỗi)** AC-02.6 gom "bỏ trống giá" và "ngoài giới hạn" nhưng không nói giá `0` thuộc câu nào, và API nhận giá dạng chuỗi `"300000"` thì sao. Đề xuất: `0` → câu giới hạn giá; chuỗi / `null` / thiếu → "Vui lòng nhập giá", **không** tự đổi chuỗi sang số (TC-016, TC-017). **Đã chốt (2026-11-09):** giá `0` → câu giới hạn giá; chuỗi / `null` / thiếu → "Vui lòng nhập giá", không tự đổi chuỗi sang số (TC-016, TC-017).
- [x] **Q-QA-04 (nhiều cặp chồng nhau)** AC-02.4 nói báo lỗi "ở khung lỗi", nhưng design `findOverlap` chỉ trả **cặp đầu tiên**. Khi 3 khung chồng nhau, người dùng sửa xong cặp đầu mới thấy cặp tiếp theo. Đề xuất: bản 1 chấp nhận báo cặp đầu tiên (TC-018); nếu muốn báo hết thì `findOverlap` trả mảng. **Đã chốt (2026-11-09):** chỉ báo cặp chồng đầu tiên, chấp nhận ở bản 1 (TC-018).
- [x] **Q-QA-05 (AC-02.8 rộng hơn thiết kế)** AC-02.8 yêu cầu hỏi khi "chuyển ngày / sân con hoặc rời trang", nhưng TL-6 (đã duyệt) không chặn nút Back của trình duyệt, và đổi ngày / sân chỉ làm được sau khi đóng dialog. Đề xuất: BA sửa AC-02.8 thành "đóng hộp thoại sửa, tải lại hoặc đóng tab"; TC-143 ghi Back là giới hạn đã chấp nhận. **Đã chốt (2026-11-09):** AC-02.8 sửa thành hỏi "Bỏ thay đổi?" khi đóng hộp thoại sửa, tải lại hoặc đóng tab; không chặn Back (TC-143).
- [x] **Q-QA-06 (deadlock khi sao chép song song)** Design mục 5 nói nếu MySQL vẫn báo deadlock thì trả `500`, người dùng thử lại. QA coi `500` / deadlock trong TC-104 (10 vòng) là **Fail** vì khoá theo `ORDER BY id` phải loại bỏ deadlock. Đề xuất: đồng ý coi là Fail; nếu xuất hiện thì báo bug cho developer thay vì chấp nhận. **Đã chốt (2026-11-09):** `500` / deadlock khi copy-courts song song là Fail, không chấp nhận (TC-104).
- [x] **Q-QA-07 (copy-courts khi khung nguồn ngoài giờ cụm nguồn)** copy-days từ chối nguồn có khung "Ngoài giờ mở cửa" (TL-8), còn copy-courts chỉ kiểm giờ mở cửa của **cụm đích**: khung `05:00–06:00` (ngoài giờ cụm nguồn) vẫn sao chép được sang cụm mở `05:00`. Đề xuất: chấp nhận (cụm đích mới là nơi áp dụng), ghi rõ vào BR-13; QA thêm 1 ca vào TC-066 khi chạy test. **Đã chốt (2026-11-09):** copy-courts chỉ kiểm giờ mở cửa của cụm đích, đã ghi vào BR-13 (TC-066 thêm ca).
