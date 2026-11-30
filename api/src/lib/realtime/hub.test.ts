import { afterEach, describe, expect, it, vi } from "vitest";
import {
  HEARTBEAT_MS,
  Hub,
  ROTATE_JITTER_MS,
  ROTATE_MS,
  type SseSink,
  DEFAULT_HUB_OPTIONS,
  formatEvent,
  rotateDelayMs,
} from "./hub";

// Hub SSE với `res` giả (live-chat TC-155, 156, 166, 167, 174)
type FakeSink = SseSink & {
  chunks: string[];
  ended: boolean;
  wasDestroyed: boolean;
  setBuffered: (n: number) => void;
};

const fakeSink = (): FakeSink => {
  const state = { buffered: 0 };
  const sink = {
    chunks: [] as string[],
    ended: false,
    wasDestroyed: false,
    setBuffered: (n: number) => {
      state.buffered = n;
    },
    write(chunk: string) {
      sink.chunks.push(chunk);
      return state.buffered === 0;
    },
    end() {
      sink.ended = true;
    },
    destroy() {
      sink.wasDestroyed = true;
    },
    get writableLength() {
      return state.buffered;
    },
    get writableEnded() {
      return sink.ended;
    },
    get destroyed() {
      return sink.wasDestroyed;
    },
  };
  return sink;
};

const id = (userId: number) => ({ userId, role: "CUSTOMER" as const, tokenVersion: 0 });

afterEach(() => vi.useRealTimers());

describe("hub", () => {
  it("live-chat TC-174: add / send / remove / size, remove và send tới người không có luồng không lỗi", () => {
    const hub = new Hub();
    const a = fakeSink();
    const b = fakeSink();
    const ca = hub.add(a, id(1));
    hub.add(b, id(2));
    expect(hub.size()).toBe(2);
    hub.send([1], { event: "message", id: 7, data: { x: 1 } });
    expect(a.chunks.at(-1)).toBe('id: 7\nevent: message\ndata: {"x":1}\n\n');
    expect(b.chunks).toHaveLength(0);
    expect(() => hub.send([99], { event: "typing" })).not.toThrow();
    hub.remove(ca);
    expect(() => hub.remove(ca)).not.toThrow();
    expect(hub.size()).toBe(1);
    hub.closeAll();
    expect(hub.size()).toBe(0);
  });

  it("live-chat TC-174: closeAll gửi rotate cho mọi luồng rồi đóng", () => {
    const hub = new Hub();
    const sinks = [fakeSink(), fakeSink(), fakeSink()];
    sinks.forEach((s, i) => hub.add(s, id(i + 1)));
    hub.closeAll();
    for (const s of sinks) {
      expect(s.chunks.at(-1)).toContain("event: rotate");
      expect(s.ended).toBe(true);
    }
    expect(hub.size()).toBe(0);
  });

  it("live-chat TC-155: heartbeat mặc định 20 giây, gửi ': ping' theo chu kỳ", () => {
    expect(HEARTBEAT_MS).toBe(20_000);
    vi.useFakeTimers();
    const hub = new Hub();
    const s = fakeSink();
    hub.add(s, id(1));
    vi.advanceTimersByTime(HEARTBEAT_MS * 3);
    expect(s.chunks.filter((c) => c === ": ping\n\n")).toHaveLength(3);
    hub.closeAll();
  });

  it("live-chat TC-156: xoay luồng 90 giây ± 10 giây ngẫu nhiên, gửi rotate rồi đóng", () => {
    expect(ROTATE_MS).toBe(90_000);
    const low = rotateDelayMs({ ...DEFAULT_HUB_OPTIONS, random: () => 0 });
    const high = rotateDelayMs({ ...DEFAULT_HUB_OPTIONS, random: () => 1 });
    expect(low).toBe(ROTATE_MS - ROTATE_JITTER_MS);
    expect(high).toBe(ROTATE_MS + ROTATE_JITTER_MS);
    for (let i = 0; i < 50; i++) {
      const d = rotateDelayMs(DEFAULT_HUB_OPTIONS);
      expect(d).toBeGreaterThanOrEqual(80_000);
      expect(d).toBeLessThanOrEqual(100_000);
    }
    vi.useFakeTimers();
    const hub = new Hub();
    hub.configure({ random: () => 0.5 });
    const s = fakeSink();
    hub.add(s, id(1));
    vi.advanceTimersByTime(ROTATE_MS - 1);
    expect(s.ended).toBe(false);
    vi.advanceTimersByTime(2);
    expect(s.chunks.at(-1)).toContain("event: rotate");
    expect(s.ended).toBe(true);
    expect(hub.size()).toBe(0);
  });

  it("live-chat TC-166: remove xoá timer heartbeat và xoay, không ghi sau khi đóng", () => {
    vi.useFakeTimers();
    const hub = new Hub();
    const s = fakeSink();
    const c = hub.add(s, id(1));
    expect(vi.getTimerCount()).toBe(2);
    hub.remove(c);
    expect(vi.getTimerCount()).toBe(0);
    const written = s.chunks.length;
    vi.advanceTimersByTime(ROTATE_MS * 2);
    expect(s.chunks).toHaveLength(written);
  });

  it("live-chat TC-164: luồng thứ 6 của một tài khoản đóng luồng cũ nhất, tài khoản khác không bị ảnh hưởng", () => {
    const hub = new Hub();
    const sinks = Array.from({ length: 6 }, () => fakeSink());
    const other = fakeSink();
    hub.add(other, id(2));
    sinks.forEach((s) => hub.add(s, id(1)));
    expect(sinks[0]?.chunks.at(-1)).toContain("event: rotate");
    expect(sinks[0]?.ended).toBe(true);
    expect(sinks[1]?.ended).toBe(false);
    expect(hub.clientsOf(1)).toHaveLength(5);
    expect(other.ended).toBe(false);
    hub.closeAll();
  });

  it("live-chat TC-165: isFull khi đủ maxTotal", () => {
    const hub = new Hub();
    hub.configure({ maxTotal: 2 });
    hub.add(fakeSink(), id(1));
    expect(hub.isFull()).toBe(false);
    hub.add(fakeSink(), id(2));
    expect(hub.isFull()).toBe(true);
    hub.closeAll();
  });

  it("live-chat TC-167: client chậm (buffer > 64 KB) bị ngắt, client khác không ảnh hưởng", () => {
    const hub = new Hub();
    const slow = fakeSink();
    const fast = fakeSink();
    hub.add(slow, id(1));
    hub.add(fast, id(2));
    slow.setBuffered(70 * 1024);
    hub.send([1, 2], { event: "message", data: {} });
    expect(slow.wasDestroyed).toBe(true);
    expect(hub.clientsOf(1)).toHaveLength(0);
    expect(fast.wasDestroyed).toBe(false);
    expect(hub.size()).toBe(1);
    // buffer nhỏ thì không ngắt dù write trả false
    const ok = fakeSink();
    hub.add(ok, id(3));
    ok.setBuffered(1024);
    hub.send([3], { event: "message", data: {} });
    expect(ok.wasDestroyed).toBe(false);
    hub.closeAll();
  });

  it("formatEvent: id chỉ có khi truyền, data là một dòng JSON", () => {
    expect(formatEvent({ event: "rotate" })).toBe("event: rotate\ndata: {}\n\n");
    expect(formatEvent({ event: "message", id: 5, data: { text: "a\nb" } })).toBe(
      'id: 5\nevent: message\ndata: {"text":"a\\nb"}\n\n',
    );
  });
});
