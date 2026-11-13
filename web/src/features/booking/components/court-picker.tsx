"use client";

import { useRef, type KeyboardEvent } from "react";
import { Check } from "lucide-react";
import { RADIO_KEY_STEP } from "@/features/browse/components/date-strip";
import { cn } from "@/lib/utils";
import type { BookingContext } from "../types";

// Chọn sân con (design booking 4.5, Figma CourtChip): một radiogroup cho mọi sân của cụm, nhóm theo
// môn (tên môn là chú thích nhỏ). Phím ← → Home End đi qua mọi chip; chỉ chip đang chọn nhận Tab.
// Hàng chip cuộn ngang trong hàng ở 375px, không cuộn trang.

type Court = BookingContext["courts"][number];

export function groupBySport(courts: readonly Court[]) {
  const groups: Array<{ sport: Court["sport"]; courts: Court[] }> = [];
  for (const court of courts) {
    const group = groups.find((g) => g.sport.id === court.sport.id);
    if (group) group.courts.push(court);
    else groups.push({ sport: court.sport, courts: [court] });
  }
  return groups;
}

type Props = {
  courts: readonly Court[];
  selectedId: number | null;
  onSelect: (id: number) => void;
};

export function CourtPicker({ courts, selectedId, onSelect }: Props) {
  const listRef = useRef<HTMLDivElement>(null);
  const groups = groupBySport(courts);
  const order = groups.flatMap((g) => g.courts);
  const tabId = order.some((c) => c.id === selectedId) ? selectedId : order[0]?.id;

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, id: number) => {
    const step = RADIO_KEY_STEP[event.key];
    if (!step) return;
    event.preventDefault();
    const next = step(
      order.findIndex((c) => c.id === id),
      order.length - 1,
    );
    onSelect(order[next].id);
    listRef.current?.querySelectorAll<HTMLButtonElement>('[role="radio"]')[next]?.focus();
  };

  return (
    <div
      ref={listRef}
      role="radiogroup"
      aria-label="Chọn sân con"
      className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:gap-8"
    >
      {groups.map((group) => (
        <div key={group.sport.id} className="flex min-w-0 flex-col gap-2">
          <p aria-hidden="true" className="text-xs leading-4 font-medium text-muted-foreground">
            {group.sport.name}
          </p>
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:px-0">
            {group.courts.map((court) => {
              const checked = court.id === selectedId;
              return (
                <button
                  key={court.id}
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  aria-label={`${court.name} · ${court.sport.name}`}
                  tabIndex={court.id === tabId ? 0 : -1}
                  onClick={() => onSelect(court.id)}
                  onKeyDown={(event) => onKeyDown(event, court.id)}
                  className={cn(
                    "flex h-11 shrink-0 items-center gap-1.5 rounded-lg px-3.5 text-sm font-medium whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:outline-none",
                    checked
                      ? "bg-primary text-primary-foreground"
                      : "border bg-background hover:bg-muted",
                  )}
                >
                  {checked && <Check className="size-4" aria-hidden="true" />}
                  {court.name}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
