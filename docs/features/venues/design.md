# Thiết kế: Quản lý cụm sân, sân con và môn

- **Slug:** `venues`
- **Trạng thái:** Đã duyệt (2026-11-08; Q1–Q12 và TL-1..TL-7 chốt theo đề xuất; giờ đóng tối đa `24:00`). Cập nhật 2026-11-08 theo Q-QA-01..10 đã chốt (mục 9)
- **Yêu cầu:** [requirements.md](requirements.md) (đã duyệt – Q1–Q12 theo **đề xuất mặc định**; chỗ ghi `[Qn]` là theo đề xuất đó)
- **Google Doc:** không dùng
- **Giao diện:** không có màn hình Figma (xem mục 4)
- **ADR mới:** [ADR-0003](../../adr/0003-ngung-hoat-dong-thay-vi-xoa.md) (ngừng hoạt động thay vì xoá, điều kiện sân nhận đơn), [ADR-0004](../../adr/0004-gio-trong-ngay-hhmm-va-2400.md) (giờ trong ngày `HH:mm`, `24:00` là cuối ngày)

## 1. Tóm tắt giải pháp

Thêm 3 module backend `venues`, `courts`, `sports`, mỗi module có một router quản trị gắn dưới tiền tố `/api/admin/*` (cả router dùng `requireAuth` + `requireRole(ADMIN)`); API công khai `/api/venues` để dành cho bước 4. Database thêm cờ `is_active` cho `venues` và `sports` (bảng `courts` đã có), không có xoá cứng. Một sân con **nhận đơn mới** khi cả 3 cờ (sân con, cụm, môn) đều bật; `booking.service.ts` được sửa để kiểm tra điều này ngay trong câu khoá dòng. Frontend thêm khung `/admin` (menu bên trái / ngăn kéo trên mobile), trang `/admin/venues` (2 tab: Cụm sân, Môn thể thao), `/admin/venues/new` và `/admin/venues/[id]` (thông tin cụm + sân con), gọi API bằng TanStack Query.

## 2. API

Quy ước chung:
- Mọi route dưới `/api/admin` chạy theo thứ tự: `requireAuth` → `requireRole(Role.ADMIN)` → `validate(...)` → controller. Kiểm tra quyền **trước** validate để người không có quyền không dò được quy tắc dữ liệu. Chưa đăng nhập → 401 `UNAUTHORIZED` "Bạn cần đăng nhập"; sai vai trò → 403 `FORBIDDEN` "Bạn không có quyền thực hiện thao tác này" (AC-01.5).
- `:id` qua `validate(idParamSchema, "params")` (`z.coerce.number().int().positive()`); sai → 400 `BAD_REQUEST`.
- Lỗi theo `{ error: { code, message, details? } }`; 400 của `validate` có `details: [{ field, message }]` (câu tiếng Việt như AC-03.3, AC-05.4, AC-06.4).
- Không có route `DELETE` (BR-07). Không nhận `isActive` trong body tạo / sửa; chỉ đổi qua route `/status`.
- "Đơn sắp tới" = `bookings.status <> 'CANCELLED' AND start_at >= NOW()` (BR-09).

| Method | Đường dẫn | Quyền | Mô tả | User story |
| --- | --- | --- | --- | --- |
| GET | `/api/admin/venues` | ADMIN | Danh sách cụm sân: lọc, tìm, phân trang | US-02 |
| POST | `/api/admin/venues` | ADMIN | Thêm cụm sân | US-03 |
| GET | `/api/admin/venues/:id` | ADMIN | Chi tiết cụm + sân con + số đơn sắp tới | US-03, US-04, US-05 |
| PUT | `/api/admin/venues/:id` | ADMIN | Sửa thông tin cụm (gửi đủ trường) | US-03 |
| PATCH | `/api/admin/venues/:id/status` | ADMIN | Ngừng hoạt động / mở lại cụm | US-04 |
| POST | `/api/admin/venues/:id/courts` | ADMIN | Thêm sân con vào cụm | US-05 |
| PUT | `/api/admin/courts/:id` | ADMIN | Sửa tên / môn của sân con | US-05 |
| PATCH | `/api/admin/courts/:id/status` | ADMIN | Ngừng hoạt động / mở lại sân con | US-05 |
| GET | `/api/admin/sports` | ADMIN | Danh sách môn (không phân trang) kèm số sân con | US-06 |
| POST | `/api/admin/sports` | ADMIN | Thêm môn | US-06 |
| PUT | `/api/admin/sports/:id` | ADMIN | Đổi tên môn | US-06 |
| PATCH | `/api/admin/sports/:id/status` | ADMIN | Ngừng hoạt động / mở lại môn `[Q6]` | US-06 |

### 2.1 Schema Zod dùng chung (`venue.schema.ts`, `court.schema.ts`, `sport.schema.ts`)

Bản giống hệt ở `web/src/lib/validation/venues.ts` (cùng câu thông báo), có test so khớp như `auth.parity.test.ts`.

**Chuẩn hoá Unicode NFC (Q-QA-07):** mọi trường văn bản tự do – `name` (cụm, sân con, môn), `address`, `description` – đi qua helper dùng chung `nfcText = z.string().transform(s => s.normalize("NFC").trim())` (hoặc `z.preprocess` tương đương) **trước** khi kiểm độ dài, và giá trị lưu DB là bản đã NFC. Lý do: chữ Việt dạng tổ hợp (NFD, ví dụ copy từ macOS) đếm nhiều mã hơn số chữ người dùng thấy, và "Sân 1" NFC / NFD có thể lọt qua unique index. Vì `transform` trả về `ZodEffects`/pipe, ràng buộc độ dài viết bằng `.pipe(z.string().min(..).max(..))` sau bước chuẩn hoá. Áp dụng cả schema web (`web/src/lib/validation/venues.ts`); parity test thêm ca NFD. `slug` không cần (regex chỉ cho ASCII).

