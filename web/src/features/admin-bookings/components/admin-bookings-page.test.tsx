// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { xlsxResponse } from "@/features/excel-export/test-support";
import { detailResponse, item, listResponse } from "../fixtures";
import { AdminBookingsPage } from "./admin-bookings-page";

// admin-bookings TC-108 (bắt buộc): 4 trạng thái, thẻ / bảng, dải lọc chuỗi, form bộ lọc (ô Sân
// khoá khi chưa chọn cụm, đổi cụm xoá sân, Mã đơn làm mờ ô khác, lỗi dưới ô không gửi), một h1.

const refresh = vi.fn();
const push = vi.fn();
let search = new URLSearchParams();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh }),
  useSearchParams: () => search,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const VENUES = {
  data: [
    { id: 2, name: "Cụm ABC", slug: "cum-abc", isActive: true },
    { id: 3, name: "Cụm Đêm Xanh", slug: "dem-xanh", isActive: false },
  ].map((v) => ({
    ...v,
    address: "x",
    openTime: "06:00",
    closeTime: "23:00",
    courtCount: 1,
    activeCourtCount: 1,
  })),
  meta: { page: 1, pageSize: 50, total: 2, totalPages: 1 },
};
const court = (id: number, name: string) => ({
  id,
  name,
  isActive: true,
  sport: { id: 2, name: "Pickleball", isActive: true },
  venueActive: true,
  bookable: true,
  upcomingBookingCount: 0,
  hasBookings: false,
});
const venueDetail = (id: number, courts: ReturnType<typeof court>[]) => ({
  data: {
    ...VENUES.data.find((v) => v.id === id),
    description: null,
    upcomingBookingCount: 0,
    courts,
  },
});

type Handler = (url: string) => Response | Promise<Response>;
const fetchMock = vi.fn<typeof fetch>();
const requests: string[] = [];
const pushState = vi.spyOn(window.history, "pushState");

function serve(list: Handler) {
  fetchMock.mockImplementation(async (input) => {
    const url = String(input);
    requests.push(url);
    if (url.startsWith("/api/admin/venues?")) return json(200, VENUES);
    if (url === "/api/admin/venues/2") return json(200, venueDetail(2, [court(5, "Sân 1")]));
    if (url === "/api/admin/venues/3") return json(200, venueDetail(3, [court(9, "Sân A")]));
    if (/^\/api\/admin\/bookings\/\d+$/.test(url)) return json(200, detailResponse());
    return list(url);
  });
}

