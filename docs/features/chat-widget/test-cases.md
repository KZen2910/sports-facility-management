# Test case: Widget chat và linh vật Rái Cá

- **Slug:** `chat-widget`
- **Yêu cầu:** [requirements.md](requirements.md) (đã duyệt 2026-11-29, Q1–Q5 theo đề xuất) · **Thiết kế:** [design.md](design.md) (đã duyệt 2026-11-29, QT-1..3 theo đề xuất; [ADR-0016](../../adr/0016-widget-chat-tai-theo-tang-linh-vat-va-nguon-tra-loi-thay-duoc.md))
- **Phạm vi:** chỉ frontend (`web/`). Không có API mới, không đổi database, không có test API, không E2E (để bước 16).
- **Lần chạy gần nhất:** 2026-11-29 (QA chạy test): lint, tsc, 2822 test (192 file), build pass; 138 TC Pass, 1 Fail (TC-019), 45 TC thủ công chờ nghiệm thu (đã kiểm sơ bộ một phần bằng Chromium headless, xem cuối file)

## Quy ước

**Loại test** (ghi đầu cột "Tự động?"):

| Loại | Ý nghĩa | File dự kiến (trong `web/src/`) |
| --- | --- | --- |
| **Unit** | Vitest môi trường `node`, hàm thuần / quét mã nguồn | `lib/text.test.ts`, `features/chat-widget/{links,visibility,history,conversation}.test.ts`, `answers/{match,script,scripted-source}.test.ts`, `mascot/{expression,mascot-machine,render-mode}.test.ts`, `mascot/otter/three/rig.test.ts`, `chat-widget.bundle.test.ts` |
| **Component** | Vitest + Testing Library, `// @vitest-environment jsdom`, `fireEvent`, fake timers; mock `matchMedia`, `usePathname`, `useMe`, `load3D` | `features/chat-widget/components/{chat-launcher,chat-widget,chat-panel,answer-links,chat-input}.test.tsx`, `mascot/mascot-stage.test.tsx`, `mascot/otter/otter-flat.test.tsx`, `features/booking/components/confirm-bar.test.tsx`, `features/tasks/components/board-columns.test.tsx`, hook `useLogout` |
| **Thủ công** | Chrome / Firefox / Safari, DevTools (Network, Performance, Rendering, Sensors), thiết bị thật, NVDA / VoiceOver, axe-core, Lighthouse Mobile; chủ dự án kiểm khi nghiệm thu | – |

**Mã TC:** đánh số riêng, tên test ghi tiền tố `chat-widget TC-0xx`.

**Dữ liệu dùng chung:**
- Người dùng giả (mock `useMe`): **K0** chưa đăng nhập (`role = guest`); **KH** `CUSTOMER` id 5, tên "Nguyễn Văn An"; **KH2** `CUSTOMER` id 6; **NV** `STAFF` id 7, tên "Trần Văn Bình"; **QL** `ADMIN` id 8. Thủ công dùng tài khoản demo trong `docs/api/README.md` (`customer@demo.local`, `khach2@demo.local`, `staff@demo.local`, `admin@demo.local`, mật khẩu `Demo@12345`).
- Ngẫu nhiên "đang nghĩ" tiêm `random` (0 → 400ms, 1 → 800ms); thời gian dùng `vi.useFakeTimers()`.
- Môi trường chọn 3D giả (`env` tiêm vào `chooseRenderMode`): **ENV-OK** = có WebGL2, không reduced-motion, không `saveData`, `hardwareConcurrency = 8`, `deviceMemory = 8`, `sessionStorage` không có cờ.
- Menu khách (7 mục, đúng thứ tự BR-05): Cách đặt sân · Đặt định kỳ · Chính sách huỷ đơn · Mã QR check-in · Giờ mở cửa và giá · Liên hệ · Gặp nhân viên.
- Trang thử: `/venues/nha-thi-dau-binh-minh` (trang chi tiết cụm sân dùng ở các lần đo Lighthouse trước).
- Đo bằng DevTools thủ công: iPhone SE 375 × 667, Pixel 7 412 × 915, laptop 1280 × 800; thiết bị thật nếu có.

## Danh sách test case

### A. Hiển thị nút nổi, trang ẩn, vị trí (US-01, BR-01, BR-02)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-001 | AC-01.1 | `isChatVisible(p)` với `/`, `/venues`, `/venues/nha-thi-dau-binh-minh`, `/account`, `/account/bookings`, `/staff`, `/staff/tasks`, `/admin`, `/admin/tasks`, `/login`, `/register`, `/booking/new` | Tất cả `true` | Unit `visibility.test.ts` | Pass |
| TC-002 | AC-01.6 | `isChatVisible` với `/staff/scan`, `/staff/scan/` (có dấu `/` cuối), `/offline` | Tất cả `false` | Unit `visibility.test.ts` | Pass |
| TC-003 | AC-01.6, BR-02 | Render `ChatWidget` với `usePathname` = `/staff/scan` rồi `/offline` (K0 và NV) | Không có `button` "Mở trò chuyện với Rái Cá", không có phần tử spacer; không lỗi | Component `chat-widget.test.tsx` | Pass |
| TC-004 | AC-01.6 (biên) | `HIDDEN_PATHS` chỉ chứa đúng `/staff/scan` và `/offline` (không ẩn `/login`, `/register`, `/booking/new`, `/admin/tasks` – Q1) | Danh sách đúng, nằm trong một chỗ cấu hình (`config.ts`) | Unit `visibility.test.ts` | Pass |
| TC-005 | AC-01.1 | Render `ChatLauncher` (đóng) | `button` có `aria-label` "Mở trò chuyện với Rái Cá", `aria-expanded="false"`, có `aria-controls`; class kích thước cố định ≥ 48px (56×56); huy hiệu SVG `aria-hidden` | Component `chat-launcher.test.tsx` | Pass |
| TC-006 | AC-01.1 | `/`, `/venues/nha-thi-dau-binh-minh` ở 1280×800 và 375×667 (đăng nhập và chưa): đo nút bằng DevTools | Góc dưới phải, cách mép phải và đáy 16px (trên 375px có `BottomNav` thì nằm trên thanh), vùng bấm ≥ 48×48px, nút không dời khi cuộn | Thủ công | Thủ công – chờ nghiệm thu |
| TC-007 | AC-01.1, AC-06.3 | `renderToString` cây có `ChatWidget` tại `/` | HTML server đã có nút nổi (không chờ client); không có `h1` | Component `chat-widget.test.tsx` | Pass |
| TC-008 | BR-01 | `fabBottomOffset` : K0 ở `/`, CUSTOMER ở `/venues`, NV ở `/staff`; sau đó `/booking`, `/login`, `/register`, `/admin`, vai trò ADMIN; `role = null` (SSR) | Có `BottomNav` thì cộng 3.5rem; các trường hợp BottomNav ẩn thì 0; `role = null` cho kết quả giống `BottomNav` (không lệch hydrate) | Unit `visibility.test.ts` | Pass |
| TC-009 | AC-01.5 | `MobileConfirmBar` mount, thanh dính đáy, `ResizeObserver` mock đổi chiều cao 100 → 160px (khối lỗi hiện); sau đó unmount | `--sfc-bottom-bar` đặt lên `<html>` = chiều cao thanh, cập nhật khi đổi, **xoá** khi unmount | Component `confirm-bar.test.tsx` | Pass |
| TC-010 | AC-01.5 | `/booking/new` 375×812, chọn khung giờ để hiện thanh "Xác nhận đặt"; thử thêm trường hợp có khối lỗi làm thanh cao hơn | Nút nổi nằm hẳn phía trên thanh xác nhận, không che nút nào của thanh; ≥ 1024px nút ở góc dưới phải, không che cột phải | Thủ công | Thủ công – chờ nghiệm thu |
| TC-011 | BR-01 (Kanban) | `board-columns`: kích hoạt `onDragStart`, rồi `onDragEnd`; lặp với `onDragCancel` | `document.documentElement.dataset.dragging` được đặt khi bắt đầu kéo và xoá khi kết thúc / huỷ | Component `board-columns.test.tsx` | Pass |
| TC-012 | BR-01 (Kanban) | `/admin/tasks` và `/staff/tasks` 375px và 1280px: kéo thẻ về góc dưới phải, thả vào cột sát nút | Khi đang kéo nút nổi mờ và không bắt chuột; thả xong hiện lại; thả đúng cột, không bấm nhầm nút nổi | Thủ công | Thủ công – chờ nghiệm thu |
| TC-013 | BR-01 (nội dung cuối trang) | Cuộn xuống cuối `/`, `/venues`, `/admin/bookings` (phân trang), `/account/bookings` ở 375px và 1280px | `ChatSpacer` (`aria-hidden`, cao 72px) làm chân trang / phân trang / nút cuối cuộn lên khỏi nút nổi, không bị che | Thủ công | Thủ công – chờ nghiệm thu |
| TC-014 | BR-01 (z-index) | Mở hộp thoại của trang (vd xác nhận huỷ đơn, Sheet lịch nhân viên) khi nút nổi đang hiện; mở widget ở 375px | Overlay của Dialog / Sheet phủ lên nút nổi; khung chat ở 375px phủ cả `BottomNav` | Thủ công | Thủ công – chờ nghiệm thu |
| TC-015 | AC-06.3 | Mở khung chat (cả hai chế độ) | Không có `h1` trong widget (`queryByRole("heading", { level: 1 })` = null); tên "Rái Cá" không phải `h1` | Component `chat-panel.test.tsx` | Pass |

