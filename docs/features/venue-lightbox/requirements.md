# Yêu cầu: Xem ảnh cụm sân phóng to (lightbox)

- **Slug:** `venue-lightbox` · **Trạng thái:** Đã duyệt (2026-12-15) – Q1–Q12, TQ-1..TQ-8 theo đề xuất · **Màn hình:** `/venues/[slug]` (khối ảnh bìa + bộ ảnh). Không Figma (chủ dự án: không cần Figma cho lộ trình nâng cấp).
- **Loại:** chỉ frontend (`web/`), **không** đổi API, database, quyền. Trang công khai, không cần đăng nhập (mọi người xem đều là "Khách hàng" trong tài liệu này).
- **Nguồn:** chủ dự án: "làm zoom ảnh cụm sân". Việc tách ra từ noel-nang-cao (mục Ngoài phạm vi: "khung xem ảnh phóng to (chức năng riêng)") và ui-polish design-direction ("Ảnh nhỏ chưa bấm để phóng to (chưa có lightbox)"). Phương án của PM đã được chủ dự án đồng ý: bấm ảnh mở khung toàn màn hình; nút trái / phải, phím mũi tên, vuốt; Esc / nút đóng; chụm hai ngón; "2 / 5"; dùng `Dialog` có sẵn, không thêm thư viện.
- **Liên quan (phải khớp, không định nghĩa lại):** media-upload AC-03.1, BR-03, BR-07 (ảnh tải lên 16:10, alt sinh theo tên cụm); venue-browse (trang ISR, SEO); noel-nang-cao AC-02.4, BR-04, BR-05, BR-12 (mũ Santa lớn trên ảnh bìa); ui-polish-2 BR-01..03 (6 tổ hợp giao diện, Lighthouse, CLS 0); ui-shell (chuyển động, giảm chuyển động).

**Hiện trạng (đọc từ code, 2026-12-15):**
- **Ảnh** – `web/src/features/browse/components/venue-photos.tsx` (**Server Component**, gọi trong `venue-info.tsx`; ≥ 1024px nằm cột trái 7/12, điện thoại nằm trên cùng, trên `h1`). Ảnh bìa 16:10 lớn (`next/image`, `preload`, `fetchPriority="high"`, quality 60 – là **LCP** của trang) + bộ ảnh `ul aria-label="Bộ ảnh cụm sân"` tối đa **4** ảnh xếp 4 cột, `loading="lazy"`. **Không ảnh nào bấm được**, không có nút, không có `"use client"`.
- **Số ảnh:** tối đa **5** (1 bìa + 4 bộ ảnh – `MAX_GALLERY_IMAGES = 4`). Bộ ảnh đã bỏ ảnh trùng ảnh bìa và ảnh không hiển thị được (key lạ, URL ngoài Cloudinary cho phép). Không có ảnh bìa → **minh hoạ SVG theo môn** (`data-cover="illustration"`), không phải ảnh.
- **Nguồn ảnh:** ảnh thư viện `public/venues/<key>.webp` **1600×1000**; ảnh tải lên là URL Cloudinary đã gắn transform `c_fill,g_center,ar_16:10,w_1600` → **mọi ảnh đều 16:10, rộng tối đa 1600px, đã cắt giữa**. Không có bản gốc chưa cắt trong response API. Alt: ảnh thư viện có câu mô tả; ảnh tải lên dùng alt của admin hoặc sinh "Ảnh cụm sân <tên>" / "Ảnh cụm sân <tên> – 2" (`resolveVenueImage`).
- **Noel:** `data-season-slot="venue-hero-hat"` (lớp bọc ngoài khung ảnh bìa) – mũ Santa `::before`, góc **trên trái**, tràn ra ngoài khung (48px ở 375px, 72px ≥ 1024px), `pointer-events: none`, `z-index: 2`. `data-season-slot="venue-hero-cover"` – tuyết đọng tĩnh góc **trên phải** (chỉ Tối, khu khách). noel-nang-cao AC-02.4 ghi sẵn: "sau này thêm nút trên ảnh thì xem lại vị trí mũ". Tuyết rơi toàn trang (`season-snow.tsx`) ở mức `SITE_FX`.
- **Dialog:** `web/src/components/ui/dialog.tsx` (Radix, shadcn) – khung giữa màn hình `max-w-sm`, nền phủ `bg-black/10` (Tối `/50`), nút đóng "Đóng" 44px ở điện thoại nhưng chỉ 28px (`lg:size-7`) ở máy tính; có focus trap, Esc, khoá cuộn, trả focus. `FULLSCREEN_DIALOG_NARROW` có sẵn chỉ toàn màn hình khi < 640px (từ 640px là hộp `max-w-md`), nên **không** dùng được cho khung xem: khung xem cần lớp toàn màn hình riêng ở mọi cỡ và tự vẽ nút Đóng 44px (design.md F-1, F-4).
- **Test đang có:** `venue-photos.test.tsx` (5 test: lớp bọc mũ, minh hoạ, thứ tự + bỏ URL lạ + alt, bìa URL lạ, alt chứa HTML); E2E `noel-nang-cao.spec.ts` kiểm vị trí mũ / tuyết đọng trên ảnh bìa – phải vẫn pass.

