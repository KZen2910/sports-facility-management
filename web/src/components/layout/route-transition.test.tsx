// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import path from "node:path";
import { useEffect } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FOCUS_WAIT_MS, RouteTransition, sectionKey } from "./route-transition";

// ux-power PR-3 (design 4.4): chuyển trang bằng View Transitions ở vùng nội dung khu riêng tư.

const state = vi.hoisted(() => ({ pathname: "/admin/bookings" }));
vi.mock("next/navigation", () => ({ usePathname: () => state.pathname }));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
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

describe("focus h1 sau khi đổi mục (AC-06.4)", () => {
  /** Trang giả: `main` rỗng, test tự thêm / gỡ h1 như khi skeleton được thay bằng trang thật. */
  function setupEmptyMain() {
    state.pathname = "/admin/bookings";
    const tree = () => (
      <RouteTransition>
        <main data-testid="main" />
      </RouteTransition>
    );
    const view = render(tree());
    // Đổi mục thì `main` được dựng lại nên luôn tra lại phần tử hiện tại
    const currentMain = () => screen.getByTestId("main");
    const goto = (next: string) => {
      state.pathname = next;
      act(() => view.rerender(tree()));
    };
    const addH1 = (text: string, attrs: Record<string, string> = {}) => {
      const h1 = document.createElement("h1");
      h1.textContent = text;
      for (const [k, v] of Object.entries(attrs)) h1.setAttribute(k, v);
      act(() => {
        currentMain().append(h1);
      });
      return h1;
    };
    return { currentMain, goto, addH1, ...view };
  }
  const flush = () => act(async () => {});

  it("C1: h1 có sẵn tabindex (PageHeader) thì giữ nguyên, kể cả sau khi blur", () => {
    state.pathname = "/admin/bookings";
    const tree = () => (
      <RouteTransition>
        <main>
          <h1 tabIndex={-1}>Trang</h1>
          <button>Nút</button>
        </main>
      </RouteTransition>
    );
    const view = render(tree());
    state.pathname = "/admin/calendar";
    act(() => view.rerender(tree()));
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(document.activeElement).toBe(h1);
    act(() => screen.getByRole("button").focus()); // blur h1
    expect(h1.getAttribute("tabindex")).toBe("-1");
  });

  it("h1 chưa có tabindex: thêm tạm rồi gỡ khi blur", async () => {
    const { goto, addH1 } = setupEmptyMain();
    goto("/admin/calendar");
    const h1 = addH1("Trang");
    await flush();
    expect(document.activeElement).toBe(h1);
    expect(h1.getAttribute("tabindex")).toBe("-1");
    act(() => h1.blur());
    expect(h1.hasAttribute("tabindex")).toBe(false);
  });

  it("T4: h1 xuất hiện muộn (skeleton chưa có h1) thì focus ngay khi h1 hiện", async () => {
    const { goto, addH1 } = setupEmptyMain();
    goto("/admin/calendar");
    await flush();
    const h1 = addH1("Trang mới");
    await flush();
    expect(document.activeElement).toBe(h1);
  });

  it("T4: quá 3 giây mà chưa có h1 thì không focus nữa", async () => {
    vi.useFakeTimers();
    const { goto, addH1 } = setupEmptyMain();
    goto("/admin/calendar");
    act(() => {
      vi.advanceTimersByTime(FOCUS_WAIT_MS + 10);
    });
    const h1 = addH1("Quá muộn");
    await flush();
    expect(document.activeElement).not.toBe(h1);
  });

  it("T4: gỡ component hoặc đổi mục giữa chừng thì disconnect observer và huỷ timer", () => {
    vi.useFakeTimers();
    const disconnect = vi.spyOn(MutationObserver.prototype, "disconnect");
    const clear = vi.spyOn(globalThis, "clearTimeout");
    const { goto, unmount } = setupEmptyMain();
    goto("/admin/calendar");
    expect(vi.getTimerCount()).toBe(1);
    goto("/admin/venues"); // đổi mục: lượt chờ cũ bị dọn, lượt mới bắt đầu
    expect(disconnect).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(disconnect).toHaveBeenCalledTimes(2);
    expect(clear).toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("T2: h1 của skeleton đã focus bị thay bằng h1 trang thật thì focus h1 mới", async () => {
    const { goto, addH1, currentMain } = setupEmptyMain();
    goto("/admin/calendar");
    const skeleton = addH1("Đang tải");
    await flush();
    expect(document.activeElement).toBe(skeleton);
    act(() => {
      skeleton.remove();
    });
    expect(document.activeElement).toBe(document.body);
    const real = addH1("Lịch tổng");
    await flush();
    expect(currentMain().contains(real)).toBe(true);
    expect(document.activeElement).toBe(real);
  });

  it("T2: skeleton bị gỡ nhưng người dùng đã chuyển focus đi nơi khác thì không giật lại", async () => {
    const { goto, addH1 } = setupEmptyMain();
    const outside = document.createElement("button");
    document.body.append(outside);
    goto("/admin/calendar");
    const skeleton = addH1("Đang tải");
    await flush();
    act(() => outside.focus());
    act(() => {
      skeleton.remove();
    });
    const real = addH1("Lịch tổng");
    await flush();
    expect(document.activeElement).toBe(outside);
    expect(document.activeElement).not.toBe(real);
    outside.remove();
  });

  it("T2: quá 3 giây thì ngừng theo dõi, h1 mới không còn được focus", async () => {
    vi.useFakeTimers();
    const { goto, addH1 } = setupEmptyMain();
    goto("/admin/calendar");
    const skeleton = addH1("Đang tải");
    await flush();
    act(() => {
      vi.advanceTimersByTime(FOCUS_WAIT_MS + 10);
    });
    act(() => {
      skeleton.remove();
    });
    const real = addH1("Muộn");
    await flush();
    expect(document.activeElement).not.toBe(real);
  });

  it("L2: ô checkbox / nút không phải 'đang gõ', vẫn focus h1", () => {
    state.pathname = "/admin/bookings";
    const tree = () => (
      <>
        <input type="checkbox" aria-label="Chọn" />
        <RouteTransition>
          <main>
            <h1>Trang</h1>
          </main>
        </RouteTransition>
      </>
    );
    const view = render(tree());
    screen.getByLabelText("Chọn").focus();
    state.pathname = "/admin/calendar";
    act(() => view.rerender(tree()));
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 }));
  });

  it("L2: người dùng tự focus vào nội dung trang mới trong lúc chờ thì không giật focus sang h1", async () => {
    const { goto, addH1, currentMain } = setupEmptyMain();
    goto("/admin/calendar");
    const input = document.createElement("button");
    act(() => {
      currentMain().append(input);
    });
    act(() => input.focus());
    addH1("Trang");
    await flush();
    expect(document.activeElement).toBe(input);
  });

  it("C2: điều hướng commit khi focus còn trong khung đang đóng thì vẫn focus h1, cả khi khung unmount sau đó", async () => {
    state.pathname = "/admin/bookings";
    const tree = (withDialog: boolean) => (
      <>
        {withDialog ? (
          <div role="dialog" data-state="closed">
            <input type="search" aria-label="Tìm nhanh" />
          </div>
        ) : null}
        <RouteTransition>
          <main>
            <h1>Lịch tổng</h1>
          </main>
        </RouteTransition>
      </>
    );
    const view = render(tree(true));
    screen.getByLabelText("Tìm nhanh").focus();
    state.pathname = "/admin/calendar";
    act(() => view.rerender(tree(true)));
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(document.activeElement).toBe(h1);
    act(() => view.rerender(tree(false))); // khung unmount sau hiệu ứng đóng
    expect(document.activeElement).toBe(h1);
  });

  it("C2 (ngược lại): khung còn MỞ và người dùng đang gõ trong đó thì không giật focus", () => {
    state.pathname = "/admin/bookings";
    const tree = () => (
      <>
        <div role="dialog" data-state="open">
          <input type="search" aria-label="Tìm nhanh" />
        </div>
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
    fireEvent.keyDown(input, { key: "a" });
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
