// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VENUES, apiError, json, staff, staffList } from "../fixtures";
import { StaffPage } from "./staff-page";

// people TC-133..TC-138: 4 trạng thái, ô tìm < 2 ký tự không gửi, hộp thêm nhân viên, hộp mật khẩu
// tạm (một lần, không lưu), gán cụm, đặt lại mật khẩu, ngừng / mở lại.

const refresh = vi.fn();
const push = vi.fn();
let search = new URLSearchParams();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh }),
  useSearchParams: () => search,
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

type Handler = (url: string, init?: RequestInit) => Response | Promise<Response>;
const fetchMock = vi.fn<typeof fetch>();
const calls: Array<{ url: string; method: string; body: unknown }> = [];
const pushState = vi.spyOn(window.history, "pushState");

function serve(list: Handler, write: Handler = () => json(500, {})) {
  fetchMock.mockImplementation(async (input, init) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (url.startsWith("/api/admin/venues?")) return json(200, VENUES);
    if (method !== "GET") return write(url, init);
    return list(url, init);
  });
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
      <StaffPage />
    </QueryClientProvider>,
  );
}

const listCalls = () =>
  calls.filter((c) => c.method === "GET" && c.url.startsWith("/api/admin/staff"));
const writes = () => calls.filter((c) => c.method !== "GET");

/** Mở menu thao tác (Radix mở bằng phím) rồi chọn một mục. */
async function chooseAction(name: string, label: string) {
  const trigger = await screen.findByRole("button", { name: `Thao tác với ${name}` });
  fireEvent.keyDown(trigger, { key: "Enter" });
  fireEvent.click(await screen.findByRole("menuitem", { name: label }));
}

// Checkbox của Radix đo kích thước bằng ResizeObserver (jsdom không có)
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", ResizeObserverStub);
  [refresh, push, fetchMock, toast.success, toast.error].forEach((f) => f.mockReset());
  pushState.mockClear();
  calls.length = 0;
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("TC-133 danh sách nhân viên, 4 trạng thái", () => {
  it("đang tải → skeleton; có dữ liệu: thẻ đủ nội dung, tổng, một h1, menu có aria-label", async () => {
    serve(() =>
      json(
        200,
        staffList(
          [
            staff(),
            staff({
              id: 8,
              name: "Lê An",
              phone: null,
              isActive: false,
              venues: [{ id: 4, name: "Hoàng Hôn", isActive: false }],
            }),
            staff({ id: 9, name: "Phạm Cường", venues: [] }),
          ],
          { total: 25, totalPages: 2 },
        ),
      ),
    );
    setup();
    expect(screen.getAllByTestId("skeleton-card")).toHaveLength(4);
    const cards = await screen.findByTestId("staff-cards");
    const [binh, an, cuong] = Array.from(cards.children) as HTMLElement[];
    expect(binh.textContent).toContain("binh@gmail.com");
    expect(binh.textContent).toContain("0912 345 678");
    expect(binh.textContent).toContain("Cụm ABC");
    expect(binh.textContent).toContain("Đang hoạt động");
    expect(binh.textContent).toContain("24/11/2026");
    expect(an.textContent).toContain("—");
    expect(an.textContent).toContain("Hoàng Hôn · Ngừng hoạt động");
    expect(cuong.textContent).toContain("Chưa gán cụm");
    expect(screen.getByText("25 nhân viên")).toBeTruthy();
    expect(screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent)).toEqual([
      "Nhân viên",
    ]);
    expect(screen.getByRole("button", { name: "Thao tác với Trần Bình" })).toBeTruthy();
    expect(screen.getByRole("navigation", { name: "Phân trang" })).toBeTruthy();
  });

  it("màn rộng → bảng có tiêu đề cột", async () => {
    serve(() => json(200, staffList()));
    setup("", true);
    const table = await screen.findByRole("table");
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((h) => h.textContent),
    ).toEqual(["Họ tên", "Liên hệ", "Cụm sân", "Trạng thái", "Ngày tạo", "Thao tác"]);
  });

  it("lỗi 500 → câu + Thử lại gọi lại API", async () => {
    serve(() => apiError(500, "INTERNAL_ERROR"));
    setup();
    expect(await screen.findByText("Không tải được danh sách nhân viên")).toBeTruthy();
    const before = listCalls().length;
    serve(() => json(200, staffList()));
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    await screen.findByText("Trần Bình");
    expect(listCalls().length).toBe(before + 1);
  });

  it("rỗng không lọc → 'Chưa có nhân viên nào' + Thêm nhân viên", async () => {
    serve(() => json(200, staffList([], { totalPages: 0 })));
    setup();
    expect(await screen.findByText("Chưa có nhân viên nào")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Thêm nhân viên" })).toHaveLength(2);
    expect(screen.queryByRole("navigation", { name: "Phân trang" })).toBeNull();
  });

  it("rỗng có lọc → 'Không có nhân viên nào phù hợp' + Xoá bộ lọc về /admin/staff", async () => {
    serve(() => json(200, staffList([], { totalPages: 0 })));
    setup("status=INACTIVE&venueId=2");
    await screen.findByText("Không có nhân viên nào phù hợp");
    expect(listCalls()[0].url).toBe("/api/admin/staff?status=INACTIVE&venueId=2");
    const buttons = screen.getAllByRole("button", { name: "Xoá bộ lọc" });
    fireEvent.click(buttons[buttons.length - 1]);
    expect(pushState).toHaveBeenLastCalledWith(null, "", "/admin/staff");
  });

  it("trang vượt → 'Về trang 1'", async () => {
    serve(() => json(200, staffList([], { total: 25, totalPages: 2, page: 5 })));
    setup("page=5");
    fireEvent.click(await screen.findByRole("button", { name: "Về trang 1" }));
    expect(pushState).toHaveBeenLastCalledWith(null, "", "/admin/staff");
  });

  it("403 → refresh (AreaGate); 401 → /login?next=", async () => {
    serve(() => apiError(403, "FORBIDDEN"));
    setup();
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    cleanup();
    serve(() => apiError(401, "SESSION_EXPIRED"));
    setup();
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith(expect.stringMatching(/^\/login\?next=/)),
    );
  });
});

