// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeEventSource } from "@/test/fake-event-source";
import {
  openStreamCount,
  parseSlotsData,
  READY_TIMEOUT_MS,
  slotsStreamUrl,
  subscribeSlots,
  type SlotsStreamEvent,
} from "./slots-stream";

// realtime-slots TC-I07, I08, I12, I21: kho luồng theo slug, nối lại sau xoay, bị từ chối, dùng chung.

beforeEach(() => {
  vi.useFakeTimers();
  FakeEventSource.reset();
  vi.stubGlobal("EventSource", FakeEventSource);
});
const offs: Array<() => void> = [];
afterEach(() => {
  offs.splice(0).forEach((off) => off());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const UUID_V4 = "[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}";
const tabOf = (url: string) => new URL(url, "http://x").searchParams.get("tab");

const listen = (slug = "a") => {
  const events: SlotsStreamEvent[] = [];
  const off = subscribeSlots(slug, (event) => events.push(event));
  offs.push(off);
  return { events, off };
};

describe("realtime-slots slots-stream", () => {
  it("đường dẫn tương đối cùng tên miền, slug được mã hoá, kèm ?tab=<uuid v4>", () => {
    expect(slotsStreamUrl("san-a")).toMatch(
      new RegExp(`^/api/venues/san-a/availability/stream[?]tab=${UUID_V4}$`),
    );
    expect(slotsStreamUrl("a b")).toMatch(
      new RegExp(`^/api/venues/a%20b/availability/stream[?]tab=${UUID_V4}$`),
    );
  });

  it("cùng một giá trị tab qua mọi lần nối lại, đổi slug và xoay luồng trong một lần tải trang", () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const a = listen("a");
    const b = listen("b");
    FakeEventSource.instances[0].fail(0);
    vi.advanceTimersByTime(60_000);
    FakeEventSource.latest().open();
    FakeEventSource.latest().emit("rotate");
    vi.advanceTimersByTime(60_000);
    const tabs = FakeEventSource.instances.map((es) => tabOf(es.url));
    expect(FakeEventSource.instances.length).toBeGreaterThanOrEqual(4);
    expect(new Set(tabs).size).toBe(1);
    expect(tabs[0]).toMatch(new RegExp(`^${UUID_V4}$`));
    a.off();
    b.off();
  });

  describe("giữ mã tab qua lần tải lại (sessionStorage chỉ cầm chuyển tiếp)", () => {
    const KEY = "slots-stream-tab";
    const pageLoad = async () => {
      vi.resetModules();
      return import("./slots-stream");
    };
    beforeEach(() => sessionStorage.clear());

    it("hai tab mới hoàn toàn cho mã khác nhau", async () => {
      const first = tabOf((await pageLoad()).slotsStreamUrl("a"));
      sessionStorage.clear();
      expect(tabOf((await pageLoad()).slotsStreamUrl("a"))).not.toBe(first);
    });

    it("tải lại (pagehide rồi nạp module) giữ mã; mã bị gỡ khỏi storage ngay khi nạp", async () => {
      const page1 = await pageLoad();
      const id = tabOf(page1.slotsStreamUrl("a"));
      window.dispatchEvent(new Event("pagehide"));
      expect(sessionStorage.getItem(KEY)).toBe(id);
      const page2 = await pageLoad();
      expect(sessionStorage.getItem(KEY)).toBeNull();
      expect(tabOf(page2.slotsStreamUrl("a"))).toBe(id);
    });

    it("nhân đôi tab (storage được chép khi trang đang sống, không có khoá) ra mã khác", async () => {
      const id = tabOf((await pageLoad()).slotsStreamUrl("a"));
      expect(sessionStorage.getItem(KEY)).toBeNull();
      expect(tabOf((await pageLoad()).slotsStreamUrl("a"))).not.toBe(id);
    });

    it("bfcache: pageshow (persisted) gỡ khoá để tab nhân đôi sau đó không lấy lại mã", async () => {
      const page = await pageLoad();
      const id = tabOf(page.slotsStreamUrl("a"));
      window.dispatchEvent(new Event("pagehide"));
      const show = new Event("pageshow") as PageTransitionEvent;
      Object.defineProperty(show, "persisted", { value: true });
      window.dispatchEvent(show);
      expect(sessionStorage.getItem(KEY)).toBeNull();
      expect(tabOf(page.slotsStreamUrl("a"))).toBe(id);
    });

    it("storage ném lỗi vẫn chạy bằng bộ nhớ", async () => {
      const boom = () => {
        throw new Error("blocked");
      };
      vi.spyOn(Storage.prototype, "getItem").mockImplementation(boom);
      vi.spyOn(Storage.prototype, "setItem").mockImplementation(boom);
      vi.spyOn(Storage.prototype, "removeItem").mockImplementation(boom);
      const page = await pageLoad();
      const id = tabOf(page.slotsStreamUrl("a"));
      expect(id).toMatch(new RegExp(`^${UUID_V4}$`));
      expect(() => window.dispatchEvent(new Event("pagehide"))).not.toThrow();
      expect(tabOf(page.slotsStreamUrl("b"))).toBe(id);
      vi.restoreAllMocks();
    });
  });

  it("TC-I12: hai nơi đăng ký cùng slug chỉ 1 EventSource; huỷ đăng ký cuối thì đóng", () => {
    const first = listen();
    const second = listen();
    expect(FakeEventSource.instances).toHaveLength(1);
    expect(openStreamCount()).toBe(1);
    first.off();
    expect(FakeEventSource.latest().closed).toBe(false);
    second.off();
    expect(FakeEventSource.latest().closed).toBe(true);
    expect(openStreamCount()).toBe(0);
  });

  it("slug khác nhau thì luồng khác nhau (mỗi trang chỉ nghe một slug tại một thời điểm)", () => {
    listen("a").off();
    listen("b").off();
    expect(FakeEventSource.instances.map((es) => es.url.split("?")[0])).toEqual([
      "/api/venues/a/availability/stream",
      "/api/venues/b/availability/stream",
    ]);
  });

  it("cảnh báo khi dev nếu hai cụm được nghe cùng lúc (server dedupe theo IP + tab)", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const a = listen("a");
    expect(warn).not.toHaveBeenCalled();
    const b = listen("b");
    expect(warn).toHaveBeenCalledTimes(1);
    a.off();
    b.off();
    warn.mockRestore();
  });
  it("`ready` → mode live; `slots` được phân tích và chuyển đi", () => {
    const { events, off } = listen();
    expect(events).toEqual([{ type: "mode", mode: "pending" }]);
    const es = FakeEventSource.latest();
    es.open();
    es.emit("ready");
    es.emit("slots", { scope: "dates", dates: ["2026-12-12"] });
    es.emit("slots", { scope: "venue" });
    expect(events.slice(1)).toEqual([
      { type: "mode", mode: "live" },
      { type: "ready" },
      { type: "slots", scope: "dates", dates: ["2026-12-12"] },
      { type: "slots", scope: "venue" },
    ]);
    off();
  });

  it("dữ liệu lạ coi như cấu hình cụm đổi, không hiển thị", () => {
    for (const raw of [
      "",
      "không phải json",
      "[]",
      '{"scope":"x"}',
      '{"scope":"dates"}',
      '{"scope":"dates","dates":[1]}',
      '{"scope":"dates","dates":["12/12"]}',
    ]) {
      expect(parseSlotsData(raw)).toEqual({ type: "slots", scope: "venue" });
    }
    expect(parseSlotsData('{"scope":"dates","dates":[]}')).toEqual({
      type: "slots",
      scope: "dates",
      dates: [],
    });
  });

  it("TC-I07: nhận `rotate` rồi nối lại sau 2 giây + ngẫu nhiên 0–3 giây, mode vẫn live", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.999);
    const { events, off } = listen();
    const es = FakeEventSource.latest();
    es.open();
    es.emit("ready");
    es.emit("rotate");
    expect(es.closed).toBe(true);
    vi.advanceTimersByTime(4996);
    expect(FakeEventSource.instances).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(FakeEventSource.instances).toHaveLength(2);
    expect(events.filter((e) => e.type === "mode").at(-1)).toEqual({ type: "mode", mode: "live" });
    // Khoảng xoay thường không chạm ngưỡng 10 giây
    FakeEventSource.latest().open();
    FakeEventSource.latest().emit("ready");
    vi.advanceTimersByTime(READY_TIMEOUT_MS * 3);
    expect(events.some((e) => e.type === "mode" && e.mode === "poll")).toBe(false);
    off();
    vi.restoreAllMocks();
  });

  it("TC-I08: bị máy chủ từ chối (CLOSED) → poll ngay; thử mở lại mỗi 60 giây (không 30)", () => {
    const { events, off } = listen();
    FakeEventSource.latest().fail(2);
    expect(events.at(-1)).toEqual({ type: "mode", mode: "poll" });
    vi.advanceTimersByTime(30_000);
    expect(FakeEventSource.instances).toHaveLength(1);
    vi.advanceTimersByTime(30_000 + 3000);
    expect(FakeEventSource.instances).toHaveLength(2);
    // Nối được: về live
    FakeEventSource.latest().open();
    FakeEventSource.latest().emit("ready");
    expect(events.at(-2)).toEqual({ type: "mode", mode: "live" });
    off();
  });

  it("không `ready` trong 10 giây → poll; `ready` đến sau đó → live lại", () => {
    const { events, off } = listen();
    vi.advanceTimersByTime(READY_TIMEOUT_MS - 1);
    expect(events).toEqual([{ type: "mode", mode: "pending" }]);
    vi.advanceTimersByTime(1);
    expect(events.at(-1)).toEqual({ type: "mode", mode: "poll" });
    FakeEventSource.latest().open();
    FakeEventSource.latest().emit("ready");
    expect(events.filter((e) => e.type === "mode").at(-1)).toEqual({ type: "mode", mode: "live" });
    off();
  });

  it("lỗi mạng khi đang live quá 10 giây → poll", () => {
    const { events, off } = listen();
    const es = FakeEventSource.latest();
    es.open();
    es.emit("ready");
    es.fail(0);
    vi.advanceTimersByTime(READY_TIMEOUT_MS);
    expect(events.at(-1)).toEqual({ type: "mode", mode: "poll" });
    off();
  });

  it("không có EventSource: vào poll ngay, không ném", () => {
    vi.stubGlobal("EventSource", undefined);
    const { events, off } = listen("x");
    expect(events).toEqual([{ type: "mode", mode: "poll" }]);
    expect(() => off()).not.toThrow();
  });

  it("TC-I21: rời trang (huỷ đăng ký) thì luồng đóng và không còn timer", () => {
    const { off } = listen();
    FakeEventSource.latest().fail(0);
    off();
    vi.advanceTimersByTime(300_000);
    expect(FakeEventSource.instances).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  });
});
