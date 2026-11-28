import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Đợt 4, mục 4.2: mọi page.tsx có tiêu đề tab riêng (metadata hoặc generateMetadata) và layout gốc có
// mẫu "%s | <tên web>". Đọc mã nguồn để page mới thêm sau này không quên.

const appDir = path.dirname(fileURLToPath(import.meta.url));

const pages = readdirSync(appDir, { recursive: true, encoding: "utf8" })
  .filter((file) => path.basename(file) === "page.tsx")
  .map((file) => file.split(path.sep).join("/"));

describe("Tiêu đề tab", () => {
  it("tìm thấy các page", () => {
    expect(pages.length).toBeGreaterThan(20);
  });

  it.each(pages)("%s có title riêng", (page) => {
    const source = readFileSync(path.join(appDir, page), "utf8");
    expect(source).toMatch(/export const metadata\b|export (async )?function generateMetadata\b/);
    // Không đặt lại title mặc định của layout gốc
    expect(source).not.toMatch(/title:\s*(undefined|"")/);
  });

  it("layout gốc có mẫu '%s | <tên web>'", () => {
    const layout = readFileSync(path.join(appDir, "layout.tsx"), "utf8");
    expect(layout).toContain("template: `%s | ${siteConfig.name}`");
  });
});
