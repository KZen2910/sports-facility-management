# Thiết kế: Giao diện Tết (Tết Đinh Mùi 2027)

- **Slug:** `tet-theme` · **Branch:** `feature/tet-theme` (3 PR nối tiếp trên cùng bộ tài liệu)
- **Trạng thái:** Đã duyệt (chủ dự án, 2026-12-18, TQ-1..TQ-8 theo đề xuất)
- **Yêu cầu:** [requirements.md](requirements.md)
- **Kế thừa:** [seasonal-themes/design.md](../seasonal-themes/design.md), [noel-nang-cao/design.md](../noel-nang-cao/design.md), [ADR-0025](../../adr/0025-cau-hinh-chu-de-theo-mua-nhung-vao-html-isr.md), [ADR-0026](../../adr/0026-trang-tri-theo-mua-gan-bang-data-attribute-va-canh-hero-ghep-manh.md), [ADR-0027](../../adr/0027-hieu-ung-khung-chung-o-trang-cong-khai-va-ngan-sach-js.md)
- **ADR mới:** [ADR-0036](../../adr/0036-chu-de-am-lich-bang-ngay-tet-trong-code-va-lop-con-giap.md)
- **Google Doc:** không xuất
- **Giao diện:** Figma **trước PR2**: bộ Dê con, Hero trang chủ, ảnh bìa trang chi tiết và Rái Cá áo dài (BR-13). PR1 và PR3 không cần Figma (mục 4.1).

## 1. Tóm tắt giải pháp

- **Tết là chủ đề thứ hai trong cơ chế mùa đã có** (ADR-0025/0026): vẫn dùng `<html data-season="tet" data-season-scope>` do script `<head>` gắn trước lần vẽ đầu, khối màu nhỏ trong `globals.css`, phần nặng trong `public/themes/tet.css` và `public/themes/tet/*.vN.svg` (chỉ tải ở `SITE` / `SITE_FX`).
- **Khoảng ngày theo âm lịch** lấy từ bảng `TET_CALENDAR` trong `web/src/lib/tet-calendar.ts` (10 năm 2027–2036, lịch VN UTC+7). API/DB chỉ lưu **chế độ + mức độ** cho Tết; danh mục API đánh dấu `calendar: "LUNAR"`.
- **Lớp con giáp** bật bằng `data-season-zodiac="dinh-mui"` trên `<html>`; năm không có bộ hình thì CSS dùng lớp chung.
- **Không đụng Noel:** `noel.css` không sửa. Mọi selector của `tet.css` có tiền tố `html[data-season="tet"]`, nên các móc chỉ Noel mới có (AC-03.7) tự không hiện gì khi đang là Tết. Một danh sách cho phép trong test chặn `tet.css` trang trí ngoài vị trí BR-06.
- **3 PR:** PR1 nền (API + DB + bảng ngày + script + màu + nút gạt + `/admin/settings`); PR2 trang khách + vé + bộ Dê; PR3 `/staff/scan` + đầu trang hồ sơ (khung trang trí dùng chung).

## 2. API

| Method | Đường dẫn | Quyền | Mô tả | US |
| --- | --- | --- | --- | --- |
| GET | `/api/seasonal-themes` | công khai | **Sửa:** thêm phần tử `tet` (không có `start` / `end`, có `calendar: "LUNAR"`) | US-02 |
| GET | `/api/admin/seasonal-themes` | ADMIN | **Sửa:** thêm `tet`; `defaults` của Tết chỉ có `mode`, `scope` | US-01 |
| PUT | `/api/admin/seasonal-themes/:themeId` | ADMIN (+ demoGuard, rate limit như cũ) | **Sửa:** `themeId = tet` dùng schema âm lịch | US-01 |

Không có endpoint mới. Noel giữ đúng dạng request / response cũ. Postman: thêm ví dụ `PUT …/tet`.

### Dữ liệu trả về (GET công khai, `data.themes[]`, sắp theo `priority`)

```json
[
  { "id": "tet", "mode": "AUTO", "scope": "TOGGLE", "priority": 0, "calendar": "LUNAR" },
  { "id": "noel", "mode": "AUTO", "scope": "TOGGLE", "start": { "month": 12, "day": 1 }, "end": { "month": 1, "day": 6 }, "priority": 1 }
]
```

- Tết `priority: 0` < Noel `1` → Tết thắng khi cùng chế độ (BR-05, Q4). "Luôn bật" vẫn thắng "Tự động".
- Thứ tự mảng đổi (Tết lên đầu): test cũ nào so cả mảng thì đổi sang tìm theo `id` (TQ-1).
- Bản admin thêm `name`, `defaults`, `version`, `updatedAt`, `updatedBy` như cũ; Tết có thêm `calendar: "LUNAR"` và `defaults: { mode: "AUTO", scope: "TOGGLE" }` (Q5).

### `PUT /api/admin/seasonal-themes/:themeId`

Thứ tự middleware như cũ: `noStore → requireAuth → requireRole(ADMIN) → demoGuard → writeLimiter → validate(params) → validate(body theo loại chủ đề)`. Chọn schema theo danh mục: `calendar === "LUNAR"` → `updateLunarThemeSchema`, còn lại (kể cả mã lạ, để service trả 404 như cũ) → `updateSeasonalThemeSchema` giữ nguyên.

- **Body Tết (Zod `strictObject`):** `mode` ∈ `AUTO|ON|OFF`, `scope` ∈ `TOGGLE|SITE|SITE_FX`, `version` int 0..2147483647. Có `start` hoặc `end` → 400, `details: [{ field: "start" | "end", message: "Chủ đề Tết tính ngày theo âm lịch, không chỉnh được ngày" }]` (AC-01.6: không âm thầm bỏ qua).
- **Body Noel:** không đổi.
- **200:** `{ data: { theme } }` (dạng admin ở trên).
- **Service:** Tết ghi `startMonth/startDay/endMonth/endDay = NULL`. Khoá lạc quan bằng `version` giữ nguyên (create khi `version = 0`, `updateMany where version` khi > 0, P2002 / count 0 → 409).

| HTTP | `error.code` | Khi nào | Thông báo hiển thị |
| --- | --- | --- | --- |
| 400 | `BAD_REQUEST` | `mode` / `scope` sai; Tết có `start` / `end`; Noel sai ngày / > 62 ngày | Theo từng trường (dưới ô) |
| 401 | `UNAUTHORIZED` / `SESSION_EXPIRED` | chưa đăng nhập / hết phiên | chuyển `/login` như cũ |
| 403 | `FORBIDDEN` | CUSTOMER / STAFF | "Bạn không có quyền thực hiện thao tác này" |
| 403 | `DEMO_ACCOUNT_READONLY` | Quản lý demo | như seasonal-themes |
| 404 | `SEASONAL_THEME_NOT_FOUND` | mã không có trong danh mục | như cũ |
| 409 | `SEASONAL_THEME_CHANGED` | `version` lệch (hai Quản lý cùng sửa) | như cũ |
| 429 | `TOO_MANY_REQUESTS` | > 30 lần / 15 phút / tài khoản | như cũ |

