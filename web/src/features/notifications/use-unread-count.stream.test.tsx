// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeClient, wrapper } from "./test-utils";

// notification-center TC-1860 (S1, BR-10): luồng SSE đang mở thì không hỏi số chưa đọc mỗi 60 giây.

const hoisted = vi.hoisted(() => ({ fetchUnreadCount: vi.fn(), status: { value: "open" } }));
vi.mock("./api", () => ({ fetchUnreadCount: hoisted.fetchUnreadCount }));
vi.mock("@/lib/realtime/event-stream", () => ({
  useStreamStatus: () => ({ status: hoisted.status.value, offline: false }),
}));

import { UNREAD_REFRESH_MS, useUnreadCount } from "./use-unread-count";

beforeEach(() => {
  vi.useFakeTimers();
  hoisted.fetchUnreadCount.mockReset().mockResolvedValue(3);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const elapse = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

describe("useUnreadCount theo trạng thái luồng SSE", () => {
  it("luồng mở: chỉ tải một lần lúc vào, không làm mới theo chu kỳ", async () => {
    hoisted.status.value = "open";
    renderHook(() => useUnreadCount(), { wrapper: wrapper(makeClient()) });
    await elapse(50);
    await elapse(UNREAD_REFRESH_MS * 3);
    expect(hoisted.fetchUnreadCount).toHaveBeenCalledTimes(1);
  });

  it.each(["idle", "connecting", "reconnecting", "expired"])(
    "luồng %s: vẫn làm mới mỗi 60 giây",
    async (status) => {
      hoisted.status.value = status;
      renderHook(() => useUnreadCount(), { wrapper: wrapper(makeClient()) });
      await elapse(50);
      await elapse(UNREAD_REFRESH_MS);
      expect(hoisted.fetchUnreadCount).toHaveBeenCalledTimes(2);
    },
  );
});
