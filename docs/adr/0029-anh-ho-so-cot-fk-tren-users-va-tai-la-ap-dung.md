# ADR-0029: Ảnh hồ sơ – cột FK trên `users` và "tải là áp dụng"

- **Ngày:** 2026-12-13
- **Trạng thái:** Chấp nhận (2026-12-13, duyệt cùng `docs/features/account-tabs/design.md`)

## Bối cảnh
`account-tabs` thêm ảnh đại diện (mọi vai trò) và ảnh bìa hồ sơ (ADMIN / STAFF) trên hạ tầng `media_assets` + Cloudinary của ADR-0028. Mỗi người tối đa 1 ảnh mỗi loại đang dùng; avatar phải có trong `/api/auth/me` (gọi ở mỗi lần render trang riêng tư và header); không được gắn ảnh của người khác hay sai loại; Q14 đề xuất ảnh có hiệu lực ngay sau khi tải. Cần chọn (a) nơi lưu "ảnh nào đang dùng" và (b) tải và gắn là một hay hai bước. Cách này sẽ là mẫu cho các ảnh gắn với một đối tượng sau này (vd ảnh đánh giá).

## Các phương án
**Lưu ảnh đang dùng**
1. **Chỉ dùng `media_assets.owner_id` đa hình** (ảnh `ATTACHED` có `purpose = USER_AVATAR`, `owner_id = user`): không đổi `users`. Nhược: "tối đa 1" chỉ do service bảo đảm; đọc avatar phải tìm theo `(purpose, owner_id, status)`; không có FK.
2. **Chuỗi `m:<id>` trong cột VarChar của `users`** (như `venues.cover_image`): nhất quán với cụm sân. Nhược: không FK, phải resolver lọc; lợi thế của venue (trộn ảnh mẫu, thứ tự) không có ở đây.
3. **Cột `avatar_media_id` / `cover_media_id` INT NULL UNIQUE, FK → `media_assets.id` (`ON DELETE SET NULL`)**, đồng thời vẫn ghi `owner_id = users.id`: DB bảo đảm 1:1 và tham chiếu tồn tại; đọc bằng khoá chính. Nhược: thêm 2 cột + 2 FK; schema Prisma phải đặt tên quan hệ vì có 3 quan hệ `User`–`MediaAsset`.

**Tải và gắn**
4. **Hai bước** (tải → `mediaId` PENDING; lưu hồ sơ kèm `mediaId`): hợp với "bấm Lưu mới áp dụng". Nhược: thêm đầu vào `mediaId` phải kiểm quyền; web phải giữ trạng thái ảnh chờ lưu.
5. **Một bước** (`POST /api/me/media/avatar` tải xong thì gắn ngay trong transaction ngắn `users FOR UPDATE`): không có đầu vào `mediaId` / URL, ít trạng thái. Nhược: không có "xem trước rồi mới lưu"; huỷ giữa chừng có thể vẫn được áp dụng.

## Quyết định
Chọn **3 + 5**. Upload (sharp + Cloudinary) chạy **ngoài** transaction; sau đó transaction khoá `users FOR UPDATE` → `media_assets` (id tăng) → ảnh mới `ATTACHED` bằng UPDATE có điều kiện (`PENDING`, đúng `purpose`, `uploaded_by_id` = người gọi), ảnh cũ `DETACHED`, cập nhật cột. Thứ tự khoá `users → media_assets` cùng chiều với `venues → media_assets`; job dọn của ADR-0028 không đổi. Loại ảnh lấy từ đường dẫn, không do client chọn. Nếu chủ dự án chọn "bấm Lưu mới áp dụng" thì chuyển sang 3 + 4 (cột vẫn giữ).

## Hệ quả
- Dễ hơn: "1 ảnh đang dùng" do UNIQUE bảo đảm; `/api/auth/me` đọc avatar bằng khoá chính; không có bề mặt "gắn `mediaId` của người khác".
- Khó hơn: hai cách tham chiếu ảnh cùng tồn tại (`m:<id>` cho cụm sân, FK cho người dùng) – ghi rõ trong `schema.prisma`; route ảnh hồ sơ trả cả `PublicUser`, nên mọi nơi dựng `PublicUser` phải qua `toPublicUser`.
- Việc thêm: hồ sơ kiểm ảnh theo loại (`MEDIA_PROFILES`: tối thiểu, cách cắt, transform) dùng chung cho mọi loại ảnh; README thêm transform avatar / bìa vào danh sách Strict transformations.
