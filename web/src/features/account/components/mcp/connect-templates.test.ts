import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { README_MCP_URL } from "./connect-templates";

// Slug tiêu đề theo cách GitHub: chữ thường, bỏ dấu câu, khoảng trắng -> '-', giữ chữ có dấu.
const githubSlug = (heading: string): string =>
  heading
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .replace(/\s/g, "-");

describe("README_MCP_URL", () => {
  it("anchor khớp một tiêu đề trong README.md gốc", () => {
    const readme = readFileSync(resolve(process.cwd(), "..", "README.md"), "utf8");
    const slugs = readme
      .split(/\r?\n/)
      .filter((line) => /^#{1,6}\s/.test(line))
      .map((line) => githubSlug(line.replace(/^#{1,6}\s+/, "")));
    const anchor = decodeURIComponent(README_MCP_URL.split("#")[1] ?? "");
    expect(anchor).not.toBe("");
    expect(slugs).toContain(anchor);
  });
});
