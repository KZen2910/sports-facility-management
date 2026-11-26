# Thiết kế: Email xác nhận đặt sân và báo huỷ đơn

- **Slug:** `email`
- **Trạng thái:** Đã duyệt (2026-11-25, cùng requirements.md; Q1–Q11 và TL-1..TL-7 theo đề xuất; Q-QA-01..11 của QA chốt theo đề xuất cùng ngày)
- **Yêu cầu:** [requirements.md](requirements.md)
- **Google Doc:** không dùng
- **Giao diện:** không có màn hình mới, không cần Figma

Thiết kế theo **đề xuất mặc định** của Q1–Q11 trong requirements, đã được chủ dự án chốt ngày 2026-11-25. Các chỗ ghi `[Qn]` là phần phụ thuộc vào câu hỏi đó (để biết cần sửa đâu nếu sau này đổi quyết định). Câu hỏi của QA khi viết test case (Q-QA-01..11) đã chốt cùng ngày theo đề xuất; các chỗ sửa ghi `[Q-QA-xx]`, tổng hợp ở mục "Câu hỏi QA đã chốt".

## 1. Tóm tắt giải pháp

Thêm module `api/src/modules/notifications` (không có route). Bảy service ghi đơn (BR-01) gọi **một hàm báo sự kiện, không `await`**, đặt **sau khi transaction / câu `UPDATE` đã commit** và chỉ trên nhánh thành công. Hàm này đưa việc gửi vào hàng đợi trong bộ nhớ của tiến trình API. Phần chạy nền đọc lại dữ liệu đơn từ DB, kiểm người nhận (demo, hạn mức), dựng email HTML + text, rồi gửi qua Nodemailer với timeout 10 giây và thử lại sau 30 giây, rồi sau 2 phút. Không có bảng mới, không có endpoint mới. Response đặt / huỷ giữ nguyên mã trả về và thời gian xử lý [Q3]. Quyết định "gửi sau commit trong tiến trình, không dùng outbox" ghi ở [ADR-0014](../../adr/0014-email-gui-sau-commit-trong-tien-trinh.md).

## 2. Kiến trúc gửi

### 2.1 So sánh phương án [Q3]

| Tiêu chí | A. Gửi sau commit trong tiến trình + thử lại trong bộ nhớ (**chọn**) | B. Outbox trong DB + vòng gửi nền |
| --- | --- | --- |
| Đảm bảo | Gửi tối đa 1 lần cho mỗi thao tác, có thể mất (xem 2.2) | Ít nhất 1 lần, không mất khi khởi động lại |
| Đụng tới transaction đặt sân | Không (gọi sau commit) | Thêm `INSERT outbox` vào transaction đang giữ `courts FOR UPDATE` và vào câu huỷ autocommit (ADR-0009: huỷ phải đổi từ một câu `UPDATE` thành transaction). Phải xét lại thứ tự khoá ADR-0012 |
| Database | Không đổi | Bảng `email_outbox`, index trạng thái + thời điểm, migration |
| Vòng nền | `setTimeout` cho lần thử lại | Vòng quét định kỳ, khoá dòng `FOR UPDATE SKIP LOCKED` nếu chạy nhiều tiến trình, dọn dòng cũ |
| Test | Transport giả + `drain()` + fake timers | Như A, thêm test vòng quét, test 2 vòng chạy song song |
| Công sức | ≈ 1–1,5 ngày | ≈ 2,5–3 ngày |

**Chọn A.** Bản 1 chạy **một** tiến trình API, email chỉ là thông báo (không phải chứng từ: đơn và trạng thái huỷ luôn xem được ở `/account/bookings`). Phương án B buộc sửa bốn đường ghi đã có test đồng thời kỹ (ADR-0001, 0007, 0009, 0012) chỉ để giữ một email. Cách nâng lên B về sau được ghi trong ADR-0014: hàm báo sự kiện (2.3) giữ nguyên chữ ký, chỉ đổi phần ruột từ "đưa vào hàng đợi bộ nhớ" sang "ghi outbox". Phần này nên làm cùng VNPay ở bản 2, lúc đằng nào cũng phải sửa transaction.

### 2.2 Đảm bảo và giới hạn (ghi rõ để giải thích khi phỏng vấn)

- **Chỉ sau commit:** bị rollback (409, 422, deadlock rồi thử lại) thì không có email. `withDeadlockRetry` thử lại *cả* transaction; hàm báo sự kiện nằm **ngoài** callback `prisma.$transaction` và chỉ chạy khi `withDeadlockRetry` đã trả kết quả, nên mỗi thao tác gửi đúng 1 lần.
- **Không giữ khoá khi gửi:** lúc gửi, transaction đã đóng và khoá `courts` / `users` đã nhả (BR-03).
- **Không chặn response:** hàm báo sự kiện là hàm đồng bộ, chỉ thêm việc vào hàng đợi (`setImmediate`) rồi trả `void`. Việc đọc DB và gọi SMTP chạy sau khi controller đã gửi response.
- **Có thể mất:** API khởi động lại hoặc sập khi còn việc chờ trong hàng đợi / chờ thử lại thì mất email đó (BR-04 chấp nhận). Hàng đợi quá `MAX_PENDING = 500` việc (SMTP chết lâu) thì việc mới bị bỏ, log `skipped reason=queue_full`, để bộ nhớ không phình mãi. Con số 500 tính **mọi việc chưa có kết quả cuối**: đang chờ chạy, đang gửi **và đang chờ thử lại** [Q-QA-08]; việc rời khỏi bộ đếm khi đã log `sent` / `failed` / `skipped`.
- **Không gửi trùng khi timeout (sửa 2026-11-26, BUG-01 / L-2):** Nodemailer có timeout riêng từng giai đoạn **5 / 5 / 8 giây** (kết nối / chào / socket), nhỏ hơn timeout tổng 10 giây phía mình. Lỗi Nodemailer tự báo (`ETIMEDOUT`, `ECONNECTION`, 4xx…) nghĩa là thư chưa được nhận → thử lại như cũ. Còn hết **10 giây phía mình** (`ETIMEOUT_LOCAL`) thì lần gửi đó không bị huỷ và có thể vẫn giao được, nên kết quả **không rõ** → **không thử lại**, log `failed … error=ETIMEOUT_LOCAL reason=timeout_unknown`. Đảm bảo là **tối đa 1 lần** (at-most-once): có thể mất thư trong ca hiếm này, không gửi 2 thư. Khe còn lại (socket timeout sau khi máy chủ đã nhận hết dữ liệu) ghi ở ADR-0014. Mỗi việc vẫn có `Message-ID` cố định (`<email-{loại}-{mã}-{uuid}@{tên miền SMTP_FROM}>`) dùng lại ở mọi lần thử.
- **Lỗi không bao giờ lan ra ngoài:** mọi promise chạy nền đều có `.catch` ghi log. Một unhandled rejection làm Node dừng tiến trình, tức là API sập, nên đây là rủi ro số 1 (mục 6).

### 2.3 Điểm gắn sự kiện (sau commit, chỉ nhánh thành công)

| # BR-01 | Service | Chỗ gọi | Dữ liệu truyền cho notifier |
| --- | --- | --- | --- |
| 1 | `bookings/booking.service.ts` `createBooking` | sau `await withDeadlockRetry(...)`, trước `return view` | `{ kind: "BOOKING_CONFIRMED", bookingId }` |
| 2 | `recurring/recurring.service.ts` `createRecurring` | sau `withDeadlockRetry` | `{ kind: "SERIES_CONFIRMED", recurringId }` |
| 3 | `bookings/booking.cancel.service.ts` `cancelBooking` | sau `cancelOne` (chỉ tới đây khi `count === 1`) | `{ kind: "BOOKING_CANCELLED_BY_CUSTOMER", bookingId }` |
| 4 | `recurring/recurring.cancel.service.ts` `cancelRecurring` | sau `cancelSeries` (khi `count > 0`) | `{ kind: "SERIES_CANCELLED_BY_CUSTOMER", recurringId, candidateIds, cancelledAt: now }` |
| 5 | `booking.cancel.service.ts` `cancelBookingAsAdmin` | sau `cancelOne` | `{ kind: "BOOKING_CANCELLED_BY_ADMIN", bookingId }` |
| 6 | `recurring.cancel.service.ts` `cancelRecurringAsAdmin` | sau `cancelSeries` | `{ kind: "SERIES_CANCELLED_BY_ADMIN", recurringId, candidateIds, cancelledAt: now, adminId }` |
| 7 | `people/people.customer.service.ts` `setCustomerStatus` (nhánh ngừng kèm huỷ) | sau `withDeadlockRetry(prisma.$transaction(...))`, chỉ khi `count > 0` | `{ kind: "CUSTOMER_BOOKINGS_CANCELLED", customerId, candidateIds, cancelledAt: now, adminId }` |

