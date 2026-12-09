import { deleteBookings } from "../../../test/bookingCleanup";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "../../generated/prisma/client";
import { BookingStatus, CancelActor } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import {
  addDaysToDateString,
  diffMinutes,
  toVietnamParts,
  vietnamDateString,
  vietnamDayStartUtc,
} from "../../utils/time";
import { occupancyRange } from "../admin-dashboard/dashboard.periods";
import { getDash } from "../../../test/dashboardFixtures";
import { mkB, mkSeries } from "../../../test/adminBookingFixtures";
import { createCustomer } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import {
  type ExportWorld,
  D1,
  D31,
  NOW_EXPORT,
  bookingRow,
  exportApp,
  exportWorld,
  getExport,
  insertBookings,
  spreadBookings,
  startOf,
} from "../../../test/exportFixtures";
import { cleanupVenueData, createCourt, createVenue, uid } from "../../../test/venueFixtures";
import { loadWorkbook, sheetRows } from "../../../test/xlsx";
import { getList } from "../../../test/adminBookingFixtures";
import { exportLock } from "./exports.lock";

// excel-export TC-F01..F21 (Int): số liệu của file khớp trang Tổng quan và danh sách đơn. Quản lý
// thường (không phải demo). "Bây giờ" = Thứ Bảy 05/12/2026 10:00 giờ VN.

let w: ExportWorld;
let KB: Awaited<ReturnType<typeof createCustomer>>;

const REVENUE = [BookingStatus.CONFIRMED, BookingStatus.CHECKED_IN];
const HOLDING = [BookingStatus.PENDING, BookingStatus.CONFIRMED, BookingStatus.CHECKED_IN];

type Sheets = {
  info: unknown[][];
  daily: unknown[][];
  venues: unknown[][];
  sports: unknown[][];
  occupancy: unknown[][];
  list: unknown[][];
};
const read = async (
  cookie: string,
  query: Record<string, unknown>,
  target?: Parameters<typeof getExport>[2],
) => {
  const res = await getExport(cookie, query, target);
  expect(res.status, JSON.stringify(res.body).slice(0, 300)).toBe(200);
  const wb = await loadWorkbook(res.body);
  const sheets: Sheets = {
    info: sheetRows(wb, "Thông tin"),
    daily: sheetRows(wb, "Doanh thu theo ngày"),
    venues: sheetRows(wb, "Doanh thu theo cụm"),
    sports: sheetRows(wb, "Doanh thu theo môn"),
    occupancy: sheetRows(wb, "Lấp đầy theo khung giờ"),
    list: sheetRows(wb, "Danh sách đơn"),
  };
  return { res, wb, ...sheets };
};
const last = <T>(rows: T[]): T => rows[rows.length - 1] as T;
const dataRows = (rows: unknown[][]) => rows.slice(1);
const num = (v: unknown) => Number(v);
const ids = (list: unknown[][]) => dataRows(list).map((r) => Number(r[0]));

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await exportWorld();
  KB = await createCustomer({ name: "Nguyễn Văn Ẩn", phone: "0987654321" });
  const courts = [w.A1.id, w.A2.id, w.A4.id, w.B1.id, w.X1.id, w.A3.id];
  await insertBookings([
    ...spreadBookings(w.KA.user.id, courts, "2026-12-01", 10, 4),
    // tháng 11 trong cụm A (danh sách có nhiều trang)
    ...spreadBookings(w.KA.user.id, [w.A1.id, w.A2.id, w.A4.id], "2026-11-02", 30, 3),
    // đơn sát biên ngày VN của tháng 12 (TC-F09)
    ...[
      "2026-11-30T16:59:59.000Z",
      "2026-11-30T17:00:00.000Z",
      "2026-12-31T16:59:59.000Z",
      "2026-12-31T17:00:00.000Z",
    ].map((iso, k) => ({
      ...bookingRow({ userId: KB.user.id, courtId: w.A1.id, date: D1, price: 111_000 + k }),
      startAt: new Date(iso),
      endAt: new Date(Date.parse(iso) + 3_600_000),
    })),
    // đơn tới nửa đêm (24:00)
    bookingRow({
      userId: KB.user.id,
      courtId: w.A1.id,
      date: "2026-12-12",
      time: "23:00",
      price: 120_000,
    }),
  ]);
  await mkSeries({
    userId: KB.user.id,
    courtId: w.A2.id,
    date: "2026-12-14",
    start: "18:00",
    weeks: 3,
  });
  // đơn bị Quản lý huỷ (có tên) và bị tài khoản đã xoá huỷ
  for (const [by, date] of [
    [w.QL.user.id, "2026-12-15"],
    [2_000_000_000, "2026-12-16"],
  ] as const) {
    await mkB({
      userId: KB.user.id,
      courtId: w.B1.id,
      startAt: startOf(date, "09:00"),
      status: BookingStatus.CANCELLED,
      cancelledBy: CancelActor.ADMIN,
      cancelledById: by,
      cancelReason: "Sân hỏng lưới",
      price: 99_000,
    });
  }
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW_EXPORT);
});
afterEach(() => {
  vi.useRealTimers();
  exportLock.reset();
});
afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

