import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import { prisma } from "../../lib/prisma";
import { createCustomer } from "../../../test/bookingFixtures";
import { type DashboardWorld, dashboardWorld, mkB, vn } from "../../../test/dashboardFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { NOW_A, getAnalytics, mkExpense, wipeExpenses } from "../../../test/analyticsFixtures";
import { cleanupVenueData, cookieFor } from "../../../test/venueFixtures";

// admin-analytics TC-1131, TC-1133, TC-1135, TC-1136, TC-1137 (quyền, header, dữ liệu vào, không lộ
// thông tin khách) – design 2.1, BR-01, BR-16

const { DEMO_ADMIN } = vi.hoisted(() => ({
  DEMO_ADMIN: `test-demo-admin-${Math.random().toString(36).slice(2, 10)}@test.local`,
}));
vi.mock("../../config/env", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../config/env")>();
  return { ...original, env: { ...original.env, DEMO_READONLY_EMAILS: [DEMO_ADMIN] } };
});

const Q = "from=2026-12-01&to=2026-12-31";
const READ = ["summary", "timeseries", "breakdown", "occupancy", "customers"] as const;
type Route = { name: string; method: "get" | "post" | "put" | "delete"; url: string; bad?: string };
const ROUTES: Route[] = [
  ...READ.map((p) => ({
    name: `A ${p}`,
    method: "get" as const,
    url: `/api/admin/analytics/${p}?${Q}`,
  })),
  { name: "A export", method: "get", url: `/api/admin/analytics/export?${Q}` },
  { name: "E1", method: "get", url: "/api/admin/expenses?month=2026-12" },
  { name: "E2", method: "post", url: "/api/admin/expenses" },
  { name: "E3", method: "put", url: "/api/admin/expenses/1" },
  { name: "E4", method: "delete", url: "/api/admin/expenses/1?version=1" },
  { name: "E5", method: "put", url: "/api/admin/expenses/no-expense" },
  { name: "E6", method: "delete", url: "/api/admin/expenses/no-expense?month=2026-12&venueId=1" },
];
// Request SAI dữ liệu: quyền phải được kiểm TRƯỚC validate (không bao giờ 400 cho người không có quyền)
const BAD_QUERY: Record<string, string> = {
  "A export": "from=abc&to=xyz&foo=1",
  E1: "month=abc",
  E4: "version=abc",
  E6: "month=abc",
};

