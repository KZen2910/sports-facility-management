import { describe, expect, it } from "vitest";
import {
  CONFETTI_SEEN_PREFIX,
  DEFAULT_SEASONS,
  SCOPE_ATTR,
  SEASON_MAX_DAYS,
  SNOW_MAX,
  SNOW_MOBILE_QUERY,
  TET_TABLE_EXHAUSTED,
  activeSeason,
  confettiKey,
  formatMonthDay,
  inWindow,
  isValidMonthDay,
  overlapDays,
  parseSeasonConfig,
  resolveSeason,
  sanitizeSeasons,
  seasonArea,
  seasonLength,
  shouldFireConfetti,
  themeStatus,
  vnMonthDay,
  type SeasonConfig,
} from "./seasonal-theme";

const cfg = (over: Partial<SeasonConfig> = {}): SeasonConfig => ({
  id: "noel",
  mode: "AUTO",
  scope: "TOGGLE",
  start: { month: 12, day: 1 },
  end: { month: 1, day: 6 },
  priority: 1,
  ...over,
});

describe("vnMonthDay", () => {
  it("đổi ngày theo giờ Việt Nam (UTC+7), không theo múi giờ máy", () => {
    expect(vnMonthDay(new Date("2026-11-30T17:00:00Z"))).toEqual({ month: 12, day: 1 });
    expect(vnMonthDay(new Date("2026-11-30T16:59:59Z"))).toEqual({ month: 11, day: 30 });
  });
});

describe("inWindow", () => {
  const sameYear = { start: { month: 4, day: 10 }, end: { month: 4, day: 20 } };
  it.each([
    [{ month: 4, day: 10 }, true],
    [{ month: 4, day: 20 }, true],
    [{ month: 4, day: 9 }, false],
    [{ month: 4, day: 21 }, false],
  ])("trong năm: %j → %s", (today, expected) => {
    expect(inWindow(today, sameYear)).toBe(expected);
  });
});

// TC-327, TC-328, TC-453
describe("activeSeason (mặc định Noel 1/12 → 6/1, giờ VN)", () => {
  it.each([
    ["2026-11-30T16:59:59Z", null],
    ["2026-11-30T17:00:00Z", "noel"],
    ["2026-12-25T05:00:00Z", "noel"],
    ["2027-01-01T00:00:00Z", "noel"],
    ["2027-01-06T16:59:59Z", "noel"],
    ["2027-01-06T17:00:00Z", null],
    ["2027-06-15T05:00:00Z", null],
  ])("TC-327/328 %s → %s", (iso, expected) => {
    expect(activeSeason(new Date(iso))).toBe(expected);
  });

  it("TC-453 năm nhuận: 01/02–28/02 hiện đến hết 28/02, không hiện 29/02", () => {
    const feb = [cfg({ start: { month: 2, day: 1 }, end: { month: 2, day: 28 } })];
    expect(activeSeason(new Date("2028-02-28T16:59:00Z"), feb)).toBe("noel"); // 28/02 23:59 VN
    expect(activeSeason(new Date("2028-02-28T17:00:00Z"), feb)).toBeNull(); // 29/02 00:00 VN
    expect(activeSeason(new Date("2028-02-29T17:00:00Z"), feb)).toBeNull(); // 01/03
    const wide = [cfg({ start: { month: 2, day: 15 }, end: { month: 3, day: 10 } })];
    expect(activeSeason(new Date("2028-02-29T05:00:00Z"), wide)).toBe("noel");
  });
});