describe("excel-export TC-F01/F02/F03: tổng khớp trang Tổng quan (AC-02.2)", () => {
  const month = async (query: Record<string, unknown>) => {
    const res = await getDash("revenue", w.QL.cookie, query);
    expect(res.status).toBe(200);
    return (res.body.data.periods as Array<{ key: string; amount: string; count: number }>).find(
      (p) => p.key === "month",
    )!;
  };

  it.each([
    ["mọi cụm", () => ({})],
    ["cụm A", () => ({ venueId: w.A.id })],
    ["cụm ngừng hoạt động X", () => ({ venueId: w.X.id })],
  ])("tháng này, %s: Tổng sheet 2 = sheet 3 = sheet 4 = thẻ Tháng này", async (_name, filter) => {
    const f = filter();
    const m = await month(f);
    const file = await read(w.QL.cookie, { from: D1, to: D31, ...f });
    const totals = [last(file.daily), last(file.venues)].map((r) => [num(r[2]), num(r[3])]);
    const sport = last(file.sports);
    expect(totals[0]).toEqual([m.count, Number(m.amount)]);
    expect(totals[1]).toEqual([m.count, Number(m.amount)]);
    expect([num(sport[1]), num(sport[2])]).toEqual([m.count, Number(m.amount)]);
    expect(m.count).toBeGreaterThan(0);
    if ("venueId" in f) expect(dataRows(file.venues).length).toBe(2); // 1 dòng cụm + Tổng
  });

  it("TC-F03: PENDING / CANCELLED không vào doanh thu nhưng vẫn có trong danh sách", async () => {
    const file = await read(w.QL.cookie, { from: D1, to: D31, venueId: w.A.id });
    const rows = dataRows(file.list);
    const labels = new Set(rows.map((r) => r[12]));
    expect(labels).toEqual(new Set(["Chờ xác nhận", "Đã xác nhận", "Đã nhận sân", "Đã huỷ"]));
    const paid = rows
      .filter((r) => r[12] === "Đã xác nhận" || r[12] === "Đã nhận sân")
      .reduce((a, r) => a + num(r[13]), 0);
    expect(num(last(file.daily)[3])).toBe(paid);
  });
});

describe("excel-export TC-F04: từng ngày khớp oracle độc lập", () => {
  it("tháng 11 cụm A", async () => {
    const from = "2026-11-01";
    const to = "2026-11-30";
    const courts = await prisma.court.findMany({
      where: { venueId: w.A.id },
      select: { id: true },
    });
    const rows = await prisma.booking.findMany({
      where: {
        courtId: { in: courts.map((c) => c.id) },
        status: { in: REVENUE },
        startAt: { gte: vietnamDayStartUtc(from), lt: vietnamDayStartUtc("2026-12-01") },
      },
    });
    const file = await read(w.QL.cookie, { from, to, venueId: w.A.id });
    expect(dataRows(file.daily).length).toBe(31); // 30 ngày + Tổng
    let amount = new Prisma.Decimal(0);
    for (const line of dataRows(file.daily).slice(0, 30)) {
      const day = (line[0] as Date).toISOString().slice(0, 10);
      const mine = rows.filter((r) => vietnamDateString(r.startAt) === day);
      expect(num(line[2]), day).toBe(mine.length);
      expect(num(line[3]), day).toBe(mine.reduce((a, r) => a + Number(r.totalPrice), 0));
      amount = amount.plus(mine.reduce((a, r) => a.plus(r.totalPrice), new Prisma.Decimal(0)));
    }
    expect(num(last(file.daily)[3])).toBe(Number(amount.toFixed(0)));
  });
});

