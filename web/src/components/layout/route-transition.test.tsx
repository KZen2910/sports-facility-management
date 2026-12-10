// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import path from "node:path";
import { useEffect } from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RouteTransition, sectionKey } from "./route-transition";

// ux-power PR-3 (design 4.4): chuyển trang bằng View Transitions ở vùng nội dung khu riêng tư.

const state = vi.hoisted(() => ({ pathname: "/admin/bookings" }));
vi.mock("next/navigation", () => ({ usePathname: () => state.pathname }));

afterEach(() => {
  cleanup();
  state.pathname = "/admin/bookings";
  vi.restoreAllMocks();
});

const SRC = path.resolve(__dirname, "../..");
const read = (relative: string) => readFileSync(path.join(SRC, relative), "utf8");

describe("sectionKey (TC-187)", () => {
  it.each([
    ["/admin/bookings?bookingId=1", "/admin/bookings"],
    ["/admin/venues/3", "/admin/venues"],
    ["/staff/inbox/5", "/staff/inbox"],
    ["/account/bookings", "/account/bookings"],
    ["/admin", "/admin"],
    ["/admin/", "/admin"],
  ])("%s -> %s", (input, expected) => {
    // usePathname không có query; hàm vẫn phải cắt đúng 2 đoạn đầu của phần đường dẫn
    expect(sectionKey(input.split("?")[0])).toBe(expected);
  });
});

function Page({ onMount, onUnmount }: { onMount: () => void; onUnmount: () => void }) {
  useEffect(() => {
    onMount();
    return onUnmount;
  }, [onMount, onUnmount]);
  return (
    <main>
      <h1>Trang</h1>
      <input aria-label="Ô nhập" />
    </main>
  );
}

function renderAt(pathname: string, onMount = vi.fn(), onUnmount = vi.fn()) {
  state.pathname = pathname;
  const tree = () => (
    <RouteTransition>
      <Page onMount={onMount} onUnmount={onUnmount} />
    </RouteTransition>
  );
  const view = render(tree());
  const goto = (next: string) => {
    state.pathname = next;
    view.rerender(tree());
  };
  return { goto, onMount, onUnmount };
}

describe("RouteTransition", () => {
  it("TC-188: đổi query hoặc trang con cùng mục không remount (không mất state layout con)", () => {
    const { goto, onMount, onUnmount } = renderAt("/staff/inbox");
    expect(onMount).toHaveBeenCalledTimes(1);
    goto("/staff/inbox/5");
    goto("/staff/inbox/9");
    expect(onMount).toHaveBeenCalledTimes(1);
    expect(onUnmount).not.toHaveBeenCalled();
    goto("/staff/tasks");
    expect(onMount).toHaveBeenCalledTimes(2);
  });

  it("TC-189: trình duyệt không có startViewTransition (jsdom) vẫn chuyển trang, 0 warn / error", () => {
    expect("startViewTransition" in document).toBe(false);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { goto } = renderAt("/admin/bookings");
    act(() => goto("/admin/calendar"));
    expect(screen.getByRole("heading", { level: 1, name: "Trang" })).toBeTruthy();
    expect(warn).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
  });

  it("TC-190: đổi mục thì focus h1; lần tải đầu và chỉ đổi query thì không", () => {
    const { goto } = renderAt("/admin/bookings");
    const h1 = () => screen.getByRole("heading", { level: 1 });
    expect(document.activeElement).not.toBe(h1());
    act(() => goto("/admin/bookings")); // đổi query: pathname giữ nguyên
    expect(document.activeElement).not.toBe(h1());
    act(() => goto("/admin/calendar"));
    expect(document.activeElement).toBe(h1());
    expect(h1().getAttribute("tabindex")).toBe("-1");
  });

  it("TC-197: không giật focus khi người dùng đang gõ vào ô nhập (ngoài vùng nội dung)", () => {
    state.pathname = "/admin/bookings";
    const tree = () => (
      <>
        <input aria-label="Tìm nhanh" />
        <RouteTransition>
          <main>
            <h1>Trang</h1>
          </main>
        </RouteTransition>
      </>
    );
    const view = render(tree());
    const input = screen.getByLabelText("Tìm nhanh");
    input.focus();
    state.pathname = "/admin/calendar";
    act(() => view.rerender(tree()));
    expect(document.activeElement).toBe(input);
  });
});

describe("TC-193: ViewTransition chỉ bọc vùng nội dung", () => {
  it("AdminShell: menu và thanh trên nằm ngoài, RouteTransition bọc children", () => {
    const source = read("components/layout/admin/admin-shell.tsx");
    const start = source.indexOf("<RouteTransition>");
    const end = source.indexOf("</RouteTransition>");
    expect(start).toBeGreaterThan(source.indexOf("</aside>"));
    expect(start).toBeGreaterThan(source.indexOf("</Sheet>"));
    expect(source.slice(start, end)).toContain("{children}");
    expect(source.slice(start, end)).not.toMatch(/AdminNav|<aside|<Sheet/);
  });

  it.each(["app/staff/layout.tsx", "app/account/layout.tsx"])(
    "%s: RouteTransition bọc children, QuickSearchRoot nằm ngoài",
    (file) => {
      const source = read(file);
      const start = source.indexOf("<RouteTransition>");
      const end = source.indexOf("</RouteTransition>");
      expect(start).toBeGreaterThan(source.indexOf("<AreaGate"));
      expect(source.slice(start, end)).toContain("{children}");
      expect(source.slice(start, end)).not.toContain("QuickSearchRoot");
    },
  );

  it("/staff: StaffRealtimeProvider (luồng SSE) bọc ngoài RouteTransition nên không remount", () => {
    const source = read("app/staff/layout.tsx");
    expect(source.indexOf("<StaffRealtimeProvider>")).toBeLessThan(
      source.indexOf("<RouteTransition>"),
    );
    expect(source.indexOf("</RouteTransition>")).toBeLessThan(
      source.indexOf("</StaffRealtimeProvider>"),
    );
  });

  it("/admin: layout dùng AdminShell (RouteTransition nằm trong khung)", () => {
    expect(read("app/admin/layout.tsx")).toContain("AdminShell");
  });
});
