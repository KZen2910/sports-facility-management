import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { BRAND_COLORS, logoSvgDataUri } from "./logo-svg";

// Ảnh Open Graph 1200×630 theo thương hiệu (design-direction mục 5): nền mặt sân, khung sân nét phấn,
// logo, tiêu đề Barlow Condensed. Dùng cho app/opengraph-image.tsx (ảnh chung) và
// app/venues/[slug]/opengraph-image.tsx (tên cụm sân). Font OFL trong src/assets/fonts (Satori cần
// file TTF để có dấu tiếng Việt).

export const OG_SIZE = { width: 1200, height: 630 } as const;

const fontDir = join(process.cwd(), "src/assets/fonts");

/** Khung sân nét phấn 1200×630 (cùng bố cục PitchLines của hero trang chủ). */
const PITCH_SVG =
  `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" fill="none" stroke="${BRAND_COLORS.chalk}" stroke-opacity="0.45" stroke-width="3">` +
  `<rect x="24" y="24" width="1152" height="582" rx="10"/><path d="M600 24v582"/>` +
  `<circle cx="600" cy="315" r="110"/><circle cx="600" cy="315" r="5" fill="${BRAND_COLORS.chalk}"/>` +
  `<rect x="24" y="200" width="120" height="230"/><rect x="24" y="260" width="48" height="110"/>` +
  `<rect x="1056" y="200" width="120" height="230"/><rect x="1128" y="260" width="48" height="110"/></svg>`;

const PITCH_URI = `data:image/svg+xml;base64,${Buffer.from(PITCH_SVG).toString("base64")}`;

type OgCardProps = {
  /** Dòng tiêu đề lớn (Barlow Condensed 700). */
  title: string;
  /** Dòng phụ (Be Vietnam Pro). */
  subtitle?: string;
  /** Các chip nhỏ cuối ảnh (môn, giá). */
  chips?: readonly string[];
};

export async function renderOgCard({ title, subtitle, chips = [] }: OgCardProps) {
  const [heading, bold, regular] = await Promise.all([
    readFile(join(fontDir, "BarlowCondensed-Bold.ttf")),
    readFile(join(fontDir, "BeVietnamPro-Bold.ttf")),
    readFile(join(fontDir, "BeVietnamPro-Regular.ttf")),
  ]);

  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        position: "relative",
        background: BRAND_COLORS.turf,
        color: BRAND_COLORS.chalk,
        fontFamily: "Be Vietnam Pro",
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse (Satori) chỉ nhận <img> */}
      <img
        src={PITCH_URI}
        width={OG_SIZE.width}
        height={OG_SIZE.height}
        alt=""
        style={{ position: "absolute", top: 0, left: 0 }}
      />
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          width: "100%",
          padding: "72px 96px 72px 184px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse (Satori) chỉ nhận <img> */}
          <img
            src={logoSvgDataUri({ tile: BRAND_COLORS.chalk, stroke: BRAND_COLORS.turf })}
            width={64}
            height={64}
            alt=""
          />
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <span
              style={{
                fontFamily: "Barlow Condensed",
                fontSize: 44,
                fontWeight: 700,
                lineHeight: 1,
              }}
            >
              sports-facility
            </span>
            <span style={{ fontSize: 20, letterSpacing: "0.26em", lineHeight: 1 }}>management</span>
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 16, maxWidth: 880 }}>
          <div
            style={{
              fontFamily: "Barlow Condensed",
              fontSize: title.length > 32 ? 80 : 96,
              fontWeight: 700,
              lineHeight: 1.02,
              letterSpacing: "-0.01em",
            }}
          >
            {title}
          </div>
          {subtitle && <div style={{ fontSize: 30, lineHeight: 1.35 }}>{subtitle}</div>}
        </div>
        <div style={{ display: "flex", gap: 12 }}>
          {chips.map((chip) => (
            <div
              key={chip}
              style={{
                display: "flex",
                padding: "8px 20px",
                borderRadius: 999,
                background: BRAND_COLORS.turfStrong,
                fontSize: 24,
                fontWeight: 700,
              }}
            >
              {chip}
            </div>
          ))}
        </div>
      </div>
    </div>,
    {
      ...OG_SIZE,
      fonts: [
        { name: "Barlow Condensed", data: heading, style: "normal", weight: 700 },
        { name: "Be Vietnam Pro", data: regular, style: "normal", weight: 400 },
        { name: "Be Vietnam Pro", data: bold, style: "normal", weight: 700 },
      ],
    },
  );
}
