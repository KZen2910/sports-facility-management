# Thiết kế: Hồ sơ dạng tab (account-tabs)

- **Slug:** `account-tabs`
- **Trạng thái:** **Đã duyệt** (2026-12-13). Mục 1–8 (US-01..05; Q1, Q3–Q15, TQ-1..7) và mục 9 (US-06, US-07 – quyết định Q2; Q16–Q20, TQ-8..10) theo đề xuất
- **Yêu cầu:** [requirements.md](requirements.md). Chỗ phụ thuộc câu trả lời ghi `[Qn]`
- **Google Doc:** KHÔNG DÙNG
- **Giao diện:** không Figma (chủ dự án chốt; `/account/*` không thuộc 5 màn hình chính). Dựng thẳng bằng shadcn/ui theo mục 4
- **ADR:** [ADR-0029](../../adr/0029-anh-ho-so-cot-fk-tren-users-va-tai-la-ap-dung.md) (Chấp nhận 2026-12-13), [ADR-0030](../../adr/0030-bang-phien-dang-nhap-sessions-va-claim-sid.md) (mới, Đề xuất – mục 9)

## 1. Tóm tắt giải pháp

Web: `/account` chuyển sang `/account/profile`; mỗi tab là một route riêng (`profile`, `password`, `ai`, `bookings`) dùng chung layout `/account` (đầu trang hồ sơ + thanh tab). API: `PATCH /api/me` nhận thêm `birthDate` (`YYYY-MM-DD`, cột `DATE`) và `gender` (enum). Ảnh hồ sơ dùng lại toàn bộ hạ tầng media-upload (multer, kiểm ảnh, sharp, `ImageStorage`, khoá `mediaLock`, job dọn) qua router mới **`/api/me/media`**. Mỗi lần tải lên **vừa tải vừa áp dụng ngay** trong một request [Q14]: kiểm + mã hoá lại + lưu Cloudinary (ngoài transaction) → transaction ngắn `users FOR UPDATE` → ảnh mới `ATTACHED`, ảnh cũ `DETACHED`. `users` lưu `avatar_media_id` / `cover_media_id` (FK, UNIQUE, nullable). Mọi response người dùng (`/api/auth/me`, đăng nhập, `PATCH /api/me`, route ảnh) trả cùng một dạng `PublicUser` có `avatarUrl` (URL hiển thị, không có storageKey / mediaId), nên header cập nhật bằng `setQueryData(["me"])`.

## 2. API

| Method | Đường dẫn | Quyền | Mô tả | User story |
| --- | --- | --- | --- | --- |
| GET | `/api/auth/me` (+ `POST /api/auth/login`, `/register`) | đã đăng nhập (giữ) | **Sửa response:** `PublicUser` thêm `birthDate`, `gender`, `avatarUrl`, `coverUrl` | US-02, US-03, BR-11 |
| PATCH | `/api/me` | mọi vai trò, chặn demo (giữ) | **Sửa body:** thêm `birthDate`, `gender` | US-02 |
| GET | `/api/me/media/status` | mọi vai trò | Tải ảnh hồ sơ có dùng được không + giới hạn theo loại ảnh + `coverAllowed` | US-03, US-04 (AC-03.6) |
| POST | `/api/me/media/avatar` | mọi vai trò, chặn demo | Tải 1 ảnh, **áp dụng ngay** làm ảnh đại diện; trả `PublicUser` | US-03 |
| DELETE | `/api/me/media/avatar` | mọi vai trò, chặn demo | Gỡ ảnh đại diện (về chữ cái đầu); trả `PublicUser` | US-03 (AC-03.3) |
| POST | `/api/me/media/cover` | **ADMIN, STAFF**, chặn demo | Tải 1 ảnh, áp dụng ngay làm ảnh bìa | US-04 |
| DELETE | `/api/me/media/cover` | **ADMIN, STAFF**, chặn demo | Gỡ ảnh bìa | US-04 |

`/api/admin/media/*` (ảnh cụm sân) **không đổi đường dẫn, quyền, response**; chỉ tách phần dùng chung (mục 2.4) – test cũ phải xanh nguyên trạng. Đổi mật khẩu, MCP tokens, đơn của tôi: giữ nguyên API.

### 2.1 Dạng `PublicUser` (dùng chung mọi response người dùng)

```ts
type PublicUser = {
  id: number; name: string; email: string; phone: string | null; role: Role; // như cũ
  birthDate: string | null;   // "YYYY-MM-DD" (ngày lịch, không giờ, không múi giờ)
  gender: "MALE" | "FEMALE" | "OTHER" | "UNDISCLOSED" | null;
  avatarUrl: string | null;   // URL hiển thị Cloudinary (transform avatar, mục 3.3); null = dùng chữ cái đầu
  coverUrl: string | null;    // chỉ ADMIN / STAFF; CUSTOMER luôn null (kể cả nếu cột còn giá trị)
};
```

- `publicUserSelect` thêm `birthDate`, `gender`, `role`, và quan hệ `avatar { select: { url, purpose, status } }`, `cover { ... }`; hàm thuần **`toPublicUser(row)`** đổi `Date` → `fromDbDate()` (`utils/time.ts`), URL → `mediaDisplayUrl(url, purpose)`. Ảnh chỉ trả khi `status = ATTACHED` và đúng `purpose` (phòng thủ; bình thường luôn đúng).
- Dùng ở mọi chỗ đang trả `PublicUser`: `auth.service` (register, login, getMe), `me.service.updateProfile`, route ảnh mới. Không trả `storageKey`, `mediaId`, `provider`. URL hiển thị có chứa `public_id` dạng uuid ngẫu nhiên (giống ảnh cụm sân) – không phải bí mật.
- Thêm 1 câu đọc theo khoá chính (Prisma tách query quan hệ) cho `/api/auth/me`; không thêm index.

### 2.2 `PATCH /api/me` (sửa)

- **Middleware giữ nguyên:** `noStore → requireAuth → demoReadonly → validate(updateProfileSchema) → controller`.
- **Body (Zod, `me.schema.ts`):** `z.object` (bỏ trường lạ: `email`, `role`, `id`, `userId`, `avatarUrl`, `avatarMediaId`... đều bị bỏ – AC-02.5)
  - `name`, `phone`: giữ nguyên `nameSchema`, `phoneSchema` (thiếu phone → xoá số, TL-8 của my-account) [Q5].
  - `birthDate?: string | null`: `""` → `null`; chuỗi phải khớp `^\d{4}-\d{2}-\d{2}$` **và** `isRealDateString()` (không 31/02) → lỗi "Ngày sinh không hợp lệ"; **không ở tương lai** so với ngày hôm nay giờ VN (`vietnamDateString(now)`) → "Ngày sinh không hợp lệ"; tuổi tròn năm (so tháng-ngày, sinh 29/02 tính sinh nhật 28/02 năm không nhuận) **10–100** → "Tuổi phải từ 10 đến 100" [Q4]. `now` đọc lúc parse (test dùng fake timer).
  - `gender?: enum | null`: một trong `MALE`, `FEMALE`, `OTHER`, `UNDISCLOSED`; `""` → `null`; khác → 400 "Dữ liệu không hợp lệ" [Q3].
  - **Ngữ nghĩa thiếu trường (TQ-3):** `birthDate` / `gender` **thiếu = giữ nguyên**, `null` hoặc `""` = xoá. Web luôn gửi đủ (ô trống gửi `null`) nên AC-02.3 đúng; client cũ chỉ gửi name + phone không vô tình xoá ngày sinh.
- **Service:** một câu `UPDATE` theo khoá chính như cũ, ghi thêm `birth_date = toDbDate(birthDate)` (nửa đêm UTC, cùng quy ước `recurring_bookings.start_date`), `gender`. Trả `toPublicUser`.
- **200:** `{ data: PublicUser }`. **Lỗi:** giữ nguyên (400 `BAD_REQUEST` có `details` theo trường, 403 `DEMO_ACCOUNT_READONLY`, 401). Không có mã lỗi mới.

### 2.3 `GET /api/me/media/status`

- Middleware: `noStore → requireAuth → controller`.
- **200:**
  ```json
  { "data": {
      "uploadEnabled": true, "reason": null,          // reason: null | "DISABLED" | "DEMO_READONLY"
      "coverAllowed": true,                           // role ∈ {ADMIN, STAFF}
      "readonly": false,                              // true = tài khoản demo (kể cả khi kho ảnh tắt); web dùng để ẩn nút đổi / xoá ảnh
      "limits": { "maxBytes": 5242880, "maxSide": 6000, "accept": ["image/jpeg","image/png","image/webp"],
                  "avatar": { "minWidth": 256, "minHeight": 256 },
                  "cover":  { "minWidth": 1200, "minHeight": 400 } } } }
  ```
- `reason` tính như `/api/admin/media/status` (`createDemoCheck`, không SQL khi danh sách demo rỗng). Không trả tên dịch vụ / cloud name.

### 2.4 `POST /api/me/media/avatar` và `POST /api/me/media/cover`

- **Chuỗi middleware (thứ tự là quy tắc, giống venue-photos):**
  `noStore → requireAuth → [cover: requireRole(ADMIN, STAFF)] → demoGuard → requireMediaEnabled → profileMediaLimiter → mediaLock.middleware → startBodyDeadline → readImageUpload → controller`, cuối router `drainThenFail`.
  - 401 / 403 (khách gọi cover) / 403 demo / 503 chưa bật **không đọc body, không tốn lượt, không gọi Cloudinary** (BR-10, AC-04.3).
  - `profileMediaLimiter`: **10 lần / 15 phút / tài khoản** [Q11], khoá `profile-media:user:<id>` (bộ đếm riêng với `media-upload:user:<id>` của ảnh cụm sân), dùng chung cho avatar + cover, đếm mọi kết quả; `NODE_ENV=test` → 1000; có `relaxedLimit`. 429 `TOO_MANY_REQUESTS` "Bạn tải ảnh quá nhanh, vui lòng thử lại sau ít phút".
  - `mediaLock`: **dùng chung instance** với venue-photos (1 lần / tài khoản, 2 / toàn hệ thống) – trần RAM sharp phải tính chung mọi loại ảnh.
  - Không có query / field chữ: loại ảnh lấy từ **đường dẫn** (2 route tường minh, không tham số `purpose` do client chọn). Body thừa field `mediaId` / `url` → multer `fields: 0` → 400 `MEDIA_FILE_REQUIRED`.
- **Tổng quát hoá (không phá venue-photos):**
  - `inspectAndReencode(input, profile = VENUE_IMAGE_PROFILE)` nhận **hồ sơ kiểm theo loại** (mặc định = ảnh cụm sân, test cũ không đổi):

    | Loại (`MediaPurpose`) | Tối thiểu (sau xoay EXIF) | Lưu lại (sharp) | Transform hiển thị |
    | --- | --- | --- | --- |
    | `VENUE_PHOTO` (giữ) | 800×500 | `fit: inside` ≤ 2560 | `c_fill,g_center,ar_16:10,w_1600,f_auto,q_auto` |
    | `USER_AVATAR` | 256×256 [Q10] | **cắt giữa 1:1**, `fit: cover`, ≤ 512×512 | `c_fill,g_center,ar_1:1,w_256,f_auto,q_auto` |
    | `PROFILE_COVER` | 1200×400 [Q10] | **cắt giữa 3:1**, `fit: cover`, ≤ 1800×600 | `c_fill,g_center,ar_3:1,w_1500,f_auto,q_auto` |

    Bảng này là `MEDIA_PROFILES` trong `lib/media/mediaLimits.ts` (một nguồn sự thật cho kiểm, `/status`, transform). Các bước khác (chữ ký đầu file, ảnh động, 6000 px, 36 MP, bỏ EXIF, WebP q85, timeout 15 s) dùng chung.
  - Câu lỗi `MEDIA_DIMENSIONS_TOO_SMALL` theo loại: "Ảnh quá nhỏ (tối thiểu 256×256 px)" / "Ảnh quá nhỏ (tối thiểu 1200×400 px)"; venue giữ câu cũ. Mã lỗi không đổi; web chọn câu theo mã + loại ảnh.
  - `mediaDisplayUrl(url, purpose = VENUE_PHOTO)` chọn transform theo bảng; mặc định giữ hành vi cũ.
  - `uploadImage({ purpose, ... })` (đã có tham số `purpose`) truyền hồ sơ kiểm theo `purpose`. Storage key `…/user-avatar/<uuid>`, `…/profile-cover/<uuid>` (đã có trong `PURPOSE_FOLDER`).
  - Tách các middleware dựng sẵn trong `media.routes.ts` thành hàm `createImageUploadChain({ limiter, lock, storage, demoGuard, bodyTimeoutMs })` trả mảng middleware; `createAdminMediaRouter` gọi lại hàm này (thứ tự giữ nguyên).
