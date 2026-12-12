"use client";

import { useCallback, useLayoutEffect, useMemo, useRef } from "react";
import { cn } from "@/lib/utils";
import { autoScrollTarget } from "../grid";
import { useCellFocus } from "../use-cell-focus";
import { cellKey } from "../use-changed-cells";
import type { CourtCells } from "../types";
import { TableCell } from "./slot-cell";

// Bảng sân × giờ cho màn hình ≥ 1024px (design venue-browse 4.4, AC-04.6): cột tên sân sticky,
// chỉ khung bảng cuộn ngang. Bấm tên sân để chọn sân cho bảng giá.
// Tự cuộn (Q-QA-04): mỗi lần ngày chuyển SANG hôm nay → cột ô đầu tiên chưa qua, sát mép phải cột
// tên; ngày khác → đầu bảng. Không chạy lại khi refetch cùng ngày. Mobile không tự cuộn.

type Props = {
  courts: readonly CourtCells[];
  sportName: (sportId: number) => string;
  date: string;
  isToday: boolean;
  /** false khi đang hiện lưới cũ chờ ngày mới (placeholder): chưa tự cuộn. */
  ready: boolean;
  selectedId: number | null;
  onSelect: (id: number) => void;
  /** Ô vừa đổi trạng thái (khoá `courtId|start`), nhấn 2 giây. */
  changed?: ReadonlySet<string>;
};

const DESKTOP = "(min-width: 1024px)";

export function CourtTable({
  courts,
  sportName,
  date,
  isToday,
  ready,
  selectedId,
  onSelect,
  changed,
}: Props) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const { scopeProps, announceLabel } = useCellFocus(courts);
  const scopeRef = scopeProps.ref;
  const setScroller = useCallback(
    (node: HTMLDivElement | null) => {
      scrollerRef.current = node;
      scopeRef(node);
    },
    [scopeRef],
  );
  const scrolledDate = useRef<string | null>(null);
  const header = useMemo(() => courts[0]?.cells ?? [], [courts]);

  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller || !ready || scrolledDate.current === date) return;
    if (!window.matchMedia(DESKTOP).matches) return;
    scrolledDate.current = date;

    const target = isToday ? autoScrollTarget(header) : "start";
    if (target === "start") {
      scroller.scrollLeft = 0;
    } else if (target === "end") {
      scroller.scrollLeft = scroller.scrollWidth;
    } else {
      const column = scroller.querySelector<HTMLElement>(`[data-col="${target.index}"]`);
      const sticky = scroller.querySelector<HTMLElement>("[data-sticky-col]");
      if (column) scroller.scrollLeft = column.offsetLeft - (sticky?.offsetWidth ?? 0);
    }
  }, [date, isToday, ready, header]);

  return (
    // relative: chữ sr-only (position absolute) trong ô phải nằm trong khung cuộn, nếu không sẽ kéo
    // rộng cả trang
    <div
      ref={setScroller}
      onFocus={scopeProps.onFocus}
      onBlur={scopeProps.onBlur}
      data-season-slot="gift-grid"
      className="relative overflow-x-auto rounded-xl border"
    >
      <table className="border-separate border-spacing-1 text-sm">
        <caption className="sr-only">Lịch sân theo giờ, mỗi ô 30 phút</caption>
        <thead>
          <tr>
            <th
              scope="col"
              data-sticky-col
              className="sticky left-0 z-10 w-[168px] min-w-[168px] bg-background px-2 text-left text-xs font-medium text-muted-foreground"
            >
              Sân
            </th>
            {header.map((cell, index) => (
              <th
                key={cell.start}
                scope="col"
                data-col={index}
                className="w-[76px] min-w-[76px] text-center text-xs font-medium text-muted-foreground tabular-nums"
              >
                {cell.start}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {courts.map((court) => {
            const selected = court.id === selectedId;
            return (
              <tr key={court.id}>
                <th
                  scope="row"
                  className={cn(
                    "sticky left-0 z-10 rounded-md p-0 text-left font-normal",
                    selected ? "bg-muted" : "bg-background",
                  )}
                >
                  <button
                    type="button"
                    aria-pressed={selected}
                    onClick={() => onSelect(court.id)}
                    className="flex h-11 w-full flex-col justify-center rounded-md px-2 text-left hover:bg-muted focus-ring"
                  >
                    <span className="truncate text-sm leading-5 font-medium">{court.name}</span>
                    {/* Hàng đang chọn có nền muted: muted-foreground chỉ 4,34:1 → neutral-600 (BUG-05) */}
                    <span
                      className={cn(
                        "truncate text-xs leading-4",
                        selected ? "text-muted-foreground" : "text-muted-foreground",
                      )}
                    >
                      {sportName(court.sportId)}
                      {selected && " · Đang xem giá"}
                    </span>
                  </button>
                </th>
                {court.cells.map((cell) => (
                  <td key={cell.start} className="p-0">
                    <TableCell
                      cell={cell}
                      courtId={court.id}
                      courtName={court.name}
                      date={date}
                      changed={changed?.has(cellKey(court.id, cell.start))}
                      announce={announceLabel(court.id, cell.start)}
                    />
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
