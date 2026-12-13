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

// Mỗi test render cả trang đặt sân + nhiều lần gọi giả: chậm khi máy bận, nên nới hạn thời gian mặc định
vi.setConfig({ testTimeout: 30_000 });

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
  birthDate: null,
  gender: null,
  avatarUrl: null,
  coverUrl: null,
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
// Vùng thông báo mất giờ (realtime-slots) luôn có trong DOM, lúc rỗng cũng là role="alert": chỉ đếm khối có chữ
const filledAlerts = () =>
  screen.queryAllByRole("alert").filter((el) => (el.textContent ?? "").trim() !== "");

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
    await waitFor(() => expect(filledAlerts().length).toBeGreaterThan(0));
    expect(calls("/api/bookings", "POST")).toHaveLength(1);

    // Định kỳ: lỗi của đặt một lần biến mất, gửi tới /api/recurring-bookings
    fireEvent.click(screen.getByRole("radio", { name: "Định kỳ hằng tuần" }));
    expect(filledAlerts()).toHaveLength(0);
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
    expect(filledAlerts()).toHaveLength(0);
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
    const alert = filledAlerts()[0];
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

// ui-polish đợt 3: thanh tiến trình, thanh tóm tắt, trang thành công, gợi ý giờ khi trùng
const BOOKING_201 = {
  id: 42,
  courtId: 5,
  ...RANGE,
  totalPrice: "450000",
  status: "CONFIRMED",
  court: { id: 5, name: "Sân 1", sport: { id: 2, name: "Pickleball" } },
  venue: { id: 1, slug: "sao-mai", name: "CLB Pickleball Sao Mai", address: "1 Đường A, Quận 3" },
};

/** Sau khi `conflicted.value` bật, lưới có 18:00–19:30 đã đặt (như thật sau khi người khác đặt trước). */
function routeWithConflict(conflicted: { value: boolean }, extraBusy: readonly string[] = []) {
  routeApi({ createOnce: () => apiError(409, "BOOKING_CONFLICT") });
  const base = fetchMock.getMockImplementation();
  fetchMock.mockImplementation(async (input, init) => {
    const url = new URL(String(input), "http://web.test");
    if (url.pathname === "/api/venues/sao-mai/availability" && conflicted.value) {
      const busy = ["18:00", "18:30", "19:00", ...extraBusy];
      const body = availability(url.searchParams.get("date") ?? "");
      body.courts[0].cells = body.courts[0].cells.map((c) =>
        busy.includes(c.start) ? { ...c, status: "BOOKED" as const } : c,
      );
      return json(200, { data: body });
    }
    if (init?.method === "POST" && url.pathname === "/api/bookings") conflicted.value = true;
    return base!(input, init);
  });
}

