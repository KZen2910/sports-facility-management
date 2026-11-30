// Chạy Storybook (npm run storybook / build-storybook) với biến môi trường tối thiểu.
// - vite-plugin-storybook-nextjs nạp next.config.ts; khi `storybook build` NODE_ENV=production và
//   next.config.ts bắt buộc SITE_URL (env-config.ts, bảo mật T-1). Storybook không gọi API / không
//   dựng URL trang nên giá trị chỉ để qua kiểm tra, không ảnh hưởng nội dung story.
// - Tắt telemetry của Storybook (không gửi dữ liệu ra ngoài).
// Dùng spawnSync với mảng tham số (không qua shell): `npm run storybook -- -p 7000` truyền được thêm cờ.
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const webDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const bin = path.join(webDir, "node_modules", "storybook", "dist", "bin", "dispatcher.js");

const result = spawnSync(process.execPath, [bin, ...process.argv.slice(2)], {
  stdio: "inherit",
  env: {
    ...process.env,
    SITE_URL: process.env.SITE_URL ?? "http://localhost:6006",
    STORYBOOK_DISABLE_TELEMETRY: "1",
  },
});
process.exit(result.status ?? 1);
