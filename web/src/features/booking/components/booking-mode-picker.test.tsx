// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BookingModePicker } from "./booking-mode-picker";
import { WeeksPicker } from "./weeks-picker";

// recurring BR-15, AC-01.4 (design 4.2): radio có nhãn, ô số tuần chỉ có 2–12.

afterEach(cleanup);

describe("BookingModePicker", () => {
  it("nhóm Kiểu đặt, 2 radio có nhãn; đổi lựa chọn gọi onChange", () => {
    const onChange = vi.fn();
    render(<BookingModePicker value="once" onChange={onChange} />);
    expect(screen.getByRole("radiogroup", { name: "Kiểu đặt" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Một lần" })).toHaveProperty("checked", true);
    fireEvent.click(screen.getByRole("radio", { name: "Định kỳ hằng tuần" }));
    expect(onChange).toHaveBeenCalledWith("recurring");
  });
});

describe("WeeksPicker", () => {
  it("nhãn Số tuần, 11 lựa chọn từ 2 đến 12; đổi trả về số", () => {
    const onChange = vi.fn();
    render(<WeeksPicker weeks={4} summary="Tóm tắt" onChange={onChange} />);
    const select = screen.getByLabelText<HTMLSelectElement>("Số tuần");
    expect(select.value).toBe("4");
    const values = Array.from(select.options).map((o) => o.value);
    expect(values[0]).toBe("2");
    expect(values[values.length - 1]).toBe("12");
    expect(values).toHaveLength(11);
    fireEvent.change(select, { target: { value: "8" } });
    expect(onChange).toHaveBeenCalledWith(8);
    expect(screen.getByText("Tóm tắt")).toBeTruthy();
  });
});
