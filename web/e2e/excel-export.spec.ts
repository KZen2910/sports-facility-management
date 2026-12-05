import {
  expect,
  request,
  test,
  type APIRequestContext,
  type Download,
  type Page,
} from "@playwright/test";
import { EXPORT_SHEET_NAMES, MAX_EXPORT_DAYS } from "../src/features/excel-export/constants";
import { ACCOUNTS, DEMO_PASSWORD, E2E_WEB_URL } from "./env";
import { vnDate } from "./support";
import { apiAs, bookHour, cancelBooking, findFreeHour, type FreeHour } from "./tour-support";
import { cellText, columnOf, findRow, numberAt, readWorkbook, sheetXml } from "./xlsx";

// Xuất báo cáo Excel (excel-export, roadmap bước 20). Chạy trên DB sports_facility_e2e, Quản lý là
// admin@demo.local (DEMO_READONLY_EMAILS rỗng trong playwright.config.ts nên KHÔNG phải tài khoản demo:
// số trong file khớp trang Tổng quan).
//
// Không phụ thuộc giờ chạy (CI chạy cả ban đêm) và không phụ thuộc dữ liệu seed theo giờ:
// - mọi URL có from / to TƯỜNG MINH (vnDate(-30)..vnDate(13) = 44 ngày ≤ 92); khoảng "luôn trống" dùng
//   2000-01-01..2000-01-31;
// - KHÔNG so số đơn / tiền với hằng số: luôn so với meta.total của GET /api/admin/bookings hoặc với API
//   tổng quan lấy cùng lúc;
// - dữ liệu cần thì tự tạo 2–13 ngày tới qua API (luôn cách hơn 24 giờ, huỷ được);
// - kỳ theo "hôm nay" (tháng này, 7 ngày gần nhất): nếu ngày VN đổi giữa hai lần đọc (23:59 → 00:00) thì
//   chạy lại cả bước một lần (retryIfDayRolled); test KHÔNG dùng giờ máy làm mốc so sánh số.
// - lỗi hạ tầng (422, 429, 503, gián đoạn) ép bằng page.route chỉ cho GET /api/admin/exports/bookings.
// Tổng số lần xuất thật khoảng 8 lần / lượt chạy, dưới giới hạn 10 lần / 15 phút ngay cả khi không nới.

test.setTimeout(90_000);
test.use({ storageState: ACCOUNTS.admin.file });

const EXPORT_API = /\/api\/admin\/exports\/bookings/;
const POISON_REASON = '=HYPERLINK("http://x.y","Bấm")';
const FROM = vnDate(-30);
const TO = vnDate(13);

const exportButton = (page: Page) =>
  page.getByRole("button", { name: /^(Xuất Excel|Đang tạo file…)$/ });

async function saveDownload(
  download: Download,
  testInfo: { outputPath(name: string): string },
): Promise<string> {
  const file = testInfo.outputPath(download.suggestedFilename());
  await download.saveAs(file);
  return file;
}

/** Bấm `trigger` và chờ tải xong; trả đường dẫn file đã lưu. */
async function downloadAfter(
  page: Page,
  testInfo: { outputPath(name: string): string },
  trigger: () => Promise<void>,
): Promise<{ file: string; name: string }> {
  const [download] = await Promise.all([page.waitForEvent("download"), trigger()]);
  return { file: await saveDownload(download, testInfo), name: download.suggestedFilename() };
}

/** Chạy lại `step` một lần nếu ngày VN đổi trong lúc chạy (kỳ tính theo "hôm nay"). */
async function retryIfDayRolled<T>(step: () => Promise<T>): Promise<T> {
  const before = vnDate(0);
  const result = await step();
  if (vnDate(0) === before) return result;
  return step();
}

async function adminGet<T>(api: APIRequestContext, url: string): Promise<T> {
  const response = await api.get(url);
  expect(response.status(), `GET ${url}`).toBe(200);
  return (await response.json()) as T;
}

type Fixture = {
  /** Cụm có đơn do test tạo (hoặc cụm đầu tiên nếu không tạo được). */
  venue: { id: number; slug: string };
  activeId: number | null;
  cancelledId: number | null;
  booked: FreeHour[];
};
const fixture: Fixture = {
  venue: { id: 0, slug: "" },
  activeId: null,
  cancelledId: null,
  booked: [],
};

