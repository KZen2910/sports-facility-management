import { expect, test, type Page } from "@playwright/test";
import { getTour, type Tour, type TourId } from "../src/features/guided-tours/config";
import { ACCOUNTS, E2E_WEB_URL } from "./env";
import {
  apiAs,
  bookHour,
  bubbleOf,
  cancelBooking,
  findFreeHour,
  openTour,
  openTourList,
  recordWrites,
  venuePageTarget,
  waitStepReady,
  walkTour,
  type FreeHour,
} from "./tour-support";

// Hướng dẫn từng bước (guided-tours, roadmap bước 19). Chạy ở cả máy tính (project chromium) và 375px
// (project mobile). Quy tắc của file này:
// - KHÔNG phụ thuộc giờ chạy: không giả định ô trống / đơn hôm nay / nhãn giờ trực. Mỗi bước được kiểm là
//   "đúng đích" HOẶC "đúng câu thay thế" (data-resolution của bong bóng, tour-support.ts).
// - Dữ liệu cần thì tự tạo 2–13 ngày tới qua API (luôn cách hơn 24 giờ, huỷ được), không ghi cứng slug.
// - Chỉ bấm "Tiếp" / "Quay lại" / "Thoát" / Esc: số request GHI trong lúc chạy bài phải bằng 0 (BR-02).
// Mỗi bài chạy hết các bước, thoát giữa chừng bằng Esc (tiến độ "Đang dở – bước k/n") và danh sách "Đã xem".

test.setTimeout(150_000);

const tourOf = (id: TourId): Tour => {
  const tour = getTour(id);
  if (!tour) throw new Error(`Không có bài ${id}`);
  return tour;
};

/** Hai kiểm tra chung cho mọi bài: chạy hết bằng Tiếp (0 request ghi) và Esc giữa bài lưu "Đang dở". */
async function expectWholeTour(
  page: Page,
  tour: Tour,
  options: { widgetAtEnd?: boolean } = {},
): Promise<void> {
  const writes = recordWrites(page);
  await openTour(page, tour.title);
  const seen = await walkTour(page, tour, options);
  expect(seen.length, `${tour.id}: số bước đã hiện`).toBeGreaterThan(0);
  expect(writes(), `${tour.id}: request ghi trong lúc chạy bài`).toEqual([]);

  // Chạy hết → "Đã xem". Bài kết thúc ở trang ẩn widget thì không có danh sách để mở ở đó (AC-01.6)
  if (options.widgetAtEnd === false) return;
  const panel = await openTourList(page);
  await expect(panel.getByRole("button", { name: new RegExp(`^${tour.title}`) })).toContainText(
    "Đã xem",
  );
  // Đóng khung chat (ở 375px nó phủ cả trang và làm trang phía sau không truy cập được)
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Trò chuyện với Rái Cá" })).toHaveCount(0);
}

async function expectEscSavesProgress(page: Page, tour: Tour): Promise<void> {
  const writes = recordWrites(page);
  await openTour(page, tour.title);
  const bubble = bubbleOf(page);
  await expect(bubble).toBeVisible();
  await expect(bubble).not.toHaveAttribute("data-resolution", "thinking");
  const stepId = await bubble.getAttribute("data-step-id");
  expect(
    tour.steps.some((step) => step.id === stepId),
    `bước ${stepId} thuộc ${tour.id}`,
  ).toBe(true);
  // Danh sách phải hiện ĐÚNG "bước k/n" như bong bóng (n đã trừ bước bỏ), không phải vị trí trong cấu hình
  const position = /Bước (\d+)\/(\d+)/.exec((await bubble.textContent()) ?? "");
  expect(position, "bong bóng có 'Bước k/n'").not.toBeNull();
  const [, k, n] = position ?? [];
  await expect(bubble).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(page.locator("[data-tour-bubble]")).toHaveCount(0);
  await expect(page.locator("[data-tour-spot]")).toHaveCount(0);
  await expect(page.locator('button[aria-controls="chat-panel"]')).toBeVisible();

  const panel = await openTourList(page);
  await expect(panel.getByRole("button", { name: new RegExp(`^${tour.title}`) })).toContainText(
    `Đang dở – bước ${k}/${n}`,
  );
  expect(writes(), `${tour.id}: request ghi`).toEqual([]);
}

