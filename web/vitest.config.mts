import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Test cho hàm thuần (src/lib...). Khi cần test component thì thêm môi trường jsdom
// và @testing-library/react ở bước có giao diện.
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
  },
});
