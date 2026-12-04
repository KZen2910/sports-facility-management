# Test case: Lưới giờ trống real-time (realtime-slots)

- **Slug:** `realtime-slots`
- **Yêu cầu:** [requirements.md](requirements.md) · **Thiết kế:** [design.md](design.md) (cùng duyệt 2026-12-04, Q1–Q6, TQ-1..TQ-5 theo đề xuất; [ADR-0017](../../adr/0017-real-time-sse-cung-ten-mien-va-hub-trong-tien-trinh.md))
- **Phạm vi:** API (`publishSlots`, 16 điểm phát, `PublicHub`, `GET /api/venues/:slug/availability/stream`, 2 bộ đếm rate limit mới, tách `lib/realtime/sse.ts`) và web (`sse-client`, `slots-stream`, `useSlotsRealtime`, làm mới ngầm, `GridFreshness`, mất giờ ở `/booking/new`). Không đổi schema, không Figma.
- **Lần chạy gần nhất:** 2026-12-04 (QA, chế độ chạy test, branch `feature/realtime-slots`): lint, typecheck, test API và web, build web pass; E2E `realtime-slots.spec.ts` 4/4 pass (cổng riêng, database `_e2e`). Chi tiết ở mục "Bug và kết quả lệnh".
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
| TC-A01 | BR-03 (điểm 1), AC-01.1 | Int | Nghe Ánh Dương. KA `POST /api/bookings` Sân 1 `18:00–19:00` D | 201; phát đúng một lần `{"scope":"dates","dates":["2026-12-12"]}`; không cụm khác nhận | `slots.publish.int.test.ts` | Pass |
| TC-A02 | BR-03 (điểm 2), AC-01.3 | Int | Nghe Ánh Dương. KA `POST /api/recurring-bookings` 8 tuần, buổi đầu D, thứ Sáu 18:00 | 201; phát đúng một lần `dates: ["2026-12-12","2026-12-19"]` (tăng dần, **chỉ** 2 buổi trong 14 ngày; 6 buổi sau không có) | `slots.publish.int.test.ts` | Pass |
| TC-A03 | BR-03 (điểm 3), AC-01.2 | Int | KA có đơn D 18:00 (thành `CONFIRMED`); nghe cụm; KA `POST /api/bookings/:id/cancel` (trước 24 giờ) | 200; phát đúng một lần `dates ["2026-12-12"]` | `slots.publish.int.test.ts` | Pass |
| TC-A04 | BR-03 (điểm 3) | Int | KA huỷ **một buổi** của chuỗi (buổi D) | 200; phát đúng một lần `dates ["2026-12-12"]`; buổi khác của chuỗi không đổi, không phát thêm | `slots.publish.int.test.ts` | Pass |
| TC-A05 | BR-03 (điểm 4), AC-01.2, AC-04.1 | Int | QL `POST /api/admin/bookings/:id/cancel` huỷ hộ đơn D | 200; phát đúng một lần `dates ["2026-12-12"]` | `slots.publish.int.test.ts` | Pass |
| TC-A06 | BR-03 (điểm 5) | Int | KA huỷ cả chuỗi (còn 6 buổi sắp tới, 2 buổi trong 14 ngày) | 200; phát đúng một lần với 2 ngày trong 14 ngày, tăng dần | `slots.publish.int.test.ts` | Pass |
| TC-A07 | BR-03 (điểm 6), AC-04.1 | Int | QL huỷ các buổi còn lại của chuỗi KA (`cancelRecurringAsAdmin`) | 200; phát đúng một lần, `dates` như TC-A06 | `slots.publish.int.test.ts` | Pass |
| TC-A08 | BR-03 (điểm 7), AC-04.1 | Int | QL `PATCH` ngừng KA kèm "Huỷ luôn các đơn sắp tới" (KA có 3 đơn ở Ánh Dương ngày D, 13/12 và 1 đơn ở Sao Mai) | 200; Ánh Dương nhận một khung `dates ["2026-12-12","2026-12-13"]`, Sao Mai nhận một khung `dates` riêng; mỗi cụm đúng một lần | `slots.publish.int.test.ts` | Pass |
| TC-A09 | BR-03 (điểm 8), AC-04.2 | Int | QL `saveDay` bảng giá Sân 1 | 200; Ánh Dương nhận đúng một lần `{"scope":"venue"}` | `slots.publish.int.test.ts` | Pass |
| TC-A10 | BR-03 (điểm 9), AC-04.2 | Int | QL `copyDays` bảng giá trong Sân 1 | 200; đúng một lần `{"scope":"venue"}` (không phát 7 lần theo số ngày chép) | `slots.publish.int.test.ts` | Pass |
| TC-A11 | BR-03 (điểm 10), AC-04.2 | Int | QL `copyToCourts` từ Sân 1 sang Sân 2 và sân ở Sao Mai | Ánh Dương nhận đúng một lần; Sao Mai nhận đúng một lần; không phát lặp theo số sân đích cùng cụm | `slots.publish.int.test.ts` | Pass |
| TC-A12 | BR-03 (điểm 11), AC-04.2 | Int | QL `updateVenue` đổi giờ mở cửa Ánh Dương | 200; đúng một lần `{"scope":"venue"}` | `slots.publish.int.test.ts` | Pass |
| TC-A13 | BR-03 (điểm 12), AC-04.2 | Int | QL `setVenueStatus` ngừng rồi mở lại Ánh Dương (nghe trước khi ngừng) | Mỗi lần đổi đúng một lần `{"scope":"venue"}`; ngừng xong luồng đang mở vẫn nhận khung này | `slots.publish.int.test.ts` | Pass |
| TC-A14 | BR-03 (điểm 13), AC-04.2 | Int | QL `createCourt` thêm Sân 3 vào Ánh Dương | 201; đúng một lần `{"scope":"venue"}` | `slots.publish.int.test.ts` | Pass |
| TC-A15 | BR-03 (điểm 14, 15), AC-04.2 | Int | QL `updateCourt` Sân 1; `setCourtStatus` ngừng rồi mở lại Sân 1 | Mỗi thao tác đúng một lần `{"scope":"venue"}` (qua `courts`); sân ngừng thì lưới API không còn Sân 1 | `slots.publish.int.test.ts` | Pass |
| TC-A16 | BR-03 (điểm 16), AC-04.2 | Int | QL `setSportStatus` ngừng Pickleball (có sân ở Ánh Dương và Sao Mai, cả sân đang ngừng) | Cả hai cụm nhận đúng một lần `{"scope":"venue"}`; cụm chỉ có môn khác không nhận | `slots.publish.int.test.ts` | Pass |
| TC-A17 | BR-04 | Int | Đơn có `start_at` 00:30 giờ VN ngày 12/12 (= 17:30 UTC ngày 11/12) và 06:00 VN (= 23:00 UTC hôm trước) | `dates` theo ngày **VN** (`"2026-12-12"`), không theo UTC | `slots.publish.int.test.ts` | Pass |
| TC-A18 | BR-04 (biên 14 ngày) | Int | Huỷ lần lượt đơn ngày 10/12 (hôm nay), 23/12 (+13), 24/12 (+14), 11/12 | 10/12 và 23/12 có trong `dates`; 24/12 **không phát gì** (dãy rỗng không phát) | `slots.publish.int.test.ts` | Pass |
| TC-A19 | BR-04, BR-02 | Int | QL huỷ chuỗi mà mọi buổi còn lại đều ngoài 14 ngày (+14 trở đi) | 200; không phát khung nào | `slots.publish.int.test.ts` | Pass |
| TC-A20 | BR-04 | Int | Huỷ hàng loạt (ngừng khách) có 3 đơn cùng ngày D ở 2 sân | `dates` không trùng (`["2026-12-12"]`), tăng dần; một khung duy nhất | `slots.publish.int.test.ts` | Pass |

