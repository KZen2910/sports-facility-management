// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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
const feedback = vi.hoisted(() => ({ signal: vi.fn(), unlock: vi.fn() }));
vi.mock("../feedback/use-scan-feedback", () => ({ useScanFeedback: () => feedback }));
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
  [push, refresh, toastSuccess, feedback.signal, feedback.unlock].forEach((f) => f.mockReset());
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

describe("ScanPage – móc chủ đề (tet-theme TC-1600, TC-1603)", () => {
  it("gốc có data-scan-phase=scan; các móc scan-head, scan-idle, scan-camera chỉ là thuộc tính / phần tử rỗng ẩn", async () => {
    stubCamera(() => Promise.reject(domError("NotFoundError")));
    const { container } = setup();
    await screen.findByRole("alert");
    expect(container.querySelector('[data-scan-phase="scan"]')).not.toBeNull();
    const idle = container.querySelector('[data-season-frame="scan-idle"]') as HTMLElement;
    expect(idle.getAttribute("aria-hidden")).toBe("true");
    expect(idle.className).toContain("hidden");
    expect(idle.textContent).toBe("");
    expect(container.querySelector('[data-season-frame="scan-head"]')).not.toBeNull();
    // Camera không bật: khung `contents`, không thêm hộp / khoảng cách
    const frame = container.querySelector('[data-season-frame="scan-camera"]') as HTMLElement;
    expect(frame.className).toBe("contents");
    expect(frame.hasAttribute("data-live")).toBe(false);
  });

  it("nhập mã tay ra kết quả thì data-scan-phase đổi (dê chờ ẩn)", async () => {
    stubCamera(() => Promise.reject(domError("NotFoundError")));
    fetchMock.mockImplementation(() => new Promise(() => {}));
    const { container } = setup();
    await screen.findByRole("alert");
    typeCode(CODE);
    await waitFor(() =>
      expect(container.querySelector("[data-scan-phase]")?.getAttribute("data-scan-phase")).toBe(
        "verifying",
      ),
    );
  });
});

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
    // Tìm trong thẻ kết quả (announcer sr-only cũng có thể chứa khoảng giờ)
    expect(within(screen.getByRole("article")).getByText(/18:00 – 19:30/)).toBeTruthy();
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

  // ui-polish-2 TC-1345: mỗi mã lỗi có tiêu đề riêng (dải theo tông) + câu chi tiết giữ nguyên chữ
  it.each([
    [400, "INVALID_CHECK_IN_CODE", "Mã không hợp lệ", "Hãy quét lại", "danger", false],
    [400, "BAD_REQUEST", "Mã không hợp lệ", "Dữ liệu chưa hợp lệ", "danger", false],
    [422, "CHECK_IN_CODE_EXPIRED", "Mã đã hết hạn", "buổi chơi này đã kết thúc", "warning", false],
    [422, "CHECK_IN_CODE_NOT_TODAY", "Không đúng ngày chơi", "đơn ngày khác", "warning", false],
    [
      409,
      "CHECK_IN_CODE_UNAVAILABLE",
      "Mã đã dùng hoặc đơn đã huỷ",
      "không còn dùng được mã",
      "neutral",
      false,
    ],
    [
      404,
      "NOT_FOUND",
      "Đơn không thuộc cụm sân của bạn",
      "Đơn này không thuộc cụm sân bạn được phân công.",
      "warning",
      false,
    ],
    [403, "FORBIDDEN", "Không có quyền quét mã", "Chỉ nhân viên và quản lý", "neutral", false],
    [503, "SERVER_BUSY", "Chưa kiểm tra được mã", "Hệ thống đang bận", "neutral", true],
    [500, "INTERNAL_ERROR", "Chưa kiểm tra được mã", "Máy chủ đang gặp sự cố", "neutral", true],
  ])(
    "%i %s → tiêu đề riêng + câu tiếng Việt (thử lại: %s)",
    async (status, code, title, detail, tone, retry) => {
      fetchMock.mockResolvedValueOnce(apiError(status, code));
      setup();
      await screen.findByLabelText("Nhập mã check-in");
      typeCode(CODE);
      // Có thể còn một role="alert" khác của camera: tìm thẻ lỗi theo tiêu đề
      const alert = (await screen.findByText(title)).closest('[role="alert"]') as HTMLElement;
      expect(alert).not.toBeNull();
      expect(alert.textContent).toContain(detail);
      expect(alert.textContent).not.toContain(code);
      expect(alert.querySelector("[data-scan-tone]")?.getAttribute("data-scan-tone")).toBe(tone);
      expect(!!screen.queryByRole("button", { name: "Thử lại" })).toBe(retry);
      expect(screen.getByRole("button", { name: "Quét mã khác" })).toBeTruthy();
      // Lỗi xác minh chỉ được đọc qua role="alert", không nhân đôi trong announcer
      expect(document.querySelector('[role="status"].sr-only')?.textContent).toBe("");
    },
  );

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