let w: DashboardWorld;
beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await dashboardWorld();
  await prisma.user.update({ where: { id: w.QLD.user.id }, data: { email: DEMO_ADMIN } });
  await mkB({ userId: w.KA.user.id, courtId: w.A1.id, startAt: vn("2026-12-10", "18:00") });
  await mkExpense({ venueId: w.A.id, month: "2026-12", amount: 1_000_000, userId: w.QL.user.id });
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW_A);
  return () => vi.useRealTimers();
});
afterAll(async () => {
  try {
    await wipeExpenses([w.A.id, w.B.id, w.X.id, w.E.id]);
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

const call = (r: Route, cookie: string | undefined, bad: boolean) => {
  let url = r.url;
  if (bad && BAD_QUERY[r.name] !== undefined) url = `${url.split("?")[0]}?${BAD_QUERY[r.name]}`;
  const req = request(app)[r.method](url);
  if (cookie) req.set("Cookie", cookie);
  return bad && r.method !== "get" && r.method !== "delete"
    ? req.send({ month: "xxx", amount: -1, version: "zz" })
    : req;
};

describe("TC-1135: quyền của 12 route (kể cả khi dữ liệu sai)", () => {
  it.each(ROUTES.flatMap((r) => [true, false].map((bad) => [r.name, bad, r] as const)))(
    "%s (dữ liệu sai: %s)",
    async (_n, bad, r) => {
      const anon = await call(r, undefined, bad);
      expect(anon.status).toBe(401);
      for (const who of [w.KA, w.NV]) {
        const res = await call(r, await cookieFor(who.user), bad);
        expect(res.status).toBe(403);
        expect(res.body.error.code).toBe("FORBIDDEN");
        expect(JSON.stringify(res.body)).not.toContain("revenue");
      }
    },
  );
});

describe("TC-1136: no-store ở mọi response, meta.serverTime ở 200", () => {
  it("200, 400, 401, 403, 404", async () => {
    const ql = await cookieFor(w.QL.user);
    for (const p of READ) {
      const ok = await getAnalytics(p, ql, Q);
      expect(ok.status).toBe(200);
      expect(ok.headers["cache-control"]).toBe("no-store");
      expect(ok.body.meta.serverTime).toBe(NOW_A.toISOString());
      const bad = await getAnalytics(p, ql, "from=abc&to=2026-12-01");
      expect(bad.status).toBe(400);
      expect(bad.headers["cache-control"]).toBe("no-store");
      const nf = await getAnalytics(p, ql, `${Q}&venueId=999999`);
      expect(nf.status).toBe(404);
      expect(nf.body.error.code).toBe("VENUE_NOT_FOUND");
      expect(nf.headers["cache-control"]).toBe("no-store");
      expect((await getAnalytics(p, undefined, Q)).headers["cache-control"]).toBe("no-store");
      expect((await getAnalytics(p, await cookieFor(w.KA.user), Q)).headers["cache-control"]).toBe(
        "no-store",
      );
    }
  });
});

describe("TC-1133: venueId, sportId không tồn tại → 404; sai định dạng → 400", () => {
  it.each(READ)("%s", async (p) => {
    const ql = await cookieFor(w.QL.user);
    const nfVenue = await getAnalytics(p, ql, `${Q}&venueId=999999`);
    expect(nfVenue.body.error).toEqual({
      code: "VENUE_NOT_FOUND",
      message: "Không tìm thấy cụm sân",
    });
    const nfSport = await getAnalytics(p, ql, `${Q}&sportId=999999`);
    expect(nfSport.status).toBe(404);
    expect(nfSport.body.error).toEqual({ code: "SPORT_NOT_FOUND", message: "Không tìm thấy môn" });
    for (const v of ["0", "-1", "abc", "1.5"]) {
      expect((await getAnalytics(p, ql, `${Q}&venueId=${v}`)).status).toBe(400);
      expect((await getAnalytics(p, ql, `${Q}&sportId=${v}`)).status).toBe(400);
    }
  });
});

describe("TC-1131: route trả 400 BAD_REQUEST đúng câu, không chạm DB", () => {
  it.each(READ)("%s", async (p) => {
    const ql = await cookieFor(w.QL.user);
    const cases: [string, string][] = [
      ["from=2026-12-10&to=2026-12-09", "Ngày kết thúc phải từ ngày bắt đầu trở đi"],
      ["from=2026-01-01&to=2027-01-02", "Chỉ xem tối đa 366 ngày một lần"],
      ["from=1999-12-31&to=2000-01-05", "Ngày không hợp lệ"],
      ["from=2026-02-30&to=2026-03-05", "Ngày không hợp lệ"],
      ["to=2026-03-05", "Ngày không hợp lệ"],
    ];
    for (const [q, message] of cases) {
      const res = await getAnalytics(p, ql, q);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("BAD_REQUEST");
      expect(res.body.error.details.map((d: { message: string }) => d.message)).toContain(message);
    }
    if (p === "timeseries" || p === "customers") {
      const res = await getAnalytics(p, ql, `${Q}&group=year`);
      expect(res.body.error.details[0].message).toBe("Cách xem không hợp lệ");
    }
  });
});

describe("TC-1137: Quản lý demo xem được, response không có thông tin khách", () => {
  it("6 route đọc trả 200 và không lộ email, SĐT, tên khách", async () => {
    const demo = await cookieFor(w.QLD.user);
    const paths = [
      ...READ.map((p) => `/api/admin/analytics/${p}?${Q}`),
      "/api/admin/expenses?month=2026-12",
    ];
    for (const url of paths) {
      const res = await request(app).get(url).set("Cookie", demo);
      expect(res.status).toBe(200);
      const text = JSON.stringify(res.body);
      expect(text).not.toContain("@");
      expect(text).not.toContain(w.KA.user.email);
      expect(text).not.toContain("0912345678");
      expect(text).not.toContain("Nguyễn Văn An");
    }
  });
  it("không phụ thuộc người dùng khác: khách thứ hai vẫn bị chặn", async () => {
    const c = await createCustomer();
    expect((await getAnalytics("summary", c.cookie, Q)).status).toBe(403);
  });
});
