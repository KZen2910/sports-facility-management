import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

// Thanh tiến trình của /booking/new (ui-polish đợt 3, mục 5): "Chọn giờ → Xác nhận → Xong".
// Bước hiện tại có aria-current="step"; mỗi bước có số thứ tự + chữ (không chỉ màu), bước đã qua có
// dấu tích. `isolate z-1` ở vòng số (z-1: đè lên vạch nối của bước sau): thân đèn lồng Tết (::before, z-index -1) nằm sau số / dấu tích nhưng vẫn
// nằm trên vạch nối (tet-nang-cao H, chỉ có tác dụng khi CSS Tết bật). Một hàng gọn ở 375px: số trên chữ nhỏ, các bước chia đều, vạch nối giữa các bước.

export type BookingStep = 1 | 2 | 3;

const STEPS = ["Chọn giờ", "Xác nhận", "Xong"] as const;

/** Bước hiện tại của trang: chưa chọn giờ → 1; đã chọn giờ (sẵn sàng xác nhận) → 2; đặt xong → 3. */
export function currentBookingStep(input: { hasStart: boolean; done: boolean }): BookingStep {
  if (input.done) return 3;
  return input.hasStart ? 2 : 1;
}

export function BookingSteps({ current }: { current: BookingStep }) {
  return (
    <nav aria-label="Tiến trình đặt sân" data-season-slot="booking-steps">
      <ol className="flex items-start">
        {STEPS.map((label, i) => {
          const number = (i + 1) as BookingStep;
          const state = number < current ? "done" : number === current ? "current" : "todo";
          return (
            <li
              key={label}
              aria-current={state === "current" ? "step" : undefined}
              data-step-state={state}
              className="relative flex min-w-0 flex-1 flex-col items-center gap-1 text-center"
            >
              {i > 0 && (
                <span
                  aria-hidden="true"
                  data-step-wire=""
                  className={cn(
                    "absolute top-3.5 right-1/2 h-0.5 w-full -translate-y-1/2",
                    number <= current ? "bg-primary" : "bg-border",
                  )}
                />
              )}
              <span
                data-step-bulb=""
                className={cn(
                  "relative isolate z-1 flex size-7 items-center justify-center rounded-full border-2 text-xs font-semibold tabular-nums",
                  state === "todo" && "border-border bg-background text-muted-foreground",
                  state === "current" && "border-primary bg-primary text-primary-foreground",
                  state === "done" && "border-primary bg-background text-primary",
                )}
              >
                {state === "done" ? <Check className="size-4" aria-hidden="true" /> : number}
              </span>
              <span
                className={cn(
                  "text-xs leading-4",
                  state === "current" ? "font-semibold text-foreground" : "text-muted-foreground",
                )}
              >
                <span className="sr-only">Bước {number}: </span>
                {label}
                {state === "done" && <span className="sr-only"> (đã xong)</span>}
              </span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
