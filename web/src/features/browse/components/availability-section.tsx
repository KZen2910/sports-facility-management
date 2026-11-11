"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { CalendarX, Loader2 } from "lucide-react";
import { EmptyState } from "@/components/feedback/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useAvailability } from "../api";
import { addDays, MAX_DAYS_AHEAD } from "../dates";
import { availabilityError, isBadRequest } from "../errors";
import { hasNoAvailable } from "../grid";
import type { PublicCourt } from "../types";
import { useToday } from "../use-today";
import { useCourtSelection } from "./court-selection";
import { CourtTable } from "./court-table";
import { DateStrip } from "./date-strip";
import { SectionError } from "./section-error";
import { SlotCell, SlotLegend } from "./slot-cell";

// "Lịch sân" (design venue-browse 4.4, US-04): dải 14 ngày + lưới giờ của mọi sân con hiển thị.
// Client component: đọc ?date= bằng useSearchParams nên trang đặt nó trong <Suspense> (giữ ISR).
// Lưới gọi API tươi (useAvailability). Mobile (< 1024px): tab sân con + lưới 4 cột; desktop: bảng.

const HEADING_ID = "schedule-title";

function Heading({ busy = false }: { busy?: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <h2 id={HEADING_ID} className="text-xl leading-7 font-semibold">
        Lịch sân
      </h2>
      {busy && (
        <Loader2
          className="size-4 animate-spin text-muted-foreground"
          aria-label="Đang tải lịch sân"
        />
      )}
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
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const today = useToday();
  const dates = useMemo(
    () => Array.from({ length: MAX_DAYS_AHEAD + 1 }, (_, i) => addDays(today, i)),
    [today],
  );

  // Ngày người dùng chọn (hoặc ?date= lúc mở trang). Ngoài dải 14 ngày (sai, đã qua) → hôm nay.
  const [chosen, setChosen] = useState<string | null>(() => searchParams.get("date"));
  const date = chosen !== null && dates.includes(chosen) ? chosen : today;
  const isToday = date === today;

  const { selectedId, select } = useCourtSelection();
  const query = useAvailability(slug, date);

  const changeDate = (next: string) => {
    setChosen(next);
    // Không tải lại trang, không thêm lịch sử (AC-04.4); Next đồng bộ useSearchParams
    window.history.replaceState(null, "", `${pathname}?date=${next}`);
  };

  // API trả 400 cho ngày (trình duyệt và máy chủ lệch ngày lúc qua nửa đêm): về hôm nay, tải lại
  // 1 lần. Nếu hôm nay cũng 400 thì hiện lỗi (không lặp). Đổi state ngay khi render (mẫu "điều chỉnh
  // state theo dữ liệu mới" của React), chỉ sửa URL trong effect.
  const [recovered, setRecovered] = useState(false);
  const badDate = isBadRequest(query.error) && !isToday && !recovered;
  if (badDate) {
    setRecovered(true);
    setChosen(null);
  }
  useEffect(() => {
    if (recovered && chosen === null) window.history.replaceState(null, "", pathname);
  }, [recovered, chosen, pathname]);

  const sportName = (sportId: number) =>
    venueCourts.find((c) => c.sport.id === sportId)?.sport.name ?? "";

  const data = query.data;
  const showingOld = query.isPlaceholderData;

  let body: React.ReactNode;
  if (query.isPending || badDate) {
    body = <AvailabilitySkeleton withHeading={false} />;
  } else if (query.isError && !data) {
    const { title, message, retry } = availabilityError(query.error);
    body = (
      <SectionError title={title} message={message} retry={retry} onRetry={() => query.refetch()} />
    );
  } else if (data && data.courts.length === 0) {
    body = (
      <EmptyState
        icon={<CalendarX aria-hidden="true" />}
        title="Cụm sân tạm thời chưa có sân nhận đặt"
        description="Hãy quay lại sau hoặc xem các cụm sân khác."
      />
    );
  } else if (data) {
    const current = data.courts.find((c) => c.id === selectedId) ?? data.courts[0];
    body = (
      <div className={cn("flex flex-col gap-4 transition-opacity", showingOld && "opacity-50")}>
        {query.isError && (
          <p role="alert" className="text-sm text-destructive">
            {availabilityError(query.error).message}
          </p>
        )}
        {/* Mobile: tab sân con + lưới 4 cột */}
        <div className="flex flex-col gap-4 lg:hidden">
          <Tabs value={String(current.id)} onValueChange={(value) => select(Number(value))}>
            <TabsList
              aria-label="Chọn sân con"
              className="h-auto! w-full justify-start overflow-x-auto overflow-y-hidden"
            >
              {data.courts.map((court) => (
                <TabsTrigger
                  key={court.id}
                  value={String(court.id)}
                  className="h-10 flex-none px-3"
                >
                  {court.name} · {sportName(court.sportId)}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
          <SlotLegend />
          <ul aria-label={`Giờ của ${current.name}`} className="grid grid-cols-4 gap-2">
            {current.cells.map((cell) => (
              <li key={cell.start} className="grid">
                <SlotCell cell={cell} courtId={current.id} courtName={current.name} date={date} />
              </li>
            ))}
          </ul>
        </div>
        {/* Desktop: bảng sân × giờ */}
        <div className="hidden flex-col gap-3 lg:flex">
          <SlotLegend />
          <CourtTable
            courts={data.courts}
            sportName={sportName}
            date={date}
            isToday={isToday}
            ready={!showingOld}
            selectedId={current.id}
            onSelect={select}
          />
        </div>
        {hasNoAvailable(data.courts) && (
          <p className="rounded-lg bg-muted px-3 py-2 text-sm font-medium">
            Ngày này đã hết giờ trống, hãy chọn ngày khác
          </p>
        )}
        <p className="text-xs text-muted-foreground">
          Lịch cập nhật lúc {formatTime(data.generatedAt)}. Ô vừa có người đặt sẽ được báo khi xác
          nhận.
        </p>
      </div>
    );
  }

  return (
    <section aria-labelledby={HEADING_ID} className="flex flex-col gap-4">
      <Heading busy={query.isFetching && !query.isPending} />
      <DateStrip dates={dates} today={today} value={date} onChange={changeDate} />
      {body}
    </section>
  );
}
