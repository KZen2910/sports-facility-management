import type { MetadataRoute } from "next";
import { getSitemapVenues } from "@/features/browse/server";
import { absoluteUrl, getSiteUrl } from "@/lib/site";

// Sitemap (design venue-browse 4.5, AC-05.4): trang chủ, /venues và mọi cụm hiển thị. Không gọi API
// lúc build (CI không có API): render mỗi request, dữ liệu API cache 5 phút (dùng chung với
// getVenue, TB-1). API lỗi → ném lỗi (Next trả 500, Google thử lại) thay vì trả sitemap thiếu.
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const venues = await getSitemapVenues();
  const site = getSiteUrl();
  return [
    { url: absoluteUrl("/", site), changeFrequency: "daily", priority: 1 },
    { url: absoluteUrl("/venues", site), changeFrequency: "daily", priority: 0.8 },
    ...venues.map((venue) => ({
      url: absoluteUrl(`/venues/${venue.slug}`, site),
      lastModified: new Date(venue.updatedAt),
      changeFrequency: "weekly" as const,
      priority: 0.7,
    })),
  ];
}