// ui-polish-2 FE-14: dải theo tông, phản hồi, announcer, hiệu ứng thành công, focus
describe("ScanPage – kết quả theo tông, phản hồi và đọc 1 lần (ui-polish-2)", () => {
  beforeEach(() => stubCamera(() => Promise.reject(domError("NotFoundError"))));
  const checkedIn = {
    data: {
      ...booking({
        status: "CHECKED_IN",
        checkedInAt: "2026-11-19T10:46:00.000Z",
        checkedInBy: { name: "Nhân viên Demo" },
      }),
      undo: { eventId: 5, undoUntil: "2026-11-19T10:45:15.000Z" },
    },
    meta: { serverTime: SERVER_TIME },
  };
  const scan = async () => {
    setup();
    await screen.findByLabelText("Nhập mã check-in");
    typeCode(CODE);
  };
  const announcer = () => document.querySelector('[role="status"].sr-only') as HTMLElement;

  it("TC-1362 CONFIRMED: dải 'Mã hợp lệ' xanh dương, rung valid 1 lần, KHÔNG hiệu ứng thành công, không aria-live bọc", async () => {
    fetchMock.mockResolvedValueOnce(json(200, verified()));
    await scan();
    await screen.findByText("Mã hợp lệ");
    expect(document.querySelector('[data-scan-kind="valid"]')?.getAttribute("data-scan-tone")).toBe(
      "info",
    );
    expect(feedback.signal.mock.calls).toEqual([["valid"]]);
    expect(screen.queryByRole("heading", { name: "Đã check-in" })).toBeNull();
    expect(document.querySelector("[aria-live]")).toBeNull();
    // Chưa bấm Check-in: không gọi API check-in (quét không tự check-in)
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("sau xác minh: focus vào nút Check-in, không vào tiêu đề thẻ", async () => {
    fetchMock.mockResolvedValueOnce(json(200, verified()));
    await scan();
    const button = await screen.findByRole("button", { name: "Check-in" });
    await waitFor(() => expect(document.activeElement).toBe(button));
  });

  it("đơn đã dùng (không có Check-in): focus vào Quét tiếp", async () => {
    fetchMock.mockResolvedValueOnce(json(200, verified({ status: "CHECKED_IN" })));
    await scan();
    await screen.findByText("Mã đã dùng");
    expect(screen.queryByRole("button", { name: "Check-in" })).toBeNull();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Quét tiếp" })),
    );
  });

  it("TC-1365 announcer đọc đúng 1 câu cho mã hợp lệ", async () => {
    fetchMock.mockResolvedValueOnce(json(200, verified()));
    await scan();
    await waitFor(() =>
      expect(announcer().textContent).toBe(
        "Mã hợp lệ. Đơn #000101, Nguyễn Văn An, Sân 1, 18:00 – 19:30",
      ),
    );
  });

  it("TC-1362 check-in thành công: hiệu ứng + dòng khách, rung success đúng 1 lần, focus ở Quét tiếp, announcer không nói thêm", async () => {
    fetchMock
      .mockResolvedValueOnce(json(200, verified()))
      .mockResolvedValueOnce(json(200, checkedIn));
    await scan();
    await screen.findByText("Mã hợp lệ");
    await waitFor(() => expect(announcer().textContent).not.toBe(""));
    const spoken = announcer().textContent;
    const checkInButton = screen.getByRole("button", { name: "Check-in" });
    await waitFor(() => expect(document.activeElement).toBe(checkInButton));
    fireEvent.click(checkInButton);
    expect(await screen.findByRole("heading", { name: "Đã check-in" })).toBeTruthy();
    expect(screen.getByText("Nguyễn Văn An · Sân 1 · 18:00 – 19:30")).toBeTruthy();
    expect(feedback.signal.mock.calls).toEqual([["valid"], ["success"]]);
    expect(feedback.unlock).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Quét tiếp" })),
    );
    expect(announcer().textContent).toBe(spoken);
    // Câu "Đã check-in đơn" chỉ đi qua toast
    expect(toastSuccess).toHaveBeenCalledWith("Đã check-in đơn #000101 – Nguyễn Văn An");
  });

  it("TC-1363 check-in 409: giữ thẻ, câu lỗi trong thẻ, rung lỗi 1 lần, không hiệu ứng thành công", async () => {
    fetchMock
      .mockResolvedValueOnce(json(200, verified()))
      .mockResolvedValueOnce(apiError(409, "BOOKING_ALREADY_CHECKED_IN"));
    await scan();
    fireEvent.click(await screen.findByRole("button", { name: "Check-in" }));
    await screen.findByText("Đơn này đã được check-in");
    expect(feedback.signal.mock.calls).toEqual([["valid"], ["error"]]);
    expect(screen.queryByRole("heading", { name: "Đã check-in" })).toBeNull();
  });

  it("TC-1363 check-in 403 FORBIDDEN: không phản hồi, làm mới trang", async () => {
    fetchMock
      .mockResolvedValueOnce(json(200, verified()))
      .mockResolvedValueOnce(apiError(403, "FORBIDDEN"));
    await scan();
    fireEvent.click(await screen.findByRole("button", { name: "Check-in" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(feedback.signal.mock.calls).toEqual([["valid"]]);
  });

  it("TC-1346 CHECKED_IN lúc xác minh: 'Mã đã dùng' + giờ, rung lỗi, KHÔNG hiệu ứng thành công", async () => {
    fetchMock.mockResolvedValueOnce(
      json(200, {
        ...checkedIn,
        data: {
          ...checkedIn.data,
          court: { id: 5, name: "Sân 1" },
          venue: { slug: "sao-mai", name: "CLB Sao Mai" },
        },
      }),
    );
    await scan();
    await screen.findByText("Mã đã dùng");
    expect(screen.getByText("Đơn này đã check-in lúc 17:46")).toBeTruthy();
    expect(feedback.signal.mock.calls).toEqual([["error"]]);
    expect(screen.queryByRole("heading", { name: "Đã check-in" })).toBeNull();
    await waitFor(() =>
      expect(announcer().textContent).toBe("Mã đã dùng. Đơn này đã check-in lúc 17:46"),
    );
  });

  it.each([
    ["CANCELLED", "Đơn đã huỷ", "neutral"],
    ["PENDING", "Đơn chưa xác nhận", "warning"],
  ])("TC-1346 %s: dải '%s' tông %s, rung lỗi", async (status, title, tone) => {
    fetchMock.mockResolvedValueOnce(json(200, verified({ status })));
    await scan();
    await screen.findAllByText(title);
    expect(document.querySelector("[data-scan-tone]")?.getAttribute("data-scan-tone")).toBe(tone);
    expect(feedback.signal.mock.calls).toEqual([["error"]]);
  });

  it("lỗi xác minh: rung lỗi; FORBIDDEN và 401 không rung", async () => {
    fetchMock.mockResolvedValueOnce(apiError(400, "INVALID_CHECK_IN_CODE"));
    await scan();
    await screen.findByText("Mã không hợp lệ");
    expect(feedback.signal.mock.calls).toEqual([["error"]]);

    feedback.signal.mockReset();
    fireEvent.click(screen.getByRole("button", { name: "Quét mã khác" }));
    fetchMock.mockResolvedValueOnce(apiError(403, "FORBIDDEN"));
    await screen.findByLabelText("Nhập mã check-in");
    typeCode(CODE);
    await screen.findByText("Không có quyền quét mã");
    expect(refresh).toHaveBeenCalled();
    expect(feedback.signal).not.toHaveBeenCalled();
  });
});
