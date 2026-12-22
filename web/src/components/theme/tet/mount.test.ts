// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const gate = vi.hoisted(() => ({
  open: false,
  fx: null as unknown,
  fw: null as Promise<unknown> | null,
}));
const loadSvg = vi.hoisted(() => vi.fn());
const loadStill = vi.hoisted(() => vi.fn());
vi.mock("./inline-svg", () => ({ loadSvg, loadStill, preload: vi.fn() }));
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

/** Ý định gạt: con trỏ vào nút Sáng / Tối (`.tt-root`) bắt đầu tải cảnh của chế độ còn lại (B-17). */
function intent(type = "pointerover") {
  const button =
    document.querySelector(".tt-root") ??
    document.body.appendChild(
      Object.assign(document.createElement("button"), { className: "tt-root" }),
    );
  button.dispatchEvent(new Event(type, { bubbles: true }));
}

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  gate.open = false;
  gate.fx = null;
  gate.fw = null;
  loadSvg.mockReset();
  loadSvg.mockImplementation(() => Promise.resolve(newSvg()));
  loadStill.mockReset();
  loadStill.mockImplementation(() => Promise.resolve(new Image()));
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
    const base = `hero-${dark ? "toi" : "sang"}-${width >= 600 ? "rong" : "hep"}`;
    expect(plan.scene).toBe(`${base}-dong`);
    // Nền tĩnh canvas (vẽ từ SVG): hẹp 2 phần cùng ảnh, 600-1023 bản "ben", 1024-1440 một ảnh, >= 1441 hai nửa cùng một ảnh
    expect(plan.stills).toEqual(
      width < 600
        ? [`${base}-nen-day`, `${base}-nen-day`]
        : width < 1024
          ? [`${base}-nen-ben`, `${base}-nen-ben`]
          : width < 1441
            ? [`${base}-nen-day`]
            : [`${base}-nen-nua`, `${base}-nen-nua`],
    );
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
    expect(narrow.host.querySelectorAll("svg.tet-scene")).toHaveLength(2);
    // Nền tĩnh là <canvas> nằm dưới lớp động, không phải SVG inline
    expect(narrow.host.querySelectorAll("canvas.tet-still")).toHaveLength(2);
    const order = Array.from(narrow.host.querySelectorAll(".tet-scene")).map((el) => el.localName);
    expect(order).toEqual(["canvas", "canvas", "svg", "svg"]);
    expect(narrow.host.hasAttribute("data-ready")).toBe(true);
    stop();
    document.body.replaceChildren();

    const mid = setup(1200);
    const stopMid = mountHero(mid.host);
    await vi.waitFor(() => expect(mid.host.querySelectorAll(".tet-hero")).toHaveLength(1));
    expect(mid.host.querySelectorAll("svg.tet-scene")).toHaveLength(1);
    expect(mid.host.querySelectorAll("canvas.tet-still.tet-still-mid")).toHaveLength(1);
    stopMid();
  });

  it("gỡ Hero: ngắt bộ theo dõi cỡ của mọi canvas nền (không rò ResizeObserver)", async () => {
    const live = new Set<object>();
    class FakeRO {
      constructor() {
        live.add(this);
      }
      observe() {}
      unobserve() {}
      disconnect() {
        live.delete(this);
      }
    }
    vi.stubGlobal("ResizeObserver", FakeRO);
    try {
      const { host } = setup(375);
      const stop = mountHero(host);
      await vi.waitFor(() => expect(host.querySelectorAll("canvas.tet-still")).toHaveLength(2));
      expect(live.size).toBe(2);
      stop();
      expect(live.size).toBe(0);
    } finally {
      vi.unstubAllGlobals();
    }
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
    expect(host.querySelectorAll(".tet-hero[data-hero-state=on]")).toHaveLength(1);
    expect(loadSvg).toHaveBeenCalledWith("hero-toi-hep-dong");
    // Cảnh Sáng nằm lại trong DOM nhưng ẩn (không còn hai cảnh cùng hiện)
    expect(host.querySelectorAll(".tet-hero:not([data-hero-state=off])")).toHaveLength(1);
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
    await vi.waitFor(() =>
      expect(host.querySelectorAll(".tet-hero[data-hero-state=on]")).toHaveLength(1),
    );
    await flush();
    expect(host.querySelectorAll(".tet-hero:not([data-hero-state=off])")).toHaveLength(1);
    expect(host.querySelector(".tet-hero[data-hero-state=on]")?.getAttribute("data-mode")).toBe(
      "sang",
    );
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

describe("mountHero: giữ cả hai cảnh, bấm nút gạt chỉ mờ chéo (B-6)", () => {
  const animate = vi.fn(() => ({}));
  type Loop = {
    pause: ReturnType<typeof vi.fn>;
    play: ReturnType<typeof vi.fn>;
    currentTime: number;
    effect: unknown;
  };
  let fakeLoops = new WeakMap<Element, Loop>();
  function setup(width: number) {
    stubMatchMedia(width, 900);
    const section = document.createElement("section");
    section.setAttribute("data-season-slot", "hero");
    const host = document.createElement("div");
    section.append(host);
    document.body.append(section);
    return host;
  }
  const loopOf = (svg: Element): Loop => {
    let loop = fakeLoops.get(svg);
    if (!loop) {
      loop = {
        pause: vi.fn(),
        play: vi.fn(),
        currentTime: 5,
        effect: { target: svg.firstElementChild },
      };
      fakeLoops.set(svg, loop);
    }
    return loop;
  };
  const hero = (host: HTMLElement, mode: string) =>
    host.querySelector<HTMLElement>(`.tet-hero[data-mode=${mode}]`);
  const states = (host: HTMLElement) =>
    Array.from(host.querySelectorAll(".tet-hero")).map((el) => el.getAttribute("data-hero-state"));
  const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

  beforeEach(() => {
    animate.mockClear();
    gate.open = true;
    gate.fx = {
      swapScene: vi.fn(() => () => undefined),
      parallax: () => Promise.resolve(() => {}),
    };
    Object.defineProperty(Element.prototype, "animate", { value: animate, configurable: true });
    // Mỗi cảnh có một "vòng lặp" giả (gắn với svg con đầu) để kiểm dừng / chạy lại
    fakeLoops = new WeakMap();
    Object.defineProperty(Element.prototype, "getAnimations", {
      value(this: Element, options?: { subtree?: boolean }) {
        const svg = this instanceof SVGSVGElement ? this : this.querySelector("svg");
        return options?.subtree && svg ? [loopOf(svg)] : [];
      },
      configurable: true,
    });
  });
  afterEach(() => {
    delete (Element.prototype as unknown as Record<string, unknown>).animate;
    delete (Element.prototype as unknown as Record<string, unknown>).getAnimations;
  });

  it("B-17: lúc mở trang chỉ tải cảnh của chế độ đang dùng; cảnh kia chỉ tải khi có ý định gạt (rồi cả hai nằm trong DOM, cảnh kia off)", async () => {
    const host = setup(375);
    const stop = mountHero(host);
    await vi.waitFor(() => expect(host.hasAttribute("data-ready")).toBe(true), { timeout: 1500 });
    await wait(450); // quá thời gian rảnh 300 ms: trước đây lúc này đã dựng sẵn cảnh kia
    expect(host.querySelectorAll(".tet-hero")).toHaveLength(1);
    expect(loadSvg.mock.calls.map((c) => c[0])).toEqual(["hero-sang-hep-dong"]);
    expect(loadStill.mock.calls.map((c) => c[0])).toEqual(["hero-sang-hep-nen-day"]);
    // Sự kiện ngoài nút gạt không phải ý định
    document.body.dispatchEvent(new Event("pointerover", { bubbles: true }));
    await wait(50);
    expect(loadSvg).toHaveBeenCalledTimes(1);
    stop();
  });

  it.each(["pointerover", "pointerdown", "touchstart", "focusin", "keydown"])(
    "B-17: ý định %s trên nút gạt tải cảnh còn lại một lần; cả hai cảnh trong DOM, cảnh kia ẩn (off), aria-hidden",
    async (type) => {
      const host = setup(375);
      const stop = mountHero(host);
      await vi.waitFor(() => expect(host.hasAttribute("data-ready")).toBe(true), { timeout: 1500 });
      intent(type);
      intent(type);
      await vi.waitFor(() => expect(host.querySelectorAll(".tet-hero")).toHaveLength(2), {
        timeout: 1500,
      });
      expect(hero(host, "sang")?.getAttribute("data-hero-state")).toBe("on");
      expect(hero(host, "toi")?.getAttribute("data-hero-state")).toBe("off");
      for (const el of host.querySelectorAll(".tet-hero"))
        expect(el.getAttribute("aria-hidden")).toBe("true");
      expect(loadSvg.mock.calls.map((c) => c[0]).sort()).toEqual([
        "hero-sang-hep-dong",
        "hero-toi-hep-dong",
      ]);
      stop();
    },
  );

  it("B-17: gạt khi chưa có ý định: đổi chế độ ngay, cảnh mờ chéo vào khi tải xong, không kẹt khoá màu (sau đó gạt tiếp vẫn nhanh)", async () => {
    const host = setup(375);
    const section = host.closest("section") as HTMLElement;
    const stop = mountHero(host);
    await vi.waitFor(() => expect(host.hasAttribute("data-ready")).toBe(true), { timeout: 1500 });
    await wait(400);
    expect(loadSvg).toHaveBeenCalledTimes(1);
    // Cảnh Tối tải chậm 200 ms
    loadSvg.mockImplementation(
      () => new Promise((resolve) => setTimeout(() => resolve(newSvg()), 200)),
    );
    document.documentElement.classList.add("dark");
    await Promise.resolve();
    expect(section.getAttribute("data-hero-hold")).toBe("sang"); // chữ giữ màu cảnh cũ trong lúc chờ
    expect(hero(host, "sang")?.getAttribute("data-hero-state")).toBe("on");
    await vi.waitFor(() => expect(host.getAttribute("data-tet-fx-done")).toBe("scene"), {
      timeout: 2500,
    });
    expect(section.hasAttribute("data-hero-hold")).toBe(false);
    expect(host.getAttribute("data-mode")).toBe("toi");
    expect(states(host).sort()).toEqual(["off", "on"]);
    expect(hero(host, "toi")?.getAttribute("data-hero-state")).toBe("on");
    // Đã tải một lần thì giữ lại: gạt về Sáng không tải lại
    const loaded = loadSvg.mock.calls.length;
    host.removeAttribute("data-tet-fx-done");
    document.documentElement.classList.remove("dark");
    await vi.waitFor(() => expect(host.getAttribute("data-tet-fx-done")).toBe("scene"), {
      timeout: 2500,
    });
    expect(loadSvg.mock.calls.length).toBe(loaded);
    expect(hero(host, "sang")?.getAttribute("data-hero-state")).toBe("on");
    stop();
  });

  it("bấm: mờ chéo bắt đầu ngay (không dựng lại, không chờ GSAP), cảnh cũ dừng vòng lặp (out), cảnh mới on", async () => {
    const host = setup(375);
    const stop = mountHero(host);
    intent();
    await vi.waitFor(() => expect(host.querySelectorAll(".tet-hero")).toHaveLength(2), {
      timeout: 1500,
    });
    const built = loadSvg.mock.calls.length;
    document.documentElement.classList.add("dark");
    await vi.waitFor(() => expect(hero(host, "toi")?.getAttribute("data-hero-state")).toBe("in"));
    expect(hero(host, "sang")?.getAttribute("data-hero-state")).toBe("out");
    expect(animate).toHaveBeenCalledTimes(1);
    expect(loadSvg.mock.calls.length).toBe(built); // dùng khung có sẵn
    expect(host.hasAttribute("data-tet-fx-done")).toBe(false);
    await vi.waitFor(() => expect(host.getAttribute("data-tet-fx-done")).toBe("scene"), {
      timeout: 1500,
    });
    expect(states(host).sort()).toEqual(["off", "on"]);
    stop();
  });

  it("bấm dồn 5 lần: luôn đúng một cảnh on, xong còn một cảnh hiện; không dựng lại cảnh nào", async () => {
    const host = setup(375);
    const stop = mountHero(host);
    intent();
    await vi.waitFor(() => expect(host.querySelectorAll(".tet-hero")).toHaveLength(2), {
      timeout: 1500,
    });
    const built = loadSvg.mock.calls.length;
    for (let i = 0; i < 5; i += 1) {
      document.documentElement.classList.toggle("dark");
      await flush();
      expect(states(host).filter((state) => state === "on" || state === "in")).toHaveLength(1);
    }
    await vi.waitFor(() => expect(host.getAttribute("data-tet-fx-done")).toBe("scene"), {
      timeout: 1500,
    });
    expect(host.querySelectorAll(".tet-hero:not([data-hero-state=off])")).toHaveLength(1);
    expect(hero(host, "toi")?.getAttribute("data-hero-state")).toBe("on"); // 5 lần: Sáng → Tối
    expect(loadSvg.mock.calls.length).toBe(built);
    stop();
  });

  it("pháo hoa chỉ bắt đầu sau khi chuyển cảnh xong", async () => {
    const createFireworks = vi.fn(() => ({ destroy: vi.fn() }));
    gate.fw = Promise.resolve({ createFireworks, playHeroShow: vi.fn() });
    const host = setup(375);
    const stop = mountHero(host);
    intent();
    await vi.waitFor(() => expect(host.querySelectorAll(".tet-hero")).toHaveLength(2), {
      timeout: 1500,
    });
    document.documentElement.classList.add("dark");
    await vi.waitFor(() => expect(hero(host, "toi")?.getAttribute("data-hero-state")).toBe("in"));
    await wait(100);
    expect(createFireworks).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(createFireworks).toHaveBeenCalledTimes(1), { timeout: 1500 });
    expect(host.getAttribute("data-tet-fx-done")).toBe("scene");
    stop();
  });

  it("gỡ giữa lúc mờ chéo: dọn host, không còn hẹn giờ chốt chuyển cảnh", async () => {
    const host = setup(375);
    const stop = mountHero(host);
    intent();
    await vi.waitFor(() => expect(host.querySelectorAll(".tet-hero")).toHaveLength(2), {
      timeout: 1500,
    });
    document.documentElement.classList.add("dark");
    await vi.waitFor(() => expect(hero(host, "toi")?.getAttribute("data-hero-state")).toBe("in"));
    stop();
    expect(host.childElementCount).toBe(0);
    await wait(900);
    expect(host.hasAttribute("data-tet-fx-done")).toBe(false);
    expect(host.childElementCount).toBe(0);
  });

  it("cảnh ẩn / cảnh cũ / cảnh mới lúc mờ chéo bị dừng vòng lặp; chỉ cảnh on chạy lại từ đầu sau khi xong", async () => {
    const host = setup(375);
    const stop = mountHero(host);
    intent();
    await vi.waitFor(() => expect(host.querySelectorAll(".tet-hero")).toHaveLength(2), {
      timeout: 1500,
    });
    const loop = (mode: string) => loopOf(hero(host, mode)!.querySelector("svg")!);
    // Cảnh Tối ẩn: đã dừng sau khi dựng (không tick mỗi khung hình)
    await vi.waitFor(() => expect(loop("toi").pause).toHaveBeenCalled(), { timeout: 1500 });
    expect(loop("sang").pause).not.toHaveBeenCalled();
    document.documentElement.classList.add("dark");
    await vi.waitFor(() => expect(loop("sang").pause).toHaveBeenCalled()); // cảnh cũ đứng hình
    expect(loop("toi").play).not.toHaveBeenCalled(); // cảnh mới chưa chạy trong lúc mờ chéo
    await vi.waitFor(() => expect(host.getAttribute("data-tet-fx-done")).toBe("scene"), {
      timeout: 1500,
    });
    expect(loop("toi").play).toHaveBeenCalledTimes(1);
    expect(loop("toi").currentTime).toBe(0);
    stop();
  });

  it("B-14: sau mỗi lần gạt và chốt, khoá giữ màu vắng, host khớp <html>, đúng một cảnh hiện (kể cả cảnh cũ không bị lộ)", async () => {
    const host = setup(1441);
    const section = host.closest("section") as HTMLElement;
    const stop = mountHero(host);
    intent();
    await vi.waitFor(() => expect(host.querySelectorAll(".tet-hero")).toHaveLength(2), {
      timeout: 1500,
    });
    for (const dark of [true, false, true, false]) {
      host.removeAttribute("data-tet-fx-done");
      document.documentElement.classList.toggle("dark", dark);
      await vi.waitFor(() => expect(host.getAttribute("data-tet-fx-done")).toBe("scene"), {
        timeout: 1500,
      });
      expect(section.hasAttribute("data-hero-hold")).toBe(false);
      expect(host.getAttribute("data-mode")).toBe(dark ? "toi" : "sang");
      expect(states(host).sort()).toEqual(["off", "on"]);
      expect(hero(host, dark ? "toi" : "sang")?.getAttribute("data-hero-state")).toBe("on");
      for (const w of host.querySelectorAll<HTMLElement>(".tet-hero")) {
        expect(w.style.zIndex).toBe(""); // không còn z-index của lượt mờ chéo
      }
    }
    stop();
  });

  it("B-14: một hàm dọn hiệu ứng ném lỗi không làm kẹt lượt đổi cảnh kế tiếp (cảnh vẫn chốt, khoá màu vẫn gỡ)", async () => {
    gate.fx = {
      swapScene: vi.fn(() => () => undefined),
      parallax: () =>
        Promise.resolve(() => {
          throw new Error("dọn lỗi");
        }),
    };
    const host = setup(1441);
    const section = host.closest("section") as HTMLElement;
    const stop = mountHero(host);
    intent();
    await vi.waitFor(() => expect(host.querySelectorAll(".tet-hero")).toHaveLength(2), {
      timeout: 1500,
    });
    await wait(50); // parallax đã đăng ký hàm dọn ném lỗi
    document.documentElement.classList.add("dark");
    await vi.waitFor(() => expect(host.getAttribute("data-tet-fx-done")).toBe("scene"), {
      timeout: 1500,
    });
    expect(section.hasAttribute("data-hero-hold")).toBe(false);
    expect(states(host).sort()).toEqual(["off", "on"]);
    expect(hero(host, "toi")?.getAttribute("data-hero-state")).toBe("on");
    stop();
  });

  it("B-14: cảnh mới không bao giờ tới thì khoá giữ màu vẫn tự gỡ (không kẹt màu Tối trên nền Sáng)", async () => {
    const host = setup(375);
    const section = host.closest("section") as HTMLElement;
    const stop = mountHero(host);
    intent();
    await vi.waitFor(() => expect(host.querySelectorAll(".tet-hero")).toHaveLength(2), {
      timeout: 1500,
    });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      // cảnh đích bị xoá khỏi bộ nhớ đệm và không tải được: promise không bao giờ xong
      loadSvg.mockImplementation(() => new Promise(() => undefined));
      for (const w of host.querySelectorAll(".tet-hero")) w.remove();
      document.documentElement.classList.add("dark");
      await Promise.resolve();
      expect(section.getAttribute("data-hero-hold")).toBe("sang");
      vi.advanceTimersByTime(4500);
      expect(section.hasAttribute("data-hero-hold")).toBe(false);
    } finally {
      vi.useRealTimers();
    }
    stop();
  });

  it("CSS: cảnh ẩn chỉ trong suốt (không display / visibility, tránh tính lại phần tử con), không có luật `*` theo trạng thái", () => {
    const css = readFileSync(resolve(__dirname, "../../../app/home-tet.css"), "utf8");
    expect(css).toMatch(/\.tet-hero\[data-hero-state="off"\]\s*\{\s*opacity:\s*0/);
    expect(css).not.toMatch(/data-hero-state="off"\]\s*\{[^}]*(display|visibility)/);
    expect(css).not.toMatch(/data-hero-state[^{]*\*\s*\{/);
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
