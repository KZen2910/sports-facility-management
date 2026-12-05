// Đo đủ xuất Excel theo AC-05.3 (excel-export): dựng 10.000 và 50.000 đơn, đo thời gian / bộ nhớ.
// Chạy: npm run test:export-load   (cần MySQL test, xem api/.env.test.example)
// Đặt RUN_EXPORT_LOAD=1 (mở nhóm test 50.000 đơn), DEBUG_PERF=1 (in số đo) và --expose-gc (đo bộ nhớ
// sau gc) rồi chạy riêng file hiệu năng; viết bằng Node để chạy được cả Windows lẫn Linux.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const perfOut = path.join(tmpdir(), `export-perf-${process.pid}.log`);

const env = {
  ...process.env,
  RUN_EXPORT_LOAD: "1",
  DEBUG_PERF: "1",
  EXPORT_PERF_OUT: perfOut,
  NODE_OPTIONS: [process.env.NODE_OPTIONS, "--expose-gc"].filter(Boolean).join(" "),
};
const result = spawnSync("npx", ["vitest", "run", "exports.perf"], {
  stdio: "inherit",
  env,
  shell: true,
});
if (existsSync(perfOut)) {
  process.stdout.write(readFileSync(perfOut, "utf8"));
  rmSync(perfOut);
}
process.exit(result.status ?? 1);
