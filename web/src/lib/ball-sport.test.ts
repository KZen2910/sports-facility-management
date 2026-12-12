// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { getSport, nextSport, resetSport, useBallSport } from "./ball-sport";

afterEach(() => {
  cleanup();
  resetSport();
});

describe("kho môn bóng (BR-05)", () => {
  it("mặc định là bóng đá, xoay vòng 4 lần: pickleball, cầu lông, bóng đá, pickleball", () => {
    expect(getSport()).toBe("football");
    expect([nextSport(), nextSport(), nextSport(), nextSport()]).toEqual([
      "pickleball",
      "badminton",
      "football",
      "pickleball",
    ]);
  });

  it("hook đổi theo kho; mọi nơi dùng cùng lúc thấy cùng môn", () => {
    const a = renderHook(() => useBallSport());
    const b = renderHook(() => useBallSport());
    expect(a.result.current).toBe("football");
    act(() => {
      nextSport();
    });
    expect(a.result.current).toBe("pickleball");
    expect(b.result.current).toBe("pickleball");
  });
});
