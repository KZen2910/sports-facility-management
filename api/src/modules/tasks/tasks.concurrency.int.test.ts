import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import type { Prisma } from "../../generated/prisma/client";
import { BookingStatus, Role, TaskStatus } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { getDeadlockRetryCount, resetDeadlockRetryCount } from "../../lib/transaction";
import { mkB, postCancel } from "../../../test/adminBookingFixtures";
import { bookingBody, postBookingBody } from "../../../test/bookingFixtures";
import { TEST_PASSWORD, ensureTestDatabase } from "../../../test/db";
import {
  fire,
  hold,
  lockWaitCount,
  waitForLockWaits,
  waitForNoLockWaits,
} from "../../../test/lockFixtures";
import { cancelMine } from "../../../test/meFixtures";
import { CS, SS, SV, deactivateBody } from "../../../test/peopleFixtures";
import { deferred, putDay, r } from "../../../test/pricingFixtures";
import { postRecurring, seriesBody } from "../../../test/recurringFixtures";
import { postCheckIn } from "../../../test/staffFixtures";
import {
  BL,
  CR,
  DL,
  MINUTE,
  MV,
  N0,
  type TasksWorld,
  TR,
  UP,
  assign,
  cleanupTasksWorld,
  columnIds,
  mkTask,
  mkTasks,
  mkUser,
  plus,
  taskRow,
  tasksWorld,
  vn,
  wipeTasks,
} from "../../../test/taskFixtures";

// tasks đồng thời (test-cases mục 11, design 3.3, 3.4, ADR-0013): TC-108..TC-123.
// Ca "(tất định)": transaction test giữ khoá, poll innodb_trx tới khi request LOCK WAIT rồi mới nhả.
// Ca ngẫu nhiên: ROUNDS vòng, dữ liệu mới mỗi vòng. Cuối file: 0 lần thử lại deadlock, không 5xx.

const ROUNDS = 10;
const { NEW, ASSIGNED, IN_PROGRESS, DONE } = TaskStatus;
let w: TasksWorld;
const statuses: number[] = [];

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupTasksWorld();
  w = await tasksWorld();
  resetDeadlockRetryCount();
});

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(N0);
  await waitForNoLockWaits();
  await wipeTasks();
  return () => vi.useRealTimers();
});

afterAll(async () => {
  try {
    expect(getDeadlockRetryCount()).toBe(0);
    expect(statuses.filter((s) => s >= 500)).toEqual([]);
    await cleanupTasksWorld();
  } finally {
    await prisma.$disconnect();
  }
});

// Ghi lại mã của mọi response (cuối file: không có 5xx ngoài ca 503 cố ý)
const track = async <T extends { status: number }>(p: PromiseLike<T>): Promise<T> => {
  const res = await p;
  statuses.push(res.status);
  return res;
};
const all = <T extends { status: number }>(ps: Array<PromiseLike<T>>) =>
  Promise.all(ps.map((p) => track(fire(p))));

const lockBoard = (tx: Prisma.TransactionClient) =>
  tx.$queryRaw`SELECT id FROM task_boards WHERE id = 1 FOR UPDATE`;

// Transaction test giữ khoá; `release(beforeCommit)` chạy thêm câu trong CÙNG transaction rồi commit
const holdThen = async (lockSql: (tx: Prisma.TransactionClient) => Promise<unknown>) => {
  const held = deferred();
  const go = deferred();
  let then: (tx: Prisma.TransactionClient) => Promise<unknown> = async () => undefined;
  const holder = prisma.$transaction(
    async (tx) => {
      await lockSql(tx);
      held.resolve();
      await go.promise;
      await then(tx);
    },
    { timeout: 20_000 },
  );
  await held.promise;
  return {
    release: async (beforeCommit?: (tx: Prisma.TransactionClient) => Promise<unknown>) => {
      if (beforeCommit) then = beforeCommit;
      go.resolve();
      await holder;
    },
  };
};

