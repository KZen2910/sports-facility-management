// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { swapScene, swapTimeline } from "./fx";

// TC-1642: chi tiết GSAP của chuyển cảnh Sáng <-> Tối theo hành vi (thời lượng timeline thật). Mờ chéo do
// mount.ts làm (mount.test.ts); swapScene không thêm / gỡ cảnh nào (cả hai cảnh nằm sẵn trong DOM, B-6).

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
  it("Sáng -> Tối: timeline <= 1 s, không thêm / gỡ cảnh nào", () => {
    const host = document.createElement("div");
    const prev = scene("hero-sang-rong", ["hero-sang-banh", "hero-sang-canh-hoa"]);
    const next = scene("hero-toi-rong", ["hero-toi-canh-hoa", ".lua-nhom"]);
    host.append(prev, next);
    document.body.append(host);
    swapScene(host, prev, next);
    expect(host.contains(prev) && host.contains(next)).toBe(true);
    const tl = swapTimeline(host);
    expect(tl).toBeDefined();
    expect(tl!.duration()).toBeGreaterThan(0.5);
    expect(tl!.duration()).toBeLessThanOrEqual(1);
    tl!.progress(1);
    expect(host.contains(prev) && host.contains(next)).toBe(true);
  });

  it("Tối -> Sáng: timeline <= 1 s; xong trả bánh chưng về mặc định (cảnh ẩn không giữ transform cũ)", () => {
    const host = document.createElement("div");
    const prev = scene("hero-toi-rong", ["hero-toi-canh-hoa", ".lua-nhom"]);
    const next = scene("hero-sang-rong", ["hero-sang-banh", "hero-sang-canh-hoa"]);
    host.append(prev, next);
    document.body.append(host);
    swapScene(host, prev, next);
    const tl = swapTimeline(host)!;
    expect(tl.duration()).toBeLessThanOrEqual(1);
    tl.progress(1);
    const banh = next.querySelector<SVGGElement>('[id$="-banh"]')!;
    expect(banh.getAttribute("style") ?? "").not.toMatch(/opacity|transform/);
  });

  it("Sáng -> Tối rồi xong: bánh chưng của cảnh Sáng (đã bay đi) được trả về mặc định", () => {
    const host = document.createElement("div");
    const prev = scene("hero-sang-rong", ["hero-sang-banh"]);
    const next = scene("hero-toi-rong", [".lua-nhom"]);
    host.append(prev, next);
    document.body.append(host);
    const cancel = swapScene(host, prev, next);
    cancel(); // huỷ = nhảy tới cuối
    const banh = prev.querySelector<SVGGElement>('[id$="-banh"]')!;
    expect(banh.getAttribute("style") ?? "").not.toMatch(/opacity|transform/);
  });

  it("bấm liên tiếp: lượt cũ nhảy tới cuối, chỉ còn timeline của lượt mới", () => {
    const host = document.createElement("div");
    const a = scene("hero-sang-rong", ["hero-sang-banh"]);
    const b = scene("hero-toi-rong", [".lua-nhom"]);
    host.append(a, b);
    document.body.append(host);
    swapScene(host, a, b);
    const first = swapTimeline(host)!;
    swapScene(host, b, a);
    expect(swapTimeline(host)).not.toBe(first);
  });
});
