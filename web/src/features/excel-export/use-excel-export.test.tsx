// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import { EXPORT_CLIENT_TIMEOUT_MS, useExcelExport } from "./use-excel-export";
import { deferredFetch, errorResponse, xlsxResponse } from "./test-support";

// excel-export TC-L11..L13 (AC-01.3, BR-08): chống bấm đôi, huỷ khi rời trang, timeout 90 giây.

const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh, replace: vi.fn() }) }));

const FILTERS = { from: "2026-11-01", to: "2026-11-30" };

beforeEach(() => {
  push.mockReset();
  refresh.mockReset();
  Object.assign(URL, { createObjectURL: vi.fn(() => "blob:x"), revokeObjectURL: vi.fn() });
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("TC-L11 chống bấm đôi", () => {
  it("gọi start hai lần đồng bộ → fetch đúng 1 lần; xong hoặc lỗi thì bấm lại được", async () => {
    const { fetchMock, calls } = deferredFetch();
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() => useExcelExport());

    let first: Promise<unknown> = Promise.resolve();
    let second: unknown;
    await act(async () => {
      first = result.current.start(FILTERS);
      second = await result.current.start(FILTERS);
    });
    expect(second).toEqual({ kind: "busy" });
    expect(result.current.status).toBe("running");
    const third = await act(async () => result.current.start(FILTERS));
    expect(third).toEqual({ kind: "busy" });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      calls[0].resolve(xlsxResponse());
      await first;
    });
    expect(result.current.status).toBe("done");
    expect(result.current.doneAt).toBeInstanceOf(Date);

    // sau done: bấm lại được; lần này lỗi
    let again: Promise<unknown> = Promise.resolve();
    await act(async () => {
      again = result.current.start(FILTERS);
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await act(async () => {
      calls[1].resolve(errorResponse(503, "SERVER_BUSY"));
      await again;
    });
    expect(result.current.status).toBe("error");
    expect((result.current.error as ApiError).code).toBe("SERVER_BUSY");

    // sau error: bấm lại được
    await act(async () => {
      void result.current.start(FILTERS);
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});

describe("TC-L12 rời trang", () => {
  it("unmount khi đang chạy → abort, không cập nhật state, không lỗi", async () => {
    const { fetchMock } = deferredFetch();
    vi.stubGlobal("fetch", fetchMock);
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { result, unmount } = renderHook(() => useExcelExport());
    let pending: Promise<unknown> = Promise.resolve();
    await act(async () => {
      pending = result.current.start(FILTERS);
    });
    const signal = fetchMock.mock.calls[0][1]?.signal;
    expect(signal?.aborted).toBe(false);
    unmount();
    expect(signal?.aborted).toBe(true);
    // fetch thật sẽ reject AbortError khi signal bị huỷ
    const calls = fetchMock.mock.results;
    expect(calls).toHaveLength(1);
    await expect(Promise.race([pending, Promise.resolve("chưa xong")])).resolves.toBeDefined();
    expect(errors).not.toHaveBeenCalled();
  });

  it("AbortError do rời trang → kết quả 'aborted', không vào trạng thái lỗi", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((_: unknown, init?: RequestInit) => {
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () =>
            reject(new DOMException("Aborted", "AbortError")),
          );
        });
      }),
    );
    const { result, unmount } = renderHook(() => useExcelExport());
    let pending: Promise<unknown> = Promise.resolve();
    await act(async () => {
      pending = result.current.start(FILTERS);
    });
    unmount();
    await expect(pending).resolves.toEqual({ kind: "aborted" });
  });
});

describe("TC-L13 timeout 90 giây", () => {
  it("89,999 giây chưa huỷ; 90 giây huỷ → trạng thái error 'Không xuất được file'", async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      "fetch",
      vi.fn((_: unknown, init?: RequestInit) => {
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () =>
            reject(new DOMException("Aborted", "AbortError")),
          );
        });
      }),
    );
    const { result } = renderHook(() => useExcelExport());
    let pending: Promise<unknown> = Promise.resolve();
    await act(async () => {
      pending = result.current.start(FILTERS);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(EXPORT_CLIENT_TIMEOUT_MS - 1);
    });
    expect(result.current.status).toBe("running");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
      await pending;
    });
    expect(result.current.status).toBe("error");
    const { exportErrorMessage } = await import("./errors");
    expect(exportErrorMessage(result.current.error)).toBe("Không xuất được file, vui lòng thử lại");
  });
});

describe("phiên hết / mất quyền (TC-L16)", () => {
  it("401 → chuyển /login?next=<URL hiện tại kèm bộ lọc>", async () => {
    window.history.pushState(null, "", "/admin/bookings?from=2026-11-01&venueId=2");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(errorResponse(401, "SESSION_EXPIRED")));
    const { result } = renderHook(() => useExcelExport());
    await act(async () => {
      await result.current.start(FILTERS);
    });
    expect(push).toHaveBeenCalledWith(
      `/login?next=${encodeURIComponent("/admin/bookings?from=2026-11-01&venueId=2")}`,
    );
    expect(result.current.sessionIssue).toBe(true);
  });

  it("403 → router.refresh() để AreaGate báo quyền", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(errorResponse(403, "FORBIDDEN")));
    const { result } = renderHook(() => useExcelExport());
    await act(async () => {
      await result.current.start(FILTERS);
    });
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
