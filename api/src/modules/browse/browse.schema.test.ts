import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BROWSE_MESSAGES as MSG,
  availabilityQuery,
  browseDateSchema,
  listVenuesQuery,
  slugParamSchema,
} from "./browse.schema";

// Schema tra cứu công khai (design 2.1): TC-070, TC-071 và phần schema của TC-004, TC-006.
// "Bây giờ" = Thứ 4, 11/11/2026 14:10 giờ VN (= 07:10Z). Chỉ giả Date.

const NOW = new Date("2026-11-11T07:10:00.000Z");

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
});

const issues = (result: { success: boolean; error?: { issues: unknown[] } }) =>
  (result.error?.issues ?? []).map((i) => {
    const issue = i as { path: PropertyKey[]; message: string };
    return { field: issue.path.join("."), message: issue.message };
  });

describe("TC-070 browseDateSchema (BR-07, Q6)", () => {
  it.each(["2026-11-11", "2026-11-24"])("%s (hôm nay / +13) hợp lệ", (date) => {
    expect(browseDateSchema.safeParse(date).success).toBe(true);
  });

  it.each(["2026-11-25", "2026-11-10", "", "2026-11-1", "2026-02-30", "12/11/2026"])(
    '%j → lỗi "Chỉ xem được từ hôm nay đến 13 ngày tới"',
    (date) => {
      const result = browseDateSchema.safeParse(date);
      expect(result.success).toBe(false);
      expect(issues(result)).toEqual([{ field: "", message: MSG.dateOutOfRange }]);
    },
  );

  it('"hôm nay" đọc lúc parse: 11/11 hợp lệ lúc 23:59:59 VN, lỗi lúc 00:00:00 VN 12/11', () => {
    vi.setSystemTime(new Date("2026-11-11T16:59:59.000Z"));
    expect(browseDateSchema.safeParse("2026-11-11").success).toBe(true);
    vi.setSystemTime(new Date("2026-11-11T17:00:00.000Z"));
    expect(browseDateSchema.safeParse("2026-11-11").success).toBe(false);
    expect(browseDateSchema.safeParse("2026-11-25").success).toBe(true); // +13 của ngày 12/11
  });
});

