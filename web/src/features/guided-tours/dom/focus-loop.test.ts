// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { body, stubLayout } from "../test-utils";
import { createKeyHandler, focusablesIn } from "./focus-loop";

// AC-06.1: vòng Tab mềm giữa đích và bong bóng; Esc / ← → chỉ khi đúng chỗ.

beforeEach(() => stubLayout());
afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

const calls = { exit: vi.fn(), next: vi.fn(), back: vi.fn() };
beforeEach(() => Object.values(calls).forEach((fn) => fn.mockReset()));

function setup(foreign = false) {
  body(`
    <div id="target" data-tour="booking-duration">
      <button id="t1">60</button><button id="t2">90</button><button id="t3">120</button>
    </div>
    <button id="other">ngoài</button>
    <div id="bubble" role="dialog" tabindex="-1">
      <button id="b-next">Tiếp</button><button id="b-exit">Thoát</button>
    </div>`);
  const handler = createKeyHandler({
    getTarget: () => document.getElementById("target"),
    getBubble: () => document.getElementById("bubble"),
    hasForeignDialog: () => foreign,
    onExit: calls.exit,
    onNext: calls.next,
    onBack: calls.back,
  });
  const press = (key: string, init: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
    handler(event);
    return event;
  };
  return { press };
}
const focus = (id: string) => document.getElementById(id)!.focus();
const active = () => document.activeElement?.id;

describe("Tab mềm", () => {
  it("nút cuối bong bóng + Tab → phần tử focus được đầu của đích", () => {
    const { press } = setup();
    focus("b-exit");
    const event = press("Tab");
    expect(event.defaultPrevented).toBe(true);
    expect(active()).toBe("t1");
  });

  it("phần tử cuối trong đích + Tab → nút đầu bong bóng", () => {
    const { press } = setup();
    focus("t3");
    expect(press("Tab").defaultPrevented).toBe(true);
    expect(active()).toBe("b-next");
  });

  it("Shift+Tab đảo chiều: nút đầu bong bóng → phần tử cuối đích; phần tử đầu đích → nút cuối bong bóng", () => {
    const { press } = setup();
    focus("b-next");
    press("Tab", { shiftKey: true });
    expect(active()).toBe("t3");
    focus("t1");
    press("Tab", { shiftKey: true });
    expect(active()).toBe("b-exit");
  });

  it("đi hết mọi phần tử focus được của đích: Tab giữa chừng không bị chặn", () => {
    const { press } = setup();
    focus("t1");
    expect(press("Tab").defaultPrevented).toBe(false);
    focus("t2");
    expect(press("Tab").defaultPrevented).toBe(false);
  });

  it("focus đang ở chỗ khác trên trang → KHÔNG kéo về (không phải bẫy cứng)", () => {
    const { press } = setup();
    focus("other");
    expect(press("Tab").defaultPrevented).toBe(false);
    expect(active()).toBe("other");
  });

  it("đích không focus được: đặt tạm tabindex=-1 rồi focus vào đích", () => {
    body(
      `<section id="target"></section><div id="bubble" tabindex="-1"><button id="b">Tiếp</button></div>`,
    );
    const handler = createKeyHandler({
      getTarget: () => document.getElementById("target"),
      getBubble: () => document.getElementById("bubble"),
      hasForeignDialog: () => false,
      onExit: calls.exit,
      onNext: calls.next,
      onBack: calls.back,
    });
    focus("b");
    handler(new KeyboardEvent("keydown", { key: "Tab", cancelable: true }));
    expect(active()).toBe("target");
    expect(document.getElementById("target")!.getAttribute("tabindex")).toBe("-1");
  });
});

describe("Esc và mũi tên", () => {
  it("Esc khi focus ở bong bóng / đích / body → thoát, chặn lan (Radix không đóng hộp thoại)", () => {
    const { press } = setup();
    for (const id of ["b-next", "t2"]) {
      calls.exit.mockClear();
      focus(id);
      const event = press("Escape");
      expect(calls.exit).toHaveBeenCalledTimes(1);
      expect(event.defaultPrevented).toBe(true);
    }
    (document.activeElement as HTMLElement).blur();
    press("Escape");
    expect(calls.exit).toHaveBeenCalledTimes(2);
  });

  it("Esc ở chỗ khác trong trang / khi có hộp thoại lạ → không thoát", () => {
    const { press } = setup();
    focus("other");
    press("Escape");
    expect(calls.exit).not.toHaveBeenCalled();
    const foreign = setup(true);
    focus("b-next");
    foreign.press("Escape");
    expect(calls.exit).not.toHaveBeenCalled();
  });

  it("→ ← chỉ khi focus trong bong bóng", () => {
    const { press } = setup();
    focus("b-next");
    press("ArrowRight");
    press("ArrowLeft");
    expect(calls.next).toHaveBeenCalledTimes(1);
    expect(calls.back).toHaveBeenCalledTimes(1);
    focus("t1");
    const event = press("ArrowRight");
    expect(event.defaultPrevented).toBe(false);
    expect(calls.next).toHaveBeenCalledTimes(1);
  });

  it("focusablesIn bỏ nút disabled và phần tử ẩn", () => {
    body(
      `<div id="r"><button disabled>a</button><button data-test-hidden>b</button><button id="ok">c</button></div>`,
    );
    expect(focusablesIn(document.getElementById("r")!).map((e) => e.id)).toEqual(["ok"]);
  });
});
