import { appendFileSync } from "node:fs";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app } from "../../app";
import { BookingStatus } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { addDaysToDateString } from "../../utils/time";
import { bookingBody, postBookingBody } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import {
  type ExportWorld,
  bookingRow,
  exportWorld,
  getExport,
  insertBookings,
  listen,
  queryString,
  rawGet,
  waitFor,
} from "../../../test/exportFixtures";
import {
  cleanupVenueData,
  createCourt,
  createVenue,
  uid,
  vnTime,
} from "../../../test/venueFixtures";
import { unzipParts } from "../../../test/xlsx";
import { exportLock } from "./exports.lock";
import type { ExportQuery } from "./exports.schema";
import { DEFAULT_EXPORT_OPTIONS, exportBookings } from "./exports.service";
import { SHEET_NAMES } from "./exports.view";
import type { XlsxSink, XlsxWriter } from "./xlsxWriter";

// excel-export TC-K01..K09 (Hiệu năng). Bản CI: 10.000 đơn. Bản đo đủ: RUN_EXPORT_LOAD=1 (npm run
// test:export-load) thêm 5 lần đo và 50.000 đơn. In số đo: DEBUG_PERF=1.
const LOAD = process.env["RUN_EXPORT_LOAD"] === "1";
// Vitest ẩn console của test đạt: ghi số đo ra file để script test:export-load in lại
const report = (...a: unknown[]) => {
  const out = process.env["EXPORT_PERF_OUT"];
  if (out) appendFileSync(out, `${a.join(" ")}${String.fromCharCode(10)}`);
  else console.error(a.join(" "));
};
const log = (...a: unknown[]) => {
  if (process.env["DEBUG_PERF"]) report(...a);
};

const COURTS = 50;
const FROM = "2026-09-01";
const TO = "2026-11-30"; // 91 ngày
const MB = 1024 * 1024;

// gc() không phụ thuộc cờ --expose-gc của tiến trình: bật cờ V8 lúc chạy rồi lấy hàm gc từ một context mới.
// LƯU Ý: cờ V8 áp cho CẢ worker (mọi test file chạy sau trong cùng worker), không riêng file này; vì vậy
// lượt đo THỜI GIAN (TC-K01) tách riêng, không gọi gc, để không bị chi phí thu gom cưỡng bức làm chậm.
// Lý do (TC-K02): heapUsed thô gồm cả rác chưa thu gom (Vitest, Prisma, buffer của client test) nên đo
// 50–54 MB và dao động theo lần chạy, sát ngưỡng 60 MB. Thu gom trước mốc và ở mỗi lần lấy mẫu thì đo
// đúng phần bộ nhớ SỐNG do việc xuất giữ lại, ổn định giữa các lần chạy.
setFlagsFromString("--expose-gc");
const forceGc = runInNewContext("gc") as () => void;

let w: ExportWorld;
const courtIds: number[] = [];
let venueId = 0;
let inserted = 0;

const fill = async (target: number) => {
  const rows = [];
  for (let k = inserted; k < target; k++) {
    const court = courtIds[k % COURTS] as number;
    const rest = Math.floor(k / COURTS);
    const day = rest % 91;
    const slot = Math.floor(rest / 91);
    rows.push(
      bookingRow({
        userId: w.KA.user.id,
        courtId: court,
        date: addDaysToDateString(FROM, day),
        time: `${String(6 + slot).padStart(2, "0")}:00`,
        status: [BookingStatus.CONFIRMED, BookingStatus.CHECKED_IN, BookingStatus.CANCELLED][
          k % 3
        ] as BookingStatus,
      }),
    );
  }
  await insertBookings(rows);
  inserted = target;
};

const Q = { from: FROM, to: TO, venueId: 0 };
const path = () => `/api/admin/exports/bookings${queryString({ ...Q, venueId })}`;

// Xuất một lần qua HTTP thật: thời gian tới byte đầu, tổng thời gian, đỉnh heap / rss
// `withGc`: chỉ lượt đo bộ nhớ (TC-K02) mới thu gom cưỡng bức; lượt đo thời gian thì không
const measure = async (kind: "heapUsed" | "rss", intervalMs: number, withGc = false) => {
  const { port, close } = await listen(app);
  try {
    // heapUsed: thu gom rồi mới lấy mốc và mỗi mẫu → đo bộ nhớ sống (xem ghi chú ở đầu file)
    const sample = () => {
      if (withGc) forceGc();
      return process.memoryUsage()[kind];
    };
    const base = sample();
    let peak = base;
    const timer = setInterval(() => (peak = Math.max(peak, sample())), intervalMs);
    const t0 = performance.now();
    let first = 0;
    const r = await rawGet(port, path(), w.QL.cookie, {
      onChunk: () => {
        if (!first) first = performance.now() - t0;
      },
    }).done;
    const total = performance.now() - t0;
    clearInterval(timer);
    peak = Math.max(peak, sample());
    return { r, first, total, peakDelta: peak - base };
  } finally {
    await close();
  }
};

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  exportLock.reset();
  w = await exportWorld();
  const v = await createVenue({ name: `QA Perf ${uid()}` });
  venueId = v.id;
  for (let c = 0; c < COURTS; c++)
    courtIds.push((await createCourt(v.id, w.sport.id, { name: `Sân ${c + 1}` })).id);
  await fill(10_000);
}, 120_000);
afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
}, 120_000);

