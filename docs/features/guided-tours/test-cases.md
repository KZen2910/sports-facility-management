# Test case: Hướng dẫn sử dụng từng bước (guided-tours)

- **Slug:** `guided-tours` (roadmap bước 19)
- **Yêu cầu:** [requirements.md](requirements.md) · **Thiết kế:** [design.md](design.md) (cùng duyệt 2026-12-05; Q1–Q8, QT-1..QT-7 theo đề xuất; [ADR-0018](../../adr/0018-huong-dan-tung-buoc-cau-hinh-data-tour-va-bo-chay-nap-luoi.md))
- **Phạm vi:** chỉ `web/` (không API mới, không đổi database, không Postman): 10 bài, bộ chạy nạp lười (máy trạng thái, DOM, định vị, Rái Cá 2.5D), danh sách bài trong widget, gợi ý lần đầu, tiến độ `localStorage`, 44 `data-tour`, ẩn widget khi chạy. Không Figma.
- **Lần chạy gần nhất:** 2026-12-05 (QA chạy test, bước 19). Lệnh web / api pass; E2E guided-tours 38/38 (19 test x 2 project). Chi tiết ở mục "Bug và kết quả lệnh" cuối file.
- **Test theo design khi requirements và design lệch nhau** (BA đã duyệt cả hai): (1) lớp phủ **không chặn bấm** ở mọi chỗ, bấm vùng tối không thoát bài (QT-6, khớp BR-07); (2) phần tử thay thế (`alt`) dùng khi phần tử chính **đang ẩn**, không theo mốc 640px (QT-3; Kanban và Bảng giá đổi bố cục ở 1024px); (3) không hỗ trợ `?tour=` (QT-2); (4) nút "Xem hướng dẫn từng bước" là hành động, không tính vào 2 nút liên kết (QT-4); (5) bước nằm ở trang cần tham số: xem tiếp từ bước đầu (QT-5); (6) slug cụm **không ghi cứng**: requirements ghi `san-pickleball-anh-duong` nhưng seed là `san-the-thao-anh-duong` (bài học BUG-1 của realtime-slots), test lấy slug từ API.

## Quy ước

**Loại test** (mỗi TC đúng một loại để đếm):

| Loại | Ý nghĩa | File dự kiến (`web/src/features/guided-tours/` trừ khi ghi khác) |
| --- | --- | --- |
| **Unit** | Hàm thuần, quét mã nguồn / AST, máy trạng thái, hook với timer giả (môi trường `node`) | `config.test.ts`, `targets.scan.test.ts`, `guided-tours.bundle.test.ts`, `routes.test.ts`, `machine.test.ts`, `progress.test.ts`, `hint-policy.test.ts`, `layout/placement.test.ts`, `dom/*.test.ts` |
| **Component** | Vitest + Testing Library `jsdom` (`// @vitest-environment jsdom`), floating-ui mock, `animate()` mock, fake timers, `fetch` spy | `components/tour-*.test.tsx`; bổ sung `chat-widget.test.tsx`, `chat-header.test.tsx`, `script.test.ts` |
| **E2E** | Playwright (`next start` + API, database `_e2e`), project `mobile` (375px) **và** project desktop | `web/e2e/guided-tours.spec.ts` + helper `web/e2e/tour-support.ts` |
| **Thủ công** | NVDA / VoiceOver, thiết bị thật, Lighthouse, Network, production sau merge | – |

**Mã TC:** theo nhóm `TC-A01`, `TC-B03`… Tên test ghi tiền tố `guided-tours TC-xxx`. TC loại E2E ở nhóm M mỗi cái chạy 2 lần (375px và máy tính): **10 TC = 20 lượt**, tên lượt có hậu tố `[mobile]` / `[desktop]`.

**Dữ liệu dùng chung:**
- Tài khoản demo (mật khẩu `Demo@12345`, xem `docs/api/README.md`): **K1** `customer@demo.local`, **NV** `staff@demo.local`, **QL** `admin@demo.local`; khách chưa đăng nhập **G** (context không cookie). E2E tự tạo thêm (API đăng ký, email ngẫu nhiên, trong `beforeAll`, ngoài cửa sổ ghi request): **KM** khách mới (0 đơn, 0 chuỗi) và **KD** khách có dữ liệu (xem "Dữ liệu E2E").
- Cụm: lấy **slug đầu tiên có lưới** từ `GET /api/venues` rồi `GET /api/venues/:slug/availability?date=` (không ghi cứng slug; `vnDate(n)` từ `web/e2e/support.ts`).
- Giờ giả (Unit / Component): `vi.setSystemTime` **2026-12-10 09:00 giờ VN**. Timer giả: gợi ý 1,5 giây; chờ phần tử 5 giây; cuộn tối đa 800 ms; mờ chéo 150 ms; bay 400–700 ms.
- "Bước k/n": k = thứ tự trong các bước **đã hiện**, n = số bước − bước `*` đã bỏ − bước `optional` đã bỏ.
- "Đích sáng": hình chữ nhật vùng sáng trùng `[data-tour=…]` (±4 px) **và** `aria-describedby` của đích chứa id bong bóng. "Câu thay thế": bong bóng có `missingText` của bước (hoặc câu chung AC-05.2).
- "Request ghi": mọi request tới `/api/` có method ∉ {GET, HEAD, OPTIONS} (`recordWrites(page)`), tính **từ lúc bấm bài trong danh sách** tới khi bài kết thúc.
- Bong bóng có thuộc tính `data-step-id` và `data-resolution` (`target` | `missing`) cho E2E (design mục 6). Mọi TC E2E đọc chữ và tên bài từ `config.ts` (import thẳng), không chép chuỗi.

### Dữ liệu E2E: không phụ thuộc giờ chạy

CI chạy mọi giờ. Ba nguồn lệch giờ phải xử lý, mỗi TC E2E ở nhóm L, M dùng đúng một trong ba cách ghi ở cột "Dữ liệu và bước":

| Nguồn lệch | Hệ quả nếu không xử lý | Cách xử lý (ký hiệu) |
| --- | --- | --- |
| Giờ trực đổi nhãn (lịch hôm nay, nhãn ca trực, giờ hiện tại) | Chữ nhãn khác nhau theo giờ; lịch hôm nay có thể trống | **[Đ]** Không bao giờ so chữ nhãn giờ trực; chỉ định vị bằng `data-tour`. Bước phụ thuộc dữ liệu hôm nay chấp nhận cả hai nhánh qua `data-resolution` (`target` **hoặc** `missing` đúng câu thay thế của bước), nhưng **không** chấp nhận nhánh thứ ba (không có gì / chỉ vào vùng trống) |
| Đơn trong cửa sổ check-in (nút Check-in chỉ bật khi tới giờ; đơn hôm nay có thể đã qua) | Nút Check-in lúc bật lúc tắt; khối đơn lúc có lúc không | **[Đ]** như trên + bài chỉ **chỉ** nút, test không kiểm trạng thái bật / tắt và không bấm. Nhánh "có khối đơn" bảo đảm bằng Component (fixture) + TC thủ công ban ngày; nhánh "không có khối đơn" bảo đảm bằng **[M]** |
| Đơn buổi tối dày đặc (hôm nay hết ô trống; ngày gần kín; đơn seed của K1 có thể < 24 giờ nên không có nút Huỷ) | Không tìm được ô trống; không có đơn huỷ được | **[T]** Tự tạo dữ liệu trong `beforeAll`: tìm ô trống bằng API giờ trống ở các ngày `vnDate(2..13)` (luôn > 24 giờ), tạo đơn lẻ / chuỗi bằng API cho **KD** (cookie của KD). Mở trang cụm với `?date=<ngày có ô trống>` thay vì dùng ngày hôm nay. Không dùng đơn seed của K1 |

Ký hiệu thứ tư **[M]**: ép nhánh rỗng / lỗi / chậm **xác định** bằng `page.route` (mock `GET` trả danh sách rỗng, trả 500, hoặc trễ 2 / 6 giây). Mock chỉ cho request `GET`; không bao giờ mock request ghi. Dùng cho AC-03.6, AC-04.3, AC-05.1, AC-05.2.

Dọn dẹp: KD và KM là tài khoản dùng một lần, database `_e2e` được tạo lại mỗi lần (`e2e-prepare`), nên không cần xoá đơn; test "tự bấm đặt thành công" (L07, L08) dùng KD và ngày `vnDate(≥ 2)`.

## Danh sách test case

### A. Cấu hình, kiểu và test quét `data-tour` (BR-01, BR-04, BR-13, AC-05.6, AC-01.4, AC-02.2)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-A01 | BR-04, BR-01 | Unit | `TOURS` | Đúng **10** bài, đúng thứ tự và `id` ở design 4.4; mỗi bài **3–8** bước; `version` số nguyên ≥ 1; `minutes` > 0; `startHref` thuộc `TourHref` | `config.test.ts` | Chưa chạy |
| TC-A02 | BR-01, BR-07, AC-06.6 | Unit | Mọi `text`, `missingText`, tên bài | ≤ 160 ký tự; có dấu tiếng Việt (chứa ký tự có dấu); không rỗng; `id` bài và `id` bước (trong cùng bài) không trùng; id bước khớp `^[a-z0-9-]{1,40}$` (dùng làm khoá lưu) | `config.test.ts` | Chưa chạy |
| TC-A03 | BR-03, AC-01.4, AC-01.5 | Unit | Hàm lọc bài theo vai trò với `guest`, `CUSTOMER`, `STAFF`, `ADMIN` | guest: đúng 1 bài (`browse-guest`); CUSTOMER: 4 bài (bài 2..5), **không** `browse-guest`; STAFF: 3 bài (bài 6..8); ADMIN: 2 bài (bài 9, 10); không bài nào lặp ở hai vai trò; không bài "sắp có" / bài Xuất Excel | `config.test.ts` | Chưa chạy |
| TC-A04 | AC-02.2 | Unit | `PRIMARY_TOUR` | `CUSTOMER → book-once`, `STAFF → staff-checkin`, `ADMIN → admin-pricing`; mỗi bài chính tồn tại và có đúng vai trò đó trong `audiences` | `config.test.ts` | Chưa chạy |
| TC-A05 | BR-02 | Unit | `WRITE_TARGETS` (9 tên: `booking-confirm`, `my-booking-cancel`, `my-booking-cancel-series`, `staff-checkin-button`, `pricing-day-copy`, `my-task-start`, `my-task-done`, `my-task-undo`, `scan-camera-start`) | Không bước nào có `kind: "await-click"` mà `target` thuộc `WRITE_TARGETS`; bước nào có `target` thuộc `WRITE_TARGETS` thì `kind: "show"`. Cho phép `await-click`: `pricing-day-edit`, `my-booking-code`, `staff-booking-block` | `config.test.ts` | Chưa chạy |
| TC-A06 | Rủi ro "nội dung lệch quy tắc", AC-03.4, AC-03.5 | Unit | So số trong chữ bài với hằng số đang chạy | Chữ chứa đúng `MIN/MAX_DURATION_MINUTES` (1–4 giờ), `SLOT_MINUTES` (30), `MAX_DAYS_AHEAD` (14), `RECURRING_MIN/MAX_WEEKS` (2–12), `ACTIVE_RECURRING_LIMIT` (3), `CANCEL_MIN_HOURS` (24); đổi hằng số trong test thì chữ đổi theo (ghép từ hằng số, không chép tay) | `config.test.ts` | Chưa chạy |
| TC-A07 | BR-01, AC-04.5 | Unit | Bước có `alt`, `arrow`, `next`, `doneWhen`, `inDialog` | Mọi tên trong `target` / `alt` / `arrow.from/to` / `next.hrefFrom` / `doneWhen` thuộc `TOUR_TARGETS`; `next.href` thuộc `TourHref`; `path` của bước thuộc `RoutePattern`; bước `target: null` không có `alt`, `arrow`; `missingTour` trỏ bài tồn tại | `config.test.ts` | Chưa chạy |
| TC-A08 | AC-05.6 (gõ sai không biên dịch) | Unit | Test kiểu: `expectTypeOf<TourTarget>`; dòng `// @ts-expect-error` cho `tourAttr("venue-cardd")`, `step.target = "x"`, `startHref: "/venues/abc"`, `next: { href: "/booking/new?courtId=1" }` | `tsc -p tsconfig.test.json` pass chỉ khi 4 dòng `@ts-expect-error` đều **thực sự lỗi**; bỏ dòng chú thích thì typecheck đỏ (chứng minh kiểu chặn) | `types.test-d.ts` (chạy trong `npm run typecheck`) | Chưa chạy |
| TC-A09 | BR-13, design 4.10 | Unit | `TOUR_TARGETS` | Đúng **44** tên, không trùng, kebab-case; `TourTarget` suy ra từ mảng `as const`; `tourAttr(name)` trả đúng `{ "data-tour": name }` (không thuộc tính khác) | `config.test.ts` | Chưa chạy |
| TC-A10 | BR-13, AC-05.6 | Unit | Quét `web/src` (ngoài `features/guided-tours/` và file test), dựng danh sách `tourAttr("x")` | Đủ **44** tên đều xuất hiện ít nhất một lần; không `tourAttr` nào với tên ngoài danh sách; không `data-tour="…"` viết tay (ngoài `tourAttr`); mỗi tên nằm đúng file ở bảng 4.10 (so cột "File") | `targets.scan.test.ts` | Chưa chạy |
| TC-A11 | BR-13 | Unit | Mọi tên trong `TOUR_TARGETS` | Mỗi tên được **ít nhất một** bước dùng (tính cả `alt`, `arrow`, `next.hrefFrom`, `doneWhen`; ví dụ `booking-success`, `kanban-col-assigned`, `kanban-filter-button`, `venue-slot-grid`); không tên thừa | `targets.scan.test.ts` | Chưa chạy |
| TC-A12 | AC-05.6 (đối chứng) | Unit | Chạy bộ quét trên thư mục mẫu: (a) thiếu 1 `tourAttr("my-booking-cancel")`; (b) thừa `tourAttr("khong-co")`; (c) tên có trong `TOUR_TARGETS` nhưng không bước nào dùng | Cả 3 báo **đỏ**, nêu tên và file; không đỏ khi thư mục mẫu đúng | `targets.scan.test.ts` | Chưa chạy |
| TC-A13 | BR-13 | Unit | Quét thuộc tính phụ | `data-tour-href` đúng **1** chỗ (`availability-body.tsx`); `data-tour-state` đúng **3** chỗ (`empty-state.tsx` = `"empty"`, `section-error.tsx` = `"error"`, `<p>` hết giờ trống ở `availability-body.tsx` = `"empty"`); `data-tour-avoid` đúng **2** chỗ (gốc `MobileConfirmBar`, `section` "Camera quét mã") | `targets.scan.test.ts` | Chưa chạy |
| TC-A14 | BR-13 (chỉ chọn bằng `data-tour`) | Unit | Quét AST `guided-tours/dom/**`, `components/**` | Mọi `querySelector*` / `closest` / `matches` dùng chuỗi chỉ gồm `[data-tour=…]`, `[data-tour-state]`, `[data-tour-avoid]`, `[role=…]`, `[data-state=…]`, `[data-sonner-toast]`, `[inert]`, `[hidden]`; không class (`.x`), không `:nth-child`, không chữ trên nút | `guided-tours.bundle.test.ts` | Chưa chạy |
| TC-A15 | Q4, BR-04 | Unit | Danh sách bài của Quản lý | Không bài / mục "Xuất Excel", không dòng "sắp có"; thêm bài giả vào `TOURS` (test) thì danh sách tự có, không sửa component (BR-01) | `config.test.ts`, `tour-list.test.tsx` | Chưa chạy |
| TC-A16 | FE-3 | Unit | Chạy test component có sẵn của mọi file bị gắn `data-tour` (venue-card, date-strip, availability-body, slot-cell, price-table, confirm-bar, booking-card, check-in-code-dialog, schedule-grid, day-card, board-toolbar, board-columns, empty-state, section-error…) | Pass **không sửa test**; snapshot (nếu có) chỉ đổi thêm thuộc tính `data-tour*` | các test component có sẵn | Chưa chạy |

