// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makeRecurringView } from "../test-fixtures";
import { RecurringSuccess } from "./recurring-success";

// recurring TC-106 (AC-02.1, AC-02.4, design 4.2).

afterEach(cleanup);

describe("RecurringSuccess", () => {
  it("201: tiêu đề được focus, đủ thông tin, các nút", () => {
    const onBookMore = vi.fn();
    const { container } = render(
      <RecurringSuccess recurring={makeRecurringView()} already={false} onBookMore={onBookMore} />,
    );
    const heading = screen.getByRole("heading", { name: "Đặt chuỗi định kỳ thành công" });
    expect(document.activeElement).toBe(heading);
    expect(screen.getByText("Chuỗi #12")).toBeTruthy();
    expect(screen.getByText("CLB Pickleball Sao Mai")).toBeTruthy();
    expect(screen.getByText("Sân 1 · Pickleball")).toBeTruthy();
    expect(screen.getByText("Thứ Ba hằng tuần, 18:00 – 19:30")).toBeTruthy();
    expect(screen.getByText("3.600.000 ₫")).toBeTruthy();
    expect(screen.getByText("Thanh toán tại sân")).toBeTruthy();
    const rows = container.querySelectorAll("ol > li");
    expect(rows).toHaveLength(8);
    expect(rows[0].textContent).toBe("Buổi 1 · Thứ Ba 17/11/2026 · #000301");
    expect(screen.getByRole("link", { name: "Xem đơn của tôi" }).getAttribute("href")).toBe(
      "/account/bookings",
    );
    fireEvent.click(screen.getByRole("button", { name: "Đặt thêm sân" }));
    expect(onBookMore).toHaveBeenCalledTimes(1);
  });

  it("ALREADY_BOOKED: tiêu đề riêng; buổi đã huỷ lẻ có ghi chú", () => {
    const recurring = makeRecurringView(2);
    recurring.sessions[1] = { ...recurring.sessions[1], status: "CANCELLED", cancellable: false };
    const { container } = render(
      <RecurringSuccess recurring={recurring} already onBookMore={vi.fn()} />,
    );
    expect(screen.getByRole("heading", { name: "Bạn đã đặt chuỗi này rồi" })).toBeTruthy();
    expect(container.querySelectorAll("ol > li")[1].textContent).toContain("Đã huỷ");
  });
});
