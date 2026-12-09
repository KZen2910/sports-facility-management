// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { calendarResponse, detail } from "../fixtures";
import { AdminCalendarPage } from "./admin-calendar-page";

// ux-power TC-119 (AC-03.1): huỷ hộ ở /admin/calendar: khối đơn ẩn ngay khỏi lưới tuần, tổng số trừ
// theo; huỷ lỗi thì khối hiện lại.

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams("venueId=2&week=2026-11-23&bookingId=201"),
}));
const sonner = vi.hoisted(() => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), dismiss: vi.fn() },
}));
vi.mock("sonner", () => sonner);

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const SERVER_TIME = "2026-11-23T02:00:00.000Z";
const VENUES = {
  data: [
    {
      id: 2,
      name: "Cụm ABC",
      slug: "cum-abc",
      address: "x",
      openTime: "06:00",
      closeTime: "23:00",
      isActive: true,
      courtCount: 1,
      activeCourtCount: 1,
    },
  ],
  meta: { page: 1, pageSize: 50, total: 1, totalPages: 1 },
};

const fetchMock = vi.fn<typeof fetch>();
let release: () => void;
let cancelGate: Promise<void>;
let cancelOutcome: () => Response;

function serve() {
  const detail201 = () => detail({ id: 201, status: "CONFIRMED" });
  fetchMock.mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.startsWith("/api/admin/venues?")) return json(200, VENUES);
    if (init?.method === "POST") {
      await cancelGate;
      return cancelOutcome();
    }
    if (url === "/api/admin/bookings/201") {
      return json(200, { data: detail201(), meta: { serverTime: SERVER_TIME } });
    }
    return json(200, calendarResponse());
  });
}

const block = () => document.querySelector('[data-booking-id="201"]');
const summaryText = () => screen.getByText(/đơn · Đã nhận sân/).textContent ?? "";

async function startCancel() {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <AdminCalendarPage />
    </QueryClientProvider>,
  );
  await waitFor(() => expect(block()).not.toBeNull());
  expect(summaryText()).toContain("41 đơn");
  fireEvent.click(await screen.findByRole("button", { name: "Huỷ đơn" }));
  fireEvent.change(await screen.findByLabelText("Lý do huỷ"), {
    target: { value: "Sân 1 hỏng lưới" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Huỷ đơn" }));
}

beforeEach(() => {
  [fetchMock, ...Object.values(sonner.toast)].forEach((f) => f.mockReset());
  sonner.toast.success.mockReturnValue("toast-1");
  cancelGate = new Promise<void>((resolve) => (release = resolve));
  vi.stubGlobal(
    "matchMedia",
    (q: string) =>
      ({
        matches: q.includes("min-width"),
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  );
  vi.stubGlobal("fetch", fetchMock);
  serve();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("TC-119 lịch tổng: huỷ hộ", () => {
  it("khối đơn ẩn NGAY khỏi lưới (trước response), tổng số 41 → 40", async () => {
    cancelOutcome = () =>
      json(200, {
        data: {
          ...detail({ id: 201, status: "CANCELLED" }),
          undo: { eventId: 5, undoUntil: "2026-11-23T02:00:15.000Z" },
        },
        meta: { serverTime: SERVER_TIME },
      });
    await startCancel();
    await waitFor(() => expect(block()).toBeNull());
    expect(summaryText()).toContain("40 đơn");
    await act(async () => release());
    await waitFor(() =>
      expect(sonner.toast.success).toHaveBeenCalledWith("Đã huỷ đơn #000201", expect.anything()),
    );
  });

  it("huỷ lỗi → khối hiện lại, tổng số về 41", async () => {
    cancelOutcome = () => json(500, { error: { code: "INTERNAL_ERROR", message: "x" } });
    await startCancel();
    await waitFor(() => expect(block()).toBeNull());
    await act(async () => release());
    await waitFor(() => expect(block()).not.toBeNull());
    expect(summaryText()).toContain("41 đơn");
  });
});