describe("resolveSeason", () => {
  it("TC-329 khoảng vắt năm và khoảng thường", () => {
    const wrap = [cfg({ start: { month: 12, day: 15 }, end: { month: 1, day: 6 } })];
    const at = (m: string, d: string) => new Date(`2026-${m}-${d}T05:00:00Z`);
    expect(resolveSeason(at("12", "14"), wrap)).toBeNull();
    expect(resolveSeason(at("12", "15"), wrap)).not.toBeNull();
    expect(resolveSeason(at("12", "31"), wrap)).not.toBeNull();
    expect(resolveSeason(new Date("2027-01-06T05:00:00Z"), wrap)).not.toBeNull();
    expect(resolveSeason(new Date("2027-01-07T05:00:00Z"), wrap)).toBeNull();
    const mar = [cfg({ start: { month: 3, day: 1 }, end: { month: 3, day: 10 } })];
    expect(resolveSeason(at("02", "28"), mar)).toBeNull();
    expect(resolveSeason(at("03", "01"), mar)).not.toBeNull();
    expect(resolveSeason(at("03", "10"), mar)).not.toBeNull();
    expect(resolveSeason(at("03", "11"), mar)).toBeNull();
  });

  it("TC-330 khoảng 1 ngày", () => {
    const one = [cfg({ start: { month: 12, day: 24 }, end: { month: 12, day: 24 } })];
    expect(resolveSeason(new Date("2026-12-23T16:59:00Z"), one)).toBeNull(); // 23/12 23:59
    expect(resolveSeason(new Date("2026-12-23T17:00:00Z"), one)).not.toBeNull();
    expect(resolveSeason(new Date("2026-12-24T16:59:00Z"), one)).not.toBeNull();
    expect(resolveSeason(new Date("2026-12-24T17:00:00Z"), one)).toBeNull();
  });

  it("TC-331 ON ngoài khoảng hiện, OFF trong khoảng không hiện", () => {
    const march = new Date("2027-03-15T05:00:00Z");
    const xmas = new Date("2026-12-24T05:00:00Z");
    expect(resolveSeason(march, [cfg({ mode: "ON" })])).not.toBeNull();
    expect(resolveSeason(xmas, [cfg({ mode: "OFF" })])).toBeNull();
    expect(resolveSeason(march, [cfg()])).toBeNull();
  });

  it("TC-332 ON thắng AUTO; cùng chế độ thì priority nhỏ thắng; chỉ trả 1", () => {
    const now = new Date("2026-12-24T05:00:00Z");
    const a = { ...cfg({ priority: 1 }) };
    const b = { ...cfg({ priority: 2 }) } as SeasonConfig;
    expect(resolveSeason(now, [b, a])?.priority).toBe(1);
    expect(resolveSeason(now, [a, { ...b, mode: "ON" }])?.priority).toBe(2);
    expect(
      resolveSeason(now, [
        { ...b, mode: "ON" },
        { ...a, mode: "ON" },
      ])?.priority,
    ).toBe(1);
  });
});

describe("sanitizeSeasons", () => {
  it("TC-333 bỏ phần tử sai; không còn gì thì dùng mặc định", () => {
    const good = cfg({ scope: "SITE_FX" });
    expect(
      sanitizeSeasons([
        { ...good, id: "tet-cu" },
        { ...good, id: "Noel" },
        { ...good, id: "" },
        { ...good, scope: "MEGA" },
        { ...good, start: { month: 2, day: 31 } },
        good,
      ]),
    ).toEqual([good, ...DEFAULT_SEASONS.filter((c) => c.id === "tet")]);
    expect(sanitizeSeasons([{ ...good, scope: "MEGA" }])).toEqual([...DEFAULT_SEASONS]);
    expect(sanitizeSeasons("x")).toEqual([...DEFAULT_SEASONS]);
    expect(sanitizeSeasons(null)).toEqual([...DEFAULT_SEASONS]);
  });

  it("TC-334 mặc định Noel AUTO TOGGLE 01/12 → 06/01 ưu tiên 1; Tết AUTO TOGGLE âm lịch ưu tiên 0", () => {
    expect(DEFAULT_SEASONS).toEqual([
      { id: "tet", mode: "AUTO", scope: "TOGGLE", priority: 0, calendar: "LUNAR" },
      {
        id: "noel",
        mode: "AUTO",
        scope: "TOGGLE",
        start: { month: 12, day: 1 },
        end: { month: 1, day: 6 },
        priority: 1,
      },
    ]);
  });
});

describe("themeStatus", () => {
  const at = (iso: string) => new Date(iso);
  it("TC-335", () => {
    expect(themeStatus(cfg(), at("2026-12-11T05:00:00Z"))).toBe(
      "Đang hiện từ 01/12 đến 06/01 năm sau",
    );
    expect(
      themeStatus(
        cfg({ start: { month: 12, day: 1 }, end: { month: 12, day: 31 } }),
        at("2026-12-11T05:00:00Z"),
      ),
    ).toBe("Đang hiện từ 01/12 đến 31/12");
    expect(themeStatus(cfg(), at("2027-03-15T05:00:00Z"))).toBe("Chưa tới mùa, bắt đầu 01/12");
    expect(themeStatus(cfg({ mode: "OFF" }))).toBe("Đang tắt");
    expect(themeStatus(cfg({ mode: "ON" }))).toMatch(/^Luôn bật/);
  });
});

describe("overlapDays", () => {
  const tet = (s: [number, number], e: [number, number]) => ({
    mode: "AUTO" as const,
    start: { month: s[1], day: s[0] },
    end: { month: e[1], day: e[0] },
  });
  it("TC-336", () => {
    expect(overlapDays(cfg(), tet([25, 1], [30, 1]))).toBeNull();
    expect(overlapDays(cfg(), tet([1, 1], [10, 1]))).toEqual({
      start: { month: 1, day: 1 },
      end: { month: 1, day: 6 },
    });
    expect(overlapDays(cfg({ mode: "ON" }), tet([25, 1], [30, 1]))).toEqual({
      start: { month: 1, day: 25 },
      end: { month: 1, day: 30 },
    });
    expect(overlapDays(cfg({ mode: "OFF" }), tet([1, 1], [10, 1]))).toBeNull();
  });
});