test.describe("bài của khách chưa đăng nhập", () => {
  test("Tìm sân và chọn giờ: chạy hết, Esc lưu 'Đang dở'", async ({ page, playwright }) => {
    const tour = tourOf("browse-guest");
    const api = await playwright.request.newContext({ baseURL: E2E_WEB_URL });
    const { slug, date } = await venuePageTarget(api);
    await api.dispose();
    const url = `/venues/${slug}?date=${date}`;

    await page.goto(url);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expectWholeTour(page, tour);

    await page.goto(url);
    await expectEscSavesProgress(page, tour);
  });

  test("danh sách chỉ có 1 bài, kèm 'Đăng nhập để xem thêm hướng dẫn'", async ({ page }) => {
    await page.goto("/");
    const panel = await openTourList(page);
    await expect(panel.getByRole("listitem")).toHaveCount(1);
    await expect(panel.getByText("Đăng nhập để xem thêm hướng dẫn")).toBeVisible();
    await expect(panel.getByRole("link", { name: "Đăng nhập" })).toBeVisible();
  });

  test("không tải mã bộ chạy và không có request /api/ ghi khi chưa mở bài", async ({ page }) => {
    const scripts: string[] = [];
    page.on("response", (res) => res.url().endsWith(".js") && scripts.push(res.url()));
    const writes = recordWrites(page);
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.waitForTimeout(2500); // quá 1,5 giây của gợi ý: người chưa đăng nhập không được gợi ý
    await expect(page.locator("[data-tour-hint]")).toHaveCount(0);
    expect(writes()).toEqual([]);
    // 2 mốc chữ chỉ có trong chunk bộ chạy / danh sách: không có chunk nào chứa chúng được tải
    for (const url of scripts) {
      const body = await (await page.request.get(url)).text();
      expect(body, url).not.toContain("Rái Cá đang tìm phần này");
      expect(body, url).not.toContain("Đăng nhập để xem thêm hướng dẫn");
    }
  });
});