describe("BookingPage – đợt 3", () => {
  const currentStep = () =>
    document.querySelector('[aria-label="Tiến trình đặt sân"] [aria-current="step"]')?.textContent;

  it("thanh tiến trình: Chọn giờ → Xác nhận → Xong theo trạng thái", async () => {
    routeApi({ createOnce: () => json(201, { data: BOOKING_201 }) });
    renderPage("courtId=5&date=2026-11-17");
    await waitFor(() => expect(currentStep()).toContain("Chọn giờ"));
    cleanup();
    routeApi({ createOnce: () => json(201, { data: BOOKING_201 }) });
    renderPage(ONCE);
    await waitFor(() => expect(currentStep()).toContain("Xác nhận"));
    fireEvent.click((await readyButtons(/^Xác nhận đặt sân$/))[0]);
    await waitFor(() => expect(screen.getByText("Đặt sân thành công")).toBeTruthy());
    expect(currentStep()).toContain("Xong");
    // Trang thành công: thanh tiến trình và khối thành công cùng một cột giữa rộng 560px
    const column = document.querySelector('[aria-label="Tiến trình đặt sân"]')?.parentElement;
    expect(column?.className).toContain("lg:mx-auto");
    expect(column?.className).toContain("lg:max-w-[560px]");
    expect(column?.textContent).toContain("Đặt sân thành công");
  });

  it("thanh đáy có dòng tóm tắt sân · ngày · giờ", async () => {
    routeApi();
    const { container } = renderPage(ONCE);
    await readyButtons(/^Xác nhận đặt sân$/);
    const summary = container.querySelector('[data-testid="bar-summary"]');
    expect(summary?.textContent).toBe("Sân 1 · T3 17/11 · 18:00–19:30");
  });

  it("thành công: mã đơn #000042, Thêm vào lịch tải .ics bằng Blob, Chỉ đường mở Maps", async () => {
    routeApi({ createOnce: () => json(201, { data: BOOKING_201 }) });
    const createObjectURL = vi.fn(() => "blob:x");
    const revokeObjectURL = vi.fn();
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL, revokeObjectURL }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    renderPage(ONCE);
    fireEvent.click((await readyButtons(/^Xác nhận đặt sân$/))[0]);
    await waitFor(() => expect(screen.getByText("#000042")).toBeTruthy());

    const maps = screen.getByRole("link", { name: /Chỉ đường/ });
    expect(maps.getAttribute("href")).toBe(
      "https://www.google.com/maps/search/?api=1&query=1%20%C4%90%C6%B0%E1%BB%9Dng%20A%2C%20Qu%E1%BA%ADn%203",
    );
    expect(maps.getAttribute("target")).toBe("_blank");
    expect(maps.getAttribute("rel")).toBe("noopener noreferrer");

    fireEvent.click(screen.getByRole("button", { name: "Thêm vào lịch" }));
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    const blob = (createObjectURL.mock.calls[0] as unknown as [Blob])[0];
    expect(click).toHaveBeenCalledTimes(1);
    expect(blob.type).toContain("text/calendar");
    const text = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.readAsText(blob);
    });
    expect(text).toContain("UID:booking-000042@sports-facility.local");
    expect(text).toContain("DTSTART:20261117T110000Z");
    expect(calls("/api/bookings", "POST")).toHaveLength(1); // không gọi máy chủ để tạo .ics
    click.mockRestore();
  });

  it("409 BOOKING_CONFLICT: gợi ý giờ gần nhất, bấm gợi ý điền sẵn form, không tự gửi", async () => {
    const state = { value: false };
    routeWithConflict(state);
    renderPage(ONCE);
    fireEvent.click((await readyButtons(/^Xác nhận đặt sân$/))[0]);
    await waitFor(() => expect(screen.getByText("Giờ trống gần nhất")).toBeTruthy());
    const region = screen.getByRole("region", { name: "Giờ trống gần nhất" });
    const options = within(region).getAllByRole("button");
    expect(options).toHaveLength(3);
    // 90 phút, giờ bận 18:00–19:30: 16:30–18:00 (cách 90) và 19:30–21:00 (cách 90), rồi 16:00
    expect(options[0].textContent).toContain("16:30–18:00");
    expect(options[1].textContent).toContain("19:30–21:00");
    expect(calls("/api/bookings", "POST")).toHaveLength(1);

    fireEvent.click(options[1]);
    await waitFor(() => expect(screen.queryByText("Giờ trống gần nhất")).toBeNull());
    await waitFor(() =>
      expect(new URLSearchParams(window.location.search).get("start")).toBe("19:30"),
    );
    expect(calls("/api/bookings", "POST")).toHaveLength(1);
  });

  it("TC-393 (seasonal-themes): 409 ở mức SITE_FX không hiện màn thành công, không confetti, không ghi khoá", async () => {
    const html = document.documentElement;
    html.setAttribute("data-season", "noel");
    html.setAttribute("data-season-scope", "site_fx");
    sessionStorage.clear();
    try {
      routeWithConflict({ value: false });
      renderPage(ONCE);
      fireEvent.click((await readyButtons(/^Xác nhận đặt sân$/))[0]);
      await waitFor(() =>
        expect(screen.getAllByText(/Khung giờ này đã có người đặt/).length).toBeGreaterThan(0),
      );
      expect(screen.queryByText(/^Mã đơn #/)).toBeNull();
      expect(document.querySelector("[data-season-confetti]")).toBeNull();
      expect(Object.keys(sessionStorage).filter((k) => k.startsWith("sfc-confetti:"))).toEqual([]);
    } finally {
      html.removeAttribute("data-season");
      html.removeAttribute("data-season-scope");
    }
  });

  it("409 mà không còn giờ trống: giữ thông báo cũ + link Xem lịch sân", async () => {
    const state = { value: false };
    // Kín hết ngày
    const all = Array.from({ length: 32 }, (_, i) => minutesToHhmm(6 * 60 + i * 30));
    routeWithConflict(state, all);
    renderPage(ONCE);
    fireEvent.click((await readyButtons(/^Xác nhận đặt sân$/))[0]);
    await waitFor(() =>
      expect(screen.getAllByText(/Khung giờ này đã có người đặt/).length).toBeGreaterThan(0),
    );
    await waitFor(() =>
      expect(screen.getAllByRole("link", { name: "Xem lịch sân →" }).length).toBeGreaterThan(0),
    );
    expect(screen.queryByText("Giờ trống gần nhất")).toBeNull();
    expect(screen.getAllByRole("link", { name: "Xem lịch sân →" })[0].getAttribute("href")).toBe(
      "/venues/sao-mai?date=2026-11-17",
    );
  });
});
