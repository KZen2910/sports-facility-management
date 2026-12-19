import { Clock, MapPin } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatOpeningHours, formatPricePerHour } from "@/lib/format";
import type { PublicVenue } from "../types";
import { VenuePhotos } from "./venue-photos";

// Thông tin cụm sân (design venue-browse 4.4, AC-03.1, BR-12): `article` render trên server. Mô tả
// là văn bản thuần (React tự escape), giữ xuống dòng bằng whitespace-pre-line. Ảnh (ui-polish 1b): ảnh
// bìa + bộ ảnh ở cột trái 7/12 từ 1024px, trên điện thoại nằm trên cùng.

export function VenueInfo({ venue }: { venue: PublicVenue }) {
  return (
    <article
      aria-labelledby="venue-title"
      className="grid gap-5 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-start lg:gap-8"
    >
      <VenuePhotos
        coverImage={venue.coverImage}
        gallery={venue.gallery}
        venueName={venue.name}
        slug={venue.slug}
        sportName={venue.sports[0]?.name}
      />
      <div className="flex min-w-0 flex-col gap-3">
        <h1 id="venue-title" className="type-h1 text-balance">
          {venue.name}
        </h1>
        <p className="flex items-start gap-2 text-sm">
          <MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span>
            <span className="sr-only">Địa chỉ: </span>
            {venue.address}
          </span>
        </p>
        <p className="flex items-center gap-2 text-sm">
          <Clock className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span>Mở cửa {formatOpeningHours(venue.openTime, venue.closeTime)}</span>
        </p>
        {venue.sports.length > 0 && (
          <ul className="flex flex-wrap gap-1.5" aria-label="Môn">
            {venue.sports.map((sport) => (
              <li key={sport.id}>
                <Badge variant="secondary">{sport.name}</Badge>
              </li>
            ))}
          </ul>
        )}
        <p className="text-base">
          {venue.fromPrice === null ? (
            <span className="text-muted-foreground">Chưa có giá</span>
          ) : (
            <>
              Giá từ <span className="font-semibold">{formatPricePerHour(venue.fromPrice)}</span>
            </>
          )}
        </p>
        {/* Nhảy tới bảng giá (dưới lưới giờ ở < 1024px; ≥ 1024px bảng giá đã nằm cột phải): thẻ a thường,
            không JS, không đụng ISR (ui-polish-2 4.2) */}
        {venue.courts.length > 0 && (
          <a
            href="#bang-gia"
            className="inline-flex min-h-11 items-center self-start text-sm font-medium text-primary underline underline-offset-4 focus-ring lg:hidden"
          >
            Xem bảng giá
          </a>
        )}
        {/* max-w-prose: dòng mô tả không quá ~65 ký tự khi khung công khai rộng 1280px */}
        {venue.description && (
          <p className="max-w-prose text-sm leading-6 whitespace-pre-line text-muted-foreground">
            {venue.description}
          </p>
        )}
      </div>
    </article>
  );
}