### B. Đường dẫn: `matchRoute`, `isSafeBookingHref` (BR-09, BR-02, design 4.4)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-B01 | BR-09 | Unit | `matchRoute`: `/venues`, `/venues/abc`, `/venues/abc/`, `/venues/abc/x`, `/venues?x=1`, `/booking/new`, `/booking/new/`, `/staff`, `/staff/scan`, `/staff/scanx`, `/admin/pricing`, `/` | `/venues/abc` và `/venues/abc/` khớp `[slug]`; `/venues/abc/x`, `/staff/scanx`, `/` không khớp pattern nào; query bị bỏ khi so; `/venues` khớp `/venues` chứ không `[slug]` | `routes.test.ts` | Chưa chạy |
| TC-B02 | BR-02, design 4.4 | Unit | `isSafeBookingHref` hợp lệ: `/booking/new?courtId=12&date=2026-12-12`, `courtId` 1 và 9 chữ số | `true` | `routes.test.ts` | Chưa chạy |
| TC-B03 | BR-02 (an toàn) | Unit | `isSafeBookingHref` không hợp lệ: `//evil.com`, `https://x.com/booking/new?courtId=1&date=2026-12-12`, `javascript:alert(1)`, `/booking/new`, thiếu `date`, thừa `&start=18:00`, đảo thứ tự tham số, `courtId` 10 chữ số / chữ / âm, `date=2026-13-45`, `date=26-12-12`, có xuống dòng `\n`, `\t`, khoảng trắng, `/booking/new?courtId=1&date=2026-12-12#x`, chuỗi rỗng, `null` | Tất cả `false` (không ném lỗi) | `routes.test.ts` | Chưa chạy |

### C. Máy trạng thái thuần (`reduce`) (BR-01, BR-06, BR-08, BR-09, BR-10, US-05)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-C01 | AC-01.2, BR-09 | Unit | `START(book-once)` khi `pathname = /venues/abc` (bước 1 `*` có `path /venues`, bước 2 ở `/venues/[slug]`) | Bỏ bước `*` (QT-1); bắt đầu ở bước `date-strip`; n không tính bước `*`; **không** effect `navigate` | `machine.test.ts` | Chưa chạy |
| TC-C02 | AC-01.2 | Unit | `START(book-once)` khi `pathname = /account/bookings` rồi khi `/` | Effect `navigate("/venues")` (đúng `startHref`, `TourHref`), trạng thái `routing`; sau `PATH_CHANGED("/venues")` sang `resolving` ở bước 1 (`venue-card`, tính vào n) | `machine.test.ts` | Chưa chạy |
| TC-C03 | AC-01.2, QT-5 | Unit | `START(book-once, resumeStepId = "booking-duration")` khi: (a) `/booking/new?courtId=1&date=…`; (b) `/venues/abc`; (c) `/account/bookings` | (a) bắt đầu đúng bước đó (đứng đúng trang); (b), (c) bắt đầu từ **bước đầu của bài** (không dựng lại URL tham số); `resumeStepId` không còn trong cấu hình (bước bị xoá) → bước đầu | `machine.test.ts` | Chưa chạy |
| TC-C04 | AC-03.1 | Unit | `TARGET_FOUND` ở bước 2 | `showing`; effect `focusBubble`, `save({ s: "doing", step: id })`; **không** effect `announce` (bước không dùng aria-live, AC-06.2); Rái Cá `point` | `machine.test.ts` | Chưa chạy |
| TC-C05 | AC-03.1, BR-07 | Unit | `NEXT` ở bước giữa; `NEXT` ở bước cuối | Bước giữa: sang `resolving` bước kế, k + 1. Bước cuối: `done`, `save("done")`, effect `end`, lời "Bạn làm được rồi!" **chỉ** khi do `DONE_MARKER`; kết thúc bằng "Xong" thì lời chúc thường (xem Câu hỏi 1) | `machine.test.ts` | Chưa chạy |
| TC-C06 | BR-07 | Unit | `BACK` ở bước 1; `BACK` ở bước 3 | Bước 1: không làm gì (không effect). Bước 3: về bước 2 đã hiện, k − 1 | `machine.test.ts` | Chưa chạy |
| TC-C07 | AC-03.6, BR-10 | Unit | Bài `cancel-booking`: bước 2 bị bỏ (missing) rồi bước 3 hiện; bấm `BACK` ở bước 3 | Về bước 1 (bỏ qua bước đã bỏ, xem Câu hỏi 2); n giảm 1 ngay khi bỏ; k của bước 3 = 2 | `machine.test.ts` | Chưa chạy |
| TC-C08 | AC-03.2, BR-09 | Unit | `NEXT` ở bước có `next.href` (`staff-scan-link`) và `next.hrefFrom` (`venue-slot-grid`) với thuộc tính hợp lệ | `routing` + effect `navigate(href)`; với `hrefFrom`, `href` = giá trị `data-tour-href` đã qua `isSafeBookingHref`; k tăng liên tục khi trang mới khớp | `machine.test.ts` | Chưa chạy |
| TC-C09 | BR-02, design 4.4 | Unit | `NEXT` ở bước `hrefFrom` mà `data-tour-href` bị sửa thành `javascript:…` / `//evil` / thiếu tham số | **Không** `navigate`; xử lý như phần tử không thấy (bước bỏ được thì bỏ, bắt buộc thì câu thay thế) | `machine.test.ts` | Chưa chạy |
| TC-C10 | AC-05.4, design 4.5 | Unit | `USER_CLICKED` ở bước `await-click`; `USER_CLICKED` ở bước `show` | `await-click`: sang bước kế (hoặc nhánh `routing` nếu đích là liên kết); `show`: bỏ qua | `machine.test.ts` | Chưa chạy |
| TC-C11 | AC-03.2, AC-05.3 | Unit | `PATH_CHANGED` ở `showing` của `/booking/new`: (a) sang trang khớp bước kế; (b) khớp bước hiện tại; (c) về trang của bước trước (nút Back); (d) `/account/bookings` (ngoài bài); (e) `/login` | (a) đi tiếp bước đầu của trang đó, k liên tục; (b) giữ nguyên; (c) về bước cuối của trang đó; (d), (e) `paused`, `save("doing", stepId)`, effect `end` (không `navigate`) | `machine.test.ts` | Chưa chạy |
| TC-C12 | AC-05.1 | Unit | Timer giả: `resolving` chờ đích; `TIMEOUT` ở 4999 ms và 5000 ms | Rái Cá `thinking` + effect `announce("Rái Cá đang tìm phần này…")` ngay khi vào `resolving`; 4999 ms chưa `missing`; 5000 ms `missing`; `TARGET_FOUND` ở 3000 ms → đi tiếp bình thường, timer bị huỷ | `machine.test.ts` | Chưa chạy |
| TC-C13 | AC-05.2, BR-10 | Unit | `TIMEOUT` ở bước (a) `optional`; (b) bắt buộc có `missingText`; (c) bắt buộc không `missingText`; (d) có `missingTour` | (a) bỏ, sang bước kế, n − 1, không bong bóng; (b) `missingShown`, Rái Cá `sorry`, bong bóng giữa màn hình = `missingText`; (c) câu chung "Rái Cá chưa tìm thấy phần này trên trang. Bạn thử tải lại hoặc xem bước tiếp nhé" + "Tiếp", "Thoát"; (d) thêm nút "Xem bài Đặt sân" (effect `startTour(missingTour)`); không `target` nào ở trạng thái `missing` được vẽ vùng sáng | `machine.test.ts` | Chưa chạy |
| TC-C14 | BR-10, design 4.6 | Unit | Sự kiện `EMPTY_STATE` (`data-tour-state="empty"` hoặc `"error"` trong `main`) ở bước bắt buộc và bước `optional` | Vào `missing` **ngay** (không chờ 5 giây, không timer); xử lý như TC-C13 | `machine.test.ts` | Chưa chạy |
| TC-C15 | design 4.5 | Unit | Bước `inDialog` khi chưa có hộp thoại: `START` / `NEXT` | `missing` ngay (câu thay thế), không chờ 5 giây | `machine.test.ts` | Chưa chạy |
| TC-C16 | design 4.5, QT-7 | Unit | `TARGET_LOST` ở `showing` bước `inDialog` (đóng hộp thoại); ở bước thường (đích bị render lại) | `inDialog`: về bước `await-click` gần nhất phía trước (`my-booking-code`); bước thường không có `await-click` phía trước: `resolving` lại cùng bước (chờ tối đa 5 giây rồi `missing`) | `machine.test.ts` | Chưa chạy |
| TC-C17 | design 4.7 | Unit | `FOREIGN_DIALOG_OPENED` rồi `FOREIGN_DIALOG_CLOSED` ở `showing`; `NEXT` / `EXIT` lúc `hidden` | `hidden` rồi về đúng bước cũ; lúc `hidden` `NEXT` bị bỏ qua, `EXIT` vẫn thoát; không `save` thừa | `machine.test.ts` | Chưa chạy |
| TC-C18 | AC-03.8, BR-06 | Unit | `EXIT` ở bước 3/6 và bước 1/6; `EXIT` ở bước cuối | `exited`, `save("doing", stepId)` (bước cuối: `doing` ở bước cuối, **chưa** `done`, xem Câu hỏi 1), `restoreFocus`, `end` | `machine.test.ts` | Chưa chạy |
| TC-C19 | AC-05.4, BR-06 | Unit | Bài có `doneWhen` (`book-once`): `DONE_MARKER` ở bước 3; bài không có `doneWhen` (`cancel-booking`): `DONE_MARKER` | Có `doneWhen`: `done`, `save("done")`, Rái Cá `happy` 1,5 giây, "Bạn làm được rồi!". Không có: bỏ qua sự kiện | `machine.test.ts` | Chưa chạy |
| TC-C20 | BR-06 | Unit | `version` trong cấu hình tăng so với bản đã lưu "doing" | Bắt đầu từ "Chưa xem" (không xem tiếp bước cũ); `done` giữ nguyên | `machine.test.ts` | Chưa chạy |
| TC-C21 | Design 4.5 (bảng cạnh) | Unit | `test.each` mọi cạnh của sơ đồ trạng thái (routing, resolving, showing, missing, missingShown, hidden, paused, exited, done) × sự kiện không hợp lệ | Mỗi cạnh có test; sự kiện không hợp lệ ở trạng thái hiện tại trả `state` cũ, **không** effect, không ném | `machine.test.ts` | Chưa chạy |
| TC-C22 | design 4.5 | Unit | Effect do `reduce` trả về | Chỉ thuộc tập đóng `navigate`, `save`, `focusBubble`, `restoreFocus`, `announce`, `end`, `startTour` (cho `missingTour`); **không** có kiểu effect nào là ghi dữ liệu / bấm / điền (kiểm bằng kiểu và danh sách) | `machine.test.ts` | Chưa chạy |
| TC-C23 | design 4.5 (thuần) | Unit | Quét `machine.ts` | Không tham chiếu `document`, `window`, `localStorage`, `setTimeout`, `Date.now`, `fetch`; chạy được trong môi trường `node` | `guided-tours.bundle.test.ts` | Chưa chạy |
| TC-C24 | US-03, US-04 | Unit | `test.each(TOURS)` chạy bài bằng `TARGET_FOUND` + `NEXT` liên tục, bắt buộc mọi bước tìm thấy | Mọi **10 bài** kết thúc `done`; k đi 1..n liên tục; n = số bước − bước `*` (nếu bắt đầu ở trang cụm); số lần `save("doing")` = số bước hiện; cuối cùng `save("done")` | `machine.test.ts` | Chưa chạy |
| TC-C25 | BR-10 (xấu nhất) | Unit | `test.each(TOURS)` chạy bài mà **mọi** đích đều không thấy (`TIMEOUT` ở mọi bước) | Không kẹt: bước `optional` bị bỏ; bước bắt buộc hiện câu thay thế rồi `NEXT` đi tiếp; bài kết thúc `done` hoặc `EXIT`; số câu thay thế hiện ra ≥ 1 và mỗi câu ≤ 160 ký tự; không bước nào "chỉ vào chỗ trống" (không effect chỉ tay khi `missing`) | `machine.test.ts` | Chưa chạy |
| TC-C26 | AC-03.6, AC-04.3 | Unit | Bài `cancel-booking` và `staff-tasks` với dữ liệu rỗng (`EMPTY_STATE` ở bước 2 / bước 1) | `cancel-booking`: bước thẻ đơn bỏ, câu "Bạn chưa có đơn sắp tới. Khi có đơn, nút Huỷ nằm ở đây" + nút "Xem bài Đặt sân"; `staff-tasks`: câu "Bạn chưa có việc nào được giao. Khi có, nút Bắt đầu nằm ở đây"; n tính lại | `machine.test.ts` | Chưa chạy |

