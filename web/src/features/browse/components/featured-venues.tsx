import Link from "next/link";
import { ArrowRight, Store } from "lucide-react";
import { EmptyState } from "@/components/feedback/empty-state";
import { Button } from "@/components/ui/button";
import { TOUCH_MIN, TOUCH_TARGET } from "@/lib/touch";
import { cn } from "@/lib/utils";
import { LOAD_ERROR, browseErrorMessage } from "../errors";
import { getFeaturedVenues } from "../server";
import type { PublicVenueCard } from "../types";
import { SectionError } from "@/components/feedback/section-error";
import { VENUE_GRID, VenueCard } from "./venue-card";

// "Cụm sân nổi bật" trang chủ (design venue-browse 4.2, AC-01.3, AC-01.4): 6 cụm mới nhất.
// Trạng thái: lỗi (Thử lại = router.refresh), rỗng, có dữ liệu. Không có skeleton: trang chủ render
// khối này ngay trong HTML ban đầu (không Suspense – BUG-02, BUG-03), dữ liệu lấy từ data cache.

const HEADING_ID = "featured-title";

function Heading({ showAll }: { showAll: boolean }) {
  return (
    <div className="flex items-end justify-between gap-4">
      <h2 id={HEADING_ID} className="type-h2">
        Cụm sân nổi bật
      </h2>
      {showAll && (
        <Link
          href="/venues"
          className={cn(
            TOUCH_MIN,
            "hidden items-center gap-1 rounded-md text-sm font-medium underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:inline-flex",
          )}
        >
          Xem tất cả cụm sân
          <ArrowRight className="size-4" aria-hidden="true" />
        </Link>
      )}
    </div>
  );
}

function Section({ children, showAll }: { children: React.ReactNode; showAll: boolean }) {
  return (
    <section aria-labelledby={HEADING_ID} className="flex flex-col gap-4">
      <Heading showAll={showAll} />
      {children}
    </section>
  );
}

export async function FeaturedVenues() {
  let venues: PublicVenueCard[];
  try {
    venues = await getFeaturedVenues();
  } catch (error) {
    return (
      <Section showAll={false}>
        <SectionError title={LOAD_ERROR.featured} message={browseErrorMessage(error)} />
      </Section>
    );
  }

  if (venues.length === 0) {
    return (
      <Section showAll={false}>
        <EmptyState
          icon={<Store aria-hidden="true" />}
          title="Chưa có cụm sân nào nhận đặt"
          description="Các cụm sân sẽ hiện ở đây khi bắt đầu nhận đặt online."
        />
      </Section>
    );
  }

  return (
    <Section showAll>
      <ul className={VENUE_GRID}>
        {venues.map((venue, i) => (
          <li key={venue.id}>
            {/* Lighthouse Mobile (ui-polish 1b): ảnh thẻ đầu tiên lộ ở mép dưới màn hình đầu và là
                LCP (h1 hero không còn là phần tử lớn nhất) → tải ngay, ưu tiên cao. */}
            <VenueCard venue={venue} priority={i === 0} />
          </li>
        ))}
      </ul>
      <Button asChild variant="outline" className={cn(TOUCH_TARGET, "w-full sm:hidden")}>
        <Link href="/venues">Xem tất cả cụm sân</Link>
      </Button>
    </Section>
  );
}