Lưu ý khi sửa code:
- **Gọi ở service, không ở controller.** Service là nơi biết chắc đã commit và có `now` dùng cho câu ghi; route khác gọi lại service (vd. `admin-bookings` gọi `cancelBookingAsAdmin`) cũng tự có email.
- **Biết chính xác buổi nào đã huỷ (sự kiện 4, 6, 7):** `updateMany` chỉ trả `count`. `cancelSeries` sửa để trả `{ count, candidateIds }`, `cancelUpcomingOfCustomerAsAdmin` trả `{ count, candidateIds }` (people dùng `count` như cũ cho `cancelledCount`). Sau đó notifier đọc `WHERE id IN (candidateIds) AND status = 'CANCELLED' AND cancelled_at = :now AND cancelled_by = :actor [AND cancelled_by_id = :adminId]`. Cột `DATETIME(3)` (mặc định Prisma cho MySQL) giữ tới mili giây, nên `cancelled_at = now` chỉ khớp những dòng mà chính câu `UPDATE` này đã đổi. Buổi bị huỷ lẻ ở tab khác hay bị check-in giữa hai câu thì không nằm trong danh sách.
- **Huỷ đồng thời (AC-03.4):** yêu cầu thua có `count = 0` nên ném lỗi trước điểm gọi, không phát sự kiện. Không cần thêm cơ chế gì.
- **Đặt song song (AC-01.4):** request thua ném 409 trong transaction, không tới điểm gọi.
- Chữ ký hàm public và response của các service **không đổi**; chỉ hai hàm nội bộ ở trên đổi kiểu trả về.

### 2.4 Luồng xử lý

```mermaid
sequenceDiagram
    participant C as Client
    participant A as API (service)
    participant D as MySQL
    participant Q as Hàng đợi bộ nhớ (notifier)
    participant S as SMTP
    C->>A: POST /api/bookings
    A->>D: BEGIN; SELECT ... FROM courts ... FOR UPDATE; khoá users; kiểm trùng
    alt Trùng / lỗi 4xx
        A->>D: ROLLBACK
        A-->>C: 409 / 422 (không có email)
    else Hợp lệ
        A->>D: INSERT booking; COMMIT (nhả khoá)
        A->>Q: notify({ BOOKING_CONFIRMED, bookingId }) – không await
        A-->>C: 201 { data }
        Q->>D: đọc đơn + email, tên khách, sân, cụm (đọc thường)
        Q->>Q: chặn? (email tắt / demo.local khi production / quá 20 email cho hộp thư trong 24h / quá EMAIL_DAILY_LIMIT cả hệ thống / hàng đợi đầy) → log skipped
        Q->>S: sendMail (tối đa 10 giây)
        alt Gửi được
            Q->>Q: log sent
        else Hết 10 giây phía mình (ETIMEOUT_LOCAL – không rõ đã giao chưa)
            Q->>Q: log failed reason=timeout_unknown, không thử lại
        else Lỗi tạm thời (mạng, ETIMEDOUT của Nodemailer, SMTP 4xx)
            Q->>Q: chờ 30 giây → thử lần 2; lỗi tiếp → chờ 2 phút → thử lần 3
            Q->>Q: vẫn lỗi → log failed (đơn giữ nguyên)
        else Lỗi vĩnh viễn (SMTP 5xx, EENVELOPE, EAUTH)
            Q->>Q: log failed, không thử lại
        end
    end
```

## 3. Module `api/src/modules/notifications`

| File | Nội dung |
| --- | --- |
| `notify.ts` | API công khai cho các service: `notify(event: NotificationEvent): void`, kiểu union 7 sự kiện ở 2.3. Đồng bộ, không ném lỗi. Dùng `setImmediate` để chạy `dispatch(event)` và lưu promise vào tập `pending` |
| `dispatcher.ts` | `dispatch`: nạp dữ liệu → dựng email → `recipientGuard` → `sendWithRetry` → ghi log. Chỉ dùng cho test: `drain(): Promise<void>` (chờ mọi việc đang chạy, kể cả lần thử lại khi đang dùng fake timers), `resetNotificationsForTest()` |
| `mailer.ts` | Tạo transport một lần khi khởi động. `NODE_ENV=test` → `MemoryTransport` (mảng `outbox`, không mở mạng; có chế độ ép lỗi để test, mục 8). Thiếu `SMTP_HOST` → `null` (email tắt, log 1 dòng "Email đang tắt (thiếu SMTP_HOST)" lúc khởi động). Còn lại → `nodemailer.createTransport({ host, port, secure, auth?, connectionTimeout: 5_000, greetingTimeout: 5_000, socketTimeout: 8_000, pool: false })` (sửa 2026-11-26, BUG-01: nhỏ hơn timeout tổng 10 giây); **production** thêm `requireTLS: !SMTP_SECURE`, `tls: { minVersion: "TLSv1.2" }`, không tắt `rejectUnauthorized` (review M-1). Interface `MailTransport { send(msg: OutgoingMail): Promise<void> }` |
| `retry.ts` | `sendWithRetry(transport, mail, { delays: [30_000, 120_000], timeoutMs: 10_000 })`: mỗi lần gửi bọc `Promise.race` với timeout 10 giây (lưới an toàn ngoài các timeout của Nodemailer). Phân loại lỗi: `responseCode` 5xx, `code` `EENVELOPE` hoặc `EAUTH` (sai tài khoản SMTP, thường kèm `535`; không tự hết sau 2,5 phút, thử nhiều dễ bị nhà cung cấp khoá) là vĩnh viễn, không thử lại [Q-QA-07]; còn lại (`ECONNECTION`, `ETIMEDOUT`, `ESOCKET`, `EDNS`, 4xx, **lỗi không có `code` lẫn `responseCode`**) là tạm thời. **Timeout của mình (`ETIMEOUT_LOCAL`) không thử lại** – kết quả không rõ (2.2, sửa 2026-11-26). Timer gọi `.unref()` để không giữ tiến trình / test |
| `recipientGuard.ts` | (a) `NODE_ENV=production` và phần tên miền (sau `@` cuối cùng, chuyển chữ thường) **bằng `demo.local` hoặc kết thúc bằng `.demo.local`** → `skipped reason=demo_domain` [Q6, Q-QA-09]. Vẫn gửi bình thường cho `demo.local@gmail.com`, `a@demo.local.evil.com`. (b) Hạn mức 20 email / người nhận / 24 giờ cửa sổ trượt: `Map<khoá đếm, number[]>` lưu mốc thời gian, dọn mốc cũ hơn 24 giờ mỗi lần kiểm [Q9]. Khoá đếm = `recipientKey(email)` (review M-2): chữ thường, bỏ `+tag`; `gmail.com` / `googlemail.com` bỏ thêm dấu chấm phần trước `@`, `googlemail.com` → `gmail.com`. Chỉ dùng để đếm, `to` giữ địa chỉ gốc. (e) Hạn mức **10 email / tài khoản chủ đơn** (`userId`, nạp kèm người nhận – chỉ làm khoá, không vào thư) / 24 giờ → `skipped reason=account_limit`. (d) Hạn mức tổng `EMAIL_DAILY_LIMIT` (mặc định 200) email / 24 giờ cửa sổ trượt cho cả hệ thống → `skipped reason=global_limit`; chạm hạn mức tổng thì `console.warn` một dòng `[email] global_limit reached limit=…/24h …` tối đa 1 lần / giờ (không địa chỉ). Thứ tự (b) → (e) → (d), việc bị chặn ở bước trước không tính vào bước sau; `skipped` do hạn mức log mức `warn` (review M-2). **Thư do Quản lý gây ra** (sự kiện 5, 6, 7; bảng có kiểu `isAdminTriggered` trong `events.ts`) chỉ qua (c) và (a), không bị chặn và không được tính ở (b), (e), (d) – quyết định PM 2026-11-26. Mỗi việc đã vượt qua guard tính **1 lần** lúc vượt guard, dù kết quả cuối là `sent` hay `failed` (lần thử lại không tính thêm); việc bị `skipped` (demo, `invalid_recipient`, `queue_full`, `not_found`, `recipient_limit`) không tính [Q-QA-10]. (c) Kiểm định dạng địa chỉ lần cuối: khớp regex email đơn giản và **không có CR/LF**; sai thì `skipped reason=invalid_recipient` |
| `email.load.ts` | Đọc dữ liệu cho từng sự kiện bằng `prisma` (đọc thường, sau commit): email + tên khách + `isActive` (sự kiện 5, 6 – [Q-QA-04]), đơn / buổi (id, startAt, endAt, totalPrice, recurringId; `createdAt` cho sự kiện 1 – [Q-QA-02]; số thứ tự buổi k/n khi đơn thuộc chuỗi, sự kiện 3, 5 – [Q-QA-05]), sân, môn, cụm (tên, địa chỉ). Sự kiện 4: thêm các buổi **vẫn giữ** = buổi của chuỗi có trạng thái `PENDING`/`CONFIRMED` và `now < startAt < now + 24h` (AC-03.2). Không đọc lý do ngừng tài khoản, tên Quản lý, `cancelledById` để hiển thị (BR-08, Q8). Đơn / chuỗi không còn (không thể xảy ra) → `skipped reason=not_found` |
| `templates/html.ts` | Tagged template `html\`…\``: **tự escape mọi giá trị chèn vào** (`& < > " '`), chỉ đoạn đã bọc `trusted(...)` (đoạn HTML do chính template dựng) mới chèn thẳng. Cách này khiến việc quên escape gần như không xảy ra được (BR-09). `escapeHtml` export riêng để test |
| `templates/layout.ts` | Khung HTML chung: bảng 1 cột rộng tối đa 600px, `width:100%`, CSS inline, không ảnh / font / CSS ngoài, chữ hệ thống, nút link dạng `<a>` có nền. Chân thư: "Email tự động, vui lòng không trả lời." |
| `templates/*.ts` | 7 hàm `render<Loại>(data) → { subject, html, text }`, dùng chung các khối "thông tin đơn" và "bảng buổi" |
| `log.ts` | `logEmail({ kind, ref, result, attempts, reason?, errorCode?, to })` → một dòng `console.info` / `console.warn`, định dạng ở mục 3.4 |

