import { expect, test } from "@playwright/test";
import { ACCOUNTS } from "./env";
import {
  bookPhrase,
  bookViaApi,
  cleanupSlot,
  findFreeSlot,
  findMyBooking,
  openWidget,
  say,
} from "./ai-support";

// Trợ lý AI trong widget (ai-assistant, roadmap bước 24, TC-135..TC-139). API chạy AI_ENABLED=true +
// AI_FAKE_MODEL=1 trên database _e2e (playwright.config.ts): mô hình giả điều khiển bằng cụm trong tin
// (xem ai-support.ts), không cần khoá Anthropic. Đơn do test tạo được HUỶ ở `finally` để customer@ không
// chạm trần 10 đơn sắp tới. Giờ / sân chọn động nên chạy lại lúc nào cũng được.

const FIXED_ANSWER = "Mình đã tra cứu xong";

test.describe("Khách đăng nhập hỏi AI rồi đặt / huỷ qua thẻ", () => {
  test.use({ storageState: ACCOUNTS.customer.file });

  test("TC-135: hỏi → danh sách sân → thẻ đặt → Xác nhận → 'Đã đặt' → đơn xuất hiện ở Đơn của tôi", async ({
    page,
    baseURL,
  }) => {
    const slot = await findFreeSlot(baseURL, ACCOUNTS.customer.file, 6);
    try {
      await page.goto("/");
      const panel = await openWidget(page);
      await expect(panel.getByLabel("Nhập câu hỏi cho Rái Cá")).toHaveAttribute(
        "placeholder",
        "Hỏi Rái Cá về sân, giờ trống, giá…",
      );
      await expect(panel.getByText(/Trả lời bởi AI, có thể sai/)).toBeVisible();

      await say(page, "tim san tối mai");
      const list = panel.getByRole("list", { name: "Tin nhắn" });
      await expect(list).toContainText(FIXED_ANSWER);
      await expect(list.getByRole("link", { name: /Xem sân/ }).first()).toHaveAttribute(
        "href",
        /^\/venues\/[a-z0-9-]+$/,
      );

      await say(page, bookPhrase(slot));
      const card = panel.getByRole("group", { name: "Đề xuất đặt sân" });
      await expect(card).toBeVisible();
      const [y, m, d] = slot.date.split("-");
      await expect(card).toContainText(`${d}/${m}/${y}`);
      await expect(card).toContainText(`${slot.start} – ${slot.end}`);
      await expect(card).toContainText(/\d{1,3}(\.\d{3})*\s₫/);
      await card.getByRole("button", { name: "Xác nhận đặt" }).click();
      await expect(card.getByText("Đã đặt")).toBeVisible();
      await card.getByRole("link", { name: "Xem đơn" }).click();

      await expect(page).toHaveURL(/\/account\/bookings/);
      const bookings = page.getByRole("main");
      await expect(bookings).toContainText(`${d}/${m}/${y}`);
      await expect(bookings).toContainText(slot.start);
      expect(await findMyBooking(baseURL, ACCOUNTS.customer.file, slot)).not.toBeNull();
    } finally {
      await cleanupSlot(baseURL, ACCOUNTS.customer.file, slot);
    }
  });

  test("TC-136: thẻ huỷ → Xác nhận huỷ → đơn CANCELLED; thẻ đặt khi khung vừa được đặt → báo tiếng Việt, không đơn trùng", async ({
    page,
    baseURL,
  }) => {
    const slot = await findFreeSlot(baseURL, ACCOUNTS.customer.file, 7);
    const other = await findFreeSlot(baseURL, ACCOUNTS.customer.file, 8);
    try {
      const bookingId = await bookViaApi(baseURL, ACCOUNTS.customer.file, slot);
      await page.goto("/");
      const panel = await openWidget(page);

      await say(page, `huy ${bookingId}`);
      const cancelCard = panel.getByRole("group", { name: "Đề xuất huỷ đơn" });
      await expect(cancelCard).toBeVisible();
      await expect(panel.getByRole("button", { name: /Hoàn tác/ })).toHaveCount(0);
      await cancelCard.getByRole("button", { name: "Xác nhận huỷ" }).click();
      await expect(cancelCard.getByText("Đã huỷ")).toBeVisible();
      expect(await findMyBooking(baseURL, ACCOUNTS.customer.file, slot)).toBeNull();

      // Thẻ đặt, rồi khung bị đặt trước khi bấm xác nhận
      await say(page, bookPhrase(other));
      const bookCard = panel.getByRole("group", { name: "Đề xuất đặt sân" });
      await expect(bookCard).toBeVisible();
      await bookViaApi(baseURL, ACCOUNTS.customer.file, other);
      await bookCard.getByRole("button", { name: "Xác nhận đặt" }).click();
      await expect(bookCard).toContainText("Bạn đã đặt khung giờ này rồi");
      await expect(bookCard.getByRole("button", { name: "Xác nhận đặt" })).toHaveCount(0);
      await expect(panel).not.toContainText(/ALREADY_BOOKED|409/);
    } finally {
      await cleanupSlot(baseURL, ACCOUNTS.customer.file, slot);
      await cleanupSlot(baseURL, ACCOUNTS.customer.file, other);
    }
  });
});