```mermaid
sequenceDiagram
    participant C as Client (/admin/settings)
    participant A as API
    participant D as MySQL
    C->>A: PUT /api/admin/seasonal-themes/tet { mode, scope, version }
    A->>A: requireRole(ADMIN), demoGuard, rate limit
    A->>A: Danh mục: tet là LUNAR, validate updateLunarThemeSchema
    alt Có start / end hoặc mode / scope sai
        A-->>C: 400 BAD_REQUEST (details theo trường)
    else Hợp lệ
        A->>D: BEGIN
        alt version = 0
            A->>D: INSERT seasonal_themes (theme_id='tet', ngày = NULL, version=1)
            D-->>A: P2002 (đã có dòng) thì 409
        else version > 0
            A->>D: UPDATE ... SET version=version+1 WHERE theme_id='tet' AND version=?
            D-->>A: 0 dòng thì 409 SEASONAL_THEME_CHANGED
        end
        A->>D: SELECT dòng vừa ghi + người sửa; COMMIT
        A-->>C: 200 { data: { theme } }
    end
```

## 3. Database

- **Sửa** model `SeasonalTheme` (`seasonal_themes`): `startMonth`, `startDay`, `endMonth`, `endDay` từ `Int` thành `Int?` (cột `start_month`, `start_day`, `end_month`, `end_day` cho phép `NULL`). Quy ước: chủ đề `LUNAR` luôn `NULL`; chủ đề cố định luôn có đủ 4 giá trị (service đảm bảo; dòng cố định bị thiếu ngày → đọc mặc định danh mục). Sửa comment trong `schema.prisma`.
- Không thêm bảng, không thêm index. Dòng Noel đã có không đổi.
- **Migration:** `seasonal_theme_lunar_window` (chỉ `ALTER TABLE … MODIFY … NULL` 4 cột).

```mermaid
erDiagram
    users ||--o{ seasonal_themes : "sửa gần nhất (updated_by_id, SET NULL)"
    users {
        int id PK
        varchar name
        enum role
    }
    seasonal_themes {
        varchar theme_id PK "noel | tet (danh mục trong code)"
        enum mode "AUTO | ON | OFF"
        enum scope "TOGGLE | SITE | SITE_FX"
        tinyint start_month "NULL với chủ đề LUNAR (mới cho phép NULL)"
        tinyint start_day "NULL với LUNAR"
        tinyint end_month "NULL với LUNAR"
        tinyint end_day "NULL với LUNAR"
        int version "khoá lạc quan"
        int updated_by_id FK
        datetime created_at
        datetime updated_at
    }
```

## 4. Frontend

### 4.1 Màn hình và Figma

| Màn hình | Đường dẫn | Server / Client | API | Thay đổi | PR | Figma |
| --- | --- | --- | --- | --- | --- | --- |
| Cài đặt (mục Chủ đề theo mùa) | `/admin/settings` | Client như cũ | GET/PUT admin ở trên | Thẻ Tết: dòng âm lịch chỉ đọc, trạng thái, câu mô tả mức riêng, cảnh báo trùng Noel, xem trước | PR1 | Không (dùng lại thẻ Noel) |
| Nút gạt Sáng / Tối | mọi trang | Client | – | Cành mai (Sáng) / đèn lồng (Tối) tĩnh | PR1 | Không (SVG nhỏ, vẽ trong code) |
| Trang chủ | `/` | Server (giữ) | không mới | Hero Tết + pill, cành mai trên thẻ | PR2 | **Có** (màn hình chính) |
| Kết quả tìm | `/venues` | như cũ | không | Cành mai trên thẻ, rỗng dê + lì xì | PR2 | Không |
| Chi tiết cụm sân | `/venues/[slug]` | Server ISR (giữ) | không | Mai + câu đối trên ảnh bìa | PR2 | **Có** (màn hình chính) |
| Đặt sân – thành công | `/booking/new` | Client | không | Dê trao lì xì, confetti cánh mai | PR2 | **Có** (thuộc bộ Dê) |
| Đơn của tôi + Mã check-in | `/account/bookings` | như cũ | không | Góc hoa văn + triện; rỗng dê | PR2 | Không (dùng hình bộ Dê) |
| 404, đang tải | `not-found.tsx`, `account/**/loading.tsx` | Server | – | Dê ngơ ngác; bông mai tĩnh | PR2 | Không (dùng hình bộ Dê) |
| Rái Cá | widget | Client | – | Áo dài + khăn đóng, 7 tư thế | PR2 | **Có** (BR-13) |
| Quét mã | `/staff/scan` | Client | không | Dải "Xuân Đinh Mùi", góc ngoài camera, dê chờ, thẻ thành công | PR3 | Không (hình nhỏ tái dùng phong cách đã duyệt) |
| Đầu trang hồ sơ | `/account/<tab>` | như cũ | không | Ảnh bìa / dải chúc, viền avatar, tab đang chọn | PR3 | Không |

**Figma trước PR2 (ui-designer, mobile 375 + desktop 1280, Sáng + Tối):** (1) bộ Dê con: Hero ngày / đêm, trao lì xì, cầm lì xì rỗng, ngơ ngác cầm vợt, bản nhỏ ≤ 64 px; (2) Hero trang chủ Tết (bản cắt gọn 375px); (3) ảnh bìa chi tiết có mai + câu đối (Q7); (4) Rái Cá áo dài. Xuất SVG mảng phẳng, chữ chuyển thành path, không raster, không `filter` / `feTurbulence` (ánh nhũ giấy điệp vẽ bằng gradient CSS). Hình nguồn đặt ở `docs/features/tet-theme/assets/`.

4 trạng thái của mọi màn hình **không đổi**; chỉ đổi hình minh hoạ trong khung rỗng / 404 có sẵn. SEO: không đổi metadata, vẫn một `h1`, mọi trang trí `aria-hidden`.

### 4.2 Cấu trúc code web

