import { ImageResponse } from "next/og";
import { LOGO_COLORS } from "@/components/brand/logo";
import { logoSvgDataUri } from "@/components/brand/logo-svg";

// Biểu tượng khi thêm vào màn hình chính iOS (180×180, design-direction mục 5): logo mẫu B (ô xanh sân cỏ,
// chữ S trắng, bóng vàng) tràn khung vì iOS tự bo góc. Sinh lúc build bằng ImageResponse, không cần file PNG trong repo.

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex" }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse (Satori) chỉ nhận <img> */}
      <img
        src={logoSvgDataUri(LOGO_COLORS.turf, LOGO_COLORS.white, false)}
        width={180}
        height={180}
        alt=""
      />
    </div>,
    size,
  );
}
