"use client";

import { useCallback, useLayoutEffect, useRef, useState, type FocusEvent } from "react";
import type { CellStatus, CourtCells } from "./types";
import { cellKey } from "./use-changed-cells";

// Giữ focus ở đúng ô khi ô đó đổi trạng thái (design realtime-slots 4.4, AC-01.7). Ô Trống là link, ô khác
// là span: đổi trạng thái thì phần tử bị thay và focus rơi về <body>. Logic nằm ở CẤP LƯỚI / BẢNG (một
// `focusKey`, một layout effect tìm ô theo `data-key`), nên từng ô là component thuần, `memo` được.
//
// Ô mới nhận `aria-label` "18:00, vừa được đặt" (span role="group" tabIndex=-1, hoặc link) để trình đọc
// màn hình đọc MỘT lần, không thêm vùng live. Hết focus thì về dạng thường (announce = null).

export type Announce = "booked" | "freed" | "closed" | "past";

const ANNOUNCE_TEXT: Record<Announce, string> = {
  booked: "vừa được đặt",
  freed: "vừa trống",
  closed: "không còn nhận đặt",
  past: "đã qua",
};
const ANNOUNCE_OF: Record<CellStatus, Announce> = {
  AVAILABLE: "freed",
  BOOKED: "booked",
  UNAVAILABLE: "closed",
  PAST: "past",
};

const KEY_ATTRIBUTE = "data-key";
const keyOf = (target: EventTarget): string | null =>
  target instanceof Element
    ? (target.closest(`[${KEY_ATTRIBUTE}]`)?.getAttribute(KEY_ATTRIBUTE) ?? null)
    : null;

export function useCellFocus(courts: readonly CourtCells[]) {
  const container = useRef<HTMLElement | null>(null);
  const ref = useCallback((node: HTMLElement | null) => {
    container.current = node;
  }, []);
  // Ô đang giữ focus và trạng thái của nó lần render trước; `announce` là ô vừa bị thay phần tử
  const [focus, setFocus] = useState<{ key: string; status: CellStatus } | null>(null);
  const [announce, setAnnounce] = useState<{ key: string; kind: Announce } | null>(null);

  const statusOf = (key: string): CellStatus | undefined => {
    const separator = key.indexOf("|");
    const court = courts.find((c) => String(c.id) === key.slice(0, separator));
    return court?.cells.find((cell) => cell.start === key.slice(separator + 1))?.status;
  };

  // Ô đang focus đổi trạng thái → báo. Điều chỉnh state ngay trong render (mẫu của React) để ô mới được
  // vẽ kèm nhãn ngay ở lần commit đó, trước khi layout effect chuyển focus.
  const current = focus ? statusOf(focus.key) : undefined;
  if (focus && current !== undefined && current !== focus.status) {
    setFocus({ key: focus.key, status: current });
    setAnnounce({ key: focus.key, kind: ANNOUNCE_OF[current] });
  }

  useLayoutEffect(() => {
    if (announce === null) return;
    container.current
      ?.querySelector<HTMLElement>(`[${KEY_ATTRIBUTE}="${announce.key}"]`)
      ?.focus({ preventScroll: true });
  }, [announce]);

  const onFocus = (event: FocusEvent<HTMLElement>) => {
    const key = keyOf(event.target);
    if (key === null) return;
    const status = statusOf(key);
    if (status === undefined) return;
    setFocus((f) => (f?.key === key && f.status === status ? f : { key, status }));
  };

  const onBlur = (event: FocusEvent<HTMLElement>) => {
    if (keyOf(event.target) === null) return;
    // Chrome bắn blur NGAY KHI phần tử đang focus bị gỡ khỏi DOM: khi vi nhiệm vụ chạy, phần tử đã rời
    // DOM nên ta giữ `focus` để layout effect chuyển focus sang phần tử mới. Blur thật thì còn trong DOM.
    const target = event.target;
    queueMicrotask(() => {
      if (!target.isConnected) return;
      setFocus(null);
      setAnnounce(null);
    });
  };

  return {
    /** Gắn vào phần tử bao các ô (ul của lưới mobile, khung cuộn của bảng). */
    scopeProps: { ref, onFocus, onBlur },
    /** Nhãn đọc của ô nếu nó vừa bị thay phần tử trong lúc giữ focus. */
    announceLabel(courtId: number, start: string): string | undefined {
      return announce?.key === cellKey(courtId, start)
        ? `${start}, ${ANNOUNCE_TEXT[announce.kind]}`
        : undefined;
    },
  };
}
