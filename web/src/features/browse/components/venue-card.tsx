import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight, Clock, MapPin } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { formatOpeningHours, formatVnd } from "@/lib/format";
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
  children,
}: {
  sportName: string | undefined;
  venueName: string;
  coverImage: VenueImageRef | null;
  sizes?: string;
  priority?: boolean;
  /** Nhãn nổi trên ảnh (thẻ cụm sân: "Còn 3 sân trống tối nay"). */
  children?: ReactNode;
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
          className="object-cover motion-safe:transition-[scale] motion-safe:duration-300 motion-safe:group-focus-within:scale-105 motion-safe:group-hover:scale-105"
        />
        {children}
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
      {children}
    </div>
  );
}

const NON_NEGATIVE_AMOUNT = /^\d+(\.\d+)?$/;

/** Giá Decimal từ API ("120000" / "120000.00"). null hoặc sai dạng ("abc", "", "12,5") = chưa có giá (B-1). */
function hasValidPrice(price: string | null): price is string {
  return price !== null && NON_NEGATIVE_AMOUNT.test(price.trim());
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
        className="group relative flex h-full flex-col overflow-hidden rounded-2xl border bg-card shadow-xs transition-[box-shadow,border-color,translate] duration-300 focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 hover:border-primary/40 hover:shadow-lg motion-safe:focus-within:-translate-y-1 motion-safe:hover:-translate-y-1 motion-reduce:transition-none"
      >
        <VenueCardMedia
          sportName={venue.sports[0]?.name}
          venueName={venue.name}
          coverImage={venue.coverImage}
          sizes={VENUE_CARD_SIZES[layout]}
          priority={priority}
        >
          <TonightPill free={venue.freeCourtsTonight} />
        </VenueCardMedia>
        <div className="flex flex-1 flex-col gap-2 p-4">
          <h3 className="line-clamp-2 font-heading text-[1.375rem] leading-7 font-semibold">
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
          <div className="mt-auto flex flex-wrap items-end justify-between gap-2 border-t pt-3">
            {!hasValidPrice(venue.fromPrice) ? (
              <p className="text-sm leading-8 text-muted-foreground">Chưa có giá</p>
            ) : (
              <p className="flex items-baseline gap-1">
                <span className="text-xs text-muted-foreground">Từ</span>
                <span
                  data-venue-price=""
                  className="font-heading text-2xl leading-8 font-bold text-foreground tabular-nums"
                >
                  {formatVnd(venue.fromPrice)}
                </span>
                <span className="text-xs text-muted-foreground">/giờ</span>
              </p>
            )}
            {/* Chữ trang trí: link vẫn chỉ có ở tên cụm sân nên tên đọc không đổi */}
            <span
              aria-hidden="true"
              className="inline-flex items-center gap-1 text-sm font-medium text-primary"
            >
              Xem sân
              <ArrowRight className="size-4" />
            </span>
          </div>
        </div>
      </article>
    </div>
  );
}

/**
 * Nhãn nổi ở GÓC DƯỚI TRÁI ảnh (tránh mũ Santa góc trên trái và tuyết góc trên phải của Noel):
 * "Còn 3 sân trống tối nay" / "Tối nay đã kín sân". `null` hoặc thiếu trường thì không hiện. Nền gần đặc
 * (bg-card/95) để đạt AA trên mọi ảnh. Số liệu có thể cũ bằng thời gian cache của trang.
 */
export function TonightPill({ free }: { free: number | null | undefined }) {
  if (free === null || free === undefined) return null;
  const base = "absolute bottom-2 left-2 rounded-full bg-card/95 px-2.5 py-1 text-xs shadow-sm";
  return free > 0 ? (
    <p
      data-tonight=""
      className={`${base} inline-flex items-center gap-1.5 font-semibold text-primary tabular-nums`}
    >
      <span aria-hidden="true" className="size-2 rounded-full bg-primary" />
      Còn {free} sân trống tối nay
    </p>
  ) : (
    <p data-tonight="" className={`${base} font-medium text-muted-foreground`}>
      Tối nay đã kín sân
    </p>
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

/** Cùng khung với VenueCard (ui-polish-2 AC-02.4): chênh chiều cao ≤ 4px so với thẻ có tên 1 dòng. */
export function VenueCardSkeleton() {
  return (
    <div className="flex flex-col overflow-hidden rounded-2xl border" aria-hidden="true">
      <Skeleton className="aspect-[16/10] w-full rounded-none" />
      <div className="flex flex-col gap-2 p-4">
        <Skeleton className="h-7 w-3/4" />
        <div className="flex flex-col gap-1">
          <Skeleton className="h-5 w-full" />
          <Skeleton className="h-5 w-28" />
        </div>
        <Skeleton className="h-5 w-24" />
        <div className="mt-auto flex items-end justify-between gap-2 border-t pt-3">
          <Skeleton className="h-8 w-36" />
          <Skeleton className="h-5 w-16" />
        </div>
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
