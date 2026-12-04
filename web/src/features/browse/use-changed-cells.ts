"use client";

import { useEffect, useState } from "react";
import type { Availability } from "./types";

// Ô đổi trạng thái sau một lần làm mới ngầm được nhấn 2 giây (design realtime-slots 4.2, AC-01.6).
// So hai bản lưới CÙNG NGÀY; bản đầu / đổi ngày không nhấn gì. Chỉ trả khoá ô; kiểu nhấn là CSS
// (slot-highlight.css trong globals.css, chỉ đổi outline / bóng trong, không đổi kích thước).

export const CHANGED_MS = 2000;

const EMPTY: ReadonlySet<string> = new Set<string>();

/** Khoá ô trong tập nhấn: `courtId|start`. */
export const cellKey = (courtId: number, start: string) => `${courtId}|${start}`;

/** Các ô có ở cả hai bản nhưng khác trạng thái. */
export function changedCellKeys(prev: Availability, next: Availability): ReadonlySet<string> {
  if (prev.date !== next.date) return EMPTY;
  const before = new Map<string, string>();
  for (const court of prev.courts) {
    for (const cell of court.cells) before.set(cellKey(court.id, cell.start), cell.status);
  }
  const changed = new Set<string>();
  for (const court of next.courts) {
    for (const cell of court.cells) {
      const key = cellKey(court.id, cell.start);
      const old = before.get(key);
      if (old !== undefined && old !== cell.status) changed.add(key);
    }
  }
  return changed.size > 0 ? changed : EMPTY;
}

const prefersReducedMotion = () =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function useChangedCells(data: Availability | undefined): ReadonlySet<string> {
  const [state, setState] = useState<{
    prev: Availability | undefined;
    changed: ReadonlySet<string>;
  }>({ prev: data, changed: EMPTY });

  // Điều chỉnh state theo dữ liệu mới ngay trong render (mẫu của React), không lặp vì lần sau đã khớp
  if (data !== state.prev) {
    setState({
      prev: data,
      changed: data && state.prev ? changedCellKeys(state.prev, data) : EMPTY,
    });
  }

  useEffect(() => {
    if (state.changed.size === 0) return;
    const timer = setTimeout(
      () => setState((s) => (s.changed === state.changed ? { ...s, changed: EMPTY } : s)),
      CHANGED_MS,
    );
    return () => clearTimeout(timer);
  }, [state.changed]);

  // Giảm chuyển động: đổi ngay, không nhấn (CSS cũng chỉ chạy khi no-preference)
  return state.changed.size > 0 && prefersReducedMotion() ? EMPTY : state.changed;
}
