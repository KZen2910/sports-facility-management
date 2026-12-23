// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

// notification-center TC-1825 (BR-12, AC-01.3): chưa đăng nhập thì không render chuông, không tải chunk chuông,
// không gọi API thông báo, không mở EventSource.

const hoisted = vi.hoisted(() => ({
  me: { isPending: false, data: null as null | { id: number; role: string; name: string } },
  chunkLoaded: vi.fn(),
  fetchMock: vi.fn(),
  esMock: vi.fn(),
}));
vi.mock("@/features/auth/hooks", () => ({ useMe: () => hoisted.me }));
vi.mock("next/navigation", () => ({ usePathname: () => "/venues" }));
vi.mock("@/features/auth/components/user-menu", () => ({
  UserMenu: () => <div data-testid="user-menu" />,
}));
vi.mock("./bell-root", () => {
  hoisted.chunkLoaded();
  return { BellRoot: () => <button type="button">Thông báo (thật)</button> };
});

import { UserNav } from "@/features/auth/components/user-nav";

beforeEach(() => {
  hoisted.chunkLoaded.mockClear();
  hoisted.fetchMock.mockReset();
  hoisted.esMock.mockReset();
  vi.stubGlobal("fetch", hoisted.fetchMock);
  vi.stubGlobal("EventSource", hoisted.esMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const renderNav = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <UserNav />
    </QueryClientProvider>,
  );

describe("chuông nạp lười", () => {
  it("chưa đăng nhập: không chuông, không placeholder, không tải chunk, không gọi gì", async () => {
    hoisted.me = { isPending: false, data: null };
    renderNav();
    expect(screen.getByRole("link", { name: "Đăng nhập" })).toBeTruthy();
    expect(screen.queryByText("Thông báo (thật)")).toBeNull();
    expect(screen.queryByTestId("bell-placeholder")).toBeNull();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(hoisted.chunkLoaded).not.toHaveBeenCalled();
    expect(hoisted.fetchMock).not.toHaveBeenCalled();
    expect(hoisted.esMock).not.toHaveBeenCalled();
  });

  it("đang xác định phiên (useMe đang tải): chưa có chuông, chưa tải chunk", async () => {
    hoisted.me = { isPending: true, data: null };
    renderNav();
    expect(screen.queryByTestId("bell-placeholder")).toBeNull();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(hoisted.chunkLoaded).not.toHaveBeenCalled();
  });

  it("đã đăng nhập: chỗ giữ 44px hiện ngay rồi chuông thật thay vào, đứng trước menu tài khoản", async () => {
    hoisted.me = { isPending: false, data: { id: 1, role: "CUSTOMER", name: "An" } };
    renderNav();
    expect(screen.getByTestId("bell-placeholder").className).toContain("size-11");
    const bell = await screen.findByText("Thông báo (thật)");
    await waitFor(() => expect(hoisted.chunkLoaded).toHaveBeenCalledTimes(1));
    const menu = screen.getByTestId("user-menu");
    expect(bell.compareDocumentPosition(menu) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
