// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ExportButton as Button, EXPORT_BLOCKED_HINT } from "./export-button";
import { useExcelExport } from "./use-excel-export";
import { deferredFetch, errorResponse, xlsxResponse } from "./test-support";

// excel-export TC-L14, L16..L19 (AC-01.3, AC-01.4): nút Xuất Excel và 4 trạng thái.

const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh, replace: vi.fn() }) }));
const toastSuccess = vi.fn();
const toastError = vi.fn();
vi.mock("@/lib/toast", () => ({
  toast: {
    success: (...args: unknown[]) => toastSuccess(...args),
    error: (...args: unknown[]) => toastError(...args),
  },
}));

// Trang giữ hook; ở đây dùng khung giữ hook cho nút
function ExportButton(props: Omit<ComponentProps<typeof Button>, "exporter">) {
  return <Button exporter={useExcelExport()} {...props} />;
}

const FILTERS = { from: "2026-11-01", to: "2026-11-30", venueId: 2, sort: "start_asc" } as const;
const button = () =>
  screen.getByRole("button", { name: /Xuất Excel|Đang tạo file/ }) as HTMLButtonElement;

beforeEach(() => {
  [push, refresh, toastSuccess, toastError].forEach((f) => f.mockReset());
  Object.assign(URL, { createObjectURL: vi.fn(() => "blob:x"), revokeObjectURL: vi.fn() });
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("TC-L17 4 trạng thái của nút", () => {
  it("rảnh: chữ 'Xuất Excel', không khoá, có vùng aria-live sẵn", () => {
    render(<ExportButton filters={FILTERS} />);
    const el = button();
    expect(el.textContent).toBe("Xuất Excel");
    expect(el.disabled).toBe(false);
    expect(el.className).toContain("h-11");
    expect(el.getAttribute("data-tour")).toBe("bookings-export");
    expect(document.querySelector('[aria-live="polite"]')).not.toBeNull();
  });

  it("đang tạo: 'Đang tạo file…', disabled, aria-busy, icon ẩn; aria-live đọc đúng 1 lần", async () => {
    const { fetchMock, calls } = deferredFetch();
    vi.stubGlobal("fetch", fetchMock);
    render(<ExportButton filters={FILTERS} />);
    fireEvent.click(button());
    await waitFor(() => expect(button().textContent).toBe("Đang tạo file…"));
    expect(button().disabled).toBe(true);
    expect(button().getAttribute("aria-busy")).toBe("true");
    expect(button().querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    const live = document.querySelector('[aria-live="polite"]');
    expect(live?.textContent).toBe("Đang tạo file Excel");

    await act(async () => calls[0].resolve(xlsxResponse()));
    await waitFor(() => expect(button().textContent).toBe("Xuất Excel"));
    expect(live?.textContent).toBe("Đã tải file Excel");
  });

  it("xong: toast 'Đã tải file Excel', dòng trạng thái có mốc doneWhen, nút mở lại", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(xlsxResponse()));
    render(<ExportButton filters={FILTERS} />);
    expect(document.querySelector('[data-tour="bookings-export-done"]')).toBeNull();
    fireEvent.click(button());
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith("Đã tải file Excel"));
    expect(document.querySelector('[data-tour="bookings-export-done"]')?.textContent).toMatch(
      /^Đã tải file Excel lúc \d{2}:\d{2}$/,
    );
    expect(button().disabled).toBe(false);
  });

  it("lỗi: toast lỗi theo mã kèm 'Thử lại' gọi lại đúng 1 lần; không có dòng 'đã tải'", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(errorResponse(422, "EXPORT_TOO_LARGE"))
      .mockResolvedValueOnce(xlsxResponse());
    vi.stubGlobal("fetch", fetchMock);
    render(<ExportButton filters={FILTERS} />);
    fireEvent.click(button());
    await waitFor(() => expect(toastError).toHaveBeenCalledTimes(1));
    const [message, options] = toastError.mock.calls[0] as [
      string,
      { action: { label: string; onClick: () => void } },
    ];
    expect(message).toContain("Quá nhiều đơn để xuất");
    expect(message).not.toMatch(/422/);
    expect(options.action.label).toBe("Thử lại");
    expect(document.querySelector('[data-tour="bookings-export-done"]')).toBeNull();
    expect(button().disabled).toBe(false);

    await act(async () => options.action.onClick());
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledTimes(1));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("dòng 'Đã tải' biến mất khi bấm xuất lần nữa (mốc doneWhen chỉ xuất hiện sau lần tải mới)", async () => {
    const { fetchMock, calls } = deferredFetch();
    vi.stubGlobal("fetch", fetchMock);
    render(<ExportButton filters={FILTERS} />);
    fireEvent.click(button());
    await act(async () => calls[0].resolve(xlsxResponse()));
    await waitFor(() =>
      expect(document.querySelector('[data-tour="bookings-export-done"]')).not.toBeNull(),
    );
    fireEvent.click(button());
    await waitFor(() =>
      expect(document.querySelector('[data-tour="bookings-export-done"]')).toBeNull(),
    );
  });
});

