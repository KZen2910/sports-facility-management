import cookieParser from "cookie-parser";
import express from "express";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Role } from "../../generated/prisma/enums";
import { captureLogs } from "../../lib/logger";
import { prisma } from "../../lib/prisma";
import { errorHandler, notFoundHandler } from "../../middlewares/errorHandler";
import { createCustomer } from "../../../test/bookingFixtures";
import {
  dashboardWorld,
  type DashboardWorld,
  wipeVenueBookings,
} from "../../../test/dashboardFixtures";
import { ensureTestDatabase } from "../../../test/db";
import {
  NOW_A,
  analyticsExportApp,
  getAnalytics,
  getAnalyticsFile,
  mkExpense,
  wipeExpenses,
} from "../../../test/analyticsFixtures";
import {
  bookingRow,
  getExport,
  insertBookings,
  listen,
  makeGate,
  rawGet,
  sleep,
  spreadBookings,
  waitFor,
} from "../../../test/exportFixtures";
import { loadWorkbook, sheetRows, unzipParts } from "../../../test/xlsx";
import { cleanupVenueData, cookieFor } from "../../../test/venueFixtures";
import { createExportLock } from "../admin-exports/exports.lock";
import { createExportLimiter } from "../admin-exports/exports.rateLimit";
import { createAdminExportRouter } from "../admin-exports/exports.routes";
import { createAdminAnalyticsRouter } from "./analytics.routes";

// admin-analytics TC-1134, TC-1205..TC-1212 (A6 xuất Excel: 4 sheet, snapshot, giới hạn dùng chung)

const { DEMO_ADMIN } = vi.hoisted(() => ({
  DEMO_ADMIN: `test-demo-admin-${Math.random().toString(36).slice(2, 10)}@test.local`,
}));
vi.mock("../../config/env", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../config/env")>();
  return { ...original, env: { ...original.env, DEMO_READONLY_EMAILS: [DEMO_ADMIN] } };
});

let w: DashboardWorld;
let ql: string;
let ids: number[];
const Q = () => ({ from: "2026-11-01", to: "2026-11-30", group: "week", venueId: w.A.id });

