// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeEventSource, setVisibility } from "@/test/fake-event-source";
import { createSseClient, type SseStatus } from "./sse-client";

// realtime-slots TC-I06, I09, I10, I11 (+ xoay, từ chối, đếm nơi đăng ký): lõi EventSource dùng chung.

beforeEach(() => {
  vi.useFakeTimers();
  FakeEventSource.reset();
  vi.stubGlobal("EventSource", FakeEventSource);
  setVisibility("visible");
});
const cleanups: Array<() => void> = [];
afterEach(() => {
  // Gỡ hết nơi đăng ký còn sót: client tự nghe visibilitychange / pagehide ở document, không để rò sang test khác
  cleanups.splice(0).forEach((cleanup) => cleanup());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const make = (extra: Partial<Parameters<typeof createSseClient>[0]> = {}) => {
  const client = createSseClient({
    getUrl: () => "/api/venues/a/availability/stream",
    events: ["ready", "slots", "rotate"],
    rotateEvent: "rotate",
    random: () => 0,
    ...extra,
  });
  const events: Array<[string, string]> = [];
  const statuses: SseStatus[] = [];
  const unsubscribe = client.subscribe({
    onEvent: (name, data) => events.push([name, data]),
    onStatus: (status) => statuses.push(status),
  });
  cleanups.push(unsubscribe);
  return { client, events, statuses, unsubscribe };
};

describe("realtime-slots sse-client", () => {
  it("TC-I06: lỗi mạng liên tiếp 6 lần chờ 2, 4, 8, 16, 30, 30 giây; không để trình duyệt tự nối", () => {
    make();
    const waits = [2000, 4000, 8000, 16_000, 30_000, 30_000];
    for (const wait of waits) {
      const es = FakeEventSource.latest();
      es.fail(0);
      expect(es.closed).toBe(true); // ta tự đóng
      const before = FakeEventSource.instances.length;
      vi.advanceTimersByTime(wait - 1);
      expect(FakeEventSource.instances).toHaveLength(before);
      vi.advanceTimersByTime(1);
      expect(FakeEventSource.instances).toHaveLength(before + 1);
    }
  });

  it("nối được thì backoff về 2 giây; jitter cộng thêm 0..jitterMs", () => {
    make({ jitterMs: 3000, random: () => 0.5 });
    FakeEventSource.latest().fail(0);
    vi.advanceTimersByTime(3499);
    expect(FakeEventSource.instances).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(FakeEventSource.instances).toHaveLength(2);
    FakeEventSource.latest().open();
    FakeEventSource.latest().fail(0);
    vi.advanceTimersByTime(3500);
    expect(FakeEventSource.instances).toHaveLength(3);
  });

  it("`rotate`: tự đóng và mở lại sau 2 giây + jitter 0 / 0.999 → 2000 / 4997 ms", () => {
    for (const [random, wait] of [
      [0, 2000],
      [0.999, 4997],
    ] as const) {
      FakeEventSource.reset();
      const { unsubscribe } = make({ jitterMs: 3000, random: () => random });
      const es = FakeEventSource.latest();
      es.open();
      es.emit("rotate");
      expect(es.closed).toBe(true);
      vi.advanceTimersByTime(wait - 1);
      expect(FakeEventSource.instances).toHaveLength(1);
      vi.advanceTimersByTime(1);
      expect(FakeEventSource.instances).toHaveLength(2);
      unsubscribe();
    }
  });

  it("bị máy chủ từ chối (readyState CLOSED): báo `rejected`, thử lại mỗi 60 giây, không backoff", () => {
    const { statuses } = make();
    for (let i = 0; i < 3; i += 1) {
      FakeEventSource.latest().fail(2);
      vi.advanceTimersByTime(59_999);
      expect(FakeEventSource.instances).toHaveLength(i + 1);
      vi.advanceTimersByTime(1);
      expect(FakeEventSource.instances).toHaveLength(i + 2);
    }
    expect(statuses.filter((s) => s === "rejected")).toHaveLength(3);
  });

  it("chuyển sự kiện tới nơi đăng ký; nhiều nơi đăng ký chỉ một EventSource; nơi cuối gỡ thì đóng", () => {
    const { client, events, unsubscribe } = make();
    const second = client.subscribe({ onEvent: () => undefined });
    cleanups.push(second);
    expect(FakeEventSource.instances).toHaveLength(1);
    expect(client.size()).toBe(2);
    FakeEventSource.latest().emit("slots", { scope: "venue" });
    expect(events).toEqual([["slots", '{"scope":"venue"}']]);
    unsubscribe();
    expect(FakeEventSource.latest().closed).toBe(false);
    second();
    expect(FakeEventSource.latest().closed).toBe(true);
    vi.advanceTimersByTime(120_000);
    expect(FakeEventSource.instances).toHaveLength(1);
  });

  it("TC-I09: tab ẩn: giây 59 chưa đóng, giây 61 đóng và không gọi gì; không nối lại khi đang ẩn", () => {
    const { statuses } = make();
    FakeEventSource.latest().open();
    setVisibility("hidden");
    vi.advanceTimersByTime(59_000);
    expect(FakeEventSource.latest().closed).toBe(false);
    vi.advanceTimersByTime(2000);
    expect(FakeEventSource.latest().closed).toBe(true);
    expect(statuses.at(-1)).toBe("closed");
    vi.advanceTimersByTime(300_000);
    expect(FakeEventSource.instances).toHaveLength(1);
  });

  it("TC-I09: tab ẩn khi đang chờ thử lại (bị từ chối): sau 60 giây ẩn thì đóng, không gọi thêm gì", () => {
    make();
    FakeEventSource.latest().fail(2);
    vi.advanceTimersByTime(30_000);
    setVisibility("hidden");
    // Lần hẹn 60 giây vẫn nằm trong 60 giây ẩn đầu (một lần thử), rồi bị đóng khi ẩn đủ lâu
    vi.advanceTimersByTime(600_000);
    expect(FakeEventSource.instances).toHaveLength(2);
    expect(FakeEventSource.latest().closed).toBe(true);
    setVisibility("visible");
    expect(FakeEventSource.instances).toHaveLength(3);
  });

  it("TC-I10: hiện lại sau khi đã đóng thì nối lại ngay; ẩn < 60 giây rồi hiện lại: không đóng, không nối thừa", () => {
    make();
    FakeEventSource.latest().open();
    setVisibility("hidden");
    vi.advanceTimersByTime(30_000);
    setVisibility("visible");
    vi.advanceTimersByTime(120_000);
    expect(FakeEventSource.instances).toHaveLength(1);
    expect(FakeEventSource.latest().closed).toBe(false);

    setVisibility("hidden");
    vi.advanceTimersByTime(61_000);
    expect(FakeEventSource.latest().closed).toBe(true);
    setVisibility("visible");
    expect(FakeEventSource.instances).toHaveLength(2);
    expect(FakeEventSource.latest().closed).toBe(false);
  });

  it("TC-I11: pagehide đóng luồng; pageshow persisted mở lại; persisted=false không mở thừa", () => {
    make();
    FakeEventSource.latest().open();
    window.dispatchEvent(new Event("pagehide"));
    expect(FakeEventSource.latest().closed).toBe(true);
    window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: false }));
    expect(FakeEventSource.instances).toHaveLength(1);
    window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
    expect(FakeEventSource.instances).toHaveLength(2);
    // Đã mở rồi thì pageshow lần nữa không mở thừa
    window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
    expect(FakeEventSource.instances).toHaveLength(2);
  });

  it("gỡ hết nơi đăng ký thì bỏ nghe sự kiện trang và dọn timer", () => {
    const { unsubscribe } = make();
    FakeEventSource.latest().fail(0);
    unsubscribe();
    vi.advanceTimersByTime(120_000);
    expect(FakeEventSource.instances).toHaveLength(1);
    window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
    expect(FakeEventSource.instances).toHaveLength(1);
  });

  it("không có EventSource: không ném, không mở gì", () => {
    vi.stubGlobal("EventSource", undefined);
    expect(() => make()).not.toThrow();
  });
});