Định dạng VN phía API: tạo `api/src/lib/vnFormat.ts`, chép **có kiểm** các hàm cần từ `web/src/lib/format.ts`: `formatVnd`, `formatWeekdayDate` (nhận Date, tính ngày theo giờ VN), `formatTimeRange` (có `24:00`), `formatDateTimeVn` ("18:00 27/11/2026", dùng cho hạn huỷ và "Huỷ lúc"), `formatDate`, `formatRecurrence`. Không dùng chung một file vì `api` và `web` là hai gói riêng (tsconfig, build khác nhau). Để hai bản không lệch: thêm test parity `web/src/lib/format.parity.test.ts` (FE-1) gọi cả hai bản trên cùng bộ dữ liệu (gồm qua nửa đêm, `24:00`, Chủ nhật, 0 ₫, 1.234.567 ₫), giống các `*.parity.test.ts` đang có. Node chạy API có ICU đầy đủ (mặc định từ Node 13), nên `Intl` `vi-VN` / `Asia/Ho_Chi_Minh` cho cùng kết quả với web.

### 3.1 Tiêu đề và nội dung (BR-06, BR-07)

Tiêu đề chỉ gồm chữ cố định + số, không có dữ liệu người dùng nhập:

| Sự kiện | Tiêu đề | Link |
| --- | --- | --- |
| 1 | `Xác nhận đặt sân – Đơn #{id} – {dd/MM/yyyy}` | Xem đơn của tôi |
| 2 | `Xác nhận đặt sân định kỳ – {n} buổi từ {dd/MM/yyyy}` | Xem đơn của tôi |
| 3 | `Đã huỷ đơn #{id}` | Đặt sân khác |
| 4 | `Đã huỷ {n} buổi của lịch định kỳ` | Xem đơn của tôi, Đặt sân khác |
| 5 | `Sân đã huỷ đơn #{id} của bạn` | Xem đơn của tôi, Đặt sân khác. Khách đã ngừng (`users.is_active = false` lúc dựng thư): **không có link nào** (bỏ cả "Xem đơn của tôi" và "Đặt sân khác" – tài khoản ngừng không đăng nhập / đặt sân được), chỉ ghi "Vui lòng liên hệ sân", giống sự kiện 7 [Q-QA-04, điều chỉnh PM 2026-11-25] |
| 6 | `Sân đã huỷ {n} buổi định kỳ của bạn` | Như sự kiện 5 (kể cả quy tắc khách đã ngừng [Q-QA-04]) |
| 7 | `Sân đã huỷ {n} đơn của bạn` | **Không có link nào**, kể cả "Đặt sân khác" (tài khoản không đăng nhập được, mời đặt sân khác là lạ) [Q5, Q-QA-01]; ghi "Vui lòng liên hệ sân" |

- Khối thông tin đơn: mã `#id`, cụm, sân, môn, "Thứ Bảy 28/11/2026, 18:00 – 19:30", giá `270.000 ₫` lấy từ `totalPrice` đã lưu. Sự kiện 1 thêm "Thanh toán tại sân" và hạn huỷ = `startAt − 24h`; nếu hạn này **≤ `createdAt` của đơn** (đặt khi còn dưới 24 giờ) thì không ghi hạn mà ghi "Đơn này không huỷ online được vì còn dưới 24 giờ" [Q-QA-02] (so với `createdAt` để kết quả không phụ thuộc lúc thư được dựng / thử lại). Sự kiện 3 thêm "Huỷ lúc …" (`cancelledAt`) và "Không phát sinh phí". Sự kiện **3 và 5**: nếu đơn là một buổi của chuỗi thì thêm "Buổi k/n của lịch định kỳ" (k = thứ tự theo `startAt` trong mọi buổi của chuỗi, n = `weeks`) [TL-5, Q-QA-05].
- Bảng buổi (sự kiện 2, 4, 6, 7): mỗi dòng gồm "Buổi k/n" (hoặc cụm + sân ở sự kiện 7 vì đơn có thể ở nhiều cụm) · ngày giờ · `#id` · giá; sắp theo `startAt`. Tối đa **50 dòng**; dư thì thêm dòng "và {m} đơn khác – vui lòng liên hệ sân". Hạn mức hiện tại (10 đơn lẻ + 3 chuỗi × 12 buổi = 46 dòng) chưa vượt 50. Sự kiện 2 thêm tổng tiền chuỗi (cộng `Decimal`) và "Thanh toán tại sân, theo từng buổi".
- Sự kiện 5–7: dòng "Lý do: {lý do nguyên văn}" (đã escape), "Mọi thắc mắc vui lòng liên hệ sân {tên cụm} – {địa chỉ}". Sự kiện 7 có đơn ở nhiều cụm: dòng "Mọi thắc mắc vui lòng liên hệ sân:" rồi **mỗi cụm một dòng** "{tên cụm} – {địa chỉ}", mỗi cụm xuất hiện một lần, theo thứ tự xuất hiện đầu tiên trong bảng buổi [Q-QA-03]. Không có tên Quản lý [Q8]. Bảng `venues` **không có cột số điện thoại**, nên chỉ ghi địa chỉ (TL-1).
- Bản text: cùng nội dung, mỗi ý một dòng, link viết đầy đủ URL. Không escape HTML trong bản text (mail client không chạy HTML ở phần text).
- Lời chào **"Chào bạn,"** ở mọi thư, không chèn họ tên khách (sửa 2026-11-26, review M-2): đăng ký không xác minh email, người lạ đặt họ tên là đoạn quảng cáo / lừa đảo rồi đặt sân bằng email người khác thì thư (gửi từ tên miền của sân) mang chữ đó tới nạn nhân. `email.load.ts` không đọc `users.name`.

### 3.2 Header và link (BR-09)

- `from`: `env.SMTP_FROM` (cấu hình, đã kiểm không có CR/LF ở `envSchema`).
- `to`: **chỉ chuỗi địa chỉ** đọc từ `users.email` (không kèm tên hiển thị); không có `cc` / `bcc` / `replyTo`.
- `subject`: chỉ từ bảng 3.1. Tên khách / cụm / lý do không bao giờ vào header, nên không chèn header được. Nodemailer cũng tự mã hoá header, nhưng thiết kế không dựa vào điều đó.
- Link = `env.WEB_URL` (đã bỏ `/` cuối) + đường dẫn cố định `/account/bookings` hoặc `/venues`. Không có tham số từ dữ liệu, không token, không link đăng nhập tự động (BR-08).

### 3.3 Cấu hình (BR-10, Q7)

Thêm vào `envSchema.ts` (chuỗi rỗng coi như không đặt, giống `INTERNAL_API_KEY`):

| Biến | Kiểu / mặc định | Ghi chú |
| --- | --- | --- |
| `SMTP_HOST` | chuỗi, tuỳ chọn | Không có → email tắt (`NODE_ENV=test` luôn dùng `MemoryTransport`, không đọc biến này) |
| `SMTP_PORT` | số nguyên 1–65535, mặc định `1025` | |
| `SMTP_SECURE` | `"true"` / `"false"`, mặc định `false` | `true` = TLS ngay từ đầu (cổng 465); `false` = STARTTLS (587), Mailpit thì không dùng TLS. **Production:** `false` → `requireTLS` (bắt buộc STARTTLS, không gửi dạng rõ); cả hai: `tls.minVersion = TLSv1.2`, luôn kiểm chứng chỉ (review M-1) |
| `SMTP_USER`, `SMTP_PASS` | chuỗi, tuỳ chọn | Phải có **cả hai hoặc không có cái nào** (đặt một cái là lỗi khởi động). Không bao giờ in giá trị |
| `SMTP_FROM` | chuỗi, mặc định `Sân thể thao <no-reply@sfm.local>` | Không được chứa `\r`, `\n`; phải có dạng `email` hoặc `Tên <email>`; tên hiển thị và địa chỉ không có `,` `;` `"` (review L-1 – Nodemailer đọc `,` / `;` là nhiều địa chỉ) |
| `WEB_URL` | URL `http(s)`, mặc định `http://localhost:3000` | Chỉ là origin. Có path (khác `/`), query hoặc fragment → **lỗi khởi động ở mọi môi trường**, không tự cắt [Q-QA-11]. Chỉ tự bỏ **một** `/` cuối (`https://sfm.example/` → `https://sfm.example`) |
| `EMAIL_DAILY_LIMIT` | số nguyên ≥ 1, mặc định `200` | Tổng email / 24 giờ (cửa sổ trượt) cho cả hệ thống, đếm trong bộ nhớ; vượt → `skipped reason=global_limit` (review M-2) |

