-- CreateTable
CREATE TABLE `ai_usage_days` (
    `day` DATE NOT NULL,
    `turns` INTEGER NOT NULL DEFAULT 0,
    `input_tokens` INTEGER NOT NULL DEFAULT 0,
    `output_tokens` INTEGER NOT NULL DEFAULT 0,
    `cache_read_tokens` INTEGER NOT NULL DEFAULT 0,
    `cache_write_tokens` INTEGER NOT NULL DEFAULT 0,
    `cost_micro_usd` INTEGER NOT NULL DEFAULT 0,
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`day`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
