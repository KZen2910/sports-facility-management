import { describe, expect, it } from "vitest";
import { occupancyQuerySchema, venueQuerySchema } from "./dashboard.schema";

// admin-dashboard TC-065, TC-066 (unit): schema query của /api/admin/dashboard/*

describe("admin-dashboard TC-065: venueId", () => {
  it.each([
    ["abc"],
    ["0"],
    ["-1"],
    ["1.5"],
    ["1e1"],
    [" 2"],
    ["0x10"],
    [""],
    ["2147483648"],
    [["1", "2"]],
  ])("%j → lỗi 'Mã không hợp lệ' ở venueId", (venueId) => {
    const r = venueQuerySchema.safeParse({ venueId });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.path).toEqual(["venueId"]);
    expect(r.error?.issues[0]?.message).toBe("Mã không hợp lệ");
  });

  it("hợp lệ / vắng; khoá lạ bị bỏ", () => {
    expect(venueQuerySchema.parse({ venueId: "2147483647", foo: "1" })).toEqual({
      venueId: 2147483647,
    });
    expect(venueQuerySchema.parse({})).toEqual({});
  });
});

describe("admin-dashboard TC-066: range", () => {
  it.each([["15"], ["07"], ["7.0"], [""], ["abc"], ["-7"], [["7", "30"]], [["30", "30"]], [7]])(
    "%j → 'Khoảng thời gian không hợp lệ'",
    (range) => {
      const r = occupancyQuerySchema.safeParse({ range });
      expect(r.success).toBe(false);
      expect(r.error?.issues[0]?.path).toEqual(["range"]);
      expect(r.error?.issues[0]?.message).toBe("Khoảng thời gian không hợp lệ");
    },
  );

  it("vắng → 7; '30' → 30; kèm venueId", () => {
    expect(occupancyQuerySchema.parse({})).toEqual({ range: 7 });
    expect(occupancyQuerySchema.parse({ range: "30", venueId: "3" })).toEqual({
      range: 30,
      venueId: 3,
    });
  });
});
