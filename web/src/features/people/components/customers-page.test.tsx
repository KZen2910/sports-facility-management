// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiError, customer, customerDetail, customerList, json } from "../fixtures";
import { CustomersPage } from "./customers-page";

// people TC-139 (trang khách + bảng chi tiết) và TC-140 (hộp ngừng khách).

const refresh = vi.fn();
const push = vi.fn();
let search = new URLSearchParams();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh }),
  useSearchParams: () => search,
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

type Handler = (url: string) => Response | Promise<Response>;
const fetchMock = vi.fn<typeof fetch>();
const calls: Array<{ url: string; method: string; body: unknown }> = [];
const pushState = vi.spyOn(window.history, "pushState");
const replaceState = vi.spyOn(window.history, "replaceState");

const DETAIL = /^\/api\/admin\/customers\/\d+$/;

function serve(
  list: Handler,
  detail: Handler = () => json(200, { data: customerDetail(), meta: {} }),
  write: Handler = () => json(500, {}),
) {
  fetchMock.mockImplementation(async (input, init) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (method !== "GET") return write(url);
    if (DETAIL.test(url)) return detail(url);
    if (url.startsWith("/api/admin/customers")) return list(url);
    return json(200, { data: [], meta: {} });
  });
}

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

let client: QueryClient;
function setup(query = "", wide = false) {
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
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <CustomersPage />
    </QueryClientProvider>,
  );
}

const detailCalls = () => calls.filter((c) => c.method === "GET" && DETAIL.test(c.url));
const writes = () => calls.filter((c) => c.method !== "GET");

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", ResizeObserverStub);
  [refresh, push, fetchMock, toast.success, toast.error].forEach((f) => f.mockReset());
  pushState.mockClear();
  replaceState.mockClear();
  calls.length = 0;
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("TC-139 danh sách khách", () => {
  it("thẻ đủ số liệu, ngày giờ VN, không nút Thêm, một h1, tổng", async () => {
    serve(() =>
      json(
        200,
        customerList(
          [
            customer(),
            customer({
              id: 13,
              name: "Lê Bình",
              phone: null,
              stats: { bookedCount: 4, upcomingCount: 0, lastPlayedAt: null },
            }),
          ],
          { total: 45, totalPages: 3 },
        ),
      ),
    );
    setup();
    expect(screen.getAllByTestId("skeleton-card")).toHaveLength(4);
    const an = await screen.findByRole("button", { name: /Nguyễn An/ });
    for (const part of [
      "an@gmail.com",
      "0901 234 567",
      "Đã đặt: 8",
      "Sắp tới: 6",
      "Chơi gần nhất: 20/11/2026",
      "Đăng ký: 01/11/2026",
      "Đang hoạt động",
    ]) {
      expect(an.textContent).toContain(part);
    }
    const binh = screen.getByRole("button", { name: /Lê Bình/ });
    expect(binh.textContent).toContain("Chơi gần nhất: —");
    expect(screen.getByText("45 khách hàng")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Thêm/ })).toBeNull();
    expect(screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent)).toEqual([
      "Khách hàng",
    ]);
  });

  it("che liên hệ trên bản demo → chuỗi đã che + 'Đã ẩn trên bản demo'", async () => {
    serve(() =>
      json(
        200,
        customerList([
          customer({ email: "n***@gmail.com", phone: "09******67", contactMasked: true }),
        ]),
      ),
    );
    setup("", true);
    const table = await screen.findByRole("table");
    expect(table.textContent).toContain("n***@gmail.com");
    expect(table.textContent).toContain("09******67");
    expect(table.textContent).toContain("Đã ẩn trên bản demo");
  });

  it("sắp xếp 3 kiểu, đổi sắp về trang 1; sort lạ trên URL bị bỏ", async () => {
    serve(() => json(200, customerList()));
    setup("sort=abc&page=2");
    await screen.findByText("Nguyễn An");
    expect(calls[0].url).toBe("/api/admin/customers?page=2");
    const select = screen.getByLabelText("Sắp xếp");
    expect(Array.from((select as HTMLSelectElement).options).map((o) => o.text)).toEqual([
      "Mới đăng ký nhất",
      "Tên A–Z",
      "Nhiều đơn sắp tới nhất",
    ]);
    fireEvent.change(select, { target: { value: "upcoming_desc" } });
    expect(pushState).toHaveBeenLastCalledWith(null, "", "/admin/customers?sort=upcoming_desc");
  });

  it("lỗi + Thử lại; rỗng không lọc / có lọc", async () => {
    serve(() => apiError(503, "SERVER_BUSY"));
    setup();
    expect(await screen.findByText("Không tải được danh sách khách hàng")).toBeTruthy();
    expect(screen.getByText("Hệ thống đang bận, vui lòng thử lại")).toBeTruthy();
    cleanup();
    serve(() => json(200, customerList([], { totalPages: 0 })));
    setup();
    expect(await screen.findByText("Chưa có khách hàng nào")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Thêm nhân viên" })).toBeNull();
    cleanup();
    setup("status=INACTIVE");
    expect(await screen.findByText("Không có khách hàng nào phù hợp")).toBeTruthy();
  });

  it("bấm thẻ → ?customerId=12 giữ bộ lọc / trang", async () => {
    serve(() => json(200, customerList()));
    setup("status=ACTIVE&page=2");
    fireEvent.click(await screen.findByRole("button", { name: /Nguyễn An/ }));
    expect(replaceState).toHaveBeenLastCalledWith(
      null,
      "",
      "/admin/customers?status=ACTIVE&page=2&customerId=12",
    );
  });
});

