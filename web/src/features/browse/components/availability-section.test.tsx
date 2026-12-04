// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeEventSource, setVisibility } from "@/test/fake-event-source";
import {
  apiErrorResponse,
  jsonResponse,
  makeAvailability,
  makeCells,
} from "../availability-fixtures";
import { IDLE_FALLBACK_MS } from "../use-slots-realtime";
import type { PublicCourt } from "../types";
import { AvailabilitySection } from "./availability-section";
import { CourtSelectionProvider } from "./court-selection";

// realtime-slots TC-J01..J09, L03: làm mới ngầm không skeleton / "Đang tải" / mờ, lỗi ngầm giữ lưới,
// 404 hiện khối lỗi, đổi ngày vẫn báo tải, không thêm vùng đọc.

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(""),
  usePathname: () => "/venues/a",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const COURTS: PublicCourt[] = [
  {
    id: 5,
    name: "Sân 1",
    sport: { id: 2, name: "Pickleball" },
    fromPrice: "120000",
    priceTable: [],
  },
];
const TODAY = "2026-12-10";
const fetchMock = vi.fn<typeof fetch>();
let grid: () => Response;
const gridCalls = () => fetchMock.mock.calls.filter(([i]) => String(i).includes("/availability?"));

const BOOKED = makeAvailability(TODAY, [
  { id: 5, cells: makeCells({ "18:00": "BOOKED", "18:30": "BOOKED" }) },
]);
const FREE = makeAvailability(TODAY, [{ id: 5, cells: makeCells() }]);
const ok = (data: unknown) => () => jsonResponse(200, { data });

function Section({ slug }: { slug: string }) {
  return (
    <CourtSelectionProvider initialId={5}>
      <AvailabilitySection slug={slug} courts={COURTS} />
    </CourtSelectionProvider>
  );
}

const settle = (ms = 0) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const bodies = () => document.body;
const text = () => bodies().textContent ?? "";

async function mountOpen() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <Section slug="a" />
    </QueryClientProvider>,
  );
  await settle(0);
  // Mở luồng (trang rảnh) rồi `ready`
  await settle(IDLE_FALLBACK_MS);
  const es = FakeEventSource.latest();
  es.open();
  act(() => es.emit("ready"));
  await settle(0);
  return { es, client };
}

// Nạp sẵn mã luồng (hook nạp bằng import()): lần đầu cần thời gian thật, không phải thời gian giả
beforeAll(async () => {
  await import("../slots-stream");
});

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"],
  });
  vi.setSystemTime(new Date("2026-12-10T02:00:00.000Z")); // 09:00 giờ VN, thứ Năm
  FakeEventSource.reset();
  vi.stubGlobal("EventSource", FakeEventSource);
  // jsdom không có matchMedia (bảng desktop và useChangedCells hỏi)
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
  );
  setVisibility("visible");
  fetchMock.mockReset();
  grid = ok(FREE);
  fetchMock.mockImplementation(async () => grid());
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Các vùng có chữ mà trình đọc màn hình sẽ đọc khi nội dung đổi. */
const liveRegions = () =>
  [...document.querySelectorAll('[role="alert"], [role="status"], [aria-live]')].filter(
    (el) => (el.textContent ?? "").trim() !== "",
  );

