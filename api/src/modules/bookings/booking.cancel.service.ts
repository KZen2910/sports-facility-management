import type { Prisma } from "../../generated/prisma/client";
import {
  BookingStatus,
  BookingStatusEventKind,
  CancelActor,
  Role,
} from "../../generated/prisma/enums";
import { logger } from "../../lib/logger";
import { LOCKING_TX_OPTIONS, prisma } from "../../lib/prisma";
import { withDeadlockRetry } from "../../lib/transaction";
import { notifyAfter } from "../notifications/notify";
import {
  CANCELLABLE_STATUSES,
  CANCEL_NOTICE_MS,
  adminCancelPolicy,
  cancelPolicy,
  classifyCancelFailure,
  earliestCancellableStart,
} from "./booking.cancel.rules";
import { bookingNotFound } from "./booking.errors";
import { type MyBookingView, myBookingSelect, toMyBookingViews } from "./booking.mine.service";
import { UNDO_EMAIL_DELAY_MS } from "./booking.undo.rules";
import { publishSlots } from "../browse/slots.events";

// Huỷ đơn (design my-account 2.3, admin-bookings 2.5, ADR-0009; ux-power 2.3, ADR-0022).
// Khách tự huỷ (bước 6) và Quản lý huỷ hộ (bước 9) dùng CHUNG một lõi, khác nhau ở bảng chính sách
// theo người huỷ (cancelRuleOf).
//
// Từ bước 23 (hoàn tác huỷ) lõi là MỘT TRANSACTION NGẮN chỉ khoá đúng dòng đơn, vì cần biết trạng
// thái TRƯỚC khi huỷ (PENDING / CONFIRMED) và ghi dòng lịch sử CÙNG lần đổi trạng thái:
//   1. SELECT id FROM bookings WHERE id=? FOR UPDATE            (khoá X một dòng, theo khoá chính)
//   2. đọc đơn (đã khoá) → không có / của người khác → 404; không huỷ được → phân loại lỗi (BR-07)
//   3. UPDATE bookings SET status='CANCELLED', cancelled_at=now, … WHERE id=? AND <cancellable>
//   4. INSERT booking_status_events (kind=CANCEL, from_status=trạng thái cũ, …, created_at=now)
// Hai yêu cầu huỷ song song xếp hàng ở câu 1; yêu cầu sau thấy CANCELLED → 409 như cũ (BR-09).
// Huỷ chỉ GIẢI PHÓNG chỗ / hạn mức nên không cần khoá sân hay khách. Thứ tự khoá toàn hệ thống:
// courts → venues / sports → users → dòng bookings (theo khoá chính). Transaction này chỉ giữ MỘT
// khoá X dòng bookings; INSERT lịch sử có khoá ngoại booking_id xin khoá S đúng dòng đã giữ X;
// actor_id, cancelled_by_id là INT thường (không khoá ngoại) nên không chạm users [TL-3, Q17].
// Huỷ chuỗi và ngừng khách kèm huỷ (cancelUpcomingOfCustomerAsAdmin) KHÔNG đổi, không ghi lịch sử (TL-2).
//
// KHÔNG lọc / join isActive của sân, cụm [Q-QA-06, admin-bookings BR-05]: huỷ đơn ở cụm / sân
// ngừng hoạt động vẫn được.

// Ai huỷ. `userId` luôn lấy từ phiên (req.user), không bao giờ từ request (BR-02).
//   CUSTOMER: chủ đơn – chỉ huỷ đơn của chính mình, trước giờ chơi 24 giờ
//   ADMIN:    Quản lý huỷ hộ – mọi đơn, trước giờ bắt đầu, bắt buộc lý do (đã chuẩn hoá ở schema)
export type CancelActorInput =
  { kind: "CUSTOMER"; userId: number } | { kind: "ADMIN"; userId: number; reason: string };
export type CancelActorKind = CancelActorInput["kind"];

export const CANCELLED_BY: Record<CancelActorKind, CancelActor> = {
  CUSTOMER: CancelActor.CUSTOMER,
  ADMIN: CancelActor.ADMIN,
};

type CancelState = { status: BookingStatus; startAt: Date };

// Chính sách huỷ của một người huỷ (bảng design admin-bookings 2.5). TypeScript bắt buộc switch đủ
// mọi `kind`: thêm người huỷ mới mà quên bảng này là lỗi biên dịch.
export type CancelRule = {
  // Phạm vi đơn / chuỗi được huỷ: khách chỉ của chính mình (đơn của người khác = không tồn tại, Q8)
  scope: { userId?: number };
  // Điều kiện "còn huỷ được" của câu UPDATE – CÙNG điều kiện với `canCancel` (so tới mili giây)
  cancellable: Prisma.BookingWhereInput;
  canCancel: (row: CancelState) => boolean;
  // Tham số thứ 3 của classifyCancelFailure (0 với Quản lý: không có nhánh CANCEL_DEADLINE_PASSED)
  noticeMs: number;
  // Cột ghi thêm khi huỷ (ngoài status, cancelled_at)
  data: Prisma.BookingUpdateManyMutationInput;
};

