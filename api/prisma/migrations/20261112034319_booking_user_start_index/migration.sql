-- Đếm đơn sắp tới của khách (user_id = ? AND start_at > ?) và trang "Đơn của tôi" (bước 6).
-- MySQL cần một index có cột đầu là user_id cho khoá ngoại bookings_user_id_fkey, nên PHẢI tạo
-- index mới TRƯỚC rồi mới xoá index cũ (xoá trước sẽ lỗi "needed in a foreign key constraint").
-- Prisma chỉ sinh câu CreateIndex; câu DropIndex thêm tay (design booking mục 3, TC-110).

-- CreateIndex
CREATE INDEX `bookings_user_id_start_at_idx` ON `bookings`(`user_id`, `start_at`);

-- DropIndex
DROP INDEX `bookings_user_id_idx` ON `bookings`;
