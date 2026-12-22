import { expect, request, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import {
  MISSING_TEXT_DEFAULT,
  type Tour,
  type TourStep,
} from "../src/features/guided-tours/config";
import { vnDate } from "./support";

// Hàm dùng chung của guided-tours.spec.ts (design mục 6). Import thẳng file cấu hình bài (không chép chuỗi):
// đổi chữ / bước trong config.ts thì E2E đổi theo. Không giả định dữ liệu hay giờ chạy: mỗi bước được kiểm
// là "đúng đích" HOẶC "đúng câu thay thế" theo data-resolution của bong bóng.

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const bubbleOf = (page: Page): Locator =>
  page.locator("[data-tour-bubble]:not(.invisible)").first();

/** Ghi mọi request GHI (method ∉ GET / HEAD / OPTIONS) tới /api/ từ lúc gọi (BR-02). */
export function recordWrites(page: Page): () => string[] {
  const writes: string[] = [];
  page.on("request", (req) => {
    if (!/\/api\//.test(req.url())) return;
    if (["GET", "HEAD", "OPTIONS"].includes(req.method())) return;
    writes.push(`${req.method()} ${new URL(req.url()).pathname}`);
  });
  return () => [...writes];
}

/** Mở bài qua widget (đường thật): nút nổi → nút "Hướng dẫn sử dụng" → bấm tên bài trong danh sách. */
export async function openTour(page: Page, title: string): Promise<void> {
  await page.locator('button[aria-controls="chat-panel"]').click();
  const panel = page.getByRole("dialog", { name: "Trò chuyện với Rái Cá" });
  await expect(panel).toBeVisible();
  // nút icon ở đầu khung đứng trước mục menu cùng tên
  await panel.getByRole("button", { name: "Hướng dẫn sử dụng" }).first().click();
  await panel.getByRole("button", { name: new RegExp(`^${escapeRegExp(title)}`) }).click();
  await expect(panel).toHaveCount(0);
  await expect(page.locator('button[aria-controls="chat-panel"]')).toBeHidden();
}

/** Mở danh sách hướng dẫn (không bắt đầu bài nào). */
export async function openTourList(page: Page): Promise<Locator> {
  await page.locator('button[aria-controls="chat-panel"]').click();
  const panel = page.getByRole("dialog", { name: "Trò chuyện với Rái Cá" });
  await expect(panel).toBeVisible();
  await panel.getByRole("button", { name: "Hướng dẫn sử dụng" }).first().click();
  return panel;
}

async function visibleTarget(page: Page, step: TourStep): Promise<Locator> {
  for (const name of [step.target, step.alt]) {
    if (!name) continue;
    const found = page.locator(`[data-tour="${name}"]:visible`).first();
    if ((await found.count()) > 0) return found;
  }
  throw new Error(`Không thấy phần tử đích của bước ${step.id}`);
}

/**
 * Chờ bước `stepId` sẵn sàng cho người dùng THAO TÁC THẬT (bấm đích): bong bóng đã hết "đang tìm" và, khi
 * trỏ vào đích, đích đã được gắn aria-describedby của bong bóng (= bộ chạy đã nghe bấm trên đúng phần tử đó,
 * và hộp thoại lạ không còn bị tính nhầm). Bấm sớm hơn thì test đua với bộ chạy (B-19): hộp thoại mở khi
 * bài còn ở "resolving" làm lớp hướng dẫn ẩn vĩnh viễn.
 */
export async function waitStepReady(page: Page, stepId: string): Promise<void> {
  const bubble = bubbleOf(page);
  await expect(bubble).toHaveAttribute("data-step-id", stepId);
  await expect(bubble).not.toHaveAttribute("data-resolution", "thinking");
  if ((await bubble.getAttribute("data-resolution")) !== "target") return;
  const describedBy = (await bubble.getAttribute("aria-describedby")) ?? "";
  expect(describedBy, "bong bóng có aria-describedby").toBeTruthy();
  await expect(
    page.locator(`[aria-describedby~="${describedBy}"]:not([data-tour-bubble])`),
  ).toHaveCount(1);
}

/**
 * Kiểm một bước đang hiện: `target` → vùng sáng trùng đích (±4px), đích trỏ aria-describedby tới bong bóng
 * và (khi đích nhỏ) bong bóng không đè đích; `missing` → đúng câu thay thế của bước; `center` → bước giữa
 * màn hình, không vùng sáng.
 */
export async function expectStep(
  page: Page,
  step: TourStep,
): Promise<"target" | "missing" | "center"> {
  const bubble = bubbleOf(page);
  await expect(bubble).toHaveAttribute("data-step-id", step.id);
  await expect(bubble).not.toHaveAttribute("data-resolution", "thinking");
  const resolution = (await bubble.getAttribute("data-resolution")) as
    "target" | "missing" | "center";

  if (resolution === "missing") {
    await expect(bubble).toContainText(step.missingText ?? MISSING_TEXT_DEFAULT);
    await expect(page.locator("[data-tour-spot]")).toBeHidden();
    return resolution;
  }
  if (resolution === "center") {
    // Bước optional cuối bị bỏ → bài kết thúc ngay, lời kết ("Đóng") giữ data-step-id của bước vừa bỏ
    if (await bubble.getByRole("button", { name: "Đóng", exact: true }).count()) return resolution;
    expect(step.target, `${step.id} có đích nhưng bong bóng ở giữa màn hình`).toBeNull();
    await expect(bubble).toContainText(step.text);
    return resolution;
  }

  await expect(bubble).toContainText(step.text);
  const target = await visibleTarget(page, step);
  const describedBy = await bubble.getAttribute("aria-describedby");
  expect(describedBy, "bong bóng có aria-describedby").toBeTruthy();
  await expect(target).toHaveAttribute(
    "aria-describedby",
    new RegExp(escapeRegExp(describedBy ?? "")),
  );
  const spot = page.locator("[data-tour-spot]");
  await expect
    .poll(
      async () => {
        const [t, s] = [await target.boundingBox(), await spot.boundingBox()];
        if (!t || !s) return "chưa có hộp";
        const off = Math.max(
          Math.abs(s.x - (t.x - 4)),
          Math.abs(s.y - (t.y - 4)),
          Math.abs(s.width - (t.width + 8)),
          Math.abs(s.height - (t.height + 8)),
        );
        return off <= 4 ? "khớp" : `lệch ${off.toFixed(1)}px`;
      },
      { message: `vùng sáng trùng đích của bước ${step.id}`, timeout: 5000 },
    )
    .toBe("khớp");
  await expectNotOverlapping(page, step, target);
  return resolution;
}

/** AC-06.4: đích nhỏ và bong bóng không chồng nhau (đích cao hơn 1/3 màn hình hoặc trong hộp thoại thì bỏ qua). */
async function expectNotOverlapping(page: Page, step: TourStep, target: Locator): Promise<void> {
  if (step.inDialog) return;
  const viewport = page.viewportSize();
  const [t, b] = [await target.boundingBox(), await bubbleOf(page).boundingBox()];
  if (!viewport || !t || !b || t.height > viewport.height / 3) return;
  const overlapX = Math.min(t.x + t.width, b.x + b.width) - Math.max(t.x, b.x);
  const overlapY = Math.min(t.y + t.height, b.y + b.height) - Math.max(t.y, b.y);
  expect(
    overlapX > 2 && overlapY > 2,
    `bong bóng đè đích ở bước ${step.id} (x ${overlapX.toFixed(0)}px, y ${overlapY.toFixed(0)}px)`,
  ).toBe(false);
}

/**
 * Chạy hết bài chỉ bằng "Tiếp" / "Xong": mỗi bước gọi expectStep. Trả danh sách id bước đã hiện (bước
 * optional không thấy bị bỏ nên không có trong danh sách).
 */
export async function walkTour(
  page: Page,
  tour: Tour,
  options: { widgetAtEnd?: boolean } = {},
): Promise<string[]> {
  const seen: string[] = [];
  const bubble = bubbleOf(page);
  for (let i = 0; i <= tour.steps.length; i += 1) {
    await expect(bubble).toBeVisible();
    // Lời kết bài ("Đóng" thay cho Tiếp / Thoát): bài đã xong
    if (await bubble.getByRole("button", { name: "Đóng", exact: true }).count()) break;
    await expect(bubble).not.toHaveAttribute("data-resolution", "thinking");
    const id = await bubble.getAttribute("data-step-id");
    const step = tour.steps.find((s) => s.id === id);
    if (!step) throw new Error(`Bong bóng hiện bước lạ: ${id}`);
    if (seen.includes(step.id)) throw new Error(`Bước ${step.id} hiện hai lần`);
    await expectStep(page, step);
    seen.push(step.id);
    // bước optional cuối bị bỏ: lời kết hiện ngay, không còn nút Tiếp / Xong
    if (await bubble.getByRole("button", { name: "Đóng", exact: true }).count()) break;
    const done = bubble.getByRole("button", { name: "Xong", exact: true });
    if (await done.count()) {
      await done.click();
      break;
    }
    await bubble.getByRole("button", { name: "Tiếp", exact: true }).click();
    await expect(bubble).not.toHaveAttribute("data-step-id", step.id, { timeout: 15_000 });
  }
  await expect(page.locator("[data-tour-bubble]")).toHaveCount(0, { timeout: 8000 });
  // Bài kết thúc ở trang ẩn widget (/staff/scan): không có nút nổi để hiện lại
  if (options.widgetAtEnd !== false) {
    await expect(page.locator('button[aria-controls="chat-panel"]')).toBeVisible();
  }
  return seen;
}

// ---------- Dữ liệu: tự tạo, không ghi cứng slug, không phụ thuộc giờ chạy ----------

type Cell = { start: string; status: string };
type Grid = { courts: Array<{ id: number; name: string; cells: Cell[] }> };
export type FreeHour = { slug: string; date: string; courtId: number; start: string };

const minutesOf = (hhmm: string): number => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

/** Danh sách slug cụm sân đang nhận đặt (công khai). */
export async function venueSlugs(api: APIRequestContext): Promise<string[]> {
  const res = await api.get("/api/venues?pageSize=12");
  expect(res.status(), "GET /api/venues").toBe(200);
  const { data } = (await res.json()) as { data: Array<{ slug: string }> };
  return data.map((venue) => venue.slug);
}

/**
 * Tìm một khung 1 giờ còn trống trong 2–13 ngày tới (luôn cách hơn 24 giờ nên huỷ được, không phụ thuộc
 * giờ chạy). `skip` bỏ qua các khung đã dùng. Trả null nếu không còn (test chấp nhận nhánh thay thế).
 */
export async function findFreeHour(
  api: APIRequestContext,
  options: { fromDay?: number; toDay?: number; skip?: FreeHour[] } = {},
): Promise<FreeHour | null> {
  const slugs = (await venueSlugs(api)).reverse(); // cụm cuối danh sách: ít đụng test khác
  for (let day = options.fromDay ?? 2; day <= (options.toDay ?? 13); day += 1) {
    const date = vnDate(day);
    for (const slug of slugs) {
      const res = await api.get(`/api/venues/${slug}/availability?date=${date}`);
      if (res.status() !== 200) continue;
      const grid = ((await res.json()) as { data: Grid }).data;
      for (const court of grid.courts) {
        for (let i = 0; i < court.cells.length - 1; i += 1) {
          const [a, b] = [court.cells[i], court.cells[i + 1]];
          if (a.status !== "AVAILABLE" || b.status !== "AVAILABLE") continue;
          // Khung 1 giờ: bỏ mọi khung ĐÈ GIỜ lên khung đã dùng (không chỉ trùng giờ bắt đầu), nếu
          // không ô 30 phút kế tiếp sẽ bị chọn và đặt nhận 409 BOOKING_CONFLICT
          const taken = options.skip?.some(
            (s) =>
              s.slug === slug &&
              s.date === date &&
              s.courtId === court.id &&
              Math.abs(minutesOf(s.start) - minutesOf(a.start)) < 60,
          );
          if (!taken) return { slug, date, courtId: court.id, start: a.start };
        }
      }
    }
  }
  return null;
}

/** Ngày (2–13 ngày tới) và cụm có ít nhất một ô Trống để mở trang cụm sân; không có thì ngày +3 của cụm đầu. */
export async function venuePageTarget(
  api: APIRequestContext,
): Promise<{ slug: string; date: string }> {
  const free = await findFreeHour(api);
  if (free) return { slug: free.slug, date: free.date };
  const [slug] = await venueSlugs(api);
  return { slug, date: vnDate(3) };
}

/** Đặt 1 giờ qua API bằng phiên đã lưu (khách). Trả mã đơn. */
export async function bookHour(api: APIRequestContext, slot: FreeHour): Promise<number> {
  const begin = new Date(`${slot.date}T${slot.start}:00+07:00`).getTime();
  const range = {
    startAt: new Date(begin).toISOString(),
    endAt: new Date(begin + 3_600_000).toISOString(),
  };
  const quote = await api.get(
    `/api/bookings/quote?courtId=${slot.courtId}&startAt=${range.startAt}&endAt=${range.endAt}`,
  );
  expect(quote.status(), "GET /api/bookings/quote").toBe(200);
  const { totalPrice } = ((await quote.json()) as { data: { totalPrice: string } }).data;
  const res = await api.post("/api/bookings", {
    data: { courtId: slot.courtId, ...range, expectedPrice: totalPrice },
  });
  expect(res.status(), "POST /api/bookings").toBe(201);
  return ((await res.json()) as { data: { id: number } }).data.id;
}

export async function cancelBooking(api: APIRequestContext, id: number): Promise<void> {
  const res = await api.post(`/api/me/bookings/${id}/cancel`, { data: {} });
  expect([200, 409]).toContain(res.status());
}

/** Context API dùng cookie phiên của một tài khoản (ghi ngoài cửa sổ đo request của bài). */
export async function apiAs(baseURL: string | undefined, storageState?: string) {
  return request.newContext({ baseURL, ...(storageState ? { storageState } : {}) });
}
