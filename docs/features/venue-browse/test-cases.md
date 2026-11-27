# Test case: Trang chủ, tìm sân, chi tiết cụm sân

- **Slug:** `venue-browse`
- **Yêu cầu:** [requirements.md](requirements.md) (đã duyệt 2026-11-09, Q1–Q15, Q3b, Q7b theo đề xuất) · **Thiết kế:** [design.md](design.md) (đã duyệt 2026-11-09, TL-1..TL-11 theo đề xuất; [ADR-0006](../../adr/0006-trang-cong-khai-isr-va-du-lieu-tuoi.md)) · **Giao diện:** [ui-design.md](ui-design.md) (Figma duyệt 2026-11-11: ô "Trống" màu nhấn xanh lá + dấu tích; ô "Đã qua" chữ xám, **không** mờ; nhãn "Không nhận" đổi thành **"Nghỉ"**; bảng desktop xem hôm nay tự cuộn tới giờ hiện tại; mobile giữ 6 thẻ nổi bật)
- **Lần chạy gần nhất:** 2026-11-11 (QA, branch `feature/venue-browse` @ 9865fa7): 94 TC – **87 Pass**, **3 Fail** (TC-137, TC-155, TC-169), **4 còn phần Thủ công – chờ nghiệm thu** (TC-134, TC-135, TC-152, TC-157); 6 bug (BUG-01..06), xem mục "Kết quả chạy và bug"

## Quy ước

**Loại test** (ghi đầu cột "Tự động?"):

| Loại | Ý nghĩa | File dự kiến |
| --- | --- | --- |
| **Unit** | Gọi thẳng hàm thuần / schema Zod / middleware, không cần DB | `api/src/modules/browse/browse.calc.test.ts`, `browse.schema.test.ts`, `api/src/utils/time.test.ts`, `api/src/lib/like.test.ts`, `api/src/middlewares/rateLimit.test.ts`; phía web: `web/src/features/browse/*.test.ts` (`search-params`, `dates`, `price-groups`, `seo`, `sport-image`, `errors`, `server`), `browse.parity.test.ts`, `web/src/app/sitemap.test.ts`, `web/src/app/robots.test.ts`, `web/src/lib/site.test.ts`, `web/src/lib/format.test.ts` |
| **API** | Vitest + Supertest gọi `app`, DB MySQL test thật | `api/src/modules/browse/browse.int.test.ts`, `browse.query.int.test.ts` (đếm câu truy vấn) |
| **Thủ công** | Postman `docs/api/sports-facility.postman_collection.json`, thư mục **Công khai – Tìm sân** (BE-11); trình duyệt / Playwright 375px và 1280px (+ 1440px theo Figma), `next build && next start`, `curl` (xem HTML khi không chạy JS); tài khoản demo trong `docs/api/README.md` | – |

**Dữ liệu dùng chung trong test API:**
- "Bây giờ" cố định bằng `vi.useFakeTimers({ toFake: ["Date"] })` + `vi.setSystemTime` (chỉ giả `Date`, để Supertest / Prisma vẫn chạy): mặc định **Thứ 4, 11/11/2026 14:10 giờ VN** (= `2026-11-11T07:10:00Z`). "Ngày mai" = `2026-11-12` (Thứ 5), Chủ nhật gần nhất = `2026-11-15`, `+13` = `2026-11-24`, `+14` = `2026-11-25`.
- Môn "QA Pickleball <uuid>", "QA Cầu lông <uuid>" (đang hoạt động), "QA Môn ngừng <uuid>" (ngừng).
- Cụm A "QA Cụm A <uuid>" `06:00–23:00`: Sân 1, Sân 2 (Pickleball, mọi ngày `06–17 @120k`, `17–23 @200k`), Sân CL (Cầu lông, mọi ngày `06–23 @80k`). Các cụm khác tạo riêng trong từng TC.
- Ký hiệu khung: `06–17 @120k` = `{ startTime: "06:00", endTime: "17:00", pricePerHour: 120000 }`. Ngày: 0 = CN, 1 = T2 … 6 = T7.
- Đơn tạo thẳng bằng Prisma (giờ VN đổi sang UTC: `18:00` VN = `11:00Z`), gắn user `qa-<uuid>@test.local` có họ tên / số điện thoại để kiểm không lộ.
- Dọn dữ liệu sau mỗi test: booking → price_rules → court → venue → sport → user.

**5 endpoint** (mục 2 design, ký hiệu V1..V5):
V1 `GET /api/sports` · V2 `GET /api/venues` · V3 `GET /api/venues/:slug` · V4 `GET /api/venues/:slug/availability?date=` · V5 `GET /api/sitemap/venues`.

**Ký hiệu:** `400 BAD_REQUEST` = `{ error: { code: "BAD_REQUEST", message, details: [{ field, message }] } }`. "Ẩn" = không có trong V1 / V2 / V5 (và V3 / V4 trả 404 nếu là cụm).

## Danh sách test case

### 1. Công khai, tham số, bảo mật (BR-01, BR-10, BR-15, design 2)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-001 | BR-01, Q7b (**bắt buộc**) | Không cookie gọi V1..V5 (`it.each`, slug cụm A, `date` ngày mai); lặp lại với cookie `CUSTOMER`, `STAFF`, `ADMIN` | Không cookie: cả 5 `200`. Có cookie: body **giống hệt** bản không cookie (bỏ `generatedAt`) – mọi vai trò xem như nhau | API – `browse.int.test.ts` | Pass |
| TC-002 | BR-01, BR-10 (**bắt buộc**, tập khoá) | Cụm A có đơn `CONFIRMED` 18:00–19:30 của user "Nguyễn QA", SĐT `0900000001`; gọi V2, V3, V4, V5 | Tập khoá **đúng bằng** (`Object.keys(...).sort()` so `toEqual`): V2 item `{address, closeTime, fromPrice, id, name, openTime, slug, sports}`, `meta {page, pageSize, total, totalPages}`; V3 `{address, closeTime, courts, description, fromPrice, id, name, openTime, slug, sports, updatedAt}`, court `{fromPrice, id, name, priceTable, sport}`; V4 `{closeTime, courts, date, generatedAt, openTime, slotMinutes}`, court `{cells, id, name, sportId}`, cell `{start, status}`; V5 `{slug, updatedAt}`. Chuỗi JSON của cả 4 **không** chứa `isActive`, `createdAt`, `userId`, `totalPrice`, `bookingId`, email / tên / SĐT người đặt | API – `browse.int.test.ts` | Pass |
| TC-003 | BR-01 (chỉ đọc) | Không cookie gửi `POST`, `PUT`, `PATCH`, `DELETE` tới `/api/venues`, `/api/venues/<slug>`, `/api/venues/<slug>/availability`, `/api/sports`, `/api/sitemap/venues`; gọi `GET /api/admin/sports`, `GET /api/admin/venues` không cookie | Route công khai: `404` (hoặc `405`), không `500`, DB không đổi; route admin vẫn `401` (router công khai không che route admin) | API – `browse.int.test.ts` | Pass |
| TC-004 | BR-04, BR-15, design 2.1 (query V2 sai) | V2 với từng tham số sai (`it.each`): `sport` = `abc`, `0`, `-1`, `1.5`, `99999999999`; `q` = `"a"`, 101 ký tự, `"  a  "`; `minPrice` = `150500`, `-1000`, `10001000`, `abc`; `minPrice=200000&maxPrice=100000`; `date` = `2026-02-30`, `2026-11-1`, `12/11/2026`; `time` = `18:15`, `24:00`, `7:00` (kèm `date` hợp lệ); `time=18:00` không có `date`; `page` = `0`, `-1`, `abc`, `10001`; `pageSize` = `0`, `13`; `sort=price` | `400 BAD_REQUEST`, `details[].field` và câu đúng bảng 2.1 ("Môn không hợp lệ", "Từ khoá cần từ 2 đến 100 ký tự", "Khoảng giá không hợp lệ", "Chỉ xem được từ hôm nay đến 13 ngày tới", "Giờ phải là mốc 00 hoặc 30 phút", "Vui lòng chọn ngày" ở field `date`, "Số trang không hợp lệ", "Số cụm mỗi trang cần từ 1 đến 12", "Cách sắp xếp không hợp lệ"); **không** `500` do tràn Int | API – `browse.int.test.ts` | Pass |
| TC-005 | Design 2.1 (tham số lạ / kiểu mảng) | V2 với `isActive=false`, `include=bookings`, `userId=1`, `orderBy=createdAt`; `sport=1&sport=2` (mảng); `q[$ne]=x`; `q=` (rỗng) | Tham số lạ bị bỏ qua: `200`, cụm ngừng **không** xuất hiện, thứ tự vẫn theo tên. Mảng / object: `400`, không `500`. `q=` rỗng: `200` như không lọc | API – `browse.int.test.ts` | Pass |
| TC-006 | Design 2.1 (`:slug`) | V3 và V4 với slug: `ab` (2 ký tự), 101 ký tự, `San-A` (chữ hoa – slug thật viết thường), `a_b`, `a%20b`, `..%2F..` | `400 BAD_REQUEST`, "Đường dẫn không hợp lệ"; slug viết hoa **không** được tự đổi về chữ thường (không `200`) | API – `browse.int.test.ts` | Pass |
| TC-007 | AC-03.3, BR-11, Q13 (404) | V3, V4 với: slug không tồn tại; cụm đang ngừng; slug cũ sau khi admin đổi slug (`PUT /api/admin/venues/:id`) | Cả 3: `404 VENUE_NOT_FOUND`, "Không tìm thấy cụm sân"; slug mới trả `200` | API – `browse.int.test.ts` | Pass |
| TC-008 | AC-04.8, design 2 (Cache-Control) | Gọi V1, V2, V3, V5 (`200`); V4 (`200`); V2 `400`, V3 `404`, V4 `400` và `404` | V1, V2, V3, V5: `Cache-Control: public, max-age=60`. V4: `no-store`. Response lỗi: `Cache-Control: no-store` (Q-QA-11) | API – `browse.int.test.ts` | Pass |
| TC-009 | ADR-0006, design 2.8 (**bắt buộc**, rate limit `internal-render`) | `clientKey` / `globalLimiter` với: khoá đúng + không `x-client-ip`; khoá sai + không IP; khoá đúng + `x-client-ip: 1.2.3.4`; không khoá + `x-client-ip: 1.2.3.4` (giả IP); máy không có `INTERNAL_API_KEY` | Lần lượt: khoá `"internal-render"` hạn mức **3000** / 15 phút; `req.ip` hạn mức 300; `1.2.3.4` hạn mức 300; `req.ip` (header giả bị bỏ qua) hạn mức 300; `req.ip`. Request thứ 301 của khoá `internal-render` **không** bị chặn, request thứ 301 theo IP thường bị `429 TOO_MANY_REQUESTS` | Unit – `rateLimit.test.ts` | Pass |