const staffIn = async (label: string, venueIds: number[]) => {
  const nv = await mkUser(Role.STAFF, `${label} ${Math.random().toString(36).slice(2, 6)}`);
  await assign(nv.user.id, venueIds);
  return nv;
};
const customer = (label: string) => mkUser(Role.CUSTOMER, `${label} ${Math.random()}`);

describe("tasks TC-108, TC-116, TC-117, TC-109: kéo thả song song", () => {
  it(`tasks TC-108 (a): 2 move cùng thẻ sang 2 cột, cùng version → [200, 409] (${ROUNDS} vòng)`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const t = await mkTask({ createdById: w.QL.user.id, assigneeId: w.NV1.user.id, version: 3 });
      const res = await all([
        MV(w.QL.cookie, t.id, { version: 3, status: IN_PROGRESS }),
        MV(w.QL2.cookie, t.id, { version: 3, status: DONE }),
      ]);
      expect(res.map((x) => x.status).sort()).toEqual([200, 409]);
      const winner = res.find((x) => x.status === 200)!;
      const loser = res.find((x) => x.status === 409)!;
      expect(loser.body.error.code).toBe("TASK_CHANGED");
      const row = await taskRow(t.id);
      expect(row!.version).toBe(4);
      expect(row!.status).toBe(winner.body.data.status);
      expect(row!.completedAt === null).toBe(winner.body.data.status !== DONE);
    }
  });

  it("tasks TC-109 (b): 20 lần thả vào đầu cùng cột song song → 20 vị trí khác nhau, 0 thử lại", async () => {
    await mkTask({ createdById: w.QL.user.id, assigneeId: w.NV1.user.id, position: 0 });
    const tasks = [];
    for (let i = 0; i < 20; i++) {
      tasks.push(
        await mkTask({
          createdById: w.QL.user.id,
          assigneeId: w.NV1.user.id,
          status: IN_PROGRESS,
          position: i * 1024,
        }),
      );
    }
    const res = await all(
      tasks.map((t) => MV(w.QL.cookie, t.id, { version: 0, status: ASSIGNED, afterId: null })),
    );
    expect(res.map((x) => x.status)).toEqual(Array(20).fill(200));
    const g = await prisma.task.findMany({ where: { status: ASSIGNED } });
    expect(g).toHaveLength(21);
    expect(new Set(g.map((t) => t.position)).size).toBe(21);
    expect(getDeadlockRetryCount()).toBe(0);
  });

  it(`tasks TC-116: 2 Quản lý sắp lại cùng thẻ cùng cột (version cũ) → cả hai 200, không trùng vị trí (${ROUNDS} vòng)`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      await wipeTasks();
      const g = [];
      for (let k = 0; k < 5; k++) {
        g.push(
          await mkTask({
            createdById: w.QL.user.id,
            assigneeId: w.NV1.user.id,
            position: k * 1024,
            version: 2,
          }),
        );
      }
      const t = g[2]!;
      const res = await all([
        MV(w.QL.cookie, t.id, { version: 0, status: ASSIGNED, afterId: null }),
        MV(w.QL2.cookie, t.id, { version: 1, status: ASSIGNED, afterId: g[4]!.id }),
      ]);
      expect(res.map((x) => x.status)).toEqual([200, 200]);
      const order = await columnIds(ASSIGNED);
      expect([order[0], order.at(-1)]).toContain(t.id);
      const rows = await prisma.task.findMany({ where: { status: ASSIGNED } });
      expect(new Set(rows.map((x) => x.position)).size).toBe(5);
      expect((await taskRow(t.id))!.version).toBe(2);
    }
  });

  it(`tasks TC-117: 2 thẻ cùng một khe → vị trí khác nhau, đều giữa #A và #B (${ROUNDS} vòng)`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      await wipeTasks();
      const A = await mkTask({ createdById: w.QL.user.id, assigneeId: w.NV1.user.id, position: 0 });
      const B = await mkTask({
        createdById: w.QL.user.id,
        assigneeId: w.NV1.user.id,
        position: 1024,
      });
      const X = await mkTask({
        createdById: w.QL.user.id,
        assigneeId: w.NV1.user.id,
        status: IN_PROGRESS,
      });
      const Y = await mkTask({
        createdById: w.QL.user.id,
        assigneeId: w.NV1.user.id,
        status: IN_PROGRESS,
        position: 5,
      });
      const res = await all([
        MV(w.QL.cookie, X.id, { version: 0, status: ASSIGNED, afterId: A.id }),
        MV(w.QL2.cookie, Y.id, { version: 0, status: ASSIGNED, afterId: A.id }),
      ]);
      expect(res.map((x) => x.status)).toEqual([200, 200]);
      const px = (await taskRow(X.id))!.position;
      const py = (await taskRow(Y.id))!.position;
      expect(px).not.toBe(py);
      for (const p of [px, py]) {
        expect(p).toBeGreaterThan(0);
        expect(p).toBeLessThan(1024);
      }
      const order = await columnIds(ASSIGNED);
      expect(order[0]).toBe(A.id);
      expect(order.at(-1)).toBe(B.id);
    }
  });
});