- **Service `setProfileImage({ userId, purpose, file, storage })`** (`modules/me/me.media.service.ts`):
  1. `uploadImage(...)` → ảnh `PENDING` (ngoài transaction: sharp + Cloudinary có thể mất vài giây, không giữ khoá DB khi gọi mạng).
  2. `prisma.$transaction(LOCKING_TX_OPTIONS)`:
     - `SELECT id, role, is_active, avatar_media_id, cover_media_id FROM users WHERE id = ? FOR UPDATE`. Không có → 401 `SESSION_EXPIRED`; `is_active = false` → 401 `SESSION_EXPIRED` (như requireAuth); cover mà role là CUSTOMER → 403 `FORBIDDEN` (kiểm lại trong khoá).
     - `SELECT id, status FROM media_assets WHERE id IN (new, old) ORDER BY id FOR UPDATE` (thứ tự khoá `users → media_assets` id tăng, giống `venues → media_assets`).
     - `UPDATE media_assets SET status='ATTACHED', owner_id=:userId, attached_at=UTC_TIMESTAMP(3) WHERE id=:new AND status='PENDING' AND purpose=:purpose AND uploaded_by_id=:userId` – 0 dòng (job vừa nhận dọn, không thể xảy ra trong 24 giờ) → rollback, 502 `MEDIA_STORAGE_FAILED`.
     - Ảnh cũ (nếu có): `UPDATE media_assets SET status='DETACHED', detached_at=UTC_TIMESTAMP(3) WHERE id=:old AND status='ATTACHED'`.
     - `UPDATE users SET avatar_media_id | cover_media_id = :new`.
  3. Sau commit: đọc lại `PublicUser`, trả **200** `{ data: PublicUser }`.
  - Lỗi ở bước 2 → ảnh mới nằm `PENDING`, job dọn sau 24 giờ; ảnh cũ không đổi (AC-03.6 "ảnh cũ giữ nguyên").
- **Log:** `media.upload` như cũ thêm `purpose`. Không log tên file, URL, khoá.

### 2.5 `DELETE /api/me/media/avatar` và `DELETE /api/me/media/cover`

- Middleware: `noStore → requireAuth → [cover: requireRole(ADMIN, STAFF)] → demoGuard → controller` (không đọc body, chỉ rate limit chung theo IP).
- Transaction: `users FOR UPDATE` → nếu cột đang có id: `media_assets` của id đó `FOR UPDATE` → `DETACHED` → cột `NULL`. Cột đã `NULL` → vẫn **200** (idempotent, bấm hai lần không lỗi).
- **200:** `{ data: PublicUser }`. Hoàn tác trong 24 giờ: **không làm** (không có route gắn lại; ảnh `DETACHED` bị dọn sau 24 giờ).

### 2.6 Bảng `error.code` (không có mã mới)

| HTTP | `error.code` | Khi nào | Thông báo hiển thị (web theo `error.code`) |
| --- | --- | --- | --- |
| 400 | `BAD_REQUEST` (details `birthDate`) | Ngày không tồn tại / tương lai / sai dạng | Ngày sinh không hợp lệ |
| 400 | `BAD_REQUEST` (details `birthDate`) | Tuổi ngoài 10–100 | Tuổi phải từ 10 đến 100 |
| 400 | `BAD_REQUEST` (details `gender`) | Giá trị ngoài enum | Dữ liệu không hợp lệ |
| 400 | `MEDIA_FILE_REQUIRED` | Không phải multipart / thiếu `file` / field lạ | Vui lòng chọn một ảnh |
| 401 | `UNAUTHORIZED` / `SESSION_EXPIRED` | Chưa đăng nhập / phiên hết | (chuyển `/login?next=<tab>`) |
| 403 | `FORBIDDEN` | Khách gọi `/api/me/media/cover` | Bạn không có quyền thực hiện thao tác này |
| 403 | `DEMO_ACCOUNT_READONLY` | Demo sửa hồ sơ / tải / gỡ ảnh | Tài khoản demo không được thực hiện thao tác này |
| 408 | `MEDIA_UPLOAD_TIMEOUT` | Body > 30 giây | Không tải được ảnh, vui lòng thử lại |
| 413 | `MEDIA_FILE_TOO_LARGE` | > 5 MB | Ảnh quá lớn (tối đa 5 MB) |
| 415 | `MEDIA_UNSUPPORTED_TYPE` | Sai chữ ký / ảnh động / không giải mã được | Chỉ nhận ảnh JPG, PNG hoặc WebP |
| 422 | `MEDIA_DIMENSIONS_TOO_LARGE` | Cạnh > 6000 px | Ảnh có kích thước quá lớn (tối đa 6000 px mỗi cạnh) |
| 422 | `MEDIA_DIMENSIONS_TOO_SMALL` | Dưới tối thiểu theo loại | Ảnh quá nhỏ (tối thiểu 256×256 px) / (tối thiểu 1200×400 px) |
| 429 | `TOO_MANY_REQUESTS` | > 10 lần / 15 phút / tài khoản | Bạn tải ảnh quá nhanh, vui lòng thử lại sau ít phút |
| 429 | `MEDIA_UPLOAD_IN_PROGRESS` | Đang có 1 lần tải ảnh (mọi loại) chưa xong | Đang tải một ảnh khác, vui lòng chờ |
| 502 | `MEDIA_STORAGE_FAILED` | Cloudinary lỗi / quá 20 giây / mất ảnh trước khi gắn | Không tải được ảnh, vui lòng thử lại |
| 503 | `MEDIA_DISABLED` | Chưa cấu hình khoá ảnh | Chức năng tải ảnh chưa được bật |
| 503 | `SERVER_BUSY` | Toàn hệ thống đã 2 lần xử lý ảnh | Hệ thống đang bận, vui lòng thử lại |

AC-03.5 "gắn ảnh của người khác / sai loại / URL tự do": API **không có đầu vào nào** nhận `mediaId` hay URL cho ảnh hồ sơ (gửi kèm bị bỏ / 400 `MEDIA_FILE_REQUIRED`); ảnh avatar không gắn được vào cụm sân vì `applyVenueImages` đòi `purpose = VENUE_PHOTO`. Câu "Ảnh không hợp lệ hoặc đã bị gỡ…" vì vậy không xuất hiện ở hồ sơ (xem TQ-1).

### 2.7 Luồng tải ảnh hồ sơ (tải là áp dụng)

```mermaid
sequenceDiagram
    participant C as Client (XHR)
    participant A as API
    participant S as ImageStorage (Cloudinary)
    participant D as MySQL
    C->>A: POST /api/me/media/cover (multipart, file)
    A->>A: requireAuth, requireRole(ADMIN,STAFF), demoGuard, enabled?, limiter 10/15', mediaLock
    alt 401 / 403 FORBIDDEN / 403 DEMO / 503 / 429
        A-->>C: lỗi (không đọc body, rút bỏ body ≤ 2 giây)
    end
    A->>A: multer ≤ 5 MB → chữ ký → sharp metadata → tối thiểu 1200×400 → cắt giữa 3:1, WebP, bỏ EXIF
    alt Sai định dạng / kích thước
        A-->>C: 413 / 415 / 422 (ảnh cũ giữ nguyên)
    end
    A->>D: INSERT media_assets (PROFILE_COVER, UPLOADING)
    A->>S: upload(key, buffer) ≤ 20 giây
    alt Lỗi lưu ảnh
        A-->>C: 502 MEDIA_STORAGE_FAILED (ảnh cũ giữ nguyên)
    end
    A->>D: UPDATE media_assets SET status = PENDING
    A->>D: BEGIN; SELECT ... FROM users WHERE id = ? FOR UPDATE
    alt Không còn tài khoản / ngừng hoạt động / không còn quyền
        A->>D: ROLLBACK (ảnh mới PENDING → job dọn sau 24 giờ)
        A-->>C: 401 SESSION_EXPIRED / 403 FORBIDDEN
    end
    A->>D: SELECT ... FROM media_assets WHERE id IN (new, old) ORDER BY id FOR UPDATE
    A->>D: UPDATE media_assets SET ATTACHED, owner_id WHERE id = new AND status = PENDING
    alt 0 dòng (job đã nhận dọn)
        A->>D: ROLLBACK
        A-->>C: 502 MEDIA_STORAGE_FAILED
    else
        A->>D: UPDATE media_assets SET DETACHED, detached_at WHERE id = old AND status = ATTACHED
        A->>D: UPDATE users SET cover_media_id = new; COMMIT
        A-->>C: 200 { data: PublicUser (coverUrl mới) }
    end
```

## 3. Database

### 3.1 Thay đổi Prisma

- **Thêm** enum `Gender { MALE FEMALE OTHER UNDISCLOSED }` (nhãn web: Nam, Nữ, Khác, Không muốn nói) [Q3].
- **Thêm cột `users`** (đều nullable, không UPDATE dữ liệu cũ):

| Trường Prisma | Cột | Kiểu | Ghi chú |
| --- | --- | --- | --- |
| `birthDate` | `birth_date` | `DateTime? @db.Date` | ngày lịch; ghi `toDbDate("YYYY-MM-DD")` (nửa đêm UTC), đọc `fromDbDate()` – cùng quy ước `recurring_bookings.start_date` |
| `gender` | `gender` | `Gender?` | NULL = chưa chọn (khác `UNDISCLOSED`) |
| `avatarMediaId` | `avatar_media_id` | `Int? @unique` FK → `media_assets.id`, `onDelete: SetNull` | relation `"UserAvatar"` |
| `coverMediaId` | `cover_media_id` | `Int? @unique` FK → `media_assets.id`, `onDelete: SetNull` | relation `"UserCover"`; chỉ ADMIN / STAFF ghi được |

- `MediaAsset` thêm quan hệ ngược `avatarOf User? @relation("UserAvatar")`, `coverOf User? @relation("UserCover")`. Vì giữa `User` và `MediaAsset` giờ có 3 quan hệ, quan hệ cũ phải đặt tên: `uploadedBy User @relation("MediaUploader", ...)` / `mediaAssets MediaAsset[] @relation("MediaUploader")` – **chỉ đổi trong schema, không đổi cột / FK trong DB** (kiểm bằng migration sinh ra không có `DROP FOREIGN KEY` của `uploaded_by_id`).
- `media_assets` **không đổi cấu trúc**; với `USER_AVATAR` / `PROFILE_COVER`, `owner_id = users.id` (đã chú thích sẵn). Sửa chú thích enum `MediaPurpose` ("đang dùng bởi account-tabs").
- **Vì sao cột FK trên `users` (không chỉ `owner_id` đa hình, không chuỗi `m:<id>`):** UNIQUE + FK để DB bảo đảm "1 avatar / 1 ảnh bìa đang dùng" và không trỏ tới ảnh không tồn tại; đọc avatar cho `/api/auth/me` (mỗi lần render trang riêng tư) là tra khoá chính, không cần tìm `media_assets WHERE purpose AND owner_id AND status`; khoá `users FOR UPDATE` là chỗ xếp hàng tự nhiên cho hai lần đổi ảnh cùng lúc. Venue giữ `m:<id>` vì có thứ tự + trộn ảnh mẫu. Chi tiết: ADR-0029.
- `onDelete: SetNull`: job dọn không bao giờ xoá ảnh `ATTACHED`, nhưng nếu dữ liệu lệch thì người dùng rơi về chữ cái đầu thay vì trỏ tới ảnh đã xoá.
- **Tên migration:** `account_profile_fields` (`ALTER TABLE users ADD COLUMN ...` ×4 + 2 UNIQUE INDEX + 2 FK). Sau đó `npx prisma generate`. Seed không đổi (TQ-5).

### 3.2 ERD

```mermaid
erDiagram
    users ||--o{ media_assets : "tải lên (uploaded_by_id)"
    users |o--o| media_assets : "ảnh đại diện (avatar_media_id, UNIQUE)"
    users |o--o| media_assets : "ảnh bìa (cover_media_id, UNIQUE)"
    users {
        int id PK
        varchar email UK
        varchar name
        varchar phone
        enum role
        boolean is_active
        int token_version
        date birth_date "MỚI, NULL"
        enum gender "MỚI: MALE | FEMALE | OTHER | UNDISCLOSED | NULL"
        int avatar_media_id FK "MỚI, UNIQUE, NULL"
        int cover_media_id FK "MỚI, UNIQUE, NULL"
    }
    media_assets {
        int id PK
        enum purpose "VENUE_PHOTO | USER_AVATAR | PROFILE_COVER"
        enum status "UPLOADING | PENDING | ATTACHED | DETACHED | DELETING"
        varchar storage_key UK
        varchar url
        int width
        int height
        int owner_id "users.id khi USER_AVATAR / PROFILE_COVER"
        int uploaded_by_id FK
        datetime attached_at
        datetime detached_at
    }
```

### 3.3 Lưu trữ và job dọn

- `ImageStorage`, Cloudinary, bản giả cho test: **không đổi**. Biến môi trường: không thêm.
- Job `media.maintenance`: **không đổi** – đã dọn mọi `purpose` (PENDING > 24 giờ, DETACHED > 24 giờ). Tài khoản ngừng hoạt động: ảnh vẫn `ATTACHED`, job không chạm (BR-08).
- README mục Strict transformations: thêm 2 chuỗi transform avatar / cover ở bảng 2.4.

## 4. Frontend

### 4.1 Màn hình

Không màn hình nào thuộc **5 màn hình chính** → **không Figma** (chủ dự án đã chốt).

