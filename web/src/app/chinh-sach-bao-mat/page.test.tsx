// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import PrivacyPolicyPage from "./page";

// mcp-server TC-161 (BR-11, FE-4): đoạn về MCP trong chính sách bảo mật.

afterEach(cleanup);

describe("Chính sách bảo mật: MCP", () => {
  it("nói dữ liệu qua token đi tới ứng dụng AI tự chọn, tự giữ bí mật và thu hồi khi lộ", () => {
    const { container } = render(<PrivacyPolicyPage />);
    expect(screen.getByRole("heading", { name: /token \(MCP\)/ })).toBeTruthy();
    const text = container.textContent ?? "";
    expect(text).toContain("ứng dụng AI bạn tự chọn");
    expect(text).toContain("tự giữ bí mật token");
    expect(text).toContain("thu hồi");
  });
});