describe("tasks TC-110, TC-120, TC-123: khoá task_boards (tất định)", () => {
  it("tasks TC-110 (c): giữ task_boards → đặt sân / định kỳ / huỷ / check-in / ngừng / gán cụm / bảng giá / mật khẩu chạy ngay", async () => {
    const kb = await customer("KB110");
    const kc = await customer("KC110");
    const kd = await customer("KD110");
    const ke = await customer("KE110");
    const nv = await staffIn("NV110", [w.A.id]);
    const nvOff = await staffIn("NVOFF110", [w.A.id]);
    const own = await mkB({
      userId: kc.user.id,
      courtId: w.B1.id,
      startAt: vn("2026-11-29", "06:00"),
    });
    const forAdmin = await mkB({
      userId: kc.user.id,
      courtId: w.B1.id,
      startAt: vn("2026-11-29", "08:00"),
    });
    const checkin = await mkB({
      userId: kd.user.id,
      courtId: w.A1.id,
      startAt: plus(N0, 10 * MINUTE),
      minutes: 30,
    });
    await mkB({ userId: ke.user.id, courtId: w.B1.id, startAt: vn("2026-11-30", "06:00") });
    const pwUser = await mkUser(Role.CUSTOMER, "Đổi mật khẩu");
    await waitForNoLockWaits();
    const h = await hold(lockBoard);
    try {
      const ops: Array<[string, () => PromiseLike<request.Response>, number]> = [
        [
          "đặt sân",
          () => postBookingBody(kb.cookie, bookingBody(w.A1.id, "2026-11-27", "10:00")),
          201,
        ],
        [
          "đặt định kỳ",
          () => postRecurring(kb.cookie, seriesBody(w.A2.id, "2026-11-28", "14:00", 60, 2)),
          201,
        ],
        ["khách huỷ", () => cancelMine(kc.cookie, own.id), 200],
        [
          "Quản lý huỷ hộ",
          () => postCancel(w.QL2.cookie, forAdmin.id, { reason: "Sân hỏng lưới" }),
          200,
        ],
        ["check-in", () => postCheckIn(nv.cookie, checkin.id), 200],
        ["ngừng nhân viên", () => SS(w.QL.cookie, nvOff.user.id, { isActive: false }), 200],
        ["ngừng khách kèm huỷ", () => CS(w.QL.cookie, ke.user.id, deactivateBody()), 200],
        ["gán cụm", () => SV(w.QL.cookie, nv.user.id, { venueIds: [w.A.id, w.B.id] }), 200],
        ["bảng giá", () => putDay(w.QL.cookie, w.B1.id, 3, [r("00:00", "24:00", 120_000)]), 200],
        [
          "đổi mật khẩu",
          () =>
            request(app).post("/api/me/password").set("Cookie", pwUser.cookie).send({
              currentPassword: TEST_PASSWORD,
              newPassword: "Moi12345x",
              confirmPassword: "Moi12345x",
            }),
          204,
        ],
      ];
      for (const [name, op, expected] of ops) {
        const t0 = performance.now();
        const res = await track(fire(op()));
        const ms = performance.now() - t0;
        expect(res.status, `${name}: ${JSON.stringify(res.body)}`).toBe(expected);
        expect(ms, name).toBeLessThan(1000);
      }
      expect(await lockWaitCount()).toBe(0);
    } finally {
      await h.release();
    }
  });

  it("tasks TC-120: giữ task_boards → CR, UP, MV, DL, TR đều chờ rồi hoàn tất đúng mã", async () => {
    const tu = await mkTask({ createdById: w.QL.user.id, version: 1 });
    const tm = await mkTask({ createdById: w.QL.user.id, assigneeId: w.NV1.user.id });
    const td = await mkTask({ createdById: w.QL.user.id });
    const tt = await mkTask({ createdById: w.QL.user.id, assigneeId: w.NV1.user.id });
    await waitForNoLockWaits();
    const h = await hold(lockBoard);
    const pending = [
      track(fire(CR(w.QL.cookie, { title: "Chờ khoá" }))),
      track(fire(UP(w.QL.cookie, tu.id, { version: 1, title: "Chờ khoá" }))),
      track(fire(MV(w.QL.cookie, tm.id, { version: 0, status: IN_PROGRESS }))),
      track(fire(DL(w.QL.cookie, td.id, { version: 0 }))),
      track(fire(TR(w.NV1.cookie, tt.id, { version: 0, status: IN_PROGRESS }))),
    ];
    try {
      expect(await waitForLockWaits(5)).toBe(5);
    } finally {
      await h.release();
    }
    expect((await Promise.all(pending)).map((x) => x.status)).toEqual([201, 200, 200, 204, 200]);
  });

  it(
    "tasks TC-123: giữ task_boards quá innodb_lock_wait_timeout → 503 SERVER_BUSY; nhả rồi gửi lại 200",
    { timeout: 30_000 },
    async () => {
      const t = await mkTask({ createdById: w.QL.user.id, assigneeId: w.NV1.user.id });
      const before = await taskRow(t.id);
      await waitForNoLockWaits();
      const h = await hold(lockBoard);
      let busy;
      try {
        busy = await MV(w.QL.cookie, t.id, { version: 0, status: IN_PROGRESS });
      } finally {
        await h.release();
      }
      expect(busy.status).toBe(503);
      expect(busy.body.error.code).toBe("SERVER_BUSY");
      expect(await taskRow(t.id)).toEqual(before);
      expect(
        (await track(fire(MV(w.QL.cookie, t.id, { version: 0, status: IN_PROGRESS })))).status,
      ).toBe(200);
    },
  );
});

