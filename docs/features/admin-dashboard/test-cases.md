# Test case: Trang tổng quan admin

- **Slug:** `admin-dashboard`
- **Yêu cầu:** [requirements.md](requirements.md) (đã duyệt 2026-11-26, Q1–Q14 theo đề xuất) · **Thiết kế:** [design.md](design.md) (đã duyệt 2026-11-26, TL-1..TL-10 theo đề xuất; không ADR mới – dùng lại [ADR-0003](../../adr/0003-ngung-hoat-dong-thay-vi-xoa.md), ADR-0004 (giờ đóng tối đa `24:00`), ADR-0009 / ADR-0012 (bất biến index khoá ngoại)) · **Giao diện:** `/admin` là màn hình chính có Figma ([ui-design.md](ui-design.md), frame theo design 4.4)
- **Câu hỏi QA:** Q-QA-01..08 (cuối file) – **đã chốt 2026-11-26 theo đề xuất** (đã cập nhật vào requirements.md mục 5, design.md mục 9); TC phụ thuộc ghi `[Q-QA-xx]`
- **Figma:** Section `admin-dashboard` trên Page `tasks` của file `ekUs10jlUfl94bco1ktTFP` – TC-150..TC-152 đối chiếu (bắt buộc)
- **Lần chạy gần nhất:** 2026-11-26 (QA chạy test, branch `feature/admin-dashboard`): 98 TC – **93 Pass**, **0 Fail**, **5 Thủ công – chờ nghiệm thu** (TC-147 phần NVDA / VoiceOver, TC-150..TC-152 đối chiếu Figma, TC-156); api 3035/3035, web 2106/2106, build OK, newman 40/40 assertion

## Quy ước

**Loại test** (ghi đầu cột "Tự động?"):

| Loại | Ý nghĩa | File dự kiến |
| --- | --- | --- |
| **Tự động API** | Vitest + Supertest gọi `app`, MySQL test thật; hoặc unit hàm thuần / schema Zod phía API (ghi "unit") | `api/src/modules/admin-dashboard/`: `dashboard.revenue.int.test.ts`, `dashboard.today.int.test.ts`, `dashboard.occupancy.int.test.ts`, `dashboard.overdue.int.test.ts`, `dashboard.authz.int.test.ts`, `dashboard.perf.int.test.ts` (10.000 đơn, thời gian, `EXPLAIN`), `dashboard.query.int.test.ts` (số câu SQL, migration, bất biến index); unit: `dashboard.periods.test.ts`, `dashboard.calc.test.ts`, `dashboard.schema.test.ts`. Seed: `api/prisma/seedDashboard.test.ts`. Mutation: `api/scripts/mutate-dashboard.ts` + `mutations-dashboard.ts` (theo mẫu `mutate-tasks.ts`) |
| **Tự động web** | Vitest + Testing Library + MSW, không cần API thật | `web/src/features/admin-dashboard/{search-params,format,api}.test.ts(x)`, `components/{admin-dashboard-page,dashboard-header,revenue-cards,today-stats,upcoming-list,occupancy-chart,occupancy-table,overdue-card,quick-links}.test.tsx` (đặt theo cấu trúc thư mục thật khi code xong) |
| **Thủ công** | Postman `docs/api/sports-facility.postman_collection.json` thư mục **Quản lý – Tổng quan** (design 2.10); Playwright / Chrome 375 × 812 và 1280 × 800 trên `npm run build && npm run start` + API + seed; axe-core WCAG 2.1 AA; NVDA / VoiceOver; tài khoản demo trong `docs/api/README.md` (`admin@demo.local`, `staff@demo.local`, `customer@demo.local`, mật khẩu `Demo@12345`) | – |

**Mã TC:** đánh số riêng cho chức năng này; tên test ghi tiền tố `admin-dashboard TC-0xx`. Nhắc TC chức năng khác thì ghi "`tasks` TC-0xx", "`admin-bookings` TC-0xx".

**Dữ liệu dùng chung trong test API:**
- "Bây giờ" cố định: service nhận `now` (design 2.1); test route dùng `vi.useFakeTimers({ toFake: ["Date"] })` + `vi.setSystemTime`. Mặc định **N0 = 10:00:00.000 Thứ Năm 26/11/2026 giờ VN = `2026-11-26T03:00:00.000Z`**. Hôm nay = `[2026-11-25T17:00:00.000Z, 2026-11-26T17:00:00.000Z)`; tuần này = Thứ Hai 23/11 – Chủ Nhật 29/11 = `[2026-11-22T17:00Z, 2026-11-29T17:00Z)`; tuần trước 16/11 – 22/11; tháng này = `[2026-10-31T17:00Z, 2026-11-30T17:00Z)`; tháng trước 01/10 – 31/10.
- **Cụm / sân** (mỗi file tạo mới, tiền tố `QA<run>`): **A** "Ánh Dương" đang hoạt động, `06:00–22:00` (A1, A2 đang hoạt động; **A3 ngừng**); **B** "Sao Mai" đang hoạt động, `06:30–24:00` (B1); **X** ngừng (X1 `isActive` trong cụm ngừng); **E** đang hoạt động không có sân con; id không tồn tại `2147483647`.
- **Người dùng** (`qa-<uuid>@test.local`): **QL** (`ADMIN`); **QLD** (`ADMIN`, trong `DEMO_READONLY_EMAILS` giả); **NV** (`STAFF`); **KA** (`CUSTOMER`, "Nguyễn Văn An", có email / SĐT).
- Đơn tạo bằng Prisma `createBookingRow({ courtId, startVn, endVn, status, totalPrice, createdAt, cancelledAt })` (giờ VN đổi sang UTC trong helper). Không có đơn qua nửa đêm (ADR-0004).
- **"Tất cả cụm"**: DB test dùng chung giữa các file (`fileParallelism: false`), có thể còn cụm của file khác. Ca không lọc cụm kiểm bằng **hiệu** (gọi trước và sau khi tạo dữ liệu, ở năm không file nào dùng, ví dụ N = 2031) hoặc so với **hàm tham chiếu JS** đọc toàn bộ DB qua Prisma (TC-048) – không kiểm số tuyệt đối.
- Chạy thêm toàn bộ test module với `TZ=America/New_York` và `TZ=Asia/Tokyo`: kết quả phải giống hệt (không phụ thuộc múi giờ máy).

**Ký hiệu:** RV = `GET /api/admin/dashboard/revenue`, TD = `GET /api/admin/dashboard/today`, OC = `GET /api/admin/dashboard/occupancy`, OT = `GET /api/admin/dashboard/overdue-tasks`. Trạng thái đơn: P = `PENDING`, C = `CONFIRMED`, I = `CHECKED_IN`, X = `CANCELLED`. `400 BAD_REQUEST` = `{ error: { code: "BAD_REQUEST", message, details: [{ field, message }] } }`.

## Danh sách test case

