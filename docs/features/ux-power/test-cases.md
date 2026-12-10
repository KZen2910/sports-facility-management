# Test case: Ctrl+K, hoàn tác, chuyển trang mượt

- **Slug:** `ux-power`
- **Yêu cầu:** [requirements.md](requirements.md) · **Thiết kế:** [design.md](design.md) · **ADR:** [ADR-0022](../../adr/0022-lich-su-trang-thai-don-va-hoan-tac-huy-check-in.md)
- **Lần chạy gần nhất:** 2026-12-10, PR-3 (chỉ `web/`, api không đổi nên không chạy): web lint, tsc, vitest 4182 pass (308 file), build OK, eslint e2e OK; TC-187..194 Đạt tự động, E2E TC-195..198 chờ CI (đã bổ sung kiểm skeleton, animation rỗng, gõ chen), TC-199, 200, 209 thủ công chờ nghiệm thu; không có bug. Trước đó: 2026-12-10, PR-2: API lint + typecheck OK, vitest 4521 pass, 2 skip (lần chạy đầu có 153 test fail ở 19 file do tranh chấp DB / máy bận, chạy lại cả bộ pass 285/285 file); web lint, tsc, vitest 4143 pass (304 file), build OK, eslint e2e OK; E2E (TC-184..186) và Storybook a11y (TC-175) chờ CI. Trước đó 2026-12-09, PR-1 pass

## Quy ước

- **Khi requirements và design lệch nhau, theo design (TL đã chốt):** TL-3 khách hoàn tác buổi của chuỗi còn kiểm `RECURRING_VENUE_LIMIT_REACHED` (1 chuỗi hoạt động / cụm); TL-4 Quản lý hoàn tác cho khách đã bị ngừng → 422 `UNDO_NOT_AVAILABLE`; TL-5 hàng đợi hẹn giờ đầy thì **gửi email huỷ ngay** (`onFull: "sendNow"`), không bỏ thư; TL-2 huỷ chuỗi / ngừng khách **không** ghi lịch sử; TL-6 khách hoàn tác không có limiter riêng; TL-8 cụm sân lọc bỏ dấu trong bộ nhớ; TL-9 Nhân viên thấy SĐT khách (đã che nếu demo); TL-10 `sectionKey` = 2 đoạn đầu đường dẫn; cụm không còn được gán → **404 `NOT_FOUND`** (AC-04.4 chấp nhận cả 422 / 404, theo design là 404). Mã đơn hiển thị theo design: `#000123` (`formatBookingCode`), không phải `#123` trong ví dụ requirements.
- **Loại:** Unit (không cần MySQL) · Integration (Vitest + Supertest + MySQL thật) · Component (Vitest + React Testing Library + MSW) · Static (đọc mã nguồn / CSS / schema) · E2E (Playwright, `web/e2e/`) · Thủ công.
- **Đường dẫn rút gọn** (cột "File test"): `B/` = `api/src/modules/bookings/`, `A/` = `api/src/modules/admin-bookings/`, `M/` = `api/src/modules/me/`, `S/` = `api/src/modules/staff/`, `N/` = `api/src/modules/notifications/`, `P/` = `api/src/modules/people/`, `R/` = `api/src/modules/recurring/`, `Q/` = `api/src/modules/quick-search/` (mới), `L/` = `api/src/lib/`, `WA/` = `web/src/features/admin-bookings/`, `WS/` = `web/src/features/staff-schedule/`, `WC/` = `web/src/features/check-in/`, `WM/` = `web/src/features/my-bookings/`, `WB/` = `web/src/features/booking-status/` (mới), `WQ/` = `web/src/features/quick-search/` (mới), `WL/` = `web/src/components/layout/`, `E/` = `web/e2e/`. Tên file là **dự kiến**; developer có thể gộp / tách nhưng phải giữ phạm vi.
- **Cột PR:** PR-1 = cập nhật lạc quan + hoàn tác huỷ / check-in; PR-2 = Ctrl+K + `GET /api/quick-search`; PR-3 = View Transitions (Q11). Mỗi PR chỉ phải pass TC của PR đó (và mọi test cũ).
- **Dữ liệu chung:** theo ví dụ requirements: hôm nay Thứ Tư 09/12/2026 `10:00` giờ VN (`vi.setSystemTime`); đơn #123 của khách An (`0901 234 567`): Sân 1 "CLB Pickleball Sao Mai", Thứ Bảy 12/12 `18:00 – 19:30`, `270.000 ₫`, `CONFIRMED`; `staff@demo.local` được gán Ánh Dương, Sao Mai, Đêm Xanh (không gán Bình Minh).
- **Bất biến kiểm sau MỌI test tích hợp ghi dữ liệu:** helper `expectNoOverlap()` (trên mỗi sân không có 2 đơn chưa huỷ chồng giờ `start < otherEnd && end > otherStart`); mọi lỗi → `bookings` và `booking_status_events` **không đổi** (rollback); `total_price` không đổi sau huỷ + hoàn tác.
- **Chạy nhóm có ngày / giờ với cả `TZ=UTC` và `TZ=Asia/Ho_Chi_Minh`.** Test đồng thời chạy lặp ×20 và kiểm `getDeadlockRetryCount() === 0`.
- **Test cũ phải pass không sửa kỳ vọng:** `A/adminBookings.cancel|concurrency|demo|rateLimit`, `A/adminRecurring.cancel`, `M/me.*`, `R/recurring.cancel`, `B/booking.cancel.rules`, `B/booking.move.*`, `S/staff.checkin|rateLimit`, `N/notifications.*`, `N/rescheduleEmail`, `P/people.*`.

## Danh sách test case

**Tổng: 209 test case.** Theo loại: Integration 120, Static 9, Unit 17, E2E 11, Component 39, Thủ công 13. Theo PR: PR-1 137, PR-2 57, PR-3 15.


### 1. Hoàn tác huỷ hộ (Quản lý) – API

| Mã | PR | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TC-001 | PR-1 | Integration | AC-03.1, BR-12, BR-16 | Admin POST `/api/admin/bookings/123/cancel` kèm lý do | 200, `status=CANCELLED`, `undo.eventId`, `undo.undoUntil = createdAt + 15 000 ms`, `meta.serverTime` (ISO UTC); `booking_status_events` đúng 1 dòng `CANCEL`, `from=CONFIRMED`, `to=CANCELLED`, `actor_role=ADMIN`, `reason` đã chuẩn hoá; `cancelled_at` = `created_at` của sự kiện (cùng mili giây) | `A/adminBookings.undo.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-002 | PR-1 | Integration | AC-03.1, BR-13 | Huỷ đơn `PENDING` rồi đọc lịch sử | `from_status=PENDING` | `A/adminBookings.undo.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-003 | PR-1 | Integration | AC-03.2, BR-13 | Huỷ #123 rồi POST `/cancel/undo` `{eventId}` ngay | 200, `status=CONFIRMED`; `cancelled_at`, `cancelled_by`, `cancel_reason`, `cancelled_by_id` = NULL; `total_price`, `court_id`, `start_at`, `end_at` không đổi; thêm dòng `UNCANCEL` (`CANCELLED → CONFIRMED`); response **không** có `undo`; dòng `CANCEL` (lý do, người huỷ) vẫn còn | `A/adminBookings.undo.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-004 | PR-1 | Integration | AC-03.2, BR-13 | Đơn gốc `PENDING`, huỷ rồi hoàn tác | Về `PENDING` (không ép `CONFIRMED`) | `A/adminBookings.undo.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-005 | PR-1 | Integration | BR-13, BR-20 | Hoàn tác đơn có `total_price = 270000` | Giá vẫn `"270000"` (Decimal, không phần lẻ, không số thực); không tính lại giá theo bảng giá hiện hành (đổi bảng giá giữa chừng vẫn 270000) | `A/adminBookings.undo.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-006 | PR-1 | Integration | AC-03.5, BR-13 | Hoàn tác đúng 30 000 ms sau huỷ, rồi ở 30 001 ms (`vi.setSystemTime`) | 30 000 ms: 200; 30 001 ms: 422 `UNDO_NOT_AVAILABLE`, đơn vẫn `CANCELLED`, không có dòng `UNCANCEL` | `A/adminBookings.undo.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-007 | PR-1 | Integration | AC-03.5, BR-13 | Quản lý B hoàn tác sự kiện huỷ của Quản lý A | 422 `UNDO_NOT_AVAILABLE`; đơn vẫn `CANCELLED` | `A/adminBookings.undo.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-008 | PR-1 | Integration | AC-03.5, BR-13 | Đơn bắt đầu 10:00:10, huỷ lúc 10:00:00, hoàn tác lúc 10:00:20 | 422 `UNDO_NOT_AVAILABLE` (đã qua giờ bắt đầu) | `A/adminBookings.undo.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-009 | PR-1 | Integration | BR-13, TL-1 | Huỷ → hoàn tác → huỷ lại; gọi hoàn tác bằng `eventId` của lần huỷ đầu | 422 (không phải sự kiện mới nhất); hoàn tác bằng `eventId` lần huỷ sau: 200; lịch sử 4 dòng đúng thứ tự `CANCEL, UNCANCEL, CANCEL, UNCANCEL` | `A/adminBookings.undo.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-010 | PR-1 | Integration | BR-13, 2.2 | Gọi hoàn tác với `eventId` thuộc đơn khác, `eventId` loại `CHECK_IN`, `eventId` không tồn tại, đơn không tồn tại | Cả 4 trường hợp 404 `NOT_FOUND` (không phân biệt, không lộ đơn khác) | `A/adminBookings.undo.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-011 | PR-1 | Integration | BR-13 | Gọi hoàn tác hai lần liên tiếp cùng `eventId` | Lần 1: 200; lần 2: 422 `UNDO_NOT_AVAILABLE`; đúng 1 dòng `UNCANCEL` | `A/adminBookings.undo.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-012 | PR-1 | Integration | TL-4, BR-13 | Khách bị ngừng (`is_active=false`) sau khi Quản lý huỷ đơn; Quản lý hoàn tác | 422 `UNDO_NOT_AVAILABLE`; đơn vẫn `CANCELLED` | `A/adminBookings.undo.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-013 | PR-1 | Integration | BR-13 | Khách đang có 10 đơn sắp tới và 3 chuỗi hoạt động; Quản lý hoàn tác huỷ một đơn của khách | 200 (Quản lý không bị hạn mức của khách) | `A/adminBookings.undo.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-014 | PR-1 | Integration | BR-13, TL-3 (bước 22) | Sau khi huỷ: sân bị ngừng hoạt động / cụm ngừng / bảng giá bị xoá; hoàn tác | 200 (không kiểm lại sân, cụm, giờ mở cửa, bảng giá – trả về trạng thái 30 giây trước) | `A/adminBookings.undo.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-015 | PR-1 | Integration | AC-03.4, BR-13 | Sau khi huỷ #123, khách khác đặt đúng Sân 1 `18:00 – 19:30` ngày 12/12; hoàn tác | 409 `BOOKING_CONFLICT` "Không hoàn tác được: khung giờ này vừa có người đặt"; #123 vẫn `CANCELLED`; không có dòng `UNCANCEL`; chỉ 1 đơn giữ chỗ trong khung | `A/adminBookings.undo.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-016 | PR-1 | Integration | AC-03.4, BR-13 (biên mép) | Đơn chiếm khung: A) `16:30 – 18:00` (chạm đầu); B) `19:30 – 21:00` (chạm cuối); C) `17:30 – 18:30` (lấn); D) `18:00 – 19:30` nhưng ở **Sân 2** | A, B, D: hoàn tác 200 (không trùng); C: 409 `BOOKING_CONFLICT` | `A/adminBookings.undo.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-017 | PR-1 | Integration | BR-13, nghiệp vụ | Khung bị chiếm bởi một đơn khác đã `CANCELLED` | 200 (đơn huỷ không tính là trùng) | `A/adminBookings.undo.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-018 | PR-1 | Integration | 2.2 (thứ tự lỗi) | (a) khung bị chiếm **và** quá 30 s; (b) khung bị chiếm và khách đủ 10 đơn (khách hoàn tác); (c) demo bị chặn **và** quá 30 s | (a) 422 `UNDO_NOT_AVAILABLE` trước 409; (b) 409 trước 422 hạn mức; (c) 403 `DEMO_ACCOUNT_READONLY` trước 422 | `B/booking.undo.cancel.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-019 | PR-1 | Integration | BR-13, bảo mật | Body hoàn tác: thiếu `eventId`, `"abc"`, `0`, `-1`, `1.5`, mảng; `:id` = `"abc"`; thêm trường lạ `status`, `userId`, `fromStatus` | Các trường sai: 400 `BAD_REQUEST`; trường lạ bị bỏ, trạng thái đích lấy từ dòng lịch sử trong DB (không từ body) | `A/adminBookings.undo.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-020 | PR-1 | Integration | BR-11, BR-16 | Mỗi lỗi ở các TC trên (404 / 409 / 422) | `bookings` và `booking_status_events` không đổi (rollback) | `B/booking.undo.cancel.int.test.ts` | Đạt – tự động (2026-12-09) |

