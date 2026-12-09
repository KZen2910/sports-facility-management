// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetUndoOffers } from "@/components/feedback/undo-offers";
import { SERVER_TIME, booking, court, schedule } from "../fixtures";
import type { BookingStatus } from "../types";
import { StaffSchedulePage } from "./staff-schedule-page";

// ux-power TC-121, TC-123, TC-124, TC-125 (AC-04.1..04.5, BR-11): check-in lạc quan + toast "Hoàn tác".
// Máy chủ giả giữ trạng thái đơn #101; POST check-in chờ `release()` để kiểm khoảnh khắc "đang gửi".

const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push, refresh }),
  useSearchParams: () => new URLSearchParams(),
}));
const sonner = vi.hoisted(() => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), dismiss: vi.fn() },
}));
vi.mock("sonner", () => sonner);

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const apiError = (status: number, code: string) =>
  json(status, { error: { code, message: "server" } });

const UNDO = { eventId: 5, undoUntil: "2026-11-19T10:45:15.000Z" };
const fetchMock = vi.fn<typeof fetch>();
let server: { status: BookingStatus };
let gate: Promise<void>;
let release: () => void;
let checkInOutcome: () => Response;
let client: QueryClient;
const posts = () => fetchMock.mock.calls.filter(([, init]) => init?.method === "POST");

const current = () => {
  const checked = server.status === "CHECKED_IN";
  return booking({
    status: server.status,
    checkedInAt: checked ? "2026-11-19T10:45:00.000Z" : null,
    checkedInBy: checked ? { name: "Nhân viên Demo" } : null,
  });
};

function serve() {
  fetchMock.mockImplementation(async (input, init) => {
    const url = String(input);
    if (url === "/api/staff/venues") {
      return json(200, {
        data: [
          { id: 2, slug: "clb-pickleball-sao-mai", name: "CLB Pickleball Sao Mai", isActive: true },
        ],
        meta: { serverTime: SERVER_TIME },
      });
    }
    if (init?.method === "POST" && url.endsWith("/check-in")) {
      await gate;
      const response = checkInOutcome();
      if (response.ok) server.status = "CHECKED_IN";
      return response;
    }
    if (init?.method === "POST" && url.endsWith("/check-in/undo")) {
      server.status = "CONFIRMED";
      return json(200, { data: current(), meta: { serverTime: SERVER_TIME } });
    }
    return json(200, {
      data: schedule({
        summary: { total: 1, checkedIn: server.status === "CHECKED_IN" ? 1 : 0 },
        courts: [court({ bookings: [current()] })],
      }),
      meta: { serverTime: SERVER_TIME },
    });
  });
}

function setup() {
  client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <StaffSchedulePage />
    </QueryClientProvider>,
  );
}

const blockText = () =>
  document.querySelector<HTMLElement>('[data-booking-id="101"]')?.textContent ?? "";
const summary = () => screen.getByText(/đơn · Đã nhận sân/).textContent ?? "";
const lastUndoToast = () => {
  const calls = sonner.toast.success.mock.calls.filter(([m]) =>
    String(m).startsWith("Đã check-in"),
  );
  return calls[calls.length - 1] as [
    string,
    { action?: { label: string; onClick: (e: Event) => void } },
  ];
};

/** Mở đơn #101 → "Check-in" → xác nhận. */
async function checkIn() {
  const open = await waitFor(() => {
    const el = document.querySelector<HTMLElement>('[data-booking-id="101"]');
    expect(el).not.toBeNull();
    return el as HTMLElement;
  });
  fireEvent.click(open);
  fireEvent.click(await screen.findByRole("button", { name: "Check-in" }));
  const dialog = await screen.findByRole("alertdialog");
  fireEvent.click(
    Array.from(dialog.querySelectorAll("button")).find(
      (b) => b.textContent === "Check-in",
    ) as HTMLElement,
  );
}