### 1. Doanh thu `GET /api/admin/dashboard/revenue` (US-01, BR-02..BR-04, design 2.3)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-001 | AC-01.1, BR-02 (**bắt buộc**, ví dụ AC) | Cụm A, hôm nay: đơn C 300.000 ₫ 18:00–19:30 (A1), đơn I 450.000 ₫ 07:00–08:00 (A2), đơn X 200.000 ₫ 09:00–10:00 (A1). RV `?venueId=<A>` | `200`; `periods` đúng thứ tự `today, week, month`; `today.amount "750000"`, `count 2`, `from = to = "2026-11-26"`; `week.from "2026-11-23"`, `to "2026-11-29"`; `month.from "2026-11-01"`, `to "2026-11-30"`; `meta.serverTime "2026-11-26T03:00:00.000Z"`; `data.venueId` = A | Tự động API – `dashboard.revenue.int.test.ts` | Pass |
| TC-002 | AC-01.1, BR-03 (**bắt buộc**, trọn kỳ gồm đơn tương lai) | Thêm đơn C hôm nay 20:00 (sau N0), 28/11, 29/11 23:00–24:00, 30/11 (Thứ Hai, ngoài tuần), 01/12 00:00 VN (ngoài tháng) | `today` gồm đơn 20:00; `week` gồm đơn hôm nay + 28/11 + 29/11 23:00, **không** gồm 30/11; `month` gồm cả 30/11, **không** gồm 01/12 | Tự động API – `dashboard.revenue.int.test.ts` | Pass |
| TC-003 | BR-02 (**bắt buộc**, trạng thái) | Cùng giờ, cùng ngày, mỗi trạng thái 1 đơn: P 100.000, C 200.000, I 400.000, X 800.000 (X có `cancelledAt`) | `amount "600000"`, `count 2` ở `today`, `week`, `month` (P và X không tính). `REVENUE_STATUSES` = `[CONFIRMED, CHECKED_IN]` (unit) | Tự động API – `dashboard.revenue.int.test.ts`; unit `dashboard.calc.test.ts` | Pass |
| TC-004 | BR-03 (**bắt buộc**, biên ngày VN theo `startAt`) | Đơn C bắt đầu `2026-11-25T16:59:59.999Z` hoặc 23:00–24:00 VN 25/11 (`16:00Z`), và đơn bắt đầu `2026-11-25T17:00:00.000Z` (00:00 VN 26/11); thêm đơn `createdAt` hôm qua nhưng chơi hôm nay | Đơn 23:00 25/11 vào `today.previous` (hôm qua), không vào `today`; đơn 00:00 26/11 vào `today`; đơn tạo hôm qua chơi hôm nay tính cho **hôm nay** (theo ngày chơi, không theo `createdAt`) | Tự động API – `dashboard.revenue.int.test.ts` | Pass |
| TC-005 | BR-03, BR-04 (**bắt buộc**, Chủ Nhật → Thứ Hai) | Đơn C Chủ Nhật 22/11 23:00–24:00 VN (`2026-11-22T16:00Z`); Thứ Hai 23/11 00:00–01:00 VN (`2026-11-22T17:00Z`, tạo thẳng bằng Prisma – doanh thu không xét giờ mở cửa); Thứ Hai 16/11 06:30; Chủ Nhật 15/11 23:00 | 22/11 23:00 → `week.previous`; 23/11 00:00 → `week`; 16/11 → `week.previous`; 15/11 → không thuộc tuần nào (chỉ `month`). `week.previous.from "2026-11-16"`, `to "2026-11-22"` | Tự động API – `dashboard.revenue.int.test.ts` | Pass |
| TC-006 | BR-03, BR-04 (tháng, tháng trước khác số ngày) | Đơn 01/11 00:00 VN (`2026-10-31T17:00Z`), 31/10 23:00 VN (`2026-10-31T16:00Z`), 01/10 06:00, 30/09 23:00 | 01/11 → `month`; 31/10 và 01/10 → `month.previous` (`from "2026-10-01"`, `to "2026-10-31"`); 30/09 không tính | Tự động API – `dashboard.revenue.int.test.ts` | Pass |
| TC-007 | BR-03, design 2.3 (tuần vắt hai tháng – quét khoảng `max(to)`) | N = Thứ Hai 30/11/2026 10:00 VN. Đơn C 03/12, 06/12 23:00, 07/12 00:00 | `week` 30/11 – 06/12 gồm 03/12 và 06/12, không gồm 07/12 (câu SQL phải quét tới `max(to)` = hết 06/12, không dừng ở cuối tháng); `month` 11/2026 không gồm đơn tháng 12 | Tự động API – `dashboard.revenue.int.test.ts` | Pass |
| TC-008 | BR-03 (giao năm) | N = Thứ Sáu 01/01/2027 08:00 VN. Đơn 31/12/2026 20:00, 28/12/2026, 27/12/2026, 01/12/2026, 01/01/2027 07:00 | `today` 2027-01-01, `today.previous` 2026-12-31; `week` 28/12/2026 – 03/01/2027, `week.previous` 21/12 – 27/12/2026; `month` 01/01 – 31/01/2027, `month.previous` 01/12 – 31/12/2026; mỗi đơn rơi đúng kỳ | Tự động API – `dashboard.revenue.int.test.ts`; unit `dashboard.periods.test.ts` | Pass |
| TC-009 | BR-03 (tháng 2, năm nhuận) | N = 15/03/2027 → `month.previous` 01/02 – 28/02/2027; N = 10/03/2028 → 01/02 – 29/02/2028; N = 28/02/2027 → `month` 01/02 – 28/02, `previous` 01/01 – 31/01; N = 29/02/2028 23:59:59.999 VN | Đúng các mốc; đơn 29/02/2028 23:00 thuộc tháng 2/2028 và `today` | Unit `dashboard.periods.test.ts` + Tự động API (1 ca DB) | Pass |
| TC-010 | BR-03 (biên "bây giờ" ở nửa đêm VN) | N = `2026-11-25T16:59:59.999Z` và N = `2026-11-25T17:00:00.000Z`; N = Chủ Nhật 29/11 23:59:59.999 VN và Thứ Hai 30/11 00:00 VN | `today` lần lượt 25/11 và 26/11; tuần 23/11–29/11 và 30/11–06/12. Giống nhau dưới `TZ=America/New_York`, `TZ=Asia/Tokyo` | Unit `dashboard.periods.test.ts` | Pass |
| TC-011 | AC-01.2, BR-04 (**bắt buộc**, so sánh kỳ trước) | Dữ liệu cho từng kỳ: hôm qua 600.000 / hôm nay 750.000; tuần trước 2.000.000 / tuần này 1.900.000; tháng trước 0 / tháng này 3.000.000 | `today`: `direction "up"`, `changePercent 25`, `previous { amount "600000", count }`; `week`: `"down"`, `-5`; `month`: `"up"`, `changePercent null` (kỳ trước 0 – không chia 0) | Tự động API – `dashboard.revenue.int.test.ts` | Pass |
| TC-012 | BR-04, TL-5 (**bắt buộc**, làm tròn `ROUND_HALF_UP` xa 0, "dưới 1%") | `comparePeriods` `it.each` (prev → cur): 200.000 → 209.000 (+4,5); 200.000 → 191.000 (−4,5); 1.000.000 → 1.003.000 (+0,3); 1.000.000 → 996.000 (−0,4); 1.000.000 → 995.000 (−0,5); 500.000 → 500.000; 0 → 0; 0 → 100.000; 500.000 → 0; 3 → 4 (33,33…); 1 → 999.999.999.999 | `up 5`; `down -5`; `up 0` (web "▲ dưới 1%"); `down 0` ("▼ dưới 1%"); `down -1`; `same 0`; `same null`; `up null`; `down -100`; `up 33`; `up 99999999999800` (số nguyên chính xác, không `1e14` dạng mũ, không sai số Float) | Unit `dashboard.calc.test.ts` | Pass |
| TC-013 | BR-04, design 5 (**bắt buộc**, Decimal lớn) | Cụm riêng, hôm nay 10 đơn C `totalPrice 999999999999` (trên 10 sân, không trùng giờ) | `today.amount "9999999999990"` (chuỗi chỉ chữ số, khớp `/^\d+$/`, không `.0`, không dạng mũ); `count 10`; code không gọi `Number()` / `parseFloat` trên tiền (kiểm thêm ở mutation TC-110) | Tự động API – `dashboard.revenue.int.test.ts` | Pass |
| TC-014 | AC-01.4 (rỗng) | Cụm E (không sân con); cụm A không có đơn ở N = 2031 | E: `200`, 3 kỳ `amount "0"`, `count 0`, `previous` cũng 0, `direction "same"`, `changePercent null`, **không** chạy câu tổng hợp (log query); A: như trên | Tự động API – `dashboard.revenue.int.test.ts` | Pass |
| TC-015 | BR-03 (đơn sân / cụm ngừng vẫn tính doanh thu) | Đơn C hôm nay trên A3 (sân ngừng) và X1 (cụm ngừng). RV `?venueId=<A>`, `?venueId=<X>`, không lọc (tính hiệu) | A gồm đơn A3; X `200` gồm đơn X1; không lọc gồm cả hai | Tự động API – `dashboard.revenue.int.test.ts` | Pass |
| TC-016 | AC-04.1, BR-08 (lọc cụm) | Đơn C hôm nay trên A1 (300.000), B1 (500.000). RV `?venueId=<A>`, `?venueId=<B>`, không lọc (tính hiệu trước / sau khi tạo) | A `"300000"`, B `"500000"`, tất cả tăng đúng `800000`; mỗi kỳ / kỳ trước đều lọc cụm | Tự động API – `dashboard.revenue.int.test.ts` | Pass |
| TC-017 | BR-02 (số tiền đã lưu, không tính lại theo bảng giá) | Đơn C hôm nay `totalPrice 123000`; sau đó đổi bảng giá sân đó sang 999.000 | `amount "123000"` không đổi | Tự động API – `dashboard.revenue.int.test.ts` | Pass |

### 2. Hôm nay `GET /api/admin/dashboard/today` (US-02, BR-05, BR-10, design 2.4)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-020 | AC-02.1, BR-05 (**bắt buộc**, ví dụ AC) | Cụm A: 8 đơn chưa huỷ chơi hôm nay (3 I, 4 C, 1 P); 5 đơn `createdAt` hôm nay (2 chơi hôm nay trong số 8 ở trên, 2 chơi tuần sau, 1 đã huỷ); 2 đơn `cancelledAt` hôm nay (1 chơi hôm nay, 1 chơi 05/12) + 1 đơn X `cancelledAt` hôm qua chơi hôm nay. TD `?venueId=<A>` | `counts { playing 8, checkedIn 3, created 5, cancelled 2 }`; `date "2026-11-26"`; đơn huỷ hôm qua không vào `cancelled`, không vào `playing` | Tự động API – `dashboard.today.int.test.ts` | Pass |
| TC-021 | BR-05 (**bắt buộc**, biên `createdAt` / `cancelledAt` sát nửa đêm VN) | Đơn `createdAt` `2026-11-25T16:59:59.999Z` và `2026-11-25T17:00:00.000Z`; `createdAt` `2026-11-26T16:59:59.999Z` (tạo bằng Prisma, tương lai so với N0) và `2026-11-26T17:00:00.000Z`; tương tự cho `cancelledAt` | Chỉ các mốc trong `[2026-11-25T17:00Z, 2026-11-26T17:00Z)` được đếm (2 cho mỗi số); `16:59:59.999Z` hôm trước và `17:00Z` hôm sau không đếm | Tự động API – `dashboard.today.int.test.ts` | Pass |
| TC-022 | BR-05, Q7 (định kỳ đếm từng buổi; "Mới đặt" mọi trạng thái, mọi ngày chơi) | Tạo chuỗi định kỳ 4 buổi hôm nay (`recurringId`, `createdAt` hôm nay, buổi 1 chơi hôm nay); 1 đơn P tạo hôm nay | `created` tăng 5 (4 buổi + P); `playing` tăng 2 (buổi 1 + nếu P chơi hôm nay); P được tính trong `playing` (khác thẻ doanh thu – BR-02 vs BR-05) | Tự động API – `dashboard.today.int.test.ts` | Pass |
| TC-023 | AC-02.2, TL-7 (**bắt buộc**, Sắp diễn ra) | Hôm nay cụm A: đơn C 09:00 (đã bắt đầu), C 10:00 (đúng N0), I 11:00, P 12:00, C 13:00, C 14:00, C 15:00, C 16:00 (A1), C 16:00 (A2, id lớn hơn), X 17:00, C ngày mai 06:00 | `upcoming` đúng **5** dòng: 10:00, 12:00 (P), 13:00, 14:00, 15:00 – sắp theo `startAt ASC, id ASC`; **không** có 09:00 (đã bắt đầu), I 11:00, X, đơn ngày mai; `startAt = N0` được tính (`≥`). Chạy lại với `now` = 15:30 → 16:00 A1 trước 16:00 A2 | Tự động API – `dashboard.today.int.test.ts` | Pass |
| TC-024 | AC-02.2, design 2.4 (hình dạng dòng, `24:00`) | Đơn C cụm B 23:00–24:00 hôm nay của KA; TD `?venueId=<B>` | Dòng có đúng khoá `id, startAt, endAt, startTime "23:00", endTime "24:00", status, venue {id, name}, court {id, name}, customerName "Nguyễn Văn An"` | Tự động API – `dashboard.today.int.test.ts` | Pass |
| TC-025 | AC-02.3, BR-10 (**bắt buộc**, không lộ liên hệ) | KA có email `qa-…@test.local`, SĐT `0912345678`. TD với QL và QLD (demo bật) | JSON response (chuỗi) **không** chứa email, SĐT, `userId`, `passwordHash`, `phone`, `email`; log query câu upcoming **không** select cột `phone` / `email` của `users` | Tự động API – `dashboard.today.int.test.ts`, `dashboard.query.int.test.ts` | Pass |
| TC-026 | AC-02.2 (rỗng) / AC-04.1 (lọc cụm cả 4 số) | Cụm A không có đơn hôm nay; cụm B có đủ 4 loại. TD `?venueId=<A>` | `counts` toàn 0, `upcoming []`; số của B không lẫn vào A | Tự động API – `dashboard.today.int.test.ts` | Pass |
| TC-027 | BR-05 `[Q-QA-02]` (đơn sân / cụm ngừng ở khối Hôm nay) | Đơn C hôm nay 18:00 trên A3 (sân ngừng), X1 (cụm ngừng) | Theo đề xuất `[Q-QA-02]`: vẫn đếm trong `playing` và hiện ở `upcoming` (đơn còn giữ, khách vẫn tới) | Tự động API – `dashboard.today.int.test.ts` | Pass |

