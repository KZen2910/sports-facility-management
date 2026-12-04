# Tiến độ: Lưới giờ trống real-time

- **Slug:** `realtime-slots`
- **Branch:** `feature/realtime-slots`
- **Cập nhật lần cuối:** 2026-12-04

PM (lệnh `/feature`) cập nhật file này sau mỗi bước. Khi chạy lại `/feature`, quy trình đọc file này để làm tiếp từ chỗ dừng.

## Các bước

| # | Bước | Trạng thái | Ghi chú |
| --- | --- | --- | --- |
| 1 | BA – yêu cầu (bản gọn) | Xong | 4 story, 24 AC, 10 BR, Q1–Q6 |
| 2 | Tech Lead – thiết kế + duyệt chung yêu cầu và thiết kế | Đã duyệt | 2026-12-04 theo đề xuất; design.md, cập nhật ADR-0017; TQ-1..5; 8 chỗ góp ý cho requirements |
| 3 | Figma – chỉ màn hình chính | BỎ QUA | Roadmap ghi không cần Figma |
| 4 | QA – viết test case | Xong | 221 TC; 2 câu hỏi trả lời 2026-12-04 (theo QA) |
| 5 | Backend | Xong | BE-1..8; 93 test mới; api 208 file / 3463 test pass; BE-7: 500 tab trải 0–1 giây p95 0,85–0,98 giây (sát ngưỡng 1 giây), TQ-5 chưa làm, chờ chủ dự án |
| 6 | Frontend | Xong, có 2 điểm chờ quyết định | FE-1..FE-7 (E2E viết, chưa chạy); Lighthouse venue 86 < 90 (API giả), chunk +3,1 KB; xem mục Frontend bên dưới |
| 7 | QA – chạy test | Xong | 194/221 Pass (c25befa), E2E realtime-slots 7/7 trên DB _e2e; 1 Fail J15 (chunk +0,1 KB) đã xử lý bằng nạp lười |
| 8 | Review code + bảo mật | Xong | Bảo mật 0 Nghiêm trọng/Cao; TB (IPv6 /48 + trần lưới toàn tiến trình) và T-2, T-4 đã sửa. Code: hiệu năng lưới, test quét AST, service, tách hook đã sửa. Kiểm cuối 2026-12-04: api 209 file / 3478 test pass; web 3208/3210, 2 test quá giờ khi chạy cả bộ (auth/server, booking-page) chạy riêng 2 lần đều pass |
| 9 | Nghiệm thu | Đạt | 2026-12-04; BE-7 giữ nguyên (không single-flight); Lighthouse chốt trên production sau merge |
| 10 | Pull Request | Xong | [#68](https://github.com/KZen2910/sports-facility-management/pull/68) |

## Đồng bộ công cụ

Google Docs chỉ dùng khi chủ dự án yêu cầu; mặc định để `KHÔNG DÙNG`.

| Tài liệu | Dịch vụ | Trạng thái | Link | Ghi chú |
| --- | --- | --- | --- | --- |
| Giao diện | Figma | ĐÃ VẼ / CHƯA VẼ / BỎ QUA | | |
| requirements.md | Google Docs | KHÔNG DÙNG | | |
| design.md | Google Docs | KHÔNG DÙNG | | |

### Lần dừng gần nhất
- **Dịch vụ:**
- **Loại lỗi:** hết lượt / hết phiên / chưa kết nối
- **Thông báo lỗi:**
- **Thời gian:**
- **Đã xong:**
- **Còn lại:**

## Backend – ghi chú bàn giao

Cập nhật 2026-12-04 (Backend). Phần `api/` của BE-1..BE-8 đã xong; chưa đụng `web/`, `requirements.md`, `test-cases.md`. Không migration, không thư viện mới, không biến môi trường mới.

**Kết quả lệnh** (`cd api`): `npm run lint` pass; `npm run typecheck` pass; `npm test`: 208 file, 3463 test pass, 0 fail (512 giây). Thêm 93 test mới ở 12 file `slots.*` / `public-hub.test.ts` / `slots.openapi.test.ts`. `hub.test.ts`, `chat.stream.int.test.ts`, mọi test chat và test đặt trùng song song cũ pass, không sửa.

**Commit:** BE-1 `sse.ts` (tách, hub re-export) · BE-2 `PublicHub` + `server.ts` · BE-4/5/6 `publishSlots` + 16 điểm phát + test quét AST · BE-3 route stream + 2 limiter · BE-8 OpenAPI, Postman, README API, `docs/deploy.md`, ghi chú ở `venue-browse`.

**16 điểm phát** (tất cả sau commit, ngoài `$transaction` / `withDeadlockRetry`, test quét `slots.coverage.test.ts` kiểm cả hai): 1 `booking.service.ts · createBooking` · 2 `recurring.service.ts · createRecurring` · 3 `booking.cancel.service.ts · cancelBooking` · 4 `· cancelBookingAsAdmin` · 5 `recurring.cancel.service.ts · cancelRecurring` · 6 `· cancelRecurringAsAdmin` · 7 `people.customer.service.ts · setCustomerStatus` · 8 `pricing.service.ts · saveDay` · 9 `· copyDays` · 10 `· copyToCourts` · 11 `venue.service.ts · updateVenue` · 12 `· setVenueStatus` · 13 `court.service.ts · createCourt` · 14 `· updateCourt` · 15 `· setCourtStatus` · 16 `sport.service.ts · setSportStatus`.

**Số đo BE-7** (script tạm, đã xoá; máy dev Windows 11, 16 luồng CPU, Node 24.13, MySQL test cục bộ `*_test` do `npm test` dùng, pool API mặc định 10, `NODE_ENV=test` nên rate limit nới; API và client chạy hai tiến trình riêng; cụm 4 sân, 8 đơn, giờ mở 06:00–23:00; mỗi dòng là 3 lượt, `GET /availability`, toàn bộ 200, không lỗi):

| N request song song | Trải đều | p50 | p95 | max |
| --- | --- | --- | --- | --- |
| 20 | 0 | 52–96 ms | 57–100 ms | 102 ms |
| 100 | 0 | 250–610 ms | 320–660 ms | 665 ms |
| 100 | 0–1 giây | 10–11 ms | 18–23 ms | 31 ms |
| 500 | 0 (cùng lúc, xấu nhất) | 1,4–1,7 giây | 1,6–1,9 giây | 1,9 giây |
| 500 | 0–1 giây (đúng thiết kế) | 0,77–0,88 giây | **0,85–0,98 giây** | 0,98 giây |
| 500 | 0–3 giây | 8–9 ms | 16–20 ms | 38 ms |

Thông lượng một tiến trình khoảng 290 request lưới / giây (≈ 3,4 ms mỗi lần, 2 câu đọc). Kết luận cho TQ-5: quy mô thật (N ≤ 20) p95 dưới 0,1 giây; ở trần 500 tab trải 0–1 giây p95 sát ngưỡng 1 giây (0,85–0,98), chỉ vượt khi cả 500 tab đòi cùng lúc (1,6–1,9 giây). **Chưa làm single-flight** (theo lệnh: chỉ báo). Đề xuất PM: không cần ở bản 1; nếu muốn chắc ở trần 500 thì quyết định riêng (kèm số đo này). Con số trên máy dev, DB cục bộ, không đo production; Railway có độ trễ DB khác. Đo xong đã dọn dữ liệu (`cleanupVenueData`) và tắt server.

**Chỗ lệch / lựa chọn so với design (không đổi API):**
1. HEAD trả `405` với mã lỗi `METHOD_NOT_ALLOWED` (design chỉ ghi 405) và header `Allow: GET`.
2. `PublicHub.broadcast(topic, frame)` nhận khung đã dựng sẵn (chuỗi), đúng ý "dựng một lần"; `sendTo(client, event)` dùng cho `ready`.
3. `sse.ts` có thêm `writeFrame`, `startTimers` / `stopTimers`, `scheduleOpenFlush`. Trong `chat.stream.ts` `retry: 2000` nay ghi trước `hub.add` (cùng nhịp đồng bộ, không đổi hành vi quan sát được; test chat không sửa vẫn pass).
4. Slug hoa: `slugParamSchema` không đổi chữ thường nên `A_B`, `Anh-Duong` đều 400 `BAD_REQUEST`, đúng như API lưới (TC-E22 chỉ đòi nhất quán).
5. `setCourtStatus` phát ngay sau câu UPDATE, trước câu đếm đơn sắp tới (đếm chỉ để trả response).
6. `publishSlots` bỏ qua `bookingIds` rỗng. `courts` / `venue` / `sport` không đọc DB (trừ `courts` và `sport` đọc 1 câu `courts`); `bookings` / `series` đọc 1 câu `bookings` kèm `court.venueId`.
7. Test hỗ trợ: `test/sse.ts` thêm `openStreamAt` (additive, `openStream` giữ nguyên chữ ký); thêm `test/slotsFixtures.ts`, `test/slotsCoverageScan.ts`.
8. Postman: request mới "Lưới giờ trống – luồng SSE (real-time)" trong thư mục Tra cứu; luồng mở tới khi `rotate`, không chạy trong Collection Runner (ghi trong mô tả). Test của request kiểm mã và header.
9. Cập nhật câu "không real-time" ở `venue-browse` (design.md 2 chỗ, requirements.md AC-04.8) bằng ghi chú cập nhật.

**TC phía API chưa cover trọn (lý do):**
- TC-F01: dùng route lưới giả (trả 200 ngay) để gọi 400 lần, không chạy 400 lần xuống DB; logic đếm là của `withSlotsIpLimit`, không phụ thuộc route.
- TC-F07: kiểm hằng số nới ở `NODE_ENV=test` (≥ 2000 / ≥ 100), không gọi thật 2000 lần.
- TC-F08: dùng limiter cửa sổ 400 ms (cùng `createRateLimiter`), không dựng đồng hồ giả.
- TC-E10: "IP khác được" kiểm bằng `publicHub.canAdmit` và test đơn vị `clientKey` (TC-D04), vì khoá nội bộ `INTERNAL_API_KEY` của môi trường test không biết trước.
- TC-B09: kiểm check-in và đổi hồ sơ không phát; "đổi ghi chú đơn", "tạo / đổi công việc" chỉ được bảo đảm bởi `slots.coverage` (các hàm này không ghi vào 6 bảng) chứ chưa có test int riêng.
- TC-B21: chạy thêm test chuỗi song song có người nghe; hai test song song gốc của `booking` / `recurring` pass không sửa nhưng không chạy lại trong điều kiện có người nghe.
- TC-E15: kiểm trả chỗ kênh và IP, không kiểm trực tiếp việc xoá timer (đã có ở TC-D11, đơn vị).
- TC-G06: chỉ kiểm không có dòng log `[slots]` / `warn` chứa IP hay slug; log truy cập pino-http (có URL) là hành vi cũ, giữ nguyên.
- TC-F09, H05..H07, H11: là hồi quy, đã pass trong lượt `npm test` đầy đủ.
- Không thuộc API (để FE / QA): G07, H08..H10, mục I, J, K, L, M, N.

## Frontend – ghi chú bàn giao

Cập nhật 2026-12-04 (Frontend). Không đổi `api/`, không thư viện mới, không đổi luồng chống đặt trùng.

**Lệch so với design:**
1. **FE-1:** `sse-client.ts` là lõi MỚI, độc lập; `event-stream.ts` (chat) **không viết lại** (theo câu "chênh hành vi khó giữ thì không động chat"): chat có Last-Event-ID, dò /unread, `expired`, resync, chưa có `pagehide`. Hậu quả: hai máy trạng thái EventSource song song (trùng khoảng 150 dòng); hợp nhất để sau nếu muốn.
2. **429 của API lưới khi luồng mở (BR-05, thay 4.2 / TC-I16):** giữ lưới cũ, luồng mở, mọi lần làm mới sau (sự kiện, `ready`, nhịp 60 giây) không sớm hơn 60 giây (`RATE_LIMIT_BLOCK_MS`, `gate.block`). Thông báo mất giờ theo mẫu BR-07 (thay câu cũ ở TC-K26).
3. Jitter 0–1 giây là hằng số `REFRESH_JITTER_MS` (`refetch-gate.ts`); nối lại 2 giây + 0–3 giây là `RECONNECT_JITTER_MS`.
4. **Nhịp 60 giây (`poll`)** dùng `setInterval` + kiểm tab hiện (qua cùng `gate.now()` để tôn trọng chặn 429), không dùng `refetchInterval` của TanStack như design 4.2 (tránh vòng phụ thuộc hook ↔ query). Hành vi tương đương.
5. `useSlotsRealtime` nhận `loaded` (hook tự "chốt" lần đầu) thay vì `enabled`, vì đổi ngày làm lưới tải lại, nếu dùng thẳng sẽ đóng rồi mở luồng khác (vi phạm BR-06); `enabled` là công tắc cứng (màn thành công).
6. Gợi ý của 409 vẫn ẩn khi lưới đang tải lại (tránh gợi ý từ lưới cũ ngay sau 409); chỉ gợi ý của "giờ mất" bỏ điều kiện đó (K28).
7. Vùng `role="alert"` luôn có trong DOM làm vài test cũ đếm `getAllByRole("alert")` phải đổi sang đếm vùng có chữ (`booking-page.test.tsx`, 3 chỗ). Không động test chat.
8. TC-L07 (giảm chuyển động) kiểm ở `useChangedCells` (trả rỗng) + CSS (L08), không ở component, vì jsdom không áp CSS.
9. Giữ focus khi ô đổi (4.4) dựa vào việc Chrome bắn `blur` đúng lúc gỡ phần tử (đo thật bằng Chromium: `isConnected` còn true lúc blur) nên dùng vi nhiệm vụ kiểm `isConnected`. Đã test trong jsdom; **chưa thử trong trình duyệt thật trên trang** (E2E chưa chạy) và chưa thử NVDA / VoiceOver (TC-N01).

**Không chạy được ở máy này:** E2E (`e2e/realtime-slots.spec.ts` đã viết, 3 test: M01/M02/M15/M16, M10/M11, M07/L09) vì không có `E2E_DATABASE_URL` an toàn; CI sẽ chạy. Chưa viết: M03..M06, M08, M09, M12..M14, M17, K25 (E2E).

**Lighthouse / chunk:** xem `docs/lighthouse.md`, mục realtime-slots (venue 86 < 90, đo với API giả; chunk +3,1 KB, vượt ngân sách 3 KB khoảng 0,1 KB).

**Nợ kỹ thuật (review Nên sửa 3, chốt 2026-12-04):** KHÔNG gộp `sse-client.ts` với `event-stream.ts` (chat) trong bước này. Hai máy trạng thái EventSource song song. Gộp ở một PR `refactor(web)` riêng; `event-stream.test.ts` giữ nguyên làm lưới an toàn. design.md 4.1 / FE-1 đã sửa cho khớp.

**Sửa theo review (web):** giữ focus gom lên cấp lưới / bảng (`use-cell-focus.ts`), ô `SlotCell` / `TableCell` là component thuần `memo`; chỉ dựng bảng desktop HOẶC lưới mobile theo `matchMedia` (`use-media-query.ts`; phần này chỉ vẽ sau khi có dữ liệu từ API nên không có trong HTML server, skeleton giữ đủ hai dạng nên không CLS); `refetch-gate` nạp cùng chunk lười của luồng; tách `useBookingRealtime` và `useLostSelection` (một lần setState trong render từ hàm thuần `advanceTracker`); `now()` huỷ lần hẹn và lần bị dời vì 429 không tính vào cửa sổ; `EventSource.CLOSED`; `quotePrefixKey`; `hhmmToMinutes` ở `lib/format.ts`; QA BUG-3 (TC-K26 kiểm thật invalidate báo giá).
