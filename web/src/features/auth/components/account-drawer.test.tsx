// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { admin, customer, installMatchMedia, staff } from "./account-menu.test-utils";

const logoutState = { isPending: false, mutate: vi.fn() };
const unread = { value: 0 };
vi.mock("../hooks", () => ({ useLogout: () => logoutState }));
vi.mock("@/features/live-chat/unread-store", () => ({
  useStaffUnread: () => unread.value,
  badgeText: (n: number) => (n >= 10 ? "9+" : String(n)),
}));

import { AccountDrawer } from "./account-drawer";

beforeEach(() => {
  installMatchMedia(true);
  logoutState.isPending = false;
  logoutState.mutate.mockReset();
  unread.value = 0;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const trigger = (name: string) => screen.getByRole("button", { name });

describe("AccountDrawer (US-03)", () => {
  it("nút mở có aria-haspopup=dialog, aria-expanded; mở ra là dialog modal tên 'Tài khoản'", async () => {
    const user = userEvent.setup();
    render(<AccountDrawer user={customer} />);
    const opener = trigger("Nguyễn An <b>");
    expect(opener.getAttribute("aria-haspopup")).toBe("dialog");
    expect(opener.getAttribute("aria-expanded")).toBe("false");
    await user.click(opener);
    const dialog = await screen.findByRole("dialog", { name: "Tài khoản" });
    expect(opener.getAttribute("aria-expanded")).toBe("true");
    expect(opener.getAttribute("aria-controls")).toBe(dialog.id);
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    // Tên người dùng hiện nguyên văn, không thành thẻ HTML
    expect(within(dialog).getByText("Nguyễn An <b>")).toBeTruthy();
    expect(within(dialog).getByText("Khách hàng · an@example.com")).toBeTruthy();
  });

  it("thứ tự: link theo vai trò → Giao diện tối + switch → Đăng xuất ở cuối (Quản lý)", async () => {
    const user = userEvent.setup();
    render(<AccountDrawer user={admin} />);
    await user.click(trigger("Chi"));
    const dialog = await screen.findByRole("dialog");
    const nav = within(dialog).getByRole("navigation", { name: "Tài khoản" });
    expect(
      within(nav)
        .getAllByRole("link")
        .map((a) => a.textContent),
    ).toEqual([
      "Tổng quan",
      "Lịch sân hôm nay",
      "Hộp thư",
      "Quét mã check-in",
      "Việc của tôi",
      "Hồ sơ",
    ]);
    const toggle = within(dialog).getByRole("switch", { name: "Giao diện tối" });
    const logout = within(dialog).getByRole("button", { name: "Đăng xuất" });
    expect(nav.compareDocumentPosition(toggle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(toggle.compareDocumentPosition(logout) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("khách hàng chỉ có Đơn của tôi và Hồ sơ", async () => {
    const user = userEvent.setup();
    render(<AccountDrawer user={customer} />);
    await user.click(trigger("Nguyễn An <b>"));
    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog)
        .getAllByRole("link")
        .map((a) => a.textContent),
    ).toEqual(["Đơn của tôi", "Hồ sơ"]);
  });

  it("nhân viên có huy hiệu Hộp thư kèm chữ sr-only", async () => {
    unread.value = 3;
    const user = userEvent.setup();
    render(<AccountDrawer user={staff} />);
    await user.click(trigger("Bình"));
    const dialog = await screen.findByRole("dialog");
    const inbox = within(dialog).getByRole("link", { name: /Hộp thư/ });
    expect(inbox.textContent).toContain("3");
    expect(within(inbox).getByText("3 cuộc chưa đọc").className).toContain("sr-only");
  });

  it("Esc đóng và trả focus về nút tài khoản", async () => {
    const user = userEvent.setup();
    render(<AccountDrawer user={customer} />);
    const opener = trigger("Nguyễn An <b>");
    await user.click(opener);
    await screen.findByRole("dialog");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(opener);
  });

  it("nút X (tên 'Đóng') đóng ngăn kéo", async () => {
    const user = userEvent.setup();
    render(<AccountDrawer user={customer} />);
    await user.click(trigger("Nguyễn An <b>"));
    await user.click(await screen.findByRole("button", { name: "Đóng" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("chọn link thì đóng ngăn kéo và không trả focus về nút (để h1 trang mới nhận focus)", async () => {
    const user = userEvent.setup();
    render(<AccountDrawer user={customer} />);
    const opener = trigger("Nguyễn An <b>");
    await user.click(opener);
    const link = await screen.findByRole("link", { name: "Hồ sơ" });
    link.addEventListener("click", (event) => event.preventDefault());
    await user.click(link);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).not.toBe(opener);
  });

  it("đăng xuất: gọi mutate, nút đang chạy bị khoá và đổi chữ; ngăn kéo vẫn mở", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<AccountDrawer user={customer} />);
    await user.click(trigger("Nguyễn An <b>"));
    await user.click(await screen.findByRole("button", { name: "Đăng xuất" }));
    expect(logoutState.mutate).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("dialog")).toBeTruthy();
    logoutState.isPending = true;
    rerender(<AccountDrawer user={customer} />);
    const busy = screen.getByRole("button", { name: "Đang đăng xuất..." }) as HTMLButtonElement;
    expect(busy.disabled).toBe(true);
    logoutState.isPending = false; // lỗi: về trạng thái thường, vẫn mở
    rerender(<AccountDrawer user={customer} />);
    expect(screen.getByRole("button", { name: "Đăng xuất" })).toBeTruthy();
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("ghi đè chuyển động chỉ ở ngăn kéo: 250ms mở, 200ms đóng, tắt khi giảm chuyển động", async () => {
    const user = userEvent.setup();
    render(<AccountDrawer user={customer} />);
    await user.click(trigger("Nguyễn An <b>"));
    const dialog = await screen.findByRole("dialog");
    expect(dialog.className).toContain("data-open:duration-250");
    expect(dialog.className).toContain("data-closed:duration-200");
    expect(dialog.className).toContain("motion-reduce:data-open:animate-none");
  });
});
