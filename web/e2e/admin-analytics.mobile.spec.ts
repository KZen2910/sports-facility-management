import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { addExpense, clearExpenses, currentMonth } from "./analytics-support";
import { ACCOUNTS, E2E_WEB_URL } from "./env";
import { createImportVenue, type ImportVenue } from "./import-support";
import { openSeasonPage } from "./season-support";
import { apiAs } from "./tour-support";
import { vnDate } from "./support";

// Thống kê và chi phí trên điện thoại 375px (admin-analytics TC-1257, AC-02.7, AC-05.7). Project "mobile"
// (tên tệp khớp /mobile\.spec\.ts/). KHÔNG chạy cục bộ: chỉ chạy ở CI. Tự dựng cụm riêng và tự dọn.
// openSeasonPage(mode OFF) để hiệu ứng mùa Noel không thêm phần tử vào trang.

test.setTimeout(90_000);

const { month, from, to } = currentMonth();
let admin: APIRequestContext;
let venue: ImportVenue;

test.beforeEach(async () => {
  admin = await apiAs(E2E_WEB_URL, ACCOUNTS.admin.file);
  venue = await createImportVenue(admin);
  await addExpense(admin, { month, venueId: venue.id, category: "RENT", amount: "3000000" });
});
test.afterEach(async () => {
  await clearExpenses(admin, month, venue.id);
  await admin.patch(`/api/admin/venues/${venue.id}/status`, { data: { isActive: false } });
  await admin.dispose();
});

const noScrollX = () =>
  document.documentElement.scrollWidth <= document.documentElement.clientWidth;
const OPTS = { mode: "OFF" as const, role: "admin" as const, width: 375, height: 667 };

async function openAnalytics(page: Page, group: "day" | "week") {
  await page.goto(`/admin/analytics?from=${from}&to=${to}&group=${group}&venueId=${venue.id}`);
  await expect(page.getByRole("heading", { level: 1, name: "Thống kê" })).toBeVisible();
  await expect(page.getByTestId("timeseries").getByTestId("time-point").first()).toBeVisible();
}

test("TC-1257 375px: hai trang không cuộn ngang, thẻ 2 cột, biểu đồ nhiều điểm cuộn trong khung, bộ lọc mở bằng nút", async ({
  browser,
}) => {
  const { page, context } = await openSeasonPage(browser, OPTS);
  try {
    // Theo ngày: cả tháng hiện tại có 28–31 điểm (> 14) nên chỉ khung biểu đồ được cuộn ngang
    await openAnalytics(page, "day");
    expect(await page.evaluate(noScrollX), "Thống kê: trang không cuộn ngang").toBe(true);
    const region = page.getByTestId("timeseries").getByTestId("chart-scroll");
    await expect(region).toBeVisible();
    expect(await region.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    // Thẻ chỉ số 2 cột: hai thẻ đầu cùng hàng
    const first = await page
      .getByRole("heading", { level: 3, name: "Doanh thu", exact: true })
      .boundingBox();
    const second = await page
      .getByRole("heading", { level: 3, name: "Số đơn", exact: true })
      .boundingBox();
    expect(Math.abs((first?.y ?? 0) - (second?.y ?? 1))).toBeLessThan(4);
    expect((second?.x ?? 0) > (first?.x ?? 0)).toBe(true);

    // Vùng bấm ≥ 44px: nút Làm mới, nút Bộ lọc, nút Xem dạng bảng
    for (const name of ["Bộ lọc", "Làm mới số liệu"]) {
      const box = await page.getByRole("button", { name }).boundingBox();
      expect(box?.height ?? 0, name).toBeGreaterThanOrEqual(43.5);
    }
    await page.getByRole("button", { name: "Bộ lọc" }).click();
    const sheet = page.getByRole("dialog", { name: "Bộ lọc" });
    await expect(sheet.getByLabel("Cụm sân", { exact: true })).toBeVisible();
    await expect(sheet.getByRole("switch", { name: "So với kỳ trước" })).toBeVisible();
    await page.keyboard.press("Escape");

    // Bảng nhiệt chuyển thành ô chọn Thứ
    await expect(page.getByTestId("heatmap-mobile")).toBeVisible();
    await expect(page.getByTestId("heatmap-desktop")).toBeHidden();

    await page.goto(`/admin/analytics/expenses?month=${month}&venueId=${venue.id}`);
    await expect(
      page.getByRole("region", { name: venue.name }).getByText("Thuê mặt bằng"),
    ).toBeVisible();
    expect(await page.evaluate(noScrollX), "Chi phí: trang không cuộn ngang").toBe(true);
    // Mỗi khoản là một thẻ: nút Sửa / Xoá có tên đủ và cao ≥ 44px
    const edit = page.getByRole("button", { name: /^Sửa khoản Thuê mặt bằng/ });
    expect((await edit.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(43.5);
    await page.getByRole("button", { name: "Thêm chi phí" }).first().click();
    const dialog = page.getByRole("dialog", { name: "Thêm chi phí" });
    // Hộp mở có hiệu ứng phóng to (zoom-in 95% → 100%): đo một lần có thể rơi giữa hiệu ứng
    // (đo được 360 → 367px trên CI). Chờ tới khi hiệu ứng xong thay vì đo một lần.
    await expect
      .poll(async () => (await dialog.boundingBox())?.width ?? 0, {
        message: "form mở toàn màn hình",
      })
      .toBeGreaterThanOrEqual(370);
  } finally {
    await context.close();
  }
});

test("P1 mỗi điểm biểu đồ rộng ≥ 44px với 12 điểm ở 375px (khung cuộn, không thu nhỏ SVG)", async ({
  browser,
}) => {
  const { page, context } = await openSeasonPage(browser, OPTS);
  try {
    const today = vnDate(0);
    await page.goto(
      `/admin/analytics?from=${vnDate(-11)}&to=${today}&group=day&venueId=${venue.id}`,
    );
    const chart = page.getByTestId("timeseries");
    await expect(chart.getByTestId("time-point").first()).toBeVisible();
    const widths = await chart
      .getByTestId("time-point")
      .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().width));
    expect(widths).toHaveLength(12);
    for (const width of widths) expect(width).toBeGreaterThanOrEqual(43.5);
    const text = await chart
      .locator("svg text")
      .first()
      .evaluate((el) => el.getBoundingClientRect().height);
    expect(text).toBeGreaterThanOrEqual(8); // chữ trục không co về vài px
    expect(await page.evaluate(noScrollX), "trang không cuộn ngang").toBe(true);
  } finally {
    await context.close();
  }
});