test.describe("Khách vãng lai và các trạng thái lỗi", () => {
  test("TC-137: vãng lai hỏi 'đơn của tôi' → nút Đăng nhập quay lại trang đang xem", async ({
    page,
  }) => {
    await page.goto("/venues");
    const panel = await openWidget(page);
    await say(page, "don cua toi");
    const list = panel.getByRole("list", { name: "Tin nhắn" });
    await expect(list).toContainText(FIXED_ANSWER);
    await expect(list.getByRole("link", { name: "Đăng nhập" })).toHaveAttribute(
      "href",
      "/login?next=%2Fvenues",
    );
  });

  test("TC-137: AI tắt (status OFF) → menu soạn sẵn như bước 15, không gọi /ask", async ({
    page,
  }) => {
    await page.route("**/api/ai/status", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ data: { available: false, reason: "OFF", quota: null } }),
      }),
    );
    let asked = false;
    page.on("request", (req) => {
      if (req.url().includes("/api/ai/ask")) asked = true;
    });
    await page.goto("/");
    const panel = await openWidget(page);
    await expect(panel.getByLabel("Nhập câu hỏi cho Rái Cá")).toHaveAttribute(
      "placeholder",
      "Nhập câu hỏi…",
    );
    await expect(panel.getByText(/Trả lời bởi AI/)).toHaveCount(0);
    await panel
      .getByRole("list", { name: "Câu hỏi gợi ý" })
      .getByRole("button", { name: "Cách đặt sân" })
      .click();
    await expect(panel.getByRole("list", { name: "Tin nhắn" })).toContainText(
      "Để đặt sân bạn làm như sau",
    );
    expect(asked).toBe(false);
  });

  for (const [label, status, body, text] of [
    [
      "hết lượt",
      429,
      {
        error: {
          code: "AI_QUOTA_EXCEEDED",
          message: "x",
          details: { resetAt: "2999-01-01T00:00:00.000Z" },
        },
      },
      "Bạn đã dùng hết lượt hỏi Rái Cá AI hôm nay",
    ],
    [
      "tạm nghỉ (503)",
      503,
      { error: { code: "AI_UNAVAILABLE", message: "x", details: { reason: "UPSTREAM" } } },
      "Trợ lý AI đang tạm nghỉ, bạn chọn câu hỏi bên dưới nhé",
    ],
  ] as const) {
    test(`TC-137: ${label} → thông báo tiếng Việt + menu, widget không vỡ`, async ({ page }) => {
      await page.route("**/api/ai/ask", (route) =>
        route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) }),
      );
      await page.goto("/");
      const panel = await openWidget(page);
      await say(page, "tối mai còn sân không");
      await expect(panel.getByRole("list", { name: "Tin nhắn" })).toContainText(text);
      await expect(panel.getByRole("list", { name: "Câu hỏi gợi ý" })).toBeVisible();
      await expect(panel).not.toContainText(/429|503|AI_/);
    });
  }
});

test.describe("Nhân viên và Quản lý không dùng AI", () => {
  for (const account of [ACCOUNTS.staff, ACCOUNTS.admin]) {
    test.describe(account.email, () => {
      test.use({ storageState: account.file });

      test(`TC-139: ${account.email} mở widget như bước 15–17, không gọi /api/ai/*`, async ({
        page,
      }) => {
        const aiCalls: string[] = [];
        page.on("request", (req) => {
          if (req.url().includes("/api/ai/")) aiCalls.push(req.url());
        });
        await page.goto(account === ACCOUNTS.staff ? "/staff" : "/admin");
        const panel = await openWidget(page);
        await expect(panel.getByLabel("Nhập câu hỏi cho Rái Cá")).toHaveAttribute(
          "placeholder",
          "Nhập câu hỏi…",
        );
        await expect(panel.getByText(/Trả lời bởi AI/)).toHaveCount(0);
        await say(page, "tim san");
        await expect(panel.getByRole("list", { name: "Tin nhắn" })).toContainText(
          "Rái Cá chưa hiểu câu này",
        );
        expect(aiCalls).toEqual([]);
      });
    });
  }
});
