import Image from "next/image";
import Link from "next/link";
import { Clock, MapPin } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { formatOpeningHours, formatPricePerHour } from "@/lib/format";
import {
  VENUE_PRIORITY_IMAGE_QUALITY,
  resolveVenueImage,
  type VenueImageRef,
} from "@/lib/venue-images";
import { sportImage } from "../sport-image";
import { SportIllustration } from "./sport-illustration";
import type { PublicVenueCard } from "../types";
import { tourAttr } from "@/features/guided-tours/tour-attr";

// Thẻ cụm sân dùng chung cho trang chủ và /venues (design venue-browse 4.2; bố cục mới theo
// ui-polish design-direction mục 4): ảnh bìa 16:10 → tên (Barlow Condensed) → địa chỉ, giờ mở cửa →
// chip môn → "Từ 120.000 ₫/giờ". Server Component: cả thẻ là một link (lớp phủ after).

type VenueCardProps = {
  venue: PublicVenueCard;
  /** Ngày đang lọc ở /venues: link mang `?date=` để trang chi tiết mở đúng ngày (AC-02.4). */
  date?: string;
  /** Lưới chứa thẻ, để chọn `sizes` của ảnh đúng bề ngang cột. */
  layout?: VenueCardLayout;
  /** Ảnh tải ngay, ưu tiên cao: chỉ thẻ đầu tiên khi ảnh của nó là LCP. */
  priority?: boolean;
};

/**
 * `sizes` của ảnh thẻ theo lưới cột (khung công khai tối đa 1280px, lề 16px / 32px từ 1024px):
 * - VENUE_GRID (trang chủ): 1 cột → 2 cột ≥ 640px → 3 cột ≥ 1024px (thẻ ~395px ở khung 1280px).
 * - VENUE_RESULTS_GRID (/venues, cạnh cột lọc 240px + khoảng 24px): 3 cột ≥ 1024px → 4 cột ≥ 1280px
 *   (thẻ ~226px).
 */
export const VENUE_CARD_SIZES = {
  home: "(min-width: 1280px) 395px, (min-width: 1024px) calc((100vw - 96px) / 3), (min-width: 640px) calc((100vw - 48px) / 2), calc(100vw - 32px)",
  results:
    "(min-width: 1280px) 226px, (min-width: 1024px) calc((100vw - 360px) / 3), (min-width: 640px) calc((100vw - 48px) / 2), calc(100vw - 32px)",
} as const;

export type VenueCardLayout = keyof typeof VENUE_CARD_SIZES;

/**
 * Vùng ảnh 16:10: ảnh bìa thật (next/image) khi `coverImage` dùng được, từ thư viện (public/venues)
 * hoặc ảnh tải lên (resolveVenueImage); không có (null, key lạ, URL ngoài phạm vi) → minh hoạ SVG theo
 * môn đầu tiên. Ảnh lazy, trừ thẻ được đánh dấu `priority`
 * (thẻ đầu tiên khi nó là LCP).
 */
export function VenueCardMedia({
  sportName,
  venueName,
  coverImage,
  sizes = VENUE_CARD_SIZES.home,
  priority = false,
}: {
  sportName: string | undefined;
  venueName: string;
  coverImage: VenueImageRef | null;
  sizes?: string;
  priority?: boolean;
}) {
  const cover = resolveVenueImage(coverImage, { venueName });
  if (cover) {
    return (
      <div
        className="relative aspect-[16/10] w-full overflow-hidden bg-muted"
        data-cover="photo"
        data-season-slot="venue-cover"
      >
        <Image
          src={cover.src}
          alt={cover.alt}
          fill
          sizes={sizes}
          quality={priority ? VENUE_PRIORITY_IMAGE_QUALITY : undefined}
          preload={priority}
          fetchPriority={priority ? "high" : undefined}
          loading={priority ? "eager" : "lazy"}
          className="object-cover motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-[1.03]"
        />
      </div>
    );
  }
  const image = sportImage(sportName);
  return (
    <div
      className="relative aspect-[16/10] w-full overflow-hidden bg-muted"
      data-cover="illustration"
      data-season-slot="venue-cover"
    >
      <SportIllustration
        imageKey={image.key}
        label={image.alt}
        className="size-full"
        preserveAspectRatio="xMidYMid slice"
      />
    </div>
  );
}

