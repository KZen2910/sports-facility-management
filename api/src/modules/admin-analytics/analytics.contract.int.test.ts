import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { BookingStatus } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import {
  dashboardWorld,
  type DashboardWorld,
  wipeVenueBookings,
} from "../../../test/dashboardFixtures";
import { ensureTestDatabase } from "../../../test/db";
import {
  NOW_A,
  getAnalytics,
  getExpenses,
  mkExpense,
  mkFreeMonth,
  sendExpense,
  wipeExpenses,
} from "../../../test/analyticsFixtures";
import { bookingRow, insertBookings } from "../../../test/exportFixtures";
import { cleanupVenueData, cookieFor } from "../../../test/venueFixtures";

// admin-analytics (QA, bước 7): HỢP ĐỒNG response API thật <-> dữ liệu mẫu của web. Web viết song song
// với API và mock bằng web/src/features/admin-analytics/fixtures.ts + admin-expenses/fixtures.ts; test
// này gọi A1–A5, E1, E2 thật rồi so HÌNH DẠNG (tên khoá, kiểu) với các fixture đó, nên lệch tên / kiểu
// giữa hai phía sẽ lộ ra ở đây. Giá trị null ở một phía và mảng rỗng được bỏ qua (không biết kiểu).

const webFile = (rel: string) =>
  pathToFileURL(path.resolve(__dirname, `../../../../web/src/features/${rel}`)).href;

type Shape = Map<string, string>;
const shapeOf = (v: unknown, path = "$", out: Shape = new Map()): Shape => {
  if (v === null) out.set(path, "null");
  else if (Array.isArray(v)) {
    out.set(path, "array");
    if (v.length === 0) out.set(`${path}[]`, "empty");
    else shapeOf(v[0], `${path}[]`, out);
  } else if (typeof v === "object") {
    out.set(path, "object");
    for (const [k, child] of Object.entries(v as Record<string, unknown>))
      shapeOf(child, `${path}.${k}`, out);
  } else out.set(path, typeof v);
  return out;
};

// Danh sách khác biệt (rỗng = khớp)
const diffShapes = (real: Shape, fixture: Shape): string[] => {
  const opaque = (m: Shape) =>
    [...m].filter(([, t]) => t === "null" || t === "empty").map(([p]) => p.replace(/\[\]$/, ""));
  const skip = [...opaque(real), ...opaque(fixture)];
  const hidden = (p: string) => skip.some((s) => p.startsWith(`${s}.`) || p.startsWith(`${s}[]`));
  const problems: string[] = [];
  for (const p of new Set([...real.keys(), ...fixture.keys()])) {
    if (hidden(p)) continue;
    const a = real.get(p);
    const b = fixture.get(p);
    if (a === undefined) problems.push(`${p}: web có (${b}), API không trả`);
    else if (b === undefined) problems.push(`${p}: API trả (${a}), web không khai báo`);
    else if (a !== b && a !== "null" && b !== "null" && a !== "empty" && b !== "empty")
      problems.push(`${p}: API ${a}, web ${b}`);
  }
  return problems;
};

let w: DashboardWorld;
let ql: string;
let ids: number[];
let fx: Record<string, (...a: never[]) => unknown>;
let fxExp: Record<string, (...a: never[]) => unknown>;

