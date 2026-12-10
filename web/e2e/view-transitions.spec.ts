import { expect, test, type Page } from "@playwright/test";
import { ACCOUNTS } from "./env";

// Chuyển trang bằng View Transitions (ux-power, roadmap bước 23, PR-3): TC-195 (Back / Forward, header và
// menu đứng yên, focus h1), TC-196 (giảm chuyển động), TC-197 (bấm nhanh qua 5 trang và gõ), TC-198 (chọn
// trang từ Ctrl+K). Dùng tài khoản Quản lý trên máy tính (menu cột trái). Locator dùng `exact`; không dùng
// getByRole("main") vì ở màn rộng nó gồm cả sidebar, nên lấy `main h1` cho tiêu đề trang.

test.use({ storageState: ACCOUNTS.admin.file });

const menu = (page: Page) => page.getByRole("navigation", { name: "Menu quản trị", exact: true });
const navLink = (page: Page, name: string) => menu(page).getByRole("link", { name, exact: true });
const heading = (page: Page) => page.locator("main h1");

declare global {
  interface Document {
    __vtCalls?: number;
  }
  interface Window {
    /** Animation chuyển trang (`::view-transition*`) chụp ngay khi `transition.ready` của lần gọi gần nhất. */
    __vtAnimations?: { target: string; duration: number }[];
  }
}

/**
 * Bọc document.startViewTransition: đếm số lần React gọi (chứng tỏ hiệu ứng chuyển trang đã chạy) và,
 * ngay khi `transition.ready`, lưu các animation `::view-transition*` vào window để assert thời lượng.
 */
async function countViewTransitions(page: Page): Promise<void> {
  await page.evaluate(() => {
    const original = document.startViewTransition?.bind(document);
    document.__vtCalls = 0;
    window.__vtAnimations = undefined;
    if (!original) return;
    document.startViewTransition = ((arg?: ViewTransitionUpdateCallback) => {
      document.__vtCalls = (document.__vtCalls ?? 0) + 1;
      const transition = original(arg);
      transition.ready
        .then(() => {
          window.__vtAnimations = document
            .getAnimations()
            .map((a) => ({
              target: (a.effect as KeyframeEffect | null)?.pseudoElement ?? "",
              duration: Number(a.effect?.getComputedTiming().duration ?? 0),
            }))
            .filter((a) => a.target.startsWith("::view-transition"));
        })
        .catch(() => undefined);
      return transition;
    }) as typeof document.startViewTransition;
  });
}

const viewTransitionCalls = (page: Page) => page.evaluate(() => document.__vtCalls ?? 0);

test("TC-195: Đơn đặt sân → Lịch tổng; Back; Forward. Menu đứng yên, focus ở h1", async ({
  page,
}) => {
  await page.goto("/admin/bookings");
  await expect(heading(page)).toHaveText("Đơn đặt sân");
  // Đánh dấu nút menu: nếu menu bị dựng lại (remount) thì dấu biến mất
  await menu(page).evaluate((el) => el.setAttribute("data-e2e-stable", "1"));
  await countViewTransitions(page);

  // Làm chậm API (GET) để thấy skeleton của trang mới trong lúc chờ dữ liệu
  await page.route(/\/api\//, async (route) => {
    if (route.request().method() === "GET") await new Promise((r) => setTimeout(r, 1500));
    await route.continue();
  });
  await navLink(page, "Lịch tổng").click();
  await expect(page).toHaveURL(/\/admin\/calendar(\?|$)/);
  await expect(page.locator('main [data-slot="skeleton"]').first()).toBeVisible();
  await page.unroute(/\/api\//);
  await expect(heading(page)).toHaveText("Lịch tổng");
  await expect(heading(page)).toBeFocused();
  // Đúng một lần bấm menu thì đúng một lần chuyển trang (không gọi trùng)
  expect(await viewTransitionCalls(page)).toBe(1);

  await page.goBack();
  await expect(page).toHaveURL(/\/admin\/bookings(\?|$)/);
  await expect(heading(page)).toHaveText("Đơn đặt sân");
  await expect(heading(page)).toBeFocused();
  // Back / Forward KHÔNG bắt buộc có hiệu ứng: Next chạy popstate đồng bộ để khôi phục vị trí cuộn, React
  // gộp thêm SyncLane nên bỏ qua View Transition (react-dom `flushSyncWorkAcrossRoots_impl`). Chỉ kiểm
  // đúng URL, đúng nội dung và focus ở h1 (AC-06.1).

  await page.goForward();
  await expect(page).toHaveURL(/\/admin\/calendar(\?|$)/);
  await expect(heading(page)).toHaveText("Lịch tổng");
  await expect(heading(page)).toBeFocused();

  await expect(menu(page)).toHaveAttribute("data-e2e-stable", "1");
});

