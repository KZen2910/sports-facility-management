import type { Prisma } from "../../generated/prisma/client";
import { BookingStatus, CancelActor } from "../../generated/prisma/enums";
import { logger } from "../../lib/logger";
import { prisma } from "../../lib/prisma";
import { notify } from "../notifications/notify";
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
import { publishSlots } from "../browse/slots.events";

// Huỷ đơn (design my-account 2.3, admin-bookings 2.5, ADR-0009 kể cả đoạn bổ sung 2026-11-23).
// Khách tự huỷ (bước 6) và Quản lý huỷ hộ (bước 9) dùng CHUNG một lõi, khác nhau ở bảng chính sách
// theo người huỷ (cancelRuleOf).
//
// MỘT câu UPDATE có điều kiện, autocommit, KHÔNG transaction, KHÔNG khoá sân / khách:
//   khách:    UPDATE bookings SET status='CANCELLED', cancelled_at=?, cancelled_by='CUSTOMER', updated_at=?
//             WHERE id=? AND user_id=? AND status IN ('PENDING','CONFIRMED') AND start_at >= now + 24h
//   Quản lý:  UPDATE bookings SET status='CANCELLED', cancelled_at=?, cancelled_by='ADMIN',
//                                 cancel_reason=?, cancelled_by_id=?, updated_at=?
//             WHERE id=? AND status IN ('PENDING','CONFIRMED') AND start_at > now
// InnoDB khoá X đúng 1 dòng theo khoá chính rồi đánh giá lại điều kiện trên bản mới nhất đã commit:
// 2 yêu cầu huỷ song song → yêu cầu sau chờ khoá dòng, thấy CANCELLED → 0 dòng (BR-09). Huỷ chỉ
// GIẢI PHÓNG chỗ / hạn mức nên không cần khoá sân hay khách: đặt sân song song chỉ có thể thấy
// đơn cũ (409 / 422, thử lại được), không bao giờ đặt trùng hay vượt 10 đơn.
// Thứ tự khoá toàn hệ thống: courts → venues / sports → users → dòng bookings (theo khoá chính).
// Huỷ chỉ giữ một khoá dòng bookings và không xin khoá nào khác; cancelled_by là enum,
// cancelled_by_id là INT thường – không khoá ngoại nào nên không lấy khoá S trên users [TL-3, Q17].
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

// Lõi huỷ một đơn: câu UPDATE có điều kiện; 0 dòng → đọc lại SAU câu UPDATE (thấy trạng thái mới
// nhất) và ném lỗi theo BR-07. Không trả dữ liệu đơn trong lỗi.
const cancelOne = async (bookingId: number, actor: CancelActorInput, now: Date): Promise<void> => {
  const rule = cancelRuleOf(actor, now);
  const { count } = await prisma.booking.updateMany({
    where: { id: bookingId, ...rule.scope, ...rule.cancellable },
    data: { status: BookingStatus.CANCELLED, cancelledAt: now, ...rule.data },
  });
  if (count === 1) return;

  const current = await prisma.booking.findFirst({
    where: { id: bookingId, ...rule.scope },
    select: { status: true, startAt: true },
  });
  const failure = classifyCancelFailure(current, now, rule.noticeMs);
  if (failure.unclassified) {
    // Chỉ mã đơn, không dữ liệu cá nhân (không log lý do huỷ)
    logger.warn(`[booking.cancel] không phân loại được lý do huỷ thất bại, bookingId=${bookingId}`);
  }
  throw failure.error;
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
}): Promise<MyBookingView> => {
  const { userId } = actor;
  await cancelOne(bookingId, actor, now);
  // Email (email BR-01 sự kiện 3): cancelOne chỉ trả về khi câu UPDATE autocommit đổi đúng 1 dòng;
  // yêu cầu huỷ thua (0 dòng) đã ném lỗi ở trên → không email (AC-03.4)
  notify({ kind: "BOOKING_CANCELLED_BY_CUSTOMER", bookingId });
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
  return view;
};

// POST /api/admin/bookings/:id/cancel – Quản lý huỷ hộ (admin-bookings 2.5). Trả void: module
// admin-bookings tự đọc lại chi tiết (bookings không import admin-bookings).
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
}): Promise<void> => {
  await cancelOne(bookingId, { kind: "ADMIN", userId: adminId, reason }, now);
  // Email báo khách (email BR-01 sự kiện 5): sau câu UPDATE đã commit, chỉ khi đổi được 1 dòng
  notify({ kind: "BOOKING_CANCELLED_BY_ADMIN", bookingId });
  publishSlots({ kind: "bookings", bookingIds: [bookingId] }); // realtime-slots điểm 4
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
