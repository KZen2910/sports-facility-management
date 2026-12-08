import { readFile } from "node:fs/promises";
import {
  expect,
  request,
  test,
  type APIRequestContext,
  type Page,
  type TestInfo,
} from "@playwright/test";
import { ACCOUNTS, DEMO_PASSWORD, E2E_WEB_URL } from "./env";
import {
  BASE_RULES,
  DAY_NAMES,
  PRICE_COL,
  addCourt,
  createImportVenue,
  editWorkbook,
  vnClock,
  type EditSheet,
  type ImportVenue,
} from "./import-support";
import { vnDate } from "./support";
import { apiAs, bookHour, cancelBooking } from "./tour-support";
import { cellText, readWorkbook } from "./xlsx";

// Nhập sân con và bảng giá từ Excel (excel-import, roadmap bước 21). Chạy ở cả 2 project (máy tính và
// 375px). Quản lý là admin@demo.local, KHÔNG phải tài khoản demo (DEMO_READONLY_EMAILS rỗng, QA-10): nhánh
// demo thật do test tích hợp của API kiểm, ở đây mô phỏng 403 bằng page.route (TC-L03).
//
// Độc lập giờ chạy và dữ liệu seed:
// - [V] mỗi test tự dựng CỤM RIÊNG qua API (tên + slug ngẫu nhiên, 06:00 – 23:00, 2 sân, 3 khung / ngày);
//   mọi số lấy từ dữ liệu vừa dựng, không dùng "Sân 1" của seed;
// - [C] hết hạn bản xem trước bằng page.clock, không chờ thật; giờ hiển thị so với expiresAt đổi sang giờ VN;
// - [B] đơn thử đặt ở vnDate(3) / vnDate(2) (luôn > 24 giờ);
// - [Z] cặp múi giờ trình duyệt; [M] lỗi hạ tầng ép bằng page.route chỉ cho POST /preview và /confirm
//   (hoặc GET cụm); [D] demo mô phỏng.
// Tổng số lần xem trước + xác nhận thật của một lượt chạy < 20 / 15 phút (limiter nới sẵn bằng E2E_RELAX).
// Bẫy đã gặp ở bước 20: dùng storageState rỗng cho người chưa đăng nhập; không dùng getByRole("alert") sau
// khi điều hướng (Next route announcer); bấm nút trong toast sonner qua [data-sonner-toast][data-front="true"].

test.setTimeout(90_000);
test.use({ storageState: ACCOUNTS.admin.file });

const IMPORT_API_CONFIRM = /\/api\/admin\/imports\/confirm$/;
const IMPORT_API_PREVIEW = /\/api\/admin\/imports\/venues\/\d+\/preview$/;
const NO_SESSION = { cookies: [], origins: [] };

let admin: APIRequestContext;
let venue: ImportVenue;

test.beforeEach(async () => {
  admin = await apiAs(E2E_WEB_URL, ACCOUNTS.admin.file);
  venue = await createImportVenue(admin);
});
test.afterEach(async () => {
  // Dọn: ngừng hoạt động cụm vừa dựng để không lẫn vào danh sách công khai / admin của spec khác
  await admin.patch(`/api/admin/venues/${venue.id}/status`, { data: { isActive: false } });
  await admin.dispose();
});

// ---------- Hàm dùng chung ----------

const main = (page: Page) => page.getByRole("main");
// exact: true – nếu không, getByLabel khớp cả <section aria-labelledby> của heading "2. Chọn file đã sửa" (strict mode).
const fileInput = (page: Page) => page.getByLabel("Chọn file", { exact: true });
const frontToast = (page: Page) => page.locator('[data-sonner-toast][data-front="true"]');

async function openImport(page: Page): Promise<void> {
  await page.goto(`/admin/import?venueId=${venue.id}`);
  await expect(page.getByRole("heading", { level: 1, name: "Nhập từ Excel" })).toBeVisible();
  await expect(main(page).getByText(venue.name)).toBeVisible();
}

async function downloadTemplate(page: Page, info: TestInfo): Promise<string> {
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Tải file mẫu" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe(`mau-nhap_${venue.slug}.xlsx`);
  const file = info.outputPath(download.suggestedFilename());
  await download.saveAs(file);
  return file;
}

async function chooseFile(
  page: Page,
  file: string | { name: string; mimeType: string; buffer: Buffer },
) {
  await fileInput(page).setInputFiles(file);
}

