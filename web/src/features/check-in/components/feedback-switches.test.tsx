// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FEEDBACK_STORAGE_KEY } from "../feedback/settings";
import { resetFeedbackMemory } from "../feedback/use-feedback-settings";

// ui-polish-2 TC-1360, TC-1361 (AC-04.4, QB-3)

const unlock = vi.hoisted(() => vi.fn());
vi.mock("../feedback/tones", () => ({ sharedTonePlayer: () => ({ unlock, play: vi.fn() }) }));

import { FeedbackSwitches } from "./feedback-switches";

beforeEach(() => {
  localStorage.clear();
  resetFeedbackMemory();
  unlock.mockReset();
  Object.defineProperty(navigator, "vibrate", {
    value: vi.fn(),
    configurable: true,
    writable: true,
  });
});
afterEach(() => {
  cleanup();
  Reflect.deleteProperty(navigator, "vibrate");
});

describe("FeedbackSwitches", () => {
  it("TC-1360 hai role=switch có nhãn chữ; mặc định Rung bật, Âm tắt; vùng bấm 44px", () => {
    const { container } = render(<FeedbackSwitches />);
    const sound = screen.getByRole("switch", { name: "Âm thanh" });
    const vibrate = screen.getByRole("switch", { name: "Rung" });
    expect(sound.getAttribute("aria-checked")).toBe("false");
    expect(vibrate.getAttribute("aria-checked")).toBe("true");
    expect(container.querySelectorAll(".min-h-11")).toHaveLength(2);
    expect(screen.getByRole("group", { name: "Phản hồi quét check-in" })).toBeTruthy();
  });

  it("TC-1360 bấm đổi và ghi localStorage; bật Âm thanh gọi unlock, tắt thì không", () => {
    render(<FeedbackSwitches />);
    fireEvent.click(screen.getByRole("switch", { name: "Âm thanh" }));
    expect(unlock).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("switch", { name: "Rung" }));
    expect(JSON.parse(localStorage.getItem(FEEDBACK_STORAGE_KEY)!)).toEqual({
      sound: true,
      vibrate: false,
    });
    fireEvent.click(screen.getByRole("switch", { name: "Âm thanh" }));
    expect(unlock).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("switch", { name: "Rung" }).getAttribute("aria-checked")).toBe("false");
  });

  it("TC-1361 máy không rung được: Rung hiện, bị khoá, kèm 'Thiết bị không hỗ trợ'; Âm thanh vẫn dùng được", () => {
    Reflect.deleteProperty(navigator, "vibrate");
    render(<FeedbackSwitches />);
    const vibrate = screen.getByRole("switch", { name: "Rung" }) as HTMLButtonElement;
    expect(vibrate.disabled).toBe(true);
    expect(vibrate.getAttribute("aria-checked")).toBe("false");
    expect(screen.getByText("Thiết bị không hỗ trợ")).toBeTruthy();
    const sound = screen.getByRole("switch", { name: "Âm thanh" }) as HTMLButtonElement;
    expect(sound.disabled).toBe(false);
    fireEvent.click(sound);
    expect(sound.getAttribute("aria-checked")).toBe("true");
  });
});