test.beforeAll(async () => {
  const customer = await apiAs(E2E_WEB_URL, ACCOUNTS.customer.file);
  const admin = await apiAs(E2E_WEB_URL, ACCOUNTS.admin.file);
  try {
    const first = await findFreeHour(customer);
    const second = first ? await findFreeHour(customer, { skip: [first] }) : null;
    if (first) {
      fixture.activeId = await bookHour(customer, first);
      fixture.booked.push(first);
    }
    if (second) {
      const id = await bookHour(customer, second);
      fixture.booked.push(second);
      // Quản lý huỷ kèm lý do "độc" (công thức): file phải ghi nguyên văn là chữ (AC-04.3)
      const res = await admin.post(`/api/admin/bookings/${id}/cancel`, {
        data: { reason: POISON_REASON },
      });
      expect(res.status(), "Quản lý huỷ đơn kèm lý do độc").toBe(200);
      fixture.cancelledId = id;
    }
    const anyId = fixture.activeId ?? fixture.cancelledId;
    if (anyId !== null) {
      const { data } = await adminGet<{ data: Array<{ venue: { id: number; slug: string } }> }>(
        admin,
        `/api/admin/bookings?id=${anyId}`,
      );
      fixture.venue = data[0].venue;
    } else {
      const { data } = await adminGet<{ data: Array<{ id: number; slug: string }> }>(
        admin,
        "/api/admin/venues?pageSize=1",
      );
      fixture.venue = data[0];
    }
  } finally {
    await customer.dispose();
    await admin.dispose();
  }
});

test.afterAll(async () => {
  if (fixture.activeId === null) return;
  const customer = await apiAs(E2E_WEB_URL, ACCOUNTS.customer.file);
  try {
    await cancelBooking(customer, fixture.activeId);
  } finally {
    await customer.dispose();
  }
});

const listUrl = () => `/admin/bookings?from=${FROM}&to=${TO}&venueId=${fixture.venue.id}`;

/** Chờ danh sách đơn của trang trả về và đọc meta.total. */
async function openBookings(page: Page, url: string): Promise<number> {
  const responded = page.waitForResponse(
    (res) => /\/api\/admin\/bookings\?/.test(res.url()) && res.request().method() === "GET",
  );
  await page.goto(url);
  const body = (await (await responded).json()) as { meta: { total: number } };
  await expect(page.getByRole("heading", { level: 1, name: "Đơn đặt sân" })).toBeVisible();
  return body.meta.total;
}

