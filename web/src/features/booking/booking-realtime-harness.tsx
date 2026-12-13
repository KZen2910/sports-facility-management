// Bộ dựng chung cho test real-time của trang đặt sân (booking-form.test.tsx, recurring-form.test.tsx):
// API giả qua fetch, EventSource giả, đồng hồ giả. Chỉ dùng trong test.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react";
import { vi } from "vitest";
import type { CurrentUser } from "@/features/auth/types";
import {
  apiErrorResponse,
  jsonResponse,
  makeAvailability,
  makeCells,
} from "@/features/browse/availability-fixtures";
import type { Availability, CellStatus } from "@/features/browse/types";
import { FakeEventSource, setVisibility } from "@/test/fake-event-source";
import { BookingPage } from "./components/booking-page";
import { toInstantRange } from "./options";
import { makePreview, makeRecurringView } from "./test-fixtures";
import type { RecurringPreview } from "./types";

export { apiErrorResponse, jsonResponse, FakeEventSource, setVisibility };

export const USER: CurrentUser = {
  id: 7,
  name: "Nguyễn Văn Khách",
  email: "khach@example.com",
  phone: "0900000000",
  role: "CUSTOMER",
  birthDate: null,
  gender: null,
  avatarUrl: null,
  coverUrl: null,
};

export const DATE = "2026-11-17";
export const SLUG = "sao-mai";

const CONTEXT = {
  courtId: 5,
  venue: {
    id: 1,
    slug: SLUG,
    name: "CLB Pickleball Sao Mai",
    address: "1 Đường A",
    openTime: "06:00",
    closeTime: "22:00",
  },
  courts: [
    { id: 5, name: "Sân 1", sport: { id: 2, name: "Pickleball" } },
    { id: 6, name: "Sân 2", sport: { id: 2, name: "Pickleball" } },
  ],
};

/** Trạng thái của API giả: mỗi test đặt lại bằng `resetApi()` rồi sửa. */
export type FakeApi = {
  /** Ô trạng thái khác "Trống" theo sân → ngày (mặc định không có gì). */
  cells: Record<number, Record<string, CellStatus>>;
  /** Sân nào có trong lưới. */
  courtIds: number[];
  createOnce: () => Response | Promise<Response>;
  createSeries: () => Response | Promise<Response>;
  preview: (weeks: number) => RecurringPreview;
  /** Tuỳ chọn: chặn lưới tới khi gọi resolve (để thấy lúc đang làm mới). */
  holdGrid: Promise<void> | null;
};

export const api: FakeApi = {
  cells: {},
  courtIds: [5, 6],
  createOnce: () => apiErrorResponse(500, "INTERNAL_ERROR"),
  createSeries: () => apiErrorResponse(500, "INTERNAL_ERROR"),
  preview: (weeks) => makePreview(weeks),
  holdGrid: null,
};

export function resetApi() {
  api.cells = {};
  api.courtIds = [5, 6];
  api.createOnce = () => apiErrorResponse(500, "INTERNAL_ERROR");
  api.createSeries = () => apiErrorResponse(500, "INTERNAL_ERROR");
  api.preview = (weeks) => makePreview(weeks);
  api.holdGrid = null;
}

export const gridOf = (date: string): Availability =>
  makeAvailability(
    date,
    api.courtIds.map((id) => ({ id, cells: makeCells(api.cells[id] ?? {}) })),
  );

/** Ô `starts` của sân thành `status` (mọi ngày). */
export const setCells = (courtId: number, starts: string[], status: CellStatus) => {
  api.cells[courtId] = {
    ...(api.cells[courtId] ?? {}),
    ...Object.fromEntries(starts.map((start) => [start, status])),
  };
};

export const fetchMock = vi.fn<typeof fetch>();

export const calls = (path: string, method = "GET") =>
  fetchMock.mock.calls.filter(([input, init]) => {
    const url = new URL(String(input), "http://web.test");
    return url.pathname === path && (init?.method ?? "GET") === method;
  });

const bookingBody = () => ({
  id: 901,
  courtId: 5,
  ...toInstantRange(DATE, "18:00", 90),
  totalPrice: "450000",
  status: "CONFIRMED",
  court: { id: 5, name: "Sân 1", sport: { id: 2, name: "Pickleball" } },
  venue: { id: 1, slug: SLUG, name: "CLB Pickleball Sao Mai", address: "1 Đường A" },
});
export const BOOKING_201 = () => jsonResponse(201, { data: bookingBody() });
export const ALREADY_BOOKED_409 = () =>
  apiErrorResponse(409, "ALREADY_BOOKED", { booking: bookingBody() });