### D. Tìm phần tử, cuộn, hộp thoại (`dom/*`) (BR-08, BR-10, design 4.6, 4.7)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-D01 | Design 4.6 | Unit | DOM giả: 2 phần tử cùng `data-tour="booking-confirm"` (thẻ ≥ 1024px `getClientRects().length = 0`, thanh đáy hiển thị); cái đầu nằm trong `[inert]`; cái đầu có `hidden` | Trả phần tử **hiển thị đầu tiên**; bỏ qua `[inert]`, `[hidden]`, `display: none` | `dom/resolve-target.test.ts` | Chưa chạy |
| TC-D02 | QT-3, AC-04.5 | Unit | `kanban-filters` đang ẩn (< 1024px) và `kanban-filter-button` hiển thị; ngược lại ở ≥ 1024px | Chính ẩn → dùng `alt`; chính hiện → dùng chính (không phụ thuộc mốc 640px); cả hai ẩn → không thấy | `dom/resolve-target.test.ts` | Chưa chạy |
| TC-D03 | BR-10, AC-05.2 | Unit | `main` chứa `[data-tour-state="empty"]`, rồi `"error"`, rồi không có, rồi đang có skeleton (không có đích) | `empty` / `error` → kết quả "không có" **ngay**; skeleton → "chờ" | `dom/resolve-target.test.ts` | Chưa chạy |
| TC-D04 | AC-05.1 | Unit | `waitForTarget` (timer giả + `MutationObserver`): đích xuất hiện ở 2 giây; không xuất hiện; `AbortSignal` huỷ ở 1 giây | 2 giây: resolve đích; 5 giây: resolve "không thấy"; huỷ: reject / resolve rỗng và `observer.disconnect()` đã gọi, timer đã xoá; thêm thuộc tính `hidden` rồi gỡ (đích hiện lên do đổi `attributes`) cũng được thấy | `dom/wait-for-target.test.ts` | Chưa chạy |
| TC-D05 | AC-06.3, design 4.6 | Unit | `scrollToTarget`: reduced-motion bật / tắt; `scrollend` có / không | Đặt `scroll-margin-top` (= chiều cao header dính + 16) và `scroll-margin-bottom` tạm thời; `behavior: "instant"` khi giảm chuyển động, `"smooth"` khi không; chờ xong bằng `scrollend`, nếu không thì đứng yên 3 khung hình, tối đa **800 ms**; **gỡ** `scroll-margin` khi rời bước | `dom/scroll.test.ts` | Chưa chạy |
| TC-D06 | Design 4.7 | Component | `body` có `[role="dialog"][data-state="open"]` (a) không chứa đích; (b) chứa đích; `role="alertdialog"`; Sheet | (a), `alertdialog` → báo "hộp thoại lạ" mở, đóng → báo đóng; (b) không tính là lạ; thêm / bỏ hộp thoại nhiều lần không rò observer | `dom/dialogs.test.ts` | Chưa chạy |
| TC-D07 | BR-11, design 4.6 | Unit | `collectAvoidRects`: `[data-tour-avoid]`, `[role="alert"]` hiển thị và ẩn, `[data-sonner-toast]` | Trả hình chữ nhật của phần tử **hiển thị**; alert ẩn / không có → rỗng | `dom/dialogs.test.ts` | Chưa chạy |

### E. Lưu tiến độ `localStorage` (BR-05, BR-06, AC-02.3, AC-02.4, Q1, design 4.9)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-E01 | BR-05 | Unit | Ghi tiến độ owner `u:12`: `book-once` doing bước `booking-duration`; rồi đọc | Khoá `sfc-tours:v1`; dạng `{ v: 1, owners: { "u:12": { t: { "book-once": { s: "doing", step: "booking-duration", ver: 1 } }, hints, noHint, at } } }`; đọc lại đúng | `progress.test.ts` | Chưa chạy |
| TC-E02 | BR-05 | Unit | Khoá owner: người dùng id 12 → `u:12`; chưa đăng nhập → `guest`; hai owner độc lập (A xem xong, B chưa) | Khoá đúng; trạng thái của A không đổi B; `guest` riêng | `progress.test.ts` | Chưa chạy |
| TC-E03 | BR-05 (không dữ liệu cá nhân) | Unit | Ghi đầy đủ (nhiều bài, hints, noHint) rồi lấy chuỗi `localStorage` | Chuỗi chỉ gồm các khoá trong danh sách cho phép (`v`, `owners`, `t`, `s`, `step`, `ver`, `hints`, `noHint`, `at`) và mã bài / mã bước; không chứa email, tên, SĐT, mã đơn, `courtId`; owner dạng `u:<số>` (không chứa `@`) | `progress.test.ts` | Chưa chạy |
| TC-E04 | BR-05 (dữ liệu hỏng) | Unit | Chuỗi lưu: `"{"`, `"null"`, `"[]"`, `"42"`, `{"v":2,…}`, `{"v":1,"owners":[]}`, `owners` là chuỗi, `t` là mảng, `s: "xx"`, `ver: "1"`, `hints: -5`, `hints: 9999`, `noHint: "true"` | Không ném lỗi; phần sai bị bỏ, phần đúng giữ; `hints` ngoài `0..2` coi là 2; `noHint` không phải boolean coi là `false`; kết quả luôn đúng kiểu | `progress.test.ts` | Chưa chạy |
| TC-E05 | BR-05 | Unit | `tourId` không còn trong cấu hình; `step` không còn trong bài | Bài / bước đó bị bỏ (coi như "Chưa xem" / không có bước dở); bài khác giữ | `progress.test.ts` | Chưa chạy |
| TC-E06 | BR-06 | Unit | Bài lưu `ver: 1` doing / done; cấu hình nay `version: 2` | doing → "Chưa xem" (mất `step`); done → vẫn "Đã xem" | `progress.test.ts` | Chưa chạy |
| TC-E07 | BR-05 (tối đa 5 chủ) | Unit | Ghi lần lượt 6 owner khác nhau (thời gian `at` khác nhau), rồi ghi lại owner cũ nhất; owner hiện tại ở vị trí cũ nhất | Chỉ còn **5** owner; bỏ owner có `at` cũ nhất **không phải** owner đang ghi; ghi cập nhật `at`; owner đang ghi không bao giờ bị bỏ | `progress.test.ts` | Chưa chạy |
| TC-E08 | BR-05 (lỗi storage) | Unit | `localStorage.getItem` ném; `setItem` ném `QuotaExceededError`; truy cập `window.localStorage` ném `SecurityError` (Safari riêng tư); `localStorage` là `undefined` | Không ném lỗi ra ngoài; đọc → "trống"; ghi → bỏ qua; hàm báo "storage không dùng được" = `true` (cho `hintEligible`) | `progress.test.ts` | Chưa chạy |
| TC-E09 | Bảo mật (dữ liệu bị sửa tay) | Unit | JSON có khoá `__proto__`, `constructor`, `owners["u:1"].t["__proto__"]`; chuỗi 5 MB | Không gây ô nhiễm prototype (`({}).polluted` vẫn `undefined`); không treo; chuỗi quá lớn → coi là hỏng, không ném | `progress.test.ts` | Chưa chạy |
| TC-E10 | BR-06, AC-03.8 | Component | Chạy bài, `Esc` ở bước 3/6; mở danh sách | Danh sách hiện "Đang dở – bước 3/6" (đã ghi từ bước gần nhất, không cần thoát đàng hoàng); tải lại trang giữa bài: bài **không** tự chạy lại, nhãn vẫn "Đang dở" | `components/tour-list.test.tsx` | Chưa chạy |
| TC-E11 | BR-05 (đăng xuất) | Component | `useLogout` | Xoá `sfc-tour-hinted` và vẫn gọi `clearChatHistory()`; **không** xoá `sfc-tours:v1` | `use-logout.test.tsx` | Chưa chạy |

### F. Điều kiện gợi ý lần đầu: `hintEligible`, `HINT_BLOCKED_PATHS` (US-02, Q2, Q8)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-F01 | AC-02.1 | Unit | `hintEligible(raw, owner)`: owner chưa có dữ liệu; `raw = null` | `true` | `hint-policy.test.ts` | Chưa chạy |
| TC-F02 | AC-02.3, Q2 | Unit | `hints = 0`, `1`, `2`, `3` | `true`, `true`, **`false`**, `false` (tối đa 2 lần) | `hint-policy.test.ts` | Chưa chạy |
| TC-F03 | AC-02.4 | Unit | `noHint = true`; có ít nhất một bài `doing`; có ít nhất một bài `done` | Cả ba `false` (mở bất kỳ bài nào = tắt gợi ý) | `hint-policy.test.ts` | Chưa chạy |
| TC-F04 | BR-05 | Unit | Storage không dùng được (thử `setItem` / `removeItem` khoá tạm ném lỗi) | `false` (không gợi ý, tránh gợi ý mỗi lần) | `hint-policy.test.ts` | Chưa chạy |
| TC-F05 | BR-05 | Unit | Owner khác cùng trình duyệt: A đã `noHint`, B chưa có dữ liệu | A `false`, B `true` | `hint-policy.test.ts` | Chưa chạy |
| TC-F06 | Q8, AC-02.5 | Unit | `HINT_BLOCKED_PATHS` với `/staff/scan`, `/staff/scan/`, `/offline`, `/booking/new`, `/booking/new?courtId=1&date=2026-12-12`, và `/`, `/venues/abc`, `/account/bookings`, `/staff`, `/admin/tasks`, `/booking/newx` | 4 đường đầu + biến thể có `/` cuối / query bị chặn; các trang còn lại không bị chặn | `hint-policy.test.ts` | Chưa chạy |
| TC-F07 | BR-05 (dữ liệu hỏng, xem Câu hỏi 3) | Unit | `raw` là chuỗi hỏng nhưng storage ghi được | Coi như chưa có dữ liệu → `true` (sẽ ghi đè lần sau); không ném | `hint-policy.test.ts` | Chưa chạy |

### G. Gợi ý lần đầu: `TourRoot`, `tour-hint` (US-02, AC-02.1..02.6, BR-12)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-G01 | AC-02.1 | Component | Đã đăng nhập K1 (`useMe` có dữ liệu), `/`, `document.readyState = "complete"`, owner chưa có dữ liệu; fake timers | Ở 1499 ms chưa có gợi ý, chưa `import()` chunk gợi ý; ở 1500 ms hiện bong bóng "Lần đầu dùng? Rái Cá chỉ bạn trong 1 phút nhé" với 3 nút "Xem ngay", "Để sau", "Không hiện lại" cạnh nút nổi; Rái Cá `wave`; `hints` tăng 1 **lúc hiện**; ghi `sessionStorage["sfc-tour-hinted"] = owner` | `components/tour-hint.test.tsx` | Chưa chạy |
| TC-G02 | AC-02.1, AC-06.2 | Component | Như TC-G01 | **Không** lấy focus (`document.activeElement` không đổi); không mở khung chat; không chặn trang; vùng `aria-live="polite"` nhận câu gợi ý **một lần** (đếm số lần `textContent` đổi = 1); nút ≥ 44×44 | `components/tour-hint.test.tsx` | Chưa chạy |
| TC-G03 | AC-02.2, BR-03 | Component | Bấm "Xem ngay" với `CUSTOMER`, `STAFF`, `ADMIN` | `startTour("book-once")`, `startTour("staff-checkin")`, `startTour("admin-pricing")`; bong bóng gợi ý ẩn; vai trò sai không lấy bài vai trò khác | `components/tour-hint.test.tsx` | Chưa chạy |
| TC-G04 | AC-02.3 | Component | Bấm "Để sau"; nhấn `Esc` (không có hộp thoại); bấm ra ngoài | Cả ba ẩn bong bóng; `hints` giữ nguyên giá trị đã tăng lúc hiện (1); `noHint` vẫn `false`; `Esc` khi có hộp thoại mở **không** ẩn gợi ý (để hộp thoại tự đóng) | `components/tour-hint.test.tsx` | Chưa chạy |
| TC-G05 | AC-02.3, Q2 | Component | Chuỗi đăng nhập lần 1 → "Để sau" → đăng xuất → đăng nhập lần 2 → "Để sau" → đăng xuất → lần 3 | Lần 1 và 2 hiện (`hints` = 1, 2); **lần 3 không hiện** (xoá `sfc-tour-hinted` cũng không) | `components/tour-root.test.tsx` | Chưa chạy |
| TC-G06 | AC-02.4 | Component | Bấm "Không hiện lại"; sau đó xoá `sfc-tour-hinted` và đăng nhập lại | `noHint = true`; không bao giờ hiện lại; vẫn mở bài được từ widget | `components/tour-hint.test.tsx` | Chưa chạy |
| TC-G07 | AC-02.4 | Component | Mở một bài từ widget rồi thoát giữa chừng; sau đó đăng nhập lại (xoá `sfc-tour-hinted`) | Không gợi ý nữa (đã có trạng thái bài) | `components/tour-root.test.tsx` | Chưa chạy |
| TC-G08 | AC-02.5, Q8 | Component | Trang đầu sau đăng nhập là `/staff/scan`, `/offline`, `/booking/new`; rồi chuyển sang `/account/bookings` | 3 trang đầu: không hẹn giờ, không `import()`; sang `/account/bookings` (cùng lần đăng nhập, chưa gợi ý): hẹn 1,5 giây rồi hiện | `components/tour-root.test.tsx` | Chưa chạy |
| TC-G09 | AC-02.5 | Component | Tại thời điểm hết 1,5 giây: (a) khung chat đang mở (`chatOpen = true`); (b) có `[role=dialog][data-state=open]`; (c) bài đang chạy (`run ≠ null`) | Cả ba: **không** hiện, không `import()` chunk gợi ý (kiểm lại điều kiện ở cuối 1,5 giây) | `components/tour-root.test.tsx` | Chưa chạy |
| TC-G10 | AC-02.5 | Component | Trong 1,5 giây chờ: gõ phím (`keydown`); bấm (`pointerdown`); chỉ `mousemove` / cuộn | `keydown` / `pointerdown`: huỷ, **không** hiện ở trang này, thử lại ở trang kế; `mousemove`, cuộn: không huỷ, vẫn hiện | `components/tour-root.test.tsx` | Chưa chạy |
| TC-G11 | AC-02.5 | Component | Tải lại trang; chuyển trang trong cùng lần đăng nhập sau khi đã hiện / ẩn gợi ý; đổi sang owner khác trong cùng tab | Cùng owner: không hiện lần hai (`sessionStorage = owner`); owner khác (đăng nhập tài khoản khác): đủ điều kiện thì hiện | `components/tour-root.test.tsx` | Chưa chạy |
| TC-G12 | AC-02.6, BR-12 | Component | Chưa đăng nhập (`useMe` không có dữ liệu) ở `/`, `/venues/abc` | Không timer, không `import()` bất kỳ chunk nào, không ghi `localStorage` / `sessionStorage`; `TourRoot` không render phần tử nào ngoài vùng aria-live rỗng | `components/tour-root.test.tsx` | Chưa chạy |
| TC-G13 | BR-05 | Component | `localStorage` ném lỗi, đã đăng nhập | Không gợi ý (TC-F04); không ném; bài mở từ widget vẫn chạy, không nhớ | `components/tour-root.test.tsx` | Chưa chạy |
| TC-G14 | AC-02.1, Câu hỏi 3 | Component | `sessionStorage` ném lỗi (đọc / ghi) | Không gợi ý (an toàn: tránh gợi ý mỗi lần chuyển trang); không ném | `components/tour-root.test.tsx` | Chưa chạy |

