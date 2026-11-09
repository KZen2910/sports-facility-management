import { describe, expect, it } from "vitest";
import type { ZodType } from "zod";
import {
  copyCourtsSchema,
  copyDaysSchema,
  dayParamSchema,
  PRICING_MESSAGES as MSG,
  ruleSchema,
  saveDaySchema,
} from "./pricing.schema";

// Schema Zod của bảng giá (design 2.1): TC-010..TC-022.

type Issue = { field: string; message: string };

// Giống middleware validate: lỗi dạng { field: "rules.1.startTime", message }
const issuesOf = (schema: ZodType, input: unknown): Issue[] => {
  const result = schema.safeParse(input);
  if (result.success) return [];
  return result.error.issues.map((i) => ({ field: i.path.join("."), message: i.message }));
};

const r = (startTime: unknown, endTime: unknown, pricePerHour: unknown = 200_000) => ({
  startTime,
  endTime,
  pricePerHour,
});
const day = (...rules: unknown[]) => ({ rules });

describe("ruleSchema – giờ (TC-010..TC-014)", () => {
  it.each(["00:00", "06:30", "23:30"])("TC-010: startTime %s hợp lệ", (start) => {
    expect(issuesOf(ruleSchema, r(start, "24:00"))).toEqual([]);
  });

  it.each([
    ["17:15"],
    ["17:45"],
    ["6:00"],
    ["24:00"],
    ["23:59"],
    ["ab:cd"],
    ["06:00:00"],
    [""],
    [600],
    [undefined],
  ])("TC-011: startTime %s → câu mốc 30 phút, không ném exception", (start) => {
    const input =
      start === undefined ? { endTime: "24:00", pricePerHour: 200_000 } : r(start, "24:00");
    expect(issuesOf(ruleSchema, input)).toEqual([{ field: "startTime", message: MSG.timeStep }]);
  });

  it.each(["00:30", "23:30", "24:00"])("TC-012: endTime %s hợp lệ, giữ nguyên chuỗi", (end) => {
    const result = ruleSchema.safeParse(r("00:00", end));
    expect(result.success).toBe(true);
    expect(result.data?.endTime).toBe(end);
  });

  it.each(["24:30", "24:01", "25:00", "17:15"])("TC-013: endTime %s → câu mốc 30 phút", (end) => {
    expect(issuesOf(ruleSchema, r("06:00", end))).toEqual([
      { field: "endTime", message: MSG.timeStep },
    ]);
  });

  it('TC-013: endTime "00:00" → "Giờ kết thúc phải sau giờ bắt đầu" (Q-QA-01)', () => {
    expect(issuesOf(ruleSchema, r("06:00", "00:00"))).toEqual([
      { field: "endTime", message: MSG.endAfterStart },
    ]);
    expect(issuesOf(ruleSchema, r("00:00", "00:00"))).toEqual([
      { field: "endTime", message: MSG.endAfterStart },
    ]);
  });

  it.each([
    ["10:00", "10:00"],
    ["10:00", "09:30"],
    ["23:30", "00:30"],
    ["23:00", "01:00"],
  ])("TC-014: %s–%s → giờ kết thúc phải sau giờ bắt đầu", (start, end) => {
    expect(issuesOf(ruleSchema, r(start, end))).toEqual([
      { field: "endTime", message: MSG.endAfterStart },
    ]);
  });

  it.each([
    ["10:00", "10:30"],
    ["23:30", "24:00"],
    ["00:00", "24:00"],
  ])("TC-014: %s–%s hợp lệ", (start, end) => {
    expect(issuesOf(ruleSchema, r(start, end))).toEqual([]);
  });

  it("giờ sai định dạng ở cả hai ô → không chạy refine so sánh, không ném exception", () => {
    expect(issuesOf(ruleSchema, r("17:15", "24:30"))).toEqual([
      { field: "startTime", message: MSG.timeStep },
      { field: "endTime", message: MSG.timeStep },
    ]);
  });
});

describe("ruleSchema – giá (TC-015..TC-017)", () => {
  it.each([10_000, 10_000_000, 300_000, 125_000])("TC-015: %d hợp lệ", (p) => {
    expect(issuesOf(ruleSchema, r("06:00", "17:00", p))).toEqual([]);
  });

  it.each([9_000, 9_999, 10_001_000, 10_000_500, 10_500, 0, -300_000, 300_000.5, 1e20])(
    "TC-016: %d → một câu giới hạn giá",
    (p) => {
      expect(issuesOf(ruleSchema, r("06:00", "17:00", p))).toEqual([
        { field: "pricePerHour", message: MSG.priceRange },
      ]);
    },
  );

  it.each([[null], [""], ["300000"], ["300.000"], [true], [[300_000]], [Number.NaN]])(
    "TC-017: %j → Vui lòng nhập giá, không tự đổi chuỗi sang số",
    (p) => {
      expect(issuesOf(ruleSchema, r("06:00", "17:00", p))).toEqual([
        { field: "pricePerHour", message: MSG.priceRequired },
      ]);
    },
  );

  it("TC-017: thiếu giá → Vui lòng nhập giá", () => {
    expect(issuesOf(ruleSchema, { startTime: "06:00", endTime: "17:00" })).toEqual([
      { field: "pricePerHour", message: MSG.priceRequired },
    ]);
  });
});

