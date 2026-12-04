# Test case: Lưới giờ trống real-time (realtime-slots)

- **Slug:** `realtime-slots`
- **Yêu cầu:** [requirements.md](requirements.md) · **Thiết kế:** [design.md](design.md) (cùng duyệt 2026-12-04, Q1–Q6, TQ-1..TQ-5 theo đề xuất; [ADR-0017](../../adr/0017-real-time-sse-cung-ten-mien-va-hub-trong-tien-trinh.md))
- **Phạm vi:** API (`publishSlots`, 16 điểm phát, `PublicHub`, `GET /api/venues/:slug/availability/stream`, 2 bộ đếm rate limit mới, tách `lib/realtime/sse.ts`) và web (`sse-client`, `slots-stream`, `useSlotsRealtime`, làm mới ngầm, `GridFreshness`, mất giờ ở `/booking/new`). Không đổi schema, không Figma.
- **Lần chạy gần nhất:** chưa chạy (viết test case trước khi có code, 2026-12-04).
- **Chênh nhỏ giữa requirements và design:** test theo **design** ở bốn điểm: (1) nhịp tải lại xem trước chuỗi **20 giây**; (2) điều kiện mở luồng ở trang chi tiết cụm gồm cả "đã vào khung nhìn" (IntersectionObserver, `rootMargin 300px`), `/booking/new` bỏ điều kiện này; (3) dòng chữ lúc chờ: `pending` chỉ hiện "Cập nhật lúc HH:mm", câu "Lịch tự làm mới…" chỉ sau khi đã vào `poll`; (4) `HEAD` tới stream trả **405**.

## Quy ước

**Loại test** (cột "Loại", mỗi TC đúng một loại để đếm):

| Loại | Ý nghĩa | File dự kiến |
| --- | --- | --- |
| **Int** | Vitest + Supertest, MySQL thật, tự tạo dữ liệu | `api/src/modules/browse/slots.*.int.test.ts` (`slots.publish`, `slots.rollback`, `slots.race`, `slots.ratelimit`, `slots.grid`), mở rộng test chat khi cần |
| **SSE** | Vitest + `app.listen(0)`, đọc luồng bằng `fetch` + parser `api/src/test/sse.ts`; hub nhận `heartbeatMs` / `rotateMs` nhỏ | `api/src/modules/browse/slots.stream.int.test.ts` |
| **Unit** | Hàm thuần, quét mã, hub với sink giả, hook với timer giả (môi trường `node`) | `api/src/lib/realtime/public-hub.test.ts`, `api/src/modules/browse/slots.events.test.ts`, `slots.coverage.test.ts`, `web/src/lib/realtime/sse-client.test.ts`, `web/src/features/browse/*.test.ts` |
| **Component** | Vitest + Testing Library `jsdom`, `EventSource` giả, fake timers, MSW / mock fetch | `web/src/features/browse/components/*.test.tsx`, `web/src/features/booking/components/*.test.tsx` |
| **E2E** | Playwright (`next start` + rewrite), 2 context (A khách vãng lai, B đăng nhập) | `web/e2e/realtime-slots.spec.ts` |
| **Thủ công** | NVDA / VoiceOver, thiết bị thật, Lighthouse, script đo, production sau merge | – |

**Mã TC:** theo nhóm, `TC-A01`, `TC-B03`… Tên test ghi tiền tố `realtime-slots TC-xxx`.

**Dữ liệu dùng chung:**
- Tài khoản demo (mật khẩu `Demo@12345`, xem `docs/api/README.md`): **K1** `customer@demo.local`, **K2** `khach2@demo.local`, **NV** `staff@demo.local`, **QL** `admin@demo.local`. Int test tự tạo thêm khách **KA**, **KB**, nhân viên **NV-A** (Ánh Dương + Sao Mai).
- Cụm: **Ánh Dương** (slug `san-pickleball-anh-duong`, Sân 1, Sân 2), **Sao Mai**, **Cụm-ngừng** (`is_active = 0`). Môn **Pickleball** có sân ở ≥ 2 cụm.
- Giờ giả: `vi.setSystemTime` **2026-12-10 09:00 giờ VN** (thứ Năm). "Trong 14 ngày" = `[10/12, 23/12]` (hôm nay tới +13). Ngày mẫu **D = 12/12/2026**, khung mẫu Sân 1 `18:00 – 19:00`.
- "Nghe cụm X" = mở luồng `GET /api/venues/X/availability/stream` bằng `fetch` + parser SSE, không cookie. "Phát đúng một lần" = đúng **1** khung `event: slots` trên luồng của cụm đó trong 1 giây (loại `ready`, `: ping`); không khung nào trên luồng cụm khác.
- Khung `slots` hợp lệ theo `ALLOWED_SLOTS_FRAMES`: `{"scope":"dates","dates":[…]}` hoặc `{"scope":"venue"}`, không khoá nào khác.
- "Làm mới ngầm" = tải lại lưới không skeleton, không "Đang tải lịch sân", không mờ, không cuộn.
- "Gộp" = `createRefetchGate`: sự kiện đầu chạy sau 0–1 giây (jitter), các sự kiện trong 10 giây kế tiếp gộp một lần ở cuối.

## Danh sách test case

### A. Điểm phát sự kiện: 16 điểm, mỗi điểm phát đúng một lần sau commit (BR-02, BR-03, BR-04, AC-01.1..01.3, AC-04.1, AC-04.2)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-A01 | BR-03 (điểm 1), AC-01.1 | Int | Nghe Ánh Dương. KA `POST /api/bookings` Sân 1 `18:00–19:00` D | 201; phát đúng một lần `{"scope":"dates","dates":["2026-12-12"]}`; không cụm khác nhận | `slots.publish.int.test.ts` | Chưa chạy |
| TC-A02 | BR-03 (điểm 2), AC-01.3 | Int | Nghe Ánh Dương. KA `POST /api/recurring-bookings` 8 tuần, buổi đầu D, thứ Sáu 18:00 | 201; phát đúng một lần `dates: ["2026-12-12","2026-12-19"]` (tăng dần, **chỉ** 2 buổi trong 14 ngày; 6 buổi sau không có) | `slots.publish.int.test.ts` | Chưa chạy |
| TC-A03 | BR-03 (điểm 3), AC-01.2 | Int | KA có đơn D 18:00 (thành `CONFIRMED`); nghe cụm; KA `POST /api/bookings/:id/cancel` (trước 24 giờ) | 200; phát đúng một lần `dates ["2026-12-12"]` | `slots.publish.int.test.ts` | Chưa chạy |
| TC-A04 | BR-03 (điểm 3) | Int | KA huỷ **một buổi** của chuỗi (buổi D) | 200; phát đúng một lần `dates ["2026-12-12"]`; buổi khác của chuỗi không đổi, không phát thêm | `slots.publish.int.test.ts` | Chưa chạy |
| TC-A05 | BR-03 (điểm 4), AC-01.2, AC-04.1 | Int | QL `POST /api/admin/bookings/:id/cancel` huỷ hộ đơn D | 200; phát đúng một lần `dates ["2026-12-12"]` | `slots.publish.int.test.ts` | Chưa chạy |
| TC-A06 | BR-03 (điểm 5) | Int | KA huỷ cả chuỗi (còn 6 buổi sắp tới, 2 buổi trong 14 ngày) | 200; phát đúng một lần với 2 ngày trong 14 ngày, tăng dần | `slots.publish.int.test.ts` | Chưa chạy |
| TC-A07 | BR-03 (điểm 6), AC-04.1 | Int | QL huỷ các buổi còn lại của chuỗi KA (`cancelRecurringAsAdmin`) | 200; phát đúng một lần, `dates` như TC-A06 | `slots.publish.int.test.ts` | Chưa chạy |
| TC-A08 | BR-03 (điểm 7), AC-04.1 | Int | QL `PATCH` ngừng KA kèm "Huỷ luôn các đơn sắp tới" (KA có 3 đơn ở Ánh Dương ngày D, 13/12 và 1 đơn ở Sao Mai) | 200; Ánh Dương nhận một khung `dates ["2026-12-12","2026-12-13"]`, Sao Mai nhận một khung `dates` riêng; mỗi cụm đúng một lần | `slots.publish.int.test.ts` | Chưa chạy |
| TC-A09 | BR-03 (điểm 8), AC-04.2 | Int | QL `saveDay` bảng giá Sân 1 | 200; Ánh Dương nhận đúng một lần `{"scope":"venue"}` | `slots.publish.int.test.ts` | Chưa chạy |
| TC-A10 | BR-03 (điểm 9), AC-04.2 | Int | QL `copyDays` bảng giá trong Sân 1 | 200; đúng một lần `{"scope":"venue"}` (không phát 7 lần theo số ngày chép) | `slots.publish.int.test.ts` | Chưa chạy |
| TC-A11 | BR-03 (điểm 10), AC-04.2 | Int | QL `copyToCourts` từ Sân 1 sang Sân 2 và sân ở Sao Mai | Ánh Dương nhận đúng một lần; Sao Mai nhận đúng một lần; không phát lặp theo số sân đích cùng cụm | `slots.publish.int.test.ts` | Chưa chạy |
| TC-A12 | BR-03 (điểm 11), AC-04.2 | Int | QL `updateVenue` đổi giờ mở cửa Ánh Dương | 200; đúng một lần `{"scope":"venue"}` | `slots.publish.int.test.ts` | Chưa chạy |
| TC-A13 | BR-03 (điểm 12), AC-04.2 | Int | QL `setVenueStatus` ngừng rồi mở lại Ánh Dương (nghe trước khi ngừng) | Mỗi lần đổi đúng một lần `{"scope":"venue"}`; ngừng xong luồng đang mở vẫn nhận khung này | `slots.publish.int.test.ts` | Chưa chạy |
| TC-A14 | BR-03 (điểm 13), AC-04.2 | Int | QL `createCourt` thêm Sân 3 vào Ánh Dương | 201; đúng một lần `{"scope":"venue"}` | `slots.publish.int.test.ts` | Chưa chạy |
| TC-A15 | BR-03 (điểm 14, 15), AC-04.2 | Int | QL `updateCourt` Sân 1; `setCourtStatus` ngừng rồi mở lại Sân 1 | Mỗi thao tác đúng một lần `{"scope":"venue"}` (qua `courts`); sân ngừng thì lưới API không còn Sân 1 | `slots.publish.int.test.ts` | Chưa chạy |
| TC-A16 | BR-03 (điểm 16), AC-04.2 | Int | QL `setSportStatus` ngừng Pickleball (có sân ở Ánh Dương và Sao Mai, cả sân đang ngừng) | Cả hai cụm nhận đúng một lần `{"scope":"venue"}`; cụm chỉ có môn khác không nhận | `slots.publish.int.test.ts` | Chưa chạy |
| TC-A17 | BR-04 | Int | Đơn có `start_at` 00:30 giờ VN ngày 12/12 (= 17:30 UTC ngày 11/12) và 06:00 VN (= 23:00 UTC hôm trước) | `dates` theo ngày **VN** (`"2026-12-12"`), không theo UTC | `slots.publish.int.test.ts` | Chưa chạy |
| TC-A18 | BR-04 (biên 14 ngày) | Int | Huỷ lần lượt đơn ngày 10/12 (hôm nay), 23/12 (+13), 24/12 (+14), 11/12 | 10/12 và 23/12 có trong `dates`; 24/12 **không phát gì** (dãy rỗng không phát) | `slots.publish.int.test.ts` | Chưa chạy |
| TC-A19 | BR-04, BR-02 | Int | QL huỷ chuỗi mà mọi buổi còn lại đều ngoài 14 ngày (+14 trở đi) | 200; không phát khung nào | `slots.publish.int.test.ts` | Chưa chạy |
| TC-A20 | BR-04 | Int | Huỷ hàng loạt (ngừng khách) có 3 đơn cùng ngày D ở 2 sân | `dates` không trùng (`["2026-12-12"]`), tăng dần; một khung duy nhất | `slots.publish.int.test.ts` | Chưa chạy |

