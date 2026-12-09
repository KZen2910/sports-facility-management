import type { Request } from "express";
import { afterEach, describe, expect, it, vi } from "vitest";
import { clientKey } from "../../middlewares/rateLimit";
import { Hub } from "./hub";
import {
  DEFAULT_PUBLIC_HUB_OPTIONS,
  PUBLIC_MAX_STREAMS,
  PUBLIC_MAX_STREAMS_PER_IP,
  PublicHub,
  type PublicClient,
} from "./public-hub";
import { HEARTBEAT_MS, ROTATE_JITTER_MS, ROTATE_MS, type SseSink, rotateDelayMs } from "./sse";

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

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("publicHub", () => {
  it("realtime-slots TC-D01, TC-D12: trần tổng 500 (50 IP × 10), trả chỗ thì nhận lại; configure theo test", () => {
    const hub = new PublicHub();
    const clients: PublicClient[] = [];
    for (let ip = 0; ip < 50; ip++) {
      for (let i = 0; i < 10; i++)
        clients.push(hub.add(fakeSink(), { topic: 1, ipKey: `ip${ip}` }));
    }
    expect(hub.size()).toBe(500);
    expect(hub.canAdmit("ip-moi")).toBe(false);
    const first = clients[0];
    if (!first) throw new Error("thiếu client");
    hub.remove(first);
    expect(hub.canAdmit("ip-moi")).toBe(true);
    hub.shutdown();

    const small = new PublicHub();
    small.configure({ maxTotal: 3, maxPerIp: 2 });
    small.add(fakeSink(), { topic: 1, ipKey: "a" });
    small.add(fakeSink(), { topic: 1, ipKey: "a" });
    expect(small.canAdmit("a")).toBe(false);
    expect(small.canAdmit("b")).toBe(true);
    small.add(fakeSink(), { topic: 1, ipKey: "b" });
    expect(small.canAdmit("c")).toBe(false);
    small.resetOptions();
    expect(small.options().maxTotal).toBe(PUBLIC_MAX_STREAMS);
    small.shutdown();
  });

  it("realtime-slots TC-D02: 10 luồng / IP, luồng 11 bị từ chối, IP khác được, không đá luồng cũ", () => {
    const hub = new PublicHub();
    const sinks = Array.from({ length: PUBLIC_MAX_STREAMS_PER_IP }, () => fakeSink());
    for (const s of sinks) hub.add(s, { topic: 1, ipKey: "a" });
    expect(hub.canAdmit("a")).toBe(false);
    expect(hub.canAdmit("b")).toBe(true);
    expect(sinks.every((s) => !s.ended && !s.wasDestroyed)).toBe(true);
    expect(hub.size()).toBe(10);
    hub.shutdown();
  });

  it("realtime-slots TC-D03: remove nhiều lần chỉ trả chỗ một lần, bộ đếm không âm", () => {
    const hub = new PublicHub();
    const a = hub.add(fakeSink(), { topic: 1, ipKey: "a" });
    hub.add(fakeSink(), { topic: 1, ipKey: "a" });
    hub.remove(a);
    hub.remove(a);
    hub.remove(a);
    expect(hub.size()).toBe(1);
    expect(hub.topicSize(1)).toBe(1);
    hub.configure({ maxPerIp: 2 });
    expect(hub.canAdmit("a")).toBe(true);
    hub.add(fakeSink(), { topic: 1, ipKey: "a" });
    expect(hub.canAdmit("a")).toBe(false);
    hub.shutdown();
  });

  it("realtime-slots TC-D04: clientKey tin x-client-ip chỉ khi đúng khoá nội bộ; IPv6 gom /56", () => {
    const req = (headers: Record<string, string>, ip = "10.0.0.1") =>
      ({ headers, ip }) as unknown as Request;
    const secret = "khoa-noi-bo-test";
    const ok = { "x-internal-key": secret, "x-client-ip": "203.0.113.7" };
    expect(clientKey(req(ok), secret)).toBe("203.0.113.7");
    expect(clientKey(req({ ...ok, "x-internal-key": "sai" }), secret)).toBe("10.0.0.1");
    expect(clientKey(req({ "x-client-ip": "203.0.113.7" }), secret)).toBe("10.0.0.1");
    const v6a = clientKey(req({ ...ok, "x-client-ip": "2001:db8:1:2::1" }), secret);
    const v6b = clientKey(req({ ...ok, "x-client-ip": "2001:db8:1:2:ffff::9" }), secret);
    const v6c = clientKey(req({ ...ok, "x-client-ip": "2001:db8:1:ff00::1" }), secret);
    expect(v6a).toBe(v6b);
    expect(v6a).not.toBe(v6c);
  });

  it("realtime-slots TC-D05: broadcast chỉ tới đúng kênh, đúng một lần, cùng một chuỗi khung", () => {
    const hub = new PublicHub();
    const a1 = fakeSink();
    const a2 = fakeSink();
    const b = fakeSink();
    hub.add(a1, { topic: 1, ipKey: "x" });
    hub.add(a2, { topic: 1, ipKey: "y" });
    hub.add(b, { topic: 2, ipKey: "x" });
    expect(hub.topicSize(1)).toBe(2);
    expect(hub.topicSize(2)).toBe(1);
    const frame = 'event: slots\ndata: {"scope":"venue"}\n\n';
    hub.broadcast(1, frame);
    expect(a1.chunks).toEqual([frame]);
    expect(a2.chunks).toEqual([frame]);
    expect(a1.chunks[0]).toBe(a2.chunks[0]);
    expect(b.chunks).toEqual([]);
    expect(() => hub.broadcast(99, frame)).not.toThrow();
    hub.shutdown();
  });

  it("realtime-slots TC-D06: tách khỏi hub chat, client công khai không có userId / vai trò / phiên", () => {
    const chat = new Hub();
    const pub = new PublicHub();
    const chatSink = fakeSink();
    const pubSink = fakeSink();
    chat.add(chatSink, { userId: 1, role: "CUSTOMER", tokenVersion: 0 });
    const client = pub.add(pubSink, { topic: 1, ipKey: "a" });
    pub.broadcast(1, "event: slots\ndata: {}\n\n");
    expect(chatSink.chunks).toEqual([]);
    chat.send([1], { event: "message" });
    expect(pubSink.chunks).toHaveLength(1);
    expect(Object.keys(client).sort()).toEqual(["heartbeat", "ipKey", "rotate", "sink", "topic"]);
    chat.shutdown();
    expect(pubSink.ended).toBe(false);
    pub.shutdown();
    expect(chatSink.chunks.at(-1)).toContain("event: rotate");
  });

  it("realtime-slots TC-D07, TC-E04: heartbeat ': ping'; hằng số mặc định 20 giây", () => {
    vi.useFakeTimers();
    expect(HEARTBEAT_MS).toBe(20_000);
    expect(DEFAULT_PUBLIC_HUB_OPTIONS.heartbeatMs).toBe(20_000);
    const hub = new PublicHub();
    // rotateJitterMs: 0 – mặc định ±10 giây có thể làm luồng xoay (đóng) trước khi đủ 3 nhịp ping
    hub.configure({ heartbeatMs: 50, rotateMs: 10_000, rotateJitterMs: 0 });
    const sink = fakeSink();
    hub.add(sink, { topic: 1, ipKey: "a" });
    vi.advanceTimersByTime(300);
    expect(sink.chunks.filter((c) => c === ": ping\n\n").length).toBeGreaterThanOrEqual(3);
    hub.shutdown();
  });

  it("realtime-slots TC-D08, TC-E04: xoay 90 ± 10 giây (< 120 giây của rewrite), có rotate rồi đóng", () => {
    const at = (random: number) =>
      rotateDelayMs({ ...DEFAULT_PUBLIC_HUB_OPTIONS, random: () => random });
    expect(at(0)).toBe(ROTATE_MS - ROTATE_JITTER_MS);
    expect(at(0.5)).toBe(ROTATE_MS);
    expect(at(0.999)).toBeLessThanOrEqual(ROTATE_MS + ROTATE_JITTER_MS);
    expect(ROTATE_MS + ROTATE_JITTER_MS).toBeLessThan(120_000);

    vi.useFakeTimers();
    const hub = new PublicHub();
    hub.configure({ rotateMs: 200, rotateJitterMs: 0 });
    const sink = fakeSink();
    hub.add(sink, { topic: 1, ipKey: "a" });
    vi.advanceTimersByTime(199);
    expect(sink.ended).toBe(false);
    vi.advanceTimersByTime(2);
    expect(sink.chunks.at(-1)).toBe("event: rotate\ndata: {}\n\n");
    expect(sink.ended).toBe(true);
    expect(hub.size()).toBe(0);
  });

  it("realtime-slots TC-D09: client chậm (buffer > 64 KB) hoặc ghi ném lỗi bị ngắt, sink khác không ảnh hưởng", () => {
    const hub = new PublicHub();
    const slow = fakeSink();
    const broken = fakeSink();
    broken.write = () => {
      throw new Error("EPIPE");
    };
    const ok = fakeSink();
    hub.add(slow, { topic: 1, ipKey: "a" });
    hub.add(broken, { topic: 1, ipKey: "b" });
    hub.add(ok, { topic: 1, ipKey: "c" });
    slow.setBuffered(64 * 1024 + 1);
    hub.broadcast(1, "event: slots\ndata: {}\n\n");
    expect(slow.wasDestroyed).toBe(true);
    expect(broken.wasDestroyed).toBe(true);
    expect(ok.chunks).toHaveLength(1);
    expect(hub.size()).toBe(1);
    expect(hub.canAdmit("a")).toBe(true);
    hub.shutdown();
  });

  it("realtime-slots TC-D10: shutdown gửi rotate cho mọi luồng, đóng, xoá timer, không nhận luồng mới", () => {
    vi.useFakeTimers();
    const hub = new PublicHub();
    const sinks = [fakeSink(), fakeSink(), fakeSink()];
    sinks.forEach((s, i) => hub.add(s, { topic: i, ipKey: `ip${i}` }));
    hub.shutdown();
    for (const s of sinks) {
      expect(s.chunks.at(-1)).toBe("event: rotate\ndata: {}\n\n");
      expect(s.ended).toBe(true);
    }
    expect(hub.size()).toBe(0);
    expect(hub.isClosing).toBe(true);
    expect(hub.canAdmit("moi")).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("realtime-slots TC-D11: đóng sink xoá heartbeat và timer xoay, không ghi sau khi đóng", () => {
    const clearIntervalSpy = vi.spyOn(globalThis, "clearInterval");
    const clearTimeoutSpy = vi.spyOn(globalThis, "clearTimeout");
    const hub = new PublicHub();
    const sink = fakeSink();
    const client = hub.add(sink, { topic: 1, ipKey: "a" });
    hub.remove(client);
    expect(clearIntervalSpy).toHaveBeenCalled();
    expect(clearTimeoutSpy).toHaveBeenCalled();
    sink.ended = true;
    hub.broadcast(1, "x");
    expect(sink.chunks).toEqual([]);
    hub.shutdown();
  });

  describe("dedupe theo tab (bugfix 2026-12-04)", () => {
    const TAB1 = "11111111-1111-4111-8111-111111111111";
    const TAB2 = "22222222-2222-4222-8222-222222222222";

    it("realtime-slots TC-D13: 11 luồng cùng IP cùng tab mở liên tiếp, không đóng socket: luồng sau đá luồng trước, hub chỉ giữ 1", () => {
      const hub = new PublicHub();
      const sinks: FakeSink[] = [];
      for (let i = 0; i < 11; i++) {
        expect(hub.canAdmit("a", TAB1)).toBe(true);
        const sink = fakeSink();
        sinks.push(sink);
        hub.add(sink, { topic: 1, ipKey: "a", tab: TAB1 });
      }
      expect(hub.size()).toBe(1);
      expect(hub.topicSize(1)).toBe(1);
      expect(sinks.slice(0, 10).every((s) => s.ended)).toBe(true);
      expect(sinks[10]?.ended).toBe(false);
      hub.shutdown();
    });

    it("realtime-slots TC-D14: IP đã đủ 10 vẫn nhận luồng thay thế cùng tab, không tính thêm chỗ; tab lạ vẫn bị từ chối", () => {
      const hub = new PublicHub();
      const tabs = Array.from(
        { length: PUBLIC_MAX_STREAMS_PER_IP },
        (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
      );
      const sinks = tabs.map((tab) => {
        const sink = fakeSink();
        hub.add(sink, { topic: 1, ipKey: "a", tab });
        return sink;
      });
      expect(hub.canAdmit("a", TAB1)).toBe(false);
      expect(hub.canAdmit("a")).toBe(false);
      const same = tabs[3];
      expect(hub.canAdmit("a", same)).toBe(true);
      hub.add(fakeSink(), { topic: 1, ipKey: "a", tab: same });
      expect(hub.size()).toBe(10);
      expect(sinks[3]?.ended).toBe(true);
      expect(sinks.filter((s) => s.ended)).toHaveLength(1);
      expect(hub.canAdmit("a", TAB1)).toBe(false);
      hub.shutdown();
    });

    it("realtime-slots TC-D15: cùng tab nhưng IP khác không đá nhau; khoá gồm IP", () => {
      const hub = new PublicHub();
      const a = fakeSink();
      const b = fakeSink();
      hub.add(a, { topic: 1, ipKey: "a", tab: TAB1 });
      hub.add(b, { topic: 1, ipKey: "b", tab: TAB1 });
      expect(hub.size()).toBe(2);
      expect(a.ended).toBe(false);
      expect(b.ended).toBe(false);
      hub.shutdown();
    });

    it("realtime-slots TC-D16: không có tab giữ hành vi cũ (không đá, tính chỗ); tab khác nhau không đá nhau", () => {
      const hub = new PublicHub();
      const sinks = [fakeSink(), fakeSink(), fakeSink()];
      hub.add(sinks[0] as FakeSink, { topic: 1, ipKey: "a" });
      hub.add(sinks[1] as FakeSink, { topic: 1, ipKey: "a" });
      hub.add(sinks[2] as FakeSink, { topic: 1, ipKey: "a", tab: TAB1 });
      hub.add(fakeSink(), { topic: 1, ipKey: "a", tab: TAB2 });
      expect(hub.size()).toBe(4);
      expect(sinks.every((s) => !s.ended)).toBe(true);
      hub.shutdown();
    });

    it("realtime-slots TC-D17: luồng cũ bị đá đóng im lặng (không rotate); gỡ luồng thì khoá tab được trả, remove luồng cũ không gỡ nhầm luồng mới", () => {
      const hub = new PublicHub();
      const oldSink = fakeSink();
      const old = hub.add(oldSink, { topic: 1, ipKey: "a", tab: TAB1 });
      const fresh = hub.add(fakeSink(), { topic: 1, ipKey: "a", tab: TAB1 });
      expect(oldSink.chunks.join("")).not.toContain("rotate");
      expect(oldSink.ended).toBe(true);
      hub.remove(old); // close của socket cũ tới muộn
      expect(hub.size()).toBe(1);
      const third = fakeSink();
      hub.add(third, { topic: 1, ipKey: "a", tab: TAB1 });
      expect(hub.size()).toBe(1);
      hub.remove(fresh); // đã bị đá: không được xoá nhầm luồng thứ ba
      expect(hub.size()).toBe(1);
      expect(third.ended).toBe(false);
      hub.shutdown();
    });
  });
});
