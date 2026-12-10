import { randomUUID } from "node:crypto";
import {
  PROPOSAL_SWEEP_MS,
  PROPOSAL_TTL_MS,
  PROPOSALS_MAX_TOTAL,
  PROPOSALS_PER_USER,
} from "./ai.config";
import type { ConfirmResult, ProposalCard, ProposalKind } from "./ai.types";

// Kho đề xuất trong bộ nhớ tiến trình (design ai-assistant 2.5, ADR-0023): mỗi đề xuất gắn với userId
// lấy từ phiên, hiệu lực 10 phút, máy trạng thái PENDING → CONFIRMING → DONE | CLOSED. Một instance
// (như rate limit, hub SSE ADR-0017); khởi động lại thì mất, người dùng chỉ việc hỏi lại.
// Mọi hàm nhận `now` tường minh để test cố định thời gian. Mọi chuyển trạng thái là ĐỒNG BỘ (một
// luồng JS) nên hai cú bấm song song chỉ một cú đi tiếp.

export type ProposalStatus = "PENDING" | "CONFIRMING" | "DONE" | "CLOSED";

export type BookPayload = { courtId: number; startAt: Date; endAt: Date };
export type CancelPayload = { bookingId: number };

// Thông tin hiển thị thẻ (cụm, sân, giờ) lấy một lần lúc tạo, để dựng lại thẻ khi xác nhận
export type ProposalDisplay = {
  venue: { slug: string; name: string };
  court: { id: number; name: string; sport: string };
  startAt: Date;
  endAt: Date;
};

export type Proposal = {
  id: string;
  userId: number;
  kind: ProposalKind;
  payload: BookPayload | CancelPayload;
  price: string; // chuỗi Decimal VND
  status: ProposalStatus;
  expiresAt: Date;
  createdAt: Date;
  display: ProposalDisplay;
  bookingId: number | null;
  // Kết quả lần confirm thành công, trả lại nguyên vẹn khi bấm lại (idempotent, AC-04.4)
  result: ConfirmResult | null;
};

export type CreateProposalInput = {
  userId: number;
  kind: ProposalKind;
  payload: BookPayload | CancelPayload;
  price: string;
  display: ProposalDisplay;
  bookingId?: number | null;
};

// Hết hạn khi now >= expiresAt (còn hiệu lực khi now < expiresAt, đã chốt Q2 của test-cases)
export const isExpired = (p: Pick<Proposal, "expiresAt">, now: Date): boolean =>
  now.getTime() >= p.expiresAt.getTime();

export const cardOf = (p: Proposal, now: Date): ProposalCard => ({
  id: p.id,
  kind: p.kind,
  status:
    p.status === "DONE"
      ? "DONE"
      : p.status === "CLOSED" || isExpired(p, now)
        ? "EXPIRED"
        : "PENDING",
  expiresAt: p.expiresAt.toISOString(),
  venue: p.display.venue,
  court: p.display.court,
  startAt: p.display.startAt.toISOString(),
  endAt: p.display.endAt.toISOString(),
  totalPrice: p.price,
  bookingId: p.bookingId,
});

export class ProposalStore {
  private readonly items = new Map<string, Proposal>();

  constructor(
    private readonly maxTotal: number = PROPOSALS_MAX_TOTAL,
    private readonly perUser: number = PROPOSALS_PER_USER,
    private readonly ttlMs: number = PROPOSAL_TTL_MS,
  ) {}

  get size(): number {
    return this.items.size;
  }

  // Dọn đề xuất hết hạn. CONFIRMING không dọn (đang gọi service); DONE giữ tới hết hạn để bấm lại
  // vẫn nhận kết quả cũ.
  sweep(now: Date): void {
    for (const [id, p] of this.items) {
      if (p.status !== "CONFIRMING" && isExpired(p, now)) this.items.delete(id);
    }
  }

