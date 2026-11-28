import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SCAN_PAGE_TITLE } from "./constants";

// Lỗi từng gặp: import SCAN_PAGE_TITLE từ file "use client" vào Server Component cho metadata ra tham
// chiếu client, tab không có tiêu đề (axe document-title). Hằng số phải nằm trong file không "use client".

describe("SCAN_PAGE_TITLE", () => {
  it("là chuỗi thật", () => {
    expect(SCAN_PAGE_TITLE).toBe("Quét mã check-in");
  });

  it("file hằng số không phải client module; trang import từ đó", () => {
    const root = process.cwd();
    const constants = readFileSync(path.join(root, "src/features/check-in/constants.ts"), "utf8");
    expect(constants).not.toMatch(/^\s*["']use client["']/);
    const page = readFileSync(path.join(root, "src/app/staff/scan/page.tsx"), "utf8");
    expect(page).toContain('from "@/features/check-in/constants"');
  });
});
