import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { ME_QUERY_KEY, startSession } from "@/features/auth/hooks";
import { chatKeys } from "./api";
import { conversation, message, startData } from "./test-utils";

// live-chat TC-193, BR-14: đổi tài khoản / đăng xuất thì cache chat của người trước bị xoá.

describe("dọn cache chat khi đổi phiên", () => {
  it("mọi query chat có key bắt đầu bằng 'chat' nên startSession xoá hết, chỉ giữ ['me']", () => {
    const client = new QueryClient();
    client.setQueryData(chatKeys.start(null), startData());
    client.setQueryData(chatKeys.detail("customer", 10), conversation());
    client.setQueryData(chatKeys.latest("customer", 10), { data: [message(1)], meta: {} });
    client.setQueryData(chatKeys.inbox("OPEN", null, 1), { data: [], meta: {} });
    client.setQueryData(chatKeys.inboxUnread(), 3);
    client.setQueryData(chatKeys.history(), { pages: [] });
    expect(client.getQueryCache().getAll()).toHaveLength(6);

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

    const keys = client
      .getQueryCache()
      .getAll()
      .map((q) => q.queryKey);
    expect(keys).toEqual([ME_QUERY_KEY]);
  });

  it("queryClient.clear() (đăng xuất) cũng xoá cache chat", () => {
    const client = new QueryClient();
    client.setQueryData(chatKeys.latest("staff", 3), { data: [message(1)], meta: {} });
    client.clear();
    expect(client.getQueryCache().getAll()).toHaveLength(0);
  });

  it("mọi key chat bắt đầu bằng 'chat'", () => {
    for (const key of [
      chatKeys.start("a"),
      chatKeys.history(),
      chatKeys.detail("staff", 1),
      chatKeys.latest("customer", 1),
      chatKeys.inbox("OPEN", 1, 1),
      chatKeys.inboxAll(),
      chatKeys.inboxUnread(),
    ]) {
      expect(key[0]).toBe("chat");
    }
  });
});
