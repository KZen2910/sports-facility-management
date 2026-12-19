import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { breadcrumbJsonLd } from "@/components/layout/breadcrumb-items";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { EmptyState } from "@/components/feedback/empty-state";
import {
  AvailabilitySection,
  AvailabilitySkeleton,
} from "@/features/browse/components/availability-section";
import { CourtSelectionProvider } from "@/features/browse/components/court-selection";
import { JsonLd } from "@/features/browse/components/json-ld";
import { PriceColumn } from "@/features/browse/components/price-column";
import { PriceTable } from "@/features/browse/components/price-table";
import { RevealObserver } from "@/components/layout/reveal-observer";
import { VenueInfo } from "@/features/browse/components/venue-info";
import { venueDescription, venueJsonLd, venueTitle } from "@/features/browse/seo";
import { getVenue } from "@/features/browse/server";
import { getSiteUrl } from "@/lib/site";
import { PUBLIC_CONTAINER_CLASS } from "@/components/layout/site-width";
import { cn } from "@/lib/utils";
import { SeasonInline } from "@/components/theme/season-inline";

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
  const crumbs = [
    { label: "Trang chủ", href: "/" },
    { label: "Tìm sân", href: "/venues" },
    { label: venue.name, href: `/venues/${venue.slug}` },
  ];

  return (
    <div className={cn(PUBLIC_CONTAINER_CLASS, "flex flex-col gap-8 py-6 lg:gap-14 lg:py-10")}>
      <RevealObserver />
      <SeasonInline kind="margin" />
      <JsonLd data={venueJsonLd(venue, getSiteUrl())} />
      <JsonLd data={breadcrumbJsonLd(crumbs, getSiteUrl())} />
      <Breadcrumbs items={crumbs} />

      <VenueInfo venue={venue} />

      {hasCourts ? (
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start xl:grid-cols-[minmax(0,1fr)_380px]">
          <CourtSelectionProvider initialId={venue.courts[0].id}>
            <div className="min-w-0">
              <Suspense fallback={<AvailabilitySkeleton />}>
                <AvailabilitySection slug={venue.slug} courts={venue.courts} />
              </Suspense>
            </div>
            {/* Cột phải dính từ 1024px (ui-polish-2 4.2); DOM sau lưới giờ nên thứ tự đọc / Tab giữ nguyên */}
            <PriceColumn labelledBy="price-title">
              <PriceTable courts={venue.courts} />
            </PriceColumn>
          </CourtSelectionProvider>
        </div>
      ) : (
        <EmptyState
          illustration="calendar"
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
