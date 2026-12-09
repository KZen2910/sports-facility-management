// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { formatPricePerHour, formatVnd } from "@/lib/format";
import { PreviewCourtCard } from "./preview-court-card";
import { PreviewSummary } from "./preview-summary";
import { COURT_1, COURT_2, COURT_3, PREVIEW_OK } from "../test-support";

// excel-import TC-K17, K18.

const usePricing = vi.fn();
vi.mock("@/features/pricing/api", () => ({ usePricing: (id: unknown) => usePricing(id) }));

const BEFORE = {
  isError: false,
  isSuccess: true,
  refetch: vi.fn(),
  data: {
    days: [1, 2, 3, 4, 5, 6, 0].map((dayOfWeek) => ({
      dayOfWeek,
      gaps: [],
      rules: [
        {
          id: 1,
          startTime: "06:00",
          endTime: "12:00",
          pricePerHour: "150000",
          outsideOpeningHours: false,
        },
        {
          id: 2,
          startTime: "12:00",
          endTime: "17:00",
          pricePerHour: "180000",
          outsideOpeningHours: false,
        },
        {
          id: 3,
          startTime: "17:00",
          endTime: "23:00",
          pricePerHour: "250000",
          outsideOpeningHours: false,
        },
      ],
    })),
  },
};

beforeEach(() => usePricing.mockReturnValue({ ...BEFORE, data: undefined, isSuccess: false }));
afterEach(cleanup);

describe("TC-K17 tóm tắt", () => {
  it("câu, 3 ô số, dòng cảnh báo", () => {
    render(<PreviewSummary summary={PREVIEW_OK.summary} />);
    expect(
      screen.getByText(
        "Thêm 1 sân con · Thay bảng giá của 2 sân con (28 khung giá) · 1 sân con giữ nguyên",
      ),
    ).toBeTruthy();
    expect(screen.getAllByRole("definition").map((d) => d.textContent)).toEqual(["1", "2", "28"]);
    expect(screen.getByText("2 cảnh báo · vẫn xác nhận được")).toBeTruthy();
  });
  it("không cảnh báo thì không có dòng đó", () => {
    render(<PreviewSummary summary={{ ...PREVIEW_OK.summary, warningCount: 0 }} />);
    expect(screen.queryByText(/cảnh báo/)).toBeNull();
  });
});

describe("TC-K18 thẻ sân", () => {
  it("Sân 1 (Thay): badge, meta, cảnh báo, mở 7 ngày, cột Trước / Sau", () => {
    render(
      <PreviewCourtCard court={COURT_1} warnings={[PREVIEW_OK.warnings[0]]} currentCourtId={11} />,
    );
    expect(screen.getByText("Thay bảng giá")).toBeTruthy();
    expect(screen.getByText("Pickleball · thay 21 khung bằng 14 khung")).toBeTruthy();
    expect(screen.getByText("Sân 1 có 5 đơn sắp tới, giữ nguyên giá đã đặt")).toBeTruthy();
    const toggle = screen.getByRole("button", { name: "Xem 7 ngày" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(usePricing).toHaveBeenLastCalledWith(undefined);
    usePricing.mockReturnValue(BEFORE);
    fireEvent.click(toggle);
    expect(usePricing).toHaveBeenLastCalledWith(11);
    expect(screen.getByRole("button", { name: "Thu gọn" }).getAttribute("aria-expanded")).toBe(
      "true",
    );
    const days = screen.getAllByRole("button", { name: /^Thứ 2|^Thứ 3|^Chủ nhật/ });
    expect(days[0].textContent).toContain("Trước 3 khung · Sau 2 khung");
    fireEvent.click(days[0]);
    expect(screen.getByText("Trước (đang dùng)")).toBeTruthy();
    expect(screen.getByText("Sau (theo file)")).toBeTruthy();
    expect(screen.getAllByText("17:00 – 24:00").length).toBe(1); // "24:00" giữ nguyên
    expect(document.body.textContent).toContain(formatPricePerHour(200000));
  });

  it("Sân 3 (Mới): chỉ cột Sau, khoảng thiếu giá hiện 'Chưa có giá'", () => {
    render(<PreviewCourtCard court={COURT_3} warnings={[PREVIEW_OK.warnings[1]]} />);
    expect(screen.getByText("Mới")).toBeTruthy();
    expect(screen.getByText("Pickleball · mới, 14 khung")).toBeTruthy();
    expect(screen.getByText("Sân 3 – Chủ nhật: Chưa có giá 21:00 – 23:00")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Xem 7 ngày" }));
    const sunday = screen.getByRole("button", { name: /^Chủ nhật/ });
    expect(sunday.textContent).toContain(`2 khung · ${formatVnd(200000)} – ${formatVnd(300000)}`);
    fireEvent.click(sunday);
    expect(screen.queryByText("Trước (đang dùng)")).toBeNull();
    expect(screen.getByText("Chưa có giá")).toBeTruthy();
    expect(screen.getByText("21:00 – 23:00")).toBeTruthy();
  });

  it("Sân 2 (Không đổi) không mở được", () => {
    render(<PreviewCourtCard court={COURT_2} warnings={[]} />);
    expect(screen.getByText("Không đổi")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Xem 7 ngày" })).toBeNull();
    expect(
      screen.getByText("Pickleball · không có dòng trong sheet Bảng giá, giữ nguyên bảng giá"),
    ).toBeTruthy();
  });

  it("bảng giá hiện tại tải lỗi → báo và có Thử lại", () => {
    const refetch = vi.fn();
    usePricing.mockReturnValue({ isError: true, isSuccess: false, refetch, data: undefined });
    render(<PreviewCourtCard court={COURT_1} warnings={[]} currentCourtId={11} />);
    fireEvent.click(screen.getByRole("button", { name: "Xem 7 ngày" }));
    fireEvent.click(screen.getAllByRole("button", { name: /^Thứ 2/ })[0]);
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(refetch).toHaveBeenCalled();
  });
});
