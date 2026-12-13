-- CreateTable
-- id / public_id là base64url PHÂN BIỆT hoa thường: collation nhị phân (không đổi kiểu Prisma Char(22))
CREATE TABLE `sessions` (
    `id` CHAR(22) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    `public_id` CHAR(22) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    `user_id` INTEGER NOT NULL,
    `browser` VARCHAR(30) NULL,
    `os` VARCHAR(30) NULL,
    `ip_prefix` VARCHAR(45) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `last_seen_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `expires_at` DATETIME(3) NOT NULL,
    `revoked_at` DATETIME(3) NULL,
    `revoke_reason` ENUM('LOGOUT', 'USER_REVOKED', 'OTHERS_REVOKED', 'PASSWORD_CHANGED', 'ADMIN', 'LIMIT') NULL,

    UNIQUE INDEX `sessions_public_id_key`(`public_id`),
    INDEX `sessions_user_id_revoked_at_expires_at_idx`(`user_id`, `revoked_at`, `expires_at`),
    INDEX `sessions_expires_at_idx`(`expires_at`),
    INDEX `sessions_revoked_at_idx`(`revoked_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `sessions` ADD CONSTRAINT `sessions_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

