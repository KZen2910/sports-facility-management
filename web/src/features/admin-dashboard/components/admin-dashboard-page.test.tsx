// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { responses, venueItem, venuesPage } from "../fixtures";
import { AdminDashboardPage } from "./admin-dashboard-page";

// admin-dashboard TC-128 (5 request song song, query key), TC-129 (một khối lỗi), TC-130 (đổi
// khoảng), TC-131 (đổi cụm), TC-132 (404 cụm), TC-133 (Làm mới), TC-141 (chưa có cụm, ô cụm),
// TC-142 (401 / 403). useSearchParams giả lập theo URL thật: pushState / replaceState cập nhật lại.

const nav = vi.hoisted(() => {
  let search = new URLSearchParams();
  const listeners = new Set<() => void>();
  return {
    get: () => search,
    set: (query: string) => {
      search = new URLSearchParams(query);
      listeners.forEach((listener) => listener());
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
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
  toast: { success: vi.fn(), error: (message: string) => nav.toastError(message) },
}));

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const apiError = (status: number, code: string) => json(status, { error: { code, message: "x" } });

type Api = "revenue" | "today" | "occupancy" | "overdue";
const API_PATH: Record<Api, string> = {
  revenue: "/api/admin/dashboard/revenue",
  today: "/api/admin/dashboard/today",
  occupancy: "/api/admin/dashboard/occupancy",
  overdue: "/api/admin/dashboard/overdue-tasks",
};

const VENUES = venuesPage([
  venueItem(3, "Cụm Sao Mai"),
  venueItem(4, "Cụm Hoà Bình", false),
  venueItem(2, "Cụm Ánh Dương"),
  venueItem(5, "Cụm Bình Minh"),
]);

type Handler = (url: string) => Response | Promise<Response>;
const fetchMock = vi.fn<typeof fetch>();
const requests: { url: string; init?: RequestInit }[] = [];
let handlers: Partial<Record<Api | "venues", Handler>> = {};

const defaultHandler = (api: Api | "venues"): Handler => {
  if (api === "venues") return () => json(200, VENUES);
  return () => json(200, responses[api]());
};

function apiOf(url: string): Api | "venues" {
  if (url.startsWith("/api/admin/venues?")) return "venues";
  const found = (Object.keys(API_PATH) as Api[]).find((api) =>
    url.split("?")[0].startsWith(API_PATH[api]),
  );
  if (!found) throw new Error(`URL lạ ${url}`);
  return found;
}

const callsOf = (api: Api | "venues") => requests.filter((r) => apiOf(r.url) === api);

const realPush = window.history.pushState.bind(window.history);
const realReplace = window.history.replaceState.bind(window.history);
const syncUrl = (url: string | URL | null | undefined) => {
  const text = String(url ?? "");
  nav.set(text.includes("?") ? text.slice(text.indexOf("?") + 1) : "");
};
const pushState = vi.spyOn(window.history, "pushState").mockImplementation((data, unused, url) => {
  realPush(data, unused, url);
  syncUrl(url);
});
const replaceState = vi
  .spyOn(window.history, "replaceState")
  .mockImplementation((data, unused, url) => {
    realReplace(data, unused, url);
    syncUrl(url);
  });

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

let client: QueryClient;

function setup(query = "") {
  realReplace(null, "", query ? `/admin?${query}` : "/admin");
  nav.set(query);
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <AdminDashboardPage />
    </QueryClientProvider>,
  );
}

/** Radix Select: mở bằng phím rồi chọn mục. */
async function pick(label: string, option: string | RegExp) {
  fireEvent.keyDown(screen.getByRole("combobox", { name: label }), { key: "Enter" });
  fireEvent.click(await screen.findByRole("option", { name: option }));
}

