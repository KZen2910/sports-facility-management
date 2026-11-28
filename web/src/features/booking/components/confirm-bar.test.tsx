// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CreateBookingBody, CreateRecurringBody } from "../types";
import { ConfirmButton, MobileConfirmBar, useSubmitGuard } from "./confirm-bar";

// booking TC-125 (bắt buộc, AC-03.3, BR-12): bấm 2 lần liên tiếp chỉ gửi 1 request; khi đang gửi
// nút khoá, aria-busy, chữ "Đang đặt sân…"; chưa có báo giá → nút khoá, không gửi.

const BODY: CreateBookingBody = {
  courtId: 5,
  startAt: "2026-11-13T11:00:00.000Z",
  endAt: "2026-11-13T12:00:00.000Z",
  expectedPrice: "300000",
};

/** Ghép như trang: cổng gửi chung + nút; `pending` giữ false để mô phỏng lúc isPending chưa kịp đổi. */
function Harness({
  mutate,
  request = BODY,
  pending = false,
}: {
  mutate: (body: CreateBookingBody) => boolean;
  request?: CreateBookingBody | null;
  pending?: boolean;
}) {
  const submit = useSubmitGuard(pending, mutate);
  return <ConfirmButton request={request} pending={pending} onConfirm={submit} />;
}

afterEach(cleanup);

describe("ConfirmButton + useSubmitGuard", () => {
  it("click 2 lần liên tiếp đồng bộ → mutate đúng 1 lần, có expectedPrice", () => {
    const mutate = vi.fn(() => true);
    render(<Harness mutate={mutate} />);
    const button = screen.getByRole("button", { name: "Xác nhận đặt sân" });
    act(() => {
      fireEvent.click(button);
      fireEvent.click(button);
    });
    fireEvent.click(button);
    expect(mutate).toHaveBeenCalledTimes(1);
    expect(mutate).toHaveBeenCalledWith(expect.objectContaining({ expectedPrice: "300000" }));
  });

  it("đang gửi: disabled, aria-busy, chữ Đang đặt sân…, không gọi thêm", () => {
    const mutate = vi.fn(() => true);
    render(<Harness mutate={mutate} pending />);
    const button = screen.getByRole("button");
    expect(button).toHaveProperty("disabled", true);
    expect(button.getAttribute("aria-busy")).toBe("true");
    expect(button.textContent).toBe("Đang đặt sân…");
    fireEvent.click(button);
    fireEvent.keyDown(button, { key: "Enter" });
    fireEvent.keyDown(button, { key: " " });
    expect(mutate).not.toHaveBeenCalled();
  });

  it("chưa có báo giá / chưa chọn giờ (request null) → nút khoá, không gửi", () => {
    const mutate = vi.fn(() => true);
    render(<Harness mutate={mutate} request={null} />);
    const button = screen.getByRole("button", { name: "Xác nhận đặt sân" });
    expect(button).toHaveProperty("disabled", true);
    fireEvent.click(button);
    expect(mutate).not.toHaveBeenCalled();
  });

  it("request kết thúc (pending true → false) mở lại cổng cho lần gửi sau", () => {
    const mutate = vi.fn(() => true);
    const { rerender } = render(<Harness mutate={mutate} />);
    fireEvent.click(screen.getByRole("button"));
    rerender(<Harness mutate={mutate} pending />);
    rerender(<Harness mutate={mutate} pending={false} />);
    fireEvent.click(screen.getByRole("button"));
    expect(mutate).toHaveBeenCalledTimes(2);
  });

  it("onSubmit không gửi request (trả false, ví dụ schema lỗi qua nửa đêm) → lần bấm sau vẫn gọi được", () => {
    const mutate = vi.fn().mockReturnValueOnce(false).mockReturnValue(true);
    render(<Harness mutate={mutate} />);
    const button = screen.getByRole("button", { name: "Xác nhận đặt sân" });
    fireEvent.click(button);
    // pending không đổi (không có request) nhưng cổng đã mở lại
    fireEvent.click(button);
    expect(mutate).toHaveBeenCalledTimes(2);
    // lần 2 đã gửi thật → cổng khoá tới khi request kết thúc
    fireEvent.click(button);
    expect(mutate).toHaveBeenCalledTimes(2);
  });

  it("chữ nút theo tình huống", () => {
    const onConfirm = vi.fn();
    const { rerender } = render(
      <ConfirmButton request={BODY} pending={false} mode="price-changed" onConfirm={onConfirm} />,
    );
    expect(screen.getByRole("button").textContent).toBe("Xác nhận với giá mới");
    rerender(<ConfirmButton request={BODY} pending={false} mode="retry" onConfirm={onConfirm} />);
    expect(screen.getByRole("button").textContent).toBe("Thử lại");
    rerender(<ConfirmButton request={BODY} pending={false} locked onConfirm={onConfirm} />);
    expect(screen.getByRole("button")).toHaveProperty("disabled", true);
  });
});

