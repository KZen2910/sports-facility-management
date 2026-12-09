import type { BookingStatus, BookingStatusEventKind, Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { undoUntilOf } from "./booking.undo.rules";

// Đọc / dựng lịch sử trạng thái đơn (design ux-power 2.9, BR-16). Số câu cố định: MỘT câu
// booking_status_events cho một đơn.

export type StatusEventRecord = {
  id: number;
  kind: BookingStatusEventKind;
  actorId: number;
  actorRole: Role;
  fromStatus: BookingStatus;
  toStatus: BookingStatus;
  reason: string | null;
  createdAt: Date;
};

export const loadStatusEvents = (bookingId: number): Promise<StatusEventRecord[]> =>
  prisma.bookingStatusEvent.findMany({
    where: { bookingId },
    orderBy: { id: "asc" },
    select: {
      id: true,
      kind: true,
      actorId: true,
      actorRole: true,
      fromStatus: true,
      toStatus: true,
      reason: true,
      createdAt: true,
    },
  });

export type StatusEventItem = {
  id: number;
  kind: BookingStatusEventKind;
  at: string;
  // Chỉ tên và vai trò, KHÔNG id. Luôn có `role` (lưu ở dòng lịch sử); tài khoản không còn → name null
  actor: { name: string | null; role: Role };
  fromStatus: BookingStatus;
  toStatus: BookingStatus;
  reason: string | null;
};

export const toStatusEventItems = (
  events: readonly StatusEventRecord[],
  names: ReadonlyMap<number, string>,
): StatusEventItem[] =>
  [...events]
    .sort((a, b) => a.id - b.id)
    .map((e) => {
      const name = names.get(e.actorId);
      return {
        id: e.id,
        kind: e.kind,
        at: e.createdAt.toISOString(),
        actor: { name: name ?? null, role: e.actorRole },
        fromStatus: e.fromStatus,
        toStatus: e.toStatus,
        reason: e.reason,
      };
    });

// Trường `undo` trả kèm response huỷ / check-in: web đếm hạn theo `meta.serverTime`
export type UndoInfo = { eventId: number; undoUntil: string };

export const undoInfoOf = (result: { eventId: number; createdAt: Date }): UndoInfo => ({
  eventId: result.eventId,
  undoUntil: undoUntilOf(result.createdAt).toISOString(),
});
