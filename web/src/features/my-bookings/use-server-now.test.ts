// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SERVER_NOW_TICK_MS, useServerNow } from "./use-server-now";

// my-account TC-127 (phần unit của AC-03.5): "bây giờ" theo đồng hồ máy chủ, tự chạy mỗi 30 giây,
// trình duyệt lệch giờ không làm nút "Huỷ đơn" ẩn sớm / hiện lâu.

const SERVER = "2026-11-13T11:00:00.000Z"; // 18:00 VN
const serverMs = Date.parse(SERVER);

describe("my-account TC-127 useServerNow", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("chưa có dữ liệu / serverTime hỏng / receivedAt = 0 → null", () => {
    vi.setSystemTime(serverMs);
    expect(renderHook(() => useServerNow(undefined, Date.now())).result.current).toBeNull();
    expect(renderHook(() => useServerNow("abc", Date.now())).result.current).toBeNull();
    expect(renderHook(() => useServerNow(SERVER, 0)).result.current).toBeNull();
  });

  it("trình duyệt nhanh hơn máy chủ 2 giờ: kết quả vẫn theo giờ máy chủ", () => {
    const browserAhead = serverMs + 2 * 3_600_000;
    vi.setSystemTime(browserAhead);
    const { result } = renderHook(() => useServerNow(SERVER, browserAhead));
    expect(result.current).toBe(serverMs);
  });

  it("trình duyệt chậm hơn máy chủ 2 giờ: kết quả vẫn theo giờ máy chủ", () => {
    const browserBehind = serverMs - 2 * 3_600_000;
    vi.setSystemTime(browserBehind);
    const { result } = renderHook(() => useServerNow(SERVER, browserBehind));
    expect(result.current).toBe(serverMs);
  });

  it("đồng hồ tự chạy theo nhịp 30 giây (không cần tải lại dữ liệu)", () => {
    const browserAhead = serverMs + 2 * 3_600_000;
    vi.setSystemTime(browserAhead);
    const { result } = renderHook(() => useServerNow(SERVER, browserAhead));
    act(() => {
      vi.advanceTimersByTime(SERVER_NOW_TICK_MS);
    });
    expect(result.current).toBe(serverMs + SERVER_NOW_TICK_MS);
    act(() => {
      vi.advanceTimersByTime(3 * SERVER_NOW_TICK_MS);
    });
    expect(result.current).toBe(serverMs + 4 * SERVER_NOW_TICK_MS);
    expect(SERVER_NOW_TICK_MS).toBeLessThanOrEqual(30_000);
  });

  it("dữ liệu mới về giữa hai nhịp: lấy mốc nhận dữ liệu (không lùi về tick cũ)", () => {
    vi.setSystemTime(serverMs);
    const { result, rerender } = renderHook(
      ({ st, at }: { st: string; at: number }) => useServerNow(st, at),
      { initialProps: { st: SERVER, at: serverMs } },
    );
    // 10 giây sau (chưa tới nhịp) có dữ liệu mới, serverTime = +10 s
    vi.setSystemTime(serverMs + 10_000);
    rerender({ st: new Date(serverMs + 10_000).toISOString(), at: serverMs + 10_000 });
    expect(result.current).toBe(serverMs + 10_000);
  });
});
