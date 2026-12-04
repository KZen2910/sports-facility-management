import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { ACCOUNTS } from "./env";
import { closeOpenCustomerChat, ensureOpenCustomerChat } from "./support";

// Chat với nhân viên (live-chat, roadmap bước 17): hai trình duyệt thật (khách và nhân viên) nói chuyện
// qua luồng SSE đi qua rewrite /api/* của `next start`. Chạy trên cùng bản build như các spec khác, nên
// đây cũng là phép thử SSE không bị gom buffer khi tự host (design live-chat 5).
//
// Dữ liệu: customer@ (khách, không có cuộc đang mở trong seed) nhắn tới cụm "Sân thể thao Ánh Dương"
// (staff@ được gán). Các test trong khối chạy theo thứ tự và dùng chung cuộc trò chuyện đó.

const VENUE_NAME = "Sân thể thao Ánh Dương";
const FIRST_MESSAGE = "Cho mình hỏi sân tối nay còn trống không?";
const REPLY = "Chào bạn, bên mình còn sân lúc 19h";
const LAUNCHER = /^Mở trò chuyện/;
const REALTIME_MS = 6000;
// Ô nhập đổi nhãn theo giờ trực của cụm: "Nhập tin nhắn" trong giờ, "Để lại lời nhắn" ngoài giờ
// (06:00–23:00). CI chạy lúc nào cũng được nên chấp nhận cả hai.
const MESSAGE_BOX = /^(Nhập tin nhắn|Để lại lời nhắn)$/;

const unreadInTitle = async (page: Page): Promise<number> =>
  Number(/^\((\d+)\)/.exec(await page.title())?.[1] ?? 0);

async function openWidget(page: Page) {
  await page.getByRole("button", { name: LAUNCHER }).click();
  const panel = page.getByRole("dialog", { name: "Trò chuyện với Rái Cá" });
  await expect(panel).toBeVisible();
  return panel;
}

/** Khách: Rái Cá → "Gặp nhân viên" → chọn cụm → gửi tin đầu (kèm tóm tắt câu đã hỏi bot). */
async function startChatAsCustomer(page: Page, text: string) {
  await page.goto("/");
  const panel = await openWidget(page);
  const bot = panel.getByRole("list", { name: "Tin nhắn" });
  await panel
    .getByRole("list", { name: "Câu hỏi gợi ý" })
    .getByRole("button", { name: "Liên hệ" })
    .click();
  await expect(bot).toContainText("Địa chỉ và giờ mở cửa");
  await panel
    .getByRole("list", { name: "Câu hỏi gợi ý" })
    .getByRole("button", { name: "Gặp nhân viên" })
    .click();
  await expect(bot).toContainText("Mình sẽ chuyển bạn sang nhân viên sân nhé");
  await bot.getByRole("button", { name: "Gặp nhân viên" }).click();

  const venue = panel.getByRole("region", { name: "Cụm sân" });
  await venue.getByRole("button", { name: "Đổi cụm" }).click();
  await venue.getByRole("radio", { name: new RegExp(VENUE_NAME) }).click();
  await expect(panel.getByLabel("Gửi kèm câu bạn đã hỏi Rái Cá")).toBeChecked();

  await panel.getByRole("textbox", { name: /Nhập tin nhắn|Để lại lời nhắn/ }).fill(text);
  await panel.getByRole("button", { name: "Gửi tin nhắn" }).click();
  await expect(panel.getByRole("list", { name: "Tin nhắn" })).toContainText(text);
  return panel;
}

