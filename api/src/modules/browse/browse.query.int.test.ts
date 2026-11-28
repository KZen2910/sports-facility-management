import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import type { Prisma } from "../../generated/prisma/client";
import { BookingStatus } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import * as fx from "../../../test/browseFixtures";
import { createUser, ensureTestDatabase } from "../../../test/db";
import { cleanupVenueData, uid } from "../../../test/venueFixtures";

// Số câu SQL mỗi request không tăng theo số cụm / sân (không N+1) – TC-090, TC-091 (design 2.4..2.6).
// Thay prisma dùng chung bằng một client cùng adapter nhưng bật log "query" để đếm câu SQL thật.
const { queries } = vi.hoisted(() => ({ queries: [] as string[] }));

vi.mock("../../lib/prisma", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../lib/prisma")>();
  const { PrismaClient } = await vi.importActual<typeof import("../../generated/prisma/client")>(
    "../../generated/prisma/client",
  );
  const client = new PrismaClient({
    adapter: original.createAdapter(),
    log: [{ emit: "event", level: "query" }],
  });
  client.$on("query", (e: Prisma.QueryEvent) => {
    queries.push(e.query);
  });
  // Đóng client gốc (chưa kết nối) để không giữ pool thừa
  await original.prisma.$disconnect();
  return { ...original, prisma: client };
});

let userId = 0;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  userId = (await createUser()).id;
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(fx.NOW);
  return () => vi.useRealTimers();
});

afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

const count = async (path: string) => {
  queries.length = 0;
  const res = await request(app).get(path);
  expect(res.status, path).toBe(200);
  return {
    total: queries.length,
    bookings: queries.filter((q) => /\bfrom\s+(?:`[^`]+`\.)?`bookings`/i.test(q)),
    priceRules: queries.filter((q) => /\bfrom\s+(?:`[^`]+`\.)?`price_rules`/i.test(q)),
  };
};

// n cụm × m sân Pickleball, mỗi sân giá 7 ngày; mỗi sân 1 đơn ngày mai 08:00–09:00
const makeVenues = async (tag: string, n: number, m: number) => {
  const sport = await fx.mkSport("Pickleball");
  const slugs: string[] = [];
  for (let i = 0; i < n; i++) {
    const v = await fx.mkVenue({ name: `QA ${tag} ${i}` });
    for (let j = 0; j < m; j++) {
      const c = await fx.mkCourt(v.id, sport.id, `Sân ${j + 1}`);
      await fx.mkBooking(userId, c.id, fx.TOMORROW, "08:00", "09:00", BookingStatus.CONFIRMED);
    }
    slugs.push(v.slug);
  }
  return slugs;
};

describe("TC-090 danh sách V2", () => {
  it("số câu bằng nhau giữa 1 cụm × 1 sân và 10 cụm × 3 sân; câu bookings chỉ khi lọc giờ tương lai", async () => {
    const small = `nho${uid()}`;
    const big = `lon${uid()}`;
    await makeVenues(small, 1, 1);
    await makeVenues(big, 10, 3);
    const enc = encodeURIComponent;
    const cases = [
      "",
      `&date=${fx.TOMORROW}&time=18:00`,
      `&date=${fx.TODAY}&time=13:00`, // khung đã qua
    ];
    for (const extra of cases) {
      const a = await count(`/api/venues?q=${enc(small)}${extra}`);
      const b = await count(`/api/venues?q=${enc(big)}${extra}`);
      expect(b.total, extra).toBe(a.total);
      // Lọc giờ tương lai: 1 câu lọc + 1 câu "số sân trống tối nay"; khung đã qua: kết quả rỗng nên
      // không có câu nào; không lọc: chỉ câu "tối nay" (1 câu cho cả trang, không theo cụm)
      const expectedBookings = extra.includes("18:00") ? 2 : extra.includes("13:00") ? 0 : 1;
      expect(a.bookings, extra).toHaveLength(expectedBookings);
      expect(b.bookings, extra).toHaveLength(expectedBookings);
    }
    const withTime = await count(`/api/venues?q=${enc(big)}&date=${fx.TOMORROW}&time=18:00`);
    const sql = withTime.bookings[0] ?? "";
    // Câu "tối nay" cũng IN theo lô sân, cùng quy tắc đơn còn giữ chỗ, chỉ 3 cột
    const tonightSql = withTime.bookings[1] ?? "";
    expect(tonightSql).toMatch(/`court_id` IN \(/i);
    expect(tonightSql).toMatch(/`status` IN \(/i);
    expect(tonightSql).not.toMatch(/`user_id`|`total_price`/i);
    expect(sql).toMatch(/`court_id` IN \(/i);
    // Cùng định nghĩa "đơn còn giữ chỗ" với lưới giờ (HOLDING_STATUSES)
    expect(sql).toMatch(/`status` IN \(/i);
    expect(sql).toMatch(/`start_at` < /i);
    expect(sql).toMatch(/`end_at` > /i);
    // Chỉ select 3 cột của đơn
    expect(sql).not.toMatch(/`user_id`|`total_price`/i);
  });
});

describe("TC-091 chi tiết V3, lưới V4", () => {
  it("số câu không đổi theo số sân; V4 đúng 1 câu bookings, chỉ 3 cột, chỉ khung giá của thứ đó", async () => {
    const [one] = await makeVenues(`mot${uid()}`, 1, 1);
    const [six] = await makeVenues(`sau${uid()}`, 1, 6);
    const v3a = await count(`/api/venues/${one}`);
    const v3b = await count(`/api/venues/${six}`);
    expect(v3b.total).toBe(v3a.total);
    expect(v3a.bookings).toHaveLength(0);

    const v4a = await count(`/api/venues/${one}/availability?date=${fx.TOMORROW}`);
    const v4b = await count(`/api/venues/${six}/availability?date=${fx.TOMORROW}`);
    expect(v4b.total).toBe(v4a.total);
    expect(v4b.bookings).toHaveLength(1);
    const sql = v4b.bookings[0] ?? "";
    expect(sql).toMatch(/`court_id` IN \(/i);
    expect(sql).toMatch(/`status` IN \(/i);
    expect(sql).not.toMatch(/`user_id`|`total_price`|`recurring_id`/i);
    // Khung giá chỉ nạp cho thứ của ngày đó (có điều kiện day_of_week)
    expect(v4b.priceRules.length).toBeGreaterThan(0);
    for (const q of v4b.priceRules) expect(q).toMatch(/`day_of_week` = /i);
  });
});
