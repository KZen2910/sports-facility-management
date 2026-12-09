// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { calBooking, calCourt, calendarResponse } from "../fixtures";
import { AdminCalendarPage } from "./admin-calendar-page";

// admin-bookings TC-110 (bắt buộc): không cụm, cụm không sân, tuần trống, lỗi, tải, 1280px bảng
// tuần / 375px dải ngày + ScheduleGrid, ?venueId sai, 404, "Tuần này" theo serverTime, bấm khối.

const refresh = vi.fn();
let search = new URLSearchParams();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh }),
  useSearchParams: () => search,
}));
const toastError = vi.fn();
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: (m: string) => toastError(m) } }));

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const venueItem = (id: number, name: string) => ({
  id,
  name,
  slug: `cum-${id}`,
  address: "x",
  openTime: "06:00",
  closeTime: "23:00",
  isActive: true,
  courtCount: 1,
  activeCourtCount: 1,
});
const venuesOf = (items: ReturnType<typeof venueItem>[]) => ({
  data: items,
  meta: { page: 1, pageSize: 50, total: items.length, totalPages: 1 },
});
const TWO_VENUES = venuesOf([venueItem(2, "Cụm ABC"), venueItem(4, "Cụm XYZ")]);

const fetchMock = vi.fn<typeof fetch>();
const requests: string[] = [];
const pushState = vi.spyOn(window.history, "pushState");
const replaceState = vi.spyOn(window.history, "replaceState");

function serve(
  venues: unknown,
  calendar: (url: string) => Response | Promise<Response> = () => json(200, calendarResponse()),
) {
  fetchMock.mockImplementation(async (input) => {
    const url = String(input);
    requests.push(url);
    if (url.startsWith("/api/admin/venues?")) return json(200, venues);
    return calendar(url);
  });
}

