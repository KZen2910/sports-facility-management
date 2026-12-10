import { AppError, conflict, serverBusy } from "../../lib/errors";
import { isLockWaitTimeout, isTransactionTimeout } from "../../lib/prismaErrors";
import { cancelBooking } from "../bookings/booking.cancel.service";
import { type BookingView, createBooking } from "../bookings/booking.service";
import type { MyBookingView } from "../bookings/booking.mine.service";
import { undoUntilOf } from "../bookings/booking.undo.rules";
import {
  type BookPayload,
  type CancelPayload,
  type Proposal,
  type ProposalStore,
  cardOf,
} from "./ai.proposals";
import type { ProposalCard } from "./ai.types";

// Bấm nút trên thẻ (design ai-assistant 2.7, 2.8, 2.10): đây là chỗ DUY NHẤT trợ lý được ghi dữ liệu,
// và nó gọi lại ĐÚNG service đặt / huỷ có sẵn (transaction, FOR UPDATE, expectedPrice, giới hạn 10 đơn,
// huỷ ≥ 24 giờ, email, lưới giờ real-time). Không cần AI_ENABLED, không gọi Anthropic, không trừ lượt AI.

export type ConfirmBookResult = { card: ProposalCard; booking: BookingView };
export type ConfirmCancelResult = {
  card: ProposalCard;
  booking: MyBookingView;
  undo: { eventId: number; undoUntil: string };
};
export type ConfirmResult = ConfirmBookResult | ConfirmCancelResult;

// Một body cho mọi trường hợp không dùng được: không có / của người khác / hết hạn / đã đóng (AC-04.5)
export const proposalExpired = () =>
  new AppError(410, "PROPOSAL_EXPIRED", "Đề xuất đã hết hạn, bạn hỏi lại nhé");
export const proposalBusy = () =>
  conflict("PROPOSAL_BUSY", "Đề xuất đang được xử lý, vui lòng đợi một chút");

const isBook = (p: Proposal): p is Proposal & { payload: BookPayload } => p.kind === "BOOK";
const isCancel = (p: Proposal): p is Proposal & { payload: CancelPayload } => p.kind === "CANCEL";

type PriceChangedDetails = { totalPrice: string; breakdown?: unknown };
const priceChangedDetails = (err: AppError): PriceChangedDetails | null => {
  const d = err.details;
  if (typeof d !== "object" || d === null || !("totalPrice" in d)) return null;
  return typeof d.totalPrice === "string"
    ? { totalPrice: d.totalPrice, breakdown: "breakdown" in d ? d.breakdown : undefined }
    : null;
};

// Đổi trạng thái đề xuất theo lỗi của service rồi ném lại lỗi cho errorHandler:
//  - PRICE_CHANGED: về PENDING với giá mới, gia hạn 10 phút, kèm thẻ mới trong details.card
//  - hệ thống bận / lỗi 5xx / lỗi lạ: về PENDING (bấm lại được; ALREADY_BOOKED chặn đặt đôi)
//  - lỗi nghiệp vụ còn lại (trùng giờ, 422, 404, 409 …): CLOSED
const settleFailure = (
  store: ProposalStore,
  proposal: Proposal,
  err: unknown,
  now: Date,
): never => {
  if (err instanceof AppError) {
    if (err.code === "PRICE_CHANGED") {
      const details = priceChangedDetails(err);
      if (details) {
        store.revertPending(proposal, { price: details.totalPrice, now });
        throw new AppError(409, "PRICE_CHANGED", err.message, {
          ...details,
          card: cardOf(proposal, now),
        });
      }
    }
    if (err.status >= 500) store.revertPending(proposal);
    else store.close(proposal);
    throw err;
  }
  store.revertPending(proposal);
  if (isTransactionTimeout(err) || isLockWaitTimeout(err)) throw serverBusy();
  throw err;
};

// `proposal` đã được loadProposal tìm đúng chủ (id + userId của phiên) và còn hiệu lực.
export const confirmProposal = async (
  store: ProposalStore,
  proposal: Proposal,
  userId: number,
  now: Date = new Date(),
): Promise<ConfirmResult> => {
  // Bấm lần 2 sau khi đã xong: trả lại đúng kết quả cũ, KHÔNG tạo đơn / email mới
  if (proposal.status === "DONE") return proposal.result as ConfirmResult;
  // PENDING → CONFIRMING là đồng bộ: hai cú bấm song song chỉ một cú đi tiếp
  if (!store.beginConfirm(proposal)) throw proposalBusy();

  try {
    if (isBook(proposal)) {
      const { courtId, startAt, endAt } = proposal.payload;
      const booking = await createBooking(
        userId,
        { courtId, startAt, endAt, expectedPrice: proposal.price },
        now,
      );
      store.markDone(proposal, booking.id, now);
      const result: ConfirmBookResult = { card: cardOf(proposal, now), booking };
      proposal.result = result;
      return result;
    }
    if (isCancel(proposal)) {
      const { view, undo } = await cancelBooking({
        bookingId: proposal.payload.bookingId,
        actor: { kind: "CUSTOMER", userId },
        now,
      });
      store.markDone(proposal, view.id, now);
      const result: ConfirmCancelResult = {
        card: cardOf(proposal, now),
        booking: view,
        undo: { eventId: undo.eventId, undoUntil: undoUntilOf(undo.createdAt).toISOString() },
      };
      proposal.result = result;
      return result;
    }
    throw new Error("Loại đề xuất không hợp lệ");
  } catch (err) {
    return settleFailure(store, proposal, err, now);
  }
};

// Bấm "Bỏ qua" / "Giữ đơn" / "Bắt đầu lại": idempotent (204), không cho dò id
export const dismissProposal = (
  store: ProposalStore,
  proposalId: string,
  userId: number,
  now: Date = new Date(),
): void => {
  if (store.dismiss(proposalId, userId, now) === "busy") throw proposalBusy();
};
