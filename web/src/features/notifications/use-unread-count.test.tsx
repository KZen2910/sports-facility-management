// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import { makeClient, wrapper } from "./test-utils";

// notification-center TC-1824, TC-1827 (BR-09): 60 giây, dừng khi tab ẩn, tải lại khi focus / mở chuông.

const hoisted = vi.hoisted(() => ({ fetchUnreadCount: vi.fn() }));
vi.mock("./api", () => ({ fetchUnreadCount: hoisted.fetchUnreadCount }));

import { UNREAD_REFRESH_MS, useUnreadCount } from "./use-unread-count";

const setVisibility = (state: "hidden" | "visible") => {
  Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
  document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
};

beforeEach(() => {
  vi.useFakeTimers();
  hoisted.fetchUnreadCount.mockReset();
  hoisted.fetchUnreadCount.mockResolvedValue(3);
  setVisibility("visible");
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const flush = () => act(async () => void (await vi.advanceTimersByTimeAsync(50)));

describe("useUnreadCount", () => {
  it("tải số lúc vào trang rồi cứ 60 giây tải lại khi tab đang hiện", async () => {
    const { result } = renderHook(() => useUnreadCount(), { wrapper: wrapper(makeClient()) });
    await flush();
    expect(hoisted.fetchUnreadCount).toHaveBeenCalledTimes(1);
    expect(result.current.count).toBe(3);

    await act(async () => void (await vi.advanceTimersByTimeAsync(UNREAD_REFRESH_MS)));
    expect(hoisted.fetchUnreadCount).toHaveBeenCalledTimes(2);
    await act(async () => void (await vi.advanceTimersByTimeAsync(UNREAD_REFRESH_MS)));
    expect(hoisted.fetchUnreadCount).toHaveBeenCalledTimes(3);
  });

  it("dừng khi tab ẩn, tải lại khi cửa sổ lấy lại focus", async () => {
    renderHook(() => useUnreadCount(), { wrapper: wrapper(makeClient()) });
    await flush();
    expect(hoisted.fetchUnreadCount).toHaveBeenCalledTimes(1);

    setVisibility("hidden");
    await act(async () => void (await vi.advanceTimersByTimeAsync(UNREAD_REFRESH_MS * 3)));
    expect(hoisted.fetchUnreadCount).toHaveBeenCalledTimes(1);

    setVisibility("visible");
    await flush();
    expect(hoisted.fetchUnreadCount).toHaveBeenCalledTimes(2);
  });

  it("refetch() (mở chuông) gọi API ngay", async () => {
    const { result } = renderHook(() => useUnreadCount(), { wrapper: wrapper(makeClient()) });
    await flush();
    await act(async () => void (await result.current.refetch()));
    expect(hoisted.fetchUnreadCount).toHaveBeenCalledTimes(2);
  });

  it("lỗi: count là undefined, không ném lỗi; lần làm mới sau thành công thì có số lại", async () => {
    hoisted.fetchUnreadCount.mockRejectedValueOnce(new ApiError(500, "INTERNAL_ERROR", "lỗi"));
    const { result } = renderHook(() => useUnreadCount(), { wrapper: wrapper(makeClient()) });
    await flush();
    expect(result.current.count).toBeUndefined();

    await act(async () => void (await vi.advanceTimersByTimeAsync(UNREAD_REFRESH_MS)));
    await flush();
    expect(result.current.count).toBe(3);
  });

  it("đang có số mà lần làm mới lỗi thì bỏ huy hiệu (không giữ số cũ)", async () => {
    const { result } = renderHook(() => useUnreadCount(), { wrapper: wrapper(makeClient()) });
    await flush();
    expect(result.current.count).toBe(3);
    hoisted.fetchUnreadCount.mockRejectedValueOnce(new Error("mất mạng"));
    await act(async () => void (await vi.advanceTimersByTimeAsync(UNREAD_REFRESH_MS)));
    await flush();
    expect(result.current.count).toBeUndefined();
  });
});
