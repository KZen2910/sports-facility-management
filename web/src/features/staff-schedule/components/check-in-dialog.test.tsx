// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { STAFF_VENUES_KEY, staffScheduleKey } from "../api";
import { booking, scheduleResponse } from "../fixtures";
import type { StaffScheduleResponse } from "../types";
import { CheckInDialog } from "./check-in-dialog";

// staff-schedule TC-089 phần hộp xác nhận (AC-04.1, AC-04.4, AC-05.x): câu hỏi, bấm 2 lần = 1 request,
// đang gửi không đóng được, lỗi mạng giữ hộp, 200 cập nhật cache + toast, mã lỗi đúng hành động.

const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh }) }));
const toastSuccess = vi.fn();
const toastError = vi.fn();
vi.mock("sonner", () => ({
  toast: { success: (m: string) => toastSuccess(m), error: (m: string) => toastError(m) },
}));

const SLUG = "clb-pickleball-sao-mai";
const fetchMock = vi.fn<typeof fetch>();
let client: QueryClient;
const onCloseSheet = vi.fn();

function Harness() {
  const [open, setOpen] = useState(true);
  return (
    <>
      <p data-testid="state">{open ? "open" : "closed"}</p>
      <CheckInDialog
        booking={booking()}
        courtName="Sân 1"
        slug={SLUG}
        open={open}
        onOpenChange={setOpen}
        onCloseSheet={onCloseSheet}
      />
    </>
  );
}

