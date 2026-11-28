import { OG_SIZE, renderOgCard } from "@/components/brand/og-card";
import { OG_IMAGE } from "@/lib/site";

// Ảnh Open Graph chung cho mọi trang (design venue-browse 4.6, TL-10; thương hiệu ui-polish đợt 1):
// tạo lúc build, không gọi API. Trang con kế thừa ảnh này; trang cụm sân có ảnh riêng
// (app/venues/[slug]/opengraph-image.tsx).

export const alt = OG_IMAGE.alt;
export const size = OG_SIZE;
export const contentType = "image/png";

export default function OpengraphImage() {
  return renderOgCard({
    title: "Tối nay chơi ở đâu?",
    subtitle: "Xem giờ trống và đặt sân online trong một phút",
    chips: ["Bóng đá mini", "Pickleball", "Cầu lông"],
  });
}
