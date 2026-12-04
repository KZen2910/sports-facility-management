// Hình học thuần của lớp hướng dẫn (design 4.6): chỗ đứng của Rái Cá, đường bay, né vùng quan trọng,
// neo mép khi đích ra khỏi màn hình. Không đụng DOM nên test được bằng số.

export type Point = { x: number; y: number };
export type Rect = { left: number; top: number; width: number; height: number };
export type Viewport = { width: number; height: number };

export const MOBILE_MAX_WIDTH = 639;
export const MASCOT_SIZE_DESKTOP = 96;
export const MASCOT_SIZE_MOBILE = 64;
export const MASCOT_GAP = 8;

export const isMobileViewport = (viewport: Viewport): boolean => viewport.width <= MOBILE_MAX_WIDTH;
export const mascotSize = (viewport: Viewport): number =>
  isMobileViewport(viewport) ? MASCOT_SIZE_MOBILE : MASCOT_SIZE_DESKTOP;

export const center = (rect: Rect): Point => ({
  x: rect.left + rect.width / 2,
  y: rect.top + rect.height / 2,
});

export const rectsOverlap = (a: Rect, b: Rect): boolean =>
  a.left < b.left + b.width &&
  a.left + a.width > b.left &&
  a.top < b.top + b.height &&
  a.top + a.height > b.top;

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), Math.max(min, max));

export type MascotPlacement = {
  /** Góc trên-trái của khung Rái Cá (toạ độ viewport). */
  x: number;
  y: number;
  size: number;
  /** true = lật `scaleX(-1)` để tay chỉ về phía đích. */
  flip: boolean;
};

/**
 * Chỗ đứng của Rái Cá.
 * - Máy tính: góc bong bóng gần đích nhất, lệch ra ngoài 8px, không đè đích.
 * - Điện thoại: mép trái / phải của màn hình, phía KHÔNG có tâm đích, ngang mép trên bong bóng.
 * Không có đích (bước giữa màn hình): đứng ở mép trên bong bóng, bên trái.
 */
export function placeMascot(input: {
  target: Rect | null;
  bubble: Rect;
  viewport: Viewport;
}): MascotPlacement {
  const { target, bubble, viewport } = input;
  const size = mascotSize(viewport);
  const maxX = viewport.width - size;
  const maxY = viewport.height - size;
  const targetCenter = target ? center(target) : null;

  if (isMobileViewport(viewport)) {
    const onLeft = targetCenter ? targetCenter.x > viewport.width / 2 : true;
    const x = onLeft ? 0 : maxX;
    const y = clamp(bubble.top - size + 8, 0, maxY);
    const flip = targetCenter ? targetCenter.x < x + size / 2 : false;
    return { x, y, size, flip };
  }

  const bubbleCenter = center(bubble);
  const toRight = targetCenter ? targetCenter.x >= bubbleCenter.x : false;
  const toBelow = targetCenter ? targetCenter.y >= bubbleCenter.y : false;
  // Góc gần đích: ra ngoài bong bóng 8px
  const x = toRight ? bubble.left + bubble.width + MASCOT_GAP : bubble.left - size - MASCOT_GAP;
  let y = toBelow ? bubble.top + bubble.height - size : bubble.top;
  let placement: MascotPlacement = {
    x: clamp(x, 0, maxX),
    y: clamp(y, 0, maxY),
    size,
    flip: targetCenter ? targetCenter.x < clamp(x, 0, maxX) + size / 2 : false,
  };
  if (
    target &&
    rectsOverlap({ left: placement.x, top: placement.y, width: size, height: size }, target)
  ) {
    // Đè đích: lùi lên / xuống theo phía bong bóng rồi thử lại một lần
    y = toBelow ? bubble.top - size - MASCOT_GAP : bubble.top + bubble.height + MASCOT_GAP;
    placement = { ...placement, y: clamp(y, 0, maxY) };
  }
  return placement;
}

export type FlightPath = { points: Point[]; duration: number };

const FLIGHT_SAMPLES = 16;

/**
 * Đường bay Bézier bậc 2: điểm điều khiển = trung điểm dịch vuông góc lên trên `min(160, 0.35 × khoảng
 * cách)`; 16 điểm mẫu; thời lượng `clamp(400 + 0.4 × khoảng cách, 400, 700)` ms (BR-08).
 */
export function flightPath(from: Point, to: Point): FlightPath {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const distance = Math.hypot(dx, dy);
  const lift = Math.min(160, 0.35 * distance);
  const control: Point = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 - lift };
  const points: Point[] = [];
  for (let i = 0; i < FLIGHT_SAMPLES; i++) {
    const t = i / (FLIGHT_SAMPLES - 1);
    const u = 1 - t;
    points.push({
      x: u * u * from.x + 2 * u * t * control.x + t * t * to.x,
      y: u * u * from.y + 2 * u * t * control.y + t * t * to.y,
    });
  }
  return { points, duration: Math.min(700, Math.max(400, 400 + 0.4 * distance)) };
}

export type EdgeSide = "top" | "bottom";

/** Đích đang thấy được, hay nằm phía trên / dưới vùng nhìn (trừ phần bị thanh dính che). */
export function targetVisibility(
  target: Rect,
  viewport: Viewport,
  insets: { top: number; bottom: number } = { top: 0, bottom: 0 },
): "visible" | "above" | "below" {
  if (target.top + target.height <= insets.top) return "above";
  if (target.top >= viewport.height - insets.bottom) return "below";
  return "visible";
}

/**
 * Chọn phía đặt bong bóng (trên / dưới đích) để không đè vùng cần né. `bubbleAt(side)` trả hình chữ
 * nhật bong bóng nếu đặt ở phía đó. Ưu tiên `preferred`; đè thì thử phía kia; cả hai đều đè → neo mép.
 */
export function chooseSide(input: {
  preferred: EdgeSide;
  bubbleAt: (side: EdgeSide) => Rect;
  avoid: readonly Rect[];
}): { side: EdgeSide; anchoredToEdge: boolean } {
  const other: EdgeSide = input.preferred === "top" ? "bottom" : "top";
  const clear = (side: EdgeSide) => {
    const bubble = input.bubbleAt(side);
    return !input.avoid.some((rect) => rectsOverlap(bubble, rect));
  };
  if (clear(input.preferred)) return { side: input.preferred, anchoredToEdge: false };
  if (clear(other)) return { side: other, anchoredToEdge: false };
  // Vẫn đè: neo mép đối diện với vùng cần né (vùng né ở dưới thì lên trên)
  const first = input.avoid.find((rect) => rectsOverlap(input.bubbleAt(input.preferred), rect));
  const avoidBelow = first ? first.top > 0 : false;
  return { side: avoidBelow ? "top" : "bottom", anchoredToEdge: true };
}

/** Bong bóng neo mép khi đích khuất: phía của mép trùng hướng đích. */
export function edgeAnchorSide(visibility: "above" | "below"): EdgeSide {
  return visibility === "above" ? "top" : "bottom";
}

/** Vị trí tâm Rái Cá để nhìn về đích (gaze −1..1 theo mỗi trục). */
export function gazeTo(from: Point, target: Point): { x: number; y: number } {
  const dx = target.x - from.x;
  const dy = target.y - from.y;
  const length = Math.hypot(dx, dy) || 1;
  return { x: dx / length, y: dy / length };
}