### B. Không phát khi không có thay đổi, rollback, 409; lỗi phát không hỏng nghiệp vụ (BR-01, BR-02, BR-03, AC-01.3, ADR-0017)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-B01 | BR-02, BR-01 | Int | Có đơn Sân 1 D `18:00–19:00` (KB). Nghe cụm. KA đặt trùng | 409 `BOOKING_CONFLICT`; **không** khung `slots`; DB không có đơn mới | `slots.rollback.int.test.ts` | Pass |
| TC-B02 | AC-01.3, BR-02 | Int | Chuỗi 8 tuần mà buổi thứ 3 trùng đơn có sẵn; nghe cụm | 409 kèm danh sách ngày trùng (ADR-0010); không buổi nào được tạo; không khung `slots` | `slots.rollback.int.test.ts` | Pass |
| TC-B03 | BR-02 (rollback) | Int | Mô phỏng lỗi (ném lỗi sau `INSERT` trong `$transaction`, ví dụ spy trên hàm tính giá / tạo bước cuối) khi `createBooking` | Transaction rollback, API 500; không khung `slots`; không đơn trong DB | `slots.rollback.int.test.ts` | Pass |
| TC-B04 | BR-02, BR-03 | Int | Dữ liệu sai: body thiếu `courtId`, giờ quá khứ, sân ngừng, `venue` ngừng; nghe cụm | 400 / 404 / 422 theo API hiện có; không phát | `slots.rollback.int.test.ts` | Pass |
| TC-B05 | BR-02 | Int | KA gửi lại đặt sân với `ALREADY_BOOKED` (đơn của chính KA cùng khung) | `ALREADY_BOOKED`; không phát | `slots.rollback.int.test.ts` | Pass |
| TC-B06 | BR-02 | Int | Huỷ đơn đã `CANCELLED` lần 2; huỷ hộ lần 2; huỷ chuỗi đã huỷ hết (`count = 0`) | Phản hồi như hiện có; không phát | `slots.rollback.int.test.ts` | Pass |
| TC-B07 | BR-02 | Int | Huỷ đơn còn dưới 24 giờ (`CANCEL_TOO_LATE`); huỷ đơn của người khác (404 / 403) | Không đổi dữ liệu; không phát | `slots.rollback.int.test.ts` | Pass |
| TC-B08 | AC-04.1, BR-03 | Int | QL ngừng khách **không** kèm huỷ (KA có đơn sắp tới); ngừng khách kèm huỷ nhưng không có đơn sắp tới (`cancelledCount = 0`) | Cả hai không phát | `slots.rollback.int.test.ts` | Pass |
| TC-B09 | BR-03 | Int | Check-in đơn D; đổi ghi chú đơn; tạo / đổi công việc; đổi hồ sơ / mật khẩu người dùng | Không phát | `slots.rollback.int.test.ts` | Pass |
| TC-B10 | BR-03, AC-04.2 | Int | QL `createVenue`, `createSport`, `updateSport` (đổi tên môn) | Không phát (nghe một cụm có sẵn) | `slots.rollback.int.test.ts` | Pass |
| TC-B11 | BR-03, design 2.4 | Int | `cancelUpcomingOfCustomerAsAdmin` chạy trong transaction `setCustomerStatus` | Đúng **một** lần phát (từ điểm 7), không phát hai lần, không phát trước commit | `slots.rollback.int.test.ts` | Pass |
| TC-B12 | BR-02 (ngoại lệ) | Int | QL lưu bảng giá / sửa cụm với giá trị y hệt cũ | Có phát `{"scope":"venue"}` (vô hại, đúng ngoại lệ BR-02) | `slots.rollback.int.test.ts` | Pass |
| TC-B13 | BR-02 (sau commit) | Int | Trong test, đăng ký listener spy `broadcast`; khi `broadcast` chạy, đọc DB bằng kết nối **khác** | Dữ liệu mới đã thấy được (đã commit); `broadcast` không chạy trong lúc transaction còn mở | `slots.rollback.int.test.ts` | Pass |
| TC-B14 | BR-02 | Int | Có người nghe; mô phỏng lỗi đọc DB trong `publishSlots` (spy `prisma.$queryRaw` / `findMany` ném) lúc `POST /api/bookings` | Vẫn 201, đơn đã lưu; không ném lỗi; `logger.warn` chỉ ghi **tên lỗi**, không ghi IP, slug, nội dung | `slots.rollback.int.test.ts` | Pass |
| TC-B15 | BR-02 | Int | Có người nghe; sink của một người nghe ném khi `write`, một sink khác bình thường | Request 201; người nghe còn lại vẫn nhận; hub gỡ sink lỗi | `slots.rollback.int.test.ts` | Pass |
| TC-B16 | BR-02, ADR-0017 | Unit | `publishSlots` với `setImmediate` giả, DB đọc chậm 2 giây | Hàm trả đồng bộ ngay (không `await`, không trả promise), không ném; phản hồi API không phụ thuộc thời gian đọc | `slots.events.test.ts` | Pass |
| TC-B17 | BR-02, design 2.4 | Int | 0 người nghe (`publicHub.size() === 0`); đặt sân và huỷ đơn; đếm câu SQL (spy `$on("query")`) | `publishSlots` thêm **0** truy vấn | `slots.publish.int.test.ts` | Pass |
| TC-B18 | BR-06, design 2.4 | Int | 50 người nghe cùng cụm (sink giả); một lần đặt sân | `publishSlots` thêm đúng **1** truy vấn đọc; mỗi người nghe nhận cùng một khung (dựng một lần) | `slots.publish.int.test.ts` | Pass |
| TC-B19 | BR-01 | Int | `Promise.all` 2 `POST /api/bookings` cùng sân, cùng giờ; nghe cụm | Đúng 1 × 201, 1 × 409 `BOOKING_CONFLICT`; DB đúng 1 đơn; **đúng 1** khung `slots` | `slots.race.int.test.ts` | Pass |
| TC-B20 | BR-01 | Int | `Promise.all` 10 request đặt cùng sân, cùng giờ, có 20 người nghe | Đúng 1 × 201, 9 × 409; đúng 1 khung `slots` mỗi người nghe; không deadlock | `slots.race.int.test.ts` | Pass |
| TC-B21 | BR-01 | Int | Test "đặt trùng song song" gốc của `booking` và `recurring-booking` chạy khi hub công khai có người nghe | Vẫn pass không sửa; kết quả như khi không có người nghe | `slots.race.int.test.ts` | Pass |

### C. Test quét chống quên phát và hàm thuần phía API (design 2.4 "Chống quên phát")

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-C01 | Chống quên phát | Unit | Quét AST `api/src` (trừ `generated`, test): mọi lệnh `create*/update*/upsert/delete*` trên `booking`, `recurringBooking`, `court`, `venue`, `sport`, `priceRule` | Mỗi lệnh có mặt trong bảng khai báo `{ file, hàm, điểm phát hoặc lý do miễn }` | `slots.coverage.test.ts` | Pass |
| TC-C02 | Chống quên phát | Unit | Quét SQL thô `INSERT / UPDATE / DELETE` các bảng `bookings`, `recurring_bookings`, `courts`, `venues`, `sports`, `price_rules` (cả `$executeRaw`, `$queryRaw`) | Mỗi câu nằm trong bảng khai báo | `slots.coverage.test.ts` | Pass |
| TC-C03 | Chống quên phát (đối chứng) | Unit | Chạy bộ quét trên thư mục mẫu có thêm một `prisma.booking.update` chưa khai báo | Test quét báo **đỏ**, nêu file và hàm vi phạm | `slots.coverage.test.ts` | Pass |
| TC-C04 | Chống quên phát | Unit | Mọi mục khai báo "điểm phát" | Hàm tương ứng có gọi `publishSlots`; mục "miễn" có lý do không rỗng; không mục thừa (khai báo mà mã không còn) | `slots.coverage.test.ts` | Pass |
| TC-C05 | BR-02 | Unit | AST: mọi lời gọi `publishSlots` | Không nằm trong callback `prisma.$transaction(...)` và `withDeadlockRetry(...)` | `slots.coverage.test.ts` | Pass |
| TC-C06 | Design 2.4 | Unit | Đủ 16 điểm phát của bảng thiết kế có đúng 1 lời gọi ở hàm tương ứng | Số lời gọi và hàm khớp bảng (điểm 1–16) | `slots.coverage.test.ts` | Pass |
| TC-C07 | BR-04 | Unit | `datesInWindow`: biên `+13` (có), `+14` (không), hôm nay (có), hôm qua (không) | Đúng theo `[hôm nay, +13]` giờ VN | `slots.events.test.ts` | Pass |
| TC-C08 | BR-04 | Unit | `datesInWindow`: giờ `23:59` và `00:00` VN, `16:59` / `17:00` UTC; danh sách trùng, không theo thứ tự, rỗng | Tính theo giờ VN; kết quả không trùng, tăng dần; rỗng thì không phát | `slots.events.test.ts` | Pass |
| TC-C09 | BR-04 | Unit | Dựng khung `slots` từ kết quả bất kỳ | `JSON.parse(data)` chỉ có khoá `scope` (+ `dates`); không khoá khác (so với `ALLOWED_SLOTS_FRAMES`) | `slots.events.test.ts` | Pass |

### D. `PublicHub`: trần, tách khỏi chat (BR-06, BR-08, Q1, TQ-2)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-D01 | BR-08 | Unit | `add` 500 sink từ 50 IP (10 mỗi IP); `canAdmit` thứ 501 | `canAdmit` = false (trần tổng 500); sau `remove` một sink thì true | `public-hub.test.ts` | Pass |
| TC-D02 | BR-08 | Unit | 10 sink cùng IP; sink thứ 11 cùng IP; sink của IP khác | Thứ 11 bị từ chối; IP khác được; **không** đá luồng cũ | `public-hub.test.ts` | Pass |
| TC-D03 | BR-08 | Unit | `remove` gọi 2–3 lần cho cùng sink (đóng nhiều lần) | Trả chỗ đúng một lần; bộ đếm IP không âm; `size()` đúng | `public-hub.test.ts` | Pass |
| TC-D04 | BR-08 (biên IP) | Unit | `clientKey`: `x-client-ip` đúng khoá nội bộ, sai khoá, thiếu; IPv6 cùng /56 và khác /56 | Tin header chỉ khi đúng khoá; sai khoá dùng `req.ip`; IPv6 cùng /56 gom một khoá | `public-hub.test.ts` | Pass |
| TC-D05 | BR-04, design 2.2 | Unit | `add` hai sink cho hai cụm; `broadcast(topicA, frame)` | Chỉ sink cụm A nhận, đúng một lần, cùng một chuỗi khung (dựng một lần); `topicSize` đúng | `public-hub.test.ts` | Pass |
| TC-D06 | AC-04.3 | Unit | Đăng ký client chat vào `hub` và client công khai vào `publicHub`; `broadcast` / `hub.send` | `broadcast` không chạm client chat; `hub.send` không chạm client công khai; kiểu `PublicClient` không có `userId`, vai trò, phiên | `public-hub.test.ts` | Pass |
| TC-D07 | BR-06 | Unit | Heartbeat với `heartbeatMs = 50` | ≥ 3 comment `: ping` trong 300 ms; hằng số mặc định `20_000` | `public-hub.test.ts` | Pass |
| TC-D08 | BR-06, AC-03.4 | Unit | Xoay: `rotateDelayMs` với `Math.random` tiêm 0, 0.5, 0.999 | Nằm trong `[80, 100]` giây (90 ± 10); sau xoay có `rotate` rồi đóng | `public-hub.test.ts` | Pass |
| TC-D09 | BR-08 | Unit | Sink chậm: `write` trả `false`, buffer vượt 64 KB; sink khác bình thường | Sink chậm bị ngắt và gỡ; sink khác không ảnh hưởng | `public-hub.test.ts` | Pass |
| TC-D10 | BR-06, SIGTERM | Unit | `shutdown()` với 3 sink | Cả 3 nhận `rotate` rồi đóng; timer bị xoá; `canAdmit` = false sau shutdown (cho 503) | `public-hub.test.ts` | Pass |
| TC-D11 | BR-06 | Unit | Đóng sink: spy `clearInterval` / `clearTimeout`; ghi sau khi đóng | Heartbeat và timer xoay bị xoá; không `write` sau khi đóng | `public-hub.test.ts` | Pass |
| TC-D12 | BR-08 | Unit | `configure({ max: 3, perIp: 2 })` cho test | Trần theo cấu hình; chat (`hub`) không bị đổi theo | `public-hub.test.ts` | Pass |
| TC-D13 | Bugfix 2026-12-04 | Unit | 11 lần `add` cùng (ipKey, tab), không `remove` sink nào | `canAdmit` luôn true; `size` = 1; 10 sink cũ bị đóng (`end`), sink cuối còn mở | `public-hub.test.ts` | Pass |
| TC-D14 | Bugfix 2026-12-04 | Unit | IP đủ 10 luồng (10 tab khác nhau); `add` thêm luồng cùng tab với một luồng cũ | `canAdmit(ip, tabĐangCó)` = true, `canAdmit(ip, tabLạ)` và `canAdmit(ip)` = false; sau `add` vẫn `size` = 10, đúng 1 sink cũ bị đóng (đá luồng cũ trả chỗ đúng) | `public-hub.test.ts` | Pass |
| TC-D15 | Bugfix 2026-12-04 | Unit | Cùng `tab`, hai `ipKey` khác nhau | Không đá nhau (khoá gồm IP); `size` = 2 | `public-hub.test.ts` | Pass |
| TC-D16 | Bugfix 2026-12-04 | Unit | Không có `tab` (hành vi cũ); hai `tab` khác nhau cùng IP | Không luồng nào bị đóng, mỗi luồng tính một chỗ | `public-hub.test.ts` | Pass |
| TC-D17 | Bugfix 2026-12-04 | Unit | Luồng cũ bị đá: nội dung, rồi `remove` luồng cũ (socket đóng muộn) và `remove` luồng đã bị đá lần nữa | Luồng cũ đóng im lặng (không `rotate`); `remove` muộn không gỡ nhầm khoá / chỗ của luồng mới | `public-hub.test.ts` | Pass |

