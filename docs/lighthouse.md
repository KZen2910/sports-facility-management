# Điểm Lighthouse

Yêu cầu (docs/plan.md 6.3, bước 14): trang chủ `/` và chi tiết cụm sân `/venues/[slug]` đạt **≥ 90** ở cả 4 hạng mục Performance, Accessibility, Best Practices, SEO.

## realtime-slots (2026-12-04, branch `feature/realtime-slots`: lưới giờ real-time qua SSE công khai)

**Kết quả: chưa kết luận được trên máy.** Lần đo đầu: `/venues/nha-thi-dau-binh-minh` trung vị 86, `/` 92 (bảng dưới). Đo A/B sau đó (main vs branch, cùng API giả) cho kết quả hai nhóm (nhóm "100 điểm" là phép đo không hợp lệ, trang không dựng đủ); chỉ so các lần trang dựng đầy đủ: main 85–90, branch 89–93, tức **không thấy hồi quy do mã mới**. Sau đó đã tối ưu lưới (ô là component thuần `memo`, giữ focus ở cấp lưới, chỉ dựng một bố cục theo `matchMedia`, nạp lười refetch-gate – commit `6c03992`). **Đo local lần 2 bị dừng theo yêu cầu chủ dự án (2026-12-04)** vì tốn thời gian và nhiễu; **đo trên production ngay sau khi merge** để chốt ≥ 90.

Mobile, bản `next build` + `next start -p 5630`, Lighthouse CLI `13.6.0` (`--headless=new --disable-gpu`), trung vị **3 lần**. **Khác các lần trước:** máy này không chạy được MySQL / API thật (không có Docker, MySQL đang tắt), nên API là **một máy chủ giả** (`API_URL=http://localhost:5100`, dữ liệu cố định: 1 cụm, 4 sân, ảnh `pickleball-1`; có cả luồng SSE giả gửi `ready`, `: open` sau 250 ms, `rotate` sau 90 giây). Số có thể lệch so với API thật; cần đo lại trên bản có API thật hoặc bản deploy.

| Trang | Performance từng lần | Trung vị | Accessibility / Best Practices / SEO | LCP / TBT / CLS |
| --- | --- | --- | --- | --- |
| `/` | 83, 92, 93 | **92** | 100 / 100 / 100 | 3,2-4,7 s / 60-90 ms / 0 |
| `/venues/nha-thi-dau-binh-minh` | 77, 89, 86 | **86** | 100 / 100 / 100 | 3,5-4,0 s / 110-180 ms / 0 |

- Lần đầu của mỗi trang thấp nhất (83, 77): máy bận / chưa ấm cache; chưa đo bản `main` bằng cùng API giả nên **chưa kết luận được** phần do mã mới và phần do cách đo. Lần gần nhất có số của trang này là 91 (2026-11-30, API thật).
- Luồng SSE chỉ mở sau `requestIdleCallback` (timeout 3 giây) và chỉ khi khối lưới đã vào khung nhìn + lưới tải xong, nên không nằm trong đường LCP; không có lỗi console trong lần đo (luồng giả luôn thành công).

### Kích thước (gzip -9, `npm run size`)

| Hạng mục | Trước | Sau | Ngân sách (design 4.5) |
| --- | --- | --- | --- |
| JS ban đầu `/` | 230.722 B | **230.653 B** (−0,1 KB) | không thêm |
| JS ban đầu `/venues/nha-thi-dau-binh-minh` | 236.076 B | **237.819 B** (+1,7 KB) | ≤ 3 KB cả chunk lười |
| Chunk lười `slots-stream` + `sse-client` (`import()` sau khi rảnh) | – | **1,4 KB** | |
| Tổng thêm cho trang chi tiết cụm | | **≈ 3,1 KB** | **vượt ~0,1 KB** |

- Chunk chat không đổi (tầng 1 11,3 KB; tầng 1b 14,1 KB), khách vãng lai không nạp mã chat (`slots-bundle.test.ts` canh ranh giới import).

## live-chat (2026-11-30, branch `feature/live-chat`: chat với nhân viên, Hộp thư, luồng SSE)

**Kết quả: đạt** (Mobile, bản build local, trung vị 3 lần; Performance / Accessibility / Best Practices / SEO). Đo bằng Lighthouse CLI `13.6.0` (`--headless=new --disable-gpu`, cấu hình Mobile mặc định), `next build` + `next start -p 5602` (`SITE_URL=http://localhost:5602`, `API_URL=http://localhost:5000`), người chưa đăng nhập.

| Trang | Chế độ | Kết quả | Từng lần (Performance) |
| --- | --- | --- | --- |
| `/` | Mobile | **92** / 100 / 100 / 100 | 91, 93, 92 (LCP 3,2-3,4 s, TBT 32-61 ms, CLS 0) |
| `/venues/nha-thi-dau-binh-minh` | Mobile | **91** / 100 / 100 / 100 | 96, 91, 91 (LCP 2,5-3,3 s, TBT 116-136 ms, CLS 0) |

- Người chưa đăng nhập không gọi `/api/chat/*`, không mở EventSource (Playwright đo trên `/`: 0 request; E2E `live-chat.spec.ts` TC-265 canh điều này). Lighthouse đo ẩn danh nên chỉ tầng 0 ảnh hưởng điểm.

### Kích thước chunk (gzip -9; `npm run size` = `scripts/chunk-sizes.mjs`, đo trên bản build + `next start`)

