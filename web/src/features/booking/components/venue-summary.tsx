import Link from "next/link";
import { Clock, MapPin } from "lucide-react";
import { BackLink } from "@/components/layout/back-link";
import { formatOpeningHours } from "@/lib/format";
import { TOUCH_MIN } from "@/lib/touch";
import { cn } from "@/lib/utils";
import type { BookingContext } from "../types";

// Đầu trang đặt sân (design booking 4.5, Figma venue-summary): link "‹ Về <cụm>" (cao 44px) trên h1
// "Đặt sân" (trang có đúng một h1), rồi tên cụm (link), địa chỉ, giờ mở cửa. Desktop: thông tin cụm
// nằm trên một hàng.

export function BookingHeading({ venue }: { venue?: BookingContext["venue"] }) {
  return (
    <div className="flex flex-col gap-2">
      {venue && <BackLink href={`/venues/${venue.slug}`}>Về {venue.name}</BackLink>}
      <h1 className="text-2xl leading-8 font-bold tracking-tight lg:text-4xl lg:leading-10">
        Đặt sân
      </h1>
      {venue && <VenueSummary venue={venue} />}
    </div>
  );
}

function VenueSummary({ venue }: { venue: BookingContext["venue"] }) {
  return (
    <div className="flex flex-col gap-2 text-sm text-muted-foreground lg:flex-row lg:flex-wrap lg:items-center lg:gap-x-6">
      <Link
        href={`/venues/${venue.slug}`}
        className={cn(
          "flex w-fit items-center rounded-sm text-base leading-6 font-semibold text-foreground underline underline-offset-2 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
          TOUCH_MIN,
        )}
      >
        {venue.name}
      </Link>
      <p className="flex items-start gap-1.5">
        <MapPin className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        {venue.address}
      </p>
      <p className="flex items-start gap-1.5">
        <Clock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        Mở cửa {formatOpeningHours(venue.openTime, venue.closeTime)}
      </p>
    </div>
  );
}
