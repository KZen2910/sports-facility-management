// @vitest-environment jsdom
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makeCells } from "../availability-fixtures";
import type { CellStatus, CourtCells } from "../types";
import { CourtGrid } from "./court-grid";
import { CourtTable } from "./court-table";

// realtime-slots TC-L01..L04 (giữ focus khi ô đang focus đổi trạng thái) và ô thuần `memo`: logic giữ focus ở
// cấp lưới / bảng (use-cell-focus.ts), ô không còn state riêng.

afterEach(cleanup);

const court = (override: Record<string, CellStatus> = {}): CourtCells => ({
  id: 5,
  name: "Sân 1",
  sportId: 2,
  cells: makeCells(override, 8),
});
const DATE = "2026-12-12";
const grid = (c: CourtCells) => <CourtGrid court={c} date={DATE} />;
const cellEl = (start: string) =>
  within(screen.getByRole("list", { name: "Giờ của Sân 1" }))
    .getByText(start)
    .closest("[data-key]") as HTMLElement;

describe("realtime-slots giữ focus ở lưới", () => {
  it("TC-L01: ô Trống đang focus bị đặt → span role=group tabIndex=-1 có aria-label, focus ở đó", () => {
    const { rerender } = render(grid(court()));
    const link = cellEl("07:00");
    expect(link.tagName).toBe("A");
    act(() => link.focus());
    expect(document.activeElement).toBe(link);

    rerender(grid(court({ "07:00": "BOOKED" })));
    const group = screen.getByRole("group", { name: "07:00, vừa được đặt" });
    expect(group.tagName).toBe("SPAN");
    expect(group.getAttribute("tabindex")).toBe("-1");
    expect(document.activeElement).toBe(group);
    expect(cellEl("07:00")).toBe(group);
  });

  it("TC-L01: focus chuyển bằng preventScroll", () => {
    const focus = vi.spyOn(HTMLElement.prototype, "focus");
    const { rerender } = render(grid(court()));
    act(() => cellEl("07:00").focus());
    focus.mockClear();
    rerender(grid(court({ "07:00": "BOOKED" })));
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    focus.mockRestore();
  });

  it("TC-L02: ô Đã đặt (đang giữ focus) thành Trống → focus sang link, aria-label 'vừa trống'", () => {
    const { rerender } = render(grid(court()));
    act(() => cellEl("07:00").focus());
    rerender(grid(court({ "07:00": "BOOKED" })));
    rerender(grid(court()));
    const link = screen.getByRole("link", { name: "07:00, vừa trống" });
    expect(document.activeElement).toBe(link);
  });

  it("TC-L04: hết focus (blur) thì về span thường, bỏ tabIndex / role / aria-label", async () => {
    const { rerender } = render(grid(court()));
    act(() => cellEl("07:00").focus());
    rerender(grid(court({ "07:00": "BOOKED" })));
    await act(async () => {
      (document.activeElement as HTMLElement).blur();
    });
    const span = cellEl("07:00");
    expect(span.hasAttribute("role")).toBe(false);
    expect(span.hasAttribute("tabindex")).toBe(false);
    expect(span.hasAttribute("aria-label")).toBe(false);
  });

  it("không giữ focus thì ô khác đổi trạng thái không cướp focus và không có aria-label", () => {
    const { rerender } = render(grid(court()));
    rerender(grid(court({ "07:00": "BOOKED" })));
    expect(document.activeElement).toBe(document.body);
    expect(cellEl("07:00").hasAttribute("aria-label")).toBe(false);
  });

  it("focus ở ô A, ô B đổi trạng thái: focus vẫn ở A, B không có nhãn", () => {
    const { rerender } = render(grid(court()));
    const a = cellEl("06:00");
    act(() => a.focus());
    rerender(grid(court({ "07:00": "BOOKED" })));
    expect(document.activeElement).toBe(a);
    expect(cellEl("07:00").hasAttribute("aria-label")).toBe(false);
  });

  it("bảng desktop cũng giữ focus", () => {
    vi.stubGlobal(
      "matchMedia",
      vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
    );
    const table = (c: CourtCells) => (
      <CourtTable
        courts={[c]}
        sportName={() => "Pickleball"}
        date={DATE}
        isToday={false}
        ready
        selectedId={5}
        onSelect={() => undefined}
      />
    );
    const { rerender, container } = render(table(court()));
    const find = () => container.querySelector<HTMLElement>('[data-key="5|07:00"]') as HTMLElement;
    act(() => find().focus());
    rerender(table(court({ "07:00": "BOOKED" })));
    expect(document.activeElement).toBe(find());
    expect(find().getAttribute("aria-label")).toBe("07:00, vừa được đặt");
    vi.unstubAllGlobals();
  });
});

describe("noel-nang-cao gift-grid (TC-518/520)", () => {
  it("lưới và bảng có slot gift-grid, ô mang data-slot-status chữ thường và relative", () => {
    const c = court({ "07:00": "BOOKED", "08:00": "PAST" });
    const { container } = render(grid(c));
    expect(container.querySelector('[data-season-slot="gift-grid"]')).toBeTruthy();
    const statuses = new Set(
      [...container.querySelectorAll("[data-slot-status]")].map((e) =>
        e.getAttribute("data-slot-status"),
      ),
    );
    expect(statuses.has("available")).toBe(true);
    expect(statuses.has("booked")).toBe(true);
    for (const s of statuses) expect(s).toBe(s?.toLowerCase());
    expect(cellEl("07:00").className).toContain("relative");
    cleanup();
    vi.stubGlobal(
      "matchMedia",
      vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
    );
    const table = render(
      <CourtTable
        courts={[c]}
        sportName={() => "Pickleball"}
        date={DATE}
        isToday={false}
        ready
        selectedId={5}
        onSelect={() => undefined}
      />,
    );
    expect(table.container.querySelector('[data-season-slot="gift-grid"]')).toBeTruthy();
  });
});
