import { describe, expect, it } from "vitest";
import { clampPage } from "./pagination";

// my-account TC-094: clampPage chuyển từ browse.service.ts sang lib (browse.int.test.ts vẫn phải Pass)
describe("clampPage", () => {
  it.each([
    [1, 0, 10, 1, 0],
    [5, 0, 10, 1, 0],
    [3, 23, 10, 3, 3],
    [4, 23, 10, 3, 3],
    [1000, 23, 10, 3, 3],
    [2, 20, 10, 2, 2],
    [3, 20, 10, 2, 2],
  ])("(%i, %i, %i) → trang %i / %i", (page, total, size, actualPage, totalPages) => {
    expect(clampPage(page, total, size)).toEqual({ actualPage, totalPages });
  });
});
