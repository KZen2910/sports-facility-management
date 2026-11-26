# Test case: Email xác nhận đặt sân và báo huỷ đơn

- **Slug:** `email`
- **Yêu cầu:** [requirements.md](requirements.md) (đã duyệt 2026-11-25, Q1–Q11 theo đề xuất) · **Thiết kế:** [design.md](design.md) (đã duyệt 2026-11-25, TL-1..TL-7 theo đề xuất; mục 8 có 15 test bắt buộc) · **ADR:** [ADR-0014](../../adr/0014-email-gui-sau-commit-trong-tien-trinh.md) (gửi sau commit trong tiến trình), liên quan [ADR-0001](../../adr/0001-chong-dat-trung-bang-khoa-dong.md), [ADR-0009](../../adr/0009-doi-trang-thai-don-bang-update-co-dieu-kien.md), [ADR-0010](../../adr/0010-dat-dinh-ky-tat-ca-hoac-khong-va-gioi-han-chuoi.md), [ADR-0012](../../adr/0012-trang-thai-tai-khoan-va-thu-tu-khoa-khi-ngung-khach.md)
- **Giao diện:** không có màn hình mới, không Figma; web chỉ thêm test parity định dạng (FE-1)
- **Câu hỏi QA:** Q-QA-01..11 (cuối file) – **đã chốt 2026-11-25 theo đề xuất** (requirements mục 5, design mục "Câu hỏi QA đã chốt"); TC phụ thuộc ghi `[Q-QA-xx]`
- **Lần chạy gần nhất:** 2026-11-26, branch `feature/email` – 78 Pass, 0 Fail, 9 Thủ công – chờ nghiệm thu (Mailpit chưa có trên máy QA); 1 bug mức Thấp (BUG-01, không làm Fail TC nào). Chi tiết ở mục "Kết quả lệnh"
- **Sửa theo review (Backend, 2026-11-26):** BUG-01 đã sửa; thêm TC-033, 034, 062, 063, 064, 073, 074, 074b, 079, 080b, 082b, 088b, 088c (tự động, Pass); TC-030 thay bằng TC-033; TC-001, 041, 057, 058, 088, 110 đổi kỳ vọng. `cd api && npm run lint && npm run typecheck && npm test`: 2840 / 2840 pass; mutation email 28 / 28, tasks 27 / 27. QA cần chạy lại vòng 2

## Quy ước

**Loại test** (ghi đầu cột "Tự động?"):

| Loại | Ý nghĩa | File dự kiến |
| --- | --- | --- |
| **Tự động API** | Vitest + Supertest gọi `app`, MySQL test thật, `MemoryTransport` + `await drain()`; hoặc unit hàm thuần / schema Zod phía API (ghi "unit") | `api/src/modules/notifications/`: `notifications.booking.int.test.ts` (sự kiện 1, 2), `notifications.cancel.int.test.ts` (3–6), `notifications.people.int.test.ts` (7), `notifications.nonEvents.int.test.ts` (BR-02), `notifications.concurrency.int.test.ts`, `notifications.resilience.int.test.ts` (SMTP lỗi / treo / ném lỗi, deadlock, sau commit), `notifications.security.int.test.ts` (escape, header, không lộ dữ liệu), `notifications.guard.int.test.ts` (demo, hạn mức); unit: `templates/html.test.ts`, `templates/templates.test.ts`, `retry.test.ts`, `recipientGuard.test.ts`, `mailer.test.ts`, `notify.test.ts`, `log.test.ts`; `api/src/lib/vnFormat.test.ts`; `api/src/config/envSchema.test.ts` (thêm ca); mutation `api/scripts/mutate-email.ts` + `mutations-email.ts` (giống `mutate-tasks.ts`) |
| **Tự động web** | Vitest, nạp code API trực tiếp như các `*.parity.test.ts` hiện có (`@/test/api-parity`) | `web/src/lib/format.parity.test.ts` (FE-1) |
| **Thủ công** | Mailpit theo Phụ lục requirements / design (`--smtp 127.0.0.1:1025 --listen 127.0.0.1:8025`), API dev + `npm run db:seed`, Postman `docs/api/sports-facility.postman_collection.json` + `sfm-local.postman_environment.json`; tài khoản demo trong `docs/api/README.md` (`customer@demo.local`, `khach2@demo.local`, `admin@demo.local`, mật khẩu `Demo@12345`) | – |

**Mã TC:** đánh số riêng cho chức năng này; tên test ghi tiền tố `email TC-0xx`. Nhắc TC chức năng khác thì ghi rõ "`booking` TC-0xx", "`admin-bookings` TC-0xx", …

**Dữ liệu dùng chung trong test API:**
- "Bây giờ" cố định bằng `vi.useFakeTimers({ toFake: ["Date"] })` + `vi.setSystemTime`: mặc định **N0 = 10:15:00.000 Thứ Tư 25/11/2026 giờ VN** (= `2026-11-25T03:15:00.000Z`). Test thử lại dùng thêm `setTimeout` giả (`toFake: ["Date", "setTimeout", "clearTimeout"]`) + `vi.advanceTimersByTimeAsync`.
- **Cụm / sân** (tiền tố `QA<run>`): **A** "CLB Pickleball Sao Mai", địa chỉ "12 Lê Lợi, Quận 1", sân **A1** "Sân 1", môn Pickleball; **B** "Nhà thi đấu Bình Minh" (B1).
- **Người dùng** (`qa-<uuid>@test.local`): **KA** (`CUSTOMER`, "Nguyễn Văn An", có SĐT), **KB** (`CUSTOMER`, "Trần Thị Bình"), **QL** (`ADMIN`, "Lê Quản Lý"), **QLD** (`ADMIN` trong `DEMO_READONLY_EMAILS` giả), **NV** (`STAFF` gán A).
- **Đơn chuẩn D1:** KA, A1, Thứ Bảy 28/11/2026 `18:00 – 19:30` VN (= `11:00Z – 12:30Z`), `totalPrice 270000`. **Chuỗi R8:** KA, A1, Thứ Ba, `18:00 – 19:30`, 8 buổi từ 01/12/2026.
- **Hộp thư:** `outbox` của `MemoryTransport`; trước mỗi test `resetNotificationsForTest()`, sau thao tác `await drain()`. "**0 thư**" = `outbox` rỗng sau `drain()` **và** sau khi đẩy timer thêm 3 phút. Bắt log bằng `vi.spyOn(console, "info" | "warn" | "error")`.
- Đồng thời: `ROUNDS ≥ 10`, dữ liệu mới mỗi vòng; `getDeadlockRetryCount()` như các file concurrency cũ.
- Dọn dữ liệu sau mỗi file như các module trước; `drain()` **trước** khi dọn để việc nền không đọc dữ liệu đã xoá.

**Ký hiệu:** BK = `POST /api/bookings`, RC = `POST /api/recurring-bookings`, MC = `POST /api/me/bookings/:id/cancel`, MRC = `POST /api/me/recurring-bookings/:id/cancel`, AC = `POST /api/admin/bookings/:id/cancel`, ARC = `POST /api/admin/recurring-bookings/:id/cancel`, CS = `PATCH /api/admin/customers/:id/status`. Sự kiện 1–7 theo BR-01; loại email: `BOOKING_CONFIRMED`, `SERIES_CONFIRMED`, `BOOKING_CANCELLED_BY_CUSTOMER`, `SERIES_CANCELLED_BY_CUSTOMER`, `BOOKING_CANCELLED_BY_ADMIN`, `SERIES_CANCELLED_BY_ADMIN`, `CUSTOMER_BOOKINGS_CANCELLED`.

## Danh sách test case

