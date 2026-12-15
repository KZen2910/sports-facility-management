import { readFile } from "node:fs/promises";
import { expect, request, test, type APIRequestContext, type Page } from "@playwright/test";
import {
  addExpense,
  clearExpenses,
  currentMonth,
  fillExpenseForm,
  frontToast,
} from "./analytics-support";
import { ACCOUNTS, DEMO_PASSWORD, E2E_WEB_URL, NO_SESSION } from "./env";
import { createImportVenue, type ImportVenue } from "./import-support";
import { axeSerious, openSeasonPage } from "./season-support";
import { apiAs } from "./tour-support";
import { vnDate } from "./support";

// Thống kê và chi phí của Quản lý (admin-analytics, roadmap bước 22): TC-1256, TC-1258..TC-1262. Màn 375px
// ở admin-analytics.mobile.spec.ts (TC-1257). KHÔNG chạy cục bộ: chỉ chạy ở CI (build production).
// Quản lý là admin@demo.local, KHÔNG phải tài khoản demo (DEMO_READONLY_EMAILS rỗng): nhánh demo mô phỏng
// 403 bằng page.route (như excel-import TC-L03); nhánh thật do test tích hợp của API kiểm.
//
// Độc lập giờ chạy, dữ liệu seed và các file spec khác (chia shard theo file):
// - mỗi test tự dựng CỤM RIÊNG (tên ngẫu nhiên, không đơn nào) nên mọi số lấy từ khoản chi vừa thêm;
// - chi phí thêm ở THÁNG HIỆN TẠI (luôn trong phạm vi cho phép) và xoá hết trong afterEach, rồi ngừng cụm;
// - kỳ xem là trọn tháng hiện tại nên chi phí hiện đúng số đã nhập (không lệch vì làm tròn, AC-04.2);
// - không dùng getByRole("alert") / ("status") không lọc chữ: trang Next có route announcer role="alert".
// - tổng lượt xuất Excel thật của file này: 1 (< 10 / 15 phút, dùng chung với excel-export).

test.setTimeout(90_000);
test.use({ storageState: ACCOUNTS.admin.file });

const { month, from, to } = currentMonth();
let admin: APIRequestContext;
let venue: ImportVenue;

test.beforeEach(async () => {
  admin = await apiAs(E2E_WEB_URL, ACCOUNTS.admin.file);
  venue = await createImportVenue(admin);
});
test.afterEach(async () => {
  await clearExpenses(admin, month, venue.id);
  await admin.patch(`/api/admin/venues/${venue.id}/status`, { data: { isActive: false } });
  await admin.dispose();
});

const analyticsUrl = (extra = "") =>
  `/admin/analytics?from=${from}&to=${to}&group=week&venueId=${venue.id}${extra}`;
const card = (page: Page, title: string) =>
  page
    .getByRole("heading", { level: 3, name: title, exact: true })
    .locator("xpath=ancestor::article[1]");

test("TC-1256 nhập chi phí ở trang Chi phí → Thống kê (tab khác) sau Làm mới đổi chi phí, lợi nhuận", async ({
  page,
  context,
}) => {
  // Tab Thống kê mở trước: chưa có chi phí nào của cụm vừa dựng
  await page.goto(analyticsUrl());
  await expect(page.getByRole("heading", { level: 1, name: "Thống kê" })).toBeVisible();
  await expect(card(page, "Chi phí")).toContainText("0");
  await expect(card(page, "Lợi nhuận")).not.toContainText("Lỗ");

  // Tab khác: thêm khoản chi
  const other = await context.newPage();
  await other.goto(`/admin/analytics/expenses?month=${month}&venueId=${venue.id}`);
  await expect(other.getByRole("heading", { level: 1, name: "Chi phí" })).toBeVisible();
  await other.getByRole("button", { name: "Thêm chi phí" }).first().click();
  await fillExpenseForm(other, {
    venueId: venue.id,
    category: "ELECTRICITY",
    amount: "4500000",
    note: "Hoá đơn EVN",
  });
  await expect(frontToast(other)).toContainText("Đã thêm chi phí");
  const section = other.getByRole("region", { name: venue.name });
  await expect(section.getByText("Hoá đơn EVN")).toBeVisible();
  await expect(section.getByText(/4\.500\.000/).first()).toBeVisible();

  // Quay lại tab Thống kê: chưa đổi cho tới khi bấm Làm mới (AC-02.8: không tự làm mới)
  await expect(card(page, "Chi phí")).not.toContainText("4.500.000");
  await page.getByRole("button", { name: "Làm mới số liệu" }).click();
  await expect(card(page, "Chi phí")).toContainText("4.500.000");
  await expect(card(page, "Lợi nhuận")).toContainText("−4.500.000");
  await expect(card(page, "Lợi nhuận")).toContainText("Lỗ");
  await expect(card(page, "Biên lợi nhuận")).toContainText("—");
  await other.close();
});