describe("seasonArea", () => {
  it("TC-337", () => {
    for (const p of ["/", "/venues/x", "/booking/new", "/login", "/account/bookings"])
      expect(seasonArea(p)).toBe("public");
    for (const p of ["/admin", "/admin/settings", "/staff", "/staff/tasks"])
      expect(seasonArea(p)).toBe("back");
    expect(seasonArea("/administrator")).toBe("public");
    expect(seasonArea("/staffing")).toBe("public");
  });
});

describe("hằng số và kiểm ngày", () => {
  it("TC-338 tuyết", () => {
    expect(SNOW_MAX).toEqual({ desktop: 50, mobile: 25 });
    expect(SNOW_MOBILE_QUERY).toBe("(max-width: 640px)");
    expect(SCOPE_ATTR).toEqual({ TOGGLE: "toggle", SITE: "site", SITE_FX: "site_fx" });
  });

  it("ngày hợp lệ và độ dài khoảng", () => {
    expect(isValidMonthDay({ month: 2, day: 31 })).toBe(false);
    expect(isValidMonthDay({ month: 2, day: 29 })).toBe(false);
    expect(isValidMonthDay({ month: 12, day: 0 })).toBe(false);
    expect(isValidMonthDay({ month: 13, day: 1 })).toBe(false);
    expect(isValidMonthDay({ month: 1, day: 1.5 })).toBe(false);
    expect(isValidMonthDay({ month: 12, day: 31 })).toBe(true);
    expect(seasonLength({ month: 12, day: 15 }, { month: 1, day: 6 })).toBe(23);
    expect(seasonLength({ month: 12, day: 1 }, { month: 1, day: 31 })).toBe(SEASON_MAX_DAYS);
    expect(seasonLength({ month: 12, day: 1 }, { month: 2, day: 1 })).toBe(63);
    expect(seasonLength({ month: 1, day: 1 }, { month: 1, day: 1 })).toBe(1);
    expect(formatMonthDay({ month: 1, day: 6 })).toBe("06/01");
  });
});

describe("shouldFireConfetti (TC-385)", () => {
  const memory = () => {
    const map = new Map<string, string>();
    return {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => void map.set(k, v),
    };
  };
  it("mỗi khoá một lần", () => {
    const s = memory();
    const k = confettiKey("booking", 101);
    expect(k).toBe(`${CONFETTI_SEEN_PREFIX}booking:101`);
    expect(shouldFireConfetti(s, k)).toBe(true);
    expect(shouldFireConfetti(s, k)).toBe(false);
    expect(shouldFireConfetti(s, confettiKey("booking", 102))).toBe(true);
    expect(shouldFireConfetti(s, confettiKey("series", 7))).toBe(true);
    expect(shouldFireConfetti(s, confettiKey("series", 7))).toBe(false);
  });
  it("storage ném lỗi thì không bắn", () => {
    const boom = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => undefined,
    };
    expect(shouldFireConfetti(boom, "k")).toBe(false);
    const boomSet = {
      getItem: () => null,
      setItem: () => {
        throw new Error("quota");
      },
    };
    expect(shouldFireConfetti(boomSet, "k")).toBe(false);
  });
});

