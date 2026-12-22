// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const attrs = vi.hoisted(() => ({ season: "tet", scope: "site_fx" }));
const gate = vi.hoisted(() => ({ open: true, fx: null as unknown, fw: null as unknown }));
const handle = vi.hoisted(() => ({
  onOpen: null as null | (() => void),
  open: vi.fn(),
  cancel: vi.fn(),
}));

vi.mock("@/components/theme/season-runtime", () => ({ useSeasonAttrs: () => attrs }));
vi.mock("@/components/theme/tet/gsap-gate", () => ({
  gateOpen: () => gate.open,
  loadFxWithin: () => Promise.resolve(gate.fx),
  loadFireworks: () => Promise.resolve(gate.fw),
}));

import { TetLiXi, TET_LI_XI_WISH } from "./tet-li-xi";

const fakeFx = () => ({
  playLixi: (_root: HTMLElement, onOpen: () => void) => {
    handle.onOpen = onOpen;
    handle.open.mockImplementation(() => onOpen());
    return { open: handle.open, cancel: handle.cancel };
  },
});

function renderLixi(props: { already?: boolean; storageKey?: string } = {}) {
  return render(
    <TetLiXi {...props}>
      <dl>
        <dt>Mã đơn</dt>
        <dd>#000123</dd>
      </dl>
    </TetLiXi>,
  );
}