test.describe("xuất từ /admin/bookings", () => {
  test("TC-M01 đúng tên file, 6 sheet, số dòng = tổng đơn, ô Thành tiền là số, không công thức", async ({
    page,
  }, testInfo) => {
    test.skip(fixture.activeId === null, "không còn ô trống 2–13 ngày tới để tạo đơn cho test");
    const total = await openBookings(page, listUrl());
    expect(total, "danh sách có đơn do test tạo").toBeGreaterThan(0);
    await expect(exportButton(page)).toBeEnabled();

    const { file, name } = await downloadAfter(page, testInfo, () => exportButton(page).click());
    expect(name).toBe(`bao-cao-dat-san_${fixture.venue.slug}_${FROM}_${TO}.xlsx`);
    await expect(page.getByText("Đã tải file Excel").first()).toBeVisible();

    const { sheets, buffer } = await readWorkbook(file);
    expect(sheets.map((s) => s.name)).toEqual([...EXPORT_SHEET_NAMES]);
    const list = sheets[5];
    expect(list.rowCount - 1, "số dòng sheet Danh sách đơn = tổng đơn trang báo").toBe(total);
    const money = columnOf(list, "Thành tiền");
    expect(typeof list.getRow(2).getCell(money).value).toBe("number");
    expect(list.getRow(2).getCell(columnOf(list, "Ngày")).value).toBeInstanceOf(Date);
    for (let index = 1; index <= 6; index += 1) {
      const xml = await sheetXml(buffer, index);
      expect(xml, `sheet ${index} không có công thức`).not.toContain("<f>");
      expect(xml, `sheet ${index} không có ô kiểu công thức-chuỗi`).not.toContain('t="str"');
    }
  });

  test("TC-M15 lý do huỷ '=HYPERLINK(…)' được ghi nguyên văn là chữ, không công thức", async ({
    page,
  }, testInfo) => {
    test.skip(fixture.cancelledId === null, "không tạo được đơn để huỷ");
    await openBookings(page, listUrl());
    const { file } = await downloadAfter(page, testInfo, () => exportButton(page).click());
    const { sheets } = await readWorkbook(file);
    const list = sheets[5];
    // "Mã đơn" là ô số: findRow so theo chữ của ô nên "123" khớp số 123
    const target = findRow(list, columnOf(list, "Mã đơn"), String(fixture.cancelledId));
    expect(target, "đơn đã huỷ có trong file").toBeDefined();
    if (!target) return;
    const reason = target.getCell(columnOf(list, "Lý do huỷ"));
    expect(cellText(reason)).toBe(POISON_REASON);
    expect(
      typeof reason.value === "object" && reason.value !== null && "formula" in reason.value,
    ).toBe(false);
    expect(cellText(target.getCell(columnOf(list, "Trạng thái")))).toBe("Đã huỷ");
    expect(cellText(target.getCell(columnOf(list, "Người huỷ")))).toMatch(/^Quản lý/);
  });

  test("TC-M07 khoảng không có đơn: tải được, danh sách chỉ có dòng tiêu đề, sheet ngày đủ 31 dòng", async ({
    page,
  }, testInfo) => {
    await openBookings(page, "/admin/bookings?from=2000-01-01&to=2000-01-31");
    await expect(page.getByText("Không có đơn nào phù hợp bộ lọc")).toBeVisible();
    await expect(exportButton(page)).toBeEnabled();
    const { file } = await downloadAfter(page, testInfo, () => exportButton(page).click());
    const { sheets } = await readWorkbook(file);
    expect(sheets[5].rowCount).toBe(1);
    const info = sheets[0];
    const infoTexts = Array.from({ length: info.rowCount }, (_, i) =>
      cellText(info.getRow(i + 1).getCell(2)),
    );
    expect(infoTexts).toContain("0 đơn");
    const daily = sheets[1];
    expect(daily.rowCount).toBe(1 + 31 + 1);
    const totalRow = daily.getRow(daily.rowCount);
    expect(cellText(totalRow.getCell(1))).toBe("Tổng");
    expect(numberAt(totalRow, columnOf(daily, "Số đơn"))).toBe(0);
    expect(numberAt(totalRow, columnOf(daily, "Doanh thu"))).toBe(0);
  });

  test("TC-M05 URL có id / recurringId / customerId: nút khoá kèm gợi ý, không gọi API xuất; bỏ tham số thì bật", async ({
    page,
  }) => {
    const exportCalls: string[] = [];
    page.on("request", (req) => EXPORT_API.test(req.url()) && exportCalls.push(req.url()));
    for (const query of ["id=1", "recurringId=1", "customerId=1"]) {
      await page.goto(`/admin/bookings?${query}`);
      await expect(page.getByRole("heading", { level: 1, name: "Đơn đặt sân" })).toBeVisible();
      await expect(exportButton(page)).toBeDisabled();
      await expect(page.getByText("Bỏ lọc theo mã đơn / chuỗi để xuất Excel")).toBeVisible();
    }
    await openBookings(page, "/admin/bookings?from=2000-01-01&to=2000-01-31");
    await expect(exportButton(page)).toBeEnabled();
    expect(exportCalls).toEqual([]);
  });
});

