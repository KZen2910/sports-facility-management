// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  endTour,
  getTourState,
  resetTourState,
  startTour,
} from "@/features/guided-tours/tour-store";
import { HISTORY_STORAGE_KEY } from "../config";
import { USERS } from "../chat-test-utils";
import type { PanelProps } from "./chat-widget";

// chat-widget TC-003, 007, 024, 026, 031, 035: gốc tầng 0 (nút nổi, ẩn trang, khung chờ / lỗi tải).

const hoisted = vi.hoisted(() => ({
  pathname: { value: "/" },
  me: { value: { isPending: false, data: null as unknown } },
  loadPanel: vi.fn(),
}));

vi.mock("next/navigation", () => ({ usePathname: () => hoisted.pathname.value }));
vi.mock("@/features/auth/hooks", () => ({ useMe: () => hoisted.me.value }));
const watcher = vi.hoisted(() => ({
  start: vi.fn(),
  stop: vi.fn(),
}));
vi.mock("@/features/live-chat/unread-watcher", () => ({
  startUnreadWatcher: () => {
    watcher.start();
    return watcher.stop;
  },
}));
vi.mock("./panel-loader", () => ({
  loadPanel: hoisted.loadPanel,
  preloadPanel: () => {},
}));

import { ChatWidget } from "./chat-widget";

function FakePanel({ onClose }: PanelProps) {
  return (
    <div role="dialog" aria-label="Trò chuyện với Rái Cá">
      <button type="button" onClick={() => onClose()}>
        đóng giả
      </button>
    </div>
  );
}

beforeEach(() => {
  hoisted.pathname.value = "/";
  hoisted.me.value = { isPending: false, data: null };
  hoisted.loadPanel.mockReset();
  hoisted.loadPanel.mockResolvedValue({ default: FakePanel });
});
afterEach(cleanup);

const launcher = () => screen.queryByRole("button", { name: "Mở trò chuyện với Rái Cá" });