beforeEach(() => {
  attrs.season = "tet";
  attrs.scope = "site_fx";
  gate.open = true;
  gate.fx = fakeFx();
  gate.fw = null;
  handle.open.mockReset();
  handle.cancel.mockReset();
  window.sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("N7 lì xì động (TC-1580..1584)", () => {
  it("`<dl>` đọc được ngay và chỉ có một bản, kể cả khi đang chạy hoạt cảnh", async () => {
    const { container } = renderLixi({ storageKey: "booking:1" });
    expect(container.querySelectorAll("dl")).toHaveLength(1);
    await screen.findByRole("button", { name: "Mở lì xì" });
    const dl = container.querySelector("dl") as HTMLElement;
    expect(container.querySelectorAll("dl")).toHaveLength(1);
    expect(dl.closest("[aria-hidden='true']")).toBeNull();
    expect(screen.getByText("#000123")).toBeTruthy();
  });

  it("bấm mở: nút thành 'Đã mở lì xì' với aria-disabled (không disabled, giữ focus)", async () => {
    renderLixi({ storageKey: "booking:2" });
    const button = await screen.findByRole("button", { name: "Mở lì xì" });
    button.focus();
    fireEvent.click(button);
    await waitFor(() => expect(button.textContent).toBe("Đã mở lì xì"));
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(button.hasAttribute("disabled")).toBe(false);
    expect(document.activeElement).toBe(button);
  });

  it.each<[string, { already?: boolean; storageKey?: string }]>([
    ["already", { already: true }],
    ["đã chạy một lần (F5)", { storageKey: "booking:3" }],
  ])("%s: thiệp mở sẵn, không nút", async (_name, props) => {
    if (props.storageKey) window.sessionStorage.setItem(`sfc-tet-lixi:${props.storageKey}`, "1");
    renderLixi(props);
    await Promise.resolve();
    expect(screen.queryByRole("button", { name: /lì xì/ })).toBeNull();
  });

  it.each([
    ["mức SITE", () => (attrs.scope = "site")],
    ["ngoài mùa Tết", () => (attrs.season = "noel")],
    ["cổng đóng (giảm chuyển động)", () => (gate.open = false)],
    ["GSAP chưa sẵn sàng", () => (gate.fx = null)],
  ])("%s: thiệp mở sẵn, không nút", async (_name, arrange) => {
    arrange();
    renderLixi({ storageKey: "booking:4" });
    await Promise.resolve();
    await Promise.resolve();
    expect(screen.queryByRole("button", { name: /lì xì/ })).toBeNull();
    expect(screen.getByText("#000123")).toBeTruthy();
  });

  it("B-1: pháo hoa tạo trên đúng canvas có sẵn trong DOM và bắn sau 1 s; gỡ thì huỷ", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const destroy = vi.fn();
    const created: HTMLCanvasElement[] = [];
    const createFireworks = vi.fn((canvas: HTMLCanvasElement) => {
      created.push(canvas);
      return { destroy };
    });
    const playSuccessShow = vi.fn();
    gate.fw = { createFireworks, playSuccessShow };
    const { container, unmount } = renderLixi({ storageKey: "booking:6" });
    await screen.findByRole("button", { name: "Mở lì xì" });
    await waitFor(() => expect(createFireworks).toHaveBeenCalledTimes(1));
    expect(created[0]).toBe(container.querySelector("canvas[data-tet-fw]"));
    expect(playSuccessShow).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(playSuccessShow).toHaveBeenCalledTimes(1);
    expect(playSuccessShow.mock.calls[0][0]).toEqual({ destroy });
    unmount();
    expect(destroy).toHaveBeenCalled();
    vi.useRealTimers();
  });

  it("B-1 / review #22: gỡ trước 1 s thì không bắn pháo hoa (clearTimeout)", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const playSuccessShow = vi.fn();
    const createFireworks = vi.fn(() => ({ destroy: vi.fn() }));
    gate.fw = { createFireworks, playSuccessShow };
    const { unmount } = renderLixi({ storageKey: "booking:7" });
    await screen.findByRole("button", { name: "Mở lì xì" });
    await waitFor(() => expect(createFireworks).toHaveBeenCalledTimes(1)); // đã hẹn giờ bắn
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(2000);
    expect(playSuccessShow).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it("review #8: nút và canvas có mặt từ lần vẽ đầu (ẩn, giữ chỗ) khi sẽ chạy hoạt cảnh", () => {
    const { container } = renderLixi({ storageKey: "booking:8" });
    expect(container.querySelector("canvas[data-tet-fw]")).not.toBeNull();
    const button = container.querySelector<HTMLElement>("[data-tet-open]");
    expect(button).not.toBeNull();
    expect(button?.style.visibility).toBe("hidden");
    expect(button?.getAttribute("aria-hidden")).toBe("true");
  });

  it("B-8: một DOM, thiệp bọc dl cùng câu chúc; bao + nắp trang trí aria-hidden; status sr-only đổi theo trạng thái", async () => {
    const { container } = renderLixi({ storageKey: "booking:9" });
    const card = container.querySelector("[data-tet-card]");
    expect(card?.querySelector("dl")).not.toBeNull();
    expect(card?.querySelector("[data-tet-wish]")?.textContent).toBe(TET_LI_XI_WISH);
    for (const name of ["tet-lixi-bag", "tet-lixi-lid"]) {
      const deco = container.querySelector(`[data-season-deco='${name}']`);
      expect(deco?.getAttribute("aria-hidden")).toBe("true");
    }
    const status = container.querySelector("[role='status']");
    expect(status?.className).toContain("sr-only");
    expect(status?.textContent).toMatch(/Bấm Mở lì xì/);
    expect(container.querySelector("[data-tet-lixi]")?.hasAttribute("data-tet-armed")).toBe(true);
    const button = await screen.findByRole("button", { name: "Mở lì xì" });
    fireEvent.click(button);
    await waitFor(() => expect(status?.textContent).toBe("Đã mở lì xì."));
  });

  it("B-9: canvas pháo hoa phủ cả khối nền (absolute inset-0), nằm sau chữ", () => {
    const { container } = renderLixi({ storageKey: "booking:10" });
    const canvas = container.querySelector("canvas[data-tet-fw]");
    expect(canvas?.className).toContain("inset-0");
    expect(canvas?.className).toContain("z-0");
    expect(canvas?.getAttribute("aria-hidden")).toBe("true");
  });

  it("không hoạt cảnh thì không armed, không status, không canvas", () => {
    attrs.scope = "site";
    const { container } = renderLixi({ storageKey: "booking:11" });
    expect(container.querySelector("[data-tet-armed]")).toBeNull();
    expect(container.querySelector("[role='status']")).toBeNull();
    expect(container.querySelector("canvas")).toBeNull();
  });

  it("gỡ component thì huỷ hoạt cảnh", async () => {
    const { unmount } = renderLixi({ storageKey: "booking:5" });
    await screen.findByRole("button", { name: "Mở lì xì" });
    unmount();
    expect(handle.cancel).toHaveBeenCalled();
  });
});