### 1. Bảy sự kiện gửi và các trường hợp không gửi (US-01..US-04, BR-01, BR-02, BR-05; design 8.1, 8.2, 8.4, 8.5, 8.7, 8.9)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-001 | AC-01.1, BR-01(1), BR-05 (**bắt buộc** – design 8.1) | KA gọi BK đặt D1 | `201`; `outbox` **đúng 1** thư: `to` = **chuỗi** địa chỉ KA (không có tên hiển thị), không có `cc` / `bcc` / `replyTo`, `from` = `SMTP_FROM`; tiêu đề `Xác nhận đặt sân – Đơn #<id> – 28/11/2026`; HTML và text đều có: "Chào bạn," (sửa 2026-11-26 – trước là "Chào Nguyễn Văn An"; họ tên KA **không** có trong thư, TC-033), `#<id>`, "CLB Pickleball Sao Mai", "Sân 1", "Pickleball", "Thứ Bảy 28/11/2026, 18:00 – 19:30", "270.000 ₫", "Thanh toán tại sân", hạn huỷ "18:00 27/11/2026", link `http://localhost:3000/account/bookings` | Tự động API – `notifications.booking.int.test.ts` | Pass |
| TC-002 | AC-01.3, BR-02 (**bắt buộc** – design 8.2) | `it.each` BK: trùng giờ (`409 BOOKING_CONFLICT`); gửi lại cùng đơn (`409 ALREADY_BOOKED`); `422` (vượt 10 đơn sắp tới, ngoài giờ mở cửa, sân ngừng); `400` body sai; `401` không đăng nhập; `403` NV đặt sân | Mã lỗi như trước bước 12; **0 thư**; không có dòng log `[email]` | Tự động API – `notifications.booking.int.test.ts` | Pass |
| TC-003 | AC-02.1, BR-01(2), BR-07 (**bắt buộc** – design 8.4) | KA gọi RC tạo R8 | `201`; **đúng 1** thư (không phải 8); tiêu đề `Xác nhận đặt sân định kỳ – 8 buổi từ 01/12/2026`; nội dung "Thứ Ba hằng tuần, 18:00 – 19:30", cụm, sân; bảng **8 dòng** theo `startAt` tăng dần: "Buổi k/8" · `dd/MM/yyyy` · `#id` (khớp DB) · giá từng buổi; tổng chuỗi = tổng `totalPrice` các buổi (cộng `Decimal`); "Thanh toán tại sân, theo từng buổi"; link "Xem đơn của tôi" | Tự động API – `notifications.booking.int.test.ts` | Pass |
| TC-004 | AC-02.2, BR-02 (**bắt buộc** – design 8.4) | `it.each` RC: 1 buổi trùng (`409 BOOKING_CONFLICT` kèm ngày trùng); gửi lại (`409 ALREADY_BOOKED`); `422 RECURRING_LIMIT_REACHED`; `422 RECURRING_VENUE_LIMIT_REACHED`; `400` `weeks = 13` | **0 thư**; không buổi nào được tạo (ADR-0010 giữ nguyên) | Tự động API – `notifications.booking.int.test.ts` | Pass |
| TC-005 | AC-03.1, BR-01(3) (**bắt buộc** – design 8.5) | D1 của KA; tại N0 KA gọi MC | `200`; 1 thư tiêu đề `Đã huỷ đơn #<id>`; có mã đơn, cụm, sân, "Thứ Bảy 28/11/2026, 18:00 – 19:30", "270.000 ₫", "Huỷ lúc 10:15 25/11/2026" (lấy `cancelledAt` trong DB), "Không phát sinh phí", link `…/venues` ("Đặt sân khác"); **không** có dòng "Buổi k/n" | Tự động API – `notifications.cancel.int.test.ts` | Pass |
| TC-006 | AC-03.1b, TL-5 | R8 đã tạo; KA gọi MC cho buổi thứ 3 | 1 thư `Đã huỷ đơn #<id buổi 3>` có thêm "Buổi 3/8 của lịch định kỳ"; 7 buổi còn lại giữ trạng thái; **không** có thư tổng hợp chuỗi | Tự động API – `notifications.cancel.int.test.ts` | Pass |
| TC-007 | AC-03.3, BR-02 (**bắt buộc** – design 8.5) | `it.each` MC: đơn còn < 24 giờ (`422 CANCEL_DEADLINE_PASSED`); đơn đã huỷ (`409 BOOKING_ALREADY_CANCELLED`); đơn của KB (`404`); id không tồn tại (`404`); không cookie (`401`); QL gọi MC (`403`) | Mã lỗi giữ nguyên; **0 thư** cho mọi người | Tự động API – `notifications.cancel.int.test.ts` | Pass |
| TC-008 | AC-03.2, BR-01(4) (**bắt buộc** – design 8.7) | N0' = 20:00 Thứ Tư 25/11 VN. Chuỗi Thứ Năm 8 buổi `18:00 – 19:30` của KA: 2 buổi đã qua, 6 buổi sắp tới, buổi gần nhất 26/11 (còn 22 giờ). KA gọi MRC | `200`; 1 thư `Đã huỷ 5 buổi của lịch định kỳ`; bảng **đúng 5** buổi đã huỷ (03/12 → 31/12), không có buổi 26/11 và 2 buổi đã qua; câu "Buổi Thứ Năm 26/11/2026 vẫn giữ vì còn dưới 24 giờ"; link "Xem đơn của tôi" và "Đặt sân khác" | Tự động API – `notifications.cancel.int.test.ts` | Pass |
| TC-009 | AC-03.3, design 2.3, 8.7 (danh sách đúng các dòng đã đổi) | (a) Chuỗi mà mọi buổi còn lại < 24 giờ hoặc đã huỷ → MRC (`422 NOTHING_TO_CANCEL`). (b) Trước khi huỷ chuỗi, KA huỷ lẻ buổi 4 (MC), NV check-in một buổi (dữ liệu tạo bằng SQL nếu cần) → MRC | (a) **0 thư**. (b) Thư lẻ cho buổi 4 (TC-006); thư chuỗi **không** liệt kê buổi 4 và buổi đã check-in; số buổi trong tiêu đề = số dòng = `count` mà `cancelSeries` trả về | Tự động API – `notifications.cancel.int.test.ts` | Pass |
| TC-010 | AC-04.1, BR-01(5), BR-08, Q8, TL-1 (**bắt buộc**) | QL gọi AC cho D1 với `reason: "Sân bảo trì mặt sân"` | `200`; 1 thư tới **KA** (không tới QL); tiêu đề `Sân đã huỷ đơn #<id> của bạn`; thông tin đơn; "Lý do: Sân bảo trì mặt sân" nguyên văn; "Mọi thắc mắc vui lòng liên hệ sân CLB Pickleball Sao Mai – 12 Lê Lợi, Quận 1"; **không** có "Lê Quản Lý", email QL, SĐT; link "Xem đơn của tôi" và "Đặt sân khác" | Tự động API – `notifications.cancel.int.test.ts` | Pass |
| TC-011 | AC-04.2, BR-01(6) | R8 của KA đã có 3 buổi qua (tạo bằng SQL), còn 5 buổi; QL gọi ARC kèm lý do | `200`; 1 thư `Sân đã huỷ 5 buổi định kỳ của bạn`; bảng 5 dòng "Buổi k/8" · ngày giờ · `#id` · giá; dòng lý do; không tên Quản lý | Tự động API – `notifications.cancel.int.test.ts` | Pass |
| TC-012 | AC-04.3, BR-01(7), BR-05, Q5 (**bắt buộc** – design 8.9) | KA có 3 đơn lẻ (2 ở A, 1 ở B) + chuỗi 4 buổi sắp tới. QL gọi CS `{ isActive: false, cancelUpcoming: true, reason: "Vi phạm nội quy" }` | `200`, `cancelledCount 7` (như cũ); 1 thư tới KA dù tài khoản đã ngừng; tiêu đề `Sân đã huỷ 7 đơn của bạn`; **7 dòng** sắp theo `startAt`, mỗi dòng có cụm + sân · ngày giờ · `#id` · giá; dòng lý do; "Vui lòng liên hệ sân"; HTML và text **không** có `/account/bookings`, không có `href` nào `[Q-QA-01]` | Tự động API – `notifications.people.int.test.ts` | Pass |
| TC-013 | AC-04.3, BR-02 (**bắt buộc** – design 8.9) | (a) CS `{ isActive: false }` không chọn huỷ; (b) CS `{ isActive: false, cancelUpcoming: true, reason }` khi KA không có đơn sắp tới (`cancelledCount 0`); (c) CS `{ isActive: true }` mở lại | **0 thư** cả 3 ca | Tự động API – `notifications.people.int.test.ts` | Pass |
| TC-014 | AC-04.4, BR-02 | `it.each`: NV gọi AC (`403`); KA gọi AC (`403`); QLD huỷ đơn khách thật (`403 DEMO_ACCOUNT_READONLY`); AC đơn đã qua / đã check-in (`422 BOOKING_NOT_CANCELLABLE`); AC đơn đã huỷ (`409 BOOKING_ALREADY_CANCELLED`); ARC khi không còn buổi (`422 NOTHING_TO_CANCEL`); `reason` 2 ký tự (`400`); vượt `cancelLimiter` thu nhỏ (`429`); QLD gọi CS (`403`) | Mã lỗi giữ nguyên; **0 thư** | Tự động API – `notifications.cancel.int.test.ts`, `notifications.people.int.test.ts`; QA bổ sung `notifications.qa.int.test.ts` (QLD gọi AC / ARC / CS → `403 DEMO_ACCOUNT_READONLY`; AC đơn đã check-in → `422`) | Pass (ca `429` không test riêng – design D-12: rate limit chặn trước service, không tới `notify`) |
| TC-015 | BR-02 (sự kiện **không** gửi) | NV check-in đơn hôm nay; QL ngừng cụm A / sân A1 (đơn giữ nguyên); KA `PATCH /api/me` đổi tên; KA `POST /api/me/password`; QL tạo + giao việc Kanban; đăng ký, đăng nhập | Mọi thao tác thành công như cũ; **0 thư** | Tự động API – `notifications.nonEvents.int.test.ts` | Pass |
| TC-016 | BR-01 "tối đa 1 email / thao tác" | `it.each` 7 sự kiện (TC-001, 003, 005, 008, 010, 011, 012); sau `drain()` đẩy timer thêm 5 phút, `drain()` lần nữa | Mỗi sự kiện đúng 1 thư, đúng 1 dòng log kết quả cuối; không thư thứ hai sau khi đẩy timer | Tự động API – `notifications.cancel.int.test.ts` | Pass |
| TC-017 | BR-05 (người nhận chỉ lấy từ DB) | BK / RC / AC kèm trường thừa `email: "evil@x.com"`, `to`, `bcc` trong body; KA đổi email (bằng SQL) giữa lúc commit và lúc gửi không tính | Body có trường lạ → `400` như schema strict hiện có (hoặc bị bỏ qua nếu schema đó không strict) – trong mọi ca **không** có thư nào tới `evil@x.com`; `to` luôn là `users.email` của chủ đơn đọc ở lúc gửi | Tự động API – `notifications.security.int.test.ts` | Pass |

