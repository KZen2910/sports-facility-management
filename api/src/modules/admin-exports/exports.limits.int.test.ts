import http from "node:http";
import cookieParser from "cookie-parser";
import express, { type RequestHandler } from "express";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { BookingStatus } from "../../generated/prisma/enums";
import { captureLogs } from "../../lib/logger";
import { prisma } from "../../lib/prisma";
import { createRateLimiter } from "../../middlewares/rateLimit";
import { errorHandler, notFoundHandler } from "../../middlewares/errorHandler";
import { app } from "../../app";
import { bookingBody, postBookingBody } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import {
  type ExportWorld,
  D1,
  D31,
  bookingRow,
  exportApp,
  exportWorld,
  getExport,
  insertBookings,
  listen,
  makeGate,
  queryString,
  rawGet,
  sleep,
  waitFor,
} from "../../../test/exportFixtures";
import {
  cleanupVenueData,
  createCourt,
  createVenue,
  uid,
  vnTime,
} from "../../../test/venueFixtures";
import { createExportLock, exportLock } from "./exports.lock";
import { createExportLimiter } from "./exports.rateLimit";
import { createAdminExportRouter } from "./exports.routes";

// excel-export TC-I01..I11 (Int): giới hạn số dòng, rate limit, khoá, trần toàn hệ thống. Không giả
// Date (limiter của express-rate-limit đo cửa sổ bằng đồng hồ thật).

let w: ExportWorld;
let v5: { id: number };
let v6: { id: number };
const Q = (venueId: number) => ({ from: D1, to: D31, venueId });
const QS = (venueId: number) => queryString({ from: D1, to: D31, venueId });

const venueWithOrders = async (n: number) => {
  const v = await createVenue({ name: `QA Giới hạn ${n} ${uid()}` });
  const c = await createCourt(v.id, w.sport.id, { name: "Sân G" });
  await insertBookings(
    Array.from({ length: n }, (_, k) =>
      bookingRow({
        userId: w.KA.user.id,
        courtId: c.id,
        date: `2026-12-${String(k + 1).padStart(2, "0")}`,
        time: "09:00",
        status: BookingStatus.CONFIRMED,
      }),
    ),
  );
  return { v, court: c.id };
};

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await exportWorld();
  const a = await venueWithOrders(5);
  v5 = a.v;
  const b = await venueWithOrders(6);
  v6 = b.v;
});
afterEach(() => exportLock.reset());
afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

describe("excel-export TC-I01/I02: trần số dòng, kiểm trước byte đầu", () => {
  it("đúng 5 đơn với maxRows=5 → 200; 6 đơn → 422 EXPORT_TOO_LARGE, không byte của file", async () => {
    const calls: string[] = [];
    const small = exportApp({
      maxRows: 5,
      hooks: {
        beforeStart: () => void calls.push("start"),
        beforeBatch: () => void calls.push("batch"),
      },
    });
    const ok = await getExport(w.QL.cookie, Q(v5.id), small);
    expect(ok.status).toBe(200);
    expect(calls).toEqual(["start", "batch"]);

    calls.length = 0;
    const logs = captureLogs();
    const big = await getExport(w.QL.cookie, Q(v6.id), small);
    logs.stop();
    expect(big.status).toBe(422);
    expect(big.body.error).toEqual({
      code: "EXPORT_TOO_LARGE",
      message:
        "Quá nhiều đơn để xuất (tối đa 50.000), vui lòng thu hẹp khoảng ngày hoặc lọc theo cụm",
    });
    expect(Buffer.isBuffer(big.body)).toBe(false);
    expect(big.headers["content-disposition"]).toBeUndefined();
    expect(String(big.headers["content-type"])).toContain("application/json");
    expect(calls).toEqual([]); // chưa tổng hợp, chưa gửi byte, chưa đọc lô
    const entry = logs.entries().find((e) => e["event"] === "excel_export");
    expect(entry).toMatchObject({ result: "TOO_LARGE", rows: 6 });
    expect(exportLock.size).toBe(0);
  });
});

