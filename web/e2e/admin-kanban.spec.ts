import { expect, test } from "@playwright/test";
import { ACCOUNTS } from "./env";

// Quản lý kéo thẻ Kanban sang cột khác. Dùng bàn phím (Space nhấc, mũi tên di chuyển, Space thả): đây
// là cách dnd-kit hỗ trợ sẵn, ổn định hơn kéo chuột và đồng thời kiểm tra khả năng dùng bằng bàn phím.
test.describe("bảng công việc Kanban", () => {
  test.use({ storageState: ACCOUNTS.admin.file });

  test("kéo thẻ từ Đang làm sang Xong và giữ nguyên sau khi tải lại", async ({ page }) => {
    await page.goto("/admin/tasks");
    const title = "Bơm bóng pickleball";
    const inDoing = page
      .getByRole("region", { name: "Đang làm" })
      .getByRole("article", { name: title });
    const inDone = page.getByRole("region", { name: "Xong" }).getByRole("article", { name: title });
    await expect(inDoing).toBeVisible();

    await inDoing.focus();
    await page.keyboard.press("Space");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Space");

    await expect(inDone).toBeVisible();
    await expect(inDoing).toHaveCount(0);

    await page.reload();
    await expect(inDone).toBeVisible();
  });
});