### 3. Lấp đầy `GET /api/admin/dashboard/occupancy` (US-03, BR-06, BR-07, design 2.5)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-040 | AC-03.1, BR-06 (**bắt buộc**, ví dụ AC – 75%) | Cụm A (A1, A2 hoạt động, 06:00–22:00), 20/11 – 26/11: tổng 630 phút đã đặt ở khung 18:00 (ví dụ 7 đơn 18:00–19:00 trên A1 = 420 + 3 đơn 18:00–19:00 trên A2 = 180 + 1 đơn 18:30–19:00 = 30). OC `?venueId=<A>` | `range 7`, `from "2026-11-20"`, `to "2026-11-26"`; `hours` đúng 16 phần tử `hour 6..21`, `label "06:00".."21:00"` tăng dần; khung 18: `bookedMinutes 630`, `capacityMinutes 840`, `rate 75`; `activeCourtCount 2`; `hasActiveCourts true`, `hasBookings true`; `total` = Σ booked ÷ Σ cap làm tròn | Tự động API – `dashboard.occupancy.int.test.ts` | Pass |
| TC-041 | AC-03.3, BR-06 (**bắt buộc**, phần giao) | Đơn 18:30–19:30; đơn 06:00–09:00; đơn 21:30–22:00 | 18: +30, 19: +30; 6, 7, 8: +60 mỗi khung; 21: +30; không khung nào khác thay đổi | Tự động API – `dashboard.occupancy.int.test.ts` | Pass |
| TC-042 | AC-03.3, BR-06 (**bắt buộc**, cắt theo giờ mở cửa **hiện tại**) | Đơn 05:00–07:00 và 21:00–23:00 trên A1 (tạo khi cụm mở rộng giờ, rồi đổi A về 06:00–22:00); cụm B `06:30–24:00`: đơn 06:00–07:00 | A: khung 6 +60 (phần 05:00–06:00 bỏ), khung 21 +60 (22:00–23:00 bỏ), không có khung 5, 22; B: trục bắt đầu khung 6, `capacityMinutes` khung 6 = 30 × số sân × 7, booked khung 6 = 30 (06:00–06:30 bỏ) | Tự động API – `dashboard.occupancy.int.test.ts` | Pass |
| TC-043 | BR-06, ADR-0004 (đóng `24:00`, cụm `00:00–24:00`) | Cụm B: đơn 23:00–24:00 (`end_at` = 00:00 VN hôm sau). Cụm F `00:00–24:00` 1 sân: đơn 00:00–01:00, 23:30–24:00 | B: khung 23 +60, trục kết thúc `hour 23`; F: trục đủ **24** khung `0..23` (CTE đệ quy chạy đủ 24 dòng), khung 0 +60, khung 23 +30 | Tự động API – `dashboard.occupancy.int.test.ts` | Pass |
| TC-044 | AC-03.3, BR-06, Q6 (**bắt buộc**, đơn huỷ, sân / cụm ngừng) | Cụm A: đơn X 18:00–19:00; đơn C trên A3 (ngừng) 18:00–19:00; đơn P 19:00–20:00. Cụm X (ngừng, X1 đang hoạt động): đơn C. OC `?venueId=<A>`, `?venueId=<X>` | A: khung 18 không cộng X và A3; khung 19 cộng P (BR-06 tính `PENDING`); `activeCourtCount 2` (không tính A3, mẫu số không có A3). X: `200`, `hasActiveCourts false`, `hours []`, không chạy câu tổng hợp | Tự động API – `dashboard.occupancy.int.test.ts` | Pass |
| TC-045 | AC-03.3, BR-06 (**bắt buộc**, ≤ 100%) | Dựng dữ liệu "lỗi": 2 đơn C trùng giờ trên A1 khung 18 mỗi ngày (chèn thẳng Prisma), cụm A 1 sân hoạt động | Khung 18 `rate 100` (không vượt), `bookedMinutes` kẹp = `capacityMinutes` (sửa theo review 2026-11-26, design 10.3; trước: có thể >), `total.bookedMinutes` = Σ đã kẹp; `total.rate ≤ 100`. Unit `buildOccupancy` kẹp | Tự động API – `dashboard.occupancy.int.test.ts`; unit `dashboard.calc.test.ts` | Pass |
| TC-046 | AC-03.1, BR-06, TL-6 (**bắt buộc**, "Đóng cửa" ở giữa trục) | Hai cụm riêng G1 `06:00–12:00`, G2 `14:00–22:00` (mỗi cụm 1 sân); gọi qua hàm service với danh sách cụm cố định hoặc DB riêng N = 2031 + tính hiệu | Trục 6..21 (16 khung); khung 12, 13: `capacityMinutes 0`, `rate null`; không tính vào `total`; các khung khác có sức chứa đúng 1 sân | Tự động API – `dashboard.occupancy.int.test.ts`; unit `dashboard.calc.test.ts` (`hourAxis`, `capacityByHour`) | Pass |
| TC-047 | AC-03.2, BR-07 (**bắt buộc**, khoảng 7 / 30, gồm phần còn lại hôm nay) | Đơn ở 19/11 (ngoài 7 ngày), 20/11 00:00 VN (`2026-11-19T17:00Z`), hôm nay 20:00 (sau N0), 28/10 (ngoài 30 ngày), 27/10 23:00 VN, 27/11 06:00 (ngày mai). OC `range` vắng, `7`, `30` | Vắng = `7`; `7`: `from "2026-11-20"`, gồm đơn 20/11 và hôm nay 20:00, không gồm 19/11, 27/11; `30`: `from "2026-10-28"`, gồm 28/10, không gồm 27/10 23:00; `capacityMinutes` khung đầy đủ = 60 × số sân × `range` | Tự động API – `dashboard.occupancy.int.test.ts` | Pass |
| TC-048 | BR-06 (**bắt buộc**, đối chiếu SQL với hàm tham chiếu JS) | Hạt giống cố định; 300 đơn ngẫu nhiên trên 3 cụm (giờ mở khác nhau, có `06:30`, `24:00`), trạng thái ngẫu nhiên (gồm X, P, I), có sân / cụm ngừng, một số đơn ngoài giờ mở cửa hiện tại; `range` 7 và 30; có / không `venueId`. Hàm tham chiếu đọc **toàn bộ** cụm / sân / đơn qua Prisma, cộng từng phút trong JS | Response API (`hours`, `total`, `activeCourtCount`, `hasBookings`) **bằng đúng** kết quả hàm tham chiếu cho mọi tổ hợp; ghi hạt giống khi lệch để tái hiện | Tự động API – `dashboard.occupancy.int.test.ts` | Pass |
| TC-049 | AC-03.6 (rỗng) | Cụm A không có đơn trong khoảng; cụm E (không sân con) | A: đủ 16 khung `rate 0`, `hasBookings false`, `total.rate 0`; E: `hasActiveCourts false`, `hours []` | Tự động API – `dashboard.occupancy.int.test.ts` | Pass |
| TC-050 | BR-06 (đơn ngoài giờ mở cửa hoàn toàn) | Cụm A: chỉ có đơn 04:00–05:00 (trước khi đổi giờ mở) trong khoảng | Không khung nào cộng; `hasBookings false` (đơn bị cắt hết không tính là "có đơn") | Tự động API – `dashboard.occupancy.int.test.ts` | Pass |
| TC-051 | BR-06 (tổng "Lấp đầy trung bình") | Dữ liệu TC-046 + đơn ở khung 6 và 20 | `total.capacityMinutes` = Σ cap các khung (khung `null` = 0), `total.bookedMinutes` = Σ `min(booked, cap)`, `total.rate` = làm tròn (số nguyên); khớp hàm tham chiếu | Tự động API – `dashboard.occupancy.int.test.ts`; unit `dashboard.calc.test.ts` | Pass |

### 4. Việc quá hạn `GET /api/admin/dashboard/overdue-tasks` (US-05, BR-12, design 2.6)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-060 | AC-05.1, BR-12 (**bắt buộc**, đúng định nghĩa `tasks` BR-08) | Tính hiệu: thêm việc hạn `N0 − 1 ms` (Mới), `N0 − 1 ngày` (Đang làm), `N0 − 1 ngày` (Đã giao), `N0` (đúng bây giờ), `N0 + 1 ms`, `N0 − 1 ngày` (Xong), không hạn | `count` tăng đúng **3**; `= N0` không quá hạn; Xong không tính. Bằng số việc của BL `?due=overdue` ở `tasks` | Tự động API – `dashboard.overdue.int.test.ts` | Pass |
| TC-061 | AC-05.1, BR-12, Q10 (toàn hệ thống, không theo cụm) | Việc quá hạn gắn sân A1, gắn sân B1, không gắn. OT; OT `?venueId=<A>`; OT `?venueId=abc` | Cả ba ca `200`, cùng `count` (tham số lạ bị bỏ qua, không `400`) | Tự động API – `dashboard.overdue.int.test.ts` | Pass |
| TC-062 | AC-05.1 (rỗng) | Xoá / đẩy hạn mọi việc của file (N = 2031) | `count 0` (web: "Không có việc quá hạn") | Tự động API – `dashboard.overdue.int.test.ts` | Pass |