describe("TC-L11 bấm hai lần liên tiếp", () => {
  it("chỉ 1 request", async () => {
    const { fetchMock } = deferredFetch();
    vi.stubGlobal("fetch", fetchMock);
    render(<ExportButton filters={FILTERS} />);
    fireEvent.click(button());
    fireEvent.click(button());
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("TC-L14 mốc xong theo giờ Việt Nam", () => {
  it.each(["America/Los_Angeles", "Pacific/Kiritimati"])("TZ máy %s", async (tz) => {
    vi.stubEnv("TZ", tz);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-05T20:30:00Z"));
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(xlsxResponse()));
    render(<ExportButton filters={FILTERS} />);
    fireEvent.click(button());
    await waitFor(() =>
      expect(document.querySelector('[data-tour="bookings-export-done"]')?.textContent).toBe(
        "Đã tải file Excel lúc 03:30",
      ),
    );
    vi.unstubAllEnvs();
  });
});

describe("TC-L16 phiên hết / mất quyền", () => {
  it("401 → /login?next=<URL hiện tại gồm query>, không toast lỗi", async () => {
    window.history.pushState(null, "", "/admin/bookings?from=2026-11-01&venueId=2");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(errorResponse(401, "SESSION_EXPIRED")));
    render(<ExportButton filters={FILTERS} />);
    fireEvent.click(button());
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith(
        `/login?next=${encodeURIComponent("/admin/bookings?from=2026-11-01&venueId=2")}`,
      ),
    );
    expect(toastError).not.toHaveBeenCalled();
  });

  it("403 → toast 'Bạn không có quyền xuất báo cáo' + router.refresh()", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(errorResponse(403, "FORBIDDEN")));
    render(<ExportButton filters={FILTERS} />);
    fireEvent.click(button());
    await waitFor(() => expect(toastError).toHaveBeenCalled());
    expect(toastError.mock.calls[0][0]).toBe("Bạn không có quyền xuất báo cáo");
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
  });
});

describe("TC-L19 khoá", () => {
  it("lọc theo mã đơn / chuỗi / khách: disabled + aria-describedby trỏ tới gợi ý; click không gọi fetch", () => {
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetchMock);
    render(<ExportButton filters={null} blockedHint={EXPORT_BLOCKED_HINT} />);
    const el = button();
    expect(el.disabled).toBe(true);
    const hint = screen.getByText("Bỏ lọc theo mã đơn / chuỗi để xuất Excel");
    expect(el.getAttribute("aria-describedby")).toBe(hint.id);
    fireEvent.click(el);
    fireEvent.keyDown(el, { key: "Enter" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("chưa có dữ liệu (filters null, không gợi ý): khoá, không có aria-describedby", () => {
    render(<ExportButton filters={null} />);
    expect(button().disabled).toBe(true);
    expect(button().getAttribute("aria-describedby")).toBeNull();
  });
});