/** Dòng 2.. của sheet Bảng giá thuộc sân `courtName`. */
function priceRowsOf(sheet: EditSheet, courtName: string): number[] {
  const rows: number[] = [];
  for (let i = 2; i <= sheet.rowCount; i += 1) {
    if (cellText(sheet.getRow(i).getCell(PRICE_COL.court) as never) === courtName) rows.push(i);
  }
  return rows;
}

const bumpPrice = (sheet: EditSheet, row: number, by: number) => {
  const cell = sheet.getRow(row).getCell(PRICE_COL.price);
  cell.value = Number(cell.value) + by;
};

/** File đổi giá đúng 1 ô của "Sân 1". */
async function editedOneCell(page: Page, info: TestInfo): Promise<string> {
  const template = await downloadTemplate(page, info);
  return editWorkbook(template, info.outputPath("mot-o.xlsx"), ({ prices }) => {
    const [first] = priceRowsOf(prices, "Sân 1");
    bumpPrice(prices, first, 10_000);
  });
}

async function confirmImport(page: Page, options: { demo?: boolean } = {}): Promise<void> {
  // Chế độ demo: nút có aria-disabled="true" (không disabled) nên Playwright chờ vô hạn nếu không force
  await page
    .getByRole("button", { name: "Xác nhận nhập" })
    .click(options.demo ? { force: true } : undefined);
  await page.getByRole("alertdialog").getByRole("button", { name: "Xác nhận nhập" }).click();
}

/**
 * Lấy `expiresAt` của bản xem trước. Đọc body ngay trong route handler (route.fetch) vì đọc qua
 * waitForResponse sau khi trang đã xử lý thêm request khác dễ gặp "Request content was evicted from
 * inspector cache". Gọi TRƯỚC khi chọn file; await kết quả sau đó.
 */
function captureExpiresAt(page: Page): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    void page.route(IMPORT_API_PREVIEW, async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      try {
        const response = await route.fetch();
        const body = (await response.json()) as { data?: { expiresAt?: string } };
        await route.fulfill({ response, json: body });
        if (body.data?.expiresAt) resolve(body.data.expiresAt);
        else reject(new Error("Phản hồi xem trước không có expiresAt"));
      } catch (error) {
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  });
}

// ---------- TC-L01 .. L06 ----------

test("TC-L01 luồng chính: từ Bảng giá → tải mẫu → đổi 1 ô → xem trước → xác nhận → Xem bảng giá [V]", async ({
  page,
}, info) => {
  await page.goto(`/admin/pricing?venueId=${venue.id}`);
  await main(page).getByRole("link", { name: "Nhập từ Excel" }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/import\\?venueId=${venue.id}$`));

  const template = await downloadTemplate(page, info);
  const { sheets } = await readWorkbook(template);
  expect(sheets.map((s) => s.name)).toEqual(["Hướng dẫn", "Sân con", "Bảng giá"]);
  const prices = sheets.find((s) => s.name === "Bảng giá");
  expect(prices?.rowCount).toBe(1 + 2 * 7 * BASE_RULES.length); // số khung khớp dữ liệu vừa dựng

  const edited = await editWorkbook(template, info.outputPath("sua.xlsx"), ({ prices: sheet }) => {
    bumpPrice(sheet, priceRowsOf(sheet, "Sân 1")[0], 10_000);
  });
  await chooseFile(page, edited);
  await expect(
    main(page).getByText("Thay bảng giá của 1 sân con (", { exact: false }),
  ).toBeVisible();
  await expect(main(page).getByText("1 sân con giữ nguyên")).toBeVisible();

  await confirmImport(page);
  await expect(main(page).getByText("Đã nhập: bảng giá của 1 sân con")).toBeVisible();
  await main(page).getByRole("link", { name: "Xem bảng giá" }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/pricing\\?venueId=${venue.id}$`));

  const court = venue.courts[0];
  const table = await (await admin.get(`/api/admin/courts/${court.id}/price-rules`)).json();
  const monday = (
    table as {
      data: { days: Array<{ dayOfWeek: number; rules: Array<{ pricePerHour: string }> }> };
    }
  ).data.days.find((d) => d.dayOfWeek === 1);
  expect(Number(monday?.rules[0].pricePerHour)).toBe(BASE_RULES[0].pricePerHour + 10_000);
});

