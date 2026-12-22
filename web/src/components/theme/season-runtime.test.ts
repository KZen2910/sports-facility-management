// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  SEASON_CONFIG_ELEMENT_ID,
  SEASON_CSS_LINK_ID,
  SEASON_PREVIEW_KEY,
} from "@/lib/season-keys";
import type { SeasonConfig } from "@/lib/seasonal-theme";
import {
  applySavedConfig,
  applySeason,
  readEmbeddedSeasons,
  readPreview,
  startPreview,
  stopPreview,
} from "./season-runtime";

const html = document.documentElement;
const config = (over: Partial<SeasonConfig> = {}): SeasonConfig => ({
  id: "noel",
  mode: "AUTO",
  scope: "TOGGLE",
  start: { month: 12, day: 1 },
  end: { month: 1, day: 6 },
  priority: 1,
  ...over,
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-03-15T05:00:00Z")); // ngoài mùa
  for (const a of [...html.attributes])
    if (a.name.startsWith("data-season")) html.removeAttribute(a.name);
  document.body.innerHTML = `<script type="application/json" id="${SEASON_CONFIG_ELEMENT_ID}">${JSON.stringify([config()])}</script>`;
  document.getElementById(SEASON_CSS_LINK_ID)?.remove();
  document.querySelectorAll('link[id^="sfc-season-css-"]').forEach((l) => l.remove());
  sessionStorage.clear();
});
afterEach(() => vi.useRealTimers());

describe("season-runtime", () => {
  it("TC-403 startPreview ngoài mùa gắn thuộc tính, ghi sessionStorage, không gọi API; stopPreview gỡ", () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    startPreview("noel", "SITE_FX");
    expect(html.getAttribute("data-season")).toBe("noel");
    expect(html.getAttribute("data-season-scope")).toBe("site_fx");
    expect(html.hasAttribute("data-season-preview")).toBe(true);
    expect(readPreview()).toEqual({ id: "noel", scope: "SITE_FX" });
    expect(sessionStorage.getItem(SEASON_PREVIEW_KEY)).not.toBeNull();
    expect(document.querySelectorAll(`#${SEASON_CSS_LINK_ID}`)).toHaveLength(1);
    expect(fetchSpy).not.toHaveBeenCalled();
    stopPreview();
    expect(html.hasAttribute("data-season")).toBe(false);
    expect(html.hasAttribute("data-season-preview")).toBe(false);
    expect(sessionStorage.getItem(SEASON_PREVIEW_KEY)).toBeNull();
    vi.unstubAllGlobals();
  });

  it("đổi mức khi đang xem trước cập nhật ngay; về TOGGLE không thêm link", () => {
    startPreview("noel", "SITE");
    expect(html.getAttribute("data-season-scope")).toBe("site");
    startPreview("noel", "TOGGLE");
    expect(html.getAttribute("data-season-scope")).toBe("toggle");
  });

  it("stopPreview trong mùa trả về theo cấu hình thật", () => {
    vi.setSystemTime(new Date("2026-12-24T05:00:00Z"));
    applySeason();
    expect(html.getAttribute("data-season")).toBe("noel");
    startPreview("noel", "SITE_FX");
    stopPreview();
    expect(html.getAttribute("data-season-scope")).toBe("toggle");
    expect(html.hasAttribute("data-season-preview")).toBe(false);
  });

  it("TC-414 applySavedConfig áp ngay cho tab hiện tại và cập nhật JSON nhúng", () => {
    applySavedConfig(config({ mode: "ON", scope: "SITE" }));
    expect(html.getAttribute("data-season")).toBe("noel");
    expect(html.getAttribute("data-season-scope")).toBe("site");
    expect(readEmbeddedSeasons().find((c) => c.id === "noel")).toMatchObject({
      mode: "ON",
      scope: "SITE",
    });
    applySavedConfig(config({ mode: "OFF" }));
    expect(html.hasAttribute("data-season")).toBe(false);
  });

  it("preview hỏng / sessionStorage lỗi → không xem trước, không ném", () => {
    sessionStorage.setItem(SEASON_PREVIEW_KEY, "{oops");
    expect(readPreview()).toBeNull();
    expect(() => applySeason()).not.toThrow();
  });
});

