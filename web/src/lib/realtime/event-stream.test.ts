// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import {
  BACKOFF_MS,
  CHAT_STREAM_URL,
  HIDDEN_CLOSE_MS,
  OFFLINE_NOTICE_MS,
  createEventStream,
  type StreamEvent,
} from "./event-stream";

// live-chat TC-186..TC-192, TC-261: EventSource gốc dùng chung một kết nối mỗi tab, nối lại theo backoff,
// "Đang kết nối lại…" sau 3 giây, tab ẩn quá 60 giây thì đóng, hết phiên thì không nối lại.

const hoisted = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, apiFetch: hoisted.apiFetch };
});

class FakeEventSource {
  static instances: FakeEventSource[] = [];
  readyState = 0;
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  closed = false;
  private listeners = new Map<
    string,
    Array<(event: { data: string; lastEventId: string }) => void>
  >();
  constructor(public url: string) {
    FakeEventSource.instances.push(this);
  }
  addEventListener(type: string, listener: (event: { data: string; lastEventId: string }) => void) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }
  close() {
    this.readyState = 2;
    this.closed = true;
  }
  open() {
    this.readyState = 1;
    this.onopen?.();
  }
  emit(type: string, data: unknown, lastEventId = "") {
    const raw = typeof data === "string" ? data : JSON.stringify(data);
    for (const listener of this.listeners.get(type) ?? []) listener({ data: raw, lastEventId });
  }
  /** readyState 0 = trình duyệt đang tự nối lại; 2 = máy chủ từ chối. */
  fail(readyState: 0 | 2) {
    this.readyState = readyState;
    this.onerror?.();
  }
}

const FULL_MESSAGE = {
  id: 5,
  conversationId: 2,
  venueId: 1,
  kind: "TEXT",
  text: "xin chào",
  sender: { name: "Khách", role: "CUSTOMER" },
  clientMsgId: null,
  createdAt: "2026-12-01T03:00:00.000Z",
};
const latest = () => FakeEventSource.instances[FakeEventSource.instances.length - 1];
const setVisibility = (state: "hidden" | "visible") => {
  Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
  document.dispatchEvent(new Event("visibilitychange"));
};

// Gỡ mọi đăng ký sau mỗi test: nơi đăng ký còn sót giữ lắng nghe visibilitychange trên document
const unsubscribers: Array<() => void> = [];
const sub =
  (stream: ReturnType<typeof createEventStream>) =>
  (...args: Parameters<ReturnType<typeof createEventStream>["subscribe"]>) => {
    const unsubscribe = stream.subscribe(...args);
    unsubscribers.push(unsubscribe);
    return unsubscribe;
  };

