import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ensureTestDatabase } from "../../test/db";
import { cleanupVenueData, createCourt, createSport, createVenue } from "../../test/venueFixtures";
import { LOCK_WAIT_TIMEOUT_SECONDS, prisma } from "./prisma";
import { isDeadlock, isLockWaitTimeout, isTransactionTimeout } from "./prismaErrors";

// BE-3b (design 2.12): isDeadlock nhận đúng lỗi THẬT của Prisma 7 + adapter MariaDB khi MySQL báo
// deadlock (1213), và không nhận lock wait timeout (1205); isLockWaitTimeout / isTransactionTimeout
// nhận đúng lỗi thật 1205 / P2028 (→ 503 SERVER_BUSY). Cần MySQL test.

let courtA = 0;
let courtB = 0;

const deferred = () => {
  let resolve: () => void = () => undefined;
  const promise = new Promise<void>((r) => {
    resolve = r;
  });
  return { promise, resolve };
};

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  const sport = await createSport();
  const venue = await createVenue();
  courtA = (await createCourt(venue.id, sport.id, { name: "Sân A", withPrices: false })).id;
  courtB = (await createCourt(venue.id, sport.id, { name: "Sân B", withPrices: false })).id;
});

afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

describe("isDeadlock với lỗi thật", () => {
  it("hai transaction khoá chéo hai dòng courts → một bên nhận lỗi deadlock, isDeadlock = true", async () => {
    const aLocked = deferred();
    const bLocked = deferred();

    const lockBoth = (first: number, second: number, mine: () => void, other: Promise<void>) =>
      prisma.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT id FROM courts WHERE id = ${first} FOR UPDATE`;
          mine();
          await other;
          await tx.$queryRaw`SELECT id FROM courts WHERE id = ${second} FOR UPDATE`;
        },
        { timeout: 15_000 },
      );

    const results = await Promise.allSettled([
      lockBoth(courtA, courtB, aLocked.resolve, bLocked.promise),
      lockBoth(courtB, courtA, bLocked.resolve, aLocked.promise),
    ]);
    const failed = results.filter((r) => r.status === "rejected");
    expect(failed).toHaveLength(1);
    const reason: unknown = failed[0]?.status === "rejected" ? failed[0].reason : undefined;
    expect(isDeadlock(reason)).toBe(true);
  });

  it("chờ khoá quá lâu (1205) → isDeadlock = false", async () => {
    const held = deferred();
    const release = deferred();
    const holder = prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM courts WHERE id = ${courtA} FOR UPDATE`;
        held.resolve();
        await release.promise;
      },
      { timeout: 15_000 },
    );
    await held.promise;

    const waiter = prisma
      .$transaction(
        async (tx) => {
          await tx.$executeRaw`SET SESSION innodb_lock_wait_timeout = 1`;
          try {
            await tx.$queryRaw`SELECT id FROM courts WHERE id = ${courtA} FOR UPDATE`;
          } finally {
            await tx.$executeRaw`SET SESSION innodb_lock_wait_timeout = ${LOCK_WAIT_TIMEOUT_SECONDS}`.catch(
              () => undefined,
            );
          }
        },
        { timeout: 15_000 },
      )
      .catch((e: unknown) => e);

    const err = await waiter;
    release.resolve();
    await holder;
    expect(err).toBeInstanceOf(Error);
    expect(isDeadlock(err)).toBe(false);
    expect(isLockWaitTimeout(err)).toBe(true);
    expect(isTransactionTimeout(err)).toBe(false);
  });

  it(`mọi kết nối của app chờ khoá tối đa ${LOCK_WAIT_TIMEOUT_SECONDS} giây (initSql)`, async () => {
    // Đọc trong transaction để chắc chắn là một kết nối lấy từ pool của app
    const rows = await prisma.$transaction(
      (tx) => tx.$queryRaw<{ v: unknown }[]>`SELECT @@SESSION.innodb_lock_wait_timeout AS v`,
    );
    expect(Number(rows[0]?.v)).toBe(LOCK_WAIT_TIMEOUT_SECONDS);
  });

  it("transaction quá timeout → lỗi thật là P2028, isTransactionTimeout = true", async () => {
    const err = await prisma
      .$transaction(
        async (tx) => {
          await new Promise((resolve) => setTimeout(resolve, 300));
          await tx.$queryRaw`SELECT 1`;
        },
        { timeout: 100 },
      )
      .catch((e: unknown) => e);
    expect(isTransactionTimeout(err)).toBe(true);
    expect(isLockWaitTimeout(err)).toBe(false);
    expect(isDeadlock(err)).toBe(false);
  });
});