test.describe("bài của khách hàng", () => {
  test.use({ storageState: ACCOUNTS.customer.file });

  let booking: { id: number; slot: FreeHour } | null = null;
  test.beforeAll(async () => {
    const api = await apiAs(E2E_WEB_URL, ACCOUNTS.customer.file);
    try {
      const slot = await findFreeHour(api);
      if (slot) booking = { id: await bookHour(api, slot), slot };
    } catch (error) {
      // Không đặt được (hết ô, giới hạn đơn sắp tới, 409…): không làm đổ cả nhóm; các test cần đơn tự bỏ qua
      booking = null;
      test.info().annotations.push({
        type: "không tạo được đơn",
        description: error instanceof Error ? error.message.slice(0, 200) : String(error),
      });
    } finally {
      await api.dispose();
    }
  });
  test.afterAll(async () => {
    if (!booking) return;
    const api = await apiAs(E2E_WEB_URL, ACCOUNTS.customer.file);
    try {
      await cancelBooking(api, booking.id);
    } finally {
      await api.dispose();
    }
    booking = null;
  });

  const venuePage = async (page: Page) => {
    const api = await apiAs(E2E_WEB_URL);
    const target = await venuePageTarget(api);
    await api.dispose();
    const url = `/venues/${target.slug}?date=${target.date}`;
    await page.goto(url);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    return url;
  };

  test("Đặt sân một lần: chạy hết bằng Tiếp, không đặt hộ; Esc lưu 'Đang dở'", async ({ page }) => {
    const tour = tourOf("book-once");
    const url = await venuePage(page);
    await expectWholeTour(page, tour);
    // Bài chỉ đi tới /booking/new, không tạo đơn: vẫn ở trang đặt sân, chưa có màn "đặt thành công"
    await expect(page).toHaveURL(/\/booking\/new/);
    await expect(page.getByRole("heading", { name: "Đặt sân thành công" })).toHaveCount(0);

    await page.goto(url);
    await expectEscSavesProgress(page, tour);
  });

  test("Đặt sân một lần: người dùng TỰ bấm ô trống thì bài sang /booking/new, số bước liên tục", async ({
    page,
  }) => {
    const tour = tourOf("book-once");
    await venuePage(page);
    const writes = recordWrites(page);
    await openTour(page, tour.title);
    const bubble = bubbleOf(page);
    await expect(bubble).toHaveAttribute("data-step-id", "pick-date");
    await expect(bubble).toContainText(/Bước 1\/\d+/);
    await bubble.getByRole("button", { name: "Tiếp", exact: true }).click();
    await expect(bubble).toHaveAttribute("data-step-id", "pick-slot");
    await expect(bubble).toContainText(/Bước 2\/\d+/);
    await waitStepReady(page, "pick-slot");

    const slot = page.locator('[data-tour="venue-slot-available"]:visible').first();
    if ((await slot.count()) === 0) {
      test.info().annotations.push({ type: "bỏ qua nhánh", description: "không có ô Trống" });
      return;
    }
    await slot.click();
    await expect(page).toHaveURL(/\/booking\/new\?/);
    await expect(bubble).toHaveAttribute("data-step-id", "start-time", { timeout: 15_000 });
    await expect(bubble).toContainText(/Bước 3\/\d+/);

    // (b) đi lệch: bấm sang trang không thuộc bài → bài tạm dừng, Rái Cá không đuổi theo
    await page.locator('header a[href="/"]:visible').first().click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator("[data-tour-bubble]")).toHaveCount(0);
    await expect(page.locator('button[aria-controls="chat-panel"]')).toBeVisible();
    const panel = await openTourList(page);
    await expect(panel.getByRole("button", { name: /^Đặt sân một lần/ })).toContainText(
      /Đang dở – bước \d+\/\d+/,
    );
    expect(writes(), "request ghi").toEqual([]);
  });

  test("Đặt định kỳ: chạy hết bằng Tiếp (không chọn hộ kiểu đặt), không đặt hộ", async ({
    page,
  }) => {
    const tour = tourOf("book-recurring");
    await venuePage(page);
    await expectWholeTour(page, tour);
    if (page.url().includes("/booking/new")) {
      // Bài không chọn hộ "Định kỳ hằng tuần"
      await expect(page.getByRole("radio", { name: "Định kỳ hằng tuần" })).not.toBeChecked();
    }
  });

  test("Huỷ đơn: có đơn thì chỉ thẻ + nút Huỷ (không mở hộp xác nhận), không thì câu thay thế", async ({
    page,
  }) => {
    const tour = tourOf("cancel-booking");
    await page.goto("/account/bookings");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expectWholeTour(page, tour);
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    if (booking) {
      // Bài không huỷ hộ: đơn vẫn còn nút Huỷ sau khi chạy hết bài
      await page.reload();
      await expect(page.locator('[data-tour="my-booking-cancel"]:visible').first()).toBeVisible();
    }
  });

  test("Mã QR check-in: (a) chỉ bấm Tiếp → bước trong hộp thoại có câu thay thế NGAY", async ({
    page,
  }) => {
    const tour = tourOf("checkin-qr");
    await page.goto("/account/bookings");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const started = Date.now();
    await expectWholeTour(page, tour);
    // Bước 2 / 3 / 4 nằm trong hộp thoại chưa mở: không phải chờ 5 giây mỗi bước
    expect(Date.now() - started).toBeLessThan(60_000);
  });

  test("Mã QR check-in: (b) tự bấm 'Mã check-in' → lớp hướng dẫn nằm trong hộp thoại", async ({
    page,
  }) => {
    test.skip(!booking, "không còn ô trống 2–13 ngày tới để tạo đơn cho test");
    const tour = tourOf("checkin-qr");
    await page.goto("/account/bookings");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const writes = recordWrites(page);
    await openTour(page, tour.title);
    const bubble = bubbleOf(page);
    await waitStepReady(page, "code-button");
    const codeButton = page.locator('[data-tour="my-booking-code"]:visible').first();
    await expect(codeButton).toBeVisible();
    await codeButton.click();

    await expect(page.locator('[role="dialog"][data-state="open"]')).toBeVisible();
    await expect(bubble).toHaveAttribute("data-step-id", "qr", { timeout: 15_000 });
    // bong bóng nằm TRONG hộp thoại, không có lớp tối riêng (chỉ viền)
    await expect(page.locator('[role="dialog"] [data-tour-bubble]')).toHaveCount(1);
    await expect(page.locator("[data-tour-spot]")).toHaveCSS("box-shadow", "none");
    // bấm vào bong bóng không đóng hộp thoại
    await bubble.click({ position: { x: 5, y: 5 } });
    await expect(page.locator('[role="dialog"][data-state="open"]')).toBeVisible();
    // Esc trong bong bóng thoát bài, hộp thoại còn mở
    await bubble.focus();
    await page.keyboard.press("Escape");
    await expect(page.locator("[data-tour-bubble]")).toHaveCount(0);
    await expect(page.locator('[role="dialog"][data-state="open"]')).toBeVisible();
    expect(writes()).toEqual([]);
  });
});

