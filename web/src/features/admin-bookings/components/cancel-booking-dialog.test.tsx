// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { detail } from "../fixtures";
import { CancelBookingDialog } from "./cancel-booking-dialog";
import { CancelSeriesDialog } from "./cancel-series-dialog";

// admin-bookings TC-109 (bắt buộc) – hộp huỷ đơn và huỷ chuỗi: lý do 4 / 301 ký tự, xuống dòng,
// bấm 2 lần + Enter khi đang gửi, Esc khi đang gửi, lỗi mạng giữ nội dung, 200 / 409 / 422, toast số
// buổi thực tế.

const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh }) }));
const toastSuccess = vi.fn();
const toastError = vi.fn();
vi.mock("sonner", () => ({
  toast: { success: (m: string) => toastSuccess(m), error: (m: string) => toastError(m) },
}));

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const apiError = (status: number, code: string) =>
  json(status, { error: { code, message: "server" } });

/** 200 của huỷ một đơn: chi tiết đã huỷ + `undo` (ux-power 2.3). */
const cancelOk = () =>
  json(200, {
    data: {
      ...detail({ status: "CANCELLED" }),
      undo: { eventId: 77, undoUntil: "2026-11-23T02:00:15.000Z" },
    },
    meta: { serverTime: "2026-11-23T02:00:00.000Z" },
  });

const fetchMock = vi.fn<typeof fetch>();
let client: QueryClient;

function BookingHarness() {
  const [open, setOpen] = useState(true);
  return (
    <>
      <p data-testid="state">{open ? "open" : "closed"}</p>
      <CancelBookingDialog booking={detail()} open={open} onOpenChange={setOpen} />
    </>
  );
}

function SeriesHarness() {
  const [open, setOpen] = useState(true);
  return (
    <>
      <p data-testid="state">{open ? "open" : "closed"}</p>
      <CancelSeriesDialog series={detail().recurring} open={open} onOpenChange={setOpen} />
    </>
  );
}

function setup(ui: React.ReactNode) {
  client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  vi.spyOn(client, "invalidateQueries");
  render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

const reason = () => screen.getByLabelText("Lý do huỷ") as HTMLTextAreaElement;
const confirm = () => screen.getByRole("button", { name: /Huỷ đơn|Đang huỷ…|Huỷ các buổi/ });
const state = () => screen.getByTestId("state").textContent;
const posts = () => fetchMock.mock.calls.filter(([, init]) => init?.method === "POST");

beforeEach(() => {
  [fetchMock, push, refresh, toastSuccess, toastError].forEach((f) => f.mockReset());
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("TC-109 hộp huỷ đơn", () => {
  it("nội dung: tiêu đề, sân + giờ, label, bộ đếm, gợi ý; focus mặc định 'Giữ lại'", async () => {
    setup(<BookingHarness />);
    expect(
      screen.getByRole("alertdialog", { name: "Huỷ đơn #000123 của Nguyễn Văn An?" }),
    ).toBeTruthy();
    expect(screen.getByText("Cụm ABC – Sân 1, 18:00 – 19:30 Thứ Bảy 28/11/2026")).toBeTruthy();
    expect(screen.getByText("Khách sẽ thấy lý do này trong Đơn của tôi")).toBeTruthy();
    expect(screen.getByText(/^0\/300/)).toBeTruthy();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Giữ lại" })),
    );
    fireEvent.change(reason(), { target: { value: "  abc🏸  " } });
    expect(screen.getByText(/^5\/300/)).toBeTruthy();
  });

  it.each([
    ["4 ký tự", "abcd"],
    ["301 ký tự", "a".repeat(301)],
    ["toàn khoảng trắng", "      "],
  ])("lý do %s → câu lỗi, không gửi", async (_, value) => {
    setup(<BookingHarness />);
    fireEvent.change(reason(), { target: { value } });
    fireEvent.click(confirm());
    expect(await screen.findByText("Lý do huỷ cần từ 5 đến 300 ký tự")).toBeTruthy();
    expect(posts()).toHaveLength(0);
    expect(state()).toBe("open");
  });

  it("xuống dòng gửi đi thành một dòng; 200 → toast, đóng, invalidate admin-bookings", async () => {
    fetchMock.mockResolvedValue(cancelOk());
    setup(<BookingHarness />);
    fireEvent.change(reason(), { target: { value: "Sân 1\n\nhỏng   lưới " } });
    fireEvent.click(confirm());
    await waitFor(() => expect(state()).toBe("closed"));
    const [url, init] = posts()[0];
    expect(url).toBe("/api/admin/bookings/123/cancel");
    expect(JSON.parse(String(init?.body))).toEqual({ reason: "Sân 1 hỏng lưới" });
    expect(toastSuccess).toHaveBeenCalledWith("Đã huỷ đơn #000123");
    expect(client.invalidateQueries).toHaveBeenCalledWith({ queryKey: ["admin-bookings"] });
  });

  it("bấm 2 lần + Enter khi đang gửi → đúng 1 request; 'Đang huỷ…', nút khoá; Esc không đóng", async () => {
    let resolve: (r: Response) => void = () => {};
    fetchMock.mockImplementation(() => new Promise<Response>((r) => (resolve = r)));
    setup(<BookingHarness />);
    fireEvent.change(reason(), { target: { value: "Sân 1 hỏng lưới" } });
    const button = confirm();
    fireEvent.click(button);
    fireEvent.click(button);
    fireEvent.keyDown(button, { key: "Enter" });
    await screen.findByRole("button", { name: "Đang huỷ…" });
    expect((confirm() as HTMLButtonElement).disabled).toBe(true);
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    expect(state()).toBe("open");
    await act(async () => {
      resolve(cancelOk());
    });
    await waitFor(() => expect(state()).toBe("closed"));
    expect(posts()).toHaveLength(1);
  });

  it("lỗi mạng → hộp mở, câu chung, ô lý do giữ nguyên, không invalidate", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    setup(<BookingHarness />);
    fireEvent.change(reason(), { target: { value: "Sân 1 hỏng lưới" } });
    fireEvent.click(confirm());
    expect(await screen.findByText("Không huỷ được đơn, vui lòng thử lại")).toBeTruthy();
    expect(state()).toBe("open");
    expect(reason().value).toBe("Sân 1 hỏng lưới");
    expect(client.invalidateQueries).not.toHaveBeenCalled();
  });

  it.each([
    [409, "BOOKING_ALREADY_CANCELLED", "Đơn này đã được huỷ trước đó"],
    [422, "BOOKING_NOT_CANCELLABLE", "Đơn này không thể huỷ"],
    [404, "NOT_FOUND", "Không tìm thấy đơn"],
  ])("%s %s → đóng, toast '%s', chi tiết tải lại", async (status, code, message) => {
    fetchMock.mockResolvedValue(apiError(status, code));
    setup(<BookingHarness />);
    fireEvent.change(reason(), { target: { value: "Sân 1 hỏng lưới" } });
    fireEvent.click(confirm());
    await waitFor(() => expect(toastError).toHaveBeenCalledWith(message));
    expect(state()).toBe("closed");
    expect(client.invalidateQueries).toHaveBeenCalledWith({ queryKey: ["admin-bookings"] });
  });

  it("400 details.reason → lỗi dưới ô; 401 → /login?next=; 403 → refresh", async () => {
    fetchMock.mockResolvedValueOnce(
      json(400, {
        error: {
          code: "BAD_REQUEST",
          message: "x",
          details: [{ field: "reason", message: "Lý do huỷ chứa ký tự không hợp lệ" }],
        },
      }),
    );
    setup(<BookingHarness />);
    fireEvent.change(reason(), { target: { value: "Sân 1 hỏng lưới" } });
    fireEvent.click(confirm());
    expect(await screen.findByText("Lý do huỷ chứa ký tự không hợp lệ")).toBeTruthy();

    fetchMock.mockResolvedValueOnce(apiError(401, "UNAUTHORIZED"));
    fireEvent.click(confirm());
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith(expect.stringMatching(/^\/login\?next=/)),
    );

    fetchMock.mockResolvedValueOnce(apiError(403, "FORBIDDEN"));
    fireEvent.click(confirm());
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });
});

