// Đọc giá trị từ câu SQL thô ($queryRaw) – driver MariaDB không ép kiểu theo schema Prisma như các
// hàm findMany / findUnique. Dùng chung cho mọi service có câu raw (review code people 2026-11-24).

// BOOLEAN của MySQL là TINYINT(1); SUM / biểu thức so sánh trả số (BIGINT / DECIMAL). Driver có thể
// trả 1 / 0, 1n / 0n, "1" / "0" hoặc true / false → true chỉ khi bằng đúng 1.
export const isTrue = (value: unknown): boolean => Number(value) === 1;

// Cột DATETIME qua hàm tổng hợp (MAX, MIN, CASE …) có thể về dạng chuỗi "YYYY-MM-DD HH:MM:SS[.fff]"
// thay vì Date. DB lưu UTC (CLAUDE.md) nên đọc chuỗi đó là giờ UTC: thêm "T" và "Z" rồi new Date.
// null giữ null; Date giữ nguyên.
export const rawUtcDate = (value: Date | string | null): Date | null => {
  if (value === null) return null;
  if (value instanceof Date) return value;
  return new Date(`${value.replace(" ", "T")}Z`);
};
