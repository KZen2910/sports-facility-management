// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetUndoOffers } from "@/components/feedback/undo-offers";
import { detail, item, listResponse } from "../fixtures";
import type { BookingStatus } from "../types";
import { AdminBookingsPage } from "./admin-bookings-page";

// ux-power TC-113..TC-118 (AC-03.1..03.6, BR-11, BR-12): huỷ hộ có cập nhật lạc quan + toast "Hoàn tác".
// Máy chủ giả giữ trạng thái đơn #123; POST huỷ chờ `release()` để kiểm khoảnh khắc "đang gửi".

const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh }),
  useSearchParams: () => new URLSearchParams("bookingId=123"),
}));
const sonner = vi.hoisted(() => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), dismiss: vi.fn() },
}));
vi.mock("sonner", () => sonner);

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const apiError = (status: number, code: string) =>
  json(status, { error: { code, message: "server" } });

const SERVER_TIME = "2026-11-23T02:00:00.000Z";
const UNDO = { eventId: 77, undoUntil: "2026-11-23T02:00:15.000Z" };

const fetchMock = vi.fn<typeof fetch>();
let server: { status: BookingStatus };
let cancelGate: Promise<void>;
let release: () => void;
let cancelResponse: () => Response;
const posts = () => fetchMock.mock.calls.filter(([, init]) => init?.method === "POST");
const postUrls = () => posts().map(([url]) => String(url));

function serve() {
  fetchMock.mockImplementation(async (input, init) => {
    const url = String(input);
    if (init?.method === "POST" && url.endsWith("/cancel")) {
      await cancelGate;
      const response = cancelResponse();
      if (response.ok) server.status = "CANCELLED";
      return response;
    }
    if (init?.method === "POST" && url.endsWith("/cancel/undo")) {
      server.status = "CONFIRMED";
      return json(200, {
        data: detail({ status: server.status }),
        meta: { serverTime: SERVER_TIME },
      });
    }
    if (/^\/api\/admin\/bookings\/\d+$/.test(url)) {
      return json(200, {
        data: detail({ status: server.status, cancellable: server.status === "CONFIRMED" }),
        meta: { serverTime: SERVER_TIME },
      });
    }
    if (url.startsWith("/api/admin/bookings")) {
      return json(200, listResponse([item({ status: server.status })]));
    }
    return json(404, { error: { code: "NOT_FOUND", message: "x" } });
  });
}