**Từ ngữ:** "Khung xem" = lightbox toàn màn hình. "Danh sách ảnh" = ảnh bìa (nếu là ảnh thật) rồi các ảnh bộ ảnh, đúng thứ tự đang hiển thị trên trang, tối đa 5. "6 tổ hợp giao diện" = Mặc định Sáng / Tối, Noel `SITE` Sáng / Tối, Noel `SITE_FX` Sáng / Tối (như ui-polish-2), kèm mức `TOGGLE`.

## 1. User story và tiêu chí chấp nhận

### US-01: Bấm ảnh để xem lớn
**Là** Khách hàng, **tôi muốn** bấm vào ảnh bìa hoặc ảnh nhỏ để xem ảnh to toàn màn hình **để** nhìn rõ mặt sân, lưới, đèn trước khi đặt.

- **AC-01.1** Given cụm "Sân Pickleball ABC" có ảnh bìa + 4 ảnh bộ ảnh When bấm ảnh bìa Then mở khung xem toàn màn hình ở **ảnh 1**, hiện "1 / 5"; bấm ảnh nhỏ thứ 3 Then mở ở **ảnh 4** ("4 / 5"). *Ghi chú test:* dữ liệu mẫu (seed) mọi cụm chỉ có 1 bìa + 3 ảnh = **4 ảnh**, nên E2E kiểm "x / 4" (vd. "1 / 4", "3 / 4"); trường hợp 5 ảnh kiểm bằng unit test; không sửa seed (design.md F-3).
- **AC-01.2** (gợi ý bấm) Ảnh bìa và mỗi ảnh nhỏ là một **nút** (`button`, Enter / Space mở được), con trỏ `zoom-in` khi rê chuột; ảnh bìa có biểu tượng "phóng to" nhỏ ở góc **dưới phải** (luôn hiện ở 375px, tránh mũ Santa góc trên trái và tuyết đọng góc trên phải) **[Q9]**. Tên đọc của nút: "Xem ảnh lớn: <alt của ảnh>".
- **AC-01.3** (không có ảnh) Cụm không có ảnh bìa (đang hiện minh hoạ SVG) → minh hoạ **không** bấm được; nếu có bộ ảnh thì bấm ảnh nhỏ mở khung xem chỉ với các ảnh bộ ảnh ("1 / 2"…). Cụm không có ảnh nào → không có nút, trang y như hiện tại.
- **AC-01.4** (một ảnh) Danh sách chỉ **1** ảnh → khung xem mở được, **không** hiện nút trái / phải và số thứ tự; vuốt / phím mũi tên không làm gì **[Q8]**. Trình đọc màn hình vẫn đọc "Ảnh 1 trên 1: <alt>" (TQ-8).
- **AC-01.5** (không đổi trang) Bọc nút không đổi kích thước, vị trí khung ảnh (CLS = 0); ảnh bìa vẫn là LCP, vẫn `preload` + `fetchPriority="high"`; HTML server vẫn chứa ảnh bìa và bộ ảnh với `alt` như hiện tại; khung xem **không** có trong HTML ban đầu (không nhân đôi ảnh trong HTML).

### US-02: Chuyển ảnh và biết đang xem ảnh nào
**Là** Khách hàng, **tôi muốn** chuyển qua lại giữa các ảnh ngay trong khung xem **để** xem hết ảnh của cụm mà không phải đóng ra mở lại.