const RANGE = { from: "2026-11-15", to: "2026-12-14", venueId: undefined as number | undefined };

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await dashboardWorld();
  ql = await cookieFor(w.QL.user);
  ids = [w.A.id, w.B.id, w.X.id, w.E.id];
  fx = (await import(/* @vite-ignore */ webFile("admin-analytics/fixtures.ts"))) as typeof fx;
  fxExp = (await import(/* @vite-ignore */ webFile("admin-expenses/fixtures.ts"))) as typeof fxExp;
});
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW_A);
  await wipeVenueBookings(ids);
  await wipeExpenses(ids);
  const row = (date: string, time: string, status?: BookingStatus) =>
    bookingRow({
      userId: w.KA.user.id,
      courtId: w.A1.id,
      date,
      time,
      ...(status === undefined ? {} : { status }),
    });
  await insertBookings([
    row("2026-10-20", "18:00"),
    row("2026-11-20", "18:00"),
    row("2026-12-08", "18:00"),
    row("2026-12-10", "19:30"),
    row("2026-12-11", "18:00", BookingStatus.CANCELLED),
  ]);
  await mkExpense({ venueId: w.A.id, month: "2026-11", amount: 10_000_000, userId: w.QL.user.id });
  await mkExpense({
    venueId: w.A.id,
    month: "2026-12",
    category: "ELECTRICITY",
    amount: 4_500_000,
    userId: w.QL.user.id,
    note: "Hoá đơn EVN",
  });
  await mkFreeMonth(w.B.id, "2026-11", w.QL.user.id);
  return () => vi.useRealTimers();
});
afterAll(async () => {
  try {
    await wipeExpenses(ids);
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

const real = async (path: string, extra: Record<string, unknown> = {}) => {
  const res = await getAnalytics(path, ql, {
    from: RANGE.from,
    to: RANGE.to,
    group: "week",
    ...extra,
  });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res.body as { data: unknown; meta: unknown };
};
const expectSame = (body: unknown, fixture: unknown) =>
  expect(diffShapes(shapeOf(body), shapeOf(fixture))).toEqual([]);

describe("hợp đồng A1–A5: response thật khớp fixture web", () => {
  it("bao ngoài { data, meta: { serverTime } }", async () => {
    const body = await real("summary", { venueId: w.A.id });
    const web = (fx.wrap as (d: unknown) => { meta: unknown })({});
    expect(Object.keys(body).sort()).toEqual(["data", "meta"]);
    expectSame(body.meta, web.meta);
  });
  it("A1 summary (cụm có chi phí, có kỳ trước)", async () => {
    const { data } = await real("summary", { venueId: w.A.id });
    expectSame(data, fx.summaryData?.());
  });
  it("A1 summary (cụm B: cảnh báo chi phí) – notices có đúng các khoá web dùng", async () => {
    const { data } = await real("summary", {
      venueId: w.B.id,
      from: "2026-10-01",
      to: "2026-12-14",
    });
    const notices = (data as { cost: { notices: unknown[] } }).cost.notices;
    expect(notices.length).toBeGreaterThan(0);
    expect(Object.keys(notices[0] as object).sort()).toEqual([
      "level",
      "month",
      "venueId",
      "venueName",
    ]);
  });
  it("A1 summary lọc môn: cost / profit / margin là null (web type cho phép)", async () => {
    const sportId = (await prisma.sport.findFirstOrThrow({ select: { id: true } })).id;
    const { data } = await real("summary", { sportId });
    const d = data as { cost: unknown; profit: unknown; margin: unknown };
    expect([d.cost, d.profit, d.margin]).toEqual([null, null, null]);
  });
  it("A2 timeseries", async () => {
    const { data } = await real("timeseries", { venueId: w.A.id });
    expectSame(data, fx.timeseriesData?.());
  });
  it("A3 breakdown", async () => {
    const { data } = await real("breakdown", { venueId: w.A.id });
    expectSame(data, fx.breakdownData?.());
  });
  it("A4 occupancy", async () => {
    const { data } = await real("occupancy", { venueId: w.A.id });
    expectSame(data, fx.occupancyData?.());
  });
  it("A5 customers", async () => {
    const { data } = await real("customers", { venueId: w.A.id });
    expectSame(data, fx.customersData?.());
  });
});

describe("hợp đồng E1, E2: response thật khớp fixture web", () => {
  it("E1 danh sách chi phí (có khoản, chưa nhập, đã đánh dấu)", async () => {
    const res = await getExpenses(ql, { month: "2026-11" });
    expect(res.status).toBe(200);
    const venues = (res.body.data.venues as { id: number; status: string }[]).filter((v) =>
      ids.includes(v.id),
    );
    expect(new Set(venues.map((v) => v.status))).toEqual(
      new Set(["ENTERED", "NO_EXPENSE", "MISSING"]),
    );
    expectSame(res.body.data, fxExp.expensesData?.());
    expect(res.body.meta).toHaveProperty("serverTime");
  });
  it("E2 POST trả { data: item } đúng hình dạng ExpenseItem", async () => {
    const res = await sendExpense("post", "", ql, {
      body: { month: "2026-12", venueId: w.A.id, category: "WATER", amount: "300000", note: "n" },
    });
    expect(res.status).toBe(201);
    expectSame(res.body.data, fxExp.item?.());
  });
});
