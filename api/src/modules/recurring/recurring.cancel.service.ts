import { BookingStatus } from "../../generated/prisma/enums";
import { unprocessable } from "../../lib/errors";
import { prisma } from "../../lib/prisma";
import { type CancelActorInput, cancelRuleOf } from "../bookings/booking.cancel.service";
import { notify } from "../notifications/notify";
import { recurringNotFound } from "./recurring.mine.service";
import { loadOriginStarts } from "../bookings/booking.move.read";
import {
  type RecurringView,
  originInputsOf,
  recurringViewSelect,
  toRecurringView,
} from "./recurring.view";
import { publishSlots } from "../browse/slots.events";

// POST /api/me/recurring-bookings/:id/cancel – huỷ mọi buổi còn huỷ được của chuỗi (design
// recurring-booking 2.7, Q8, ADR-0009, ADR-0010, TL-5).
//
// KHÔNG transaction dài, KHÔNG khoá sân / khách (huỷ chỉ giải phóng chỗ và hạn mức):
//   1. Đọc thường id các buổi của chuỗi (WHERE recurring_bookings.id = ? AND user_id = ?).
//   2. MỘT câu UPDATE có điều kiện, autocommit:
//        UPDATE bookings SET status = 'CANCELLED', cancelled_at, cancelled_by
//        WHERE id IN (…) AND recurring_id = ? AND user_id = ?
//          AND status IN ('PENDING', 'CONFIRMED') AND start_at >= now + 24h
//      Lọc theo KHOÁ CHÍNH (id IN, ≤ 12 dòng) chứ không theo recurring_id: UPDATE quét index phụ
//      ở REPEATABLE READ lấy next-key lock (cả khoảng trống) trên index đó, có thể chặn INSERT buổi
//      của chuỗi khác đang tạo. Theo khoá chính chỉ khoá đúng các dòng, giống huỷ một đơn. Chuỗi
//      không bao giờ được thêm buổi sau khi tạo [Q15] nên danh sách đọc ở bước 1 là đủ.
//      Điều kiện trạng thái / 24 giờ nằm TRONG WHERE: buổi vừa bị huỷ lẻ ở tab khác, vừa check-in,
//      vừa qua mốc 24 giờ giữa bước 1 và 2 tự bị loại; mỗi buổi chỉ bị huỷ một lần (BR-12). Một câu
//      UPDATE là nguyên tử (AC-04.5). recurringId, userId vẫn trong WHERE (phòng thủ chiều sâu).
// KHÔNG lọc isActive của sân / cụm (BR-14, my-account Q-QA-06): cụm ngừng vẫn huỷ được.
//
// Quản lý huỷ phần còn lại của chuỗi (admin-bookings 2.6, BR-09) dùng CÙNG lõi `cancelSeries` với
// bảng chính sách theo người huỷ (cancelRuleOf): không lọc user_id, điều kiện start_at > now (không
// áp 24 giờ), ghi thêm cancel_reason, cancelled_by_id.

// Câu lỗi theo người huỷ: khách giữ câu cũ kèm "24 giờ"; Quản lý câu ngắn (admin-bookings 2.6)
const NOTHING_TO_CANCEL_MESSAGES: Record<CancelActorInput["kind"], string> = {
  CUSTOMER: "Chuỗi không còn buổi nào huỷ được (chỉ huỷ được buổi trước giờ chơi 24 giờ)",
  ADMIN: "Chuỗi không còn buổi nào huỷ được",
};
const nothingToCancel = (actor: CancelActorInput) =>
  unprocessable("NOTHING_TO_CANCEL", NOTHING_TO_CANCEL_MESSAGES[actor.kind]);

