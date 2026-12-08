// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConfirmBar } from "./confirm-bar";

// excel-import TC-K20 (chú thích hết hạn), K25 (chế độ demo), K13 (locked), busy.

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
const noop = () => undefined;
const confirmBtn = () => screen.getByRole("button", { name: /Xác nhận nhập/ }) as HTMLButtonElement;

describe("ConfirmBar", () => {
  it("ready: nút bật, chú thích giờ VN theo expiresAt (03:30Z = 10:30)", () => {
    render(
      <ConfirmBar
        mode="ready"
        expiresAt="2026-12-08T03:30:00.000Z"
        onConfirm={noop}
        onPickOther={noop}
      />,
    );
    expect(screen.getByText("Bản xem trước hết hạn lúc 10:30")).toBeTruthy();
    expect(confirmBtn().disabled).toBe(false);
    expect(confirmBtn().className).toContain("h-11");
  });

  it("K20: còn > 5 phút màu thường, tới mốc 5 phút đổi amber (một hẹn giờ)", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    vi.setSystemTime(new Date("2026-12-08T03:00:00.000Z"));
    render(
      <ConfirmBar
        mode="ready"
        expiresAt="2026-12-08T03:30:00.000Z"
        onConfirm={noop}
        onPickOther={noop}
      />,
    );
    const note = () => screen.getByText("Bản xem trước hết hạn lúc 10:30");
    expect(note().className).not.toContain("amber");
    act(() => void vi.advanceTimersByTime(24 * 60_000 + 59_000));
    expect(note().className).not.toContain("amber");
    act(() => void vi.advanceTimersByTime(1_000));
    expect(note().className).toContain("amber-800");
  });

  it("locked: nút disabled, chú thích mặc định hoặc câu riêng", () => {
    const { rerender } = render(<ConfirmBar mode="locked" onConfirm={noop} onPickOther={noop} />);
    expect(confirmBtn().disabled).toBe(true);
    expect(screen.getByText("Sửa lỗi trong Excel rồi chọn file khác")).toBeTruthy();
    rerender(
      <ConfirmBar
        mode="locked"
        lockedNote="File không có thay đổi nào so với dữ liệu hiện tại"
        onConfirm={noop}
        onPickOther={noop}
      />,
    );
    expect(screen.getByText("File không có thay đổi nào so với dữ liệu hiện tại")).toBeTruthy();
  });

  it("K25 demo: aria-disabled (không disabled), bấm vẫn gọi onConfirm, describedby trỏ chú thích", () => {
    const onConfirm = vi.fn();
    render(<ConfirmBar mode="demo" onConfirm={onConfirm} onPickOther={noop} />);
    expect(confirmBtn().disabled).toBe(false);
    expect(confirmBtn().getAttribute("aria-disabled")).toBe("true");
    expect(confirmBtn().className).toContain("opacity-50");
    const note = document.getElementById(confirmBtn().getAttribute("aria-describedby") ?? "");
    expect(note?.textContent).toBe("Bản demo: chỉ xem trước");
    fireEvent.click(confirmBtn());
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("busy: 'Đang nhập…', 2 nút khoá, aria-busy", () => {
    const { container } = render(<ConfirmBar mode="busy" onConfirm={noop} onPickOther={noop} />);
    expect(screen.getByText("Đang nhập…")).toBeTruthy();
    expect(confirmBtn().disabled).toBe(true);
    expect(
      (screen.getByRole("button", { name: "Chọn file khác" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(container.firstElementChild?.getAttribute("aria-busy")).toBe("true");
  });

  it("'Chọn file khác' gọi onPickOther; thanh cố định đáy ở mobile, sticky ở desktop", () => {
    const onPickOther = vi.fn();
    const { container } = render(
      <ConfirmBar mode="ready" expiresAt={null} onConfirm={noop} onPickOther={onPickOther} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Chọn file khác" }));
    expect(onPickOther).toHaveBeenCalled();
    const cls = container.firstElementChild?.className ?? "";
    expect(cls).toContain("fixed");
    expect(cls).toContain("lg:sticky");
    expect(cls).toContain("safe-area-inset-bottom");
  });
});
