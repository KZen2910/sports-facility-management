# Thiết kế: Tải ảnh cụm sân lên (media-upload)

- **Slug:** `media-upload`
- **Trạng thái:** Đã duyệt (2026-12-13, đồng ý mọi đề xuất TQ-1..10; bỏ qua Figma)
- **Yêu cầu:** [requirements.md](requirements.md). Q1–Q11 chưa chốt: thiết kế theo **đề xuất mặc định của BA**. Chỗ phụ thuộc câu trả lời ghi `[Qn]`
- **Google Doc:** KHÔNG DÙNG
- **Giao diện:** không cần Figma (mục 4.4). Form admin dựng thẳng bằng shadcn/ui theo mục 4
- **ADR:** [ADR-0028](../../adr/0028-luu-tru-anh-tai-len-media-assets-va-cloudinary.md) (mới, Đề xuất)

## 1. Tóm tắt giải pháp

Module dùng chung **`media`** nhận **một file / request** dạng `multipart/form-data` qua API (Q9), đọc bằng **multer 2 (memoryStorage, trần 5 MB, không ghi đĩa)**, kiểm **chữ ký đầu file** rồi giải mã bằng **sharp** (định dạng, số khung, kích thước), **mã hoá lại** thành WebP (xoay theo EXIF, bỏ toàn bộ metadata, cạnh dài ≤ 2560 px) và đẩy lên **Cloudinary** qua interface `ImageStorage` (bản giả cho test). Mỗi file có một dòng **`media_assets`** (vòng đời `UPLOADING → PENDING → ATTACHED ⇄ DETACHED → DELETING`) để biết ảnh thuộc ai, gắn vào đâu, khi nào dọn. Cụm sân **giữ nguyên hai cột `cover_image` / `gallery`**: ảnh mẫu vẫn là key cũ (`football-1`), ảnh tải lên lưu dạng `m:<id>` – dữ liệu cũ đúng nguyên trạng, migration chỉ **thêm bảng**. PUT / POST cụm sân nhận danh sách ảnh hợp nhất (key mẫu hoặc `{ mediaId }` do server cấp, không nhận URL), kiểm và gắn / gỡ ảnh **trong cùng transaction đã khoá dòng cụm `FOR UPDATE`**. Job trong tiến trình (như `chat.maintenance`) dọn ảnh mồ côi / bị gỡ sau **24 giờ** [Q3]. API trả URL hiển thị Cloudinary đã gắn transform `c_fill,g_center,ar_16:10,w_1600,f_auto,q_auto`; web hiển thị qua `next/image` (`remotePatterns` cho `res.cloudinary.com/<cloud>`).

## 2. API

| Method | Đường dẫn | Quyền | Mô tả | User story |
| --- | --- | --- | --- | --- |
| GET | `/api/admin/media/status` | ADMIN | Tải ảnh có dùng được không (chưa cấu hình / tài khoản demo) + giới hạn file | US-01 (AC-01.7), US-04 (AC-04.4) |
| POST | `/api/admin/media/venue-photos` | ADMIN, chặn demo [Q6] | Tải 1 ảnh cụm sân, trả `mediaId` (ảnh ở trạng thái PENDING, chưa gắn cụm) | US-01, US-04 |
| POST | `/api/admin/venues` | ADMIN (giữ nguyên) | **Sửa:** `coverImage` / `gallery` nhận thêm `{ mediaId, alt? }` | US-02 |
| PUT | `/api/admin/venues/:id` | ADMIN (giữ nguyên) | **Sửa:** như trên + gắn / gỡ ảnh tải lên trong transaction | US-02 |
| GET | `/api/admin/venues`, `/api/admin/venues/:id`, `/api/venues`, `/api/venues/:slug` (+ mọi chỗ dùng `toVenueImages`) | giữ nguyên | **Sửa response:** ảnh tải lên trả object có `url` hiển thị | US-03 |

Không thêm route xoá ảnh: gỡ ảnh = lưu cụm không còn ảnh đó; ảnh mồ côi do job dọn (BR-06). Hướng mở cho `account-tabs` (BR-10, **không làm ở đây**): `POST /api/me/avatar`, `POST /api/me/profile-cover` dùng cùng `media.service.uploadImage()` với `purpose` khác.

### 2.1 Kiểu dữ liệu ảnh (dùng chung request / response)

Ảnh mẫu **vẫn là chuỗi key** như hiện nay (client cũ, test cũ, dữ liệu cũ không đổi); ảnh tải lên là object. Phân biệt bằng `typeof`.

```ts
// Request (Zod, api/src/lib/venueImages.ts)
type VenueImageInput = string /* key thư viện */ | { mediaId: number; alt?: string | null };
// Response
type VenueImageOut = string /* key thư viện */ | {
  mediaId: number;
  url: string;        // URL hiển thị Cloudinary đã có transform 16:10 (mục 3.4), tuyệt đối https
  width: number;      // kích thước file đã lưu (sau mã hoá lại), để FE biết tỉ lệ gốc
  height: number;
  alt: string | null; // null → web tự sinh theo BR-07 [Q5]
};
// Trong DB (cột cũ, không đổi kiểu): cover_image = "football-1" | "m:123" | NULL; gallery = ["football-2","m:124"]
```

### 2.2 `GET /api/admin/media/status`

- Chuỗi middleware: `noStore → requireAuth → requireRole(ADMIN)`.
- **200:** `{ data: { uploadEnabled: boolean, reason: null | "DISABLED" | "DEMO_READONLY", limits: { maxBytes: 5242880, minWidth: 800, minHeight: 500, maxSide: 6000, accept: ["image/jpeg","image/png","image/webp"] } } }`
- `reason` dùng `createDemoCheck(env.DEMO_READONLY_EMAILS)` (không SQL khi danh sách rỗng). FE khoá vùng tải và hiện câu theo `reason`; ảnh mẫu vẫn dùng được (BR-09). Không trả tên dịch vụ / cloud name.

### 2.3 `POST /api/admin/media/venue-photos`

- **Chuỗi middleware (thứ tự là quy tắc):**
  `noStore → requireAuth → requireRole(ADMIN) → demoGuard [Q6] → requireMediaEnabled → mediaUploadLimiter → uploadLock → readImageUpload → controller` và cuối router `drainThenFail` (dời từ `admin-imports` ra `src/lib/drainBody.ts`, dùng chung).
  - 401 / 403 / demo / chưa bật **không đọc body, không tốn lượt rate limit** (như excel-import).
  - `requireMediaEnabled`: `imageStorage === null` → 503 `MEDIA_DISABLED`.
  - `mediaUploadLimiter`: **30 lần / 15 phút / tài khoản** [Q7], khoá `media-upload:user:<id>`, đếm mọi kết quả (kể cả lỗi), `NODE_ENV=test` → 1000, có `relaxedLimit` như các limiter khác.
  - `uploadLock` (`lib/inFlightLock.ts`): mỗi tài khoản 1 lần tải đang xử lý (429 `MEDIA_UPLOAD_IN_PROGRESS`), toàn hệ thống 2 (503 `SERVER_BUSY`) – giới hạn RAM sharp. FE gửi **nối tiếp** nên bình thường không chạm.
  - `readImageUpload`: `Content-Type` không phải `multipart/form-data` → 400 `MEDIA_FILE_REQUIRED` (không đọc body). `Content-Length` > 5 MB + 64 KB → 413 ngay. multer `memoryStorage`, `limits: { fileSize: 5_242_880, files: 1, fields: 0, parts: 1, fieldNameSize: 20, headerPairs: 20 }`, chỉ nhận field `file`. Hết 30 giây chưa nhận xong body → 408 `MEDIA_UPLOAD_TIMEOUT`, đóng kết nối (mẫu `startDeadline` của excel-import).
