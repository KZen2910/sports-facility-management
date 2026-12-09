import type { StatusAction } from "./types";

/** Tiền tố khoá mutation của mọi thao tác đổi trạng thái đơn có lớp phủ lạc quan. */
export const BOOKING_STATUS_KEY = ["booking-status"] as const;

export const bookingStatusKey = (action: StatusAction) => [...BOOKING_STATUS_KEY, action] as const;
