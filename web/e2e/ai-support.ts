import { expect, request, type Page } from "@playwright/test";
import { vnDate } from "./support";

// Hỗ trợ cho spec trợ lý AI (API chạy AI_FAKE_MODEL=1 trên database _e2e, xem playwright.config.ts).
// Mô hình giả điều khiển bằng cụm trong tin: "tim san", "don cua toi", "nhan vien",
// "dat <courtId> <yyyy-MM-dd> <HH:mm> <HH:mm>", "huy <bookingId>" (api/src/modules/ai/model/e2e-fake.ts).

const SLUG = "san-the-thao-anh-duong";

export type FreeSlot = { courtId: number; date: string; start: string; end: string };

type Grid = {
  courts: Array<{ id: number; name: string; cells: Array<{ start: string; status: string }> }>;
};

const addHour = (hhmm: string): string => {
  const [h, m] = hhmm.split(":").map(Number);
  return `${String(h + 1).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
};

/** Khung 1 giờ trống (08:00 → 15:30) ở Ánh Dương, `daysAhead` ngày tới; `skip` bỏ qua n khung đầu. */
export async function findFreeSlot(
  baseURL: string | undefined,
  storageState: string,
  daysAhead = 6,
  skip = 0,
): Promise<FreeSlot> {
  const api = await request.newContext({ baseURL, storageState });
  try {
    const date = vnDate(daysAhead);
    const res = await api.get(`/api/venues/${SLUG}/availability?date=${date}`);
    expect(res.status(), "GET availability").toBe(200);
    const grid = ((await res.json()) as { data: Grid }).data;
    let left = skip;
    for (const court of grid.courts) {
      for (let i = 0; i < court.cells.length - 1; i += 1) {
        const { start } = court.cells[i];
        if (start < "08:00" || start > "15:30") continue;
        if (court.cells[i].status !== "AVAILABLE" || court.cells[i + 1].status !== "AVAILABLE") {
          continue;
        }
        if (left > 0) {
          left -= 1;
          continue;
        }
        return { courtId: court.id, date, start, end: addHour(start) };
      }
    }
    throw new Error("Không có khung 1 giờ trống cho test trợ lý AI");
  } finally {
    await api.dispose();
  }
}

/** Câu điều khiển mô hình giả: đề xuất đặt đúng khung. */
export const bookPhrase = (slot: FreeSlot): string =>
  `dat ${slot.courtId} ${slot.date} ${slot.start} ${slot.end}`;

type MineItem = { id: number; startAt: string; status: string; court: { id: number } };

const startIso = (slot: FreeSlot): string =>
  new Date(`${slot.date}T${slot.start}:00+07:00`).toISOString();

async function upcoming(api: Awaited<ReturnType<typeof request.newContext>>): Promise<MineItem[]> {
  const res = await api.get("/api/me/bookings?tab=upcoming&page=1");
  expect(res.status(), "GET /api/me/bookings").toBe(200);
  return ((await res.json()) as { data: MineItem[] }).data;
}

/** Đơn đang giữ chỗ của customer@ ở đúng khung (null nếu chưa có). */
export async function findMyBooking(
  baseURL: string | undefined,
  storageState: string,
  slot: FreeSlot,
): Promise<MineItem | null> {
  const api = await request.newContext({ baseURL, storageState });
  try {
    const items = await upcoming(api);
    return (
      items.find(
        (b) =>
          b.court.id === slot.courtId && b.startAt === startIso(slot) && b.status !== "CANCELLED",
      ) ?? null
    );
  } finally {
    await api.dispose();
  }
}

/** customer@ đặt khung này qua API (để làm "khung vừa bị đặt"). Trả mã đơn. */
export async function bookViaApi(
  baseURL: string | undefined,
  storageState: string,
  slot: FreeSlot,
): Promise<number> {
  const api = await request.newContext({ baseURL, storageState });
  try {
    const startAt = startIso(slot);
    const endAt = new Date(Date.parse(startAt) + 3_600_000).toISOString();
    const quote = await api.get(
      `/api/bookings/quote?courtId=${slot.courtId}&startAt=${startAt}&endAt=${endAt}`,
    );
    const { totalPrice } = ((await quote.json()) as { data: { totalPrice: string } }).data;
    const created = await api.post("/api/bookings", {
      data: { courtId: slot.courtId, startAt, endAt, expectedPrice: totalPrice },
    });
    expect(created.status(), "POST /api/bookings").toBe(201);
    return ((await created.json()) as { data: { id: number } }).data.id;
  } finally {
    await api.dispose();
  }
}

/** Dọn dẹp: huỷ đơn của customer@ ở khung này (nếu còn), để không chạm trần 10 đơn sắp tới. */
export async function cleanupSlot(
  baseURL: string | undefined,
  storageState: string,
  slot: FreeSlot,
): Promise<void> {
  const api = await request.newContext({ baseURL, storageState });
  try {
    const found = (await upcoming(api)).find(
      (b) =>
        b.court.id === slot.courtId && b.startAt === startIso(slot) && b.status !== "CANCELLED",
    );
    if (found) {
      const res = await api.post(`/api/me/bookings/${found.id}/cancel`, { data: {} });
      expect.soft([200, 409, 422]).toContain(res.status());
    }
  } finally {
    await api.dispose();
  }
}

/** Mở khung chat Rái Cá và trả về hộp thoại. */
export async function openWidget(page: Page) {
  await page.getByRole("button", { name: "Mở trò chuyện với Rái Cá" }).click();
  const panel = page.getByRole("dialog", { name: "Trò chuyện với Rái Cá" });
  await expect(panel).toBeVisible();
  return panel;
}

export async function say(page: Page, text: string): Promise<void> {
  const box = page.getByLabel("Nhập câu hỏi cho Rái Cá");
  await box.fill(text);
  await box.press("Enter");
}