### 2. Huỷ một đơn – lõi `cancelOne` đổi sang transaction ngắn, lịch sử trạng thái

| Mã | PR | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TC-021 | PR-1 | Integration | BR-16, TL-12 | Chạy lại toàn bộ test huỷ cũ (admin, khách, chuỗi, concurrency) | Pass, không sửa kỳ vọng | `A/adminBookings.cancel.int.test.ts`, `A/adminBookings.concurrency.int.test.ts`, `M/me.concurrency.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-022 | PR-1 | Integration | BR-16, ADR-0009 | Hai huỷ song song (`Promise.all`) cùng đơn | 1 × 200, 1 × 409 `BOOKING_ALREADY_CANCELLED`; đúng 1 dòng `CANCEL`; 0 lần thử lại deadlock | `B/booking.undo.concurrency.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-023 | PR-1 | Integration | AC-03.3, BR-16 | Huỷ lỗi: đơn đã huỷ (409), đơn không huỷ được (422 `BOOKING_NOT_CANCELLABLE`), không có đơn (404) | Mã lỗi đúng; **không** có dòng `booking_status_events` | `A/adminBookings.undo.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-024 | PR-1 | Integration | US-05, BR-16 | Khách huỷ đơn của mình (≥ 24 giờ) | 200 có `undo` + `meta.serverTime`; dòng `CANCEL` có `actor_role=CUSTOMER`, `reason` NULL | `M/me.undo.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-025 | PR-1 | Integration | AC-03.6, BR-12, TL-2 | Huỷ phần còn lại của chuỗi (admin và khách); ngừng khách kèm huỷ đơn | Response **không** có `undo`; **không** ghi `booking_status_events`; không có API hoàn tác dùng được cho các đơn đó | `A/adminRecurring.cancel.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-026 | PR-1 | Integration | BR-16 | Lý do huỷ có khoảng trắng thừa / 300 ký tự / 301 ký tự | Lưu chuẩn hoá vào `reason`; 301 ký tự → 400 | `A/adminBookings.undo.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-027 | PR-1 | Static | BR-16, ADR-0012, ADR-0022 | Đọc `information_schema` | `booking_status_events` chỉ có khoá ngoại `booking_id → bookings`; **không** có FK `actor_id → users`; có index `(booking_id, id)`; `created_at`, `notified_at` là `datetime(3)` | `B/booking.status.events.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-028 | PR-1 | Integration | BR-16 | Chạy `seedCleanup` khi bảng `booking_status_events` có dữ liệu | Xoá sạch không lỗi khoá ngoại (xoá bảng mới trước `bookings`) | `B/booking.status.events.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-029 | PR-1 | Integration | BR-16, AC-03.2 | Đơn có cả lịch sử dời (`booking_moves`) lẫn huỷ / hoàn tác | Hai bảng độc lập: hoàn tác dời của bước 22 không bị ảnh hưởng bởi `booking_status_events` và ngược lại | `B/booking.status.events.int.test.ts` | Đạt – tự động (2026-12-09) |

### 3. Khách hoàn tác huỷ + hạn mức

| Mã | PR | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TC-030 | PR-1 | Integration | AC-05.1, AC-05.2 | Khách huỷ rồi POST `/api/me/bookings/123/cancel/undo` | 200 về trạng thái cũ; `GET /api/me/bookings` thấy đơn ở "Sắp tới"; giá không đổi | `M/me.undo.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-031 | PR-1 | Integration | AC-05.3, BR-13 (biên) | Khách huỷ đơn, rồi đặt thêm: (a) vừa đủ 9 đơn khác; (b) 10 đơn khác; hoàn tác | (a) 200 (thành đúng 10); (b) 422 `BOOKING_LIMIT_REACHED`, đơn vẫn `CANCELLED` | `M/me.undo.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-032 | PR-1 | Integration | AC-05.3, BR-13 | Buổi của chuỗi mà chuỗi còn buổi giữ chỗ khác (`end_at > now`); khách đã đủ 3 chuỗi | 200 (chuỗi đang hoạt động, không đổi số chuỗi) | `M/me.undo.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-033 | PR-1 | Integration | AC-05.3 | Huỷ buổi cuối của chuỗi (chuỗi thành không hoạt động), khách có thêm 3 chuỗi hoạt động; hoàn tác | 422 `RECURRING_LIMIT_REACHED`; đơn vẫn `CANCELLED` | `M/me.undo.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-034 | PR-1 | Integration | TL-3 | Như trên nhưng khách đã có 1 chuỗi hoạt động **cùng cụm** (dưới 3 chuỗi) | 422 `RECURRING_VENUE_LIMIT_REACHED` | `M/me.undo.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-035 | PR-1 | Integration | AC-05.4, BR-17 | Khách A hoàn tác đơn của khách B (đúng `eventId`) | 404 `NOT_FOUND` (không lộ); đơn B không đổi | `M/me.undo.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-036 | PR-1 | Integration | BR-13 | Quản lý huỷ hộ đơn của khách; khách gọi hoàn tác bằng `eventId` đó. Và ngược lại: Quản lý dùng `eventId` của khách trên route admin | Cả hai 422 `UNDO_NOT_AVAILABLE` (người làm / vai trò không khớp) | `M/me.undo.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-037 | PR-1 | Integration | BR-13, 2.2 | Khách bị ngừng giữa chừng rồi hoàn tác | 401 `SESSION_EXPIRED`; đơn vẫn `CANCELLED` | `M/me.undo.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-038 | PR-1 | Integration | BR-17 | Tài khoản khách demo huỷ rồi hoàn tác | 200 (như thao tác huỷ hiện tại, không bị chặn demo) | `M/me.demo.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-039 | PR-1 | Integration | AC-05.4, BR-17 | Hoàn tác huỷ khi chưa đăng nhập; bằng Admin / Staff trên route khách | 401; 403 `FORBIDDEN` | `M/me.undo.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-040 | PR-1 | Integration | BR-13, TL-6 | Khách hoàn tác nhiều lần liên tiếp | Chỉ chịu mức chung theo IP (router khách không gắn limiter riêng cho hoàn tác) | `M/me.rateLimit.test.ts` | Đạt – tự động (2026-12-09) |

### 4. Check-in và hoàn tác check-in

