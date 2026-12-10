import { describe, expect, it } from "vitest";
import { PROPOSAL_TTL_MS } from "./ai.config";
import { type CreateProposalInput, ProposalStore, cardOf } from "./ai.proposals";

// TC-045, TC-048: kho đề xuất và máy trạng thái, `now` tiêm vào.
const T0 = new Date("2026-12-10T07:05:00.000Z");
const plus = (ms: number) => new Date(T0.getTime() + ms);
const MIN = 60_000;

const input = (userId = 1): CreateProposalInput => ({
  userId,
  kind: "BOOK",
  payload: { courtId: 1, startAt: plus(DAY), endAt: plus(DAY + 60 * MIN) },
  price: "120000",
  display: {
    venue: { slug: "cum-abc", name: "Cụm ABC" },
    court: { id: 1, name: "Sân 1", sport: "Pickleball" },
    startAt: plus(DAY),
    endAt: plus(DAY + 60 * MIN),
  },
});
const DAY = 24 * 60 * MIN;

describe("TC-045 hiệu lực 10 phút", () => {
  it("hiệu lực đúng 10 phút", () => {
    expect(PROPOSAL_TTL_MS).toBe(10 * MIN);
  });

  it("+9:59 còn hiệu lực; đúng +10:00 và +10:01 đã hết hạn (biên: now < expiresAt)", () => {
    const store = new ProposalStore();
    const p = store.create(input(), T0);
    expect(p.expiresAt.toISOString()).toBe(plus(10 * MIN).toISOString());
    expect(store.find(p.id, 1, plus(9 * MIN + 59_000))).toBeDefined();
    expect(store.find(p.id, 1, plus(10 * MIN - 1))).toBeDefined();
    expect(store.find(p.id, 1, plus(10 * MIN))).toBeUndefined();
    expect(store.find(p.id, 1, plus(10 * MIN + 1_000))).toBeUndefined();
  });

  it("thẻ hết hạn có status EXPIRED, còn hiệu lực là PENDING", () => {
    const store = new ProposalStore();
    const p = store.create(input(), T0);
    expect(cardOf(p, plus(MIN)).status).toBe("PENDING");
    expect(cardOf(p, plus(10 * MIN)).status).toBe("EXPIRED");
    expect(cardOf(p, plus(MIN)).expiresAt).toBe(plus(10 * MIN).toISOString());
  });

  it("PRICE_CHANGED: về PENDING, giá mới, gia hạn tính từ lúc đổi giá", () => {
    const store = new ProposalStore();
    const p = store.create(input(), T0);
    const later = plus(8 * MIN);
    expect(store.beginConfirm(p)).toBe(true);
    store.revertPending(p, { price: "150000", now: later });
    expect(p.status).toBe("PENDING");
    expect(p.price).toBe("150000");
    expect(p.expiresAt.toISOString()).toBe(new Date(later.getTime() + 10 * MIN).toISOString());
    expect(store.find(p.id, 1, plus(17 * MIN))).toBeDefined();
  });
});

describe("TC-048 máy trạng thái và giới hạn", () => {
  it("PENDING → CONFIRMING → DONE; không đi đường khác", () => {
    const store = new ProposalStore();
    const p = store.create(input(), T0);
    expect(store.beginConfirm(p)).toBe(true);
    expect(store.beginConfirm(p)).toBe(false); // đang CONFIRMING
    store.markDone(p, 99, plus(MIN));
    expect(p.status).toBe("DONE");
    expect(p.bookingId).toBe(99);
    expect(store.beginConfirm(p)).toBe(false);
    store.close(p); // DONE không đóng lại được
    expect(p.status).toBe("DONE");
  });

  it("CONFIRMING → CLOSED; CLOSED không tìm thấy nữa", () => {
    const store = new ProposalStore();
    const p = store.create(input(), T0);
    store.beginConfirm(p);
    store.close(p);
    expect(p.status).toBe("CLOSED");
    expect(store.find(p.id, 1, T0)).toBeUndefined();
  });

  it("markDone / revertPending chỉ hợp lệ từ CONFIRMING", () => {
    const store = new ProposalStore();
    const p = store.create(input(), T0);
    store.markDone(p, 1, T0);
    expect(p.status).toBe("PENDING");
    store.revertPending(p, { price: "1", now: T0 });
    expect(p.price).toBe("120000");
  });

  it("đề xuất của người khác không tìm thấy", () => {
    const store = new ProposalStore();
    const p = store.create(input(1), T0);
    expect(store.find(p.id, 2, T0)).toBeUndefined();
    expect(store.find(p.id, 1, T0)).toBe(p);
  });

  it("mỗi người tối đa 5 PENDING: cái cũ nhất bị bỏ", () => {
    const store = new ProposalStore();
    const list = Array.from({ length: 6 }, (_, i) => store.create(input(7), plus(i * 1000)));
    expect(store.find(list[0]!.id, 7, plus(6000))).toBeUndefined();
    for (const p of list.slice(1)) expect(store.find(p.id, 7, plus(6000))).toBeDefined();
    // người khác không bị ảnh hưởng
    const other = store.create(input(8), plus(6000));
    expect(store.find(other.id, 8, plus(6000))).toBeDefined();
  });

  it("cả kho tối đa N: vượt thì bỏ cái cũ nhất", () => {
    const store = new ProposalStore(3, 100);
    const ps = Array.from({ length: 5 }, (_, i) => store.create(input(i + 1), plus(i)));
    expect(store.size).toBe(3);
    expect(store.find(ps[0]!.id, 1, plus(10))).toBeUndefined();
    expect(store.find(ps[4]!.id, 5, plus(10))).toBeDefined();
  });

  it("dọn hết hạn khi truy cập và bằng sweep; CONFIRMING không bị dọn", () => {
    const store = new ProposalStore();
    const a = store.create(input(1), T0);
    const b = store.create(input(2), T0);
    store.beginConfirm(b);
    store.sweep(plus(11 * MIN));
    expect(store.size).toBe(1); // a bị dọn, b đang xử lý được giữ
    expect(store.find(a.id, 1, plus(11 * MIN))).toBeUndefined();
    expect(b.status).toBe("CONFIRMING");
  });

  it("dismiss: PENDING → CLOSED; idempotent; CONFIRMING / DONE → busy", () => {
    const store = new ProposalStore();
    const p = store.create(input(), T0);
    expect(store.dismiss(p.id, 1, T0)).toBe("ok");
    expect(p.status).toBe("CLOSED");
    expect(store.dismiss(p.id, 1, T0)).toBe("ok");
    expect(store.dismiss("khong-co", 1, T0)).toBe("ok");
    const q = store.create(input(), T0);
    store.beginConfirm(q);
    expect(store.dismiss(q.id, 1, T0)).toBe("busy");
    store.markDone(q, 5, T0);
    expect(store.dismiss(q.id, 1, T0)).toBe("busy");
    // người khác bấm bỏ qua: 204 nhưng đề xuất VẪN còn
    const r = store.create(input(), T0);
    expect(store.dismiss(r.id, 2, T0)).toBe("ok");
    expect(r.status).toBe("PENDING");
  });
});
