// Đường dẫn có hình động của chủ đề Tết (tet-theme design 4.6): dùng chung cho cổng nạp hiệu ứng
// (components/theme/tet/gsap-gate.ts) và SeasonEffects (gỡ mốc `data-tet-fx` khi rời). File nhỏ, không import gì.

const FX_EXACT = new Set(["/", "/venues", "/booking/new"]);

/** Đường dẫn có hình động: `/`, `/venues`, `/venues/[slug]`, `/booking/new`. */
export function fxPath(pathname: string): boolean {
  return FX_EXACT.has(pathname) || /^\/venues\/[^/]+$/.test(pathname);
}
