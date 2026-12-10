// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { endTour, resetTourState, startTour } from "@/features/guided-tours/tour-store";
import { useQuickSearchHotkey } from "./use-hotkey";

// ux-power TC-163, TC-164 (BR-08): Ctrl+K / Cmd+K bật tắt khung, bỏ qua khi có hộp thoại modal khác.

const onToggle = vi.fn();

function Harness() {
  useQuickSearchHotkey(onToggle);
  return <input aria-label="Ô nhập" />;
}

const press = (init: KeyboardEventInit, target: Element = document.body) => {
  const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
};

beforeEach(() => {
  onToggle.mockReset();
  resetTourState();
});
afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
});

describe("useQuickSearchHotkey", () => {
  it("Ctrl+K và Cmd+K gọi onToggle và chặn phím của trình duyệt", () => {
    render(<Harness />);
    expect(press({ key: "k", ctrlKey: true }).defaultPrevented).toBe(true);
    expect(press({ key: "K", metaKey: true }).defaultPrevented).toBe(true);
    expect(onToggle).toHaveBeenCalledTimes(2);
  });

  it("nhận cả khi con trỏ đang trong ô nhập", () => {
    const { getByLabelText } = render(<Harness />);
    const input = getByLabelText("Ô nhập");
    input.focus();
    press({ key: "k", ctrlKey: true }, input);
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it("Ctrl+Shift+K, Alt+Ctrl+K, phím K đơn lẻ không mở và không bị chặn", () => {
    render(<Harness />);
    for (const init of [
      { key: "K", ctrlKey: true, shiftKey: true },
      { key: "k", ctrlKey: true, altKey: true },
      { key: "k" },
      { key: "j", ctrlKey: true },
    ]) {
      expect(press(init).defaultPrevented).toBe(false);
    }
    expect(onToggle).not.toHaveBeenCalled();
  });

  it("TC-164: có hộp thoại modal khác (Radix, aria-modal) thì bỏ qua và không chặn", () => {
    render(<Harness />);
    const radix = document.createElement("div");
    radix.setAttribute("role", "dialog");
    radix.setAttribute("data-state", "open");
    document.body.append(radix);
    expect(press({ key: "k", ctrlKey: true }).defaultPrevented).toBe(false);
    radix.remove();

    const alert = document.createElement("div");
    alert.setAttribute("role", "alertdialog");
    alert.setAttribute("aria-modal", "true");
    document.body.append(alert);
    expect(press({ key: "k", ctrlKey: true }).defaultPrevented).toBe(false);
    expect(onToggle).not.toHaveBeenCalled();
  });

  it("chính khung Tìm nhanh đang mở không bị coi là hộp thoại khác (bấm lại để đóng)", () => {
    render(<Harness />);
    const own = document.createElement("div");
    own.setAttribute("role", "dialog");
    own.setAttribute("data-state", "open");
    own.setAttribute("data-quick-search", "");
    document.body.append(own);
    press({ key: "k", ctrlKey: true });
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it("TC-164: bước hướng dẫn (guided-tours) đang chạy thì bỏ qua", () => {
    render(<Harness />);
    startTour("dat-san");
    expect(press({ key: "k", ctrlKey: true }).defaultPrevented).toBe(false);
    endTour();
    expect(press({ key: "k", ctrlKey: true }).defaultPrevented).toBe(true);
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it("gỡ trình nghe khi component bị gỡ", () => {
    const { unmount } = render(<Harness />);
    unmount();
    expect(press({ key: "k", ctrlKey: true }).defaultPrevented).toBe(false);
  });

  it("giữ phím (lặp): vẫn chặn phím của trình duyệt nhưng không bật tắt liên tục", () => {
    render(<Harness />);
    const first = press({ key: "k", ctrlKey: true });
    const held = press({ key: "k", ctrlKey: true, repeat: true });
    expect(first.defaultPrevented).toBe(true);
    expect(held.defaultPrevented).toBe(true);
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it("giữ phím khi có hộp thoại khác: không chặn, không bật tắt", () => {
    render(<Harness />);
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    document.body.appendChild(dialog);
    expect(press({ key: "k", ctrlKey: true, repeat: true }).defaultPrevented).toBe(false);
    expect(onToggle).not.toHaveBeenCalled();
  });
});
