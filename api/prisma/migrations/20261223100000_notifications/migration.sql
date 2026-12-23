-- CreateTable
CREATE TABLE `notifications` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `user_id` INTEGER NOT NULL,
    `type` ENUM('BOOKING_CREATED', 'SERIES_CREATED', 'BOOKING_CANCELLED', 'SERIES_CANCELLED', 'BOOKING_CANCELLED_BY_ADMIN', 'SERIES_CANCELLED_BY_ADMIN', 'CUSTOMER_BOOKINGS_CANCELLED', 'BOOKING_RESCHEDULED', 'TASK_ASSIGNED', 'TASK_UPDATED') NOT NULL,
    `title` VARCHAR(120) NOT NULL,
    `body` VARCHAR(300) NOT NULL,
    `href` VARCHAR(191) NOT NULL,
    `ref` VARCHAR(40) NOT NULL,
    `venue_id` INTEGER NULL,
    `task_id` INTEGER NULL,
    `read_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `notifications_user_id_id_idx`(`user_id`, `id`),
    INDEX `notifications_user_id_read_at_created_at_idx`(`user_id`, `read_at`, `created_at`),
    INDEX `notifications_created_at_idx`(`created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `notifications` ADD CONSTRAINT `notifications_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