describe("TC-139 bảng chi tiết khách", () => {
  it("số liệu, 5 đơn gần nhất, link Xem tất cả đơn", async () => {
    serve(() => json(200, customerList()));
    setup("customerId=12");
    const sheet = await screen.findByRole("dialog");
    await within(sheet).findByText("Số liệu đặt sân");
    expect(detailCalls()[0].url).toBe("/api/admin/customers/12");
    const text = sheet.textContent ?? "";
    for (const part of [
      "Sắp tới6",
      "Đã qua2",
      "Đã huỷ1",
      "Chuỗi định kỳ đang hoạt động1",
      "Thứ Bảy, 28/11/2026",
      "18:00 – 19:30",
      "Cụm ABC – Sân 1",
      "450.000",
      "Đã xác nhận",
      "20/11/2026",
    ]) {
      expect(text).toContain(part);
    }
    expect(within(sheet).getByRole("link", { name: "an@gmail.com" }).getAttribute("href")).toBe(
      "mailto:an@gmail.com",
    );
    expect(within(sheet).getByRole("link", { name: "Xem tất cả đơn" }).getAttribute("href")).toBe(
      "/admin/bookings?customerId=12&sort=start_desc",
    );
  });

  it("khách chưa đặt → 'Khách này chưa đặt sân'; liên hệ che → không tel: / mailto:", async () => {
    serve(
      () => json(200, customerList()),
      () =>
        json(200, {
          data: customerDetail({
            recentBookings: [],
            email: "n***@gmail.com",
            phone: "09******67",
            contactMasked: true,
          }),
          meta: {},
        }),
    );
    setup("customerId=12");
    const sheet = await screen.findByRole("dialog");
    expect(await within(sheet).findByText("Khách này chưa đặt sân")).toBeTruthy();
    expect(sheet.querySelector('a[href^="tel:"], a[href^="mailto:"]')).toBeNull();
    expect(within(sheet).getAllByText("Đã ẩn trên bản demo")).toHaveLength(2);
  });

  it("404 → 'Không tìm thấy khách hàng'; customerId=abc → không gọi API", async () => {
    serve(
      () => json(200, customerList()),
      () => apiError(404, "CUSTOMER_NOT_FOUND"),
    );
    setup("customerId=12");
    expect(
      await within(await screen.findByRole("dialog")).findByText("Không tìm thấy khách hàng"),
    ).toBeTruthy();
    cleanup();
    calls.length = 0;
    setup("customerId=abc");
    expect(
      await within(await screen.findByRole("dialog")).findByText("Không tìm thấy khách hàng"),
    ).toBeTruthy();
    await screen.findByText("Nguyễn An");
    expect(detailCalls()).toHaveLength(0);
  });
});