| File | Việc | PR |
| --- | --- | --- |
| `lib/tet-calendar.ts` (mới, không import) | `TET_CALENDAR`, `TET_ART_YEARS = { 2027: "dinh-mui" }`; `tetWindowOf(entry)`, `currentOrNextTet(now)` (dòng đầu tiên có mùng 7 ≥ hôm nay giờ VN), `inTetWindow(now)`, `tetZodiacKey(now)`, `tetTableRunway(now)` | 1 |
| `lib/seasonal-theme.ts` | `SeasonId = "noel" \| "tet"`; `SeasonConfig` union `{ calendar?: undefined, start, end }` / `{ calendar: "LUNAR" }`; `SEASON_CATALOG_WEB` thêm Tết (union theo `calendar`) + `fall: { kind }` (PR1; `max` / `excludeAccount` thêm ở PR2 cùng `season-fall.tsx`). Câu mô tả mức (BR-08) nằm ở `features/seasonal-themes/schema.ts` (`TET_SCOPE_DESCRIPTIONS`, `scopeDescription()`) để bundle chung không mang chuỗi chỉ dùng ở màn cài đặt; tên can chi ở `lib/tet-names.ts` vì cùng lý do; `resolveSeason`, `themeStatus`, `overlapDays` biết loại âm lịch; `parseSeasonConfig` nhận Tết không có ngày; `sanitizeSeasons` **điền mặc định cho mã danh mục bị thiếu** | 1 |
| `lib/season-init.ts` | Nhúng bảng rút gọn `[[20270130,20270212],…]` + `ART` qua `safeJson` (sinh từ `TET_CALENDAR`, không chép tay); `ok()` nhận Tết không có ngày; `load()` điền mặc định; gắn `data-season-zodiac` | 1 |
| `components/theme/season-runtime.ts` | `applySeason` gắn / gỡ `data-season-zodiac`; `ensureCss` **đổi `href` khi mã chủ đề khác** (sửa lỗi: đang mùa Noel mà xem trước Tết thì `noel.css` đã có nên `tet.css` không bao giờ được tải) | 1 |
| `app/globals.css` khối `season:tet` | Biến màu (mục 4.4), luật `[data-season-part="tet"]` và `[data-season-part="tet-dinh-mui"]`, kích thước phần tử phụ thuộc bố cục (nếu có), giảm chuyển động. ≤ 2 KB chưa nén, **không** ghi đè `--primary`, `--background`, `--card`, `--turf` và biến trạng thái (Q14) | 1 |
| `components/theme/theme-toggle.tsx/.css` | Nhóm `<g class="tt-tet">` (mai / đèn lồng), ẩn bằng `html:not([data-season="tet"]) .tt-tet` | 1 |
| `public/themes/tet.css` + `public/themes/tet/*.v1.svg` | Toàn bộ trang trí nặng; tiền tố `html[data-season="tet"]:is([data-season-scope="site"],[data-season-scope="site_fx"])`, phần chỉ hiệu ứng thì `…[data-season-scope="site_fx"]` | 1 (nav) → 2 → 3 |
| `features/seasonal-themes/components/seasonal-theme-card.tsx` | Nhánh `calendar === "LUNAR"`: ẩn 2 ô ngày, hiện dòng chỉ đọc, gửi body không có ngày | 1 |
| `scripts/theme-assets.mjs` (tổng quát hoá `noel-assets.mjs`, tham số `<theme>`) | Chép `docs/features/<theme>/assets` → `public/themes/<theme>/*.vN.svg`, SVGO, in gzip | 2 |
| `components/theme/season-effects.tsx` + `season-snow.tsx` → `season-fall.tsx` | Rơi theo danh mục: Noel tuyết 50/25 như cũ; Tết cánh mai 30/15 và **không** ở `/account/*`; hình cánh khai báo trong `tet.css` | 2 |
| `features/booking/components/season-confetti.tsx` | Bảng màu / hình mảnh theo `data-season` (Tết: Vàng mai, Hồng đào, Son triện, mảnh bo tròn dạng cánh) | 2 |
| `components/layout/page-header.tsx` | Prop `frame?: string` → `data-season-frame` (giữ `season` của Noel) | 3 |

**Lệ thuộc giữa các PR:** PR2, PR3 chỉ thêm luật vào `tet.css`, thêm hình và thêm thuộc tính móc. PR1 đã đủ cho Tết hiện (nút gạt + màu) dù PR2/PR3 trễ (Q17).

### 4.3 Móc trang trí (trả lời TQ-D)

Nguyên tắc: **dùng lại `data-season-slot` khi vị trí giống hệt Noel; thêm `data-season-part="tet"` song song với `part="noel"`; thêm `data-season-frame` trung tính cho khung dùng chung của `/staff/scan` và hồ sơ.**

| Vị trí (BR-06) | Móc | Ghi chú |
| --- | --- | --- |
| Gạch chân / viền nhấn thanh điều hướng | slot `nav` (dùng lại) | Chỉ màu `--season-accent`; không dây đèn |
| Hero | slot `hero`, `hero-strip` (dùng lại) + container mới `<div data-season-part="tet" data-season-deco="hero-tet">` với các mảnh `hero-tet-goat-day`, `hero-tet-goat-night`, `hero-tet-mai`, `hero-tet-lantern`, `hero-tet-hill` | Không dùng lại `hero-scene` vì nó là `part="noel"`. Đồi cỏ / trời bằng gradient CSS |
| Pill Hero | `<span data-season-part="tet">Mừng Xuân<span data-season-part="tet-dinh-mui"> Đinh Mùi</span></span>` | `aria-hidden` như pill Noel (Q6); chữ Mực tàu trên nền Vàng mai |
| Thẻ cụm sân | slot `venue-cover` (dùng lại, khung ảnh, `overflow` sẵn) | Mai `::after` góc trên phải, **trong** khung; không cần `venue-grid` (luật đệm lưới chỉ của Noel) |
| Ảnh bìa chi tiết | slot `venue-hero-cover` (dùng lại) | `::before` = câu đối trái; `::after` = câu đối phải + mai (2 lớp `background`), `inset: 0`, `pointer-events: none` |
| Thành công đặt sân | slot `success-card` (dùng lại) + phần tử rỗng mới `part="tet"` `deco="tet-goat-lixi"` | Hộp quà Noel là `part="noel"` → ẩn tự động |
| Thẻ đơn | slot `ticket-body`, `ticket-stamp` (dùng lại) | Góc hoa văn + triện nhỏ nằm trong thẻ |
| Hộp thoại Mã check-in | slot `qr-frame` (dùng lại) + deco mới `part="tet"` `deco="tet-seal"` | Triện và góc chỉ ngoài hộp trắng; không thêm khoảng trống. Nếu Figma cần chỗ thì kích thước khai báo trong khối `season:tet` của `globals.css` (tránh CLS khi `tet.css` tới trễ) |
| Rỗng `/venues`, `/account/bookings` | slot `venues-empty` / `empty-gift` (dùng lại; FE kiểm từng chỗ dùng) | Slot nào cũng được dùng ở trang ngoài BR-06 (vd `empty-otter-gift` ở `/staff/*`) thì **không** viết luật Tết cho slot đó; cần thì thêm slot `empty-tet` |
| 404 | slot mới `not-found` ở `app/not-found.tsx`, `app/venues/[slug]/not-found.tsx` | |
| Đang tải | slot mới `loading` ở `app/account/loading.tsx`, `app/account/bookings/loading.tsx` | Trang công khai không có `loading.tsx` (ADR-0027) – TQ-3 |
| Rái Cá | `<g data-season-part="tet">` trong `OtterBadge` (tầng 0), `OtterFlat` | Giữ quả bóng (Q9); không import mới vào tầng 0 |
| Cánh mai rơi | `data-season-snow` (dùng lại tên để giữ luật giảm chuyển động chung) + `data-fall="petal"` | |
| `/staff/scan` | `data-season-frame="scan-head"` (qua `PageHeader frame`), `scan-camera` (bọc khung camera), `scan-idle` (phần tử rỗng cạnh khối nhập mã), `scan-success` (trong `CheckInSuccess`); gốc trang có `data-scan-phase={phase.kind}` | Dê chờ chỉ khi `[data-scan-phase="scan"]` |
| Hồ sơ | `data-season-frame="profile-cover"` + `data-profile-kind="customer\|staff"`, `profile-avatar`, `profile-tabs` | Tab đang chọn: chọn `[aria-current="page"]` bên trong; FE kiểm pseudo-element chưa bị chỉ báo hiện có chiếm |

**Ẩn móc Noel khi đang Tết (AC-03.7) mà không phá test Noel:**

