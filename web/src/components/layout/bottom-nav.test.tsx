// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Role } from "@/lib/roles";
import { activeBottomNavHref, bottomNavItemsFor, isBottomNavVisible } from "./bottom-nav-items";
import { BottomNav } from "./bottom-nav";

// Đợt 4, mục 4.1: thanh điều hướng đáy theo vai trò, ẩn ở /booking, /login, /register, /admin.

const state = vi.hoisted(() => ({
  pathname: "/venues",
  me: { isPending: false, data: null as { role: Role } | null },
}));

vi.mock("next/navigation", () => ({ usePathname: () => state.pathname }));
vi.mock("@/features/auth/hooks", () => ({ useMe: () => state.me }));

afterEach(() => {
  cleanup();
  state.pathname = "/venues";
  state.me = { isPending: false, data: null };
});

const setup = (pathname: string, role: Role | null, isPending = false) => {
  state.pathname = pathname;
  state.me = { isPending, data: role ? { role } : null };
  return render(<BottomNav />);
};

const linkNames = () =>
  within(screen.getByRole("navigation", { name: "Điều hướng nhanh" }))
    .getAllByRole("link")
    .map((link) => [link.textContent, link.getAttribute("href")]);

describe("bottomNavItemsFor", () => {
  it("khách và chưa đăng nhập: Tìm sân, Đơn của tôi, Tài khoản", () => {
    expect(bottomNavItemsFor("CUSTOMER").map((i) => i.href)).toEqual([
      "/venues",
      "/account/bookings",
      "/account",
    ]);
    expect(bottomNavItemsFor(null).map((i) => i.href)).toEqual([
      "/venues",
      "/account/bookings",
      "/login",
    ]);
  });

  it("nhân viên: Lịch hôm nay, Hộp thư, Việc của tôi, Tài khoản", () => {
    expect(bottomNavItemsFor("STAFF").map((i) => i.href)).toEqual([
      "/staff",
      "/staff/inbox",
      "/staff/tasks",
      "/account",
    ]);
  });

  it("admin: không có mục", () => {
    expect(bottomNavItemsFor("ADMIN")).toEqual([]);
  });
});

describe("isBottomNavVisible", () => {
  it.each(["/", "/venues", "/venues/san-a", "/account", "/account/bookings", "/staff/tasks"])(
    "%s: hiện",
    (path) => {
      expect(isBottomNavVisible(path, "CUSTOMER")).toBe(true);
    },
  );

  it.each(["/booking/new", "/login", "/register", "/admin", "/admin/tasks"])("%s: ẩn", (path) => {
    expect(isBottomNavVisible(path, "CUSTOMER")).toBe(false);
  });

  it("admin: ẩn ở mọi trang; đường dẫn giống tiền tố nhưng khác đoạn vẫn hiện", () => {
    expect(isBottomNavVisible("/venues", "ADMIN")).toBe(false);
    expect(isBottomNavVisible("/administrator", null)).toBe(true);
  });
});

describe("activeBottomNavHref", () => {
  const items = bottomNavItemsFor("CUSTOMER");

  it("khớp đường dẫn dài nhất", () => {
    expect(activeBottomNavHref("/account/bookings", items)).toBe("/account/bookings");
    expect(activeBottomNavHref("/account", items)).toBe("/account");
    expect(activeBottomNavHref("/venues/san-a", items)).toBe("/venues");
  });

  it("không có mục khớp → null", () => {
    expect(activeBottomNavHref("/", items)).toBeNull();
    expect(activeBottomNavHref(null, items)).toBeNull();
  });
});

describe("BottomNav", () => {
  it("khách: 3 mục, mục đang ở có aria-current", () => {
    setup("/venues/san-a", "CUSTOMER");
    expect(linkNames()).toEqual([
      ["Tìm sân", "/venues"],
      ["Đơn của tôi", "/account/bookings"],
      ["Tài khoản", "/account"],
    ]);
    expect(screen.getByRole("link", { name: "Tìm sân" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "Tài khoản" }).getAttribute("aria-current")).toBeNull();
  });

  it("chưa đăng nhập: Tài khoản trỏ về /login", () => {
    setup("/", null);
    expect(screen.getByRole("link", { name: "Tài khoản" }).getAttribute("href")).toBe("/login");
  });

  it("nhân viên: Lịch hôm nay, Hộp thư, Việc của tôi, Tài khoản", () => {
    setup("/staff/tasks", "STAFF");
    expect(linkNames().map(([name]) => name)).toEqual([
      "Lịch hôm nay",
      "Hộp thư",
      "Việc của tôi",
      "Tài khoản",
    ]);
    expect(screen.getByRole("link", { name: "Việc của tôi" }).getAttribute("aria-current")).toBe(
      "page",
    );
    expect(
      screen.getByRole("link", { name: "Lịch hôm nay" }).getAttribute("aria-current"),
    ).toBeNull();
  });

  it.each([
    ["/booking/new", "CUSTOMER"],
    ["/login", null],
    ["/register", null],
    ["/admin", "ADMIN"],
    ["/venues", "ADMIN"],
  ] as const)("%s (%s): không hiện", (path, role) => {
    const { container } = setup(path, role);
    expect(screen.queryByRole("navigation", { name: "Điều hướng nhanh" })).toBeNull();
    expect(container.innerHTML).toBe("");
  });

  it("đang tải vai trò: giữ chỗ cùng khung, chưa có link", () => {
    const { container } = setup("/venues", null, true);
    const nav = screen.getByRole("navigation", { name: "Điều hướng nhanh" });
    expect(within(nav).queryAllByRole("link")).toHaveLength(0);
    // khối đệm + thanh đáy đều có mặt để bố cục không nhảy
    expect(container.children).toHaveLength(2);
  });
});

describe("BottomNav: huy hiệu Hộp thư (live-chat TC-253)", () => {
  it("nhân viên có cuộc chưa đọc: mục Hộp thư hiện số cuộc, đọc được bằng trình đọc màn hình; về 0 thì ẩn", async () => {
    const store = await import("@/features/live-chat/unread-store");
    store.setStaffUnread(3);
    setup("/staff", "STAFF");
    const inbox = screen.getByRole("link", { name: /Hộp thư/ });
    expect(inbox.textContent).toContain("3");
    expect(inbox.textContent).toContain("3 cuộc chưa đọc");
    expect(screen.getByRole("link", { name: /Việc của tôi/ }).textContent).not.toContain(
      "cuộc chưa đọc",
    );
    cleanup();
    store.setStaffUnread(0);
    setup("/staff", "STAFF");
    expect(screen.getByRole("link", { name: "Hộp thư" }).textContent).toBe("Hộp thư");
    store.resetChatState();
  });
});
