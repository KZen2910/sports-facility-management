import { expect, test } from "@playwright/test";
import { ACCOUNTS } from "./env";
import { bookPhrase, cleanupSlot, findFreeSlot, openWidget, say } from "./ai-support";

// ai-assistant TC-138: trợ lý AI dùng được ở 375px (project "mobile": Pixel 5 thu về 375x667) và 360px:
// không tràn ngang, nút xác nhận >= 44px bấm được, thẻ và danh sách sân đọc được.

test.use({ storageState: ACCOUNTS.customer.file });

for (const width of [375, 360]) {
  test(`TC-138: ${width}px: hỏi → thẻ → bấm Xác nhận, không cuộn ngang, nút >= 44px`, async ({
    page,
    baseURL,
  }) => {
    await page.setViewportSize({ width, height: 667 });
    const slot = await findFreeSlot(baseURL, ACCOUNTS.customer.file, 9, width === 375 ? 0 : 1);
    try {
      await page.goto("/");
      const panel = await openWidget(page);
      await say(page, "tim san tối mai");
      await expect(panel.getByRole("list", { name: "Tin nhắn" })).toContainText(
        "Mình đã tra cứu xong",
      );
      await say(page, bookPhrase(slot));
      const card = panel.getByRole("group", { name: "Đề xuất đặt sân" });
      await expect(card).toBeVisible();

      const confirm = card.getByRole("button", { name: "Xác nhận đặt" });
      await confirm.scrollIntoViewIfNeeded();
      const box = await confirm.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
      const cardBox = await card.boundingBox();
      expect((cardBox?.x ?? -1) + (cardBox?.width ?? 0)).toBeLessThanOrEqual(width);

      const overflow = await page.evaluate(() => ({
        page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        panel:
          (document.querySelector("[role=dialog]")?.scrollWidth ?? 0) -
          (document.querySelector("[role=dialog]")?.clientWidth ?? 0),
      }));
      expect(overflow.page).toBeLessThanOrEqual(0);
      expect(overflow.panel).toBeLessThanOrEqual(0);

      await confirm.click();
      await expect(card.getByText("Đã đặt")).toBeVisible();
    } finally {
      await cleanupSlot(baseURL, ACCOUNTS.customer.file, slot);
    }
  });
}