### E. Luồng SSE công khai `GET /api/venues/:slug/availability/stream` (US-03, US-04, BR-04..BR-08)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-E01 | BR-06, design 2.1 | SSE | `GET .../san-pickleball-anh-duong/availability/stream` không cookie | 200; `text/event-stream; charset=utf-8`; `Cache-Control: no-store, no-transform`; `X-Accel-Buffering: no`; không `Content-Encoding` dù gửi `Accept-Encoding: gzip` | `slots.stream.int.test.ts` | Pass |
| TC-E02 | Design 2.1 | SSE | Đọc đầu luồng, đo thời gian | Thứ tự `retry: 2000` → `event: ready` `data: {}` → comment `: open` sau **250 ms** (± dung sai 150–600 ms); không `id:`, không `Last-Event-ID` được dùng | `slots.stream.int.test.ts` | Pass |
| TC-E03 | Design 2.1, AC-03.4 | SSE | `heartbeatMs = 50`, `rotateMs = 200`; chờ | Có `: ping`; có `event: rotate` `data: {}` rồi máy chủ đóng | `slots.stream.int.test.ts` | Pass |
| TC-E04 | AC-03.4 (hằng số) | Unit | Hằng số mặc định | `HEARTBEAT_MS = 20_000`; xoay 90 ± 10 giây (< 120 giây của rewrite Vercel) | `public-hub.test.ts` | Pass |
| TC-E05 | AC-04.4, design 2.1 | SSE | Slug sai: `a b`, `A_B`, 300 ký tự, `%00` | 400 `BAD_REQUEST` JSON, `no-store`; không mở luồng; hub không thêm client | `slots.stream.int.test.ts` | Pass |
| TC-E06 | AC-04.4 | SSE | Slug không tồn tại; slug của Cụm-ngừng | 404 `VENUE_NOT_FOUND`, **cùng body** với `GET /availability` của cụm đó; không mở luồng | `slots.stream.int.test.ts` | Pass |
| TC-E07 | Design 2.1 (theo design) | SSE | `HEAD .../availability/stream` | 405; không mở luồng; hub không thêm client | `slots.stream.int.test.ts` | Pass |
| TC-E08 | BR-05, design 2.3 | SSE | Mở luồng nhiều lần vượt `slotsStreamLimiter` (router test hạn mức nhỏ, ví dụ 3 / cửa sổ) | Lần vượt 429 `TOO_MANY_REQUESTS` JSON, không mở luồng | `slots.stream.int.test.ts` | Pass |
| TC-E09 | BR-08 | SSE | `configure` trần tổng 3; mở 3 luồng (IP khác nhau), mở luồng thứ 4 | 503 `SERVER_BUSY` JSON; đóng 1 luồng thì mở lại được | `slots.stream.int.test.ts` | Pass |
| TC-E10 | BR-08, Q1 | SSE | Trần IP = 10: mở 10 luồng cùng IP, luồng 11; rồi mở bằng IP khác (`x-client-ip` + khoá nội bộ) | Luồng 11: 503; IP khác được 200 | `slots.stream.int.test.ts` | Pass (qua `canAdmit` + `clientKey`) |
| TC-E11 | BR-08, design 2.1 | SSE | `publicHub.shutdown()` đã gọi (đang tắt); mở luồng | 503 `SERVER_BUSY` | `slots.stream.int.test.ts` | Pass |
| TC-E12 | Design 2.1 (race) | SSE | `Promise.all` 30 request mở luồng với trần tổng 5 | Đúng 5 luồng được mở, 25 × 503; `size()` = 5 (không vượt trần dù song song) | `slots.stream.int.test.ts` | Pass |
| TC-E13 | Design 2.1 | SSE | Hub đã đầy; spy đếm truy vấn DB khi mở luồng bị từ chối | 503 với **0** truy vấn (`canAdmit` trước DB); luồng được nhận chỉ tốn **1** truy vấn `SELECT id FROM venues` | `slots.stream.int.test.ts` | Pass |
| TC-E14 | Design 2.1 (race) | SSE | Client ngắt (`abort`) trong lúc đang chờ câu tra cụm (làm chậm câu tra bằng spy) | Không `add` vào hub (`res.destroyed`); `size()` về 0; không rò luồng, không lỗi `ERR_STREAM_WRITE_AFTER_END` | `slots.stream.int.test.ts` | Pass |
| TC-E15 | Design 2.1 | SSE | Mở luồng, ngắt (`abort`) | `size()` và `topicSize` về 0; timer heartbeat và xoay bị xoá; bộ đếm IP trả lại | `slots.stream.int.test.ts` | Pass |
| TC-E16 | Design 2.1 | SSE | Mở luồng theo slug; QL đổi slug của cụm; phát `venue` | Luồng vẫn nhận (kênh khoá theo **id cụm**, không theo slug) | `slots.stream.int.test.ts` | Pass |
| TC-E17 | BR-06 (không gửi bù) | SSE | Header `Last-Event-ID: 5`, query `?x=1`, `?date=2026-12-12` | Bỏ qua; vẫn 200; chỉ `ready`, không gửi bù sự kiện cũ | `slots.stream.int.test.ts` | Pass |
| TC-E18 | Design 2.1 (không đọc cookie) | SSE | Gửi cookie JWT hợp lệ / sai / hết hạn / `token_version` cũ | Luôn 200 như không cookie; không truy vấn bảng `users`; hub không lưu `userId` | `slots.stream.int.test.ts` | Pass |
| TC-E19 | BR-04 | SSE | Nghe Ánh Dương; thực hiện lần lượt 5 thao tác (đặt, huỷ, đặt chuỗi, đổi giá, ngừng sân) | Mỗi khung `data` so **nguyên chuỗi** với `{"scope":"dates","dates":[…]}` hoặc `{"scope":"venue"}`; không `id:`; không khoá nào khác | `slots.stream.int.test.ts` | Pass |
| TC-E20 | BR-02, BR-03 | SSE | Nghe Ánh Dương; đặt sân ở Sao Mai | Luồng Ánh Dương **không** nhận khung nào | `slots.stream.int.test.ts` | Pass |
| TC-E21 | BR-06, SIGTERM | SSE | Mô phỏng tắt (gọi trình tự shutdown của `server.ts`) khi 3 luồng công khai + 2 luồng chat đang mở | Cả hai hub gửi `rotate` **trước** `server.close()`; `server.close` xong < 2 giây | `slots.stream.int.test.ts` | Pass |
| TC-E22 | Design 2.1 | SSE | Slug viết hoa / có `/` cuối: `.../Anh-Duong/availability/stream/` | Theo quy tắc slug hiện có của API lưới (nhất quán với `GET /availability`); không 500 | `slots.stream.int.test.ts` | Pass |
| TC-E23 | AC-04.2 (API lưới) | Int | Sau mỗi thao tác cấu hình (TC-A09, TC-A13, TC-A15): `GET /availability?date=12/…` | Ô hết giá → `UNAVAILABLE` ("Nghỉ"); sân ngừng biến khỏi lưới; cụm ngừng → 404 `VENUE_NOT_FOUND`; header vẫn `no-store`; request / response lưới không đổi so với trước | `slots.grid.int.test.ts` | Pass |
| TC-E24 | Bugfix 2026-12-04 | SSE | Mở 11 lần `?tab=<uuid v4>` cùng IP, không đóng socket nào | Cả 11 lần 200; `publicHub.size()` = 1 và `topicSize` = 1; luồng đầu bị server đóng không có `rotate`; luồng cuối có `ready` | `slots.stream.int.test.ts` | Pass |
| TC-E25 | Bugfix 2026-12-04 | SSE | IP đã giữ 10 luồng (1 luồng có `tab`); mở lại cùng `tab`; rồi mở `tab` lạ và không `tab` | Mở lại cùng tab: 200, `size` vẫn 10, luồng cũ bị đóng; tab lạ và không tab: 503 `SERVER_BUSY` | `slots.stream.int.test.ts` | Pass |
| TC-E26 | Bugfix 2026-12-04 | SSE | Cùng `tab`, hai IP khác nhau (khoá nội bộ + `x-client-ip`) | Cả hai 200, `size` = 2, không ai bị đá | `slots.stream.int.test.ts` | Pass |
| TC-E27 | Bugfix 2026-12-04 | SSE | Không có `tab`: 10 luồng, luồng 11 | Hành vi cũ: 10 × 200, luồng 11 là 503; không luồng nào nhận `rotate` | `slots.stream.int.test.ts` | Pass |
| TC-E28 | Bugfix 2026-12-04 | SSE | `tab` chữ hoa, không phải v4, `abc`, rỗng, lặp hai lần | Bỏ qua như không có `tab`: 200 (không 400), mỗi luồng tính một chỗ, không đá nhau | `slots.stream.int.test.ts` | Pass |
| TC-E29 | Bugfix 2026-12-04 | SSE | `maxPerIp` = 1; mở `tab` A, mở lại `tab` A; socket cũ đóng muộn; rồi đóng luồng mới | Luồng mới 200; socket cũ đóng muộn không làm mất chỗ luồng mới; đóng luồng mới trả hết chỗ, mở lại được | `slots.stream.int.test.ts` | Pass |

