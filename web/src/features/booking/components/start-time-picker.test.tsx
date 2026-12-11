// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { makeCells } from "@/features/browse/availability-fixtures";
import { startOptions } from "../options";
import { StartTimePicker } from "./start-time-picker";

// realtime-slots TC-L05: chọn giờ bắt đầu giữ thẻ `button`, nên ô đang focus đổi trạng thái không mất focus.

afterEach(cleanup);

describe("realtime-slots StartTimePicker", () => {
  it("TC-L05: ô đang focus bị đặt (lưới đổi) vẫn là cùng một button, focus không mất", () => {
    const free = startOptions(makeCells());
    const { rerender } = render(
      <StartTimePicker options={free} selection={null} onSelect={() => undefined} />,
    );
    const radio = () => screen.getAllByRole("radio").find((r) => r.textContent?.includes("19:00"))!;
    const before = radio();
    act(() => before.focus());
    expect(document.activeElement).toBe(before);

    const booked = startOptions(makeCells({ "19:00": "BOOKED", "19:30": "BOOKED" }));
    rerender(<StartTimePicker options={booked} selection={null} onSelect={() => undefined} />);
    const after = radio();
    expect(after).toBe(before); // cùng phần tử DOM
    expect(after.tagName).toBe("BUTTON");
    expect(after.getAttribute("aria-disabled")).toBe("true");
    expect(document.activeElement).toBe(after);
  });
});

describe("noel-nang-cao gift-grid (TC-519)", () => {
  it("radiogroup có slot gift-grid; mỗi nút có data-slot-view", () => {
    const { container } = render(
      <StartTimePicker
        options={startOptions(makeCells({ "19:00": "BOOKED" }))}
        selection={null}
        onSelect={() => undefined}
      />,
    );
    expect(
      container.querySelector('[role="radiogroup"][data-season-slot="gift-grid"]'),
    ).toBeTruthy();
    const views = new Set(
      screen.getAllByRole("radio").map((r) => r.getAttribute("data-slot-view")),
    );
    expect(views.has("available")).toBe(true);
    expect([...views].every(Boolean)).toBe(true);
  });
});
