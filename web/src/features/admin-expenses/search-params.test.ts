import { describe, expect, it } from "vitest";
import { expensesHref, parseExpensesParams } from "./search-params";

// admin-analytics AC-05.1, AC-04.5: link sang trang Chi phí (một bản duy nhất, dùng cả ở cảnh báo của Thống kê)
describe("expensesHref", () => {
  it("có / không có cụm sân", () => {
    expect(expensesHref({ month: "2026-11", venueId: 4 })).toBe(
      "/admin/analytics/expenses?month=2026-11&venueId=4",
    );
    expect(expensesHref({ month: "2026-11", venueId: null })).toBe(
      "/admin/analytics/expenses?month=2026-11",
    );
  });

  it("parseExpensesParams: tham số sai về tháng hiện tại, báo cần dọn URL", () => {
    const result = parseExpensesParams(new URLSearchParams("month=abc&venueId=zz"), "2026-12-14");
    expect(result).toEqual({ month: "2026-12", venueId: null, needsCleanup: true });
  });
});
