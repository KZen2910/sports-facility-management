import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase } from "../../../test/db";
import { postCancel, postCancelSeries } from "../../../test/adminBookingFixtures";
import { deleteBookings } from "../../../test/bookingCleanup";
import {
  type LogSpies,
  allLogLines,
  emailLogLines,
  outbox,
  resetMail,
  spyLogs,
} from "../../../test/emailFixtures";
import { cancelMine } from "../../../test/meFixtures";
import { type MoveWorld, N0, mkD123, moveWorld, plus } from "../../../test/moveFixtures";
import { createRecurringRow } from "../../../test/recurringFixtures";
import { postCheckIn } from "../../../test/staffFixtures";
import { postMeUndoCancel, postUndoCancel, postUndoCheckIn } from "../../../test/undoFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";
import { UNDO_EMAIL_DELAY_MS } from "../bookings/booking.undo.rules";
import { drain, getMemoryTransport } from "./dispatcher";
import { loadEmailData } from "./email.load";

// ux-power PR-1, email huỷ gửi trễ (BR-14, Q5): TC-073..TC-078, TC-083, TC-084, TC-087.
// Hẹn giờ 45 giây được thay bằng bộ ghi có gộp theo khoá (như scheduleDelayed thật): test "cho thời
// gian trôi" bằng cách chạy các hẹn đã ghi; việc quyết định gửi hay bỏ vẫn chạy thật (đọc
// booking_status_events, notified_at).
const { pending } = vi.hoisted(() => ({
  pending: new Map<string, { run: () => void; ms: number; owner?: number }>(),
}));
vi.mock("./delayed", async (importOriginal) => {
  const original = await importOriginal<typeof import("./delayed")>();
  return {
    ...original,
    scheduleDelayed: (run: () => void, ms: number, opts: { key?: string; owner?: number } = {}) => {
      pending.set(opts.key ?? `anon:${pending.size}`, {
        run,
        ms,
        ...(opts.owner === undefined ? {} : { owner: opts.owner }),
      });
      return "scheduled";
    },
  };
});

let w: MoveWorld;
let logs: LogSpies;
const courtIds = () => [w.A1.id, w.A2.id, w.A3.id, w.A4.id, w.A5.id, w.B1.id];
const REASON = "Sân 1 hỏng lưới";