function setup() {
  client = new QueryClient({
    defaultOptions: { mutations: { retry: false }, queries: { retry: false } },
  });
  client.setQueryData(staffScheduleKey(SLUG), scheduleResponse());
  render(
    <QueryClientProvider client={client}>
      <Harness />
    </QueryClientProvider>,
  );
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const apiError = (status: number, code: string, details?: unknown) =>
  json(status, { error: { code, message: "x", details } });

beforeEach(() => {
  fetchMock.mockReset();
  [push, refresh, toastSuccess, toastError, onCloseSheet].forEach((f) => f.mockReset());
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const confirmButton = () => screen.getByRole("button", { name: /Check-in|Đang check-in…/ });

describe("TC-089 CheckInDialog", () => {
  it("câu hỏi AC-04.1 và 2 nút", () => {
    setup();
    expect(
      screen.getByRole("alertdialog", {
        name: "Check-in đơn #000101 – Nguyễn Văn An, Sân 1, 18:00 – 19:30?",
      }),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Check-in" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Quay lại" })).toBeTruthy();
  });

  it("bấm 2 lần đồng bộ + Enter → đúng 1 request; đang gửi 'Đang check-in…', Esc không đóng", async () => {
    fetchMock.mockImplementation(() => new Promise<Response>(() => {}));
    setup();
    const button = confirmButton();
    act(() => {
      fireEvent.click(button);
      fireEvent.click(button);
      fireEvent.keyDown(button, { key: "Enter" });
    });
    await waitFor(() => expect(screen.getByText("Đang check-in…")).toBeTruthy());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toBe("/api/staff/bookings/101/check-in");
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    expect(screen.getByTestId("state").textContent).toBe("open");
  });

  it("lỗi mạng: hộp vẫn mở, câu 'Không check-in được, vui lòng thử lại'", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    setup();
    fireEvent.click(confirmButton());
    await waitFor(() =>
      expect(screen.getByText("Không check-in được, vui lòng thử lại")).toBeTruthy(),
    );
    expect(screen.getByTestId("state").textContent).toBe("open");
  });

  it("200: toast 'Đã check-in đơn #000101', hộp đóng, cache đổi trạng thái + tóm tắt +1", async () => {
    const checked = booking({
      status: "CHECKED_IN",
      checkedInAt: "2026-11-19T10:45:00.000Z",
      checkedInBy: { name: "Nhân viên Demo" },
    });
    fetchMock.mockResolvedValueOnce(
      json(200, {
        data: { ...checked, undo: { eventId: 5, undoUntil: "2026-11-19T10:45:15.000Z" } },
        meta: { serverTime: "2026-11-19T10:45:00.000Z" },
      }),
    );
    fetchMock.mockImplementation(() => new Promise<Response>(() => {})); // refetch lịch treo
    setup();
    fireEvent.click(confirmButton());
    await waitFor(() =>
      expect(toastSuccess).toHaveBeenCalledWith("Đã check-in đơn #000101 – Nguyễn Văn An"),
    );
    expect(screen.getByTestId("state").textContent).toBe("closed");
    const cached = client.getQueryData<StaffScheduleResponse>(staffScheduleKey(SLUG));
    expect(cached?.data.courts[0].bookings[0].status).toBe("CHECKED_IN");
    expect(cached?.data.summary.checkedIn).toBe(1);
  });

  it("409 đã check-in: đóng hộp, giữ sheet, toast, tải lại lịch", async () => {
    fetchMock.mockResolvedValue(apiError(409, "BOOKING_ALREADY_CHECKED_IN"));
    setup();
    const spy = vi.spyOn(client, "invalidateQueries");
    fireEvent.click(confirmButton());
    await waitFor(() => expect(toastError).toHaveBeenCalledWith("Đơn này đã được check-in"));
    expect(screen.getByTestId("state").textContent).toBe("closed");
    expect(onCloseSheet).not.toHaveBeenCalled();
    expect(spy).toHaveBeenCalledWith({ queryKey: staffScheduleKey(SLUG) });
  });

  it("422 TOO_EARLY: giữ sheet, câu giờ mở check-in, không tải lại", async () => {
    fetchMock.mockResolvedValue(
      apiError(422, "CHECK_IN_TOO_EARLY", { opensAt: "2026-11-19T10:30:00.000Z" }),
    );
    setup();
    const spy = vi.spyOn(client, "invalidateQueries");
    fireEvent.click(confirmButton());
    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith(
        "Chỉ check-in được từ 17:30 (30 phút trước giờ chơi)",
      ),
    );
    expect(onCloseSheet).not.toHaveBeenCalled();
    expect(spy).not.toHaveBeenCalled();
  });

  it("404 NOT_FOUND: đóng sheet, tải lại lịch + danh sách cụm", async () => {
    fetchMock.mockResolvedValue(apiError(404, "NOT_FOUND"));
    setup();
    const spy = vi.spyOn(client, "invalidateQueries");
    fireEvent.click(confirmButton());
    await waitFor(() => expect(onCloseSheet).toHaveBeenCalled());
    expect(spy).toHaveBeenCalledWith({ queryKey: STAFF_VENUES_KEY });
    expect(spy).toHaveBeenCalledWith({ queryKey: staffScheduleKey(SLUG) });
  });

  it("403 DEMO_ACCOUNT_READONLY (people H-1): hộp vẫn mở, câu demo, không refresh / không toast", async () => {
    fetchMock.mockResolvedValue(apiError(403, "DEMO_ACCOUNT_READONLY"));
    setup();
    fireEvent.click(confirmButton());
    await waitFor(() =>
      expect(screen.getByText("Tài khoản demo không được check-in đơn này")).toBeTruthy(),
    );
    expect(screen.getByTestId("state").textContent).toBe("open");
    expect(refresh).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
    expect(toastError).not.toHaveBeenCalled();
    expect(onCloseSheet).not.toHaveBeenCalled();
  });

  it("401 → /login?next=…; 403 → router.refresh()", async () => {
    fetchMock.mockResolvedValue(apiError(401, "UNAUTHORIZED"));
    setup();
    fireEvent.click(confirmButton());
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith(expect.stringMatching(/^\/login\?next=/)),
    );
    cleanup();
    fetchMock.mockResolvedValue(apiError(403, "FORBIDDEN"));
    setup();
    fireEvent.click(confirmButton());
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });
});
