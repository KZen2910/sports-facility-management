// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ASSIGNEES, apiError, board, boardResponse, json, sampleTasks, task } from "../fixtures";
import type { BoardResponse } from "../types";
import { TasksBoardPage } from "./tasks-board-page";

// tasks TC-152 (lạc quan + hoàn tác), TC-153 (polling tạm dừng), TC-157 (4 trạng thái), TC-159 (menu
// "⋯"), TC-161 (hộp chọn người làm, hộp về Mới) trên trang /admin/tasks với fetch giả.

const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
const listeners = new Set<() => void>();
vi.mock("next/navigation", async () => {
  const React = await import("react");
  const subscribe = (fn: () => void) => {
    listeners.add(fn);
    return () => listeners.delete(fn);
  };
  return {
    useRouter: () => router,
    useSearchParams: () => {
      const search = React.useSyncExternalStore(subscribe, () => window.location.search);
      return React.useMemo(() => new URLSearchParams(search), [search]);
    },
  };
});
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

type Handler = (url: string, init?: RequestInit) => Response | Promise<Response>;
const fetchMock = vi.fn<typeof fetch>();
const calls: Array<{ url: string; method: string; body: unknown }> = [];
const VENUES = { data: [], meta: { page: 1, pageSize: 50, total: 0, totalPages: 0 } };

function serve(boardHandler: Handler, write: Handler = () => json(500, {})) {
  fetchMock.mockImplementation(async (input, init) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (url.startsWith("/api/admin/venues")) return json(200, VENUES);
    if (url.startsWith("/api/admin/tasks/assignees")) return json(200, { data: ASSIGNEES });
    if (method !== "GET") return write(url, init);
    const detail = /^\/api\/admin\/tasks\/(\d+)$/.exec(url);
    if (detail) {
      const found = sampleTasks().find((t) => t.id === Number(detail[1]));
      return found ? json(200, { data: found }) : apiError(404, "TASK_NOT_FOUND");
    }
    return boardHandler(url, init);
  });
}

vi.setConfig({ testTimeout: 30_000 });

const boardCalls = () =>
  calls.filter((c) => c.method === "GET" && /^\/api\/admin\/tasks(\?|$)/.test(c.url));
const moves = () => calls.filter((c) => c.method === "POST" && c.url.endsWith("/move"));

let client: QueryClient;
function setup(query = "") {
  window.history.replaceState(null, "", `/admin/tasks${query}`);
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <TasksBoardPage />
    </QueryClientProvider>,
  );
}

const sample = () => boardResponse(board(sampleTasks()));
const column = (label: string) =>
  screen.getByRole("heading", { level: 2, name: label }).closest("section") as HTMLElement;
const cardTitles = (label: string) =>
  within(column(label))
    .queryAllByRole("article")
    .map((a) => a.getAttribute("data-task-id"));

async function chooseAction(title: string, label: string) {
  const trigger = await screen.findByRole("button", { name: `Tác vụ cho việc ${title}` });
  fireEvent.keyDown(trigger, { key: "Enter" });
  fireEvent.click(await screen.findByRole("menuitem", { name: label }));
}

