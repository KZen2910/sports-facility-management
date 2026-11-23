-- staff-schedule (design mục 3, ADR-0009, ADR-0011): lúc check-in (UTC) và id người check-in.
-- checked_in_by_id KHÔNG có khoá ngoại / index tới users (như cancelled_by): ghi cột khoá ngoại làm
-- InnoDB xin khoá S dòng users trong lúc giữ khoá X dòng bookings (đảo thứ tự courts → users → bookings).

-- AlterTable
ALTER TABLE `bookings` ADD COLUMN `checked_in_at` DATETIME(3) NULL,
    ADD COLUMN `checked_in_by_id` INTEGER NULL;
