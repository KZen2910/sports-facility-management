import { describe, expect, it } from "vitest";
import {
  clampPan,
  clampScale,
  isDoubleTap,
  pinch,
  resistDrag,
  stepDown,
  stepUp,
  swipeResult,
  zoomAt,
  type Bounds,
} from "./zoom-math";

const bounds: Bounds = { frame: { w: 375, h: 234 }, stage: { w: 375, h: 600 } };
// TC-1431
describe("clampScale / stepUp / stepDown", () => {
  it("kẹp 1..3", () => {
    expect(clampScale(0.2)).toBe(1);
    expect(clampScale(2.5)).toBe(2.5);
    expect(clampScale(9)).toBe(3);
  });
  it("bước phóng 1 → 2 → 3 → 3", () => {
    expect(stepUp(1)).toBe(2);
    expect(stepUp(2)).toBe(3);
    expect(stepUp(3)).toBe(3);
  });
  it("bước thu 3 → 2 → 1 → 1", () => {
    expect(stepDown(3)).toBe(2);
    expect(stepDown(2)).toBe(1);
    expect(stepDown(1)).toBe(1);
  });
  it("2,4 lên 3 và xuống 2", () => {
    expect(stepUp(2.4)).toBe(3);
    expect(stepDown(2.4)).toBe(2);
  });
});

// TC-1432
describe("clampPan", () => {
  it("1x (ảnh không lớn hơn vùng nhìn): không kéo được", () => {
    expect(clampPan({ x: 80, y: -40, s: 1 }, bounds)).toEqual({ x: 0, y: 0, s: 1 });
  });
  it("2x: biên ngang (2·375 − 375)/2 = 187,5; dọc 0 vì ảnh vẫn thấp hơn vùng nhìn", () => {
    expect(clampPan({ x: 999, y: 50, s: 2 }, bounds)).toEqual({ x: 187.5, y: 0, s: 2 });
    expect(clampPan({ x: -999, y: 0, s: 2 }, bounds).x).toBe(-187.5);
  });
  it("3x: biên ngang 375", () => {
    expect(clampPan({ x: 999, y: 0, s: 3 }, bounds).x).toBe(375);
  });
  it("vùng nhìn thấp hơn ảnh phóng thì có biên dọc", () => {
    const tall: Bounds = { frame: { w: 375, h: 234 }, stage: { w: 375, h: 300 } };
    expect(clampPan({ x: 0, y: 999, s: 2 }, tall).y).toBe(84);
  });
});

describe("zoomAt", () => {
  it("giữ nguyên điểm neo trên màn hình khi đủ chỗ", () => {
    const wide: Bounds = { frame: { w: 400, h: 250 }, stage: { w: 200, h: 100 } };
    const p = { x: 40, y: 20 };
    const t0 = { x: 10, y: -5, s: 1.5 };
    const t = zoomAt(t0, 2.5, p, wide);
    // điểm ảnh đang nằm dưới p (toạ độ gốc q = (p − t.x) / s) phải vẫn nằm dưới p sau khi phóng
    const q = { x: (p.x - t0.x) / t0.s, y: (p.y - t0.y) / t0.s };
    expect(t.x + t.s * q.x).toBeCloseTo(p.x);
    expect(t.y + t.s * q.y).toBeCloseTo(p.y);
  });
  it("kẹp mép sau khi phóng", () => {
    const t = zoomAt({ x: 0, y: 0, s: 1 }, 2, { x: 170, y: 0 }, bounds);
    expect(t.x).toBe(-170);
    const far = zoomAt({ x: 0, y: 0, s: 1 }, 2, { x: 300, y: 0 }, bounds);
    expect(far.x).toBe(-187.5);
  });
  it("phóng quá 3 thì kẹp 3", () => {
    expect(zoomAt({ x: 0, y: 0, s: 2 }, 5, { x: 0, y: 0 }, bounds).s).toBe(3);
  });
});

// TC-1433
describe("pinch", () => {
  const start = { d: 100, mid: { x: 0, y: 0 } };
  const t0 = { x: 0, y: 0, s: 1 };
  it("khoảng cách ×2 → 2x", () => {
    expect(pinch(t0, start, { d: 200, mid: { x: 0, y: 0 } }, bounds).s).toBe(2);
  });
  it("×4 → kẹp 3x", () => {
    expect(pinch(t0, start, { d: 400, mid: { x: 0, y: 0 } }, bounds).s).toBe(3);
  });
  it("thu nhỏ → kẹp 1x", () => {
    expect(pinch({ x: 0, y: 0, s: 2 }, start, { d: 30, mid: { x: 0, y: 0 } }, bounds).s).toBe(1);
  });
  it("trung điểm dịch → pan theo nhưng vẫn kẹp trong mép", () => {
    const moved = pinch(t0, start, { d: 200, mid: { x: 60, y: 0 } }, bounds);
    expect(moved.x).toBe(60);
    const over = pinch(t0, start, { d: 200, mid: { x: 500, y: 0 } }, bounds);
    expect(over.x).toBe(187.5);
  });
  it("neo ở trung điểm lúc bắt đầu", () => {
    const t = pinch(t0, { d: 100, mid: { x: 50, y: 0 } }, { d: 200, mid: { x: 50, y: 0 } }, bounds);
    expect(t.x).toBe(-50);
  });
});

// TC-1434
describe("isDoubleTap", () => {
  const a = { t: 1000, x: 100, y: 100 };
  it("300ms đúp, 301ms không", () => {
    expect(isDoubleTap(a, { t: 1300, x: 100, y: 100 })).toBe(true);
    expect(isDoubleTap(a, { t: 1301, x: 100, y: 100 })).toBe(false);
  });
  it("30px đúp, 31px không", () => {
    expect(isDoubleTap(a, { t: 1100, x: 130, y: 100 })).toBe(true);
    expect(isDoubleTap(a, { t: 1100, x: 131, y: 100 })).toBe(false);
  });
  it("chưa có lần chạm trước", () => {
    expect(isDoubleTap(null, a)).toBe(false);
  });
});

// TC-1421, TC-1422
describe("swipeResult", () => {
  it("49px ở lại, 50px chuyển", () => {
    expect(swipeResult(-49, 0, 1, 4)).toBe("stay");
    expect(swipeResult(-50, 0, 1, 4)).toBe("next");
    expect(swipeResult(50, 0, 1, 4)).toBe("prev");
  });
  it("dọc trội hoặc bằng thì bỏ qua", () => {
    expect(swipeResult(-80, 100, 1, 4)).toBe("stay");
    expect(swipeResult(-80, 80, 1, 4)).toBe("stay");
  });
  it("đầu / cuối danh sách thì ở lại", () => {
    expect(swipeResult(120, 0, 0, 4)).toBe("stay");
    expect(swipeResult(-120, 0, 3, 4)).toBe("stay");
  });
  it("cản dx / 3 ở đầu / cuối", () => {
    expect(resistDrag(120, 0, 4)).toBe(40);
    expect(resistDrag(-120, 3, 4)).toBe(-40);
    expect(resistDrag(120, 1, 4)).toBe(120);
  });
});