test.describe("xuất từ hộp ở /admin", () => {
  async function openDialog(page: Page, url = "/admin") {
    await page.goto(url);
    await expect(page.getByRole("heading", { level: 1, name: "Tổng quan" })).toBeVisible();
    await page.getByRole("button", { name: "Xuất Excel" }).click();
    const dialog = page.getByRole("dialog", { name: "Xuất báo cáo Excel" });
    await expect(dialog).toBeVisible();
    return dialog;
  }

  test("TC-M02 '7 ngày gần nhất': 'Trung bình' của sheet Lấp đầy = số 'Lấp đầy trung bình' trên trang", async ({
    page,
  }, testInfo) => {
    await retryIfDayRolled(async () => {
      const dialog = await openDialog(page);
      const shown = await page
        .getByText(/Lấp đầy trung bình \d+%/)
        .first()
        .textContent();
      const percent = Number(/(\d+)%/.exec(shown ?? "")?.[1]);
      const occupancy = await adminGet<{ data: { total: { rate: number | null } } }>(
        page.request,
        "/api/admin/dashboard/occupancy?range=7",
      );

      await dialog.getByLabel("Kỳ").selectOption("last7");
      const { file } = await downloadAfter(page, testInfo, () =>
        dialog.getByRole("button", { name: "Xuất", exact: true }).click(),
      );
      await expect(dialog).toBeHidden();

      const { sheets } = await readWorkbook(file);
      const sheet = sheets[4];
      const average = findRow(sheet, 1, "Trung bình");
      expect(average, "dòng Trung bình").toBeDefined();
      if (!average) return;
      const text = cellText(average.getCell(4));
      const rate = text === "Đóng cửa" ? 0 : numberAt(average, 4);
      expect(rate).toBe(percent);
      expect(rate).toBe(occupancy.data.total.rate ?? 0);
    });
  });

  test("TC-M03 'Tháng này': dòng Tổng của sheet 2, 3, 4 = số của API tổng quan (cùng lúc)", async ({
    page,
  }, testInfo) => {
    await retryIfDayRolled(async () => {
      const revenue = await adminGet<{
        data: { periods: Array<{ key: string; amount: string; count: number }> };
      }>(page.request, "/api/admin/dashboard/revenue");
      const month = revenue.data.periods.find((p) => p.key === "month");
      expect(month, "kỳ tháng của API").toBeDefined();
      if (!month) return;

      const dialog = await openDialog(page);
      expect(await dialog.getByLabel("Kỳ").inputValue()).toBe("month");
      const { file } = await downloadAfter(page, testInfo, () =>
        dialog.getByRole("button", { name: "Xuất", exact: true }).click(),
      );
      const { sheets } = await readWorkbook(file);
      for (const index of [1, 2, 3]) {
        const sheet = sheets[index];
        const total = findRow(sheet, 1, "Tổng");
        expect(total, `dòng Tổng của sheet ${sheet.name}`).toBeDefined();
        if (!total) continue;
        expect(numberAt(total, columnOf(sheet, "Doanh thu")), sheet.name).toBe(
          Number(month.amount),
        );
        expect(numberAt(total, columnOf(sheet, "Số đơn")), sheet.name).toBe(month.count);
      }
    });
  });

  test("TC-M04 /admin?venueId=<id>: hộp chọn sẵn cụm; sheet theo cụm có đúng 1 dòng cụm", async ({
    page,
  }, testInfo) => {
    const dialog = await openDialog(page, `/admin?venueId=${fixture.venue.id}`);
    await expect(dialog.getByLabel("Cụm sân")).toHaveValue(String(fixture.venue.id));
    const { file } = await downloadAfter(page, testInfo, () =>
      dialog.getByRole("button", { name: "Xuất", exact: true }).click(),
    );
    const { sheets } = await readWorkbook(file);
    // tiêu đề + 1 cụm + dòng Tổng
    expect(sheets[2].rowCount).toBe(3);
  });

  test("TC-M06 Tuỳ chọn sai: lỗi theo ô đúng câu, 0 request xuất, hộp vẫn mở", async ({ page }) => {
    const exportCalls: string[] = [];
    page.on("request", (req) => EXPORT_API.test(req.url()) && exportCalls.push(req.url()));
    const dialog = await openDialog(page);
    await dialog.getByLabel("Kỳ").selectOption("custom");
    const fill = async (from: string, to: string) => {
      await dialog.getByLabel("Từ ngày").fill(from);
      await dialog.getByLabel("Đến ngày").fill(to);
      await dialog.getByRole("button", { name: "Xuất", exact: true }).click();
    };

    await fill("2026-11-10", "2026-11-09");
    await expect(dialog.getByText("Ngày kết thúc phải từ ngày bắt đầu trở đi")).toBeVisible();
    await expect(dialog.getByLabel("Đến ngày")).toHaveAttribute("aria-invalid", "true");

    await fill("2026-01-01", "2026-04-04"); // 94 ngày
    await expect(dialog.getByText(`Chỉ xuất tối đa ${MAX_EXPORT_DAYS} ngày một lần`)).toBeVisible();

    await fill("1999-12-31", "2000-01-05");
    await expect(dialog.getByText("Ngày không hợp lệ")).toBeVisible();

    await expect(dialog).toBeVisible();
    expect(exportCalls).toEqual([]);
  });

  test("TC-M18 chỉ bàn phím: Enter mở hộp, focus vào ô Kỳ, Esc trả focus về nút, xuất bằng Enter", async ({
    page,
  }, testInfo) => {
    await page.goto("/admin");
    await expect(page.getByRole("heading", { level: 1, name: "Tổng quan" })).toBeVisible();
    const trigger = page.getByRole("button", { name: "Xuất Excel" });
    await trigger.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Xuất báo cáo Excel" });
    await expect(dialog.getByLabel("Kỳ")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();

    await page.keyboard.press("Enter");
    await expect(dialog.getByLabel("Kỳ")).toBeFocused();
    await dialog.getByLabel("Kỳ").selectOption("last30");
    await dialog.getByRole("button", { name: "Xuất", exact: true }).focus();
    const { name } = await downloadAfter(page, testInfo, () => page.keyboard.press("Enter"));
    expect(name).toMatch(/^bao-cao-dat-san_\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}\.xlsx$/);
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
  });
});

