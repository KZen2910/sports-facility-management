import { LOGO_CIRCLE, LOGO_PATHS } from "./logo";

// Logo dạng chuỗi SVG cho ảnh sinh bằng ImageResponse (apple-icon, ảnh Open Graph). Satori không đọc
// được biến CSS nên màu ghi thẳng mã hex, khớp token trong globals.css.

export const BRAND_COLORS = {
  turf: "#0F6B3A",
  turfStrong: "#0A4A28",
  chalk: "#F3F1E7",
  flag: "#E3A008",
  ink: "#10231A",
} as const;

/** SVG 24×24 của biểu tượng, nét màu `stroke`. */
export const logoSvg = (stroke: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">` +
  `<path d="${LOGO_PATHS.field}"/><path d="${LOGO_PATHS.midline}"/>` +
  `<circle cx="${LOGO_CIRCLE.cx}" cy="${LOGO_CIRCLE.cy}" r="${LOGO_CIRCLE.r}"/>` +
  `<path d="${LOGO_PATHS.calendar}" stroke-width="1.5"/><path d="${LOGO_PATHS.check}" stroke-width="1.5"/></svg>`;

export const logoSvgDataUri = (stroke: string): string =>
  `data:image/svg+xml;base64,${Buffer.from(logoSvg(stroke)).toString("base64")}`;
