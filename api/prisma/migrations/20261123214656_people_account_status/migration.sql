-- people (design mục 3.1, ADR-0012): trạng thái tài khoản (ngừng hoạt động thay vì xoá, ADR-0003) và
-- 2 index cho danh sách nhân viên / khách. Tài khoản có sẵn mặc định đang hoạt động.
-- KHÔNG đổi index của bookings (bất biến ADR-0012: không thêm status vào index khoá ngoại).

-- AlterTable
ALTER TABLE `users` ADD COLUMN `is_active` BOOLEAN NOT NULL DEFAULT true;

-- CreateIndex
CREATE INDEX `users_role_created_at_idx` ON `users`(`role`, `created_at`);

-- CreateIndex
CREATE INDEX `users_role_name_idx` ON `users`(`role`, `name`);
