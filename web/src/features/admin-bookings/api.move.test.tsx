// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { moveOptionsKey, useMoveBooking, useMoveOptions, useUndoMove } from "./api";
import { moveOptionsResponse, moveResponse } from "./fixtures";

// admin-calendar-dnd TC-136 (AC-01.2, AC-01.5, AC-01.8): hook dời đơn → invalidate đúng nhánh;
// useMoveOptions luôn lấy mới (staleTime 0). Giả `fetch` như api.test.tsx.

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const fetchMock = vi.fn<typeof fetch>();
let client: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const VARIABLES = {
  id: 123,
  courtId: 6,
  startAt: "2026-11-29T11:00:00.000Z",
  expectedPrice: "495000",
  expected: { courtId: 5, startAt: "2026-11-28T11:00:00.000Z", status: "CONFIRMED" as const },
};

const invalidatedAdminBookings = (spy: { mock: { calls: ReadonlyArray<readonly unknown[]> } }) =>
  spy.mock.calls.some(
    ([f]) =>
      JSON.stringify((f as { queryKey?: unknown } | undefined)?.queryKey) === '["admin-bookings"]',
  );

describe("TC-136 useMoveBooking", () => {
  it("gửi đúng đường dẫn, body (không có id) và invalidate khi 200", async () => {
    fetchMock.mockResolvedValue(json(200, moveResponse()));
    const spy = vi.spyOn(client, "invalidateQueries");
    const { result } = renderHook(() => useMoveBooking(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync(VARIABLES);
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/admin/bookings/123/move");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({
      courtId: 6,
      startAt: "2026-11-29T11:00:00.000Z",
      expectedPrice: "495000",
      expected: VARIABLES.expected,
    });
    expect(invalidatedAdminBookings(spy)).toBe(true);
  });

  it.each([
    [409, "BOOKING_CHANGED", true],
    [409, "BOOKING_CONFLICT", true],
    [422, "BOOKING_NOT_MOVABLE", true],
    [409, "PRICE_CHANGED", false],
    [422, "PAST_TIME", false],
    [503, "SERVER_BUSY", false],
    [500, "INTERNAL_ERROR", false],
  ])("%i %s → invalidate: %s", async (status, code, invalidates) => {
    fetchMock.mockResolvedValue(json(status, { error: { code, message: "x" } }));
    const spy = vi.spyOn(client, "invalidateQueries");
    const { result } = renderHook(() => useMoveBooking(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync(VARIABLES).catch(() => undefined);
    });
    expect(invalidatedAdminBookings(spy)).toBe(invalidates);
  });
});

describe("TC-136 useUndoMove", () => {
  it("gửi { moveId } tới /move/undo; 200 invalidate, 500 thì không", async () => {
    fetchMock.mockResolvedValueOnce(json(200, { data: { booking: {} }, meta: {} }));
    const spy = vi.spyOn(client, "invalidateQueries");
    const { result } = renderHook(() => useUndoMove(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({ id: 123, moveId: 77 });
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/admin/bookings/123/move/undo");
    expect(JSON.parse(String(init?.body))).toEqual({ moveId: 77 });
    expect(invalidatedAdminBookings(spy)).toBe(true);

    spy.mockClear();
    fetchMock.mockResolvedValueOnce(json(500, { error: { code: "INTERNAL_ERROR", message: "x" } }));
    await act(async () => {
      await result.current.mutateAsync({ id: 123, moveId: 77 }).catch(() => undefined);
    });
    expect(invalidatedAdminBookings(spy)).toBe(false);
  });
});

describe("TC-136 useMoveOptions", () => {
  it("key, đường dẫn kèm date (+ courtId), staleTime 0", async () => {
    fetchMock.mockResolvedValue(json(200, moveOptionsResponse()));
    expect(moveOptionsKey(123, "2026-11-29")).toEqual([
      "admin-bookings",
      "move-options",
      123,
      "2026-11-29",
      null,
    ]);
    const { result } = renderHook(() => useMoveOptions(123, "2026-11-29", 6), { wrapper });
    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      "/api/admin/bookings/123/move-options?date=2026-11-29&courtId=6",
    );
    const query = client.getQueryCache().find({ queryKey: moveOptionsKey(123, "2026-11-29", 6) });
    expect(query?.isStale()).toBe(true); // staleTime 0: mở lại là lấy mới
  });

  it("thiếu id hoặc date → không gọi API", () => {
    renderHook(() => useMoveOptions(null, "2026-11-29"), { wrapper });
    renderHook(() => useMoveOptions(123, null), { wrapper });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
