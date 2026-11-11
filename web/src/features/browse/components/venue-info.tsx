import Image from "next/image";
import { Clock, MapPin } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatOpeningHours, formatPricePerHour } from "@/lib/format";
import { sportImage } from "../sport-image";
import type { PublicVenue } from "../types";

// Thông tin cụm sân (design venue-browse 4.4, AC-03.1, BR-12): `article` render trên server. Mô tả
// là văn bản thuần (React tự escape), giữ xuống dòng bằng whitespace-pre-line.

export function VenueInfo({ venue }: { venue: PublicVenue }) {
  const image = sportImage(venue.sports[0]?.name);
  return (
    <article
      aria-labelledby="venue-title"
      className="grid gap-5 lg:grid-cols-[440px_1fr] lg:items-start lg:gap-8"
    >
      <Image
        src={image.src}
        alt={image.alt}
        width={image.width}
        height={image.height}
        unoptimized
        priority
        sizes="(min-width: 1024px) 440px, 100vw"
        className="aspect-video w-full rounded-xl border bg-muted object-cover"
      />
      <div className="flex min-w-0 flex-col gap-3">
        <h1
          id="venue-title"
          className="text-2xl leading-8 font-bold tracking-tight text-balance lg:text-4xl lg:leading-11"
        >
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
        {venue.description && (
          <p className="text-sm leading-6 whitespace-pre-line text-muted-foreground">
            {venue.description}
          </p>
        )}
      </div>
    </article>
  );
}
