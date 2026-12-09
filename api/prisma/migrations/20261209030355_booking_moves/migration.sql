-- CreateTable
CREATE TABLE `booking_moves` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `booking_id` INTEGER NOT NULL,
    `kind` ENUM('MOVE', 'UNDO') NOT NULL,
    `actor_id` INTEGER NOT NULL,
    `from_court_id` INTEGER NOT NULL,
    `from_start_at` DATETIME(3) NOT NULL,
    `from_end_at` DATETIME(3) NOT NULL,
    `from_price` DECIMAL(12, 0) NOT NULL,
    `to_court_id` INTEGER NOT NULL,
    `to_start_at` DATETIME(3) NOT NULL,
    `to_end_at` DATETIME(3) NOT NULL,
    `to_price` DECIMAL(12, 0) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `notified_at` DATETIME(3) NULL,

    INDEX `booking_moves_booking_id_id_idx`(`booking_id`, `id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `booking_moves` ADD CONSTRAINT `booking_moves_booking_id_fkey` FOREIGN KEY (`booking_id`) REFERENCES `bookings`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