function setWide(wide: boolean) {
  vi.stubGlobal(
    "matchMedia",
    (query: string) =>
      ({
        matches: wide && query.includes("min-width"),
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  );
}

function setup(query = "", wide = false) {
  search = new URLSearchParams(query);
  setWide(wide);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <AdminBookingsPage />
    </QueryClientProvider>,
  );
}

const listCalls = () =>
  requests.filter((u) => u.startsWith("/api/admin/bookings?") || u === "/api/admin/bookings");

beforeEach(() => {
  [refresh, push, fetchMock].forEach((f) => f.mockReset());
  pushState.mockClear();
  requests.length = 0;
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("TC-108 trạng thái danh sách", () => {
  it("đang tải: 5 thẻ skeleton; có dữ liệu: thẻ đủ nội dung AC-01.1, không email, một h1", async () => {
    serve(() => json(200, listResponse([item()], { total: 25, totalPages: 2 })));
    setup();
    expect(screen.getAllByTestId("skeleton-card")).toHaveLength(5);
    const card = await screen.findByRole("button", { name: /#000123/ });
    const text = card.textContent ?? "";
    for (const part of [
      "#000123 · Thứ Bảy, 28/11/2026",
      "18:00 – 19:30",
      "Cụm ABC – Sân 1 – Pickleball",
      "Nguyễn Văn An · 0901 234 567",
      "450.000",
      "Đã xác nhận",
      "Định kỳ 3/8",
    ]) {
      expect(text).toContain(part);
    }
    expect(text).not.toContain("@");
    expect(card.querySelector("svg")).not.toBeNull();
    expect(screen.getByText("25 đơn · 23/11/2026 – 29/11/2026")).toBeTruthy();
    expect(screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent)).toEqual([
      "Đơn đặt sân",
    ]);
    expect(screen.getByRole("navigation", { name: "Phân trang" })).toBeTruthy();
  });

  it("C-1 contactMasked: thẻ và bảng hiện SĐT đã che nguyên văn", async () => {
    const masked = item({
      customer: { name: "Khách thật", phone: "09******67", contactMasked: true },
    });
    serve(() => json(200, listResponse([masked])));
    setup();
    const card = await screen.findByRole("button", { name: /#000123/ });
    expect(card.textContent).toContain("Khách thật · 09******67");
    cleanup();
    setup("", true);
    const table = await screen.findByRole("table");
    expect(table.textContent).toContain("Khách thật · 09******67");
  });

  it("≥ 1024px: bảng có th scope, nút Xem; skeleton 8 dòng", async () => {
    serve(() => json(200, listResponse()));
    setup("", true);
    expect(screen.getAllByTestId("skeleton-row")).toHaveLength(8);
    const table = await screen.findByRole("table");
    expect(table.querySelectorAll('th[scope="col"]').length).toBeGreaterThanOrEqual(7);
    expect(table.querySelector('th[scope="row"]')?.textContent).toBe("#000123");
    expect(within(table).getByRole("button", { name: "Xem đơn #000123" })).toBeTruthy();
  });

  it("lỗi 500 → 'Không tải được danh sách đơn' + Thử lại gọi lại", async () => {
    serve(() => json(500, { error: { code: "INTERNAL_ERROR", message: "x" } }));
    setup();
    await screen.findByText("Không tải được danh sách đơn");
    const before = listCalls().length;
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    await waitFor(() => expect(listCalls().length).toBe(before + 1));
  });

  it("rỗng có bộ lọc → câu + 'Xoá bộ lọc' (về URL không lọc)", async () => {
    serve(() => json(200, listResponse([], { total: 0 })));
    setup("status=PENDING&sort=start_desc");
    await screen.findByText("Không có đơn nào phù hợp bộ lọc");
    const clears = screen.getAllByRole("button", { name: "Xoá bộ lọc" });
    fireEvent.click(clears[clears.length - 1]);
    expect(pushState).toHaveBeenLastCalledWith(null, "", "/admin/bookings?sort=start_desc");
  });

  it("trang vượt → 'Trang này không có đơn' + 'Về trang 1'", async () => {
    serve(() => json(200, listResponse([], { total: 25, totalPages: 2, page: 9 })));
    setup("page=9");
    await screen.findByText("Trang này không có đơn");
    fireEvent.click(screen.getByRole("button", { name: "Về trang 1" }));
    expect(pushState).toHaveBeenLastCalledWith(null, "", "/admin/bookings");
  });

  it("?recurringId=12 → dải thông báo + 'Bỏ lọc chuỗi'; API nhận recurringId", async () => {
    serve(() => json(200, listResponse([item()], { from: null, to: null })));
    setup("recurringId=12");
    await screen.findByText("Đang xem các buổi của chuỗi định kỳ #12");
    expect(await screen.findByText("1 đơn")).toBeTruthy();
    expect(listCalls()[0]).toBe("/api/admin/bookings?recurringId=12");
    fireEvent.click(screen.getByRole("button", { name: "Bỏ lọc chuỗi" }));
    expect(pushState).toHaveBeenLastCalledWith(null, "", "/admin/bookings");
  });

  it("people TC-141: ?customerId=12 → chip tên khách, ẩn ô ngày; xoá chip → hiện lại, về trang 1", async () => {
    serve(() =>
      json(
        200,
        listResponse([item()], { from: null, to: null, customer: { id: 12, name: "Nguyễn An" } }),
      ),
    );
    setup("customerId=12&from=2026-11-23&page=2&sort=start_desc", true);
    await screen.findByText("Khách: Nguyễn An");
    expect(listCalls()[0]).toBe("/api/admin/bookings?customerId=12&sort=start_desc&page=2");
    expect(screen.queryByLabelText("Từ ngày")).toBeNull();
    expect(screen.queryByLabelText("Đến ngày")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Bỏ lọc khách" }));
    expect(pushState).toHaveBeenLastCalledWith(null, "", "/admin/bookings?sort=start_desc");
  });

  it("people TC-141: meta.customer null → chip 'Khách #999', rỗng không báo lỗi", async () => {
    serve(() => json(200, listResponse([], { from: null, to: null, customer: null })));
    setup("customerId=999");
    await screen.findByText("Không có đơn nào phù hợp bộ lọc");
    expect(screen.getByText("Khách #999")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("tham số URL sai bị bỏ trước khi gọi API (kèm id)", async () => {
    serve(() => json(200, listResponse()));
    setup("id=123&status=abc&from=2026-02-30");
    await screen.findByRole("button", { name: /#000123/ });
    expect(listCalls()[0]).toBe("/api/admin/bookings?id=123");
  });

  it("bấm thẻ → ?bookingId= (replaceState), giữ trang", async () => {
    const replace = vi.spyOn(window.history, "replaceState");
    serve(() => json(200, listResponse([item()], { total: 25, totalPages: 2, page: 2 })));
    setup("page=2");
    fireEvent.click(await screen.findByRole("button", { name: /#000123/ }));
    expect(replace).toHaveBeenLastCalledWith(null, "", "/admin/bookings?page=2&bookingId=123");
    replace.mockRestore();
  });

  it("403 → router.refresh()", async () => {
    serve(() => json(403, { error: { code: "FORBIDDEN", message: "x" } }));
    setup();
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("401 → /login?next=<URL hiện tại kèm bộ lọc>", async () => {
    window.history.replaceState(null, "", "/admin/bookings?status=PENDING&bookingId=7");
    serve(() => json(401, { error: { code: "UNAUTHORIZED", message: "x" } }));
    setup("status=PENDING&bookingId=7");
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith(
        `/login?next=${encodeURIComponent("/admin/bookings?status=PENDING&bookingId=7")}`,
      ),
    );
    window.history.replaceState(null, "", "/");
  });
});

describe("TC-108 form bộ lọc", () => {
  const form = () => screen.getByRole("form", { name: "Bộ lọc đơn" });

  it("ô Sân khoá khi chưa chọn cụm; chọn cụm A → sân của A; đổi sang B xoá sân", async () => {
    serve(() => json(200, listResponse()));
    setup("", true);
    await screen.findByRole("table");
    const venue = within(form()).getByLabelText("Cụm sân") as HTMLSelectElement;
    const courtSelect = within(form()).getByLabelText("Sân") as HTMLSelectElement;
    expect(courtSelect.disabled).toBe(true);
    await waitFor(() => expect(venue.options.length).toBe(3));
    expect(venue.options[2].textContent).toBe("Cụm Đêm Xanh (Ngừng hoạt động)");

    fireEvent.change(venue, { target: { value: "2" } });
    await waitFor(() => expect(courtSelect.options.length).toBe(2));
    expect(courtSelect.disabled).toBe(false);
    fireEvent.change(courtSelect, { target: { value: "5" } });
    expect(courtSelect.value).toBe("5");

    fireEvent.change(venue, { target: { value: "3" } });
    await waitFor(() => expect(courtSelect.options[1]?.textContent).toBe("Sân A – Pickleball"));
    expect(courtSelect.value).toBe("");
  });

  it("nhập Mã đơn → ô khác mờ + chú thích; Áp dụng ghi ?id=", async () => {
    serve(() => json(200, listResponse()));
    setup("", true);
    await screen.findByRole("table");
    fireEvent.change(within(form()).getByLabelText("Mã đơn"), { target: { value: "123" } });
    expect(screen.getByText("Tìm theo mã đơn bỏ qua các bộ lọc khác")).toBeTruthy();
    expect(
      within(form()).getByLabelText("Khách").closest("[data-slot=field]")?.className,
    ).toContain("[&_input]:bg-muted");
    fireEvent.click(within(form()).getByRole("button", { name: "Áp dụng" }));
    await waitFor(() =>
      expect(pushState).toHaveBeenLastCalledWith(null, "", "/admin/bookings?id=123"),
    );
  });

  it("ngày ngược / q 1 ký tự → lỗi dưới ô, KHÔNG đổi URL, không gọi API thêm", async () => {
    serve(() => json(200, listResponse()));
    setup("", true);
    await screen.findByRole("table");
    const calls = listCalls().length;
    fireEvent.change(within(form()).getByLabelText("Từ ngày"), { target: { value: "2026-11-29" } });
    fireEvent.change(within(form()).getByLabelText("Đến ngày"), {
      target: { value: "2026-11-23" },
    });
    fireEvent.change(within(form()).getByLabelText("Khách"), { target: { value: "  a  " } });
    fireEvent.click(within(form()).getByRole("button", { name: "Áp dụng" }));
    await screen.findByText("Ngày kết thúc phải từ ngày bắt đầu trở đi");
    expect(screen.getByText("Nhập ít nhất 2 ký tự")).toBeTruthy();
    expect(pushState).not.toHaveBeenCalled();
    expect(listCalls().length).toBe(calls);
  });

  it("hợp lệ: q được chuẩn hoá, về trang 1, giữ sắp xếp", async () => {
    serve(() => json(200, listResponse()));
    setup("page=3&sort=start_desc", true);
    await screen.findByRole("table");
    fireEvent.change(within(form()).getByLabelText("Khách"), {
      target: { value: "  Nguyễn   An " },
    });
    fireEvent.change(within(form()).getByLabelText("Trạng thái"), {
      target: { value: "CONFIRMED" },
    });
    fireEvent.click(within(form()).getByRole("button", { name: "Áp dụng" }));
    await waitFor(() =>
      expect(pushState).toHaveBeenLastCalledWith(
        null,
        "",
        `/admin/bookings?status=CONFIRMED&q=${encodeURIComponent("Nguyễn An").replace(/%20/g, "+")}&sort=start_desc`,
      ),
    );
  });

  it("điện thoại: nút 'Bộ lọc' kèm số bộ lọc đang bật, mở Sheet có form", async () => {
    serve(() => json(200, listResponse()));
    setup("status=PENDING&q=An");
    const button = await screen.findByRole("button", { name: /Bộ lọc/ });
    expect(button.textContent).toContain("2");
    expect(screen.queryByRole("form", { name: "Bộ lọc đơn" })).toBeNull();
    fireEvent.click(button);
    expect(await screen.findByRole("form", { name: "Bộ lọc đơn" })).toBeTruthy();
    expect((screen.getByLabelText("Khách") as HTMLInputElement).value).toBe("An");
  });
});

describe("wave5 bảng đơn: sắp xếp theo cột, chip bộ lọc", () => {
  it("≥ 1024px: cột Giờ chơi có aria-sort theo ?sort; bấm đổi chiều trên URL, về trang 1", async () => {
    serve(() => json(200, listResponse()));
    setup("status=PENDING&page=2", true);
    const table = await screen.findByRole("table");
    const th = within(table).getByRole("columnheader", { name: /Giờ chơi/ });
    expect(th.getAttribute("aria-sort")).toBe("ascending");
    // Cột không có kiểu sắp xếp của API thì không có nút
    expect(
      within(table).getByRole("columnheader", { name: "Khách" }).querySelector("button"),
    ).toBeNull();
    fireEvent.click(within(th).getByRole("button", { name: "Giờ chơi, sắp xếp muộn trước" }));
    expect(pushState).toHaveBeenLastCalledWith(
      null,
      "",
      "/admin/bookings?status=PENDING&sort=start_desc",
    );
  });

  it("≥ 1024px ẩn ô chọn Sắp xếp (trùng tiêu đề cột); điện thoại vẫn có", async () => {
    serve(() => json(200, listResponse()));
    const { unmount } = setup("", true);
    await screen.findByRole("table");
    expect(screen.queryByLabelText("Sắp xếp")).toBeNull();
    unmount();
    setup("", false);
    await screen.findByRole("button", { name: /#000123/ });
    expect(screen.getByLabelText("Sắp xếp")).toBeTruthy();
  });

  it("chip: hiện theo bộ lọc, ✕ bỏ đúng một bộ lọc, 'Xoá tất cả bộ lọc' bỏ hết", async () => {
    serve(() => json(200, listResponse()));
    setup("status=PENDING&q=An&sort=start_desc");
    const group = await screen.findByRole("group", { name: "Bộ lọc đang áp dụng" });
    expect(within(group).getByText("Trạng thái: Chờ xác nhận")).toBeTruthy();
    fireEvent.click(within(group).getByRole("button", { name: 'Bỏ lọc Khách: "An"' }));
    expect(pushState).toHaveBeenLastCalledWith(
      null,
      "",
      "/admin/bookings?status=PENDING&sort=start_desc",
    );
    fireEvent.click(within(group).getByRole("button", { name: "Xoá tất cả bộ lọc" }));
    expect(pushState).toHaveBeenLastCalledWith(null, "", "/admin/bookings?sort=start_desc");
  });

  it("không lọc thì không có hàng chip", async () => {
    serve(() => json(200, listResponse()));
    setup();
    await screen.findByRole("button", { name: /#000123/ });
    expect(screen.queryByRole("group", { name: "Bộ lọc đang áp dụng" })).toBeNull();
  });
});

// excel-export TC-L20..L22 (AC-01.1, AC-01.4, BR-12): nút "Xuất Excel" dùng đúng bộ lọc đang áp dụng.
describe("excel-export: nút Xuất Excel", () => {
  const exportBtn = () => screen.getByRole("button", { name: /Xuất Excel|Đang tạo file/ });
  const isDisabled = () => (exportBtn() as HTMLButtonElement).disabled;
  const exportCalls = () => requests.filter((u) => u.startsWith("/api/admin/exports"));

  beforeEach(() => {
    Object.assign(URL, { createObjectURL: vi.fn(() => "blob:x"), revokeObjectURL: vi.fn() });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
  });

  const serveWithExport = (list: Handler) =>
    serve((url) => (url.startsWith("/api/admin/exports") ? xlsxResponse() : list(url)));

  it("TC-L20 đang tải lần đầu và lỗi: khoá; rỗng và có dữ liệu: bật (Q10)", async () => {
    serveWithExport(() => json(200, listResponse()));
    setup();
    expect(isDisabled()).toBe(true);
    await screen.findByRole("button", { name: /#000123/ });
    expect(isDisabled()).toBe(false);
    cleanup();

    serveWithExport(() => json(500, { error: { code: "INTERNAL_ERROR", message: "x" } }));
    setup();
    await screen.findByText("Không tải được danh sách đơn");
    expect(isDisabled()).toBe(true);
    cleanup();

    serveWithExport(() => json(200, listResponse([], { total: 0 })));
    setup();
    await screen.findByText("Không có đơn nào phù hợp bộ lọc");
    expect(isDisabled()).toBe(false);
  });

  it("TC-L21 không có from / to trên URL: dùng meta.from / meta.to; gửi sort, status, q, courtId, venueId; không page, id", async () => {
    serveWithExport(() =>
      json(200, listResponse([item()], { from: "2026-11-20", to: "2026-11-26" })),
    );
    setup("venueId=2&courtId=5&status=PENDING&q=An&sort=start_desc&page=1");
    await screen.findByRole("button", { name: /#000123/ });
    fireEvent.click(exportBtn());
    await waitFor(() => expect(exportCalls()).toHaveLength(1));
    const params = new URL(exportCalls()[0], "http://x").searchParams;
    expect(Object.fromEntries(params)).toEqual({
      from: "2026-11-20",
      to: "2026-11-26",
      venueId: "2",
      courtId: "5",
      status: "PENDING",
      q: "An",
      sort: "start_desc",
    });
  });

  it.each(["id=7", "recurringId=12", "customerId=12"])(
    "TC-L19/M05 URL có %s: nút khoá kèm gợi ý, bấm không gọi API xuất",
    async (query) => {
      serveWithExport(() => json(200, listResponse([item()], { from: null, to: null })));
      setup(query);
      await screen.findByRole("button", { name: /#000123/ });
      expect(isDisabled()).toBe(true);
      const hint = screen.getByText("Bỏ lọc theo mã đơn / chuỗi để xuất Excel");
      expect(exportBtn().getAttribute("aria-describedby")).toBe(hint.id);
      fireEvent.click(exportBtn());
      expect(exportCalls()).toHaveLength(0);
    },
  );

  it("TC-L22 điện thoại: nút nằm ngay sau nút 'Bộ lọc' trong cùng nhóm", async () => {
    serveWithExport(() => json(200, listResponse()));
    setup();
    await screen.findByRole("button", { name: /#000123/ });
    const filter = screen.getByRole("button", { name: /^Bộ lọc/ });
    expect(filter.getAttribute("data-tour")).toBe("bookings-filter-button");
    const group = filter.parentElement as HTMLElement;
    expect(group.contains(exportBtn())).toBe(true);
    expect(filter.nextElementSibling?.contains(exportBtn())).toBe(true);
  });

  it("máy tính: nút nằm trong thanh công cụ cạnh Mật độ; khối lọc có data-tour bookings-filters", async () => {
    serveWithExport(() => json(200, listResponse()));
    setup("", true);
    await screen.findByRole("table");
    const filters = document.querySelector('[data-tour="bookings-filters"]');
    expect(filters?.closest("form")).not.toBeNull();
    // Bước 2 chỉ tô cụm / trạng thái / khách: không chứa ô ngày
    expect(filters?.querySelector("select")).not.toBeNull();
    expect(filters?.querySelector('[data-tour="bookings-date-range"]')).toBeNull();
    expect(filters?.contains(screen.getByLabelText("Khách"))).toBe(true);
    expect(document.querySelector('[data-tour="bookings-date-range"]')).not.toBeNull();
    expect(exportBtn().getAttribute("data-tour")).toBe("bookings-export");
  });

  it("TC-M16 đổi bố cục qua 1024px khi đang xuất: không huỷ request, nút mới vẫn 'Đang tạo file…', xong thì tải file", async () => {
    const listeners = new Set<() => void>();
    let wide = false;
    vi.stubGlobal(
      "matchMedia",
      (query: string) =>
        ({
          get matches() {
            return wide && query.includes("min-width");
          },
          addEventListener: (_: string, fn: () => void) => listeners.add(fn),
          removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
        }) as unknown as MediaQueryList,
    );
    let release: (r: Response) => void = () => undefined;
    let exportSignal: AbortSignal | null | undefined;
    fetchMock.mockImplementation(((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith("/api/admin/exports")) {
        exportSignal = init?.signal;
        requests.push(url);
        return new Promise<Response>((resolve) => {
          release = resolve;
        });
      }
      requests.push(url);
      if (url.startsWith("/api/admin/venues?")) return Promise.resolve(json(200, VENUES));
      return Promise.resolve(json(200, listResponse()));
    }) as typeof fetch);
    search = new URLSearchParams();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <AdminBookingsPage />
      </QueryClientProvider>,
    );
    await screen.findByRole("button", { name: /#000123/ });
    fireEvent.click(exportBtn());
    await waitFor(() => expect(exportBtn().textContent).toBe("Đang tạo file…"));

    wide = true;
    act(() => listeners.forEach((fn) => fn()));
    await screen.findByRole("table");
    expect(screen.getAllByRole("button", { name: /Xuất Excel|Đang tạo file/ })).toHaveLength(1);
    expect(exportBtn().textContent).toBe("Đang tạo file…");
    expect((exportBtn() as HTMLButtonElement).disabled).toBe(true);
    expect(exportSignal?.aborted).toBe(false);
    expect(exportCalls()).toHaveLength(1);

    await act(async () => release(xlsxResponse()));
    await waitFor(() => expect(exportBtn().textContent).toBe("Xuất Excel"));
    expect(HTMLAnchorElement.prototype.click).toHaveBeenCalledTimes(1);
    expect(exportCalls()).toHaveLength(1);
  });
});
