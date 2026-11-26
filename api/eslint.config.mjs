import js from "@eslint/js";
import tseslint from "typescript-eslint";
import prettier from "eslint-config-prettier";
import globals from "globals";

export default tseslint.config(
  { ignores: ["dist/**", "node_modules/**", "prisma/migrations/**", "src/generated/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      globals: globals.node,
    },
    rules: {
      // Quy ước dự án: TypeScript strict, không dùng any
      "@typescript-eslint/no-explicit-any": "error",
      // Cho phép tham số bắt đầu bằng "_" khi không dùng (vd: errorHandler cần đủ 4 tham số)
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" },
      ],
      // Cho phép "declare global { namespace Express }" để mở rộng kiểu Request
      "@typescript-eslint/no-namespace": ["error", { allowDeclarations: true }],
      // Code chạy thật log bằng logger pino (src/lib/logger.ts), không dùng console (bước 14)
      "no-console": "error",
    },
  },
  // Script dòng lệnh (seed, xuất OpenAPI, mutation) in ra màn hình; test dùng console khi gỡ lỗi
  {
    files: ["prisma/seed.ts", "scripts/**/*.ts", "**/*.test.ts", "test/**/*.ts"],
    rules: { "no-console": "off" },
  },
  // env.ts chạy trước khi có logger (logger đọc LOG_LEVEL từ env): biến sai thì in lỗi rồi dừng
  {
    files: ["src/config/env.ts"],
    rules: { "no-console": ["error", { allow: ["error"] }] },
  },
  // Tắt các quy tắc trùng với Prettier (để Prettier lo định dạng)
  prettier,
);
