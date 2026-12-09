// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useCancelledToast } from "@/features/admin-bookings/use-cancelled-toast";
import { useCheckedInToast } from "@/features/staff-schedule/use-checked-in-toast";
import { useCancelledToast as useCustomerCancelledToast } from "@/features/my-bookings/use-cancelled-toast";
import { detail } from "@/features/admin-bookings/fixtures";
import { booking } from "@/features/staff-schedule/fixtures";

// ux-power TC-108 (BR-12): toast hoàn tác đếm theo `undoUntil − meta.serverTime`, KHÔNG theo đồng hồ
// máy. Máy lệch +10 phút so với máy chủ vẫn hiện ~15 giây; tối đa 3 toast cùng lúc do LazyToaster.

const sonner = vi.hoisted(() => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), dismiss: vi.fn() },
}));
vi.mock("sonner", () => sonner);
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

let client: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);
const SERVER_TIME = "2026-12-09T10:00:00.000Z";
const UNDO = { eventId: 77, undoUntil: "2026-12-09T10:00:15.000Z" };

type Options = { duration?: number; action?: { label: string } };
const lastOptions = (): Options => {
  const calls = sonner.toast.success.mock.calls;
  return calls[calls.length - 1][1] as Options;
};

beforeEach(() => {
  Object.values(sonner.toast).forEach((fn) => fn.mockReset());
  sonner.toast.success.mockReturnValue("toast-1");
  client = new QueryClient();
  vi.useFakeTimers();
  // Máy khách nhanh hơn máy chủ 10 phút
  vi.setSystemTime(new Date("2026-12-09T10:10:00.000Z"));
});
afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

describe("TC-108 hạn toast theo giờ máy chủ", () => {
  it("huỷ hộ (Quản lý): 15 giây dù đồng hồ máy lệch +10 phút", () => {
    const { result } = renderHook(() => useCancelledToast(), { wrapper });
    result.current(
      {
        data: { ...detail({ status: "CANCELLED" }), undo: UNDO },
        meta: { serverTime: SERVER_TIME },
      },
      "CONFIRMED",
    );
    expect(sonner.toast.success.mock.calls[0][0]).toBe("Đã huỷ đơn #000123");
    expect(lastOptions().duration).toBe(15_000);
    expect(lastOptions().action?.label).toBe("Hoàn tác");
  });

  it("khách huỷ: 15 giây", () => {
    const { result } = renderHook(() => useCustomerCancelledToast(), { wrapper });
    result.current(
      {
        data: { id: 123, status: "CANCELLED", undo: UNDO } as never,
        meta: { serverTime: SERVER_TIME },
      },
      { id: 123, status: "CONFIRMED" } as never,
    );
    expect(lastOptions().duration).toBe(15_000);
  });

  it("check-in: 15 giây, câu có tên khách", () => {
    const { result } = renderHook(() => useCheckedInToast("sao-mai"), { wrapper });
    result.current({
      data: { ...booking({ status: "CHECKED_IN" }), undo: UNDO },
      meta: { serverTime: SERVER_TIME },
    });
    expect(sonner.toast.success.mock.calls[0][0]).toBe("Đã check-in đơn #000101 – Nguyễn Văn An");
    expect(lastOptions().duration).toBe(15_000);
  });

  it("hạn đã qua (mạng chậm) → toast thường, không có nút Hoàn tác", () => {
    const { result } = renderHook(() => useCancelledToast(), { wrapper });
    result.current(
      {
        data: { ...detail({ status: "CANCELLED" }), undo: UNDO },
        meta: { serverTime: "2026-12-09T10:00:20.000Z" },
      },
      "CONFIRMED",
    );
    expect(sonner.toast.success).toHaveBeenCalledWith("Đã huỷ đơn #000123");
  });
});
