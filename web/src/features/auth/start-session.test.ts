// @vitest-environment jsdom
import { QueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it } from "vitest";
import { HISTORY_STORAGE_KEY } from "@/features/chat-widget/config";
import { startSession } from "./hooks";

// chat-widget T-1: đăng nhập / đăng ký thành công xoá lịch sử chat của phiên trước.
afterEach(() => sessionStorage.clear());

describe("startSession", () => {
  it("xoá lịch sử chat và ghi người dùng mới vào cache", () => {
    sessionStorage.setItem(
      HISTORY_STORAGE_KEY,
      JSON.stringify({ v: 1, owner: "guest", messages: [] }),
    );
    const client = new QueryClient();
    const user = {
      id: 5,
      name: "An",
      email: "a@x.vn",
      phone: null,
      role: "CUSTOMER",
      birthDate: null,
      gender: null,
      avatarUrl: null,
      coverUrl: null,
    } as const;
    startSession(client, user);
    expect(sessionStorage.getItem(HISTORY_STORAGE_KEY)).toBeNull();
    expect(client.getQueryData(["me"])).toEqual(user);
  });
});