- **AC-02.1** Given khung xem đang ở "2 / 5" When bấm nút "Ảnh sau" (hoặc phím →, hoặc vuốt sang trái ≥ **50px**) Then sang "3 / 5"; nút "Ảnh trước" / phím ← / vuốt sang phải → "1 / 5". Trên máy tính, kéo chuột ngang ≥ 50px ở mức 1x cũng chuyển ảnh như vuốt (TQ-6). Phím ← / → vẫn chuyển ảnh cả khi đang phóng to (mức phóng về 1x theo AC-03.3) (TQ-4).
- **AC-02.2** (đầu / cuối) Ở "1 / 5" nút "Ảnh trước" bị vô hiệu (`aria-disabled`, mờ), ← không làm gì; ở "5 / 5" tương tự với "Ảnh sau". **Không** lặp vòng **[Q7]**.
- **AC-02.3** (tải ảnh) Ảnh trong khung xem dùng `next/image`, vừa khung (`object-contain`, giữ tỉ lệ 16:10, không cắt thêm), có `alt`. Khi ảnh chưa về: khung giữ đúng tỉ lệ và hiện nền xám nhấp nháy (skeleton), số thứ tự vẫn đúng; ảnh trước / sau được tải sẵn khi mở để chuyển không phải chờ.
- **AC-02.4** (lỗi) Ảnh không tải được → giữa khung hiện "Không tải được ảnh" + nút "Thử lại"; vẫn chuyển ảnh, đóng khung được.
- **AC-02.5** (375px) Ảnh rộng 100% màn hình, nút trái / phải ≥ **44×44px**, nằm ở **dải dưới ảnh** khi màn hình < 640px, hai bên mép khi ≥ 640px (QB-4), không che giữa ảnh; số "2 / 5" và nút đóng ở trên cùng; không cuộn ngang. Xoay ngang điện thoại → ảnh tự vừa lại, giữ ảnh đang xem.

### US-03: Phóng to để xem chi tiết
**Là** Khách hàng, **tôi muốn** phóng to một phần ảnh **để** xem kỹ chất lượng mặt sân, lưới.

- **AC-03.1** (điện thoại) Chụm hai ngón → phóng to / thu nhỏ quanh điểm chụm, từ **1x** đến tối đa **3x** **[Q1]**; chạm hai lần → bật / tắt **2x** tại điểm chạm. Đang phóng to (> 1x): một ngón kéo để di chuyển ảnh (không ra ngoài mép ảnh), vuốt **không** chuyển ảnh; về 1x thì vuốt chuyển ảnh như AC-02.1. Đang phóng to và đã kéo tới mép ảnh, kéo tiếp **không** chuyển ảnh; phải về 1x (chạm hai lần / nút / chụm) rồi mới vuốt (TQ-7).
- **AC-03.2** (máy tính) Bấm đúp chuột lên ảnh hoặc nút "Phóng to" / "Thu nhỏ" (bước **1x → 2x → 3x**); đang phóng to thì kéo chuột để di chuyển; con lăn chuột **không** phóng to **[Q2]**. Bàn phím: `+` / `−` phóng to / thu nhỏ quanh tâm ảnh, `0` về 1x; **không** di chuyển (pan) ảnh bằng phím mũi tên – ← / → luôn là chuyển ảnh (TQ-4).
- **AC-03.3** (đặt lại) Chuyển sang ảnh khác hoặc đóng khung → mức phóng về **1x**.
- **AC-03.4** (trang không bị phóng) Chụm / kéo trong khung xem chỉ tác động ảnh, **không** phóng to cả trang web, không cuộn trang phía sau.

### US-04: Đóng khung và dùng được bằng bàn phím, trình đọc màn hình
**Là** Khách hàng (kể cả người dùng bàn phím, trình đọc màn hình), **tôi muốn** mở, xem, đóng khung xem dễ dàng **để** không bị "kẹt" trong khung và quay lại đúng chỗ đang xem trên trang.

