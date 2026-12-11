-- CreateTable
CREATE TABLE `seasonal_themes` (
    `theme_id` VARCHAR(32) NOT NULL,
    `mode` ENUM('AUTO', 'ON', 'OFF') NOT NULL DEFAULT 'AUTO',
    `scope` ENUM('TOGGLE', 'SITE', 'SITE_FX') NOT NULL DEFAULT 'TOGGLE',
    `start_month` TINYINT UNSIGNED NOT NULL,
    `start_day` TINYINT UNSIGNED NOT NULL,
    `end_month` TINYINT UNSIGNED NOT NULL,
    `end_day` TINYINT UNSIGNED NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `updated_by_id` INTEGER NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`theme_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `seasonal_themes` ADD CONSTRAINT `seasonal_themes_updated_by_id_fkey` FOREIGN KEY (`updated_by_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