// recurring TC-105 (bắt buộc, AC-02.4, design 4.2)
const button0 = (container: HTMLElement) => container.querySelector("button") as HTMLElement;

describe("chế độ định kỳ", () => {
  const SERIES: CreateRecurringBody = {
    courtId: 5,
    startAt: "2026-11-17T11:00:00.000Z",
    endAt: "2026-11-17T12:30:00.000Z",
    weeks: 8,
    expectedTotal: "3600000",
  };

  function SeriesHarness({
    mutate,
    request = SERIES,
    pending = false,
  }: {
    mutate: (body: CreateRecurringBody) => boolean;
    request?: CreateRecurringBody | null;
    pending?: boolean;
  }) {
    const submit = useSubmitGuard(pending, mutate);
    return (
      <MobileConfirmBar
        request={request}
        pending={pending}
        label="Xác nhận đặt 8 buổi"
        pendingLabel="Đang đặt…"
        onConfirm={submit}
        summary="Sân 1 · từ T3 17/11 · 18:00–19:30"
        totalPrice="3600000"
        caption="8 buổi"
      />
    );
  }

  it("hợp lệ: chữ nút + tổng; click và Enter 2 lần → gửi đúng 1 lần đúng body", () => {
    const mutate = vi.fn(() => true);
    const { container } = render(<SeriesHarness mutate={mutate} />);
    expect(container.textContent).toContain("Tổng · 8 buổi");
    // Dòng tóm tắt nằm phía trên tổng tiền + nút (đợt 3, mục 6)
    const summary = screen.getByTestId("bar-summary");
    expect(summary.textContent).toBe("Sân 1 · từ T3 17/11 · 18:00–19:30");
    expect(
      summary.compareDocumentPosition(button0(container)) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(container.textContent).toContain("3.600.000");
    const button = screen.getByRole("button", { name: "Xác nhận đặt 8 buổi" });
    act(() => {
      fireEvent.click(button);
      fireEvent.click(button);
    });
    fireEvent.keyDown(button, { key: "Enter" });
    expect(mutate).toHaveBeenCalledTimes(1);
    expect(mutate).toHaveBeenCalledWith(SERIES);
  });

  it("chưa có xem trước hợp lệ / có buổi trùng (request null) → khoá", () => {
    const mutate = vi.fn(() => true);
    render(<SeriesHarness mutate={mutate} request={null} />);
    const button = screen.getByRole("button", { name: "Xác nhận đặt 8 buổi" });
    expect(button).toHaveProperty("disabled", true);
    fireEvent.click(button);
    expect(mutate).not.toHaveBeenCalled();
  });

  it("đang gửi: Đang đặt…, khoá", () => {
    render(<SeriesHarness mutate={vi.fn(() => true)} pending />);
    const button = screen.getByRole("button", { name: "Đang đặt…" });
    expect(button).toHaveProperty("disabled", true);
    expect(button.getAttribute("aria-busy")).toBe("true");
  });

  it("giá đổi: chữ nút ưu tiên Xác nhận với giá mới", () => {
    render(
      <ConfirmButton
        request={SERIES}
        pending={false}
        mode="price-changed"
        label="Xác nhận đặt 8 buổi"
        onConfirm={vi.fn()}
      />,
    );
    expect(screen.getByRole("button").textContent).toBe("Xác nhận với giá mới");
  });
});

describe("thanh đáy: dòng tóm tắt", () => {
  it("chưa chọn giờ → nhắc chọn giờ, nút khoá", () => {
    render(
      <MobileConfirmBar<CreateBookingBody>
        request={null}
        pending={false}
        onConfirm={vi.fn()}
        summary={null}
        totalPrice={null}
        caption={null}
      />,
    );
    expect(screen.getByTestId("bar-summary").textContent).toBe("Chưa chọn giờ bắt đầu");
    expect(screen.getByRole("button")).toHaveProperty("disabled", true);
  });
});

describe("thanh đáy báo chiều cao cho nút nổi Rái Cá (chat-widget TC-009)", () => {
  it("đặt --sfc-bottom-bar lên <html> khi có thanh, xoá khi gỡ", () => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        disconnect() {}
      },
    );
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
      height: 100,
    } as DOMRect);
    const { unmount } = render(
      <MobileConfirmBar<CreateBookingBody>
        request={null}
        pending={false}
        onConfirm={vi.fn()}
        summary={null}
        totalPrice={null}
        caption={null}
      />,
    );
    expect(document.documentElement.style.getPropertyValue("--sfc-bottom-bar")).toBe("100px");
    unmount();
    expect(document.documentElement.style.getPropertyValue("--sfc-bottom-bar")).toBe("");
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
});