### 2. Danh sách cụm sân V2 (US-01, US-02, BR-02, BR-04..BR-06, design 2.4)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-010 | AC-02.1, Q11 | 3 cụm hiển thị tên "QA C", "QA A", "QA B" (+ 2 cụm trùng tên "QA D" tạo theo thứ tự id); V2 không tham số | `200`, sắp `name` A→Z, trùng tên thì `id` tăng; mặc định `pageSize = 12`, `page = 1`; mỗi item có `openTime`, `closeTime`; `sports` sắp theo tên; `fromPrice` là chuỗi (`"80000"`) | API – `browse.int.test.ts` | Pass |
| TC-011 | BR-02, AC-01.6, Q2 (ẩn) | Tạo: cụm ngừng (có sân hoạt động); cụm hoạt động mọi sân con ngừng; cụm hoạt động chỉ có sân thuộc "QA Môn ngừng"; cụm hoạt động có 1 sân hoạt động (Pickleball `@120k`) + 1 sân ngừng (Cầu lông `@50k`) | 3 cụm đầu **không** có trong V2 (kể cả `sort=newest`) và V5. Cụm cuối có trong V2, `sports` chỉ có Pickleball, `fromPrice = "120000"` (không lấy giá `50k` của sân ngừng) | API – `browse.int.test.ts` | Pass |
| TC-012 | AC-02.2, BR-06 (lọc môn) | Cụm A (Pickleball `@120k` / `@200k`, Cầu lông `@80k`), cụm B chỉ Cầu lông; V2 `sport=<Pickleball>`; V2 `sport=<Cầu lông>`; V2 `sport=<QA Môn ngừng>`; V2 `sport=999999` | Pickleball: chỉ cụm A, `fromPrice = "120000"` (chỉ xét sân Pickleball), `sports` vẫn liệt kê cả 2 môn của cụm. Cầu lông: A và B, A `fromPrice = "80000"`. Môn ngừng / không tồn tại: `200`, `data: []`, `total = 0` | API – `browse.int.test.ts` | Pass |
| TC-013 | Q3b (từ khoá `q`) | Cụm "QA Nhà thi đấu Bình Minh <uuid>" địa chỉ "12 Lê Lợi"; cụm "QA Sân 50% <uuid>"; cụm "QA Sân 500 <uuid>"; cụm "QA a_b <uuid>" và "QA axb <uuid>". V2 `q` = `bình minh`, `BÌNH MINH`, `binh minh`, `Lê Lợi`, `Bình` (NFD), `50%`, `a_b`, `  Bình Minh  ` | Tìm thấy theo tên **hoặc** địa chỉ, không phân biệt hoa thường; NFD được chuẩn hoá NFC rồi vẫn tìm thấy; `binh minh` (không dấu) tìm thấy theo collation `utf8mb4_unicode_ci` (Q-QA-06); `50%` chỉ ra "Sân 50%" (không ra "Sân 500"); `a_b` không ra "axb" (`escapeLike`); khoảng trắng đầu cuối bị bỏ | API – `browse.int.test.ts`; Unit – `api/src/lib/like.test.ts` | Pass |
| TC-014 | AC-02.3, BR-06, Q3, TL-4 (mốc giá) | 7 cụm có "giá từ": `90k`, `100k`, `150k`, `160k`, `300k`, `301k`, chưa có giá. V2 lần lượt `maxPrice` = `100000`, `150000`, `200000`, `300000`; `minPrice=150000`; không lọc giá | `≤ 100k`: 90k, 100k (biên **bằng** được giữ); `≤ 150k`: + 150k; `≤ 200k`: + 160k; `≤ 300k`: + 300k, **không** 301k; `minPrice=150000`: 150k, 160k, 300k, 301k. Cụm "chưa có giá" bị loại ở **mọi** ca có lọc giá, có mặt khi không lọc (`fromPrice: null`) | API – `browse.int.test.ts` | Pass |
| TC-015 | BR-06 ("giá từ" trong giờ mở cửa) | Cụm `06:00–23:00`, ghi bằng Prisma: khung `05:00–06:00 @50k` (ngoài giờ), `06–22 @150k`, `22:00–24:00 @60k` (một phần trong giờ); cụm thứ hai chỉ có khung `05:00–06:00 @50k` | Cụm 1: `fromPrice = "60000"` (khung 22–24 có phần 22–23 trong giờ; khung 05–06 chạm mép không tính). Cụm 2: `fromPrice = null` | API – `browse.int.test.ts` | Pass |
| TC-016 | AC-02.4, BR-04, Q4 (**bắt buộc**, giờ trống – đơn) | Ngày mai, `time=18:00` (khung `18:00–19:00`). Mỗi cụm 1 sân Pickleball giá kín: B có đơn `18:30–19:30 PENDING`; C đơn `17:00–18:00 CONFIRMED` (chạm mép đầu); D đơn `19:00–20:00 CONFIRMED` (chạm mép cuối); E đơn `18:00–19:00 CANCELLED`; F đơn `18:00–19:00 CHECKED_IN`; G đơn `17:30–18:30 CONFIRMED`; cụm A: Sân 1 có đơn `18:00–19:00`, Sân 2 trống | Giữ A (còn Sân 2), C, D, E (đơn huỷ không tính); loại B, F, G. Đơn ở **ngày khác** cùng giờ không ảnh hưởng | API – `browse.int.test.ts` | Pass |
| TC-017 | BR-04, Q4 (giờ trống – giờ mở cửa, bảng giá, thứ) | Ngày mai (Thứ 5): cụm đóng `19:00` với `time=18:00` và `18:30`; cụm mở `06:00` với `time=05:30`; cụm có hở giá `18:30–19:00` với `time=18:00`; cụm đóng `24:00` với `time=23:00` và `23:30`; cụm chỉ có giá Thứ 5 với ngày mai và với `2026-11-13` (Thứ 6); cụm chỉ có giá CN với `2026-11-15` | Giữ: đóng 19:00 + `18:00` (kết thúc **bằng** giờ đóng), đóng 24:00 + `23:00`, chỉ-Thứ-5 + ngày mai, chỉ-CN + `2026-11-15` (`dayOfWeek = 0`). Loại: `18:30` vượt giờ đóng, `05:30` trước giờ mở, hở giá, `23:30` qua nửa đêm, chỉ-Thứ-5 + Thứ 6 | API – `browse.int.test.ts` | Pass |
| TC-018 | BR-04, Q7 (khung đã qua) | Bây giờ 14:10 VN hôm nay; cụm A trống hoàn toàn; V2 `date=<hôm nay>` với `time` = `13:00`, `14:00`, `14:30` | `13:00`, `14:00`: `data: []`, `meta = { page: 1, total: 0, totalPages: 0 }` (bắt đầu ≤ bây giờ); `14:30`: có cụm A | API – `browse.int.test.ts` | Pass |
| TC-019 | AC-02.4, BR-04 (giờ trống + môn) | Cụm A ngày mai 18:00: Sân 1, Sân 2 (Pickleball) đều có đơn, Sân CL trống; V2 `date&time=18:00` có và không có `sport=<Pickleball>`; V2 chỉ `date` (không `time`) | Có `sport`: loại cụm A; không `sport`: giữ cụm A. Chỉ `date`: kết quả giống hệt V2 không tham số (không lọc giờ) | API – `browse.int.test.ts` | Pass |
| TC-020 | AC-02.6, Q11 (phân trang, kẹp trang cuối) | 14 cụm hiển thị; V2 `page=1`, `page=2`, `page=3`, `page=10000`, `pageSize=6&page=3`; xoá hết rồi V2 `page=5` | `page=1`: 12 cụm, `totalPages = 2`; `page=2`: 2 cụm; `page=3`, `10000`: trả **trang 2**, `meta.page = 2`; `pageSize=6&page=3`: 2 cụm cuối, `totalPages = 3`. Rỗng: `data: []`, `meta.page = 1`, `totalPages = 0`. Không trùng / sót cụm giữa các trang | API – `browse.int.test.ts` | Pass |
| TC-021 | BR-05, Q1, TL-1 (cụm nổi bật) | 8 cụm hiển thị `createdAt` khác nhau (2 cụm cùng `createdAt`); thêm 1 cụm ngừng và 1 cụm 0 sân hiển thị tạo **mới nhất**; V2 `sort=newest&pageSize=6` | 6 cụm hiển thị mới nhất, `createdAt` giảm dần, trùng thì `id` giảm; không có cụm ngừng / cụm 0 sân | API – `browse.int.test.ts` | Pass |
| TC-022 | Design 2.4, mục 5 (trần 500 ứng viên), review TH-3 | Hạ trần `maxCandidates = 3`, tạo 5 cụm; `q=<từ khoá riêng>` kèm `maxPrice` (sort name) hoặc `date`+`time` (sort newest) | Kết quả lấy từ 3 cụm đầu theo thứ tự sắp, `meta.truncated: true`; cảnh báo 1 lần mỗi request, log **không** chứa từ khoá; trần 5 → `truncated: false` | API – `browse.int.test.ts` | Pass |
| TC-023 | Design 2.4 (review TH-2) | Không lọc giá / giờ, trần 3, 5 cụm; `page=99`; chỉ `date` không `time` | Trả đủ 5 cụm (phân trang trong DB, không bị trần cắt), đúng thứ tự name / newest, kẹp trang cuối, `truncated: false`, không log cảnh báo | API – `browse.int.test.ts` | Pass |

### 3. Chi tiết cụm V3 (US-03, BR-08, design 2.5)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-030 | AC-03.1 | Cụm A mô tả `"Dòng 1\nDòng 2"`, thêm sân Pickleball "Sân 10", "Sân 2"; V3 | `200`; `description` giữ nguyên `\n`; `updatedAt` ISO; `courts` sắp theo tên môn rồi tên sân kiểu số: Cầu lông "Sân CL" trước Pickleball; trong Pickleball "Sân 1", "Sân 2", "Sân 10"; `sports` sắp theo tên; `fromPrice` cụm = min các sân | API – `browse.int.test.ts` | Pass |
| TC-031 | AC-03.5, BR-02 | Cụm A thêm sân Pickleball ngừng (`@50k`) và sân thuộc "QA Môn ngừng"; V3 | 2 sân này **không** có trong `courts`; "QA Môn ngừng" không có trong `sports`; `fromPrice` không bị kéo xuống `50000` | API – `browse.int.test.ts` | Pass |
| TC-032 | AC-03.4, Q2 | Cụm hoạt động, mọi sân con ngừng; V3 và V4 | V3 `200`, `courts: []`, `sports: []`, `fromPrice: null`; V4 `200`, `courts: []` | API – `browse.int.test.ts` | Pass |
| TC-033 | AC-03.2, BR-08, Q9 (`priceTable`) | Sân 1: T2–T6 `[06–17 @120k, 17–23 @200k]`, T7, CN `[06–23 @250k]`; Sân 2: như Sân 1 nhưng **bỏ** Thứ 4; cụm `06:00–23:00`, Sân 2 thêm (Prisma) khung `05:00–06:00` Thứ 2 | Sân 1: `[{ days: [1,2,3,4,5], slots: [06–17 "120000", 17–23 "200000"] }, { days: [6,0], slots: [06–23 "250000"] }]`. Sân 2: khung `05:00–06:00` không xuất hiện; Thứ 4 nằm trong nhóm `slots: []`; nhóm sắp theo ngày đầu tiên Thứ 2 → CN | API – `browse.int.test.ts` | Pass |

