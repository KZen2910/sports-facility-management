// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const gate = vi.hoisted(() => ({
  open: false,
  fx: null as unknown,
  fw: null as Promise<unknown> | null,
}));
const loadSvg = vi.hoisted(() => vi.fn());
vi.mock("./inline-svg", () => ({ loadSvg }));
vi.mock("./gsap-gate", () => ({
  gateOpen: () => gate.open,
  loadFx: () => Promise.resolve(gate.fx),
  loadFxWithin: () => Promise.resolve(null),
  loadFireworks: () => gate.fw ?? Promise.resolve(null),
}));

import { heroPlan, mountHero, mountMargin, type HeroEnv } from "./mount";

// Bố cục Hero theo khổ màn hình, lề, và việc gỡ dọn (tet-theme design 4.5; review: tách mountHero có test).

const NS = "http://www.w3.org/2000/svg";
const newSvg = () => document.createElementNS(NS, "svg");

/** Đánh giá truy vấn kiểu "(min-width: 600px) and (min-height: 700px)" theo khổ giả. */
function evalQuery(query: string, width: number, height: number): boolean {
  return query.split(/\s+and\s+/).every((part) => {
    const m = /\((min|max)-(width|height):\s*(\d+)px\)/.exec(part);
    if (!m) return false;
    const value = m[2] === "width" ? width : height;
    return m[1] === "min" ? value >= Number(m[3]) : value <= Number(m[3]);
  });
}

type Counter = { added: number; removed: number };
function stubMatchMedia(width: number, height: number): Counter {
  const counter: Counter = { added: 0, removed: 0 };
  window.matchMedia = ((query: string) => ({
    media: query,
    matches: evalQuery(query, width, height),
    addEventListener: () => (counter.added += 1),
    removeEventListener: () => (counter.removed += 1),
  })) as unknown as typeof window.matchMedia;
  return counter;
}

const envAt = (width: number, dark: boolean, dinhMui = false): HeroEnv => ({
  dark,
  dinhMui,
  matches: (query) => evalQuery(query, width, 900),
});

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  gate.open = false;
  gate.fx = null;
  gate.fw = null;
  loadSvg.mockReset();
  loadSvg.mockImplementation(() => Promise.resolve(newSvg()));
  document.documentElement.className = "";
  document.documentElement.removeAttribute("data-season-zodiac");
  document.body.replaceChildren();
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("heroPlan: khổ × Sáng / Tối", () => {
  const widths = [375, 600, 768, 1024, 1441];
  const cases = widths.flatMap((width) => [false, true].map((dark) => ({ width, dark })));

  it.each(cases)("$width px, dark=$dark: cảnh, bố cục, pháo hoa", ({ width, dark }) => {
    const plan = heroPlan(envAt(width, dark));
    expect(plan.scene).toBe(`hero-${dark ? "toi" : "sang"}-${width >= 600 ? "rong" : "hep"}`);
    expect(plan.wide).toBe(width >= 768);
    expect(plan.desktop).toBe(width >= 1024);
    expect(plan.centered).toBe(width >= 1024 && width < 1441);
    expect(plan.fireworks).toBe(dark);
    // Không phải năm Đinh Mùi: chỉ có lân múa ở Tối >= 1024px
    expect(plan.npcs).toEqual(dark && width >= 1024 ? ["lan-mua"] : []);
  });

  it("mỗi tổ hợp khổ × chế độ có khoá dựng riêng; cùng môi trường thì cùng khoá", () => {
    const keys = cases.map(({ width, dark }) => heroPlan(envAt(width, dark)).key);
    expect(new Set(keys).size).toBe(cases.length);
    expect(heroPlan(envAt(768, true)).key).toBe(heroPlan(envAt(768, true)).key);
  });

  it("năm Đinh Mùi: nhân vật theo khổ và chế độ", () => {
    expect(heroPlan(envAt(375, false, true)).npcs).toEqual(["de-chap-tay"]);
    expect(heroPlan(envAt(375, true, true)).npcs).toEqual(["de-chap-tay"]);
    expect(heroPlan(envAt(768, false, true)).npcs).toEqual(["de-om-mai"]);
    expect(heroPlan(envAt(768, true, true)).npcs).toEqual(["de-canh-bep"]);
    expect(heroPlan(envAt(1024, true, true)).npcs).toEqual(["de-canh-bep", "lan-mua"]);
    expect(heroPlan(envAt(1441, false, true)).npcs).toEqual(["de-om-mai"]);
  });
});