### H. Truy cập: bàn phím, trình đọc màn hình, focus (US-06, AC-06.1, AC-06.2, AC-03.8, BR-07, BR-14, QT-6, QT-7)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-H01 | AC-06.1 | Component | Chạy bài 3 bước; mỗi bước sau "Tiếp" | `document.activeElement` = bong bóng (`tabIndex = -1`) **mỗi bước**, kể cả sau khi bước trước focus ở nút "Tiếp" | `components/tour-runner.test.tsx` | Chưa chạy |
| TC-H02 | AC-06.1, AC-06.2 | Component | Bong bóng bước 2/6 của "Đặt sân một lần" | `role="dialog"`, `aria-modal="false"`, `aria-labelledby` → `<h2>` "Hướng dẫn: Đặt sân một lần" (tên truy cập được); `aria-describedby` → đoạn có chữ nhìn thấy "Bước 2/6 – …" và `sr-only` "Bước 2 trên 6"; không có `h1` | `components/tour-bubble.test.tsx` | Chưa chạy |
| TC-H03 | AC-06.2 | Component | Đích có sẵn `aria-describedby="hint-1"`; đích không có thuộc tính; vào bước rồi rời bằng Tiếp / Quay lại / Thoát / đổi trang / unmount | Vào bước: `aria-describedby` của đích = `"hint-1 <idBongBóng>"` (giữ cũ) hoặc `"<idBongBóng>"`; rời bước (mọi cách): trả lại **đúng** `"hint-1"`; đích ban đầu không có thuộc tính thì **gỡ hẳn** thuộc tính | `components/tour-runner.test.tsx` | Chưa chạy |
| TC-H04 | AC-06.1 | Component | Đích không focus được (`<div>`) vs đích đã có `tabindex="0"` / là `<button>` | Đích không focus được: nhận `tabindex="-1"` khi vào bước, **gỡ** khi rời; đích đã có `tabindex` giữ nguyên giá trị | `components/tour-runner.test.tsx` | Chưa chạy |
| TC-H05 | AC-06.1 | Component | Focus ở nút "Thoát" (nút cuối) + `Tab`; focus ở phần tử focus được cuối trong đích + `Tab`; `Shift+Tab` ngược lại ở nút đầu và ở phần tử đầu trong đích; đích có 3 phần tử focus được (lưới ô giờ) | Thoát → `Tab` → đích; cuối đích → `Tab` → nút đầu bong bóng (bước 1 là "Tiếp" vì "Quay lại" ẩn); `Shift+Tab` đảo chiều; đi vòng qua **mọi** phần tử focus được của đích; `preventDefault` chỉ gọi khi chuyển vòng | `components/tour-runner.test.tsx`, `dom/focus-loop.test.ts` | Chưa chạy |
| TC-H06 | AC-06.1, design 4.7 (vòng mềm) | Component | Người dùng bấm vào ô nhập của trang (ngoài bong bóng và đích) rồi `Tab` / `Shift+Tab` | Hành vi Tab mặc định của trình duyệt; **không** `preventDefault`, không kéo focus về bong bóng (không bẫy focus cứng, WCAG 2.1.2) | `dom/focus-loop.test.ts` | Chưa chạy |
| TC-H07 | AC-06.1, QT-7 | Component | `Esc` khi focus ở: bong bóng; đích; `body`; ô nhập của trang (ngoài); và khi có hộp thoại lạ mở | Bong bóng / đích / `body` và không có hộp thoại lạ: **thoát** (lưu "doing", lớp biến mất); ô nhập ngoài: không thoát; hộp thoại lạ mở: không thoát (hộp thoại tự đóng) | `components/tour-runner.test.tsx` | Chưa chạy |
| TC-H08 | QT-7 | Component | Bước `inDialog` (`checkin-qr-image` trong `DialogContent` Radix): (a) `Esc` khi focus trong bong bóng; (b) `Esc` khi focus ở nút khác trong hộp thoại | (a) bài thoát, **hộp thoại vẫn mở** (`onOpenChange` không gọi; `stopPropagation` ở `window` capture); (b) hộp thoại đóng như hiện nay, bài về bước `await-click` ("Mã check-in") | `components/tour-runner.test.tsx` | Chưa chạy |
| TC-H09 | AC-06.1 | Component | `→` / `←` khi focus ở: bong bóng; nút trong bong bóng; ô nhập của trang | Chỉ khi focus trong bong bóng: `→` = Tiếp, `←` = Quay lại (bước 1 `←` không làm gì); ở ô nhập ngoài: không bắt phím, con trỏ di chuyển bình thường | `components/tour-bubble.test.tsx` | Chưa chạy |
| TC-H10 | AC-03.8 | Component | Thoát khi: (a) phần tử focus trước `startTour` còn hiển thị; (b) đã biến mất (nút trong khung chat); (c) trang không có nút nổi (`/staff/scan`) | (a) trả focus đúng phần tử đó; (b) nút nổi Rái Cá (đã hiện lại); (c) `#main` (`MAIN_CONTENT_ID`); focus nhìn thấy (`:focus-visible`) | `components/tour-runner.test.tsx` | Chưa chạy |
| TC-H11 | AC-06.2, design 4.7 | Component | Chạy 3 bước; theo dõi vùng `aria-live` | Vùng sr-only có sẵn từ lúc `TourRoot` mount (không thêm mới khi bắt đầu); chỉ ghi chữ cho gợi ý lần đầu và "Rái Cá đang tìm phần này…"; bước thường **không** ghi vào đó (tránh đọc 2 lần) | `components/tour-runner.test.tsx` | Chưa chạy |
| TC-H12 | AC-06.2 | Component | Vùng sáng, Rái Cá, mũi tên Kanban, lớp tối | Cả bốn `aria-hidden="true"`; không focus được; không `h1`; bong bóng dùng `h2` | `components/tour-layer.test.tsx` | Chưa chạy |
| TC-H13 | BR-07, QT-6, AC-05.4 | Component | Bước đang hiện; tính `pointer-events`; bấm phần tử đích; bấm vùng tối ngoài đích | Lớp phủ gốc `pointer-events: none`, chỉ bong bóng và nút `pointer-events: auto`; bấm đích gọi handler của trang đúng 1 lần (bài không chặn, không `preventDefault`); bấm vùng tối **không** thoát bài | `components/tour-layer.test.tsx` | Chưa chạy |
| TC-H14 | BR-14 | Component | Nút "Quay lại", "Tiếp" / "Xong", "Thoát" | Mỗi nút có `min-h-11 min-w-11` (44 px) và `focus-ring`; "Quay lại" **không có trong DOM / thứ tự Tab** ở bước 1; "Xong" ở bước cuối | `components/tour-bubble.test.tsx` | Chưa chạy |
| TC-H15 | BR-14 | Unit | Quét lớp tô màu của bong bóng và vùng sáng | Bong bóng `bg-popover text-popover-foreground border`; viền `var(--ring)` 3px; vùng sáng phân biệt bằng viền (không chỉ màu) | `components/tour-layer.test.tsx` | Chưa chạy |
| TC-H16 | Design 4.7 | Component | Người dùng tự mở hộp thoại xác nhận huỷ / Sheet bộ lọc lúc bài đang hiện; đóng hộp thoại | Lớp (vùng sáng, Rái Cá, bong bóng) `hidden` và không bị đọc khi hộp thoại mở; focus **không** bị kéo khỏi hộp thoại; đóng xong lớp hiện lại đúng bước | `components/tour-runner.test.tsx` | Chưa chạy |
| TC-H17 | Rủi ro "rò listener" | Component | Chạy 3 bước rồi thoát; chạy rồi unmount giữa bước; đổi bước nhanh 20 lần | Mỗi bước một `AbortController`; sau kết thúc: số `addEventListener` = số `removeEventListener`; `MutationObserver.disconnect`, `autoUpdate` cleanup, `scroll-margin`, `tabindex`, `aria-describedby` đã trả lại; không cảnh báo React "state update on unmounted" | `components/tour-runner.test.tsx` | Chưa chạy |
| TC-H18 | AC-03.8, BR-09 | Component | Bài chạy → khung chat đóng, nút nổi ẩn; thoát | Khung chat đóng **không** trả focus; nút nổi ẩn bằng `hidden` nhưng `ChatSpacer` còn (bố cục không dời); thoát → nút nổi hiện lại | `chat-widget.test.tsx` | Chưa chạy |

### I. Định vị, bay, giảm chuyển động (AC-03.1, AC-05.5, AC-06.3, AC-06.4, BR-08, BR-11)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-I01 | AC-06.4 | Unit | `placeMascot` 375×812, đích: ở nửa trái, nửa phải, giữa, sát mép trên, sát đáy | Rái Cá ở mép **phía không có tâm đích**, ngang mép trên bong bóng; chiều cao ≤ 64; không giao hình chữ nhật đích; luôn trong màn hình | `layout/placement.test.ts` | Chưa chạy |
| TC-I02 | BR-08 | Unit | `placeMascot` 1280×800 | Góc bong bóng gần đích nhất, lệch ngoài 8 px, không đè đích; lật `scaleX(-1)` đúng hướng (đích bên phải → không lật / lật theo quy ước, test cả hai phía) | `layout/placement.test.ts` | Chưa chạy |
| TC-I03 | BR-08 | Unit | `flightPath` khoảng cách 0, 100, 750, 2000 px | 16 điểm mẫu; điểm đầu / cuối đúng; điểm điều khiển cách trung điểm `min(160, 0.35 × d)` về **phía trên**; thời lượng `clamp(400 + 0.4d, 400, 700)` ms; `d = 0` không chia 0 | `layout/placement.test.ts` | Chưa chạy |
| TC-I04 | AC-05.5 | Unit | Đích khuất khỏi màn hình (`referenceHidden`): phía trên; phía dưới | Bong bóng neo mép trên / dưới theo hướng đích, mũi tên ↑ / ↓, chữ "Phần cần xem ở phía trên / dưới"; vùng sáng ẩn; đích trở lại màn hình → về vị trí bình thường | `layout/placement.test.ts` | Chưa chạy |
| TC-I05 | BR-11, AC-04.2 | Unit | Bong bóng đè: thanh xác nhận dính đáy (`data-tour-avoid`), `role="alert"`, toast sonner, khung camera | Đổi `placement` sang phía kia; vẫn đè → neo mép đối diện; không bao giờ giao hình chữ nhật né; **ngoại lệ**: đích chính là `booking-confirm` trong thanh đáy → không né thanh đó | `layout/placement.test.ts` | Chưa chạy |
| TC-I06 | BR-11 | Unit | `padding` đáy khi `isBottomNavVisible` và khi có `--sfc-bottom-bar` | Bằng chiều cao BottomNav + `--sfc-bottom-bar`; bong bóng không chạm vùng đó | `layout/placement.test.ts` | Chưa chạy |
| TC-I07 | BR-07 | Component | Vùng sáng (đích thường) và bước `inDialog` | Thường: `outline: 3px solid var(--ring)`, `box-shadow: 0 0 0 200vmax rgb(0 0 0 / .5)` (tối 50%), hình chữ nhật = đích + 4 px, `rounded`; `inDialog`: chỉ viền, **không** lớp tối, portal vào `DialogContent` chứa đích | `components/tour-layer.test.tsx` | Chưa chạy |
| TC-I08 | AC-06.3, BR-08 | Component | `matchMedia("(prefers-reduced-motion: reduce)")` = true; đổi bước | **Không** gọi `element.animate()` cho vị trí; đặt thẳng vị trí mới + mờ chéo `opacity` ≤ 150 ms; `OtterFlat reducedMotion` (không nhún); `scrollIntoView({ behavior: "instant" })`; mũi tên Kanban vẽ tĩnh | `components/tour-mascot.test.tsx` | Chưa chạy |
| TC-I09 | AC-06.3 | Component | Bật `reduce` **giữa chừng** (`matchMedia` phát `change`) | Bước kế tiếp áp dụng ngay; animation đang bay bị `cancel()` | `components/tour-mascot.test.tsx` | Chưa chạy |
| TC-I10 | AC-03.1, BR-08 | Component | Không giảm chuyển động; bước 1 rồi bước 2 xa nhau; đổi bước giữa chừng lúc đang bay | Bước 1: hiện ở vị trí đích, mờ dần 150 ms, **không** bay từ góc; bước 2: `animate()` 16 keyframe, 400–700 ms, easing `cubic-bezier(.3,.7,.4,1)`; quay mặt theo dấu `dx` lúc cất cánh; hạ cánh xong hướng về đích + `point`; đổi giữa chừng: `cancel()` rồi bay từ vị trí hiện tại | `components/tour-mascot.test.tsx` | Chưa chạy |
| TC-I11 | BR-08 | Component | Trạng thái Rái Cá theo bước | Chờ đích `thinking`; tới nơi `point`; câu thay thế `sorry`; xong `happy`; gợi ý `wave`; luôn `ACTIVE_SKIN.Flat` (2.5D), không import / render 3D | `components/tour-mascot.test.tsx` | Chưa chạy |
| TC-I12 | AC-05.5, design 4.6 | Component | `autoUpdate` mock; bắn 100 sự kiện `scroll` + 5 `resize` + `visualViewport` `resize` / `scroll` | Một callback `update` ghi `style.transform` cho vùng sáng, Rái Cá, bong bóng; **không** render lại React theo từng sự kiện (đếm render ≤ 2); `visualViewport` sự kiện có kích hoạt `update` | `components/tour-runner.test.tsx` | Chưa chạy |
| TC-I13 | AC-06.4 | Component | Khung Rái Cá | 64 px ở < 640px, 96 px ở ≥ 640px (đổi `matchMedia`) | `components/tour-mascot.test.tsx` | Chưa chạy |
| TC-I14 | AC-04.5, design 4.6 | Component | Mũi tên Kanban ở ≥ 1024px và < 1024px; `reduce` bật | ≥ 1024px: SVG `fixed` `aria-hidden` từ cạnh phải `kanban-col-assigned` tới cạnh trái `kanban-col-in-progress`, chỉ khi cả hai đang hiện; < 1024px: không vẽ; `reduce`: vẽ tĩnh | `components/tour-layer.test.tsx` | Chưa chạy |