describe("TC-134 ô tìm", () => {
  it("1 ký tự / toàn khoảng trắng: báo lỗi, không đổi URL; 'an' → ?q=an", async () => {
    serve(() => json(200, staffList()));
    setup("page=3");
    await screen.findByText("Trần Bình");
    const input = screen.getByLabelText("Tìm kiếm");
    for (const value of ["a", "   "]) {
      fireEvent.change(input, { target: { value } });
      fireEvent.click(screen.getByRole("button", { name: "Áp dụng" }));
      expect(await screen.findByText("Nhập ít nhất 2 ký tự")).toBeTruthy();
      expect(pushState).not.toHaveBeenCalled();
    }
    fireEvent.change(input, { target: { value: " an " } });
    fireEvent.click(screen.getByRole("button", { name: "Áp dụng" }));
    await waitFor(() => expect(pushState).toHaveBeenLastCalledWith(null, "", "/admin/staff?q=an"));
  });
});

describe("TC-135, TC-136 thêm nhân viên + mật khẩu tạm", () => {
  const PASSWORD = "Xk7mPq2rTn4w";

  async function openCreate() {
    fireEvent.click((await screen.findAllByRole("button", { name: "Thêm nhân viên" }))[0]);
    const dialog = await screen.findByRole("dialog");
    await within(dialog).findByRole("checkbox", { name: "Cụm ABC" });
    return dialog;
  }

  const fill = (dialog: HTMLElement, email = "Binh@Gmail.com") => {
    fireEvent.change(within(dialog).getByLabelText("Họ tên"), { target: { value: "Trần Bình" } });
    fireEvent.change(within(dialog).getByLabelText("Email"), { target: { value: email } });
    fireEvent.change(within(dialog).getByLabelText(/Số điện thoại/), {
      target: { value: "0912 345 678" },
    });
  };

  it("chỉ cụm đang hoạt động; gửi rỗng → lỗi dưới ô, không request", async () => {
    serve(() => json(200, staffList()));
    setup();
    const dialog = await openCreate();
    expect(within(dialog).queryByRole("checkbox", { name: /Hoàng Hôn/ })).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "Tạo" }));
    expect(await within(dialog).findByText("Vui lòng nhập họ tên")).toBeTruthy();
    expect(within(dialog).getByText("Vui lòng nhập email")).toBeTruthy();
    expect(writes()).toHaveLength(0);
  });

  it("409 EMAIL_TAKEN → dưới ô email; 422 / 403 demo / 429 → câu trong hộp, giữ dữ liệu", async () => {
    let reply = apiError(409, "EMAIL_TAKEN");
    serve(
      () => json(200, staffList()),
      () => reply,
    );
    setup();
    const dialog = await openCreate();
    fill(dialog);
    fireEvent.click(within(dialog).getByRole("button", { name: "Tạo" }));
    expect(await within(dialog).findByText("Email này đã được sử dụng")).toBeTruthy();
    expect(within(dialog).getByLabelText("Email").getAttribute("aria-invalid")).toBe("true");
    for (const [res, text] of [
      [apiError(422, "VENUE_INACTIVE"), "Cụm sân đã ngừng hoạt động, không gán thêm được"],
      [apiError(404, "VENUE_NOT_FOUND"), "Không tìm thấy cụm sân"],
      [apiError(403, "DEMO_ACCOUNT_READONLY"), "Tài khoản demo không được thực hiện thao tác này"],
      [apiError(429, "TOO_MANY_REQUESTS"), "Bạn thao tác quá nhanh, vui lòng thử lại sau"],
    ] as const) {
      reply = res;
      fireEvent.change(within(dialog).getByLabelText("Email"), {
        target: { value: "moi@gmail.com" },
      });
      fireEvent.click(within(dialog).getByRole("button", { name: "Tạo" }));
      expect(await within(dialog).findByText(text)).toBeTruthy();
      expect((within(dialog).getByLabelText("Họ tên") as HTMLInputElement).value).toBe("Trần Bình");
    }
    expect(refresh).not.toHaveBeenCalled();
  });

  it("201: body chuẩn hoá, bấm 2 lần chỉ 1 request; hộp mật khẩu một lần, đóng thì xoá sạch", async () => {
    let resolve: (r: Response) => void = () => {};
    serve(
      () => json(200, staffList()),
      () => new Promise<Response>((r) => (resolve = r)),
    );
    const log = vi.spyOn(console, "log");
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    setup();
    const dialog = await openCreate();
    fill(dialog);
    fireEvent.click(within(dialog).getByRole("checkbox", { name: "Cụm ABC" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Tạo" }));
    fireEvent.click(within(dialog).getByRole("button", { name: /Tạo|Đang tạo/ }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toEqual({
      url: "/api/admin/staff",
      method: "POST",
      body: { name: "Trần Bình", email: "binh@gmail.com", phone: "0912345678", venueIds: [2] },
    });
    const listBefore = listCalls().length;
    await act(async () =>
      resolve(json(201, { data: { staff: staff(), temporaryPassword: PASSWORD } })),
    );
    const box = await screen.findByTestId("temp-password");
    expect(box.textContent).toBe(PASSWORD);
    expect(box.getAttribute("aria-live")).toBe("polite");
    expect(box.className).toContain("font-mono");
    expect(screen.getByText(/Mật khẩu chỉ hiện một lần, hãy gửi cho nhân viên/)).toBeTruthy();
    await waitFor(() => expect(listCalls().length).toBe(listBefore + 1));

    // Sao chép: lỗi → chọn sẵn + câu thủ công; OK → "Đã sao chép"
    const writeText = vi
      .fn()
      .mockRejectedValueOnce(new Error("x"))
      .mockResolvedValueOnce(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    fireEvent.click(screen.getByRole("button", { name: "Sao chép" }));
    expect(await screen.findByText(/Hãy sao chép thủ công/)).toBeTruthy();
    expect(window.getSelection()?.toString()).toBe(PASSWORD);
    fireEvent.click(screen.getByRole("button", { name: "Sao chép" }));
    expect(await screen.findByRole("button", { name: "Đã sao chép" })).toBeTruthy();
    expect(writeText).toHaveBeenLastCalledWith(PASSWORD);

    fireEvent.click(screen.getByRole("button", { name: "Tôi đã lưu mật khẩu" }));
    await waitFor(() => expect(screen.queryByTestId("temp-password")).toBeNull());
    expect(document.body.innerHTML).not.toContain(PASSWORD);
    await waitFor(() =>
      expect(
        JSON.stringify(
          client
            .getMutationCache()
            .getAll()
            .map((m) => m.state.data),
        ),
      ).not.toContain(PASSWORD),
    );
    expect(
      JSON.stringify(
        client
          .getQueryCache()
          .getAll()
          .map((q) => q.state.data),
      ),
    ).not.toContain(PASSWORD);
    expect(window.location.href).not.toContain(PASSWORD);
    for (const spy of [log, setItem, toast.success, toast.error]) {
      expect(JSON.stringify(spy.mock.calls)).not.toContain(PASSWORD);
    }
    expect(pushState).not.toHaveBeenCalled();
    log.mockRestore();
    setItem.mockRestore();
  });
});

describe("TC-137 gán cụm sân", () => {
  const NV3 = staff({
    id: 9,
    name: "NV3",
    isActive: false,
    venues: [
      { id: 2, name: "Cụm ABC", isActive: true },
      { id: 4, name: "Hoàng Hôn", isActive: false },
    ],
  });

  it("cụm ngừng đang gán: bỏ chọn được, không chọn lại được; Lưu gửi cả danh sách", async () => {
    serve(
      () => json(200, staffList([NV3])),
      () => json(200, { data: NV3 }),
    );
    setup();
    await chooseAction("NV3", "Gán cụm sân");
    const dialog = await screen.findByRole("dialog");
    const x = await within(dialog).findByRole("checkbox", { name: /Hoàng Hôn/ });
    expect(x.getAttribute("aria-checked")).toBe("true");
    expect(within(dialog).getByText("Ngừng hoạt động")).toBeTruthy();
    fireEvent.click(x);
    expect(x.getAttribute("aria-checked")).toBe("false");
    expect(x.hasAttribute("disabled")).toBe(true);
    fireEvent.click(within(dialog).getByRole("checkbox", { name: "Cụm XYZ" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Lưu" }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toEqual({
      url: "/api/admin/staff/9/venues",
      method: "PUT",
      body: { venueIds: [2, 3] },
    });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Đã lưu cụm sân của NV3"));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("422 → câu trong hộp; 404 STAFF_NOT_FOUND → đóng, toast, tải lại danh sách", async () => {
    let reply = apiError(422, "VENUE_INACTIVE");
    serve(
      () => json(200, staffList([NV3])),
      () => reply,
    );
    setup();
    await chooseAction("NV3", "Gán cụm sân");
    const dialog = await screen.findByRole("dialog");
    await within(dialog).findByRole("checkbox", { name: "Cụm XYZ" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Lưu" }));
    expect(
      await within(dialog).findByText("Cụm sân đã ngừng hoạt động, không gán thêm được"),
    ).toBeTruthy();
    reply = apiError(404, "STAFF_NOT_FOUND");
    const before = listCalls().length;
    fireEvent.click(within(dialog).getByRole("button", { name: "Lưu" }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Không tìm thấy nhân viên", expect.anything()),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(listCalls().length).toBeGreaterThan(before));
  });
});

describe("TC-138 đặt lại mật khẩu, ngừng / mở lại", () => {
  it("đặt lại: xác nhận → hộp mật khẩu tạm; 'Giữ lại' không gửi", async () => {
    serve(
      () => json(200, staffList()),
      () => json(200, { data: { id: 7, temporaryPassword: "Ab3defGhJk2m" } }),
    );
    setup();
    await chooseAction("Trần Bình", "Đặt lại mật khẩu");
    let confirm = await screen.findByRole("alertdialog");
    expect(within(confirm).getByText(/đăng xuất khỏi mọi thiết bị/)).toBeTruthy();
    fireEvent.click(within(confirm).getByRole("button", { name: "Giữ lại" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(writes()).toHaveLength(0);

    await chooseAction("Trần Bình", "Đặt lại mật khẩu");
    confirm = await screen.findByRole("alertdialog");
    fireEvent.click(within(confirm).getByRole("button", { name: "Đặt lại mật khẩu" }));
    expect((await screen.findByTestId("temp-password")).textContent).toBe("Ab3defGhJk2m");
    expect(writes()[0]).toMatchObject({ url: "/api/admin/staff/7/reset-password", method: "POST" });
    expect(screen.getByText(/Mật khẩu đăng nhập của Trần Bình/)).toBeTruthy();
  });

  it("ngừng → toast; 409 → toast câu tải lại + làm mới; nhân viên ngừng có 'Mở lại'", async () => {
    let reply = json(200, { data: staff({ isActive: false }) });
    serve(
      () => json(200, staffList([staff(), staff({ id: 8, name: "Lê An", isActive: false })])),
      () => reply,
    );
    setup();
    await chooseAction("Trần Bình", "Ngừng hoạt động");
    let confirm = await screen.findByRole("alertdialog");
    fireEvent.click(within(confirm).getByRole("button", { name: "Ngừng hoạt động" }));
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Đã ngừng hoạt động tài khoản Trần Bình"),
    );
    expect(writes()[0]).toEqual({
      url: "/api/admin/staff/7/status",
      method: "PATCH",
      body: { isActive: false },
    });

    reply = apiError(409, "ACCOUNT_STATUS_CHANGED");
    const before = listCalls().length;
    await chooseAction("Lê An", "Mở lại");
    confirm = await screen.findByRole("alertdialog");
    fireEvent.click(within(confirm).getByRole("button", { name: "Mở lại" }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Trạng thái tài khoản đã thay đổi, vui lòng tải lại",
        expect.anything(),
      ),
    );
    await waitFor(() => expect(listCalls().length).toBeGreaterThan(before));
  });

  it("403 demo → câu trong hộp, hộp vẫn mở", async () => {
    serve(
      () => json(200, staffList()),
      () => apiError(403, "DEMO_ACCOUNT_READONLY"),
    );
    setup();
    await chooseAction("Trần Bình", "Ngừng hoạt động");
    const confirm = await screen.findByRole("alertdialog");
    fireEvent.click(within(confirm).getByRole("button", { name: "Ngừng hoạt động" }));
    expect(
      await within(confirm).findByText("Tài khoản demo không được thực hiện thao tác này"),
    ).toBeTruthy();
    expect(refresh).not.toHaveBeenCalled();
  });
});
