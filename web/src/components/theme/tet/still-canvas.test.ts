import { describe, expect, it } from "vitest";
import { stillRect } from "./still-canvas";

describe("stillRect (cover, neo đáy)", () => {
  const img = { w: 1440, h: 468 };
  it("neo trái / phải / giữa khi hộp rộng hơn ảnh theo chiều cao", () => {
    const box = { w: 1000, h: 468 };
    expect(stillRect(box, img, "left")).toEqual({ x: 0, y: 0, w: 1440, h: 468 });
    expect(stillRect(box, img, "right").x).toBe(-440);
    expect(stillRect(box, img, "mid").x).toBe(-220);
  });
  it("phóng to đủ phủ chiều rộng và neo đáy khi hộp cao ít hơn", () => {
    const r = stillRect({ w: 2880, h: 600 }, img, "left");
    expect(r.w).toBe(2880);
    expect(r.y).toBe(600 - r.h);
  });
  it("fill lấp đầy hộp", () => {
    expect(stillRect({ w: 375, h: 580 }, img, "fill")).toEqual({ x: 0, y: 0, w: 375, h: 580 });
  });
});
