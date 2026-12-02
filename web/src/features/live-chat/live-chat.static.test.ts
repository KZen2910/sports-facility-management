// @vitest-environment node
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

// live-chat TC-207 (AC-03.6, BR-10): nội dung tin chỉ là văn bản thuần; quét mã nguồn.
const root = resolve(__dirname, "../..");
const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return walk(p);
    return /\.(ts|tsx)$/.test(name) && !/\.(test|stories)\.(ts|tsx)$/.test(name) ? [p] : [];
  });

const files = [
  ...walk(join(root, "features/live-chat")),
  ...walk(join(root, "features/chat-widget")),
  ...walk(join(root, "app/staff/inbox")),
];
const FORBIDDEN = [
  /dangerouslySetInnerHTML/,
  /\.innerHTML\b/,
  /\binsertAdjacentHTML\b/,
  /from ["'](react-markdown|marked|markdown-it|remark[\w-]*|linkify[\w-]*|dompurify)["']/,
  /\blinkify\b/i,
];

describe("live-chat static (BR-10)", () => {
  it("live-chat TC-207: có file để quét", () => {
    expect(files.length).toBeGreaterThan(10);
  });
  it.each(FORBIDDEN.map((r) => [String(r), r] as const))(
    "live-chat TC-207: không dùng %s",
    (_n, re) => {
      const hits = files.filter((f) => re.test(readFileSync(f, "utf8")));
      expect(hits).toEqual([]);
    },
  );
});

describe("live-chat TC-258: số ngày lưu trữ khớp API", () => {
  it("chính sách bảo mật và chat.config.ts cùng 90 ngày", () => {
    const cfg = readFileSync(resolve(root, "../../api/src/modules/chat/chat.config.ts"), "utf8");
    const days = /CHAT_RETENTION_DAYS\s*=\s*(\d+)/.exec(cfg)?.[1];
    expect(days).toBeDefined();
    const pages = readFileSync(join(root, "app/chinh-sach-bao-mat/page.tsx"), "utf8");
    expect(pages).toContain(`lưu ${days} ngày`);
  });
});
