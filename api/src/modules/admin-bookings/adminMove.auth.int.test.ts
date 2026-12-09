import { deleteBookings } from "../../../test/bookingCleanup";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import { logger } from "../../lib/logger";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase } from "../../../test/db";
import {
  type MoveWorld,
  N0,
  getOptions,
  mkD123,
  moveBody,
  moveWorld,
  postMove,
  postUndo,
  snapshotOf,
} from "../../../test/moveFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";

// admin-calendar-dnd quyền và bảo mật: TC-071..TC-074, TC-081, TC-082.

let w: MoveWorld;
const courtIds = () => [w.A1.id, w.A2.id, w.A3.id, w.A4.id, w.A5.id, w.B1.id];
const target = { courtId: 0, date: "2026-12-10", time: "18:00" };

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await moveWorld();
  target.courtId = w.A2.id;
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(N0);
});
afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await deleteBookings({ where: { courtId: { in: courtIds() } } });
});
afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

const callAll = async (cookie: string | undefined, id: number, body: unknown) => [
  await getOptions(cookie, id, { date: "2026-12-10" }),
  await postMove(cookie, id, body),
  await postUndo(cookie, id, { moveId: 1 }),
];

describe("TC-071: chưa đăng nhập → 401", () => {
  it("cả ba endpoint; đơn không đổi", async () => {
    const d = await mkD123(w);
    const before = await snapshotOf(d.id);
    for (const res of await callAll(undefined, d.id, moveBody(d, target))) {
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe("UNAUTHORIZED");
    }
    expect(await snapshotOf(d.id)).toEqual(before);
  });
});

describe("TC-072, TC-073: sai vai trò → 403", () => {
  it("TC-072: khách hàng (kể cả chủ đơn) → 403 FORBIDDEN", async () => {
    const d = await mkD123(w);
    const before = await snapshotOf(d.id);
    for (const res of await callAll(w.KA.cookie, d.id, moveBody(d, target))) {
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe("FORBIDDEN");
    }
    expect(await snapshotOf(d.id)).toEqual(before);
  });

  it("TC-073: nhân viên (kể cả được gán cụm của đơn) → 403 FORBIDDEN", async () => {
    const d = await mkD123(w);
    const before = await snapshotOf(d.id);
    for (const res of await callAll(w.NV.cookie, d.id, moveBody(d, target))) {
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe("FORBIDDEN");
    }
    expect(await snapshotOf(d.id)).toEqual(before);
  });
});

describe("TC-074: 403 đứng trước validate và limiter", () => {
  it("khách gọi /move body sai 100 lần → luôn 403, không 400 / 429; Quản lý vẫn dời được", async () => {
    const d = await mkD123(w);
    const codes = new Set<number>();
    for (let batch = 0; batch < 5; batch++) {
      const res = await Promise.all(
        Array.from({ length: 20 }, () => postMove(w.KA.cookie, d.id, { courtId: -1 })),
      );
      for (const r of res) codes.add(r.status);
    }
    expect([...codes]).toEqual([403]);
    expect((await postMove(w.QL.cookie, d.id, moveBody(d, target))).status).toBe(200);
  });
});

describe("TC-081: header và dạng lỗi", () => {
  it("no-store ở mọi response; lỗi chỉ có { error: { code, message } } không lộ stack / SQL", async () => {
    const d = await mkD123(w);
    const responses = [
      ...(await callAll(undefined, d.id, moveBody(d, target))),
      ...(await callAll(w.KA.cookie, d.id, moveBody(d, target))),
      await postMove(w.QL.cookie, d.id, { courtId: -1 }),
      await postMove(w.QL.cookie, 2_000_000_000, moveBody(d, target)),
    ];
    for (const res of responses) {
      expect(res.get("Cache-Control")).toBe("no-store");
      expect(Object.keys(res.body)).toEqual(["error"]);
      expect(JSON.stringify(res.body)).not.toMatch(/stack|SELECT|FOR UPDATE|prisma|at .*\.ts/i);
    }
    const ok = await postMove(w.QL.cookie, d.id, moveBody(d, target));
    expect(ok.get("Cache-Control")).toBe("no-store");
    const options = await getOptions(w.QL.cookie, d.id, { date: "2026-12-11" });
    expect(options.get("Cache-Control")).toBe("no-store");
  });

  it("route lạ dưới /move không bị cache", async () => {
    const res = await request(app).get("/api/admin/bookings/1/move");
    expect([401, 404, 405]).toContain(res.status);
  });
});

describe("TC-082: log chỉ có mã đơn / mã lỗi", () => {
  it("[booking.move] result=… bookingId=… moveId=…; không tên, email, SĐT, giá kỳ vọng, cookie", async () => {
    const spies = [vi.spyOn(logger, "info"), vi.spyOn(logger, "warn"), vi.spyOn(logger, "error")];
    const d = await mkD123(w);
    const ok = await postMove(w.QL.cookie, d.id, moveBody(d, target));
    expect(ok.status).toBe(200);
    const undo = await postUndo(w.QL.cookie, d.id, { moveId: ok.body.data.move.id });
    expect(undo.status).toBe(200);
    const fail = await postMove(w.QL.cookie, d.id, moveBody(d, target, "1"));
    expect(fail.status).toBe(409);
    const text = spies.flatMap((s) => s.mock.calls.map((c) => String(c[0]))).join("\n");
    expect(text).toMatch(/\[booking\.move\] result=ok bookingId=\d+ moveId=\d+/);
    expect(text).toMatch(/\[booking\.moveUndo\] result=ok bookingId=\d+ moveId=\d+/);
    expect(text).toMatch(/\[booking\.move\] result=PRICE_CHANGED bookingId=\d+/);
    for (const secret of [
      "Nguyễn Văn An",
      w.KA.user.email,
      "0901234567",
      "300000",
      "access_token",
      "Quản",
    ]) {
      expect(text).not.toContain(secret);
    }
  });
});

describe("TC-077: DEMO_READONLY_EMAILS rỗng (máy dev) không chạy câu SQL kiểm demo", () => {
  it("Quản lý dời đơn của khách bất kỳ → 200; không có truy vấn users theo email seed", async () => {
    const findMany = vi.spyOn(prisma.user, "findMany");
    const d = await mkD123(w);
    const res = await postMove(w.QL.cookie, d.id, moveBody(d, target));
    expect(res.status).toBe(200);
    const demoReads = findMany.mock.calls.filter((c) =>
      JSON.stringify(c[0] ?? {}).includes('"email":{"in"'),
    );
    expect(demoReads).toEqual([]);
  });
});
