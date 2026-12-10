import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../../../lib/prisma";
import { ensureTestDatabase } from "../../../../test/db";
import { cleanupTasksWorld } from "../../../../test/taskFixtures";
import {
  TODAY,
  bookRow,
  call,
  closeClients,
  connect,
  freezeNow,
  mcpWorld,
  plusDays,
  setMcpEnabled,
  stopServer,
  tokensFor,
  vn,
  type McpWorld,
} from "../../../../test/mcpFixtures";

// TC-085, TC-107, TC-113: "hôm nay" và giờ luôn theo Asia/Ho_Chi_Minh, bất kể múi giờ máy chủ.
let w: McpWorld;
const originalTz = process.env["TZ"];
beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupTasksWorld();
});
beforeEach(async () => {
  setMcpEnabled(true);
  w = await mcpWorld();
});
afterEach(async () => {
  await closeClients();
  vi.useRealTimers();
  setMcpEnabled(false);
  if (originalTz === undefined) delete process.env["TZ"];
  else process.env["TZ"] = originalTz;
  await cleanupTasksWorld();
});
afterAll(async () => {
  await stopServer();
  await prisma.$disconnect();
});

type Row = Record<string, unknown>;
const TZS = ["UTC", "America/New_York"];

describe.each(TZS)("TZ=%s", (tz) => {
  beforeEach(() => {
    process.env["TZ"] = tz;
  });

  it("TC-085 lich_san_hom_nay lúc 00:05 giờ VN: hôm nay là ngày VN", async () => {
    freezeNow(new Date("2026-12-09T17:05:00.000Z")); // 00:05 VN ngày 10/12
    const a = await bookRow(w.an.user.id, w.A1.id, TODAY, "00:10", "01:00");
    const b = await bookRow(w.an.user.id, w.A2.id, TODAY, "23:30", "23:59");
    await bookRow(w.an.user.id, w.A1.id, plusDays(TODAY, 1), "00:10", "01:00");
    await bookRow(w.an.user.id, w.A1.id, plusDays(TODAY, -1), "23:30", "23:59");
    const client = await connect((await tokensFor(w.nvA.user.id)).read);
    const r = await call(client, "lich_san_hom_nay", {});
    const ids = (r.body["cum"] as Array<{ don: Row[] }>).flatMap((c) =>
      c.don.map((d) => d["ma_don"]),
    );
    expect(ids.sort()).toEqual([a.id, b.id].sort());
    expect(r.body["ngay"]).toBe("10/12/2026");
  });

  it("TC-107 lich_tong: 23:30 và 00:00 giờ VN thuộc ngày D, giờ trả theo VN", async () => {
    freezeNow();
    const late = await bookRow(w.an.user.id, w.A1.id, TODAY, "23:30", "23:59");
    const midnight = await bookRow(w.an.user.id, w.A2.id, TODAY, "00:00", "01:00");
    await bookRow(w.an.user.id, w.A1.id, plusDays(TODAY, -1), "23:30", "23:59");
    const client = await connect((await tokensFor(w.ql.user.id)).read);
    const r = await call(client, "lich_tong", { tu_ngay: TODAY, den_ngay: TODAY });
    const don = r.body["don"] as Row[];
    expect(don.map((d) => d["ma_don"]).sort()).toEqual([late.id, midnight.id].sort());
    expect(don.find((d) => d["ma_don"] === midnight.id)?.["gio"]).toMatch(/^00:00–/);
    expect(don.find((d) => d["ma_don"] === late.id)?.["gio"]).toMatch(/^23:30–/);
  });

  it("TC-113 bao_cao_ngay lúc 00:30 giờ VN: mặc định là ngày VN, đơn 23:30 hôm qua thuộc hôm qua", async () => {
    freezeNow(new Date("2026-12-09T17:30:00.000Z")); // 00:30 VN ngày 10/12
    await bookRow(w.an.user.id, w.A1.id, plusDays(TODAY, -1), "23:30", "23:59");
    const client = await connect((await tokensFor(w.ql.user.id)).read);
    const today = await call(client, "bao_cao_ngay", {});
    expect(today.body["ngay"]).toBe("10/12/2026");
    expect(today.body["don_choi"]).toBe(0);
    const yesterday = await call(client, "bao_cao_ngay", { ngay: plusDays(TODAY, -1) });
    expect(yesterday.body["don_choi"]).toBe(1);
  });
});

void vn;