const load = async (q: Record<string, unknown>, cookie = ql) => {
  const res = await getAnalyticsFile(cookie, q);
  expect(res.status, JSON.stringify((res.body as Buffer).toString?.().slice(0, 200))).toBe(200);
  return { res, wb: await loadWorkbook(res.body as Buffer) };
};
const num = (v: unknown) => Number(v);

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await dashboardWorld();
  ql = await cookieFor(w.QL.user);
  ids = [w.A.id, w.B.id, w.X.id, w.E.id];
  await prisma.user.update({ where: { id: w.QLD.user.id }, data: { email: DEMO_ADMIN } });
});
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW_A);
  await wipeVenueBookings(ids);
  await wipeExpenses(ids);
  return () => vi.useRealTimers();
});
afterEach(() => vi.useRealTimers());
afterAll(async () => {
  try {
    await wipeExpenses(ids);
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

const seedNovember = async () => {
  await insertBookings(spreadBookings(w.KA.user.id, [w.A1.id, w.A2.id], "2026-11-01", 30, 3));
  const u = w.QL.user.id;
  await mkExpense({
    venueId: w.A.id,
    month: "2026-11",
    category: "RENT",
    amount: 15_000_000,
    userId: u,
  });
  await mkExpense({
    venueId: w.A.id,
    month: "2026-11",
    category: "ELECTRICITY",
    amount: 4_500_001,
    userId: u,
    note: '=HYPERLINK("http://x")',
  });
  await mkExpense({
    venueId: w.A.id,
    month: "2026-10",
    category: "WATER",
    amount: 100_000,
    userId: u,
  });
  await mkExpense({
    venueId: w.B.id,
    month: "2026-11",
    category: "WATER",
    amount: 777_000,
    userId: u,
  });
};

describe("TC-1205: 4 sheet theo thứ tự, tên file", () => {
  it("có venueId → slug cụm; không lọc → tat-ca", async () => {
    const { res, wb } = await load(Q());
    expect(wb.worksheets.map((s) => s.name)).toEqual([
      "Thông tin",
      "Chỉ số",
      "Theo thời gian",
      "Chi phí",
    ]);
    expect(res.headers["content-disposition"]).toContain(
      `thong-ke_${w.A.slug}_2026-11-01_2026-11-30.xlsx`,
    );
    expect(res.headers["cache-control"]).toContain("no-store");
    const all = await getAnalyticsFile(ql, { from: "2026-11-01", to: "2026-11-30" });
    expect(all.headers["content-disposition"]).toContain(
      "thong-ke_tat-ca_2026-11-01_2026-11-30.xlsx",
    );
  });
});

describe("TC-1206: số trong file khớp A1 / A2, không công thức", () => {
  it("Chỉ số, Theo thời gian (kể cả Tổng), Chi phí, kiểu ô", async () => {
    await seedNovember();
    const q = Q();
    const { res, wb } = await load(q);
    const a1 = (await getAnalytics("summary", ql, q)).body.data;
    const a2 = (await getAnalytics("timeseries", ql, { ...q, compare: "0" })).body.data;

    const metrics = sheetRows(wb, "Chỉ số");
    const by = (label: string) => metrics.find((r) => r[0] === label) ?? [];
    expect(by("Doanh thu").slice(1, 3).map(num)).toEqual([
      num(a1.revenue.value),
      num(a1.revenue.previous),
    ]);
    expect(by("Số đơn")[1]).toBe(a1.bookings.value);
    expect(by("Chi phí")[1]).toBe(num(a1.cost.value));
    expect(by("Lợi nhuận")[1]).toBe(num(a1.profit.value));
    expect(by("Biên lợi nhuận (%)")[1]).toBe(a1.margin.rate);

    const time = sheetRows(wb, "Theo thời gian");
    expect(time).toHaveLength(a2.points.length + 2); // tiêu đề + điểm + Tổng
    const total = time.at(-1) ?? [];
    expect(total[0]).toBe("Tổng");
    expect(total.slice(1).map(num)).toEqual([
      a2.totals.count,
      Math.round(a2.totals.minutes / 6) / 10,
      num(a2.totals.revenue),
      num(a2.totals.cost),
      num(a2.totals.profit),
    ]);
    a2.points.forEach((p: { count: number; revenue: string; cost: string }, i: number) => {
      expect(time[i + 1]?.[1]).toBe(p.count);
      expect(time[i + 1]?.[3]).toBe(num(p.revenue));
      expect(time[i + 1]?.[4]).toBe(num(p.cost));
    });

    // Chi phí: khoản của các tháng giao với kỳ (tháng 11), đúng cụm đang lọc
    const expenses = sheetRows(wb, "Chi phí");
    expect(expenses).toHaveLength(3); // tiêu đề + 2 khoản của cụm A tháng 11
    expect(
      expenses
        .slice(1)
        .map((r) => r[3])
        .sort(),
    ).toEqual([15_000_000, 4_500_001]);

    // Không công thức, tiền / ngày là ô số / ô ngày
    const parts = await unzipParts(res.body as Buffer);
    for (const [name, xml] of Object.entries(parts)) {
      if (name.startsWith("xl/worksheets/")) expect(xml).not.toMatch(/<f[ >]/);
    }
    const ws = wb.getWorksheet("Chi phí");
    expect(typeof ws?.getRow(2).getCell(4).value).toBe("number");
    expect(ws?.getRow(2).getCell(1).value).toBeInstanceOf(Date);
    const info = JSON.stringify(sheetRows(wb, "Thông tin"));
    expect(info).toMatch(/Xuất lúc 14\/12\/2026 10:00 \(giờ Việt Nam\)/);
    expect(info).toContain("Chưa nhập chi phí");
  });
});

describe("N7: sheet Chỉ số có Tỷ lệ lấp đầy; sheet Theo thời gian ghi ô ngày khi xem theo Ngày", () => {
  it("Tỷ lệ lấp đầy (kỳ này / kỳ trước / chênh lệch) bằng A4 cùng bộ lọc (AC-01.3, AC-06.1)", async () => {
    await seedNovember();
    const q = Q();
    const { wb } = await load(q);
    const a4 = (await getAnalytics("occupancy", ql, q)).body.data;
    expect(a4.rate).not.toBeNull();
    const row = sheetRows(wb, "Chỉ số").find((r) => r[0] === "Tỷ lệ lấp đầy (%)");
    expect(row?.slice(1)).toEqual([a4.rate, a4.previousRate, a4.diffPoints]);
    const labels = sheetRows(wb, "Chỉ số").map((r) => r[0]);
    expect(labels.indexOf("Tỷ lệ lấp đầy (%)")).toBe(labels.indexOf("Tỷ lệ huỷ (%)") - 1);
  });

  it("lọc môn không có sân con khớp → hàng lấp đầy để trống (không ghi 0)", async () => {
    const { wb } = await load({ from: "2026-11-01", to: "2026-11-30", sportId: w.sport.id });
    const a4 = (
      await getAnalytics("occupancy", ql, {
        from: "2026-11-01",
        to: "2026-11-30",
        sportId: w.sport.id,
      })
    ).body.data;
    const row = sheetRows(wb, "Chỉ số").find((r) => r[0] === "Tỷ lệ lấp đầy (%)");
    expect(row?.slice(1)).toEqual([a4.rate, a4.previousRate, a4.diffPoints]);
  });

  it("group=day: cột Kỳ là ô NGÀY (Date, nửa đêm UTC); group=week: ô chữ", async () => {
    await seedNovember();
    const day = await load({ from: "2026-11-01", to: "2026-11-07", group: "day", venueId: w.A.id });
    const ws = day.wb.getWorksheet("Theo thời gian");
    for (let r = 2; r <= 8; r++) {
      const v = ws?.getRow(r).getCell(1).value;
      expect(v, `dòng ${r}`).toBeInstanceOf(Date);
      expect((v as Date).toISOString()).toBe(`2026-11-0${r - 1}T00:00:00.000Z`);
    }
    const week = await load(Q());
    expect(typeof sheetRows(week.wb, "Theo thời gian")[1]?.[0]).toBe("string");
  });
});

describe("TC-1207: ghi chú bắt đầu bằng = hiện nguyên văn", () => {
  it("ô chữ inlineStr, không thành công thức", async () => {
    await seedNovember();
    const { res, wb } = await load(Q());
    const note = sheetRows(wb, "Chi phí")
      .slice(1)
      .map((r) => r[4])
      .find((v) => typeof v === "string" && v.startsWith("="));
    expect(note).toBe('=HYPERLINK("http://x")');
    const parts = await unzipParts(res.body as Buffer);
    const sheet4 = Object.entries(parts).find(([n]) => n.endsWith("sheet4.xml"))?.[1] ?? "";
    expect(sheet4).toContain('t="inlineStr"');
    expect(sheet4).not.toMatch(/<f[ >]/);
  });
});

describe("TC-1208: xuất khi lọc môn", () => {
  it("sheet Chi phí có dòng giải thích; cột Chi phí, Lợi nhuận trống", async () => {
    await seedNovember();
    const { wb } = await load({
      from: "2026-11-01",
      to: "2026-11-30",
      group: "week",
      sportId: w.sport.id,
    });
    expect(sheetRows(wb, "Chi phí")).toEqual([
      ["Tháng", "Cụm sân", "Danh mục", "Số tiền", "Ghi chú"],
      ["Chi phí nhập theo cụm sân nên không tính lợi nhuận theo môn", null, null, null, null],
    ]);
    const time = sheetRows(wb, "Theo thời gian");
    for (const r of time.slice(1)) expect([r[4], r[5]]).toEqual([null, null]);
    const metrics = sheetRows(wb, "Chỉ số");
    expect(metrics.find((r) => r[0] === "Chi phí")?.slice(1)).toEqual([null, null, null]);
  });
});

describe("TC-1134: tham số lạ → 400 (strict)", () => {
  it("A6 từ chối tham số lạ bằng JSON", async () => {
    const res = await getAnalyticsFile(ql, { ...Q(), foo: "1" });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("BAD_REQUEST");
    expect(res.body.error.details[0].message).toBe("Tham số không hỗ trợ khi xuất Excel");
  });
});

describe("TC-1210: mọi lỗi trả JSON, không có byte của file", () => {
  it("400, 404, 403, 401; không có sheet danh sách đơn", async () => {
    const cases: [number, string | undefined, Record<string, unknown>][] = [
      [400, ql, { from: "abc", to: "2026-11-30" }],
      [400, ql, { from: "2026-11-01", to: "2026-10-01" }],
      [404, ql, { ...Q(), venueId: 999_999 }],
      [404, ql, { from: "2026-11-01", to: "2026-11-30", sportId: 999_999 }],
      [403, await cookieFor(w.KA.user), Q()],
      [403, await cookieFor(w.NV.user), Q()],
      [401, undefined, Q()],
    ];
    for (const [status, cookie, q] of cases) {
      const res = await getAnalyticsFile(cookie, q);
      expect(res.status).toBe(status);
      expect(Buffer.isBuffer(res.body)).toBe(false);
      expect(String(res.headers["content-type"])).toContain("application/json");
      expect(res.headers["content-disposition"]).toBeUndefined();
    }
    const { wb } = await load(Q());
    expect(wb.worksheets.map((s) => s.name)).not.toContain("Danh sách đơn");
  });
});

describe("TC-1211: snapshot REPEATABLE READ (ADR-0019)", () => {
  it("đơn / khoản chi thêm giữa các câu đọc không làm lệch các sheet", async () => {
    await seedNovember();
    const small = analyticsExportApp({
      hooks: {
        afterSummary: async () => {
          await insertBookings([
            bookingRow({
              userId: w.KA.user.id,
              courtId: w.A1.id,
              date: "2026-11-15",
              time: "05:00",
              price: 7_000_000,
            }),
          ]);
          await mkExpense({
            venueId: w.A.id,
            month: "2026-11",
            amount: 9_000_000,
            userId: w.QL.user.id,
          });
        },
      },
    });
    const res = await getAnalyticsFile(ql, Q(), small);
    expect(res.status).toBe(200);
    const wb = await loadWorkbook(res.body as Buffer);
    const metrics = sheetRows(wb, "Chỉ số");
    const time = sheetRows(wb, "Theo thời gian");
    const total = time.at(-1) ?? [];
    expect(total[3]).toBe(metrics.find((r) => r[0] === "Doanh thu")?.[1]);
    expect(total[2]).toBeDefined();
    expect(total[1]).toBe(metrics.find((r) => r[0] === "Số đơn")?.[1]);
    expect(total[4]).toBe(metrics.find((r) => r[0] === "Chi phí")?.[1]);
    // dữ liệu thêm giữa chừng không có trong file nhưng có trong DB
    const after = (await getAnalytics("summary", ql, Q())).body.data;
    expect(Number(after.revenue.value)).toBe(
      (metrics.find((r) => r[0] === "Doanh thu")?.[1] as number) + 7_000_000,
    );
    const expenses = sheetRows(wb, "Chi phí");
    expect(expenses.some((r) => r[3] === 9_000_000)).toBe(false);
  });
});

describe("TC-1212: Quản lý demo xuất (TQ-3)", () => {
  it("file KHÔNG lọc theo khách seed: khớp A1 / A2 của chính tài khoản demo", async () => {
    await seedNovember();
    const demo = await cookieFor(w.QLD.user);
    const { wb } = await load(Q(), demo);
    const a1 = (await getAnalytics("summary", demo, Q())).body.data;
    expect(sheetRows(wb, "Chỉ số").find((r) => r[0] === "Doanh thu")?.[1]).toBe(
      Number(a1.revenue.value),
    );
    const normal = await load(Q());
    expect(sheetRows(normal.wb, "Chỉ số").find((r) => r[0] === "Doanh thu")?.[1]).toBe(
      Number(a1.revenue.value),
    );
    const text =
      JSON.stringify(sheetRows(wb, "Thông tin")) + JSON.stringify(sheetRows(wb, "Chi phí"));
    expect(text).not.toContain(w.KA.user.email);
    expect(text).not.toContain("0912345678");
  });
});

describe("TC-1209: limiter và khoá dùng CHUNG với /exports/bookings (TQ-4)", () => {
  const both = (
    limiter: ReturnType<typeof createExportLimiter>,
    lock: ReturnType<typeof createExportLock>,
  ) => {
    const small = express();
    small.use(express.json());
    small.use(cookieParser());
    small.use("/api/admin/exports", createAdminExportRouter({ limiter, lock }));
    small.use("/api/admin/analytics", createAdminAnalyticsRouter({ limiter, lock }));
    small.use(notFoundHandler);
    small.use(errorHandler);
    return small;
  };

  it("lượt của hai loại file cộng chung; lượt thứ N+1 → 429 TOO_MANY_REQUESTS", async () => {
    const small = both(createExportLimiter(4), createExportLock());
    const bookings = { from: "2026-11-01", to: "2026-11-30", venueId: w.E.id };
    expect((await getExport(ql, bookings, small)).status).toBe(200);
    expect((await getAnalyticsFile(ql, Q(), small)).status).toBe(200);
    expect((await getExport(ql, bookings, small)).status).toBe(200);
    expect((await getAnalyticsFile(ql, { from: "bad" }, small)).status).toBe(400); // lỗi cũng tiêu lượt
    const limited = await getAnalyticsFile(ql, Q(), small);
    expect(limited.status).toBe(429);
    expect(limited.body.error).toEqual({
      code: "TOO_MANY_REQUESTS",
      message: "Bạn xuất file quá nhiều lần, vui lòng thử lại sau 15 phút",
    });
    const limited2 = await getExport(ql, bookings, small);
    expect(limited2.status).toBe(429);
  });

  it("một file đang tạo (loại nào cũng vậy) → file kia 429 EXPORT_IN_PROGRESS; trần 2 file → 503", async () => {
    const gate = makeGate();
    const lock = createExportLock();
    const limiter = createExportLimiter(1000);
    const held = express();
    held.use(express.json());
    held.use(cookieParser());
    held.use(
      "/api/admin/analytics",
      createAdminAnalyticsRouter({ limiter, lock, hooks: { beforeStart: () => gate.wait() } }),
    );
    held.use(
      "/api/admin/exports",
      createAdminExportRouter({ limiter, lock, hooks: { beforeBatch: () => gate.wait() } }),
    );
    held.use(notFoundHandler);
    held.use(errorHandler);
    const { port, close } = await listen(held);
    const qs = "from=2026-11-01&to=2026-11-30";
    const q2 = await cookieFor(w.QLD.user);
    try {
      const first = rawGet(port, `/api/admin/analytics/export?${qs}&venueId=${w.A.id}`, ql);
      await waitFor(() => lock.size === 1);
      const sameUser = await getExport(
        ql,
        { from: "2026-11-01", to: "2026-11-30", venueId: w.A.id },
        held,
      );
      expect(sameUser.status).toBe(429);
      expect(sameUser.body.error.code).toBe("EXPORT_IN_PROGRESS");
      const second = rawGet(port, `/api/admin/exports/bookings?${qs}&venueId=${w.A.id}`, q2);
      await waitFor(() => lock.size === 2);
      gate.open();
      expect((await first.done).status).toBe(200);
      expect((await second.done).status).toBe(200);
      await waitFor(() => lock.size === 0);
    } finally {
      gate.open();
      await close();
    }
  });

  it("trần 2 file toàn hệ thống: Quản lý thứ ba nhận 503 SERVER_BUSY", async () => {
    const gate = makeGate();
    const lock = createExportLock();
    const limiter = createExportLimiter(1000);
    const small = analyticsExportApp({ limiter, lock, hooks: { beforeStart: () => gate.wait() } });
    const { port, close } = await listen(small);
    const admins = [
      ql,
      await cookieFor(w.QLD.user),
      (await createCustomer({ role: Role.ADMIN })).cookie,
    ];
    try {
      const url = `/api/admin/analytics/export?from=2026-11-01&to=2026-11-30&venueId=${w.A.id}`;
      const a = rawGet(port, url, admins[0] ?? "");
      const b = rawGet(port, url, admins[1] ?? "");
      await waitFor(() => lock.size === 2);
      const third = await getAnalyticsFile(admins[2], Q(), small);
      expect(third.status).toBe(503);
      expect(third.body.error).toEqual({
        code: "SERVER_BUSY",
        message: "Hệ thống đang bận, vui lòng thử lại",
      });
      gate.open();
      expect((await a.done).status).toBe(200);
      expect((await b.done).status).toBe(200);
      await waitFor(() => lock.size === 0);
    } finally {
      gate.open();
      await close();
    }
  });
});

describe("T-5: A6 khi client ngắt giữa chừng, khoá giữ tới khi việc đọc dừng thật sự", () => {
  const url = () => `/api/admin/analytics/export?from=2026-11-01&to=2026-11-30&venueId=${w.A.id}`;

  it("phá socket ở beforeStart: lock.size vẫn 1; mở hook rồi mới về 0; có log CLIENT_CLOSED", async () => {
    const gate = makeGate();
    const lock = createExportLock();
    const limiter = createExportLimiter(1000);
    let reached = false;
    const small = analyticsExportApp({
      limiter,
      lock,
      hooks: {
        beforeStart: async () => {
          reached = true;
          await gate.wait();
        },
      },
    });
    const { port, close } = await listen(small);
    const logs = captureLogs();
    try {
      const doomed = rawGet(port, url(), ql);
      await waitFor(() => reached);
      expect(lock.size).toBe(1);
      doomed.req.destroy();
      await doomed.done;
      await sleep(150); // đủ để `close` của response đã chạy
      expect(lock.size).toBe(1); // việc đọc còn đang giữ kết nối → khoá KHÔNG nhả
      // client ngắt sớm rồi gửi tiếp không lách được trần: cùng tài khoản vẫn bị 429
      const again = await getAnalyticsFile(ql, Q(), small);
      expect(again.status).toBe(429);
      expect(again.body.error.code).toBe("EXPORT_IN_PROGRESS");
      gate.open();
      await waitFor(() => lock.size === 0);
      const entry = logs
        .entries()
        .find((e) => e["event"] === "analytics_export" && e["result"] === "CLIENT_CLOSED");
      expect(entry).toMatchObject({ userId: w.QL.user.id, venueId: w.A.id, sportId: null });
      // nhả rồi thì xuất lại được
      expect((await getAnalyticsFile(ql, Q(), small)).status).toBe(200);
      await waitFor(() => lock.size === 0);
    } finally {
      logs.stop();
      gate.open();
      await close();
    }
  });

  it("quá hạn (timeoutMs nhỏ): khoá giữ tới khi hook xong, rồi trả 503 SERVER_BUSY và nhả", async () => {
    const lock = createExportLock();
    const limiter = createExportLimiter(1000);
    const logs = captureLogs();
    const small = analyticsExportApp({
      limiter,
      lock,
      timeoutMs: 40,
      hooks: { beforeStart: () => sleep(200) },
    });
    const { port, close } = await listen(small);
    try {
      const slow = rawGet(port, url(), ql);
      await waitFor(() => lock.size === 1);
      await sleep(100); // đã quá 40 ms nhưng hook còn chạy
      expect(lock.size).toBe(1);
      const res = await slow.done;
      expect(res.status).toBe(503);
      expect(JSON.parse(res.bytes.toString("utf8")).error.code).toBe("SERVER_BUSY");
      await waitFor(() => lock.size === 0);
      expect(
        logs.entries().some((e) => e["event"] === "analytics_export" && e["result"] === "TIMEOUT"),
      ).toBe(true);
    } finally {
      logs.stop();
      await close();
    }
  });
});
