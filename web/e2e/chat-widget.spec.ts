import { expect, test } from "@playwright/test";

// Widget chat Rái Cá (khách chưa đăng nhập): mở, bấm mục menu, nhận câu trả lời, Esc đóng.
test.describe("widget chat", () => {
  test("mở, hỏi bằng mục menu, nhận câu trả lời, Esc đóng và trả focus về nút nổi", async ({
    page,
  }) => {
    await page.goto("/");
    const launcher = page.getByRole("button", { name: "Mở trò chuyện với Rái Cá" });
    await launcher.click();

    const panel = page.getByRole("dialog", { name: "Trò chuyện với Rái Cá" });
    await expect(panel).toBeVisible();
    await panel
      .getByRole("list", { name: "Câu hỏi gợi ý" })
      .getByRole("button", { name: "Cách đặt sân" })
      .click();

    // Rái Cá "gõ" từng chữ nên câu trả lời hiện dần; đợi tới khi có link kèm theo
    const messages = panel.getByRole("list", { name: "Tin nhắn" });
    await expect(messages).toContainText("Để đặt sân bạn làm như sau");
    await expect(messages.getByRole("link", { name: "Tìm cụm sân" })).toHaveAttribute(
      "href",
      "/venues",
    );

    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    await expect(launcher).toBeFocused();
  });
});
