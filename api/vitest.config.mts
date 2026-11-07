import { defineConfig } from "vitest/config";

// Test chạy với NODE_ENV=test và database riêng (xem test/setup-env.ts, .env.test.example).
// File *.int.test.ts cần MySQL thật; các file *.test.ts khác không cần DB.
export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "prisma/**/*.test.ts"],
    setupFiles: ["./test/setup-env.ts"],
    // Các file test dùng chung một database: chạy tuần tự để không dẫm dữ liệu của nhau.
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 30_000,
  },
});