const assertFile = async (bytes: Buffer) => {
  const xml = (await unzipParts(bytes))["xl/worksheets/sheet6.xml"] ?? "";
  expect(xml.match(/<row /g)).toHaveLength(10_001);
  const ids = [...xml.matchAll(/<c r="A\d+"[^>]*><v>(\d+)<\/v>/g)].map((x) => x[1]);
  expect(ids).toHaveLength(10_000);
  expect(new Set(ids).size).toBe(10_000);
};

describe("excel-export TC-K01/K08: 10.000 đơn (CI) – lượt đo thời gian, không gc", () => {
  it("dưới 10 giây, đủ dòng, byte đầu < 5 giây", async () => {
    const m = await measure("heapUsed", 1_000);
    expect(m.r.status).toBe(200);
    expect(m.r.broken).toBe(false);
    log(
      `[perf] K01 10.000 đơn: ${Math.round(m.total)} ms, byte đầu ${Math.round(m.first)} ms, ${Math.round(m.r.bytes.length / 1024)} KB`,
    );
    expect(m.total).toBeLessThan(10_000);
    expect(m.first).toBeLessThan(5_000);
    await assertFile(m.r.bytes);
  }, 60_000);
});

describe("excel-export TC-K02: 10.000 đơn (CI) – lượt đo bộ nhớ, có gc", () => {
  it("bộ nhớ sống tăng < 60 MB", async () => {
    const m = await measure("heapUsed", 100, true);
    expect(m.r.status).toBe(200);
    expect(m.r.broken).toBe(false);
    log(`[perf] K02 heap sống +${Math.round(m.peakDelta / MB)} MB`);
    expect(m.peakDelta).toBeLessThan(60 * MB);
  }, 60_000);
});

// Sink giả: `drained` do test điều khiển (không phụ thuộc kích thước bộ đệm TCP của máy chạy test)
const stallingSink = () => {
  const state = { rows: 0, drainCalls: 0, stalled: true, stalls: [] as Array<() => void> };
  const writer: XlsxWriter = {
    addSheet: (_columns, name) => ({
      addRow: () => {
        if (name === SHEET_NAMES[5]) state.rows++;
      },
      commit: () => {},
    }),
    // Lần đầu (sau 5 sheet tổng hợp) qua ngay; các lần sau (sau mỗi lô) đứng chờ tới khi test nhả
    drained: () => {
      state.drainCalls++;
      if (state.drainCalls === 1 || !state.stalled) return Promise.resolve();
      return new Promise<void>((resolve) => state.stalls.push(resolve));
    },
    finish: () => Promise.resolve(),
    abort: () => {},
  };
  const sink: XlsxSink = { start: () => writer, started: false, abort: () => {} };
  return { sink, state };
};

describe("excel-export TC-I16: đích chưa drain → dừng đọc lô (backpressure)", () => {
  it("đếm lô đứng yên khi chưa drain, chạy tiếp và đủ 10.000 dòng khi drain", async () => {
    const BATCH = 50;
    const TOTAL_BATCHES = 10_000 / BATCH; // 200
    let batches = 0;
    const { sink, state } = stallingSink();
    const run = exportBookings(
      { from: FROM, to: TO, venueId, sort: "start_asc" } as ExportQuery,
      w.QL.user.id,
      new Date(),
      sink,
      new AbortController().signal,
      { ...DEFAULT_EXPORT_OPTIONS, batchSize: BATCH, hooks: { beforeBatch: () => void batches++ } },
    );
    // Lô đầu đã đọc và ghi, rồi đứng chờ drain; vòng lặp bị chặn trên một promise do test giữ nên
    // mọi lần lấy mẫu sau đó phải thấy đúng 1 lô (không có "sleep đủ lâu" nào quyết định kết quả)
    await waitFor(() => state.stalls.length === 1);
    for (let k = 0; k < 20; k++) {
      await new Promise((r) => setImmediate(r));
      expect(batches).toBe(1);
      expect(state.rows).toBe(BATCH);
    }
    // Nhả từng lần: mỗi lần drain chỉ cho đọc thêm đúng một lô
    for (let k = 2; k <= 4; k++) {
      state.stalls.shift()?.();
      await waitFor(() => state.stalls.length === 1);
      expect(batches).toBe(k);
    }
    state.stalled = false;
    for (const release of state.stalls.splice(0)) release();
    await run;
    // 200 lô đầy + 1 lần đọc trống để biết hết dữ liệu (10.000 chia hết cho lô)
    expect(batches).toBe(TOTAL_BATCHES + 1);
    expect(state.rows).toBe(10_000);
  }, 60_000);
});

