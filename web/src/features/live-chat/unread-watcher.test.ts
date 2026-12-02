// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeEventSource, mockApi } from "./test-utils";
import {
  getChatState,
  resetChatState,
  setChatViewing,
  setOpenConversationId,
  startChatSession,
} from "./unread-store";
import { startUnreadWatcher } from "./unread-watcher";

// live-chat TC-219, AC-03.4, BR-13: watcher gọi /api/chat/unread một lần, chỉ mở SSE khi có cuộc đang mở.

const hoisted = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, apiFetch: hoisted.apiFetch };
});

const api = hoisted.apiFetch;
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const staffText = (id: number, conversationId = 10) => ({
  id,
  conversationId,
  kind: "TEXT",
  text: "Chào bạn",
  sender: { name: "Lan", role: "STAFF" },
  clientMsgId: null,
  createdAt: "x",
  venueId: 1,
});

let stop: (() => void) | null = null;

beforeEach(() => {
  FakeEventSource.reset();
  vi.stubGlobal("EventSource", FakeEventSource);
  api.mockReset();
});
afterEach(() => {
  stop?.();
  stop = null;
  resetChatState();
  vi.unstubAllGlobals();
});

describe("startUnreadWatcher", () => {
  it("TC-219: không có cuộc mở → gọi /unread một lần, KHÔNG mở EventSource, huy hiệu 0", async () => {
    mockApi(api, { "GET /api/chat/unread": { data: { conversationId: null, count: 0 } } });
    stop = startUnreadWatcher();
    await flush();
    expect(api).toHaveBeenCalledTimes(1);
    expect(api.mock.calls[0][0]).toBe("/api/chat/unread");
    expect(FakeEventSource.instances).toHaveLength(0);
    expect(getChatState().customerUnread).toBe(0);
  });

  it("TC-219: có cuộc mở → đăng ký đúng một EventSource, huy hiệu theo số tin chưa đọc", async () => {
    mockApi(api, { "GET /api/chat/unread": { data: { conversationId: 10, count: 3 } } });
    stop = startUnreadWatcher();
    await flush();
    expect(FakeEventSource.instances).toHaveLength(1);
    expect(getChatState()).toMatchObject({ customerUnread: 3, openConversationId: 10 });
  });

  it("tin chữ mới của nhân viên cộng huy hiệu; tin của khách, SYSTEM, cuộc khác thì không", async () => {
    mockApi(api, { "GET /api/chat/unread": { data: { conversationId: 10, count: 0 } } });
    stop = startUnreadWatcher();
    await flush();
    const es = FakeEventSource.last;
    es.emit("message", staffText(1));
    es.emit("message", staffText(2));
    expect(getChatState().customerUnread).toBe(2);
    es.emit("message", { ...staffText(3), sender: { name: "Khách", role: "CUSTOMER" } });
    es.emit("message", { ...staffText(4), kind: "SYSTEM", text: "", sender: null });
    es.emit("message", staffText(5, 99));
    expect(getChatState().customerUnread).toBe(2);
  });

  it("đang xem cuộc trong khung chat thì huy hiệu không nhảy", async () => {
    mockApi(api, { "GET /api/chat/unread": { data: { conversationId: 10, count: 0 } } });
    stop = startUnreadWatcher();
    await flush();
    setChatViewing(true);
    FakeEventSource.last.emit("message", staffText(1));
    expect(getChatState().customerUnread).toBe(0);
  });

  it("khách vừa tạo cuộc (openConversationId đổi) → mở luồng; cuộc đóng → đóng luồng", async () => {
    mockApi(api, { "GET /api/chat/unread": { data: { conversationId: null, count: 0 } } });
    stop = startUnreadWatcher();
    await flush();
    expect(FakeEventSource.instances).toHaveLength(0);
    setOpenConversationId(12);
    expect(FakeEventSource.instances).toHaveLength(1);
    setOpenConversationId(null);
    expect(FakeEventSource.last.closed).toBe(true);
  });

  it("nhận conversation closed → tải lại /unread", async () => {
    mockApi(api, { "GET /api/chat/unread": { data: { conversationId: 10, count: 1 } } });
    stop = startUnreadWatcher();
    await flush();
    mockApi(api, { "GET /api/chat/unread": { data: { conversationId: null, count: 0 } } });
    FakeEventSource.last.emit("conversation", {
      conversationId: 10,
      action: "closed",
      status: "CLOSED",
      closeReason: "STAFF",
    });
    await flush();
    expect(getChatState()).toMatchObject({ customerUnread: 0, openConversationId: null });
  });

  it("lỗi mạng khi hỏi /unread không ném lỗi; dừng thì đóng luồng và xoá huy hiệu", async () => {
    api.mockRejectedValue(new Error("offline"));
    stop = startUnreadWatcher();
    await flush();
    expect(getChatState().customerUnread).toBe(0);
    stop();
    stop = null;
  });

  it("đăng nhập lại (startChatSession) → tải lại /unread, số đếm cũ bị xoá", async () => {
    mockApi(api, { "GET /api/chat/unread": { data: { conversationId: 10, count: 4 } } });
    stop = startUnreadWatcher();
    await flush();
    expect(getChatState().customerUnread).toBe(4);
    mockApi(api, { "GET /api/chat/unread": { data: { conversationId: null, count: 0 } } });
    startChatSession();
    expect(getChatState().customerUnread).toBe(0);
    await flush();
    expect(api).toHaveBeenCalledTimes(2);
    expect(FakeEventSource.last.closed).toBe(true);
  });

  it("dừng watcher: đóng luồng, xoá số đếm", async () => {
    mockApi(api, { "GET /api/chat/unread": { data: { conversationId: 10, count: 4 } } });
    const dispose = startUnreadWatcher();
    await flush();
    dispose();
    expect(FakeEventSource.last.closed).toBe(true);
    expect(getChatState().customerUnread).toBe(0);
  });
});
