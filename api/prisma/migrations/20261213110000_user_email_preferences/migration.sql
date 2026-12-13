-- AlterTable
ALTER TABLE `users` ADD COLUMN `notify_booking_confirmed` BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN `notify_self_cancelled` BOOLEAN NOT NULL DEFAULT true;

