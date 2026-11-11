import Link from "next/link";
import { SearchX } from "lucide-react";
import { EmptyState } from "@/components/feedback/empty-state";
import { Button } from "@/components/ui/button";
import { formatDateString } from "@/lib/format";
import { TOUCH_TARGET } from "@/lib/touch";
import { LOAD_ERROR, browseErrorMessage } from "../errors";
import { hasFilters, type VenueSearch } from "../search-params";
import { searchVenues } from "../server";
import type { VenueListResponse } from "../types";
import { Pagination } from "./pagination";
import { SectionError } from "./section-error";
import { VENUE_GRID, VenueCard, VenueGridSkeleton } from "./venue-card";

// Kết quả /venues (design venue-browse 4.3). Lỗi API hiện khối lỗi ngay trong trang (câu theo
// error.code, ví dụ 429 "Bạn thao tác quá nhanh…"); bộ lọc vẫn dùng được.

export function VenueResultsSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <div className="h-5 w-48 animate-pulse rounded-md bg-muted" aria-hidden="true" />
      <VenueGridSkeleton count={6} />
    </div>
  );
}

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
      <EmptyState
        icon={<SearchX aria-hidden="true" />}
        title="Không tìm thấy cụm sân phù hợp"
        description={
          hasFilters(search)
            ? "Hãy thử bỏ bớt bộ lọc, chọn ngày hoặc giờ khác."
            : "Hiện chưa có cụm sân nào nhận đặt online."
        }
        action={
          hasFilters(search) ? (
            <Button asChild variant="outline" className={TOUCH_TARGET}>
              <Link href="/venues">Xoá bộ lọc</Link>
            </Button>
          ) : undefined
        }
      />
    );
  }

  const slot = meta.availableSlot;
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground" role="status">
        {slot && (
          <>
            <span className="font-medium text-foreground">
              Còn trống {slot.start} – {slot.end}, {formatDateString(slot.date)}
            </span>
            {" · "}
          </>
        )}
        {meta.total} cụm sân
        {meta.totalPages > 1 && ` · Trang ${meta.page}/${meta.totalPages}`}
      </p>
      <ul className={VENUE_GRID}>
        {data.map((venue, index) => (
          <li key={venue.id}>
            <VenueCard venue={venue} date={search.date} showHours priority={index === 0} />
          </li>
        ))}
      </ul>
      <Pagination search={search} page={meta.page} totalPages={meta.totalPages} />
    </div>
  );
}
