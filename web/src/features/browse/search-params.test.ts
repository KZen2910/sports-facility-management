import { describe, expect, it } from "vitest";
import {
  TIME_OPTIONS,
  ANY,
  activeFilterCount,
  fromFilterValues,
  toFilterValues,
  buildVenueSearch,
  parseVenueSearch,
  venuesHref,
} from "./search-params";

// TC-110, TC-111. "Bây giờ" = Thứ 2, 09/11/2026 14:10 VN.
const NOW = new Date("2026-11-09T07:10:00.000Z");
const opts = { sportIds: [1, 2, 3], now: NOW };

const valid = {
  sport: "2",
  q: "Sao Mai",
  maxPrice: "150000",
  date: "2026-11-10",
  time: "18:00",
  page: "2",
};
const expected = {
  sport: 2,
  q: "Sao Mai",
  maxPrice: 150_000,
  date: "2026-11-10",
  time: "18:00",
  page: 2,
};

describe("TC-110 parseVenueSearch", () => {
  it("đủ tham số hợp lệ → giữ hết", () => {
    expect(parseVenueSearch(valid, opts)).toEqual(expected);
  });

  it("không có tham số → trang 1", () => {
    expect(parseVenueSearch({}, opts)).toEqual({ page: 1 });
  });

  it.each([
    ["sport không có trong danh sách môn", { sport: "9" }, "sport"],
    ["sport chữ", { sport: "abc" }, "sport"],
    ["q 1 ký tự", { q: "a" }, "q"],
    ["q 101 ký tự", { q: "a".repeat(101) }, "q"],
    ["maxPrice 150500", { maxPrice: "150500" }, "maxPrice"],
    ["maxPrice không thuộc mốc", { maxPrice: "120000" }, "maxPrice"],
    ["time 18:15", { time: "18:15" }, "time"],
  ] as const)("%s → chỉ bỏ tham số đó", (_name, patch, key) => {
    const result = parseVenueSearch({ ...valid, ...patch }, opts);
    const want: Record<string, unknown> = { ...expected };
    delete want[key];
    expect(result).toEqual(want);
  });

  it("date sai thì time (không còn date) cũng bị bỏ", () => {
    const result = parseVenueSearch({ ...valid, date: "2026-11-08" }, opts);
    expect(result.date).toBeUndefined();
    expect(result.time).toBeUndefined();
    expect(result.sport).toBe(2);
  });

  it("time không có date → bỏ time", () => {
    expect(parseVenueSearch({ time: "18:00" }, opts)).toEqual({ page: 1 });
  });

  it("minPrice luôn bị bỏ (Q-QA-08)", () => {
    expect(parseVenueSearch({ minPrice: "100000" }, opts)).toEqual({ page: 1 });
  });

  it.each(["0", "abc", "-1", "1.5", "10001"])("page=%s → trang 1", (page) => {
    expect(parseVenueSearch({ page }, opts).page).toBe(1);
  });

  it("giá trị mảng bị bỏ, không ném lỗi", () => {
    expect(parseVenueSearch({ sport: ["1", "2"], q: ["ab", "cd"] }, opts)).toEqual({ page: 1 });
  });

  it("ô trống từ form GET coi như không có", () => {
    expect(parseVenueSearch({ q: "", sport: "", maxPrice: "", date: "", time: "" }, opts)).toEqual({
      page: 1,
    });
  });

  it("q được NFC + trim", () => {
    const nfd = "  Bình Minh ".normalize("NFD");
    expect(parseVenueSearch({ q: nfd }, opts).q).toBe("Bình Minh".normalize("NFC"));
  });

  it("giá trị sentinel của ô chọn (không JS) bị bỏ", () => {
    expect(parseVenueSearch({ sport: "all", maxPrice: "all", time: "any" }, opts)).toEqual({
      page: 1,
    });
  });
});

describe("TC-111 buildVenueSearch", () => {
  it("môn + ngày + giờ", () => {
    expect(buildVenueSearch({ sport: 2, date: "2026-11-12", time: "18:00" })).toBe(
      "sport=2&date=2026-11-12&time=18%3A00",
    );
    expect(
      decodeURIComponent(buildVenueSearch({ sport: 2, date: "2026-11-12", time: "18:00" })),
    ).toBe("sport=2&date=2026-11-12&time=18:00");
  });

  it("không giờ → không có time=; tất cả môn → không có sport=", () => {
    expect(buildVenueSearch({ date: "2026-11-12" })).toBe("date=2026-11-12");
    expect(buildVenueSearch({})).toBe("");
  });

  it("q mã hoá URL, page=1 không ghi", () => {
    expect(buildVenueSearch({ q: "Sân A&B", page: 1 })).toBe("q=S%C3%A2n+A%26B");
    expect(buildVenueSearch({ page: 3 })).toBe("page=3");
  });

  it("venuesHref", () => {
    expect(venuesHref({})).toBe("/venues");
    expect(venuesHref({ sport: 1 })).toBe("/venues?sport=1");
  });

  it("parse ngược lại ra đúng giá trị", () => {
    const query = buildVenueSearch(expected);
    const params = Object.fromEntries(new URLSearchParams(query));
    expect(parseVenueSearch(params, opts)).toEqual(expected);
  });
});

describe("mốc giờ và đếm bộ lọc", () => {
  it("05:00 … 23:00, 37 mốc (TL-8)", () => {
    expect(TIME_OPTIONS).toHaveLength(37);
    expect(TIME_OPTIONS[0]).toBe("05:00");
    expect(TIME_OPTIONS[1]).toBe("05:30");
    expect(TIME_OPTIONS.at(-1)).toBe("23:00");
  });

  it("activeFilterCount", () => {
    expect(activeFilterCount({ page: 2 })).toBe(0);
    expect(activeFilterCount({ sport: 1, date: "2026-11-10", page: 1 })).toBe(2);
  });
});

describe("form bộ lọc", () => {
  it("toFilterValues / fromFilterValues khứ hồi", () => {
    const search = {
      sport: 2,
      q: "Sao Mai",
      maxPrice: 150_000,
      date: "2026-11-10",
      time: "18:00",
      page: 1,
    };
    expect(fromFilterValues(toFilterValues(search))).toEqual(search);
  });

  it("ô 'tất cả' → không lọc; bỏ giờ khi không có ngày", () => {
    expect(
      fromFilterValues({ q: "  ", sport: ANY, maxPrice: ANY, date: ANY, time: "18:00" }),
    ).toEqual({ page: 1 });
  });
});