### F. Rate limit: bộ đếm riêng, không chặn đặt sân (BR-05, TQ-1)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-F01 | BR-05, design 2.3 | Int | 400 `GET /api/venues/x/availability?date=…` từ cùng IP trong 15 phút (hạn mức test nới tương ứng 1500 trong cấu hình thật) | Dùng `slotsGridLimiter`, **không** tính vào mức chung 300; 200 hết | `slots.ratelimit.int.test.ts` | Pass (lưới giả 400 lượt, xem ghi chú BE) |
| TC-F02 | BR-05 | Int | Cạn `slotsGridLimiter` (router test hạn mức nhỏ); sau đó `POST /api/bookings` và `GET /api/bookings` cùng IP | Lưới 429 `TOO_MANY_REQUESTS`; **đặt sân vẫn không bị 429**, đặt thành công | `slots.ratelimit.int.test.ts` | Pass |
| TC-F03 | BR-05, BR-08 | Int | Cạn `slotsStreamLimiter` (60 / phút) cùng IP; sau đó `POST /api/bookings`, `GET /api/chat/unread`, `GET /availability` | Stream 429; đặt sân, chat, lưới không bị ảnh hưởng | `slots.ratelimit.int.test.ts` | Pass |
| TC-F04 | Design 2.3 | Unit | Hàm chọn limiter với: `GET /api/venues/a/availability`, `/api/venues/a/availability/` (chấp nhận `/`), `/API/Venues/a/Availability` (không phân biệt hoa thường), `…/availability/stream` | Khớp đúng bộ đếm lưới / luồng tương ứng | `slots.ratelimit.test.ts` | Pass |
| TC-F05 | Design 2.3 | Unit | `POST /api/venues/a/availability`; `GET /api/venues/a/availability/extra`; `GET /api/venues/a/availability/stream/x`; `GET /api/venues`; `GET /api/venues/a` | Không khớp: giữ mức chung 300 | `slots.ratelimit.test.ts` | Pass |
| TC-F06 | BR-05 | Int | IP A cạn bộ đếm lưới; IP B gọi lưới | IP B không bị ảnh hưởng (đếm theo IP) | `slots.ratelimit.int.test.ts` | Pass |
| TC-F07 | Design 2.3 | Int | `NODE_ENV=test`: gọi liên tục 2000 lần lưới / 100 lần stream (trừ router test hạn mức nhỏ) | Không 429 do nới như các limiter khác | `slots.ratelimit.int.test.ts` | Pass (kiểm hằng số nới) |
| TC-F08 | BR-05 | Int | Hết cửa sổ (`advanceTimers` hoặc cửa sổ nhỏ) | Gọi lại được 200 | `slots.ratelimit.int.test.ts` | Pass (limiter cửa sổ 400 ms) |
| TC-F09 | Hồi quy rate limit | Int | Test rate limit hiện có: nhân viên có phiên (`withSessionIpLimit`, trần 3000), chung 300 cho request không phiên, đăng nhập 5 / 15 phút | Pass **không sửa**; `withSlotsIpLimit` bọc ngoài không đổi hành vi các nhánh cũ | `chat.ratelimit.int.test.ts`, `ratelimit.int.test.ts` | Pass |
| TC-F10 | BR-05 (số liệu) | Unit | Hằng số cấu hình thật | `slotsGridLimiter` = 1500 / 15 phút; `slotsStreamLimiter` = 60 / 1 phút | `slots.ratelimit.test.ts` | Pass |

### G. Riêng tư và cô lập kênh (BR-04, AC-04.3)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-G01 | BR-04, AC-04.3 | SSE | Nghe cụm; đặt đơn của KA (có tên, SĐT, ghi chú nhạy cảm, mã đơn); lấy toàn bộ byte luồng | Toàn bộ dữ liệu luồng không chứa tên, email, SĐT, ghi chú, mã đơn / chuỗi, giá, lý do huỷ, `courtId`, giờ; chỉ `scope` + ngày | `slots.stream.int.test.ts` | Pass |
| TC-G02 | BR-04 | SSE | So sánh khung phát của: đặt một lần, huỷ cùng đơn, đặt chuỗi (buổi đầu cùng ngày), QL huỷ hộ | Cùng **dạng** `{"scope":"dates","dates":[…]}`; không phân biệt đặt / huỷ, một lần / định kỳ | `slots.stream.int.test.ts` | Pass |
| TC-G03 | BR-04 | SSE | Chuỗi 8 tuần: nghe cụm; đọc mọi khung | `dates` không chứa ngày ngoài `[hôm nay, +13]`; không lộ ngày buổi thứ 3 trở đi | `slots.stream.int.test.ts` | Pass |
| TC-G04 | AC-04.3 | SSE | KA có cuộc chat đang mở; nghe luồng công khai; NV nhắn trong cuộc chat | Luồng công khai không nhận `message`, `typing`, `read`, `conversation` | `slots.stream.int.test.ts` | Pass |
| TC-G05 | AC-04.3 | SSE | KA nghe `GET /api/chat/stream`; đặt / huỷ sân, đổi giá | Luồng chat không nhận khung `slots` nào | `slots.stream.int.test.ts` | Pass |
| TC-G06 | BR-04 | Int | Spy `logger` và log truy cập khi mở / đóng luồng, phát | Không log IP kèm slug / id cụm người xem; chỉ log truy cập hiện có | `slots.stream.int.test.ts` | Pass |
| TC-G07 | Design 2.5 (XSS) | Component | Web nhận `data` lạ: `{"scope":"x"}`, `{"scope":"dates","dates":["<img onerror>"]}`, JSON hỏng, `dates` toàn số | Không hiển thị nội dung nhận được; coi như `venue` đổi (tải lại, qua bộ gộp); không lỗi console | `slots-stream.test.ts` | Pass |

### H. Tách khỏi chat và hồi quy (BR-08, AC-04.3, design 2.2, FE-1)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-H01 | BR-08, Q1 | SSE | `publicHub` cấu hình trần 3, đầy 3 luồng công khai; NV-A mở `GET /api/chat/stream` | Chat mở được (200, `ready`); công khai luồng thứ 4: 503 | `slots.isolation.int.test.ts` | Pass |
| TC-H02 | BR-08 | SSE | Chat đầy (`CHAT_MAX_STREAMS` = 3); mở luồng công khai | Luồng công khai vẫn mở (200); chat thứ 4: 503 | `slots.isolation.int.test.ts` | Pass |
| TC-H03 | BR-08 | SSE | Trần IP: cùng IP mở 10 luồng công khai rồi 1 luồng chat; cùng IP mở 20 luồng chat rồi 1 luồng công khai | Chat vẫn mở (đếm riêng); luồng công khai vẫn mở khi chat đã 20 / IP; mỗi bên đúng trần của mình (10 và 20) | `slots.isolation.int.test.ts` | Pass |
| TC-H04 | BR-08 | SSE | Đóng 100% luồng công khai (shutdown `publicHub` riêng) | Luồng chat không bị đóng; ngược lại `hub.closeAll()` không đóng luồng công khai (cho tới shutdown tiến trình) | `slots.isolation.int.test.ts` | Pass |
| TC-H05 | FE-1, BE-1 | Unit | `hub.test.ts` sau khi tách `lib/realtime/sse.ts` | Pass, `git diff` của file test = rỗng; `hub.ts` vẫn re-export các hàm cũ | `hub.test.ts` | Pass |
| TC-H06 | BE-1 | SSE | `chat.stream.int.test.ts` (TC-147..168 của live-chat) sau tách | Toàn bộ pass, file không sửa | `chat.stream.int.test.ts` | Pass |
| TC-H07 | Hồi quy chat | Int | Toàn bộ test chat (`chat.*.int.test.ts`, `people.int.test.ts`, `seed.chat.int.test.ts`) | Pass không sửa | `api/src/modules/chat/*` | Pass |
| TC-H08 | FE-1 | Component | `web/src/lib/realtime/event-stream.test.ts` sau khi viết lại trên `sse-client` | Pass không sửa (Last-Event-ID, probe `/unread`, `expired`, resync); chat truyền `jitterMs = 0` | `event-stream.test.ts` | Pass |
| TC-H09 | FE-1 | Unit | Quét import: `sse-client.ts` | Không import từ `features/live-chat` hay `event-stream.ts` | `sse-client.test.ts` | Pass (kiểm tay: `sse-client.ts` không có import nào; chưa có test quét) |
| TC-H10 | Hồi quy chat | E2E | `web/e2e/live-chat.spec.ts` | Pass không sửa | `live-chat.spec.ts` | Chưa chạy (`live-chat.spec.ts` ngoài phạm vi lượt này) |
| TC-H11 | Hồi quy, BR-01 | Int | Test đặt trùng song song, `Promise.all` của `booking` / `recurring-booking` | Pass không sửa (cũng ở TC-B21) | `booking.int.test.ts` | Pass |