### 2. Nội dung email (BR-06, BR-07, BR-08; design 3.1, 3.2)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-020 | BR-07 (**bắt buộc**, tiêu đề cố định) | Unit: gọi 7 hàm `render*` với dữ liệu mẫu; `it.each` lặp lại với tên khách / tên cụm / tên sân / lý do chứa chuỗi đánh dấu `ZZQA` | Tiêu đề **đúng từng ký tự** bảng design 3.1 (dấu `–` U+2013, `#`); không tiêu đề nào chứa `ZZQA` | Tự động API – unit `templates/templates.test.ts` | Pass |
| TC-021 | BR-06 (giờ VN, qua nửa đêm UTC) | Đơn `00:30 – 02:00` Chủ Nhật 29/11/2026 VN (`startAt 2026-11-28T17:30:00Z`); chạy với `TZ=UTC` và `TZ=America/New_York` | Tiêu đề `… – 29/11/2026`; nội dung "Chủ nhật 29/11/2026, 00:30 – 02:00" (chữ "nhật" thường như `formatWeekdayDate` của web – design D-3, QA sửa kỳ vọng 2026-11-26); hạn huỷ "00:30 28/11/2026"; kết quả giống nhau ở 2 `TZ` | Tự động API – unit `templates/templates.test.ts`; `notifications.booking.int.test.ts` | Pass (unit chạy lại với `TZ=America/New_York`: pass) |
| TC-022 | BR-06 (`24:00`) | Đơn `23:00 – 24:00` Thứ Bảy 28/11 VN (`16:00Z – 17:00Z`) | "Thứ Bảy 28/11/2026, 23:00 – 24:00" (không "00:00", không đổi sang 29/11); tiêu đề ngày 28/11/2026 | Tự động API – unit `templates/templates.test.ts` | Pass |
| TC-023 | BR-06 (tiền `Decimal`, không tính lại) | (a) Unit: `270000`, `0`, `1234567`, `Decimal("90000.00")`; (b) tích hợp: đặt D1 rồi đổi `price_rules` của A1 trước khi `drain()`; (c) chuỗi 12 buổi giá khác nhau (giờ thường / cao điểm) | (a) `270.000 ₫` (khoảng trắng U+00A0 giống `formatVnd` web), `0 ₫`, `1.234.567 ₫`, `90.000 ₫`; (b) thư vẫn `270.000 ₫` (lấy `totalPrice` đã lưu); (c) tổng = tổng chính xác các `totalPrice` (không sai số Float) | Tự động API – unit `templates/templates.test.ts`; `notifications.booking.int.test.ts` | Pass |
| TC-024 | AC-01.2, BR-06 (HTML + text) | Unit 7 loại email; tích hợp TC-001 | Có cả `html` và `text` khác rỗng; `text` có đủ mọi trường của `html` và link viết đầy đủ URL; `text` không có thẻ / thực thể HTML (lý do `A & B` ra đúng `A & B`); `html` không có `<img`, `<link`, `<script`, `@import`, `url(`, `src="http` (không tải gì bên ngoài); có `max-width:600px` và `width:100%`; chân thư "Email tự động, vui lòng không trả lời." | Tự động API – unit `templates/templates.test.ts` | Pass |
| TC-025 | BR-06, BR-09, design 3.1, 3.2 (link) | `WEB_URL` = `http://localhost:3000` và `https://sfm.example/` (có `/` cuối); render 7 loại | Mọi `href` (lấy bằng regex) chỉ thuộc tập `{WEB_URL}/account/bookings`, `{WEB_URL}/venues`, không `//` thừa, không query / token; sự kiện 1, 2: chỉ "Xem đơn của tôi"; 3: chỉ "Đặt sân khác"; 4, 5, 6: cả hai (5, 6 khi khách đã ngừng: không link – TC-031); 7: **không có link** | Tự động API – unit `templates/templates.test.ts` | Pass |
| TC-026 | BR-07 (bảng tối đa 50 dòng) | Unit render bảng sự kiện 7 với 46, 50, 51, 120 dòng (thứ tự đầu vào xáo trộn); sự kiện 2 với 12 buổi | 46 / 50 → đủ dòng, không dòng "và …"; 51 → 50 dòng + "và 1 đơn khác – vui lòng liên hệ sân"; 120 → 50 dòng + "và 70 đơn khác – vui lòng liên hệ sân"; sắp theo `startAt`; tiêu đề vẫn ghi tổng thật (`Sân đã huỷ 120 đơn của bạn`) | Tự động API – unit `templates/templates.test.ts` | Pass |
| TC-027 | BR-06 (hạn huỷ) `[Q-QA-02]` | Unit: đơn bắt đầu 18:00 28/11 → hạn "18:00 27/11/2026"; đơn đặt lúc N0 cho 20:00 cùng ngày (còn < 24 giờ, hạn đã qua) | Ca 1 đúng; ca 2 **không** hiện hạn huỷ ở quá khứ mà ghi câu "Đơn này không huỷ online được vì còn dưới 24 giờ" (đã chốt `[Q-QA-02]`) | Tự động API – unit `templates/templates.test.ts` | Pass |
| TC-028 | BR-08, Q8 (**bắt buộc**, không lộ dữ liệu) | Tích hợp sự kiện 1, 5, 6, 7: QL / NV / KB có tên, email, SĐT riêng; đơn có `cancelledById` = QL; KA có SĐT | `JSON.stringify(mail)` (tiêu đề + HTML + text + header) **không** chứa: tên / email / SĐT của QL, NV, KB; SĐT của KA; `userId`, `passwordHash`, `tokenVersion`, cookie / JWT; chỉ có tên KA, thông tin đơn, lý do (5–7), tên + địa chỉ cụm | Tự động API – `notifications.security.int.test.ts` | Pass |
| TC-029 | AC-04.3, BR-08 (sự kiện 7 nhiều cụm) `[Q-QA-03]` | KA có đơn ở A và B; ngừng kèm huỷ | Dòng liên hệ liệt kê **mỗi cụm một lần** "tên – địa chỉ" (A, B) đã chốt `[Q-QA-03]` | Tự động API – `notifications.people.int.test.ts` | Pass |
| TC-030 | BR-06 (chữ tiếng Việt) | ~~Tên KA dạng NFD, tên 100 ký tự~~ – **thay bằng TC-033** (2026-11-26: thư không còn chèn họ tên, review M-2) | Tiêu đề / nội dung UTF-8, không lỗi dấu | Tự động API – unit `templates/templates.test.ts` (TC-033) | Thay thế |
| TC-031 | BR-05, Q5 (sự kiện 5, 6 với khách đã ngừng) `[Q-QA-04]` | KA bị ngừng **không** kèm huỷ; sau đó QL gọi AC một đơn sắp tới của KA | 1 thư `Sân đã huỷ đơn #id của bạn` tới KA; đã chốt `[Q-QA-04]` + PM điều chỉnh 2026-11-25: **không có link nào** (không `href`, kể cả "Đặt sân khác"), ghi "Vui lòng liên hệ sân" (như sự kiện 7); lặp cho ARC (sự kiện 6) | Tự động API – `notifications.cancel.int.test.ts` | Pass |
| TC-032 | BR-06, design 3.1 (sự kiện 5 trên buổi của chuỗi) `[Q-QA-05]` | QL gọi AC cho buổi 3/8 của R8 | Tiêu đề `Sân đã huỷ đơn #id của bạn`; nội dung thêm "Buổi 3/8 của lịch định kỳ" | Tự động API – `notifications.cancel.int.test.ts` | Pass |
| TC-033 | BR-08, BR-12b (lời chào chung – review M-2, 2026-11-26) | Dựng cả 7 loại thư; tích hợp: KA "Nguyễn Văn An" đặt sân; tên khách chứa `"><img src=x onerror=alert(1)>` | Mọi thư bắt đầu bằng "Chào bạn," (HTML và text), đúng 1 lời chào; họ tên khách **không** có trong thư (cả dạng thô lẫn đã escape); `email.load` không đọc `users.name` | Tự động API – unit `templates/templates.test.ts`; `notifications.booking.int.test.ts`, `notifications.security.int.test.ts` (TC-041) | Pass |
| TC-034 | AC-03.2 (buổi "vẫn giữ" – hàm thuần `keptWithin24h`, review code Nên sửa 2) | Buổi `PENDING` / `CONFIRMED` / `CANCELLED` / `CHECKED_IN`; bắt đầu đúng lúc huỷ, +1 ms, +24 giờ − 1 ms, đúng +24 giờ, −1 ms | Chỉ giữ buổi còn giữ chỗ và bắt đầu trong (lúc huỷ, lúc huỷ + 24 giờ), hai đầu mở; giữ thứ tự đầu vào | Tự động API – unit `email.load.test.ts` | Pass |

### 3. Bảo mật (BR-08, BR-09; design 8.8, 8.12)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-040 | AC-04.5, BR-09 (**bắt buộc** – design 8.8) | QL gọi AC với `reason: "<b>Sân</b> <script>alert(1)</script>"`; lặp với ARC, CS | HTML chứa `&lt;b&gt;Sân&lt;/b&gt; &lt;script&gt;alert(1)&lt;/script&gt;`; **không** chứa `<script` hay `<b>Sân`; text chứa nguyên văn `<b>Sân</b> <script>alert(1)</script>`; tiêu đề không chứa lý do; không có tên QL | Tự động API – `notifications.security.int.test.ts` | Pass |
| TC-041 | BR-09 (escape mọi dữ liệu người dùng) | Ghi bằng SQL: tên KA `An "><img src=x onerror=alert(1)>`, cụm `Sao & Mai's <i>x</i>`, sân `Sân "1"`, địa chỉ `<a href="javascript:alert(1)">x</a>`; chạy sự kiện 1 và 5 | Mọi `& < > " '` thành `&amp; &lt; &gt; &quot; &#39;` (hoặc tương đương); không có `<img`, `<i>x`, `<a href="javascript` trong HTML; không thoát khỏi thuộc tính; tên KA không có trong thư (kể cả dạng escape – TC-033, sửa 2026-11-26); `href` vẫn chỉ là link cố định (TC-025) | Tự động API – `notifications.security.int.test.ts` | Pass |
| TC-042 | BR-09, design 3 `templates/html.ts` | Unit: `escapeHtml` cho từng ký tự `& < > " '`; tagged template `html` với chuỗi, số, mảng lồng, `null`/`undefined`; `trusted(...)` | Mọi giá trị không bọc `trusted` đều được escape (kể cả trong mảng); chỉ `trusted` chèn thẳng; `&` không bị escape hai lần khi lồng template | Tự động API – unit `templates/html.test.ts` | Pass |
| TC-043 | BR-09 (**bắt buộc**, chèn header – design 8.12) | Ghi bằng SQL tên KA `An\r\nBcc: evil@x.com` (schema đăng ký chặn ký tự điều khiển nên phải ghi trực tiếp); lý do huỷ có `\r\nBcc: evil@x.com\r\nSubject: hacked`; chạy sự kiện 1 và 5. Kiểm thêm bằng transport `streamTransport` của Nodemailer để có thư thô | `outbox` 1 thư / thao tác; `to` chỉ KA, không có `bcc` / `cc`; tiêu đề cố định; thư thô **không** có dòng header `Bcc:` hay `Subject: hacked` | Tự động API – `notifications.security.int.test.ts` | Pass |
| TC-044 | BR-09, design 3 `recipientGuard` (c) | Ghi bằng SQL `users.email` của KA: `ka@test.local\r\nBcc: evil@x.com`, `ka@test.local,evil@x.com`, `"KA" <ka@test.local>`, `ka@@test`; KA đặt sân | Thao tác vẫn `201`; **0 thư**; log `result=skipped reason=invalid_recipient` (địa chỉ đã che, không in CR/LF) | Tự động API – `notifications.guard.int.test.ts`; unit `recipientGuard.test.ts` | Pass |
| TC-045 | BR-05, BR-08 (dữ liệu người khác) | KB gọi MC / MRC trên đơn / chuỗi của KA (`404`); QL huỷ hộ đơn KA; QL ngừng KB kèm huỷ | `404` → 0 thư; thư huỷ hộ chỉ tới KA; thư ngừng KB chỉ có đơn của KB, không dòng nào của KA | Tự động API – `notifications.security.int.test.ts` | Pass |

