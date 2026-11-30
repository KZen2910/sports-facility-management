import { fileURLToPath } from "node:url";
import { configDefaults, defineConfig } from "vitest/config";

// Test hàm thuần chạy môi trường node. Test component cần DOM đặt "// @vitest-environment jsdom"
// ở đầu file và dùng @testing-library/react (ví dụ features/booking/components/confirm-bar.test.tsx).
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      // Gói server-only ném lỗi ngoài điều kiện "react-server" (Vitest không bật): thay bằng file rỗng.
      "server-only": fileURLToPath(new URL("./src/test/server-only-stub.ts", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.{ts,tsx}"],
    // e2e/ là test Playwright (chạy bằng "npm run e2e"), không phải test Vitest
    exclude: [...configDefaults.exclude, "e2e/**"],
  },
});