| Trường | Ràng buộc | Thông báo |
| --- | --- | --- |
| `name` (cụm) | `trim()`, 2–150 (BR-02) | Trống: "Vui lòng nhập tên cụm sân"; dài: "Tên cụm sân cần từ 2 đến 150 ký tự" |
| `slug` | `trim().toLowerCase()`, 3–100, regex `^[a-z0-9]+(?:-[a-z0-9]+)*$` (BR-03) | Trống: "Vui lòng nhập đường dẫn"; sai: "Đường dẫn chỉ gồm chữ thường không dấu, số và dấu gạch ngang (3–100 ký tự)" |
| `address` | `trim()`, 5–255 | Trống: "Vui lòng nhập địa chỉ"; sai: "Địa chỉ cần từ 5 đến 255 ký tự" |
| `description` | tuỳ chọn, NFC + `trim()`, tối đa 2.000; chuỗi rỗng / `null` → `null`. Văn bản thường: **nhận và lưu nguyên văn**, không lọc / từ chối thẻ HTML (Q-QA-03); hiển thị dạng chữ (React tự escape) | "Mô tả tối đa 2.000 ký tự" |
| `openTime` | regex `^([01]\d\|2[0-3]):(00\|30)$`, ≤ `23:00` (BR-04) | "Giờ mở cửa không hợp lệ (00:00–23:00, phút 00 hoặc 30)" |
| `closeTime` | regex `^(([01]\d\|2[0-3]):(00\|30)\|24:00)$`, ≥ `01:00` (ADR-0004) | "Giờ đóng cửa không hợp lệ (01:00–24:00, phút 00 hoặc 30)" |
| (refine) | `close > open` → `path: ["closeTime"]`; `close − open ≥ 60` phút | "Giờ đóng cửa phải sau giờ mở cửa"; "Khung giờ mở cửa tối thiểu 1 giờ" |
| `confirmOutsideHours` | `boolean`, mặc định `false` (chỉ ở PUT) | – |
| `name` (sân con) | `trim()`, 1–50 (BR-11) | "Vui lòng nhập tên sân con"; "Tên sân con tối đa 50 ký tự" |
| `sportId` | `number().int().positive()` | Thiếu: "Vui lòng chọn môn" |
| `name` (môn) | NFC + `trim()`, 2–50 (BR-10) | Trống: "Vui lòng nhập tên môn"; ngắn **hoặc** dài (1 hay ≥ 51 ký tự): "Tên môn cần từ 2 đến 50 ký tự" (Q-QA-01, thay câu "Tên môn tối đa 50 ký tự") |
| `isActive` (route `/status`) | `boolean` | – |

Query của `GET /api/admin/venues` (`validate(listVenuesQuery, "query")`): `q` (tuỳ chọn, `trim()`, tối đa 100), `status` (`all` \| `active` \| `inactive`, mặc định `all`), `page` (`coerce` int ≥ 1, mặc định 1), `pageSize` (`coerce` int 1–50, mặc định 20) `[Q9]`.

### 2.2 `GET /api/admin/venues`
- Tìm `q` trong `name` **hoặc** `slug` (`contains`, collation `utf8mb4_unicode_ci` đã không phân biệt hoa thường; thoát `%` `_` trong `q`). Sắp xếp `name ASC, id ASC` (BR-12).
- Số sân con: `court.groupBy({ by: ["venueId", "isActive"], where: { venueId: { in: idsCủaTrang } } })`, không N+1. `activeCourtCount` chỉ tính theo **cờ của sân con** (`courts.is_active`), không trừ sân con thuộc môn đang ngừng (Q-QA-04); trạng thái môn ngừng hiện riêng ở trang chi tiết (`court.sport.isActive`).
- **200:**
```json
{
  "data": [
    { "id": 1, "name": "CLB Pickleball Sao Mai", "slug": "clb-pickleball-sao-mai", "address": "Số 2 Đường Mẫu",
      "openTime": "06:00", "closeTime": "23:00", "isActive": true, "courtCount": 3, "activeCourtCount": 3 }
  ],
  "meta": { "page": 1, "pageSize": 20, "total": 2, "totalPages": 1 }
}
```
  `page` vượt `totalPages` → `data: []` (frontend quay về trang cuối).

### 2.3 `POST /api/admin/venues`
- **Body:** `name, slug, address, description?, openTime, closeTime`.
- Tạo với `isActive = true`. Không kiểm tra slug trước rồi mới tạo (dễ đua); dựa vào unique index `venues_slug_key`, bắt Prisma `P2002` → 409. Bấm "Lưu" hai lần (AC-03.6): request thứ hai cũng nhận `SLUG_TAKEN`, nên chỉ có 1 cụm.
- **201:** `{ data: VenueDetail }` (như 2.4, `courts: []`).

### 2.4 `GET /api/admin/venues/:id`
- **200:**
```json
{
  "data": {
    "id": 2, "name": "...", "slug": "...", "address": "...", "description": null,
    "openTime": "06:00", "closeTime": "24:00", "isActive": true, "upcomingBookingCount": 4,
    "courts": [
      { "id": 5, "name": "Sân 1", "isActive": true, "sport": { "id": 2, "name": "Pickleball", "isActive": true },
        "upcomingBookingCount": 2, "hasBookings": true }
    ]
  }
}
```
  `upcomingBookingCount` của cụm = tổng đơn sắp tới của **mọi** sân con trong cụm, kể cả sân con đã ngừng (Q-QA-05, các đơn đó vẫn diễn ra).
  `hasBookings` = sân con có đơn chưa huỷ (bất kỳ thời điểm) → giao diện khoá ô "Môn" (BR-11). Sân con sắp theo `name`, frontend sắp lại bằng `Intl.Collator("vi", { numeric: true })` để "Sân 2" đứng trước "Sân 10".