describe("excel-export TC-K03: EXPLAIN", () => {
  const from = new Date("2026-08-31T17:00:00.000Z");
  const to = new Date("2026-11-30T17:00:00.000Z");
  it.each([
    ["không venueId", ""],
    ["có venueId", "AND b.court_id IN (SELECT id FROM courts WHERE venue_id = 1)"],
    ["demo (user_id IN)", "AND b.user_id IN (1, 2, 3)"],
  ])("%s: không quét toàn bảng bookings, cả hai chiều sort", async (_n, extra) => {
    for (const dir of ["ASC", "DESC"]) {
      const plans = [
        ...(await prisma.$queryRawUnsafe<Array<{ table: string | null; type: string | null }>>(
          `EXPLAIN SELECT COUNT(*) FROM bookings b WHERE b.start_at >= ? AND b.start_at < ? ${extra}`,
          from,
          to,
        )),
        ...(await prisma.$queryRawUnsafe<Array<{ table: string | null; type: string | null }>>(
          `EXPLAIN SELECT b.id FROM bookings b WHERE b.start_at >= ? AND b.start_at < ? ${extra}
           AND (b.start_at > ? OR (b.start_at = ? AND b.id > ?)) ORDER BY b.start_at ${dir}, b.id ${dir} LIMIT 1000`,
          from,
          to,
          from,
          from,
          0,
        )),
      ];
      for (const p of plans.filter((x) => x.table === "b"))
        expect(p.type, `${_n} ${dir}`).not.toBe("ALL");
    }
  });
});

describe.runIf(LOAD)("excel-export TC-K04..K08: đo đủ (RUN_EXPORT_LOAD=1)", () => {
  it("TC-K04: 10.000 đơn, 1 lần khởi động + 5 lần, trung vị ≤ 10 giây", async () => {
    await measure("heapUsed", 100);
    const times: number[] = [];
    for (let i = 0; i < 5; i++) times.push((await measure("heapUsed", 100)).total);
    const median = [...times].sort((a, b) => a - b)[2] as number;
    report(
      `[perf] TC-K04 10.000 đơn: ${times.map(Math.round).join(", ")} ms; trung vị ${Math.round(median)} ms`,
    );
    expect(median).toBeLessThanOrEqual(10_000);
  }, 180_000);

  it("TC-K05..K08: 50.000 đơn (rss, giới hạn, API khác vẫn trả)", async () => {
    await fill(50_000);
    global.gc?.();
    const { port, close } = await listen(app);
    try {
      const base = process.memoryUsage().rss;
      let peak = base;
      const timer = setInterval(() => (peak = Math.max(peak, process.memoryUsage().rss)), 50);
      const t0 = performance.now();
      let first = 0;
      const exporting = rawGet(port, path(), w.QL.cookie, {
        onChunk: () => {
          if (!first) first = performance.now() - t0;
        },
      }).done;
      // TC-K07: API khác vẫn trả trong lúc xuất
      await new Promise((r) => setTimeout(r, 300));
      for (let i = 0; i < 20; i++) {
        const s = performance.now();
        const h = await fetch(`http://127.0.0.1:${port}/api/health`);
        expect(h.status).toBe(200);
        expect(performance.now() - s).toBeLessThan(200);
      }
      const day = vnTime(2, 9);
      const date = new Date(day.getTime() + 7 * 3_600_000).toISOString().slice(0, 10);
      const s = performance.now();
      const booked = await postBookingBody(w.KA.cookie, bookingBody(w.B1.id, date, "09:00"));
      expect(booked.status).toBe(201);
      expect(performance.now() - s).toBeLessThan(2_000);
      const r = await exporting;
      clearInterval(timer);
      const total = performance.now() - t0;
      report(
        `[perf] TC-K05/K08 50.000 đơn: ${Math.round(total)} ms, byte đầu ${Math.round(first)} ms, rss +${Math.round((peak - base) / MB)} MB`,
      );
      expect(r.status).toBe(200);
      expect(r.broken).toBe(false);
      expect(first).toBeLessThan(5_000);
      expect(peak - base).toBeLessThanOrEqual(100 * MB);
    } finally {
      await close();
    }
    // TC-K06: ngay 50.000 → 200 (ở trên); thêm 1 đơn → 422
    await fill(50_001);
    const over = await getExport(w.QL.cookie, { ...Q, venueId });
    expect(over.status).toBe(422);
    expect(over.body.error.code).toBe("EXPORT_TOO_LARGE");
  }, 600_000);
});
