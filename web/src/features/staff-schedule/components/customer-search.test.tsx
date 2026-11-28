// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { booking, court, schedule } from "../fixtures";
import { CustomerSearch } from "./customer-search";

// wave5 4.1, 4.2: ô tìm khách, danh sách kết quả, Esc / ✕ xoá, nút Check-in chỉ trong cửa sổ.

afterEach(cleanup);

const NOW = Date.parse("2026-11-19T10:45:00.000Z"); // 17:45 VN, trong cửa sổ của đơn 101
const data = schedule({
  courts: [
    court({
      bookings: [
        booking(),
        booking({
          id: 102,
          startTime: "20:00",
          endTime: "21:00",
          startAt: "2026-11-19T13:00:00.000Z",
          endAt: "2026-11-19T14:00:00.000Z",
          checkIn: { opensAt: "2026-11-19T12:30:00.000Z", closesAt: "2026-11-19T14:00:00.000Z" },
          customer: { name: "Đặng Thị Hương", phone: "0912345678", contactMasked: false },
        }),
      ],
    }),
  ],
});

function setup() {
  const onOpen = vi.fn();
  const onCheckIn = vi.fn();
  render(<CustomerSearch schedule={data} serverNow={NOW} onOpen={onOpen} onCheckIn={onCheckIn} />);
  const input = screen.getByLabelText("Tìm theo tên hoặc số điện thoại") as HTMLInputElement;
  return { input, onOpen, onCheckIn };
}

describe("CustomerSearch", () => {
  it("chưa gõ: không có danh sách", () => {
    setup();
    expect(screen.queryByTestId("customer-hits")).toBeNull();
  });

  it("gõ tên không dấu → danh sách đơn khớp", () => {
    const { input } = setup();
    fireEvent.change(input, { target: { value: "dang thi huong" } });
    const items = screen.getByTestId("customer-hits").querySelectorAll("li");
    expect(items).toHaveLength(1);
    expect(items[0].textContent).toContain("Đặng Thị Hương");
    expect(screen.getByText("1 đơn khớp hôm nay")).toBeTruthy();
  });

  it("gõ số điện thoại có dấu chấm", () => {
    const { input } = setup();
    fireEvent.change(input, { target: { value: "0901.234" } });
    expect(screen.getByTestId("customer-hits").textContent).toContain("Nguyễn Văn An");
  });

  it("không khớp → câu báo có chữ đã gõ", () => {
    const { input } = setup();
    fireEvent.change(input, { target: { value: "zzz" } });
    expect(screen.getByText('Không có khách nào khớp "zzz" hôm nay')).toBeTruthy();
    expect(screen.queryByTestId("customer-hits")).toBeNull();
  });

  it("Esc xoá ô tìm; nút ✕ có aria-label cũng xoá", () => {
    const { input } = setup();
    fireEvent.change(input, { target: { value: "an" } });
    fireEvent.keyDown(input, { key: "Escape" });
    expect(input.value).toBe("");
    fireEvent.change(input, { target: { value: "an" } });
    fireEvent.click(screen.getByRole("button", { name: "Xoá ô tìm" }));
    expect(input.value).toBe("");
    expect(screen.queryByRole("button", { name: "Xoá ô tìm" })).toBeNull();
  });

  it("nút Check-in chỉ hiện ở đơn trong cửa sổ check-in và gọi onCheckIn", () => {
    const { input, onCheckIn, onOpen } = setup();
    fireEvent.change(input, { target: { value: "09" } }); // < 3 chữ số: không tìm theo SĐT
    expect(screen.queryByTestId("customer-hits")).toBeNull();
    fireEvent.change(input, { target: { value: "090" } });
    const buttons = screen.getAllByRole("button", { name: /^Check-in/ });
    expect(buttons).toHaveLength(1);
    expect(buttons[0].className).toContain("h-12");
    fireEvent.click(buttons[0]);
    expect(onCheckIn).toHaveBeenCalledWith(101);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("đơn chưa tới giờ check-in không có nút Check-in; bấm dòng mở chi tiết", () => {
    const { input, onOpen } = setup();
    fireEvent.change(input, { target: { value: "huong" } });
    expect(screen.queryByRole("button", { name: /^Check-in/ })).toBeNull();
    fireEvent.click(document.querySelector('[data-booking-id="102"]')!);
    expect(onOpen).toHaveBeenCalledWith(102);
  });
});
