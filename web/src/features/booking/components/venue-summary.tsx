import Link from "next/link";
import { Clock, MapPin } from "lucide-react";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { formatOpeningHours } from "@/lib/format";
import { TOUCH_MIN } from "@/lib/touch";
import { cn } from "@/lib/utils";
import type { BookingContext } from "../types";

// Đầu trang đặt sân (design booking 4.5, Figma venue-summary): breadcrumb "Tìm sân › <cụm> › Đặt sân"
// (điện thoại: "‹ <cụm>", cao 44px) trên h1
// "Đặt sân" (trang có đúng một h1), rồi tên cụm (link), địa chỉ, giờ mở cửa. Desktop: thông tin cụm
// nằm trên một hàng.

export function BookingHeading({ venue }: { venue?: BookingContext["venue"] }) {
  return (
    <div className="flex flex-col gap-2">
      <Breadcrumbs
        items={
          venue
            ? [
                { label: "Tìm sân", href: "/venues" },
                { label: venue.name, href: `/venues/${venue.slug}` },
                { label: "Đặt sân" },
              ]
            : [{ label: "Tìm sân", href: "/venues" }, { label: "Đặt sân" }]
        }
      />
      <h1 className="type-h1">Đặt sân</h1>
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
          "flex w-fit items-center rounded-sm text-base leading-6 font-semibold text-foreground underline underline-offset-2 focus-ring",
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
