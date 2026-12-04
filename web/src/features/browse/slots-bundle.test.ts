import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// realtime-slots TC-J15, J16, M16 (phần tĩnh): ranh giới tải của luồng công khai và trang chi tiết cụm.
// Giống chat-widget.bundle.test.ts: đọc mã nguồn, vì Vitest không build. Số đo gzip nằm ở
// docs/lighthouse.md (`npm run size`).

const srcDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const browse = (relative: string) => path.join(srcDir, "features/browse", relative);
const read = (file: string) => readFileSync(file, "utf8");
const code = (file: string) =>
  read(file)
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");

const EXTENSIONS = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"];
function resolveImport(from: string, specifier: string): string | null {
  let base: string;
  if (specifier.startsWith("@/")) base = path.join(srcDir, specifier.slice(2));
  else if (specifier.startsWith(".")) base = path.resolve(path.dirname(from), specifier);
  else return null;
  for (const ext of EXTENSIONS) {
    const candidate = base + ext;
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return null;
}
const STATIC_IMPORT =
  /(?:^|\n)\s*(?:import|export)\s+(?:type\s+)?(?:[^"';]*?\sfrom\s+)?["']([^"']+)["']/g;
const TYPE_ONLY = /(?:^|\n)\s*(?:import|export)\s+type\s/;

/** Mọi file đi tới được bằng import tĩnh (bỏ `import type`, vì bị xoá khi build). */
function closure(entry: string): string[] {
  const seen = new Set<string>();
  const queue = [entry];
  while (queue.length > 0) {
    const file = queue.pop() as string;
    if (seen.has(file)) continue;
    seen.add(file);
    const text = code(file);
    for (const match of text.matchAll(STATIC_IMPORT)) {
      const statement = match[0];
      if (TYPE_ONLY.test(statement)) continue;
      const resolved = resolveImport(file, match[1]);
      if (resolved) queue.push(resolved);
    }
  }
  return [...seen].map((f) => path.relative(srcDir, f).split(path.sep).join("/"));
}

const CHAT = /features\/(live-chat|chat-widget)|lib\/realtime\/event-stream/;

describe("realtime-slots ranh giới tải (TC-J15)", () => {
  it("khối lưới (AvailabilitySection) không kéo mã luồng và không kéo mã chat bằng import tĩnh", () => {
    const files = closure(browse("components/availability-section.tsx"));
    expect(files).toContain("features/browse/use-slots-realtime.ts");
    expect(files).not.toContain("features/browse/slots-stream.ts");
    expect(files).not.toContain("lib/realtime/sse-client.ts");
    // Bộ gộp làm mới đi cùng chunk lười của luồng, không nằm trong JS ban đầu
    expect(files).not.toContain("lib/realtime/refetch-gate.ts");
    expect(files.filter((f) => CHAT.test(f))).toEqual([]);
  });

  it("slots-stream mang theo bộ gộp làm mới (cùng chunk nạp lười)", () => {
    expect(closure(browse("slots-stream.ts"))).toContain("lib/realtime/refetch-gate.ts");
  });

  it("mã luồng chỉ được nạp bằng import() sau khi trang rảnh", () => {
    const hook = code(browse("use-slots-realtime.ts"));
    expect(hook).toMatch(/import\(\s*["']\.\/slots-stream["']\s*\)/);
    // Chỉ `import type` (bị xoá khi build) được phép
    expect(hook).not.toMatch(/import\s+(?!type\b)[^;]*from\s+["']\.\/slots-stream["']/);
    expect(hook).toMatch(/requestIdleCallback/);
  });

  it("slots-stream và sse-client không import gì của chat (tách khỏi event-stream.ts)", () => {
    const files = closure(browse("slots-stream.ts"));
    expect(files).toContain("lib/realtime/sse-client.ts");
    expect(files.filter((f) => CHAT.test(f))).toEqual([]);
  });

  it("trang đặt sân chỉ dùng hook, không import tĩnh mã luồng", () => {
    const files = closure(path.join(srcDir, "features/booking/components/booking-page.tsx"));
    expect(files).not.toContain("features/browse/slots-stream.ts");
    expect(files).not.toContain("lib/realtime/sse-client.ts");
    // (use-bottom-obstruction của thanh xác nhận nằm ở thư mục chat-widget từ trước: không phải mã chat)
    expect(files.filter((f) => /live-chat|event-stream|chat-widget\/components/.test(f))).toEqual(
      [],
    );
  });
});

describe("realtime-slots trang /venues/[slug] vẫn là Server Component ISR (TC-J16)", () => {
  const page = code(path.join(srcDir, "app/venues/[slug]/page.tsx"));

  it("không 'use client', revalidate = 300, vẫn có generateMetadata và JSON-LD", () => {
    expect(read(path.join(srcDir, "app/venues/[slug]/page.tsx"))).not.toMatch(/["']use client["']/);
    expect(page).toMatch(/export const revalidate = 300;/);
    expect(page).toMatch(/export async function generateMetadata/);
    expect(page).toContain("venueJsonLd");
    expect(page).toContain("breadcrumbJsonLd");
  });

  it("không đọc cookies() / headers() (giữ ISR)", () => {
    expect(page).not.toMatch(/\b(cookies|headers)\(\)/);
  });

  it("khối lưới là client component và vẫn bọc Suspense", () => {
    expect(read(browse("components/availability-section.tsx"))).toMatch(/^"use client";/);
    expect(page).toContain("<Suspense");
  });
});
