// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { VenueListItem } from "@/features/venues/types";
import { ExportDialog, venueChoices } from "./export-dialog";
import { deferredFetch, errorResponse, xlsxResponse } from "./test-support";

// excel-export TC-L23, L28, L30..L33 (AC-02.1, AC-02.4, AC-02.5): hộp "Xuất báo cáo Excel" ở /admin.

const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh, replace: vi.fn() }) }));
const toastSuccess = vi.fn();
vi.mock("@/lib/toast", () => ({
  toast: { success: (...a: unknown[]) => toastSuccess(...a), error: vi.fn() },
}));

const venue = (id: number, name: string, isActive = true): VenueListItem =>
  ({
    id,
    name,
    slug: `cum-${id}`,
    isActive,
    address: "x",
    openTime: "06:00",
    closeTime: "23:00",
    courtCount: 1,
    activeCourtCount: 1,
  }) as VenueListItem;
const VENUES = [venue(2, "Cụm ABC"), venue(3, "Cụm Đêm Xanh", false)];
// 2026-12-05 10:00 giờ VN
const SERVER_TIME = "2026-12-05T03:00:00Z";

const trigger = () => screen.getByRole("button", { name: "Xuất Excel" });
const openDialog = () => {
  fireEvent.click(trigger());
  return screen.getByRole("dialog", { name: "Xuất báo cáo Excel" });
};
const select = (label: string) => screen.getByLabelText(label) as HTMLSelectElement;
const submit = () => fireEvent.click(screen.getByRole("button", { name: "Xuất" }));
const requestParams = (fetchMock: ReturnType<typeof vi.fn>, call = 0) =>
  new URL(String(fetchMock.mock.calls[call][0]), "http://x").searchParams;

function setup(venueId: number | null = null) {
  return render(<ExportDialog venues={VENUES} venueId={venueId} serverTime={SERVER_TIME} />);
}