describe("TC-071 listVenuesQuery", () => {
  it("mặc định page 1, pageSize 12, sort name", () => {
    expect(listVenuesQuery.parse({})).toEqual({ page: 1, pageSize: 12, sort: "name" });
  });

  it("biên giá hợp lệ: min = max = 150000; 0 và 10.000.000", () => {
    expect(listVenuesQuery.parse({ minPrice: "150000", maxPrice: "150000" })).toMatchObject({
      minPrice: 150_000,
      maxPrice: 150_000,
    });
    expect(listVenuesQuery.parse({ minPrice: "0", maxPrice: "10000000" })).toMatchObject({
      minPrice: 0,
      maxPrice: 10_000_000,
    });
  });

  it("q: trim + NFC; 2 ký tự sau trim hợp lệ; rỗng → bỏ", () => {
    expect(listVenuesQuery.parse({ q: "  ab  " }).q).toBe("ab");
    const nfd = "Bình Minh".normalize("NFD");
    expect(listVenuesQuery.parse({ q: nfd }).q).toBe("Bình Minh".normalize("NFC"));
    expect(listVenuesQuery.parse({ q: "" }).q).toBeUndefined();
    expect(listVenuesQuery.parse({ q: "   " }).q).toBeUndefined();
  });

  it('time thiếu date → lỗi ở field date "Vui lòng chọn ngày"', () => {
    expect(issues(listVenuesQuery.safeParse({ time: "18:00" }))).toEqual([
      { field: "date", message: MSG.dateRequired },
    ]);
  });

  it("có date không có time → hợp lệ (không lọc giờ)", () => {
    expect(listVenuesQuery.parse({ date: "2026-11-12" })).toMatchObject({ date: "2026-11-12" });
  });

  it('minPrice > maxPrice → "Khoảng giá không hợp lệ"', () => {
    expect(issues(listVenuesQuery.safeParse({ minPrice: "200000", maxPrice: "100000" }))).toEqual([
      { field: "minPrice", message: MSG.priceInvalid },
    ]);
  });

  // TC-004 (phần schema): từng tham số sai → đúng field và câu
  it.each<[string, Record<string, unknown>, string, string]>([
    ["sport chữ", { sport: "abc" }, "sport", MSG.sportInvalid],
    ["sport 0", { sport: "0" }, "sport", MSG.sportInvalid],
    ["sport âm", { sport: "-1" }, "sport", MSG.sportInvalid],
    ["sport lẻ", { sport: "1.5" }, "sport", MSG.sportInvalid],
    ["sport tràn Int", { sport: "99999999999" }, "sport", MSG.sportInvalid],
    ["sport mảng", { sport: ["1", "2"] }, "sport", MSG.sportInvalid],
    ["q 1 ký tự", { q: "a" }, "q", MSG.queryLength],
    ["q 101 ký tự", { q: "a".repeat(101) }, "q", MSG.queryLength],
    ["q còn 1 ký tự sau trim", { q: "  a  " }, "q", MSG.queryLength],
    ["q mảng", { q: ["ab", "cd"] }, "q", MSG.queryLength],
    ["giá lẻ 500", { minPrice: "150500" }, "minPrice", MSG.priceInvalid],
    ["giá âm", { minPrice: "-1000" }, "minPrice", MSG.priceInvalid],
    ["giá quá trần", { maxPrice: "10001000" }, "maxPrice", MSG.priceInvalid],
    ["giá chữ", { minPrice: "abc" }, "minPrice", MSG.priceInvalid],
    ["ngày không có thật", { date: "2026-02-30" }, "date", MSG.dateOutOfRange],
    ["ngày thiếu số", { date: "2026-11-1" }, "date", MSG.dateOutOfRange],
    ["ngày dd/MM/yyyy", { date: "12/11/2026" }, "date", MSG.dateOutOfRange],
    ["giờ 18:15", { date: "2026-11-12", time: "18:15" }, "time", MSG.timeInvalid],
    ["giờ 24:00", { date: "2026-11-12", time: "24:00" }, "time", MSG.timeInvalid],
    ["giờ 7:00", { date: "2026-11-12", time: "7:00" }, "time", MSG.timeInvalid],
    ["page 0", { page: "0" }, "page", MSG.pageInvalid],
    ["page âm", { page: "-1" }, "page", MSG.pageInvalid],
    ["page chữ", { page: "abc" }, "page", MSG.pageInvalid],
    ["page quá trần", { page: "10001" }, "page", MSG.pageInvalid],
    ["pageSize 0", { pageSize: "0" }, "pageSize", MSG.pageSizeInvalid],
    ["pageSize 13", { pageSize: "13" }, "pageSize", MSG.pageSizeInvalid],
    ["sort lạ", { sort: "price" }, "sort", MSG.sortInvalid],
  ])("%s → 400", (_name, input, field, message) => {
    expect(issues(listVenuesQuery.safeParse(input))).toEqual([{ field, message }]);
  });

  it("tham số lạ bị bỏ (isActive, include, userId)", () => {
    expect(listVenuesQuery.parse({ isActive: "false", include: "bookings", userId: "1" })).toEqual({
      page: 1,
      pageSize: 12,
      sort: "name",
    });
  });
});

describe("slugParamSchema (TC-006)", () => {
  it("slug thật hợp lệ", () => {
    expect(slugParamSchema.parse({ slug: "san-the-thao-anh-duong" })).toEqual({
      slug: "san-the-thao-anh-duong",
    });
  });

  it.each(["ab", "a".repeat(101), "San-A", "a_b", "a b", "../..", "-abc", "abc-"])(
    '%j → "Đường dẫn không hợp lệ", không đổi chữ hoa về chữ thường',
    (slug) => {
      expect(issues(slugParamSchema.safeParse({ slug }))).toEqual([
        { field: "slug", message: MSG.slugInvalid },
      ]);
    },
  );
});

describe("availabilityQuery (TC-047)", () => {
  it('thiếu date → "Vui lòng chọn ngày" ở field date', () => {
    expect(issues(availabilityQuery.safeParse({}))).toEqual([
      { field: "date", message: MSG.dateRequired },
    ]);
  });

  it("ngày ngoài khoảng → field date", () => {
    expect(issues(availabilityQuery.safeParse({ date: "2026-11-25" }))).toEqual([
      { field: "date", message: MSG.dateOutOfRange },
    ]);
  });

  it("ngày sai / ngoài khoảng → issue mang params.today (giờ VN); thiếu date thì không", () => {
    for (const date of ["2026-11-25", "2026-11-10", "2026-02-30", "abc"]) {
      const result = availabilityQuery.safeParse({ date });
      expect(result.error?.issues[0], date).toMatchObject({
        code: "custom",
        params: { today: "2026-11-11" },
      });
    }
    const missing = availabilityQuery.safeParse({});
    expect(missing.error?.issues[0]).not.toHaveProperty("params");
    expect(availabilityQuery.safeParse({ date: "2026-11-11" }).success).toBe(true);
  });
});
