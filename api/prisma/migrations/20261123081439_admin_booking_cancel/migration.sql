-- admin-bookings (design mục 3, ADR-0009 bổ sung 2026-11-23): lý do Quản lý huỷ hộ và id Quản lý huỷ.
-- cancelled_by_id KHÔNG có khoá ngoại / index tới users (như checked_in_by_id): ghi cột khoá ngoại làm
-- InnoDB xin khoá S dòng users trong lúc giữ khoá X dòng bookings (đảo thứ tự courts → users → bookings).
-- Index start_at: danh sách đơn của Quản lý lọc ngày mọi cụm + ORDER BY start_at (TL-5); huỷ / check-in
-- không đổi start_at nên không chạm index này.

-- AlterTable
ALTER TABLE `bookings` ADD COLUMN `cancel_reason` VARCHAR(300) NULL,
    ADD COLUMN `cancelled_by_id` INTEGER NULL;

-- CreateIndex
CREATE INDEX `bookings_start_at_idx` ON `bookings`(`start_at`);
