// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeEventSource, setVisibility } from "@/test/fake-event-source";
import { useAvailability } from "./api";
import { apiErrorResponse, jsonResponse, makeAvailability } from "./availability-fixtures";
import { IDLE_FALLBACK_MS, POLL_INTERVAL_MS, useSlotsRealtime } from "./use-slots-realtime";
import { READY_TIMEOUT_MS } from "./slots-stream";
import type { SlotsChange } from "./slots-stream";

// realtime-slots TC-I13..I22: hook làm mới ngầm (mode, điều kiện mở, poll, 429, chỉ ngày đang xem).

const fetchMock = vi.fn<typeof fetch>();
const gridCalls = () =>
  fetchMock.mock.calls.filter(([input]) => String(input).includes("/availability?date="));

type Props = {
  date?: string;
  inView?: boolean;
  enabled?: boolean;
  loadedOverride?: boolean;
  onSlots?: (change: SlotsChange) => void;
  onReady?: () => void;
};

function Harness({ date = "2026-12-12", inView, enabled, loadedOverride, ...rest }: Props) {
  const query = useAvailability("a", date);
  const { mode } = useSlotsRealtime({
    slug: "a",
    date,
    loaded: loadedOverride ?? (query.isSuccess && !query.isPlaceholderData),
    inView,
    enabled,
    ...rest,
  });
  return <span data-testid="mode">{mode}</span>;
}

let client: QueryClient;
function mount(props: Props = {}) {
  const ui = (p: Props) => (
    <QueryClientProvider client={client}>
      <Harness {...p} />
    </QueryClientProvider>
  );
  const view = render(ui(props));
  return { ...view, update: (p: Props) => view.rerender(ui(p)) };
}
const mode = () => screen.getByTestId("mode").textContent;
/** Chờ mọi promise (fetch giả, import() của mã luồng) và timer ngắn. */
const settle = (ms = 0) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const open = async () => {
  await settle(IDLE_FALLBACK_MS);
  const es = FakeEventSource.latest();
  es.open();
  act(() => es.emit("ready"));
  await settle(0);
  return es;
};