export function VenueCard({ venue, date, layout = "home", priority = false }: VenueCardProps) {
  const href = date ? `/venues/${venue.slug}?date=${date}` : `/venues/${venue.slug}`;
  return (
    // Lớp bọc ngoài cho mũ Santa của chủ đề Noel (tràn ra ngoài viền thẻ nên không đặt trong article
    // đang overflow-hidden). Không thêm nội dung đọc được.
    // data-reveal: hiện dần khi cuộn tới (RevealObserver). Thẻ ưu tiên (ảnh LCP) không gắn.
    <div
      data-season-slot="venue-card"
      data-reveal={priority ? undefined : ""}
      className="relative h-full"
    >
      <article
        {...tourAttr("venue-card")}
        className="group relative flex h-full flex-col overflow-hidden rounded-xl border bg-card shadow-xs transition-[box-shadow,border-color,transform] focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 hover:border-primary/40 hover:shadow-md motion-safe:hover:-translate-y-0.5 motion-reduce:transition-none"
      >
        <VenueCardMedia
          sportName={venue.sports[0]?.name}
          venueName={venue.name}
          coverImage={venue.coverImage}
          sizes={VENUE_CARD_SIZES[layout]}
          priority={priority}
        />
        <div className="flex flex-1 flex-col gap-2 p-4">
          <h3 className="font-heading text-[1.375rem] leading-7 font-semibold">
            {/* Lớp phủ after: cả thẻ bấm được nhưng chỉ có một link trong cây truy cập */}
            <Link
              href={href}
              className="outline-none after:absolute after:inset-0 after:content-[''] group-hover:text-primary"
            >
              {venue.name}
            </Link>
          </h3>
          <div className="flex flex-col gap-1 text-sm text-muted-foreground">
            <p className="flex min-w-0 items-center gap-1.5">
              <MapPin className="size-4 shrink-0" aria-hidden="true" />
              <span className="truncate" title={venue.address}>
                {venue.address}
              </span>
            </p>
            <p className="flex items-center gap-1.5">
              <Clock className="size-4 shrink-0" aria-hidden="true" />
              <span className="tabular-nums">
                <span className="sr-only">Mở cửa </span>
                {formatOpeningHours(venue.openTime, venue.closeTime)}
              </span>
            </p>
          </div>
          {venue.sports.length > 0 && (
            <ul className="flex flex-wrap gap-1.5" aria-label="Môn">
              {venue.sports.map((sport) => (
                <li key={sport.id}>
                  <Badge variant="secondary">{sport.name}</Badge>
                </li>
              ))}
            </ul>
          )}
          <TonightLine free={venue.freeCourtsTonight} />
          <p className="mt-auto border-t pt-3 text-sm">
            {venue.fromPrice === null ? (
              <span className="text-muted-foreground">Chưa có giá</span>
            ) : (
              <>
                Từ{" "}
                <span className="text-base font-semibold text-foreground tabular-nums">
                  {formatPricePerHour(venue.fromPrice)}
                </span>
              </>
            )}
          </p>
        </div>
      </article>
    </div>
  );
}

/**
 * Dòng "Còn 3 sân trống tối nay" (đợt 3, mục 3b). 0 thì "Tối nay đã kín sân"; `null` hoặc thiếu
 * trường thì không hiện. Số liệu có thể cũ bằng thời gian cache của trang nên không hứa chắc chắn.
 */
export function TonightLine({ free }: { free: number | null | undefined }) {
  if (free === null || free === undefined) return null;
  return free > 0 ? (
    <p className="text-sm font-medium text-primary tabular-nums">Còn {free} sân trống tối nay</p>
  ) : (
    <p className="text-sm text-muted-foreground">Tối nay đã kín sân</p>
  );
}

export function VenueCardSkeleton() {
  return (
    <div className="flex flex-col overflow-hidden rounded-xl border" aria-hidden="true">
      <Skeleton className="aspect-[16/10] w-full rounded-none" />
      <div className="flex flex-col gap-2 p-4">
        <Skeleton className="h-7 w-3/4" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-5 w-24" />
        <Skeleton className="mt-1 h-5 w-36" />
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