- **Body:** `multipart/form-data`, đúng một phần `file`. Không có field khác (alt đặt khi lưu cụm). `filename` và MIME trình duyệt gửi **bị bỏ qua**.
- **Kiểm nội dung (service, dừng ở lỗi đầu – BR-02 [Q2]):**
  1. Chữ ký đầu file: JPEG `FF D8 FF`, PNG `89 50 4E 47 0D 0A 1A 0A`, WebP `RIFF????WEBP`. Khác → 415 `MEDIA_UNSUPPORTED_TYPE` (GIF, SVG, HEIC, PDF đổi đuôi rơi vào đây).
  2. `sharp(buf, { failOn: "error", limitInputPixels: 6000 * 6000, animated: true }).metadata()`: lỗi giải mã / `format` không khớp chữ ký / `pages > 1` (ảnh động) → 415 `MEDIA_UNSUPPORTED_TYPE`.
  3. Kích thước **sau khi xoay theo EXIF** (orientation 5–8 đổi chỗ w / h): cạnh > 6000 → 422 `MEDIA_DIMENSIONS_TOO_LARGE`; `width < 800 || height < 500` → 422 `MEDIA_DIMENSIONS_TOO_SMALL` (xem TQ-2).
  4. Mã hoá lại (BR-03): `.rotate()` → `.resize({ width: 2560, height: 2560, fit: "inside", withoutEnlargement: true })` → `.webp({ quality: 85 })`; sharp mặc định **không** chép EXIF / GPS / XMP sang file mới. `sharp.cache(false)`, `sharp.concurrency(1)`.
- **Lưu (mục 2.6 sơ đồ):** sinh `storageKey = "<prefix>/venue-photo/<uuid v4>"`; INSERT `media_assets` trạng thái `UPLOADING` (đủ width / height / bytes / format / url dự kiến) → `imageStorage.upload()` (timeout 20 giây) → UPDATE `PENDING`. Upload lỗi → xoá dòng (best effort) → 502 `MEDIA_STORAGE_FAILED`. Tiến trình chết giữa chừng → job dọn dòng `UPLOADING` quá 1 giờ (xoá file theo key nếu có).
- **201:** `{ data: { mediaId, url, width, height, bytes, format: "webp" } }` (`url` = URL hiển thị như response cụm sân).
- **Log:** một dòng `media.upload` gồm userId, mediaId, bytes trước / sau, kết quả hoặc `error.code`. Không log tên file, nội dung, khoá Cloudinary, URL ký.

### 2.4 Sửa `POST /api/admin/venues` và `PUT /api/admin/venues/:id`

- **Body (Zod, thay `coverImageSchema` / `gallerySchema` trong `lib/venueImages.ts`):**
  - `coverImage?: VenueImageInput | null` – thiếu = PUT giữ nguyên / POST không ảnh; `null` = bỏ ảnh bìa.
  - `gallery?: VenueImageInput[]` – tối đa 4 [Q1], **thứ tự trong mảng là thứ tự hiển thị**, không trùng (so theo `key` hoặc `mediaId`), không chứa ảnh bìa (refine sẵn có, so theo danh tính).
  - `VenueImageInput` = `z.union([libraryKey, z.object({ mediaId: z.number().int().positive(), alt: optionalNfcText(150).nullable().optional() }).strict()])`. Object lạ / có `url` → 400 (`.strict()`), **không bao giờ nhận URL**.
  - Câu lỗi Zod: giữ các câu cũ trong `VENUE_IMAGE_MESSAGES`, thêm `mediaInvalid: "Ảnh không hợp lệ hoặc đã bị gỡ, vui lòng chọn lại"`, `tooMany: "Cụm sân tối đa 1 ảnh bìa và 4 ảnh trong bộ ảnh. Hãy xoá bớt ảnh trước"` (thay `galleryTooMany`), `altLength: "Mô tả ảnh tối đa 150 ký tự"`. Web dùng cùng câu (`web/src/lib/validation/venues.ts`, test parity).
- **Service – trong transaction hiện có** (PUT đã có `SELECT ... FROM venues WHERE id = ? FOR UPDATE`; POST **chuyển sang** `prisma.$transaction`: tạo cụm rồi gắn ảnh):
  1. Gộp ảnh sẽ lưu với giá trị đang lưu (như `assertImagesAfterMerge`), lấy tập `mediaIds` mới.
  2. `SELECT id, purpose, status, owner_id, uploaded_by_id FROM media_assets WHERE id IN (...) ORDER BY id FOR UPDATE` (khoá theo id tăng dần).
  3. Mỗi id phải: `purpose = VENUE_PHOTO` **và** một trong: `PENDING` + `uploaded_by_id = người gọi`; `ATTACHED` + `owner_id = cụm này`; `DETACHED` + `owner_id = cụm này` (hoàn tác trong 24 giờ). Sai → 400 `BAD_REQUEST`, `details: [{ field: "coverImage" | "gallery", message: mediaInvalid }]`, rollback, không đổi gì (AC-02.6).
  4. Ảnh đang `ATTACHED` vào cụm này mà không còn trong tập mới → `DETACHED`, `detached_at = NOW()`.
  5. Ảnh trong tập mới → `ATTACHED`, `owner_id = cụm`, `attached_at = NOW()` (nếu trước đó chưa), `detached_at = NULL`, ghi `alt` nếu body có trường `alt`.
  6. UPDATE `venues.cover_image` / `gallery` bằng chuỗi `m:<id>` / key.
  - Chỉ chạy bước 2–5 khi body có `coverImage` hoặc `gallery`. Thứ tự khoá: `venues` → `media_assets` (id tăng). Job dọn chỉ khoá `media_assets` → không vòng chờ.
  - Sửa đồng thời (AC-02.7): khoá dòng cụm xếp hàng hai lần lưu; lần sau ghi đè. Hai cụm cùng gắn một ảnh PENDING: dòng ảnh `FOR UPDATE` xếp hàng, lần sau thấy `ATTACHED` cụm khác → 400.
- **Response:** như hiện nay, `coverImage` / `gallery` theo kiểu `VenueImageOut`.
- **Lỗi thêm:** 400 `BAD_REQUEST` (chi tiết ở trên). Các lỗi cũ (`SLUG_TAKEN`, `HOURS_CONFLICT_BOOKINGS`, 404) giữ nguyên.

### 2.5 Đọc ảnh (mọi response có ảnh cụm)

