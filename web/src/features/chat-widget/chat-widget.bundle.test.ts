import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";

// ADR-0016 / chat-widget TC-089, TC-110, TC-154..TC-157, TC-172: đọc mã nguồn để giữ ranh giới ba
// tầng tải, chỉ-hiển-thị-chữ và chỉ-dùng-token-màu. Giống app/motion.test.ts: Vitest không build.

const srcDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const widgetDir = path.join(srcDir, "features/chat-widget");
const threeDir = path.join(widgetDir, "mascot/otter/three");

// Quét nhiều file: đặt timeout riêng và nhớ kết quả (chạy song song với cả bộ test sẽ chậm)
vi.setConfig({ testTimeout: 30_000 });

const readCache = new Map<string, string>();
const read = (file: string) => {
  let text = readCache.get(file);
  if (text === undefined) {
    text = readFileSync(file, "utf8");
    readCache.set(file, text);
  }
  return text;
};
/** Bỏ chú thích để câu chữ trong comment không bị coi là mã. */
const codeCache = new Map<string, string>();
const code = (file: string) => {
  let text = codeCache.get(file);
  if (text === undefined) {
    text = stripComments(read(file));
    codeCache.set(file, text);
  }
  return text;
};
const stripComments = (text: string) =>
  text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return name === "node_modules" ? [] : walk(full);
    return /\.(ts|tsx)$/.test(name) ? [full] : [];
  });
}
const isTest = (file: string) => /\.test\.(ts|tsx)$/.test(file);
const sourcesCache = new Map<string, string[]>();
const sources = (dir: string) => {
  let list = sourcesCache.get(dir);
  if (!list) {
    list = walk(dir).filter((file) => !isTest(file));
    sourcesCache.set(dir, list);
  }
  return list;
};

