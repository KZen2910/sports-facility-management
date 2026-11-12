import { afterEach, describe, expect, it } from "vitest";
import {
  addDaysToDateString,
  dayOfWeekOfDateString,
  diffMinutes,
  hhmmToMinutes,
  isRealDateString,
  overlaps,
  toVietnamParts,
  vietnamDateString,
  vietnamDayStartUtc,
} from "./time";

const at = (iso: string) => new Date(iso);

describe("overlaps", () => {
  const start = at("2026-11-10T11:00:00Z"); // 18:00 giờ VN
  const end = at("2026-11-10T12:00:00Z"); // 19:00 giờ VN

  it("trùng khi hai khoảng giao nhau", () => {
    expect(overlaps(start, end, at("2026-11-10T11:30:00Z"), at("2026-11-10T12:30:00Z"))).toBe(true);
  });

  it("trùng khi một khoảng nằm trọn trong khoảng kia", () => {
    expect(overlaps(start, end, at("2026-11-10T11:15:00Z"), at("2026-11-10T11:45:00Z"))).toBe(true);
  });

  it("không trùng khi chỉ chạm mép", () => {
    expect(overlaps(start, end, end, at("2026-11-10T13:00:00Z"))).toBe(false);
    expect(overlaps(start, end, at("2026-11-10T10:00:00Z"), start)).toBe(false);
  });

  it("không trùng khi tách rời", () => {
    expect(overlaps(start, end, at("2026-11-10T14:00:00Z"), at("2026-11-10T15:00:00Z"))).toBe(
      false,
    );
  });
});

describe("overlaps với số phút trong ngày (TC-046)", () => {
  it("khung kề nhau đúng mốc không chồng", () => {
    expect(overlaps(360, 1020, 1020, 1380)).toBe(false);
  });

  it("khung giao nhau thì chồng", () => {
    expect(overlaps(360, 1020, 960, 1200)).toBe(true);
  });

  it("khung lồng trong khung khác thì chồng, kể cả mốc 24:00 (1440)", () => {
    expect(overlaps(360, 1440, 1320, 1440)).toBe(true);
  });
  it("trộn số phút với Date là lỗi biên dịch (overload, npm run typecheck)", () => {
    // @ts-expect-error – 4 tham số phải cùng kiểu
    expect(overlaps(360, 1020, at("2026-11-10T11:00:00Z"), 1200)).toBe(false);
  });
});

describe("toVietnamParts", () => {
  it("cộng 7 giờ và có thể sang ngày hôm sau", () => {
    // 20:00 UTC thứ Ba = 03:00 sáng thứ Tư giờ VN
    expect(toVietnamParts(at("2026-11-10T20:00:00Z"))).toEqual({ dayOfWeek: 3, minuteOfDay: 180 });
  });
});

describe("hhmmToMinutes", () => {
  it("đổi HH:mm sang phút", () => {
    expect(hhmmToMinutes("17:30")).toBe(1050);
  });

  it("báo lỗi khi sai định dạng", () => {
    expect(() => hhmmToMinutes("25:00")).toThrow();
  });

  it("TC-090 / ADR-0004: biên 00:00, 23:30 và 24:00 là cuối ngày", () => {
    expect(hhmmToMinutes("00:00")).toBe(0);
    expect(hhmmToMinutes("23:30")).toBe(1410);
    expect(hhmmToMinutes("24:00")).toBe(1440);
  });

  it.each(["24:30", "24:01", "25:00", "6:00", "06:60", "", " 24:00"])(
    "TC-090: '%s' ném lỗi",
    (value) => {
      expect(() => hhmmToMinutes(value)).toThrow();
    },
  );
});

describe("diffMinutes", () => {
  it("tính số phút giữa hai thời điểm", () => {
    expect(diffMinutes(at("2026-11-10T11:00:00Z"), at("2026-11-10T12:30:00Z"))).toBe(90);
  });
});

// Hàm ngày VN (venue-browse BE-1, TC-060..TC-063): kết quả không phụ thuộc TZ của máy.
describe("ngày theo lịch Việt Nam", () => {
  const originalTz = process.env["TZ"];
  afterEach(() => {
    if (originalTz === undefined) delete process.env["TZ"];
    else process.env["TZ"] = originalTz;
  });
  const ZONES = ["UTC", "Asia/Ho_Chi_Minh", "America/New_York"];

  it.each(ZONES)("TC-060: vietnamDateString qua nửa đêm VN (TZ=%s)", (tz) => {
    process.env["TZ"] = tz;
    expect(vietnamDateString(at("2026-11-11T16:30:00Z"))).toBe("2026-11-11"); // 23:30 VN
    expect(vietnamDateString(at("2026-11-11T16:59:59.999Z"))).toBe("2026-11-11");
    expect(vietnamDateString(at("2026-11-11T17:00:00Z"))).toBe("2026-11-12");
    expect(vietnamDateString(at("2026-11-11T17:10:00Z"))).toBe("2026-11-12"); // 00:10 VN
    expect(vietnamDateString(at("2026-12-31T17:00:00Z"))).toBe("2027-01-01");
  });

  it("TC-061: addDaysToDateString qua tháng, năm, năm nhuận, số âm", () => {
    expect(addDaysToDateString("2026-11-25", 13)).toBe("2026-12-08");
    expect(addDaysToDateString("2026-12-25", 13)).toBe("2027-01-07");
    expect(addDaysToDateString("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDaysToDateString("2027-02-28", 1)).toBe("2027-03-01");
    expect(addDaysToDateString("2026-11-01", -1)).toBe("2026-10-31");
  });

  it.each(ZONES)("TC-062: vietnamDayStartUtc, dayOfWeekOfDateString (TZ=%s)", (tz) => {
    process.env["TZ"] = tz;
    expect(vietnamDayStartUtc("2026-11-12").toISOString()).toBe("2026-11-11T17:00:00.000Z");
    expect(vietnamDayStartUtc("2027-01-01").toISOString()).toBe("2026-12-31T17:00:00.000Z");
    expect(dayOfWeekOfDateString("2026-11-15")).toBe(0);
    expect(dayOfWeekOfDateString("2026-11-14")).toBe(6);
    expect(dayOfWeekOfDateString("2026-11-16")).toBe(1);
    expect(dayOfWeekOfDateString("2028-02-29")).toBe(2);
  });

  it("TC-063: isRealDateString", () => {
    const cases: [string, boolean][] = [
      ["2026-02-30", false],
      ["2027-02-29", false],
      ["2028-02-29", true],
      ["2026-13-01", false],
      ["2026-00-10", false],
      ["2026-11-31", false],
      ["2026-11-30", true],
      ["2026-11-1", false],
      ["12/11/2026", false],
    ];
    for (const [input, expected] of cases) expect(isRealDateString(input), input).toBe(expected);
  });

  it("hàm nhận chuỗi sai định dạng thì ném lỗi (không trả ngày sai)", () => {
    expect(() => vietnamDayStartUtc("2026-11-1")).toThrow();
    expect(() => addDaysToDateString("abc", 1)).toThrow();
  });
});