test.describe("lỗi và gián đoạn (mock GET /api/admin/exports/bookings)", () => {
  const BODY_ERROR = (code: string) => ({
    status:
      code === "SERVER_BUSY"
        ? 503
        : code === "FORBIDDEN"
          ? 403
          : code === "VENUE_NOT_FOUND"
            ? 404
            : code === "EXPORT_TOO_LARGE"
              ? 422
              : 429,
    contentType: "application/json",
    body: JSON.stringify({ error: { code, message: "message của API" } }),
  });

  async function setup(page: Page) {
    const downloads: string[] = [];
    page.on("download", (d) => downloads.push(d.suggestedFilename()));
    await openBookings(page, "/admin/bookings?from=2000-01-01&to=2000-01-31");
    await expect(exportButton(page)).toBeEnabled();
    return downloads;
  }

  test("TC-M08 / M09 mỗi mã lỗi hiện đúng câu tiếng Việt, không có mã HTTP, không có download, nút mở lại", async ({
    page,
  }) => {
    const downloads = await setup(page);
    const cases: Array<[string, string]> = [
      [
        "EXPORT_TOO_LARGE",
        "Quá nhiều đơn để xuất (tối đa 50.000), vui lòng thu hẹp khoảng ngày hoặc lọc theo cụm",
      ],
      ["TOO_MANY_REQUESTS", "Bạn xuất file quá nhiều lần, vui lòng thử lại sau 15 phút"],
      ["EXPORT_IN_PROGRESS", "Đang tạo một file khác, vui lòng chờ xong"],
      ["SERVER_BUSY", "Hệ thống đang bận, vui lòng thử lại"],
      ["VENUE_NOT_FOUND", "Không tìm thấy cụm sân"],
      ["FORBIDDEN", "Bạn không có quyền xuất báo cáo"],
    ];
    for (const [code, message] of cases) {
      await page.route(EXPORT_API, (route) => route.fulfill(BODY_ERROR(code)));
      await exportButton(page).click();
      const toast = page.locator("[data-sonner-toast]").filter({ hasText: message });
      await expect(toast.first(), code).toBeVisible();
      await expect(toast.first()).not.toContainText(/\b(400|403|404|422|429|503)\b/);
      await expect(exportButton(page)).toBeEnabled();
      await page.unroute(EXPORT_API);
    }
    expect(downloads).toEqual([]);
  });

  test("TC-M10 lỗi 500 (HTML) và lỗi mạng → câu chung; 'Thử lại' (không mock) tải thành công", async ({
    page,
  }) => {
    const downloads = await setup(page);
    const generic = "Không xuất được file, vui lòng thử lại";
    await page.route(EXPORT_API, (route) =>
      route.fulfill({ status: 500, contentType: "text/html", body: "<html>lỗi</html>" }),
    );
    await exportButton(page).click();
    await expect(
      page.locator("[data-sonner-toast]").filter({ hasText: generic }).first(),
    ).toBeVisible();
    await expect(page.locator("[data-sonner-toast]").first()).not.toContainText("500");

    await page.unroute(EXPORT_API);
    await page.route(EXPORT_API, (route) => route.abort("failed"));
    await exportButton(page).click();
    await expect(
      page
        .locator("[data-sonner-toast]")
        .getByText(/Không kết nối được|Không xuất được file/)
        .first(),
    ).toBeVisible();

    await page.unroute(EXPORT_API);
    // Toast đang ở trên cùng (sonner xếp chồng: toast cũ nằm sau, không bấm được)
    const toast = page.locator('[data-sonner-toast][data-front="true"]');
    await expect(toast).toContainText(/Không kết nối được|Không xuất được file/);
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      toast.getByRole("button", { name: "Thử lại" }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/\.xlsx$/);
    expect(downloads).toHaveLength(1);
  });

  test("TC-M11 file bị cắt giữa chừng (không có phần kết thúc zip) → 'Xuất file bị gián đoạn', không download", async ({
    page,
  }) => {
    const downloads = await setup(page);
    await page.route(EXPORT_API, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        body: Buffer.alloc(100, 1),
      }),
    );
    await exportButton(page).click();
    await expect(
      page
        .locator("[data-sonner-toast]")
        .filter({ hasText: "Xuất file bị gián đoạn, vui lòng thử lại" })
        .first(),
    ).toBeVisible();
    await expect(exportButton(page)).toBeEnabled();
    expect(downloads).toEqual([]);
  });

  test("TC-M13 giữ phản hồi 1 giây, bấm đúp: đúng 1 request, 'Đang tạo file…' khoá + aria-busy, xong có toast", async ({
    page,
  }) => {
    await setup(page);
    const calls: string[] = [];
    await page.route(EXPORT_API, async (route) => {
      calls.push(route.request().url());
      const response = await route.fetch();
      await new Promise((resolve) => setTimeout(resolve, 1000));
      await route.fulfill({ response });
    });
    const button = exportButton(page);
    const downloaded = page.waitForEvent("download");
    await button.dblclick();
    await expect(button).toHaveText("Đang tạo file…");
    await expect(button).toBeDisabled();
    await expect(button).toHaveAttribute("aria-busy", "true");
    await downloaded;
    await expect(page.getByText("Đã tải file Excel").first()).toBeVisible();
    await expect(button).toHaveText("Xuất Excel");
    await expect(button).toBeEnabled();
    expect(calls).toHaveLength(1);
  });

  test("TC-M14 rời trang khi đang tạo file: request bị huỷ, không toast lỗi, không download", async ({
    page,
  }) => {
    const downloads = await setup(page);
    let held = false;
    await page.route(EXPORT_API, async (route) => {
      held = true;
      // Giữ phản hồi 5 giây (không trả): trang rời đi trước đó
      await new Promise((resolve) => setTimeout(resolve, 5000));
      await route.abort().catch(() => undefined);
    });
    const failed = page.waitForEvent("requestfailed", {
      predicate: (request) => EXPORT_API.test(request.url()),
      timeout: 4000,
    });
    await exportButton(page).click();
    await expect.poll(() => held).toBe(true);
    // Điều hướng phía client (không tải lại trang): chỉ cleanup của hook mới huỷ được request
    await page
      .getByRole("navigation", { name: "Menu quản trị" })
      .getByRole("link", { name: "Công việc" })
      .click();
    await expect(page).toHaveURL(/\/admin\/tasks$/);
    await failed;
    // Không dùng getByRole("alert"): Next.js tự chèn route announcer (role="alert") khi điều hướng
    await expect(page.locator("[data-sonner-toast]")).toHaveCount(0);
    await expect(page.getByText("Đã tải file Excel")).toHaveCount(0);
    expect(downloads).toEqual([]);
  });
});

