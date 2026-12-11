import { describe, expect, it } from "vitest";
import { activeSeason, inWindow, vnMonthDay, type SeasonWindow } from "./seasonal-theme";

describe("vnMonthDay", () => {
  it("đổi ngày theo giờ Việt Nam (UTC+7), không theo múi giờ máy", () => {
    // 30/11 17:00 UTC = 01/12 00:00 giờ VN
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

describe("activeSeason (mặc định Noel 1/12 → 6/1, giờ VN)", () => {
  it.each([
    ["2026-11-30T16:59:59Z", null], // 30/11 23:59 VN
    ["2026-11-30T17:00:00Z", "noel"], // 01/12 00:00 VN
    ["2026-12-25T05:00:00Z", "noel"],
    ["2027-01-01T00:00:00Z", "noel"], // vắt qua năm mới
    ["2027-01-06T16:59:59Z", "noel"], // 06/01 23:59 VN
    ["2027-01-06T17:00:00Z", null], // 07/01 00:00 VN
    ["2027-06-15T05:00:00Z", null],
  ])("%s → %s", (iso, expected) => {
    expect(activeSeason(new Date(iso))).toBe(expected);
  });

  it("nhận danh sách mùa truyền vào (để sau này lấy từ cài đặt admin)", () => {
    const none: SeasonWindow[] = [];
    expect(activeSeason(new Date("2026-12-25T05:00:00Z"), none)).toBeNull();
    const june: SeasonWindow[] = [
      { id: "noel", start: { month: 6, day: 1 }, end: { month: 6, day: 30 } },
    ];
    expect(activeSeason(new Date("2027-06-15T05:00:00Z"), june)).toBe("noel");
  });
});
