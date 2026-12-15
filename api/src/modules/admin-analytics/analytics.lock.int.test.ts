import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { prisma } from "../../lib/prisma";
import { createCustomer } from "../../../test/bookingFixtures";
import { Role } from "../../generated/prisma/enums";
import { analyticsExportApp } from "../../../test/analyticsFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { listen, makeGate, rawGet, sleep, waitFor } from "../../../test/exportFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";
import { createAnalyticsLock } from "./analytics.lock";
import * as service from "./analytics.service";

// admin-analytics review bảo mật (Trung bình): trần số request A1–A5 chạy đồng thời

// Cho phép chặn việc đọc giữa chừng; mặc định gọi hàm thật
vi.mock("./analytics.service", async (importOriginal) => {
  const original = await importOriginal<typeof import("./analytics.service")>();
  return { ...original, getSummary: vi.fn(original.getSummary) };
});

const QS = "from=2026-12-01&to=2026-12-07";
const PATH = `/api/admin/analytics/summary?${QS}`;
let admins: { cookie: string }[];

beforeAll(async () => {
  await ensureTestDatabase();
  admins = [];
  for (let i = 0; i < 3; i++) admins.push(await createCustomer({ role: Role.ADMIN }));
});
afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

// Chặn `max` lần gọi đầu (mặc định mọi lần); các lần sau chạy thẳng (vd. A6 cũng gọi getSummary)
const blockSummary = (gate: ReturnType<typeof makeGate>, counter: { n: number }, max = Infinity) =>
  vi.mocked(service.getSummary).mockImplementation(async (...args) => {
    counter.n++;
    if (counter.n <= max) await gate.wait();
    const original =
      await vi.importActual<typeof import("./analytics.service")>("./analytics.service");
    return original.getSummary(...args);
  });

describe("trần đồng thời A1–A5 (per-user 2, toàn hệ thống 3 trong test)", () => {
  it("vượt per-user → 429 TOO_MANY_REQUESTS; vượt toàn hệ thống → 503 SERVER_BUSY; nhả khi xong", async () => {
    const lock = createAnalyticsLock(2, 3);
    const gate = makeGate();
    const counter = { n: 0 };
    blockSummary(gate, counter);
    const { port, close } = await listen(analyticsExportApp({ readLock: lock }));
    const [a, b, c] = admins.map((x) => x.cookie) as [string, string, string];
    try {
      const a1 = rawGet(port, PATH, a);
      const a2 = rawGet(port, PATH, a);
      await waitFor(() => lock.size === 2);
      const a3 = await rawGet(port, PATH, a).done;
      expect(a3.status).toBe(429);
      expect(JSON.parse(a3.bytes.toString()).error.code).toBe("TOO_MANY_REQUESTS");
      const b1 = rawGet(port, PATH, b);
      await waitFor(() => lock.size === 3);
      const c1 = await rawGet(port, PATH, c).done;
      expect(c1.status).toBe(503);
      expect(JSON.parse(c1.bytes.toString()).error.code).toBe("SERVER_BUSY");
      expect(counter.n).toBe(3); // request bị chặn không chạm service

      gate.open();
      for (const r of [a1, a2, b1]) expect((await r.done).status).toBe(200);
      await waitFor(() => lock.size === 0);
      expect((await rawGet(port, PATH, c).done).status).toBe(200);
    } finally {
      gate.open();
      await close();
      vi.mocked(service.getSummary).mockReset();
    }
  });

  it("client ngắt giữa chừng KHÔNG nhả khoá; chỉ nhả khi truy vấn xong (finally)", async () => {
    const lock = createAnalyticsLock(1, 3);
    const gate = makeGate();
    const counter = { n: 0 };
    blockSummary(gate, counter);
    const { port, close } = await listen(analyticsExportApp({ readLock: lock }));
    const [a] = admins.map((x) => x.cookie) as [string];
    try {
      const doomed = rawGet(port, PATH, a);
      await waitFor(() => counter.n === 1);
      doomed.req.destroy();
      await doomed.done;
      await sleep(150);
      expect(lock.size).toBe(1); // truy vấn còn chạy → vẫn giữ chỗ
      const again = await rawGet(port, PATH, a).done; // ngắt rồi gửi tiếp không lách được
      expect(again.status).toBe(429);
      gate.open();
      await waitFor(() => lock.size === 0);
      expect((await rawGet(port, PATH, a).done).status).toBe(200);
    } finally {
      gate.open();
      await close();
      vi.mocked(service.getSummary).mockReset();
    }
  });

  it("lỗi trong service (404) vẫn nhả khoá; request validate sai (400) không tốn chỗ", async () => {
    const lock = createAnalyticsLock(1, 1);
    const { port, close } = await listen(analyticsExportApp({ readLock: lock }));
    const [a] = admins.map((x) => x.cookie) as [string];
    try {
      const nf = await rawGet(port, `${PATH}&venueId=2147000000`, a).done;
      expect(nf.status).toBe(404);
      await waitFor(() => lock.size === 0);
      const bad = await rawGet(port, "/api/admin/analytics/summary?from=sai", a).done;
      expect(bad.status).toBe(400);
      expect(lock.size).toBe(0);
      expect((await rawGet(port, PATH, a).done).status).toBe(200);
      await waitFor(() => lock.size === 0);
    } finally {
      await close();
    }
  });

  it("khoá tách khỏi xuất Excel: A1–A5 đầy không chặn A6 và ngược lại", async () => {
    const lock = createAnalyticsLock(1, 1);
    const gate = makeGate();
    const counter = { n: 0 };
    blockSummary(gate, counter, 1);
    const { port, close } = await listen(analyticsExportApp({ readLock: lock }));
    const [a] = admins.map((x) => x.cookie) as [string];
    try {
      const held = rawGet(port, PATH, a);
      await waitFor(() => lock.size === 1);
      const file = await rawGet(port, `/api/admin/analytics/export?${QS}`, a).done;
      expect(file.status).toBe(200);
      gate.open();
      expect((await held.done).status).toBe(200);
    } finally {
      gate.open();
      await close();
      vi.mocked(service.getSummary).mockReset();
    }
  });
});
