import { formatOpeningHours, formatPricePerHour } from "@/lib/format";
import { resolveVenueImage } from "@/lib/venue-images";
import { hasFilters, type VenueSearch } from "./search-params";
import type { PublicVenue } from "./types";

// Tiêu đề, mô tả, canonical, JSON-LD của trang tra cứu (design venue-browse 4.3, 4.4, AC-05.2,
// AC-05.3). Hàm thuần, có test (TC-113, TC-114, TC-132).

export const DESCRIPTION_MAX = 160;
const ELLIPSIS = "…";

type VenueMeta = Pick<PublicVenue, "name" | "address" | "description" | "openTime" | "closeTime">;

/** "<Tên> – Đặt sân online, giá từ 120.000 ₫/giờ"; không giá → bỏ vế giá. */
export const venueTitle = (venue: Pick<PublicVenue, "name" | "fromPrice">): string =>
  venue.fromPrice === null
    ? `${venue.name} – Đặt sân online`
    : `${venue.name} – Đặt sân online, giá từ ${formatPricePerHour(venue.fromPrice)}`;

/**
 * Mô tả cho thẻ meta (Q-QA-12): NFC, gộp mọi khoảng trắng / xuống dòng thành 1 dấu cách, trim; đếm
 * theo ký tự NFC. ≤ 160 → giữ nguyên. > 160 → tổng kể cả "…" ≤ 160: lấy 159 ký tự, lùi về dấu cách
 * cuối, bỏ dấu câu / khoảng trắng thừa ở cuối rồi thêm "…"; không có dấu cách → cắt cứng 159 + "…".
 * Mô tả rỗng → "<tên> tại <địa chỉ>, mở cửa 06:00 – 23:00".
 */
export function venueDescription(venue: VenueMeta): string {
  const text = (venue.description ?? "").normalize("NFC").replace(/\s+/g, " ").trim();
  if (text === "") {
    return `${venue.name} tại ${venue.address}, mở cửa ${formatOpeningHours(venue.openTime, venue.closeTime)}`;
  }
  const chars = Array.from(text);
  if (chars.length <= DESCRIPTION_MAX) return text;

  const head = chars.slice(0, DESCRIPTION_MAX - 1);
  const lastSpace = head.lastIndexOf(" ");
  if (lastSpace <= 0) return `${head.join("")}${ELLIPSIS}`;
  const cut = head
    .slice(0, lastSpace)
    .join("")
    .replace(/[\s.,;:!?…–-]+$/u, "");
  return `${cut}${ELLIPSIS}`;
}

/**
 * Canonical của /venues (TL-7, Q-QA-07): có bộ lọc → "/venues"; không lọc, trang thực 1 → "/venues";
 * không lọc, trang thực ≥ 2 → "/venues?page=<trang thực>" (`actualPage` = meta.page API đã kẹp).
 */
export function venuesCanonical(search: VenueSearch, actualPage: number): string {
  if (hasFilters(search) || actualPage <= 1) return "/venues";
  return `/venues?page=${actualPage}`;
}

const DAYS_OF_WEEK = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
] as const;

/**
 * JSON-LD SportsActivityLocation (AC-05.3). "24:00" → "23:59" (schema.org không nhận 24:00).
 * `image`: có ảnh bìa dùng được → [URL tuyệt đối của ảnh bìa (Cloudinary hoặc `${siteUrl}/venues/<key>.webp`),
 * ảnh Open Graph]; không có hoặc URL lạ → chỉ ảnh Open Graph. Ảnh OG vẫn là thẻ tự vẽ (Q8).
 */
export function venueJsonLd(
  venue: Pick<
    PublicVenue,
    | "slug"
    | "name"
    | "address"
    | "description"
    | "openTime"
    | "closeTime"
    | "fromPrice"
    | "coverImage"
  >,
  siteUrl: string,
): Record<string, unknown> {
  const closes = venue.closeTime === "24:00" ? "23:59" : venue.closeTime;
  const ogImage = `${siteUrl}/venues/${venue.slug}/opengraph-image`;
  const cover = resolveVenueImage(venue.coverImage, { venueName: venue.name });
  return {
    "@context": "https://schema.org",
    "@type": "SportsActivityLocation",
    name: venue.name,
    description: venueDescription(venue),
    url: `${siteUrl}/venues/${venue.slug}`,
    image: cover
      ? [cover.source === "upload" ? cover.src : `${siteUrl}${cover.src}`, ogImage]
      : ogImage,
    address: {
      "@type": "PostalAddress",
      streetAddress: venue.address,
      addressCountry: "VN",
    },
    openingHoursSpecification: DAYS_OF_WEEK.map((day) => ({
      "@type": "OpeningHoursSpecification",
      dayOfWeek: `https://schema.org/${day}`,
      opens: venue.openTime,
      closes,
    })),
    ...(venue.fromPrice !== null && {
      priceRange: `Từ ${formatPricePerHour(venue.fromPrice)}`,
    }),
  };
}

/** Chuỗi JSON an toàn để đặt trong <script>: mọi "<" thành "<" (BR-11, BR-12). */
export const serializeJsonLd = (data: unknown): string =>
  JSON.stringify(data).replace(/</g, "\\u003c");