### 5. Tham số, lọc cụm, 404, route (BR-08, Q12, TL-2, design 2.1, 2.7)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-065 | AC-04.2, BR-08 (**bắt buộc**, 400 `venueId`) | `it.each` RV, TD, OC × `venueId` = `abc`, `0`, `-1`, `1.5`, `1e1`, `" 2"`, `0x10`, `""` (rỗng), `2147483648`, lặp `venueId=1&venueId=2` | `400 BAD_REQUEST`, `details[0].field "venueId"`, "Mã không hợp lệ"; `no-store`; không câu SQL nào chạm `bookings` | Tự động API – `dashboard.authz.int.test.ts`; unit `dashboard.schema.test.ts` | Pass |
| TC-066 | AC-04.2, BR-07 (**bắt buộc**, 400 `range`) | OC `range` = `15`, `07`, `7.0`, `""`, `abc`, `-7`, lặp `range=7&range=30`, `range=30&range=30` | `400`, field `range`, "Khoảng thời gian không hợp lệ"; vắng `range` → `200` `range 7` | Tự động API – `dashboard.authz.int.test.ts`; unit `dashboard.schema.test.ts` | Pass |
| TC-067 | AC-04.2, BR-08, TL-2 (**bắt buộc**, 404) | RV, TD, OC `?venueId=2147483647` (hợp lệ, không tồn tại); OC `?venueId=2147483647&range=15` | `404 { error: { code: "VENUE_NOT_FOUND" } }` (cùng câu thông báo đang dùng ở lịch tổng), `no-store`; ca có `range` sai → `400` (validate trước tra cụm) | Tự động API – `dashboard.authz.int.test.ts` | Pass |
| TC-068 | BR-08 (tham số lạ bị bỏ) | RV `?range=30&foo=1`, TD `?range=abc`, OC `?venueId=<A>&foo[]=1` | `200` (z.object bỏ khoá lạ), kết quả bằng lần gọi không có tham số lạ | Tự động API – `dashboard.authz.int.test.ts` | Pass |
| TC-069 | BR-08 (cụm ngừng vẫn xem được) | RV, TD `?venueId=<X>` | `200` số liệu đơn X1; OC → `hasActiveCourts false` (TC-044) | Tự động API – `dashboard.authz.int.test.ts` | Pass |
| TC-070 | BR-01, design 2.1 (route không khớp, không có route ghi) | QL: `POST` / `PUT` / `DELETE /api/admin/dashboard/revenue`, `GET /api/admin/dashboard`, `GET /api/admin/dashboard/khong-co`; chưa đăng nhập cùng các request | QL → `404 NOT_FOUND` "Không có route …", `no-store`; chưa đăng nhập → `401` (router chạy `requireAuth` trước) – không `500`; không route nào ghi DB | Tự động API – `dashboard.authz.int.test.ts` | Pass |

### 6. Quyền, không cache, demo (BR-01, BR-10, Q11, design 2.1)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-075 | AC-01.6, BR-01 (**bắt buộc**, 401) | `it.each` RV, TD, OC, OT: không cookie; cookie ký sai; token hết hạn; cookie sau khi tăng `token_version`; tài khoản ADMIN đã ngừng; kèm `venueId=abc` | `401` (`UNAUTHORIZED` / `SESSION_EXPIRED`), **không** `400`; `Cache-Control: no-store`; body không có số liệu | Tự động API – `dashboard.authz.int.test.ts` | Pass |
| TC-076 | AC-01.6, BR-01 (**bắt buộc**, 403 trước validate) | `it.each` 4 API × NV (`STAFF`), KA (`CUSTOMER`), kèm `venueId=abc`, `venueId=2147483647`, `range=15` | `403 FORBIDDEN` mọi ca (không `400` / `404`); body không có `data` | Tự động API – `dashboard.authz.int.test.ts` | Pass |
| TC-077 | BR-01 (vai trò đọc lại mỗi request) | QL gọi RV `200`; Prisma đổi QL thành `STAFF`; gọi lại; đổi lại `ADMIN` | `200` → `403` → `200` | Tự động API – `dashboard.authz.int.test.ts` | Pass |
| TC-078 | BR-01 (**bắt buộc**, `no-store` mọi response) | 4 API × `200`, `400`, `401`, `403`, `404` | Header `Cache-Control: no-store` có ở **mọi** response | Tự động API – `dashboard.authz.int.test.ts` | Pass |
| TC-079 | AC-02.3, BR-10, Q11 (Quản lý demo) | Bật `DEMO_READONLY_EMAILS` giả chứa email QLD; QLD gọi 4 API; so với QL | `200`, số liệu **giống hệt** QL (không che, không chặn); `customerName` hiện họ tên thật; vẫn không có email / SĐT (TC-025) | Tự động API – `dashboard.authz.int.test.ts` | Pass |
| TC-080 | BR-13 (rate limit chung) | Đếm header `RateLimit-*` khi gọi 4 API | Dùng limiter chung 300 / 15 phút / IP (không limiter riêng); 5 request mỗi lần mở trang | Tự động API – `dashboard.authz.int.test.ts` | Pass |

### 7. Hàm thuần kỳ / tính toán (BE-2, BE-3, design 2.2)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-085 | Design 2.2 (`revenuePeriods`, `monthStartOf`, `addMonthsToMonthStart`, `lastDayOfMonth`) | `it.each` ngày VN: 2026-11-26 (Thứ Năm), 2026-11-23 (Thứ Hai), 2026-11-29 (Chủ Nhật), 2026-11-30, 2026-12-31, 2027-01-01, 2027-01-31, 2027-03-31 (tháng trước 28 ngày), 2028-02-29, 2028-03-01; `addMonthsToMonthStart("2027-01-01", -1)` | Đúng bảng design 2.2 cho từng ngày; tháng 1 → tháng 12 năm trước; 31/03 → tháng trước 01/02 – 28/02; không phụ thuộc `TZ` máy (chạy dưới 3 `TZ`) | Unit `dashboard.periods.test.ts` | Pass |
| TC-086 | Design 2.2 (`occupancyRange`) | `today` = 2026-11-26, `range` 7, 30; `today` = 2027-01-03, `range` 30; `today` = 2028-03-01, `range` 7 | `{from "2026-11-20", to "2026-11-26"}`, `{from "2026-10-28"}`; `{from "2026-12-05"}`; `{from "2028-02-24"}` | Unit `dashboard.periods.test.ts` | Pass |
| TC-087 | Design 2.2 (`hourAxis`, `capacityByHour`) | Cụm `06:30–21:30` 2 sân; `00:00–24:00`; `06:00–12:00` + `14:00–22:00`; cụm 0 sân hoạt động (bị bỏ khỏi trục); danh sách rỗng | Trục `6..21`, khung 6 = 30 × 2 × days, khung 21 = 30 × 2 × days; `0..23`; `6..21` với 12, 13 = 0; cụm 0 sân không mở rộng trục; rỗng → trục rỗng | Unit `dashboard.calc.test.ts` | Pass |
| TC-088 | Design 2.2 (`buildOccupancy`) | `booked > cap`; `cap = 0`; booked thiếu khung (SQL không trả) ; làm tròn 74,5 → 75, 0,4 → 0, 99,6 → 100 `[Q-QA-04]` | Kẹp 100 và `bookedMinutes ≤ cap` (design 10.3); `rate null`; khung thiếu = 0; làm tròn nửa lên; `hours` sắp tăng theo `hour`, đủ mọi khung trục | Unit `dashboard.calc.test.ts` | Pass |

### 8. Hiệu năng, `EXPLAIN`, số câu SQL (BR-13, BE-8, design 2.9)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-095 | BR-13 (**bắt buộc**, 10.000 đơn < 1 giây) `[Q-QA-06]` | Chạy trên **MySQL 8.4 cài trực tiếp trên máy (không Docker)**. `createMany` 10.000 đơn rải 70 ngày quanh N0 (tháng trước → tuần sau) trên 20 sân / 4 cụm, đủ trạng thái, `createdAt` / `cancelledAt` rải đều. Gọi 1 lần khởi động rồi đo 5 lần mỗi API: RV, TD, OC `range 7`, OC `range 30`, mỗi API có / không `venueId`; OT với 500 việc | Trung vị mỗi API **< 1.000 ms** (ghi số đo và phiên bản MySQL vào kết quả); không lỗi timeout | Tự động API – `dashboard.perf.int.test.ts` | Pass (Backend đo 2026-11-26, MySQL 8.4.13 local: trung vị lớn nhất OC 30 mọi cụm 209 ms; bảng số đo ở design.md 10.1) |
| TC-096 | BR-13, design 2.9 (**bắt buộc**, `EXPLAIN` không `ALL` trên `bookings`) | Trên dữ liệu TC-095, `ANALYZE TABLE bookings`; `EXPLAIN FORMAT=JSON` từng câu raw (revenue có / không lọc cụm, 4 truy vấn con của today, upcoming, occupancy) | Không dòng nào của `bookings` có `access_type = "ALL"`; revenue / occupancy dùng `bookings_start_at_idx` hoặc index `(court_id, start_at, …)`; `created` dùng `bookings_created_at_idx`; `cancelled` dùng `bookings_cancelled_at_idx`; `courts`, `venues` `eq_ref PRIMARY` | Tự động API – `dashboard.perf.int.test.ts` | Pass (tự động; câu RV mọi cụm `ALL` theo D-5 – chủ dự án đã chốt (a) giữ nguyên, test kiểm đúng ngoại lệ này) |
| TC-097 | Design 2.9 (**bắt buộc**, số câu SQL cố định) | Log query (theo mẫu `*.query.int.test.ts`) mỗi API với 1 đơn và 1.000 đơn; có / không `venueId` | Số câu bằng nhau giữa 1 và 1.000 đơn: RV 1 (+1 cụm), TD 2 (+1 cụm), OC 2 (+1 kiểm cụm; câu cụm Prisma có thể tách 2 – vẫn cố định), OT 1; không câu nào chạy theo từng đơn; không `SELECT` danh sách đơn để cộng trong code (ngoài upcoming `LIMIT 5`) | Tự động API – `dashboard.query.int.test.ts` | Pass (tự động; số câu theo D-4: RV 1, TD 5, OC 3, OT 1 – cố định giữa 1 và 1.000 đơn) |
| TC-098 | Design 2.8, 2.9 (chỉ đọc, không khoá) | Log query 4 API | Không `BEGIN` / transaction, không `FOR UPDATE` / `FOR SHARE`, không `INSERT` / `UPDATE` / `DELETE`; không `CONVERT_TZ`, không `DATE(` trên cột; quét tĩnh `admin-dashboard/**` không có `$queryRawUnsafe`, `Prisma.raw` (kể cả `Prisma["raw"]`, `import { raw }`) | Tự động API – `dashboard.query.int.test.ts` (log query); quét tĩnh: unit `dashboard.static.test.ts` (review L-2) | Pass |
| TC-099 | Design 2.8 (không chặn đặt sân) | Transaction test giữ `SELECT … FROM courts WHERE id = A1 FOR UPDATE`; gọi song song RV, TD, OC `?venueId=<A>` | 3 API trả `200` trong khi khoá còn giữ (không chờ khoá); `information_schema.innodb_trx` không có request dashboard ở `LOCK WAIT` | Tự động API – `dashboard.query.int.test.ts` | Pass |

