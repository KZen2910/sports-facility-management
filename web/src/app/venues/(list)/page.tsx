import type { Metadata } from "next";
import {
  PendingResults,
  SearchTransitionProvider,
} from "@/features/browse/components/search-transition";
import { VenueFilters } from "@/features/browse/components/venue-filters";
import { VenueResults } from "@/features/browse/components/venue-results";
import { buildVenueSearch } from "@/features/browse/search-params";
import { venuesCanonical } from "@/features/browse/seo";
import { searchVenues } from "@/features/browse/server";
import { loadVenueSearch } from "@/features/browse/venues-page-data";
import { OG_IMAGE } from "@/lib/site";
import { PUBLIC_CONTAINER_CLASS } from "@/components/layout/site-width";
import { RevealObserver } from "@/components/layout/reveal-observer";
import { cn } from "@/lib/utils";
import { SeasonInline } from "@/components/theme/season-inline";

// Kết quả tìm kiếm (design venue-browse 4.3): Server Component động (đọc searchParams), gọi API
// no-store kèm IP người dùng. Bộ lọc sai bị bỏ (AC-02.6), không chuyển hướng.
// Không loading.tsx, không Suspense (BUG-02): HTML ban đầu có sẵn bộ lọc và kết quả, tắt JavaScript
// vẫn dùng được (form GET + link phân trang). Skeleton khi đổi bộ lọc / trang: SearchTransitionProvider.

const TITLE = "Tìm sân thể thao";
const DESCRIPTION =
  "Tìm cụm sân bóng đá mini, pickleball, cầu lông theo môn, giá và giờ còn trống. Xem giá theo khung giờ và đặt sân online.";

export async function generateMetadata({ searchParams }: PageProps<"/venues">): Promise<Metadata> {
  const { search } = await loadVenueSearch(await searchParams);
  // Canonical cần trang thực API trả (đã kẹp, Q-QA-07). searchVenues bọc cache: page dùng lại kết quả.
  let actualPage = search.page;
  try {
    actualPage = (await searchVenues(search)).meta.page;
  } catch {
    // API lỗi: page hiện error.tsx; canonical theo trang trên URL
  }
  return {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: venuesCanonical(search, actualPage) },
    openGraph: { title: TITLE, description: DESCRIPTION, url: "/venues", images: [OG_IMAGE] },
  };
}

export default async function VenuesPage({ searchParams }: PageProps<"/venues">) {
  const { sports, search } = await loadVenueSearch(await searchParams);
  const key = buildVenueSearch(search);

  return (
    <div className={cn(PUBLIC_CONTAINER_CLASS, "flex flex-col gap-6 py-6 lg:py-10")}>
      <RevealObserver />
      <SeasonInline kind="margin" />
      <h1 className="type-h1">{TITLE}</h1>
      <SearchTransitionProvider>
        <div className="grid gap-6 lg:grid-cols-[240px_1fr] lg:items-start">
          {/* key theo URL: đổi bộ lọc (kể cả nút Back) → form lấy lại giá trị trên URL mới */}
          <VenueFilters key={key} search={search} sports={sports} />
          <section aria-labelledby="results-title" className="min-w-0">
            {/* Thứ tự heading h1 → h2 → h3 (tên cụm trong thẻ) */}
            <h2 id="results-title" className="sr-only">
              Kết quả tìm kiếm
            </h2>
            <PendingResults>
              <VenueResults search={search} />
            </PendingResults>
          </section>
        </div>
      </SearchTransitionProvider>
    </div>
  );
}