| Mã | PR | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TC-041 | PR-1 | Integration | AC-04.1, BR-16 | Staff POST `/api/staff/bookings/123/check-in` trong cửa sổ check-in | 200 `StaffBookingItem` + `undo{eventId, undoUntil}` + `meta.serverTime`; 1 dòng `CHECK_IN` (`CONFIRMED → CHECKED_IN`, `actor_role=STAFF`); `checked_in_at` = `created_at` sự kiện | `S/staff.checkinUndo.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-042 | PR-1 | Integration | AC-04.3, BR-16 | Check-in lỗi: đã check-in (409 `BOOKING_ALREADY_CHECKED_IN`), đã huỷ (409), quá sớm / quá muộn (422 `CHECK_IN_TOO_EARLY` / `CHECK_IN_TOO_LATE`), không có (404) | Mã đúng; không có dòng lịch sử; test check-in cũ pass | `S/staff.checkin.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-043 | PR-1 | Integration | AC-04.2, BR-13 | Check-in rồi hoàn tác | 200 `CONFIRMED`; `checked_in_at`, `checked_in_by_id` = NULL; dòng `UNDO_CHECK_IN`; response không có `undo`; không email, không `publishSlots` | `S/staff.checkinUndo.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-044 | PR-1 | Integration | AC-04.2 | Sau hoàn tác, check-in lại | 200, sinh dòng `CHECK_IN` mới; hoàn tác lại bằng `eventId` mới | `S/staff.checkinUndo.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-045 | PR-1 | Integration | BR-13 | Check-in sát giờ cuối cửa sổ, rồi hoàn tác sau khi đã quá `CHECK_IN_TOO_LATE` (vẫn trong 30 s) | 200 (không đòi còn trong cửa sổ check-in) | `S/staff.checkinUndo.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-046 | PR-1 | Integration | AC-04.4, BR-13 | Staff B (cùng cụm) / Admin khác hoàn tác check-in của Staff A | 422 `UNDO_NOT_AVAILABLE`; đơn giữ `CHECKED_IN` | `S/staff.checkinUndo.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-047 | PR-1 | Integration | AC-04.4, BR-13 | Hoàn tác ở 30 000 ms và 30 001 ms | 200 / 422 `UNDO_NOT_AVAILABLE` | `S/staff.checkinUndo.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-048 | PR-1 | Integration | AC-04.4 | Đơn không còn `CHECKED_IN` (đổi trạng thái trực tiếp trong DB) hoặc `checked_in_at` lệch sự kiện; hoàn tác | 422 `UNDO_NOT_AVAILABLE` | `S/staff.checkinUndo.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-049 | PR-1 | Integration | AC-04.4, ADR-0011 | Check-in xong thì Admin gỡ cụm khỏi Staff; Staff hoàn tác | 404 `NOT_FOUND` (đọc `staff_venues` mỗi request); đơn giữ `CHECKED_IN` | `S/staff.checkinUndo.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-050 | PR-1 | Integration | AC-04.4, ADR-0011 | Staff hoàn tác đơn ở cụm Bình Minh (chưa bao giờ được gán) | 404 `NOT_FOUND` | `S/staff.checkinUndo.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-051 | PR-1 | Integration | BR-17 | Admin check-in rồi hoàn tác đơn ở cụm bất kỳ | 200 (Admin không bị giới hạn cụm) | `S/staff.checkinUndo.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-052 | PR-1 | Integration | BR-17 | Staff demo hoàn tác check-in đơn không thuộc tài khoản seed | 403 `DEMO_ACCOUNT_READONLY` (`assertDemoMayCheckIn`); đơn seed: 200 | `S/staff.checkinUndo.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-053 | PR-1 | Integration | BR-13, bảo mật | Body sai (`eventId` thiếu / âm / chữ), `eventId` của sự kiện `CANCEL`, Khách gọi, chưa đăng nhập | 400; 404; 403 `FORBIDDEN`; 401 | `S/staff.checkinUndo.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-054 | PR-1 | Integration | AC-04.3, ADR-0009 | Hai check-in song song cùng đơn | 1 × 200, 1 × 409 `BOOKING_ALREADY_CHECKED_IN`; đúng 1 dòng `CHECK_IN` | `B/booking.undo.concurrency.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-055 | PR-1 | Integration | BR-13 | Hai hoàn tác check-in song song cùng `eventId` | 1 × 200, 1 × 422; đúng 1 dòng `UNDO_CHECK_IN` | `B/booking.undo.concurrency.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-056 | PR-1 | Integration | BR-13, 2.7 | Một transaction khác giữ `courts FOR UPDATE` của sân; Staff hoàn tác check-in | Hoàn tác **không bị chờ** (không khoá `courts` / `users`) | `B/booking.undo.concurrency.int.test.ts` | Đạt – tự động (2026-12-09) |

### 5. Khoá, đồng thời (test bắt buộc)

| Mã | PR | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TC-057 | PR-1 | Integration | **BẮT BUỘC**, BR-13, ADR-0001 | Huỷ #123, rồi `Promise.all` [hoàn tác huỷ, `POST /api/bookings` đặt đúng cùng khung Sân 1]; lặp ×20 | Mỗi lần **đúng 1** thành công: (hoàn tác 200 và đặt 409 `BOOKING_CONFLICT`) hoặc (hoàn tác 409 và đặt 201); DB đúng 1 đơn giữ chỗ trong khung; `expectNoOverlap()`; 0 lần thử lại deadlock | `B/booking.undo.concurrency.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-058 | PR-1 | Integration | BR-13 | Như trên nhưng khách tự hoàn tác ∥ khách khác đặt | Đúng 1 thành công | `B/booking.undo.concurrency.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-059 | PR-1 | Integration | BR-13 | `Promise.all` [hoàn tác huỷ A, hoàn tác huỷ B] hai đơn **chồng giờ** nhau trên cùng sân (cả hai đang `CANCELLED`, đã được huỷ theo lượt) | Tối đa 1 thành công; bên còn lại 409; `expectNoOverlap()` | `B/booking.undo.concurrency.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-060 | PR-1 | Integration | BR-13 | Hai hoàn tác huỷ song song cùng đơn, cùng `eventId` | 1 × 200, 1 × 422 `UNDO_NOT_AVAILABLE`; đúng 1 dòng `UNCANCEL` | `B/booking.undo.concurrency.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-061 | PR-1 | Integration | BR-13, bước 22 | `Promise.all` [hoàn tác huỷ #123, dời đơn #456 vào đúng khung của #123] | Đúng 1 thành công; `expectNoOverlap()`; 0 deadlock | `B/booking.undo.concurrency.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-062 | PR-1 | Integration | BR-13, ADR-0010 | `Promise.all` [hoàn tác huỷ, đặt chuỗi 4 tuần có 1 buổi trùng khung] | Hoặc hoàn tác 200 và chuỗi 409 kèm danh sách ngày trùng (không tạo buổi nào), hoặc hoàn tác 409 và chuỗi 201; không bao giờ cả hai | `B/booking.undo.concurrency.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-063 | PR-1 | Integration | AC-05.3, ADR-0007 | Khách có 9 đơn sắp tới + 1 đơn vừa huỷ; `Promise.all` [khách hoàn tác, khách đặt đơn thứ 10 ở sân khác] | Tổng đơn sắp tới ≤ 10; đúng 1 thành công, bên kia 422 `BOOKING_LIMIT_REACHED`; 0 deadlock | `B/booking.undo.concurrency.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-064 | PR-1 | Integration | TL-4, ADR-0012 | `Promise.all` [Quản lý hoàn tác huỷ đơn của khách, Quản lý ngừng khách kèm huỷ đơn sắp tới] | Kết quả cuối nhất quán: khách `is_active=false` và **không còn đơn giữ chỗ sắp tới**; 0 deadlock | `B/booking.undo.concurrency.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-065 | PR-1 | Integration | BR-13 | `Promise.all` [hoàn tác huỷ, check-in cùng đơn] | Không deadlock; trạng thái cuối hợp lệ (nếu hoàn tác trước thì check-in có thể 200, nếu check-in trước thì 409 vì `CANCELLED`) | `B/booking.undo.concurrency.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-066 | PR-1 | Integration | BR-13, 2.2 | Giữ `courts FOR UPDATE` lâu hơn thời gian chờ khoá, rồi gọi hoàn tác huỷ | 503 `SERVER_BUSY` (không treo vô hạn); không ghi gì | `B/booking.undo.concurrency.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-067 | PR-1 | Integration | ADR-0022 | Reset module / cache (`vi.resetModules`) giữa huỷ và hoàn tác | Hoàn tác vẫn đúng (mọi điều kiện đọc DB, không giữ trạng thái trong bộ nhớ) | `B/booking.undo.cancel.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-068 | PR-1 | Static | BR-15, realtime-slots | `slots.coverage.test.ts` liệt kê mọi đường làm đổi khung giờ | Có `undoCancel`; check-in / hoàn tác check-in không nằm trong danh sách phát | `api/src/modules/browse/slots.coverage.test.ts` | Đạt – tự động (2026-12-09) |

### 6. Unit – hằng và quy tắc hoàn tác

| Mã | PR | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TC-069 | PR-1 | Unit | BR-13 | `canUndoStatusEvent` – từng điều kiện sai riêng lẻ: người làm khác, vai trò sai, quá hạn, không mới nhất, trạng thái đơn sai, `cancelled_at` lệch, sân khác, đã bắt đầu | Mỗi nhánh `false`; tất cả đúng → `true` | `B/booking.undo.rules.test.ts` | Đạt – tự động (2026-12-09) |
| TC-070 | PR-1 | Unit | BR-13 (biên) | `now − createdAt` = 29 999 / 30 000 / 30 001 ms | `true` / `true` / `false` | `B/booking.undo.rules.test.ts` | Đạt – tự động (2026-12-09) |
| TC-071 | PR-1 | Unit | BR-12, BR-14 | Hằng và hàm: `UNDO_UI_MS=15000`, `UNDO_SERVER_MS=30000`, `UNDO_EMAIL_DELAY_MS=45000`, `RESCHEDULE_EMAIL_DELAY_MS` bằng `UNDO_EMAIL_DELAY_MS`, `undoUntilOf(t)=t+15000`; `booking.move.rules.ts` vẫn re-export | Giá trị đúng; test `B/booking.move.rules.test.ts` pass không sửa | `B/booking.undo.rules.test.ts` | Đạt – tự động (2026-12-09) |
| TC-072 | PR-1 | Unit | 2.1 | `undoCancelConflict()`, `undoNotAvailable()` | 409 `BOOKING_CONFLICT` / 422 `UNDO_NOT_AVAILABLE`, thông báo tiếng Việt đúng bảng 2.2 | `B/booking.undo.rules.test.ts` | Đạt – tự động (2026-12-09) |

### 7. Email huỷ gửi trễ (BR-14)

| Mã | PR | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TC-073 | PR-1 | Integration | BR-14, AC-03.2 | Quản lý huỷ hộ, fake timers: ở 44 s, rồi 45 s | Chưa có thư ở 44 s; đúng **1** thư "Sân đã huỷ đơn" tới khách ở 45 s; nội dung / template không đổi so với trước | `N/notifications.undo.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-074 | PR-1 | Integration | BR-14, AC-05.1 | Khách huỷ, đợi 45 s | Đúng 1 thư "Đã huỷ đơn" | `N/notifications.undo.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-075 | PR-1 | Integration | BR-14, AC-03.2, AC-05.2 | Huỷ rồi hoàn tác (cả admin và khách), đợi 45 s | **0 thư**; log `skipped reason=undone` | `N/notifications.undo.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-076 | PR-1 | Integration | BR-14, 2.8 | Huỷ → hoàn tác → huỷ lại, đợi đủ | Đúng **1** thư (hẹn thứ 2 thay hẹn thứ 1 theo khoá `<kind>:booking:<id>`); không thư thừa | `N/notifications.undo.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-077 | PR-1 | Integration | 2.8 (superseded) | Loader chạy khi sự kiện mới nhất của đơn ≠ `statusEventId` của thư | `skipped reason=superseded`, không gửi | `N/notifications.undo.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-078 | PR-1 | Integration | 2.8 (`notified_at`) | Hai loader (giả lập 2 tiến trình) chạy song song cùng `statusEventId` | Đúng 1 thư; `notified_at` được đặt đúng 1 lần; bên còn lại `superseded` | `N/notifications.concurrency.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-079 | PR-1 | Integration | TL-5 | Hàng đợi hẹn giờ đầy (500 mục, `queue_full`) rồi Quản lý huỷ | Email huỷ gửi **ngay** (không mất thư), log `warn`; không ném lỗi cho request huỷ | `N/delayed.test.ts` | Đạt – tự động (2026-12-09) |
| TC-080 | PR-1 | Integration | TL-5 | Một người có 60 hẹn chờ (`owner_limit`) rồi huỷ thêm | Gửi ngay + log `warn` | `N/delayed.test.ts` | Đạt – tự động (2026-12-09) |
| TC-081 | PR-1 | Integration | TL-5, bước 22 | Email **đổi lịch** khi hàng đợi đầy | Vẫn hành vi cũ (bỏ thư, không gửi ngay); `N/rescheduleEmail.int.test.ts` pass không sửa | `N/rescheduleEmail.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-082 | PR-1 | Integration | BR-14, BR-12 | Huỷ chuỗi, ngừng khách kèm huỷ đơn | Email gửi ngay (không trễ 45 s) | `N/notifications.cancel.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-083 | PR-1 | Integration | BR-14, email BR-02 | Check-in, hoàn tác check-in, hoàn tác huỷ | Không phát sinh email nào | `N/notifications.nonEvents.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-084 | PR-1 | Integration | 2.8 (tương thích) | Sự kiện huỷ **không** có `statusEventId` (đường cũ) | Gửi như hiện tại, không đọc lịch sử | `N/notifications.cancel.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-085 | PR-1 | Integration | ADR-0014 | Mailer ném lỗi khi gửi thư huỷ trễ | Huỷ đã commit vẫn giữ; lỗi chỉ ghi log, không ảnh hưởng hoàn tác sau đó | `N/notifications.resilience.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-086 | PR-1 | Integration | BR-10, bảo mật | Gửi thư huỷ trễ cho khách demo / địa chỉ bị chặn | `recipientGuard` vẫn áp; log không chứa tên, SĐT, lý do huỷ | `N/notifications.guard.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-087 | PR-1 | Integration | BR-20, múi giờ | Nội dung thư gửi trễ, chạy `TZ=UTC` | Giờ hiển thị theo Asia/Ho_Chi_Minh (`18:00 – 19:30`, `12/12/2026`) | `N/notifications.undo.int.test.ts` | Đạt – tự động (2026-12-09) |