const EXTENSIONS = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"];
function resolveImport(from: string, specifier: string): string | null {
  let base: string;
  if (specifier.startsWith("@/")) base = path.join(srcDir, specifier.slice(2));
  else if (specifier.startsWith(".")) base = path.resolve(path.dirname(from), specifier);
  else return null; // gói ngoài
  for (const ext of EXTENSIONS) {
    const candidate = base + ext;
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return null;
}

/** Import TĨNH (import ... from / export ... from); `import("...")` động không tính. */
const STATIC_IMPORT =
  /(?:^|\n)\s*(?:import|export)\s+(?:type\s+)?(?:[^"';]*?\sfrom\s+)?["']([^"']+)["']/g;
function staticImports(file: string): string[] {
  const text = code(file);
  return [...text.matchAll(STATIC_IMPORT)].map((m) => m[1]);
}

/** Mọi file (và gói ngoài) đi tới được từ `entries` bằng import tĩnh. */
function closure(entries: string[]): { files: Set<string>; packages: Set<string> } {
  const files = new Set<string>();
  const packages = new Set<string>();
  const queue = [...entries];
  while (queue.length > 0) {
    const file = queue.pop() as string;
    if (files.has(file)) continue;
    files.add(file);
    for (const specifier of staticImports(file)) {
      const resolved = resolveImport(file, specifier);
      if (resolved) queue.push(resolved);
      else if (!specifier.startsWith(".") && !specifier.startsWith("@/")) packages.add(specifier);
    }
  }
  return { files, packages };
}

const widget = (relative: string) => path.join(widgetDir, relative);

describe("three chỉ ở mascot/otter/three/ (TC-154)", () => {
  const THREE_IMPORT = /["'](three|three\/[^"']*|@react-three\/[^"']+)["']/;

  it("không file nào ngoài thư mục three/ import three hoặc @react-three/*", () => {
    const offenders = sources(srcDir).filter(
      (file) => !file.startsWith(threeDir) && THREE_IMPORT.test(code(file)),
    );
    expect(offenders.map((f) => path.relative(srcDir, f))).toEqual([]);
  });

  it("không dùng @react-three/drei", () => {
    const text = sources(srcDir)
      .map((file) => code(file))
      .join("\n");
    expect(text).not.toContain("@react-three/drei");
  });

  it("thư mục three/ có file thật import three (kiểm tra bộ quét đang hoạt động)", () => {
    expect(sources(threeDir).some((file) => THREE_IMPORT.test(code(file)))).toBe(true);
  });
});

describe("ba tầng tải (TC-155, TC-156, TC-157)", () => {
  const TIER_0 = [
    "components/chat-widget.tsx",
    "components/chat-launcher.tsx",
    "components/chat-spacer.tsx",
    "components/panel-shell.tsx",
    "components/panel-layout.ts",
    "components/panel-loader.ts",
    "mascot/otter/otter-badge.tsx",
    "mascot/active-badge.ts",
    "visibility.ts",
    "config.ts",
  ].map(widget);

  it("tầng 0 không kéo tầng 1 / 2 bằng import tĩnh (chat-panel chỉ nạp bằng import())", () => {
    const { files, packages } = closure(TIER_0);
    const names = [...files].map((f) => path.relative(widgetDir, f).replace(/\\/g, "/"));
    for (const forbidden of [
      "components/chat-panel.tsx",
      "mascot/mascot-stage.tsx",
      "mascot/otter/otter-flat.tsx",
      "mascot/otter/three/otter-3d.tsx",
      "mascot/otter/index.ts",
      "answers/script.ts",
      "history.ts",
    ]) {
      expect(names, forbidden).not.toContain(forbidden);
    }
    expect([...packages].filter((p) => /three|radix-ui/.test(p))).toEqual([]);
  });

  it("chat-widget.tsx nạp chat-panel qua import() động, không import tĩnh", () => {
    expect(code(widget("components/chat-widget.tsx"))).not.toMatch(
      /from\s+["'][^"']*chat-panel["']/,
    );
    expect(code(widget("components/panel-loader.ts"))).toMatch(
      /import\(\s*["']\.\/chat-panel["']\s*\)/,
    );
  });

  it("tầng 1 không kéo tầng 2 bằng import tĩnh; 3D chỉ qua load3D (import động)", () => {
    const { files, packages } = closure([widget("components/chat-panel.tsx")]);
    const inThree = [...files].filter((f) => f.startsWith(threeDir));
    expect(inThree.map((f) => path.relative(widgetDir, f))).toEqual([]);
    expect([...packages].filter((p) => /three/.test(p))).toEqual([]);
    const stage = code(widget("mascot/mascot-stage.tsx"));
    expect(stage).not.toMatch(/from\s+["'][^"']*three\//);
    expect(code(widget("mascot/otter/index.ts"))).toMatch(
      /import\(\s*["']\.\/three\/otter-3d["']\s*\)/,
    );
  });

  it("app/layout.tsx chỉ import ChatWidget, đặt trong QueryProvider ngay sau BottomNav", () => {
    const layout = read(path.join(srcDir, "app/layout.tsx"));
    const fromWidget = [...layout.matchAll(/from\s+["']([^"']*chat-widget[^"']*)["']/g)].map(
      (m) => m[1],
    );
    expect(fromWidget).toEqual(["@/features/chat-widget/components/chat-widget"]);
    expect(layout).toMatch(/<BottomNav \/>[\s\S]*?<ChatWidget \/>[\s\S]*?<LazyToaster/);
    expect(layout.indexOf("<ChatWidget />")).toBeGreaterThan(layout.indexOf("<QueryProvider>"));
    expect(layout.indexOf("<ChatWidget />")).toBeLessThan(layout.indexOf("</QueryProvider>"));
  });
});

describe("chỉ hiển thị chữ, không mạng, không lưu lâu dài (TC-089, TC-110)", () => {
  const files = sources(widgetDir);

  it("không dangerouslySetInnerHTML, không thư viện Markdown", () => {
    for (const file of files) {
      const text = code(file);
      expect(text, file).not.toContain("dangerouslySetInnerHTML");
      expect(text, file).not.toMatch(
        /from\s+["'](marked|markdown-it|react-markdown|remark|rehype)/,
      );
    }
  });

  it("không localStorage, document.cookie, fetch, XMLHttpRequest, sendBeacon", () => {
    for (const file of files) {
      const text = code(file);
      expect(text, file).not.toMatch(/\blocalStorage\b/);
      expect(text, file).not.toMatch(/document\.cookie/);
      expect(text, file).not.toMatch(/\bfetch\s*\(/);
      expect(text, file).not.toMatch(/XMLHttpRequest|sendBeacon/);
    }
  });
});

describe("chỉ dùng token màu của site (TC-172)", () => {
  const HARD_COLOR =
    /#[0-9a-fA-F]{3,8}\b|\b(?:bg|text|border|ring|fill|stroke)-(?:white|black|gray|slate|zinc|neutral|stone|red|green|blue|yellow|orange)(?:-\d+)?\b|\b(?:rgb|hsl|oklch)a?\(/;

  it("components/ không có màu cứng (màu linh vật nằm trong palette.ts)", () => {
    for (const file of sources(path.join(widgetDir, "components"))) {
      expect(code(file), file).not.toMatch(HARD_COLOR);
    }
  });

  it("mascot/ chỉ viết màu cứng trong palette.ts", () => {
    const offenders = sources(path.join(widgetDir, "mascot"))
      .filter((file) => !file.endsWith("palette.ts"))
      .filter((file) => HARD_COLOR.test(code(file)));
    expect(offenders.map((f) => path.relative(widgetDir, f))).toEqual([]);
  });
});

// live-chat (bước 17) TC-259, TC-261, BR-12, BR-13: chat với nhân viên không làm phình tầng 0, người
// chưa đăng nhập không gọi /api/chat/*, chỉ render chữ.
describe("live-chat: ranh giới tải (TC-259)", () => {
  const liveDir = path.join(srcDir, "features/live-chat");
  const rel = (file: string) => path.relative(srcDir, file).replace(/\\/g, "/");
  const liveFiles = (entries: string[]) =>
    [...closure(entries).files].filter((f) => f.startsWith(liveDir)).map(rel);

  const TIER_0 = [
    "components/chat-widget.tsx",
    "components/chat-launcher.tsx",
    "components/chat-spacer.tsx",
    "components/panel-shell.tsx",
    "components/panel-layout.ts",
    "components/panel-loader.ts",
    "mascot/otter/otter-badge.tsx",
    "mascot/active-badge.ts",
    "visibility.ts",
    "config.ts",
  ].map(widget);

  it("tầng 0 chỉ import tĩnh DUY NHẤT live-chat/unread-store.ts (kho huy hiệu, không import gì khác ngoài react)", () => {
    expect(liveFiles(TIER_0)).toEqual(["features/live-chat/unread-store.ts"]);
    const store = code(path.join(liveDir, "unread-store.ts"));
    const imports = [...store.matchAll(/from\s+["']([^"']+)["']/g)].map((m) => m[1]);
    expect(imports).toEqual(["react"]);
  });

  it("watcher chỉ nạp bằng import() động, và chỉ khi vai trò là CUSTOMER", () => {
    const text = code(widget("components/chat-widget.tsx"));
    expect(text).not.toMatch(/from\s+["'][^"']*unread-watcher["']/);
    expect(text).toMatch(/import\(\s*["']@\/features\/live-chat\/unread-watcher["']\s*\)/);
    expect(text).toMatch(/me\.data\?\.role === "CUSTOMER"/);
    expect(text).toMatch(/if \(!isCustomer\) return;/);
  });

  it("tầng 1 (chat-panel) không import tĩnh live-chat ngoài unread-store; chế độ nhân viên chỉ qua lazy import", () => {
    expect(liveFiles([widget("components/chat-panel.tsx")])).toEqual([
      "features/live-chat/unread-store.ts",
    ]);
    const loader = code(widget("components/staff-chat-loader.ts"));
    expect(loader).toMatch(
      /import\(\s*["']@\/features\/live-chat\/components\/staff-chat["']\s*\)/,
    );
    expect(loader).toContain("lazy(");
  });

  it("tầng 0 không kéo EventSource / event-stream / api của chat", () => {
    const names = [...closure(TIER_0).files].map(rel);
    expect(names.filter((n) => /event-stream|live-chat\/api|use-thread/.test(n))).toEqual([]);
  });

  it("chỉ hiển thị chữ: không dangerouslySetInnerHTML, không Markdown, không localStorage, không cookie", () => {
    for (const file of sources(liveDir)) {
      const text = code(file);
      expect(text, file).not.toContain("dangerouslySetInnerHTML");
      expect(text, file).not.toMatch(
        /from\s+["'](marked|markdown-it|react-markdown|remark|rehype)/,
      );
      expect(text, file).not.toMatch(/\blocalStorage\b/);
      expect(text, file).not.toMatch(/document\.cookie/);
    }
  });

  it("TC-261: luồng SSE dùng đường dẫn tương đối cùng tên miền, không NEXT_PUBLIC_REALTIME_URL, không thư viện ngoài", () => {
    const stream = code(path.join(srcDir, "lib/realtime/event-stream.ts"));
    expect(stream).toMatch(/CHAT_STREAM_URL = "\/api\/chat\/stream"/);
    expect(stream).not.toContain("NEXT_PUBLIC_REALTIME_URL");
    expect(stream).not.toMatch(
      /from\s+["'](eventsource|event-source|@microsoft\/fetch-event-source)/,
    );
  });

  it("không dùng màu cứng trong live-chat/components (chỉ token của site)", () => {
    const HARD_COLOR =
      /#[0-9a-fA-F]{3,8}\b|\b(?:bg|text|border|ring|fill|stroke)-(?:white|black|gray|slate|zinc|neutral|stone|green|blue|yellow|orange)(?:-\d+)?\b|\b(?:rgb|hsl|oklch)a?\(/;
    for (const file of sources(path.join(liveDir, "components"))) {
      expect(code(file), file).not.toMatch(HARD_COLOR);
    }
  });
});

// ai-assistant (bước 24) TC-134: tầng 1 không kéo Zod; AI chỉ gọi mạng qua apiFetch (cookie phiên, ApiError);
// mã trợ lý nằm hoàn toàn ở tầng 1 (không lọt vào tầng 0 là nút nổi).
describe("ai-assistant: ranh giới tải (TC-134)", () => {
  const AI_FILES = [
    "answers/ai-client.ts",
    "answers/ai-source.ts",
    "answers/with-fallback.ts",
    "answers/card-errors.ts",
    "answers/card-state.ts",
    "answers/recent.ts",
    "answers/describe.ts",
    "components/confirm-card.tsx",
    "use-ai-assistant.ts",
    "history.ts",
    "links.ts",
  ].map(widget);

  it("phần AI của tầng 1 (chat-panel) không import tĩnh Zod", () => {
    const { files } = closure([widget("components/chat-panel.tsx")]);
    const importsZod = (file: string) =>
      staticImports(file).some((s) => s === "zod" || s.startsWith("zod/"));
    const mine = [...files].filter(
      (f) => f.startsWith(widgetDir) || /lib[\\/](api|format|error-messages)\.ts$/.test(f),
    );
    expect(mine.filter(importsZod).map((f) => path.relative(srcDir, f))).toEqual([]);
    // Thẻ xác nhận và nguồn AI nằm trong tầng 1
    const names = [...files].map((f) => path.relative(widgetDir, f).replace(/\\/g, "/"));
    for (const expected of [
      "components/confirm-card.tsx",
      "answers/ai-source.ts",
      "answers/ai-client.ts",
    ]) {
      expect(names).toContain(expected);
    }
    // Thông báo lỗi của đặt sân dùng Zod (features/booking/errors.ts): không được import vào đây
    expect([...files].map((f) => path.relative(srcDir, f).replace(/\\/g, "/"))).not.toContain(
      "features/booking/errors.ts",
    );
  });

  it("tầng 0 không kéo mã AI (chỉ có lời gọi mạng khi khung chat đã mở)", () => {
    const { files } = closure(
      [
        "components/chat-widget.tsx",
        "components/chat-launcher.tsx",
        "components/chat-spacer.tsx",
        "components/panel-shell.tsx",
        "components/panel-layout.ts",
        "components/panel-loader.ts",
        "visibility.ts",
        "config.ts",
      ].map(widget),
    );
    const names = [...files].map((f) => path.relative(widgetDir, f).replace(/\\/g, "/"));
    expect(names.filter((n) => /ai-|confirm-card|use-ai|with-fallback|card-/.test(n))).toEqual([]);
  });

  it("mã AI gọi mạng bằng apiFetch, không fetch / XMLHttpRequest / localStorage; không dùng zod", () => {
    for (const file of AI_FILES) {
      const text = code(file);
      expect(text, file).not.toMatch(/\bfetch\s*\(/);
      expect(text, file).not.toMatch(/XMLHttpRequest|sendBeacon|localStorage/);
      expect(text, file).not.toMatch(/from\s+["']zod/);
    }
    expect(code(widget("answers/ai-client.ts"))).toMatch(/apiFetch</);
  });

  it("khoá query 'Đơn của tôi' trong thẻ khớp khoá thật của trang Đơn của tôi", () => {
    const real = code(path.join(srcDir, "features/my-bookings/api.ts"));
    expect(real).toMatch(/MY_BOOKINGS_KEY = \["my-bookings"\] as const/);
    expect(code(widget("components/confirm-card.tsx"))).toMatch(
      /MY_BOOKINGS_QUERY_KEY = \["my-bookings"\] as const/,
    );
  });

  it("thẻ xác nhận không có nút Hoàn tác (TQ-3) và không có mã màu cứng", () => {
    const text = code(widget("components/confirm-card.tsx"));
    expect(text).not.toMatch(/Hoàn tác/);
    expect(text).not.toMatch(/dangerouslySetInnerHTML/);
  });
});