test.describe("giảm chuyển động", () => {
  test.use({ reducedMotion: "reduce" });

  test("TC-196: giảm chuyển động: chuyển trang vẫn chạy nhưng mọi animation chuyển trang có thời lượng 0", async ({
    page,
  }) => {
    await page.goto("/admin/bookings");
    await expect(heading(page)).toHaveText("Đơn đặt sân");
    await countViewTransitions(page);

    await navLink(page, "Lịch tổng").click();
    await expect(heading(page)).toHaveText("Lịch tổng");
    // Hiệu ứng có chạy (React đã gọi startViewTransition) và đã chụp animation ngay khi `ready`
    expect(await viewTransitionCalls(page)).toBe(1);
    await expect
      .poll(() => page.evaluate(() => window.__vtAnimations?.length ?? 0))
      .toBeGreaterThan(0);
    const animations = await page.evaluate(() => window.__vtAnimations ?? []);
    expect(animations.filter((a) => a.duration !== 0)).toEqual([]);
  });
});

test("TC-197: bấm menu nhanh qua 5 trang, vừa chuyển vừa gõ: không lỗi, không mất ký tự, không kẹt", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });

  await page.goto("/admin");
  await expect(heading(page)).toHaveText("Tổng quan");

  // Bấm liên tiếp, không đợi trang trước xong
  for (const name of ["Cụm sân", "Bảng giá", "Đơn đặt sân", "Lịch tổng", "Khách hàng"]) {
    await navLink(page, name).click();
  }
  await expect(page).toHaveURL(/\/admin\/customers$/);

  // Gõ chen ngay khi ô nhập vừa hiện (chưa đợi h1 / hiệu ứng xong): ký tự không bị mất, focus không bị giật
  const search = page.getByRole("searchbox", { name: "Tìm kiếm", exact: true });
  await search.click();
  await search.pressSequentially("nguyen", { delay: 40 });
  await expect(search).toHaveValue("nguyen");
  await expect(heading(page)).toHaveText("Khách hàng");
  await expect(search).toBeFocused();

  // Không kẹt hiệu ứng: không còn animation chuyển trang nào đang chạy
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          document
            .getAnimations()
            .filter(
              (a) =>
                ((a.effect as KeyframeEffect | null)?.pseudoElement ?? "").startsWith(
                  "::view-transition",
                ) && a.playState === "running",
            ).length,
      ),
    )
    .toBe(0);
  // Trang vẫn bấm được
  await navLink(page, "Tổng quan").click();
  await expect(page).toHaveURL(/\/admin$/);
  expect(errors).toEqual([]);
});

test("TC-198: chọn trang từ Ctrl+K: cùng hiệu ứng, khung đóng, focus ở h1", async ({ page }) => {
  await page.goto("/admin/bookings");
  await expect(heading(page)).toHaveText("Đơn đặt sân");
  await expect(page.getByRole("button", { name: "Tìm nhanh", exact: true })).toBeVisible();
  await countViewTransitions(page);

  await page.keyboard.press("Control+K");
  const dialog = page.getByRole("dialog", { name: "Tìm nhanh", exact: true });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("combobox", { name: "Tìm nhanh", exact: true }).fill("lich tong");
  await expect(dialog.getByRole("option", { name: "Lịch tổng", exact: true })).toBeVisible();
  await page.keyboard.press("Enter");

  await expect(page).toHaveURL(/\/admin\/calendar(\?|$)/);
  await expect(dialog).toHaveCount(0);
  await expect(heading(page)).toHaveText("Lịch tổng");
  // Khung Tìm nhanh trả focus về chỗ cũ khi đóng; h1 phải là nơi giữ focus sau khi trang mới hiện
  await expect(heading(page)).toBeFocused();
  expect(await viewTransitionCalls(page)).toBeGreaterThan(0);
});

test.describe("điện thoại 375px", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("TC-195b: menu mobile: chọn Lịch tổng thì ngăn kéo đóng và focus ở h1 (không về nút Mở menu)", async ({
    page,
  }) => {
    await page.goto("/admin/bookings");
    await expect(heading(page)).toHaveText("Đơn đặt sân");
    await page.getByRole("button", { name: "Mở menu", exact: true }).click();
    const sheet = page.getByRole("dialog", { name: "Quản trị", exact: true });
    await expect(sheet).toBeVisible();
    await sheet.getByRole("link", { name: "Lịch tổng", exact: true }).click();

    await expect(page).toHaveURL(/\/admin\/calendar(\?|$)/);
    await expect(sheet).toHaveCount(0);
    await expect(heading(page)).toHaveText("Lịch tổng");
    await expect(heading(page)).toBeFocused();
  });
});
