# Tiến độ: Chat với nhân viên

- **Slug:** `live-chat`
- **Branch:** `feature/live-chat`
- **Cập nhật lần cuối:** 2026-11-30

PM (lệnh `/feature`) cập nhật file này sau mỗi bước. Khi chạy lại `/feature`, quy trình đọc file này để làm tiếp từ chỗ dừng.

## Các bước

| # | Bước | Trạng thái | Ghi chú |
| --- | --- | --- | --- |
| 1 | BA – yêu cầu (bản gọn) | Xong | 7 story, 35 AC, 20 BR, Q1–Q12 |
| 2 | Tech Lead – thiết kế + duyệt chung yêu cầu và thiết kế | Đã duyệt | 2026-11-30 theo đề xuất; design.md + ADR-0017 (SSE cùng tên miền, hub trong tiến trình); TQ-1..5 |
| 3 | Figma – chỉ màn hình chính | BỎ QUA | TQ-2: Hộp thư không thuộc 5 màn hình chính; Figma Starter hết lượt MCP |
| 4 | QA – viết test case | Xong | 292 TC; 12 câu QA trả lời 2026-11-30 (theo QA) |
| 5 | Backend | Xong (sửa theo review 2026-12-02) | BE-1..13; 152 test mới; api 195 file / 3348 test pass; 16 điểm diễn giải ghi trong báo cáo (DTO, resync, clientMsgId UUID v4, page clamp…) |
| 6 | Frontend | Xong | FE-1..FE-11 (trừ thử SSE trên Vercel preview); 201 test web mới / sửa (web 210 file / 3044 test pass); E2E `live-chat.spec.ts` + Hộp thư 375px chạy được trên bản build local với API dev (15 pass, 1 bỏ qua), chưa chạy với MySQL E2E riêng: CI chạy; Lighthouse Mobile `/` 92, Bình Minh 91; chunk: tầng 0 +1,0 KB, watcher 2,3 KB, tầng 1 11,3 KB, tầng 1b 13,8 KB (docs/lighthouse.md) |
| 7 | QA – chạy test | Xong | 2026-12-02: 271 Pass, 0 bug Cao / TB; còn thủ công + thử SSE Vercel preview (xem test-cases.md) |
| 8 | Review code + bảo mật | Xong | Bảo mật: 0 Nghiêm trọng/Cao; TB-1, TB-2, T-1, T-3..T-6 đã sửa; T-2 (Origin check toàn API) để PR riêng. Code: mục nên sửa 2.1–2.11, 3.1–3.11 đã sửa (3f16dd3, 11ab5ff, 66bf654..8115d80); api 3370 test, web 3062 test |
| 9 | Nghiệm thu | Đạt | 2026-12-02; chủ dự án đồng ý kiểm SSE trên production ngay sau merge (phương án B nếu lỗi) và sửa lỗ hổng cross-spawn / ws bằng PR riêng |
| 10 | Pull Request | Xong | [#60](https://github.com/KZen2910/sports-facility-management/pull/60) |

## Đồng bộ công cụ

| Tài liệu | Dịch vụ | Trạng thái | Link | Ghi chú |
| --- | --- | --- | --- | --- |
| Giao diện | Figma | CHƯA VẼ | | |
| requirements.md | Google Docs | KHÔNG DÙNG | | |
| design.md | Google Docs | KHÔNG DÙNG | | |

## Frontend (FE-1..FE-11), ghi chú bàn giao

- **Còn lại trước PR:** thử SSE trên Vercel preview (FE-11, TQ-3): mở cuộc 5 phút (≥ 3 lần xoay), tin ≤ 2 giây, không trùng / mất tin; ghi kết quả vào mục này. Chạy `live-chat.spec.ts` trong CI (workflow E2E của bước 16, cần MySQL 8); bản chạy local đã dùng API dev ở cổng 5000 qua `next start` cổng 5602.
- **Lệch / diễn giải so với thiết kế (8 điểm):**
  1. `Last-Event-ID`: `EventSource` mới không đặt được header này và trình duyệt chỉ nhớ id của sự kiện `message`. Đã sửa tận gốc: API nhận `?lastEventId=` (441163d) và `ready.lastEventId` (id tin mới nhất trong phạm vi, 11ab5ff). Web nối `?lastEventId=<mốc>` vào MỌI lần mở luồng; có mốc thì tự đóng và mở luồng mới sau 2 giây thay vì để trình duyệt nối lại bằng URL cũ; mốc lấy từ tin `message` cuối hoặc `ready.lastEventId`. Chỉ resync khi máy chủ báo `resume="resync"` hoặc chưa có mốc nào. Tìm ra khi chạy E2E thật (tin gửi trong khoảng ngắt 2 giây của lần xoay đầu bị mất).
  2. Gợi ý cụm từ `/booking/new`: URL đó chỉ có `courtId`, không có slug cụm, nên widget chỉ truyền `venueSlug` khi ở `/venues/[slug]`; ở trang khác máy chủ gợi ý theo đơn gần nhất (BR-04 mục 2).
  3. Nút "Kết thúc trò chuyện" dùng hộp xác nhận (`ConfirmDialog`) ở cả widget và Hộp thư.
  4. `BottomNav` của nhân viên thêm mục "Hộp thư" (4 mục thay vì 3, `grid-cols-4`); Quản lý không có thanh đáy nên chỉ có mục trong menu người dùng.
  5. Nút nổi: huy hiệu dùng token `bg-foreground text-background` (không có token đỏ đủ tương phản trong site).
  6. Khách có tin chưa đọc: mở khung thì vào thẳng chế độ nhân viên (không qua bot).
  7. Hết phiên: `session-expired` đưa luồng về trạng thái `expired` (không nối lại); đăng nhập lại (`startSession` → `startChatSession`, tăng `sessionEpoch` ở `unread-store`) mở lại luồng và tải lại huy hiệu, không cần tải trang. Đăng xuất ở một tab: tab đó tải lại trang (đóng luồng), máy chủ đóng luồng các tab khác của cùng phiên bằng `session-expired` (T-3), nên không cần BroadcastChannel.
  8. Lỗi do nơi nhận sự kiện ném ra không còn bị nuốt: `console.error` khi dev, Sentry khi có DSN.
- **TC chưa tự động hoá ở web:** TC-260 (ngân sách chunk) chỉ có script `npm run size` + số ghi trong docs/lighthouse.md, chưa là test vì phụ thuộc `.next`; TC-272 (đổi mật khẩu ở phiên khác) và TC-275 (đăng xuất khi chat đang mở trên bản build) chưa có E2E; TC-271 có sẵn nhưng chỉ chạy khi `E2E_SLOW=1` (> 200 giây). TC-218 phần "read được gọi" phủ bằng `staff-chat.test.tsx`. TC-252 (AreaGate) phủ bằng E2E (khách vào `/staff/inbox`), chưa có test đơn vị mở rộng `area-gate` (Server Component async).

## Backend – ghi chú bàn giao

Điểm lệch / diễn giải so với thiết kế (BE-1..BE-13) và bổ sung sau review 2026-12-02:

1. Hằng số SSE nằm ở `lib/realtime/hub.ts` (hub không import `modules/chat`); test đổi hạn mức qua `hub.configure({...})`, không có biến môi trường `CHAT_MAX_STREAMS`.
2. Bắt kịp quá 200 tin: `ready.resume="resync"` và không gửi tin nào.
3. `Last-Event-ID` sai định dạng / ngoài khoảng INT coi như không có; mốc hợp lệ nhưng không còn (hoặc ngoài phạm vi người xem) thì `resync`. Từ 2026-11-30: query `?lastEventId=` có tác dụng như header, header ưu tiên.
4. `clientMsgId` chỉ nhận UUID v4 chữ thường (chặt hơn `z.uuid()`), vì CHAR(36) không phân biệt hoa thường. Mã đã dùng cho tin khác của chính người gửi → 400.
5. Số chưa đọc chỉ đếm tin `TEXT` (khách: tin của STAFF / ADMIN; nhân viên: tin của khách, không tính `SUMMARY`); huy hiệu Hộp thư dùng `last_customer_message_id > staff_last_read_id`.
6. `page` Hộp thư dùng `pageSchema` + `clampPage` chung: `page` sai hoặc > 1000 → 400, vượt số trang → trang cuối (khác TC-117 "200 rỗng").
7. Tin SYSTEM đặt `last_message_id` nhưng không đổi `last_message_at` (đồng hồ 24 giờ chỉ do tin TEXT); lịch sử khách xem trước bằng tin chữ cuối.
8. DTO thêm: `ConversationDto.demoNotice`, `GET start.demoNotice`, `customer.contactMasked` ở chi tiết Hộp thư, tin SYSTEM có `text:""` + `systemCode`; meta danh sách Hộp thư `{page,pageSize,total,totalPages}`, lịch sử `{nextCursor}`, tin `{hasMore,nextBefore}`.
9. Lọc người nhận SSE lấy thêm `is_active` và `email` trong cùng 1 câu SQL (gửi `session-expired` cho tài khoản bị ngừng, xét viewer demo); người đang gõ không nhận lại `typing` của mình.
10. Đóng cuộc phát 2 sự kiện: `message` (SYSTEM) và `conversation closed`.
11. Đóng lười ở `start`, chi tiết, typing, close, gửi tin và tạo cuộc.
12. Tạo cuộc không khoá dòng cuộc; request thua chạm unique `open_customer_id` và trả 409 `CHAT_ALREADY_OPEN`.
13. `created_at` / `closed_at` đọc đồng hồ SAU khi khoá dòng cuộc (trừ khi test truyền `now`), nên thứ tự id và created_at khớp nhau.
14. `withSessionIpLimit` thêm mới, `withStaffIpLimit` giữ; `/api/staff/inbox/*` có phiên dùng trần chat 3000 / IP.
15. Seed lần đầu (chưa có cụm Ánh Dương) tạo chat sau bước tạo cụm.
16. Seed `khach2@` có 1 tin chưa đọc cho `staff@` (huy hiệu Hộp thư = 1).
17. (Review) Tài khoản demo dùng chung: khoá rate limit và nhóm luồng thêm IP; trần 20 luồng / IP; CUSTOMER ≤ 80% trần tiến trình; hạn mức khách 300 / 15 phút (nhân viên 900); đăng xuất đóng luồng của đúng phiên; job xoá sau 24 giờ cả cuộc của mọi khách seed; nhân viên bị gỡ cụm giữa lúc đọc phạm vi và lúc khoá không gửi được.
18. (Review) `ready` kèm `lastEventId`; `markRead` chỉ phát `read` khi UPDATE đổi dòng; job dọn dẹp chạy 3 bước độc lập, mỗi cuộc có try / catch; tắt API chỉ chạy một lần và không nhận luồng mới khi đang tắt.
19. (Review) `chat.service.ts` tách thành `chat.service.ts` (chi tiết, tin, đóng), `chat.send.service.ts` (gửi, đọc, typing), `chat.customer.service.ts` (start, tạo cuộc, lịch sử); `viewerOf` / `loadScoped` ở `chat.core.ts`.

## Kiểm SSE trên production (2026-12-02, sau merge PR #60)

Đo bằng curl / script Python từ máy local tới `https://sports-facility-management-nine.vercel.app` (qua rewrite Vercel) và so với gọi thẳng Railway:

| | Qua Vercel | Thẳng Railway |
| --- | --- | --- |
| Header | `text/event-stream`, `no-store, no-transform`, không nén | như nhau |
| Tin mới tới người nhận | ~0,8 giây sau khi gửi (cùng lúc POST trả về) | ~0,6 giây |
| Ping 20 giây | đúng nhịp (20,6 s, 40,6 s) | đúng nhịp |
| Xoay luồng | 100,9 s và 187,2 s (90 ± 10 s), nối lại `?lastEventId=` → `resume: ok` | – |
| Phần mở đầu (`retry`, tin gửi bù, `ready`) | **bị giữ tới lần ghi kế tiếp** (tin mới hoặc ping, tối đa ~20 s) | tới ngay (0,5 s) |

- Kết luận: phương án A dùng được, **không cần phương án B**. Lỗi duy nhất là phần mở đầu bị giữ → tin gửi bù sau mỗi lần xoay có thể tới trễ tới 20 giây. Sửa: ghi thêm comment `: open` ngay sau `ready` (PR `fix/sse-initial-flush`), đo lại sau deploy.
- Đo lại sau PR #61 (comment ghi liền ngay sau `ready`): **chưa hết** – `retry` tới ngay nhưng `ready` + `: open` vẫn bị giữ tới ping 20 giây; một sự kiện ghi tách rời sau đó (vd `typing` ở giây thứ 5) thì kéo cả phần đang giữ đi ngay. Kết luận: Vercel chỉ nhả phần đang giữ khi có một lần ghi **tách rời theo thời gian**. Sửa tiếp: ghi `: open` sau 250 ms (PR `fix/sse-open-flush-delay`).
- Ghi nhận thêm: lượt seed-cron đầu giờ tăng `token_version` của tài khoản demo → phiên demo đang mở nhận 401 (đúng thiết kế seed, có sẵn từ trước).
- Đo lần 3 sau PR #62 (2026-12-02, 3 lần mở luồng qua Vercel, mỗi lần nghe 6 giây): `ready` tới sau 0,8–1,8 giây tính từ lúc mở kết nối, không còn bị giữ tới ping 20 giây. Lần 1 không thấy dòng `: open` trong 6 giây nhưng `ready` vẫn tới.