1. Không sửa `noel.css`. Mọi luật trong đó đã có tiền tố `html[data-season="noel"]` (test TC-434), và `[data-season-part="noel"]` chỉ hiện dưới `data-season="noel"` → khi Tết thì tự tắt.
2. `tet-assets.test.ts` (mới, theo mẫu `noel-assets.test.ts`): mọi selector có tiền tố Tết; không khai báo biến màu; không `padding` / `margin` / `gap` trên phần tử thật; `url()` trỏ tới file có thật; **danh sách cho phép** slot / deco / frame (bảng trên). Slot chỉ Noel mới có (`logo`, `search`, `filters`, `price-table`, `booking-steps`, `cost`, `contact`, `sidebar`, `page-head`, `footer`, `gift-grid`, `venue-card`, `venue-grid`, `venue-hero-hat`, `empty-otter-gift`) xuất hiện trong `tet.css` → đỏ.
3. Các test Noel hiện có (`globals.season.test.ts` theo từng khối, `page.test.tsx`, `season-slots.test.tsx`, `otter-flat.test.tsx`, `noel-assets.test.ts`, E2E `seasonal-themes`, `noel-nang-cao*`) không phải sửa, vì phần Tết dùng `part="tet"` riêng và khối `globals.css` riêng. Ngoại lệ: test API so cả mảng danh sách chủ đề (TQ-1).
4. E2E Tết: trong mùa Tết `SITE`, mọi slot chỉ Noel có `getComputedStyle(el, "::before"/"::after").content === "none"` (hoặc không có `background-image`), và không có request tới `/themes/noel*`.

**Khung dùng chung (AC-07.5, Q15):** các móc `data-season-frame` mang tên trung tính và có sẵn trong HTML quanh năm (vài chục byte). Chủ đề nào muốn trang trí thì chỉ cần viết luật trong `<id>.css` của mình. Noel giữ nguyên như hiện tại (holly trên `page-head` ≥ lg), PR3 không vẽ thêm phần Noel.

### 4.4 Màu và tương phản (trả lời TQ-C, phần màu)

Số dưới đây **tính thật** bằng công thức WCAG 2.x, chưa đo qua canvas. Nền hiện có: Sáng `--background` `#ffffff`; Tối `--background` `#0a130e`, `--card` `#101c15`.

| Cặp (chữ hoặc nét / nền) | Tỷ lệ | Kết luận |
| --- | --- | --- |
| Vàng mai `#F2B705` / trắng | **1,82** | Không dùng làm chữ hay nét mảnh trên nền sáng (dưới cả 3:1) |
| Hồng đào `#E8899A` / trắng | **2,48** | Không dùng làm chữ / nét trên nền sáng |
| Mực tàu `#1F1A17` / Vàng mai | **9,48** | Đạt: chữ trên nền Vàng mai (pill Hero) |
| Mực tàu / Giấy điệp `#F6EEDC` | **14,92** | Đạt: chữ câu đối |
| Son triện `#B8322A` / Giấy điệp | **5,15** | Đạt 4,5 (chữ triện); Giấy điệp / Son = 5,15 khi triện nền đỏ chữ giấy |
| Son triện / nền Tối `#0a130e` | **3,17** | Chỉ đạt mức hình (≥ 3): triện ở Tối phải có nền Giấy điệp bao ngoài |
| Vàng mai / Son triện (bao lì xì) | **3,27** | Chỉ là hình (≥ 3), không dùng cho chữ |
| Lá non `#0F6B3A` / trắng · / Giấy điệp | **6,59** · **5,71** | Đạt (nút, liên kết) |
| Vàng mai / nền Tối · / card Tối | **10,38** · **9,63** | Đạt: điểm nhấn ở Tối dùng Vàng mai gốc |
| Hồng đào / nền Tối · / card Tối | **7,62** · **7,07** | Đạt |
| Vàng mai / `--turf` Sáng `#0F6B3A` · Tối `#0F5A32` | **3,63** · **4,57** | Chỉ là hình trên Hero, không dùng cho chữ |
| `--chalk` `#F3F1E7` / `--turf` (h1 Hero) | **5,82** | Không đổi; trời Tết sau vùng chữ phải giữ ≥ 4,5 (test như Noel) |
| **Vàng mai đậm** `#8A6500` / trắng · / `#eef4f0` | **5,33** · **4,78** | Đề xuất làm `--season-accent` Sáng (gạch chân, icon) – TQ-5 |
| **Hồng đào đậm** `#B03A55` / trắng · / Giấy điệp | **5,86** · **5,08** | Đề xuất làm `--season-accent-2` Sáng – TQ-5 |
| Dải "Xuân Đinh Mùi" Sáng `#FDF6E1`: `h1` `#10231a` · mô tả `#56655c` | **15,22** · **5,70** | Đạt |
| Dải Tối `#2A2A0D`: `h1` `#e8efe9` · mô tả `#a3b5aa` | **12,51** · **6,79** | Đạt |
| Mô tả `#56655c` / Vàng mai đặc | **3,39** | **Không đạt** → hoa văn / chữ SVG trên dải đặt **ngoài** hộp chữ `h1` + mô tả (đầu phải dải); E2E đọc pixel canvas sau `h1` |

Biến trong khối `season:tet`: Sáng `--season-accent: #8a6500; --season-accent-soft: #fdf6e1; --season-accent-soft-fg: #1f1a17; --season-gold: #8a6500`; Tối `--season-accent: #f2b705; --season-accent-soft: #2a2a0d; --season-accent-soft-fg: #f2b705`. Màu hình (Mực tàu, Giấy điệp, Son) chỉ nằm trong SVG. `--primary` giữ nguyên (Sáng `#0F6B3A`, Tối `#3FBF7A`; TQ-6). Test tự động đọc `globals.css` bằng `lib/contrast.ts` như Noel.

### 4.5 Ngân sách và tải lười (trả lời TQ-C, phần hiệu năng)

**Mốc Noel (đo 2026-12-18, gzip -9 các file đang có):** mỗi SVG 0,3–1,3 KB (lớn nhất `tree-gifts` 1,29 KB); Hero Sáng (`hero-tree-day` + `hero-sun`) ≈ 1,5 KB; Hero Tối (cây + đèn + trăng) ≈ 1,9 KB; `noel.css` 5,4 KB. `docs/lighthouse.md` **chưa có** số Lighthouse production của Noel `SITE` / `SITE_FX` (TC-1495 "đo sau merge") → chưa có mốc để so (TQ-7).

| Hạng mục | BR-15 (trần) | Đề xuất mục tiêu (TQ-4) | Cách kiểm |
| --- | --- | --- | --- |
| Mỗi SVG | ≤ 8 KB | ≤ 4 KB (dê lớn ≤ 6 KB) | `tet-assets.test.ts` gzip |
| Hero mỗi biến thể | ≤ 20 KB | ≤ 12 KB | test cộng các file của biến thể |
| Tổng hình Tết một trang | ≤ 40 KB | ≤ 25 KB | E2E cộng `encodedBodySize` của `/themes/tet/` |
| `tet.css` | (chưa có) | ≤ 7 KB gzip | test |
| `globals.css` khối Tết | ≤ 2 KB chưa nén | như BR-15 | `globals.season.test.ts` theo khối |
| Bảng ngày | ≤ 1 KB | trong script ≈ 0,2 KB | test độ dài chuỗi |
| JS thêm | ≤ 5 KB công khai và `/staff/scan`, ≤ 3 KB `/account/*` | PR1 ≤ 1 KB (bảng + logic + nhóm SVG nút gạt); tầng 0 Rái Cá ≤ 0,8 KB | `npm run size` so `main`, ghi `docs/lighthouse.md` |