async function menuItems(title: string) {
  const trigger = await screen.findByRole("button", { name: `Tác vụ cho việc ${title}` });
  fireEvent.keyDown(trigger, { key: "Enter" });
  const items = (await screen.findAllByRole("menuitem")).map((i) => i.textContent);
  fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  return items;
}

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", ResizeObserverStub);
  Object.values(router).forEach((f) => f.mockReset());
  [fetchMock, toast.success, toast.error, toast.info].forEach((f) => f.mockReset());
  calls.length = 0;
  vi.stubGlobal("fetch", fetchMock);
  for (const name of ["pushState", "replaceState"] as const) {
    const original = History.prototype[name];
    vi.spyOn(window.history, name).mockImplementation(function (this: History, ...args) {
      original.apply(window.history, args);
      listeners.forEach((fn) => fn());
    });
  }
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("TC-157 bảng, 4 trạng thái", () => {
  it("đang tải → skeleton; có dữ liệu: 4 cột đúng thứ tự + số, một h1", async () => {
    serve(() => json(200, sample()));
    setup();
    expect(screen.getAllByTestId("task-card-skeleton").length).toBeGreaterThan(0);
    await screen.findByText("Thay lưới sân 2");
    expect(screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent)).toEqual([
      "Công việc",
    ]);
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "Mới",
      "Đã giao",
      "Đang làm",
      "Xong",
    ]);
    expect(cardTitles("Đã giao")).toEqual(["7", "8", "9"]);
    expect(within(column("Đã giao")).getByText("3")).toBeTruthy();
    const nav = screen.getByRole("navigation", { name: "Cột công việc" });
    expect(within(nav).getByRole("button", { name: /Đã giao\s*3/ })).toBeTruthy();
  });

  it("lỗi 500 → câu + Thử lại gọi lại", async () => {
    serve(() => apiError(500, "INTERNAL_ERROR"));
    setup();
    expect(await screen.findByText("Không tải được bảng công việc")).toBeTruthy();
    const before = boardCalls().length;
    serve(() => json(200, sample()));
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    await screen.findByText("Thay lưới sân 2");
    expect(boardCalls().length).toBe(before + 1);
  });

  it("rỗng không lọc / có lọc", async () => {
    serve(() => json(200, boardResponse(board([]))));
    setup();
    expect(await screen.findAllByText("Chưa có việc")).toHaveLength(4);
    cleanup();
    setup("?due=today");
    expect(await screen.findAllByText("Không có việc khớp bộ lọc")).toHaveLength(4);
    // Cột rỗng khi lọc chỉ một dòng chữ: "Xoá lọc" chỉ còn một nút ở hàng chip, không lặp ở 4 cột
    expect(screen.queryAllByRole("button", { name: "Xoá lọc" })).toHaveLength(1);
    expect(boardCalls().at(-1)?.url).toBe("/api/admin/tasks?due=today");
  });

  it("'Xem thêm' → doneLimit=40; cảnh báo giới hạn khi openTotal 485", async () => {
    const done = Array.from({ length: 20 }, (_, i) =>
      task({ id: 100 + i, title: `Xong ${i}`, status: "DONE" }),
    );
    serve(() =>
      json(
        200,
        boardResponse(
          board(done, {
            counts: { NEW: 0, ASSIGNED: 0, IN_PROGRESS: 0, DONE: 80 },
            openTotal: 485,
          }),
        ),
      ),
    );
    setup();
    fireEvent.click(await screen.findByRole("button", { name: "Xem thêm" }));
    await waitFor(() => expect(boardCalls().at(-1)?.url).toBe("/api/admin/tasks?doneLimit=40"));
    expect(screen.getByText("Còn 15 chỗ trước giới hạn 500")).toBeTruthy();
  });
});

describe("TC-159 menu '⋯'", () => {
  it("Lên / Xuống theo vị trí; Xong và đang lọc không có", async () => {
    serve(() => json(200, sample()));
    setup();
    await screen.findByText("Dọn Sân 1");
    expect(await menuItems("Thay lưới sân 2")).toEqual([
      "Mới",
      "Đang làm",
      "Xong",
      "Xuống dưới",
      "Sửa",
      "Xoá",
    ]);
    expect(await menuItems("Dọn Sân 1")).toContain("Lên trên");
    expect(await menuItems("Kiểm tra đèn")).not.toContain("Xuống dưới");
    const doneItems = await menuItems("Dọn kho");
    expect(doneItems).toEqual(["Mới", "Đã giao", "Đang làm", "Sửa", "Xoá"]);
  });

  it("đang lọc → không có Lên / Xuống", async () => {
    serve(() => json(200, sample()));
    setup("?venueId=2");
    await screen.findByText("Dọn Sân 1");
    const items = await menuItems("Dọn Sân 1");
    expect(items).not.toContain("Lên trên");
    expect(items).not.toContain("Xuống dưới");
  });

  it("'Xuống dưới' gửi afterId của thẻ dưới", async () => {
    serve(
      () => json(200, sample()),
      () => json(200, { data: task({ id: 7, version: 3 }) }),
    );
    setup();
    await chooseAction("Thay lưới sân 2", "Xuống dưới");
    await waitFor(() => expect(moves()).toHaveLength(1));
    expect(moves()[0]).toMatchObject({
      url: "/api/admin/tasks/7/move",
      body: { version: 3, status: "ASSIGNED", afterId: 8 },
    });
  });
});

