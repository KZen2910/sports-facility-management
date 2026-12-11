import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (name: string) => readFileSync(join(__dirname, name), "utf8");

describe("OtterBadge tầng 0 và chủ đề Noel (TC-400)", () => {
  const badge = read("otter-badge.tsx");

  it("chỉ import palette, không import mã mùa, không lưu trữ trình duyệt", () => {
    const imports = [...badge.matchAll(/^import .* from "(.*)";/gm)].map((m) => m[1]);
    expect(imports).toEqual(["./palette"]);
    expect(badge).not.toMatch(/seasonal-theme|from "[^"]*season|localStorage|sessionStorage/);
  });

  it("màu Noel mới chỉ khai báo trong palette.ts", () => {
    const palette = read("palette.ts");
    for (const name of ["santaRed", "santaTrim", "scarf", "giftRed", "giftBow"])
      expect(palette).toContain(`${name}:`);
    expect(badge).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});