### B. Mở, đóng, focus, chuyển trang (US-01, US-05, BR-03, BR-09, BR-12)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-016 | AC-01.2 | `matchMedia("(min-width: 640px)")` = true; bấm nút nổi | Có `role="dialog"` tên "Trò chuyện với Rái Cá"; header có tên "Rái Cá" và nút `aria-label` "Đóng trò chuyện"; phần trang phía sau **không** `aria-hidden`, không khoá cuộn | Component `chat-panel.test.tsx` | Pass |
| TC-017 | AC-01.2 | Khung đang mở ở chế độ máy tính; bấm vào vùng ngoài khung (nội dung trang) | Khung **không** đóng (`onInteractOutside` bị chặn); click vào link / nút của trang vẫn hoạt động | Component `chat-panel.test.tsx` | Pass |
| TC-018 | AC-01.2 | 1280×800: mở widget, cuộn trang bằng chuột, bấm một link của trang | Khung ~380×600 phía trên nút, đáy cách nút 8px, trang sau cuộn và bấm bình thường | Thủ công | Thủ công – chờ nghiệm thu |
| TC-019 | AC-01.3 | `matchMedia` = false (< 640px); bấm nút nổi | Chế độ modal: phần còn lại `aria-hidden`, cuộn `body` bị khoá | Component `chat-panel.test.tsx` | Fail (BUG-CW-01: aria-hidden đúng, nhưng cuộn trang phía sau chưa bị khoá khi lăn chuột trên header) |
| TC-020 | AC-01.3 | 375×667: mở widget, bấm Tab / Shift+Tab liên tục qua hết các phần tử | Focus chỉ đi vòng trong khung (không thoát ra nút nổi, `BottomNav`, trang sau); trang sau không cuộn kể cả vuốt trên nền | Thủ công | Thủ công – chờ nghiệm thu |
| TC-021 | AC-01.4 | Mở khung, nhấn `Esc` (focus ở ô nhập có chữ; rồi lặp lại với focus ở menu) | Khung đóng, `document.activeElement` = nút nổi; không mất chữ lịch sử | Component `chat-panel.test.tsx` | Pass |
| TC-022 | AC-01.4 | Mở khung, bấm nút "Đóng trò chuyện" | Khung đóng, focus về nút nổi; `aria-expanded="false"` | Component `chat-panel.test.tsx` | Pass |
| TC-023 | AC-05.1 | Mở khung | `document.activeElement` là ô nhập "Nhập câu hỏi cho Rái Cá" | Component `chat-panel.test.tsx` | Pass |
| TC-024 | AC-01.4 | Hội thoại đã có tin, khung mở; đổi `usePathname` từ `/venues` sang `/venues/nha-thi-dau-binh-minh` (cùng cây React) | Khung vẫn mở, tin còn nguyên, không chào lại, không đóng/mở lại | Component `chat-widget.test.tsx` | Pass |
| TC-025 | AC-01.4 | Thủ công: mở widget, hỏi 1 câu, bấm link của header / thẻ cụm sân để chuyển trang (client-side) | Khung giữ nguyên mở (máy tính), lịch sử còn | Thủ công | Thủ công – chờ nghiệm thu |
| TC-026 | QT-2, BR-09 | Có lịch sử trong `sessionStorage`; mount `ChatWidget` mới (mô phỏng tải lại trang) | Khung **đóng**; không `import()` chunk `chat-panel` khi chưa bấm; bấm mở thì thấy lại tin cũ, không chào lại | Component `chat-widget.test.tsx` | Pass |
| TC-027 | QT-2 | Mở widget, hỏi 1 câu, F5 | Khung đóng sau khi tải lại; Network không có chunk tầng 1 / 3D lúc tải; mở lại thấy lịch sử | Thủ công | Thủ công – chờ nghiệm thu |
| TC-028 | BR-03 (biên) | Mock `matchMedia` ở đúng 640px và 639px; đổi qua lại khi khung đang mở | 640 → chế độ máy tính; 639 → toàn màn hình; đổi ngưỡng khi đang mở thì đóng rồi mở lại ở chế độ mới, **hội thoại giữ nguyên** | Component `chat-panel.test.tsx` | Pass |
| TC-029 | BR-03 (biên) | Điện thoại xoay ngang 667×375 (≥ 640 rộng, cao chỉ 375); mở widget, gõ và gửi câu | Chế độ máy tính, cao `min(600, 100dvh - 96px)` = 279px; vẫn thấy ô nhập và dùng được (xem Câu hỏi 6) | Thủ công | Thủ công – chờ nghiệm thu |
| TC-030 | BR-03 (biên) | Trình duyệt 1280px, thu phóng 200% (= 640 css px) rồi 250% (= 512 css px) | 200% → khung máy tính, 250% → toàn màn hình; không mất ô nhập hay nút đóng, không cuộn ngang | Thủ công | Thủ công – chờ nghiệm thu |
| TC-031 | US-01, BR-12 (4 trạng thái) | Mock `import("./chat-panel")` chậm, rồi reject, rồi "Thử lại" thành công | Đang tải: khung + 2 bong bóng skeleton. Lỗi: "Không mở được khung chat. Kiểm tra kết nối rồi thử lại" + nút Thử lại; bấm Thử lại gọi lại `import()`, thành công thì vào chat. Không hiện lỗi kỹ thuật | Component `chat-widget.test.tsx` | Pass |
| TC-032 | US-01 (biên) | `useMe` đang pending khi mở khung | Hiện skeleton; **không** hiện menu khách rồi nhảy sang menu nhân viên (chờ `useMe` xong mới hiện menu + chào) | Component `chat-panel.test.tsx` | Pass |
| TC-033 | BR-14 (prefetch) | Render nút nổi; `pointerenter`, `focus`, `pointerdown` | `preloadPanel` gọi khi các sự kiện này xảy ra, **không** gọi khi chỉ render | Component `chat-launcher.test.tsx` | Pass |
| TC-034 | US-01 (biên) | Đang đăng nhập, mở widget, đăng xuất ở tab này (hoặc `me` đổi sang null) | Menu về menu khách, không còn mục nhân viên; không crash | Component `chat-panel.test.tsx` | Pass |
| TC-035 | AC-01.4, BR-02 (biên) | Staff, khung đang mở ở `/staff/tasks`; đổi pathname sang `/staff/scan` rồi quay lại `/staff/tasks` | Ở `/staff/scan` widget biến mất không lỗi; quay lại thì không crash, trạng thái mở / đóng theo quyết định ở Câu hỏi 5 | Component `chat-widget.test.tsx` | Pass |

