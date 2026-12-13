-- AlterTable
ALTER TABLE `users` ADD COLUMN `avatar_media_id` INTEGER NULL,
    ADD COLUMN `birth_date` DATE NULL,
    ADD COLUMN `cover_media_id` INTEGER NULL,
    ADD COLUMN `gender` ENUM('MALE', 'FEMALE', 'OTHER', 'UNDISCLOSED') NULL;

-- CreateIndex
CREATE UNIQUE INDEX `users_avatar_media_id_key` ON `users`(`avatar_media_id`);

-- CreateIndex
CREATE UNIQUE INDEX `users_cover_media_id_key` ON `users`(`cover_media_id`);

-- AddForeignKey
ALTER TABLE `users` ADD CONSTRAINT `users_avatar_media_id_fkey` FOREIGN KEY (`avatar_media_id`) REFERENCES `media_assets`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `users` ADD CONSTRAINT `users_cover_media_id_fkey` FOREIGN KEY (`cover_media_id`) REFERENCES `media_assets`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

