import { expect, test, type Page } from "@playwright/test";
import { ACCOUNTS } from "./env";

// CSP (ADR-0040): đi qua các trang chính, mỗi vai trò một nhóm, không được có vi phạm CSP nào
// (sự kiện `securitypolicyviolation` hoặc thông báo "Content Security Policy" trong console).
// Chính sách bật thật (không Report-Only), nên vi phạm cũng làm hỏng trang; spec này chỉ để biết sớm
// nguồn nào thiếu trong web/src/lib/csp.ts. Chạy ở CI, không chạy cục bộ.

declare global {
  interface Window {
    __cspViolations?: string[];
  }
}

async function watchCsp(page: Page): Promise<string[]> {
  const fromConsole: string[] = [];
  page.on("console", (msg) => {
    if (/content security policy/i.test(msg.text())) fromConsole.push(msg.text());
  });
  await page.addInitScript(() => {
    window.__cspViolations = [];
    document.addEventListener("securitypolicyviolation", (e) => {
      window.__cspViolations?.push(`${e.violatedDirective} <- ${e.blockedURI}`);
    });
  });
  return fromConsole;
}

async function visit(page: Page, path: string, fromConsole: string[]): Promise<void> {
  await page.goto(path);
  await page.waitForLoadState("networkidle");
  const fromEvents = await page.evaluate(() => window.__cspViolations ?? []);
  expect([...fromEvents, ...fromConsole], `Vi phạm CSP tại ${path}`).toEqual([]);
}

test("response có Content-Security-Policy thật, không Report-Only", async ({ request }) => {
  const res = await request.get("/");
  const csp = res.headers()["content-security-policy"] ?? "";
  expect(csp).toContain("object-src 'none'");
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).not.toContain("unsafe-eval");
  expect(res.headers()["content-security-policy-report-only"]).toBeUndefined();
});

test.describe("trang công khai", () => {
  test("không vi phạm CSP", async ({ page }) => {
    const fromConsole = await watchCsp(page);
    for (const path of ["/", "/venues", "/login", "/register"]) {
      await visit(page, path, fromConsole);
    }
    await page.goto("/venues");
    const href = await page.locator('a[href^="/venues/"]').first().getAttribute("href");
    expect(href).toBeTruthy();
    await visit(page, href ?? "/venues", fromConsole);
  });
});

test.describe("khách", () => {
  test.use({ storageState: ACCOUNTS.customer.file });
  test("không vi phạm CSP", async ({ page }) => {
    const fromConsole = await watchCsp(page);
    for (const path of ["/account", "/account/bookings", "/booking/new"]) {
      await visit(page, path, fromConsole);
    }
  });
});

test.describe("nhân viên", () => {
  test.use({ storageState: ACCOUNTS.staff.file });
  test("không vi phạm CSP", async ({ page }) => {
    const fromConsole = await watchCsp(page);
    for (const path of ["/staff", "/staff/tasks"]) await visit(page, path, fromConsole);
  });
});

test.describe("quản lý", () => {
  test.use({ storageState: ACCOUNTS.admin.file });
  test("không vi phạm CSP", async ({ page }) => {
    const fromConsole = await watchCsp(page);
    for (const path of ["/admin", "/admin/bookings", "/admin/tasks", "/admin/settings"]) {
      await visit(page, path, fromConsole);
    }
  });
});
