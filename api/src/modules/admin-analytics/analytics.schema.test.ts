import { describe, expect, it } from "vitest";
import type { z } from "zod";
import {
  ANALYTICS_MESSAGES,
  exportQuerySchema,
  groupedQuerySchema,
  rangeQuerySchema,
  timeseriesQuerySchema,
} from "./analytics.schema";

// admin-analytics TC-1131..TC-1134 (kiểm dữ liệu vào, AC-01.5, BR-04, BR-05, BR-06)

const messages = (schema: z.ZodType, input: unknown): string[] => {
  const r = schema.safeParse(input);
  return r.success ? [] : r.error.issues.map((i) => i.message);
};
const ok = (schema: z.ZodType, input: unknown) => schema.safeParse(input).success;

const ALL = [
  ["rangeQuerySchema", rangeQuerySchema],
  ["groupedQuerySchema", groupedQuerySchema],
  ["timeseriesQuerySchema", timeseriesQuerySchema],
] as const;

describe.each(ALL)("TC-1131: %s báo đúng câu lỗi", (_name, schema) => {
  it("to < from", () => {
    expect(messages(schema, { from: "2026-12-10", to: "2026-12-09" })).toEqual([
      ANALYTICS_MESSAGES.toBeforeFrom,
    ]);
  });
  it("367 ngày", () => {
    expect(messages(schema, { from: "2026-01-01", to: "2027-01-02" })).toEqual([
      "Chỉ xem tối đa 366 ngày một lần",
    ]);
  });
  it.each([
    { from: "1999-12-31", to: "2000-01-05" },
    { from: "2099-12-30", to: "2100-01-01" },
    { from: "2026-02-30", to: "2026-03-05" },
    { from: "abc", to: "2026-03-05" },
    { to: "2026-03-05" },
    { from: "2026-03-05" },
  ])("ngày không hợp lệ: %j", (input) => {
    expect(messages(schema, input)).toContain("Ngày không hợp lệ");
  });
  it.each(["0", "-1", "abc", "1.5", "", "2147483648"])("venueId / sportId %j → 400", (v) => {
    expect(ok(schema, { from: "2026-12-01", to: "2026-12-02", venueId: v })).toBe(false);
    expect(ok(schema, { from: "2026-12-01", to: "2026-12-02", sportId: v })).toBe(false);
  });
});

describe.each([
  ["groupedQuerySchema", groupedQuerySchema],
  ["timeseriesQuerySchema", timeseriesQuerySchema],
] as const)("TC-1131: %s group", (_name, schema) => {
  it("group=year → câu Cách xem không hợp lệ", () => {
    expect(messages(schema, { from: "2026-12-01", to: "2026-12-02", group: "year" })).toEqual([
      "Cách xem không hợp lệ",
    ]);
  });
});

describe("TC-1132: biên", () => {
  it("đúng 366 ngày hợp lệ", () => {
    expect(ok(rangeQuerySchema, { from: "2028-01-01", to: "2028-12-31" })).toBe(true);
  });
  it("group=day: 92 ngày hợp lệ, 93 ngày → câu dayTooLong", () => {
    expect(ok(groupedQuerySchema, { from: "2026-10-01", to: "2026-12-31", group: "day" })).toBe(
      true,
    );
    expect(
      messages(groupedQuerySchema, { from: "2026-10-01", to: "2027-01-01", group: "day" }),
    ).toEqual(["Khoảng dài hơn 92 ngày, hãy xem theo tuần hoặc tháng"]);
  });
  it("hai ngày biên 2000-01-01 và 2099-12-31, và khoảng 1 ngày", () => {
    expect(ok(rangeQuerySchema, { from: "2000-01-01", to: "2000-01-01" })).toBe(true);
    expect(ok(rangeQuerySchema, { from: "2099-12-31", to: "2099-12-31" })).toBe(true);
  });
  it("group thiếu hợp lệ (service dùng autoGroup); compare mặc định 1", () => {
    const r = timeseriesQuerySchema.parse({ from: "2026-12-01", to: "2027-06-30" });
    expect(r.group).toBeUndefined();
    expect(r.compare).toBe("1");
    expect(
      timeseriesQuerySchema.parse({ from: "2026-12-01", to: "2026-12-02", compare: "0" }).compare,
    ).toBe("0");
    expect(ok(timeseriesQuerySchema, { from: "2026-12-01", to: "2026-12-02", compare: "2" })).toBe(
      false,
    );
  });
  it("venueId, sportId dạng chuỗi số được ép sang số", () => {
    const r = rangeQuerySchema.parse({
      from: "2026-12-01",
      to: "2026-12-02",
      venueId: "2",
      sportId: "3",
    });
    expect(r.venueId).toBe(2);
    expect(r.sportId).toBe(3);
  });
});

describe("TC-1134: tham số lạ", () => {
  const base = { from: "2026-12-01", to: "2026-12-02" };
  it("A1–A5 bỏ qua tham số lạ", () => {
    for (const [, schema] of ALL) {
      expect(ok(schema, { ...base, foo: "1" })).toBe(true);
      expect(schema.parse({ ...base, foo: "1" })).not.toHaveProperty("foo");
    }
  });
  it("A6 (strictObject) từ chối tham số lạ", () => {
    expect(messages(exportQuerySchema, { ...base, foo: "1" })).toEqual([
      ANALYTICS_MESSAGES.unsupported,
    ]);
    expect(ok(exportQuerySchema, base)).toBe(true);
  });
});