### C. Lời chào, menu theo vai trò, câu trả lời soạn sẵn (US-02, US-07, BR-05, BR-06, BR-07)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-036 | AC-02.1 | K0 mở widget lần đầu (lịch sử rỗng) | Tin chào "Chào bạn, mình là Rái Cá! Bạn cần mình giúp gì nào?" + menu khách 7 mục đúng thứ tự | Component `chat-panel.test.tsx` + Unit `scripted-source.test.ts` | Pass |
| TC-037 | AC-02.1 | KH (tên "Nguyễn Văn An") mở lần đầu | "Chào Nguyễn Văn An, …" | Unit `scripted-source.test.ts` | Pass |
| TC-038 | AC-02.1, BR-10 (biên) | Người dùng có tên `<b>An</b>` hoặc tên rỗng / chỉ khoảng trắng | Tên `<b>An</b>` hiện nguyên chữ, không in đậm; tên rỗng không ra "Chào , …" (dùng "Chào bạn") | Unit `scripted-source.test.ts` | Pass |
| TC-039 | BR-05, AC-02.5 | `menu(ctx)` với audience guest / CUSTOMER | Đúng 7 mục, đúng thứ tự và nhãn BR-05; không có mục nhân viên / quản lý | Unit `script.test.ts` | Pass |
| TC-040 | AC-07.1, QT-1 | `menu(ctx)` với STAFF | 9 mục: "Quét mã QR check-in", "Việc của tôi" đứng trước, rồi 7 mục chung; không có "Sửa bảng giá", "Giao việc trên Kanban" | Unit `script.test.ts` | Pass |
| TC-041 | AC-07.2, QT-1 | `menu(ctx)` với ADMIN | 9 mục: "Sửa bảng giá", "Giao việc trên Kanban" đứng trước, rồi 7 mục chung; không có 2 mục của nhân viên | Unit `script.test.ts` | Pass |
| TC-042 | AC-07.1, AC-07.2 | Mở widget bằng KH, NV, QL (mock `useMe`) | KH 7 nút, NV 9 nút, QL 9 nút trong giao diện, đúng nhãn | Component `chat-panel.test.tsx` | Pass |
| TC-043 | AC-07.1 | NV bấm "Quét mã QR check-in" rồi "Việc của tôi" | Câu 1: nhắc có ô nhập mã tay khi camera hỏng, link tới `/staff/scan`. Câu 2: link tới `/staff/tasks` | Unit `script.test.ts` | Pass |
| TC-044 | AC-07.2 | QL bấm "Sửa bảng giá" rồi "Giao việc trên Kanban" | Link tới `/admin/pricing` và `/admin/tasks` | Unit `script.test.ts` | Pass |
| TC-045 | AC-02.2 | Fake timers, `random = 0`; K0 bấm "Chính sách huỷ đơn" | Tin người dùng "Chính sách huỷ đơn" hiện ngay; phase `thinking` đúng 400ms rồi `typing` (với `random = 1` là 800ms); sau đó câu trả lời hiện dần | Component `chat-panel.test.tsx` | Pass |
| TC-046 | AC-02.2, BR-06 | Đọc toàn văn câu "Chính sách huỷ đơn" | Có: ít nhất **24 giờ** trước giờ chơi (giờ Việt Nam), huỷ trong Đơn của tôi, đơn định kỳ huỷ từng buổi hoặc "Huỷ cả chuỗi", sân có thể huỷ hộ và ghi lý do, không thu phí huỷ, không thanh toán online; nút "Xem chính sách huỷ đơn" → `/chinh-sach-huy-don` | Unit `script.test.ts` | Pass |
| TC-047 | BR-06 (đồng bộ) | So số trong câu trả lời với hằng số đang chạy; đổi hằng số (mock) | "Cách đặt sân" ghép từ `MIN/MAX_DURATION_MINUTES` (1–4 giờ), `SLOT_MINUTES` (30 phút), `MAX_DAYS_AHEAD` (13 ngày), có "thanh toán tại sân", chỉ đường `/venues`, đăng nhập; đổi hằng số thì câu trả lời đổi theo | Unit `script.test.ts` | Pass |
| TC-048 | BR-06 | Đọc câu "Đặt định kỳ" | Có chọn "Định kỳ hằng tuần", **2–12 tuần**, ngày bắt đầu trong 14 ngày, trùng buổi thì **không tạo buổi nào**, tối đa **3 chuỗi** đang hoạt động (từ `RECURRING_MIN/MAX_WEEKS`, `ACTIVE_RECURRING_LIMIT`) | Unit `script.test.ts` | Pass |
| TC-049 | BR-06 | Đọc câu "Mã QR check-in" (khách) | Có nút "Mã check-in" trong Đơn của tôi, ảnh QR trong email xác nhận, đưa nhân viên quét, hết hạn sau giờ kết thúc đơn, có mã chữ khi máy quét lỗi | Unit `script.test.ts` | Pass |
| TC-050 | BR-06 | Đọc câu "Giờ mở cửa và giá" | Nói xem trên trang từng cụm sân (mỗi cụm khác nhau); **không** có số tiền cụ thể (regex `\d[\d.,]*\s?(đ, ₫, k, nghìn, vnd)` không khớp) | Unit `script.test.ts` | Pass |
| TC-051 | Q3(a) | Đọc câu "Liên hệ" | Hướng dẫn xem trang cụm sân + mục Liên hệ của Chính sách bảo mật; hai nút "Tìm cụm sân" (`/venues`) và "Mục Liên hệ" (`/chinh-sach-bao-mat#lien-he`); **không** có số điện thoại (regex `\d{9,}`), không có email (`@`), không link GitHub | Unit `script.test.ts` | Pass |
| TC-052 | BR-06 (đồng bộ chính sách) | So `CANCEL_MIN_HOURS` (24) với nội dung trang `/chinh-sach-huy-don`; đọc tay 3 câu trả lời (huỷ, đặt sân, định kỳ) so với trang chính sách và `recurring-booking` BR | Con số 24 giờ trong câu trả lời trùng trang chính sách; không mâu thuẫn về phí huỷ / thanh toán | Unit `script.test.ts` + Thủ công | Pass |
| TC-053 | AC-02.3 | Hỏi một câu bất kỳ, đợi chữ hiện hết | Dòng "Bạn muốn hỏi thêm gì không?" xuất hiện, menu hiện lại (đủ mục theo vai trò); mascot chuyển `happy` (hoặc `point` khi có link rồi `happy`) | Component `chat-panel.test.tsx` | Pass |
| TC-054 | BR-07 | Quét `INTENTS` | Mỗi intent (kể cả `variants`) ≤ 2 link; mọi `href` thuộc `ALLOWED_HREFS`; kiểu 3 link bị `tsc` từ chối (`@ts-expect-error`); id và nhãn không trùng; mọi `keywords` không rỗng, mỗi từ khoá ≥ 2 ký tự sau khi bỏ dấu (trừ `qr`) | Unit `script.test.ts` | Pass |
| TC-055 | AC-02.6, BR-11 | Bấm "Gặp nhân viên" (spy `fetch`, `XMLHttpRequest`, `sessionStorage.setItem`) | Mascot `sorry`; câu "Tính năng chat trực tiếp với nhân viên sắp có. Trong lúc chờ, bạn xem mục Liên hệ nhé" + nút "Liên hệ"; **không** có request mạng nào | Component `chat-panel.test.tsx` | Pass |
| TC-056 | BR-07 | Bấm lần lượt mọi mục menu của QL (MSW `onUnhandledRequest: "error"`, chỉ cho phép `/api/auth/me`) | Không phát sinh request nào ngoài `me`; câu trả lời không chứa dữ liệu đơn / tài khoản | Component `chat-panel.test.tsx` | Pass (dùng spy `fetch` + XHR thay MSW) |
| TC-057 | AC-02.4 | K0 bấm nút liên kết "Mở Đơn của tôi" | Link có `href="/account/bookings"`; `next/link` với `prefetch={false}` (không prefetch gây chuyển hướng `/login`); câu trả lời không hiển thị dữ liệu đơn | Component `answer-links.test.tsx` | Pass |
| TC-058 | AC-02.4 | Thủ công: chưa đăng nhập, mở widget, hỏi "Chính sách huỷ đơn", bấm nút tới Đơn của tôi; đăng nhập `customer@demo.local` | Đưa về `/login?next=/account/bookings`, đăng nhập xong vào `/account/bookings`; Network không có prefetch `/account/bookings` khi chỉ rê chuột lên nút | Thủ công | Thủ công – chờ nghiệm thu |
| TC-059 | AC-07.3 | Đăng nhập `staff@demo.local`, mở widget, làm hết phiên (xoá cookie / chờ hết hạn), bấm nút "Việc của tôi" | Đi qua luồng đăng nhập sẵn có (`/login?next=…`); widget không tự kiểm quyền; không báo lỗi kỹ thuật | Thủ công | Thủ công – chờ nghiệm thu |
| TC-060 | BR-07 | Khung < 640px bấm một nút liên kết trong câu trả lời; lặp với ≥ 640px | < 640px: khung đóng để thấy trang; ≥ 640px: khung giữ mở; cả hai: chuyển trang đúng | Component `answer-links.test.tsx` | Pass |
| TC-061 | BR-05 (biên) | `reply` intent `check-in-qr` cho CUSTOMER và cho NV | Bản khách / bản nhân viên đúng `variants` theo audience; bản khách không có link `/staff` hay `/admin` | Unit `scripted-source.test.ts` | Pass |
| TC-062 | AC-02.2 (biên) | Bấm mục menu hai lần liên tiếp rất nhanh (hai lần click trong cùng một tick) | Không crash; hội thoại có hai tin người dùng nhưng chỉ **một** câu trả lời đang chạy (không hai bong bóng trả lời chồng nhau) | Component `chat-panel.test.tsx` | Pass (kiểm bằng bấm menu rồi gõ câu mới, vì menu ẩn khi bot đang trả lời) |