### 2.5 `PUT /api/admin/venues/:id`
- **Body:** như POST + `confirmOutsideHours?`.
- **Xử lý:** transaction: `SELECT id, open_time, close_time FROM venues WHERE id = ? FOR UPDATE` → không có → 404. Nếu giờ mở / đóng đổi: lấy đơn sắp tới của mọi sân con trong cụm, đếm đơn nằm ngoài khung mới (đổi `startAt` sang phút trong ngày giờ VN bằng `toVietnamParts`, `endMinute = startMinute + diffMinutes`; ngoài khung khi `startMinute < open` hoặc `endMinute > close`). Có đơn ngoài khung và `confirmOutsideHours !== true` → 409 `HOURS_CONFLICT_BOOKINGS`, `details: { count }` (BR-05). Ngược lại cập nhật. Không sửa / huỷ đơn nào.
- **Kiểu `details` (Q-QA-09):** giữ dạng object, khác với mảng của 400. Frontend phân biệt theo `error.code`, khai báo kiểu rõ trong `web/src/features/venues/types.ts`:
  ```ts
  type FieldErrorDetails = { field: string; message: string }[];        // 400 BAD_REQUEST
  type HoursConflictDetails = { count: number };                        // 409 HOURS_CONFLICT_BOOKINGS
  type ApiErrorBody =
    | { error: { code: "BAD_REQUEST"; message: string; details: FieldErrorDetails } }
    | { error: { code: "HOURS_CONFLICT_BOOKINGS"; message: string; details: HoursConflictDetails } }
    | { error: { code: string; message: string; details?: unknown } };
  ```
  Kèm type guard `isHoursConflict(err)` và test trong `errors.test.ts`.
- **Ngoài phạm vi (Q-QA-02):** bước này **chưa** chặn đặt sân ngoài giờ mở cửa – `POST /api/bookings` chưa kiểm tra đơn nằm trong `[open_time, close_time)` của cụm. Kiểm tra đó (kèm mã lỗi riêng, dự kiến `OUTSIDE_OPENING_HOURS`) làm ở bước 5 (đặt sân). Ở bước này chỉ nghiệm thu phần cảnh báo khi sửa giờ.
- **200:** `{ data: VenueDetail }`.

### 2.6 `PATCH /api/admin/venues/:id/status`
- **Body:** `{ isActive: boolean }`. Gọi lại khi đã đúng trạng thái vẫn trả 200 (idempotent).
- Không chặn khi còn đơn sắp tới `[Q5]`; giao diện đã hiện số đơn từ `upcomingBookingCount` của 2.4 (tải lại khi mở hộp thoại). Không đổi cờ của sân con (BR-08).
- **200:** `{ data: { id, isActive, upcomingBookingCount } }` để toast ghi "N đơn sắp tới vẫn giữ nguyên".

### 2.7 `POST /api/admin/venues/:id/courts` và `PUT /api/admin/courts/:id`
- **Body:** `{ name, sportId }`.
- **POST:** cụm không có → 404 `VENUE_NOT_FOUND`; môn không có → 422 `INVALID_SPORT`; môn ngừng → 422 `SPORT_INACTIVE`. Cụm đang ngừng vẫn thêm sân con được (Q-QA-06); sân con mới vẫn không nhận đơn cho tới khi cụm mở lại. Trùng tên trong cụm → `P2002` trên `courts_venue_id_name_key` → 409. **201:** `{ data: CourtItem }`.
- **`CourtItem`** (dùng chung cho POST, PUT, `courts[]` ở 2.4): `{ id, name, isActive, sport: { id, name, isActive }, venueActive: boolean, bookable: boolean, upcomingBookingCount, hasBookings }`, trong đó `bookable = isActive && venueActive && sport.isActive` (cùng điều kiện `court.policy.ts`). Web dùng `bookable` / `sport.isActive` / `venueActive` để hiện chú thích khi sân đang bật nhưng chưa nhận đơn (Q-QA-06).
- **PUT:** xem sơ đồ 2.10. Đổi môn chỉ khi sân con chưa có đơn chưa huỷ `[Q7]`; giữ nguyên `sportId` thì bỏ qua kiểm tra này và không kiểm tra môn cũ còn hoạt động hay không. **200:** `{ data: CourtItem }`.

### 2.8 `PATCH /api/admin/courts/:id/status`
- **Body:** `{ isActive }`. `UPDATE courts` tự xếp hàng sau các transaction đặt sân đang giữ khoá `FOR UPDATE` trên dòng sân đó. **200:** `{ data: { id, isActive, upcomingBookingCount, venueActive, sportActive, bookable } }`.
- **Mở lại khi môn hoặc cụm đang ngừng (Q-QA-06):** cho phép, không chặn. Cờ sân con bật nhưng `bookable = false`; web hiện chú thích "Môn đang ngừng – sân chưa nhận đơn" (hoặc "Cụm sân đang ngừng – sân chưa nhận đơn").
- `upcomingBookingCount` trong response `PATCH` (2.6, 2.8) là con số tham khảo đọc sau `UPDATE`, không bắt buộc chính xác tuyệt đối khi có đơn đang tạo song song; con số đúng lấy từ `GET /api/admin/venues/:id` tải lại sau đó (Q-QA-10).

### 2.9 Môn: `GET / POST /api/admin/sports`, `PUT /api/admin/sports/:id`, `PATCH /api/admin/sports/:id/status`
- **GET 200:** `{ data: [{ id, name, isActive, courtCount, activeCourtCount }] }`, sắp theo `name`. Ô chọn môn ở form sân con lọc `isActive` ở frontend (không cần route riêng).
- Trùng tên → `P2002` trên `sports_name_key` → 409 `SPORT_NAME_TAKEN`.
- Ngừng môn `[Q6]`: không chặn; hộp thoại ghi "N sân con thuộc môn này sẽ không nhận đơn mới" (lấy `activeCourtCount`).

### 2.10 Bảng mã lỗi