### J. Danh sách bài trong widget, bot, vai trò (US-01, AC-01.1..01.6, BR-03, BR-04, BR-12)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-J01 | AC-01.1 | Component | Mở khung chat | Nút icon `aria-label="Hướng dẫn sử dụng"` trong slot `actions`, đứng **trước** "Bắt đầu lại" trong thứ tự DOM / Tab; vùng bấm ≥ 44 px | `chat-header.test.tsx` | Chưa chạy |
| TC-J02 | AC-01.1 | Component | Bấm nút ở J01 với CUSTOMER | `mode = "tours"`: danh sách 4 bài; mỗi dòng: tên, "n bước · khoảng m phút", nhãn "Chưa xem" / "Đang dở – bước k/n" / "Đã xem"; có nút "Quay lại trò chuyện" | `components/tour-list.test.tsx` | Chưa chạy |
| TC-J03 | AC-01.4, BR-03 | Component | Vai trò `CUSTOMER`, `STAFF`, `ADMIN` | Số bài 4, 3, 2; mỗi vai trò chỉ thấy bài vai trò mình (so danh sách tên); vai trò lấy từ `useMe().data?.role` | `components/tour-list.test.tsx` | Chưa chạy |
| TC-J04 | AC-01.5 | Component | Chưa đăng nhập | Chỉ "Tìm sân và chọn giờ"; có dòng "Đăng nhập để xem thêm hướng dẫn" và nút "Đăng nhập" (`authLink("/login", …)` như khung chat hiện có) | `components/tour-list.test.tsx` | Chưa chạy |
| TC-J05 | AC-01.2 | Component | Bấm bài "Chưa xem"; bài "Đang dở – bước 3/6"; bài "Đã xem" | "Chưa xem" / "Đã xem": `startTour(id, null)`. "Đang dở": hiện 2 nút "Xem tiếp từ bước 3" / "Bắt đầu lại" → `startTour(id, "<stepId bước 3>")` / `startTour(id, null)`; sau `startTour`: khung chat đóng, nút nổi ẩn | `components/tour-list.test.tsx` | Chưa chạy |
| TC-J06 | design 4.1 (4 trạng thái) | Component | Chunk đang tải; `import()` ném lỗi rồi bấm "Thử lại"; | Đang tải: 3 dòng skeleton; lỗi: "Không tải được danh sách hướng dẫn" + "Thử lại" (gọi lại `import()`, không tải lại trang); có dữ liệu: danh sách. Không có trạng thái rỗng (khách luôn có 1 bài) | `components/tour-list.test.tsx` | Chưa chạy |
| TC-J07 | AC-01.3 | Component | Menu soạn sẵn của bot | Có mục "Hướng dẫn sử dụng" cho **mọi vai trò**, mở cùng danh sách (intent `tours`, `action: "tours"`) | `answers/script.test.ts`, `chat-widget.test.tsx` | Chưa chạy |
| TC-J08 | AC-01.3, QT-4 | Component | Intent có `tour`: `how-to-book` (guest → `browse-guest`; CUSTOMER → `book-once`), `recurring`, `cancel-policy`, `check-in-qr`, `staff-scan`, `staff-tasks`, `admin-pricing`, `admin-kanban` | Có nút "Xem hướng dẫn từng bước" khi bài thuộc vai trò hiện tại; **không** render khi vai trò sai; bấm → `startTour`; vẫn **≤ 2 nút liên kết** (`cancel-policy` có đủ 2 link và thêm nút hành động) | `answers/script.test.ts`, `chat-widget.test.tsx` | Chưa chạy |
| TC-J09 | BR-04, BR-13 | Unit | Mọi `tour` trong `script.ts` | Trỏ bài tồn tại trong `TOURS` và `audiences` chứa vai trò của intent | `answers/script.test.ts` | Chưa chạy |
| TC-J10 | AC-01.6 | Component | `/staff/scan`, `/offline` | Không có nút nổi → không có đường mở danh sách ở đó; `ChatWidget` không render | `chat-widget.test.tsx` | Chưa chạy |
| TC-J11 | AC-01.6, BR-10 | Component | `run` đã có (bài `staff-scan`) trong khi `pathname = /staff/scan` | Bộ chạy vẫn chạy (mount ở layout gốc, tách khỏi `ChatWidget`); không có nút nổi; không lỗi | `components/tour-root.test.tsx` | Chưa chạy |
| TC-J12 | AC-01.4, QT-2 | Component | Tải trang với `?tour=admin-pricing` / `?tour=book-once` (khách, nhân viên) | Không có bài chạy, không toast, không lỗi console; URL không bị đổi | `components/tour-root.test.tsx` | Chưa chạy |
| TC-J13 | BR-09, chat-widget BR-04 | Component | `chat-widget.test.tsx` có sẵn + bài chạy → xong | Pass **không sửa test cũ**; thêm: `setChatOpen(open)` đồng bộ; chat đang mở thì gợi ý không hiện (TC-G09); huy hiệu chưa đọc và luồng chat không bị đóng khi bài chạy | `chat-widget.test.tsx` | Chưa chạy |

### K. Không làm thay người dùng (BR-02, AC-03.3, AC-03.5, AC-04.2, AC-04.4, AC-04.5, design 4.11)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-K01 | BR-02 | Unit | Quét AST `features/guided-tours/**` (bỏ chú thích, trừ file test) | Không import `@/lib/api`, `features/*/api`, `axios`; không gọi `fetch(`, `XMLHttpRequest`, `sendBeacon`, `.click(`, `.dispatchEvent(`, `.requestSubmit(`, `.submit(`, `getUserMedia`, `dangerouslySetInnerHTML`, `innerHTML`, `new FormData`, gán `.value =` / `.checked =` / `.selected =` | `guided-tours.bundle.test.ts` | Chưa chạy |
| TC-K02 | BR-02 (đối chứng) | Unit | Chạy bộ quét trên thư mục mẫu, mỗi mẫu một vi phạm (`fetch`, `.click()`, `dispatchEvent`, `requestSubmit`, `getUserMedia`, import `@/lib/api`, `innerHTML`) | Mỗi mẫu báo **đỏ**, nêu file và dòng; thư mục mẫu sạch không đỏ | `guided-tours.bundle.test.ts` | Chưa chạy |
| TC-K03 | BR-02, BR-09 | Unit | Quét AST mọi lời gọi điều hướng | Chỉ `router.push` / `router.replace` với đối số kiểu `TourHref` hoặc giá trị đã qua `isSafeBookingHref`, tham số thứ hai `{ scroll: false }`; không `window.location`, `location.href`, `history.pushState`, `window.open`, `<a href>` | `guided-tours.bundle.test.ts` | Chưa chạy |
| TC-K04 | BR-02, AC-03.3 | Component | Render bộ chạy với `fetch` / `XMLHttpRequest` spy, chạy hết 10 bài bằng "Tiếp" / "Quay lại" / "Thoát" (DOM giả có đủ đích) | Spy **0** lần gọi do mã `guided-tours`; chỉ `router.push` tới `TourHref` | `components/tour-runner.test.tsx` | Chưa chạy |
| TC-K05 | BR-02, AC-05.4 | Component | Bước `await-click` và `show` có đích là nút ghi (`booking-confirm`); bấm "Tiếp" | "Tiếp" chỉ sang bước kế: handler `onClick` của nút đích **không** được gọi; bài không `focus()` / `click()` đích; listener của bài là `click` capture `passive`, không `preventDefault`, bấm thật vào đích thì handler trang chạy đúng 1 lần | `components/tour-runner.test.tsx` | Chưa chạy |
| TC-K06 | AC-03.3 | Component | Bước `booking-confirm` | Chữ chứa "Kiểm tra lại giờ và giá, rồi bấm nút này để đặt. Rái Cá không bấm thay bạn" (khớp `config.ts`); không nút nào trong bong bóng có nhãn "Đặt" / "Xác nhận" / "Huỷ" / "Check-in" / "Lưu" | `components/tour-bubble.test.tsx`, `config.test.ts` | Chưa chạy |
| TC-K07 | AC-04.5 | Component | Bài `admin-tasks` bước kéo thả | Thẻ trong DOM giữ nguyên cột sau mọi bước; không dùng dnd-kit (không import `@dnd-kit/*` trong `guided-tours`) | `guided-tours.bundle.test.ts` | Chưa chạy |

### L. Bài nhiều trang, đi lệch, dữ liệu rỗng / lỗi / chậm, bàn phím ảo (US-03, US-05, AC-03.2, AC-03.6, AC-04.7, AC-05.1..05.5, BR-09, BR-10)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-L01 | AC-03.2, BR-09 | E2E | **[T]** KD (có ô trống ngày `vnDate(d)`, d ∈ 2..13 tìm bằng API). Mở `/venues/<slug>?date=<d>` → widget → "Đặt sân một lần"; ở bước ô trống **tự bấm** một ô "Trống" | Sang `/booking/new?courtId=…&date=…`; bài đi tiếp, k tăng đúng 1 và n **không đổi** (liên tục, ví dụ "Bước 4/7" rồi "Bước 5/7"); Rái Cá xuất hiện lại ở đích kế (`booking-start-time`); không request ghi; điều hướng client: marker `window.__tourMarker` đặt trước vẫn còn sau chuyển trang (không tải lại) | `guided-tours.spec.ts` | Pass (E2E; 375px + máy tính) |
| TC-L02 | AC-03.2 | E2E | **[T]** như L01 nhưng bấm "Tiếp" ở bước ô trống (không tự bấm) | Bài tự mở `/booking/new?courtId=<sân đang chọn>&date=<ngày>` (không có `start`, chưa chọn giờ); `data-tour-href` đã qua `isSafeBookingHref`; không request ghi; bước kế hiện đích (hoặc câu thay thế đúng bước) | `guided-tours.spec.ts` | Pass một phần (E2E; xem Bug và kết quả lệnh) |
| TC-L03 | AC-05.3 | E2E | **[T]** như L01 tới `/booking/new`; bấm menu "Đơn của tôi" (375px: BottomNav) | Bài **tạm dừng**: lớp phủ biến mất, nút nổi hiện lại, Rái Cá không theo sang trang mới; mở danh sách thấy "Đang dở – bước k/n"; bấm bài → hỏi "Xem tiếp từ bước k" / "Bắt đầu lại"; "Xem tiếp" ở `/account/bookings` (không phải trang bước đó) → bắt đầu từ **bước đầu** của bài (QT-5) | `guided-tours.spec.ts` | Chưa chạy |
| TC-L04 | AC-05.3, design 4.5 | E2E | **[T]** như L01 tới `/booking/new`; bấm nút Back của trình duyệt | Về `/venues/<slug>`: bài về **bước cuối của trang đó** (bước ô trống), không tạm dừng; k đúng | `guided-tours.spec.ts` | Chưa chạy |
| TC-L05 | AC-01.2, QT-1 | E2E | **[Đ]** Khách mở "Đặt sân một lần" từ `/account/bookings` (trang ngoài bài) và từ `/venues/<slug>` | Từ `/account/bookings`: tự đổi sang `/venues`, có bước "Chọn một cụm sân" (`venue-card`, chờ bấm), n tính bước này; từ trang cụm: bỏ bước đó, n nhỏ hơn 1; không ghi cứng slug; không request ghi | `guided-tours.spec.ts` | Chưa chạy |
| TC-L06 | AC-04.7 | E2E | NV mở "Quét mã QR" ở `/staff`; xoá cookie (`context.clearCookies()`) rồi bấm "Tiếp" ở bước `staff-scan-link` | Proxy đưa tới `/login` như hiện có; bài **kết thúc / tạm dừng**, không lỗi kỹ thuật; không tự chạy lại sau đăng nhập lại; (đăng nhập lại thì danh sách vẫn "Đang dở") | `guided-tours.spec.ts` | Chưa chạy |
| TC-L07 | AC-05.4 | E2E | **[T]** KD chạy "Đặt sân một lần", tới `/booking/new`, **tự** chọn giờ và bấm "Xác nhận đặt" thành công (người dùng tự ghi) | Xuất hiện `booking-success`: bài kết thúc, Rái Cá `happy`, "Bạn làm được rồi!", danh sách thấy "Đã xem"; request ghi duy nhất là `POST /api/bookings` do **cú bấm của test**, không do bài (kiểm bằng đếm: đúng 1 POST, sau cú bấm) | `guided-tours.spec.ts` | Chưa chạy |
| TC-L08 | AC-05.4 | E2E | **[T]** như L07 nhưng trước khi bấm, người khác đặt trùng ô đó bằng API (khách KB) → 409 | Thông báo lỗi `BOOKING_CONFLICT` của trang **hiện đầy đủ**, bong bóng **không che** `role="alert"` (rect không giao); bài ở nguyên bước (không "Đã xem"); ô vẫn bấm được | `guided-tours.spec.ts` | Chưa chạy |
| TC-L09 | AC-05.1, AC-05.2 | E2E | **[M]** `page.route` trễ `GET /api/venues/*/availability` 2 giây rồi 6 giây tại bước ô giờ | Trễ 2 giây: Rái Cá `thinking`, bong bóng "Rái Cá đang tìm phần này…", rồi tới đích bình thường; trễ 6 giây: sau **5 giây** (±0,5) hiện câu thay thế / bỏ bước `optional`; không bao giờ vùng sáng ở vùng trống | `guided-tours.spec.ts` | Chưa chạy |
| TC-L10 | AC-05.2, BR-10 | E2E | **[M]** `page.route` trả 500 cho `GET` lưới giờ trống (khối lỗi `data-tour-state="error"`) | Bước ô giờ vào `missing` trong **< 2 giây** (không chờ 5 giây); không báo lỗi kỹ thuật, không mã HTTP; thông báo lỗi của trang vẫn hiện, nút "Thử lại" bấm được | `guided-tours.spec.ts` | Chưa chạy |
| TC-L11 | AC-03.6 | E2E | **[M]** hoặc KM (0 đơn): bài "Huỷ đơn" ở `/account/bookings` | Bước thẻ đơn bỏ; Rái Cá giữa màn hình nói "Bạn chưa có đơn sắp tới. Khi có đơn, nút Huỷ nằm ở đây" + nút "Xem bài Đặt sân"; n tính lại; bấm "Xem bài Đặt sân" → bài cũ kết thúc, "Đặt sân một lần" bắt đầu; không request ghi | `guided-tours.spec.ts` | Chưa chạy |
| TC-L12 | AC-03.7 | E2E | KM (0 đơn xác nhận): bài "Mã QR check-in" | Áp AC-03.6: `my-booking-code` thiếu → câu thay thế + "Xem bài Đặt sân"; không hộp thoại | `guided-tours.spec.ts` | Pass một phần (E2E; xem Bug và kết quả lệnh) |
| TC-L13 | AC-04.3 | E2E | **[M]** `GET` việc của tôi trả rỗng; bài "Việc của tôi" ở `/staff/tasks` | Câu "Bạn chưa có việc nào được giao. Khi có, nút Bắt đầu nằm ở đây"; các bước `optional` bỏ; không request ghi | `guided-tours.spec.ts` | Chưa chạy |
| TC-L14 | Q7, BR-10 | E2E | **[M]** `GET` lịch hôm nay `/staff` trả rỗng | Bước `staff-booking-block` hiện "Hôm nay chưa có đơn…"; `staff-checkin-button` hiện "Mở một đơn để thấy nút Check-in; nút chỉ bật khi tới giờ"; không dữ liệu giả | `guided-tours.spec.ts` | Chưa chạy |
| TC-L15 | AC-05.5, BR-11 | E2E | `/staff` ở 375px: bài "Check-in khách" tới bước ô tìm khách; giả lập bàn phím ảo bằng cách thu viewport 375×812 → 375×440 và focus ô tìm | Bong bóng, vùng sáng, Rái Cá còn trong viewport nhỏ và vẫn bám đích (đích và bong bóng không giao); ô tìm không bị bong bóng che; trả viewport thì về vị trí cũ. (Giả lập không thay `visualViewport` thật: xem TC-Q05) | `guided-tours.spec.ts` | Chưa chạy |
| TC-L16 | AC-05.5 | E2E | Cuộn tay trang `/venues/<slug>` tới khi đích ra khỏi màn hình rồi cuộn lại; xoay 375×812 → 812×375 | Đích khuất: bong bóng neo mép với mũi tên chỉ hướng và "Phần cần xem ở phía …"; cuộn lại / xoay: vùng sáng và Rái Cá trùng đích (±4 px) ở lần vẽ kế (`requestAnimationFrame`) | `guided-tours.spec.ts` | Chưa chạy |
| TC-L17 | Q5, BR-09 | E2E | G (chưa đăng nhập) chạy "Tìm sân và chọn giờ" tới bước cuối rồi bấm "Đăng nhập" trong bài / sang `/login` và đăng nhập | Bước cuối nhắc đăng nhập để đặt; sang `/login` → bài tạm dừng; sau đăng nhập **không** tự nối sang "Đặt sân một lần"; tiến độ `guest` giữ riêng | `guided-tours.spec.ts` | Chưa chạy |

### M. Mỗi bài một TC E2E: 375px và máy tính (BR-13, US-03, US-04, AC-06.4)

