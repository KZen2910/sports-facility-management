// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CurrentUser } from "@/features/auth/types";
import type { Cell } from "@/features/browse/types";
import { minutesToHhmm } from "@/lib/format";
import { toInstantRange } from "../options";
import { makePreview, makeRecurringView } from "../test-fixtures";
import { BookingPage } from "./booking-page";

// Test mức trang (review recurring-booking Nên sửa 5): render BookingPage với API giả qua fetch.
// "Một lần" chỉ gọi báo giá, "Định kỳ" chỉ gọi xem trước; chuyển kiểu đặt bỏ lỗi cũ và gửi đúng
// endpoint; lỗi giới hạn chuỗi (C-1) khoá nút; 429 ở xem trước có "Thử lại".

let search = "";
const push = vi.fn();
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(search),
  usePathname: () => "/booking/new",
  useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn() }),
}));

const fetchMock = vi.fn<typeof fetch>();

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
const apiError = (status: number, code: string, details?: unknown) =>
  json(status, { error: { code, message: "x", details } });

const USER: CurrentUser = {
  id: 7,
  name: "Nguyễn Văn Khách",
  email: "khach@example.com",
  phone: "0900000000",
  role: "CUSTOMER",
};

const CONTEXT = {
  courtId: 5,
  venue: {
    id: 1,
    slug: "sao-mai",
    name: "CLB Pickleball Sao Mai",
    address: "1 Đường A",
    openTime: "06:00",
    closeTime: "22:00",
  },
  courts: [{ id: 5, name: "Sân 1", sport: { id: 2, name: "Pickleball" } }],
};

const cells: Cell[] = Array.from({ length: 32 }, (_, i) => ({
  start: minutesToHhmm(6 * 60 + i * 30),
  status: "AVAILABLE",
}));

const availability = (date: string) => ({
  date,
  slotMinutes: 30,
  openTime: "06:00",
  closeTime: "22:00",
  generatedAt: "2026-11-15T11:00:00.000Z",
  courts: [{ id: 5, name: "Sân 1", sportId: 2, cells }],
});

const RANGE = toInstantRange("2026-11-17", "18:00", 90);
const QUOTE = {
  courtId: 5,
  ...RANGE,
  durationMinutes: 90,
  totalPrice: "450000",
  breakdown: [{ start: "18:00", end: "19:30", pricePerHour: "300000", amount: "450000" }],
};

type Handlers = {
  preview?: () => Response;
  createOnce?: () => Response;
  createSeries?: () => Response;
};

function routeApi(handlers: Handlers = {}) {
  fetchMock.mockImplementation(async (input, init) => {
    const url = new URL(String(input), "http://web.test");
    const post = init?.method === "POST";
    if (url.pathname === "/api/courts/5/booking-context") return json(200, { data: CONTEXT });
    if (url.pathname === "/api/venues/sao-mai/availability") {
      return json(200, { data: availability(url.searchParams.get("date") ?? "") });
    }
    if (url.pathname === "/api/bookings/quote") return json(200, { data: QUOTE });
    if (url.pathname === "/api/recurring-bookings/preview") {
      const weeks = Number(url.searchParams.get("weeks"));
      return handlers.preview?.() ?? json(200, { data: makePreview(weeks) });
    }
    if (post && url.pathname === "/api/bookings") {
      return handlers.createOnce?.() ?? apiError(500, "INTERNAL_ERROR");
    }
    if (post && url.pathname === "/api/recurring-bookings") {
      return handlers.createSeries?.() ?? apiError(500, "INTERNAL_ERROR");
    }
    throw new Error(`Không có API giả cho ${init?.method ?? "GET"} ${url.pathname}`);
  });
}

const calls = (path: string, method = "GET") =>
  fetchMock.mock.calls.filter(([input, init]) => {
    const url = new URL(String(input), "http://web.test");
    return url.pathname === path && (init?.method ?? "GET") === method;
  });

function renderPage(query: string) {
  search = query;
  window.history.replaceState(null, "", `/booking/new?${query}`);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <BookingPage user={USER} />
    </QueryClientProvider>,
  );
}

const ONCE = "courtId=5&date=2026-11-17&start=18:00&duration=90";
const RECURRING = `${ONCE}&mode=recurring&weeks=8`;