- **AC-04.1** Đóng bằng: phím **Esc** (kể cả khi đang phóng to), nút "Đóng" (icon X, `aria-label="Đóng"`, ≥ 44×44px ở **mọi** cỡ màn hình, kể cả máy tính), bấm vào vùng nền tối ngoài ảnh (**chỉ khi ảnh ở 1x**; đang phóng to thì bấm nền không đóng – QB-1), nút Back của điện thoại **[Q4]**. Bấm nền đóng sau **≤ 0,3 s** (chờ xem có phải chạm hai lần để phóng to không – TQ-5); nút Đóng, Esc, Back đóng ngay. Tải lại trang khi khung đang mở → khung đóng nhưng còn 1 mục lịch sử thừa (lần Back kế tiếp không đổi gì, cùng URL) – chấp nhận; Forward sau khi đóng bằng Back **không** mở lại khung (TQ-3). Sau khi đóng: trang ở đúng vị trí cuộn cũ, focus trở về **nút ảnh đã bấm để mở** (dù đã chuyển sang ảnh khác).
- **AC-04.2** (focus) Khi mở, focus nằm trong khung xem (focus trap): Tab đi vòng giữa Đóng, Ảnh trước, Ảnh sau, Phóng to / Thu nhỏ; không Tab ra trang phía sau. Phím ← / → / Esc / + / − dùng được ngay sau khi mở, không cần bấm Tab trước. Vòng focus nhìn rõ trên nền tối.
- **AC-04.3** (đọc) Khung xem là `role="dialog"` `aria-modal`, tên "Ảnh cụm sân <tên cụm>". Khi mở và mỗi lần chuyển ảnh, trình đọc màn hình đọc **đúng một lần** "Ảnh 2 trên 5: <alt>" (vùng `aria-live="polite"`; test tự động đếm số lần cập nhật vùng này, trình đọc màn hình thật kiểm tay sau merge – QB-3; cụm 1 ảnh đọc "Ảnh 1 trên 1: <alt>" – TQ-8); số "2 / 5" hiển thị bằng chữ thường, không bị đọc trùng.
- **AC-04.4** (giảm chuyển động) Given `prefers-reduced-motion: reduce` Then mở / đóng / chuyển ảnh / phóng to tức thì, không trượt, không mờ dần, không phóng mượt. Bình thường: mở / đóng mờ dần + phóng nhẹ ≤ **0,2 s**, chuyển ảnh ≤ **0,25 s**, chỉ dùng `opacity` / `transform` (BR-03).

### US-05: Đúng ở mọi giao diện và không làm chậm trang
**Là** Khách hàng, **tôi muốn** trang chi tiết cụm sân vẫn tải nhanh và trang trí Noel không cản việc xem ảnh **để** trải nghiệm mượt trên điện thoại.

- **AC-05.1** (Noel trên trang) Given Noel `SITE` / `SITE_FX` When xem `/venues/[slug]` Then mũ Santa lớn vẫn ở góc trên trái ảnh bìa đúng cỡ BR-12 của noel-nang-cao, **không** che biểu tượng phóng to, **không** chặn bấm ảnh bìa (bấm lên vùng mũ đè lên ảnh vẫn mở khung xem); vòng focus của nút ảnh bìa nhìn thấy đủ, vẽ đè lên mũ; tuyết đọng góc trên phải (Tối) không che biểu tượng. Test E2E mũ / tuyết đọng hiện có vẫn pass.
- **AC-05.2** (khung xem không trang trí) Khung xem **không** có mũ, tuyết đọng, viền Noel; tuyết rơi `SITE_FX` và mọi lớp nổi (nút chat, khung chat, thanh đầu trang, bong bóng hướng dẫn) nằm **dưới** khung xem, không hiện đè lên ảnh. Toast (sonner, z-index rất cao) được **ẩn** trong lúc khung mở; đóng khung thì toast còn hạn hiện lại (TQ-2). Test tự động kiểm khung chứa toast bị ẩn; toast thật kiểm tay một lần khi nghiệm thu (QB-5). Khung xem giống nhau ở cả 6 tổ hợp: nền tối ≥ **90%** đen ở cả Sáng và Tối, nút sáng trên nền tối, chữ "2 / 5" và nút đạt tương phản AA **[Q10]**.
- **AC-05.3** (ngoài mùa) Mặc định / Tắt / `TOGGLE`: trang không có mũ, không khoảng trống thêm; nút ảnh, biểu tượng phóng to, khung xem hoạt động như AC-01..04.
- **AC-05.4** (hiệu năng) Lighthouse `/venues/[slug]` ≥ **90** cả 4 hạng mục (mặc định và Noel `SITE_FX`, Sáng và Tối, trung vị 3 lần đo trên production); CLS do chức năng gây ra = **0** (kể cả lúc khoá cuộn khi mở khung ở máy tính có thanh cuộn: trang phía sau không xê dịch; nút chat nổi `fixed` nằm dưới lớp đen được phép nhích bằng bề rộng thanh cuộn – QB-2); ngân sách JS theo BR-02.