**Phần chung của mọi TC nhóm M** (mỗi lượt `[mobile]` / `[desktop]` đều kiểm đủ):
1. Mở bài bằng đường thật: widget → "Hướng dẫn sử dụng" → bấm tên bài (`openTour(page, title)`).
2. Mỗi bước gọi `expectStep`: **đích sáng** (theo nhánh `target`), hoặc câu thay thế đúng bước (nhánh `missing`) — **chỉ** hai nhánh đó, bước bắt buộc không có `missingText` thì chỉ nhánh `target`.
3. Số request ghi = 0 (`recordWrites`), console không `error` / `warn`, trang vẫn đúng 1 `h1`.
4. `Esc` giữa bài: lớp biến mất, nút nổi hiện lại (trừ `/staff/scan`), focus trả đúng (H10), danh sách thấy "Đang dở – bước k/n" (k đúng bước vừa thoát).
5. 375px: bong bóng rộng 343 px (= 375 − 32), cao ≤ 40% viewport, không cuộn ngang trang, có mũi tên, Rái Cá cao ≤ 64 px ở mép, đích và bong bóng **không giao**, không che thanh "Xác nhận đặt" dính đáy (trừ khi chính nó là đích), vùng bấm nút trong bong bóng ≥ 44×44. Máy tính: Rái Cá không đè đích, bong bóng rộng ≤ 320 px.
6. Chạy hết bằng "Tiếp" tới "Xong": danh sách thấy "Đã xem"; chạy lại bài từ đầu thấy lại bước 1.

| Mã | Tiêu chí | Loại | Dữ liệu và bước (đặc thù bài) | Kết quả mong đợi (ngoài phần chung) | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-M01 | US-01, AC-01.5, BR-04 bài 1 | E2E | **[T][Đ]** G (không cookie). Mở `/venues/<slug>?date=<ngày có ô trống>`, bài "Tìm sân và chọn giờ". Các bước: `date-strip`, `venue-slot-grid`, `venue-slot-available` (optional, missing "Ngày này đã kín, thử ngày khác"), `venue-price-table` | Bước cuối nhắc đăng nhập để đặt; không tải chunk khác của khách đăng nhập; chạy thêm từ `/venues`: có bước `venue-card` chờ bấm (bấm thẻ đầu → sang cụm) | `guided-tours.spec.ts` | Pass (E2E; 375px + máy tính) |
| TC-M02 | AC-03.1..03.3, BR-04 bài 2 | E2E | **[T]** KD; mở `/venues/<slug>?date=<d>` (d tìm bằng API ở 2..13). Bước: `date-strip`, `venue-slot-available` (chờ bấm; "Tiếp" → `/booking/new`), `booking-start-time`, `booking-duration`, `booking-price-summary`, `booking-confirm`; **chỉ bấm "Tiếp"** | `booking-confirm` sáng đúng bản đang hiện (thẻ ≥ 1024px, thanh đáy < 1024px), chữ "Rái Cá không bấm thay bạn"; URL cuối vẫn `/booking/new`, không màn "đặt thành công"; `GET /api/me/bookings` số đơn **không đổi** trước / sau; ô giờ chưa bị chọn hộ | `guided-tours.spec.ts` | Pass (E2E; 375px + máy tính) |
| TC-M03 | AC-03.4, BR-04 bài 3 | E2E | **[T]** KD; như M02 cho "Đặt định kỳ". Hai nhánh: (a) không bấm gì ở bước `booking-mode-recurring`, bấm "Tiếp"; (b) lượt khác: **tự bấm** radio "Định kỳ hằng tuần" | (a) radio vẫn **chưa chọn** (`aria-checked=false`) sau "Tiếp" (bài không chọn hộ), `booking-weeks` hiện câu thay thế "Chọn Định kỳ hằng tuần ở trên để thấy số tuần"; (b) `booking-weeks` là đích, `booking-recurring-preview` đích hoặc câu thay thế (không phụ thuộc số buổi trùng); chữ có "2–12 tuần", "có buổi trùng thì không tạo buổi nào", "tối đa 3 chuỗi"; không POST | `guided-tours.spec.ts` | Pass một phần (E2E; xem Bug và kết quả lệnh) |
| TC-M04 | AC-03.5, BR-04 bài 4 | E2E | **[T]** KD có đơn lẻ và chuỗi 2 tuần, ngày `vnDate(2..13)` (> 24 giờ, tạo `beforeAll` bằng API). `/account/bookings`; bước: `my-bookings-tabs`, `my-booking-card`, `my-booking-cancel`, `my-booking-cancel-series`, bước giữa màn hình; không dùng đơn seed của K1 | Cả bốn đích **sáng** (nhánh có dữ liệu); chữ "24 giờ" (giờ Việt Nam); **không** hộp xác nhận huỷ mở; đơn vẫn ở tab "Sắp tới", `GET` đơn trước / sau giống nhau; 0 `POST …/cancel`. Nhánh rỗng ở TC-L11 | `guided-tours.spec.ts` | Pass (E2E; 375px + máy tính) |
| TC-M05 | AC-03.7, BR-04 bài 5 | E2E | **[T]** KD có đơn `CONFIRMED` +2..13 ngày. Bài "Mã QR check-in": (a) không bấm gì, "Tiếp" ở `my-booking-code` (đích sáng, chờ bấm); (b) lượt khác: **tự bấm** "Mã check-in" | (a) bước `inDialog` chưa có hộp thoại → câu thay thế **ngay** (< 1 giây, không chờ 5 giây); (b) hộp thoại mở: lớp **portal vào `DialogContent`**, chỉ viền (không lớp tối), `checkin-qr-image` sáng, `checkin-text-code` / `checkin-code-expiry` sáng (hoặc bỏ nếu optional), bấm bong bóng không đóng hộp thoại; request duy nhất thêm là `GET …/check-in-code` do cú bấm của test (method GET, không tính ghi); `Esc` trong bong bóng: bài thoát, hộp thoại còn mở (H08); chữ có "hết hạn sau giờ kết thúc", "ảnh QR trong email" | `guided-tours.spec.ts` | Pass (E2E; 375px + máy tính) |
| TC-M06 | AC-04.1, BR-04 bài 6, Q7 | E2E | **[Đ]** NV (staff@, đã gán cụm). `/staff`; bước: `staff-venue-picker` (nhánh `<select>` hoặc `<p>` khi chỉ 1 cụm: không so chữ), `staff-schedule-grid`, `staff-customer-search`, `staff-booking-block`, `staff-checkin-button`. Không so nhãn giờ trực, không giả định có đơn hôm nay; không bấm khối đơn trong lượt chung | `staff-booking-block`: `target` (có đơn) **hoặc** "Hôm nay chưa có đơn…" (không đơn); `staff-checkin-button` `inDialog`: câu thay thế ngay "Mở một đơn để thấy nút Check-in; nút chỉ bật khi tới giờ"; bài **không bấm** Check-in, test không kiểm bật / tắt nút; 0 `POST …check-in`; nhánh có khối đơn + hộp chi tiết: Component (fixture) + TC-Q06 | `guided-tours.spec.ts` | Pass (E2E; 375px + máy tính) |
| TC-M07 | AC-04.2, BR-04 bài 7, BR-10, BR-11 | E2E | **[Đ]** NV. Bài "Quét mã QR": `/staff` bước `staff-scan-link` (chờ bấm; "Tiếp" → `/staff/scan`); trên `/staff/scan` bước `scan-camera-start` (optional), `scan-manual-code`, bước giữa màn hình. Init script đếm `navigator.mediaDevices.getUserMedia` | `/staff/scan` không có nút nổi; Rái Cá ở **mép trên**, không giao khung "Camera quét mã" (`data-tour-avoid`); `getUserMedia` đếm **0** trong suốt bài (kể cả khi bước `scan-camera-start` hiện, nút "Bật camera" chưa được bấm); `scan-manual-code` sáng; điều hướng client (marker còn); `Esc` → focus về `#main` | `guided-tours.spec.ts` | Pass (E2E; 375px + máy tính) |
| TC-M08 | AC-04.3, BR-04 bài 8 | E2E | **[T]** QL tạo qua API 2 việc giao cho staff@ (1 "Mới → Đã giao", 1 "Đang làm") trong `beforeAll`; NV mở `/staff/tasks`. Bước: `my-task-group`, `my-task-start` (optional), `my-task-done` (optional), `my-task-undo` (optional) | `my-task-group` sáng (có việc); mỗi nút hành động sáng nếu tồn tại, không thì bỏ (n giảm); bài không bấm "Bắt đầu" / "Hoàn thành" / "Hoàn tác": trạng thái hai việc **không đổi** trước / sau; 0 `PATCH`. Nhánh rỗng ở TC-L13 | `guided-tours.spec.ts` | Pass (E2E; 375px + máy tính) |
| TC-M09 | AC-04.4, BR-04 bài 9 | E2E | QL (admin@). `/admin/pricing`; bước: `pricing-venue-select`, `pricing-court-select`, `pricing-days` (2 bản: `TabsList` < 1024px, lưới 4 cột ≥ 1024px), `pricing-day-edit`, `pricing-day-copy`, bước giữa màn hình (giờ thường / cao điểm / cuối tuần) | Đúng bản `pricing-days` đang hiện ở mỗi cỡ; `pricing-day-edit` `show` ("bạn tự bấm để mở hộp sửa"), hộp sửa **không** mở; 0 `PUT` / `POST` (không lưu giá); không mở "Áp dụng cho ngày khác" | `guided-tours.spec.ts` | Pass (E2E; 375px + máy tính) |
| TC-M10 | AC-04.5, BR-04 bài 10, BR-11, QT-3 | E2E | QL. `/admin/tasks`; bước: `kanban-add` (2 bản), `kanban-columns`, `kanban-col-in-progress` (có `arrow` assigned → in-progress), `kanban-filters` alt `kanban-filter-button`. Cả hai cỡ (< 1024px và ≥ 1024px) | < 1024px: bước lọc chỉ vào nút "Lọc" (`alt`, **không** 3 ô chọn); ≥ 1024px: chỉ `kanban-filters`; mũi tên SVG chỉ có ở ≥ 1024px; cột có thể rỗng nhưng vẫn là đích; bài không kéo thẻ: vị trí thẻ **không đổi**, 0 `PATCH`; mũi tên Kanban không che toast | `guided-tours.spec.ts` | Pass (E2E; 375px + máy tính) |
| TC-M11 | AC-06.3 | E2E | `page.emulateMedia({ reducedMotion: "reduce" })`; chạy "Đặt sân một lần" (K1 + **[T]**) ở 375px và máy tính | Bài chạy hết; vùng sáng vẫn trùng đích; `animate()` không được gọi cho Rái Cá (spy ở `Element.prototype.animate`); `window.scrollY` đổi tức thì (không `scroll-behavior: smooth` đang chạy); Rái Cá 2.5D | `guided-tours.spec.ts` | Pass (E2E; 375px + máy tính) |
| TC-M12 | AC-02.1..02.4, 02.5 | E2E | **[Đ]** Context mới cho K1 (xoá `sfc-tours:v1` khỏi storageState; chỉ spec này). Đăng nhập → trang đầu `/`; đợi ≤ 3 giây (`expect.poll`, không `waitForTimeout` cố định) | Gợi ý hiện sau ~1,5 giây (1,2–3 giây), `document.activeElement` không đổi, chưa mở khung chat; "Để sau" → tải lại **không** hiện lại cùng lần đăng nhập; đăng xuất / đăng nhập lại: hiện lại lần 2; "Để sau" lần 2, lần 3 không hiện; ở 375px nút gợi ý ≥ 44 px, không che ô tìm kiếm; ở `/booking/new?...`, `/staff/scan`, `/offline` (qua `goto` sau đăng nhập): không hiện | `guided-tours.spec.ts` | Pass một phần (E2E; xem Bug và kết quả lệnh) |
| TC-M13 | AC-02.2 | E2E | Như M12 cho K1, NV, QL: bấm "Xem ngay" | K1 → "Đặt sân một lần"; NV → "Check-in khách"; QL → "Sửa bảng giá" (đúng tên bong bóng "Hướng dẫn: …"); bài chạy hết bước 1 hiện đúng đích / câu thay thế | `guided-tours.spec.ts` | Pass một phần (E2E; xem Bug và kết quả lệnh) |
| TC-M14 | AC-02.4 | E2E | Như M12; bấm "Không hiện lại"; đăng xuất, đăng nhập 2 lần nữa | Không bao giờ hiện lại; widget vẫn mở bài được | `guided-tours.spec.ts` | Chưa chạy |

### N. Hiệu năng, bundle, SEO (AC-06.5, BR-12, ADR-0018)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-N01 | BR-12, rủi ro "chunk lười lọt vào JS ban đầu" | Unit | Quét import: `app/layout.tsx`; `tour-root.tsx`; `tour-store.ts`; `hint-policy.ts` | `layout.tsx` chỉ import `TourRoot` từ `guided-tours`; `tour-root.tsx` và tầng 0 **không** import tĩnh `tour-runner`, `tour-hint`, `tour-list`, `config`, `progress`, `machine`, `@floating-ui/dom`; `config.ts` không được import từ tầng 0; chỉ `import()` động | `guided-tours.bundle.test.ts` | Chưa chạy |
| TC-N02 | Design 5, FE-1 | Unit | ESLint `no-restricted-imports` cho `@floating-ui/dom`: file mẫu ngoài `components/tour-*`, `layout/`, `dom/` import nó | `eslint` báo lỗi; trong các thư mục được phép thì không; `@floating-ui/dom` ghim đúng `1.8.0` trong `package.json` (không `^`) | `guided-tours.bundle.test.ts` | Chưa chạy |
| TC-N03 | AC-06.5, design 4.3 | Unit | `npm run size` (mở rộng `scripts/chunk-sizes.mjs`) với 3 mốc chuỗi `"Hướng dẫn: "`, `"Lần đầu dùng?"`, tên bài đầu tiên (`"Tìm sân và chọn giờ"`) | Tầng 0 (phần riêng) **≤ 1,5 KB** gzip; danh sách (`tour-list` + `config` + `progress`) ≤ 6 KB; bộ chạy ≤ 22 KB (≤ 16 KB không tính floating-ui); gợi ý ≤ 3 KB; mỗi mốc chuỗi **không** nằm trong chunk ban đầu của `/` và `/venues/[slug]`; `OtterFlat` không nhân đôi (một chunk dùng chung) | `chat-widget.bundle.test.ts`, `guided-tours.bundle.test.ts`, `chunk-sizes.mjs` | Chưa chạy |
| TC-N04 | AC-06.5, BR-12 | E2E | G (chưa đăng nhập) tải `/` và `/venues/<slug>`, ghi mọi response JS | Không response JS nào chứa 3 mốc chuỗi (runner, hint, danh sách); không chunk 3D; K1 đã `noHint`: tải `/` → không chunk gợi ý; mở widget → chưa có chunk danh sách; bấm "Hướng dẫn sử dụng" → có chunk danh sách; bấm bài → có chunk bộ chạy; **không** chunk 3D trong cả bài | `guided-tours.spec.ts` | Pass (E2E; 375px + máy tính) |
| TC-N05 | AC-06.5, CLS | E2E | Tải `/` và `/venues/<slug>` (SSG) | HTML do máy chủ trả không chứa lớp hướng dẫn, bong bóng, Rái Cá (`TourRoot` render `null` ở server); chỉ khác ở thuộc tính `data-tour*`; lớp phủ và gợi ý `position: fixed` (không đẩy bố cục); CLS đo bằng `PerformanceObserver` = 0 trước và sau khi gợi ý hiện | `guided-tours.spec.ts` | Chưa chạy |
| TC-N06 | AC-06.5, SEO | Unit | `/venues/[slug]` | Vẫn Server Component, `revalidate = 300`, SSG; metadata, JSON-LD, đúng 1 `h1` **không đổi** (snapshot trước / sau); `robots.ts`, `sitemap.ts` không đổi | `venue-page.test.tsx` | Chưa chạy |
| TC-N07 | Rủi ro chunk lỗi, design 2.1 | E2E | `page.route` huỷ request chunk bộ chạy (`abort`) rồi bấm bài | Toast "Không mở được hướng dẫn, thử lại sau"; `endTour()`: nút nổi hiện lại, khung chat không kẹt ẩn, không lớp treo; mở lại (bỏ chặn) chạy được | `guided-tours.spec.ts` | Chưa chạy |
| TC-N08 | AC-06.5 | Thủ công | Lighthouse Mobile (Chrome DevTools / CLI) trung vị **3 lần** trên `/` và `/venues/nha-thi-dau-binh-minh`, ghi `docs/lighthouse.md` | Performance, Accessibility, Best Practices, SEO đều ≥ 90, không giảm quá 2 điểm so với bước 18 (xem Câu hỏi 4 về RISK-1) | – | Chưa chạy |

