// @vitest-environment jsdom
import { createRef } from "react";
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { stubLayout } from "../test-utils";
import { TourLayer } from "./tour-layer";

// Hình học của lớp hiển thị với floating-ui giả: đích khuất (referenceHidden), bong bóng không vừa màn
// hình (đích quá lớn), né vùng cần né (thanh xác nhận, thông báo lỗi, toast).

const hoisted = vi.hoisted(() => ({
  results: [] as Array<{ x: number; y: number; placement: string; hidden?: boolean }>,
  calls: vi.fn(),
}));

vi.mock("@floating-ui/dom", () => ({
  computePosition: vi.fn(async (_r: unknown, _f: unknown, options: { placement: string }) => {
    hoisted.calls(options.placement);
    const next =
      hoisted.results.find((r) => r.placement === options.placement) ?? hoisted.results[0];
    return {
      x: next.x,
      y: next.y,
      placement: next.placement,
      middlewareData: { hide: { referenceHidden: !!next.hidden }, arrow: { x: 10 } },
    };
  }),
  autoUpdate: (_a: unknown, _b: unknown, update: () => void) => {
    update();
    return () => {};
  },
  offset: () => ({}),
  flip: () => ({}),
  shift: () => ({}),
  arrow: () => ({}),
  hide: () => ({}),
}));

beforeEach(() => {
  stubLayout();
  window.matchMedia = ((q: string) => ({
    matches: false,
    media: q,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
  Element.prototype.animate = vi.fn(() => ({ cancel() {}, onfinish: null })) as never;
  Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
    configurable: true,
    get: () => 150,
  });
  Object.defineProperty(HTMLElement.prototype, "offsetWidth", {
    configurable: true,
    get: () => 320,
  });
  Object.defineProperty(window, "innerWidth", { configurable: true, value: 1024 });
  Object.defineProperty(window, "innerHeight", { configurable: true, value: 700 });
  hoisted.calls.mockReset();
  hoisted.results = [{ x: 100, y: 300, placement: "bottom" }];
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

function target(left: number, top: number) {
  const el = document.createElement("div");
  el.setAttribute("data-test-left", String(left));
  el.setAttribute("data-test-top", String(top));
  document.body.appendChild(el);
  return el;
}

function mount(el: HTMLElement | null, overrides: Partial<Parameters<typeof TourLayer>[0]> = {}) {
  const bubbleRef = createRef<HTMLDivElement>();
  const view = render(
    <TourLayer
      bubbleRef={bubbleRef}
      target={el}
      highlight={!!el}
      inDialog={false}
      placement="auto"
      mascotState="point"
      reducedMotion
      bottomInset={0}
      topInset={0}
      arrowPair={null}
      stepKey="s:1"
      quiet={false}
      bubble={{
        titleId: "t",
        descId: "d",
        tourTitle: "Bài",
        stepId: "s",
        k: 1,
        n: 3,
        text: "Chữ",
        resolution: el ? "target" : "center",
        canBack: false,
        canNext: true,
        isLast: false,
        onBack: () => {},
        onNext: () => {},
        onExit: () => {},
      }}
      {...overrides}
    />,
  );
  return { view, bubbleRef };
}

const spot = () => document.querySelector<HTMLElement>("[data-tour-spot]")!;
const bubble = () => document.querySelector<HTMLElement>("[data-tour-bubble]")!;

describe("TourLayer", () => {
  it("đích thấy được: vùng sáng bao đích +4px, bong bóng đặt theo floating-ui", async () => {
    mount(target(200, 100));
    await waitFor(() => expect(spot().style.display).toBe("block"));
    expect(spot().style.transform).toBe("translate(196px, 96px)");
    expect(spot().style.width).toBe("108px");
    expect(bubble().style.transform).toBe("translate(100px, 300px)");
    expect(bubble().textContent).not.toContain("Phần cần xem");
  });

  it("referenceHidden (đích bị cắt khỏi màn hình): ẩn vùng sáng, bong bóng neo mép kèm chữ chỉ hướng", async () => {
    hoisted.results = [{ x: 100, y: 300, placement: "bottom", hidden: true }];
    mount(target(200, 100));
    await waitFor(() => expect(bubble().textContent).toContain("Phần cần xem ở phía trên"));
    expect(spot().style.display).toBe("none");
    // neo mép trên (padding 8px), căn giữa ngang
    expect(bubble().style.transform).toBe("translate(352px, 8px)");
  });

  it("đích nằm dưới màn hình: neo mép dưới, chữ 'phía dưới'", async () => {
    mount(target(200, 900));
    await waitFor(() => expect(bubble().textContent).toContain("Phần cần xem ở phía dưới"));
    expect(bubble().style.transform).toBe("translate(352px, 542px)");
  });

  it("bong bóng không vừa màn hình (đích quá lớn): neo mép phía nhiều chỗ hơn, không có mũi tên", async () => {
    hoisted.results = [{ x: 100, y: -142, placement: "bottom" }];
    mount(target(0, 20));
    await waitFor(() => expect(bubble().style.transform).toBe("translate(352px, 542px)"));
    expect(bubble().querySelector<HTMLElement>("[data-arrow]")?.style.display).toBe("none");
  });

  it("né vùng cần né: phía ưu tiên đè thanh xác nhận thì đổi sang phía kia", async () => {
    hoisted.results = [
      { x: 100, y: 500, placement: "bottom" },
      { x: 100, y: 120, placement: "top" },
    ];
    const bar = document.createElement("div");
    bar.setAttribute("data-tour-avoid", "");
    bar.setAttribute("data-test-left", "150");
    bar.setAttribute("data-test-top", "520"); // 100 x 40 theo stubLayout: đè bong bóng ở y 500–650
    document.body.appendChild(bar);
    mount(target(200, 400), { placement: "bottom" });
    await waitFor(() => expect(bubble().style.transform).toBe("translate(100px, 120px)"));
    expect(hoisted.calls).toHaveBeenCalledWith("bottom");
    expect(hoisted.calls).toHaveBeenCalledWith("top");
  });

  it("không có vùng cần né: chỉ tính một phía", async () => {
    mount(target(200, 100));
    await waitFor(() => expect(spot().style.display).toBe("block"));
    expect(hoisted.calls).not.toHaveBeenCalledWith("top");
  });

  it("bước giữa màn hình: không vùng sáng, bong bóng giữa màn hình", async () => {
    mount(null);
    await waitFor(() => expect(bubble().style.transform).toBe("translate(352px, 275px)"));
    expect(spot().style.display).toBe("none");
  });

  it("quiet: không vẽ lại vị trí", async () => {
    mount(null, { quiet: true });
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(bubble().style.transform).toBe("");
  });
});