function setup(query = "", wide = true) {
  search = new URLSearchParams(query);
  vi.stubGlobal(
    "matchMedia",
    (q: string) =>
      ({
        matches: wide && q.includes("min-width"),
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <AdminCalendarPage />
    </QueryClientProvider>,
  );
}

const calendarCalls = () => requests.filter((u) => u.startsWith("/api/admin/calendar"));

beforeEach(() => {
  [refresh, toastError, fetchMock].forEach((f) => f.mockReset());
  pushState.mockClear();
  replaceState.mockClear();
  requests.length = 0;
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("TC-110 trạng thái lịch", () => {
  it("không có cụm nào → 'Chưa có cụm sân' + link /admin/venues, không gọi lịch", async () => {
    serve(venuesOf([]));
    setup();
    await screen.findByText("Chưa có cụm sân");
    expect(screen.getByRole("link", { name: "Quản lý cụm sân" }).getAttribute("href")).toBe(
      "/admin/venues",
    );
    expect(calendarCalls()).toHaveLength(0);
  });

  it("cụm không có sân con → 'Cụm sân này chưa có sân con'", async () => {
    serve(TWO_VENUES, () =>
      json(
        200,
        calendarResponse({ courts: [], summary: { total: 0, checkedIn: 0, totalAmount: "0" } }),
      ),
    );
    setup("venueId=2&week=2026-11-23");
    expect(await screen.findByText("Cụm sân này chưa có sân con")).toBeTruthy();
  });

  it("tuần trống → bảng + 'Tuần này chưa có đơn nào ở cụm này'", async () => {
    const empty = calendarResponse();
    empty.data.courts = empty.data.courts.map((c) => ({ ...c, bookings: [] }));
    empty.data.summary = { total: 0, checkedIn: 0, totalAmount: "0" };
    serve(TWO_VENUES, () => json(200, empty));
    setup("venueId=2&week=2026-11-23");
    expect(await screen.findByText("Tuần này chưa có đơn nào ở cụm này")).toBeTruthy();
    expect(screen.getByTestId("week-table")).toBeTruthy();
  });

  it("đang tải: skeleton; lỗi 500 → 'Không tải được lịch' + Thử lại", async () => {
    serve(TWO_VENUES, () => json(500, { error: { code: "INTERNAL_ERROR", message: "x" } }));
    setup("venueId=2&week=2026-11-23");
    expect(screen.getByTestId("calendar-skeleton")).toBeTruthy();
    await screen.findByText("Không tải được lịch");
    const before = calendarCalls().length;
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    await waitFor(() => expect(calendarCalls().length).toBe(before + 1));
  });
});

describe("TC-110 có dữ liệu", () => {
  it("1280px: bảng tuần hàng = sân, cột T2 23/11…, hôm nay aria-current, khối đơn, tóm tắt, một h1", async () => {
    serve(TWO_VENUES);
    setup("venueId=2&week=2026-11-23");
    const table = await screen.findByTestId("week-table");
    const headers = within(table)
      .getAllByRole("columnheader")
      .map((h) => h.textContent);
    expect(headers.slice(0, 2)).toEqual(["Sân", "T2 23/11, hôm nay"]);
    expect(headers[7]).toBe("CN 29/11");
    expect(table.querySelector('[aria-current="date"]')?.textContent).toContain("T2 23/11");
    expect(within(table).getByText("Ngừng hoạt động")).toBeTruthy();
    const block = table.querySelector<HTMLButtonElement>('[data-booking-id="201"]');
    expect(block?.textContent).toContain("18:00 – 19:30 · Nguyễn Văn An");
    expect(block?.textContent).toContain("Đã xác nhận");
    expect(
      screen.getByText("41 đơn · Đã nhận sân 12 · Tạm tính 15.300.000 ₫", {
        normalizer: (s) => s.replace(/\s/g, " "),
      }),
    ).toBeTruthy();
    expect(screen.getByText("Chưa phải doanh thu")).toBeTruthy();
    expect(screen.getByText("23/11 – 29/11/2026")).toBeTruthy();
    expect(screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent)).toEqual([
      "Lịch tổng",
    ]);
  });

  it("375px: dải 7 nút aria-pressed (mặc định hôm nay) + ScheduleGrid của staff; đổi ngày ghi ?day", async () => {
    serve(TWO_VENUES);
    setup("venueId=2&week=2026-11-23", false);
    const strip = await screen.findByTestId("day-strip");
    const buttons = within(strip).getAllByRole("button");
    expect(buttons).toHaveLength(7);
    expect(buttons[0].getAttribute("aria-pressed")).toBe("true");
    expect(buttons[0].textContent).toBe("T2 23, Thứ Hai, 23/11/2026, hôm nay");
    expect(screen.getByTestId("schedule-scroller")).toBeTruthy();
    expect(document.querySelector('[data-booking-id="201"]')).not.toBeNull();
    expect(document.querySelector('[data-booking-id="202"]')).toBeNull(); // Thứ Tư
    fireEvent.click(buttons[2]);
    expect(replaceState).toHaveBeenLastCalledWith(
      null,
      "",
      "/admin/calendar?venueId=2&week=2026-11-23&day=2026-11-25",
    );
  });

  it("375px: tuần khác (không chứa hôm nay) → mặc định Thứ Hai", async () => {
    serve(TWO_VENUES, () =>
      json(200, calendarResponse({ weekStart: "2026-11-30" }, "2026-11-23T02:00:00.000Z")),
    );
    setup("venueId=2&week=2026-11-30", false);
    const strip = await screen.findByTestId("day-strip");
    expect(within(strip).getAllByRole("button")[0].getAttribute("aria-pressed")).toBe("true");
  });

  it("bấm khối đơn → ?bookingId=", async () => {
    serve(TWO_VENUES);
    setup("venueId=2&week=2026-11-23");
    const table = await screen.findByTestId("week-table");
    fireEvent.click(table.querySelector<HTMLButtonElement>('[data-booking-id="201"]')!);
    expect(replaceState).toHaveBeenLastCalledWith(
      null,
      "",
      "/admin/calendar?venueId=2&week=2026-11-23&bookingId=201",
    );
  });
});

describe("TC-110 chọn cụm, tuần", () => {
  it("?venueId sai → cụm đầu, replaceState; thiếu week → API tự tính, URL ghi weekStart", async () => {
    serve(TWO_VENUES);
    setup("venueId=abc");
    await screen.findByTestId("week-table");
    expect(calendarCalls()[0]).toBe("/api/admin/calendar?venueId=2");
    await waitFor(() =>
      expect(replaceState).toHaveBeenCalledWith(
        null,
        "",
        "/admin/calendar?venueId=2&week=2026-11-23",
      ),
    );
  });

  it("?week giữa tuần → gọi API Thứ Hai", async () => {
    serve(TWO_VENUES);
    setup("venueId=2&week=2026-11-26");
    await screen.findByTestId("week-table");
    expect(calendarCalls()[0]).toBe("/api/admin/calendar?venueId=2&week=2026-11-23");
  });

  it("API 404 → toast 'Không tìm thấy cụm sân' + về cụm mặc định", async () => {
    serve(TWO_VENUES, (url) =>
      url.includes("venueId=9")
        ? json(404, { error: { code: "VENUE_NOT_FOUND", message: "x" } })
        : json(200, calendarResponse()),
    );
    setup("venueId=9&week=2026-11-23");
    await waitFor(() => expect(toastError).toHaveBeenCalledWith("Không tìm thấy cụm sân"));
    expect(replaceState).toHaveBeenCalledWith(
      null,
      "",
      "/admin/calendar?venueId=2&week=2026-11-23",
    );
  });

  it("API 404 và không còn cụm nào khác để về → báo lỗi + Thử lại, không skeleton mãi", async () => {
    serve(venuesOf([venueItem(2, "Cụm ABC")]), () =>
      json(404, { error: { code: "VENUE_NOT_FOUND", message: "x" } }),
    );
    setup("venueId=2&week=2026-11-23");
    await waitFor(() => expect(toastError).toHaveBeenCalledWith("Không tìm thấy cụm sân"));
    expect(await screen.findByText("Không tải được lịch")).toBeTruthy();
    expect(screen.getByText("Không tìm thấy cụm sân")).toBeTruthy();
    expect(screen.queryByTestId("calendar-skeleton")).toBeNull();
    expect(replaceState).not.toHaveBeenCalledWith(null, "", expect.stringContaining("venueId=2"));
    const before = calendarCalls().length;
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    await waitFor(() => expect(calendarCalls().length).toBe(before + 1));
  });

  it("Tuần trước / sau; 'Tuần này' theo serverTime (không theo đồng hồ máy)", async () => {
    // Máy chủ: 10/12/2026 (tuần 07/12); lịch đang xem tuần 23/11
    serve(TWO_VENUES, () => json(200, calendarResponse({}, "2026-12-10T05:00:00.000Z")));
    setup("venueId=2&week=2026-11-23");
    await screen.findByTestId("week-table");
    fireEvent.click(screen.getByRole("button", { name: "Tuần trước" }));
    expect(pushState).toHaveBeenLastCalledWith(
      null,
      "",
      "/admin/calendar?venueId=2&week=2026-11-16",
    );
    fireEvent.click(screen.getByRole("button", { name: "Tuần sau" }));
    expect(pushState).toHaveBeenLastCalledWith(
      null,
      "",
      "/admin/calendar?venueId=2&week=2026-11-30",
    );
    fireEvent.click(screen.getByRole("button", { name: "Tuần này" }));
    expect(pushState).toHaveBeenLastCalledWith(
      null,
      "",
      "/admin/calendar?venueId=2&week=2026-12-07",
    );
  });

  it("đổi cụm → pushState cụm mới, giữ tuần", async () => {
    serve(TWO_VENUES);
    setup("venueId=2&week=2026-11-23");
    await screen.findByTestId("week-table");
    fireEvent.change(screen.getByLabelText("Cụm sân"), { target: { value: "4" } });
    expect(pushState).toHaveBeenLastCalledWith(
      null,
      "",
      "/admin/calendar?venueId=4&week=2026-11-23",
    );
  });
});

// admin-calendar-dnd TC-147 (AC-02.3, BR-15) và TC-151 (4 trạng thái sau khi thêm kéo thả).
describe("TC-147 < 1024px không kéo thả", () => {
  it("375px: không bảng tuần, không DndContext, không tay kéo; bấm khối vẫn mở chi tiết", async () => {
    serve(TWO_VENUES);
    setup("venueId=2&week=2026-11-23", false);
    await screen.findByTestId("day-strip");
    expect(screen.queryByTestId("week-table")).toBeNull();
    expect(document.querySelector('[id^="DndDescribedBy"]')).toBeNull();
    expect(document.querySelector('[aria-roledescription="đơn kéo được"]')).toBeNull();
    expect(document.querySelector("svg.lucide-grip-vertical")).toBeNull();
    fireEvent.click(document.querySelector<HTMLElement>('[data-booking-id="201"]')!);
    expect(replaceState).toHaveBeenLastCalledWith(
      null,
      "",
      "/admin/calendar?venueId=2&week=2026-11-23&day=2026-11-23&bookingId=201",
    );
  });

  it("375px: đơn đã dời có nhãn 'Đã dời' ở lưới ngày (BR-02), đơn chưa dời thì không", async () => {
    serve(TWO_VENUES, () =>
      json(
        200,
        calendarResponse({
          courts: [
            calCourt({}, [
              calBooking({
                id: 201,
                startAt: "2026-11-23T11:00:00.000Z",
                endAt: "2026-11-23T12:30:00.000Z",
                moved: true,
              }),
              calBooking({
                id: 203,
                startAt: "2026-11-23T13:00:00.000Z",
                endAt: "2026-11-23T14:30:00.000Z",
              }),
            ]),
          ],
        }),
      ),
    );
    setup("venueId=2&week=2026-11-23", false);
    await screen.findByTestId("day-strip");
    const moved = document.querySelector<HTMLElement>('[data-booking-id="201"]')!;
    const other = document.querySelector<HTMLElement>('[data-booking-id="203"]')!;
    expect(within(moved).getByTestId("booking-extra-label").textContent).toBe("Đã dời");
    expect(within(other).queryByTestId("booking-extra-label")).toBeNull();
  });

  it("≥ 1024px: có DndContext, khối canMove có tay kéo, khối canMove=false thì không", async () => {
    serve(TWO_VENUES);
    setup("venueId=2&week=2026-11-23", true);
    await screen.findByTestId("week-table");
    expect(document.querySelector('[id^="DndDescribedBy"]')).not.toBeNull();
    const draggable = document.querySelector('[data-booking-id="201"]');
    const locked = document.querySelector('[data-booking-id="202"]');
    expect(draggable?.getAttribute("aria-roledescription")).toBe("đơn kéo được");
    expect(draggable?.querySelector("svg.lucide-grip-vertical")).not.toBeNull();
    expect(locked?.hasAttribute("aria-roledescription")).toBe(false);
    expect(locked?.querySelector("svg.lucide-grip-vertical")).toBeNull();
  });
});

describe("TC-151 bốn trạng thái của lịch tuần", () => {
  it("tải (skeleton) → lỗi (Thử lại, không mã HTTP) → rỗng → có dữ liệu", async () => {
    // Lỗi
    serve(TWO_VENUES, () => json(500, { error: { code: "INTERNAL_ERROR", message: "x" } }));
    const first = setup("venueId=2&week=2026-11-23");
    expect(screen.getByTestId("calendar-skeleton")).toBeTruthy();
    await screen.findByText("Không tải được lịch");
    expect(screen.getByRole("button", { name: "Thử lại" })).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/\b500\b|INTERNAL/);
    first.unmount();

    // Rỗng
    const empty = calendarResponse();
    empty.data.courts = empty.data.courts.map((c) => ({ ...c, bookings: [] }));
    empty.data.summary = { total: 0, checkedIn: 0, totalAmount: "0" };
    serve(TWO_VENUES, () => json(200, empty));
    const second = setup("venueId=2&week=2026-11-23");
    expect(await screen.findByText("Tuần này chưa có đơn nào ở cụm này")).toBeTruthy();
    second.unmount();

    // Có dữ liệu
    serve(TWO_VENUES);
    setup("venueId=2&week=2026-11-23");
    const table = await screen.findByTestId("week-table");
    expect(table.querySelector('[data-booking-id="201"]')).not.toBeNull();
  });
});
