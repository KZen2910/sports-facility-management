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

// Duyệt lỗi, meta / driverAdapterError của Prisma và chuỗi `cause` (giới hạn độ sâu, chống vòng)
// để tìm mã lỗi MySQL gốc. Qua Prisma 7 + adapter MariaDB, lỗi MySQL đến dưới dạng P20xx với
// meta.driverAdapterError.cause.originalCode; driver thô có errno / code.
const MAX_CAUSE_DEPTH = 8;

const someInErrorChain = (
  err: unknown,
  match: (value: Record<string, unknown>) => boolean,
): boolean => {
  const seen = new Set<unknown>();
  let current: unknown = err;
  for (let depth = 0; current !== undefined && depth < MAX_CAUSE_DEPTH; depth++) {
    if (seen.has(current)) return false;
    seen.add(current);
    const rec = asRecord(current);
    if (!rec) return false;
    if (match(rec)) return true;
    const meta = asRecord(rec["meta"]);
    if (meta && match(meta)) return true;
    const adapterCause = asRecord(asRecord(meta?.["driverAdapterError"])?.["cause"]);
    if (adapterCause && match(adapterCause)) return true;
    current = rec["cause"];
  }
  return false;
};

const hasMysqlError =
  (errno: number, code: string) =>
  (v: Record<string, unknown>): boolean =>
    v["errno"] === errno ||
    v["code"] === code ||
    String(v["code"] ?? "") === String(errno) ||
    String(v["originalCode"] ?? "") === String(errno);

// MySQL báo deadlock: errno 1213 / ER_LOCK_DEADLOCK. Qua Prisma 7 lỗi đến dưới dạng P2034
// (TransactionWriteConflict) với originalCode = "1213"; câu $queryRaw có thể bọc thành P2010 kèm
// mã gốc. KHÔNG nhận 1205 (lock wait timeout): chờ khoá quá lâu không phải vòng chờ.
const isDeadlockCode = hasMysqlError(1213, "ER_LOCK_DEADLOCK");

export const isDeadlock = (err: unknown): boolean => {
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2034") return true;
  return someInErrorChain(
    err,
    (v) => v["kind"] === "TransactionWriteConflict" || isDeadlockCode(v),
  );
};

// MySQL hết thời gian chờ khoá dòng: errno 1205 / ER_LOCK_WAIT_TIMEOUT (vượt
// innodb_lock_wait_timeout, đặt cho mọi kết nối ở lib/prisma.ts).
export const isLockWaitTimeout = (err: unknown): boolean =>
  someInErrorChain(err, hasMysqlError(1205, "ER_LOCK_WAIT_TIMEOUT"));

// Prisma P2028: lỗi API transaction – quá `timeout` của transaction, hoặc không lấy được kết nối
// để mở transaction trong `maxWait`. Cả hai nghĩa là hệ thống đang bận.
export const isTransactionTimeout = (err: unknown): boolean =>
  err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2028";