### 8. Real-time lưới giờ (BR-15)

| Mã | PR | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TC-088 | PR-1 | Integration | BR-15 | Huỷ một đơn thành công | `publishSlots({kind:"bookings", bookingIds:[id]})` đúng 1 lần, **sau** commit (như hiện có) | `B/booking.undo.realtime.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-089 | PR-1 | Integration | BR-15 | Hoàn tác huỷ thành công | Phát đúng 1 lần, sau commit, đúng `bookingIds` | `B/booking.undo.realtime.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-090 | PR-1 | Integration | BR-15 | Hoàn tác lỗi (404, 409, 422) | **Không** phát | `B/booking.undo.realtime.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-091 | PR-1 | Integration | BR-15 | Check-in và hoàn tác check-in | **Không** phát (đơn vẫn giữ chỗ) | `B/booking.undo.realtime.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-092 | PR-1 | E2E | BR-15 | Hai trình duyệt: A xem lưới giờ cụm Sao Mai; B huỷ hộ rồi hoàn tác #123 | Ô 18:00 sân 1 của A: trống rồi bị giữ lại, không cần tải lại trang | `E/realtime-slots.spec.ts` | Chờ CI (E2E Playwright, đã kiểm lint/type) |

### 9. Quyền, demo, rate limit, log (PR-1)

| Mã | PR | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TC-093 | PR-1 | Integration | BR-17, bảo mật | Ma trận quyền cho `POST /api/admin/bookings/:id/cancel/undo`: chưa đăng nhập, CUSTOMER, STAFF, ADMIN | 401, 403 `FORBIDDEN`, 403 `FORBIDDEN`, 200 | `B/booking.undo.authz.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-094 | PR-1 | Integration | BR-17 | Quản lý demo huỷ hộ đơn **không** thuộc 4 tài khoản seed | 403 `DEMO_ACCOUNT_READONLY`; hoàn tác đơn seed 200; hoàn tác đơn không seed 403 (không tới 422) | `A/adminBookings.demo.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-095 | PR-1 | Integration | BR-17 | Dùng limiter nhỏ: huỷ + hoàn tác của một Quản lý vượt hạn mức | 429 `TOO_MANY_REQUESTS`; huỷ và hoàn tác **chung bộ đếm** (30 / 15 phút / tài khoản); limiter nằm **trước** validate (body sai vẫn tính) | `A/adminBookings.rateLimit.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-096 | PR-1 | Integration | BR-17 | Check-in + hoàn tác check-in vượt 60 / phút / tài khoản | 429; chung bộ đếm | `S/staff.rateLimit.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-097 | PR-1 | Integration | BR-10 (log) | Gọi huỷ / hoàn tác / check-in, bắt log | Chỉ có `[booking.cancelUndo] result=… bookingId eventId`, `[booking.checkInUndo] …`; **không** có tên, SĐT, email, lý do huỷ, body, token | `B/booking.undo.cancel.int.test.ts` | Đạt – tự động (2026-12-09) |

### 10. Response thay đổi và lịch sử trạng thái

| Mã | PR | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TC-098 | PR-1 | Integration | BR-16, 2.9 | `GET /api/admin/bookings/123` sau chuỗi huỷ → hoàn tác → check-in | `statusEvents[]` theo `id` tăng dần, mỗi phần tử `{id, kind, at, actor:{name, role}, fromStatus, toStatus, reason}`; `moves[]` giữ nguyên | `A/adminBookings.undo.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-099 | PR-1 | Integration | 2.9 | Đếm câu SQL của `GET :id` với 1 và 20 sự kiện | Cố định (+1 câu so với trước), không phụ thuộc số sự kiện | `A/adminBookings.undo.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-100 | PR-1 | Integration | 2.9, PII | `GET /api/me/bookings`, `GET /api/staff/schedule` | **Không** có `statusEvents`, không lộ `reason` / người huỷ cho khách và Nhân viên | `M/me.query.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-101 | PR-1 | Integration | TL-12 | So response huỷ / check-in với snapshot cũ | Các trường cũ giữ nguyên, chỉ **thêm** `undo` và `meta.serverTime` (tương thích ngược); `undoUntil`, `serverTime` là ISO UTC | `A/adminBookings.undo.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-102 | PR-1 | Integration | 2.9 | Sự kiện có `actor_id` của user đã không còn tên (không tìm thấy) | `actor` = `null`, không lỗi 500 | `A/adminBookings.undo.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-103 | PR-1 | Component | BR-16, 4.1 | `history.ts` trộn `statusEvents` + `moves`: huỷ, hoàn tác huỷ, check-in, hoàn tác check-in, dời | Sắp theo thời gian (bằng nhau thì theo `id`); dòng "Huỷ lúc 10:05 09/12/2026 bởi Quản lý … – Lý do: …"; `actor=null` → hiển thị an toàn | `WA/history.test.ts` | Đạt – tự động (2026-12-09) |
| TC-104 | PR-1 | Thủ công | TL-12 | Cập nhật collection Postman `docs/api/`: 3 request hoàn tác (+ ví dụ `eventId`) | Chạy được với `admin@demo.local`, `staff@demo.local`, tài khoản khách demo (xem `docs/api/README.md`) | Thủ công | Thủ công – chờ nghiệm thu |

### 11. Múi giờ Việt Nam

| Mã | PR | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TC-105 | PR-1 | Integration | BR-13, ADR (UTC) | Chạy nhóm 1–4 với `TZ=UTC` và `TZ=Asia/Ho_Chi_Minh` | Kết quả giống nhau; 30 s so trên `DATETIME(3)` UTC | `B/booking.undo.cancel.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-106 | PR-1 | Integration | BR-13 | Đơn `00:30` sáng giờ VN (`17:30Z` hôm trước); hoàn tác khi `now` ngay trước / sau giờ bắt đầu | So `start_at > now` đúng trên UTC (trước: 200, sau: 422) | `B/booking.undo.cancel.int.test.ts` | Đạt – tự động (2026-12-09) |
| TC-107 | PR-1 | Component | BR-20 | Lịch sử đơn render khi `TZ` của trình duyệt là `America/New_York` | Giờ / ngày vẫn theo Asia/Ho_Chi_Minh (`10:05 09/12/2026`) qua `lib/format.ts` | `WA/history.test.ts` | Đạt – tự động (2026-12-09) |
| TC-108 | PR-1 | Component | BR-12 | Đồng hồ máy lệch +10 phút so với `meta.serverTime` | Toast vẫn đếm 15 s theo `undoUntil − serverTime`, không theo đồng hồ máy | `WB/use-undo-duration.test.tsx` | Đạt – tự động (2026-12-09) |

### 12. Giao diện PR-1 – cập nhật lạc quan, hoàn tác (Component)

