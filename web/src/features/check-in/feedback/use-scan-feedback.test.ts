// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetFeedbackMemory, writeFeedback } from "./use-feedback-settings";

// ui-polish-2 TC-1359 (AC-04.3, AC-05.1, TQ-7): ma trận cài đặt × loại phản hồi

const haptics = vi.hoisted(() => ({ vibrate: vi.fn() }));
const tones = vi.hoisted(() => ({ play: vi.fn(), unlock: vi.fn() }));
vi.mock("./haptics", () => haptics);
vi.mock("./tones", () => ({ sharedTonePlayer: () => tones }));

import { useScanFeedback, type ScanSignal } from "./use-scan-feedback";

beforeEach(() => {
  localStorage.clear();
  resetFeedbackMemory();
  haptics.vibrate.mockReset();
  tones.play.mockReset();
  tones.unlock.mockReset();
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
    expect(tones.unlock).toHaveBeenCalledTimes(1); // once
  });
});