export const cancelRuleOf = (actor: CancelActorInput, now: Date): CancelRule => {
  switch (actor.kind) {
    case "CUSTOMER":
      return {
        scope: { userId: actor.userId },
        cancellable: {
          status: { in: CANCELLABLE_STATUSES },
          startAt: { gte: earliestCancellableStart(now) }, // so tới mili giây [Q-QA-01]
        },
        canCancel: (row) => cancelPolicy(row, now).cancellable,
        noticeMs: CANCEL_NOTICE_MS,
        // Khách tự huỷ: không lý do, không id người huỷ (TL-8) – hai cột giữ NULL
        data: { cancelledBy: CANCELLED_BY.CUSTOMER },
      };
    case "ADMIN":
      return {
        scope: {},
        cancellable: {
          status: { in: CANCELLABLE_STATUSES },
          startAt: { gt: now }, // chưa bắt đầu, KHÔNG áp 24 giờ [Q1, Q3]
        },
        canCancel: (row) => adminCancelPolicy(row, now),
        noticeMs: 0,
        data: {
          cancelledBy: CANCELLED_BY.ADMIN,
          cancelReason: actor.reason,
          cancelledById: actor.userId,
        },
      };
  }
};

export type CancelResult = { eventId: number; createdAt: Date };

const ROLE_OF: Record<CancelActorKind, Role> = { CUSTOMER: Role.CUSTOMER, ADMIN: Role.ADMIN };

// Lõi huỷ một đơn: khoá dòng đơn, kiểm tra, UPDATE có điều kiện, ghi lịch sử. Lỗi → rollback, không
// ghi gì (kể cả lịch sử). Không trả dữ liệu đơn trong lỗi.
const cancelOne = async (
  bookingId: number,
  actor: CancelActorInput,
  now: Date,
): Promise<CancelResult> => {
  const rule = cancelRuleOf(actor, now);
  return withDeadlockRetry(
    () =>
      prisma.$transaction(async (tx) => {
        // 1 – khoá dòng đơn (chờ khoá > 5 s → 1205 → 503 SERVER_BUSY ở errorHandler)
        await tx.$queryRaw`SELECT id FROM bookings WHERE id = ${bookingId} FOR UPDATE`;
        // 2 – đọc SAU khoá (thấy bản mới nhất đã commit); đơn của người khác = không tồn tại (Q8)
        const current = await tx.booking.findFirst({
          where: { id: bookingId, ...rule.scope },
          select: { status: true, startAt: true },
        });
        if (!current || !rule.canCancel(current)) {
          const failure = classifyCancelFailure(current, now, rule.noticeMs);
          if (failure.unclassified) {
            // Chỉ mã đơn, không dữ liệu cá nhân (không log lý do huỷ)
            logger.warn(
              `[booking.cancel] không phân loại được lý do huỷ thất bại, bookingId=${bookingId}`,
            );
          }
          throw failure.error;
        }
        // 3 – giữ điều kiện cũ trong câu UPDATE (phòng thủ chiều sâu)
        const { count } = await tx.booking.updateMany({
          where: { id: bookingId, ...rule.scope, ...rule.cancellable },
          data: { status: BookingStatus.CANCELLED, cancelledAt: now, ...rule.data },
        });
        if (count !== 1) throw classifyCancelFailure(null, now, rule.noticeMs).error;
        // 4 – lịch sử: created_at = cancelled_at = now (hoàn tác đo 30 giây và so khớp từ đây)
        const event = await tx.bookingStatusEvent.create({
          data: {
            bookingId,
            kind: BookingStatusEventKind.CANCEL,
            actorId: actor.userId,
            actorRole: ROLE_OF[actor.kind],
            fromStatus: current.status,
            toStatus: BookingStatus.CANCELLED,
            reason: actor.kind === "ADMIN" ? actor.reason : null,
            createdAt: now,
          },
          select: { id: true, createdAt: true },
        });
        return { eventId: event.id, createdAt: event.createdAt };
      }, LOCKING_TX_OPTIONS),
    { label: "booking.cancel" },
  );
};