### 4. Lưới giờ trống V4 (US-04, BR-09, BR-10, design 2.6)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-040 | AC-04.1, Q5 | Cụm A `06:00–23:00`, V4 ngày mai | `200`; `date = "2026-11-12"`, `slotMinutes = 30`, `openTime`, `closeTime`; mỗi sân **34** ô `06:00`, `06:30` … `22:30` (không có `23:00`); `status` chỉ thuộc `AVAILABLE`/`BOOKED`/`UNAVAILABLE`/`PAST`; thứ tự `courts` giống V3 | API – `browse.int.test.ts` | Pass |
| TC-041 | AC-04.2, BR-09 (**bắt buộc**, đơn) | Ngày mai Sân 1 có đơn `18:00–19:30`; `it.each` trạng thái `PENDING`, `CONFIRMED`, `CHECKED_IN`; thêm đơn `CANCELLED` `20:00–21:00` Sân 1; đơn `18:00–19:00` ở Sân 2 ngày kia | Sân 1: `18:00`, `18:30`, `19:00` = `BOOKED`; `17:30`, `19:30` = `AVAILABLE` (chạm mép không tính); `20:00`, `20:30` = `AVAILABLE` (đơn huỷ). Sân 2 ngày mai không bị ảnh hưởng | API – `browse.int.test.ts` | Pass |
| TC-042 | AC-04.3, Q7 (đã qua) | Bây giờ 14:10 VN; Sân 1 hôm nay có đơn `08:00–09:00`; V4 hôm nay và ngày mai | Hôm nay: `06:00`…`14:00` = `PAST` (kể cả ô `08:00` có đơn – PAST ưu tiên hơn BOOKED); `14:30` trở đi theo trạng thái thật. Ngày mai: không ô nào `PAST`. Thêm ca bây giờ đúng `14:30:00` → ô `14:30` là `PAST` (≤) | API – `browse.int.test.ts` | Pass |
| TC-043 | BR-09 (Nghỉ / UNAVAILABLE) | Ngày mai: Sân 1 hở giá `11:00–13:00`; Sân 2 không có khung nào ngày đó; Sân 1 có đơn (Prisma) `12:00–13:00`; Sân CL có khung `05:00–06:00` ngoài giờ | Sân 1: `11:00`, `11:30` = `UNAVAILABLE`, `12:00`, `12:30` = `BOOKED` (BOOKED ưu tiên hơn UNAVAILABLE); Sân 2: 34 ô `UNAVAILABLE`; Sân CL: ô đầu vẫn là `06:00` (khung ngoài giờ không sinh ô `05:00`, `05:30`) | API – `browse.int.test.ts` | Pass |
| TC-044 | ADR-0004 (`24:00`, ranh giới ngày) | Cụm `00:00–24:00` giá kín; ngày mai có đơn `23:00–24:00` (`endAt` = 00:00 VN ngày kia); ngày kia có đơn `00:00–01:00`; hôm nay có đơn `23:30–24:00` | Ngày mai: 48 ô, ô cuối `23:30`; `23:00`, `23:30` = `BOOKED`; `00:00`, `00:30` ngày mai = `AVAILABLE` (đơn 23:30 hôm nay và 00:00 ngày kia không lấn sang) | API – `browse.int.test.ts` | Pass |
| TC-045 | Design mục 5 (múi giờ, Chủ nhật) | Sân 1 chỉ có giá Thứ 7 (`dayOfWeek 6`) và CN (`0`) khác nhau (T7 thiếu `11–13`); V4 `2026-11-15` (CN) và `2026-11-14` (T7) | CN dùng khung `dayOfWeek = 0` (không ô nào `UNAVAILABLE`); T7 có 4 ô `UNAVAILABLE`. Kết quả giống nhau khi chạy với `TZ=UTC` và `TZ=America/New_York` | API – `browse.int.test.ts` | Pass |
| TC-046 | BR-07, design mục 5 (**biên nửa đêm**) | Bây giờ `23:30` VN 11/11 (= `16:30Z` 11/11): V4 `2026-11-11`, `2026-11-24`, `2026-11-25`. Bây giờ `00:10` VN 12/11 (= `17:10Z` 11/11): V4 `2026-11-11`, `2026-11-12`, `2026-11-25` | 23:30: `11-11` `200` (ô ≤ 23:30 đều `PAST` với cụm đóng 24:00), `11-24` `200`, `11-25` `400`. 00:10: `11-11` `400` (hôm qua theo giờ VN dù ngày UTC là 11/11), `11-12` `200` với ô `00:00` `PAST` và `00:30` theo trạng thái thật, `11-25` `200` (+13) | API – `browse.int.test.ts` | Pass |
| TC-047 | BR-07 (ngày ngoài khoảng) | V4 không `date`; `date` = hôm qua, hôm nay, `+13`, `+14`, `2026-02-30` | Thiếu / hôm qua / `+14` / ngày không có thật: `400`, `details[0].field = "date"`, "Chỉ xem được từ hôm nay đến 13 ngày tới" (thiếu thì câu phù hợp, không `500`); ngày sai / ngoài khoảng có thêm `details[0].today` = hôm nay giờ VN của API (gợi ý 14, cả biên 00:10 ở TC-046); hôm nay, `+13`: `200` | API – `browse.int.test.ts` | Pass |

### 5. Hàm thuần `browse.calc.ts` (design 2.2)

Phút trong ngày: `06:00` = 360, `23:00` = 1380, `24:00` = 1440.

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-050 | BR-06 `minPriceWithinHours` | `(rules, 360, 1380)` với: `[]`; chỉ `05:00–06:00 @50k` (chạm mép mở); chỉ `23:00–24:00 @50k` (chạm mép đóng); `22:00–24:00 @60k` + `06–22 @150k`; T2 `@200k`, CN `@120k`; khung cũ chồng nhau `[06–17 @200k, 16–20 @100k]`; giá `10001` | `null`; `null`; `null`; `60000`; `120000` (min mọi ngày); `100000`; `10001`. Kiểu trả về `Prisma.Decimal` (không `number`) | Unit – `browse.calc.test.ts` | Pass |
| TC-051 | BR-08, Q9 `groupPriceTable` | (a) T2–T6 cùng `[06–17, 17–23]`, T7 = CN; (b) T2 và T4 giống nhau, T3 khác; (c) chỉ CN có khung; (d) khung truyền lộn thứ tự; (e) giống giờ khác giá giữa T2 và T3; (f) khung `05:00–07:00` và `22:00–24:00` với giờ mở `06:00–23:00`; (g) khung `05:00–06:00`; (h) cụm đóng `24:00` | (a) 2 nhóm `[1..5]`, `[6,0]`; (b) nhóm `[1,3]` đứng trước nhóm `[2]`; (c) nhóm `[1..6]` `slots: []` trước, nhóm `[0]` sau (thứ tự theo ngày đầu tiên T2 → CN); (d) slots sắp theo giờ; (e) 2 nhóm khác nhau; (f) cắt thành `06:00–07:00`, `22:00–23:00`; (g) bị bỏ; (h) `endTime: "24:00"` giữ nguyên chuỗi. Giá là chuỗi | Unit – `browse.calc.test.ts` | Pass |
| TC-052 | BR-04, Q4 `isCourtFreeFor` | Giá kín `06–23`, mở `06:00–23:00`, `now` = 14:10 hôm nay; khung 60 phút bắt đầu: `18:00` ngày mai; `22:00` (kết thúc bằng giờ đóng); `22:30`; `05:30`; `18:00` với hở giá `18:30–19:00`; `rules: []`; bắt đầu = `now`; bắt đầu = `now + 1 ms` (giả lập); đơn `17:00–18:00`, `19:00–20:00`, `18:30–18:45` | `true`, `true`, `false`, `false`, `false`, `false`, `false`, `true`; đơn chạm mép → `true`, đơn chồng → `false` | Unit – `browse.calc.test.ts` | Pass |
| TC-053 | BR-09 `buildCourtCells` (**bắt buộc**, ưu tiên trạng thái) | Dựng ô sao cho trùng nhiều điều kiện: ô đã qua + có đơn + hở giá; ô có đơn + hở giá; ô hở giá; ô bình thường. Ca thêm: `open = 360, close = 1380` → 34 ô; `close = 1440` → ô cuối `23:30`; `open = close − 30` → 1 ô; đơn `18:00–19:30` → 3 ô; đơn kết thúc `19:30` → ô `19:30` không bị; hở `11:00–13:00` → 4 ô; khung ngoài giờ không sinh ô; `now` 14:10 → ô `14:00` `PAST`, `14:30` không; `now` = 14:30 đúng → ô `14:30` `PAST` | Thứ tự: `PAST` → `BOOKED` → `UNAVAILABLE` → `AVAILABLE`; số ô và trạng thái đúng từng ca; `start` dạng `HH:mm`. Kết quả không đổi khi `process.env.TZ` khác nhau | Unit – `browse.calc.test.ts` | Pass |

### 6. Hàm ngày giờ VN (`utils/time.ts`, design 2.1, BE-1)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-060 | BR-03 `vietnamDateString` | `2026-11-11T16:30:00Z` (23:30 VN), `16:59:59.999Z`, `17:00:00Z`, `17:10:00Z` (00:10 VN 12/11), `2026-12-31T17:00:00Z` | `"2026-11-11"`, `"2026-11-11"`, `"2026-11-12"`, `"2026-11-12"`, `"2027-01-01"`; giống nhau với `TZ=UTC`, `Asia/Ho_Chi_Minh`, `America/New_York` | Unit – `time.test.ts` | Pass |
| TC-061 | `addDaysToDateString` | `("2026-11-25", 13)`, `("2026-12-25", 13)`, `("2028-02-28", 1)`, `("2027-02-28", 1)`, `("2026-11-01", -1)` | `"2026-12-08"`, `"2027-01-07"`, `"2028-02-29"`, `"2027-03-01"`, `"2026-10-31"` | Unit – `time.test.ts` | Pass |
| TC-062 | `vietnamDayStartUtc`, `dayOfWeekOfDateString` | `vietnamDayStartUtc("2026-11-12")`, `("2027-01-01")`; `dayOfWeekOfDateString` cho `2026-11-15`, `2026-11-14`, `2026-11-16`, `2028-02-29` | `2026-11-11T17:00:00.000Z`, `2026-12-31T17:00:00.000Z`; `0` (CN), `6`, `1`, `2`; không phụ thuộc `TZ` máy | Unit – `time.test.ts` | Pass |
| TC-063 | `isRealDateString` | `2026-02-30`, `2027-02-29`, `2028-02-29`, `2026-13-01`, `2026-00-10`, `2026-11-31`, `2026-11-30` | Chỉ `2028-02-29`, `2026-11-30` là `true` | Unit – `time.test.ts` | Pass |

### 7. Schema và parity (design 2.1, BE-4, FE-2)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-070 | BR-07, Q6 `browseDateSchema` | Giả giờ 11/11 14:10 VN: `2026-11-11`, `2026-11-24`, `2026-11-25`, `2026-11-10`, `""`, `"2026-11-1"`; giả giờ `23:59:59` VN rồi `00:00:00` VN 12/11 với `2026-11-11` | Hợp lệ: hôm nay, `+13`; còn lại lỗi "Chỉ xem được từ hôm nay đến 13 ngày tới". `2026-11-11` hợp lệ lúc 23:59:59, lỗi lúc 00:00:00 ("hôm nay" đọc lúc parse) | Unit – `browse.schema.test.ts` | Pass |
| TC-071 | Design 2.1 (schema danh sách) | Mặc định khi thiếu; `minPrice = maxPrice = 150000`; `0` và `10000000`; `q` 2 ký tự sau trim, `q` NFD; `time` thiếu `date`; `minPrice > maxPrice` | Mặc định `page 1`, `pageSize 12`, `sort "name"`; biên hợp lệ; `q` trả về đã NFC + trim; `time` thiếu `date` → lỗi ở field `date` "Vui lòng chọn ngày"; `minPrice > maxPrice` → "Khoảng giá không hợp lệ" | Unit – `browse.schema.test.ts` | Pass |
| TC-072 | Design 2.1 (parity web ↔ API) | Cùng bộ ca qua schema API (chặt) và `parseVenueSearch` web (mềm): ngày `+0`, `+13`, `+14`, `2026-02-30`; `time=18:15`; giá `150500`; `q` 1 ký tự; `page=0` | Ca API báo lỗi thì web **bỏ** đúng tham số đó; ca API hợp lệ thì web giữ; hằng số `PAGE_SIZE`, `MAX_DAYS_AHEAD`, mốc giá dùng chung, giống nhau | Unit – `web/src/features/browse/browse.parity.test.ts` | Pass |

