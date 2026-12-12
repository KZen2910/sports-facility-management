import { deleteBookings } from "../../../test/bookingCleanup";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../../app";
import { prisma } from "../../lib/prisma";
import { getDeadlockRetryCount, resetDeadlockRetryCount } from "../../lib/transaction";
import { ensureTestDatabase } from "../../../test/db";
import {
  type ImportWorld,
  TWO,
  confirmReq,
  courtRow,
  fOk,
  importWorld,
  previewId,
  priceRows,
  resetVenue,
} from "../../../test/importFixtures";
import { makeFile } from "../../../test/importXlsx";
import { fire, hold, waitForLockWaits } from "../../../test/lockFixtures";
import { at, copyCourts, postBooking, putDay, r, rulesOf } from "../../../test/pricingFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";
import { previewStore } from "./imports.store";

// excel-import TC-I01..I09 (Int): song song, thứ tự khoá, không deadlock (retry = 0).

let w: ImportWorld;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await importWorld();
});
beforeEach(async () => {
  previewStore.reset();
  resetDeadlockRetryCount();
  await deleteBookings({ where: { court: { venueId: w.venue.id } } });
  await resetVenue(w.venue, w.pick.id);
});
afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

const ok = () => fOk(w.pick.name);
const idOf = (file: Uint8Array = ok(), cookie = w.QL.cookie, venueId = w.venue.id) =>
  previewId(cookie, venueId, file);
const san3Count = () => prisma.court.count({ where: { venueId: w.venue.id, name: "Sân 3" } });

describe("excel-import TC-I01, I02: bấm song song cùng previewId", () => {
  it("TC-I01: 2 confirm song song × 20 vòng → đúng 1 lần ghi", async () => {
    for (let i = 0; i < 20; i++) {
      await resetVenue(w.venue, w.pick.id);
      const id = await idOf();
      const [a, b] = await Promise.all([
        confirmReq(w.QL.cookie, { previewId: id }),
        confirmReq(w.QL.cookie, { previewId: id }),
      ]);
      const statuses = [a.status, b.status].sort();
      expect(statuses.filter((s) => s === 200)).toHaveLength(1);
      const other = a.status === 200 ? b : a;
      expect([409, 410]).toContain(other.status);
      if (other.status === 409) expect(other.body.error.code).toBe("IMPORT_IN_PROGRESS");
      expect(await san3Count()).toBe(1);
      expect(await prisma.priceRule.count({ where: { court: { venueId: w.venue.id } } })).toBe(
        14 + 14 + 14,
      );
    }
    expect(getDeadlockRetryCount()).toBe(0);
  });

  it("TC-I02: 10 confirm song song → đúng 1 × 200, còn lại 409 / 410, không 500", async () => {
    const id = await idOf();
    const results = await Promise.all(
      Array.from({ length: 10 }, () => confirmReq(w.QL.cookie, { previewId: id })),
    );
    expect(results.filter((x) => x.status === 200)).toHaveLength(1);
    for (const x of results.filter((y) => y.status !== 200)) expect([409, 410]).toContain(x.status);
    expect(await san3Count()).toBe(1);
    expect(getDeadlockRetryCount()).toBe(0);
  });
});

