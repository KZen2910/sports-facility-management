import { describe, expect, it } from "vitest";
import {
  ACTIVE_RECURRING_LIMIT,
  RECURRING_DEFAULT_WEEKS,
  RECURRING_MAX_WEEKS,
  RECURRING_MESSAGES,
  RECURRING_MIN_WEEKS,
  createRecurringSchema,
  recurringIdParamSchema,
  recurringPreviewQuerySchema,
} from "./recurring.schema";

// recurring TC-093 (design 2.1): schema Zod và hằng số. Câu lỗi của slot (courtId, startAt, endAt)
// dùng lại booking.schema (booking.schema.test.ts vẫn kiểm).

const SLOT = {
  courtId: 5,
  startAt: "2026-11-17T11:00:00.000Z",
  endAt: "2026-11-17T12:30:00.000Z",
};
const QUERY = { courtId: "5", startAt: SLOT.startAt, endAt: SLOT.endAt };

const issuesOf = (r: {
  success: boolean;
  error?: { issues: { path: PropertyKey[]; message: string }[] };
}) => (r.error?.issues ?? []).map((i) => ({ field: i.path.join("."), message: i.message }));

describe("hằng số", () => {
  it("2..12, mặc định 4, tối đa 3 chuỗi; câu thông báo", () => {
    expect([RECURRING_MIN_WEEKS, RECURRING_MAX_WEEKS, RECURRING_DEFAULT_WEEKS]).toEqual([2, 12, 4]);
    expect(ACTIVE_RECURRING_LIMIT).toBe(3);
    expect(RECURRING_MESSAGES).toEqual({
      weeksInvalid: "Số tuần từ 2 đến 12",
      totalInvalid: "Tổng tiền không hợp lệ",
    });
  });
});

describe("createRecurringSchema (body)", () => {
  it.each([1, 13, 0, -2, 2.5, "4", "abc", null, undefined, [4], true])(
    "weeks = %j → lỗi weeks",
    (weeks) => {
      const r = createRecurringSchema.safeParse({ ...SLOT, weeks });
      expect(r.success).toBe(false);
      expect(issuesOf(r)).toContainEqual({ field: "weeks", message: "Số tuần từ 2 đến 12" });
    },
  );

  it.each([2, 8, 12])("weeks = %d → hợp lệ", (weeks) => {
    expect(createRecurringSchema.safeParse({ ...SLOT, weeks }).success).toBe(true);
  });

  it.each(["03600000", "3600000.00", "-1", "3.6e6", 3600000, "", "123456789012345", null])(
    "expectedTotal = %j → lỗi expectedTotal",
    (expectedTotal) => {
      const r = createRecurringSchema.safeParse({ ...SLOT, weeks: 8, expectedTotal });
      expect(r.success).toBe(false);
      expect(issuesOf(r)).toEqual([{ field: "expectedTotal", message: "Tổng tiền không hợp lệ" }]);
    },
  );

  it("expectedTotal tuỳ chọn; '0', 14 chữ số hợp lệ", () => {
    expect(createRecurringSchema.safeParse({ ...SLOT, weeks: 8 }).success).toBe(true);
    for (const t of ["0", "3600000", "12345678901234"]) {
      expect(createRecurringSchema.safeParse({ ...SLOT, weeks: 8, expectedTotal: t }).success).toBe(
        true,
      );
    }
  });

  it("trường lạ (userId, status, dayOfWeek, startTime, startDate, totalPrice…) bị bỏ (Q16)", () => {
    const r = createRecurringSchema.safeParse({
      ...SLOT,
      weeks: 8,
      userId: 99,
      status: "CANCELLED",
      totalPrice: "1",
      recurringId: 999,
      dayOfWeek: 5,
      startTime: "07:00",
      endTime: "08:00",
      startDate: "2026-11-20",
      pricePerSession: "1",
    });
    expect(r.success).toBe(true);
    expect(Object.keys(r.data ?? {}).sort()).toEqual(["courtId", "endAt", "startAt", "weeks"]);
  });

  it("dùng lại checkSlot: endAt ≤ startAt, lệch mốc 30 phút → 400 như đặt một lần", () => {
    const r = createRecurringSchema.safeParse({
      ...SLOT,
      startAt: "2026-11-17T11:10:00.000Z",
      weeks: 8,
    });
    expect(issuesOf(r).map((i) => i.field)).toContain("startAt");
    const r2 = createRecurringSchema.safeParse({ ...SLOT, endAt: SLOT.startAt, weeks: 8 });
    expect(issuesOf(r2).map((i) => i.field)).toContain("endAt");
  });
});

describe("recurringPreviewQuerySchema (query)", () => {
  it.each(["1", "13", "0", "-2", "2.5", "abc", "", "1e1", " 4", ["4", "5"], undefined])(
    "weeks = %j → lỗi weeks",
    (weeks) => {
      const r = recurringPreviewQuerySchema.safeParse({ ...QUERY, weeks });
      expect(r.success).toBe(false);
      expect(issuesOf(r)).toContainEqual({ field: "weeks", message: "Số tuần từ 2 đến 12" });
    },
  );

  it.each([
    ["2", 2],
    ["12", 12],
    ["08", 8],
  ])("weeks = %s → %d", (weeks, n) => {
    const r = recurringPreviewQuerySchema.safeParse({ ...QUERY, weeks });
    expect(r.success).toBe(true);
    expect(r.data?.weeks).toBe(n);
  });
});

describe("recurringIdParamSchema", () => {
  it.each(["abc", "0", "-1", "1.5", "2147483648", "1e1"])("id = %s → 'Mã không hợp lệ'", (id) => {
    const r = recurringIdParamSchema.safeParse({ id });
    expect(r.success).toBe(false);
    expect(issuesOf(r)[0]?.message).toBe("Mã không hợp lệ");
  });
  it("id = '12' → 12", () => {
    expect(recurringIdParamSchema.safeParse({ id: "12" }).data).toEqual({ id: 12 });
  });
});
