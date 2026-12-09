import { deleteBookings } from "../../../test/bookingCleanup";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { BookingStatus } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase } from "../../../test/db";
import {
  type MoveWorld,
  N0,
  mkB,
  mkD123,
  moveBody,
  moveWorld,
  postMove,
  snapshotOf,
  vn,
} from "../../../test/moveFixtures";
import { cleanupVenueData, createCourt } from "../../../test/venueFixtures";

// admin-calendar-dnd TC-031, TC-033, TC-034: thứ tự phân loại lỗi BR-08
// (400 → 404 → 403 demo → 409 BOOKING_CHANGED → 422 BOOKING_NOT_MOVABLE → 422 NO_CHANGE → 422 đích
// sai → 409 BOOKING_CONFLICT → 422 NO_PRICE_RULE → 409 PRICE_CHANGED). TC-032 (403 demo) nằm ở
// adminMove.demo.int.test.ts vì cần DEMO_READONLY_EMAILS.

let w: MoveWorld;
const courtIds = () => [w.A1.id, w.A2.id, w.A3.id, w.A4.id, w.A5.id, w.B1.id];
const to = (courtId: number, date: string, time: string) => ({ courtId, date, time });

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await moveWorld();
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(N0);
});
afterEach(async () => {
  vi.useRealTimers();
  await deleteBookings({ where: { courtId: { in: courtIds() } } });
});
afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

const codeOf = (res: { body: { error?: { code: string } } }) => res.body.error?.code;

describe("TC-031: Zod chạy trước 404", () => {
  it("đơn không tồn tại và body sai → 400, không phải 404", async () => {
    const res = await postMove(w.QL.cookie, 2_000_000_000, { courtId: -1 });
    expect(res.status).toBe(400);
    expect(codeOf(res)).toBe("BAD_REQUEST");
  });
});

describe("TC-033: BOOKING_CHANGED → BOOKING_NOT_MOVABLE → NO_CHANGE", () => {
  it("đơn CANCELLED + expected CONFIRMED → BOOKING_CHANGED", async () => {
    const d = await mkD123(w, { status: BookingStatus.CANCELLED });
    const body = moveBody(
      { ...d, status: BookingStatus.CONFIRMED },
      to(w.A2.id, "2026-12-10", "18:00"),
    );
    expect(codeOf(await postMove(w.QL.cookie, d.id, body))).toBe("BOOKING_CHANGED");
  });
  it("đơn CHECKED_IN + đích = chỗ cũ → BOOKING_NOT_MOVABLE (không phải NO_CHANGE)", async () => {
    const d = await mkD123(w, { status: BookingStatus.CHECKED_IN });
    const body = moveBody(d, to(w.A1.id, "2026-12-09", "18:00"));
    expect(codeOf(await postMove(w.QL.cookie, d.id, body))).toBe("BOOKING_NOT_MOVABLE");
  });
});

describe("TC-034: tổ hợp nhiều lỗi trả đúng lỗi đứng trước", () => {
  it("(a) khác môn + trùng giờ → SPORT_MISMATCH", async () => {
    await mkB({ userId: w.KB.user.id, courtId: w.A3.id, startAt: vn("2026-12-10", "18:00") });
    const d = await mkD123(w);
    const res = await postMove(w.QL.cookie, d.id, moveBody(d, to(w.A3.id, "2026-12-10", "18:00")));
    expect(codeOf(res)).toBe("SPORT_MISMATCH");
  });

  it("(b) ngoài giờ mở cửa + trùng giờ → OUTSIDE_OPENING_HOURS", async () => {
    await mkB({ userId: w.KB.user.id, courtId: w.A2.id, startAt: vn("2026-12-10", "05:30") });
    const d = await mkD123(w);
    const res = await postMove(w.QL.cookie, d.id, moveBody(d, to(w.A2.id, "2026-12-10", "05:30")));
    expect(codeOf(res)).toBe("OUTSIDE_OPENING_HOURS");
  });

  it("(c) trùng giờ + thiếu giá → BOOKING_CONFLICT", async () => {
    const bare = await createCourt(w.A.id, w.pickleball.id, {
      name: "Sân thiếu giá",
      withPrices: false,
    });
    await mkB({ userId: w.KB.user.id, courtId: bare.id, startAt: vn("2026-12-10", "18:00") });
    const d = await mkD123(w);
    const res = await postMove(w.QL.cookie, d.id, moveBody(d, to(bare.id, "2026-12-10", "18:00")));
    expect(codeOf(res)).toBe("BOOKING_CONFLICT");
  });

  it("(d) thiếu giá + expectedPrice sai → NO_PRICE_RULE", async () => {
    const bare = await createCourt(w.A.id, w.pickleball.id, {
      name: "Sân thiếu giá 2",
      withPrices: false,
    });
    const d = await mkD123(w);
    const before = await snapshotOf(d.id);
    const res = await postMove(
      w.QL.cookie,
      d.id,
      moveBody(d, to(bare.id, "2026-12-10", "18:00"), "1"),
    );
    expect(codeOf(res)).toBe("NO_PRICE_RULE");
    expect(await snapshotOf(d.id)).toEqual(before);
  });

  it("(e) giá hợp lệ nhưng expectedPrice sai → PRICE_CHANGED (cuối cùng)", async () => {
    const d = await mkD123(w);
    const res = await postMove(
      w.QL.cookie,
      d.id,
      moveBody(d, to(w.A2.id, "2026-12-10", "18:00"), "1"),
    );
    expect(codeOf(res)).toBe("PRICE_CHANGED");
  });
});