### D. Gõ tự do và so khớp từ khoá (US-03, BR-08)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-063 | BR-08 | `foldVietnamese` với "Huỷ đơn", "ĐẶT SÂN", "đặt sân hằng tuần", "Đ", "huỷ" dạng NFD (u + dấu hỏi tách rời), "huỷ" dạng NFC, "huy" | "huy don", "dat san", "dat san hang tuan", "d", "huy", "huy", "huy"; hai dạng NFC / NFD cho cùng kết quả | Unit `lib/text.test.ts` | Pass |
| TC-064 | BR-08 (biên) | `foldVietnamese("")`, `"   "`, `"a   b"`, `"Sân #1!"`, `"<img src=x onerror=alert(1)>"`, emoji `"🙂 huỷ"`, chuỗi số `"2026"` | Chuỗi rỗng; rỗng; "a b"; "san 1"; "img src x onerror alert 1"; "huy"; "2026" (không ném lỗi) | Unit `lib/text.test.ts` | Pass |
| TC-065 | Hồi quy | Test `slugify` hiện có sau khi `slugify.ts` gọi lại `foldVietnamese` | Toàn bộ test slugify cũ vẫn pass | Unit `slugify.test.ts` (sẵn có) | Pass |
| TC-066 | AC-03.1 | Khớp "huy don truoc may tieng" (K0) | Intent `cancel-policy` | Unit `match.test.ts` | Pass |
| TC-067 | AC-03.1 | Khớp "HUỶ ĐƠN", "Huỷ Đơn?", "  huỷ đơn  ", "hủy đơn" (dấu kiểu cũ), "huỷ đơn" NFD | Tất cả → `cancel-policy` | Unit `match.test.ts` | Pass |
| TC-068 | AC-03.1 | Gõ "huy don truoc may tieng" vào ô, nhấn Enter | Tin người dùng hiện đúng chữ đã gõ; trả đúng nội dung "Chính sách huỷ đơn" như TC-046 | Component `chat-panel.test.tsx` | Pass |
| TC-069 | AC-03.2 | Khớp "đặt sân hằng tuần" | Intent `recurring` (2 từ khoá) thắng `how-to-book` (1 từ khoá "đặt sân") | Unit `match.test.ts` | Pass |
| TC-070 | AC-03.2 (biên) | Khớp "huỷ đơn huỷ đơn huỷ đơn đặt sân hằng tuần" | Điểm tính theo từ khoá **khác nhau** nên `recurring` (2) thắng `cancel-policy` (1) dù "huỷ đơn" lặp | Unit `match.test.ts` | Pass |
| TC-071 | AC-03.3 | Khớp "thời tiết mai thế nào", "asdf", "123" | `fallback` (0 từ khoá), `intentId = null` | Unit `match.test.ts` | Pass |
| TC-072 | AC-03.3 | Gõ "thời tiết mai thế nào" + Enter | Mascot `sorry`; "Rái Cá chưa hiểu câu này. Bạn chọn một câu bên dưới nhé"; menu hiện lại | Component `chat-panel.test.tsx` | Pass |
| TC-073 | BR-08 (khớp nguyên từ) | Khớp "huyện Bình Chánh ở đâu", "huyền thoại" (chứa "huy" ở đầu từ khác) | Không khớp `cancel-policy` chỉ vì chuỗi con "huy"; trả `fallback` (hoặc intent khác đúng nghĩa) | Unit `match.test.ts` | Pass |
| TC-074 | BR-08 (hoà) | Dựng danh sách intent giả: A (đứng trước) và B cùng 1 từ khoá khớp | A thắng (theo thứ tự menu) | Unit `match.test.ts` | Pass |
| TC-075 | AC-02.5 | K0 / CUSTOMER gõ "quét QR" | `check-in-qr` bản khách (từ khoá `qr`, `quét`): hướng dẫn đưa mã cho nhân viên; **không** có link `/staff/scan`, `/staff`, `/admin` | Unit `match.test.ts` | Pass |
| TC-076 | AC-02.5 | NV gõ "quét QR" | `staff-scan` (đứng trước trong menu nhân viên, nhiều từ khoá hơn), có link `/staff/scan` | Unit `match.test.ts` | Pass |
| TC-077 | AC-02.5 (bảo mật) | K0 và CUSTOMER gõ "sửa bảng giá", "giao việc trên kanban", "việc của tôi"; NV gõ "sửa bảng giá", "giao việc trên kanban" | Không bao giờ trả intent không thuộc vai trò: kết quả là `fallback` hoặc intent chung; `links` không chứa `/admin/*` hoặc `/staff/*` với khách, không chứa `/admin/*` với nhân viên | Unit `match.test.ts` | Pass |
| TC-078 | AC-03.4 | Ô rỗng; chỉ "   ", "\t", NBSP (U+00A0) | Nút Gửi `disabled`; Enter không thêm tin, không `thinking` | Component `chat-input.test.tsx` | Pass |
| TC-079 | AC-03.4 | Gõ 199 ký tự, rồi 200 ký tự | `<input maxLength=200>`; ở 199 không có thông báo; ở 200 hiện "Tối đa 200 ký tự" (`aria-describedby` trỏ tới thông báo); gửi 200 ký tự được | Component `chat-input.test.tsx` | Pass |
| TC-080 | AC-03.4 (biên) | Thủ công: dán chuỗi 300 ký tự vào ô; gõ thêm | Chỉ còn 200 ký tự, không gõ thêm được, hiện "Tối đa 200 ký tự" (xem Câu hỏi 3) | Thủ công | Thủ công – chờ nghiệm thu |
| TC-081 | BR-08 | Gửi "   huỷ đơn   " | Tin người dùng hiển thị đã bỏ khoảng trắng đầu / cuối: "huỷ đơn"; trả cancel-policy | Component `chat-panel.test.tsx` | Pass |
| TC-082 | BR-08 (IME) | `keyDown` Enter với `isComposing = true`, sau đó `isComposing = false` | Khi đang gõ dấu (composing) không gửi; sau khi kết thúc thì Enter gửi | Component `chat-input.test.tsx` | Pass |
| TC-083 | BR-08 (IME) | Thủ công: Telex gõ "huyr don" trên Chrome / Edge, nhấn Enter giữa chừng | Không gửi dở chữ; kết quả gõ đúng "huỷ đơn" | Thủ công | Thủ công – chờ nghiệm thu |
| TC-084 | BR-08 (hội thoại) | Gửi 2 câu thật nhanh (câu 2 khi câu 1 đang `thinking`, rồi khi đang `typing`) | `AbortSignal` huỷ câu cũ, chỉ câu mới được trả lời; tin đang chạy chữ hiện hết ngay; không có hai trả lời chồng nhau | Unit `conversation.test.ts` + Component `chat-panel.test.tsx` | Pass |

### E. Chống chèn HTML / script, link chỉ trong danh sách cho phép (BR-07, BR-10)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-085 | AC-03.5 | Gõ `<img src=x onerror=alert(1)>` + Enter (spy `window.alert`) | Tin hiện nguyên văn dạng chữ; không có `<img>` mới trong DOM; `alert` không được gọi; trả "chưa hiểu" như TC-072 | Component `chat-panel.test.tsx` | Pass |
| TC-086 | AC-03.5 | Gõ `**đậm**` + Enter | Hiện nguyên `**đậm**` kể cả dấu `*`; không có `<strong>` / `<b>` / `<em>` | Component `chat-panel.test.tsx` | Pass |
| TC-087 | BR-10 | Gõ lần lượt `<script>alert(1)</script>`, `<a href="/admin">x</a>`, `[huỷ](javascript:alert(1))`, `javascript:alert(1)`, `https://evil.com`, `/admin/tasks` | Tất cả hiện dạng chữ, không có `<a>`, `<script>`, `<iframe>` mới trong danh sách tin; không có trường hợp nào tạo link từ chữ gõ vào | Component `chat-panel.test.tsx` | Pass |
| TC-088 | BR-10 | Gõ chuỗi có `&lt;b&gt;` và `&amp;`, và chuỗi có ký tự xuống dòng dán vào | Hiện đúng ký tự đã gõ (không giải mã thực thể HTML); xuống dòng (nếu có) giữ nguyên (`whitespace-pre-line`) | Component `chat-panel.test.tsx` | Pass |
| TC-089 | BR-10 | Quét mã nguồn thư mục `features/chat-widget/` | Không có chuỗi `dangerouslySetInnerHTML`, không import thư viện Markdown | Unit `chat-widget.bundle.test.ts` | Pass |
| TC-090 | BR-07 | `isAllowedHref` với đủ 10 đường dẫn trong `ALLOWED_HREFS` | Tất cả `true` | Unit `links.test.ts` | Pass |
| TC-091 | BR-07 | `isAllowedHref` với `//evil.com`, `https://evil.com`, `javascript:alert(1)`, `/admin/../x`, `/admin`, `/staff`, `/venues/abc`, `/venues/`, `/VENUES`, `/account/bookings?x=1`, `""`, `null`, `undefined`, `%2e%2e/admin` | Tất cả `false` (so khớp chính xác từng đường dẫn) | Unit `links.test.ts` | Pass |
| TC-092 | BR-07 | Render `AnswerLinks` với danh sách có 1 link hợp lệ và 1 link lạ (ép kiểu trong test) | Chỉ render link hợp lệ; link lạ bị bỏ, không `<a>` tương ứng, không lỗi | Component `answer-links.test.tsx` | Pass |
| TC-093 | BR-07 | Render tin bot có chữ "/admin/pricing" trong nội dung (chỉ là chữ) | Hiển thị chữ thường, không thành link; nút liên kết chỉ đến từ trường `links` | Component `chat-panel.test.tsx` | Pass |

### F. Lịch sử `sessionStorage` (BR-09)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-094 | BR-09 | KH hỏi "Chính sách huỷ đơn", đọc `sessionStorage["sfc-chat:v1"]` | JSON `{ v: 1, owner: "u:5", messages: [...] }`; tin bot chỉ có `from`, `kind`, `intentId` (không chứa chữ trả lời, href, **tên người dùng**, email) | Unit `history.test.ts` | Pass |
| TC-095 | BR-09 | K0 hỏi một câu; đọc storage | `owner = "guest"` | Unit `history.test.ts` | Pass |
| TC-096 | BR-09 | Có lịch sử hợp lệ; mount lại `ChatPanel` | Khôi phục đủ tin theo thứ tự, không chào lại, mascot vào `idle` (không `wave`), menu hiện | Component `chat-panel.test.tsx` | Pass |
| TC-097 | BR-09 (biên 50) | Ghi 49, 50, 51, 120 tin | 49 và 50 giữ nguyên; 51 và 120 → còn đúng 50 tin **mới nhất**, đúng thứ tự | Unit `history.test.ts` | Pass |
| TC-098 | BR-09 (owner) | Lưu với owner `u:5`; đọc với `guest`; đọc với `u:6`; lưu `guest` rồi đọc với `u:5` (vừa đăng nhập) | Mọi trường hợp owner khác → lịch sử rỗng và khoá bị xoá; cùng owner → đọc được | Unit `history.test.ts` | Pass |
| TC-099 | BR-09 (đăng xuất) | `useLogout` thành công | `clearChatHistory()` được gọi **trước** `window.location.assign`; khoá `sfc-chat:v1` không còn | Component `use-logout.test.tsx` (hook) | Pass |
| TC-100 | BR-09 (đăng xuất, biên) | `clearChatHistory` ném lỗi (storage bị chặn) trong `useLogout` | Đăng xuất vẫn hoàn tất, vẫn chuyển trang | Component `use-logout.test.tsx` | Pass |
| TC-101 | BR-09 (riêng tư) | Thủ công: đăng nhập `customer@demo.local`, hỏi 2 câu, đăng xuất, đăng nhập `khach2@demo.local` cùng tab, mở widget | Không thấy tin của khách trước; chào lại từ đầu | Thủ công | Thủ công – chờ nghiệm thu |
| TC-102 | BR-09 | Bấm "Bắt đầu lại" (`aria-label`) | Khoá storage bị xoá, danh sách tin rỗng, chào lại, mascot `wave` | Component `chat-panel.test.tsx` | Pass |
| TC-103 | BR-09 (dữ liệu hỏng) | Đặt storage = `{bad`, `null`, `[]`, `"text"`, `{"v":1}` (thiếu owner / messages), `{"v":1,"owner":"guest","messages":"x"}` | `loadHistory` trả rỗng, không ném lỗi; widget mở bình thường và chào lại | Unit `history.test.ts` | Pass |
| TC-104 | BR-09 (dữ liệu hỏng) | `{"v":2,...}` (sai phiên bản) | Bị bỏ qua, lịch sử rỗng | Unit `history.test.ts` | Pass |
| TC-105 | BR-09 (dữ liệu hỏng) | `messages` trộn tin hợp lệ với tin sai dạng (thiếu `id`, `from` lạ, `text` là số) và tin bot có `intentId = "khong-ton-tai"` | Chỉ các tin hợp lệ được giữ; tin sai bị bỏ; widget không crash | Unit `history.test.ts` | Pass |
| TC-106 | BR-09, BR-10 (bảo mật) | Sửa tay storage: tin bot thêm trường `text: "<img src=x onerror=alert(1)>"`, `links: [{ href: "javascript:alert(1)" }]`, `href: "/admin"` | Các trường thừa bị bỏ; bot hiển thị chữ / link dựng lại từ `script.ts` theo `intentId`; không có `<img>`, không có link lạ | Unit `history.test.ts` + Component `chat-panel.test.tsx` | Pass |
| TC-107 | BR-09 (lỗi bộ nhớ) | `sessionStorage.getItem` / `setItem` ném `SecurityError` hoặc `QuotaExceededError` (spy) | Widget vẫn mở, chat được, không nhớ lịch sử; không lỗi chưa bắt (`unhandled`), không `console.error` | Unit `history.test.ts` + Component `chat-panel.test.tsx` | Pass |
| TC-108 | BR-09 (nội dung cũ) | Lưu tin bot `cancel-policy`; đổi nội dung `cancel-policy` trong `script.ts` (mock); mở lại | Tin cũ hiện nội dung **mới** | Component `chat-panel.test.tsx` | Pass (QA bổ sung `chat-panel.script-change.test.tsx`) |
| TC-109 | BR-09 | Mở tab mới cùng site; đóng tab rồi mở lại | Tab mới không có lịch sử; đóng tab thì mất (không dùng `localStorage`) | Thủ công | Thủ công – chờ nghiệm thu |
| TC-110 | BR-09 (quét) | Quét `features/chat-widget/` | Không dùng `localStorage`, `document.cookie`, `fetch` (BR-07, BR-09) | Unit `chat-widget.bundle.test.ts` | Pass |

