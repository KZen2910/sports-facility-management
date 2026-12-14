// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deferredFetch, errorResponse, xlsxResponse } from "@/features/excel-export/test-support";
import type { AnalyticsParams } from "../types";
import { AnalyticsExportButton, analyticsExportUrl } from "./analytics-export";

// admin-analytics TC-1247 (AC-06.1, AC-06.2, FE-9): URL đúng tham số đang xem, trạng thái nút, câu lỗi
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}));
const toastSuccess = vi.fn();
const toastError = vi.fn();
vi.mock("@/lib/toast", () => ({
  toast: {
    success: (...a: unknown[]) => toastSuccess(...a),
    error: (...a: unknown[]) => toastError(...a),
  },
}));

const PARAMS: AnalyticsParams = {
  from: "2026-11-01",
  to: "2026-11-30",
  group: "week",
  venueId: 2,
  sportId: null,
  compare: true,
};
const button = () =>
  screen.getByRole("button", { name: /Xuất Excel|Đang tạo file/ }) as HTMLButtonElement;

beforeEach(() => {
  [toastSuccess, toastError].forEach((f) => f.mockReset());
  Object.assign(URL, { createObjectURL: vi.fn(() => "blob:x"), revokeObjectURL: vi.fn() });
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("TC-1247 Xuất Excel của trang Thống kê", () => {
  it("URL mang đúng tham số đang xem (compare=0 chỉ khi tắt)", () => {
    expect(analyticsExportUrl(PARAMS)).toBe(
      "/api/admin/analytics/export?from=2026-11-01&to=2026-11-30&group=week&venueId=2",
    );
    expect(analyticsExportUrl({ ...PARAMS, venueId: null, sportId: 3, compare: false })).toBe(
      "/api/admin/analytics/export?from=2026-11-01&to=2026-11-30&group=week&sportId=3&compare=0",
    );
  });

  it("bấm nhiều lần chỉ 1 request; nút 'Đang tạo file…' khoá + aria-busy; xong có toast", async () => {
    const { fetchMock, calls } = deferredFetch();
    vi.stubGlobal("fetch", fetchMock);
    render(<AnalyticsExportButton params={PARAMS} />);
    expect(button().textContent).toBe("Xuất Excel");
    fireEvent.click(button());
    fireEvent.click(button());
    await waitFor(() => expect(button().textContent).toBe("Đang tạo file…"));
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(
      "/api/admin/analytics/export?from=2026-11-01&to=2026-11-30&group=week&venueId=2",
    );
    expect(button().disabled).toBe(true);
    expect(button().getAttribute("aria-busy")).toBe("true");
    await act(async () =>
      calls[0].resolve(xlsxResponse("thong-ke_sao-mai_2026-11-01_2026-11-30.xlsx")),
    );
    await waitFor(() => expect(button().textContent).toBe("Xuất Excel"));
    expect(toastSuccess).toHaveBeenCalledWith("Đã tải file Excel");
  });

  it.each([
    [429, "TOO_MANY_REQUESTS", "Bạn xuất file quá nhiều lần, vui lòng thử lại sau 15 phút"],
    [429, "EXPORT_IN_PROGRESS", "Đang tạo một file khác, vui lòng chờ xong"],
    [503, "SERVER_BUSY", "Hệ thống đang bận, vui lòng thử lại"],
    [404, "SPORT_NOT_FOUND", "Không tìm thấy môn"],
    [403, "FORBIDDEN", "Bạn không có quyền xuất báo cáo"],
  ])("lỗi %i %s → câu tiếng Việt + Thử lại, không mã HTTP", async (status, code, message) => {
    const { fetchMock, calls } = deferredFetch();
    vi.stubGlobal("fetch", fetchMock);
    render(<AnalyticsExportButton params={PARAMS} />);
    fireEvent.click(button());
    await waitFor(() => expect(calls).toHaveLength(1));
    await act(async () => calls[0].resolve(errorResponse(status, code)));
    await waitFor(() => expect(toastError).toHaveBeenCalled());
    expect(toastError.mock.calls[0][0]).toBe(message);
    expect(toastError.mock.calls[0][1]).toMatchObject({ action: { label: "Thử lại" } });
    expect(String(toastError.mock.calls[0][0])).not.toMatch(/\b(429|503|404)\b/);
  });
});
