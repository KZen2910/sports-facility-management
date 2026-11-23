import { describe, expect, it } from "vitest";
import {
  STAFF_TODAY_PLANS,
  STAFF_TODAY_SERIES,
  ceilToSlot,
  planStart,
  todaySlotProblem,
} from "./seedBookings";

// staff-schedule BE-9, TC-076, Q-QA-05: đơn mẫu "hôm nay" của lịch nhân viên tính theo giờ chạy seed.

// Giờ VN ngày 19/11/2026 → Date UTC
const vn = (hh: number, mm = 0, ss = 0, ms = 0) =>
  new Date(Date.UTC(2026, 10, 19, hh - 7, mm, ss, ms));
const HOURS = { openTime: "06:00", closeTime: "23:00" };
const TODAY = "2026-11-19";

describe("ceilToSlot", () => {
  it("làm tròn lên mốc 30 phút; đúng mốc giữ nguyên", () => {
    expect(ceilToSlot(vn(10, 0))).toEqual(vn(10, 0));
    expect(ceilToSlot(vn(10, 0, 0, 1))).toEqual(vn(10, 30));
    expect(ceilToSlot(vn(10, 29, 59, 999))).toEqual(vn(10, 30));
  });
});

describe("todaySlotProblem", () => {
  it("hợp lệ / trước giờ mở / vượt giờ đóng / khác ngày / qua nửa đêm", () => {
    expect(todaySlotProblem(TODAY, vn(10), vn(11), HOURS)).toBeNull();
    expect(todaySlotProblem(TODAY, vn(5, 30), vn(7), HOURS)).toBe("trước giờ mở cửa");
    expect(todaySlotProblem(TODAY, vn(22, 30), vn(23, 30), HOURS)).toBe("vượt giờ đóng cửa");
    expect(todaySlotProblem(TODAY, vn(24, 30), vn(25, 30), HOURS)).toMatch(/không thuộc ngày/);
    expect(
      todaySlotProblem(TODAY, vn(23, 30), vn(24, 30), { openTime: "00:00", closeTime: "24:00" }),
    ).toBe("qua ngày hôm sau");
    expect(
      todaySlotProblem(TODAY, vn(23, 0), vn(24, 0), { openTime: "00:00", closeTime: "24:00" }),
    ).toBeNull();
  });
});

describe("kế hoạch đơn hôm nay (design mục 3)", () => {
  it("chạy lúc 10:00: mọi đơn và chuỗi hợp lệ, đủ trạng thái", () => {
    const t0 = ceilToSlot(vn(9, 44));
    expect(t0).toEqual(vn(10, 0));
    for (const p of STAFF_TODAY_PLANS) {
      const s = planStart(t0, p.offset);
      expect(
        todaySlotProblem(TODAY, s, planStart(t0, p.offset + p.minutes), HOURS),
        p.label,
      ).toBeNull();
    }
    const s = STAFF_TODAY_SERIES;
    expect(
      todaySlotProblem(TODAY, planStart(t0, s.offset), planStart(t0, s.offset + s.minutes), HOURS),
    ).toBeNull();
    expect(new Set(STAFF_TODAY_PLANS.map((p) => p.status))).toEqual(
      new Set(["CHECKED_IN", "CONFIRMED", "CANCELLED"]),
    );
  });

  it("chạy lúc 21:40: đơn vượt giờ đóng cửa bị bỏ (có lý do), không ném lỗi", () => {
    const t0 = ceilToSlot(vn(21, 40));
    const problems = STAFF_TODAY_PLANS.map((p) =>
      todaySlotProblem(TODAY, planStart(t0, p.offset), planStart(t0, p.offset + p.minutes), HOURS),
    );
    expect(problems.filter((x) => x !== null).length).toBeGreaterThan(0);
    expect(problems[0]).toBeNull(); // đơn đã check-in (19:30–21:00) vẫn hợp lệ
  });

  it("các đơn giữ chỗ cùng sân không chồng giờ nhau (kể cả buổi định kỳ hôm nay)", () => {
    const t0 = vn(10);
    const spans = [
      ...STAFF_TODAY_PLANS.filter((p) => p.status !== "CANCELLED").map((p) => ({
        court: p.court,
        start: p.offset,
        end: p.offset + p.minutes,
      })),
      {
        court: STAFF_TODAY_SERIES.court,
        start: STAFF_TODAY_SERIES.offset,
        end: STAFF_TODAY_SERIES.offset + STAFF_TODAY_SERIES.minutes,
      },
    ];
    for (const a of spans) {
      for (const b of spans) {
        if (a === b || a.court !== b.court) continue;
        expect(a.start < b.end && a.end > b.start, `${a.court} ${a.start}/${b.start}`).toBe(false);
      }
    }
    expect(planStart(t0, -150)).toEqual(vn(7, 30));
  });
});
