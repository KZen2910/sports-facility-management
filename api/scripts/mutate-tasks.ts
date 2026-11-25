// Mutation test của tasks (test-cases TC-133): áp lần lượt từng đột biến trong
// scripts/mutations-tasks.ts (trong bộ nhớ, qua vitest.mutate.config.mts), chạy các file test liên
// quan, ghi đột biến nào bị bắt. Cần MySQL test như test tích hợp. Chạy:
//   cd api && npx tsx scripts/mutate-tasks.ts [số đột biến ...]
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { MUTATIONS } from "./mutations-tasks";

const root = path.resolve(__dirname, "..");
const only = process.argv.slice(2).map(Number);
const rows: string[] = [];
let survived = 0;

MUTATIONS.forEach((m, i) => {
  const n = i + 1;
  if (only.length > 0 && !only.includes(n)) return;
  // Đột biến không áp được (mã nguồn đã đổi) thì báo lỗi, không tính là "bị bắt"
  for (const r of m.replace) {
    const src = readFileSync(path.join(root, r.file), "utf8");
    if (!src.includes(r.from))
      throw new Error(`${m.name}: không tìm thấy đoạn cần thay trong ${r.file}`);
  }
  const started = Date.now();
  const res = spawnSync(
    "npx",
    ["vitest", "run", "--config", "vitest.mutate.config.mts", ...m.tests],
    {
      cwd: root,
      env: { ...process.env, MUTATION: String(n) },
      encoding: "utf8",
      shell: true,
    },
  );
  const out = `${res.stdout}${res.stderr}`;
  const failed = /Tests\s+(\d+) failed/.exec(out)?.[1] ?? "0";
  const killed = res.status !== 0;
  if (!killed) survived++;
  const secs = Math.round((Date.now() - started) / 1000);
  const line = `| ${m.name} | ${killed ? "Bị bắt" : "SỐNG SÓT"} | ${failed} test đỏ | ${m.tests.map((f) => path.basename(f)).join(", ")} | ${secs}s |`;
  rows.push(line);
  console.log(line);
});

console.log(
  "\n| Đột biến | Kết quả | Số test đỏ | File test | Thời gian |\n| --- | --- | --- | --- | --- |",
);
console.log(rows.join("\n"));
if (survived > 0) {
  console.error(`\n${survived} đột biến sống sót`);
  process.exitCode = 1;
}
