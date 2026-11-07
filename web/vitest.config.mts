import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Test cho hàm thuần (src/lib...). Khi cần test component thì thêm môi trường jsdom
// và @testing-library/react ở bước có giao diện.
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.{ts,tsx}"],
  },
});