**Giữ ảnh bìa là LCP, Hero không là LCP, CLS = 0:**

- Hình chỉ là `background-image` trong `tet.css` (0 request ngoài mùa và ở `TOGGLE`). Ảnh bìa vẫn `preload` + `fetchPriority="high"` trong HTML nên được tìm thấy trước `tet.css`.
- **Trang trí trễ (`data-season-late`):** ở `/venues/[slug]` và thẻ cụm sân, `url()` của mai / câu đối chỉ khai báo dưới `html[data-season-late]`. `SeasonEffects` gắn thuộc tính này sau `load` + `requestIdleCallback`, cùng cơ chế với `data-season-warm` đã có. Kết quả: ảnh trang trí không tranh băng thông với ảnh LCP; khi hiện thì mờ dần 200 ms (tức thì nếu giảm chuyển động). Hộp trang trí có kích thước cố định từ đầu nên không dịch bố cục (TQ-2).
- Mảnh Hero luôn nhỏ hơn ứng viên LCP (mỗi mảnh ≤ 40% diện tích Hero, như Noel). Biến thể Sáng / Tối chỉ tải biến thể đang hiện; biến thể còn lại tải trước bằng `data-season-warm` ở `SITE_FX`.
- Kích thước của mọi phần tử có thể ảnh hưởng bố cục khai báo trong khối `globals.css` (không nằm trong `tet.css`), để Firefox tải `tet.css` trễ cũng không gây CLS. E2E kiểm LCP entry không phải URL `/themes/` và CLS = 0.

### 4.6 Chuyển động (BR-07, BR-09)

- Hero `SITE_FX`: chuyển cảnh `opacity` 0,6 s; `SITE` / giảm chuyển động: tức thì.
- Thành công đặt sân: `useSeasonCelebration` giữ nguyên quy tắc khoá (chỉ ghi khi thật sự chạy). Dê trao lì xì ≤ 1,2 s là keyframes trong `tet.css`. Confetti dùng chunk lười cũ với bảng màu Tết, 3,5 s rồi gỡ.
- Cánh mai rơi: 4 điều kiện như tuyết, **cộng thêm** loại `/account/*` (danh mục `fall.excludeAccount`). Tối đa 30 / 15 cánh; dừng khi tab ẩn; z-30, dưới khung xem ảnh (z-100).
- Check-in thành công: cánh mai bung **bên trong** khoảng ≤ 1,0 s của `check-in-success.css` (delay + duration ≤ thời lượng hiện tại); không phát lại sau hoàn tác.
- Đèn lồng phát sáng tĩnh (không nhấp nháy). Mọi keyframes Tết bị tắt bởi luật giảm chuyển động chung trong `globals.css`.

### 4.7 `/admin/settings` (US-01)

- Thẻ Tết: chế độ, 3 mức kèm câu riêng (BR-08), người / thời điểm sửa. Dòng chỉ đọc: "Theo âm lịch: 23 tháng Chạp → mùng 7 tháng Giêng · Tết Đinh Mùi: 30/01/2027 → 12/02/2027" (lấy từ `currentOrNextTet(now)`).
- Trạng thái: `themeStatus` nhánh âm lịch → "Chưa tới mùa, bắt đầu 30/01/2027" / "Đang hiện từ 30/01/2027 đến 12/02/2027" / "Đang tắt" / "Luôn bật, không theo ngày". Khi bảng đã hết thì hiện "Chưa có ngày Tết các năm sau trong hệ thống – Tết sẽ không tự hiện. Cần cập nhật bảng ngày Tết" (AC-01.4).
- Cảnh báo trùng (AC-01.5): `overlapDays` giữa khoảng Noel đang sửa (dd/MM) và khoảng Tết sắp tới (có năm) → "Noel và Tết trùng ngày 30/01–31/01/2027, chỉ Tết được hiện". Vẫn cho lưu.
- Xem trước: `startPreview("tet", scope)` giữ nguyên; xem trước gắn `data-season-zodiac` theo năm Tết sắp tới (18/12/2026 → `dinh-mui`).

## 5. Ngày Tết 2027–2036 (trả lời TQ-B)

**Cách lấy:** thuật toán Hồ Ngọc Đức (chuyển dương → âm, `timeZone = 7`), chạy cho từng năm; cùng thuật toán chạy với `timeZone = 8` để thấy năm nào lệch lịch Trung Quốc. Kiểm thuật toán bằng các tiền lệ đã biết: 1985 VN 21/01 – TQ 20/02, 2007 VN 17/02 – TQ 18/02, cả hai đều ra đúng.

| Âm lịch | Con giáp | 23 tháng Chạp | Mùng 1 | Mùng 7 (hết ngày) | Số ngày hiện | Mùng 1 theo TQ (UTC+8) | Độ chắc chắn |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Đinh Mùi 2027 | Dê | **30/01/2027** | **06/02/2027** | 12/02/2027 | 14 | 06/02 | Cao (sóc 22:56 giờ VN, cách nửa đêm ~1 giờ) |
| Mậu Thân 2028 | Khỉ | 19/01/2028 | 26/01/2028 | 01/02/2028 | 14 | 26/01 | Cao |
| Kỷ Dậu 2029 | Gà | 06/02/2029 | 13/02/2029 | 19/02/2029 | 14 | 13/02 | Khá – sóc tháng Chạp 00:25 giờ VN 15/01/2029 (sát nửa đêm) |
| Canh Tuất 2030 | Chó | 26/01/2030 | **02/02/2030** | 08/02/2030 | 14 | **03/02 (lệch)** | Khá – sóc 23:09 giờ VN 02/02 = 00:09 giờ Bắc Kinh 03/02 |
| Tân Hợi 2031 | Lợn | 16/01/2031 | 23/01/2031 | 29/01/2031 | 14 | 23/01 | Khá – sóc tháng Chạp 00:32 giờ VN 25/12/2030 |
| Nhâm Tý 2032 | Chuột | 04/02/2032 | 11/02/2032 | 17/02/2032 | 14 | 11/02 | Cao |
| Quý Sửu 2033 | Trâu | 23/01/2033 | 31/01/2033 | 06/02/2033 | 15 | 31/01 | Cao |
| Giáp Dần 2034 | Hổ | 11/02/2034 | 19/02/2034 | 25/02/2034 | 15 | 19/02 | Cao (năm 2033 nhuận tháng 11 ở cả hai lịch; tháng Chạp không nhuận) |
| Ất Mão 2035 | Mèo | 31/01/2035 | 08/02/2035 | 14/02/2035 | 15 | 08/02 | Cao |
| Bính Thìn 2036 | Rồng | 20/01/2036 | 28/01/2036 | 03/02/2036 | 15 | 28/01 | Cao |

