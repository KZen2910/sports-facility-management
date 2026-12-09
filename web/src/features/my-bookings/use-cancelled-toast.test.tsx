// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { myBookingsKey } from "./api";
import type { MyBooking, MyBookingsResponse } from "./types";
import { useCancelledToast } from "./use-cancelled-toast";

// ux-power T-7: đóng hộp xác nhận (component chứa hook bị gỡ) rồi MỚI bấm "Hoàn tác" trên toast: mutation
// vẫn chạy đúng (đúng eventId, một request), thẻ được ghi vào cache và toast kết quả vẫn hiện.

const sonner = vi.hoisted(() => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), dismiss: vi.fn() },
}));
vi.mock("sonner", () => sonner);

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const SERVER_TIME = "2026-11-12T03:00:00.000Z";
const card = (status: MyBooking["status"]): MyBooking => ({
  id: 123,
  startAt: "2026-11-20T11:00:00.000Z",
  endAt: "2026-11-20T12:00:00.000Z",
  totalPrice: "300000",
  status,
  cancelledAt: null,
  cancelledBy: null,
  cancelReason: null,
  cancellable: true,
  cancelDeadline: "2026-11-19T11:00:00.000Z",
  court: { id: 5, name: "Sân 1", sport: { id: 2, name: "Pickleball" } },
  venue: { id: 1, slug: "sao-mai", name: "CLB Sao Mai", address: "1 A", isActive: true },
  recurring: null,
});
const page = (tab: "upcoming" | "cancelled", data: MyBooking[]): MyBookingsResponse => ({
  data,
  meta: { tab, page: 1, pageSize: 10, total: data.length, totalPages: 1, serverTime: SERVER_TIME },
});

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  [fetchMock, ...Object.values(sonner.toast)].forEach((f) => f.mockReset());
  sonner.toast.success.mockReturnValue("toast-1");
  fetchMock.mockImplementation(async (input, init) =>
    init?.method === "POST"
      ? json(200, { data: card("CONFIRMED"), meta: { serverTime: SERVER_TIME } })
      : json(200, page("upcoming", [])),
  );
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("T-7 bấm Hoàn tác sau khi hộp / bảng đã đóng", () => {
  it("component chứa hook đã gỡ: vẫn POST đúng eventId một lần, ghi thẻ vào cache, toast kết quả", async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    client.setQueryData(myBookingsKey("upcoming", 1), page("upcoming", []));
    client.setQueryData(myBookingsKey("cancelled", 1), page("cancelled", [card("CANCELLED")]));
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );

    const { result, unmount } = renderHook(() => useCancelledToast(), { wrapper });
    result.current(
      {
        data: {
          ...card("CANCELLED"),
          undo: { eventId: 77, undoUntil: "2026-11-12T03:00:15.000Z" },
        },
        meta: { serverTime: SERVER_TIME },
      },
      card("CONFIRMED"),
    );
    const options = sonner.toast.success.mock.calls[0][1] as {
      action: { onClick: (e: { preventDefault: () => void }) => void };
    };

    unmount(); // hộp xác nhận đã đóng, hook không còn được render
    options.action.onClick({ preventDefault: () => {} });

    await waitFor(() =>
      expect(sonner.toast.success).toHaveBeenCalledWith("Đã hoàn tác huỷ đơn #000123"),
    );
    const posts = fetchMock.mock.calls.filter(([, init]) => init?.method === "POST");
    expect(posts).toHaveLength(1);
    expect(String(posts[0][0])).toBe("/api/me/bookings/123/cancel/undo");
    expect(JSON.parse(String(posts[0][1]?.body))).toEqual({ eventId: 77 });
    // Thẻ đã vào tab "Sắp tới" (ghi cache đồng bộ), tab "Đã huỷ" không còn
    const upcoming = client.getQueryData<MyBookingsResponse>(myBookingsKey("upcoming", 1));
    expect(upcoming?.data.map((b) => b.id)).toEqual([123]);
    expect(upcoming?.meta.total).toBe(1);
    const cancelled = client.getQueryData<MyBookingsResponse>(myBookingsKey("cancelled", 1));
    expect(cancelled?.data).toEqual([]);
    expect(sonner.toast.dismiss).toHaveBeenCalledWith("toast-1");
  });
});