test.describe.serial("khách ↔ nhân viên", () => {
  let customerContext: BrowserContext;
  let staffContext: BrowserContext;
  let customer: Page;
  let staff: Page;
  let panel: ReturnType<Page["getByRole"]>;
  const dialogs: string[] = [];

  test.beforeAll(async ({ browser }, testInfo) => {
    const baseURL = testInfo.project.use.baseURL;
    // Bắt đầu từ trạng thái "khách chưa có cuộc nào đang mở", dù DB còn cuộc của lần chạy trước
    await closeOpenCustomerChat(baseURL, ACCOUNTS.customer.file);
    customerContext = await browser.newContext({ baseURL, storageState: ACCOUNTS.customer.file });
    staffContext = await browser.newContext({ baseURL, storageState: ACCOUNTS.staff.file });
    customer = await customerContext.newPage();
    staff = await staffContext.newPage();
    for (const page of [customer, staff]) {
      page.on("dialog", (dialog) => {
        dialogs.push(dialog.message());
        void dialog.dismiss();
      });
    }
  });
  test.afterAll(async () => {
    await customerContext?.close();
    await staffContext?.close();
  });

  test("TC-262: khách gửi tin → nhân viên thấy tiêu đề '(n)' ngay, mở Hộp thư thấy tóm tắt và tin", async () => {
    test.setTimeout(120_000);
    // Nhân viên đang ở một trang /staff khác (luồng SSE mở sẵn, StaffRealtimeProvider)
    const streamOpened = staff.waitForResponse((r) => r.url().endsWith("/api/chat/stream"));
    await staff.goto("/staff/tasks");
    await streamOpened;
    await expect.poll(() => staff.title()).toContain("|");
    const before = await unreadInTitle(staff);

    panel = await startChatAsCustomer(customer, FIRST_MESSAGE);

    await expect
      .poll(() => unreadInTitle(staff), { timeout: REALTIME_MS, message: "tiêu đề tab '(n)' tăng" })
      .toBe(before + 1);

    await staff.goto("/staff/inbox");
    await expect(staff.getByRole("heading", { level: 1, name: "Hộp thư" })).toBeVisible();
    await staff.getByRole("link", { name: new RegExp(FIRST_MESSAGE.slice(0, 20)) }).click();
    const thread = staff.getByRole("list", { name: "Tin nhắn" });
    await expect(thread).toContainText(FIRST_MESSAGE);
    await expect(thread).toContainText("Đã hỏi Rái Cá");
    await expect(thread).toContainText("Liên hệ");
  });

  test("TC-263: hai bên thấy 'đang gõ…', nhân viên trả lời ≤ vài giây có tên + cụm, khách thấy 'Đã xem'", async () => {
    test.setTimeout(60_000);
    // Nhân viên mở cuộc → khách thấy "Đã xem" dưới tin cuối của mình
    await expect(panel.getByText("Đã xem")).toBeVisible({ timeout: REALTIME_MS });

    // Khách gõ → nhân viên thấy "<tên> đang gõ…"
    const customerBox = panel.getByRole("textbox", { name: MESSAGE_BOX });
    await customerBox.fill("đang soạn tin");
    await expect(staff.getByText(/đang gõ…/)).toBeVisible({ timeout: REALTIME_MS });
    await customerBox.fill("");

    // Nhân viên gõ → khách thấy "Nhân viên đang gõ…", rồi gửi
    const staffBox = staff.getByRole("textbox", { name: MESSAGE_BOX });
    await staffBox.fill(REPLY);
    await expect(panel.getByText("Nhân viên đang gõ…")).toBeVisible({ timeout: REALTIME_MS });
    await staffBox.press("Enter");

    const messages = panel.getByRole("list", { name: "Tin nhắn" });
    await expect(messages).toContainText(REPLY, { timeout: REALTIME_MS });
    await expect(messages).toContainText(new RegExp(`– Nhân viên ${VENUE_NAME}`));
    await expect(panel.getByText("Nhân viên đang gõ…")).toHaveCount(0);
  });

  test("TC-273: tin chứa HTML hiện nguyên văn ở cả hai phía, không chạy script", async () => {
    const payload = "<img src=x onerror=alert(1)>";
    const box = panel.getByRole("textbox", { name: MESSAGE_BOX });
    await box.fill(payload);
    await box.press("Enter");
    await expect(panel.getByRole("list", { name: "Tin nhắn" })).toContainText(payload);
    await expect(staff.getByRole("list", { name: "Tin nhắn" })).toContainText(payload, {
      timeout: REALTIME_MS,
    });
    expect(await customer.locator("img[src='x']").count()).toBe(0);
    expect(await staff.locator("img[src='x']").count()).toBe(0);
    expect(dialogs).toEqual([]);
  });

  test("TC-269 / TC-270: luồng SSE bị ngắt → 'Đang kết nối lại…'; nối lại thì có đủ 2 tin nhân viên gửi lúc đó, không trùng", async () => {
    test.setTimeout(120_000);
    // Chromium không cắt luồng đang mở khi setOffline, nên chặn các lần nối luồng mới rồi tải lại trang
    await customer.route("**/api/chat/stream", (route) => route.abort("connectionfailed"));
    await customer.reload();
    panel = await openWidget(customer);
    await panel
      .getByRole("list", { name: "Câu hỏi gợi ý" })
      .getByRole("button", { name: "Gặp nhân viên" })
      .click();
    await panel
      .getByRole("list", { name: "Tin nhắn" })
      .getByRole("button", { name: "Gặp nhân viên" })
      .click();
    const messages = panel.getByRole("list", { name: "Tin nhắn" });
    await expect(messages).toContainText(REPLY);
    await expect(panel.getByText("Đang kết nối lại…")).toBeVisible({ timeout: 15_000 });

    const staffBox = staff.getByRole("textbox", { name: MESSAGE_BOX });
    for (const text of ["tin lúc mất luồng 1", "tin lúc mất luồng 2"]) {
      await staffBox.fill(text);
      await staffBox.press("Enter");
      await expect(staff.getByRole("list", { name: "Tin nhắn" })).toContainText(text);
    }
    await expect(messages).not.toContainText("tin lúc mất luồng 2");

    await customer.unroute("**/api/chat/stream");
    await expect(messages).toContainText("tin lúc mất luồng 2", { timeout: 45_000 });
    await expect(messages.getByText("tin lúc mất luồng 1")).toHaveCount(1);
    await expect(messages.getByText("tin lúc mất luồng 2")).toHaveCount(1);
    await expect(panel.getByText("Đang kết nối lại…")).toHaveCount(0);
  });

  test("TC-264: nhân viên kết thúc → khách thấy dòng kết thúc và 'Bắt đầu cuộc mới'; gửi tin mới được", async () => {
    test.setTimeout(60_000);
    await staff.getByRole("button", { name: "Kết thúc trò chuyện" }).click();
    await staff.getByRole("alertdialog").getByRole("button", { name: "Kết thúc" }).click();
    await expect(staff.getByLabel(MESSAGE_BOX)).toHaveCount(0);

    const messages = panel.getByRole("list", { name: "Tin nhắn" });
    await expect(messages).toContainText("Nhân viên đã kết thúc trò chuyện", {
      timeout: REALTIME_MS,
    });
    await expect(panel.getByRole("textbox", { name: MESSAGE_BOX })).toHaveCount(0);
    await panel.getByRole("button", { name: "Bắt đầu cuộc mới" }).click();

    await expect(panel.getByRole("region", { name: "Cụm sân" })).toBeVisible();
    const venue = panel.getByRole("region", { name: "Cụm sân" });
    if (!(await venue.getByText(VENUE_NAME, { exact: true }).isVisible())) {
      await venue.getByRole("button", { name: "Đổi cụm" }).click();
      await venue.getByRole("radio", { name: new RegExp(VENUE_NAME) }).click();
    }
    await panel
      .getByRole("textbox", { name: /Nhập tin nhắn|Để lại lời nhắn/ })
      .fill("Tin của cuộc mới");
    await panel.getByRole("button", { name: "Gửi tin nhắn" }).click();
    await expect(panel.getByRole("list", { name: "Tin nhắn" })).toContainText("Tin của cuộc mới");
  });

  test("TC-274: hai tab của khách: tab 1 kết thúc, tab 2 gửi tin → báo đã kết thúc, tin không lưu", async () => {
    test.setTimeout(60_000);
    const second = await customerContext.newPage();
    await second.goto("/");
    const secondPanel = await openWidget(second);
    // Mở lại cuộc đang mở ở tab 2
    await secondPanel
      .getByRole("list", { name: "Câu hỏi gợi ý" })
      .getByRole("button", { name: "Gặp nhân viên" })
      .click();
    await secondPanel
      .getByRole("list", { name: "Tin nhắn" })
      .getByRole("button", { name: "Gặp nhân viên" })
      .click();
    await expect(secondPanel.getByRole("list", { name: "Tin nhắn" })).toContainText(
      "Tin của cuộc mới",
    );

    // Tab 1 kết thúc cuộc
    await panel.getByRole("button", { name: "Kết thúc trò chuyện" }).click();
    await customer.getByRole("alertdialog").getByRole("button", { name: "Kết thúc" }).click();
    await expect(panel.getByRole("button", { name: "Bắt đầu cuộc mới" })).toBeVisible();

    // Tab 2 gửi tin vào cuộc đã kết thúc (có thể đã nhận sự kiện đóng; khi ô nhập còn thì máy chủ từ chối)
    const box = secondPanel.getByRole("textbox", { name: MESSAGE_BOX });
    if (await box.isVisible()) {
      await box.fill("tin vào cuộc đã đóng");
      await box.press("Enter");
    }
    await expect(
      secondPanel.getByText("Cuộc trò chuyện đã kết thúc. Bạn có thể bắt đầu cuộc mới"),
    ).toBeVisible({ timeout: REALTIME_MS });
    await expect(secondPanel.getByText("tin vào cuộc đã đóng")).toHaveCount(0);
    await second.close();
  });

  test("TC-271: giữ luồng > 200 giây (≥ 2 lần xoay), tin gửi sau đó vẫn tới ≤ vài giây", async () => {
    test.skip(!process.env["E2E_SLOW"], "Chạy chậm hơn 3 phút: đặt E2E_SLOW=1 để bật");
    test.setTimeout(420_000);
    // Cuộc mới để có chỗ nhắn: khách bắt đầu lại ở tab hiện tại
    await panel.getByRole("button", { name: "Bắt đầu cuộc mới" }).click();
    const venue = panel.getByRole("region", { name: "Cụm sân" });
    if (!(await venue.getByText(VENUE_NAME).isVisible())) {
      await venue.getByRole("button", { name: "Đổi cụm" }).click();
      await venue.getByRole("radio", { name: new RegExp(VENUE_NAME) }).click();
    }
    await panel
      .getByRole("textbox", { name: /Nhập tin nhắn|Để lại lời nhắn/ })
      .fill("mở luồng dài");
    await panel.getByRole("button", { name: "Gửi tin nhắn" }).click();
    await staff.reload();
    await staff.getByRole("link", { name: /mở luồng dài/ }).click();

    await customer.waitForTimeout(210_000);
    const staffBox = staff.getByRole("textbox", { name: MESSAGE_BOX });
    await staffBox.fill("sau ba lần xoay luồng");
    await staffBox.press("Enter");
    await expect(panel.getByRole("list", { name: "Tin nhắn" })).toContainText(
      "sau ba lần xoay luồng",
      {
        timeout: REALTIME_MS,
      },
    );
  });
});

