import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Đọc mã nguồn (ADR-0018): bài hướng dẫn không thao tác thay người dùng (mục 4.11) và ranh giới nạp
// lười (mục 5). Cùng kiểu chat-widget.bundle.test.ts.

const here = path.dirname(fileURLToPath(import.meta.url));
const webSrc = path.resolve(here, "../..");

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return files(full);
    // test-utils.ts là tiện ích test (dựng DOM giả bằng innerHTML), không phải mã chạy
    if (!/\.(ts|tsx)$/.test(name) || /\.(test|stories)\.(ts|tsx)$/.test(name)) return [];
    if (name === "test-utils.ts") return [];
    return [full];
  });
}

const read = (relative: string) => readFileSync(path.join(here, relative), "utf8");
/** Bỏ chú thích để câu giải thích không làm test báo nhầm. */
const code = (text: string) =>
  text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
const tourFiles = files(here).map((file) => ({ file, text: code(readFileSync(file, "utf8")) }));

describe("mục 4.11: không làm thay người dùng (BR-02)", () => {
  const FORBIDDEN: Array<[string, RegExp]> = [
    ["fetch(", /\bfetch\s*\(/],
    ["XMLHttpRequest", /XMLHttpRequest/],
    [".click(", /\.click\s*\(/],
    ["dispatchEvent(", /\bdispatchEvent\s*\(/],
    ["requestSubmit(", /\brequestSubmit\s*\(/],
    [".submit(", /\.submit\s*\(/],
    ["getUserMedia", /getUserMedia/],
    ["dangerouslySetInnerHTML", /dangerouslySetInnerHTML/],
    ["innerHTML", /\.innerHTML\b/],
    ["sendBeacon", /sendBeacon/],
  ];

  it.each(FORBIDDEN)("mã guided-tours không dùng %s", (_label, pattern) => {
    const offenders = tourFiles.filter(({ text }) => pattern.test(text)).map(({ file }) => file);
    expect(offenders).toEqual([]);
  });

  it("không import API client (@/lib/api, features/*/api, TanStack mutation)", () => {
    const offenders = tourFiles
      .filter(({ text }) => /from\s+"(@\/lib\/api|@\/features\/[^"]*\/api)[^"]*"/.test(text))
      .map(({ file }) => file);
    expect(offenders).toEqual([]);
    for (const { file, text } of tourFiles) {
      expect(/useMutation|apiFetch/.test(text), file).toBe(false);
    }
  });

  it("điều hướng chỉ qua router.push / router.back; không location.assign / window.open", () => {
    for (const { file, text } of tourFiles) {
      expect(/location\.(assign|replace|href\s*=)|window\.open/.test(text), file).toBe(false);
    }
    const runner = code(read("components/tour-runner.tsx"));
    expect(runner.match(/router\.push\(/g)).toHaveLength(2);
    // một chỗ đi tới TourHref (union literal), một chỗ đi tới href đã qua isSafeBookingHref
    expect(runner).toContain("router.push(effect.href,");
    expect(runner).toContain("isSafeBookingHref(href)");
  });

  it("listener bấm trên đích: capture + passive, không preventDefault", () => {
    const runner = code(read("components/tour-runner.tsx"));
    expect(runner).toMatch(
      /addEventListener\("click", onClick, \{ capture: true, passive: true \}\)/,
    );
    expect(runner).not.toContain("preventDefault");
  });
});

describe("mục 5: ranh giới nạp lười", () => {
  it("app/layout.tsx chỉ import TourRoot của guided-tours", () => {
    const layout = readFileSync(path.join(webSrc, "app/layout.tsx"), "utf8");
    const imports = [...layout.matchAll(/from "(@\/features\/guided-tours[^"]*)"/g)].map(
      (m) => m[1],
    );
    expect(imports).toEqual(["@/features/guided-tours/components/tour-root"]);
  });

  it("tour-root (tầng 0) không import tĩnh runner / hint / list / config / progress / floating-ui", () => {
    const root = code(read("components/tour-root.tsx"));
    const staticImports = [...root.matchAll(/^import[^;]*?from "([^"]+)"/gm)].map((m) => m[1]);
    for (const banned of [
      "./tour-runner",
      "./tour-hint",
      "./tour-list",
      "../config",
      "../progress",
      "../machine",
      "@floating-ui/dom",
    ]) {
      expect(staticImports, banned).not.toContain(banned);
    }
    expect(root).toContain('import("./tour-runner")');
    expect(root).toContain('import("./tour-hint")');
  });

  it("tầng 0 (tour-store, hint-policy) không import config / progress / floating-ui", () => {
    for (const name of ["tour-store.ts", "hint-policy.ts"]) {
      const text = code(read(name));
      expect(/from "\.\/(config|progress|machine)"/.test(text), name).toBe(false);
      expect(text.includes("@floating-ui"), name).toBe(false);
    }
  });

  it("@floating-ui/dom chỉ trong components/tour-*, layout/, dom/ của guided-tours", () => {
    const offenders = files(webSrc)
      .filter((file) => !/\.(test|stories)\./.test(file))
      .filter((file) => readFileSync(file, "utf8").includes("@floating-ui/dom"))
      .map((file) => path.relative(webSrc, file).split(path.sep).join("/"))
      .filter(
        (rel) =>
          !/^features\/guided-tours\/(components\/tour-[^/]+|layout\/[^/]+|dom\/[^/]+)$/.test(rel),
      );
    expect(offenders).toEqual([]);
  });

  it("khung chat nạp danh sách bài bằng import() động, không import tĩnh tour-list / config", () => {
    const chatFiles = files(path.join(webSrc, "features/chat-widget")).filter(
      (file) => !/\.(test|stories)\./.test(file),
    );
    for (const file of chatFiles) {
      const text = code(readFileSync(file, "utf8"));
      expect(
        /^import(?! type)[^;]*from "@\/features\/guided-tours\/(components\/tour-(list|runner|hint)|config|progress)"/m.test(
          text,
        ),
        file,
      ).toBe(false);
    }
  });

  it("package.json ghim @floating-ui/dom 1.8.0", () => {
    const pkg = JSON.parse(readFileSync(path.resolve(webSrc, "../package.json"), "utf8"));
    expect(pkg.dependencies["@floating-ui/dom"]).toBe("1.8.0");
  });
});
