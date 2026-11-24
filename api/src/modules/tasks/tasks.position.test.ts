import { describe, expect, it } from "vitest";
import {
  GAP,
  INT_MAX,
  INT_MIN,
  POSITION_MAX,
  POSITION_MIN,
  between,
  bottomPosition,
  placeInColumn,
  renumber,
  sortSlots,
  topPosition,
} from "./tasks.position";

describe("tasks TC-047, TC-048, TC-050: tasks.position (hàm thuần)", () => {
  it("topPosition / bottomPosition / between đúng số (TC-048)", () => {
    expect(GAP).toBe(1024);
    expect(between(0, 1024)).toBe(512);
    expect(between(0, 2)).toBe(1);
    expect(between(0, 1)).toBeNull();
    expect(between(5, 5)).toBeNull();
    expect(between(-3, 0)).toBe(-2);
    // làm tròn xuống, không phải (a + b) / 2 số thực
    expect(between(1, 4)).toBe(2);
    expect(between(-5, -2)).toBe(-4);
    expect(topPosition(undefined)).toBe(0);
    expect(topPosition(-5)).toBe(-1029);
    expect(topPosition(0)).toBe(-1024);
    expect(bottomPosition(1024)).toBe(2048);
  });

  it("biên INT: vượt [INT_MIN + GAP, INT_MAX − GAP] → null (TC-050)", () => {
    expect(topPosition(POSITION_MIN)).toBeNull();
    expect(topPosition(POSITION_MIN + GAP)).toBe(POSITION_MIN);
    expect(bottomPosition(POSITION_MAX)).toBeNull();
    expect(bottomPosition(POSITION_MAX - GAP)).toBe(POSITION_MAX);
    expect(between(INT_MAX - 10, INT_MAX)).toBeNull();
    expect(between(INT_MIN, INT_MIN + 10)).toBeNull();
  });

  it("sortSlots theo (position, id); renumber i × GAP giữ thứ tự", () => {
    const slots = [
      { id: 9, position: 0 },
      { id: 3, position: 0 },
      { id: 1, position: -1 },
    ];
    expect(sortSlots(slots).map((s) => s.id)).toEqual([1, 3, 9]);
    expect(renumber(slots)).toEqual([
      { id: 1, position: 0 },
      { id: 3, position: 1024 },
      { id: 9, position: 2048 },
    ]);
  });

  it("placeInColumn: đầu, cuối, giữa, cột rỗng, afterId không có trong cột (TC-047, Q-QA-07)", () => {
    const col = [
      { id: 1, position: 0 },
      { id: 2, position: 1024 },
    ];
    expect(placeInColumn(col, null)).toEqual({ position: -1024, renumbered: null });
    expect(placeInColumn(col, 2)).toEqual({ position: 2048, renumbered: null });
    expect(placeInColumn(col, 1)).toEqual({ position: 512, renumbered: null });
    expect(placeInColumn([], null)).toEqual({ position: 0, renumbered: null });
    expect(placeInColumn([], 5)).toEqual({ position: 0, renumbered: null });
    expect(placeInColumn(col, 99)).toEqual({ position: -1024, renumbered: null });
  });

  it("hết khe → đánh lại số cả cột rồi tính lại (TC-048)", () => {
    const col = [
      { id: 10, position: 0 },
      { id: 11, position: 1 },
      { id: 12, position: 2 },
    ];
    const p = placeInColumn(col, 10);
    expect(p.renumbered).toEqual([
      { id: 10, position: 0 },
      { id: 11, position: 1024 },
      { id: 12, position: 2048 },
    ]);
    expect(p.position).toBe(512);
  });

  it("chèn lặp cùng khe: 10 lần không đánh lại, lần 11 đánh lại (TC-049 mô phỏng)", () => {
    let col = [
      { id: 1, position: 0 },
      { id: 2, position: 1024 },
    ];
    const renumbers: number[] = [];
    for (let i = 0; i < 11; i++) {
      const p = placeInColumn(col, 1);
      if (p.renumbered) {
        renumbers.push(i + 1);
        col = p.renumbered;
      }
      col = [...col, { id: 100 + i, position: p.position }];
    }
    expect(renumbers).toEqual([11]);
    const order = sortSlots(col).map((s) => s.id);
    // thẻ mới nhất ngay sau #1, #2 cuối cùng
    expect(order[0]).toBe(1);
    expect(order[1]).toBe(110);
    expect(order.at(-1)).toBe(2);
    expect(new Set(col.map((s) => s.position)).size).toBe(col.length);
  });

  it("biên INT: đầu cột sát INT_MIN → đánh lại số, mọi vị trí trong INT (TC-050)", () => {
    const col = [
      { id: 1, position: INT_MIN + 1024 },
      { id: 2, position: 0 },
    ];
    const p = placeInColumn(col, null);
    expect(p.renumbered).not.toBeNull();
    expect(p.position).toBe(-1024);
    const last = [
      { id: 1, position: 0 },
      { id: 2, position: INT_MAX - 1024 },
    ];
    const q = placeInColumn(last, 2);
    expect(q.renumbered).not.toBeNull();
    expect(q.position).toBe(2048);
  });
});
