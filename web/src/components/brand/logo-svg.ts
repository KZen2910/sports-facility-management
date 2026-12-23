import { LOGO_COLORS, LOGO_SHAPES } from "./logo";

// Logo dạng chuỗi SVG cho ảnh sinh bằng ImageResponse (apple-icon, ảnh Open Graph) và file tĩnh
// (app/icon.svg, icon PWA). Satori không đọc được biến CSS nên màu ghi thẳng mã hex, khớp token trong
// globals.css.

export const BRAND_COLORS = {
  turf: "#0F6B3A",
  turfStrong: "#0A4A28",
  chalk: "#F3F1E7",
  flag: "#E3A008",
  ink: "#10231A",
} as const;

/**
 * SVG 32×32 của biểu tượng: ô `tile`, chữ S màu `stroke`, bóng vàng. `rounded` false →
 * ô vuông tràn khung (icon maskable, apple-icon do hệ điều hành tự bo).
 */
export const logoSvg = (
  tile: string = LOGO_COLORS.turf,
  stroke: string = LOGO_COLORS.white,
  rounded = true,
): string => {
  const { tile: t, curve, curveWidth, ball } = LOGO_SHAPES;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" fill="none">` +
    `<rect width="${t.width}" height="${t.height}" rx="${rounded ? t.rx : 0}" fill="${tile}"/>` +
    `<path d="${curve}" stroke="${stroke}" stroke-width="${curveWidth}" stroke-linecap="round" stroke-linejoin="round"/>` +
    `<circle cx="${ball.cx}" cy="${ball.cy}" r="${ball.r}" fill="${LOGO_COLORS.ball}"/></svg>`
  );
};

export const logoSvgDataUri = (tile?: string, stroke?: string, rounded?: boolean): string =>
  `data:image/svg+xml;base64,${Buffer.from(logoSvg(tile, stroke, rounded)).toString("base64")}`;
