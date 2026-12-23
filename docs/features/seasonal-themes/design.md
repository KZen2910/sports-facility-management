# Thiết kế: Chủ đề theo mùa (cấu hình trong admin + trang trí 3 mức)

- **Slug:** `seasonal-themes`
- **Trạng thái:** Nháp (cập nhật 2026-12-11: requirements đã duyệt, mức "Cả trang + hiệu ứng", chủ dự án đồng ý đề xuất sau khi xem bản Antigravity)
- **Yêu cầu:** [requirements.md](requirements.md)
- **Google Doc:** (không xuất, chỉ khi chủ dự án yêu cầu)
- **Giao diện:** **Figma bỏ qua** (Q2). Nguồn thiết kế Antigravity nằm ngay trong thư mục chức năng (không dùng thư mục `design/`): [ui-design.md](ui-design.md) là **bản chính cho lớp trang trí** (token màu, SVG, vị trí), [noel-prototype.html](noel-prototype.html) là mẫu tương tác để tham khảo. Mâu thuẫn thì **requirements thắng**, rồi tới design.md này. Ánh xạ tên: "Cả trang" trong bản mẫu Antigravity = mức `SITE_FX` ở đây.
- **ADR:** [ADR-0025](../../adr/0025-cau-hinh-chu-de-theo-mua-nhung-vao-html-isr.md)

Mọi câu hỏi (Q1–Q14, TQ-1–TQ-9) đã chốt, xem mục 8.

## 1. Tóm tắt giải pháp

- **Danh mục chủ đề nằm trong code, DB chỉ lưu phần ghi đè.** API có `SEASONAL_THEME_CATALOG`; bảng mới `seasonal_themes` mỗi chủ đề tối đa 1 dòng (chế độ, mức độ, khoảng ngày, `version`, người / lúc sửa). Chưa có dòng = mặc định. Không seed.
- **3 mức độ (BR-04):** `TOGGLE` (Chỉ nút gạt) → `SITE` (Cả trang) → `SITE_FX` (Cả trang + hiệu ứng). Trên `<html>`: `data-season-scope="toggle" | "site" | "site_fx"` (chữ thường).
- **3 endpoint:** 1 GET công khai (cache được), 1 GET + 1 PUT cho Quản lý; PUT khoá lạc quan bằng `version`, chặn demo bằng `demoGuard`.
- **Đưa cấu hình tới `<head>` mà trang vẫn ISR (ADR-0025):** root layout lấy cấu hình trên server Next (data cache 60 s), nhúng JSON `#sfc-seasons`; script nội tuyến **cố định** tính chủ đề theo giờ VN, gắn `data-season`, `data-season-scope`, `data-season-area` **trước lần vẽ đầu**.
- **Tài nguyên chia 2 phần (BR-09):**
  - **Nhỏ, trong `globals.css` quanh năm** (khối `season:noel` ≤ 2 KB, có test): biến màu Noel, keyframes, luật ẩn / hiện các phần trang trí có sẵn trong DOM (mũ / khăn / hộp quà Rái Cá, pill Hero) và **mọi luật có ảnh hưởng bố cục** (khoảng đệm trên lưới thẻ cụm sân cho mũ Santa). Màu và bố cục **không nháy ở mọi trình duyệt**.
  - **Nặng, chỉ tải khi đúng mùa + mức:** `public/themes/noel.css` (mũ logo, dây đèn, viền kẹo gậy, mũ thẻ cụm sân, tuyết đọng góc ảnh, cây thông / tất trang trí, mục đang chọn thanh bên admin, keyframes confetti) và ảnh `public/themes/noel/*.svg` (chỉ được tham chiếu từ `noel.css` → ngoài mùa 0 request) ở `site` / `site_fx`; chunk JS tuyết toàn trang và chunk confetti chỉ ở `site_fx`.
- **Phân theo mức:**

