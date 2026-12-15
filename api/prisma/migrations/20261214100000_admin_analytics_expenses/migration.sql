-- CreateTable
CREATE TABLE `venue_expenses` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `venue_id` INTEGER NOT NULL,
    `month` DATE NOT NULL,
    `category` ENUM('ELECTRICITY', 'WATER', 'LABOR', 'RENT', 'MAINTENANCE', 'SUPPLIES', 'MARKETING', 'OTHER') NOT NULL,
    `amount` DECIMAL(12, 0) NOT NULL,
    `note` VARCHAR(200) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_by_id` INTEGER NOT NULL,
    `updated_by_id` INTEGER NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `venue_expenses_venue_id_month_idx`(`venue_id`, `month`),
    INDEX `venue_expenses_month_idx`(`month`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `venue_expense_free_months` (
    `venue_id` INTEGER NOT NULL,
    `month` DATE NOT NULL,
    `marked_by_id` INTEGER NOT NULL,
    `marked_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`venue_id`, `month`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `venue_expenses` ADD CONSTRAINT `venue_expenses_venue_id_fkey` FOREIGN KEY (`venue_id`) REFERENCES `venues`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `venue_expenses` ADD CONSTRAINT `venue_expenses_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `venue_expenses` ADD CONSTRAINT `venue_expenses_updated_by_id_fkey` FOREIGN KEY (`updated_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `venue_expense_free_months` ADD CONSTRAINT `venue_expense_free_months_venue_id_fkey` FOREIGN KEY (`venue_id`) REFERENCES `venues`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `venue_expense_free_months` ADD CONSTRAINT `venue_expense_free_months_marked_by_id_fkey` FOREIGN KEY (`marked_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;


-- CHECK viết tay (Prisma không quản lý CHECK; ADR-0032): tháng luôn là ngày 1, tiền > 0.
-- Cột `month` không nằm trong khoá ngoại nào nên MySQL cho phép CHECK.
ALTER TABLE `venue_expenses` ADD CONSTRAINT `venue_expenses_month_first_day_chk` CHECK (DAY(`month`) = 1);
ALTER TABLE `venue_expenses` ADD CONSTRAINT `venue_expenses_amount_positive_chk` CHECK (`amount` > 0);
ALTER TABLE `venue_expense_free_months` ADD CONSTRAINT `venue_expense_free_months_month_first_day_chk` CHECK (DAY(`month`) = 1);