### 9. Migration và bất biến index (BE-1, TL-3, design 3)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-102 | Design 3 (**bắt buộc**, migration `admin_dashboard_indexes`) | `SHOW INDEX FROM bookings`; đọc SQL migration; `npx prisma migrate status`; `npx prisma migrate diff --from-config-datasource --to-schema` | Có `bookings_created_at_idx (created_at)`, `bookings_cancelled_at_idx (cancelled_at)`; migration **chỉ** tạo 2 index (không thêm / sửa cột, không đổi index khác); `migrate status` up to date, `diff` rỗng | Tự động API – `dashboard.query.int.test.ts` + Thủ công (`migrate status`) | Pass (tự động `SHOW INDEX` + QA chạy `npx prisma migrate status` → up to date; migration chỉ có 2 `CREATE INDEX`) |
| TC-103 | ADR-0012 / ADR-0009 (**bắt buộc**, bất biến index khoá ngoại) | `information_schema.STATISTICS` của `bookings`: mọi index có cột đầu là `court_id`, `user_id`, `recurring_id` | Không index nào trong số đó chứa `status`, `cancelled_at`, `created_at` hay cột đổi khi huỷ ngoài những gì đã có trước bước này (so danh sách cố định); 2 index mới có cột đầu **không** phải khoá ngoại | Tự động API – `dashboard.query.int.test.ts` | Pass |
| TC-104 | Design 5 (**bắt buộc**, hồi quy khoá sau migration) | Chạy `deadlock.int.test.ts`, `booking.concurrency.int.test.ts` (2 request song song → 1 `201` + 1 `409`), test đồng thời huỷ / huỷ hộ / check-in / ngừng khách hiện có | Pass không sửa; `getDeadlockRetryCount() === 0` | Tự động API | Pass (nằm trong `npm test` toàn bộ API 3035/3035) |

### 10. Mutation test (**bắt buộc**)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-110 | BR-02..BR-13 | Áp từng đột biến (plugin `transform` trong bộ nhớ như `mutate-tasks.ts`), chạy bộ test `admin-dashboard`, hoàn tác: (1) `REVENUE_STATUSES` thêm `PENDING`; (2) bỏ lọc trạng thái doanh thu; (3) `start_at <= t1` thay `<`; (4) bỏ `+ 420` (giờ VN) ở SQL lấp đầy; (5) tuần bắt đầu Chủ Nhật; (6) tháng trước = 30 ngày trước; (7) `scanTo` = cuối tháng thay `max(to)`; (8) làm tròn `ROUND_HALF_EVEN` / `Math.round` (−4,5 → −4); (9) `direction` lấy theo `changePercent` đã làm tròn; (10) prev 0 → chia ra `Infinity` / `0`; (11) tiền đổi qua `Number`; (12) bỏ `GREATEST(s, open_min)`; (13) bỏ `LEAST(…, close_min)`; (14) bỏ kẹp `min(booked, cap)`; (15) sức chứa đếm cả sân ngừng; (16) không loại cụm ngừng; (17) lấp đầy tính đơn `CANCELLED`; (18) upcoming bỏ `gte: now`; (19) upcoming gồm `CHECKED_IN`; (20) `take: 6`; (21) select thêm `email` / `phone`; (22) `created` đếm theo `start_at`; (23) `cancelled` không lọc cụm; (24) OT `lte: now`; (25) OT bỏ `status ≠ DONE`; (26) bỏ `requireRole`; (27) bỏ `noStore`; (28) `validate` đặt trước `requireRole`; (29) 404 đổi thành 200 rỗng; (30) `range` mặc định 30 | **Mọi** đột biến bị ít nhất 1 test bắt (ghi bảng đột biến → test bắt) | Thủ công (chạy `npx tsx scripts/mutate-dashboard.ts`) | Pass (Backend chạy 2026-11-26: 30 / 30 bị bắt; bảng đột biến → test ở design.md 10.2; QA không chạy lại) |

### 11. Seed (Q14, TL-9, design 3.1)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-115 | Design 3.1 (**bắt buộc**, `planDashboardBookings` thuần) | Gọi với `now` cố định, sân seed giả, `existing` có vài đơn, `rng` hạt giống cố định; gọi 2 lần cùng tham số; `now` = 31/01, 29/02/2028, 01/01 | Không chồng giờ trên cùng sân (kể cả với `existing`); mọi đơn trong giờ mở cửa, không qua nửa đêm, dài 60 / 90 phút; `createdAt ≤ now`; `cancelledAt` chỉ có ở `CANCELLED`, `checkedInAt` chỉ có ở `CHECKED_IN` và chỉ đơn đã qua; đơn tương lai chỉ C / X; đủ từ ngày 1 tháng trước tới hết tháng này; có đơn hôm nay, có ≥ 3 đơn `createdAt` hôm nay và ≥ 1 đơn `cancelledAt` hôm nay; có khung < 30% và khung ≥ 70%; `totalPrice` bằng hàm báo giá; hai lần gọi ra **giống hệt**; chủ đơn chỉ là 3 id khách được truyền | Tự động API – `api/prisma/seedDashboard.test.ts` | Pass |
| TC-116 | TL-9 (**bắt buộc**, seed thật, idempotent) | `cd api && npm run db:seed` 2 lần; SQL đếm đơn theo chủ; đăng nhập `admin@demo.local` mở `/admin`; đếm đơn sắp tới của `customer@`, `khach2@` | Có `khach3@demo.local` … `khach5@demo.local` (`CUSTOMER`, họ tên tiếng Việt); ~1.000–1.500 đơn thuộc 3 tài khoản này; lần 2 **không nhân đôi**; đơn của `customer@`, `khach2@`, việc mẫu `tasks` không đổi; `customer@` vẫn đặt được (không chạm giới hạn 10 đơn sắp tới); 3 thẻ doanh thu, 4 số hôm nay, biểu đồ, so sánh kỳ trước đều khác 0; danh sách tài khoản seed theo `[Q-QA-01]` | Thủ công (SQL + trình duyệt) | Pass (QA seed 3 lần: khach3/4/5 = 490/490/489 đơn, lần 2 không nhân đôi, 0 cặp đơn chồng giờ; customer@ 22 đơn / 3 đơn một lần sắp tới, khach2@ 40 / 7, 11 việc – không đổi giữa các lần; `/admin` có 3 thẻ, 4 số hôm nay, biểu đồ, so sánh khác 0) |

### 12. Hồi quy (BE, FE-3)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-118 | Hồi quy toàn bộ API | `cd api && npm run lint && npm run typecheck && npm test`; `TZ=America/New_York npx vitest run src/modules/admin-dashboard prisma/seedDashboard.test.ts` | Mọi test cũ Pass **không sửa**; test mới Pass; giống nhau dưới 2 `TZ` | Tự động API – toàn bộ | Pass (lint, typecheck, 3035/3035; `TZ=America/New_York` và `TZ=Asia/Tokyo` 195/195 module + seedDashboard. Ghi chú: sửa 1 test cũ people TC-115 – D-10, đã ghi lý do) |
| TC-119 | Hồi quy seed hiện có | `prisma/seed*.test.ts` (seedBookings, seedStaffToday, seedTasks, seedUsers) sau khi thêm seed dashboard | Pass không sửa; đơn seed dashboard không làm hỏng lưới giờ trống mẫu của `khach2@` / lịch nhân viên hôm nay | Tự động API | Pass |
| TC-120 | Hồi quy web | `cd web && npm run lint && npm run typecheck && npm test && npm run build`; `nav-items.test.ts` | Pass; `/admin` không còn `ComingSoon`; menu "Tổng quan" không còn nhãn "Sắp có" (nếu có); không thêm thư viện biểu đồ vào `package.json` (TL-4) | Tự động web – toàn bộ | Pass (lint, typecheck, 2106/2106, build; `/admin` không còn ComingSoon; không thêm thư viện biểu đồ) |

