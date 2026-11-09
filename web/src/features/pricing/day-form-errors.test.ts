import { describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import { applyServerErrors, ruleFieldPaths } from "./day-form-errors";

describe("ruleFieldPaths", () => {
  it("3 ô mỗi dòng", () => {
    expect(ruleFieldPaths(2)).toEqual([
      "rules.0.startTime",
      "rules.0.endTime",
      "rules.0.pricePerHour",
      "rules.1.startTime",
      "rules.1.endTime",
      "rules.1.pricePerHour",
    ]);
    expect(ruleFieldPaths(0)).toEqual([]);
  });
});

describe("applyServerErrors (dialog sửa ngày)", () => {
  it("422 PRICE_OUTSIDE_OPENING_HOURS → lỗi dưới đúng ô, không thông báo chung", () => {
    const setError = vi.fn();
    const message = "Khung giờ phải nằm trong giờ mở cửa 07:00 – 22:00";
    const error = new ApiError(422, "PRICE_OUTSIDE_OPENING_HOURS", message, [
      { field: "rules.0.startTime", message },
      { field: "rules.5.startTime", message },
    ]);
    expect(applyServerErrors(error, 2, setError)).toBeNull();
    expect(setError).toHaveBeenCalledTimes(1);
    expect(setError).toHaveBeenCalledWith("rules.0.startTime", { message });
  });

  it("503 SERVER_BUSY → thông báo chung", () => {
    const setError = vi.fn();
    expect(applyServerErrors(new ApiError(503, "SERVER_BUSY", "x"), 1, setError)).toBe(
      "Hệ thống đang bận, vui lòng thử lại",
    );
    expect(setError).not.toHaveBeenCalled();
  });
});
