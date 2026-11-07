// Hook SessionStart: báo cho Claude biết dự án đang ở đâu khi mở phiên.
// 1. Chức năng đang làm dở (docs/features/*/progress.md)
// 2. Nếu không có gì dở: bước tiếp theo trong lộ trình (docs/roadmap.md)
// Không in gì nếu không có thông tin. Lỗi bất kỳ được bỏ qua để không chặn việc mở phiên.
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const DONE = ["đã duyệt", "đã xong", "xong", "bỏ qua", "đạt", "đã merge", "hoàn thành"];
// Ô còn chữ mẫu "Chưa làm / Đang làm / ..." (có dấu "/") coi như chưa bắt đầu.
const isPlaceholder = (s) => s.includes("/");
const isEmpty = (s) => s === "" || isPlaceholder(s) || s.toLowerCase().includes("chưa làm");
const isDone = (s) => !isPlaceholder(s) && DONE.some((d) => s.toLowerCase().includes(d));

const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();

// --- 1. Chức năng đang làm dở ---
const inProgressLines = () => {
  const featuresDir = join(root, "docs", "features");
  if (!existsSync(featuresDir)) return [];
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
  return lines;
};

// --- 2. Bước tiếp theo trong lộ trình ---
// Bảng: | # | Bước | Loại | Slug | Cần xong trước | Figma | Trạng thái |
const parseDeps = (s) => {
  const range = /^(\d+)\s*[–-]\s*(\d+)$/.exec(s.trim());
  if (range) {
    const out = [];
    for (let i = Number(range[1]); i <= Number(range[2]); i++) out.push(i);
    return out;
  }
  return (s.match(/\d+/g) || []).map(Number);
};

const roadmapHint = () => {
  const file = join(root, "docs", "roadmap.md");
  if (!existsSync(file)) return null;
  const steps = [];
  for (const row of readFileSync(file, "utf8").split(/\r?\n/)) {
    const c = row.split("|").map((x) => x.trim());
    // c[0] rỗng (trước dấu | đầu), c[1] = #, ..., c[7] = trạng thái
    if (c.length < 9 || !/^\d+$/.test(c[1])) continue;
    steps.push({ no: Number(c[1]), name: c[2], deps: parseDeps(c[5]), status: c[7] });
  }
  if (steps.length === 0) return null;

  const status = (no) => (steps.find((s) => s.no === no) || {}).status || "";
  const ok = (no) => /^xong/i.test(status(no)) || /chờ giao diện/i.test(status(no));
  const done = steps.filter((s) => /^xong/i.test(s.status)).length;

  const active = steps.filter((s) => /đang làm|chờ giao diện/i.test(s.status));
  const next = steps.find((s) => /chưa làm/i.test(s.status) && s.deps.every(ok));
  const parts = [`Lộ trình (docs/roadmap.md): ${done}/${steps.length} bước xong.`];
  if (active.length)
    parts.push(
      `Đang dở: ${active.map((s) => `bước ${s.no} – ${s.name} (${s.status})`).join("; ")}.`,
    );
  if (next) parts.push(`Bước mới có thể làm tiếp: bước ${next.no} – ${next.name}.`);
  parts.push("Nhắc chủ dự án một câu, gợi ý gõ /buoc tiep (skill buoc).");
  return parts.join(" ");
};

try {
  const lines = inProgressLines();
  if (lines.length > 0) {
    console.log(
      [
        "Chức năng đang làm dở (theo docs/features/*/progress.md):",
        ...lines,
        "Nhắc chủ dự án một câu và hỏi có muốn làm tiếp không (skill feature; nếu có tài liệu chưa đồng bộ thì gợi ý skill sync-docs).",
      ].join("\n"),
    );
  }
  const hint = roadmapHint();
  if (hint) console.log(hint);
} catch {
  // Không chặn phiên làm việc nếu đọc file lỗi.
}
process.exit(0);
