// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cellAccessibleName } from "../grid";
import type { Cell } from "../types";
import { SlotCell, TableCell } from "./slot-cell";

// venue-browse TC-164 (AC-04.1): tên đọc của ô giờ = chữ hiển thị + phần sr-only, không aria-label
// (WCAG 2.5.3 Label in Name, axe label-content-name-mismatch).

afterEach(cleanup);

const available: Cell = { start: "18:00", status: "AVAILABLE" };
const props = { courtId: 5, courtName: "Sân 1", date: "2026-11-28" };
// Gộp khoảng trắng; bỏ khoảng trắng trước dấu phẩy (jsdom không biết display của sr-only)
const norm = (name: string) => name.replace(/\s+/g, " ").replace(/ ,/g, ",").trim();

describe("TC-164 ô giờ", () => {
  it("mobile: link ô Trống đọc '18:00 Trống, Sân 1', không có aria-label", () => {
    render(<SlotCell cell={available} {...props} />);
    const link = screen.getByRole("link", {
      name: (name) => norm(name) === "18:00 Trống, Sân 1",
    });
    expect(link.hasAttribute("aria-label")).toBe(false);
    expect(link.getAttribute("href")).toBe("/booking/new?courtId=5&date=2026-11-28&start=18:00");
    expect(norm(link.textContent ?? "")).toBe(cellAccessibleName("Sân 1", available, true));
  });

  it("desktop: link ô Trống đọc 'Trống, Sân 1, 18:00'", () => {
    render(<TableCell cell={available} {...props} />);
    const link = screen.getByRole("link", {
      name: (name) => norm(name) === "Trống, Sân 1, 18:00",
    });
    expect(link.hasAttribute("aria-label")).toBe(false);
  });

  it.each([
    ["BOOKED", "18:00 Đã đặt, Sân 1"],
    ["UNAVAILABLE", "18:00 Nghỉ, không nhận đặt, Sân 1"],
    ["PAST", "18:00 Đã qua, Sân 1"],
  ] as const)("ô %s không phải link, chữ đọc '%s'", (status, expected) => {
    const { container } = render(<SlotCell cell={{ start: "18:00", status }} {...props} />);
    expect(screen.queryByRole("link")).toBeNull();
    const cell = container.firstElementChild as HTMLElement;
    expect(cell.hasAttribute("aria-label")).toBe(false);
    expect(cell.querySelector('[aria-hidden="true"]:not(svg)')).toBeNull();
    expect(norm(cell.textContent ?? "")).toBe(expected);
  });
});

// realtime-slots TC-L01..L04: ô đang giữ focus đổi trạng thái thì focus ở lại đúng ô và đọc MỘT lần.
describe("realtime-slots focus của ô đổi trạng thái", () => {
  const cell = (status: Cell["status"]): Cell => ({ start: "18:00", status });

  it("TC-L01: ô Trống đang focus bị đặt → span role=group tabIndex=-1 có aria-label, focus ở đó", () => {
    const { rerender } = render(<SlotCell cell={cell("AVAILABLE")} {...props} />);
    const link = screen.getByRole("link");
    act(() => link.focus());
    expect(document.activeElement).toBe(link);

    rerender(<SlotCell cell={cell("BOOKED")} {...props} />);
    const group = screen.getByRole("group", { name: "18:00, vừa được đặt" });
    expect(group.tagName).toBe("SPAN");
    expect(group.getAttribute("tabindex")).toBe("-1");
    expect(document.activeElement).toBe(group);
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("TC-L01: focus chuyển bằng preventScroll", () => {
    const focus = vi.spyOn(HTMLElement.prototype, "focus");
    const { rerender } = render(<SlotCell cell={cell("AVAILABLE")} {...props} />);
    act(() => screen.getByRole("link").focus());
    focus.mockClear();
    rerender(<SlotCell cell={cell("BOOKED")} {...props} />);
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    focus.mockRestore();
  });

  it("TC-L02: ô Đã đặt (đang giữ focus) thành Trống → focus sang link, aria-label 'vừa trống'", () => {
    const { rerender } = render(<SlotCell cell={cell("AVAILABLE")} {...props} />);
    act(() => screen.getByRole("link").focus());
    rerender(<SlotCell cell={cell("BOOKED")} {...props} />);
    rerender(<SlotCell cell={cell("AVAILABLE")} {...props} />);
    const link = screen.getByRole("link", { name: "18:00, vừa trống" });
    expect(document.activeElement).toBe(link);
  });

  it("TC-L04: hết focus (blur) thì về span thường, bỏ tabIndex / role / aria-label", async () => {
    const { rerender, container } = render(<SlotCell cell={cell("AVAILABLE")} {...props} />);
    act(() => screen.getByRole("link").focus());
    rerender(<SlotCell cell={cell("BOOKED")} {...props} />);
    await act(async () => {
      (document.activeElement as HTMLElement).blur();
    });
    const span = container.firstElementChild as HTMLElement;
    expect(span.hasAttribute("role")).toBe(false);
    expect(span.hasAttribute("tabindex")).toBe(false);
    expect(span.hasAttribute("aria-label")).toBe(false);
  });

  it("không giữ focus thì đổi trạng thái không cướp focus và không có aria-label", () => {
    const { rerender, container } = render(<SlotCell cell={cell("AVAILABLE")} {...props} />);
    rerender(<SlotCell cell={cell("BOOKED")} {...props} />);
    expect(document.activeElement).toBe(document.body);
    expect((container.firstElementChild as HTMLElement).hasAttribute("aria-label")).toBe(false);
  });

  it("TC-J13: ô vừa đổi có thuộc tính nhấn (CSS lo hiệu ứng); trạng thái vẫn có chữ", () => {
    const { container } = render(<SlotCell cell={cell("BOOKED")} {...props} changed />);
    const el = container.firstElementChild as HTMLElement;
    expect(el.getAttribute("data-slot-changed")).toBe("true");
    expect(el.textContent).toContain("Đã đặt");
    cleanup();
    const plain = render(<SlotCell cell={cell("BOOKED")} {...props} />);
    expect(
      (plain.container.firstElementChild as HTMLElement).hasAttribute("data-slot-changed"),
    ).toBe(false);
  });
});