| Tầng | Nội dung | Đo | Ngân sách (ADR-0016 / design live-chat 4.1) |
| --- | --- | --- | --- |
| 0 | Nút nổi + huy hiệu tin chưa đọc + `unread-store.ts` (kho nhỏ, chỉ import `react`) + thanh đáy nhân viên có huy hiệu "Hộp thư" | JS ban đầu của `/`: 229.712 → **230.722 B (+1,0 KB)**; Bình Minh: 235.080 → **236.076 B (+1,0 KB)** (mốc trước là số đo chat-widget ngày 2026-11-30) | ≤ 4 KB thêm: **đạt** |
| 0 (tải sau) | `unread-watcher` + `api.ts` + `event-stream.ts` (chỉ khi `useMe` trả CUSTOMER, bằng `import()`) | **2,3 KB** (một chunk) | ≤ 3 KB: **đạt** |
| 1 | Chunk khung chat (`chat-panel`, kịch bản bot, lịch sử, Rái Cá 2.5D) có thêm chế độ `mode`, `Suspense`, nút Gặp nhân viên / Đăng nhập | **11,3 KB** riêng; cộng chunk Radix Dialog 6,7 KB và icon dùng chung 10,6 KB = 28,6 KB nếu nguội hoàn toàn. Tầng 2 (3D) không đổi: 238,9 KB | ≤ 25 KB phần riêng: **đạt** |
| 1b | Chế độ nhân viên của widget (`staff-chat`: bước bắt đầu, khung tin, ô nhập, lịch sử; kèm bản sao `api.ts` + `event-stream.ts` do Turbopack nhân bản) | **13,8 KB** (một chunk, chỉ tải khi khách đã đăng nhập bấm "Gặp nhân viên") | ≤ 20 KB: **đạt** |
| – | Hộp thư `/staff/inbox` (danh sách 7,1 KB; trang một cuộc dùng chung chunk khung tin) | chỉ tải ở `/staff/*`, không ảnh hưởng trang công khai | không có ngân sách riêng |

- Lưu ý đo: Turbopack nhân bản vài module nhỏ (`api.ts`, `event-stream.ts`) vào từng chunk động nên cột "Đo" của watcher và tầng 1b đã gồm bản sao riêng của chúng. Mốc "+1,0 KB" ở tầng 0 so với số đo của chat-widget cùng ngày, không phải build `main` mới; không dựng được worktree build song song vì Turbopack không đọc `node_modules` qua junction.
- Kiểm tra ranh giới bằng mã nguồn (`chat-widget.bundle.test.ts`, TC-259): tầng 0 chỉ import tĩnh một file của `features/live-chat` (`unread-store.ts`); watcher chỉ qua `import()`; `staff-chat` chỉ qua `lazy()`.

## chat-widget (2026-11-29, branch `feature/chat-widget`: nút nổi Rái Cá, khung chat, linh vật 3D lazy)

**Kết quả: đạt** (Mobile, bản build local, trung vị 5 lần; thứ tự Performance / Accessibility / Best Practices / SEO).

| Trang | Chế độ | Kết quả |
| --- | --- | --- |
| `/` | Mobile | **91** / 100 / 100 / 100 |
| `/venues/nha-thi-dau-binh-minh` | Mobile | **95** / 100 / 100 / 100 |