Quy tắc khi `NODE_ENV=production` **và có `SMTP_HOST`** (email bật): bắt buộc khai báo `SMTP_PORT`, `SMTP_FROM`, `WEB_URL` (không dùng mặc định). `WEB_URL` phải là `https://`. `SMTP_FROM` không được là giá trị mẫu: tức tên miền của địa chỉ email trong `SMTP_FROM` (phần sau `@`, so không phân biệt hoa thường) **bằng `sfm.local`** là lỗi (`no-reply@SFM.LOCAL` cũng lỗi) [Q-QA-11]. Khi production mà không có `SMTP_HOST` thì email tắt và không bắt buộc gì thêm, để bản deploy hiện tại / CI vẫn chạy (TL-6).

- `.env.example`: thêm khối "Email (bước 12)" với giá trị Mailpit: `SMTP_HOST=127.0.0.1`, `SMTP_PORT=1025`, `SMTP_SECURE=false`, `SMTP_USER=`, `SMTP_PASS=`, `SMTP_FROM="Sân thể thao <no-reply@sfm.local>"`, `WEB_URL=http://localhost:3000`, kèm chú thích "để trống SMTP_HOST = tắt email".
- `test/load-test-env.ts`: không cần đổi (test luôn dùng `MemoryTransport`); có thể đặt `WEB_URL=http://localhost:3000` cho chắc.
- CI: bước "Chạy thử server production" không đặt `SMTP_HOST` nên email tắt và server vẫn khởi động. Không cần secret SMTP trên CI.
- `envSchema.test.ts`: thêm trường hợp cho các quy tắc trên.

### 3.4 Log (BR-11)

Một dòng cho mỗi email, ghi khi có kết quả cuối (và `warn` cho mỗi lần thử lỗi):

```
[email] kind=BOOKING_CONFIRMED ref=booking:123 result=sent attempts=1 to=c***@demo.local
[email] kind=SERIES_CANCELLED_BY_ADMIN ref=recurring:45 result=failed attempts=3 error=ECONNECTION to=c***@demo.local
[email] kind=BOOKING_CONFIRMED ref=booking:124 result=skipped reason=demo_domain to=c***@demo.local
```

- `to` che bằng `maskEmail` (`lib/maskContact.ts`). `error` chỉ là `err.code` / `responseCode` của Nodemailer (vd. `ECONNECTION`, `EAUTH`, `550`), **không** log `err.message` (có thể chứa phản hồi SMTP kèm địa chỉ hoặc dữ liệu xác thực), không log nội dung thư, tiêu đề, `SMTP_PASS`.
- `reason` của `skipped`: `disabled` (không log từng việc khi email tắt, chỉ 1 dòng lúc khởi động), `demo_domain`, `recipient_limit`, `account_limit`, `global_limit` (ba lý do hạn mức ghi mức `warn`), `invalid_recipient`, `queue_full`, `not_found`.
- `failed` có thể kèm `reason=timeout_unknown` (sau `error=`): hết 10 giây phía mình, không thử lại (2.2). Ví dụ: `[email] kind=BOOKING_CONFIRMED ref=booking:125 result=failed attempts=1 error=ETIMEOUT_LOCAL reason=timeout_unknown to=c***@demo.local`.
- Dùng `console` như hiện tại; bước 14 chuyển sang pino và giữ nguyên các trường.

## 4. Database

**Không thay đổi** schema, không có migration. Hạn mức 20 email / 24 giờ giữ **trong bộ nhớ** [Q9]. Lưu ở DB thì cần bảng mới và một câu ghi cho mỗi email, chỉ để đổi lấy việc hạn mức không bị đặt lại khi API khởi động lại; với một tiến trình trên bản demo, giới hạn này chỉ để chặn lạm dụng nên đặt lại khi khởi động lại là chấp nhận được (TL-2).

Các bảng notifier **chỉ đọc** (để tham khảo):

```mermaid
erDiagram
    users ||--o{ bookings : "đặt"
    users ||--o{ recurring_bookings : "đặt chuỗi"
    recurring_bookings ||--o{ bookings : "sinh buổi"
    courts ||--o{ bookings : "được đặt"
    venues ||--o{ courts : "có"
    sports ||--o{ courts : "môn"
    users {
        int id PK
        varchar email
        varchar name
        boolean is_active
    }
    bookings {
        int id PK
        int user_id FK
        int court_id FK
        int recurring_id FK
        datetime start_at
        datetime end_at
        decimal total_price
        enum status
        datetime cancelled_at
        enum cancelled_by
        varchar cancel_reason
        int cancelled_by_id
    }
    recurring_bookings {
        int id PK
        int user_id FK
        int court_id FK
        int day_of_week
        char start_time
        char end_time
        int weeks
    }
    courts {
        int id PK
        int venue_id FK
        int sport_id FK
        varchar name
    }
    venues {
        int id PK
        varchar name
        varchar address
    }
    sports {
        int id PK
        varchar name
    }
```

## 5. API và Frontend

- **API công khai:** không có endpoint mới. Request / response / mã lỗi / thời gian của mọi endpoint đặt và huỷ giữ nguyên. Không cần cập nhật collection Postman.
- **Frontend [Q10]:** đề xuất **không đổi giao diện**. Có thêm câu "Chúng tôi sẽ gửi email xác nhận…" thì câu đó sai khi production chưa bật SMTP (Q11, bước 14) hoặc với tài khoản `@demo.local` (Q6). Nếu chủ dự án muốn có câu này thì thêm task FE-2 (mục 7). Việc FE duy nhất là test parity định dạng (FE-1). Không có màn hình nào thuộc 5 màn hình chính cần Figma.

## 6. Rủi ro và cách xử lý

| Rủi ro | Cách xử lý |
| --- | --- |
| Lỗi chạy nền không bắt được → unhandled rejection → API sập | `notify` bọc `try/catch`; mọi promise nền có `.catch(logEmail failed)`; test: transport ném lỗi đồng bộ và bất đồng bộ, `email.load` ném lỗi → API vẫn trả 201 và tiến trình còn sống |
| Gửi trong transaction đang giữ `courts FOR UPDATE` → kéo dài khoá, đặt sân khác phải chờ | Gọi `notify` ngoài callback `$transaction`; review kiểm từng chỗ gọi; test đo thời gian khi transport treo (promise không bao giờ xong): request đặt / huỷ vẫn trả trong **< 1 giây** trên máy test, request đặt cùng sân ngay sau đó không phải chờ khoá [Q-QA-06] |
| Deadlock bị thử lại → gửi 2 email | `notify` đặt sau `withDeadlockRetry`, không đặt trong `run` |
| Gửi cho đơn bị rollback (409) hoặc yêu cầu huỷ thua | Chỉ gọi trên nhánh thành công; test 2 đặt song song và huỷ đồng thời (mục 8) |
| Chèn HTML / script qua tên khách, tên cụm, lý do | Tagged template tự escape; test `<script>`, `<b>`, `"` `'` `&` trong lý do và tên |
| Chèn header bằng xuống dòng (`\r\nBcc:`) | Dữ liệu người dùng không vào header; `to` chỉ là địa chỉ đã kiểm không có CR/LF; `SMTP_FROM` kiểm ở `envSchema`; test tên khách chứa `\r\nBcc: x@y` → thư chỉ có 1 người nhận, tiêu đề cố định |
| Dùng hệ thống gửi thư rác tới email người khác (đăng ký không xác minh) | 20 email / hộp thư / 24 giờ (khoá chuẩn hoá `+tag`, dấu chấm Gmail) + 10 email / tài khoản / 24 giờ + tổng `EMAIL_DAILY_LIMIT` (200) / 24 giờ cho cả hệ thống (chạm thì warn 1 lần / giờ) + lời chào "Chào bạn," (không chèn họ tên) + rate limit đặt / huỷ sẵn có + bỏ `@demo.local` khi production; hàng đợi tối đa 500 việc |
| Kẻ xấu tiêu hết hạn mức (alias của hộp thư khách thật, nhiều tài khoản → hạn mức tổng) để khách thật không nhận thư (DoS thư) | Thư do Quản lý gây ra (5, 6, 7) không bị chặn / không bị tính – báo huỷ từ sân luôn tới. Còn lại là đánh đổi đã chấp nhận: kẻ xấu đăng ký nhiều tài khoản bằng email người khác / alias (`+tag`, dấu chấm Gmail) có thể tiêu hết hạn mức người nhận của một khách thật, hoặc tiêu hết hạn mức tổng của cả hệ thống – khi đó khách thật **không nhận thư xác nhận / huỷ do chính khách tự làm** (sự kiện 1–4); đơn vẫn thành công và xem được ở "Đơn của tôi". Cách triệt để là **xác minh email khi đăng ký** – để bản 2. |
| Lộ bí mật / dữ liệu cá nhân trong log | Che người nhận, chỉ log mã lỗi, không log `err.message` / nội dung; test chụp `console` kiểm không có `SMTP_PASS` và địa chỉ đầy đủ |
| Sai múi giờ / ngày qua nửa đêm, `24:00` | `vnFormat` chép từ web + test parity; test đơn `23:00 – 24:00` và đơn bắt đầu 00:30 giờ VN (17:30Z hôm trước) |
| Tiền sai (Float, tính lại giá) | Dùng `totalPrice` đã lưu; tổng chuỗi cộng bằng `Prisma.Decimal`; chỉ đổi sang `number` ở bước format |
| Email tới tài khoản demo trên production làm xấu uy tín tên miền gửi | Bỏ qua `@demo.local` khi `NODE_ENV=production` |
| Test chậm / phụ thuộc mạng | `MemoryTransport` khi `NODE_ENV=test`, `drain()` thay cho chờ thật, fake timers cho 30 giây / 2 phút / 10 giây |
| Mất email khi deploy / khởi động lại | Chấp nhận (ADR-0014); ghi trong README phần giới hạn; đường nâng lên outbox đã ghi trong ADR |

