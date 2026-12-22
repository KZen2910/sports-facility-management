# Thiết kế: Giao diện Tết (Tết Đinh Mùi 2027)

- **Slug:** `tet-theme` · **Branch:** `feature/tet-theme` (3 PR nối tiếp trên cùng bộ tài liệu)
- **Trạng thái:** Đã duyệt (chủ dự án: PR1 / PR3 2026-12-18, TQ-1..TQ-8; **PR2 bản v3 2026-12-19**, TQ-9..TQ-13)
- **Yêu cầu:** [requirements.md](requirements.md)
- **Kế thừa:** [seasonal-themes/design.md](../seasonal-themes/design.md), [noel-nang-cao/design.md](../noel-nang-cao/design.md), [ADR-0025](../../adr/0025-cau-hinh-chu-de-theo-mua-nhung-vao-html-isr.md), [ADR-0026](../../adr/0026-trang-tri-theo-mua-gan-bang-data-attribute-va-canh-hero-ghep-manh.md), [ADR-0027](../../adr/0027-hieu-ung-khung-chung-o-trang-cong-khai-va-ngan-sach-js.md)
- **ADR mới:** [ADR-0036](../../adr/0036-chu-de-am-lich-bang-ngay-tet-trong-code-va-lop-con-giap.md), [ADR-0037](../../adr/0037-gsap-cho-hieu-ung-theo-su-kien-cua-chu-de-mua-tai-luoi-co-cong.md) (Chấp nhận – GSAP tải lười)
- **Google Doc:** không xuất
- **Giao diện:** bản chính của hình PR2 là trang xem trước [preview-v3/index.html](preview-v3/index.html), không dùng Figma. Bảng mảnh → file: [ui-design.md](ui-design.md). PR1 và PR3 không cần duyệt hình riêng.
- **Cập nhật 2026-12-22 (sau QA + review PR2):** mục 4.2 và 4.6 ghi lại cho khớp code thật; phần "Chênh lệch so với bản v3" ở cuối mục 4.6 liệt kê từng điểm.
- **Phần PR2 viết lại 2026-12-19** theo bản v3 (mục 4.1–4.6, 6, 7, 8, 11), khớp requirements.md bản v3.

## 1. Tóm tắt giải pháp

- **Tết là chủ đề thứ hai trong cơ chế mùa đã có** (ADR-0025/0026): vẫn dùng `<html data-season="tet" data-season-scope>` do script `<head>` gắn trước lần vẽ đầu, khối màu nhỏ trong `globals.css`, phần nặng trong `public/themes/tet.css` và `public/themes/tet/*.vN.svg` (chỉ tải ở `SITE` / `SITE_FX`).
- **Khoảng ngày theo âm lịch** lấy từ bảng `TET_CALENDAR` trong `web/src/lib/tet-calendar.ts` (10 năm 2027–2036, lịch VN UTC+7). API/DB chỉ lưu **chế độ + mức độ** cho Tết; danh mục API đánh dấu `calendar: "LUNAR"`.
- **Lớp con giáp** bật bằng `data-season-zodiac="dinh-mui"` trên `<html>`; năm không có bộ hình thì CSS dùng lớp chung.
- **Không đụng Noel:** `noel.css` không sửa. Mọi selector của `tet.css` có tiền tố `html[data-season="tet"]`, nên các móc chỉ Noel mới có (AC-03.7) tự không hiện gì khi đang là Tết. Một danh sách cho phép trong test chặn `tet.css` trang trí ngoài vị trí BR-06.
- **3 PR:** PR1 nền (API + DB + bảng ngày + script + màu + nút gạt + `/admin/settings`); PR2 trang khách + vé + bộ Dê; PR3 `/staff/scan` + đầu trang hồ sơ (khung trang trí dùng chung).
- **PR2 (bản v3):** hình lớn (Hero, câu đối, lề) là SVG **chèn inline sau `load` + lúc rảnh**, nên không là LCP và không tốn byte ngoài mùa; hình nhỏ là `background-image` trong `tet.css`. Câu đối chọn **một cặp theo slug**, chữ là path kèm mask nét. Hiệu ứng chạy một lần dùng **GSAP 3.15.1** tải lười (ScrollTrigger chỉ ở `/` ≥ 768px), hiệu ứng lặp dùng CSS, pháo hoa là canvas tự viết. Mọi hình có trạng thái mặc định là trạng thái cuối: lỗi hiệu ứng chỉ mất chuyển động, không mất hình hay thông tin.

## 2. API

| Method | Đường dẫn                             | Quyền                                  | Mô tả                                                                          | US    |
| ------ | ------------------------------------- | -------------------------------------- | ------------------------------------------------------------------------------ | ----- |
| GET    | `/api/seasonal-themes`                | công khai                              | **Sửa:** thêm phần tử `tet` (không có `start` / `end`, có `calendar: "LUNAR"`) | US-02 |
| GET    | `/api/admin/seasonal-themes`          | ADMIN                                  | **Sửa:** thêm `tet`; `defaults` của Tết chỉ có `mode`, `scope`                 | US-01 |
| PUT    | `/api/admin/seasonal-themes/:themeId` | ADMIN (+ demoGuard, rate limit như cũ) | **Sửa:** `themeId = tet` dùng schema âm lịch                                   | US-01 |

Không có endpoint mới. Noel giữ đúng dạng request / response cũ. Postman: thêm ví dụ `PUT …/tet`.

### Dữ liệu trả về (GET công khai, `data.themes[]`, sắp theo `priority`)

