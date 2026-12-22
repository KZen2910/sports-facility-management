// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SEASON_INIT_SCRIPT, buildSeasonInitScript } from "./season-init";
import {
  SEASON_CONFIG_ELEMENT_ID,
  SEASON_CSS_LINK_ID,
  SEASON_EXTRA_CSS,
  SEASON_EXTRA_CSS_LINK_PREFIX,
  SEASON_PREVIEW_KEY,
} from "./season-keys";
import { parseSeasonConfig, resolveSeason, type SeasonConfig } from "./seasonal-theme";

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
  window.__sfcSeasonGuard?.();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-24T05:00:00Z"));
  for (const a of [...html.attributes])
    if (a.name.startsWith("data-season")) html.removeAttribute(a.name);
  document.body.innerHTML = "";
  document.getElementById(SEASON_CSS_LINK_ID)?.remove();
  document
    .querySelectorAll(`link[id^="${SEASON_EXTRA_CSS_LINK_PREFIX}"]`)
    .forEach((l) => l.remove());
  sessionStorage.clear();
  window.history.pushState({}, "", "/");
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("B-2: gác thuộc tính <html> khi React hydrate xoá sạch", () => {
  const wipe = () => {
    for (const a of [...html.attributes]) html.removeAttribute(a.name);
    html.setAttribute("lang", "vi");
  };
  afterEach(() => {
    window.__sfcSeasonGuard?.();
    html.classList.remove("dark");
    html.removeAttribute("style");
  });

  it("thuộc tính chủ đề, lớp dark và style được đặt lại ngay (trước lần vẽ) sau khi bị xoá", async () => {
    embed([config()]);
    html.classList.add("dark");
    html.setAttribute("style", "color-scheme: dark;");
    run();
    wipe();
    await Promise.resolve();
    expect(html.getAttribute("data-season")).toBe("noel");
    expect(html.getAttribute("data-season-scope")).toBe("site_fx");
    expect(html.getAttribute("data-season-area")).toBe("public");
    expect(html.classList.contains("dark")).toBe(true);
    expect(html.getAttribute("style")).toBe("color-scheme: dark;");
  });

  it("sau __sfcSeasonGuard() việc gỡ chủ đề hợp lệ không bị đặt lại", async () => {
    embed([config()]);
    run();
    window.__sfcSeasonGuard?.();
    html.removeAttribute("data-season");
    await Promise.resolve();
    expect(html.hasAttribute("data-season")).toBe(false);
  });

  it("không có chủ đề đang hiện thì không gác", () => {
    embed([config({ mode: "OFF" })]);
    run();
    expect(window.__sfcSeasonGuard).toBeUndefined();
  });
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

  it("TC-348 toggle không link; site / site_fx đúng 1 link chính blocking=render, link phụ đúng theo SEASON_EXTRA_CSS", () => {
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
      // Noel không có CSS phụ (ADR-0038)
      expect(document.querySelectorAll(`link[id^="${SEASON_EXTRA_CSS_LINK_PREFIX}"]`)).toHaveLength(
        SEASON_EXTRA_CSS.noel?.length ?? 0,
      );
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

// Review T-1: mọi giá trị ghép vào script đều qua safeJson; tên build chứa `</script>` không đóng được thẻ.
describe("SEASON_INIT_SCRIPT an toàn khi nhúng vào HTML", () => {
  it("mã build chứa </script> hoặc dấu nháy: không còn '<' thô, vẫn chạy được", () => {
    const evil = 'x</script><img src=x onerror=alert(1)>" ';
    const script = buildSeasonInitScript(evil);
    expect(script).not.toContain("</script>");
    expect(script).not.toContain("<img");
    expect(script).not.toContain(" ");
    embed([config()]);
    new Function(script)();
    const href = document.getElementById(SEASON_CSS_LINK_ID)?.getAttribute("href");
    expect(href).toBe(`/themes/noel.css?v=${encodeURIComponent(evil)}`);
  });

  it("chuỗi chính thức không chứa '<' ngoài các toán tử so sánh của logic", () => {
    expect(SEASON_INIT_SCRIPT).not.toMatch(/<\/?[a-z!]/i);
  });
});

// Hợp đồng parity: parseSeasonConfig (viết tay) và ok() trong script chấp nhận / bỏ cùng tập cấu hình.
describe("parity parseSeasonConfig và script <head>", () => {
  const cases: Array<[string, unknown]> = [
    ["hợp lệ", config()],
    ["mode lạ", config({ mode: "MAYBE" as never })],
    ["scope lạ", config({ scope: "ALL" as never })],
    ["id lạ", config({ id: "tet-cu" as never })],
    ["29/02", config({ start: { month: 2, day: 29 } })],
    ["tháng 13", config({ end: { month: 13, day: 1 } })],
    ["ngày thập phân", config({ start: { month: 12, day: 1.5 } })],
    ["priority thập phân", config({ priority: 1.5 })],
    ["priority chuỗi", { ...config(), priority: "1" }],
    ["thiếu start", { ...config(), start: undefined }],
    ["null", null],
  ];
  it.each(cases)("%s", (_name, value) => {
    const accepted = parseSeasonConfig(value) !== null;
    embed([value, config({ id: "noel", mode: "OFF", priority: 9 })]);
    new Function(SEASON_INIT_SCRIPT)();
    // Phần tử thứ hai (OFF) luôn hợp lệ nên không rơi về DEF; nếu phần tử đầu hợp lệ thì chủ đề hiện.
    expect(html.hasAttribute("data-season")).toBe(accepted);
  });
});

// Tết (tet-theme FE-3): script <head> tính khoảng âm lịch từ bảng rút gọn, gắn data-season-zodiac
describe("SEASON_INIT_SCRIPT chủ đề Tết", () => {
  const tet = (over: Record<string, unknown> = {}) => ({
    id: "tet",
    mode: "AUTO",
    scope: "SITE",
    priority: 0,
    calendar: "LUNAR",
    ...over,
  });
  const at = (iso: string) => vi.setSystemTime(new Date(`${iso}+07:00`));
  const resolved = (iso: string, items: unknown[] = [tet()]) => {
    for (const a of [...html.attributes])
      if (a.name.startsWith("data-season")) html.removeAttribute(a.name);
    document.body.innerHTML = "";
    at(iso);
    embed(items);
    run();
    return html.getAttribute("data-season");
  };

  it("TC-1531 / TC-1532 biên 4 mốc: parity với hàm thuần, với mọi TZ", () => {
    const sample = [
      ["2027-01-29T23:59:59", null],
      ["2027-01-30T00:00:00", "tet"],
      ["2027-02-12T23:59:59", "tet"],
      ["2027-02-13T00:00:00", null],
    ] as const;
    for (const [iso, expected] of sample) {
      expect(resolved(iso), iso).toBe(expected);
      expect(resolveSeason(new Date(`${iso}+07:00`), [tet() as never])?.id ?? null).toBe(expected);
    }
  });

  it("TC-1532 không phụ thuộc múi giờ máy (script chỉ dùng UTC + 7 giờ)", () => {
    // Date.now() là UTC; lệch TZ máy không đổi kết quả. Kiểm bằng mốc UTC sát biên.
    for (const [utc, expected] of [
      ["2027-01-29T16:59:59Z", null],
      ["2027-01-29T17:00:00Z", "tet"],
    ] as const) {
      for (const a of [...html.attributes])
        if (a.name.startsWith("data-season")) html.removeAttribute(a.name);
      document.body.innerHTML = "";
      vi.setSystemTime(new Date(utc));
      embed([tet()]);
      run();
      expect(html.getAttribute("data-season")).toBe(expected);
    }
  });

  it("TC-1530 con giáp: Tết 2027 (kể cả trước Tết) có dinh-mui; năm khác / ngoài bảng thì không; Noel không có", () => {
    resolved("2027-02-05T10:00:00");
    expect(html.getAttribute("data-season-zodiac")).toBe("dinh-mui");
    resolved("2026-12-18T10:00:00", [tet({ mode: "ON" })]);
    expect(html.getAttribute("data-season-zodiac")).toBe("dinh-mui");
    resolved("2028-01-25T10:00:00");
    expect(html.getAttribute("data-season")).toBe("tet");
    expect(html.hasAttribute("data-season-zodiac")).toBe(false);
    resolved("2037-03-01T10:00:00", [tet({ mode: "ON" })]);
    expect(html.hasAttribute("data-season-zodiac")).toBe(false);
    resolved("2026-12-24T10:00:00", [config()]);
    expect(html.getAttribute("data-season")).toBe("noel");
    expect(html.hasAttribute("data-season-zodiac")).toBe(false);
  });

  it("TC-1537 / TC-1538 thiếu tet hoặc JSON hỏng: điền mặc định Tết theo bảng, không ném lỗi", () => {
    expect(resolved("2027-02-05T10:00:00", [config()])).toBe("tet");
    expect(html.getAttribute("data-season-scope")).toBe("toggle");
    for (const a of [...html.attributes])
      if (a.name.startsWith("data-season")) html.removeAttribute(a.name);
    document.body.innerHTML = "";
    embed("{not json");
    expect(run).not.toThrow();
    expect(html.getAttribute("data-season")).toBe("tet");
    // Tết có ngày lạ vẫn hợp lệ (ngày bị bỏ qua); scope lạ thì bỏ rồi dùng mặc định
    expect(resolved("2027-02-05T10:00:00", [tet({ start: { month: 99, day: 1 } })])).toBe("tet");
    expect(resolved("2027-02-05T10:00:00", [tet({ scope: "ALL" })])).toBe("tet");
    expect(html.getAttribute("data-season-scope")).toBe("toggle");
  });

  it("Tết ưu tiên hơn Noel khi trùng; Noel ON thắng Tết AUTO", () => {
    const noel = config({ end: { month: 1, day: 31 }, scope: "SITE" });
    expect(resolved("2027-01-31T10:00:00", [noel, tet()])).toBe("tet");
    expect(resolved("2027-01-31T10:00:00", [config({ mode: "ON" }), tet()])).toBe("noel");
  });

  it("TC-1530 bảng rút gọn nhúng trong script ≤ 1 KB, link CSS trỏ /themes/tet.css", () => {
    const table = SEASON_INIT_SCRIPT.match(/TW=(\[\[[^\]]*\](?:,\[[^\]]*\])*\])/)?.[1] ?? "";
    expect(table.length).toBeGreaterThan(50);
    expect(table.length).toBeLessThanOrEqual(1024);
    resolved("2027-02-05T10:00:00", [tet({ scope: "SITE_FX" })]);
    expect(document.getElementById(SEASON_CSS_LINK_ID)?.getAttribute("href")).toMatch(
      /^\/themes\/tet\.css\?v=.+/,
    );
  });

  it("TC-1595 ADR-0038 Tết SITE / SITE_FX: 2 link (tet.css, tet-plus.css) đều blocking=render, chạy hai lần vẫn 2; TOGGLE không link nào", () => {
    for (const scope of ["SITE", "SITE_FX"]) {
      document.getElementById(SEASON_CSS_LINK_ID)?.remove();
      document
        .querySelectorAll(`link[id^="${SEASON_EXTRA_CSS_LINK_PREFIX}"]`)
        .forEach((l) => l.remove());
      resolved("2027-02-05T10:00:00", [tet({ scope })]);
      run();
      const plus = document.querySelectorAll(`link#${SEASON_EXTRA_CSS_LINK_PREFIX}tet-plus`);
      expect(plus).toHaveLength(1);
      expect(plus[0].getAttribute("rel")).toBe("stylesheet");
      expect(plus[0].getAttribute("blocking")).toBe("render");
      expect(plus[0].getAttribute("href")).toMatch(/^\/themes\/tet-plus\.css\?v=.+/);
      expect(document.querySelectorAll("head link[rel=stylesheet]")).toHaveLength(2);
    }
    document.getElementById(SEASON_CSS_LINK_ID)?.remove();
    document
      .querySelectorAll(`link[id^="${SEASON_EXTRA_CSS_LINK_PREFIX}"]`)
      .forEach((l) => l.remove());
    resolved("2027-02-05T10:00:00", [tet({ scope: "TOGGLE" })]);
    expect(document.querySelectorAll("head link[rel=stylesheet]")).toHaveLength(0);
    resolved("2027-03-15T10:00:00", [tet()]);
    expect(document.querySelectorAll("head link[rel=stylesheet]")).toHaveLength(0);
  });
});
