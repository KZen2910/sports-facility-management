import { describe, expect, it } from "vitest";
import { readVenueListState, venueListSearch } from "./nav";

// TC-208 (BR-12): bộ lọc nằm trên URL
describe("bộ lọc danh sách cụm sân trên URL", () => {
  const read = (query: string) => readVenueListState(new URLSearchParams(query));

  it("mặc định: Tất cả, trang 1, không tìm", () => {
    expect(read("")).toEqual({ q: "", status: "all", page: 1 });
  });

  it("đọc đủ tham số, cắt khoảng trắng ô tìm", () => {
    expect(read("q=%20sao%20&status=inactive&page=3")).toEqual({
      q: "sao",
      status: "inactive",
      page: 3,
    });
  });

  it("giá trị sai thì dùng mặc định của riêng ô đó", () => {
    expect(read(`q=${"a".repeat(101)}&status=deleted&page=-2`)).toEqual({
      q: "",
      status: "all",
      page: 1,
    });
    expect(read("status=active&page=abc")).toEqual({ q: "", status: "active", page: 1 });
  });

  it("ghi URL gọn, bỏ giá trị mặc định", () => {
    expect(venueListSearch({ q: "", status: "all", page: 1 })).toBe("");
    expect(venueListSearch({ q: "sao mai", status: "active", page: 2 })).toBe(
      "?q=sao+mai&status=active&page=2",
    );
    expect(venueListSearch({ tab: "sports" })).toBe("?tab=sports");
  });
});
