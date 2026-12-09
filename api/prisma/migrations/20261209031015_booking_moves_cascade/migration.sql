-- DropForeignKey
ALTER TABLE `booking_moves` DROP FOREIGN KEY `booking_moves_booking_id_fkey`;

-- AddForeignKey
ALTER TABLE `booking_moves` ADD CONSTRAINT `booking_moves_booking_id_fkey` FOREIGN KEY (`booking_id`) REFERENCES `bookings`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
