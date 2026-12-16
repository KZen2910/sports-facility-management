// Toán phóng / kéo / vuốt của khung xem ảnh (venue-lightbox, design 4.4). Hàm thuần, không đụng DOM.
// Toạ độ tính so với TÂM khung ảnh (x sang phải, y xuống dưới), đơn vị px.

export const MIN_SCALE = 1;
export const MAX_SCALE = 3;
export const ZOOM_STEPS = [1, 2, 3] as const;
export const DOUBLE_TAP_SCALE = 2;
export const SWIPE_PX = 50;
export const AXIS_LOCK_PX = 10;
export const TAP_SLOP_PX = 10;
export const DOUBLE_TAP_MS = 300;
export const DOUBLE_TAP_PX = 30;
export const SNAP_TO_ONE = 1.05;

export type Point = { x: number; y: number };
export type Size = { w: number; h: number };
export type Transform = { x: number; y: number; s: number };
/** Kích thước vùng nhìn (stage) và khung ảnh ở mức 1x. */
export type Bounds = { frame: Size; stage: Size };

export const IDENTITY: Transform = { x: 0, y: 0, s: 1 };

export const clampScale = (s: number): number => Math.min(MAX_SCALE, Math.max(MIN_SCALE, s));

/** Ảnh nhỏ hơn vùng nhìn theo một trục thì không có chỗ để kéo (0). */
const maxPan = (scaledSize: number, stageSize: number): number =>
  Math.max(0, (scaledSize - stageSize) / 2);

/** Kẹp vị trí để ảnh không bị kéo ra ngoài mép (AC-03.1). */
export function clampPan(t: Transform, { frame, stage }: Bounds): Transform {
  const mx = maxPan(t.s * frame.w, stage.w);
  const my = maxPan(t.s * frame.h, stage.h);
  return {
    x: Math.min(mx, Math.max(-mx, t.x)) + 0,
    y: Math.min(my, Math.max(-my, t.y)) + 0,
    s: t.s,
  };
}

/** Đổi mức phóng nhưng giữ điểm `p` (toạ độ so với tâm khung) đứng yên trên màn hình. */
export function zoomAt(t: Transform, nextScale: number, p: Point, bounds: Bounds): Transform {
  const s = clampScale(nextScale);
  const ratio = s / t.s;
  return clampPan({ x: p.x - (p.x - t.x) * ratio, y: p.y - (p.y - t.y) * ratio, s }, bounds);
}

export type PinchSample = { d: number; mid: Point };

/** Chụm hai ngón: phóng theo tỉ lệ khoảng cách, neo ở trung điểm lúc bắt đầu, rồi dịch theo trung điểm. */
export function pinch(
  t0: Transform,
  start: PinchSample,
  now: PinchSample,
  bounds: Bounds,
): Transform {
  const s = clampScale(t0.s * (start.d > 0 ? now.d / start.d : 1));
  const ratio = s / t0.s;
  return clampPan(
    {
      x: start.mid.x - (start.mid.x - t0.x) * ratio + (now.mid.x - start.mid.x),
      y: start.mid.y - (start.mid.y - t0.y) * ratio + (now.mid.y - start.mid.y),
      s,
    },
    bounds,
  );
}

const EPS = 1e-6;

/** Bậc phóng kế tiếp trong ZOOM_STEPS (2,4 → 3; ở 3x ở lại 3). */
export const stepUp = (s: number): number => ZOOM_STEPS.find((v) => v > s + EPS) ?? MAX_SCALE;

/** Bậc thu nhỏ kế tiếp (2,4 → 2; ở 1x ở lại 1). */
export const stepDown = (s: number): number =>
  [...ZOOM_STEPS].reverse().find((v) => v < s - EPS) ?? MIN_SCALE;

export type SwipeResult = "next" | "prev" | "stay";

/** Vuốt ngang đủ 50px và ngang trội hơn dọc mới chuyển ảnh; ở đầu / cuối danh sách thì ở lại. */
export function swipeResult(dx: number, dy: number, index: number, count: number): SwipeResult {
  if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) <= Math.abs(dy)) return "stay";
  if (dx < 0) return index < count - 1 ? "next" : "stay";
  return index > 0 ? "prev" : "stay";
}

export type Tap = { t: number; x: number; y: number };

/** Hai lần chạm trong 300ms và cách nhau không quá 30px. */
export function isDoubleTap(prev: Tap | null, now: Tap): boolean {
  if (!prev) return false;
  return (
    now.t - prev.t <= DOUBLE_TAP_MS && Math.hypot(now.x - prev.x, now.y - prev.y) <= DOUBLE_TAP_PX
  );
}

/** Ở đầu / cuối danh sách, track chỉ đi theo ngón một phần ba (cản lại). */
export const resistDrag = (dx: number, index: number, count: number): number =>
  (dx > 0 && index === 0) || (dx < 0 && index === count - 1) ? dx / 3 : dx;
