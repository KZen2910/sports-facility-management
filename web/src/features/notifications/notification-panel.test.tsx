// @vitest-environment jsdom
import { QueryClient } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import { FakeEventSource } from "@/test/fake-event-source";
import { axeViolations } from "@/test/axe";
import { notificationKeys } from "./query-keys";
import { installMatchMedia, makeClient, notification, page, wrapper } from "./test-utils";

// notification-center TC-1832..1834, TC-1836..1842 (AC-02.x, AC-03.x): popover / sheet, 4 trạng thái, đánh dấu đã đọc.

const hoisted = vi.hoisted(() => ({
  fetchUnreadCount: vi.fn(),
  fetchNotifications: vi.fn(),
  markRead: vi.fn(),
  markAllRead: vi.fn(),
  push: vi.fn(),
  toastError: vi.fn(),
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
vi.mock("@/lib/toast", () => ({
  toast: { error: hoisted.toastError, success: vi.fn(), info: vi.fn() },
}));

import { BellRoot } from "./bell-root";

let client: QueryClient;
let setDesktop: (desktop: boolean) => void;

beforeEach(() => {
  FakeEventSource.reset();
  vi.stubGlobal("EventSource", FakeEventSource);
  setDesktop = installMatchMedia(true);
  client = makeClient();
  hoisted.fetchUnreadCount.mockReset().mockResolvedValue(2);
  hoisted.fetchNotifications.mockReset().mockResolvedValue({ items: [], nextCursor: null });
  hoisted.markRead.mockReset().mockResolvedValue({ id: 1, readAt: "x", unreadCount: 1 });
  hoisted.markAllRead.mockReset().mockResolvedValue({ updated: 2, unreadCount: 0 });
  hoisted.push.mockReset();
  hoisted.toastError.mockReset();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function openBell(label = /^Thông báo/) {
  const user = userEvent.setup();
  render(<BellRoot role="ADMIN" />, { wrapper: wrapper(client) });
  await waitFor(() => expect(hoisted.fetchUnreadCount).toHaveBeenCalled());
  await user.click(await screen.findByRole("button", { name: label }));
  return user;
}

const unreadBadge = () => client.getQueryData<number>(notificationKeys.unread());

describe("hình thức theo cỡ màn (TC-1832)", () => {
  it("≥ 768px: popover rộng 380px, cao tối đa 480px; Esc đóng", async () => {
    hoisted.fetchNotifications.mockResolvedValue({ items: [notification(1)], nextCursor: null });
    const user = await openBell();
    const dialog = await screen.findByRole("dialog", { name: "Thông báo" });
    expect(dialog.getAttribute("data-slot")).toBe("popover-content");
    expect(dialog.className).toContain("w-[380px]");
    expect(dialog.className).toContain("max-h-[480px]");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("≥ 768px: bấm ra ngoài đóng popover", async () => {
    const user = await openBell();
    await screen.findByRole("dialog", { name: "Thông báo" });
    await user.click(document.body);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("< 768px: sheet cao 85% có nút Đóng, đóng trả focus về chuông", async () => {
    setDesktop(false);
    const user = await openBell();
    const dialog = await screen.findByRole("dialog", { name: "Thông báo" });
    expect(dialog.getAttribute("data-slot")).toBe("sheet-content");
    expect(dialog.className).toContain("h-[85dvh]");
    await user.click(within(dialog).getByRole("button", { name: "Đóng" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(screen.getByRole("button", { name: /^Thông báo/ }));
  });

  it("qua mốc 768px khi đang mở: panel tự đóng", async () => {
    await openBell();
    await screen.findByRole("dialog");
    setDesktop(false);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});

describe("4 trạng thái (TC-1833)", () => {
  it("đang tải: 4 skeleton, không hiện lỗi", async () => {
    hoisted.fetchNotifications.mockReturnValue(new Promise(() => {}));
    await openBell();
    const status = await screen.findByRole("status");
    expect(status.querySelectorAll(":scope > div")).toHaveLength(4);
    expect(status.querySelectorAll("[data-slot=skeleton]").length).toBeGreaterThanOrEqual(4);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("lỗi: câu tiếng Việt + Thử lại; bấm thì hiện dữ liệu; không hiện mã HTTP", async () => {
    hoisted.fetchNotifications
      .mockRejectedValueOnce(new ApiError(500, "INTERNAL_ERROR", "boom"))
      .mockResolvedValue({ items: [notification(7)], nextCursor: null });
    const user = await openBell();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Không tải được thông báo");
    expect(alert.textContent).not.toMatch(/500|INTERNAL|boom/);
    await user.click(within(alert).getByRole("button", { name: "Thử lại" }));
    expect(await screen.findByText("Đơn mới #7")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("rỗng: hướng dẫn, nút Đánh dấu tất cả bị vô hiệu khi 0 chưa đọc", async () => {
    hoisted.fetchUnreadCount.mockResolvedValue(0);
    await openBell();
    expect(await screen.findByText("Bạn chưa có thông báo nào")).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: "Đánh dấu đã đọc tất cả" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  it("có dữ liệu: <ul> các dòng, không lỗi tiếp cận (axe)", async () => {
    hoisted.fetchNotifications.mockResolvedValue({
      items: [notification(2), notification(1, { readAt: new Date().toISOString() })],
      nextCursor: null,
    });
    await openBell();
    const list = await screen.findByRole("list", { name: "Danh sách thông báo" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
    const dialog = screen.getByRole("dialog");
    expect(await axeViolations(dialog)).toEqual([]);
  });
});

describe("danh sách và Xem thêm (TC-1834)", () => {
  it("20 dòng đầu, Xem thêm tải tiếp 20 rồi 5; hết thì ẩn nút", async () => {
    hoisted.fetchNotifications
      .mockResolvedValueOnce(page(45, 20, 26))
      .mockResolvedValueOnce(page(25, 20, 6))
      .mockResolvedValueOnce(page(5, 5, null));
    const user = await openBell();
    await screen.findByText("Đơn mới #45");
    expect(screen.getAllByRole("listitem")).toHaveLength(20);
    expect(hoisted.fetchNotifications).toHaveBeenLastCalledWith(
      { cursor: undefined },
      expect.anything(),
    );

    await user.click(screen.getByRole("button", { name: "Xem thêm" }));
    await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(40));
    expect(hoisted.fetchNotifications).toHaveBeenLastCalledWith({ cursor: 26 }, expect.anything());

    await user.click(screen.getByRole("button", { name: "Xem thêm" }));
    await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(45));
    expect(hoisted.fetchNotifications).toHaveBeenLastCalledWith({ cursor: 6 }, expect.anything());
    expect(screen.queryByRole("button", { name: "Xem thêm" })).toBeNull();
  });

  it("TC-1859 (C4): lỗi khi Xem thêm → giữ danh sách, hiện 'Không tải được thông báo' và Thử lại; bấm thử lại tải tiếp", async () => {
    hoisted.fetchNotifications
      .mockResolvedValueOnce(page(45, 20, 26))
      .mockRejectedValueOnce(new ApiError(500, "INTERNAL_ERROR", "x"))
      .mockResolvedValueOnce(page(25, 5, null));
    const user = await openBell();
    await screen.findByText("Đơn mới #45");
    await user.click(screen.getByRole("button", { name: "Xem thêm" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Không tải được thông báo");
    expect(screen.getAllByRole("listitem")).toHaveLength(20);
    await user.click(within(alert).getByRole("button", { name: "Thử lại" }));
    await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(25));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("dòng chưa đọc có chữ sr-only 'Chưa đọc', thời gian tương đối; dòng đã đọc thì không", async () => {
    hoisted.fetchNotifications.mockResolvedValue({
      items: [notification(2), notification(1, { readAt: new Date().toISOString() })],
      nextCursor: null,
    });
    await openBell();
    const items = await screen.findAllByRole("listitem");
    expect(items[0].textContent).toContain("Chưa đọc");
    expect(items[0].textContent).toContain("5 phút trước");
    expect(items[0].getAttribute("data-unread")).toBe("true");
    expect(items[1].textContent).not.toContain("Chưa đọc");
  });
});

describe("bấm dòng (TC-1836, TC-1837, TC-1838)", () => {
  it("dòng chưa đọc: PATCH, huy hiệu giảm 1 ngay, dòng thành đã đọc, đóng panel, điều hướng", async () => {
    hoisted.fetchNotifications.mockResolvedValue({
      items: [notification(1), notification(2)],
      nextCursor: null,
    });
    hoisted.markRead.mockReturnValue(new Promise(() => {})); // chưa trả: kiểm cập nhật lạc quan
    const user = await openBell();
    const row = (await screen.findByText("Đơn mới #1")).closest("button") as HTMLButtonElement;
    await user.click(row);
    expect(hoisted.markRead).toHaveBeenCalledWith(1);
    expect(hoisted.push).toHaveBeenCalledWith("/admin/bookings?bookingId=1");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(unreadBadge()).toBe(1);
  });

  it("dòng đã đọc: không gọi PATCH, vẫn điều hướng", async () => {
    hoisted.fetchNotifications.mockResolvedValue({
      items: [notification(1, { readAt: new Date().toISOString() })],
      nextCursor: null,
    });
    const user = await openBell();
    await user.click((await screen.findByText("Đơn mới #1")).closest("button") as HTMLElement);
    expect(hoisted.markRead).not.toHaveBeenCalled();
    expect(hoisted.push).toHaveBeenCalledWith("/admin/bookings?bookingId=1");
  });

  it.each(["//evil.com", "https://evil.com", "javascript:alert(1)", ""])(
    "href %j: không điều hướng, vẫn đánh dấu đã đọc và đóng panel",
    async (href) => {
      hoisted.fetchNotifications.mockResolvedValue({
        items: [notification(1, { href })],
        nextCursor: null,
      });
      const user = await openBell();
      await user.click((await screen.findByText("Đơn mới #1")).closest("button") as HTMLElement);
      expect(hoisted.push).not.toHaveBeenCalled();
      expect(hoisted.markRead).toHaveBeenCalledWith(1);
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    },
  );

  it("tiêu đề / nội dung có HTML được hiện nguyên văn, không thực thi", async () => {
    const evil = "<img src=x onerror=alert(1)>";
    hoisted.fetchNotifications.mockResolvedValue({
      items: [notification(1, { title: evil, body: evil })],
      nextCursor: null,
    });
    await openBell();
    const list = await screen.findByRole("list", { name: "Danh sách thông báo" });
    expect(list.querySelector("img")).toBeNull();
    expect(list.textContent).toContain(evil);
  });
});

describe("nút nhỏ Đánh dấu đã đọc (TC-1839)", () => {
  it("chỉ dòng đó đã đọc, huy hiệu giảm 1, không điều hướng, panel vẫn mở; dòng đã đọc không có nút", async () => {
    hoisted.fetchNotifications.mockResolvedValue({
      items: [notification(2), notification(1, { readAt: new Date().toISOString() })],
      nextCursor: null,
    });
    const user = await openBell();
    const button = await screen.findByRole("button", { name: "Đánh dấu đã đọc: Đơn mới #2" });
    expect(screen.queryByRole("button", { name: "Đánh dấu đã đọc: Đơn mới #1" })).toBeNull();
    await user.click(button);
    expect(hoisted.markRead).toHaveBeenCalledWith(2);
    expect(hoisted.push).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeTruthy();
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Đánh dấu đã đọc: Đơn mới #2" })).toBeNull(),
    );
    expect(unreadBadge()).toBe(1);
  });
});

describe("Đánh dấu đã đọc tất cả (TC-1840)", () => {
  it("lạc quan: huy hiệu về 0, mọi dòng đã đọc, gửi upToId = id lớn nhất trong cache", async () => {
    hoisted.fetchUnreadCount.mockResolvedValue(5);
    hoisted.fetchNotifications.mockResolvedValue(page(14, 5, null));
    hoisted.markAllRead.mockReturnValue(new Promise(() => {}));
    const user = await openBell();
    await screen.findByText("Đơn mới #14");
    await user.click(screen.getByRole("button", { name: "Đánh dấu đã đọc tất cả" }));
    expect(hoisted.markAllRead).toHaveBeenCalledWith(14);
    await waitFor(() => expect(unreadBadge()).toBe(0));
    await waitFor(() =>
      screen
        .getAllByRole("listitem")
        .forEach((li) => expect(li.getAttribute("data-unread")).toBe("false")),
    );
  });

  it("API lỗi: trả lại trạng thái cũ và hiện toast tiếng Việt", async () => {
    hoisted.fetchUnreadCount.mockResolvedValue(5);
    hoisted.fetchNotifications.mockResolvedValue(page(14, 5, null));
    hoisted.markAllRead.mockRejectedValue(new ApiError(500, "INTERNAL_ERROR", "boom"));
    const user = await openBell();
    await screen.findByText("Đơn mới #14");
    await user.click(screen.getByRole("button", { name: "Đánh dấu đã đọc tất cả" }));
    await waitFor(() =>
      expect(hoisted.toastError).toHaveBeenCalledWith("Không cập nhật được, vui lòng thử lại"),
    );
    expect(unreadBadge()).toBe(5);
    expect(
      screen.getAllByRole("listitem").every((li) => li.getAttribute("data-unread") === "true"),
    ).toBe(true);
  });

  it("máy chủ báo còn chưa đọc (thông báo tới trong lúc bấm): lấy số thật làm chuẩn", async () => {
    hoisted.fetchUnreadCount.mockResolvedValue(5);
    hoisted.fetchNotifications.mockResolvedValue(page(14, 5, null));
    hoisted.markAllRead.mockResolvedValue({ updated: 5, unreadCount: 1 });
    const user = await openBell();
    await screen.findByText("Đơn mới #14");
    await user.click(screen.getByRole("button", { name: "Đánh dấu đã đọc tất cả" }));
    await waitFor(() => expect(unreadBadge()).toBe(1));
  });
});

describe("mở rồi đóng không tự đọc (TC-1841)", () => {
  it("không gọi PATCH hay read-all, huy hiệu vẫn 3", async () => {
    hoisted.fetchUnreadCount.mockResolvedValue(3);
    hoisted.fetchNotifications.mockResolvedValue(page(3, 3, null));
    const user = await openBell();
    await screen.findByText("Đơn mới #3");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(hoisted.markRead).not.toHaveBeenCalled();
    expect(hoisted.markAllRead).not.toHaveBeenCalled();
    expect(unreadBadge()).toBe(3);
  });
});

describe("lỗi khi đánh dấu (TC-1842)", () => {
  it.each([
    ["NOTIFICATION_NOT_FOUND", 404, "Không tìm thấy thông báo"],
    ["TOO_MANY_REQUESTS", 429, "Bạn thao tác quá nhanh, vui lòng thử lại sau"],
    ["INTERNAL_ERROR", 500, "Không cập nhật được, vui lòng thử lại"],
  ])("%s → %s, hoàn lại huy hiệu, không hiện mã HTTP", async (code, status, message) => {
    hoisted.fetchUnreadCount.mockResolvedValue(2);
    hoisted.fetchNotifications.mockResolvedValue({
      items: [notification(2), notification(1)],
      nextCursor: null,
    });
    hoisted.markRead.mockRejectedValue(new ApiError(status, code, "kỹ thuật"));
    const user = await openBell();
    await user.click(await screen.findByRole("button", { name: "Đánh dấu đã đọc: Đơn mới #2" }));
    await waitFor(() => expect(hoisted.toastError).toHaveBeenCalledWith(message));
    expect(hoisted.toastError.mock.calls[0][0]).not.toMatch(/\b(404|429|500)\b/);
    expect(unreadBadge()).toBe(2);
    expect(screen.getByRole("button", { name: "Đánh dấu đã đọc: Đơn mới #2" })).toBeTruthy();
  });
});
