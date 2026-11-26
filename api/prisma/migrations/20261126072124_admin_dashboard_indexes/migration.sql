-- admin-dashboard (design mục 3, TL-3): 2 index cho "Mới đặt / Đã huỷ hôm nay". Cột đầu KHÔNG phải
-- khoá ngoại → giữ bất biến ADR-0012 / ADR-0009. Không thêm / sửa cột, không đổi index khác.
-- CreateIndex
CREATE INDEX `bookings_created_at_idx` ON `bookings`(`created_at`);

-- CreateIndex
CREATE INDEX `bookings_cancelled_at_idx` ON `bookings`(`cancelled_at`);
