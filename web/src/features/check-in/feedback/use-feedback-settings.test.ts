// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FEEDBACK_STORAGE_KEY } from "./settings";
import { resetFeedbackMemory, useFeedbackSettings } from "./use-feedback-settings";

// ui-polish-2 TC-1354 (AC-04.4)

beforeEach(() => {
  localStorage.clear();
  resetFeedbackMemory();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("useFeedbackSettings", () => {
  it("chưa lưu → mặc định", () => {
    const { result } = renderHook(() => useFeedbackSettings());
    expect(result.current.settings).toEqual({ sound: false, vibrate: true });
  });

  it("ghi lưu vào sfc-scan-feedback và đổi state", () => {
    const { result } = renderHook(() => useFeedbackSettings());
    act(() => result.current.setFeedback({ sound: true }));
    expect(result.current.settings).toEqual({ sound: true, vibrate: true });
    expect(JSON.parse(localStorage.getItem(FEEDBACK_STORAGE_KEY)!)).toEqual({
      sound: true,
      vibrate: true,
    });
    act(() => result.current.setFeedback({ vibrate: false }));
    expect(result.current.settings).toEqual({ sound: true, vibrate: false });
  });

  it("tab khác đổi (sự kiện storage) thì đồng bộ", () => {
    const { result } = renderHook(() => useFeedbackSettings());
    act(() => {
      localStorage.setItem(FEEDBACK_STORAGE_KEY, '{"sound":true,"vibrate":false}');
      window.dispatchEvent(new StorageEvent("storage", { key: FEEDBACK_STORAGE_KEY }));
    });
    expect(result.current.settings).toEqual({ sound: true, vibrate: false });
  });

  it("localStorage.setItem ném lỗi → nuốt, công tắc vẫn đổi trong phiên", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("đầy");
    });
    const { result } = renderHook(() => useFeedbackSettings());
    expect(() => act(() => result.current.setFeedback({ sound: true }))).not.toThrow();
    expect(result.current.settings.sound).toBe(true);
  });

  it("đọc localStorage ném lỗi → mặc định, không crash", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("chặn");
    });
    const { result } = renderHook(() => useFeedbackSettings());
    expect(result.current.settings).toEqual({ sound: false, vibrate: true });
  });
});
