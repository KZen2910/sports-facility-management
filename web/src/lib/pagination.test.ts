import { describe, expect, it } from "vitest";
import { pageItems } from "./pagination";

// my-account TC-118: pageItems chuyển từ features/browse sang lib, kết quả như cũ.
describe("pageItems", () => {
  it("1 trang", () => {
    expect(pageItems(1, 1)).toEqual([1]);
  });

  it("ít trang: liệt kê đủ, không có gap", () => {
    expect(pageItems(1, 3)).toEqual([1, 2, 3]);
    expect(pageItems(2, 4)).toEqual([1, 2, 3, 4]);
  });

  it("nhiều trang: 1, quanh trang hiện tại ±1, trang cuối, gap khi ngắt quãng", () => {
    expect(pageItems(1, 10)).toEqual([1, 2, "gap", 10]);
    expect(pageItems(5, 10)).toEqual([1, "gap", 4, 5, 6, "gap", 10]);
    expect(pageItems(10, 10)).toEqual([1, "gap", 9, 10]);
    expect(pageItems(3, 10)).toEqual([1, 2, 3, 4, "gap", 10]);
  });
});
