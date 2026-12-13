import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app } from "../../app";
import { Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { createUser, ensureTestDatabase } from "../../../test/db";
import {
  base,
  copyCourts,
  copyDays,
  copyTargets,
  dayRules,
  getPricing,
  insertRules,
  putDay,
  r,
  type RuleBody,
  rulesOf,
} from "../../../test/pricingFixtures";
import {
  cleanupVenueData,
  cookieFor,
  createCourt,
  createSport,
  createVenue,
} from "../../../test/venueFixtures";
import { PRICING_MESSAGES as MSG } from "./pricing.schema";

// API bảng giá (design 2.3–2.7): TC-006..TC-008, TC-023..TC-025, TC-030..TC-043, TC-050..TC-054,
// TC-060..TC-068. Cần MySQL test.

let admin = "";

const COURT_NOT_FOUND = { code: "COURT_NOT_FOUND", message: "Không tìm thấy sân con" };
const R = [r("06:00", "17:00", 200_000), r("17:00", "23:00", 300_000)];

// Cụm A 06:00–23:00: Sân 1, Sân 2, Sân 3 (Pickleball), Sân CL (Cầu lông); chưa có khung giá.
const setup = async (hours: { openTime?: string; closeTime?: string } = {}) => {
  const pickleball = await createSport({ name: `QA Pickleball ${Math.random()}` });
  const badminton = await createSport({ name: `QA Cầu lông ${Math.random()}` });
  const venue = await createVenue(hours);
  const mk = (name: string, sportId = pickleball.id) =>
    createCourt(venue.id, sportId, { name, withPrices: false });
  const s1 = await mk("Sân 1");
  const s2 = await mk("Sân 2");
  const s3 = await mk("Sân 3");
  const cl = await mk("Sân CL", badminton.id);
  return { pickleball, badminton, venue, s1, s2, s3, cl };
};

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  admin = await cookieFor(await createUser({ role: Role.ADMIN }));
});

afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

describe("Tham số đường dẫn, sân không tồn tại, trường lạ", () => {
  it.each(["abc", "0", "-1", "1.5", "99999999999"])(
    "TC-006: :id = %s → 400 ở cả 5 route",
    async (id) => {
      const path = `/api/admin/courts/${id}/price-rules`;
      const results = await Promise.all([
        request(app).get(path).set("Cookie", admin),
        request(app).put(`${path}/days/1`).set("Cookie", admin).send({ rules: [] }),
        request(app)
          .post(`${path}/copy-days`)
          .set("Cookie", admin)
          .send({ fromDay: 1, toDays: [2] }),
        request(app).get(`${path}/copy-targets`).set("Cookie", admin),
        request(app)
          .post(`${path}/copy-courts`)
          .set("Cookie", admin)
          .send({ targetCourtIds: [1] }),
      ]);
      for (const res of results) {
        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe("BAD_REQUEST");
      }
    },
  );

  it.each(["7", "-1", "abc", "1.5"])("TC-006: :dayOfWeek = %s → 400", async (day) => {
    const { s1 } = await setup();
    const res = await request(app)
      .put(`${base(s1.id)}/days/${day}`)
      .set("Cookie", admin)
      .send({ rules: [] });
    expect(res.status).toBe(400);
    expect(res.body.error.details).toEqual([{ field: "dayOfWeek", message: MSG.dayInvalid }]);
  });

  it("TC-007: sân con không tồn tại → 404 COURT_NOT_FOUND ở cả 5 route, không tạo khung", async () => {
    const { s2 } = await setup();
    const id = 999999;
    const before = await prisma.priceRule.count();
    const results = await Promise.all([
      getPricing(admin, id),
      putDay(admin, id, 1, [r("06:00", "23:00")]),
      copyDays(admin, id, 1, [2]),
      copyTargets(admin, id),
      copyCourts(admin, id, [s2.id]),
    ]);
    for (const res of results) {
      expect(res.status).toBe(404);
      expect(res.body.error).toMatchObject(COURT_NOT_FOUND);
    }
    expect(await prisma.priceRule.count()).toBe(before);
  });

  it("TC-008: trường lạ trong body bị bỏ – chỉ Sân 1 ngày 1 đổi", async () => {
    const { s1, s2 } = await setup();
    await insertRules(s2.id, 1, [r("06:00", "23:00", 150_000)]);
    await insertRules(s1.id, 3, [r("06:00", "23:00", 150_000)]);
    const s2Rule = await prisma.priceRule.findFirstOrThrow({ where: { courtId: s2.id } });
    const before = await rulesOf([s2.id]);
    const res = await request(app)
      .put(`${base(s1.id)}/days/1`)
      .set("Cookie", admin)
      .send({
        courtId: s2.id,
        dayOfWeek: 3,
        rules: [
          { ...r("06:00", "23:00"), id: s2Rule.id, courtId: s2.id, dayOfWeek: 3, label: "VIP" },
        ],
      });
    expect(res.status).toBe(200);
    expect(res.body.data.dayOfWeek).toBe(1);
    expect(await dayRules(s1.id, 1)).toEqual([r("06:00", "23:00")]);
    expect(await dayRules(s1.id, 3)).toEqual([r("06:00", "23:00", 150_000)]);
    expect(await rulesOf([s2.id])).toEqual(before);
    expect(await prisma.priceRule.findUnique({ where: { id: s2Rule.id } })).not.toBeNull();
  });
});

