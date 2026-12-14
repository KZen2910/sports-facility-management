import { defineConfig, devices } from "@playwright/test";
import {
  E2E_API_PORT,
  E2E_API_URL,
  E2E_WEB_PORT,
  E2E_WEB_URL,
  e2eDatabaseUrl,
  ensureSecrets,
} from "./e2e/env";

// Test E2E chạy trên bản BUILD thật (không dùng `next dev`): API `node dist/server.js`, web `next start`.
// Cả hai chạy NODE_ENV=production như khi deploy, nên cookie phiên có cờ Secure: Chromium vẫn nhận
// cookie Secure trên http://localhost (localhost được coi là bối cảnh an toàn), còn API production
// buộc secret ngẫu nhiên, TRUST_PROXY và INTERNAL_API_KEY → kiểm luôn cấu hình production.
// Điều kiện: đã `npm run e2e:build` (npm run e2e làm sẵn) và có E2E_DATABASE_URL (docs/testing.md).
const secrets = ensureSecrets();
const databaseUrl = e2eDatabaseUrl();

const apiEnv = {
  NODE_ENV: "production",
  PORT: String(E2E_API_PORT),
  DATABASE_URL: databaseUrl,
  JWT_SECRET: secrets.JWT_SECRET,
  CHECKIN_QR_SECRET: secrets.CHECKIN_QR_SECRET,
  PASSWORD_RESET_SECRET: secrets.PASSWORD_RESET_SECRET,
  INTERNAL_API_KEY: secrets.INTERNAL_API_KEY,
  ALLOWED_ORIGINS: E2E_WEB_URL,
  TRUST_PROXY: "0",
  LOG_LEVEL: "error",
  // Mọi test đi từ một IP nên vượt mức chung 300 / 15 phút. Nhân hạn mức luồng web thường (không đụng
  // limiter đăng nhập); API từ chối khởi động nếu database không phải *_e2e (docs/testing.md).
  E2E_RELAX_RATE_LIMIT: "1",
  // Trợ lý AI chạy bằng mô hình giả CỐ ĐỊNH (không gọi mạng, không cần ANTHROPIC_API_KEY); API chỉ chấp nhận
  // AI_FAKE_MODEL khi tên database kết thúc "_e2e" (ai-assistant TQ-7, e2e/ai-assistant.spec.ts)
  AI_ENABLED: "true",
  AI_FAKE_MODEL: "1",
  ANTHROPIC_API_KEY: "",
  // MCP server (mcp-server, bước 25): bật endpoint /api/mcp và API token cá nhân. Production bật MCP
  // bắt buộc WEB_URL là https (chỉ dùng dựng liên kết trong kết quả tool; không gọi tới địa chỉ này)
  MCP_ENABLED: "true",
  // Ghi rõ rỗng để dotenv (api/.env của máy dev) không bơm giá trị vào: không gửi email thật, không
  // báo Sentry, không chặn thao tác của tài khoản demo
  SMTP_HOST: "",
  SENTRY_DSN: "",
  DEMO_READONLY_EMAILS: "",
  WEB_URL: "https://e2e.example.test",
};

const webEnv = {
  NODE_ENV: "production",
  API_URL: E2E_API_URL,
  SITE_URL: E2E_WEB_URL,
  INTERNAL_API_KEY: secrets.INTERNAL_API_KEY,
  NEXT_PUBLIC_SENTRY_DSN: "",
};

export default defineConfig({
  testDir: "./e2e",
  // Một worker: mọi test dùng chung một database và vài tài khoản demo
  workers: 1,
  fullyParallel: false,
  forbidOnly: Boolean(process.env["CI"]),
  retries: process.env["CI"] ? 1 : 0,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: E2E_WEB_URL,
    locale: "vi-VN",
    timezoneId: "Asia/Ho_Chi_Minh",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    {
      name: "chromium",
      testIgnore: [/auth\.setup\.ts/, /mobile\.spec\.ts/],
      use: { ...devices["Desktop Chrome"] },
      dependencies: ["setup"],
    },
    {
      name: "mobile",
      // guided-tours.spec.ts và excel-import.spec.ts chạy ở cả 2 project (chromium = máy tính, mobile = 375px): mỗi bài 2 lần (BR-13)
      testMatch: /(mobile|guided-tours|excel-import)\.spec\.ts/,
      // Pixel 5 dùng Chromium; viewport thu về 375px (iPhone SE) theo quy tắc ưu tiên mobile của dự án
      use: { ...devices["Pixel 5"], viewport: { width: 375, height: 667 } },
      dependencies: ["setup"],
    },
  ],
  webServer: [
    {
      // e2e:serve = migrate deploy + seed + đơn check-in + node dist/server.js (api/package.json)
      command: "npm run e2e:serve",
      cwd: "../api",
      url: `${E2E_API_URL}/api/health`,
      env: apiEnv,
      timeout: 240_000,
      reuseExistingServer: false,
      // Trên CI giữ log của API (lỗi 500 hiện ở đây) để đọc khi test lỗi; máy dev ẩn cho gọn
      stdout: process.env["CI"] ? "pipe" : "ignore",
      stderr: "pipe",
    },
    {
      command: `npx next start -p ${E2E_WEB_PORT}`,
      url: E2E_WEB_URL,
      env: webEnv,
      timeout: 120_000,
      reuseExistingServer: false,
      stdout: "ignore",
      stderr: "pipe",
    },
  ],
});