describe("saveDaySchema – chồng nhau, số khung (TC-018..TC-020)", () => {
  const overlapWith0617 = MSG.overlap("06:00 – 17:00");

  it("TC-018a: [06–17, 16–20] → lỗi ở rules.1.startTime", () => {
    expect(issuesOf(saveDaySchema, day(r("06:00", "17:00"), r("16:00", "20:00")))).toEqual([
      { field: "rules.1.startTime", message: overlapWith0617 },
    ]);
  });

  it("TC-018b: lộn thứ tự [16–20, 06–17] → lỗi ở rules.0.startTime", () => {
    expect(issuesOf(saveDaySchema, day(r("16:00", "20:00"), r("06:00", "17:00")))).toEqual([
      { field: "rules.0.startTime", message: overlapWith0617 },
    ]);
  });

  it("TC-018c,d,e: lồng nhau, y hệt, chồng ở biên 30 phút", () => {
    expect(issuesOf(saveDaySchema, day(r("06:00", "17:00"), r("08:00", "10:00")))).toEqual([
      { field: "rules.1.startTime", message: overlapWith0617 },
    ]);
    expect(issuesOf(saveDaySchema, day(r("06:00", "17:00"), r("06:00", "17:00")))).toEqual([
      { field: "rules.1.startTime", message: overlapWith0617 },
    ]);
    expect(issuesOf(saveDaySchema, day(r("06:00", "17:00"), r("16:30", "20:00")))).toEqual([
      { field: "rules.1.startTime", message: overlapWith0617 },
    ]);
  });

  it("TC-018: nhiều cặp chồng → chỉ báo cặp đầu tiên (Q-QA-04)", () => {
    const issues = issuesOf(
      saveDaySchema,
      day(r("06:00", "12:00"), r("11:00", "15:00"), r("14:00", "20:00")),
    );
    expect(issues).toEqual([{ field: "rules.1.startTime", message: MSG.overlap("06:00 – 12:00") }]);
  });

  it("TC-019: kề nhau hợp lệ, kể cả lộn thứ tự và 00:30", () => {
    expect(issuesOf(saveDaySchema, day(r("06:00", "17:00"), r("17:00", "23:00")))).toEqual([]);
    expect(issuesOf(saveDaySchema, day(r("00:00", "00:30"), r("00:30", "24:00")))).toEqual([]);
    expect(issuesOf(saveDaySchema, day(r("17:00", "23:00"), r("06:00", "17:00")))).toEqual([]);
  });

  it("TC-020: [] và 48 khung hợp lệ, 49 khung bị chặn", () => {
    expect(issuesOf(saveDaySchema, day())).toEqual([]);
    const full = Array.from({ length: 48 }, (_, i) => {
      const toHhmm = (m: number) =>
        m === 1440
          ? "24:00"
          : `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
      return r(toHhmm(i * 30), toHhmm(i * 30 + 30));
    });
    expect(issuesOf(saveDaySchema, { rules: full })).toEqual([]);
    expect(issuesOf(saveDaySchema, { rules: [...full, r("06:00", "07:00")] })).toContainEqual({
      field: "rules",
      message: MSG.rulesMax,
    });
  });

  it.each([[{}], [{ rules: {} }], [{ rules: null }]])("TC-020: %j → lỗi", (input) => {
    expect(issuesOf(saveDaySchema, input)).toEqual([{ field: "rules", message: MSG.rulesInvalid }]);
  });

  it("có khung sai thì không báo chồng (chỉ báo lỗi từng ô)", () => {
    expect(
      issuesOf(
        saveDaySchema,
        day(r("17:15", "24:30", 0), r("06:00", "17:00"), r("16:00", "20:00")),
      ),
    ).toEqual([
      { field: "rules.0.startTime", message: MSG.timeStep },
      { field: "rules.0.endTime", message: MSG.timeStep },
      { field: "rules.0.pricePerHour", message: MSG.priceRange },
    ]);
  });

  it("bỏ trường lạ (id, courtId, label) – chống mass assignment (TC-008)", () => {
    const result = saveDaySchema.safeParse({
      courtId: 9,
      dayOfWeek: 3,
      rules: [{ ...r("06:00", "17:00"), id: 1, courtId: 9, dayOfWeek: 3, label: "VIP" }],
    });
    expect(result.data).toEqual({ rules: [r("06:00", "17:00")] });
  });
});

describe("dayParamSchema", () => {
  it.each(["0", "6", "3"])("dayOfWeek %s hợp lệ", (d) => {
    expect(dayParamSchema.safeParse({ id: "5", dayOfWeek: d }).data).toEqual({
      id: 5,
      dayOfWeek: Number(d),
    });
  });

  it.each(["7", "-1", "abc", "1.5"])("TC-006: dayOfWeek %s → Ngày trong tuần không hợp lệ", (d) => {
    expect(issuesOf(dayParamSchema, { id: "5", dayOfWeek: d })).toEqual([
      { field: "dayOfWeek", message: MSG.dayInvalid },
    ]);
  });
});

describe("copyDaysSchema (TC-021)", () => {
  it("hợp lệ: [2,3,4,5,6,0] với fromDay 1", () => {
    expect(issuesOf(copyDaysSchema, { fromDay: 1, toDays: [2, 3, 4, 5, 6, 0] })).toEqual([]);
  });

  it.each([[7], [-1], ["1"], [undefined]])(
    "fromDay %j → Ngày trong tuần không hợp lệ",
    (fromDay) => {
      expect(issuesOf(copyDaysSchema, { fromDay, toDays: [2] })).toEqual([
        { field: "fromDay", message: MSG.dayInvalid },
      ]);
    },
  );

  it("toDays rỗng → Chọn ít nhất một ngày", () => {
    expect(issuesOf(copyDaysSchema, { fromDay: 1, toDays: [] })).toEqual([
      { field: "toDays", message: MSG.chooseDay },
    ]);
  });

  it("toDays chứa ngày nguồn → Ngày đích không được trùng ngày nguồn", () => {
    expect(issuesOf(copyDaysSchema, { fromDay: 1, toDays: [1] })).toEqual([
      { field: "toDays", message: MSG.toDaysHasSource },
    ]);
  });

  it("toDays trùng → Danh sách ngày bị trùng", () => {
    expect(issuesOf(copyDaysSchema, { fromDay: 1, toDays: [2, 2] })).toEqual([
      { field: "toDays", message: MSG.toDaysDuplicate },
    ]);
  });

  it("toDays [7] → Ngày trong tuần không hợp lệ", () => {
    expect(issuesOf(copyDaysSchema, { fromDay: 1, toDays: [7] })).toEqual([
      { field: "toDays.0", message: MSG.dayInvalid },
    ]);
  });

  it("toDays đủ 7 ngày (có ngày nguồn) và toDays dạng chuỗi → lỗi", () => {
    expect(issuesOf(copyDaysSchema, { fromDay: 1, toDays: [2, 3, 4, 5, 6, 0, 1] })).toEqual([
      { field: "toDays", message: MSG.toDaysHasSource },
    ]);
    expect(issuesOf(copyDaysSchema, { fromDay: 1, toDays: "2" })).toEqual([
      { field: "toDays", message: MSG.chooseDay },
    ]);
  });
});

describe("copyCourtsSchema (TC-022)", () => {
  it("50 id khác nhau hợp lệ", () => {
    const ids = Array.from({ length: 50 }, (_, i) => i + 1);
    expect(issuesOf(copyCourtsSchema, { targetCourtIds: ids })).toEqual([]);
  });

  it("rỗng, 51 id, trùng", () => {
    expect(issuesOf(copyCourtsSchema, { targetCourtIds: [] })).toEqual([
      { field: "targetCourtIds", message: MSG.chooseCourt },
    ]);
    const ids = Array.from({ length: 51 }, (_, i) => i + 1);
    expect(issuesOf(copyCourtsSchema, { targetCourtIds: ids })).toEqual([
      { field: "targetCourtIds", message: MSG.courtsMax },
    ]);
    expect(issuesOf(copyCourtsSchema, { targetCourtIds: [6, 6] })).toEqual([
      { field: "targetCourtIds", message: MSG.courtsDuplicate },
    ]);
  });

  it.each([[0], [-1], ["abc"], [1.5], ["6"], [2_147_483_648]])("id %j → lỗi", (id) => {
    expect(issuesOf(copyCourtsSchema, { targetCourtIds: [id] })).toEqual([
      { field: "targetCourtIds.0", message: "Mã không hợp lệ" },
    ]);
  });

  it("thiếu targetCourtIds → Chọn ít nhất một sân con", () => {
    expect(issuesOf(copyCourtsSchema, {})).toEqual([
      { field: "targetCourtIds", message: MSG.chooseCourt },
    ]);
  });
});
