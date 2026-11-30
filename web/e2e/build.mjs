// Build api + web cho test E2E (npm run e2e:build). Chạy trước `playwright test` vì E2E chạy trên bản
// build thật (api: node dist/server.js, web: next start), không dùng `next dev`.
//
// Địa chỉ API được "ghi cứng" vào rewrites của web lúc build (next.config.ts), nên build web phải dùng
// đúng API_URL / SITE_URL của môi trường E2E (cổng khác dev: API 5100, web 3100, e2e/env.ts).
// Xoá các biến Sentry để build không tải source map lên Sentry dù máy dev có đặt chúng.
import { execSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const webDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const apiDir = path.resolve(webDir, "..", "api");

const E2E_API_URL = "http://localhost:5100";
const E2E_WEB_URL = "http://localhost:3100";

console.log("[e2e] Build api…");
execSync("npm run build", { cwd: apiDir, stdio: "inherit" });

console.log("[e2e] Build web…");
execSync("npm run build", {
  cwd: webDir,
  stdio: "inherit",
  env: {
    ...process.env,
    API_URL: E2E_API_URL,
    SITE_URL: E2E_WEB_URL,
    INTERNAL_API_KEY: "",
    NEXT_PUBLIC_SENTRY_DSN: "",
    SENTRY_AUTH_TOKEN: "",
    SENTRY_ORG: "",
    SENTRY_PROJECT: "",
  },
});