### B. Không phát khi không có thay đổi, rollback, 409; lỗi phát không hỏng nghiệp vụ (BR-01, BR-02, BR-03, AC-01.3, ADR-0017)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-B01 | BR-02, BR-01 | Int | Có đơn Sân 1 D `18:00–19:00` (KB). Nghe cụm. KA đặt trùng | 409 `BOOKING_CONFLICT`; **không** khung `slots`; DB không có đơn mới | `slots.rollback.int.test.ts` | Chưa chạy |
| TC-B02 | AC-01.3, BR-02 | Int | Chuỗi 8 tuần mà buổi thứ 3 trùng đơn có sẵn; nghe cụm | 409 kèm danh sách ngày trùng (ADR-0010); không buổi nào được tạo; không khung `slots` | `slots.rollback.int.test.ts` | Chưa chạy |
| TC-B03 | BR-02 (rollback) | Int | Mô phỏng lỗi (ném lỗi sau `INSERT` trong `$transaction`, ví dụ spy trên hàm tính giá / tạo bước cuối) khi `createBooking` | Transaction rollback, API 500; không khung `slots`; không đơn trong DB | `slots.rollback.int.test.ts` | Chưa chạy |
| TC-B04 | BR-02, BR-03 | Int | Dữ liệu sai: body thiếu `courtId`, giờ quá khứ, sân ngừng, `venue` ngừng; nghe cụm | 400 / 404 / 422 theo API hiện có; không phát | `slots.rollback.int.test.ts` | Chưa chạy |
| TC-B05 | BR-02 | Int | KA gửi lại đặt sân với `ALREADY_BOOKED` (đơn của chính KA cùng khung) | `ALREADY_BOOKED`; không phát | `slots.rollback.int.test.ts` | Chưa chạy |
| TC-B06 | BR-02 | Int | Huỷ đơn đã `CANCELLED` lần 2; huỷ hộ lần 2; huỷ chuỗi đã huỷ hết (`count = 0`) | Phản hồi như hiện có; không phát | `slots.rollback.int.test.ts` | Chưa chạy |
| TC-B07 | BR-02 | Int | Huỷ đơn còn dưới 24 giờ (`CANCEL_TOO_LATE`); huỷ đơn của người khác (404 / 403) | Không đổi dữ liệu; không phát | `slots.rollback.int.test.ts` | Chưa chạy |
| TC-B08 | AC-04.1, BR-03 | Int | QL ngừng khách **không** kèm huỷ (KA có đơn sắp tới); ngừng khách kèm huỷ nhưng không có đơn sắp tới (`cancelledCount = 0`) | Cả hai không phát | `slots.rollback.int.test.ts` | Chưa chạy |
| TC-B09 | BR-03 | Int | Check-in đơn D; đổi ghi chú đơn; tạo / đổi công việc; đổi hồ sơ / mật khẩu người dùng | Không phát | `slots.rollback.int.test.ts` | Chưa chạy |
| TC-B10 | BR-03, AC-04.2 | Int | QL `createVenue`, `createSport`, `updateSport` (đổi tên môn) | Không phát (nghe một cụm có sẵn) | `slots.rollback.int.test.ts` | Chưa chạy |
| TC-B11 | BR-03, design 2.4 | Int | `cancelUpcomingOfCustomerAsAdmin` chạy trong transaction `setCustomerStatus` | Đúng **một** lần phát (từ điểm 7), không phát hai lần, không phát trước commit | `slots.rollback.int.test.ts` | Chưa chạy |
| TC-B12 | BR-02 (ngoại lệ) | Int | QL lưu bảng giá / sửa cụm với giá trị y hệt cũ | Có phát `{"scope":"venue"}` (vô hại, đúng ngoại lệ BR-02) | `slots.rollback.int.test.ts` | Chưa chạy |
| TC-B13 | BR-02 (sau commit) | Int | Trong test, đăng ký listener spy `broadcast`; khi `broadcast` chạy, đọc DB bằng kết nối **khác** | Dữ liệu mới đã thấy được (đã commit); `broadcast` không chạy trong lúc transaction còn mở | `slots.rollback.int.test.ts` | Chưa chạy |
| TC-B14 | BR-02 | Int | Có người nghe; mô phỏng lỗi đọc DB trong `publishSlots` (spy `prisma.$queryRaw` / `findMany` ném) lúc `POST /api/bookings` | Vẫn 201, đơn đã lưu; không ném lỗi; `logger.warn` chỉ ghi **tên lỗi**, không ghi IP, slug, nội dung | `slots.rollback.int.test.ts` | Chưa chạy |
| TC-B15 | BR-02 | Int | Có người nghe; sink của một người nghe ném khi `write`, một sink khác bình thường | Request 201; người nghe còn lại vẫn nhận; hub gỡ sink lỗi | `slots.rollback.int.test.ts` | Chưa chạy |
| TC-B16 | BR-02, ADR-0017 | Unit | `publishSlots` với `setImmediate` giả, DB đọc chậm 2 giây | Hàm trả đồng bộ ngay (không `await`, không trả promise), không ném; phản hồi API không phụ thuộc thời gian đọc | `slots.events.test.ts` | Chưa chạy |
| TC-B17 | BR-02, design 2.4 | Int | 0 người nghe (`publicHub.size() === 0`); đặt sân và huỷ đơn; đếm câu SQL (spy `$on("query")`) | `publishSlots` thêm **0** truy vấn | `slots.publish.int.test.ts` | Chưa chạy |
| TC-B18 | BR-06, design 2.4 | Int | 50 người nghe cùng cụm (sink giả); một lần đặt sân | `publishSlots` thêm đúng **1** truy vấn đọc; mỗi người nghe nhận cùng một khung (dựng một lần) | `slots.publish.int.test.ts` | Chưa chạy |
| TC-B19 | BR-01 | Int | `Promise.all` 2 `POST /api/bookings` cùng sân, cùng giờ; nghe cụm | Đúng 1 × 201, 1 × 409 `BOOKING_CONFLICT`; DB đúng 1 đơn; **đúng 1** khung `slots` | `slots.race.int.test.ts` | Chưa chạy |
| TC-B20 | BR-01 | Int | `Promise.all` 10 request đặt cùng sân, cùng giờ, có 20 người nghe | Đúng 1 × 201, 9 × 409; đúng 1 khung `slots` mỗi người nghe; không deadlock | `slots.race.int.test.ts` | Chưa chạy |
| TC-B21 | BR-01 | Int | Test "đặt trùng song song" gốc của `booking` và `recurring-booking` chạy khi hub công khai có người nghe | Vẫn pass không sửa; kết quả như khi không có người nghe | `slots.race.int.test.ts` | Chưa chạy |

### C. Test quét chống quên phát và hàm thuần phía API (design 2.4 "Chống quên phát")

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-C01 | Chống quên phát | Unit | Quét AST `api/src` (trừ `generated`, test): mọi lệnh `create*/update*/upsert/delete*` trên `booking`, `recurringBooking`, `court`, `venue`, `sport`, `priceRule` | Mỗi lệnh có mặt trong bảng khai báo `{ file, hàm, điểm phát hoặc lý do miễn }` | `slots.coverage.test.ts` | Chưa chạy |
| TC-C02 | Chống quên phát | Unit | Quét SQL thô `INSERT / UPDATE / DELETE` các bảng `bookings`, `recurring_bookings`, `courts`, `venues`, `sports`, `price_rules` (cả `$executeRaw`, `$queryRaw`) | Mỗi câu nằm trong bảng khai báo | `slots.coverage.test.ts` | Chưa chạy |
| TC-C03 | Chống quên phát (đối chứng) | Unit | Chạy bộ quét trên thư mục mẫu có thêm một `prisma.booking.update` chưa khai báo | Test quét báo **đỏ**, nêu file và hàm vi phạm | `slots.coverage.test.ts` | Chưa chạy |
| TC-C04 | Chống quên phát | Unit | Mọi mục khai báo "điểm phát" | Hàm tương ứng có gọi `publishSlots`; mục "miễn" có lý do không rỗng; không mục thừa (khai báo mà mã không còn) | `slots.coverage.test.ts` | Chưa chạy |
| TC-C05 | BR-02 | Unit | AST: mọi lời gọi `publishSlots` | Không nằm trong callback `prisma.$transaction(...)` và `withDeadlockRetry(...)` | `slots.coverage.test.ts` | Chưa chạy |
| TC-C06 | Design 2.4 | Unit | Đủ 16 điểm phát của bảng thiết kế có đúng 1 lời gọi ở hàm tương ứng | Số lời gọi và hàm khớp bảng (điểm 1–16) | `slots.coverage.test.ts` | Chưa chạy |
| TC-C07 | BR-04 | Unit | `datesInWindow`: biên `+13` (có), `+14` (không), hôm nay (có), hôm qua (không) | Đúng theo `[hôm nay, +13]` giờ VN | `slots.events.test.ts` | Chưa chạy |
| TC-C08 | BR-04 | Unit | `datesInWindow`: giờ `23:59` và `00:00` VN, `16:59` / `17:00` UTC; danh sách trùng, không theo thứ tự, rỗng | Tính theo giờ VN; kết quả không trùng, tăng dần; rỗng thì không phát | `slots.events.test.ts` | Chưa chạy |
| TC-C09 | BR-04 | Unit | Dựng khung `slots` từ kết quả bất kỳ | `JSON.parse(data)` chỉ có khoá `scope` (+ `dates`); không khoá khác (so với `ALLOWED_SLOTS_FRAMES`) | `slots.events.test.ts` | Chưa chạy |

