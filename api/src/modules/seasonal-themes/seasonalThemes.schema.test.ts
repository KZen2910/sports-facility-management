import { describe, expect, it } from "vitest";
import {
  themeIdParamSchema,
  updateLunarThemeSchema,
  updateSeasonalThemeSchema,
} from "./seasonal-themes.schema";

const base = {
  mode: "AUTO",
  scope: "SITE",
  start: { month: 12, day: 1 },
  end: { month: 1, day: 10 },
  version: 0,
};

const fail = (input: unknown) => {
  const r = updateSeasonalThemeSchema.safeParse(input);
  expect(r.success).toBe(false);
  return r.success
    ? []
    : r.error.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
};

describe("updateSeasonalThemeSchema (TC-317)", () => {
  it("nhận body hợp lệ, cả 3 mức", () => {
    for (const scope of ["TOGGLE", "SITE", "SITE_FX"]) {
      expect(updateSeasonalThemeSchema.safeParse({ ...base, scope }).success).toBe(true);
    }
  });

  it("scope sai → 'Mức độ không hợp lệ'", () => {
    for (const scope of ["site_fx", "FX", "", null, 2, "OFF", undefined]) {
      expect(fail({ ...base, scope })).toEqual([{ path: "scope", message: "Mức độ không hợp lệ" }]);
    }
  });

  it("mode sai → 'Chế độ không hợp lệ'", () => {
    for (const mode of ["auto", "OFF ", "", null, "DISABLED"]) {
      expect(fail({ ...base, mode })).toEqual([{ path: "mode", message: "Chế độ không hợp lệ" }]);
    }
  });

  it("ngày không có thật → 'Ngày không hợp lệ' gắn đúng trường", () => {
    for (const [m, d] of [
      [2, 31],
      [2, 29],
      [12, 0],
      [13, 1],
      [4, 31],
    ] as const) {
      const issues = fail({ ...base, end: { month: m, day: d } });
      expect(issues.length).toBeGreaterThan(0);
      for (const i of issues) {
        expect(i.path.startsWith("end")).toBe(true);
        expect(i.message).toBe("Ngày không hợp lệ");
      }
      const s = fail({ ...base, start: { month: m, day: d } });
      for (const i of s) expect(i.path.startsWith("start")).toBe(true);
    }
  });

  it("khoảng quá 62 ngày → lỗi ở end, kiểm cả khi ON / OFF", () => {
    for (const mode of ["AUTO", "ON", "OFF"]) {
      expect(
        fail({ ...base, mode, end: { month: 2, day: 1 }, start: { month: 12, day: 1 } }),
      ).toEqual([{ path: "end", message: "Khoảng hiện chủ đề tối đa 62 ngày" }]);
    }
    expect(fail({ ...base, start: { month: 12, day: 1 }, end: { month: 11, day: 30 } })).toEqual([
      { path: "end", message: "Khoảng hiện chủ đề tối đa 62 ngày" },
    ]);
  });

  it("biên khoảng: 62, 23 (vắt năm), 1 ngày hợp lệ", () => {
    const ok = (start: object, end: object) =>
      updateSeasonalThemeSchema.safeParse({ ...base, start, end }).success;
    expect(ok({ month: 12, day: 1 }, { month: 1, day: 31 })).toBe(true);
    expect(ok({ month: 12, day: 15 }, { month: 1, day: 6 })).toBe(true);
    expect(ok({ month: 3, day: 1 }, { month: 3, day: 1 })).toBe(true);
  });

  it("version, kiểu ngày và trường lạ bị từ chối", () => {
    const { version: _v, ...noVersion } = base;
    fail(noVersion);
    for (const version of [-1, 1.5, "1", null, 2_147_483_648]) fail({ ...base, version });
    expect(updateSeasonalThemeSchema.safeParse({ ...base, version: 2_147_483_647 }).success).toBe(
      true,
    );
    fail({ ...base, start: { month: "1", day: 1 } });
    fail({ ...base, start: { month: 1.5, day: 1 } });
    fail({ ...base, start: { month: 1, day: 1, year: 2026 } });
    for (const extra of [{ updatedById: 1 }, { themeId: "x" }, { priority: 9 }]) {
      fail({ ...base, ...extra });
    }
  });
});

describe("themeIdParamSchema (TC-317)", () => {
  it("chỉ nhận ^[a-z-]{1,32}$", () => {
    for (const themeId of ["noel", "a-b"]) {
      expect(themeIdParamSchema.safeParse({ themeId }).success).toBe(true);
    }
    for (const themeId of ["Noel", "no_el", "", "a".repeat(33), "noel/../x"]) {
      expect(themeIdParamSchema.safeParse({ themeId }).success, themeId).toBe(false);
    }
  });
});

describe("updateLunarThemeSchema (TC-1509..TC-1512)", () => {
  const lunar = { mode: "AUTO", scope: "SITE_FX", version: 0 };
  const failLunar = (input: unknown) => {
    const r = updateLunarThemeSchema.safeParse(input);
    expect(r.success).toBe(false);
    return r.success
      ? []
      : r.error.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
  };
  const MSG = "Chủ đề Tết tính ngày theo âm lịch, không chỉnh được ngày";

  it("nhận body hợp lệ, cả 3 mức", () => {
    for (const scope of ["TOGGLE", "SITE", "SITE_FX"]) {
      expect(updateLunarThemeSchema.safeParse({ ...lunar, scope }).data).toEqual({
        ...lunar,
        scope,
      });
    }
  });

  it("TC-1509: có start → lỗi ở start", () => {
    expect(failLunar({ ...lunar, start: { month: 12, day: 1 } })).toEqual([
      { path: "start", message: MSG },
    ]);
  });

  it("TC-1510: có end; có cả start và end → lỗi theo từng trường", () => {
    expect(failLunar({ ...lunar, end: { month: 1, day: 6 } })).toEqual([
      { path: "end", message: MSG },
    ]);
    const both = failLunar({ ...lunar, start: 1, end: 2 });
    expect(both.map((i) => i.path).sort()).toEqual(["end", "start"]);
  });

  it("TC-1511: mode / scope / version sai, trường lạ → lỗi", () => {
    expect(failLunar({ ...lunar, mode: "FOREVER" })[0]?.path).toBe("mode");
    expect(failLunar({ ...lunar, scope: "ALL" })[0]?.path).toBe("scope");
    const { version: _v, ...noVersion } = lunar;
    expect(failLunar(noVersion)[0]?.path).toBe("version");
    expect(failLunar({ ...lunar, version: -1 })[0]?.path).toBe("version");
    expect(failLunar({ ...lunar, version: 1.5 })[0]?.path).toBe("version");
    expect(failLunar({ ...lunar, foo: 1 }).length).toBeGreaterThan(0);
  });

  it("TC-1512: version 2147483647 hợp lệ, 2147483648 lỗi", () => {
    expect(updateLunarThemeSchema.safeParse({ ...lunar, version: 2_147_483_647 }).success).toBe(
      true,
    );
    expect(failLunar({ ...lunar, version: 2_147_483_648 })[0]?.path).toBe("version");
  });

  it("TC-1520: Noel thiếu start vẫn lỗi ở schema cũ", () => {
    const { start: _s, ...noStart } = base;
    expect(updateSeasonalThemeSchema.safeParse(noStart).success).toBe(false);
  });
});