| Màn hình | Đường dẫn | Server / Client | API dùng | Ghi chú (SEO, 4 trạng thái) |
| --- | --- | --- | --- | --- |
| Chuyển hướng | `/account` | Server: `redirect("/account/profile")` | – | `next` cũ `/login?next=/account` vẫn tới được tab mặc định |
| Khung hồ sơ (dùng chung) | `app/account/layout.tsx` | Server layout + Client `AccountShell` | `useMe()` (`/api/auth/me`) | noindex (giữ `privateMetadata`); đầu trang: dải bìa + avatar + tên + email, **không vai trò**; thanh tab |
| Thông tin cá nhân | `/account/profile` | Server page (`requireArea`) + Client form | `PATCH /api/me`, `GET /api/me/media/status`, `POST/DELETE /api/me/media/avatar`, `.../cover` | h1 "Thông tin cá nhân", `title` "Thông tin cá nhân" |
| Đổi mật khẩu | `/account/password` | như trên | `POST /api/me/password` (giữ) | h1 "Đổi mật khẩu"; form cũ chuyển chỗ |
| Kết nối ứng dụng AI | `/account/ai` | như trên | MCP tokens (giữ) | h1 "Kết nối ứng dụng AI"; `McpSection` giữ 4 trạng thái |
| Đơn đặt | `/account/bookings` (giữ) | giữ | giữ | Chỉ CUSTOMER; giữ h1 "Đơn của tôi" và thanh tab con sắp tới / đã qua / đã huỷ |
| Header | mọi trang | Client (`UserNav`, `AccountTrigger`, `AccountDropdown`, `AccountDrawer`) | `useMe()` | Avatar 32 px thay icon `UserRound` |

`/account/abc` → không có route → `not-found` chung. Mỗi tab có `page.tsx` riêng gọi `requireArea(...)` đầu tiên (giữ quy tắc TB-2), `metadata.title` riêng.

### 4.2 Thành phần chính

- `features/account/tabs.ts` (thuần, có test): `ACCOUNT_TABS = [{ slug: "profile", label: "Thông tin cá nhân" }, { slug: "password", label: "Đổi mật khẩu" }, { slug: "ai", label: "Kết nối ứng dụng AI" }, { slug: "bookings", label: "Đơn đặt", roles: ["CUSTOMER"] }]`, `tabsFor(role)`, `activeTab(pathname)` (khớp tiền tố để `/account/bookings?tab=past` vẫn đánh dấu Đơn đặt).
- `components/account-shell.tsx` (Client): `ProfileHeader` + `AccountTabs` + `children`. `< 1024px`: `nav aria-label="Hồ sơ"` cuộn ngang (`overflow-x-auto`, `whitespace-nowrap`, snap), `scrollIntoView({ inline: "center" })` tab đang chọn khi mount; `≥ 1024px`: cột trái (`lg:grid lg:grid-cols-[220px_1fr]`) [Q12]. Tab là `next/link` có `aria-current="page"` (danh sách liên kết, không phải `role="tablist"` – mỗi tab là một trang, phím Tab / Enter là đủ).
- `components/profile-header.tsx`: dải bìa 3:1 (`coverUrl` qua `isAllowedMediaUrl` → `next/image fill`, `sizes="(min-width:1024px) 1024px, 100vw"`; không có → nền `bg-primary/…` theo chủ đề) [Q8]; avatar 96 px (mobile) / 128 px (≥ 640px) chồng mép dưới; tên (không phải h1 – h1 thuộc từng tab), email. Nút "Đổi ảnh bìa" / "Xoá ảnh bìa" chỉ khi `coverAllowed`.
- `components/user-avatar.tsx` (dùng chung header + hồ sơ): `next/image` với `avatarUrl` hợp lệ, `alt="Ảnh đại diện của <tên>"`; `onError` hoặc URL không hợp lệ → `InitialsAvatar`. Kích thước cố định qua prop (`32 | 96 | 128`) nên không xê dịch bố cục.
- `lib/avatar.ts` (thuần, có test): `initialOf(name)` = chữ cái đầu của **từ cuối** sau `trim` + NFC, viết hoa theo `vi` ("Nguyễn Văn An" → "A", "  " → "?") [Q7]; `avatarColor(id)` chọn từ bảng 8 màu đạt tương phản AA với chữ trắng, theo `id % 8`.
- `components/avatar-field.tsx`, `cover-field.tsx`: `<label>` + `input type="file" accept="image/jpeg,image/png,image/webp"` ẩn trực quan; mô tả "JPG, PNG hoặc WebP, tối đa 5 MB, tối thiểu 256×256 px" (`aria-describedby`); khi đang tải: xem trước `URL.createObjectURL`, `role="progressbar"`, nút "Huỷ"; xong → `setQueryData(["me"], user)` (header đổi ngay, BR-11); "Xoá ảnh" mở `AlertDialog` xác nhận → `DELETE`. Khoá cả khu vực khi `uploadEnabled = false` + câu theo `reason` ("Chức năng tải ảnh chưa được bật" / "Tài khoản demo chỉ xem"). Nút icon có `aria-label` ("Đổi ảnh đại diện", "Xoá ảnh đại diện"...). Thông báo kết quả qua `aria-live="polite"`.
- `hooks/use-image-upload.ts` (venues): **tổng quát hoá không đổi hành vi cũ** – `ImageUploadQueue` nhận thêm `options = { endpoint = UPLOAD_ENDPOINT, parse = parseUploadedMedia }` (generic `T`); test cũ giữ nguyên. Hồ sơ dùng `endpoint: "/api/me/media/avatar" | "/api/me/media/cover"`, `parse = isCurrentUser`. Có thể dời file sang `web/src/lib/upload/` (chỉ đổi import).
- `profile-form.tsx`: thêm ô "Ngày sinh" (text `inputMode="numeric"`, placeholder `dd/mm/yyyy`, tự chèn `/`; đổi `dd/MM/yyyy` ↔ `YYYY-MM-DD` bằng `parseVnDateInput` / `formatVnDate` trong `lib/format.ts`) và "Giới tính" (`RadioGroup` 4 lựa chọn + "Bỏ chọn", hoặc `Select` có mục "Chưa chọn"); ô trống gửi `null`. Email hiện dạng chỉ đọc (`readOnly`, không phải input bị khoá màu xám khó đọc) [Q6]. Tài khoản demo: biết từ `/api/me/media/status.reason === "DEMO_READONLY"` → hiện sẵn "Tài khoản demo chỉ xem", khoá "Lưu thay đổi" [Q9].
- `lib/validation/account.ts`: thêm `birthDateSchema`, `genderSchema` cùng câu với API (mở rộng `account.parity.test.ts`). `CurrentUser` + `isCurrentUser` thêm 4 trường (`isCurrentUser` chấp nhận thiếu trường mới → coi như `null`, để cookie / bản API cũ không làm hỏng header khi deploy lệch).
- `hooks/use-unsaved-guard.ts` [Q13]: tab profile / password khi form `isDirty`: `beforeunload` (tải lại, đóng tab) + chặn click trên link tab / header bằng `confirm("Bạn có thay đổi chưa lưu. Rời trang?")`. Giới hạn: nút Back của trình duyệt trong App Router không chặn được tin cậy → chấp nhận (TQ-4).
- Đổi `/login?next=/account` trong `mcp-section.tsx`, `mcp-token-list.tsx`, `create-token-dialog.tsx`, `change-password-form.tsx`, `features/account/errors.ts` → dùng `usePathname()` (đúng tab đang mở, AC-01.7, AC-05.3).
- `lib/error-messages.ts`: thêm câu ngày sinh / giới tính, câu `MEDIA_DIMENSIONS_TOO_SMALL` theo loại ảnh (hàm `mediaErrorMessage(code, kind)`).
- Header: `AccountTrigger` nhận `user` (thay `name`), hiện `UserAvatar size=32`; đầu `AccountDropdown` và `AccountDrawer` hiện avatar + tên; dòng "<Vai trò> · <email>" giữ nguyên [Q15].
- TanStack Query: `useMe()` (giữ), `useProfileMediaStatus()` (`["me","media-status"]`, `staleTime` 5 phút – key bắt đầu `["me", …]` nên bị xoá khi đổi phiên đúng như `isMeQueryKey`), `useUpdateProfile()` (giữ, `setQueryData`), `useRemoveProfileImage(kind)` (mutation DELETE).

### 4.3 Bốn trạng thái

| Tab / khu vực | Đang tải | Lỗi | Rỗng | Có dữ liệu |
| --- | --- | --- | --- | --- |
| Khung hồ sơ | `loading.tsx`: skeleton dải bìa + vòng tròn avatar + 2 dòng + thanh tab | `error.tsx` "Thử lại" (giữ) | không có (luôn có người dùng) | đầu trang + tab |
| Thông tin cá nhân | skeleton form | lỗi `media/status` → khu vực ảnh khoá + "Không kiểm tra được chức năng tải ảnh" + "Thử lại"; form chữ vẫn dùng được | chưa có avatar → chữ cái đầu + "Tải ảnh lên"; chưa có bìa → nền mặc định | form điền sẵn |
| Đổi mật khẩu | không lấy dữ liệu (form) | lỗi gửi theo `error.code` (giữ) | – | – |
| Kết nối ứng dụng AI | giữ `McpSection` (đủ 4 trạng thái) | | | |
| Đơn đặt | giữ | | | |

375px: đầu trang cao ~125 px bìa + avatar 96 px; nút thao tác ≥ 44 px; form một cột.

## 5. Rủi ro và cách xử lý

| Rủi ro | Cách xử lý |
| --- | --- |
| Phá API / test ảnh cụm sân khi tổng quát hoá | Tham số mới đều có **mặc định = hành vi venue** (`inspectAndReencode`, `mediaDisplayUrl`, `ImageUploadQueue`); không đổi path, quyền, response `/api/admin/media/*`; chạy nguyên bộ test media + venue trước khi thêm test mới |
| Khách tải ảnh bìa | `requireRole(ADMIN, STAFF)` trên route **trước** đọc body, kiểm lại role trong transaction; `coverUrl` luôn `null` với CUSTOMER |
| Gắn ảnh của người khác / sai loại | Không có đầu vào `mediaId` / URL; ảnh do chính request tạo; UPDATE có điều kiện `uploaded_by_id = userId AND purpose AND status = PENDING`; venue chỉ nhận `VENUE_PHOTO` |
| Hai lần đổi ảnh cùng lúc (2 tab) | `mediaLock` 1 / tài khoản (429); dù lọt, `users FOR UPDATE` xếp hàng, lần sau thấy ảnh trước là "cũ" → `DETACHED`. Không bao giờ có 2 ảnh `ATTACHED` cùng loại cho 1 người (UNIQUE + transaction) |
| Deadlock | Thứ tự khoá `users → media_assets (id tăng)`; đặt sân khoá `courts → users`, đổi mật khẩu / MCP chỉ `users`, job chỉ `media_assets` (DELETE ảnh `DETACHED` không còn dòng `users` trỏ tới) → không vòng chờ. Không gọi Cloudinary khi đang giữ khoá |
| Huỷ (abort XHR) khi server đã nhận đủ file | Server vẫn xử lý và có thể áp dụng ảnh. Web sau khi huỷ gọi `invalidateQueries(["me"])` để hiện đúng trạng thái thật; nút "Huỷ" chỉ hiện trong lúc gửi body (trước 100%) |
| Ngày sinh lệch 1 ngày | Cột `DATE`, ghi `toDbDate` (UTC 00:00), đọc `fromDbDate`, wire `YYYY-MM-DD`; không bao giờ `new Date("YYYY-MM-DD")` theo giờ máy ở web. Test round-trip `2000-02-29`, `1990-12-31` với `TZ=Asia/Ho_Chi_Minh` và `TZ=America/New_York`. Tuổi tính theo **ngày VN hôm nay** |
| `/api/auth/me` chậm hơn | Thêm 1 query tra khoá chính (quan hệ avatar / cover); đo trong test int, chấp nhận |
| Header giật khi ảnh tải | Ô avatar kích thước cố định, chữ cái đầu hiện ngay, ảnh `next/image` cùng kích thước; `onError` rơi về chữ cái |
| Lộ dữ liệu | Không trả `storageKey`, `mediaId`; ngày sinh chỉ trả cho chính chủ (không có ở API admin / công khai trong chức năng này); không log ngày sinh |
| Hạn mức Cloudinary | Chặn demo; 10 lần / 15 phút; avatar lưu ≤ 512 px, bìa ≤ 1800×600 (~50–250 KB); job dọn 24 giờ |
| Tiền | Không liên quan |

## 6. Danh sách task