// ---------------------------------------------------------------------------------------------
// Tết (tet-theme PR1): chủ đề âm lịch trong cùng cơ chế
describe("chủ đề Tết (âm lịch)", () => {
  const vnAt = (iso: string) => new Date(`${iso}+07:00`);
  const tet = (over: Partial<SeasonConfig> = {}): SeasonConfig =>
    ({
      id: "tet",
      mode: "AUTO",
      scope: "SITE",
      priority: 0,
      calendar: "LUNAR",
      ...over,
    }) as SeasonConfig;
  const noelCfg = (over: Partial<SeasonConfig> = {}) => cfg({ scope: "SITE", ...over });

  it("TC-1531 AUTO: biên 30/01/2027 00:00 → 12/02/2027 23:59 giờ VN, cả khi so bằng mốc UTC", () => {
    const shows = (d: Date) => resolveSeason(d, [tet()])?.id ?? null;
    expect(shows(vnAt("2027-01-29T23:59:59"))).toBeNull();
    expect(shows(vnAt("2027-01-30T00:00:00"))).toBe("tet");
    expect(shows(vnAt("2027-02-12T23:59:59"))).toBe("tet");
    expect(shows(vnAt("2027-02-13T00:00:00"))).toBeNull();
    expect(shows(new Date("2027-01-29T16:59:59Z"))).toBeNull();
    expect(shows(new Date("2027-01-29T17:00:00Z"))).toBe("tet");
  });

  it("TC-1533 Tết thắng Noel khi trùng (priority 0 < 1); Noel ON thắng Tết AUTO; cùng ON thì Tết", () => {
    const d = vnAt("2027-01-31T10:00:00");
    const noel = noelCfg({ end: { month: 1, day: 31 } });
    expect(resolveSeason(d, [noel, tet()])?.id).toBe("tet");
    expect(resolveSeason(d, [tet(), noel])?.id).toBe("tet");
    expect(resolveSeason(d, [noelCfg({ mode: "ON" }), tet()])?.id).toBe("noel");
    expect(resolveSeason(d, [noelCfg({ mode: "ON" }), tet({ mode: "ON" })])?.id).toBe("tet");
    // Hết trùng: ngày 05/02 chỉ còn Tết (Noel hết 31/01)
    expect(resolveSeason(vnAt("2027-02-05T10:00:00"), [noel, tet()])?.id).toBe("tet");
  });

  it("TC-1534 sau mùng 7 năm cuối bảng: AUTO ngoài mùa, ON vẫn hiện, trạng thái báo thiếu bảng", () => {
    const d = vnAt("2036-02-05T10:00:00");
    expect(resolveSeason(d, [tet()])).toBeNull();
    expect(resolveSeason(d, [tet({ mode: "ON" })])?.id).toBe("tet");
    expect(themeStatus(tet(), d)).toBe(TET_TABLE_EXHAUSTED);
    expect(TET_TABLE_EXHAUSTED).toContain("Cần cập nhật bảng ngày Tết");
    expect(themeStatus(tet({ mode: "ON" }), d)).toBe("Luôn bật, không theo ngày");
  });

  it("TC-1535 themeStatus Tết", () => {
    expect(themeStatus(tet(), vnAt("2026-12-18T09:00:00"))).toBe(
      "Chưa tới mùa, bắt đầu 30/01/2027",
    );
    expect(themeStatus(tet(), vnAt("2027-02-05T09:00:00"))).toBe(
      "Đang hiện từ 30/01/2027 đến 12/02/2027",
    );
    expect(themeStatus(tet({ mode: "OFF" }), vnAt("2027-02-05T09:00:00"))).toBe("Đang tắt");
    expect(themeStatus(tet({ mode: "ON" }), vnAt("2027-02-05T09:00:00"))).toBe(
      "Luôn bật, không theo ngày",
    );
  });

  it("TC-1536 overlapDays: Noel kéo tới 31/01 trùng Tết 30/01–31/01; Noel mặc định không trùng", () => {
    const now = vnAt("2026-12-18T09:00:00");
    expect(overlapDays(noelCfg({ end: { month: 1, day: 31 } }), tet(), now)).toEqual({
      start: { month: 1, day: 30 },
      end: { month: 1, day: 31 },
    });
    expect(overlapDays(noelCfg(), tet(), now)).toBeNull();
    expect(
      overlapDays(noelCfg({ mode: "OFF", end: { month: 1, day: 31 } }), tet(), now),
    ).toBeNull();
    // Bảng đã hết: không có khoảng Tết nên không trùng
    expect(
      overlapDays(noelCfg({ end: { month: 1, day: 31 } }), tet(), vnAt("2037-01-01T00:00:00")),
    ).toBeNull();
  });

  it("TC-1537 parse / sanitize: Tết không cần ngày, ngày lạ bị bỏ qua; thiếu tet thì điền mặc định theo từng mã", () => {
    const parsed = parseSeasonConfig({
      id: "tet",
      mode: "ON",
      scope: "SITE_FX",
      priority: 0,
      calendar: "LUNAR",
      start: { month: 99, day: 1 },
    });
    expect(parsed).toEqual({
      id: "tet",
      mode: "ON",
      scope: "SITE_FX",
      priority: 0,
      calendar: "LUNAR",
    });
    expect(parseSeasonConfig({ id: "tet", mode: "ON", scope: "ALL", priority: 0 })).toBeNull();
    expect(parseSeasonConfig({ id: "noel", mode: "ON", scope: "SITE", priority: 1 })).toBeNull();
    const noelOnly = sanitizeSeasons([cfg({ mode: "OFF" })]);
    expect(noelOnly.map((c) => c.id).sort()).toEqual(["noel", "tet"]);
    expect(noelOnly.find((c) => c.id === "tet")).toEqual(
      DEFAULT_SEASONS.find((c) => c.id === "tet"),
    );
    expect(noelOnly.find((c) => c.id === "noel")?.mode).toBe("OFF");
    const tetOnly = sanitizeSeasons([tet({ scope: "SITE_FX" })]);
    expect(tetOnly.find((c) => c.id === "noel")).toEqual(
      DEFAULT_SEASONS.find((c) => c.id === "noel"),
    );
    expect(tetOnly.find((c) => c.id === "tet")?.scope).toBe("SITE_FX");
  });
});