| Thành phần | `toggle` | `site` | `site_fx` |
| --- | --- | --- | --- |
| Trang trí nút gạt (PR #87) | có | có | có |
| Màu nhấn `--season-*` (viền dưới header thay cho gạch chân nav: header không có link điều hướng; viền, icon) | | có | có |
| Mũ Noel trên logo, dây đèn dưới header | | có | có |
| Pill "Mùa Giáng Sinh" (không năm) ở Hero, viền kẹo gậy `SearchForm` | | có | có |
| Cây thông + hộp quà, tất + kẹo gậy, mũ Santa trên thẻ / ảnh bìa cụm sân (mục 4.8, cả sáng và tối) | | có | có |
| Tuyết đọng **tĩnh** góc phải ảnh thẻ / ảnh bìa cụm sân (chỉ `html.dark`, khu khách; vẫn hiện khi giảm chuyển động – Q23) | | có | có |
| `/admin`: mục đang chọn của thanh bên (nền `--season-accent-soft`, vạch trái `--season-accent`) | | có | có |
| Rái Cá 2D đội mũ Santa + khăn quàng + hộp quà thay quả bóng (badge + 2.5D) | | có | có |
| Màu đậm (turf, nền / card tối) | | | có |
| Tuyết toàn trang (chỉ chế độ **tối**, chỉ khu khách – không `/admin`, `/staff`; chế độ sáng không có tuyết ở đâu) | | | có |
| Confetti khi đặt sân thành công (một lần mỗi đơn / chuỗi trong tab) | | | có |

## 2. API

| Method | Đường dẫn | Quyền | Validate (Zod) | Rate limit | Mô tả | US |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/api/seasonal-themes` | công khai, không đọc cookie | không tham số | mức chung (render server: hạn mức `internal-render`, ADR-0006) | Cấu hình đang có hiệu lực của các chủ đề trong danh mục | US-02, US-04 |
| GET | `/api/admin/seasonal-themes` | `requireAuth` + `requireRole(ADMIN)` | không tham số | mức chung | Danh sách cho màn hình cài đặt (kèm tên, mặc định, `version`, người / lúc sửa) | US-01, US-04 |
| PUT | `/api/admin/seasonal-themes/:themeId` | `requireAuth` + `requireRole(ADMIN)` + `demoGuard` | `themeIdParamSchema` (params) + `updateSeasonalThemeSchema` (body) | 30 lần ghi / 15 phút / tài khoản (`seasonal-themes.rateLimit.ts`, đếm cả lỗi; thứ tự `demoGuard → writeLimiter → validate`) | Lưu cấu hình một chủ đề, khoá lạc quan | US-01 |

Gắn trong `app.ts`: `/api/admin/seasonal-themes` cạnh các router admin; `/api/seasonal-themes` cạnh `/api/sports`. Mỗi router: `noStore` đầu tiên, cuối router `unmatched` → 404. Thứ tự middleware PUT: `noStore → requireAuth → requireRole(ADMIN) → demoGuard → validate(params) → validate(body) → controller` (403 trước 400).

### 2.1 Kiểu dữ liệu dùng chung

```ts
type MonthDay = { month: number; day: number };          // 1–12, ngày có thật trong năm thường
type SeasonMode = "AUTO" | "ON" | "OFF";                  // Tự động theo lịch / Luôn bật / Tắt
type SeasonScope = "TOGGLE" | "SITE" | "SITE_FX";         // Chỉ nút gạt / Cả trang / Cả trang + hiệu ứng
type PublicSeasonalTheme = {
  id: string; mode: SeasonMode; scope: SeasonScope;
  start: MonthDay; end: MonthDay; priority: number;
};
```

Ánh xạ sang DOM: `TOGGLE → "toggle"`, `SITE → "site"`, `SITE_FX → "site_fx"` (hằng `SCOPE_ATTR` trong `lib/seasonal-theme.ts`, dùng chung với script `<head>`).

### 2.2 `GET /api/seasonal-themes`

- **200:** `{ data: { themes: PublicSeasonalTheme[] } }`, `Cache-Control: public, max-age=60` (`PUBLIC_CACHE`, `sendJson`).
- Trả **mọi** chủ đề trong danh mục (kể cả `OFF`), sắp theo `priority`. Dòng DB có `theme_id` không còn trong danh mục → bỏ qua (AC-04.3).
- **Không** trả tên, `version`, người / lúc sửa (BR-06). Response giống nhau cho mọi người → cache an toàn.
- Lỗi: chỉ 500 → web dùng `DEFAULT_SEASONS`.
- Web gặp `scope` lạ: Zod phía web bỏ phần tử đó; không còn gì thì dùng mặc định.

### 2.3 `GET /api/admin/seasonal-themes`

- **200:**
  ```ts
  { data: { themes: Array<PublicSeasonalTheme & {
      name: string;                       // "Noel"
      defaults: { start: MonthDay; end: MonthDay; mode: SeasonMode; scope: SeasonScope };
      version: number;                    // 0 = chưa có dòng trong DB (đang dùng mặc định)
      updatedAt: string | null;           // ISO UTC; web hiện dd/MM/yyyy HH:mm giờ VN
      updatedBy: { id: number; name: string } | null;
  }> } }
  ```
- Danh sách rỗng chỉ khi danh mục rỗng → "Chưa có chủ đề nào".
- Dòng trạng thái tính ở trình duyệt, cùng hàm với script `<head>` (BR-02).

### 2.4 `PUT /api/admin/seasonal-themes/:themeId`

- **Params:** `themeId` regex `^[a-z-]{1,32}$` (BR-01). Không có trong danh mục → 404.
- **Body (`updateSeasonalThemeSchema`, `z.strictObject`):**
  - `mode`: `z.enum(["AUTO", "ON", "OFF"])`, "Chế độ không hợp lệ"
  - `scope`: `z.enum(["TOGGLE", "SITE", "SITE_FX"])`, "Mức độ không hợp lệ"
  - `start`, `end`: `z.strictObject({ month: z.number().int().min(1).max(12), day: z.number().int().min(1).max(31) })`, không `coerce`
  - `version`: `z.number().int().min(0)`
  - `superRefine`: ngày có thật trong năm thường (`29/02` sai) → "Ngày không hợp lệ"; độ dài tính cả hai đầu (vắt năm: `365 − s + e + 1`) 1–62 (`SEASON_MAX_DAYS`) → "Khoảng hiện chủ đề tối đa 62 ngày" ở `end`. Kiểm cả khi `mode` là `ON` / `OFF`.
  - Trường lạ → 400.
- **Service `updateTheme(themeId, body, userId)`** (không cần transaction, mỗi nhánh 1 câu ghi có điều kiện, ADR-0009):
  1. Không trong danh mục → 404 `SEASONAL_THEME_NOT_FOUND`.
  2. `version === 0` → `create({ ..., version: 1, updatedById })`; `P2002` → 409 `SEASONAL_THEME_CHANGED`.
  3. `version > 0` → `updateMany({ where: { themeId, version }, data: { ..., version: { increment: 1 }, updatedById } })`; `count === 0` → 409 `SEASONAL_THEME_CHANGED`.
  4. Đọc lại dòng (kèm `updatedBy.name`), trả cùng dạng phần tử 2.3.
- **200:** `{ data: { theme: AdminSeasonalTheme } }`. Không log body.
- **Kiểm biên `scope`:** `"SITE_FX"` nhận; `"site_fx"`, `"FX"`, `""`, `null`, số → 400 "Mức độ không hợp lệ".

### 2.5 Mã lỗi

| HTTP | `error.code` | Khi nào | Thông báo hiển thị |
| --- | --- | --- | --- |
| 400 | `BAD_REQUEST` | Body / params sai | Theo trường: "Ngày không hợp lệ", "Khoảng hiện chủ đề tối đa 62 ngày", "Chế độ không hợp lệ", "Mức độ không hợp lệ" |
| 401 | `UNAUTHORIZED` / `SESSION_EXPIRED` | Chưa đăng nhập / hết phiên | Như các trang khác (chuyển `/login`) |
| 403 | `FORBIDDEN` | Khách hàng / Nhân viên | "Bạn không có quyền thực hiện thao tác này" |
| 403 | `DEMO_ACCOUNT_READONLY` | Quản lý demo bấm Lưu (Q6) | "Tài khoản demo không được thực hiện thao tác này" |
| 404 | `SEASONAL_THEME_NOT_FOUND` | Mã chủ đề không trong danh mục | "Chủ đề không còn được hỗ trợ, vui lòng tải lại" |
| 409 | `SEASONAL_THEME_CHANGED` | `version` lệch (Q7) | "Cấu hình vừa được người khác thay đổi, vui lòng tải lại" |
| 429 | `TOO_MANY_REQUESTS` | Vượt mức chung | "Bạn thao tác quá nhiều lần, vui lòng thử lại sau" |

### 2.6 Luồng lưu cấu hình

```mermaid
sequenceDiagram
    participant C as Trình duyệt Quản lý
    participant A as API
    participant D as MySQL
    C->>A: PUT /api/admin/seasonal-themes/noel { mode, scope, start, end, version }
    A->>A: requireAuth, requireRole(ADMIN)
    alt Không phải Quản lý
        A-->>C: 403 FORBIDDEN
    end
    A->>A: demoGuard
    alt Tài khoản demo
        A-->>C: 403 DEMO_ACCOUNT_READONLY
    end
    A->>A: validate (scope TOGGLE/SITE/SITE_FX, ngày có thật, 1–62 ngày)
    alt Dữ liệu sai
        A-->>C: 400 BAD_REQUEST (lỗi theo trường)
    end
    alt version = 0
        A->>D: INSERT seasonal_themes (version = 1)
        alt Trùng khoá chính (P2002)
            A-->>C: 409 SEASONAL_THEME_CHANGED
        end
    else version > 0
        A->>D: UPDATE ... SET ..., version = version + 1 WHERE theme_id = ? AND version = ?
        alt 0 dòng bị đổi
            A-->>C: 409 SEASONAL_THEME_CHANGED
        end
    end
    A->>D: SELECT dòng + users.name
    A-->>C: 200 { data: { theme } }
    C->>C: Cập nhật cache TanStack Query, áp cấu hình mới cho tab hiện tại (TQ-5)
```

### 2.7 Luồng hiển thị cho người xem (không nháy, trang vẫn ISR)

```mermaid
sequenceDiagram
    participant B as Trình duyệt
    participant N as Server Next (ISR / data cache)
    participant A as API
    participant D as MySQL
    B->>N: GET /venues/san-abc
    alt HTML ISR còn hạn
        N-->>B: HTML có sẵn (đã nhúng JSON cấu hình)
    else Hết hạn / render lần đầu
        N->>N: root layout: getSeasonConfig() (data cache 60 s, tag seasonal-themes)
        opt Data cache hết hạn
            N->>A: GET /api/seasonal-themes (khoá nội bộ, timeout 3 s)
            A->>D: SELECT seasonal_themes
            A-->>N: 200 { themes } / lỗi
        end
        N->>N: Zod parse; lỗi / timeout / sai dạng → DEFAULT_SEASONS
        N-->>B: HTML: JSON #sfc-seasons + script khởi tạo
    end
    B->>B: Script head: xem trước (sessionStorage) → không có thì JSON + giờ VN
    alt Có chủ đề hiện
        B->>B: html[data-season=noel][data-season-scope=...][data-season-area=public|back]
        Note over B: globals.css: màu, mũ Rái Cá, pill hiện ngay (không nháy)
        opt scope = site hoặc site_fx
            B->>N: <link href=/themes/noel.css?v=BUILD blocking=render> (cache 1 năm)
        end
    end
    B->>B: Vẽ lần đầu (Firefox lần đầu: mũ logo / dây đèn / viền kẹo gậy có thể trễ 1 nhịp)
    opt site_fx + html.dark + area=public + không reduced-motion
        B->>N: import() chunk tuyết (sau hydrate)
        B->>B: Lớp tuyết fixed, pointer-events none, dừng khi tab ẩn
    end
```

## 3. Database

- **Enum mới:** `SeasonalThemeMode { AUTO ON OFF }`, `SeasonalThemeScope { TOGGLE SITE SITE_FX }`.
- **Model mới:**

```prisma
// Chủ đề theo mùa (seasonal-themes, ADR-0025): danh mục chủ đề nằm trong code
// (modules/seasonal-themes/seasonal-themes.catalog.ts); bảng này chỉ lưu phần Quản lý ghi đè,
// tối đa 1 dòng / chủ đề. Không có dòng = dùng mặc định trong danh mục. Ngày/tháng theo lịch VN,
// không có năm; end < start = vắt qua năm mới.
enum SeasonalThemeScope {
  TOGGLE  // Chỉ nút gạt
  SITE    // Cả trang: nút gạt + màu nhấn + mũ logo + dây đèn + pill / viền kẹo gậy + Rái Cá đội mũ
  SITE_FX // Cả trang + màu đậm + tuyết toàn trang (chỉ giao diện tối, khu khách) + confetti
}

model SeasonalTheme {
  themeId     String             @id @map("theme_id") @db.VarChar(32) // a-z và "-" (BR-01)
  mode        SeasonalThemeMode  @default(AUTO)
  scope       SeasonalThemeScope @default(TOGGLE)
  startMonth  Int                @map("start_month") @db.UnsignedTinyInt
  startDay    Int                @map("start_day") @db.UnsignedTinyInt
  endMonth    Int                @map("end_month") @db.UnsignedTinyInt
  endDay      Int                @map("end_day") @db.UnsignedTinyInt
  version     Int                @default(1) // khoá lạc quan, +1 mỗi lần lưu (Q7)
  updatedById Int?               @map("updated_by_id")
  updatedBy   User?              @relation("SeasonalThemeEditor", fields: [updatedById], references: [id], onDelete: SetNull)
  createdAt   DateTime           @default(now()) @map("created_at") @db.DateTime(3)
  updatedAt   DateTime           @updatedAt @map("updated_at") @db.DateTime(3)

  @@map("seasonal_themes")
}
```

- **`User`** thêm quan hệ ngược `seasonalThemeEdits SeasonalTheme[] @relation("SeasonalThemeEditor")` (không thêm cột).
- **Index:** khoá chính `theme_id`; MySQL tự tạo index cho FK `updated_by_id`.
- Không lưu lịch sử (Q5), không seed (Q10). Chưa có migration nào của chức năng trên main → `SITE_FX` có ngay trong migration đầu.
- Ghi chú khoá: INSERT / UPDATE có FK tới `users` lấy khoá S trên dòng Quản lý; không giữ khoá khác (ADR-0009).
- **Tên migration:** `seasonal_themes`

```mermaid
erDiagram
    users ||--o{ seasonal_themes : "sửa gần nhất"
    users {
        int id PK
        varchar email
        varchar name
        enum role
    }
    seasonal_themes {
        varchar theme_id PK "noel, tet (a-z, -)"
        enum mode "AUTO | ON | OFF"
        enum scope "TOGGLE | SITE | SITE_FX"
        tinyint start_month
        tinyint start_day
        tinyint end_month
        tinyint end_day
        int version
        int updated_by_id FK "NULL được"
        datetime created_at
        datetime updated_at
    }
```

## 4. Frontend

### 4.1 Màn hình

| Màn hình | Đường dẫn | Server / Client | API dùng | Ghi chú | 5 màn hình chính (Figma) |
| --- | --- | --- | --- | --- | --- |
| Cài đặt – Chủ đề theo mùa | `/admin/settings` (Q1) | Trang trong layout `/admin` (`force-dynamic`, `noindex`); form là Client | `GET`, `PUT /api/admin/seasonal-themes` | 4 trạng thái; 375px; mục "Cài đặt" trong `nav-items.ts` + breadcrumb | Không – Figma bỏ qua, theo `ui-design.md` mục 1 |
| Thanh "Đang xem trước" | mọi trang | Client nhỏ trong root layout | không | Chỉ hiện khi `html[data-season-preview]` | Không |
| Trang trí header, footer, Hero, `SearchForm`, thẻ / ảnh bìa cụm sân, bộ lọc và trạng thái rỗng `/venues`, thẻ Chi phí và thẻ thành công `/booking/new`, đầu trang `/account`, thanh bên `/admin`, Rái Cá, màu đậm, tuyết | mọi trang | CSS theo thuộc tính `<html>`; tuyết toàn trang là Client tải lười | không (JSON nhúng) | Không đổi bố cục `/`, `/venues/[slug]`, `/admin`, `/admin/tasks` | Không |
| Confetti đặt sân thành công | `/booking/new` (bước thành công) | Client tải lười | không | `BookingSuccess`, `RecurringSuccess` | Không |

### 4.2 Cấu trúc code (danh sách file đụng tới)

**web/**

| File | Nội dung |
| --- | --- |
| `src/app/globals.css` | **Khối `/* season:noel:start */ … /* season:noel:end */` ≤ 2 KB (BR-09a):** (1) `--season-accent`, `--season-accent-soft`, `--season-gold` dưới `html[data-season="noel"]` + bản `.dark`; (2) màu đậm `site_fx` sáng / tối (mục 4.4); (3) keyframes `season-bulb`, `season-snowfall`; (4) luật hiện / ẩn phần có sẵn trong DOM: `[data-season-part="noel"]` (mũ / khăn / hộp quà Rái Cá, pill Hero) mặc định `display:none`, hiện khi `html[data-season="noel"]:is([data-season-scope="site"],[data-season-scope="site_fx"])`; ngược lại `[data-season-part="off"]` (quả bóng của Rái Cá) bị ẩn khi đó; (4b) **luật bố cục**: `[data-season-slot="venue-grid"]` thêm `padding-top` ≈ 12px và `row-gap` ≥ 24px trong mùa (để mũ chồi lên không đè thẻ hàng trên) – phải nằm ở đây, không ở `noel.css`, để Firefox không dịch bố cục khi `noel.css` tới trễ; (5) `prefers-reduced-motion: reduce` chỉ áp cho trang trí Noel (`.tt-root *`, `[data-season-slot]::before/::after`, `[data-season-snow] *`), không tắt animation của phần còn lại của trang. Chỉ mã hex |
| `src/lib/seasonal-theme.ts` (mở rộng) | Kiểu 3 scope, `SCOPE_ATTR`, `SeasonConfig`, `SEASON_CATALOG_WEB`, `DEFAULT_SEASONS` (AUTO, TOGGLE, ưu tiên 1), `resolveSeason`, `isValidMonthDay`, `seasonLength`, `overlapDays`, `themeStatus`, `seasonArea(pathname)` (`/admin*`, `/staff*` → `"back"`, còn lại `"public"`), `SNOW_MAX = { desktop: 50, mobile: 25 }`, `SNOW_MOBILE_QUERY = "(max-width: 640px)"`, `CONFETTI_SEEN_PREFIX = "sfc-confetti:"`, `shouldFireConfetti`. So khớp ngày theo cặp (tháng, ngày) giờ VN, **bao gồm** ngày kết thúc; năm nhuận: 29/02 không thuộc 01/02–28/02 (nằm sau 28/02) |
| `src/lib/season-init.ts` | `SEASON_PREVIEW_KEY`, `SEASON_CONFIG_ELEMENT_ID`, `SEASON_INIT_SCRIPT` (chuỗi cố định, try/catch như `THEME_INIT_SCRIPT`): preview → JSON → mặc định; gắn `data-season`, `data-season-scope`, `data-season-preview`, `data-season-area` (theo `location.pathname`, cùng quy tắc `seasonArea`); `site` / `site_fx` → chèn đúng 1 `<link … blocking="render">` tới `/themes/<id>.css?v=<BUILD_ID>` |
| `src/lib/theme.ts` | Không đổi logic; `SEASON_INIT_SCRIPT` đặt **sau** `THEME_INIT_SCRIPT` (lớp `.dark` có trước) |
| `src/features/seasonal-themes/server.ts` | `getSeasonConfig()` (`server-only`, `cache`): `publicApiGet(..., { revalidate: 60, forwardClientIp: false, tags: ["seasonal-themes"], signal: AbortSignal.timeout(3000) })` (thêm `signal` cho `publicApiGet`), Zod từng phần tử; mọi lỗi → `DEFAULT_SEASONS` |
| `src/app/layout.tsx` | `async`; `<head>`: JSON `#sfc-seasons` (thay `<` bằng `\u003c`) + `SEASON_INIT_SCRIPT`. `<body>`: `<SeasonPreviewBar />`, `<SeasonEffects />` |
| `src/components/theme/season-runtime.ts` | Client: `readEmbeddedSeasons`, `applySeason`, `startPreview`, `stopPreview` (không tải lại trang), `applySavedConfig` (TQ-5), `useSeasonAttrs()` (`useSyncExternalStore` + MutationObserver trên `<html>`, server snapshot rỗng) |
| `src/components/theme/season-effects.tsx` | Cổng nhỏ (bundle chung): đồng bộ `data-season-area` khi `usePathname()` đổi; điều kiện tuyết toàn trang (4 điều kiện) = scope `site_fx` **và** `html.dark` đã quy đổi (`useResolvedTheme() === "dark"`; chế độ "Theo hệ thống" dùng kết quả quy đổi, không đọc `prefers-color-scheme` riêng) **và** area `public` **và** không `prefers-reduced-motion` → render `SeasonSnow` qua `next/dynamic(..., { ssr: false })`; điều kiện đổi thì gắn / gỡ, không tải lại trang |
| `src/components/theme/season-snow.tsx` | Lớp tuyết toàn trang (mục 4.5); chunk riêng |
| `src/components/theme/theme-toggle.tsx` + `.css` | Bỏ tính mùa trong React; CSS theo `html:not([data-season="noel"]) .tt-noel` |
| `src/components/theme/season-preview-bar.tsx` | Thanh cố định đáy (trên `BottomNav` z-40, dưới toast), `aria-live="polite"` |
| `src/components/layout/site-header.tsx` | Móc `data-season-slot="nav"` (không thêm nút nào) |
| `src/components/brand/logo.tsx` | Móc `data-season-slot="logo"` trên khung `LogoMark` (+ `relative`) |
| `src/components/layout/site-footer.tsx` | Móc `data-season-slot="footer"` (+ `relative`) – cây thông + hộp quà ở góc |
| `src/features/browse/components/venue-card.tsx` | Bọc thẻ trong lớp ngoài `<div class="relative" data-season-slot="venue-card">` (thẻ `article` và khung ảnh đang `overflow-hidden` nên mũ phải ở lớp bọc); khung ảnh thêm `data-season-slot="venue-cover"` cho tuyết đọng góc phải; `VENUE_GRID` dùng thêm `data-season-slot="venue-grid"` ở nơi render lưới (`featured-venues.tsx`, `venue-results.tsx`). Mục 4.8 |
| `src/app/venues/[slug]/page.tsx` (hoặc component ảnh bìa trong `features/venues` / `browse`) | Khung ảnh bìa: `data-season-slot="venue-hero-cover"` – mũ trong góc ảnh + tuyết đọng góc phải |
| `src/features/browse/components/venue-filters.tsx` | Móc `data-season-slot="filters"` (+ `relative`) – tất + kẹo gậy ở góc |
| `src/features/browse/components/venue-results.tsx` | Khối rỗng: `data-season-slot="venues-empty"` – cây thông + hộp quà |
| `src/features/booking/components/price-summary.tsx` (thẻ "Chi phí") | Móc `data-season-slot="cost"` – tất + kẹo gậy ở góc |
| `src/app/account/layout.tsx` | Phần đầu trang: `data-season-slot="account-head"` – tất + kẹo gậy |
| `src/components/layout/admin/admin-shell.tsx`, `admin-nav.tsx` | `aside` thêm `data-season-slot="sidebar"` (+ `relative`): cây thông ở chân thanh bên (chỉ desktop vì `aside` là `lg:flex`); mục `aria-current="page"` trong slot này: nền `--season-accent-soft`, vạch trái `--season-accent` (`box-shadow: inset 3px 0 0`, không đổi kích thước). `/staff` hiện **không có thanh bên** (layout riêng, không dùng `AdminShell`) → không có cây thông ở `/staff`, không tạo thanh bên mới |
| `src/app/page.tsx` (Hero) | `data-season-slot="hero"` trên `<section>` Hero (đã `relative overflow-hidden`): cây thông + hộp quà góc phải, ẩn dưới `lg`. Pill `<span aria-hidden="true" data-season-part="noel" class="absolute …">Mùa Giáng Sinh</span>` (không ghi năm; vị trí tuyệt đối trong khoảng đệm trên của Hero, không đẩy `h1`) |
| `src/features/browse/components/search-form.tsx` | Móc `data-season-slot="search"` trên `<form>` (+ `relative`) cho viền kẹo gậy |
| `src/features/chat-widget/mascot/otter/otter-badge.tsx` (tầng 0), `otter-flat.tsx` (2.5D), `palette.ts` | Mục 4.7: mũ Santa + khăn quàng + hộp quà đỏ nơ vàng (`data-season-part="noel"`), quả bóng gắn `data-season-part="off"`; SVG nội tuyến màu phẳng, **không** `<linearGradient id>` (tránh trùng id khi nhiều Rái Cá cùng trang), màu mới **chỉ** trong `palette.ts` (`santaRed`, `santaTrim`, `scarf`, `giftRed`, `giftBow`). Không import mới, không `localStorage`, không đọc cấu hình mùa – ẩn / hiện hoàn toàn bằng CSS `globals.css`. 3D (`three/`) ngoài phạm vi |
| `src/features/booking/components/booking-success.tsx`, `recurring-success.tsx` | Thẻ thành công: `data-season-slot="success-card"` (+ `relative`) – cây thông + hộp quà mờ ở góc. Khi mount (và không `already`): nếu `html[data-season-scope="site_fx"]`, không reduced-motion và chưa bắn cho đơn / chuỗi này trong tab (mục 4.6) → `import("./season-confetti")` |
| `src/features/booking/components/season-confetti.tsx` | Confetti một lần (mục 4.6); chunk riêng |
| `src/components/layout/admin/nav-items.ts` (+ test) | Mục "Cài đặt" → `/admin/settings` |
| `src/app/admin/settings/page.tsx` | Trang mới, `h1` "Cài đặt", metadata |
| `src/features/seasonal-themes/` | `api.ts`, `hooks.ts`, `schema.ts`, `components/seasonal-theme-settings.tsx`, `components/seasonal-theme-card.tsx` |
| `src/features/auth/hooks.ts` (đăng xuất) | Xoá `SEASON_PREVIEW_KEY` |
| `src/lib/error-messages.ts` | `SEASONAL_THEME_CHANGED`, `SEASONAL_THEME_NOT_FOUND` |
| `src/lib/security-headers.ts` | `/themes/:path*` → `Cache-Control: public, max-age=31536000, immutable` (cả `noel.css` – URL có `?v=<BUILD_ID>` – và ảnh `noel/*.svg` – tên có hậu tố phiên bản, mục 4.8) |
| `public/themes/noel/` | Chép từ `docs/features/seasonal-themes/assets/`: `santa-hat.v1.svg`, `tree-gifts.v1.svg`, `stocking-candy.v1.svg` (đổi nội dung thì tăng `vN`). `noel-otter-gift.svg` chỉ là tham chiếu để vẽ Rái Cá, không chép |
| `public/themes/noel.css` | **Phần nặng (BR-09b)**, ngoài Tailwind, mọi selector bắt đầu bằng `html[data-season="noel"]:is([data-season-scope="site"],[data-season-scope="site_fx"])` (riêng confetti chỉ dùng ở `site_fx`): điểm nhấn `var(--season-accent)` (viền dưới header thay cho gạch chân mục nav đang chọn, viền mảnh, icon); mũ logo `[data-season-slot=logo]::before` (SVG 20×16 data URI, absolute, xoay −16°); dây đèn `[data-season-slot=nav]::after` (14px, absolute, `overflow:hidden`, `repeat-x`, 4 màu theo `ui-design.md`, `animation: season-bulb 2.4s`, phát sáng mạnh hơn dưới `.dark`); viền kẹo gậy `[data-season-slot=search]::before` (3px, absolute ở mép trên, `repeating-linear-gradient`); mọi trang trí tĩnh ở mục 4.8 bằng `::before` / `::after` + `background-image: url(noel/<tên>.vN.svg)`; mục đang chọn thanh bên admin; keyframes `season-confetti`. Không chứa biến màu, không chứa luật ảnh hưởng bố cục |
| `public/sw.js` | Thêm `/themes/` vào `STATIC_PREFIXES` |

**api/**

| File | Nội dung |
| --- | --- |
| `prisma/schema.prisma` + `prisma/migrations/<ts>_seasonal_themes/` | 2 enum, model `SeasonalTheme`, quan hệ ngược `User` |
| `src/modules/seasonal-themes/seasonal-themes.catalog.ts` | Danh mục, `isValidMonthDay`, `seasonLength`, `SEASON_MAX_DAYS`; hướng dẫn "thêm chủ đề 3 bước" ở comment đầu file (TQ-4) |
| `src/modules/seasonal-themes/seasonal-themes.{schema,service,controller,routes}.ts` | Như mục 2 |
| `src/lib/errors.ts` | 2 mã lỗi mới |
| `src/app.ts` | Gắn 2 router |
| `docs/api/*.postman_collection.json`, `docs/api/README.md` | 3 request + bảng endpoint |

### 4.3 Màn hình cài đặt `/admin/settings`

- Bố cục theo `ui-design.md` mục 1 (375px: 1 cột, radio xếp dọc, ô `dd/MM` cao 44px; máy tính: thẻ `max-w-2xl`, radio 3 cột). Mâu thuẫn thì requirements thắng.
- `h1` "Cài đặt"; `h2` "Chủ đề theo mùa". Mỗi chủ đề một thẻ (form riêng):
  - Radio **Chế độ** và **Mức độ** (Chỉ nút gạt / Cả trang / Cả trang + hiệu ứng) – `fieldset` + `legend`. Chọn mức thứ ba → mô tả dưới nhóm (gắn `aria-describedby`) "Gồm Cả trang, thêm màu nhấn đậm và tuyết rơi toàn trang. Người bật giảm chuyển động sẽ không thấy tuyết" (AC-01.9; nội dung chi tiết hơn như "tuyết toàn trang ở giao diện tối" theo câu chữ requirements do BA cập nhật).
  - Ô **Ngày bắt đầu**, **Ngày kết thúc** `dd/MM`; dòng trạng thái theo giờ VN; cảnh báo trùng (AC-04.2); "Sửa gần nhất…" / "Đang dùng mặc định".
  - Nút **Lưu**, **Xem trước** (mức trên form, gồm cả `site_fx`), **Khôi phục mặc định** (chỉ điền form, mức "Chỉ nút gạt").
- 4 trạng thái: skeleton 1 thẻ; lỗi + "Thử lại"; rỗng "Chưa có chủ đề nào"; có dữ liệu.
- Lỗi lưu: 400 → theo trường; 409 → thông báo + "Tải lại"; 403 demo → toast lỗi.
- Thành công: toast "Đã lưu cấu hình chủ đề. Người xem khác thấy thay đổi trong khoảng 5 phút", cập nhật cache, `applySavedConfig`.

### 4.4 Màu đậm `site_fx` trong `globals.css`

Thống nhất bảng token `ui-design.md` mục 3 với danh sách biến:

| Token Antigravity | Sáng | Tối | Quyết định |
| --- | --- | --- | --- |
| `--background` | `#FFFFFF` | `#08120D` | Sáng = giá trị hiện có (không ghi đè). Tối: **ghi đè** (gốc `#0a130e`) – giữ theo design.md đã chốt (bảng `ui-design.md` mới không liệt kê lại) |
| `--foreground` | `#10231A` | `#E8EFE9` | Trùng giá trị hiện có → không ghi đè |
| `--card` | `#FFFFFF` | `#0F1E16` | Sáng không ghi đè. Tối: **ghi đè** (gốc `#101c15`) |
| `--primary` | `#0F6B3A` | `#3FBF7A` | Trùng màu thương hiệu → **không ghi đè** (Q13: nút chính giữ xanh). Kéo theo `--primary-hover`, `--primary-foreground`, `--ring`, `--sidebar-primary*`, `--sidebar-ring` không đổi |
| `--turf` | `#0B532C` | `#0D4427` | **Ghi đè** (nền Hero) – theo design.md đã chốt; `ui-design.md` bản mới ghi "giữ nguyên" là sai, design.md thắng. `--turf-strong` **không** đổi vì đang là màu chữ trạng thái "Trống" ở ô giờ (`slot-cell.tsx`, `start-time-picker.tsx`, `recurring-preview.tsx`, `booking-block.tsx`) |
| `--season-accent` | `#B91C1C` | `#F87171` | Biến mới, có từ mức `site` |
| `--season-accent-soft` | `#FEF2F2` | `#2A1417` | Biến mới, có từ mức `site` (nền pill, nền mục đang chọn thanh bên admin) |
| `--season-accent-soft-fg` | `#991B1B` | `#FCA5A5` | Biến mới: chữ trên nền mềm (pill) |
| `--season-gold` / `--season-gold-soft` | `#92400E` / `#FEF3C7` | `#FCD34D` / `#2B2109` | Biến mới, có từ mức `site` |
| `--season-title` | `#991B1B` | `#FCA5A5` | **Không làm** (chủ dự án bỏ đổi màu tên cụm sân / `h1`) |
| `--season-border`, `--season-sidebar-bg` | | | **Không làm** (thanh bên chỉ đổi mục đang chọn; không đổi viền thẻ) |

- **Không ghi đè `--accent` / `--accent-foreground`** (khác bản nháp trước): bảng Antigravity không đổi chúng, và chúng đang là nền trạng thái ô giờ trống (`slot-cell.tsx`: `bg-accent`), hover lịch tuần (`week-table.tsx`). Đỏ nhấn đi qua `--season-accent*`. Vì `--primary`, `--accent`, `--turf-strong` đều giữ nguyên nên **bỏ cơ chế `--base-*` / `data-season-keep`** của bản trước – không còn vùng trạng thái nào bị đổi màu. Nếu sau này cần ghi đè các biến đó, phải thêm lại cơ chế giữ màu (ghi trong ADR).
- Selector: sáng `html[data-season="noel"][data-season-scope="site_fx"]`; tối `html.dark[data-season="noel"][data-season-scope="site_fx"]`.
- **Không đổi:** `--primary*`, `--ring`, `--sidebar-*`, `--accent*`, `--secondary*`, `--muted*`, `--foreground`, `--popover*`, `--border`, `--input`, `--drop-target`, `--chalk`, `--flag`, `--turf-strong`; màu trạng thái `--destructive`, `--chart-*`, toast `--success-text` / `--error-text`, lớp Tailwind `amber-*` / `red-*` / `emerald-*` (cảnh báo, nhãn đơn, Kanban).

**Kiểm AA tự động** (`web/src/app/globals.season.test.ts`, Vitest đọc `globals.css`):
- Tách `:root`, `.dark`, khối mùa sáng / tối; trộn → bảng màu hiệu lực `site` và `site_fx`, sáng và tối.
- `src/lib/contrast.ts`: `contrastRatio(a, b)` theo WCAG 2.x (unit test: đen / trắng = 21; `#767676` / trắng ≈ 4.54).
- Cặp kiểm, **cả sáng và tối**: `foreground` / `background`, `foreground` / `card`, `card-foreground` / `card`, `muted-foreground` / `background` và `card`, `primary` / `background` (link), `primary-foreground` / `primary`, `turf-strong` / `background` và `accent` (chữ ô giờ), `season-accent` / `background` và `card` ≥ 4.5; `chalk` / `turf` ≥ 4.5; `season-accent-soft-fg` / `season-accent-soft` ≥ 4.5 (chữ pill); `foreground` / `season-accent-soft` ≥ 4.5 (chữ mục đang chọn thanh bên); `season-accent` / `season-accent-soft` ≥ 3 (vạch trái); `season-gold` / `background` ≥ 3; `ring` / `background` ≥ 3.
- Khẳng định thêm: khối mùa không khai báo biến trong danh sách "không đổi" và không có `--season-title` / `--season-sidebar-bg`; khối `season:noel` ≤ 2048 byte (vẫn giữ sau khi thêm luật lưới thẻ và Rái Cá; vượt thì chuyển luật không ảnh hưởng bố cục / không cần chống nháy sang `noel.css`).
- axe e2e ở `/`, `/venues/[slug]`, `/admin/settings` với `SITE_FX`, sáng và tối (FE-16).

### 4.5 Tuyết

**Tuyết toàn trang – CSS + `<span>`, không canvas.** ≤ 50 phần tử, chỉ `transform` / `opacity` trên compositor → không vòng `requestAnimationFrame`, ít JS (TBT), tạm dừng / giảm chuyển động bằng CSS; khớp mẫu Antigravity. Canvas cần vòng vẽ JS mỗi khung hình và tự xử lý DPR / resize.

- **Chỉ khi:** scope `site_fx` **và** `html.dark` **và** area `public` (không `/admin*`, `/staff*`) **và** không reduced-motion (4 điều kiện; tab ẩn thì dừng). `SeasonEffects` theo dõi cả 4 (MutationObserver cho thuộc tính / lớp `dark`, `useResolvedTheme`, `usePathname`, `matchMedia`) → đổi Sáng ↔ Tối, chuyển trang đều gắn / gỡ lớp tuyết không tải lại trang.
- **Không có nút tắt tuyết riêng** (đã bỏ). Nút gạt Sáng / Tối là công tắc dừng chuyển động cho người xem (WCAG 2.2.2 Pause, Stop, Hide): chuyển sang Sáng là tuyết dừng và gỡ ngay; cùng với `prefers-reduced-motion` (ADR-0025).
- **Chế độ sáng không có tuyết ở đâu**, kể cả Hero trang chủ và tuyết đọng góc ảnh.
- "Theo hệ thống": dùng lớp `html.dark` sau khi `THEME_INIT_SCRIPT` / `useResolvedTheme` đã quy đổi; hệ điều hành đổi Sáng ↔ Tối lúc đang xem → lớp `dark` đổi → tuyết gắn / gỡ theo.
- `SeasonSnow`: `<div aria-hidden="true" data-season-snow>` `position:fixed; inset:0; overflow:hidden; pointer-events:none; z-index:30; contain:strict`. z-30 dưới `BottomNav` / chat (z-40), dialog (z-50), toast, skip link (z-100).
- Số bông: `matchMedia(SNOW_MOBILE_QUERY).matches ? 25 : 50` (Q12). Ba tầng chiều sâu theo `ui-design.md` (kích thước / tốc độ / độ mờ khác nhau), 3–6px, `opacity` 0.5–0.8. Biến ngẫu nhiên tạo một lần khi mount. Animation `season-snowfall` (keyframes ở `globals.css`), bông đặt `left:0; top:0` + transform nên không tạo cuộn ngang.
- Dừng khi tab ẩn: `visibilitychange` → `data-paused` → `animation-play-state: paused`.
- CSS dự phòng: `@media (prefers-reduced-motion: reduce) { [data-season-snow] { display:none } }`.

### 4.6 Confetti đặt sân thành công

- Màn hình: bước thành công của `/booking/new` – `features/booking/components/booking-success.tsx` (đơn một lần, render từ `booking-page.tsx`) và `recurring-success.tsx` (đơn định kỳ). Không bắn khi `already` (đơn đã có sẵn). Màn hình thành công hiện **không có mã QR** (QR ở "Đơn của tôi"); confetti vẫn `pointer-events:none` và không che nút.
- `SeasonConfetti`: chunk riêng, chỉ nạp khi `site_fx` và không reduced-motion (sáng và tối). ~24 `<span>` 3 màu Noel trong lớp `fixed inset-0 overflow-hidden pointer-events-none aria-hidden z-30`, keyframes `season-confetti` (`noel.css`), chạy **một lần ~1,8 s** rồi tự gỡ khỏi DOM (`onAnimationEnd` của phần tử cuối + `setTimeout` 2 s dự phòng). Không lặp khi re-render (cờ `useRef`).
- **Mỗi đơn một lần trong tab (Q14):** khoá `sessionStorage` `sfc-confetti:booking:<bookingId>` (đơn một lần) hoặc `sfc-confetti:series:<recurringBookingId>` (chuỗi định kỳ – bắn một lần cho cả chuỗi). Thứ tự: kiểm **mọi** điều kiện trước (`site_fx`, không reduced-motion, không `already`, chưa có khoá); chỉ khi đủ điều kiện mới ghi khoá rồi `import()` – ghi trước `import()` để StrictMode mount hai lần không bắn đôi, nhưng **không** ghi khi không bắn (vd đang mức `site` hoặc giảm chuyển động thì không đánh dấu đơn đó là đã bắn). Tải lại trang / quay lại bước thành công trong cùng tab → không bắn lại; tab mới là phiên mới (chấp nhận). `sessionStorage` lỗi (bị chặn) → không bắn (an toàn hơn bắn lặp). Hàm thuần `shouldFireConfetti(storage, key)` trong `lib/seasonal-theme.ts` để test.

### 4.7 Rái Cá Noel (2D)

- `otter-badge.tsx` (tầng 0, luôn tải) và `otter-flat.tsx` (2.5D, tầng 1), theo `assets/noel-otter-gift.svg`: nhóm `data-season-part="noel"` gồm mũ Santa (gắn vào nhóm đầu nên tự theo `headTilt` / `nod` / `bounce`), khăn quàng đỏ ở cổ, **hộp quà đỏ thắt nơ vàng** đặt trong cùng nhóm `transform: translateY(calc(var(--toss, 0) * -30px))` của quả bóng – giữ nguyên biến `--toss` nên tung hộp quà ở đủ 7 tư thế (`idle`, `thinking`, `talking`, `happy`, `sorry`, `wave`, `point`). Quả bóng gắn `data-season-part="off"` (ẩn trong mùa từ mức `site`). `OtterBadge` không có quả bóng: chỉ thêm mũ + khăn + hộp quà tĩnh nhỏ. Toạ độ trong `viewBox` hiện có (không đổi kích thước nút 56–60px). Màu phẳng, không `id` gradient.
- Ẩn / hiện chỉ bằng CSS trong `globals.css` (hiện từ mức `site`). Tầng 0 **không** thêm import, không đọc cấu hình, không `localStorage` → giữ nguyên các khẳng định của `chat-widget.bundle.test.ts` (TC-155..157, TC-110, TC-172: màu cứng chỉ trong `palette.ts`). Tăng thêm vài trăm byte SVG cho tầng 0 quanh năm – chấp nhận như TQ-7.
- `OtterModel` 3D (`mascot/otter/three/`) ngoài phạm vi: trong mùa vẫn hiện bản thường.

### 4.8 Trang trí tĩnh theo màn hình (mức `site` trở lên, sáng và tối)

Quy tắc chung: chỉ `::before` / `::after` (hoặc phần tử có sẵn `aria-hidden`), `pointer-events:none`, `position:absolute` trong khung có `relative`, không đổi kích thước hộp (CLS 0), `background-image` tới `public/themes/noel/*.vN.svg` (chỉ trong `noel.css`). Ở 375px không tràn ngang.

| Chỗ | Móc | Ảnh / hiệu ứng | Ghi chú |
| --- | --- | --- | --- |
| Hero `/` | `hero` | `tree-gifts` góc phải dưới | Ẩn dưới `lg` |
| Rỗng `/venues` | `venues-empty` | `tree-gifts` nhỏ phía trên chữ hướng dẫn | Không che nút "Xoá bộ lọc" |
| Thẻ thành công `/booking/new` | `success-card` | `tree-gifts` mờ (`opacity` ~0.25) góc phải | Không che nút / chữ |
| Footer | `footer` | `tree-gifts` nhỏ ở góc | |
| Thanh bên `/admin` | `sidebar` | `tree-gifts` ở chân `aside` | Chỉ desktop; `/staff` không có thanh bên |
| Bộ lọc `/venues` | `filters` | `stocking-candy` góc trên phải | Chỉ ở `aside` bộ lọc trên desktop; hộp lọc dạng sheet trên mobile không có trang trí |
| Thẻ "Chi phí" `/booking/new` | `cost` | `stocking-candy` góc trên phải | Không che giá |
| Đầu trang `/account` | `account-head` | `stocking-candy` nhỏ | |
| Thẻ cụm sân `/`, `/venues` | `venue-card` (lớp bọc) | `santa-hat` ~28–32px ở góc trên trái, xoay −15° đến −20°, chồi lên ≤ 16px, lệch trái ≤ 6px – **tràn ra ngoài viền thẻ** như đang đội mũ | Lưới `venue-grid` có `padding-top` + `row-gap` trong mùa; đi theo thẻ khi hover; khi `:focus-within` mũ hạ ra sau thẻ để vòng focus hiện đủ |
| Ảnh bìa `/venues/[slug]` | `venue-hero-cover` | `santa-hat` **trong** góc trên trái ảnh | Không tràn (khung ảnh `overflow-hidden`) |
| Ảnh thẻ + ảnh bìa | `venue-cover`, `venue-hero-cover` | Tuyết đọng **tĩnh** góc phải trên (CSS `radial-gradient` trắng, không ảnh, không animation) | Chỉ `html.dark[data-season-area="public"]`, từ mức `site`. **Không** ẩn khi `prefers-reduced-motion` (hình tĩnh, Q23) – không đặt trong `@media (prefers-reduced-motion)` nào |
| Thanh bên `/admin` | `sidebar` `[aria-current=page]` | Nền `--season-accent-soft`, vạch trái `--season-accent` | Không đổi màu chữ / icon; không đổi nền thanh bên |

**Không làm:** ribbon chữ trên thẻ, đổi màu tên cụm sân / `h1` (`--season-title`), nền thanh bên (`--season-sidebar-bg`), viền thẻ `--season-border`, tuyết ở `/admin`, `/staff`, tuyết ở chế độ sáng, `OtterModel` 3D, năm trong pill.

## 5. Rủi ro và cách xử lý

| Rủi ro | Cách xử lý |
| --- | --- |
| Root layout đọc dữ liệu làm hỏng ISR | Chỉ `fetch` có `next.revalidate`; kiểm `next build`: `/venues/[slug]` vẫn ISR; trang tĩnh thành ISR 60 s (TQ-2) |
| CI build không có API | `getSeasonConfig` không ném: timeout 3 s, lỗi → mặc định |
| Độ trễ sau khi Lưu | Tệ nhất ≈ 6 phút ở `/venues/[slug]` (TQ-1); trang động ≤ 60 s |
| `force-dynamic` bỏ qua data cache | Test: render 2 lần, API nhận 1 request; không đạt thì `unstable_cache` |
| Chèn mã qua JSON nhúng | Zod ở API và web; thay `<` → `\u003c`; script cố định |
| Firefox không hỗ trợ `blocking="render"` | Chỉ phần trong `noel.css` (mũ logo, dây đèn, viền kẹo gậy, gạch chân nhấn) có thể trễ 1 nhịp ở lần đầu; màu, mũ Rái Cá, pill ở `globals.css` không nháy. Trang trí là `::before/::after` tuyệt đối → không đổi bố cục |
| `globals.css` phình quanh năm | Khối `season:noel` ≤ 2 KB có test |
| **Bundle tầng 0 chat widget** | Mũ / khăn / hộp quà là SVG tĩnh màu phẳng + CSS, không import mới; chạy `chat-widget.bundle.test.ts` không sửa khẳng định; thêm test: `otter-badge.tsx` không import `seasonal-theme` / `season-*`, màu mới chỉ ở `palette.ts`; `otter-flat.test.tsx` có nhóm `data-season-part="noel"` |
| **Lighthouse trang chủ với `SITE_FX`** (Hero là vùng LCP) | Không có tuyết trong Hero; pill và viền là `absolute` / pseudo; tuyết toàn trang tải sau hydrate (không chặn LCP / TBT). Đo `/` và `/venues/[slug]` ở `SITE` và `SITE_FX`, cả sáng (mặc định Lighthouse) và tối (`--emulated-prefers-color-scheme` hoặc đặt `localStorage` theme trước khi đo) |
| Màu đậm đổi màu trạng thái | Chỉ ghi đè `--background` / `--card` (tối) và `--turf`; test khối mùa không chứa biến "không đổi"; test AA gồm `turf-strong` trên nền mới |
| Tuyết chặn click / cuộn ngang / CLS | `pointer-events:none`, `fixed` + `overflow:hidden` + `contain:strict`, chỉ transform; e2e 375px |
| Tuyết làm phân tâm ở khu làm việc | Không tuyết toàn trang ở `/admin*`, `/staff*` (`data-season-area`), cập nhật khi chuyển trang phía client |
| Người xem không tắt được tuyết riêng | Nút gạt Sáng / Tối là công tắc dừng (WCAG 2.2.2): sang Sáng là gỡ tuyết ngay; cộng `prefers-reduced-motion`. Tuyết chỉ trang trí, không mang thông tin |
| Confetti che nội dung / lặp | `pointer-events:none`, tự gỡ sau ~1,8 s, mỗi đơn / chuỗi một lần trong tab (`sessionStorage`), không khi `already`, không khi reduced-motion |
| Mũ Santa tràn viền thẻ cụm sân gây cuộn ngang / đè thẻ khác / che focus ring | Mũ ở lớp bọc ngoài thẻ, `::before` absolute, nghiêng 15–20°, chồi lên ≤ 16px, lệch trái ≤ 6px (vùng đệm 16px của khung trang ở 375px hấp thụ); lưới thẻ thêm `padding-top` + `row-gap` trong mùa (ở `globals.css`); mũ nằm trước thẻ lúc bình thường và **hạ ra sau thẻ khi `:focus-within`** (để vòng focus vẽ ngoài viền thẻ hiện đủ, không bị mũ phủ góc trên trái) và đi theo thẻ khi hover (`[data-season-slot=venue-card]:hover::before` dùng cùng `translate` −0.5 và `transition` với thẻ, tắt khi `motion-reduce`). E2E 375px + ảnh chụp focus bàn phím |
| Khoảng đệm lưới làm dịch bố cục (CLS) | Luật bố cục nằm trong `globals.css` (có trước lần vẽ đầu, mọi trình duyệt); xem trước / `applySavedConfig` đổi bố cục chỉ trên tab Quản lý (chấp nhận, do người dùng chủ động) |
| Ảnh trang trí tải ngoài mùa | Ảnh chỉ được tham chiếu bằng `background-image` trong `noel.css` (không `<img>` trong HTML) → ngoài mùa hoặc mức `toggle` không tải `noel.css` nên 0 request; e2e kiểm Network |
| Trùng `id` gradient khi SVG lặp nhiều lần | Ảnh dùng làm `background-image` (mỗi lần là tài liệu riêng) → không trùng; Rái Cá inline dùng màu phẳng, không `id` |
| Đổi ảnh nhưng trình duyệt giữ bản cũ (cache 1 năm) | Tên file có hậu tố `.vN.svg`; test: mọi `url(...)` trong `noel.css` trỏ tới file có thật trong `public/themes/noel/` |
| Lớp nổi đè nhau | Tuyết, confetti z-30 dưới mọi lớp nổi (z-40, z-50, toast, z-100) |
| Hydration lệch | `<html suppressHydrationWarning>`; `SeasonEffects`, `SeasonPreviewBar` trả `null` ở server; e2e không có cảnh báo hydration |
| Múi giờ / biên ngày | `vnMonthDay` (UTC+7), test 30/11 23:59, 01/12 00:00, 06/01 23:59, 07/01 00:00 |
| Hai Quản lý lưu cùng lúc | `version` + câu ghi có điều kiện; test 2 PUT song song |
| Phân quyền / demo | `requireRole(ADMIN)`; `demoGuard` trước `validate`; xem trước không gọi API |
| Danh mục 2 nơi lệch nhau | Web bỏ mã / scope lạ; API 404; hướng dẫn 3 bước (TQ-4) |

## 6. Danh sách task

### Backend
- [ ] **BE-1** Prisma: enum `SeasonalThemeMode`, `SeasonalThemeScope { TOGGLE SITE SITE_FX }`, model, quan hệ ngược `User`; migration `seasonal_themes`; `prisma generate`.
- [ ] **BE-2** `seasonal-themes.catalog.ts` + unit test ngày (31/02, 29/02, 00/12, 13/01 sai; 15/12 → 06/01 = 23; 01/12 → 31/01 = 62 đúng; 01/12 → 01/02 = 63 sai; start = end = 1).
- [ ] **BE-3** `seasonal-themes.schema.ts` + test (gồm biên `scope`, mục 2.4).
- [ ] **BE-4** Service `listPublic`, `listAdmin`, `updateTheme`; 2 mã lỗi.
- [ ] **BE-5** Routes + controller, `demoGuard` trên PUT, `unmatched`; gắn `app.ts`.
- [ ] **BE-6** Test tích hợp: GET công khai (không cookie, không `updatedBy` / `version`, header cache, bỏ dòng lạ); GET admin 401 / 403 / 200 `version: 0`; PUT tạo, sửa, lưu `SITE_FX` rồi GET công khai trả `SITE_FX`, 400, 404, 403 demo, 409 (version cũ; và **`version: 0` khi đã có dòng** → 409), **2 PUT song song → đúng 1 thành công**.
- [ ] **BE-7** Postman (3 request, ví dụ `scope: "SITE_FX"`) + `docs/api/README.md`.

### Frontend
Mọi task giao diện: **theo `ui-design.md` (bản chính lớp trang trí) và `noel-prototype.html` (tham khảo); mâu thuẫn thì requirements thắng.**

- [ ] **FE-1** `lib/seasonal-theme.ts`: kiểu 3 scope, `SCOPE_ATTR`, `resolveSeason`, `themeStatus`, `overlapDays`, kiểm ngày, `seasonArea`, hằng tuyết. Test biên AC-02.5, ON thắng AUTO, ưu tiên, OFF, mã / scope lạ, vắt năm, `seasonArea`, ngày kết thúc được tính (28/02 23:59 thuộc 01/02–28/02), năm nhuận 29/02 **không** thuộc 01/02–28/02.
- [ ] **FE-2** `lib/season-init.ts` + test chuỗi với `document` / `sessionStorage` giả: JSON hỏng, preview hỏng, mã lạ; `toggle` không `<link>`; `site` / `site_fx` đúng 1 `<link>`; `data-season-area` theo đường dẫn; `sessionStorage` ném lỗi không làm hỏng script.
- [ ] **FE-3** `features/seasonal-themes/server.ts` + `signal` cho `publicApiGet`; test 4 nhánh lỗi + scope lạ.
- [ ] **FE-4** `app/layout.tsx`; `next build` giữ `/venues/[slug]` ISR.
- [ ] **FE-5** Nút gạt theo `html[data-season]`; cập nhật `theme-toggle.test.tsx`.
- [ ] **FE-6** **Màu đậm + kiểm AA:** khối `season:noel` (`--season-*`, ghi đè tối `--background` / `--card`, `--turf`, keyframes, luật `data-season-part`, reduced-motion); `lib/contrast.ts` + `globals.season.test.ts` (mục 4.4).
- [ ] **FE-7** `public/themes/noel.css` (nhấn, mũ logo, dây đèn) + móc `data-season-slot` ở `site-header.tsx` / `logo.tsx` + header cache `/themes/*` + `sw.js`. Kiểm 375px.
- [ ] **FE-8** **Tuyết toàn trang:** `season-effects.tsx` + `season-snow.tsx` (mục 4.5). Test: xem kế hoạch 6.1.
- [ ] ~~**FE-9** Nút tắt tuyết~~ – **đã bỏ** (chủ dự án chốt 2026-12-11; nút Sáng / Tối là công tắc dừng). Giữ số để không đổi tham chiếu.
- [ ] **FE-10** **Pill Hero + viền kẹo gậy:** `app/page.tsx`, `search-form.tsx`, phần tương ứng trong `noel.css`. Kiểm 375px: pill không đè `h1`, không cuộn ngang.
- [ ] **FE-11** **Rái Cá Noel 2D:** `otter-badge.tsx`, `otter-flat.tsx`, `palette.ts` (mục 4.7: mũ, khăn, hộp quà thay quả bóng, giữ `--toss`); cập nhật `otter-flat.test.tsx` (7 tư thế vẫn có nhịp `--toss`); chạy `chat-widget.bundle.test.ts`, thêm khẳng định tầng 0 không import mã mùa.
- [ ] **FE-12** **Confetti:** `season-confetti.tsx` + nạp từ `booking-success.tsx` / `recurring-success.tsx` (mục 4.6), gồm nhớ đã bắn theo `sessionStorage`. Test: mục 6.1.
- [ ] **FE-13** `season-runtime.ts` + `SeasonPreviewBar` + xoá preview khi đăng xuất. Test: bật / tắt xem trước 3 mức không tải lại trang, xem trước `site_fx` ở chế độ tối bật tuyết.
- [ ] **FE-14** Màn hình `/admin/settings` (mục 4.3) + `nav-items.ts` + breadcrumb. Test component: lỗi trường, 409, 403 demo, cảnh báo trùng, dòng trạng thái, mô tả mức thứ ba, "Khôi phục mặc định".
- [ ] **FE-15** Kiểm tay theo checklist `ui-design.md` mục 5 (Sáng ↔ Tối không tải lại, `/admin` và `/staff` không tuyết, reduced-motion dừng mọi animation).
- [ ] **FE-17** **Ảnh trang trí:** chép SVG sang `public/themes/noel/*.v1.svg`; test mọi `url()` trong `noel.css` trỏ tới file có thật; header cache.
- [ ] **FE-18** **Mũ Santa thẻ cụm sân + ảnh bìa + tuyết đọng góc:** lớp bọc `venue-card`, móc `venue-cover` / `venue-hero-cover` / `venue-grid` ở `venue-card.tsx`, `featured-venues.tsx`, `venue-results.tsx`, trang `/venues/[slug]`; luật lưới trong `globals.css`, phần hình trong `noel.css` (mục 4.8). Kiểm 375px, focus bàn phím, hover.
- [ ] **FE-19** **Cây thông + tất trang trí:** móc `hero`, `venues-empty`, `success-card`, `footer`, `sidebar`, `filters`, `cost`, `account-head` (mục 4.8).
- [ ] **FE-20** **Thanh bên `/admin` mục đang chọn:** luật trong `noel.css` theo `[data-season-slot=sidebar] [aria-current=page]`; test AA cặp `foreground` / `season-accent-soft`.
- [ ] **FE-16** E2E + đo (mục 6.1) + Lighthouse `/`, `/venues/[slug]` với `ON` + `SITE` và `ON` + `SITE_FX`, sáng và tối (≥ 90 cả 4 hạng mục), ghi `docs/lighthouse.md`.

### 6.1 Kế hoạch test (bổ sung cho các task trên)

| Mức | Test |
| --- | --- |
| Unit `season-effects.test.tsx` (jsdom, mock `import("./season-snow")` đếm lần nạp) | Không nạp khi: `toggle`, `site`, ngoài mùa, `site_fx` + sáng, `site_fx` + tối + `/admin/x` hoặc `/staff`, `site_fx` + tối + reduced-motion. Nạp khi `site_fx` + tối + `/` : 50 bông, 25 khi `(max-width: 640px)`. Đổi lớp `dark` → gỡ; đổi đường dẫn sang `/admin` → gỡ |
| Unit `season-snow.test.tsx` | `aria-hidden`, `pointer-events:none`, `position:fixed`; `document.hidden` → `data-paused`, quay lại → bỏ |
| Unit `globals.season.test.ts` / `noel.css` | `noel.css` không có luật tuyết / `season-snowfall` nào (không tuyết Hero); `season-snowfall` chỉ được dùng trong `season-snow` |
| Unit `season-confetti.test.tsx` | Render ~24 bông, tự gỡ sau 2 s (fake timers); `booking-success` / `recurring-success` không nạp khi `already`, khi không `site_fx`, khi reduced-motion; không nạp lại khi re-render; `shouldFireConfetti`: lần 1 true và ghi khoá, lần 2 (cùng id) false, id khác true, chuỗi định kỳ dùng khoá `series:<id>`, `sessionStorage` ném lỗi → false |
| Unit chat widget | `otter-flat.test.tsx` có `g[data-season-part="noel"]`; `chat-widget.bundle.test.ts` pass, thêm khẳng định tầng 0 không import mã mùa |
| Unit `noel-assets.test.ts` | Mọi `url(...)` trong `noel.css` trỏ tới file có thật trong `public/themes/noel/`, tên có `.vN.svg`; không file nào trong `src/` tham chiếu `/themes/noel/` (chỉ `noel.css`) |
| Unit `globals.season.test.ts` (bố cục) | Luật `venue-grid` (padding / row-gap) nằm trong khối `season:noel` của `globals.css`; `noel.css` không có `padding`, `margin`, `gap`, `width`, `height` trên phần tử thật (chỉ trên `::before/::after`) |
| Unit `venue-card.test.tsx` | Có lớp bọc `data-season-slot="venue-card"` ngoài `article`; khung ảnh có `data-season-slot="venue-cover"`; thẻ vẫn một link, không thêm phần tử đọc được |
| Unit confetti (điều kiện) | Ở mức `site` / reduced-motion / `already` → **không** ghi khoá `sfc-confetti:*`; đủ điều kiện → ghi khoá trước `import()` |
| E2E (Playwright) | 375px: `scrollWidth <= innerWidth` ở `/`, `/venues`, `/venues/[slug]`, `/booking/new`, `/account`, `/admin` (pill, dây đèn, mũ thẻ, tuyết); mũ thẻ không đè thẻ hàng trên, focus bàn phím trên thẻ vẫn thấy đủ vòng focus; ngoài mùa và mức `toggle` không có request `/themes/noel/*`; tuyết đọng góc chỉ ở tối, không ở `/admin`, ở mức `site` đã có, và **vẫn hiện** khi `reducedMotion: "reduce"` (Q23); Rái Cá tầng 0 trong mùa có mũ + hộp quà, ngoài mùa có quả bóng; bấm được nút / link dưới tuyết; chuyển Tối → Sáng gỡ `[data-season-snow]` ngay, chế độ sáng `/` không có phần tử / animation tuyết nào; confetti bắn khi đặt xong, tải lại bước thành công không bắn lại; Network: không chunk tuyết ở `site`, ở sáng, ở `/admin`, khi `reducedMotion: "reduce"`; ngoài mùa không `/themes/*`; axe sáng / tối; không cảnh báo hydration; Lighthouse CLS `SITE_FX` không tăng so với tắt chủ đề |

## 7. Quyết định kiến trúc

- [ADR-0025](../../adr/0025-cau-hinh-chu-de-theo-mua-nhung-vao-html-isr.md): cấu hình nhúng vào HTML qua root layout, script `<head>` cố định; biến màu + keyframes + luật hiện / ẩn nhỏ trong `globals.css`; trang trí nặng là file tĩnh chỉ chèn khi cần; tuyết toàn trang và confetti là chunk tải lười.

## 8. Câu hỏi cho chủ dự án

### 8.1 Đã chốt (2026-12-11, theo đề xuất)

| Câu | Đã chốt | Thiết kế |
| --- | --- | --- |
| Q1 | `/admin/settings`, mục "Cài đặt" | Mục 4.1 |
| Q2 | Antigravity, Figma bỏ qua; `ui-design.md` + `noel-prototype.html` ngay trong thư mục chức năng | Đầu file, task FE |
| Q3 | 1–62 ngày | `SEASON_MAX_DAYS` ở API + web |
| Q4 | `sessionStorage` theo tab, xoá khi đăng xuất | `season-init.ts`, `features/auth/hooks.ts` |
| Q5 | Chỉ người + lúc sửa gần nhất | Không bảng lịch sử |
| Q6 | Demo chỉ xem + xem trước | `demoGuard` trên PUT |
| Q7 | `version` + 409 | Mục 2.4 |
| Q8 | Mọi khu vực, cả `SITE_FX` | Màu, dây đèn, mũ theo mức ở mọi khu vực; riêng tuyết toàn trang không ở `/admin`, `/staff` (TQ-8) |
| Q9 | Khoảng 5 phút | Data cache 60 s + ISR |
| Q10 | Noel AUTO 01/12 → 06/01, Chỉ nút gạt | Danh mục API + `DEFAULT_SEASONS` |
| Q11 | Theo đồng hồ máy | Script `<head>` |
| Q12 | 50 bông máy tính / 25 bông ≤ 640px | `SNOW_MAX` |
| Q13 | `--primary` giữ xanh, đỏ chỉ điểm nhấn | Mục 4.4: không ghi đè `--primary` / `--accent`, đỏ qua `--season-accent*` |
| Q14 | Confetti mỗi đơn một lần trong tab; đặt định kỳ cũng bắn (một lần cho cả chuỗi); `already` không bắn | Mục 4.6: khoá `sessionStorage` theo id đơn / chuỗi |
| Q23 | Tuyết đọng góc ảnh thẻ / ảnh bìa: từ mức `site`, chỉ `html.dark` + khu khách, **không** ẩn khi `prefers-reduced-motion` (hình tĩnh) | Mục 4.8, bảng mục 1, e2e 6.1 |
| TQ-1 | Chấp nhận ≈ 6 phút ở `/venues/[slug]` | Revalidate theo yêu cầu để sau (ADR-0006) |
| TQ-2 | Trang tĩnh thành ISR 60 s | |
| TQ-3 | Firefox lần đầu trễ 1 nhịp | Chỉ phần trong `noel.css`; màu và phần trong `globals.css` không nháy |
| TQ-4 | Thêm chủ đề sửa 2 nơi, hướng dẫn 3 bước | (1) danh mục API, (2) khối `globals.css` + `public/themes/<id>.css`, (3) `SEASON_CATALOG_WEB` |
| TQ-5 | Tab Quản lý áp ngay sau khi Lưu | `applySavedConfig` |
| TQ-6 | "Khôi phục mặc định" chỉ điền form | Không API xoá |
| TQ-7 | Trang trí nút gạt trong bundle chung | Áp tương tự cho mũ Rái Cá tầng 0 |
| TQ-8 | Bản Antigravity: **giữ** các phần trang trí, điều chỉnh | Tuyết toàn trang chỉ `site_fx` + tối + khu khách + không reduced-motion; chế độ sáng **không** có tuyết ở đâu (kể cả Hero); **không** có nút tắt tuyết riêng – nút Sáng / Tối là công tắc dừng (WCAG 2.2.2); Rái Cá 2D mũ + khăn + hộp quà (3D ngoài phạm vi); pill + viền kẹo gậy từ `site`; confetti `site_fx`; token màu theo `ui-design.md` mục 3 (mục 4.4) |
| TQ-9 | Phạm vi bản Antigravity mới (2026-12-11, lần 4) | Mục 4.8: nhận cây thông + hộp quà (Hero ẩn ở 375px, rỗng `/venues`, thẻ thành công, footer, chân thanh bên `/admin`), mũ Santa tràn viền mọi thẻ cụm sân + trong góc ảnh bìa, tất + kẹo gậy (bộ lọc, thẻ Chi phí, đầu `/account`), tuyết đọng tĩnh góc ảnh (chỉ tối, khu khách), mục đang chọn thanh bên `/admin`, Rái Cá hộp quà thay bóng 7 tư thế, pill "Mùa Giáng Sinh" không năm. Bỏ: ribbon chữ, `--season-title`, `--season-sidebar-bg`, `--season-border`. `--turf` theo design.md. Ảnh `public/themes/noel/*.vN.svg` chỉ tải trong mùa |
| QA | Câu QA liên quan thiết kế | "Theo hệ thống" dùng `html.dark` đã quy đổi (mục 4.5); khoá confetti chỉ ghi khi thật sự bắn (mục 4.6); PUT `version: 0` khi đã có dòng → 409 (mục 2.4, BE-6); khoảng ngày bao gồm ngày kết thúc, 29/02 không thuộc 01/02–28/02 (FE-1) |

### 8.2 Đang chờ

Không còn câu hỏi mở. Lưu ý cho BA: câu chữ AC-01.9 / AC-02.8 / AC-02.9 cần khớp TQ-8 (tuyết toàn trang chỉ ở giao diện tối và khu khách; chế độ sáng không tuyết; không có nút tắt tuyết; confetti theo Q14) – design.md đã thiết kế theo TQ-8.

## Thiết kế lại trang cài đặt 2026-12

Chỉ đổi giao diện `/admin/settings` (mục 4.3), giữ nguyên API, validate, version, cảnh báo trùng ngày và chuỗi lỗi.

- **Dải "Lịch mùa"** (`season-calendar.tsx`, tính ở `calendar.ts`): trục T1–T12, mỗi chủ đề một làn; thanh màu đúng khoảng ngày đang áp dụng (Noel đỏ → xanh thông, Tết đỏ → vàng kim, Tết lấy khoảng âm lịch sắp tới từ `tet-calendar`). Luôn bật: phủ cả năm nhạt; Tắt: thanh nét đứt; khoảng trùng ngày: gạch chéo kèm `title`; vạch "Hôm nay" theo giờ VN. Vừa 375px, không cuộn ngang. Phần vẽ `aria-hidden`, chữ khoảng ngày và chỗ trùng nằm ngay trên mỗi làn cho trình đọc màn hình.
- **Cảnh báo trùng ngày** gom một khối ngay dưới dải lịch (vẫn `role="status"`, chuỗi không đổi).
- **Thẻ chủ đề**: lưới 2 cột từ `lg`, 1 cột ở mobile; dải màu nhận diện đầu thẻ; chip trạng thái thật theo cấu hình đã lưu ("Đang hiện", "Nhường <chủ đề>", "Bắt đầu dd/MM", "Đã tắt", "Hết bảng ngày Tết"); Chế độ và Mức độ là segmented control (radio native phủ kín ô, giữ fieldset + legend); nút "Lưu thay đổi" (đổi tên từ "Lưu") chỉ bật khi form khác bản đã lưu; khi tắt có gợi ý "Chưa có thay đổi" (`aria-describedby`), khi bật có dòng "Có thay đổi chưa lưu" trong vùng `aria-live`. Quản lý demo phải sửa một trường rồi mới bấm được (→ 403); không "chốt" lại bản mặc định khi chưa đổi. Dòng trạng thái thêm tiền tố "Sau khi lưu: " khi form đang đổi. Màu giao diện tối cho hộp cảnh báo và chip "Nhường" theo mẫu `booking-alert.tsx`.
- Skeleton khớp bố cục mới; lỗi + Thử lại, rỗng giữ nguyên. Không thêm hoa văn viền.
- **Khôi phục mặc định** (AC-01.10): nút "Khôi phục mặc định tất cả" cạnh h2 (`restore-all-defaults.tsx`, danh sách tính ở `restore.ts`) mở `ConfirmDialog`; xác nhận thì lưu tuần tự từng chủ đề khác mặc định bằng `useSaveSeasonalTheme` (đúng version), lỗi nêu tên chủ đề và giữ hộp mở, xong thì làm mới danh sách và dựng lại form (`epoch` trong key thẻ). Thẻ có thêm "Bỏ thay đổi"; "Khôi phục mặc định" của thẻ vẫn chỉ điền form.
