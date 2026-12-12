-- CreateTable
CREATE TABLE `media_assets` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `purpose` ENUM('VENUE_PHOTO', 'USER_AVATAR', 'PROFILE_COVER') NOT NULL,
    `status` ENUM('UPLOADING', 'PENDING', 'ATTACHED', 'DETACHED', 'DELETING') NOT NULL DEFAULT 'UPLOADING',
    `provider` VARCHAR(20) NOT NULL,
    `storage_key` VARCHAR(191) NOT NULL,
    `url` VARCHAR(500) NOT NULL,
    `width` INTEGER NOT NULL,
    `height` INTEGER NOT NULL,
    `bytes` INTEGER NOT NULL,
    `format` VARCHAR(10) NOT NULL,
    `alt` VARCHAR(150) NULL,
    `owner_id` INTEGER NULL,
    `uploaded_by_id` INTEGER NOT NULL,
    `attached_at` DATETIME(3) NULL,
    `detached_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `media_assets_storage_key_key`(`storage_key`),
    INDEX `media_assets_purpose_owner_id_status_idx`(`purpose`, `owner_id`, `status`),
    INDEX `media_assets_status_created_at_idx`(`status`, `created_at`),
    INDEX `media_assets_uploaded_by_id_created_at_idx`(`uploaded_by_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `media_assets` ADD CONSTRAINT `media_assets_uploaded_by_id_fkey` FOREIGN KEY (`uploaded_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
