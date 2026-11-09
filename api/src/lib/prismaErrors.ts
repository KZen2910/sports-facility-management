import { Prisma } from "../generated/prisma/client";

// Đọc tên unique index bị trùng từ lỗi P2002.
// Prisma 7 chạy qua driver adapter (MariaDB) đặt tên index ở
// meta.driverAdapterError.cause.constraint.index (ví dụ "venues_slug_key");
// engine cũ đặt ở meta.target (chuỗi hoặc mảng tên cột / index). Đọc cả hai.
const asRecord = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === "object" && value !== null ? (value as Record<string, unknown>) : undefined;

const uniqueTargets = (meta: unknown): string[] => {
  const targets: string[] = [];
  const m = asRecord(meta);
  if (!m) return targets;

  const target = m["target"];
  if (typeof target === "string") targets.push(target);
  else if (Array.isArray(target)) targets.push(...target.filter((t) => typeof t === "string"));

  const constraint = asRecord(
    asRecord(asRecord(m["driverAdapterError"])?.["cause"])?.["constraint"],
  );
  const index = constraint?.["index"];
  if (typeof index === "string") targets.push(index);
  const fields = constraint?.["fields"];
  if (Array.isArray(fields)) targets.push(...fields.filter((f) => typeof f === "string"));

  return targets;
};

// true khi err là lỗi trùng unique index (P2002). Truyền `target` (tên index, ví dụ
// "venues_slug_key") để chỉ nhận đúng index đó: tránh đổi nhầm lỗi trùng ở index khác
// thành mã lỗi nghiệp vụ không liên quan.
export const isUniqueViolation = (err: unknown, target?: string): boolean => {
  if (!(err instanceof Prisma.PrismaClientKnownRequestError) || err.code !== "P2002") return false;
  if (target === undefined) return true;
  return uniqueTargets(err.meta).includes(target);
};

// true khi update / delete không tìm thấy dòng (P2025).
export const isRecordNotFound = (err: unknown): boolean =>
  err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2025";
