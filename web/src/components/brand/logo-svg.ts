import { BRAND_COLORS } from "./brand-colors";
import { LOGO_SHAPES } from "./logo-shapes";

// Logo dạng chuỗi SVG cho ảnh sinh bằng ImageResponse (apple-icon, ảnh Open Graph) và file tĩnh
// (app/icon.svg, icon PWA). Satori không đọc được biến CSS nên màu ghi thẳng mã hex.

export { BRAND_COLORS };

export type LogoSvgOptions = {
  /** Màu ô nền (mặc định sân cỏ). */
  tile?: string;
  /** Màu chữ S và viền bóng (mặc định trắng). */
  stroke?: string;
  /** false → ô vuông tràn khung (icon maskable, apple-icon do hệ điều hành tự bo). */
  rounded?: boolean;
};

/** SVG 32×32 của biểu tượng: ô `tile`, chữ S màu `stroke`, bóng vàng viền `stroke`. */
export const logoSvg = ({
  tile = BRAND_COLORS.turf,
  stroke = BRAND_COLORS.white,
  rounded = true,
}: LogoSvgOptions = {}): string => {
  const { tile: t, curve, curveWidth, ball, ballRing } = LOGO_SHAPES;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" fill="none">` +
    `<rect width="${t.width}" height="${t.height}" rx="${rounded ? t.rx : 0}" fill="${tile}"/>` +
    `<path d="${curve}" stroke="${stroke}" stroke-width="${curveWidth}" stroke-linecap="round" stroke-linejoin="round"/>` +
    `<circle cx="${ball.cx}" cy="${ball.cy}" r="${ball.r}" fill="${BRAND_COLORS.ball}" stroke="${stroke}" stroke-width="${ballRing}"/></svg>`
  );
};

export const logoSvgDataUri = (options?: LogoSvgOptions): string =>
  `data:image/svg+xml;base64,${Buffer.from(logoSvg(options)).toString("base64")}`;