export const recurring201 = () => jsonResponse(201, { data: makeRecurringView(8) });

function routeApi() {
  fetchMock.mockImplementation(async (input, init) => {
    const url = new URL(String(input), "http://web.test");
    const post = init?.method === "POST";
    if (url.pathname === "/api/courts/5/booking-context") {
      return jsonResponse(200, { data: CONTEXT });
    }
    if (url.pathname === `/api/venues/${SLUG}/availability`) {
      if (api.holdGrid) await api.holdGrid;
      return jsonResponse(200, { data: gridOf(url.searchParams.get("date") ?? "") });
    }
    if (url.pathname === "/api/bookings/quote") {
      const startAt = url.searchParams.get("startAt") ?? "";
      const endAt = url.searchParams.get("endAt") ?? "";
      const minutes = Math.round((Date.parse(endAt) - Date.parse(startAt)) / 60_000);
      return jsonResponse(200, {
        data: {
          courtId: Number(url.searchParams.get("courtId")),
          startAt,
          endAt,
          durationMinutes: minutes,
          totalPrice: String(minutes * 5000),
          breakdown: [],
        },
      });
    }
    if (url.pathname === "/api/recurring-bookings/preview") {
      const weeks = Number(url.searchParams.get("weeks"));
      return jsonResponse(200, { data: api.preview(weeks) });
    }
    if (post && url.pathname === "/api/bookings") return api.createOnce();
    if (post && url.pathname === "/api/recurring-bookings") return api.createSeries();
    throw new Error(`Không có API giả cho ${init?.method ?? "GET"} ${url.pathname}`);
  });
}

export function installEnv() {
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"],
  });
  // 18:00 Chủ nhật 15/11/2026 giờ VN
  vi.setSystemTime(new Date("2026-11-15T11:00:00.000Z"));
  FakeEventSource.reset();
  resetApi();
  fetchMock.mockReset();
  routeApi();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("EventSource", FakeEventSource);
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
  );
  setVisibility("visible");
}

export function uninstallEnv() {
  vi.useRealTimers();
  vi.unstubAllGlobals();
}

export const settle = (ms = 0) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

export async function renderPage(query: string, setSearch: (q: string) => void) {
  setSearch(query);
  window.history.replaceState(null, "", `/booking/new?${query}`);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const view = render(
    <QueryClientProvider client={client}>
      <BookingPage user={USER} />
    </QueryClientProvider>,
  );
  // Chờ sân con, lưới, báo giá (debounce 200 ms) tải xong để nút xác nhận mở
  // (mỗi vòng act xử lý một bước chuỗi: sân con → lưới → báo giá có debounce 200 ms)
  for (let i = 0; i < 6; i += 1) await settle(250);
  return { client, view };
}

/** Mở luồng (trang rảnh 1,5 giây) và nhận `ready`. */
export async function openStream() {
  await settle(1500);
  const es = FakeEventSource.latest();
  es.open();
  act(() => es.emit("ready"));
  await settle(0);
  return es;
}

export const ONCE = `courtId=5&date=${DATE}&start=18:00&duration=90`;
export const RECURRING = `${ONCE}&mode=recurring&weeks=8`;

/** Vùng thông báo mất giờ. */
export const lostNotice = () => screen.getByTestId("lost-notice");
export const lostText = () => lostNotice().textContent ?? "";
/** Mọi khối role="alert" đang có chữ (không tính vùng rỗng luôn có sẵn). */
export const filledAlerts = () =>
  screen.queryAllByRole("alert").filter((el) => (el.textContent ?? "").trim() !== "");
/**
 * Các câu thông báo khác nhau đang hiện. Khối báo lỗi của nút xác nhận có 2 bản (thẻ desktop và thanh đáy
 * mobile, jsdom không áp CSS ẩn) nhưng người dùng chỉ thấy một: đếm theo câu, không theo nút DOM.
 */
export const distinctAlertTexts = () => [
  ...new Set(filledAlerts().map((el) => (el.textContent ?? "").trim())),
];
export const confirmButtons = (name: RegExp) => screen.getAllByRole("button", { name });
export const selectedStart = () => new URLSearchParams(window.location.search).get("start");
export const selectedDuration = () => new URLSearchParams(window.location.search).get("duration");