### 4. Gửi sau commit và chịu lỗi SMTP (BR-03, BR-04, ADR-0014; design 8.10, 8.11)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-050 | AC-05.1, BR-04 (**bắt buộc** – design 8.10) | `MemoryTransport` ép lỗi luôn ném `{ code: "ECONNECTION" }`; KA gọi BK; đẩy timer 30 giây rồi 2 phút | BK `201` ngay; đơn có trong DB và trong `GET /api/me/bookings`; transport được gọi **3 lần**; 1 dòng log `[email] kind=BOOKING_CONFIRMED ref=booking:<id> result=failed attempts=3 error=ECONNECTION to=q***@test.local`; đơn không bị đổi / rollback | Tự động API – `notifications.resilience.int.test.ts` | Pass |
| TC-051 | AC-05.1, BR-03 (**bắt buộc**, SMTP treo không chặn response, không giữ khoá) `[Q-QA-06]` | Transport trả promise không bao giờ xong; KA gọi BK đặt D1, rồi ngay sau đó KB gọi BK đặt **cùng sân A1** khung khác; đo thời gian thật | Cả hai `201`, mỗi request < 1 giây (không chờ 10 giây); request KB không bị chờ khoá `courts` | Tự động API – `notifications.resilience.int.test.ts` | Pass |
| TC-052 | ADR-0014, design 6 (**bắt buộc**, ném lỗi đồng bộ không làm sập API) | `it.each`: `send` ném lỗi **đồng bộ** (không phải promise); `send` reject với giá trị không phải `Error` (`"x"`, `undefined`); `email.load` ném lỗi (spy `prisma`); render ném lỗi. Gắn `process.on("unhandledRejection")` và `"uncaughtException"` spy | Mọi ca BK vẫn `201`; spy không được gọi; request tiếp theo (`GET /api/health`) vẫn `200`; log `result=failed` (hoặc `skipped reason=not_found` với load không thấy đơn) | Tự động API – `notifications.resilience.int.test.ts`; unit `notify.test.ts` | Pass |
| TC-053 | BR-03, ADR-0014 (**bắt buộc**, gửi sau commit, ngoài transaction) | Transport giả có hook: lúc `send` được gọi, dùng **kết nối khác** đọc đơn và chạy `SELECT … FROM courts WHERE id = ? FOR UPDATE NOWAIT` (hoặc `innodb_lock_wait_timeout = 1`); kiểm `information_schema.innodb_trx` | Lúc gửi: đơn đã `CONFIRMED` nhìn thấy từ kết nối khác (đã commit); khoá sân lấy được ngay; không có transaction nào của request còn mở. Lặp cho sự kiện 2, 4, 7 (có transaction) | Tự động API – `notifications.resilience.int.test.ts` | Pass |
| TC-054 | BR-03, ADR-0014 (**bắt buộc**, deadlock thử lại không ra 2 thư) | Dùng cách tiêm deadlock của `lib/deadlock.int.test.ts` để lần chạy đầu của `withDeadlockRetry` ném deadlock rồi lần 2 thành công, cho BK, RC và CS kèm huỷ | `201` / `200`; `getDeadlockRetryCount()` tăng; `outbox` **đúng 1** thư mỗi thao tác | Tự động API – `notifications.resilience.int.test.ts` | Pass |
| TC-055 | BR-03, design 5 (response không đổi) | So response của BK, RC, MC, MRC, AC, ARC, CS trước / sau bước 12 (snapshot khoá + kiểu, header) | Mã trả về, body, header giữ nguyên; không có trường mới về email | Tự động API – `notifications.cancel.int.test.ts` (MC / AC / ARC), QA bổ sung `notifications.qa.int.test.ts` (BK / RC / CS) và test cũ các module pass – mục 9 | Pass |
| TC-056 | AC-05.2, BR-04 (**bắt buộc**, thử lại – design 8.11) | Fake timers. Transport: lỗi `ECONNECTION` lần 1, 2; thành công lần 3. Đẩy timer 29.999 ms → 30.000 ms → thêm 119.999 ms → 120.000 ms. Ca phụ: lỗi lần 1, thành công lần 2 | Lần 2 **chỉ** chạy ở mốc 30 giây (không sớm hơn), lần 3 chỉ ở mốc +2 phút; cuối cùng đúng 1 thư, log `result=sent attempts=3`; ca phụ `attempts=2`; không có lần thử thứ 4 | Tự động API – unit `retry.test.ts`; `notifications.resilience.int.test.ts` | Pass (mốc 30 giây / 2 phút chỉ kiểm ở unit – design D-5; tích hợp kiểm lỗi 2 lần → `sent attempts=3`, 1 thư) |
| TC-057 | BR-04, design 2.4, 3 `retry.ts` (lỗi vĩnh viễn / tạm thời) `[Q-QA-07]` | `it.each` lỗi: `responseCode 550`, `553`, `554`, `code EENVELOPE` (vĩnh viễn); `421`, `450`, `451`, `ECONNECTION`, `ETIMEDOUT`, `ESOCKET`, `EDNS` (tạm thời; timeout của mình xem TC-058); `EAUTH` (`535`) | Vĩnh viễn: 1 lần gọi, `result=failed attempts=1 error=550`, đẩy timer 5 phút vẫn 1 lần; tạm thời: 3 lần; `EAUTH` (đã chốt `[Q-QA-07]`): vĩnh viễn, không thử lại | Tự động API – unit `retry.test.ts` | Pass |
| TC-058 | BR-04 (timeout 10 giây – sửa theo BUG-01) | Fake timers; transport treo; đẩy 9.999 ms rồi 10.000 ms, rồi thêm 10 phút; ca phụ: Nodemailer tự báo `ETIMEDOUT` | Ở 9.999 ms chưa tính lỗi; 10.000 ms → lỗi `ETIMEOUT_LOCAL`, **không** lịch thử lại (`retry_in=none`), kết quả `failed attempts=1` kèm `outcomeUnknown`; không có lần gửi thứ 2; `ETIMEDOUT` của Nodemailer vẫn thử lại | Tự động API – unit `retry.test.ts` | Pass (kỳ vọng đổi 2026-11-26: trước là thử đủ 3 lần) |
| TC-059 | Design 2.2 (`Message-ID` cố định) | Transport lỗi lần 1, thành công lần 2; ghi lại `messageId` mỗi lần; 2 thao tác khác nhau | Cả 2 lần thử cùng `Message-ID` dạng `<email-{loại}-{mã}-{uuid}@{tên miền SMTP_FROM}>`; 2 thao tác khác nhau có `Message-ID` khác nhau | Tự động API – unit `retry.test.ts` | Pass |
| TC-060 | Design 2.2, ADR-0014 (hàng đợi 500, `unref`) `[Q-QA-08]` | Transport treo; gọi `notify` 500 lần rồi lần 501; sau đó cho transport chạy, `drain()`, `notify` lần 502. Kiểm timer thử lại `hasRef()` | Lần 501 → log `skipped reason=queue_full`, không ném lỗi; việc đang chờ thử lại **tính** vào 500 `[Q-QA-08]`; lần 502 (sau khi hàng đợi rỗng) được nhận; timer thử lại `hasRef() === false` | Tự động API – unit `notify.test.ts` | Pass |
| TC-061 | AC-05.4, design 3 `drain` / `resetNotificationsForTest` | `drain()` khi đang chờ thử lại (fake timers); `resetNotificationsForTest()` giữa 2 test | `drain()` chờ cả lần thử lại; reset xoá `outbox`, hàng đợi, bộ đếm hạn mức; test sau không thấy thư của test trước | Tự động API – unit `notify.test.ts` | Pass |
| TC-062 | BR-01 "tối đa 1 email", BR-04 (**BUG-01** – SMTP chậm hơn timeout nhưng vẫn giao) | (a) Unit: `MemoryTransport` lần 1 xong sau 150 ms, lần sau xong ngay; `sendWithRetry(t, mail, { timeoutMs: 100, delays: [50, 50] })`, chờ thêm 300 ms. (b) Hàng đợi: transport treo, `notify` rồi `drain()` | (a) `{ ok: false, attempts: 1, errorCode: "ETIMEOUT_LOCAL", outcomeUnknown: true }`, transport được gọi **1** lần, `outbox` **1** thư. (b) 1 lần gửi; log `result=failed attempts=1 error=ETIMEOUT_LOCAL reason=timeout_unknown to=k***@test.local` | Tự động API – unit `retry.test.ts`, `notify.test.ts` | Pass |
| TC-063 | Design 6, review L-3 (chính bước ghi log lỗi cũng ném) | `email.load` ném lỗi **và** `console.warn` ném lỗi; gắn spy `unhandledRejection` | `notify` không ném; spy không được gọi; `pendingCount()` về 0 sau `drain()` | Tự động API – unit `notify.test.ts` | Pass |
| TC-064 | Review code Nên sửa 1 (hàm chỉ dành cho test) | Giả `env.NODE_ENV = "production"` (mock `config/env`); gọi `drain`, `getMemoryTransport`, `setTransportForTest`, `setRecipientGuardForTest`, `resetNotificationsForTest` | Mỗi hàm ném "`<tên> chỉ dùng khi NODE_ENV=test`" | Tự động API – unit `dispatcher.testOnly.test.ts` | Pass |