describe("excel-export TC-I04/I05: rate limit theo tài khoản, mọi kết quả đều tiêu lượt", () => {
  it("limit 10: trộn 200 / 400 / 404 / 422, lần 11 → 429 TOO_MANY_REQUESTS", async () => {
    const small = exportApp({ limiter: createExportLimiter(10), maxRows: 0 });
    const hit = (q: Record<string, unknown>) => getExport(w.QL.cookie, q, small);
    const statuses: number[] = [];
    for (const q of [
      Q(w.E.id), // 200: cụm không có đơn
      Q(w.E.id),
      Q(w.E.id),
      {}, // 400
      { from: D1 }, // 400
      Q(2_000_000_000), // 404
      Q(2_000_000_000),
      Q(v5.id), // 422 (maxRows 0)
      Q(v6.id), // 422
      Q(w.E.id),
    ]) {
      statuses.push((await hit(q)).status);
    }
    expect(statuses).toEqual([200, 200, 200, 400, 400, 404, 404, 422, 422, 200]);
    const limited = await hit(Q(w.E.id));
    expect(limited.status).toBe(429);
    expect(limited.body.error).toEqual({
      code: "TOO_MANY_REQUESTS",
      message: "Bạn xuất file quá nhiều lần, vui lòng thử lại sau 15 phút",
    });
    expect(limited.headers["cache-control"]).toBe("no-store");
    // Quản lý khác không bị ảnh hưởng
    expect((await getExport(w.QL2.cookie, Q(w.E.id), small)).status).toBe(200);
  });

  it("TC-I05: hết cửa sổ thì xuất lại được; tài khoản khác không bị ảnh hưởng", async () => {
    const small = exportApp({ limiter: createExportLimiter(2, 300) });
    for (let k = 0; k < 2; k++)
      expect((await getExport(w.QL.cookie, Q(w.E.id), small)).status).toBe(200);
    expect((await getExport(w.QL.cookie, Q(w.E.id), small)).status).toBe(429);
    expect((await getExport(w.QL2.cookie, Q(w.E.id), small)).status).toBe(200);
    // cửa sổ 300 ms; chờ gấp đôi (CI chậm) rồi thử lại tới khi limiter nhả
    await sleep(600);
    expect((await getExport(w.QL.cookie, Q(w.E.id), small)).status).toBe(200);
  });

  it("TC-I11: nằm dưới limiter chung của IP", async () => {
    const shared = express();
    shared.use(express.json());
    shared.use(cookieParser());
    shared.use("/api", createRateLimiter({ windowMs: 15 * 60_000, limit: 3, message: "chung" }));
    shared.use("/api/admin/exports", createAdminExportRouter());
    shared.use(notFoundHandler);
    shared.use(errorHandler);
    const codes: number[] = [];
    for (let k = 0; k < 4; k++)
      codes.push((await getExport(w.QL.cookie, Q(w.E.id), shared)).status);
    expect(codes).toEqual([200, 200, 200, 429]);
  });
});