beforeEach(() => {
  [push, refresh, toastSuccess].forEach((f) => f.mockReset());
  Object.assign(URL, { createObjectURL: vi.fn(() => "blob:x"), revokeObjectURL: vi.fn() });
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("TC-L23 nội dung hộp", () => {
  it("ô Kỳ đúng 5 lựa chọn (Tháng này mặc định); ô Cụm sân chọn sẵn cụm theo trang", () => {
    setup(2);
    openDialog();
    const period = select("Kỳ");
    expect([...period.options].map((o) => o.textContent)).toEqual([
      "Tháng này",
      "Tháng trước",
      "7 ngày gần nhất",
      "30 ngày gần nhất",
      "Tuỳ chọn",
    ]);
    expect(period.value).toBe("month");
    expect(select("Cụm sân").value).toBe("2");
    expect([...select("Cụm sân").options].map((o) => o.textContent)).toEqual([
      "Tất cả cụm sân",
      "Cụm ABC",
      "Cụm Đêm Xanh (Ngừng hoạt động)",
    ]);
  });

  it("không có cụm trên trang → 'Tất cả cụm sân'; 'Tuỳ chọn' hiện hai ô ngày có label, kỳ khác ẩn", () => {
    setup(null);
    openDialog();
    expect(select("Cụm sân").value).toBe("");
    expect(screen.queryByLabelText("Từ ngày")).toBeNull();
    fireEvent.change(select("Kỳ"), { target: { value: "custom" } });
    expect(screen.getByLabelText("Từ ngày")).toBeTruthy();
    expect(screen.getByLabelText("Đến ngày")).toBeTruthy();
    fireEvent.change(select("Kỳ"), { target: { value: "last7" } });
    expect(screen.queryByLabelText("Từ ngày")).toBeNull();
  });

  it("venueChoices: cụm trên URL chưa có trong danh sách → 'Cụm #id'", () => {
    expect(venueChoices([], 9).map((c) => c.label)).toEqual(["Tất cả cụm sân", "Cụm #9"]);
  });
});

describe("TC-L28 lỗi theo ô (Tuỳ chọn)", () => {
  const fill = (from: string, to: string) => {
    fireEvent.change(select("Kỳ"), { target: { value: "custom" } });
    fireEvent.change(screen.getByLabelText("Từ ngày"), { target: { value: from } });
    fireEvent.change(screen.getByLabelText("Đến ngày"), { target: { value: to } });
    submit();
  };

  it.each([
    [
      "Đến trước Từ",
      "2026-11-10",
      "2026-11-09",
      "Đến ngày",
      "Ngày kết thúc phải từ ngày bắt đầu trở đi",
    ],
    ["93 ngày", "2026-11-23", "2027-02-23", "Đến ngày", "Chỉ xuất tối đa 92 ngày một lần"],
    ["ngày rỗng", "", "2026-11-09", "Từ ngày", "Chọn khoảng ngày cần xuất"],
    ["năm 2100", "2026-11-09", "2100-01-01", "Đến ngày", "Ngày không hợp lệ"],
  ])(
    "%s: lỗi dưới ô, aria-invalid, focus ô lỗi, không gọi fetch",
    async (_, from, to, label, text) => {
      const fetchMock = vi.fn<typeof fetch>();
      vi.stubGlobal("fetch", fetchMock);
      setup();
      openDialog();
      fill(from, to);
      const input = await screen.findByLabelText(label);
      await waitFor(() => expect(input.getAttribute("aria-invalid")).toBe("true"));
      const error = document.getElementById(input.getAttribute("aria-describedby") ?? "");
      expect(error?.textContent).toBe(text);
      await waitFor(() => expect(document.activeElement).toBe(input));
      expect(fetchMock).not.toHaveBeenCalled();
      expect(screen.getByRole("dialog", { name: "Xuất báo cáo Excel" })).toBeTruthy();
    },
  );
});

describe("TC-L30 xuất theo từng kỳ", () => {
  it.each([
    ["month", "2026-12-01", "2026-12-31"],
    ["prevMonth", "2026-11-01", "2026-11-30"],
    ["last7", "2026-11-29", "2026-12-05"],
    ["last30", "2026-11-06", "2026-12-05"],
  ])("%s → from–to đúng, venueId theo ô, không status / q / courtId", async (key, from, to) => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(xlsxResponse());
    vi.stubGlobal("fetch", fetchMock);
    setup(2);
    openDialog();
    fireEvent.change(select("Kỳ"), { target: { value: key } });
    submit();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(Object.fromEntries(requestParams(fetchMock))).toEqual({ from, to, venueId: "2" });
  });

  it("Tuỳ chọn hợp lệ gửi đúng khoảng; Tất cả cụm không có venueId", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(xlsxResponse());
    vi.stubGlobal("fetch", fetchMock);
    setup();
    openDialog();
    fireEvent.change(select("Kỳ"), { target: { value: "custom" } });
    fireEvent.change(screen.getByLabelText("Từ ngày"), { target: { value: "2026-10-01" } });
    fireEvent.change(screen.getByLabelText("Đến ngày"), { target: { value: "2026-10-31" } });
    submit();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(Object.fromEntries(requestParams(fetchMock))).toEqual({
      from: "2026-10-01",
      to: "2026-10-31",
    });
  });

  it("bấm 'Xuất' hai lần chỉ 1 request", async () => {
    const { fetchMock } = deferredFetch();
    vi.stubGlobal("fetch", fetchMock);
    setup();
    openDialog();
    submit();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    fireEvent.submit(screen.getByRole("dialog").querySelector("form") as HTMLFormElement);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("TC-L31 đang tạo / xong / lỗi", () => {
  it("đang tạo: hộp giữ mở, nút 'Đang tạo file…' khoá + aria-busy, Esc không đóng; xong: đóng, toast, focus về nút", async () => {
    const { fetchMock, calls } = deferredFetch();
    vi.stubGlobal("fetch", fetchMock);
    setup();
    openDialog();
    submit();
    const busy = await screen.findByRole("button", { name: "Đang tạo file…" });
    expect((busy as HTMLButtonElement).disabled).toBe(true);
    expect(busy.getAttribute("aria-busy")).toBe("true");
    expect((screen.getByRole("button", { name: "Huỷ" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "Đóng" })).toBeNull();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.getByRole("dialog", { name: "Xuất báo cáo Excel" })).toBeTruthy();

    await act(async () => calls[0].resolve(xlsxResponse()));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(toastSuccess).toHaveBeenCalledWith("Đã tải file Excel");
    await waitFor(() => expect(document.activeElement).toBe(trigger()));
  });

  it("lỗi: hộp vẫn mở, hiện câu lỗi + 'Thử lại'; thử lại thành công thì đóng", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(errorResponse(503, "SERVER_BUSY"))
      .mockResolvedValueOnce(xlsxResponse());
    vi.stubGlobal("fetch", fetchMock);
    setup();
    openDialog();
    submit();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Hệ thống đang bận, vui lòng thử lại");
    expect(alert.textContent).not.toMatch(/503/);
    expect(screen.getByRole("dialog", { name: "Xuất báo cáo Excel" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("TC-L32 bàn phím và nhãn", () => {
  it("focus vào ô 'Kỳ' khi mở; Esc và 'Huỷ' đóng và trả focus về nút; mọi ô có label", async () => {
    setup();
    openDialog();
    await waitFor(() => expect(document.activeElement).toBe(select("Kỳ")));
    const dialog = screen.getByRole("dialog");
    for (const label of ["Kỳ", "Cụm sân"])
      expect(within(dialog).getByLabelText(label)).toBeTruthy();

    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger()));

    openDialog();
    fireEvent.click(screen.getByRole("button", { name: "Huỷ" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger()));
  });

  it("vùng bấm ≥ 44px trên điện thoại (h-11) cho nút và ô chọn", () => {
    setup();
    expect(trigger().className).toContain("h-11");
    openDialog();
    expect(select("Kỳ").className).toContain("h-11");
    expect(screen.getByRole("button", { name: "Xuất" }).className).toContain("h-11");
  });
});

describe("TC-L33 mobile", () => {
  it("DialogContent toàn chiều ngang ở màn hình hẹp và cuộn được khi dài", () => {
    setup();
    const dialog = openDialog();
    expect(dialog.className).toContain("w-full");
    expect(dialog.className).toContain("max-w-[calc(100%-2rem)]");
    expect(dialog.className).toContain("overflow-y-auto");
    expect(dialog.className).toContain("max-h-[90dvh]");
  });
});
