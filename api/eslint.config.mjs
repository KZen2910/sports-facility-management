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
      "no-console": ["warn", { allow: ["error", "warn"] }],
    },
  },
  {
    files: ["src/server.ts", "prisma/seed.ts", "scripts/**/*.ts"],
    rules: { "no-console": "off" },
  },
  // Log email (design email 3.4): sent / skipped là thông tin bình thường → console.info, có chủ đích
  {
    files: ["src/modules/notifications/log.ts"],
    rules: { "no-console": ["warn", { allow: ["error", "warn", "info"] }] },
  },
  // Tắt các quy tắc trùng với Prettier (để Prettier lo định dạng)
  prettier,
);