describe("TC-152 lạc quan + hoàn tác", () => {
  it("(a) Chuyển sang Đang làm: thẻ vào đầu cột ngay, thay bằng TaskView mới", async () => {
    let release: (r: Response) => void = () => {};
    serve(
      () => json(200, sample()),
      () => new Promise<Response>((resolve) => (release = resolve)),
    );
    setup();
    await chooseAction("Thay lưới sân 2", "Đang làm");
    await waitFor(() => expect(cardTitles("Đang làm")).toEqual(["7", "12"]));
    expect(moves()[0].body).toEqual({ version: 3, status: "IN_PROGRESS", afterId: null });
    // (i) đang chờ: thẻ khoá, menu không gửi move thứ hai
    const trigger = screen.getByRole("button", { name: "Tác vụ cho việc Thay lưới sân 2" });
    fireEvent.keyDown(trigger, { key: "Enter" });
    const item = await screen.findByRole("menuitem", { name: "Xong" });
    expect(item.getAttribute("data-disabled")).not.toBeNull();
    fireEvent.click(item);
    expect(moves()).toHaveLength(1);
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    await act(async () =>
      release(json(200, { data: task({ status: "IN_PROGRESS", version: 4 }) })),
    );
    await waitFor(() => expect(toast.error).not.toHaveBeenCalled());
  });

  it.each([
    [
      "(b) mạng",
      () => Promise.reject(new TypeError("offline")),
      "Không lưu được thay đổi, vui lòng thử lại",
    ],
    ["(c) 500", () => apiError(500, "INTERNAL_ERROR"), "Không lưu được thay đổi, vui lòng thử lại"],
    [
      "(f) 422",
      () => apiError(422, "TASK_ASSIGNEE_INVALID"),
      "Nhân viên không hợp lệ hoặc không làm ở cụm sân này",
    ],
    [
      "(g) 429",
      () => apiError(429, "TOO_MANY_REQUESTS"),
      "Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút",
    ],
    [
      "(h) demo",
      () => apiError(403, "DEMO_ACCOUNT_READONLY"),
      "Tài khoản demo không được thực hiện thao tác này",
    ],
    [
      "(d) 409",
      () => apiError(409, "TASK_CHANGED"),
      "Công việc vừa được người khác cập nhật. Bảng đã được tải lại.",
    ],
    [
      "(e) 404",
      () => apiError(404, "TASK_NOT_FOUND"),
      "Công việc không còn tồn tại. Bảng đã được tải lại.",
    ],
  ])("%s → thẻ về chỗ cũ + câu đúng", async (_, respond, message) => {
    serve(() => json(200, sample()), respond as Handler);
    setup();
    await chooseAction("Thay lưới sân 2", "Đang làm");
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(message, expect.anything()));
    await waitFor(() => expect(cardTitles("Đã giao")).toEqual(["7", "8", "9"]));
    expect(cardTitles("Đang làm")).toEqual(["12"]);
    // Sau lỗi: tải lại bảng
    await waitFor(() => expect(boardCalls().length).toBeGreaterThanOrEqual(2));
  });
});