describe("tasks TC-111, TC-115, TC-121, TC-122: khoá bảng cha (tất định)", () => {
  it("tasks TC-111 (d): giữ courts(A1) → CR gắn A1 chờ (khoá S khoá ngoại) rồi 201; UP đổi gắn sang A1 cũng vậy", async () => {
    const t = await mkTask({ createdById: w.QL.user.id, courtId: w.A2.id });
    await waitForNoLockWaits();
    const h = await hold(
      (tx) => tx.$queryRaw`SELECT id FROM courts WHERE id = ${w.A1.id} FOR UPDATE`,
    );
    const cr = track(fire(CR(w.QL.cookie, { title: "Gắn A1", courtId: w.A1.id })));
    const up = track(fire(UP(w.QL2.cookie, t.id, { version: 0, courtId: w.A1.id })));
    try {
      expect(await waitForLockWaits(2)).toBeGreaterThanOrEqual(1);
    } finally {
      await h.release();
    }
    const [a, b] = await Promise.all([cr, up]);
    expect(a.status).toBe(201);
    expect(b.status).toBe(200);
  });

  it("tasks TC-115 (h): giữ users(NV1) → move cùng / khác cột, TR người khác, DL chạy ngay; đổi người sang NV1 thì chờ", async () => {
    const g1 = await mkTask({ createdById: w.QL.user.id, assigneeId: w.NV1.user.id, position: 0 });
    const g2 = await mkTask({
      createdById: w.QL.user.id,
      assigneeId: w.NV1.user.id,
      position: 1024,
    });
    const g3 = await mkTask({
      createdById: w.QL.user.id,
      assigneeId: w.NV1.user.id,
      position: 2048,
    });
    const other = await mkTask({
      createdById: w.QL.user.id,
      assigneeId: w.NV4.user.id,
      courtId: w.A1.id,
    });
    const reassign = await mkTask({
      createdById: w.QL.user.id,
      assigneeId: w.NV4.user.id,
      courtId: w.A1.id,
    });
    await waitForNoLockWaits();
    const h = await hold(
      (tx) => tx.$queryRaw`SELECT id FROM users WHERE id = ${w.NV1.user.id} FOR UPDATE`,
    );
    let waiting;
    try {
      for (const [name, op, expected] of [
        [
          "cùng cột",
          () => MV(w.QL.cookie, g2.id, { version: 0, status: ASSIGNED, afterId: null }),
          200,
        ],
        ["khác cột", () => MV(w.QL.cookie, g1.id, { version: 0, status: IN_PROGRESS }), 200],
        [
          "TR người khác",
          () => TR(w.NV4.cookie, other.id, { version: 0, status: IN_PROGRESS }),
          200,
        ],
        ["DL", () => DL(w.QL.cookie, g3.id, { version: 0 }), 204],
      ] as const) {
        const t0 = performance.now();
        const res = await track(fire(op()));
        expect(res.status, name).toBe(expected);
        expect(performance.now() - t0, name).toBeLessThan(1000);
      }
      expect(await lockWaitCount()).toBe(0);
      // Đối chứng: đổi người sang NV1 → INSERT / UPDATE cột khoá ngoại → khoá S users(NV1) → chờ
      waiting = track(
        fire(UP(w.QL.cookie, reassign.id, { version: 0, assigneeId: w.NV1.user.id })),
      );
      expect(await waitForLockWaits(1)).toBe(1);
    } finally {
      await h.release();
    }
    expect((await waiting).status).toBe(200);
  });

  it("tasks TC-121: ngừng nhân viên trước → 422; trong khe → chờ khoá S rồi 200, isActive false", async () => {
    // (a)
    const nvA = await staffIn("NV121a", [w.A.id]);
    const ta = await mkTask({ createdById: w.QL.user.id, courtId: w.A1.id });
    expect((await SS(w.QL.cookie, nvA.user.id, { isActive: false })).status).toBe(200);
    const ra = await UP(w.QL.cookie, ta.id, { version: 0, assigneeId: nvA.user.id });
    expect(ra.status).toBe(422);
    expect(ra.body.error.code).toBe("TASK_ASSIGNEE_INVALID");
    // (b)
    const nvB = await staffIn("NV121b", [w.A.id]);
    const tb = await mkTask({ createdById: w.QL.user.id, courtId: w.A1.id });
    await waitForNoLockWaits();
    const h = await holdThen(
      (tx) => tx.$executeRaw`UPDATE users SET is_active = false WHERE id = ${nvB.user.id}`,
    );
    const up = track(fire(UP(w.QL.cookie, tb.id, { version: 0, assigneeId: nvB.user.id })));
    try {
      expect(await waitForLockWaits(1)).toBe(1);
    } finally {
      await h.release();
    }
    expect((await up).status).toBe(200);
    const board = await BL(w.QL.cookie);
    const item = board.body.data.columns.ASSIGNED.find((x: { id: number }) => x.id === tb.id);
    expect(item.assignee).toMatchObject({ id: nvB.user.id, isActive: false });
  });

  it("tasks TC-122: gỡ cụm / huỷ đơn / ngừng sân – commit trước → 422; trong khe → 200 / 201 kèm nhãn", async () => {
    // Gỡ cụm
    const nv = await staffIn("NV122", [w.A.id]);
    const t1 = await mkTask({ createdById: w.QL.user.id, courtId: w.A1.id });
    await waitForNoLockWaits();
    const h1 = await holdThen(
      (tx) =>
        tx.$executeRaw`DELETE FROM staff_venues WHERE user_id = ${nv.user.id} AND venue_id = ${w.A.id}`,
    );
    let r1;
    try {
      // Đọc staff_venues thường (snapshot) → không chờ; ghi cột khoá ngoại khoá S users, không staff_venues
      r1 = await track(fire(UP(w.QL.cookie, t1.id, { version: 0, assigneeId: nv.user.id })));
    } finally {
      await h1.release();
    }
    expect(r1.status).toBe(200);
    const t1b = await mkTask({ createdById: w.QL.user.id, courtId: w.A1.id });
    expect(
      (await UP(w.QL.cookie, t1b.id, { version: 0, assigneeId: nv.user.id })).body.error.code,
    ).toBe("TASK_ASSIGNEE_INVALID");

    // Huỷ đơn
    const kb = await customer("KB122");
    const d1 = await mkB({
      userId: kb.user.id,
      courtId: w.B1.id,
      startAt: vn("2026-11-29", "10:00"),
    });
    await waitForNoLockWaits();
    const h2 = await holdThen(
      (tx) => tx.$executeRaw`UPDATE bookings SET status = 'CANCELLED' WHERE id = ${d1.id}`,
    );
    const cr2 = track(fire(CR(w.QL.cookie, { title: "Gắn đơn đang huỷ", bookingId: d1.id })));
    try {
      expect(await waitForLockWaits(1)).toBe(1);
    } finally {
      await h2.release();
    }
    const r2 = await cr2;
    expect(r2.status).toBe(201);
    expect(
      (await BL(w.QL.cookie)).body.data.columns.NEW.find(
        (x: { id: number }) => x.id === r2.body.data.id,
      ).attachment.booking.cancelled,
    ).toBe(true);
    expect(
      (await CR(w.QL.cookie, { title: "Gắn đơn đã huỷ", bookingId: d1.id })).body.error.code,
    ).toBe("TASK_BOOKING_CANCELLED");

    // Ngừng sân
    const venue = await prisma.venue.create({
      data: {
        name: `${w.run} Khe`,
        slug: `qa-khe-${w.run.toLowerCase()}`,
        address: "x",
        openTime: "06:00",
        closeTime: "22:00",
      },
    });
    const court = await prisma.court.create({
      data: { name: "Sân K", venueId: venue.id, sportId: w.sport.id },
    });
    await waitForNoLockWaits();
    const h3 = await holdThen(
      (tx) => tx.$executeRaw`UPDATE courts SET is_active = false WHERE id = ${court.id}`,
    );
    const cr3 = track(fire(CR(w.QL.cookie, { title: "Gắn sân đang ngừng", courtId: court.id })));
    try {
      expect(await waitForLockWaits(1)).toBe(1);
    } finally {
      await h3.release();
    }
    const r3 = await cr3;
    expect(r3.status).toBe(201);
    // Response đọc trong snapshot của transaction (trước khi ngừng commit); bảng tải lại thấy nhãn
    const r3view = (await BL(w.QL.cookie)).body.data.columns.NEW.find(
      (x: { id: number }) => x.id === r3.body.data.id,
    );
    expect(r3view.attachment.court.isActive).toBe(false);
    expect(
      (await CR(w.QL.cookie, { title: "Gắn sân đã ngừng", courtId: court.id })).body.error.code,
    ).toBe("TASK_COURT_INACTIVE");
    await wipeTasks();
    await prisma.court.delete({ where: { id: court.id } });
    await prisma.venue.delete({ where: { id: venue.id } });
  });
});

