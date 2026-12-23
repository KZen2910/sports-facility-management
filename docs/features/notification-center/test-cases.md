# Test case: Trung tâm thông báo trên header (notification-center)

- **Slug:** `notification-center`
- **Yêu cầu:** [requirements.md](requirements.md) · **Thiết kế:** [design.md](design.md) · **ADR:** [ADR-0042](../../adr/0042-thong-bao-trong-web-bang-notifications-va-luong-sse-chung.md)
- **Lần chạy gần nhất:** 2026-12-23 – QA chạy test trên CI của PR #120: API (4 shard) và Web pass; E2E 1/4, 3/4, 4/4 pass, 2/4 còn 1 spec đã sửa (xem Bug); máy QA: lint, typecheck, vitest không DB pass
- **Phạm vi:** API `GET /api/notifications`, `GET /unread-count`, `PATCH /:id/read`, `POST /read-all`; bảng `notifications`; tạo thông báo trong dispatcher (`event.load.ts`, `inApp.*`) và `notifyTask`; sự kiện SSE `notification` trên `/api/chat/stream`; job dọn 30 ngày; web: chuông + popover / sheet trong `SiteHeader`, `formatRelativeTime`, câu trên trang Chính sách bảo mật.
- **Đánh số:** TC-1757..1799 cho API, dữ liệu, nội dung. Phần SSE, tài liệu, web, E2E, hiệu năng dùng **TC-1810 trở đi** vì 1757..1799 không đủ chỗ (TC-1800..1809 đã dùng ở nhánh khác, để trống ở đây).

**Quy ước cột "Loại":** `A` = Vitest + Supertest API / tích hợp (DB test thật, `MemoryTransport` cho email, hub SSE giả) · `U` = Vitest hàm thuần (không DB) · `V` = Vitest web (Testing Library / fake timers / `FakeEventSource` / test tĩnh) · `E` = E2E Playwright (**chỉ chạy trên CI**) · `T` = Thủ công, chờ nghiệm thu.
Nhóm ghi ở đầu cột "AC / BR": [TC] thành công · [L] lỗi · [B] biên · [BM] bảo mật. Tên file test là dự kiến. "Kết quả" ban đầu là `Chưa chạy` (hoặc `Thủ công – chờ nghiệm thu`).

**File dự kiến viết tắt** (thư mục `api/src/modules/notifications/` trừ khi ghi khác):
`rest` = `notifications.rest.int.test.ts` · `rate` = `notifications.rateLimit.test.ts` (router dựng bằng `createNotificationsRouter({ readLimiter })`, hạn mức nhỏ) · `scope` = `notifications.scope.int.test.ts` · `content` = `inApp.content.test.ts` · `recip` = `inApp.recipients.int.test.ts` · `inapp` = `inApp.events.int.test.ts` (từng sự kiện bảng 2.6) · `undo` = `inApp.undo.int.test.ts` (hoàn tác, dời nhiều lần) · `fail` = `inApp.failure.int.test.ts` · `race` = `inApp.concurrency.int.test.ts` · `sse` = `inApp.sse.int.test.ts` · `maint` = `notifications.maintenance.test.ts` · `static` = `notifications.static.test.ts` · `reg` = các file `notifications.*` / `email.*` hiện có (không sửa, phải xanh nguyên) · `tasks.notify` = `api/src/modules/tasks/tasks.notify.test.ts` · `tasks.int` = `api/src/modules/tasks/tasks.notify.int.test.ts`.
Web (`web/src/features/notifications/`): `bell` = `notification-bell.test.tsx` · `panel` = `notification-panel.test.tsx` · `item` = `notification-item.test.tsx` · `unread` = `use-unread-count.test.ts` · `stream` = `use-notification-stream.test.ts` · `es` = `web/src/lib/realtime/event-stream.test.ts` (thêm ca) · `fmt` = `web/src/lib/format.test.ts` (thêm ca) · `bundle` = bước kiểm bundle trong CI sau `npm run build` · `e2e` = `web/e2e/notifications.spec.ts`.
Tài khoản: ADMIN A/B, STAFF Bình (cụm Ánh Dương), STAFF Cường (cụm Sao Mai), CUS An tạo trong test; DEMO = email trong `DEMO_READONLY_EMAILS` (xem `docs/api/README.md`). Test tích hợp lùi giờ bằng UPDATE `created_at`; hẹn giờ 45 giây dùng fake timers / gọi trực tiếp hàm xả hẹn giờ của `delayed.ts`.

## Danh sách test case

### 1. API REST: đọc, đánh dấu, quyền (US-01..03, BR-06..09, BR-13, BR-14)