// Nạp sẵn mã luồng (hook nạp bằng import()): lần đầu cần thời gian thật, không phải thời gian giả
beforeAll(async () => {
  await import("./slots-stream");
});

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"],
  });
  vi.setSystemTime(new Date("2026-12-10T02:00:00.000Z"));
  FakeEventSource.reset();
  vi.stubGlobal("EventSource", FakeEventSource);
  setVisibility("visible");
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (input) => {
    const date = new URL(String(input), "http://web.test").searchParams.get("date") ?? "";
    return jsonResponse(200, { data: makeAvailability(date) });
  });
  vi.stubGlobal("fetch", fetchMock);
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("realtime-slots useSlotsRealtime", () => {
  it("TC-I19: chỉ mở luồng khi lưới đã tải + đã vào khung nhìn + trang rảnh", async () => {
    // (a) lưới chưa tải xong
    const view = mount({ loadedOverride: false, inView: true });
    await settle(10_000);
    expect(FakeEventSource.instances).toHaveLength(0);
    // (b) đã tải nhưng chưa vào khung nhìn
    view.update({ loadedOverride: true, inView: false });
    await settle(10_000);
    expect(FakeEventSource.instances).toHaveLength(0);
    // (c) đủ điều kiện nhưng chưa rảnh: chờ dự phòng 1,5 giây (Safari không có requestIdleCallback)
    view.update({ loadedOverride: true, inView: true });
    await settle(IDLE_FALLBACK_MS - 1);
    expect(FakeEventSource.instances).toHaveLength(0);
    // (d) rảnh → mở đúng một luồng
    await settle(1);
    expect(FakeEventSource.instances).toHaveLength(1);
    expect(FakeEventSource.latest().url).toMatch(
      /^\/api\/venues\/a\/availability\/stream\?tab=[0-9a-f-]{36}$/,
    );
  });

  it("TC-I19: có requestIdleCallback thì dùng với timeout 3 giây", async () => {
    const idle = vi.fn<(cb: () => void, options?: { timeout: number }) => number>(() => 1);
    vi.stubGlobal("requestIdleCallback", idle);
    vi.stubGlobal("cancelIdleCallback", vi.fn());
    mount();
    await settle(0);
    expect(idle).toHaveBeenCalledTimes(1);
    expect(idle.mock.calls[0][1]).toEqual({ timeout: 3000 });
    expect(FakeEventSource.instances).toHaveLength(0);
    act(() => idle.mock.calls[0][0]());
    await settle(0);
    expect(FakeEventSource.instances).toHaveLength(1);
  });

  it("TC-I20: ở /booking/new bỏ điều kiện khung nhìn (mặc định inView = true)", async () => {
    mount();
    await settle(IDLE_FALLBACK_MS);
    expect(FakeEventSource.instances).toHaveLength(1);
  });

  it("`enabled = false` (màn thành công) đóng luồng", async () => {
    const view = mount();
    await open();
    view.update({ enabled: false });
    await settle(0);
    expect(FakeEventSource.latest().closed).toBe(true);
    expect(mode()).toBe("pending");
  });

  it("TC-I14: `ready` → live và làm mới ngầm một lần", async () => {
    mount();
    await settle(0);
    expect(gridCalls()).toHaveLength(1);
    await open();
    expect(mode()).toBe("live");
    expect(gridCalls()).toHaveLength(2);
  });

  it("TC-I13: không `ready` sau 10 giây → poll; làm mới mỗi 60 giây khi tab đang hiện", async () => {
    mount();
    await settle(IDLE_FALLBACK_MS);
    expect(mode()).toBe("pending");
    await settle(READY_TIMEOUT_MS);
    expect(mode()).toBe("poll");
    const before = gridCalls().length;
    await settle(POLL_INTERVAL_MS - 1);
    expect(gridCalls()).toHaveLength(before);
    await settle(1);
    expect(gridCalls()).toHaveLength(before + 1);
    // Tab ẩn: không làm mới
    setVisibility("hidden");
    await settle(POLL_INTERVAL_MS * 3);
    expect(gridCalls()).toHaveLength(before + 1);
  });

  it("TC-I14: đang poll mà `ready` đến → live, tắt nhịp 60 giây, làm mới ngầm một lần", async () => {
    mount();
    await settle(IDLE_FALLBACK_MS);
    await settle(READY_TIMEOUT_MS);
    expect(mode()).toBe("poll");
    const es = FakeEventSource.latest();
    es.open();
    const before = gridCalls().length;
    act(() => es.emit("ready"));
    await settle(0);
    expect(mode()).toBe("live");
    expect(gridCalls()).toHaveLength(before + 1);
    await settle(POLL_INTERVAL_MS * 3);
    expect(gridCalls()).toHaveLength(before + 1);
  });

  it("TC-I15: không có EventSource → poll ngay, không ném, không mở gì", async () => {
    vi.stubGlobal("EventSource", undefined);
    mount();
    await settle(0);
    expect(mode()).toBe("poll");
    const before = gridCalls().length;
    await settle(POLL_INTERVAL_MS);
    expect(gridCalls()).toHaveLength(before + 1);
  });

  it("TC-I16 / BR-05: API lưới trả 429 → giữ lưới cũ, luồng vẫn mở, mọi lần làm mới sau ≥ 60 giây", async () => {
    mount();
    const es = await open();
    const rateLimited = vi.fn(async () => apiErrorResponse(429, "TOO_MANY_REQUESTS"));
    fetchMock.mockImplementation(rateLimited);
    // Sự kiện → làm mới → 429
    act(() => es.emit("slots", { scope: "dates", dates: ["2026-12-12"] }));
    await settle(1000);
    expect(rateLimited).toHaveBeenCalledTimes(1);
    expect(es.closed).toBe(false);
    expect(mode()).toBe("live");
    // Giữ lưới cũ (dữ liệu còn trong cache, không lỗi hiển thị)
    expect(client.getQueryData(["public", "availability", "a", "2026-12-12"])).toBeDefined();
    // Trong 60 giây: sự kiện và `ready` đều không tải
    act(() => es.emit("slots", { scope: "venue" }));
    await settle(30_000);
    expect(rateLimited).toHaveBeenCalledTimes(1);
    // Sau 60 giây kể từ lần 429: tải lại
    await settle(32_000); // 60 giây kể từ lần 429 + jitter ≤ 1 giây
    expect(rateLimited.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it("TC-I17: chỉ tải khi `dates` có ngày đang xem hoặc `venue`", async () => {
    const onSlots = vi.fn();
    mount({ onSlots });
    const es = await open();
    const base = gridCalls().length;

    act(() => es.emit("slots", { scope: "dates", dates: ["2026-12-13"] }));
    await settle(15_000);
    expect(gridCalls()).toHaveLength(base);

    act(() => es.emit("slots", { scope: "dates", dates: ["2026-12-12", "2026-12-13"] }));
    await settle(1000);
    expect(gridCalls()).toHaveLength(base + 1);

    act(() => es.emit("slots", { scope: "venue" }));
    await settle(12_000);
    expect(gridCalls()).toHaveLength(base + 2);
    // Mọi khung đều báo cho nơi nghe (trang đặt sân dùng)
    expect(onSlots).toHaveBeenCalledTimes(3);
  });

  it("TC-I18: đổi sang ngày khác thì tự tải (staleTime 0); không mở luồng mới", async () => {
    const view = mount();
    await open();
    expect(FakeEventSource.instances).toHaveLength(1);
    const before = gridCalls().length;
    view.update({ date: "2026-12-13" });
    await settle(0);
    expect(gridCalls().length).toBeGreaterThan(before);
    expect(String(gridCalls().at(-1)?.[0])).toContain("date=2026-12-13");
    expect(FakeEventSource.instances).toHaveLength(1);
    expect(FakeEventSource.latest().closed).toBe(false);
  });

  it("TC-I22: làm mới bằng refetchQueries { type: active }, giữ cancelRefetch mặc định", async () => {
    const spy = vi.spyOn(client, "refetchQueries");
    mount();
    const es = await open();
    act(() => es.emit("slots", { scope: "venue" }));
    await settle(1000);
    expect(spy).toHaveBeenCalled();
    for (const [filters, options] of spy.mock.calls) {
      expect(filters).toMatchObject({ type: "active" });
      expect(options?.cancelRefetch).not.toBe(false);
    }
  });

  it("`ready` gọi onReady (trang đặt sân tải lại xem trước)", async () => {
    const onReady = vi.fn();
    mount({ onReady });
    await open();
    expect(onReady).toHaveBeenCalledTimes(1);
  });
});
