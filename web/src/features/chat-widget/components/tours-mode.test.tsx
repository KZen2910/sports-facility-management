// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Chế độ "Hướng dẫn sử dụng" của khung chat (guided-tours AC-01.1, design 4.1): 4 trạng thái.

beforeEach(() => vi.resetModules());
afterEach(() => {
  cleanup();
  vi.doUnmock("@/features/guided-tours/components/tour-list");
});

const LIST = "@/features/guided-tours/components/tour-list";

describe("ToursMode", () => {
  it("đang tải: skeleton có nhãn; xong: danh sách; 'Quay lại trò chuyện' và Đóng hoạt động", async () => {
    vi.doMock(LIST, () => ({
      default: ({ onStart }: { onStart: (id: string, step: string | null) => void }) => (
        <button onClick={() => onStart("book-once", null)}>bài giả</button>
      ),
    }));
    const { ToursMode } = await import("./tours-mode");
    const { getTourState, resetTourState } = await import("@/features/guided-tours/tour-store");
    resetTourState();
    const onBack = vi.fn();
    const onClose = vi.fn();
    render(<ToursMode onBack={onBack} onClose={onClose} loginHref="/login" />);
    expect(screen.getByRole("status", { name: "Đang tải danh sách hướng dẫn" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Hướng dẫn sử dụng" })).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: "bài giả" }));
    expect(getTourState().run?.tourId).toBe("book-once");
    fireEvent.click(screen.getByRole("button", { name: "Quay lại trò chuyện" }));
    fireEvent.click(screen.getByRole("button", { name: "Đóng trò chuyện" }));
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("lỗi tải chunk: câu tiếng Việt + nút Thử lại (gọi lại import())", async () => {
    let attempts = 0;
    vi.doMock(LIST, () => {
      attempts += 1;
      if (attempts === 1) throw new Error("Loading chunk failed");
      return { default: () => <p>danh sách thật</p> };
    });
    const { ToursMode } = await import("./tours-mode");
    render(<ToursMode onBack={() => {}} onClose={() => {}} loginHref="/login" />);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Không tải được danh sách hướng dẫn");
    expect(alert.textContent).not.toMatch(/chunk|Error|500/i);
    vi.resetModules();
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(screen.getByRole("status")).toBeTruthy();
    expect(await screen.findByText("danh sách thật")).toBeTruthy();
  });
});
