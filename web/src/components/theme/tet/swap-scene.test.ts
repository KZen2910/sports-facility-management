// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { swapScene, swapTimeline } from "./fx";

// TC-1642: chuyển cảnh Sáng <-> Tối theo hành vi (thời lượng timeline thật của GSAP, không đọc mã nguồn).

const NS = "http://www.w3.org/2000/svg";
function scene(id: string, parts: string[]): SVGSVGElement {
  const svg = document.createElementNS(NS, "svg") as SVGSVGElement;
  svg.setAttribute("id", id);
  for (const part of parts) {
    const g = document.createElementNS(NS, "g");
    if (part.startsWith(".")) g.setAttribute("class", part.slice(1));
    else g.setAttribute("id", part);
    svg.append(g);
  }
  return svg;
}

afterEach(() => {
  document.body.replaceChildren();
});

describe("TC-1642 swapScene", () => {
  it("Sáng -> Tối: timeline <= 1 s, cảnh mới được thêm đè lên cảnh cũ (không lúc nào trống)", () => {
    const host = document.createElement("div");
    const prev = scene("hero-sang-rong", ["hero-sang-banh", "hero-sang-canh-hoa"]);
    const next = scene("hero-toi-rong", ["hero-toi-canh-hoa", ".lua-nhom"]);
    host.append(prev);
    document.body.append(host);
    swapScene(host, prev, next);
    expect(host.contains(prev) && host.contains(next)).toBe(true);
    const tl = swapTimeline(host);
    expect(tl).toBeDefined();
    expect(tl!.duration()).toBeGreaterThan(0.5);
    expect(tl!.duration()).toBeLessThanOrEqual(1);
  });

  it("Tối -> Sáng: timeline <= 1 s; xong thì gỡ cảnh cũ và gắn data-tet-fx-done=scene", () => {
    const host = document.createElement("div");
    const prev = scene("hero-toi-rong", ["hero-toi-canh-hoa", ".lua-nhom"]);
    const next = scene("hero-sang-rong", ["hero-sang-banh", "hero-sang-canh-hoa"]);
    host.append(prev);
    document.body.append(host);
    swapScene(host, prev, next);
    const tl = swapTimeline(host)!;
    expect(tl.duration()).toBeLessThanOrEqual(1);
    tl.progress(1); // nhảy tới cuối
    expect(host.contains(prev)).toBe(false);
    expect(host.contains(next)).toBe(true);
    expect(host.getAttribute("data-tet-fx-done")).toBe("scene");
  });

  it("bấm liên tiếp: lượt cũ nhảy tới cuối, chỉ còn một cảnh", () => {
    const host = document.createElement("div");
    const a = scene("hero-sang-rong", ["hero-sang-banh"]);
    const b = scene("hero-toi-rong", [".lua-nhom"]);
    const c = scene("hero-sang-rong", ["hero-sang-banh"]);
    host.append(a);
    document.body.append(host);
    swapScene(host, a, b);
    swapScene(host, b, c);
    swapTimeline(host)!.progress(1);
    expect(host.querySelectorAll("svg")).toHaveLength(1);
    expect(host.contains(c)).toBe(true);
  });

  it("B-4: bấm 5 lần liên tiếp, mỗi lượt lấy cảnh hiện sau cùng làm cảnh cũ: chỉ còn 1 .tet-hero", () => {
    const host = document.createElement("div");
    document.body.append(host);
    const make = (id: string, parts: string[]) => {
      const el = scene(id, parts);
      el.setAttribute("class", "tet-hero");
      return el;
    };
    host.append(make("hero-sang-rong", ["hero-sang-banh"]));
    for (let i = 0; i < 5; i += 1) {
      const dark = i % 2 === 0;
      const heroes = host.querySelectorAll(".tet-hero");
      const previous = heroes[heroes.length - 1];
      swapScene(
        host,
        previous,
        dark ? make("hero-toi-rong", [".lua-nhom"]) : make("hero-sang-rong", ["hero-sang-banh"]),
      );
    }
    swapTimeline(host)!.progress(1);
    expect(host.querySelectorAll(".tet-hero")).toHaveLength(1);
  });
});