### Backend
- [ ] **BE-1** Migration `account_profile_fields`: enum `Gender`, 4 cột `users`, 2 UNIQUE + FK `SetNull`, đặt tên quan hệ `MediaUploader`; kiểm SQL sinh ra chỉ `ADD COLUMN` / `ADD INDEX` / `ADD CONSTRAINT`. `prisma generate`. Test tĩnh migration (như `migration.static.test.ts`).
- [ ] **BE-2** `MEDIA_PROFILES` trong `mediaLimits.ts`; `inspectAndReencode(input, profile)` (cắt `fit: cover` cho avatar / cover); `mediaDisplayUrl(url, purpose)`; câu tối thiểu theo loại. Unit test: venue y hệt cũ; avatar 255×300 → 422, 256×256 OK, 4000×1000 → 512×512 (hoặc nhỏ hơn) vuông; cover 1199×400 / 1200×399 → 422, ảnh dọc 1200×2000 → 3:1; EXIF bị bỏ.
- [ ] **BE-3** `toPublicUser` + `publicUserSelect` mới; áp vào register / login / getMe / updateProfile. Test: dạng response đủ 10 trường, không có `storageKey` / `mediaId`; `coverUrl` null với CUSTOMER; ảnh không `ATTACHED` → `null`.
- [ ] **BE-4** `PATCH /api/me`: `birthDateSchema`, `genderSchema` (fake timer cho tuổi 10 / 100, 29/02, tương lai, 31/02, sai dạng), thiếu = giữ / `null` / `""` = xoá; demo 403 giữ nguyên. Round-trip ngày qua 2 múi giờ.
- [ ] **BE-5** Tách `createImageUploadChain` khỏi `media.routes.ts`; `profileMediaLimiter` (10 / 15 phút, khoá riêng). Toàn bộ test media / venue cũ xanh không sửa.
- [ ] **BE-6** `modules/me/me.media.routes.ts`, `.controller.ts`, `.service.ts` (`setProfileImage`, `removeProfileImage`); mount `app.use("/api/me/media", ...)` **trước** `/api/me`. Test int: 401; khách → cover 403 không đọc body; demo 403 (cả DELETE) không tốn lượt; 503 chưa bật; 429 (limiter nhỏ, và độc lập với bộ đếm venue); 400/408/413/415/422; 502 (fake `failNext`) → ảnh cũ giữ `ATTACHED`; 200 → ảnh mới `ATTACHED owner_id = user`, ảnh cũ `DETACHED`; DELETE → `DETACHED`, cột NULL (DELETE cũng qua limiter `profile-media:user:<id>` sau demoGuard, L-3), DELETE lần hai 200; 2 POST avatar song song (`Promise.all`, lock nới) → đúng 1 ảnh `ATTACHED`; job dọn xoá ảnh `DETACHED` > 24 giờ của avatar nhưng không đụng ảnh đang dùng; `GET /status` (coverAllowed theo vai trò, reason).
- [ ] **BE-7** OpenAPI (`openapi.routes.ts`, `npm run openapi`), Postman thư mục "Hồ sơ – ảnh", README (transform Strict mới). Typecheck + lint + test.

### Frontend
- [ ] **FE-1** `lib/avatar.ts` (`initialOf`, `avatarColor`), `lib/format.ts` (`formatVnDate` cho chuỗi `YYYY-MM-DD`, `parseVnDateInput`), `lib/validation/account.ts` (ngày sinh, giới tính) + parity test với API; `CurrentUser` / `isCurrentUser` mới. Unit test.
- [ ] **FE-2** `UserAvatar` + gắn vào `AccountTrigger`, `AccountDropdown`, `AccountDrawer` (kích thước cố định, ảnh lỗi → chữ cái). Cập nhật test header / drawer.
- [ ] **FE-3** Route: `/account` → redirect; `app/account/{profile,password,ai}/page.tsx` (+ `metadata.title`, `requireArea`); `AccountShell`, `AccountTabs` (`tabsFor`, `activeTab`, cuộn ngang / cột trái), `ProfileHeader`, `loading.tsx` mới. Bỏ `ProfilePage` cũ. Test: tab theo vai trò, `aria-current`, đúng 1 h1 mỗi tab.
- [ ] **FE-4** Tổng quát hoá `ImageUploadQueue` (endpoint + parse, mặc định cũ; test venue không đổi). `AvatarField`, `CoverField`, `useProfileMediaStatus`, `useRemoveProfileImage`; khoá khi chưa bật / demo; câu lỗi theo `error.code` + loại.
- [ ] **FE-5** `ProfileForm` thêm ngày sinh, giới tính, email chỉ đọc, khoá demo; `useUnsavedGuard` cho profile / password; đổi mọi `next=/account` sang tab hiện tại.
- [ ] **FE-6** E2E Playwright (CI không có Cloudinary → giả lập `POST/DELETE /api/me/media/*` và `/status` bằng `page.route`): 375px thanh tab cuộn, đổi tab + Back, 404 `/account/abc`, khách không thấy Đổi ảnh bìa, lưu ngày sinh, avatar mới hiện ở header không tải lại. `npm run lint`, `npm run build`.

## 7. Quyết định kiến trúc

- [ADR-0029: Ảnh hồ sơ – cột FK trên `users` và "tải là áp dụng"](../../adr/0029-anh-ho-so-cot-fk-tren-users-va-tai-la-ap-dung.md) – **Chấp nhận** (2026-12-13). Bổ sung (không thay thế) ADR-0028.
- [ADR-0030: Bảng phiên đăng nhập `sessions` và claim `sid`](../../adr/0030-bang-phien-dang-nhap-sessions-va-claim-sid.md) – **Đề xuất** (mục 9). Bổ sung ADR-0008, thay một phần ADR-0002.

## 8. Câu hỏi cho chủ dự án (thêm ngoài Q1–Q15) – đã chốt 2026-12-13 theo đề xuất

- [x] **TQ-1 – Q14: tải là áp dụng ngay, một request** (`POST /api/me/media/avatar` vừa lưu ảnh vừa gắn). *Đề xuất: đồng ý.* Lý do: đúng đề xuất Q14 của BA; ít bước (không cần trạng thái "ảnh chờ lưu" ở web), không có đầu vào `mediaId` nên không thể gắn ảnh của người khác; ảnh `PENDING` chỉ còn tồn tại vài trăm ms giữa upload và transaction. Nếu chủ dự án muốn ảnh **chỉ áp dụng khi bấm Lưu**: đổi sang `POST /api/me/media/{avatar|cover}` trả `mediaId` (PENDING) + `PATCH /api/me` nhận `avatarMediaId` / `coverMediaId` (kiểm như venue: PENDING của chính mình, đúng purpose) – thêm khoảng 1 ngày việc, lúc đó câu "Ảnh không hợp lệ hoặc đã bị gỡ" của AC-03.5 mới dùng tới.
- [x] **TQ-2 – Cắt ảnh ở máy chủ khi lưu** (avatar 1:1 ≤ 512 px, bìa 3:1 ≤ 1800×600, cắt giữa). *Đề xuất: đồng ý* – nhẹ hạn mức, URL hiển thị đơn giản. Mất phần ảnh ngoài khung (không cần vì không có công cụ cắt / BR-06).
- [x] **TQ-3 – `PATCH /api/me` thiếu `birthDate` / `gender` = giữ nguyên** (khác `phone`: thiếu = xoá, giữ như cũ để không phá test). *Đề xuất: đồng ý.* Web luôn gửi đủ nên AC-02.3 vẫn đúng.
- [x] **TQ-4 – Q13 cảnh báo rời trang:** chặn được tải lại / đóng tab / bấm tab / link header; **không** chặn được nút Back của trình duyệt (App Router chưa có API chặn điều hướng). *Đề xuất: chấp nhận giới hạn này.*
- [x] **TQ-5 – Q9 seed avatar cho tài khoản demo:** seed không gọi Cloudinary (không có khoá trong CI / máy dev). *Đề xuất: không seed avatar* – demo hiện chữ cái đầu; ảnh README chụp bằng tài khoản không phải demo.
- [x] **TQ-6 – Gỡ ảnh không có hoàn tác** (ảnh gỡ bị dọn sau 24 giờ, không có nút "Hoàn tác"). *Đề xuất: đồng ý* – đã có hộp xác nhận trước khi xoá.
- [x] **TQ-7 – Rate limit 10 lần / 15 phút dùng chung avatar + bìa**, khoá đồng thời dùng chung với ảnh cụm sân (Quản lý đang tải ảnh cụm sân thì tải avatar nhận 429 "Đang tải một ảnh khác"). *Đề xuất: đồng ý.*

**Ghi chú về requirements (không tự sửa):**
- AC-03.2 ghi "tải xong **và bấm Lưu** [Q14]" trong khi đề xuất Q14 là áp dụng ngay – thiết kế theo đề xuất Q14 (áp dụng ngay, TQ-1); nếu duyệt thì nên sửa câu AC-03.2.
- AC-03.5 "gắn ảnh của người khác / sai loại / URL tự do → Ảnh không hợp lệ…": với TQ-1 không có đường gắn nào như vậy; QA kiểm bằng cách gửi kèm `mediaId` / `url` và xác nhận bị từ chối (400 `MEDIA_FILE_REQUIRED`) hoặc bị bỏ qua (`PATCH /api/me`), không có câu "Ảnh không hợp lệ".
- BR-04 ghi giá trị giới tính bằng tiếng Việt; API dùng mã `MALE | FEMALE | OTHER | UNDISCLOSED`, web hiện nhãn tiếng Việt.
- AC-01.4 Nhân viên / Quản lý mở `/account/bookings` "giữ hành vi hiện tại (báo không có quyền)": layout bookings đã có `AreaGate` CUSTOMER – giữ; trang vẫn nằm trong khung hồ sơ (đầu trang + tab, không có tab Đơn đặt).

---

## 9. Bổ sung theo Q2 (2026-12-13): tab Thông báo (US-06) và Phiên đăng nhập (US-07) – Nháp

Mục 1–8 đã duyệt **giữ nguyên**, trừ các chỗ mục này ghi rõ "sửa" (`ACCOUNT_TABS`, `POST /api/auth/logout`, đổi mật khẩu, ngừng / đặt lại mật khẩu). Thiết kế theo **đề xuất mặc định của BA** cho Q16–Q20; chỗ phụ thuộc câu trả lời ghi `[Qn]`.

### 9.1 Tóm tắt giải pháp

- **Thông báo:** 2 cột boolean trên `users` (`notify_booking_confirmed`, `notify_self_cancelled`, mặc định `TRUE`) cho 2 nhóm tắt được N1, N2; nhóm N3 bắt buộc nên không có cột. Bảng có kiểu `EMAIL_GROUP_OF: { [K in EmailKind]: EmailGroup }`: thêm `EmailKind` mới mà quên xếp nhóm thì lỗi biên dịch. Dispatcher kiểm tuỳ chọn **ngay sau khi nạp dữ liệu, trước `recipientGuard` và SMTP**. Loader vốn đã đọc dòng `users` của người nhận, chỉ cần thêm 2 cột nên **không thêm truy vấn**. Thư bị bỏ ghi log `skipped reason=opted_out` và không tính hạn mức. API `GET` / `PATCH /api/me/notification-preferences` chỉ cho CUSTOMER [Q17].
- **Phiên:** bảng mới `sessions`; JWT thêm claim **`sid`** (= `sessions.id`, 22 ký tự ngẫu nhiên). `requireAuth` thay câu `users.findUnique` bằng **một** câu `sessions JOIN users` theo khoá chính, nên vẫn chỉ 1 truy vấn đọc mỗi request. `last_seen_at` được ghi tối đa 1 lần / 5 phút / phiên bằng câu `UPDATE` có điều kiện, không chặn response. `token_version` **giữ nguyên** làm "thế hệ của cả tài khoản" (ADR-0008). Mọi đường đang tăng `token_version` nay **cũng** thu hồi dòng `sessions`, để danh sách đúng và đóng SSE; đổi mật khẩu vẫn giữ phiên hiện tại. Danh sách / thu hồi qua `/api/me/sessions` dùng **`public_id` riêng**, không bao giờ trả `sid`. Chi tiết lựa chọn: ADR-0030.

### 9.2 API mới / sửa

| Method | Đường dẫn | Quyền | Mô tả | US |
| --- | --- | --- | --- | --- |
| GET | `/api/me/notification-preferences` | **CUSTOMER** [Q17] (demo xem được) | Các nhóm email + trạng thái + `emailDeliveryEnabled` | US-06 |
| PATCH | `/api/me/notification-preferences` | **CUSTOMER**, chặn demo [Q18], 30 / 15 phút / tài khoản | Bật / tắt **một** nhóm; trả lại như GET | US-06 |
| GET | `/api/me/sessions` | mọi vai trò (demo: chỉ thấy phiên hiện tại [Q18]) | Phiên còn hiệu lực của chính mình | US-07 |
| DELETE | `/api/me/sessions/:id` | mọi vai trò, chặn demo, 20 / 15 phút / tài khoản | Thu hồi một phiên (`:id` = `publicId`) | US-07 |
| DELETE | `/api/me/sessions` | mọi vai trò, chặn demo, chung bộ đếm trên | Thu hồi mọi phiên **khác** phiên hiện tại | US-07 |
| POST | `/api/auth/login`, `/register` | **sửa** | Tạo dòng `sessions` + ký JWT có `sid`; áp trần 10 phiên; thu hồi phiên của cookie đang gửi kèm (nếu có) | BR-16 |
| POST | `/api/auth/logout` | **sửa** (vẫn luôn 204, không cần đăng nhập) | Thu hồi phiên ở máy chủ nếu cookie hợp lệ, đóng SSE, xoá cookie | AC-07.4, BR-16 |
| POST | `/api/me/password` | **sửa** (response giữ nguyên) | Thêm: thu hồi mọi phiên khác trong cùng transaction; cookie mới giữ `sid` cũ | AC-07.5, BR-17 |