test.describe("bài của nhân viên", () => {
  test.use({ storageState: ACCOUNTS.staff.file });

  test("Check-in khách: chạy hết, không check-in hộ", async ({ page }) => {
    const tour = tourOf("staff-checkin");
    await page.goto("/staff");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expectWholeTour(page, tour);
    await page.goto("/staff");
    await expectEscSavesProgress(page, tour);
  });

  test("Quét mã QR: sang /staff/scan, không bật camera, Esc về #main", async ({ page }) => {
    const tour = tourOf("staff-scan");
    await page.addInitScript(() => {
      const w = window as unknown as { __gumCalls: number };
      w.__gumCalls = 0;
      const media = navigator.mediaDevices;
      if (!media) return;
      const original = media.getUserMedia?.bind(media);
      media.getUserMedia = (...args: Parameters<MediaDevices["getUserMedia"]>) => {
        w.__gumCalls += 1;
        return original ? original(...args) : Promise.reject(new Error("không có camera"));
      };
    });
    await page.goto("/staff");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    // marker để biết điều hướng là phía client (không tải lại cả trang)
    await page.evaluate(() => ((window as unknown as { __marker: number }).__marker = 1));
    await expectWholeTour(page, tour, { widgetAtEnd: false });
    await expect(page).toHaveURL(/\/staff\/scan/);
    expect(await page.evaluate(() => (window as unknown as { __marker?: number }).__marker)).toBe(
      1,
    );
    // Chính trang /staff/scan tự bật camera khi mở (scan-page.tsx); bài hướng dẫn không được bật thêm lần nào
    expect(
      await page.evaluate(() => (window as unknown as { __gumCalls: number }).__gumCalls),
    ).toBeLessThanOrEqual(1);
    // trang quét mã ẩn widget nên không có nút nổi; xong bài focus về #main (AC-03.8)
    await expect(page.locator("#main")).toBeFocused();
  });

  test("Quét mã QR: Esc trên /staff/scan trả focus về #main (không có nút nổi)", async ({
    page,
  }) => {
    const tour = tourOf("staff-scan");
    await page.goto("/staff");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await openTour(page, tour.title);
    const bubble = bubbleOf(page);
    await expect(bubble).toHaveAttribute("data-step-id", "scan-link");
    await bubble.getByRole("button", { name: "Tiếp", exact: true }).click();
    await expect(page).toHaveURL(/\/staff\/scan/);
    await expect(page.locator('button[aria-controls="chat-panel"]')).toHaveCount(0);
    await expect(bubble).toBeVisible({ timeout: 15_000 });
    // chờ bước đã định vị xong (bỏ trạng thái "đang tìm") rồi mới đo vị trí
    await expect(bubble).not.toHaveAttribute("data-resolution", "thinking", { timeout: 15_000 });
    // Rái Cá không chặn khung camera
    const avoid = await page.locator("[data-tour-avoid]:visible").first().boundingBox();
    const mascot = await page.locator("[data-tour-mascot]").boundingBox();
    if (avoid && mascot) {
      const overlap =
        Math.min(avoid.x + avoid.width, mascot.x + mascot.width) - Math.max(avoid.x, mascot.x) >
          2 &&
        Math.min(avoid.y + avoid.height, mascot.y + mascot.height) - Math.max(avoid.y, mascot.y) >
          2;
      expect(overlap, "Rái Cá che khung camera").toBe(false);
    }
    await page.keyboard.press("Escape");
    await expect(page.locator("[data-tour-bubble]")).toHaveCount(0);
    await expect(page.locator("#main")).toBeFocused();
  });

  test("Việc của tôi: chạy hết (có việc hoặc câu thay thế)", async ({ page }) => {
    const tour = tourOf("staff-tasks");
    await page.goto("/staff/tasks");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expectWholeTour(page, tour);
    await page.goto("/staff/tasks");
    await expectEscSavesProgress(page, tour);
  });
});