describe("PUT .../days/:dayOfWeek – kiểm tra dữ liệu (TC-023..TC-025)", () => {
  it("TC-023: dữ liệu sai → 400 với details tiếng Việt; JSON hỏng → 400; dữ liệu không đổi", async () => {
    const { s1 } = await setup();
    await insertRules(s1.id, 1, R);
    const before = await rulesOf([s1.id]);
    const res = await putDay(admin, s1.id, 1, [
      { startTime: "17:15", endTime: "24:30", pricePerHour: 0 },
      r("06:00", "17:00"),
      r("16:00", "20:00"),
    ]);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("BAD_REQUEST");
    expect(res.body.error.details).toEqual(
      expect.arrayContaining([
        { field: "rules.0.startTime", message: MSG.timeStep },
        { field: "rules.0.endTime", message: MSG.timeStep },
        { field: "rules.0.pricePerHour", message: MSG.priceRange },
      ]),
    );
    // Lỗi chồng nhau chỉ báo khi mọi khung hợp lệ: gửi lại phần còn lại
    const overlap = await putDay(admin, s1.id, 1, [r("06:00", "17:00"), r("16:00", "20:00")]);
    expect(overlap.status).toBe(400);
    expect(overlap.body.error.details).toEqual([
      { field: "rules.1.startTime", message: MSG.overlap("06:00 – 17:00") },
    ]);

    const broken = await request(app)
      .put(`${base(s1.id)}/days/1`)
      .set("Cookie", admin)
      .set("Content-Type", "application/json")
      .send('{"rules":');
    expect(broken.status).toBe(400);
    expect(await rulesOf([s1.id])).toEqual(before);
  });

  it("TC-024: khung ngoài giờ mở cửa → 422, liệt kê đủ mọi khung sai", async () => {
    const { s1 } = await setup();
    const res = await putDay(admin, s1.id, 1, [
      r("05:00", "07:00"),
      r("07:00", "22:00"),
      r("22:00", "24:00", 300_000),
    ]);
    expect(res.status).toBe(422);
    const message = "Khung giờ phải nằm trong giờ mở cửa 06:00 – 23:00";
    expect(res.body.error).toEqual({
      code: "PRICE_OUTSIDE_OPENING_HOURS",
      message,
      details: [
        { field: "rules.0.startTime", message },
        { field: "rules.2.startTime", message },
      ],
    });
    expect(await dayRules(s1.id, 1)).toEqual([]);
  });

  it("TC-025: chạm mép giờ mở cửa; cụm mở tới 24:00", async () => {
    const { s1 } = await setup();
    expect((await putDay(admin, s1.id, 1, [r("06:00", "23:00")])).status).toBe(200);
    expect((await putDay(admin, s1.id, 2, [r("05:30", "06:00")])).status).toBe(422);
    expect((await putDay(admin, s1.id, 2, [r("23:00", "23:30")])).status).toBe(422);

    const late = await setup({ openTime: "05:30", closeTime: "24:00" });
    const res = await putDay(admin, late.s1.id, 1, [
      r("05:30", "06:00"),
      r("06:00", "23:00"),
      r("23:00", "24:00"),
    ]);
    expect(res.status).toBe(200);
    const get = await getPricing(admin, late.s1.id);
    expect(get.body.data.days[1].rules.map((x: RuleBody) => x.endTime)).toEqual([
      "06:00",
      "23:00",
      "24:00",
    ]);
    expect(get.body.data.days[1].gaps).toEqual([]);
  });
});