### I. Web: `sse-client`, `slots-stream`, bộ gộp, fallback (BR-05, BR-06, AC-01.4, AC-03.1..03.4)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-I01 | BR-05 | Unit | `createRefetchGate` (timer giả): sự kiện đầu tại t = 0 | Chạy sau 0–1 giây (jitter tiêm 0 / 0.5 / 0.999 → 0 / 500 / 999 ms), **không** quá 1 giây | `refetch-gate.test.ts` | Pass |
| TC-I02 | BR-05 | Unit | 5 sự kiện trong 10 giây sau lần chạy đầu | Gộp thành **một** lần ở cuối cửa sổ (~10–11 giây), không bỏ lần cuối; tổng ≤ 1 lần / 10 giây | `refetch-gate.test.ts` | Pass |
| TC-I03 | BR-05 (trần 110) | Unit | Mô phỏng 15 phút, mỗi giây một sự kiện + 10 lần xoay | ≤ 90 lần tải do cập nhật + 10 sau xoay + 10 mở luồng = ≤ 110 request | `refetch-gate.test.ts` | Pass |
| TC-I04 | BR-05, design 4.2 | Unit | Làm mới do `ready` / `focus` ngay trước một sự kiện `slots` | `ready` / `focus` **không** tính vào cửa sổ gộp: sự kiện `slots` ngay sau vẫn chạy sau 0–1 giây | `refetch-gate.test.ts` | Pass |
| TC-I05 | Design 4.2 | Unit | Đổi ngày giữa lúc gộp | Gate đặt lại; không tải lại cho ngày cũ | `refetch-gate.test.ts` | Pass |
| TC-I06 | AC-03.1 | Unit | `sse-client`: lỗi mạng liên tiếp (`onerror` giả) 6 lần | Chờ lần lượt 2, 4, 8, 16, 30, 30 giây; không để trình duyệt tự nối | `sse-client.test.ts` | Pass |
| TC-I07 | AC-03.4, design 4.1 | Unit | `slots-stream`: nhận `rotate` rồi đóng | Nối lại sau 2 giây + ngẫu nhiên 0–3 giây (tiêm random 0 / 0.999 → 2000 / 4997 ms) | `slots-stream.test.ts` | Pass |
| TC-I08 | AC-03.2 | Unit | EventSource bị từ chối (`readyState` CLOSED khi 503 / 429 / 404 / 400) | Thử mở lại mỗi **60 giây** (không 30) | `slots-stream.test.ts` | Pass |
| TC-I09 | AC-03.3 | Unit | Tab ẩn: ở giây 59 và 61 (`visibilitychange`) | Giây 59 chưa đóng; giây 61 đóng kết nối, **không gọi gì**; không làm mới 60 giây khi ẩn (`refetchIntervalInBackground: false`) | `sse-client.test.ts` | Pass |
| TC-I10 | AC-03.3 | Unit | Tab hiện lại sau khi đã đóng | Nối lại và làm mới ngầm ngay một lần; tab ẩn < 60 giây rồi hiện lại: không đóng, không nối lại thừa | `sse-client.test.ts` | Pass |
| TC-I11 | Design 4.1 | Unit | `pagehide` rồi `pageshow` (`persisted: true`) | `pagehide` đóng luồng; `pageshow` mở lại + làm mới ngầm; `persisted: false` không mở thừa | `sse-client.test.ts` | Pass |
| TC-I12 | BR-06, AC-01.4 | Unit | Hai nơi đăng ký cùng slug (trang đặt sân + khối lưới); rồi đổi ngày, đổi sân con | Chỉ **1** `EventSource`; đổi ngày / sân không mở kết nối mới; huỷ đăng ký cuối thì đóng | `slots-stream.test.ts` | Pass |
| TC-I13 | AC-03.2 | Unit | `useSlotsRealtime`: không `ready` sau 10 giây | `mode` từ `pending` sang `poll`; `refetchInterval` = 60 giây | `use-slots-realtime.test.ts` | Pass |
| TC-I14 | AC-03.2 | Unit | `ready` đến khi đang `poll` | `mode = live`; tắt interval 60 giây; làm mới ngầm một lần | `use-slots-realtime.test.ts` | Pass |
| TC-I15 | AC-03.2 | Unit | Không có `EventSource` (`undefined`) | Vào `poll` ngay, không lỗi, không ném | `use-slots-realtime.test.ts` | Pass |
| TC-I16 | AC-03.2 | Unit | Lưới trả 429 khi làm mới ngầm | Giữ lưới cũ; chuyển nhịp 60 giây (xem Câu hỏi 1) | `use-slots-realtime.test.ts` | Pass |
| TC-I17 | AC-01.4 | Unit | Đang xem 12/12; nhận `dates ["2026-12-13"]`; rồi nhận `dates ["2026-12-12","2026-12-13"]`; rồi `{"scope":"venue"}` | Lần 1: không tải lại; lần 2 và 3: tải đúng ngày 12/12 một lần | `use-slots-realtime.test.ts` | Pass |
| TC-I18 | AC-01.4 | Unit | Chuyển sang 13/12 sau khi có cập nhật ngày đó | Ngày 13/12 tự tải (`staleTime 0`), dữ liệu mới; không cần sự kiện | `use-slots-realtime.test.ts` | Pass |
| TC-I19 | BR-06, design 4.2 | Unit | Điều kiện mở luồng ở `/venues/[slug]`: (a) lưới chưa tải xong, (b) chưa vào khung nhìn, (c) trang chưa rảnh, (d) đủ cả ba | Chỉ (d) mới mở; `requestIdleCallback` timeout 3 giây, thiếu API thì dự phòng `setTimeout` 1,5 giây | `use-slots-realtime.test.ts` | Pass |
| TC-I20 | Design 4.2 | Unit | Ở `/booking/new` | Bỏ điều kiện khung nhìn: mở khi lưới tải xong + rảnh | `use-slots-realtime.test.ts` | Pass |
| TC-I21 | BR-06 | Unit | Vào màn thành công đặt sân; rời trang (unmount) | Luồng đóng; không còn timer | `slots-stream.test.ts` | Pass |
| TC-I22 | Design 4.2 | Unit | Dữ liệu mới nhận được bằng `refetchQueries({ type: "active", cancelRefetch })` | Request đang bay bị huỷ khi có sự kiện mới; chỉ query `active` | `use-slots-realtime.test.ts` | Pass |

### J. Web: làm mới ngầm, trạng thái, hiển thị (US-01, AC-03.5, BR-09)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-J01 | BR-09, AC-01.1 | Component | Lưới đã hiện; nhận `slots` đúng ngày; request lưới trả dữ liệu mới | Ô `18:00`, `18:30` Sân 1 thành "Đã đặt"; **không** skeleton; không chữ "Đang tải lịch sân"; lưới không mờ (không `aria-busy`, không `opacity`) | `availability-section.test.tsx` | Pass |
| TC-J02 | AC-01.1 | Component | Như TC-J01; `window.scrollY` và sân con, ngày đang chọn trước / sau | Không đổi; không gọi `scrollTo` / `scrollIntoView` | `availability-section.test.tsx` | Pass |
| TC-J03 | BR-09 | Component | Làm mới ngầm đang bay | Tiêu đề "Lịch sân" không hiện vòng quay (`Heading busy` chỉ khi `isFetching && isPlaceholderData`) | `availability-section.test.tsx` | Pass |
| TC-J04 | Design 4.2 | Component | Khách **đổi ngày** (dữ liệu ngày mới chưa có) | Vẫn skeleton / "Đang tải" như hiện nay (không dùng nhánh làm mới ngầm) | `availability-section.test.tsx` | Pass |
| TC-J05 | AC-01.2 | Component | 2 ô "Đã đặt" → "Trống" khi đơn bị huỷ; ô chưa qua, có giá | 2 ô thành link bấm được tới `/booking/new?...`; ô "Đã qua" / "Nghỉ" không thành link | `availability-section.test.tsx` | Pass |
| TC-J06 | AC-03.5 | Component | Làm mới ngầm trả 500 / lỗi mạng | Giữ lưới cũ; không skeleton; không khối lỗi; không toast, không `role="alert"`; thử lại ở nhịp sau | `availability-section.test.tsx` | Pass |
| TC-J07 | AC-03.5, AC-04.2 | Component | Làm mới ngầm trả 404 `VENUE_NOT_FOUND` (cụm vừa ngừng) | Hiện khối lỗi lưới hiện có (không giữ lưới cũ) | `availability-section.test.tsx` | Pass |
| TC-J08 | AC-03.5 | Component | Làm mới ngầm trả 400 ngày không hợp lệ | Theo `useDateRecovery` như hiện nay | `availability-section.test.tsx` | Pass |
| TC-J09 | AC-03.5 | Component | Lần tải **đầu** lỗi; có dữ liệu; rỗng | 4 trạng thái hiện có: lỗi kèm "Thử lại"; skeleton; rỗng; dữ liệu | `availability-section.test.tsx` | Pass |
| TC-J10 | BR-09, Q4 | Component | `GridFreshness` ở `live`, `poll`, `pending` | `live`: "Lịch tự cập nhật. Cập nhật lúc HH:mm"; `poll`: "Lịch tự làm mới mỗi phút. Cập nhật lúc HH:mm"; `pending` trước khi vào `poll`: chỉ "Cập nhật lúc HH:mm" (không nháy); giờ theo `Asia/Ho_Chi_Minh`; không `aria-live` | `grid-freshness.test.tsx` | Pass |
| TC-J11 | AC-03.2 | Component | Không có real-time: không hộp lỗi, không toast | Chỉ đổi dòng chữ nhỏ dưới lưới | `grid-freshness.test.tsx` | Pass |
| TC-J12 | AC-01.6 | Unit | `useChangedCells`: hai bản cùng ngày khác 2 ô; hai bản khác ngày; bản đầu | Trả `Set<courtId|start>` 2 ô trong 2 giây rồi rỗng; khác ngày hoặc lần đầu: rỗng; không đổi khi dữ liệu y hệt | `use-changed-cells.test.ts` | Pass |
| TC-J13 | AC-01.6, BR-09 | Component | Ô đổi trạng thái | Có lớp nhấn (chỉ `outline` / nền, không đổi kích thước); bỏ sau 2 giây; trạng thái vẫn có chữ ("Đã đặt" / "Trống") | `availability-section.test.tsx` | Pass |
| TC-J14 | AC-01.5 | Component | Ô `18:00` vừa bị đặt, A bấm trước khi lưới đổi; trang `/booking/new` nạp lưới mới có `18:00` "Đã đặt" | Vẫn điều hướng sang `/booking/new`; giờ không chọn được; hiện thông báo "vừa được đặt" (BR-07 lần nạp đầu) | `booking-form.test.tsx` | Pass |
| TC-J15 | BR-10 | Unit | Bundle: build web, đo chunk `/venues/[slug]` trước / sau | JS thêm vào trang công khai ≤ 3 KB gzip kể cả chunk lười; chunk chat **không** nạp cho khách chưa đăng nhập (mở rộng `chat-widget.bundle.test.ts`, `chunk-sizes.mjs`) | `chat-widget.bundle.test.ts` | **Fail (Thấp)** – BUG-2 |
| TC-J16 | BR-10 | Unit | `/venues/[slug]` | Vẫn Server Component, `revalidate = 300`; HTML, metadata, JSON-LD không đổi (so snapshot trước / sau) | `venue-page.test.tsx` | Pass |