### G. Linh vật Rái Cá và biểu cảm (US-04, BR-04, BR-13)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-111 | AC-04.2 | `expressions` của `otterSkin` | Đủ 7 khoá `idle, thinking, talking, happy, sorry, wave, point`; mỗi tham số trong khoảng quy định (`eyeOpen` 0–1, `browRaise` -1–1, `earDroop` 0–1, `sweat` 0–1, `headTilt` -0.3–0.3…); `sorry` có `earDroop = 1` và `sweat = 1`; chỉ `sorry` có `sweat > 0` | Unit `expression.test.ts` | Pass |
| TC-112 | AC-04.2 | `damp(cur, target, lambda, dt)` lặp nhiều bước; dt = 0, 0.016, 5 (tab quay lại) | Hội tụ về `target`, không vượt quá; dt lớn bị chặn ≤ 0.1s (không nhảy giật); dt = 0 giữ nguyên | Unit `expression.test.ts` | Pass |
| TC-113 | BR-04 | `mouthForChar` với "a", "ơ", "ô" ; "e", "ư", "y" ; "b", "đ", "ng" ; " ", ".", ",", "?" ; "A" | 0.8 ; 0.5 ; 0.25 ; 0 ; hoa thường như nhau | Unit `expression.test.ts` | Pass |
| TC-114 | AC-04.2 | Máy trạng thái: `OPEN` lịch sử rỗng; `OPEN` có lịch sử; `ASK` từ mỗi trạng thái; `REPLY_START`; `REPLY_DONE` có link / thường / "chưa hiểu" / "sắp có"; các `TIMEOUT` | `wave` (holdMs 1600) → `idle`; có lịch sử → `idle`; ASK → `thinking`; `talking`; REPLY_DONE → `point` / `happy` / `sorry`; `point`→`happy` 1200ms, `happy`→`idle` 1500ms, `sorry`→`idle` 2000ms | Unit `mascot-machine.test.ts` | Pass |
| TC-115 | AC-04.2 (biên) | `ASK` đến khi đang `talking`; `TIMEOUT` cũ (stale) đến sau khi đã sang trạng thái khác; `CLOSE` | ASK luôn thắng → `thinking`; timeout cũ không làm đổi trạng thái; `CLOSE` → `idle` và không còn hẹn giờ | Unit `mascot-machine.test.ts` | Pass |
| TC-116 | AC-04.2 | Hỏi câu có nút liên kết, rồi câu "chưa hiểu", rồi "Gặp nhân viên" (đọc `data-state` / prop `state` của mascot mock) | `point` khi có link; `sorry` cho "chưa hiểu" và "sắp có"; `happy` cho câu thường | Component `chat-panel.test.tsx` | Pass (QA bổ sung trong `chat-panel.test.tsx`) |
| TC-117 | AC-04.1 | Fake timers: widget mở, không thao tác > 8s | Có đúng một lần "tung bóng" khi rảnh > 8s; reduced-motion thì không | Component `otter-flat.test.tsx` | Pass |
| TC-118 | AC-04.1 | `pointermove` trên `window` (hover: hover, pointer: fine) tại nhiều toạ độ, kể cả rất xa | `liveRef.gaze` tỷ lệ theo vector / 400px và chặn trong bán kính 1; đóng khung → gỡ listener (`removeEventListener` được gọi) | Component `mascot-stage.test.tsx` | Pass |
| TC-119 | AC-04.1 (biên) | `matchMedia("(hover: hover) and (pointer: fine)")` = false (cảm ứng) | `gaze = null`, không gắn listener `pointermove` | Component `mascot-stage.test.tsx` | Pass |
| TC-120 | AC-04.5 | Render `MascotStage`, `OtterFlat`, `OtterBadge` | Phần tử gốc có `aria-hidden="true"`; không có `role`, `aria-label`, `title`, `alt`, chữ đọc được trong linh vật; nút nổi vẫn có `aria-label` riêng | Component `otter-flat.test.tsx` | Pass |
| TC-121 | AC-04.2 | Render `OtterFlat` với từng trong 7 trạng thái, light và dark | Không ném lỗi; mỗi trạng thái đặt đúng CSS custom property tham số (vd `sorry` → độ cụp tai, mồ hôi hiện; `wave` → tay vẫy) | Component `otter-flat.test.tsx` | Pass |
| TC-122 | AC-04.2 | `rig.ts`: tư thế đích theo từng trạng thái theo thời gian `t` | `wave` có góc tay phải dao động đúng 2 nhịp; `sorry` tai cụp; `thinking` đầu nghiêng; `happy` đuôi vẫy; `reducedMotion = true` → không nhún, không vẫy đuôi, không tung bóng | Unit `rig.test.ts` | Pass |
| TC-123 | AC-04.3 | `reducedMotion = true`: hỏi một câu | Dùng 2.5D; chữ trả lời hiện **ngay** (không chạy dần), không `setTimeout` chạy chữ; không nhún / tung bóng; vẫn đổi biểu cảm theo trạng thái | Component `chat-panel.test.tsx` + `otter-flat.test.tsx` | Pass |
| TC-124 | AC-04.2, BR-04 | Thủ công (3D và 2.5D, sáng và tối): đi qua cả 7 trạng thái (mở lần đầu = vẫy tay; hỏi = nghĩ → trả lời → vui / chỉ tay; "chưa hiểu" = xin lỗi; để yên 10 giây = tung bóng); đối chiếu bảng 7 biểu cảm Figma | Đủ 7 trạng thái, chuyển mượt không giật hình, giống Figma; miệng mấp máy theo chữ; rái cá ôm bóng; không dùng file model ngoài | Thủ công | Thủ công – chờ nghiệm thu |
| TC-125 | BR-04 (nhịp) | `TypingText` fake timers: câu 80 ký tự | Chữ hiện ~40 ký tự/giây (80 ký tự xong sau ~2000ms ± 1 khung); `thinking` luôn trong 400–800ms; ghi `liveRef.talk` theo từng ký tự | Component `chat-panel.test.tsx` | Pass |
| TC-126 | BR-04 | Đang chạy chữ, bấm vào tin; lặp với gửi câu mới | Bấm tin → hiện hết ngay; gửi câu mới → tin cũ hiện hết ngay rồi `thinking` | Component `chat-panel.test.tsx` | Pass |
| TC-127 | AC-04.2 | `conversation` reducer: chuỗi `GREET → ASK → REPLY_START → REPLY_DONE`; `ASK` giữa `typing`; `REVEAL_ALL`; `RESET` | Phase đúng (`ready` / `thinking` / `typing` / `ready`); ASK giữa typing hiện hết tin cũ; RESET về rỗng | Unit `conversation.test.ts` | Pass |
| TC-128 | US-04 (biên) | Đóng khung khi bot đang `thinking`, rồi khi đang `typing`; unmount panel | Hẹn giờ bị huỷ; không `setState` sau unmount, không cảnh báo React; hành vi lịch sử xem Câu hỏi 1 | Component `chat-panel.test.tsx` | Pass |

