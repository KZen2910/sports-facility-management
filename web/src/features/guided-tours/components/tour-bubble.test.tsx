// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TourBubble, type TourBubbleProps } from "./tour-bubble";

afterEach(cleanup);

const base: Omit<TourBubbleProps, "style" | "edge"> = {
  titleId: "t",
  descId: "d",
  tourTitle: "Đặt sân một lần",
  stepId: "date",
  k: 2,
  n: 6,
  text: "Chọn ngày bạn muốn chơi",
  resolution: "target",
  canBack: true,
  canNext: true,
  isLast: false,
  onBack: vi.fn(),
  onNext: vi.fn(),
  onExit: vi.fn(),
};
const show = (props: Partial<TourBubbleProps> = {}) =>
  render(<TourBubble edge={null} {...base} {...props} />);

describe("TourBubble (AC-06.1, AC-06.2, BR-14)", () => {
  it("role=dialog không modal, tên 'Hướng dẫn: <bài>', mô tả có 'Bước 2/6 – …' và sr-only 'Bước 2 trên 6'", () => {
    show();
    const dialog = screen.getByRole("dialog", { name: "Hướng dẫn: Đặt sân một lần" });
    expect(dialog.getAttribute("aria-modal")).toBe("false");
    expect(dialog.getAttribute("tabindex")).toBe("-1");
    const description = document.getElementById(dialog.getAttribute("aria-describedby")!)!;
    expect(description.textContent).toContain("Bước 2/6");
    expect(description.textContent).toContain("Bước 2 trên 6");
    expect(description.textContent).toContain("Chọn ngày bạn muốn chơi");
    expect(description.querySelector(".sr-only")?.textContent).toBe("Bước 2 trên 6");
    expect(screen.getByRole("heading", { level: 2 })).toBeTruthy();
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
    expect(dialog.getAttribute("aria-live")).toBeNull();
  });

  it("gắn data-step-id / data-resolution cho E2E", () => {
    show({ resolution: "missing", stepId: "pick-slot" });
    const dialog = screen.getByRole("dialog");
    expect(dialog.getAttribute("data-step-id")).toBe("pick-slot");
    expect(dialog.getAttribute("data-resolution")).toBe("missing");
  });

  it("bước 1: không có 'Quay lại' trong DOM; thứ tự Tab: Tiếp rồi Thoát", () => {
    show({ canBack: false, k: 1 });
    expect(screen.queryByRole("button", { name: "Quay lại" })).toBeNull();
    const names = screen.getAllByRole("button").map((b) => b.textContent);
    expect(names).toEqual(["Tiếp", "Thoát"]);
  });

  it("bước giữa: thứ tự Quay lại, Tiếp, Thoát; bước cuối ghi 'Xong'", () => {
    show();
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual([
      "Quay lại",
      "Tiếp",
      "Thoát",
    ]);
    cleanup();
    show({ isLast: true });
    expect(screen.getByRole("button", { name: "Xong" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Tiếp" })).toBeNull();
  });

  it("mỗi nút có vùng bấm 44px (min-h-11 min-w-11) và focus-ring", () => {
    show();
    for (const button of screen.getAllByRole("button")) {
      expect(button.className).toContain("min-h-11");
      expect(button.className).toContain("min-w-11");
      expect(button.className).toContain("focus-ring");
    }
  });

  it("bấm nút gọi đúng hàm; Tiếp bị khoá khi canNext = false", () => {
    const onBack = vi.fn();
    const onNext = vi.fn();
    const onExit = vi.fn();
    show({ onBack, onNext, onExit });
    fireEvent.click(screen.getByRole("button", { name: "Quay lại" }));
    fireEvent.click(screen.getByRole("button", { name: "Tiếp" }));
    fireEvent.click(screen.getByRole("button", { name: "Thoát" }));
    expect([onBack, onNext, onExit].map((f) => f.mock.calls.length)).toEqual([1, 1, 1]);
    cleanup();
    show({ canNext: false });
    // aria-disabled (không phải disabled): vẫn focus được, có lý do qua aria-describedby, bấm không làm gì
    const next = screen.getByRole("button", { name: "Tiếp" });
    expect(next.getAttribute("aria-disabled")).toBe("true");
    expect((next as HTMLButtonElement).disabled).toBe(false);
    const reason = document.getElementById(next.getAttribute("aria-describedby") ?? "");
    expect(reason?.textContent).toContain("Hãy tự bấm");
    const calls = vi.fn();
    cleanup();
    show({ canNext: false, onNext: calls });
    fireEvent.click(screen.getByRole("button", { name: "Tiếp" }));
    expect(calls).not.toHaveBeenCalled();
  });

  it("đang tìm phần tử: chỉ có Thoát, không đếm bước", () => {
    show({ resolution: "thinking", text: "Rái Cá đang tìm phần này…" });
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["Thoát"]);
    expect(screen.queryByText(/Bước 2/)).toBeNull();
  });

  it("đích khuất: mũi tên và chữ chỉ hướng", () => {
    show({ edge: "above" });
    expect(screen.getByText("Phần cần xem ở phía trên")).toBeTruthy();
    cleanup();
    show({ edge: "below" });
    expect(screen.getByText("Phần cần xem ở phía dưới")).toBeTruthy();
  });

  it("câu thay thế có nút 'Xem bài …' khi bước khai báo missingTour", () => {
    const onMissingTour = vi.fn();
    show({
      resolution: "missing",
      missingTourLabel: "Xem bài Đặt sân một lần",
      onMissingTour,
    });
    fireEvent.click(screen.getByRole("button", { name: "Xem bài Đặt sân một lần" }));
    expect(onMissingTour).toHaveBeenCalled();
  });

  it("lời kết bài: chỉ nút Đóng", () => {
    show({ final: true, text: "Bạn làm được rồi!" });
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["Đóng"]);
  });

  it("quiet: ẩn khỏi màn hình và cây truy cập (invisible)", () => {
    show({ quiet: true });
    expect(screen.getByRole("dialog", { hidden: true }).className).toContain("invisible");
  });

  it("dòng 'Hãy tự bấm…' chỉ khi bước đang chỉ vào phần tử; ở câu 'không tìm thấy' thì không (và không describedby ma)", () => {
    show({ canNext: false, resolution: "target" });
    expect(screen.getByText(/Hãy tự bấm vào phần được chỉ/)).toBeTruthy();
    cleanup();
    show({ canNext: false, resolution: "missing" });
    expect(screen.queryByText(/Hãy tự bấm vào phần được chỉ/)).toBeNull();
    const next = screen.getByRole("button", { name: "Tiếp" });
    expect(next.getAttribute("aria-disabled")).toBe("true");
    expect(next.getAttribute("aria-describedby")).toBeNull();
  });
});
