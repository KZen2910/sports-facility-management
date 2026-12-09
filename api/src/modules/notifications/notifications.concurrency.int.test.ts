import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { BookingStatus } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { getDeadlockRetryCount, resetDeadlockRetryCount } from "../../lib/transaction";
import { mkB, mkSeries, postCancel, postCancelSeries } from "../../../test/adminBookingFixtures";
import { createCustomer, postBookingBody } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import {
  type EmailWorld,
  N0,
  emailWorld,
  resetMail,
  settled,
  slotBody,
  vn,
} from "../../../test/emailFixtures";
import { cancelMine } from "../../../test/meFixtures";
import { CS } from "../../../test/peopleFixtures";
import { postRecurring, seriesBody, cancelSeries as mrc } from "../../../test/recurringFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";

// ux-power BR-14: email huỷ một đơn gửi TRỄ 45 giây (notifyAfter → scheduleDelayed). File này kiểm nội
// dung / số thư / hạn mức sau khi huỷ nên cho hẹn giờ chạy NGAY; việc gửi trễ có test riêng ở
// notifications.undo.int.test.ts.
vi.mock("./delayed", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./delayed")>()),
  scheduleDelayed: (run: () => void) => {
    run();
    return "scheduled";
  },
}));

// email TC-065..TC-069 (tích hợp, ≥ 10 vòng): chỉ người thắng có thư; mỗi buổi đã huỷ nằm trong
// đúng một thư (design 8.3, 8.6; ADR-0001, ADR-0009, ADR-0012).

const ROUNDS = 10;
const REASON = "Sân bảo trì mặt sân";
let w: EmailWorld;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(N0);
  w = await emailWorld();
});

beforeEach(async () => {
  vi.setSystemTime(N0);
  await resetMail();
  resetDeadlockRetryCount();
});