const loaded = () => screen.findByText("Lấp đầy trung bình 42%");

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", ResizeObserverStub);
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.hasPointerCapture = vi.fn(() => false);
  Element.prototype.releasePointerCapture = vi.fn();
  [fetchMock, nav.push, nav.refresh, nav.toastError].forEach((f) => f.mockReset());
  pushState.mockClear();
  replaceState.mockClear();
  requests.length = 0;
  handlers = {};
  fetchMock.mockImplementation(async (input, init) => {
    const url = String(input);
    requests.push({ url, init });
    const api = apiOf(url);
    return (handlers[api] ?? defaultHandler(api))(url);
  });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("TC-128 hook từng khối, query key", () => {
  it("5 request song song (không chờ nhau), đúng key, no-store, không tự làm mới", async () => {
    // Giữ mọi response tới khi đủ 5 request: chứng minh không request nào chờ request khác
    const gate = Promise.withResolvers<void>();
    for (const api of ["revenue", "today", "occupancy", "overdue", "venues"] as const) {
      handlers[api] = async (url) => {
        await gate.promise;
        return defaultHandler(api)(url);
      };
    }
    setup("venueId=2&range=30");
    await waitFor(() => expect(requests).toHaveLength(5));
    gate.resolve();
    await screen.findByText("Lấp đầy trung bình 42%");

    expect(requests.map((r) => r.url).sort()).toEqual([
      "/api/admin/dashboard/occupancy?range=30&venueId=2",
      "/api/admin/dashboard/overdue-tasks",
      "/api/admin/dashboard/revenue?venueId=2",
      "/api/admin/dashboard/today?venueId=2",
      "/api/admin/venues?status=all&page=1&pageSize=50",
    ]);
    for (const r of requests.filter((x) => apiOf(x.url) !== "venues")) {
      expect(r.init?.cache).toBe("no-store");
    }
    const dashboardQueries = client
      .getQueryCache()
      .getAll()
      .filter((q) => q.queryKey[0] === "admin-dashboard");
    expect(dashboardQueries.map((q) => q.queryKey)).toEqual(
      expect.arrayContaining([
        ["admin-dashboard", "revenue", 2],
        ["admin-dashboard", "today", 2],
        ["admin-dashboard", "occupancy", 2, 30],
        ["admin-dashboard", "overdue"],
      ]),
    );
    expect(dashboardQueries).toHaveLength(4);
    for (const q of dashboardQueries) {
      const options = q.options as { refetchInterval?: unknown };
      expect(options.refetchInterval).toBeUndefined();
    }
  });
});

describe("TC-129 một khối lỗi không hỏng khối khác", () => {
  it.each<[Api, string]>([
    ["revenue", "Không tải được số liệu doanh thu"],
    ["today", "Không tải được số đơn hôm nay"],
    ["occupancy", "Không tải được tỷ lệ lấp đầy"],
    ["overdue", "Không tải được việc quá hạn"],
  ])("%s lỗi → chỉ khối đó báo lỗi, Thử lại chỉ gọi lại API đó", async (api, title) => {
    let calls = 0;
    handlers[api] = (url) => {
      calls += 1;
      if (calls === 1) return api === "today" ? Promise.reject(new TypeError("x")) : json(500, {});
      return defaultHandler(api)(url);
    };
    setup();
    const alerts = await screen.findAllByRole("alert");
    // today lỗi → cả khối Hôm nay và Sắp diễn ra cùng câu
    expect(alerts.length).toBe(api === "today" ? 2 : 1);
    for (const alert of alerts) {
      expect(alert.textContent).toContain(title);
      expect(alert.textContent).not.toMatch(/500|INTERNAL|Error|TypeError/);
    }
    // Các khối khác có dữ liệu
    if (api !== "revenue") expect(await screen.findByText("▲ 25% so với hôm qua")).toBeTruthy();
    if (api !== "occupancy") expect(await screen.findByText("Lấp đầy trung bình 42%")).toBeTruthy();
    if (api !== "overdue") expect(await screen.findByText("Xem việc")).toBeTruthy();
    if (api !== "today") expect(await screen.findByText("Nguyễn Văn An")).toBeTruthy();

    const before = Object.fromEntries(
      (["revenue", "today", "occupancy", "overdue"] as const).map((a) => [a, callsOf(a).length]),
    );
    fireEvent.click(screen.getAllByRole("button", { name: "Thử lại" })[0]);
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    for (const a of ["revenue", "today", "occupancy", "overdue"] as const) {
      expect(callsOf(a).length).toBe(before[a] + (a === api ? 1 : 0));
    }
  });
});

describe("TC-130 đổi khoảng chỉ tải lại lấp đầy", () => {
  it("30 ngày: pushState range=30, chỉ gọi lại occupancy, giữ biểu đồ cũ mờ + aria-busy", async () => {
    setup();
    await loaded();
    const gate = Promise.withResolvers<void>();
    handlers.occupancy = async () => {
      await gate.promise;
      return json(200, responses.occupancy());
    };
    await pick("Khoảng", "30 ngày gần nhất");
    expect(pushState).toHaveBeenLastCalledWith(null, "", "/admin?range=30");
    const section = screen.getByRole("region", { name: "Tỷ lệ lấp đầy" });
    await waitFor(() => expect(section.getAttribute("aria-busy")).toBe("true"));
    expect(screen.queryByTestId("occupancy-skeleton")).toBeNull();
    expect(screen.getByTestId("occupancy-chart")).toBeTruthy();
    gate.resolve();
    await waitFor(() => expect(section.getAttribute("aria-busy")).toBeNull());

    expect(callsOf("occupancy").map((r) => r.url)).toEqual([
      "/api/admin/dashboard/occupancy?range=7",
      "/api/admin/dashboard/occupancy?range=30",
    ]);
    expect(callsOf("revenue")).toHaveLength(1);
    expect(callsOf("today")).toHaveLength(1);
    expect(callsOf("overdue")).toHaveLength(1);

    await pick("Khoảng", "7 ngày gần nhất");
    expect(pushState).toHaveBeenLastCalledWith(null, "", "/admin");
    await waitFor(() => expect(callsOf("occupancy")).toHaveLength(3));
    expect(callsOf("revenue")).toHaveLength(1);
    expect(callsOf("overdue")).toHaveLength(1);
  });
});

