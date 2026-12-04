import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import { prisma } from "../../lib/prisma";
import { rule, setRules } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { putDay, r } from "../../../test/pricingFixtures";
import { D, SLOTS_NOW, type SlotsWorld, slotsWorld } from "../../../test/slotsFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";

// realtime-slots TC-E23: API lưới không đổi request / response; sau mỗi thao tác cấu hình, lần tải
// lại (do sự kiện kích hoạt) thấy đúng trạng thái mới. Hợp đồng GET /availability vẫn là no-store.

let w: SlotsWorld;
const SATURDAY = 6; // D = 12/12/2026
const grid = (slug: string) => request(app).get(`/api/venues/${slug}/availability?date=${D}`);
type Cell = { start: string; status: string };
type Court = { id: number; cells: Cell[] };
const courtsOf = (body: { data: { courts: Court[] } }) => body.data.courts;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await slotsWorld();
  for (const c of [w.a1, w.a2, w.b1, w.o1]) {
    await prisma.priceRule.deleteMany({ where: { courtId: c.id } });
    await setRules(c.id, [rule("08:00", "22:00", 100_000)]);
  }
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(SLOTS_NOW);
});
afterEach(() => {
  vi.useRealTimers();
});
afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

describe("realtime-slots API lưới sau thao tác cấu hình", () => {
  it("realtime-slots TC-E23: giá, sân ngừng, cụm ngừng phản ánh ngay; response không đổi hình dạng", async () => {
    const before = await grid(w.venueA.slug);
    expect(before.status).toBe(200);
    expect(before.headers["cache-control"]).toBe("no-store");
    expect(Object.keys(before.body.data).sort()).toEqual(
      ["closeTime", "courts", "date", "generatedAt", "openTime", "slotMinutes"].sort(),
    );
    const a1 = courtsOf(before.body).find((c) => c.id === w.a1.id);
    expect(a1?.cells.find((c) => c.start === "18:00")?.status).toBe("AVAILABLE");

    // Ô hết giá: thứ Bảy chỉ còn khung 08:00–12:00
    expect((await putDay(w.adminCookie, w.a1.id, SATURDAY, [r("08:00", "12:00")])).status).toBe(
      200,
    );
    const priced = await grid(w.venueA.slug);
    const cell = courtsOf(priced.body)
      .find((c) => c.id === w.a1.id)
      ?.cells.find((c) => c.start === "18:00");
    expect(cell?.status).toBe("UNAVAILABLE");
    expect(priced.headers["cache-control"]).toBe("no-store");

    // Sân ngừng biến khỏi lưới
    await request(app)
      .patch(`/api/admin/courts/${w.a1.id}/status`)
      .set("Cookie", w.adminCookie)
      .send({ isActive: false });
    expect(courtsOf((await grid(w.venueA.slug)).body).map((c) => c.id)).toEqual([w.a2.id]);

    // Cụm ngừng: 404 VENUE_NOT_FOUND, vẫn no-store
    await request(app)
      .patch(`/api/admin/venues/${w.venueA.id}/status`)
      .set("Cookie", w.adminCookie)
      .send({ isActive: false });
    const off = await grid(w.venueA.slug);
    expect(off.status).toBe(404);
    expect(off.body.error.code).toBe("VENUE_NOT_FOUND");
    expect(off.headers["cache-control"]).toBe("no-store");
  });
});