afterAll(async () => {
  vi.useRealTimers();
  await resetMail();
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

const hh = (n: number) => `${String(n).padStart(2, "0")}:00`;
const idsIn = (text: string) => [...text.matchAll(/#(\d+)/g)].map((m) => Number(m[1]));

describe("email TC-065 – 2 đặt song song cùng sân cùng giờ → 1 thư (design 8.3)", () => {
  it(`${ROUNDS} vòng: 1 × 201, 1 × 409, đúng 1 thư cho người thắng`, async () => {
    for (let r = 0; r < ROUNDS; r++) {
      await resetMail();
      const ka = await createCustomer();
      const kb = await createCustomer();
      const body = slotBody(w.A1.id, "2026-11-28", hh(6 + r), 60);
      const [a, b] = await Promise.all([
        postBookingBody(ka.cookie, body),
        postBookingBody(kb.cookie, body),
      ]);
      expect([a.status, b.status].sort()).toEqual([201, 409]);
      const winner = a.status === 201 ? { res: a, k: ka } : { res: b, k: kb };
      const loser = a.status === 201 ? b : a;
      expect(loser.body.error.code).toBe("BOOKING_CONFLICT");
      const mails = await settled();
      expect(mails).toHaveLength(1);
      expect(mails[0]?.to).toBe(winner.k.user.email);
      expect(mails[0]?.subject).toContain(`Đơn #${winner.res.body.data.id} `);
    }
    expect(getDeadlockRetryCount()).toBe(0);
  });
});

describe("email TC-066 – khách và Quản lý huỷ cùng đơn → 1 thư theo người thắng (design 8.6)", () => {
  it(`${ROUNDS} vòng`, async () => {
    const seen = new Set<string>();
    for (let r = 0; r < ROUNDS; r++) {
      await resetMail();
      const k = await createCustomer();
      const d = await mkB({
        userId: k.user.id,
        courtId: w.A2.id,
        startAt: vn("2026-11-30", hh(6 + r)),
        minutes: 60,
      });
      const [mine, admin] = await Promise.all([
        cancelMine(k.cookie, d.id),
        postCancel(w.QL.cookie, d.id, { reason: REASON }),
      ]);
      const statuses = [mine.status, admin.status];
      expect(statuses.filter((s) => s === 200)).toHaveLength(1);
      const mails = await settled();
      expect(mails).toHaveLength(1);
      expect(mails[0]?.to).toBe(k.user.email);
      const expected =
        mine.status === 200 ? `Đã huỷ đơn #${d.id}` : `Sân đã huỷ đơn #${d.id} của bạn`;
      expect(mails[0]?.subject).toBe(expected);
      seen.add(mine.status === 200 ? "CUSTOMER" : "ADMIN");
    }
    expect(seen.size).toBeGreaterThan(0);
  });
});

describe("email TC-067 – huỷ chuỗi đồng thời: mỗi buổi đã huỷ ở đúng một thư", () => {
  const check = async (userId: number, seriesId: number, okCount: number) => {
    const mails = await settled();
    expect(mails).toHaveLength(okCount);
    const listed = mails.flatMap((m) => idsIn(m.text));
    const cancelled = (
      await prisma.booking.findMany({
        where: { recurringId: seriesId, userId, status: BookingStatus.CANCELLED },
        select: { id: true },
      })
    ).map((b) => b.id);
    expect([...listed].sort()).toEqual([...cancelled].sort());
    expect(new Set(listed).size).toBe(listed.length);
  };

  it(`(a) khách MRC và Quản lý ARC cùng chuỗi – ${ROUNDS} vòng`, async () => {
    for (let r = 0; r < ROUNDS; r++) {
      await resetMail();
      const k = await createCustomer();
      const { series } = await mkSeries({
        userId: k.user.id,
        courtId: w.B1.id,
        date: "2026-12-01",
        start: hh(6 + r),
        minutes: 60,
        weeks: 4,
      });
      const [a, b] = await Promise.all([
        mrc(k.cookie, series.id),
        postCancelSeries(w.QL.cookie, series.id, { reason: REASON }),
      ]);
      const ok = [a.status, b.status].filter((s) => s === 200).length;
      expect(ok).toBeGreaterThanOrEqual(1);
      await check(k.user.id, series.id, ok);
    }
  });

  it(`(b) khách MC một buổi trong lúc Quản lý ARC – ${ROUNDS} vòng`, async () => {
    for (let r = 0; r < ROUNDS; r++) {
      await resetMail();
      const k = await createCustomer();
      const { series, ids } = await mkSeries({
        userId: k.user.id,
        courtId: w.B1.id,
        date: "2026-12-02",
        start: hh(6 + r),
        minutes: 60,
        weeks: 4,
      });
      const [a, b] = await Promise.all([
        cancelMine(k.cookie, ids[2] as number),
        postCancelSeries(w.QL.cookie, series.id, { reason: REASON }),
      ]);
      const ok = [a.status, b.status].filter((s) => s === 200).length;
      await check(k.user.id, series.id, ok);
    }
  });
});

describe("email TC-068 – ngừng khách kèm huỷ đồng thời với khách huỷ một đơn (ADR-0012)", () => {
  it(`${ROUNDS} vòng: đơn đó ở đúng một thư; số dòng thư tổng hợp = cancelledCount`, async () => {
    for (let r = 0; r < ROUNDS; r++) {
      await resetMail();
      const k = await createCustomer();
      const rows = await Promise.all(
        [0, 1, 2].map((i) =>
          mkB({
            userId: k.user.id,
            courtId: w.A2.id,
            startAt: vn(`2026-12-0${3 + i}`, hh(6 + r)),
            minutes: 60,
          }),
        ),
      );
      const target = rows[0]?.id as number;
      const [cs, mine] = await Promise.all([
        CS(w.QL.cookie, k.user.id, { isActive: false, cancelUpcoming: true, reason: REASON }),
        cancelMine(k.cookie, target),
      ]);
      expect(cs.status).toBe(200);
      const mails = await settled();
      const summary = mails.find((m) => m.subject.startsWith("Sân đã huỷ"));
      const single = mails.find((m) => m.subject === `Đã huỷ đơn #${target}`);
      const inSummary = summary ? idsIn(summary.text) : [];
      expect(inSummary).toHaveLength(cs.body.data.cancelledCount);
      const occurrences = (single ? 1 : 0) + (inSummary.includes(target) ? 1 : 0);
      expect(occurrences).toBe(1);
      expect(Boolean(single)).toBe(mine.status === 200);
    }
  });
});

describe("email TC-069 – 2 chuỗi chồng giờ song song → 1 thư SERIES_CONFIRMED", () => {
  it(`${ROUNDS} vòng`, async () => {
    for (let r = 0; r < ROUNDS; r++) {
      await resetMail();
      const ka = await createCustomer();
      const kb = await createCustomer();
      const body = seriesBody(w.A1.id, "2026-12-01", hh(6 + r), 60, 2);
      const [a, b] = await Promise.all([
        postRecurring(ka.cookie, body),
        postRecurring(kb.cookie, body),
      ]);
      expect([a.status, b.status].sort()).toEqual([201, 409]);
      const winner = a.status === 201 ? ka : kb;
      const mails = await settled();
      expect(mails).toHaveLength(1);
      expect(mails[0]?.to).toBe(winner.user.email);
      expect(mails[0]?.subject).toBe("Xác nhận đặt sân định kỳ – 2 buổi từ 01/12/2026");
    }
    expect(getDeadlockRetryCount()).toBe(0);
  });
});
