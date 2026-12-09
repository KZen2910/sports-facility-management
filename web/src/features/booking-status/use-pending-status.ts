"use client";

import { useMutationState } from "@tanstack/react-query";
import { useMemo } from "react";
import type { MyBooking } from "@/features/my-bookings/types";
import {
  buildPendingMap,
  buildPendingRestores,
  type PendingEntry,
  type PendingStatusMap,
} from "./pending";
import { BOOKING_STATUS_KEY } from "./keys";
import { STATUS_ACTIONS, type BookingStatus, type StatusAction } from "./types";

const isAction = (value: unknown): value is StatusAction =>
  typeof value === "string" && (STATUS_ACTIONS as readonly string[]).includes(value);

const STATUSES: readonly string[] = ["PENDING", "CONFIRMED", "CHECKED_IN", "CANCELLED"];
const isStatus = (value: unknown): value is BookingStatus =>
  typeof value === "string" && STATUSES.includes(value);

/** Rút gọn một mutation đang chờ; khác dạng (không phải của đổi trạng thái đơn) → null. */
export function toPendingEntry(
  mutationKey: readonly unknown[] | undefined,
  variables: unknown,
  submittedAt: number,
): PendingEntry | null {
  const action = mutationKey?.[1];
  if (!isAction(action)) return null;
  if (typeof variables !== "object" || variables === null || !("bookingId" in variables)) {
    return null;
  }
  const { bookingId } = variables;
  if (typeof bookingId !== "number") return null;
  const restore = "restoreStatus" in variables ? variables.restoreStatus : undefined;
  return {
    action,
    bookingId,
    restoreStatus: isStatus(restore) ? restore : undefined,
    snapshot: "snapshot" in variables ? variables.snapshot : undefined,
    submittedAt,
  };
}

function usePendingEntries(): readonly PendingEntry[] {
  const entries = useMutationState({
    filters: { mutationKey: BOOKING_STATUS_KEY, status: "pending" },
    select: (mutation) =>
      toPendingEntry(
        mutation.options.mutationKey,
        mutation.state.variables,
        mutation.state.submittedAt,
      ),
  });
  // useMutationState trả mảng mới mỗi lần render; khoá theo nội dung để kết quả ổn định
  const signature = entries
    .map((e) => (e ? `${e.bookingId}:${e.action}:${e.restoreStatus ?? ""}:${e.submittedAt}` : ""))
    .join("|");
  return useMemo(
    () => entries.filter((e): e is PendingEntry => e !== null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- signature đại diện cho entries
    [signature],
  );
}

/**
 * Các đơn đang chờ đổi trạng thái (huỷ, hoàn tác huỷ, check-in, hoàn tác check-in) của MỌI nơi trong
 * trang. Mọi chỗ đang hiện đơn gọi hook này và phủ lên dữ liệu của mình (design 4.1).
 */
export function usePendingStatus(): PendingStatusMap {
  const entries = usePendingEntries();
  return useMemo(() => buildPendingMap(entries), [entries]);
}

/** Thẻ "Đơn của tôi" đã chụp của các hoàn tác huỷ đang chờ (để chèn lại thẻ ngay, TB-1). */
export function usePendingRestores(): readonly MyBooking[] {
  const entries = usePendingEntries();
  return useMemo(() => buildPendingRestores(entries), [entries]);
}
