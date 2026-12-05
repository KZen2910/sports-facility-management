import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { TOURS, type Tour } from "./config";
import { TOUR_TARGETS } from "./targets";

// BR-13 / AC-05.6: đổi giao diện làm mất một data-tour đang dùng thì test báo lỗi trước khi merge.

const here = path.dirname(fileURLToPath(import.meta.url));
const srcRoot = path.resolve(here, "../..");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    if (!/\.(ts|tsx)$/.test(name) || /\.(test|stories)\.(ts|tsx)$/.test(name)) return [];
    return [full];
  });
}

const allSource = sourceFiles(srcRoot)
  .filter((file) => !file.includes(`${path.sep}guided-tours${path.sep}`))
  .map((file) => readFileSync(file, "utf8"));
const pageSource = allSource
  // Chỉ file có gọi tourAttr: tên có thể nằm trong bảng tra (cột Kanban, nút việc) nên so khớp theo
  // chuỗi "tên" trong các file đó, không bắt buộc tourAttr("tên") liền nhau.
  .filter((text) => text.includes("tourAttr"))
  .join("\n");
const attached = (name: string) => pageSource.includes(`"${name}"`);

const usedTargets = (): Set<string> => {
  const used = new Set<string>();
  for (const tour of TOURS as readonly Tour[]) {
    if (tour.doneWhen) used.add(tour.doneWhen);
    for (const step of tour.steps) {
      if (step.target) used.add(step.target);
      if (step.alt) used.add(step.alt);
      if (step.arrow) {
        used.add(step.arrow.from);
        used.add(step.arrow.to);
      }
      if (step.next && "hrefFrom" in step.next) used.add(step.next.hrefFrom);
    }
  }
  return used;
};

describe("targets.scan (đọc mã nguồn)", () => {
  it("danh sách có 49 tên, không trùng", () => {
    expect(TOUR_TARGETS).toHaveLength(49);
    expect(new Set(TOUR_TARGETS).size).toBe(49);
  });

  it("mọi tên trong TOUR_TARGETS được gắn bằng tourAttr trong web/src (ngoài guided-tours và test)", () => {
    const missing = TOUR_TARGETS.filter((name) => !attached(name));
    expect(missing).toEqual([]);
  });

  it("mọi tên dùng trong config có phần tử gắn nó (AC-05.6)", () => {
    const missing = [...usedTargets()].filter((name) => !attached(name));
    expect(missing).toEqual([]);
  });

  it("mọi tên trong TOUR_TARGETS được ít nhất một bước dùng (không có tên thừa)", () => {
    const used = usedTargets();
    expect(TOUR_TARGETS.filter((name) => !used.has(name))).toEqual([]);
  });

  it("không có data-tour viết tay ngoài tourAttr (tránh gõ sai tên)", () => {
    const hand = [...pageSource.matchAll(/data-tour="([^"]+)"/g)].map((m) => m[1]);
    expect(hand).toEqual([]);
  });

  it("thuộc tính phụ: data-tour-href (1), data-tour-state (empty / error), data-tour-avoid (2)", () => {
    const everything = allSource.join("\n");
    expect(everything.match(/data-tour-href=/g)).toHaveLength(1);
    expect(everything).toContain('data-tour-state="empty"');
    expect(everything).toContain('data-tour-state="error"');
    expect(everything.match(/data-tour-avoid=/g)).toHaveLength(2);
  });
});
