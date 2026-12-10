import { describe, expect, it } from "vitest";
import { costMicroUsd } from "./ai.usage";

// TC-084: chi phí micro-USD từ usage (design 3.4). Giá mỗi 1M token: input 100.000, output 500.000,
// cache read 10.000, cache write 125.000 (micro-USD). Số nguyên, làm tròn lên.
describe("TC-084 costMicroUsd", () => {
  const zero = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };

  it("1 triệu token mỗi loại đúng bảng giá", () => {
    expect(costMicroUsd({ ...zero, input: 1_000_000 })).toBe(100_000);
    expect(costMicroUsd({ ...zero, output: 1_000_000 })).toBe(500_000);
    expect(costMicroUsd({ ...zero, cacheRead: 1_000_000 })).toBe(10_000);
    expect(costMicroUsd({ ...zero, cacheWrite: 1_000_000 })).toBe(125_000);
  });

  it("cộng cả bốn loại", () => {
    expect(
      costMicroUsd({
        input: 1_000_000,
        output: 1_000_000,
        cacheRead: 1_000_000,
        cacheWrite: 1_000_000,
      }),
    ).toBe(735_000);
  });

  it("không có token → 0", () => {
    expect(costMicroUsd(zero)).toBe(0);
  });

  it("làm tròn LÊN (ceil): 1 token input = 0,1 micro-USD → 1", () => {
    expect(costMicroUsd({ ...zero, input: 1 })).toBe(1);
    expect(costMicroUsd({ ...zero, input: 10 })).toBe(1);
    expect(costMicroUsd({ ...zero, input: 10_001 })).toBe(1001); // 10.001 x 0,1 = 1000,1 → 1001
  });

  it("ví dụ thực: 3.000 input + 400 output + 2.000 cache read", () => {
    // 3000x0,1 + 400x0,5 + 2000x0,01 = 300 + 200 + 20 = 520
    expect(costMicroUsd({ input: 3000, output: 400, cacheRead: 2000, cacheWrite: 0 })).toBe(520);
  });

  it("số rất lớn vẫn chính xác, là số nguyên an toàn", () => {
    const cost = costMicroUsd({
      input: 5_000_000_000,
      output: 5_000_000_000,
      cacheRead: 0,
      cacheWrite: 0,
    });
    expect(cost).toBe(3_000_000_000);
    expect(Number.isSafeInteger(cost)).toBe(true);
  });
});