`toVenueImages(row)` (đồng bộ) tách thành:
- `parseVenueImageRefs(row)` – thuần: đọc cột cũ, giữ key thư viện hợp lệ và `m:<id>` hợp lệ, bỏ thứ lạ, tối đa 4, không trùng, bỏ ảnh bìa khỏi bộ ảnh (như `readGallery` hiện có).
- `resolveVenueImages(rows)` – **một câu** `SELECT ... FROM media_assets WHERE id IN (...) AND purpose='VENUE_PHOTO' AND status='ATTACHED'`, ghép theo `owner_id = venue.id`. `m:<id>` không khớp → bỏ (AC-03.4: ảnh bìa → `null`, ảnh bộ ảnh → bỏ khỏi lưới). Danh sách 20 cụm vẫn chỉ thêm 1 câu.
- Áp ở: `venue.service` (list, detail, create, update), `browse.service` (2 chỗ). `ImageStorage` **không** cần có mặt khi đọc: URL hiển thị dựng từ cột `url` đã lưu (mục 3.4), nên tắt khoá Cloudinary không làm mất ảnh đã có (BR-09).

### 2.6 Bảng `error.code` mới

| HTTP | `error.code` | Khi nào | Thông báo hiển thị (web theo `error.code`) |
| --- | --- | --- | --- |
| 400 | `MEDIA_FILE_REQUIRED` | Không phải multipart / thiếu `file` / nhiều hơn 1 file / field lạ | Vui lòng chọn một ảnh |
| 403 | `FORBIDDEN` | Không phải ADMIN | Bạn không có quyền thực hiện thao tác này |
| 403 | `DEMO_ACCOUNT_READONLY` | Quản lý demo tải ảnh [Q6] | Tài khoản demo không được thực hiện thao tác này |
| 408 | `MEDIA_UPLOAD_TIMEOUT` | Body chưa xong sau 30 giây | Không tải được ảnh, vui lòng thử lại |
| 413 | `MEDIA_FILE_TOO_LARGE` | > 5 MB | Ảnh quá lớn (tối đa 5 MB) |
| 415 | `MEDIA_UNSUPPORTED_TYPE` | Sai chữ ký, không giải mã được, ảnh động, định dạng không khớp | Chỉ nhận ảnh JPG, PNG hoặc WebP |
| 422 | `MEDIA_DIMENSIONS_TOO_LARGE` | Cạnh > 6000 px | Ảnh có kích thước quá lớn (tối đa 6000 px mỗi cạnh) |
| 422 | `MEDIA_DIMENSIONS_TOO_SMALL` | < 800×500 px | Ảnh quá nhỏ (tối thiểu 800×500 px) |
| 429 | `TOO_MANY_REQUESTS` | > 30 lần / 15 phút / tài khoản | Bạn tải ảnh quá nhanh, vui lòng thử lại sau ít phút |
| 429 | `MEDIA_UPLOAD_IN_PROGRESS` | Tài khoản đang có 1 lần tải chưa xong | Đang tải một ảnh khác, vui lòng chờ |
| 502 | `MEDIA_STORAGE_FAILED` | Cloudinary lỗi / quá 20 giây | Không tải được ảnh, vui lòng thử lại |
| 503 | `MEDIA_DISABLED` | Thiếu khoá Cloudinary [Q4] | Chức năng tải ảnh chưa được bật |
| 503 | `SERVER_BUSY` | Toàn hệ thống đã có 2 lần xử lý ảnh | Hệ thống đang bận, vui lòng thử lại |
| 400 | `BAD_REQUEST` (details `coverImage` / `gallery`) | Lưu cụm với ảnh không tồn tại / sai loại / không thuộc cụm / của người khác | Ảnh không hợp lệ hoặc đã bị gỡ, vui lòng chọn lại |

Mất mạng phía trình duyệt (không có response) → FE hiện "Không tải được ảnh, vui lòng thử lại" (AC-01.6).

### 2.7 Luồng tải ảnh

```mermaid
sequenceDiagram
    participant C as Client (XHR)
    participant A as API
    participant S as ImageStorage (Cloudinary)
    participant D as MySQL
    C->>A: POST /api/admin/media/venue-photos (multipart, file)
    A->>A: requireAuth, requireRole(ADMIN), demoGuard, enabled?, limiter, uploadLock
    alt 401 / 403 / 503 MEDIA_DISABLED / 429
        A-->>C: lỗi (không đọc body, rút bỏ body tối đa 2 giây)
    end
    A->>A: multer memoryStorage (≤ 5 MB) → chữ ký đầu file → sharp metadata
    alt Sai định dạng / quá cỡ / sai kích thước
        A-->>C: 413 / 415 / 422
    end
    A->>A: sharp rotate + resize ≤ 2560 + WebP (bỏ metadata)
    A->>D: INSERT media_assets (status UPLOADING, storage_key uuid)
    A->>S: upload(key, buffer) timeout 20s
    alt Lỗi lưu ảnh
        A->>D: DELETE media_assets WHERE id = ? (best effort)
        A-->>C: 502 MEDIA_STORAGE_FAILED
    else Thành công
        A->>D: UPDATE media_assets SET status = PENDING WHERE id = ? AND status = UPLOADING
        A-->>C: 201 { data: { mediaId, url, width, height } }
    end
```

### 2.8 Luồng lưu cụm sân với ảnh

```mermaid
sequenceDiagram
    participant C as Client
    participant A as API
    participant D as MySQL
    C->>A: PUT /api/admin/venues/:id { ..., coverImage, gallery }
    A->>A: validate (Zod: key mẫu | {mediaId, alt}, ≤ 4, không trùng, không chứa ảnh bìa)
    A->>D: BEGIN; SELECT ... FROM venues WHERE id = ? FOR UPDATE
    alt Không có cụm
        A-->>C: 404 VENUE_NOT_FOUND
    end
    A->>D: SELECT ... FROM media_assets WHERE id IN (...) ORDER BY id FOR UPDATE
    alt Ảnh không tồn tại / sai purpose / cụm khác / PENDING của người khác / DELETING
        A->>D: ROLLBACK
        A-->>C: 400 BAD_REQUEST (details gallery / coverImage)
    else Hợp lệ
        A->>D: (kiểm giờ mở cửa như cũ → có thể 409 HOURS_CONFLICT_BOOKINGS)
        A->>D: UPDATE media_assets SET status = DETACHED, detached_at = NOW() (ảnh bị gỡ)
        A->>D: UPDATE media_assets SET status = ATTACHED, owner_id, attached_at, alt (ảnh trong danh sách)
        A->>D: UPDATE venues SET cover_image, gallery (key | "m:<id>"); COMMIT
        A-->>C: 200 { data: venue với ảnh đã resolve }
    end
```

### 2.9 Job dọn ảnh (BR-06, Q3)

`startMediaMaintenance()` khởi động ở `server.ts` (không ở `app.ts`, test không tự chạy), **mỗi 60 phút**, `unref()`; chỉ chạy khi `imageStorage` có. Mỗi lần tối đa 50 ảnh, từng ảnh độc lập (một ảnh lỗi không chặn ảnh khác, log tên lỗi):