describe("TC-131 đổi cụm", () => {
  it("URL venueId, gọi lại 3 khối có venueId, không gọi lại việc quá hạn", async () => {
    setup();
    await loaded();
    await pick("Cụm sân", "Cụm Sao Mai");
    expect(pushState).toHaveBeenLastCalledWith(null, "", "/admin?venueId=3");
    await waitFor(() =>
      expect(requests.map((r) => r.url)).toEqual(
        expect.arrayContaining([
          "/api/admin/dashboard/revenue?venueId=3",
          "/api/admin/dashboard/today?venueId=3",
          "/api/admin/dashboard/occupancy?range=7&venueId=3",
        ]),
      ),
    );
    expect(callsOf("overdue")).toHaveLength(1);
    await waitFor(() =>
      expect(screen.getByRole("link", { name: "Xem tất cả" }).getAttribute("href")).toBe(
        "/admin/bookings?from=2026-11-26&to=2026-11-26&venueId=3",
      ),
    );
  });
});

describe("TC-132 cụm không tồn tại", () => {
  it("toast đúng 1 lần, bỏ venueId, 3 khối tải lại với Tất cả, không lặp vô hạn", async () => {
    for (const api of ["revenue", "today", "occupancy"] as const) {
      handlers[api] = (url) =>
        url.includes("venueId=999999")
          ? apiError(404, "VENUE_NOT_FOUND")
          : json(200, responses[api]());
    }
    setup("venueId=999999");
    await loaded();
    await screen.findByText("▲ 25% so với hôm qua");
    expect(nav.toastError).toHaveBeenCalledTimes(1);
    expect(nav.toastError).toHaveBeenCalledWith("Không tìm thấy cụm sân, đang hiện tất cả");
    expect(replaceState).toHaveBeenCalledWith(null, "", "/admin");
    expect(window.location.search).toBe("");
    for (const api of ["revenue", "today", "occupancy"] as const) {
      expect(callsOf(api).length).toBeLessThanOrEqual(2);
      expect(callsOf(api).at(-1)?.url).not.toContain("venueId");
    }
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("combobox", { name: "Cụm sân" }).textContent).toContain(
      "Tất cả cụm sân",
    );
  });

  it("tham số sai bị bỏ khỏi URL, không báo lỗi", async () => {
    setup("venueId=abc&range=15");
    await loaded();
    expect(replaceState).toHaveBeenCalledWith(null, "", "/admin");
    expect(nav.toastError).not.toHaveBeenCalled();
    expect(callsOf("occupancy")[0].url).toBe("/api/admin/dashboard/occupancy?range=7");
  });
});

describe("TC-133 Làm mới, Cập nhật lúc", () => {
  it("gọi lại cả 4 API, khoá khi đang tải, giờ theo serverTime mới nhất", async () => {
    handlers.overdue = () => json(200, responses.overdue(undefined, "2026-11-26T03:07:00.000Z"));
    setup();
    await loaded();
    const button = screen.getByRole("button", { name: "Làm mới số liệu" });
    await waitFor(() => expect(button.hasAttribute("disabled")).toBe(false));
    expect(screen.getByText("Cập nhật lúc 10:07")).toBeTruthy();

    const gate = Promise.withResolvers<void>();
    handlers.revenue = async () => {
      await gate.promise;
      return json(200, responses.revenue(undefined, "2026-11-26T03:12:00.000Z"));
    };
    fireEvent.click(button);
    await waitFor(() => expect(button.hasAttribute("disabled")).toBe(true));
    gate.resolve();
    await waitFor(() => expect(button.hasAttribute("disabled")).toBe(false));
    for (const api of ["revenue", "today", "occupancy", "overdue"] as const) {
      expect(callsOf(api)).toHaveLength(2);
    }
    expect(screen.getByText("Cập nhật lúc 10:12")).toBeTruthy();
  });
});

