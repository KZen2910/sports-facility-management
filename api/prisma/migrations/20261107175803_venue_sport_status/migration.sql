-- AlterTable
ALTER TABLE `sports` ADD COLUMN `is_active` BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE `venues` ADD COLUMN `is_active` BOOLEAN NOT NULL DEFAULT true,
    MODIFY `address` VARCHAR(255) NOT NULL;

-- CreateIndex
CREATE INDEX `venues_is_active_name_idx` ON `venues`(`is_active`, `name`);
