import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { apiParityReady } from "./api-parity";

// Review Nên sửa 5: test parity không được lặng lẽ bị bỏ qua trên CI.

const here = fileURLToPath(import.meta.url);
const missing = fileURLToPath(new URL("./khong-co-file-nay.ts", import.meta.url));

describe("apiParityReady", () => {
  it("đủ file → true", () => {
    expect(apiParityReady([here], {})).toBe(true);
    expect(apiParityReady([here], { CI: "true" })).toBe(true);
  });

  it("thiếu file trên máy dev → false (bỏ qua)", () => {
    expect(apiParityReady([here, missing], {})).toBe(false);
  });

  it("thiếu file trên CI → ném lỗi kèm tên file", () => {
    expect(() => apiParityReady([missing], { CI: "true" })).toThrow(/khong-co-file-nay/);
  });
});
