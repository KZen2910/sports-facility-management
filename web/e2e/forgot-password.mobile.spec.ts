import { expect, test } from "@playwright/test";
import { nextPoolEmail } from "./account-pool";
import { NO_SESSION } from "./env";
import { KNOWN_CODE, NEW_PASSWORD, RESET_DONE_NOTICE, insertResetCode } from "./reset-code-support";

// forgot-password-otp TC-1099 (AC-05.2): 375px, đi hết luồng chỉ bằng bàn phím. Project "mobile" (tên tệp
// khớp /mobile\.spec\.ts/). KHÔNG chạy cục bộ: chỉ chạy ở CI. Dùng 1 lần gửi mã và 1 lần đặt lại
// (limiter không nới, xem forgot-password.spec.ts).

test.use({ storageState: NO_SESSION });
// Giới hạn 5 lần / 15 phút / IP không được nới cho E2E: retry sẽ gặp 429 và che lỗi thật, nên không retry.
test.describe.configure({ retries: 0 });

const noScrollX = () =>
  document.documentElement.scrollWidth <= document.documentElement.clientWidth;

test("TC-1099: 375px, hoàn thành luồng bằng bàn phím, không cuộn ngang, nút >= 44px", async ({
  page,
}) => {
  const email = nextPoolEmail();
  await page.goto("/forgot-password");
  expect(await page.evaluate(noScrollX)).toBe(true);

  // Bước 1: focus ô email, gõ, Enter gửi form
  await page.getByLabel("Email").focus();
  await page.keyboard.type(email);
  const sendBox = await page.getByRole("button", { name: "Gửi mã" }).boundingBox();
  expect(sendBox?.height ?? 0).toBeGreaterThanOrEqual(43.5);
  await page.keyboard.press("Enter");

  // Bước 2: ô mã tự được focus; bàn phím số, gợi ý mã từ tin nhắn
  await expect(page.getByRole("heading", { level: 1, name: "Nhập mã xác nhận" })).toBeVisible();
  const code = page.getByLabel("Mã xác nhận");
  await expect(code).toBeFocused();
  await expect(code).toHaveAttribute("inputmode", "numeric");
  await expect(code).toHaveAttribute("autocomplete", "one-time-code");
  expect(await page.evaluate(noScrollX)).toBe(true);
  insertResetCode(email, KNOWN_CODE);

  await page.keyboard.type(KNOWN_CODE);
  await page.keyboard.press("Tab"); // Mật khẩu mới
  await expect(page.getByLabel("Mật khẩu mới", { exact: true })).toBeFocused();
  await page.keyboard.type(NEW_PASSWORD);
  await page.keyboard.press("Tab"); // nút Hiện / Ẩn mật khẩu
  await expect(page.getByRole("button", { name: "Hiện mật khẩu" }).first()).toBeFocused();
  await page.keyboard.press("Tab"); // Nhập lại mật khẩu mới
  await expect(page.getByLabel("Nhập lại mật khẩu mới")).toBeFocused();
  await page.keyboard.type(NEW_PASSWORD);
  await page.keyboard.press("Enter");

  await expect(page).toHaveURL((url) => url.pathname === "/login");
  await expect(page.getByRole("status").filter({ hasText: RESET_DONE_NOTICE })).toHaveText(
    RESET_DONE_NOTICE,
  );
});
