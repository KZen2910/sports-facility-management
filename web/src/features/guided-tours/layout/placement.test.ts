import { describe, expect, it } from "vitest";
import {
  center,
  chooseSide,
  edgeAnchorSide,
  flightPath,
  gazeTo,
  placeMascot,
  rectsOverlap,
  targetVisibility,
  type Rect,
} from "./placement";

const rect = (left: number, top: number, width: number, height: number): Rect => ({
  left,
  top,
  width,
  height,
});
const MOBILE = { width: 375, height: 667 };
const DESKTOP = { width: 1280, height: 800 };

describe("placeMascot", () => {
  it("điện thoại: mép phía KHÔNG có tâm đích, ngang mép trên bong bóng, cao 64", () => {
    const bubble = rect(16, 400, 343, 150);
    const targetRight = rect(250, 200, 100, 40);
    const right = placeMascot({ target: targetRight, bubble, viewport: MOBILE });
    expect(right.size).toBe(64);
    expect(right.x).toBe(0); // đích bên phải → Rái Cá ở mép trái
    expect(right.y).toBeLessThanOrEqual(bubble.top);
    expect(right.flip).toBe(false);

    const targetLeft = rect(20, 200, 100, 40);
    const left = placeMascot({ target: targetLeft, bubble, viewport: MOBILE });
    expect(left.x).toBe(MOBILE.width - 64); // đích bên trái → mép phải
    expect(left.flip).toBe(true);
  });

  it("máy tính: 96px, không đè đích, lật mặt về phía đích", () => {
    const bubble = rect(600, 300, 320, 160);
    const target = rect(300, 320, 200, 60);
    const placed = placeMascot({ target, bubble, viewport: DESKTOP });
    expect(placed.size).toBe(96);
    expect(rectsOverlap(rect(placed.x, placed.y, 96, 96), target)).toBe(false);
    // đích bên trái bong bóng → Rái Cá ở trái bong bóng và quay sang trái (không cần lật theo mặc định)
    expect(placed.x + 96).toBeLessThanOrEqual(bubble.left);
  });

  it("máy tính: Rái Cá nằm ngoài khung hình thì bị kẹp vào màn hình", () => {
    const bubble = rect(1100, 700, 320, 160);
    const placed = placeMascot({ target: rect(100, 100, 50, 50), bubble, viewport: DESKTOP });
    expect(placed.x).toBeGreaterThanOrEqual(0);
    expect(placed.x + 96).toBeLessThanOrEqual(DESKTOP.width);
    expect(placed.y + 96).toBeLessThanOrEqual(DESKTOP.height);
  });

  it("không có đích: đứng cạnh bong bóng, không ném lỗi", () => {
    const placed = placeMascot({
      target: null,
      bubble: rect(500, 300, 320, 160),
      viewport: DESKTOP,
    });
    expect(placed.flip).toBe(false);
  });
});

describe("flightPath (BR-08)", () => {
  it("16 điểm mẫu, đầu và cuối đúng, điểm giữa nâng lên phía trên", () => {
    const from = { x: 100, y: 500 };
    const to = { x: 600, y: 500 };
    const path = flightPath(from, to);
    expect(path.points).toHaveLength(16);
    expect(path.points[0]).toEqual(from);
    expect(path.points[15].x).toBeCloseTo(to.x);
    expect(path.points[15].y).toBeCloseTo(to.y);
    const mid = path.points[7];
    expect(mid.y).toBeLessThan(500);
  });

  it("thời lượng kẹp trong 400–700ms", () => {
    expect(flightPath({ x: 0, y: 0 }, { x: 5, y: 0 }).duration).toBeCloseTo(402, 5);
    expect(flightPath({ x: 0, y: 0 }, { x: 0, y: 0 }).duration).toBe(400);
    expect(flightPath({ x: 0, y: 0 }, { x: 500, y: 0 }).duration).toBe(600);
    expect(flightPath({ x: 0, y: 0 }, { x: 5000, y: 0 }).duration).toBe(700);
  });

  it("độ nâng tối đa 160px", () => {
    const path = flightPath({ x: 0, y: 1000 }, { x: 4000, y: 1000 });
    const minY = Math.min(...path.points.map((p) => p.y));
    expect(1000 - minY).toBeLessThanOrEqual(160);
  });
});

describe("targetVisibility / neo mép khi đích khuất (AC-05.5)", () => {
  it("thấy / ở trên / ở dưới, tính cả vùng thanh dính", () => {
    expect(targetVisibility(rect(0, 100, 50, 50), MOBILE)).toBe("visible");
    expect(targetVisibility(rect(0, -200, 50, 50), MOBILE)).toBe("above");
    expect(targetVisibility(rect(0, 900, 50, 50), MOBILE)).toBe("below");
    expect(targetVisibility(rect(0, 640, 50, 50), MOBILE, { top: 0, bottom: 56 })).toBe("below");
  });

  it("mép neo theo hướng của đích", () => {
    expect(edgeAnchorSide("above")).toBe("top");
    expect(edgeAnchorSide("below")).toBe("bottom");
  });
});

describe("chooseSide: né vùng quan trọng (BR-11)", () => {
  const avoid = [rect(0, 560, 375, 107)]; // thanh xác nhận dính đáy
  it("không đè → giữ phía ưu tiên", () => {
    const result = chooseSide({
      preferred: "top",
      bubbleAt: (side) => (side === "top" ? rect(16, 100, 343, 150) : rect(16, 400, 343, 150)),
      avoid,
    });
    expect(result).toEqual({ side: "top", anchoredToEdge: false });
  });

  it("phía ưu tiên đè → đổi phía kia", () => {
    const result = chooseSide({
      preferred: "bottom",
      bubbleAt: (side) => (side === "bottom" ? rect(16, 520, 343, 150) : rect(16, 100, 343, 150)),
      avoid,
    });
    expect(result).toEqual({ side: "top", anchoredToEdge: false });
  });

  it("cả hai phía đè → neo mép đối diện với vùng né", () => {
    const result = chooseSide({
      preferred: "bottom",
      bubbleAt: () => rect(16, 540, 343, 150),
      avoid,
    });
    expect(result).toEqual({ side: "top", anchoredToEdge: true });
  });
});

describe("hàm nhỏ", () => {
  it("center, rectsOverlap, gazeTo", () => {
    expect(center(rect(10, 20, 100, 40))).toEqual({ x: 60, y: 40 });
    expect(rectsOverlap(rect(0, 0, 10, 10), rect(5, 5, 10, 10))).toBe(true);
    expect(rectsOverlap(rect(0, 0, 10, 10), rect(10, 0, 10, 10))).toBe(false);
    const gaze = gazeTo({ x: 0, y: 0 }, { x: 10, y: 0 });
    expect(gaze.x).toBeCloseTo(1);
    expect(gaze.y).toBeCloseTo(0);
  });
});