Mount: các route mới gắn **trong** `createMeRouter` (router đã có `noStore, requireAuth` ở đầu), không cần đổi thứ tự mount.

#### 9.2.1 `GET /api/me/notification-preferences`

- Middleware: `noStore → requireAuth → requireRole(CUSTOMER) → controller`.
- **200:**
  ```json
  { "data": {
      "emailDeliveryEnabled": true,
      "groups": [
        { "key": "bookingConfirmation", "enabled": true,  "required": false },
        { "key": "selfCancellation",    "enabled": false, "required": false },
        { "key": "venueChanges",        "enabled": true,  "required": true }
      ] } }
  ```
  Thứ tự cố định theo BR-13. Tên và mô tả nhóm là chữ của web, API không trả. `emailDeliveryEnabled = isEmailDeliveryEnabled()`: hàm mới trong `dispatcher.ts`, trả `transport !== null` (`NODE_ENV=test` → `true`), phục vụ AC-06.6. Không trả cấu hình SMTP.

#### 9.2.2 `PATCH /api/me/notification-preferences`

- Middleware: `noStore → requireAuth → requireRole(CUSTOMER) → demoReadonly → notificationPrefsLimiter → validate(updateNotificationPrefSchema) → controller`. 403 vì vai trò hoặc demo **không tốn lượt**.
- **Body (Zod):** `z.object({ group: z.enum(["bookingConfirmation", "selfCancellation"]), enabled: z.boolean() })`, **một nhóm mỗi request** (web lưu ngay từng công tắc). `group` không tồn tại hoặc là `venueChanges` (bắt buộc) → 400 `BAD_REQUEST`; `enabled` không phải boolean → 400. Trường lạ (`userId`…) bị bỏ theo AC-06.5, vì vậy không dùng `strictObject`.
- **Service:** `UPDATE users SET <cột của nhóm> = ? WHERE id = :userId`, autocommit, không khoá. Hai công tắc đổi song song ghi hai cột khác nhau nên không mất cập nhật. Trả như GET.
- `notificationPrefsLimiter`: **30 / 15 phút / tài khoản** (BR-15), khoá `notify-prefs:user:<id>`, đếm mọi request đã qua demo guard; `NODE_ENV=test` → 1000; vượt → 429 `TOO_MANY_REQUESTS` "Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút".

#### 9.2.3 `GET /api/me/sessions`

- Middleware: `noStore → requireAuth → controller`.
- **Câu đọc:** `WHERE user_id = :me AND revoked_at IS NULL AND expires_at > NOW(3)`, `take 50`. Tài khoản demo [Q18]: thêm `AND id = :currentSid` (lọc ở **máy chủ**, không chỉ ẩn ở web) và trả `restricted: true`.
- **200:**
  ```json
  { "data": { "restricted": false, "items": [
      { "id": "<publicId 22 ký tự>", "current": true, "browser": "Chrome", "os": "Windows",
        "ipPrefix": "113.161.72.x", "createdAt": "2026-12-13T02:10:00.000Z",
        "lastSeenAt": "2026-12-13T03:55:00.000Z", "activeNow": true } ] } }
  ```
  Thứ tự: phiên `current` đứng đầu, còn lại theo `lastSeenAt DESC, createdAt DESC`. `activeNow` (`lastSeenAt ≥ now − 5 phút`) tính ở máy chủ để tránh lệch đồng hồ máy khách. `browser`, `os`, `ipPrefix` có thể `null` (web hiện "Trình duyệt không xác định", "IP không rõ"). **Không** trả `sid`, `userId`, UA đầy đủ, IP đầy đủ (không lưu) hay `revokeReason`.

#### 9.2.4 `DELETE /api/me/sessions/:id` và `DELETE /api/me/sessions`

- Middleware: `noStore → requireAuth → demoReadonly → sessionRevokeLimiter → [validate(sessionIdParamSchema, "params")] → controller`. Không đọc body.
- `sessionIdParamSchema`: `^[A-Za-z0-9_-]{22}$`; sai dạng → 400 `BAD_REQUEST` (AC-07.6).
- `sessionRevokeLimiter`: **20 / 15 phút / tài khoản**, dùng chung cho 2 route, khoá `session-revoke:user:<id>` (BR-15, AC-07.8).
- **Thu hồi một phiên** (`revokeSessionByPublicId(userId, publicId, currentSid)`), không cần transaction:
  1. `SELECT id FROM sessions WHERE public_id = ? AND user_id = :me`. Câu tra **luôn kèm `user_id`**, nên phiên của người khác và phiên không tồn tại cho **cùng** kết quả: 404 `SESSION_NOT_FOUND` "Phiên không tồn tại hoặc đã đăng xuất". Không lộ phiên có tồn tại hay không (AC-07.6); thời gian trả lời như nhau vì cùng một câu tra index.
  2. `UPDATE sessions SET revoked_at = NOW(3), revoke_reason = 'USER_REVOKED' WHERE id = ? AND revoked_at IS NULL`. 0 dòng (đã thu hồi, bấm hai lần) vẫn trả **204** (idempotent). Phiên của mình đã hết hạn cũng trả 204.
  3. Sau khi ghi: `hub.closeSession(sid)` để đóng SSE ngay. Nếu `sid === currentSid` (gọi thẳng API cho phiên hiện tại) thì thêm `clearAuthCookie`, giống đăng xuất. Web dùng `POST /api/auth/logout` cho dòng "Thiết bị này".
- **Thu hồi mọi phiên khác:** `UPDATE sessions SET revoked_at = NOW(3), revoke_reason = 'OTHERS_REVOKED' WHERE user_id = :me AND id <> :currentSid AND revoked_at IS NULL` → 200 `{ data: { revoked: <số dòng> } }`; sau đó `hub.closeUserSessions(userId, { except: currentSid })`. Không có phiên khác → 200 `revoked: 0`. Token MCP **giữ nguyên** [Q20b].
- **Mã lỗi mới:** `SESSION_NOT_FOUND` (404). Các lỗi khác dùng mã sẵn có.

#### 9.2.5 Bảng `error.code` bổ sung

| HTTP | `error.code` | Khi nào | Thông báo web |
| --- | --- | --- | --- |
| 400 | `BAD_REQUEST` | Nhóm email không tồn tại / bắt buộc, `enabled` sai kiểu; mã phiên sai dạng | Dữ liệu không hợp lệ |
| 401 | `SESSION_EXPIRED` | Phiên bị thu hồi / hết hạn / cookie cũ không có `sid` [Q20a] | (chuyển `/login?next=<trang>`) |
| 403 | `FORBIDDEN` | Nhân viên / Quản lý gọi API thông báo [Q17] | Bạn không có quyền thực hiện thao tác này |
| 403 | `DEMO_ACCOUNT_READONLY` | Demo đổi tuỳ chọn / thu hồi phiên [Q18] | Tài khoản demo không được thực hiện thao tác này |
| 404 | `SESSION_NOT_FOUND` (**mới**) | Phiên không thuộc về mình / không tồn tại / đã bị job xoá | Phiên không tồn tại hoặc đã đăng xuất (web tải lại danh sách) |
| 429 | `TOO_MANY_REQUESTS` | Quá 30 (thông báo) / 20 (thu hồi) lần / 15 phút | Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút |

### 9.3 Email: chặn theo tuỳ chọn ở nơi gửi (BR-14)

- `notifications/emailGroups.ts` (thuần, có test):
  ```ts
  export type EmailGroup = "bookingConfirmation" | "selfCancellation" | "venueChanges";
  export const EMAIL_GROUP_OF: { [K in EmailKind]: EmailGroup } = {
    BOOKING_CONFIRMED: "bookingConfirmation", SERIES_CONFIRMED: "bookingConfirmation", // N1
    BOOKING_CANCELLED_BY_CUSTOMER: "selfCancellation",                                  // N2
    SERIES_CANCELLED_BY_CUSTOMER: "selfCancellation",
    BOOKING_CANCELLED_BY_ADMIN: "venueChanges", SERIES_CANCELLED_BY_ADMIN: "venueChanges", // N3 bắt buộc
    BOOKING_RESCHEDULED: "venueChanges", CUSTOMER_BOOKINGS_CANCELLED: "venueChanges",
  };
  // Nhóm tắt được ↔ cột users. Nhóm không có ở đây = bắt buộc. [Q16]
  export const OPTIONAL_GROUP_COLUMN = {
    bookingConfirmation: "notifyBookingConfirmed",
    selfCancellation: "notifySelfCancelled",
  } as const satisfies Partial<Record<EmailGroup, keyof User>>;
  export const isOptedOut = (kind: EmailKind, prefs: RecipientPrefs): boolean => …;
  ```
  Nếu [Q16] chọn phương án "N1 bắt buộc": xoá dòng `bookingConfirmation` khỏi `OPTIONAL_GROUP_COLUMN` và bỏ cột `notify_booking_confirmed` khỏi migration; API và web tự theo, vì web đọc `required` từ API.
- `email.load.ts`: `recipientSelect` thêm `notifyBookingConfirmed`, `notifySelfCancelled`; `Recipient` thêm `prefs: { bookingConfirmation: boolean; selfCancellation: boolean }`. Loader chạy **lúc dispatch**, kể cả thư gửi trễ của `delayed.ts` (gọi `enqueue` khi tới giờ), nên tuỳ chọn được đọc ngay trước khi gửi.
- `dispatcher.ts` `dispatch()`: ngay sau nhánh `skip`, **trước** `guard.admit`:
  `if (isOptedOut(kind, data.recipient)) { logEmail({ kind, ref, result: "skipped", reason: "opted_out" }); return; }`. Thư bị bỏ không tính vào hạn mức 20 / người nhận, 10 / tài khoản, 200 / hệ thống, và không phải dựng QR. `SkipReason` thêm `"opted_out"`.
  Giới hạn chấp nhận: các lần **thử lại** SMTP (30 giây / 2 phút sau lần lỗi đầu) không đọc lại tuỳ chọn, vì thư đã qua kiểm ở lần thử đầu.
- **Chân thư** (BR-14): `EmailContent` thêm `footerNote?: string`. `render.ts` đặt `footerNote = "Bạn có thể tắt loại email này trong Hồ sơ → Thông báo"` khi nhóm của thư nằm trong `OPTIONAL_GROUP_COLUMN` (suy từ bảng, không liệt kê tay). `layout.ts` in dòng này trước `FOOTER` ở cả HTML và text. Không có link huỷ đăng ký (ngoài phạm vi).
- Tài khoản ngừng hoạt động: thư N3 (`CUSTOMER_BOOKINGS_CANCELLED`) vẫn gửi vì là nhóm bắt buộc, như hiện nay.

### 9.4 Phiên đăng nhập

#### 9.4.1 Mã phiên, JWT, cookie

- `sid` = `randomBytes(16).toString("base64url")` (22 ký tự, 128 bit), là khoá chính `sessions.id`. `public_id` là 16 byte ngẫu nhiên khác (22 ký tự, UNIQUE), chỉ dùng ở API danh sách / thu hồi. Hai mã độc lập: từ `public_id` không suy ra được `sid`. Có `sid` cũng không giả được cookie vì JWT ký bằng `JWT_SECRET`; tách hai mã chỉ để đúng AC-07.6.
- JWT payload `{ role, tv, sid }` (+ `sub`, `exp`). `signAccessToken({ id, role, tokenVersion, sessionId })`, trong đó `sessionId` **bắt buộc**. `exp` của JWT = `sessions.expires_at` = lúc tạo + 7 ngày, không trượt (như hiện nay).
- `claimsFromToken`: `sid` phải khớp `^[A-Za-z0-9_-]{22}$`. **Thiếu `sid` → `null` → 401 `SESSION_EXPIRED`** (errorHandler xoá cookie) [Q20a]. Đồng thời gỡ nhánh "thiếu `tv` = 0" vì đã qua hạn gỡ của ADR-0008: thiếu `tv` → `null`.
- `req.user` thêm `sessionId: string` (`types/express.d.ts`).

#### 9.4.2 Tạo phiên (đăng nhập / đăng ký)

`lib/sessions/sessions.ts` (đặt ở `lib/` vì middleware, auth, me, people cùng dùng; tránh import ngược `lib → modules`):