describe("excel-export TC-I06/I07/I08: 1 file đang tạo / tài khoản", () => {
  it("TC-I06: file đang tạo → request thứ hai 429 EXPORT_IN_PROGRESS; xong hoặc bị huỷ thì xuất lại được", async () => {
    const gate = makeGate();
    const lock = createExportLock();
    const held = exportApp({ lock, hooks: { beforeBatch: () => gate.wait() } });
    const { port, close } = await listen(held);
    try {
      const first = rawGet(port, `/api/admin/exports/bookings${QS(v5.id)}`, w.QL.cookie);
      await first.response;
      expect(lock.size).toBe(1);
      // tab khác: cùng tài khoản, phiên (cookie) khác
      const second = await getExport(w.QL.cookie, Q(v5.id), held);
      expect(second.status).toBe(429);
      expect(second.body.error).toEqual({
        code: "EXPORT_IN_PROGRESS",
        message: "Đang tạo một file khác, vui lòng chờ xong",
      });
      gate.open();
      expect((await first.done).status).toBe(200);
      await waitFor(() => lock.size === 0);
      expect((await getExport(w.QL.cookie, Q(v5.id), held)).status).toBe(200);

      // bị huỷ giữa chừng: khoá GIỮ tới khi việc xuất thật sự dừng (handler còn đang chờ ở hook,
      // transaction chưa trả kết nối), rồi mới nhả
      const gate2 = makeGate();
      const held2 = exportApp({ lock, hooks: { beforeBatch: () => gate2.wait() } });
      const s2 = await listen(held2);
      const third = rawGet(s2.port, `/api/admin/exports/bookings${QS(v5.id)}`, w.QL.cookie);
      await third.response;
      expect(lock.size).toBe(1);
      third.req.destroy();
      await third.done;
      await sleep(100); // đủ để `close` của response đã chạy
      expect(lock.size).toBe(1);
      expect((await getExport(w.QL.cookie, Q(v5.id), held2)).status).toBe(429);
      gate2.open();
      await waitFor(() => lock.size === 0);
      await s2.close();
      expect((await getExport(w.QL.cookie, Q(v5.id), held)).status).toBe(200);
    } finally {
      gate.open();
      await close();
    }
  });

  it("TC-I06b: client huỷ trong lúc chờ ở middleware chậm (sau requireAuth) → không giữ khoá; request mới vẫn 200", async () => {
    const gate = makeGate();
    const lock = createExportLock();
    let reached = 0;
    // Limiter chạy SAU requireAuth và TRƯỚC khoá: giả chậm để client kịp huỷ ở giữa
    const slowLimiter: RequestHandler = async (_req, _res, next) => {
      reached++;
      await gate.wait();
      next();
    };
    const calls: string[] = [];
    const { port, close } = await listen(
      exportApp({ lock, limiter: slowLimiter, hooks: { beforeStart: () => void calls.push("x") } }),
    );
    try {
      const doomed = rawGet(port, `/api/admin/exports/bookings${QS(v5.id)}`, w.QL.cookie);
      await waitFor(() => reached === 1);
      doomed.req.destroy();
      await doomed.done;
      await sleep(50);
      gate.open();
      await sleep(150); // để middleware khoá chạy với socket đã đóng
      expect(lock.size).toBe(0);
      expect(calls).toEqual([]); // không đụng DB
      const ok = await rawGet(port, `/api/admin/exports/bookings${QS(v5.id)}`, w.QL.cookie).done;
      expect(ok.status).toBe(200);
      await waitFor(() => lock.size === 0);
    } finally {
      gate.open();
      await close();
    }
  });

  it("TC-I07: hai request cùng lúc → đúng một 200, một 429 EXPORT_IN_PROGRESS", async () => {
    const lock = createExportLock();
    const slow = exportApp({ lock, hooks: { beforeStart: () => sleep(200) } });
    const results = await Promise.all([
      getExport(w.QL.cookie, Q(v5.id), slow),
      getExport(w.QL.cookie, Q(v5.id), slow),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 429]);
    expect(results.find((r) => r.status === 429)?.body.error.code).toBe("EXPORT_IN_PROGRESS");
  });

  it("TC-I08: request 400 rồi request hợp lệ trên MỘT kết nối keep-alive → khoá của 400 đã nhả", async () => {
    const lock = createExportLock();
    const { port, close } = await listen(exportApp({ lock }));
    const agent = new http.Agent({ keepAlive: true, maxSockets: 1 });
    try {
      const bad = await rawGet(port, "/api/admin/exports/bookings?from=sai", w.QL.cookie, { agent })
        .done;
      expect(bad.status).toBe(400);
      const good = await rawGet(port, `/api/admin/exports/bookings${QS(v5.id)}`, w.QL.cookie, {
        agent,
      }).done;
      expect(good.status).toBe(200);
      expect(good.broken).toBe(false);
    } finally {
      agent.destroy();
      await close();
    }
  });
});