### 8. Môn, sitemap API (design 2.3, 2.7, TL-6)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-080 | AC-01.1, AC-01.6, TL-6 | Môn: "QA Pickleball" (có sân hiển thị), "QA Môn ngừng" (có sân hoạt động), "QA Môn trống" (hoạt động, 0 sân), "QA Môn ẩn" (hoạt động, chỉ có sân ngừng hoặc sân thuộc cụm ngừng); V1 | Chỉ "QA Pickleball" (và môn seed hợp lệ); sắp theo `name`; mỗi phần tử đúng `{ id, name }` | API – `browse.int.test.ts` | Pass |
| TC-081 | AC-05.4, BR-02, Q2 | Cụm hiển thị A, B; cụm ngừng; cụm 0 sân hiển thị; V5 | Chỉ A, B, sắp theo `slug`; `updatedAt` ISO bằng `venues.updated_at`; đổi giá sân con không đổi `updatedAt` (TL-9) | API – `browse.int.test.ts` | Pass |

### 9. Số câu truy vấn – không N+1 (design 2.4..2.6, BE-6)

Đếm bằng `$on("query")` / spy; so số câu giữa bộ dữ liệu nhỏ và lớn (không so con số tuyệt đối vì Prisma nạp quan hệ bằng câu `IN` theo lô).

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-090 | Design 2.4 | V2 với 1 cụm × 1 sân, rồi 10 cụm × 3 sân (mỗi sân 7 ngày giá); lặp với `date&time` tương lai; với `date&time` đã qua | Số câu **bằng nhau** giữa 1 và 10 cụm ở mỗi ca. Không `date&time`: không có câu đọc `bookings`. Có `date&time` tương lai: đúng **1** câu `bookings` (`court_id IN (...)`, `status <> CANCELLED`, khoảng giờ). Khung đã qua: 0 câu `bookings` | API – `browse.query.int.test.ts` | Pass |
| TC-091 | Design 2.5, 2.6 | V3 và V4 cho cụm 1 sân rồi cụm 6 sân (có đơn) | Số câu không đổi theo số sân; V4 đúng 1 câu `bookings`, chỉ `select` `courtId, startAt, endAt`, lọc `status IN (PENDING, CONFIRMED, CHECKED_IN)`, chỉ nạp `price_rules` của `dayOfWeek` ngày đó | API – `browse.query.int.test.ts` | Pass |

### 10. Dữ liệu mẫu (Q15, TL-11, design 3, BE-10)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-100 | TL-11 | `cd api && npm run db:seed` 2 lần; đếm đơn của `customer@demo.local` và đơn tương lai của `khach2@demo.local` sau mỗi lần; đăng nhập `khach2@demo.local` / `Demo@12345` | Không lỗi; `khach2` là `CUSTOMER`, đăng nhập được; số đơn tương lai của `khach2` **không nhân đôi**; đơn của `customer@demo.local` (id, giá, trạng thái) không đổi; `docs/api/README.md` có `khach2@demo.local` | Thủ công | Pass (seed 4 lần: đơn `customer` giữ nguyên id/giá/trạng thái, đơn tương lai `khach2` không nhân đôi, `khach2` đăng nhập được) |
| TC-101 | Q15, BR-02 | Sau seed: V2, V5, V3 cho "Nhà thi đấu Bình Minh", "Sân Pickleball Gió Nam", "Sân bóng Hoàng Hôn" | ≥ 3 cụm hiển thị, đủ 3 môn; Bình Minh `05:00–22:00`, mô tả nhiều dòng; Gió Nam: V3 `200` `courts: []`, **không** có trong V2 / V5; Hoàng Hôn: V3 `404`, không có trong V2 / V5 | Thủ công | Pass |
| TC-102 | Q15, BR-09 (đủ 4 trạng thái trên lưới) | Sau seed, V4 Bình Minh ngày mai và các ngày có đơn của `khach2`; kiểm DB | Sân thiếu giá của Bình Minh: ô `11:00`–`12:30` = `UNAVAILABLE` **mọi ngày**. Đơn `khach2`: ngày mai `18:00–19:30 CONFIRMED` → 3 ô `BOOKED`; ngày mai `20:00–21:00 CANCELLED` → 2 ô `AVAILABLE`; `+5` `19:00–20:00 PENDING` → `BOOKED`; `+12` `07:00–08:00 CONFIRMED` → `BOOKED`; đơn hôm nay ở sân Pickleball đầu tiên ("Sân 1") của CLB Pickleball Sao Mai (TL-12), bắt đầu mốc 30 phút kế tiếp sau `giờ chạy seed + 2 giờ`, dài 60 phút → 2 ô `BOOKED`; không có đơn này nếu giờ kết thúc vượt giờ đóng cửa (Q-QA-10). `totalPrice` khớp `calcPriceFromRules`; không có 2 đơn chưa huỷ chồng giờ cùng sân | Thủ công | Pass (đơn "hôm nay" bị bỏ đúng Q-QA-10 vì seed chạy sau 20:00; giá khớp bảng giá; 0 đơn chồng giờ) |

### 11. Tiện ích web (FE-1..FE-3, FE-10)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-110 | AC-02.6, BR-04 `parseVenueSearch` | `searchParams` đủ hợp lệ; rồi từng tham số sai riêng lẻ (`sport` không có trong danh sách môn, `q` 1 / 101 ký tự, `maxPrice=150500` / không thuộc mốc, `date` `+14`, `time=18:15`, `minPrice=100000`, `time` không `date`, `page=0`, `page=abc`); giá trị mảng (`sport=["1","2"]`); `q=""`, `sport=""` (form GET gửi ô trống) | Chỉ tham số sai bị bỏ, các tham số khác giữ nguyên; `minPrice` luôn bị bỏ (Q-QA-08); không ném lỗi; giá trị rỗng coi như không có | Unit – `web/src/features/browse/search-params.test.ts` | Pass |
| TC-111 | AC-01.2 `buildVenueSearch` | `{ sport: 2, date: "2026-11-12", time: "18:00" }`; không `time`; "Tất cả môn"; `q = "Sân A&B"`; `page = 1` | `sport=2&date=2026-11-12&time=18:00`; không có `time=`; không có `sport=`; `q` được mã hoá URL (`%26`); `page=1` không ghi ra | Unit – `search-params.test.ts` | Pass |
| TC-112 | BR-03, BR-07 `dates.ts` | Giả giờ 09/11 (T2) 14:10 VN, 23:30 VN, 00:10 VN; chạy với `TZ=America/New_York` | `vnToday()` theo giờ VN; `browseDates` 14 ngày từ hôm nay; nhãn dải ngày "Hôm nay", "T3" / "10/11"…, "CN"; nhãn ô chọn trang chủ "Hôm nay, 09/11", "Thứ 3, 10/11"; `isBrowseDate` đúng biên `+0`/`+13`/`+14`/hôm qua | Unit – `dates.test.ts` | Pass |
| TC-113 | AC-05.2 `venueTitle`, `venueDescription` | Có / không giá; mô tả nhiều dòng + nhiều khoảng trắng; mô tả 159, 160, 161, 400 ký tự (có dấu); mô tả 1 từ dài 300 ký tự; mô tả rỗng / `null`; cụm đóng `24:00` | Title "<Tên> – Đặt sân online, giá từ 120.000 ₫/giờ", không giá thì bỏ vế giá; description gộp khoảng trắng, ≤ 160 ký tự **tính cả "…"** (Q-QA-12), cắt ở ranh giới từ, ≤ 160 không thêm "…"; từ dài vẫn bị cắt cứng; rỗng → "<tên> tại <địa chỉ>, mở cửa 06:00 – 24:00" | Unit – `seo.test.ts` | Pass |
| TC-114 | AC-05.3, BR-11 (**bắt buộc**, JSON-LD) | `venueJsonLd(venue, siteUrl)` + render `JsonLd` với mô tả `</script><script>alert(1)</script>` và tên chứa `<b>`; cụm đóng `24:00`; cụm không giá | `@type: "SportsActivityLocation"`, `name`, `url = <SITE_URL>/venues/<slug>`, `address` `PostalAddress` + `addressCountry: "VN"`, `openingHoursSpecification` 7 ngày, `closes "23:59"` khi `24:00`, `priceRange "Từ 120.000 ₫/giờ"` (không giá → không có khoá). HTML render: không có `<` thô nào trong nội dung script (chỉ `<`), chỉ đúng 1 `</script>`; `JSON.parse` lại ra đúng dữ liệu gốc | Unit – `seo.test.ts`, `components/json-ld.test.tsx` | Pass |
| TC-115 | AC-03.2, BR-08 nhãn nhóm ngày | `[1,2,3,4,5]`, `[6,0]`, `[1,3,5]`, `[1,2,3,5]`, `[1..6,0]`, `[3]`; nhóm `slots: []` | "Thứ 2 – Thứ 6", "Thứ 7, Chủ nhật", "Thứ 2, Thứ 4, Thứ 6", "Thứ 2 – Thứ 4, Thứ 6", "Cả tuần", "Thứ 4" (Q-QA-05); nhóm rỗng hiện "Chưa nhận đặt" | Unit – `price-groups.test.ts` | Pass |
| TC-116 | Q12, TL-5 `sport-image` | "Bóng đá mini", "bong da", "Pickleball", "PICKLEBALL", "Cầu lông" (NFC và NFD), "Tennis" | Ảnh tương ứng `bong-da.svg`, `pickleball.svg`, `cau-long.svg`; môn lạ → `san-the-thao.svg`; `alt` "Minh hoạ sân <môn>" | Unit – `sport-image.test.ts` | Pass |
| TC-117 | Design 2.9, CLAUDE.md (lỗi tiếng Việt) | `errors.ts` với `BAD_REQUEST`, `VENUE_NOT_FOUND`, `TOO_MANY_REQUESTS`, `INTERNAL_ERROR`, `NETWORK_ERROR`, `INVALID_RESPONSE`, mã lạ | Câu đúng bảng 2.9 ("Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút", "Không tải được lịch sân"…); mã lạ → câu chung; không chứa mã HTTP / tên mã | Unit – `errors.test.ts` | Pass |
| TC-118 | ADR-0006, design 4.1 (**bắt buộc**, `server.ts`) | Mock `fetch` và `next/headers`: `publicApiGet` với API `200`, `404`, `500`, lỗi mạng; `forwardClientIp: false` và `true`; `revalidate: 300` và `false`; gọi `getVenue(slug)` 2 lần trong cùng request | `404` → `null`; `500` / mạng → ném `ApiError`. `forwardClientIp: false`: **không** gọi `headers()`, request có `x-internal-key`, **không** có `x-client-ip`. `true`: có `x-client-ip`. `revalidate: 300` → `next: { revalidate: 300 }`; `false` → `cache: "no-store"`. `getVenue` chỉ `fetch` 1 lần; `getSports`/`getFeaturedVenues`/`getVenue`/`getSitemapVenues` không gửi IP, `searchVenues` gửi IP | Unit – `server.test.ts` | Pass |
| TC-119 | AC-05.4, BR-11 `sitemap.ts`, `robots.ts`, `site.ts` | Mock `getSitemapVenues` trả 2 cụm; mock lỗi; `SITE_URL` không đặt / có dấu `/` cuối | Sitemap: `/`, `/venues`, `/venues/<slug>` × 2 với `lastModified = updatedAt`, URL tuyệt đối theo `SITE_URL` (mặc định `http://localhost:3000`, không `//`); lỗi API → ném lỗi (không trả sitemap thiếu). Robots: `disallow` `/admin`, `/staff`, `/account`; `sitemap: <SITE_URL>/sitemap.xml` | Unit – `app/sitemap.test.ts`, `app/robots.test.ts`, `lib/site.test.ts` | Pass |
| TC-120 | BR-03 định dạng | `formatPricePerHour("120000")`, `formatOpeningHours("06:00", "23:00")`, `("05:30", "24:00")` | `"120.000 ₫/giờ"`, `"06:00 – 23:00"`, `"05:30 – 24:00"` | Unit – `lib/format.test.ts` | Pass |