describe("tasks TC-112, TC-113, TC-118, TC-119: Promise.all nhiều phía", () => {
  it(`tasks TC-112 (e): đặt sân × 5 ‖ tạo / giao việc × 5 ‖ huỷ đơn đang gắn ‖ ngừng nhân viên – 0 deadlock (${ROUNDS} vòng)`, async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const nv = await staffIn(`NV112-${round}`, [w.A.id]);
      const customers = await Promise.all(Array.from({ length: 5 }, () => customer("K112")));
      const owner = await customer("KO112");
      // Khung riêng mỗi vòng (không trùng đơn của ca khác trên A1)
      const day = `2026-12-0${1 + (round % 5)}`;
      const hour = round < 5 ? "06:00" : "08:00";
      const attached = await mkB({
        userId: owner.user.id,
        courtId: w.A2.id,
        startAt: vn("2026-11-30", `${String(6 + round).padStart(2, "0")}:00`),
        minutes: 60,
      });
      const attachedTask = await mkTask({ createdById: w.QL.user.id, bookingId: attached.id });
      const toAssign = [];
      for (let i = 0; i < 5; i++)
        toAssign.push(await mkTask({ createdById: w.QL.user.id, courtId: w.A1.id }));
      const results = await all([
        ...customers.map((c) => postBookingBody(c.cookie, bookingBody(w.A1.id, day, hour))),
        ...Array.from({ length: 5 }, (_, i) =>
          CR(w.QL.cookie, {
            title: `Việc ${round}-${i}`,
            courtId: w.A1.id,
            assigneeId: nv.user.id,
          }),
        ),
        ...toAssign.map((t) => UP(w.QL2.cookie, t.id, { version: 0, assigneeId: nv.user.id })),
        cancelMine(owner.cookie, attached.id),
        SS(w.QL.cookie, nv.user.id, { isActive: false }),
      ]);
      const bookings = results.slice(0, 5).map((x) => x.status);
      expect(bookings.filter((s) => s === 201)).toHaveLength(1);
      expect(bookings.filter((s) => s !== 201).every((s) => s === 409)).toBe(true);
      const writes = results.slice(5, 15);
      for (const x of writes) {
        expect([200, 201, 422]).toContain(x.status);
        if (x.status === 422) expect(x.body.error.code).toBe("TASK_ASSIGNEE_INVALID");
      }
      expect(results[15]!.status).toBe(200);
      expect(results[16]!.status).toBe(200);
      const assigned = await prisma.task.count({ where: { assigneeId: nv.user.id } });
      expect(assigned).toBe(writes.filter((x) => x.status < 300).length);
      const board = await BL(w.QL.cookie, { assigneeId: nv.user.id });
      for (const item of board.body.data.columns.ASSIGNED)
        expect(item.assignee.isActive).toBe(false);
      const view = (await BL(w.QL.cookie)).body.data.columns.NEW.find(
        (x: { id: number }) => x.id === attachedTask.id,
      );
      expect(view.attachment.booking.cancelled).toBe(true);
      await prisma.booking.updateMany({
        where: { courtId: w.A1.id, startAt: vn(day, hour) },
        data: { status: BookingStatus.CANCELLED },
      });
    }
    expect(getDeadlockRetryCount()).toBe(0);
  }, 120_000);

  it(`tasks TC-113 (f): giao lại ‖ nhân viên chuyển bước → đúng một bên thắng (${ROUNDS} vòng + 2 thứ tự tất định)`, async () => {
    const check = async (t: { id: number }, up: request.Response, tr: request.Response) => {
      const row = await taskRow(t.id);
      if (up.status === 200) {
        expect(tr.status).toBe(404);
        expect(row).toMatchObject({ assigneeId: w.NV4.user.id, status: ASSIGNED });
      } else {
        expect(up.status).toBe(409);
        expect(tr.status).toBe(200);
        expect(row).toMatchObject({ assigneeId: w.NV1.user.id, status: IN_PROGRESS });
      }
    };
    for (let i = 0; i < ROUNDS; i++) {
      const t = await mkTask({
        createdById: w.QL.user.id,
        assigneeId: w.NV1.user.id,
        courtId: w.A1.id,
        version: 3,
      });
      const [up, tr] = await all([
        UP(w.QL.cookie, t.id, { version: 3, assigneeId: w.NV4.user.id }),
        TR(w.NV1.cookie, t.id, { version: 3, status: IN_PROGRESS }),
      ]);
      await check(t, up!, tr!);
    }
    for (const first of ["UP", "TR"] as const) {
      const t = await mkTask({
        createdById: w.QL.user.id,
        assigneeId: w.NV1.user.id,
        courtId: w.A1.id,
        version: 3,
      });
      const sendUp = () =>
        track(fire(UP(w.QL.cookie, t.id, { version: 3, assigneeId: w.NV4.user.id })));
      const sendTr = () => track(fire(TR(w.NV1.cookie, t.id, { version: 3, status: IN_PROGRESS })));
      await waitForNoLockWaits();
      const h = await hold(lockBoard);
      let up;
      let tr;
      try {
        if (first === "UP") {
          up = sendUp();
          expect(await waitForLockWaits(1)).toBe(1);
          tr = sendTr();
        } else {
          tr = sendTr();
          expect(await waitForLockWaits(1)).toBe(1);
          up = sendUp();
        }
        expect(await waitForLockWaits(2)).toBe(2);
      } finally {
        await h.release();
      }
      const [u, r2] = await Promise.all([up, tr]);
      expect(first === "UP" ? u.status : r2.status).toBe(200);
      await check(t, u, r2);
    }
  });

  it("tasks TC-118: 499 việc chưa Xong + 2 tạo song song → [201, 422]; tạo ‖ kéo khỏi Xong → một bên 422", async () => {
    const open = (n: number) =>
      mkTasks(
        Array.from({ length: n }, (_, i) => ({
          title: `Mở ${i}`,
          status: NEW,
          createdById: w.QL.user.id,
          position: i * 1024,
        })),
      );
    await open(499);
    const res = await all([CR(w.QL.cookie, { title: "Một" }), CR(w.QL2.cookie, { title: "Hai" })]);
    expect(res.map((x) => x.status).sort()).toEqual([201, 422]);
    expect(await prisma.task.count({ where: { status: { not: DONE } } })).toBe(500);

    await wipeTasks();
    await open(499);
    const x = await mkTask({ createdById: w.QL.user.id, assigneeId: w.NV1.user.id, status: DONE });
    const [cr, mv] = await all([
      CR(w.QL.cookie, { title: "Việc ba" }),
      MV(w.QL2.cookie, x.id, { version: 0, status: ASSIGNED }),
    ]);
    // Đúng một bên thắng (CR 201 hoặc MV 200), bên còn lại 422 TASK_LIMIT_REACHED
    expect([cr!.status === 201, mv!.status === 200].filter(Boolean)).toHaveLength(1);
    expect([cr!.status, mv!.status].filter((s) => s === 422)).toHaveLength(1);
    expect(await prisma.task.count({ where: { status: { not: DONE } } })).toBe(500);
  });

  it(`tasks TC-119: xoá ‖ sửa, xoá ‖ chuyển bước – không 500, không dòng mồ côi (${ROUNDS} vòng)`, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const t = await mkTask({ createdById: w.QL.user.id, assigneeId: w.NV1.user.id, version: 1 });
      const [dl, up] = await all([
        DL(w.QL.cookie, t.id, { version: 1 }),
        UP(w.QL2.cookie, t.id, { version: 1, title: "Sửa đồng thời" }),
      ]);
      if (dl!.status === 204) expect(up!.status).toBe(404);
      else {
        expect(dl!.status).toBe(409);
        expect(up!.status).toBe(200);
      }
      const t2 = await mkTask({ createdById: w.QL.user.id, assigneeId: w.NV1.user.id, version: 1 });
      const [dl2, tr] = await all([
        DL(w.QL.cookie, t2.id, { version: 1 }),
        TR(w.NV1.cookie, t2.id, { version: 1, status: IN_PROGRESS }),
      ]);
      if (dl2!.status === 204) expect(tr!.status).toBe(404);
      else {
        expect(dl2!.status).toBe(409);
        expect(tr!.status).toBe(200);
      }
    }
  });
});
