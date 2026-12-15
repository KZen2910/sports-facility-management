import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// ui-polish-2 TC-1382 (BR-03): không thư viện hoạt ảnh / âm thanh mới, không file âm thanh (Web Audio
// tổng hợp, 0 byte).

const webRoot = join(__dirname, "..", "..", "..");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return /\.(tsx?|css)$/.test(name) && !/\.test\./.test(name) ? [full] : [];
  });
}

describe("ui-polish-2 không thêm phụ thuộc", () => {
  it("không import thư viện hoạt ảnh / âm thanh", () => {
    const banned = /from\s+["'](framer-motion|motion|lottie[\w-]*|howler|canvas-confetti|tone)["']/;
    for (const file of sourceFiles(join(webRoot, "src"))) {
      expect(readFileSync(file, "utf8"), file).not.toMatch(banned);
    }
  });

  it("package.json không có thư viện hoạt ảnh / âm thanh", () => {
    const pkg = JSON.parse(readFileSync(join(webRoot, "package.json"), "utf8")) as {
      dependencies?: Record<string, string>;
    };
    const names = Object.keys(pkg.dependencies ?? {});
    for (const bad of ["framer-motion", "motion", "howler", "canvas-confetti", "tone"]) {
      expect(names).not.toContain(bad);
    }
    expect(names.filter((n) => n.startsWith("lottie"))).toEqual([]);
  });

  it("không có file âm thanh trong public/", () => {
    const publicDir = join(webRoot, "public");
    if (!existsSync(publicDir)) return;
    const audio = readdirSync(publicDir, { recursive: true, encoding: "utf8" }).filter((f) =>
      /\.(mp3|wav|ogg|m4a|aac|flac)$/i.test(f),
    );
    expect(audio).toEqual([]);
  });

  it("(thông tin) git diff package.json so với nhánh gốc không đổi dependencies", () => {
    let diff = "";
    try {
      diff = execFileSync("git", ["diff", "51f38a0d", "--", "package.json"], {
        cwd: webRoot,
        encoding: "utf8",
      });
    } catch {
      return; // không có git (CI cắt lịch sử): bỏ qua
    }
    expect(diff).not.toMatch(/^\+\s+"[^"]+":\s+"[\^~]?\d/m);
  });
});
