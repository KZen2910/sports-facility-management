-- ui-polish đợt 1 (design-api.md): ảnh cụm sân chọn từ thư viện cố định (src/lib/venueImages.ts).
-- Chỉ thêm 2 cột NULL, không đổi khoá / khoá ngoại / index. Key được kiểm ở API (Zod), không ở DB.
-- AlterTable
ALTER TABLE `venues` ADD COLUMN `cover_image` VARCHAR(40) NULL,
    ADD COLUMN `gallery` JSON NULL;