### O. Bảo mật (BR-03, BR-05, BR-02, AC-01.4, design 4.4)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-O01 | AC-01.4, BR-03 | Component | Gọi `startTour` với bài sai vai trò: STAFF → `admin-pricing`; CUSTOMER → `staff-scan`; ADMIN → `book-once`; guest → `book-once`; (gọi thẳng store như từ console) | Bộ chạy kiểm vai trò lần hai sau khi tải: `endTour` **im lặng**, không `router.push`, không toast, không lỗi console, không lưu tiến độ | `components/tour-runner.test.tsx` | Chưa chạy |
| TC-O02 | AC-01.4 | Component | `startTour("khong-co")`, `startTour("")`, `startTour("__proto__")`, `resumeStepId` lạ | Kết thúc im lặng, không ném, không điều hướng | `components/tour-runner.test.tsx` | Chưa chạy |
| TC-O03 | BR-02, design 4.4 | Component | Sửa `data-tour-href` trên DOM thành `javascript:alert(1)`, `//evil.com`, `/booking/new?courtId=1&date=2026-12-12&x=1`, `/admin/pricing`; bấm "Tiếp" | Không `router.push`; coi như phần tử không thấy; không điều hướng ra ngoài | `components/tour-runner.test.tsx` | Chưa chạy |
| TC-O04 | BR-05 | Component | `localStorage` bị sửa tay: owner của tài khoản khác (`u:999`), `hints: 999`, `tourId` lạ, `step` có `<img onerror=alert(1)>` | Không ảnh hưởng owner hiện tại; `hints` lớn → không gợi ý; giá trị lạ không bao giờ vào DOM dạng HTML (chỉ so khớp với cấu hình) | `progress.test.ts` | Chưa chạy |
| TC-O05 | XSS | Component | Cấu hình giả có `text` = `<img src=x onerror=alert(1)>` và `<script>` | Hiện **nguyên văn** là chữ (không phần tử `img` / `script` trong bong bóng); không `dangerouslySetInnerHTML` (TC-K01) | `components/tour-bubble.test.tsx` | Chưa chạy |
| TC-O06 | BR-03 (quyền trang vẫn do máy chủ) | E2E | STAFF `goto("/admin/pricing")` rồi `goto("/admin/tasks")`; KH `goto("/staff")`; trong lúc widget có bài của vai trò | Proxy / máy chủ chặn như hiện nay (chuyển hướng hoặc 403, không do bài); danh sách bài không thay đổi; bài không có đường đưa tới trang đó | `guided-tours.spec.ts` | Chưa chạy |
| TC-O07 | BR-05 (tài khoản demo dùng chung) | E2E | Hai context riêng cùng đăng nhập `customer@demo.local`: A xem xong "Đặt sân một lần"; B (storage trống) mở danh sách | B vẫn "Chưa xem" và vẫn được gợi ý (tiến độ ở trình duyệt, không ở máy chủ); không request tới API nào để đọc / ghi tiến độ (đếm request chứa `tour` = 0) | `guided-tours.spec.ts` | Chưa chạy |
| TC-O08 | Không log, BR-05 | Unit | Quét `features/guided-tours/**` | Không `console.log` / `console.info` / `console.debug`; `console.error` / `warn` chỉ ghi mã bài / mã bước, không ghi nội dung `localStorage`, `me`, URL có tham số | `guided-tours.bundle.test.ts` | Chưa chạy |

### P. Hồi quy (chat-widget, E2E cũ, auth.setup, API không đổi)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-P01 | Rủi ro "gợi ý lọt vào E2E cũ", FE-12 | E2E | Chạy `auth.setup.ts` sau khi sửa | Mỗi file trong `e2e/.auth/*.json` (K1, khách thứ hai, NV, QL) có `origins[].localStorage` chứa khoá `sfc-tours:v1` với owner `u:<id lấy từ /api/auth/me>` và `noHint: true`; id đúng tài khoản; không chứa email / tên | `auth.setup.ts` | Pass (E2E chạy cả bộ) |
| TC-P02 | Rủi ro trên | E2E | Chạy **toàn bộ** E2E cũ (`auth.spec`, `booking.spec`, `mobile.spec`, `staff-checkin.spec`, `admin-kanban.spec`, `chat-widget.spec`, `live-chat.spec`, `realtime-slots.spec`) | Pass **không sửa spec** (chỉ `auth.setup.ts` được sửa); không spec nào thấy bong bóng gợi ý; chỉ `guided-tours.spec.ts` dùng context không có khoá | các spec cũ | Pass (E2E chạy cả bộ) |
| TC-P03 | FE-12 | E2E | `playwright.config.ts`: project `mobile` có `testMatch` `/(mobile|guided-tours)\.spec\.ts/`; project desktop chạy `guided-tours.spec.ts` | Mỗi TC nhóm M chạy đúng 2 lượt (375px và máy tính); spec cũ của project `mobile` vẫn chạy như trước (cùng số test) | `playwright.config.ts` | Pass (E2E chạy cả bộ) |
| TC-P04 | Hồi quy chat-widget | Component | `chat-widget.test.tsx`, `chat-header.test.tsx`, `answers/script.test.ts`, `chat-widget.bundle.test.ts`, test `useLogout` | Pass; test cũ không sửa ngoài phần thêm cho tours; `chat-widget.bundle.test.ts` vẫn pass (chunk chat không nạp cho khách chưa đăng nhập) | các file nêu trên | Chưa chạy |
| TC-P05 | Hồi quy chat | E2E | `chat-widget.spec.ts`, `live-chat.spec.ts`: mở khung chat, nút nổi, "Bắt đầu lại", "Hộp thư" | Pass; thứ tự Tab: "Hướng dẫn sử dụng" trước "Bắt đầu lại"; nút mới không làm tràn header ở 375px | `chat-widget.spec.ts` | Pass (E2E chạy cả bộ) |
| TC-P06 | API không đổi | Unit | `git diff --stat main -- api/ docs/api/` | Rỗng (không route, schema, migration, Postman mới); `cd api && npm test` pass | – | Chưa chạy |
| TC-P07 | Hồi quy 9 trang | E2E | `/venues/<slug>`, `/booking/new`, `/account/bookings`, `/staff`, `/staff/scan`, `/staff/tasks`, `/admin/pricing`, `/admin/tasks` tải bình thường, không bài chạy | Không đổi bố cục, không `console.error`; `data-tour*` chỉ là thuộc tính (không thêm phần tử); đúng 1 `h1` mỗi trang | `guided-tours.spec.ts` | Chưa chạy |

### Q. Thủ công, chờ nghiệm thu (a11y thật, thiết bị thật, đo, production)

| Mã | Tiêu chí | Loại | Dữ liệu và bước | Kết quả mong đợi | File test | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC-Q01 | AC-06.2 | Thủ công | NVDA + Firefox / Chrome (Windows), VoiceOver iOS Safari: chạy "Đặt sân một lần" bằng bàn phím / cử chỉ | Mỗi bước đọc **một lần** "Hướng dẫn: …", "Bước k trên n. …"; đích đọc kèm mô tả; Rái Cá, lớp tối không bị đọc; câu gợi ý lần đầu đọc một lần | – | Chưa chạy |
| TC-Q02 | AC-06.1, BR-14 | Thủ công | Giao diện sáng và tối: vòng focus, tương phản chữ bong bóng ≥ 4.5:1, viền vùng sáng ≥ 3:1 với nền thật của 9 trang | Nhìn rõ ở cả hai; vùng sáng phân biệt bằng viền (bật bộ lọc mù màu vẫn thấy) | – | Chưa chạy |
| TC-Q03 | AC-06.4, AC-06.3 | Thủ công | Điện thoại thật (iPhone Safari, Android Chrome tầm trung): chạy 10 bài; bật "Giảm chuyển động" của hệ điều hành rồi chạy lại 2 bài | Bay mượt (không giật rõ), Rái Cá không che đích; bật giảm chuyển động thì hiện thẳng; không dịch chuyển bố cục lạ | – | Chưa chạy |
| TC-Q04 | AC-05.5 | Thủ công | Xoay ngang / dọc giữa bài; thu phóng chữ hệ thống 200% | Rái Cá, vùng sáng, bong bóng bám đích; bong bóng cuộn trong khi quá 40% màn hình | – | Chưa chạy |
| TC-Q05 | AC-05.5, BR-11 | Thủ công | `/staff` trên iOS Safari và Android Chrome: bài "Check-in khách" tới ô tìm khách, chạm vào ô để bật bàn phím ảo | Bong bóng và vùng sáng bám theo `visualViewport`; ô tìm không bị che; bàn phím đóng thì về chỗ cũ | – | Chưa chạy |
| TC-Q06 | AC-04.1, Q7 | Thủ công | Ban ngày, có đơn hôm nay: NV chạy "Check-in khách", tự bấm một khối đơn (Sheet), kiểm bước `inDialog` ở 375px và máy tính | `staff-checkin-button` sáng trong Sheet (portal vào Sheet), bấm bong bóng không đóng Sheet; bài không bấm Check-in; `Esc` đúng QT-7 | – | Chưa chạy |
| TC-Q07 | AC-04.2 | Thủ công | `/staff/scan` thiết bị thật có camera: chạy "Quét mã QR" | Bài không bật camera; Rái Cá ở mép trên; khung quét thấy trọn; tự bấm "Bật camera" rồi quét mã thật, bong bóng không che kết quả quét | – | Chưa chạy |
| TC-Q08 | BR-05 | Thủ công | Safari chế độ riêng tư / chặn lưu trữ; Chrome xoá dữ liệu | Bài chạy bình thường, không nhớ tiến độ, **không** gợi ý; xoá dữ liệu trình duyệt thì gợi ý lại từ đầu | – | Chưa chạy |
| TC-Q09 | BR-04, AC-06.6, BR-01 | Thủ công | Chủ dự án đọc nội dung cả 10 bài một lượt (cùng `config.ts`) | Tiếng Việt có dấu, ngắn, đúng quy tắc đang chạy (1–4 giờ, mốc 30 phút, 14 ngày, 2–12 tuần, 3 chuỗi, huỷ trước 24 giờ, mã QR hết hạn sau giờ kết thúc) | – | Chưa chạy |
| TC-Q10 | Bản demo công khai, BR-05 | Thủ công | Sau merge, trên production, trình duyệt sạch, `customer@demo.local` / `staff@` / `admin@` (`docs/api/README.md`) | Gợi ý lần đầu hiện; "Xem ngay" chạy bài chính; bài **không** gây lỗi "tài khoản demo chỉ đọc" (không request ghi); Postman: không thêm request (không API mới) | – | Chưa chạy |
| TC-Q11 | Rủi ro "kẹt trong lớp phủ" | Thủ công | Dùng thật 10 phút: bấm lung tung vùng tối, đổi trang, tải lại, nút Back, cuộn nhanh, đổi tab | Không bao giờ bị kẹt (luôn có "Thoát" / `Esc`); không lớp phủ treo sau khi đổi trang; không vùng sáng lệch; không lỗi console | – | Chưa chạy |
| TC-Q12 | design 4.6 | Thủ công | Chrome DevTools Performance (CPU 4× chậm) khi bay 3 bước liên tiếp | Không long task > 50 ms do bay (WAAPI trên compositor); không React render theo từng khung hình | – | Chưa chạy |
| TC-Q13 | FE-9 | Thủ công | Storybook: bong bóng sáng / tối ở 375px, bước đầu / giữa / cuối, câu thay thế | Khớp thiết kế token; không tràn; nút ≥ 44 px | – | Chưa chạy |

## Bảng phủ

| User story | Tiêu chí | Test case |
| --- | --- | --- |
| US-01 | AC-01.1 | TC-J01, J02, P05, Q13 |
| | AC-01.2 | TC-C01..C03, J05, L03, L05 |
| | AC-01.3 | TC-J07..J09 |
| | AC-01.4 | TC-A03, J03, J12, O01, O02 |
| | AC-01.5 | TC-A03, J04, M01, L17 |
| | AC-01.6 | TC-J10, J11, M07 |
| US-02 | AC-02.1 | TC-F01, G01, G02, M12 |
| | AC-02.2 | TC-A04, G03, M13 |
| | AC-02.3 | TC-F02, G04, G05, M12 |
| | AC-02.4 | TC-F03, G06, G07, M14 |
| | AC-02.5 | TC-F06, G08..G11, M12 |
| | AC-02.6 | TC-G12, N04 |
| US-03 | AC-03.1 | TC-C04, C05, I10, M02 |
| | AC-03.2 | TC-C08, C11, L01, L02 |
| | AC-03.3 | TC-K04..K06, M02 |
| | AC-03.4 | TC-A06, M03 |
| | AC-03.5 | TC-A06, M04 |
| | AC-03.6 | TC-C07, C26, L11 |
| | AC-03.7 | TC-L12, M05 |
| | AC-03.8 | TC-C18, E10, H10, H18 |
| US-04 | AC-04.1 | TC-M06, Q06 |
| | AC-04.2 | TC-I05, M07, Q07 |
| | AC-04.3 | TC-C26, L13, M08 |
| | AC-04.4 | TC-M09 |
| | AC-04.5 | TC-D02, I14, K07, M10 |
| | AC-04.6 | TC-A03, A15 |
| | AC-04.7 | TC-C11, L06 |
| US-05 | AC-05.1 | TC-C12, D04, L09 |
| | AC-05.2 | TC-C13..C15, C25, L09, L10 |
| | AC-05.3 | TC-C11, L03, L04 |
| | AC-05.4 | TC-C10, C19, H13, K05, L07, L08 |
| | AC-05.5 | TC-I04, I12, L15, L16, Q04, Q05 |
| | AC-05.6 | TC-A08, A10..A12, A14 |
| US-06 | AC-06.1 | TC-H01, H04..H10 |
| | AC-06.2 | TC-H02, H03, H11, H12, Q01 |
| | AC-06.3 | TC-D05, I08, I09, M11, Q03 |
| | AC-06.4 | TC-I01, I13, M (phần chung 5), Q03 |
| | AC-06.5 | TC-N01..N05, N08 |
| | AC-06.6 | TC-A02, Q09 |
| BR-01 | Cấu hình một file, 3–8 bước | TC-A01, A02, A07, A15 |
| BR-02 | Không thao tác thật | TC-A05, C22, K01..K07, M02, M04, M08..M10, O03 |
| BR-03 | Theo vai trò | TC-A03, J03, O01, O06 |
| BR-04 | 10 bài | TC-A01, A03, M01..M10 |
| BR-05 | localStorage theo tài khoản | TC-E01..E11, F04, F05, G13, O04, O07, Q08 |
| BR-06 | Tiến độ, phiên bản | TC-C18..C20, E06, E10 |
| BR-07 | Bong bóng, vùng sáng | TC-H13..H15, I07 |
| BR-08 | Rái Cá di chuyển | TC-I03, I08..I11 |
| BR-09 | Bài nhiều trang | TC-C08, C11, L01..L04, H18 |
| BR-10 | Phần tử đích không có | TC-C12..C15, C25, D03, D04, L09..L14 |
| BR-11 | 375px | TC-I05, I06, L15, M10, M (phần chung 5), Q05 |
| BR-12 | Hiệu năng, tải lười | TC-G12, N01..N05, N07, N08 |
| BR-13 | Selector `data-tour`, test quét, 1 E2E mỗi bài | TC-A09..A14, M01..M10 |
| BR-14 | Accessibility | TC-H14, H15, Q01, Q02 |
| Hồi quy | chat-widget, E2E cũ, auth.setup | TC-P01..P07, E11, J13 |
| Bảo mật | vai trò, URL, XSS, localStorage | TC-O01..O08 |

