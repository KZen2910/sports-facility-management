// Sinh lại icon logo từ cùng nguồn với giao diện (components/brand/logo-shapes.ts, logo-svg.ts):
// app/icon.svg và 3 PNG trong public/icons. Chạy: `npx jiti scripts/gen-icons.ts` (ở thư mục web/).
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { BRAND_COLORS } from "../src/components/brand/brand-colors";
import { logoSvg } from "../src/components/brand/logo-svg";
import { LOGO_SHAPES } from "../src/components/brand/logo-shapes";

const root = join(__dirname, "..");
const svg = logoSvg();
writeFileSync(join(root, "src/app/icon.svg"), svg);

const png = async (input: string, size: number, file: string) =>
  sharp(Buffer.from(input), { density: 72 * (size / 32) * 2 })
    .resize(size, size)
    .png()
    .toFile(join(root, "public/icons", file));

// Icon maskable: nền tràn khung, biểu tượng thu còn 64% ở giữa (vùng an toàn của Android)
const inner = logoSvg({ rounded: false }).replace(/^<svg[^>]*>|<rect[^>]*\/>|<\/svg>$/g, "");
const maskable =
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" fill="none">` +
  `<rect width="${LOGO_SHAPES.tile.width}" height="${LOGO_SHAPES.tile.height}" fill="${BRAND_COLORS.turf}"/>` +
  `<g transform="translate(5.76 5.76) scale(0.64)">${inner}</g></svg>`;

await png(svg, 192, "icon-192.png");
await png(svg, 512, "icon-512.png");
await png(maskable, 512, "icon-maskable-512.png");