1. Chọn ứng viên: `UPLOADING` và `created_at < now − 1 giờ`; `PENDING` và `created_at < now − 24 giờ`; `DETACHED` và `detached_at < now − 24 giờ`; `DELETING` và `updated_at < now − 10 phút` (lần trước lỗi giữa chừng).
2. Nhận việc bằng **UPDATE có điều kiện** (ADR-0009): `UPDATE media_assets SET status='DELETING' WHERE id=? AND <điều kiện của bước 1>`. 0 dòng → ảnh vừa được gắn lại / job khác đã nhận → bỏ qua. Lưu cụm giữ `FOR UPDATE` trên dòng ảnh nên UPDATE này chờ, sau commit điều kiện không còn đúng.
3. `imageStorage.delete(key)`; kết quả `deleted` hoặc `not_found` → `DELETE FROM media_assets WHERE id=? AND status='DELETING'`. Lỗi → giữ `DELETING`, lần sau thử lại.
- Cụm ngừng hoạt động: không làm gì, ảnh vẫn `ATTACHED` (BR-06 c).
- **Vì sao chạy trong tiến trình, không dùng cron / endpoint:** đã có tiền lệ `chat.maintenance` (live-chat 2.7); Railway chạy 1 tiến trình; không cần lộ endpoint có khoá bí mật hay dịch vụ cron ngoài; mọi câu có điều kiện nên nhiều instance chạy cùng lúc vẫn đúng. Dọn "khi có lần tải tiếp theo" bị loại: không có ai tải thì ảnh mồ côi nằm mãi.

## 3. Database và lưu trữ

### 3.1 Thay đổi Prisma

- **Thêm** enum `MediaPurpose { VENUE_PHOTO USER_AVATAR PROFILE_COVER }` (2 giá trị sau cho `account-tabs`, BR-10; khai sẵn để không cần migration đổi enum sau – xem TQ-9), enum `MediaStatus { UPLOADING PENDING ATTACHED DETACHED DELETING }`.
- **Thêm** model `MediaAsset` → bảng `media_assets`:

| Trường Prisma | Cột | Kiểu | Ghi chú |
| --- | --- | --- | --- |
| `id` | `id` | Int PK auto | `mediaId` trả cho client |
| `purpose` | `purpose` | `MediaPurpose` | quyết định loại đối tượng chủ (owner type) và quyền gắn (BR-05) |
| `status` | `status` | `MediaStatus` @default(UPLOADING) | vòng đời mục 2.3, 2.4, 2.9 |
| `provider` | `provider` | VarChar(20) | `cloudinary` / `fake` |
| `storageKey` | `storage_key` | VarChar(191) **unique** | Cloudinary `public_id`, `<prefix>/<purpose>/<uuid>` |
| `url` | `url` | VarChar(500) | URL gốc `https://res.cloudinary.com/<cloud>/image/upload/<public_id>.webp` (không transform) |
| `width`, `height` | `width`, `height` | Int | sau mã hoá lại |
| `bytes` | `bytes` | Int | sau mã hoá lại |
| `format` | `format` | VarChar(10) | `webp` |
| `alt` | `alt` | VarChar(150)? | BR-07 [Q5], NFC |
| `ownerId` | `owner_id` | Int? | `venues.id` khi `VENUE_PHOTO` (sau này `users.id` khi avatar). **Không khoá ngoại** (đa hình); toàn vẹn do service + resolver lọc |
| `uploadedById` | `uploaded_by_id` | Int FK → `users.id` (`onDelete: Restrict`) | người tải; PENDING chỉ người tải được gắn |
| `attachedAt` | `attached_at` | DateTime? | UTC |
| `detachedAt` | `detached_at` | DateTime? | UTC, mốc 24 giờ dọn |
| `createdAt`, `updatedAt` | `created_at`, `updated_at` | DateTime | |

- **Index:** `@@index([purpose, ownerId, status])` (resolver + tìm ảnh đang gắn của cụm khi lưu), `@@index([status, createdAt])` (job dọn), `@@index([uploadedById, createdAt])` (FK, tra theo người tải).
- `User` thêm quan hệ ngược `mediaAssets MediaAsset[]`.
- **`venues` không đổi**: `cover_image` VarChar(40) đủ chứa `m:<id>` (tối đa 12 ký tự); `gallery` Json vẫn là mảng chuỗi. Sửa chú thích trong `schema.prisma` cho đúng hai dạng giá trị. Key thư viện khớp `^[a-z]+-\d+$`, không bao giờ trùng tiền tố `m:`.
- **Tên migration:** `media_assets` (chỉ `CREATE TABLE` + index + FK; không UPDATE dữ liệu cũ, không đổi cột cũ). Sau đó `npx prisma generate`.

### 3.2 ERD

```mermaid
erDiagram
    users ||--o{ media_assets : "tải lên (uploaded_by_id)"
    venues |o..o{ media_assets : "sở hữu khi purpose = VENUE_PHOTO (owner_id, không FK)"
    venues {
        int id PK
        varchar name
        varchar slug UK
        varchar cover_image "key mẫu | m:<id> | NULL"
        json gallery "mảng ≤ 4: key mẫu | m:<id>, theo thứ tự hiển thị"
        boolean is_active
    }
    media_assets {
        int id PK
        enum purpose "VENUE_PHOTO | USER_AVATAR | PROFILE_COVER"
        enum status "UPLOADING | PENDING | ATTACHED | DETACHED | DELETING"
        varchar provider
        varchar storage_key UK
        varchar url
        int width
        int height
        int bytes
        varchar format
        varchar alt
        int owner_id "venues.id | users.id theo purpose"
        int uploaded_by_id FK
        datetime attached_at
        datetime detached_at
        datetime created_at
        datetime updated_at
    }
    users {
        int id PK
        varchar email UK
        enum role
    }
```

### 3.3 Lớp lưu trữ `ImageStorage` (`api/src/lib/media/`)

```ts
export interface ImageStorage {
  readonly provider: "cloudinary" | "fake";
  /** URL gốc (không transform) mà file sẽ có – để INSERT trước khi upload. */
  originalUrl(key: string): string;
  upload(key: string, data: Buffer, opts: { timeoutMs: number }): Promise<void>;
  delete(key: string): Promise<"deleted" | "not_found">;
}
export const imageStorage: ImageStorage | null; // null = chưa bật (thiếu khoá)
```