### 12. SEO, build, ISR (US-05, BR-11, design 4.1..4.6)

Chạy trên bản build (`npm run build && npm run start`) với API + dữ liệu seed; xem HTML bằng `curl` (không chạy JS).

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-130 | BR-11, Q10, TL-3 (**bắt buộc**, ISR) | Tắt API rồi `cd web && npm run build`; đọc bảng route; `grep` `headers(`, `cookies(`, `searchParams` trong `app/venues/[slug]/**` và các file nó import phía server | Build pass khi **không có API**; `/venues/[slug]` là ISR (● / "SSG" kèm revalidate `5m`), **không** phải ƒ (dynamic); `/`, `/venues`, `/sitemap.xml` là ƒ; `/opengraph-image` tĩnh. Trang chi tiết không gọi `headers()` / `cookies()` / đọc `searchParams` ở server | Thủ công (log `npm run build`) | Pass (API tắt; `/venues/[slug]` ●, `/`, `/venues`, `/sitemap.xml` ƒ, `/opengraph-image` ○; Next 16 không in cột revalidate) |
| TC-131 | AC-05.1 (HTML không cần JS) | `curl` `/`, `/venues`, `/venues/<slug Bình Minh>` | `/`: `h1`, nhãn ô tìm, tên các cụm nổi bật. `/venues`: tên, địa chỉ, giờ mở cửa các cụm, link phân trang. Chi tiết: tên, địa chỉ, giờ mở cửa, mô tả, bảng giá của **mọi** sân con (kể cả tab không chọn). Mỗi trang đúng **1** `<h1`; có `<nav`, `<main`; chi tiết có `<article`; `<html lang="vi">` | Thủ công | Pass |
| TC-132 | AC-05.2, BR-11, TL-7 (metadata, canonical) | `curl` lấy `<title>`, `meta description`, `link rel="canonical"` của: `/`; `/venues`; `/venues?sport=<id>`; `/venues?page=1`; `/venues?page=2`; `/venues?sport=<id>&page=2`; `/venues?page=99` (ít trang hơn) | `/`: canonical `<SITE_URL>/`. `/venues`: title "Tìm sân thể thao", description cố định, canonical `<SITE_URL>/venues`. Có bộ lọc → canonical `/venues`. `page=1` → `/venues`. `page=2` không lọc → `/venues?page=2` (TL-7). `page=99` (không lọc) → canonical `/venues?page=<trang cuối thực>`, URL không bị chuyển hướng (Q-QA-07). URL canonical tuyệt đối (`metadataBase`) | Thủ công | Pass (đo với 15 cụm: `page=2` → `/venues?page=2`, `page=99` → `/venues?page=2`; `/` canonical `http://localhost:4000` – Next bỏ `/` cuối, tương đương) |
| TC-133 | AC-05.2 (trang chi tiết) | `curl` `/venues/<slug>` cụm có mô tả và cụm không mô tả / không giá | `<title>` đúng `venueTitle` (tiêu đề tuyệt đối, không bị nối thêm hậu tố mẫu); `description` đúng `venueDescription`; canonical `<SITE_URL>/venues/<slug>`; `og:type website`, `og:url`, `og:title`, `og:description`, `og:image` (+ `width 1200`, `height 630`, `alt`) | Thủ công | Pass |
| TC-134 | Q12, TL-10 (ảnh OG) | Mở `/opengraph-image`; dán link chi tiết vào trình xem trước (Facebook Sharing Debugger / opengraph.xyz) khi có URL công khai | PNG 1200×630, chữ tiếng Việt có dấu hiển thị đúng (font Be Vietnam Pro); trang con kế thừa ảnh | Thủ công | Pass (PNG 1200×630, chữ có dấu đúng) · Xem trước Facebook/Zalo: Thủ công – chờ nghiệm thu |
| TC-135 | AC-05.3, BR-12 (**bắt buộc**, XSS) | Admin sửa mô tả cụm thành `</script><script>alert(1)</script>\n<img src=x onerror=alert(2)> **đậm**`, tên chứa `<b>QA</b>`; chờ revalidate rồi mở trang chi tiết; kiểm JSON-LD bằng Rich Results Test / validator.schema.org | Không có hộp `alert`; mô tả hiện nguyên văn (thấy chữ `<img …>`, `**đậm**`), giữ xuống dòng; trang không vỡ; JSON-LD hợp lệ, không lỗi cú pháp | Thủ công (+ TC-114) | Pass (không `alert`, mô tả hiện nguyên văn, JSON-LD không có `<` thô) · Rich Results Test: Thủ công – chờ nghiệm thu |
| TC-136 | AC-05.4, BR-11 | Mở `/sitemap.xml`, `/robots.txt` | Sitemap có `/`, `/venues` và slug mọi cụm hiển thị của seed; **không** có Hoàng Hôn, Gió Nam; `lastmod` có giá trị. Robots: `Disallow: /admin`, `/staff`, `/account`; dòng `Sitemap: <SITE_URL>/sitemap.xml` | Thủ công (+ TC-119) | Pass |
| TC-137 | AC-03.3, Q13 (404 noindex) | `curl -i` `/venues/khong-ton-tai`, slug Hoàng Hôn, slug viết hoa của cụm thật, `/venues/a`; mở trình duyệt | HTTP **404**; có `<meta name="robots" content="noindex…">`; `h1` "Không tìm thấy cụm sân"; nút "Xem các cụm sân khác" → `/venues`. Gió Nam: HTTP `200`, "Cụm sân tạm thời chưa có sân nhận đặt" | Thủ công | **Fail** – BUG-01 |
| TC-138 | AC-05.5, AC-04.8, Q10 (độ tươi) | Mở chi tiết cụm (bản build); admin đổi tên cụm; tải lại trước và sau 5 phút. Tạo đơn mới (Postman / Prisma) rồi: tải lại, đổi ngày rồi quay lại, chuyển tab rồi quay lại. Admin ngừng cụm khi trang đang mở | Tên mới xuất hiện chậm nhất ~5 phút (lần tải đầu sau hạn có thể còn bản cũ, lần sau là bản mới). Lưới thấy ô `Đã đặt` ngay ở cả 3 cách (có request `availability` mới, response `no-store`). Cụm ngừng: lưới báo "Cụm sân không còn nhận đặt" | Thủ công | Pass (đổi tên hiện sau ~5 phút 30 giây; đơn mới thấy ngay khi quay lại tab / đổi ngày / tải lại; ngừng cụm → "Cụm sân không còn nhận đặt") |

