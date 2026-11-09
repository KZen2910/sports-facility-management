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

// MySQL báo deadlock: errno 1213 / ER_LOCK_DEADLOCK. Qua Prisma 7 + adapter MariaDB lỗi đến dưới
// dạng P2034 (TransactionWriteConflict) với meta.driverAdapterError.cause.originalCode = "1213";
// câu $queryRaw có thể bọc thành P2010 kèm mã gốc; driver thô có errno / code. Đọc mọi dạng, đi theo
// chuỗi `cause`. KHÔNG nhận 1205 (lock wait timeout): chờ khoá quá lâu không phải vòng chờ.
const DEADLOCK_ERRNO = 1213;
const DEADLOCK_CODE = "ER_LOCK_DEADLOCK";

const looksLikeDeadlock = (value: unknown): boolean => {
  const v = asRecord(value);
  if (!v) return false;
  if (v["kind"] === "TransactionWriteConflict") return true;
  if (v["errno"] === DEADLOCK_ERRNO || v["code"] === DEADLOCK_CODE) return true;
  const errno = String(DEADLOCK_ERRNO);
  return String(v["code"] ?? "") === errno || String(v["originalCode"] ?? "") === errno;
};

export const isDeadlock = (err: unknown): boolean => {
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2034") return true;
  const seen = new Set<unknown>();
  let current: unknown = err;
  // Duyệt lỗi, meta / driverAdapterError của Prisma và chuỗi cause (giới hạn độ sâu)
  for (let depth = 0; current !== undefined && depth < 8 && !seen.has(current); depth++) {
    seen.add(current);
    if (looksLikeDeadlock(current)) return true;
    const rec = asRecord(current);
    if (!rec) return false;
    const adapterError = asRecord(asRecord(rec["meta"])?.["driverAdapterError"]);
    if (adapterError && looksLikeDeadlock(adapterError["cause"])) return true;
    if (looksLikeDeadlock(asRecord(rec["meta"]))) return true;
    current = rec["cause"];
  }
  return false;
};