test.describe("bài của quản lý", () => {
  test.use({ storageState: ACCOUNTS.admin.file });

  test("Sửa bảng giá: chạy hết, không mở hộp sửa, không lưu giá", async ({ page }) => {
    const tour = tourOf("admin-pricing");
    await page.goto("/admin/pricing");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expectWholeTour(page, tour);
    // khung chat (mở lại để xem "Đã xem") không phải hộp thoại của Radix; không hộp sửa giá nào mở
    await expect(page.locator('[role="dialog"][data-state="open"]')).toHaveCount(0);
    await page.goto("/admin/pricing");
    await expectEscSavesProgress(page, tour);
  });

  test("Giao việc trên Kanban: chạy hết, không kéo thẻ", async ({ page }) => {
    const tour = tourOf("admin-tasks");
    await page.goto("/admin/tasks");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expectWholeTour(page, tour);
    await page.goto("/admin/tasks");
    await expectEscSavesProgress(page, tour);
  });

  test("Xuất báo cáo Excel: chạy hết bằng Tiếp, không tải file, không gọi API xuất", async ({
    page,
  }) => {
    const tour = tourOf("admin-export");
    const exportRequests: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes("/api/admin/exports")) exportRequests.push(request.url());
    });
    await page.goto("/admin/bookings");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expectWholeTour(page, tour);
    expect(exportRequests, "bài hướng dẫn không được tự gọi API xuất").toEqual([]);
    await page.goto("/admin/bookings");
    await expectEscSavesProgress(page, tour);
    expect(exportRequests).toEqual([]);
  });

  test("Xuất báo cáo Excel: tự bấm Xuất Excel thì bài hoàn thành", async ({ page }) => {
    const tour = tourOf("admin-export");
    await page.goto("/admin/bookings");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await openTour(page, tour.title);
    const bubble = bubbleOf(page);
    await expect(bubble).toBeVisible();
    // đi tới bước "Xuất Excel" chỉ bằng Tiếp: range → filters → export
    await expect(bubble).toHaveAttribute("data-step-id", "range");
    await bubble.getByRole("button", { name: "Tiếp" }).click();
    await expect(bubble).toHaveAttribute("data-step-id", "filters");
    await bubble.getByRole("button", { name: "Tiếp" }).click();
    await expect(bubble).toHaveAttribute("data-step-id", "export");
    await waitStepReady(page, "export");
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Xuất Excel" }).click();
    expect((await download).suggestedFilename()).toMatch(/\.xlsx$/);
    await expect(bubble).toContainText("Bạn làm được rồi!");
    // Hoàn thành thì danh sách bài ghi "Đã xem"
    const panel = await openTourList(page);
    await expect(panel.getByRole("button", { name: new RegExp(`^${tour.title}`) })).toContainText(
      "Đã xem",
    );
    await page.keyboard.press("Escape");
  });
});

