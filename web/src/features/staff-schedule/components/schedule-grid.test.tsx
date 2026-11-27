// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { booking, court, schedule } from "../fixtures";
import { bookingAriaLabel, checkInState } from "../schedule";
import type { StaffSchedule } from "../types";
import { ScheduleGrid } from "./schedule-grid";

// staff-schedule TC-088 (AC-01.1, AC-01.3, BR-10, BR-13, Q9, Q-QA-03): lưới, khối đơn, vạch giờ.

afterEach(cleanup);

const vn = (hhmm: string) => Date.parse(`2026-11-19T${hhmm}:00.000+07:00`);

const extended = (): StaffSchedule =>
  schedule({
    venue: { ...schedule().venue, openTime: "06:00", closeTime: "22:00" },
    gridStart: "05:00",
    gridEnd: "23:30",
    courts: [
      court({
        bookings: [
          booking(),
          booking({ id: 102, startTime: "05:00", endTime: "06:00", status: "CHECKED_IN" }),
        ],
      }),
      court({
        id: 6,
        name: "Sân 2",
        bookings: [
          booking({
            id: 103,
            startTime: "22:00",
            endTime: "23:30",
            recurring: { index: 3, weeks: 8 },
          }),
        ],
      }),
      court({
        id: 7,
        name: "Sân 3",
        isActive: false,
        bookings: [booking({ id: 104, status: "PENDING" })],
      }),
    ],
  });

const nameOf = (el: HTMLElement) => el.textContent?.replace(/\s+/g, " ").trim() ?? "";

describe("TC-088 ScheduleGrid", () => {
  it("khối đơn: nút có tên đọc được đúng TC-083, đúng grid-row, nhãn chữ + icon", () => {
    const onOpen = vi.fn();
    render(<ScheduleGrid schedule={extended()} serverNow={vn("17:45")} onOpen={onOpen} />);
    const s = extended();
    for (const c of s.courts) {
      for (const b of c.bookings) {
        const expected = bookingAriaLabel(c.name, b, checkInState(b, vn("17:45")) === "OPEN");
        // Tên tính từ nội dung (sr-only + chữ hiện): bỏ khoảng trắng trước dấu phẩy, không phân biệt hoa
        const button = screen.getByRole("button", {
          name: (name) => name.replace(/\s+,/g, ",").toLowerCase() === expected.toLowerCase(),
        });
        expect(button.dataset.bookingId).toBe(String(b.id));
      }
    }
    const b101 = document.querySelector<HTMLElement>('[data-booking-id="101"]')!;
    // lưới từ 05:00: 18:00 → dòng 27, 90 phút → span 3
    expect(b101.style.gridRow).toBe("27 / span 3");
    expect(nameOf(b101)).toContain("Đã xác nhận");
    expect(b101.querySelector("svg")).not.toBeNull();
    expect(nameOf(document.querySelector('[data-booking-id="103"]')!)).toContain("Định kỳ 3/8");
    expect(nameOf(document.querySelector('[data-booking-id="102"]')!)).toContain("Đã nhận sân");
    fireEvent.click(b101);
    expect(onOpen).toHaveBeenCalledWith(101);
  });

  it("wave5 4.2: đơn trong cửa sổ check-in có dấu chữ 'Đến giờ check-in'; ngoài cửa sổ thì không", () => {
    const { rerender } = render(
      <ScheduleGrid schedule={extended()} serverNow={vn("17:45")} onOpen={() => {}} />,
    );
    const b101 = document.querySelector<HTMLElement>('[data-booking-id="101"]')!;
    expect(b101.textContent).toContain("Đến giờ check-in");
    rerender(<ScheduleGrid schedule={extended()} serverNow={vn("10:00")} onOpen={() => {}} />);
    expect(screen.queryByTestId("check-in-ready")).toBeNull();
  });

  it("mỗi cột là section có h2 tên sân; sân ngừng có nhãn; chỉ khối đơn là phần tử bấm được", () => {
    const { container } = render(
      <ScheduleGrid schedule={extended()} serverNow={vn("17:45")} onOpen={() => {}} />,
    );
    const sections = container.querySelectorAll("section");
    expect(sections).toHaveLength(3);
    // section không đặt tên → không thành landmark region (review Gợi ý 2)
    sections.forEach((section) => expect(section.hasAttribute("aria-labelledby")).toBe(false));
    expect(within(sections[0]).getByRole("heading", { level: 2 }).textContent).toBe("Sân 1");
    expect(within(sections[2]).getByText("Ngừng hoạt động")).toBeTruthy();
    expect(within(sections[0]).queryByText("Ngừng hoạt động")).toBeNull();
    expect(container.querySelectorAll("button, a, [tabindex]")).toHaveLength(4);
  });

  it("ô ngoài giờ mở cửa tô xám + chú thích (lưới mở rộng 05:00–23:30, mở 06:00–22:00)", () => {
    const { container } = render(
      <ScheduleGrid schedule={extended()} serverNow={vn("17:45")} onOpen={() => {}} />,
    );
    // mỗi cột: 05:00, 05:30 + 22:00, 22:30, 23:00 = 5 ô
    expect(container.querySelectorAll("section [data-outside]")).toHaveLength(15);
    // ô aria-hidden không mang title (review Gợi ý 3): chú thích chỉ ở dưới lưới
    expect(container.querySelectorAll("section [data-outside][title]")).toHaveLength(0);
    expect(screen.getByText("Ngoài giờ mở cửa")).toBeTruthy();
    const normal = render(
      <ScheduleGrid schedule={schedule()} serverNow={vn("17:45")} onOpen={() => {}} />,
    );
    expect(normal.container.querySelectorAll("[data-outside]")).toHaveLength(0);
  });

  it("vạch giờ hiện tại theo serverNow (không theo Date.now()), aria-hidden", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(vn("17:45") + 2 * 3_600_000);
    render(<ScheduleGrid schedule={extended()} serverNow={vn("17:45")} onOpen={() => {}} />);
    const line = screen.getByTestId("now-line");
    expect(line.getAttribute("aria-hidden")).toBe("true");
    expect(line.dataset.minutes).toBe(String(17 * 60 + 45 - 5 * 60));
    expect(screen.getByTestId("schedule-scroller").dataset.autoScroll).toBe("765");
    vi.useRealTimers();
  });

  it.each([
    ["05:30", "start"],
    ["23:15", "end"],
  ])("giờ %s ngoài lưới 06:00–22:00: không vạch, cuộn tới %s (Q-QA-03)", (time, target) => {
    const s = schedule({
      gridStart: "06:00",
      gridEnd: "22:00",
      venue: { ...schedule().venue, closeTime: "22:00" },
    });
    render(<ScheduleGrid schedule={s} serverNow={vn(time)} onOpen={() => {}} />);
    expect(screen.queryByTestId("now-line")).toBeNull();
    expect(screen.getByTestId("schedule-scroller").dataset.autoScroll).toBe(target);
  });
});
