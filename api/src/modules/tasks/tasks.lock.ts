import type { Prisma } from "../../generated/prisma/client";
import { BookingStatus, Role, TaskStatus } from "../../generated/prisma/enums";
import { LOCKING_TX_OPTIONS, prisma } from "../../lib/prisma";
import { withDeadlockRetry } from "../../lib/transaction";
import {
  assigneeInvalid,
  bookingCancelled,
  bookingNotFound,
  courtInactive,
  courtNotFound,
  limitReached,
} from "./tasks.errors";
import { type AttachmentInput, OPEN_LIMIT } from "./tasks.rules";

// Khung transaction ghi việc và các phép kiểm đọc thường (design tasks 2.6, 3.3, ADR-0013).
//
// BẤT BIẾN (a): câu ĐẦU TIÊN của mọi transaction ghi việc là khoá dòng task_boards (id = 1) – mọi
// lệnh ghi việc xếp hàng ở đây, lúc chưa giữ khoá nào → không thể nằm trong vòng chờ. Sau khoá chỉ
// ĐỌC THƯỜNG (snapshot InnoDB tạo ở câu đọc thường đầu tiên, sau khi đã có khoá → thấy bản mới
// nhất), KHÔNG FOR UPDATE / FOR SHARE bảng cha (ADR-0011 phương án 3), rồi ghi tasks theo khoá chính.
// Thứ tự khoá toàn hệ thống: courts → venues / sports → users → staff_venues → bookings →
// task_boards → tasks. Ngoài module này không transaction nào khoá task_boards / tasks (bất biến b).

export type Tx = Prisma.TransactionClient;

export const withTaskBoardLock = <T>(label: string, run: (tx: Tx) => Promise<T>): Promise<T> =>
  withDeadlockRetry(
    () =>
      prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM task_boards WHERE id = 1 FOR UPDATE`;
        return run(tx);
      }, LOCKING_TX_OPTIONS),
    { label },
  );

// Giới hạn 500 việc chưa Xong (BR-11): dùng chung cho tạo, PATCH rời Xong, move rời Xong, nhân viên
// Hoàn tác (Q-QA-04). Đếm sau khoá bảng nên hai lệnh song song không vượt được 500.
export const assertOpenLimit = async (tx: Tx) => {
  const open = await tx.task.count({ where: { status: { not: TaskStatus.DONE } } });
  if (open >= OPEN_LIMIT) throw limitReached();
};

// Gắn kèm MỚI (đọc thường): sân phải có, sân và cụm đang hoạt động; đơn phải có, không huỷ (sân /
// cụm của đơn ngừng vẫn gắn được – đơn là sự kiện đã có). Trả cụm của gắn kèm.
export const resolveAttachment = async (tx: Tx, a: AttachmentInput): Promise<number | null> => {
  if (a.courtId !== null) {
    const court = await tx.court.findUnique({
      where: { id: a.courtId },
      select: { isActive: true, venueId: true, venue: { select: { isActive: true } } },
    });
    if (!court) throw courtNotFound();
    if (!court.isActive || !court.venue.isActive) throw courtInactive();
    return court.venueId;
  }
  if (a.bookingId !== null) {
    const booking = await tx.booking.findUnique({
      where: { id: a.bookingId },
      select: { status: true, court: { select: { venueId: true } } },
    });
    if (!booking) throw bookingNotFound();
    if (booking.status === BookingStatus.CANCELLED) throw bookingCancelled();
    return booking.court.venueId;
  }
  return null;
};

// Cụm của gắn kèm HIỆN TẠI (không kiểm trạng thái – đã gắn từ trước)
export const currentVenueId = async (tx: Tx, a: AttachmentInput): Promise<number | null> => {
  if (a.courtId !== null) {
    const court = await tx.court.findUnique({
      where: { id: a.courtId },
      select: { venueId: true },
    });
    return court?.venueId ?? null;
  }
  if (a.bookingId !== null) {
    const booking = await tx.booking.findUnique({
      where: { id: a.bookingId },
      select: { court: { select: { venueId: true } } },
    });
    return booking?.court.venueId ?? null;
  }
  return null;
};

// Người làm (đọc thường, BR-03): STAFF đang hoạt động, và được gán cụm khi việc gắn sân / đơn
export const validateAssignee = async (tx: Tx, assigneeId: number, venueId: number | null) => {
  const ok = await tx.user.findFirst({
    where: {
      id: assigneeId,
      role: Role.STAFF,
      isActive: true,
      ...(venueId === null ? {} : { staffVenues: { some: { venueId } } }),
    },
    select: { id: true },
  });
  if (!ok) throw assigneeInvalid();
};