| HTTP | `error.code` | Khi nào | Thông báo hiển thị (frontend) |
| --- | --- | --- | --- |
| 400 | `BAD_REQUEST` | Dữ liệu sai (`details` theo trường) | Câu dưới từng ô (mục 2.1) |
| 401 | `UNAUTHORIZED` / `SESSION_EXPIRED` | Chưa đăng nhập / phiên hết | "Bạn cần đăng nhập" (chuyển `/login?next=`) |
| 403 | `FORBIDDEN` | Không phải ADMIN | "Bạn không có quyền thực hiện thao tác này" |
| 404 | `VENUE_NOT_FOUND` | Mã cụm không có (AC-03.7) | "Không tìm thấy cụm sân" |
| 404 | `COURT_NOT_FOUND` | Mã sân con không có | "Không tìm thấy sân con" |
| 404 | `SPORT_NOT_FOUND` | Mã môn trên đường dẫn không có | "Không tìm thấy môn" |
| 409 | `SLUG_TAKEN` | Slug đã dùng (AC-03.4) | Dưới ô slug: "Đường dẫn này đã được dùng cho cụm sân khác" |
| 409 | `HOURS_CONFLICT_BOOKINGS` | Giờ mới làm N đơn sắp tới nằm ngoài khung, chưa xác nhận (BR-05) | Hộp thoại: "Có N đơn sắp tới nằm ngoài giờ mở cửa mới. Các đơn này vẫn giữ nguyên. Vẫn lưu?" |
| 409 | `COURT_NAME_TAKEN` | Trùng tên sân con trong cụm (AC-05.3) | Dưới ô tên: "Tên sân con đã có trong cụm sân này" |
| 409 | `COURT_HAS_BOOKINGS` | Đổi môn khi sân con đã có đơn (BR-11) | Dưới ô môn: "Sân con đã có đơn đặt, không đổi được môn. Hãy tạo sân con mới" |
| 409 | `SPORT_NAME_TAKEN` | Trùng tên môn (AC-06.3) | Dưới ô tên: "Môn này đã có" |
| 422 | `INVALID_SPORT` | `sportId` trong body không tồn tại | Dưới ô môn: "Môn không hợp lệ, vui lòng chọn lại" |
| 422 | `SPORT_INACTIVE` | Chọn môn đang ngừng (AC-05.4) | Dưới ô môn: "Môn này đang ngừng hoạt động" |
| 422 | `COURT_UNAVAILABLE` | **(sửa `POST /api/bookings`)** sân con / cụm / môn đang ngừng | "Sân này đang tạm ngừng nhận đặt, vui lòng chọn sân khác" |

### 2.11 Luồng sửa giờ mở cửa (BR-05)

```mermaid
sequenceDiagram
    participant C as Client (admin)
    participant A as API
    participant D as MySQL
    C->>A: PUT /api/admin/venues/2 {openTime:"07:00", closeTime:"22:00"}
    A->>A: requireAuth, requireRole(ADMIN), validate
    A->>D: BEGIN, SELECT ... FROM venues WHERE id = 2 FOR UPDATE
    alt Không có dòng
        A-->>C: 404 VENUE_NOT_FOUND
    else Giờ có đổi
        A->>D: Đơn chưa huỷ, start_at >= NOW() của các sân con trong cụm
        A->>A: Đếm đơn ngoài khung mới (giờ VN)
        alt count > 0 và confirmOutsideHours != true
            A->>D: ROLLBACK
            A-->>C: 409 HOURS_CONFLICT_BOOKINGS {details:{count}}
            C->>C: Hộp thoại "Có N đơn... Vẫn lưu?"
            C->>A: PUT lại với confirmOutsideHours: true
        else
            A->>D: UPDATE venues, COMMIT
            A-->>C: 200 { data }
        end
    end
    Note over A,D: Trùng slug → P2002 → 409 SLUG_TAKEN (rollback)
```

### 2.12 Luồng sửa sân con (đổi môn) – khoá cùng dòng với đặt sân

```mermaid
sequenceDiagram
    participant C as Client (admin)
    participant A as API
    participant D as MySQL
    C->>A: PUT /api/admin/courts/5 {name, sportId}
    A->>D: BEGIN, SELECT id, sport_id FROM courts WHERE id = 5 FOR UPDATE
    alt Không có dòng
        A-->>C: 404 COURT_NOT_FOUND
    else sportId khác môn hiện tại
        A->>D: SELECT is_active FROM sports WHERE id = ?
        alt Không có / ngừng
            A-->>C: 422 INVALID_SPORT / SPORT_INACTIVE
        else
            A->>D: Có booking status <> CANCELLED của sân 5?
            alt Có
                A-->>C: 409 COURT_HAS_BOOKINGS
            else
                A->>D: UPDATE courts SET name, sport_id, COMMIT
                A-->>C: 200 { data }
            end
        end
    else Chỉ đổi tên
        A->>D: UPDATE courts SET name, COMMIT (P2002 → 409 COURT_NAME_TAKEN)
        A-->>C: 200 { data }
    end
```

Khoá `FOR UPDATE` trên dòng sân để một đơn đặt cùng lúc không lọt vào giữa bước "chưa có đơn" và bước đổi môn (cùng cơ chế ADR-0001).

### 2.13 Sửa `POST /api/bookings` (code có sẵn) – chặn sân không nhận đơn (BR-08, ADR-0003)

Thay câu khoá trong `booking.service.ts`:

```sql
SELECT c.id, c.is_active AS courtActive, v.is_active AS venueActive, s.is_active AS sportActive
FROM courts c
JOIN venues v ON v.id = c.venue_id
JOIN sports s ON s.id = c.sport_id
WHERE c.id = ?
FOR UPDATE OF c FOR SHARE OF v, s
```

- Không có dòng → 404 `NOT_FOUND` "Sân không tồn tại" (giữ như cũ). Có dòng mà một trong 3 cờ tắt → 422 `COURT_UNAVAILABLE`.
- `FOR UPDATE OF c` giữ nguyên ADR-0001 (đơn cùng sân xếp hàng). `FOR SHARE OF v, s`: nhiều đơn ở các sân khác nhau của cùng cụm / môn **không** chặn nhau; còn lệnh admin `UPDATE venues/sports SET is_active = false` phải chờ các đơn đang chạy commit, và đơn sau đó thấy cờ mới.

```mermaid
sequenceDiagram
    participant C as Client (khách)
    participant A as API
    participant D as MySQL
    C->>A: POST /api/bookings {courtId, startAt, endAt}
    A->>D: BEGIN, SELECT c, v, s ... FOR UPDATE OF c FOR SHARE OF v, s
    alt Không có sân
        A-->>C: 404 NOT_FOUND
    else Sân / cụm / môn ngừng hoạt động
        A->>D: ROLLBACK
        A-->>C: 422 COURT_UNAVAILABLE
    else Nhận đơn
        A->>D: Tìm đơn trùng giờ (bỏ CANCELLED)
        alt Trùng
            A-->>C: 409 BOOKING_CONFLICT
        else
            A->>D: INSERT booking, COMMIT
            A-->>C: 201 { data }
        end
    end
```

### 2.14 Cấu trúc module backend