const elapse = async () => {
  const runs = [...pending.values()];
  pending.clear();
  for (const p of runs) p.run();
  await drain();
};

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await moveWorld();
});
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(N0);
  pending.clear();
  await resetMail();
  vi.restoreAllMocks();
  logs = spyLogs();
});
afterEach(async () => {
  vi.useRealTimers();
  await drain();
  await deleteBookings({ where: { courtId: { in: courtIds() } } });
});
afterAll(async () => {
  vi.restoreAllMocks();
  await resetMail();
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

const adminCancel = async (id: number) => {
  const res = await postCancel(w.QL.cookie, id, { reason: REASON });
  expect(res.status).toBe(200);
  return res.body.data.undo.eventId as number;
};
const customerCancel = async (id: number) => {
  const res = await cancelMine(w.KA.cookie, id);
  expect(res.status).toBe(200);
  return res.body.data.undo.eventId as number;
};

describe("TC-073, TC-074, TC-087: huỷ gửi 1 thư sau 45 giây", () => {
  it("TC-073: Quản lý huỷ hộ → 1 hẹn 45 000 ms, 0 thư trước hạn, đúng 1 thư 'Sân đã huỷ đơn'", async () => {
    const d = await mkD123(w);
    await adminCancel(d.id);
    expect(pending.size).toBe(1);
    const [entry] = [...pending.entries()];
    expect(entry?.[0]).toBe(`BOOKING_CANCELLED_BY_ADMIN:booking:${d.id}`);
    expect(entry?.[1].ms).toBe(UNDO_EMAIL_DELAY_MS);
    expect(entry?.[1].owner).toBe(w.QL.user.id);
    await drain();
    expect(outbox()).toHaveLength(0);
    await elapse();
    expect(outbox()).toHaveLength(1);
    expect(outbox()[0]?.to).toBe(w.KA.user.email);
    expect(outbox()[0]?.subject).toBe(`Sân đã huỷ đơn #${d.id} của bạn`);
  });

  it("TC-074: khách huỷ → đúng 1 thư 'Đã huỷ đơn' sau 45 giây", async () => {
    const d = await mkD123(w);
    await customerCancel(d.id);
    expect([...pending.keys()]).toEqual([`BOOKING_CANCELLED_BY_CUSTOMER:booking:${d.id}`]);
    await elapse();
    expect(outbox()).toHaveLength(1);
    expect(outbox()[0]?.subject).toBe(`Đã huỷ đơn #${d.id}`);
  });

  it("TC-087: giờ trong thư theo Asia/Ho_Chi_Minh (18:00 – 19:30, 09/12/2026)", async () => {
    const d = await mkD123(w);
    await adminCancel(d.id);
    await elapse();
    const html = outbox()[0]!.html.replace(new RegExp("[  ]", "g"), " ");
    expect(html).toContain("18:00");
    expect(html).toContain("19:30");
    expect(html).toContain("09/12/2026");
  });
});

describe("TC-075, TC-076: hoàn tác thì không gửi; huỷ lại thì gửi đúng 1 thư", () => {
  it("TC-075: huỷ rồi hoàn tác (admin và khách) → 0 thư, log skipped reason=undone", async () => {
    const a = await mkD123(w);
    const ea = await adminCancel(a.id);
    expect((await postUndoCancel(w.QL.cookie, a.id, { eventId: ea })).status).toBe(200);
    const b = await mkD123(w, { courtId: w.A2.id });
    const eb = await customerCancel(b.id);
    expect((await postMeUndoCancel(w.KA.cookie, b.id, { eventId: eb })).status).toBe(200);
    await elapse();
    expect(outbox()).toHaveLength(0);
    const skipped = emailLogLines(logs).filter((l) => l.includes("reason=undone"));
    expect(skipped).toHaveLength(2);
  });

  it("TC-076: huỷ → hoàn tác → huỷ lại → đúng 1 thư (hẹn sau thay hẹn trước)", async () => {
    const d = await mkD123(w);
    const first = await adminCancel(d.id);
    await postUndoCancel(w.QL.cookie, d.id, { eventId: first });
    vi.setSystemTime(plus(N0, 1_000));
    await adminCancel(d.id);
    expect(pending.size).toBe(1);
    await elapse();
    expect(outbox()).toHaveLength(1);
  });
});

describe("TC-077, TC-078: superseded và giành quyền bằng notified_at", () => {
  it("TC-077: dòng mới nhất ≠ statusEventId → skipped superseded, không gửi", async () => {
    const d = await mkD123(w);
    const first = await adminCancel(d.id);
    await postUndoCancel(w.QL.cookie, d.id, { eventId: first });
    vi.setSystemTime(plus(N0, 1_000));
    await adminCancel(d.id); // đơn CANCELLED lại, dòng mới nhất là lần huỷ thứ hai
    const data = await loadEmailData({
      kind: "BOOKING_CANCELLED_BY_ADMIN",
      bookingId: d.id,
      statusEventId: first,
    });
    expect(data).toEqual({ skip: "superseded" });
  });

  it("TC-078: hai loader chạy song song cùng statusEventId → đúng 1 bên có dữ liệu, notified_at đặt 1 lần", async () => {
    const d = await mkD123(w);
    const eventId = await adminCancel(d.id);
    const event = {
      kind: "BOOKING_CANCELLED_BY_ADMIN",
      bookingId: d.id,
      statusEventId: eventId,
    } as const;
    const results = await Promise.all([loadEmailData(event), loadEmailData(event)]);
    const withData = results.filter((r) => r !== null && !("skip" in r));
    const skipped = results.filter((r) => r !== null && "skip" in r);
    expect(withData).toHaveLength(1);
    expect(skipped).toEqual([{ skip: "superseded" }]);
    const row = await prisma.bookingStatusEvent.findUniqueOrThrow({ where: { id: eventId } });
    expect(row.notifiedAt).not.toBeNull();
  });
});

describe("TC-083, TC-084: không phát sinh email ngoài huỷ; đường cũ", () => {
  it("TC-083: check-in, hoàn tác check-in, hoàn tác huỷ → không hẹn, không thư", async () => {
    const d = await mkD123(w, { startAt: plus(N0, 10 * 60_000), minutes: 60 });
    const checkIn = await postCheckIn(w.NV.cookie, d.id);
    await postUndoCheckIn(w.NV.cookie, d.id, { eventId: checkIn.body.data.undo.eventId });
    expect(pending.size).toBe(0);
    const e = await mkD123(w, { courtId: w.A2.id });
    const cancelEvent = await adminCancel(e.id);
    pending.clear(); // chỉ xét thao tác hoàn tác
    await postUndoCancel(w.QL.cookie, e.id, { eventId: cancelEvent });
    expect(pending.size).toBe(0);
    await drain();
    expect(outbox()).toHaveLength(0);
  });

  it("TC-084: sự kiện huỷ KHÔNG có statusEventId (đường cũ) → gửi như cũ, không đọc lịch sử", async () => {
    const d = await mkD123(w, {
      status: "CANCELLED",
      cancelledAt: N0,
      cancelledBy: "ADMIN",
      cancelReason: REASON,
    });
    const data = await loadEmailData({ kind: "BOOKING_CANCELLED_BY_ADMIN", bookingId: d.id });
    expect(data).not.toBeNull();
    expect(data).not.toHaveProperty("skip");
    expect(await prisma.bookingStatusEvent.count({ where: { bookingId: d.id } })).toBe(0);
  });
});

describe("TC-085, TC-086: mailer lỗi không ảnh hưởng; log không lộ dữ liệu", () => {
  it("TC-085: mailer ném lỗi khi gửi thư huỷ trễ → huỷ vẫn giữ, chỉ ghi log; hoàn tác sau đó vẫn 200", async () => {
    const d = await mkD123(w);
    const eventId = await adminCancel(d.id);
    const memory = getMemoryTransport();
    memory.behavior = () => Promise.reject(new Error("smtp down"));
    await elapse();
    expect(outbox()).toHaveLength(0);
    expect(emailLogLines(logs).some((l) => l.includes("result=failed"))).toBe(true);
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: d.id } })).status).toBe(
      "CANCELLED",
    );
    expect((await postUndoCancel(w.QL.cookie, d.id, { eventId })).status).toBe(200);
  });

  it("TC-086: log email của thư huỷ trễ không chứa tên, SĐT, lý do huỷ", async () => {
    const d = await mkD123(w);
    await adminCancel(d.id);
    await elapse();
    const text = allLogLines(logs).join(" | ");
    expect(text).not.toContain(REASON);
    expect(text).not.toContain("Nguyễn Văn An");
    expect(text).not.toContain("0901234567");
    expect(emailLogLines(logs).some((l) => l.includes("result=sent"))).toBe(true);
  });
});

describe("TC-082: huỷ chuỗi vẫn gửi ngay (không trễ 45 giây)", () => {
  it("Quản lý huỷ phần còn lại của chuỗi → không có hẹn giờ, 1 thư tới khách ngay", async () => {
    const { series } = await createRecurringRow({
      userId: w.KA.user.id,
      courtId: w.A1.id,
      date: "2026-12-09",
      start: "18:00",
      minutes: 60,
      weeks: 3,
    });
    const res = await postCancelSeries(w.QL.cookie, series.id, { reason: REASON });
    expect(res.status).toBe(200);
    expect(pending.size).toBe(0);
    await drain();
    expect(outbox()).toHaveLength(1);
    expect(outbox()[0]?.to).toBe(w.KA.user.email);
    await prisma.recurringBooking.deleteMany({ where: { courtId: w.A1.id } });
  });
});
