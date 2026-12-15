// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { venueItem, venuesPage } from "@/features/admin-dashboard/fixtures";
import { axeViolations } from "@/test/axe";
import { MIXED, expensesData, item, venue } from "../fixtures";
import { ExpensesPage } from "./expenses-page";

// axe-core chạy chậm khi máy đang tải (vitest chạy song song): nới thời hạn mỗi test
vi.setConfig({ testTimeout: 30_000 });

// admin-analytics TC-1248, TC-1249, TC-1252, TC-1253, TC-1254 (AC-05.1..AC-05.7)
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
    toastSuccess: vi.fn(),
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
  toast: { success: (m: string) => nav.toastSuccess(m), error: (m: string) => nav.toastError(m) },
}));

const json = (status: number, body: unknown) =>
  new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
const apiError = (status: number, code: string) => json(status, { error: { code, message: "x" } });
const wrap = <T,>(data: T) => ({ data, meta: { serverTime: "2026-12-14T03:05:00.000Z" } });

const VENUES = venuesPage([venueItem(2, "Cụm A"), venueItem(3, "Cụm B"), venueItem(4, "Cụm C")]);
const fetchMock = vi.fn<typeof fetch>();
const requests: { url: string; init?: RequestInit }[] = [];
let list: () => Response | Promise<Response> = () => json(200, wrap(MIXED));
let write: ((url: string, init?: RequestInit) => Response | Promise<Response>) | null = null;
const listCalls = () => requests.filter((r) => r.url.startsWith("/api/admin/expenses?"));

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
vi.spyOn(window.history, "replaceState").mockImplementation((d, u, url) => {
  realReplace(d, u, url);
  syncUrl(url);
});