### K. `/booking/new`: giờ đang chọn bị mất (US-02, BR-07, AC-02.1..02.8, AC-04.2)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-K01 | AC-02.1, Q2 | Unit | `detectLostSelection`: A chọn Sân 1, D, `18:00`, 90 phút; lưới mới có `19:00–20:00` BOOKED (mất một phần) | `start: null`, **giữ `duration = 90`**, `lost { courtId, date, start, duration, reason: "BOOKED" }`; không tự hạ 60 phút | `detect-lost-selection.test.ts` | Pass |
| TC-K02 | AC-02.1 | Unit | Như TC-K01 nhưng toàn bộ 18:00–19:30 đã đặt; chỉ ô đầu đã đặt; chỉ ô cuối đã đặt | Cả ba: `lost` đúng, `start: null`, giữ sân, ngày, thời lượng, kiểu đặt | `detect-lost-selection.test.ts` | Pass |
| TC-K03 | AC-02.3 | Unit | B đặt `19:30–20:30` liền kề khoảng `18:00–19:30` của A | Không `lost`; lựa chọn và báo giá giữ nguyên | `detect-lost-selection.test.ts` | Pass |
| TC-K04 | BR-07 | Unit | Bảng lý do: ô `BOOKED`; ô `UNAVAILABLE` ("Nghỉ"); sân biến mất; ô `PAST`; nhiều ô cùng không Trống | Lý do theo ô không Trống **đầu tiên**: "vừa được đặt" / "không còn nhận đặt" / "không còn nhận đặt" / "Giờ này đã qua, vui lòng chọn giờ khác" | `detect-lost-selection.test.ts` | Pass |
| TC-K05 | Design 4.3 | Unit | Khách tự đổi giờ / sân / ngày (lựa chọn đổi cùng lúc lưới đổi) | Không sinh `lost`; vẫn `fitDuration` như cũ | `detect-lost-selection.test.ts` | Pass |
| TC-K06 | AC-01.5, design 4.3 | Unit | Lần nạp đầu từ link: (a) ô bắt đầu BOOKED, (b) giờ không hợp lệ khác (quá khứ, ngoài giờ mở) | (a) `lost` BOOKED để hiện thông báo; (b) chuẩn hoá như hiện nay, không thông báo | `detect-lost-selection.test.ts` | Pass |
| TC-K07 | AC-02.1 | Component | Sau TC-K01 trong `BookingForm` | `role="alert"` (một lần): "Khung giờ 18:00 – 19:30 vừa được đặt. Vui lòng chọn giờ khác"; nút xác nhận khoá; khối "Giờ trống gần nhất" có sẵn (≤ 3 gợi ý); sân, ngày, thời lượng, kiểu đặt giữ nguyên | `booking-form.test.tsx` | Pass |
| TC-K08 | AC-02.2 | Component | Không còn gợi ý nào | Chỉ thông báo kèm link "Xem lịch sân" (như 409 hiện nay) | `booking-form.test.tsx` | Pass |
| TC-K09 | AC-02.2 | Component | Chọn giờ khác hoặc bấm gợi ý | Thông báo biến mất; báo giá tải lại; **không** tự gửi đơn | `booking-form.test.tsx` | Pass |
| TC-K10 | AC-02.6 | Component | Khung A muốn được huỷ (ô thành "Trống"); gợi ý đang hiện thì vừa bị đặt | Ô chọn được, **không** tự chọn lại; gợi ý bị đặt bị gỡ khỏi danh sách | `booking-form.test.tsx` | Pass |
| TC-K11 | AC-02.4, BR-07 | Component | A bấm xác nhận (request treo); nhận cập nhật khung đó đã đặt | Không đổi lựa chọn, không thông báo; request trả 201 → màn thành công; trả 409 → xử lý trùng hiện có, đúng **một** thông báo | `booking-form.test.tsx` | Pass |
| TC-K12 | AC-02.5 | Component | Gửi gặp `NETWORK_ERROR`; nhận cập nhật khung đã đặt | Giữ lựa chọn và nút "Thử lại"; không `lost` | `booking-form.test.tsx` | Pass |
| TC-K13 | AC-02.5 | Component | Như TC-K12 với `INVALID_RESPONSE` và `SERVER_BUSY`, cả đặt một lần và đặt chuỗi | Cả ba mã × hai kiểu đều có "Thử lại" (việc mới); giữ lựa chọn | `booking-form.test.tsx` | Pass |
| TC-K14 | AC-02.5 | Component | "Thử lại" → `ALREADY_BOOKED`; "Thử lại" → `BOOKING_CONFLICT` | `ALREADY_BOOKED`: màn "Bạn đã đặt khung giờ này rồi"; `BOOKING_CONFLICT`: xử lý như TC-K07 (một alert, gợi ý) | `booking-form.test.tsx` | Pass |
| TC-K15 | AC-02.5 (Thử lại không tạo đơn trùng) | Int | Mô phỏng phản hồi mất: gửi `POST /api/bookings` cùng body 2 lần (lần 1 mất phản hồi, lần 2 là "Thử lại") | Lần 2 trả `ALREADY_BOOKED` (đơn của chính mình), DB đúng **1** đơn, đúng 1 khung `slots` | `slots.race.int.test.ts` | Pass |
| TC-K16 | AC-02.5 (chuỗi) | Component | Đặt chuỗi: xem trước báo buổi của chính mình trùng sau lỗi mạng; bấm "Thử lại" | Gửi lại **đúng body cũ** (`lastBody`), bỏ qua `conflictCount`; không tự đổi tham số | `recurring-form.test.tsx` | Pass |
| TC-K17 | AC-02.5, design 4.3 | Component | `hold`: đặt true trong cùng hàm xử lý gửi, trước `mutate`; false khi lỗi khác (400, 422), khách đổi lựa chọn, "Đặt thêm sân" | `deriveSelection` không bỏ `start` / không hạ thời lượng khi `hold`; đủ các nhánh nhả `hold` | `booking-form.test.tsx` | Pass |
| TC-K18 | AC-02.4 | Component | Cập nhật tới **ngay sau** lúc bấm xác nhận (trước khi `mutate` chạy xong) | Vẫn không đổi lựa chọn (không race giữa `hold` và cập nhật) | `booking-form.test.tsx` | Pass |
| TC-K19 | Design 4.3 | Component | 409 đến trước thông báo mất giờ; rồi lưới tải lại sau 409 | Một ô thông báo duy nhất; `conflict` ưu tiên và xoá `lost`; lưới tải lại thấy `start` null nên không sinh `lost` | `booking-form.test.tsx` | Pass |
| TC-K20 | AC-02.7 | Component | Đặt định kỳ: xem trước chuỗi 8 buổi; buổi đầu bị đặt | Như TC-K07 (bỏ chọn, alert, gợi ý) cho **Định kỳ** | `recurring-form.test.tsx` | Pass |
| TC-K21 | AC-02.7, design 4.3 | Component | Buổi +7 (trong 14 ngày) của chuỗi bị đặt rồi bị huỷ | Xem trước tải lại; buổi đó "Đã có người đặt" rồi "Trống"; nút xác nhận theo quy tắc trùng hiện có | `recurring-form.test.tsx` | Pass |
| TC-K22 | AC-02.7 (nhịp 20 giây, theo design) | Unit | 5 sự kiện trúng buổi +7 trong 20 giây; `ready` | Xem trước tải lại tối đa **1 lần / 20 giây** (≤ 45 / 15 phút); `ready` cũng tải lại xem trước | `use-recurring-preview-refresh.test.ts` | Pass |
| TC-K23 | AC-02.7, BR-04 | Component | Buổi **ngoài 14 ngày** bị đặt; sau đó xác nhận chuỗi | Không có cập nhật real-time nào; xác nhận bị trùng nhận 409 kèm ngày trùng, hiện như hiện nay | `recurring-form.test.tsx` | Pass |
| TC-K24 | AC-02.8 | Component | Đơn của A vừa đặt thành công ở tab này (nhận cập nhật khung đó) | Màn thành công giữ nguyên; không thông báo "vừa được đặt" (luồng đã đóng ở màn thành công) | `booking-form.test.tsx` | Pass |
| TC-K25 | AC-02.8 | E2E | A mở tab 2 cùng khung, đặt ở tab 1 | Tab 2 xử lý như TC-K07; câu thông báo **không** nói "người khác" | `realtime-slots.spec.ts` | Chưa chạy (chưa có E2E) |
| TC-K26 | AC-04.2 | Component | Nhận `{"scope":"venue"}` khi A đã chọn giờ; ô thành "Nghỉ" | Bỏ chọn; thông báo "Khung giờ này không còn nhận đặt, vui lòng chọn giờ khác"; invalidate `["booking","quote"]`, xem trước, `bookingContextKey` | `booking-form.test.tsx` | Pass (xem BUG-3: khẳng định invalidate báo giá yếu) |
| TC-K27 | Design 4.3 | Component | Nhận `dates` | **Không** invalidate báo giá / quote | `booking-form.test.tsx` | Pass |
| TC-K28 | Design 4.3 | Component | Gợi ý đang hiện khi `isFetching` (làm mới ngầm) | Không ẩn / nháy; chỉ ẩn khi chưa có dữ liệu; `update()` xoá `lost` | `booking-form.test.tsx` | Pass |
| TC-K29 | BR-07 | Component | Áp cho mọi nguồn làm mới ngầm: SSE, nhịp 60 giây, quay lại tab | Cùng kết quả bỏ chọn + thông báo ở cả ba nguồn | `booking-form.test.tsx` | Pass |