describe("excel-export TC-F05/F06/F08: lấp đầy khớp trang Tổng quan", () => {
  const compare = async (range: 7 | 30, venueId?: number) => {
    const { from, to } = occupancyRange(vietnamDateString(new Date()), range);
    const dash = await getDash("occupancy", w.QL.cookie, {
      range,
      ...(venueId ? { venueId } : {}),
    });
    const body = dash.body.data as {
      hours: Array<{
        label: string;
        bookedMinutes: number;
        capacityMinutes: number;
        rate: number | null;
      }>;
      total: { rate: number | null; bookedMinutes: number; capacityMinutes: number };
    };
    const file = await read(w.QL.cookie, { from, to, ...(venueId ? { venueId } : {}) });
    const lines = dataRows(file.occupancy);
    expect(lines.length).toBe(body.hours.length + 1);
    body.hours.forEach((h, i) => {
      const line = lines[i]!;
      expect(line[0]).toBe(h.label);
      if (h.rate === null) expect(line.slice(1)).toEqual(["Đóng cửa", "Đóng cửa", "Đóng cửa"]);
      else
        expect([num(line[1]), num(line[2]), num(line[3])]).toEqual([
          h.bookedMinutes,
          h.capacityMinutes,
          h.rate,
        ]);
    });
    const avg = last(lines);
    expect(avg[0]).toBe("Trung bình");
    expect(avg[3]).toBe(body.total.rate);
    return { from, to };
  };

  it("7 ngày: mọi cụm và cụm A", async () => {
    expect(await compare(7)).toEqual({ from: "2026-11-29", to: "2026-12-05" });
    await compare(7, w.A.id);
  });
  it("30 ngày", async () => {
    expect(await compare(30)).toEqual({ from: "2026-11-06", to: "2026-12-05" });
  });

  it("TC-F08: 23:59:59 và 00:00 giờ VN – khoảng dịch cùng nhau, vẫn khớp", async () => {
    vi.setSystemTime(new Date("2026-12-05T16:59:59.000Z"));
    expect(await compare(7)).toEqual({ from: "2026-11-29", to: "2026-12-05" });
    vi.setSystemTime(new Date("2026-12-05T17:00:00.000Z"));
    expect(await compare(7)).toEqual({ from: "2026-11-30", to: "2026-12-06" });
  });
});

describe("excel-export TC-F07: lấp đầy khớp oracle tính tay (cụm A, 7 ngày)", () => {
  it("phút đã đặt, sức chứa, tỷ lệ từng khung", async () => {
    const from = "2026-11-29";
    const to = "2026-12-05";
    const active = await prisma.court.findMany({
      where: { venueId: w.A.id, isActive: true },
      select: { id: true },
    });
    const orders = await prisma.booking.findMany({
      where: {
        courtId: { in: active.map((c) => c.id) },
        status: { in: HOLDING },
        startAt: {
          gte: vietnamDayStartUtc(from),
          lt: vietnamDayStartUtc(addDaysToDateString(to, 1)),
        },
      },
    });
    const open = 6 * 60;
    const close = 22 * 60;
    const file = await read(w.QL.cookie, { from, to, venueId: w.A.id });
    const lines = dataRows(file.occupancy);
    let sumBooked = 0;
    let sumCap = 0;
    for (let h = 6; h < 22; h++) {
      let booked = 0;
      for (const o of orders) {
        const s = toVietnamParts(o.startAt).minuteOfDay;
        const e = s + diffMinutes(o.startAt, o.endAt);
        booked += Math.max(0, Math.min(e, close, 60 * (h + 1)) - Math.max(s, open, 60 * h));
      }
      const cap = 60 * active.length * 7;
      booked = Math.min(booked, cap);
      sumBooked += booked;
      sumCap += cap;
      const line = lines[h - 6]!;
      expect(line[0]).toBe(`${String(h).padStart(2, "0")}:00`);
      expect([num(line[1]), num(line[2]), num(line[3])], `khung ${h}`).toEqual([
        booked,
        cap,
        Math.round((booked * 100) / cap),
      ]);
    }
    expect(last(lines)[3]).toBe(Math.round((sumBooked * 100) / sumCap));
    expect(orders.some((o) => o.status === BookingStatus.PENDING)).toBe(true); // PENDING có tính
    expect(sumBooked).toBeGreaterThan(0);
  });
});

