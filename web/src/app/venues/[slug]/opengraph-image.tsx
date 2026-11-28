import { OG_SIZE, renderOgCard } from "@/components/brand/og-card";
import { getVenue } from "@/features/browse/server";
import { formatPricePerHour } from "@/lib/format";
import { siteConfig } from "@/lib/site";

// Ảnh Open Graph riêng mỗi cụm sân (design-direction mục 5): tên cụm sân trên nền mặt sân, địa chỉ,
// chip môn và giá từ. Dữ liệu lấy qua getVenue (data cache 5 phút, cùng trang chi tiết). Cụm không
// tồn tại → ảnh chung của trang web.

export const alt = `Cụm sân trên ${siteConfig.name}`;
export const size = OG_SIZE;
export const contentType = "image/png";
export const revalidate = 300;

export default async function VenueOpengraphImage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const venue = await getVenue(slug).catch(() => null);
  if (!venue) {
    return renderOgCard({ title: "Tối nay chơi ở đâu?", subtitle: siteConfig.description });
  }
  const chips = venue.sports.map((sport) => sport.name);
  if (venue.fromPrice !== null) chips.push(`Từ ${formatPricePerHour(venue.fromPrice)}`);
  return renderOgCard({ title: venue.name, subtitle: venue.address, chips });
}
