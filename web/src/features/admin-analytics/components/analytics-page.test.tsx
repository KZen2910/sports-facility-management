// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { venueItem, venuesPage } from "@/features/admin-dashboard/fixtures";
import {
  breakdownData,
  customersData,
  occupancyData,
  summaryData,
  timeseriesData,
  wrap,
} from "../fixtures";
import { AnalyticsPage } from "./analytics-page";

// admin-analytics TC-1223 (URL mặc định), TC-1227 (404 cụm / môn), TC-1228 (chưa có cụm), TC-1243
// (mỗi khối độc lập), TC-1244 (làm mới, không tự làm mới), TC-1245 (401 / 403), TC-1239 (ẩn theo cụm)

const nav = vi.hoisted(() => {
  let search = new URLSearchParams();
  const listeners = new Set<() => void>();
  return {
    get: () => search,
    set: (query: string) => {
      search = new URLSearchParams(query);
      listeners.forEach((l) => l());
    },
    subscribe: (l: () => void) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    push: vi.fn(),
    refresh: vi.fn(),
    toastError: vi.fn(),
  };
});

vi.mock("next/navigation", async () => {
  const { useSyncExternalStore } = await import("react");
  return {
    useRouter: () => ({ push: nav.push, replace: vi.fn(), refresh: nav.refresh }),
    useSearchParams: () => useSyncExternalStore(nav.subscribe, nav.get, nav.get),
  };
});
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: (m: string) => nav.toastError(m) },
}));

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const apiError = (status: number, code: string) => json(status, { error: { code, message: "x" } });

type Api = "summary" | "timeseries" | "breakdown" | "occupancy" | "customers" | "venues" | "sports";
const PATHS: Record<Api, string> = {
  summary: "/api/admin/analytics/summary",
  timeseries: "/api/admin/analytics/timeseries",
  breakdown: "/api/admin/analytics/breakdown",
  occupancy: "/api/admin/analytics/occupancy",
  customers: "/api/admin/analytics/customers",
  venues: "/api/admin/venues",
  sports: "/api/admin/sports",
};
const apiOf = (url: string): Api => {
  const found = (Object.keys(PATHS) as Api[]).find((a) => url.split("?")[0] === PATHS[a]);
  if (!found) throw new Error(`URL lạ ${url}`);
  return found;
};

const VENUES = venuesPage([venueItem(3, "Cụm Sao Mai"), venueItem(2, "Cụm Ánh Dương")]);
const defaults: Record<Api, () => unknown> = {
  summary: () => wrap(summaryData()),
  timeseries: () => wrap(timeseriesData()),
  breakdown: () => wrap(breakdownData()),
  occupancy: () => wrap(occupancyData()),
  customers: () => wrap(customersData()),
  venues: () => VENUES,
  sports: () => ({
    data: [{ id: 1, name: "Pickleball", isActive: true, courtCount: 2, activeCourtCount: 2 }],
  }),
};

const fetchMock = vi.fn<typeof fetch>();
const requests: { url: string; init?: RequestInit }[] = [];
let handlers: Partial<Record<Api, (url: string) => Response | Promise<Response>>> = {};
const callsOf = (api: Api) => requests.filter((r) => apiOf(r.url) === api);

const realPush = window.history.pushState.bind(window.history);
const realReplace = window.history.replaceState.bind(window.history);
const syncUrl = (url: string | URL | null | undefined) => {
  const text = String(url ?? "");
  nav.set(text.includes("?") ? text.slice(text.indexOf("?") + 1) : "");
};
const pushState = vi.spyOn(window.history, "pushState").mockImplementation((d, u, url) => {
  realPush(d, u, url);
  syncUrl(url);
});
const replaceState = vi.spyOn(window.history, "replaceState").mockImplementation((d, u, url) => {
  realReplace(d, u, url);
  syncUrl(url);
});

