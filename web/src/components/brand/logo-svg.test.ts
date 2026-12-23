import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { logoSvg } from "./logo-svg";

describe("logoSvg", () => {
  it("app/icon.svg khớp logoSvg() (chạy lại scripts/gen-icons.ts khi đổi logo)", () => {
    const file = readFileSync(join(__dirname, "..", "..", "app", "icon.svg"), "utf8");
    expect(file.trim()).toBe(logoSvg().trim());
  });

  it("ô vuông tràn khung khi rounded=false; màu chữ S dùng cho cả viền bóng", () => {
    const svg = logoSvg({ rounded: false, tile: "#111111", stroke: "#eeeeee" });
    expect(svg).toContain('rx="0"');
    expect(svg.match(/#eeeeee/g)).toHaveLength(2);
  });
});