describe("season-runtime: Tết (tet-theme FE-4)", () => {
  const linkHref = () => document.getElementById(SEASON_CSS_LINK_ID)?.getAttribute("href");

  it("TC-1539 xem trước Tết lúc 18/12/2026 (mùa Noel): data-season=tet, mức, con giáp dinh-mui; gỡ khi tắt", () => {
    vi.setSystemTime(new Date("2026-12-18T02:00:00Z"));
    startPreview("tet", "SITE_FX");
    expect(html.getAttribute("data-season")).toBe("tet");
    expect(html.getAttribute("data-season-scope")).toBe("site_fx");
    expect(html.getAttribute("data-season-zodiac")).toBe("dinh-mui");
    expect(html.hasAttribute("data-season-preview")).toBe(true);
    stopPreview();
    expect(html.hasAttribute("data-season-zodiac")).toBe(false);
  });

  it("TC-1540 trong mùa Noel (noel.css đã có): xem trước Tết đổi href sang tet.css, vẫn đúng 1 link; tắt xem trước trả về noel.css", () => {
    vi.setSystemTime(new Date("2026-12-24T05:00:00Z"));
    document.body.innerHTML = `<script type="application/json" id="${SEASON_CONFIG_ELEMENT_ID}">${JSON.stringify([config({ scope: "SITE_FX" })])}</script>`;
    applySeason();
    expect(linkHref()).toMatch(/^\/themes\/noel\.css/);
    startPreview("tet", "SITE");
    expect(document.querySelectorAll(`#${SEASON_CSS_LINK_ID}`)).toHaveLength(1);
    expect(linkHref()).toMatch(/^\/themes\/tet\.css/);
    stopPreview();
    expect(linkHref()).toMatch(/^\/themes\/noel\.css/);
  });

  it("TC-1595 xem trước Tết SITE tạo link phụ tet-plus; chuyển sang Noel thì gỡ; TOGGLE không tạo", () => {
    const extra = () => document.querySelectorAll('link[id^="sfc-season-css-"]');
    startPreview("tet", "SITE");
    expect(extra()).toHaveLength(1);
    expect(extra()[0].getAttribute("href")).toMatch(/^\/themes\/tet-plus\.css\?v=.+/);
    expect(extra()[0].getAttribute("blocking")).toBe("render");
    startPreview("tet", "SITE_FX");
    expect(extra()).toHaveLength(1);
    startPreview("noel", "SITE");
    expect(extra()).toHaveLength(0);
    // Tết SITE -> Tết TOGGLE: link phụ ĐÃ tải thì giữ (design 4.2): gỡ ra không có lợi, còn luật trong file
    // không áp vì `data-season-scope` không phải site / site_fx, nên không có request hình mới.
    startPreview("tet", "SITE");
    expect(extra()).toHaveLength(1);
    startPreview("tet", "TOGGLE");
    expect(extra()).toHaveLength(1);
    // Từ trạng thái sạch, xem trước TOGGLE không tạo link nào
    document.querySelectorAll('link[id^="sfc-season-css"]').forEach((l) => l.remove());
    startPreview("noel", "SITE");
    startPreview("tet", "TOGGLE");
    expect(extra()).toHaveLength(0);
  });

  it("mức TOGGLE không chèn link; năm không có bộ hình thì không gắn con giáp", () => {
    vi.setSystemTime(new Date("2028-01-25T05:00:00Z"));
    startPreview("tet", "TOGGLE");
    expect(document.getElementById(SEASON_CSS_LINK_ID)).toBeNull();
    expect(html.hasAttribute("data-season-zodiac")).toBe(false);
  });

  it("tự động trong mùa Tết 2027 gắn tet + con giáp; ngoài mùa không gắn gì", () => {
    vi.setSystemTime(new Date("2027-02-05T05:00:00Z"));
    applySeason();
    expect(html.getAttribute("data-season")).toBe("tet");
    expect(html.getAttribute("data-season-zodiac")).toBe("dinh-mui");
    vi.setSystemTime(new Date("2027-03-15T05:00:00Z"));
    applySeason();
    expect(html.hasAttribute("data-season")).toBe(false);
    expect(html.hasAttribute("data-season-zodiac")).toBe(false);
  });
});
