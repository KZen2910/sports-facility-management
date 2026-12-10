// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ConnectGuide } from "./connect-guide";
import { SAMPLE_QUESTIONS, claudeCodeCommand, mcpEndpoint } from "./connect-templates";

// mcp-server FE-5: TC-178.

afterEach(cleanup);

describe("ConnectGuide", () => {
  it.each(["CUSTOMER", "STAFF", "ADMIN"] as const)(
    "TC-178: %s có địa chỉ từ siteUrl, 3 câu hỏi thử, liên kết README, chỗ giữ chỗ <TOKEN>",
    (role) => {
      render(<ConnectGuide siteUrl="https://demo.example.vn/" role={role} />);
      expect(screen.getAllByText("https://demo.example.vn/api/mcp").length).toBeGreaterThan(0);
      for (const question of SAMPLE_QUESTIONS[role])
        expect(screen.getByText(question)).toBeTruthy();
      expect(SAMPLE_QUESTIONS[role]).toHaveLength(3);
      expect(screen.getByRole("link", { name: /README/ }).getAttribute("href")).toContain(
        "github.com",
      );
      expect(screen.getByLabelText("Lệnh Claude Code").textContent).toContain("<TOKEN>");
    },
  );

  it("TC-178: nhân viên có câu hỏi về đơn hôm nay; 3 vai trò khác nhau", () => {
    expect(SAMPLE_QUESTIONS.STAFF).toContain("Hôm nay cụm của tôi có bao nhiêu đơn?");
    expect(new Set(Object.values(SAMPLE_QUESTIONS).flat()).size).toBe(9);
  });

  it("mẫu lệnh đúng cú pháp Claude Code", () => {
    expect(claudeCodeCommand(mcpEndpoint("http://localhost:3000"), "T")).toBe(
      'claude mcp add --transport http san-the-thao http://localhost:3000/api/mcp --header "Authorization: Bearer T"',
    );
  });
});