## 7. Danh sách task

### Backend
- [x] **BE-1** Cài `nodemailer` + `@types/nodemailer` (ghi đúng bản, không dùng `latest`). Thêm biến ở 3.3 vào `envSchema.ts` + `envSchema.test.ts` (mặc định, cặp USER/PASS, CR/LF trong `SMTP_FROM`, `WEB_URL` có path / query → lỗi và chỉ bỏ `/` cuối, quy tắc production khi có / không có `SMTP_HOST`, tên miền `sfm.local` không phân biệt hoa thường [Q-QA-11]), `.env.example`. Kiểm: `npm run typecheck`, test env pass; CI production-smoke vẫn chạy.
- [x] **BE-2** `lib/vnFormat.ts` + `vnFormat.test.ts` (hạn huỷ, `24:00`, thứ đầy đủ, `270.000 ₫` có U+00A0). Kiểm: test unit.
- [x] **BE-3** `templates/html.ts` (escape tự động, `trusted`), `layout.ts`, 7 hàm render + test unit: tiêu đề đúng bảng 3.1, escape `<script>` / `<b>` / dấu nháy, bản text đủ thông tin và link, tối đa 50 dòng + dòng "và m đơn khác", sự kiện 7 không có `href` nào và liệt kê mỗi cụm một dòng [Q-QA-01, Q-QA-03], sự kiện 5, 6 với khách đã ngừng không có link nào [Q-QA-04, điều chỉnh PM], "Buổi k/n" ở sự kiện 3 và 5 [Q-QA-05], câu "không huỷ online được" khi đặt dưới 24 giờ [Q-QA-02], không có tên Quản lý.
- [x] **BE-4** `mailer.ts` (Memory / null / SMTP), `retry.ts` (timeout 10 giây, 30 giây → 2 phút, phân loại lỗi tạm thời / vĩnh viễn, `EAUTH` vĩnh viễn, lỗi không mã tạm thời [Q-QA-07]), `recipientGuard.ts` (so khớp `demo.local` [Q-QA-09], cách đếm [Q-QA-10]), `log.ts` + test unit bằng fake timers và transport giả.
- [x] **BE-5** `email.load.ts` + `dispatcher.ts` + `notify.ts` (hàng đợi, `drain`, `MAX_PENDING` tính cả việc chờ thử lại [Q-QA-08], `.catch` mọi nơi); log 1 dòng "Email đang tắt (thiếu SMTP_HOST)" lúc khởi động.
- [x] **BE-6** Gắn sự kiện 1, 2 (`createBooking`, `createRecurring`) + test tích hợp ở 8.
- [x] **BE-7** Gắn sự kiện 3, 5 (`cancelBooking`, `cancelBookingAsAdmin`); sửa `cancelSeries` trả `{ count, candidateIds }`, gắn sự kiện 4, 6 (kèm buổi "vẫn giữ" của AC-03.2) + test tích hợp.
- [x] **BE-8** Sửa `cancelUpcomingOfCustomerAsAdmin` trả `{ count, candidateIds }`, gắn sự kiện 7 trong `setCustomerStatus` (chỉ khi `count > 0`) + test. Kiểm test people / admin-bookings cũ vẫn pass.
- [x] **BE-9** Test bảo mật và chịu lỗi (8: SMTP lỗi, chèn header, log không lộ). Cập nhật `docs/api/README.md`: mục "Email khi chạy dev (Mailpit)" theo Phụ lục; ghi các biến email trong checklist deploy bước 14.

### Frontend
- [x] **FE-1** `web/src/lib/format.parity.test.ts`: so `api/src/lib/vnFormat.ts` với `web/src/lib/format.ts` trên cùng bộ dữ liệu. Kiểm: `npm test` ở `web/`. *(Xong 2026-11-26: 84 test, chạy được dưới `TZ=America/New_York`; tìm ra lệch D-13.)*
- ~~**FE-2**~~ *(bỏ: TL-3 chốt không thêm câu trên web)* Thêm một câu chung dưới "Đặt sân thành công" trong `booking-success.tsx` và màn thành công của đặt chuỗi.

## 8. Test bắt buộc (cho QA viết test case)

Test tích hợp dùng `MemoryTransport` + `await drain()` (không chờ thật):

1. Đặt một lần 201 → `outbox` có đúng 1 thư: `to` = email khách (chỉ địa chỉ), tiêu đề AC-01.1, HTML + text có đủ trường, link `WEB_URL/account/bookings`.
2. 409 `BOOKING_CONFLICT`, 409 `ALREADY_BOOKED`, 422 → `outbox` rỗng.
3. **2 request đặt song song** cùng sân cùng giờ (`Promise.all`) → 1 thành công, 1 nhận 409, `outbox` đúng 1 thư gửi cho khách thành công.
4. Đặt chuỗi 8 buổi → 1 thư, bảng 8 dòng, tổng đúng. Chuỗi 409 → 0 thư.
5. Khách huỷ đơn → 1 thư; huỷ quá hạn 422 / đơn người khác 404 → 0 thư.
6. **Huỷ đồng thời** khách + Quản lý cùng một đơn → 1 yêu cầu thành công, đúng 1 thư và là loại của người thắng (`BOOKING_CANCELLED_BY_CUSTOMER` hoặc `_BY_ADMIN`).
7. Khách huỷ chuỗi khi buổi gần nhất còn < 24 giờ → thư liệt kê đúng các buổi đã huỷ + câu "vẫn giữ". `NOTHING_TO_CANCEL` → 0 thư. Buổi bị huỷ lẻ ngay trước đó không có trong danh sách.
8. Quản lý huỷ hộ với lý do `<b>Sân</b> <script>alert(1)</script>` → HTML chứa `&lt;script&gt;`, không chứa `<script>`; tiêu đề không chứa lý do; không có tên Quản lý.
9. Ngừng khách kèm huỷ (3 đơn lẻ + 4 buổi) → 1 thư 7 dòng, không có link `/account/bookings`; `cancelledCount 0` hoặc không chọn huỷ → 0 thư.
10. **SMTP lỗi không làm hỏng đặt sân:** transport luôn ném `ECONNECTION` → 201, đơn có trong DB, log `failed attempts=3`; transport treo → đặt sân vẫn trả trong < 1 giây (không chờ 10 giây) [Q-QA-06]; transport ném lỗi đồng bộ → tiến trình không có unhandled rejection.
11. Thử lại (fake timers): lỗi → 30 giây → lỗi → 2 phút → thành công → đúng 1 thư, `attempts=3`. Lỗi 550 hoặc `EAUTH` → không thử lại [Q-QA-07].
12. **Chèn header:** tên khách `An\r\nBcc: evil@x.com` → thư có 1 người nhận, không có `bcc`, tiêu đề cố định.
13. Guard: `NODE_ENV=production` (giả lập trong unit test guard) + `@demo.local` → `skipped`; thư thứ 21 tới cùng địa chỉ trong 24 giờ → `skipped recipient_limit`, thao tác vẫn 201.
14. Log: chụp `console` → có `c***@…`, không có địa chỉ đầy đủ, không có `SMTP_PASS` (đặt giá trị giả trong test env schema), không có tiêu đề / nội dung thư.
15. Thiếu `SMTP_HOST` (không phải test) → `createMailer` trả `null`, log 1 dòng khi khởi động, không lỗi.

