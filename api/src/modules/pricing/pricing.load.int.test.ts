import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Prisma } from "../../generated/prisma/client";
import { Role } from "../../generated/prisma/enums";
import { LOCK_WAIT_TIMEOUT_SECONDS, prisma } from "../../lib/prisma";
import { getDeadlockRetryCount, resetDeadlockRetryCount } from "../../lib/transaction";
import { minutesToHhmm } from "../../utils/time";
import { createUser, ensureTestDatabase } from "../../../test/db";
import { at, copyCourts, postBooking } from "../../../test/pricingFixtures";
import {
  cleanupVenueData,
  cookieFor,
  createCourt,
  createSport,
  createVenue,
} from "../../../test/venueFixtures";

// L1 (review bảo mật, design 2.7): copy-courts tải tối đa – 1 nguồn × 50 sân đích (giới hạn Zod),
// 7 ngày × 48 khung 30 phút = 16.800 dòng ghi, cộng 16.800 dòng cũ của các đích phải xoá.
//
// Ngưỡng: cả request (đọc nháp + khoá + xoá + ghi + commit) phải xong dưới
// COPY_MAX_MS = LOCK_WAIT_TIMEOUT_SECONDS × 1.000 / 2 = 2,5 giây. Lý do: một đơn đặt sân vào đúng
// sân đích phải chờ khoá dòng sân suốt lúc sao chép; chờ quá LOCK_WAIT_TIMEOUT_SECONDS sẽ thành
// 503. Giữ khoá dưới một nửa thời gian chờ để còn dư cho máy CI chậm. Cần MySQL test.

const TARGETS = 50;
const SLOTS_PER_DAY = 48;
const RULES_PER_COURT = 7 * SLOTS_PER_DAY;
const COPY_MAX_MS = (LOCK_WAIT_TIMEOUT_SECONDS * 1_000) / 2;
const TUE = 2;

let admin = "";
let customer = "";
let sourceId = 0;
let targetIds: number[] = [];

// 7 ngày × 48 khung 30 phút, giá khác nhau theo ngày / khung để kiểm tra sao chép đúng
const fullWeek = (courtId: number, base: number): Prisma.PriceRuleCreateManyInput[] =>
  [0, 1, 2, 3, 4, 5, 6].flatMap((dayOfWeek) =>
    Array.from({ length: SLOTS_PER_DAY }, (_, i) => ({
      courtId,
      dayOfWeek,
      startTime: minutesToHhmm(i * 30),
      endTime: minutesToHhmm((i + 1) * 30),
      pricePerHour: new Prisma.Decimal(base + dayOfWeek * 10_000 + i * 1_000),
    })),
  );

const countRules = (courtIds: number[]) =>
  prisma.priceRule.count({ where: { courtId: { in: courtIds } } });

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  admin = cookieFor(await createUser({ role: Role.ADMIN }));
  customer = cookieFor(await createUser({ role: Role.CUSTOMER }));

  const sport = await createSport();
  const venue = await createVenue({ openTime: "00:00", closeTime: "24:00" });
  const source = await createCourt(venue.id, sport.id, { name: "Nguồn", withPrices: false });
  sourceId = source.id;
  await prisma.priceRule.createMany({ data: fullWeek(sourceId, 100_000) });

  targetIds = [];
  for (let i = 0; i < TARGETS; i++) {
    const court = await createCourt(venue.id, sport.id, {
      name: `Sân ${i + 1}`,
      withPrices: false,
    });
    targetIds.push(court.id);
  }
}, 60_000);

beforeEach(async () => {
  resetDeadlockRetryCount();
  // Mỗi đích có sẵn bảng giá đầy đủ (giá khác nguồn) để lần sao chép phải xoá 16.800 dòng cũ
  await prisma.priceRule.deleteMany({ where: { courtId: { in: targetIds } } });
  await prisma.priceRule.createMany({ data: targetIds.flatMap((id) => fullWeek(id, 500_000)) });
}, 30_000);

afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

describe(`copy-courts tải tối đa (${TARGETS} sân × 7 ngày × ${SLOTS_PER_DAY} khung)`, () => {
  it(`xong dưới ${COPY_MAX_MS} ms, đủ ${TARGETS * RULES_PER_COURT} dòng, giống hệt nguồn`, async () => {
    expect(await countRules(targetIds)).toBe(TARGETS * RULES_PER_COURT);

    const started = performance.now();
    const res = await copyCourts(admin, sourceId, targetIds);
    const elapsed = Math.round(performance.now() - started);
    // Ghi số đo vào log test để theo dõi xu hướng (không phải log của app)
    // eslint-disable-next-line no-console
    console.info(`[L1] copy-courts ${TARGETS} sân × ${RULES_PER_COURT} khung: ${elapsed} ms`);

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      courtCount: TARGETS,
      ruleCount: TARGETS * RULES_PER_COURT,
    });
    expect(elapsed).toBeLessThan(COPY_MAX_MS);

    expect(await countRules(targetIds)).toBe(TARGETS * RULES_PER_COURT);
    const pick = (courtId: number) =>
      prisma.priceRule
        .findMany({
          where: { courtId },
          orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }],
          select: { dayOfWeek: true, startTime: true, endTime: true, pricePerHour: true },
        })
        .then((rows) => rows.map((x) => ({ ...x, pricePerHour: x.pricePerHour.toString() })));
    const expected = await pick(sourceId);
    expect(await pick(targetIds[0]!)).toEqual(expected);
    expect(await pick(targetIds[TARGETS - 1]!)).toEqual(expected);
    expect(getDeadlockRetryCount()).toBe(0);
  });

  it("đặt sân vào sân đích đúng lúc sao chép lớn → chờ khoá rồi 201 (không 503), giá cũ hoặc giá nguồn", async () => {
    const target = targetIds[TARGETS - 1]!;
    // 16:00–17:00 thứ Ba = 2 khung (i = 32, 33): đích 500.000 + 20.000 + {32.000, 33.000};
    // nguồn 100.000 + 20.000 + {32.000, 33.000}; mỗi khung 30 phút = nửa giá giờ
    const oldPrice = (552_000 + 553_000) / 2;
    const newPrice = (152_000 + 153_000) / 2;

    const [copy, booking] = await Promise.all([
      copyCourts(admin, sourceId, targetIds),
      postBooking(customer, target, at(TUE, 16), at(TUE, 17)),
    ]);
    expect(copy.status).toBe(200);
    expect(booking.status).toBe(201);
    expect([String(oldPrice), String(newPrice)]).toContain(booking.body.data.totalPrice);
    expect(getDeadlockRetryCount()).toBe(0);
  });
});
