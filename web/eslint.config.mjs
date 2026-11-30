import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // Giống api/: biến bắt đầu bằng "_" là cố ý bỏ (ví dụ tách trường khỏi object trong test).
      "@typescript-eslint/no-unused-vars": [
        "warn",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" },
      ],
    },
  },
  // Three.js / React Three Fiber chỉ được import trong thư mục three/ của linh vật (ADR-0016): nếu lọt
  // sang nơi khác, nó vào JS ban đầu của mọi trang và làm tụt điểm Lighthouse.
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/features/chat-widget/mascot/otter/three/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["three", "three/*", "@react-three/*"],
              message:
                "Chỉ import three / @react-three/* trong features/chat-widget/mascot/otter/three/ (ADR-0016).",
            },
          ],
        },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Sinh ra khi chạy Storybook / Playwright (không phải mã nguồn)
    "storybook-static/**",
    "playwright-report/**",
    "test-results/**",
  ]),
]);

export default eslintConfig;