test.describe("vai trò", () => {
  test.use({ storageState: ACCOUNTS.staff.file });

  test("nhân viên không thấy bài của Khách và Quản lý (AC-01.4)", async ({ page }) => {
    await page.goto("/staff");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const panel = await openTourList(page);
    await expect(panel.getByRole("button", { name: /^Check-in khách/ })).toBeVisible();
    await expect(panel.getByRole("button", { name: /^Đặt sân một lần/ })).toHaveCount(0);
    await expect(panel.getByRole("button", { name: /^Sửa bảng giá/ })).toHaveCount(0);
  });
});

test.describe("gợi ý lần đầu (US-02)", () => {
  test.use({ storageState: ACCOUNTS.staff.file });

  test("hiện sau ~1,5 giây, không lấy focus, 'Để sau' rồi tải lại không hiện nữa", async ({
    page,
  }) => {
    // Xoá khoá noHint do auth.setup ghi, chỉ ở lần tải đầu của tab này (cờ phiên giữ qua tải lại)
    await page.addInitScript(() => {
      if (sessionStorage.getItem("gt-e2e-cleared")) return;
      sessionStorage.setItem("gt-e2e-cleared", "1");
      localStorage.removeItem("sfc-tours:v1");
    });
    const writes = recordWrites(page);
    await page.goto("/staff");
    const loaded = Date.now();
    const hint = page.locator("[data-tour-hint]");
    await expect(hint).toBeVisible({ timeout: 8000 });
    expect(Date.now() - loaded, "chờ ≥ ~1,5 giây sau khi trang tải xong").toBeGreaterThan(1000);
    await expect(hint.getByRole("button")).toHaveText(["Xem ngay", "Để sau", "Không hiện lại"]);
    expect(
      await page.evaluate(() => {
        const el = document.querySelector("[data-tour-hint]");
        return !!el && !el.contains(document.activeElement);
      }),
      "bong bóng gợi ý không lấy focus",
    ).toBe(true);
    await expect(
      page.locator('[aria-live="polite"]').filter({ hasText: "Lần đầu dùng?" }),
    ).toHaveCount(1);
    await expect(page.getByRole("dialog", { name: "Trò chuyện với Rái Cá" })).toHaveCount(0);

    await hint.getByRole("button", { name: "Để sau" }).click();
    await expect(hint).toHaveCount(0);
    await page.reload();
    await page.waitForTimeout(3000);
    await expect(page.locator("[data-tour-hint]")).toHaveCount(0);
    expect(writes()).toEqual([]);
  });

  test("'Xem ngay' chạy bài chính của vai trò (Check-in khách)", async ({ page }) => {
    await page.addInitScript(() => {
      if (sessionStorage.getItem("gt-e2e-cleared")) return;
      sessionStorage.setItem("gt-e2e-cleared", "1");
      localStorage.removeItem("sfc-tours:v1");
    });
    await page.goto("/staff");
    await page.locator("[data-tour-hint]").getByRole("button", { name: "Xem ngay" }).click({
      timeout: 8000,
    });
    await expect(bubbleOf(page)).toContainText("Hướng dẫn: Check-in khách");
  });
});

test.describe("giảm chuyển động (AC-06.3)", () => {
  test("bài chạy, vùng sáng đúng đích, Rái Cá không bay", async ({ page, playwright }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const tour = tourOf("browse-guest");
    const api = await playwright.request.newContext({ baseURL: E2E_WEB_URL });
    const { slug, date } = await venuePageTarget(api);
    await api.dispose();
    await page.goto(`/venues/${slug}?date=${date}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await openTour(page, tour.title);
    await expect(bubbleOf(page)).toBeVisible();
    await page.waitForTimeout(400);
    const flights = await page.evaluate(
      () =>
        document
          .getAnimations()
          .filter((a) =>
            (a.effect as KeyframeEffect | null)?.target?.matches?.("[data-tour-mascot]"),
          )
          .filter((a) => a.playState === "running").length,
    );
    expect(flights, "Rái Cá không có hoạt ảnh bay").toBe(0);
    await walkTour(page, tour);
  });
});
