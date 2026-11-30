import { afterEach, describe, expect, it, vi } from "vitest";
import { newClientMsgId } from "./client-id";
import {
  badgeText,
  bumpCustomerUnread,
  getChatState,
  resetChatState,
  setChatViewing,
  setCustomerUnread,
  setOpenConversationId,
  setStaffUnread,
  subscribeChatState,
} from "./unread-store";

afterEach(() => {
  resetChatState();
  vi.unstubAllGlobals();
});

describe("unread-store (TC-217)", () => {
  it("huy hiệu: 1..9 hiện số, từ 10 hiện 9+", () => {
    expect([1, 3, 9].map(badgeText)).toEqual(["1", "3", "9"]);
    expect([10, 12, 25].map(badgeText)).toEqual(["9+", "9+", "9+"]);
  });

  it("đặt, cộng thêm và xoá số chưa đọc; không âm", () => {
    setCustomerUnread(2);
    bumpCustomerUnread();
    expect(getChatState().customerUnread).toBe(3);
    setCustomerUnread(-4);
    expect(getChatState().customerUnread).toBe(0);
    setStaffUnread(5);
    expect(getChatState().staffUnread).toBe(5);
  });

  it("đang xem cuộc trò chuyện thì tin mới không làm nhảy huy hiệu (TC-218)", () => {
    setChatViewing(true);
    bumpCustomerUnread();
    expect(getChatState().customerUnread).toBe(0);
    setChatViewing(false);
    bumpCustomerUnread();
    expect(getChatState().customerUnread).toBe(1);
  });

  it("chỉ báo người nghe khi giá trị thật sự đổi", () => {
    const listener = vi.fn();
    const off = subscribeChatState(listener);
    setCustomerUnread(1);
    setCustomerUnread(1);
    setOpenConversationId(7);
    expect(listener).toHaveBeenCalledTimes(2);
    off();
    setCustomerUnread(2);
    expect(listener).toHaveBeenCalledTimes(2);
  });
});

describe("newClientMsgId", () => {
  const V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

  it("là UUID v4 chữ thường, mỗi lần một giá trị", () => {
    const a = newClientMsgId();
    expect(a).toMatch(V4);
    expect(newClientMsgId()).not.toBe(a);
  });

  it("không có crypto.randomUUID (ngoài bối cảnh an toàn) vẫn dựng được UUID v4 hợp lệ", () => {
    vi.stubGlobal("crypto", {
      getRandomValues: (bytes: Uint8Array) => {
        for (let i = 0; i < bytes.length; i += 1) bytes[i] = (i * 37 + 11) % 256;
        return bytes;
      },
    });
    expect(newClientMsgId()).toMatch(V4);
  });
});