| Mã | PR | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TC-109 | PR-1 | Unit | BR-11, 4.1 | `applyPendingStatus`: huỷ đang chờ; hoàn tác đang chờ; check-in đang chờ; hoàn tác check-in đang chờ; nhiều đơn; đơn không có trong `pending` | Trạng thái hiển thị đúng từng loại; đơn khác không đổi; không sửa mảng gốc | `WB/apply-pending-status.test.ts` | Đạt – tự động (2026-12-09) |
| TC-110 | PR-1 | Unit | BR-11 | Mutation lỗi → hết `pending` | Lớp phủ biến mất, về đúng trạng thái trước (không cần snapshot) | `WB/apply-pending-status.test.ts` | Đạt – tự động (2026-12-09) |
| TC-111 | PR-1 | Unit | AC-04.5, BR-11 | Dữ liệu làm mới (refetch) đến lúc mutation còn `pending` | Lớp phủ áp **trên** dữ liệu mới, không bị ghi đè | `WB/apply-pending-status.test.ts` | Đạt – tự động (2026-12-09) |
| TC-112 | PR-1 | Unit | BR-11 | Áp lớp phủ lên: danh sách, chi tiết, lịch tuần (khối `CANCELLED` bị lọc), tóm tắt "Đã nhận sân x/y", tab + tổng số "Đơn của tôi" | Mọi chỗ đang hiện đơn đổi cùng lúc, số liệu x/y và tổng đúng | `WB/apply-pending-status.test.ts` | Đạt – tự động (2026-12-09) |
| TC-113 | PR-1 | Component | AC-03.1, BR-11 | `/admin/bookings`: nhập lý do, bấm "Huỷ đơn", MSW trả chậm 2 s | Dòng đổi ngay sang "Đã huỷ" (mờ) **trước** khi có response; nút khoá; xong → toast "Đã huỷ đơn #000123" + nút "Hoàn tác"; dữ liệu đồng bộ lại | `WA/components/cancel-undo.test.tsx` | Đạt – tự động (2026-12-09) |
| TC-114 | PR-1 | Component | AC-03.2 | Bấm "Hoàn tác" trong toast | Gọi `POST …/cancel/undo` đúng `eventId`; đơn về "Đã xác nhận"; toast "Đã hoàn tác huỷ đơn #000123"; bấm đúp chỉ gửi 1 request | `WA/components/cancel-undo.test.tsx` | Đạt – tự động (2026-12-09) |
| TC-115 | PR-1 | Component | AC-03.3 | Huỷ trả: 409 `BOOKING_ALREADY_CANCELLED`, 422 `BOOKING_NOT_CANCELLABLE`, 403 `DEMO_ACCOUNT_READONLY`, 429, 500, mất mạng, hết thời gian chờ | Đơn **về trạng thái cũ** ở mọi chỗ; toast tiếng Việt theo `error.code`, **không** hiện mã HTTP; 409 / 422 thì tải lại đơn; không có toast "Hoàn tác" | `WA/components/cancel-undo.test.tsx` | Đạt – tự động (2026-12-09) |
| TC-116 | PR-1 | Component | AC-03.4 | Hoàn tác trả 409 `BOOKING_CONFLICT` | Toast "Không hoàn tác được: khung giờ này vừa có người đặt"; đơn vẫn "Đã huỷ"; tải lại dữ liệu | `WA/components/cancel-undo.test.tsx` | Đạt – tự động (2026-12-09) |
| TC-117 | PR-1 | Component | AC-03.5 | Hoàn tác trả 422 `UNDO_NOT_AVAILABLE`; 503 `SERVER_BUSY`; 401 `SESSION_EXPIRED` | Toast "Không thể hoàn tác thao tác này nữa" / "Không hoàn tác được, vui lòng thử lại"; 401 chuyển `/login`; đơn giữ trạng thái sau thao tác | `WA/errors.test.ts` | Đạt – tự động (2026-12-09) |
| TC-118 | PR-1 | Component | AC-03.6 | "Huỷ phần còn lại của chuỗi" | Vẫn có hộp xác nhận; **không** có toast "Hoàn tác"; không cập nhật lạc quan sai | `WA/components/cancel-undo.test.tsx` | Đạt – tự động (2026-12-09) |
| TC-119 | PR-1 | Component | AC-03.1 | `/admin/calendar`: huỷ đơn; rồi huỷ lỗi | Khối đơn ẩn ngay khỏi lưới tuần; lỗi → khối hiện lại | `WA/components/calendar-cancel-undo.test.tsx` | Đạt – tự động (2026-12-09) |
| TC-120 | PR-1 | Component | BR-12 | Toast hoàn tác: 4 thao tác huỷ liên tiếp; chuyển trang trong cùng khu vực; chờ 15 s | Tối đa 3 toast cùng lúc (`visibleToasts={3}`); toast giữ khi chuyển trang; đóng sau 15 s theo `undoUntil − serverTime` | `web/src/components/feedback/undo-toast.test.ts` | Đạt – tự động (2026-12-09) |
| TC-121 | PR-1 | Component | AC-04.1 | `/staff`: bấm "Check-in" đơn #000123 (MSW trễ) | Khối đổi ngay sang "Đã nhận sân", "Đã nhận sân x/y" tăng 1; xong → toast "Đã check-in đơn #000123 – Nguyễn Văn An" + "Hoàn tác" | `WS/components/check-in-undo.test.tsx` | Đạt – tự động (2026-12-09) |
| TC-122 | PR-1 | Component | AC-04.1 | `/staff/scan`: quét QR thành công | Màn kết quả có toast "Hoàn tác" tương tự | `WC/components/scan-undo.test.tsx` | Đạt – tự động (2026-12-09) |
| TC-123 | PR-1 | Component | AC-04.2 | Bấm "Hoàn tác" check-in | Khối về "Đã xác nhận", x/y giảm 1, toast "Đã hoàn tác check-in đơn #000123"; check-in lại được | `WS/components/check-in-undo.test.tsx` | Đạt – tự động (2026-12-09) |
| TC-124 | PR-1 | Component | AC-04.3, AC-04.4 | Check-in trả 409 `BOOKING_ALREADY_CHECKED_IN` / `BOOKING_ALREADY_CANCELLED`, 422 `CHECK_IN_TOO_EARLY` / `CHECK_IN_TOO_LATE`, 404; hoàn tác trả 422 `UNDO_NOT_AVAILABLE` / 404 | Check-in lỗi: khối về cũ, toast theo mã, lưới tải lại; hoàn tác lỗi: khối giữ "Đã nhận sân" | `WS/components/check-in-undo.test.tsx` | Đạt – tự động (2026-12-09) |
| TC-125 | PR-1 | Component | AC-04.5 | Fake timers: yêu cầu check-in đang chờ, qua 60 s để lưới tự làm mới (dữ liệu mới chưa có check-in) | Khối **vẫn** "Đã nhận sân" trong lúc chờ (không bị ghi đè); xong thì theo dữ liệu máy chủ | `WS/components/check-in-undo.test.tsx` | Đạt – tự động (2026-12-09) |
| TC-126 | PR-1 | Component | AC-05.1 | `/account/bookings`: xác nhận "Huỷ đơn" | Thẻ rời tab "Sắp tới" ngay, tổng số giảm; toast "Đã huỷ đơn #000123" + "Hoàn tác" | `WM/components/cancel-undo.test.tsx` | Đạt – tự động (2026-12-09) |
| TC-127 | PR-1 | Component | AC-05.2 | Bấm "Hoàn tác" | Thẻ về tab "Sắp tới", tổng số khôi phục | `WM/components/cancel-undo.test.tsx` | Đạt – tự động (2026-12-09) |
| TC-128 | PR-1 | Component | AC-05.3, AC-05.4 | Hoàn tác trả 422 `BOOKING_LIMIT_REACHED` / `RECURRING_LIMIT_REACHED` / `RECURRING_VENUE_LIMIT_REACHED`; 409; huỷ trả 422 `CANCEL_DEADLINE_PASSED` | Toast đúng câu tiếng Việt (bảng 2.2); thẻ về đúng chỗ; huỷ lỗi → thẻ về như cũ; "Huỷ cả chuỗi" không có hoàn tác | `WM/errors.test.ts` | Đạt – tự động (2026-12-09) |
| TC-129 | PR-1 | Static | BR-18 | Hiệu ứng đổi trạng thái thẻ / khối | Dùng `motion-safe:` (tôn trọng `prefers-reduced-motion`) | `web/src/app/motion.test.ts` | Đạt – tự động (2026-12-09) |
| TC-130 | PR-1 | E2E | AC-03.1, AC-03.2 | Admin huỷ hộ #123 rồi bấm Hoàn tác (375px và desktop) | Đơn về "Đã xác nhận"; lịch sử chi tiết có dòng "Huỷ" và "Hoàn tác huỷ" | `E/ux-undo.spec.ts` | Chờ CI (E2E Playwright, đã kiểm lint/type) |
| TC-131 | PR-1 | E2E | AC-04.1, AC-04.2 | Staff check-in rồi hoàn tác | Khối đổi và khôi phục; x/y đúng | `E/staff-checkin.spec.ts` | Chờ CI (E2E Playwright, đã kiểm lint/type) |
| TC-132 | PR-1 | E2E | AC-05.1, AC-05.2 | Khách huỷ rồi hoàn tác | Thẻ rời và quay lại tab "Sắp tới" | `E/ux-undo.spec.ts` | Chờ CI (E2E Playwright, đã kiểm lint/type) |

### 13. Quick-search API (PR-2) – tham số, phân tích, phạm vi