describe("excel-export TC-F10/F11/F12: danh sách khớp từng trang của GET /api/admin/bookings", () => {
  const allPages = async (query: Record<string, unknown>) => {
    const out: number[] = [];
    let total = 0;
    for (let page = 1; page < 50; page++) {
      const res = await getList(w.QL.cookie, { ...query, page });
      expect(res.status).toBe(200);
      total = res.body.meta.total;
      const items = res.body.data as Array<{ id: number }>;
      out.push(...items.map((i) => i.id));
      if (page >= res.body.meta.totalPages) break;
    }
    return { ids: out, total };
  };

  it.each([
    [
      "AC-01.1: tháng 11, cụm A, CONFIRMED, q=an",
      { from: "2026-11-01", to: "2026-11-30", venueId: "A", status: "CONFIRMED", q: "an" },
    ],
    [
      "TC-F11: không status, start_desc",
      { from: "2026-11-01", to: "2026-12-31", venueId: "A", sort: "start_desc" },
    ],
    [
      "TC-F11: có courtId",
      { from: "2026-11-01", to: "2026-12-31", venueId: "A", courtId: "A1", sort: "start_desc" },
    ],
    ["mọi cụm tháng 12", { from: D1, to: D31 }],
  ])("%s", async (_name, raw) => {
    const q: Record<string, unknown> = { ...raw };
    if (q["venueId"] === "A") q["venueId"] = w.A.id;
    if (q["courtId"] === "A1") q["courtId"] = w.A1.id;
    const listed = await allPages(q);
    const file = await read(w.QL.cookie, q);
    expect(ids(file.list)).toEqual(listed.ids);
    expect(listed.ids.length).toBe(listed.total);
    expect(new Set(listed.ids).size).toBe(listed.ids.length);
    expect(String(file.info.find((r) => String(r[0]).startsWith("Số đơn"))?.[1])).toBe(
      `${listed.total} đơn`,
    );
    if (q["sort"] === "start_desc") expect(listed.total).toBeGreaterThan(20); // nhiều hơn 1 trang
  });
});

describe("excel-export TC-F12/F13: đủ dòng, con trỏ lô không mất / lặp", () => {
  let venueId = 0;
  let court = 0;
  beforeAll(async () => {
    const v = await createVenue({ name: `QA Lô ${uid()}` });
    venueId = v.id;
    court = (await createCourt(v.id, w.sport.id, { name: "Sân lô" })).id;
  });

  const seed = async (rows: number[]) => {
    await deleteBookings({ where: { courtId: court } });
    await insertBookings(
      rows.map((k) =>
        bookingRow({
          userId: w.KA.user.id,
          courtId: court,
          date: addDaysToDateString(D1, k % 20),
          time: "09:00",
          price: 100_000 + k,
        }),
      ),
    );
  };

  it.each([20, 21, 45])("TC-F12: đúng %i đơn → đủ %i dòng, không trùng id", async (n) => {
    await seed(Array.from({ length: n }, (_, k) => k));
    const file = await read(w.QL.cookie, { from: D1, to: D31, venueId });
    expect(dataRows(file.list)).toHaveLength(n);
    expect(new Set(ids(file.list)).size).toBe(n);
  });

  it("TC-F13: 10 đơn CÙNG start_at, batchSize=3, cả hai chiều", async () => {
    await deleteBookings({ where: { courtId: court } });
    await insertBookings(
      Array.from({ length: 10 }, () =>
        bookingRow({ userId: w.KA.user.id, courtId: court, date: D1, time: "09:00" }),
      ),
    );
    for (const sort of ["start_asc", "start_desc"]) {
      const file = await read(
        w.QL.cookie,
        { from: D1, to: D31, venueId, sort },
        exportApp({ batchSize: 3 }),
      );
      const got = ids(file.list);
      expect(got).toHaveLength(10);
      expect(new Set(got).size).toBe(10);
      const sorted = [...got].sort((a, b) => (sort === "start_asc" ? a - b : b - a));
      expect(got).toEqual(sorted);
    }
  });

  it("TC-F13: 2.001 đơn với batchSize mặc định 1.000 (3 lô)", async () => {
    await deleteBookings({ where: { courtId: court } });
    await insertBookings(
      Array.from({ length: 2001 }, (_, k) =>
        bookingRow({
          userId: w.KA.user.id,
          courtId: court,
          date: addDaysToDateString(D1, k % 30),
          time: `${String(6 + (k % 12)).padStart(2, "0")}:00`,
        }),
      ),
    );
    const count = await prisma.booking.count({ where: { courtId: court } });
    const file = await read(w.QL.cookie, { from: D1, to: D31, venueId });
    expect(count).toBe(2001);
    expect(dataRows(file.list)).toHaveLength(2001);
    expect(new Set(ids(file.list)).size).toBe(2001);
    await deleteBookings({ where: { courtId: court } });
  });
});