### H. Chọn 3D hay 2.5D, dự phòng (AC-04.3, AC-04.4, BR-13, QT-3)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-129 | BR-13 | `chooseRenderMode(ENV-OK)` | `"3d"` | Unit `render-mode.test.ts` | Pass |
| TC-130 | BR-13 | ENV-OK nhưng `sessionStorage["sfc-chat-render"] = "2d"` | `"2d"` | Unit `render-mode.test.ts` | Pass |
| TC-131 | AC-04.3 | ENV-OK nhưng `prefers-reduced-motion: reduce` | `"2d"` | Unit `render-mode.test.ts` | Pass |
| TC-132 | QT-3 | ENV-OK nhưng `navigator.connection.saveData = true`; rồi `navigator.connection` không tồn tại (Firefox / Safari) | `saveData = true` → `"2d"`; không có `connection` → không lỗi, vẫn `"3d"` | Unit `render-mode.test.ts` | Pass |
| TC-133 | QT-3 (biên) | `hardwareConcurrency` = 1, 2, 4, 5, 8; `undefined` | 1, 2, 4 → `"2d"`; 5, 8 → `"3d"`; `undefined` → không dựa vào, `"3d"` | Unit `render-mode.test.ts` | Pass |
| TC-134 | BR-13 (biên) | `deviceMemory` = 0.5, 1, 2, 4, 8; `undefined` (Firefox / Safari) | 0.5, 1, 2 → `"2d"`; 4, 8 → `"3d"`; `undefined` → `"3d"` | Unit `render-mode.test.ts` | Pass |
| TC-135 | AC-04.3 | `getContext("webgl2")` và `getContext("webgl")` đều trả `null`; chỉ `webgl2` null còn `webgl` có; `getContext` ném lỗi; `document.createElement("canvas")` không có `getContext` | Cả hai null / ném lỗi → `"2d"`; chỉ webgl2 null → `"3d"`; không ném lỗi ra ngoài | Unit `render-mode.test.ts` | Pass |
| TC-136 | BR-13 | Spy `getContext` | Được gọi với `failIfMajorPerformanceCaveat: true` (renderer phần mềm bị coi như không có WebGL) | Unit `render-mode.test.ts` | Pass |
| TC-137 | BR-13 (biên) | `sessionStorage.getItem` ném lỗi khi đọc cờ `sfc-chat-render` | Coi như chưa có cờ, không ném lỗi, tiếp tục kiểm các điều kiện khác | Unit `render-mode.test.ts` | Pass |
| TC-138 | BR-13 (FPS guard) | Giả lập khung hình: 60 fps; 30 fps đúng; 29 fps; 15 fps; một lần kẹt 400ms trong 500ms đầu (biên dịch shader) rồi 60 fps | 60 và 30 → ổn (không báo); 29 và 15 → `"slow"`; kẹt trong 500ms đầu **không** tính; chỉ đo trung bình 2 giây sau 500ms | Unit `render-mode.test.ts` | Pass |
| TC-139 | AC-04.4 | `load3D` mock chưa resolve | Hiện 2.5D, chat dùng bình thường (gõ, gửi, menu) | Component `mascot-stage.test.tsx` | Pass |
| TC-140 | AC-04.4 | `load3D` mock reject (mạng lỗi) | Vẫn 2.5D, không màn trắng, không lỗi hiện cho người dùng; **không** gọi `report-error` / Sentry | Component `mascot-stage.test.tsx` | Pass |
| TC-141 | AC-04.4 | `load3D` resolve và gọi `onReady` | 3D hiện, 2.5D ẩn; khung linh vật giữ kích thước cố định (96×96 / 112×112), không dời bố cục | Component `mascot-stage.test.tsx` | Pass |
| TC-142 | BR-13 | 3D đang chạy, gọi `onFailure("slow")`, rồi `("context-lost")`, rồi `("load")` | Về 2.5D; `sessionStorage["sfc-chat-render"] = "2d"`; lần mở khung sau trong cùng tab **không** gọi `load3D` | Component `mascot-stage.test.tsx` | Pass |
| TC-143 | AC-04.3 | Đang ở 3D, `matchMedia(prefers-reduced-motion)` đổi sang `reduce` | Chuyển 2.5D ngay, `Canvas` unmount | Component `mascot-stage.test.tsx` | Pass |
| TC-144 | AC-04.3 | jsdom mặc định (không WebGL, không `matchMedia`) mở widget | Rơi vào 2.5D, không lỗi, không gọi `load3D` | Component `chat-panel.test.tsx` | Pass |
| TC-145 | BR-14 (rò rỉ) | Mở / đóng khung 10 lần (mock `Otter3D` đếm mount / unmount) | Mỗi lần đóng `Canvas` unmount (cleanup được gọi), tại mọi thời điểm chỉ có tối đa 1 `Canvas`; mount − unmount = 0 | Component `mascot-stage.test.tsx` | Pass |
| TC-146 | BR-14 | Thủ công: mở rồi đóng widget 10 lần (máy có GPU), theo dõi Performance Monitor / `chrome://gpu` | Vòng vẽ dừng khi đóng (CPU / GPU về nền), bộ nhớ không tăng liên tục; tab ẩn (chuyển tab 10 giây) thì không vẽ | Thủ công | Thủ công – chờ nghiệm thu |
| TC-147 | AC-04.3 | Thủ công: Chrome DevTools → Rendering → Emulate CSS `prefers-reduced-motion: reduce`; mở widget | 2.5D; chữ trả lời hiện ngay; không nhún / tung bóng / vẫy đuôi | Thủ công | Thủ công – chờ nghiệm thu |
| TC-148 | AC-04.3 | Thủ công: Firefox `about:config` `webgl.disabled = true`; mở widget | 2.5D, đủ 7 trạng thái, không màn trắng, không lỗi console | Thủ công | Thủ công – chờ nghiệm thu |
| TC-149 | BR-13 | Thủ công: Chrome CPU throttling 6× rồi mở widget; thêm máy laptop yếu / Android tầm thấp thật | Về 2.5D (do ngưỡng CPU hoặc FPS guard < 30); chat vẫn mượt; máy mạnh thật vẫn thấy 3D | Thủ công | Thủ công – chờ nghiệm thu |
| TC-150 | BR-13 | Thủ công: ở 3D chạy `canvas.getContext("webgl2").getExtension("WEBGL_lose_context").loseContext()` trong console | Chuyển 2.5D ngay, không màn trắng, không lỗi hiện cho người dùng; mở lại khung vẫn 2.5D | Thủ công | Thủ công – chờ nghiệm thu |
| TC-151 | AC-04.4 | Thủ công: mạng "Fast 3G" + tắt cache, mở widget lần đầu (quay màn hình / Performance) | Khung và 2.5D hiện trước, chat dùng được ngay; khi tải xong đổi 3D mờ chéo ~150ms, không nháy, không dời bố cục (CLS của khung = 0) | Thủ công | Thủ công – chờ nghiệm thu |
| TC-152 | BR-13 | Thủ công: iPhone Safari thật, mở widget, chuyển app rồi quay lại | Không màn trắng; nếu mất context → 2.5D | Thủ công | Thủ công – chờ nghiệm thu |
| TC-153 | BR-14 | Thủ công: ngắt mạng sau lần mở đầu (service worker `cache-first` chunk), mở lại widget | Vẫn mở được (chunk từ cache), không lỗi kỹ thuật hiện ra | Thủ công | Thủ công – chờ nghiệm thu |

### I. Lazy-load và hiệu năng (US-06, BR-14)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-154 | AC-06.1 | Quét mọi file `web/src` import `three` hoặc `@react-three/*` | Chỉ các file trong `features/chat-widget/mascot/otter/three/**`; không `@react-three/drei` | Unit `chat-widget.bundle.test.ts` | Pass |
| TC-155 | AC-06.1 | Theo dõi import **tĩnh bắc cầu** bắt đầu từ `chat-widget.tsx`, `chat-launcher.tsx`, `chat-spacer.tsx`, `otter-badge.tsx`, `visibility.ts`, `config.ts` | Không đi tới `chat-panel`, `mascot-stage`, `otter-flat`, `otter-3d`, `three` (tầng 0 không kéo tầng 1 / 2); `chat-panel` chỉ được nạp bằng `dynamic(import())` | Unit `chat-widget.bundle.test.ts` | Pass |
| TC-156 | AC-06.1 | Tầng 1 không import tĩnh tầng 2: `mascot-stage.tsx` chỉ nạp `otter-3d` qua `lazy(() => load3D())` | Không có `import ... from "./three/..."` tĩnh ngoài thư mục `three/` | Unit `chat-widget.bundle.test.ts` | Pass |
| TC-157 | FE-1 | `app/layout.tsx` | Chỉ import `ChatWidget` từ chat-widget, đặt trong `QueryProvider`, sau `<BottomNav />` | Unit `chat-widget.bundle.test.ts` | Pass |
| TC-158 | FE-1 | `npx eslint` thử file tạm `import * as THREE from "three"` ngoài thư mục `three/`, rồi đặt trong `mascot/otter/three/` (xoá file tạm sau khi thử) | Ngoài thư mục: lỗi `no-restricted-imports`; trong thư mục: không lỗi | Thủ công | Thủ công – chờ nghiệm thu |
| TC-159 | AC-06.1 | Chrome, tắt cache, mở `/` và `/venues/nha-thi-dau-binh-minh` (Network lọc JS), chưa chạm nút nổi | **Không** có tệp chứa `WebGLRenderer` / three / react-three-fiber; cũng chưa có chunk `chat-panel` | Thủ công | Thủ công – chờ nghiệm thu |
| TC-160 | AC-06.1, BR-14 | Tiếp TC-159: rê chuột (hoặc Tab) vào nút nổi, rồi bấm mở (máy mạnh), sau đó thử máy yếu / reduced-motion | Rê / focus → tải chunk tầng 1; bấm mở → mới tải chunk 3D (chỉ khi `chooseRenderMode = 3d`); máy yếu / reduced-motion / không WebGL → **không** tải chunk 3D | Thủ công | Thủ công – chờ nghiệm thu |
| TC-161 | 4.4 (ngân sách) | `npm run build`; tìm chunk chứa `WebGLRenderer`, chunk `chat-panel`, JS tầng 0; `gzip -c <file>` rồi đếm byte | Tầng 0 ≤ 4 KB, tầng 1 ≤ 25 KB, tầng 2 ≤ 260 KB (gzip); ghi số đo vào `docs/lighthouse.md` | Thủ công | Thủ công – chờ nghiệm thu |
| TC-162 | AC-06.2 | Lighthouse Mobile (cách đo như các lần trước, trung vị 3 lần) trên `/` và `/venues/nha-thi-dau-binh-minh` sau khi thêm widget | Performance, Accessibility, Best Practices, SEO đều ≥ 90; không giảm quá 2 điểm so với bảng 2026-11-28 trong `docs/lighthouse.md`; CLS không tăng | Thủ công | Thủ công – chờ nghiệm thu |
| TC-163 | AC-06.3 | So HTML server (`view-source`) của `/` và `/venues/nha-thi-dau-binh-minh` trước / sau khi có widget | `h1`, `<title>`, meta, Open Graph, JSON-LD không đổi; vẫn **đúng một** `h1`; không lỗi hydrate trong console, kể cả khi đăng nhập `staff@demo.local` và F5 ở `/staff` | Thủ công | Thủ công – chờ nghiệm thu |
| TC-164 | BR-14 (INP) | Performance panel, CPU 4× chậm: bấm mở widget lần đầu ở máy mạnh | Khung và chào hiện nhanh (không đợi chunk 3D); không có Long Task > 200ms do mount `Canvas` chặn thao tác gõ | Thủ công | Thủ công – chờ nghiệm thu |

