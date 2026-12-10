import type { CardView, ProposalCard } from "./ai-types";

// Trạng thái thẻ xác nhận (thuần, không DOM). Thẻ hết hạn khi now >= expiresAt (design 2.5): mốc này
// khớp với máy chủ, confirm trả 410 từ đúng thời điểm đó.

export const isExpiredAt = (card: Pick<CardView, "expiresAt">, nowMs: number): boolean =>
  nowMs >= Date.parse(card.expiresAt);

export const toCardView = (card: ProposalCard): CardView => ({ ...card });

/**
 * Thẻ PENDING đã quá hạn → EXPIRED. Dùng khi đọc từ sessionStorage và khi hết giờ: không bao giờ để một
 * thẻ quá hạn thành nút bấm được (TC-113, TC-124).
 */
export function settleExpiry(card: CardView, nowMs: number): CardView {
  return card.status === "PENDING" && isExpiredAt(card, nowMs)
    ? { ...card, status: "EXPIRED" }
    : card;
}

/** Thẻ còn bấm được (cần gọi dismiss khi "Bắt đầu lại"). */
export const isLivePending = (card: CardView, nowMs: number): boolean =>
  card.status === "PENDING" && !isExpiredAt(card, nowMs);
