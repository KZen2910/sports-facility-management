import Link from "next/link";
import { Clock, MapPin } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { formatOpeningHours, formatPricePerHour } from "@/lib/format";
import { sportImage } from "../sport-image";
import { SportIllustration } from "./sport-illustration";
import type { PublicVenueCard } from "../types";

// Thẻ cụm sân dùng chung cho trang chủ và /venues (design venue-browse 4.2, Figma VenueCard).
// Server Component: cả thẻ là một link, ảnh minh hoạ theo môn đầu tiên.

type VenueCardProps = {
  venue: PublicVenueCard;
  /** Ngày đang lọc ở /venues: link mang `?date=` để trang chi tiết mở đúng ngày (AC-02.4). */
  date?: string;
  /** /venues hiện thêm giờ mở cửa. */
  showHours?: boolean;
};

export function VenueCard({ venue, date, showHours = false }: VenueCardProps) {
  const image = sportImage(venue.sports[0]?.name);
  const href = date ? `/venues/${venue.slug}?date=${date}` : `/venues/${venue.slug}`;
  return (
    <article className="group relative flex h-full flex-col overflow-hidden rounded-xl border bg-card shadow-xs transition-shadow focus-within:ring-2 focus-within:ring-ring hover:shadow-md">
      <SportIllustration
        imageKey={image.key}
        label={image.alt}
        className="aspect-video w-full bg-muted"
      />
      <div className="flex flex-1 flex-col gap-2 p-4">
        <h3 className="text-base leading-6 font-semibold">
          {/* Lớp phủ after: cả thẻ bấm được nhưng chỉ có một link trong cây truy cập */}
          <Link
            href={href}
            className="outline-none after:absolute after:inset-0 after:content-['']"
          >
            {venue.name}
          </Link>
        </h3>
        <p className="flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground">
          <MapPin className="size-4 shrink-0" aria-hidden="true" />
          <span className="truncate" title={venue.address}>
            {venue.address}
          </span>
        </p>
        {showHours && (
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <Clock className="size-4 shrink-0" aria-hidden="true" />
            <span>
              <span className="sr-only">Mở cửa </span>
              {formatOpeningHours(venue.openTime, venue.closeTime)}
            </span>
          </p>
        )}
        {venue.sports.length > 0 && (
          <ul className="flex flex-wrap gap-1.5" aria-label="Môn">
            {venue.sports.map((sport) => (
              <li key={sport.id}>
                <Badge variant="secondary">{sport.name}</Badge>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-auto pt-1 text-sm">
          {venue.fromPrice === null ? (
            <span className="text-muted-foreground">Chưa có giá</span>
          ) : (
            <>
              Giá từ <span className="font-semibold">{formatPricePerHour(venue.fromPrice)}</span>
            </>
          )}
        </p>
      </div>
    </article>
  );
}

export function VenueCardSkeleton() {
  return (
    <div className="flex flex-col overflow-hidden rounded-xl border" aria-hidden="true">
      <Skeleton className="aspect-video w-full rounded-none" />
      <div className="flex flex-col gap-2 p-4">
        <Skeleton className="h-5 w-3/4" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-5 w-24" />
        <Skeleton className="h-4 w-32" />
      </div>
    </div>
  );
}

/** Lưới thẻ trang chủ (6 cụm nổi bật, cả bề ngang): 1 cột mobile, 2 cột ≥ 640px, 3 cột ≥ 1024px. */
export const VENUE_GRID = "grid gap-4 sm:grid-cols-2 lg:grid-cols-3";

/**
 * Lưới kết quả /venues (cạnh cột bộ lọc 240px): thêm cột thứ 4 từ 1280px khi khung công khai rộng
 * 1280px; thẻ ~226px, bằng bề ngang thẻ 3 cột ở khổ 1024px cũ. 12 cụm mỗi trang = 3 hàng đủ.
 */
export const VENUE_RESULTS_GRID = "grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4";

/**
 * Skeleton lưới kết quả /venues: hiện `mobile` thẻ ở < 640px, `tablet` thẻ ở 640–1023px, `desktop`
 * thẻ ở 1024–1279px, `count` thẻ từ 1280px.
 */
export function VenueGridSkeleton({
  count,
  mobile = count,
  tablet = count,
  desktop = count,
}: {
  count: number;
  mobile?: number;
  tablet?: number;
  desktop?: number;
}) {
  const visibility = (i: number) => {
    if (i >= desktop) return "hidden xl:block";
    if (i >= tablet) return "hidden lg:block";
    if (i >= mobile) return "hidden sm:block";
    return undefined;
  };
  return (
    <div role="status" aria-label="Đang tải danh sách cụm sân" className={VENUE_RESULTS_GRID}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={visibility(i)}>
          <VenueCardSkeleton />
        </div>
      ))}
    </div>
  );
}
