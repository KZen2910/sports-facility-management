// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeAvailability, makeCells } from "./availability-fixtures";
import { CHANGED_MS, changedCellKeys, useChangedCells } from "./use-changed-cells";

// realtime-slots TC-J12 (+ L07 giảm chuyển động): nhấn ô đổi trạng thái 2 giây, chỉ khi cùng ngày.

const before = makeAvailability("2026-12-12", [{ id: 5, cells: makeCells() }]);
const after = makeAvailability("2026-12-12", [
  { id: 5, cells: makeCells({ "18:00": "BOOKED", "18:30": "BOOKED" }) },
]);

const reduced = (matches: boolean) =>
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({ matches, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
  );

beforeEach(() => {
  vi.useFakeTimers();
  reduced(false);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("realtime-slots useChangedCells", () => {
  it("changedCellKeys: hai bản cùng ngày khác 2 ô → 2 khoá `courtId|start`", () => {
    expect([...changedCellKeys(before, after)].sort()).toEqual(["5|18:00", "5|18:30"]);
  });

  it("TC-J12: trả 2 ô trong 2 giây rồi rỗng", () => {
    const { result, rerender } = renderHook(({ data }) => useChangedCells(data), {
      initialProps: { data: before },
    });
    expect(result.current.size).toBe(0); // bản đầu: không nhấn
    rerender({ data: after });
    expect([...result.current].sort()).toEqual(["5|18:00", "5|18:30"]);
    act(() => void vi.advanceTimersByTime(CHANGED_MS - 1));
    expect(result.current.size).toBe(2);
    act(() => void vi.advanceTimersByTime(1));
    expect(result.current.size).toBe(0);
  });

  it("TC-J12: khác ngày, hoặc dữ liệu y hệt (chỉ khác generatedAt): rỗng", () => {
    const { result, rerender } = renderHook(({ data }) => useChangedCells(data), {
      initialProps: { data: before },
    });
    rerender({
      data: makeAvailability("2026-12-13", [{ id: 5, cells: makeCells({ "18:00": "BOOKED" }) }]),
    });
    expect(result.current.size).toBe(0);
    rerender({ data: { ...before, generatedAt: "2026-12-10T03:00:00.000Z" } });
    expect(result.current.size).toBe(0);
  });

  it("sân mới xuất hiện / biến mất không làm sinh nhấn", () => {
    const two = makeAvailability("2026-12-12", [{ id: 5 }, { id: 6 }]);
    expect(changedCellKeys(before, two).size).toBe(0);
    expect(changedCellKeys(two, before).size).toBe(0);
  });

  it("L07: giảm chuyển động thì không có ô nhấn", () => {
    reduced(true);
    const { result, rerender } = renderHook(({ data }) => useChangedCells(data), {
      initialProps: { data: before },
    });
    rerender({ data: after });
    expect(result.current.size).toBe(0);
  });
});