test("TC-L02 file lỗi: báo từng dòng theo sheet – dòng – cột, sửa rồi chọn lại thì hết lỗi [V]", async ({
  page,
}, info) => {
  await openImport(page);
  const template = await downloadTemplate(page, info);
  const broken = await editWorkbook(template, info.outputPath("loi.xlsx"), ({ prices }) => {
    const rows = priceRowsOf(prices, "Sân 1");
    prices.getRow(rows[0]).getCell(PRICE_COL.price).value = 5000;
    prices.getRow(rows[1]).getCell(PRICE_COL.start).value = "17:15";
    prices.getRow(rows[2]).getCell(PRICE_COL.court).value = "Sân 9";
  });
  await chooseFile(page, broken);
  await expect(
    main(page).getByText("Có 3 dòng lỗi, chưa nhập được. Sửa trong Excel rồi tải lại file"),
  ).toBeVisible();
  await expect(main(page).getByText("Giá mỗi giờ").first()).toBeVisible();
  await expect(main(page).getByText("Bắt đầu").first()).toBeVisible();
  await expect(main(page).getByText(/Sân 9/).first()).toBeVisible();
  await expect(main(page).getByText("Dòng", { exact: false }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Xác nhận nhập" })).toBeDisabled();

  await chooseFile(page, await editedOneCell(page, info));
  await expect(main(page).getByText("Thay bảng giá của 1 sân con", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "Xác nhận nhập" })).toBeEnabled();
});

test("TC-L03 Quản lý demo (mô phỏng): bấm xác nhận → toast 403, dữ liệu không đổi [D]", async ({
  page,
}, info) => {
  await openImport(page);
  // Xem trước thật nhưng đổi cờ readOnly (API trả true cho tài khoản demo): giao diện vào chế độ demo ngay
  await page.route(IMPORT_API_PREVIEW, async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as { data: Record<string, unknown> };
    await route.fulfill({ response, json: { ...body, data: { ...body.data, readOnly: true } } });
  });
  await page.route(IMPORT_API_CONFIRM, (route) =>
    route.fulfill({
      status: 403,
      contentType: "application/json",
      body: JSON.stringify({ error: { code: "DEMO_ACCOUNT_READONLY", message: "x" } }),
    }),
  );
  await chooseFile(page, await editedOneCell(page, info));
  await expect(main(page).getByText("Bản demo: chỉ xem trước").first()).toBeVisible();
  await expect(page.getByRole("button", { name: /Xác nhận nhập/ })).toHaveAttribute(
    "aria-disabled",
    "true",
  );
  await confirmImport(page, { demo: true });
  await expect(frontToast(page)).toContainText(
    "Tài khoản demo chỉ xem trước được, không nhập dữ liệu",
  );
  await expect(main(page).getByText("Bản demo: chỉ xem trước").first()).toBeVisible();
  const button = page.getByRole("button", { name: /Xác nhận nhập/ });
  await expect(button).toHaveAttribute("aria-disabled", "true");
  const table = (await (
    await admin.get(`/api/admin/courts/${venue.courts[0].id}/price-rules`)
  ).json()) as {
    data: { days: Array<{ dayOfWeek: number; rules: Array<{ pricePerHour: string }> }> };
  };
  expect(Number(table.data.days.find((d) => d.dayOfWeek === 1)?.rules[0].pricePerHour)).toBe(
    100_000,
  );
});

test("TC-L04 file sai: đuôi, quá lớn, hỏng, rỗng [V]", async ({ page }, info) => {
  await openImport(page);
  const mime = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  const message = (text: string) => main(page).getByText(text, { exact: false });
  // Gợi ý "Chỉ nhận file .xlsx theo mẫu · tối đa 1 MB" luôn hiện dưới ô chọn file: dùng exact để chỉ khớp thông báo lỗi
  const notXlsx = main(page).getByText("Chỉ nhận file .xlsx theo mẫu", { exact: true });

  await chooseFile(page, { name: "csv.xlsx", mimeType: mime, buffer: Buffer.from("a,b\n1,2\n") });
  await expect(notXlsx).toBeVisible();
  await expect(page.getByRole("button", { name: "Xác nhận nhập" })).toHaveCount(0);

  let called = 0;
  page.on("request", (r) => IMPORT_API_PREVIEW.test(r.url()) && (called += 1));
  await chooseFile(page, {
    name: "lon.xlsx",
    mimeType: mime,
    buffer: Buffer.alloc(1.1 * 1024 * 1024),
  });
  await expect(message("File quá lớn (tối đa 1 MB)")).toBeVisible();
  await chooseFile(page, {
    name: "cu.xls",
    mimeType: "application/vnd.ms-excel",
    buffer: Buffer.from("x"),
  });
  await expect(notXlsx).toBeVisible();
  expect(called, "kiểm sớm không gọi API").toBe(0);

  const template = await downloadTemplate(page, info);
  const whole = await readFile(template);
  await chooseFile(page, {
    name: "hong.xlsx",
    mimeType: mime,
    buffer: whole.subarray(0, Math.floor(whole.length / 2)),
  });
  await expect(
    message("Không đọc được file, vui lòng lưu lại bằng Excel rồi thử lại"),
  ).toBeVisible();

  const empty = await editWorkbook(template, info.outputPath("rong.xlsx"), ({ courts, prices }) => {
    // Xoá giá trị từng ô thay vì spliceRows: exceljs không xoá dòng trên sheet có data validation
    for (const sheet of [courts, prices]) {
      for (let r = 2; r <= sheet.rowCount; r += 1) {
        for (let c = 1; c <= 6; c += 1) sheet.getRow(r).getCell(c).value = null;
      }
    }
  });
  await chooseFile(page, empty);
  await expect(message("File không có dữ liệu để nhập")).toBeVisible();
  await page.getByRole("button", { name: "Chọn file khác" }).click({ trial: true });
});

