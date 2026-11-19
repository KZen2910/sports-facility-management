-- recurring-booking: review bảo mật TB-2 và C-1 (design mục 3, ADR-0010). VIẾT TAY, vì Prisma sinh
-- "DROP FOREIGN KEY bookings_court_id_fkey → DROP INDEX → CREATE INDEX → ADD FOREIGN KEY
-- courts_venue_id_fkey" (sai tên: courts_venue_id_fkey đã có từ init, bookings_court_id_fkey bị mất).
--
-- Khoá ngoại bookings_court_id_fkey cần LUÔN có một index có cột đầu court_id, nên tạo index mới
-- TRƯỚC rồi mới xoá index cũ (như 20261112034319_booking_user_start_index).
--
-- Vì sao có index RIÊNG (court_id) và phải tạo TRƯỚC index có status: InnoDB gắn khoá ngoại vào index
-- đầu tiên (theo thứ tự tạo) có cột đầu court_id. Nếu khoá ngoại gắn vào (court_id, start_at, end_at,
-- status) thì mỗi UPDATE status (huỷ đơn, huỷ chuỗi, check-in) sửa index của khoá ngoại → InnoDB kiểm
-- khoá ngoại → xin khoá S trên dòng courts: huỷ phải chờ transaction đặt sân / bảng giá đang giữ
-- khoá sân (đảo thứ tự khoá bookings → courts, nguy cơ deadlock). Test TC-086 tất định bắt lỗi này.

-- CreateIndex: index của khoá ngoại court_id (không có status)
CREATE INDEX `bookings_court_id_idx` ON `bookings`(`court_id`);

-- CreateIndex (TB-2): câu tìm trùng (đặt một lần, đặt chuỗi, lưới giờ) lọc status ngay trên index
CREATE INDEX `bookings_court_id_start_at_end_at_status_idx` ON `bookings`(`court_id`, `start_at`, `end_at`, `status`);

-- DropIndex: index cũ là tiền tố của index mới, không còn cần
DROP INDEX `bookings_court_id_start_at_end_at_idx` ON `bookings`;

-- CreateIndex (C-1): đếm chuỗi khách tạo trong 24 giờ (user_id = ? AND created_at > ?). Cột đầu
-- user_id nên MySQL dùng index này cho khoá ngoại recurring_bookings_user_id_fkey và tự bỏ index ngầm
-- cùng tên. created_at không bao giờ bị UPDATE nên không có vấn đề như trên.
CREATE INDEX `recurring_bookings_user_id_created_at_idx` ON `recurring_bookings`(`user_id`, `created_at`);