/** Nút xác nhận có 2 bản (cuối thẻ ở desktop, thanh đáy ở mobile); jsdom không áp CSS ẩn. */
const confirmButtons = (name: RegExp) => screen.getAllByRole("button", { name });

// Lần render đầu của trang (nạp component nặng) có thể quá 1 giây mặc định khi cả bộ test chạy song
// song trên máy chậm: chờ tối đa 5 giây.
async function readyButtons(name: RegExp) {
  await waitFor(
    () => {
      const buttons = confirmButtons(name);
      expect(buttons.every((b) => !(b as HTMLButtonElement).disabled)).toBe(true);
    },
    { timeout: 5_000 },
  );
  return confirmButtons(name);
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  // 18:00 Chủ nhật 15/11/2026 giờ VN
  vi.setSystemTime(new Date("2026-11-15T11:00:00.000Z"));
  fetchMock.mockReset();
  push.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("BookingPage (mức trang)", () => {
  it("Một lần: chỉ gọi báo giá, không gọi xem trước chuỗi", async () => {
    routeApi();
    renderPage(ONCE);
    await readyButtons(/^Xác nhận đặt sân$/);
    expect(calls("/api/bookings/quote").length).toBeGreaterThan(0);
    expect(calls("/api/recurring-bookings/preview")).toHaveLength(0);
  });

  it("Định kỳ: chỉ gọi xem trước, không gọi báo giá; thanh đáy ghi số buổi của xem trước", async () => {
    routeApi();
    const { container } = renderPage(RECURRING);
    await readyButtons(/^Xác nhận đặt 8 buổi$/);
    expect(calls("/api/recurring-bookings/preview").length).toBeGreaterThan(0);
    expect(calls("/api/bookings/quote")).toHaveLength(0);
    const bar = container.querySelector(".sticky.bottom-0");
    expect(bar?.textContent).toContain("Tổng · 8 buổi");
    expect(bar?.textContent).toContain("3.600.000");
  });

  it("đổi số tuần: thanh đáy giữ số buổi khớp tổng đang hiện cho tới khi có xem trước mới", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    routeApi();
    const base = fetchMock.getMockImplementation();
    fetchMock.mockImplementation(async (input, init) => {
      const url = new URL(String(input), "http://web.test");
      if (url.searchParams.get("weeks") === "4") await gate;
      return base!(input, init);
    });
    const { container } = renderPage(RECURRING);
    await readyButtons(/^Xác nhận đặt 8 buổi$/);
    fireEvent.change(screen.getByLabelText("Số tuần"), { target: { value: "4" } });
    const bar = () => container.querySelector(".sticky.bottom-0")?.textContent ?? "";
    await waitFor(() => expect(calls("/api/recurring-bookings/preview").length).toBe(2));
    expect(bar()).toContain("Tổng · 8 buổi");
    expect(bar()).toContain("3.600.000");
    release();
    await waitFor(() => expect(bar()).toContain("Tổng · 4 buổi"));
    expect(bar()).toContain("1.800.000");
  });

  it("chuyển Một lần → Định kỳ → Một lần: không giữ lỗi cũ, gửi đúng endpoint", async () => {
    routeApi({
      createOnce: () => apiError(503, "SERVER_BUSY"),
      createSeries: () => apiError(409, "BOOKING_CONFLICT", { conflictDates: ["2026-12-01"] }),
    });
    renderPage(ONCE);

    // Một lần: lỗi máy chủ bận → khối báo lỗi
    fireEvent.click((await readyButtons(/^Xác nhận đặt sân$/))[0]);
    await waitFor(() => expect(screen.getAllByRole("alert").length).toBeGreaterThan(0));
    expect(calls("/api/bookings", "POST")).toHaveLength(1);

    // Định kỳ: lỗi của đặt một lần biến mất, gửi tới /api/recurring-bookings
    fireEvent.click(screen.getByRole("radio", { name: "Định kỳ hằng tuần" }));
    expect(screen.queryAllByRole("alert")).toHaveLength(0);
    fireEvent.click((await readyButtons(/^Xác nhận đặt 4 buổi$/))[0]);
    await waitFor(() =>
      expect(screen.getAllByText(/Có 1 buổi đã có người đặt/).length).toBeGreaterThan(0),
    );
    expect(calls("/api/recurring-bookings", "POST")).toHaveLength(1);
    expect(calls("/api/bookings", "POST")).toHaveLength(1);
    const body = JSON.parse(String(calls("/api/recurring-bookings", "POST")[0][1]?.body));
    expect(body).toEqual({ courtId: 5, ...RANGE, weeks: 4, expectedTotal: "1800000" });

    // Về Một lần: lỗi của đặt chuỗi biến mất
    fireEvent.click(screen.getByRole("radio", { name: "Một lần" }));
    expect(screen.queryByText(/Có 1 buổi đã có người đặt/)).toBeNull();
    expect(screen.queryAllByRole("alert")).toHaveLength(0);
  });

  it("đặt chuỗi 201 → màn kết quả", async () => {
    routeApi({ createSeries: () => json(201, { data: makeRecurringView() }) });
    renderPage(RECURRING);
    fireEvent.click((await readyButtons(/^Xác nhận đặt 8 buổi$/))[0]);
    await waitFor(() => expect(screen.getByText("Đặt chuỗi định kỳ thành công")).toBeTruthy());
  });

  it("RECURRING_VENUE_LIMIT_REACHED: câu theo mã, khoá nút, có link Xem đơn của tôi", async () => {
    routeApi({ createSeries: () => apiError(422, "RECURRING_VENUE_LIMIT_REACHED") });
    renderPage(RECURRING);
    fireEvent.click((await readyButtons(/^Xác nhận đặt 8 buổi$/))[0]);
    const message =
      "Bạn đã có một chuỗi định kỳ đang hoạt động ở cụm sân này, hãy huỷ chuỗi đó trước khi đặt thêm";
    await waitFor(() => expect(screen.getAllByText(message).length).toBeGreaterThan(0));
    for (const button of confirmButtons(/^Xác nhận đặt 8 buổi$/)) {
      expect((button as HTMLButtonElement).disabled).toBe(true);
    }
    const alert = screen.getAllByRole("alert")[0];
    expect(
      within(alert).getByRole("link", { name: "Xem đơn của tôi →" }).getAttribute("href"),
    ).toBe("/account/bookings");
    // Đổi số tuần: câu báo và khoá vẫn giữ
    fireEvent.change(screen.getByLabelText("Số tuần"), { target: { value: "6" } });
    await waitFor(() => expect(calls("/api/recurring-bookings/preview").length).toBe(2));
    expect(screen.getAllByText(message).length).toBeGreaterThan(0);
    for (const button of confirmButtons(/^Xác nhận đặt 6 buổi$/)) {
      expect((button as HTMLButtonElement).disabled).toBe(true);
    }
  });

  it("RECURRING_DAILY_LIMIT_REACHED: câu theo mã, khoá nút, không Thử lại, không link", async () => {
    routeApi({ createSeries: () => apiError(422, "RECURRING_DAILY_LIMIT_REACHED") });
    renderPage(RECURRING);
    fireEvent.click((await readyButtons(/^Xác nhận đặt 8 buổi$/))[0]);
    await waitFor(() =>
      expect(
        screen.getAllByText("Bạn đã tạo 5 chuỗi định kỳ trong 24 giờ qua, vui lòng thử lại sau")
          .length,
      ).toBeGreaterThan(0),
    );
    for (const button of confirmButtons(/^Xác nhận đặt 8 buổi$/)) {
      expect((button as HTMLButtonElement).disabled).toBe(true);
    }
    expect(screen.queryByRole("button", { name: "Thử lại" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Xem đơn của tôi →" })).toBeNull();
    expect(calls("/api/recurring-bookings", "POST")).toHaveLength(1);
  });

  it("429 ở xem trước: Không lấy được thông tin các buổi + Thử lại gọi lại", async () => {
    let attempt = 0;
    routeApi({
      preview: () => {
        attempt += 1;
        return attempt === 1
          ? apiError(429, "TOO_MANY_REQUESTS")
          : json(200, { data: makePreview(8) });
      },
    });
    renderPage(RECURRING);
    await waitFor(() => expect(screen.getByText("Không lấy được thông tin các buổi")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    await readyButtons(/^Xác nhận đặt 8 buổi$/);
    expect(attempt).toBe(2);
  });
});
