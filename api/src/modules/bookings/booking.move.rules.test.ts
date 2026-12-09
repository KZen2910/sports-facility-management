import { describe, expect, it } from "vitest";
import { BookingStatus } from "../../generated/prisma/enums";
import { AppError } from "../../lib/errors";
import {
  type MoveTargetInfo,
  assertMoveTarget,
  isMovable,
  isOnMoveStep,
  isWithinMoveWindow,
  sameSpot,
} from "./booking.move.rules";

// admin-calendar-dnd TC-041..TC-045: quy tắc thuần của dời đơn, không cần MySQL.
// Hôm nay Thứ Hai 07/12/2026 10:00 giờ VN.
const NOW = new Date("2026-12-07T03:00:00.000Z");
const vn = (date: string, time: string) => new Date(`${date}T${time}:00+07:00`);
const codeOf = (fn: () => void): string | null => {
  try {
    fn();
    return null;
  } catch (err) {
    if (err instanceof AppError) return err.code;
    throw err;
  }
};

describe("TC-041: isMovable (BR-01)", () => {
  const future = new Date(NOW.getTime() + 1);
  it.each([
    [BookingStatus.PENDING, future, true],
    [BookingStatus.CONFIRMED, future, true],
    [BookingStatus.CONFIRMED, NOW, false], // startAt = now: chặt
    [BookingStatus.CONFIRMED, new Date(NOW.getTime() - 1), false],
    [BookingStatus.CHECKED_IN, future, false],
    [BookingStatus.CANCELLED, future, false],
  ])("%s, startAt %s → %s", (status, startAt, expected) => {
    expect(isMovable({ status, startAt }, NOW)).toBe(expected);
  });
});

describe("TC-042: assertMoveTarget – thứ tự BR-08", () => {
  const old = { venueId: 1, sportId: 1 };
  const ok: MoveTargetInfo = {
    venueId: 1,
    sportId: 1,
    courtActive: true,
    venueActive: true,
    sportActive: true,
    openTime: "06:00",
    closeTime: "22:00",
  };
  const start = vn("2026-12-10", "18:00");
  const end = vn("2026-12-10", "19:30");
  const run = (target: Partial<MoveTargetInfo>, s = start, e = end) =>
    codeOf(() =>
      assertMoveTarget({
        oldCourt: old,
        target: { ...ok, ...target },
        startAt: s,
        endAt: e,
        now: NOW,
      }),
    );

  it("hợp lệ → không ném", () => {
    expect(run({})).toBeNull();
  });
  it("khác cụm + khác môn → COURT_NOT_IN_VENUE", () => {
    expect(run({ venueId: 2, sportId: 2 })).toBe("COURT_NOT_IN_VENUE");
  });
  it("khác môn + ngừng → SPORT_MISMATCH", () => {
    expect(run({ sportId: 2, courtActive: false })).toBe("SPORT_MISMATCH");
  });
  it.each([{ courtActive: false }, { venueActive: false }, { sportActive: false }])(
    "ngừng %o + quá khứ → COURT_UNAVAILABLE",
    (over) => {
      expect(run(over, vn("2026-12-01", "18:00"), vn("2026-12-01", "19:30"))).toBe(
        "COURT_UNAVAILABLE",
      );
    },
  );
  it("quá khứ + ngoài cửa sổ → PAST_TIME", () => {
    expect(run({}, vn("2026-12-01", "23:00"), vn("2026-12-02", "00:30"))).toBe("PAST_TIME");
  });
  it("+85 ngày + 23:00 → OUT_OF_MOVE_WINDOW (trước OUTSIDE_OPENING_HOURS)", () => {
    expect(run({}, vn("2027-03-02", "23:00"), vn("2027-03-03", "00:30"))).toBe(
      "OUT_OF_MOVE_WINDOW",
    );
  });
  it("ngoài giờ mở cửa → OUTSIDE_OPENING_HOURS", () => {
    expect(run({}, vn("2026-12-10", "21:00"), vn("2026-12-10", "22:30"))).toBe(
      "OUTSIDE_OPENING_HOURS",
    );
  });
  it("startAt = now → PAST_TIME", () => {
    expect(run({}, NOW, new Date(NOW.getTime() + 90 * 60_000))).toBe("PAST_TIME");
  });
});

describe("TC-043: cửa sổ ngày VN [hôm nay, +84]", () => {
  it.each([
    ["2026-12-07", "10:00", NOW, true],
    ["2027-03-01", "10:00", NOW, true], // +84
    ["2027-03-02", "10:00", NOW, false], // +85
    ["2026-12-06", "23:00", NOW, false],
    // 23:59 VN và 00:00 VN: nửa đêm VN khác nửa đêm UTC
    ["2027-03-01", "23:30", vn("2026-12-07", "23:59"), true],
    ["2027-03-02", "00:00", vn("2026-12-07", "23:59"), false],
    ["2027-03-02", "00:00", vn("2026-12-08", "00:00"), true],
  ])("ngày %s %s, now %s → %s", (date, time, now, expected) => {
    expect(isWithinMoveWindow(vn(date, time), now)).toBe(expected);
  });
});

describe("TC-044: giờ mở cửa với đơn 90 phút (ADR-0004)", () => {
  const run = (start: string, close = "22:00", open = "06:00") => {
    const s = vn("2026-12-10", start);
    return codeOf(() =>
      assertMoveTarget({
        oldCourt: { venueId: 1, sportId: 1 },
        target: {
          venueId: 1,
          sportId: 1,
          courtActive: true,
          venueActive: true,
          sportActive: true,
          openTime: open,
          closeTime: close,
        },
        startAt: s,
        endAt: new Date(s.getTime() + 90 * 60_000),
        now: NOW,
      }),
    );
  };
  it.each([
    ["06:00", "22:00", null],
    ["05:30", "22:00", "OUTSIDE_OPENING_HOURS"],
    ["20:30", "22:00", null],
    ["21:00", "22:00", "OUTSIDE_OPENING_HOURS"],
    ["22:30", "24:00", null], // end = 24:00
    ["23:00", "24:00", "OUTSIDE_OPENING_HOURS"], // vượt nửa đêm
  ])("start %s, đóng cửa %s → %s", (start, close, expected) => {
    expect(run(start, close)).toBe(expected);
  });
});

describe("TC-045: sameSpot, isOnMoveStep", () => {
  const a = { courtId: 1, startAt: new Date("2026-12-09T11:00:00.000Z") };
  it("cùng sân + cùng mili giây → true; lệch 1 ms hoặc khác sân → false", () => {
    expect(sameSpot(a, { ...a })).toBe(true);
    expect(sameSpot(a, { ...a, startAt: new Date(a.startAt.getTime() + 1) })).toBe(false);
    expect(sameSpot(a, { ...a, courtId: 2 })).toBe(false);
  });
  it("mốc 30 phút theo phút VN, giây = 0", () => {
    expect(isOnMoveStep(vn("2026-12-10", "18:00"))).toBe(true);
    expect(isOnMoveStep(vn("2026-12-10", "18:30"))).toBe(true);
    expect(isOnMoveStep(vn("2026-12-10", "18:15"))).toBe(false);
    expect(isOnMoveStep(new Date(vn("2026-12-10", "18:00").getTime() + 1000))).toBe(false);
    expect(isOnMoveStep(new Date(vn("2026-12-10", "18:00").getTime() + 1))).toBe(false);
  });
});
