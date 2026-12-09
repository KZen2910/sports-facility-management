// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { booking } from "@/features/staff-schedule/fixtures";
import { ScanPage } from "./scan-page";

// /staff/scan: hợp đồng API bằng fetch giả (verify → thẻ đơn → check-in), nhập mã tay, các trạng thái
// camera (CI không có camera nên getUserMedia giả), tắt camera khi rời trang / ẩn tab.

const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh }) }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
const toastSuccess = vi.fn();
vi.mock("sonner", () => ({ toast: { success: (m: string) => toastSuccess(m), error: vi.fn() } }));

const SIG = "AbCdEfGhIjKlMnOpQrSt-_";
const CODE = `SFC1.101.1795000000.${SIG}`;
const SERVER_TIME = "2026-11-19T10:45:00.000Z"; // 17:45 VN, trong cửa sổ check-in của đơn mẫu
const fetchMock = vi.fn<typeof fetch>();

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const apiError = (status: number, code: string) => json(status, { error: { code, message: "x" } });
const verified = (overrides = {}) => ({
  data: {
    ...booking(overrides),
    court: { id: 5, name: "Sân 1" },
    venue: { slug: "sao-mai", name: "CLB Sao Mai" },
  },
  meta: { serverTime: SERVER_TIME },
});

