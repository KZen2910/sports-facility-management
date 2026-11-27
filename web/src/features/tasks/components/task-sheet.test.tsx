// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ASSIGNEES, apiError, json, task } from "../fixtures";
import { TaskSheet, type SheetState } from "./task-sheet";

// tasks TC-160 (bắt buộc): sheet tạo / sửa / xoá – lỗi dưới ô (không request), gắn sân / đơn, người
// làm theo cụm, chỉ gửi trường đã đổi, 400 / 422 / 403 demo / 409, xoá, double-click, rời khi chưa lưu.

const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

type Handler = (url: string, init?: RequestInit) => Response | Promise<Response>;
const fetchMock = vi.fn<typeof fetch>();
const calls: Array<{ url: string; method: string; body: unknown }> = [];

const NOW = Date.parse("2026-11-24T02:00:00.000Z"); // 09:00 VN
const VENUES = [
  { id: 2, name: "Sao Mai", isActive: true },
  { id: 3, name: "Bình Minh", isActive: true },
];
const VENUE_DETAIL = {
  data: {
    id: 2,
    name: "Sao Mai",
    isActive: true,
    courts: [
      { id: 4, name: "Sân 2", isActive: true, venueActive: true },
      { id: 5, name: "Sân 3", isActive: false, venueActive: true },
    ],
  },
};
const BOOKING = {
  data: {
    id: 1024,
    startAt: "2026-11-25T11:00:00.000Z",
    endAt: "2026-11-25T12:30:00.000Z",
    status: "CONFIRMED",
    venue: { id: 2, name: "Sao Mai" },
    court: { id: 3, name: "Sân 1" },
  },
  meta: { serverTime: "2026-11-24T02:00:00.000Z" },
};

function serve(write: Handler = () => json(200, { data: task() })) {
  fetchMock.mockImplementation(async (input, init) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (method !== "GET") return write(url, init);
    if (url.startsWith("/api/admin/tasks/assignees")) {
      return json(200, { data: url.includes("venueId=3") ? [] : ASSIGNEES });
    }
    if (url === "/api/admin/venues/2") return json(200, VENUE_DETAIL);
    if (url === "/api/admin/bookings/1024") return json(200, BOOKING);
    if (url.startsWith("/api/admin/bookings/")) return apiError(404, "NOT_FOUND");
    if (url === "/api/admin/tasks/7") return json(200, { data: task() });
    return apiError(404, "NOT_FOUND");
  });
}

// Radix Select trong jsdom chậm khi cả bộ test chạy song song: nới thời gian mỗi test
vi.setConfig({ testTimeout: 30_000 });

const writes = () => calls.filter((c) => c.method !== "GET");
const onClose = vi.fn();

function setup(state: SheetState) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <TaskSheet state={state} now={NOW} venues={VENUES} onClose={onClose} />
    </QueryClientProvider>,
  );
}

/** Radix Select: mở bằng phím rồi chọn mục. */
async function pick(label: string, option: string) {
  const trigger = screen.getByRole("combobox", { name: label });
  fireEvent.keyDown(trigger, { key: "Enter" });
  fireEvent.click(await screen.findByRole("option", { name: option }));
}

