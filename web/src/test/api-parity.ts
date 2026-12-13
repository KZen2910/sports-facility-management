import { existsSync } from "node:fs";

// Test parity (*.parity.test.ts, coverage.test.ts) nạp code thật của api/src để so với web. Trên máy
// dev thiếu api/ đã cài thì bỏ qua cho nhanh; trên CI (biến CI do GitHub Actions đặt) thì BÁO LỖI,
// để test không lặng lẽ bị bỏ qua (job "web" cài api: npm ci + prisma generate trước khi test).

/**
 * `true` khi mọi file cần cho test parity đều có. Thiếu file: máy dev → `false` (describe.skipIf);
 * CI → ném lỗi kèm danh sách file thiếu.
 */
export function apiParityReady(
  paths: readonly string[],
  env: Record<string, string | undefined> = process.env,
): boolean {
  const missing = paths.filter((p) => !existsSync(p));
  if (missing.length === 0) {
    return true;
  }
  if (env.CI) {
    throw new Error(
      "Test parity cần thư mục api/ đã cài (cd api && npm ci && npx prisma generate). Thiếu: " +
        missing.join(", "),
    );
  }
  return false;
}