describe("TC-161 hộp chọn người làm, hộp về Mới", () => {
  it("rời Mới khi chưa giao: Huỷ → không gửi; chọn người → gửi kèm assigneeId", async () => {
    serve(
      () => json(200, sample()),
      () => json(200, { data: task({ id: 1, title: "Thay bóng đèn", version: 4 }) }),
    );
    setup();
    await chooseAction("Thay bóng đèn", "Đã giao");
    const dialog = await screen.findByRole("alertdialog", { name: "Chọn người làm" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Huỷ" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(moves()).toHaveLength(0);
    expect(cardTitles("Mới")).toEqual(["1"]);

    await chooseAction("Thay bóng đèn", "Đã giao");
    const again = await screen.findByRole("alertdialog", { name: "Chọn người làm" });
    const confirm = within(again).getByRole("button", { name: "Giao và chuyển" });
    expect((confirm as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(await within(again).findByLabelText(/Phạm Minh Đức/));
    fireEvent.click(confirm);
    await waitFor(() => expect(moves()).toHaveLength(1));
    expect(moves()[0].body).toEqual({
      version: 3,
      status: "ASSIGNED",
      afterId: null,
      assigneeId: 6,
    });
  });

  it("về Mới khi có người → hỏi; đồng ý → status NEW, không assigneeId", async () => {
    serve(
      () => json(200, sample()),
      () => json(200, { data: task({ status: "NEW", assignee: null, version: 4 }) }),
    );
    setup();
    await chooseAction("Thay lưới sân 2", "Mới");
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog.textContent).toContain("Chuyển về Mới sẽ bỏ người làm. Tiếp tục?");
    fireEvent.click(within(dialog).getByRole("button", { name: "Chuyển về Mới" }));
    await waitFor(() => expect(moves()).toHaveLength(1));
    expect(moves()[0].body).toEqual({ version: 3, status: "NEW", afterId: null });
  });
});

describe("TC-153 polling tạm dừng", () => {
  it("60 giây → tải lại; mở sheet → dừng", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    serve(() => json(200, sample()));
    setup();
    await screen.findByText("Thay lưới sân 2");
    const first = boardCalls().length;
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    await waitFor(() => expect(boardCalls().length).toBe(first + 1));

    // Mở sheet (?taskId=) → không tự tải lại
    fireEvent.click(screen.getByRole("button", { name: "Thay lưới sân 2" }));
    expect(window.location.search).toBe("?taskId=7");
    const opened = boardCalls().length;
    await act(() => vi.advanceTimersByTimeAsync(130_000));
    expect(boardCalls().length).toBe(opened);
  });

  it("query bảng: không tải khi tab ẩn", async () => {
    serve(() => json(200, sample()));
    setup();
    await screen.findByText("Thay lưới sân 2");
    const q = client.getQueryCache().findAll({ queryKey: ["admin-tasks", "board"] })[0];
    expect(q.options).toMatchObject({ refetchIntervalInBackground: false });
  });
});

describe("mở sheet theo URL", () => {
  it("?new=1 (lối tắt ở trang Tổng quan) → mở sẵn form Thêm việc, xoá tham số khỏi URL", async () => {
    serve(() => json(200, sample()));
    setup("?new=1&due=overdue");
    expect(await screen.findByRole("heading", { name: "Thêm việc" })).toBeTruthy();
    await waitFor(() => expect(window.location.search).toBe("?due=overdue"));
  });

  it("?taskId của việc đã xoá → toast, bỏ taskId", async () => {
    serve(() => json(200, sample()));
    setup("?taskId=999");
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Công việc không còn tồn tại. Bảng đã được tải lại.",
        expect.anything(),
      ),
    );
    await waitFor(() => expect(window.location.search).toBe(""));
  });

  const detailCalls = (id: number) =>
    calls.filter((c) => c.method === "GET" && c.url === `/api/admin/tasks/${id}`);
  const settle = () => act(() => new Promise((r) => setTimeout(r, 300)));

  it("BUG-01: ?taskId của việc đã xoá → báo đúng 1 lần, gọi chi tiết 1 lần", async () => {
    serve(() => json(200, sample()));
    setup("?taskId=999");
    await waitFor(() => expect(window.location.search).toBe(""));
    await settle();
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(detailCalls(999)).toHaveLength(1);
  });

  it("BUG-01: lưu việc vừa bị xoá ở cửa sổ khác → 1 toast, không gọi lại chi tiết", async () => {
    let deleted = false;
    serve(
      () => json(200, sample()),
      () => {
        deleted = true;
        return apiError(404, "TASK_NOT_FOUND");
      },
    );
    // Sau khi bị xoá, chi tiết cũng 404
    const base = fetchMock.getMockImplementation();
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (deleted && (init?.method ?? "GET") === "GET" && url === "/api/admin/tasks/7") {
        calls.push({ url, method: "GET", body: undefined });
        return apiError(404, "TASK_NOT_FOUND");
      }
      return base!(input, init);
    });
    setup("?taskId=7");
    const title = await screen.findByLabelText("Tiêu đề");
    await waitFor(() => expect((title as HTMLInputElement).value).toBe("Thay lưới sân 2"));
    fireEvent.change(title, { target: { value: "Thay lưới gấp" } });
    fireEvent.click(screen.getByRole("button", { name: "Lưu thay đổi" }));
    await waitFor(() => expect(window.location.search).toBe(""));
    await settle();
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(toast.error).toHaveBeenCalledWith(
      "Công việc không còn tồn tại. Bảng đã được tải lại.",
      expect.anything(),
    );
    expect(detailCalls(7)).toHaveLength(1);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("phiên hết khi tải bảng → /login?next=", async () => {
    serve(() => apiError(401, "UNAUTHORIZED"));
    setup("?due=overdue");
    await waitFor(() =>
      expect(router.push).toHaveBeenCalledWith(
        `/login?next=${encodeURIComponent("/admin/tasks?due=overdue")}`,
      ),
    );
  });
});

export type { BoardResponse };