### L. Trợ năng, hiển thị mobile, reduced motion (AC-01.6, AC-01.7, BR-09)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-L01 | AC-01.7 | Component | Ô Trống đang giữ focus (link) bị đặt | Thay bằng `span role="group" tabIndex={-1}` có `aria-label="18:00, vừa được đặt"`; `document.activeElement` là phần tử đó; focus chuyển bằng `preventScroll` | `slot-cell.test.tsx` | Pass |
| TC-L02 | AC-01.7 | Component | Ô "Đã đặt" đang giữ focus (span) thành Trống | Focus chuyển sang link; `aria-label` "18:00, vừa trống" | `slot-cell.test.tsx` | Pass |
| TC-L03 | AC-01.7, Q5 | Component | Làm mới ngầm khi không ô nào focus | Không có `aria-live` / `role="status"` / `role="alert"` mới trên trang công khai; không thông báo từng ô; không đọc "Đang tải lịch sân" | `availability-section.test.tsx` | Pass |
| TC-L04 | AC-01.7 | Component | Hết focus (blur) ở ô đã đổi | Quay về `span` thường, bỏ `tabIndex` / `role="group"` | `slot-cell.test.tsx` | Pass |
| TC-L05 | Design 4.4 | Component | `StartTimePicker` ở `/booking/new` khi ô đổi | Giữ thẻ `button`, focus không mất | `start-time-picker.test.tsx` | Pass |
| TC-L06 | Design 4.4 | Component | Vùng thông báo mất giờ | Vùng chứa `role="alert"` luôn có trong DOM; chỉ nội dung đổi; đọc một lần | `booking-form.test.tsx` | Pass |
| TC-L07 | AC-01.6 | Component | `prefers-reduced-motion: reduce` (mock `matchMedia`) | Không có lớp nhấn / hiệu ứng; ô đổi ngay; trạng thái vẫn có chữ | `slot-cell.test.tsx` | Pass (qua `useChangedCells` + CSS L08, không ở component) |
| TC-L08 | AC-01.6 | Unit | CSS nền nhấn | Nằm trong `@media (prefers-reduced-motion: no-preference)`; không có `width`, `height`, `padding`, `margin`, `border-width` thay đổi (CLS = 0) | `slot-highlight.css.test.ts` | Pass |
| TC-L09 | BR-09 | E2E | Viewport 375×667: A ở `/booking/new` bị mất giờ | Thông báo không che ô giờ và thanh xác nhận dưới đáy; vùng bấm gợi ý ≥ 44 px; không cuộn ngang; không tự cuộn, trừ tới khối gợi ý | `realtime-slots.spec.ts` | Pass một phần (E2E: gợi ý ≥ 44 px, không cuộn ngang; chưa kiểm "không che thanh xác nhận") |
| TC-L10 | BR-09 | E2E | Viewport 375×667: `/venues/[slug]` cập nhật ô | Lưới dùng được; CLS = 0 do cập nhật (PerformanceObserver `layout-shift` không có entry); dòng "Lịch tự cập nhật" không tràn | `realtime-slots.spec.ts` | Chưa chạy (chưa có E2E) |

### M. E2E hai trình duyệt (Playwright `web/e2e/realtime-slots.spec.ts`)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-M01 | AC-01.1, BR-05 | E2E | A (chưa đăng nhập) mở `/venues/san-pickleball-anh-duong`, chọn ngày D; B đăng nhập (K1) đặt Sân 1 `18:00–19:00` qua API | Trong **≤ 3 giây** kể từ lúc B nhận 201, ô `18:00`, `18:30` của A thành "Đã đặt"; không reload (`page.on("load")` đếm 1); vị trí cuộn, sân con, ngày giữ nguyên | `realtime-slots.spec.ts` | Pass |
| TC-M02 | AC-01.2 | E2E | B huỷ đơn M01 | Trong ≤ 3 giây (nếu có cập nhật trong 10 giây trước: ≤ ~13 giây) 2 ô "Trống", bấm được | `realtime-slots.spec.ts` | Pass |
| TC-M03 | AC-01.2, AC-04.1 | E2E | QL huỷ hộ đơn ở `/admin/bookings` | Lưới của A cập nhật ≤ 13 giây | `realtime-slots.spec.ts` | Chưa chạy (chưa có E2E) |
| TC-M04 | AC-01.3 | E2E | B đặt chuỗi 8 tuần có buổi D | Ngày D cập nhật; chuyển A sang ngày +7 thấy buổi đó "Đã đặt"; ngày còn lại trong 14 ngày đúng | `realtime-slots.spec.ts` | Chưa chạy (chưa có E2E) |
| TC-M05 | AC-01.3 | E2E | B đặt chuỗi bị 409 (trùng buổi 3) | Lưới A **không** tải lại (đếm request `/availability` = 0 sau thời điểm đó) | `realtime-slots.spec.ts` | Chưa chạy (chưa có E2E) |
| TC-M06 | AC-01.4, BR-06 | E2E | A xem 12/12; B đặt ngày 13/12; B đặt ở Sao Mai; A đổi ngày và sân con | Không request lưới trong 2 trường hợp đầu; A sang 13/12 thấy dữ liệu mới; **không** mở stream mới khi đổi ngày / sân (đếm request `/availability/stream` = 1) | `realtime-slots.spec.ts` | Pass |
| TC-M07 | AC-02.1, AC-02.2 | E2E | A (đăng nhập K2) ở `/booking/new` chọn Sân 1, D, `18:00`, 90 phút; B đặt `19:00–20:00` | ≤ 3 giây: alert + gợi ý ≤ 3; A chọn gợi ý rồi xác nhận **thành công** | `realtime-slots.spec.ts` | Pass |
| TC-M08 | AC-04.2 | E2E | QL đổi giờ mở cửa / ngừng Sân 2 / xoá giá một khung khi A đang xem | Lưới A: ô "Nghỉ", Sân 2 biến mất; A đang chọn giờ ở `/booking/new` thì bỏ chọn kèm "không còn nhận đặt" | `realtime-slots.spec.ts` | Chưa chạy (chưa có E2E) |
| TC-M09 | AC-04.2, AC-03.5 | E2E | QL ngừng cụm khi A đang xem | Khối lỗi lưới hiện có (404), không giữ lưới cũ; luồng thử lại mỗi 60 giây (đếm request sau `page.clock`) | `realtime-slots.spec.ts` | Chưa chạy (chưa có E2E) |
| TC-M10 | AC-03.2 | E2E | `page.route` abort `**/availability/stream` | Dòng "Lịch tự làm mới mỗi phút"; không hộp lỗi / toast; đặt sân vẫn hoàn tất; sau ~60 giây (`page.clock.fastForward`) lưới tự làm mới một lần | `realtime-slots.spec.ts` | Pass |
| TC-M11 | AC-03.2 | E2E | `page.route` trả 503 rồi 429 rồi 404 cho stream, rồi cho qua | Về `poll`; mỗi 60 giây thử mở lại; khi nối được: "Lịch tự cập nhật", dừng nhịp 60 giây | `realtime-slots.spec.ts` | Pass một phần (chỉ ca chặn luồng; chưa có 503 / 429 / 404 rồi nối được) |
| TC-M12 | AC-03.3 | E2E | Giả lập tab ẩn > 60 giây (`visibilityState` + `page.clock`) rồi hiện lại; trong lúc ẩn B đặt sân | Khi ẩn: kết nối đóng, không request; hiện lại: nối lại và làm mới ngầm ngay, ô mới trong ≤ 3 giây | `realtime-slots.spec.ts` | Chưa chạy (chưa có E2E) |
| TC-M13 | AC-03.4, AC-03.1 | E2E | Chờ qua một vòng xoay (đặt xoay nhanh bằng cấu hình test) | Không thấy gì ngoài dữ liệu đúng; không skeleton; thay đổi xảy ra **trong lúc đứt** vẫn hiện sau khi nối lại (làm mới sau `ready`) | `realtime-slots.spec.ts` | Chưa chạy (chưa có E2E) |
| TC-M14 | AC-03.4, BR-05 | E2E | 3 context cùng xem; API tắt rồi bật (hoặc `rotate` hàng loạt) | Các tab nối lại / tải lại **lệch nhau** (không cùng mili giây; khoảng 2–5 giây trải) | `realtime-slots.spec.ts` | Chưa chạy (chưa có E2E) |
| TC-M15 | BR-10 | E2E | Cả kịch bản: `page.on("console")` | Không `console.error` ngoài lỗi mạng của trình duyệt khi mất kết nối chủ động | `realtime-slots.spec.ts` | Pass |
| TC-M16 | BR-10 | E2E | A chưa đăng nhập mở `/venues/[slug]`; ghi danh sách request script | Không tải chunk chat | `realtime-slots.spec.ts` | Pass |
| TC-M17 | BR-01 | E2E | A và B cùng bấm xác nhận Sân 1, D, `18:00` đồng thời (2 context) | Đúng 1 thành công; người kia nhận thông báo trùng (một alert) + gợi ý | `realtime-slots.spec.ts` | Chưa chạy (chưa có E2E) |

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

## Bug và kết quả lệnh

**Lần chạy:** 2026-12-04, QA (chế độ chạy test), branch `feature/realtime-slots`, máy dev Windows 11, MySQL cục bộ cổng 3307.

### Tổng

