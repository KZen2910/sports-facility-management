// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SERVER_TIME, apiError, json, task } from "../fixtures";
import type { MyTasksResponse } from "../types";
import { ManagerNotice } from "./manager-notice";
import { MyTasksPage } from "./my-tasks-page";

// tasks TC-163 (bắt buộc) + TC-153 phần nhân viên: 4 trạng thái, 3 nhóm, nút khoá khi chờ (1
// request), 404 / 409 cùng một câu + tải lại, 422, mô tả văn bản thuần, khung của Quản lý.

const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

type Handler = () => Response | Promise<Response>;
const fetchMock = vi.fn<typeof fetch>();
const calls: Array<{ url: string; method: string; body: unknown }> = [];

const mine = (): MyTasksResponse => ({
  data: {
    ASSIGNED: [task({ id: 7, description: "Dòng 1\n<b>Dòng 2</b>" })],
    IN_PROGRESS: [task({ id: 12, title: "Bơm bóng", status: "IN_PROGRESS", attachment: null })],
    DONE: [task({ id: 20, title: "Dọn kho", status: "DONE", dueAt: "2026-11-20T03:00:00.000Z" })],
    doneTotal: 1,
    doneLimit: 50,
  },
  meta: { serverTime: SERVER_TIME },
});

function serve(list: Handler, write: Handler = () => json(200, { data: task() })) {
  fetchMock.mockImplementation(async (input, init) => {
    const method = init?.method ?? "GET";
    calls.push({
      url: String(input),
      method,
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    });
    return method === "GET" ? list() : write();
  });
}
const gets = () => calls.filter((c) => c.method === "GET");
const writes = () => calls.filter((c) => c.method !== "GET");

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MyTasksPage />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  [fetchMock, toast.success, toast.error, ...Object.values(router)].forEach((f) => f.mockReset());
  calls.length = 0;
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("TC-163 /staff/tasks", () => {
  it("đang tải → skeleton; có dữ liệu: 3 section + h2, nút đúng, mô tả văn bản thuần", async () => {
    serve(() => json(200, mine()));
    const { container } = setup();
    expect(screen.getByRole("status", { name: "Đang tải việc của tôi" })).toBeTruthy();
    await screen.findByText("Thay lưới sân 2");
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "Đã giaoSố việc: 1",
      "Đang làmSố việc: 1",
      "Xong (7 ngày)Số việc: 1",
    ]);
    expect(container.querySelectorAll("section")).toHaveLength(3);
    const first = screen.getByRole("article", { name: "Thay lưới sân 2" });
    expect(within(first).getByRole("button", { name: "Bắt đầu" })).toBeTruthy();
    const description = within(first).getByText(/Dòng 1/);
    expect(description.className).toContain("whitespace-pre-line");
    expect(description.textContent).toBe("Dòng 1\n<b>Dòng 2</b>");
    expect(container.querySelector("b")).toBeNull();
    const doing = screen.getByRole("article", { name: "Bơm bóng" });
    expect(
      within(doing)
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual(["Hoàn thành", "Hoàn tác"]);
    const done = screen.getByRole("article", { name: "Dọn kho" });
    expect(
      within(done)
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual(["Hoàn tác"]);
    // Việc Xong không có nhãn hạn dù hạn đã qua
    expect(within(done).queryByText("Quá hạn")).toBeNull();
  });

  it("lỗi → Thử lại; rỗng → câu hướng dẫn", async () => {
    serve(() => apiError(500, "INTERNAL_ERROR"));
    setup();
    expect(await screen.findByText("Không tải được danh sách việc")).toBeTruthy();
    serve(() =>
      json(200, {
        data: { ASSIGNED: [], IN_PROGRESS: [], DONE: [], doneTotal: 0, doneLimit: 50 },
        meta: { serverTime: SERVER_TIME },
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(await screen.findByText("Bạn chưa có việc nào được giao")).toBeTruthy();
  });

  it("bấm Bắt đầu (chờ) + double-click → 1 request, nút khoá", async () => {
    let release: (r: Response) => void = () => {};
    serve(
      () => json(200, mine()),
      () => new Promise<Response>((resolve) => (release = resolve)),
    );
    setup();
    const button = await screen.findByRole("button", { name: "Bắt đầu" });
    fireEvent.click(button);
    fireEvent.click(button);
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toEqual({
      url: "/api/staff/tasks/7/transition",
      method: "POST",
      body: { version: 3, status: "IN_PROGRESS" },
    });
    expect((screen.getByRole("button", { name: "Hoàn thành" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    await act(async () => release(json(200, { data: task({ status: "IN_PROGRESS" }) })));
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(expect.stringMatching(/^Đã bắt đầu việc "/)),
    );
  });

  it.each([
    [404, "TASK_NOT_FOUND"],
    [409, "TASK_CHANGED"],
  ])("%i → cùng một câu + tải lại", async (status, code) => {
    serve(
      () => json(200, mine()),
      () => apiError(status, code),
    );
    setup();
    fireEvent.click(await screen.findByRole("button", { name: "Hoàn thành" }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Công việc đã thay đổi hoặc không còn giao cho bạn",
        expect.anything(),
      ),
    );
    await waitFor(() => expect(gets().length).toBeGreaterThanOrEqual(2));
  });

  it("422 nhảy bước → câu riêng; Hoàn tác vượt giới hạn → câu chung", async () => {
    serve(
      () => json(200, mine()),
      () => apiError(422, "TASK_TRANSITION_INVALID"),
    );
    setup();
    fireEvent.click(await screen.findByRole("button", { name: "Bắt đầu" }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Không thể chuyển công việc sang trạng thái này",
        expect.anything(),
      ),
    );
    serve(
      () => json(200, mine()),
      () => apiError(422, "TASK_LIMIT_REACHED"),
    );
    const done = screen.getByRole("article", { name: "Dọn kho" });
    fireEvent.click(within(done).getByRole("button", { name: "Hoàn tác" }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Không lưu được thay đổi, vui lòng thử lại",
        expect.anything(),
      ),
    );
  });

  it("Làm mới gọi lại API; 60 giây tự tải lại (TC-153)", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    serve(() => json(200, mine()));
    setup();
    await screen.findByText("Thay lưới sân 2");
    fireEvent.click(screen.getByRole("button", { name: "Làm mới" }));
    await waitFor(() => expect(gets()).toHaveLength(2));
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    await waitFor(() => expect(gets()).toHaveLength(3));
  });

  it("Xong quá 50 việc → 'còn n việc'; mô tả bị ẩn với demo (M-1, M-3)", async () => {
    const data = mine();
    data.data.DONE = Array.from({ length: 50 }, (_, i) =>
      task({ id: 100 + i, title: `Xong ${i}`, status: "DONE" }),
    );
    data.data.doneTotal = 62;
    data.data.ASSIGNED = [task({ id: 7, description: null, descriptionHidden: true })];
    serve(() => json(200, data));
    setup();
    expect(await screen.findByText("Đang hiện 50 việc xong gần nhất, còn 12 việc.")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: /Xong \(7 ngày\)/ }).textContent).toBe(
      "Xong (7 ngày)Số việc: 62",
    );
    const first = screen.getByRole("article", { name: "Thay lưới sân 2" });
    expect(within(first).getByText("Mô tả bị ẩn trên bản demo")).toBeTruthy();
  });

  it("Quản lý: khung riêng + link bảng công việc, không gọi API", () => {
    serve(() => json(200, mine()));
    render(<ManagerNotice />);
    expect(screen.getByText("Quản lý không được giao việc")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Mở bảng công việc" }).getAttribute("href")).toBe(
      "/admin/tasks",
    );
    expect(calls).toHaveLength(0);
  });
});