| Mã | PR | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TC-133 | PR-2 | Unit | BR-03, 2.10 | `parse`: `123`, `#123`, `#000123`, `12a`, `#`, 10 chữ số vừa `INT`, `2147483648` (vượt INT) | 123 / 123 / 123 → `code=123`; `12a`, `#` không phải mã; vượt INT không phải mã (rơi về tìm theo SĐT / chữ, không lỗi 500) | `Q/quickSearch.parse.test.ts` | Đạt – tự động (2026-12-10) |
| TC-134 | PR-2 | Unit | BR-03 | Chuẩn hoá SĐT: `+84 901 234 567`, `0901 234 567`, `0901234567`, `  0901   234  567 ` | Cùng `phoneDigits` `0901234567` (cắt, gộp khoảng trắng, `+84` → `0`) | `Q/quickSearch.parse.test.ts` | Đạt – tự động (2026-12-10) |
| TC-135 | PR-2 | Unit | BR-03, TL-8 | `fold`: `Đêm Xanh`, `ĐÊM XANH`, `đêm xanh`, `dem xanh`, chuỗi NFD (dấu tổ hợp) | Tất cả cùng một chuỗi gấp (bỏ dấu, `đ → d`, chữ thường, NFC) | `Q/quickSearch.parse.test.ts` | Đạt – tự động (2026-12-10) |
| TC-136 | PR-2 | Unit | 2.10, bảo mật | `escapeLike`: `%`, `_`, `\` trong `q` | Được coi là ký tự thường (gõ `%` không trả mọi khách) | `Q/quickSearch.parse.test.ts` | Đạt – tự động (2026-12-10) |
| TC-137 | PR-2 | Unit | BR-05, 2.10 | Schema `q`: thiếu; rỗng; chỉ khoảng trắng; 1 chữ cái; 1 chữ số; `#5`; đúng 100 ký tự; 101 ký tự; `q=a&q=b` (mảng); khoảng trắng gộp; NFC | Thiếu / rỗng / 1 chữ cái / 101 / mảng → 400 `BAD_REQUEST` "Từ khoá tìm kiếm không hợp lệ"; còn lại hợp lệ và đã chuẩn hoá | `Q/quickSearch.schema.test.ts` | Đạt – tự động (2026-12-10) |
| TC-138 | PR-2 | Integration | AC-01.2, BR-03 | Admin tìm `123` và `#123` | `bookings.items[0]` = #123: `status`, `startAt`, `endAt`, `courtName`, `venue{id,slug,name}`, `customerName`; đơn huỷ cũng tìm thấy; mã không tồn tại → `items: []` | `Q/quickSearch.admin.int.test.ts` | Đạt – tự động (2026-12-10) |
| TC-139 | PR-2 | Integration | BR-02, 2.10 | Admin gõ chữ ("an") | Nhóm `bookings` rỗng (đơn chỉ tìm theo mã đối với Quản lý); các nhóm khác theo `q` | `Q/quickSearch.admin.int.test.ts` | Đạt – tự động (2026-12-10) |
| TC-140 | PR-2 | Integration | AC-01.3, BR-03 | Admin tìm `an`, `0901234`, `+84901234`, `nguyen.an@` | `customers` khớp theo tên / SĐT / email; `phone` có trong item; `email` **chỉ** khác `null` khi `matchedBy:"email"`; `role=CUSTOMER` (STAFF / ADMIN không lẫn vào) | `Q/quickSearch.admin.int.test.ts` | Đạt – tự động (2026-12-10) |
| TC-141 | PR-2 | Integration | Q4, 2.10 | Admin tìm tên một Nhân viên | Nhóm `staff` khớp (họ tên / email / SĐT), mở `/admin/staff` | `Q/quickSearch.admin.int.test.ts` | Đạt – tự động (2026-12-10) |
| TC-142 | PR-2 | Integration | AC-01.3, TL-8 | Admin tìm `dem xanh`, `binh minh`, và cụm đang ngừng hoạt động | Cụm khớp bỏ dấu `đ`; cụm ngừng vẫn trả với `isActive:false` | `Q/quickSearch.admin.int.test.ts` | Đạt – tự động (2026-12-10) |
| TC-143 | PR-2 | Integration | BR-05, 2.10 | 6 khách khớp, rồi đúng 5 khách khớp | 6: `items.length=5`, `hasMore:true`; 5: `hasMore:false`; thứ tự `name, id` ổn định; tổng ≤ 20 dòng | `Q/quickSearch.admin.int.test.ts` | Đạt – tự động (2026-12-10) |
| TC-144 | PR-2 | Integration | AC-02.1, BR-02, BR-03 | Staff tìm `an` | `bookings` chỉ gồm đơn **chưa huỷ, hôm nay (giờ VN)** của 3 cụm được gán; `ORDER BY start_at, id`; có `customerPhone` | `Q/quickSearch.staff.int.test.ts` | Đạt – tự động (2026-12-10) |
| TC-145 | PR-2 | Integration | BR-02 | Staff: đơn hôm qua, ngày mai, đơn đã `CANCELLED`, đơn cụm Bình Minh (kể cả tìm đúng mã đơn) | Không xuất hiện trong kết quả | `Q/quickSearch.staff.int.test.ts` | Đạt – tự động (2026-12-10) |
| TC-146 | PR-2 | Integration | BR-03 | Staff tìm theo email khách; theo SĐT khách của đơn hôm nay | Email: không khớp; SĐT: khớp | `Q/quickSearch.staff.int.test.ts` | Đạt – tự động (2026-12-10) |
| TC-147 | PR-2 | Integration | AC-02.2 | Staff tìm `sao mai` rồi `binh minh` | `sao mai`: có cụm; `binh minh`: `venues.items=[]` (không lộ cụm tồn tại) | `Q/quickSearch.staff.int.test.ts` | Đạt – tự động (2026-12-10) |
| TC-148 | PR-2 | Integration | AC-02.3, 2.10 | Staff: `customers`, `staff` trong response | `null` (không phải mảng rỗng) | `Q/quickSearch.staff.int.test.ts` | Đạt – tự động (2026-12-10) |
| TC-149 | PR-2 | Integration | AC-02.3, ADR-0011 | Admin gỡ cụm Sao Mai khỏi Staff; Staff tìm lại ngay | Đơn và cụm của Sao Mai không còn (đọc `staff_venues` mỗi request) | `Q/quickSearch.staff.int.test.ts` | Đạt – tự động (2026-12-10) |
| TC-150 | PR-2 | Integration | AC-02.3, BR-02 | Staff gọi API với tham số lạ: `venueId=4`, `role=ADMIN`, `scope=all`, `date=…` | Tham số bị bỏ; kết quả vẫn đúng phạm vi Nhân viên | `Q/quickSearch.staff.int.test.ts` | Đạt – tự động (2026-12-10) |
| TC-151 | PR-2 | Integration | BR-02 | Staff chưa được gán cụm nào | Mọi nhóm rỗng, 200, không lỗi | `Q/quickSearch.staff.int.test.ts` | Đạt – tự động (2026-12-10) |
| TC-152 | PR-2 | Integration | BR-02, múi giờ | Đơn `23:30` giờ VN hôm nay (`16:30Z`) và đơn `00:10` ngày mai giờ VN (`17:10Z` hôm nay); chạy `TZ=UTC` và `TZ=Asia/Ho_Chi_Minh` | Đơn 23:30 có; đơn 00:10 ngày mai không | `Q/quickSearch.staff.int.test.ts` | Đạt – tự động (2026-12-10) |
| TC-153 | PR-2 | Integration | BR-01, AC-02.4 | Chưa đăng nhập; CUSTOMER; STAFF; ADMIN gọi `GET /api/quick-search?q=an`; kiểm header | 401; 403 `FORBIDDEN`; 200; 200; `Cache-Control: no-store` | `Q/quickSearch.authz.int.test.ts` | Đạt – tự động (2026-12-10) |
| TC-154 | PR-2 | Integration | BR-10, AC-01.8 | Admin demo tìm `0901` | Chỉ khớp SĐT / email của 4 tài khoản seed | `Q/quickSearch.demo.int.test.ts` | Đạt – tự động (2026-12-10) |
| TC-155 | PR-2 | Integration | BR-10, AC-01.8 | Admin demo tìm theo **tên** khách không seed | Tìm được; `phone` / `email` đã che `09******67` / `n***@gmail.com`, `masked:true`; tìm theo SĐT / email đầy đủ của khách không seed → **không** thấy (chống dò) | `Q/quickSearch.demo.int.test.ts` | Đạt – tự động (2026-12-10) |
| TC-156 | PR-2 | Integration | BR-10, TL-9 | Staff demo tìm đơn hôm nay | `customerPhone` đã che với khách không seed | `Q/quickSearch.demo.int.test.ts` | Đạt – tự động (2026-12-10) |
| TC-157 | PR-2 | Integration | BR-06 | Limiter nhỏ (tham số): vượt hạn mức; hai tài khoản khác nhau; Khách gọi 403 | 429 `TOO_MANY_REQUESTS` "Bạn tìm quá nhanh, vui lòng thử lại sau ít phút"; đếm riêng từng tài khoản; 403 không tiêu tốn đếm (đếm sau kiểm vai trò) | `Q/quickSearch.rateLimit.int.test.ts` | Đạt – tự động (2026-12-10) |
| TC-158 | PR-2 | Integration | BR-06 | Đếm câu SQL với 1 kết quả và 50 kết quả khớp | ADMIN ≤ 4 câu (+1 demo), STAFF 2 câu; **không** đổi theo số kết quả (không N+1) | `Q/quickSearch.sql.int.test.ts` | Đạt – tự động (2026-12-10) |
| TC-159 | PR-2 | Integration | BR-06, rủi ro | Seed + 5 000 khách giả; Admin tìm theo tên, SĐT; đo 20 lần | Trung vị < 300 ms | `Q/quickSearch.perf.int.test.ts` | Đạt – tự động (2026-12-10) |
| TC-160 | PR-2 | Integration | BR-10 (log) | Tìm `0901234567`, bắt log | Log dạng `[quick-search] role=… len=… kinds=… groups=… ms=…`; **không** chứa chuỗi tìm, SĐT, kết quả | `Q/quickSearch.log.int.test.ts` | Đạt – tự động (2026-12-10) |
| TC-161 | PR-2 | Thủ công | BR-06 | Cập nhật collection Postman `docs/api/` với `GET /api/quick-search` (Admin, Staff, Khách → 403) | Chạy đúng với `admin@demo.local`, `staff@demo.local`, tài khoản khách demo | Thủ công | Thủ công – chờ nghiệm thu |

### 14. Giao diện PR-2 – Ctrl+K (Component / E2E)