describe("ChatWidget: watcher tin chưa đọc (live-chat TC-243, BR-13)", () => {
  beforeEach(() => {
    watcher.start.mockClear();
    watcher.stop.mockClear();
  });

  it.each([
    ["người chưa đăng nhập", null],
    ["nhân viên", USERS.staff],
    ["Quản lý", USERS.admin],
  ])("%s: KHÔNG nạp watcher, không gọi /api/chat/*", async (_name, user) => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    hoisted.me.value = { isPending: false, data: user };
    render(<ChatWidget />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(watcher.start).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("đang hỏi người dùng (isPending): chưa nạp watcher", async () => {
    hoisted.me.value = { isPending: true, data: undefined };
    render(<ChatWidget />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(watcher.start).not.toHaveBeenCalled();
  });

  it("khách (CUSTOMER): nạp watcher đúng một lần, gỡ widget thì dừng watcher", async () => {
    hoisted.me.value = { isPending: false, data: USERS.customer };
    const view = render(<ChatWidget />);
    await waitFor(() => expect(watcher.start).toHaveBeenCalledTimes(1));
    view.unmount();
    expect(watcher.stop).toHaveBeenCalledTimes(1);
  });
});

describe("ChatWidget", () => {
  it.each(["/staff/scan", "/offline"])("TC-003: không có nút nổi và khối đệm ở %s", (path) => {
    hoisted.pathname.value = path;
    for (const data of [null, USERS.staff]) {
      hoisted.me.value = { isPending: false, data };
      const { container, unmount } = render(<ChatWidget />);
      expect(launcher()).toBeNull();
      expect(container.innerHTML).toBe("");
      unmount();
    }
  });

  it("TC-007: HTML server đã có nút nổi, không có h1", () => {
    const html = renderToString(<ChatWidget />);
    expect(html).toContain('aria-label="Mở trò chuyện với Rái Cá"');
    expect(html).not.toContain("<h1");
  });

  it("TC-026: chưa bấm thì không nạp chunk khung chat", () => {
    render(<ChatWidget />);
    expect(hoisted.loadPanel).not.toHaveBeenCalled();
  });

  it("TC-031: đang tải → khung chờ có skeleton; lỗi → thông báo + Thử lại; Thử lại thành công vào chat", async () => {
    let reject: (e: Error) => void = () => {};
    hoisted.loadPanel.mockReturnValueOnce(new Promise((_, r) => (reject = r)));
    render(<ChatWidget />);
    fireEvent.click(launcher() as HTMLElement);
    expect(screen.getByRole("dialog").getAttribute("aria-busy")).toBe("true");
    expect(screen.getByRole("status").textContent).toContain("Đang tải khung chat");

    await act(async () => reject(new Error("ChunkLoadError")));
    expect(screen.getByRole("alert").textContent).toContain(
      "Không mở được khung chat. Kiểm tra kết nối rồi thử lại",
    );
    expect(document.body.textContent).not.toMatch(/ChunkLoadError|undefined/);

    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "đóng giả" })).toBeTruthy());
    expect(hoisted.loadPanel).toHaveBeenCalledTimes(2);
  });

  it("T-1: biết người đang đăng nhập khác chủ lịch sử thì xoá, cùng chủ thì giữ", () => {
    const seed = (owner: string) =>
      sessionStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify({ v: 1, owner, messages: [] }));
    seed("guest");
    hoisted.me.value = { isPending: false, data: USERS.customer };
    render(<ChatWidget />);
    expect(sessionStorage.getItem(HISTORY_STORAGE_KEY)).toBeNull();
    cleanup();
    seed("u:5");
    render(<ChatWidget />);
    expect(sessionStorage.getItem(HISTORY_STORAGE_KEY)).not.toBeNull();
    cleanup();
    // đang chờ biết ai: chưa xoá gì
    seed("guest");
    hoisted.me.value = { isPending: true, data: null };
    render(<ChatWidget />);
    expect(sessionStorage.getItem(HISTORY_STORAGE_KEY)).not.toBeNull();
    sessionStorage.clear();
  });

  it("khung chờ đóng được bằng nút Đóng và Esc", () => {
    hoisted.loadPanel.mockReturnValue(new Promise(() => {}));
    render(<ChatWidget />);
    fireEvent.click(launcher() as HTMLElement);
    fireEvent.click(screen.getByRole("button", { name: "Đóng trò chuyện" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(launcher() as HTMLElement);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("bấm nút nổi lần nữa thì đóng; đóng xong focus về nút nổi, aria-expanded đổi", async () => {
    render(<ChatWidget />);
    const button = launcher() as HTMLElement;
    fireEvent.click(button);
    await screen.findByRole("button", { name: "đóng giả" });
    expect(button.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "đóng giả" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(button);
  });

  it("TC-024: đổi trang trong cùng cây React thì khung vẫn mở", async () => {
    const view = render(<ChatWidget />);
    fireEvent.click(launcher() as HTMLElement);
    await screen.findByRole("dialog");
    hoisted.pathname.value = "/venues/nha-thi-dau-binh-minh";
    view.rerender(<ChatWidget />);
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(hoisted.loadPanel).toHaveBeenCalledTimes(1);
  });

  it("TC-035: sang trang ẩn widget rồi quay lại thì khung ĐÓNG, không lỗi", async () => {
    hoisted.pathname.value = "/staff/tasks";
    hoisted.me.value = { isPending: false, data: USERS.staff };
    const view = render(<ChatWidget />);
    fireEvent.click(launcher() as HTMLElement);
    await screen.findByRole("dialog");
    hoisted.pathname.value = "/staff/scan";
    view.rerender(<ChatWidget />);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(launcher()).toBeNull();
    hoisted.pathname.value = "/staff/tasks";
    view.rerender(<ChatWidget />);
    expect(launcher()?.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

// guided-tours BR-09: bài đang chạy thì khung chat đóng và nút nổi ẩn; xong bài thì nút nổi hiện lại.
describe("ChatWidget: bài hướng dẫn đang chạy (guided-tours BR-09)", () => {
  afterEach(() => act(() => resetTourState()));

  it("startTour: khung đóng (không trả focus), nút nổi ẩn nhưng vẫn giữ chỗ; endTour: hiện lại", async () => {
    render(<ChatWidget />);
    fireEvent.click(launcher() as HTMLElement);
    await screen.findByRole("dialog");
    act(() => startTour("book-once"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(launcher()).toBeNull(); // ẩn khỏi cây truy cập
    const hiddenLauncher = document.querySelector<HTMLElement>(
      'button[aria-controls="chat-panel"]',
    )!;
    expect(hiddenLauncher.hasAttribute("hidden")).toBe(true);
    expect(document.activeElement).not.toBe(hiddenLauncher);
    act(() => endTour());
    expect(launcher()).not.toBeNull();
    expect(launcher()?.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("báo trạng thái mở / đóng khung cho tour-store (gợi ý lần đầu không đè lên khung)", async () => {
    render(<ChatWidget />);
    expect(getTourState().chatOpen).toBe(false);
    fireEvent.click(launcher() as HTMLElement);
    await screen.findByRole("dialog");
    expect(getTourState().chatOpen).toBe(true);
    fireEvent.click(launcher() as HTMLElement);
    expect(getTourState().chatOpen).toBe(false);
  });

  it("trang ẩn widget (/staff/scan): vẫn chạy bài được, không có nút nổi (BR-10)", () => {
    hoisted.pathname.value = "/staff/scan";
    hoisted.me.value = { isPending: false, data: USERS.staff };
    render(<ChatWidget />);
    expect(launcher()).toBeNull();
    act(() => startTour("staff-scan"));
    expect(getTourState().run?.tourId).toBe("staff-scan");
  });
});
