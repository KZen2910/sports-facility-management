import { randomUUID } from "node:crypto";
import { expect, request, type Page } from "@playwright/test";

/** Ngày YYYY-MM-DD theo giờ Việt Nam, `days` ngày kể từ hôm nay (API chỉ nhận hôm nay → 13 ngày tới). */
export function vnDate(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toLocaleDateString("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
  });
}

/**
 * Mở trang chi tiết cụm sân từ danh sách tìm sân: gõ tên vào ô lọc (nếu bộ lọc đang hiện; trên điện
 * thoại bộ lọc thu gọn nên bỏ qua) rồi bấm vào kết quả.
 */
export async function openVenueFromSearch(page: Page, name: string): Promise<void> {
  await page.goto("/venues");
  const search = page.getByRole("searchbox", { name: "Tên hoặc địa chỉ" });
  if (await search.isVisible()) {
    await search.fill(name);
    await page.getByRole("button", { name: "Lọc" }).click();
  }
  await page.getByRole("link", { name }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
}

/** Cộng `minutes` phút vào "HH:mm" (chỉ dùng trong ngày). */
function addMinutes(hhmm: string, minutes: number): string {
  const [h, m] = hhmm.split(":").map(Number);
  const total = h * 60 + m + minutes;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

/**
 * Trên trang chi tiết cụm sân: chọn ngày `days` ngày sau hôm nay rồi bấm ô "Trống" đầu tiên của lưới
 * (bảng trên máy tính, danh sách giờ trên điện thoại) mà ô liền sau (+30 phút, cùng sân) cũng Trống,
 * tức đủ 1 giờ liền nhau để đặt được. Dữ liệu mẫu rải đơn ngẫu nhiên nên ô Trống đầu tiên có thể
 * kẹp giữa hai đơn (05:00 trống nhưng 05:30 đã đặt, CI chạy lúc 00:07 giờ VN).
 * Chọn ô động (không ghi cứng giờ) để test chạy lại được lúc nào cũng được, kể cả khi dữ liệu mẫu đổi.
 * Đợi tới khi lưới là của đúng ngày (đường dẫn của ô có `date=…`) rồi mới chọn.
 */
export async function pickFirstFreeSlot(page: Page, days: number): Promise<void> {
  await page
    .getByRole("radiogroup", { name: "Chọn ngày xem lịch sân" })
    .getByRole("radio")
    .nth(days)
    .click();
  const links = page.getByRole("link", { name: /Trống/ });
  await expect(links.first()).toHaveAttribute("href", new RegExp(`date=${vnDate(days)}`));
  const hrefs = await links.evaluateAll((els) =>
    els.map((el) => el.getAttribute("href") ?? "").filter((href) => href !== ""),
  );
  const parts = (href: string) => {
    const q = new URL(href, "http://localhost").searchParams;
    return { court: q.get("courtId"), date: q.get("date"), start: q.get("start") ?? "" };
  };
  const free = new Set(
    hrefs.map((href) => {
      const p = parts(href);
      return `${p.court}|${p.date}|${p.start}`;
    }),
  );
  const target = hrefs.find((href) => {
    const p = parts(href);
    return free.has(`${p.court}|${p.date}|${addMinutes(p.start, 30)}`);
  });
  if (!target) throw new Error(`Ngày +${days} không có ô Trống nào đủ 1 giờ liền nhau`);
  await page.locator(`a[href="${target}"]:visible`).first().click();
  await expect(page).toHaveURL(/\/booking\/new\?/);
}

/**
 * Ở /booking/new, sau khi đã chọn "Định kỳ hằng tuần" và số tuần `weeks`: tìm lựa chọn (giờ bắt đầu,
 * rồi đổi ngày bắt đầu nếu hết giờ) mà MỌI buổi của chuỗi đều trống, dừng khi nút "Xác nhận đặt N buổi"
 * bật. Lý do: `pickFirstFreeSlot` chỉ nhìn lưới của buổi đầu, còn các buổi sau (+7, +14 ngày…) có thể
 * trùng đơn mẫu dày của seed → preview báo "bị trùng", nút xác nhận bị khoá và test phụ thuộc ngày chạy.
 * Dựa vào preview thật của trang, không tự tính lại giờ trống. Thử tối đa `MAX_DATES` ngày liên tiếp
 * (ngày bắt đầu ≤ +13 ngày), mỗi ngày `TRIES_PER_DATE` giờ.
 */
export async function pickRecurringStartAllFree(page: Page, weeks: number): Promise<void> {
  const MAX_DATES = 4; // số ngày bắt đầu thử, tính từ ngày đang chọn
  const TRIES_PER_DATE = 8; // giới hạn theo ngày để các ngày dự phòng cũng được thử trong 45 s/test
  const confirm = page.getByRole("button", { name: `Xác nhận đặt ${weeks} buổi` });
  const startGroup = page.getByRole("radiogroup", { name: "Chọn giờ bắt đầu" });
  const preview = page.locator('section[aria-labelledby="recurring-preview-title"]');
  const dayRadios = page
    .getByRole("radiogroup", { name: "Chọn ngày xem lịch sân" })
    .getByRole("radio");
  const dayCount = await dayRadios.count();
  const checked = await dayRadios.evaluateAll((els) =>
    els.findIndex((el) => el.getAttribute("aria-checked") === "true"),
  );
  // Ngày bắt đầu tối đa MAX_DAYS_AHEAD (+13) nên dải có 14 ô; với DAYS_AHEAD=12 chỉ còn ngày 12 và 13
  const firstDay = Math.max(checked, 0);
  const tried: string[] = [];

  for (let day = firstDay; day < Math.min(dayCount, firstDay + MAX_DATES); day += 1) {
    const dayRadio = dayRadios.nth(day);
    if (day !== checked) await dayRadio.click();
    // Lưới giờ của ngày mới (giữ dữ liệu cũ khi đang tải, làm mờ opacity-50) phải sẵn sàng rồi mới đọc
    await expect(dayRadio).toHaveAttribute("aria-checked", "true");
    await expect(startGroup).not.toHaveClass(/opacity-50/);
    const dayLabel = vnDate(day);
    // Giờ còn bật (ô khoá dùng aria-disabled); ưu tiên giờ chẵn rồi tới giờ :30, cách quãng cho rộng
    const starts = (
      await startGroup
        .locator('button[role="radio"]:not([aria-disabled="true"])')
        .evaluateAll((els) => els.map((el) => el.querySelector("span")?.textContent?.trim() ?? ""))
    ).filter((text) => /^\d{2}:\d{2}$/.test(text));
    const candidates = [
      ...starts.filter((t) => t.endsWith(":00")),
      ...starts.filter((t) => !t.endsWith(":00")),
    ].slice(0, TRIES_PER_DATE);

    for (const start of candidates) {
      const radio = startGroup
        .locator('button[role="radio"]')
        .filter({ has: page.locator("span", { hasText: new RegExp(`^${start}$`) }) })
        .first();
      await radio.click();
      // Preview ổn định: ô vừa chọn đã được chọn, hết skeleton "Đang tải các buổi", hết mờ (aria-busy)
      await expect(radio).toHaveAttribute("aria-checked", "true");
      await expect(page.getByRole("status", { name: "Đang tải các buổi" })).toHaveCount(0);
      await expect(preview.locator('[aria-busy="true"]')).toHaveCount(0);
      const conflict = preview.getByRole("status").filter({ hasText: "bị trùng" });
      const failed = preview
        .getByRole("alert")
        .or(preview.getByRole("button", { name: "Thử lại" }));
      const result: { outcome: "ok" | "trùng" | "lỗi preview" | "chờ" } = { outcome: "chờ" };
      await expect
        .poll(async () => {
          if (await confirm.isEnabled()) result.outcome = "ok";
          else if ((await conflict.count()) > 0) result.outcome = "trùng";
          else if ((await failed.count()) > 0) result.outcome = "lỗi preview";
          else result.outcome = "chờ";
          return result.outcome;
        })
        .not.toBe("chờ");
      const { outcome } = result;
      if (outcome === "ok") return;
      tried.push(`${dayLabel} ${start} (${outcome})`);
    }
  }
  throw new Error(
    `Không tìm được giờ nào mà cả ${weeks} buổi định kỳ đều trống. Đã thử: ${tried.join(", ") || "không có giờ nào còn bật"}`,
  );
}

/** Mã đơn "#004477" từ dòng "Mã đơn #004477" của màn hình đặt xong. */
export async function bookingCodeFromSuccess(page: Page): Promise<string> {
  const line = page.getByText(/^Mã đơn #\d+$/);
  await expect(line).toBeVisible();
  const code = /#\d+/.exec((await line.textContent()) ?? "")?.[0];
  if (!code) throw new Error("Không đọc được mã đơn ở màn hình đặt xong");
  return code;
}

/**
 * Bảo đảm khách (customer@) có một cuộc chat ĐANG MỞ tới cụm "Sân thể thao Ánh Dương" (staff@ được gán),
 * để test Hộp thư không phụ thuộc dữ liệu seed hay thứ tự test. Gọi API qua web bằng cookie phiên của khách.
 * Đã có cuộc mở (kể cả của test trước) thì dùng lại. Trả mã cuộc.
 */
export async function ensureOpenCustomerChat(
  baseURL: string | undefined,
  storageState: string,
): Promise<number> {
  const api = await request.newContext({ baseURL, storageState });
  try {
    const start = await api.get("/api/chat/start");
    expect(start.status(), "GET /api/chat/start").toBe(200);
    const { data } = (await start.json()) as {
      data: { current: { id: number } | null; venues: Array<{ id: number; name: string }> };
    };
    if (data.current) return data.current.id;
    const venue = data.venues.find((v) => v.name === "Sân thể thao Ánh Dương");
    if (!venue) throw new Error("Không thấy cụm Ánh Dương trong danh sách cụm của chat");
    const created = await api.post("/api/chat/conversations", {
      data: { venueId: venue.id, text: "Tin mở cuộc cho test Hộp thư", clientMsgId: randomUUID() },
    });
    expect(created.status(), "POST /api/chat/conversations").toBe(201);
    const body = (await created.json()) as { data: { conversation: { id: number } } };
    return body.data.conversation.id;
  } finally {
    await api.dispose();
  }
}

/** Kết thúc cuộc chat đang mở của khách (nếu có) để test bắt đầu từ trạng thái "chưa có cuộc nào". */
export async function closeOpenCustomerChat(
  baseURL: string | undefined,
  storageState: string,
): Promise<void> {
  const api = await request.newContext({ baseURL, storageState });
  try {
    const unread = await api.get("/api/chat/unread");
    expect(unread.status(), "GET /api/chat/unread").toBe(200);
    const { data } = (await unread.json()) as { data: { conversationId: number | null } };
    if (data.conversationId === null) return;
    const closed = await api.post(`/api/chat/conversations/${data.conversationId}/close`, {
      data: {},
    });
    expect([200, 409]).toContain(closed.status());
  } finally {
    await api.dispose();
  }
}

type AvailabilityGrid = {
  courts: Array<{ id: number; name: string; cells: Array<{ start: string; status: string }> }>;
};

export type CustomerBooking = {
  id: number;
  /** "#000123" */
  code: string;
  courtName: string;
  date: string;
  start: string;
  /** Huỷ đơn (nếu còn) để customer@ không chạm trần 10 đơn sắp tới; chạy trong `finally`. */
  cleanup: () => Promise<void>;
};

/**
 * customer@ đặt một đơn 1 giờ ở "Sân thể thao Ánh Dương" (giờ thường, `daysAhead` ngày tới, ô trống
 * đầu tiên từ 08:00 tới 15:30) để test huỷ / hoàn tác không phụ thuộc dữ liệu seed. Đơn xa hơn 24 giờ
 * nên huỷ được. `cleanup` huỷ đơn bằng `expect.soft` (đã huỷ / đã qua thì bỏ qua), gọi trong `finally`.
 */
export async function createCustomerBooking(
  baseURL: string | undefined,
  storageState: string,
  daysAhead = 4,
): Promise<CustomerBooking> {
  const slug = "san-the-thao-anh-duong";
  const customer = await request.newContext({ baseURL, storageState });
  const date = vnDate(daysAhead);
  const cleanupWith = (id: number) => async () => {
    try {
      const res = await customer.post(`/api/me/bookings/${id}/cancel`, { data: {} });
      expect.soft([200, 409, 422], `huỷ đơn ${id} khi dọn dẹp`).toContain(res.status());
    } finally {
      await customer.dispose();
    }
  };
  try {
    const res = await customer.get(`/api/venues/${slug}/availability?date=${date}`);
    expect(res.status(), "GET availability").toBe(200);
    const grid = ((await res.json()) as { data: AvailabilityGrid }).data;
    for (const court of grid.courts) {
      for (let i = 0; i < court.cells.length - 1; i += 1) {
        const { start } = court.cells[i];
        if (start < "08:00" || start > "15:30") continue;
        if (court.cells[i].status !== "AVAILABLE" || court.cells[i + 1].status !== "AVAILABLE") {
          continue;
        }
        const startAt = new Date(`${date}T${start}:00+07:00`).toISOString();
        const endAt = new Date(Date.parse(startAt) + 3_600_000).toISOString();
        const quote = await customer.get(
          `/api/bookings/quote?courtId=${court.id}&startAt=${startAt}&endAt=${endAt}`,
        );
        const { totalPrice } = ((await quote.json()) as { data: { totalPrice: string } }).data;
        const created = await customer.post("/api/bookings", {
          data: { courtId: court.id, startAt, endAt, expectedPrice: totalPrice },
        });
        expect(created.status(), "POST /api/bookings").toBe(201);
        const id = ((await created.json()) as { data: { id: number } }).data.id;
        return {
          id,
          code: `#${String(id).padStart(6, "0")}`,
          courtName: court.name,
          date,
          start,
          cleanup: cleanupWith(id),
        };
      }
    }
    throw new Error("Không có khung 1 giờ trống để thử huỷ / hoàn tác");
  } catch (error) {
    await customer.dispose();
    throw error;
  }
}

/**
 * Mở menu tài khoản ở thanh trên. Từ 640px là dropdown (aria-haspopup="menu"); dưới 640px là ngăn
 * kéo (aria-haspopup="dialog", ui-shell). Dùng helper này thay cho selector `[aria-haspopup="menu"]`.
 */
export const accountMenuTrigger = (page: Page) =>
  page
    .locator(
      '[data-season-slot="nav"] :is([aria-haspopup="menu"], [aria-haspopup="dialog"]):not([aria-label^="Thông báo"])',
    )
    .first();

export async function openAccountMenu(page: Page): Promise<void> {
  await accountMenuTrigger(page).click();
}
