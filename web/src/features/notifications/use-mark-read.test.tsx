// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import { notificationKeys } from "./query-keys";
import { makeClient, notification, wrapper } from "./test-utils";
import type { ListCache } from "./use-notification-stream";

// notification-center TC-1861 (C6): đánh dấu đã đọc không ghi đè thay đổi khác, rollback đúng dòng.

const hoisted = vi.hoisted(() => ({
  markRead: vi.fn(),
  markAllRead: vi.fn(),
  toastError: vi.fn(),
}));
vi.mock("./api", () => ({ markRead: hoisted.markRead, markAllRead: hoisted.markAllRead }));
vi.mock("@/lib/toast", () => ({ toast: { error: hoisted.toastError } }));

import { useMarkRead } from "./use-mark-read";

beforeEach(() => {
  hoisted.markRead.mockReset();
  hoisted.markAllRead.mockReset();
  hoisted.toastError.mockReset();
});
afterEach(cleanup);

const seed = (client: ReturnType<typeof makeClient>) => {
  client.setQueryData<ListCache>(notificationKeys.list(), {
    pages: [{ items: [notification(3), notification(2), notification(1)], nextCursor: null }],
    pageParams: [undefined],
  });
  client.setQueryData(notificationKeys.unread(), 3);
};
const readAtOf = (client: ReturnType<typeof makeClient>) =>
  Object.fromEntries(
    (client.getQueryData<ListCache>(notificationKeys.list())?.pages[0]?.items ?? []).map((i) => [
      i.id,
      i.readAt,
    ]),
  );

describe("useMarkRead", () => {
  it("lỗi: chỉ trả lại đúng dòng bị lỗi (+1), dòng khác đã đọc thành công vẫn giữ", async () => {
    const client = makeClient();
    seed(client);
    let rejectFirst: (e: unknown) => void = () => undefined;
    hoisted.markRead
      .mockImplementationOnce(() => new Promise((_, reject) => (rejectFirst = reject)))
      .mockResolvedValueOnce({ id: 2, readAt: "x", unreadCount: 1 });
    const { result } = renderHook(() => useMarkRead(), { wrapper: wrapper(client) });

    let first!: Promise<unknown>;
    await act(async () => {
      first = result.current.mutateAsync(3).catch(() => undefined);
    });
    await act(async () => void (await result.current.mutateAsync(2)));
    // Lệnh thứ hai xong khi lệnh một còn chạy: không ghi đè số bằng giá trị cũ của máy chủ
    expect(client.getQueryData(notificationKeys.unread())).toBe(1);

    await act(async () => {
      rejectFirst(new ApiError(500, "INTERNAL_ERROR", "x"));
      await first;
    });
    const readAt = readAtOf(client);
    expect(readAt[3]).toBeNull();
    expect(readAt[2]).not.toBeNull();
    expect(client.getQueryData(notificationKeys.unread())).toBe(2);
    expect(hoisted.toastError).toHaveBeenCalledTimes(1);
  });

  it("thành công đơn lẻ: lấy số chưa đọc thật của máy chủ", async () => {
    const client = makeClient();
    seed(client);
    hoisted.markRead.mockResolvedValue({ id: 3, readAt: "x", unreadCount: 7 });
    const { result } = renderHook(() => useMarkRead(), { wrapper: wrapper(client) });
    await act(async () => void (await result.current.mutateAsync(3)));
    expect(client.getQueryData(notificationKeys.unread())).toBe(7);
  });
});