test("TC-1258 Quản lý demo (mô phỏng): xem được trang Chi phí, bấm Lưu → toast 403, danh sách không đổi", async ({
  page,
}) => {
  await addExpense(admin, { month, venueId: venue.id, category: "WATER", amount: "300000" });
  await page.route(/\/api\/admin\/expenses$/, (route) =>
    route.request().method() === "POST"
      ? route.fulfill({
          status: 403,
          contentType: "application/json",
          body: JSON.stringify({ error: { code: "DEMO_ACCOUNT_READONLY", message: "x" } }),
        })
      : route.fallback(),
  );
  await page.goto(`/admin/analytics/expenses?month=${month}&venueId=${venue.id}`);
  const section = page.getByRole("region", { name: venue.name });
  await expect(section.getByText("Nước")).toBeVisible();
  await page.getByRole("button", { name: "Thêm chi phí" }).first().click();
  await fillExpenseForm(page, { venueId: venue.id, category: "RENT", amount: "1000000" });
  await expect(frontToast(page)).toContainText("Tài khoản demo không được thực hiện thao tác này");
  await expect(section.getByText("Thuê mặt bằng")).toHaveCount(0);
  await expect(section.getByText("Nước")).toBeVisible();
});

test("TC-1259 quyền: chưa đăng nhập về /login rồi quay lại đúng URL; Khách / Nhân viên thấy Không có quyền", async ({
  browser,
}) => {
  const target = analyticsUrl("&compare=0");
  const anon = await browser.newContext({ storageState: NO_SESSION, baseURL: E2E_WEB_URL });
  const anonPage = await anon.newPage();
  await anonPage.goto(target);
  await expect(anonPage).toHaveURL(/\/login\?next=/);
  await anonPage.getByLabel("Email").fill(ACCOUNTS.admin.email);
  await anonPage.getByLabel("Mật khẩu", { exact: true }).fill(DEMO_PASSWORD);
  await anonPage.getByRole("button", { name: "Đăng nhập" }).click();
  await expect(anonPage).toHaveURL(
    new RegExp(
      `/admin/analytics\\?from=${from}&to=${to}&group=week&venueId=${venue.id}&compare=0$`,
    ),
  );
  await anon.close();

  for (const account of [ACCOUNTS.customer, ACCOUNTS.staff]) {
    const context = await browser.newContext({ storageState: account.file, baseURL: E2E_WEB_URL });
    const forbidden = await context.newPage();
    for (const path of [target, `/admin/analytics/expenses?month=${month}`]) {
      await forbidden.goto(path);
      await expect(forbidden.getByText("Bạn không có quyền truy cập trang này")).toBeVisible();
    }
    await context.close();
  }

  // Gọi thẳng API: không phiên → 401; Khách / Nhân viên → 403, không trả số liệu
  const anonApi = await request.newContext({ baseURL: E2E_WEB_URL, storageState: NO_SESSION });
  expect((await anonApi.get(`/api/admin/analytics/summary?from=${from}&to=${to}`)).status()).toBe(
    401,
  );
  await anonApi.dispose();
  for (const account of [ACCOUNTS.customer, ACCOUNTS.staff]) {
    const api = await apiAs(E2E_WEB_URL, account.file);
    const res = await api.get(`/api/admin/analytics/summary?from=${from}&to=${to}`);
    expect(res.status()).toBe(403);
    expect(JSON.stringify(await res.json())).not.toContain("revenue");
    await api.dispose();
  }
});

test("TC-1260 axe trên 2 trang; Tab tới một điểm biểu đồ hiện chi tiết; Xem dạng bảng mở được", async ({
  browser,
}) => {
  await addExpense(admin, { month, venueId: venue.id, category: "LABOR", amount: "2000000" });
  const { page, context } = await openSeasonPage(browser, { mode: "OFF", role: "admin" });
  try {
    await page.goto(analyticsUrl());
    const chart = page.getByTestId("timeseries");
    await expect(chart.getByTestId("time-point").first()).toBeVisible();
    expect(await axeSerious(page)).toEqual([]);

    // Bàn phím: focus điểm đầu tiên → dòng chi tiết đổi khỏi gợi ý mặc định
    await chart.getByTestId("time-point").first().focus();
    await expect(chart.getByTestId("chart-readout")).toContainText("Doanh thu");
    await expect(chart.getByTestId("chart-readout")).toContainText("Chi phí");

    const toggle = chart.getByRole("button", { name: "Xem dạng bảng" });
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(chart.getByRole("table")).toBeVisible();
    await expect(chart.getByRole("rowheader", { name: "Tổng" })).toBeVisible();

    await page.goto(`/admin/analytics/expenses?month=${month}&venueId=${venue.id}`);
    await expect(page.getByRole("region", { name: venue.name })).toBeVisible();
    expect(await axeSerious(page)).toEqual([]);
  } finally {
    await context.close();
  }
});