// Lõi: đọc buổi → lọc buổi còn huỷ được → một câu UPDATE theo khoá chính. Trả số buổi THỰC SỰ huỷ
// (`count`) và id ứng viên của câu UPDATE (`candidateIds`): email (bước 12, design email 2.3) đọc
// lại đúng các dòng câu này đã đổi (cancelled_at = now, đúng người huỷ).
const cancelSeries = async (
  recurringId: number,
  actor: CancelActorInput,
  now: Date,
): Promise<{ count: number; candidateIds: number[] }> => {
  const rule = cancelRuleOf(actor, now);

  // 1 – đọc thường; khách: chuỗi của người khác = không tồn tại → 404 (AC-03.3)
  const series = await prisma.recurringBooking.findFirst({
    where: { id: recurringId, ...rule.scope },
    select: { bookings: { select: { id: true, status: true, startAt: true } } },
  });
  if (!series) throw recurringNotFound();
  const candidateIds = series.bookings.filter((b) => rule.canCancel(b)).map((b) => b.id);
  if (candidateIds.length === 0) throw nothingToCancel(actor);

  // 2 – một câu ghi có điều kiện theo khoá chính
  const { count } = await prisma.booking.updateMany({
    where: { id: { in: candidateIds }, recurringId, ...rule.scope, ...rule.cancellable },
    data: { status: BookingStatus.CANCELLED, cancelledAt: now, ...rule.data },
  });
  // 3 – yêu cầu song song đã huỷ hết / buổi vừa qua mốc → không còn gì để huỷ
  if (count === 0) throw nothingToCancel(actor);
  return { count, candidateIds };
};

type CancelRecurringResult = { view: RecurringView; cancelledCount: number };

// POST /api/me/recurring-bookings/:id/cancel – khách. Chữ ký và hành vi giữ nguyên từ bước 7.
export const cancelRecurring = async ({
  recurringId,
  actor,
  now = new Date(),
}: {
  recurringId: number;
  actor: Extract<CancelActorInput, { kind: "CUSTOMER" }>;
  now?: Date;
}): Promise<CancelRecurringResult> => {
  const { userId } = actor;
  const { count: cancelledCount, candidateIds } = await cancelSeries(recurringId, actor, now);
  // 1 email tổng hợp (email BR-01 sự kiện 4): cancelSeries chỉ trả về khi count > 0
  notify({ kind: "SERIES_CANCELLED_BY_CUSTOMER", recurringId, candidateIds, cancelledAt: now });
  publishSlots({ kind: "bookings", bookingIds: candidateIds }); // realtime-slots điểm 5
  const row = await prisma.recurringBooking.findFirst({
    where: { id: recurringId, userId },
    select: recurringViewSelect,
  });
  // Không thể xảy ra (dòng recurring_bookings không bao giờ bị xoá, BR-13)
  if (!row) throw recurringNotFound();
  const originStarts = await loadOriginStarts(originInputsOf(row));
  return { view: toRecurringView(row, now, originStarts), cancelledCount };
};

// POST /api/admin/recurring-bookings/:id/cancel – Quản lý huỷ mọi buổi còn huỷ được (BR-09).
// Dòng recurring_bookings không đổi; trạng thái chuỗi vẫn suy ra từ các buổi.
export const cancelRecurringAsAdmin = async ({
  recurringId,
  adminId,
  reason,
  now = new Date(),
}: {
  recurringId: number;
  adminId: number;
  reason: string;
  now?: Date;
}): Promise<{ recurringId: number; cancelledCount: number }> => {
  const { count: cancelledCount, candidateIds } = await cancelSeries(
    recurringId,
    { kind: "ADMIN", userId: adminId, reason },
    now,
  );
  // 1 email báo khách (email BR-01 sự kiện 6): sau câu UPDATE đã commit, chỉ khi count > 0
  notify({
    kind: "SERIES_CANCELLED_BY_ADMIN",
    recurringId,
    candidateIds,
    cancelledAt: now,
    adminId,
  });
  publishSlots({ kind: "bookings", bookingIds: candidateIds }); // realtime-slots điểm 6
  return { recurringId, cancelledCount };
};