describe("excel-export TC-F14/F15: bộ lọc không áp cho sheet tổng hợp; nhất quán nội bộ", () => {
  it("status / q / courtId chỉ đổi sheet Danh sách đơn", async () => {
    const base = await read(w.QL.cookie, { from: D1, to: D31, venueId: w.A.id });
    const narrowed = await read(w.QL.cookie, {
      from: D1,
      to: D31,
      venueId: w.A.id,
      status: "CANCELLED",
      q: "zzzz-khong-co",
      courtId: w.A1.id,
    });
    for (const key of ["daily", "venues", "sports", "occupancy"] as const) {
      expect(narrowed[key], key).toEqual(base[key]);
    }
    expect(dataRows(narrowed.list)).toHaveLength(0);
    expect(dataRows(base.list).length).toBeGreaterThan(0);
  });

  it("TC-F15: số đơn ở Thông tin = số dòng; Tổng sheet 2 = tổng Thành tiền đơn đã xác nhận / nhận sân", async () => {
    const f = await read(w.QL.cookie, { from: D1, to: D31, venueId: w.A.id });
    const count = String(f.info.find((r) => String(r[0]).startsWith("Số đơn"))?.[1]);
    expect(count).toBe(`${dataRows(f.list).length} đơn`);
    const paid = dataRows(f.list)
      .filter((r) => r[12] === "Đã xác nhận" || r[12] === "Đã nhận sân")
      .reduce((a, r) => a + num(r[13]), 0);
    expect(num(last(f.daily)[3])).toBe(paid);
  });
});

describe("excel-export TC-F09: đơn sát biên ngày VN", () => {
  it("01/12 00:00 và 31/12 23:59:59 vào; 30/11 23:59:59 và 01/01 00:00 ra", async () => {
    const file = await read(w.QL.cookie, { from: D1, to: D31, venueId: w.A.id });
    const prices = dataRows(file.list).map((r) => num(r[13]));
    expect(prices).toContain(111_001); // 2026-11-30T17:00:00Z = 01/12 00:00 VN
    expect(prices).toContain(111_002); // 31/12 23:59:59
    expect(prices).not.toContain(111_000);
    expect(prices).not.toContain(111_003);
    const m = (await getDash("revenue", w.QL.cookie, { venueId: w.A.id })).body.data.periods.find(
      (p: { key: string }) => p.key === "month",
    );
    expect(num(last(file.daily)[2])).toBe(m.count);
  });
});

describe("excel-export TC-F16/F17: snapshot – đơn đổi trong lúc xuất không làm lệch file, không khoá", () => {
  it("đơn mới / huỷ / check-in sau byte đầu: file vẫn nhất quán, ghi không chờ", async () => {
    const v = await createVenue({ name: `QA Snap ${uid()}` });
    const court = (await createCourt(v.id, w.sport.id, { name: "Sân S" })).id;
    const rows = Array.from({ length: 12 }, (_, k) =>
      bookingRow({
        userId: w.KA.user.id,
        courtId: court,
        date: addDaysToDateString(D1, k),
        time: "10:00",
        price: 100_000,
      }),
    );
    await insertBookings(rows);
    const first = await prisma.booking.findFirstOrThrow({
      where: { courtId: court },
      orderBy: { startAt: "asc" },
    });
    const durations: number[] = [];
    const app = exportApp({
      batchSize: 4,
      hooks: {
        beforeBatch: async (i) => {
          if (i !== 1) return;
          const t0 = performance.now();
          await prisma.booking.create({
            data: {
              ...bookingRow({
                userId: w.KA.user.id,
                courtId: court,
                date: "2026-12-20",
                price: 777_000,
              }),
            },
          });
          await prisma.booking.update({
            where: { id: first.id },
            data: {
              status: BookingStatus.CANCELLED,
              cancelledAt: new Date(),
              cancelledBy: CancelActor.CUSTOMER,
            },
          });
          await prisma.booking.updateMany({
            where: { courtId: court, startAt: { gt: new Date("2026-12-08T00:00:00Z") } },
            data: { status: BookingStatus.CHECKED_IN },
          });
          durations.push(performance.now() - t0);
        },
      },
    });
    const file = await read(w.QL.cookie, { from: D1, to: D31, venueId: v.id }, app);
    expect(durations).toHaveLength(1);
    expect(durations[0]).toBeLessThan(1000); // TC-F17: không chờ khoá
    // snapshot: 12 đơn lúc đếm, đơn mới (777.000) không có; đơn đã huỷ vẫn đang CONFIRMED trong file
    expect(dataRows(file.list)).toHaveLength(12);
    expect(dataRows(file.list).map((r) => num(r[13]))).not.toContain(777_000);
    expect(new Set(dataRows(file.list).map((r) => r[12]))).toEqual(new Set(["Đã xác nhận"]));
    expect(num(last(file.daily)[2])).toBe(12);
    expect(num(last(file.daily)[3])).toBe(1_200_000);
    expect(num(last(file.venues)[3])).toBe(1_200_000);
    // lần xuất sau thấy dữ liệu mới
    const after = await read(w.QL.cookie, { from: D1, to: D31, venueId: v.id });
    expect(dataRows(after.list)).toHaveLength(13);
  });
});

