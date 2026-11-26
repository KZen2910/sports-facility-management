import { performance } from "node:perf_hooks";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import { BookingStatus } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { getDeadlockRetryCount, resetDeadlockRetryCount } from "../../lib/transaction";
import { mkB, mkSeries, postCancel } from "../../../test/adminBookingFixtures";
import { createCustomer, postBookingBody } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import {
  type EmailWorld,
  type LogSpies,
  N0,
  allLogLines,
  clearLogs,
  emailLogLines,
  emailWorld,
  outbox,
  resetMail,
  settled,
  slotBody,
  spyLogs,
  vn,
} from "../../../test/emailFixtures";
import { CS } from "../../../test/peopleFixtures";
import { postRecurring, seriesBody, cancelSeries as mrc } from "../../../test/recurringFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";
import { getMemoryTransport } from "./dispatcher";

// email TC-050..TC-054, TC-056, TC-091 (tích hợp): SMTP lỗi / treo / ném lỗi đồng bộ không làm hỏng
// đặt sân; gửi sau commit, không giữ khoá; deadlock thử lại không ra 2 thư; log không lộ dữ liệu.

// TC-091: mật khẩu SMTP giả trong env của file này (đặt TRƯỚC khi config/env được nạp)
const SECRET = vi.hoisted(() => {
  process.env["SMTP_USER"] = "qa-smtp-user";
  process.env["SMTP_PASS"] = "QA-SECRET-PASS-123";
  return "QA-SECRET-PASS-123";
});

let w: EmailWorld;
let logs: LogSpies;
const REASON = "Lý do riêng tư ZZQA";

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
  vi.restoreAllMocks();
  logs = spyLogs();
});

afterEach(async () => {
  await resetMail();
});

afterAll(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await resetMail();
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

let hour = 6;
// Mỗi ca một khung riêng trên A1 ngày 28/11 (06:00 … 21:00), khách mới (không vướng hạn mức)
const nextSlot = (courtId = w.A1.id) =>
  slotBody(courtId, "2026-11-28", `${String(hour++).padStart(2, "0")}:00`, 60);

const econn = () =>
  Object.assign(new Error(`connect ECONNREFUSED ${SECRET} a@b.vn`), { code: "ECONNECTION" });

describe("email TC-050 – SMTP luôn lỗi: đặt sân vẫn 201 (design 8.10)", () => {
  it("201 ngay, đơn trong DB, gửi 3 lần, log failed attempts=3 error=ECONNECTION", async () => {
    const memory = getMemoryTransport();
    memory.behavior = () => Promise.reject(econn());
    const { user, cookie } = await createCustomer({ name: "Nguyễn Văn An" });
    const res = await postBookingBody(cookie, nextSlot());
    expect(res.status).toBe(201);
    const id = res.body.data.id as number;
    expect((await prisma.booking.findUniqueOrThrow({ where: { id } })).status).toBe(
      BookingStatus.CONFIRMED,
    );
    const mine = await request(app).get("/api/me/bookings").set("Cookie", cookie);
    expect(JSON.stringify(mine.body)).toContain(`"id":${id}`);
    expect(await settled()).toEqual([]);
    expect(memory.calls).toHaveLength(3);
    expect(user.email.startsWith("t")).toBe(true);
    expect(emailLogLines(logs).filter((l) => l.includes("result="))).toEqual([
      `[email] kind=BOOKING_CONFIRMED ref=booking:${id} result=failed attempts=3 error=ECONNECTION to=t***@test.local`,
    ]);
    // mỗi lần thử lỗi có 1 dòng warn
    expect(emailLogLines(logs).filter((l) => l.includes(" attempt="))).toHaveLength(3);
    expect((await prisma.booking.findUniqueOrThrow({ where: { id } })).status).toBe(
      BookingStatus.CONFIRMED,
    );
  });
});

describe("email TC-051 – SMTP treo không chặn response, không giữ khoá [Q-QA-06]", () => {
  it("KA rồi KB đặt cùng sân A1 (khung khác): mỗi request < 1 giây", async () => {
    getMemoryTransport().behavior = () => new Promise<void>(() => undefined);
    const ka = await createCustomer();
    const kb = await createCustomer();
    const t1 = performance.now();
    const r1 = await postBookingBody(ka.cookie, nextSlot());
    const d1 = performance.now() - t1;
    const t2 = performance.now();
    const r2 = await postBookingBody(kb.cookie, nextSlot());
    const d2 = performance.now() - t2;
    expect([r1.status, r2.status]).toEqual([201, 201]);
    expect(d1).toBeLessThan(1000);
    expect(d2).toBeLessThan(1000);
  });
});

describe("email TC-052 – lỗi nền không làm sập API (design 6)", () => {
  const unhandled = vi.fn();
  const uncaught = vi.fn();
  beforeEach(() => {
    unhandled.mockReset();
    uncaught.mockReset();
    process.on("unhandledRejection", unhandled);
    process.on("uncaughtException", uncaught);
  });
  afterEach(() => {
    process.off("unhandledRejection", unhandled);
    process.off("uncaughtException", uncaught);
  });

  it.each([
    [
      "send ném lỗi ĐỒNG BỘ",
      () => {
        getMemoryTransport().behavior = () => {
          throw new Error("sync");
        };
      },
    ],
    [
      "send reject giá trị không phải Error",
      () => {
        getMemoryTransport().behavior = () => Promise.reject(Object.freeze({ weird: true }));
      },
    ],
    [
      "đọc DB của email ném lỗi",
      () => {
        vi.spyOn(prisma.booking, "findUnique").mockRejectedValue(new Error("db down"));
      },
    ],
  ])("%s → 201, tiến trình còn sống, log failed", async (_name, arrange) => {
    arrange();
    const { cookie } = await createCustomer();
    const res = await postBookingBody(cookie, nextSlot());
    expect(res.status).toBe(201);
    await settled();
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));
    expect(unhandled).not.toHaveBeenCalled();
    expect(uncaught).not.toHaveBeenCalled();
    expect((await request(app).get("/api/health")).status).toBe(200);
    expect(emailLogLines(logs).some((l) => l.includes("result=failed"))).toBe(true);
  });
});