```
api/src/modules/
  venues/  venue.routes.ts (adminVenueRouter)  venue.controller.ts  venue.service.ts  venue.schema.ts
           venue.hours.ts (đếm đơn ngoài khung giờ – hàm thuần, test riêng)
  courts/  court.routes.ts (adminCourtRouter)  court.controller.ts  court.service.ts  court.schema.ts
           court.policy.ts (bookableCourtWhere = { isActive: true, venue: { isActive: true }, sport: { isActive: true } } – bước 4, 5 dùng lại)
  sports/  sport.routes.ts (adminSportRouter)  sport.controller.ts  sport.service.ts  sport.schema.ts
```
- `app.ts`: `app.use("/api/admin/venues", adminVenueRouter)`, `app.use("/api/admin/courts", adminCourtRouter)`, `app.use("/api/admin/sports", adminSportRouter)`; mỗi router mở đầu bằng `router.use(requireAuth, requireRole(Role.ADMIN))`. `POST /api/admin/venues/:id/courts` nằm trong `venue.routes.ts`, gọi `court.service.createCourt`.
- `middlewares/validate.ts`: thêm tham số `source: "body" | "query" | "params"` (mặc định `"body"`). Express 5 không cho gán `req.query`, nên kết quả query / params lưu vào `req.validated.query` / `req.validated.params` (khai báo thêm trong `types/express.d.ts`); controller ép kiểu như đang làm với `req.body`.
- Helper `isUniqueViolation(err, target)` dời từ `auth.service.ts` sang `src/lib/prismaErrors.ts`, kiểm tra thêm `meta.target` để phân biệt index nào bị trùng.
- `utils/time.ts`: `hhmmToMinutes` nhận thêm `"24:00"` → `1440` (ADR-0004). `calcPrice` không đổi hành vi (`minuteOfDay < 1440` luôn đúng).

## 3. Database

Thay đổi (migration `venue_sport_status`):

| Bảng | Thay đổi | Lý do |
| --- | --- | --- |
| `venues` | Thêm `is_active BOOLEAN NOT NULL DEFAULT true` (`isActive`) | BR-07, BR-08; dòng cũ mặc định đang hoạt động |
| `venues` | `address` từ `VARCHAR(191)` → `VARCHAR(255)` (`@db.VarChar(255)`) | BR-02 cho tối đa 255 ký tự |
| `venues` | Index `(is_active, name)` | Lọc trạng thái + sắp theo tên (BR-12) |
| `sports` | Thêm `is_active BOOLEAN NOT NULL DEFAULT true` | `[Q6]`; nếu chủ dự án chọn "môn không có trạng thái" thì bỏ cột này, route `/status` của môn và cờ `s.is_active` ở 2.13 |

Không đổi: `venues.slug` đã `@unique` (`VARCHAR(191)`, Zod giới hạn 100, luôn lưu chữ thường); `courts.is_active` và `@@unique([venueId, name])` đã có; `open_time` / `close_time` giữ `CHAR(5)` giờ Việt Nam. Collation bảng là `utf8mb4_unicode_ci` nên unique index đã **không phân biệt hoa thường** (AC-03.4, AC-05.3, AC-06.3) – không cần cột chuẩn hoá riêng.

**Giờ mở cửa – chọn cho phép `24:00`** (trả lời phần kỹ thuật của Q4, chi tiết ADR-0004): lưu `CHAR(5)` dạng `HH:mm`, hiểu là khoảng nửa mở `[open, close)` theo phút trong ngày 0–1440; `close_time` được là `24:00` (ISO 8601 cho phép `24:00` là cuối ngày). Lý do không giới hạn `23:30`: sân mở tới nửa đêm là phổ biến, giới hạn `23:30` làm mất ca cuối 23:00–24:00; còn `23:59` thì lệch lưới 30 phút. Chi phí: chỉ cần `hhmmToMinutes` hiểu `24:00`, và chỗ nào hiển thị giờ thì hiện đúng chuỗi `24:00`. Không hỗ trợ qua nửa đêm (BR-04).

```mermaid
erDiagram
    venues ||--o{ courts : "có"
    sports ||--o{ courts : "thuộc môn"
    venues ||--o{ staff_venues : "có nhân viên"
    courts ||--o{ bookings : "được đặt"
    courts ||--o{ price_rules : "có giá"
    venues {
        int id PK
        varchar name "150"
        varchar slug UK "191, lưu chữ thường"
        varchar address "255 (đổi từ 191)"
        text description "null"
        char open_time "HH:mm giờ VN"
        char close_time "HH:mm, tối đa 24:00"
        boolean is_active "MỚI, default true"
        datetime created_at
        datetime updated_at
    }
    sports {
        int id PK
        varchar name UK "50"
        boolean is_active "MỚI, default true"
    }
    courts {
        int id PK
        varchar name "50, UK cùng venue_id"
        boolean is_active
        int venue_id FK
        int sport_id FK
    }
    bookings {
        int id PK
        int court_id FK
        datetime start_at "UTC"
        datetime end_at "UTC"
        enum status
    }
    staff_venues {
        int user_id PK, FK
        int venue_id PK, FK
    }
    price_rules {
        int id PK
        int court_id FK
        char end_time "có thể 24:00 từ bước 3"
    }
```

**Seed (`api/prisma/seed.ts`)**: `upsert` của cụm sân và sân con ghi rõ `isActive` ở cả `update` và `create` (chạy lại seed đưa về trạng thái chuẩn); thêm 1 cụm ngừng hoạt động (ví dụ "Sân bóng Hoàng Hôn", `05:30–24:00`, 1 sân con) và 1 sân con ngừng hoạt động trong "Sân thể thao Ánh Dương" ("Sân cầu lông 2") để demo bộ lọc và trạng thái; `sport.upsert` ghi `isActive: true`.

## 4. Frontend

Không có màn hình nào thuộc **5 màn hình chính cần Figma** (Trang chủ, Chi tiết cụm sân, Đặt sân, Kanban, Tổng quan admin). Khung `/admin` dùng chung cho cả `/admin` (Tổng quan) nhưng trang Tổng quan vẫn là `ComingSoon` ở bước này; Figma của Tổng quan vẽ ở bước 13. Dựng thẳng bằng shadcn/ui; thêm component shadcn: `sheet`, `table`, `badge`, `select`, `textarea`, `tabs`, `alert-dialog`.