- **Đã xác nhận:** 23 tháng Chạp Bính Ngọ = **30/01/2027**, mùng 1 Đinh Mùi = **06/02/2027** (khớp requirements).
- Số ngày 14 hay 15 tuỳ tháng Chạp thiếu (29) hay đủ (30). Noel mặc định (hết 06/01) không trùng năm nào: 23 tháng Chạp sớm nhất là 16/01/2031 (BR-05).
- "Khá" nghĩa là sóc cách nửa đêm dưới 1 giờ. Sai số của thuật toán chỉ vài phút nên kết quả vẫn đúng, nhưng nên đối chiếu thêm một lịch VN đã in / xuất bản (lịch vạn niên của Hồ Ngọc Đức, hoặc lịch do Viện Vật lý / Đài thiên văn VN phát hành) cho 2029, 2030, 2031 trước khi merge PR1.
- **Test đối chiếu:** `tet-calendar.test.ts` chứa bản thuật toán Hồ Ngọc Đức (chỉ trong file test, không vào bundle) và so **từng dòng** của bảng ở `timeZone = 7`. Có một test riêng khẳng định 2030 lệch TQ: VN 02/02 ≠ UTC+8 03/02, để không ai "sửa" bảng theo lịch Trung Quốc. Kèm các bất biến: mùng 1 nằm trong 21/01–20/02; mùng 1 − 23 tháng Chạp ∈ {7, 8}; can chi đúng chu kỳ 60; năm tăng dần; còn ≥ 2 năm phía trước (BR-03).

## 6. Kiểm thử

**Đơn vị / tĩnh (Vitest):** `tet-calendar.test.ts`; `seasonal-theme.test.ts` (mốc AC-02.1 29/01 23:59 → không, 30/01 00:00 → có, 12/02 23:59 → có, 13/02 00:00 → không; Tết thắng Noel; `ON` sau 2036 không có con giáp; `sanitizeSeasons` thiếu `tet` → điền mặc định); `season-init.test.ts` parity script ↔ hàm thuần ở các mốc trên, chạy với `TZ` của máy khác nhau; `season-runtime.test.ts` (đổi `<link>`, `data-season-zodiac`); `globals.season.test.ts` (khối Tết ≤ 2 KB, không biến trạng thái / nền); `tet-assets.test.ts`; test tương phản; test bundle (`season-bundle.test.ts`: không zod; tầng 0 Rái Cá). API: catalog, schema (Tết có `start` → 400), public / admin / update / concurrent / migration cho Tết; test Noel giữ nguyên (chỉ đổi chỗ so cả mảng).

**E2E (Playwright, chỉ chạy CI):** `tet-theme.spec.ts` (PR1), `tet-theme-public.spec.ts` (PR2), `tet-theme-private.spec.ts` (PR3). Dùng `page.clock` đặt giờ VN. 8 tổ hợp {375, 1280} × {`SITE`, `SITE_FX`} × {Sáng, Tối}, cộng `TOGGLE` / Tắt (DOM + Network) và giảm chuyển động (BR-10). QR: giải mã ảnh chụp hộp thoại bằng `jsQR` (đã có, như `decodeFrame` ở `noel-nang-cao.spec.ts`) trong 8 tổ hợp.

**Bài học E2E gần đây (bắt buộc áp dụng):**

1. **Không click nút `aria-disabled`.** Chờ nút hết `aria-disabled` rồi mới bấm; muốn kiểm "không bấm được" thì kiểm thuộc tính, không dùng `click({ force })`.
2. **Đo CLS sau khi trang đứng yên:** chờ `document.fonts.ready`, ảnh đã `decode()`, mạng rảnh, và (với trang có trang trí trễ) có `data-season-late` + thêm 2 `requestAnimationFrame`, rồi mới đọc `layout-shift` (`buffered: true`, bỏ ca `hadRecentInput`).
3. **Đọc màu bằng canvas:** Tailwind v4 trả màu computed dạng `oklab(...)` / `color(srgb ...)`, nên không so chuỗi. Vẽ màu lên canvas 1×1 rồi `getImageData` lấy RGB, sau đó dùng `contrast.ts`.
4. **Kiểm `count()` trước `boundingBox()`:** helper `boxOf` phải `expect(locator).toHaveCount(1)` trước, để lỗi "không có phần tử" không thành `null` khó hiểu.
5. **Chờ animation đang chạy xong** trước khi chụp / đo hình học: `await page.waitForFunction(() => document.getAnimations().every(a => a.playState !== "running"))` (trừ cánh mai rơi vô hạn: tắt bằng `reducedMotion` hoặc loại theo `animationName`).
6. **Tailwind v4:** `outline-none` xoá luôn `focus-visible:outline-2`; dùng `outline-hidden`. Vòng focus của nút ảnh bìa phải nằm **trên** lớp trang trí: kiểm bằng điểm ảnh canvas tại mép vòng focus khi đang Tết.
7. Hình học: hộp trang trí không giao hộp `h1`, chip, giá, nút, video camera, hộp trắng QR; 375px không cuộn ngang (`scrollWidth <= innerWidth`).

## 7. Rủi ro và cách xử lý

| Rủi ro | Cách xử lý |
| --- | --- |
| Ngày Tết sai do lấy theo lịch Trung Quốc (2030) | Bảng VN + test đối chiếu UTC+7 + test khẳng định 2030 lệch (mục 5) |
| Múi giờ máy chạy / biên nửa đêm | So sánh theo khoá ngày `YYYYMMDD` từ `Date.now() + 7h` (như Noel), test parity với nhiều `TZ` |
| Xem trước Tết trong mùa Noel không tải `tet.css` | `ensureCss` đổi `href` theo mã chủ đề (PR1, có test) |
| API cũ / lỗi một phần thiếu `tet` | `sanitizeSeasons` và `load()` điền mặc định theo từng mã |
| Tết che nội dung / QR không quét được | Danh sách vùng cấm + E2E hình học + `jsQR` 8 tổ hợp + quét tay; không đạt thì bỏ khung / triện (AC-05.3) |
| Ảnh trang trí làm chậm LCP ảnh bìa | `data-season-late`, hình nhỏ, LCP entry test, Lighthouse production |
| Firefox tải `tet.css` trễ gây CLS | Luật kích thước nằm trong `globals.css`; `tet.css` không có luật bố cục (test) |
| Phân quyền | Không đổi: PUT vẫn `requireRole(ADMIN)` + demoGuard + rate limit + validate theo loại chủ đề; `/staff/scan` giữ chặn khách |
| Phình bundle chung (Rái Cá tầng 0, nút gạt) | Ngân sách + `npm run size` so `main` mỗi PR |
| Trễ hạn Tết (Q17) | PR1 đủ để phát hành riêng; PR3 trễ thì để năm sau |

## 8. Danh sách task

### PR1 – Nền Tết (mục tiêu 05/01/2027)

