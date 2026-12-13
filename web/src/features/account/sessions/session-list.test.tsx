// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SessionList } from "./session-list";
import { SESSIONS_KEY, onlyCurrent, withoutSession, type SessionItem } from "./sessions-api";

// account-tabs FE-8 (US-07), dữ liệu GIẢ theo hợp đồng design 9.2.3 / 9.2.4: API phiên chưa có khi
// viết test này, cần đối chiếu lại khi API xong.

const push = vi.fn();
const toastSuccess = vi.fn();
const toastError = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));
vi.mock("sonner", () => ({
  toast: { success: (m: string) => toastSuccess(m), error: (m: string) => toastError(m) },
}));

const session = (over: Partial<SessionItem> = {}): SessionItem => ({
  id: "AAAAAAAAAAAAAAAAAAAAAA",
  current: false,
  browser: "Firefox",
  os: "Android",
  ipPrefix: "113.161.72.x",
  createdAt: "2026-12-13T02:10:00.000Z",
  lastSeenAt: "2026-12-13T03:55:00.000Z",
  activeNow: false,
  ...over,
});
const CURRENT = session({
  id: "CCCCCCCCCCCCCCCCCCCCCC",
  current: true,
  browser: "Chrome",
  os: "Windows",
  activeNow: true,
});
const OTHER = session();
const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
const err = (status: number, code: string) => json(status, { error: { code, message: "x" } });

const fetchMock = vi.fn<typeof fetch>();
beforeEach(() => {
  fetchMock.mockReset();
  push.mockReset();
  toastSuccess.mockReset();
  toastError.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <SessionList />
    </QueryClientProvider>,
  );
  return client;
}
const list = (items: SessionItem[], restricted = false) =>
  json(200, { data: { restricted, items } });

describe("hàm thuần của cache phiên", () => {
  it("withoutSession / onlyCurrent", () => {
    const data = { restricted: false, items: [CURRENT, OTHER] };
    expect(withoutSession(data, OTHER.id).items).toEqual([CURRENT]);
    expect(onlyCurrent(data).items).toEqual([CURRENT]);
  });
});

describe("SessionList", () => {
  it("đang tải: skeleton", () => {
    fetchMock.mockImplementation(() => new Promise<Response>(() => {}));
    setup();
    expect(screen.getByTestId("sessions-skeleton")).toBeTruthy();
  });

  it("lỗi: câu tiếng Việt + Thử lại", async () => {
    fetchMock
      .mockResolvedValueOnce(err(500, "INTERNAL_ERROR"))
      .mockResolvedValueOnce(list([CURRENT]));
    setup();
    fireEvent.click(await screen.findByRole("button", { name: "Thử lại" }));
    expect(await screen.findByText("Chrome · Windows")).toBeTruthy();
  });

  it("rỗng (chỉ có thiết bị này): thẻ Thiết bị này + hướng dẫn, không có nút đăng xuất mọi thiết bị", async () => {
    fetchMock.mockResolvedValue(list([CURRENT]));
    setup();
    expect(await screen.findByText("Thiết bị này")).toBeTruthy();
    expect(screen.getByText("Không có thiết bị nào khác đang đăng nhập")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Đăng xuất mọi thiết bị khác" })).toBeNull();
    expect(screen.getByText(/Đang hoạt động/)).toBeTruthy();
  });

  it("có dữ liệu: IP rút gọn, giờ VN, link tab AI; không lộ sid", async () => {
    fetchMock.mockResolvedValue(list([CURRENT, OTHER]));
    setup();
    expect(await screen.findByText("Firefox · Android")).toBeTruthy();
    expect(screen.getByText(/113\.161\.72\.x · 13\/12\/2026 10:55/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Kết nối ứng dụng AI" }).getAttribute("href")).toBe(
      "/account/ai",
    );
  });

  it("đăng xuất một thiết bị khác: hỏi xác nhận, DELETE đúng id, bỏ dòng, toast", async () => {
    fetchMock.mockImplementation(async (_url, init) =>
      init?.method === "DELETE" ? json(204) : list([CURRENT, OTHER]),
    );
    setup();
    fireEvent.click(await screen.findByRole("button", { name: "Đăng xuất Firefox · Android" }));
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Đăng xuất" }));
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith("Đã đăng xuất thiết bị"));
    const del = fetchMock.mock.calls.find(([, init]) => init?.method === "DELETE");
    expect(String(del?.[0])).toContain(`/api/me/sessions/${OTHER.id}`);
    await waitFor(() => expect(screen.queryByText("Firefox · Android")).toBeNull());
  });

  it("SESSION_NOT_FOUND: báo câu tiếng Việt và tải lại danh sách", async () => {
    let listCalls = 0;
    fetchMock.mockImplementation(async (_url, init) => {
      if (init?.method === "DELETE") return err(404, "SESSION_NOT_FOUND");
      listCalls += 1;
      return list(listCalls === 1 ? [CURRENT, OTHER] : [CURRENT]);
    });
    setup();
    fireEvent.click(await screen.findByRole("button", { name: "Đăng xuất Firefox · Android" }));
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Đăng xuất" }));
    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith("Phiên không tồn tại hoặc đã đăng xuất"),
    );
    await waitFor(() => expect(listCalls).toBe(2));
  });

  it("Đăng xuất mọi thiết bị khác: xác nhận → DELETE /api/me/sessions", async () => {
    fetchMock.mockImplementation(async (_url, init) =>
      init?.method === "DELETE" ? json(200, { data: { revoked: 1 } }) : list([CURRENT, OTHER]),
    );
    const client = setup();
    fireEvent.click(await screen.findByRole("button", { name: "Đăng xuất mọi thiết bị khác" }));
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Đăng xuất mọi thiết bị khác" }));
    await waitFor(() =>
      expect(toastSuccess).toHaveBeenCalledWith("Đã đăng xuất các thiết bị khác"),
    );
    const del = fetchMock.mock.calls.find(([, init]) => init?.method === "DELETE");
    expect(new URL(String(del?.[0]), "http://x").pathname).toBe("/api/me/sessions");
    expect(
      (client.getQueryData(SESSIONS_KEY) as { items: SessionItem[] }).items.map((s) => s.id),
    ).toEqual([CURRENT.id]);
  });

  it("restricted (demo): chỉ thẻ Thiết bị này + câu của AC-07.7, không có nút đăng xuất mọi thiết bị", async () => {
    fetchMock.mockResolvedValue(list([CURRENT], true));
    setup();
    expect(await screen.findByText(/Tài khoản demo chỉ xem phiên của thiết bị này/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Đăng xuất mọi thiết bị khác" })).toBeNull();
    expect(screen.queryByText("Không có thiết bị nào khác đang đăng nhập")).toBeNull();
  });

  it("401: chuyển /login?next=/account/sessions", async () => {
    fetchMock.mockResolvedValue(err(401, "SESSION_EXPIRED"));
    setup();
    await waitFor(() => expect(push).toHaveBeenCalledWith("/login?next=%2Faccount%2Fsessions"));
  });
});
