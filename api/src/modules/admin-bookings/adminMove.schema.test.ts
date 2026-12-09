import { describe, expect, it } from "vitest";
import { moveBodySchema, moveOptionsQuerySchema, undoBodySchema } from "./adminMove.schema";

// admin-calendar-dnd TC-036..TC-039: dữ liệu gửi lên của dời đơn.
const valid = {
  courtId: 2,
  startAt: "2026-12-10T18:00:00+07:00",
  expectedPrice: "300000",
  expected: { courtId: 1, startAt: "2026-12-09T11:00:00.000Z", status: "CONFIRMED" },
};
const parse = (over: Record<string, unknown>) => moveBodySchema.safeParse({ ...valid, ...over });

describe("TC-036: trường lạ bị bỏ (BR-09)", () => {
  it("endAt, userId, status, totalPrice, role không có trong kết quả", () => {
    const r = parse({
      endAt: "x",
      userId: 5,
      status: "CHECKED_IN",
      totalPrice: "1",
      role: "ADMIN",
    });
    expect(r.success).toBe(true);
    if (r.success) {
      const out = r.data as Record<string, unknown>;
      expect(Object.keys(out).sort()).toEqual(["courtId", "expected", "expectedPrice", "startAt"]);
    }
  });
});

describe("TC-037: expectedPrice", () => {
  it.each(["300000", "0"])("%s hợp lệ", (v) => {
    expect(parse({ expectedPrice: v }).success).toBe(true);
  });
  it.each(["-1", "300000.5", "3e5", "abc", "", "0300000", 300000, null, undefined])(
    "%s bị từ chối",
    (v) => {
      expect(parse({ expectedPrice: v }).success).toBe(false);
    },
  );
});

describe("TC-038: startAt mốc 30 phút giờ VN, có múi giờ", () => {
  it.each([
    ["2026-12-10T11:00:00+07:00", true],
    ["2026-12-10T04:00:00Z", true], // = 11:00 VN
    ["2026-12-10T18:30:00+07:00", true],
    ["2026-12-10T18:15:00+07:00", false],
    ["2026-12-10T18:00:30+07:00", false],
    ["2026-12-10T18:00:00", false], // không múi giờ
    ["rác", false],
  ])("%s → %s", (startAt, ok) => {
    expect(parse({ startAt }).success).toBe(ok);
  });
});

describe("TC-039: expected, undo, query", () => {
  it("expected thiếu trường, status ngoài enum, startAt không ISO → lỗi", () => {
    expect(parse({ expected: undefined }).success).toBe(false);
    expect(parse({ expected: { courtId: 1, startAt: valid.expected.startAt } }).success).toBe(
      false,
    );
    expect(parse({ expected: { ...valid.expected, status: "X" } }).success).toBe(false);
    expect(parse({ expected: { ...valid.expected, startAt: "09/12" } }).success).toBe(false);
  });
  it("courtId âm / chữ → lỗi", () => {
    expect(parse({ courtId: -1 }).success).toBe(false);
    expect(parse({ courtId: "x" }).success).toBe(false);
  });
  it("undo: moveId âm / chữ / thiếu → lỗi; trường lạ bị bỏ", () => {
    expect(undoBodySchema.safeParse({ moveId: -1 }).success).toBe(false);
    expect(undoBodySchema.safeParse({ moveId: "x" }).success).toBe(false);
    expect(undoBodySchema.safeParse({}).success).toBe(false);
    expect(undoBodySchema.safeParse(undefined).success).toBe(false);
    const ok = undoBodySchema.safeParse({ moveId: 5, courtId: 2, startAt: "x" });
    expect(ok.success && ok.data).toEqual({ moveId: 5 });
  });
  it("query: date sai định dạng, courtId âm → lỗi", () => {
    expect(moveOptionsQuerySchema.safeParse({ date: "2026-12-10" }).success).toBe(true);
    expect(moveOptionsQuerySchema.safeParse({ date: "2026-13-40" }).success).toBe(false);
    expect(moveOptionsQuerySchema.safeParse({ date: "10/12/2026" }).success).toBe(false);
    expect(moveOptionsQuerySchema.safeParse({}).success).toBe(false);
    expect(moveOptionsQuerySchema.safeParse({ date: "2026-12-10", courtId: -2 }).success).toBe(
      false,
    );
  });
});
