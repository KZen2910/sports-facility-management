import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { BLOCK_ERROR_TITLES } from "../errors";
import { bookingDetailHref, upcomingAllHref } from "../search-params";
import type { DashboardToday } from "../types";
import { BlockEmpty, BlockError, DashboardCard } from "./block-states";

// Khối "Sắp diễn ra hôm nay" (AC-02.2): tối đa 5 đơn, mỗi dòng là link tới chi tiết đơn; "Xem tất
// cả" → danh sách đơn hôm nay, giữ cụm đang lọc (TL-10). Giờ "HH:mm" giờ VN do API tính sẵn
// (kết thúc nửa đêm "24:00").

type Props = {
  today: DashboardToday | undefined;
  venueId: number | null;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
};

const FOCUS = "focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

export function UpcomingList({ today, venueId, loading, error, onRetry }: Props) {
  const ready = today !== undefined && !loading && !error;

  let body;
  if (loading) {
    body = (
      <ul className="flex flex-col divide-y" data-testid="upcoming-skeleton">
        {[0, 1, 2, 3, 4].map((i) => (
          <li key={i} className="flex min-h-14 items-center gap-3 px-3 py-2">
            <Skeleton className="h-4 w-26 shrink-0" />
            <div className="flex flex-1 flex-col gap-1.5">
              <Skeleton className="h-4 w-45 max-w-full" />
              <Skeleton className="h-3.5 w-30 max-w-full" />
            </div>
          </li>
        ))}
      </ul>
    );
  } else if (!ready) {
    body = <BlockError title={BLOCK_ERROR_TITLES.today} onRetry={onRetry} />;
  } else if (today.upcoming.length === 0) {
    body = <BlockEmpty message="Không còn đơn nào sắp diễn ra hôm nay" />;
  } else {
    body = (
      <ul className="flex flex-col divide-y">
        {today.upcoming.map((item) => (
          <li key={item.id}>
            <Link
              href={bookingDetailHref(item.id)}
              className={cn(
                "flex min-h-14 items-center gap-3 rounded-lg px-3 py-2 hover:bg-muted",
                FOCUS,
              )}
            >
              <span className="w-26 shrink-0 text-sm font-semibold tabular-nums">
                {item.startTime} – {item.endTime}
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-sm">
                <span className="font-medium">
                  {item.venue.name} – {item.court.name}
                </span>
                <span className="text-muted-foreground">{item.customerName}</span>
              </span>
              <ArrowRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <DashboardCard
      id="upcoming"
      title="Sắp diễn ra hôm nay"
      action={
        ready ? (
          <Link
            href={upcomingAllHref(today.date, venueId)}
            className={cn(
              "inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 text-sm font-medium hover:bg-muted",
              FOCUS,
            )}
          >
            Xem tất cả
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        ) : undefined
      }
    >
      {body}
    </DashboardCard>
  );
}