```text
createSession(userId, { browser, os, ipPrefix }, { maxActive, replaceSid? }) → { sid }
  BEGIN (LOCKING_TX_OPTIONS)
    SELECT id FROM users WHERE id = ? FOR UPDATE      -- xếp hàng các lần đăng nhập cùng tài khoản (trần 10)
    INSERT INTO sessions (id, public_id, user_id, browser, os, ip_prefix, created_at, last_seen_at, expires_at)
    [replaceSid hợp lệ, CÙNG user]
      UPDATE sessions SET revoked_at = NOW(3), revoke_reason = 'LOGOUT'
      WHERE id = :replaceSid AND user_id = ? AND revoked_at IS NULL
    [luôn áp trần maxActive]
      SELECT id FROM sessions WHERE user_id = ? AND revoked_at IS NULL AND expires_at > NOW(3)
      ORDER BY last_seen_at DESC, created_at DESC LIMIT 1000 OFFSET :maxActive   -- phiên mới luôn nằm trong trần
      → UPDATE sessions SET revoked_at = NOW(3), revoke_reason = 'LIMIT' WHERE id IN (...)
  COMMIT
  [replaceSid của user KHÁC] UPDATE sessions ... WHERE id = :replaceSid AND revoked_at IS NULL   -- NGOÀI transaction, tự commit (L-2: tránh deadlock khi hai trình duyệt đăng nhập chéo cookie)
  → hub.closeSessions(các phiên bị thu hồi)
```

- Gọi trong `auth.controller` sau khi `authService.login` / `register` thành công. Đăng ký gồm 2 bước (`prisma.user.create` rồi tạo phiên); nếu bước 2 lỗi → 500, tài khoản đã tạo và người dùng đăng nhập lại được. Chấp nhận, không gộp transaction để `register` giữ đơn giản.
- `replaceSid`: nếu request **đang gửi kèm** cookie có `sid` hợp lệ (đăng nhập lại / đăng ký khi đang đăng nhập) thì thu hồi phiên đó. Nếu không, cookie bị ghi đè sẽ để lại "thiết bị ma" trong danh sách. Thu hồi cả khi cookie thuộc **tài khoản khác** (đăng nhập sang tài khoản khác trên cùng trình duyệt): cookie đã ký hợp lệ là bằng chứng sở hữu, và phiên đó không còn dùng được từ trình duyệt này (PM chốt 2026-12-13, an toàn hơn; không lộ gì cho tài khoản mới). **Chỉ khi `tv` của cookie còn khớp `users.token_version`** (`cookieMatchesSession`, M-1): cookie cũ sau đổi mật khẩu (cùng `sid`, `tv` lỗi thời) không phải bằng chứng sở hữu nên không thu hồi được phiên hiện tại; `POST /api/auth/logout` áp cùng quy tắc (vẫn 204). `hub.closeSession` chỉ gọi ở controller (một chỗ).
- `maxActive` = 10 (`MAX_ACTIVE_SESSIONS`); tài khoản demo (`DEMO_READONLY_EMAILS`, cùng hàm kiểm với `createDemoReadonlyGuard`) có trần riêng 200 (`DEMO_MAX_ACTIVE_SESSIONS`) [Q18, TQ-10, L-4]: không để người đăng nhập thứ 11 đá người đang thử demo ra, nhưng số dòng không tăng vô hạn; vượt 200 thì đẩy phiên cũ nhất (`LIMIT`).
- **Thứ tự khoá: `users → sessions`**; `sessions` luôn khoá **sau cùng** (mục 9.8).
- `browser`, `os` lấy từ `parseUserAgent(req.get("user-agent"))` (9.4.6); `ipPrefix` từ `truncateIp(clientIp(req))` (9.4.7).

#### 9.4.3 `requireAuth` (một truy vấn)

```sql
SELECT s.user_id, s.expires_at, s.revoked_at, s.last_seen_at,
       u.role, u.is_active, u.token_version
FROM sessions s JOIN users u ON u.id = s.user_id
WHERE s.id = ?                                   -- PK sessions, JOIN theo PK users
```

- Dùng `$queryRaw`, vì `findUnique` + `include` của Prisma có thể tách thành 2 câu. Trả 401 `SESSION_EXPIRED` khi: không có dòng; `user_id ≠ sub`; `revoked_at` có giá trị; `expires_at ≤ now`; `is_active = false`; hoặc `token_version ≠ tv`. Mọi trường hợp cùng một mã lỗi nên không lộ lý do.
- **`last_seen_at`:** nếu `now − last_seen_at > 5 phút` thì chạy ``void prisma.$executeRaw`UPDATE sessions SET last_seen_at = NOW(3) WHERE id = ${sid} AND last_seen_at < NOW(3) - INTERVAL 5 MINUTE`.catch(logWarn)``. **Không await** để không cộng độ trễ vào request. Điều kiện nằm trong `WHERE` nên nhiều request song song chỉ ghi 1 lần; 0 dòng không phải lỗi. IP và trình duyệt không cập nhật theo hoạt động (TQ-8).
- `optionalAuth` dùng lại `requireAuth` nên tự có hành vi mới.
- Chi phí: trước là 1 câu đọc PK; sau là 1 câu đọc PK + JOIN PK, cộng tối đa 1 câu ghi / 5 phút / phiên. Không cache, vì thu hồi phải có hiệu lực ở request kế tiếp (BR-16).

#### 9.4.4 Thu hồi ở các luồng sẵn có (quan hệ với `token_version`)

Quy tắc bổ sung cho ADR-0008 (ghi trong ADR-0030): **mọi câu tăng `token_version` phải gọi `revokeUserSessions(client, userId, { except?, reason })` trong cùng client / transaction**, và sau commit gọi `hub.closeUserSessions(userId, { except })`. `token_version` vẫn là chốt an toàn chính (requireAuth so `tv`); thu hồi dòng `sessions` để danh sách đúng và đóng SSE ngay. Test tĩnh: mọi file có `tokenVersion: { increment` phải gọi `revokeUserSessions` (cùng kiểu `mcp.static.test.ts`).

| Luồng | Thay đổi |
| --- | --- |
| Đổi mật khẩu (`me.service.changePassword`) | Trong transaction hiện có, sau `revokeAllTokens`: `revokeUserSessions(tx, userId, { except: sid, reason: 'PASSWORD_CHANGED' })`. Controller ký cookie mới `{ tv: tv + 1, sid }`, **giữ `sid`** nên phiên A vẫn là một dòng. Sau commit: `hub.closeUserSessions(userId, { except: sid })`. Thứ tự khoá `users → mcp_tokens → sessions`. 409 `PASSWORD_CHANGE_CONFLICT` giữ nguyên |
| Quản lý đặt lại mật khẩu nhân viên (`people.staff.service`) | `revokeUserSessions(tx, staffId, { reason: 'ADMIN' })` trong transaction sẵn có; sau commit đóng mọi SSE của nhân viên |
| Ngừng tài khoản (`people.status.setAccountStatus`, nhánh ngừng) | Khi `count === 1`: `revokeUserSessions(client, id, { reason: 'ADMIN' })` với cùng `client`. Khi ngừng khách kèm huỷ đơn thì `client` là tx và `sessions` khoá sau `users` / `bookings`. Ở chỗ autocommit thì là hai câu liên tiếp, vẫn an toàn vì `tv` đã tăng ở câu đầu. Mở lại tài khoản: giữ nguyên (phiên cũ đã bị thu hồi) |
| Seed (`upsert` tài khoản seed, nhánh `update`) | Thêm `sessions.updateMany` thu hồi (`reason 'ADMIN'`) cạnh `tokenVersion: { increment: 1 }` |
| Đăng xuất (`POST /api/auth/logout`) | Không qua `requireAuth`. Đọc cookie → `claimsFromToken`, **bắt buộc** qua kiểm chữ ký để không ai thu hồi được phiên người khác bằng cookie giả → `UPDATE sessions SET revoked_at, revoke_reason = 'LOGOUT' WHERE id = :sid AND user_id = :sub AND revoked_at IS NULL` → `hub.closeSession(sid)` → `clearAuthCookie` → 204. Cookie sai / hết hạn / DB lỗi: vẫn xoá cookie và trả 204 (giữ AC-03.3 của auth; DB lỗi thì log warn) |
| "Đăng xuất mọi thiết bị khác" | Không tăng `token_version` (để phiên hiện tại khỏi phải cấp cookie mới) và không chạm `mcp_tokens` [Q20b] |

#### 9.4.5 SSE (chat)

- `sessionKeyOf(req)` (chat.shared) đổi từ `sha256(JWT)` sang **`sid`**: lấy từ `req.user.sessionId`; ở `logout` lấy từ claims đã kiểm chữ ký. Luồng mở trước khi deploy tự đóng khi rotate hoặc khi cookie cũ hết hiệu lực.
- `Hub` thêm `closeSessions(keys: Iterable<string>)` và `closeUserSessions(userId, { except?: string })`, cùng cách với `closeSession`: gửi `session-expired` rồi đóng. Hub chạy trong một tiến trình (ADR-0017) nên đóng có hiệu lực ngay; khi có nhiều instance thì chuyển qua pub/sub như `publishChat`.
- `chat.events.deliver` giữ kiểm `tokenVersion` như cũ (phòng thủ). Nếu luồng của phiên bị thu hồi vì lý do nào đó chưa đóng, lần mở lại (rotate) đi qua `requireAuth` và nhận 401.

#### 9.4.6 Nhận diện trình duyệt (tự viết, không thư viện)

- `lib/sessions/userAgent.ts`: `parseUserAgent(ua?: string) → { browser: string | null; os: string | null }`, khoảng 40 dòng, bảng regex theo thứ tự: Edge `Edg/` → Opera `OPR/` → Samsung Internet → Cốc Cốc `coc_coc_browser` → Firefox → Chrome → Safari; hệ điều hành: Windows, macOS, iOS/iPadOS, Android, ChromeOS, Linux. Không nhận ra → `null`. Cắt UA đầu vào ở 512 ký tự trước khi chạy regex (chống ReDoS và chuỗi rất dài); regex không lồng lượng từ. Mỗi trường kết quả ≤ 30 ký tự (BR-18 cho phép ≤ 100).
- Lý do không dùng thư viện: `ua-parser-js` bản 2 chuyển sang giấy phép AGPL, bản 1 không còn phát triển; `bowser` dùng được nhưng nặng ~25 KB chỉ để lấy 2 nhãn. Nhu cầu chỉ là nhãn gần đúng để người dùng nhận ra thiết bị, nhận sai cũng không ảnh hưởng an toàn. Unit test khoảng 15 chuỗi UA thật (Chrome Windows, Safari iPhone, Cốc Cốc, trình duyệt trong Zalo…).
- Nguồn UA: request đăng nhập đi qua rewrites của Next; `proxy.ts` chỉ xoá / đặt header nội bộ, giữ nguyên `user-agent` gốc (đã kiểm code). Không log UA.

#### 9.4.7 IP rút gọn (BR-18)

- `clientIp(req): string | undefined` được tách từ `clientKey` (`middlewares/rateLimit.ts`) và dùng cùng luật tin cậy: khoá nội bộ đúng + `x-client-ip` hợp lệ → IP đó; còn lại `req.ip` (đã theo `app.set("trust proxy", env.TRUST_PROXY)`). `clientKey` gọi lại hàm này; test rate limit cũ phải xanh nguyên.
- `truncateIp(ip) → string | null` (thuần, có test): IPv4 → `a.b.c.x`; IPv4 ánh xạ (`::ffff:1.2.3.4`) → như IPv4; IPv6 → 3 nhóm đầu dạng `2001:db8:abcd::/48`; rỗng / không hợp lệ → `null`. **IP đầy đủ không bao giờ được ghi vào DB hay log.**
- Chỉ ghi lúc tạo phiên (TQ-8).

#### 9.4.8 Triển khai: cookie cũ [Q20a]

- Theo đề xuất BA: cookie cấp trước khi deploy **không có `sid` → 401 `SESSION_EXPIRED`**; web đã có sẵn luồng chuyển `/login?next=…`, nên mọi người chỉ đăng nhập lại **một lần**. Không cần migration dữ liệu.
- Checklist deploy (`docs/features/auth/design.md` 2.12): ghi "sau deploy account-tabs mọi người phải đăng nhập lại". Web không phụ thuộc `sid`, nên thứ tự deploy API / web không quan trọng.
- Nếu Q20a chọn "không bắt đăng nhập lại": khi `requireAuth` gặp JWT hợp lệ nhưng thiếu `sid` thì tạo phiên tại chỗ (UA / IP của request đó) và cấp cookie mới; giữ nhánh này 7 ngày rồi gỡ. Tốn thêm ~0,5 ngày và thêm một nhánh ghi vào middleware vốn chỉ đọc, nên **không đề xuất**.

#### 9.4.9 Job dọn

- `lib/sessions/sessions.maintenance.ts` `startSessionMaintenance()`, gọi ở `server.ts` như `startChatMaintenance` (chỉ 1 instance). Chạy mỗi **6 giờ**, thêm 1 lần sau khi khởi động 1 phút: `DELETE FROM sessions WHERE (expires_at < NOW(3) - INTERVAL 30 DAY) OR (revoked_at < NOW(3) - INTERVAL 30 DAY) LIMIT 1000`, lặp tới khi xoá < 1000 dòng. Có 2 index riêng (`expires_at`, `revoked_at`); nếu `EXPLAIN` cho thấy không dùng index merge thì tách thành 2 câu DELETE. Log số dòng đã xoá (không log id).
- Không chạm phiên còn hiệu lực; DELETE không khoá `users`.

### 9.5 Database

#### 9.5.1 Thay đổi Prisma

- **`users` thêm 2 cột** (migration `user_email_preferences`):

