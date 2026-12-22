import { expect, test, type Page } from "@playwright/test";
import { ACCOUNTS, E2E_WEB_URL } from "./env";
import { tetConfig, VENUE_SLUG, openSeasonPage, vnTime } from "./season-support";
import { apiAs, bookHour, cancelBooking, findFreeHour } from "./tour-support";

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

async function expectNoViolation(page: Page, fromConsole: string[], where: string) {
  const fromEvents = await page.evaluate(() => window.__cspViolations ?? []);
  expect([...fromEvents, ...fromConsole], `Vi phạm CSP tại ${where}`).toEqual([]);
}

async function visit(page: Page, path: string, fromConsole: string[]): Promise<void> {
  await page.goto(path);
  await page.waitForLoadState("networkidle");
  await expectNoViolation(page, fromConsole, path);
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

test("widget chat Rái Cá: mở và hỏi một mục menu không vi phạm CSP", async ({ page }) => {
  const fromConsole = await watchCsp(page);
  await visit(page, "/", fromConsole);
  await page.getByRole("button", { name: "Mở trò chuyện với Rái Cá" }).click();
  const panel = page.getByRole("dialog", { name: "Trò chuyện với Rái Cá" });
  await expect(panel).toBeVisible();
  await panel
    .getByRole("list", { name: "Câu hỏi gợi ý" })
    .getByRole("button", { name: "Cách đặt sân" })
    .click();
  await expect(panel.getByRole("list", { name: "Tin nhắn" })).toContainText(
    "Để đặt sân bạn làm như sau",
  );
  await expectNoViolation(page, fromConsole, "widget chat");
});

test("xem trước Tết (SITE_FX): / và trang chi tiết cụm sân không vi phạm CSP", async ({
  browser,
}) => {
  const { page, context } = await openSeasonPage(browser, {
    now: vnTime("2027-02-05T12:00:00"),
    seasons: [tetConfig("ON", "SITE_FX")],
    reducedMotion: false,
  });
  try {
    const fromConsole = await watchCsp(page);
    await visit(page, "/", fromConsole);
    await expect(page.locator("html")).toHaveAttribute("data-season", /tet/);
    await visit(page, `/venues/${VENUE_SLUG}`, fromConsole);
  } finally {
    await context.close();
  }
});

test.describe("khách", () => {
  test.use({ storageState: ACCOUNTS.customer.file });
  let bookingId: number | null = null;
  test.beforeAll(async () => {
    // Tạo đơn để mở hộp thoại QR; không tạo được thì test lỗi rõ ràng (không bỏ qua im lặng).
    const api = await apiAs(E2E_WEB_URL, ACCOUNTS.customer.file);
    try {
      const slot = await findFreeHour(api);
      expect(slot, "không còn ô trống để tạo đơn cho test QR").toBeTruthy();
      if (slot) bookingId = await bookHour(api, slot);
    } finally {
      await api.dispose();
    }
  });
  test.afterAll(async () => {
    if (bookingId === null) return;
    const api = await apiAs(E2E_WEB_URL, ACCOUNTS.customer.file);
    try {
      await cancelBooking(api, bookingId);
    } finally {
      await api.dispose();
    }
  });

  test("không vi phạm CSP", async ({ page }) => {
    const fromConsole = await watchCsp(page);
    for (const path of ["/account", "/account/bookings", "/booking/new"]) {
      await visit(page, path, fromConsole);
    }
  });

  test("hộp thoại mã QR check-in (ảnh data:) không vi phạm CSP", async ({ page }) => {
    const fromConsole = await watchCsp(page);
    await visit(page, "/account/bookings", fromConsole);
    await page.locator('[data-tour="my-booking-code"]:visible').first().click();
    const dialog = page.locator('[role="dialog"][data-state="open"]');
    const qr = dialog.getByRole("img", { name: /Mã QR check-in/ });
    await expect(qr).toBeVisible();
    await expect
      .poll(() => qr.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0))
      .toBe(true);
    await expectNoViolation(page, fromConsole, "hộp thoại QR");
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