beforeEach(() => {
  resetUndoOffers();
  [fetchMock, push, refresh, ...Object.values(sonner.toast)].forEach((f) => f.mockReset());
  sonner.toast.success.mockReturnValue("toast-1");
  server = { status: "CONFIRMED" };
  gate = new Promise<void>((resolve) => (release = resolve));
  checkInOutcome = () =>
    json(200, {
      data: { ...current(), status: "CHECKED_IN", undo: UNDO },
      meta: { serverTime: SERVER_TIME },
    });
  vi.stubGlobal("fetch", fetchMock);
  serve();
});
afterEach(() => {
  vi.useRealTimers();
  cleanup();
  vi.unstubAllGlobals();
});

describe("TC-121 check-in lạc quan", () => {
  it("khối đổi 'Đã nhận sân' và x/y tăng 1 TRƯỚC response; xong → toast có tên khách + Hoàn tác", async () => {
    setup();
    await screen.findByText("1 đơn · Đã nhận sân 0/1");
    await checkIn();

    await waitFor(() => expect(blockText()).toContain("Đã nhận sân"));
    expect(summary()).toBe("1 đơn · Đã nhận sân 1/1");
    expect(sonner.toast.success.mock.calls.some(([m]) => String(m).startsWith("Đã check-in"))).toBe(
      false,
    );

    await act(async () => release());
    await waitFor(() => expect(lastUndoToast()).toBeDefined());
    const [message, options] = lastUndoToast();
    expect(message).toBe("Đã check-in đơn #000101 – Nguyễn Văn An");
    expect(options.action?.label).toBe("Hoàn tác");
    expect(posts()[0][0]).toBe("/api/staff/bookings/101/check-in");
    await waitFor(() => expect(summary()).toBe("1 đơn · Đã nhận sân 1/1"));
  });
});

describe("TC-123 hoàn tác check-in", () => {
  it("POST check-in/undo đúng eventId; khối về 'Đã xác nhận', x/y giảm; toast không có nút mới", async () => {
    setup();
    await screen.findByText("1 đơn · Đã nhận sân 0/1");
    await checkIn();
    await act(async () => release());
    await waitFor(() => expect(lastUndoToast()).toBeDefined());

    lastUndoToast()[1].action?.onClick({ preventDefault: () => {} } as Event);
    await waitFor(() =>
      expect(sonner.toast.success).toHaveBeenCalledWith("Đã hoàn tác check-in đơn #000101"),
    );
    const undoPost = posts().find(([url]) => String(url).endsWith("/check-in/undo"));
    expect(JSON.parse(String(undoPost?.[1]?.body))).toEqual({ eventId: 5 });
    await waitFor(() => expect(blockText()).toContain("Đã xác nhận"));
    await waitFor(() => expect(summary()).toBe("1 đơn · Đã nhận sân 0/1"));
    const done = sonner.toast.success.mock.calls.find(
      ([m]) => m === "Đã hoàn tác check-in đơn #000101",
    );
    expect(done?.[1]).toBeUndefined();
  });
});

// ux-power TB-2: toast bị aria-hidden khi bảng modal mở, Tab không ra khỏi bảng → nút "Hoàn tác" ngay
// TRONG bảng (role=status / aria-live=polite), dùng chung mutation với toast.
describe("TB-2 nút Hoàn tác trong bảng chi tiết", () => {
  it("bảng còn mở sau check-in: có nút Hoàn tác trong vùng thông báo; bấm → một request, nút biến mất", async () => {
    setup();
    await screen.findByText("1 đơn · Đã nhận sân 0/1");
    await checkIn();
    await act(async () => release());
    await waitFor(() => expect(lastUndoToast()).toBeDefined());

    const sheet = await screen.findByRole("dialog");
    const region = sheet.querySelector('[role="status"][aria-live="polite"]');
    expect(region?.textContent).toContain("Đã check-in đơn #000101");
    const button = await screen.findByRole("button", { name: "Hoàn tác" });
    expect(region?.contains(button)).toBe(true);

    fireEvent.click(button);
    lastUndoToast()[1].action?.onClick({ preventDefault: () => {} } as Event);
    await waitFor(() =>
      expect(sonner.toast.success).toHaveBeenCalledWith("Đã hoàn tác check-in đơn #000101"),
    );
    expect(posts().filter(([url]) => String(url).endsWith("/check-in/undo"))).toHaveLength(1);
    await waitFor(() => expect(screen.queryByRole("button", { name: "Hoàn tác" })).toBeNull());
  });
});