### 5. Đồng thời (AC-01.4, AC-03.4; design 8.3, 8.6)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-065 | AC-01.4 (**bắt buộc** – design 8.3) | `ROUNDS ≥ 10`: KA và KB gửi BK cùng sân, cùng giờ bằng `Promise.all` | Mỗi vòng: 1 `201`, 1 `409 BOOKING_CONFLICT`; `outbox` **đúng 1** thư, `to` = người có `201`, mã đơn trong tiêu đề = đơn đã tạo; người thua 0 thư | Tự động API – `notifications.concurrency.int.test.ts` | Pass |
| TC-066 | AC-03.4 (**bắt buộc** – design 8.6) | `ROUNDS ≥ 10`: KA gọi MC và QL gọi AC cùng đơn D1 song song | Mỗi vòng đúng 1 yêu cầu `200`, yêu cầu còn lại mã lỗi như my-account BR-09; **đúng 1** thư; loại thư khớp người thắng (`Đã huỷ đơn #id` khi KA thắng, `Sân đã huỷ đơn #id của bạn` khi QL thắng) | Tự động API – `notifications.concurrency.int.test.ts` | Pass |
| TC-067 | Design 2.3 (huỷ chuỗi đồng thời với huỷ lẻ / huỷ hộ chuỗi) | `ROUNDS ≥ 10`: (a) KA gọi MRC và QL gọi ARC cùng R8; (b) KA gọi MC một buổi trong lúc QL gọi ARC | Mỗi buổi đã huỷ xuất hiện trong **đúng một** thư; hợp các thư = đúng tập buổi đổi trạng thái trong DB; người thua (`NOTHING_TO_CANCEL` / `409`) không có thư | Tự động API – `notifications.concurrency.int.test.ts` | Pass |
| TC-068 | ADR-0012, BR-01(7) (ngừng khách đồng thời với khách huỷ) | `ROUNDS ≥ 10`: QL gọi CS kèm huỷ và KA gọi MC một đơn song song | Đơn đó nằm trong đúng một thư (thư huỷ của KA hoặc thư tổng hợp); số dòng thư tổng hợp = `cancelledCount` | Tự động API – `notifications.concurrency.int.test.ts` | Pass |
| TC-069 | AC-02.2 (2 chuỗi song song) | `ROUNDS ≥ 10`: KA và KB gửi RC chồng giờ cùng sân song song | 1 `201`, 1 `409`; đúng 1 thư `SERIES_CONFIRMED` cho người thắng | Tự động API – `notifications.concurrency.int.test.ts` | Pass |

### 6. Bản demo và hạn mức người nhận (BR-12; design 8.13)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-075 | AC-05.5, BR-12a (**bắt buộc**, guard) `[Q-QA-09]` | Unit `recipientGuard` với `NODE_ENV` truyền vào: `customer@demo.local`, `KHACH2@DEMO.LOCAL`, `a@sub.demo.local`, `demo.local@gmail.com`, `a@demo.local.evil.com`; lặp với `development` / `test` | `production`: 3 địa chỉ đầu → `skipped reason=demo_domain` `[Q-QA-09]`; 2 địa chỉ sau gửi bình thường; `development` / `test`: không bỏ qua `@demo.local` | Tự động API – unit `recipientGuard.test.ts` | Pass |
| TC-076 | AC-05.5, TL-7 | Tích hợp, guard đặt chế độ production giả; KA có email `x@demo.local` đặt rồi huỷ | BK `201`, MC `200`; **0 thư**; log `result=skipped reason=demo_domain to=x***@demo.local` | Tự động API – `notifications.guard.int.test.ts` | Pass |
| TC-077 | BR-12b, Q9, TL-2 (**bắt buộc**, 20 email / 24 giờ – design 8.13) `[Q-QA-10]` | Fake timers. 21 sự kiện cho KA trong 24 giờ (đặt / huỷ xen kẽ); rồi đẩy tới đúng 24 giờ sau thư đầu và +1 ms; song song 1 thư cho KB | Thư 1–20 gửi; thư 21 → `skipped reason=recipient_limit`, thao tác vẫn `201` / `200`; tại 24 giờ + 1 ms sau thư đầu → gửi được lại (cửa sổ trượt); KB không bị ảnh hưởng; khoá đếm không phân biệt hoa thường (`KA@…` = `ka@…`) `[Q-QA-10]` | Tự động API – unit `recipientGuard.test.ts`; `notifications.guard.int.test.ts` | Pass |
| TC-078 | BR-12b, design 3 `recipientGuard` (cách đếm) `[Q-QA-10]` | Việc lỗi tạm thời rồi thành công ở lần 3; việc lỗi hẳn; việc bị `skipped` (demo, `invalid_recipient`, `queue_full`) | Mỗi việc vượt guard tính **1** lần dù thử lại 3 lần; việc `failed` vẫn tính; việc `skipped` không tính | Tự động API – unit `recipientGuard.test.ts` | Pass |
| TC-073 | BR-12b (khoá đếm chuẩn hoá – review M-2) | Unit `recipientKey`: `An.Nguyen+spam@Gmail.com`, `a.n.nguyen@googlemail.com`, `an.nguyen+x@outlook.com`, `+tag@example.vn`, `a.b@sub.gmail.com`; 20 thư xen kẽ 4 biến thể của một hộp Gmail rồi thư 21; tích hợp: 2 tài khoản `x.a+1@gmail.com` / `xa@googlemail.com` (hạn mức 1) | Gmail / Googlemail bỏ `+tag` và dấu chấm (→ `@gmail.com`); nhà cung cấp khác chỉ bỏ `+tag` (dấu chấm là địa chỉ khác); tên miền con của gmail không chuẩn hoá; thư 21 → `recipient_limit`; tích hợp: tài khoản thứ 2 `skipped recipient_limit`, thư đầu gửi tới **đúng địa chỉ gốc** | Tự động API – unit `recipientGuard.test.ts`; `notifications.guard.int.test.ts` | Pass |
| TC-074 | BR-12b (hạn mức tổng cả hệ thống – review M-2) | `EMAIL_DAILY_LIMIT` trống / `50` / `0` / `-1` / `1.5` / `abc`; unit: 200 người nhận khác nhau rồi thư 201, đẩy tới đúng 24 giờ ± 1 ms; ca skipped (demo, invalid, `recipient_limit`) xen kẽ; tích hợp: hạn mức tổng 1, hai khách đặt sân | Mặc định `200`, `50` ok, giá trị khác số nguyên ≥ 1 → lỗi khởi động; thư 201 → `skipped reason=global_limit`, 24 giờ + 1 ms sau thư đầu gửi được lại; việc bị skipped không tính; tích hợp: cả hai `201`, 1 thư, dòng 2 `skipped reason=global_limit` | Tự động API – unit `recipientGuard.test.ts`, `envSchema.test.ts`; `notifications.guard.int.test.ts` | Pass |
| TC-074b | BR-12b (cảnh báo chạm hạn mức tổng – M-2 bổ sung) | Hạn mức tổng 1; 5 thư bị chặn liền nhau; đẩy giờ +1 giờ − 1 ms rồi +1 giờ; tích hợp: 2 khách đặt sân | Đúng 1 dòng `warn` "[email] global_limit reached limit=…/24h" (không có `@`) trong 1 giờ, thêm 1 dòng khi đủ 1 giờ; dòng `skipped reason=global_limit` ghi mức `warn`, địa chỉ đã che | Tự động API – unit `recipientGuard.test.ts`; `notifications.guard.int.test.ts` | Pass |
| TC-079 | BR-12b (hạn mức 10 email / tài khoản / 24 giờ – M-2 bổ sung) | Unit: 10 thư cùng `accountId` tới 10 địa chỉ khác nhau rồi thư 11; tài khoản khác; +24 giờ; việc bị `account_limit` với hạn mức tổng nhỏ. Tích hợp: KA đặt / huỷ xen kẽ 11 lần | Thư 11 → `skipped reason=account_limit` (mức `warn`, không có địa chỉ đầy đủ), thao tác vẫn `201` / `200`; tài khoản khác không ảnh hưởng; sau 24 giờ gửi lại được; việc bị chặn không tính vào tổng | Tự động API – unit `recipientGuard.test.ts`; `notifications.guard.int.test.ts` | Pass |
| TC-080b | BR-12b (thư do Quản lý gây ra không bị chặn / không bị tính – quyết định PM 2026-11-26) | Guard hạn mức người nhận = tài khoản = tổng = 1. KA đặt (thư qua) rồi huỷ (bị chặn); QL huỷ hộ đơn (5), huỷ hộ chuỗi 2 buổi (6), ngừng KA kèm huỷ (7); khách KB đặt. Ca 2: 3 lần QL huỷ hộ rồi KA đặt. Unit: `byAdmin` với `demo.local` (production) và địa chỉ sai dạng | 3 thư sự kiện 5, 6, 7 vẫn tới KA; thư KB vẫn bị `global_limit` (thư QL không mở lại hạn mức); ca 2: thư đặt của KA vẫn qua (thư QL không tiêu hạn mức); `byAdmin` vẫn bị `demo_domain` / `invalid_recipient` | Tự động API – unit `recipientGuard.test.ts`; `notifications.guard.int.test.ts` | Pass |

