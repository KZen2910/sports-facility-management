import { describe, expect, it } from "vitest";
import { parseId, pickItem, pricingSearch, readPricingState, sortByName } from "./nav";

// TC-115 (design 4): cụm, sân con, ngày trên URL; giá trị sai → mặc định.
describe("lựa chọn bảng giá trên URL", () => {
  const read = (query: string) => readPricingState(new URLSearchParams(query));

  it("đọc đủ tham số", () => {
    expect(read("venueId=2&courtId=5&day=3")).toEqual({ venueId: 2, courtId: 5, day: 3 });
    expect(read("venueId=2&courtId=5&day=0")).toEqual({ venueId: 2, courtId: 5, day: 0 });
  });

  it("thiếu tham số → tự chọn (null), ngày mặc định Thứ 2", () => {
    expect(read("")).toEqual({ venueId: null, courtId: null, day: 1 });
  });

  it("giá trị sai → mặc định của riêng ô đó", () => {
    expect(read("day=7")).toMatchObject({ day: 1 });
    expect(read("day=abc")).toMatchObject({ day: 1 });
    expect(read("day=-1")).toMatchObject({ day: 1 });
    expect(read("day=1.5")).toMatchObject({ day: 1 });
    expect(read("courtId=abc&venueId=2")).toEqual({ venueId: 2, courtId: null, day: 1 });
  });

  it("mã: chỉ số nguyên dương trong giới hạn INT", () => {
    expect(parseId("12")).toBe(12);
    for (const raw of ["abc", "0", "-1", "1.5", "2147483648", "", " 1", null]) {
      expect(parseId(raw)).toBeNull();
    }
  });

  it("ghi URL gọn, bỏ Thứ 2 mặc định", () => {
    expect(pricingSearch({ venueId: 2, courtId: 5, day: 1 })).toBe("?venueId=2&courtId=5");
    expect(pricingSearch({ venueId: 2, courtId: 5, day: 0 })).toBe("?venueId=2&courtId=5&day=0");
    expect(pricingSearch({})).toBe("");
  });
});

describe("tự chọn cụm / sân con đầu tiên", () => {
  const courts = [
    { id: 10, name: "Sân 10" },
    { id: 2, name: "Sân 2" },
    { id: 1, name: "sân 1" },
  ];

  it("sắp theo tên tự nhiên: Sân 2 trước Sân 10", () => {
    expect(sortByName(courts).map((c) => c.id)).toEqual([1, 2, 10]);
  });

  it("mã trên URL có trong danh sách → giữ nguyên", () => {
    expect(pickItem(courts, 10)).toEqual({ item: courts[0], missing: false });
  });

  it("thiếu mã → mục đầu tiên, không báo thiếu", () => {
    expect(pickItem(courts, null)).toEqual({ item: courts[2], missing: false });
  });

  it("mã không có (999999) → mục đầu tiên và báo thiếu", () => {
    expect(pickItem(courts, 999999)).toEqual({ item: courts[2], missing: true });
  });

  it("danh sách rỗng → không có mục", () => {
    expect(pickItem([], 3)).toEqual({ item: undefined, missing: true });
  });
});
