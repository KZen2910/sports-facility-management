import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { siteConfig } from "@/lib/site";

// Ảnh Open Graph chung cho mọi trang (design venue-browse 4.6, TL-10): tạo lúc build, không gọi API.
// Font Be Vietnam Pro (OFL, src/assets/fonts/OFL.txt) để có dấu tiếng Việt; minh hoạ môn là SVG tự vẽ
// trong public/images/sports. Trang con kế thừa ảnh này.

export const alt = `${siteConfig.name} – Đặt sân bóng đá mini, pickleball, cầu lông online`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const fontDir = join(process.cwd(), "src/assets/fonts");
const sportDir = join(process.cwd(), "public/images/sports");

const SPORTS = [
  { file: "bong-da.svg", label: "Bóng đá mini" },
  { file: "pickleball.svg", label: "Pickleball" },
  { file: "cau-long.svg", label: "Cầu lông" },
] as const;

export default async function OpengraphImage() {
  const [bold, regular, ...sportSvgs] = await Promise.all([
    readFile(join(fontDir, "BeVietnamPro-Bold.ttf")),
    readFile(join(fontDir, "BeVietnamPro-Regular.ttf")),
    ...SPORTS.map((sport) => readFile(join(sportDir, sport.file), "base64")),
  ]);

  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: 64,
        background: "#ffffff",
        color: "#171717",
        fontFamily: "Be Vietnam Pro",
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <div style={{ fontSize: 32, color: "#047857", fontWeight: 700 }}>{siteConfig.name}</div>
        <div style={{ fontSize: 60, fontWeight: 700, lineHeight: 1.15 }}>
          Đặt sân thể thao online, xem giờ trống ngay
        </div>
        <div style={{ fontSize: 28, color: "#525252" }}>
          Giá theo khung giờ, đặt một lần hoặc định kỳ hằng tuần
        </div>
      </div>
      <div style={{ display: "flex", gap: 24 }}>
        {SPORTS.map((sport, index) => (
          <div
            key={sport.file}
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 8,
              padding: 12,
              border: "2px solid #e5e5e5",
              borderRadius: 16,
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse (Satori) chỉ nhận <img> */}
            <img
              src={`data:image/svg+xml;base64,${sportSvgs[index]}`}
              width={320}
              height={180}
              alt=""
            />
            <div style={{ fontSize: 24, fontWeight: 700 }}>{sport.label}</div>
          </div>
        ))}
      </div>
    </div>,
    {
      ...size,
      fonts: [
        { name: "Be Vietnam Pro", data: regular, style: "normal", weight: 400 },
        { name: "Be Vietnam Pro", data: bold, style: "normal", weight: 700 },
      ],
    },
  );
}