describe("mountHero", () => {
  function setup(width = 375) {
    const counter = stubMatchMedia(width, 900);
    const section = document.createElement("section");
    section.setAttribute("data-season-slot", "hero");
    const host = document.createElement("div");
    section.append(host);
    document.body.append(section);
    return { host, section, counter };
  }

  it("dựng đúng một .tet-hero; 375px có hai nửa trên / dưới, 1024-1440px chỉ một cảnh (không nhân đôi)", async () => {
    const narrow = setup(375);
    const stop = mountHero(narrow.host);
    await vi.waitFor(() => expect(narrow.host.querySelectorAll(".tet-hero")).toHaveLength(1));
    expect(narrow.host.querySelectorAll(".tet-scene")).toHaveLength(2);
    expect(narrow.host.hasAttribute("data-ready")).toBe(true);
    stop();
    document.body.replaceChildren();

    const mid = setup(1200);
    const stopMid = mountHero(mid.host);
    await vi.waitFor(() => expect(mid.host.querySelectorAll(".tet-hero")).toHaveLength(1));
    expect(mid.host.querySelectorAll(".tet-scene")).toHaveLength(1);
    stopMid();
  });

  it("đổi Sáng / Tối: dựng lại đúng một lần và vẫn chỉ một .tet-hero; lớp khác trên <html> không dựng lại (#14)", async () => {
    const { host } = setup(375);
    const stop = mountHero(host);
    await vi.waitFor(() => expect(host.querySelectorAll(".tet-hero")).toHaveLength(1));
    expect(host.getAttribute("data-mode")).toBe("sang");
    const loaded = loadSvg.mock.calls.length;

    document.documentElement.classList.add("khac"); // lớp không liên quan
    await flush();
    await flush();
    expect(loadSvg.mock.calls.length).toBe(loaded);

    document.documentElement.classList.add("dark");
    await vi.waitFor(() => expect(host.getAttribute("data-mode")).toBe("toi"));
    expect(host.querySelectorAll(".tet-hero")).toHaveLength(1);
    expect(loadSvg).toHaveBeenCalledWith("hero-toi-hep");
    stop();
  });

  it("lượt bị huỷ giữa chừng không chèn cảnh (đổi nhanh Sáng -> Tối -> Sáng)", async () => {
    const { host } = setup(375);
    const resolvers: Array<() => void> = [];
    loadSvg.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvers.push(() => resolve(newSvg()));
        }),
    );
    const stop = mountHero(host);
    document.documentElement.classList.add("dark");
    await flush();
    document.documentElement.classList.remove("dark");
    await flush();
    for (const resolve of resolvers) resolve();
    await flush();
    await flush();
    expect(host.querySelectorAll(".tet-hero")).toHaveLength(1);
    expect(host.getAttribute("data-mode")).toBe("sang");
    stop();
  });

  it("gỡ: ngắt observer, bỏ listener media và listener con trỏ, dọn host", async () => {
    const { host, counter } = setup(375);
    const disconnect = vi.spyOn(MutationObserver.prototype, "disconnect");
    const removeListener = vi.spyOn(document, "removeEventListener");
    const stop = mountHero(host);
    await vi.waitFor(() => expect(host.querySelectorAll(".tet-hero")).toHaveLength(1));
    expect(counter.added).toBeGreaterThan(0);
    stop();
    expect(disconnect).toHaveBeenCalled();
    expect(counter.removed).toBe(counter.added);
    const names = removeListener.mock.calls.map((c) => c[0]);
    expect(names).toContain("pointerover");
    expect(names).toContain("focusin");
    expect(host.childElementCount).toBe(0);
    expect(host.hasAttribute("data-ready")).toBe(false);
    // Sau khi gỡ, đổi chế độ không dựng gì nữa
    document.documentElement.classList.add("dark");
    await flush();
    expect(host.childElementCount).toBe(0);
  });
});

describe("mountHero: lượt bị huỷ sau await không để rò (cổng mở)", () => {
  function setup(width: number) {
    stubMatchMedia(width, 900);
    const section = document.createElement("section");
    section.setAttribute("data-season-slot", "hero");
    const host = document.createElement("div");
    section.append(host);
    document.body.append(section);
    return host;
  }

  it("parallax resolve sau khi gỡ: off được gọi đúng 1 lần, không giữ lại", async () => {
    gate.open = true;
    const off = vi.fn();
    let finish: (fn: () => void) => void = () => undefined;
    gate.fx = { parallax: () => new Promise<() => void>((resolve) => (finish = resolve)) };
    const host = setup(1024);
    const stop = mountHero(host);
    await vi.waitFor(() => expect(host.querySelectorAll(".tet-hero")).toHaveLength(1));
    await flush();
    stop();
    finish(off);
    await flush();
    await flush();
    expect(off).toHaveBeenCalledTimes(1);
  });

  it("pháo hoa: gỡ trước khi chunk nạp xong thì không tạo canvas / createFireworks", async () => {
    gate.open = true;
    document.documentElement.classList.add("dark");
    const createFireworks = vi.fn(() => ({ destroy: vi.fn() }));
    let load: (mod: unknown) => void = () => undefined;
    gate.fw = new Promise((resolve) => (load = resolve));
    const host = setup(375);
    const stop = mountHero(host);
    await vi.waitFor(() => expect(host.querySelectorAll(".tet-hero")).toHaveLength(1));
    stop();
    load({ createFireworks, playHeroShow: vi.fn() });
    await flush();
    await flush();
    expect(createFireworks).not.toHaveBeenCalled();
    expect(document.querySelector("canvas[data-tet-fw]")).toBeNull();
  });
});

describe("mountMargin", () => {
  function host() {
    const el = document.createElement("div");
    document.body.append(el);
    return el;
  }

  it("cao 699px: không nạp hình nào (lề chỉ khi cao >= 700)", async () => {
    stubMatchMedia(1600, 699);
    const el = host();
    const stop = mountMargin(el);
    await flush();
    expect(loadSvg).not.toHaveBeenCalled();
    expect(el.childElementCount).toBe(0);
    stop();
  });

  it("rộng 1440 và cao 700: nạp hai lề trái / phải", async () => {
    stubMatchMedia(1440, 700);
    const el = host();
    const stop = mountMargin(el);
    await vi.waitFor(() => expect(el.childElementCount).toBe(2));
    expect(loadSvg.mock.calls.map((c) => c[0]).sort()).toEqual(["le-phai", "le-trai"]);
    stop();
    expect(el.childElementCount).toBe(0);
  });
});