test.describe("người chưa đăng nhập (TC-265)", () => {
  test("bấm 'Gặp nhân viên' → mời đăng nhập, KHÔNG có request /api/chat/* hay /api/staff/inbox/* trong cả phiên", async ({
    page,
  }) => {
    const chatRequests: string[] = [];
    page.on("request", (request) => {
      if (/\/api\/(chat|staff\/inbox)(\/|\?|$)/.test(request.url()))
        chatRequests.push(request.url());
    });
    // Chỉ đếm luồng CHAT: từ bước 18 (realtime-slots) trang cụm sân mở thêm luồng công khai
    // /api/venues/:slug/availability/stream cho cả người chưa đăng nhập – luồng đó là đúng thiết kế.
    let eventSources = 0;
    await page.addInitScript(() => {
      const Original = window.EventSource;
      window.EventSource = class extends Original {
        constructor(url: string | URL, init?: EventSourceInit) {
          super(url, init);
          if (/\/api\/(chat|staff\/inbox)(\/|\?|$)/.test(String(url))) {
            (window as unknown as { __sse?: number }).__sse =
              ((window as unknown as { __sse?: number }).__sse ?? 0) + 1;
          }
        }
      };
    });

    await page.goto("/venues/nha-thi-dau-binh-minh?date=2026-12-01");
    const panel = await openWidget(page);
    await panel
      .getByRole("list", { name: "Câu hỏi gợi ý" })
      .getByRole("button", { name: "Gặp nhân viên" })
      .click();
    const messages = panel.getByRole("list", { name: "Tin nhắn" });
    await expect(messages).toContainText("Bạn cần đăng nhập để chat với nhân viên sân");
    const login = messages.getByRole("link", { name: "Đăng nhập" });
    await expect(login).toHaveAttribute(
      "href",
      "/login?next=%2Fvenues%2Fnha-thi-dau-binh-minh%3Fdate%3D2026-12-01",
    );
    await page.waitForTimeout(2500);
    eventSources = await page.evaluate(() => (window as unknown as { __sse?: number }).__sse ?? 0);
    expect(chatRequests).toEqual([]);
    expect(eventSources).toBe(0);
  });

  test("TC-266: đăng nhập từ nút Đăng nhập → quay lại đúng trang đang xem; lịch sử bot cũ đã mất", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.goto("/venues/nha-thi-dau-binh-minh");
    const panel = await openWidget(page);
    await panel
      .getByRole("list", { name: "Câu hỏi gợi ý" })
      .getByRole("button", { name: "Gặp nhân viên" })
      .click();
    await panel
      .getByRole("list", { name: "Tin nhắn" })
      .getByRole("link", { name: "Đăng nhập" })
      .click();
    await expect(page).toHaveURL(/\/login\?next=%2Fvenues%2Fnha-thi-dau-binh-minh/);
    await page.getByLabel("Email").fill(ACCOUNTS.customer.email);
    await page.getByLabel("Mật khẩu", { exact: true }).fill("Demo@12345");
    await page.getByRole("button", { name: "Đăng nhập" }).click();
    await expect(page).toHaveURL(/\/venues\/nha-thi-dau-binh-minh$/);
    // Khung chat giữ nguyên trạng thái mở khi đổi trang (AC-01.4): chỉ mở nếu đang đóng
    const reopened = page.getByRole("dialog", { name: "Trò chuyện với Rái Cá" });
    if (!(await reopened.isVisible())) await openWidget(page);
    await expect(reopened).toBeVisible();
    // Lịch sử bot của khách vãng lai đã bị xoá (đổi owner), tóm tắt rỗng
    await expect(reopened.getByRole("list", { name: "Tin nhắn" })).not.toContainText(
      "Bạn cần đăng nhập để chat với nhân viên sân",
    );
  });
});

