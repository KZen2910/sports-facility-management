"use client";

import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { isApiError } from "@/lib/api";
import {
  createRefetchGate,
  RATE_LIMIT_BLOCK_MS,
  type RefetchGate,
} from "@/lib/realtime/refetch-gate";
import { availabilityKey } from "./api";
import type { RealtimeMode, SlotsChange, SlotsStreamEvent } from "./slots-stream";

// Làm mới NGẦM lưới giờ theo luồng SSE công khai (design realtime-slots 4.2, BR-05, BR-06).
// - Mở luồng khi `enabled` (lưới đã tải xong) VÀ `inView` (khối lưới từng vào khung nhìn) VÀ trang rảnh
//   (requestIdleCallback, timeout 3 giây; thiếu API thì chờ 1,5 giây). Mã luồng nạp bằng `import()`.
// - Sự kiện đúng ngày đang xem (hoặc cấu hình cụm đổi) → `refetchQueries` query active, qua bộ gộp
//   (1 lần / 10 giây, lệch 0–1 giây). `ready` (mỗi lần nối) làm mới ngay, không tính vào cửa sổ gộp.
// - Không có real-time (không `ready` trong 10 giây, bị từ chối, không có EventSource): mode "poll",
//   làm mới mỗi 60 giây khi tab đang hiện (focus đã có sẵn ở refetchOnWindowFocus của useAvailability).
// - API lưới trả 429: giữ lưới cũ, luồng vẫn mở, mọi lần làm mới sau không sớm hơn 60 giây (BR-05).
// Real-time chỉ để hiển thị: đặt sân vẫn do transaction ở máy chủ quyết định (BR-01).

export const IDLE_TIMEOUT_MS = 3000;
export const IDLE_FALLBACK_MS = 1500;
export const POLL_INTERVAL_MS = 60_000;

export type { RealtimeMode } from "./slots-stream";

type Options = {
  slug: string;
  /** Ngày đang xem. Đổi ngày chỉ đặt lại bộ gộp, không mở luồng mới. */
  date: string;
  /**
   * Lưới đã tải xong (có dữ liệu của ngày đang xem). Chỉ cần đúng MỘT lần: đổi ngày làm lưới tải lại
   * không được đóng rồi mở luồng khác (BR-06), nên hook tự "chốt" giá trị này.
   */
  loaded: boolean;
  /** Công tắc cứng: false khi sang màn thành công đặt sân. */
  enabled?: boolean;
  /** Khối lưới từng vào khung nhìn (trang chi tiết cụm). `/booking/new` bỏ điều kiện này. */
  inView?: boolean;
  /** Mọi khung `slots` nhận được (trang đặt sân dùng để tải lại xem trước chuỗi, báo giá). */
  onSlots?: (message: SlotsChange) => void;
  /** Mỗi lần luồng nối xong (kể cả sau xoay). */
  onReady?: () => void;
};

/** Gọi khi trình duyệt rảnh; trả hàm huỷ. */
export function whenIdle(callback: () => void): () => void {
  if (typeof requestIdleCallback === "function") {
    const id = requestIdleCallback(callback, { timeout: IDLE_TIMEOUT_MS });
    return () => cancelIdleCallback(id);
  }
  const id = setTimeout(callback, IDLE_FALLBACK_MS);
  return () => clearTimeout(id);
}

const isRateLimited = (error: unknown) => isApiError(error) && error.status === 429;

export function useSlotsRealtime({
  slug,
  date,
  loaded,
  enabled = true,
  inView = true,
  onSlots,
  onReady,
}: Options): { mode: RealtimeMode } {
  const queryClient = useQueryClient();
  const [everLoaded, setEverLoaded] = useState(false);
  if (loaded && !everLoaded) setEverLoaded(true);
  const active = enabled && inView && everLoaded;
  const supported = typeof EventSource !== "undefined";
  const [streamMode, setStreamMode] = useState<RealtimeMode>("pending");
  const gateRef = useRef<RefetchGate | null>(null);
  // Giá trị mới nhất cho các callback sống lâu trong luồng (không làm mở lại luồng khi đổi ngày)
  const latest = useRef({ date, onSlots, onReady });
  useEffect(() => {
    latest.current = { date, onSlots, onReady };
  });

  // Đổi ngày: bỏ lần làm mới đã hẹn của ngày cũ (ngày mới tự tải vì staleTime 0)
  useEffect(() => {
    gateRef.current?.reset();
  }, [date]);

  useEffect(() => {
    if (!active) return;
    const gate = createRefetchGate({
      run: () =>
        void queryClient.refetchQueries({
          queryKey: availabilityKey(slug, latest.current.date),
          type: "active",
        }),
    });
    gateRef.current = gate;

    // 429 của API lưới: giữ lưới cũ, lùi nhịp 60 giây (không báo lỗi)
    const unwatch = queryClient.getQueryCache().subscribe((event) => {
      if (event.type !== "updated" || event.action.type !== "error") return;
      const [scope, kind, key] = event.query.queryKey;
      if (scope === "public" && kind === "availability" && key === slug) {
        if (isRateLimited(event.action.error)) gate.block(RATE_LIMIT_BLOCK_MS);
      }
    });

    let cancelled = false;
    let unsubscribe: (() => void) | null = null;
    const handle = (event: SlotsStreamEvent) => {
      if (event.type === "mode") {
        setStreamMode(event.mode);
      } else if (event.type === "ready") {
        latest.current.onReady?.();
        gate.now();
      } else {
        latest.current.onSlots?.(event);
        if (event.scope === "venue" || event.dates.includes(latest.current.date)) gate.trigger();
      }
    };

    // Không có EventSource: poll ngay (mode bên dưới), không cần nạp mã luồng
    const cancelIdle = supported
      ? whenIdle(() => {
          void import("./slots-stream").then((stream) => {
            if (!cancelled) unsubscribe = stream.subscribeSlots(slug, handle);
          });
        })
      : () => undefined;

    return () => {
      cancelled = true;
      cancelIdle();
      unsubscribe?.();
      unwatch();
      gate.dispose();
      gateRef.current = null;
      setStreamMode("pending");
    };
  }, [active, supported, slug, queryClient]);

  const mode: RealtimeMode = !active ? "pending" : supported ? streamMode : "poll";

  // Chế độ poll: làm mới mỗi 60 giây khi tab đang hiện
  useEffect(() => {
    if (mode !== "poll") return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") gateRef.current?.now();
    }, POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [mode]);

  return { mode };
}