describe("email TC-053 – lúc gửi: đã commit, khoá đã nhả (BR-03, ADR-0014)", () => {
  // Lúc transport.send được gọi: kết nối khác thấy dữ liệu đã commit và lấy được ngay khoá sân /
  // khoá khách (NOWAIT – đang bị giữ thì lỗi 3572 ngay, không chờ).
  const probe = async (courtId: number, userId: number) => {
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM courts WHERE id = ${courtId} FOR UPDATE NOWAIT`;
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE NOWAIT`;
    });
  };

  it.each(["đặt một lần", "đặt chuỗi", "khách huỷ chuỗi", "ngừng khách kèm huỷ"])(
    "%s",
    async (kind) => {
      const k = await createCustomer();
      const results: Array<{ ok: boolean; visible: number }> = [];
      let courtId = w.A1.id;
      const memory = getMemoryTransport();
      memory.behavior = async () => {
        const visible = await prisma.booking.count({ where: { userId: k.user.id } });
        try {
          await probe(courtId, k.user.id);
          results.push({ ok: true, visible });
        } catch {
          results.push({ ok: false, visible });
        }
      };
      if (kind === "đặt một lần") {
        expect((await postBookingBody(k.cookie, nextSlot())).status).toBe(201);
      } else if (kind === "đặt chuỗi") {
        courtId = w.B1.id;
        const r = await postRecurring(k.cookie, seriesBody(w.B1.id, "2026-12-01", "06:00", 60, 4));
        expect(r.status).toBe(201);
      } else {
        courtId = w.A2.id;
        const { series } = await mkSeries({
          userId: k.user.id,
          courtId: w.A2.id,
          date: "2026-12-02",
          start: "06:00",
          minutes: 60,
          weeks: 3,
        });
        const r =
          kind === "khách huỷ chuỗi"
            ? await mrc(k.cookie, series.id)
            : await CS(w.QL.cookie, k.user.id, {
                isActive: false,
                cancelUpcoming: true,
                reason: REASON,
              });
        expect(r.status).toBe(200);
      }
      await settled();
      expect(results).toHaveLength(1);
      expect(results[0]?.ok).toBe(true);
      expect(results[0]?.visible).toBeGreaterThan(0);
    },
  );
});

describe("email TC-054 – deadlock thử lại không ra 2 thư (ADR-0014)", () => {
  // Lần chạy ĐẦU của transaction làm xong mọi câu ghi rồi ném lỗi deadlock (errno 1213) → rollback →
  // withDeadlockRetry chạy lại từ đầu và commit. Kỳ vọng đúng 1 thư và đúng 1 dòng log kết quả.
  const injectOneDeadlock = () => {
    const original = prisma.$transaction.bind(prisma) as (
      fn: (tx: unknown) => Promise<unknown>,
      opts?: unknown,
    ) => Promise<unknown>;
    let injected = false;
    vi.spyOn(prisma, "$transaction").mockImplementation(((
      fn: (tx: unknown) => Promise<unknown>,
      opts?: unknown,
    ) =>
      original(async (tx) => {
        const result = await fn(tx);
        if (!injected) {
          injected = true;
          throw Object.assign(new Error("Deadlock found when trying to get lock"), { errno: 1213 });
        }
        return result;
      }, opts)) as never);
  };

  it.each(["BK", "RC", "CS"])("%s", async (op) => {
    const k = await createCustomer();
    if (op === "CS") {
      await mkB({
        userId: k.user.id,
        courtId: w.B1.id,
        startAt: vn("2026-11-30", "07:00"),
        minutes: 60,
      });
      await mkB({
        userId: k.user.id,
        courtId: w.A2.id,
        startAt: vn("2026-11-30", "08:00"),
        minutes: 60,
      });
    }
    resetDeadlockRetryCount();
    injectOneDeadlock();
    const res =
      op === "BK"
        ? await postBookingBody(k.cookie, nextSlot())
        : op === "RC"
          ? await postRecurring(k.cookie, seriesBody(w.A2.id, "2026-12-03", "06:00", 60, 3))
          : await CS(w.QL.cookie, k.user.id, {
              isActive: false,
              cancelUpcoming: true,
              reason: REASON,
            });
    expect(res.status).toBe(op === "CS" ? 200 : 201);
    expect(getDeadlockRetryCount()).toBe(1);
    const mails = await settled();
    expect(mails).toHaveLength(1);
    expect(mails[0]?.to).toBe(k.user.email);
    expect(emailLogLines(logs).filter((l) => l.includes("result="))).toHaveLength(1);
    expect(emailLogLines(logs).some((l) => l.includes("result=sent"))).toBe(true);
  });
});