### 7. Cấu hình môi trường (BR-10, AC-05.3, AC-05.3b, AC-05.4; design 3.3, 8.15)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-080 | BR-10 (mặc định, chuỗi rỗng) | `parseEnv` không có biến email; rồi mọi biến email = `""` | `ok`; `SMTP_PORT 1025`, `SMTP_SECURE false`, `SMTP_FROM "Sân thể thao <no-reply@sfm.local>"`, `WEB_URL "http://localhost:3000"`; `""` coi như không đặt | Tự động API – unit `envSchema.test.ts` | Pass |
| TC-081 | BR-10 (cặp USER / PASS) | Chỉ `SMTP_USER`; chỉ `SMTP_PASS="QA-SECRET"`; cả hai; không cái nào – ở `development` và `production` | Một trong hai → lỗi khởi động; thông báo lỗi **không** chứa `QA-SECRET` | Tự động API – unit `envSchema.test.ts` | Pass |
| TC-082 | BR-10, BR-09 (**bắt buộc**, `SMTP_FROM` CR/LF) | `SMTP_FROM` = `"A <a@b.vn>\r\nBcc: x@y.com"`, có `\n`, có `\r`; `"a@b.vn"`; `"Sân thể thao <no-reply@b.vn>"`; `"Sân thể thao"` (không có email) | CR / LF / thiếu email → lỗi; 2 dạng hợp lệ → `ok` | Tự động API – unit `envSchema.test.ts` | Pass |
| TC-082b | BR-09, BR-10 (`SMTP_FROM` không có `,` `;` `"` – review L-1) | `"Sân, Hỗ trợ <no-reply@b.vn>"`, `"Sân; Hỗ trợ <…>"`, `'"Sân" <…>'`, `'Sân "A <…>'`, `a,b@b.vn`, `a@b.vn;c@d.vn`, `Sân <a,b@b.vn>`; hợp lệ: `Sân thể thao – Hỗ trợ <…>`, `Sân (CLB) <…>` | 7 ca đầu → lỗi `SMTP_FROM`; 2 ca sau ok | Tự động API – unit `envSchema.test.ts` | Pass |
| TC-083 | BR-10, Q7 (`WEB_URL`) `[Q-QA-11]` | `WEB_URL` = `https://sfm.example/` (bỏ `/` cuối), `ftp://x`, `localhost:3000`, `javascript:alert(1)`, `https://sfm.example/app`, `https://sfm.example?x=1` | `/` cuối bị bỏ khi lưu; scheme khác `http(s)` → lỗi; có path / query → **lỗi** (đã chốt `[Q-QA-11]`) | Tự động API – unit `envSchema.test.ts` | Pass |
| TC-084 | BR-10 (`SMTP_PORT`, `SMTP_SECURE`) | `SMTP_PORT` = `0`, `65536`, `abc`, `1.5`, `587`; `SMTP_SECURE` = `yes`, `TRUE`, `true`, `false` | Cổng ngoài 1–65535 / không phải số nguyên → lỗi; `587` ok; `SMTP_SECURE` chỉ nhận `"true"` / `"false"` (giá trị khác → lỗi) | Tự động API – unit `envSchema.test.ts` | Pass |
| TC-085 | AC-05.3b, TL-6 (**bắt buộc**) | `NODE_ENV=production`, có `SMTP_HOST`; `it.each` thiếu `SMTP_PORT`; thiếu `SMTP_FROM`; thiếu `WEB_URL`; `WEB_URL=http://…`; `SMTP_FROM="Sân <no-reply@sfm.local>"`, `no-reply@SFM.LOCAL`; đủ và đúng (`https://`, tên miền thật) | 6 ca đầu → lỗi rõ tên biến, không in `SMTP_PASS`; ca cuối `ok` | Tự động API – unit `envSchema.test.ts` | Pass |
| TC-086 | AC-05.3, BR-10 (**bắt buộc** – design 8.15) | `NODE_ENV=production` và `development` không có `SMTP_HOST`; gọi `createMailer` / khởi động app; gọi BK | `parseEnv` ok (production không bắt các biến email khác); `createMailer` trả `null`; log **đúng 1** dòng "Email đang tắt (thiếu SMTP_HOST)" lúc khởi động; BK `201`, không lỗi, không log từng việc | Tự động API – unit `mailer.test.ts`, `envSchema.test.ts` | Pass |
| TC-087 | AC-05.4, BR-10 | `NODE_ENV=test` và đặt `SMTP_HOST=127.0.0.1`, `SMTP_PORT=1` | Vẫn dùng `MemoryTransport`; `nodemailer.createTransport` không được gọi; spy `net.connect` / `tls.connect` không được gọi | Tự động API – unit `mailer.test.ts` | Pass |
| TC-088 | Design 3 `mailer.ts` | `development` có `SMTP_HOST`; có / không `SMTP_USER` + `SMTP_PASS` (spy `nodemailer.createTransport`) | Options: `host`, `port`, `secure`, `connectionTimeout` / `greetingTimeout` / `socketTimeout` = `5_000` / `5_000` / `8_000` (sửa 2026-11-26, BUG-01; trước là `10_000`); dev không có `requireTLS` / `tls`, `pool: false`; `auth` chỉ có khi đủ cặp USER / PASS | Tự động API – unit `mailer.test.ts` | Pass |
| TC-088b | BUG-01 (timeout từng giai đoạn < timeout tổng) | So các hằng số timeout của `mailer.ts` với `SEND_TIMEOUT_MS` | Kết nối / chào / socket đều < 10.000 ms | Tự động API – unit `mailer.test.ts` | Pass |
| TC-088c | Review bảo mật M-1 (TLS khi production) | `NODE_ENV=production`, có `SMTP_HOST`: `SMTP_SECURE=false` (587) và `true` (465) | `false` → `requireTLS: true`; `true` → `requireTLS: false`; cả hai `tls.minVersion = "TLSv1.2"`, không có `rejectUnauthorized` | Tự động API – unit `mailer.test.ts` | Pass |
| TC-089 | BR-10, design 3.3 (`.env.example`, CI) | Đọc `api/.env.example` (không đọc `.env`); chạy bước CI "Chạy thử server production" không có `SMTP_HOST` | `.env.example` có khối "Email (bước 12)" với giá trị Mailpit và chú thích "để trống SMTP_HOST = tắt email", không có mật khẩu thật; server production khởi động được | Thủ công (review) + CI | Pass (review 2026-11-26: `api/.env.example` có khối "Email (bước 12)", giá trị Mailpit, "ĐỂ TRỐNG SMTP_HOST = TẮT EMAIL", `SMTP_USER` / `SMTP_PASS` trống; bước CI "Chạy thử server và gọi /api/health" chạy `NODE_ENV=production` không có `SMTP_HOST` – kết quả CI xem trên Pull Request) |

### 8. Log (BR-11; design 3.4, 8.14)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-090 | BR-11 (định dạng) | Gây ra `sent`, `failed` (sau 3 lần), `skipped` (`demo_domain`, `recipient_limit`, `invalid_recipient`, `queue_full`, `not_found`) | Mỗi việc **1** dòng kết quả cuối dạng `[email] kind=… ref=booking:<id>\|recurring:<id>\|customer:<id> result=… attempts=… [reason=…] [error=…] to=x***@domain`; mỗi lần thử lỗi có 1 dòng `warn`; `sent` / `skipped` dùng `info`, `failed` dùng `warn` / `error` | Tự động API – unit `log.test.ts`; `notifications.resilience.int.test.ts` | Pass |
| TC-091 | BR-11, AC-05.1 (**bắt buộc**, không lộ – design 8.14) | Env test đặt `SMTP_PASS="QA-SECRET-PASS-123"`; transport ném lỗi có `message` chứa mật khẩu, địa chỉ đầy đủ và `response` SMTP; chạy cả 7 sự kiện + các ca `failed` / `skipped`; gom mọi đối số `console.*` | Không dòng nào chứa: `QA-SECRET-PASS-123`, địa chỉ đầy đủ của KA, tiêu đề thư, đoạn HTML / text, lý do huỷ, tên KA, `err.message`; `error=` chỉ là `code` / `responseCode` | Tự động API – `notifications.resilience.int.test.ts` | Pass |

### 9. Định dạng VN và parity web ↔ api (BR-06; design 3, FE-1)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-095 | BR-06 (BE-2) | Unit `vnFormat`: `formatVnd`, `formatWeekdayDate` (đủ Thứ Hai … Chủ Nhật), `formatTimeRange` (`24:00`, qua nửa đêm UTC), `formatDateTimeVn` ("18:00 27/11/2026"), `formatDate`, `formatRecurrence`; chạy với `TZ=America/New_York` | Đúng chuỗi mong đợi; `270.000 ₫` có U+00A0; kết quả không phụ thuộc `TZ` máy | Tự động API – unit `api/src/lib/vnFormat.test.ts` | Pass |
| TC-096 | BR-06, FE-1 (**bắt buộc**, parity) | Cùng bộ dữ liệu (00:30 VN = 17:30Z hôm trước, `23:00 – 24:00`, Chủ Nhật, `0`, `1234567`, chuỗi `Decimal` `"90000.00"`, ngày cuối năm `31/12/2026 23:30`) qua hàm `web/src/lib/format.ts` và `api/src/lib/vnFormat.ts` | Mọi cặp **giống hệt từng ký tự**; máy chưa cài `api/` thì bỏ qua như các `*.parity.test.ts` khác | Tự động web – `web/src/lib/format.parity.test.ts` | Pass |

### 10. Hồi quy các chức năng có sẵn

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-100 | `booking` (chống đặt trùng) | Chạy `api/src/modules/bookings/*.test.ts`, đặc biệt `booking.concurrency.int.test.ts` | Pass không sửa kỳ vọng; test 2 request song song vẫn chỉ 1 thành công | Tự động API – test có sẵn | Pass |
| TC-101 | `recurring-booking` | Chạy `api/src/modules/recurring/*.test.ts`; kiểm `cancelSeries` trả `{ count, candidateIds }` nhưng response MRC / ARC không đổi | Pass; `candidateIds` chỉ là các id thuộc chuỗi | Tự động API – test có sẵn + `notifications.cancel.int.test.ts` | Pass |
| TC-102 | `my-account` | Chạy `api/src/modules/me/*.test.ts` (`me.bookings`, `me.concurrency`) | Pass không sửa kỳ vọng | Tự động API – test có sẵn | Pass |
| TC-103 | `admin-bookings` | Chạy `api/src/modules/admin-bookings/*.test.ts` (cancel, concurrency, demo, rateLimit) | Pass không sửa kỳ vọng | Tự động API – test có sẵn | Pass |
| TC-104 | `people` | Chạy `api/src/modules/people/*.test.ts`; `cancelUpcomingOfCustomerAsAdmin` trả `{ count, candidateIds }` | Pass; `cancelledCount` trong response giữ nguyên ý nghĩa | Tự động API – test có sẵn | Pass |
| TC-105 | Toàn bộ | `cd api && npm run lint && npm run typecheck && npm test`; `cd web && npm run lint && npm run typecheck && npm test && npm run build` | Tất cả pass; không cảnh báo unhandled rejection; thời gian `npm test` không tăng do chờ thật 30 giây / 2 phút; các file test cũ không để lại việc gửi nền (không có log `not_found` lạ sau khi dọn dữ liệu) | Tự động API + web | Pass |

