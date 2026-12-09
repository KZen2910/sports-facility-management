// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BookingStatus, MyBooking, MyBookingTab } from "../types";
import { MyBookingsPage } from "./my-bookings-page";

// ux-power TC-126..TC-128 (AC-05.1..05.4, BR-11): khách huỷ lạc quan (thẻ rời tab, tổng số giảm) và
// hoàn tác; lỗi hạn mức hiện câu tiếng Việt, thẻ về đúng chỗ.

let tab: MyBookingTab = "upcoming";
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(`tab=${tab}`),
}));
const sonner = vi.hoisted(() => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), dismiss: vi.fn() },
}));
vi.mock("sonner", () => sonner);

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const apiError = (status: number, code: string) =>
  json(status, { error: { code, message: "server" } });

const SERVER_TIME = "2026-11-12T03:00:00.000Z";
const UNDO = { eventId: 77, undoUntil: "2026-11-12T03:00:15.000Z" };

const card = (id: number, status: BookingStatus): MyBooking => ({
  id,
  startAt: "2026-11-20T11:00:00.000Z",
  endAt: "2026-11-20T12:00:00.000Z",
  totalPrice: "300000",
  status,
  cancelledAt: status === "CANCELLED" ? "2026-11-12T03:00:00.000Z" : null,
  cancelledBy: status === "CANCELLED" ? "CUSTOMER" : null,
  cancelReason: null,
  cancellable: status !== "CANCELLED",
  cancelDeadline: status === "CANCELLED" ? null : "2026-11-19T11:00:00.000Z",
  court: { id: 5, name: "Sân 1", sport: { id: 2, name: "Pickleball" } },
  venue: { id: 1, slug: "sao-mai", name: "CLB Sao Mai", address: "1 A", isActive: true },
  recurring: null,
});

const fetchMock = vi.fn<typeof fetch>();
let server: Map<number, BookingStatus>;
let cancelGate: Promise<void>;
let release: () => void;
// Cổng của POST hoàn tác: mặc định mở sẵn; TC-127 đóng lại để kiểm trạng thái LÚC mutation còn chờ
let undoGate: Promise<void>;
let releaseUndo: () => void;
let cancelOutcome: (id: number) => Response;
let undoOutcome: (id: number) => Response;
const posts = () => fetchMock.mock.calls.filter(([, init]) => init?.method === "POST");

const listFor = (wanted: MyBookingTab) => {
  const rows = [...server.entries()].filter(([, status]) =>
    wanted === "cancelled" ? status === "CANCELLED" : status !== "CANCELLED",
  );
  return json(200, {
    data: rows.map(([id, status]) => card(id, status)),
    meta: {
      tab: wanted,
      page: 1,
      pageSize: 10,
      total: rows.length,
      totalPages: 1,
      serverTime: SERVER_TIME,
    },
  });
};

function serve() {
  fetchMock.mockImplementation(async (input, init) => {
    const url = String(input);
    const id = Number(/bookings\/(\d+)/.exec(url)?.[1]);
    if (init?.method === "POST" && url.endsWith("/cancel")) {
      await cancelGate;
      const response = cancelOutcome(id);
      if (response.ok) server.set(id, "CANCELLED");
      return response;
    }
    if (init?.method === "POST" && url.endsWith("/cancel/undo")) {
      await undoGate;
      const response = undoOutcome(id);
      if (response.ok) server.set(id, "CONFIRMED");
      return response;
    }
    const wanted = new URL(url, "http://x").searchParams.get("tab") as MyBookingTab;
    return listFor(wanted);
  });
}

function setup() {
  render(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
        })
      }
    >
      <MyBookingsPage />
    </QueryClientProvider>,
  );
}

const total = () => screen.getByText(/^\d+ đơn$/).textContent;
// Thẻ trong danh sách (article): không tính tiêu đề hộp xác nhận cũng ghi mã đơn
const hasCard = (id: number) =>
  Array.from(document.querySelectorAll("li article")).some((h) =>
    h.textContent?.includes(`#${String(id).padStart(6, "0")}`),
  );
