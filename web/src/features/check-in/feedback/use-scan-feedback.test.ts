// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetFeedbackMemory, writeFeedback } from "./use-feedback-settings";

// ui-polish-2 TC-1359 (AC-04.3, AC-05.1, TQ-7): ma trận cài đặt × loại phản hồi

const haptics = vi.hoisted(() => ({ vibrate: vi.fn() }));
const tones = vi.hoisted(() => ({
  play: vi.fn(),
  unlock: vi.fn(),
  suspend: vi.fn(),
  running: false,
  isRunning: () => tones.running,
}));
vi.mock("./haptics", () => haptics);
vi.mock("./tones", () => ({ sharedTonePlayer: () => tones }));

import { useScanFeedback, type ScanSignal } from "./use-scan-feedback";

beforeEach(() => {
  localStorage.clear();
  resetFeedbackMemory();
  haptics.vibrate.mockReset();
  tones.play.mockReset();
  tones.unlock.mockReset();
  tones.suspend.mockReset();
  tones.running = false;
  tones.unlock.mockImplementation(() => {
    tones.running = true;
  });
});

afterEach(cleanup);

const KINDS: ScanSignal[] = ["valid", "success", "error"];

describe("useScanFeedback.signal", () => {
  it.each([true, false].flatMap((vibrate) => [true, false].map((sound) => ({ vibrate, sound }))))(
    "rung $vibrate, tiếng $sound",
    ({ vibrate, sound }) => {
      writeFeedback({ vibrate, sound });
      const { result } = renderHook(() => useScanFeedback());
      for (const kind of KINDS) act(() => result.current.signal(kind));
      expect(haptics.vibrate.mock.calls.map(([k]) => k)).toEqual(vibrate ? KINDS : []);
      // valid KHÔNG BAO GIỜ có tiếng
      expect(tones.play.mock.calls.map(([k]) => k)).toEqual(sound ? ["success", "error"] : []);
    },
  );

  it("Âm thanh bật: gắn một listener pointerdown mở khoá; tắt thì không", () => {
    writeFeedback({ sound: false });
    const off = renderHook(() => useScanFeedback());
    window.dispatchEvent(new Event("pointerdown"));
    expect(tones.unlock).not.toHaveBeenCalled();
    off.unmount();

    writeFeedback({ sound: true });
    renderHook(() => useScanFeedback());
    window.dispatchEvent(new Event("pointerdown"));
    window.dispatchEvent(new Event("pointerdown"));
    expect(tones.unlock).toHaveBeenCalledTimes(1); // context đã chạy: listener tự gỡ
  });

  it("unmount và ẩn tab / pagehide: tạm dừng AudioContext", () => {
    writeFeedback({ sound: true });
    const hook = renderHook(() => useScanFeedback());
    window.dispatchEvent(new Event("pagehide"));
    expect(tones.suspend).toHaveBeenCalledTimes(1);
    try {
      Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
      expect(tones.suspend).toHaveBeenCalledTimes(2);
      hook.unmount();
      expect(tones.suspend).toHaveBeenCalledTimes(3);
    } finally {
      Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    }
  });

  it("context bị suspend: quay lại tab thì gắn lại listener mở khoá", () => {
    writeFeedback({ sound: true });
    renderHook(() => useScanFeedback());
    window.dispatchEvent(new Event("pointerdown")); // unlock → chạy
    window.dispatchEvent(new Event("pointerdown")); // thấy đang chạy → gỡ listener
    expect(tones.unlock).toHaveBeenCalledTimes(1);
    tones.running = false; // tab ẩn làm context suspended
    document.dispatchEvent(new Event("visibilitychange")); // visible và chưa chạy → gắn lại
    window.dispatchEvent(new Event("pointerdown"));
    expect(tones.unlock).toHaveBeenCalledTimes(2);
  });
});
