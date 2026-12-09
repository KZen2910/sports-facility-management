import type { StatusAction } from "./types";

/** Tiền tố khoá mutation của mọi thao tác đổi trạng thái đơn có lớp phủ lạc quan. */
export const BOOKING_STATUS_KEY = ["booking-status"] as const;

export const bookingStatusKey = (action: StatusAction) => [...BOOKING_STATUS_KEY, action] as const;

/**
 * Bộ lọc `predicate` cho `useIsMutating`: chỉ tính mutation đang chờ mà `variables[field]` đúng bằng
 * `expected` (đơn / chuỗi đang mở). `expected` null hoặc biến khác dạng → không khớp (ux-power T-4).
 */
export const targetsId =
  (field: string, expected: number | null) =>
  (mutation: { state: { variables: unknown } }): boolean => {
    const { variables } = mutation.state;
    if (expected === null || typeof variables !== "object" || variables === null) return false;
    return (variables as Record<string, unknown>)[field] === expected;
  };