| | Số TC |
| --- | --- |
| Tổng | 221 |
| Pass (gồm 2 Pass một phần: L09, M11) | 194 |
| Fail | 1 (TC-J15, Thấp) |
| Chưa chạy: chưa có E2E (M03, M04, M05, M08, M09, M12, M13, M14, M17, K25, L10) | 11 |
| Chưa chạy: `live-chat.spec.ts` (H10) | 1 |
| Thủ công – chờ nghiệm thu (N01..N14) | 14 |

### Kết quả lệnh

```
cd api: npm run lint        → pass (không cảnh báo)
cd api: npm run typecheck   → pass (tsc --noEmit && tsc -p tsconfig.test.json)
cd api: npm test            → Test Files 208 passed (208) · Tests 3465 passed (3465) · Duration 605.72s
cd web: npm run lint        → pass
cd web: npm run typecheck   → pass (next typegen && tsc --noEmit)
cd web: npm test            → Test Files 227 passed (227) · Tests 3199 passed (3199) · Duration 68.85s
cd web: npm run build       → pass (SITE_URL, API_URL đặt tạm), /venues/[slug] là SSG
E2E (playwright, cổng 3200/5200, database sports_facility_e2e): 7 passed (3 setup + 4 test realtime-slots)
```

Không test nào timeout, không phải chạy riêng để phân biệt flaky (API 3463 test của BE + 2 test QA thêm, đều pass; `slots.race.int.test.ts` chạy riêng cũng 5/5 pass).

### Test QA bổ sung

- `api/src/modules/browse/slots.race.int.test.ts`: 2 test TC-K15 ("Thử lại" cùng body → `ALREADY_BOOKED`, DB đúng 1 đơn, đúng 1 khung `slots`; gửi đôi song song cùng khách → 1 × 201, không 5xx, 1 đơn).
- `web/e2e/realtime-slots.spec.ts`: **sửa 4 lỗi của chính spec** (FE chưa chạy được E2E nên chưa lộ): (1) slug `san-pickleball-anh-duong` không có trong seed, đổi sang `san-the-thao-anh-duong`; (2) helper `cell` chỉ hiểu danh sách mobile, thêm nhánh `cell` của bảng máy tính; (3) đường dẫn huỷ đơn đúng là `POST /api/me/bookings/:id/cancel`; (4) TC-M07 dùng `customer2.json` không tồn tại, nay đăng nhập khach2@ qua API; TC-M10 phải đợi luồng đã được mở rồi mới tua đồng hồ giả. Thêm TC-M06 (đổi ngày hai lần, đúng 1 request `/availability/stream`) và mở rộng TC-M07 (gợi ý cao ≥ 44 px, không cuộn ngang, chọn gợi ý không tự gửi, xác nhận thì "Đặt sân thành công").

### Đối chiếu bốn mục ưu tiên

| Mục | Test thật | Kết quả |
| --- | --- | --- |
| Không lộ thông tin cá nhân trong sự kiện | TC-G01 (đặt đơn có tên, SĐT, ghi chú; toàn bộ byte luồng chỉ có `scope` + ngày), G02, G03, C09, E19, `ALLOWED_SLOTS_FRAMES` | Pass |
| Tách kênh công khai khỏi chat | TC-D06, G04, G05, H01..H04, E18 (không cookie, không đọc bảng `users`) | Pass |
| Cạn bộ đếm lưới / luồng không chặn POST đặt sân | TC-F02 (lưới 429, đặt sân vẫn 201), F03 (luồng 429; đặt sân, chat, lưới không ảnh hưởng), F06 | Pass |
| "Thử lại" không tạo đơn trùng | TC-K15 (mới, API), K12..K14, K16, K17 (web) | Pass |
| 16 điểm phát | TC-C01..C06 (quét AST + SQL thô, đúng 16 hàm, mỗi hàm 1 lời gọi, không nằm trong `$transaction` / `withDeadlockRetry`), A01..A20 từng điểm | Pass |
| TC-I16 theo BR-05 mới | `use-slots-realtime.test.tsx` "429 → giữ lưới cũ, luồng vẫn mở, làm mới sau ≥ 60 giây" | Pass |
| TC-K26 theo BR-07 mới | `booking-form.test.tsx`: "Khung giờ 18:00 – 19:30 không còn nhận đặt. Vui lòng chọn giờ khác" | Pass (xem BUG-3) |

### Kiểm trình duyệt bằng bản build local

Cổng riêng 5200 (API `node dist/server.js`, NODE_ENV=production) và 3200 (`next start`), database `sports_facility_e2e` (script `e2e-prepare` từ chối database không đuôi `_e2e`), cấu hình Playwright tạm ngoài `playwright.config.ts` (đã xoá); không đụng DB dev, không gọi production; cả hai máy chủ tắt khi xong, không còn cổng 3200 / 5200. Cổng 5100 của E2E chuẩn đang bị một tiến trình khác giữ (`node ...scratchpad/mock-api.mjs`, API giả từ lần đo Lighthouse), tôi **không kill** mà dùng cổng khác.

| Mục | Kết quả |
| --- | --- |
| 2 trình duyệt, A (vãng lai) xem cụm, B đặt qua API → ô của A đổi | Pass: ≤ 3 giây, không reload (`load` = 1), vị trí cuộn giữ nguyên; B huỷ → ô "Trống" trong ≤ 13 giây (TC-M01, M02) |
| Không tải chunk chat, không `console.error` (TC-M15, M16) | Pass |
| Giờ đang chọn ở `/booking/new` bị đặt mất → thông báo đúng mẫu BR-07 ("vừa được đặt") ở 375 px, có khối "Giờ trống gần nhất", chọn gợi ý rồi xác nhận được (TC-M07) | Pass |
| 375 px: gợi ý cao ≥ 44 px, không cuộn ngang (TC-L09) | Pass một phần: chưa kiểm "không che thanh xác nhận" |
| Luồng bị chặn → "Lịch tự làm mới mỗi phút", không hộp lỗi, sau 60 giây tự làm mới (TC-M10) | Pass (đồng hồ giả) |
| Đổi ngày hai lần không mở thêm luồng (TC-M06) | Pass |
| Tab ẩn > 60 giây rồi quay lại (TC-M12) | **Chưa kiểm trong trình duyệt** (giả lập `visibilityState` + đồng hồ chưa làm); logic đã pass ở `sse-client.test.ts` (I09..I11). Để thủ công (N09, N10) |

### Bug

| Mã | Mức | Mô tả | Tái hiện | Mong đợi | Thực tế |
| --- | --- | --- | --- | --- | --- |
| BUG-1 | Thấp (đã sửa, thuộc spec E2E) | `web/e2e/realtime-slots.spec.ts` sai slug, locator ô, đường dẫn huỷ đơn, tài khoản khach2: spec chưa từng chạy được | `npm run e2e` (hoặc cấu hình tạm) trước khi sửa | Spec chạy qua | 404 ở bước đầu / không tìm thấy ô. QA đã sửa ở lần chạy này (xem trên); developer nên rà lại các spec khác viết khi chưa chạy được |
| BUG-2 | Thấp | TC-J15 / BR-10: trang `/venues/[slug]` thêm ≈ 3,1 KB gzip (1,7 KB ban đầu + 1,4 KB chunk lười), vượt ngân sách 3 KB khoảng 0,1 KB. Số do FE ghi trong `docs/lighthouse.md`, QA chưa đo lại (`npm run size` cần `next start` chạy sẵn) | Xem `docs/lighthouse.md`, mục realtime-slots | ≤ 3 KB | ≈ 3,1 KB. Cần chủ dự án quyết định nới ngân sách hoặc cắt 0,1 KB |
| BUG-3 | Thấp (chất lượng test) | `booking-form.test.tsx` TC-K26: `expect(calls(".../quote").length).toBeGreaterThanOrEqual(quotes)` luôn đúng, không chứng minh việc invalidate báo giá | Đọc dòng 337 | Khẳng định số lần gọi `quote` / trạng thái cũ của query | Khẳng định rỗng; hành vi bỏ chọn + thông báo vẫn được kiểm đúng |
| RISK-1 | Trung bình (chưa kết luận, chờ chủ dự án) | Lighthouse Performance `/venues/nha-thi-dau-binh-minh` trung vị 86 < 90 (API giả, 3 lần), trước đó 91 (2026-11-30). Chưa đo bản `main` bằng cùng API giả nên chưa biết do mã mới hay cách đo (TC-N03) | Xem `docs/lighthouse.md` | ≥ 90 ở cả 4 hạng mục | 86 |

Không có bug Cao. Không phát hiện lỗi chức năng ở API và web trong phần đã kiểm.

### TC thủ công để chủ dự án nghiệm thu

- **N01, N02:** NVDA / VoiceOver (ô đổi đọc một lần "vừa được đặt", `role="alert"` đọc một lần).
- **N03:** Lighthouse Mobile trên API thật (RISK-1). **N04:** BE đã đo p95 0,85–0,98 giây ở 500 tab trải 0–1 giây (`progress.md`), chờ quyết định single-flight. **N05..N08:** production sau merge (đo 10 lần, xoay 90 giây không bị Vercel cắt, luồng ma khi đóng tab, seed / cron không phát).
- **N09, N10:** mất mạng / Slow 3G, khoá màn hình, bfcache trên Safari iOS và Chrome Android (cũng thay cho M12 chưa kiểm trong trình duyệt). **N11:** 11 tab cùng IP. **N12:** tương phản nền nhấn trên màn hình thật.
- **N13:** Postman, request "Lưới giờ trống – luồng SSE (real-time)" trong thư mục Tra cứu (không cần đăng nhập; QL `admin@demo.local` đổi giá để thấy `slots`, mật khẩu trong `docs/api/README.md`). **N14:** đối chiếu `docs/deploy.md`.

### TC chưa có test (còn để lại)

M03, M04, M05, M08, M09, M12, M13, M14, M17, K25, L10 (E2E chưa viết, ghi sẵn trong `progress.md`), M11 chỉ một ca, H10 (chưa chạy `live-chat.spec.ts`). Các hành vi tương ứng đã có test Unit / Component / Int (B02, I-nhóm, K-nhóm, A-nhóm); phần còn thiếu chỉ là xác nhận trên trình duyệt thật.