describe("TC-140 hộp ngừng khách", () => {
  async function openDialog(write: Handler, detail = customerDetail()) {
    serve(
      () => json(200, customerList()),
      () => json(200, { data: detail, meta: {} }),
      write,
    );
    setup("customerId=12");
    const sheet = await screen.findByRole("dialog");
    fireEvent.click(
      await within(sheet).findByRole("button", {
        name: detail.isActive ? "Ngừng hoạt động" : "Mở lại",
      }),
    );
    return screen.findByRole("alertdialog");
  }

  const ok = (cancelledCount: number) => () =>
    json(200, { data: { customer: customer({ isActive: false }), cancelledCount } });

  it("6 đơn: câu số đơn, mặc định không chọn; lý do 4 / 301 ký tự → lỗi, không gửi", async () => {
    const dialog = await openDialog(ok(6));
    expect(within(dialog).getByText("Khách có 6 đơn sắp tới")).toBeTruthy();
    const cb = within(dialog).getByRole("checkbox", { name: "Huỷ luôn các đơn sắp tới" });
    expect(cb.getAttribute("aria-checked")).toBe("false");
    expect(within(dialog).queryByLabelText("Lý do huỷ")).toBeNull();
    fireEvent.click(cb);
    const reason = await within(dialog).findByLabelText("Lý do huỷ");
    for (const value of ["abcd", "a".repeat(301)]) {
      fireEvent.change(reason, { target: { value } });
      fireEvent.click(within(dialog).getByRole("button", { name: "Ngừng hoạt động" }));
      expect(await within(dialog).findByText("Lý do huỷ cần từ 5 đến 300 ký tự")).toBeTruthy();
    }
    expect(within(dialog).getByText(/301\/300/)).toBeTruthy();
    expect(writes()).toHaveLength(0);
  });

  it("chọn huỷ + lý do hợp lệ → body đúng, toast huỷ 6 đơn, tải lại khách + đơn", async () => {
    const dialog = await openDialog(ok(6));
    fireEvent.click(within(dialog).getByRole("checkbox", { name: "Huỷ luôn các đơn sắp tới" }));
    fireEvent.change(await within(dialog).findByLabelText("Lý do huỷ"), {
      target: { value: "  Khách giữ   sân hàng loạt " },
    });
    const invalidate = vi.spyOn(client, "invalidateQueries");
    fireEvent.click(within(dialog).getByRole("button", { name: "Ngừng hoạt động" }));
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Đã ngừng hoạt động tài khoản và huỷ 6 đơn"),
    );
    expect(writes()[0]).toEqual({
      url: "/api/admin/customers/12/status",
      method: "PATCH",
      body: { isActive: false, cancelUpcoming: true, reason: "Khách giữ sân hàng loạt" },
    });
    const keys = invalidate.mock.calls.map(([f]) => JSON.stringify(f?.queryKey));
    for (const key of [["admin", "customers"], ["admin", "customer", 12], ["admin-bookings"]]) {
      expect(keys).toContain(JSON.stringify(key));
    }
  });

  it("gõ lý do rồi bỏ chọn → body chỉ { isActive: false } (Q-QA-03)", async () => {
    const dialog = await openDialog(ok(0));
    const cb = within(dialog).getByRole("checkbox", { name: "Huỷ luôn các đơn sắp tới" });
    fireEvent.click(cb);
    fireEvent.change(await within(dialog).findByLabelText("Lý do huỷ"), {
      target: { value: "ab" },
    });
    fireEvent.click(cb);
    fireEvent.click(within(dialog).getByRole("button", { name: "Ngừng hoạt động" }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0].body).toEqual({ isActive: false });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Đã ngừng hoạt động tài khoản"));
  });

  it("đã chọn huỷ nhưng API trả cancelledCount 0 → không ghi 'huỷ 0 đơn' (Q-QA-02)", async () => {
    const dialog = await openDialog(ok(0));
    fireEvent.click(within(dialog).getByRole("checkbox", { name: "Huỷ luôn các đơn sắp tới" }));
    fireEvent.change(await within(dialog).findByLabelText("Lý do huỷ"), {
      target: { value: "Khách giữ sân" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Ngừng hoạt động" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Đã ngừng hoạt động tài khoản"));
  });

  it("0 đơn sắp tới → ẩn ô chọn", async () => {
    const base = customerDetail();
    const dialog = await openDialog(
      ok(0),
      customerDetail({ stats: { ...base.stats, upcomingCount: 0 } }),
    );
    expect(within(dialog).getByText("Khách không có đơn sắp tới")).toBeTruthy();
    expect(within(dialog).queryByRole("checkbox")).toBeNull();
  });

  it("409 → đóng, toast câu tải lại; 403 demo → câu trong hộp", async () => {
    let dialog = await openDialog(() => apiError(403, "DEMO_ACCOUNT_READONLY"));
    fireEvent.click(within(dialog).getByRole("button", { name: "Ngừng hoạt động" }));
    expect(
      await within(dialog).findByText("Tài khoản demo không được thực hiện thao tác này"),
    ).toBeTruthy();
    cleanup();
    dialog = await openDialog(() => apiError(409, "ACCOUNT_STATUS_CHANGED"));
    fireEvent.click(within(dialog).getByRole("button", { name: "Ngừng hoạt động" }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Trạng thái tài khoản đã thay đổi, vui lòng tải lại",
        expect.anything(),
      ),
    );
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  });

  it("mở lại khách đang ngừng → body { isActive: true }", async () => {
    const dialog = await openDialog(
      () => json(200, { data: { customer: customer(), cancelledCount: 0 } }),
      customerDetail({ isActive: false }),
    );
    expect(within(dialog).getByText(/Đơn đã huỷ không được khôi phục/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Mở lại" }));
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(expect.stringMatching(/^Đã mở lại tài khoản /)),
    );
    expect(writes()[0].body).toEqual({ isActive: true });
  });

  it("Esc trong hộp chỉ đóng hộp, bảng chi tiết còn", async () => {
    const dialog = await openDialog(ok(0));
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(replaceState).not.toHaveBeenCalled();
  });
});

describe("wave5 bảng khách: sắp xếp theo cột, chip, Gọn / Thoáng", () => {
  it("≥ 768px: chỉ cột sắp được mới có nút; cột đang sắp có aria-sort; bấm đổi sort về trang 1", async () => {
    serve(() => json(200, customerList([customer()])));
    setup("sort=name_asc&page=2", true);
    const table = await screen.findByRole("table");
    const name = within(table).getByRole("columnheader", { name: /Họ tên/ });
    expect(name.getAttribute("aria-sort")).toBe("ascending");
    const created = within(table).getByRole("columnheader", { name: /Ngày đăng ký/ });
    expect(created.hasAttribute("aria-sort")).toBe(false);
    expect(
      within(table).getByRole("columnheader", { name: "Liên hệ" }).querySelector("button"),
    ).toBeNull();
    fireEvent.click(
      within(created).getByRole("button", { name: "Ngày đăng ký, sắp xếp mới đăng ký nhất" }),
    );
    expect(pushState).toHaveBeenLastCalledWith(null, "", "/admin/customers");
    fireEvent.click(
      within(within(table).getByRole("columnheader", { name: /Sắp tới/ })).getByRole("button"),
    );
    expect(pushState).toHaveBeenLastCalledWith(null, "", "/admin/customers?sort=upcoming_desc");
  });

  it("mặc định created_desc: cột Ngày đăng ký có aria-sort descending", async () => {
    serve(() => json(200, customerList([customer()])));
    setup("", true);
    const table = await screen.findByRole("table");
    expect(
      within(table)
        .getByRole("columnheader", { name: /Ngày đăng ký/ })
        .getAttribute("aria-sort"),
    ).toBe("descending");
    expect(screen.queryByLabelText("Sắp xếp")).toBeNull();
    expect(screen.getByRole("button", { name: "Gọn" })).toBeTruthy();
  });

  it("chip theo ô tìm và trạng thái; ✕ bỏ đúng một bộ lọc; xoá tất cả giữ sort", async () => {
    serve(() => json(200, customerList([customer()])));
    setup("q=an&status=ACTIVE&sort=name_asc");
    const group = await screen.findByRole("group", { name: "Bộ lọc đang áp dụng" });
    expect(within(group).getByText('Tìm: "an"')).toBeTruthy();
    fireEvent.click(
      within(group).getByRole("button", { name: "Bỏ lọc Trạng thái: Đang hoạt động" }),
    );
    expect(pushState).toHaveBeenLastCalledWith(null, "", "/admin/customers?q=an&sort=name_asc");
    fireEvent.click(within(group).getByRole("button", { name: "Xoá tất cả bộ lọc" }));
    expect(pushState).toHaveBeenLastCalledWith(null, "", "/admin/customers?sort=name_asc");
  });

  it("không lọc thì không có hàng chip", async () => {
    serve(() => json(200, customerList([customer()])));
    setup();
    await screen.findByRole("button", { name: /Nguyễn An/ });
    expect(screen.queryByRole("group", { name: "Bộ lọc đang áp dụng" })).toBeNull();
  });
});