### 11. Mutation

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-110 | Độ mạnh của test | `npx tsx scripts/mutate-email.ts` với các đột biến: (1) chuyển `notify` vào trong callback `$transaction` / trong `run` của `withDeadlockRetry`; (2) `await` việc gửi trước khi trả response; (3) gọi `notify` trước khi kiểm `count` (huỷ không đổi dòng vẫn gửi); (4) bỏ escape trong tag `html`; (5) đưa tên khách vào tiêu đề; (6) `to` kèm tên hiển thị; (7) đổi thứ tự / giá trị `delays` (30 s ↔ 2 phút); (8) coi 5xx là lỗi tạm thời; (9) bỏ kiểm `@demo.local`; (10) hạn mức 20 → 21; (11) bỏ `maskEmail` trong log; (12) log `err.message`; (13) bỏ điều kiện `cancelled_at = now` khi đọc buổi đã huỷ; (14) sự kiện 7 có link `/account/bookings`; (15) không bỏ `/` cuối `WEB_URL`; (16) bỏ `.catch` ở promise nền; (17) bảng không giới hạn 50 dòng; **thêm sau review (2026-11-26):** (18) `ETIMEOUT_LOCAL` vẫn thử lại; (19) bỏ hạn mức tổng; (20) khoá Gmail không bỏ dấu chấm; (21) production không `requireTLS`; (22) `SMTP_FROM` cho phép `, ; "`; (23) bỏ lưới try/catch + `.catch` cuối của việc nền; (24) bỏ rào `NODE_ENV=test`; (25) "vẫn giữ" tính cả đúng +24 giờ; (26) bỏ hạn mức tài khoản; (27) thư Quản lý bị chặn / tính hạn mức; (28) cảnh báo hạn mức tổng mọi lần | Mọi đột biến bị ít nhất 1 test bắt (in danh sách đột biến sống nếu có) | Tự động API – `api/scripts/mutate-email.ts` | Pass (Backend chạy lại 2026-11-26 sau sửa review: 28/28 bị bắt; tasks 27/27) |

### 12. Thủ công qua Mailpit (Phụ lục requirements / design)

**QA 2026-11-26:** máy QA chưa có Mailpit (không có thư mục `C:\tools\mailpit`, không có trong PATH, không có Docker) – theo yêu cầu không tự cài, nên 9 TC dưới đây để chủ dự án kiểm khi nghiệm thu. Các ý tự động được của chúng đã có test tương ứng (TC-001, 003, 005, 008, 010, 012, 040, 043, 050, 056, 086).

Chuẩn bị chung: chạy Mailpit `C:\tools\mailpit\mailpit.exe --smtp 127.0.0.1:1025 --listen 127.0.0.1:8025`; `api/.env` do chủ dự án tự sửa theo `.env.example` (QA không đọc `.env`); `cd api && npm run db:seed && npm run dev`; mở `http://localhost:8025`.

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-120 | AC-01.1, AC-01.2, BR-06 | Postman "Khách – Đặt sân" → "Đặt sân một lần" bằng `customer@demo.local` (hoặc web `/booking/new`) | Mailpit có 1 thư, tiêu đề đúng, dấu tiếng Việt hiển thị đúng ở tiêu đề và người gửi; tab HTML đủ thông tin; tab Text đủ thông tin và URL; "HTML Check" của Mailpit không báo lỗi nghiêm trọng; xem trước khổ điện thoại (375 px) đọc được, không cuộn ngang; bấm "Xem đơn của tôi" mở `http://localhost:3000/account/bookings` | Thủ công – Mailpit + Postman | Thủ công – chờ nghiệm thu |
| TC-121 | AC-02.1, AC-03.2 | Postman "Khách – Đặt định kỳ" → "Đặt chuỗi", rồi "Huỷ cả chuỗi" (`customer@demo.local`) | 1 thư xác nhận chuỗi (bảng đủ buổi, tổng tiền), 1 thư huỷ chuỗi; không có nhiều thư lẻ | Thủ công – Mailpit + Postman | Thủ công – chờ nghiệm thu |
| TC-122 | AC-03.1, AC-03.3 | Postman "Khách – Tài khoản" → "Huỷ đơn", rồi "Huỷ lại → 409 BOOKING_ALREADY_CANCELLED" | Đúng 1 thư "Đã huỷ đơn #…"; lần huỷ lại không có thư | Thủ công – Mailpit + Postman | Thủ công – chờ nghiệm thu |
| TC-123 | AC-04.1, AC-04.2, AC-04.5 | `admin@demo.local`: Postman "Quản lý – Đơn đặt sân" → "Huỷ hộ" (sửa lý do thành `<b>Sân</b> <script>alert(1)</script>`), "Huỷ phần còn lại của chuỗi" (chuỗi của `khach2@demo.local`) | Thư tới đúng khách chủ đơn; lý do hiện nguyên văn dạng chữ, không in đậm, không chạy script; có tên + địa chỉ cụm, không có tên Quản lý | Thủ công – Mailpit + Postman | Thủ công – chờ nghiệm thu |
| TC-124 | AC-04.3 | Postman "Quản lý – Nhân viên, khách hàng" → "Đăng ký khách tạm …" → "Khách tạm đặt 1 đơn" → "Ngừng khách kèm huỷ đơn → 200 cancelledCount 1" → "Mở lại khách → 200" | Thư xác nhận đặt + 1 thư "Sân đã huỷ 1 đơn của bạn" không có link, có "Vui lòng liên hệ sân"; mở lại khách không có thư | Thủ công – Mailpit + Postman | Thủ công – chờ nghiệm thu |
| TC-125 | AC-05.1, AC-05.2, BR-04, BR-11 | (a) Tắt Mailpit, đặt 1 đơn; bật lại Mailpit trong vòng 2 phút sau lần lỗi đầu. (b) Tắt Mailpit, đặt 1 đơn, để tắt ~3 phút | Cả hai: đặt sân trả `201` ngay. (a) Thư đến ở lần thử sau, đúng 1 thư; (b) log `result=failed attempts=3` sau khoảng 2,5 phút, có mã đơn, loại, mã lỗi, địa chỉ đã che; terminal không có mật khẩu SMTP hay nội dung thư; API vẫn chạy | Thủ công – Mailpit + terminal API | Thủ công – chờ nghiệm thu |
| TC-126 | AC-05.3 | Chủ dự án để trống `SMTP_HOST` trong `api/.env`, khởi động lại `npm run dev`, đặt / huỷ 1 đơn | Đúng 1 dòng "Email đang tắt (thiếu SMTP_HOST)" lúc khởi động; đặt / huỷ thành công; Mailpit không có thư; không log lỗi | Thủ công – terminal API | Thủ công – chờ nghiệm thu |
| TC-127 | BR-09 (header thư thô) | Trong Mailpit mở "Raw" / "Headers" của thư TC-120 và TC-123 | Một người nhận ở `To` (chỉ địa chỉ), không `Cc` / `Bcc` / `Reply-To`; `Message-ID` dạng `<email-…@sfm.local>`; `Subject` mã hoá UTF-8 đúng | Thủ công – Mailpit | Thủ công – chờ nghiệm thu |
| TC-128 | BR-10, design BE-9 (tài liệu) | Đọc `docs/api/README.md` mục "Email khi chạy dev (Mailpit)" và checklist deploy bước 14 | Làm theo được từ đầu đến cuối trên Windows; có đủ biến email; ghi rõ tài khoản `@demo.local` không nhận email trên bản demo và giới hạn "mất email khi khởi động lại" | Thủ công – review tài liệu | Thủ công – chờ nghiệm thu |

## Tổng hợp

| Nhóm | Số TC | Tự động API | Tự động web | Thủ công |
| --- | --- | --- | --- | --- |
| 1. Sự kiện gửi / không gửi | 17 | 17 | 0 | 0 |
| 2. Nội dung | 15 | 15 | 0 | 0 |
| 3. Bảo mật | 6 | 6 | 0 | 0 |
| 4. Sau commit, chịu lỗi, thử lại | 15 | 15 | 0 | 0 |
| 5. Đồng thời | 5 | 5 | 0 | 0 |
| 6. Demo, hạn mức | 9 | 9 | 0 | 0 |
| 7. Cấu hình env | 13 | 12 | 0 | 1 |
| 8. Log | 2 | 2 | 0 | 0 |
| 9. Định dạng VN, parity | 2 | 1 | 1 | 0 |
| 10. Hồi quy | 6 | 6 | 0 | 0 |
| 11. Mutation | 1 | 1 | 0 | 0 |
| 12. Thủ công Mailpit | 9 | 0 | 0 | 9 |
| **Tổng** | **100** | **89** | **1** | **10** |

Theo loại (mỗi TC tính một lần theo mục đích chính):

| Loại | Số TC | Mã |
| --- | --- | --- |
| Thành công | 15 | 001, 003, 005, 006, 008, 010, 011, 012, 016, 024, 030, 056, 088, 095, 096 |
| Lỗi / không gửi | 9 | 002, 004, 007, 009, 013, 014, 015, 050, 057 |
| Biên | 16 | 020, 021, 022, 023, 025, 026, 027, 029, 031, 032, 058, 059, 060, 061, 080, 084 |
| Bảo mật / quyền / demo / hạn mức / log / cấu hình | 20 | 017, 028, 040..045, 075..078, 081, 082, 083, 085, 086, 087, 090, 091 |
| Sau commit + đồng thời | 9 | 051, 052, 053, 054, 065..069 |
| Hồi quy, mutation, CI, thủ công | 18 | 055, 089, 100..105, 110, 120..128 |

Ánh xạ test bắt buộc design mục 8 → TC: 8.1 → 001 · 8.2 → 002 · 8.3 → 065 · 8.4 → 003, 004 · 8.5 → 005, 007 · 8.6 → 066 · 8.7 → 008, 009 · 8.8 → 040 · 8.9 → 012, 013 · 8.10 → 050, 051, 052 · 8.11 → 056, 057 · 8.12 → 043 · 8.13 → 075, 077 · 8.14 → 091 · 8.15 → 086.

