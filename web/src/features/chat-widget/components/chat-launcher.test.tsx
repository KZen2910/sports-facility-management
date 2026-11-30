// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChatLauncher } from "./chat-launcher";

afterEach(cleanup);

describe("ChatLauncher (chat-widget TC-005, TC-033)", () => {
  it("TC-005: aria-label, aria-expanded, aria-controls, 56×56, huy hiệu aria-hidden", () => {
    const { container } = render(
      <ChatLauncher open={false} navRem={0} onToggle={() => {}} onPreload={() => {}} />,
    );
    const button = screen.getByRole("button", { name: "Mở trò chuyện với Rái Cá" });
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(button.getAttribute("aria-controls")).toBeTruthy();
    expect(button.className).toContain("size-14");
    expect(container.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("aria-expanded theo trạng thái mở", () => {
    render(<ChatLauncher open navRem={0} onToggle={() => {}} onPreload={() => {}} />);
    expect(screen.getByRole("button").getAttribute("aria-expanded")).toBe("true");
  });

  it("nâng lên theo BottomNav (data-nav) và mờ khi kéo thẻ (data-dragging)", () => {
    render(<ChatLauncher open={false} navRem={3.5} onToggle={() => {}} onPreload={() => {}} />);
    const button = screen.getByRole("button");
    expect(button.getAttribute("data-nav")).toBe("true");
    expect(button.className).toContain("--sfc-bottom-bar");
    expect(button.className).toContain("data-dragging");
  });

  it("TC-033: chỉ tải sớm khi rê chuột / focus / chạm, không phải khi render", () => {
    const onPreload = vi.fn();
    render(<ChatLauncher open={false} navRem={0} onToggle={() => {}} onPreload={onPreload} />);
    expect(onPreload).not.toHaveBeenCalled();
    const button = screen.getByRole("button");
    fireEvent.pointerEnter(button);
    fireEvent.focus(button);
    fireEvent.pointerDown(button);
    expect(onPreload).toHaveBeenCalledTimes(3);
  });

  it("bấm gọi onToggle", () => {
    const onToggle = vi.fn();
    render(<ChatLauncher open={false} navRem={0} onToggle={onToggle} onPreload={() => {}} />);
    fireEvent.click(screen.getByRole("button"));
    expect(onToggle).toHaveBeenCalledTimes(1);
  });
});

describe("ChatLauncher: huy hiệu tin chưa đọc (live-chat TC-217, AC-03.4)", () => {
  const mount = (unread?: number) =>
    render(
      <ChatLauncher
        open={false}
        navRem={0}
        onToggle={() => {}}
        onPreload={() => {}}
        unread={unread}
      />,
    );

  it("0 tin hoặc không truyền: không hiện huy hiệu, aria-label gốc", () => {
    for (const unread of [undefined, 0]) {
      const { unmount } = mount(unread);
      expect(screen.queryByTestId("chat-unread")).toBeNull();
      expect(screen.getByRole("button", { name: "Mở trò chuyện với Rái Cá" })).toBeTruthy();
      unmount();
    }
  });

  it.each([
    [1, "1"],
    [3, "3"],
    [9, "9"],
    [10, "9+"],
    [12, "9+"],
    [25, "9+"],
  ])("%i tin → hiện %s, aria-label đọc SỐ THẬT", (unread, shown) => {
    mount(unread);
    const badge = screen.getByTestId("chat-unread");
    expect(badge.textContent).toBe(shown);
    expect(badge.getAttribute("aria-hidden")).toBe("true");
    expect(screen.getByRole("button", { name: `Mở trò chuyện, ${unread} tin mới` })).toBeTruthy();
  });
});
