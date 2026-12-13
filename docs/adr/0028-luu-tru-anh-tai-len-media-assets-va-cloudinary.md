# ADR-0028: Lưu trữ ảnh tải lên – bảng `media_assets` chung, Cloudinary sau interface, tải qua API, ref `m:<id>` trong cột cũ

- **Ngày:** 2026-12-13
- **Trạng thái:** Chấp nhận (2026-12-13) (duyệt cùng `docs/features/media-upload/design.md`)

## Bối cảnh
Chức năng `media-upload` cho Quản lý tải ảnh cụm sân từ máy, trộn với thư viện 15 ảnh mẫu đang lưu dạng key trong `venues.cover_image` (VarChar(40)) và `venues.gallery` (Json). Ràng buộc: kiểm file theo nội dung, bỏ EXIF, không lưu file lâu dài trên đĩa API (Railway), dữ liệu cũ phải đúng không cần sửa tay, test không gọi dịch vụ thật, thiếu khoá thì app vẫn chạy, và hạ tầng phải dùng lại cho ảnh đại diện / ảnh bìa hồ sơ (`account-tabs`). Quyết định ảnh hưởng nhiều chức năng sau này và khó đổi khi đã có dữ liệu.

## Các phương án
**Đường tải**
1. **Trình duyệt tải thẳng lên Cloudinary (chữ ký từ API):** API không chịu băng thông. Nhược: kiểm nội dung chủ yếu do Cloudinary, API phải xác minh lại sau; file độc / EXIF đã nằm trên Cloudinary trước khi kiểm; khó test bằng bản giả; mỗi loại ảnh phải ký tham số riêng.
2. **Qua API (multipart, multer memoryStorage ≤ 5 MB) → sharp kiểm + mã hoá lại → Cloudinary:** kiểm tập trung một chỗ, không bao giờ lưu byte gốc, dễ test. Nhược: API nhận 5 MB / file, tốn RAM khi giải mã (giới hạn bằng khoá đồng thời).

**Cách lưu ảnh của cụm**
3. **Bảng nối `venue_photos` (venue_id, vị trí, key | media_id FK):** chuẩn hoá, có FK. Nhược: phải chuyển dữ liệu cũ, sửa mọi chỗ đọc, migration có rủi ro.
4. **Giữ hai cột cũ, ảnh tải lên ghi `m:<id>`; vòng đời ảnh nằm ở bảng chung `media_assets` (purpose, status, owner_id):** migration chỉ thêm bảng, dữ liệu cũ đúng nguyên trạng, thứ tự vẫn là thứ tự mảng. Nhược: không có FK từ cột cụm tới ảnh – resolver phải lọc ảnh không còn `ATTACHED`.

**Nhà lưu trữ**
5. **Lưu đĩa cục bộ / volume:** mất khi redeploy, không có CDN. 6. **S3 / R2:** phải tự lo biến đổi ảnh. 7. **Cloudinary (gói miễn phí) sau interface `ImageStorage`:** có CDN + biến đổi `f_auto,q_auto`, bản giả cho test, đổi nhà khác chỉ viết adapter mới.

## Quyết định
Chọn **2 + 4 + 7**.
- `POST /api/admin/media/venue-photos` nhận 1 file multipart (multer 2, memoryStorage, `files: 1`, ≤ 5 MB), kiểm chữ ký đầu file + sharp (`limitInputPixels`, từ chối ảnh động), mã hoá lại WebP ≤ 2560 px không metadata, rồi `ImageStorage.upload`. Khoá 1 lần / tài khoản, 2 / hệ thống.
- Bảng `media_assets` (purpose `VENUE_PHOTO | USER_AVATAR | PROFILE_COVER`; status `UPLOADING → PENDING → ATTACHED ⇄ DETACHED → DELETING`; `owner_id` đa hình không FK). INSERT `UPLOADING` trước khi upload để không có file nào trên Cloudinary mà DB không biết.
- Gắn / gỡ ảnh trong transaction lưu cụm: `venues FOR UPDATE` → `media_assets FOR UPDATE` theo id tăng. Job trong tiến trình (mỗi giờ) dọn ảnh mồ côi / bị gỡ sau 24 giờ bằng UPDATE có điều kiện (ADR-0009).
- API trả URL hiển thị Cloudinary có transform cố định; web dùng `next/image` + `remotePatterns`. `NODE_ENV=test` luôn dùng bản giả; thiếu khoá → 503 `MEDIA_DISABLED`, mọi thứ khác chạy bình thường.

## Hệ quả
- Dễ hơn: `account-tabs` chỉ thêm route + quy tắc quyền theo `purpose`; đổi nhà lưu trữ chỉ thay adapter; dữ liệu cũ và client cũ (ảnh mẫu vẫn là chuỗi key) không đổi.
- Khó hơn: toàn vẹn cột cụm ↔ ảnh dựa vào service + resolver chứ không vào FK; thêm một job nền và 3 phụ thuộc (`multer`, `sharp`, `cloudinary`) phải theo dõi bảo mật; sharp cần bản dựng cho Alpine.
- Việc thêm: hướng dẫn cấu hình Cloudinary (biến môi trường, cân nhắc Strict transformations) trong README; xem lại khi chạy nhiều tiến trình (khoá đồng thời và rate limit đang lưu trong bộ nhớ, như ADR-0019 / ADR-0020).