### J. Bàn phím, trình đọc màn hình, giao diện tối, ngôn ngữ (US-05, BR-12)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-165 | AC-05.1 | Thủ công, chỉ bàn phím: Tab tới nút nổi, Enter; rồi đóng, Space mở lại; Tab hết khung | Enter / Space mở; focus vào ô nhập; thứ tự Tab theo hiển thị (xem Câu hỏi 2); vòng focus nhìn rõ ở sáng và tối; Esc đóng, focus về nút nổi | Thủ công | Thủ công – chờ nghiệm thu |
| TC-166 | AC-05.1 | Thứ tự phần tử focus được trong khung (DOM) | Bắt đầu lại → Đóng → nút liên kết trong tin → menu → ô nhập → Gửi; không có `tabindex` dương | Component `chat-panel.test.tsx` | Pass |
| TC-167 | AC-05.2 | Fake timers: hỏi một câu và theo dõi bong bóng + live region (MutationObserver) | Bong bóng đang chạy chữ `aria-hidden="true"`; live region `aria-live="polite"` cập nhật **đúng 1 lần** với toàn văn khi chữ hiện đủ (kèm "Có liên kết: <nhãn>" nếu có link); không cập nhật từng chữ | Component `chat-panel.test.tsx` | Pass |
| TC-168 | AC-05.2 (biên) | Lặp TC-167 với reduced-motion (chữ hiện ngay) và với lời chào lúc mở; rồi gửi 2 câu liên tiếp | Mỗi tin được thông báo đúng một lần, không đọc lặp, không đọc tin cũ khi có tin mới | Component `chat-panel.test.tsx` | Pass (QA bổ sung trong `chat-panel.test.tsx`) |
| TC-169 | AC-05.2 | Danh sách tin | `<ol aria-label="Tin nhắn">`; không có `aria-live` / `role="log"` trên danh sách | Component `chat-panel.test.tsx` | Pass |
| TC-170 | AC-05.4 | Truy vấn theo nhãn / tên | `getByLabelText("Nhập câu hỏi cho Rái Cá")`; nút Gửi, Đóng trò chuyện, Bắt đầu lại có tên truy cập tiếng Việt; nút chỉ có icon đều có `aria-label` | Component `chat-panel.test.tsx` | Pass |
| TC-171 | AC-05.4 | Duyệt mọi chữ hiển thị trong widget (menu, chào, lỗi, skeleton, thông báo 200 ký tự) và nội dung `script.ts` | Toàn bộ tiếng Việt có dấu; không có chữ tiếng Anh, mã lỗi hay lỗi kỹ thuật | Thủ công | Thủ công – chờ nghiệm thu |
| TC-172 | AC-05.3 | Quét mã nguồn `features/chat-widget/components/` | Chỉ dùng token Tailwind (`bg-popover`, `text-popover-foreground`, `bg-muted`, `bg-primary text-primary-foreground`, `border`); không có màu cứng (`#rrggbb`, `bg-white`, `text-black`, `bg-gray-*`) ngoài `palette.ts` của linh vật | Unit `chat-widget.bundle.test.ts` | Pass |
| TC-173 | AC-05.3 | Bật giao diện tối; mở khung; đổi sáng ↔ tối **khi khung đang mở** | Khung, bong bóng, menu, ô nhập đổi màu ngay không cần tải lại; 2.5D dùng bảng màu tối; 3D đổi ánh sáng | Thủ công | Thủ công – chờ nghiệm thu |
| TC-174 | AC-05.3 | axe-core / Lighthouse Accessibility trên khung ở 3 trạng thái (đóng; mở 1280px; mở 375px), cả sáng và tối, gồm chữ trong bong bóng bot / người dùng, menu, placeholder, thông báo "Tối đa 200 ký tự" | 0 vi phạm WCAG 2.1 AA; tương phản chữ ≥ 4.5:1 ở mọi cặp màu | Thủ công | Thủ công – chờ nghiệm thu |
| TC-175 | BR-12 | NVDA (Windows, Firefox / Chrome) và VoiceOver (iOS Safari): mở widget, hỏi một câu | Nút nổi được đọc là "Mở trò chuyện với Rái Cá" (thu gọn); mở thì đọc tên hộp thoại "Trò chuyện với Rái Cá"; tin của Rái Cá đọc đúng một lần khi hiện đủ; linh vật không được đọc; Esc đóng | Thủ công | Thủ công – chờ nghiệm thu |

### K. Mobile 375px, bàn phím ảo, bố cục (BR-03, BR-12)

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-176 | AC-01.3, BR-03 | 375×667 (iPhone SE), mở widget ở `/venues`, đủ lời chào + menu 7 mục (khách) và 9 mục (NV, QL) | Khung phủ kín màn hình (kể cả vùng tai thỏ / safe-area), không cuộn ngang (`scrollWidth ≤ 375`), menu cuộn được trong khung, ô nhập luôn thấy | Thủ công | Thủ công – chờ nghiệm thu |
| TC-177 | BR-03 | 375px: câu trả lời dài nhất ("Đặt định kỳ", "Chính sách huỷ đơn") có 2 nút liên kết | Chữ xuống dòng, 2 nút không tràn / không bị cắt; vùng bấm đủ lớn; nút Đóng thấy được | Thủ công | Thủ công – chờ nghiệm thu |
| TC-178 | BR-03, risk bàn phím ảo | iOS Safari và Android Chrome thật: bấm vào ô nhập để hiện bàn phím, gõ, gửi, đóng bàn phím | Khung co theo `visualViewport` (`--chat-vh`), ô nhập và nút Gửi không bị bàn phím che, khung không trôi / nhảy; đóng bàn phím khôi phục chiều cao | Thủ công | Thủ công – chờ nghiệm thu |
| TC-179 | BR-03 | 1280×800, và 1280×500, 360×800 (hẹp hơn 380 + 32), 640 và 639 | ≥ 640: khung ~380×600, hoặc cao = `100dvh − 96px` khi màn thấp, rộng không vượt `100vw − 2rem`; < 640: toàn màn hình | Thủ công | Thủ công – chờ nghiệm thu |
| TC-180 | BR-03, BR-12 | 375px, khung mở rồi đóng, kiểm trang sau | Trang cuộn lại bình thường, vị trí cuộn cũ được giữ, `BottomNav` và nút nổi hiện lại đúng chỗ | Thủ công | Thủ công – chờ nghiệm thu |
| TC-181 | Figma | Đối chiếu widget với Figma ở 4 trạng thái: nút đóng, mở 380×600 sáng / tối, mở 375px toàn màn hình (thường và khi bàn phím bật), các trạng thái trong khung (đang tải, lỗi tải, đang nghĩ, đang trả lời, "chưa hiểu", có nút liên kết) | Khớp bố cục, màu, khoảng cách, linh vật | Thủ công | Thủ công – chờ nghiệm thu |

### L. Hồi quy và lệnh kiểm tra

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-182 | Hồi quy | `cd web && npm run lint && npm run typecheck && npm test && npm run build` | Tất cả pass; không `any`; không cảnh báo hydrate | Lệnh | Pass |
| TC-183 | Hồi quy | Chạy lại test sẵn có của `confirm-bar`, `board-columns`, `useLogout`, `slugify`, `BottomNav`, layout | Pass; thay đổi nhỏ (thêm ref / cờ / một dòng) không phá hành vi cũ | Unit / Component (sẵn có) | Pass |
| TC-184 | Hồi quy | Mở `/booking/new`, `/admin/tasks`, `/staff/scan` (không có nút), `/offline` bằng trình duyệt thật sau khi có widget | Mọi trang cũ hoạt động như trước (đặt sân, kéo thẻ Kanban, quét QR), không có lỗi console | Thủ công | Thủ công – chờ nghiệm thu |

## Thống kê (theo loại, tính theo loại đứng đầu cột "Tự động?")

| Loại | Số TC |
| --- | --- |
| Unit (Vitest node) | 70 |
| Component (jsdom) | 68 |
| Thủ công | 44 |
| Lệnh `lint / typecheck / test / build` | 1 (TC-182) |
| Hồi quy test sẵn có | 1 (TC-183) |
| **Tổng** | **184** |