### D. `PublicHub`: trần, tách khỏi chat (BR-06, BR-08, Q1, TQ-2)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-D01 | BR-08 | Unit | `add` 500 sink từ 50 IP (10 mỗi IP); `canAdmit` thứ 501 | `canAdmit` = false (trần tổng 500); sau `remove` một sink thì true | `public-hub.test.ts` | Chưa chạy |
| TC-D02 | BR-08 | Unit | 10 sink cùng IP; sink thứ 11 cùng IP; sink của IP khác | Thứ 11 bị từ chối; IP khác được; **không** đá luồng cũ | `public-hub.test.ts` | Chưa chạy |
| TC-D03 | BR-08 | Unit | `remove` gọi 2–3 lần cho cùng sink (đóng nhiều lần) | Trả chỗ đúng một lần; bộ đếm IP không âm; `size()` đúng | `public-hub.test.ts` | Chưa chạy |
| TC-D04 | BR-08 (biên IP) | Unit | `clientKey`: `x-client-ip` đúng khoá nội bộ, sai khoá, thiếu; IPv6 cùng /56 và khác /56 | Tin header chỉ khi đúng khoá; sai khoá dùng `req.ip`; IPv6 cùng /56 gom một khoá | `public-hub.test.ts` | Chưa chạy |
| TC-D05 | BR-04, design 2.2 | Unit | `add` hai sink cho hai cụm; `broadcast(topicA, frame)` | Chỉ sink cụm A nhận, đúng một lần, cùng một chuỗi khung (dựng một lần); `topicSize` đúng | `public-hub.test.ts` | Chưa chạy |
| TC-D06 | AC-04.3 | Unit | Đăng ký client chat vào `hub` và client công khai vào `publicHub`; `broadcast` / `hub.send` | `broadcast` không chạm client chat; `hub.send` không chạm client công khai; kiểu `PublicClient` không có `userId`, vai trò, phiên | `public-hub.test.ts` | Chưa chạy |
| TC-D07 | BR-06 | Unit | Heartbeat với `heartbeatMs = 50` | ≥ 3 comment `: ping` trong 300 ms; hằng số mặc định `20_000` | `public-hub.test.ts` | Chưa chạy |
| TC-D08 | BR-06, AC-03.4 | Unit | Xoay: `rotateDelayMs` với `Math.random` tiêm 0, 0.5, 0.999 | Nằm trong `[80, 100]` giây (90 ± 10); sau xoay có `rotate` rồi đóng | `public-hub.test.ts` | Chưa chạy |
| TC-D09 | BR-08 | Unit | Sink chậm: `write` trả `false`, buffer vượt 64 KB; sink khác bình thường | Sink chậm bị ngắt và gỡ; sink khác không ảnh hưởng | `public-hub.test.ts` | Chưa chạy |
| TC-D10 | BR-06, SIGTERM | Unit | `shutdown()` với 3 sink | Cả 3 nhận `rotate` rồi đóng; timer bị xoá; `canAdmit` = false sau shutdown (cho 503) | `public-hub.test.ts` | Chưa chạy |
| TC-D11 | BR-06 | Unit | Đóng sink: spy `clearInterval` / `clearTimeout`; ghi sau khi đóng | Heartbeat và timer xoay bị xoá; không `write` sau khi đóng | `public-hub.test.ts` | Chưa chạy |
| TC-D12 | BR-08 | Unit | `configure({ max: 3, perIp: 2 })` cho test | Trần theo cấu hình; chat (`hub`) không bị đổi theo | `public-hub.test.ts` | Chưa chạy |

### E. Luồng SSE công khai `GET /api/venues/:slug/availability/stream` (US-03, US-04, BR-04..BR-08)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-E01 | BR-06, design 2.1 | SSE | `GET .../san-pickleball-anh-duong/availability/stream` không cookie | 200; `text/event-stream; charset=utf-8`; `Cache-Control: no-store, no-transform`; `X-Accel-Buffering: no`; không `Content-Encoding` dù gửi `Accept-Encoding: gzip` | `slots.stream.int.test.ts` | Chưa chạy |
| TC-E02 | Design 2.1 | SSE | Đọc đầu luồng, đo thời gian | Thứ tự `retry: 2000` → `event: ready` `data: {}` → comment `: open` sau **250 ms** (± dung sai 150–600 ms); không `id:`, không `Last-Event-ID` được dùng | `slots.stream.int.test.ts` | Chưa chạy |
| TC-E03 | Design 2.1, AC-03.4 | SSE | `heartbeatMs = 50`, `rotateMs = 200`; chờ | Có `: ping`; có `event: rotate` `data: {}` rồi máy chủ đóng | `slots.stream.int.test.ts` | Chưa chạy |
| TC-E04 | AC-03.4 (hằng số) | Unit | Hằng số mặc định | `HEARTBEAT_MS = 20_000`; xoay 90 ± 10 giây (< 120 giây của rewrite Vercel) | `public-hub.test.ts` | Chưa chạy |
| TC-E05 | AC-04.4, design 2.1 | SSE | Slug sai: `a b`, `A_B`, 300 ký tự, `%00` | 400 `BAD_REQUEST` JSON, `no-store`; không mở luồng; hub không thêm client | `slots.stream.int.test.ts` | Chưa chạy |
| TC-E06 | AC-04.4 | SSE | Slug không tồn tại; slug của Cụm-ngừng | 404 `VENUE_NOT_FOUND`, **cùng body** với `GET /availability` của cụm đó; không mở luồng | `slots.stream.int.test.ts` | Chưa chạy |
| TC-E07 | Design 2.1 (theo design) | SSE | `HEAD .../availability/stream` | 405; không mở luồng; hub không thêm client | `slots.stream.int.test.ts` | Chưa chạy |
| TC-E08 | BR-05, design 2.3 | SSE | Mở luồng nhiều lần vượt `slotsStreamLimiter` (router test hạn mức nhỏ, ví dụ 3 / cửa sổ) | Lần vượt 429 `TOO_MANY_REQUESTS` JSON, không mở luồng | `slots.stream.int.test.ts` | Chưa chạy |
| TC-E09 | BR-08 | SSE | `configure` trần tổng 3; mở 3 luồng (IP khác nhau), mở luồng thứ 4 | 503 `SERVER_BUSY` JSON; đóng 1 luồng thì mở lại được | `slots.stream.int.test.ts` | Chưa chạy |
| TC-E10 | BR-08, Q1 | SSE | Trần IP = 10: mở 10 luồng cùng IP, luồng 11; rồi mở bằng IP khác (`x-client-ip` + khoá nội bộ) | Luồng 11: 503; IP khác được 200 | `slots.stream.int.test.ts` | Chưa chạy |
| TC-E11 | BR-08, design 2.1 | SSE | `publicHub.shutdown()` đã gọi (đang tắt); mở luồng | 503 `SERVER_BUSY` | `slots.stream.int.test.ts` | Chưa chạy |
| TC-E12 | Design 2.1 (race) | SSE | `Promise.all` 30 request mở luồng với trần tổng 5 | Đúng 5 luồng được mở, 25 × 503; `size()` = 5 (không vượt trần dù song song) | `slots.stream.int.test.ts` | Chưa chạy |
| TC-E13 | Design 2.1 | SSE | Hub đã đầy; spy đếm truy vấn DB khi mở luồng bị từ chối | 503 với **0** truy vấn (`canAdmit` trước DB); luồng được nhận chỉ tốn **1** truy vấn `SELECT id FROM venues` | `slots.stream.int.test.ts` | Chưa chạy |
| TC-E14 | Design 2.1 (race) | SSE | Client ngắt (`abort`) trong lúc đang chờ câu tra cụm (làm chậm câu tra bằng spy) | Không `add` vào hub (`res.destroyed`); `size()` về 0; không rò luồng, không lỗi `ERR_STREAM_WRITE_AFTER_END` | `slots.stream.int.test.ts` | Chưa chạy |
| TC-E15 | Design 2.1 | SSE | Mở luồng, ngắt (`abort`) | `size()` và `topicSize` về 0; timer heartbeat và xoay bị xoá; bộ đếm IP trả lại | `slots.stream.int.test.ts` | Chưa chạy |
| TC-E16 | Design 2.1 | SSE | Mở luồng theo slug; QL đổi slug của cụm; phát `venue` | Luồng vẫn nhận (kênh khoá theo **id cụm**, không theo slug) | `slots.stream.int.test.ts` | Chưa chạy |
| TC-E17 | BR-06 (không gửi bù) | SSE | Header `Last-Event-ID: 5`, query `?x=1`, `?date=2026-12-12` | Bỏ qua; vẫn 200; chỉ `ready`, không gửi bù sự kiện cũ | `slots.stream.int.test.ts` | Chưa chạy |
| TC-E18 | Design 2.1 (không đọc cookie) | SSE | Gửi cookie JWT hợp lệ / sai / hết hạn / `token_version` cũ | Luôn 200 như không cookie; không truy vấn bảng `users`; hub không lưu `userId` | `slots.stream.int.test.ts` | Chưa chạy |
| TC-E19 | BR-04 | SSE | Nghe Ánh Dương; thực hiện lần lượt 5 thao tác (đặt, huỷ, đặt chuỗi, đổi giá, ngừng sân) | Mỗi khung `data` so **nguyên chuỗi** với `{"scope":"dates","dates":[…]}` hoặc `{"scope":"venue"}`; không `id:`; không khoá nào khác | `slots.stream.int.test.ts` | Chưa chạy |
| TC-E20 | BR-02, BR-03 | SSE | Nghe Ánh Dương; đặt sân ở Sao Mai | Luồng Ánh Dương **không** nhận khung nào | `slots.stream.int.test.ts` | Chưa chạy |
| TC-E21 | BR-06, SIGTERM | SSE | Mô phỏng tắt (gọi trình tự shutdown của `server.ts`) khi 3 luồng công khai + 2 luồng chat đang mở | Cả hai hub gửi `rotate` **trước** `server.close()`; `server.close` xong < 2 giây | `slots.stream.int.test.ts` | Chưa chạy |
| TC-E22 | Design 2.1 | SSE | Slug viết hoa / có `/` cuối: `.../Anh-Duong/availability/stream/` | Theo quy tắc slug hiện có của API lưới (nhất quán với `GET /availability`); không 500 | `slots.stream.int.test.ts` | Chưa chạy |
| TC-E23 | AC-04.2 (API lưới) | Int | Sau mỗi thao tác cấu hình (TC-A09, TC-A13, TC-A15): `GET /availability?date=12/…` | Ô hết giá → `UNAVAILABLE` ("Nghỉ"); sân ngừng biến khỏi lưới; cụm ngừng → 404 `VENUE_NOT_FOUND`; header vẫn `no-store`; request / response lưới không đổi so với trước | `slots.grid.int.test.ts` | Chưa chạy |