describe("realtime-slots AvailabilitySection", () => {
  it("TC-J01/J02/J03/L03: làm mới ngầm đổi ô, KHÔNG skeleton, KHÔNG 'Đang tải', không mờ, không cuộn, không vùng đọc", async () => {
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
    const intoView = vi.fn();
    Element.prototype.scrollIntoView = intoView;
    const { es } = await mountOpen();
    expect(screen.getAllByText(/18:00/).length).toBeGreaterThan(0);
    expect(screen.queryAllByRole("link", { name: /18:00 Trống/ }).length).toBeGreaterThan(0);
    const live = liveRegions().length;

    grid = ok(BOOKED);
    const radio = () => screen.getAllByRole("radio", { checked: true });
    const checkedBefore = radio().map((r) => r.getAttribute("aria-label"));
    let sawLoading = false;
    const observer = new MutationObserver(() => {
      if (/Đang tải lịch sân/.test(text())) sawLoading = true;
    });
    observer.observe(document.body, { subtree: true, childList: true, characterData: true });
    act(() => es.emit("slots", { scope: "dates", dates: [TODAY] }));
    await settle(1000);
    observer.disconnect();

    // Ô 18:00 và 18:30 của Sân 1 thành "Đã đặt" (mobile + desktop cùng có trong DOM)
    expect(screen.queryAllByRole("link", { name: /18:00 Trống/ })).toHaveLength(0);
    const cellText = (start: string) =>
      within(screen.getByRole("list", { name: "Giờ của Sân 5" }))
        .getByText(start)
        .closest("li")?.textContent;
    expect(cellText("18:00")).toContain("Đã đặt");
    expect(cellText("18:30")).toContain("Đã đặt");
    expect(cellText("19:00")).toContain("Trống");
    expect(sawLoading).toBe(false);
    expect(text()).not.toContain("Đang tải lịch sân");
    expect(document.querySelector('[aria-busy="true"], .opacity-50')).toBeNull();
    // Ngày, sân con giữ nguyên; không cuộn
    expect(radio().map((r) => r.getAttribute("aria-label"))).toEqual(checkedBefore);
    expect(scrollTo).not.toHaveBeenCalled();
    expect(intoView).not.toHaveBeenCalled();
    // Không thêm vùng live nào có chữ
    expect(liveRegions().length).toBe(live);
    expect(screen.getByTestId("grid-freshness").textContent).toMatch(
      /^Lịch tự cập nhật\. Cập nhật lúc \d{2}:\d{2}$/,
    );
  });

  it("TC-J05: ô Đã đặt về Trống thì thành link tới /booking/new; ô Đã qua / Nghỉ không thành link", async () => {
    grid = ok(
      makeAvailability(TODAY, [
        {
          id: 5,
          cells: makeCells({
            "18:00": "BOOKED",
            "18:30": "BOOKED",
            "06:00": "PAST",
            "07:00": "UNAVAILABLE",
          }),
        },
      ]),
    );
    const { es } = await mountOpen();
    expect(screen.queryAllByRole("link", { name: /18:00 Trống/ })).toHaveLength(0);
    grid = ok(
      makeAvailability(TODAY, [
        { id: 5, cells: makeCells({ "06:00": "PAST", "07:00": "UNAVAILABLE" }) },
      ]),
    );
    act(() => es.emit("slots", { scope: "venue" }));
    await settle(1000);
    const links = screen.getAllByRole("link", { name: /18:00 Trống/ });
    expect(links[0].getAttribute("href")).toBe(
      "/booking/new?courtId=5&date=2026-12-10&start=18:00",
    );
    expect(screen.queryAllByRole("link", { name: /06:00 Đã qua/ })).toHaveLength(0);
    expect(screen.queryAllByRole("link", { name: /07:00 Nghỉ/ })).toHaveLength(0);
  });

  it("TC-J06: làm mới ngầm lỗi 500 → giữ lưới cũ, không skeleton, không khối lỗi, không alert", async () => {
    const { es } = await mountOpen();
    grid = () => apiErrorResponse(500, "INTERNAL_ERROR");
    act(() => es.emit("slots", { scope: "venue" }));
    await settle(1000);
    expect(screen.queryAllByRole("link", { name: /18:00 Trống/ }).length).toBeGreaterThan(0);
    expect(liveRegions()).toHaveLength(0);
    expect(text()).not.toContain("Không tải được lịch sân");
    expect(text()).not.toContain("Thử lại");
  });

  it("TC-J06: lỗi mạng cũng im lặng", async () => {
    const { es } = await mountOpen();
    fetchMock.mockImplementation(async () => {
      throw new TypeError("Failed to fetch");
    });
    act(() => es.emit("slots", { scope: "venue" }));
    await settle(1000);
    expect(screen.queryAllByRole("link", { name: /18:00 Trống/ }).length).toBeGreaterThan(0);
    expect(liveRegions()).toHaveLength(0);
  });

  it("TC-J07: làm mới ngầm trả 404 VENUE_NOT_FOUND → hiện khối lỗi lưới hiện có, không giữ lưới cũ", async () => {
    const { es } = await mountOpen();
    grid = () => apiErrorResponse(404, "VENUE_NOT_FOUND");
    act(() => es.emit("slots", { scope: "venue" }));
    await settle(1000);
    expect(screen.getByText("Cụm sân không còn nhận đặt")).toBeTruthy();
    expect(screen.queryAllByRole("link", { name: /18:00 Trống/ })).toHaveLength(0);
  });

  it("TC-J08: 400 ngày không hợp lệ theo useDateRecovery (về 'hôm nay' của API)", async () => {
    const { es } = await mountOpen();
    grid = () => apiErrorResponse(400, "BAD_REQUEST", [{ today: "2026-12-11" }]);
    act(() => es.emit("slots", { scope: "venue" }));
    await settle(1000);
    fetchMock.mockImplementation(async (input) => {
      const date = new URL(String(input), "http://web.test").searchParams.get("date") ?? "";
      return jsonResponse(200, { data: makeAvailability(date) });
    });
    await settle(1000);
    expect(gridCalls().some(([i]) => String(i).includes("date=2026-12-11"))).toBe(true);
  });

  it("TC-J04: ĐỔI NGÀY vẫn báo đang tải như hiện nay (lưới cũ mờ + 'Đang tải lịch sân')", async () => {
    await mountOpen();
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    fetchMock.mockImplementation(async (input) => {
      await gate;
      const date = new URL(String(input), "http://web.test").searchParams.get("date") ?? "";
      return jsonResponse(200, { data: makeAvailability(date) });
    });
    const radios = screen.getAllByRole("radio");
    act(() => radios[1].click());
    await settle(0);
    const heading = screen.getByRole("heading", { name: "Lịch sân" }).parentElement as HTMLElement;
    expect(within(heading).getByRole("status").textContent).toContain("Đang tải lịch sân");
    expect(document.querySelector(".opacity-50")).not.toBeNull();
    release();
    await settle(0);
    expect(within(heading).getByRole("status").textContent).toBe("");
  });

  it("TC-J09: lần tải đầu: skeleton → dữ liệu; lỗi có 'Thử lại'; rỗng có hướng dẫn", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    fetchMock.mockImplementation(async () => {
      await gate;
      return grid();
    });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const view = render(
      <QueryClientProvider client={client}>
        <Section slug="a" />
      </QueryClientProvider>,
    );
    expect(screen.getByRole("status", { name: "Đang tải lịch sân" })).toBeTruthy();
    grid = () => apiErrorResponse(500, "INTERNAL_ERROR");
    release();
    await settle(0);
    expect(screen.getByRole("button", { name: /Thử lại/ })).toBeTruthy();
    view.unmount();

    grid = ok(makeAvailability(TODAY, []));
    fetchMock.mockImplementation(async () => grid());
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <Section slug="b" />
      </QueryClientProvider>,
    );
    await settle(0);
    expect(screen.getByText("Cụm sân tạm thời chưa có sân nhận đặt")).toBeTruthy();
  });

  it("TC-J10 (tích hợp): chưa mở luồng chỉ ghi giờ cập nhật; luồng không nối được → 'Lịch tự làm mới mỗi phút'", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <Section slug="a" />
      </QueryClientProvider>,
    );
    await settle(0);
    expect(screen.getByTestId("grid-freshness").textContent).toMatch(/^Cập nhật lúc \d{2}:\d{2}$/);
    await settle(IDLE_FALLBACK_MS);
    FakeEventSource.latest().fail(2); // 503 / 429
    await settle(0);
    expect(screen.getByTestId("grid-freshness").textContent).toMatch(
      /^Lịch tự làm mới mỗi phút\. Cập nhật lúc \d{2}:\d{2}$/,
    );
    expect(liveRegions()).toHaveLength(0);
  });
});