## 2. Quy tắc nghiệp vụ

| Mã | Quy tắc |
| --- | --- |
| BR-01 | **Danh sách ảnh:** ảnh bìa (chỉ khi là ảnh thật, không phải minh hoạ) rồi bộ ảnh, đúng thứ tự và đúng bộ lọc hiện có của `VenuePhotos` (bỏ ảnh trùng bìa, ảnh không hiển thị được); tối đa **5** ảnh. Nguồn `src` / `alt` lấy từ `resolveVenueImage` – không tự dựng URL Cloudinary, không gọi API mới. Ảnh lớn trong khung xem là **cùng ảnh 16:10, rộng tối đa 1600px** đang có (không có bản gốc chưa cắt) **[Q11]**. |
| BR-02 | **Ngân sách JS (Tech Lead kiểm khi thiết kế):** JS tải ở lần mở trang `/venues/[slug]` tăng ≤ **3 KB** gzip (chỉ phần nút bấm). Phần khung xem tải khi cần (lần bấm đầu, có thể tải trước khi rê chuột / chạm ảnh): **phần riêng** (khung xem + cử chỉ + icon) ≤ **8,5 KB** gzip; **Radix Dialog** là chunk dùng chung (khung chat cũng dùng, chỉ tải 1 lần) – đo và ghi riêng; **tổng lần mở đầu** ("nguội": phần riêng + Radix Dialog) ≤ **19 KB** gzip (TQ-1; nâng từ 7 / 18 KB ngày 2026-12-18 sau khi đo 7,9 / 18,5 KB, rồi phần riêng lên 8,5 KB sau khi sửa theo review (đo 8,2 / 18,8 KB); chủ dự án đồng ý cả hai lần; cách tính giống mục chat trong `docs/lighthouse.md`). Khung xem hiện (nền tối + khung ảnh) trong ≤ **0,3 s** sau khi bấm. **Không** thêm thư viện (lightbox, zoom, gesture, hoạt ảnh); dùng `Dialog` (`web/src/components/ui/dialog.tsx`, thêm lớp toàn màn hình riêng cho khung xem – không dùng `FULLSCREEN_DIALOG_NARROW`), Pointer Events, CSS. |
| BR-03 | **Chuyển động:** chỉ `opacity` / `transform` trên phần tử trong khung xem; mở / đóng ≤ **0,2 s**, chuyển ảnh ≤ **0,25 s**; tắt hết khi `prefers-reduced-motion: reduce`. Phóng to **1x – 3x**, bước nút 1x / 2x / 3x, chạm hai lần 1x ↔ 2x **[Q1]**. Vuốt (hoặc kéo chuột) chuyển ảnh khi kéo ngang ≥ **50px** ở mức 1x (TQ-6); > 1x kéo chỉ di chuyển ảnh, kể cả khi đã tới mép (TQ-7). |
| BR-04 | **SEO giữ nguyên:** `/venues/[slug]` vẫn Server Component, ISR 300 giây, không gọi `headers()` / `cookies()`; metadata, Open Graph, JSON-LD (ảnh), sitemap không đổi; một `h1`; ảnh bìa và bộ ảnh vẫn có trong HTML server với `alt`. Phần tương tác là Client Component nhỏ bọc quanh ảnh, không biến cả khối ảnh hay trang thành client. |
| BR-05 | **Giao diện:** kiểm ở **6 tổ hợp** + `TOGGLE`. Giữ nguyên móc `data-season-slot="venue-hero-hat"`, `venue-hero-cover`, `data-cover`; không thêm trang trí Noel mới; khung xem không mang thuộc tính / lớp nào của chủ đề mùa. |
| BR-06 | **A11y:** nút icon có `aria-label` ("Đóng", "Ảnh trước", "Ảnh sau", "Phóng to", "Thu nhỏ"); vùng bấm ≥ **44×44px** ở điện thoại; focus trap, Esc, trả focus về nút đã mở; thông báo "Ảnh X trên Y: <alt>" đọc một lần mỗi lần đổi ảnh. |
| BR-07 | **Phạm vi trang:** chỉ khối ảnh của `/venues/[slug]`; thẻ cụm sân ở `/` và `/venues` vẫn là link sang trang chi tiết như hiện tại **[Q6]**. Form ảnh của admin (`/admin/venues`) không đổi. |

