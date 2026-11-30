// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { parseInboxId } from "./inbox-id";

// live-chat TC-267 (cấu trúc): 2 cột từ 1024px, 2 màn riêng ở điện thoại, đúng một h1.

const hoisted = vi.hoisted(() => ({ segment: { value: null as string | null } }));
vi.mock("next/navigation", () => ({ useSelectedLayoutSegment: () => hoisted.segment.value }));
vi.mock("./inbox-list", () => ({
  InboxList: ({ selectedId }: { selectedId: number | null }) => (
    <p data-testid="list">danh sách chọn {String(selectedId)}</p>
  ),
}));

import { InboxShell } from "./inbox-shell";

afterEach(cleanup);

describe("parseInboxId", () => {
  it.each([
    ["12", 12],
    ["1", 1],
    ["2147483647", 2147483647],
  ])("%s → %i", (segment, id) => expect(parseInboxId(segment)).toBe(id));

  it.each(["0", "-1", "abc", "1.5", "012", "", "99999999999", "1e3"])("%j → null", (segment) =>
    expect(parseInboxId(segment)).toBeNull(),
  );
  it("null → null", () => expect(parseInboxId(null)).toBeNull());
});

describe("InboxShell", () => {
  it("chưa chọn cuộc: danh sách hiện ở mọi cỡ, phần cuộc ẩn dưới 1024px; h1 hiện", () => {
    hoisted.segment.value = null;
    render(
      <InboxShell>
        <p>nội dung</p>
      </InboxShell>,
    );
    const h1 = screen.getAllByRole("heading", { level: 1 });
    expect(h1).toHaveLength(1);
    expect(h1[0].textContent).toBe("Hộp thư");
    expect(h1[0].className).not.toContain("max-lg:sr-only");
    const list = screen.getByRole("complementary", { name: "Danh sách cuộc trò chuyện" });
    expect(list.className).toContain("flex");
    expect(list.className).not.toMatch(/(^|\s)hidden(\s|$)/);
    const detail = screen.getByRole("region", { name: "Cuộc trò chuyện" });
    expect(detail.className).toMatch(/(^|\s)hidden(\s|$)/);
    expect(detail.className).toContain("lg:flex");
    expect(screen.getByTestId("list").textContent).toContain("null");
  });

  it("đã chọn cuộc: dưới 1024px chỉ còn nội dung cuộc, từ 1024px vẫn 2 cột; vẫn đúng một h1", () => {
    hoisted.segment.value = "12";
    render(
      <InboxShell>
        <p>nội dung</p>
      </InboxShell>,
    );
    const list = screen.getByRole("complementary", { name: "Danh sách cuộc trò chuyện" });
    expect(list.className).toMatch(/(^|\s)hidden(\s|$)/);
    expect(list.className).toContain("lg:flex");
    const detail = screen.getByRole("region", { name: "Cuộc trò chuyện" });
    expect(detail.className).not.toMatch(/(^|\s)hidden(\s|$)/);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 }).className).toContain("max-lg:sr-only");
    expect(screen.getByTestId("list").textContent).toContain("12");
    expect(screen.getByText("nội dung")).toBeTruthy();
  });
});
