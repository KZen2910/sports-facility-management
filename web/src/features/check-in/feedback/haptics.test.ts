// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { canVibrate, vibrate } from "./haptics";

// ui-polish-2 TC-1355, TC-1356

const fake = vi.fn();
beforeEach(() => {
  fake.mockReset();
  Object.defineProperty(navigator, "vibrate", { value: fake, configurable: true, writable: true });
  Object.defineProperty(document, "hidden", { value: false, configurable: true });
});
afterEach(() => {
  Reflect.deleteProperty(navigator, "vibrate");
});

describe("vibrate", () => {
  it("TC-1355 valid 50, success 200, error [100, 80, 100]", () => {
    vibrate("valid");
    vibrate("success");
    vibrate("error");
    expect(fake.mock.calls).toEqual([[50], [200], [[100, 80, 100]]]);
  });

  it("TC-1356 không hỗ trợ (iOS): canVibrate sai, bỏ qua im lặng", () => {
    Reflect.deleteProperty(navigator, "vibrate");
    expect(canVibrate()).toBe(false);
    expect(() => vibrate("success")).not.toThrow();
  });

  it("TC-1356 tab ẩn không rung; vibrate ném lỗi thì nuốt, không console.error", () => {
    const error = vi.spyOn(console, "error");
    Object.defineProperty(document, "hidden", { value: true, configurable: true });
    vibrate("success");
    expect(fake).not.toHaveBeenCalled();
    Object.defineProperty(document, "hidden", { value: false, configurable: true });
    fake.mockImplementation(() => {
      throw new Error("chặn");
    });
    expect(() => vibrate("error")).not.toThrow();
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });
});
