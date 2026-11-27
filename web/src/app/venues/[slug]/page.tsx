import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ChevronRight, CalendarX } from "lucide-react";
import { EmptyState } from "@/components/feedback/empty-state";
import {
  AvailabilitySection,
  AvailabilitySkeleton,
} from "@/features/browse/components/availability-section";
import { CourtSelectionProvider } from "@/features/browse/components/court-selection";
import { JsonLd } from "@/features/browse/components/json-ld";
import { PriceTable } from "@/features/browse/components/price-table";
import { VenueInfo } from "@/features/browse/components/venue-info";
import { venueDescription, venueJsonLd, venueTitle } from "@/features/browse/seo";
import { getVenue } from "@/features/browse/server";
import { getSiteUrl } from "@/lib/site";
import { PUBLIC_CONTAINER_CLASS } from "@/components/layout/site-width";
import { cn } from "@/lib/utils";

// Chi tiết cụm sân (design venue-browse 4.4, ADR-0006): ISR 5 phút, không render lúc build.
// KHÔNG gọi headers() / cookies() / đọc searchParams ở đây (mất ISR). ?date= đọc ở trình duyệt
// trong AvailabilitySection (bọc Suspense); lưới giờ gọi API tươi.
export const revalidate = 300;

export async function generateStaticParams(): Promise<Array<{ slug: string }>> {
  return [];
}

export async function generateMetadata({ params }: PageProps<"/venues/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const venue = await getVenue(slug);
  if (!venue) return { title: "Không tìm thấy cụm sân" };

  const title = venueTitle(venue);
  const description = venueDescription(venue);
  const url = `/venues/${venue.slug}`;
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: url },
    // Ảnh: app/venues/[slug]/opengraph-image.tsx (Next tự thêm og:image, ưu tiên hơn metadata)
    openGraph: { type: "website", url, title, description },
  };
}

export default async function VenueDetailPage({ params }: PageProps<"/venues/[slug]">) {
  const { slug } = await params;
  const venue = await getVenue(slug);
  if (!venue) notFound();

  const hasCourts = venue.courts.length > 0;

  return (
    <div className={cn(PUBLIC_CONTAINER_CLASS, "flex flex-col gap-8 py-6 lg:gap-14 lg:py-10")}>
      <JsonLd data={venueJsonLd(venue, getSiteUrl())} />
      <nav aria-label="Đường dẫn">
        <ol className="flex min-w-0 items-center gap-1 text-sm text-muted-foreground">
          <li className="shrink-0">
            <Link href="/" className="rounded-sm hover:text-foreground hover:underline">
              Trang chủ
            </Link>
          </li>
          <li aria-hidden="true" className="shrink-0">
            <ChevronRight className="size-4" />
          </li>
          <li className="shrink-0">
            <Link href="/venues" className="rounded-sm hover:text-foreground hover:underline">
              Tìm sân
            </Link>
          </li>
          <li aria-hidden="true" className="shrink-0">
            <ChevronRight className="size-4" />
          </li>
          <li className="min-w-0 truncate font-medium text-foreground" aria-current="page">
            {venue.name}
          </li>
        </ol>
      </nav>

      <VenueInfo venue={venue} />

      {hasCourts ? (
        <CourtSelectionProvider initialId={venue.courts[0].id}>
          <Suspense fallback={<AvailabilitySkeleton />}>
            <AvailabilitySection slug={venue.slug} courts={venue.courts} />
          </Suspense>
          <PriceTable courts={venue.courts} />
        </CourtSelectionProvider>
      ) : (
        <EmptyState
          icon={<CalendarX aria-hidden="true" />}
          title="Cụm sân tạm thời chưa có sân nhận đặt"
          description="Hãy quay lại sau hoặc xem các cụm sân khác."
          action={
            <Link href="/venues" className="text-sm font-medium underline underline-offset-4">
              Xem các cụm sân khác
            </Link>
          }
        />
      )}
    </div>
  );
}