## 9. Câu hỏi cho chủ dự án (TL-x) – đã chốt 2026-11-25 theo đề xuất

- [x] **TL-1 – Số điện thoại cụm sân trong email "Sân đã huỷ" (AC-04.1).** Bảng `venues` không có cột SĐT. Đề xuất: **chỉ ghi tên + địa chỉ cụm**, không thêm cột ở bước này (thêm SĐT cụm là thay đổi của màn hình quản lý cụm sân, làm riêng nếu cần). Requirements AC-04.1, BR-08 đã sửa theo.
- [x] **TL-2 – Hạn mức 20 email / 24 giờ lưu trong bộ nhớ** (đặt lại khi API khởi động lại, mỗi tiến trình đếm riêng). Đề xuất: **chấp nhận** ở bản 1 (một tiến trình). Chuyển sang DB khi chạy nhiều tiến trình hoặc khi làm outbox.
- [x] **TL-3 – Q10 câu trên web sau khi đặt.** Đề xuất: **không thêm** (lý do ở mục 5). Nếu muốn có thì làm FE-2.
- [x] **TL-4 – Đảm bảo gửi [Q3].** Đề xuất: **gửi sau commit trong tiến trình** (ADR-0014), chấp nhận mất email khi khởi động lại và hiếm khi trùng khi timeout. Chọn outbox thì design phải sửa mục 2, 4, 7 (thêm migration `email_outbox`, sửa 4 đường ghi) và tốn thêm khoảng 1,5 ngày.
- [x] **TL-5 – Khách huỷ lẻ một buổi của chuỗi:** gửi email loại 3 với tiêu đề "Đã huỷ đơn #id" và thêm dòng "Buổi k/n của lịch định kỳ". Đề xuất: **đồng ý** (khớp BR-07).
- [x] **TL-6 – Production chưa có SMTP (Q11):** để trống `SMTP_HOST` thì email tắt và API vẫn chạy; khi có `SMTP_HOST` thì bắt buộc `SMTP_PORT`, `SMTP_FROM`, `WEB_URL` (https). Đề xuất: **đồng ý**; nhà cung cấp chọn ở bước 14.
- [x] **TL-7 – Tài khoản `@demo.local` không nhận email trên bản demo [Q6]:** nhà tuyển dụng dùng tài khoản seed sẽ không thấy email nào. Đề xuất: **giữ** (an toàn uy tín người gửi). Muốn khoe email thì đưa ảnh chụp Mailpit vào README, hoặc nhà tuyển dụng tự đăng ký bằng email thật (bị chặn bởi hạn mức 20 / 24 giờ).

## Câu hỏi QA đã chốt (2026-11-25)

Câu hỏi QA phát hiện khi viết [test-cases.md](test-cases.md); chủ dự án đồng ý mọi đề xuất ngày 2026-11-25. Đã sửa các mục ghi `[Q-QA-xx]` ở trên và requirements.md.

| Mã | Chốt | Sửa ở design |
| --- | --- | --- |
| Q-QA-01 | Sự kiện 7 không có link nào (kể cả "Đặt sân khác") | 3.1, BE-3 |
| Q-QA-02 | Sự kiện 1, đơn đặt khi còn < 24 giờ (`startAt − 24h ≤ createdAt`): thay hạn huỷ bằng "Đơn này không huỷ online được vì còn dưới 24 giờ" | 3, 3.1, BE-3 |
| Q-QA-03 | Sự kiện 7 có đơn ở nhiều cụm: mỗi cụm một dòng "tên – địa chỉ", mỗi cụm một lần, theo thứ tự xuất hiện trong bảng | 3.1, BE-3 |
| Q-QA-04 | Sự kiện 5, 6 khi khách đã ngừng (`is_active = false` lúc dựng thư): **không link nào** (PM điều chỉnh 2026-11-25: bỏ cả "Đặt sân khác"), ghi "Vui lòng liên hệ sân" | 3, 3.1, BE-3 |
| Q-QA-05 | "Buổi k/n của lịch định kỳ" áp cho cả sự kiện 3 và 5 khi đơn là buổi của chuỗi | 3, 3.1, BE-3 |
| Q-QA-06 | "Thời gian bình thường" = request đặt / huỷ trả < 1 giây khi transport treo | 6, 8.10 |
| Q-QA-07 | `EAUTH` là lỗi vĩnh viễn, không thử lại; lỗi không có `code` / `responseCode` là tạm thời | 2.4, 3 `retry.ts`, BE-4, 8.11 |
| Q-QA-08 | `MAX_PENDING = 500` tính mọi việc chưa có kết quả cuối, kể cả việc đang chờ thử lại | 2.2, BE-5 |
| Q-QA-09 | So khớp `demo.local` không phân biệt hoa thường, gồm cả `*.demo.local`; vẫn gửi `demo.local@gmail.com`, `@demo.local.evil.com` | 3 `recipientGuard.ts`, BE-4 |
| Q-QA-10 | Hạn mức 20 / 24 giờ: khoá = email chữ thường; mỗi việc đã qua guard tính 1 lần dù `sent` hay `failed`; `skipped` không tính | 3 `recipientGuard.ts`, BE-4 |
| Q-QA-11 | `WEB_URL` có path / query → lỗi khởi động ở mọi môi trường, chỉ tự bỏ `/` cuối; "giá trị mẫu `sfm.local`" = tên miền địa chỉ `SMTP_FROM` bằng `sfm.local` (không phân biệt hoa thường) | 3.3, BE-1 |

## 10. Quyết định kiến trúc

- [ADR-0014 – Email gửi sau commit trong tiến trình, không dùng outbox (bản 1)](../../adr/0014-email-gui-sau-commit-trong-tien-trinh.md)

## 11. Kết quả Backend (2026-11-26)

### 11.1 Đã làm

- Module `api/src/modules/notifications/`: `events.ts` (7 sự kiện, `refOf`), `notify.ts`, `dispatcher.ts` (hàng đợi, `drain`, `resetNotificationsForTest`, `getMemoryTransport`, `setRecipientGuardForTest`, `setTransportForTest`), `mailer.ts`, `retry.ts`, `wait.ts` (timer `unref` dùng chung cho timeout / chờ thử lại), `recipientGuard.ts`, `email.load.ts`, `log.ts`, `templates/` (`html.ts`, `layout.ts` – khung + dựng HTML và text từ cùng một nội dung, `render.ts` – 7 hàm, `types.ts`). `api/src/lib/vnFormat.ts`.
- Gắn `notify` ở đúng 7 chỗ của 2.3 (sau `withDeadlockRetry` / câu `UPDATE`, chỉ nhánh thành công). `cancelSeries` và `cancelUpcomingOfCustomerAsAdmin` trả `{ count, candidateIds }`; response và chữ ký hàm public không đổi.
- Env (3.3) trong `envSchema.ts`, `.env.example`, `test/load-test-env.ts` (cố định `WEB_URL`, `SMTP_FROM`). Không migration. Không request Postman mới.
- Test dọn dữ liệu cũ (`cleanupTestUsers`, `cleanupVenueData`, `wipeQaBookings`) gọi `drain()` trước khi xoá (TC-105).
- `docs/api/README.md` mục "Email khi chạy dev (Mailpit)"; checklist deploy (`docs/features/auth/design.md` 2.12) thêm mục Email.

### 11.2 Chỗ khác design / bổ sung