### 13. Giao diện (`web/`, Figma 2026-11-11)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-150 | AC-01.1, TL-8 | Mở `/` chưa đăng nhập (375px và 1440px) | `h1` "Đặt sân thể thao online, xem giờ trống ngay"; Môn: "Tất cả môn" + chỉ môn của V1; Ngày: 14 mục, mặc định "Hôm nay, dd/MM"; Giờ: "Giờ bất kỳ" + `05:00`…`23:00` bước 30 phút (37 mốc); mỗi ô có `label` gắn đúng, cao ≥ 44px; mobile xếp dọc, nút rộng hết hàng; desktop 1 hàng | Thủ công | Pass |
| TC-151 | AC-01.2 (**bắt buộc**) | Chọn Pickleball, ngày `+1`, `18:00` → "Tìm sân"; bỏ trống giờ; "Tất cả môn" | Lần lượt `/venues?sport=<id>&date=<yyyy-MM-dd>&time=18:00`; không có `time`; không có `sport` | Thủ công (+ TC-111) | Pass |
| TC-152 | AC-01.3, AC-01.4, BR-05 (cụm nổi bật) | 375px và 1440px với seed; chặn `/api/venues` trả 500; DB không có cụm hiển thị; chặn `/api/sports` | Mobile 1 cột **6 thẻ** + nút "Xem tất cả cụm sân"; desktop 3 × 2 + link bên phải tiêu đề. Thẻ: ảnh môn có `alt`, tên, địa chỉ cắt `…`, nhãn môn, "Giá từ 80.000 ₫/giờ" hoặc "Chưa có giá"; cả thẻ là link `/venues/<slug>`. Lỗi: "Không tải được cụm sân nổi bật" + "Thử lại", ô tìm vẫn dùng được. Rỗng: "Chưa có cụm sân nào nhận đặt", ẩn lưới và link "Xem tất cả". `/api/sports` lỗi: ô Môn chỉ còn "Tất cả môn". Thẻ môn → `/venues?sport=<id>` | Thủ công | Pass (6 thẻ, mobile 1 cột / desktop 3 × 2) · Khối lỗi / rỗng / `/api/sports` lỗi: Thủ công – chờ nghiệm thu (tắt API thì Next vẫn trả bản cache 60 giây) |
| TC-153 | AC-01.5, AC-02.6 | Mở ô Ngày trang chủ; mở `/venues?date=<+14>`, `?date=<hôm qua>&time=18:00`, `?sport=abc`, `?maxPrice=150500`, `?time=18:15`, `?page=0`, `?page=99`, `?q=a` | Ô chọn không có ngày ngoài 14 ngày. `/venues`: **không** trang lỗi; tham số sai bị bỏ, phần hợp lệ vẫn lọc; `?minPrice=` bị bỏ (Q-QA-08); `page=99` hiện trang cuối, giữ nguyên URL, phân trang đánh dấu đúng trang cuối (Q-QA-07) | Thủ công | Pass |
| TC-154 | AC-02.1, AC-02.4 | `/venues` với seed; `/venues?date=<+1>&time=18:00` | Thẻ có giờ mở cửa "06:00 – 23:00"; dòng tóm tắt "Còn trống 18:00 – 19:00, dd/MM/yyyy" + số kết quả (Q-QA-09); link thẻ mang `?date=<+1>`; chỉ `date` thì link vẫn mang `?date=` | Thủ công | Pass |
| TC-155 | Design 4.3 (bộ lọc) | 375px: bấm "Bộ lọc (2)" khi URL có 2 bộ lọc; chọn Giá "Đến 150.000 ₫" + "Lọc"; "Xoá bộ lọc". 1280px: cột trái. Tắt JavaScript, gửi form | Mobile: `Sheet` mở từ dưới, đóng được bằng Esc / nút đóng, focus quay về nút mở; 5 mốc giá "Tất cả", 100k, 150k, 200k, 300k; áp dụng → URL mới, về trang 1. Desktop: cột trái cố định. **Không JS**: form `GET` `/venues` chạy, kết quả đúng, ô trống không làm hỏng URL | Thủ công | **Fail** – BUG-02 (Sheet, mốc giá, Esc, focus, desktop: Pass; không JS: Fail) |
| TC-156 | Q11 (phân trang) | 14+ cụm (thêm qua admin hoặc DB dev); xem `/venues` và trang 2 với bộ lọc | `nav aria-label="Phân trang"`, link `<a href="/venues?…&page=n">` giữ nguyên bộ lọc; trang hiện tại `aria-current="page"`; trang đầu không có "Trang trước" bấm được, trang cuối không có "Trang sau" bấm được | Thủ công | Pass |
| TC-157 | AC-02.5, AC-02.7, BR-14 (4 trạng thái `/venues`) | Network "Slow 3G" đổi bộ lọc; chặn `/api/venues` 500 / mất mạng / 429; bộ lọc không khớp | Skeleton 6 thẻ khi đổi bộ lọc và khi vào trang; lỗi: "Không tải được danh sách cụm sân" + "Thử lại" (bấm lại có dữ liệu), 429 → "Bạn thao tác quá nhanh…", không hiện mã HTTP; rỗng: "Không tìm thấy cụm sân phù hợp" + "Xoá bộ lọc" → `/venues` | Thủ công | Thủ công – chờ nghiệm thu (lỗi mạng + "Thử lại", rỗng + "Xoá bộ lọc": Pass; skeleton khi API chậm và 429 chưa tái hiện được) |
| TC-158 | AC-03.1, BR-12 (thông tin cụm) | Mở chi tiết Bình Minh ở 375px và 1440px | Breadcrumb "Trang chủ › Tìm sân › <Tên>" (link đúng, tên dài cắt `…` trên mobile); `article`: ảnh 16:9, `h1`, địa chỉ, "Mở cửa 05:00 – 22:00", nhãn môn, "Giá từ …", mô tả giữ xuống dòng | Thủ công | Pass |
| TC-159 | AC-03.2, Q9 (bảng giá) | Mobile: đổi tab sân con; desktop: bấm tên sân ở cột trái; xem sân có ngày không có khung | Tiêu đề "Bảng giá · Sân 1 · Pickleball"; nhóm ngày đúng TC-115, dòng "06:00 – 17:00 · 120.000 ₫/giờ"; ngày không khung → "Chưa nhận đặt"; đổi sân → bảng giá đổi theo; desktop hàng sân đang chọn nền `muted` + chữ "Đang xem giá", bảng giá nằm dưới bảng lưới | Thủ công | Pass |
| TC-160 | AC-04.4, BR-07 (dải ngày) | Mở `/venues/<slug>`; `?date=<+3>`; `?date=<+14>`, `?date=abc`; bấm ngày khác; dùng Tab vào dải rồi ← → | 14 nút, đầu là "Hôm nay"; `role="radiogroup"`, mỗi nút `role="radio"` + `aria-checked`; `?date` hợp lệ → chọn sẵn, sai → hôm nay; bấm ngày → URL `?date=` đổi bằng `replaceState` (không tải lại trang, không thêm lịch sử), lưới cũ mờ + spinner rồi lưới mới; ← → chuyển ngày, nút đang chọn cuộn vào giữa; mobile dải cuộn ngang **trong** dải | Thủ công | Pass |
| TC-161 | AC-04.6, BR-14 (**bắt buộc**, 375px) | DevTools / Playwright 375 × 812 | Tab sân con "Sân 1 · Pickleball" cuộn ngang trong thanh tab; lưới **4 cột**; mỗi ô ≥ 44 × 44px (đo `getBoundingClientRect`); `document.documentElement.scrollWidth ≤ 375` (trang không cuộn ngang); đổi tab → lưới và bảng giá đổi | Thủ công | Pass |
| TC-162 | AC-04.6 (desktop), Figma (tự cuộn) | 1280px và 1440px: cuộn ngang bảng; mở hôm nay lúc 14:10 (giả giờ trình duyệt bằng Playwright `clock`); mở ngày mai; hôm nay trước giờ mở cửa và sau giờ đóng cửa | Bảng sân × giờ, cột tên sân `sticky` không trôi khi cuộn ngang, chỉ khung bảng cuộn (trang không cuộn ngang). Hôm nay: tự cuộn tới cột giờ hiện tại (`14:00`/`14:30` nằm trong vùng nhìn thấy); ngày khác: bắt đầu từ giờ mở cửa; tự cuộn tới ô đầu tiên không phải "Đã qua"; chọn lại "Hôm nay" từ ngày khác cũng tự cuộn; trước giờ mở → đầu bảng; sau giờ đóng → cuối bảng; 375px không tự cuộn (Q-QA-04) | Thủ công | Pass |
| TC-163 | AC-04.1, BR-09, Figma 2026-11-11 (hình thức 4 trạng thái) | Xem lưới Bình Minh ngày mai (có đủ 4 trạng thái từ seed) ở 375px và 1440px; đo tương phản bằng DevTools | **Trống**: nền xanh lá nhạt (emerald-50), viền + dấu tích emerald-700, chữ emerald-800, chữ "Trống". **Đã đặt**: nền #404040, chữ trắng + khoá "Đã đặt". **Nghỉ**: sọc chéo + biểu tượng `Ban` + chữ **"Nghỉ"** (không còn "Không nhận"); chú giải ghi "Nghỉ – không nhận đặt". **Đã qua**: chữ + icon #737373, **không** mờ `opacity`, tương phản chữ ≥ 4.5:1 (ui-design: 4.7:1). Chú giải đủ 4 mục; phân biệt được khi xem ở chế độ thang xám (không chỉ dựa vào màu) | Thủ công | Pass |
| TC-164 | AC-04.1, AC-04.5, BR-13, BR-14 (**bắt buộc**, ô là link + bàn phím) | Kiểm DOM; chỉ dùng bàn phím (Tab / Shift+Tab / Enter) trên lưới mobile và bảng desktop; xem tab Network khi rê chuột qua ô | Ô Trống là `<a href="/booking/new?courtId=<id>&date=<yyyy-MM-dd>&start=<HH:mm>">` (ví dụ `start=18:00`), không có request prefetch `/booking/new`; ô khác là `span` thường, không nhận focus; không ô nào có `aria-label`; tên đọc bắt đầu bằng chữ hiển thị + chữ `sr-only` (WCAG 2.5.3, đổi 2026-11-27): mobile "18:00 Trống, Sân 1" / "18:00 Đã đặt, Sân 1" / "18:00 Nghỉ, không nhận đặt, Sân 1" / "18:00 Đã qua, Sân 1", desktop "Trống, Sân 1, 18:00"; axe 375 / 1280px không có `label-content-name-mismatch`; Tab chỉ dừng ở ô Trống, có vòng focus rõ; Enter mở trang đặt | Thủ công + `web/src/features/browse/components/slot-cell.test.tsx`, `grid.test.ts` | Pass (2026-11-27: kỳ vọng mới, axe 0 lỗi; xem BUG-04 cho tab sân con) |
| TC-165 | AC-04.5, Q7b | Chưa đăng nhập bấm ô Trống `18:00` Sân 1 ngày `+1` | Chuyển tới `/booking/new?courtId=<id>&date=<+1>&start=18:00` (tham số đúng, ngày dạng `yyyy-MM-dd`); trang đặt sân (bước 5 / tạm thời) tự yêu cầu đăng nhập, không lỗi | Thủ công | Pass |
| TC-166 | AC-04.7, AC-03.4, BR-14 (4 trạng thái lưới) | "Slow 3G" lần đầu; chặn `availability` trả 500 / mất mạng / 404 / 429; cụm Gió Nam; ngày hôm nay sau giờ đóng cửa (hoặc ngày mọi ô Đã đặt / Nghỉ) | Skeleton dải ngày + tab + lưới 4 × 6 (desktop 3 hàng); lỗi: "Không tải được lịch sân" + "Thử lại", phần thông tin cụm và bảng giá **vẫn hiện**; 404: "Cụm sân không còn nhận đặt"; 429: câu tiếng Việt; Gió Nam: "Cụm sân tạm thời chưa có sân nhận đặt", ẩn lưới và bảng giá; không còn ô Trống: lưới vẫn hiện + "Ngày này đã hết giờ trống, hãy chọn ngày khác" | Thủ công | Pass |
| TC-167 | AC-04.8, design 4.4 (làm mới, nửa đêm) | Theo dõi Network: mở trang, đổi ngày, chuyển tab rồi quay lại; để trang mở qua 00:00 VN (giả giờ Playwright `clock`) rồi chọn ngày cuối dải cũ | Mỗi lần đều có request `availability` mới; dòng "Lịch cập nhật lúc HH:mm. Ô vừa có người đặt sẽ được báo khi xác nhận."; qua nửa đêm: API `400` → tự về hôm nay và tải lại **1 lần** (không lặp vô hạn), dải ngày tính lại | Thủ công | Pass |
| TC-168 | BR-03 (múi giờ, định dạng) | Playwright `timezoneId: "America/New_York"` mở `/` và chi tiết lúc 08:00 VN | "Hôm nay" và ô Đã qua theo giờ VN; ngày `dd/MM/yyyy`, giờ 24h (`18:00`, `24:00`), tiền `120.000 ₫` | Thủ công | Pass |
| TC-169 | BR-14, plan 6.2, 6.3 (Lighthouse, a11y) | Lighthouse Chrome DevTools chế độ Mobile, bản build `npm run build && npm run start`, dữ liệu seed, cửa sổ ẩn danh (Q-QA-13) cho `/` và `/venues/<slug Bình Minh>`; dùng bàn phím đi hết luồng trang chủ → `/venues` → chi tiết → ô Trống | Performance, Accessibility, Best Practices, SEO đều **≥ 90** (ghi điểm Mobile vào `progress.md`, kèm điểm Desktop tham khảo); ảnh `next/image` có `width`/`height`, font `next/font`; mọi bước làm được bằng bàn phím; nút chỉ có icon có `aria-label` | Thủ công | **Fail** – BUG-03 (trang chủ Mobile Performance 83–84) |

### 14. Kiểm tra bằng Postman (thủ công phía API)

Thư mục **Công khai – Tìm sân** trong `docs/api/sports-facility.postman_collection.json` (không cần đăng nhập).

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-180 | BR-01, US-01..US-05 | Xoá cookie `localhost`; Collection Runner cả thư mục (biến `slug`, `date` – `date` phải trong 14 ngày tới, nên tự tính trong pre-request script) | 5 request `200`, không cần đăng nhập; header `Cache-Control` đúng TC-008 | Thủ công | Pass (chạy bằng newman, 5/5 request, 14/14 kiểm tra) |
| TC-181 | AC-04.2, BR-10 | Request lưới Bình Minh ngày mai sau seed; đăng nhập `khach2@demo.local` rồi gọi lại | Ô của đơn `khach2` là `BOOKED`, ô đơn huỷ `AVAILABLE`; response chỉ có `start` + `status`, không email / tên / mã đơn; có đăng nhập hay không kết quả như nhau | Thủ công | Pass |

