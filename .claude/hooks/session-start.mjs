// Hook SessionStart: đọc docs/features/*/progress.md và in ra các chức năng đang làm dở,
// để Claude nhắc chủ dự án làm tiếp. Không in gì nếu không có chức năng nào dở.
// Lỗi bất kỳ được bỏ qua để không chặn việc mở phiên.
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const DONE = ["đã duyệt", "đã xong", "xong", "bỏ qua", "đạt", "đã merge", "hoàn thành"];
// Ô còn chữ mẫu "Chưa làm / Đang làm / ..." (có dấu "/") coi như chưa bắt đầu.
const isPlaceholder = (s) => s.includes("/");
const isEmpty = (s) => s === "" || isPlaceholder(s) || s.toLowerCase().includes("chưa làm");
const isDone = (s) => !isPlaceholder(s) && DONE.some((d) => s.toLowerCase().includes(d));

try {
  const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
  const featuresDir = join(root, "docs", "features");
  if (!existsSync(featuresDir)) process.exit(0);

  const lines = [];
  for (const entry of readdirSync(featuresDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const file = join(featuresDir, entry.name, "progress.md");
    if (!existsSync(file)) continue;
    const text = readFileSync(file, "utf8");

    // Bảng "Các bước": | # | Bước | Trạng thái | Ghi chú |
    const steps = [];
    for (const row of text.split(/\r?\n/)) {
      const m = /^\|\s*(\d+)\s*\|\s*([^|]+?)\s*\|\s*([^|]*?)\s*\|/.exec(row);
      if (m) steps.push({ no: Number(m[1]), name: m[2], status: m[3] });
    }
    if (steps.length === 0) continue;

    const allDone = steps.every((s) => isDone(s.status));
    const started = steps.some((s) => !isEmpty(s.status));
    if (allDone || !started) continue;

    const current = steps.find((s) => !isDone(s.status));
    // Chỉ tính ô trạng thái đúng bằng "CHƯA ĐỒNG BỘ", không tính chữ mẫu có dấu "/".
    const unsynced = /\|\s*CHƯA ĐỒNG BỘ\s*\|/.test(text);
    lines.push(
      `- ${entry.name}: đang ở bước ${current.no} (${current.name})` +
        (current.status && !isEmpty(current.status) ? ` – ${current.status}` : "") +
        (unsynced ? "; có tài liệu CHƯA ĐỒNG BỘ Google Docs" : ""),
    );
  }

  if (lines.length > 0) {
    console.log(
      [
        "Chức năng đang làm dở (theo docs/features/*/progress.md):",
        ...lines,
        "Nhắc chủ dự án một câu và hỏi có muốn làm tiếp không (skill feature; nếu có tài liệu chưa đồng bộ thì gợi ý skill sync-docs).",
      ].join("\n"),
    );
  }
} catch {
  // Không chặn phiên làm việc nếu đọc file lỗi.
}
process.exit(0);
