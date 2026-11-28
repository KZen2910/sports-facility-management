import type { MascotAnimator } from "../animator";
import { rightArmDegrees } from "../pose";

// Ghi tham số linh vật 2.5D vào DOM: CSS custom properties trên phần tử gốc (các bộ phận dùng
// var() trong style) và đường miệng (path cần thuộc tính `d`, Safari chưa hỗ trợ CSS `d`). Chạy
// trong vòng requestAnimationFrame, không qua React.

const num = (value: number) => String(Math.round(value * 1000) / 1000);

/** Đường miệng (viewBox 200): khoé miệng cố định, độ cong theo mouthCurve, độ mở theo mouthOpen. */
export function mouthPath(curve: number, open: number): string {
  const top = 100 + 8 * curve;
  const bottom = top + 3 + 20 * Math.max(0, open);
  return `M91 100 Q100 ${num(top)} 109 100 Q100 ${num(bottom)} 91 100Z`;
}

export function applyFlat(
  root: SVGSVGElement,
  mouth: SVGPathElement | null,
  animator: Pick<MascotAnimator, "view" | "pose" | "gaze">,
): void {
  const { view: f, pose: p, gaze: g } = animator;
  const set = (name: string, value: number) => root.style.setProperty(name, num(value));
  set("--eye-open", f.eyeOpen);
  set("--brow-raise", f.browRaise);
  set("--brow-tilt", f.browTilt);
  set("--mouth-open", f.mouthOpen);
  set("--mouth-curve", f.mouthCurve);
  set("--ear-droop", f.earDroop);
  set("--sweat", f.sweat);
  set("--blush", f.blush);
  set("--head-tilt", f.headTilt);
  set("--gaze-x", g.x);
  set("--gaze-y", g.y);
  set("--bob", p.bob);
  set("--tail", p.tailWag);
  set("--arm-raise", p.armRaise);
  set("--arm-wave", p.armWave);
  set("--arm-point", p.armPoint);
  set("--arm-r", rightArmDegrees(p));
  set("--chin", p.chin);
  set("--toss", p.toss);
  set("--bounce", p.bounce);
  set("--nod", p.nod);
  if (mouth) {
    mouth.setAttribute("d", mouthPath(f.mouthCurve, f.mouthOpen));
    mouth.setAttribute("fill-opacity", num(Math.min(1, f.mouthOpen * 6)));
  }
}