Ánh xạ AC → TC: AC-01.1 → 001, 120 · AC-01.1b → 027 · AC-01.2 → 024, 120 · AC-01.3 → 002 · AC-01.4 → 065 · AC-02.1 → 003, 121 · AC-02.2 → 004, 069 · AC-03.1 → 005, 122 · AC-03.1b → 006 · AC-03.2 → 008, 121 · AC-03.3 → 007, 009, 122 · AC-03.4 → 066 · AC-04.1 → 010, 032, 123 · AC-04.1b → 031 · AC-04.2 → 011, 123 · AC-04.3 → 012, 013, 029, 124 · AC-04.4 → 014 · AC-04.5 → 040, 123 · AC-05.1 → 050, 051, 091, 125 · AC-05.2 → 056, 125 · AC-05.3 → 086, 126 · AC-05.3b → 085 · AC-05.3c → 083 · AC-05.4 → 061, 087 · AC-05.5 → 075, 076.

## Câu hỏi cho BA

Tiêu chí mơ hồ / chưa nói rõ phát hiện khi viết test case. **Đã chốt 2026-11-25:** chủ dự án đồng ý mọi đề xuất; requirements.md (mục 5, AC-01.1b, AC-04.1b, AC-05.3c và các BR liên quan) và design.md đã sửa theo. Các TC ghi `[Q-QA-xx]` giữ nguyên nội dung.

- [x] **Q-QA-01 – Sự kiện 7 có hoàn toàn không có link?** Design 3.1 ghi "Không có link" nhưng không nói rõ có giữ link "Đặt sân khác" (`/venues`, trang công khai, không cần đăng nhập) hay không. *Đề xuất:* không có link nào (khách đang bị ngừng, mời đặt sân khác là lạ). TC-012, TC-025. **Chốt:** theo đề xuất.
- [x] **Q-QA-02 – Đặt đơn khi còn dưới 24 giờ: email ghi hạn huỷ thế nào?** AC-01.1 luôn ghi "hạn huỷ = startAt − 24h"; với đơn đặt sát giờ, hạn này đã qua lúc khách nhận email. *Đề xuất:* thay bằng câu "Đơn này không huỷ online được vì còn dưới 24 giờ". TC-027. **Chốt:** theo đề xuất.
- [x] **Q-QA-03 – Dòng liên hệ khi sự kiện 7 có đơn ở nhiều cụm.** Design chỉ có một mẫu "liên hệ sân {tên cụm} – {địa chỉ}". *Đề xuất:* liệt kê mỗi cụm một lần (tên – địa chỉ), theo thứ tự xuất hiện trong bảng. TC-029. **Chốt:** theo đề xuất.
- [x] **Q-QA-04 – Sự kiện 5, 6 gửi cho khách đã bị ngừng** (Quản lý huỷ hộ sau khi ngừng không kèm huỷ). Link "Xem đơn của tôi" vô dụng vì khách không đăng nhập được. *Đề xuất:* khi `users.is_active = false` lúc dựng thư thì bỏ link "Xem đơn của tôi", ghi "Vui lòng liên hệ sân" như sự kiện 7. TC-031. **Chốt:** theo đề xuất.
- [x] **Q-QA-05 – Sự kiện 5 trên một buổi của chuỗi có thêm "Buổi k/n"?** TL-5 chỉ nói cho khách huỷ lẻ (sự kiện 3); design 3.1 nói chung "nếu đơn là một buổi của chuỗi thì thêm". *Đề xuất:* có, áp cho cả sự kiện 3 và 5. TC-032. **Chốt:** theo đề xuất.
- [x] **Q-QA-06 – Ngưỡng "thời gian bình thường" của AC-05.1.** *Đề xuất:* dùng ngưỡng design 6: với transport treo, request đặt / huỷ trả trong < 1 giây trên máy test. TC-051. **Chốt:** theo đề xuất.
- [x] **Q-QA-07 – Phân loại `EAUTH` (sai tài khoản SMTP, thường `535`) và lỗi không có `responseCode`.** Design chỉ nêu `5xx` / `EENVELOPE` là vĩnh viễn. *Đề xuất:* `EAUTH` luôn là vĩnh viễn (không thử lại – sai mật khẩu không tự hết sau 2,5 phút, thử nhiều có thể bị nhà cung cấp khoá); lỗi lạ không mã → tạm thời. TC-057. **Chốt:** theo đề xuất.
- [x] **Q-QA-08 – `MAX_PENDING = 500` có tính các việc đang chờ thử lại?** *Đề xuất:* có – tính mọi việc chưa có kết quả cuối (đang gửi + chờ thử lại), vì đó mới là thứ chiếm bộ nhớ khi SMTP chết lâu. TC-060. **Chốt:** theo đề xuất.
- [x] **Q-QA-09 – So khớp tên miền `demo.local`.** Có phân biệt hoa thường, có tính tên miền con (`a@x.demo.local`)? *Đề xuất:* không phân biệt hoa thường; bỏ qua cả `@demo.local` và `*.demo.local`; không bỏ qua `demo.local@gmail.com` hay `@demo.local.evil.com`. TC-075. **Chốt:** theo đề xuất.
- [x] **Q-QA-10 – Cách đếm hạn mức 20 email / 24 giờ.** Khoá đếm có chuẩn hoá chữ thường? Việc gửi lỗi hẳn có tính? *Đề xuất:* khoá = email chữ thường; mỗi việc đã vượt guard tính 1 lần bất kể kết quả cuối (sent / failed); việc bị `skipped` không tính. TC-077, TC-078. **Chốt:** theo đề xuất.
- [x] **Q-QA-11 – `WEB_URL` có path / query.** Design ghi "chỉ là origin" nhưng không nói sai thì lỗi hay tự cắt. *Đề xuất:* lỗi khởi động ở mọi môi trường (không âm thầm cắt, tránh link sai); chỉ tự bỏ `/` cuối. Kèm: `SMTP_FROM` "giá trị mẫu `sfm.local`" hiểu là tên miền của địa chỉ bằng `sfm.local` (không phân biệt hoa thường). TC-083, TC-085. **Chốt:** theo đề xuất.

## Bug

### BUG-01 – Timeout 10 giây của mình hết trước khi SMTP xong → khách có thể nhận 2 thư cùng thao tác (Thấp) – ĐÃ SỬA 2026-11-26

- **File:** `api/src/modules/notifications/retry.ts` (`sendOnce`, `sendWithRetry`); liên quan `mailer.ts` (timeout Nodemailer 10 giây **mỗi giai đoạn**).
- **Vi phạm:** BR-01 "tối đa 1 email / thao tác"; log ghi `sent attempts=2` trong khi thực tế đã gửi 2 lần.
- **Nguyên nhân:** `sendOnce` dùng `Promise.race` giữa `transport.send` và timer 10 giây. Khi timer thắng, lần gửi đầu **không bị huỷ** – Nodemailer vẫn chạy tiếp (timeout của nó tính riêng cho kết nối / chào / socket, tổng có thể > 10 giây) và có thể giao thư thành công; 30 giây sau `sendWithRetry` gửi lần 2 → thư thứ hai (cùng `Message-ID`, một số hộp thư không gộp).
- **Tái hiện (QA, tsx, không cần DB):** `MemoryTransport` với `behavior` lần 1 xong sau 150 ms, lần 2 xong ngay; gọi `sendWithRetry(t, mail, { timeoutMs: 100, delays: [50, 50] })`, chờ thêm 300 ms.
- **Mong đợi:** đúng 1 thư tới khách (hoặc lần thử sau không gửi khi lần trước có thể đã giao) và log khớp thực tế.
- **Thực tế:** `{"ok":true,"attempts":2}`, `outbox = 2` (2 thư đã giao).
- **Mức độ:** Thấp – chỉ xảy ra khi SMTP thật chậm > 10 giây nhưng vẫn giao được; không ảnh hưởng đặt / huỷ, không lộ dữ liệu. Hướng sửa gợi ý (developer quyết): đặt timeout của mình lớn hơn tổng timeout Nodemailer, hoặc coi `ETIMEOUT_LOCAL` là "không rõ kết quả" và không thử lại, hoặc đóng transporter khi hết giờ; thêm test unit cho ca này trong `retry.test.ts`.

Không có TC nào Fail: TC-058 chỉ kiểm transport treo hẳn (không bao giờ xong), nên không bắt được ca "chậm rồi vẫn xong".

- **Đã sửa (2026-11-26, Backend, chủ dự án đồng ý):** timeout Nodemailer 5 / 5 / 8 giây (< 10 giây); hết 10 giây phía mình (`ETIMEOUT_LOCAL`) thì **không thử lại** (at-most-once), log `failed … reason=timeout_unknown`; lỗi Nodemailer tự báo vẫn thử lại. Test tái hiện: TC-062 (outbox đúng 1 thư); TC-058 đổi kỳ vọng. ADR-0014 mục "Cập nhật 2026-11-26", design 2.2.

## Kết quả lệnh

```
QA 2026-11-26, branch feature/email (MySQL test local cổng 3307; api rồi web, chạy tuần tự)

cd api && npm run lint && npm run typecheck && npm test   (trước khi thêm test QA)
  lint: 0 lỗi · typecheck: pass
  Test Files 148 passed (148) · Tests 2774 passed (2774) · 407,9 s

cd api && npm run lint && npm run typecheck && npm test   (sau khi thêm notifications.qa.int.test.ts)
  lint: 0 lỗi · typecheck: pass
  Test Files 149 passed (149) · Tests 2777 passed (2777) · 324,9 s
  không có log "not_found" / unhandled rejection trong output (TC-105)

TZ=America/New_York npx vitest run templates, vnFormat, retry, recipientGuard
  Test Files 5 passed (5) · Tests 106 passed (106)            (TC-021, TC-095)

cd api && npx tsx scripts/mutate-email.ts
  17/17 đột biến bị bắt                                       (TC-110)

cd web && npm run lint && npm run typecheck && npm test && npm run build
  (SITE_URL=http://localhost:3000 API_URL=http://localhost:5000 cho build)
  lint: 0 lỗi · typecheck: pass
  Test Files 114 passed (114) · Tests 2009 passed (2009)
  build: Compiled successfully, 8/8 trang tĩnh
  (lần lint đầu báo SyntaxError giả trong node_modules/axe-core – file trên đĩa không hỏng,
   chạy lại pass; nghi do máy tải nặng, không phải lỗi code)

Mailpit: không có trên máy → TC-120..128 Thủ công – chờ nghiệm thu.
Cuối cùng: cd api && npm run db:seed
```