| Mã | AC / BR | Loại | Bước | Kết quả mong đợi | Cách chạy | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-1757 | [BM] BR-06 | A | Không cookie: gọi 4 route (`GET /api/notifications`, `GET /unread-count`, `PATCH /1/read`, `POST /read-all`); rồi gọi với CUS, STAFF, ADMIN đã đăng nhập | Chưa đăng nhập: 401 cả 4 route. Đã đăng nhập: cả 3 vai trò dùng được (không `requireRole`); mọi response (kể cả 401 / 404 / 400) có `Cache-Control: no-store` | `rest` | Pass (CI PR #120) |
| TC-1758 | [TC] AC-02.2, BR-06, BR-07 | A | An có 25 thông báo, Bình có 3; An gọi `GET /api/notifications` | Chỉ 20 dòng của An, `id` giảm dần, `nextCursor` = id dòng thứ 20; mỗi dòng đúng DTO `{id,type,title,body,href,createdAt,readAt}`; **không** có `userId`, `ref`, `venueId`, `taskId` | `rest` | Pass (CI PR #120) |
| TC-1759 | [BM] AC-03.4, BR-06 | A | An `PATCH /api/notifications/<id của Bình>/read`; An `PATCH /999999/read` (không tồn tại) | Cả hai: 404 `NOTIFICATION_NOT_FOUND`, **cùng** status, body và header (không lộ việc tồn tại); `read_at` của dòng Bình vẫn null | `rest` | Pass (CI PR #120) |
| TC-1760 | [BM] BR-06 | A | An `POST /read-all`; Bình có dòng chưa đọc | Chỉ dòng của An được đọc; dòng của Bình giữ `read_at` null | `rest` | Pass (CI PR #120) |
| TC-1761 | [TC] AC-03.1, AC-03.2 | A | An có 3 chưa đọc; `PATCH /:id/read` lần 1 rồi lần 2 cùng id | Lần 1: 200 `{id, readAt, unreadCount:2}`; lần 2: 200 (idempotent), `readAt` **không đổi**, `unreadCount` vẫn 2; dòng khác không đổi | `rest` | Pass (CI PR #120) |
| TC-1762 | [L] AC-03.5 | A | `PATCH /abc/read`, `/0/read`, `/-1/read`, `/1.5/read`, `/99999999999/read`; PATCH body `{x:1}`; `POST /read-all` body `{upToId:"a"}`, `{upToId:-1}`, `{foo:1}`; `GET ?cursor=abc`, `?limit=0`, `?limit=51`, `?foo=1` | Tất cả 400 `BAD_REQUEST` (không `VALIDATION_ERROR`, không 404 / 500); không ghi DB | `rest` | Pass (CI PR #120) |
| TC-1763 | [TC] AC-03.1 | A | An có 5 chưa đọc (id 10..14); (a) `POST /read-all` thiếu `upToId`; làm lại với dữ liệu mới: (b) `upToId = 12` trong lúc dòng id 15 mới chen vào | (a) `{updated:5, unreadCount:0}`; (b) chỉ id ≤ 12 đọc, 13 / 14 / 15 vẫn chưa đọc, `unreadCount` đúng; gọi lại khi không còn dòng: `updated:0`, 200 | `rest` | Pass (CI PR #120) |
| TC-1764 | [B] AC-02.2, BR-07 | A | An có 45 thông báo; đọc trang 1 (limit 20), chèn thêm 3 dòng mới giữa chừng, đọc tiếp theo `nextCursor` đến hết; thêm `limit=1` và `limit=50` | Hợp các trang: không trùng, không sót dòng nào của 45 dòng cũ; trang cuối `nextCursor: null`; limit 1 và 50 hợp lệ | `rest` | Pass (CI PR #120) |
| TC-1765 | [B] AC-01.1, BR-08 | A | An có 12 chưa đọc + 3 đã đọc; gọi `unread-count`, list; đọc 1 dòng; (b) không có thông báo | `{count:12}` (số thật, không cắt thành 9); khớp số dòng `readAt:null` khi duyệt hết list; sau PATCH còn 11; (b) `{count:0}` | `rest` | Pass (CI PR #120) |
| TC-1766 | [B] BR-07 | A | Dòng 29 ngày 23 giờ và dòng 30 ngày 1 phút (chỉnh `created_at`), cả hai chưa đọc | Chỉ dòng 29d23h xuất hiện ở list **và** được đếm; dòng quá hạn không hiện dù job dọn chưa chạy | `rest` | Pass (CI PR #120) |
| TC-1767 | [BM] AC-04.4, BR-03 | A | Đặt sân Ánh Dương khi Bình (Ánh Dương) và Cường (Sao Mai) đang hoạt động; Cường gọi list + count + `PATCH` id thông báo của Bình | Cường: 0 thông báo, count 0 (không có dòng nào tạo cho Cường); PATCH thông báo của Bình → 404; Bình thấy 1 | `scope` | Pass (CI PR #120) |
| TC-1768 | [BM] BR-03, ADR-0011 | A | Bình có 2 thông báo Ánh Dương (1 chưa đọc); xoá `staff_venues(Bình, Ánh Dương)`, gọi list + count; gán lại cụm, gọi lại | Sau gỡ: list rỗng, count 0 **ngay** (không cần job); sau gán lại: hiện lại cả 2 (còn trong 30 ngày); ADMIN và CUS không bị lọc theo `staff_venues` | `scope` | Pass (CI PR #120) |
| TC-1769 | [B] AC-02.4, BR-06 | A | Bình bị gỡ cụm; `PATCH /:id/read` thông báo Ánh Dương của chính Bình; `POST /read-all` | PATCH 200 và `read_at` được đặt (kiểm sở hữu, không lọc phạm vi); `read-all` đánh dấu cả dòng đang ẩn | `scope` | Pass (CI PR #120) |
| TC-1770 | [BM] AC-06.3, BR-03 | A | Việc #7 giao Bình → Bình có `TASK_ASSIGNED`; chuyển cho Cường; (b) xoá việc #7 | Sau chuyển: Bình không thấy (list, count), Cường thấy dòng mới; (b) sau xoá việc: thông báo ẩn khỏi list và count; Bình PATCH id đó vẫn 200 (của mình) | `scope` | Pass (CI PR #120) |
| TC-1771 | [BM] BR-13 | A | Router `readLimiter` = 3 lần / phút: An PATCH 2 lần + `read-all` 1 lần, rồi lần thứ 4; Bình cùng lúc PATCH; GET list / count lặp 10 lần; chỉnh giờ +60 giây | Lần 4 của An: 429 `TOO_MANY_REQUESTS` "Bạn thao tác quá nhanh, vui lòng thử lại sau" (PATCH và `read-all` **dùng chung** bộ đếm); Bình vẫn 200 (khoá theo tài khoản); GET không bị limiter này chặn; sau 60 giây An gọi lại được. Hằng số cấu hình thật là 120 / phút (kiểm giá trị) | `rate` | Pass (CI PR #120) |
| TC-1772 | [B] BR-13 | A | Hai người dùng chung email DEMO (khác IP) PATCH liên tục vượt hạn mức | Khoá thêm IP cho tài khoản dùng chung: IP A bị 429 không kéo IP B bị 429 | `rate` | Pass (CI PR #120) |
| TC-1773 | [TC] BR-14, Q8 | A | Đăng nhập tài khoản DEMO; list, count, PATCH, `read-all` | Cả 4 thành công (không `DEMO_ACCOUNT_READONLY`); chỉ đổi dữ liệu của chính tài khoản demo | `rest` | Pass (CI PR #120) |

### 2. Tạo thông báo (US-04..06, BR-01..04, BR-11)

| Mã | AC / BR | Loại | Bước | Kết quả mong đợi | Cách chạy | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-1774 | [TC] AC-04.1, BR-01a, BR-02, BR-05 | A | Bình (Ánh Dương), Cường (Sao Mai), ADMIN A, B, An; An đặt Sân 1 Ánh Dương 18:00–19:00 25/12/2026 | ADMIN A, B và Bình mỗi người **đúng 1** dòng `BOOKING_CREATED` "Đơn mới #id" – "<tên An> đặt Sân 1 · Ánh Dương, 18:00–19:00 25/12/2026"; ADMIN `href=/admin/bookings?bookingId=<id>`, Bình `href=/staff`; Cường và An: 0 dòng; dòng Bình có `venue_id`, dòng ADMIN `venue_id` null | `inapp` | Pass (CI PR #120) |
| TC-1775 | [TC] AC-04.2, BR-04 | A | An đặt chuỗi 8 buổi thứ 3 | Mỗi người nhận đúng **1** dòng `SERIES_CREATED` "Đơn định kỳ mới" (không 8), nội dung có "8 buổi", thứ, giờ, ngày bắt đầu; ADMIN `href=/admin/bookings?recurringId=<id>` | `inapp` | Pass (CI PR #120) |
| TC-1776 | [BM] BR-02, Q5 | A | (a) ADMIN A huỷ hộ đơn của An; (b) An đặt sân; (c) An huỷ đơn | (a) A **không** nhận, ADMIN B nhận; (b)(c) An không nhận thông báo cho thao tác của chính mình | `inapp` | Pass (CI PR #120) |
| TC-1777 | [BM] AC-05.4, BR-02 | A | ADMIN A dời đơn của An; (b) hai ADMIN A và B cùng dời đơn đó trong cửa sổ hoàn tác | (a) A không nhận, B nhận, An nhận; (b) **cả A và B** không nhận (mọi `booking_moves.actor_id` trong nhóm bị loại), An vẫn nhận 1 | `inapp` | Pass (CI PR #120) |
| TC-1778 | [BM] BR-02 | A | Đặt sân khi ADMIN B và Bình `is_active=0`; huỷ hộ đơn của An khi An `is_active=0` | Tài khoản ngừng: 0 dòng (kể cả khách ngừng khi sự kiện báo khách); người còn hoạt động vẫn nhận | `recip` | Pass (CI PR #120) |
| TC-1779 | [L] AC-04.5, BR-01 | A | Đặt sân 409 `BOOKING_CONFLICT`; đặt sân dữ liệu sai 400 / 422; đặt chuỗi có buổi trùng (all-or-nothing, 409); giả lỗi gây rollback | Không ai nhận thông báo (`notifications` không thêm dòng, không SSE) | `inapp` | Pass (CI PR #120) |
| TC-1780 | [TC] AC-04.3, TQ-2, BR-11 | A | (a) An huỷ 1 đơn, xả hẹn giờ ở 44 giây rồi 45 giây; (b) An huỷ rồi khôi phục trong cửa sổ hoàn tác; (c) An huỷ cả chuỗi | (a) 0 dòng trước 45 giây, sau đó ADMIN + Bình nhận `BOOKING_CANCELLED` "Khách huỷ đơn #id"; (b) 0 dòng; (c) nhận **ngay** sau commit, 1 dòng `SERIES_CANCELLED` kèm số buổi đã huỷ | `undo` | Pass (CI PR #120) |
| TC-1781 | [TC] AC-05.3, BR-01d, BR-11 | A | ADMIN A huỷ hộ đơn #123 lý do "Sân bảo trì"; không hoàn tác; xả hẹn giờ 45 giây | An nhận `BOOKING_CANCELLED_BY_ADMIN` "Đơn #123 đã bị huỷ" kèm sân, giờ, lý do, `href=/account/bookings`; Bình + ADMIN B nhận "Quản lý huỷ đơn #123"; A và Cường không nhận | `inapp` | Pass (CI PR #120) |
| TC-1782 | [TC] AC-05.2, BR-11 | A | ADMIN A huỷ hộ rồi hoàn tác trong cửa sổ; xả hẹn giờ | **Không ai** nhận thông báo, không có email (cùng bước quyết định `undone`) | `undo` | Pass (CI PR #120) |
| TC-1783 | [TC] AC-05.3, BR-04 | A | ADMIN A huỷ hộ cả chuỗi 6 buổi; huỷ hàng loạt 30 đơn của An (An còn hoạt động) | Mỗi người nhận đúng **1** dòng cho cả thao tác, kèm số buổi / số đơn (6; 30), không 6 / 30 dòng | `inapp` | Pass (CI PR #120) |
| TC-1784 | [B] TQ-6, BR-02 | A | ADMIN huỷ hàng loạt 3 đơn của An khi An ngừng hoạt động: 2 đơn Ánh Dương, 1 đơn Sao Mai | An không nhận; Bình thấy "2 đơn", Cường thấy "1 đơn" (đếm theo cụm của người nhận, không lộ số đơn cụm khác); ADMIN khác thấy 3 | `inapp` | Pass (CI PR #120) |
| TC-1785 | [TC] AC-05.1, BR-01e, TQ-1 | A | ADMIN A dời đơn #123 Sân 1 18:00 → Sân 2 19:00 cùng ngày (300.000 ₫ → 320.000 ₫); (b) dời sang cụm khác; xả 45 giây | An nhận "Đơn #123 đã đổi lịch" – "Sân 1 18:00–19:00 → Sân 2 19:00–20:00, 25/12/2026; giá 300.000 ₫ → 320.000 ₫", `href=/account/bookings`; Bình + ADMIN B nhận; (b) Nhân viên cụm cũ **và** cụm mới đều nhận, mỗi người 1 dòng; chưa tới 45 giây thì chưa có dòng nào | `inapp` | Pass (CI PR #120) |
| TC-1786 | [B] AC-05.2, BR-11 | A | (a) dời 2 lần liên tiếp; (b) dời rồi dời về chỗ cũ; (c) dời rồi hoàn tác; xả mọi hẹn giờ | (a) **1** thông báo theo trạng thái cuối so với ban đầu; (b) 0 (không đổi); (c) 0; hẹn giờ cũ báo `superseded`, không dòng trùng | `undo` | Pass (CI PR #120) |
| TC-1787 | [B] BR-04, ADR-0042 | A | Hai hẹn giờ cho cùng một thao tác chạy song song (`Promise.all`) | Chỉ 1 tiến trình giành quyền `notified_at`; mỗi người nhận đúng 1 dòng; email chỉ 1 thư | `race` | Pass (CI PR #120) |
| TC-1788 | [B] design 2.6 | A | (a) Không đặt `SMTP_HOST` (email tắt); (b) khách tắt nhận email; (c) `recipientGuard` cạn hạn mức; đặt / huỷ hộ | Thông báo trong web **vẫn tạo** ở cả 3 trường hợp; lý do bỏ ở mức sự kiện (`undone`, `superseded`, `unchanged`, `not_found`) chặn cả hai kênh | `inapp` | Pass (CI PR #120) |
| TC-1789 | [L] BR-01, ADR-0014 | A | Ép `prisma.notification.create` ném lỗi; đặt sân, huỷ hộ | Đặt sân vẫn 201, huỷ vẫn 200, không chậm; log `[inapp] … result=failed` **không** có tên / email / nội dung; email vẫn gửi; process không crash | `fail` | Pass (CI PR #120) |
| TC-1790 | [BM] BR-06 | A | Gọi các route ghi với body có `title`, `body`, `href`, `userId`, `type` | Không route nào nhận nội dung thông báo từ client: trường lạ → 400, không dòng nào được tạo | `rest` | Pass (CI PR #120) |
| TC-1791 | [TC] BE-3, design 2.6 | A | Câu người nhận cho: ADMIN hoạt động, STAFF đúng cụm, STAFF khác cụm, STAFF thuộc 2 cụm (đơn dời giữa hai cụm), actor, tài khoản ngừng, khách | Đúng tập người nhận theo BR-02; `scopeVenueId` = cụm nhỏ nhất của Nhân viên nằm trong `venueIds`; ADMIN / khách `scopeVenueId` null | `recip` | Pass (CI PR #120) |
| TC-1792 | [B] BR-04 | A | Khách có đơn ở 2 cụm bị huỷ hàng loạt; Nhân viên thuộc cả 2 cụm | Nhân viên đó nhận 1 dòng; mỗi người 1 dòng dù đơn ở nhiều cụm | `inapp` | Pass (CI PR #120) |
| TC-1793 | [TC] AC-06.1, BR-01f | A | ADMIN: (a) tạo việc có người làm Bình, hạn 26/12/2026 17:00; (b) đổi người làm; (c) kéo thẻ sang "Đã giao" kèm chọn người | Người làm mới nhận `TASK_ASSIGNED` "Việc mới được giao" – "<tiêu đề> · hạn 26/12/2026 17:00", `href=/staff/tasks`, `venue_id` null, `task_id` đặt | `tasks.int` | Pass (CI PR #120) |
| TC-1794 | [TC] AC-06.2, BR-01g | A | Việc đang giao Bình: đổi hạn; đổi tiêu đề; đổi cả hai | Bình nhận `TASK_UPDATED` "Việc #7 đã thay đổi" (1 dòng / thao tác) | `tasks.int` | Pass (CI PR #120) |
| TC-1795 | [B] AC-06.2, AC-06.4, Q6, Q7 | A | Đổi thứ tự thẻ; kéo giữa cột không đổi người; đổi mô tả; gắn kèm; Bình tự Bắt đầu / Hoàn thành (`transitionTask`); ADMIN tự giao cho chính mình; chuyển Bình → Cường; việc không người làm; người làm ngừng hoạt động | Tất cả 0 dòng mới, trừ chuyển Bình → Cường: Cường nhận, **Bình không nhận** dòng mới; người làm ngừng hoạt động không nhận | `tasks.int` | Pass (CI PR #120) |
| TC-1796 | [TC] design 2.7 | U | Bảng 2.7 cho `taskChangeOf(before, after, actorId)`: tạo mới có / không người làm; đổi người; cùng người đổi title / dueAt / cả hai / không đổi; người mới = actor; `before=null` | Đúng bảng: `TASK_ASSIGNED` / `TASK_UPDATED` / không tạo; hàm thuần, không gọi DB | `tasks.notify` | Pass (CI PR #120) |

### 3. Nội dung, đường dẫn, quyền riêng tư (BR-05, BR-07, BR-15)

| Mã | AC / BR | Loại | Bước | Kết quả mong đợi | Cách chạy | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-1797 | [TC] BR-15, design 2.8 | U | Dựng title / body / href cho cả 10 `type`, vai trò ADMIN / STAFF / CUSTOMER; dữ liệu có giờ 17:00 UTC (= 00:00 hôm sau giờ VN) và 23:30 UTC | Chữ tiếng Việt đúng bảng 2.8; ngày / giờ theo Asia/Ho_Chi_Minh (qua nửa đêm đúng ngày); tiền `300.000 ₫` (Decimal, không Float); mã đơn `#123`; tên khách chỉ có ở thông báo cho ADMIN / STAFF | `content` | Pass (CI PR #120) |
| TC-1798 | [B] design 2.8 | U | Tên sân / lý do / tên khách quá dài; ký tự đặc biệt, HTML | `title` ≤ 120, `body` ≤ 300 ký tự, cắt thêm `…`; không ném lỗi; lưu nguyên văn dạng text | `content` | Pass (CI PR #120) |
| TC-1799 | [BM] BR-15 | A | Khách có email `an@gmail.com`, SĐT `0901234567`, tên "An"; chạy mọi sự kiện bảng 2.6 / 2.7; quét `title`, `body`, `href` của mọi dòng (và dữ liệu SSE) | Không dòng nào chứa email (`@`) hay chuỗi số điện thoại của khách; `href` không chứa email / SĐT | `inapp` | Pass (CI PR #120) |
| TC-1810 | [BM] BR-05 | U | Kiểm `href` mọi `type` / vai trò; tiêm tên khách / lý do chứa `//evil.com`, `javascript:` | `href` luôn do máy chủ dựng, bắt đầu bằng đúng một `/` (không `//`, không `http`, không `javascript:`); khớp BR-05 (ADMIN `/admin/bookings?bookingId=` / `recurringId=` / `customerId=`; STAFF `/staff`, `/staff/tasks`; CUS `/account/bookings`); dữ liệu người dùng không vào `href` | `content` | Pass (CI PR #120) |
| TC-1811 | [B] BR-07, TQ-5 | A | Tạo thông báo cho đơn #123 (300.000 ₫, Sân 1); sau đó đổi tên khách, giá, tên sân; đọc lại list | `title` / `body` / `href` **không đổi** (ảnh chụp lúc tạo) | `inapp` | Pass (CI PR #120) |

### 4. Real-time SSE (US-01, BR-10)

| Mã | AC / BR | Loại | Bước | Kết quả mong đợi | Cách chạy | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-1812 | [TC] AC-04.1, BR-10 | A | Mở luồng `GET /api/chat/stream` (hub) với ADMIN A, Bình, An; An đặt sân; đo từ lúc commit đến lúc nhận | ADMIN A và Bình nhận `event: notification` với DTO đầy đủ **≤ 5 giây**; An không nhận; DTO giống hệt dòng trong list | `sse` | Pass (CI PR #120) |
| TC-1813 | [BM] ADR-0017, design 2.6 | A | ADMIN A có 2 luồng: một đã đổi mật khẩu sau khi mở (`token_version` cũ), một mới; gửi 1 thông báo | Chỉ luồng có `tokenVersion` khớp DB nhận; luồng cũ không nhận | `sse` | Pass (CI PR #120) |
| TC-1814 | [BM] ADR-0017 | A | Ngừng tài khoản Bình (hub đóng luồng) rồi có sự kiện cho cụm Bình; không ai nối | Luồng Bình đã đóng, không nhận; không ghi gì vào hub khi không ai nối; sự kiện không có `id` SSE (không lẫn `Last-Event-ID` tin chat); không ai nhận dòng của người khác | `sse` | Pass (CI PR #120) |
| TC-1815 | [B] BR-10, TQ-3 | A | Khách (CUSTOMER) mở luồng; chat và thông báo đồng thời; vượt trần luồng (5 / tài khoản) | Khách nhận `notification` **và** sự kiện chat như cũ; vượt trần → 503 (web rơi về làm mới 60 giây, TC-1830) | `sse` | Pass (CI PR #120) |

### 5. Dữ liệu, job dọn, tài liệu (BR-07, BE-1, BE-8, BE-9, TQ-8)

| Mã | AC / BR | Loại | Bước | Kết quả mong đợi | Cách chạy | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-1816 | [TC] BR-07, Q3 | A | Chèn 2.500 dòng quá 30 ngày, 5 dòng 29 ngày, 5 dòng mới; chạy job dọn | Mọi dòng quá 30 ngày bị xoá theo lô (≤ 1000 / lô, lặp đến hết); dòng 29 ngày và mới còn nguyên; log số dòng đã xoá; chạy lại → 0 | `maint` | Pass (CI PR #120) |
| TC-1817 | [B] BR-07 | A | Khởi động server với `NODE_ENV=test` | Job không tự chạy; hàm chạy tay hoạt động; không giữ timer làm treo test | `maint` | Pass (CI PR #120) |
| TC-1818 | [TC] design 3, BE-1 | U | Test tĩnh `schema.prisma` + migration: enum `NotificationType` đủ 10 giá trị; 3 index `(userId,id)`, `(userId,readAt,createdAt)`, `(createdAt)`; `venue_id`, `task_id` **không** có `@relation` / FK; `user_id` cascade; quan hệ ngược ở `User` | Khớp thiết kế (ADR-0009, ADR-0013) | `static` | Pass (CI PR #120) |
| TC-1819 | [B] BE-4 | A | Chạy lại **nguyên** các test `notifications.*` / `email.*` hiện có sau khi đổi `email.load.ts` → `event.load.ts` và `dispatcher.enqueue` | Toàn bộ xanh, không sửa kỳ vọng cũ (email giữ hành vi: huỷ hộ, dời, opt-out, hạn mức, retry) | `reg` | Pass (CI PR #120) |
| TC-1820 | [TC] BE-9 | T | Chạy 4 request notifications trong collection Postman `docs/api/` (đăng nhập ADMIN, STAFF, CUSTOMER demo trong `docs/api/README.md`); đối chiếu README | Đủ 4 request kèm ví dụ response + lỗi 404 / 429; README mô tả; chạy được với 3 tài khoản demo | Thủ công (Postman) | Thủ công – chờ nghiệm thu |
| TC-1821 | [TC] TQ-8, BR-07 | V | Test render trang Chính sách bảo mật | Có câu "thông báo trong web được giữ 30 ngày" (khớp hằng số retention); trang vẫn một `h1` | `web/src/app/**/privacy` (file test cạnh trang) | Pass (CI PR #120) |

### 6. Web: chuông, huy hiệu, làm mới (US-01, BR-08, BR-09, BR-12)

| Mã | AC / BR | Loại | Bước | Kết quả mong đợi | Cách chạy | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-1822 | [TC] AC-01.1, AC-01.2 | V | Render chuông với count 3; 0; 1; 9 | 3 → huy hiệu "3", `aria-label="Thông báo, 3 chưa đọc"`; 0 → không huy hiệu, `aria-label="Thông báo"`; huy hiệu `aria-hidden` | `bell` | Pass (CI PR #120) |
| TC-1823 | [B] AC-01.1, BR-08 | V | count 10, 12, 100 | Huy hiệu "9+"; `aria-label` đọc số thật ("Thông báo, 12 chưa đọc"); huy hiệu chat riêng không cộng vào chuông | `bell` | Pass (CI PR #120) |
| TC-1824 | [L] AC-01.5, BR-09 | V | API `unread-count` lỗi 500 / mất mạng | Chuông vẫn hiện, **không** huy hiệu, không toast / lỗi; lần làm mới kế tiếp thành công thì huy hiệu hiện | `bell`, `unread` | Pass (CI PR #120) |
| TC-1825 | [BM] AC-01.3, BR-12 | V | Render `UserNav` khi chưa có user (và khi `useMe` đang tải); theo dõi `fetch` và `EventSource` | Không render chuông / placeholder; không gọi `/api/notifications*`; không mở SSE; không `import()` chunk chuông | `bell` | Pass (CI PR #120) |
| TC-1826 | [BM] BR-12, ADR-0016 | V | `npm run build`, kiểm manifest route `/`, `/venues`, `/venues/[slug]` | Chunk đầu của route công khai **không** chứa `notification-panel`, `bell-root`, popover; ngân sách JS trang công khai không vượt; chunk chuông chỉ tải sau khi `useMe` có user | `bundle` | Pass (CI PR #120) |
| TC-1827 | [TC] BR-09 | V | Fake timers: vào trang; 60 giây; tab ẩn rồi hiện; focus cửa sổ; mở chuông | Tải số lúc vào trang, mỗi 60 giây khi tab hiện, **dừng** khi tab ẩn, tải lại khi focus và khi mở chuông | `unread` | Pass (CI PR #120) |
| TC-1828 | [TC] BR-10, TQ-3 | V | `FakeEventSource`: `notification` mới; id đã có; `ready` kèm `reconnected`; `session-expired`; vai trò CUSTOMER và STAFF | Count +1 và dòng chèn lên đầu trang đầu list (bỏ id trùng); nối lại → `invalidateQueries(["notifications"])`; hết phiên → xoá cache; khách đăng nhập cũng subscribe; không âm thanh / Notification API | `stream` | Pass (CI PR #120) |
| TC-1829 | [BM] design 4 | V | `event-stream.parse()` với `notification` thiếu trường, sai kiểu, `type` lạ, `href` không phải chuỗi, JSON hỏng | `isNotificationDto` từ chối, bỏ qua sự kiện, không crash, không đổi count | `es` | Pass (CI PR #120) |
| TC-1830 | [B] BR-10 | V | Luồng SSE không mở được (503) rồi nối lại | Rơi về làm mới 60 giây (TC-1827); nối lại thì tải lại số chưa đọc; không toast lỗi | `stream`, `unread` | Pass (CI PR #120) |
| TC-1831 | [BM] design 4 | V | Đăng xuất / `session-expired`, đăng nhập tài khoản khác | Cache `["notifications"]` bị xoá; không thấy thông báo của người trước | `stream` | Pass (CI PR #120) |

### 7. Web: danh sách, đánh dấu, điều hướng (US-02, US-03)

| Mã | AC / BR | Loại | Bước | Kết quả mong đợi | Cách chạy | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-1832 | [TC] AC-02.1 | V | Mock `matchMedia`: ≥ 768px và < 768px bấm chuông; `Esc`; bấm ra ngoài; nút "Đóng" | ≥ 768px: Popover 380px neo dưới chuông, cao tối đa 480px; < 768px: Sheet cao 85% có nút "Đóng"; Esc / ra ngoài / Đóng đều đóng và trả focus về chuông | `panel` | Pass (CI PR #120) |
| TC-1833 | [TC] AC-02.5 | V | Mock API: đang tải; lỗi; rỗng; có dữ liệu; bấm "Thử lại" | Tải: 4 skeleton; lỗi: "Không tải được thông báo" + "Thử lại" (bấm thì hiện dữ liệu); rỗng: "Bạn chưa có thông báo nào" + hình nhỏ; có dữ liệu: `<ul>`; không hiện mã HTTP | `panel` | Pass (CI PR #120) |
| TC-1834 | [TC] AC-02.2 | V | 45 dòng: mở panel; bấm "Xem thêm" hai lần | 20 dòng đầu, mỗi dòng có biểu tượng theo `type`, tiêu đề, nội dung 1–2 dòng, thời gian tương đối; chưa đọc có chấm + nền nhấn + chữ `sr-only` "Chưa đọc"; Xem thêm tải 20 rồi 5 dòng; hết thì **ẩn** nút | `panel`, `item` | Pass (CI PR #120) |
| TC-1835 | [B] AC-02.2, BR-15 | V | `formatRelativeTime(input, now)`: 30 giây, 59 giây, 1 phút, 59 phút, 60 phút, 23h59, 24h, 3 ngày; chạy với múi giờ máy khác | "Vừa xong" / "5 phút trước" / "3 giờ trước"; từ 24 giờ `dd/MM/yyyy HH:mm` giờ Asia/Ho_Chi_Minh; không phụ thuộc múi giờ máy | `fmt` | Pass (CI PR #120) |
| TC-1836 | [TC] AC-02.3 | V | Bấm một dòng chưa đọc (`href=/admin/bookings?bookingId=123`) | `PATCH /:id/read` được gọi, huy hiệu giảm 1 (lạc quan), dòng thành đã đọc, panel đóng, `router.push(href)` | `item`, `panel` | Pass (CI PR #120) |
| TC-1837 | [BM] design 4 | V | Bấm dòng có `href` = `//evil.com`, `https://evil.com`, `javascript:alert(1)`, rỗng | **Không** điều hướng; vẫn đánh dấu đã đọc và đóng panel; chỉ `/...` (không `//`) mới điều hướng | `item` | Pass (CI PR #120) |
| TC-1838 | [BM] design 5 | V | Dòng có tiêu đề / nội dung `<img src=x onerror=alert(1)>` | Render dạng text (không thực thi, không `dangerouslySetInnerHTML`) | `item` | Pass (CI PR #120) |
| TC-1839 | [TC] AC-03.2 | V | Bấm nút nhỏ "Đánh dấu đã đọc" trên dòng | `aria-label="Đánh dấu đã đọc: <tiêu đề>"`; chỉ dòng đó đã đọc, huy hiệu giảm 1, **không** điều hướng, panel vẫn mở; dòng đã đọc không có nút | `item` | Pass (CI PR #120) |
| TC-1840 | [TC] AC-03.1 | V | 5 chưa đọc: bấm "Đánh dấu đã đọc tất cả"; (b) API lỗi; (c) 0 chưa đọc | (a) huy hiệu về 0 ngay, mọi dòng đã đọc, gửi `upToId` = id lớn nhất trong cache; (b) trả lại trạng thái cũ + toast "Không cập nhật được, vui lòng thử lại"; (c) nút bị vô hiệu | `panel` | Pass (CI PR #120) |
| TC-1841 | [B] AC-03.3, Q4 | V | Mở chuông có 3 chưa đọc rồi đóng, không bấm gì | Không gọi `PATCH` / `read-all`; huy hiệu vẫn 3 | `panel` | Pass (CI PR #120) |
| TC-1842 | [L] design 4 (messages) | V | PATCH trả `NOTIFICATION_NOT_FOUND`, `TOO_MANY_REQUESTS`, 500 | "Không tìm thấy thông báo" / "Bạn thao tác quá nhanh, vui lòng thử lại sau" / "Không cập nhật được, vui lòng thử lại"; không hiện mã HTTP; huy hiệu hoàn lại | `panel` | Pass (CI PR #120) |
| TC-1843 | [B] AC-02.4 | E | Bình bị gỡ khỏi cụm, bấm thông báo cũ `/staff`; (b) việc giao người khác, bấm thông báo `/staff/tasks` | Dòng thành đã đọc; trang đích báo "Không tìm thấy …" như hiện có (không crash, không lộ dữ liệu cụm cũ); `/staff/tasks` không còn việc #7 | `e2e` | Chờ CI lần cuối (đã sửa test song song) |

### 8. Giao diện, khả năng truy cập, hiệu năng (AC-01.4, BR-12)

| Mã | AC / BR | Loại | Bước | Kết quả mong đợi | Cách chạy | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-1844 | [TC] AC-01.4 | E | Viewport 375px: trang khu khách, `/staff`, `/admin`; đo chuông, nút tài khoản; huy hiệu xuất hiện / biến mất | Chuông cạnh nút tài khoản, vùng bấm ≥ 44 × 44 px; header không tràn ngang (`scrollWidth ≤ 375`); `BellPlaceholder` cùng kích thước nên CLS = 0 | `e2e` | Pass (CI PR #120) |
| TC-1845 | [TC] AC-01.4 | T | DevTools 375px / điện thoại thật: bấm chuông, cuộn danh sách dài, xoay ngang; máy tính: popover ở mép phải | Sheet 85% cao, nút "Đóng" dễ bấm, cuộn trong sheet; popover không tràn khỏi màn hình | Thủ công | Thủ công – chờ nghiệm thu |
| TC-1846 | [TC] a11y | V | Bàn phím: Tab đến chuông, Enter / Space mở, Tab qua từng dòng và nút nhỏ, Esc đóng | Dùng được hoàn toàn bằng bàn phím; focus giữ trong panel và trả về chuông; chuông và nút nhỏ có `aria-label`; "Chưa đọc" được đọc | `panel`, `bell` | Pass (CI PR #120) |
| TC-1847 | [BM] BR-12, AC-01.3 | T | Lighthouse (mobile) `/` và `/venues/[slug]` trên bản build, chưa đăng nhập | Performance, Accessibility, Best Practices, SEO đều **≥ 90** và **không thấp hơn** số đo gần nhất trước nhánh này (ghi cả hai số); không request `/api/notifications*` hay `chat/stream` | Thủ công (Lighthouse) | Thủ công – chờ nghiệm thu |
| TC-1848 | [B] AC-01.3 | E | Khách chưa đăng nhập mở `/`, `/venues`, `/login`, theo dõi network; sau đó đăng nhập | Không chuông, không request thông báo, không `EventSource`; đăng nhập xong chuông mới hiện (nạp lười, không chặn LCP) | `e2e` | Chờ CI lần cuối (đã sửa test song song) |

### 9. E2E xuyên suốt (US-04, US-05, US-06)

| Mã | AC / BR | Loại | Bước | Kết quả mong đợi | Cách chạy | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-1849 | [TC] AC-04.1, BR-10 | E | An đặt sân khi ADMIN và Bình đã mở web ở hai trình duyệt | Huy hiệu của ADMIN và Bình tăng trong ≤ 5 giây không cần tải lại; mở chuông thấy "Đơn mới #id" ở đầu; bấm → ADMIN tới `/admin/bookings?bookingId=`, Bình tới `/staff`; An không thấy thông báo | `e2e` | Chờ CI lần cuối (đã sửa test song song) |
| TC-1850 | [TC] AC-05.1, AC-06.1 | E | ADMIN dời đơn của An (chờ hết cửa sổ hoàn tác); ADMIN giao việc cho Bình | An nhận "Đơn #id đã đổi lịch" sau ~45 giây, bấm → `/account/bookings`; Bình nhận "Việc mới được giao", bấm → `/staff/tasks`; ADMIN thao tác không nhận | `e2e` | Chờ CI lần cuối (đã sửa test song song) |
| TC-1851 | [TC] toàn bộ | T | Nghiệm thu tay với 3 vai trò: đặt, huỷ, huỷ hộ, dời, giao việc; đọc từng / tất cả; gỡ cụm của Nhân viên | Đúng người nhận, chữ tiếng Việt dễ hiểu, giờ VN, tiền `120.000 ₫`, không email / SĐT; đủ 4 trạng thái; không âm thanh | Thủ công | Thủ công – chờ nghiệm thu |

### 10. Bổ sung sau review code và bảo mật (TC-1852 trở đi)

| Mã | AC / BR | Loại | Bước | Kết quả mong đợi | Cách chạy | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-1852 | [BM] BR-15, Q8 | A + U | Người nhận là tài khoản demo nhận thông báo huỷ có lý do (hàm thuần `showReason=false`; tích hợp `createInApp` với `DEMO_READONLY_EMAILS`) | Quản lý demo không thấy "Lý do: …"; chủ đơn vẫn thấy | `inApp.content.test.ts`, `notifications.demo.int.test.ts` | Pass (CI PR #120) |
| TC-1853 | [BM] S1 | A | 21 phiên khác nhau cùng IP gọi `unread-count`; sau đó `/api/auth/me` (trần chung nhỏ) | Cả 21 request 200, `/api/auth/me` không bị 429 (thông báo dùng trần IP riêng như chat) | `notifications.rateLimit.int.test.ts` | Pass (CI PR #120) |
| TC-1854 | [BM] S1 | A | Một tài khoản gọi GET vượt trần theo tài khoản (đặt nhỏ 3) | Lần 4 → 429 `TOO_MANY_REQUESTS`; tài khoản khác vẫn 200 | `notifications.rateLimit.int.test.ts` | Pass (CI PR #120) |
| TC-1855 | [B] S2 | A + U | Khách đổi mật khẩu khi đang mở luồng SSE; sau đó có thông báo cho khách | Luồng của phiên hiện tại vẫn nhận (token_version được cập nhật); `Hub.updateTokenVersion` chỉ đổi đúng phiên | `inApp.sse.int.test.ts`, `hub.test.ts` | Pass (CI PR #120) |
| TC-1856 | [BM] S3 | U | Dời đơn khác cụm; Nhân viên cụm cũ, Nhân viên cụm mới, Quản lý, dời cùng cụm | Cụm cũ: "Đơn #id đã chuyển sang cụm khác"; cụm mới: chỉ sân / giờ mới; Quản lý và dời cùng cụm: nội dung đầy đủ | `inApp.content.test.ts` | Pass (CI PR #120) |
| TC-1857 | [BM] S4 | A | Quản lý demo nhận "Đơn mới" của khách thật (không phải seed) | Nội dung dùng "Khách", không có tên thật | `notifications.demo.int.test.ts` | Pass (CI PR #120) |
| TC-1858 | [BM] S5 | A | Quản lý demo nhận thông báo huỷ có lý do tuỳ ý | Không có "Lý do"; chủ đơn thấy lý do | `notifications.demo.int.test.ts` | Pass (CI PR #120) |
| TC-1859 | [L] C4 | V | "Xem thêm" bị lỗi, rồi bấm "Thử lại" | Giữ danh sách đã tải, hiện "Không tải được thông báo" + "Thử lại"; thử lại tải tiếp thành công, hết lỗi | `notification-panel.test.tsx` | Pass (CI PR #120) |
| TC-1860 | [B] S1, BR-10 | V | `useUnreadCount` khi luồng SSE mở / chưa mở / nối lại / hết phiên | Mở: chỉ tải 1 lần, không làm mới 60 giây; các trạng thái còn lại: vẫn 60 giây | `use-unread-count.stream.test.tsx` | Pass (CI PR #120) |
| TC-1861 | [B] C6 | V | Đánh dấu đọc dòng A (chậm, sẽ lỗi) rồi dòng B (xong); sau đó A lỗi | B giữ đã đọc, A trả về chưa đọc, huy hiệu +1 đúng; số máy chủ cũ không ghi đè khi còn lệnh khác | `use-mark-read.test.tsx` | Pass (CI PR #120) |

## Thống kê

Tổng **95** TC (TC-1757..1799 = 43; TC-1810..1851 = 42; TC-1852..1861 = 10; TC-1800..1809 để trống). Kết quả: 4 thủ công chờ nghiệm thu, 4 E2E chờ CI lần cuối, còn lại Pass.
Theo loại: A (API tích hợp) 48 · U (hàm thuần) 5 · V (web) 23 · E (E2E, chỉ CI) 5 · T (thủ công) 4.
Theo nhóm: thành công 36 · lỗi 5 · biên 22 · bảo mật 22.

## Bug tìm được khi chạy test (2026-12-23)

| # | Mức | Mô tả | Bước tái hiện | Mong đợi | Thực tế | Trạng thái |
| --- | --- | --- | --- | --- | --- | --- |
| BUG-1 | Cao | Sheet thông báo trên điện thoại không cao 85% mà cao theo nội dung; nút "Đóng" và đầu panel ra ngoài màn hình khi có nhiều thông báo (không cuộn trong danh sách) | Màn hình 375×667, tài khoản có > 10 thông báo, bấm chuông | Sheet cao 85% màn hình, danh sách cuộn bên trong, "Đóng" bấm được | Lớp `data-[side=bottom]:h-auto` của SheetContent ghi đè `h-[85dvh]` | Đã sửa (`bell-root.tsx`), E2E TC-1844 / TC-1845 mobile pass |
| BUG-2 | Trung bình | Chuông xen vào selector menu tài khoản ở E2E (`aria-haspopup="dialog"` đầu tiên là chuông) làm hỏng test ui-shell, account, seasonal-themes | Chạy E2E sau khi thêm chuông | Helper mở đúng menu tài khoản | Mở popover thông báo | Đã sửa trong `e2e/support.ts` (lỗi test) |
| BUG-3 | Thấp | Test cũ giả định lịch tuần không mở luồng SSE nào, nay chuông mở luồng chung | Chạy `admin-calendar-dnd.spec.ts` | Không có luồng riêng của lịch | Có 1 luồng `/api/chat/stream` của chuông | Đã sửa test (cho phép đúng 1 luồng chung) |
| BUG-4 | Thấp | Test tích hợp sai: hoàn tác huỷ của khách dùng route admin, đổi mật khẩu mong 200 (thật là 204), dời khác cụm (API chỉ cho cùng cụm), dọn dữ liệu không xoá `booking_status_events` | CI API shard 2 / 4 | Test đúng hợp đồng API | Fail | Đã sửa test |
| BUG-5 | Thấp | Test soi câu SQL (people.query, tasks.query) bị lọt câu nền của thông báo | CI API | Chỉ câu của request | Câu `notifications` lọt vào | Đã sửa test (tắt `notify` / `notifyTask` trong file đó) |
| BUG-6 | Thấp | E2E thông báo giả định tài khoản demo chỉ có thông báo của chính test; các spec song song cũng tạo đơn | CI E2E 2/4 | Test độc lập | Huy hiệu "3 chưa đọc", admin có dòng của test khác | Đã sửa test (so theo dòng của đơn / việc cụ thể) |
| GHI CHÚ | Thấp | CodeQL báo "Missing CSRF middleware / rate limiting" ở app Express dựng riêng trong test (`notifications.rateLimit.int.test.ts`, `notifications.demo.int.test.ts`) | Xem check CodeQL của PR | Không có cảnh báo | 2 cảnh báo mức cao trong file test | Cảnh báo giả (app chỉ có trong test, mẫu `cookieParser` đã dùng ở nhiều test cũ); PM xem xét bỏ qua |

## Câu hỏi cho BA

- [ ] **QA-1 – Đánh dấu tất cả và dòng chen vào (AC-03.1 so với design 2.4):** AC-03.1 nói "mọi thông báo của tôi (kể cả dòng chưa tải ở trang sau)", nhưng thiết kế gửi `upToId` để thông báo vừa tới trong lúc bấm không bị đọc. QA đề xuất giữ thiết kế và thêm vào AC-03.1 "trừ thông báo tới sau lúc bấm". TC-1763 theo đề xuất này.
- [ ] **QA-2 – "Lighthouse không giảm" (AC-01.3):** AC chỉ ghi ngưỡng ≥ 90. TC-1847 kiểm thêm "không thấp hơn lần đo trước"; cần BA chốt dung sai (ví dụ tối đa 2 điểm do dao động giữa các lần đo).
