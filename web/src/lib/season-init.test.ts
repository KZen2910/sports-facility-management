// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  SEASON_CONFIG_ELEMENT_ID,
  SEASON_CSS_LINK_ID,
  SEASON_INIT_SCRIPT,
  SEASON_PREVIEW_KEY,
} from "./season-init";
import type { SeasonConfig } from "./seasonal-theme";

const config = (over: Partial<SeasonConfig> = {}): SeasonConfig => ({
  id: "noel",
  mode: "AUTO",
  scope: "SITE_FX",
  start: { month: 12, day: 1 },
  end: { month: 1, day: 6 },
  priority: 1,
  ...over,
});

const embed = (value: unknown) => {
  const el = document.createElement("script");
  el.type = "application/json";
  el.id = SEASON_CONFIG_ELEMENT_ID;
  el.textContent = typeof value === "string" ? value : JSON.stringify(value);
  document.body.appendChild(el);
};

const run = () => new Function(SEASON_INIT_SCRIPT)();
const html = document.documentElement;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-24T05:00:00Z"));
  for (const a of [...html.attributes])
    if (a.name.startsWith("data-season")) html.removeAttribute(a.name);
  document.body.innerHTML = "";
  document.getElementById(SEASON_CSS_LINK_ID)?.remove();
  sessionStorage.clear();
  window.history.pushState({}, "", "/");
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("SEASON_INIT_SCRIPT", () => {
  it("TC-345 gắn data-season, scope, area", () => {
    embed([config()]);
    run();
    expect(html.getAttribute("data-season")).toBe("noel");
    expect(html.getAttribute("data-season-scope")).toBe("site_fx");
    expect(html.getAttribute("data-season-area")).toBe("public");
    expect(html.hasAttribute("data-season-preview")).toBe(false);
  });

  it("TC-346 /admin và /staff là khu back", () => {
    embed([config()]);
    for (const path of ["/admin/tasks", "/staff"]) {
      window.history.pushState({}, "", path);
      run();
      expect(html.getAttribute("data-season-area")).toBe("back");
    }
  });

  it("TC-347 ngoài mùa hoặc OFF: không gắn, không chèn link", () => {
    embed([config()]);
    vi.setSystemTime(new Date("2027-03-15T05:00:00Z"));
    run();
    expect(html.hasAttribute("data-season")).toBe(false);
    expect(html.hasAttribute("data-season-scope")).toBe(false);
    document.body.innerHTML = "";
    embed([config({ mode: "OFF" })]);
    vi.setSystemTime(new Date("2026-12-24T05:00:00Z"));
    run();
    expect(html.hasAttribute("data-season")).toBe(false);
    expect(document.getElementById(SEASON_CSS_LINK_ID)).toBeNull();
  });

  it("TC-348 toggle không link; site / site_fx đúng 1 link blocking=render", () => {
    embed([config({ scope: "TOGGLE" })]);
    run();
    expect(document.getElementById(SEASON_CSS_LINK_ID)).toBeNull();
    for (const scope of ["SITE", "SITE_FX"] as const) {
      document.body.innerHTML = "";
      embed([config({ scope })]);
      run();
      run();
      const links = document.querySelectorAll(`link#${SEASON_CSS_LINK_ID}`);
      expect(links).toHaveLength(1);
      expect(links[0].getAttribute("rel")).toBe("stylesheet");
      expect(links[0].getAttribute("blocking")).toBe("render");
      expect(links[0].getAttribute("href")).toMatch(/^\/themes\/noel\.css\?v=.+/);
      document.getElementById(SEASON_CSS_LINK_ID)?.remove();
    }
  });

  it("TC-349 JSON hỏng, preview hỏng, storage ném lỗi, mã lạ: dùng mặc định, không ném", () => {
    embed("{not json");
    sessionStorage.setItem(SEASON_PREVIEW_KEY, "{oops");
    expect(run).not.toThrow();
    expect(html.getAttribute("data-season")).toBe("noel");
    expect(html.getAttribute("data-season-scope")).toBe("toggle");

    document.body.innerHTML = "";
    html.removeAttribute("data-season");
    embed([config({ id: "tet-cu" as "noel" })]);
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(run).not.toThrow();
    expect(html.getAttribute("data-season-scope")).toBe("toggle");
  });

  it("TC-350 xem trước thắng cấu hình thật", () => {
    vi.setSystemTime(new Date("2027-03-15T05:00:00Z"));
    embed([config({ mode: "OFF" })]);
    sessionStorage.setItem(SEASON_PREVIEW_KEY, JSON.stringify({ id: "noel", scope: "SITE_FX" }));
    run();
    expect(html.getAttribute("data-season")).toBe("noel");
    expect(html.getAttribute("data-season-scope")).toBe("site_fx");
    expect(html.hasAttribute("data-season-preview")).toBe(true);
  });

  it("TC-351 là chuỗi cố định, không chứa dữ liệu người dùng", () => {
    expect(typeof SEASON_INIT_SCRIPT).toBe("string");
    expect(SEASON_INIT_SCRIPT).not.toMatch(/<\/script/i);
  });
});
