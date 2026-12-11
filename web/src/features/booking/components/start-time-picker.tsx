"use client";

import { useRef, type KeyboardEvent } from "react";
import { CircleCheck, Hourglass, type LucideIcon } from "lucide-react";
import { STATUS_STYLE } from "@/features/browse/components/slot-cell";
import { cn } from "@/lib/utils";
import type { SlotView, StartOption } from "../options";
import { slotView } from "../options";
import { tourAttr } from "@/features/guided-tours/tour-attr";

// Ô giờ bắt đầu 7 trạng thái (design booking 4.5, ui-design.md "Trạng thái ô giờ bắt đầu"): màu +
// chữ + biểu tượng, không chỉ dựa vào màu. Dùng chung màu của SlotCell (browse) cho Trống / Đã đặt /
// Nghỉ / Đã qua; thêm Đã chọn (primary, UI-3), Cùng lượt (in-range, UI-1) và "< 1 giờ".
// radiogroup: chỉ ô đang chọn (hoặc ô chọn được đầu tiên) nhận Tab; phím ← → Home End chuyển giữa
// các ô chọn được. Ô không chọn được có aria-disabled + lý do sr-only, không nhận focus.

type ViewStyle = {
  label: string;
  icon: LucideIcon;
  className: string;
  iconClassName?: string;
  /** Câu đọc cho trình đọc màn hình. */
  srText: string;
};

const FOCUS = "focus-ring";

export const VIEW_STYLE: Record<SlotView, ViewStyle> = {
  available: { ...STATUS_STYLE.AVAILABLE, srText: "còn trống" },
  selected: {
    label: "Đã chọn",
    icon: CircleCheck,
    className: cn("bg-primary text-primary-foreground ring-2 ring-primary/35", FOCUS),
    srText: "giờ bắt đầu đã chọn",
  },
  "in-range": {
    label: "Cùng lượt",
    icon: CircleCheck,
    className: cn(
      "border-[1.5px] border-primary bg-primary/15 text-turf-strong hover:bg-primary/25",
      FOCUS,
    ),
    iconClassName: "text-turf-strong",
    srText: "trong khoảng giờ đã chọn",
  },
  booked: { ...STATUS_STYLE.BOOKED, srText: "đã có người đặt" },
  past: { ...STATUS_STYLE.PAST, srText: "đã qua" },
  unavailable: { ...STATUS_STYLE.UNAVAILABLE, srText: "không nhận đặt" },
  "too-short": {
    label: "< 1 giờ",
    icon: Hourglass,
    className: "border border-dashed border-ring bg-background text-muted-foreground",
    srText: "không đủ 1 giờ liền nhau",
  },
};

/** Chú giải 7 trạng thái, nhãn đầy đủ (Figma legend). */
const LEGEND: Array<[SlotView, string]> = [
  ["available", "Trống"],
  ["selected", "Đã chọn"],
  ["in-range", "Trong khoảng đã chọn"],
  ["booked", "Đã đặt"],
  ["past", "Đã qua"],
  ["unavailable", "Nghỉ – không nhận đặt"],
  ["too-short", "< 1 giờ – không đủ 1 giờ liền nhau"],
];

export function StartLegend() {
  return (
    <ul
      aria-label="Chú giải"
      data-season-slot="gift-grid"
      className="flex flex-wrap gap-x-3 gap-y-2 text-xs font-medium"
    >
      {LEGEND.map(([view, label]) => {
        const { icon: Icon, className, iconClassName } = VIEW_STYLE[view];
        return (
          <li key={view} className="flex items-center gap-1.5">
            <span
              aria-hidden="true"
              data-slot-view={view}
              data-slot-legend=""
              className={cn(
                "pointer-events-none relative flex size-[18px] items-center justify-center rounded ring-0",
                className,
              )}
            >
              <Icon className={cn("size-3", iconClassName)} />
            </span>
            {label}
          </li>
        );
      })}
    </ul>
  );
}

type Props = {
  options: readonly StartOption[];
  selection: { start: string; minutes: number } | null;
  onSelect: (start: string) => void;
  /** Đang hiện lưới cũ chờ dữ liệu mới: làm mờ. */
  dimmed?: boolean;
};

export function StartTimePicker({ options, selection, onSelect, dimmed = false }: Props) {
  const listRef = useRef<HTMLDivElement>(null);
  const selectableIdx = options.flatMap((o, i) => (o.selectable ? [i] : []));
  const checkedIdx = selection ? options.findIndex((o) => o.start === selection.start) : -1;
  // Ô nhận Tab: ô đang chọn, nếu chưa chọn thì ô chọn được đầu tiên
  const tabIdx = checkedIdx >= 0 ? checkedIdx : (selectableIdx[0] ?? -1);

  const move = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const pos = selectableIdx.indexOf(index);
    const last = selectableIdx.length - 1;
    let next: number | undefined;
    if (event.key === "ArrowRight" || event.key === "ArrowDown")
      next = selectableIdx[Math.min(pos + 1, last)];
    else if (event.key === "ArrowLeft" || event.key === "ArrowUp")
      next = selectableIdx[pos <= 0 ? 0 : pos - 1];
    else if (event.key === "Home") next = selectableIdx[0];
    else if (event.key === "End") next = selectableIdx[last];
    if (next === undefined) return;
    event.preventDefault();
    onSelect(options[next].start);
    listRef.current?.querySelectorAll<HTMLButtonElement>('[role="radio"]')[next]?.focus();
  };

  return (
    <div
      ref={listRef}
      role="radiogroup"
      {...tourAttr("booking-start-time")}
      aria-label="Chọn giờ bắt đầu"
      data-season-slot="gift-grid"
      className={cn(
        "grid grid-cols-4 gap-2 transition-opacity lg:grid-cols-8",
        dimmed && "opacity-50",
      )}
    >
      {options.map((option, index) => {
        const view = slotView(option, selection);
        const { label, icon: Icon, className, iconClassName, srText } = VIEW_STYLE[view];
        // Ô trong khoảng chỉ bấm được (thành giờ bắt đầu mới) khi trạng thái gốc là Trống (UI-1)
        const enabled = option.selectable;
        const checked = view === "selected";
        // Ô trong khoảng mà gốc không chọn được: đọc thêm lý do gốc
        const reason =
          view === "in-range" && !enabled && option.reason
            ? `, ${VIEW_STYLE[slotView(option, null)].srText}`
            : "";
        return (
          <button
            key={option.start}
            type="button"
            role="radio"
            aria-checked={checked}
            aria-disabled={enabled ? undefined : true}
            data-slot-view={view}
            tabIndex={index === tabIdx ? 0 : -1}
            onClick={() => enabled && onSelect(option.start)}
            onKeyDown={(event) => move(event, index)}
            className={cn(
              "relative flex min-h-13 flex-col items-center justify-center gap-0.5 rounded-md px-1 py-1.5",
              !enabled && "cursor-not-allowed",
              className,
            )}
          >
            <span
              className={cn(
                "text-sm leading-5",
                view === "available" || view === "selected" || view === "in-range"
                  ? "font-semibold"
                  : "font-medium",
              )}
            >
              {option.start}
            </span>
            <span
              aria-hidden="true"
              className="flex items-center gap-[3px] text-[11px] leading-4 font-medium whitespace-nowrap"
            >
              <Icon className={cn("size-3 shrink-0", iconClassName)} />
              {label}
            </span>
            <span className="sr-only">
              {srText}
              {reason}
            </span>
          </button>
        );
      })}
    </div>
  );
}