### 13. Tiện ích và component web (FE-1..FE-8)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-125 | AC-04.2, design 4.3 (**bắt buộc**, `search-params` đọc mềm) | `it.each` `venueId` = `2`, `abc`, `0`, `-1`, `1.5`, `2147483648`, `""`, lặp `[1,2]`; `range` = `7`, `30`, `15`, `07`, `""`, lặp | Hợp lệ giữ; sai / lặp → bỏ (`venueId` = tất cả, `range` = 7); báo cần `replaceState` để xoá tham số sai; `range=7` mặc định không ghi lên URL khi tạo URL | Tự động web – `search-params.test.ts` | Pass |
| TC-126 | AC-01.2, BR-04 (**bắt buộc**, `compareText`) | `it.each` (`direction`, `changePercent`, `amount`, `key`): up 12 week; down −5 week; up 0; down 0; same 0; up null (prev 0, cur > 0); same null (0 → 0); down −100; up 23.900 `[Q-QA-05]` | "▲ 12% so với tuần trước"; "▼ 5% so với tuần trước"; "▲ dưới 1% so với …"; "▼ dưới 1% so với …"; "Không đổi"; "Kỳ trước chưa có doanh thu"; "Không đổi"; "▼ 100% so với …"; "▲ 23.900% so với …"; "hôm qua" / "tuần trước" / "tháng trước" theo `key`; mũi tên luôn là chữ trong chuỗi | Tự động web – `format.test.ts` | Pass |
| TC-127 | BR-09 (`periodCaption`, định dạng) | `periodCaption("week", "2026-11-23", "2026-11-29")`, `("month", "2026-11-01", "2026-11-30")`, `("today", …)`, tuần vắt năm 28/12 – 03/01; `formatVnd("9999999999990")`, `formatVnd("0")` | "23/11 – 29/11", "11/2026", hôm nay; tuần vắt năm hiển thị rõ (ví dụ "28/12/2026 – 03/01/2027"); `9.999.999.999.990 ₫` (chuỗi số nguyên; tổng vượt `Number.MAX_SAFE_INTEGER` vẫn đúng từng chữ số – thêm ca `"99999999999999999"`), `0 ₫`; không `Intl` trong component (quét tĩnh) | Tự động web – `format.test.ts` | Pass |
| TC-128 | Design 4.3 (**bắt buộc**, hook từng khối, query key) | MSW; render trang `?venueId=2&range=30`; kiểm request và key | Đúng 5 request (4 API + danh sách cụm `status=all&pageSize=50`), song song (không chờ nhau); key `["admin-dashboard","revenue",2]`, `["admin-dashboard","today",2]`, `["admin-dashboard","occupancy",2,30]`, `["admin-dashboard","overdue"]`; `cache: "no-store"`; không `refetchInterval` (đợi 61 s giả → không request mới) | Tự động web – `api.test.tsx` | Pass |
| TC-129 | BR-11, AC-01.5 (**bắt buộc**, một khối lỗi không hỏng khối khác) | `it.each` lần lượt từng API trả `500` / lỗi mạng; bấm "Thử lại" của khối đó (lần 2 thành công) | Chỉ khối đó hiện câu lỗi riêng ("Không tải được số liệu doanh thu" / "… số đơn hôm nay" / "… tỷ lệ lấp đầy" / "… việc quá hạn") + nút "Thử lại"; các khối khác có dữ liệu; "Thử lại" chỉ gọi lại API đó; không hiện mã HTTP / chữ kỹ thuật | Tự động web – `admin-dashboard-page.test.tsx` | Pass |
| TC-130 | AC-03.2, design 4.3 (**bắt buộc**, đổi khoảng chỉ tải lại lấp đầy) | Trang đã tải; chọn "30 ngày gần nhất"; rồi về "7 ngày" | Chỉ 1 request mới `occupancy?…range=30`; URL có `range=30` (`pushState`), về 7 → bỏ `range`; khối lấp đầy giữ dữ liệu cũ mờ + `aria-busy` (không nháy skeleton); khối khác không gọi lại | Tự động web – `admin-dashboard-page.test.tsx` | Pass |
| TC-131 | AC-04.1, design 4.3 (**bắt buộc**, đổi cụm) | Chọn "Cụm Sao Mai" | URL `?venueId=<id>`; gọi lại revenue, today, occupancy với `venueId`; **không** gọi lại overdue; "Xem tất cả" thành `/admin/bookings?from=<hôm nay>&to=<hôm nay>&venueId=<id>` | Tự động web – `admin-dashboard-page.test.tsx` | Pass |
| TC-132 | AC-04.2, design 4.3 (**bắt buộc**, 404 cụm) | `?venueId=999999`; MSW trả `404 VENUE_NOT_FOUND` cho cả 3 API | Toast "Không tìm thấy cụm sân, đang hiện tất cả" **đúng 1 lần**; `replaceState` bỏ `venueId`; 3 khối tải lại với "Tất cả"; không lặp request vô hạn (đếm request ≤ 2 lượt mỗi API) | Tự động web – `admin-dashboard-page.test.tsx` | Pass |
| TC-133 | AC-04.3, BR-11 (Làm mới, Cập nhật lúc) | Bấm "Làm mới" khi tải xong; giữ response chậm 2 s; `meta.serverTime` các khối khác nhau | Gọi lại cả 4 API (+ không bắt buộc cụm); nút có `aria-label="Làm mới số liệu"`, `disabled` khi đang tải; "Cập nhật lúc HH:mm" lấy `serverTime` **mới nhất** đổi sang giờ VN (không dùng `Date.now()` máy khách – đặt máy khách `TZ=America/New_York` vẫn ra giờ VN) | Tự động web – `dashboard-header.test.tsx` | Pass |
| TC-134 | AC-01.1..AC-01.5 (thẻ doanh thu, 4 trạng thái) | Render với dữ liệu TC-001/TC-011; đang tải; rỗng (`"0"`) | 3 thẻ "Hôm nay" / "Tuần này (23/11 – 29/11)" / "Tháng này (11/2026)": `750.000 ₫`, "2 đơn", dòng so sánh, ghi chú "Tạm tính theo ngày chơi, gồm đơn chưa diễn ra"; tải → skeleton 3 thẻ; rỗng → `0 ₫`, "0 đơn" (không coi là lỗi); màu tăng / giảm luôn kèm "▲" / "▼" chữ | Tự động web – `revenue-cards.test.tsx` | Pass |
| TC-135 | AC-02.1, AC-02.2 (Hôm nay, Sắp diễn ra) | Dữ liệu TC-020/TC-023; `upcoming []` | 4 ô "Đơn chơi hôm nay 8", "Đã nhận sân 3", "Mới đặt hôm nay 5", "Đã huỷ hôm nay 2"; dòng `18:00 – 19:30 · Cụm Ánh Dương – Sân 1 · Nguyễn Văn An` là link `/admin/bookings?bookingId=<id>`; "Xem tất cả" đúng URL; rỗng → "Không còn đơn nào sắp diễn ra hôm nay"; lỗi API today → lỗi chung cho cả 2 khối | Tự động web – `today-stats.test.tsx`, `upcoming-list.test.tsx` | Pass |
| TC-136 | AC-03.1, AC-03.4, BR-09 (**bắt buộc**, biểu đồ tự vẽ) | Render `hours` 16 khung (có 75%, 29%, 30%, 0%, `null`, 100%); `getByRole` / `getByText` | `<figure>` + `<figcaption>` "Tỷ lệ lấp đầy theo khung giờ, 7 ngày gần nhất"; mỗi `<li>` có **chữ thật** "18:00" và "75%" (không chỉ `aria-label`); thanh màu `aria-hidden`; khung < 30% có chữ "Vắng" (29% có, 30% không – `[Q-QA-03]`); `null` → chữ "Đóng cửa", không có thanh; không phần tử nào có `height` / `width` > 100%; "Lấp đầy trung bình 42%"; chú thích "Vắng (dưới 30%)" bằng chữ; màu từ token theme (không mã màu cứng) | Tự động web – `occupancy-chart.test.tsx` | Pass |
| TC-137 | AC-03.4 (bảng thay thế) | Bấm "Xem dạng bảng" rồi bấm lại | Nút `aria-expanded` false → true → false; `<table>` có `<caption>`, `<th scope="col">` `Khung giờ \| Đã đặt (giờ) \| Sức chứa (giờ) \| Tỷ lệ`; 630 phút → "10,5", 840 → "14" (vi-VN, 1 chữ số thập phân); khung `null` → "Đóng cửa" | Tự động web – `occupancy-table.test.tsx` | Pass |
| TC-138 | AC-03.5, BR-09 (thanh ngang 375 – một DOM hai hướng) | Render chart; kiểm class | Một `<ul>` duy nhất; mặc định (dưới `lg`) thanh ngang dùng `width: rate%`, từ `lg:` đổi `flex-row items-end` + `height`; không đọc `window.innerWidth` (quét tĩnh), không lỗi hydrate (render server + client cùng HTML); chữ "Vắng" hiện ở thanh ngang, `sr-only` ở cột dọc | Tự động web – `occupancy-chart.test.tsx` | Pass |
| TC-139 | AC-03.6 (lấp đầy rỗng / không sân / tải / lỗi) | `hasBookings false`; `hasActiveCourts false`; đang tải; lỗi | Đủ cột 0% + "Chưa có đơn nào trong khoảng này" + "Lấp đầy trung bình 0%" `[Q-QA-07]`; "Chưa có sân con đang hoạt động" + link "Quản lý cụm sân" thay biểu đồ; skeleton 16 cột; "Không tải được tỷ lệ lấp đầy" + "Thử lại" | Tự động web – `occupancy-chart.test.tsx` | Pass |
| TC-140 | AC-05.1, AC-05.2 (việc quá hạn, truy cập nhanh) | `count 3`; `count 0`; đọc `quick-links` | "Việc quá hạn 3" (chữ + icon, không chỉ màu), cả thẻ là link `/admin/tasks?due=overdue`; 0 → "Không có việc quá hạn" màu trung tính; truy cập nhanh đúng 7 link có chữ (Đơn đặt sân, Lịch tổng, Công việc, Cụm sân, Bảng giá, Nhân viên, Khách hàng – lấy từ `ADMIN_NAV`, không có "Tổng quan"), icon `aria-hidden`, class `min-h-11` | Tự động web – `overdue-card.test.tsx`, `quick-links.test.tsx` | Pass |
| TC-141 | AC-01.4, AC-04.1 (chưa có cụm sân; ô chọn cụm) | Danh sách cụm `total 0`; danh sách có 2 cụm hoạt động + 1 cụm ngừng (thứ tự API lộn xộn); `?venueId=<id ngoài 50 cụm đầu>`; danh sách cụm lỗi | `total 0` → `EmptyState` "Chưa có cụm sân" + link "Thêm cụm sân" `/admin/venues`, **không** render 6 khối; ô chọn: "Tất cả cụm sân" → cụm hoạt động A→Z → cụm ngừng kèm "Ngừng hoạt động"; ô có `label` "Cụm sân"; id ngoài 50 → mục "Cụm #id"; lỗi → chỉ còn "Tất cả cụm sân" + "Không tải được danh sách cụm" | Tự động web – `dashboard-header.test.tsx`, `admin-dashboard-page.test.tsx` | Pass |
| TC-142 | AC-01.6, design 4.3 (401 / 403) | MSW 401 cho một API khi đang ở `/admin?venueId=2&range=30`; 403 | 401 → `/login?next=` giữ nguyên `/admin?venueId=2&range=30`; 403 → `router.refresh()` (AreaGate "Không có quyền"); page server `requireArea("/admin")`, `metadata.title "Tổng quan"`, layout `/admin` `robots: { index: false }` | Tự động web – `admin-dashboard-page.test.tsx`, `features/auth/server.test.ts` | Pass (tự động web; QA thử server: chưa đăng nhập `/admin?venueId=2&range=30` → 307 `/login?next=/admin?venueId=2&range=30`; title "Tổng quan \| Đặt Sân Thể Thao", meta robots `noindex, nofollow`, robots.txt chặn `/admin`) |

