import { Role } from "../../generated/prisma/enums";
import type { BookingStatus, BookingStatusEventKind } from "../../generated/prisma/enums";
import { conflict, unprocessable } from "../../lib/errors";

// Hằng và quy tắc thuần của hoàn tác (design ux-power 2.1, ADR-0021 cho dời đơn, ADR-0022 cho huỷ /
// check-in). Không đọc DB, không phụ thuộc múi giờ máy chạy. Dời đơn (bước 22) và huỷ / check-in
// (bước 23) dùng CHUNG các hằng này.

export const UNDO_UI_MS = 15_000; // toast "Hoàn tác" trên giao diện (Q9)
export const UNDO_SERVER_MS = 30_000; // máy chủ nhận hoàn tác tới 30 giây (bù mạng chậm)
// 30 giây hạn hoàn tác + 15 giây chờ commit (TL-4 bước 22); email huỷ dùng cùng độ trễ (BR-14)
export const UNDO_EMAIL_DELAY_MS = 45_000;
export const RESCHEDULE_EMAIL_DELAY_MS = UNDO_EMAIL_DELAY_MS;

export const undoNotAvailable = () =>
  unprocessable("UNDO_NOT_AVAILABLE", "Không thể hoàn tác thao tác này nữa");
// Khác `undoConflict` của dời đơn ("khung giờ cũ"): ở đây là khung giờ của chính đơn vừa huỷ
export const undoCancelConflict = () =>
  conflict("BOOKING_CONFLICT", "Không hoàn tác được: khung giờ này vừa có người đặt");

// Vai trò ghi vào lịch sử theo người làm (một nguồn cho huỷ và hoàn tác)
export const ROLE_OF: Record<"ADMIN" | "CUSTOMER", Role> = {
  ADMIN: Role.ADMIN,
  CUSTOMER: Role.CUSTOMER,
};

// Hạn hiển thị toast: createdAt + 15 giây. Web đếm theo `meta.serverTime`, không theo đồng hồ máy.
export const undoUntilOf = (createdAt: Date): Date => new Date(createdAt.getTime() + UNDO_UI_MS);

type UndoEvent = {
  id: number;
  kind: BookingStatusEventKind;
  actorId: number;
  actorRole: Role;
  createdAt: Date;
};

type UndoBooking = {
  status: BookingStatus;
  courtId: number;
  startAt: Date;
  cancelledAt: Date | null;
  checkedInById: number | null;
  checkedInAt: Date | null;
};

// Mọi điều kiện của BR-13, tính trên dữ liệu đọc SAU khi đã khoá đơn (không giữ gì trong bộ nhớ):
//   - sự kiện đúng loại (`expectedKind` = CANCEL hoặc CHECK_IN) và là dòng MỚI NHẤT của đơn
//   - đúng người làm và đúng vai trò (`actorRole` của route)
//   - chưa quá UNDO_SERVER_MS (so tới mili giây: 30 000 được, 30 001 không)
//   - đơn vẫn đúng trạng thái do chính thao tác đó để lại (cột cancelled_at / checked_in_at khớp
//     created_at của sự kiện – cùng giá trị `now`)
//   - hoàn tác huỷ: sân không đổi và đơn chưa bắt đầu; hoàn tác check-in: KHÔNG đòi còn trong cửa
//     sổ check-in
export const canUndoStatusEvent = ({
  event,
  latestId,
  actorId,
  actorRole,
  booking,
  courtId,
  now,
  expectedKind,
}: {
  event: UndoEvent;
  latestId: number | null;
  actorId: number;
  actorRole: Role;
  booking: UndoBooking;
  courtId: number;
  now: Date;
  expectedKind: "CANCEL" | "CHECK_IN";
}): boolean => {
  if (event.kind !== expectedKind) return false;
  if (event.actorId !== actorId || event.actorRole !== actorRole) return false;
  if (latestId !== event.id) return false;
  if (now.getTime() - event.createdAt.getTime() > UNDO_SERVER_MS) return false;
  if (expectedKind === "CANCEL") {
    return (
      booking.status === "CANCELLED" &&
      booking.cancelledAt !== null &&
      booking.cancelledAt.getTime() === event.createdAt.getTime() &&
      booking.courtId === courtId &&
      booking.startAt.getTime() > now.getTime()
    );
  }
  return (
    booking.status === "CHECKED_IN" &&
    booking.checkedInById === actorId &&
    booking.checkedInAt !== null &&
    booking.checkedInAt.getTime() === event.createdAt.getTime()
  );
};
