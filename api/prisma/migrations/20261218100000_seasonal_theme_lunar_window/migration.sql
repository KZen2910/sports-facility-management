-- AlterTable: chủ đề âm lịch (tet) không lưu ngày, 4 cột ngày cho phép NULL
ALTER TABLE `seasonal_themes`
    MODIFY `start_month` TINYINT UNSIGNED NULL,
    MODIFY `start_day` TINYINT UNSIGNED NULL,
    MODIFY `end_month` TINYINT UNSIGNED NULL,
    MODIFY `end_day` TINYINT UNSIGNED NULL;
