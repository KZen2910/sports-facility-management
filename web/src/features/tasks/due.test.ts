import { describe, expect, it } from "vitest";
import { dueState } from "./due";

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
