// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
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

// realtime-slots TC-J13: ô vừa đổi có thuộc tính nhấn. (TC-L01..L04, giữ focus, nằm ở court-grid.test.tsx:
// logic giữ focus đã gom lên cấp lưới / bảng, ô là component thuần.)
describe("realtime-slots ô thuần", () => {
  const cell = (status: Cell["status"]): Cell => ({ start: "18:00", status });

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
