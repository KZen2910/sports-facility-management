import { describe, expect, it } from "vitest";
import {
  BOOKING_MESSAGES,
  MAX_DAYS_AHEAD,
  MAX_DURATION_MINUTES,
  MAX_STORED_BOOKING_MINUTES,
  MIN_DURATION_MINUTES,
  SLOT_MINUTES,
  UPCOMING_BOOKING_LIMIT,
  createBookingSchema,
  quoteQuerySchema,
} from "./booking.schema";
import { courtIdParamSchema } from "../../lib/commonSchemas";

// Schema Zod của đặt sân và báo giá (design booking 2.1): booking TC-004..TC-007, TC-104.
// "Ngày mai 18:00–19:00 giờ VN" = 11:00Z–12:00Z 13/11/2026.

const START = "2026-11-13T11:00:00.000Z";
const END = "2026-11-13T12:00:00.000Z";
const valid = { courtId: 5, startAt: START, endAt: END };

const issuesOf = (input: unknown) => {
  const r = createBookingSchema.safeParse(input);
  return r.success
    ? []
    : r.error.issues.map((i) => ({ field: i.path.join("."), message: i.message }));
};

// Thời điểm cách START n phút, dạng ISO UTC
const plus = (minutes: number) =>
  new Date(new Date(START).getTime() + minutes * 60_000).toISOString();

describe("hằng số dùng chung (TC-104, TC-124)", () => {
  it("giá trị khớp design 2.1", () => {
    expect(MIN_DURATION_MINUTES).toBe(60);
    expect(MAX_DURATION_MINUTES).toBe(240);
    expect(SLOT_MINUTES).toBe(30);
    expect(MAX_DAYS_AHEAD).toBe(13);
    expect(UPCOMING_BOOKING_LIMIT).toBe(10);
  });

  it("MAX_STORED_BOOKING_MINUTES (cận dưới thừa của câu đọc) ≥ MAX_DURATION_MINUTES (ADR-0010)", () => {
    expect(MAX_STORED_BOOKING_MINUTES).toBeGreaterThanOrEqual(MAX_DURATION_MINUTES);
    expect(MAX_STORED_BOOKING_MINUTES).toBe(240);
  });
});

describe("startAt / endAt ISO có múi giờ (TC-003, TC-004, TL-12)", () => {
  it.each(["2026-11-13T11:00:00Z", "2026-11-13T11:00:00.000Z", "2026-11-13T18:00:00+07:00"])(
    "%s → nhận, cùng một thời điểm",
    (startAt) => {
      const r = createBookingSchema.safeParse({ ...valid, startAt });
      expect(r.success).toBe(true);
      expect(r.data?.startAt.toISOString()).toBe(START);
    },
  );

  it.each([
    ["không múi giờ", "2026-11-13T18:00:00"],
    ["số mili giây", 1763031600000],
    ["chỉ năm", "2026"],
    ["chỉ ngày", "2026-11-13"],
    ["kiểu VN", "13/11/2026 18:00"],
    ["ngày không có thật", "2026-02-30T11:00:00Z"],
    ["chuỗi rỗng", ""],
    ["null", null],
    ["thiếu", undefined],
  ])("%s → 400 tại startAt", (_n, startAt) => {
    const issues = issuesOf({ ...valid, startAt });
    expect(issues).toContainEqual({ field: "startAt", message: BOOKING_MESSAGES.instantInvalid });
  });
});

describe("mốc 30 phút và kết thúc sau bắt đầu (TC-005, Q-QA-03)", () => {
  it.each([
    ["18:15", "2026-11-13T11:15:00.000Z", plus(75)],
    ["18:00:30", "2026-11-13T11:00:30.000Z", plus(60)],
    ["18:00:00.001", "2026-11-13T11:00:00.001Z", plus(60)],
    ["+05:45", "2026-11-13T18:00:00+05:45", "2026-11-13T13:15:00+00:00"],
  ])("bắt đầu %s → 400 tại startAt", (_n, startAt, endAt) => {
    expect(issuesOf({ ...valid, startAt, endAt })).toContainEqual({
      field: "startAt",
      message: BOOKING_MESSAGES.slotMark,
    });
  });

  it.each([59, 75, 241])("%i phút (chỉ endAt sai mốc) → 400 tại endAt", (minutes) => {
    expect(issuesOf({ ...valid, endAt: plus(minutes) })).toEqual([
      { field: "endAt", message: BOOKING_MESSAGES.slotMark },
    ]);
  });

  it("endAt = startAt, endAt < startAt → 'Giờ kết thúc phải sau giờ bắt đầu'", () => {
    expect(issuesOf({ ...valid, endAt: START })).toEqual([
      { field: "endAt", message: BOOKING_MESSAGES.endAfterStart },
    ]);
    expect(issuesOf({ ...valid, endAt: plus(-60) })).toEqual([
      { field: "endAt", message: BOOKING_MESSAGES.endAfterStart },
    ]);
  });

  it.each([30, 60, 240, 270, 300])(
    "%i phút (bội 30) qua schema; thời lượng do service kiểm (422)",
    (minutes) => {
      expect(issuesOf({ ...valid, endAt: plus(minutes) })).toEqual([]);
    },
  );
});