**Backend**
- [ ] BE-1 Danh mục: `calendar?: "LUNAR"`, thêm `{ id: "tet", name: "Tết", priority: 0, calendar: "LUNAR", defaults: { mode: "AUTO", scope: "TOGGLE" } }`; sửa comment hướng dẫn thêm chủ đề (mục 9). Test catalog.
- [ ] BE-2 `schema.prisma`: 4 cột ngày `Int?` + comment; migration `seasonal_theme_lunar_window`; `npx prisma generate`; sửa test migration.
- [ ] BE-3 `updateLunarThemeSchema` + chọn schema theo danh mục trong routes; test: Tết hợp lệ 200, Tết có `start` / `end` → 400 đúng `details`, `scope` lạ → 400; Noel không đổi.
- [ ] BE-4 Service: `toPublic` / `toAdmin` nhánh LUNAR (không `start` / `end`, có `calendar`), ghi `NULL`; dòng cố định thiếu ngày → mặc định. Test tích hợp public / admin / update / concurrent (409) cho Tết; test cũ so cả mảng → tìm theo `id`.
- [ ] BE-5 Postman: ví dụ `PUT …/seasonal-themes/tet`; OpenAPI (`src/docs/openapi.routes.ts`): body âm lịch + response có `calendar`; `docs/api/README.md` nếu có liệt kê chủ đề.

**Frontend**
- [ ] FE-1 `lib/tet-calendar.ts` + `tet-calendar.test.ts` (đối chiếu thuật toán, bất biến, 2030 lệch, còn ≥ 2 năm).
- [ ] FE-2 `lib/seasonal-theme.ts`: union cấu hình, danh mục Tết (`scopeDescriptions`, `fall`), `resolveSeason` / `themeStatus` / `overlapDays` / `parseSeasonConfig` / `sanitizeSeasons`; test AC-01.2, AC-01.4, AC-01.5, AC-02.1, AC-02.5.
- [ ] FE-3 `lib/season-init.ts`: bảng rút gọn, `ok()` / `load()`, `data-season-zodiac`; test parity + độ dài script.
- [ ] FE-4 `season-runtime.ts`: zodiac, `ensureCss` đổi `href`; test.
- [ ] FE-5 `globals.css` khối `season:tet` (màu mục 4.4, `part="tet"`, `part="tet-dinh-mui"`); test kích thước + tương phản + không biến cấm.
- [ ] FE-6 Nút gạt: nhóm `tt-tet` (mai / đèn lồng tĩnh), CSS ẩn / hiện; test nút gạt (không còn trang trí Noel, nhãn / kích thước không đổi).
- [ ] FE-7 `public/themes/tet.css` (gạch chân nav) + `tet-assets.test.ts` khung (tiền tố, danh sách cho phép, ngân sách).
- [ ] FE-8 `/admin/settings`: thẻ Tết (dòng âm lịch, trạng thái, câu BR-08, cảnh báo trùng, không ô ngày, body không ngày); test component.
- [ ] FE-9 E2E `tet-theme.spec.ts`: biên ngày bằng `page.clock`, không nháy (Sáng / Tối), xem trước Tết trong mùa Noel tải `tet.css`, ngoài mùa / `TOGGLE` không request `/themes/tet*`, Noel spec vẫn xanh. `npm run size`, ghi `docs/lighthouse.md`.

### PR2 – Trang khách + vé + bộ Dê Đinh Mùi (mục tiêu 20/01/2027; cần Figma đã duyệt)

**Backend:** không có.

**Frontend**
- [ ] FE-10 `scripts/theme-assets.mjs <theme>` (tổng quát hoá `noel-assets.mjs`); xuất SVG từ Figma vào `docs/features/tet-theme/assets/` → `public/themes/tet/*.v1.svg`.
- [ ] FE-11 Hero: container `hero-tet` + mảnh Sáng / Tối, bản 375px trong `hero-strip`, pill, chuyển cảnh 0,6 s `SITE_FX`, `data-season-warm`; test AA trời sau chữ; lớp chung khi không có zodiac.
- [ ] FE-12 Thẻ cụm sân: mai trong `venue-cover`, cổng `data-season-late` (thêm vào `SeasonEffects`).
- [ ] FE-13 Ảnh bìa chi tiết: mai + câu đối (Q7) trên `venue-hero-cover` (cả ảnh thật và minh hoạ SVG); click vẫn mở khung xem; vòng focus trên trang trí; khung xem ảnh không trang trí (AC-03.4).
- [ ] FE-14 Rỗng `/venues`, `/account/bookings`; 404 (slot `not-found`); đang tải (slot `loading`); lớp chung khi không có zodiac.
- [ ] FE-15 Rái Cá áo dài + khăn đóng (`part="tet"`) ở `OtterBadge` + `OtterFlat` 7 tư thế; test tầng 0 ≤ 0,8 KB.
- [ ] FE-16 Thành công đặt sân: dê + lì xì tĩnh (`SITE`), trao lì xì ≤ 1,2 s + confetti bảng màu Tết (`SITE_FX`), không khi lỗi / `already`; test.
- [ ] FE-17 Cánh mai rơi: `season-fall.tsx` theo danh mục, 30 / 15 cánh, loại `/account/*`; test 4 điều kiện + tab ẩn + đổi Sáng.
- [ ] FE-18 Thẻ đơn (`ticket-body`, `ticket-stamp`) + hộp thoại QR (`qr-frame`, `tet-seal`), triện "XUÂN / ĐINH MÙI" hoặc "XUÂN".
- [ ] FE-19 E2E `tet-theme-public.spec.ts` 8 tổ hợp: hình học, CLS, LCP entry, `jsQR`, AC-03.7 (móc Noel trống), Network ngoài mùa; `npm run size`; Lighthouse production sau merge (trung vị 3 lần, `/` và `/venues/[slug]`, `SITE` + `SITE_FX`, Sáng + Tối).

### PR3 – Khu riêng tư (mục tiêu 28/01/2027)

**Backend:** không có.

**Frontend**
- [ ] FE-20 Móc khung dùng chung: `PageHeader frame`, `data-season-frame` ở `ScanPage` / `CameraPanel` / `CheckInSuccess` / `ProfileHeader` / `AccountTabs`, `data-scan-phase`, `data-profile-kind`; test không đổi DOM ngoài thuộc tính.
- [ ] FE-21 `tet.css` + hình PR3: dải "Xuân Đinh Mùi" / "Mừng Xuân" (không sau chữ), góc ngoài camera, dê chờ ≤ 64 px, ảnh bìa hồ sơ (mai + câu đối), dải "Chúc mừng năm mới" (khách), viền avatar ngoài vòng tròn (không ở avatar 32 px header), điểm nhấn tab đang chọn.
- [ ] FE-22 Check-in thành công: mai + câu "Chúc khách năm mới vui khoẻ" (chữ thật, `aria-hidden`, `part="tet"`), bung ≤ 1,0 s ở `SITE_FX`; thẻ lỗi / cảnh báo / "Mã hợp lệ" không trang trí; hoàn tác không phát lại; test announcer đọc đúng 1 lần.
- [ ] FE-23 E2E `tet-theme-private.spec.ts`: hình học (không giao video, nút, ô nhập), AA dải tiêu đề bằng canvas, tab bảo mật không trang trí, 375px thanh tab vẫn cuộn ngang; `npm run size` (`/staff/scan` ≤ 5 KB, `/account/*` ≤ 3 KB).
- [ ] FE-24 Tài liệu: `docs/lighthouse.md`, hướng dẫn thêm chủ đề (mục 9) trong comment danh mục API + web.

## 9. Hướng dẫn thêm chủ đề (cập nhật seasonal AC-04.1 cho loại âm lịch)

