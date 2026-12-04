"use client";

import { Loader2 } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { isApiError } from "@/lib/api";
import { useAvailability } from "../api";
import { availabilityError } from "../errors";
import type { PublicCourt } from "../types";
import { useChangedCells } from "../use-changed-cells";
import { useDateRecovery } from "../use-date-recovery";
import { useInViewOnce } from "../use-in-view-once";
import { useSlotsRealtime } from "../use-slots-realtime";
import { AvailabilityBody } from "./availability-body";
import { useCourtSelection } from "./court-selection";
import { DateStrip } from "./date-strip";
import { SectionError } from "@/components/feedback/section-error";

// "Lịch sân" (design venue-browse 4.4, US-04): dải 14 ngày + lưới giờ của mọi sân con hiển thị.
// Client component: đọc ?date= bằng useSearchParams nên trang đặt nó trong <Suspense> (giữ ISR).
// Làm mới ngầm (realtime-slots): sau khi lưới tải xong, khối từng vào khung nhìn và trang rảnh, mở luồng
// SSE công khai; có thay đổi thì tải lại lưới KHÔNG skeleton / vòng quay / mờ. Lỗi làm mới ngầm giữ lưới
// cũ, trừ 404 cụm ngừng (hiện khối lỗi). Lưới gọi API tươi (useAvailability). Ngày đang xem + phục hồi lỗi ngày: useDateRecovery. Phần lưới /
// bảng: AvailabilityBody (mobile: chọn sân con + lưới 4 cột – court-grid.tsx; desktop: bảng).

const HEADING_ID = "schedule-title";

function Heading({ busy = false }: { busy?: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <h2 id={HEADING_ID} className="type-h2">
        Lịch sân
      </h2>
      {/* Vùng status luôn có trong DOM để trình đọc màn hình báo khi bắt đầu tải; icon chỉ để nhìn */}
      <span role="status" className="flex items-center">
        {busy && (
          <>
            <Loader2 className="size-4 animate-spin text-muted-foreground" aria-hidden="true" />
            <span className="sr-only">Đang tải lịch sân</span>
          </>
        )}
      </span>
    </div>
  );
}

/** Skeleton: dải ngày + tab + lưới 4 × 6 (mobile) / 3 hàng bảng (desktop). Cũng là fallback Suspense. */
export function AvailabilitySkeleton({ withHeading = true }: { withHeading?: boolean }) {
  return (
    <div role="status" aria-label="Đang tải lịch sân" className="flex flex-col gap-4">
      {withHeading && <Heading />}
      <div className="flex gap-1.5 overflow-hidden">
        {Array.from({ length: 14 }, (_, i) => (
          <Skeleton key={i} className="h-14 w-16 shrink-0" />
        ))}
      </div>
      <div className="flex flex-col gap-3 lg:hidden">
        <Skeleton className="h-11 w-full" />
        <div className="grid grid-cols-4 gap-2">
          {Array.from({ length: 24 }, (_, i) => (
            <Skeleton key={i} className="h-13" />
          ))}
        </div>
      </div>
      <div className="hidden flex-col gap-1 lg:flex">
        {Array.from({ length: 3 }, (_, i) => (
          <Skeleton key={i} className="h-11 w-full" />
        ))}
      </div>
    </div>
  );
}

export function AvailabilitySection({
  slug,
  courts: venueCourts,
}: {
  slug: string;
  courts: readonly PublicCourt[];
}) {
  const { today, dates, date, isToday, changeDate, recover } = useDateRecovery();
  const { selectedId, select } = useCourtSelection();
  const query = useAvailability(slug, date);
  const recovering = recover(query.error);
  const { ref: sectionRef, seen } = useInViewOnce<HTMLElement>();
  const { mode } = useSlotsRealtime({
    slug,
    date,
    loaded: query.isSuccess && !query.isPlaceholderData,
    inView: seen,
  });
  const changed = useChangedCells(query.isPlaceholderData ? undefined : query.data);
  // Làm mới ngầm lỗi (cùng ngày, còn lưới cũ): im lặng, thử lại ở nhịp sau; riêng 404 cụm ngừng thì hiện
  // khối lỗi (AC-03.5). Đổi ngày mà lỗi (lưới cũ chỉ là placeholder) vẫn báo như trước.
  const venueGone = isApiError(query.error) && query.error.code === "VENUE_NOT_FOUND";

  const sportName = (sportId: number) =>
    venueCourts.find((c) => c.sport.id === sportId)?.sport.name ?? "";

  // Gán qua biến có kiểu rộng: kiểu của TanStack coi `error` và `isPlaceholderData` loại trừ nhau (never)
  const error: unknown = query.error;
  const showingOld: boolean = query.isPlaceholderData;
  const refreshError = error && showingOld ? availabilityError(error).message : null;

  let body: React.ReactNode;
  if (query.isPending || recovering) {
    body = <AvailabilitySkeleton withHeading={false} />;
  } else if (query.isError && (!query.data || venueGone)) {
    const { title, message, retry } = availabilityError(query.error);
    body = (
      <SectionError title={title} message={message} retry={retry} onRetry={() => query.refetch()} />
    );
  } else if (query.data) {
    body = (
      <AvailabilityBody
        data={query.data}
        date={date}
        isToday={isToday}
        showingOld={query.isPlaceholderData}
        refreshError={refreshError}
        mode={mode}
        changed={changed}
        sportName={sportName}
        selectedId={selectedId}
        onSelect={select}
      />
    );
  }

  return (
    <section ref={sectionRef} aria-labelledby={HEADING_ID} className="flex flex-col gap-4">
      {/* Chỉ đọc "Đang tải" khi ĐỔI NGÀY (đang hiện lưới cũ chờ lưới mới), không khi làm mới ngầm */}
      <Heading busy={query.isFetching && query.isPlaceholderData} />
      <DateStrip dates={dates} today={today} value={date} onChange={changeDate} />
      {body}
    </section>
  );
}
