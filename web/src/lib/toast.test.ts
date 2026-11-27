import { beforeEach, describe, expect, it, vi } from "vitest";

// Đợt 4, mục 4.3: toast lỗi hiện lâu hơn toast thành công.

const sonner = vi.hoisted(() => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));
vi.mock("sonner", () => sonner);

import { TOAST_ERROR_DURATION_MS, shortName, toast } from "./toast";

beforeEach(() => {
  Object.values(sonner.toast).forEach((fn) => fn.mockReset());
});

describe("toast", () => {
  it("success / info giữ thời gian mặc định của sonner (không truyền thêm tham số)", () => {
    toast.success("Đã lưu");
    toast.info("Thông tin");
    expect(sonner.toast.success).toHaveBeenCalledWith("Đã lưu");
    expect(sonner.toast.info).toHaveBeenCalledWith("Thông tin");
  });

  it("success giữ nguyên tuỳ chọn (mô tả)", () => {
    toast.success("Đã lưu", { description: "Ghi chú" });
    expect(sonner.toast.success).toHaveBeenCalledWith("Đã lưu", { description: "Ghi chú" });
  });

  it("error hiện lâu hơn, vẫn cho ghi đè", () => {
    toast.error("Không lưu được");
    expect(sonner.toast.error).toHaveBeenCalledWith("Không lưu được", {
      duration: TOAST_ERROR_DURATION_MS,
    });
    expect(TOAST_ERROR_DURATION_MS).toBeGreaterThan(4000);
    toast.error("Lỗi", { duration: 1000 });
    expect(sonner.toast.error).toHaveBeenLastCalledWith("Lỗi", { duration: 1000 });
  });
});

describe("shortName", () => {
  it("giữ tên ngắn, gộp khoảng trắng", () => {
    expect(shortName("  Dọn   sân 1 ")).toBe("Dọn sân 1");
  });
  it("cắt tên dài bằng dấu …", () => {
    const result = shortName("x".repeat(60), 10);
    expect(result).toBe(`${"x".repeat(9)}…`);
    expect(Array.from(result)).toHaveLength(10);
  });
});