Theo nhóm nghiệp vụ: xem các mục A–L ở trên (A hiển thị 15, B mở / đóng 20, C menu và câu trả lời 27, D gõ tự do 22, E chống chèn mã và link 9, F lịch sử 17, G linh vật 18, H 3D / 2.5D 25, I lazy-load 11, J accessibility 11, K mobile 6, L hồi quy 3).

## Câu hỏi cho BA

Tiêu chí mơ hồ, mâu thuẫn hoặc không kiểm tra được. QA đã chọn cách hiểu ghi trong ngoặc để viết test, cần xác nhận.

> Chủ dự án trả lời 2026-11-29: đồng ý cách hiểu QA; requirements.md đã cập nhật.

- [x] **Câu hỏi 1 – Đóng khung khi bot đang nghĩ / gõ chữ:** bot dừng ngay hay chạy tiếp nền? Tin người dùng đã lưu mà chưa có trả lời thì khi mở lại hiển thị gì (mất, hay bot trả lời bù)? (QA đang mong đợi: hẹn giờ huỷ sạch, không lỗi; hành vi lịch sử chưa có test cụ thể, TC-128.) → Đã trả lời phần dừng ngay; phần lịch sử: mở lại thì bot trả lời bù (Q6 requirements.md, chốt 2026-11-29).
- [x] **Câu hỏi 2 – Thứ tự Tab:** AC-05.1 ghi "menu → ô nhập → Gửi → nút đóng", còn design 4.7 ghi "Bắt đầu lại → Đóng → tin → menu → ô nhập → Gửi" (theo thứ tự hiển thị, đóng ở đầu khung). Test theo design (TC-166); xin xác nhận sửa lại AC-05.1.
- [x] **Câu hỏi 3 – Dán quá 200 ký tự và ký tự đặc biệt:** `maxLength` cắt cứng còn 200 (đếm UTF-16 nên một emoji tính 2). Chấp nhận cắt, hay cần từ chối cả đoạn dán và báo lỗi? (TC-079, TC-080.)
- [x] **Câu hỏi 4 – Khách chat rồi đăng nhập:** design đổi `owner` nên lịch sử chat của khách chưa đăng nhập bị xoá sau khi đăng nhập (kể cả luồng AC-02.4: bấm "Mở Đơn của tôi" → đăng nhập → quay lại, khung đóng và lịch sử mất). BR-09 chỉ nói xoá khi đăng xuất. Chấp nhận mất lịch sử này không? (TC-098.)
- [x] **Câu hỏi 5 – Quay lại sau trang ẩn widget:** nhân viên đang mở khung ở `/staff/tasks`, bấm link tới `/staff/scan` (widget biến mất), rồi quay lại. Khung nên mở hay đóng, hội thoại còn không? Requirements chưa quy định (TC-035). → Đã trả lời 2026-11-29: khung đóng, hội thoại giữ (Q7 requirements.md).
- [x] **Câu hỏi 6 – Điện thoại xoay ngang:** màn 667×375 (≥ 640px) dùng chế độ máy tính với chiều cao còn 279px. Chấp nhận, hay đổi ngưỡng toàn màn hình theo cả chiều cao? (TC-029.)
- [x] **Câu hỏi 7 – FPS guard khi tab ẩn:** đang đo 2 giây đầu mà người dùng chuyển tab (`frameloop="never"`) thì không được báo `slow` nhầm. Design chưa nói; QA đề xuất hoãn đo khi tab ẩn. Xin Tech Lead / BA xác nhận (chưa có TC riêng; sẽ thêm khi chốt).
- [x] **Câu hỏi 8 – Requirements còn ghi ngưỡng cũ:** BR-13 và AC-04.3 vẫn ghi `hardwareConcurrency ≤ 2`, trong khi QT-3 đã chốt `≤ 4` + `saveData`. Test viết theo QT-3 (TC-133); đề nghị BA cập nhật requirements.md cho khớp.
- [x] **Câu hỏi 9 – Tiêu chí "mượt, không giật, không nháy" (AC-04.2, AC-04.4):** chưa có số đo. QA đề xuất kiểm tay: khi đổi trạng thái / đổi 2.5D → 3D không có khung hình trống, CLS khung = 0, FPS ≥ 30 sau chuyển (TC-124, TC-151). Xin xác nhận ngưỡng.
- [x] **Câu hỏi 10 – Tên người dùng rỗng:** AC-02.1 chỉ ghi "Chào <tên>, …". QA mong đợi tên rỗng / chỉ khoảng trắng → dùng "Chào bạn, …" (TC-038). Xin xác nhận.

## Bug

| Mã | Mức độ | Mô tả | File nghi ngờ |
| --- | --- | --- | --- |
| BUG-CW-01 | Trung bình | Dưới 640px (chế độ modal), khung đang mở mà lăn chuột / vuốt trên phần header (vùng không cuộn được) thì trang phía sau vẫn cuộn. Mong đợi (AC-01.3, TC-019): trang sau không cuộn. | `web/src/features/chat-widget/components/chat-panel.tsx` (Dialog Radix không có Overlay; không có `data-scroll-locked` trên `body`, `overflow` của `body` là `visible`) |

**Tái hiện BUG-CW-01:** build local, mở `/venues` ở 375×667, bấm nút nổi, rồi đặt chuột tại (10, 10) (header khung) và lăn bánh xe 600px. Thực tế: `window.scrollY` = 600. Mong đợi: 0. Cùng thao tác với chuột trên nút (187, 300) hoặc vùng tin nhắn (187, 600) thì `scrollY` = 0 (đúng). Chưa kiểm cử chỉ vuốt trên thiết bị thật (TC-020 thủ công). Test tự động TC-019 chỉ kiểm `aria-hidden`, chưa kiểm khoá cuộn (jsdom không tái hiện được).

**TC chưa phủ trọn bằng test tự động (đã chấp nhận):** TC-056 dùng spy `fetch` / XHR thay MSW; TC-062 kiểm theo cách khác do menu ẩn khi bot đang trả lời (lệch thiết kế số 6 trong progress.md). TC-108, TC-116, TC-168 đã được QA bổ sung test (3 test linh vật + 2 test đọc màn hình trong `chat-panel.test.tsx`, 1 file mới `chat-panel.script-change.test.tsx`).

## Kiểm tra trình duyệt sơ bộ (QA, Chromium headless, bản build local `next start -p 5610`, API :5000 đang chạy)

Chỉ là kiểm sơ bộ, các TC thủ công vẫn để "chờ nghiệm thu" cho chủ dự án (thiết bị thật, NVDA / VoiceOver, bàn phím ảo, Firefox, Lighthouse).

| Kiểm tra | TC liên quan | Kết quả |
| --- | --- | --- |
| Nút nổi 56×56, góc dưới phải 1280×800 (x 1208, y 728); 375px nằm trên BottomNav (y 539) | TC-006 | Đạt |
| Chưa chạm nút: không có request chunk `three` / `chat-panel` | TC-159 | Đạt |
| Mở: hộp thoại tên "Trò chuyện với Rái Cá", 380×600, focus ở ô nhập, menu khách 7 mục đúng thứ tự, trang vẫn đúng 1 `h1` | TC-016, 023, 036, 015 | Đạt |
| Gõ "huy don", "HUỶ ĐƠN", "dat dinh ky" ra đúng câu; "thời tiết" ra "chưa hiểu" | TC-066..072 | Đạt |
| Dán 250 ký tự: giữ 200; `<script>alert(1)</script>` hiện thành chữ, không thêm phần tử `script` | TC-079, 080, 087 | Đạt |
| Esc đóng, focus về nút nổi; mở lại còn đủ 13 tin; `sessionStorage["sfc-chat:v1"]` đúng cấu trúc | TC-021, 026, 094 | Đạt |
| 375×667: khung phủ kín 375×667, `scrollWidth` 375, Tab 25 lần luôn trong khung, Esc đóng | TC-019, 020, 176 | Đạt (trừ khoá cuộn: BUG-CW-01) |
| Dark mode (375px): khung nền `rgb(20, 35, 26)`, đổi theo giao diện tối | TC-173 | Đạt (chưa đo tương phản) |
| Link trong câu trả lời ở 375px làm khung đóng | TC-060 | Đạt |
| Reduced motion: dùng 2.5D, chữ trả lời hiện ngay, không tải chunk three | TC-123, 147, 160 | Đạt |
| `/offline` không có nút; `/login`, `/booking/new` có nút | TC-002, 004 | Đạt |
| `/staff/scan`: chưa đăng nhập bị chuyển sang `/login` nên không kiểm được ẩn nút ở trang thật (đã có unit test) | TC-002, 003 | Chưa kiểm (cần đăng nhập `staff@demo.local`) |
| Bản 3D | TC-124, 141, 148..151 | Không kiểm được: Chromium headless chỉ có SwiftShader, `failIfMajorPerformanceCaveat` loại nên về 2.5D (đúng thiết kế). Cần máy có GPU |
| Console: không lỗi trong cả 4 phiên | TC-163 | Đạt |

## Kết quả lệnh
```
web: npm run lint            -> pass (0 lỗi)
web: npx tsc --noEmit        -> pass
web: npm test                -> 192 file, 2822 test pass (trước khi QA thêm: 191 file, 2816 test; thêm 6 test)
web: npm run build           -> pass (cần SITE_URL, vd SITE_URL=http://localhost:5610; thiếu thì next.config báo lỗi theo thiết kế)
api: npm run typecheck       -> pass
```
Ghi chú: jsdom in "Not implemented: navigation" ở một test (không làm fail, có sẵn từ trước).