let client: QueryClient;
function setup(query = "") {
  realReplace(null, "", query ? `/admin/analytics?${query}` : "/admin/analytics");
  nav.set(query);
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <AnalyticsPage />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  // Đồng hồ: Thứ Hai 14/12/2026 10:00 giờ VN (chỉ giả Date, không giả timer)
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-14T03:00:00Z") });
  [fetchMock, nav.push, nav.refresh, nav.toastError].forEach((f) => f.mockReset());
  pushState.mockClear();
  replaceState.mockClear();
  requests.length = 0;
  handlers = {};
  fetchMock.mockImplementation(async (input, init) => {
    const url = String(input);
    requests.push({ url, init });
    const api = apiOf(url);
    return handlers[api]?.(url) ?? json(200, defaults[api]());
  });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const loaded = () => screen.findByText("Khách mới 12 · Khách quay lại 30");

describe("TC-1223 mở trang không tham số", () => {
  it("ghi URL mặc định, đúng một h1 'Thống kê', gọi 5 API song song với no-store", async () => {
    setup();
    await loaded();
    expect(replaceState).toHaveBeenCalledWith(
      null,
      "",
      "/admin/analytics?from=2026-11-15&to=2026-12-14&group=day",
    );
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Thống kê");
    expect(
      requests
        .map((r) => r.url)
        .filter((u) => !u.includes("venues") && !u.includes("sports"))
        .sort(),
    ).toEqual([
      "/api/admin/analytics/breakdown?from=2026-11-15&to=2026-12-14",
      "/api/admin/analytics/customers?from=2026-11-15&to=2026-12-14&group=day",
      "/api/admin/analytics/occupancy?from=2026-11-15&to=2026-12-14",
      "/api/admin/analytics/summary?from=2026-11-15&to=2026-12-14",
      "/api/admin/analytics/timeseries?from=2026-11-15&to=2026-12-14&group=day&compare=1",
    ]);
    for (const r of requests.filter((x) => x.url.includes("/analytics/"))) {
      expect(r.init?.cache).toBe("no-store");
    }
  });

  it("tham số sai bị bỏ bằng replaceState, không báo lỗi", async () => {
    setup("from=abc&to=2026-12-14&venueId=zzz&group=day");
    await loaded();
    expect(replaceState).toHaveBeenCalledWith(
      null,
      "",
      "/admin/analytics?from=2026-11-15&to=2026-12-14&group=day",
    );
    expect(nav.toastError).not.toHaveBeenCalled();
  });

  it("đổi bộ lọc dùng pushState và chỉ tải lại khối phụ thuộc: đổi độ chia chỉ gọi lại A2 và A5", async () => {
    setup("from=2026-11-01&to=2026-11-30&group=day");
    await loaded();
    const before = requests.length;
    fireEvent.click(screen.getByRole("button", { name: "Tuần" }));
    expect(pushState).toHaveBeenCalledWith(
      null,
      "",
      "/admin/analytics?from=2026-11-01&to=2026-11-30&group=week",
    );
    await waitFor(() => expect(callsOf("timeseries")).toHaveLength(2));
    await waitFor(() => expect(callsOf("customers")).toHaveLength(2));
    expect(callsOf("summary")).toHaveLength(1);
    expect(callsOf("breakdown")).toHaveLength(1);
    expect(callsOf("occupancy")).toHaveLength(1);
    expect(requests.length).toBe(before + 2);
  });
});

describe("TC-1227 cụm / môn không tồn tại", () => {
  it("toast một lần, bỏ tham số, hiện lại 'Tất cả'", async () => {
    handlers.summary = (url) =>
      url.includes("venueId=99")
        ? apiError(404, "VENUE_NOT_FOUND")
        : json(200, wrap(summaryData()));
    handlers.timeseries = (url) =>
      url.includes("venueId=99")
        ? apiError(404, "VENUE_NOT_FOUND")
        : json(200, wrap(timeseriesData()));
    setup("from=2026-11-01&to=2026-11-30&group=day&venueId=99&sportId=3");
    await waitFor(() => expect(nav.toastError).toHaveBeenCalledTimes(1));
    expect(nav.toastError).toHaveBeenCalledWith("Không tìm thấy cụm sân / môn, đang hiện tất cả");
    expect(replaceState).toHaveBeenCalledWith(
      null,
      "",
      "/admin/analytics?from=2026-11-01&to=2026-11-30&group=day",
    );
    await loaded();
    expect(nav.toastError).toHaveBeenCalledTimes(1);
  });
});

describe("TC-1228 chưa có cụm sân", () => {
  it("thay cả trang bằng 'Chưa có cụm sân' + link Thêm cụm sân", async () => {
    handlers.venues = () => json(200, venuesPage([]));
    setup();
    expect(await screen.findByText("Chưa có cụm sân")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Thêm cụm sân" }).getAttribute("href")).toBe(
      "/admin/venues",
    );
    expect(screen.queryByRole("button", { name: "Làm mới số liệu" })).toBeNull();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });
});

describe("TC-1243 mỗi khối một trạng thái riêng", () => {
  it.each<[Api, string]>([
    ["summary", "Không tải được chỉ số"],
    ["timeseries", "Không tải được biểu đồ theo thời gian"],
    ["breakdown", "Không tải được doanh thu theo cụm, môn, sân"],
    ["occupancy", "Không tải được tỷ lệ lấp đầy"],
    ["customers", "Không tải được số khách"],
  ])("%s lỗi: chỉ khối đó báo lỗi, Thử lại chỉ gọi lại khối đó", async (api, title) => {
    handlers[api] = () => apiError(500, "INTERNAL_ERROR");
    setup("from=2026-11-01&to=2026-11-30&group=day");
    await waitFor(() => expect(screen.getAllByText(title).length).toBeGreaterThan(0));
    expect(screen.queryByText("Không tìm thấy dữ liệu")).toBeNull();
    // các khối khác không bị ảnh hưởng: đúng một loại lỗi (breakdown có 3 khung dùng chung câu)
    const others = (
      [
        "Không tải được chỉ số",
        "Không tải được biểu đồ theo thời gian",
        "Không tải được doanh thu theo cụm, môn, sân",
        "Không tải được số khách",
      ] as const
    ).filter((t) => t !== title);
    for (const t of others) expect(screen.queryByText(t)).toBeNull();
    handlers[api] = undefined;
    const before = callsOf(api).length;
    const others2 = requests.length - before;
    fireEvent.click(screen.getAllByRole("button", { name: "Thử lại" })[0]);
    await waitFor(() => expect(callsOf(api).length).toBeGreaterThan(before));
    expect(requests.length - callsOf(api).length).toBe(others2);
  });

  it("không bộ lọc môn có khối chi phí theo danh mục; có sportId (cost = null) thì ẩn", async () => {
    setup("from=2026-11-01&to=2026-11-30&group=day");
    await loaded();
    expect(screen.getByRole("heading", { name: "Chi phí theo danh mục" })).toBeTruthy();
    cleanup();
    handlers.summary = () =>
      json(200, wrap(summaryData({ cost: null, profit: null, margin: null })));
    setup("from=2026-11-01&to=2026-11-30&group=day&sportId=1");
    await loaded();
    await waitFor(() =>
      expect(screen.queryByRole("heading", { name: "Chi phí theo danh mục" })).toBeNull(),
    );
    expect(
      screen.getByText("Chi phí nhập theo cụm sân nên không tính lợi nhuận theo môn"),
    ).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Doanh thu theo môn" })).toBeNull();
  });

  it("có venueId thì ẩn 'Doanh thu theo cụm sân' (TQ-10)", async () => {
    setup("from=2026-11-01&to=2026-11-30&group=day&venueId=3");
    await loaded();
    expect(screen.queryByRole("heading", { name: "Doanh thu theo cụm sân" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Doanh thu theo sân con" })).toBeTruthy();
  });

  it("cảnh báo chi phí từ summary hiện dưới các thẻ", async () => {
    handlers.summary = () =>
      json(
        200,
        wrap(
          summaryData({
            cost: {
              ...summaryData().cost!,
              notices: [{ venueId: 4, venueName: "Cụm B", month: "2026-11", level: "warning" }],
            },
          }),
        ),
      );
    setup("from=2026-11-01&to=2026-12-14&group=week");
    expect(await screen.findByText(/Chưa nhập chi phí: Cụm B tháng 11\/2026/)).toBeTruthy();
  });
});

describe("TC-1244 làm mới", () => {
  it("Làm mới tải lại cả 5 khối; không tự làm mới; cập nhật lúc HH:mm", async () => {
    setup("from=2026-11-01&to=2026-11-30&group=day");
    await loaded();
    expect(screen.getByText("Cập nhật lúc 10:00")).toBeTruthy();
    for (const q of client.getQueryCache().findAll({ queryKey: ["admin-analytics"] })) {
      expect((q.options as { refetchInterval?: unknown }).refetchInterval).toBeUndefined();
    }
    const before = requests.length;
    fireEvent.click(screen.getByRole("button", { name: "Làm mới số liệu" }));
    await waitFor(() => expect(requests.length).toBe(before + 5));
    for (const api of ["summary", "timeseries", "breakdown", "occupancy", "customers"] as const) {
      expect(callsOf(api)).toHaveLength(2);
    }
  });

  it("đổi bộ lọc khi có dữ liệu cũ: giữ biểu đồ, aria-busy, không nháy skeleton", async () => {
    setup("from=2026-11-01&to=2026-11-30&group=day");
    await loaded();
    let release: () => void = () => undefined;
    const gate = new Promise<void>((r) => (release = r));
    handlers.timeseries = async () => {
      await gate;
      return json(200, wrap(timeseriesData()));
    };
    fireEvent.click(screen.getByRole("button", { name: "Tuần" }));
    await waitFor(() =>
      expect(screen.getByTestId("timeseries").getAttribute("aria-busy")).toBe("true"),
    );
    expect(screen.queryByTestId("timeseries-skeleton")).toBeNull();
    expect(
      within(screen.getByTestId("timeseries")).getAllByTestId("time-point").length,
    ).toBeGreaterThan(0);
    release();
  });
});

describe("TC-1245 401 / 403", () => {
  it("401 → /login?next= giữ nguyên query", async () => {
    handlers.summary = () => apiError(401, "UNAUTHORIZED");
    setup("from=2026-11-01&to=2026-11-30&group=week&venueId=2");
    await waitFor(() => expect(nav.push).toHaveBeenCalled());
    const target = String(nav.push.mock.calls[0][0]);
    expect(target.startsWith("/login?next=")).toBe(true);
    expect(decodeURIComponent(target)).toContain(
      "from=2026-11-01&to=2026-11-30&group=week&venueId=2",
    );
  });

  it("403 → router.refresh() để AreaGate hiện 'Không có quyền', không hiện số liệu", async () => {
    for (const api of ["summary", "timeseries", "breakdown", "occupancy", "customers"] as const) {
      handlers[api] = () => apiError(403, "FORBIDDEN");
    }
    setup("from=2026-11-01&to=2026-11-30&group=day");
    await waitFor(() => expect(nav.refresh).toHaveBeenCalled());
    expect(screen.queryByText("Không tải được chỉ số")).toBeNull();
  });
});