test.describe("hết phiên", () => {
  test("TC-M12 xoá cookie rồi bấm Xuất Excel → /login?next=<URL có bộ lọc>; đăng nhập lại quay về đúng URL", async ({
    page,
    context,
  }) => {
    const url = listUrl();
    await openBookings(page, url);
    await expect(exportButton(page)).toBeEnabled();
    await context.clearCookies();
    await exportButton(page).click();
    await expect(page).toHaveURL(/\/login\?next=/);
    expect(new URL(page.url()).searchParams.get("next")).toBe(url);

    await page.getByLabel("Email").fill(ACCOUNTS.admin.email);
    await page.getByLabel("Mật khẩu", { exact: true }).fill(DEMO_PASSWORD);
    await page.getByRole("button", { name: "Đăng nhập" }).click();
    await expect(page).toHaveURL((u) => `${u.pathname}${u.search}` === url);
  });
});

test.describe("quyền", () => {
  test("TC-M16 nhân viên và khách không thấy nút; API: nhân viên, khách 403, chưa đăng nhập 401", async ({
    browser,
  }) => {
    const path = `/api/admin/exports/bookings?from=${FROM}&to=${TO}`;
    const staff = await browser.newContext({
      baseURL: E2E_WEB_URL,
      storageState: ACCOUNTS.staff.file,
    });
    const staffPage = await staff.newPage();
    await staffPage.goto("/staff");
    await expect(staffPage.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(staffPage.getByRole("button", { name: "Xuất Excel" })).toHaveCount(0);
    expect((await staff.request.get(path)).status()).toBe(403);
    await staff.close();

    const customer = await browser.newContext({
      baseURL: E2E_WEB_URL,
      storageState: ACCOUNTS.customer.file,
    });
    const customerPage = await customer.newPage();
    await customerPage.goto("/account/bookings");
    await expect(customerPage.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(customerPage.getByRole("button", { name: "Xuất Excel" })).toHaveCount(0);
    const forbidden = await customer.request.get(path);
    expect(forbidden.status()).toBe(403);
    expect(forbidden.headers()["content-type"]).toContain("application/json");
    await customer.close();

    // storageState rỗng: request.newContext trong test kế thừa `use.storageState` (phiên Quản lý)
    const guest = await request.newContext({
      baseURL: E2E_WEB_URL,
      storageState: { cookies: [], origins: [] },
    });
    expect((await guest.get(path)).status()).toBe(401);
    await guest.dispose();
  });
});

test.describe("điện thoại 375px", () => {
  test.use({ viewport: { width: 375, height: 667 } });

  test("TC-M17 /admin/bookings: nút Xuất Excel cùng hàng 'Bộ lọc', cao ≥ 44px, không cuộn ngang, tải được", async ({
    page,
  }, testInfo) => {
    await openBookings(page, "/admin/bookings?from=2000-01-01&to=2000-01-31");
    const filter = page.getByRole("button", { name: /^Bộ lọc/ });
    const button = exportButton(page);
    await expect(button).toBeEnabled();
    const [f, b] = [await filter.boundingBox(), await button.boundingBox()];
    expect(f && b && Math.abs(f.y - b.y) < 8, "cùng hàng").toBe(true);
    expect(b?.height ?? 0).toBeGreaterThanOrEqual(44);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    const { name } = await downloadAfter(page, testInfo, () => button.click());
    expect(name).toMatch(/\.xlsx$/);
  });

  test("TC-M17 /admin: hộp rộng gần toàn màn hình, không cuộn ngang, tải được", async ({
    page,
  }, testInfo) => {
    await page.goto("/admin");
    await expect(page.getByRole("heading", { level: 1, name: "Tổng quan" })).toBeVisible();
    await page.getByRole("button", { name: "Xuất Excel" }).click();
    const dialog = page.getByRole("dialog", { name: "Xuất báo cáo Excel" });
    const box = await dialog.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThan(375 - 40);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    const { name } = await downloadAfter(page, testInfo, () =>
      dialog.getByRole("button", { name: "Xuất", exact: true }).click(),
    );
    expect(name).toMatch(/\.xlsx$/);
  });
});
