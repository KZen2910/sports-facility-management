// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeRecurringView } from "@/features/booking/test-fixtures";
import type { RecurringView } from "@/features/booking/types";
import { CancelSeriesDialog } from "./cancel-series-dialog";

// recurring TC-109 (bắt buộc, AC-04.1, AC-04.5, design 4.5).

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
const toastSuccess = vi.fn();
const toastError = vi.fn();
vi.mock("sonner", () => ({
  toast: { success: (m: string) => toastSuccess(m), error: (m: string) => toastError(m) },
}));

const SERVER_TIME = "2026-11-15T11:00:00.000Z";
const fetchMock = vi.fn<typeof fetch>();

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
const apiError = (status: number, code: string) => json(status, { error: { code, message: "x" } });
const seriesResponse = (data: RecurringView = makeRecurringView()) =>
  json(200, { data, meta: { serverTime: SERVER_TIME } });

/** GET chuỗi trả `load()`; POST huỷ trả `cancel()`. */
function routeApi(load: () => Response | Promise<Response>, cancel?: () => Promise<Response>) {
  fetchMock.mockImplementation(async (_input, init) =>
    init?.method === "POST" && cancel ? cancel() : load(),
  );
}

const cancelCalls = () => fetchMock.mock.calls.filter(([, init]) => init?.method === "POST");

function Harness() {
  const [open, setOpen] = useState(true);
  return (
    <>
      <p data-testid="state">{open ? "open" : "closed"}</p>
      {!open && <button onClick={() => setOpen(true)}>Mở lại</button>}
      <CancelSeriesDialog recurringId={12} open={open} onOpenChange={setOpen} />
    </>
  );
}

function setup() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <Harness />
    </QueryClientProvider>,
  );
}

const confirmButton = () => screen.getByRole("button", { name: "Huỷ chuỗi" });
const dialogState = () => screen.getByTestId("state").textContent;

async function setupReady(cancel?: () => Promise<Response>) {
  routeApi(() => seriesResponse(), cancel);
  setup();
  await waitFor(() =>
    expect(screen.getByText("Sẽ huỷ 8 buổi (17/11/2026 – 05/01/2027).")).toBeTruthy(),
  );
}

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

describe("CancelSeriesDialog", () => {
  it("đang tải: skeleton, nút khoá", () => {
    routeApi(() => new Promise<Response>(() => {}));
    setup();
    expect(screen.getByRole("alertdialog", { name: "Huỷ chuỗi định kỳ #12?" })).toBeTruthy();
    expect(screen.getByRole("status", { name: "Đang tải thông tin chuỗi" })).toBeTruthy();
    expect(confirmButton()).toHaveProperty("disabled", true);
    expect(String(fetchMock.mock.calls[0][0])).toBe("/api/me/recurring-bookings/12");
  });

  it("lỗi tải: câu lỗi + Thử lại tải lại được, nút khoá tới khi có dữ liệu", async () => {
    let attempt = 0;
    routeApi(() => {
      attempt += 1;
      return attempt === 1 ? apiError(500, "INTERNAL_ERROR") : seriesResponse();
    });
    setup();
    await waitFor(() => expect(screen.getByText("Không tải được thông tin chuỗi")).toBeTruthy());
    expect(confirmButton()).toHaveProperty("disabled", true);
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    await waitFor(() => expect(confirmButton()).toHaveProperty("disabled", false));
  });

  it("mở lại mà tải lỗi: không dùng dữ liệu cũ, nút khoá", async () => {
    await setupReady();
    fireEvent.click(screen.getByRole("button", { name: "Giữ lại" }));
    routeApi(() => apiError(429, "TOO_MANY_REQUESTS"));
    fireEvent.click(screen.getByRole("button", { name: "Mở lại" }));
    await waitFor(() => expect(screen.getByText("Không tải được thông tin chuỗi")).toBeTruthy());
    expect(screen.queryByText("Sẽ huỷ 8 buổi (17/11/2026 – 05/01/2027).")).toBeNull();
    expect(confirmButton()).toHaveProperty("disabled", true);
  });

  it("chuỗi không còn (404 khi mở): đóng hộp, toast", async () => {
    routeApi(() => apiError(404, "NOT_FOUND"));
    setup();
    await waitFor(() => expect(dialogState()).toBe("closed"));
    expect(toastError).toHaveBeenCalledWith("Không tìm thấy chuỗi định kỳ");
  });

  it("không còn buổi huỷ được: câu báo, nút khoá", async () => {
    const data = makeRecurringView(2);
    data.sessions = data.sessions.map((s) => ({ ...s, cancellable: false }));
    data.cancellableCount = 0;
    routeApi(() => seriesResponse(data));
    setup();
    await waitFor(() => expect(screen.getByText("Chuỗi không còn buổi nào huỷ được")).toBeTruthy());
    expect(confirmButton()).toHaveProperty("disabled", true);
  });

  it("click 2 lần → 1 request; đang gửi: Đang huỷ…, khoá, Esc không đóng", async () => {
    await setupReady(() => new Promise<Response>(() => {}));
    const button = confirmButton();
    act(() => {
      fireEvent.click(button);
      fireEvent.click(button);
    });
    const busy = await screen.findByRole("button", { name: "Đang huỷ…" });
    expect(busy).toHaveProperty("disabled", true);
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    expect(cancelCalls()).toHaveLength(1);
    expect(String(cancelCalls()[0][0])).toBe("/api/me/recurring-bookings/12/cancel");
    expect(dialogState()).toBe("open");
  });

  it("200: đóng hộp, toast theo cancelledCount của máy chủ", async () => {
    await setupReady(async () =>
      json(200, {
        data: makeRecurringView(),
        meta: { serverTime: SERVER_TIME, cancelledCount: 6 },
      }),
    );
    fireEvent.click(confirmButton());
    await waitFor(() => expect(dialogState()).toBe("closed"));
    expect(toastSuccess).toHaveBeenCalledWith("Đã huỷ 6 buổi của chuỗi #12");
  });

  it("422 NOTHING_TO_CANCEL: đóng hộp, toast", async () => {
    await setupReady(async () => apiError(422, "NOTHING_TO_CANCEL"));
    fireEvent.click(confirmButton());
    await waitFor(() => expect(dialogState()).toBe("closed"));
    expect(toastError).toHaveBeenCalledWith(
      "Chuỗi không còn buổi nào huỷ được (chỉ huỷ được buổi trước giờ chơi 24 giờ)",
    );
  });

  it("lỗi mạng: hộp vẫn mở, câu lỗi, bấm lại được", async () => {
    await setupReady(() => Promise.reject(new TypeError("Failed to fetch")));
    fireEvent.click(confirmButton());
    await waitFor(() =>
      expect(screen.getByText("Không huỷ được chuỗi, vui lòng thử lại")).toBeTruthy(),
    );
    expect(dialogState()).toBe("open");
    await waitFor(() => expect(confirmButton()).toHaveProperty("disabled", false));
  });

  it("401: chuyển /login?next=", async () => {
    await setupReady(async () => apiError(401, "SESSION_EXPIRED"));
    fireEvent.click(confirmButton());
    await waitFor(() => expect(push).toHaveBeenCalledTimes(1));
    expect(push.mock.calls[0][0]).toMatch(/^\/login\?next=/);
  });

  it("Giữ lại: đóng, không gọi huỷ", async () => {
    await setupReady();
    fireEvent.click(screen.getByRole("button", { name: "Giữ lại" }));
    expect(dialogState()).toBe("closed");
    expect(cancelCalls()).toHaveLength(0);
  });
});