const undoToast = () => {
  const calls = sonner.toast.success.mock.calls.filter(([m]) => m === "Đã huỷ đơn #000123");
  return calls[calls.length - 1] as [
    string,
    { action?: { label: string; onClick: (e: Event) => void } },
  ];
};

async function cancelFirst() {
  await screen.findByText("2 đơn");
  fireEvent.click(screen.getByRole("button", { name: "Huỷ đơn #000123" }));
  const dialog = await screen.findByRole("alertdialog");
  fireEvent.click(within(dialog).getByRole("button", { name: "Huỷ đơn" }));
}

beforeEach(() => {
  [fetchMock, ...Object.values(sonner.toast)].forEach((f) => f.mockReset());
  sonner.toast.success.mockReturnValue("toast-1");
  tab = "upcoming";
  server = new Map<number, BookingStatus>([
    [123, "CONFIRMED"],
    [124, "CONFIRMED"],
  ]);
  cancelGate = new Promise<void>((resolve) => (release = resolve));
  undoGate = Promise.resolve();
  releaseUndo = () => undefined;
  cancelOutcome = () =>
    json(200, {
      data: { ...card(123, "CANCELLED"), undo: UNDO },
      meta: { serverTime: SERVER_TIME },
    });
  undoOutcome = (id) =>
    json(200, { data: card(id, "CONFIRMED"), meta: { serverTime: SERVER_TIME } });
  vi.stubGlobal("fetch", fetchMock);
  serve();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("TC-126 khách huỷ lạc quan", () => {
  it("thẻ rời tab 'Sắp tới' và tổng 2 → 1 TRƯỚC response; xong → toast 'Đã huỷ đơn' + Hoàn tác", async () => {
    setup();
    await cancelFirst();
    await waitFor(() => expect(total()).toBe("1 đơn"));
    expect(hasCard(123)).toBe(false);
    expect(hasCard(124)).toBe(true);
    expect(sonner.toast.success).not.toHaveBeenCalledWith("Đã huỷ đơn #000123", expect.anything());

    await act(async () => release());
    await waitFor(() => expect(undoToast()).toBeDefined());
    expect(undoToast()[1].action?.label).toBe("Hoàn tác");
    expect(posts()[0][0]).toBe("/api/me/bookings/123/cancel");
    // Máy chủ đã đồng bộ: vẫn 1 đơn sau khi lớp phủ biến mất
    await waitFor(() => expect(total()).toBe("1 đơn"));
    expect(hasCard(123)).toBe(false);
  });
});

describe("TC-127 khách hoàn tác", () => {
  it("POST cancel/undo đúng eventId; thẻ về tab 'Sắp tới', tổng khôi phục", async () => {
    setup();
    await cancelFirst();
    await act(async () => release());
    await waitFor(() => expect(undoToast()).toBeDefined());

    undoToast()[1].action?.onClick({ preventDefault: () => {} } as Event);
    await waitFor(() =>
      expect(sonner.toast.success).toHaveBeenCalledWith("Đã hoàn tác huỷ đơn #000123"),
    );
    const undoPost = posts().find(([url]) => String(url).endsWith("/cancel/undo"));
    expect(JSON.parse(String(undoPost?.[1]?.body))).toEqual({ eventId: 77 });
    await waitFor(() => expect(total()).toBe("2 đơn"));
    expect(hasCard(123)).toBe(true);
  });

  it("TB-1: thẻ và tổng quay lại NGAY lúc bấm Hoàn tác, trước khi máy chủ trả lời; đúng thứ tự", async () => {
    undoGate = new Promise<void>((resolve) => (releaseUndo = resolve));
    setup();
    await cancelFirst();
    await act(async () => release());
    await waitFor(() => expect(undoToast()).toBeDefined());
    await waitFor(() => expect(total()).toBe("1 đơn"));
    expect(hasCard(123)).toBe(false);

    undoToast()[1].action?.onClick({ preventDefault: () => {} } as Event);
    // Mutation còn chờ: POST đã đi nhưng chưa có response; toast "Đã hoàn tác" CHƯA hiện
    await waitFor(() => expect(hasCard(123)).toBe(true));
    expect(total()).toBe("2 đơn");
    expect(sonner.toast.success).not.toHaveBeenCalledWith("Đã hoàn tác huỷ đơn #000123");
    // Cùng giờ bắt đầu: thẻ #123 đứng trước #124 (mã đơn tăng dần, như API)
    const cards = Array.from(document.querySelectorAll("li article")).map((el) => el.textContent);
    expect(cards[0]).toContain("#000123");
    expect(cards[1]).toContain("#000124");

    await act(async () => releaseUndo());
    await waitFor(() =>
      expect(sonner.toast.success).toHaveBeenCalledWith("Đã hoàn tác huỷ đơn #000123"),
    );
    expect(hasCard(123)).toBe(true);
    expect(total()).toBe("2 đơn");
  });

  it("TB-1: hoàn tác lỗi 409 → thẻ rời lại tab 'Sắp tới', tổng về 1", async () => {
    undoGate = new Promise<void>((resolve) => (releaseUndo = resolve));
    undoOutcome = () => apiError(409, "BOOKING_CONFLICT");
    setup();
    await cancelFirst();
    await act(async () => release());
    await waitFor(() => expect(undoToast()).toBeDefined());
    undoToast()[1].action?.onClick({ preventDefault: () => {} } as Event);
    await waitFor(() => expect(hasCard(123)).toBe(true));
    await act(async () => releaseUndo());
    await waitFor(() => expect(sonner.toast.error).toHaveBeenCalled());
    await waitFor(() => expect(hasCard(123)).toBe(false));
    expect(total()).toBe("1 đơn");
  });
});

describe("TC-128 lỗi", () => {
  it.each([
    ["BOOKING_LIMIT_REACHED", 422, "Bạn đã có 10 đơn sắp tới, không thể hoàn tác"],
    ["RECURRING_LIMIT_REACHED", 422, "Bạn đã có 3 lịch định kỳ đang hoạt động, không thể hoàn tác"],
    [
      "RECURRING_VENUE_LIMIT_REACHED",
      422,
      "Bạn đã có một chuỗi định kỳ đang hoạt động ở cụm sân này, không thể hoàn tác",
    ],
    ["BOOKING_CONFLICT", 409, "Không hoàn tác được: khung giờ này vừa có người đặt"],
  ])("hoàn tác %s → '%s', thẻ vẫn ở 'Đã huỷ' (không về Sắp tới)", async (code, status, message) => {
    setup();
    await cancelFirst();
    await act(async () => release());
    await waitFor(() => expect(undoToast()).toBeDefined());
    undoOutcome = () => apiError(status, code);
    undoToast()[1].action?.onClick({ preventDefault: () => {} } as Event);
    await waitFor(() =>
      expect(sonner.toast.error).toHaveBeenCalledWith(message, expect.anything()),
    );
    await waitFor(() => expect(total()).toBe("1 đơn"));
    expect(hasCard(123)).toBe(false);
  });

  it("huỷ lỗi 422 CANCEL_DEADLINE_PASSED → thẻ về như cũ, toast tiếng Việt, không toast Hoàn tác", async () => {
    cancelOutcome = () => apiError(422, "CANCEL_DEADLINE_PASSED");
    setup();
    await cancelFirst();
    await waitFor(() => expect(hasCard(123)).toBe(false)); // lạc quan
    await act(async () => release());
    await waitFor(() =>
      expect(sonner.toast.error).toHaveBeenCalledWith(
        "Chỉ huỷ được trước giờ chơi 24 giờ",
        expect.anything(),
      ),
    );
    await waitFor(() => expect(hasCard(123)).toBe(true));
    expect(total()).toBe("2 đơn");
    expect(sonner.toast.success).not.toHaveBeenCalledWith("Đã huỷ đơn #000123", expect.anything());
  });
});
