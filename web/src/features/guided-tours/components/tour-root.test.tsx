// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HINT_SESSION_KEY } from "../hint-policy";
import { getTourState, resetTourState, setChatOpen, startTour } from "../tour-store";
import { TourRoot } from "./tour-root";

// TourRoot (tầng 0): gợi ý lần đầu (AC-02.1, 02.5, 02.6) và nạp bộ chạy lười.

const hoisted = vi.hoisted(() => ({
  pathname: { value: "/" },
  me: { value: { isPending: false, data: null as unknown } },
  runnerFails: { value: false },
  toastError: vi.fn(),
}));

vi.mock("next/navigation", () => ({ usePathname: () => hoisted.pathname.value }));
vi.mock("@/features/auth/hooks", () => ({ useMe: () => hoisted.me.value }));
vi.mock("sonner", () => ({ toast: { error: hoisted.toastError } }));
vi.mock("./tour-hint", () => ({
  default: ({ onClose }: { onClose: () => void }) => (
    <div data-testid="hint">
      gợi ý <button onClick={onClose}>đóng</button>
    </div>
  ),
}));
vi.mock("./tour-runner", () => {
  if (hoisted.runnerFails.value) throw new Error("mạng");
  return { default: () => <div data-testid="runner">bộ chạy</div> };
});

const USER = { id: 8, role: "CUSTOMER", name: "A", email: "a@x", phone: null };

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  sessionStorage.clear();
  resetTourState();
  hoisted.pathname.value = "/";
  hoisted.me.value = { isPending: false, data: USER };
  hoisted.toastError.mockReset();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

describe("gợi ý lần đầu", () => {
  it("đã đăng nhập, đủ điều kiện: hiện sau 1,5 giây (không sớm hơn), ghi cờ phiên", async () => {
    render(<TourRoot />);
    await wait(1400);
    expect(screen.queryByTestId("hint")).toBeNull();
    await wait(200);
    expect(screen.getByTestId("hint")).toBeTruthy();
    expect(sessionStorage.getItem(HINT_SESSION_KEY)).toBe("u:8");
  });

  it("AC-02.6: chưa đăng nhập → không bao giờ tải gì, vùng live rỗng", async () => {
    hoisted.me.value = { isPending: false, data: null };
    const { container } = render(<TourRoot />);
    await wait(5000);
    expect(screen.queryByTestId("hint")).toBeNull();
    expect(container.querySelector("[aria-live]")?.textContent).toBe("");
  });

  it("vùng aria-live polite có sẵn từ đầu (kể cả khi chưa đăng nhập)", () => {
    const { container } = render(<TourRoot />);
    expect(container.querySelector('[role="status"][aria-live="polite"]')).not.toBeNull();
  });

  it.each(["/staff/scan", "/offline", "/booking/new"])("Q8: không gợi ý ở %s", async (path) => {
    hoisted.pathname.value = path;
    render(<TourRoot />);
    await wait(3000);
    expect(screen.queryByTestId("hint")).toBeNull();
  });

  it("AC-02.5: có thao tác (gõ / bấm) trong 1,5 giây chờ → huỷ", async () => {
    render(<TourRoot />);
    await wait(800);
    fireEvent.keyDown(window, { key: "a" });
    await wait(2000);
    expect(screen.queryByTestId("hint")).toBeNull();
    cleanup();
    render(<TourRoot />);
    await wait(800);
    act(() => {
      window.dispatchEvent(new Event("pointerdown"));
    });
    await wait(2000);
    expect(screen.queryByTestId("hint")).toBeNull();
  });

  it("AC-02.5: khung chat đang mở / bài đang chạy / hộp thoại mở → không gợi ý", async () => {
    act(() => setChatOpen(true));
    render(<TourRoot />);
    await wait(3000);
    expect(screen.queryByTestId("hint")).toBeNull();
    cleanup();
    act(() => setChatOpen(false));
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("data-state", "open");
    document.body.appendChild(dialog);
    render(<TourRoot />);
    await wait(3000);
    expect(screen.queryByTestId("hint")).toBeNull();
  });

  it("đã gợi ý trong phiên (tải lại / chuyển trang) → không hiện lần 2", async () => {
    sessionStorage.setItem(HINT_SESSION_KEY, "u:8");
    render(<TourRoot />);
    await wait(3000);
    expect(screen.queryByTestId("hint")).toBeNull();
  });

  it("'Đóng' gỡ gợi ý và không hiện lại trong phiên", async () => {
    render(<TourRoot />);
    await wait(1600);
    fireEvent.click(screen.getByRole("button", { name: "đóng" }));
    expect(screen.queryByTestId("hint")).toBeNull();
    await wait(3000);
    expect(screen.queryByTestId("hint")).toBeNull();
  });

  it("đã mở bài / noHint / đủ 2 lần → không gợi ý", async () => {
    localStorage.setItem(
      "sfc-tours:v1",
      JSON.stringify({ v: 1, owners: { "u:8": { t: {}, hints: 0, noHint: true, at: 1 } } }),
    );
    render(<TourRoot />);
    await wait(3000);
    expect(screen.queryByTestId("hint")).toBeNull();
  });
});

describe("bộ chạy nạp lười", () => {
  it("không có bài thì không nạp bộ chạy; startTour thì nạp và hiện", async () => {
    sessionStorage.setItem(HINT_SESSION_KEY, "u:8");
    render(<TourRoot />);
    expect(screen.queryByTestId("runner")).toBeNull();
    act(() => startTour("book-once"));
    await wait(10);
    expect(screen.getByTestId("runner")).toBeTruthy();
  });

  it("khi bài đang chạy thì không hiện gợi ý", async () => {
    render(<TourRoot />);
    act(() => startTour("book-once"));
    await wait(3000);
    expect(screen.queryByTestId("hint")).toBeNull();
    expect(getTourState().run).not.toBeNull();
  });
});