## Kết quả chạy và bug

### Lệnh (2026-11-11)

| Lệnh | Kết quả |
| --- | --- |
| `cd api && npm run lint && npm run typecheck` | Pass |
| `cd api && npm test` | **949/949 Pass** (43 file, 104 s). Hai lần chạy đầu fail 32 / 37 test (`1205 Lock wait timeout`, khoá ngoại `user_id` / `venue_id`, số đếm lệch) vì có tiến trình khác dùng chung DB test cùng lúc; chạy lại khi DB rảnh: sạch. `src/modules/browse` chạy riêng: 152/152 |
| `cd web && npm run lint && npm run typecheck && npm test` | Pass, **849/849** |
| `cd web && npm run build` (API tắt, `API_URL=http://localhost:5400`, `SITE_URL=http://localhost:4000`) | Pass, `/venues/[slug]` ● |
| `src/features/auth/server.test.ts` chập chờn? | **Không tái hiện**: 20 lần chạy cả bộ (có lần chạy 2 bộ song song, có lần chạy cùng `next build`) đều 849/849. Test chậm nhất của file là 1,3 s (import trang `/login` sau `vi.resetModules`), còn xa mốc 5 s. Không ghi bug; nếu gặp lại thì tăng `timeout` cho `describe` "Trang /login, /register khi đã đăng nhập" |

Thử tay: `next start -p 4000` + API `PORT=5400`, dữ liệu seed (chạy seed lại sau khi thử), Playwright 1.65 + Chrome hệ thống (375 × 812, 1280, 1440, `timezoneId` New York, `clock` qua nửa đêm, chặn `availability` 500 / 404 / 429 / mất mạng, tắt JS), `curl`, newman cho thư mục Postman. Thêm tạm 12 cụm `qa-tam-*` để thử phân trang / 6 thẻ nổi bật / canonical trang 2, đã xoá.

### Lighthouse (TC-169)

Lighthouse CLI 13.6, Chrome headless `--incognito`, bản build + `next start`, dữ liệu seed. Q-QA-13 ghi đo trong DevTools: chủ dự án đo lại khi nghiệm thu.

| Trang | Chế độ | Performance | Accessibility | Best Practices | SEO |
| --- | --- | --- | --- | --- | --- |
| `/` | **Mobile** | **84** (đo lại: 83, 83) | 96 | 96 | 100 |
| `/` | Desktop | 99 | 96 | 96 | 100 |
| `/venues/nha-thi-dau-binh-minh` | **Mobile** | **91** (đo lại: 86, 89) | 95 | 96 | 100 |
| `/venues/nha-thi-dau-binh-minh` | Desktop | 100 | 96 | 96 | 100 |

Sau khi sửa BUG-03..05 (cùng điều kiện, `next start -p 4100`, API `PORT=5500`, 3 lần đo):

| Trang | Chế độ | Performance | Accessibility | Best Practices | SEO |
| --- | --- | --- | --- | --- | --- |
| `/` | **Mobile** | **96** (96, 94) | 100 | 96 | 100 |
| `/` | Desktop | 100 | 100 | 96 | 100 |
| `/venues/nha-thi-dau-binh-minh` | **Mobile** | **99** (99, 98) | 100 | 96 | 100 |
| `/venues/nha-thi-dau-binh-minh` | Desktop | 100 | 100 | 96 | 100 |
| `/venues?sport=2` | Mobile | 94 | 100 | 96 | 100 |

### Bug

**BUG-01 – Slug viết hoa làm hỏng bộ nhớ đệm ISR của trang chi tiết (máy có ổ đĩa không phân biệt hoa thường) – Trung bình** – **Đã sửa – chờ kiểm lại** (c49316d)
- Sửa: `proxy.ts` (matcher thêm `/venues/:slug`): chỉ khác hoa thường → 308 về chữ thường; sai định dạng khác → rewrite `/venues/_` (404 + `noindex`, không gọi API). Test `proxy.test.ts`. Thử tay: `/venues/San-The-Thao-Anh-Duong` 308, chữ thường 200, `.next/server/route-cache` không có file chữ hoa / ký tự lạ.
- TC: TC-137. File: `web/src/app/venues/[slug]/page.tsx`, `web/src/proxy.ts` (chỗ nên chặn), bộ nhớ đệm `.next/server/route-cache/...`
- Bước: `next start` trên Windows (macOS mặc định cũng không phân biệt hoa thường). Mở `/venues/San-The-Thao-Anh-Duong` **trước** khi trang chữ thường được cache, rồi mở `/venues/san-the-thao-anh-duong`.
- Mong đợi: chữ hoa `404`, chữ thường `200`.
- Thực tế: chữ thường cũng `404` (Next ghi file cache `San-The-Thao-Anh-Duong.html` có `status: 404`; ổ không phân biệt hoa thường nên lượt chữ thường đọc trúng file đó, rồi giữ trong bộ nhớ). Hết khi tới hạn revalidate 5 phút hoặc khởi động lại; người ngoài lặp lại được bất cứ lúc nào để làm trang cụm sân thành 404. Chiều ngược lại: trang chữ thường đã cache thì `/venues/Nha-Thi-Dau-Binh-Minh` trả `200` kèm nội dung thật (trùng nội dung; canonical vẫn chữ thường). Linux (Vercel / Railway) phân biệt hoa thường nên không bị.
- Gợi ý: chặn ở `proxy.ts` trước ISR – đường dẫn `/venues/<slug>` không khớp `^[a-z0-9-]{3,100}$` thì trả 404 (hoặc 308 về chữ thường), để không bao giờ sinh file cache cho slug sai định dạng.

**BUG-02 – `/venues` không dùng được khi tắt JavaScript (chỉ có skeleton) – Trung bình** – **Đã sửa – chờ kiểm lại** (ac2510c)
- Sửa: bỏ `loading.tsx` của `(list)` và `Suspense` quanh kết quả / cụm nổi bật; skeleton khi đổi bộ lọc nhờ `startTransition`; mobile tắt JS hiện form cột trái (`noscript`). Thử bằng Playwright tắt JS ở 375 / 1280px: `/venues?sport=2` thấy h1, form, 2 thẻ, gửi form chạy; trang chủ thấy 3 thẻ nổi bật.
- TC: TC-155 (design 4.3: form `GET` phải chạy được khi chưa có JS). File: `web/src/app/venues/(list)/loading.tsx`, `web/src/app/venues/(list)/page.tsx`, `web/src/features/browse/components/venue-results.tsx`
- Bước: Chrome tắt JS, mở `/venues` hoặc `/venues?sport=2` (375px hoặc 1280px).
- Mong đợi: thấy `h1`, bộ lọc, kết quả; gửi form chạy được.
- Thực tế: chỉ thấy skeleton. Toàn bộ nội dung (kể cả form) nằm trong `<div hidden>` của Suspense từ `loading.tsx`, cần script React để thay vào. Trang chủ khi tắt JS: form tìm vẫn hiện, nhưng khối "Cụm sân nổi bật" bị ẩn (cùng nguyên nhân). Bot tìm kiếm không bị ảnh hưởng (Next trả HTML đầy đủ cho bot; `curl` vẫn thấy chữ trong HTML).
- Gợi ý: bỏ `loading.tsx` ở `(list)` và để form ngoài mọi Suspense; phần kết quả nếu cần skeleton khi đổi bộ lọc thì dùng trạng thái chuyển trang phía client.

**BUG-03 – Lighthouse Mobile trang chủ Performance 83–84 (< 90) – Trung bình** – **Đã sửa – chờ kiểm lại** (4ad43a2, ac2510c)
- Sửa: minh hoạ môn vẽ bằng `<svg>` trong HTML (không còn là phần tử LCP, không request), khối nổi bật ra khỏi Suspense, CSS inline, font không preload, Toaster tải sau, bỏ Zod khỏi JS trang chủ. Đo lại (Lighthouse CLI 13.6 Mobile, headless incognito, build + start, 3 lần): `/` 96 / 96 / 94, Bình Minh 99 / 99 / 98 (bảng dưới).
- TC: TC-169, BR-14 (bắt buộc ≥ 90). File: `web/src/app/page.tsx`, `web/src/features/browse/components/featured-venues.tsx`, `venue-card.tsx`
- Thực tế: 3 lần đo 84 / 83 / 83, LCP 4,2 s. Phần tử LCP là ảnh thẻ cụm nổi bật đầu tiên (nằm trong Suspense stream); có `preload` nhưng thiếu `fetchpriority="high"` (Lighthouse "lcp-discovery"); CSS chặn hiển thị ~300 ms; chunk JS `3jn…js` chạy ~0,5 s. Trang chi tiết dao động 86–91 (LCP 3,5–3,6 s, ảnh `article` cũng thiếu `fetchpriority`), sát ngưỡng.
- Gợi ý: đưa khối nổi bật (hoặc ít nhất thẻ đầu) ra ngoài Suspense / render ngay trong HTML, ảnh LCP dùng `preload` + `fetchPriority="high"` (Next 16), xem lại JS chung của layout.

**BUG-04 – Tab sân con trên mobile có `aria-controls` trỏ tới id không tồn tại – Thấp** – **Đã sửa – chờ kiểm lại** (95b8594)
- Sửa: chọn sân con là `radiogroup` (`CourtPicker`, phím ← → Home End), bỏ `Tabs`. axe (375 / 1280px) không lỗi, không còn `aria-controls` treo; Lighthouse Accessibility 100.
- TC: TC-164, TC-169 (Lighthouse Accessibility, audit `aria-valid-attr-value`). File: `web/src/features/browse/components/availability-section.tsx`
- Thực tế: dùng `Tabs` / `TabsTrigger` của Radix nhưng không có `TabsContent`, nên `aria-controls="radix-…-content-14"` không trỏ tới phần tử nào. Gợi ý: bọc lưới trong `TabsContent`, hoặc đổi sang nhóm nút `aria-pressed` như bảng desktop.

**BUG-05 – Chữ `text-muted-foreground` trên nền `bg-muted` chỉ đạt 4,34:1 (< 4,5:1) – Thấp** – **Đã sửa – chờ kiểm lại** (ac2510c, 4ad43a2)
- Sửa: mô tả hero và "<môn> · Đang xem giá" của hàng đang chọn dùng `neutral-600` (7:1 trên `muted`). axe `color-contrast` không lỗi.
- TC: TC-169 (audit `color-contrast`). File: `web/src/app/page.tsx` (đoạn mô tả hero `p.text-muted-foreground` trên nền hero `muted`), `web/src/features/browse/components/court-table.tsx` (dòng "<môn> · Đang xem giá" của hàng đang chọn, nền `bg-muted`).
- Gợi ý: dùng màu chữ đậm hơn (ví dụ `neutral-600`) khi nằm trên nền `muted`.

**BUG-06 – Khách chưa đăng nhập: console báo lỗi 401 `/api/auth/me` – Thấp** – **Ngoài phạm vi – auth** (Best Practices vẫn 96 vì lý do này)
- TC: TC-169 (Best Practices 96, audit `errors-in-console`). Ngoài phạm vi chức năng này (header dùng chung, chức năng auth). Gợi ý: API trả `200 { user: null }` cho khách, hoặc header không gọi `/me` khi không có cookie phiên.