```json
[
  { "id": "tet", "mode": "AUTO", "scope": "TOGGLE", "priority": 0, "calendar": "LUNAR" },
  {
    "id": "noel",
    "mode": "AUTO",
    "scope": "TOGGLE",
    "start": { "month": 12, "day": 1 },
    "end": { "month": 1, "day": 6 },
    "priority": 1
  }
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

| HTTP | `error.code`                       | Khi nào                                                                 | Thông báo hiển thị                          |
| ---- | ---------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------- |
| 400  | `BAD_REQUEST`                      | `mode` / `scope` sai; Tết có `start` / `end`; Noel sai ngày / > 62 ngày | Theo từng trường (dưới ô)                   |
| 401  | `UNAUTHORIZED` / `SESSION_EXPIRED` | chưa đăng nhập / hết phiên                                              | chuyển `/login` như cũ                      |
| 403  | `FORBIDDEN`                        | CUSTOMER / STAFF                                                        | "Bạn không có quyền thực hiện thao tác này" |
| 403  | `DEMO_ACCOUNT_READONLY`            | Quản lý demo                                                            | như seasonal-themes                         |
| 404  | `SEASONAL_THEME_NOT_FOUND`         | mã không có trong danh mục                                              | như cũ                                      |
| 409  | `SEASONAL_THEME_CHANGED`           | `version` lệch (hai Quản lý cùng sửa)                                   | như cũ                                      |
| 429  | `TOO_MANY_REQUESTS`                | > 30 lần / 15 phút / tài khoản                                          | như cũ                                      |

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

### 4.1 Màn hình và nguồn hình

| Màn hình                      | Đường dẫn                                 | Server / Client           | API                  | Thay đổi                                                                                                           | PR  | Nguồn hình                                    |
| ----------------------------- | ----------------------------------------- | ------------------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------ | --- | --------------------------------------------- |
| Cài đặt (mục Chủ đề theo mùa) | `/admin/settings`                         | Client như cũ             | GET/PUT admin ở trên | Thẻ Tết: dòng âm lịch chỉ đọc, trạng thái, câu mô tả mức riêng, cảnh báo trùng Noel, xem trước                     | PR1 | Không (dùng lại thẻ Noel)                     |
| Nút gạt Sáng / Tối            | mọi trang                                 | Client                    | –                    | Cành mai (Sáng) / đèn lồng (Tối) tĩnh                                                                              | PR1 | Không (SVG nhỏ, vẽ trong code)                |
| Trang chủ                     | `/`                                       | Server (giữ) + chunk lười | không mới            | Cảnh Hero Sáng / Tối thay nền sân, chữ và ô tìm căn giữa, màu chữ theo chế độ, pill; cành hoa trên thẻ; lề hai bên | PR2 | preview-v3 mục 1                              |
| Kết quả tìm                   | `/venues`                                 | như cũ                    | không                | Cành hoa trên thẻ; rỗng: Dê 64px + dòng gợi ý; lề hai bên                                                          | PR2 | mục 6, 10                                     |
| Chi tiết cụm sân              | `/venues/[slug]`                          | Server ISR (giữ)          | không                | Ảnh bìa: cặp cuộn câu đối theo slug + cành hoa; lề hai bên                                                         | PR2 | mục 4, 6                                      |
| Đặt sân – thành công          | `/booking/new`                            | Client                    | không                | Pháo hoa, bao lì xì, nút "Mở lì xì", thông tin đơn nằm trên thiệp + câu chúc                                       | PR2 | mục 9                                         |
| Đơn của tôi + Mã check-in     | `/account/bookings`                       | như cũ                    | không                | Góc mây cuộn + triện đầu dê trên thẻ; góc + triện "Xuân" ngoài hộp QR; rỗng: Dê 64px                               | PR2 | mục 7, 10                                     |
| 404, đang tải                 | `not-found.tsx`, `account/**/loading.tsx` | Server                    | –                    | Dê ngơ ngác; đang tải: triện "Xuân"                                                                                | PR2 | mục 8, 10                                     |
| Rái Cá (nút trợ lý)           | widget                                    | Client                    | –                    | Áo dài vàng kim, 3 tư thế, không bóng                                                                              | PR2 | `mascots/rai-ca-*`                            |
| Lề hai bên                    | `/`, `/venues`, `/venues/[slug]`          | Client nhỏ                | không                | Dây ô thoi xen đèn lồng; chỉ khi rộng ≥ 1440 và cao ≥ 700                                                          | PR2 | mục 3                                         |
| Quét mã                       | `/staff/scan`                             | Client                    | không                | Dải "Xuân Đinh Mùi", góc ngoài camera, dê chờ, thẻ thành công                                                      | PR3 | Không (hình nhỏ tái dùng phong cách đã duyệt) |
| Đầu trang hồ sơ               | `/account/<tab>`                          | như cũ                    | không                | Ảnh bìa / dải chúc, viền avatar, tab đang chọn                                                                     | PR3 | Không                                         |

**Điểm web khác trang xem trước (cố ý):**

- **Chữ Hero giữ nguyên** (`h1` "Tối nay chơi ở đâu?", mô tả, SearchForm, pill). "Đặt sân đón Tết" trong bản xem trước chỉ là chữ mẫu.
- **Bố cục chữ Hero** khi Tết từ mức `SITE`: căn giữa, chỗ đặt như bản xem trước, vì góc trên trái (chỗ `h1` hiện tại) là gốc cây mai. Chi tiết ở mục 4.5.
- **Nút, link vẫn xanh thương hiệu** (bản xem trước vẽ nút đỏ). Chỉ nút "Mở lì xì" dùng vàng kim, chữ mực đen (11,32:1).
- **Thẻ đơn** chỉ lấy góc mây và triện. Không dùng cả khung `the-ve.svg` (cỡ cố định 360 × 150) vì thẻ đơn co giãn theo nội dung.
- **Chưa dùng:** `de-gio-cau-doi`, `de-trao-li-xi`, `the-ve`, `goc-hoi-van` (để PR3 chọn), `qr-gia`, hai ảnh sân giả lập, các hình đơn lẻ đã ghép sẵn trong Hero (bánh chưng, quất, mâm, nồi, cây lì xì).

4 trạng thái của mọi màn hình **không đổi**; chỉ đổi hình minh hoạ trong khung rỗng / 404 có sẵn. SEO: không đổi metadata, vẫn một `h1`, không thêm chữ vào HTML; mọi trang trí (kể cả câu đối) `aria-hidden` và không có `aria-label` (câu đối là hình trang trí, BR-01).

### 4.2 Cấu trúc code web

| File                                                                                                                                                     | Việc                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | PR              |
| -------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| `lib/tet-calendar.ts` (mới, không import)                                                                                                                | `TET_CALENDAR`, `TET_ART_YEARS = { 2027: "dinh-mui" }`; `tetWindowOf(entry)`, `currentOrNextTet(now)` (dòng đầu tiên có mùng 7 ≥ hôm nay giờ VN), `inTetWindow(now)`, `tetZodiacKey(now)`, `tetTableRunway(now)`                                                                                                                                                                                                                                                                                                                                                                                                                                                      | 1               |
| `lib/seasonal-theme.ts`                                                                                                                                  | `SeasonId = "noel" \| "tet"`; `SeasonConfig` union `{ calendar?: undefined, start, end }` / `{ calendar: "LUNAR" }`; `SEASON_CATALOG_WEB` thêm Tết (union theo `calendar`) + `fall: { kind }` (PR1; `max` / `excludeAccount` thêm ở PR2 cùng `season-fall.tsx`). Câu mô tả mức (BR-08) nằm ở `features/seasonal-themes/schema.ts` (`TET_SCOPE_DESCRIPTIONS`, `scopeDescription()`) để bundle chung không mang chuỗi chỉ dùng ở màn cài đặt; tên can chi ở `lib/tet-names.ts` vì cùng lý do; `resolveSeason`, `themeStatus`, `overlapDays` biết loại âm lịch; `parseSeasonConfig` nhận Tết không có ngày; `sanitizeSeasons` **điền mặc định cho mã danh mục bị thiếu** | 1               |
| `lib/season-init.ts`                                                                                                                                     | Nhúng bảng rút gọn `[[20270130,20270212],…]` + `ART` qua `safeJson` (sinh từ `TET_CALENDAR`, không chép tay); `ok()` nhận Tết không có ngày; `load()` điền mặc định; gắn `data-season-zodiac`                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | 1               |
| `components/theme/season-runtime.ts`                                                                                                                     | `applySeason` gắn / gỡ `data-season-zodiac`; `ensureCss` **đổi `href` khi mã chủ đề khác** (sửa lỗi: đang mùa Noel mà xem trước Tết thì `noel.css` đã có nên `tet.css` không bao giờ được tải)                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | 1               |
| `app/globals.css` khối `season:tet`                                                                                                                      | Biến màu (mục 4.4), luật `[data-season-part="tet"]` và `[data-season-part="tet-dinh-mui"]`, kích thước phần tử phụ thuộc bố cục (nếu có), giảm chuyển động. ≤ 2 KB chưa nén, **không** ghi đè `--primary`, `--background`, `--card`, `--turf` và biến trạng thái (Q14)                                                                                                                                                                                                                                                                                                                                                                                                | 1               |
| `components/theme/theme-toggle.tsx/.css`                                                                                                                 | Nhóm `<g class="tt-tet">` (mai / đèn lồng), ẩn bằng `html:not([data-season="tet"]) .tt-tet`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | 1               |
| `public/themes/tet.css` + `public/themes/tet/*.v1.svg`                                                                                                   | Toàn bộ trang trí nặng; tiền tố `html[data-season="tet"]:is([data-season-scope="site"],[data-season-scope="site_fx"])`, phần chỉ hiệu ứng thì `…[data-season-scope="site_fx"]`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | 1 (nav) → 2 → 3 |
| `features/seasonal-themes/components/seasonal-theme-card.tsx`                                                                                            | Nhánh `calendar === "LUNAR"`: ẩn 2 ô ngày, hiện dòng chỉ đọc, gửi body không có ngày                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | 1               |
| `scripts/tet-assets.mjs` (mới)                                                                                                                           | Đọc `preview-v3/`, ghi `public/themes/tet/*.vN.svg` theo bảng ở mục 4.5. Không ghi đè file `.vN` đã có (theo cách của `noel-assets.mjs`, có `--bump`). Không chạy `build-all.sh` / `build.js` của preview                                                                                                                                                                                                                                                                                                                                                                                                                                                             | 2               |
| `lib/tet-couplets.ts` (mới, hàm thuần, không import)                                                                                                     | `TET_COUPLETS` (12 `{ id, text }`), `coupletPairForSlug(slug)`, `TET_MARGIN_PAIR`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | 2               |
| `components/theme/season-inline.tsx` (mới, Client, ≤ 0,6 KB)                                                                                             | Render `div` rỗng `aria-hidden` cho `hero` / `couplet` / `margin`. Khi Tết ≥ `SITE`: sau `load` + lúc rảnh thì `import()` phần dưới và gọi `mount(el, options)`; gỡ khi rời trang / hết mùa                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | 2               |
| `components/theme/tet/inline-svg.ts`, `svg-forbidden.json`, `mount.ts` (chunk lười)                                                                      | Nạp + kiểm + chèn SVG (danh sách phần tử cấm nằm trong `svg-forbidden.json`, dùng chung với `scripts/tet-assets.mjs`); `mount.ts` có `mountHero` (kế hoạch `heroPlan`, dựng `buildHeroScene`, khung dựng sẵn cho chế độ còn lại), `mountCouplet`, `mountMargin` (thay cho `hero.ts` / `couplets.ts` dự kiến)                                                                                                                                                                                                                                                                                                                                                          | 2               |
| `components/theme/tet/fireworks.ts` (chunk lười, canvas tự viết)                                                                                         | Pháo hoa BR-17, dùng ở Hero Tối và màn thành công                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | 2               |
| `components/theme/tet/gsap-gate.ts`, `fx.ts`, `fireworks.ts`; `lib/tet-fx-path.ts`                                                                       | Cổng tải (`gsap-gate.ts`, không import gsap); `fx.ts` là chunk GSAP duy nhất: viết câu đối, chuyển cảnh, parallax (ScrollTrigger nạp động trong chính `fx.ts`), lì xì (thay cho `gsap-core.ts` / `gsap-scroll.ts`). **Chỉ** `fx.ts` được import `gsap` (ESLint chỉ cho riêng file này). Pháo hoa canvas tự viết ở `fireworks.ts`. `tet-fx-path.ts` giữ danh sách đường dẫn có hình động, dùng chung với `SeasonEffects` (gỡ `data-tet-fx` khi rời)                                                                                                                                                                                                                    |
| `features/booking/components/tet-li-xi.tsx` + `.css`                                                                                                     | Bọc `<dl>` thông tin đơn thành thiệp trong bao lì xì                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | 2               |
| `app/home-tet.css` (import ở `app/page.tsx`), `components/theme/season-inline.css`                                                                       | Luật **bố cục** Hero và lề. Nằm trong CSS của trang nên có ngay lần vẽ đầu, không phụ thuộc `tet.css` tới trễ và không tốn ngân sách 2 KB của `globals.css`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | 2               |
| `components/theme/season-effects.tsx` + `season-snow.tsx` (giữ tên; không tách `season-fall.tsx`, prop `kind="snow" \| "petal"` và `home` chọn số lượng) | Rơi theo danh mục: Noel tuyết 50 / 25 như cũ; Tết cánh đào ở Tối, tối đa 30 / 15, **không** ở `/account/*`. Gắn `data-season-late` sau `load` + lúc rảnh                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | 2               |
| `features/booking/components/use-season-celebration.tsx`                                                                                                 | Tết: không nạp confetti, trả `play` cho `TetLiXi`. Giữ quy tắc khoá một lần. Noel không đổi                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | 2               |
| `components/layout/page-header.tsx`                                                                                                                      | Prop `frame?: string` → `data-season-frame` (giữ `season` của Noel)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | 3               |

**Lệ thuộc giữa các PR:** PR2, PR3 chỉ thêm luật vào `tet.css`, thêm hình và thêm thuộc tính móc. PR1 đã đủ cho Tết hiện (nút gạt + màu) dù PR2/PR3 trễ (Q17).

### 4.3 Móc trang trí (trả lời TQ-D)

Nguyên tắc: **dùng lại `data-season-slot` khi vị trí giống hệt Noel; thêm `data-season-part="tet"` song song với `part="noel"`; thêm `data-season-frame` trung tính cho khung dùng chung của `/staff/scan` và hồ sơ.**

| Vị trí (BR-06)                         | Móc                                                                                                                                                                                                                            | Ghi chú                                                                                                                                                                                                                                                                                          |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Gạch chân / viền nhấn thanh điều hướng | slot `nav` (dùng lại)                                                                                                                                                                                                          | Chỉ màu `--season-accent`; không dây đèn                                                                                                                                                                                                                                                         |
| Hero                                   | slot `hero` (dùng lại) + `<SeasonInline kind="hero">` đặt đầu Hero (`absolute inset-0 -z-10`)                                                                                                                                  | Không dùng `data-season-part="tet"` cho khối này: PR1 đặt `display: inline`. Nền mỗi chế độ là gradient trong `home-tet.css`, có từ lần vẽ đầu. `PitchLines` và nền `bg-turf` ẩn khi Tết ≥ `SITE`                                                                                                |
| Pill Hero                              | `<span data-season-part="tet">Mừng Xuân<span data-season-part="tet-dinh-mui"> Đinh Mùi</span></span>`                                                                                                                          | `aria-hidden`; nền `#F5C518`, chữ `#1A1210` (11,32:1). Đặt tuyệt đối ngay trên `h1`, không đẩy chữ                                                                                                                                                                                               |
| Thẻ cụm sân                            | slot `venue-cover` (dùng lại, `overflow` sẵn)                                                                                                                                                                                  | `::after` góc trên phải, **trong** khung: `canh-mai-goc` ở Sáng, `canh-dao-goc` ở Tối                                                                                                                                                                                                            |
| Ảnh bìa chi tiết                       | slot `venue-hero-cover` + `<SeasonInline kind="couplet" pair={…}>` trong khung ảnh, **sau** nút ảnh                                                                                                                            | `VenuePhotos` nhận thêm `slug`, server tính cặp. Cuộn trái `left: 18px`, phải `right: 18px`, `top: 8px`, cao `min(86%, 350px)`. Dưới 768px chỉ nạp cuộn trái. Cành hoa là `::after` góc trên phải, dưới cuộn. Dùng cho cả ảnh thật và minh hoạ SVG                                               |
| Lề hai bên                             | `<SeasonInline kind="margin">` ở 3 trang                                                                                                                                                                                       | `position: fixed`, dưới header; `z-index` thấp hơn header, Hero, widget, hộp thoại. Bề rộng ở mục 4.5. Chỉ nạp hình khi `matchMedia("(min-width: 1440px) and (min-height: 700px)")` đúng                                                                                                         |
| Thành công đặt sân                     | slot `success-card` (dùng lại) + `TetLiXi` bọc `<dl>` ở `booking-success.tsx` và `recurring-success.tsx`                                                                                                                       | Một DOM duy nhất cho thông tin đơn (mục 4.6). Hộp quà Noel là `part="noel"` nên tự ẩn                                                                                                                                                                                                            |
| Thẻ đơn                                | slot `ticket-body`, `ticket-stamp` (dùng lại)                                                                                                                                                                                  | `goc-may-cuon` + `trien-de` nằm trong thẻ                                                                                                                                                                                                                                                        |
| Hộp thoại Mã check-in                  | slot `qr-frame` (dùng lại) + deco mới `tet-seal`                                                                                                                                                                               | 4 góc `goc-may-cuon` (lật bằng CSS) + triện "Xuân", tất cả **ngoài** hộp trắng. Kích thước khai báo cố định trong CSS của hộp thoại                                                                                                                                                              |
| Rỗng `/venues`, `/account/bookings`    | slot `venues-empty` / `empty-gift` (FE kiểm từng chỗ dùng) + `<p data-season-part="tet">Chọn môn và giờ để tìm sân còn trống.</p>`                                                                                             | `de-nho-64` trong khung hình có sẵn. Dòng chữ là chữ thật, đọc được. Slot nào cũng dùng ở trang ngoài BR-06 thì thêm slot `empty-tet` riêng                                                                                                                                                      |
| 404                                    | slot mới `not-found` trong `StatusPage` (chỉ khi là trang 404), dùng ở `app/not-found.tsx`, `app/venues/[slug]/not-found.tsx`                                                                                                  | `de-ngo-ngac` thay hình sân + quả bóng; giữ chiều cao khung hình cố định                                                                                                                                                                                                                         |
| Đang tải                               | deco mới `tet-loading` ở `app/account/loading.tsx`, `app/account/bookings/loading.tsx`                                                                                                                                         | Hai lớp nền `trien-vong` (`::before`, xoay 14 s) và `trien-chu` (`::after`, sáng mờ 1,8 s). Chỉ CSS, không JS. Năm không có con giáp: bỏ lớp vòng chữ                                                                                                                                            |
| Rái Cá                                 | Phần tử rỗng `<span aria-hidden data-season-deco="otter-tet">` cạnh SVG trong `OtterBadge` và `OtterFlat` (`data-state` có sẵn)                                                                                                | Từ `SITE`: `tet.css` ẩn SVG cũ bằng `visibility: hidden`, hiện hình Tết làm nền. Nút nổi: `rai-ca-li-xi`, cắt nửa người trên cho vừa vòng tròn 56px. Khung chat: `idle` / `talking` / `point` → câu đối; `happy` / `wave` → lì xì; `thinking` / `sorry` → cành đào. Không thêm import vào tầng 0 |
| Cánh hoa rơi toàn trang                | `data-season-snow` (giữ tên để dùng luật giảm chuyển động chung) + `data-fall="petal"`                                                                                                                                         | Chỉ Tối                                                                                                                                                                                                                                                                                          |
| `/staff/scan`                          | `data-season-frame="scan-head"` (qua `PageHeader frame`), `scan-camera` (bọc khung camera), `scan-idle` (phần tử rỗng cạnh khối nhập mã), `scan-success` (trong `CheckInSuccess`); gốc trang có `data-scan-phase={phase.kind}` | Dê chờ chỉ khi `[data-scan-phase="scan"]`                                                                                                                                                                                                                                                        |
| Hồ sơ                                  | `data-season-frame="profile-cover"` + `data-profile-kind="customer\|staff"`, `profile-avatar`, `profile-tabs`                                                                                                                  | Tab đang chọn: chọn `[aria-current="page"]` bên trong; FE kiểm pseudo-element chưa bị chỉ báo hiện có chiếm                                                                                                                                                                                      |


**Lệch thiết kế khi làm PR3 (2026-12-22):** dê chờ ở góc trên phải trang (không cạnh ô nhập mã, vì không còn chỗ trống không đè nút); nhãn đỏ chữ vàng nhỏ (22 px) thay cho dải hoa văn cả hàng, dưới 400 px nằm dòng riêng dưới mô tả (hàng tiêu đề cao thêm 30 px, luật bố cục ở `scan-head-tet.css`, lệch TC-1602 "không tăng chiều cao" ở khổ hẹp); cuộn câu đối ảnh bìa ẩn dưới 480 px; khối tên hồ sơ lùi thêm 10 / 14 px (`profile-header-tet.css`) để cách viền mai ≥ 8 px; 4 góc camera cao 20 px nằm trong khoảng giữa các khối (bao cả nút "Tắt camera"), góc trên bám cạnh trên video; vòng mai quanh dấu tích thay cho cánh mai cạnh dấu tích; nhãn "Chúc mừng năm mới" chỉ khi khách không có ảnh bìa.

**Câu đối theo cụm sân (`lib/tet-couplets.ts`, BR-16):**

| #   | `id`                   | Câu                  | gzip (cuộn) | #   | `id`                 | Câu                | gzip (cuộn) |
| --- | ---------------------- | -------------------- | ----------- | --- | -------------------- | ------------------ | ----------- |
| 0   | `van-su-nhu-y`         | Vạn sự như ý         | 6,6 KB      | 6   | `phuc-loc-day-nha`   | Phúc lộc đầy nhà   | 8,8 KB      |
| 1   | `an-khang-thinh-vuong` | An khang thịnh vượng | 10,6 KB     | 7   | `xuan-an-khang`      | Xuân an khang      | 7,6 KB      |
| 2   | `phu-quy-vinh-hoa`     | Phú quý vinh hoa     | 8,2 KB      | 8   | `cung-chuc-tan-xuan` | Cung chúc tân xuân | 8,7 KB      |
| 3   | `hoa-khi-cat-tuong`    | Hòa khí cát tường    | 8,8 KB      | 9   | `dac-loc-dac-tai`    | Đắc lộc đắc tài    | 5,9 KB      |
| 4   | `tan-tai-tan-loc`      | Tấn tài tấn lộc      | 5,1 KB      | 10  | `tai-loc-doi-dao`    | Tài lộc dồi dào    | 6,6 KB      |
| 5   | `chuc-mung-nam-moi`    | Chúc mừng năm mới    | 9,3 KB      | 11  | `nam-moi-binh-an`    | Năm mới bình an    | 8,8 KB      |

- `coupletPairForSlug(slug)`: `i = FNV-1a 32-bit(slug) >>> 0 % 12` (offset `0x811c9dc5`, prime `0x01000193`, `Math.imul`), trái = câu `i`, phải = câu `(i + 8) % 12`. Hai câu luôn khác nhau; `i = 4` cho đúng cặp trong bản xem trước. Không phụ thuộc ngày hay máy. **Không đổi thứ tự mảng** sau khi phát hành.
- Ảnh bìa dùng **cuộn giấy**: mỗi câu một file `cuon-<id>.v1.svg`, chỉ nạp 2 câu đang dùng (dưới 768px: 1 câu). Cặp nặng nhất là "Chúc mừng năm mới" + "An khang thịnh vượng" ≈ 19,9 KB.
- Lề dùng **dây ô thoi** ghép sẵn với đèn lồng: `le-trai` ("Phúc lộc đầy nhà"), `le-phai` ("An khang thịnh vượng").
- Chữ là hình `aria-hidden`; `text` trong mảng chỉ dùng cho script dựng hình và test, không ra HTML.

**Ẩn móc Noel khi đang Tết (AC-03.7) mà không phá test Noel:**

1. Không sửa `noel.css`. Mọi luật trong đó đã có tiền tố `html[data-season="noel"]` (test TC-434), và `[data-season-part="noel"]` chỉ hiện dưới `data-season="noel"` → khi Tết thì tự tắt.
2. `tet-assets.test.ts` (mới, theo mẫu `noel-assets.test.ts`): mọi selector có tiền tố Tết; không khai báo biến màu; không `padding` / `margin` / `gap` trên phần tử thật; `url()` trỏ tới file có thật; **danh sách cho phép** slot / deco / frame / `data-season-inline` (bảng trên). Slot chỉ Noel mới có (`logo`, `search`, `filters`, `price-table`, `booking-steps`, `cost`, `contact`, `sidebar`, `page-head`, `footer`, `gift-grid`, `venue-card`, `venue-grid`, `venue-hero-hat`, `empty-otter-gift`) xuất hiện trong `tet.css` → đỏ.
3. Các test Noel hiện có (`globals.season.test.ts` theo từng khối, `page.test.tsx`, `season-slots.test.tsx`, `otter-flat.test.tsx`, `noel-assets.test.ts`, E2E `seasonal-themes`, `noel-nang-cao*`) không phải sửa, vì phần Tết dùng `part="tet"` riêng và khối `globals.css` riêng. Ngoại lệ: test API so cả mảng danh sách chủ đề (TQ-1).
4. E2E Tết: trong mùa Tết `SITE`, mọi slot chỉ Noel có `getComputedStyle(el, "::before"/"::after").content === "none"` (hoặc không có `background-image`), và không có request tới `/themes/noel*`.

**Khung dùng chung (AC-07.5, Q15):** các móc `data-season-frame` mang tên trung tính và có sẵn trong HTML quanh năm (vài chục byte). Chủ đề nào muốn trang trí thì chỉ cần viết luật trong `<id>.css` của mình. Noel giữ nguyên như hiện tại (holly trên `page-head` ≥ lg), PR3 không vẽ thêm phần Noel.

### 4.4 Màu và tương phản (trả lời TQ-C, phần màu)

Số dưới đây **tính thật** bằng công thức WCAG 2.x, chưa đo qua canvas. Nền hiện có: Sáng `--background` `#ffffff`; Tối `--background` `#0a130e`, `--card` `#101c15`.

| Cặp (chữ hoặc nét / nền)                                             | Tỷ lệ                | Kết luận                                                                                                                    |
| -------------------------------------------------------------------- | -------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Vàng mai `#F2B705` / trắng                                           | **1,82**             | Không dùng làm chữ hay nét mảnh trên nền sáng (dưới cả 3:1)                                                                 |
| Hồng đào `#E8899A` / trắng                                           | **2,48**             | Không dùng làm chữ / nét trên nền sáng                                                                                      |
| Mực tàu `#1F1A17` / Vàng mai                                         | **9,48**             | Đạt: chữ trên nền Vàng mai                                                                                                  |
| Mực tàu / Giấy điệp `#F6EEDC`                                        | **14,92**            | Đạt: chữ câu đối                                                                                                            |
| Son triện `#B8322A` / Giấy điệp                                      | **5,15**             | Đạt 4,5 (chữ triện); Giấy điệp / Son = 5,15 khi triện nền đỏ chữ giấy                                                       |
| Son triện / nền Tối `#0a130e`                                        | **3,17**             | Chỉ đạt mức hình (≥ 3): triện ở Tối phải có nền Giấy điệp bao ngoài                                                         |
| Vàng mai / Son triện (bao lì xì)                                     | **3,27**             | Chỉ là hình (≥ 3), không dùng cho chữ                                                                                       |
| Lá non `#0F6B3A` / trắng · / Giấy điệp                               | **6,59** · **5,71**  | Đạt (nút, liên kết)                                                                                                         |
| Vàng mai / nền Tối · / card Tối                                      | **10,38** · **9,63** | Đạt: điểm nhấn ở Tối dùng Vàng mai gốc                                                                                      |
| Hồng đào / nền Tối · / card Tối                                      | **7,62** · **7,07**  | Đạt                                                                                                                         |
| Vàng mai / `--turf` Sáng `#0F6B3A` · Tối `#0F5A32`                   | **3,63** · **4,57**  | Chỉ là hình trên Hero, không dùng cho chữ                                                                                   |
| `--chalk` `#F3F1E7` / `--turf` (h1 Hero)                             | **5,82**             | Không đổi; trời Tết sau vùng chữ phải giữ ≥ 4,5 (test như Noel)                                                             |
| **Vàng mai đậm** `#8A6500` / trắng · / `#eef4f0`                     | **5,33** · **4,78**  | Đề xuất làm `--season-accent` Sáng (gạch chân, icon) – TQ-5                                                                 |
| **Hồng đào đậm** `#B03A55` / trắng · / Giấy điệp                     | **5,86** · **5,08**  | Đề xuất làm `--season-accent-2` Sáng – TQ-5                                                                                 |
| Dải "Xuân Đinh Mùi" Sáng `#FDF6E1`: `h1` `#10231a` · mô tả `#56655c` | **15,22** · **5,70** | Đạt                                                                                                                         |
| Dải Tối `#2A2A0D`: `h1` `#e8efe9` · mô tả `#a3b5aa`                  | **12,51** · **6,79** | Đạt                                                                                                                         |
| Mô tả `#56655c` / Vàng mai đặc                                       | **3,39**             | **Không đạt** → hoa văn / chữ SVG trên dải đặt **ngoài** hộp chữ `h1` + mô tả (đầu phải dải); E2E đọc pixel canvas sau `h1` |

Biến trong khối `season:tet`: Sáng `--season-accent: #8a6500; --season-accent-soft: #fdf6e1; --season-accent-soft-fg: #1f1a17; --season-gold: #8a6500`; Tối `--season-accent: #f2b705; --season-accent-soft: #2a2a0d; --season-accent-soft-fg: #f2b705`. Màu hình (Mực tàu, Giấy điệp, Son) chỉ nằm trong SVG. `--primary` giữ nguyên (Sáng `#0F6B3A`, Tối `#3FBF7A`; TQ-6). Test tự động đọc `globals.css` bằng `lib/contrast.ts` như Noel.

**Màu chữ và hình PR2 (bản v3).** Biến CSS của PR1 ở trên giữ nguyên. Màu Tết dưới đây chỉ nằm trong SVG, nền Hero, thiệp lì xì và nút "Mở lì xì".

| Cặp                                                                             | Tỷ lệ                                                         | Dùng ở                                            |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------- |
| `h1` `#8E0E1C` và mô tả `#1A1210` / nền Hero Sáng B (hồng đào nhạt → kem)       | thấp nhất **8,59** (đo điểm ảnh trên bản xem trước, khổ 1440) | Hero Sáng (ngoại lệ BR-02)                        |
| `h1`, mô tả `#F3F1E7` / trời đêm                                                | khoảng **16** (tính với `#14101F`)                            | Hero Tối                                          |
| `#1A1210` / Vàng kim `#F5C518`                                                  | **11,32**                                                     | Pill, nút "Mở lì xì"                              |
| `#1A1210` / Trắng ngà `#FFF8EC` · `#6B5A52` / Trắng ngà · `#8E0E1C` / Trắng ngà | **17,48** · **6,20** · **8,92**                               | Thiệp: giá trị · nhãn · câu chúc                  |
| Vàng kim / Đỏ son `#C8102E`                                                     | **3,61**                                                      | Chữ câu đối: hình trang trí, chỉ cần mức hình ≥ 3 |
| Đỏ son / nền Tối · Đỏ thẫm / nền Tối                                            | **3,21** · **2,00**                                           | Hình ở Tối luôn có viền vàng                      |

Bản xem trước chỉ đo khổ 1440. Web phải đo lại bằng E2E ở 375, 768, 1280, 1440 vì chữ xuống dòng khác và cảnh bị cắt khác. Thiệp giữ nền trắng ngà ở cả hai giao diện, nên mọi chữ trong thiệp dùng màu cố định ở bảng trên, không dùng `--foreground`.

### 4.5 Ngân sách và tải lười (trả lời TQ-C, phần hiệu năng)

**Mốc Noel (đo 2026-12-18, gzip -9 các file đang có):** mỗi SVG 0,3–1,3 KB (lớn nhất `tree-gifts` 1,29 KB); Hero Sáng (`hero-tree-day` + `hero-sun`) ≈ 1,5 KB; Hero Tối (cây + đèn + trăng) ≈ 1,9 KB; `noel.css` 5,4 KB. `docs/lighthouse.md` **chưa có** số Lighthouse production của Noel `SITE` / `SITE_FX` (TC-1495 "đo sau merge") → chưa có mốc để so (TQ-7).

**Chuyển mảnh preview → web.** `node scripts/tet-assets.mjs` đọc `docs/features/tet-theme/preview-v3/`, ghi `web/public/themes/tet/`. Số gzip -9 đo trên file preview, chưa qua SVGO.

| Nguồn trong `preview-v3/`                                                                       | File đích `themes/tet/`                          | gzip                           | Cách nạp                                                          |
| ----------------------------------------------------------------------------------------------- | ------------------------------------------------ | ------------------------------ | ----------------------------------------------------------------- |
| `scene/hero-sang-1440.svg` (chỉ giữ `nen-b`) · `mascots/de-om-mai.svg` | `hero-sang-rong-dong` + `hero-sang-rong-nen-{day,nua,ben}` · `de-om-mai` | 2,1 + 21,0 + 11,1 = **34,2 KB** | Lớp động inline + nền tĩnh vẽ vào `<canvas>`, Hero ≥ 768 Sáng |
| `scene/hero-toi-1440.svg` · `mascots/de-canh-bep.svg` · `mascots/lan-mua.svg` | `hero-toi-rong-dong` + `hero-toi-rong-nen-{day,nua,ben}` · `de-canh-bep` · `lan-mua` | 3,5 + 18,1 + 9,2 + 7,2 = **38,0 KB** | Lớp động inline + nền tĩnh vẽ vào `<canvas>`, Hero ≥ 768 Tối |
| `scene/hero-sang-375.svg` / `hero-toi-375.svg` · `mascots/de-chap-tay.svg` | `hero-{sang,toi}-hep-dong` + `hero-{sang,toi}-hep-nen-day` · `de-chap-tay` | 1,3 + 6,9 / 2,3 + 6,4 + 5,5 ≈ **13,7 / 14,2 KB** | Lớp động inline + nền tĩnh vẽ vào `<canvas>`, Hero < 768 |
| `scene/cau-doi.js` (`cuon`, `w: 58, cell: 60, extra: 1.2`) + `chu-data.js` (font `charm`)       | `cuon-<id>` × 12                                 | 5,1–10,6 KB mỗi câu            | Inline, chỉ câu đang dùng                                         |
| `scene/le-trai.svg`, `le-phai.svg` + mask nét ghép từ `chu-data.js` (preview chưa có mask ở lề) | `le-trai`, `le-phai`                             | 9,2 + 10,9 ≈ **20,2 KB**       | Inline, đủ ngưỡng lề                                              |
| `scene/canh-mai-goc.svg`, `canh-dao-goc.svg`                                                    | cùng tên                                         | 2,0 KB mỗi file                | `background-image`, `data-season-late`                            |
| `scene/trien-xuan.svg` tách 2 lớp theo class `vong` / `tam`                                     | `trien-vong`, `trien-chu`                        | tổng ≈ 4,7 KB                  | `background-image`                                                |
| `scene/trien-de.svg`, `goc-may-cuon.svg`                                                        | cùng tên                                         | 0,9 + 0,4 KB                   | `background-image`                                                |
| `scene/bao-li-xi-than.svg`, `bao-li-xi-nap.svg`                                                 | cùng tên                                         | 2,4 + 0,3 KB                   | `background-image`                                                |
| `scene/phao-hoa-vang.svg`, `-hong.svg`, `-do.svg`                                               | cùng tên                                         | 0,7 KB mỗi file                | `background-image`: pháo hoa **tĩnh** ở `SITE` / giảm chuyển động |
| `mascots/de-ngo-ngac.svg` · `de-nho-64.svg`                                                     | cùng tên                                         | 6,8 · 1,2 KB                   | `background-image`                                                |
| `mascots/rai-ca-li-xi.svg` · `rai-ca-cau-doi.svg` · `rai-ca-canh-dao.svg`                       | cùng tên                                         | 6,6 · 10,5 · 8,7 KB            | `background-image`; hai hình sau chỉ khi mở khung chat            |

Script còn phải: bỏ `nen-a` / `nen-c`, `<title>`, `aria-label`; thêm tiền tố tên file vào mọi `id` và `url(#…)` / `href="#…"` (id mask trong `cau-doi.js` là ngẫu nhiên nên đổi thành `m1…mN` để chạy lại ra đúng file cũ); giữ class `roi`, `lac`, `lua1..3`, `lua-nhom`, `quang`, `than`, `hoi`, `sao`, `seg`, biến `--i`, `--t`, `--d` và `pathLength`. Nếu chạy SVGO thì tắt `cleanupIds`. Báo lỗi khi gặp `script`, `style`, `foreignObject`, `filter`, `image`, `on*`, `href` ra ngoài.

**Ngân sách (BR-15):**

| Hạng mục                                               | Trần                     | Dự kiến                                                                                                         | Cách kiểm                                            |
| ------------------------------------------------------ | ------------------------ | --------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Hero mỗi chế độ, gồm nhân vật                          | 40 KB                    | 34,2 / 38,0 KB                                                                                                  | `tet-assets.test.ts`                                 |
| Tổng hình khi mở một trang, một chế độ                 | 80 KB                    | `/` ≥ 1440 Tối: 37,1 + lề 20,2 + cành 2,0 + Rái Cá 6,6 ≈ **66 KB**; trang chi tiết ≥ 1440 nặng nhất ≈ **49 KB** | E2E cộng `encodedBodySize`                           |
| SVG nhỏ khác                                           | 8 KB                     | ngoại lệ: câu đối, lề, hai hình Rái Cá trong khung chat ≤ 11 KB                                                 | test                                                 |
| `tet.css`                                              | 10 KB gzip               | ≤ 8 KB                                                                                                          | test                                                 |
| JS ban đầu thêm                                        | 5 KB (`/account/*` 3 KB) | ≤ 1,5 KB: `SeasonInline` + cổng                                                                                 | `npm run size` so `main`                             |
| Chunk lười tự viết: inline + Hero + câu đối · pháo hoa | 6 KB tổng                | ≈ 3 KB · ≈ 2 KB                                                                                                 | `chunk-sizes.mjs`                                    |
| GSAP lười                                              | 50 KB                    | core 28,4 KB; `/` ≥ 768px thêm ScrollTrigger 18,0 KB = 46,4 KB                                                  | `chunk-sizes.mjs`; JS ban đầu không chứa `GreenSock` |

Cảnh của chế độ còn lại **không tải trước**, vì cộng vào `/` sẽ vượt 80 KB. Nó được nạp khi con trỏ / focus vào nút gạt hoặc khi bấm. Tết không dùng `data-season-warm`.

**LCP và CLS:**

- **Vì sao chèn inline:** ảnh nền hoặc `<img>` lớn là ứng viên LCP và sẽ tới sau chữ. SVG inline chỉ có `path` thì không. Hero, nhân vật, câu đối, lề đều đi đường này; hình làm `background-image` đều nhỏ.
- **Trình tự:** nền gradient có ngay → `load` → `requestIdleCallback` (timeout 2 s, dự phòng `setTimeout` 200 ms) → `fetch` → kiểm → chèn → hiện dần 200 ms. Lỗi mạng: giữ nền gradient, không báo lỗi. Tắt JS: chỉ có nền.
- **Kiểm trước khi chèn:** tên file lấy từ danh sách cố định trong code, cùng nguồn; `DOMParser` (`image/svg+xml`); từ chối nếu có phần tử / thuộc tính cấm ở trên. Không dùng `innerHTML` với dữ liệu ngoài.

**Bố cục Hero (`home-tet.css`, khi `data-season="tet"` và mức ≥ `SITE`):**

- **≥ 1024px:** cao 520px như cũ. Khối chữ căn giữa, `h1` cách đỉnh 150px, ô tìm ngay dưới mô tả, `max-width: 600px`. Không để 896px như bình thường, vì sẽ che đầu con lân và nồi bánh. FE kiểm 4 cột của SearchForm vẫn đọc được ở bề rộng này; không đạt thì xếp 2 hàng.
- **768–1023px:** hai dải ngoài rìa, không còn cảnh đầy đủ. **Trái:** cành mai / đào (x 0–420 của cảnh), mờ dần bằng 5 nấc tới trong suốt nên không có đường cắt; bỏ đèn lồng trên cành. **Phải:** cây nêu đầy đủ (x 1100–1440, phía trái mép cắt chỉ có nền). **Bỏ** bánh chưng, bếp, mâm quả, quất, cây lì xì, trăng (bị form che dở hoặc bị cắt) và ẩn con lân; quầng sáng giữa của cảnh Sáng cũng bỏ để mép dải không lệch màu nền. Khối chữ và form dịch sang phải để không che Dê. 600–767px giống trên nhưng dải trái 320px, dải phải cắt từ x 1050 (Hero cao 580 nên cảnh phóng 1,115 lần) và bỏ chuỗi tua / đèn thoi treo ở cây nêu.
- **< 768px:** cảnh hẹp, `xMidYMax slice`, Dê chắp tay 62 × 104 ở góc dưới trái. Ẩn dải vạch sân, đệm trên 140px, đệm dưới khoảng 140px, cao tối thiểu 580px. Chiều cao có thể lệch vài chục px so với ngoài mùa, nhưng có từ lần vẽ đầu nên CLS = 0.
- **≥ 1441px:** hai nửa của **cùng một cảnh** bám hai mép màn hình (không phóng to, không lặp): nửa trái là x 0–1009 (toàn bộ cành mai / đào, Dê, bánh chưng, bếp), nửa phải là x 1009–1440 (mâm quả, quất / cây lì xì, trăng, cây nêu, lân). Điểm cắt x = 1009 nằm giữa mép cành (tới x 1005) và mâm quả (từ x 1013) nên không cắt vào hình nào. Phần giữa chỉ có nền gradient của Hero và dải sàn kẻ bằng CSS khớp từng điểm ảnh với sàn của SVG (vạch vàng 2px y 487–489, vạch đứt y 495). Quầng sáng giữa của cảnh Sáng (tâm x 720) bị ẩn vì sẽ lệch màu với phần nền giữa. Cảnh Tối: nửa trái lấy tới x 1045 và mờ 20px cuối (quầng sáng đèn lồng cuối cành), quầng trăng của nửa phải mờ vào từ mép trong 30px. Từ 1800 tới 2160px đèn lồng cuối cành (x 970–1002) trùng nhãn "Mừng Xuân" nên ẩn riêng chiếc đó. 1024–1440px giữ một cảnh cắt giữa như trước.
- **Nhân vật** chèn thành `<svg>` lồng trong cảnh, theo toạ độ cảnh 1440 × 520: Dê ôm mai `52, 242, 177 × 272`; Dê canh bếp `48, 242, 200 × 272`; lân `1000, 278, 176 × 236`. Ở 1024–1439px cảnh bị cắt hai bên, nên Dê dịch phải và cây nêu dịch trái đúng phần bị cắt. Không có con giáp → không chèn Dê; lân vẫn có.

**Lề hai bên:** khung gốc 240 × 720.

- Chỗ trống mỗi bên là `(100vw − 1280px) / 2`: 80px ở 1440. Khi chỗ trống < 240px thì đổi viewBox chỉ lấy dây ô thoi (bỏ đèn lồng), rộng `min(chỗ trống − 8px, 96px)`; đủ 240px (≥ 1760px) thì hiện cả khung.
- **Ở `/` lề không hiện** khi Hero chạy hết bề rộng (chủ dự án chấp nhận 2026-12-22): Hero (≥ 1441px phủ cả bề ngang) nằm trên lề nên chỉ lộ ra khi đã cuộn qua Hero. Ở `/venues` và `/venues/[slug]` lề hiện đủ từ 1440 × 700 (bản cắt hẹp, từ 1760px đủ khung 240px).
- Không chạm nút Rái Cá (dưới phải, 56px). Đáy lề phải cách đáy màn hình ≥ 96px; không đủ thì thu nhỏ theo chiều cao.

### 4.6 Chuyển động, GSAP, pháo hoa, lì xì (BR-07, BR-09, BR-17; ADR-0037)

| Hiệu ứng                                             | Công cụ                                                         | Dừng khi nào                                                           |
| ---------------------------------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Lửa 3 lớp, than, hơi nước, quầng lửa, sao (Hero Tối) | CSS trong `tet.css`                                             | Liên tục; nút gạt sang Sáng là công tắc dừng. Chu kỳ quầng lửa ≥ 2 s   |
| Cánh đào rơi (Tối)                                   | CSS: 22 cánh trong cảnh (hẹp: 9) + lớp toàn trang `season-fall` | Liên tục. Tổng ≤ 30 / 15, nên ở `/` lớp toàn trang chỉ thêm 8 / 6 cánh |
| Cánh mai rơi (Hero Sáng)                             | CSS, cùng nhóm `roi`                                            | Một đợt, cả đợt ≤ 5 s, rồi mờ hẳn. Chạy lại khi đổi sang Sáng          |
| Đèn lồng, dây câu đối, lề, lân                       | CSS `lac` 2,4 s, `nhun` 0,75 s                                  | 3 lần rồi đứng yên                                                     |
| Triện đang tải                                       | CSS                                                             | Hết khi tải xong                                                       |
| Câu đối viết từng nét                                | GSAP core                                                       | 5,1–6,9 s, một lần mỗi lần tải trang                                   |
| Chuyển cảnh Sáng ↔ Tối                               | GSAP core                                                       | ≤ 1 s                                                                  |
| Parallax cành hoa 18px                               | ScrollTrigger                                                   | Theo cuộn; chỉ `/` ≥ 768px                                             |
| Lì xì rơi, nắp mở, thiệp trượt                       | GSAP core                                                       | Một lần mỗi đơn                                                        |
| Pháo hoa                                             | Canvas                                                          | Hero ≈ 21 s; thành công một đợt 4 quả                                  |

Vòng lặp CSS tạm dừng khi Hero ra khỏi khung nhìn (`data-paused`). `SITE` hoặc giảm chuyển động: không GSAP, không canvas, không lặp. Trong SVG không khai báo animation, chỉ có class; keyframes nằm dưới tiền tố `site_fx`.

**Cổng GSAP (`gsap-gate.ts`):** Tết + `SITE_FX` + đường dẫn `/`, `/venues`, `/venues/[slug]`, `/booking/new` + không giảm chuyển động + tab đang hiện + sau `load` và lúc rảnh. Trang không có gì cần GSAP (vd `/venues` dưới 1440px) thì không tải. Lỗi tải → bỏ qua, mọi thứ ở trạng thái tĩnh. Sẵn sàng thì gắn `html[data-tet-fx="ready"]`; mỗi hoạt cảnh xong gắn `data-tet-fx-done` cho E2E. Đổi trang, hết mùa, bật giảm chuyển động → gỡ hiệu ứng bằng **hàm huỷ mà mỗi hàm của `fx.ts` / `mount.ts` trả về** (kill timeline và ScrollTrigger, `destroy()` pháo hoa, ngắt observer); không dùng `gsap.context().revert()`. Lượt dựng bị thay giữa chừng (sau `await`) tự gỡ ngay, không đưa vào danh sách dọn. Rời đường dẫn có hình động: `SeasonEffects` gỡ `data-tet-fx`. Giảm chuyển động: cổng đóng nên không gọi gì; CSS đặt animation trong `@media (prefers-reduced-motion: no-preference)`. **Không dùng DrawSVG:** hiệu ứng viết chỉ cần `stroke-dashoffset` trên `pathLength="1"`, như bản xem trước đang làm.

**Viết câu đối:**

1. Mỗi chữ là path đặc, bị che bởi mask gồm các đoạn `.seg` (đường tâm, đúng thứ tự viết). Mặc định mask mở hết nên chữ hiện đủ.
2. Ở `SITE_FX`, chèn SVG kèm `data-write="wait"` (mask đóng: `stroke-dasharray: 1 1; stroke-dashoffset: 1`, `opacity: 0` để nét chưa tới lượt không để lại chấm đầu nét).
3. Khi vào khung nhìn: `data-write="run"` và **animation CSS** `tet-ve-net` (linear) chạy từng `.seg` từ `stroke-dashoffset` 1 về 0 theo `--t` / `--d` có sẵn, giống bản duyệt `preview-v3` (không phụ thuộc GSAP: chunk tới trễ hoặc không tới vẫn viết mượt; B-7). Xong: gỡ `data-write`, gắn `data-tet-fx-done="write"`.

**Hero: nền tĩnh (`<canvas>`) + lớp động inline (tối ưu đổi Sáng / Tối trên điện thoại).** Chi phí tính lại style khi `html.dark` đổi tỉ lệ với số phần tử SVG trong DOM (đo ở 375 px, CPU 4x: ~1100 nút Hero gây 0,2-0,8 s). `tet-assets.mjs` tách mỗi cảnh Hero: `hero-<mode>-<size>-dong.vN.svg` chỉ giữ phần tử có animation (`lac`, `roi` / `canh-roi`, `sao`, `quang`, `than`, `hoi`, `lua-nhom`, `trang`) hoặc là mục tiêu GSAP (`-banh`, `-bep`, `-canh-hoa` còn lại như vỏ `<g>` của phần động), kèm chuỗi `<g>` tổ tiên (transform, style, id, biến màu) và `<defs>` được tham chiếu; phần còn lại là nền tĩnh `hero-<mode>-<size>-nen-<biến thể>.vN.svg` nạp bằng `Image` (không vào DOM) rồi vẽ vào `<canvas>` (`still-canvas.ts`, không bị tính lại style). Biến thể theo khổ (thay cho `display:none` cũ): `day` (đủ, 1024-1440 và cảnh hẹp), `nua` (≥ 1441, dùng chung cho hai nửa, bỏ rect thứ hai của `.nen`), `ben` (600-1023, bỏ cây quất / mâm / bếp / cây lì xì). Lớp động luôn nằm trên cả hai nền; Canvas tính cover + neo trái / phải / giữa theo đáy bằng JS (`stillRect`, DPR tối đa 2, vẽ lại khi đổi cỡ) thay cho `preserveAspectRatio`. Không để `<img>` / `background-image` vì Chromium tính chúng là ứng viên LCP (TC-1656: Hero chèn sau `load` làm LCP trễ); `<canvas>` không phải ứng viên (đo 375 và 1440, Sáng và Tối: LCP là chữ hoặc ảnh bìa). Số phần tử inline giảm: Sáng rộng 868 → 136, Tối rộng 678 → 258, Sáng hẹp 235 → 49, Tối hẹp 285 → 107 (gồm cả `<defs>`). Ngân sách Hero (cảnh động + nền + nhân vật) vẫn ≤ 40 KB (34,2 / 38,0 KB). Hero nguyên khối cũ (`hero-*-rong|hep.v1/v2.svg`) đã xoá: chưa từng lên `main` nên không ai giữ cache; test TC-1594 chạy `tet-assets.mjs --list` để bắt file mồ côi. Nền tĩnh có `width` / `height` ở gốc `<svg>` (Firefox cho `naturalWidth` = 0 với viewBox trần); `stillRect` lấp đầy hộp khi kích thước ảnh là 0. Canvas ngắt ResizeObserver / theo dõi DPR khi gỡ khung (`dispose`) và vẽ lại khi DPR đổi. Biến thể `nua` không trùng `day`: bỏ rect thứ hai của `.nen` (CSS cũ ẩn nó ở ≥ 1441px), nên giữ. Cành hoa: tween GSAP `scale` chỉ còn tác động lên phần động (`lac`) của cành vì phần tĩnh nằm trong ảnh; do hộp bao nhỏ nên độ lệch ≤ 3% của vài px, không nhìn thấy.

**Tải theo ý định (B-17, BR-15):** lúc mở trang chỉ tải cảnh (lớp động + nền tĩnh) của chế độ đang dùng. Cảnh của chế độ còn lại bắt đầu tải + dựng (nằm ẩn trong DOM, `off`) khi có ý định gạt: `pointerover`, `pointerdown`, `touchstart`, `focusin`, `keydown` trên nút `.tt-root`. Gạt khi chưa có ý định hoặc chưa tải xong: chế độ đổi ngay, chữ giữ màu cảnh cũ (`data-hero-hold`, có chốt chặn B-14), cảnh mới mờ chéo vào ngay khi tải + giải mã xong. Đã tải một lần thì giữ lại, các lần gạt sau nhanh như B-6.

**Chuyển cảnh:** cảnh của chế độ còn lại được **dựng sẵn khi có ý định gạt** (con trỏ / chạm / focus / phím trên nút; không tải lúc mở trang, B-17) nên bấm nút chỉ còn chạy timeline. Mờ chéo 0,6 s; bánh bay vào nồi 0,4 s, lửa bùng từ `scale 0,3` trong 0,45 s, timeline dài 0,75 s (Sáng → Tối) / 0,7 s (Tối → Sáng); **AC-03.1: từ lúc bấm tới lúc xong đo được 0,74-0,85 s** (Chromium headless, xem progress.md). Chưa có GSAP → đổi tức thì. Bấm liên tiếp → lượt cũ nhảy tới cuối và mọi cảnh còn sót bị gỡ (chỉ còn đúng một `.tet-hero`). Chỉ dựng lại khi khoá `heroPlan.key` (cảnh + nhân vật + khổ) đổi; đổi lớp khác trên `<html>` thì giữ nguyên.

**Pháo hoa (`fireworks.ts`):** chuyển lớp `PhaoHoa` trong `index.html` sang TypeScript, bỏ phần `zoom` của trang xem trước.

- API: `createFireworks(canvas)` → `launch(x, y, màu, trễ)`, `stop()`, `destroy()`. Chunk riêng, nạp cùng điều kiện với cổng GSAP nhưng không cần GSAP.
- Hero Tối: 3 quả mở màn (0,25 / 0,85 / 1,5 s) + 3 quả cách nhau 4–6 s rồi dừng hẳn, vùng nổ ở hai bên khối chữ (giữ các khoảng toạ độ của preview cho khổ rộng / hẹp). Sang Sáng → `stop()` ngay.
- `devicePixelRatio` tối đa 2; không vẽ khi không còn hạt; tab ẩn thì `stop()` và không bắn bù; `ResizeObserver` đổi cỡ canvas. Canvas `aria-hidden`, `pointer-events: none`, nằm sau chữ.

**Lì xì ở `/booking/new` (`TetLiXi`):**

- **Một DOM:** `TetLiXi` bọc chính `<dl>` hiện có, thêm thân bao, nắp (phần tử rỗng), câu chúc "Năm mới bình an, ra sân là thắng!" và nút. Không chép thông tin đơn lần hai. Ngoài mùa, lớp bọc không có kiểu dáng gì.
- **Trạng thái cuối là mặc định:** thiệp mở, đủ thông tin. Dùng cho `SITE`, giảm chuyển động, GSAP chưa sẵn sàng lúc có kết quả, F5, `already`.
- **Hoạt cảnh** (khi `play` từ `useSeasonCelebration` và GSAP đã sẵn sàng): bao rơi 1 s với `<dl>` thu nhỏ nằm trong bao, 4 quả pháo, rồi chờ bấm hoặc 7 giây. Mở: nắp lật 0,5 s, thiệp trượt ra và phóng về kích thước thật ≈ 1 s. Chỉ dùng `transform`; chỗ của `<dl>` giữ nguyên nên CLS = 0.
- **Trợ năng:** `<dl>` không bao giờ `aria-hidden` / `visibility: hidden` / `display: none`. Focus vẫn vào tiêu đề như hiện tại, không thêm vùng thông báo thứ hai. Nút mở xong đổi thành "Đã mở lì xì" với `aria-disabled="true"` (không dùng `disabled`, để không mất focus). "Xem đơn của tôi" và "Đặt thêm sân" bấm được ngay.
- Đơn định kỳ: thiệp bọc `<dl>` tóm tắt, danh sách buổi nằm dưới như cũ.

```mermaid
sequenceDiagram
    participant U as Khách
    participant P as /booking/new
    participant G as Chunk GSAP + pháo hoa
    P->>G: Sau load + rảnh, đủ điều kiện: tải trước
    U->>P: Gửi đặt sân (API không đổi)
    alt Lỗi, vd 409 BOOKING_CONFLICT
        P-->>U: Thông báo lỗi như cũ, không lì xì
    else Thành công
        P-->>U: Focus tiêu đề, thông tin đơn có ngay trong DOM
        alt play = true và chunk đã sẵn sàng
            P->>G: Bao rơi + pháo hoa
            U->>P: Bấm "Mở lì xì" (hoặc tự mở sau 7 giây)
            G-->>U: Nắp mở, thiệp trượt ra
        else Giảm chuyển động / SITE / already / chưa tải xong
            P-->>U: Thiệp mở sẵn
        end
    end
```

**Giữ nguyên:** hiệu ứng check-in thành công ở `/staff/scan` (PR3) chỉ dùng CSS, ≤ 1,0 s, không GSAP.

**Khoá lì xì riêng (khác bản v3):** `TetLiXi` KHÔNG dùng `useSeasonCelebration` (hook đó chỉ còn của confetti Noel và thoát khi `data-season="tet"`). Một lần mỗi đơn dựa vào khoá sessionStorage riêng `sfc-tet-lixi:<storageKey>` (storageKey = `confettiKey("booking" | "series", id)`), ghi lúc hoạt cảnh thật sự bắt đầu. Nút "Mở lì xì" và canvas pháo hoa được **render ẩn từ lần vẽ đầu** (`visibility: hidden`, `aria-hidden`, giữ chỗ, CLS = 0) khi cổng mở và khoá chưa dùng; GSAP không sẵn sàng sau 250 ms thì trả lại chỗ và thiệp mở sẵn. Pháo hoa tạo trong `useEffect` trên ref của canvas có sẵn (bản đầu tìm canvas trước khi nó render nên không bao giờ bắn: B-1).

**Gỡ hiệu ứng và giảm chuyển động (khớp code):** xem "Cổng GSAP" ở trên. `fx.ts` không dùng `gsap.context()`; mỗi hàm trả hàm huỷ. Bấm "Mở lì xì" huỷ thì `playLixi().cancel` kill cả timeline mở nắp và xoá `transform`.

**Chênh lệch so với bản v3 (2026-12-22):**

| Điểm                   | v3                                                                            | Code thật                                                                                                                                                                                       | Lý do                                                                                                                                                               |
| ---------------------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tên file               | `hero.ts`, `couplets.ts`, `gsap-core.ts`, `gsap-scroll.ts`, `season-fall.tsx` | `mount.ts`, `fx.ts`, `season-snow.tsx`                                                                                                                                                          | Gộp cho gọn; ESLint chỉ mở gsap cho `fx.ts`                                                                                                                         |
| Chuyển cảnh            | mờ chéo 0,7 s, tổng ≤ 1 s                                                     | mờ chéo WAAPI 0,5 s bắt đầu ngay lúc bấm (B-6), GSAP chỉ thêm bánh / lửa, cả hai cảnh nằm sẵn trong DOM (`data-hero-state` on / in / out / off), chốt ở 0,7 s; đo từ lúc bấm 0,82-0,93 s ở 1440 | AC-03.1 (bản đầu dựng SVG sau khi bấm: 0,4 s + 0,85 s)                                                                                                              |
| Cánh mai Sáng          | một đợt 4,4 s, trễ `--i` × 0,18 s                                             | 3,6 s, trễ `--i` × 0,06 s (cánh cuối kết thúc 4,86 s)                                                                                                                                           | BR-09 ≤ 5 s; `--i` lớn nhất là 21, không phải 3                                                                                                                     |
| Khoá lì xì             | dùng `useSeasonCelebration`                                                   | khoá `sfc-tet-lixi:*` riêng                                                                                                                                                                     | Hook đó là confetti Noel                                                                                                                                            |
| Chống nháy khi hydrate | không nêu                                                                     | script `<head>` gác thuộc tính `<html>` (`window.__sfcSeasonGuard`) tới khi `SeasonEffects` hydrate xong                                                                                        | React hydrate xoá sạch thuộc tính `<html>` rồi đặt lại, giữa hai việc có thể vẽ một khung không có `data-season`: Hero Tết nhảy bố cục, CLS 0,056 ở `/` 375px (B-2) |
| Bản nhân đôi cảnh      | luôn hai bản                                                                  | một bản ở 1024-1440px (không cần bản thứ hai)                                                                                                                                                   | tiết kiệm DOM                                                                                                                                                       |
| Danh sách cấm SVG      | ghi trong mã                                                                  | `svg-forbidden.json` dùng chung runtime và script; thêm animate, set, animateTransform, animateMotion, a, iframe; chặn `url(` không phải `url(#` ở mọi thuộc tính                               | review bảo mật (mức Thấp)                                                                                                                                           |
| E2E có chuyển động     | `page.clock` đặt giờ                                                          | **không** đặt giờ cố định                                                                                                                                                                       | `setFixedTime` đóng băng `Date.now` mà ticker GSAP đọc: tween không chạy (TC-1640, TC-1642)                                                                         |

### 4.7 `/admin/settings` (US-01)

- Thẻ Tết: chế độ, 3 mức kèm câu riêng (BR-08), người / thời điểm sửa. Dòng chỉ đọc: "Theo âm lịch: 23 tháng Chạp → mùng 7 tháng Giêng · Tết Đinh Mùi: 30/01/2027 → 12/02/2027" (lấy từ `currentOrNextTet(now)`).
- Trạng thái: `themeStatus` nhánh âm lịch → "Chưa tới mùa, bắt đầu 30/01/2027" / "Đang hiện từ 30/01/2027 đến 12/02/2027" / "Đang tắt" / "Luôn bật, không theo ngày". Khi bảng đã hết thì hiện "Chưa có ngày Tết các năm sau trong hệ thống – Tết sẽ không tự hiện. Cần cập nhật bảng ngày Tết" (AC-01.4).
- Cảnh báo trùng (AC-01.5): `overlapDays` giữa khoảng Noel đang sửa (dd/MM) và khoảng Tết sắp tới (có năm) → "Noel và Tết trùng ngày 30/01–31/01/2027, chỉ Tết được hiện". Vẫn cho lưu.
- Xem trước: `startPreview("tet", scope)` giữ nguyên; xem trước gắn `data-season-zodiac` theo năm Tết sắp tới (18/12/2026 → `dinh-mui`).

## 5. Ngày Tết 2027–2036 (trả lời TQ-B)

**Cách lấy:** thuật toán Hồ Ngọc Đức (chuyển dương → âm, `timeZone = 7`), chạy cho từng năm; cùng thuật toán chạy với `timeZone = 8` để thấy năm nào lệch lịch Trung Quốc. Kiểm thuật toán bằng các tiền lệ đã biết: 1985 VN 21/01 – TQ 20/02, 2007 VN 17/02 – TQ 18/02, cả hai đều ra đúng.

| Âm lịch        | Con giáp | 23 tháng Chạp  | Mùng 1         | Mùng 7 (hết ngày) | Số ngày hiện | Mùng 1 theo TQ (UTC+8) | Độ chắc chắn                                                        |
| -------------- | -------- | -------------- | -------------- | ----------------- | ------------ | ---------------------- | ------------------------------------------------------------------- |
| Đinh Mùi 2027  | Dê       | **30/01/2027** | **06/02/2027** | 12/02/2027        | 14           | 06/02                  | Cao (sóc 22:56 giờ VN, cách nửa đêm ~1 giờ)                         |
| Mậu Thân 2028  | Khỉ      | 19/01/2028     | 26/01/2028     | 01/02/2028        | 14           | 26/01                  | Cao                                                                 |
| Kỷ Dậu 2029    | Gà       | 06/02/2029     | 13/02/2029     | 19/02/2029        | 14           | 13/02                  | Khá – sóc tháng Chạp 00:25 giờ VN 15/01/2029 (sát nửa đêm)          |
| Canh Tuất 2030 | Chó      | 26/01/2030     | **02/02/2030** | 08/02/2030        | 14           | **03/02 (lệch)**       | Khá – sóc 23:09 giờ VN 02/02 = 00:09 giờ Bắc Kinh 03/02             |
| Tân Hợi 2031   | Lợn      | 16/01/2031     | 23/01/2031     | 29/01/2031        | 14           | 23/01                  | Khá – sóc tháng Chạp 00:32 giờ VN 25/12/2030                        |
| Nhâm Tý 2032   | Chuột    | 04/02/2032     | 11/02/2032     | 17/02/2032        | 14           | 11/02                  | Cao                                                                 |
| Quý Sửu 2033   | Trâu     | 23/01/2033     | 31/01/2033     | 06/02/2033        | 15           | 31/01                  | Cao                                                                 |
| Giáp Dần 2034  | Hổ       | 11/02/2034     | 19/02/2034     | 25/02/2034        | 15           | 19/02                  | Cao (năm 2033 nhuận tháng 11 ở cả hai lịch; tháng Chạp không nhuận) |
| Ất Mão 2035    | Mèo      | 31/01/2035     | 08/02/2035     | 14/02/2035        | 15           | 08/02                  | Cao                                                                 |
| Bính Thìn 2036 | Rồng     | 20/01/2036     | 28/01/2036     | 03/02/2036        | 15           | 28/01                  | Cao                                                                 |

- **Đã xác nhận:** 23 tháng Chạp Bính Ngọ = **30/01/2027**, mùng 1 Đinh Mùi = **06/02/2027** (khớp requirements).
- Số ngày 14 hay 15 tuỳ tháng Chạp thiếu (29) hay đủ (30). Noel mặc định (hết 06/01) không trùng năm nào: 23 tháng Chạp sớm nhất là 16/01/2031 (BR-05).
- "Khá" nghĩa là sóc cách nửa đêm dưới 1 giờ. Sai số của thuật toán chỉ vài phút nên kết quả vẫn đúng, nhưng nên đối chiếu thêm một lịch VN đã in / xuất bản (lịch vạn niên của Hồ Ngọc Đức, hoặc lịch do Viện Vật lý / Đài thiên văn VN phát hành) cho 2029, 2030, 2031 trước khi merge PR1.
- **Test đối chiếu:** `tet-calendar.test.ts` chứa bản thuật toán Hồ Ngọc Đức (chỉ trong file test, không vào bundle) và so **từng dòng** của bảng ở `timeZone = 7`. Có một test riêng khẳng định 2030 lệch TQ: VN 02/02 ≠ UTC+8 03/02, để không ai "sửa" bảng theo lịch Trung Quốc. Kèm các bất biến: mùng 1 nằm trong 21/01–20/02; mùng 1 − 23 tháng Chạp ∈ {7, 8}; can chi đúng chu kỳ 60; năm tăng dần; còn ≥ 2 năm phía trước (BR-03).

## 6. Kiểm thử

**Đơn vị / tĩnh (Vitest):** `tet-calendar.test.ts`; `seasonal-theme.test.ts` (mốc AC-02.1 29/01 23:59 → không, 30/01 00:00 → có, 12/02 23:59 → có, 13/02 00:00 → không; Tết thắng Noel; `ON` sau 2036 không có con giáp; `sanitizeSeasons` thiếu `tet` → điền mặc định); `season-init.test.ts` parity script ↔ hàm thuần ở các mốc trên, chạy với `TZ` của máy khác nhau; `season-runtime.test.ts` (đổi `<link>`, `data-season-zodiac`); `globals.season.test.ts` (khối Tết ≤ 2 KB, không biến trạng thái / nền); `tet-assets.test.ts`; test tương phản; test bundle (`season-bundle.test.ts`: không zod; tầng 0 Rái Cá). API: catalog, schema (Tết có `start` → 400), public / admin / update / concurrent / migration cho Tết; test Noel giữ nguyên (chỉ đổi chỗ so cả mảng).

**E2E (Playwright, chỉ chạy CI):** `tet-theme.spec.ts` (PR1), `tet-theme-public.spec.ts` (PR2), `tet-theme-private.spec.ts` (PR3). Dùng `page.clock` đặt giờ VN (trừ spec có chuyển động GSAP: không `setFixedTime`, GSAP đọc `Date.now`). 8 tổ hợp {375, 1280} × {`SITE`, `SITE_FX`} × {Sáng, Tối}, cộng `TOGGLE` / Tắt (DOM + Network) và giảm chuyển động (BR-10). QR: giải mã ảnh chụp hộp thoại bằng `jsQR` (đã có, như `decodeFrame` ở `noel-nang-cao.spec.ts`) trong 8 tổ hợp.

**Nhóm test PR2** (QA cập nhật `test-cases.md`: TC cũ ở cột 2 còn tả dê có râu, vợt, bóng, confetti và ngân sách cũ nên phải sửa):

| Nhóm                            | TC cũ phải sửa                     | Nội dung chính                                                                                                                                                                                                              |
| ------------------------------- | ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **N1** Tài sản, ngân sách       | 1563, 1594, 1598                   | Trần ở mục 4.5; không phần tử cấm; `id` không trùng giữa hai file bất kỳ; đủ 12 câu, mỗi chữ có mask `.seg[pathLength="1"]`; chạy lại script ra file y hệt; dấu tiếng Việt xem bằng mắt                                     |
| **N2** Hero tĩnh                | 1564, 1566, 1567, 1568             | Cảnh đúng theo khổ và chế độ ở 375 / 768 / 1280 / 1440 / 1920; màu chữ từng chế độ; tương phản điểm ảnh ≥ 4,5; ô tìm không che lân, Dê; không con giáp thì không Dê; loader từ chối SVG lạ, lỗi mạng không vỡ trang         |
| **N3** Câu đối, lề              | 1570, 1571, 1572                   | Cặp ổn định theo slug, hai câu khác nhau, chỉ nạp câu đang dùng; < 768px chỉ cuộn trái; bấm ảnh vẫn mở khung xem, vòng focus nằm trên; lề ở 1440 × 900, không có ở 1439 hoặc cao 699; không chạm nội dung, nút Rái Cá       |
| **N4** Thẻ, rỗng, 404, đang tải | 1569, 1573, 1574, 1575             | Mai Sáng / đào Tối; dòng chữ rỗng; Dê ngơ ngác; triện không có Dê, không đọc lên                                                                                                                                            |
| **N5** Rái Cá                   | 1576, 1577, 1578                   | 7 trạng thái → 3 hình, không bóng; kích thước nút và khung chat không đổi; Noel không đổi                                                                                                                                   |
| **N6** Vé, QR                   | 1588, 1589, 1590, 1591, 1597       | Vùng cấm quanh QR, `jsQR` 8 tổ hợp, quét tay                                                                                                                                                                                |
| **N7** Lì xì | 1580, 1581, 1582, 1583, 1584, 1585 | `<dl>` đọc được ngay và chỉ có một bản; bấm mở / tự mở sau 7 giây; focus không mất; hai nút dưới bấm được ngay; F5, `already`, 409, `SITE`, giảm chuyển động; Noel vẫn có confetti |
| **N8** Pháo hoa                 | (mới)                              | Đúng 6 quả rồi hết vòng vẽ; sang Sáng dừng ngay; tab ẩn; canvas không bắt chuột; `SITE` / giảm chuyển động là hình tĩnh, không tải chunk                                                                                    |
| **N9** Lặp, cánh hoa            | 1565, 1586, 1587                   | Đèn, dây, lân đúng 3 lần; cánh mai ≤ 5 s; tổng cánh ≤ 30 / 15; Tối → Sáng hết mọi vòng lặp; tạm dừng ngoài khung nhìn                                                                                                       |
| **N10** GSAP                    | 1595                               | Từng điều kiện của cổng; JS ban đầu không chứa `GreenSock`; chỉ `components/theme/tet/` import `gsap`; chặn chunk → câu đối vẫn viết xong bằng CSS; chuyển cảnh ≤ 1 s, bấm nhanh liên tiếp không kẹt; ScrollTrigger chỉ ở `/` ≥ 768px |
| **N11** Toàn trang              | 1579, 1592, 1593, 1596, 1599       | CLS = 0, LCP, Network ngoài mùa, móc Noel trống, Lighthouse                                                                                                                                                                 |

E2E đo hình học và chụp ảnh chạy với `reducedMotion: "reduce"`. Riêng N7–N10 chạy có chuyển động trong `tet-theme-fx.spec.ts`, chờ cờ `data-tet-fx-done`, không chờ theo thời gian; N8 dùng `page.clock`.

**Bài học E2E gần đây (bắt buộc áp dụng):**

1. **Không click nút `aria-disabled`.** Chờ nút hết `aria-disabled` rồi mới bấm; muốn kiểm "không bấm được" thì kiểm thuộc tính, không dùng `click({ force })`.
2. **Đo CLS sau khi trang đứng yên:** chờ `document.fonts.ready`, ảnh đã `decode()`, mạng rảnh, và (với trang có trang trí trễ) có `data-season-late` + thêm 2 `requestAnimationFrame`, rồi mới đọc `layout-shift` (`buffered: true`, bỏ ca `hadRecentInput`).
3. **Đọc màu bằng canvas:** Tailwind v4 trả màu computed dạng `oklab(...)` / `color(srgb ...)`, nên không so chuỗi. Vẽ màu lên canvas 1×1 rồi `getImageData` lấy RGB, sau đó dùng `contrast.ts`.
4. **Kiểm `count()` trước `boundingBox()`:** helper `boxOf` phải `expect(locator).toHaveCount(1)` trước, để lỗi "không có phần tử" không thành `null` khó hiểu.
5. **Chờ animation đang chạy xong** trước khi chụp / đo hình học: `await page.waitForFunction(() => document.getAnimations().every(a => a.playState !== "running"))` (trừ vòng lặp của cảnh Tối: tắt bằng `reducedMotion` hoặc loại theo `animationName`).
6. **Tailwind v4:** `outline-none` xoá luôn `focus-visible:outline-2`; dùng `outline-hidden`. Vòng focus của nút ảnh bìa phải nằm **trên** lớp trang trí: kiểm bằng điểm ảnh canvas tại mép vòng focus khi đang Tết.
7. Hình học: hộp trang trí không giao hộp `h1`, chip, giá, nút, video camera, hộp trắng QR; 375px không cuộn ngang (`scrollWidth <= innerWidth`).

## 7. Rủi ro và cách xử lý

| Rủi ro                                                                                    | Cách xử lý                                                                                                                                      |
| ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Ngày Tết sai do lấy theo lịch Trung Quốc (2030)                                           | Bảng VN + test đối chiếu UTC+7 + test khẳng định 2030 lệch (mục 5)                                                                              |
| Múi giờ máy chạy / biên nửa đêm                                                           | So sánh theo khoá ngày `YYYYMMDD` từ `Date.now() + 7h` (như Noel), test parity với nhiều `TZ`                                                   |
| Xem trước Tết trong mùa Noel không tải `tet.css`                                          | `ensureCss` đổi `href` theo mã chủ đề (PR1, có test)                                                                                            |
| API cũ / lỗi một phần thiếu `tet`                                                         | `sanitizeSeasons` và `load()` điền mặc định theo từng mã                                                                                        |
| Tết che nội dung / QR không quét được                                                     | Danh sách vùng cấm + E2E hình học + `jsQR` 8 tổ hợp + quét tay; không đạt thì bỏ khung / triện (AC-05.3)                                        |
| Ảnh trang trí làm chậm LCP ảnh bìa                                                        | `data-season-late`, hình nhỏ, LCP entry test, Lighthouse production                                                                             |
| Firefox tải `tet.css` trễ gây CLS                                                         | Luật kích thước nằm trong `globals.css`; `tet.css` không có luật bố cục (test)                                                                  |
| Phân quyền                                                                                | Không đổi: PUT vẫn `requireRole(ADMIN)` + demoGuard + rate limit + validate theo loại chủ đề; `/staff/scan` giữ chặn khách                      |
| Phình bundle chung (Rái Cá tầng 0, nút gạt)                                               | Ngân sách + `npm run size` so `main` mỗi PR                                                                                                     |
| Trễ hạn Tết (Q17)                                                                         | PR1 đủ để phát hành riêng; PR3 trễ thì để năm sau                                                                                               |
| Hình lớn thành LCP hoặc tranh băng thông                                                  | Chèn inline sau `load` + lúc rảnh; E2E kiểm phần tử LCP                                                                                         |
| SVG Hero gần 900 phần tử + lặp CSS làm giật máy yếu                                       | Không `filter`, chỉ `transform` / `opacity`, tạm dừng ngoài khung nhìn; đo TBT mobile ở `SITE_FX` Tối. Vượt thì bỏ sao, rồi cánh rơi trong cảnh |
| Trùng `id` khi chèn nhiều SVG inline (mask, symbol trỏ nhầm)                              | Script thêm tiền tố theo tên file + test N1                                                                                                     |
| Chữ câu đối bị ẩn mãi khi GSAP lỗi                                                        | Viết bằng animation CSS, không dùng GSAP; hết giờ viết gỡ `data-write` (mask mở hẳn) + test chặn chunk                                                                     |
| Thông tin đơn bị hoạt cảnh che | `<dl>` là DOM gốc, trạng thái cuối là mặc định, tự mở sau 7 giây, hai nút luôn bấm được |
| Chunk đến trễ, hoạt cảnh chạy chồng lên trang đã hiện                                     | Chỉ chạy nếu chunk **đã** sẵn sàng lúc có kết quả; không chờ                                                                                    |
| Safari / Firefox: gốc biến đổi trong SVG, mask, thiếu `requestIdleCallback`               | `transform-box: fill-box` hoặc gốc theo toạ độ SVG như preview; dự phòng `setTimeout`; spec hiệu ứng chạy cả WebKit, Firefox                    |
| Dựng lại hình làm mất nhân vật (ảnh gốc nằm ngoài repo, `D:\Projects\tet-theme-anh-goc\`) | Script web chỉ đọc SVG đã dựng; không gọi `build-all.sh`                                                                                        |
| Giấy phép ảnh AI của Canva cho Dê, Rái Cá, lân                                            | `CREDITS-mascots.md` yêu cầu chủ dự án đọc lại điều khoản trước khi lên web thật: kiểm trước khi merge PR2, không chặn việc code                |
| Giấy phép GSAP, font                                                                      | GSAP "no charge" (ADR-0037); Charm Bold OFL 1.1, chỉ dùng dạng path                                                                             |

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

### PR2 – Trang khách + vé + bộ Dê Đinh Mùi (mục tiêu 20/01/2027)

**Backend:** không có. Branch PR2 tách từ code PR1 (cần `tet.css`, khối `season:tet`, `tet-assets.test.ts`).

**Frontend – đợt A, hình tĩnh** (xong đợt này là phát hành được ở mức `SITE`)

- [ ] FE-10 `scripts/tet-assets.mjs` + toàn bộ SVG ở bảng mục 4.5; mở rộng `tet-assets.test.ts`. → **N1**
- [ ] FE-11 `lib/tet-couplets.ts`; `SeasonInline` + `inline-svg.ts` (nạp, kiểm, cache, gỡ); `data-season-late` trong `SeasonEffects`. → **N2** (loader), **N3** (hàm cặp câu)
- [ ] FE-12 Hero tĩnh: `home-tet.css` (bố cục, màu chữ, nền), cảnh + nhân vật theo khổ và chế độ, pill, đổi cảnh tức thì, pháo hoa tĩnh ở Tối. → **N2**, **N11**
- [ ] FE-13 Câu đối ảnh bìa (`VenuePhotos` nhận `slug`) + lề hai bên. → **N3**
- [ ] FE-14 Cành hoa trên thẻ và ảnh bìa, trạng thái rỗng, 404, triện đang tải (gồm CSS xoay / nhịp). → **N4**
- [ ] FE-15 Rái Cá 3 tư thế ở nút nổi và khung chat. → **N5**
- [ ] FE-16 Thẻ đơn + hộp thoại QR. → **N6**
- [ ] FE-17 `TetLiXi` trạng thái mở sẵn cho đặt một lần và định kỳ; tắt confetti khi Tết. → **N7** (phần tĩnh)

**Frontend – đợt B, hiệu ứng** (thiếu thời gian thì cắt từ dưới lên, trừ FE-27)

- [ ] FE-18 CSS lặp: lửa, than, hơi nước, đèn, dây, lân, cánh hoa hai chế độ; `season-fall`; `data-paused`. → **N9**
- [ ] FE-19 `fireworks.ts` + gắn vào Hero Tối. → **N8**
- [ ] FE-25 `npm i gsap@3.15.1 --save-exact`; cổng, ranh giới import (ESLint + test), marker `chunk-sizes.mjs`; viết câu đối, chuyển cảnh, parallax. → **N10**, **N3** (viết)
- [ ] FE-26 Lì xì động: bao rơi, nút "Mở lì xì", tự mở 7 giây, pháo hoa. → **N7**, **N8**
- [ ] FE-27 E2E `tet-theme-public.spec.ts` + `tet-theme-fx.spec.ts`; `npm run size`, ghi `docs/lighthouse.md`; Lighthouse production sau merge. → **N11** và chạy lại N2–N10

### PR3 – Khu riêng tư (mục tiêu 28/01/2027)

**Backend:** không có.

**Frontend**

- [ ] FE-20 Móc khung dùng chung: `PageHeader frame`, `data-season-frame` ở `ScanPage` / `CameraPanel` / `CheckInSuccess` / `ProfileHeader` / `AccountTabs`, `data-scan-phase`, `data-profile-kind`; test không đổi DOM ngoài thuộc tính.
- [ ] FE-21 `tet.css` + hình PR3: dải "Xuân Đinh Mùi" / "Mừng Xuân" (không sau chữ), góc ngoài camera, dê chờ ≤ 64 px, ảnh bìa hồ sơ (mai + cặp cuộn "Vạn sự như ý" / "An khang thịnh vượng", dùng lại `cuon-*` và `SeasonInline`), dải "Chúc mừng năm mới" (khách), viền avatar ngoài vòng tròn (không ở avatar 32 px header), điểm nhấn tab đang chọn.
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
- **TQ-C:** tương phản tính ở mục 4.4. Vàng mai / Hồng đào gốc không dùng làm chữ hay nét trên nền sáng; đề xuất biến thể đậm `#8A6500` / `#B03A55` (TQ-5). `h1` trên dải "Xuân Đinh Mùi" đạt 15,22 (Sáng) / 12,51 (Tối) khi hoa văn không nằm sau chữ. Son trên Giấy điệp 5,15. Ngân sách và cách tải lười ở mục 4.5: so với Noel thì BR-15 còn dư nhiều, mục tiêu chặt hơn (TQ-4) chỉ áp dụng cho PR1 và PR3; Lighthouse Noel production chưa có mốc (TQ-7).
- **TQ-D:** mục 4.3. Dùng lại slot khi vị trí trùng Noel; thêm `part="tet"` cho phần tử có nội dung / nhiều lớp; dùng `data-season-frame` trung tính cho `/staff/scan` và hồ sơ. Móc Noel tự tắt khi đang Tết nhờ tiền tố `noel.css`, có danh sách cho phép trong test. Test Noel không phải sửa.

## 11. Câu hỏi mới cho chủ dự án (Tech Lead)

- [x] **TQ-1 – Thứ tự danh sách chủ đề trong API đổi:** Tết `priority: 0` lên đầu mảng. Đề xuất **chấp nhận** và sửa test API so cả mảng thành tìm theo `id`. Phương án khác: thêm trường `order` riêng cho hiển thị để giữ Noel đứng đầu (thêm khái niệm thứ hai, không cần thiết). **Đã chốt 2026-12-18: theo đề xuất.**
- [x] **TQ-2 – Trang trí trễ ở thẻ cụm sân và ảnh bìa:** đề xuất mai / câu đối ở `/venues/[slug]` và thẻ chỉ tải sau `load` + lúc rảnh (hiện chậm khoảng nửa giây, mờ dần 200 ms) để ảnh bìa chắc chắn là LCP và không tranh băng thông. Phương án khác: tải cùng lúc (hình có ngay khung đầu, nhưng thêm 2–4 request trong lúc tải ảnh LCP). **Đã chốt 2026-12-18: theo đề xuất.**
- [x] **TQ-3 – "Màn hình đang tải" là màn nào:** trang công khai không có `loading.tsx` (ADR-0027 cấm ở gốc). Đề xuất chỉ thêm bông mai cho `app/account/loading.tsx` và `app/account/bookings/loading.tsx`. Phương án khác: thêm cả skeleton trong component (lưới giờ, danh sách) – nhiều chỗ hơn, dễ lệch BR-06. **Đã chốt 2026-12-18: theo đề xuất.** _Bản v3: cùng hai file, nhưng hình là triện "Xuân" thay bông mai._
- [x] **TQ-4 – Ngân sách chặt hơn BR-15:** hình Noel thật chỉ 0,3–1,3 KB / file, Hero ≈ 1,5–1,9 KB / biến thể. Đề xuất giữ BR-15 làm trần và đặt mục tiêu: SVG ≤ 4 KB (dê lớn ≤ 6 KB), Hero ≤ 12 KB / biến thể, tổng ≤ 25 KB / trang, `tet.css` ≤ 7 KB gzip; Figma không dùng raster / `filter`. Phương án khác: chỉ giữ số BR-15. **Đã chốt 2026-12-18: theo đề xuất.** _Với PR2, mục tiêu này đã thay bằng bảng ngân sách ở mục 4.5 (2026-12-19); PR1 và PR3 vẫn giữ._
- [x] **TQ-5 – Màu nhấn ở giao diện Sáng:** Vàng mai `#F2B705` trên trắng chỉ đạt 1,82:1, chưa đủ 3:1 cho gạch chân hay icon. Đề xuất dùng **Vàng mai đậm `#8A6500`** (5,33:1) và **Hồng đào đậm `#B03A55`** (5,86:1) làm `--season-accent*` ở Sáng; Vàng mai gốc chỉ dùng làm mảng nền (chữ Mực tàu trên đó) và làm điểm nhấn ở Tối. Phương án khác: ở Sáng không có gạch chân màu Tết (chỉ hình). **Đã chốt 2026-12-18: theo đề xuất.**
- [x] **TQ-6 – "Vẫn xanh Lá non `#0F6B3A`" (AC-02.3):** ở Tối, `--primary` hiện là `#3FBF7A`. Đề xuất hiểu là "giữ nguyên `--primary` hiện có ở cả hai giao diện" (không ép Tối về `#0F6B3A`, vì chỉ đạt 2,8:1 trên nền tối). Phương án khác: không có (ép thì vi phạm AA). **Đã chốt 2026-12-18: theo đề xuất.**
- [x] **TQ-7 – Mốc Lighthouse:** `docs/lighthouse.md` chưa có số production của Noel `SITE` / `SITE_FX`. Đề xuất đo ngay trong mùa Noel (trước 06/01, trung vị 3 lần, `/` và `/venues/[slug]`, Sáng + Tối) làm mốc so cho Tết. Phương án khác: chỉ so với số ngoài mùa. **Đã chốt 2026-12-18: theo đề xuất.**
- [x] **TQ-8 – Đối chiếu ngày Tết với lịch VN đã xuất bản:** đề xuất chủ dự án (hoặc QA) đối chiếu tay 3 năm có sóc gần nửa đêm (2029, 2030, 2031) với một cuốn lịch / trang lịch VN chính thống trước khi merge PR1, rồi ghi nguồn vào comment bảng. Phương án khác: chỉ dựa vào test thuật toán. **Đã chốt 2026-12-18: theo đề xuất.**

### Câu hỏi PR2 (đã đóng)

- [x] **TQ-9 – Dung lượng GSAP:** giữ GSAP 3.15.1, trần 50 KB tải lười, ScrollTrigger chỉ ở `/` ≥ 768px. **Đã chốt 2026-12-19.** Khi thiết kế theo bản v3 thì không còn cần DrawSVG, nên thực tế là 28,4 KB, riêng `/` ≥ 768px là 46,4 KB.
- [x] **TQ-10 – Nền Hero Sáng:** nền B hồng đào nhạt → kem, `h1` `#8E0E1C`, mô tả `#1A1210` (8,59:1). **Đã chốt 2026-12-19** (khác đề xuất nền đỏ ban đầu).
- [x] **TQ-11 – Hiệu ứng lặp:** chỉ cảnh Tối và cánh đào rơi ở Tối chạy liên tục, nút Sáng / Tối là công tắc dừng; đèn lồng, dây, lân 3 lần; cánh mai ở Sáng một đợt ≤ 5 s. **Đã chốt 2026-12-19.**
- [x] **TQ-12 – Câu đối ở lề:** cặp cố định "Phúc lộc đầy nhà" / "An khang thịnh vượng", dây ô thoi xen đèn lồng, không lân. **Đã chốt 2026-12-19.**
- [x] **TQ-13 – GSAP ở `/booking/new`:** có, cùng cổng tải lúc rảnh; chưa sẵn sàng thì thiệp mở sẵn. **Đã chốt 2026-12-19.**