### F. Rate limit: bộ đếm riêng, không chặn đặt sân (BR-05, TQ-1)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-F01 | BR-05, design 2.3 | Int | 400 `GET /api/venues/x/availability?date=…` từ cùng IP trong 15 phút (hạn mức test nới tương ứng 1500 trong cấu hình thật) | Dùng `slotsGridLimiter`, **không** tính vào mức chung 300; 200 hết | `slots.ratelimit.int.test.ts` | Chưa chạy |
| TC-F02 | BR-05 | Int | Cạn `slotsGridLimiter` (router test hạn mức nhỏ); sau đó `POST /api/bookings` và `GET /api/bookings` cùng IP | Lưới 429 `TOO_MANY_REQUESTS`; **đặt sân vẫn không bị 429**, đặt thành công | `slots.ratelimit.int.test.ts` | Chưa chạy |
| TC-F03 | BR-05, BR-08 | Int | Cạn `slotsStreamLimiter` (60 / phút) cùng IP; sau đó `POST /api/bookings`, `GET /api/chat/unread`, `GET /availability` | Stream 429; đặt sân, chat, lưới không bị ảnh hưởng | `slots.ratelimit.int.test.ts` | Chưa chạy |
| TC-F04 | Design 2.3 | Unit | Hàm chọn limiter với: `GET /api/venues/a/availability`, `/api/venues/a/availability/` (chấp nhận `/`), `/API/Venues/a/Availability` (không phân biệt hoa thường), `…/availability/stream` | Khớp đúng bộ đếm lưới / luồng tương ứng | `slots.ratelimit.test.ts` | Chưa chạy |
| TC-F05 | Design 2.3 | Unit | `POST /api/venues/a/availability`; `GET /api/venues/a/availability/extra`; `GET /api/venues/a/availability/stream/x`; `GET /api/venues`; `GET /api/venues/a` | Không khớp: giữ mức chung 300 | `slots.ratelimit.test.ts` | Chưa chạy |
| TC-F06 | BR-05 | Int | IP A cạn bộ đếm lưới; IP B gọi lưới | IP B không bị ảnh hưởng (đếm theo IP) | `slots.ratelimit.int.test.ts` | Chưa chạy |
| TC-F07 | Design 2.3 | Int | `NODE_ENV=test`: gọi liên tục 2000 lần lưới / 100 lần stream (trừ router test hạn mức nhỏ) | Không 429 do nới như các limiter khác | `slots.ratelimit.int.test.ts` | Chưa chạy |
| TC-F08 | BR-05 | Int | Hết cửa sổ (`advanceTimers` hoặc cửa sổ nhỏ) | Gọi lại được 200 | `slots.ratelimit.int.test.ts` | Chưa chạy |
| TC-F09 | Hồi quy rate limit | Int | Test rate limit hiện có: nhân viên có phiên (`withSessionIpLimit`, trần 3000), chung 300 cho request không phiên, đăng nhập 5 / 15 phút | Pass **không sửa**; `withSlotsIpLimit` bọc ngoài không đổi hành vi các nhánh cũ | `chat.ratelimit.int.test.ts`, `ratelimit.int.test.ts` | Chưa chạy |
| TC-F10 | BR-05 (số liệu) | Unit | Hằng số cấu hình thật | `slotsGridLimiter` = 1500 / 15 phút; `slotsStreamLimiter` = 60 / 1 phút | `slots.ratelimit.test.ts` | Chưa chạy |

### G. Riêng tư và cô lập kênh (BR-04, AC-04.3)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-G01 | BR-04, AC-04.3 | SSE | Nghe cụm; đặt đơn của KA (có tên, SĐT, ghi chú nhạy cảm, mã đơn); lấy toàn bộ byte luồng | Toàn bộ dữ liệu luồng không chứa tên, email, SĐT, ghi chú, mã đơn / chuỗi, giá, lý do huỷ, `courtId`, giờ; chỉ `scope` + ngày | `slots.stream.int.test.ts` | Chưa chạy |
| TC-G02 | BR-04 | SSE | So sánh khung phát của: đặt một lần, huỷ cùng đơn, đặt chuỗi (buổi đầu cùng ngày), QL huỷ hộ | Cùng **dạng** `{"scope":"dates","dates":[…]}`; không phân biệt đặt / huỷ, một lần / định kỳ | `slots.stream.int.test.ts` | Chưa chạy |
| TC-G03 | BR-04 | SSE | Chuỗi 8 tuần: nghe cụm; đọc mọi khung | `dates` không chứa ngày ngoài `[hôm nay, +13]`; không lộ ngày buổi thứ 3 trở đi | `slots.stream.int.test.ts` | Chưa chạy |
| TC-G04 | AC-04.3 | SSE | KA có cuộc chat đang mở; nghe luồng công khai; NV nhắn trong cuộc chat | Luồng công khai không nhận `message`, `typing`, `read`, `conversation` | `slots.stream.int.test.ts` | Chưa chạy |
| TC-G05 | AC-04.3 | SSE | KA nghe `GET /api/chat/stream`; đặt / huỷ sân, đổi giá | Luồng chat không nhận khung `slots` nào | `slots.stream.int.test.ts` | Chưa chạy |
| TC-G06 | BR-04 | Int | Spy `logger` và log truy cập khi mở / đóng luồng, phát | Không log IP kèm slug / id cụm người xem; chỉ log truy cập hiện có | `slots.stream.int.test.ts` | Chưa chạy |
| TC-G07 | Design 2.5 (XSS) | Component | Web nhận `data` lạ: `{"scope":"x"}`, `{"scope":"dates","dates":["<img onerror>"]}`, JSON hỏng, `dates` toàn số | Không hiển thị nội dung nhận được; coi như `venue` đổi (tải lại, qua bộ gộp); không lỗi console | `slots-stream.test.ts` | Chưa chạy |

### H. Tách khỏi chat và hồi quy (BR-08, AC-04.3, design 2.2, FE-1)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-H01 | BR-08, Q1 | SSE | `publicHub` cấu hình trần 3, đầy 3 luồng công khai; NV-A mở `GET /api/chat/stream` | Chat mở được (200, `ready`); công khai luồng thứ 4: 503 | `slots.isolation.int.test.ts` | Chưa chạy |
| TC-H02 | BR-08 | SSE | Chat đầy (`CHAT_MAX_STREAMS` = 3); mở luồng công khai | Luồng công khai vẫn mở (200); chat thứ 4: 503 | `slots.isolation.int.test.ts` | Chưa chạy |
| TC-H03 | BR-08 | SSE | Trần IP: cùng IP mở 10 luồng công khai rồi 1 luồng chat; cùng IP mở 20 luồng chat rồi 1 luồng công khai | Chat vẫn mở (đếm riêng); luồng công khai vẫn mở khi chat đã 20 / IP; mỗi bên đúng trần của mình (10 và 20) | `slots.isolation.int.test.ts` | Chưa chạy |
| TC-H04 | BR-08 | SSE | Đóng 100% luồng công khai (shutdown `publicHub` riêng) | Luồng chat không bị đóng; ngược lại `hub.closeAll()` không đóng luồng công khai (cho tới shutdown tiến trình) | `slots.isolation.int.test.ts` | Chưa chạy |
| TC-H05 | FE-1, BE-1 | Unit | `hub.test.ts` sau khi tách `lib/realtime/sse.ts` | Pass, `git diff` của file test = rỗng; `hub.ts` vẫn re-export các hàm cũ | `hub.test.ts` | Chưa chạy |
| TC-H06 | BE-1 | SSE | `chat.stream.int.test.ts` (TC-147..168 của live-chat) sau tách | Toàn bộ pass, file không sửa | `chat.stream.int.test.ts` | Chưa chạy |
| TC-H07 | Hồi quy chat | Int | Toàn bộ test chat (`chat.*.int.test.ts`, `people.int.test.ts`, `seed.chat.int.test.ts`) | Pass không sửa | `api/src/modules/chat/*` | Chưa chạy |
| TC-H08 | FE-1 | Component | `web/src/lib/realtime/event-stream.test.ts` sau khi viết lại trên `sse-client` | Pass không sửa (Last-Event-ID, probe `/unread`, `expired`, resync); chat truyền `jitterMs = 0` | `event-stream.test.ts` | Chưa chạy |
| TC-H09 | FE-1 | Unit | Quét import: `sse-client.ts` | Không import từ `features/live-chat` hay `event-stream.ts` | `sse-client.test.ts` | Chưa chạy |
| TC-H10 | Hồi quy chat | E2E | `web/e2e/live-chat.spec.ts` | Pass không sửa | `live-chat.spec.ts` | Chưa chạy |
| TC-H11 | Hồi quy, BR-01 | Int | Test đặt trùng song song, `Promise.all` của `booking` / `recurring-booking` | Pass không sửa (cũng ở TC-B21) | `booking.int.test.ts` | Chưa chạy |

