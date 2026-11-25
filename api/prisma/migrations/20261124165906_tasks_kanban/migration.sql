-- tasks (design mục 3.1, ADR-0013): bảng Kanban công việc.
-- - version: khoá lạc quan (409 TASK_CHANGED), chỉ tăng khi đổi trạng thái / người làm / nội dung /
--   gắn kèm / hạn; không tăng khi chỉ đổi thứ tự.
-- - completed_at: UTC, đặt khi vào Xong, xoá khi rời Xong (cột Xong sắp theo cột này – TL-1).
-- - task_boards: ĐÚNG MỘT dòng id = 1, khoá xếp hàng mọi lệnh ghi việc (câu đầu tiên của mọi
--   transaction ghi việc: SELECT id FROM task_boards WHERE id = 1 FOR UPDATE).
-- KHÔNG thêm index (assignee_id, status) (TL-4, bất biến (c) ADR-0013): index có cột đầu là khoá
-- ngoại sẽ được MySQL dùng cho khoá ngoại → đổi status phải kiểm khoá ngoại, xin khoá S dòng users.

-- AlterTable
ALTER TABLE `tasks` ADD COLUMN `completed_at` DATETIME(3) NULL,
    ADD COLUMN `version` INTEGER NOT NULL DEFAULT 0;

-- Dữ liệu cũ (seed trước bước 11): giữ bất biến status = DONE ⇔ completed_at IS NOT NULL và
-- status = NEW ⇔ assignee_id IS NULL
UPDATE `tasks` SET `completed_at` = `updated_at` WHERE `status` = 'DONE';
UPDATE `tasks` SET `status` = 'NEW', `completed_at` = NULL WHERE `assignee_id` IS NULL;
UPDATE `tasks` SET `status` = 'ASSIGNED' WHERE `assignee_id` IS NOT NULL AND `status` = 'NEW';

-- CreateTable
CREATE TABLE `task_boards` (
    `id` INTEGER NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Dòng khoá duy nhất (viết tay – Prisma không sinh dữ liệu)
INSERT INTO `task_boards` (`id`) VALUES (1);

-- CreateIndex
CREATE INDEX `tasks_status_completed_at_idx` ON `tasks`(`status`, `completed_at`);