// POST /api/me/bookings/:id/cancel – khách tự huỷ. Chữ ký và hành vi giữ nguyên từ bước 6.
export const cancelBooking = async ({
  bookingId,
  actor,
  now = new Date(),
}: {
  bookingId: number;
  actor: Extract<CancelActorInput, { kind: "CUSTOMER" }>;
  now?: Date;
}): Promise<{ view: MyBookingView; undo: CancelResult }> => {
  const { userId } = actor;
  const undo = await cancelOne(bookingId, actor, now);
  // Email (email BR-01 sự kiện 3, ux-power BR-14): gửi TRỄ 45 giây để khách còn hoàn tác; loader đọc
  // DB lúc chạy và bỏ thư nếu đã hoàn tác. Hàng đợi đầy → gửi ngay (TL-5, khách luôn được báo huỷ).
  // cancelOne chỉ trả về khi giao dịch huỷ đã commit; yêu cầu huỷ thua đã ném lỗi → không email (AC-03.4)
  notifyAfter(
    { kind: "BOOKING_CANCELLED_BY_CUSTOMER", bookingId, statusEventId: undo.eventId },
    UNDO_EMAIL_DELAY_MS,
    { owner: userId, onFull: "sendNow" },
  );
  // Lưới giờ real-time (realtime-slots điểm 3): chỉ khi huỷ được, sau câu UPDATE đã commit
  publishSlots({ kind: "bookings", bookingIds: [bookingId] });
  const row = await prisma.booking.findFirst({
    where: { id: bookingId, userId },
    select: myBookingSelect,
  });
  // Không thể xảy ra (đơn không bị xoá); phòng hờ để không trả 200 rỗng
  if (!row) throw bookingNotFound();
  const [view] = await toMyBookingViews([row], userId, now);
  if (!view) throw bookingNotFound();
  return { view, undo };
};

// POST /api/admin/bookings/:id/cancel – Quản lý huỷ hộ (admin-bookings 2.5). Trả mã lịch sử để web
// hoàn tác; module admin-bookings tự đọc lại chi tiết (bookings không import admin-bookings).
export const cancelBookingAsAdmin = async ({
  bookingId,
  adminId,
  reason,
  now = new Date(),
}: {
  bookingId: number;
  adminId: number;
  reason: string;
  now?: Date;
}): Promise<CancelResult> => {
  const undo = await cancelOne(bookingId, { kind: "ADMIN", userId: adminId, reason }, now);
  // Email báo khách (email BR-01 sự kiện 5, ux-power BR-14): sau commit, gửi trễ 45 giây
  notifyAfter(
    { kind: "BOOKING_CANCELLED_BY_ADMIN", bookingId, statusEventId: undo.eventId },
    UNDO_EMAIL_DELAY_MS,
    { owner: adminId, onFull: "sendNow" },
  );
  publishSlots({ kind: "bookings", bookingIds: [bookingId] }); // realtime-slots điểm 4
  return undo;
};

// people BR-14 (design 2.11, ADR-0012): Quản lý ngừng tài khoản khách KÈM huỷ mọi đơn sắp tới. Chạy
// TRONG transaction của people, SAU câu UPDATE users (đã giữ khoá X dòng khách → đơn mới của khách
// không chen được). Điều kiện "còn huỷ được" lấy từ cancelRuleOf(ADMIN) – một nguồn với huỷ hộ:
//   câu 1 (đọc thường, snapshot tạo SAU khoá users): id đơn PENDING / CONFIRMED có start_at > now
//   câu 2: UPDATE … WHERE id IN (…) AND user_id = ? AND <cancellable> – theo KHOÁ CHÍNH (không quét
//          index phụ → không next-key / gap lock chặn đơn của khách khác). Đơn vừa check-in / vừa bị
//          khách huỷ giữa hai câu tự bị loại. Bỏ câu 2 khi danh sách rỗng.
// UPDATE status không chạm index khoá ngoại nào → không xin khoá S courts / users (ADR-0012 bất biến).
// Trả số dòng câu 2 thực sự đổi (`count`) và id ứng viên của câu 2 (`candidateIds`) để email
// (bước 12, design email 2.3) đọc lại đúng các dòng câu này đã đổi SAU commit. Hàm chạy TRONG
// transaction nên KHÔNG gửi email ở đây – người gọi gửi sau withDeadlockRetry. Không hoàn tiền.
export const cancelUpcomingOfCustomerAsAdmin = async (
  tx: Prisma.TransactionClient,
  {
    customerId,
    adminId,
    reason,
    now,
  }: { customerId: number; adminId: number; reason: string; now: Date },
): Promise<{ count: number; candidateIds: number[] }> => {
  const rule = cancelRuleOf({ kind: "ADMIN", userId: adminId, reason }, now);
  const rows = await tx.booking.findMany({
    where: { userId: customerId, ...rule.cancellable },
    select: { id: true },
  });
  if (rows.length === 0) return { count: 0, candidateIds: [] };
  const candidateIds = rows.map((r) => r.id);
  const { count } = await tx.booking.updateMany({
    where: { id: { in: candidateIds }, userId: customerId, ...rule.cancellable },
    data: { status: BookingStatus.CANCELLED, cancelledAt: now, ...rule.data },
  });
  return { count, candidateIds };
};