| Màn hình | Đường dẫn | Server / Client | API dùng | Ghi chú (4 trạng thái) |
| --- | --- | --- | --- | --- |
| Khung khu vực admin | `app/admin/layout.tsx` | Server (`AreaGate`) bọc `AdminShell` (client) | `/api/auth/me` (qua `AreaGate`) | `AreaGate` hiện `Forbidden` **thay cho** cả khung, nên khách / nhân viên không thấy menu (AC-01.4). Desktop ≥ 1024px: menu cột trái; mobile: nút `Menu` có `aria-label="Mở menu"` mở `Sheet` (AC-01.1). Mục đang mở đánh dấu bằng `usePathname` + `aria-current="page"`. Mục chưa làm (Bảng giá, Đơn đặt sân, Lịch tổng, Công việc, Nhân viên, Khách hàng) hiện mờ, nhãn "Sắp có", là `<span aria-disabled>` không phải link `[Q8]`. `robots: noindex` đã có ở layout (BR-14) |
| Cụm sân + Môn | `/admin/venues` (`?tab=sports`, `?q=&status=&page=`) | Page server gọi `requireArea("/admin")`, render `VenuesPage` (client) | `GET /api/admin/venues`, `GET/POST/PUT/PATCH /api/admin/sports...` | Tab "Cụm sân": ô tìm (debounce 300ms), bộ lọc trạng thái, danh sách (mobile: thẻ; desktop: bảng) gồm tên, địa chỉ, giờ `06:00 – 23:00`, "2/3 sân đang hoạt động", badge trạng thái; phân trang; nút "Thêm cụm sân". Bộ lọc nằm trên URL để F5 / chia sẻ giữ nguyên. Tải: skeleton 5 dòng. Lỗi: "Không tải được danh sách cụm sân" + "Thử lại" (`refetch`). Rỗng: "Chưa có cụm sân nào" + nút "Thêm cụm sân" (AC-02.3); rỗng do lọc: "Không có cụm sân phù hợp" + "Xoá bộ lọc". Tab "Môn thể thao" `[Q11]`: danh sách môn + số sân con, nút thêm / đổi tên (dialog), ngừng / mở lại (alert-dialog); đủ 4 trạng thái tương tự |
| Thêm cụm sân | `/admin/venues/new` | Page server + `VenueForm` (client) | `POST /api/admin/venues` | Form RHF + Zod (`venueSchema` dùng chung). Gõ tên → tự điền slug bằng `slugify()` cho tới khi người dùng tự sửa ô slug `[Q1]`. Giờ chọn bằng `Select` các mốc 30 phút (`00:00`…`23:00`, `01:00`…`24:00`). Nút "Lưu" khoá khi `isPending` (AC-03.6). Thành công: toast "Đã thêm cụm sân", chuyển tới `/admin/venues/[id]`. Không lấy dữ liệu nên không cần 4 trạng thái; lỗi máy chủ gắn vào ô qua `toFormError` |
| Chi tiết cụm sân | `/admin/venues/[id]` | Page server + `VenueDetail` (client) | `GET/PUT /api/admin/venues/:id`, `PATCH .../status`, `POST /api/admin/venues/:id/courts`, `PUT/PATCH /api/admin/courts/:id...`, `GET /api/admin/sports` | Phần 1: `VenueForm` chế độ sửa; đổi slug hiện cảnh báo "Link cũ sẽ không còn dùng được" `[Q2]`; nhận 409 `HOURS_CONFLICT_BOOKINGS` → alert-dialog xác nhận rồi gửi lại `confirmOutsideHours: true`. Nút "Ngừng hoạt động" / "Mở lại": alert-dialog, gọi `refetch` trước để có `upcomingBookingCount` mới, hiện "Cụm sân còn N đơn sắp tới. Các đơn này vẫn giữ nguyên" `[Q5]`. Phần 2: danh sách sân con (tên, môn, trạng thái, số đơn sắp tới), dialog thêm / sửa (ô môn chỉ liệt kê môn đang hoạt động; khoá khi `hasBookings` kèm chú thích), ngừng / mở lại. Khi cụm ngừng: banner "Cụm sân đang ngừng hoạt động – các sân con không nhận đơn mới". Tải: skeleton form + 3 dòng; lỗi: `ErrorState` + "Thử lại"; 404 `VENUE_NOT_FOUND`: "Không tìm thấy cụm sân" + link về danh sách; rỗng sân con: "Cụm sân chưa có sân con nào" + nút "Thêm sân con" |

Tổ chức code `web/src/features/venues/`:
- `types.ts` (VenueListItem, VenueDetail, CourtItem, SportItem, Paginated<T>), `api.ts` (hook TanStack Query + `apiFetch`), `errors.ts` (bảng `VENUE_ERROR_MESSAGES`, `COURT_ERROR_MESSAGES`, `SPORT_ERROR_MESSAGES` theo mục 2.10, `fieldCodes` như `SLUG_TAKEN → slug`), `components/` (venue-list, venue-form, venue-detail, court-list, court-dialog, sport-list, sport-dialog, status-dialog). Khung và menu quản trị dùng chung cho mọi trang `/admin` nằm ở `web/src/components/layout/admin/` (admin-shell, admin-nav, nav-items).
- Query key: `["admin", "venues", { q, status, page }]`, `["admin", "venue", id]`, `["admin", "sports"]`. Sau mutation: `invalidateQueries({ queryKey: ["admin", ...] })` đúng phạm vi (đổi tên môn → invalidate cả `venue` vì sân con hiển thị tên môn, AC-06.2).
- `web/src/lib/validation/venues.ts` + `venues.parity.test.ts`; `web/src/lib/slugify.ts` + test ("Sân Pickleball Ánh Dương" → `san-pickleball-anh-duong`, `đ` → `d`, gộp nhiều `-`, cắt 100 ký tự).
- `web/src/lib/format.ts`: thêm `formatOpeningHours(open, close)` → `"06:00 – 24:00"`.
- Thêm `COURT_UNAVAILABLE` vào bảng lỗi đặt sân khi làm bước 5 (ghi chú cho bước 5, không có màn hình đặt sân ở bước này).

## 5. Rủi ro và cách xử lý