| # | Design | Đã làm | Lý do |
| --- | --- | --- | --- |
| D-1 | BE-1 cài `nodemailer` + `@types/nodemailer` | Chỉ `nodemailer@10.6.1` (ghim đúng bản) | Nodemailer 10 tự có kiểu (`dist/cjs/nodemailer.d.ts`); `@types/nodemailer` (8.x) là kiểu cho bản cũ, cài thêm dễ lệch kiểu |
| D-2 | 3.1, PM 2026-11-25 | Sự kiện 5, 6 với khách đã ngừng: **không link nào**, chỉ "Vui lòng liên hệ sân để được hỗ trợ." (đã sửa 3.1, AC-04.1b, BR-05, TC-031) | Quyết định PM |
| D-3 | TC-021 ghi "Chủ Nhật 29/11/2026" | "Chủ nhật 29/11/2026" | Giống `formatWeekdayDate` của web (booking Q-QA-01); đổi thì test parity FE-1 lệch. QA sửa kỳ vọng TC-021 |
| D-4 | 3 `drain()` "chờ cả lần thử lại khi dùng fake timers" | `drain()` chờ tới khi hết việc; khi **300 ms (giờ thật) không việc nào đổi trạng thái** mà còn timer chờ (thử lại 30 giây / 2 phút, timeout 10 giây) thì cho các timer đó hết giờ ngay | Test không chờ thật 2,5 phút, transport treo không làm `drain` treo; 300 ms đủ để hook test đọc DB không bị coi là treo. Chỉ test gọi |
| D-5 | TC-056 tích hợp dùng fake timers | Mốc 30 giây / 2 phút / 10 giây kiểm ở unit `retry.test.ts` (fake `setTimeout`); tích hợp dùng `drain()` (lỗi 2 lần → `sent attempts=3`, đúng 1 thư) | Giả `setTimeout` trong test tích hợp làm treo driver MySQL / Supertest |
| D-6 | 3.4 `error=` "err.code / responseCode" | Ưu tiên `responseCode` (số) rồi mới `code` (chỉ nhận dạng `[A-Z0-9_]`); không có → `UNKNOWN`; timeout của mình `ETIMEOUT_LOCAL` | `EAUTH` kèm `535` log `error=535`; chặn chuỗi lạ (có thể chứa dữ liệu) lọt vào log |
| D-7 | 2.3 lọc dòng đã huỷ bằng SQL | Như design (`id IN candidateIds AND status = CANCELLED AND cancelled_at = now AND cancelled_by [AND cancelled_by_id]`); sự kiện 4, 6 đọc thêm mọi buổi của chuỗi (≤ 12) để đánh số k/n và tìm buổi "vẫn giữ" | – |
| D-8 | 3.1 | Thêm dòng "Địa chỉ" cụm trong khối thông tin đơn ở mọi thư; hạn huỷ ghi "Hạn huỷ online: trước 18:00 27/11/2026"; ký tự điều khiển (CR / LF…) trong tên / lý do đổi thành khoảng trắng ở cả HTML và text | BR-08 cho phép địa chỉ cụm; ký tự điều khiển: phòng thủ thêm cho bản text (TC-043) |
| D-9 | 3 `log.ts` dùng `console.info` | ESLint cho phép `console.info` **chỉ** ở `notifications/log.ts` | Quy tắc `no-console` của dự án chỉ cho `warn` / `error` |
| D-10 | – | Test tĩnh `notifications.nonEvents.int.test.ts`: `notify({ kind })` chỉ có đúng 7 chỗ gọi ở các service của 2.3 | Thêm chỗ gọi mới phải sửa design + test (BR-01, BR-02) |
| D-11 | TC-110 `scripts/mutate-email.ts` "giống `mutate-tasks.ts`" | Tách bộ chạy chung `scripts/mutationRunner.ts`; `vitest.mutate.config.mts` chọn bộ đột biến theo `MUTATION_SET` (`email` / mặc định `tasks`) | Không chép trùng script; `mutate-tasks.ts` chạy lại vẫn đúng |
| D-12 | TC-014 `429` (cancelLimiter thu nhỏ), TC-089 | Không viết test riêng | Rate limit chặn trước service nên không tới `notify`; TC-089 là review thủ công + CI |
| D-13 | FE-1 | Sửa `formatWeekdayDate` của **API**: chuỗi không có phần giờ ("T") phải đúng `yyyy-MM-dd`, sai → "—" | Test parity bắt lệch: `"2026-1-5"` web → "—", API → "Thứ Hai 05/01/2026" vì rơi vào `new Date(...)` (V8 đọc theo múi giờ máy, kết quả đổi theo TZ). Sửa phía API để giữ nguyên hiển thị web; API thật chỉ truyền Date nên không đổi nội dung email |

### 11.3 Mutation test (TC-110)

`cd api && npx tsx scripts/mutate-email.ts` – **28 / 28 đột biến bị bắt** (chạy lại 2026-11-26 sau khi sửa theo review; (1)–(17) như lần đầu, (5) đổi thành "tên cụm vào tiêu đề" và (6) "`to` kèm tên hiển thị cố định" vì thư không còn họ tên khách; (18)–(28) mới). Bộ tasks chạy lại (`scripts/mutate-tasks.ts`): **27 / 27 bị bắt**.

| Đột biến | Kết quả | Số test đỏ | File test |
| --- | --- | --- | --- |
| (1) notify vào trong callback $transaction (trong run của withDeadlockRetry) | Bị bắt | 4 | `notifications.resilience.int.test.ts` |
| (2) chờ gửi xong rồi mới trả response | Bị bắt | 6 | `notifications.resilience.int.test.ts` |
| (3) gọi notify trước khi biết câu UPDATE đổi được dòng | Bị bắt | 2 | `notifications.cancel.int.test.ts`, `notifications.concurrency.int.test.ts` |
| (4) bỏ escape trong tag html | Bị bắt | 7 | `html.test.ts`, `notifications.security.int.test.ts` |
| (5) đưa tên cụm (dữ liệu nhập tay) vào tiêu đề | Bị bắt | 5 | `templates.test.ts`, `notifications.booking.int.test.ts` |
| (6) `to` kèm tên hiển thị | Bị bắt | 2 | `notifications.booking.int.test.ts` |
| (7) đảo thứ tự chờ thử lại (2 phút rồi 30 giây) | Bị bắt | 6 | `retry.test.ts` |
| (8) coi SMTP 5xx là lỗi tạm thời | Bị bắt | 3 | `retry.test.ts` |
| (9) bỏ kiểm @demo.local khi production | Bị bắt | 7 | `recipientGuard.test.ts`, `notifications.guard.int.test.ts` |
| (10) hạn mức 20 → 21 email / 24 giờ | Bị bắt | 3 | `recipientGuard.test.ts`, `notifications.guard.int.test.ts` |
| (11) bỏ maskEmail trong log | Bị bắt | 7 | `log.test.ts`, `notifications.resilience.int.test.ts` |
| (12) log err.message | Bị bắt | 3 | `log.test.ts`, `notifications.resilience.int.test.ts` |
| (13) bỏ điều kiện cancelled_at = now khi đọc buổi đã huỷ | Bị bắt | 1 | `notifications.cancel.int.test.ts` |
| (14) sự kiện 7 có link /account/bookings | Bị bắt | 4 | `templates.test.ts`, `notifications.people.int.test.ts` |
| (15) không chuẩn hoá WEB_URL (giữ '/' cuối) | Bị bắt | 1 | `envSchema.test.ts` |
| (16) bỏ .catch ở promise nền | Bị bắt | 4 | `notify.test.ts`, `notifications.resilience.int.test.ts` |
| (17) bảng không giới hạn 50 dòng | Bị bắt | 2 | `templates.test.ts` |
| (18) hết timeout 10 giây phía mình vẫn thử lại (BUG-01) | Bị bắt | 3 | `retry.test.ts`, `notify.test.ts` |
| (19) bỏ hạn mức tổng email / 24 giờ (M-2) | Bị bắt | 6 | `recipientGuard.test.ts`, `notifications.guard.int.test.ts` |
| (20) khoá đếm Gmail không bỏ dấu chấm (M-2) | Bị bắt | 4 | `recipientGuard.test.ts`, `notifications.guard.int.test.ts` |
| (21) production không bắt buộc STARTTLS (M-1) | Bị bắt | 1 | `mailer.test.ts` |
| (22) SMTP_FROM cho phép , ; " trong tên hiển thị (L-1) | Bị bắt | 4 | `envSchema.test.ts` |
| (23) bỏ lưới chống lỗi khi ghi log việc nền (L-3) | Bị bắt | 1 | `notify.test.ts` |
| (24) bỏ rào NODE_ENV=test của hàm chỉ dùng cho test | Bị bắt | 4 | `dispatcher.testOnly.test.ts` |
| (25) buổi 'vẫn giữ' tính cả buổi bắt đầu đúng +24 giờ | Bị bắt | 1 | `email.load.test.ts` |
| (26) bỏ hạn mức 10 email / tài khoản / 24 giờ (M-2 bổ sung) | Bị bắt | 3 | `recipientGuard.test.ts`, `notifications.guard.int.test.ts` |
| (27) thư do Quản lý gây ra cũng bị chặn / tính hạn mức | Bị bắt | 4 | `recipientGuard.test.ts`, `notifications.guard.int.test.ts` |
| (28) cảnh báo chạm hạn mức tổng mỗi lần (không giới hạn 1 lần / giờ) | Bị bắt | 1 | `recipientGuard.test.ts` |

### 11.4 Việc cho Frontend

- **FE-1** `web/src/lib/format.parity.test.ts`: so `api/src/lib/vnFormat.ts` với `web/src/lib/format.ts` (`formatVnd`, `formatDate`, `formatTimeRange`, `formatDateTimeVn`, `formatRecurrence`, `formatWeekdayDate`). Bản API của `formatWeekdayDate` nhận **cả** chuỗi `yyyy-MM-dd` (như web) **lẫn** `Date` / ISO (đổi sang ngày VN trước) – parity so trên chuỗi ngày, và so `api.formatWeekdayDate(date)` với `web.formatWeekdayDate(ngày VN của date)`. `formatVnd` bản API nhận thêm `Prisma.Decimal` (đối tượng có `toString()`). Các hàm chỉ có ở API (`vnDateString`, `formatSlot`) không cần parity. Không sửa giao diện (TL-3).

### 11.5 Sửa theo review (2026-11-26)

Theo "Quyết định sau review" trong [progress.md](progress.md) (chủ dự án đồng ý) và hai bổ sung của PM cho M-2 cùng ngày.