**Ngoài phạm vi:** đổi URL theo ảnh (deep link), tải ảnh về / chia sẻ, chú thích ảnh, dải ảnh nhỏ trong khung xem, vuốt xuống để đóng, ảnh gốc chưa cắt 16:10, video / ảnh 360°, lightbox ở thẻ cụm sân `/`, `/venues` hay trang admin, thay đổi API / database (xem Q3, Q5, Q6, Q11, Q12).

## 3. Sơ đồ luồng

Trang công khai, không có nhánh "không có quyền": ai xem được trang đều xem được ảnh.

```mermaid
flowchart TD
    A[Khách mở /venues/slug] --> B{Có ảnh thật?<br/>ảnh bìa hoặc bộ ảnh}
    B -- Không, chỉ minh hoạ --> Z[Không có nút ảnh, trang như cũ]
    B -- Có --> C[Khách bấm / Enter vào ảnh bìa hoặc ảnh nhỏ]
    C --> D[Mở khung xem toàn màn hình tại ảnh đã bấm<br/>đọc: Ảnh X trên Y]
    D --> E{Ảnh tải được?}
    E -- Đang tải --> E1[Skeleton đúng tỉ lệ 16:10] --> E
    E -- Lỗi --> E2[Không tải được ảnh + nút Thử lại] --> F
    E -- Có --> F{Khách làm gì?}
    F -- Nút trái/phải, phím mũi tên, vuốt ở 1x --> G{Đang ở ảnh đầu / cuối<br/>theo hướng chuyển?}
    G -- Có --> F
    G -- Không --> H[Sang ảnh kế, đặt lại 1x, đọc số thứ tự mới] --> E
    F -- Chụm, chạm hai lần, bấm đúp, nút +/- --> I[Phóng to 1x đến 3x, kéo để di chuyển] --> F
    F -- Esc, nút Đóng, bấm nền, Back --> J[Đóng khung, giữ vị trí cuộn,<br/>focus về nút ảnh đã bấm]
```

## 4. Câu hỏi mở

Chủ dự án đã duyệt ngày 2026-12-15: **Q1–Q12 theo đề xuất**; TQ-1..TQ-8 (design.md) cũng theo đề xuất và đã đưa vào AC / BR ở trên.

