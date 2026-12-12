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
    // api/src/lib/venueImages.ts (media-upload) import `lib/prisma` để đọc ảnh tải lên; module đó tạo
    // client ngay khi nạp và đòi DATABASE_URL, nhưng chỉ kết nối khi có truy vấn đầu tiên. Test parity
    // không truy vấn DB: đặt địa chỉ giả (không đè biến đã có) để nạp được file.
    process.env["DATABASE_URL"] ??= "mysql://parity:parity@127.0.0.1:3306/parity";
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
