"use client";

import { useRef, type KeyboardEvent } from "react";
import { cn } from "@/lib/utils";
import { useCellFocus } from "../use-cell-focus";
import { cellKey } from "../use-changed-cells";
import type { CourtCells } from "../types";
import { RADIO_KEY_STEP } from "./date-strip";
import { SlotCell } from "./slot-cell";

// Lưới giờ mobile (< 1024px, design venue-browse 4.4): chọn sân con + lưới 4 cột của sân đang chọn.
// Chọn sân con là radiogroup (giống dải ngày), không dùng Tabs: lưới không phải tabpanel riêng của
// từng sân, Tabs không có TabsContent làm aria-controls trỏ tới id không tồn tại (BUG-04).

export type CourtPickerItem = { id: number; label: string };

type PickerProps = {
  items: readonly CourtPickerItem[];
  selectedId: number;
  onSelect: (id: number) => void;
  /** Tên nhóm cho trình đọc màn hình. */
  ariaLabel?: string;
  /** "lg": nút cao 44px (bảng giá, ui-polish-2 4.1). */
  size?: "md" | "lg";
};

/** Chọn sân con: role="radiogroup", phím ← → Home End, chỉ nút đang chọn nhận Tab. */
export function CourtPicker({
  items,
  selectedId,
  onSelect,
  ariaLabel = "Chọn sân con",
  size = "md",
}: PickerProps) {
  const listRef = useRef<HTMLDivElement>(null);

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const step = RADIO_KEY_STEP[event.key];
    if (!step) return;
    event.preventDefault();
    const next = step(index, items.length - 1);
    onSelect(items[next].id);
    listRef.current?.querySelectorAll<HTMLButtonElement>('[role="radio"]')[next]?.focus();
  };

  return (
    <div
      ref={listRef}
      role="radiogroup"
      aria-label={ariaLabel}
      className="flex w-full gap-1 overflow-x-auto rounded-lg bg-muted p-[3px]"
    >
      {items.map((item, index) => {
        const checked = item.id === selectedId;
        return (
          <button
            key={item.id}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            onClick={() => onSelect(item.id)}
            onKeyDown={(event) => onKeyDown(event, index)}
            className={cn(
              size === "lg" ? "h-11" : "h-10",
              "flex-none rounded-md px-3 text-sm font-medium whitespace-nowrap transition-colors focus-ring",
              checked
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}

/** Lưới 4 cột các ô giờ của một sân, mỗi ô ≥ 44 × 44px. */
export function CourtGrid({
  court,
  date,
  changed,
}: {
  court: CourtCells;
  date: string;
  changed?: ReadonlySet<string>;
}) {
  const { scopeProps, announceLabel } = useCellFocus([court]);
  return (
    <ul
      aria-label={`Giờ của ${court.name}`}
      data-season-slot="gift-grid"
      className="grid grid-cols-4 gap-2"
      {...scopeProps}
    >
      {court.cells.map((cell) => (
        <li key={cell.start} className="grid">
          <SlotCell
            cell={cell}
            courtId={court.id}
            courtName={court.name}
            date={date}
            changed={changed?.has(cellKey(court.id, cell.start))}
            announce={announceLabel(court.id, cell.start)}
          />
        </li>
      ))}
    </ul>
  );
}
