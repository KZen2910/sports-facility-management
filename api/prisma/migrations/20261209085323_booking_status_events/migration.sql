-- CreateTable
CREATE TABLE `booking_status_events` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `booking_id` INTEGER NOT NULL,
    `kind` ENUM('CANCEL', 'UNCANCEL', 'CHECK_IN', 'UNDO_CHECK_IN') NOT NULL,
    `actor_id` INTEGER NOT NULL,
    `actor_role` ENUM('CUSTOMER', 'STAFF', 'ADMIN') NOT NULL,
    `from_status` ENUM('PENDING', 'CONFIRMED', 'CHECKED_IN', 'CANCELLED') NOT NULL,
    `to_status` ENUM('PENDING', 'CONFIRMED', 'CHECKED_IN', 'CANCELLED') NOT NULL,
    `reason` VARCHAR(300) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `notified_at` DATETIME(3) NULL,

    INDEX `booking_status_events_booking_id_id_idx`(`booking_id`, `id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `booking_status_events` ADD CONSTRAINT `booking_status_events_booking_id_fkey` FOREIGN KEY (`booking_id`) REFERENCES `bookings`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
