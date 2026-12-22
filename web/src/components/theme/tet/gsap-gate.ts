// Cổng nạp hiệu ứng Tết (tet-theme design 4.6, ADR-0037): chỉ khi Tết + SITE_FX + đường dẫn có hình động +
// không giảm chuyển động + tab đang hiện + sau `load`. File này KHÔNG import gsap (JS ban đầu không được chứa
// GreenSock): chunk `./fx` mới import, và chỉ nạp bằng import() động khi cổng mở. Lỗi nạp → trả null, mọi
// thứ giữ trạng thái tĩnh. Quy ước cho E2E: `html[data-tet-fx="ready"]` khi chunk GSAP sẵn sàng, mỗi hoạt cảnh
// xong gắn `data-tet-fx-done="<tên>"` lên phần tử của nó.

export type GateEnv = {
  season: string | null;
  scope: string | null;
  pathname: string;
  reducedMotion: boolean;
  visible: boolean;
  loaded: boolean;
};

const FX_EXACT = new Set(["/", "/venues", "/booking/new"]);

/** Đường dẫn có hình động: `/`, `/venues`, `/venues/[slug]`, `/booking/new`. */
export function fxPath(pathname: string): boolean {
  return FX_EXACT.has(pathname) || /^\/venues\/[^/]+$/.test(pathname);
}

/** Điều kiện của cổng (hàm thuần để test từng điều kiện). */
export function fxAllowed(env: GateEnv): boolean {
  return (
    env.season === "tet" &&
    env.scope === "site_fx" &&
    fxPath(env.pathname) &&
    !env.reducedMotion &&
    env.visible &&
    env.loaded
  );
}

export function readGateEnv(): GateEnv {
  const html = document.documentElement;
  return {
    season: html.getAttribute("data-season"),
    scope: html.getAttribute("data-season-scope"),
    pathname: window.location.pathname,
    // Không có matchMedia (môi trường lạ) → coi như giảm chuyển động: cổng đóng, hình giữ trạng thái tĩnh
    reducedMotion:
      typeof window.matchMedia !== "function" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    visible: document.visibilityState === "visible",
    loaded: document.readyState === "complete",
  };
}

export const gateOpen = (): boolean => fxAllowed(readGateEnv());

type Fx = typeof import("./fx");
type Fireworks = typeof import("./fireworks");

let fxPromise: Promise<Fx | null> | null = null;
let fwPromise: Promise<Fireworks | null> | null = null;

/** Chunk GSAP (một lần). Cổng đóng hoặc lỗi nạp → null. */
export function loadFx(): Promise<Fx | null> {
  if (!gateOpen()) return Promise.resolve(null);
  fxPromise ??= import("./fx")
    .then((module) => {
      document.documentElement.setAttribute("data-tet-fx", "ready");
      return module;
    })
    .catch(() => null);
  return fxPromise;
}

/** Chunk pháo hoa canvas, cùng điều kiện cổng nhưng không cần GSAP. */
export function loadFireworks(): Promise<Fireworks | null> {
  if (!gateOpen()) return Promise.resolve(null);
  fwPromise ??= import("./fireworks").catch(() => null);
  return fwPromise;
}

/** Chờ chunk GSAP tối đa `ms`; quá hạn → null (hình hiện sẵn ở trạng thái cuối). */
export function loadFxWithin(ms: number): Promise<Fx | null> {
  return Promise.race([
    loadFx(),
    new Promise<null>((resolve) => window.setTimeout(() => resolve(null), ms)),
  ]);
}

/** Tải trước (không đợi kết quả), vd khi vào /booking/new để lì xì có sẵn lúc đặt xong. */
export function warmFx(): void {
  void loadFx();
  void loadFireworks();
}

export function resetGateForTest(): void {
  fxPromise = null;
  fwPromise = null;
}
