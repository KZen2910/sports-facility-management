import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// B-18 (TC-1590): thẻ đơn không có chân vé (tab Đã qua / Đã huỷ) có góc mây cuộn 18x18 ở dưới trái. Góc phải
// nằm trong phần đệm dưới của thẻ, không chạm hộp chữ dòng giá.

const css = readFileSync(resolve(__dirname, "../../public/themes/tet.css"), "utf8").replace(
  /\/\*[\s\S]*?\*\//g,
  "",
);

const px = (text: string, prop: string): number =>
  Number(new RegExp(`${prop}:\\s*(\\d+)px`).exec(text)?.[1] ?? Number.NaN);

function rule(selectorEnd: string): string {
  const at = css.indexOf(selectorEnd);
  expect(at, selectorEnd).toBeGreaterThan(-1);
  return css.slice(css.indexOf("{", at), css.indexOf("}", at));
}

describe("góc mây của thẻ đơn không có chân vé", () => {
  const corner = rule('[data-season-slot="ticket-body"]:not([data-ticket])::before');
  const card = rule('[data-season-slot="ticket-body"]:not([data-ticket]) {');

  it("đệm dưới của thẻ chứa trọn hộp góc (cách đáy + cao)", () => {
    const occupied = px(corner, "bottom") + px(corner, "height");
    expect(occupied).toBe(22);
    expect(px(card, "padding-bottom")).toBeGreaterThanOrEqual(occupied);
  });

  it("thẻ vé (đơn sắp tới) không bị đổi đệm", () => {
    expect(css).not.toMatch(/\[data-ticket\]\s*\{[^}]*padding-bottom/);
  });
});