describe("courtId (TC-006, Q-QA-04)", () => {
  it.each([
    ["abc", "abc"],
    ["0", 0],
    ["-1", -1],
    ["1.5", 1.5],
    ["tràn INT", 2147483648],
    ["chuỗi tràn INT", "2147483648"],
    ["null", null],
    ["thiếu", undefined],
    ["true", true],
    ["[5]", [5]],
    ["0x10", "0x10"],
    ["1e1", "1e1"],
    ["' 5 '", " 5 "],
    ["chuỗi rỗng", ""],
  ])("%s → 400 tại courtId", (_n, courtId) => {
    const issues = issuesOf({ ...valid, courtId });
    expect(issues.map((i) => i.field)).toContain("courtId");
    expect(issues.find((i) => i.field === "courtId")?.message).toBe(BOOKING_MESSAGES.idInvalid);
  });

  it('"5" (chuỗi số) → nhận, thành số 5; 2147483647 → nhận', () => {
    expect(createBookingSchema.parse({ ...valid, courtId: "5" }).courtId).toBe(5);
    expect(createBookingSchema.parse({ ...valid, courtId: 2147483647 }).courtId).toBe(2147483647);
  });
});

describe("expectedPrice (TC-007, Q-QA-05)", () => {
  it.each(["300000.00", "-1", "", "1e5", "abc", "1000000000000", 300000, "0300000", " 300000"])(
    "%s → 400 'Giá không hợp lệ'",
    (expectedPrice) => {
      expect(issuesOf({ ...valid, expectedPrice })).toEqual([
        { field: "expectedPrice", message: BOOKING_MESSAGES.priceInvalid },
      ]);
    },
  );

  it.each(["0", "300000", "999999999999"])("%s → nhận", (expectedPrice) => {
    expect(createBookingSchema.parse({ ...valid, expectedPrice }).expectedPrice).toBe(
      expectedPrice,
    );
  });

  it("thiếu → không kiểm (TL-1)", () => {
    expect(createBookingSchema.parse(valid).expectedPrice).toBeUndefined();
  });
});

describe("trường lạ bị bỏ (TC-008, BR-09)", () => {
  it("userId, totalPrice, status, recurringId, id, createdAt không có trong kết quả", () => {
    const out = createBookingSchema.parse({
      ...valid,
      userId: 2,
      totalPrice: "1",
      status: "CANCELLED",
      recurringId: 1,
      id: 999999,
      createdAt: "2020-01-01T00:00:00Z",
    });
    expect(Object.keys(out).sort()).toEqual(["courtId", "endAt", "startAt"]);
  });
});

describe("quoteQuerySchema và courtIdParamSchema (TC-104, TC-092)", () => {
  it('query chuỗi courtId "5" → 5; expectedPrice trong query bị bỏ', () => {
    const out = quoteQuerySchema.parse({
      courtId: "5",
      startAt: START,
      endAt: END,
      expectedPrice: "1",
    });
    expect(out).toEqual({ courtId: 5, startAt: new Date(START), endAt: new Date(END) });
  });

  it("courtId dạng mảng (?courtId=1&courtId=2) → lỗi, không ném", () => {
    expect(
      quoteQuerySchema.safeParse({ courtId: ["1", "2"], startAt: START, endAt: END }).success,
    ).toBe(false);
  });

  it.each(["abc", "0", "-1", "1.5", "2147483648", "1e1", " "])(":id = %s → lỗi", (id) => {
    expect(courtIdParamSchema.safeParse({ id }).success).toBe(false);
  });

  it(':id = "12" → 12', () => {
    expect(courtIdParamSchema.parse({ id: "12" })).toEqual({ id: 12 });
  });
});