function setup() {
  const client = new QueryClient({
    defaultOptions: { mutations: { retry: false }, queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <ScanPage />
    </QueryClientProvider>,
  );
}

function stubCamera(impl: () => Promise<unknown> | unknown) {
  vi.stubGlobal("navigator", { ...navigator, mediaDevices: { getUserMedia: vi.fn(impl) } });
}
const domError = (name: string) => {
  const e = new Error(name);
  e.name = name;
  return e;
};

beforeEach(() => {
  fetchMock.mockReset();
  [push, refresh, toastSuccess].forEach((f) => f.mockReset());
  vi.stubGlobal("fetch", fetchMock);
  // jsdom chưa có HTMLMediaElement.play
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const typeCode = (value: string) => {
  fireEvent.change(screen.getByLabelText("Nhập mã check-in"), { target: { value } });
  fireEvent.click(screen.getByRole("button", { name: "Xác minh mã" }));
};

describe("ScanPage – trạng thái camera", () => {
  it("trình duyệt không có camera API → hướng dẫn + vẫn nhập mã tay được", async () => {
    vi.stubGlobal("navigator", { ...navigator, mediaDevices: undefined });
    setup();
    expect((await screen.findByRole("alert")).textContent).toContain("không mở được camera");
    expect(screen.getByLabelText("Nhập mã check-in")).toBeTruthy();
  });

  it("từ chối quyền → hướng dẫn bật lại + nút Thử lại gọi lại getUserMedia", async () => {
    stubCamera(() => Promise.reject(domError("NotAllowedError")));
    setup();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Chưa cho phép dùng camera");
    expect(alert.textContent).toContain("Cho phép camera");
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    await waitFor(() => expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledTimes(2));
  });

  it("máy không có camera → thông báo, không có nút Thử lại", async () => {
    stubCamera(() => Promise.reject(domError("NotFoundError")));
    setup();
    expect((await screen.findByRole("alert")).textContent).toContain("Không tìm thấy camera");
    expect(screen.queryByRole("button", { name: "Thử lại" })).toBeNull();
  });

  it("camera đang bị ứng dụng khác dùng → lỗi + Thử lại", async () => {
    stubCamera(() => Promise.reject(domError("NotReadableError")));
    setup();
    expect((await screen.findByRole("alert")).textContent).toContain("Không bật được camera");
    expect(screen.getByRole("button", { name: "Thử lại" })).toBeTruthy();
  });

  it("đang quét: Tắt camera dừng mọi track; rời trang cũng dừng", async () => {
    const stop = vi.fn();
    stubCamera(() => ({ getTracks: () => [{ stop }] }));
    const view = setup();
    await screen.findByRole("button", { name: "Tắt camera" });
    fireEvent.click(screen.getByRole("button", { name: "Tắt camera" }));
    expect(stop).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Camera đang tắt")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Bật camera" }));
    await screen.findByRole("button", { name: "Tắt camera" });
    view.unmount();
    expect(stop).toHaveBeenCalledTimes(2);
  });

  it("tab bị ẩn → tắt camera; quay lại → tự bật lại", async () => {
    const stop = vi.fn();
    stubCamera(() => ({ getTracks: () => [{ stop }] }));
    setup();
    await screen.findByRole("button", { name: "Tắt camera" });
    const setVisibility = (state: "hidden" | "visible") => {
      Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
    };
    act(() => setVisibility("hidden"));
    expect(stop).toHaveBeenCalledTimes(1);
    act(() => setVisibility("visible"));
    await screen.findByRole("button", { name: "Tắt camera" });
    expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledTimes(2);
  });
});

describe("ScanPage – xác minh mã tay và check-in", () => {
  beforeEach(() => stubCamera(() => Promise.reject(domError("NotFoundError"))));

  it("mã sai dạng bị chặn ở trình duyệt, không gọi API", async () => {
    setup();
    await screen.findByLabelText("Nhập mã check-in");
    typeCode("https://example.com");
    expect(await screen.findByText(/Mã chưa đúng dạng/)).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("mã đúng → POST verify { code } → thẻ đơn → Check-in → POST check-in → Đã nhận sân", async () => {
    fetchMock.mockResolvedValueOnce(json(200, verified())).mockResolvedValueOnce(
      json(200, {
        data: {
          ...booking({
            status: "CHECKED_IN",
            checkedInAt: "2026-11-19T10:46:00.000Z",
            checkedInBy: { name: "Nhân viên Demo" },
          }),
          undo: { eventId: 5, undoUntil: "2026-11-19T10:45:15.000Z" },
        },
        meta: { serverTime: SERVER_TIME },
      }),
    );
    setup();
    await screen.findByLabelText("Nhập mã check-in");
    typeCode(` ${CODE} `);

    // thẻ đơn: tên khách, sân, cụm, giờ; quét KHÔNG tự check-in
    await screen.findByText("Nguyễn Văn An");
    expect(screen.getByText(/Sân 1 · CLB Sao Mai/)).toBeTruthy();
    expect(screen.getByText(/18:00 – 19:30/)).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe("/api/staff/check-in-codes/verify");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({ code: CODE });

    fireEvent.click(screen.getByRole("button", { name: "Check-in" }));
    await screen.findByText(/Đã nhận sân lúc 17:46 – bởi Nhân viên Demo/);
    expect(String(fetchMock.mock.calls[1][0])).toBe("/api/staff/bookings/101/check-in");
    expect(toastSuccess).toHaveBeenCalledWith("Đã check-in đơn #000101 – Nguyễn Văn An");

    fireEvent.click(screen.getByRole("button", { name: "Quét tiếp" }));
    expect(await screen.findByText("Nhập mã tay")).toBeTruthy();
  });

  it("đơn đã huỷ: hiện thẻ nhưng không có nút Check-in", async () => {
    fetchMock.mockResolvedValueOnce(json(200, verified({ status: "CANCELLED" })));
    setup();
    await screen.findByLabelText("Nhập mã check-in");
    typeCode(CODE);
    await screen.findByText("Đơn đã huỷ, không check-in được");
    expect(screen.queryByRole("button", { name: "Check-in" })).toBeNull();
  });

  it("chưa tới giờ: nút Check-in khoá kèm giờ mở", async () => {
    fetchMock.mockResolvedValueOnce(
      json(200, { ...verified(), meta: { serverTime: "2026-11-19T09:00:00.000Z" } }),
    );
    setup();
    await screen.findByLabelText("Nhập mã check-in");
    typeCode(CODE);
    const button = (await screen.findByRole("button", { name: "Check-in" })) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(screen.getByText("Mở check-in lúc 17:30")).toBeTruthy();
  });

  it.each([
    [400, "INVALID_CHECK_IN_CODE", "Mã không hợp lệ", false],
    [422, "CHECK_IN_CODE_EXPIRED", "Mã đã hết hạn", false],
    [422, "CHECK_IN_CODE_NOT_TODAY", "đơn ngày khác", false],
    [409, "CHECK_IN_CODE_UNAVAILABLE", "không còn dùng được mã", false],
    [404, "NOT_FOUND", "không thuộc cụm sân", false],
    [503, "SERVER_BUSY", "Hệ thống đang bận", true],
  ])("%i %s → câu tiếng Việt (thử lại: %s)", async (status, code, text, retry) => {
    fetchMock.mockResolvedValueOnce(apiError(status, code));
    setup();
    await screen.findByLabelText("Nhập mã check-in");
    typeCode(CODE);
    const message = await screen.findByText(new RegExp(text));
    expect(message.textContent).not.toContain(code);
    expect(!!screen.queryByRole("button", { name: "Thử lại" })).toBe(retry);
    expect(screen.getByRole("button", { name: "Quét mã khác" })).toBeTruthy();
  });

  it("check-in lỗi (đơn đã nhận sân) → câu trong thẻ, đúng mã lỗi", async () => {
    fetchMock
      .mockResolvedValueOnce(json(200, verified()))
      .mockResolvedValueOnce(apiError(409, "BOOKING_ALREADY_CHECKED_IN"));
    setup();
    await screen.findByLabelText("Nhập mã check-in");
    typeCode(CODE);
    fireEvent.click(await screen.findByRole("button", { name: "Check-in" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Đơn này đã được check-in");
  });

  it("401 khi xác minh → chuyển /login?next=", async () => {
    fetchMock.mockResolvedValueOnce(apiError(401, "SESSION_EXPIRED"));
    setup();
    await screen.findByLabelText("Nhập mã check-in");
    typeCode(CODE);
    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(String(push.mock.calls[0][0])).toContain("/login?next=");
  });
});