describe("PUT .../days/:dayOfWeek – lưu cả ngày (TC-030..TC-039)", () => {
  it("TC-030: ngày trống, lưu 2 khung kề nhau → 200, giá là chuỗi", async () => {
    const { s1 } = await setup();
    const res = await putDay(admin, s1.id, 1, R);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      dayOfWeek: 1,
      rules: [
        {
          id: expect.any(Number),
          startTime: "06:00",
          endTime: "17:00",
          pricePerHour: "200000",
          outsideOpeningHours: false,
        },
        {
          id: expect.any(Number),
          startTime: "17:00",
          endTime: "23:00",
          pricePerHour: "300000",
          outsideOpeningHours: false,
        },
      ],
      gaps: [],
    });
    expect(await prisma.priceRule.count({ where: { courtId: s1.id } })).toBe(2);
  });

  it("TC-031: dời mốc 17:00 → 18:00 ở cả hai khung trong một lần lưu", async () => {
    const { s1 } = await setup();
    await insertRules(s1.id, 1, R);
    const res = await putDay(admin, s1.id, 1, [
      r("06:00", "18:00", 200_000),
      r("18:00", "23:00", 300_000),
    ]);
    expect(res.status).toBe(200);
    expect(await dayRules(s1.id, 1)).toEqual([
      r("06:00", "18:00", 200_000),
      r("18:00", "23:00", 300_000),
    ]);
  });

  it("TC-032: xoá khung 17–23 → gaps 17:00–23:00", async () => {
    const { s1 } = await setup();
    await insertRules(s1.id, 1, R);
    const res = await putDay(admin, s1.id, 1, [r("06:00", "17:00")]);
    expect(res.status).toBe(200);
    expect(res.body.data.rules).toHaveLength(1);
    expect(res.body.data.gaps).toEqual([{ startTime: "17:00", endTime: "23:00" }]);
  });

  it("TC-033: rules rỗng xoá hết khung của ngày, ngày khác và sân khác không đổi", async () => {
    const { s1, s2 } = await setup();
    await insertRules(s1.id, 1, R);
    await insertRules(s1.id, 2, [r("06:00", "23:00")]);
    await insertRules(s2.id, 1, [r("06:00", "23:00")]);
    const others = { day2: await dayRules(s1.id, 2), s2: await rulesOf([s2.id]) };
    const res = await putDay(admin, s1.id, 1, []);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      dayOfWeek: 1,
      rules: [],
      gaps: [{ startTime: "06:00", endTime: "23:00" }],
    });
    expect(await dayRules(s1.id, 2)).toEqual(others.day2);
    expect(await rulesOf([s2.id])).toEqual(others.s2);
  });

  it("TC-034: gọi 2 lần cùng body → cùng kết quả, không nhân đôi", async () => {
    const { s1 } = await setup();
    const a = await putDay(admin, s1.id, 1, R);
    const b = await putDay(admin, s1.id, 1, R);
    expect([a.status, b.status]).toEqual([200, 200]);
    const strip = (d: { rules: { id?: number }[] }) => d.rules.map(({ id: _id, ...rest }) => rest);
    expect(strip(b.body.data)).toEqual(strip(a.body.data));
    expect(await prisma.priceRule.count({ where: { courtId: s1.id } })).toBe(2);
  });

  it("TC-035: tất cả hoặc không – một khung ngoài giờ thì giữ nguyên khung cũ", async () => {
    const { s1 } = await setup();
    await insertRules(s1.id, 1, R);
    const res = await putDay(admin, s1.id, 1, [
      r("06:00", "12:00", 150_000),
      r("12:00", "23:30", 300_000),
    ]);
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("PRICE_OUTSIDE_OPENING_HOURS");
    expect(await dayRules(s1.id, 1)).toEqual(R);
  });

  it("TC-036: khung gửi lộn thứ tự được sắp theo giờ bắt đầu", async () => {
    const { s1 } = await setup();
    const res = await putDay(admin, s1.id, 1, [R[1], R[0]]);
    expect(res.status).toBe(200);
    expect(res.body.data.rules.map((x: RuleBody) => x.startTime)).toEqual(["06:00", "17:00"]);
    const rows = await prisma.priceRule.findMany({
      where: { courtId: s1.id },
      orderBy: { id: "asc" },
    });
    expect(rows.map((x) => x.startTime)).toEqual(["06:00", "17:00"]);
  });

  it.each(["court", "venue", "sport"] as const)(
    "TC-037: %s ngừng hoạt động → vẫn xem, sửa được, bookable = false",
    async (what) => {
      const { s1, venue, pickleball } = await setup();
      if (what === "court")
        await prisma.court.update({ where: { id: s1.id }, data: { isActive: false } });
      if (what === "venue")
        await prisma.venue.update({ where: { id: venue.id }, data: { isActive: false } });
      if (what === "sport")
        await prisma.sport.update({ where: { id: pickleball.id }, data: { isActive: false } });
      const get = await getPricing(admin, s1.id);
      expect(get.status).toBe(200);
      expect(get.body.data.court.bookable).toBe(false);
      if (what === "court") expect(get.body.data.court.isActive).toBe(false);
      if (what === "venue") expect(get.body.data.court.venue.isActive).toBe(false);
      if (what === "sport") expect(get.body.data.court.sport.isActive).toBe(false);
      expect((await putDay(admin, s1.id, 1, R)).status).toBe(200);
      expect(await dayRules(s1.id, 1)).toEqual(R);
    },
  );

  it("TC-038: cụm thu hẹp giờ – khung cũ không tự xoá, lưu lại phải theo giờ mới", async () => {
    const { s1, venue } = await setup();
    await insertRules(s1.id, 1, [r("06:00", "23:00")]);
    await insertRules(s1.id, 2, [r("06:00", "23:00")]);
    const put = await request(app).put(`/api/admin/venues/${venue.id}`).set("Cookie", admin).send({
      name: venue.name,
      slug: venue.slug,
      address: venue.address,
      openTime: "07:00",
      closeTime: "22:00",
    });
    expect(put.status).toBe(200);

    const again = await putDay(admin, s1.id, 1, [r("06:00", "23:00")]);
    expect(again.status).toBe(422);
    expect(again.body.error.message).toBe("Khung giờ phải nằm trong giờ mở cửa 07:00 – 22:00");
    expect(await dayRules(s1.id, 1)).toEqual([r("06:00", "23:00")]);

    expect((await putDay(admin, s1.id, 1, [r("07:00", "22:00")])).status).toBe(200);
    expect(await dayRules(s1.id, 2)).toEqual([r("06:00", "23:00")]);
  });

  it("TC-039: dữ liệu cũ chồng nhau – GET vẫn 200, lưu lại bị 400", async () => {
    const { s1 } = await setup();
    await insertRules(s1.id, 1, [r("06:00", "17:00", 200_000), r("16:00", "20:00", 300_000)]);
    const get = await getPricing(admin, s1.id);
    expect(get.status).toBe(200);
    expect(get.body.data.days[1].rules).toHaveLength(2);
    const put = await putDay(admin, s1.id, 1, [
      r("06:00", "17:00", 200_000),
      r("16:00", "20:00", 300_000),
    ]);
    expect(put.status).toBe(400);
  });
});