describe("TC-141 chưa có cụm sân, ô chọn cụm", () => {
  it("total 0 → trạng thái toàn trang, không render 6 khối", async () => {
    handlers.venues = () => json(200, venuesPage([]));
    setup();
    expect(await screen.findByRole("heading", { name: "Chưa có cụm sân" })).toBeTruthy();
    expect(
      screen.getByText("Thêm cụm sân đầu tiên để bắt đầu nhận đặt sân và xem số liệu."),
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: "Thêm cụm sân" }).getAttribute("href")).toBe(
      "/admin/venues",
    );
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.queryByRole("region", { name: "Tỷ lệ lấp đầy" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Làm mới số liệu" })).toBeNull();
  });

  it("ô cụm: Tất cả → hoạt động A→Z → ngừng kèm nhãn", async () => {
    setup();
    await loaded();
    fireEvent.keyDown(screen.getByRole("combobox", { name: "Cụm sân" }), { key: "Enter" });
    const listbox = await screen.findByRole("listbox");
    expect(
      within(listbox)
        .getAllByRole("option")
        .map((o) => o.textContent),
    ).toEqual([
      "Tất cả cụm sân",
      "Cụm Ánh Dương",
      "Cụm Bình Minh",
      "Cụm Sao Mai",
      "Cụm Hoà BìnhNgừng hoạt động",
    ]);
  });

  it("venueId ngoài danh sách → mục Cụm #id", async () => {
    setup("venueId=77");
    await loaded();
    expect(screen.getByRole("combobox", { name: "Cụm sân" }).textContent).toContain("Cụm #77");
  });

  it("danh sách cụm lỗi → chỉ còn Tất cả cụm sân + chữ nhỏ báo lỗi, các khối vẫn hiện", async () => {
    handlers.venues = () => json(500, {});
    setup();
    await loaded();
    expect(await screen.findByText("Không tải được danh sách cụm")).toBeTruthy();
    fireEvent.keyDown(screen.getByRole("combobox", { name: "Cụm sân" }), { key: "Enter" });
    const listbox = await screen.findByRole("listbox");
    expect(
      within(listbox)
        .getAllByRole("option")
        .map((o) => o.textContent),
    ).toEqual(["Tất cả cụm sân"]);
  });
});

describe("TC-142 phiên hết / không có quyền", () => {
  it("401 → /login?next= giữ nguyên query", async () => {
    handlers.revenue = () => apiError(401, "SESSION_EXPIRED");
    setup("venueId=2&range=30");
    await waitFor(() =>
      expect(nav.push).toHaveBeenCalledWith(
        `/login?next=${encodeURIComponent("/admin?venueId=2&range=30")}`,
      ),
    );
    // Đang chuyển trang: khối doanh thu giữ skeleton, không hiện lỗi
    expect(screen.getByTestId("revenue-skeleton")).toBeTruthy();
  });

  it("403 → router.refresh() để AreaGate hiện Không có quyền", async () => {
    handlers.overdue = () => apiError(403, "FORBIDDEN");
    setup();
    await waitFor(() => expect(nav.refresh).toHaveBeenCalled());
  });
});

// excel-export TC-L34 (AC-02.1, Q1): nút "Xuất Excel" ở thanh công cụ, sau "Làm mới"; không phụ thuộc
// dữ liệu của các khối (bật cả khi một khối đang tải / lỗi).
describe("excel-export: nút Xuất Excel ở /admin", () => {
  it("nằm sau 'Làm mới' trong thanh công cụ và bật ngay khi khối còn đang tải", () => {
    setup();
    const refresh = screen.getByRole("button", { name: "Làm mới số liệu" });
    const exportBtn = screen.getByRole("button", { name: "Xuất Excel" }) as HTMLButtonElement;
    expect(exportBtn.disabled).toBe(false);
    expect(refresh.parentElement).toBe(exportBtn.parentElement);
    expect(
      refresh.compareDocumentPosition(exportBtn) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("một khối lỗi: nút vẫn bật; mở hộp chọn sẵn cụm theo URL", async () => {
    handlers.revenue = () => apiError(500, "INTERNAL_ERROR");
    setup("venueId=2");
    await loaded();
    const exportBtn = screen.getByRole("button", { name: "Xuất Excel" }) as HTMLButtonElement;
    expect(exportBtn.disabled).toBe(false);
    fireEvent.click(exportBtn);
    const dialog = await screen.findByRole("dialog", { name: "Xuất báo cáo Excel" });
    expect((within(dialog).getByLabelText("Cụm sân") as HTMLSelectElement).value).toBe("2");
  });
});