describe("excel-export TC-F18: tiền không qua Float", () => {
  it("999.999.999.999 và 20 đơn 999.999.999: tổng đúng từng chữ số", async () => {
    const v = await createVenue({ name: `QA Tiền ${uid()}` });
    const court = (await createCourt(v.id, w.sport.id, { name: "Sân T" })).id;
    await insertBookings([
      bookingRow({
        userId: w.KA.user.id,
        courtId: court,
        date: D1,
        time: "06:00",
        price: 999_999_999_999,
      }),
      ...Array.from({ length: 20 }, (_, k) =>
        bookingRow({
          userId: w.KA.user.id,
          courtId: court,
          date: addDaysToDateString(D1, 1 + k),
          time: "07:00",
          price: 999_999_999,
        }),
      ),
    ]);
    const expected = BigInt(999_999_999_999) + BigInt(999_999_999) * 20n;
    const file = await read(w.QL.cookie, { from: D1, to: D31, venueId: v.id });
    for (const total of [last(file.daily)[3], last(file.venues)[3], last(file.sports)[2]]) {
      expect(BigInt(num(total))).toBe(expected);
    }
    expect(num(last(file.daily)[3])).toBe(Number(expected));
    expect(dataRows(file.list).map((r) => num(r[13]))).toContain(999_999_999_999);
  });
});

describe("excel-export TC-F21: máy chủ chạy ở múi giờ khác (DST của Mỹ)", () => {
  it("tháng 3/2026 với TZ=America/New_York: đủ 31 ngày, từng ngày khớp oracle", async () => {
    const v = await createVenue({ name: `QA Tz ${uid()}` });
    const court = (await createCourt(v.id, w.sport.id, { name: "Sân Z" })).id;
    await insertBookings(
      [6, 7, 8, 9, 10].flatMap((d) =>
        [0, 23].map((h) =>
          bookingRow({
            userId: w.KA.user.id,
            courtId: court,
            date: `2026-03-${String(d).padStart(2, "0")}`,
            time: `${String(h).padStart(2, "0")}:00`,
            price: 100_000 + d,
          }),
        ),
      ),
    );
    const original = process.env["TZ"];
    process.env["TZ"] = "America/New_York";
    try {
      const file = await read(w.QL.cookie, { from: "2026-03-01", to: "2026-03-31", venueId: v.id });
      expect(dataRows(file.daily)).toHaveLength(32);
      const days = dataRows(file.daily)
        .slice(0, 31)
        .map((r) => (r[0] as Date).toISOString().slice(0, 10));
      expect(new Set(days).size).toBe(31);
      for (const line of dataRows(file.daily).slice(0, 31)) {
        const day = (line[0] as Date).toISOString().slice(0, 10);
        const d = Number(day.slice(8));
        const inWindow = d >= 6 && d <= 10;
        expect([num(line[2]), num(line[3])], day).toEqual(
          inWindow ? [2, 2 * (100_000 + d)] : [0, 0],
        );
      }
    } finally {
      if (original === undefined) delete process.env["TZ"];
      else process.env["TZ"] = original;
    }
  });
});