- `cloudinaryStorage.ts`: SDK `cloudinary` (v2, ghim bản), `uploader.upload_stream({ public_id: key, resource_type: "image", type: "upload", overwrite: false, invalidate: false })`; `delete` = `uploader.destroy(key, { invalidate: true })` (`"not found"` → `not_found`). Lỗi SDK chỉ log `http_code` + tên lỗi, không log message có thể chứa chữ ký.
- `fakeStorage.ts`: lưu trong `Map`, `originalUrl` = `https://res.cloudinary.com/fake-cloud/image/upload/<key>.webp`, có cờ `failNext("upload" | "delete")` cho test. `NODE_ENV=test` **luôn** dùng bản giả (giống email); dev / production không bao giờ dùng bản giả (Q4: không có chế độ lưu cục bộ).
- `createImageStorage(env)`: production / development đủ 3 biến → Cloudinary; thiếu cả 3 → `null`; **thiếu một phần → dừng khởi động** (envSchema `superRefine`), tránh "bật nửa vời".
- **Biến môi trường (API, chỉ tên):** `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `MEDIA_FOLDER` (tuỳ chọn, mặc định `sfm/<NODE_ENV>`, tách ảnh dev / prod trong cùng tài khoản). **Web:** `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME` (tên cloud không phải bí mật; dùng cho `remotePatterns` và kiểm URL ở web). Ghi vào `.env.example` hai bên (không giá trị) và README mục deploy.

### 3.4 URL hiển thị

- Hàm thuần `mediaDisplayUrl(url)` ở API: chèn transform sau `/image/upload/` → `.../image/upload/c_fill,g_center,ar_16:10,w_1600,f_auto,q_auto/<public_id>.webp`. Một biến thể duy nhất (thẻ, ảnh lớn, bộ ảnh đều 16:10 cắt giữa như ảnh mẫu 1600×1000). Web **không** tự dựng URL Cloudinary.
- Web hiển thị qua `next/image` mặc định (bộ tối ưu của Next co theo `sizes`, trả AVIF / WebP theo trình duyệt) → AC-03.5 không tải ảnh 5 MB. Chọn cách này thay vì `loader` Cloudinary vì `VenueCard` / `VenuePhotos` là Server Component (hàm `loader` không truyền qua được) và giữ một đường ảnh cho cả ảnh mẫu lẫn ảnh tải lên (xem TQ-4).
- `web/next.config.ts`:
  ```ts
  images: {
    qualities: [60, 75],
    remotePatterns: cloudName ? [{ protocol: "https", hostname: "res.cloudinary.com", pathname: `/${cloudName}/image/upload/**` }] : [],
  }
  ```
  `cloudName` đọc từ `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME`, kiểm `^[a-z0-9_-]{1,64}$`. Hàm web `isAllowedMediaUrl(url)` kiểm cùng tiền tố; URL không khớp (chưa cấu hình, cloud khác) → coi như không có ảnh (AC-03.4, không ô vỡ, `next/image` không ném lỗi host lạ).

## 4. Frontend

### 4.1 Màn hình

| Màn hình | Đường dẫn | Server / Client | API dùng | Ghi chú (SEO, 4 trạng thái) |
| --- | --- | --- | --- | --- |
| Form thêm / sửa cụm sân – phần "Ảnh cụm sân" | `/admin/venues` (dialog / trang form hiện có) | Client | `GET /api/admin/media/status`, `POST /api/admin/media/venue-photos`, `GET/POST/PUT /api/admin/venues` | Trang riêng tư (đã `noindex`). 4 trạng thái mục 4.3. 375px trước |
| Trang chủ – thẻ cụm sân nổi bật | `/` | Server (giữ) | `/api/venues` | Chỉ đổi nguồn ảnh; metadata giữ nguyên |
| Danh sách cụm sân | `/venues` | Server (giữ) | `/api/venues` | như trên |
| Chi tiết cụm sân | `/venues/[slug]` | Server, ISR `revalidate = 300` (giữ, ADR-0006) | `/api/venues/:slug` | Ảnh bìa vẫn `priority`, quality 60; JSON-LD `image` = [URL ảnh bìa tuyệt đối (Cloudinary hoặc `${siteUrl}/venues/<key>.webp`), ảnh OG]; OG giữ thẻ tự vẽ [Q8] |

### 4.2 Thành phần chính (`web/src/features/venues/`, `web/src/lib/`)

- `lib/venue-images.ts`: thêm kiểu `UploadedVenueImage`, `VenueImageRef = string | UploadedVenueImage`; hàm `resolveVenueImage(ref, { venueName, index })` → `{ src, alt, source: "library" | "upload" } | null` (alt tự sinh BR-07: "Ảnh cụm sân <tên>" / "Ảnh cụm sân <tên> – <thứ tự>"; URL không qua `isAllowedMediaUrl` → `null`). `VenueCard`, `VenuePhotos`, `seo.ts` chỉ gọi hàm này (một chỗ duy nhất biết hai nguồn).
- `features/venues/image-list.ts` (thay / mở rộng `image-picker.ts`, hàm thuần có test): state `{ cover: Item | null, gallery: Item[] }`, `Item = { uid, source: "library", key } | { uid, source: "upload", status: "uploading" | "error" | "done", progress, mediaId?, url?, previewUrl?, alt, errorCode? }`. Hàm: `addFiles(state, files)` → `{ state, accepted, rejected }` theo chỗ trống (AC-01.5; vào cuối bộ ảnh, bộ ảnh đủ 4 mà chưa có bìa thì thành ảnh bìa – TQ-3), `addLibrary`, `setCover` (AC-02.3: bìa cũ về đầu bộ ảnh nếu còn chỗ, không thì gỡ + trả cờ cảnh báo), `move(uid, delta)`, `reorder(from, to)`, `remove` (gỡ bìa không đôn ảnh khác – AC-02.4), `hasPending`, `toPayload` (chỉ ảnh `done` và ảnh mẫu; ảnh lỗi không gửi – AC-05.3).
- `hooks/use-image-upload.ts`: hàng đợi **nối tiếp** từng file, `XMLHttpRequest` (có `upload.onprogress`; `fetch` không có tiến độ tải lên), `withCredentials` cùng domain qua rewrites, huỷ (`abort`) khi đóng form, "Thử lại" đưa file vào lại hàng đợi. Xem trước tức thì bằng `URL.createObjectURL` (thu hồi khi xong / gỡ); xong thì đổi sang `url` từ server. Chặn sớm ở client (đuôi / MIME / > 5 MB) chỉ để báo nhanh, máy chủ vẫn kiểm.
- `components/venue-media-field.tsx`: phần ảnh trong `venue-form.tsx`, thay chỗ gắn `VenueImagePicker` hiện tại:
  - `UploadDropzone`: `<label>` + `input type="file" multiple accept="image/jpeg,image/png,image/webp"` ẩn trực quan; chạm / Enter / Space mở hộp chọn; kéo thả chỉ là thêm trên máy tính; mô tả "JPG, PNG hoặc WebP, tối đa 5 MB, tối thiểu 800×500 px" gắn bằng `aria-describedby`. Khoá khi `uploadEnabled = false` kèm câu theo `reason`.
  - Danh sách sắp xếp: `@dnd-kit/sortable` (đã có, dùng như Kanban) cho bộ ảnh; ảnh bìa là ô riêng đứng đầu, nhãn "Ảnh bìa". Mỗi ô: ảnh (`next/image`, `sizes` nhỏ), nhãn nguồn bằng chữ ("Ảnh tải lên" / "Ảnh mẫu"), nút "Đặt làm ảnh bìa", nút icon "Đưa lên" / "Đưa xuống" / "Gỡ ảnh" có `aria-label`, ô alt (chỉ ảnh tải lên, ≤ 150 ký tự) [Q5]; ô đang tải có thanh tiến độ (`role="progressbar"`), ô lỗi có câu lỗi + "Thử lại" + "Gỡ ảnh". Thông báo thêm / gỡ / đổi thứ tự qua vùng `aria-live="polite"`.
  - Nút "Chọn ảnh mẫu" mở `VenueImagePicker` hiện có (đổi sang chế độ chọn một ảnh để thêm vào danh sách chung, AC-02.5).
- `venue-form.tsx`: nút "Lưu" khoá khi `hasPending` + câu "Đang tải ảnh, vui lòng chờ" (AC-05.3); lỗi 400 `details` `coverImage` / `gallery.*` gộp về ô ảnh (mở rộng `withImageFieldErrors`).
- `lib/error-messages.ts`: thêm câu cho các mã mục 2.6.
- TanStack Query: `useMediaStatus()` (`staleTime` 5 phút); upload không dùng `useMutation` (cần tiến độ, hàng đợi) mà dùng hook riêng; lưu cụm dùng mutation hiện có.

### 4.3 Bốn trạng thái phần ảnh (US-05)

| Trạng thái | Giao diện |
| --- | --- |
| Đang tải | Dữ liệu cụm đang tải → skeleton phần ảnh (5 ô 16:10) như form hiện có; `media/status` đang tải → vùng tải hiện skeleton, ảnh mẫu dùng được |
| Lỗi | Lỗi tải cụm → câu lỗi + "Thử lại" (form hiện có). Lỗi `media/status` → vùng tải khoá + "Không kiểm tra được chức năng tải ảnh" + "Thử lại". Lỗi từng ảnh → ở ô ảnh |
| Rỗng | "Chưa có ảnh. Kéo thả ảnh vào đây, chọn ảnh từ máy hoặc chọn ảnh mẫu" (AC-05.2) |
| Có dữ liệu | Ô ảnh bìa + bộ ảnh theo thứ tự, đếm "x/5 ảnh" |

375px: một cột, ô ảnh rộng hết khung, nút thao tác ≥ 44 px dưới ảnh; kéo thả sắp xếp chỉ bật với chuột (dnd-kit `PointerSensor` có `activationConstraint`, điện thoại dùng nút Đưa lên / xuống).

### 4.4 Figma

Không màn hình nào cần Figma mới: form `/admin/venues` **không** thuộc 5 màn hình chính; `/` và `/venues/[slug]` thuộc danh sách nhưng **chỉ đổi nguồn ảnh**, bố cục giữ nguyên. Đề xuất bước 3 = **BỎ QUA**.

## 5. Rủi ro và cách xử lý

| Rủi ro | Cách xử lý |
| --- | --- |
| File độc: SVG có script, polyglot, đổi đuôi | Chỉ nhận 3 chữ ký; sharp giải mã được; **mã hoá lại** thành WebP mới (không bao giờ lưu byte gốc); bỏ qua tên file / MIME client |
| Bom giải nén (PNG nhỏ, kích thước khổng lồ), hết RAM | `limitInputPixels` 36 MP, kiểm kích thước từ header trước khi giải mã toàn ảnh, `sharp.concurrency(1)`, `cache(false)`, khoá 1 / tài khoản, 2 / hệ thống; multer memory ≤ 5 MB, `files: 1`, `parts: 1` |
| Body chậm giữ kết nối / RAM | Hạn 30 giây → 408 + đóng kết nối; `Content-Length` lớn → 413 trước khi đọc |
| Lộ GPS / EXIF | Mã hoá lại không chép metadata; test đọc lại file đầu ra không có EXIF |
| Lộ khoá Cloudinary | Chỉ trong env API; không gửi web, không log (lỗi SDK chỉ log mã); web chỉ biết cloud name |
| Tiêu hạn mức Cloudinary (demo, spam) | Chặn tài khoản demo [Q6]; 30 lần / 15 phút; ảnh lưu ≤ 2560 px WebP (~300–600 KB); job dọn 24 giờ. Transform tuỳ ý trên URL công khai: xem TQ-5 |
| File trên Cloudinary không có dòng DB (mồ côi không theo dõi được) | INSERT `UPLOADING` **trước** khi upload; job dọn `UPLOADING` > 1 giờ (xoá theo key, `not_found` vẫn coi là xong) |
| Đua giữa lưu cụm và job dọn | Lưu cụm khoá dòng ảnh `FOR UPDATE`; job nhận việc bằng UPDATE có điều kiện → chỉ một bên thắng; ảnh `DELETING` không gắn được |
| Gắn ảnh của người / cụm khác | `purpose` phải `VENUE_PHOTO`; PENDING chỉ của người tải; ATTACHED / DETACHED chỉ của cụm này; id không đoán ra URL (`storage_key` là uuid) |
| Deadlock | Thứ tự khoá cố định: `venues` → `media_assets` (id tăng). Đặt sân không chạm `media_assets` |
| Trang ISR cũ (≤ 5 phút) trỏ tới ảnh vừa gỡ | Ảnh gỡ giữ 24 giờ mới xoá file [Q3] |
| URL ảnh hỏng / chưa cấu hình `remotePatterns` | Resolver API bỏ ảnh không `ATTACHED`; web `isAllowedMediaUrl` → `null` → minh hoạ theo môn / bỏ khỏi lưới (AC-03.4) |
| sharp trên Docker `node:22-alpine` / Railway | sharp có bản dựng sẵn `linuxmusl-x64`; `npm ci` trong Dockerfile build stage; thêm smoke test `sharp.versions` ở CI |
| Thời gian | `attached_at` / `detached_at` / `created_at` UTC; mốc 24 giờ tính bằng `NOW()` của DB trong câu SQL, không trộn giờ máy API |
| Tiền | Không liên quan |

## 6. Danh sách task

### Backend
- [ ] **BE-1** Thêm phụ thuộc ghim bản: `multer` 2.x (≥ 2.0.2, đã vá các CVE 2025) + `@types/multer`, `sharp`, `cloudinary`. `envSchema`: 4 biến mục 3.3, kiểm "đủ cả 3 hoặc không có"; `.env.example`. Test envSchema.
- [ ] **BE-2** Migration `media_assets` (enum + model + index + quan hệ `User`), sửa chú thích `venues.cover_image` / `gallery`; `prisma generate`.
- [ ] **BE-3** `lib/media/`: interface `ImageStorage`, `fakeStorage`, `cloudinaryStorage`, `createImageStorage`, `mediaDisplayUrl`. Unit test (bản Cloudinary test bằng mock SDK, không gọi mạng).
- [ ] **BE-4** `lib/media/imageInspect.ts`: chữ ký đầu file + sharp metadata + kích thước theo EXIF + mã hoá lại. Fixture sinh bằng sharp trong test (JPEG / PNG / WebP hợp lệ, 799×500, 800×499, 6001×800, PNG / WebP động, GIF, SVG, header HEIC, PDF đổi đuôi, JPEG có GPS EXIF + orientation 6).
- [ ] **BE-5** Dời `drainThenFail` sang `lib/drainBody.ts` (excel-import import lại, test cũ vẫn xanh). `readImageUpload` (multer + kiểm Content-Type / Content-Length + hạn 30 giây), `mediaUploadLimiter`, `uploadLock`.
- [ ] **BE-6** Module `modules/media/` (`media.routes.ts`, `media.controller.ts`, `media.service.ts`, `media.messages.ts`): `GET /status`, `POST /venue-photos`; gắn `app.use("/api/admin/media", ...)`. Test int: 401, 403 khách / nhân viên, 403 demo, 503 chưa bật, 429 (limiter nhỏ), 400 / 408 / 413 / 415 / 422, 502 (fake `failNext`), 201 + dòng `PENDING`, không còn dòng khi 502.
- [ ] **BE-7** `lib/venueImages.ts`: `VenueImageInput` Zod, `parseVenueImageRefs`, `serializeVenueImages`, câu lỗi mới; `resolveVenueImages` (một câu SQL). Sửa `venue.service` (POST thành transaction, PUT gắn / gỡ theo mục 2.4) và `browse.service`. Test int: dữ liệu cũ chỉ key → response y hệt trước; trộn hai nguồn + thứ tự; AC-02.6 (không tồn tại, PENDING người khác, ATTACHED cụm khác, `DELETING`, sai purpose, trùng, > 4, chứa bìa, có `url`); gỡ → `DETACHED`; gắn lại trong 24 giờ; 2 PUT song song cùng cụm (`Promise.all`) → không 500, BR-01 đúng; 2 cụm cùng gắn 1 ảnh → một 200, một 400.
- [ ] **BE-8** `modules/media/media.maintenance.ts` + khởi động ở `server.ts`. Test với `now` giả: dọn PENDING / DETACHED > 24 giờ, giữ < 24 giờ và ATTACHED (kể cả cụm ngừng), `UPLOADING` > 1 giờ, delete lỗi → giữ `DELETING` rồi lần sau xong, đua với PUT gắn lại (UPDATE có điều kiện trả 0 dòng).
- [ ] **BE-9** OpenAPI (`docs/openapi.routes.ts`, `docs/api/openapi.json` qua `npm run openapi`), Postman: thư mục "Media" (status, tải ảnh `form-data` field `file`, PUT cụm với ảnh trộn), README API mục biến môi trường. Typecheck + lint + test.

### Frontend
- [ ] **FE-1** `lib/venue-images.ts`: kiểu mới, `resolveVenueImage`, `isAllowedMediaUrl`, alt tự sinh; `next.config.ts` `remotePatterns`; `.env.example`. Unit test.
- [ ] **FE-2** `VenueCard`, `VenuePhotos`, `seo.ts` (JSON-LD) dùng `resolveVenueImage`; test hiện cả hai nguồn, URL lạ → minh hoạ / bỏ khỏi lưới, JSON-LD URL tuyệt đối.
- [ ] **FE-3** `image-list.ts` hàm thuần + test (thêm theo chỗ trống, đặt bìa có / không còn chỗ, gỡ bìa, đổi thứ tự, `toPayload` bỏ ảnh lỗi / đang tải). Cập nhật `validation/venues.ts` + test parity với API.
- [ ] **FE-4** `use-image-upload.ts` (XHR, hàng đợi nối tiếp, tiến độ, thử lại, huỷ) + câu lỗi trong `error-messages.ts`. Test với XHR giả.
- [ ] **FE-5** `venue-media-field.tsx` (dropzone, ô ảnh, dnd-kit sortable + nút Đưa lên / xuống, ô alt, chọn ảnh mẫu, 4 trạng thái, khoá khi chưa bật / demo). Test Testing Library: bàn phím, `aria-label`, nhãn nguồn bằng chữ, trạng thái rỗng / khoá.
- [ ] **FE-6** Gắn vào `venue-form.tsx`: khoá "Lưu" khi còn ảnh đang tải, gửi payload mới, hiện lỗi 400 dưới phần ảnh. Cập nhật `venue-form.images.test.tsx`.
- [ ] **FE-7** E2E Playwright (mục 7). `npm run lint`, `npm run build`, Lighthouse mobile `/` và `/venues/[slug]` vẫn ≥ 90 (ghi `docs/lighthouse.md`).

## 7. Chiến lược test

- **API (Vitest + Supertest, DB test thật):** `NODE_ENV=test` luôn dùng `fakeStorage` – **không gọi Cloudinary thật** ở bất kỳ test nào. Ảnh mẫu sinh bằng sharp ngay trong test (không commit file nhị phân lớn). Router media nhận `limiter`, `lock`, `storage` làm tham số (như `createAdminImportRouter`) để test 429 / 503 / 502 với giá trị nhỏ.
- **Web (Vitest + Testing Library):** hàm thuần, hook upload với XHR giả, component phần ảnh, component công khai.
- **E2E (Playwright, chạy CI):** CI không có khoá Cloudinary → (1) form hiện "Chức năng tải ảnh chưa được bật", ảnh mẫu vẫn thêm / đặt bìa / đổi thứ tự / lưu, trang `/venues/[slug]` hiện đúng thứ tự; (2) luồng tải lên giả lập bằng `page.route` cho `POST /api/admin/media/venue-photos` và `GET /status` (thành công có tiến độ, 413 / 415 ở từng ô, ô lỗi + Thử lại, nút Lưu khoá khi đang tải) ở màn 375px và desktop. Luồng Cloudinary thật chỉ thử tay khi nghiệm thu (TQ-6).

## 8. Quyết định kiến trúc

- [ADR-0028: Lưu trữ ảnh tải lên – bảng `media_assets` chung, Cloudinary sau interface, tải qua API, ref `m:<id>` trong cột cũ](../../adr/0028-luu-tru-anh-tai-len-media-assets-va-cloudinary.md) – **Đề xuất**.
- Mở rộng quyết định "không tải ảnh lên" của ui-polish design-api (không thay thế: thư viện 15 ảnh giữ nguyên).

## 9. Câu hỏi cho chủ dự án (thêm ngoài Q1–Q11)

- [ ] **TQ-1 – Lưu ảnh đã mã hoá lại, không lưu ảnh gốc:** API đổi mọi ảnh sang WebP, cạnh dài ≤ 2560 px, bỏ metadata rồi mới lưu. *Đề xuất: đồng ý* – chắc chắn bỏ EXIF / GPS, chặn file độc, tiết kiệm hạn mức. Mất ảnh gốc độ phân giải cao (không cần cho web).
- [ ] **TQ-2 – Cách hiểu "tối thiểu 800×500":** *Đề xuất:* sau khi xoay theo EXIF, **rộng ≥ 800 và cao ≥ 500** (ảnh dọc 600×1000 bị từ chối; ảnh dọc điện thoại 3024×4032 vẫn nhận và được cắt giữa 16:10). Hay kiểm theo "cạnh dài ≥ 800, cạnh ngắn ≥ 500"?
- [ ] **TQ-3 – Ảnh mới khi bộ ảnh đủ 4 mà chưa có ảnh bìa:** *Đề xuất:* ảnh mới thành ảnh bìa (vẫn trong giới hạn 5). Hay chỉ báo "đủ ảnh"?
- [ ] **TQ-4 – Tối ưu ảnh qua Next (`/_next/image`) hay loader Cloudinary:** *Đề xuất: Next* (Server Component dùng được, một đường cho cả hai nguồn). Nhược: tính vào hạn mức tối ưu ảnh của Vercel (ít cụm sân nên không đáng kể).
- [ ] **TQ-5 – Bật "Strict transformations" trên Cloudinary:** URL công khai cho phép ai cũng tự đổi transform và tốn hạn mức. *Đề xuất: bản này dùng transform cố định trong code; ghi README hướng dẫn bật Strict transformations + named transformation khi deploy* (cấu hình trên console, không đổi code nhiều).
- [ ] **TQ-6 – E2E không chạy Cloudinary thật:** CI giả lập API tải ảnh; luồng thật thử tay khi nghiệm thu bằng tài khoản Cloudinary của chủ dự án. *Đề xuất: đồng ý.*
- [ ] **TQ-7 – Ảnh vừa tải (PENDING) chỉ người tải được gắn:** hai Quản lý không dùng chung ảnh chưa lưu của nhau. *Đề xuất: đồng ý.*
- [ ] **TQ-8 – Response ảnh dạng "chuỗi hoặc object":** ảnh mẫu giữ dạng chuỗi key như hiện nay (client / test cũ không đổi), ảnh tải lên là object. *Đề xuất: đồng ý.* Phương án khác: mọi ảnh đều là object có `source` (gọn kiểu hơn nhưng phải sửa mọi chỗ đọc và test cũ).
- [ ] **TQ-9 – Khai sẵn `USER_AVATAR`, `PROFILE_COVER` trong enum:** *Đề xuất: có* (BR-10), chưa có route nào dùng; `account-tabs` chỉ thêm route + quy tắc quyền.
- [ ] **TQ-10 – Không có route xoá ngay ảnh vừa tải:** gỡ ô trước khi lưu → ảnh nằm PENDING tới khi job dọn (24 giờ). *Đề xuất: đồng ý* (ít API hơn; hạn mức không đáng kể).

**Ghi chú về requirements (không tự sửa):** AC-01.5 nói "tải 1 file đầu" khi còn 1 chỗ – thiết kế áp theo thứ tự file trong hộp chọn; BR-02 "800×500" chưa nói ảnh dọc (TQ-2); AC-01.1 "thêm vào cuối bộ ảnh" chưa nói trường hợp bộ ảnh đủ mà thiếu bìa (TQ-3).

## 10. Ghi chú hiện thực backend (2026-12-13)

Chốt khi viết code, áp đề xuất mặc định của câu hỏi BA trong `test-cases.md`:

- **BA-1 (bom giải nén):** kích thước đọc từ **header** bằng `sharp().metadata()` (không giải mã pixel) trước mọi bước khác; cạnh > 6000 hoặc tổng điểm ảnh > 36 MP → 422 `MEDIA_DIMENSIONS_TOO_LARGE`. Khi mới giải mã để mã hoá lại mới đặt `limitInputPixels` = 36 MP (lớp chặn thứ hai). Lưu ý: `limitInputPixels` của sharp cũng áp cho `metadata()`, nên bước đọc header **không** đặt giới hạn đó (nếu đặt, ảnh quá lớn rơi vào 415 thay vì 422).
- **BA-2 (CSRF multipart):** cookie phiên đặt `SameSite=Lax` (`api/src/lib/authCookie.ts`), nên `POST` từ trang ở **site khác** (form multipart, không qua preflight CORS) không được gửi cookie → 401, không tải được gì. Không thêm kiểm `Origin` riêng cho route tải ảnh. Giới hạn cần biết: "same-site" bỏ qua cổng, nên trên máy dev một trang `localhost:<cổng khác>` vẫn là same-site (chỉ ảnh hưởng dev; production web và API đi chung một origin qua rewrites của Vercel). TC-830 vẫn là kiểm tay.
- **BA-3 (Strict transformations):** không bật Strict ở bản này; README mục "Tải ảnh cụm sân" ghi cách bật và chuỗi phải thêm vào *Allowed strict transformations*: `c_fill,g_center,ar_16:10,w_1600,f_auto,q_auto`.
- **BA-4:** thiếu phần `file` / không phải multipart / field lạ → 400 `MEDIA_FILE_REQUIRED`; file 0 byte → 415 `MEDIA_UNSUPPORTED_TYPE`.
- **BA-5 (sửa theo review M-1):** route `POST` / `PUT /api/admin/venues` vẫn không chặn demo; nhưng trong `applyVenueImages` (`venue.media.ts`) tài khoản demo (`createDemoCheck`) được đổi **ảnh mẫu** thoải mái, còn lần lưu nào làm đổi danh sách **ảnh tải lên** (gỡ, thêm, đổi thứ tự, đổi alt, đổi vai trò bìa / bộ ảnh) → 403 `DEMO_ACCOUNT_READONLY`, rollback cả lần lưu (TC-831). So sánh chữ ký `[vai trò, mediaId, alt]` của ảnh tải lên trước / sau; chỉ hỏi DB "có phải demo không" khi hai chữ ký khác nhau. `POST /api/admin/media/venue-photos` vẫn chặn demo.
- **Review vòng 2 (bảo mật Thấp #1-#3):** cờ demo lấy TRƯỚC `$transaction` (service) và truyền vào `applyVenueImages` như boolean bắt buộc, không còn truy vấn `prisma` toàn cục trong transaction. Demo gửi `mediaId` mới (không có trong ảnh đang lưu) → 403 `DEMO_ACCOUNT_READONLY` ngay, trước kiểm 400 và khoá (demo không phân biệt được 400 / 403); POST cụm của demo kèm ảnh tải lên → 403 trước `INSERT`. Câu message giữ nguyên.

Lệch nhỏ so với bản thiết kế phía trên (không đổi API, không đổi mã lỗi):

- Mốc thời gian trong SQL dùng `UTC_TIMESTAMP(3)` thay cho `NOW()`: cột `DateTime` do Prisma ghi UTC, còn `NOW()` theo múi giờ phiên của MySQL nên có thể lệch. Vẫn là giờ của DB, không phải giờ máy API.
- `media.maintenance` không nhận tham số `now` giả; test dựng `created_at` / `detached_at` / `updated_at` lùi so với giờ hiện tại.
- Trang công khai `/api/venues` tối đa 12 cụm / trang (`browse.schema`), nên TC-751 đếm câu SQL ở 12 cụm (công khai) và 20 cụm (`/api/admin/venues`, 20 / trang): mỗi nơi đúng 1 câu `media_assets`; dữ liệu chỉ có ảnh mẫu thì **không** thêm câu nào.
- Ảnh đang lưu ở cột nhưng không còn `ATTACHED` đúng cụm (dữ liệu rác) mà client không gửi lại: khi PUT chỉ gửi một trường ảnh, phần rác đó bị bỏ và cột được ghi lại sạch thay vì trả 400 cho thứ client không gửi.
- `drainThenFail` nằm ở `api/src/lib/drainBody.ts`; `imports.routes.ts` vẫn export lại `DRAIN_MS`, `drainThenFail` để import cũ và test cũ không đổi.
- Câu lỗi `galleryTooMany` đổi tên `tooMany` (câu mới theo design 2.4); web dùng cùng câu ở `web/src/lib/validation/venues.ts` (FE-3).
- **L-1 (review bảo mật):** upload lên dịch vụ ảnh gặp `StorageError` loại `TIMEOUT` thì **giữ** dòng `UPLOADING` (không xoá): yêu cầu có thể vẫn hoàn tất phía dịch vụ, xoá dòng sẽ để file mồ côi; job dọn xoá theo key sau 1 giờ, `not_found` coi là xong (TC-704, TC-832). Lỗi khác vẫn xoá dòng; nếu xoá dòng lỗi thì ghi `logger.warn({ event: "media.storage", op: "cleanup", mediaId })` (TC-833).
- **L-2:** sharp `.timeout({ seconds: 15 })` (`MEDIA_LIMITS.sharpTimeoutSeconds`) cho bước giải mã + mã hoá lại; quá hạn rơi vào `catch` hiện có → 415 `MEDIA_UNSUPPORTED_TYPE` (ảnh không xử lý được trong hạn; không thêm mã lỗi mới cho web). Không giả lập được ổn định trong test nên không có test riêng.
- **Job dọn:** ngoài chu kỳ 60 phút, chạy một lần sau 3 phút kể từ khi khởi động (API khởi động lại thường xuyên thì job vẫn tới lượt); tắt khi `NODE_ENV=test`.
- **Cấu trúc:** `api/src/lib/venueImages.ts` chỉ còn phần thuần (không import prisma); phần đọc ghép `media_assets` ở `api/src/lib/venueImages.reader.ts`. `parseVenueImageRefs` bỏ ảnh bìa khỏi bộ ảnh rồi mới cắt còn 4.