  create(input: CreateProposalInput, now: Date): Proposal {
    this.sweep(now);
    // Mỗi người tối đa N đề xuất PENDING: quá thì bỏ cái cũ nhất
    const mine = [...this.items.values()]
      .filter((p) => p.userId === input.userId && p.status === "PENDING")
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    while (mine.length >= this.perUser) {
      const oldest = mine.shift();
      if (oldest) this.items.delete(oldest.id);
    }
    // Cả kho tối đa M: quá thì bỏ cái cũ nhất (Map giữ thứ tự thêm vào)
    while (this.items.size >= this.maxTotal) {
      const first = this.items.keys().next();
      if (first.done) break;
      this.items.delete(first.value);
    }
    const proposal: Proposal = {
      id: randomUUID(),
      userId: input.userId,
      kind: input.kind,
      payload: input.payload,
      price: input.price,
      status: "PENDING",
      expiresAt: new Date(now.getTime() + this.ttlMs),
      createdAt: now,
      display: input.display,
      bookingId: input.bookingId ?? null,
      result: null,
    };
    this.items.set(proposal.id, proposal);
    return proposal;
  }

  // Tìm đề xuất CỦA userId này còn dùng được. Không có / của người khác / CLOSED / hết hạn → undefined
  // (cùng một kết quả, không lộ đề xuất có tồn tại). DONE hết hạn cũng coi là không còn.
  find(id: string, userId: number, now: Date): Proposal | undefined {
    const p = this.items.get(id);
    if (!p || p.userId !== userId) return undefined;
    if (p.status === "CLOSED") return undefined;
    if (p.status !== "CONFIRMING" && isExpired(p, now)) {
      this.items.delete(id);
      return undefined;
    }
    return p;
  }

  // PENDING → CONFIRMING. Trả false nếu không ở PENDING (người gọi đã kiểm trước).
  beginConfirm(p: Proposal): boolean {
    if (p.status !== "PENDING") return false;
    p.status = "CONFIRMING";
    return true;
  }

  // CONFIRMING → DONE. Giữ thêm một hạn hiệu lực để bấm lại vẫn nhận kết quả cũ (người gọi gán
  // `p.result` sau đó, vì thẻ DONE phải dựng SAU khi đổi trạng thái).
  markDone(p: Proposal, bookingId: number, now: Date): void {
    if (p.status !== "CONFIRMING") return;
    p.status = "DONE";
    p.bookingId = bookingId;
    p.expiresAt = new Date(now.getTime() + this.ttlMs);
  }

  // CONFIRMING → CLOSED (lỗi nghiệp vụ không thử lại được)
  close(p: Proposal): void {
    if (p.status === "PENDING" || p.status === "CONFIRMING") p.status = "CLOSED";
  }

  // CONFIRMING → PENDING (lỗi tạm: hệ thống bận). `price` mới + gia hạn khi PRICE_CHANGED.
  revertPending(p: Proposal, change?: { price: string; now: Date }): void {
    if (p.status !== "CONFIRMING") return;
    p.status = "PENDING";
    if (change) {
      p.price = change.price;
      p.expiresAt = new Date(change.now.getTime() + this.ttlMs);
    }
  }

  // Bấm "Bỏ qua" / "Giữ đơn" / "Bắt đầu lại". Idempotent: không có / đã đóng / hết hạn → "ok".
  // Đang CONFIRMING hoặc đã DONE → "busy" (409 PROPOSAL_BUSY).
  dismiss(id: string, userId: number, now: Date): "ok" | "busy" {
    const p = this.find(id, userId, now);
    if (!p) return "ok";
    if (p.status === "CONFIRMING" || p.status === "DONE") return "busy";
    p.status = "CLOSED";
    return "ok";
  }
}

// Dọn mỗi phút, không giữ tiến trình sống (unref)
export const startProposalSweeper = (store: ProposalStore): NodeJS.Timeout => {
  const timer = setInterval(() => store.sweep(new Date()), PROPOSAL_SWEEP_MS);
  timer.unref();
  return timer;
};
