"use client";

import { useCallback, useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { SlotsChange } from "@/features/browse/slots-stream";
import { createRefetchGate, type RefetchGate } from "@/lib/realtime/refetch-gate";
import { RECURRING_PREVIEW_KEY } from "./api";

// Làm mới XEM TRƯỚC chuỗi khi một buổi trong 14 ngày bị đặt / huỷ (design realtime-slots 4.3, AC-02.7).
// Gộp 20 giây (không phải 10): xem trước dùng chung hạn mức `recurringPreviewLimiter` 120 / tài khoản
// với thao tác của khách, nên ≤ 45 lần / 15 phút. `ready` (mỗi lần nối) tải lại ngay. Buổi ngoài 14
// ngày không có sự kiện, nên không có gì để nghe (BR-04); xác nhận bị trùng vẫn nhận 409.

export const PREVIEW_REFRESH_WINDOW_MS = 20_000;

export function useRecurringPreviewRefresh({
  active,
  sessionDates,
}: {
  /** Đang ở chế độ Định kỳ. */
  active: boolean;
  /** Ngày VN của các buổi trong xem trước (chỉ ngày trong 14 ngày mới có sự kiện). */
  sessionDates: readonly string[];
}) {
  const queryClient = useQueryClient();
  const gate = useRef<RefetchGate | null>(null);
  const dates = useRef(sessionDates);
  useEffect(() => {
    dates.current = sessionDates;
  });

  useEffect(() => {
    if (!active) return;
    const created = createRefetchGate({
      windowMs: PREVIEW_REFRESH_WINDOW_MS,
      run: () => void queryClient.invalidateQueries({ queryKey: RECURRING_PREVIEW_KEY }),
    });
    gate.current = created;
    return () => {
      created.dispose();
      gate.current = null;
    };
  }, [active, queryClient]);

  const onSlots = useCallback((message: SlotsChange) => {
    if (message.scope === "venue" || message.dates.some((d) => dates.current.includes(d))) {
      gate.current?.trigger();
    }
  }, []);
  const onReady = useCallback(() => gate.current?.now(), []);
  return { onSlots, onReady };
}
