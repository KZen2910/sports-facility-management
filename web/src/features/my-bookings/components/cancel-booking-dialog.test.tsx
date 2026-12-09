// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConfirmDialog } from "@/components/feedback/confirm-dialog";
import type { MyBooking } from "../types";
import { CancelBookingDialog } from "./cancel-booking-dialog";

// my-account TC-116 (bắt buộc, AC-03.7): bấm 2 lần chỉ gửi 1 request; đang gửi khoá nút + "Đang huỷ…"
// + Esc không đóng; lỗi mạng giữ hộp mở; Esc khi chưa gửi = "Giữ lại"; ConfirmDialog chỗ cũ vẫn "Huỷ".

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
const toastSuccess = vi.fn();
const toastError = vi.fn();
vi.mock("sonner", () => ({
  toast: { success: (m: string) => toastSuccess(m), error: (m: string) => toastError(m) },
}));

const UNDO = { eventId: 77, undoUntil: "2026-11-12T10:00:15.000Z" };

const booking: MyBooking = {
  id: 123,
  startAt: "2026-11-14T11:00:00.000Z",
  endAt: "2026-11-14T12:00:00.000Z",
  totalPrice: "300000",
  status: "CONFIRMED",
  cancelledAt: null,
  cancelledBy: null,
  cancelReason: null,
  cancellable: true,
  cancelDeadline: "2026-11-13T11:00:00.000Z",
  court: { id: 5, name: "Sân 1", sport: { id: 2, name: "Pickleball" } },
  venue: { id: 1, slug: "sao-mai", name: "CLB Pickleball Sao Mai", address: "x", isActive: true },
  recurring: null,
};

function Harness() {
  const [open, setOpen] = useState(true);
  return (
    <>
      <p data-testid="state">{open ? "open" : "closed"}</p>
      <CancelBookingDialog booking={booking} open={open} onOpenChange={setOpen} />
    </>
  );
}

function setup() {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <Harness />
    </QueryClientProvider>,
  );
}

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  push.mockReset();
  toastSuccess.mockReset();
  toastError.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const jsonResponse = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

describe("CancelBookingDialog", () => {
  it("chữ chốt Q-QA-04: tiêu đề, nội dung, 2 nút", () => {
    setup();
    expect(screen.getByRole("alertdialog", { name: "Huỷ đơn #000123?" })).toBeTruthy();
    expect(
      screen.getByText("Sân 1, CLB Pickleball Sao Mai, 18:00 – 19:00 Thứ Bảy 14/11/2026"),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Huỷ đơn" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Giữ lại" })).toBeTruthy();
  });

  it("click 2 lần đồng bộ → fetch đúng 1 lần; đang gửi khoá nút, Đang huỷ…, Esc không đóng", async () => {
    fetchMock.mockImplementation(() => new Promise<Response>(() => {}));
    setup();
    const button = screen.getByRole("button", { name: "Huỷ đơn" });
    act(() => {
      fireEvent.click(button);
      fireEvent.click(button);
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "Đang huỷ…" })).toBeTruthy());
    const busy = screen.getByRole("button", { name: "Đang huỷ…" });
    expect(busy).toHaveProperty("disabled", true);
    fireEvent.click(busy);
    fireEvent.keyDown(busy, { key: "Enter" });
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/me/bookings/123/cancel");
    expect(screen.getByTestId("state").textContent).toBe("open");
  });

  it("lỗi mạng: hộp vẫn mở, câu Không huỷ được đơn", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Huỷ đơn" }));
    await waitFor(() =>
      expect(screen.getByText("Không huỷ được đơn, vui lòng thử lại")).toBeTruthy(),
    );
    expect(screen.getByTestId("state").textContent).toBe("open");
    expect(screen.getByRole("button", { name: "Huỷ đơn" })).toHaveProperty("disabled", false);
  });

  it("409 BOOKING_ALREADY_CANCELLED: đóng hộp, toast lỗi", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(409, { error: { code: "BOOKING_ALREADY_CANCELLED", message: "x" } }),
    );
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Huỷ đơn" }));
    await waitFor(() => expect(screen.getByTestId("state").textContent).toBe("closed"));
    expect(toastError).toHaveBeenCalledWith("Đơn này đã được huỷ trước đó");
  });

  it("401: chuyển /login?next=", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(401, { error: { code: "SESSION_EXPIRED", message: "x" } }),
    );
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Huỷ đơn" }));
    await waitFor(() => expect(push).toHaveBeenCalledTimes(1));
    expect(push.mock.calls[0]?.[0]).toMatch(/^\/login\?next=/);
  });

  it("200: đóng hộp, toast Đã huỷ đơn #000123", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(200, {
        data: { ...booking, status: "CANCELLED", cancellable: false, undo: UNDO },
        meta: { serverTime: "2026-11-12T10:00:00.000Z" },
      }),
    );
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Huỷ đơn" }));
    await waitFor(() => expect(screen.getByTestId("state").textContent).toBe("closed"));
    expect(toastSuccess).toHaveBeenCalledWith("Đã huỷ đơn #000123");
  });

  it("Esc khi chưa gửi = Giữ lại: đóng, không gọi API", () => {
    setup();
    fireEvent.keyDown(screen.getByRole("alertdialog"), { key: "Escape" });
    expect(screen.getByTestId("state").textContent).toBe("closed");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("bấm Giữ lại: đóng, không gọi API", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Giữ lại" }));
    expect(screen.getByTestId("state").textContent).toBe("closed");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("ConfirmDialog ở chỗ cũ (không truyền cancelLabel)", () => {
  it('nút đóng vẫn là "Huỷ"', () => {
    render(
      <ConfirmDialog
        open
        onOpenChange={() => {}}
        title="Ngừng hoạt động?"
        description="x"
        confirmLabel="Ngừng"
        onConfirm={() => {}}
      />,
    );
    expect(screen.getByRole("button", { name: "Huỷ" })).toBeTruthy();
  });
});
