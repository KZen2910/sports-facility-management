import { afterEach, describe, expect, it, vi } from "vitest";
import {
  addDays,
  browseDates,
  dateChipLabel,
  dateOptionLabel,
  dayOfWeekOf,
  isBrowseDate,
  isRealDate,
  searchWithDate,
  vnDateOf,
  vnMinuteOfDay,
  vnToday,
} from "./dates";

// TC-112: "bây giờ" = Thứ 2, 09/11/2026 lúc 14:10 VN (= 07:10Z), 23:30 VN, 00:10 VN.
// Kết quả không phụ thuộc múi giờ máy: chạy lại với TZ=America/New_York.

const AT_1410 = new Date("2026-11-09T07:10:00.000Z");
const AT_2330 = new Date("2026-11-09T16:30:00.000Z");
const AT_0010 = new Date("2026-11-09T17:10:00.000Z"); // 00:10 VN ngày 10/11

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("vnToday", () => {
  it.each([
    [AT_1410, "2026-11-09"],
    [AT_2330, "2026-11-09"],
    [AT_0010, "2026-11-10"],
  ])("%s → %s", (now, expected) => {
    expect(vnToday(now)).toBe(expected);
  });

  it("không đổi khi TZ máy là America/New_York", () => {
    vi.stubEnv("TZ", "America/New_York");
    expect(vnToday(AT_0010)).toBe("2026-11-10");
    expect(vnMinuteOfDay(AT_1410)).toBe(14 * 60 + 10);
  });
});

describe("vnDateOf (booking gợi ý 16)", () => {
  it("ISO UTC của đơn → ngày VN; 17:00Z là 00:00 VN ngày hôm sau", () => {
    expect(vnDateOf("2026-11-13T16:59:00.000Z")).toBe("2026-11-13");
    expect(vnDateOf("2026-11-13T17:00:00.000Z")).toBe("2026-11-14");
    expect(vnDateOf(AT_0010)).toBe("2026-11-10");
  });
});

describe("browseDates", () => {
  it("14 ngày từ hôm nay VN", () => {
    const dates = browseDates(AT_1410);
    expect(dates).toHaveLength(14);
    expect(dates[0]).toBe("2026-11-09");
    expect(dates[13]).toBe("2026-11-22");
  });

  it("qua nửa đêm VN thì dải bắt đầu từ ngày mới", () => {
    expect(browseDates(AT_0010)[0]).toBe("2026-11-10");
  });

  it("qua cuối tháng / năm", () => {
    expect(addDays("2026-12-25", 13)).toBe("2027-01-07");
  });
});

describe("isBrowseDate", () => {
  it.each([
    ["2026-11-09", true], // +0
    ["2026-11-22", true], // +13
    ["2026-11-23", false], // +14
    ["2026-11-08", false], // hôm qua
    ["2026-02-30", false],
    ["abc", false],
    ["2026-11-9", false],
  ])("%s → %s", (date, expected) => {
    expect(isBrowseDate(date, AT_1410)).toBe(expected);
  });

  it("isRealDate chặn 29/02 năm không nhuận", () => {
    expect(isRealDate("2027-02-29")).toBe(false);
    expect(isRealDate("2028-02-29")).toBe(true);
  });
});

describe("nhãn ngày", () => {
  const today = "2026-11-09"; // Thứ 2

  it("dải ngày: Hôm nay, T3, CN", () => {
    expect(dateChipLabel("2026-11-09", today)).toEqual({ top: "Hôm nay", bottom: "09/11" });
    expect(dateChipLabel("2026-11-10", today)).toEqual({ top: "T3", bottom: "10/11" });
    expect(dateChipLabel("2026-11-15", today)).toEqual({ top: "CN", bottom: "15/11" });
  });

  it("ô chọn trang chủ: Hôm nay, 09/11; Thứ 3, 10/11", () => {
    expect(dateOptionLabel("2026-11-09", today)).toBe("Hôm nay, 09/11");
    expect(dateOptionLabel("2026-11-10", today)).toBe("Thứ 3, 10/11");
    expect(dateOptionLabel("2026-11-15", today)).toBe("Chủ nhật, 15/11");
  });

  it("dayOfWeekOf: Chủ nhật = 0", () => {
    expect(dayOfWeekOf("2026-11-15")).toBe(0);
    expect(dayOfWeekOf("2026-11-09")).toBe(1);
  });
});

describe("searchWithDate (gợi ý 13: giữ tham số khác khi đổi ngày)", () => {
  it("đặt / thay date, giữ tham số khác", () => {
    expect(searchWithDate("", "2026-11-12")).toBe("?date=2026-11-12");
    expect(searchWithDate("?utm_source=zalo", "2026-11-12")).toBe(
      "?utm_source=zalo&date=2026-11-12",
    );
    expect(searchWithDate("?date=2026-11-10&ref=fb", "2026-11-12")).toBe("?date=2026-11-12&ref=fb");
  });

  it("date null → bỏ date; không còn gì → chuỗi rỗng", () => {
    expect(searchWithDate("?date=2026-11-10", null)).toBe("");
    expect(searchWithDate("?ref=fb&date=2026-11-10", null)).toBe("?ref=fb");
  });
});