describe("wave5 Kanban: đếm quá hạn, màu theo hạn, lọc nhanh", () => {
  // Bây giờ 15:30 VN 24/11: 7 và 8 quá hạn (12:00 VN), 9 hết hạn hôm nay (22:00 VN), 12 quá hạn nhưng
  // thuộc cột Đang làm, 20 Xong và cũng quá hạn (không tính, không tô)
  const dated = () =>
    boardResponse(
      board([
        task({ id: 1, title: "Thay bóng đèn", status: "NEW", assignee: null, attachment: null }),
        task({ id: 7, title: "Thay lưới sân 2", dueAt: "2026-11-24T05:00:00.000Z" }),
        task({ id: 8, title: "Dọn Sân 1", dueAt: "2026-11-23T05:00:00.000Z" }),
        task({ id: 9, title: "Kiểm tra đèn", dueAt: "2026-11-24T15:00:00.000Z" }),
        task({
          id: 12,
          title: "Bơm bóng",
          status: "IN_PROGRESS",
          dueAt: "2026-11-24T05:00:00.000Z",
        }),
        task({
          id: 20,
          title: "Dọn kho",
          status: "DONE",
          completedAt: "2026-11-24T06:00:00.000Z",
          dueAt: "2026-11-24T05:00:00.000Z",
        }),
      ]),
    );

  it("3.1 tiêu đề cột: '· N quá hạn' bằng chữ; cột không có việc quá hạn và cột Xong không hiện", async () => {
    serve(() => json(200, dated()));
    setup();
    await screen.findByText("Thay lưới sân 2");
    expect(within(column("Đã giao")).getByText("· 2 quá hạn")).toBeTruthy();
    expect(within(column("Đang làm")).getByText("· 1 quá hạn")).toBeTruthy();
    expect(within(column("Mới")).queryByText(/quá hạn/)).toBeNull();
    expect(within(column("Xong")).queryByText(/quá hạn/)).toBeNull();
  });

  it("3.3 thẻ: quá hạn → viền đỏ + nhãn 'Quá hạn'; hôm nay → viền cờ + nhãn 'Hôm nay'; Xong không tô", async () => {
    serve(() => json(200, dated()));
    setup();
    await screen.findByText("Thay lưới sân 2");
    const card = (id: number) =>
      document.querySelector(`article[data-task-id="${id}"]`) as HTMLElement;
    expect(card(7).className).toContain("border-l-destructive");
    expect(within(card(7)).getByText("Quá hạn")).toBeTruthy();
    expect(card(9).className).toContain("border-l-flag");
    expect(within(card(9)).getByText("Hôm nay")).toBeTruthy();
    expect(card(1).className).not.toContain("border-l-");
    expect(card(20).className).not.toContain("border-l-");
    expect(within(card(20)).queryByText("Quá hạn")).toBeNull();
  });

  it("3.2 lọc nhanh: 'Quá hạn' bật → due=overdue trên URL và API, có chip; bấm lại → bỏ", async () => {
    serve(() => json(200, dated()));
    setup();
    await screen.findByText("Thay lưới sân 2");
    const group = screen.getByRole("group", { name: "Lọc nhanh" });
    const overdue = within(group).getByRole("button", { name: "Quá hạn" });
    expect(overdue.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(overdue);
    await waitFor(() => expect(window.location.search).toBe("?due=overdue"));
    await waitFor(() => expect(boardCalls().some((c) => c.url.includes("due=overdue"))).toBe(true));
    expect(
      within(group).getByRole("button", { name: "Quá hạn" }).getAttribute("aria-pressed"),
    ).toBe("true");
    // Đang bật nhìn thấy rõ: nền màu chính + dấu tích, không chỉ aria-pressed
    const pressed = within(group).getByRole("button", { name: "Quá hạn" });
    expect(pressed.className).toContain("bg-primary");
    expect(pressed.querySelector("svg")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Bỏ lọc Hạn: Quá hạn" })).toBeTruthy();
    fireEvent.click(within(group).getByRole("button", { name: "Quá hạn" }));
    await waitFor(() => expect(window.location.search).toBe(""));
  });

  it("3.2 lọc nhanh: 'Chưa giao' giữ lọc hạn đang có", async () => {
    serve(() => json(200, dated()));
    setup("?due=today");
    await screen.findByText("Thay lưới sân 2");
    const group = screen.getByRole("group", { name: "Lọc nhanh" });
    expect(
      within(group).getByRole("button", { name: "Hết hạn hôm nay" }).getAttribute("aria-pressed"),
    ).toBe("true");
    fireEvent.click(within(group).getByRole("button", { name: "Chưa giao" }));
    await waitFor(() => expect(window.location.search).toBe("?assigneeId=unassigned&due=today"));
  });
});
