// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { useStatusMutation } from "./use-status-mutation";
import { usePendingStatus } from "./use-pending-status";

// ux-power TC-110, TC-111 (BR-11, AC-04.5) với mutation THẬT của TanStack Query: lớp phủ chỉ tồn tại
// khi mutation còn `pending`; lỗi hoặc xong thì biến mất, không cần snapshot / rollback.

let client: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);

type Deferred = { resolve: () => void; reject: (e: Error) => void; promise: Promise<void> };
const deferred = (): Deferred => {
  let resolve!: () => void;
  let reject!: (e: Error) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { resolve, reject, promise };
};

function setup(gate: Deferred) {
  client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  return renderHook(
    () => ({
      pending: usePendingStatus(),
      cancel: useStatusMutation({
        action: "cancel",
        mutationFn: async (_: { bookingId: number }) => gate.promise,
        onApplied: () => {},
      }),
      undo: useStatusMutation({
        action: "cancel-undo",
        mutationFn: async (_: { bookingId: number; restoreStatus: "PENDING" }) => gate.promise,
        onApplied: () => {},
      }),
    }),
    { wrapper },
  );
}

afterEach(() => cleanup());

describe("usePendingStatus + useStatusMutation", () => {
  it("không có mutation → bản đồ rỗng", () => {
    const { result } = setup(deferred());
    expect(result.current.pending.size).toBe(0);
  });

  it("huỷ đang chờ → CANCELLED; xong → lớp phủ biến mất", async () => {
    const gate = deferred();
    const { result } = setup(gate);
    act(() => {
      result.current.cancel.mutate({ bookingId: 7 });
    });
    await waitFor(() => expect(result.current.pending.get(7)).toBe("CANCELLED"));
    await act(async () => {
      gate.resolve();
      await gate.promise;
    });
    await waitFor(() => expect(result.current.pending.size).toBe(0));
  });

  it("TC-110: lỗi → lớp phủ biến mất, không còn gì đè lên dữ liệu máy chủ", async () => {
    const gate = deferred();
    const { result } = setup(gate);
    act(() => {
      result.current.cancel.mutate({ bookingId: 7 });
    });
    await waitFor(() => expect(result.current.pending.get(7)).toBe("CANCELLED"));
    await act(async () => {
      gate.reject(new Error("x"));
      await gate.promise.catch(() => undefined);
    });
    await waitFor(() => expect(result.current.pending.size).toBe(0));
  });

  it("hoàn tác huỷ đang chờ → trạng thái trước khi huỷ", async () => {
    const gate = deferred();
    const { result } = setup(gate);
    act(() => {
      result.current.undo.mutate({ bookingId: 9, restoreStatus: "PENDING" });
    });
    await waitFor(() => expect(result.current.pending.get(9)).toBe("PENDING"));
    await act(async () => {
      gate.resolve();
      await gate.promise;
    });
  });

  it("TC-111: làm mới dữ liệu (invalidate) giữa chừng không làm mất lớp phủ", async () => {
    const gate = deferred();
    const { result } = setup(gate);
    act(() => {
      result.current.cancel.mutate({ bookingId: 7 });
    });
    await waitFor(() => expect(result.current.pending.get(7)).toBe("CANCELLED"));
    await act(async () => {
      await client.invalidateQueries();
    });
    expect(result.current.pending.get(7)).toBe("CANCELLED");
    await act(async () => {
      gate.resolve();
      await gate.promise;
    });
  });
});