describe("excel-import TC-I03, I04: đặt sân song song", () => {
  it("TC-I03: confirm chờ khoá courts đang bị giữ; xong thì ghi, đơn sau nhận giá mới", async () => {
    const id = await idOf();
    const holder = await hold(
      (tx) => tx.$queryRaw`SELECT id FROM courts WHERE id = ${w.venue.c1.id} FOR UPDATE`,
    );
    const pending = fire(confirmReq(w.QL.cookie, { previewId: id }));
    let waits = 0;
    try {
      waits = await waitForLockWaits(1);
    } finally {
      await holder.release();
    }
    expect(waits).toBeGreaterThanOrEqual(1);
    const res = await pending;
    expect(res.status).toBe(200);
    const after = await postBooking(w.KH.cookie, w.venue.c1.id, at(2, 8), at(2, 9, 0));
    expect(after.status).toBe(201);
    const row = await prisma.booking.findFirst({ where: { courtId: w.venue.c1.id } });
    expect(row?.totalPrice.toString()).toBe("180000");
    expect(getDeadlockRetryCount()).toBe(0);
  });

  it("TC-I03: đơn đặt TRONG lúc giữ khoá giữ giá cũ (200.000), đơn đặt sau confirm nhận giá mới (180.000)", async () => {
    const id = await idOf();
    const holder = await hold(async (tx) => {
      await tx.$queryRaw`SELECT id FROM courts WHERE id = ${w.venue.c1.id} FOR UPDATE`;
      await tx.booking.create({
        data: {
          userId: w.KH.user.id,
          courtId: w.venue.c1.id,
          startAt: at(2, 8),
          endAt: at(2, 9, 0),
          totalPrice: 200_000,
          status: "CONFIRMED",
        },
      });
    });
    const pending = fire(confirmReq(w.QL.cookie, { previewId: id }));
    let waits = 0;
    try {
      waits = await waitForLockWaits(1);
    } finally {
      await holder.release();
    }
    expect(waits).toBeGreaterThanOrEqual(1);
    const res = await pending;
    expect(res.status).toBe(200);
    const after = await postBooking(w.KH.cookie, w.venue.c1.id, at(3, 8), at(3, 9, 0));
    expect(after.status, JSON.stringify(after.body)).toBe(201);
    const rows = await prisma.booking.findMany({
      where: { courtId: w.venue.c1.id },
      // Theo thứ tự tạo (không theo startAt): thứ của at(2) và at(3) đổi chỗ nhau tuỳ hôm nay là thứ mấy
      orderBy: { id: "asc" },
    });
    expect(rows.map((x) => x.totalPrice.toString())).toEqual(["200000", "180000"]);
    expect(getDeadlockRetryCount()).toBe(0);
  });

  it("TC-I04: confirm ∥ 5 đặt sân vào Sân 1 × 5 vòng: mỗi đơn đúng giá cũ HOẶC mới, không 500", async () => {
    for (let round = 0; round < 5; round++) {
      await deleteBookings({ where: { court: { venueId: w.venue.id } } });
      await resetVenue(w.venue, w.pick.id);
      const id = await idOf();
      const days = [2, 3, 4, 5, 6];
      const [conf, ...books] = await Promise.all([
        confirmReq(w.QL.cookie, { previewId: id }),
        ...days.map((d) => postBooking(w.KH.cookie, w.venue.c1.id, at(d, 8, 0), at(d, 9, 0))),
      ]);
      expect(conf.status).toBe(200);
      for (const b of books) expect(b.status, JSON.stringify(b.body)).toBe(201);
      const rows = await prisma.booking.findMany({ where: { courtId: w.venue.c1.id } });
      expect(rows).toHaveLength(5);
      for (const row of rows) expect(["200000", "180000"]).toContain(row.totalPrice.toString());
    }
    expect(getDeadlockRetryCount()).toBe(0);
  });
});

