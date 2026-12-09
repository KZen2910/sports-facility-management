// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  adminBookingKey,
  adminBookingsListKey,
  adminCalendarKey,
  useAdminBookings,
  useAdminCalendar,
  useCancelBooking,
} from "./api";
import { calendarResponse, listResponse } from "./fixtures";
import type { AdminBookingsParams } from "./search-params";

// admin-bookings TC-107: key đúng bảng 4.4; đổi trang giữ dữ liệu cũ + cờ placeholder; đổi cụm không
// giữ lịch cũ; huỷ 200 / 404 / 409 / 422 → invalidate ["admin-bookings"], 500 → không.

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

const p = (page: number): AdminBookingsParams => ({ sort: "start_asc", page, status: "PENDING" });

describe("TC-107 key", () => {
  it("đúng bảng 4.4, cùng tiền tố admin-bookings", () => {
    expect(adminBookingsListKey(p(1))).toEqual(["admin-bookings", "list", p(1)]);
    expect(adminBookingKey(5)).toEqual(["admin-bookings", "detail", 5]);
    expect(adminCalendarKey(2, "2026-11-23")).toEqual([
      "admin-bookings",
      "calendar",
      2,
      "2026-11-23",
    ]);
    expect(adminCalendarKey(2, null)).toEqual(["admin-bookings", "calendar", 2, "current"]);
  });
});

describe("TC-107 giữ dữ liệu", () => {
  it("đổi trang: giữ danh sách cũ + isPlaceholderData tới khi có trang mới", async () => {
    let release: () => void = () => {};
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("page=2")) await new Promise<void>((r) => (release = r));
      return json(200, listResponse(undefined, { page: url.includes("page=2") ? 2 : 1 }));
    });
    const { result, rerender } = renderHook(({ params }) => useAdminBookings(params), {
      wrapper,
      initialProps: { params: p(1) },
    });
    await waitFor(() => expect(result.current.data?.meta.page).toBe(1));
    rerender({ params: p(2) });
    expect(result.current.isPlaceholderData).toBe(true);
    expect(result.current.data?.meta.page).toBe(1);
    await act(async () => release());
    await waitFor(() => expect(result.current.data?.meta.page).toBe(2));
    expect(fetchMock.mock.calls.map(([u]) => String(u))).toEqual([
      "/api/admin/bookings?status=PENDING",
      "/api/admin/bookings?status=PENDING&page=2",
    ]);
  });

  it("đổi cụm: không hiện lịch cụm cũ (data undefined khi đang tải)", async () => {
    fetchMock.mockResolvedValue(json(200, calendarResponse()));
    const { result, rerender } = renderHook(
      ({ venueId }) => useAdminCalendar(venueId, "2026-11-23"),
      {
        wrapper,
        initialProps: { venueId: 2 },
      },
    );
    await waitFor(() => expect(result.current.data).toBeDefined());
    fetchMock.mockImplementation(() => new Promise(() => {}));
    rerender({ venueId: 4 });
    expect(result.current.data).toBeUndefined();
    expect(result.current.isPending).toBe(true);
  });
});

describe("TC-107 huỷ → invalidate", () => {
  it.each([
    [200, { data: {}, meta: {} }, true],
    [404, { error: { code: "NOT_FOUND", message: "x" } }, true],
    [409, { error: { code: "BOOKING_ALREADY_CANCELLED", message: "x" } }, true],
    [422, { error: { code: "BOOKING_NOT_CANCELLABLE", message: "x" } }, true],
    [500, { error: { code: "INTERNAL_ERROR", message: "x" } }, false],
  ])("%s → invalidate: %s", async (status, body, invalidates) => {
    fetchMock.mockResolvedValue(json(status, body));
    const spy = vi.spyOn(client, "invalidateQueries");
    const { result } = renderHook(() => useCancelBooking(), { wrapper });
    await act(async () => {
      await result.current
        .mutateAsync({ bookingId: 123, reason: "Sân hỏng" })
        .catch(() => undefined);
    });
    const called = spy.mock.calls.some(
      ([f]) => JSON.stringify(f?.queryKey) === '["admin-bookings"]',
    );
    expect(called).toBe(invalidates);
  });
});