| Rủi ro | Cách xử lý |
| --- | --- |
| Đơn được tạo đúng lúc admin ngừng cụm / môn / sân con | Câu khoá ở 2.13: `FOR UPDATE OF c` + `FOR SHARE OF v, s`; lệnh `UPDATE ... is_active` của admin chờ đơn đang chạy commit. Test: đơn vào sân ngừng → 422 `COURT_UNAVAILABLE` |
| Đơn được tạo đúng lúc admin đổi môn sân con | Đổi môn khoá `FOR UPDATE` cùng dòng `courts` (2.12) |
| Khoá `venues` / `sports` làm chậm đặt sân | Chỉ là khoá chia sẻ, các đơn không chặn nhau; chỉ chờ khi admin đổi trạng thái (hiếm) |
| Hai request tạo cùng slug / tên sân con / tên môn | Dựa vào unique index + bắt `P2002` (không "kiểm tra rồi tạo") |
| Collation `utf8mb4_unicode_ci` coi chữ có dấu và không dấu là một ("Sân 1" = "San 1", "Cầu lông" = "Cau long") | Chặt hơn BR một chút, chấp nhận (thực tế đây là trùng); ghi vào test case. Xem TL-2 |
| Múi giờ khi đếm đơn ngoài giờ mở cửa | Dùng `toVietnamParts` + `diffMinutes` có sẵn, `endMinute = startMinute + thời lượng` để ca kết thúc `24:00` tính đúng 1440; test với đơn 23:00–24:00 |
| `24:00` lọt vào chỗ code cũ chỉ hiểu `00–23` | Sửa `hhmmToMinutes` một chỗ + test; bước 3, 4 dùng chung hàm này (ADR-0004) |
| Tên tiếng Việt dạng NFD (copy từ macOS) đếm sai độ dài / lọt unique | Chuẩn hoá `normalize("NFC")` trong Zod trước khi kiểm và lưu, cả API lẫn web (Q-QA-07); test NFD |
| Mô tả cụm sân chứa HTML / script | Lưu nguyên văn, không lọc (Q-QA-03); React tự escape. Bước 4 khi đưa vào JSON-LD phải thay `<` bằng `<` |
| Người không phải admin gọi thẳng API | Router-level `requireAuth` + `requireRole(ADMIN)`; test 401 / 403 cho mỗi route ghi |
| `?page=` vượt số trang sau khi lọc | API trả `data: []` + `meta.totalPages`; frontend tự về trang cuối |
| Thoát ký tự `%` `_` khi tìm kiếm | Escape trước khi đưa vào `contains`; test tìm "50%" |

## 6. Danh sách task

### Backend
- [x] BE-1 Prisma: thêm `isActive` cho `Venue`, `Sport`; `address @db.VarChar(255)`; `@@index([isActive, name])` trên `Venue`. `npx prisma migrate dev --name venue_sport_status` + `npx prisma generate`
- [x] BE-2 `utils/time.ts`: `hhmmToMinutes` nhận `24:00` → 1440; cập nhật `time.test.ts`
- [x] BE-3 `middlewares/validate.ts` thêm `source` (`body` / `query` / `params`), `req.validated` trong `types/express.d.ts`; `src/lib/prismaErrors.ts` (`isUniqueViolation(err, target?)`), auth dùng lại; test
- [x] BE-3b `src/lib/zodText.ts` (hoặc trong schema chung): helper `nfcText(min, max, messages)` = NFC + `trim()` rồi kiểm độ dài; test chuỗi NFD (ví dụ "Sân" dạng tổ hợp) được lưu dạng NFC và đếm đúng số chữ (Q-QA-07)
- [x] BE-4 Module `sports`: schema, service, controller, routes (GET, POST, PUT, PATCH status) + test schema và test HTTP (401, 403, 400, 409 `SPORT_NAME_TAKEN`)
- [x] BE-5 Module `venues`: schema (`venueSchema`, `listVenuesQuery`, `statusSchema`, `idParamSchema`), `venue.hours.ts` (đếm đơn ngoài khung, test thuần gồm ca `24:00`), service + controller + routes (GET list có phân trang và đếm sân con, POST, GET :id, PUT với `HOURS_CONFLICT_BOOKINGS`, PATCH status) + test. Test thêm: `activeCourtCount` không trừ sân thuộc môn ngừng (Q-QA-04); `upcomingBookingCount` của cụm tính cả sân con đã ngừng (Q-QA-05); mô tả có `<script>` lưu nguyên văn (Q-QA-03)
- [x] BE-6 Module `courts`: `court.policy.ts` (kèm hàm `toCourtItem` tính `venueActive`, `bookable`), POST `/api/admin/venues/:id/courts`, PUT `/api/admin/courts/:id` (khoá dòng, `COURT_HAS_BOOKINGS`, `SPORT_INACTIVE`), PATCH status + test. Test thêm: mở lại sân con khi môn ngừng → 200, `bookable: false`; thêm sân con vào cụm ngừng → 201, `bookable: false` (Q-QA-06)
- [x] BE-7 Gắn 3 router vào `app.ts`; test mỗi route ghi trả 401 khi chưa đăng nhập, 403 với CUSTOMER và STAFF, dữ liệu không đổi (AC-01.5)
- [x] BE-8 Sửa `booking.service.ts` theo 2.13 (`COURT_UNAVAILABLE`), thêm test: sân con ngừng / cụm ngừng / môn ngừng → 422; sân bình thường vẫn đặt được
- [x] BE-9 Seed: `isActive` trong upsert, thêm cụm ngừng hoạt động và sân con ngừng hoạt động; chạy lại seed 2 lần không lỗi
- [x] BE-10 Postman: thêm thư mục "Admin – Cụm sân / Sân con / Môn" vào `docs/api/sports-facility.postman_collection.json`
- [x] BE-11 `npm run lint`, `npm run typecheck`, `npm test` pass

