# Test case: Lịch tổng – kéo thả dời giờ / dời sân đơn

- **Slug:** `admin-calendar-dnd`
- **Yêu cầu:** [requirements.md](requirements.md) · **Thiết kế:** [design.md](design.md) · **ADR:** [ADR-0021](../../adr/0021-doi-don-lich-su-booking-moves-va-hoan-tac-khong-trang-thai.md)
- **Lần chạy gần nhất:** 2026-12-09 (QA chạy test) – 173 tự động: 162 Pass, 0 Fail, 11 chờ CI (E2E: TC-104, TC-164..TC-173); 10 thủ công chờ nghiệm thu (TC-174..TC-183)

## Quy ước

- **Khi requirements và design lệch nhau, theo design (TL đã chốt):** TL-1 `COURT_NOT_IN_VENUE`; TL-2 `NO_CHANGE` (đích trùng chỗ cũ → 422, không ghi lịch sử, không email); TL-3 hoàn tác **không** kiểm lại sân / cụm hoạt động, giờ mở cửa, bảng giá; TL-4 email gửi **~45 giây** sau lần thao tác cuối (không phải 30 giây); **TL-5 email đổi lịch KÈM mã QR mới** (khác Q15 cũ của BA); TL-6 "Buổi k/n" tính theo **ngày gốc**.
- **Loại:** Unit (không cần MySQL) · Integration (Vitest + Supertest + MySQL thật) · E2E (Playwright) · Thủ công.
- **Đường dẫn rút gọn** (cột "File test"): `A/` = `api/src/modules/admin-bookings/`, `B/` = `api/src/modules/bookings/`, `N/` = `api/src/modules/notifications/`, `W/` = `web/src/features/admin-bookings/`. Tên file là **dự kiến**; developer có thể gộp / tách file nhưng phải giữ phạm vi.
- **Dữ liệu chung:** theo ví dụ requirements: hôm nay Thứ Hai 07/12/2026 `10:00` (dùng `vi.setSystemTime`), Cụm ABC có Sân 1, Sân 2 (pickleball), Sân 3 (cầu lông), mở cửa `06:00 – 22:00`; đơn #123 của khách An: Sân 1, Thứ Tư 09/12 `18:00 – 19:30`, `CONFIRMED`, `300.000 ₫`; Thứ Bảy 12/12 giá cao hơn (`360.000 ₫`).
- **Bất biến kiểm sau MỌI test tích hợp ghi dữ liệu** (helper `expectNoOverlap()`): trên mỗi sân không có 2 đơn chưa huỷ chồng giờ (`start < otherEnd && end > otherStart`); mọi lỗi → `bookings` và `booking_moves` không đổi (rollback).
- **Chạy tích hợp / đồng thời với cả `TZ=UTC` và `TZ=Asia/Ho_Chi_Minh`** cho nhóm có ngày / giờ (nhóm 4, 6, 15).

## Danh sách test case

### 1. API dời đơn – đường thành công

| Mã | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-001 | Integration | AC-01.1, BR-03 | Admin POST `/move` đơn #123 sang Sân 2, Thứ Năm 10/12 `18:00`, `expectedPrice` = giá cũ | 200; đơn ở Sân 2, `startAt`/`endAt` đúng 18:00 – 19:30 ngày 10/12 (thời lượng 90 phút giữ nguyên); `status`, `userId` không đổi | `A/adminMove.move.int.test.ts` | Pass |
| TC-002 | Integration | AC-01.2, BR-11 | Như TC-001; đọc `booking_moves` | Đúng 1 dòng `kind=MOVE`: `actor_id`=admin, `from_*` = Sân 1 / 09/12 / `300000`, `to_*` = Sân 2 / 10/12 / `300000`; response `move.id`, `move.undoUntil = createdAt + 15 000 ms` | `A/adminMove.move.int.test.ts` | Pass |
| TC-003 | Integration | AC-02.2, BR-05 | Dời #123 cùng Sân 1 sang `18:30` (chồng 60 phút với khoảng cũ) | 200 (bỏ qua chính đơn khi kiểm trùng); `startAt` 18:30, `endAt` 20:00 | `A/adminMove.move.int.test.ts` | Pass |
| TC-004 | Integration | AC-01.3, BR-06 | Dời #123 sang Thứ Bảy 12/12 `18:00` với `expectedPrice=300000` (giá mới 360000) | 409 `PRICE_CHANGED`, `details.totalPrice="360000"` + `breakdown`; đơn không đổi; không có dòng `booking_moves` | `A/adminMove.move.int.test.ts` | Pass |
| TC-005 | Integration | AC-01.3, BR-06 | Như TC-004 nhưng `expectedPrice=360000` | 200; `totalPrice` = `360000` (Decimal, chuỗi không phần lẻ, không dạng `360000.5` / số thực); dòng moves `from_price=300000`, `to_price=360000` | `A/adminMove.move.int.test.ts` | Pass |
| TC-006 | Integration | BR-06, ADR-0005 | Bảng giá: 17:00 – 18:00 giờ thường, từ 18:00 cao điểm. Dời đơn 90 phút sang `17:30 – 19:00` | Giá = tổng **theo phút** qua 2 khung (30 phút thường + 60 phút cao điểm), khớp `calcPriceDetail`; không làm tròn lẻ | `A/adminMove.move.int.test.ts` | Pass |
| TC-007 | Integration | BR-01 | Đơn bắt đầu sau 2 giờ (`12:00` cùng ngày); dời sang ngày mai | 200 (không áp quy tắc huỷ 24 giờ của khách) | `A/adminMove.move.int.test.ts` | Pass |
| TC-008 | Integration | BR-02 | Đơn là buổi 2/4 của chuỗi định kỳ; dời sang Sân 2 | 200; `recurringId` giữ nguyên; 3 buổi còn lại không đổi (sân, giờ, giá); `recurring_bookings` (thứ, giờ, số tuần) không đổi | `A/adminMove.move.int.test.ts` | Pass |
| TC-009 | Integration | BR-13 | Khách có đúng 10 đơn sắp tới và 3 chuỗi hoạt động; Admin dời 1 đơn | 200; số đơn sắp tới của khách vẫn 10, số chuỗi vẫn 3; dời không bị chặn bởi hạn mức đặt (không khoá `users`) | `A/adminMove.move.int.test.ts` | Pass |
| TC-010 | Integration | BR-13 | Đơn #123 có công việc (task) gắn `bookingId`; dời đơn | `tasks` của đơn (court, booking, trạng thái, hạn) không đổi | `A/adminMove.move.int.test.ts` | Pass |
| TC-011 | Integration | AC-01.5, BR-05 | Sân 2 ngày 10/12 có đơn `CANCELLED` 18:00 – 19:30; dời #123 vào đó | 200 (đơn huỷ không tính trùng) | `A/adminMove.move.int.test.ts` | Pass |
| TC-012 | Integration | BR-03 | Sân 1 (hoặc cả cụm) đã ngừng hoạt động nhưng còn đơn tương lai; dời sang Sân 2 đang hoạt động (cụm đang hoạt động) | 200 (đơn trên sân ngừng vẫn dời đi được) | `A/adminMove.move.int.test.ts` | Pass |

### 2. API dời đơn – lỗi nghiệp vụ theo mã

