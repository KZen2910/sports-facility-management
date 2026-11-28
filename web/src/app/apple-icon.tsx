import { ImageResponse } from "next/og";
import { BRAND_COLORS, logoSvgDataUri } from "@/components/brand/logo-svg";

// Biểu tượng khi thêm vào màn hình chính iOS (180×180, design-direction mục 5): nền mặt sân, logo nét
// phấn. Sinh lúc build bằng ImageResponse, không cần file PNG trong repo.

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: BRAND_COLORS.turf,
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse (Satori) chỉ nhận <img> */}
      <img src={logoSvgDataUri(BRAND_COLORS.chalk)} width={128} height={128} alt="" />
    </div>,
    size,
  );
}