describe("email TC-056 (tích hợp) – lỗi 2 lần rồi thành công → đúng 1 thư, attempts=3", () => {
  it("drain chờ cả hai lần thử lại", async () => {
    getMemoryTransport().behavior = (_m, attempt) => {
      if (attempt < 3) throw econn();
    };
    const { cookie } = await createCustomer();
    const res = await postBookingBody(cookie, nextSlot());
    expect(res.status).toBe(201);
    expect(await settled()).toHaveLength(1);
    expect(getMemoryTransport().calls).toHaveLength(3);
    expect(emailLogLines(logs).filter((l) => l.includes("result="))).toEqual([
      `[email] kind=BOOKING_CONFIRMED ref=booking:${res.body.data.id} result=sent attempts=3 to=t***@test.local`,
    ]);
  });
});

describe("email TC-091 – log không lộ dữ liệu (design 8.14)", () => {
  it("cả 7 sự kiện + failed / skipped: không mật khẩu, địa chỉ đầy đủ, tiêu đề, nội dung, lý do, tên, message", async () => {
    const ka = await createCustomer({ name: "Tên Riêng ZZQA" });
    const memory = getMemoryTransport();
    clearLogs(logs);
    // 1, 3 (lỗi rồi thành công / lỗi hẳn)
    memory.behavior = (_m, attempt) => {
      if (attempt % 2 === 1) throw econn();
    };
    const b = await postBookingBody(ka.cookie, nextSlot());
    expect(b.status).toBe(201);
    expect(
      (
        await request(app)
          .post(`/api/me/bookings/${b.body.data.id}/cancel`)
          .set("Cookie", ka.cookie)
      ).status,
    ).toBe(200);
    await settled();
    memory.behavior = () =>
      Promise.reject(
        Object.assign(new Error(`550 ${ka.user.email} ${SECRET}`), {
          responseCode: 550,
          response: `550 <${ka.user.email}> rejected`,
        }),
      );
    // 2, 4
    const r = await postRecurring(ka.cookie, seriesBody(w.B1.id, "2026-12-04", "07:00", 60, 2));
    expect(r.status).toBe(201);
    expect((await mrc(ka.cookie, r.body.data.id)).status).toBe(200);
    memory.behavior = null;
    // 5, 6, 7
    const d = await mkB({
      userId: ka.user.id,
      courtId: w.A2.id,
      startAt: vn("2026-11-29", "07:00"),
      minutes: 60,
    });
    expect((await postCancel(w.QL.cookie, d.id, { reason: REASON })).status).toBe(200);
    const { series } = await mkSeries({
      userId: ka.user.id,
      courtId: w.A2.id,
      date: "2026-12-05",
      start: "09:00",
      minutes: 60,
      weeks: 2,
    });
    expect(
      (
        await request(app)
          .post(`/api/admin/recurring-bookings/${series.id}/cancel`)
          .set("Cookie", w.QL.cookie)
          .send({ reason: REASON })
      ).status,
    ).toBe(200);
    await mkB({
      userId: ka.user.id,
      courtId: w.A2.id,
      startAt: vn("2026-11-29", "09:00"),
      minutes: 60,
    });
    expect(
      (await CS(w.QL.cookie, ka.user.id, { isActive: false, cancelUpcoming: true, reason: REASON }))
        .status,
    ).toBe(200);
    const mails = await settled();

    const lines = allLogLines(logs);
    expect(lines.filter((l) => l.startsWith("[email]")).length).toBeGreaterThanOrEqual(7);
    const banned = [
      SECRET,
      ka.user.email,
      "Tên Riêng ZZQA",
      REASON,
      "ECONNREFUSED",
      "rejected",
      ...mails.map((m) => m.subject),
      "<html",
      "Chào ",
    ];
    for (const line of lines) {
      for (const b of banned) expect(line).not.toContain(b);
    }
    expect(lines.some((l) => l.includes("error=550"))).toBe(true);
    expect(lines.some((l) => l.includes("error=ECONNECTION"))).toBe(true);
    expect(outbox().length).toBeGreaterThan(0);
  });
});