### TC còn phần thủ công để chủ dự án nghiệm thu
- TC-134: dán link chi tiết vào Facebook Sharing Debugger / Zalo khi có URL công khai.
- TC-135: kiểm JSON-LD trang chi tiết bằng Rich Results Test / validator.schema.org.
- TC-152: khối "Cụm sân nổi bật" khi API lỗi / không có cụm / `/api/sports` lỗi (tắt API thì Next vẫn trả bản cache 60 giây nên khó tái hiện).
- TC-157: skeleton 6 thẻ khi API chậm, câu báo 429 ở `/venues`.
- TC-169: đo lại Lighthouse trong DevTools ẩn danh (Q-QA-13) sau khi sửa BUG-03; đi hết luồng bằng bàn phím trên máy thật.
- TC-137: sau khi sửa BUG-01, mở `/venues/khong-ton-tai` trên trình duyệt kiểm `h1` "Không tìm thấy cụm sân" (trang 404 hiện bằng JS, `curl` chỉ thấy `noindex` và nút "Xem các cụm sân khác").

## Tổng hợp

| Nhóm | Số TC | Unit | API | Thủ công |
| --- | --- | --- | --- | --- |
| 1. Công khai, tham số, bảo mật | 9 | 1 | 8 | 0 |
| 2. Danh sách V2 | 13 | 0 | 13 | 0 |
| 3. Chi tiết V3 | 4 | 0 | 4 | 0 |
| 4. Lưới V4 | 8 | 0 | 8 | 0 |
| 5. Hàm thuần | 4 | 4 | 0 | 0 |
| 6. Hàm ngày giờ VN | 4 | 4 | 0 | 0 |
| 7. Schema, parity | 3 | 3 | 0 | 0 |
| 8. Môn, sitemap API | 2 | 0 | 2 | 0 |
| 9. Số câu truy vấn | 2 | 0 | 2 | 0 |
| 10. Seed | 3 | 0 | 0 | 3 |
| 11. Tiện ích web | 11 | 11 | 0 | 0 |
| 12. SEO, build, ISR | 9 | 0 | 0 | 9 |
| 13. Giao diện | 20 | 0 | 0 | 20 |
| 14. Postman | 2 | 0 | 0 | 2 |
| **Tổng** | **94** | **23** | **37** | **34** |

Theo loại (mỗi TC tính một loại chính): **thành công** 45 (TC-008, 010, 012, 019, 021, 030, 033, 040, 041, 050, 051, 060..063, 071, 080, 081, 100..102, 111..113, 115..117, 119, 120, 131, 133, 134, 150..152, 154, 156, 158..160, 163..165, 169, 180) · **lỗi / dữ liệu sai** 11 (TC-004, 006, 007, 047, 070, 072, 110, 137, 153, 157, 166) · **biên** 28 (TC-011, 013..018, 020, 022, 031, 032, 042..046, 052, 053, 090, 091, 130, 132, 138, 155, 161, 162, 167, 168; gồm chạm mép giờ, nửa đêm VN, `24:00`, 14 ngày, trang vượt số trang) · **bảo mật** 10 (TC-001..003, 005, 009, 114, 118, 135, 136, 181).

Ghi chú: chức năng chỉ đọc nên không có ca "gọi trùng song song"; chống đặt trùng kiểm ở bước 5 (ADR-0001).

## Câu hỏi cho BA

Mỗi câu kèm đề xuất; không có ý kiến khác thì QA viết / chạy test theo đề xuất.

- [x] **Q-QA-01 (nhãn "Nghỉ" chưa vào requirements)** ui-design.md (2026-11-11) đã chốt chữ trên ô "Nghỉ", chú giải "Nghỉ – không nhận đặt", `aria-label` giữ "không nhận đặt"; nhưng AC-04.1, BR-09 và design 4.4 (chú giải "Không nhận") vẫn ghi tên cũ. Đề xuất: BA cập nhật AC-04.1 / BR-09 ghi "**Nghỉ** (không nhận đặt)" để tài liệu khớp giao diện. TC-163, TC-164 viết theo ui-design. **Đã chốt (2026-11-11): theo đề xuất.**
- [x] **Q-QA-02 (ô "Đã qua" mờ hay không)** AC-04.3 ghi "mờ, không bấm được", design 4.4 "mờ 50%", còn ui-design.md đã chốt "chữ xám #737373, **không** mờ" (mờ 50% dễ trượt tương phản của Lighthouse Accessibility). Đề xuất: sửa AC-04.3 và chú giải design 4.4 thành "chữ xám, không bấm được"; TC-163 kiểm tương phản chữ ≥ 4.5:1. **Đã chốt (2026-11-11): theo đề xuất.**
- [x] **Q-QA-03 (AC-01.5 "gõ tay" không kiểm được)** Ô Ngày trang chủ là `Select` 14 mục (design 4.2) nên không gõ tay được, câu "Chỉ xem được từ hôm nay đến 13 ngày tới" không bao giờ hiện trên trang chủ. Đề xuất: sửa AC-01.5 thành "ô chọn chỉ có 14 ngày; URL `/venues?date=` ngoài khoảng bị bỏ qua (AC-02.6)"; câu thông báo chỉ là message 400 của API. TC-153 viết theo đề xuất. **Đã chốt (2026-11-11): theo đề xuất.**
- [x] **Q-QA-04 (tự cuộn tới giờ hiện tại trên desktop – trường hợp biên)** Figma chốt "hôm nay tự cuộn tới giờ hiện tại" nhưng chưa nói: trước giờ mở cửa, sau giờ đóng cửa, khi người dùng chọn lại "Hôm nay" từ ngày khác, và mobile có cuộn không. Đề xuất: cuộn tới ô đầu tiên **không** phải "Đã qua"; trước giờ mở → đầu bảng; sau giờ đóng → cuối bảng; cuộn cả khi chọn lại "Hôm nay"; mobile không tự cuộn (lưới 4 cột ngắn). TC-162 viết theo đề xuất. **Đã chốt (2026-11-11): theo đề xuất.**
- [x] **Q-QA-05 (nhãn nhóm 2 ngày liền nhau và cả tuần)** AC-03.2 ví dụ "Thứ 7, Chủ nhật" (dấu phẩy) nhưng design 4.4 nói ngày liên tiếp nối bằng "–" (sẽ ra "Thứ 7 – Chủ nhật"). Nhóm đủ 7 ngày chưa có nhãn. Đề xuất: 2 ngày liền nhau dùng ", " ("Thứ 7, Chủ nhật"); từ 3 ngày liên tiếp dùng "–" ("Thứ 2 – Thứ 6"); đủ 7 ngày ghi "Cả tuần". TC-115 viết theo đề xuất. **Đã chốt (2026-11-11): theo đề xuất.**
- [x] **Q-QA-06 (từ khoá không dấu, chữ "đ", thứ tự tên)** Bảng dùng collation `utf8mb4_unicode_ci`: tìm "binh minh" ra "Bình Minh" (không phân biệt dấu), nhưng "d" và "đ" có thể không khớp nhau, và sắp "A→Z" sẽ đặt "Đ" lẫn với "D" thay vì sau "D" như từ điển tiếng Việt. Đề xuất: chấp nhận hành vi collation ở bản 1, ghi vào "giới hạn đã biết"; TC-013 chỉ kiểm "binh minh" → "Bình Minh", không kiểm "d"/"đ"; TC-010 dùng tên không dấu đầu để tránh phụ thuộc collation. **Đã chốt (2026-11-11): theo đề xuất.**
- [x] **Q-QA-07 (canonical khi `page=1` và trang vượt số trang)** TL-7 chưa nói `?page=1` và `?page=99` (bị kẹp về trang cuối) dùng canonical gì. Đề xuất: `page=1` → `/venues`; `page ≥ 2` không bộ lọc → `/venues?page=<trang thực sau khi kẹp>`; có bất kỳ bộ lọc nào → `/venues`. Không chuyển hướng `page=99` (giữ URL, hiện trang cuối). TC-132, TC-153 viết theo đề xuất. **Đã chốt (2026-11-11): theo đề xuất.**
- [x] **Q-QA-08 (`minPrice` trên URL web)** API nhận `minPrice`, nhưng bộ lọc web chỉ có các mốc "Đến …" (`maxPrice`). Chưa rõ URL `/venues?minPrice=100000` gõ tay thì web giữ hay bỏ. Đề xuất: web bỏ `minPrice` (giao diện không có ô tương ứng, tránh bộ lọc "ẩn" người dùng không thấy để xoá). TC-110 viết theo đề xuất. **Đã chốt (2026-11-11): theo đề xuất.**
- [x] **Q-QA-09 (lọc giờ trống vs lưới khi ô dài 60 phút chạm ô Nghỉ)** `/venues?time=18:00` đòi trống **trọn 60 phút**, còn lưới hiện từng ô 30 phút. Một cụm có ô `18:00` Trống nhưng `18:30` Đã đặt sẽ không có trong danh sách dù trên lưới vẫn bấm được ô `18:00`. Đề xuất: chấp nhận (đúng Q4); dòng tóm tắt đổi thành "Còn trống 18:00 – 19:00, 12/11/2026" để khách hiểu là khung 60 phút. TC-154 kiểm câu theo đề xuất nếu BA đồng ý, nếu không giữ "Còn trống lúc 18:00, …". **Đã chốt (2026-11-11): theo đề xuất.**
- [x] **Q-QA-10 (đơn seed "hôm nay 2 giờ tới")** Design ghi "hôm nay 2 giờ tới (nếu còn trong giờ mở cửa)" nhưng chưa rõ làm tròn giờ bắt đầu, thời lượng, sân nào. Đề xuất: bắt đầu = mốc 30 phút kế tiếp sau `now + 2 giờ`, dài 60 phút, ở sân Pickleball đầu tiên của Ánh Dương; bỏ qua nếu kết thúc vượt giờ đóng cửa. TC-102 chỉ kiểm khi điều kiện thoả. **Đã chốt (2026-11-11): theo đề xuất.**
- [x] **Q-QA-11 (Cache-Control của response lỗi)** Design: "chỉ đặt cho response 200; lỗi không cache" – không nói lỗi có header gì. Nếu sau này có CDN, `404` không có header vẫn có thể bị cache theo mặc định. Đề xuất: lỗi trả `Cache-Control: no-store` tường minh; TC-008 tạm chỉ kiểm "không có `public` / `max-age`" để không chặn developer. **Đã chốt (2026-11-11): theo đề xuất.**
- [x] **Q-QA-12 (giới hạn 160 ký tự của description)** AC-05.2 "160 ký tự đầu của mô tả", design "cắt ≤ 160 ở ranh giới từ + …". Chưa rõ 160 có tính dấu "…" không. Đề xuất: tổng độ dài **kể cả** "…" ≤ 160 ký tự (đếm theo ký tự NFC). TC-113 viết theo đề xuất. **Đã chốt (2026-11-11): theo đề xuất.**
- [x] **Q-QA-13 (điều kiện đo Lighthouse)** BR-14 yêu cầu ≥ 90 nhưng chưa nói đo ở chế độ nào. Đề xuất: Lighthouse trong Chrome DevTools, chế độ **Mobile** (mặc định, có giả lập mạng chậm), trên `npm run build && npm run start` với dữ liệu seed, cửa sổ ẩn danh (không extension); trang chi tiết đo "Nhà thi đấu Bình Minh"; ghi cả điểm Desktop để tham khảo. TC-169 viết theo đề xuất. **Đã chốt (2026-11-11): theo đề xuất.**