1. **API:** thêm phần tử vào `SEASONAL_THEME_CATALOG` (`id` a-z và `-`, `priority`). Chủ đề cố định thì ghi `defaults.start` / `end`; chủ đề âm lịch thì ghi `calendar: "LUNAR"` và không có ngày. Không cần migration, không cần seed.
2. **Web, CSS:** thêm khối `season:<id>` trong `globals.css` (≤ 2 KB), file `public/themes/<id>.css` và hình `public/themes/<id>/*.vN.svg`; móc dùng theo mục 4.3.
3. **Web, danh mục:** thêm phần tử vào `SEASON_CATALOG_WEB` (cùng `id`, `priority`, `calendar`, `scopeDescriptions`, `fall`).
4. **Chỉ chủ đề âm lịch:** bảng ngày trong `lib/<id>-calendar.ts` + test đối chiếu UTC+7; nếu có bộ hình theo năm thì thêm khoá vào `*_ART_YEARS` và luật CSS dưới `[data-season-zodiac="<khoá>"]`.

## 10. Trả lời câu hỏi cho Tech Lead

- **TQ-A:** danh mục có `calendar: "LUNAR"`. API của Tết không nhận `start` / `end`: gửi kèm thì trả **400** (không bỏ qua). DB lưu `NULL` ở 4 cột ngày (migration `seasonal_theme_lunar_window`). `/admin/settings` hiện dòng chỉ đọc tính từ bảng ngày ở trình duyệt. Hướng dẫn thêm chủ đề thành 3 + 1 bước (mục 9). Noel giữ nguyên request / response / test, chỉ test so cả mảng phải đổi (mục 2, 3).
- **TQ-B:** bảng ở mục 5. 30/01/2027 và 06/02/2027 đã xác nhận. 2030 lệch Trung Quốc (VN 02/02). Các năm 2029, 2030, 2031 có sóc gần nửa đêm, nên đối chiếu thêm một lịch VN đã xuất bản; mọi dòng có test đối chiếu thuật toán UTC+7.
- **TQ-C:** tương phản tính ở mục 4.4. Vàng mai / Hồng đào gốc không dùng làm chữ hay nét trên nền sáng; đề xuất biến thể đậm `#8A6500` / `#B03A55` (TQ-5). `h1` trên dải "Xuân Đinh Mùi" đạt 15,22 (Sáng) / 12,51 (Tối) khi hoa văn không nằm sau chữ. Son trên Giấy điệp 5,15. Ngân sách và cách tải lười ở mục 4.5: so với Noel thì BR-15 còn dư nhiều, đề xuất mục tiêu chặt hơn (TQ-4); Lighthouse Noel production chưa có mốc (TQ-7).
- **TQ-D:** mục 4.3. Dùng lại slot khi vị trí trùng Noel; thêm `part="tet"` cho phần tử có nội dung / nhiều lớp; dùng `data-season-frame` trung tính cho `/staff/scan` và hồ sơ. Móc Noel tự tắt khi đang Tết nhờ tiền tố `noel.css`, có danh sách cho phép trong test. Test Noel không phải sửa.

## 11. Câu hỏi mới cho chủ dự án (Tech Lead)

- [x] **TQ-1 – Thứ tự danh sách chủ đề trong API đổi:** Tết `priority: 0` lên đầu mảng. Đề xuất **chấp nhận** và sửa test API so cả mảng thành tìm theo `id`. Phương án khác: thêm trường `order` riêng cho hiển thị để giữ Noel đứng đầu (thêm khái niệm thứ hai, không cần thiết). **Đã chốt 2026-12-18: theo đề xuất.**
- [x] **TQ-2 – Trang trí trễ ở thẻ cụm sân và ảnh bìa:** đề xuất mai / câu đối ở `/venues/[slug]` và thẻ chỉ tải sau `load` + lúc rảnh (hiện chậm khoảng nửa giây, mờ dần 200 ms) để ảnh bìa chắc chắn là LCP và không tranh băng thông. Phương án khác: tải cùng lúc (hình có ngay khung đầu, nhưng thêm 2–4 request trong lúc tải ảnh LCP). **Đã chốt 2026-12-18: theo đề xuất.**
- [x] **TQ-3 – "Màn hình đang tải" là màn nào:** trang công khai không có `loading.tsx` (ADR-0027 cấm ở gốc). Đề xuất chỉ thêm bông mai cho `app/account/loading.tsx` và `app/account/bookings/loading.tsx`. Phương án khác: thêm cả skeleton trong component (lưới giờ, danh sách) – nhiều chỗ hơn, dễ lệch BR-06. **Đã chốt 2026-12-18: theo đề xuất.**
- [x] **TQ-4 – Ngân sách chặt hơn BR-15:** hình Noel thật chỉ 0,3–1,3 KB / file, Hero ≈ 1,5–1,9 KB / biến thể. Đề xuất giữ BR-15 làm trần và đặt mục tiêu: SVG ≤ 4 KB (dê lớn ≤ 6 KB), Hero ≤ 12 KB / biến thể, tổng ≤ 25 KB / trang, `tet.css` ≤ 7 KB gzip; Figma không dùng raster / `filter`. Phương án khác: chỉ giữ số BR-15. **Đã chốt 2026-12-18: theo đề xuất.**
- [x] **TQ-5 – Màu nhấn ở giao diện Sáng:** Vàng mai `#F2B705` trên trắng chỉ đạt 1,82:1, chưa đủ 3:1 cho gạch chân hay icon. Đề xuất dùng **Vàng mai đậm `#8A6500`** (5,33:1) và **Hồng đào đậm `#B03A55`** (5,86:1) làm `--season-accent*` ở Sáng; Vàng mai gốc chỉ dùng làm mảng nền (chữ Mực tàu trên đó) và làm điểm nhấn ở Tối. Phương án khác: ở Sáng không có gạch chân màu Tết (chỉ hình). **Đã chốt 2026-12-18: theo đề xuất.**
- [x] **TQ-6 – "Vẫn xanh Lá non `#0F6B3A`" (AC-02.3):** ở Tối, `--primary` hiện là `#3FBF7A`. Đề xuất hiểu là "giữ nguyên `--primary` hiện có ở cả hai giao diện" (không ép Tối về `#0F6B3A`, vì chỉ đạt 2,8:1 trên nền tối). Phương án khác: không có (ép thì vi phạm AA). **Đã chốt 2026-12-18: theo đề xuất.**
- [x] **TQ-7 – Mốc Lighthouse:** `docs/lighthouse.md` chưa có số production của Noel `SITE` / `SITE_FX`. Đề xuất đo ngay trong mùa Noel (trước 06/01, trung vị 3 lần, `/` và `/venues/[slug]`, Sáng + Tối) làm mốc so cho Tết. Phương án khác: chỉ so với số ngoài mùa. **Đã chốt 2026-12-18: theo đề xuất.**
- [x] **TQ-8 – Đối chiếu ngày Tết với lịch VN đã xuất bản:** đề xuất chủ dự án (hoặc QA) đối chiếu tay 3 năm có sóc gần nửa đêm (2029, 2030, 2031) với một cuốn lịch / trang lịch VN chính thống trước khi merge PR1, rồi ghi nguồn vào comment bảng. Phương án khác: chỉ dựa vào test thuật toán. **Đã chốt 2026-12-18: theo đề xuất.**