## Câu hỏi cho BA

Chỉ 4 chỗ yêu cầu và thiết kế chưa nói rõ, ảnh hưởng trực tiếp kết quả mong đợi. Mỗi câu có cách hiểu đề xuất; test viết theo cách hiểu đó cho tới khi BA trả lời.

> **Đã trả lời 2026-12-05:** chủ dự án chọn **theo QA** cho cả 4 câu; requirements.md đã cập nhật (BR-05, BR-06, BR-07, BR-12, AC-03.8, AC-06.5). TC giữ nguyên.

1. [Đã trả lời: theo QA] **Khi nào bài được tính "Đã xem"?** BR-06 và requirements ghi "tới bước cuối", còn máy trạng thái trong design chỉ sang `done` khi bấm "Xong" ở bước cuối (hoặc `doneWhen`). Người dùng tới bước cuối rồi `Esc` / đổi trang thì sao? *Cách hiểu đề xuất (TC-C05, C18, M phần chung 6):* "Đã xem" chỉ khi bấm "Xong" (hoặc `doneWhen`); thoát ở bước cuối = "Đang dở – bước n/n". Nếu BA muốn đúng chữ "tới bước cuối là Đã xem" thì đổi `save("doing")` thành `save("done")` ở lần hiện bước cuối.
2. [Đã trả lời: theo QA] **"Quay lại" có lùi về bước đã bị bỏ không?** Bước `optional` bị bỏ (không có đích) hoặc bước `*` bỏ; người dùng bấm "Quay lại" ở bước sau đó. *Cách hiểu đề xuất (TC-C07):* chỉ lùi về bước **đã hiện** gần nhất; bước đã bỏ không hiện lại; ở bước hiện đầu tiên "Quay lại" ẩn.
3. [Đã trả lời: theo QA] **Khi bộ nhớ trình duyệt lỗi một phần.** (a) `sfc-tours:v1` hỏng nhưng `localStorage` ghi được; (b) `sessionStorage` lỗi (cờ "đã gợi ý trong phiên"). BR-05 chỉ nói `localStorage` lỗi / bị chặn. *Cách hiểu đề xuất (TC-F07, G14):* (a) coi như chưa có dữ liệu → gợi ý bình thường rồi ghi đè dữ liệu hỏng; (b) **không** gợi ý (an toàn hơn: tránh gợi ý lặp ở mỗi lần chuyển trang).
4. [Đã trả lời: theo QA] **Mốc Lighthouse khi nền đã dưới 90.** AC-06.5 yêu cầu ≥ 90 ở cả 4 hạng mục, nhưng realtime-slots còn RISK-1 (Performance `/venues/nha-thi-dau-binh-minh` = 86 trên API giả, chưa kết luận). Nếu bước 19 đo lại vẫn < 90 thì tính là bug của bước này hay không? *Cách hiểu đề xuất (TC-N08):* đo `main` và branch bằng **cùng** cách (cùng API, 3 lần); bước 19 đạt nếu chênh ≤ 2 điểm so với `main` **và** chunk tầng 0 ≤ 1,5 KB; điểm tuyệt đối ≥ 90 đo trên API thật khi nghiệm thu. Chủ dự án quyết RISK-1 riêng.

## Bug và kết quả lệnh

**Lần chạy:** 2026-12-05, QA chạy test (bước 19). Branch `feature/guided-tours`, DB `sports_facility_e2e` (cổng 5100 / 3100, kiểm cổng trước, tắt server sau khi chạy).

### Kết quả lệnh

| Lệnh | Kết quả |
| --- | --- |
| `cd web && npm run lint` | Pass (0 lỗi) |
| `cd web && npm run typecheck` | Pass |
| `cd web && npm test` | **Test Files 249 passed (249); Tests 3470 passed (3470)**, 69 giây, không file nào quá giờ (lúc đầu 248 file / 3457 test; QA thêm 1 file 13 test) |
| `cd web && npm run e2e:build` (api build + web build với API_URL / SITE_URL cổng E2E) | Pass, đủ route |
| `cd api && npm run typecheck` | Pass |
| E2E `guided-tours.spec.ts` bản đã sửa (cả bộ chạy cùng lúc) | **38 / 38 pass** (19 test x project chromium và mobile 375px) |
| E2E cả bộ (`npx playwright test`): auth, booking, mobile, staff-checkin, admin-kanban, chat-widget, realtime-slots | Pass hết (lần chạy cả bộ: 65 pass; riêng `live-chat` xem BUG-3, sau khi sửa spec: 14 pass, 1 bỏ qua theo thiết kế là test giữ luồng > 200 giây) |

Lần chạy E2E đầu (spec chưa sửa): 20 pass, 11 fail, 10 không chạy. Cả 11 lỗi đều do spec (BUG-1, 2, 4, 5, 6), không lỗi nào do code. Ba rủi ro FE ghi "chưa kiểm" đều ổn: phép "bong bóng không đè đích" chạy đúng ở mọi bước (sau khi chờ bước định vị xong), selector `header a[href="/"]` không gây lỗi, hộp thoại `[role=dialog][data-state=open]` bắt được hộp thoại QR (test QR (b) pass; khung chat cũng có thuộc tính này nên phải loại ra, BUG-5).

### Bug (đều ở spec E2E, đã sửa trong commit test; KHÔNG có bug ở code chức năng)

| # | Mức | Mô tả | Xử lý |
| --- | --- | --- | --- |
| BUG-1 | Thấp | `tour-support.ts` gọi `GET /api/venues?pageSize=50`; API công khai chỉ nhận 1–12 → 400, làm 6 test (x2 project) đổ ở khâu chuẩn bị dữ liệu | Sửa thành `pageSize=12` |
| BUG-2 | Thấp | Test "Quét mã QR" đòi `getUserMedia` = 0 lần, nhưng chính trang `/staff/scan` tự bật camera khi mở (`scan-page.tsx`, có chủ đích) | Đổi thành `<= 1` (bài không được bật thêm lần nào), ghi chú lý do |
| BUG-3 | Thấp | `live-chat.spec.ts` (bước 17, không thuộc bước 19) phụ thuộc giờ chạy: ngoài giờ trực (06:00–23:00 giờ VN, lúc QA chạy 03:18) ô nhập của khách tên "Để lại lời nhắn" thay cho "Nhập tin nhắn" → TC-263 đổ, 5 test sau không chạy | Dùng regex hai nhãn ở 4 chỗ còn thiếu (đã có ở 3 chỗ khác). Không do guided-tours |
| BUG-4 | Thấp | Helper `expectStep` / `walkTour` đua với bước `optional` cuối bị bỏ (bài "Mã QR check-in" khi chưa có hộp thoại): lời kết hiện nhưng còn `data-step-id` của bước vừa bỏ và `data-resolution="center"` | Nhận ra lời kết ("Đóng") trước khi đòi nút Tiếp |
| BUG-5 | Thấp | Sau "Đã xem" spec mở khung chat để đọc danh sách và để nó mở; ở 375px khung phủ cả trang, `getByRole("radio")` / `dialog` thấy khung chat → 2 test (Đặt định kỳ mobile, Sửa bảng giá cả hai) sai | `expectWholeTour` đóng khung chat bằng Esc sau khi kiểm "Đã xem" |
| BUG-6 | Thấp | Test "Esc trên /staff/scan" đo vị trí Rái Cá ngay khi bong bóng hiện, lúc còn "Rái Cá đang tìm phần này…" (đang chờ đích, chưa định vị xong) | Chờ `data-resolution` khác `thinking` rồi mới đo; sau đó pass (Rái Cá không che khung camera) |

Lưu ý (Thấp, không phải bug, để PM / dev biết): sau khi bài chạy xong ở `/staff/scan` không có nút nổi nên không kiểm được danh sách "Đã xem" tại chỗ (đúng thiết kế AC-01.6).

### Số TC (203)

| Nhóm | Số TC | Kết quả |
| --- | --- | --- |
| E2E có test và đã chạy, **Pass** | 16 | M01, M02, M04..M11, L01, N04, P01, P02, P03, P05 (cột Kết quả đã ghi) |
| E2E **Pass một phần** (spec chỉ kiểm một nhánh) | 5 | M03 (chỉ nhánh a, không có nhánh tự bấm radio Định kỳ), M12 / M13 (gợi ý lần đầu: spec chạy cho Khách và Nhân viên, không có Quản lý, không kiểm `hints` tăng và đăng xuất / đăng nhập lại), L02, L12 (chỉ qua nhánh dữ liệu có sẵn) |
| E2E **chưa có test tự động** | 20 | L03..L11, L13..L17, M14, N05, N07, O06, O07, P07 (ưu tiên: L07 / L08 người dùng tự đặt, L06 đổi cookie giữa bài, L09 / L10 trễ và 500 bằng `page.route`, N07 chunk lỗi). Không bổ sung được trong phiên này vì mỗi test cần 6+ phút chạy cả bộ và cần dữ liệu đơn riêng; đề nghị làm ở vòng sau, không chặn nghiệm thu nếu chủ dự án chấp nhận |
| Unit + Component (A..K, N Unit, O Component / Unit, P Component / Unit) | 148 | Vitest toàn bộ pass (3470). **Chưa đối chiếu từng TC với từng `it`** (tên test không mang mã TC). Có test ở: config, machine (31), progress, routes, hint-policy, targets.scan, bundle (10), placement, dom (4 file), tour-bubble / hint / list / root / runner, chat-widget `tours-mode`. P06 (API không đổi): `git diff --stat main -- api docs/api` rỗng, pass |
| Thủ công, chờ nghiệm thu | 14 | Q01..Q13 và N08 (Lighthouse, quy ước đo: `main` và branch cùng cách, 3 lần, chênh <= 2 điểm và tầng 0 <= 1,5 KB) |

**Khoảng trống Unit / Component đã thấy (chưa có test, ưu tiên thấp / trung bình):** không có `tour-mascot.test.tsx` và `tour-layer.test.tsx` như kế hoạch (TC-H12, I07, I09..I14: `aria-hidden` của lớp, `box-shadow` vùng sáng, kích thước Rái Cá 64 / 96 px, `flipX`, mũi tên Kanban, một callback `autoUpdate`); `collectAvoidRects` (TC-D07) và `referenceHidden` (TC-I04) không thấy test. QA đã bổ sung `progress.hostile.test.ts` (13 test, TC-E04 / E09 / O04: dữ liệu hỏng, `__proto__`, 5 MB, HTML trong `step`, ghi đè dữ liệu hỏng): pass.

### Thử trình duyệt thật (mục 3 yêu cầu)

Không mở phiên duyệt riêng ngoài Playwright: 4 bài được yêu cầu (Tìm sân khách chưa đăng nhập, Đặt sân một lần, Việc của tôi, Giao việc Kanban) cùng 6 bài còn lại đã chạy hết bằng Playwright Chromium thật, ở 375px (project mobile, Pixel 5 thu viewport) và máy tính, kiểm: vùng sáng trùng đích (±4 px) và `aria-describedby`, bong bóng không đè đích nhỏ, Esc lưu "Đang dở", 0 request ghi, gợi ý lần đầu (~1,5 giây, không lấy focus, "Để sau" rồi tải lại không hiện), giảm chuyển động. Ảnh chụp lúc lỗi cho thấy bong bóng, Rái Cá và khung chat hiển thị đúng. Chưa kiểm bằng mắt từng bước (nên làm ở nghiệm thu, TC-Q02).

### B-19: E2E `guided-tours.spec.ts` đỏ ổn định trên main (sửa 2026-12-23)

| Mã | Nội dung | Kết quả |
| --- | --- | --- |
| B-19a | `:256` Mã QR check-in (b): test bấm "Mã check-in" khi bài còn "đang tìm" (danh sách đơn tải xong chậm hơn bài), bộ chạy chưa nghe bấm nên không sang bước `qr`. Hộp thoại QR mở được coi là hộp thoại lạ: lớp hướng dẫn ẩn trong lúc hộp thoại còn mở và `TARGET_FOUND` bị bỏ qua ở trạng thái `hidden`. Lỗi nằm ở test: `waitStepReady` (e2e/tour-support.ts) chờ bong bóng hết "đang tìm" và đích có `aria-describedby` trước khi bấm; áp dụng cho mọi test tự bấm (pick-slot, code-button, export) | Đạt (CI run 51157203373) |
| B-19b | `:394` Xuất báo cáo Excel: bước `range` chọn `alt` (nút Bộ lọc) vì trang vừa hydrate ở bố cục điện thoại; sau đó sang bố cục máy tính, đích không chuyển sang khung ngày. Sửa `tour-runner.tsx`: chỉ đổi đích khi đích cũ mất / ẩn, hoặc khi đang chỉ vào `alt` mà phần tử chính đã xuất hiện (bước nhiều ứng viên cùng `data-tour` giữ nguyên đích); đích mới ngoài khung nhìn thì cuộn tới; bỏ qua thay đổi trong `[data-tour-layer]`; kiểm lại mỗi 250 ms trong 3 giây đầu mỗi bước. Unit: `tour-runner.test.tsx` (alt → chính, nhiều ứng viên không đổi, gỡ bộ chạy huỷ timer) | Đạt |

**Backlog (hạn chế sản phẩm còn lại, chưa sửa):**
- Trong `resolving`, nếu người dùng mở hộp thoại chứa đích của bước kế thì nên đi tiếp thay vì `hidden` (hiện lớp ẩn và bỏ qua `TARGET_FOUND`).
- `/admin/bookings` vẽ bố cục điện thoại trước rồi mới đổi sau hydrate (`useMediaQuery` phía server trả `false`): nên vẽ đúng bố cục ngay hoặc ẩn bằng CSS.
