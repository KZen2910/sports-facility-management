import type { BookingStatus } from "@/features/my-bookings/types";

// Kiểu dùng chung của huỷ / check-in có hoàn tác (design ux-power 2.3–2.7, 4.1, ADR-0022).

export type { BookingStatus };

/** Trường `undo` mà 3 API huỷ / check-in trả kèm; web đếm hạn theo `meta.serverTime`. */
export type UndoInfo = { eventId: number; undoUntil: string };

/** Mọi thao tác đổi trạng thái đơn có lớp phủ lạc quan. */
export const STATUS_ACTIONS = ["cancel", "cancel-undo", "check-in", "check-in-undo"] as const;
export type StatusAction = (typeof STATUS_ACTIONS)[number];

/** Biến của mọi mutation đổi trạng thái: luôn có `bookingId` để lớp phủ biết đơn nào. */
export type StatusVariables = { bookingId: number };

/** Hoàn tác huỷ cần biết trạng thái trước khi huỷ để lớp phủ hiện đúng ("Chờ xác nhận" / "Đã xác nhận"). */
export type UndoCancelVariables<Snapshot = undefined> = StatusVariables & {
  eventId: number;
  restoreStatus: BookingStatus;
  /** Ảnh chụp thẻ trước khi huỷ: lớp phủ chèn lại thẻ ngay lúc bấm Hoàn tác (không chờ tải lại). */
  snapshot?: Snapshot;
};
export type UndoCheckInVariables = StatusVariables & { eventId: number };

export type ServerMeta = { serverTime: string };
