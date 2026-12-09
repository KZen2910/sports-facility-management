// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { moveResponse } from "./fixtures";
import { useMovedToast } from "./use-moved-toast";

// admin-calendar-dnd TC-135 (AC-03.1, AC-03.2, AC-03.3, AC-03.4): hoàn tác từ toast.

const sonner = vi.hoisted(() => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), dismiss: vi.fn() },
}));
vi.mock("sonner", () => sonner);

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const fetchMock = vi.fn<typeof fetch>();
let client: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);

type Options = { action?: { onClick: (e: { preventDefault: () => void }) => void } };

/** Hiện toast "Đã dời" rồi bấm nút "Hoàn tác" của nó. */
async function moveThenUndo() {
  const { result } = renderHook(() => useMovedToast(), { wrapper });
  result.current(moveResponse());
  const [message, options] = sonner.toast.success.mock.calls[0] as [string, Options];
  options.action?.onClick({ preventDefault: () => {} });
  return message;
}

beforeEach(() => {
  [fetchMock, ...Object.values(sonner.toast)].forEach((fn) => fn.mockReset());
  sonner.toast.success.mockReturnValue("toast-1");
  vi.stubGlobal("fetch", fetchMock);
  client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("TC-135 hoàn tác từ toast", () => {
  it("toast 'Đã dời' có nút Hoàn tác, hạn theo undoUntil − serverTime", () => {
    const { result } = renderHook(() => useMovedToast(), { wrapper });
    result.current(moveResponse());
    const [message, options] = sonner.toast.success.mock.calls[0];
    expect(message).toBe("Đã dời đơn #000123 sang Sân 2, Chủ nhật 29/11/2026 18:00 – 19:30");
    expect(options.duration).toBe(15_000);
    expect(options.action.label).toBe("Hoàn tác");
  });

  it("200: POST /move/undo đúng moveId, báo 'Đã hoàn tác dời đơn', invalidate; không có nút mới", async () => {
    fetchMock.mockResolvedValue(json(200, { data: { booking: {} }, meta: { serverTime: "x" } }));
    const invalidate = vi.spyOn(client, "invalidateQueries");
    await moveThenUndo();
    await waitFor(() => expect(sonner.toast.success).toHaveBeenCalledTimes(3)); // đã dời, đang hoàn tác, đã hoàn tác
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/admin/bookings/123/move/undo");
    expect(JSON.parse(String(init?.body))).toEqual({ moveId: 77 });
    const last = sonner.toast.success.mock.calls[2];
    expect(last[0]).toBe("Đã hoàn tác dời đơn #000123");
    expect(last[1]).toBeUndefined(); // không action: không "làm lại" (AC-03.4)
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["admin-bookings"] });
  });

  it("409 BOOKING_CONFLICT: 'Không hoàn tác được: khung giờ cũ vừa có người đặt', lịch tải lại", async () => {
    fetchMock.mockResolvedValue(json(409, { error: { code: "BOOKING_CONFLICT", message: "x" } }));
    const invalidate = vi.spyOn(client, "invalidateQueries");
    await moveThenUndo();
    await waitFor(() =>
      expect(sonner.toast.error).toHaveBeenCalledWith(
        "Không hoàn tác được: khung giờ cũ vừa có người đặt",
        expect.anything(),
      ),
    );
    expect(invalidate).toHaveBeenCalled();
  });

  it("422 UNDO_NOT_AVAILABLE: 'Không thể hoàn tác thao tác này nữa'", async () => {
    fetchMock.mockResolvedValue(json(422, { error: { code: "UNDO_NOT_AVAILABLE", message: "x" } }));
    await moveThenUndo();
    await waitFor(() =>
      expect(sonner.toast.error).toHaveBeenCalledWith(
        "Không thể hoàn tác thao tác này nữa",
        expect.anything(),
      ),
    );
  });

  it("500: câu chung, không invalidate (đơn chưa đổi gì)", async () => {
    fetchMock.mockResolvedValue(json(500, { error: { code: "INTERNAL_ERROR", message: "x" } }));
    const invalidate = vi.spyOn(client, "invalidateQueries");
    await moveThenUndo();
    await waitFor(() =>
      expect(sonner.toast.error).toHaveBeenCalledWith(
        "Không dời được đơn, vui lòng thử lại",
        expect.anything(),
      ),
    );
    expect(invalidate).not.toHaveBeenCalled();
  });
});
