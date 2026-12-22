// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { BookingSteps, type BookingStep } from "./booking-steps";

// TC-535 (noel-nang-cao AC-04.2): thuộc tính trạng thái cho dây đèn Noel; chữ, số, dấu tích, aria giữ nguyên.

afterEach(cleanup);

const states = (container: HTMLElement) =>
  [...container.querySelectorAll("li")].map((li) => li.getAttribute("data-step-state"));

describe("BookingSteps", () => {
  it.each([
    [1, ["current", "todo", "todo"]],
    [2, ["done", "current", "todo"]],
    [3, ["done", "done", "current"]],
  ] as [BookingStep, string[]][])("bước %i → data-step-state %j", (step, expected) => {
    const { container } = render(<BookingSteps current={step} />);
    expect(states(container)).toEqual(expected);
  });

  it("nav có móc booking-steps và aria-label; aria-current=step đúng một bước", () => {
    const { container } = render(<BookingSteps current={2} />);
    const nav = screen.getByRole("navigation", { name: "Tiến trình đặt sân" });
    expect(nav.getAttribute("data-season-slot")).toBe("booking-steps");
    const current = container.querySelectorAll('[aria-current="step"]');
    expect(current).toHaveLength(1);
    expect(current[0].textContent).toContain("Xác nhận");
  });

  it("số thứ tự, chữ và dấu tích không đổi; vạch nối aria-hidden; mỗi bước có đúng một vòng số", () => {
    const { container } = render(<BookingSteps current={3} />);
    const items = [...container.querySelectorAll("li")];
    expect(items.map((li) => li.textContent?.replace(/\s+/g, " ").trim())).toEqual([
      "Bước 1: Chọn giờ (đã xong)",
      "Bước 2: Xác nhận (đã xong)",
      "3Bước 3: Xong",
    ]);
    // Bước xong: dấu tích (svg aria-hidden) thay số; bước hiện tại: số 3
    expect(items[0].querySelector("[data-step-bulb] svg")?.getAttribute("aria-hidden")).toBe(
      "true",
    );
    expect(items[2].querySelector("[data-step-bulb]")?.textContent).toBe("3");
    for (const li of items) expect(li.querySelectorAll("[data-step-bulb]")).toHaveLength(1);
    const wires = container.querySelectorAll("[data-step-wire]");
    expect(wires).toHaveLength(2);
    for (const wire of wires) expect(wire.getAttribute("aria-hidden")).toBe("true");
  });

  it("TC-1694 vòng số có isolate (thân đèn lồng Tết nằm sau số, trên vạch nối); chữ, số, dấu tích giữ nguyên", () => {
    const { container } = render(<BookingSteps current={2} />);
    const bulbs = [...container.querySelectorAll("[data-step-bulb]")];
    expect(bulbs).toHaveLength(3);
    for (const bulb of bulbs) expect(bulb.className).toContain("isolate");
    for (const bulb of bulbs) expect(bulb.className).toContain("z-1");
    expect(bulbs[0].querySelector("svg")).not.toBeNull(); // dấu tích bước xong
    expect(bulbs[1].textContent).toBe("2");
    expect(bulbs[2].textContent).toBe("3");
    expect(container.textContent).toContain("Chọn giờ");
    expect(container.textContent).toContain("Xong");
  });
});
