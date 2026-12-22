// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const attrs = vi.hoisted(() => ({ season: "tet", scope: "site_fx" }));
const gate = vi.hoisted(() => ({ open: true, fx: null as unknown }));
const handle = vi.hoisted(() => ({
  onOpen: null as null | (() => void),
  open: vi.fn(),
  cancel: vi.fn(),
}));

vi.mock("@/components/theme/season-runtime", () => ({ useSeasonAttrs: () => attrs }));
vi.mock("@/components/theme/tet/gsap-gate", () => ({
  gateOpen: () => gate.open,
  loadFxWithin: () => Promise.resolve(gate.fx),
  loadFireworks: () => Promise.resolve(null),
}));

import { TetLiXi } from "./tet-li-xi";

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
  handle.open.mockReset();
  handle.cancel.mockReset();
  window.sessionStorage.clear();
});
afterEach(cleanup);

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

  it("gỡ component thì huỷ hoạt cảnh", async () => {
    const { unmount } = renderLixi({ storageKey: "booking:5" });
    await screen.findByRole("button", { name: "Mở lì xì" });
    unmount();
    expect(handle.cancel).toHaveBeenCalled();
  });
});