beforeEach(() => {
  vi.useFakeTimers();
  FakeEventSource.instances = [];
  hoisted.apiFetch.mockReset();
  vi.stubGlobal("EventSource", FakeEventSource);
});
afterEach(() => {
  unsubscribers.splice(0).forEach((unsubscribe) => unsubscribe());
  setVisibility("visible");
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("event-stream", () => {
  it("TC-186 / TC-261: nhiều nơi đăng ký chỉ tạo MỘT EventSource, đường dẫn tương đối; hết nơi đăng ký thì đóng", () => {
    const stream = createEventStream();
    const first = sub(stream)(() => {}, "customer");
    const second = sub(stream)(() => {}, "customer");
    expect(FakeEventSource.instances).toHaveLength(1);
    expect(latest().url).toBe(CHAT_STREAM_URL);
    expect(CHAT_STREAM_URL.startsWith("/")).toBe(true);
    first();
    expect(latest().closed).toBe(false);
    second();
    expect(latest().closed).toBe(true);
    expect(stream.size()).toBe(0);
    sub(stream)(() => {}, "customer");
    expect(FakeEventSource.instances).toHaveLength(2);
  });

  it("phân phát sự kiện đúng dạng và bỏ sự kiện sai dạng", () => {
    const stream = createEventStream();
    const events: StreamEvent[] = [];
    sub(stream)((event) => events.push(event), "staff");
    const es = latest();
    es.open();
    es.emit("ready", { serverTime: "x", resume: "ok" });
    es.emit("message", FULL_MESSAGE);
    es.emit("message", { ...FULL_MESSAGE, kind: "LA" });
    es.emit("message", { ...FULL_MESSAGE, sender: { name: "x", role: "HACKER" } });
    es.emit("message", { ...FULL_MESSAGE, venueId: "1" });
    es.emit("message", { id: "x" });
    es.emit("message", "không phải JSON");
    es.emit("read", { conversationId: 2, side: "staff", upToId: 5 });
    es.emit("typing", { conversationId: 2, side: "customer", name: "Lan" });
    es.emit("typing", { conversationId: 2, side: "staff", name: null });
    es.emit("conversation", {
      conversationId: 2,
      action: "closed",
      status: "CLOSED",
      closeReason: "STAFF",
    });
    expect(events.map((e) => e.type)).toEqual([
      "ready",
      "message",
      "read",
      "typing",
      "typing",
      "conversation",
    ]);
    expect(events[0]).toEqual({ type: "ready", reconnected: false, resync: false });
    expect(events[4]).toMatchObject({ name: null });
  });

  it("TC-187: mất kết nối quá 3 giây mới hiện offline; nối lại thì tắt", () => {
    const stream = createEventStream();
    sub(stream)(() => {}, "customer");
    latest().open();
    expect(stream.getSnapshot()).toEqual({ status: "open", offline: false });
    latest().fail(0);
    expect(stream.getSnapshot()).toEqual({ status: "reconnecting", offline: false });
    vi.advanceTimersByTime(OFFLINE_NOTICE_MS - 100);
    expect(stream.getSnapshot().offline).toBe(false);
    vi.advanceTimersByTime(100);
    expect(stream.getSnapshot()).toEqual({ status: "reconnecting", offline: true });
    latest().open();
    expect(stream.getSnapshot()).toEqual({ status: "open", offline: false });
  });

  it("TC-191: xoay luồng (rotate) rồi nối lại dưới 3 giây thì không báo offline", () => {
    const stream = createEventStream();
    sub(stream)(() => {}, "customer");
    const es = latest();
    es.open();
    es.emit("rotate", {});
    es.fail(0);
    vi.advanceTimersByTime(2000);
    es.open();
    vi.advanceTimersByTime(5000);
    expect(stream.getSnapshot().offline).toBe(false);
    expect(FakeEventSource.instances).toHaveLength(1);
  });

  it("ready sau khi nối lại báo reconnected; máy chủ báo resync thì resync = true", () => {
    const stream = createEventStream();
    const events: StreamEvent[] = [];
    sub(stream)((event) => events.push(event), "customer");
    const es = latest();
    es.open();
    es.emit("ready", { resume: "ok" });
    es.emit("ready", { resume: "resync" });
    expect(events).toEqual([
      { type: "ready", reconnected: false, resync: false },
      { type: "ready", reconnected: true, resync: true },
    ]);
  });

  it("nối lại sau khi bị ngắt mà CHƯA nhận tin nào có id (trình duyệt không gửi Last-Event-ID) → resync để tải lại qua REST", () => {
    const stream = createEventStream();
    const events: StreamEvent[] = [];
    sub(stream)((event) => events.push(event), "customer");
    const es = latest();
    es.open();
    es.emit("ready", { resume: "ok" });
    es.emit("rotate", {});
    es.fail(0);
    es.open();
    es.emit("ready", { resume: "ok" });
    expect(events.at(-1)).toEqual({ type: "ready", reconnected: true, resync: true });
  });

  it("có mốc: bị ngắt thì tự đóng và mở luồng MỚI sau 2 giây kèm ?lastEventId (không để trình duyệt nối lại bằng URL cũ), không resync", () => {
    const stream = createEventStream();
    const events: StreamEvent[] = [];
    sub(stream)((event) => events.push(event), "customer");
    const es = latest();
    es.open();
    es.emit("ready", { resume: "ok" });
    es.emit("message", FULL_MESSAGE, "5");
    es.emit("rotate", {});
    es.fail(0);
    expect(es.closed).toBe(true);
    vi.advanceTimersByTime(1999);
    expect(FakeEventSource.instances).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(latest().url).toBe(`${CHAT_STREAM_URL}?lastEventId=5`);
    latest().open();
    latest().emit("ready", { resume: "ok" });
    expect(events.at(-1)).toEqual({ type: "ready", reconnected: true, resync: false });
  });

  it("chưa nhận tin nào: ready.lastEventId của máy chủ làm mốc → xoay luồng không resync", () => {
    const stream = createEventStream();
    const events: StreamEvent[] = [];
    sub(stream)((event) => events.push(event), "customer");
    latest().open();
    latest().emit("ready", { resume: "ok", lastEventId: 41 });
    latest().emit("rotate", {});
    latest().fail(0);
    vi.advanceTimersByTime(2000);
    expect(latest().url).toBe(`${CHAT_STREAM_URL}?lastEventId=41`);
    latest().open();
    latest().emit("ready", { resume: "ok", lastEventId: 41 });
    expect(events.at(-1)).toEqual({ type: "ready", reconnected: true, resync: false });
  });

  it("ready.lastEventId null (chưa có tin nào) và bị ngắt → vẫn resync như cũ", () => {
    const stream = createEventStream();
    const events: StreamEvent[] = [];
    sub(stream)((event) => events.push(event), "customer");
    latest().open();
    latest().emit("ready", { resume: "ok", lastEventId: null });
    latest().fail(0);
    latest().open();
    latest().emit("ready", { resume: "ok", lastEventId: null });
    expect(events.at(-1)).toMatchObject({ resync: true });
  });

  it("hết phiên rồi đăng nhập lại (startChatSession) → mở lại luồng cho nơi còn đăng ký, không cần tải trang", async () => {
    const { startChatSession } = await import("@/features/live-chat/unread-store");
    const stream = createEventStream();
    sub(stream)(() => {}, "customer");
    latest().open();
    latest().emit("session-expired", {});
    expect(stream.getSnapshot().status).toBe("expired");
    expect(FakeEventSource.instances).toHaveLength(1);
    startChatSession();
    expect(FakeEventSource.instances).toHaveLength(2);
    expect(stream.getSnapshot().status).toBe("connecting");
    // đang mở bình thường thì đăng nhập không làm đứt luồng
    startChatSession();
    expect(FakeEventSource.instances).toHaveLength(2);
  });

  it("nơi nhận ném lỗi được báo ra console (không nuốt)", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const stream = createEventStream();
    sub(stream)(() => {
      throw new Error("boom");
    }, "customer");
    latest().open();
    latest().emit("read", { conversationId: 1, side: "staff", upToId: 3 });
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  it("closeReason lạ bị bỏ thành null", () => {
    const stream = createEventStream();
    const events: StreamEvent[] = [];
    sub(stream)((event) => events.push(event), "customer");
    latest().emit("conversation", {
      conversationId: 1,
      action: "closed",
      status: "CLOSED",
      closeReason: "BOGUS",
    });
    expect(events.at(-1)).toMatchObject({ closeReason: null });
  });

  it("lần nối đầu thất bại rồi mới nối được → ready báo reconnected + resync (tin trong khoảng đó có thể đã lỡ)", () => {
    const stream = createEventStream();
    const events: StreamEvent[] = [];
    sub(stream)((event) => events.push(event), "customer");
    const es = latest();
    es.fail(0);
    es.open();
    es.emit("ready", { resume: "ok" });
    expect(events.at(-1)).toEqual({ type: "ready", reconnected: true, resync: true });
  });

  it("luồng mới (backoff / tab hiện lại) nối ?lastEventId=<id tin cuối> và KHÔNG resync khi đã có id", async () => {
    hoisted.apiFetch.mockResolvedValue({});
    const stream = createEventStream();
    const events: StreamEvent[] = [];
    sub(stream)((event) => events.push(event), "customer");
    latest().open();
    latest().emit("ready", { resume: "ok" });
    latest().emit(
      "message",
      { id: 9, conversationId: 1, kind: "TEXT", text: "x", venueId: 1 },
      "9",
    );
    expect(latest().url).toBe(CHAT_STREAM_URL);
    latest().fail(2);
    await vi.advanceTimersByTimeAsync(2000);
    expect(latest().url).toBe(`${CHAT_STREAM_URL}?lastEventId=9`);
    latest().open();
    latest().emit("ready", { resume: "ok" });
    expect(events.at(-1)).toEqual({ type: "ready", reconnected: true, resync: false });
    latest().emit("ready", { resume: "resync" });
    expect(events.at(-1)).toMatchObject({ resync: true });
  });

  it("TC-188: máy chủ từ chối + /unread trả 401 → hết phiên, không nối lại", async () => {
    hoisted.apiFetch.mockRejectedValue(new ApiError(401, "UNAUTHORIZED", "x"));
    const stream = createEventStream();
    const events: StreamEvent[] = [];
    sub(stream)((event) => events.push(event), "customer");
    latest().fail(2);
    await vi.advanceTimersByTimeAsync(0);
    expect(hoisted.apiFetch).toHaveBeenCalledWith("/api/chat/unread", expect.anything());
    expect(stream.getSnapshot().status).toBe("expired");
    expect(events).toContainEqual({ type: "session-expired" });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(FakeEventSource.instances).toHaveLength(1);
  });

  it("TC-188: nhân viên hỏi /api/staff/inbox/unread", async () => {
    hoisted.apiFetch.mockRejectedValue(new ApiError(401, "UNAUTHORIZED", "x"));
    const stream = createEventStream();
    sub(stream)(() => {}, "staff");
    latest().fail(2);
    await vi.advanceTimersByTimeAsync(0);
    expect(hoisted.apiFetch).toHaveBeenCalledWith("/api/staff/inbox/unread", expect.anything());
  });

  it("TC-188 / TC-189: lỗi khác 401 → nối lại theo backoff 2, 4, 8 giây; nối được thì backoff về 2 giây", async () => {
    hoisted.apiFetch.mockResolvedValue({ data: { conversationId: null, count: 0 } });
    const stream = createEventStream();
    const events: StreamEvent[] = [];
    sub(stream)((event) => events.push(event), "customer");
    expect(BACKOFF_MS.slice(0, 3)).toEqual([2000, 4000, 8000]);

    latest().fail(2);
    await vi.advanceTimersByTimeAsync(1999);
    expect(FakeEventSource.instances).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(FakeEventSource.instances).toHaveLength(2);

    latest().fail(2);
    await vi.advanceTimersByTimeAsync(3999);
    expect(FakeEventSource.instances).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(FakeEventSource.instances).toHaveLength(3);

    latest().fail(2);
    await vi.advanceTimersByTimeAsync(8000);
    expect(FakeEventSource.instances).toHaveLength(4);

    // Nối được: lần lỗi kế tiếp lại bắt đầu từ 2 giây; luồng mới nên ready báo resync
    latest().open();
    latest().emit("ready", { resume: "ok" });
    expect(events.at(-1)).toMatchObject({ type: "ready", resync: true });
    latest().fail(2);
    await vi.advanceTimersByTimeAsync(2000);
    expect(FakeEventSource.instances).toHaveLength(5);
  });

  it("backoff tăng tới tối đa 30 giây", async () => {
    hoisted.apiFetch.mockResolvedValue({});
    const stream = createEventStream();
    sub(stream)(() => {}, "customer");
    for (const wait of [2000, 4000, 8000, 16_000, 30_000, 30_000]) {
      const before = FakeEventSource.instances.length;
      latest().fail(2);
      await vi.advanceTimersByTimeAsync(wait);
      expect(FakeEventSource.instances).toHaveLength(before + 1);
    }
  });

  it("TC-190: tab ẩn quá 60 giây đóng luồng; hiện lại mở luồng mới và báo resync", () => {
    const stream = createEventStream();
    const events: StreamEvent[] = [];
    sub(stream)((event) => events.push(event), "customer");
    latest().open();
    latest().emit("ready", { resume: "ok" });

    setVisibility("hidden");
    vi.advanceTimersByTime(HIDDEN_CLOSE_MS - 1000);
    expect(latest().closed).toBe(false);
    setVisibility("visible");
    expect(FakeEventSource.instances).toHaveLength(1);

    setVisibility("hidden");
    vi.advanceTimersByTime(HIDDEN_CLOSE_MS);
    expect(latest().closed).toBe(true);
    setVisibility("visible");
    expect(FakeEventSource.instances).toHaveLength(2);
    latest().open();
    latest().emit("ready", { resume: "ok" });
    expect(events.at(-1)).toEqual({ type: "ready", reconnected: true, resync: true });
  });

  it("TC-192: nhận session-expired thì đóng, báo cho nơi nhận, không nối lại", () => {
    const stream = createEventStream();
    const events: StreamEvent[] = [];
    sub(stream)((event) => events.push(event), "customer");
    latest().open();
    latest().emit("session-expired", {});
    expect(latest().closed).toBe(true);
    expect(events).toContainEqual({ type: "session-expired" });
    expect(stream.getSnapshot().status).toBe("expired");
    vi.advanceTimersByTime(120_000);
    expect(FakeEventSource.instances).toHaveLength(1);
  });

  it("một nơi nhận ném lỗi không làm hỏng nơi khác", () => {
    const stream = createEventStream();
    const seen: string[] = [];
    sub(stream)(() => {
      throw new Error("boom");
    }, "customer");
    sub(stream)((event) => seen.push(event.type), "customer");
    latest().open();
    latest().emit("read", { conversationId: 1, side: "staff", upToId: 3 });
    expect(seen).toEqual(["read"]);
  });
});

// notification-center TC-1829 (design 4): sự kiện `notification` phải qua `isNotificationDto`.
describe("event-stream: notification", () => {
  const DTO = {
    id: 12,
    type: "BOOKING_CREATED",
    title: "Đơn mới #12",
    body: "Nguyễn Văn An đặt Sân 1",
    href: "/staff",
    createdAt: "2026-12-25T03:00:00.000Z",
    readAt: null,
  };

  it("nhận thông báo đúng dạng, giữ nguyên trường; không dùng id SSE để làm mốc chat", () => {
    const stream = createEventStream();
    const events: StreamEvent[] = [];
    sub(stream)((event) => events.push(event), "customer");
    const es = latest();
    es.open();
    es.emit("notification", DTO);
    expect(events).toEqual([{ type: "notification", notification: DTO }]);
    // Luồng nối lại sau lỗi không gắn ?lastEventId (thông báo không có id SSE)
    es.fail(0);
    expect(latest().url).toBe(CHAT_STREAM_URL);
  });

  it.each([
    ["thiếu trường", { ...DTO, title: undefined }],
    ["id sai kiểu", { ...DTO, id: "12" }],
    ["id không nguyên", { ...DTO, id: 1.5 }],
    ["type lạ", { ...DTO, type: "HACKER" }],
    ["href không phải chuỗi", { ...DTO, href: 5 }],
    ["readAt sai kiểu", { ...DTO, readAt: 0 }],
    ["createdAt thiếu", { ...DTO, createdAt: undefined }],
    ["JSON hỏng", "{không phải json"],
    ["mảng", [DTO]],
    ["null", "null"],
  ])("bỏ qua sự kiện sai dạng (%s), không ném lỗi", (_name, payload) => {
    const stream = createEventStream();
    const events: StreamEvent[] = [];
    sub(stream)((event) => events.push(event), "staff");
    latest().open();
    expect(() => latest().emit("notification", payload)).not.toThrow();
    expect(events).toEqual([]);
  });
});
