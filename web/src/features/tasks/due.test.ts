import { describe, expect, it } from "vitest";
import { countOverdue, dueBorderClass, dueFlag, dueState } from "./due";

// tasks FE-3 / AC-01.2 / Q-QA-08: biên "Sắp đến hạn" gồm hai đầu, Xong không nhãn.

const NOW = Date.parse("2026-11-24T10:00:00.000Z");
const at = (minutes: number) => new Date(NOW + minutes * 60_000).toISOString();

describe("dueState", () => {
  it.each([
    [-1, "overdue"],
    [0, "due-soon"],
    [60, "due-soon"],
    [120, "due-soon"],
    [121, null],
  ] as const)("hạn now %+d phút → %s", (minutes, expected) => {
    expect(dueState(at(minutes), "ASSIGNED", NOW)).toBe(expected);
  });

  // tasks TC-149 (QA bổ sung): biên theo mili giây – now − 1 ms, = now, now + 1 ms, now + 2 h, now + 2 h + 1 ms
  it.each([
    [-1, "overdue"],
    [0, "due-soon"],
    [1, "due-soon"],
    [2 * 3_600_000, "due-soon"],
    [2 * 3_600_000 + 1, null],
  ] as const)("tasks TC-149: hạn now %+d ms → %s", (ms, expected) => {
    expect(dueState(new Date(NOW + ms).toISOString(), "IN_PROGRESS", NOW)).toBe(expected);
    expect(dueState(new Date(NOW + ms).toISOString(), "DONE", NOW)).toBe(null);
  });

  it("không hạn / Xong / giá trị sai → không nhãn", () => {
    expect(dueState(null, "NEW", NOW)).toBe(null);
    expect(dueState(at(-60), "DONE", NOW)).toBe(null);
    expect(dueState(at(30), "DONE", NOW)).toBe(null);
    expect(dueState("abc", "NEW", NOW)).toBe(null);
  });
});

// wave5 3.1, 3.3: dấu hạn của thẻ (viền + chữ) và đếm quá hạn theo cột.
describe("wave5 dueFlag", () => {
  // NOW = 17:00 VN Thứ Ba 24/11/2026
  it.each([
    [-1, "overdue"],
    [60, "today"], // 18:00 VN cùng ngày
    [6 * 60 + 59, "today"], // 23:59 VN
    [7 * 60, null], // 00:00 VN hôm sau
  ] as const)("hạn now %+d phút → %s", (minutes, expected) => {
    expect(dueFlag(at(minutes), "ASSIGNED", NOW)).toBe(expected);
  });

  it("hạn sáng nay đã qua → quá hạn, không phải 'hôm nay'", () => {
    expect(dueFlag("2026-11-24T01:00:00.000Z", "NEW", NOW)).toBe("overdue");
  });

  it("việc Xong không tô; không hạn / hạn sai → null", () => {
    expect(dueFlag(at(-60), "DONE", NOW)).toBeNull();
    expect(dueFlag(at(60), "DONE", NOW)).toBeNull();
    expect(dueFlag(null, "NEW", NOW)).toBeNull();
    expect(dueFlag("abc", "NEW", NOW)).toBeNull();
  });

  it("múi giờ VN: 16:30Z cùng ngày VN 23:30, còn 17:00Z đã sang ngày sau", () => {
    const now = Date.parse("2026-11-24T10:00:00.000Z");
    expect(dueFlag("2026-11-24T16:30:00.000Z", "NEW", now)).toBe("today");
    expect(dueFlag("2026-11-24T17:00:00.000Z", "NEW", now)).toBeNull();
  });
});

describe("wave5 dueBorderClass", () => {
  it("quá hạn → viền destructive 3px, hôm nay → viền flag 3px, còn lại không", () => {
    expect(dueBorderClass("overdue")).toBe("border-l-[3px] border-l-destructive");
    expect(dueBorderClass("today")).toBe("border-l-[3px] border-l-flag");
    expect(dueBorderClass(null)).toBe("");
  });
});

describe("wave5 countOverdue", () => {
  it("chỉ đếm việc quá hạn chưa Xong", () => {
    const tasks = [
      { dueAt: at(-10), status: "NEW" as const },
      { dueAt: at(-500), status: "IN_PROGRESS" as const },
      { dueAt: at(-10), status: "DONE" as const },
      { dueAt: at(30), status: "ASSIGNED" as const },
      { dueAt: null, status: "NEW" as const },
    ];
    expect(countOverdue(tasks, NOW)).toBe(2);
    expect(countOverdue([], NOW)).toBe(0);
  });
});
