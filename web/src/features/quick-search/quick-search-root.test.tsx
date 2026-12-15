// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ME_QUERY_KEY } from "@/features/auth/hooks";
import type { CurrentUser } from "@/features/auth/types";
import { HEADER_ACTIONS_ID, QuickSearchRoot } from "./quick-search-root";

// ux-power TC-162, TC-165 (AC-02.4, BR-01, BR-08): Khách không có nút và Ctrl+K của trình duyệt không bị
// chặn; Quản lý / Nhân viên có nút "Tìm nhanh" trong ô #header-actions và phím tắt mở khung tải lười.

const dialogProps = vi.hoisted(() => ({
  onCloseAutoFocus: undefined as ((event: Event) => void) | undefined,
}));
vi.mock("./quick-search-dialog", () => ({
  default: ({
    open,
    role,
    onCloseAutoFocus,
  }: {
    open: boolean;
    role: string;
    onCloseAutoFocus: (event: Event) => void;
  }) => {
    dialogProps.onCloseAutoFocus = onCloseAutoFocus;
    return open ? <div role="dialog" aria-label="Khung giả" data-role={role} /> : null;
  },
}));

const user = (role: CurrentUser["role"]): CurrentUser => ({
  id: 7,
  name: "Người dùng",
  email: "u@example.com",
  phone: null,
  role,
  birthDate: null,
  gender: null,
  avatarUrl: null,
  coverUrl: null,
});

function setup(me: CurrentUser | null) {
  const slot = document.createElement("div");
  slot.id = HEADER_ACTIONS_ID;
  document.body.append(slot);
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  client.setQueryData(ME_QUERY_KEY, me);
  render(
    <QueryClientProvider client={client}>
      <QuickSearchRoot />
    </QueryClientProvider>,
  );
  return { slot };
}

const ctrlK = () => {
  const event = new KeyboardEvent("keydown", {
    key: "k",
    ctrlKey: true,
    bubbles: true,
    cancelable: true,
  });
  act(() => {
    document.body.dispatchEvent(event);
  });
  return event;
};

beforeEach(() => vi.stubGlobal("navigator", { ...navigator, platform: "Win32" }));
afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

describe("QuickSearchRoot", () => {
  it.each([
    ["Khách hàng", user("CUSTOMER")],
    ["người chưa đăng nhập", null],
  ])("TC-162: %s không có nút, Ctrl+K không bị chặn, không mở khung", (_name, me) => {
    const { slot } = setup(me);
    expect(screen.queryByRole("button", { name: "Tìm nhanh" })).toBeNull();
    expect(slot.childElementCount).toBe(0);
    expect(ctrlK().defaultPrevented).toBe(false);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it.each(["ADMIN", "STAFF"] as const)("%s: nút kính lúp nằm trong #header-actions", (role) => {
    const { slot } = setup(user(role));
    const button = screen.getByRole("button", { name: "Tìm nhanh" });
    expect(slot.contains(button)).toBe(true);
    expect(button.getAttribute("aria-keyshortcuts")).toBe("Control+K Meta+K");
  });

  it("TC-165: nút ≥ 44px trên điện thoại; ghi chú 'Ctrl K' chỉ hiện từ 1024px và ẩn với trình đọc màn hình", () => {
    setup(user("ADMIN"));
    const button = screen.getByRole("button", { name: "Tìm nhanh" });
    expect(button.className).toContain("size-11");
    const hint = button.querySelector("kbd");
    // chữ nằm ở ::after (data-key), không phải nội dung phần tử: axe không tính là chữ hiển thị của nút
    expect(hint?.getAttribute("data-key")).toBe("Ctrl K");
    expect(hint?.textContent).toBe("");
    expect(hint?.className).toContain("hidden");
    expect(hint?.className).toContain("lg:inline");
    expect(hint?.getAttribute("aria-hidden")).toBe("true");
  });

  it("bấm nút mở khung; Ctrl+K bật rồi tắt", async () => {
    setup(user("ADMIN"));
    fireEvent.click(screen.getByRole("button", { name: "Tìm nhanh" }));
    expect(await screen.findByRole("dialog")).toBeTruthy();
    expect(screen.getByRole("dialog").getAttribute("data-role")).toBe("ADMIN");

    expect(ctrlK().defaultPrevented).toBe(true);
    expect(screen.queryByRole("dialog")).toBeNull();
    ctrlK();
    expect(await screen.findByRole("dialog")).toBeTruthy();
  });

  it("Nhân viên mở khung bằng Ctrl+K với vai trò STAFF", async () => {
    setup(user("STAFF"));
    ctrlK();
    const dialog = await screen.findByRole("dialog");
    expect(dialog.getAttribute("data-role")).toBe("STAFF");
  });

  it("không có #header-actions thì không có nút nhưng phím tắt vẫn dùng được", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
    client.setQueryData(ME_QUERY_KEY, user("ADMIN"));
    render(
      <QueryClientProvider client={client}>
        <QuickSearchRoot />
      </QueryClientProvider>,
    );
    expect(screen.queryByRole("button", { name: "Tìm nhanh" })).toBeNull();
    ctrlK();
    expect(await screen.findByRole("dialog")).toBeTruthy();
  });

  // ux-power TC-198 (C2): trả focus khi khung đóng
  describe("trả focus khi đóng khung", () => {
    const closeAutoFocus = () => {
      const event = new Event("focusout", { cancelable: true });
      act(() => dialogProps.onCloseAutoFocus?.(event));
      return event;
    };

    it("focus đã ra ngoài khung (vd. h1 trang mới): không giành lại về nút kính lúp", async () => {
      setup(user("ADMIN"));
      const button = screen.getByRole("button", { name: "Tìm nhanh" });
      fireEvent.click(button);
      await screen.findByRole("dialog");
      const h1 = document.createElement("h1");
      h1.tabIndex = -1;
      document.body.append(h1);
      h1.focus();
      const event = closeAutoFocus();
      expect(event.defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(h1);
    });

    it("focus còn trong khung hoặc đã rơi về body: trả về nút kính lúp", async () => {
      setup(user("ADMIN"));
      const button = screen.getByRole("button", { name: "Tìm nhanh" });
      fireEvent.click(button);
      const dialog = await screen.findByRole("dialog");
      const input = document.createElement("input");
      dialog.append(input);
      input.focus();
      closeAutoFocus();
      expect(document.activeElement).toBe(button);

      fireEvent.click(button);
      await screen.findByRole("dialog");
      (document.activeElement as HTMLElement).blur();
      expect(document.activeElement).toBe(document.body);
      closeAutoFocus();
      expect(document.activeElement).toBe(button);
    });
  });
});
