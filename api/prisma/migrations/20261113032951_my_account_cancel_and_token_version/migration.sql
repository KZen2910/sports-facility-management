-- AlterTable
ALTER TABLE `bookings` ADD COLUMN `cancelled_at` DATETIME(3) NULL,
    ADD COLUMN `cancelled_by` ENUM('CUSTOMER', 'ADMIN') NULL;

-- AlterTable
ALTER TABLE `users` ADD COLUMN `token_version` INTEGER NOT NULL DEFAULT 0;