test.describe("Hộp thư: quyền và bố cục", () => {
  test.describe("khách hàng", () => {
    test.use({ storageState: ACCOUNTS.customer.file });

    test("TC-252: khách vào /staff/inbox bị chặn như các trang /staff", async ({ page }) => {
      await page.goto("/staff/inbox");
      await expect(
        page.getByRole("heading", { level: 1, name: "Bạn không có quyền truy cập trang này" }),
      ).toBeVisible();
    });
  });

  test.describe("nhân viên (màn hình lớn)", () => {
    test.use({ storageState: ACCOUNTS.staff.file });

    test("TC-267 (≥ 1024px): danh sách và cuộc hiện cạnh nhau (2 cột)", async ({
      page,
      baseURL,
    }) => {
      // Tự tạo cuộc đang mở (không phụ thuộc seed hay thứ tự test)
      await ensureOpenCustomerChat(baseURL, ACCOUNTS.customer.file);
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto("/staff/inbox");
      const list = page.getByRole("complementary", { name: "Danh sách cuộc trò chuyện" });
      await expect(list.getByRole("link").first()).toBeVisible();
      await list.getByRole("link").first().click();
      await expect(page).toHaveURL(/\/staff\/inbox\/\d+$/);
      await expect(list).toBeVisible();
      await expect(page.getByRole("region", { name: "Cuộc trò chuyện" })).toBeVisible();
    });

    test("TC-268: mở cuộc không tồn tại / ngoài phạm vi bằng URL → 'Không tìm thấy cuộc trò chuyện'", async ({
      page,
    }) => {
      await page.goto("/staff/inbox/99999999");
      await expect(page.getByText("Không tìm thấy cuộc trò chuyện")).toBeVisible();
    });
  });
});
