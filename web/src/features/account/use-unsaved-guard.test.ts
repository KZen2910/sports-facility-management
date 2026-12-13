// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { UNSAVED_CONFIRM_MESSAGE, isLeavingClick, useUnsavedGuard } from "./use-unsaved-guard";

// account-tabs Q13: cảnh báo khi rời trang có thay đổi chưa lưu (tab, link header, tải lại).

const link = (href: string, attrs: Record<string, string> = {}) => {
  const a = document.createElement("a");
  a.href = href;
  for (const [k, v] of Object.entries(attrs)) a.setAttribute(k, v);
  document.body.append(a);
  return a;
};
const click = (a: HTMLElement, init: MouseEventInit = {}) => {
  const event = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ...init });
  a.dispatchEvent(event);
  return event;
};

afterEach(() => {
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

describe("isLeavingClick", () => {
  const here = {
    href: "http://localhost/account/profile",
    origin: "http://localhost",
    pathname: "/account/profile",
    search: "",
  } as Location;

  it("link nội bộ sang trang khác → có", () => {
    const a = link("http://localhost/account/password");
    const event = new MouseEvent("click", { bubbles: true, button: 0 });
    Object.defineProperty(event, "target", { value: a });
    expect(isLeavingClick(event, here)).toBe(a);
  });

  it.each([
    ["cùng trang", "http://localhost/account/profile", {}],
    ["mở tab mới", "http://localhost/account/password", { target: "_blank" }],
    ["trang ngoài", "https://example.com/x", {}],
  ])("%s → không", (_label, href, attrs) => {
    const a = link(href, attrs);
    const event = new MouseEvent("click", { bubbles: true, button: 0 });
    Object.defineProperty(event, "target", { value: a });
    expect(isLeavingClick(event, here)).toBeNull();
  });

  it("giữ Ctrl → không", () => {
    const a = link("http://localhost/account/password");
    const event = new MouseEvent("click", { bubbles: true, button: 0, ctrlKey: true });
    Object.defineProperty(event, "target", { value: a });
    expect(isLeavingClick(event, here)).toBeNull();
  });
});

describe("useUnsavedGuard", () => {
  it("form sạch: bấm link không hỏi", () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    renderHook(() => useUnsavedGuard(false));
    const event = click(link("/account/password"));
    expect(confirm).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });

  it("form còn thay đổi: hỏi; từ chối → chặn điều hướng", () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    renderHook(() => useUnsavedGuard(true));
    const event = click(link("/account/password"));
    expect(confirm).toHaveBeenCalledWith(UNSAVED_CONFIRM_MESSAGE);
    expect(event.defaultPrevented).toBe(true);
  });

  it("đồng ý rời trang → không chặn", () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    renderHook(() => useUnsavedGuard(true));
    expect(click(link("/account/password")).defaultPrevented).toBe(false);
  });

  it("cài beforeunload khi dirty, gỡ khi sạch", () => {
    const add = vi.spyOn(window, "addEventListener");
    const { rerender } = renderHook(({ dirty }) => useUnsavedGuard(dirty), {
      initialProps: { dirty: true },
    });
    expect(add.mock.calls.some(([type]) => type === "beforeunload")).toBe(true);
    const remove = vi.spyOn(window, "removeEventListener");
    rerender({ dirty: false });
    expect(remove.mock.calls.some(([type]) => type === "beforeunload")).toBe(true);
  });
});