### I. Web: `sse-client`, `slots-stream`, bộ gộp, fallback (BR-05, BR-06, AC-01.4, AC-03.1..03.4)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-I01 | BR-05 | Unit | `createRefetchGate` (timer giả): sự kiện đầu tại t = 0 | Chạy sau 0–1 giây (jitter tiêm 0 / 0.5 / 0.999 → 0 / 500 / 999 ms), **không** quá 1 giây | `refetch-gate.test.ts` | Chưa chạy |
| TC-I02 | BR-05 | Unit | 5 sự kiện trong 10 giây sau lần chạy đầu | Gộp thành **một** lần ở cuối cửa sổ (~10–11 giây), không bỏ lần cuối; tổng ≤ 1 lần / 10 giây | `refetch-gate.test.ts` | Chưa chạy |
| TC-I03 | BR-05 (trần 110) | Unit | Mô phỏng 15 phút, mỗi giây một sự kiện + 10 lần xoay | ≤ 90 lần tải do cập nhật + 10 sau xoay + 10 mở luồng = ≤ 110 request | `refetch-gate.test.ts` | Chưa chạy |
| TC-I04 | BR-05, design 4.2 | Unit | Làm mới do `ready` / `focus` ngay trước một sự kiện `slots` | `ready` / `focus` **không** tính vào cửa sổ gộp: sự kiện `slots` ngay sau vẫn chạy sau 0–1 giây | `refetch-gate.test.ts` | Chưa chạy |
| TC-I05 | Design 4.2 | Unit | Đổi ngày giữa lúc gộp | Gate đặt lại; không tải lại cho ngày cũ | `refetch-gate.test.ts` | Chưa chạy |
| TC-I06 | AC-03.1 | Unit | `sse-client`: lỗi mạng liên tiếp (`onerror` giả) 6 lần | Chờ lần lượt 2, 4, 8, 16, 30, 30 giây; không để trình duyệt tự nối | `sse-client.test.ts` | Chưa chạy |
| TC-I07 | AC-03.4, design 4.1 | Unit | `slots-stream`: nhận `rotate` rồi đóng | Nối lại sau 2 giây + ngẫu nhiên 0–3 giây (tiêm random 0 / 0.999 → 2000 / 4997 ms) | `slots-stream.test.ts` | Chưa chạy |
| TC-I08 | AC-03.2 | Unit | EventSource bị từ chối (`readyState` CLOSED khi 503 / 429 / 404 / 400) | Thử mở lại mỗi **60 giây** (không 30) | `slots-stream.test.ts` | Chưa chạy |
| TC-I09 | AC-03.3 | Unit | Tab ẩn: ở giây 59 và 61 (`visibilitychange`) | Giây 59 chưa đóng; giây 61 đóng kết nối, **không gọi gì**; không làm mới 60 giây khi ẩn (`refetchIntervalInBackground: false`) | `sse-client.test.ts` | Chưa chạy |
| TC-I10 | AC-03.3 | Unit | Tab hiện lại sau khi đã đóng | Nối lại và làm mới ngầm ngay một lần; tab ẩn < 60 giây rồi hiện lại: không đóng, không nối lại thừa | `sse-client.test.ts` | Chưa chạy |
| TC-I11 | Design 4.1 | Unit | `pagehide` rồi `pageshow` (`persisted: true`) | `pagehide` đóng luồng; `pageshow` mở lại + làm mới ngầm; `persisted: false` không mở thừa | `sse-client.test.ts` | Chưa chạy |
| TC-I12 | BR-06, AC-01.4 | Unit | Hai nơi đăng ký cùng slug (trang đặt sân + khối lưới); rồi đổi ngày, đổi sân con | Chỉ **1** `EventSource`; đổi ngày / sân không mở kết nối mới; huỷ đăng ký cuối thì đóng | `slots-stream.test.ts` | Chưa chạy |
| TC-I13 | AC-03.2 | Unit | `useSlotsRealtime`: không `ready` sau 10 giây | `mode` từ `pending` sang `poll`; `refetchInterval` = 60 giây | `use-slots-realtime.test.ts` | Chưa chạy |
| TC-I14 | AC-03.2 | Unit | `ready` đến khi đang `poll` | `mode = live`; tắt interval 60 giây; làm mới ngầm một lần | `use-slots-realtime.test.ts` | Chưa chạy |
| TC-I15 | AC-03.2 | Unit | Không có `EventSource` (`undefined`) | Vào `poll` ngay, không lỗi, không ném | `use-slots-realtime.test.ts` | Chưa chạy |
| TC-I16 | AC-03.2 | Unit | Lưới trả 429 khi làm mới ngầm | Giữ lưới cũ; chuyển nhịp 60 giây (xem Câu hỏi 1) | `use-slots-realtime.test.ts` | Chưa chạy |
| TC-I17 | AC-01.4 | Unit | Đang xem 12/12; nhận `dates ["2026-12-13"]`; rồi nhận `dates ["2026-12-12","2026-12-13"]`; rồi `{"scope":"venue"}` | Lần 1: không tải lại; lần 2 và 3: tải đúng ngày 12/12 một lần | `use-slots-realtime.test.ts` | Chưa chạy |
| TC-I18 | AC-01.4 | Unit | Chuyển sang 13/12 sau khi có cập nhật ngày đó | Ngày 13/12 tự tải (`staleTime 0`), dữ liệu mới; không cần sự kiện | `use-slots-realtime.test.ts` | Chưa chạy |
| TC-I19 | BR-06, design 4.2 | Unit | Điều kiện mở luồng ở `/venues/[slug]`: (a) lưới chưa tải xong, (b) chưa vào khung nhìn, (c) trang chưa rảnh, (d) đủ cả ba | Chỉ (d) mới mở; `requestIdleCallback` timeout 3 giây, thiếu API thì dự phòng `setTimeout` 1,5 giây | `use-slots-realtime.test.ts` | Chưa chạy |
| TC-I20 | Design 4.2 | Unit | Ở `/booking/new` | Bỏ điều kiện khung nhìn: mở khi lưới tải xong + rảnh | `use-slots-realtime.test.ts` | Chưa chạy |
| TC-I21 | BR-06 | Unit | Vào màn thành công đặt sân; rời trang (unmount) | Luồng đóng; không còn timer | `slots-stream.test.ts` | Chưa chạy |
| TC-I22 | Design 4.2 | Unit | Dữ liệu mới nhận được bằng `refetchQueries({ type: "active", cancelRefetch })` | Request đang bay bị huỷ khi có sự kiện mới; chỉ query `active` | `use-slots-realtime.test.ts` | Chưa chạy |

### J. Web: làm mới ngầm, trạng thái, hiển thị (US-01, AC-03.5, BR-09)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-J01 | BR-09, AC-01.1 | Component | Lưới đã hiện; nhận `slots` đúng ngày; request lưới trả dữ liệu mới | Ô `18:00`, `18:30` Sân 1 thành "Đã đặt"; **không** skeleton; không chữ "Đang tải lịch sân"; lưới không mờ (không `aria-busy`, không `opacity`) | `availability-section.test.tsx` | Chưa chạy |
| TC-J02 | AC-01.1 | Component | Như TC-J01; `window.scrollY` và sân con, ngày đang chọn trước / sau | Không đổi; không gọi `scrollTo` / `scrollIntoView` | `availability-section.test.tsx` | Chưa chạy |
| TC-J03 | BR-09 | Component | Làm mới ngầm đang bay | Tiêu đề "Lịch sân" không hiện vòng quay (`Heading busy` chỉ khi `isFetching && isPlaceholderData`) | `availability-section.test.tsx` | Chưa chạy |
| TC-J04 | Design 4.2 | Component | Khách **đổi ngày** (dữ liệu ngày mới chưa có) | Vẫn skeleton / "Đang tải" như hiện nay (không dùng nhánh làm mới ngầm) | `availability-section.test.tsx` | Chưa chạy |
| TC-J05 | AC-01.2 | Component | 2 ô "Đã đặt" → "Trống" khi đơn bị huỷ; ô chưa qua, có giá | 2 ô thành link bấm được tới `/booking/new?...`; ô "Đã qua" / "Nghỉ" không thành link | `availability-section.test.tsx` | Chưa chạy |
| TC-J06 | AC-03.5 | Component | Làm mới ngầm trả 500 / lỗi mạng | Giữ lưới cũ; không skeleton; không khối lỗi; không toast, không `role="alert"`; thử lại ở nhịp sau | `availability-section.test.tsx` | Chưa chạy |
| TC-J07 | AC-03.5, AC-04.2 | Component | Làm mới ngầm trả 404 `VENUE_NOT_FOUND` (cụm vừa ngừng) | Hiện khối lỗi lưới hiện có (không giữ lưới cũ) | `availability-section.test.tsx` | Chưa chạy |
| TC-J08 | AC-03.5 | Component | Làm mới ngầm trả 400 ngày không hợp lệ | Theo `useDateRecovery` như hiện nay | `availability-section.test.tsx` | Chưa chạy |
| TC-J09 | AC-03.5 | Component | Lần tải **đầu** lỗi; có dữ liệu; rỗng | 4 trạng thái hiện có: lỗi kèm "Thử lại"; skeleton; rỗng; dữ liệu | `availability-section.test.tsx` | Chưa chạy |
| TC-J10 | BR-09, Q4 | Component | `GridFreshness` ở `live`, `poll`, `pending` | `live`: "Lịch tự cập nhật. Cập nhật lúc HH:mm"; `poll`: "Lịch tự làm mới mỗi phút. Cập nhật lúc HH:mm"; `pending` trước khi vào `poll`: chỉ "Cập nhật lúc HH:mm" (không nháy); giờ theo `Asia/Ho_Chi_Minh`; không `aria-live` | `grid-freshness.test.tsx` | Chưa chạy |
| TC-J11 | AC-03.2 | Component | Không có real-time: không hộp lỗi, không toast | Chỉ đổi dòng chữ nhỏ dưới lưới | `grid-freshness.test.tsx` | Chưa chạy |
| TC-J12 | AC-01.6 | Unit | `useChangedCells`: hai bản cùng ngày khác 2 ô; hai bản khác ngày; bản đầu | Trả `Set<courtId|start>` 2 ô trong 2 giây rồi rỗng; khác ngày hoặc lần đầu: rỗng; không đổi khi dữ liệu y hệt | `use-changed-cells.test.ts` | Chưa chạy |
| TC-J13 | AC-01.6, BR-09 | Component | Ô đổi trạng thái | Có lớp nhấn (chỉ `outline` / nền, không đổi kích thước); bỏ sau 2 giây; trạng thái vẫn có chữ ("Đã đặt" / "Trống") | `availability-section.test.tsx` | Chưa chạy |
| TC-J14 | AC-01.5 | Component | Ô `18:00` vừa bị đặt, A bấm trước khi lưới đổi; trang `/booking/new` nạp lưới mới có `18:00` "Đã đặt" | Vẫn điều hướng sang `/booking/new`; giờ không chọn được; hiện thông báo "vừa được đặt" (BR-07 lần nạp đầu) | `booking-form.test.tsx` | Chưa chạy |
| TC-J15 | BR-10 | Unit | Bundle: build web, đo chunk `/venues/[slug]` trước / sau | JS thêm vào trang công khai ≤ 3 KB gzip kể cả chunk lười; chunk chat **không** nạp cho khách chưa đăng nhập (mở rộng `chat-widget.bundle.test.ts`, `chunk-sizes.mjs`) | `chat-widget.bundle.test.ts` | Chưa chạy |
| TC-J16 | BR-10 | Unit | `/venues/[slug]` | Vẫn Server Component, `revalidate = 300`; HTML, metadata, JSON-LD không đổi (so snapshot trước / sau) | `venue-page.test.tsx` | Chưa chạy |