### Frontend
- [x] FE-1 Thêm shadcn `sheet`, `table`, `badge`, `select`, `textarea`, `tabs`, `alert-dialog`
- [x] FE-2 `lib/slugify.ts`, `lib/validation/venues.ts` (NFC + `trim()` cho tên / địa chỉ / mô tả như API, + parity test với schema API gồm ca NFD), `formatOpeningHours` trong `lib/format.ts`; test Vitest
- [x] FE-3 `features/venues/types.ts` (gồm `CourtItem` có `venueActive`, `bookable`; `HoursConflictDetails = { count: number }` và union lỗi theo 2.5), `api.ts` (hook query / mutation), `errors.ts` (+ type guard `isHoursConflict`, test `errors.test.ts`)
- [x] FE-4 `AdminShell` + `AdminNav` (desktop cột trái, mobile `Sheet`, mục "Sắp có", `aria-current`), gắn vào `app/admin/layout.tsx` bên trong `AreaGate`; kiểm tra 375px
- [x] FE-5 `/admin/venues` tab Cụm sân: tìm, lọc, phân trang theo URL, thẻ / bảng, 4 trạng thái
- [x] FE-6 `/admin/venues` tab Môn thể thao: danh sách, dialog thêm / đổi tên, ngừng / mở lại, 4 trạng thái
- [x] FE-7 `/admin/venues/new`: `VenueForm` (slug tự gợi ý, chọn giờ, khoá nút khi gửi, lỗi máy chủ vào từng ô)
- [x] FE-8 `/admin/venues/[id]`: form sửa (cảnh báo đổi slug, hộp thoại `HOURS_CONFLICT_BOOKINGS`), ngừng / mở lại cụm với số đơn sắp tới, 4 trạng thái + 404
- [x] FE-9 Danh sách sân con trong chi tiết: dialog thêm / sửa (khoá ô môn khi `hasBookings`), ngừng / mở lại; sân con có `isActive` nhưng `bookable = false` hiện chú thích "Môn đang ngừng – sân chưa nhận đơn" hoặc "Cụm sân đang ngừng – sân chưa nhận đơn" (Q-QA-06)
- [x] FE-10 Kiểm tra mỗi page gọi `requireArea("/admin")` đầu tiên; `npm run lint`, `npm test`, `npm run build` pass

## 7. Quyết định kiến trúc

- [ADR-0003 – Ngừng hoạt động thay vì xoá; điều kiện sân nhận đơn](../../adr/0003-ngung-hoat-dong-thay-vi-xoa.md)
- [ADR-0004 – Giờ trong ngày lưu `HH:mm` giờ Việt Nam, `24:00` là cuối ngày](../../adr/0004-gio-trong-ngay-hhmm-va-2400.md)

## 8. Câu hỏi mở của Tech Lead

Mỗi câu kèm đề xuất; không có ý kiến khác thì làm theo đề xuất.

- [ ] **TL-1 – Giờ đóng cửa tối đa (Q4):** Đề xuất cho phép `24:00` (ADR-0004). Phương án khác: tối đa `23:30`, đơn giản hơn nhưng mất ca cuối của sân mở tới nửa đêm.
- [ ] **TL-2 – Trùng tên không phân biệt dấu:** collation hiện tại coi "Sân 1" và "San 1" là trùng (tên sân con, tên môn). Đề xuất chấp nhận, không đổi collation.
- [ ] **TL-3 – API quản trị tách tiền tố `/api/admin/*`:** Đề xuất có; bước 4 làm `/api/venues` công khai riêng (chỉ trả cụm / sân đang nhận đơn), không trộn quyền vào cùng route.
- [ ] **TL-4 – Nút "Ngừng hoạt động" chỉ đặt ở trang chi tiết cụm**, không đặt trên từng dòng của danh sách, để luôn hiện số đơn sắp tới mới nhất. Đề xuất: đồng ý.
- [ ] **TL-5 – Mã lỗi khi đặt sân không nhận đơn:** đổi từ 404 hiện tại sang 422 `COURT_UNAVAILABLE` (404 chỉ khi sân không tồn tại) để giao diện báo đúng. Đề xuất: đồng ý.
- [ ] **TL-6 – Sửa giờ mở cửa khi có đơn ngoài khung (BR-05):** làm theo 2 bước (409 `HOURS_CONFLICT_BOOKINGS` → xác nhận → gửi lại `confirmOutsideHours: true`). Đề xuất: đồng ý.
- [ ] **TL-7 – Mâu thuẫn nhỏ trong requirements:** BR-02 cho địa chỉ tối đa 255 nhưng cột đang `VARCHAR(191)` → đã đưa vào migration. AC-02.2 chỉ nói "tìm theo tên", BR-12 nói "tên hoặc slug" → thiết kế tìm cả hai.

## 9. Câu hỏi QA đã chốt (2026-11-08, theo đề xuất)

| Câu | Chốt | Chỗ sửa trong thiết kế |
| --- | --- | --- |
| Q-QA-01 | Câu lỗi độ dài tên môn: "Tên môn cần từ 2 đến 50 ký tự" (cả ngắn lẫn dài) | 2.1 |
| Q-QA-02 | Chặn đặt sân ngoài giờ mở cửa **ngoài phạm vi**, làm ở bước 5 (`OUTSIDE_OPENING_HOURS`) | 2.5 |
| Q-QA-03 | Mô tả nhận và lưu nguyên văn, không lọc HTML | 2.1, mục 5 |
| Q-QA-04 | `activeCourtCount` chỉ theo cờ sân con | 2.2 |
| Q-QA-05 | `upcomingBookingCount` của cụm gồm cả sân con đã ngừng | 2.4 |
| Q-QA-06 | Cho mở lại sân con khi môn / cụm ngừng và thêm sân con vào cụm ngừng; trả `venueActive`, `sport.isActive`, `bookable` để web hiện chú thích | 2.7, 2.8, FE-9 |
| Q-QA-07 | NFC + `trim()` trong Zod trước khi kiểm độ dài và lưu (tên, địa chỉ, mô tả), cả API và web | 2.1, BE-3b, FE-2 |
| Q-QA-08 | Tìm kiếm theo hành vi collation hiện tại; tìm không dấu hoàn toàn để bước 4 nếu cần | – (không đổi) |
| Q-QA-09 | Giữ `details: { count }` dạng object, khai báo kiểu rõ ở `types.ts` | 2.5, FE-3 |
| Q-QA-10 | `upcomingBookingCount` trong response `PATCH` chỉ tham khảo; số đúng lấy từ `GET` chi tiết | 2.8 |