| Mã | PR | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TC-162 | PR-2 | Component | AC-02.4, BR-01 | Render layout với Khách và với người chưa đăng nhập; bấm `Ctrl+K` | Không có nút kính lúp, không mở khung, `preventDefault` **không** bị gọi | `WQ/quick-search-root.test.tsx` | Đạt – tự động (2026-12-10) |
| TC-163 | PR-2 | Component | AC-01.1, BR-08 | Admin bấm `Ctrl+K`, `Cmd+K` (metaKey), khi con trỏ đang trong ô nhập | Mở khung "Tìm nhanh", con trỏ ở ô tìm; bấm lại hoặc `Esc` → đóng, focus về phần tử cũ; `Ctrl+Shift+K`, `Alt+Ctrl+K` không mở | `WQ/use-hotkey.test.tsx` | Đạt – tự động (2026-12-10) |
| TC-164 | PR-2 | Component | BR-08 | Đang có hộp thoại modal khác (xác nhận huỷ, dời đơn) hoặc bước guided-tours | `Ctrl+K` bị bỏ qua | `WQ/use-hotkey.test.tsx` | Đạt – tự động (2026-12-10) |
| TC-165 | PR-2 | Component | AC-01.7, BR-08 | Nút kính lúp trên thanh đầu trang `/admin`, `/staff` | `aria-label="Tìm nhanh"`, vùng bấm ≥ 44px, ghi chú "Ctrl K" (hoặc "⌘ K") chỉ ≥ 1024px | `WQ/quick-search-root.test.tsx` | Đạt – tự động (2026-12-10) |
| TC-166 | PR-2 | Component | AC-01.1, BR-04, BR-07 | Mở khung khi ô trống | Hiện "Gần đây" (nếu có), "Trang", "Hành động"; Admin và Staff thấy danh sách khác nhau | `WQ/quick-search-dialog.test.tsx` | Đạt – tự động (2026-12-10) |
| TC-167 | PR-2 | Component | AC-01.4, BR-05 | Gõ 1 chữ cái; gõ `a`, `an`, `ang` nhanh (fake timers) | 1 chữ cái: chỉ lọc Trang / Hành động, **0** request; gõ nhanh: đúng **1** request sau 250 ms | `WQ/api.test.tsx` | Đạt – tự động (2026-12-10) |
| TC-168 | PR-2 | Component | BR-05 | Gõ chuỗi mới khi request cũ chưa xong; response cũ về sau response mới | Request cũ bị huỷ (`AbortSignal`); chỉ hiện kết quả của chuỗi **mới nhất** | `WQ/api.test.tsx` | Đạt – tự động (2026-12-10) |
| TC-169 | PR-2 | Component | AC-01.2, AC-01.3, BR-05 | Có kết quả đủ nhóm (6 khách, 1 đơn, 1 cụm) | Thứ tự Đơn → Khách hàng → Nhân viên → Cụm sân → Trang → Hành động; mã đơn khớp chính xác đứng đầu; mỗi nhóm ≤ 5 dòng + "Xem tất cả kết quả" trỏ `/admin/bookings?q=` / `customers?q=` / `staff?q=` / `venues?q=` | `WQ/quick-search-dialog.test.tsx` | Đạt – tự động (2026-12-10) |
| TC-170 | PR-2 | Component | AC-01.2 | Dòng đơn | Hiển thị "#000123 · Nguyễn Văn An · Sân 1 – CLB Pickleball Sao Mai · Thứ Bảy 12/12/2026 18:00 – 19:30 · Đã xác nhận" (giờ VN, `lib/format.ts`) | `WQ/quick-search-dialog.test.tsx` | Đạt – tự động (2026-12-10) |
| TC-171 | PR-2 | Component | AC-01.4, AC-01.5 | 4 trạng thái: đang tìm; lỗi 500 / mất mạng; 429; rỗng; có kết quả | Skeleton 3 dòng + `aria-live` "Đang tìm…"; "Không tải được kết quả" + "Thử lại" (Trang / Hành động vẫn dùng được); "Bạn tìm quá nhanh…"; "Không tìm thấy kết quả cho “xyz”" + gợi ý; "5 kết quả"; không hiện mã HTTP | `WQ/quick-search-dialog.test.tsx` | Đạt – tự động (2026-12-10) |
| TC-172 | PR-2 | Component | AC-01.8, BR-10 | Item `masked:true` | Hiện chuỗi máy chủ trả + "Đã ẩn trên bản demo"; email chỉ hiện khi `matchedBy:"email"` | `WQ/quick-search-dialog.test.tsx` | Đạt – tự động (2026-12-10) |
| TC-173 | PR-2 | Component | AC-01.6 | Mũi tên lên / xuống (vòng cuối → đầu), `Home`, `End`, `Enter`, `Ctrl+Enter` / `Cmd+Enter` | Chọn đúng dòng; `Enter` điều hướng; `Ctrl+Enter` gọi `window.open(href, "_blank", "noopener")` chỉ với mục là trang | `WQ/quick-search-dialog.test.tsx` | Đạt – tự động (2026-12-10) |
| TC-174 | PR-2 | Component | AC-01.6, BR-09 | Kiểm thuộc tính ARIA + `vitest-axe` | `role="dialog"` `aria-modal`; input `role="combobox"` + `aria-expanded` + `aria-controls` + `aria-activedescendant`; `role="listbox"`, nhóm `role="group"` có nhãn, `role="option"`; vùng `aria-live="polite"`; `DialogTitle` ẩn, input có label; focus bị giữ trong khung; 0 vi phạm axe | `WQ/quick-search-a11y.test.tsx` | Đạt – tự động (2026-12-10) |
| TC-175 | PR-2 | Component | BR-09 | Tương phản màu các dòng / nhãn nhóm / placeholder (Storybook a11y) | ≥ 4.5:1 | `WQ/quick-search-dialog.stories.tsx` | Chờ CI (Storybook a11y) |
| TC-176 | PR-2 | Component | AC-01.3, AC-02.2, 4.2 | Đích Enter: đơn (Admin), đơn (Staff), khách, cụm (Admin), cụm (Staff), trang | `/admin/bookings?bookingId=123`; `/staff?venue=<slug>&bookingId=123`; `/admin/customers?customerId=45`; `/admin/venues/[id]`; `/staff?venue=<slug>`; href của trang | `WQ/destinations.test.ts` | Đạt – tự động (2026-12-10) |
| TC-177 | PR-2 | Unit | BR-04, AC-02.3 | `catalog.ts`: duyệt mọi mục theo vai trò; lọc `bang gia`, `dem xanh` | Mọi mục chỉ có `href` (không có hành động ghi: huỷ, check-in, xoá); Staff **không** thấy mục `/admin/*` hoặc "Khách hàng"; `bang gia` → "Bảng giá" | `WQ/catalog.test.ts` | Đạt – tự động (2026-12-10) |
| TC-178 | PR-2 | Unit | BR-07 | `recent.ts`: thêm 6 mục; trùng mục; đăng xuất; `localStorage` ném lỗi; hai người dùng khác nhau | Giữ 5 mục mới nhất, không trùng; khoá `sfm:quick-search:recent:<userId>` tách người dùng; xoá khi đăng xuất; lỗi bị bỏ qua im lặng | `WQ/recent.test.ts` | Đạt – tự động (2026-12-10) |
| TC-179 | PR-2 | Unit | BR-07, BR-10, PII | Mở một đơn / một khách rồi đọc `localStorage` | Chỉ lưu loại + mã + nhãn "Đơn #000123"; **không** có tên, SĐT, email khách | `WQ/recent.test.ts` | Đạt – tự động (2026-12-10) |
| TC-180 | PR-2 | Component | BR-07 | Mở mục "Gần đây" của cụm vừa bị gỡ | Trang đích báo lỗi bình thường (404), khung không vỡ | `WQ/recent.test.ts` | Đạt – tự động (2026-12-10) |
| TC-181 | PR-2 | Component | AC-01.2, 4.2 (FE-11) | Mở `/admin/bookings?bookingId=123`, `/staff?venue=sao-mai&bookingId=123`, `/admin/customers?customerId=45`, `/admin/bookings?q=an` | Chi tiết đơn mở; lưới `/staff` đúng cụm, cuộn tới và mở đơn; chi tiết khách mở; bộ lọc được điền sẵn | `WA/search-params.test.ts` | Đạt – tự động (2026-12-10) |
| TC-182 | PR-2 | Static | BR-19 | Quét import: `app/page.tsx`, `app/venues/**`, layout công khai | Không import `quick-search` / `route-transition`; `QuickSearchRoot` chỉ nằm trong layout `/admin`, `/staff`, `/account` trong `AreaGate` | `web/src/features/quick-search/public-isolation.test.ts` | Đạt – tự động (2026-12-10) |
| TC-183 | PR-2 | Static | BR-19 | `npm run build` + `npm run size` | Khung tìm là chunk riêng, tải lười khi mở lần đầu / hover nút; chunk `/` và `/venues/[slug]` **không tăng**; ghi kích thước `cmdk` (~4–5 kB gzip) | Thủ công (lệnh `npm run build`, `npm run size`) | Thủ công – chờ nghiệm thu |
| TC-184 | PR-2 | E2E | AC-01.1..AC-01.3 | Admin: `Ctrl+K`, gõ `#000123`, Enter | Mở `/admin/bookings` với chi tiết #000123 | `E/quick-search.spec.ts` | Chờ CI (E2E Playwright) |
| TC-185 | PR-2 | E2E | AC-02.1, AC-02.2 | Staff: `Ctrl+K`, tìm khách hôm nay, Enter; tìm "binh minh" | Cuộn và mở đơn; không có kết quả cho cụm không gán | `E/quick-search.spec.ts` | Chờ CI (E2E Playwright) |
| TC-186 | PR-2 | E2E | AC-01.7 | Viewport 375px: bấm nút kính lúp | Khung toàn màn hình, vùng bấm ≥ 44px, dùng được bằng cảm ứng | `E/mobile.spec.ts` | Chờ CI (E2E Playwright) |

### 15. View Transitions (PR-3)

| Mã | PR | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TC-187 | PR-3 | Unit | BR-18, TL-10 | `sectionKey`: `/admin/bookings?bookingId=1`, `/admin/venues/3`, `/staff/inbox/5`, `/account/bookings`, `/admin` | `/admin/bookings`, `/admin/venues`, `/staff/inbox`, `/account/bookings`, `/admin` (2 đoạn đầu) | `WL/route-transition.test.tsx` | Đạt |
| TC-188 | PR-3 | Component | TL-10 | Đổi query / trang con cùng mục khi layout con đang có state | Không remount, không mất state (vd. luồng SSE `/staff/inbox`) | `WL/route-transition.test.tsx` | Đạt |
| TC-189 | PR-3 | Component | AC-06.3 | `document.startViewTransition` không tồn tại (jsdom); đổi trang; bắt `console.warn` / `console.error` | Chuyển trang bình thường, 0 cảnh báo / lỗi | `WL/route-transition.test.tsx` | Đạt |
| TC-190 | PR-3 | Component | AC-06.4 | Chuyển trang (không phải lần tải đầu) / chỉ đổi query | Focus vào `main h1` của trang mới (`tabIndex=-1` tạm); chỉ đổi query thì không dời focus | `WL/route-transition.test.tsx` | Đạt |
| TC-191 | PR-3 | Static | AC-06.2, BR-18 | Đọc `globals.css` | Có `::view-transition-old/new(.vt-page)` mờ dần; `::view-transition-old/new(root){animation:none}`; khối `@media (prefers-reduced-motion: reduce)` đặt `animation-duration: 0s` cho mọi pseudo-element; `page-enter` bọc `@supports not (view-transition-name: none)` | `web/src/app/motion.test.ts` | Đạt |
| TC-192 | PR-3 | Static | AC-06.1, BR-18 | Phân tích thời lượng CSS | `max(old, new)` ≤ 250 ms (120 ms / 200 ms) | `web/src/app/motion.test.ts` | Đạt |
| TC-193 | PR-3 | Static | AC-06.1 | Cấu trúc `AdminShell`, layout `/staff`, `/account` | `ViewTransition` chỉ bọc vùng nội dung; header và menu nằm **ngoài** | `WL/route-transition.test.tsx` | Đạt |
| TC-194 | PR-3 | Static | AC-06.5, BR-19 | Quét import trang công khai; so HTML server của `/` và `/venues/[slug]` (băm HTML, metadata, JSON-LD) trước / sau; `npm run size` | Không import; HTML / metadata / JSON-LD **không đổi**; chunk không tăng | `web/src/features/quick-search/public-isolation.test.ts` | Đạt |
| TC-195 | PR-3 | E2E | AC-06.1, AC-06.4 | Chromium: "Đơn đặt sân" → "Lịch tổng"; Back; Forward | Nội dung mờ chuyển, header / menu đứng yên; Back / Forward đúng URL và nội dung; focus ở `h1`; skeleton của trang mới vẫn hiện; 1 lần bấm = đúng 1 lần `startViewTransition`; Back / Forward KHÔNG bắt buộc có hiệu ứng (framework chạy popstate đồng bộ, xem design 4.4 L5), chỉ kiểm URL, nội dung, focus `h1`; thêm ca 375px: menu mobile chọn "Lịch tổng" thì focus ở `h1`, không về nút "Mở menu" | `E/view-transitions.spec.ts` | Chờ CI |
| TC-196 | PR-3 | E2E | AC-06.2 | Playwright `reducedMotion: "reduce"`; chuyển trang | `startViewTransition` vẫn được gọi 1 lần; mọi animation `::view-transition*` chụp ngay khi `transition.ready` có `duration === 0` | `E/view-transitions.spec.ts` | Chờ CI |
| TC-197 | PR-3 | E2E | AC-06.1 | Bấm menu liên tục nhanh qua 5 trang; vừa chuyển vừa gõ vào ô nhập | Không lỗi console, không mất ký tự đã gõ, không kẹt hiệu ứng | `E/view-transitions.spec.ts` | Chờ CI |
| TC-198 | PR-3 | E2E | AC-06.1 | Chọn trang từ Ctrl+K | Cùng hiệu ứng chuyển trang; khung đóng, focus ở `h1` | `E/view-transitions.spec.ts` | Chờ CI |
| TC-199 | PR-3 | Thủ công | AC-06.5, BR-19 | Lighthouse `/` và `/venues/[slug]` (bản build, 3 lần lấy trung vị) | Performance, Accessibility, Best Practices, SEO đều ≥ 90; ghi vào `docs/lighthouse.md` | Thủ công | Thủ công – chờ nghiệm thu |
| TC-200 | PR-3 | Thủ công | AC-06.3 | Firefox / Safari (không hỗ trợ hoặc hỗ trợ một phần) | Chuyển trang như cũ, không lỗi, không cảnh báo console | Thủ công | Thủ công – chờ nghiệm thu |

### 16. Thủ công – nghiệm thu