describe("TC-124 lỗi", () => {
  it.each([
    [409, "BOOKING_ALREADY_CHECKED_IN", "Đơn này đã được check-in"],
    [409, "BOOKING_ALREADY_CANCELLED", "Đơn này đã bị huỷ"],
    [422, "CHECK_IN_TOO_LATE", "Đơn đã kết thúc, không thể check-in"],
  ])(
    "check-in %s %s → khối về cũ, toast '%s', không có Hoàn tác",
    async (status, code, message) => {
      checkInOutcome = () => apiError(status, code);
      setup();
      await screen.findByText("1 đơn · Đã nhận sân 0/1");
      await checkIn();
      await waitFor(() => expect(blockText()).toContain("Đã nhận sân")); // lạc quan
      await act(async () => release());
      await waitFor(() =>
        expect(sonner.toast.error).toHaveBeenCalledWith(message, expect.anything()),
      );
      expect(
        sonner.toast.success.mock.calls.some(([m]) => String(m).startsWith("Đã check-in")),
      ).toBe(false);
      // Lưới tải lại, khối không còn "Đã nhận sân" do lớp phủ (đơn thật vẫn CONFIRMED)
      await waitFor(() => expect(summary()).toBe("1 đơn · Đã nhận sân 0/1"));
    },
  );

  it("hoàn tác 422 UNDO_NOT_AVAILABLE → toast tiếng Việt, khối giữ 'Đã nhận sân'", async () => {
    setup();
    await screen.findByText("1 đơn · Đã nhận sân 0/1");
    await checkIn();
    await act(async () => release());
    await waitFor(() => expect(lastUndoToast()).toBeDefined());
    fetchMock.mockImplementation(async (input, init) => {
      if (init?.method === "POST") return apiError(422, "UNDO_NOT_AVAILABLE");
      return json(200, {
        data: schedule({
          summary: { total: 1, checkedIn: 1 },
          courts: [court({ bookings: [booking({ status: "CHECKED_IN" })] })],
        }),
        meta: { serverTime: SERVER_TIME },
      });
    });
    lastUndoToast()[1].action?.onClick({ preventDefault: () => {} } as Event);
    await waitFor(() =>
      expect(sonner.toast.error).toHaveBeenCalledWith(
        "Không thể hoàn tác thao tác này nữa",
        expect.anything(),
      ),
    );
    expect(blockText()).toContain("Đã nhận sân");
  });
});

describe("TC-125 làm mới 60 giây không ghi đè (AC-04.5)", () => {
  it("yêu cầu check-in đang chờ, lưới tự làm mới → khối VẪN 'Đã nhận sân'; xong thì theo máy chủ", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    setup();
    await screen.findByText("1 đơn · Đã nhận sân 0/1");
    await checkIn();
    await waitFor(() => expect(blockText()).toContain("Đã nhận sân"));

    // Lần tự làm mới thứ nhất tới trong lúc POST còn treo: máy chủ chưa có check-in
    const before = fetchMock.mock.calls.length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    await waitFor(() => expect(fetchMock.mock.calls.length).toBeGreaterThan(before));
    expect(
      fetchMock.mock.calls.slice(before).some(([url]) => String(url).includes("/schedule")),
    ).toBe(true);
    expect(blockText()).toContain("Đã nhận sân");
    expect(summary()).toBe("1 đơn · Đã nhận sân 1/1");

    await act(async () => release());
    await waitFor(() => expect(lastUndoToast()).toBeDefined());
    await waitFor(() => expect(summary()).toBe("1 đơn · Đã nhận sân 1/1"));
  });
});
