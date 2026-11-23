// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ScheduleSummary } from "./schedule-summary";

// Review a11y Nên sửa 1: chỉ dòng tóm tắt là vùng live; "Cập nhật lúc" (đổi mỗi 60 giây do polling)
// không nằm trong vùng live nào.

afterEach(cleanup);

const props = {
  summary: { total: 12, checkedIn: 5 },
  updatedAt: "2026-11-19T10:45:00.000Z",
  refreshFailedAt: null,
  refreshing: false,
  onRefresh: () => {},
};

describe("ScheduleSummary – aria-live", () => {
  it("dòng tóm tắt có aria-live=polite; 'Cập nhật lúc' không nằm trong vùng live", () => {
    const { container } = render(<ScheduleSummary {...props} />);
    const live = container.querySelectorAll("[aria-live]");
    expect(live).toHaveLength(1);
    expect(live[0].getAttribute("aria-live")).toBe("polite");
    expect(live[0].textContent).toBe("12 đơn · Đã nhận sân 5/12");
    const updated = screen.getByText("Cập nhật lúc 17:45");
    expect(updated.closest("[aria-live]")).toBeNull();
  });

  it("0 đơn: câu rỗng vẫn là vùng live (đổi khi có đơn đầu tiên)", () => {
    const { container } = render(
      <ScheduleSummary {...props} summary={{ total: 0, checkedIn: 0 }} />,
    );
    expect(container.querySelector("[aria-live]")?.textContent).toBe(
      "Hôm nay chưa có đơn nào ở cụm này",
    );
  });
});
