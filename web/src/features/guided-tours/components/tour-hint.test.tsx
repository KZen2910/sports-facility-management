// @vitest-environment jsdom
import { StrictMode } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readOwner } from "../progress";
import { getTourState, resetTourState } from "../tour-store";
import TourHint from "./tour-hint";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));

const OWNER = "u:2";
beforeEach(() => {
  localStorage.clear();
  resetTourState();
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const show = (role: "CUSTOMER" | "STAFF" | "ADMIN" = "CUSTOMER") => {
  const onClose = vi.fn();
  const announce = vi.fn();
  render(<TourHint owner={OWNER} role={role} onClose={onClose} announce={announce} />);
  return { onClose, announce };
};

describe("TourHint (AC-02.1..02.4)", () => {
  it("không lấy focus, không mở khung chat; vùng live nhận chữ đúng một lần; đếm 1 lần gợi ý", () => {
    const before = document.activeElement;
    const { announce } = show();
    expect(document.activeElement).toBe(before);
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith("Lần đầu dùng? Rái Cá chỉ bạn trong 1 phút nhé");
    expect(readOwner(OWNER).hints).toBe(1);
    expect(screen.getByText("Lần đầu dùng? Rái Cá chỉ bạn trong 1 phút nhé")).toBeTruthy();
    expect(getTourState().chatOpen).toBe(false);
  });

  it("3 nút: Xem ngay, Để sau, Không hiện lại", () => {
    show();
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual([
      "Xem ngay",
      "Để sau",
      "Không hiện lại",
    ]);
  });

  it.each([
    ["CUSTOMER", "book-once"],
    ["STAFF", "staff-checkin"],
    ["ADMIN", "admin-pricing"],
  ] as const)("AC-02.2: 'Xem ngay' chạy bài chính của %s (%s)", (role, tourId) => {
    const { onClose } = show(role);
    fireEvent.click(screen.getByRole("button", { name: "Xem ngay" }));
    expect(getTourState().run?.tourId).toBe(tourId);
    expect(onClose).toHaveBeenCalled();
  });

  it("'Để sau' chỉ ẩn, không tắt gợi ý", () => {
    const { onClose } = show();
    fireEvent.click(screen.getByRole("button", { name: "Để sau" }));
    expect(onClose).toHaveBeenCalled();
    expect(readOwner(OWNER).noHint).toBe(false);
    expect(getTourState().run).toBeNull();
  });

  it("'Không hiện lại' đặt noHint", () => {
    const { onClose } = show();
    fireEvent.click(screen.getByRole("button", { name: "Không hiện lại" }));
    expect(readOwner(OWNER).noHint).toBe(true);
    expect(onClose).toHaveBeenCalled();
  });

  it("Esc (không có hộp thoại) và bấm ra ngoài = Để sau", () => {
    const first = show();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(first.onClose).toHaveBeenCalledTimes(1);
    cleanup();
    const second = show();
    act(() => {
      document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    });
    expect(second.onClose).toHaveBeenCalledTimes(1);
  });

  it("Esc khi có hộp thoại đang mở: không ẩn gợi ý", () => {
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("data-state", "open");
    document.body.appendChild(dialog);
    const { onClose } = show();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
    dialog.remove();
  });

  it("gỡ gợi ý thì xoá chữ trong vùng live", () => {
    const { announce } = show();
    cleanup();
    expect(announce).toHaveBeenLastCalledWith("");
  });

  it("StrictMode chạy effect hai lần vẫn chỉ đếm 1 lần gợi ý", () => {
    render(
      <StrictMode>
        <TourHint owner={OWNER} role="CUSTOMER" onClose={vi.fn()} announce={vi.fn()} />
      </StrictMode>,
    );
    expect(readOwner(OWNER).hints).toBe(1);
  });
});
