// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ChatSkeleton } from "./chat-skeleton";

afterEach(cleanup);

describe("ChatSkeleton", () => {
  it.each([
    ["bubbles", 3],
    ["form", 3],
    ["rows", 3],
    ["card", 3],
  ] as const)("%s: role=status có nhãn, %i thanh chờ", (variant, count) => {
    const { container } = render(<ChatSkeleton label="Đang tải thử" variant={variant} />);
    expect(screen.getByRole("status", { name: "Đang tải thử" })).toBeTruthy();
    expect(container.querySelectorAll("[data-slot='skeleton']").length).toBe(count);
  });
});