function setup() {
  vi.stubGlobal(
    "matchMedia",
    () =>
      ({
        matches: false,
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <AdminBookingsPage />
    </QueryClientProvider>,
  );
}

const cardText = () =>
  document.querySelector<HTMLElement>('[data-booking-id="123"]')?.textContent ?? "";
const openCancelDialog = async () => {
  fireEvent.click(await screen.findByRole("button", { name: "Huỷ đơn" }));
  const reason = await screen.findByLabelText("Lý do huỷ");
  fireEvent.change(reason, { target: { value: "Sân 1 hỏng lưới" } });
};
const confirm = () => screen.getByRole("button", { name: /^(Huỷ đơn|Đang huỷ…)$/ });
const lastUndoToast = () => {
  const calls = sonner.toast.success.mock.calls.filter(([m]) => m === "Đã huỷ đơn #000123");
  return calls[calls.length - 1] as [
    string,
    { action?: { label: string; onClick: (e: Event) => void } },
  ];
};
const clickUndo = () => lastUndoToast()[1].action?.onClick({ preventDefault: () => {} } as Event);

beforeEach(() => {
  resetUndoOffers();
  [fetchMock, push, refresh, ...Object.values(sonner.toast)].forEach((f) => f.mockReset());
  sonner.toast.success.mockReturnValue("toast-1");
  server = { status: "CONFIRMED" };
  cancelGate = new Promise<void>((resolve) => (release = resolve));
  cancelResponse = () =>
    json(200, {
      data: { ...detail({ status: "CANCELLED" }), undo: UNDO },
      meta: { serverTime: SERVER_TIME },
    });
  vi.stubGlobal("fetch", fetchMock);
  serve();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("TC-113 huỷ hộ: cập nhật lạc quan", () => {
  it("đổi 'Đã huỷ' TRƯỚC khi có response, nút khoá; xong → toast + Hoàn tác, dữ liệu đồng bộ", async () => {
    setup();
    await waitFor(() => expect(cardText()).toContain("Đã xác nhận"));
    await openCancelDialog();
    fireEvent.click(confirm());

    // Máy chủ chưa trả lời: dòng và nút đã đổi
    await waitFor(() => expect(cardText()).toContain("Đã huỷ"));
    expect((confirm() as HTMLButtonElement).disabled).toBe(true);
    expect(sonner.toast.success).not.toHaveBeenCalledWith("Đã huỷ đơn #000123", expect.anything());

    await act(async () => release());
    await waitFor(() => expect(lastUndoToast()).toBeDefined());
    const [, options] = lastUndoToast();
    expect(options.action?.label).toBe("Hoàn tác");
    expect(JSON.parse(String(posts()[0][1]?.body))).toEqual({ reason: "Sân 1 hỏng lưới" });
    expect(postUrls()[0]).toBe("/api/admin/bookings/123/cancel");
    // Dữ liệu máy chủ đã đồng bộ: vẫn "Đã huỷ" sau khi lớp phủ biến mất
    await waitFor(() => expect(cardText()).toContain("Đã huỷ"));
  });
});

describe("TC-114 hoàn tác từ toast", () => {
  it("gọi POST cancel/undo đúng eventId; đơn về 'Đã xác nhận'; bấm đúp chỉ 1 request", async () => {
    setup();
    await waitFor(() => expect(cardText()).toContain("Đã xác nhận"));
    await openCancelDialog();
    fireEvent.click(confirm());
    await act(async () => release());
    await waitFor(() => expect(lastUndoToast()).toBeDefined());

    clickUndo();
    await waitFor(() =>
      expect(sonner.toast.success).toHaveBeenCalledWith("Đã hoàn tác huỷ đơn #000123"),
    );
    const undoPosts = posts().filter(([url]) => String(url).endsWith("/cancel/undo"));
    expect(JSON.parse(String(undoPosts[0][1]?.body))).toEqual({ eventId: 77 });
    await waitFor(() => expect(cardText()).toContain("Đã xác nhận"));

    // Toast hoàn tác thành công KHÔNG có nút "Hoàn tác" mới
    const done = sonner.toast.success.mock.calls.find(([m]) => m === "Đã hoàn tác huỷ đơn #000123");
    expect(done?.[1]).toBeUndefined();

    // Bấm đúp (toast cũ vẫn trong tay): chỉ một request hoàn tác
    expect(undoPosts).toHaveLength(1);
  });
});

// ux-power TB-2: toast bị aria-hidden khi bảng modal mở và Tab không ra khỏi bảng → nút "Hoàn tác"
// nằm ngay TRONG bảng (vùng role=status), dùng chung mutation và hạn với toast.
describe("TB-2 nút Hoàn tác trong bảng chi tiết", () => {
  const status = () => screen.getByRole("dialog").querySelector('[role="status"][aria-live]');

  it("sau khi huỷ: nút trong bảng; bấm chạy ĐÚNG MỘT lần hoàn tác, đơn về 'Đã xác nhận', nút biến mất", async () => {
    setup();
    await waitFor(() => expect(cardText()).toContain("Đã xác nhận"));
    // Chưa huỷ: vùng thông báo có sẵn nhưng rỗng
    expect(status()?.textContent).toBe("");
    await openCancelDialog();
    fireEvent.click(confirm());
    await act(async () => release());
    await waitFor(() => expect(lastUndoToast()).toBeDefined());

    const region = status();
    expect(region?.getAttribute("aria-live")).toBe("polite");
    expect(region?.textContent).toContain("Đã huỷ đơn #000123");
    const button = await screen.findByRole("button", { name: "Hoàn tác" });
    expect(region?.contains(button)).toBe(true);

    fireEvent.click(button);
    clickUndo(); // bấm thêm trên toast: dùng chung cờ, không gửi lần hai
    await waitFor(() =>
      expect(sonner.toast.success).toHaveBeenCalledWith("Đã hoàn tác huỷ đơn #000123"),
    );
    expect(posts().filter(([url]) => String(url).endsWith("/cancel/undo"))).toHaveLength(1);
    await waitFor(() => expect(cardText()).toContain("Đã xác nhận"));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Hoàn tác" })).toBeNull());
    expect(sonner.toast.dismiss).toHaveBeenCalledWith("toast-1");
  });
});

describe("TC-115 huỷ lỗi: đơn về trạng thái cũ", () => {
  it.each([
    [409, "BOOKING_ALREADY_CANCELLED", "Đơn này đã được huỷ trước đó"],
    [422, "BOOKING_NOT_CANCELLABLE", "Đơn này không thể huỷ"],
    [403, "DEMO_ACCOUNT_READONLY", "Tài khoản demo không được huỷ đơn này"],
    [429, "TOO_MANY_REQUESTS", "Bạn huỷ đơn quá nhiều lần, vui lòng thử lại sau 15 phút"],
    [500, "INTERNAL_ERROR", "Không huỷ được đơn, vui lòng thử lại"],
  ])("%s %s → '%s', không toast Hoàn tác, không mã HTTP", async (status, code, message) => {
    cancelResponse = () => apiError(status, code);
    setup();
    await waitFor(() => expect(cardText()).toContain("Đã xác nhận"));
    await openCancelDialog();
    fireEvent.click(confirm());
    await waitFor(() => expect(cardText()).toContain("Đã huỷ")); // lạc quan
    await act(async () => release());

    // Lỗi: dòng quay về "Đã xác nhận" ở mọi chỗ; câu tiếng Việt hiện (toast hoặc trong hộp)
    await waitFor(() => expect(cardText()).toContain("Đã xác nhận"));
    await waitFor(() => {
      const inToast = sonner.toast.error.mock.calls.some(([m]) => m === message);
      expect(inToast || screen.queryByText(message) !== null).toBe(true);
    });
    expect(sonner.toast.success.mock.calls.some(([m]) => m === "Đã huỷ đơn #000123")).toBe(false);
    expect(document.body.textContent).not.toMatch(new RegExp(`\\b${status}\\b`));
  });

  it("mất mạng → đơn về như cũ, câu tiếng Việt", async () => {
    cancelResponse = () => {
      throw new TypeError("Failed to fetch");
    };
    setup();
    await waitFor(() => expect(cardText()).toContain("Đã xác nhận"));
    await openCancelDialog();
    fireEvent.click(confirm());
    await act(async () => release());
    await waitFor(() => expect(cardText()).toContain("Đã xác nhận"));
    await screen.findByText("Không huỷ được đơn, vui lòng thử lại");
  });
});

describe("TC-116, TC-117 hoàn tác lỗi", () => {
  async function cancelThenUndo(undoResponse: () => Response) {
    setup();
    await waitFor(() => expect(cardText()).toContain("Đã xác nhận"));
    await openCancelDialog();
    fireEvent.click(confirm());
    await act(async () => release());
    await waitFor(() => expect(lastUndoToast()).toBeDefined());
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (init?.method === "POST" && url.endsWith("/cancel/undo")) return undoResponse();
      if (/^\/api\/admin\/bookings\/\d+$/.test(url)) {
        return json(200, {
          data: detail({ status: "CANCELLED", cancellable: false }),
          meta: { serverTime: SERVER_TIME },
        });
      }
      return json(200, listResponse([item({ status: "CANCELLED" })]));
    });
    clickUndo();
  }

  it("409 BOOKING_CONFLICT → câu khung giờ vừa có người đặt, đơn vẫn 'Đã huỷ', tải lại", async () => {
    await cancelThenUndo(() => apiError(409, "BOOKING_CONFLICT"));
    await waitFor(() =>
      expect(sonner.toast.error).toHaveBeenCalledWith(
        "Không hoàn tác được: khung giờ này vừa có người đặt",
        expect.anything(),
      ),
    );
    await waitFor(() => expect(cardText()).toContain("Đã huỷ"));
  });

  it.each([
    [422, "UNDO_NOT_AVAILABLE", "Không thể hoàn tác thao tác này nữa"],
    [503, "SERVER_BUSY", "Không hoàn tác được, vui lòng thử lại"],
  ])("%s %s → '%s', đơn giữ trạng thái sau thao tác", async (status, code, message) => {
    await cancelThenUndo(() => apiError(status, code));
    await waitFor(() =>
      expect(sonner.toast.error).toHaveBeenCalledWith(message, expect.anything()),
    );
    expect(cardText()).toContain("Đã huỷ");
  });

  it("401 SESSION_EXPIRED → chuyển /login kèm trang đang mở", async () => {
    await cancelThenUndo(() => apiError(401, "SESSION_EXPIRED"));
    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(String(push.mock.calls[0][0])).toMatch(/^\/login\?next=/);
  });
});

describe("TC-118 huỷ cả chuỗi: không hoàn tác", () => {
  it("vẫn có hộp xác nhận; toast thành công KHÔNG có nút Hoàn tác", async () => {
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (init?.method === "POST") {
        return json(200, {
          data: { recurringId: 12, cancelledCount: 5 },
          meta: { serverTime: SERVER_TIME },
        });
      }
      if (/^\/api\/admin\/bookings\/\d+$/.test(url)) {
        return json(200, { data: detail(), meta: { serverTime: SERVER_TIME } });
      }
      return json(200, listResponse([item()]));
    });
    setup();
    fireEvent.click(await screen.findByRole("button", { name: "Huỷ các buổi còn lại của chuỗi" }));
    fireEvent.change(await screen.findByLabelText("Lý do huỷ"), {
      target: { value: "Sân đóng cửa sửa chữa" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^Huỷ các buổi/ }));
    await waitFor(() =>
      expect(sonner.toast.success).toHaveBeenCalledWith("Đã huỷ 5 buổi của chuỗi #12"),
    );
    expect(sonner.toast.success.mock.calls.every(([, options]) => options === undefined)).toBe(
      true,
    );
    expect(postUrls()[0]).toBe("/api/admin/recurring-bookings/12/cancel");
  });
});
