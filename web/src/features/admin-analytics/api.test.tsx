// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { expenseKeys } from "@/features/admin-expenses/api";
import { startSession } from "@/features/auth/hooks";
import type { CurrentUser } from "@/features/auth/types";
import { ANALYTICS_KEY, analyticsKeys, useAnalyticsSummary } from "./api";

// admin-analytics TC-1244, TC-1245 (design 4.3): query key theo từng khối, đổi tài khoản xoá khoá
const range = { from: "2026-11-01", to: "2026-11-30", venueId: 2, sportId: null };

describe("query key (TC-1244)", () => {
  it("đúng dạng design 4.3; group / compare chỉ nằm ở A2 và A5", () => {
    expect(analyticsKeys.summary(range)).toEqual([
      "admin-analytics",
      "summary",
      { from: "2026-11-01", to: "2026-11-30", venueId: 2, sportId: null },
    ]);
    expect(analyticsKeys.timeseries({ ...range, group: "week", compare: true })[2]).toEqual({
      ...range,
      group: "week",
      compare: true,
    });
    expect(analyticsKeys.customers({ ...range, group: "week" })[2]).toEqual({
      ...range,
      group: "week",
    });
    for (const key of [
      analyticsKeys.summary(range),
      analyticsKeys.breakdown(range),
      analyticsKeys.occupancy(range),
    ]) {
      expect(key[2]).not.toHaveProperty("group");
      expect(key[2]).not.toHaveProperty("compare");
    }
  });

  it("đổi độ chia chỉ đổi key của A2 và A5", () => {
    const week = { ...range, group: "week" as const, compare: true };
    const month = { ...week, group: "month" as const };
    expect(analyticsKeys.timeseries(week)).not.toEqual(analyticsKeys.timeseries(month));
    expect(analyticsKeys.summary(range)).toEqual(analyticsKeys.summary({ ...range }));
  });
});

describe("startSession xoá khoá thống kê (TC-1245)", () => {
  it("['admin-analytics'] và ['admin-expenses'] bị xoá, ['me'] được giữ (không lộ số liệu tài khoản trước)", () => {
    const client = new QueryClient();
    client.setQueryData(analyticsKeys.summary(range), { data: "secret" });
    client.setQueryData(expenseKeys.list("2026-12", null), { data: "secret" });
    client.setQueryData(["me"], { id: 1 });
    startSession(client, { id: 2, role: "ADMIN" } as unknown as CurrentUser);
    expect(client.getQueryData(analyticsKeys.summary(range))).toBeUndefined();
    expect(client.getQueryData(expenseKeys.list("2026-12", null))).toBeUndefined();
    expect(client.getQueryCache().findAll({ queryKey: ANALYTICS_KEY })).toHaveLength(0);
    expect(client.getQueryData(["me"])).toEqual({ id: 2, role: "ADMIN" });
  });
});

// TB-1 / N10: API bận (429 / 503) thử lại tối đa 2 lần có lùi thời gian; mã khác theo mặc định của client;
// không tự làm mới khi quay lại cửa sổ
describe("thử lại khi API bận (TB-1, N10)", () => {
  const json = (status: number, code: string) =>
    new Response(JSON.stringify({ error: { code, message: "x" } }), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  const setup = (client = new QueryClient({ defaultOptions: { queries: { retry: false } } })) => {
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    return renderHook(() => useAnalyticsSummary(range), { wrapper });
  };
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it.each([
    [429, "TOO_MANY_REQUESTS"],
    [503, "SERVER_BUSY"],
  ])(
    "%i %s: gọi tổng cộng 3 lần (1 + 2 lần thử lại, lùi 1 s rồi 2 s) rồi mới báo lỗi",
    async (status, code) => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const fetchMock = vi.fn<typeof fetch>(async () => json(status, code));
      vi.stubGlobal("fetch", fetchMock);
      const { result } = setup();
      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
      expect(result.current.isError).toBe(false);
      await vi.advanceTimersByTimeAsync(1000);
      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
      expect(result.current.isError).toBe(false);
      await vi.advanceTimersByTimeAsync(2000);
      await waitFor(() => expect(result.current.isError).toBe(true));
      expect(fetchMock).toHaveBeenCalledTimes(3);
    },
  );

  it("mã khác (400) không thử lại; thành công ở lần thử lại thì có dữ liệu", async () => {
    const bad = vi.fn<typeof fetch>(async () => json(400, "BAD_REQUEST"));
    vi.stubGlobal("fetch", bad);
    const first = setup();
    await waitFor(() => expect(first.result.current.isError).toBe(true));
    expect(bad).toHaveBeenCalledTimes(1);

    vi.useFakeTimers({ shouldAdvanceTime: true });
    const flaky = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json(503, "SERVER_BUSY"))
      .mockResolvedValue(
        new Response(JSON.stringify({ data: { ok: true }, meta: {} }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    vi.stubGlobal("fetch", flaky);
    const second = setup();
    await vi.advanceTimersByTimeAsync(1000);
    await waitFor(() => expect(second.result.current.data).toBeTruthy());
    expect(flaky).toHaveBeenCalledTimes(2);
  });

  it("không tự làm mới khi quay lại cửa sổ (refetchOnWindowFocus: false)", async () => {
    const ok = vi.fn<typeof fetch>(
      async () =>
        new Response(JSON.stringify({ data: { ok: true }, meta: {} }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );
    vi.stubGlobal("fetch", ok);
    const client = new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: true } } });
    const { result } = setup(client);
    await waitFor(() => expect(result.current.data).toBeTruthy());
    window.dispatchEvent(new Event("focus"));
    document.dispatchEvent(new Event("visibilitychange"));
    await new Promise((r) => setTimeout(r, 30));
    expect(ok).toHaveBeenCalledTimes(1);
  });
});