| Trường Prisma | Cột | Kiểu | Ghi chú |
| --- | --- | --- | --- |
| `notifyBookingConfirmed` | `notify_booking_confirmed` | `Boolean @default(true)` | N1 [Q16] |
| `notifySelfCancelled` | `notify_self_cancelled` | `Boolean @default(true)` | N2 |

  Lý do dùng cột thay vì bảng `notification_preferences`: chỉ có 2 nhóm tắt được và đều mặc định bật; loader email vốn đọc dòng `users` của người nhận nên kiểm tuỳ chọn **không thêm truy vấn**; PATCH chỉ là một câu `UPDATE` một cột, không phải xử lý "chưa có dòng → upsert". Thêm nhóm mới = thêm cột + một dòng trong `OPTIONAL_GROUP_COLUMN` (TQ-9).

- **Bảng mới `sessions`** (migration `user_sessions`):

```prisma
enum SessionRevokeReason {
  LOGOUT           // đăng xuất, hoặc bị thay bởi lần đăng nhập mới trên cùng trình duyệt
  USER_REVOKED     // thu hồi một phiên từ danh sách
  OTHERS_REVOKED   // "Đăng xuất mọi thiết bị khác"
  PASSWORD_CHANGED
  ADMIN            // Quản lý ngừng tài khoản / đặt lại mật khẩu, seed
  LIMIT            // vượt trần 10 phiên
}

model Session {
  id           String               @id @db.Char(22)                       // = claim `sid`, base64url 16 byte
  publicId     String               @unique @map("public_id") @db.Char(22)
  userId       Int                  @map("user_id")
  user         User                 @relation(fields: [userId], references: [id], onDelete: Cascade)
  browser      String?              @db.VarChar(30)
  os           String?              @db.VarChar(30)
  ipPrefix     String?              @map("ip_prefix") @db.VarChar(45)        // "113.161.72.x" | "2001:db8:abcd::/48"
  createdAt    DateTime             @default(now()) @map("created_at") @db.DateTime(3)
  lastSeenAt   DateTime             @default(now()) @map("last_seen_at") @db.DateTime(3)
  expiresAt    DateTime             @map("expires_at") @db.DateTime(3)
  revokedAt    DateTime?            @map("revoked_at") @db.DateTime(3)
  revokeReason SessionRevokeReason? @map("revoke_reason")

  @@index([userId, revokedAt, expiresAt]) // danh sách, trần 10, thu hồi hàng loạt
  @@index([expiresAt])                    // job dọn
  @@index([revokedAt])                    // job dọn
  @@map("sessions")
}
```

  `User` thêm `sessions Session[]`. Khoá chính là chuỗi ngẫu nhiên nên chèn không tuần tự vào clustered index; chấp nhận được với lượng phiên nhỏ (vài nghìn dòng), đổi lại `requireAuth` tra thẳng theo PK. `onDelete: Cascade`: xoá user (dữ liệu test) thì xoá luôn phiên. `revoke_reason` phục vụ test và điều tra, không trả ra API.

- Thứ tự chạy: `npx prisma migrate dev --name user_email_preferences`, rồi `--name user_sessions`, rồi `npx prisma generate`. Seed không tạo phiên (phiên chỉ sinh khi đăng nhập).

#### 9.5.2 ERD (bảng mới / đổi + bảng liên quan trực tiếp)

```mermaid
erDiagram
    users ||--o{ sessions : "có (user_id, CASCADE)"
    users ||--o{ mcp_tokens : "có (user_id); không bị thu hồi khi thu hồi phiên [Q20b]"
    users {
        int id PK
        varchar email UK
        enum role
        boolean is_active
        int token_version "giữ: thế hệ tài khoản, claim tv"
        boolean notify_booking_confirmed "MỚI, mặc định TRUE (N1)"
        boolean notify_self_cancelled "MỚI, mặc định TRUE (N2)"
    }
    sessions {
        char id PK "MỚI, 22 ký tự, claim sid"
        char public_id UK "MỚI, 22 ký tự, id trong API"
        int user_id FK
        varchar browser "NULL"
        varchar os "NULL"
        varchar ip_prefix "NULL, đã rút gọn"
        datetime created_at
        datetime last_seen_at "ghi tối đa 1 lần / 5 phút"
        datetime expires_at "created_at + 7 ngày"
        datetime revoked_at "NULL = còn hiệu lực"
        enum revoke_reason "NULL"
    }
    mcp_tokens {
        int id PK
        int user_id FK
        datetime expires_at
        datetime revoked_at
    }
```

### 9.6 Luồng chính

**Đăng nhập tạo phiên + trần 10:**

```mermaid
sequenceDiagram
    participant C as Client
    participant A as API
    participant D as MySQL
    C->>A: POST /api/auth/login (email, mật khẩu)
    A->>A: loginLimiter, validate, loginEmailLimiter
    A->>D: SELECT user theo email; bcrypt.compare
    alt Sai mật khẩu / tài khoản ngừng
        A-->>C: 401 INVALID_CREDENTIALS / 403 ACCOUNT_DISABLED (không tạo phiên)
    end
    A->>D: BEGIN; SELECT id FROM users WHERE id = ? FOR UPDATE
    A->>D: INSERT sessions (sid, public_id, browser, os, ip_prefix, expires_at = +7 ngày)
    opt Cookie đang gửi kèm có sid hợp lệ của cùng user
        A->>D: UPDATE sessions SET revoked_at, reason = LOGOUT WHERE id = sid_cũ
    end
    opt Không phải tài khoản demo
        A->>D: SELECT id còn hiệu lực ORDER BY last_seen_at DESC OFFSET 10
        A->>D: UPDATE sessions SET revoked_at, reason = LIMIT WHERE id IN (...)
    end
    A->>D: COMMIT
    A->>A: hub.closeSessions(phiên bị đẩy ra)
    A-->>C: 200 PublicUser + Set-Cookie JWT {sub, role, tv, sid}
```

**Thu hồi một phiên và request kế tiếp của thiết bị kia:**

```mermaid
sequenceDiagram
    participant A1 as Thiết bị A
    participant B as Thiết bị B
    participant API as API
    participant D as MySQL
    A1->>API: DELETE /api/me/sessions/:publicId
    API->>D: requireAuth: SELECT sessions JOIN users WHERE s.id = sidA
    API->>API: demoReadonly, sessionRevokeLimiter, validate(:id)
    alt Demo / quá lượt / sai dạng
        API-->>A1: 403 / 429 / 400
    end
    API->>D: SELECT id FROM sessions WHERE public_id = ? AND user_id = :me
    alt Không có dòng (phiên người khác / không tồn tại)
        API-->>A1: 404 SESSION_NOT_FOUND
    end
    API->>D: UPDATE sessions SET revoked_at = NOW(3) WHERE id = sidB AND revoked_at IS NULL
    API->>API: hub.closeSession(sidB) → SSE của B nhận session-expired
    API-->>A1: 204 (kể cả khi 0 dòng vì đã thu hồi trước đó)
    B->>API: GET /api/me/bookings (cookie sidB)
    API->>D: SELECT sessions JOIN users WHERE s.id = sidB
    API-->>B: 401 SESSION_EXPIRED (xoá cookie) → web chuyển /login?next=…
```

### 9.7 Frontend

| Màn hình | Đường dẫn | Server / Client | API | Ghi chú |
| --- | --- | --- | --- | --- |
| Phiên đăng nhập | `/account/sessions` | Server page (`requireArea` mọi vai trò, `metadata.title` "Phiên đăng nhập") + Client `SessionList` | `GET /api/me/sessions`, `DELETE /api/me/sessions/:id`, `DELETE /api/me/sessions`, `POST /api/auth/logout` | h1 "Phiên đăng nhập"; noindex theo layout |
| Thông báo | `/account/notifications` | Server page (`requireArea` CUSTOMER; NV / QL thấy báo không có quyền như `/account/bookings`) + Client `NotificationPreferences` | `GET` / `PATCH /api/me/notification-preferences` | h1 "Thông báo" |

Hai màn hình không thuộc **5 màn hình chính** → không Figma (như mục 4).

- **Sửa `features/account/tabs.ts`** (mục 4.2) theo thứ tự BR-01: `profile`, `password`, `sessions`, `notifications` (`roles: ["CUSTOMER"]`), `ai`, `bookings` (`roles: ["CUSTOMER"]`). Cập nhật test `tabsFor`.
- `features/account/sessions/`:
  - `session-card.tsx`: dòng 1 là icon `Monitor` / `Smartphone` theo `os` (`aria-hidden`) + "Chrome · Windows" + nhãn "Thiết bị này"; dòng 2 là `ipPrefix` + "Đang hoạt động" hoặc `formatVnDateTime(lastSeenAt)`; nút "Đăng xuất" ≥ 44 px, `aria-label="Đăng xuất Chrome · Windows"`.
  - `session-list.tsx`, `revoke-dialog.tsx` (`AlertDialog`). `lib/session-label.ts` (thuần): `deviceLabel({ browser, os })` → "Chrome · Windows" hoặc "Trình duyệt không xác định".
  - Dòng "Thiết bị này" dùng `useLogout()` sẵn có của header (thu hồi ở máy chủ, xoá cache `["me", …]`, về trang chủ).
  - Phiên khác dùng `useRevokeSession()`: thành công → bỏ dòng khỏi cache + toast "Đã đăng xuất thiết bị"; `SESSION_NOT_FOUND` → toast câu lỗi + `invalidateQueries(["me","sessions"])`.
  - Nút "Đăng xuất mọi thiết bị khác" (ẩn khi không có phiên khác hoặc `restricted`) dùng `useRevokeOtherSessions()`; kèm ghi chú "Token ứng dụng AI quản lý ở tab Kết nối ứng dụng AI" có link `/account/ai`.
  - `restricted` (demo): chỉ hiện thẻ "Thiết bị này" + câu của AC-07.7.
- `features/account/notifications/notification-preferences.tsx`: 3 hàng (tên + mô tả một dòng lấy từ `lib/email-groups.ts` theo `key`), `Switch` của shadcn gắn `<Label htmlFor>`. Nhóm `required` → `disabled` + `checked` + câu "Luôn gửi vì đây là thay đổi do sân thực hiện trên đơn của bạn".
  - `useUpdateNotificationPref()` cập nhật **lạc quan**: `onMutate` đổi cache; `onError` trả lại + toast lỗi kèm "Thử lại"; `onSuccess` `setQueryData` + toast "Đã lưu tuỳ chọn thông báo". Khoá công tắc đó khi đang gửi.
  - `emailDeliveryEnabled = false` → dòng "Hệ thống hiện chưa gửi email". Demo (biết qua `useProfileMediaStatus().reason === "DEMO_READONLY"` đã có) → khoá mọi công tắc + "Tài khoản demo chỉ xem".
- Query keys `["me","sessions"]` (`staleTime` 30 giây, `refetchOnWindowFocus`) và `["me","notification-prefs"]`; cả hai bắt đầu bằng `["me", …]` nên tự bị xoá khi đổi phiên (`isMeQueryKey`).
- `lib/error-messages.ts` thêm `SESSION_NOT_FOUND`. 401 `SESSION_EXPIRED` dùng luồng chung (AC-05.3).
- `change-password-form.tsx`: câu báo trước thêm "Các thiết bị khác sẽ bị đăng xuất" (AC-01.7); đổi thành công thì `invalidateQueries(["me","sessions"])`.

**Bốn trạng thái:**

| Tab | Đang tải | Lỗi | Rỗng | Có dữ liệu |
| --- | --- | --- | --- | --- |
| Phiên đăng nhập | skeleton 3 thẻ | "Không tải được danh sách phiên" + "Thử lại" | chỉ có thiết bị này → thẻ "Thiết bị này" + "Không có thiết bị nào khác đang đăng nhập" | danh sách thẻ |
| Thông báo | skeleton 3 hàng công tắc | "Không tải được tuỳ chọn" + "Thử lại" | không có (luôn đủ 3 nhóm) | danh sách công tắc |

### 9.8 Rủi ro và cách xử lý

