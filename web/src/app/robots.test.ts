import { afterEach, describe, expect, it, vi } from "vitest";
import robots from "./robots";

// TC-119 (phần robots.ts)

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("robots.ts", () => {
  it("chặn trang riêng tư", () => {
    const rules = robots().rules;
    const disallow = Array.isArray(rules) ? rules[0]?.disallow : rules?.disallow;
    expect(disallow).toEqual(expect.arrayContaining(["/admin", "/staff", "/account"]));
  });

  it("dòng sitemap theo SITE_URL (mặc định localhost:3000)", () => {
    vi.stubEnv("SITE_URL", "");
    expect(robots().sitemap).toBe("http://localhost:3000/sitemap.xml");
    vi.stubEnv("SITE_URL", "https://datsan.vn/");
    expect(robots().sitemap).toBe("https://datsan.vn/sitemap.xml");
  });
});
