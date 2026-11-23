import { Skeleton } from "@/components/ui/skeleton";

/** Đang tải lịch (design 4.4): hàng tóm tắt + lưới 3 cột × 8 hàng; `withPicker` thêm ô chọn cụm. */
export function ScheduleSkeleton({ withPicker = false }: { withPicker?: boolean }) {
  return (
    <div role="status" className="flex flex-col gap-4" data-testid="schedule-skeleton">
      <span className="sr-only">Đang tải lịch sân</span>
      {withPicker && <Skeleton className="h-11 w-full max-w-sm" />}
      <div className="flex items-center justify-between gap-3">
        <Skeleton className="h-5 w-48" />
        <Skeleton className="h-11 w-28" />
      </div>
      <div className="overflow-hidden rounded-lg border">
        <div className="flex border-b">
          <Skeleton className="h-14 w-14 shrink-0 rounded-none" />
          {Array.from({ length: 3 }, (_, col) => (
            <div key={col} className="flex min-w-[136px] flex-1 items-center border-l px-2">
              <Skeleton className="h-4 w-20" />
            </div>
          ))}
        </div>
        {Array.from({ length: 8 }, (_, row) => (
          <div key={row} className="flex h-12 border-b last:border-b-0">
            <div className="flex w-14 shrink-0 items-start px-2 pt-1">
              <Skeleton className="h-3 w-9" />
            </div>
            {Array.from({ length: 3 }, (_, col) => (
              <div key={col} className="min-w-[136px] flex-1 border-l p-1">
                {(row + col) % 4 === 1 && <Skeleton className="h-full w-full" />}
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