| Rủi ro | Cách xử lý |
| --- | --- |
| `requireAuth` chạy ở **mọi** request, có thể chậm thêm | Vẫn 1 câu đọc theo PK (JOIN PK); ghi `last_seen_at` tối đa 1 lần / 5 phút / phiên, không await, câu ghi có điều kiện. Test int đếm số câu SQL của `GET /api/auth/me` (bật log query Prisma) = 1 khi `last_seen_at` còn mới. Không cache, để thu hồi có hiệu lực ngay |
| Ghi `last_seen_at` tranh khoá với thu hồi / đặt sân | Chỉ khoá **một dòng `sessions`** trong autocommit vài ms, không chạm `users` / `courts`. Đặt sân khoá `courts → users` và **không bao giờ** chạm `sessions` → không có vòng chờ |
| Deadlock giữa luồng mới và luồng cũ | Quy tắc: **`sessions` luôn khoá sau cùng**. Đăng nhập `users → sessions`; đổi mật khẩu `users → mcp_tokens → sessions`; ngừng khách `users → bookings… → sessions`; thu hồi, job dọn, `last_seen` chỉ chạm `sessions`. Không đường nào khoá `users` khi đang giữ `sessions`. Ghi vào ADR-0030 |
| Đăng nhập khoá `users FOR UPDATE` làm chậm đặt sân của chính người đó | Khoá chỉ giữ vài ms (INSERT + 1 SELECT + tối đa 1 UPDATE; bcrypt chạy ngoài transaction) và chỉ ảnh hưởng cùng tài khoản |
| Trần 10 sai khi đăng nhập song song | `users FOR UPDATE` xếp hàng; test `Promise.all` 12 lần đăng nhập → đúng 10 phiên còn hiệu lực |
| Lộ / đoán id phiên | `sid` 128 bit chỉ nằm trong JWT đã ký; API chỉ thấy `public_id` 128 bit; mọi câu tra kèm `user_id = :me` → 404 đồng nhất; rate limit 20 / 15 phút |
| Thu hồi không có hiệu lực ngay | Không cache phiên; test int: thu hồi xong, request kế tiếp của phiên đó → 401; SSE của phiên đó nhận `session-expired` |
| Sau này thêm đường tăng `token_version` mà quên thu hồi phiên | `tv` vẫn chặn đăng nhập nên vẫn an toàn; test tĩnh bắt cặp `tokenVersion: { increment` ↔ `revokeUserSessions` |
| Cookie cũ sau deploy | 401 → đăng nhập lại một lần [Q20a]; ghi vào checklist deploy |
| Tài khoản demo dùng chung | Không áp trần phiên; danh sách lọc ở máy chủ chỉ còn phiên hiện tại; chặn thu hồi / đổi tuỳ chọn [Q18] |
| Bảng `sessions` phình | Job dọn sau 30 ngày; rate limit đăng nhập theo IP và email |
| UA độc hoặc rất dài (ReDoS) | Cắt 512 ký tự, regex không lồng lượng từ; test chuỗi 10 KB chạy < 5 ms |
| Chặn nhầm thư nhóm bắt buộc | `EMAIL_GROUP_OF` có kiểu đủ 8 loại; test từng `EmailKind` khi tắt mọi nhóm: N3 vẫn `sent`, N1 / N2 `skipped opted_out` |
| Thư bị bỏ làm lệch hạn mức | `opted_out` kiểm **trước** `guard.admit` nên không bị tính (test: tắt N1, đặt 15 đơn → bộ đếm tài khoản vẫn 0) |
| Phá test cũ | Các test tự ký JWT (≈ 8 file `*.int.test.ts` cùng `auth.test.ts`, `auth.flow.test.ts`) phải có `sid` và dòng `sessions` tương ứng: thêm helper `test/sessionFixtures.ts` `sessionCookieFor(user)`. Test đăng nhập qua HTTP không phải sửa |

### 9.9 Test tích hợp bắt buộc (BE, QA dựa vào để viết test case)

- Đăng nhập tạo 1 dòng `sessions` với browser / os / ip_prefix đã rút gọn; không có IP đầy đủ ở cả cột lẫn log. Cookie có `sid`. Cookie thiếu `sid` hoặc `sid` sai dạng → 401 + xoá cookie.
- Thu hồi phiên B từ A → request **kế tiếp** của B (cả `GET /api/auth/me` lẫn một route ghi, vd `PATCH /api/me`) → 401; A vẫn 200. SSE của B (`test/sse.ts`) nhận `session-expired`.
- Phiên của người khác và phiên không tồn tại → 404 với body giống hệt nhau; sai dạng → 400; thu hồi lại → 204; demo → 403 và không tốn lượt; lần thứ 21 → 429.
- "Đăng xuất mọi thiết bị khác": 3 phiên → còn 1; token MCP vẫn dùng được [Q20b].
- Đổi mật khẩu ở A (đang có 3 phiên) → B, C nhận 401; A vẫn 200 với cookie mới cùng `sid`; token MCP bị thu hồi (giữ test cũ).
- Quản lý ngừng tài khoản / đặt lại mật khẩu → mọi phiên của người đó có `revoked_at`, reason `ADMIN`.
- Trần: 11 lần đăng nhập tuần tự → phiên hoạt động cũ nhất bị thu hồi (`LIMIT`); 12 lần `Promise.all` → đúng 10 phiên còn hiệu lực; tài khoản demo không bị trần.
- Đăng nhập lại khi đang có cookie → phiên cũ thành `LOGOUT`.
- Đăng xuất: cookie hợp lệ → `revoked_at` có giá trị; cookie sai chữ ký mang `sid` của người khác → không thu hồi gì, vẫn 204.
- `last_seen_at`: 2 request trong 5 phút → chỉ 1 lần ghi (chỉnh `last_seen_at` trong DB để thử); request song song không lỗi.
- **Song song với đặt sân:** `Promise.all` [đặt sân, đăng nhập cùng khách, thu hồi phiên khác, đổi mật khẩu], lặp 20 lần → không deadlock (theo mẫu `deadlock.int.test.ts`).
- Job dọn: phiên hết hạn / bị thu hồi quá 30 ngày bị xoá; phiên dưới 30 ngày và phiên còn hiệu lực giữ nguyên.
- Thông báo: GET mặc định đều bật. Tắt N1 rồi đặt đơn → không có thư, log `opted_out`, đơn vẫn tạo, QR vẫn lấy được; bật lại → đơn sau có thư. Tắt N2 sau khi huỷ nhưng trước giờ gửi thư trễ → thư bị bỏ. Tắt mọi nhóm → thư Quản lý huỷ hộ vẫn tới. `venueChanges` hoặc nhóm lạ → 400; NV / QL → 403; demo → 403; lần thứ 31 → 429. Email tắt (`setTransportForTest(null)`) → `emailDeliveryEnabled: false`. Chân thư N1 / N2 có dòng hướng dẫn, N3 không có.

### 9.10 Danh sách task bổ sung

#### Backend
- [ ] **BE-8** Migration `user_email_preferences` (2 cột) + `user_sessions` (enum, bảng, 3 index, FK Cascade); `prisma generate`; test tĩnh migration.
- [ ] **BE-9** `lib/sessions/userAgent.ts` (`parseUserAgent`), `lib/sessions/ip.ts` (`truncateIp`), tách `clientIp` khỏi `clientKey`. Unit test: UA thật, IPv4 / IPv6 / IPv4 ánh xạ / rỗng, chuỗi dài. Test rate limit cũ xanh.
- [ ] **BE-10** `lib/sessions/sessions.ts`: `createSession` (trần 10, `replaceSid`, miễn demo), `revokeUserSessions`, `revokeSessionByPublicId`, `revokeOtherSessions`. `signAccessToken` thêm `sessionId`; `claimsFromToken` bắt buộc `sid` và `tv`; `requireAuth` 1 câu JOIN + ghi `last_seen_at`; `req.user.sessionId`. Helper test `sessionCookieFor`; sửa các test tự ký JWT. Unit test `claimsFromToken`, test int `requireAuth`.
- [ ] **BE-11** Gắn vào các luồng sẵn có: login / register (tạo phiên), logout (thu hồi), đổi mật khẩu (giữ `sid`, thu hồi phiên khác), people ngừng / đặt lại mật khẩu, seed; `Hub.closeSessions` / `closeUserSessions`; `sessionKeyOf` = `sid`. Test tĩnh cặp `tokenVersion increment` ↔ `revokeUserSessions`.
- [ ] **BE-12** Route `/api/me/sessions` (GET, DELETE `/:id`, DELETE) + `sessionRevokeLimiter`, chặn demo, `SESSION_NOT_FOUND`. Test int mục 9.9 (phiên, trần, song song, deadlock).
- [ ] **BE-13** Job `startSessionMaintenance` + test int.
- [ ] **BE-14** Email: `emailGroups.ts`, loader đọc 2 cột, `opted_out` trước guard, `isEmailDeliveryEnabled`, `footerNote`; route `GET` / `PATCH /api/me/notification-preferences` + limiter. Test int phần thông báo ở 9.9 + test template.
- [ ] **BE-15** OpenAPI (5 operation mới, mô tả cookie có `sid`, mã `SESSION_NOT_FOUND`); Postman thư mục "Hồ sơ – phiên đăng nhập", "Hồ sơ – thông báo"; ADR-0002 / ADR-0008 thêm dòng "Bổ sung bởi ADR-0030"; checklist deploy auth 2.12. Chạy typecheck + lint + test.

#### Frontend
- [ ] **FE-7** `tabs.ts` thêm `sessions`, `notifications` theo thứ tự BR-01; route `app/account/sessions/page.tsx`, `app/account/notifications/page.tsx` (`requireArea`, `metadata.title`, đúng 1 h1). Test `tabsFor` theo vai trò.
- [ ] **FE-8** Tab Phiên: `SessionList`, `SessionCard`, `RevokeDialog`, `deviceLabel`, hooks (`useSessions`, `useRevokeSession`, `useRevokeOtherSessions`); dòng hiện tại dùng `useLogout`; chế độ `restricted`; câu lỗi `SESSION_NOT_FOUND`. Unit test `deviceLabel`; test component 4 trạng thái.
- [ ] **FE-9** Tab Thông báo: `NotificationPreferences` (Switch + Label, cập nhật lạc quan, trả lại khi lỗi), dòng "Hệ thống hiện chưa gửi email", khoá demo. Test component (tắt → lỗi → công tắc trở lại như cũ).
- [ ] **FE-10** Câu báo trước khi đổi mật khẩu thêm "Các thiết bị khác sẽ bị đăng xuất"; invalidate `["me","sessions"]`. E2E Playwright: 2 context đăng nhập cùng tài khoản, A thu hồi B → B thao tác bị chuyển `/login?next=…`; 375px: thẻ phiên và công tắc ≥ 44 px; Khách tắt / bật công tắc, tải lại vẫn giữ; Nhân viên không thấy tab Thông báo. Chạy lint + build.

**Ước lượng thêm:** BE ≈ 4 ngày (phiên ~3, thông báo ~1, đã gồm ~0,5 ngày sửa test cũ), FE ≈ 2 ngày → **≈ 6 ngày công**, khoảng +60–70% so với phạm vi US-01..05.

### 9.11 Câu hỏi kỹ thuật mới (kèm đề xuất)

- [x] **TQ-8 – `last_seen_at` ghi không chờ (fire-and-forget); IP / trình duyệt chỉ ghi lúc đăng nhập.** *Đề xuất: đồng ý.* "Lần hoạt động gần nhất" sai tối đa 5 phút (BR-16 cho phép); lỗi ghi chỉ log. Cập nhật IP theo hoạt động sẽ phải ghi thêm, và danh sách khó hiểu khi người dùng đổi mạng.
- [x] **TQ-9 – Tuỳ chọn email lưu bằng 2 cột boolean trên `users`** (không tạo bảng riêng). *Đề xuất: đồng ý.* Không thêm truy vấn khi gửi thư; thêm nhóm sau này chỉ là một migration nhỏ. Bảng riêng chỉ đáng khi có nhiều kênh (push, SMS), hiện ngoài phạm vi.
- [x] **TQ-10 – "Tài khoản demo" ở 2 tab mới dùng đúng danh sách `DEMO_READONLY_EMAILS`** (cùng guard với sửa hồ sơ) cho cả 3 việc: chặn ghi, lọc danh sách phiên, miễn trần 10. *Đề xuất: đồng ý.* Tài khoản seed không nằm trong danh sách này được đối xử như tài khoản thường.

**Ghi chú về requirements (không tự sửa):**
- AC-07.6 "thu hồi lại phiên đã thu hồi → thành công": đúng trong 30 ngày. Sau khi job xoá dòng (BR-18) thì API trả 404 `SESSION_NOT_FOUND`; web xử lý bằng cách tải lại danh sách nên người dùng không thấy khác biệt.
- AC-06.5 vừa yêu cầu "tên nhóm không tồn tại → 400" vừa yêu cầu "bỏ qua `userId` gửi kèm": thiết kế dùng body `{ group, enabled }` (một nhóm mỗi request, `z.object` bỏ trường lạ) để thoả cả hai.
- BR-16 "thu hồi phiên hoạt động cũ nhất" được hiểu là phiên có `last_seen_at` nhỏ nhất (không phải `created_at`).
- AC-07.4 "Đăng xuất" ở dòng "Thiết bị này": web gọi `POST /api/auth/logout`, không qua `DELETE /api/me/sessions/:id`, vì route đó chặn demo trong khi AC-07.7 cho demo tự đăng xuất.
- Đăng nhập lại khi đang có cookie: thiết kế thu hồi phiên cũ (requirements chưa nêu) để danh sách không có "thiết bị ma".


## Ghi chú review (2026-12-13)

- **L-5:** `public_id` phiên nằm trong URL `DELETE /api/me/sessions/:id` và pino-http có ghi đường dẫn → `httpLogger` rút gọn thành `/api/me/sessions/:id` (`redactPath`). `public_id` chỉ thu hồi được phiên khi kèm cookie của đúng chủ nên rủi ro thấp, nhưng không để lại trong log.
- **L-1:** `hub.closeUserSessions` chỉ gọi sau khi transaction ngừng tài khoản commit (`setAccountStatusAtomic`, `setCustomerStatus`), không gọi trong `setAccountStatus`.
