// Bộ chạy mutation test dùng chung (tasks TC-133, email TC-110): áp lần lượt từng đột biến (trong bộ
// nhớ, qua vitest.mutate.config.mts – KHÔNG sửa file trên đĩa), chạy các file test liên quan, ghi đột
// biến nào bị bắt. Cần MySQL test như test tích hợp.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { type Mutation, toLf } from "./mutations-tasks";

export const runMutations = (mutations: Mutation[], set: string, only: number[]): void => {
  const root = path.resolve(__dirname, "..");
  const rows: string[] = [];
  let survived = 0;
  let envErrors = 0;

  mutations.forEach((m, i) => {
    const n = i + 1;
    if (only.length > 0 && !only.includes(n)) return;
    // Đột biến không áp được (mã nguồn đã đổi) thì báo lỗi, không tính là "bị bắt". So sau khi chuẩn
    // hoá xuống dòng: file trên đĩa có thể là CRLF (Windows) còn đột biến viết bằng LF –
    // vitest.mutate.config.mts chuẩn hoá giống hệt khi transform.
    for (const r of m.replace) {
      const src = toLf(readFileSync(path.join(root, r.file), "utf8"));
      if (!src.includes(toLf(r.from)))
        throw new Error(`${m.name}: không tìm thấy đoạn cần thay trong ${r.file}`);
    }
    const started = Date.now();
    const res = spawnSync(
      "npx",
      ["vitest", "run", "--config", "vitest.mutate.config.mts", ...m.tests],
      {
        cwd: root,
        env: { ...process.env, MUTATION: String(n), MUTATION_SET: set },
        encoding: "utf8",
        shell: true,
      },
    );
    const out = `${res.stdout}${res.stderr}`;
    const failed = Number(/Tests\s+(\d+) failed/.exec(out)?.[1] ?? "0");
    // "Bị bắt" CHỈ khi có test đỏ. Thoát khác 0 mà không test nào đỏ (DB không chạy, lỗi import, lỗi
    // cú pháp do đột biến…) là LỖI MÔI TRƯỜNG – báo riêng, không tính là bị bắt.
    const killed = failed > 0;
    const envError = !killed && res.status !== 0;
    if (envError) envErrors++;
    else if (!killed) survived++;
    const result = killed
      ? "Bị bắt"
      : envError
        ? `LỖI MÔI TRƯỜNG (thoát ${res.status})`
        : "SỐNG SÓT";
    const secs = Math.round((Date.now() - started) / 1000);
    const files = m.tests.map((f) => path.basename(f)).join(", ");
    const line = `| ${m.name} | ${result} | ${failed} test đỏ | ${files} | ${secs}s |`;
    rows.push(line);
    console.log(line);
    if (envError) console.error(out.split("\n").slice(-30).join("\n"));
  });

  console.log(
    "\n| Đột biến | Kết quả | Số test đỏ | File test | Thời gian |\n| --- | --- | --- | --- | --- |",
  );
  console.log(rows.join("\n"));
  if (survived > 0) console.error(`\n${survived} đột biến sống sót`);
  if (envErrors > 0) console.error(`\n${envErrors} đột biến lỗi môi trường (không chạy được test)`);
  if (survived > 0 || envErrors > 0) process.exitCode = 1;
};