### 14. Giao diện `/admin` 375 / 1280, a11y (BR-09, plan 6.2)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-145 | AC-03.5, BR-09 (**bắt buộc**, 375 × 812) | `npm run db:seed`; đăng nhập `admin@demo.local`; mở `/admin` trên Chrome 375 × 812; cuộn hết trang; đổi cụm, khoảng; mở bảng thay thế | Thứ tự: đầu trang → 3 thẻ xếp dọc → Việc quá hạn → Hôm nay (2 × 2) → Sắp diễn ra → Lấp đầy thanh ngang (`18:00 ▇▇▇ 75%`) → Truy cập nhanh 2 cột; `document.documentElement.scrollWidth ≤ 375` (không cuộn ngang, kể cả bảng thay thế mở – bảng tự cuộn trong khung của nó); vùng bấm link / nút ≥ 44 px | Thủ công (Playwright) | Pass (Playwright 375 × 812: thứ tự 6 khối đúng, thẻ xếp dọc, thanh ngang "18:00 … 84%", Hôm nay 2 × 2, truy cập nhanh 2 cột, scrollWidth 375 kể cả bảng mở, mọi link / nút ≥ 44 × 44, CLS 0,003) |
| TC-146 | BR-09 (**bắt buộc**, 1280 × 800) | Như TC-145 ở 1280 × 800 | Hàng 1: 3 thẻ doanh thu một hàng; hàng 2: lấp đầy cột dọc (2/3) + Hôm nay, Việc quá hạn (1/3); hàng 3: Sắp diễn ra (2/3) + Truy cập nhanh (1/3); skeleton cùng kích thước khối (không nhảy bố cục khi tải xong – CLS gần 0) | Thủ công (Playwright) | Pass (Playwright 1280 × 800: 3 thẻ một hàng; lấp đầy 2/3 + Hôm nay / Việc quá hạn; Sắp diễn ra + Truy cập nhanh; CLS 0,006) |
| TC-147 | Plan 6.2 (**bắt buộc**, axe + bàn phím + trình đọc màn hình) | axe-core WCAG 2.1 AA ở trạng thái có dữ liệu, tải, lỗi một khối, rỗng, "Chưa có cụm sân", bảng thay thế mở, 375 và 1280; Tab qua toàn trang; NVDA đọc biểu đồ | axe 0 lỗi critical / serious; đúng **một** `h1` "Tổng quan"; thứ tự Tab hợp lý, focus thấy rõ, ô cụm / khoảng / "Làm mới" / "Xem dạng bảng" / link dùng bằng bàn phím; NVDA đọc "18:00, 75%", "Vắng", "Đóng cửa"; màu "vắng" tương phản ≥ 3:1 với nền | Thủ công (axe-core, NVDA / VoiceOver) | Thủ công – chờ nghiệm thu (phần NVDA / VoiceOver). Phần tự thử Pass: axe 0 critical / serious ở có dữ liệu, bảng mở, lỗi một khối (375 + 1280); một `h1`; Tab qua 39 / 42 điểm đều có vòng focus; đổi khoảng / cụm bằng Enter + mũi tên được; màu "Vắng" #D97706 trên nền trắng 3,19:1 |
| TC-148 | AC-01.6, AC-04.2 (đi tắt trên trình duyệt) | Chưa đăng nhập mở `/admin?venueId=2&range=30`; đăng nhập `staff@demo.local`, `customer@demo.local` mở `/admin`; `admin@` mở `/admin?venueId=abc&range=15`, `/admin?venueId=999999` | Chuyển `/login`, đăng nhập xong về đúng `/admin?venueId=2&range=30`; staff / customer thấy "Bạn không có quyền xem trang này"; tham số sai bị bỏ khỏi URL không báo lỗi; 999999 → toast "Không tìm thấy cụm sân, đang hiện tất cả" và URL còn `/admin` | Thủ công (Playwright) | Pass (Playwright: đăng nhập qua form về đúng `/admin?venueId=2&range=30`; staff@ / customer@ thấy "Bạn không có quyền truy cập trang này", không gọi API thống kê; `venueId=abc&range=15` bị bỏ; 999999 → toast 1 lần, URL `/admin`, mỗi API 404 chỉ 1 request) |
| TC-149 | BR-09 (định dạng, đối chiếu số liệu) | Sau seed: so 3 thẻ với SQL `SUM(total_price)` theo kỳ; so "Đơn chơi hôm nay" với `/admin/bookings?from=<hôm nay>&to=<hôm nay>`; so "Việc quá hạn" với `/admin/tasks?due=overdue` | Tiền `1.234.000 ₫`, ngày `dd/MM`, giờ 24h theo giờ VN; số khớp SQL / trang đích | Thủ công | Pass (sau seed: 3 thẻ = SQL độc lập 6.120.000 / 26 đơn, 40.445.000 / 174, 167.605.000 / 707; 4 số hôm nay 26 / 15 / 36 / 6 = SQL; Việc quá hạn 1 = `/admin/tasks?due=overdue`; tiền `6.120.000 ₫`, giờ 24h. Ghi chú: danh sách `/admin/bookings?from=&to=` hôm nay có 27 đơn = 26 + 1 đơn đã huỷ – xem Quan sát O-1) |

### 15. Đối chiếu Figma (`/admin` – màn hình chính, design 4.4)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-150 | Design 4.4 (**bắt buộc**, frame 1–4 desktop) | Mở Section `admin-dashboard` trên Page `tasks` (`ekUs10jlUfl94bco1ktTFP`); so với màn hình thật 1280 các trạng thái tương ứng | Bố cục, chữ, thứ tự khối, biến thể thẻ doanh thu (tăng / giảm / kỳ trước 0), cột "Vắng", ô cụm có "Ngừng hoạt động", bảng thay thế, skeleton, lỗi một khối khớp Figma; lệch ghi vào `ui-design.md` | Thủ công | Thủ công – chờ nghiệm thu (phiên QA không có công cụ Figma; không thử lại) |
| TC-151 | Design 4.4 (**bắt buộc**, frame 5–8 mobile) | So frame 375 có dữ liệu, đang tải, rỗng / lỗi + toast, "Chưa có cụm sân" với màn hình thật 375 | Khớp Figma (thanh ngang, truy cập nhanh 2 cột, toast, nút "Thêm cụm sân") | Thủ công | Thủ công – chờ nghiệm thu (phiên QA không có công cụ Figma; không thử lại) |
| TC-152 | Design 4.4 (frame C – component) | So component thẻ doanh thu 4 biến thể, cột / thanh (thường / vắng / đóng cửa), ô số hôm nay, dòng sắp diễn ra | Khớp; màu dùng token theme, mọi biến thể có chữ đi kèm màu | Thủ công | Thủ công – chờ nghiệm thu (phiên QA không có công cụ Figma; không thử lại) |

### 16. Postman và nghiệm thu (design 2.10)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-155 | Design 2.10 (**bắt buộc**, thư mục "Quản lý – Tổng quan") | `npm run db:seed`; `npx newman run docs/api/sports-facility.postman_collection.json -e docs/api/sfm-local.postman_environment.json --folder "Quản lý – Tổng quan"` (chạy riêng, không phụ thuộc thư mục khác) | Thư mục có: đăng nhập `admin@demo.local`; RV, TD, OC (không `venueId`), RV / TD / OC có `venueId` (id lấy động), OC `range=30`, OT → `200`; OC `range=15` → `400`; RV `venueId=999999` → `404 VENUE_NOT_FOUND`; đăng nhập `staff@demo.local` → RV `403`. Test script: `Cache-Control: no-store`, `amount` khớp `/^\d+$/`, mọi `rate` ≤ 100 hoặc `null`. 0 assertion fail | Thủ công (newman) | Pass (newman ngay sau seed, API cổng 6800: 13 request, 40 assertion, 0 fail) |
| TC-156 | Nghiệm thu chủ dự án | Đăng nhập `admin@demo.local` mở `/admin` trên điện thoại thật / DevTools 375 và máy tính; thao tác đổi cụm, khoảng, "Làm mới", bấm việc quá hạn, một đơn sắp diễn ra, các link nhanh | Dễ đọc, số hợp lý với seed, đi đúng trang đích (`/admin/bookings?bookingId=`, `/admin/tasks?due=overdue`, …); README cập nhật (Postman, khach3–5 theo `[Q-QA-01]`) | Thủ công – chờ nghiệm thu | Thủ công – chờ nghiệm thu |

## Tổng hợp

| Nhóm | Số TC | Tự động API | Tự động web | Thủ công |
| --- | --- | --- | --- | --- |
| 1. Doanh thu | 17 | 17 | 0 | 0 |
| 2. Hôm nay, Sắp diễn ra | 8 | 8 | 0 | 0 |
| 3. Lấp đầy | 12 | 12 | 0 | 0 |
| 4. Việc quá hạn | 3 | 3 | 0 | 0 |
| 5. Tham số, lọc cụm, 404, route | 6 | 6 | 0 | 0 |
| 6. Quyền, `no-store`, demo | 6 | 6 | 0 | 0 |
| 7. Hàm thuần | 4 | 4 | 0 | 0 |
| 8. Hiệu năng, `EXPLAIN`, số câu SQL | 5 | 5 | 0 | 0 |
| 9. Migration, bất biến index | 3 | 3 | 0 | 0 |
| 10. Mutation | 1 | 0 | 0 | 1 |
| 11. Seed | 2 | 1 | 0 | 1 |
| 12. Hồi quy | 3 | 2 | 1 | 0 |
| 13. Web unit / component | 18 | 0 | 18 | 0 |
| 14. Giao diện 375 / 1280, axe | 5 | 0 | 0 | 5 |
| 15. Đối chiếu Figma | 3 | 0 | 0 | 3 |
| 16. Postman, nghiệm thu | 2 | 0 | 0 | 2 |
| **Tổng** | **98** | **67** | **19** | **12** |

Theo loại (mỗi TC tính một lần theo mục đích chính):

| Loại | Số TC | Mã |
| --- | --- | --- |
| Thành công | 17 | 001, 002, 003, 011, 016, 020, 022, 023, 040, 041, 047, 060, 128, 131, 134, 135, 140 |
| Lỗi / dữ liệu sai | 7 | 065, 066, 067, 068, 070, 125, 132 |
| Biên (thời gian, làm tròn, Decimal, giờ mở cửa, rỗng, ≤ 100%) | 33 | 004..010, 012..015, 017, 021, 024, 026, 027, 042..046, 049..051, 061, 062, 069, 085..088, 126, 127 |
| Bảo mật / quyền / demo / không cache | 9 | 025, 075..080, 098, 142 |
| Hiệu năng, truy vấn, migration, khoá, mutation, đối chiếu SQL–JS | 9 | 048, 095, 096, 097, 099, 102, 103, 104, 110 |
| Seed, hồi quy, web component (trạng thái, a11y), giao diện, Figma, Postman, nghiệm thu | 23 | 115, 116, 118..120, 129, 130, 133, 136..139, 141, 145..152, 155, 156 |