function setup(query = "") {
  realReplace(null, "", `/admin/analytics/expenses${query ? `?${query}` : ""}`);
  nav.set(query);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ExpensesPage />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-14T03:05:00Z") });
  [fetchMock, nav.push, nav.refresh, nav.toastError, nav.toastSuccess, pushState].forEach((f) =>
    f.mockReset?.(),
  );
  pushState.mockImplementation((d, u, url) => {
    realPush(d, u, url);
    syncUrl(url);
  });
  requests.length = 0;
  list = () => json(200, wrap(MIXED));
  write = null;
  fetchMock.mockImplementation(async (input, init) => {
    const url = String(input);
    requests.push({ url, init });
    if (url.startsWith("/api/admin/venues")) return json(200, VENUES);
    if (url.startsWith("/api/admin/expenses?") && (init?.method ?? "GET") === "GET") return list();
    if (write) return write(url, init);
    return json(200, wrap({}));
  });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const section = (name: string) =>
  screen.getByRole("heading", { level: 2, name }).closest("section") as HTMLElement;

describe("TC-1248 danh sách theo cụm", () => {
  it("tháng hiện tại, tổng tháng, nhóm theo cụm, 3 trạng thái cụm", async () => {
    setup();
    await screen.findByRole("heading", { level: 2, name: "Cụm A" });
    expect((screen.getByLabelText("Tháng") as HTMLSelectElement).value).toBe("2026-12");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Chi phí");
    expect(screen.getByText(/Tổng tháng/).textContent).toContain("4.500.000");
    const a = section("Cụm A");
    expect(
      within(a)
        .getAllByRole("columnheader")
        .map((h) => h.textContent),
    ).toEqual(["Danh mục", "Số tiền", "Ghi chú", "Sửa lần cuối", "Thao tác"]);
    expect(within(a).getByText("Điện")).toBeTruthy();
    expect(within(a).getByText("Hoá đơn EVN")).toBeTruthy();
    // AC-05.3: "14/12/2026 10:05 · Quản lý"
    expect(within(a).getByText("14/12/2026 10:05 · Quản lý")).toBeTruthy();
    const b = section("Cụm B");
    expect(within(b).getByText("Chưa nhập chi phí", { selector: "p" })).toBeTruthy();
    expect(
      within(b).getByRole("button", { name: "Đánh dấu tháng này không có chi phí" }),
    ).toBeTruthy();
    const c = section("Cụm C");
    expect(within(c).getByText("Không có chi phí", { selector: "p" })).toBeTruthy();
    expect(within(c).getByRole("button", { name: "Bỏ đánh dấu" })).toBeTruthy();
  });

  it("URL ?month&venueId được đọc và gửi lên API; tham số sai bị bỏ", async () => {
    setup("month=2026-11&venueId=3");
    await screen.findByRole("heading", { level: 2, name: "Cụm A" });
    expect(listCalls()[0].url).toBe("/api/admin/expenses?month=2026-11&venueId=3");
    cleanup();
    requests.length = 0;
    setup("month=2099-01");
    await screen.findByRole("heading", { level: 2, name: "Cụm A" });
    expect(listCalls()[0].url).toBe("/api/admin/expenses?month=2026-12");
  });

  it("đánh dấu / bỏ đánh dấu gọi E5 / E6", async () => {
    setup();
    await screen.findByRole("heading", { level: 2, name: "Cụm B" });
    fireEvent.click(screen.getByRole("button", { name: "Đánh dấu tháng này không có chi phí" }));
    await waitFor(() =>
      expect(
        requests.some(
          (r) => r.url === "/api/admin/expenses/no-expense" && r.init?.method === "PUT",
        ),
      ).toBe(true),
    );
    expect(JSON.parse(String(requests.find((r) => r.init?.method === "PUT")?.init?.body))).toEqual({
      month: "2026-12",
      venueId: 3,
    });
    fireEvent.click(screen.getByRole("button", { name: "Bỏ đánh dấu" }));
    await waitFor(() =>
      expect(
        requests.some(
          (r) =>
            r.url === "/api/admin/expenses/no-expense?month=2026-12&venueId=4" &&
            r.init?.method === "DELETE",
        ),
      ).toBe(true),
    );
  });
});

describe("TC-1249 ô Tháng", () => {
  it("chỉ từ 01/2000 đến tháng hiện tại + 1; nút trước / sau có aria-label và khoá ở hai đầu", async () => {
    setup();
    await screen.findByRole("heading", { level: 2, name: "Cụm A" });
    const select = screen.getByLabelText("Tháng") as HTMLSelectElement;
    expect(select.options[0].text).toBe("01/2027");
    expect(select.options[select.options.length - 1].text).toBe("01/2000");
    const next = screen.getByRole("button", { name: "Tháng sau" }) as HTMLButtonElement;
    const prev = screen.getByRole("button", { name: "Tháng trước" }) as HTMLButtonElement;
    expect(next.disabled).toBe(false);
    fireEvent.click(next);
    expect(pushState).toHaveBeenCalledWith(null, "", "/admin/analytics/expenses?month=2027-01");
    await waitFor(() =>
      expect(
        (screen.getByRole("button", { name: "Tháng sau" }) as HTMLButtonElement).disabled,
      ).toBe(true),
    );
    cleanup();
    setup("month=2000-01");
    await screen.findByRole("heading", { level: 2, name: "Cụm A" });
    expect(
      (screen.getByRole("button", { name: "Tháng trước" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    void prev;
  });
});

describe("TC-1252 sửa và xoá", () => {
  it("xoá: hộp xác nhận đúng câu, xác nhận gọi DELETE ?version, toast; huỷ không đổi", async () => {
    setup();
    await screen.findByRole("heading", { level: 2, name: "Cụm A" });
    const deleteButton = screen.getByRole("button", { name: /^Xoá khoản Điện/ });
    deleteButton.focus(); // trình duyệt thật focus nút khi bấm; fireEvent.click thì không
    fireEvent.click(deleteButton);
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog.textContent?.replaceAll("\u00a0", " ")).toContain(
      "Xoá khoản Điện 4.500.000 ₫ của Cụm A tháng 12/2026?",
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Huỷ" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(requests.filter((r) => r.init?.method === "DELETE")).toHaveLength(0);
    // focus quay về nút vừa bấm
    await waitFor(() =>
      expect(document.activeElement?.getAttribute("aria-label")).toMatch(/^Xoá khoản Điện/),
    );

    fireEvent.click(screen.getByRole("button", { name: /^Xoá khoản Điện/ }));
    fireEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Xoá" }),
    );
    await waitFor(() => expect(nav.toastSuccess).toHaveBeenCalledWith("Đã xoá chi phí"));
    expect(requests.find((r) => r.init?.method === "DELETE")?.url).toBe(
      "/api/admin/expenses/15?version=1",
    );
  });

  it("sửa: hộp mở với giá trị cũ, cụm / tháng bị khoá; lưu gửi version", async () => {
    setup();
    await screen.findByRole("heading", { level: 2, name: "Cụm A" });
    fireEvent.click(screen.getByRole("button", { name: /^Sửa khoản Điện/ }));
    const dialog = await screen.findByRole("dialog", { name: "Sửa chi phí" });
    expect((within(dialog).getByLabelText("Số tiền (₫)") as HTMLInputElement).value).toBe(
      "4.500.000",
    );
    expect((within(dialog).getByLabelText("Cụm sân") as HTMLSelectElement).disabled).toBe(true);
    expect((within(dialog).getByLabelText("Tháng") as HTMLSelectElement).disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText("Số tiền (₫)"), {
      target: { value: "4800000" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Lưu" }));
    await waitFor(() => expect(requests.some((r) => r.init?.method === "PUT")).toBe(true));
    const put = requests.find((r) => r.init?.method === "PUT");
    expect(put?.url).toBe("/api/admin/expenses/15");
    expect(JSON.parse(String(put?.init?.body))).toEqual({
      version: 1,
      category: "ELECTRICITY",
      amount: "4800000",
      note: "Hoá đơn EVN",
    });
    await waitFor(() => expect(nav.toastSuccess).toHaveBeenCalledWith("Đã lưu chi phí"));
  });
});

describe("TC-1253 lỗi thao tác", () => {
  it.each([
    ["EXPENSE_CHANGED", 409, "Khoản chi phí vừa được người khác sửa, vui lòng tải lại"],
    ["EXPENSE_NOT_FOUND", 404, "Khoản chi phí không còn tồn tại"],
    ["DEMO_ACCOUNT_READONLY", 403, "Tài khoản demo không được thực hiện thao tác này"],
  ])("xoá gặp %s → toast đúng câu; 409 / 404 tải lại danh sách", async (code, status, message) => {
    write = () => apiError(status, code);
    setup();
    await screen.findByRole("heading", { level: 2, name: "Cụm A" });
    const before = listCalls().length;
    fireEvent.click(screen.getByRole("button", { name: /^Xoá khoản Điện/ }));
    fireEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Xoá" }),
    );
    await waitFor(() => expect(nav.toastError).toHaveBeenCalledWith(message));
    if (status !== 403) await waitFor(() => expect(listCalls().length).toBeGreaterThan(before));
    expect(nav.toastError.mock.calls.flat().join(" ")).not.toMatch(/\b(409|404|403)\b/);
  });

  it("lỗi mạng khi xoá: 'Không xoá được chi phí…', hộp vẫn mở", async () => {
    write = () => Promise.reject(new TypeError("fail"));
    setup();
    await screen.findByRole("heading", { level: 2, name: "Cụm A" });
    fireEvent.click(screen.getByRole("button", { name: /^Xoá khoản Điện/ }));
    fireEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Xoá" }),
    );
    await waitFor(() =>
      expect(nav.toastError).toHaveBeenCalledWith("Không xoá được chi phí, vui lòng thử lại"),
    );
    expect(screen.getByRole("alertdialog")).toBeTruthy();
  });
});

describe("TC-1254 4 trạng thái, 375px, a11y", () => {
  it("skeleton 3 cụm; lỗi + Thử lại; rỗng + Thêm chi phí", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((r) => (release = r));
    list = async () => {
      await gate;
      return json(200, wrap(MIXED));
    };
    setup();
    expect(screen.getByTestId("expenses-skeleton").children).toHaveLength(3);
    release();
    await screen.findByRole("heading", { level: 2, name: "Cụm A" });
    cleanup();

    list = () => apiError(500, "INTERNAL_ERROR");
    setup();
    expect(await screen.findByText("Không tải được danh sách chi phí")).toBeTruthy();
    list = () => json(200, wrap(MIXED));
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    await screen.findByRole("heading", { level: 2, name: "Cụm A" });
    cleanup();

    list = () => json(200, wrap(expensesData([], "0")));
    setup();
    expect(await screen.findByText("Tháng 12/2026 chưa có khoản chi phí nào")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Thêm chi phí" }).length).toBeGreaterThan(0);
  });

  it("nút Sửa / Xoá có aria-label đủ tên khoản và min-h-11 (size-11); không lỗi axe", async () => {
    const { container } = setup();
    await screen.findByRole("heading", { level: 2, name: "Cụm A" });
    const edit = screen.getByRole("button", { name: /^Sửa khoản Điện 4\.500\.000\s₫$/ });
    expect(edit.className).toContain("size-11");
    expect(
      screen.getByRole("button", { name: /^Xoá khoản Điện 4\.500\.000\s₫$/ }).className,
    ).toContain("size-11");
    expect(await axeViolations(container)).toEqual([]);
  });

  it("thẻ trên điện thoại: mỗi ô có nhãn data-label", async () => {
    list = () =>
      json(
        200,
        wrap(
          expensesData([
            venue({
              items: [item(), item({ id: 16, category: "WATER", amount: "300000", note: null })],
            }),
          ]),
        ),
      );
    setup();
    await screen.findByRole("heading", { level: 2, name: "Cụm A" });
    const labels = [...document.querySelectorAll("td[data-label], th[data-label]")].map((e) =>
      e.getAttribute("data-label"),
    );
    expect(labels.slice(0, 4)).toEqual(["Danh mục", "Số tiền", "Ghi chú", "Sửa lần cuối"]);
    expect(screen.getByText("—")).toBeTruthy();
  });

  it("401 → /login?next= giữ query; 403 → router.refresh()", async () => {
    list = () => apiError(401, "UNAUTHORIZED");
    setup("month=2026-11");
    await waitFor(() => expect(nav.push).toHaveBeenCalled());
    expect(decodeURIComponent(String(nav.push.mock.calls[0][0]))).toContain("month=2026-11");
    cleanup();
    list = () => apiError(403, "FORBIDDEN");
    setup();
    await waitFor(() => expect(nav.refresh).toHaveBeenCalled());
  });
});

describe("P2 không thao tác trên dữ liệu tháng cũ khi tháng mới chưa về", () => {
  /** Đổi sang tháng 01/2027 và giữ request đó (không bao giờ trả lời). */
  async function openAndSwitchHoldingRequest() {
    setup("month=2026-12");
    await screen.findByRole("heading", { level: 2, name: "Cụm A" });
    const pending = new Promise<Response>(() => undefined);
    list = () => pending;
    fireEvent.click(screen.getByRole("button", { name: "Tháng sau" }));
    await waitFor(() => expect(listCalls()).toHaveLength(2));
  }

  it("nhãn theo data.month, các nút ghi bị khoá, khối mờ + aria-busy; bấm không gọi API", async () => {
    await openAndSwitchHoldingRequest();
    // vẫn là dữ liệu tháng 12/2026 và nhãn nói đúng điều đó
    expect(screen.getByText(/Tổng tháng/).textContent).toContain("12/2026");
    expect(screen.getByText(/Tổng tháng/).textContent).toContain("4.500.000");
    const remove = screen.getByRole("button", { name: /^Xoá khoản Điện/ }) as HTMLButtonElement;
    const edit = screen.getByRole("button", { name: /^Sửa khoản Điện/ }) as HTMLButtonElement;
    const mark = screen.getByRole("button", {
      name: "Đánh dấu tháng này không có chi phí",
    }) as HTMLButtonElement;
    const unmark = screen.getByRole("button", { name: "Bỏ đánh dấu" }) as HTMLButtonElement;
    for (const button of [remove, edit, mark, unmark]) expect(button.disabled).toBe(true);
    expect(section("Cụm A").parentElement?.getAttribute("aria-busy")).toBe("true");
    fireEvent.click(remove);
    fireEvent.click(mark);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(
      requests.filter((r) => r.init?.method !== undefined && r.init.method !== "GET"),
    ).toHaveLength(0);
  });

  it("hộp xác nhận xoá đã mở giữ đúng tháng của khoản chi dù URL đã sang tháng khác", async () => {
    setup("month=2026-12");
    await screen.findByRole("heading", { level: 2, name: "Cụm A" });
    fireEvent.click(screen.getByRole("button", { name: /^Xoá khoản Điện/ }));
    const dialog = await screen.findByRole("alertdialog");
    list = () => new Promise<Response>(() => undefined);
    nav.set("month=2027-01");
    expect(dialog.textContent?.replaceAll(" ", " ")).toContain("tháng 12/2026?");
    expect(dialog.textContent).not.toContain("01/2027");
  });

  it("dữ liệu mới về thì mở khoá và nhãn theo tháng mới", async () => {
    setup("month=2026-12");
    await screen.findByRole("heading", { level: 2, name: "Cụm A" });
    list = () => json(200, wrap({ ...MIXED, month: "2027-01" }));
    fireEvent.click(screen.getByRole("button", { name: "Tháng sau" }));
    await waitFor(() => expect(screen.getByText(/Tổng tháng/).textContent).toContain("01/2027"));
    expect(
      (screen.getByRole("button", { name: /^Xoá khoản Điện/ }) as HTMLButtonElement).disabled,
    ).toBe(false);
  });
});

describe("N5 / N6 lỗi cụm sân và đánh dấu", () => {
  it("venueId không tồn tại (404 VENUE_NOT_FOUND): báo một lần, bỏ tham số, hiện lại Tất cả cụm sân", async () => {
    let first = true;
    list = () => {
      if (first) {
        first = false;
        return apiError(404, "VENUE_NOT_FOUND");
      }
      return json(200, wrap(MIXED));
    };
    setup("month=2026-12&venueId=999");
    await waitFor(() => expect(nav.toastError).toHaveBeenCalledWith("Không tìm thấy cụm sân"));
    await screen.findByRole("heading", { level: 2, name: "Cụm A" });
    expect(nav.toastError).toHaveBeenCalledTimes(1);
    expect(window.location.search).not.toContain("venueId");
    expect((screen.getByLabelText("Cụm sân") as HTMLSelectElement).value).toBe("");
  });

  it("danh sách cụm lỗi: báo lỗi kèm Thử lại; hộp Thêm chi phí giải thích và có Thử lại", async () => {
    let venueCalls = 0;
    const base = fetchMock.getMockImplementation();
    fetchMock.mockImplementation(async (input, init) => {
      if (String(input).startsWith("/api/admin/venues")) {
        venueCalls += 1;
        return apiError(500, "INTERNAL_ERROR");
      }
      return base ? base(input, init) : json(200, wrap({}));
    });
    setup();
    await screen.findByRole("heading", { level: 2, name: "Cụm A" });
    await screen.findByText("Không tải được danh sách cụm sân");
    const before = venueCalls;
    fireEvent.click(screen.getAllByRole("button", { name: "Thử lại" })[0]);
    await waitFor(() => expect(venueCalls).toBeGreaterThan(before));
    fireEvent.click(screen.getAllByRole("button", { name: "Thêm chi phí" })[0]);
    const dialog = await screen.findByRole("dialog", { name: "Thêm chi phí" });
    expect(
      within(dialog).getByText(/Không tải được danh sách cụm sân, nên chưa chọn được/),
    ).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: "Thử lại" })).toBeTruthy();
  });

  it("đánh dấu lỗi mạng: câu riêng, không còn 'Không xoá được chi phí'", async () => {
    write = () => apiError(500, "INTERNAL_ERROR");
    setup();
    await screen.findByRole("heading", { level: 2, name: "Cụm B" });
    fireEvent.click(screen.getByRole("button", { name: "Đánh dấu tháng này không có chi phí" }));
    await waitFor(() =>
      expect(nav.toastError).toHaveBeenCalledWith(
        "Không cập nhật được trạng thái chi phí của tháng, vui lòng thử lại",
      ),
    );
  });
});