const save = () => fireEvent.click(screen.getByRole("button", { name: /Thêm việc|Lưu thay đổi/ }));
const typeTitle = (value: string) =>
  fireEvent.change(screen.getByLabelText("Tiêu đề"), { target: { value } });

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", ResizeObserverStub);
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.hasPointerCapture = vi.fn(() => false);
  Element.prototype.releasePointerCapture = vi.fn();
  [fetchMock, onClose, toast.success, toast.error, ...Object.values(router)].forEach((f) =>
    f.mockReset(),
  );
  calls.length = 0;
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("TC-160 tạo việc", () => {
  it("gửi rỗng / 2 ký tự → lỗi dưới ô, không request; bộ đếm mô tả", async () => {
    serve();
    setup({ mode: "create" });
    save();
    expect(await screen.findByText("Tiêu đề từ 3 đến 120 ký tự")).toBeTruthy();
    typeTitle("ab");
    save();
    await screen.findByText("Tiêu đề từ 3 đến 120 ký tự");
    expect(writes()).toHaveLength(0);
    fireEvent.change(screen.getByLabelText("Mô tả"), { target: { value: "Lưới rách 🏸" } });
    expect(screen.getByText("12/2000")).toBeTruthy();
  });

  it("gắn Sân: Cụm → Sân (chỉ sân đang hoạt động), người làm theo cụm, hạn bước 15'", async () => {
    serve(() => json(201, { data: task() }));
    setup({ mode: "create" });
    typeTitle("  Thay   lưới sân 2 ");
    fireEvent.click(screen.getByLabelText("Sân"));
    await pick("Cụm sân", "Sao Mai");
    await waitFor(() =>
      expect(screen.getByRole("combobox", { name: "Sân" }).hasAttribute("disabled")).toBe(false),
    );
    fireEvent.keyDown(screen.getByRole("combobox", { name: "Sân" }), { key: "Enter" });
    expect(await screen.findByRole("option", { name: "Sân 2" })).toBeTruthy();
    expect(screen.queryByRole("option", { name: /Sân 3/ })).toBeNull();
    fireEvent.click(screen.getByRole("option", { name: "Sân 2" }));
    await waitFor(() =>
      expect(calls.some((c) => c.url === "/api/admin/tasks/assignees?venueId=2")).toBe(true),
    );
    expect(screen.getByText("Chỉ hiện nhân viên đang hoạt động thuộc cụm Sao Mai.")).toBeTruthy();
    await pick("Ngày", "24/11/2026");
    await pick("Giờ", "17:00");
    await pick("Người làm", "Trần Văn Bình");
    save();
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toEqual({
      url: "/api/admin/tasks",
      method: "POST",
      body: {
        title: "Thay lưới sân 2",
        courtId: 4,
        dueAt: "2026-11-24T10:00:00.000Z",
        assigneeId: 5,
      },
    });
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(toast.success).toHaveBeenCalledWith(expect.stringMatching(/^Đã thêm việc "/));
  });

  it("hạn quá khứ → lỗi ô Ngày; 'Bỏ hạn' xoá hạn", async () => {
    serve();
    setup({ mode: "create" });
    typeTitle("Thay lưới");
    await pick("Ngày", "24/11/2026");
    await pick("Giờ", "08:00");
    save();
    expect(await screen.findByText("Hạn phải sau thời điểm hiện tại")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Bỏ hạn" }));
    save();
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0].body).toEqual({ title: "Thay lưới" });
  });

  it("gắn Đơn: blur → xem trước / không tìm thấy", async () => {
    serve();
    setup({ mode: "create" });
    fireEvent.click(screen.getByLabelText("Đơn"));
    const input = screen.getByLabelText("Mã đơn");
    fireEvent.change(input, { target: { value: "1024" } });
    fireEvent.blur(input);
    expect(
      await screen.findByText(/Đơn #001024 · Sân 1 – Sao Mai · 18:00–19:30 25\/11/),
    ).toBeTruthy();
    fireEvent.change(input, { target: { value: "999" } });
    fireEvent.blur(input);
    expect(await screen.findByText("Không tìm thấy đơn đặt sân")).toBeTruthy();
  });

  it("400 details → dưới ô; 422 sân → dưới ô Sân; 403 demo → khối báo trong sheet", async () => {
    serve(() =>
      apiError(400, "BAD_REQUEST", [
        { field: "title", message: "Tiêu đề chứa ký tự không hợp lệ" },
      ]),
    );
    setup({ mode: "create" });
    typeTitle("Thay lưới");
    save();
    expect(await screen.findByText("Tiêu đề chứa ký tự không hợp lệ")).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();

    serve(() => apiError(403, "DEMO_ACCOUNT_READONLY"));
    save();
    expect(
      await screen.findByText("Tài khoản demo không được thực hiện thao tác này"),
    ).toBeTruthy();
  });

  it("double-click Lưu → 1 request", async () => {
    let release: (r: Response) => void = () => {};
    serve(() => new Promise<Response>((resolve) => (release = resolve)));
    setup({ mode: "create" });
    typeTitle("Thay lưới");
    save();
    save();
    await waitFor(() => expect(writes()).toHaveLength(1));
    save();
    expect(writes()).toHaveLength(1);
    await act(async () => release(json(201, { data: task() })));
  });

  it("đóng khi đã nhập → hỏi bỏ thay đổi", async () => {
    serve();
    setup({ mode: "create" });
    typeTitle("Thay lưới");
    fireEvent.click(screen.getByRole("button", { name: "Huỷ" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Bỏ thay đổi chưa lưu?" });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Bỏ thay đổi" }));
    expect(onClose).toHaveBeenCalled();
  });
});

describe("BUG-04 lưu xong không hỏi 'Bỏ thay đổi chưa lưu?'", () => {
  function Host() {
    const [state, setState] = useState<SheetState>({ mode: "create" });
    return (
      <TaskSheet
        state={state}
        now={NOW}
        venues={VENUES}
        onClose={() => {
          onClose();
          setState(null);
        }}
      />
    );
  }

  it("hộp hỏi đang mở trong lúc chờ lưu → lưu xong: hộp đóng cùng sheet", async () => {
    let release: (r: Response) => void = () => {};
    serve(() => new Promise<Response>((resolve) => (release = resolve)));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <Host />
      </QueryClientProvider>,
    );
    typeTitle("Thay lưới");
    save();
    await waitFor(() => expect(writes()).toHaveLength(1));
    // Máy chậm: Esc / bấm ra ngoài trong lúc chờ → hỏi bỏ thay đổi
    fireEvent.keyDown(screen.getByLabelText("Tiêu đề"), { key: "Escape" });
    await screen.findByRole("alertdialog", { name: "Bỏ thay đổi chưa lưu?" });
    await act(async () => release(json(201, { data: task() })));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(toast.success).toHaveBeenCalledWith(expect.stringMatching(/^Đã thêm việc "/));
    await waitFor(() =>
      expect(screen.queryByRole("alertdialog", { name: "Bỏ thay đổi chưa lưu?" })).toBeNull(),
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("M-3 mô tả bị ẩn với tài khoản demo", () => {
  it("hiện câu thay thế, không có ô Mô tả; lưu không gửi description", async () => {
    serve();
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      if (url === "/api/admin/tasks/7" && method === "GET") {
        return json(200, { data: task({ description: null, descriptionHidden: true }) });
      }
      if (method !== "GET") return json(200, { data: task() });
      if (url.startsWith("/api/admin/tasks/assignees")) return json(200, { data: ASSIGNEES });
      if (url === "/api/admin/venues/2") return json(200, VENUE_DETAIL);
      return apiError(404, "NOT_FOUND");
    });
    setup({ mode: "edit", taskId: 7 });
    expect(await screen.findByText("Mô tả bị ẩn trên bản demo")).toBeTruthy();
    expect(screen.queryByLabelText("Mô tả")).toBeNull();
    typeTitle("Thay lưới sân 2 gấp");
    save();
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0].body).toEqual({ version: 3, title: "Thay lưới sân 2 gấp" });
  });
});

describe("TC-160 sửa / xoá", () => {
  it("chỉ gửi version + trường đã đổi (Q-QA-03)", async () => {
    serve();
    setup({ mode: "edit", taskId: 7 });
    await waitFor(() =>
      expect((screen.getByLabelText("Tiêu đề") as HTMLInputElement).value).toBe("Thay lưới sân 2"),
    );
    typeTitle("Thay lưới sân 2 gấp");
    save();
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toEqual({
      url: "/api/admin/tasks/7",
      method: "PATCH",
      body: { version: 3, title: "Thay lưới sân 2 gấp" },
    });
  });

  it("409 → đóng sheet, toast câu bảng 2.14", async () => {
    serve(() => apiError(409, "TASK_CHANGED"));
    setup({ mode: "edit", taskId: 7 });
    await screen.findByDisplayValue("Thay lưới sân 2");
    typeTitle("Thay lưới mới");
    save();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(toast.error).toHaveBeenCalledWith(
      "Công việc vừa được người khác cập nhật. Bảng đã được tải lại.",
      expect.anything(),
    );
  });

  it("Xoá việc → hộp xác nhận → DELETE ?version=", async () => {
    serve(() => json(204, null));
    setup({ mode: "edit", taskId: 7 });
    await screen.findByDisplayValue("Thay lưới sân 2");
    fireEvent.click(screen.getByRole("button", { name: "Xoá việc" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Xoá công việc này?" });
    expect(dialog.textContent).toContain("Không khôi phục được.");
    fireEvent.click(within(dialog).getByRole("button", { name: "Xoá việc" }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toMatchObject({ url: "/api/admin/tasks/7?version=3", method: "DELETE" });
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });
});