test("TC-1261 bộ lọc nằm trên URL và giữ sau khi tải lại; Xuất Excel tải đúng tên file", async ({
  page,
}, testInfo) => {
  await page.goto("/admin/analytics");
  await expect(page).toHaveURL(
    /\/admin\/analytics\?from=\d{4}-\d{2}-\d{2}&to=\d{4}-\d{2}-\d{2}&group=day$/,
  );

  await page.getByLabel("Kỳ", { exact: true }).selectOption("thisMonth");
  await expect(page).toHaveURL(new RegExp(`from=${from}&to=${to}&group=day`));
  await page.getByRole("button", { name: "Tuần", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`from=${from}&to=${to}&group=week`));
  await page.getByLabel("Cụm sân", { exact: true }).first().selectOption(String(venue.id));
  await expect(page).toHaveURL(new RegExp(`group=week&venueId=${venue.id}$`));

  await page.reload();
  await expect(page).toHaveURL(new RegExp(`from=${from}&to=${to}&group=week&venueId=${venue.id}$`));
  await expect(page.getByLabel("Kỳ", { exact: true })).toHaveValue("thisMonth");
  await expect(page.getByRole("button", { name: "Tuần", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Xuất Excel" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe(`thong-ke_${venue.slug}_${from}_${to}.xlsx`);
  const file = testInfo.outputPath(download.suggestedFilename());
  await download.saveAs(file);
  const bytes = await readFile(file);
  expect(bytes.subarray(0, 2).toString("latin1")).toBe("PK"); // file zip (.xlsx)
});

test("TC-1262 hai ngữ cảnh cùng mở một khoản: người lưu sau nhận 409 và danh sách tải lại", async ({
  browser,
}) => {
  await addExpense(admin, { month, venueId: venue.id, category: "ELECTRICITY", amount: "1000000" });
  const url = `/admin/analytics/expenses?month=${month}&venueId=${venue.id}`;
  const one = await browser.newContext({ storageState: ACCOUNTS.admin.file, baseURL: E2E_WEB_URL });
  const two = await browser.newContext({ storageState: ACCOUNTS.admin.file, baseURL: E2E_WEB_URL });
  try {
    const p1 = await one.newPage();
    const p2 = await two.newPage();
    for (const p of [p1, p2]) {
      await p.goto(url);
      await expect(p.getByRole("region", { name: venue.name }).getByText("Điện")).toBeVisible();
    }
    const save = async (p: Page, amount: string) => {
      await p.getByRole("button", { name: /^Sửa khoản Điện/ }).click();
      const dialog = p.getByRole("dialog", { name: "Sửa chi phí" });
      await dialog.getByLabel("Số tiền (₫)").fill(amount);
      await dialog.getByRole("button", { name: "Lưu" }).click();
    };
    await save(p1, "1200000");
    await expect(frontToast(p1)).toContainText("Đã lưu chi phí");
    await save(p2, "1500000");
    await expect(frontToast(p2)).toContainText(
      "Khoản chi phí vừa được người khác sửa, vui lòng tải lại",
    );
    // Danh sách của ngữ cảnh 2 tải lại: thấy số của ngữ cảnh 1
    await expect(
      p2
        .getByRole("region", { name: venue.name })
        .getByText(/1\.200\.000/)
        .first(),
    ).toBeVisible();
  } finally {
    await one.close();
    await two.close();
  }
});

test("P1 biểu đồ giữ chiều cao cố định với 1 và 5 điểm, không phình theo bề rộng khung", async ({
  page,
}) => {
  await addExpense(admin, { month, venueId: venue.id, category: "LABOR", amount: "2000000" });
  const heightOf = async (query: string) => {
    await page.goto(`/admin/analytics?${query}&venueId=${venue.id}`);
    const chart = page.getByTestId("timeseries");
    await expect(chart.getByTestId("time-point").first()).toBeVisible();
    // svg của biểu đồ nằm trong khung cuộn (svg đầu tiên của khối là icon của nút "Xem dạng bảng", cao 14px)
    return chart
      .getByTestId("chart-scroll")
      .locator("svg")
      .evaluate((el) => el.getBoundingClientRect().height);
  };
  const today = vnDate(0);
  const one = await heightOf(`from=${today}&to=${today}&group=day`);
  const five = await heightOf(`from=${vnDate(-4)}&to=${today}&group=day`);
  expect(one).toBeGreaterThan(200);
  expect(one).toBeLessThan(300);
  expect(Math.abs(one - five)).toBeLessThan(1);
});