describe("GET .../price-rules – gaps, outsideOpeningHours (TC-040..TC-043)", () => {
  it("TC-040: cấu trúc response, đủ 7 ngày, khung sắp theo giờ, giá là chuỗi", async () => {
    const { s1, venue, pickleball } = await setup();
    await insertRules(s1.id, 1, [R[1]!, R[0]!]);
    await insertRules(s1.id, 6, [r("06:00", "23:00", 350_000)]);
    const res = await getPricing(admin, s1.id);
    expect(res.status).toBe(200);
    expect(res.body.data.court).toEqual({
      id: s1.id,
      name: "Sân 1",
      isActive: true,
      bookable: true,
      sport: { id: pickleball.id, name: pickleball.name, isActive: true },
      venue: {
        id: venue.id,
        name: venue.name,
        openTime: "06:00",
        closeTime: "23:00",
        isActive: true,
      },
    });
    const days = res.body.data.days;
    expect(days.map((d: { dayOfWeek: number }) => d.dayOfWeek)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(days[1].rules.map((x: RuleBody) => [x.startTime, x.pricePerHour])).toEqual([
      ["06:00", "200000"],
      ["17:00", "300000"],
    ]);
    expect(days[6].rules[0].pricePerHour).toBe("350000");
  });

  it("TC-041: gaps từng ngày", async () => {
    const { s1 } = await setup();
    await insertRules(s1.id, 1, [r("06:00", "17:00")]);
    await insertRules(s1.id, 2, [r("06:00", "10:00"), r("12:00", "23:00")]);
    await insertRules(s1.id, 3, [r("08:00", "23:00")]);
    await insertRules(s1.id, 4, [r("06:00", "23:00")]);
    const days = (await getPricing(admin, s1.id)).body.data.days;
    const g = (s: string, e: string) => ({ startTime: s, endTime: e });
    expect(days[0].gaps).toEqual([g("06:00", "23:00")]);
    expect(days[1].gaps).toEqual([g("17:00", "23:00")]);
    expect(days[2].gaps).toEqual([g("10:00", "12:00")]);
    expect(days[3].gaps).toEqual([g("06:00", "08:00")]);
    expect(days[4].gaps).toEqual([]);
  });

  it("TC-042: khung ngoài giờ mở cửa hiện tại có cờ outsideOpeningHours", async () => {
    const { s1 } = await setup({ openTime: "07:00", closeTime: "22:00" });
    await insertRules(s1.id, 1, [r("06:00", "07:00"), r("07:00", "22:00"), r("21:00", "23:00")]);
    const day = (await getPricing(admin, s1.id)).body.data.days[1];
    expect(day.rules.map((x: { outsideOpeningHours: boolean }) => x.outsideOpeningHours)).toEqual([
      true,
      false,
      true,
    ]);
    expect(day.gaps).toEqual([]);
  });

  it("TC-043: cụm đóng 24:00 → gaps có 23:00–24:00", async () => {
    const { s1 } = await setup({ openTime: "05:30", closeTime: "24:00" });
    await insertRules(s1.id, 1, [r("06:00", "23:00")]);
    const day = (await getPricing(admin, s1.id)).body.data.days[1];
    expect(day.gaps).toEqual([
      { startTime: "05:30", endTime: "06:00" },
      { startTime: "23:00", endTime: "24:00" },
    ]);
  });
});

describe("POST .../copy-days (TC-050..TC-054)", () => {
  it("TC-050: sao chép Thứ 2 sang Thứ 3..Thứ 6, ngày khác không đổi", async () => {
    const { s1 } = await setup();
    await insertRules(s1.id, 1, R);
    await insertRules(s1.id, 6, [r("06:00", "23:00", 350_000)]);
    const res = await copyDays(admin, s1.id, 1, [2, 3, 4, 5]);
    expect(res.status).toBe(200);
    expect(res.body.data.days).toHaveLength(7);
    expect(res.body.data.court.id).toBe(s1.id);
    for (const d of [2, 3, 4, 5]) {
      expect(await dayRules(s1.id, d)).toEqual(R);
      expect(res.body.data.days[d].rules).toHaveLength(2);
    }
    expect(await dayRules(s1.id, 1)).toEqual(R);
    expect(await dayRules(s1.id, 6)).toEqual([r("06:00", "23:00", 350_000)]);
    expect(await dayRules(s1.id, 0)).toEqual([]);
  });

  it("TC-051: khung cũ của ngày đích bị thay thế hoàn toàn", async () => {
    const { s1 } = await setup();
    await insertRules(s1.id, 1, R);
    await insertRules(s1.id, 3, [
      r("06:00", "10:00", 100_000),
      r("10:00", "20:00", 150_000),
      r("20:00", "23:00", 160_000),
    ]);
    expect((await copyDays(admin, s1.id, 1, [3])).status).toBe(200);
    expect(await dayRules(s1.id, 3)).toEqual(R);
  });

  it("TC-052: ngày nguồn trống → 422 PRICE_SOURCE_EMPTY, ngày đích không đổi", async () => {
    const { s1 } = await setup();
    await insertRules(s1.id, 6, [r("06:00", "23:00")]);
    const res = await copyDays(admin, s1.id, 0, [6]);
    expect(res.status).toBe(422);
    expect(res.body.error).toMatchObject({
      code: "PRICE_SOURCE_EMPTY",
      message: "Ngày này chưa có khung giá để sao chép",
    });
    expect(await dayRules(s1.id, 6)).toEqual([r("06:00", "23:00")]);
  });

  it("TC-053: nguồn có khung ngoài giờ mở cửa → 422, ngày đích không đổi", async () => {
    const { s1 } = await setup();
    await insertRules(s1.id, 1, [r("05:00", "06:00"), r("06:00", "23:00")]);
    await insertRules(s1.id, 2, [r("06:00", "12:00")]);
    await insertRules(s1.id, 3, [r("12:00", "23:00")]);
    const before = await rulesOf([s1.id]);
    const res = await copyDays(admin, s1.id, 1, [2, 3]);
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("PRICE_OUTSIDE_OPENING_HOURS");
    expect(res.body.error.message).toBe(
      "Khung 05:00 – 06:00 nằm ngoài giờ mở cửa 06:00 – 23:00, hãy sửa ngày nguồn trước",
    );
    expect(await rulesOf([s1.id])).toEqual(before);
  });

  it("TC-054: Thứ 7 sang Chủ nhật", async () => {
    const { s1 } = await setup();
    await insertRules(s1.id, 6, [r("06:00", "23:00", 350_000)]);
    expect((await copyDays(admin, s1.id, 6, [0])).status).toBe(200);
    expect(await dayRules(s1.id, 0)).toEqual([r("06:00", "23:00", 350_000)]);
  });
});

describe("copy-targets, copy-courts (TC-060..TC-068)", () => {
  it("TC-060: chỉ sân cùng môn, mọi cụm, trừ sân nguồn; có cờ trạng thái", async () => {
    const { s1, s2, s3, cl, pickleball } = await setup();
    await prisma.court.update({ where: { id: s2.id }, data: { isActive: false } });
    const venueB = await createVenue({ openTime: "07:00", closeTime: "22:00", isActive: false });
    const s5 = await createCourt(venueB.id, pickleball.id, { name: "Sân 5", withPrices: false });
    await insertRules(s1.id, 1, [r("06:00", "23:00")]);
    await insertRules(s3.id, 1, R);
    await insertRules(s3.id, 2, R);

    const res = await copyTargets(admin, s1.id);
    expect(res.status).toBe(200);
    const items: { id: number }[] = res.body.data;
    const ids = items.map((x) => x.id);
    expect(ids).toEqual(expect.arrayContaining([s2.id, s3.id, s5.id]));
    expect(ids).toHaveLength(3);
    expect(ids).not.toContain(s1.id);
    expect(ids).not.toContain(cl.id);
    const find = (id: number) => items.find((x) => x.id === id);
    expect(find(s2.id)).toMatchObject({ isActive: false, sameVenue: true, ruleCount: 0 });
    expect(find(s3.id)).toMatchObject({ ruleCount: 4, fitsOpeningHours: true, sameVenue: true });
    expect(find(s5.id)).toEqual({
      id: s5.id,
      name: "Sân 5",
      isActive: true,
      venue: {
        id: venueB.id,
        name: venueB.name,
        openTime: "07:00",
        closeTime: "22:00",
        isActive: false,
      },
      sameVenue: false,
      ruleCount: 0,
      fitsOpeningHours: false,
    });
  });

  it("TC-061: sao chép 7 ngày sang 2 sân, khung cũ của đích mất hết", async () => {
    const { s1, s2, s3 } = await setup();
    // 11 khung: T2–T6 mỗi ngày 2 khung, T7 1 khung, CN trống
    for (const d of [1, 2, 3, 4, 5]) await insertRules(s1.id, d, R);
    await insertRules(s1.id, 6, [r("06:00", "23:00", 350_000)]);
    await insertRules(s3.id, 0, [r("06:00", "23:00", 99_000)]);
    await insertRules(s3.id, 1, [r("06:00", "23:00", 99_000)]);
    const source = await rulesOf([s1.id]);

    const res = await copyCourts(admin, s1.id, [s2.id, s3.id]);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ courtCount: 2, ruleCount: 22 });
    const strip = (rows: Awaited<ReturnType<typeof rulesOf>>) =>
      rows.map(({ courtId: _c, ...rest }) => rest);
    expect(strip(await rulesOf([s2.id]))).toEqual(strip(source));
    expect(strip(await rulesOf([s3.id]))).toEqual(strip(source));
    expect(await rulesOf([s1.id])).toEqual(source);
  });

  it("TC-062: có đích khác môn → 422 SPORT_MISMATCH, không đích nào đổi", async () => {
    const { s1, s3, cl } = await setup();
    await insertRules(s1.id, 1, R);
    await insertRules(s3.id, 1, [r("06:00", "23:00")]);
    await insertRules(cl.id, 1, [r("06:00", "23:00")]);
    const before = await rulesOf([s3.id, cl.id]);
    const res = await copyCourts(admin, s1.id, [s3.id, cl.id]);
    expect(res.status).toBe(422);
    expect(res.body.error).toMatchObject({
      code: "SPORT_MISMATCH",
      message: "Chỉ sao chép được sang sân con cùng môn",
    });
    expect(await rulesOf([s3.id, cl.id])).toEqual(before);
  });

  it("TC-063: đích không tồn tại / là chính sân nguồn → 422 INVALID_TARGET_COURT", async () => {
    const { s1, s3 } = await setup();
    await insertRules(s1.id, 1, R);
    await insertRules(s3.id, 1, [r("06:00", "23:00")]);
    const before = await rulesOf([s3.id]);
    for (const targets of [[s3.id, 999999], [s1.id], [s3.id, s1.id]]) {
      const res = await copyCourts(admin, s1.id, targets);
      expect(res.status).toBe(422);
      expect(res.body.error).toMatchObject({
        code: "INVALID_TARGET_COURT",
        message: "Danh sách sân con không hợp lệ, vui lòng tải lại",
      });
    }
    expect(await rulesOf([s3.id])).toEqual(before);
  });

  it("TC-064: sân nguồn chưa có khung → 422 PRICE_SOURCE_EMPTY, đích không bị xoá", async () => {
    const { s2, s3 } = await setup();
    await insertRules(s2.id, 1, R);
    const res = await copyCourts(admin, s3.id, [s2.id]);
    expect(res.status).toBe(422);
    expect(res.body.error).toMatchObject({
      code: "PRICE_SOURCE_EMPTY",
      message: "Sân con chưa có bảng giá để sao chép",
    });
    expect(await dayRules(s2.id, 1)).toEqual(R);
  });

  it("TC-065: giờ mở cửa cụm đích – gom lỗi mọi đích, không đích nào đổi", async () => {
    const { s1, s3, pickleball } = await setup();
    const venueB = await createVenue({ openTime: "07:00", closeTime: "22:00" });
    const venueC = await createVenue({ openTime: "06:00", closeTime: "22:00" });
    const s5 = await createCourt(venueB.id, pickleball.id, { name: "Sân 5", withPrices: false });
    const s6 = await createCourt(venueC.id, pickleball.id, { name: "Sân 6", withPrices: false });
    await insertRules(s1.id, 1, [r("06:00", "07:00"), r("07:00", "23:00")]);
    await insertRules(s3.id, 1, [r("06:00", "23:00", 99_000)]);
    const before = await rulesOf([s3.id, s5.id, s6.id]);

    const res = await copyCourts(admin, s1.id, [s3.id, s5.id, s6.id]);
    expect(res.status).toBe(422);
    const details = [
      `Sân 5 (${venueB.name}): khung 06:00 – 07:00 nằm ngoài giờ mở cửa`,
      `Sân 5 (${venueB.name}): khung 07:00 – 23:00 nằm ngoài giờ mở cửa`,
      `Sân 6 (${venueC.name}): khung 07:00 – 23:00 nằm ngoài giờ mở cửa`,
    ].map((message) => ({ field: "targetCourtIds", message }));
    expect(res.body.error).toEqual({
      code: "PRICE_OUTSIDE_OPENING_HOURS",
      message: details[0]!.message,
      details,
    });
    expect(await rulesOf([s3.id, s5.id, s6.id])).toEqual(before);
  });

  it("TC-066: sang cụm khác / sân ngừng / cụm ngừng; khung ngoài giờ cụm nguồn vẫn chép được", async () => {
    const { s1, s2, pickleball } = await setup();
    await prisma.court.update({ where: { id: s2.id }, data: { isActive: false } });
    const venueB = await createVenue({ openTime: "07:00", closeTime: "22:00", isActive: false });
    const s5 = await createCourt(venueB.id, pickleball.id, { name: "Sân 5", withPrices: false });
    await insertRules(s1.id, 1, [r("07:00", "22:00")]);
    const res = await copyCourts(admin, s1.id, [s5.id, s2.id]);
    expect(res.status).toBe(200);
    expect(await dayRules(s5.id, 1)).toEqual([r("07:00", "22:00")]);
    expect(await dayRules(s2.id, 1)).toEqual([r("07:00", "22:00")]);

    // Q-QA-07: khung 05:00–06:00 ngoài giờ cụm nguồn (06:00) nhưng trong giờ cụm đích (05:00)
    const early = await createVenue({ openTime: "05:00", closeTime: "23:00" });
    const s7 = await createCourt(early.id, pickleball.id, { name: "Sân 7", withPrices: false });
    await insertRules(s1.id, 2, [r("05:00", "06:00"), r("06:00", "23:00")]);
    const res2 = await copyCourts(admin, s1.id, [s7.id]);
    expect(res2.status).toBe(200);
    expect(await dayRules(s7.id, 2)).toEqual([r("05:00", "06:00"), r("06:00", "23:00")]);
  });

  it("TC-067: nguồn không tồn tại được báo trước đích không hợp lệ", async () => {
    const res = await copyCourts(admin, 999999, [999998]);
    expect(res.status).toBe(404);
    expect(res.body.error).toMatchObject(COURT_NOT_FOUND);
  });

  it("TC-068: biên 50 đích × 7 ngày × 48 khung = 16.800 dòng", async () => {
    const { s1, venue, pickleball } = await setup({ openTime: "00:00", closeTime: "24:00" });
    const hhmm = (m: number) =>
      m === 1440
        ? "24:00"
        : `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
    const full = Array.from({ length: 48 }, (_, i) => r(hhmm(i * 30), hhmm(i * 30 + 30)));
    for (let d = 0; d <= 6; d++) await insertRules(s1.id, d, full);
    const targets: number[] = [];
    for (let i = 0; i < 50; i++) {
      const c = await createCourt(venue.id, pickleball.id, {
        name: `Sân đích ${i}`,
        withPrices: false,
      });
      targets.push(c.id);
    }
    const started = Date.now();
    const res = await copyCourts(admin, s1.id, targets);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ courtCount: 50, ruleCount: 16_800 });
    expect(Date.now() - started).toBeLessThan(10_000);
    expect(await prisma.priceRule.count({ where: { courtId: { in: targets } } })).toBe(16_800);
  }, 60_000);
});