### K. `/booking/new`: giờ đang chọn bị mất (US-02, BR-07, AC-02.1..02.8, AC-04.2)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-K01 | AC-02.1, Q2 | Unit | `detectLostSelection`: A chọn Sân 1, D, `18:00`, 90 phút; lưới mới có `19:00–20:00` BOOKED (mất một phần) | `start: null`, **giữ `duration = 90`**, `lost { courtId, date, start, duration, reason: "BOOKED" }`; không tự hạ 60 phút | `detect-lost-selection.test.ts` | Chưa chạy |
| TC-K02 | AC-02.1 | Unit | Như TC-K01 nhưng toàn bộ 18:00–19:30 đã đặt; chỉ ô đầu đã đặt; chỉ ô cuối đã đặt | Cả ba: `lost` đúng, `start: null`, giữ sân, ngày, thời lượng, kiểu đặt | `detect-lost-selection.test.ts` | Chưa chạy |
| TC-K03 | AC-02.3 | Unit | B đặt `19:30–20:30` liền kề khoảng `18:00–19:30` của A | Không `lost`; lựa chọn và báo giá giữ nguyên | `detect-lost-selection.test.ts` | Chưa chạy |
| TC-K04 | BR-07 | Unit | Bảng lý do: ô `BOOKED`; ô `UNAVAILABLE` ("Nghỉ"); sân biến mất; ô `PAST`; nhiều ô cùng không Trống | Lý do theo ô không Trống **đầu tiên**: "vừa được đặt" / "không còn nhận đặt" / "không còn nhận đặt" / "Giờ này đã qua, vui lòng chọn giờ khác" | `detect-lost-selection.test.ts` | Chưa chạy |
| TC-K05 | Design 4.3 | Unit | Khách tự đổi giờ / sân / ngày (lựa chọn đổi cùng lúc lưới đổi) | Không sinh `lost`; vẫn `fitDuration` như cũ | `detect-lost-selection.test.ts` | Chưa chạy |
| TC-K06 | AC-01.5, design 4.3 | Unit | Lần nạp đầu từ link: (a) ô bắt đầu BOOKED, (b) giờ không hợp lệ khác (quá khứ, ngoài giờ mở) | (a) `lost` BOOKED để hiện thông báo; (b) chuẩn hoá như hiện nay, không thông báo | `detect-lost-selection.test.ts` | Chưa chạy |
| TC-K07 | AC-02.1 | Component | Sau TC-K01 trong `BookingForm` | `role="alert"` (một lần): "Khung giờ 18:00 – 19:30 vừa được đặt. Vui lòng chọn giờ khác"; nút xác nhận khoá; khối "Giờ trống gần nhất" có sẵn (≤ 3 gợi ý); sân, ngày, thời lượng, kiểu đặt giữ nguyên | `booking-form.test.tsx` | Chưa chạy |
| TC-K08 | AC-02.2 | Component | Không còn gợi ý nào | Chỉ thông báo kèm link "Xem lịch sân" (như 409 hiện nay) | `booking-form.test.tsx` | Chưa chạy |
| TC-K09 | AC-02.2 | Component | Chọn giờ khác hoặc bấm gợi ý | Thông báo biến mất; báo giá tải lại; **không** tự gửi đơn | `booking-form.test.tsx` | Chưa chạy |
| TC-K10 | AC-02.6 | Component | Khung A muốn được huỷ (ô thành "Trống"); gợi ý đang hiện thì vừa bị đặt | Ô chọn được, **không** tự chọn lại; gợi ý bị đặt bị gỡ khỏi danh sách | `booking-form.test.tsx` | Chưa chạy |
| TC-K11 | AC-02.4, BR-07 | Component | A bấm xác nhận (request treo); nhận cập nhật khung đó đã đặt | Không đổi lựa chọn, không thông báo; request trả 201 → màn thành công; trả 409 → xử lý trùng hiện có, đúng **một** thông báo | `booking-form.test.tsx` | Chưa chạy |
| TC-K12 | AC-02.5 | Component | Gửi gặp `NETWORK_ERROR`; nhận cập nhật khung đã đặt | Giữ lựa chọn và nút "Thử lại"; không `lost` | `booking-form.test.tsx` | Chưa chạy |
| TC-K13 | AC-02.5 | Component | Như TC-K12 với `INVALID_RESPONSE` và `SERVER_BUSY`, cả đặt một lần và đặt chuỗi | Cả ba mã × hai kiểu đều có "Thử lại" (việc mới); giữ lựa chọn | `booking-form.test.tsx` | Chưa chạy |
| TC-K14 | AC-02.5 | Component | "Thử lại" → `ALREADY_BOOKED`; "Thử lại" → `BOOKING_CONFLICT` | `ALREADY_BOOKED`: màn "Bạn đã đặt khung giờ này rồi"; `BOOKING_CONFLICT`: xử lý như TC-K07 (một alert, gợi ý) | `booking-form.test.tsx` | Chưa chạy |
| TC-K15 | AC-02.5 (Thử lại không tạo đơn trùng) | Int | Mô phỏng phản hồi mất: gửi `POST /api/bookings` cùng body 2 lần (lần 1 mất phản hồi, lần 2 là "Thử lại") | Lần 2 trả `ALREADY_BOOKED` (đơn của chính mình), DB đúng **1** đơn, đúng 1 khung `slots` | `slots.race.int.test.ts` | Chưa chạy |
| TC-K16 | AC-02.5 (chuỗi) | Component | Đặt chuỗi: xem trước báo buổi của chính mình trùng sau lỗi mạng; bấm "Thử lại" | Gửi lại **đúng body cũ** (`lastBody`), bỏ qua `conflictCount`; không tự đổi tham số | `recurring-form.test.tsx` | Chưa chạy |
| TC-K17 | AC-02.5, design 4.3 | Component | `hold`: đặt true trong cùng hàm xử lý gửi, trước `mutate`; false khi lỗi khác (400, 422), khách đổi lựa chọn, "Đặt thêm sân" | `deriveSelection` không bỏ `start` / không hạ thời lượng khi `hold`; đủ các nhánh nhả `hold` | `booking-form.test.tsx` | Chưa chạy |
| TC-K18 | AC-02.4 | Component | Cập nhật tới **ngay sau** lúc bấm xác nhận (trước khi `mutate` chạy xong) | Vẫn không đổi lựa chọn (không race giữa `hold` và cập nhật) | `booking-form.test.tsx` | Chưa chạy |
| TC-K19 | Design 4.3 | Component | 409 đến trước thông báo mất giờ; rồi lưới tải lại sau 409 | Một ô thông báo duy nhất; `conflict` ưu tiên và xoá `lost`; lưới tải lại thấy `start` null nên không sinh `lost` | `booking-form.test.tsx` | Chưa chạy |
| TC-K20 | AC-02.7 | Component | Đặt định kỳ: xem trước chuỗi 8 buổi; buổi đầu bị đặt | Như TC-K07 (bỏ chọn, alert, gợi ý) cho **Định kỳ** | `recurring-form.test.tsx` | Chưa chạy |
| TC-K21 | AC-02.7, design 4.3 | Component | Buổi +7 (trong 14 ngày) của chuỗi bị đặt rồi bị huỷ | Xem trước tải lại; buổi đó "Đã có người đặt" rồi "Trống"; nút xác nhận theo quy tắc trùng hiện có | `recurring-form.test.tsx` | Chưa chạy |
| TC-K22 | AC-02.7 (nhịp 20 giây, theo design) | Unit | 5 sự kiện trúng buổi +7 trong 20 giây; `ready` | Xem trước tải lại tối đa **1 lần / 20 giây** (≤ 45 / 15 phút); `ready` cũng tải lại xem trước | `use-recurring-preview-refresh.test.ts` | Chưa chạy |
| TC-K23 | AC-02.7, BR-04 | Component | Buổi **ngoài 14 ngày** bị đặt; sau đó xác nhận chuỗi | Không có cập nhật real-time nào; xác nhận bị trùng nhận 409 kèm ngày trùng, hiện như hiện nay | `recurring-form.test.tsx` | Chưa chạy |
| TC-K24 | AC-02.8 | Component | Đơn của A vừa đặt thành công ở tab này (nhận cập nhật khung đó) | Màn thành công giữ nguyên; không thông báo "vừa được đặt" (luồng đã đóng ở màn thành công) | `booking-form.test.tsx` | Chưa chạy |
| TC-K25 | AC-02.8 | E2E | A mở tab 2 cùng khung, đặt ở tab 1 | Tab 2 xử lý như TC-K07; câu thông báo **không** nói "người khác" | `realtime-slots.spec.ts` | Chưa chạy |
| TC-K26 | AC-04.2 | Component | Nhận `{"scope":"venue"}` khi A đã chọn giờ; ô thành "Nghỉ" | Bỏ chọn; thông báo "Khung giờ này không còn nhận đặt, vui lòng chọn giờ khác"; invalidate `["booking","quote"]`, xem trước, `bookingContextKey` | `booking-form.test.tsx` | Chưa chạy |
| TC-K27 | Design 4.3 | Component | Nhận `dates` | **Không** invalidate báo giá / quote | `booking-form.test.tsx` | Chưa chạy |
| TC-K28 | Design 4.3 | Component | Gợi ý đang hiện khi `isFetching` (làm mới ngầm) | Không ẩn / nháy; chỉ ẩn khi chưa có dữ liệu; `update()` xoá `lost` | `booking-form.test.tsx` | Chưa chạy |
| TC-K29 | BR-07 | Component | Áp cho mọi nguồn làm mới ngầm: SSE, nhịp 60 giây, quay lại tab | Cùng kết quả bỏ chọn + thông báo ở cả ba nguồn | `booking-form.test.tsx` | Chưa chạy |