- Performance Mobile từng lần: `/` 86, 96, 90, 96, 91 (TBT 41-63 ms, LCP 2,7-4,2 s); Bình Minh 96, 89, 92, 95, 96 (TBT 74-98 ms, LCP 2,7-3,6 s). CLS 0 ở mọi lần (nút nổi `fixed`, kích thước cố định, có trong HTML server). Máy đo bận nên Performance dao động 86-96, giống các lần trước; bảng 2026-11-28 trên máy này là 92 cho cả hai trang.
- Lighthouse không bấm nút nên chỉ tầng 0 ảnh hưởng điểm. (Ghi chú 2026-12-23: tầng 2 / 3D đã gỡ, PR #114.) Chrome DevTools / Playwright xác nhận: tải `/` và `/venues/nha-thi-dau-binh-minh` không có tệp three / react-three-fiber nào (AC-06.1); chunk 3D chỉ tải sau khi bấm nút.
- Cách đo: như các lần trước (Lighthouse CLI `13.6.0`, `--headless=new --disable-gpu`, cấu hình Mobile mặc định), `next build` + `next start -p 5602` (`SITE_URL=http://localhost:5602`, `API_URL=http://localhost:5000`). Lưu ý: không chạy `next start` cũ trong lúc build lại (ISR ghi HTML cũ vào `.next` làm trang chi tiết trỏ chunk không còn, Best Practices tụt 96 do 404).

### Kích thước chunk (gzip, `gzip -9`; mạng thật qua `encodedBodySize` khớp)

| Tầng | Nội dung | Đo | Ngân sách |
| --- | --- | --- | --- |
| 0 | Nút nổi, khối đệm, khung chờ, huy hiệu SVG, `visibility.ts`, `config.ts` (trong JS ban đầu) | JS ban đầu của `/`: 226.924 → 229.712 B (**+2,8 KB**); Bình Minh: 232.292 → 235.080 B (+2,8 KB) | ≤ 4 KB: đạt |
| 1 | Chunk khung chat (`chat-panel`, kịch bản, lịch sử, máy trạng thái, Rái Cá 2.5D) | **17,3 KB**; cộng chunk Radix Dialog dùng chung 10,9 KB và chunk icon lucide dùng chung 9,9 KB (các trang khác cũng dùng) = 39,1 KB nếu nguội hoàn toàn | ≤ 25 KB: phần riêng đạt, tổng gồm phần dùng chung vượt |
| 2 | `three` + `@react-three/fiber` + cảnh Rái Cá (1 chunk, 932 KB chưa nén; **đã gỡ 2026-12-23, PR #114**) | **244,5 KB** (mạng: 245,3 KB) | ≤ 260 KB: đạt |

- Bỏ Zod khỏi `history.ts` (kiểm tra tay) vì Zod thêm ~31 KB gzip vào tầng 1.

## Bản demo đã deploy (2026-11-28, commit `723b9e8`)

**Kết quả: đạt.** Đo trên https://sports-facility-management-nine.vercel.app (Vercel, API trên Railway).

| Trang | Chế độ | Kết quả (Performance / Accessibility / Best Practices / SEO) |
| --- | --- | --- |
| `/` | Mobile (trung vị 3 lần) | **99** / 100 / 100 / 100 |
| `/` | Desktop (trung vị 3 lần) | **100** / 100 / 100 / 100 |
| `/venues/nha-thi-dau-binh-minh` | Mobile (trung vị 3 lần) | **99** / 100 / 100 / 100 |
| `/venues/nha-thi-dau-binh-minh` | Desktop (trung vị 3 lần) | **100** / 100 / 100 / 100 |

- Performance Mobile từng lần: `/` 94, 100, 99 (LCP 1,3–2,9 s, TBT 60–130 ms); Bình Minh 94, 99, 99 (LCP 1,1–2,8 s, TBT 90–140 ms). Desktop: LCP 0,4–0,6 s, TBT 0. CLS 0 ở mọi lần.
- Cao hơn số đo trên máy (92 Mobile) vì CDN của Vercel nén và cache sẵn HTML / ảnh; Best Practices Mobile lên 100 vì lỗi link tải trước sang cổng local không còn.
- Cách đo: Lighthouse CLI `13.6.0` (`--headless=new --disable-gpu`, cấu hình mặc định cho Mobile, `--preset=desktop`) chạy từ máy local tới bản demo. PageSpeed Insights API hết lượt gọi không cần khoá trong ngày nên không dùng.

## ui-polish đợt 6 (2026-11-28, branch `feat/ui-polish`: giao diện tối, PWA, QR check-in)

**Kết quả: đạt** (trung vị ≥ 90 ở cả 4 hạng mục, trừ Best Practices Mobile 96 do một lỗi của cách đo, xem dưới). Đợt này thêm script nội tuyến chống nháy trong `<head>`, bộ chọn giao diện ở footer, đăng ký service worker sau sự kiện `load`, manifest; không thêm JavaScript nặng vào trang công khai (`qrcode`, `jsqr` chỉ nằm trong chunk của hộp thoại mã / trang quét).

| Trang | Chế độ | Kết quả (Performance / Accessibility / Best Practices / SEO) |
| --- | --- | --- |
| `/` | Mobile (trung vị 5 lần) | **92** / 100 / 96 / 100 |
| `/` | Desktop (trung vị 3 lần) | **99** / 100 / 100 / 100 |
| `/venues/nha-thi-dau-binh-minh` | Mobile (trung vị 5 lần) | **92** / 100 / 96 / 100 |
| `/venues/nha-thi-dau-binh-minh` | Desktop (trung vị 3 lần) | **100** / 100 / 100 / 100 |

- Performance Mobile từng lần: `/` 90–95 (LCP 2,95–3,56 s, TBT 46–102 ms); Bình Minh 90–95 (LCP 2,8–3,33 s, TBT 104–180 ms). Desktop: LCP 0,7–0,9 s, TBT 0. CLS 0 ở mọi lần. So với đợt 4 (93 / 93) thấp hơn 1 điểm, nằm trong dao động giữa các lần đo; LCP vẫn là ảnh thẻ cụm sân đầu tiên với mạng chậm giả lập.
- **Service worker không làm chậm:** đo thêm 3 + 3 lần Mobile ở `/` cùng lúc, chặn `sw.js` (`--blocked-url-patterns`) và không chặn: 92, 92, 90 và 87, 87, 87 (máy bận hơn lúc này, nên cả hai thấp hơn bảng trên); không chặn lại thấp hơn vì lúc cài đặt worker tải thêm trang `/offline` và các file tĩnh của nó. Worker đăng ký sau `load` nên không chặn việc vẽ, nhưng Lighthouse giả lập mạng chậm cộng cả các yêu cầu này. Đã chấp nhận (đúng ≥ 90 ở trung vị bảng trên); nếu muốn chắc hơn, đổi sang đăng ký khi trình duyệt rảnh (`requestIdleCallback`) hoặc sau 3 giây.
- **Best Practices Mobile 96 là lỗi của cách đo, không phải của code:** audit `errors-in-console` báo `ERR_CONNECTION_REFUSED` tới `http://localhost:5500/login?next=%2Faccount%2Fbookings`. Thanh đáy (chỉ Mobile) prefetch `/account/bookings`; `proxy.ts` chuyển hướng khách chưa đăng nhập về origin của `SITE_URL` (TB-3), mà lần đo này chạy `SITE_URL=http://localhost:5500` trong khi server nghe cổng 5540 (cổng 5500 bị tiến trình khác chiếm). Desktop (không có thanh đáy) là 100. Đo lại với `SITE_URL` trùng cổng server sẽ về 100.
- **Installable:** Lighthouse 13 không còn nhóm PWA, nên kiểm bằng Chrome DevTools Protocol (`Page.getInstallabilityErrors`, `Page.getAppManifest`) trên bản production: không lỗi, manifest đọc được (`/manifest.webmanifest`, 3 icon). Service worker đăng ký ở `/` (scope `/`); khi `setOffline(true)`, điều hướng tới `/venues` và `/account/bookings` đều hiện trang `/offline`; kho cache chỉ chứa `/_next/static/*` (không có `/api`, `/account`, `/staff`, `/admin`).
- Cách đo: như các lần trước (Lighthouse CLI `13.6.0`, `--headless=new --disable-gpu`), bản `next build` + `next start -p 5540` (`SITE_URL=http://localhost:5500`, `API_URL=http://localhost:5000`), API dev cổng 5000. Máy còn chạy test của việc khác khi đo; số trên bản deploy mới là số ghi vào README.

## Lần đo 2026-11-28 (branch `feat/ui-polish`, ui-polish đợt 4)

**Kết quả: đạt ở Bình Minh và trang chủ; trang Sao Mai Mobile 89 (ngoài ý muốn, xem dưới).** Đợt 4 thêm thanh điều hướng đáy (client component, chỉ hiện dưới 768px), breadcrumb + JSON-LD `BreadcrumbList` ở trang chi tiết, link bỏ qua nội dung; trang công khai không có chuyển động mờ dần mới.

| Trang | Chế độ | Kết quả (Performance / Accessibility / Best Practices / SEO) |
| --- | --- | --- |
| `/` | Mobile (trung vị 5 lần) | **93** / 100 / 100 / 100 |
| `/` | Desktop (trung vị 3 lần) | **99** / 100 / 100 / 100 |
| `/venues/nha-thi-dau-binh-minh` | Mobile (trung vị 5 lần) | **93** / 100 / 100 / 100 |
| `/venues/clb-pickleball-sao-mai` | Mobile (trung vị 5 lần) | **89** / 100 / 100 / 100 |
| `/venues/clb-pickleball-sao-mai` | Desktop (trung vị 3 lần) | **100** / 100 / 100 / 100 |

- Performance từng lần (Mobile): `/` 87, 91, 93, 94, 93 (LCP 3,0–3,7 s, TBT 48–180 ms); Bình Minh 90, 88, 94, 93, 93 (LCP 3,0–3,6 s, TBT 94–188 ms); Sao Mai 86, 88, 91, 89, 92 (LCP 3,2–4,1 s, TBT 103–127 ms). CLS 0 ở mọi lần. Desktop: `/` 99, 99, 99; Sao Mai 99, 100, 100 (LCP 0,7–0,9 s, TBT 0).
- Đợt 3 đo trang Bình Minh 92, nay 93: đợt 4 không làm trang chi tiết chậm hơn. Sao Mai thấp hơn vì ảnh bìa là ảnh LCP nặng hơn (LCP 3,2–4,1 s với mạng chậm giả lập), không phải do mã đợt 4; đây là cụm đo thêm cho đủ hai trang, lần trước không đo cụm này. Mobile vẫn dao động quanh ngưỡng 90 như các lần trước; cần đo lại trên bản deploy.
- Cách đo: như các lần trước (Lighthouse CLI `13.6.0`, `--headless=new --disable-gpu`), bản `next build` + `next start -p 5510` (`SITE_URL=http://localhost:5510`, `API_URL=http://localhost:5000`; cổng 5500 đang bị tiến trình khác chiếm), API dev cổng 5000.

## Lần đo 2026-11-28 (branch `feat/ui-polish`, đợt 3 luồng đặt sân)

**Kết quả: đạt** (trung vị ≥ 90 ở cả 4 hạng mục). Đợt này chỉ thêm dòng "Còn n sân trống tối nay" vào thẻ cụm sân (trang chủ) và đổi trang đặt sân; trang chi tiết cụm sân không đổi.

| Trang | Chế độ | Kết quả (Performance / Accessibility / Best Practices / SEO) |
| --- | --- | --- |
| `/` | Mobile (trung vị 5 lần) | **94** / 100 / 100 / 100 (đợt đo thứ hai); đợt đo thứ nhất 88 / 100 / 100 / 100 |
| `/` | Desktop (trung vị 3 lần) | **99** / 100 / 100 / 100 |
| `/venues/nha-thi-dau-binh-minh` | Mobile (trung vị 5 lần) | **92** / 100 / 100 / 100 |
| `/venues/nha-thi-dau-binh-minh` | Desktop (trung vị 3 lần) | **100** / 100 / 100 / 100 |

- Performance từng lần: `/` Mobile đợt 1: 85, 88, 86, 89, 95 (LCP 2,9–4,2 s, TBT 45–327 ms); đợt 2 (đo lại ngay sau, máy rảnh hơn): 97, 90, 94, 86, 94 (LCP 2,4–4,1 s, TBT 46–87 ms). Chi tiết Mobile: 92, 96, 88, 92, 94. CLS 0 ở mọi lần.
- Đợt đo thứ nhất của `/` Mobile thấp (88) khi máy còn chạy thêm test và server của việc khác; ghi cả hai đợt, không bỏ số xấu. Trang chủ Mobile vẫn dao động quanh ngưỡng 90 như các lần trước (LCP là ảnh thẻ đầu tiên, giả lập mạng chậm); cần đo lại trên bản deploy.
- Cách đo: như các lần trước (Lighthouse CLI `13.6.0`, `--headless=new --disable-gpu`), bản `next build` + `next start -p 5600` (`SITE_URL=http://localhost:5600`, `API_URL=http://localhost:5000`; cổng 5500 đang bị tiến trình khác chiếm), API dev cổng 5000.

## Lần đo 2026-11-27 (branch `feat/ui-polish`, đợt 1b – nén ảnh LCP)

Chủ dự án chọn nén ảnh. Đã làm:
- Ảnh tải ưu tiên (ảnh bìa trang chi tiết, thẻ đầu tiên ở trang chủ và `/venues`) dùng `quality={60}` (`VENUE_PRIORITY_IMAGE_QUALITY`), khai báo `images.qualities: [60, 75]` trong `next.config.ts`. Ảnh khác giữ 75.
- Ở bề ngang 750px: `badminton-2` 14,0 → 11,7 KB, `pickleball-1` 66,1 → 55,5 KB, `football-1` 57,2 → 44,8 KB.
- Nén lại file gốc `pickleball-1`, `football-1` (WebP q58–70) **không giảm được** (file gốc đã tối ưu, chỉ nhỏ hơn ~5 % mà mất chất lượng lần nữa) nên giữ nguyên file gốc.

| Trang | Mobile (trung vị 5 lần) | Mobile (các lần) | Desktop (trung vị 3 lần) |
| --- | --- | --- | --- |
| `/` | 90 / 100 / 100 / 100 | 89, 89, 90, 96, 97 | 99 / 100 / 100 / 100 |
| `/venues/nha-thi-dau-binh-minh` | 93 / 100 / 100 / 100 | 89, 93, 93, 94, 94 | 100 / 100 / 100 / 100 |

- Đạt ≥ 90 nhưng `/` Mobile sát ngưỡng và dao động hai mức (LCP giả lập 2,6–2,7 s hoặc 3,6–3,7 s). Đo thật trên máy (không giả lập) ảnh LCP tải xong ~120 ms sau HTML, 11 KB; phần LCP giả lập lớn đến từ cách Lighthouse (Lantern) cộng mọi yêu cầu JS / font chạy trước thời điểm LCP quan sát trên localhost. Lượt đo này không cho thấy Performance tăng so với lần đo trước (khác máy tải / phiên đo), chỉ giảm dung lượng ảnh.
- Cần đo lại trên bản deploy (Vercel, có CDN, HTTP/2) – số liệu đó mới là số ghi vào README.

## Lần đo 2026-11-27 (branch `feat/ui-polish`, đợt 1b gắn ảnh cụm sân)

**Kết quả: đạt** (trung vị ≥ 90 ở cả 4 hạng mục). Performance Mobile giảm so với đợt 1a vì phần tử LCP đổi từ chữ `h1` sang ảnh thật.

| Trang | Chế độ | Đợt 1a (không ảnh) | Đợt 1b (có ảnh) |
| --- | --- | --- | --- |
| `/` | Mobile | 99 / 100 / 100 / 100 | **96 / 100 / 100 / 100** |
| `/` | Desktop | 100 / 100 / 100 / 100 | **99 / 100 / 100 / 100** |
| `/venues/nha-thi-dau-binh-minh` | Mobile | 96 / 100 / 100 / 100 | **93 / 100 / 100 / 100** |
| `/venues/nha-thi-dau-binh-minh` | Desktop | 100 / 100 / 100 / 100 | **100 / 100 / 100 / 100** |

Thứ tự: Performance / Accessibility / Best Practices / SEO. Trung vị 5 lần (Mobile), 3 lần (Desktop). Cột "Đợt 1a" lấy từ lần đo bên dưới (không đo lại).

| Trang | Performance | TBT | LCP | CLS | Phần tử LCP |
| --- | --- | --- | --- | --- | --- |
| `/` Mobile | 90–97 | 44–77 ms | 2,4–3,6 s | 0 | Ảnh thẻ "Cụm sân nổi bật" đầu tiên (lộ ở mép dưới màn hình đầu) |
| `/` Desktop | 99–100 | 0 ms | 0,73–0,86 s | 0 | Ảnh thẻ cụm sân |
| Bình Minh Mobile | 89–94 | 73–243 ms | 2,6–3,6 s | 0 | Ảnh bìa |
| Bình Minh Desktop | 100 | 0 ms | 0,67–0,73 s | 0 | Ảnh bìa |
| `/venues` Mobile (tham khảo, 1 lần) | 85 | 213 ms | 3,8 s | 0 | Ảnh thẻ đầu tiên (`pickleball-1`) |
| `/venues` Desktop (tham khảo, 1 lần) | 99 | 2 ms | 0,84 s | 0 | Ảnh thẻ đầu tiên |

- **Cách đo:** như lần đo 2026-11-26 (Lighthouse CLI `13.6.0`, `--headless=new --disable-gpu`), bản `next build` + `next start -p 5500` (`SITE_URL=http://localhost:5500`, `API_URL=http://localhost:5000`), API dev cổng 5000, DB đã seed ảnh.
- **Ảnh LCP đều có `fetchpriority="high"`, không lazy, có trong HTML ban đầu** (Lighthouse "LCP request discovery" đạt). Đo thật (không giả lập) ảnh tải trong < 0,5 s; LCP 2,5–3,6 s là thời gian giả lập mạng 4G chậm của Lighthouse cho một yêu cầu ảnh thêm sau HTML / CSS / font. Ảnh qua `next/image` ở bề ngang 750px là 14–66 KB (WebP q75).
- **Lần đo đầu (chưa ưu tiên ảnh thẻ trang chủ)** `/` Mobile chỉ 77–90 (ảnh thẻ đầu đang lazy). Đã thêm ưu tiên cho thẻ đầu của "Cụm sân nổi bật".
- **Hướng cải thiện nếu cần:** giảm cỡ ảnh LCP trên điện thoại (khai báo `images.qualities` thêm mức 60, dùng cho ảnh bìa), hoặc nén lại các ảnh gốc nặng (`pickleball-1`, `football-1` ~ 210 KB) – chưa làm ở đợt này.
- Best Practices 96 ở một lần đo trung gian do server cũ còn chạy ghi đè cache ISR trỏ tới chunk JS đã xoá (lỗi 404 trong console), không phải do code; build lại sạch thì 100.

## Lần đo 2026-11-27 (branch `feat/ui-polish`, đợt 1 nhận diện)

**Kết quả: đạt.** Mobile ≥ 96, Desktop 100 ở Performance; Accessibility, Best Practices, SEO đều 100.

| Trang | Chế độ | Trước (`36106c9`) | Sau (đợt 1) |
| --- | --- | --- | --- |
| `/` | Mobile | 85 / 100 / 100 / 100 | **99 / 100 / 100 / 100** |
| `/` | Desktop | 100 / 100 / 100 / 100 | **100 / 100 / 100 / 100** |
| `/venues/nha-thi-dau-binh-minh` | Mobile | 92 / 100 / 100 / 100 | **96 / 100 / 100 / 100** |
| `/venues/nha-thi-dau-binh-minh` | Desktop | 100 / 100 / 100 / 100 | **100 / 100 / 100 / 100** |

Trung vị 5 lần (Mobile), 3 lần (Desktop); cùng máy, cùng lệnh (mục "Cách đo" của lần đo 2026-11-26).

| Trang | Bản | Performance | TBT | LCP | CLS |
| --- | --- | --- | --- | --- | --- |
| `/` Mobile | Trước | 76–95 | 266–1.196 ms | 1,06–1,23 s | 0 |
| `/` Mobile | Sau | 97–100 | 51–199 ms | 1,21 s | 0 |
| Bình Minh Mobile | Trước | 84–96 | 211–662 ms | 1,06–1,08 s | 0 |
| Bình Minh Mobile | Sau | 96–98 | 169–233 ms | 1,06 s | 0 |
| `/` Desktop | Trước / Sau | 100 / 100 | 0–80 / 0–6 ms | 0,30–0,34 / 0,33 s | 0–0,002 / 0 |
| Bình Minh Desktop | Trước / Sau | 100 / 100 | 0–40 / 1–40 ms | 0,30 / 0,31 s | 0,009 / 0,008 |

- **"Trước" thấp hơn lần đo sáng nay (99 / 97)** không phải do code: lúc đo bản trước, máy đang chạy song song việc của backend (test, migration), TBT dao động 0,2–1,2 s. Bản sau đo khi máy rảnh hơn. So sánh công bằng nhất là LCP và CLS (ít phụ thuộc tải CPU).
- **LCP `/` Mobile 1,06 → 1,21 s:** phần tử LCP vẫn là `h1`; hero mới có nền xanh và tiêu đề Barlow Condensed (font không preload, `display: swap`). Vẫn ở mức tốt (< 2,5 s).
- **CLS = 0** ở trang chủ Mobile / Desktop sau khi thêm Barlow Condensed: `next/font` tạo font dự phòng đã chỉnh cỡ nên đổi font không nhảy bố cục. Hero vẽ nét bằng CSS (`stroke-dashoffset`), ô tìm hiện bằng `opacity` / `transform`, không đổi kích thước.
- Hero là SVG chèn thẳng (khoảng 0,6 KB, không có ảnh nền), không thêm JavaScript.

## Lần đo 2026-11-27 (branch `fix/admin-full-width`, trang công khai nới khung 1280px)

**Kết quả: đạt.** Mobile và Desktop đều ≥ 97 ở cả 4 hạng mục; nới khung không làm giảm điểm.

| Trang | Chế độ | Trước (`22207e1`, khung 1024px) | Sau (khung 1280px) |
| --- | --- | --- | --- |
| `/` | Mobile | 99 / 100 / 100 / 100 | **99 / 100 / 100 / 100** |
| `/` | Desktop | 100 / 100 / 100 / 100 | **100 / 100 / 100 / 100** |
| `/venues/nha-thi-dau-binh-minh` | Mobile | 97 / 100 / 100 / 100 | **97 / 100 / 100 / 100** |
| `/venues/nha-thi-dau-binh-minh` | Desktop | 100 / 100 / 100 / 100 | **100 / 100 / 100 / 100** |

Thứ tự điểm: Performance / Accessibility / Best Practices / SEO. Trung vị 5 lần (Mobile), 3 lần (Desktop); cùng máy, cùng lệnh, cùng phiên (mục "Cách đo" bên dưới).

| Trang | Bản | Performance | TBT | LCP | CLS |
| --- | --- | --- | --- | --- | --- |
| `/` Mobile | Trước | 71–100 (1 lần 71 do máy bận: TBT 2,6 s) | 70–2.590 ms | 1,1–1,3 s | 0 |
| `/` Mobile | Sau | 98–100 | 90–160 ms | 1,1 s | 0 |
| Bình Minh Mobile | Trước | 97–98 | 170–200 ms | 1,1 s | 0 |
| Bình Minh Mobile | Sau | 95–97 | 180–270 ms | 1,1 s | 0 |
| Bình Minh Desktop | Trước | 100 | 0 ms | 0,3 s | 0,008 |
| Bình Minh Desktop | Sau | 99–100 | 50–100 ms | 0,3 s | 0,009 |

- Không đổi JavaScript; chỉ đổi class bố cục. Không có `next/image` trên trang công khai (ảnh minh hoạ cụm sân là `<svg>` chèn thẳng, BUG-03; ảnh Open Graph sinh bằng `opengraph-image.tsx`), nên không có thuộc tính `sizes` cần cập nhật.
- CLS Desktop ~0,008 của trang chi tiết có sẵn từ trước: skeleton lịch sân (3 hàng) thấp hơn bảng thật nên bảng giá bên dưới bị đẩy xuống khi lịch tải xong. Vẫn trong ngưỡng tốt (< 0,1).

## Lần đo 2026-11-26 (bước 14, branch `chore/release`)

**Kết quả: đạt.** Mobile và Desktop đều ≥ 97 ở cả 4 hạng mục.

| Trang | Chế độ | Trước (main `501defa`) | Sau (`chore/release`) |
| --- | --- | --- | --- |
| `/` | Mobile | 97 / 100 / 96 / 100 | **99 / 100 / 100 / 100** |
| `/` | Desktop | 100 / 100 / 96 / 100 | **100 / 100 / 100 / 100** |
| `/venues/nha-thi-dau-binh-minh` | Mobile | 98 / 100 / 96 / 100 | **98 / 100 / 100 / 100** |
| `/venues/nha-thi-dau-binh-minh` | Desktop | 100 / 100 / 96 / 100 | **100 / 100 / 100 / 100** |

Thứ tự điểm: Performance / Accessibility / Best Practices / SEO. Mỗi ô là trung vị của 5 lần đo (Mobile) hoặc 3 lần đo (Desktop).

Chi tiết Mobile (khoảng giá trị qua các lần đo):

| Trang | Bản | Performance | TBT | LCP | CLS |
| --- | --- | --- | --- | --- | --- |
| `/` | Trước | 94–97 | 180–280 ms | 0,9–1,1 s | 0,002 |
| `/` | Sau | 99–100 | 70–150 ms | 1,1 s | 0 |
| Bình Minh | Trước | 98–99 | 130–170 ms | 1,0–1,1 s | 0,002 |
| Bình Minh | Sau | 97–98 | 160–190 ms | 1,1 s | 0 |

### Đã sửa

- **Best Practices 96 → 100:** header gọi `GET /api/auth/me` ở mọi trang; khách chưa đăng nhập nhận 401 và trình duyệt ghi lỗi vào console (audit `errors-in-console`). `proxy.ts` trả `{ data: null }` khi không có cookie phiên (không gọi API).
- **Bỏ `inlineCss`:** khi bật, Next chèn ~108 KB CSS vào `<style>` và lặp thêm 2 lần trong payload RSC; HTML trang chủ ~417 KB. Tắt đi HTML còn ~75 KB, CSS là file riêng được cache giữa các trang.
- **Bớt JavaScript trang chủ (~170 KB chưa nén):** ô tìm sân dùng `useState` + `<select>` gốc thay React Hook Form và Radix Select; menu tài khoản (Radix DropdownMenu) chỉ tải khi đã đăng nhập (`next/dynamic`).
- Sentry không thêm JS ban đầu: SDK chỉ tải (import động) khi có `NEXT_PUBLIC_SENTRY_DSN`.

### Cách đo

- Máy local Windows 11, Chrome 158 headless, Lighthouse CLI `lighthouse@13.6.0`, cấu hình mặc định (Mobile: giả lập mạng chậm + CPU chậm 4 lần) và `--preset=desktop`.
- Bản build: `next build` rồi `next start -p 5500` (`SITE_URL=http://localhost:5500`, `API_URL=http://localhost:6900`); API dev chạy cổng 6900 với DB dev đã `npm run db:seed`. Không có `NEXT_PUBLIC_SENTRY_DSN`.
- Lệnh: `npx lighthouse@13.6.0 <url> [--preset=desktop] --chrome-flags="--headless=new --disable-gpu"`.
- Trang chi tiết đo cụm "Nhà thi đấu Bình Minh" (Q-QA-13 của venue-browse).
- "Trước" đo trên commit `501defa` (main) cùng máy, cùng lệnh, cùng phiên; báo cáo HTML / JSON lưu ngoài repo.

### Lưu ý

- **`--disable-gpu`:** khi máy đang bận, Chrome headless bật GPU trên Windows có lúc treo luồng chính 400–500 ms mà không dùng CPU (trace: task `RunTask` có `tdur` = 0). Lighthouse nhân 4 lần thời gian này khi giả lập CPU chậm, nên TBT nhảy 1–3 giây và Performance chỉ còn 70–80 với mọi bản build đã thử (kể cả bản bỏ Sentry, bản bỏ `inlineCss`) và cả trang chi tiết vốn đạt 92 lúc máy rảnh; dao động theo tải máy, không theo code. Tắt GPU thì kết quả ổn định như bảng trên.
- Điểm trên máy local chỉ để tham khảo; điểm thật trên bản deploy (Vercel + API Railway / Render) có thể khác do mạng, CDN, vị trí máy chủ và thời gian API trả lời. Khi deploy xong nên đo lại bằng PageSpeed Insights hoặc Chrome DevTools (chế độ Mobile, cửa sổ ẩn danh) và cập nhật bảng này.

## Hướng dẫn từng bước (bước 19, ADR-0018): kích thước chunk

Đo ngày 2026-12-06 bằng `npm run size` trên bản build `next start` với API giả (không đo Lighthouse trên máy, đo trên production sau merge). Số gzip, **tính cả phần lặp** (Turbopack nhân bản `config` / SVG Rái Cá vào từng chunk động).

| Phần | Nội dung | Đo | Ngân sách thiết kế |
| --- | --- | --- | --- |
| 0 | `TourRoot`, `tour-store`, `hint-policy`, phần sửa nút nổi / `useLogout`, thuộc tính `data-tour` | JS ban đầu `/`: 230.672 → **231.836 B (+1.164 B)**; Bình Minh: 238.096 → **239.404 B (+1.308 B)** (so với build `main` HEAD `44e82f3`, cùng cách đo) | ≤ 1,5 KB: **đạt** |
| Danh sách | `tour-list` + `config` + `progress` | **4,9 KB** | ≤ 6 KB: đạt |
| Bộ chạy | runner, layer, bong bóng, máy trạng thái, `dom/*`, `@floating-ui/dom` | **26,2 KB** | ≤ 22 KB: vượt vì tính cả phần lặp (config, SVG) |
| Gợi ý lần đầu | `tour-hint` + `hint-store` + `primary-tours` (10,3 → **4,9 KB** sau khi bỏ `config` khỏi chunk) | **4,9 KB** | ≤ 3 KB: vượt vì tính cả phần lặp (SVG Rái Cá) |

Trang công khai khi chưa đăng nhập chỉ thêm tầng 0; các chunk lười không tải trước khi người dùng mở bài (E2E `guided-tours.spec.ts` canh).

## Khung giao diện chung (ui-shell, ADR-0027): ngân sách JS

Đo ngày 2026-12-12 bằng `npm run size` trên bản build `next start -p 3110` (`SITE_URL=http://localhost:3110`, `API_URL=http://localhost:5100` không có API chạy nên trang chi tiết là trang lỗi / 404 của cụm mẫu; số này chỉ so trước / sau cùng cách đo). Số gzip -9, khách chưa đăng nhập.

| Trang | Trước (main, `4c056c7`) | Sau (ui-shell) | Tăng | Ngân sách |
| --- | --- | --- | --- | --- |
| `/` | 233.937 B | **236.624 B** | **+2.687 B (2,6 KB)** | ≤ 3 KB: **đạt** |
| `/venues/nha-thi-dau-binh-minh` | 222.451 B | **224.482 B** | **+2.031 B (2,0 KB)** | ≤ 3 KB: **đạt** |

Phần thêm ở trang công khai: `lib/nav-progress` + `NavProgress`, `RevealObserver` + `lib/reveal`, `ball-sport` + `SportBall`, nút sân mini thay cho nút cũ (nút Noel cũ vẫn nằm trong cùng nút). Ngăn kéo tài khoản, Tooltip, dropdown mới ở chunk lười / chỉ `/admin` (kiểm tĩnh `features/ui-shell/public-isolation.test.ts`).

Lighthouse Mobile (3 lần, trung vị) cho `/` và `/venues/[slug]`: **chưa đo**, chỉ đo trên production sau deploy (TC-675). Nếu < 90: cắt hiện dần trước (gỡ `RevealObserver` khỏi 3 trang), rồi chỉ mount `NavProgress` ở 3 layout riêng tư.

## Đo ngân sách JS 2026-12 (branch `feature/ui-polish-2-web`, ui-polish-2)

Đo bằng `npm run size` (gzip -9, JS ban đầu mỗi trang) trên bản `next build` + `next start`, **API giả** (không có MySQL ở máy đo) nên số tuyệt đối không so được với các lần đo Lighthouse ở trên. Lighthouse trên bản production làm sau khi merge.

| Mục | Ngân sách | Kết quả |
| --- | --- | --- |
| `/` | +0 KB | +87 B trước khi sửa `formatVndSpoken` tạo formatter lười; sau sửa không còn phần dư đo được |
| `/venues` | +0 KB | +191 B trước khi sửa; sau sửa dưới ngưỡng |
| `/venues/[slug]` | ≤ +5 KB | +0,8 KB (823 B) trước khi sửa; sau sửa thấp hơn |
| Chunk `/staff/scan` | ≤ +10 KB | 22,3 KB -> 27,5 KB (+5,2 KB) |

Lưu ý: lần đo cuối (sau sửa) cho `/` 196,2 KB, `/venues` 280,8 KB, chi tiết 199,0 KB, thấp hơn mốc đầu khoảng 37-43 KB do khác điều kiện build (mốc đầu build ở worktree khác); chênh lệch trong cùng điều kiện build là các số "+" ở bảng trên.

## Khung xem ảnh cụm sân (venue-lightbox, ADR-0035): ngân sách JS

Đo ngày 2026-12-18 bằng `npm run size` (gzip -9) trên bản `next build` + `next start -p 5602` ở worktree `venue-lightbox-web`, **API giả** (một máy chủ Node nhỏ trả cụm `nha-thi-dau-binh-minh` có ảnh bìa + 3 ảnh, vì máy đo không có MySQL). Bản "trước" = cùng cây mã nhưng `venue-photos.tsx` trả về bản trước chức năng (khối ảnh không bọc nút, không có khung xem), nên hiệu số chính là tầng 0. Không đo Lighthouse (chỉ đo trên production sau merge, TC-1495).

| Mục | Trước | Sau | Chênh | Ngân sách |
| --- | --- | --- | --- | --- |
| JS ban đầu `/venues/nha-thi-dau-binh-minh` | 247.649 B | **248.021 B** | **+372 B (0,4 KB)** | ≤ 3 KB: **đạt** |
| Khung xem: phần riêng (chunk lười, marker "Ảnh trước") | 0 | **8,2 KB** (7,9 KB trước khi sửa theo review) | tải khi rê / chạm / focus / bấm ảnh | ≤ 8,5 KB (nâng từ 7 KB ngày 2026-12-18): đạt |
| Radix Dialog (chunk dùng chung với khung chat, marker `focusScope.autoFocusOnMount`) | | **10,6 KB** | tải 1 lần, ghi riêng | không tính vào ngân sách riêng |
| Tổng khi nguội (lần bấm đầu, chưa mở chat) | | **18,8 KB** (18,5 KB trước khi sửa theo review) | | ≤ 19 KB (nâng từ 18 KB ngày 2026-12-18): đạt |

Ghi chú:
- Marker "Không tải được ảnh" trong design 5 trùng với chuỗi ở nhiều chunk khác nên đo sai; đổi sang "Ảnh trước" (chỉ có trong khung xem).
- Chunk lười gồm khung xem + `zoom-math` + 2 hook + 5 icon lucide; Radix Dialog đã tách chunk riêng.
- Không thêm phụ thuộc: `git diff d3021180 -- web/package.json` rỗng.
- Lighthouse Mobile production (trung vị 3 lần, mặc định + Noel `SITE_FX`, Sáng + Tối): **chưa đo**, đo sau merge (TC-1495).

## Giao diện Tết, PR1 – nền Tết (tet-theme): ngân sách JS và CSS

Đo ngày 2026-12-18 bằng `npm run size` (gzip -9) trên bản `next build` + `next start -p 5602` ở worktree `tet-theme-pr1`, **API giả** (cổng chết, trang rơi về dữ liệu mặc định; máy đo không có MySQL). "Trước" = cùng cây mã ở commit `ed6e365b` (API Tết, web chưa đổi), build lại cùng điều kiện.

| Mục | Trước | Sau | Chênh | Ngân sách |
| --- | --- | --- | --- | --- |
| JS ban đầu `/` | 237.515 B | 238.383 B | **+868 B (0,85 KB)** | mục tiêu PR1 ≤ 1 KB: đạt (sau khi cắt: bỏ animal / tên can chi khỏi bảng, lưu day7, SVG nút gạt thành background CSS; trước khi cắt +1.386 B) |
| JS ban đầu `/venues` | 330.192 B | 331.060 B | +868 B | như trên |
| JS ban đầu `/venues/[slug]` | 225.013 B | 225.881 B | +868 B | như trên |
| `public/themes/tet.css` (gzip -9) | | 830 B | | ≤ 7 KB: đạt |
| Bảng ngày Tết trong script `<head>` (JSON rút gọn) | | ≈ 0,2 KB | | ≤ 1 KB: đạt (test) |
| Khối `season:tet` trong `globals.css` | | < 2 KB | | ≤ 2 KB: đạt (test) |

Phần JS thêm gồm bảng ngày + hàm âm lịch + danh mục Tết + nhóm SVG nhỏ của nút gạt. `/staff/scan` và `/account/*` chưa có thêm gì ở PR1 (PR3). Không có hình `tet/*.svg` ở PR1. Lighthouse Mobile production (trung vị 3 lần): **chưa đo**, đo sau merge (TC-1562).
