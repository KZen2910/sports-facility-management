import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

// Đang tải bảng (ui-design "Trạng thái"): 4 cột × 2–3 thẻ; điện thoại: thanh tab skeleton + 1 cột.

const CARDS = [3, 2, 2, 3];

export function CardSkeleton() {
  return (
    <div
      data-testid="task-card-skeleton"
      className="flex flex-col gap-3 rounded-xl border bg-background p-3"
    >
      <Skeleton className="h-4 w-4/5" />
      <div className="flex items-center gap-2">
        <Skeleton className="size-7 rounded-full" />
        <Skeleton className="h-3.5 w-28" />
      </div>
      <Skeleton className="h-3.5 w-3/5" />
    </div>
  );
}

export function BoardSkeleton({ label = "Đang tải bảng công việc" }: { label?: string }) {
  return (
    <div role="status" aria-label={label} aria-busy="true" className="flex flex-col gap-3">
      <div className="flex gap-3 border-b pb-2 lg:hidden">
        {CARDS.map((_, i) => (
          <Skeleton key={i} className="h-7 w-20" />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-4">
        {CARDS.map((count, column) => (
          <div
            key={column}
            className={cn(
              "flex flex-col gap-2 rounded-xl bg-muted p-2",
              column > 0 && "hidden lg:flex",
            )}
          >
            <Skeleton className="my-3 ml-2 h-5 w-24" />
            {Array.from({ length: count }, (_, i) => (
              <CardSkeleton key={i} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
