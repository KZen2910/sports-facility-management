# Ảnh cụm sân – thiết kế API (ui-polish, đợt 1)

Quyết định của chủ dự án: ảnh Unsplash lưu trong repo ở `web/public/venues/<key>.webp`; admin chọn ảnh từ thư viện có sẵn, không tải ảnh lên.

## Thư viện ảnh (15 key)

Nguồn sự thật duy nhất: `api/src/lib/venueImages.ts` (`VENUE_IMAGE_KEYS`).

| Môn | Key |
| --- | --- |
| Bóng đá mini | `football-1` … `football-5` |
| Pickleball | `pickleball-1` … `pickleball-5` |
| Cầu lông | `badminton-1` … `badminton-5` |

Thêm ảnh mới: thêm file `.webp` ở web, rồi tăng danh sách trong `venueImages.ts` (không cần migration).

## Database

Migration `20261127110253_venue_images`: chỉ thêm 2 cột NULL vào `venues`, không đổi khoá, khoá ngoại, index.

| Cột | Kiểu | Ý nghĩa |
| --- | --- | --- |
| `cover_image` | `VARCHAR(40) NULL` | Key ảnh bìa; `NULL` = chưa có ảnh |
| `gallery` | `JSON NULL` | Mảng key, tối đa 4, không trùng, không chứa ảnh bìa; `NULL` = chưa có |

Lý do chọn JSON thay vì bảng `venue_images`: số ảnh ít và cố định (≤ 4), luôn đọc / ghi cùng dòng cụm sân, không cần truy vấn theo ảnh. Lưu **key** (không lưu URL) để đổi nơi chứa ảnh (CDN, `next/image`) mà không sửa dữ liệu. Key kiểm ở API (Zod), không kiểm ở DB; khi đọc, key không còn trong thư viện bị bỏ qua (`coverImage` → `null`, phần tử `gallery` bị lọc), nên dữ liệu cũ không làm hỏng response.

## Endpoint thay đổi

### Ghi: `POST /api/admin/venues`, `PUT /api/admin/venues/:id`

Thêm 2 trường tuỳ chọn vào body:

| Trường | Kiểu | POST thiếu trường | PUT thiếu trường |
| --- | --- | --- | --- |
| `coverImage` | key hoặc `null` (bỏ ảnh bìa) | `null` | giữ nguyên ảnh đang lưu |
| `gallery` | mảng key (`[]` = bỏ hết) | `[]` | giữ nguyên ảnh đang lưu |

PUT chỉ gửi một trong hai trường: kiểm "bộ ảnh không chứa ảnh bìa" với giá trị đang lưu (trong transaction đã khoá dòng cụm). Body vẫn theo quy ước cũ của module venues: trường lạ bị bỏ (TC-026), không đổi sang strict để giữ hợp đồng đã duyệt.

Lỗi mới: 400 `BAD_REQUEST`, `details: [{ field, message }]`:

| `field` | `message` |
| --- | --- |
| `coverImage` | Ảnh bìa không có trong thư viện ảnh |
| `gallery` | Bộ ảnh phải là danh sách ảnh trong thư viện |
| `gallery.<i>` | Ảnh không có trong thư viện ảnh |
| `gallery` | Bộ ảnh tối đa 4 ảnh |
| `gallery` | Bộ ảnh có ảnh bị trùng |
| `gallery` | Bộ ảnh không được chứa ảnh bìa |

### Đọc: thêm `coverImage: string | null` và `gallery: string[]` (luôn là mảng)

- `GET /api/admin/venues` (mỗi phần tử `data[]`), `GET /api/admin/venues/:id`, response của POST / PUT
- `GET /api/venues` (mỗi thẻ cụm, cũng là nguồn "cụm nổi bật" của trang chủ – không có endpoint nổi bật riêng)
- `GET /api/venues/:slug`

Ví dụ `GET /api/venues/clb-pickleball-sao-mai`:

```json
{
  "data": {
    "id": 2,
    "slug": "clb-pickleball-sao-mai",
    "name": "CLB Pickleball Sao Mai",
    "coverImage": "pickleball-1",
    "gallery": ["pickleball-2", "pickleball-3", "pickleball-4"],
    "fromPrice": "120000",
    "...": "các trường cũ giữ nguyên"
  }
}
```

Web ghép URL: `/venues/${key}.webp`; `coverImage === null` → ảnh dự phòng theo môn.

## Seed

`api/prisma/seedVenueImages.ts`: mọi cụm mẫu có ảnh bìa (khác nhau giữa các cụm, theo môn chính) + 3 ảnh bộ ảnh. Thêm cụm mẫu mới mà chưa khai báo ảnh → seed dừng với thông báo rõ.

## Test

- `api/src/lib/venueImages.test.ts`: danh sách key, Zod schema, đọc cột ảnh an toàn
- `api/src/modules/venues/venue.images.int.test.ts`: POST / PUT (lưu, giữ nguyên, xoá, 400 từng câu lỗi, 401 / 403), API admin + công khai trả ảnh, migration chỉ thêm 2 cột và index `venues` không đổi
- `api/prisma/seedVenueImages.test.ts`: mọi cụm trong `seed.ts` có ảnh hợp lệ, ảnh bìa không trùng
