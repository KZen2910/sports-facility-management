// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeEventSource, callsTo, mockApi } from "./test-utils";
import {
  TYPING_HIDE_MS,
  TYPING_SEND_INTERVAL_MS,
  useTypingIndicator,
  useTypingSender,
} from "./use-typing";

// live-chat TC-213, TC-214: gửi "đang gõ" tối đa 1 lần / 3 giây; bên nhận tắt sau 5 giây hoặc khi có tin.

const hoisted = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, apiFetch: hoisted.apiFetch };
});

const api = hoisted.apiFetch;

beforeEach(() => {
  vi.useFakeTimers();
  FakeEventSource.reset();
  vi.stubGlobal("EventSource", FakeEventSource);
  api.mockReset();
  mockApi(api, {
    "POST /api/chat/conversations/:id/typing": undefined,
    "POST /api/staff/inbox/conversations/:id/typing": undefined,
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("useTypingSender (TC-213)", () => {
  it("gõ liên tục 10 giây → POST typing tối đa 1 lần / 3 giây", () => {
    const { result } = renderHook(() => useTypingSender("customer", 10, true));
    for (let second = 0; second < 10; second += 1) {
      for (let keystroke = 0; keystroke < 5; keystroke += 1) result.current();
      vi.advanceTimersByTime(1000);
    }
    const calls = callsTo(api, "POST", /typing$/);
    expect(calls.length).toBe(Math.ceil(10_000 / TYPING_SEND_INTERVAL_MS));
    expect(String(calls[0][0])).toBe("/api/chat/conversations/10/typing");
  });

  it("ngừng gõ thì không gửi; nhân viên gọi route Hộp thư; cuộc đã đóng không gửi", () => {
    const { result } = renderHook(() => useTypingSender("staff", 7, true));
    vi.advanceTimersByTime(20_000);
    expect(callsTo(api, "POST", /typing$/)).toHaveLength(0);
    result.current();
    expect(String(callsTo(api, "POST", /typing$/)[0][0])).toBe(
      "/api/staff/inbox/conversations/7/typing",
    );
    const closed = renderHook(() => useTypingSender("customer", 10, false));
    api.mockClear();
    closed.result.current();
    expect(api).not.toHaveBeenCalled();
  });

  it("lỗi mạng khi báo đang gõ bị bỏ qua", () => {
    api.mockRejectedValue(new Error("offline"));
    const { result } = renderHook(() => useTypingSender("customer", 10, true));
    expect(() => result.current()).not.toThrow();
  });
});

describe("useTypingIndicator (TC-214)", () => {
  const typing = (over: Record<string, unknown> = {}) =>
    FakeEventSource.last.emit("typing", { conversationId: 10, side: "staff", name: null, ...over });

  it("khách thấy 'Nhân viên' (tên null); tắt sau 5 giây không có typing mới; typing mới kéo dài thêm", () => {
    const { result } = renderHook(() => useTypingIndicator("customer", 10));
    expect(result.current).toBeNull();
    act(() => typing());
    expect(result.current).toBe("Nhân viên");
    act(() => {
      vi.advanceTimersByTime(TYPING_HIDE_MS - 100);
    });
    expect(result.current).toBe("Nhân viên");
    act(() => typing());
    act(() => {
      vi.advanceTimersByTime(TYPING_HIDE_MS - 100);
    });
    expect(result.current).toBe("Nhân viên");
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(result.current).toBeNull();
  });

  it("nhân viên thấy tên khách / người kia; tên null → 'Khách'", () => {
    const { result } = renderHook(() => useTypingIndicator("staff", 10));
    act(() => typing({ side: "customer", name: "Lan" }));
    expect(result.current).toBe("Lan");
    act(() => typing({ side: "customer", name: null }));
    expect(result.current).toBe("Khách");
  });

  it("tắt khi nhận tin của chính người đó; không tắt khi là tin của mình", () => {
    const { result } = renderHook(() => useTypingIndicator("customer", 10));
    act(() => typing());
    const base = {
      conversationId: 10,
      kind: "TEXT",
      text: "x",
      clientMsgId: null,
      createdAt: "x",
      venueId: 1,
    };
    act(() =>
      FakeEventSource.last.emit("message", {
        ...base,
        id: 1,
        sender: { name: "Khách", role: "CUSTOMER" },
      }),
    );
    expect(result.current).toBe("Nhân viên");
    act(() =>
      FakeEventSource.last.emit("message", {
        ...base,
        id: 2,
        sender: { name: "Lan", role: "STAFF" },
      }),
    );
    expect(result.current).toBeNull();
  });

  it("bỏ qua typing của phía mình và của cuộc khác; tắt khi cuộc kết thúc", () => {
    const { result } = renderHook(() => useTypingIndicator("customer", 10));
    act(() => typing({ side: "customer", name: "Mình" }));
    act(() => typing({ conversationId: 99 }));
    expect(result.current).toBeNull();
    act(() => typing());
    expect(result.current).toBe("Nhân viên");
    act(() =>
      FakeEventSource.last.emit("conversation", {
        conversationId: 10,
        action: "closed",
        status: "CLOSED",
        closeReason: "STAFF",
      }),
    );
    expect(result.current).toBeNull();
  });
});
