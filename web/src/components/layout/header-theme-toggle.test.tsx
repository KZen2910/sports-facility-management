// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const meState: { data: unknown } = { data: null };
vi.mock("@/features/auth/hooks", () => ({ useMe: () => meState }));

import { HeaderThemeToggle } from "./header-theme-toggle";

beforeEach(() => {
  vi.stubGlobal(
    "matchMedia",
    (query: string) =>
      ({
        matches: false,
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }) as unknown as MediaQueryList,
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const toggle = () => screen.getByRole("switch", { name: "Giao diện tối", hidden: true });

describe("HeaderThemeToggle (Q3)", () => {
  it("chưa đăng nhập: nút luôn hiện ở mọi cỡ màn", () => {
    meState.data = null;
    render(<HeaderThemeToggle />);
    expect(toggle().className).not.toContain("max-sm:hidden");
  });

  it("đã đăng nhập: ẩn dưới 640px (nút nằm trong ngăn kéo tài khoản)", () => {
    meState.data = { id: "u1", name: "An", role: "CUSTOMER", email: "a@x.vn" };
    render(<HeaderThemeToggle />);
    expect(toggle().className).toContain("max-sm:hidden");
    expect(toggle().className).toContain("tt-hide-sm");
    expect(toggle().className).toContain("tt-root");
  });
});
