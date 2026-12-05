// @vitest-environment jsdom
import { act, cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getTourState, resetTourState, startTour } from "../tour-store";
import { TourRoot } from "./tour-root";

// Sơ đồ 2.1: chunk bộ chạy lỗi mạng → toast "Không mở được hướng dẫn, thử lại sau", kết thúc bài (không
// kẹt ở trạng thái đang chạy, nút nổi hiện lại).

const toastError = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ usePathname: () => "/venues" }));
vi.mock("@/features/auth/hooks", () => ({
  useMe: () => ({ isPending: false, data: { id: 1, role: "CUSTOMER" } }),
}));
vi.mock("sonner", () => ({ toast: { error: toastError } }));
vi.mock("./tour-runner", () => {
  throw new Error("Loading chunk failed");
});

afterEach(() => {
  cleanup();
  resetTourState();
});

describe("TourRoot: lỗi nạp bộ chạy", () => {
  it("báo bằng tiếng Việt và endTour()", async () => {
    sessionStorage.setItem("sfc-tour-hinted", "u:1");
    render(<TourRoot />);
    act(() => startTour("book-once"));
    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith("Không mở được hướng dẫn, thử lại sau"),
    );
    expect(getTourState().run).toBeNull();
  });
});