| Mục | Đã sửa | File chính | Test |
| --- | --- | --- | --- |
| BUG-01 / L-2 (gửi trùng khi SMTP chậm) | Nodemailer `connectionTimeout` / `greetingTimeout` / `socketTimeout` = 5 / 5 / 8 giây (< timeout tổng 10 giây). Hết 10 giây phía mình (`ETIMEOUT_LOCAL`) → **không thử lại**, `SendResult.outcomeUnknown = true`, log `failed attempts=n error=ETIMEOUT_LOCAL reason=timeout_unknown`. Lỗi Nodemailer tự báo (`ETIMEDOUT`, `ECONNECTION`, 4xx…) vẫn thử lại 30 giây → 2 phút. ADR-0014 thêm mục "Cập nhật 2026-11-26", 2.2 và 2.4 sửa theo | `retry.ts`, `mailer.ts`, `log.ts`, `dispatcher.ts` | TC-058 (đổi kỳ vọng), TC-062, TC-088, TC-088b |
| M-1 (TLS) | Chỉ khi `NODE_ENV=production`: `requireTLS: !SMTP_SECURE`, `tls: { minVersion: "TLSv1.2" }`; không đặt `rejectUnauthorized` (giữ mặc định kiểm chứng chỉ). Dev / Mailpit không đổi | `mailer.ts`, `.env.example`, `docs/api/README.md`, checklist deploy | TC-088c |
| M-2 (a) hạn mức tổng | Env `EMAIL_DAILY_LIMIT` (số nguyên ≥ 1, mặc định 200): tổng email / 24 giờ cửa sổ trượt cả hệ thống → `skipped reason=global_limit`; chạm hạn mức → `console.warn` "[email] global_limit reached limit=…/24h" tối đa 1 lần / giờ, không địa chỉ | `envSchema.ts`, `recipientGuard.ts`, `log.ts` | TC-074, TC-074b |
| M-2 (b) khoá đếm | `recipientKey`: chữ thường, bỏ `+tag`; `gmail.com` / `googlemail.com` bỏ thêm dấu chấm phần trước `@`, `googlemail` → `gmail`. Chỉ dùng để đếm, `to` giữ nguyên | `recipientGuard.ts` | TC-073 |
| M-2 (c) lời chào | Mọi thư "Chào bạn,"; `email.load.ts` không đọc `users.name`; `Recipient` bỏ `name` | `templates/layout.ts`, `render.ts`, `types.ts`, `email.load.ts` | TC-033 (thay TC-030), TC-001, TC-041 |
| M-2 bổ sung 1 (PM) | Hạn mức **10 email / tài khoản chủ đơn / 24 giờ** (`account_limit`; `Recipient.userId` chỉ làm khoá, không vào thư). Thứ tự người nhận → tài khoản → tổng; bị chặn ở bước trước không tính bước sau. `skipped` do hạn mức log mức `warn` | `recipientGuard.ts`, `email.load.ts`, `log.ts` | TC-079 |
| M-2 bổ sung 2 (PM) | **Thư do Quản lý gây ra (sự kiện 5, 6, 7)** không bị chặn, không được tính ở mọi hạn mức (bảng có kiểu `isAdminTriggered` trong `events.ts`, `guard.admit(email, { accountId, byAdmin })`); vẫn kiểm định dạng, `demo.local`, hàng đợi 500. Rủi ro còn lại (DoS thư khách tự gây ra) ghi ở mục 6 và BR-12b; triệt để = xác minh email khi đăng ký (bản 2) | `events.ts`, `recipientGuard.ts`, `dispatcher.ts` | TC-080b |
| L-1 | `SMTP_FROM`: tên hiển thị và địa chỉ không có `,` `;` `"` | `envSchema.ts` | TC-082b |
| L-3 | `.catch` của việc nền bọc `logEmail` trong try/catch, thêm `.catch(() => undefined)` cuối chuỗi | `dispatcher.ts` | TC-063 |
| Review code Nên sửa 1 | `drain`, `getMemoryTransport`, `setTransportForTest`, `setRecipientGuardForTest`, `resetNotificationsForTest` ném lỗi khi `NODE_ENV !== "test"` | `dispatcher.ts` | TC-064 |
| Review code Nên sửa 2 | `loadEmailData` tách thành 7 hàm nạp, gọi qua bảng `LOADERS: { [K in EmailKind]: Loader<K> }` (thiếu / thừa loại là lỗi biên dịch); `keptWithin24h(bookings, cancelledAt)` là hàm thuần export | `email.load.ts` | TC-034 + test tích hợp cũ |
| Gợi ý (mutation) | `vitest.mutate.config.mts`: `MUTATION_SET` chỉ nhận `tasks` / `email`, sai → ném lỗi; `Mutation` / `toLf` chuyển sang `scripts/mutation.types.ts` (bộ email không import từ tasks); `staff.schedule.int.test.ts`, `recurring.create.int.test.ts` gọi `drainNotifications()` trước khi xoá đơn | `scripts/`, `vitest.mutate.config.mts` | Mutation 11.3 |

Chỗ khác so với yêu cầu sửa:
- D-14: `Recipient` thêm `userId` (dữ liệu nội bộ cho hạn mức tài khoản). Không render vào thư (BR-08 vẫn đúng: không có `userId` trong thư).
- D-15: hạn mức tài khoản 10 / 24 giờ thấp hơn hạn mức người nhận 20 nên với một tài khoản thì hạn mức 10 chặn trước; hạn mức 20 còn tác dụng khi **nhiều tài khoản** cùng một hộp thư (alias). Khách đặt nhiều đơn + huỷ trong một ngày (> 10 thao tác) sẽ không nhận các thư sau (đơn vẫn thành công).
- D-16: Test tích hợp TC-077 (20 / người nhận) nới `accountLimit` để kiểm riêng hạn mức người nhận; `notify.test.ts` TC-060 nới hạn mức tổng (500 người nhận khác nhau).

Mutation sau khi sửa: email **28 / 28** bị bắt, tasks **27 / 27** (bảng 11.3). Kiểm tra: `npm run lint`, `npm run typecheck` sạch; `npm test` **2840 / 2840** pass (151 file).

## Phụ lục: cài Mailpit trên Windows (không Docker)

Đã đối chiếu với tài liệu Mailpit theo hiểu biết hiện có. Những chỗ ghi **(cần kiểm khi chạy)** thì chạy `mailpit.exe --help` để xác nhận.

1. Tải từ `https://github.com/axllent/mailpit/releases` (bản mới nhất). Tệp cho Windows 64-bit: `mailpit-windows-amd64.zip`; máy ARM: `mailpit-windows-arm64.zip`. Mở trang release để chắc tên tệp đúng (cần kiểm khi chạy).
2. Giải nén vào `C:\tools\mailpit\` (có `mailpit.exe`). Có thể thêm thư mục vào `PATH`. Scoop: `scoop install mailpit` (gói có trong bucket `main` hay phải thêm bucket khác thì cần kiểm khi chạy bằng `scoop search mailpit`).
3. Chạy trong một terminal riêng, chỉ nghe trên máy mình:
   ```
   C:\tools\mailpit\mailpit.exe --smtp 127.0.0.1:1025 --listen 127.0.0.1:8025
   ```
   `--smtp` là địa chỉ SMTP (mặc định `[::]:1025`, nghe mọi giao diện mạng). `--listen` là giao diện web + API (mặc định `[::]:8025`). Ghi rõ `127.0.0.1` để không mở ra mạng LAN. Windows Firewall hỏi quyền thì chọn Cancel. `Ctrl+C` để tắt.
4. Mở `http://localhost:8025` để xem email (có xem trước HTML, xem bản text, kiểm HTML).
5. **Giữ email sau khi tắt:** mặc định Mailpit dùng database tạm và **xoá khi tắt**. Muốn giữ thì thêm `--database C:\tools\mailpit\mailpit.db` (tệp SQLite; biến môi trường tương ứng `MP_DATABASE`). Mặc định chỉ giữ 500 thư gần nhất (`--max`). Tên cờ cần kiểm khi chạy (`mailpit.exe --help`).
6. `api/.env` (chủ dự án tự sửa theo `.env.example`): `SMTP_HOST=127.0.0.1`, `SMTP_PORT=1025`, `SMTP_SECURE=false`, `SMTP_USER=`, `SMTP_PASS=` để trống, `SMTP_FROM="Sân thể thao <no-reply@sfm.local>"`, `WEB_URL=http://localhost:3000`. Mailpit không cần đăng nhập SMTP và không bật TLS, Nodemailer với `secure: false` gửi thường. Khởi động lại `npm run dev`, đặt thử một đơn bằng `customer@demo.local` rồi xem email ở `http://localhost:8025`.
7. Thử AC-05.1 / AC-05.2: tắt Mailpit rồi đặt đơn → 201, log `failed` sau khoảng 2,5 phút (3 lần thử). Bật lại Mailpit trong vòng 2 phút sau lần lỗi đầu → thư đến ở lần thử sau.
