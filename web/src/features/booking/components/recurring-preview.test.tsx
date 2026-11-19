// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, NETWORK_ERROR } from "@/lib/api";
import type { PriceState } from "../price-state";
import { makePreview } from "../test-fixtures";
import type { RecurringPreview as Preview } from "../types";
import { RecurringPreview } from "./recurring-preview";

// recurring TC-104 (bắt buộc, AC-01.3, AC-01.5, design 4.2): 4 trạng thái của thẻ "Các buổi".

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const NBSP = String.fromCharCode(0xa0);

const show = (state: PriceState<Preview>, weeks = 8, oldTotal: string | null = null) =>
  render(<RecurringPreview state={state} weeks={weeks} oldTotal={oldTotal} />);

afterEach(cleanup);

describe("RecurringPreview", () => {
  it("chưa chọn giờ", () => {
    show({ kind: "no-start" });
    expect(screen.getByText("Chọn giờ bắt đầu để xem các buổi")).toBeTruthy();
  });

  it("đang tải: skeleton đúng số tuần", () => {
    show({ kind: "loading" }, 6);
    expect(screen.getByRole("status", { name: "Đang tải các buổi" })).toBeTruthy();
    expect(screen.getAllByTestId("session-skeleton")).toHaveLength(6);
  });

  it("lỗi mạng: câu chung + Thử lại gọi onRetry", () => {
    const onRetry = vi.fn();
    show({ kind: "error", error: new ApiError(0, NETWORK_ERROR, "x"), onRetry });
    expect(screen.getByText("Không lấy được thông tin các buổi")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("lỗi nghiệp vụ: câu theo mã, không có Thử lại", () => {
    show({ kind: "error", error: new ApiError(422, "PAST_TIME", "x"), onRetry: vi.fn() });
    expect(screen.getByText("Không thể đặt khung giờ đã qua")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Thử lại" })).toBeNull();
  });

  it("8 buổi trống: danh sách, tình trạng, tổng, ghi chú thanh toán", () => {
    const { container } = show({ kind: "ready", quote: makePreview(), stale: false });
    expect(container.querySelectorAll("ol > li")).toHaveLength(8);
    const row = container.querySelectorAll("ol > li")[3];
    expect(row.textContent).toContain(
      `Buổi 4 · Thứ Ba 08/12/2026 · 18:00 – 19:30 · 450.000${NBSP}₫`,
    );
    expect(row.textContent).toContain("Trống");
    expect(screen.getByText("Tổng 8 buổi")).toBeTruthy();
    expect(screen.getByText("3.600.000 ₫")).toBeTruthy();
    expect(screen.getByText("Thanh toán tại sân, theo từng buổi")).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("có buổi trùng: chữ + icon từng buổi, cảnh báo liệt kê ngày", () => {
    const quote = makePreview(8, { 4: "BOOKED", 6: "MINE" });
    const { container } = show({ kind: "ready", quote, stale: false });
    const rows = container.querySelectorAll("ol > li");
    expect(rows[3].textContent).toContain("Đã có người đặt");
    expect(rows[3].querySelector("svg")).not.toBeNull();
    expect(rows[5].textContent).toContain("Bạn đã có đơn giờ này");
    expect(rows[5].querySelector("svg")).not.toBeNull();
    expect(screen.getByRole("status").textContent).toBe(
      "2 buổi bị trùng: Thứ Ba 08/12/2026, Thứ Ba 22/12/2026. Hãy đổi giờ, sân, ngày bắt đầu hoặc số tuần",
    );
  });

  it("giá đổi: nhãn Giá mới, tổng cũ gạch ngang", () => {
    const { container } = show({ kind: "ready", quote: makePreview(), stale: false }, 8, "3000000");
    expect(screen.getByText("Giá mới")).toBeTruthy();
    expect(container.querySelector("s")?.textContent).toContain("3.000.000");
  });
});
