// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { customer, installMatchMedia, staff } from "./account-menu.test-utils";

const logoutState = { isPending: false, mutate: vi.fn() };
const unread = { value: 0 };
vi.mock("../hooks", () => ({ useLogout: () => logoutState }));
vi.mock("@/features/live-chat/unread-store", () => ({
  useStaffUnread: () => unread.value,
  badgeText: (n: number) => (n >= 10 ? "9+" : String(n)),
}));

import { UserMenu } from "./user-menu";

let setNarrow: (narrow: boolean) => void;

beforeEach(() => {
  setNarrow = installMatchMedia(false);
  logoutState.isPending = false;
  logoutState.mutate.mockReset();
  unread.value = 0;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("UserMenu (hình thức theo cỡ màn, Q4)", () => {
  it("≥ 640px: dropdown (aria-haspopup=menu), không phải dialog", async () => {
    const user = userEvent.setup();
    render(<UserMenu user={customer} />);
    const opener = screen.getByRole("button", { name: "Nguyễn An <b>" });
    expect(opener.getAttribute("aria-haspopup")).toBe("menu");
    await user.click(opener);
    expect(await screen.findByRole("menu")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getAllByRole("menuitem").map((el) => el.textContent)).toEqual([
      "Đơn của tôi",
      "Hồ sơ",
      "Đăng xuất",
    ]);
  });

  it("< 640px: ngăn kéo (dialog)", async () => {
    setNarrow(true);
    const user = userEvent.setup();
    render(<UserMenu user={customer} />);
    const opener = screen.getByRole("button", { name: "Nguyễn An <b>" });
    expect(opener.getAttribute("aria-haspopup")).toBe("dialog");
    await user.click(opener);
    expect(await screen.findByRole("dialog", { name: "Tài khoản" })).toBeTruthy();
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("qua mốc 640px khi đang mở: menu đóng, không còn lớp phủ / khoá cuộn", async () => {
    setNarrow(true);
    const user = userEvent.setup();
    render(<UserMenu user={customer} />);
    await user.click(screen.getByRole("button", { name: "Nguyễn An <b>" }));
    await screen.findByRole("dialog");
    act(() => setNarrow(false));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.querySelector('[data-slot="sheet-overlay"]')).toBeNull();
    expect(document.body.style.pointerEvents).not.toBe("none");
    // và dropdown đang đóng, mở lại bình thường
    const opener = screen.getByRole("button", { name: "Nguyễn An <b>" });
    expect(opener.getAttribute("aria-expanded")).toBe("false");
    await user.click(opener);
    expect(await screen.findByRole("menu")).toBeTruthy();
  });

  it("dropdown: huy hiệu Hộp thư của nhân viên và 'Đang đăng xuất...'", async () => {
    unread.value = 12;
    logoutState.isPending = true;
    const user = userEvent.setup();
    render(<UserMenu user={staff} />);
    await user.click(screen.getByRole("button", { name: "Bình" }));
    const inbox = await screen.findByRole("menuitem", { name: /Hộp thư/ });
    expect(inbox.textContent).toContain("9+");
    expect(screen.getByText("12 cuộc chưa đọc").className).toContain("sr-only");
    expect(screen.getByRole("menuitem", { name: "Đang đăng xuất..." })).toBeTruthy();
  });

  it("dropdown: 'Đăng xuất' là mục nguy hiểm và gọi mutate", async () => {
    const user = userEvent.setup();
    render(<UserMenu user={customer} />);
    await user.click(screen.getByRole("button", { name: "Nguyễn An <b>" }));
    const logout = await screen.findByRole("menuitem", { name: "Đăng xuất" });
    expect(logout.getAttribute("data-variant")).toBe("destructive");
    await user.click(logout);
    expect(logoutState.mutate).toHaveBeenCalledTimes(1);
  });
});
