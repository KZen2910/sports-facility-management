import { EmptyState } from "@/components/feedback/empty-state";
import { Button } from "@/components/ui/button";
import { TOUCH_TARGET } from "@/lib/touch";
import { LOAD_ERROR, browseErrorMessage } from "../errors";
import { hasFilters, type VenueSearch } from "../search-params";
import { searchVenues } from "../server";
import type { VenueListResponse } from "../types";
import { Pagination } from "./pagination";
import { TRUNCATED_NOTE, ResultsSummary } from "./results-summary";
import { SectionError } from "@/components/feedback/section-error";
import { SearchLink } from "./search-transition";
import { VENUE_RESULTS_GRID, VenueCard } from "./venue-card";

// Kết quả /venues (design venue-browse 4.3). Lỗi API hiện khối lỗi ngay trong trang (câu theo
// error.code, ví dụ 429 "Bạn thao tác quá nhanh…"); bộ lọc vẫn dùng được.

export async function VenueResults({ search }: { search: VenueSearch }) {
  let result: VenueListResponse;
  try {
    result = await searchVenues(search);
  } catch (error) {
    return <SectionError title={LOAD_ERROR.venues} message={browseErrorMessage(error)} />;
  }
  const { data, meta } = result;

  if (meta.total === 0) {
    return (
      <div data-season-slot="venues-empty" className="relative">
        <EmptyState
          tet
          illustration="search"
          title="Không tìm thấy cụm sân phù hợp"
          description={
            meta.truncated
              ? TRUNCATED_NOTE
              : hasFilters(search)
                ? "Hãy thử bỏ bớt bộ lọc, chọn ngày hoặc giờ khác."
                : "Hiện chưa có cụm sân nào nhận đặt online."
          }
          action={
            hasFilters(search) ? (
              <Button asChild variant="outline" className={TOUCH_TARGET}>
                <SearchLink href="/venues">Xoá bộ lọc</SearchLink>
              </Button>
            ) : undefined
          }
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <ResultsSummary meta={meta} />
      <ul className={VENUE_RESULTS_GRID} data-season-slot="venue-grid">
        {data.map((venue, i) => (
          <li key={venue.id}>
            {/* Thẻ đầu tiên nằm trong màn hình đầu ở mọi khổ (desktop cạnh cột lọc): ảnh của nó là LCP */}
            <VenueCard venue={venue} date={search.date} layout="results" priority={i === 0} />
          </li>
        ))}
      </ul>
      <Pagination search={search} page={meta.page} totalPages={meta.totalPages} />
    </div>
  );
}