### L. Trợ năng, hiển thị mobile, reduced motion (AC-01.6, AC-01.7, BR-09)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-L01 | AC-01.7 | Component | Ô Trống đang giữ focus (link) bị đặt | Thay bằng `span role="group" tabIndex={-1}` có `aria-label="18:00, vừa được đặt"`; `document.activeElement` là phần tử đó; focus chuyển bằng `preventScroll` | `slot-cell.test.tsx` | Chưa chạy |
| TC-L02 | AC-01.7 | Component | Ô "Đã đặt" đang giữ focus (span) thành Trống | Focus chuyển sang link; `aria-label` "18:00, vừa trống" | `slot-cell.test.tsx` | Chưa chạy |
| TC-L03 | AC-01.7, Q5 | Component | Làm mới ngầm khi không ô nào focus | Không có `aria-live` / `role="status"` / `role="alert"` mới trên trang công khai; không thông báo từng ô; không đọc "Đang tải lịch sân" | `availability-section.test.tsx` | Chưa chạy |
| TC-L04 | AC-01.7 | Component | Hết focus (blur) ở ô đã đổi | Quay về `span` thường, bỏ `tabIndex` / `role="group"` | `slot-cell.test.tsx` | Chưa chạy |
| TC-L05 | Design 4.4 | Component | `StartTimePicker` ở `/booking/new` khi ô đổi | Giữ thẻ `button`, focus không mất | `start-time-picker.test.tsx` | Chưa chạy |
| TC-L06 | Design 4.4 | Component | Vùng thông báo mất giờ | Vùng chứa `role="alert"` luôn có trong DOM; chỉ nội dung đổi; đọc một lần | `booking-form.test.tsx` | Chưa chạy |
| TC-L07 | AC-01.6 | Component | `prefers-reduced-motion: reduce` (mock `matchMedia`) | Không có lớp nhấn / hiệu ứng; ô đổi ngay; trạng thái vẫn có chữ | `slot-cell.test.tsx` | Chưa chạy |
| TC-L08 | AC-01.6 | Unit | CSS nền nhấn | Nằm trong `@media (prefers-reduced-motion: no-preference)`; không có `width`, `height`, `padding`, `margin`, `border-width` thay đổi (CLS = 0) | `slot-highlight.css.test.ts` | Chưa chạy |
| TC-L09 | BR-09 | E2E | Viewport 375×667: A ở `/booking/new` bị mất giờ | Thông báo không che ô giờ và thanh xác nhận dưới đáy; vùng bấm gợi ý ≥ 44 px; không cuộn ngang; không tự cuộn, trừ tới khối gợi ý | `realtime-slots.spec.ts` | Chưa chạy |
| TC-L10 | BR-09 | E2E | Viewport 375×667: `/venues/[slug]` cập nhật ô | Lưới dùng được; CLS = 0 do cập nhật (PerformanceObserver `layout-shift` không có entry); dòng "Lịch tự cập nhật" không tràn | `realtime-slots.spec.ts` | Chưa chạy |

### M. E2E hai trình duyệt (Playwright `web/e2e/realtime-slots.spec.ts`)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-M01 | AC-01.1, BR-05 | E2E | A (chưa đăng nhập) mở `/venues/san-pickleball-anh-duong`, chọn ngày D; B đăng nhập (K1) đặt Sân 1 `18:00–19:00` qua API | Trong **≤ 3 giây** kể từ lúc B nhận 201, ô `18:00`, `18:30` của A thành "Đã đặt"; không reload (`page.on("load")` đếm 1); vị trí cuộn, sân con, ngày giữ nguyên | `realtime-slots.spec.ts` | Chưa chạy |
| TC-M02 | AC-01.2 | E2E | B huỷ đơn M01 | Trong ≤ 3 giây (nếu có cập nhật trong 10 giây trước: ≤ ~13 giây) 2 ô "Trống", bấm được | `realtime-slots.spec.ts` | Chưa chạy |
| TC-M03 | AC-01.2, AC-04.1 | E2E | QL huỷ hộ đơn ở `/admin/bookings` | Lưới của A cập nhật ≤ 13 giây | `realtime-slots.spec.ts` | Chưa chạy |
| TC-M04 | AC-01.3 | E2E | B đặt chuỗi 8 tuần có buổi D | Ngày D cập nhật; chuyển A sang ngày +7 thấy buổi đó "Đã đặt"; ngày còn lại trong 14 ngày đúng | `realtime-slots.spec.ts` | Chưa chạy |
| TC-M05 | AC-01.3 | E2E | B đặt chuỗi bị 409 (trùng buổi 3) | Lưới A **không** tải lại (đếm request `/availability` = 0 sau thời điểm đó) | `realtime-slots.spec.ts` | Chưa chạy |
| TC-M06 | AC-01.4, BR-06 | E2E | A xem 12/12; B đặt ngày 13/12; B đặt ở Sao Mai; A đổi ngày và sân con | Không request lưới trong 2 trường hợp đầu; A sang 13/12 thấy dữ liệu mới; **không** mở stream mới khi đổi ngày / sân (đếm request `/availability/stream` = 1) | `realtime-slots.spec.ts` | Chưa chạy |
| TC-M07 | AC-02.1, AC-02.2 | E2E | A (đăng nhập K2) ở `/booking/new` chọn Sân 1, D, `18:00`, 90 phút; B đặt `19:00–20:00` | ≤ 3 giây: alert + gợi ý ≤ 3; A chọn gợi ý rồi xác nhận **thành công** | `realtime-slots.spec.ts` | Chưa chạy |
| TC-M08 | AC-04.2 | E2E | QL đổi giờ mở cửa / ngừng Sân 2 / xoá giá một khung khi A đang xem | Lưới A: ô "Nghỉ", Sân 2 biến mất; A đang chọn giờ ở `/booking/new` thì bỏ chọn kèm "không còn nhận đặt" | `realtime-slots.spec.ts` | Chưa chạy |
| TC-M09 | AC-04.2, AC-03.5 | E2E | QL ngừng cụm khi A đang xem | Khối lỗi lưới hiện có (404), không giữ lưới cũ; luồng thử lại mỗi 60 giây (đếm request sau `page.clock`) | `realtime-slots.spec.ts` | Chưa chạy |
| TC-M10 | AC-03.2 | E2E | `page.route` abort `**/availability/stream` | Dòng "Lịch tự làm mới mỗi phút"; không hộp lỗi / toast; đặt sân vẫn hoàn tất; sau ~60 giây (`page.clock.fastForward`) lưới tự làm mới một lần | `realtime-slots.spec.ts` | Chưa chạy |
| TC-M11 | AC-03.2 | E2E | `page.route` trả 503 rồi 429 rồi 404 cho stream, rồi cho qua | Về `poll`; mỗi 60 giây thử mở lại; khi nối được: "Lịch tự cập nhật", dừng nhịp 60 giây | `realtime-slots.spec.ts` | Chưa chạy |
| TC-M12 | AC-03.3 | E2E | Giả lập tab ẩn > 60 giây (`visibilityState` + `page.clock`) rồi hiện lại; trong lúc ẩn B đặt sân | Khi ẩn: kết nối đóng, không request; hiện lại: nối lại và làm mới ngầm ngay, ô mới trong ≤ 3 giây | `realtime-slots.spec.ts` | Chưa chạy |
| TC-M13 | AC-03.4, AC-03.1 | E2E | Chờ qua một vòng xoay (đặt xoay nhanh bằng cấu hình test) | Không thấy gì ngoài dữ liệu đúng; không skeleton; thay đổi xảy ra **trong lúc đứt** vẫn hiện sau khi nối lại (làm mới sau `ready`) | `realtime-slots.spec.ts` | Chưa chạy |
| TC-M14 | AC-03.4, BR-05 | E2E | 3 context cùng xem; API tắt rồi bật (hoặc `rotate` hàng loạt) | Các tab nối lại / tải lại **lệch nhau** (không cùng mili giây; khoảng 2–5 giây trải) | `realtime-slots.spec.ts` | Chưa chạy |
| TC-M15 | BR-10 | E2E | Cả kịch bản: `page.on("console")` | Không `console.error` ngoài lỗi mạng của trình duyệt khi mất kết nối chủ động | `realtime-slots.spec.ts` | Chưa chạy |
| TC-M16 | BR-10 | E2E | A chưa đăng nhập mở `/venues/[slug]`; ghi danh sách request script | Không tải chunk chat | `realtime-slots.spec.ts` | Chưa chạy |
| TC-M17 | BR-01 | E2E | A và B cùng bấm xác nhận Sân 1, D, `18:00` đồng thời (2 context) | Đúng 1 thành công; người kia nhận thông báo trùng (một alert) + gợi ý | `realtime-slots.spec.ts` | Chưa chạy |

