import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// excel-import TC-K19 (định dạng chỉ qua lib/format.ts), TC-K29 (nút mở màn), TC-K30 (route riêng tư, SEO).

const root = path.resolve(__dirname, "../..");
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(path.join(dir, e.name)) : [path.join(dir, e.name)],
  );
const source = (file: string) => readFileSync(file, "utf8");
const own = files(__dirname).filter(
  (f) => /\.tsx?$/.test(f) && !/\.test\./.test(f) && !/test-support/.test(f),
);

describe("TC-K19 định dạng", () => {
  it("không Intl.NumberFormat / toLocaleString / toLocale…String trong module", () => {
    for (const file of own) {
      expect(source(file), file).not.toMatch(
        /Intl\.(NumberFormat|DateTimeFormat)|toLocale\w*String/,
      );
    }
  });
  it("giờ hết hạn đi qua formatTime (giờ VN)", () => {
    expect(source(path.join(__dirname, "components/confirm-bar.tsx"))).toContain("formatTime(");
  });
});

describe("TC-K29 nút 'Nhập từ Excel'", () => {
  it("có ở /admin/pricing và chi tiết cụm, không thêm mục menu admin (Q2)", () => {
    expect(source(path.join(root, "features/pricing/components/pricing-page.tsx"))).toContain(
      "<ImportLink",
    );
    expect(source(path.join(root, "features/venues/components/court-list.tsx"))).toContain(
      "<ImportLink",
    );
    expect(source(path.join(root, "components/layout/admin/nav-items.ts"))).not.toContain(
      "/admin/import",
    );
  });
});

describe("TC-K30 route", () => {
  const page = source(path.join(root, "app/admin/import/page.tsx"));
  it("Server Component, requireArea, title 'Nhập từ Excel'", () => {
    expect(page).not.toContain('"use client"');
    expect(page).toContain('requireArea("/admin/import")');
    expect(page).toContain('title: "Nhập từ Excel"');
  });
  it("nằm dưới /admin: layout noindex, robots chặn, không có trong sitemap", () => {
    expect(source(path.join(root, "app/admin/layout.tsx"))).toContain("privateMetadata");
    expect(source(path.join(root, "app/robots.ts"))).toContain('"/admin"');
    expect(source(path.join(root, "app/sitemap.ts"))).not.toContain("/admin");
  });
});
