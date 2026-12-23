// @vitest-environment jsdom
import type { Role } from "@/lib/roles";
import { QueryClient } from "@tanstack/react-query";
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ME_QUERY_KEY, startSession } from "@/features/auth/hooks";
import { eventStream } from "@/lib/realtime/event-stream";
import { FakeEventSource } from "@/test/fake-event-source";
import { notificationKeys } from "./query-keys";
import { makeClient, notification, page, wrapper } from "./test-utils";
import {
  handleStreamEvent,
  useNotificationStream,
  type ListCache,
} from "./use-notification-stream";

// notification-center TC-1828, TC-1830, TC-1831 (BR-10, design 4): luồng SSE dùng chung nhận `notification`.

beforeEach(() => {
  FakeEventSource.reset();
  vi.stubGlobal("EventSource", FakeEventSource);
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("không gọi API")));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const seedList = (client: QueryClient, count = 3): void => {
  const data: ListCache = {
    pages: [page(10, count, null)],
    pageParams: [undefined],
  };
  client.setQueryData(notificationKeys.list(), data);
};
const ids = (client: QueryClient) =>
  client.getQueryData<ListCache>(notificationKeys.list())?.pages[0].items.map((n) => n.id);

describe("handleStreamEvent", () => {
  it("notification mới: huy hiệu +1 và chèn lên đầu trang đầu của danh sách", () => {
    const client = makeClient();
    client.setQueryData(notificationKeys.unread(), 2);
    seedList(client);
    handleStreamEvent(client, { type: "notification", notification: notification(11) });
    expect(client.getQueryData(notificationKeys.unread())).toBe(3);
    expect(ids(client)).toEqual([11, 10, 9, 8]);
  });

  it("id đã có trong danh sách thì bỏ qua (không cộng số, không chèn trùng)", () => {
    const client = makeClient();
    client.setQueryData(notificationKeys.unread(), 2);
    seedList(client);
    handleStreamEvent(client, { type: "notification", notification: notification(9) });
    expect(client.getQueryData(notificationKeys.unread())).toBe(2);
    expect(ids(client)).toEqual([10, 9, 8]);
  });

  it("chưa mở danh sách lần nào: chỉ cộng số, không tạo cache danh sách", () => {
    const client = makeClient();
    client.setQueryData(notificationKeys.unread(), 0);
    handleStreamEvent(client, { type: "notification", notification: notification(1) });
    expect(client.getQueryData(notificationKeys.unread())).toBe(1);
    expect(client.getQueryData(notificationKeys.list())).toBeUndefined();
  });

  it("chưa có số chưa đọc (đang lỗi): không tự đặt số, đánh dấu cũ để tải lại", () => {
    const client = makeClient();
    handleStreamEvent(client, { type: "notification", notification: notification(1) });
    expect(client.getQueryData(notificationKeys.unread())).toBeUndefined();
  });

  it("ready kèm reconnected: làm cũ mọi query thông báo; lần mở đầu thì không", () => {
    const client = makeClient();
    client.setQueryData(notificationKeys.unread(), 1);
    seedList(client);
    handleStreamEvent(client, { type: "ready", reconnected: false, resync: false });
    expect(client.getQueryState(notificationKeys.unread())?.isInvalidated).toBe(false);
    handleStreamEvent(client, { type: "ready", reconnected: true, resync: false });
    expect(client.getQueryState(notificationKeys.unread())?.isInvalidated).toBe(true);
    expect(client.getQueryState(notificationKeys.list())?.isInvalidated).toBe(true);
  });

  it("session-expired: xoá cache thông báo, không đụng query khác", () => {
    const client = makeClient();
    client.setQueryData(notificationKeys.unread(), 5);
    seedList(client);
    client.setQueryData(["other"], 1);
    handleStreamEvent(client, { type: "session-expired" });
    expect(client.getQueryData(notificationKeys.unread())).toBeUndefined();
    expect(client.getQueryData(notificationKeys.list())).toBeUndefined();
    expect(client.getQueryData(["other"])).toBe(1);
  });

  it("sự kiện chat không liên quan thì bỏ qua", () => {
    const client = makeClient();
    client.setQueryData(notificationKeys.unread(), 5);
    handleStreamEvent(client, { type: "read", conversationId: 1, side: "staff", upToId: 3 });
    expect(client.getQueryData(notificationKeys.unread())).toBe(5);
  });
});

describe("useNotificationStream", () => {
  it.each<Role>(["CUSTOMER", "STAFF", "ADMIN"])("%s đăng ký luồng; gỡ thì đóng luồng", (role) => {
    const client = makeClient();
    const { unmount } = renderHook(() => useNotificationStream(role), { wrapper: wrapper(client) });
    expect(FakeEventSource.instances).toHaveLength(1);
    expect(FakeEventSource.latest().url).toBe("/api/chat/stream");
    expect(eventStream.size()).toBe(1);
    unmount();
    expect(eventStream.size()).toBe(0);
    expect(FakeEventSource.latest().closed).toBe(true);
  });

  it("nhận event: notification từ máy chủ → huy hiệu +1; dữ liệu sai dạng bị bỏ qua", () => {
    const client = makeClient();
    client.setQueryData(notificationKeys.unread(), 0);
    const { unmount } = renderHook(() => useNotificationStream("STAFF"), {
      wrapper: wrapper(client),
    });
    const source = FakeEventSource.latest();
    act(() => {
      source.open();
      source.emit("notification", notification(5));
      source.emit("notification", { id: 6, type: "KHONG_CO" });
      source.emit("notification", "{không phải json");
    });
    expect(client.getQueryData(notificationKeys.unread())).toBe(1);
    unmount();
  });

  it("luồng không mở được (503) rồi nối lại: nối lại thì làm cũ số chưa đọc, không có toast", async () => {
    vi.useFakeTimers();
    const client = makeClient();
    client.setQueryData(notificationKeys.unread(), 1);
    const { unmount } = renderHook(() => useNotificationStream("CUSTOMER"), {
      wrapper: wrapper(client),
    });
    const first = FakeEventSource.latest();
    act(() => first.fail(0));
    // trình duyệt tự nối lại (cùng EventSource): máy chủ báo ready lần nữa
    act(() => {
      first.open();
      first.emit("ready", { resume: "ok" });
    });
    expect(client.getQueryState(notificationKeys.unread())?.isInvalidated).toBe(true);
    unmount();
    vi.useRealTimers();
  });
});

describe("dọn cache khi đổi phiên (TC-1831)", () => {
  it("startSession (đăng nhập tài khoản khác) xoá hết cache thông báo của người trước", () => {
    const client = makeClient();
    client.setQueryData(notificationKeys.unread(), 4);
    seedList(client);
    startSession(client, {
      id: 9,
      name: "B",
      email: "b@x.vn",
      phone: null,
      role: "CUSTOMER",
      birthDate: null,
      gender: null,
      avatarUrl: null,
      coverUrl: null,
    });
    expect(client.getQueryData(notificationKeys.unread())).toBeUndefined();
    expect(client.getQueryData(notificationKeys.list())).toBeUndefined();
    expect(client.getQueryData(ME_QUERY_KEY)).toBeTruthy();
  });

  it("đăng xuất dùng queryClient.clear(): không còn query nào", () => {
    const client = makeClient();
    client.setQueryData(notificationKeys.unread(), 4);
    seedList(client);
    client.clear();
    expect(client.getQueryCache().getAll()).toHaveLength(0);
  });
});