| Mã | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-013 | Integration | AC-01.5 | Sân 2 ngày 10/12 có đơn `19:00 – 20:00` (chưa huỷ); dời #123 (18:00 – 19:30) vào Sân 2 ngày 10/12 | 409 `BOOKING_CONFLICT`; #123 vẫn ở vị trí cũ; không dòng moves | `A/adminMove.move.int.test.ts` | Pass |
| TC-014 | Integration | AC-01.5, BR-05 (biên) | Đơn khác ở Sân 2 `19:30 – 21:00`: dời #123 `18:00 – 19:30` (chạm mép `end = otherStart`) → OK; đơn khác `17:00 – 18:00` (`start = otherEnd`) → OK; đơn khác `19:29 – 20:00` (lấn 1 phút) → 409 | Chạm mép: 200; lấn 1 phút: 409 `BOOKING_CONFLICT` | `A/adminMove.move.int.test.ts` | Pass |
| TC-015 | Integration | AC-01.7, BR-01 | Đơn `CHECKED_IN`, startAt tương lai hoặc đã qua; POST `/move` | 422 `BOOKING_NOT_MOVABLE`; đơn không đổi | `A/adminMove.move.int.test.ts` | Pass |
| TC-016 | Integration | AC-01.7, BR-01 (biên) | `now = startAt` đúng (đơn vừa bắt đầu) → 422; `now = startAt − 1 phút` → 200; đơn đang diễn ra (`start < now < end`) và đã qua → 422 | `startAt > now` là điều kiện chặt (bằng thì không dời) | `A/adminMove.move.int.test.ts` | Pass |
| TC-017 | Integration | BR-01 | Đơn `CANCELLED` (`expected` khớp trạng thái hiện tại) | 422 `BOOKING_NOT_MOVABLE` | `A/adminMove.move.int.test.ts` | Pass |
| TC-018 | Integration | AC-01.8, BR-08 | Quản lý xem lịch (đơn `CONFIRMED`); khách huỷ #123; Quản lý POST `/move` với `expected.status=CONFIRMED` | 409 `BOOKING_CHANGED`; đơn vẫn `CANCELLED` | `A/adminMove.move.int.test.ts` | Pass |
| TC-019 | Integration | AC-01.8 | Nhân viên check-in #123 sau khi Quản lý xem; Quản lý POST `/move` | 409 `BOOKING_CHANGED` | `A/adminMove.move.int.test.ts` | Pass |
| TC-020 | Integration | AC-01.8 | Quản lý khác đã dời #123 sang Sân 2; Quản lý này POST với `expected.courtId=1` / `expected.startAt` cũ | 409 `BOOKING_CHANGED` (kể cả khi chỉ khác `startAt` mili giây hoặc chỉ khác `courtId`) | `A/adminMove.move.int.test.ts` | Pass |
| TC-021 | Integration | AC-01.4, TL-2 | POST đích = đúng Sân 1, đúng `startAt` hiện tại | 422 `NO_CHANGE`; không dòng moves; không hẹn email | `A/adminMove.move.int.test.ts` | Pass |
| TC-022 | Integration | TL-1 | POST `courtId` là sân của **cụm khác** (gọi thẳng API) | 422 `COURT_NOT_IN_VENUE` "Chỉ dời được sang sân trong cùng cụm" | `A/adminMove.move.int.test.ts` | Pass |
| TC-023 | Integration | AC-01.6 | POST sang Sân 3 (cầu lông, cùng cụm) | 422 `SPORT_MISMATCH` "Chỉ dời được sang sân cùng môn" | `A/adminMove.move.int.test.ts` | Pass |
| TC-024 | Integration | AC-01.6 | Đích: (a) sân ngừng; (b) sân hoạt động nhưng cụm ngừng; (c) sân hoạt động nhưng môn ngừng | Cả 3: 422 `COURT_UNAVAILABLE` | `A/adminMove.move.int.test.ts` | Pass |
| TC-025 | Integration | AC-01.6, BR-04 (biên) | `startAt` mới = `now` → 422 `PAST_TIME`; `now + 30 phút` (mốc 30') → 200; ngày hôm qua → 422 `PAST_TIME` | Điều kiện `startAt > now` | `A/adminMove.move.int.test.ts` | Pass |
| TC-026 | Integration | BR-04 (biên) | Ngày VN mới = hôm nay + 84 → 200; hôm nay + 85 → 422 `OUT_OF_MOVE_WINDOW` | Cửa sổ [hôm nay, +84 ngày VN] | `A/adminMove.move.int.test.ts` | Pass |
| TC-027 | Integration | AC-01.6, BR-04 (biên) | Đơn 90 phút: `start 20:30` (end 22:00 = đóng cửa) → 200; `20:45` bị Zod chặn (không mốc 30'); `21:00` (end 22:30) → 422 `OUTSIDE_OPENING_HOURS`; `05:30` → 422; `06:00` → 200; cụm mở tới 24:00: đơn kết thúc `24:00` → 200, vượt nửa đêm → 422 | Thông báo kèm giờ mở cửa (`06:00 – 22:00`) | `A/adminMove.move.int.test.ts` | Pass |
| TC-028 | Integration | AC-01.6 | Sân đích không có `price_rules` cho khung giờ mới | 422 `NO_PRICE_RULE` "Sân chưa có giá cho khung giờ này" | `A/adminMove.move.int.test.ts` | Pass |
| TC-029 | Integration | BR-08 | (a) đơn không tồn tại; (b) `courtId` đích không tồn tại | 404 `NOT_FOUND` "Không tìm thấy đơn" | `A/adminMove.move.int.test.ts` | Pass |
| TC-030 | Integration | BR-09, 400 | POST với `startAt` không mốc 30' (`18:15`), giây ≠ 0, ISO không múi giờ, `courtId` âm / chữ, id đơn không phải số, thiếu `expected` | 400 `BAD_REQUEST`; không chạm DB | `A/adminMove.move.int.test.ts` | Pass |
| TC-031 | Integration | BR-08 (thứ tự) | Đơn không tồn tại **và** body sai | 400 (Zod chạy trước), không phải 404 | `A/adminMove.order.int.test.ts` | Pass |
| TC-032 | Integration | BR-08 (thứ tự) | Quản lý demo + đơn không tồn tại → 404; Quản lý demo + đơn khách ngoài seed + `expected` sai → 403 `DEMO_ACCOUNT_READONLY` (không phải `BOOKING_CHANGED`) | 404 → 403 demo → 409 `BOOKING_CHANGED` | `A/adminMove.order.int.test.ts` | Pass |
| TC-033 | Integration | BR-08 (thứ tự) | Đơn `CANCELLED` + `expected.status=CONFIRMED` → `BOOKING_CHANGED`; đơn `CHECKED_IN` + đích = chỗ cũ → `BOOKING_NOT_MOVABLE` (không phải `NO_CHANGE`) | `BOOKING_CHANGED` → `BOOKING_NOT_MOVABLE` → `NO_CHANGE` | `A/adminMove.order.int.test.ts` | Pass |
| TC-034 | Integration | BR-08 (thứ tự) | Tổ hợp nhiều lỗi: (a) đích khác môn + trùng giờ → `SPORT_MISMATCH`; (b) ngoài giờ mở cửa + trùng giờ → `OUTSIDE_OPENING_HOURS`; (c) trùng giờ + thiếu giá → `BOOKING_CONFLICT`; (d) thiếu giá + `expectedPrice` sai → `NO_PRICE_RULE` | Đúng thứ tự: đích sai → `BOOKING_CONFLICT` → `NO_PRICE_RULE` → `PRICE_CHANGED` | `A/adminMove.order.int.test.ts` | Pass |
| TC-035 | Integration | BR-07 (rollback) | Chạy mọi TC lỗi nhóm 2 | `bookings` và `booking_moves` không đổi sau mỗi lỗi; `expectNoOverlap()` đạt | `A/adminMove.move.int.test.ts` | Pass |

### 3. Dữ liệu gửi lên (validate, chống gán dữ liệu thừa)

| Mã | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-036 | Unit | BR-09 | `moveBodySchema` nhận thêm `endAt`, `userId`, `status`, `totalPrice`, `role` | Trường lạ bị bỏ khỏi kết quả parse (không có trong object trả về) | `A/adminMove.schema.test.ts` | Pass |
| TC-037 | Unit | BR-09, BR-06 | `expectedPrice`: `"300000"` ok; `"0"` ok; `"-1"`, `"300000.5"`, `"3e5"`, `"abc"`, `""`, số (kiểu number), `null` | Chỉ chuỗi số nguyên ≥ 0 hợp lệ | `A/adminMove.schema.test.ts` | Pass |
| TC-038 | Unit | BR-04, BR-09 | `startAt`: `…T11:00:00+07:00` ok; `…T04:00:00Z` (= 11:00 VN) ok; `18:15` VN → lỗi; giây ≠ 0 → lỗi; không có múi giờ (`2026-12-10T18:00:00`) → lỗi; chuỗi rác. Chạy với `TZ=UTC` và `TZ=Asia/Ho_Chi_Minh` | Kết quả như nhau ở cả hai múi giờ máy (mốc 30' tính theo phút **giờ VN**) | `A/adminMove.schema.test.ts` | Pass |
| TC-039 | Unit | BR-09 | `expected`: thiếu trường, `status` không thuộc enum, `startAt` không ISO; `undoBodySchema` `{moveId}` âm / chữ / thiếu; `moveOptionsQuerySchema`: `date` sai định dạng (`2026-13-40`, `10/12/2026`), `courtId` âm | Mỗi trường hợp bị từ chối | `A/adminMove.schema.test.ts` | Pass |
| TC-040 | Integration | BR-09 | POST `/move` hợp lệ + gài `endAt`, `userId` của khách khác, `status:"CHECKED_IN"`, `totalPrice:"1"` | `endAt` = `startAt` mới + thời lượng cũ (máy chủ tính); `userId`, `status` không đổi; `totalPrice` do máy chủ tính (không phải `"1"`) | `A/adminMove.move.int.test.ts` | Pass |

### 4. Quy tắc thuần (không cần MySQL)

| Mã | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-041 | Unit | BR-01 | `isMovable`: `PENDING`/`CONFIRMED` + `startAt > now` → true; `startAt = now`, `< now` → false; `CHECKED_IN`, `CANCELLED` → false | Bảng chân trị đúng | `B/booking.move.rules.test.ts` | Pass |
| TC-042 | Unit | BR-08 | `assertMoveTarget` với nhiều lỗi cùng lúc, từng cặp liền kề: khác cụm + khác môn → `COURT_NOT_IN_VENUE`; khác môn + ngừng → `SPORT_MISMATCH`; ngừng + quá khứ → `COURT_UNAVAILABLE`; quá khứ + (không cần) → `PAST_TIME`; ngày +85 + giờ 23:00 → `OUT_OF_MOVE_WINDOW`; hợp lệ → không ném | Thứ tự `COURT_NOT_IN_VENUE → SPORT_MISMATCH → COURT_UNAVAILABLE → PAST_TIME → OUT_OF_MOVE_WINDOW → OUTSIDE_OPENING_HOURS` | `B/booking.move.rules.test.ts` | Pass |
| TC-043 | Unit | BR-04 | Biên cửa sổ ngày VN với `now = 2026-12-07 10:00`: 07/12 (hôm nay), 01/03/2027 (+84), 02/03/2027 (+85); `now = 23:59 VN` và `00:00 VN` (qua nửa đêm UTC khác nửa đêm VN) | Ngày tính theo **lịch VN**, không theo UTC; +84 ok, +85 lỗi | `B/booking.move.rules.test.ts` | Pass |
| TC-044 | Unit | BR-04, ADR-0004 | Giờ mở cửa `06:00 – 22:00`, thời lượng 90': `start 06:00` ok, `05:30` lỗi, `20:30` ok, `21:00` lỗi; cụm mở `24:00`: end `24:00` ok, vượt nửa đêm lỗi | `OUTSIDE_OPENING_HOURS` đúng biên | `B/booking.move.rules.test.ts` | Pass |
| TC-045 | Unit | AC-01.4, TL-2 | `sameSpot`: cùng sân + cùng `startAt` mili giây → true; lệch 1 ms hoặc khác sân → false | Đúng | `B/booking.move.rules.test.ts` | Pass |
| TC-046 | Unit | BR-11, TL-6 | `originOf(moves, current)`: chưa dời → `null`; dời 1 lần → `from` của lần đó; dời 2 lần → `from` của lần **đầu**; dời rồi hoàn tác về chỗ cũ → `null`; dời, hoàn tác, dời lại → chỗ gốc | Đúng cả 5 ca | `B/booking.move.view.test.ts` | Pass |
| TC-047 | Unit | BR-12, TL-4 | `rescheduleGroup`: 2 dòng cách 20 giây → 1 nhóm; cách 31 giây → 2 nhóm (nhóm trước đã gửi thư); dời + hoàn tác trong nhóm → ban đầu = cuối | Nhóm / "ban đầu" / "cuối" đúng | `B/booking.move.view.test.ts` | Pass |
| TC-048 | Unit | BR-11 | Map lịch sử (`moves[]` → view): thứ tự thời gian, tên Quản lý, tên sân, giá cũ → mới; `actor` bị xoá → `null` không văng lỗi | Đúng | `B/booking.move.view.test.ts` | Pass |

### 5. API `move-options` (đọc)

| Mã | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-049 | Integration | AC-02.1, BR-03 | GET `/:id/move-options?date=2026-12-10` cho #123 | Chỉ sân **cùng cụm, cùng môn, đang hoạt động** (Sân 1, Sân 2); không có Sân 3 (khác môn), không có sân ngừng, không có sân cụm khác | `A/adminMove.options.int.test.ts` | Pass |
| TC-050 | Integration | AC-02.1, BR-04 | Cùng request | Mỗi sân có các giờ bắt đầu theo mốc **30'** trong giờ mở cửa; giờ cuối cùng thoả `start + 90' ≤ 22:00` (tức `20:30`); `slotMinutes=30`; `durationMinutes=90` | `A/adminMove.options.int.test.ts` | Pass |
| TC-051 | Integration | AC-02.1, BR-05 | Ngày 09/12 (ngày của #123) + Sân 2 có đơn `19:00 – 20:00`; một đơn `CANCELLED` `20:00 – 21:00`; `now` giữa ngày | Slot chồng đơn Sân 2 → `BUSY`; slot chồng đơn huỷ → `FREE`; slot đúng chỗ #123 → `CURRENT` (không `BUSY` vì bỏ qua chính đơn); slot `≤ now` → `PAST` | `A/adminMove.options.int.test.ts` | Pass |
| TC-052 | Integration | BR-06 | So `totalPrice` từng slot với `calcPriceDetail` và với kết quả POST `/move` cùng đích; slot thiếu bảng giá | Giá slot = giá POST sẽ tính (hai đường nhất quán); thiếu giá → `totalPrice: null` | `A/adminMove.options.int.test.ts` | Pass |
| TC-053 | Integration | AC-02.1, bảo mật | Slot `BUSY` do đơn của khách khác | Response chỉ có `status: "BUSY"`; không có tên, email, SĐT, mã đơn của đơn khác | `A/adminMove.options.int.test.ts` | Pass |
| TC-054 | Integration | Hiệu năng | Đếm câu SQL với 2 sân / 20 đơn và 6 sân / 200 đơn | Số câu cố định (4), không phụ thuộc số sân / số đơn (không N+1) | `A/adminMove.options.int.test.ts` | Pass |
| TC-055 | Integration | AC-01.7, BR-04 | (a) đơn không tồn tại → 404; (b) đơn `CHECKED_IN` → 422 `BOOKING_NOT_MOVABLE`; (c) `date` = hôm nay + 85 → 422 `OUT_OF_MOVE_WINDOW`; (d) `date` sai định dạng / thiếu → 400 | Mã lỗi như bên | `A/adminMove.options.int.test.ts` | Pass |
| TC-056 | Integration | TL-8 | Cụm của đơn đã ngừng hoạt động | 200 với `courts: []` (hộp hiện "Không có sân cùng môn đang hoạt động") | `A/adminMove.options.int.test.ts` | Pass |
| TC-057 | Integration | Múi giờ VN | Đơn Sân 2 lúc `06:30` VN (= `23:30` UTC hôm trước) và `23:30`… (nếu cụm mở khuya); GET `date` đó | Đơn rơi vào đúng **ngày VN**; slot `BUSY` đúng ở cả `TZ=UTC` và `TZ=Asia/Ho_Chi_Minh` | `A/adminMove.options.int.test.ts` | Pass |
| TC-058 | Integration | BR-03 | `courtId` truyền vào là sân khác cụm / khác môn / ngừng | Không trả slot của sân đó (xem câu hỏi Q-QA-3 cho mã trả về) | `A/adminMove.options.int.test.ts` | Pass |

### 6. Hoàn tác (API)

| Mã | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-059 | Integration | AC-03.1 | Admin dời #123 (Sân 1 → Sân 2, 10/12), 5 giây sau POST `/move/undo {moveId}` | 200; #123 về Sân 1, 09/12 `18:00 – 19:30`, giá `300000`; có dòng `booking_moves` `kind=UNDO` (from = chỗ mới, to = chỗ cũ); response **không** có `move` (không "làm lại") | `A/adminMove.undo.int.test.ts` | Pass |
| TC-060 | Integration | AC-03.1, BR-10 | Dời #123 sang Thứ Bảy (giá 300000 → 360000); đổi bảng giá Sân 1 thành 400000; hoàn tác | Giá về đúng `300000` (giá cũ lưu trong `from_price`), **không** tính lại thành 400000 | `A/adminMove.undo.int.test.ts` | Pass |
| TC-061 | Integration | AC-03.3, BR-10 (biên) | Fake `now`: hoàn tác ở +15 s và +29,9 s → 200 (máy chủ bù mạng chậm); ở +30 s + 1 ms → 422 `UNDO_NOT_AVAILABLE` | Ngưỡng máy chủ 30 s, tính theo mili giây từ `created_at` | `A/adminMove.undo.int.test.ts` | Pass |
| TC-062 | Integration | AC-03.3 | Admin B hoàn tác lần dời của Admin A | 422 `UNDO_NOT_AVAILABLE`; đơn giữ chỗ mới | `A/adminMove.undo.int.test.ts` | Pass |
| TC-063 | Integration | AC-03.4 | Dời #123 hai lần (move #1, move #2); hoàn tác `moveId=#1` | 422 `UNDO_NOT_AVAILABLE` (chỉ lần gần nhất); hoàn tác `#2` → 200 | `A/adminMove.undo.int.test.ts` | Pass |
| TC-064 | Integration | AC-03.4 | Hoàn tác `moveId` xong, gọi lại hoàn tác chính `moveId` đó; rồi gọi hoàn tác với id của dòng `UNDO` | Cả hai: 422 / 404 (không có "làm lại", không hoàn tác dòng `UNDO`); đơn không đổi | `A/adminMove.undo.int.test.ts` | Pass |
| TC-065 | Integration | AC-03.3 | Sau khi dời: (a) khách huỷ đơn; (b) nhân viên check-in; rồi hoàn tác | 422 `UNDO_NOT_AVAILABLE`; trạng thái đơn không bị ghi đè | `A/adminMove.undo.int.test.ts` | Pass |
| TC-066 | Integration | AC-03.3 | Fake `now` sao cho giờ cũ (`from_start_at`) đã qua, vẫn trong 30 s; hoặc đơn đã bị sửa khác `to_*` bằng DB | 422 `UNDO_NOT_AVAILABLE` | `A/adminMove.undo.int.test.ts` | Pass |
| TC-067 | Integration | AC-03.2 | Sau khi dời, khách khác đặt đúng khung cũ (Sân 1, 09/12 18:00 – 19:30); hoàn tác | 409 `BOOKING_CONFLICT`; #123 vẫn ở vị trí mới; đơn của khách kia nguyên vẹn; không dòng `UNDO` | `A/adminMove.undo.int.test.ts` | Pass |
| TC-068 | Integration | TL-3 | Sau khi dời, Sân 1 (sân cũ) bị ngừng hoạt động và/hoặc đổi giờ mở cửa; hoàn tác trong 30 s | 200 (hoàn tác không kiểm lại sân / giờ mở cửa / bảng giá, chỉ kiểm trùng + giờ cũ chưa qua) | `A/adminMove.undo.int.test.ts` | Pass |
| TC-069 | Integration | AC-03.3 | `moveId` của đơn khác; `moveId` không tồn tại; `moveId` của dòng `UNDO` | 404 `NOT_FOUND` (truy vấn theo `moveId` **và** `booking_id` **và** `kind=MOVE`) | `A/adminMove.undo.int.test.ts` | Pass |
| TC-070 | Integration | BR-09, 400 | Body `{}`, `{moveId:-1}`, `{moveId:"x"}`; thêm trường lạ (`courtId`, `startAt`) | 400; trường lạ bị bỏ (hoàn tác chỉ lấy đích từ `booking_moves`) | `A/adminMove.undo.int.test.ts` | Pass |

### 7. Quyền, tài khoản demo, giới hạn, bảo mật

| Mã | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-071 | Integration | AC-05.2 | Không cookie: GET `move-options`, POST `move`, POST `move/undo` | 401 (cả ba); đơn không đổi | `A/adminMove.auth.int.test.ts` | Pass |
| TC-072 | Integration | AC-05.2 | Đăng nhập Khách hàng gọi cả ba endpoint (kể cả với **đơn của chính khách đó**) | 403 `FORBIDDEN`; đơn không đổi; không dòng moves | `A/adminMove.auth.int.test.ts` | Pass |
| TC-073 | Integration | AC-05.2 | Đăng nhập Nhân viên (kể cả nhân viên được gán cụm của đơn) gọi cả ba endpoint | 403 `FORBIDDEN`; đơn không đổi | `A/adminMove.auth.int.test.ts` | Pass |
| TC-074 | Integration | AC-05.2, BR-14 (thứ tự middleware) | Khách gọi `/move` với body sai và gọi 100 lần liên tiếp | Luôn 403 (không phải 400 / 429); bộ đếm limiter của Admin không bị tăng bởi người khác | `A/adminMove.auth.int.test.ts` | Pass |
| TC-075 | Integration | AC-05.3 | Quản lý demo (`DEMO_READONLY_EMAILS` có `admin@demo.local`) dời rồi hoàn tác đơn của `customer@demo.local` / `khach2@demo.local` | 200 cả hai | `A/adminMove.demo.int.test.ts` | Pass |
| TC-076 | Integration | AC-05.3 | Quản lý demo gọi `/move`, `/move/undo`, `move-options` với đơn của khách **ngoài** 4 tài khoản seed (ví dụ `khach3@demo.local`, khách đăng ký tự do) | 403 `DEMO_ACCOUNT_READONLY` "Tài khoản demo không được dời đơn này"; đơn không đổi | `A/adminMove.demo.int.test.ts` | Pass |
| TC-077 | Integration | BR-14, TB-1 | `DEMO_READONLY_EMAILS` rỗng (môi trường dev): Admin dời đơn của khách bất kỳ; đếm SQL | 200; không chạy thêm câu SQL kiểm demo | `A/adminMove.demo.int.test.ts` | Pass |
| TC-078 | Integration | AC-05.4 | `moveLimiter` đặt ngưỡng nhỏ (hoặc 60 thật với `NODE_ENV≠test`): 60 request dời / hoàn tác hợp lệ rồi request thứ **61** | Request 61: 429 `TOO_MANY_REQUESTS` (`Retry-After`), đơn không đổi; request 60 vẫn xử lý bình thường (biên) | `A/adminMove.rateLimit.int.test.ts` | Pass |
| TC-079 | Integration | AC-05.4, BR-14 | Trộn 30 request `move` + 30 `undo`, trong đó nhiều request trả lỗi 409 / 422; request tiếp theo | Bộ đếm **chung** cho dời + hoàn tác và đếm **mọi kết quả** (kể cả 4xx) → request 61 là 429 | `A/adminMove.rateLimit.int.test.ts` | Pass |
| TC-080 | Integration | BR-14 | Admin A đạt giới hạn; Admin B dời; Admin A gọi huỷ hộ `POST /:id/cancel` và `GET move-options` | Admin B bình thường (khoá theo tài khoản, không theo IP); huỷ hộ có bộ đếm riêng (30 / 15 phút) không bị ảnh hưởng; `move-options` không bị `moveLimiter` | `A/adminMove.rateLimit.int.test.ts` | Pass |
| TC-081 | Integration | Bảo mật | Header response 3 endpoint | `Cache-Control: no-store` (middleware `noStore`); response lỗi dạng `{ error: { code, message } }`, không lộ stack / SQL | `A/adminMove.auth.int.test.ts` | Pass |
| TC-082 | Integration | Bảo mật, quy tắc log | Chạy dời / hoàn tác (thành công và lỗi) với spy `logger` | Log có dạng `[booking.move] result=… bookingId=… moveId=…`; **không** chứa tên, email, SĐT, `expectedPrice`, body, cookie | `A/adminMove.auth.int.test.ts` | Pass |
| TC-083 | Integration | BR-11, ADR-0009 | Truy vấn `information_schema.KEY_COLUMN_USAGE` của `booking_moves` | Chỉ có FK `booking_id → bookings`; **không** có FK tới `users` hoặc `courts`; có index `(booking_id, id)` | `B/booking.move.schema.int.test.ts` | Pass |
| TC-084 | Integration | BR-07, ADR-0001 | Bật log truy vấn Prisma; chạy 1 lần dời sang sân khác | Câu khoá **đầu tiên** trong transaction là `SELECT … FROM courts WHERE id IN (a, b) ORDER BY id FOR UPDATE` (một câu, không JOIN, id tăng dần); `bookings … FOR UPDATE` đến **sau**; không có câu đọc `bookings` thường trước khoá | `B/booking.move.lock.int.test.ts` | Pass |

### 8. Đồng thời và khoá (bắt buộc – ADR-0001)

Mỗi TC dùng `Promise.all` với nhiều client Supertest (mỗi request một kết nối), lặp 20 vòng cho các TC đánh dấu ×20, và gọi `expectNoOverlap()` + `getDeadlockRetryCount() === 0` ở cuối.

| Mã | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-085 | Integration | AC-01.9, BR-07 (bắt buộc) | Hai đơn **khác nhau** (A ở Sân 1, B ở Sân 3… cùng môn) dời song song vào **cùng khung** Sân 2 (×20) | Mỗi vòng: đúng 1 request 200, request còn lại 409 `BOOKING_CONFLICT`; DB đúng 1 đơn chưa huỷ trong khung | `A/adminMove.concurrency.int.test.ts` | Pass |
| TC-086 | Integration | AC-01.9 | 5 đơn khác nhau cùng dời vào một khung (`Promise.all` 5 request) | Đúng 1 thành công, 4 `BOOKING_CONFLICT`; không 503 / 500 | `A/adminMove.concurrency.int.test.ts` | Pass |
| TC-087 | Integration | BR-07, ADR-0005 | **Dời chéo** không xung đột (×20): A Sân 1 `18:00` → Sân 2 `20:00`; B Sân 2 `18:00` → Sân 1 `20:00`, song song | Cả hai 200; **0 lần thử lại deadlock**; không đơn chồng giờ | `A/adminMove.concurrency.int.test.ts` | Pass |
| TC-088 | Integration | BR-07 | **Dời chéo** xung đột (hoán đổi sân cùng giờ): A Sân 1 → Sân 2 `18:00`; B Sân 2 → Sân 1 `18:00` song song | Cả hai 409 `BOOKING_CONFLICT` (mỗi bên bị bên kia chặn); không deadlock; vị trí hai đơn không đổi | `A/adminMove.concurrency.int.test.ts` | Pass |
| TC-089 | Integration | AC-01.9 | **Dời ∥ đặt sân** (×20): Admin dời #123 vào Sân 2 `18:00 – 19:30` đồng thời khách `POST /api/bookings` đúng khung đó | Đúng 1 thành công; bên thua 409 `BOOKING_CONFLICT`; DB không chồng giờ (thử cả hai thứ tự khởi động) | `A/adminMove.concurrency.int.test.ts` | Pass |
| TC-090 | Integration | AC-01.9, BR-08 | Hai Quản lý cùng dời **một** đơn đến hai đích khác nhau, `expected` giống nhau | 1 thành công; bên kia 409 `BOOKING_CHANGED`; đơn nằm đúng ở 1 đích; chỉ 1 dòng `MOVE` | `A/adminMove.concurrency.int.test.ts` | Pass |
| TC-091 | Integration | ADR-0009 | Dời ∥ khách huỷ **cùng đơn** (×20) | Không deadlock; kết quả nhất quán: (huỷ trước → dời 409 `BOOKING_CHANGED`) hoặc (dời trước → huỷ thành công, đơn `CANCELLED` ở chỗ mới, khung cũ trống) | `A/adminMove.concurrency.int.test.ts` | Pass |
| TC-092 | Integration | ADR-0009 | Dời ∥ nhân viên check-in cùng đơn | Không deadlock; một trong hai thắng nhất quán; không có đơn `CHECKED_IN` bị dời sau đó | `A/adminMove.concurrency.int.test.ts` | Pass |
| TC-093 | Integration | AC-03.2, BR-10 | **Hoàn tác ∥ đặt sân** vào khung cũ (×20) | Đúng 1 thành công (hoàn tác 200 hoặc đặt sân 201); bên thua 409 `BOOKING_CONFLICT`; không chồng giờ | `A/adminMove.concurrency.int.test.ts` | Pass |
| TC-094 | Integration | BR-10 | Hai request hoàn tác **cùng** `moveId` song song | 1 thành công, 1 `UNDO_NOT_AVAILABLE`; đúng 1 dòng `UNDO` | `A/adminMove.concurrency.int.test.ts` | Pass |
| TC-095 | Integration | BR-10, AC-03.4 | Hoàn tác ∥ dời tiếp **cùng đơn** bởi cùng Quản lý | Kết quả nhất quán theo thứ tự khoá (nếu dời #2 thắng → hoàn tác #1 `UNDO_NOT_AVAILABLE`); không trạng thái "nửa vời" | `A/adminMove.concurrency.int.test.ts` | Pass |
| TC-096 | Integration | ADR-0010 | Dời vào khung X ∥ khách đặt **chuỗi định kỳ** có 1 buổi trùng khung X | Không chồng giờ; nếu dời thắng: chuỗi trả 409 kèm ngày trùng và không tạo buổi nào (tất cả hoặc không) | `A/adminMove.concurrency.int.test.ts` | Pass |
| TC-097 | Integration | ADR-0005, ADR-0012 | Dời ∥ Admin đổi bảng giá của Sân đích / ∥ ngừng sân đích / ∥ ngừng tài khoản khách | Không deadlock; dời hoặc thành công với giá đúng bảng giá tại thời điểm khoá, hoặc `PRICE_CHANGED` / `COURT_UNAVAILABLE`; không treo (không vượt 5 s chờ khoá) | `A/adminMove.concurrency.int.test.ts` | Pass |

### 9. Real-time lưới công khai

| Mã | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-098 | Integration | BR-13 | Mở stream công khai của cụm (SSE); Admin dời #123 từ 09/12 sang 10/12 | Nhận sự kiện `{scope:"dates", dates:[…]}` chứa **cả ngày cũ lẫn ngày mới**, chỉ sau commit | `B/booking.move.realtime.int.test.ts` | Pass |
| TC-099 | Integration | BR-13 | Hoàn tác thành công | Phát sự kiện cho cả hai ngày | `B/booking.move.realtime.int.test.ts` | Pass |
| TC-100 | Integration | BR-13 | Ngày cũ trong cửa sổ, ngày mới hôm nay + 20 (ngoài [hôm nay, +13]) | Chỉ phát ngày cũ (`datesInWindow` lọc ngày ngoài cửa sổ) | `B/booking.move.realtime.int.test.ts` | Pass |
| TC-101 | Integration | BR-13, bảo mật | Kiểm payload sự kiện | Chỉ `{scope, dates}`; không có mã đơn, tên / liên hệ khách, giá | `B/booking.move.realtime.int.test.ts` | Pass |
| TC-102 | Integration | BR-13 | Dời lỗi (409 / 422 / rollback) | Không phát sự kiện nào | `B/booking.move.realtime.int.test.ts` | Pass |
| TC-103 | Unit | BR-13 | `slots.coverage.test.ts` quét các điểm ghi `bookings` | Có thêm 2 điểm phát (dời, hoàn tác) với biến thể `venueDates`; test coverage đạt | `api/src/modules/browse/slots.coverage.test.ts` | Pass |
| TC-104 | Integration | Q9, BR-15 | Admin B mở `/admin/calendar` (không đóng); Admin A dời #123 | Trang `/admin/calendar` **không** mở luồng SSE / không tự cập nhật; Admin B thấy thay đổi sau khi tải lại; thao tác trên dữ liệu cũ nhận `BOOKING_CHANGED` / `BOOKING_CONFLICT` | `web/e2e/admin-calendar-dnd.spec.ts` | Chờ CI (E2E) |

### 10. Email "Đơn đã đổi lịch" (gửi trễ)

Dùng fake timers + `drain()` có sẵn trong `notify.test.ts`; SMTP giả.

| Mã | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-105 | Integration | AC-04.1, BR-12, TL-4 | Dời #123, không hoàn tác; tiến thời gian 44,9 s rồi 45 s | Trước 45 s: 0 thư; sau 45 s: đúng **1** thư tới khách; response dời không chờ thư | `N/rescheduleEmail.test.ts` | Pass |
| TC-106 | Integration | AC-04.1 | Đọc nội dung thư | Tiêu đề "Đơn #123 đã đổi lịch"; lịch cũ → lịch mới (sân, `dd/MM/yyyy`, giờ 24h VN); giá cũ → giá mới (chỉ khi khác); câu "Nếu không phù hợp, vui lòng liên hệ sân"; nút "Xem đơn của tôi" | `N/rescheduleEmail.test.ts` | Pass |
| TC-107 | Integration | TL-5, ADR-0015 | Dời #123 sang **giờ muộn hơn** (10/12); lấy mã QR trong thư; `verifyCheckInCode` | Thư **có** QR mới; mã mới hợp lệ (`exp` = `endAt` mới); mã trong email xác nhận cũ trả `EXPIRED` sau `endAt` cũ nhưng **không bao giờ** check-in sai giờ (nhân viên quét mã cũ ngày 10/12 → "Mã đã hết hạn"); dời sang giờ **sớm hơn** thì mã cũ vẫn xác thực được | `N/rescheduleEmail.test.ts` | Pass |
| TC-108 | Integration | AC-04.1, BR-12 | Dời #123 hai lần trong 20 giây (Sân 2 rồi Sân 3… cùng môn / hoặc đổi giờ) | Đúng **1** thư theo trạng thái cuối; "lịch cũ" = lịch **ban đầu** (trước lần dời đầu); thư của dòng cũ bị bỏ `skipped reason=superseded` | `N/rescheduleEmail.test.ts` | Pass |
| TC-109 | Integration | AC-03.1, AC-04.1 | Dời rồi hoàn tác trong 15 s; chạy hết 45 s | **0** thư (`skipped reason=unchanged`); không có thư riêng cho hoàn tác | `N/rescheduleEmail.test.ts` | Pass |
| TC-110 | Integration | BR-12 | Dời lần 1; chờ > 30 s (đã gửi thư 1); dời lần 2 | 2 thư độc lập; thư 2 có "lịch cũ" = vị trí sau lần dời 1 (dòng của lần dời 1 đã đánh dấu `notified_at` nên không gộp vào nhóm) | `N/rescheduleEmail.test.ts` | Pass |
| TC-111 | Integration | BR-12 | Dời #123 rồi khách huỷ đơn trước 45 s | Không gửi thư đổi lịch (`skipped reason=not_found`); thư huỷ riêng vẫn theo quy tắc cũ | `N/rescheduleEmail.test.ts` | Pass |
| TC-112 | Integration | AC-04.3 | SMTP ném lỗi khi gửi | Response `/move` vẫn 200 (đã trả từ trước); không văng lỗi cho Quản lý; log `failed` không chứa nội dung thư / email | `N/rescheduleEmail.test.ts` | Pass |
| TC-113 | Integration | AC-04.3 | `NODE_ENV=production`, chủ đơn `*.demo.local` | Không gửi (`recipientGuard`); `NODE_ENV≠production` theo hành vi hiện có | `N/rescheduleEmail.test.ts` | Pass |
| TC-114 | Integration | BR-12, bảo mật | Họ tên / sân có ký tự HTML (`<script>`, `"`) | HTML được escape; thư không chứa tên khách (quy tắc email BR-04…) | `N/rescheduleEmail.test.ts` | Pass |
| TC-115 | Unit | TL-4 | `notifyAfter` với 500 hẹn giờ đang chờ rồi hẹn thêm 1 | Hẹn thứ 501 bị bỏ, log `skipped reason=queue_full`; không ném lỗi; timer `unref()` (không giữ tiến trình) | `N/notify.test.ts` | Pass |
| TC-116 | Integration | BR-12 | Dời lỗi (409 / 422 / `NO_CHANGE`) | Không hẹn email nào | `N/rescheduleEmail.test.ts` | Pass |
| TC-117 | Integration | BR-12, TL-4 (đa tiến trình) | Giả lập 2 hẹn giờ chạy cho `moveId` cũ và `moveId` mới của cùng đơn (như 2 tiến trình) | Chỉ hẹn giờ của dòng mới nhất gửi; tổng 1 thư (quyết định đọc từ DB, không từ bộ nhớ) | `N/rescheduleEmail.test.ts` | Pass |
| TC-118 | Integration | AC-04.1 | Dời chỉ đổi sân, giá không đổi | Thư **không** có dòng giá | `N/rescheduleEmail.test.ts` | Pass |
| TC-119 | Integration | BR-12, ADR-0014 | Dời nhiều đơn của cùng khách liên tiếp bởi Admin | Không bị tính vào hạn mức email chống lạm dụng của khách (`BY_ADMIN`) | `N/rescheduleEmail.test.ts` | Pass |

### 11. API đọc được sửa (chi tiết, lịch, "Đơn của tôi")

| Mã | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-120 | Integration | AC-05.1, BR-11 | Dời #123 rồi hoàn tác; GET `/api/admin/bookings/123` | `moves[]` theo thứ tự thời gian: `MOVE` rồi `UNDO`; mỗi dòng có `actor.name`, tên sân, `from`/`to` (startAt, endAt, totalPrice); đơn chưa từng dời → `moves: []` | `A/adminMove.read.int.test.ts` | Pass |
| TC-121 | Integration | AC-01.7, AC-05.3 | GET chi tiết: đơn `CHECKED_IN`, đơn đã bắt đầu, đơn `CANCELLED`, đơn khách ngoài seed khi Quản lý demo | `movable=false`; đơn `CONFIRMED` tương lai (và đơn seed của demo) → `movable=true` | `A/adminMove.read.int.test.ts` | Pass |
| TC-122 | Integration | AC-01.1, AC-01.7 | GET `/api/admin/calendar` tuần chứa #123 và các đơn trên | Mỗi khối có `canMove` đúng quy tắc; `moved=true` chỉ khi đơn đang khác chỗ ban đầu (hoàn tác về chỗ cũ → `false`); số câu SQL tăng đúng +1 và không phụ thuộc số đơn | `A/adminMove.read.int.test.ts` | Pass |
| TC-123 | Integration | Hồi quy | GET lịch nhân viên (`/api/staff/...`) và lịch admin khi Quản lý demo | Kiểu dữ liệu lịch nhân viên **không** có `canMove` / `moved`; liên hệ khách vẫn bị che cho Quản lý demo | `A/adminCalendar.int.test.ts` | Pass |
| TC-124 | Integration | AC-04.2 | Khách GET `/api/me/bookings` sau khi #123 bị dời | `rescheduledFrom: { courtName:"Sân 1", startAt, endAt }`; giờ, sân, giá là giá trị mới; hoàn tác về chỗ cũ → `rescheduledFrom: null`; dời 2 lần → trỏ về chỗ **gốc** | `B/booking.move.me.int.test.ts` | Pass |
| TC-125 | Integration | AC-04.2, bảo mật | Khách B GET `/api/me/bookings` và `/api/me/bookings/:id` của đơn khách A; khách gọi `/api/admin/bookings/:id` | Khách B không thấy đơn / lịch sử của A; không có `actor`, `moves[]` trong response của khách; admin API → 403 | `B/booking.move.me.int.test.ts` | Pass |
| TC-126 | Integration | TL-6 | Buổi 2/4 (ngày gốc Thứ Ba) bị dời sang tuần sau; xem chi tiết, lịch tuần, `/api/me/bookings` | "Buổi k/n" vẫn là `2/4` (tính theo ngày gốc), không trùng / lệch số với buổi khác; nhãn "Đã dời" có | `A/adminMove.read.int.test.ts` | Pass |
| TC-127 | Integration | AC-04.2, BR-13 | Sau khi dời, khách lấy mã QR ở "Đơn của tôi" | Mã QR ký theo `endAt` **mới** (`exp` mới); mã hợp lệ cho nhân viên quét đúng ngày mới | `B/booking.move.me.int.test.ts` | Pass |

### 12. Frontend – hàm thuần, hook, toast, lỗi, lịch sử

| Mã | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-128 | Unit | AC-01.1, múi giờ VN | `targetStartAt(booking, "2026-12-10")` với `TZ=UTC` và `TZ=America/Los_Angeles` và `TZ=Asia/Ho_Chi_Minh`; đơn 18:00 VN | Luôn `2026-12-10T18:00+07:00` (giữ giờ VN, không lệch ngày theo múi giờ máy) | `W/move.test.ts` | Pass |
| TC-129 | Unit | AC-01.1, AC-01.4 | `canDropOn`: sân khác môn → false; ngày đã qua → false; ngày > +84 → false; giờ mới ≤ now → false; đúng ô cũ → false; sân cùng môn / ngày hợp lệ → true; ngày = hôm nay giờ còn tương lai → true | Bảng chân trị đúng | `W/move.test.ts` | Pass |
| TC-130 | Unit | AC-01.2, AC-01.3 | `moveToastText`, `priceDiffers` ("300000" vs "300000" → false; "300000" vs "360000" → true; không so bằng `Number` thập phân) | Toast: "Đã dời đơn #123 sang Sân 2, Thứ Năm 10/12/2026 18:00 – 19:30"; ngày / giờ / tiền qua `lib/format.ts` | `W/move.test.ts` | Pass |
| TC-131 | Unit | AC-01.5, AC-01.6, AC-02.5, AC-03.2 | `errors.ts` map từng mã: `BOOKING_CONFLICT` (dời / hoàn tác khác câu), `BOOKING_CHANGED`, `PRICE_CHANGED` (chèn giá `360.000 ₫`), `BOOKING_NOT_MOVABLE`, `NO_CHANGE`, `COURT_NOT_IN_VENUE`, `SPORT_MISMATCH`, `COURT_UNAVAILABLE`, `OUTSIDE_OPENING_HOURS` (kèm giờ mở cửa), `PAST_TIME`, `OUT_OF_MOVE_WINDOW`, `NO_PRICE_RULE`, `UNDO_NOT_AVAILABLE`, `NOT_FOUND`, `DEMO_ACCOUNT_READONLY`, `TOO_MANY_REQUESTS`, 503 `SERVER_BUSY` / 500 / lỗi mạng | Mỗi mã ra đúng câu tiếng Việt trong bảng requirements; **không** chứa "409", "422", "500", tên mã, "Internal" | `W/errors.test.ts` | Pass |
| TC-132 | Unit | AC-05.1 | `history.ts`: đơn có `MOVE` và `UNDO` | Dòng "Dời lúc 10:05 07/12/2026 bởi Quản lý … : Sân 1 · 09/12 18:00 – 19:30 → Sân 2 · 10/12 18:00 – 19:30 · 300.000 ₫ → 330.000 ₫"; "Hoàn tác dời lúc …"; trộn đúng thứ tự thời gian với dòng đặt / huỷ / check-in; giờ VN dù máy `TZ=UTC` | `W/history.test.ts` | Pass |
| TC-133 | Unit | AC-01.2, AC-03.1 | `showUndoToast({ undoUntil, serverTime })` với đồng hồ máy lệch +10 phút so với `serverTime` | Thời hiển thị = `undoUntil − serverTime` ≈ 15 s (không theo đồng hồ máy); nhãn nút "Hoàn tác" | `web/src/components/feedback/undo-toast.test.tsx` | Pass |
| TC-134 | Unit | AC-03.3 | Toast hoàn tác: bấm "Hoàn tác" → nút khoá khi đang gửi; hết 15 s → toast tự ẩn, không còn nút; bấm lại bị chặn (không gọi API hai lần) | Đúng | `web/src/components/feedback/undo-toast.test.tsx` | Pass |
| TC-135 | Unit | AC-03.1, AC-03.2 | Hoàn tác thành công → "Đã hoàn tác dời đơn #123" + invalidate; 409 → "Không hoàn tác được: khung giờ cũ vừa có người đặt", đơn giữ vị trí mới; 422 → "Không thể hoàn tác thao tác này nữa"; hoàn tác **không** tạo toast "Hoàn tác" mới | Đúng | `W/api.test.tsx` | Pass |
| TC-136 | Unit | AC-01.2, AC-01.5, AC-01.8 | Hook `useMoveBooking` (MSW): thành công / `BOOKING_CHANGED` / `BOOKING_CONFLICT` → `invalidateQueries(ADMIN_BOOKINGS_KEY)`; `useMoveOptions` `staleTime: 0` | Query lịch, chi tiết, danh sách được làm mới đúng các nhánh | `W/api.test.tsx` | Pass |

### 13. Frontend – kéo thả trên bảng tuần (≥ 1024px)

Test gọi thẳng `onDragEnd` / `onDragStart` như `board-columns.test.tsx` của Kanban.

| Mã | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-137 | Unit | AC-01.4 | `onDragEnd` với `over = null`; với `over` = ô cũ | Không gọi `move-options`, không POST; khối về chỗ cũ | `W/components/week-table.dnd.test.tsx` | Pass |
| TC-138 | Unit | AC-01.1, AC-01.6 | Ô sân khác môn / ngày đã qua: ô `disabled` (tính ở `onDragStart`), thả không có tác dụng; ô hợp lệ có thể thả | Ô cấm: `cursor-not-allowed`, không tô; ô hợp lệ đang trỏ: `ring-2` | `W/components/week-table.dnd.test.tsx` | Pass |
| TC-139 | Unit | AC-01.2 | Thả vào Sân 2 – 10/12; `move-options` trả giá bằng giá cũ | Gọi POST ngay, **không** hiện hộp xác nhận; thành công → khối ở ô mới, toast có "Hoàn tác", tóm tắt tuần cập nhật | `W/components/week-table.dnd.test.tsx` | Pass |
| TC-140 | Unit | AC-01.3 | Thả vào Thứ Bảy 12/12; giá khác | Hiện `AlertDialog` "Dời đơn #123?" có giờ cũ → mới, sân cũ → mới, "Giá: 300.000 ₫ → 360.000 ₫", nút "Dời đơn" / "Thôi"; bấm "Thôi" hoặc `Esc` → khối về chỗ cũ, **không** POST; "Dời đơn" → POST với `expectedPrice` = giá mới | Đúng | `W/components/week-table.dnd.test.tsx` | Pass |
| TC-141 | Unit | AC-01.5, design 4.2 | `move-options` trả slot đích `BUSY` | Báo "Khung giờ mới đã có đơn khác, vui lòng chọn giờ khác" ngay, **không** gọi POST, khối về chỗ cũ | `W/components/week-table.dnd.test.tsx` | Pass |
| TC-142 | Unit | AC-01.6 | `move-options` trả `totalPrice: null` | Báo "Sân chưa có giá cho khung giờ này"; không POST; khối về chỗ cũ | `W/components/week-table.dnd.test.tsx` | Pass |
| TC-143 | Unit | AC-01.5, AC-01.6, AC-01.8 | POST trả lần lượt 409 `BOOKING_CONFLICT`, 409 `BOOKING_CHANGED`, 422 (`OUTSIDE_OPENING_HOURS`, `COURT_UNAVAILABLE`, `SPORT_MISMATCH`, `PAST_TIME`), 429, 500 / lỗi mạng | Mỗi lỗi: khôi phục `setQueryData` bản cũ (khối về chỗ cũ), toast đúng câu tiếng Việt theo mã (không mã HTTP); `BOOKING_CHANGED` / `BOOKING_CONFLICT` thêm tải lại lịch | `W/components/week-table.dnd.test.tsx` | Pass |
| TC-144 | Unit | BR-15 | Trong lúc POST chờ (promise chưa resolve) | Khối đã ở ô mới với nhãn "Đang dời…" và không kéo được; xong thì bỏ nhãn | `W/components/week-table.dnd.test.tsx` | Pass |
| TC-145 | Unit | AC-01.7 | Khối có `canMove=false` (`CHECKED_IN`, đã bắt đầu, demo khác seed) | `useDraggable.disabled`, không có tay kéo, con trỏ thường; **vẫn** bấm mở chi tiết (`?bookingId=`) | `W/components/week-table.dnd.test.tsx` | Pass |
| TC-146 | Unit | design 4.2 | `MouseSensor { distance: 5 }`: click không di chuyển (hoặc < 5 px) → mở chi tiết, không bắt đầu kéo; không có `TouchSensor` / `KeyboardSensor` | Đúng | `W/components/week-table.dnd.test.tsx` | Pass |
| TC-147 | Unit | AC-02.3, BR-15 | Render bảng ở viewport `< 1024px` (dải ngày + lưới sân × giờ) | **Không** có `DndContext`, không tay kéo; khối bấm mở chi tiết với nút "Dời đơn" | `W/components/week-table.dnd.test.tsx` | Pass |
| TC-148 | Unit | AC-02.4, Q13 | Khối kéo được | Có `aria-roledescription="đơn kéo được"`, `aria-describedby` trỏ câu "Nhấn Enter để mở chi tiết, dùng nút Dời đơn để đổi sân hoặc giờ"; `announcements` của dnd-kit là tiếng Việt; vùng `aria-live="polite"` báo kết quả | `W/components/week-table.dnd.test.tsx` | Pass |
| TC-149 | Unit | BR-15 | `prefers-reduced-motion: reduce` | `dropAnimation={null}`; không hiệu ứng chuyển động bắt buộc | `W/components/week-table.dnd.test.tsx` | Pass |
| TC-150 | Unit | design 4.4 | Khối có `moved` + buổi định kỳ | Hiện nhãn chữ "Đã dời" cạnh "Định kỳ k/n"; đơn không dời không có nhãn | `W/components/week-table.dnd.test.tsx` | Pass |
| TC-151 | Unit | BR-15, 4 trạng thái | Lịch tuần: đang tải (skeleton), lỗi (nút "Thử lại"), rỗng, có dữ liệu — sau khi thêm DnD | Cả 4 trạng thái vẫn hiển thị đúng; không hiện mã HTTP | `W/components/week-table.dnd.test.tsx` | Pass |

### 14. Frontend – hộp "Dời đơn" và các màn hình khác

| Mã | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-152 | Unit | AC-02.1 | Mở hộp "Dời đơn #123" từ bảng chi tiết | Ô "Ngày" mặc định ngày cũ (min hôm nay, max +84); ô "Sân" gồm sân cùng cụm + cùng môn đang hoạt động, mặc định sân cũ; danh sách giờ theo mốc 30'; thời lượng cố định "1 giờ 30 phút" | `W/components/move-booking-dialog.test.tsx` | Pass |
| TC-153 | Unit | AC-02.1 | Slot `BUSY` / `PAST` / `null` giá / `CURRENT` | "Đã có đơn" (disabled), "Đã qua" (disabled), "Chưa có giá" (disabled), "Hiện tại" (chọn được nhưng nút "Dời đơn" vẫn khoá); "Trống" chọn được | `W/components/move-booking-dialog.test.tsx` | Pass |
| TC-154 | Unit | AC-02.2 | Chọn Sân 2, Thứ Năm 10/12, `19:00` | Hiện "Mới: Sân 2 · Thứ Năm 10/12/2026 · 19:00 – 20:30 · 330.000 ₫ (cũ 300.000 ₫)"; nút "Dời đơn" mở; bấm → POST, toast + "Hoàn tác"; **không** hỏi xác nhận lần hai khi giá khác (tóm tắt đã là xác nhận); chưa đổi gì → nút khoá | `W/components/move-booking-dialog.test.tsx` | Pass |
| TC-155 | Unit | AC-02.5 | POST trả `PRICE_CHANGED` `details.totalPrice=360000` | Hộp giữ lựa chọn, câu tóm tắt đổi sang giá mới, thông báo "Giá đã thay đổi thành 360.000 ₫, vui lòng xác nhận lại"; bấm lại gửi với `expectedPrice` mới | `W/components/move-booking-dialog.test.tsx` | Pass |
| TC-156 | Unit | AC-02.5 | POST trả `BOOKING_CONFLICT`; `BOOKING_CHANGED`; `NO_PRICE_RULE`; 500 / lỗi mạng | Lỗi hiện **trong hộp**, giữ lựa chọn; `BOOKING_CONFLICT` → refetch `move-options` (slot trở thành "Đã có đơn"); lỗi mạng: "Không dời được đơn, vui lòng thử lại" | `W/components/move-booking-dialog.test.tsx` | Pass |
| TC-157 | Unit | AC-02.5 | Đang gửi | Nút "Đang dời…" và khoá; không gửi hai lần khi bấm đúp / nhấn Enter hai lần | `W/components/move-booking-dialog.test.tsx` | Pass |
| TC-158 | Unit | AC-02.1, 4 trạng thái | Danh sách giờ: đang tải → skeleton lưới nút; lỗi → `SectionError` + "Thử lại"; rỗng → "Không có sân cùng môn đang hoạt động" / "Ngày này không còn giờ trống, hãy chọn ngày khác"; có dữ liệu | Đủ 4 trạng thái, tiếng Việt, không mã HTTP | `W/components/move-booking-dialog.test.tsx` | Pass |
| TC-159 | Unit | AC-02.3 | Viewport 375px | Hiện `Sheet` từ dưới toàn chiều rộng (≥ 640px là `Dialog`); mỗi nút giờ có chiều cao ≥ 44px (`TOUCH_TARGET`); không cuộn ngang | `W/components/move-booking-dialog.test.tsx` | Pass |
| TC-160 | Unit | AC-02.4 | Dùng bàn phím: mở hộp, Tab qua ngày / sân / nhóm radio giờ (mũi tên chọn), Enter xác nhận, `Esc` đóng | Focus vào ô "Ngày" khi mở; `Esc` đóng và focus về nút "Dời đơn"; `role="radiogroup"`; kết quả (thành công / lỗi) đọc qua `aria-live`; input có `label` | `W/components/move-booking-dialog.test.tsx` | Pass |
| TC-161 | Unit | AC-01.7, AC-05.3 | Bảng chi tiết: `movable=false` (đã check-in / đã bắt đầu / demo đơn ngoài seed) | Nút "Dời đơn" **ẩn**; `movable=true` → hiện; chi tiết hiện dòng lịch sử dời (TC-132) | `W/components/booking-detail-sheet.test.tsx` | Pass |
| TC-162 | Unit | AC-04.2 | Thẻ đơn ở `/account/bookings` có `rescheduledFrom` | Dòng "Sân đã đổi lịch đơn này (trước: Sân 1 · 09/12/2026 18:00 – 19:30)" (múi giờ VN); đơn không dời → không có dòng | `web/src/features/bookings/booking-card.test.tsx` | Pass |
| TC-163 | Unit | Quy tắc frontend | Toàn bộ chuỗi mới (toast, hộp, lỗi, lịch sử) | Ngày `dd/MM/yyyy`, giờ 24h, tiền `330.000 ₫` đều qua `web/src/lib/format.ts` (không format rải rác); không hiện mã HTTP / lỗi kỹ thuật | `W/move.test.ts` (kèm quét `grep` trong CI nếu có) | Pass |

### 15. E2E (Playwright – `web/e2e/admin-calendar-dnd.spec.ts`)

Chạy ở viewport 1280 (kéo thả) và 375 (hộp). Seed sạch trước mỗi spec.

| Mã | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-164 | E2E | AC-01.1, AC-01.2, AC-03.1 | Admin (không demo) mở `/admin/calendar`, kéo khối #123 sang ô Sân 2 – Thứ Năm; bấm "Hoàn tác" trong toast | Khối ở ô mới + toast; hoàn tác → khối về ô cũ, giá cũ; lịch tải lại | `web/e2e/admin-calendar-dnd.spec.ts` | Chờ CI (E2E) |
| TC-165 | E2E | AC-01.3 | Kéo sang Thứ Bảy (giá khác) | Hộp xác nhận "Giá: … → …"; "Thôi" → khối về chỗ cũ, không gửi request; lặp lại, "Dời đơn" → thành công | `web/e2e/admin-calendar-dnd.spec.ts` | Chờ CI (E2E) |
| TC-166 | E2E | AC-01.5 | Kéo vào khung đã có đơn khác | Toast "Khung giờ mới đã có đơn khác, vui lòng chọn giờ khác"; khối về chỗ cũ | `web/e2e/admin-calendar-dnd.spec.ts` | Chờ CI (E2E) |
| TC-167 | E2E | AC-01.7 | Mở đơn `CHECKED_IN` / đã bắt đầu | Không có tay kéo, không kéo được; bấm vẫn mở chi tiết; không có nút "Dời đơn" | `web/e2e/admin-calendar-dnd.spec.ts` | Chờ CI (E2E) |
| TC-168 | E2E | AC-01.8, Q9 | Mở lịch ở 2 tab (2 Quản lý); tab 1 dời #123; tab 2 (chưa tải lại) kéo #123 | Tab 2 nhận "Đơn vừa được thay đổi, lịch đã được tải lại" và lịch tự tải lại | `web/e2e/admin-calendar-dnd.spec.ts` | Chờ CI (E2E) |
| TC-169 | E2E | AC-02.1 – AC-02.3 | Viewport 375px: mở chi tiết #123 → "Dời đơn" → chọn Sân 2, 10/12, `19:00` → "Dời đơn" | Không có kéo thả; hộp là Sheet; giá hiển thị; thành công + toast "Hoàn tác" | `web/e2e/admin-calendar-dnd.spec.ts` | Chờ CI (E2E) |
| TC-170 | E2E | AC-02.4 | Chỉ dùng bàn phím: Tab tới khối đơn, Enter mở chi tiết, Tab tới "Dời đơn", chọn và xác nhận, `Esc` | Hoàn tất không cần chuột; focus trở về nút "Dời đơn" | `web/e2e/admin-calendar-dnd.spec.ts` | Chờ CI (E2E) |
| TC-171 | E2E | AC-05.3 | Đăng nhập `admin@demo.local` (demo): kéo đơn `customer@demo.local` → OK; mở đơn khách ngoài seed | Đơn seed dời / hoàn tác được; đơn khác: không kéo được, không có nút "Dời đơn"; liên hệ khách vẫn che | `web/e2e/admin-calendar-dnd.spec.ts` | Chờ CI (E2E) |
| TC-172 | E2E | AC-05.2 | Đăng nhập Khách / Nhân viên vào `/admin/calendar`; gọi `request.post` tới `/move` | Trang "Không có quyền"; API 403 | `web/e2e/admin-calendar-dnd.spec.ts` | Chờ CI (E2E) |
| TC-173 | E2E | AC-04.2, AC-05.1 | Sau khi dời (không hoàn tác), đăng nhập chủ đơn → `/account/bookings`; Admin mở chi tiết | Khách thấy lịch mới + ghi chú "Sân đã đổi lịch đơn này (trước: …)"; chi tiết Admin có dòng lịch sử "Dời lúc … bởi Quản lý …" | `web/e2e/admin-calendar-dnd.spec.ts` | Chờ CI (E2E) |

### 16. Thủ công (chờ nghiệm thu)

| Mã | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-174 | Thủ công | AC-01.1 | Dùng chuột thật kéo khối đơn ở ≥ 1024px | Khối gốc mờ (opacity); ô đang trỏ có viền; ô cấm hiện con trỏ cấm, không tô; bản sao (`DragOverlay`) bám con trỏ; thả mượt | Thủ công | Thủ công – chờ nghiệm thu |
| TC-175 | Thủ công | AC-02.3, 375px / 1024px | Mở `/admin/calendar` ở 375px, 768px, 1023px, 1024px, 1440px | ≥ 1024px: có kéo thả; < 1024px: không kéo thả, lưới cuộn ngang bình thường, "Dời đơn" dùng được; hộp 375px không tràn, vùng bấm ≥ 44px; mốc 1023 → 1024 chuyển đúng | Thủ công | Thủ công – chờ nghiệm thu |
| TC-176 | Thủ công | AC-02.4 | Dùng NVDA (hoặc VoiceOver) với hộp "Dời đơn" | Đọc được nhãn ô, trạng thái giờ ("Đã có đơn"), kết quả thành công / lỗi qua `aria-live`; khối đơn đọc hướng dẫn "Nhấn Enter…" | Thủ công | Thủ công – chờ nghiệm thu |
| TC-177 | Thủ công | AC-03.1 | Dời xong, theo dõi toast | Toast tồn tại ~15 s và tự ẩn; bấm "Hoàn tác" ở giây ~14 vẫn hoạt động; sau khi ẩn không còn nút | Thủ công | Thủ công – chờ nghiệm thu |
| TC-178 | Thủ công | AC-04.1, TL-5 | Cấu hình SMTP dev (hộp thư thử); dời đơn, chờ ~45 s, mở thư | Thư "Đơn #… đã đổi lịch" hiển thị đúng trên máy tính và điện thoại, có **mã QR mới** quét được ở màn nhân viên; không có tên khách | Thủ công | Thủ công – chờ nghiệm thu |
| TC-179 | Thủ công | AC-01.x, AC-03.x | Postman (`docs/api/`): thư mục Admin → Bookings: "Move options", "Dời đơn", "Hoàn tác dời" với `admin@demo.local` / `Demo@12345` (đơn của `customer@demo.local` sau `npm run db:seed`) | 3 request mới có trong collection; chạy theo thứ tự trả 200; các ví dụ lỗi 409 / 422 / 429 có trong collection | Thủ công | Thủ công – chờ nghiệm thu |
| TC-180 | Thủ công | BR-13 | Dời đơn #123 đang gắn công việc Kanban | Công việc **không** tự đổi; ghi trong hướng dẫn nghiệm thu | Thủ công | Thủ công – chờ nghiệm thu |
| TC-181 | Thủ công | Accessibility | Kiểm tra độ tương phản, focus ring, nhãn nút, `prefers-reduced-motion` (bật trong hệ điều hành) | Đạt WCAG AA; focus nhìn thấy; không hiệu ứng chuyển động khi bật reduced-motion | Thủ công | Thủ công – chờ nghiệm thu |
| TC-182 | Thủ công | Múi giờ VN | Đổi múi giờ hệ điều hành của máy sang UTC / `America/Los_Angeles`, mở lịch, dời và đọc toast, hộp, lịch sử, email | Mọi giờ vẫn là giờ Việt Nam, ngày đúng | Thủ công | Thủ công – chờ nghiệm thu |
| TC-183 | Thủ công | Quy trình | `cd api && npm run lint && npm run typecheck && npm test` và `cd web && npm run lint && npm run build` | Tất cả pass; có Postman cập nhật; không `any` | Thủ công | Thủ công – chờ nghiệm thu |

### 17. Sửa sau review (email, hàng đợi, lịch sử RESTRICT, "Buổi k/n", hàm thuần)

| ID | Loại | Ràng buộc | Bước | Kết quả mong đợi | File test | Trạng thái |
| --- | --- | --- | --- | --- | --- | --- |
| TC-184 | Unit | TB-1 | Hai hẹn giờ cùng khoá đơn (45 s) | Chỉ còn 1 hẹn; hẹn cũ không chạy, hẹn mới chạy đúng 1 lần | `notifications/delayed.test.ts` | Pass |
| TC-185 | Unit | TB-1 | Dời lại cùng một đơn 180 lần với cùng Quản lý | `delayedCount` = 1, không chạm hạn mức Quản lý | `notifications/delayed.test.ts` | Pass |
| TC-186 | Unit | TB-1 | Một Quản lý hẹn 61 đơn khác nhau; Quản lý khác hẹn 1 | Hẹn 61 bị bỏ, `logger.warn` có `reason=owner_limit`, không ném lỗi; Quản lý khác vẫn hẹn được | `notifications/delayed.test.ts` | Pass |
| TC-187 | Unit | TB-1 | Hẹn chạy xong rồi hẹn lại | Trả chỗ cho Quản lý (hẹn mới `scheduled`) | `notifications/delayed.test.ts` | Pass |
| TC-188 | Integration | AC-04.1, BR-12 | Dời #123 lúc t=0 rồi dời lần 2 lúc t=35 s (giữa hạn hoàn tác 30 s và hạn gửi thư 45 s); chạy hết hẹn giờ; chạy riêng hẹn của dòng sau | Đúng **1** thư, "Lịch cũ" = chỗ ban đầu (Sân 1, 09/12), "Lịch mới" = Sân 5; cả 2 dòng `notified_at` khác null; hẹn của dòng đầu chạy muộn không gửi thêm | `N/rescheduleEmail.int.test.ts` | Viết xong, chưa chạy (chờ reset DB test) |
| TC-189 | Integration | Bảo mật T-1 | Quản lý demo hoàn tác đơn khách ngoài seed với moveId có thật và moveId không tồn tại; đơn không tồn tại | Hai trường hợp đầu cùng 403 `DEMO_ACCOUNT_READONLY` (không dò được moveId); đơn không tồn tại → 404 | `admin-bookings/adminMove.demo.int.test.ts` | Viết xong, chưa chạy (chờ reset DB test) |
| TC-190 | Unit | Hàm thuần | `slotStartsFor` với 06:00–22:00 (đơn 90 phút), giờ mở 06:10, đơn dài hơn giờ mở | 30 mốc 06:00…20:30; làm tròn lên bước 30; rỗng khi không vừa | `bookings/booking.move.rules.test.ts` | Pass |
| TC-191 | Unit | Hàm thuần | `slotStatus`: đúng chỗ hiện tại, cùng giờ sân khác, giờ <= bây giờ, trùng đơn khác, sát nhau | CURRENT > PAST > BUSY > FREE; sát nhau (start = otherEnd) là FREE | `bookings/booking.move.rules.test.ts` | Pass |
| TC-192 | Integration | ADR-0021 | Đọc `information_schema` của `booking_moves`; xoá đơn đã dời bằng `prisma.booking.delete`; rồi `deleteBookings` | DELETE_RULE = RESTRICT; có cột `notified_at`; xoá trực tiếp bị từ chối, lịch sử còn nguyên; `deleteBookings` xoá cả hai | `bookings/booking.move.lock.int.test.ts` | Viết xong, chưa chạy (chờ reset DB test) |
| TC-193 | Integration | TL-6 | Chuỗi 4 tuần, buổi 2 (14/12) dời về hôm nay sang Sân 2; đọc `/api/admin/bookings`, `/api/staff/venues/:slug/schedule`, `/api/me/recurring-bookings/:id` | Buổi đó vẫn "Buổi 2/4" ở cả 3 nơi (không phải 1/4); các số buổi của chuỗi là 1, 2, 3, 4 | `bookings/booking.move.me.int.test.ts` | Viết xong, chưa chạy (chờ reset DB test) |
| TC-194 | Unit | BR-12 | `rescheduleGroup` với dòng đã đánh dấu `notifiedAt`, cách 35 giây, cách rất xa | Nhóm = các dòng sau dòng đã xử lý gần nhất; không đo thời gian; không còn dòng → null | `bookings/booking.move.view.test.ts` | Pass |

## Bảng truy vết: tiêu chí chấp nhận → test case

| Tiêu chí | Test case |
| --- | --- |
| AC-01.1 (kéo thả sang ô khác) | TC-001, TC-122, TC-128, TC-129, TC-138, TC-164, TC-174 |
| AC-01.2 (giá bằng → gửi ngay, toast, tóm tắt) | TC-002, TC-130, TC-133, TC-139, TC-144, TC-164 |
| AC-01.3 (giá khác → hộp xác nhận) | TC-004, TC-005, TC-130, TC-140, TC-165 |
| AC-01.4 (thả đúng ô cũ / ngoài bảng) | TC-021, TC-045, TC-129, TC-137 |
| AC-01.5 (trùng giờ) | TC-011, TC-013, TC-014, TC-131, TC-141, TC-143, TC-166 |
| AC-01.6 (dữ liệu sai: giờ mở cửa, ngừng, thiếu giá, khác môn, quá khứ) | TC-022 – TC-028, TC-034, TC-042 – TC-044, TC-131, TC-138, TC-142, TC-143 |
| AC-01.7 (không dời được) | TC-015 – TC-017, TC-041, TC-055, TC-121, TC-122, TC-145, TC-161, TC-167 |
| AC-01.8 (đơn vừa bị đổi) | TC-018 – TC-020, TC-033, TC-136, TC-143, TC-168 |
| AC-01.9 (đồng thời) | TC-085 – TC-092, TC-096, TC-097 |
| AC-02.1 (hộp "Dời đơn": mặc định, giờ 30', Trống / Đã có đơn) | TC-049 – TC-051, TC-056, TC-152, TC-153, TC-158, TC-169 |
| AC-02.2 (tóm tắt giá, nút khoá khi chưa đổi) | TC-003, TC-052, TC-154 |
| AC-02.3 (< 1024px không kéo thả, 375px) | TC-147, TC-159, TC-169, TC-175 |
| AC-02.4 (bàn phím, a11y, aria-live) | TC-148, TC-160, TC-170, TC-176, TC-181 |
| AC-02.5 (lỗi trong hộp, PRICE_CHANGED, đang gửi) | TC-004, TC-131, TC-155 – TC-157 |
| AC-03.1 (hoàn tác về sân, giờ, giá cũ; không email) | TC-059, TC-060, TC-109, TC-133, TC-135, TC-164, TC-177 |
| AC-03.2 (khung cũ bị chiếm) | TC-067, TC-093, TC-131, TC-135 |
| AC-03.3 (không còn hoàn tác được) | TC-061 – TC-066, TC-068, TC-069, TC-134, TC-135 |
| AC-03.4 (chỉ lần gần nhất, không làm lại) | TC-059, TC-063, TC-064, TC-094, TC-095, TC-135 |
| AC-04.1 (email đổi lịch: 1 thư, gộp, kèm QR mới) | TC-105 – TC-111, TC-117 – TC-119, TC-178 |
| AC-04.2 (Đơn của tôi: ghi chú, QR mới) | TC-124, TC-125, TC-127, TC-162, TC-173 |
| AC-04.3 (lỗi SMTP, demo.local) | TC-112, TC-113 |
| AC-05.1 (lịch sử dời / hoàn tác) | TC-048, TC-120, TC-132, TC-161, TC-173 |
| AC-05.2 (quyền 401 / 403) | TC-071 – TC-074, TC-172 |
| AC-05.3 (tài khoản demo) | TC-032, TC-075 – TC-077, TC-121, TC-161, TC-171 |
| AC-05.4 (rate limit 61 / 15 phút) | TC-078 – TC-080 |

**Quy tắc nghiệp vụ không gắn trực tiếp vào một AC:** BR-01 (TC-007, TC-016, TC-041) · BR-02 (TC-008) · BR-03 (TC-012, TC-049, TC-058) · BR-04 (TC-025 – TC-027, TC-043, TC-044) · BR-05 (TC-003, TC-014) · BR-06 (TC-004 – TC-006, TC-052) · BR-07 (TC-084 – TC-088, TC-035) · BR-08 thứ tự mã lỗi (TC-031 – TC-034, TC-042) · BR-09 (TC-036 – TC-040) · BR-10 (TC-059 – TC-070) · BR-11 (TC-002, TC-046 – TC-048, TC-083) · BR-12 (TC-105 – TC-119, TC-184 – TC-188, TC-194) · BR-13 (TC-009, TC-010, TC-098 – TC-104, TC-127, TC-180) · BR-14 (TC-074 – TC-080) · BR-15 (TC-104, TC-144, TC-147, TC-149, TC-151) · TL-1 (TC-022) · TL-2 (TC-021) · TL-3 (TC-068) · TL-4 (TC-105, TC-115, TC-117) · TL-5 (TC-107, TC-178) · TL-6 (TC-046, TC-126, TC-193) · TL-8 (TC-056).

## Câu hỏi cho BA

Không có câu hỏi chặn việc viết code. Ba điểm sau là chỗ tài liệu chưa nói rõ; nếu không nhận được trả lời, QA dùng **đề xuất** để viết kỳ vọng của test:

- [ ] **Q-QA-1 – Request lỗi có tính vào hạn mức 60 / 15 phút không?** BR-14 viết "đếm mọi kết quả" nhưng limiter chạy **trước** `validate` nên request 400 (body sai) cũng tính. Đề xuất: chấp nhận (giống `cancelLimiter`); TC-079 kiểm 409 / 422 có tính, và ghi nhận 400 cũng tính.
- [ ] **Q-QA-2 – Thông báo cho `NO_CHANGE`.** AC-01.4 nói thả đúng ô cũ thì không gửi gì (web chặn), còn TL-2 trả 422 `NO_CHANGE` "Đơn đã ở đúng sân và giờ này" khi gọi thẳng API; bảng thông báo của requirements chưa có dòng này. Đề xuất: thêm vào bảng thông báo; TC-021 / TC-131 kiểm đúng câu của design.
- [ ] **Q-QA-3 – `move-options?courtId=` là sân ngoài cụm / khác môn / ngừng.** Design chỉ nói "lọc theo sân". Đề xuất: trả `courts: []` (không lộ sân của cụm khác, không 4xx) để web xử lý như trạng thái rỗng; TC-058 kiểm theo đề xuất này.

## Bug

Không có bug mới. Ghi chú:

- **Thấp (ngoài phạm vi, không phải lỗi của chức năng này):** `web/src/features/guided-tours/components/tour-runner.test.tsx` ("focus trap", dòng ~434) fail 1 lần trong lần chạy toàn bộ web (máy đang chạy song song bộ test api nên tải cao); chạy riêng 35/35 pass. Test phụ thuộc focus / thời gian, nên coi là ngẫu nhiên; cần theo dõi nếu CI cũng fail.
- TC-J16 (nhập Excel) từng fail ở lần chạy BE: lần chạy lại toàn bộ api không còn fail.

## Kết quả lệnh

Chạy ngày 2026-12-09 (MySQL 3307, không Docker):

```
api:  npm run lint          -> pass (0 lỗi)
api:  npm run typecheck     -> pass (tsc + tsconfig.test.json)
api:  npm test              -> 261 file pass; 4291 test pass, 2 skip, 0 fail (686 s)
web:  npm run lint          -> pass
web:  npx tsc --noEmit      -> pass
web:  npx vitest run        -> 281/282 file; 3943/3944 pass; 1 fail ngẫu nhiên ngoài phạm vi (tour-runner), chạy riêng 35/35 pass
web:  SITE_URL=http://localhost:3000 npm run build -> pass
Đồng thời bắt buộc (adminMove.concurrency.int.test.ts, TC-085..TC-097), chạy 3 lần liên tiếp -> 13/13 pass cả 3 lần
Migration (số liệu TRƯỚC khi sửa review, đã lỗi thời): migration cascade `20261209031015_booking_moves_cascade` đã bị bỏ, `20261209030355_booking_moves` thêm cột `notified_at`; DB test cần dựng lại, xem mục 17
docs/api/openapi.json, sports-facility.postman_collection.json, sfm-local.postman_environment.json -> JSON hợp lệ; openapi có 3 đường dẫn move-options / move / move/undo; Postman có thư mục "Quản lý – Dời đơn trên lịch" (14 request)
```

Hạn chế đã biết:
- E2E `web/e2e/admin-calendar-dnd.spec.ts` (TC-104, TC-164..TC-173) chỉ chạy được trên CI (cần E2E_DATABASE_URL); trên máy chỉ kiểm tsc + lint.
- Migration kiểm trên DB test hiện có (đã áp đủ, status sạch), chưa dựng DB trống riêng vì không có quyền tạo database / không đọc `.env`.
- TC-183 (quy trình): các lệnh đã chạy ở trên, giữ "chờ nghiệm thu" để chủ dự án xác nhận.
