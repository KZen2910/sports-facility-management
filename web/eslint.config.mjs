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
    ignores: [
      "src/features/chat-widget/mascot/otter/three/**",
      "src/features/guided-tours/components/tour-*.{ts,tsx}",
      "src/features/guided-tours/layout/**",
      "src/features/guided-tours/dom/**",
    ],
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
            {
              group: ["@floating-ui/dom"],
              message:
                "Chỉ import @floating-ui/dom trong components/tour-*, layout/ và dom/ của features/guided-tours (ADR-0018).",
            },
            {
              group: ["gsap", "gsap/*"],
              message:
                "Chỉ import gsap trong components/theme/tet/ (chunk lười của chủ đề Tết, ADR-0037): lọt sang nơi khác thì vào JS ban đầu.",
            },
          ],
        },
      ],
    },
  },
  // @floating-ui/dom chỉ trong chunk bộ chạy của bài hướng dẫn (ADR-0018): lọt sang nơi khác thì vào JS
  // ban đầu. Khối này chỉ nhắc lại quy tắc của three cho các file được phép dùng floating-ui (ghi đè khối trên).
  {
    files: [
      "src/features/guided-tours/components/tour-*.{ts,tsx}",
      "src/features/guided-tours/layout/**/*.{ts,tsx}",
      "src/features/guided-tours/dom/**/*.{ts,tsx}",
    ],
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
            {
              group: ["gsap", "gsap/*"],
              message:
                "Chỉ import gsap trong components/theme/tet/ (chunk lười của chủ đề Tết, ADR-0037): lọt sang nơi khác thì vào JS ban đầu.",
            },
          ],
        },
      ],
    },
  },
  // Riêng components/theme/tet/fx.ts (chunk lười, ADR-0037) được import gsap; vẫn cấm three và floating-ui như khối đầu.
  {
    files: ["src/components/theme/tet/fx.ts"],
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
            {
              group: ["@floating-ui/dom"],
              message: "Chỉ import @floating-ui/dom trong features/guided-tours (ADR-0018).",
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
