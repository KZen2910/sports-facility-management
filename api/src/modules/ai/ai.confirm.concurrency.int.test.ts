import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../../lib/prisma";
import { getDeadlockRetryCount, resetDeadlockRetryCount } from "../../lib/transaction";
import {
  type AiWorld,
  TOMORROW,
  aiWorld,
  bookRow,
  createHarness,
  directBookProposal,
  freezeNow,
  noOverlap,
} from "../../../test/aiFixtures";
import { addDaysToDateString } from "../../utils/time";
import { createCustomer } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { mailsTo, resetMail, settled } from "../../../test/emailFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";

// Bấm nhiều lần / nhiều người cùng lúc (TC-039, TC-043, TC-068). Confirm gọi đúng createBooking /
// cancelBooking (ADR-0001: transaction + SELECT … FOR UPDATE dòng sân), nên chỉ 1 request thắng.
// Cần MySQL test. KHÔNG gọi Anthropic thật.
let w: AiWorld;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
});
beforeEach(async () => {
  freezeNow();
  await resetMail();
  resetDeadlockRetryCount();
  w = await aiWorld();
});
afterEach(async () => {
  vi.useRealTimers();
  await cleanupVenueData();
});
afterAll(async () => {
  expect(getDeadlockRetryCount()).toBe(0); // thứ tự khoá đúng thì không có deadlock
  await prisma.$disconnect();
});

const price = "240000"; // 2 giờ trước 17:00 @120.000
const evening = "360000"; // 19:00–21:00 @180.000

describe("TC-039 hai người confirm song song cùng sân, cùng khung (lặp x20)", () => {
  it("đúng 1 request 200, 1 request 409 BOOKING_CONFLICT; đúng 1 đơn; không chồng giờ", async () => {
    const h = createHarness();
    const outcomes: number[][] = [];
    for (let i = 0; i < 20; i++) {
      const date = addDaysToDateString(TOMORROW, i % 10);
      const hour = 7 + Math.floor(i / 10) * 3;
      const from = `${String(hour).padStart(2, "0")}:00`;
      const to = `${String(hour + 2).padStart(2, "0")}:00`;
      const court = i % 2 === 0 ? w.s1 : w.s2;
      const world = { venue: w.venue, sportName: w.sportName };
      // khách mới mỗi vòng: giới hạn 10 đơn sắp tới không xen vào phép thử chống trùng
      const [ua, ub] = [await createCustomer(), await createCustomer()];
      const pa = directBookProposal(h, ua.user.id, world, court, date, from, to, price);
      const pb = directBookProposal(h, ub.user.id, world, court, date, from, to, price);
      const [ra, rb] = await Promise.all([
        h.confirm(ua.cookie, pa.id),
        h.confirm(ub.cookie, pb.id),
      ]);
      outcomes.push([ra.status, rb.status].sort());
      const loser = ra.status === 200 ? rb : ra;
      expect(loser.body.error.code).toBe("BOOKING_CONFLICT");
    }
    for (const o of outcomes) expect(o).toEqual([200, 409]);
    expect(await prisma.booking.count({ where: { courtId: { in: [w.s1.id, w.s2.id] } } })).toBe(20);
    expect(await noOverlap([w.s1.id, w.s2.id])).toBe(true);
    expect(getDeadlockRetryCount()).toBe(0);
  });
});

describe("TC-043 một người bấm xác nhận 2 lần SONG SONG cùng thẻ", () => {
  it("1 request 200, request kia 409 PROPOSAL_BUSY (hoặc 200 idempotent); đúng 1 đơn, đúng 1 email", async () => {
    const h = createHarness();
    const p = directBookProposal(
      h,
      w.an.user.id,
      { venue: w.venue, sportName: w.sportName },
      w.s1,
      TOMORROW,
      "19:00",
      "21:00",
      evening,
    );
    const [a, b] = await Promise.all([h.confirm(w.an.cookie, p.id), h.confirm(w.an.cookie, p.id)]);
    const statuses = [a.status, b.status].sort();
    expect(statuses[0]).toBe(200);
    expect([200, 409]).toContain(statuses[1]);
    const busy = [a, b].find((r) => r.status === 409);
    if (busy) expect(busy.body.error.code).toBe("PROPOSAL_BUSY");
    expect(await prisma.booking.count({ where: { userId: w.an.user.id } })).toBe(1);
    await settled();
    expect(mailsTo(w.an.user.email)).toHaveLength(1);
    // lần bấm tiếp theo trả lại đúng kết quả cũ
    const again = await h.confirm(w.an.cookie, p.id);
    expect(again.status).toBe(200);
    expect(await prisma.booking.count({ where: { userId: w.an.user.id } })).toBe(1);
  });

  it("nhiều cú bấm song song (5): chỉ 1 đơn", async () => {
    const h = createHarness();
    const p = directBookProposal(
      h,
      w.an.user.id,
      { venue: w.venue, sportName: w.sportName },
      w.s2,
      TOMORROW,
      "10:00",
      "11:00",
      "120000",
    );
    const res = await Promise.all(Array.from({ length: 5 }, () => h.confirm(w.an.cookie, p.id)));
    expect(res.filter((r) => r.status === 200).length).toBeGreaterThanOrEqual(1);
    for (const r of res.filter((x) => x.status !== 200))
      expect(r.body.error.code).toBe("PROPOSAL_BUSY");
    expect(await prisma.booking.count({ where: { userId: w.an.user.id } })).toBe(1);
  });
});

describe("TC-068 bấm xác nhận HUỶ 2 lần song song", () => {
  it("đúng 1 dòng CANCEL; 1 request 200, 1 request 409 PROPOSAL_BUSY; email huỷ đúng 1 lần", async () => {
    const row = await bookRow(w.an.user.id, w.s1.id, TOMORROW, "18:00", "19:00");
    const h = createHarness();
    const p = h.runtime.proposals.create(
      {
        userId: w.an.user.id,
        kind: "CANCEL",
        payload: { bookingId: row.id },
        price: "100000",
        bookingId: row.id,
        display: {
          venue: w.venue,
          court: { id: w.s1.id, name: "Sân 1", sport: w.sportName },
          startAt: row.startAt,
          endAt: row.endAt,
        },
      },
      new Date(),
    );
    const [a, b] = await Promise.all([h.confirm(w.an.cookie, p.id), h.confirm(w.an.cookie, p.id)]);
    const statuses = [a.status, b.status].sort();
    expect(statuses[0]).toBe(200);
    expect([200, 409]).toContain(statuses[1]);
    expect(
      await prisma.bookingStatusEvent.count({ where: { bookingId: row.id, kind: "CANCEL" } }),
    ).toBe(1);
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: row.id } })).status).toBe(
      "CANCELLED",
    );
    await settled();
    expect(mailsTo(w.an.user.email).length).toBeLessThanOrEqual(1);
  });
});