- [x] **Q1 – Mức phóng to tối đa?** **Đã chốt: theo đề xuất.** Đề xuất: **3x** (nút 1x / 2x / 3x, chạm hai lần 1x ↔ 2x). Lý do: ảnh nguồn chỉ rộng 1600px; ở điện thoại 375px (màn hình nét gấp 3) phóng quá 3x ảnh sẽ vỡ rõ. Phương án khác: 2x (gọn hơn, ít chi tiết hơn); 4x (xem kỹ hơn nhưng mờ).
- [x] **Q2 – Phóng to trên máy tính bằng gì?** **Đã chốt: theo đề xuất.** Đề xuất: **bấm đúp + nút Phóng to / Thu nhỏ + phím `+` / `−` / `0`**, kéo chuột để di chuyển; **không** dùng con lăn (dễ phóng nhầm khi định cuộn). Phương án khác: con lăn chuột phóng to (quen với người dùng Google Maps, nhưng thêm xử lý và dễ nhầm); chỉ bấm một lần lên ảnh để bật / tắt 2x.
- [x] **Q3 – URL có đổi theo ảnh đang xem (deep link, ví dụ `?anh=2`) không?** **Đã chốt: theo đề xuất.** Đề xuất: **không** – khung xem là trạng thái tạm, giữ trang ISR đơn giản, không ảnh hưởng SEO / cache. Phương án khác: thêm `#anh-2` để gửi link mở thẳng ảnh (thêm xử lý khi tải trang, ít giá trị khi chỉ có ≤ 5 ảnh).
- [x] **Q4 – Nút Back của điện thoại khi đang mở khung xem?** **Đã chốt: theo đề xuất.** Đề xuất: **Back đóng khung xem** (ở lại trang), vì người dùng Android quen thao tác này; làm bằng một mục lịch sử cùng URL (không đổi đường dẫn, không deep link – Tech Lead chọn cách). Phương án khác: không xử lý, Back rời trang như hiện tại (ít việc nhất, dễ làm khách mất trang đang xem).
- [x] **Q5 – Có nút tải ảnh / chia sẻ không?** **Đã chốt: theo đề xuất.** Đề xuất: **không** – ảnh là ảnh minh hoạ cụm sân, không có nhu cầu tải; chia sẻ đã có link trang + Open Graph. Phương án khác: thêm nút "Chia sẻ" dùng Web Share API (chỉ điện thoại).
- [x] **Q6 – Có mở khung xem từ thẻ cụm sân ở `/`, `/venues` không?** **Đã chốt: theo đề xuất.** Đề xuất: **không** – cả thẻ là một link sang trang chi tiết (ui-polish-2 AC-02.2), thêm nút ảnh trong thẻ làm hỏng "một điểm dừng Tab" và tăng JS trang danh sách.
- [x] **Q7 – Ảnh cuối có quay vòng về ảnh đầu không?** **Đã chốt: theo đề xuất.** Đề xuất: **không lặp**, nút vô hiệu ở đầu / cuối – với ≤ 5 ảnh, "5 / 5" là dấu hiệu hết rõ ràng. Phương án khác: lặp vòng (nhiều web dùng, nhưng dễ tưởng còn ảnh mới).
- [x] **Q8 – Cụm chỉ có 1 ảnh: có mở khung xem không?** **Đã chốt: theo đề xuất.** Đề xuất: **có** (vẫn cần xem lớn / phóng to) nhưng ẩn nút trái / phải và số thứ tự. Phương án khác: 1 ảnh thì không bấm được.
- [x] **Q9 – Gợi ý "ảnh bấm được"?** **Đã chốt: theo đề xuất.** Đề xuất: biểu tượng phóng to nhỏ (nền mờ, ≥ 32px, vùng bấm cả ảnh) ở góc **dưới phải** ảnh bìa, luôn hiện; ảnh nhỏ chỉ có con trỏ `zoom-in` + hiệu ứng rê chuột nhẹ. Phương án khác: chữ "Xem 5 ảnh" ở góc dưới phải ảnh bìa (rõ hơn với người ít dùng web, chiếm chỗ hơn); không có biểu tượng.
- [x] **Q10 – Nền khung xem theo Sáng / Tối hay luôn tối?** **Đã chốt: theo đề xuất.** Đề xuất: **luôn tối** (≥ 90% đen) ở cả 6 tổ hợp – kiểu xem ảnh quen thuộc, ảnh nổi bật, một bộ màu cho nút. Phương án khác: theo giao diện (Sáng nền trắng – ảnh kém nổi, phải kiểm tương phản hai bộ).
- [x] **Q11 – Có cần ảnh gốc chưa cắt 16:10 (ảnh tải lên dọc / vuông) trong khung xem không?** **Đã chốt: theo đề xuất.** Đề xuất: **không** ở chức năng này – dùng đúng ảnh 16:10 1600px đang có; muốn ảnh gốc phải đổi API (thêm URL không cắt, cân nhắc Strict transformations Cloudinary – media-upload BA-3), để chức năng sau nếu cần.
- [x] **Q12 – Có chú thích dưới ảnh không?** **Đã chốt: theo đề xuất.** Đề xuất: **không hiện chú thích**, chỉ "2 / 5"; `alt` vẫn được trình đọc màn hình đọc. Lý do: alt ảnh tải lên thường là câu sinh tự động "Ảnh cụm sân ABC – 2", hiện ra không có ích. Phương án khác: hiện `alt` làm chú thích một dòng dưới ảnh.