| Mã | PR | Loại | Tiêu chí | Bước thực hiện | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TC-201 | PR-1 | Thủ công | BR-14, Q5 | Môi trường thật (Mailpit / sandbox): Quản lý huỷ hộ đơn của khách demo, **không** hoàn tác; đo thời gian nhận thư | Thư "Sân đã huỷ đơn" tới sau ~45 s, đúng 1 thư, giờ VN | Thủ công | Thủ công – chờ nghiệm thu |
| TC-202 | PR-1 | Thủ công | BR-14, AC-03.2 | Như trên nhưng bấm "Hoàn tác" trong 15 s | Không có thư nào sau 60 s; lịch sử đơn có "Huỷ" và "Hoàn tác huỷ" | Thủ công | Thủ công – chờ nghiệm thu |
| TC-203 | PR-1 | Thủ công | AC-03.1, AC-04.1, AC-05.1 (375px) | iPhone / Android thật: huỷ, check-in, khách huỷ | Toast "Hoàn tác" bấm được bằng ngón tay (≥ 44px), không che nút chính; trạng thái đổi ngay | Thủ công | Thủ công – chờ nghiệm thu |
| TC-204 | PR-1 | Thủ công | AC-03.3 | Tắt mạng (DevTools Offline) rồi huỷ / check-in | Giao diện đổi rồi quay về trạng thái cũ, toast lỗi tiếng Việt, không hiện mã HTTP | Thủ công | Thủ công – chờ nghiệm thu |
| TC-205 | PR-1 | Thủ công | Q9, WCAG 2.2.1 | Để toast quá 15 s rồi tìm cách hoàn tác | Nút biến mất (chấp nhận theo Q9); chủ dự án xác nhận chấp nhận giới hạn thời gian | Thủ công | Thủ công – chờ nghiệm thu |
| TC-206 | PR-2 | Thủ công | AC-01.6, BR-09 | NVDA / VoiceOver: mở Ctrl+K, gõ, duyệt kết quả | Đọc được nhóm, dòng đang chọn, "N kết quả"; `Esc` trả focus | Thủ công | Thủ công – chờ nghiệm thu |
| TC-207 | PR-2 | Thủ công | AC-01.8, BR-10 | Đăng nhập `admin@demo.local`, tìm khách không seed theo tên, SĐT, email | Họ tên tìm được, SĐT / email đã che + "Đã ẩn trên bản demo", dò theo SĐT / email không ra | Thủ công | Thủ công – chờ nghiệm thu |
| TC-208 | PR-2 | Thủ công | AC-02.1 | Đăng nhập `staff@demo.local`, ở `/staff` tìm khách đứng quầy bằng SĐT, check-in | Tìm → mở đơn → check-in được trong vài thao tác; không thấy khách đơn ngày khác | Thủ công | Thủ công – chờ nghiệm thu |
| TC-209 | PR-3 | Thủ công | AC-06.1 | Cảm nhận chuyển trang trên Chrome desktop và Chrome Android | Mượt, không nháy trắng, không chậm; tắt "hiệu ứng" của hệ điều hành → tức thì | Thủ công | Thủ công – chờ nghiệm thu |

## Truy vết tiêu chí → test case

Mọi AC (AC-01.1..AC-06.5) đều có ít nhất một TC; BR / TL / Q liệt kê khi được kiểm trực tiếp. Xem thêm cột "Tiêu chí" của từng bảng.

| Mã | Test case |
| --- | --- |
| AC-01.1 | TC-163, TC-166, TC-184 |
| AC-01.2 | TC-138, TC-169, TC-170, TC-181 |
| AC-01.3 | TC-140, TC-142, TC-169, TC-176, TC-184 |
| AC-01.4 | TC-167, TC-171 |
| AC-01.5 | TC-171 |
| AC-01.6 | TC-173, TC-174, TC-206 |
| AC-01.7 | TC-165, TC-186 |
| AC-01.8 | TC-154, TC-155, TC-172, TC-207 |
| AC-02.1 | TC-144, TC-185, TC-208 |
| AC-02.2 | TC-147, TC-176, TC-185 |
| AC-02.3 | TC-148, TC-149, TC-150, TC-177 |
| AC-02.4 | TC-153, TC-162 |
| AC-03.1 | TC-001, TC-002, TC-113, TC-119, TC-130, TC-203 |
| AC-03.2 | TC-003, TC-004, TC-029, TC-073, TC-075, TC-114, TC-130, TC-202 |
| AC-03.3 | TC-023, TC-115, TC-204 |
| AC-03.4 | TC-015, TC-016, TC-116 |
| AC-03.5 | TC-006, TC-007, TC-008, TC-117 |
| AC-03.6 | TC-025, TC-118 |
| AC-04.1 | TC-041, TC-121, TC-122, TC-131, TC-203 |
| AC-04.2 | TC-043, TC-044, TC-123, TC-131 |
| AC-04.3 | TC-042, TC-054, TC-124 |
| AC-04.4 | TC-046, TC-047, TC-048, TC-049, TC-050, TC-124 |
| AC-04.5 | TC-111, TC-125 |
| AC-05.1 | TC-030, TC-074, TC-126, TC-132, TC-203 |
| AC-05.2 | TC-030, TC-075, TC-127, TC-132 |
| AC-05.3 | TC-031, TC-032, TC-033, TC-063, TC-128 |
| AC-05.4 | TC-035, TC-039, TC-128 |
| AC-06.1 | TC-192, TC-193, TC-195, TC-197, TC-198, TC-209 |
| AC-06.2 | TC-191, TC-196 |
| AC-06.3 | TC-189, TC-200 |
| AC-06.4 | TC-190, TC-195 |
| AC-06.5 | TC-194, TC-199 |
| BR-01 | TC-153, TC-162 |
| BR-02 | TC-083, TC-139, TC-144, TC-145, TC-150, TC-151, TC-152 |
| BR-03 | TC-133, TC-134, TC-135, TC-138, TC-140, TC-144, TC-146 |
| BR-04 | TC-166, TC-177 |
| BR-05 | TC-137, TC-143, TC-167, TC-168, TC-169 |
| BR-06 | TC-157, TC-158, TC-159, TC-161 |
| BR-07 | TC-166, TC-178, TC-179, TC-180 |
| BR-08 | TC-163, TC-164, TC-165 |
| BR-09 | TC-174, TC-175, TC-206 |
| BR-10 | TC-086, TC-097, TC-154, TC-155, TC-156, TC-160, TC-172, TC-179, TC-207 |
| BR-11 | TC-020, TC-109, TC-110, TC-111, TC-112, TC-113 |
| BR-12 | TC-001, TC-025, TC-071, TC-082, TC-108, TC-120 |
| BR-13 | TC-002, TC-003, TC-004, TC-005, TC-006, TC-007, TC-008, TC-009, TC-010, TC-011, TC-012, TC-013, TC-014, TC-015, TC-016, TC-017, TC-019, TC-031, TC-032, TC-036, TC-037, TC-040, TC-043, TC-045, TC-046, TC-047, TC-053, TC-055, TC-056, TC-057, TC-058, TC-059, TC-060, TC-061, TC-062, TC-065, TC-066, TC-069, TC-070, TC-105, TC-106 |
| BR-14 | TC-071, TC-073, TC-074, TC-075, TC-076, TC-082, TC-083, TC-201, TC-202 |
| BR-15 | TC-068, TC-088, TC-089, TC-090, TC-091, TC-092 |
| BR-16 | TC-001, TC-020, TC-021, TC-022, TC-023, TC-024, TC-026, TC-027, TC-028, TC-029, TC-041, TC-042, TC-098, TC-103 |
| BR-17 | TC-035, TC-038, TC-039, TC-051, TC-052, TC-093, TC-094, TC-095, TC-096 |
| BR-18 | TC-129, TC-187, TC-191, TC-192 |
| BR-19 | TC-182, TC-183, TC-194, TC-199 |
| BR-20 | TC-005, TC-087, TC-107 |
| TL-1 | TC-009 |
| TL-10 | TC-187, TC-188 |
| TL-12 | TC-021, TC-101, TC-104 |
| TL-2 | TC-025 |
| TL-3 | TC-014, TC-034 |
| TL-4 | TC-012, TC-064 |
| TL-5 | TC-079, TC-080, TC-081 |
| TL-6 | TC-040 |
| TL-8 | TC-135, TC-142 |
| TL-9 | TC-156 |
| Q4 | TC-141 |
| Q5 | TC-201 |
| Q9 | TC-205 |

## Câu hỏi cho BA

Không chặn việc viết code; nếu chủ dự án không phản hồi thì theo **đề xuất** bên dưới.

- [ ] **QA-1 – Nhân viên demo tìm theo SĐT khách.** BR-10 nói tìm theo SĐT / email "chỉ khớp tài khoản seed", nhưng BR-03 / design cho Nhân viên khớp SĐT của khách trên đơn hôm nay (TL-9). Chưa rõ Staff demo có áp luật "chỉ seed" khi **tìm** theo SĐT hay chỉ che khi hiển thị. Đề xuất: áp như Admin demo (tìm theo SĐT chỉ khớp khách seed, che hiển thị) – TC "Staff demo" trong nhóm 13 viết theo hướng này.
- [ ] **QA-2 – Cách đo "< 300 ms".** BR-06 không nói trung vị hay p95, máy nào. Đề xuất: trung vị của 20 lần đo trên MySQL cục bộ với seed + 5 000 khách giả; chạy trong CI chỉ cảnh báo (không làm hỏng build) vì máy CI chậm.
- [ ] **QA-3 – Cách đo "≤ 250 ms" của View Transitions.** Design: mờ ra 120 ms, mờ vào 200 ms, hai pha chạy đồng thời. Đề xuất: đo theo `max(old, new) ≤ 250 ms` trong CSS (kiểm tĩnh) và xác nhận bằng mắt khi nghiệm thu, không đo bằng thời gian thực trong test tự động (dễ chập chờn).
- [ ] **QA-4 – Mã đơn hiển thị.** Requirements dùng `#123` trong ví dụ, design dùng `formatBookingCode` (`#000123`) như bước 22. Đề xuất: test theo design (`#000123`); coi ví dụ requirements là minh hoạ.
- [ ] **QA-5 – Lighthouse dao động.** AC-06.5 yêu cầu ≥ 90 ở 4 hạng mục; điểm thay đổi giữa các lần chạy. Đề xuất: chạy 3 lần trên bản build production, lấy trung vị, ghi `docs/lighthouse.md`; chỉ coi là lỗi khi trung vị < 90 hoặc **giảm** so với lần ghi trước.
- [ ] **QA-6 – Mã đơn rất dài.** Design: chuỗi chỉ số vượt `INT` (≥ 2 147 483 648) không phải mã đơn. Chưa nêu hiển thị. Đề xuất: rơi về tìm theo SĐT / tên, trả kết quả rỗng hợp lệ, không 500 (đã viết thành TC `parse`).

## Bug

(chưa có – chưa chạy test)

## Kết quả lệnh
```
cd api && npm run lint && npm run typecheck && npm test → chưa chạy
cd web && npm run lint && npm run build → chưa chạy
```
