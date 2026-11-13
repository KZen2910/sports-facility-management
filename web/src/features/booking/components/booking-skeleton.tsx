import Link from "next/link";
import { SearchX } from "lucide-react";
import { EmptyState } from "@/components/feedback/empty-state";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { TOUCH_TARGET } from "@/lib/touch";
import { NOT_FOUND_MESSAGE } from "../errors";

// Trạng thái tải và "không tìm thấy" của trang đặt sân (design booking 4.5, Figma
// dat-san/trang-thai): skeleton gồm khối cụm, hàng chip sân, dải ngày, lưới ô, thẻ giá.

export function BookingSkeleton() {
  return (
    <div role="status" aria-label="Đang tải thông tin sân" className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-5 w-48" />
        <Skeleton className="h-5 w-64" />
        <Skeleton className="h-5 w-40" />
      </div>
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-8">
        <div className="flex flex-col gap-8">
          <div className="flex gap-2">
            {Array.from({ length: 3 }, (_, i) => (
              <Skeleton key={i} className="h-11 w-20" />
            ))}
          </div>
          <div className="flex gap-1.5 overflow-hidden">
            {Array.from({ length: 9 }, (_, i) => (
              <Skeleton key={i} className="h-14 w-16 shrink-0" />
            ))}
          </div>
          <div className="grid grid-cols-4 gap-2 lg:grid-cols-8">
            {Array.from({ length: 12 }, (_, i) => (
              <Skeleton key={i} className="h-13" />
            ))}
          </div>
        </div>
        <Skeleton className="mt-8 h-48 w-full rounded-xl lg:mt-0" />
      </div>
    </div>
  );
}

export function CourtNotFound() {
  return (
    <EmptyState
      icon={<SearchX aria-hidden="true" />}
      title={NOT_FOUND_MESSAGE}
      description="Sân có thể đã ngừng nhận đặt hoặc đường dẫn không đúng. Hãy tìm sân khác."
      action={
        <Button asChild className={TOUCH_TARGET}>
          <Link href="/venues">Tìm sân khác</Link>
        </Button>
      }
    />
  );
}