### N. Thủ công, đo đạc, production (chờ nghiệm thu)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-N01 | AC-01.7, Q5 | Thủ công | NVDA (Windows) và VoiceOver (macOS / iOS): `/venues/[slug]`, Tab tới ô Trống, B đặt ô đó; rồi làm mới khi không focus | Đọc một lần "18:00, vừa được đặt", focus vẫn ở ô; không đọc "Đang tải lịch sân" hay từng ô khi không focus | Postman không cần; 2 thiết bị | Thủ công – chờ nghiệm thu |
| TC-N02 | AC-02.1, BR-09 | Thủ công | Cùng bộ đọc màn hình ở `/booking/new`: bị mất giờ | `role="alert"` đọc một lần; focus không nhảy mất | – | Thủ công – chờ nghiệm thu |
| TC-N03 | BR-10 | Thủ công | Lighthouse Mobile `/venues/[slug]` trung vị 5 lần, lúc luồng thành công (ghi `docs/lighthouse.md`); trang chủ | Performance, Accessibility, Best Practices, SEO đều ≥ 90 (lần gần nhất Performance 91, biên mỏng); không hồi quy so 2026-11-30 | – | Thủ công – chờ nghiệm thu |
| TC-N04 | BR-05, design 3 (BE-7) | Thủ công | Script tạm đo 100 và 500 `GET /availability` song song (có 500 luồng giả); ghi p95 vào `progress.md` | p95 ≤ 1 giây; nếu vượt, quyết định single-flight (TQ-5) | script tạm | Thủ công – chờ nghiệm thu |
| TC-N05 | BR-05, BR-06 | Thủ công | Production sau merge: đo thời gian từ `201` của B tới ô đổi ở A (qua Vercel), 10 lần | ≤ 3 giây (đã đo SSE ~0,8 giây); ghi số vào `progress.md` | – | Thủ công – chờ nghiệm thu |
| TC-N06 | BR-06, design 2.1 | Thủ công | Production: mở tab 5 phút | Phần mở đầu SSE tới trình duyệt ngay sau `: open` (không giữ tới lần ghi kế); xoay mỗi 90 ± 10 giây không lộ ra, không bị Vercel cắt ở 120 giây | – | Thủ công – chờ nghiệm thu |
| TC-N07 | BR-08, design 6 "Sau deploy" | Thủ công | Production: đóng tab / tải lại 10 lần trong 90 giây; quan sát phía máy chủ khi nào thấy ngắt (`size()` giảm) | Nếu máy chủ thấy ngắt > 90 giây thì chỉ xoay mới trả chỗ: ghi lại và quyết định nâng trần IP 20 hoặc `?tab=` (rủi ro luồng ma) | – | Thủ công – chờ nghiệm thu |
| TC-N08 | BR-03 | Thủ công | Chạy seed / cron mỗi giờ khi A đang xem; ghi thời điểm ô đúng | Không phát; ô đúng ở lần làm mới sau xoay (≤ ~105 giây) hoặc ≤ 60 giây ở `poll`; seed đổi id cụm: luồng cũ nối lại ≤ 100 giây tự đúng | – | Thủ công – chờ nghiệm thu |
| TC-N09 | AC-03.1 | Thủ công | DevTools Network "Offline" 20 giây rồi bật lại; rồi "Slow 3G" | Lưới cũ vẫn dùng được; nối lại backoff 2/4/8/16/30; sau nối lại làm mới ngầm; không toast | – | Thủ công – chờ nghiệm thu |
| TC-N10 | AC-03.3, design 4.1 | Thủ công | Safari iOS và Chrome Android: khoá màn hình, chuyển tab, back-forward (bfcache) | `pagehide` / `pageshow` không chặn bfcache; mở lại tab hiện đúng dữ liệu mới | Thiết bị thật | Thủ công – chờ nghiệm thu |
| TC-N11 | BR-08 | Thủ công | Hai trình duyệt (Chrome + Firefox) cùng IP mở 11 tab | Tab thứ 11 chuyển "Lịch tự làm mới mỗi phút", vẫn đặt sân được, chat vẫn hoạt động | – | Thủ công – chờ nghiệm thu |
| TC-N12 | BR-09 | Thủ công | Sáng / tối (nếu có), màn hình thật 375px: nền nhấn 2 giây | Đủ tương phản (axe / đo tay ≥ 3:1); không đổi bố cục | Thiết bị thật + axe | Thủ công – chờ nghiệm thu |
| TC-N13 | BE-8 | Thủ công | Postman: request `GET /api/venues/:slug/availability/stream` (mới) và sửa mô tả lưới; không cần đăng nhập (tài khoản demo không dùng) | Thấy `ready`, `: open`, sự kiện `slots` khi QL (`admin@demo.local`) đổi giá; mô tả khớp; OpenAPI (`npm run openapi`) có `text/event-stream` | `docs/api/` | Thủ công – chờ nghiệm thu |
| TC-N14 | design 8 | Thủ công | Sau merge, đối chiếu `docs/deploy.md`: 1 instance, seed / cron không phát | Tài liệu nêu rõ; không biến môi trường mới | – | Thủ công – chờ nghiệm thu |

## Phủ tiêu chí

| Nhóm | Mã AC / BR | TC chính |
| --- | --- | --- |
| US-01 | AC-01.1 | TC-A01, J01, J02, M01 |
| | AC-01.2 | TC-A03, A05, J05, M02, M03 |
| | AC-01.3 | TC-A02, A04, B02, M04, M05 |
| | AC-01.4 | TC-I12, I17, I18, M06 |
| | AC-01.5 | TC-J14, K06 |
| | AC-01.6 | TC-J12, J13, L07, L08, L10, N12 |
| | AC-01.7 | TC-L01..L05, N01 |
| US-02 | AC-02.1 | TC-K01, K02, K07, M07 |
| | AC-02.2 | TC-K08, K09, M07 |
| | AC-02.3 | TC-K03 |
| | AC-02.4 | TC-K11, K18 |
| | AC-02.5 | TC-K12..K17 |
| | AC-02.6 | TC-K10 |
| | AC-02.7 | TC-K20..K23, A02 |
| | AC-02.8 | TC-K24, K25 |
| US-03 | AC-03.1 | TC-I06, I07, M13, N09 |
| | AC-03.2 | TC-I08, I13..I16, J10, J11, M10, M11 |
| | AC-03.3 | TC-I09, I10, M12 |
| | AC-03.4 | TC-D08, E03, I07, M13, M14 |
| | AC-03.5 | TC-J06..J09, M09 |
| US-04 | AC-04.1 | TC-A05..A08, M03 |
| | AC-04.2 | TC-A09..A16, E23, K26, M08 |
| | AC-04.3 | TC-D06, G01, G04, G05, H01..H04 |
| | AC-04.4 | TC-E05, E06 |
| BR-01 | Chỉ hiển thị, chống trùng | TC-B01, B19, B20, B21, H11, M17 |
| BR-02 | Sau commit, không phát khi lỗi | TC-B01..B18, C05, A19 |
| BR-03 | Danh sách phát / không phát | TC-A01..A16, B08..B12, C01..C06 |
| BR-04 | Riêng tư, 14 ngày | TC-A17..A20, C07..C09, G01..G03, K23 |
| BR-05 | Gộp, jitter, trần request, bộ đếm | TC-I01..I05, F01..F10, M01 |
| BR-06 | Kết nối, xoay, đóng | TC-D07, D08, E02, E03, I19..I21, N06 |
| BR-07 | Giờ đang chọn bị mất | TC-K01..K29 |
| BR-08 | Trần 500 / 10, tách chat | TC-D01..D04, E09..E12, H01..H04, N07, N11 |
| BR-09 | Giao diện, a11y | TC-J03, J10, L01..L10, N01, N02, N12 |
| BR-10 | SEO, hiệu năng | TC-J15, J16, M15, M16, N03 |
| Chống quên phát | design 2.4 | TC-C01..C06 |
| Hồi quy | chat, chống trùng, rate limit | TC-F09, H05..H11 |
| Đo / production | BE-7, FE-8 | TC-N03..N08 |

## Câu hỏi cho BA (đã trả lời hết 2026-12-04)

1. **429 từ API lưới khi luồng đang mở.** BR-05 nói "gặp 429 thì chuyển sang nhịp 60 giây", nhưng design chỉ mô tả `poll` khi **luồng** bị từ chối; không nói rõ khi luồng vẫn `live` mà làm mới ngầm bị 429. *Cách hiểu đề xuất (test TC-I16 theo đây):* giữ lưới cũ, không báo lỗi, các lần làm mới tiếp theo (kể cả do sự kiện) không sớm hơn 60 giây kể từ lần 429; luồng vẫn giữ mở. → **Đã trả lời 2026-12-04:** theo QA (BR-05).
2. **Câu thông báo chính xác khi "không còn nhận đặt" / "Giờ này đã qua".** AC-04.2 ghi "Khung giờ này không còn nhận đặt, vui lòng chọn giờ khác", còn AC-02.1 dùng mẫu có giờ ("Khung giờ 18:00 – 19:30 vừa được đặt. Vui lòng chọn giờ khác"). *Cách hiểu đề xuất (TC-K04, TC-K26):* mọi lý do dùng cùng mẫu `Khung giờ {HH:mm – HH:mm} {lý do}. Vui lòng chọn giờ khác`, riêng "đã qua" theo câu ở BR-07; test chỉ khớp phần lý do và có `role="alert"`, không khớp cứng toàn câu cho "không còn nhận đặt". → **Đã trả lời 2026-12-04:** theo QA (AC-02.1, AC-04.2, BR-07).

## Bug

Chưa có (chưa chạy test).

## Kết quả lệnh

Chưa chạy.
