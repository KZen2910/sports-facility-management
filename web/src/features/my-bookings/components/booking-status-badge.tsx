import { cn } from "@/lib/utils";
import { BOOKING_STATUS } from "../status";
import type { BookingStatus } from "../types";

/** Nhãn trạng thái đơn: chữ + icon + màu (BR-04), không chỉ dựa vào màu. */
export function BookingStatusBadge({ status }: { status: BookingStatus }) {
  const meta = BOOKING_STATUS[status];
  const Icon = meta.icon;
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium",
        meta.className,
      )}
    >
      <Icon className="size-3.5" aria-hidden="true" />
      {meta.label}
    </span>
  );
}
