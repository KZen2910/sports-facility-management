// @vitest-environment jsdom
import type { Role } from "@/lib/roles";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import { FakeEventSource } from "@/test/fake-event-source";
import { installMatchMedia, makeClient, notification, wrapper } from "./test-utils";

// notification-center TC-1822..1825, TC-1846: chuông, huy hiệu, aria-label, nạp lười, bàn phím.

const hoisted = vi.hoisted(() => ({
  fetchUnreadCount: vi.fn(),
  fetchNotifications: vi.fn(),
  markRead: vi.fn(),
  markAllRead: vi.fn(),
  push: vi.fn(),
  bellRootLoaded: vi.fn(),
  me: { isPending: false, data: null as null | { role: string; name: string } },
}));
vi.mock("./api", () => ({
  fetchUnreadCount: hoisted.fetchUnreadCount,
  fetchNotifications: hoisted.fetchNotifications,
  markRead: hoisted.markRead,
  markAllRead: hoisted.markAllRead,
  NOTIFICATIONS_PAGE_SIZE: 20,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: hoisted.push }),
  usePathname: () => "/",
}));
vi.mock("@/lib/toast", () => ({ toast: { error: vi.fn(), success: vi.fn(), info: vi.fn() } }));

import { BellRoot, badgeLabel, bellAriaLabel } from "./bell-root";

beforeEach(() => {
  FakeEventSource.reset();
  vi.stubGlobal("EventSource", FakeEventSource);
  installMatchMedia(true);
  hoisted.fetchUnreadCount.mockReset().mockResolvedValue(0);
  hoisted.fetchNotifications.mockReset().mockResolvedValue({ items: [], nextCursor: null });
  hoisted.push.mockReset();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const renderBell = (role: Role = "ADMIN") =>
  render(<BellRoot role={role} />, { wrapper: wrapper(makeClient()) });

describe("huy hiệu và aria-label", () => {
  it("hàm thuần: 1..9 hiện số, từ 10 hiện 9+; aria-label đọc số thật", () => {
    expect(badgeLabel(1)).toBe("1");
    expect(badgeLabel(9)).toBe("9");
    expect(badgeLabel(10)).toBe("9+");
    expect(badgeLabel(100)).toBe("9+");
    expect(bellAriaLabel(undefined)).toBe("Thông báo");
    expect(bellAriaLabel(0)).toBe("Thông báo");
    expect(bellAriaLabel(12)).toBe("Thông báo, 12 chưa đọc");
  });

  it.each([
    [3, "3", "Thông báo, 3 chưa đọc"],
    [1, "1", "Thông báo, 1 chưa đọc"],
    [9, "9", "Thông báo, 9 chưa đọc"],
    [10, "9+", "Thông báo, 10 chưa đọc"],
    [12, "9+", "Thông báo, 12 chưa đọc"],
    [100, "9+", "Thông báo, 100 chưa đọc"],
  ])("count %i → huy hiệu %s, aria-label %s, huy hiệu aria-hidden", async (count, badge, label) => {
    hoisted.fetchUnreadCount.mockResolvedValue(count);
    renderBell();
    const button = await screen.findByRole("button", { name: label });
    const el = screen.getByTestId("bell-badge");
    expect(el.textContent).toBe(badge);
    expect(el.getAttribute("aria-hidden")).toBe("true");
    expect(button.contains(el)).toBe(true);
  });

  it("count 0: không huy hiệu, aria-label chỉ là Thông báo", async () => {
    hoisted.fetchUnreadCount.mockResolvedValue(0);
    renderBell();
    await waitFor(() => expect(hoisted.fetchUnreadCount).toHaveBeenCalled());
    expect(screen.getByRole("button", { name: "Thông báo" })).toBeTruthy();
    expect(screen.queryByTestId("bell-badge")).toBeNull();
  });

  it("API lỗi 500: chuông vẫn hiện, không huy hiệu, không báo lỗi (AC-01.5)", async () => {
    hoisted.fetchUnreadCount.mockRejectedValue(new ApiError(500, "INTERNAL_ERROR", "lỗi"));
    renderBell();
    await waitFor(() => expect(hoisted.fetchUnreadCount).toHaveBeenCalled());
    expect(screen.getByRole("button", { name: "Thông báo" })).toBeTruthy();
    expect(screen.queryByTestId("bell-badge")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("thông báo tới qua SSE: huy hiệu tăng ngay không cần tải lại", async () => {
    hoisted.fetchUnreadCount.mockResolvedValue(2);
    renderBell("STAFF");
    await screen.findByRole("button", { name: "Thông báo, 2 chưa đọc" });
    FakeEventSource.latest().open();
    FakeEventSource.latest().emit("notification", notification(50));
    await screen.findByRole("button", { name: "Thông báo, 3 chưa đọc" });
  });
});

describe("mở chuông", () => {
  it("mở chuông tải lại số chưa đọc", async () => {
    const user = userEvent.setup();
    hoisted.fetchUnreadCount.mockResolvedValue(1);
    renderBell();
    await screen.findByRole("button", { name: "Thông báo, 1 chưa đọc" });
    const before = hoisted.fetchUnreadCount.mock.calls.length;
    await user.click(screen.getByRole("button", { name: "Thông báo, 1 chưa đọc" }));
    await waitFor(() => expect(hoisted.fetchUnreadCount.mock.calls.length).toBeGreaterThan(before));
  });

  it("bàn phím: Tab tới chuông, Enter mở, Esc đóng và trả focus về chuông (TC-1846)", async () => {
    const user = userEvent.setup();
    hoisted.fetchNotifications.mockResolvedValue({ items: [notification(1)], nextCursor: null });
    renderBell();
    await user.tab();
    const bell = screen.getByRole("button", { name: "Thông báo" });
    expect(document.activeElement).toBe(bell);
    await user.keyboard("{Enter}");
    expect(await screen.findByRole("dialog", { name: "Thông báo" })).toBeTruthy();
    await screen.findByText("Đơn mới #1");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(bell);
  });
});