test("TC-L05 không thay đổi: chọn lại đúng file mẫu [V]", async ({ page }, info) => {
  await openImport(page);
  await chooseFile(page, await downloadTemplate(page, info));
  await expect(
    main(page).getByText("File không có thay đổi nào so với dữ liệu hiện tại").first(),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Xác nhận nhập" })).toBeDisabled();
});

test("TC-L06 thêm Sân 3 có khoảng thiếu giá → cảnh báo, nhập xong có sân mới [V]", async ({
  page,
}, info) => {
  await openImport(page);
  const template = await downloadTemplate(page, info);
  const file = await editWorkbook(template, info.outputPath("san3.xlsx"), ({ courts, prices }) => {
    courts.addRow(["Sân 3", venue.sportName]);
    DAY_NAMES.forEach((day, index) => {
      const sunday = index === 6;
      prices.addRow(["Sân 3", day, "06:00", "17:00", 200_000]);
      prices.addRow(["Sân 3", day, "17:00", sunday ? "21:00" : "23:00", 300_000]);
    });
  });
  await chooseFile(page, file);
  const card = main(page).locator("article", { hasText: "Sân 3" });
  await expect(card.getByText("Mới", { exact: true })).toBeVisible();
  await expect(card.getByText("Sân 3 – Chủ nhật: Chưa có giá 21:00 – 23:00")).toBeVisible();
  await confirmImport(page);
  await expect(
    main(page).getByText("Đã nhập: 1 sân con mới, bảng giá của 1 sân con"),
  ).toBeVisible();

  await page.goto(`/admin/venues/${venue.id}`);
  await expect(page.getByText("Sân 3", { exact: true }).first()).toBeVisible();
  const detail = (await (await admin.get(`/api/admin/venues/${venue.id}`)).json()) as {
    data: { courts: Array<{ name: string; isActive: boolean }> };
  };
  expect(detail.data.courts.find((c) => c.name === "Sân 3")?.isActive).toBe(true);
});

// ---------- TC-L07 .. L10 ----------

test("TC-L07 hết hạn: còn ≤ 5 phút đổi màu amber, qua 30 phút → câu hết hạn, về bước 2 [C]", async ({
  page,
}, info) => {
  await page.clock.install({ time: new Date() });
  await openImport(page);
  const file = await editedOneCell(page, info);
  const expiresAt = captureExpiresAt(page);
  await chooseFile(page, file);
  const note = main(page).getByText(`Bản xem trước hết hạn lúc ${vnClock(await expiresAt)}`);
  await expect(note).toBeVisible();
  await expect(note).not.toHaveClass(/amber/);
  await page.clock.fastForward(26 * 60_000);
  await expect(note).toHaveClass(/amber/);
  await page.clock.fastForward(5 * 60_000);
  await expect(frontToast(page)).toContainText("Bản xem trước đã hết hạn, vui lòng tải lại file");
  await expect(page.getByRole("button", { name: "Xác nhận nhập" })).toHaveCount(0);
  await expect(main(page).getByText("Chưa chọn file")).toBeVisible();
});

test("TC-L08 dữ liệu đổi giữa lúc xem trước và xác nhận → câu IMPORT_STALE, về bước 2 [V]", async ({
  page,
}, info) => {
  await openImport(page);
  await chooseFile(page, await editedOneCell(page, info));
  await expect(page.getByRole("button", { name: "Xác nhận nhập" })).toBeEnabled();
  await addCourt(admin, venue.id, "Sân 3");
  await confirmImport(page, { demo: true });
  await expect(frontToast(page)).toContainText(
    "Dữ liệu đã thay đổi từ lúc xem trước, vui lòng tải lại file để xem trước lần nữa",
  );
  await expect(main(page).getByText("Chưa chọn file")).toBeVisible();
  const table = (await (
    await admin.get(`/api/admin/courts/${venue.courts[0].id}/price-rules`)
  ).json()) as {
    data: { days: Array<{ dayOfWeek: number; rules: Array<{ pricePerHour: string }> }> };
  };
  expect(Number(table.data.days.find((d) => d.dayOfWeek === 1)?.rules[0].pricePerHour)).toBe(
    100_000,
  );
});

test("TC-L09 quyền: chưa đăng nhập, Khách, Nhân viên, gọi thẳng API [V]", async ({ browser }) => {
  const url = `/admin/import?venueId=${venue.id}`;
  // (a) chưa đăng nhập → /login?next=… rồi sau đăng nhập về đúng URL
  const anon = await browser.newContext({ storageState: NO_SESSION, baseURL: E2E_WEB_URL });
  const anonPage = await anon.newPage();
  await anonPage.goto(url);
  await expect(anonPage).toHaveURL(/\/login\?next=/);
  await anonPage.getByLabel("Email").fill(ACCOUNTS.admin.email);
  await anonPage.getByLabel("Mật khẩu", { exact: true }).fill(DEMO_PASSWORD);
  await anonPage.getByRole("button", { name: "Đăng nhập" }).click();
  await expect(anonPage).toHaveURL(new RegExp(`/admin/import\\?venueId=${venue.id}$`));
  await anon.close();

  // (b)(c) Khách, Nhân viên
  for (const account of [ACCOUNTS.customer, ACCOUNTS.staff]) {
    const context = await browser.newContext({ storageState: account.file, baseURL: E2E_WEB_URL });
    const page = await context.newPage();
    await page.goto(url);
    await expect(page.getByText("Bạn không có quyền truy cập trang này")).toBeVisible();
    await context.close();
  }

  // (d) gọi thẳng 3 API: không phiên → 401; Khách / Nhân viên → 403
  const anonApi = await request.newContext({ baseURL: E2E_WEB_URL, storageState: NO_SESSION });
  for (const [method, path] of [
    ["get", `/api/admin/imports/venues/${venue.id}/template`],
    ["post", `/api/admin/imports/venues/${venue.id}/preview`],
    ["post", "/api/admin/imports/confirm"],
  ] as const) {
    const res = await anonApi[method](path, { data: {} });
    expect(res.status(), `${method} ${path} (chưa đăng nhập)`).toBe(401);
  }
  await anonApi.dispose();
  for (const account of [ACCOUNTS.customer, ACCOUNTS.staff]) {
    const api = await apiAs(E2E_WEB_URL, account.file);
    expect((await api.get(`/api/admin/imports/venues/${venue.id}/template`)).status()).toBe(403);
    expect(
      (
        await api.post("/api/admin/imports/confirm", { data: { previewId: "x".repeat(22) } })
      ).status(),
    ).toBe(403);
    await api.dispose();
  }
});

test("TC-L10 rời trang: hỏi 'Bỏ bản xem trước?', Giữ lại ở lại, Bỏ sang Bảng giá [V]", async ({
  page,
}, info) => {
  await openImport(page);
  await chooseFile(page, await editedOneCell(page, info));
  await expect(page.getByRole("button", { name: "Xác nhận nhập" })).toBeEnabled();
  // Sidebar "Menu quản trị" (nằm trong main ở desktop) cũng có link "Bảng giá": chọn link quay lại theo href có venueId
  const back = main(page).locator(`a[href$="/admin/pricing?venueId=${venue.id}"]`);
  await back.click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText("Bạn chưa xác nhận nhập. Bỏ bản xem trước?");
  await dialog.getByRole("button", { name: "Giữ lại" }).click();
  await expect(page).toHaveURL(/\/admin\/import/);
  await expect(page.getByRole("button", { name: "Xác nhận nhập" })).toBeEnabled();
  await back.click();
  await dialog.getByRole("button", { name: "Bỏ" }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/pricing\\?venueId=${venue.id}$`));
});

// ---------- TC-L11 .. L13: bố cục, bàn phím ----------

test("TC-L11 375px: không cuộn ngang, lỗi dạng thẻ, thanh dưới cố định, vùng bấm ≥ 44px [V]", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "mobile", "chỉ chạy ở project 375px");
  const noHorizontalScroll = async () =>
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      ),
    ).toBe(true);
  await openImport(page);
  await noHorizontalScroll();
  const pick = await page.getByText("Chọn file", { exact: true }).boundingBox();
  expect(pick?.height ?? 0).toBeGreaterThanOrEqual(44);

  const template = await downloadTemplate(page, info);
  const broken = await editWorkbook(template, info.outputPath("loi-m.xlsx"), ({ prices }) => {
    prices.getRow(priceRowsOf(prices, "Sân 1")[0]).getCell(PRICE_COL.price).value = 5000;
  });
  await chooseFile(page, broken);
  await expect(main(page).getByText("Có 1 dòng lỗi", { exact: false })).toBeVisible();
  await expect(main(page).getByRole("heading", { name: /^Sheet Bảng giá/ })).toBeVisible(); // dạng thẻ nhóm theo sheet
  await noHorizontalScroll();

  await chooseFile(page, await editedOneCell(page, info));
  const confirm = page.getByRole("button", { name: "Xác nhận nhập" });
  await expect(confirm).toBeEnabled();
  const [confirmBox, otherBox] = await Promise.all([
    confirm.boundingBox(),
    page.getByRole("button", { name: "Chọn file khác" }).boundingBox(),
  ]);
  expect(confirmBox?.height ?? 0).toBeGreaterThanOrEqual(44);
  expect(otherBox?.height ?? 0).toBeGreaterThanOrEqual(44);
  const viewport = page.viewportSize();
  expect((confirmBox?.y ?? 0) + (confirmBox?.height ?? 0)).toBeLessThanOrEqual(
    viewport?.height ?? 0,
  );
  await main(page).getByRole("button", { name: "Xem 7 ngày" }).first().click();
  await noHorizontalScroll();
  await page.mouse.wheel(0, 5000);
  await expect(main(page).getByRole("button", { name: "Thu gọn" }).first()).toBeAttached(); // nội dung cuối cuộn tới được

  await confirmImport(page);
  await expect(main(page).getByText("Đã nhập: bảng giá của 1 sân con")).toBeVisible();
  await noHorizontalScroll();
});

test("TC-L12 máy tính: 2 cột, lỗi dạng bảng Sheet | Dòng | Cột | Lỗi, thanh xác nhận sticky [V]", async ({
  page,
}, info) => {
  test.skip(info.project.name === "mobile", "chỉ chạy ở project máy tính");
  await openImport(page);
  const step1 = main(page).getByRole("heading", { name: "1. Tải file mẫu" });
  const step3 = main(page).getByRole("heading", { name: "3. Xem trước thay đổi" });
  const [b1, b3] = [await step1.boundingBox(), await step3.boundingBox()];
  expect(b3?.x ?? 0).toBeGreaterThan((b1?.x ?? 0) + 300); // cột phải nằm bên phải cột trái

  const template = await downloadTemplate(page, info);
  const broken = await editWorkbook(template, info.outputPath("loi-d.xlsx"), ({ prices }) => {
    prices.getRow(priceRowsOf(prices, "Sân 1")[0]).getCell(PRICE_COL.price).value = 5000;
  });
  await chooseFile(page, broken);
  for (const head of ["Sheet", "Dòng", "Cột", "Lỗi"]) {
    await expect(main(page).getByText(head, { exact: true }).first()).toBeVisible();
  }
  await expect(page.getByRole("button", { name: "Xác nhận nhập" })).toBeVisible();
  const position = await page.getByRole("button", { name: "Xác nhận nhập" }).evaluate((el) => {
    let node: HTMLElement | null = el as HTMLElement;
    while (node && getComputedStyle(node).position !== "sticky") node = node.parentElement;
    return node ? "sticky" : "other";
  });
  expect(position).toBe("sticky");
});

test("TC-L13 bàn phím: Enter mở hộp chọn file, mũi tên đổi bộ lọc, Esc đóng hộp thoại và trả focus [V]", async ({
  page,
}, info) => {
  await openImport(page);
  await fileInput(page).focus();
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    page.keyboard.press("Enter"),
  ]);
  await chooser.setFiles(await editedOneCell(page, info));
  await expect(page.getByRole("button", { name: "Xác nhận nhập" })).toBeEnabled();

  const all = page.getByRole("radio", { name: "Tất cả" });
  await all.focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: "Chỉ dòng lỗi" })).toBeChecked();

  const confirm = page.getByRole("button", { name: "Xác nhận nhập" });
  await confirm.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toBeVisible();
  for (let i = 0; i < 4; i += 1) {
    await page.keyboard.press("Tab");
    expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true); // bẫy focus
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(confirm).toBeFocused();
});

// ---------- TC-L14 .. L16: chống bấm đúp, lỗi hạ tầng, 4 trạng thái ----------

test("TC-L14 bấm đúp 'Xác nhận nhập' chỉ gửi 1 request, báo thành công một lần [V]", async ({
  page,
}, info) => {
  await openImport(page);
  await chooseFile(page, await editedOneCell(page, info));
  let posts = 0;
  page.on(
    "request",
    (r) => IMPORT_API_CONFIRM.test(r.url()) && r.method() === "POST" && (posts += 1),
  );
  await page.getByRole("button", { name: "Xác nhận nhập" }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Xác nhận nhập" })
    .dblclick({ noWaitAfter: true });
  await expect(main(page).getByText("Đã nhập: bảng giá của 1 sân con")).toHaveCount(1);
  expect(posts).toBe(1);
});

test("TC-L15 lỗi hạ tầng: 503, 500, mạng, 429 không lộ mã HTTP [M]", async ({ page }, info) => {
  await openImport(page);
  const file = await editedOneCell(page, info);
  await chooseFile(page, file);
  await expect(page.getByRole("button", { name: "Xác nhận nhập" })).toBeEnabled();

  const cases: Array<{ fulfil?: { status: number; code: string }; text: string }> = [
    { fulfil: { status: 503, code: "SERVER_BUSY" }, text: "Máy chủ đang bận, vui lòng thử lại" },
    { fulfil: { status: 500, code: "INTERNAL_ERROR" }, text: "Không nhập được, vui lòng thử lại" },
    { text: "Không nhập được, vui lòng thử lại" }, // abort = lỗi mạng
  ];
  for (const item of cases) {
    await page.route(IMPORT_API_CONFIRM, (route) =>
      item.fulfil
        ? route.fulfill({
            status: item.fulfil.status,
            contentType: "application/json",
            body: JSON.stringify({ error: { code: item.fulfil.code, message: "x" } }),
          })
        : route.abort(),
    );
    await confirmImport(page);
    const toast = frontToast(page);
    await expect(toast).toContainText(item.text);
    await expect(toast).not.toContainText(/\b(503|500)\b/);
    await expect(toast.getByRole("button", { name: "Thử lại" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Xác nhận nhập" })).toBeEnabled(); // bản xem trước còn
    await page.unroute(IMPORT_API_CONFIRM);
  }

  await page.route(IMPORT_API_PREVIEW, (route) =>
    route.fulfill({
      status: 429,
      contentType: "application/json",
      body: JSON.stringify({ error: { code: "TOO_MANY_REQUESTS", message: "x" } }),
    }),
  );
  await page.getByRole("button", { name: "Chọn file khác" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Bỏ" }).click();
  await chooseFile(page, file);
  await expect(
    main(page).getByText("Bạn thao tác quá nhanh, vui lòng thử lại sau 15 phút"),
  ).toBeVisible();
  await expect(main(page)).not.toContainText("429");
});

test("TC-L16 4 trạng thái của cụm: skeleton, lỗi + Thử lại, 404 [M]", async ({ page }) => {
  const venueApi = new RegExp(`/api/admin/venues/${venue.id}$`);
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route(venueApi, async (route) => {
    await gate;
    await route.continue();
  });
  await page.goto(`/admin/import?venueId=${venue.id}`);
  await expect(page.getByText("Đang tải cụm sân")).toBeAttached();
  release();
  await expect(main(page).getByText(venue.name)).toBeVisible();
  await page.unroute(venueApi);

  let fail = true;
  await page.route(venueApi, (route) =>
    fail
      ? route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({ error: { code: "INTERNAL_ERROR", message: "x" } }),
        })
      : route.continue(),
  );
  await page.goto(`/admin/import?venueId=${venue.id}`);
  await expect(main(page).getByText("Không tải được cụm sân")).toBeVisible();
  fail = false;
  await main(page).getByRole("button", { name: "Thử lại" }).click();
  await expect(main(page).getByText(venue.name)).toBeVisible();
  await page.unroute(venueApi);

  await page.goto("/admin/import?venueId=999999");
  await expect(main(page).getByText("Không tìm thấy cụm sân")).toBeVisible();
  await expect(main(page).getByRole("link", { name: "Về danh sách cụm sân" })).toHaveAttribute(
    "href",
    "/admin/venues",
  );
});

// ---------- TC-L17 .. L20 ----------

test("TC-L17 cảnh báo đơn sắp tới: số đơn lấy lại từ dữ liệu vừa tạo [V][B]", async ({
  page,
}, info) => {
  const customer = await apiAs(E2E_WEB_URL, ACCOUNTS.customer.file);
  let bookingId: number | null = null;
  try {
    bookingId = await bookHour(customer, {
      slug: venue.slug,
      date: vnDate(3),
      courtId: venue.courts[0].id,
      start: "10:00",
    });
    await openImport(page);
    const template = await downloadTemplate(page, info);
    const file = await editWorkbook(template, info.outputPath("gia-moi.xlsx"), ({ prices }) => {
      for (const row of priceRowsOf(prices, "Sân 1")) bumpPrice(prices, row, 10_000);
    });
    await chooseFile(page, file);
    await expect(
      main(page).getByText("Sân 1 có 1 đơn sắp tới, giữ nguyên giá đã đặt"),
    ).toBeVisible();
    await confirmImport(page);
    await expect(main(page).getByText("Đã nhập: bảng giá của 1 sân con")).toBeVisible();
    // Sau nhập, đơn đã đặt giữ nguyên totalPrice cũ (giá 10:00 trước khi tăng 10.000 ₫)
    const found = await admin.get(`/api/admin/bookings?id=${bookingId}`);
    expect(found.status(), "GET /api/admin/bookings?id=").toBe(200);
    const [booking] = ((await found.json()) as { data: Array<{ id: number; totalPrice: string }> })
      .data;
    expect(booking.id).toBe(bookingId);
    expect(Number(booking.totalPrice)).toBe(BASE_RULES[0].pricePerHour);
  } finally {
    if (bookingId !== null) await cancelBooking(customer, bookingId);
    await customer.dispose();
  }
});

test("TC-L18 đơn đặt sau khi nhập tính theo giá mới [V][B]", async ({ page }, info) => {
  await openImport(page);
  const template = await downloadTemplate(page, info);
  const file = await editWorkbook(template, info.outputPath("gia-moi-2.xlsx"), ({ prices }) => {
    for (const row of priceRowsOf(prices, "Sân 1")) bumpPrice(prices, row, 10_000);
  });
  await chooseFile(page, file);
  await confirmImport(page);
  await expect(main(page).getByText("Đã nhập: bảng giá của 1 sân con")).toBeVisible();

  const customer = await apiAs(E2E_WEB_URL, ACCOUNTS.customer.file);
  try {
    const begin = new Date(`${vnDate(2)}T10:00:00+07:00`).getTime();
    const quote = await customer.get(
      `/api/bookings/quote?courtId=${venue.courts[0].id}&startAt=${new Date(begin).toISOString()}&endAt=${new Date(begin + 3_600_000).toISOString()}`,
    );
    expect(quote.status()).toBe(200);
    const { totalPrice } = ((await quote.json()) as { data: { totalPrice: string } }).data;
    expect(Number(totalPrice)).toBe(BASE_RULES[0].pricePerHour + 10_000);
  } finally {
    await customer.dispose();
  }
});

for (const timezoneId of ["America/New_York", "Asia/Ho_Chi_Minh"]) {
  test.describe(`TC-L19 múi giờ trình duyệt ${timezoneId} [Z]`, () => {
    test.use({ timezoneId });
    test("'hết hạn lúc' luôn là giờ VN của expiresAt", async ({ page }, info) => {
      await openImport(page);
      const file = await editedOneCell(page, info);
      const expiresAt = captureExpiresAt(page);
      await chooseFile(page, file);
      await expect(
        main(page).getByText(`Bản xem trước hết hạn lúc ${vnClock(await expiresAt)}`),
      ).toBeVisible();
    });
  });
}

test("TC-L20 hai tab cùng tài khoản: tab xem trước sau thay bản trước [V]", async ({
  page,
  context,
}, info) => {
  await openImport(page);
  const file = await editedOneCell(page, info);
  await chooseFile(page, file);
  await expect(page.getByRole("button", { name: "Xác nhận nhập" })).toBeEnabled();

  const tabB = await context.newPage();
  await tabB.goto(`/admin/import?venueId=${venue.id}`);
  await fileInput(tabB).setInputFiles(file);
  await expect(tabB.getByRole("button", { name: "Xác nhận nhập" })).toBeEnabled();

  await confirmImport(page, { demo: true });
  await expect(frontToast(page)).toContainText("Bản xem trước đã hết hạn, vui lòng tải lại file");

  await tabB.getByRole("button", { name: "Xác nhận nhập" }).click();
  await tabB.getByRole("alertdialog").getByRole("button", { name: "Xác nhận nhập" }).click();
  await expect(tabB.getByText("Đã nhập: bảng giá của 1 sân con")).toBeVisible();
});