describe("excel-export TC-I09/I10: trần 2 file toàn hệ thống", () => {
  it("3 Quản lý: hai người giữ stream → người thứ ba 503 SERVER_BUSY; có người xong thì xuất được; đặt sân vẫn chạy", async () => {
    const gate = makeGate();
    const lock = createExportLock();
    const held = exportApp({ lock, hooks: { beforeBatch: () => gate.wait() } });
    const { port, close } = await listen(held);
    try {
      const a = rawGet(port, `/api/admin/exports/bookings${QS(v5.id)}`, w.QL.cookie);
      const b = rawGet(port, `/api/admin/exports/bookings${QS(v5.id)}`, w.QL2.cookie);
      await Promise.all([a.response, b.response]);
      expect(lock.size).toBe(2);
      const third = await getExport(w.QL3.cookie, Q(v5.id), held);
      expect(third.status).toBe(503);
      expect(third.body.error).toEqual({
        code: "SERVER_BUSY",
        message: "Hệ thống đang bận, vui lòng thử lại",
      });

      // TC-I10: pool 10 kết nối vẫn còn cho nghiệp vụ – đặt sân thành công nhanh
      const day = vnTime(2, 9);
      const date = new Date(day.getTime() + 7 * 3_600_000).toISOString().slice(0, 10);
      const booked = await Promise.race([
        postBookingBody(w.KA.cookie, bookingBody(w.B1.id, date, "09:00")).then((r) => ({
          r,
          ms: Date.now(),
        })),
        sleep(3000).then(() => null),
      ]);
      expect(booked?.r.status, JSON.stringify(booked?.r.body)).toBe(201);

      // đo thời gian đặt sân riêng (đã có file đang giữ kết nối)
      const t0 = Date.now();
      const again = await postBookingBody(w.KA.cookie, bookingBody(w.B1.id, date, "11:00"));
      expect(again.status).toBe(201);
      expect(Date.now() - t0).toBeLessThan(1000);

      gate.open();
      expect((await a.done).status).toBe(200);
      expect((await b.done).status).toBe(200);
      await waitFor(() => lock.size === 0);
      expect((await getExport(w.QL3.cookie, Q(v5.id), held)).status).toBe(200);
    } finally {
      gate.open();
      await close();
    }
  });

  it("không bao giờ quá 2 transaction xuất cùng lúc (đếm theo khoá)", async () => {
    const lock = createExportLock();
    let running = 0;
    let peak = 0;
    const counted = exportApp({
      lock,
      hooks: {
        beforeStart: async () => {
          running++;
          peak = Math.max(peak, running);
          await sleep(80);
        },
        beforeFinish: () => void running--,
      },
    });
    const cookies = [w.QL.cookie, w.QL2.cookie, w.QL3.cookie];
    const out = await Promise.all(cookies.map((c) => getExport(c, Q(v5.id), counted)));
    expect(out.filter((r) => r.status === 200).length).toBeGreaterThanOrEqual(2);
    expect(out.filter((r) => r.status === 503).length).toBeLessThanOrEqual(1);
    expect(peak).toBeLessThanOrEqual(2);
    expect(lock.size).toBe(0);
  });
});

describe("excel-export TC-I18: trong lúc xuất, API khác vẫn trả nhanh", () => {
  it("GET /api/health × 20 và GET /api/venues, mỗi lần < 200 ms", async () => {
    const gate = makeGate();
    const lock = createExportLock();
    const held = exportApp({ lock, hooks: { beforeBatch: () => gate.wait() } });
    const { port, close } = await listen(held);
    try {
      const first = rawGet(port, `/api/admin/exports/bookings${QS(v5.id)}`, w.QL.cookie);
      await first.response;
      const paths = [...Array.from({ length: 20 }, () => "/api/health"), "/api/venues"];
      for (const path of paths) {
        const t0 = performance.now();
        const res = await request(app).get(path);
        expect(res.status, path).toBe(200);
        expect(performance.now() - t0, path).toBeLessThan(200);
      }
      gate.open();
      await first.done;
    } finally {
      gate.open();
      await close();
    }
  });
});