Ánh xạ AC → TC: AC-01.1 → 001, 002, 016, 134 · AC-01.2 → 011, 012, 126 · AC-01.3 → 134 · AC-01.4 → 014, 134, 141 · AC-01.5 → 129, 134 · AC-01.6 → 075, 076, 142, 148 · AC-02.1 → 020, 021, 022, 135 · AC-02.2 → 023, 024, 026, 135 · AC-02.3 → 025, 079 · AC-03.1 → 040, 046, 136 · AC-03.2 → 047, 130 · AC-03.3 → 041, 042, 044, 045 · AC-03.4 → 136, 137, 147 · AC-03.5 → 138, 145 · AC-03.6 → 049, 139 · AC-04.1 → 016, 026, 131, 141 · AC-04.2 → 065..067, 125, 132, 148 · AC-04.3 → 133 · AC-05.1 → 060, 061, 062, 140 · AC-05.2 → 140, 145. BR-01 → 070, 075..078 · BR-02 → 001, 003, 017 · BR-03 → 002, 004..010, 015 · BR-04 → 011..013 · BR-05 → 020..022, 027 · BR-06 → 040..046, 048, 050, 051 · BR-07 → 047, 066, 086 · BR-08 → 016, 065..069 · BR-09 → 127, 136..138, 145, 146, 149 · BR-10 → 025, 079 · BR-11 → 128..130, 133 · BR-12 → 060..062 · BR-13 → 080, 095..097.

## Câu hỏi cho BA

Tiêu chí mơ hồ / chưa nói rõ phát hiện khi viết test case. **Đã chốt 2026-11-26: chủ dự án đồng ý mọi đề xuất** (Q-QA-06 ghi rõ môi trường đo là MySQL 8.4 cài trực tiếp trên máy, không Docker); TC ghi `[Q-QA-xx]` giữ nguyên theo đề xuất. Đã cập nhật requirements.md mục 5 và design.md mục 9.

- [x] **Q-QA-01 – `khach3@` … `khach5@demo.local` có thuộc danh sách tài khoản seed (`api/src/lib/seedAccounts.ts`) không?** Design TL-9 chỉ nói "không ghi vào README". Nếu **không** thêm vào danh sách, trên bản demo công khai ~1.000–1.500 đơn của họ ở `/admin/bookings`, lịch tổng, `/staff` sẽ hiện email / SĐT **đã che** và Quản lý demo **không huỷ hộ / check-in được** (admin-bookings, staff-schedule chỉ cho tài khoản seed) – trái ý đồ "dữ liệu mẫu". *Đề xuất:* thêm 3 email vào `SEED_ACCOUNT_EMAILS` (kèm cập nhật test seed accounts và câu "Tài khoản seed = 6 email" trong `docs/api/README.md`), README thêm một dòng "khach3–5: chủ đơn mẫu cho trang tổng quan, không dùng để đăng nhập thử". TC-116, TC-156. **Chốt (2026-11-26):** theo đề xuất.
- [x] **Q-QA-02 – Khối "Hôm nay" / "Sắp diễn ra" có tính đơn trên sân con / cụm đã ngừng hoạt động?** BR-03 nói doanh thu vẫn tính, BR-06 nói lấp đầy không tính, BR-05 / AC-02.2 không nói. *Đề xuất:* **có tính** (đơn vẫn giữ, khách vẫn có thể tới – giống doanh thu; design 2.4 hiện cũng không lọc `isActive`), không cần nhãn riêng. TC-027. **Chốt (2026-11-26):** theo đề xuất.
- [x] **Q-QA-03 – Ngưỡng "Vắng" (< 30%) so trên số đã làm tròn hay số chính xác?** 29,6% làm tròn thành 30% nhưng chính xác vẫn < 30%. *Đề xuất:* so trên `rate` **đã làm tròn** (số người dùng thấy): 29% → "Vắng", 30% → không; khung có sức chứa mà 0% cũng "Vắng"; khung `null` ("Đóng cửa") không "Vắng". TC-136. **Chốt (2026-11-26):** theo đề xuất.
- [x] **Q-QA-04 – Làm tròn tỷ lệ lấp đầy.** BR-06 chỉ ghi "làm tròn số nguyên". *Đề xuất:* nửa lên (74,5 → 75); 0 < x < 0,5% hiện "0%" và 99,5% ≤ x < 100% hiện "100%" (không thêm "dưới 1%" như dòng so sánh – bảng thay thế có số giờ chính xác). TC-088. **Chốt (2026-11-26):** theo đề xuất.
- [x] **Q-QA-05 – % so sánh rất lớn** (kỳ trước 50.000 ₫, kỳ này 12.000.000 ₫ → +23.900%). *Đề xuất:* hiện đủ số, ngăn nghìn kiểu Việt Nam "▲ 23.900% so với …" bằng `formatInteger`, không rút gọn "> 999%". TC-012, TC-126. **Chốt (2026-11-26):** theo đề xuất.
- [x] **Q-QA-06 – Cách đo "≤ 1 giây với 10.000 đơn" (BR-13).** Chưa nói đo ở đâu, phân bố dữ liệu, lấy lần nào. *Đề xuất:* MySQL local, 10.000 đơn rải 70 ngày quanh "bây giờ" trên 20 sân / 4 cụm; 1 lần khởi động rồi đo 5 lần, lấy **trung vị** < 1.000 ms cho từng API (có / không `venueId`, `range` 7 và 30); kèm `EXPLAIN` để không phụ thuộc máy nhanh / chậm. TC-095. **Chốt (2026-11-26):** theo đề xuất, môi trường đo là **MySQL 8.4 cài trực tiếp trên máy, không Docker**; 1 lần khởi động + 5 lần, trung vị < 1.000 ms mỗi API, kèm `EXPLAIN`.
- [x] **Q-QA-07 – "Lấp đầy trung bình" khi khoảng chưa có đơn.** AC-03.6 chỉ nói "đủ cột 0% kèm Chưa có đơn nào…". *Đề xuất:* vẫn hiện "Lấp đầy trung bình 0%" cạnh câu "Chưa có đơn nào trong khoảng này"; khi "Chưa có sân con đang hoạt động" thì ẩn dòng trung bình. TC-139. **Chốt (2026-11-26):** theo đề xuất.
- [x] **Q-QA-08 – Hai con số "hôm nay" có thể khác nhau khi có đơn `PENDING`.** Thẻ doanh thu "Hôm nay – n đơn" bỏ `PENDING` (BR-02), còn "Đơn chơi hôm nay" tính `PENDING` (BR-05). Bản 1 không tạo `PENDING` nên luôn bằng nhau; bản 2 (giữ chỗ VNPay) sẽ lệch, người xem có thể thấy mâu thuẫn. *Đề xuất:* giữ như BR ở bản 1 (test TC-003, TC-022 khẳng định hành vi), ghi chú cho bản 2 xem lại nhãn (ví dụ "n đơn đã xác nhận"). Không đổi code. **Chốt (2026-11-26):** theo đề xuất.

## Kết quả lần chạy (2026-11-26)

| Kết quả | Số TC | Mã |
| --- | --- | --- |
| Pass | 93 | mọi TC còn lại |
| Fail | 0 | – |
| Thủ công – chờ nghiệm thu | 5 | TC-147 (phần NVDA / VoiceOver; axe + bàn phím đã Pass), TC-150, TC-151, TC-152 (phiên QA không có công cụ Figma – theo dặn không thử lại), TC-156 |

Môi trường thử giao diện: `npm run build` + `next start -p 5400` (`API_URL=http://localhost:6800`, `SITE_URL=http://localhost:5400`), API `PORT=6800` trên DB dev sau `npm run db:seed`, MySQL 8.4 local cổng 3307, Chrome headless qua playwright-core + axe-core (WCAG 2.1 AA), 375 × 812 và 1280 × 800. Script QA: 63 kiểm tra, 60 đạt ngay; 3 "không đạt" đều do script (bộ chọn thẻ doanh thu đếm trùng `li` + `article`; nhấn phím quá nhanh khi listbox vừa mở) – thử lại bằng script riêng: thẻ xếp dọc đúng, Enter → mũi tên → Enter đổi được cả "Khoảng" và "Cụm sân".

Không tìm thấy bug mới.

### Quan sát (không phải bug, để chủ dự án cân nhắc)

- **O-1 (TC-149, TL-10):** "Đơn chơi hôm nay" không tính đơn đã huỷ (BR-05) nhưng link "Xem tất cả" → `/admin/bookings?from=<hôm nay>&to=<hôm nay>` liệt kê mọi trạng thái, nên sau seed trang đích có 27 dòng so với 26 (1 đơn "Đã huỷ"). Đúng thiết kế TL-10; nếu muốn khớp số có thể thêm bộ lọc trạng thái ở bản sau.
- **O-2 (F-6, có sẵn):** axe báo `aria-hidden-focus` khi listbox Radix `Select` **đang mở** (Frontend đã ghi, giống `/admin/pricing`); khi đóng 0 lỗi. Không tính là lỗi của chức năng này.
- **O-3 (D-10):** TC-118 yêu cầu "test cũ pass không sửa" – Backend sửa một test cũ (people TC-115, danh sách index `bookings` cố định) vì có 2 index mới; ý của test giữ nguyên. QA chấp nhận.

## Bug

Không có bug ở lần chạy 2026-11-26.

## Kết quả lệnh

```
cd api && npm run lint && npm run typecheck && npm test
  lint: 0 lỗi · typecheck: OK
  Test Files  163 passed (163) · Tests  3035 passed (3035) · Duration 405.75s
TZ=America/New_York npx vitest run src/modules/admin-dashboard prisma/seedDashboard.test.ts
  Test Files  12 passed (12) · Tests  195 passed (195)
TZ=Asia/Tokyo npx vitest run src/modules/admin-dashboard prisma/seedDashboard.test.ts
  Test Files  12 passed (12) · Tests  195 passed (195)
npx prisma migrate status → 10 migrations, Database schema is up to date!

cd web && npm run lint && npm run typecheck && npm test
  lint: 0 lỗi · typecheck: OK
  Test Files  121 passed (121) · Tests  2106 passed (2106)
SITE_URL=http://localhost:5400 API_URL=http://localhost:6800 npm run build → OK (ƒ /admin)

npm run db:seed (×3, idempotent) → khach3/4/5 = 490/490/489 đơn, 0 cặp chồng giờ
npx newman run docs/api/sports-facility.postman_collection.json -e <env baseUrl :6800> --folder "Quản lý – Tổng quan"
  requests 13 / 0 failed · assertions 40 / 0 failed
Playwright + axe (375, 1280): 63 kiểm tra, 0 lỗi thật (3 lỗi script, đã thử lại – xem trên)
```
