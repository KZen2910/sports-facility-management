"use client";

import { useEffect, useRef } from "react";
import { Lightbulb } from "lucide-react";
import { formatRangeFromCompact } from "@/lib/format";
import { TOUCH_MIN } from "@/lib/touch";
import { cn } from "@/lib/utils";
import type { Suggestion } from "../suggestions";

// Gợi ý giờ khi đặt một lần bị trùng (ui-polish đợt 3, mục 8). Tối đa 3 nút; bấm một nút chỉ điền
// sẵn sân / giờ vào form (khách vẫn phải bấm Xác nhận). Không có gợi ý thì không hiện gì: thông báo
// lỗi cũ kèm link "Xem lịch sân" nằm trong khối báo lỗi.

type Props = {
  /** `null`: đang tải lại lưới giờ trống; mảng: kết quả (rỗng thì không hiện). */
  suggestions: readonly Suggestion[] | null;
  duration: number;
  /** Sân vừa bị trùng, để ghi "cùng sân" / "sân khác". */
  attemptedCourtId: number;
  onPick: (suggestion: Suggestion) => void;
};

export function ConflictSuggestions({ suggestions, duration, attemptedCourtId, onPick }: Props) {
  const ref = useRef<HTMLElement>(null);
  const ready = suggestions !== null && suggestions.length > 0;
  useEffect(() => {
    if (ready) ref.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
  }, [ready]);

  if (suggestions === null) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Đang tìm giờ trống gần nhất…
      </p>
    );
  }
  if (suggestions.length === 0) return null;

  return (
    <section
      ref={ref}
      aria-labelledby="conflict-suggestions-title"
      className="flex flex-col gap-3 rounded-xl border border-primary/40 bg-accent/50 p-4"
    >
      <div className="flex items-center gap-2">
        <Lightbulb className="size-4 shrink-0 text-primary" aria-hidden="true" />
        <h2 id="conflict-suggestions-title" className="text-base font-semibold">
          Giờ trống gần nhất
        </h2>
      </div>
      <ul className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        {suggestions.map((s) => (
          <li key={`${s.courtId}@${s.start}`} className="sm:flex-1">
            <button
              type="button"
              onClick={() => onPick(s)}
              className={cn(
                "flex w-full flex-col items-start rounded-lg border bg-background px-3 py-2 text-left text-sm transition-colors hover:border-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                TOUCH_MIN,
              )}
            >
              <span className="font-semibold tabular-nums">
                {formatRangeFromCompact(s.start, duration)}
              </span>
              <span className="text-muted-foreground">
                {s.courtName}
                {s.courtId === attemptedCourtId ? " (sân đã chọn)" : ""}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