describe("excel-import TC-I05..I09: thao tác quản trị song song", () => {
  it("TC-I05: confirm ∥ copy-courts (đích hoặc nguồn là sân bị thay) × 10: không deadlock", async () => {
    for (let i = 0; i < 10; i++) {
      await resetVenue(w.venue, w.pick.id);
      const id = await idOf();
      const target = i % 2 === 0;
      const [conf, copy] = await Promise.all([
        confirmReq(w.QL.cookie, { previewId: id }),
        target
          ? copyCourts(w.QL2.cookie, w.venue.c2.id, [w.venue.c1.id])
          : copyCourts(w.QL2.cookie, w.venue.c1.id, [w.venue.c2.id]),
      ]);
      expect([200, 409]).toContain(conf.status);
      expect(copy.status, JSON.stringify(copy.body)).toBeLessThan(500);
      expect(getDeadlockRetryCount()).toBe(0);
    }
  });

  it("TC-I06: confirm ∥ tạo 'Sân 3' bằng API: một bên thắng, không có hai 'Sân 3'", async () => {
    for (let i = 0; i < 5; i++) {
      await resetVenue(w.venue, w.pick.id);
      const id = await idOf();
      const [conf, created] = await Promise.all([
        confirmReq(w.QL.cookie, { previewId: id }),
        request(app)
          .post(`/api/admin/venues/${w.venue.id}/courts`)
          .set("Cookie", w.QL2.cookie)
          .send({ name: "Sân 3", sportId: w.pick.id }),
      ]);
      const wins = [conf.status === 200, created.status === 201].filter(Boolean).length;
      expect(wins, `${conf.status}/${created.status}`).toBe(1);
      const loser = conf.status === 200 ? created : conf;
      expect(loser.status).toBe(409);
      expect(await san3Count()).toBe(1);
    }
    expect(getDeadlockRetryCount()).toBe(0);
  });

  it("TC-I07: confirm ∥ PUT sửa giá cùng sân: bảng giá cuối thuần từ một bên, không deadlock", async () => {
    for (let i = 0; i < 5; i++) {
      await resetVenue(w.venue, w.pick.id);
      const id = await idOf();
      const [conf, put] = await Promise.all([
        confirmReq(w.QL.cookie, { previewId: id }),
        putDay(w.QL2.cookie, w.venue.c1.id, 1, [r("06:00", "23:00", 111_000)]),
      ]);
      expect([200, 409]).toContain(conf.status);
      expect(put.status, JSON.stringify(put.body)).toBe(200);
      const monday = (await rulesOf([w.venue.c1.id])).filter((x) => x.dayOfWeek === 1);
      const fromFile = monday.map((x) => x.pricePerHour).join() === "180000,280000";
      const fromPut = monday.map((x) => x.pricePerHour).join() === "111000";
      expect(fromFile || fromPut, JSON.stringify(monday)).toBe(true);
      // Tổng khung theo thứ tự thực hiện:
      // - nhập rồi PUT (PUT ghi đè thứ Hai 2 khung của file bằng 1 khung): 14 - 2 + 1 = 13
      // - PUT rồi nhập 409 (kế hoạch đã cũ): bảng cũ 21 khung, thứ Hai 3 → 1: 21 - 3 + 1 = 19
      // - nhập 200 và thứ Hai vẫn là của file (không có PUT nào ghi sau): 14
      const total = (await rulesOf([w.venue.c1.id])).length;
      const expected = conf.status === 409 ? [21 - 3 + 1] : fromPut ? [14 - 2 + 1] : [14];
      expect(expected, `${conf.status} ${JSON.stringify(monday)}`).toContain(total);
    }
    expect(getDeadlockRetryCount()).toBe(0);
  });

  it("TC-I08: confirm ∥ đổi giờ mở cửa; ∥ ngừng môn của sân mới: 200 hoặc 409, DB nhất quán", async () => {
    for (let i = 0; i < 4; i++) {
      await resetVenue(w.venue, w.pick.id);
      await prisma.sport.update({ where: { id: w.pick.id }, data: { isActive: true } });
      const id = await idOf();
      const change =
        i % 2 === 0
          ? prisma.venue.update({
              where: { id: w.venue.id },
              data: { openTime: "07:00", closeTime: "22:00" },
            })
          : prisma.sport.update({ where: { id: w.pick.id }, data: { isActive: false } });
      const [conf] = await Promise.all([confirmReq(w.QL.cookie, { previewId: id }), change]);
      expect([200, 409], JSON.stringify(conf.body)).toContain(conf.status);
      const courts = await san3Count();
      expect(courts).toBe(conf.status === 200 ? 1 : 0);
      if (conf.status === 409) {
        expect(await prisma.priceRule.count({ where: { court: { venueId: w.venue.id } } })).toBe(
          35,
        );
      }
    }
    await prisma.sport.update({ where: { id: w.pick.id }, data: { isActive: true } });
    expect(getDeadlockRetryCount()).toBe(0);
  });

  it("TC-I09: hai quản lý confirm hai cụm khác nhau song song → cả hai 200", async () => {
    const other = await w.newVenue();
    const fileFor = (name: string) =>
      makeFile({ courts: [courtRow("Sân 3", name)], prices: priceRows("Sân 3", TWO) });
    const a = await idOf(fileFor(w.pick.name), w.QL.cookie, w.venue.id);
    const b = await idOf(fileFor(w.pick.name), w.QL2.cookie, other.id);
    const t0 = performance.now();
    const [ra, rb] = await Promise.all([
      confirmReq(w.QL.cookie, { previewId: a }),
      confirmReq(w.QL2.cookie, { previewId: b }),
    ]);
    expect([ra.status, rb.status]).toEqual([200, 200]);
    expect(performance.now() - t0).toBeLessThan(3000);
    expect(getDeadlockRetryCount()).toBe(0);
  });
});