describe("TB-1 hộp huỷ: tài khoản demo và huỷ quá nhiều lần", () => {
  it.each([
    ["booking", 403, "DEMO_ACCOUNT_READONLY", "Tài khoản demo không được huỷ đơn này"],
    [
      "booking",
      429,
      "TOO_MANY_REQUESTS",
      "Bạn huỷ đơn quá nhiều lần, vui lòng thử lại sau 15 phút",
    ],
    ["series", 403, "DEMO_ACCOUNT_READONLY", "Tài khoản demo không được huỷ đơn này"],
    ["series", 429, "TOO_MANY_REQUESTS", "Bạn huỷ đơn quá nhiều lần, vui lòng thử lại sau 15 phút"],
  ])(
    "%s %s %s → câu trong hộp, hộp mở, giữ lý do, không refresh / invalidate",
    async (target, status, code, message) => {
      fetchMock.mockResolvedValue(apiError(status as number, code));
      setup(target === "booking" ? <BookingHarness /> : <SeriesHarness />);
      fireEvent.change(reason(), { target: { value: "Sân 1 hỏng lưới" } });
      fireEvent.click(confirm());
      expect(await screen.findByText(message)).toBeTruthy();
      expect(state()).toBe("open");
      expect(reason().value).toBe("Sân 1 hỏng lưới");
      expect(refresh).not.toHaveBeenCalled();
      expect(push).not.toHaveBeenCalled();
      expect(toastError).not.toHaveBeenCalled();
      expect(client.invalidateQueries).not.toHaveBeenCalled();
    },
  );
});

describe("TC-109 hộp huỷ chuỗi", () => {
  it("tiêu đề + 'Sẽ huỷ 6 buổi (…)'; 200 cancelledCount 5 → toast số thực tế", async () => {
    fetchMock.mockResolvedValue(
      json(200, { data: { recurringId: 12, cancelledCount: 5 }, meta: {} }),
    );
    setup(<SeriesHarness />);
    expect(screen.getByRole("alertdialog", { name: "Huỷ chuỗi định kỳ #12?" })).toBeTruthy();
    expect(screen.getByText("Sẽ huỷ 6 buổi (24/11/2026 – 29/12/2026)")).toBeTruthy();
    fireEvent.change(reason(), { target: { value: "Sân bảo trì cả tháng" } });
    fireEvent.click(confirm());
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith("Đã huỷ 5 buổi của chuỗi #12"));
    expect(posts()[0][0]).toBe("/api/admin/recurring-bookings/12/cancel");
    expect(state()).toBe("closed");
  });

  it("422 NOTHING_TO_CANCEL → toast, đóng", async () => {
    fetchMock.mockResolvedValueOnce(apiError(422, "NOTHING_TO_CANCEL"));
    setup(<SeriesHarness />);
    fireEvent.change(reason(), { target: { value: "Sân bảo trì cả tháng" } });
    fireEvent.click(confirm());
    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith("Chuỗi không còn buổi nào huỷ được"),
    );
    expect(state()).toBe("closed");
  });
});
