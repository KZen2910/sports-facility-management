import { expect, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import jsQR from "jsqr";
import { PNG } from "pngjs";
import { openVenueFromSearch, pickFirstFreeSlot } from "./support";
import {
  tetConfig,
  vnTime,
  VENUE_SLUG,
  type Box,
  type Scope,
  type SeasonSetup,
} from "./season-support";

// Hàm dùng chung cho e2e giao diện Tết PR2 (tet-pr2.spec.ts, tet-pr2-fx.spec.ts): hình học của phần tử giả,
// mô phỏng API đơn của tôi / mã check-in / đặt sân, đo tương phản bằng canvas, giải mã QR, tìm cụm sân không
// có ảnh bìa. KHÔNG chạy cục bộ: chỉ chạy ở CI khi mở PR.

/** Mốc trong mùa Tết, năm có con giáp Dê (05/02/2027 12:00 giờ VN). */
export const IN_SEASON = vnTime("2027-02-05T12:00:00");

/** Cấu hình Tết bật cứng (ON) ở mức `scope`, giảm chuyển động (đo hình học). */
export const tetSetup = (scope: Scope, extra: SeasonSetup = {}): SeasonSetup => ({
  now: IN_SEASON,
  seasons: [tetConfig("ON", scope)],
  reducedMotion: true,
  ...extra,
});

/** Cùng khung nhìn nhưng TẮT chủ đề (đối chứng "không đổi so với ngoài mùa"). */
export const offSetup = (extra: SeasonSetup = {}): SeasonSetup => ({
  now: IN_SEASON,
  seasons: [tetConfig("OFF", "SITE")],
  reducedMotion: true,
  ...extra,
});

export type Combo = { width: number; dark: boolean; scope: "SITE" | "SITE_FX"; label: string };

/** 8 tổ hợp: 375 / 1280 x Sáng / Tối x SITE / SITE_FX. */
export const COMBOS: Combo[] = [375, 1280].flatMap((width) =>
  [false, true].flatMap((dark) =>
    (["SITE", "SITE_FX"] as const).map((scope) => ({
      width,
      dark,
      scope,
      label: `${width}px ${dark ? "Tối" : "Sáng"} ${scope}`,
    })),
  ),
);

export const rectOf = (locator: Locator): Promise<Box> =>
  locator.first().evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
  });

/** Hộp có thật (rộng, cao > 0) của phần tử; null nếu không có / không hiện. */
export async function visibleRect(locator: Locator): Promise<Box | null> {
  if ((await locator.count()) === 0) return null;
  const box = await rectOf(locator);
  return box.right - box.left > 0 && box.bottom - box.top > 0 ? box : null;
}

/** Hộp A nằm trọn trong hộp B (dung sai `eps` px). */
export const inside = (a: Box, b: Box, eps = 1): boolean =>
  a.left >= b.left - eps &&
  a.top >= b.top - eps &&
  a.right <= b.right + eps &&
  a.bottom <= b.bottom + eps;

/** Hộp giao nhau, co hộp A vào `shrink` px mỗi cạnh (bỏ qua sai số xoay vài độ của triện). */
export const overlapsShrunk = (a: Box, b: Box, shrink = 0): boolean =>
  a.left + shrink < b.right &&
  a.right - shrink > b.left &&
  a.top + shrink < b.bottom &&
  a.bottom - shrink > b.top;

/**
 * Hộp của ::before / ::after định vị tuyệt đối (giá trị left / top / width / height computed là px đã tính),
 * tính từ hộp đệm của phần tử chủ. Trả thêm `content` và `opacity` để biết pseudo có tồn tại / hiện không.
 */
export async function pseudoRect(
  locator: Locator,
  which: "::before" | "::after",
): Promise<(Box & { content: string; opacity: number; backgroundImage: string }) | null> {
  return locator.first().evaluate((el, w) => {
    const s = getComputedStyle(el, w);
    if (s.content === "none" || s.content === "normal" || s.display === "none") return null;
    const host = el.getBoundingClientRect();
    const px = (v: string) => Number.parseFloat(v);
    const width = px(s.width);
    const height = Number.isNaN(px(s.height)) ? width * (130 / 190) : px(s.height);
    const hasLeft = !Number.isNaN(px(s.left));
    const hasTop = !Number.isNaN(px(s.top));
    const left = hasLeft
      ? host.left + el.clientLeft + px(s.left)
      : host.right - el.clientLeft - px(s.right) - width;
    const top = hasTop
      ? host.top + el.clientTop + px(s.top)
      : host.bottom - el.clientTop - px(s.bottom) - height;
    return {
      left,
      top,
      right: left + width,
      bottom: top + height,
      content: s.content,
      opacity: Number(s.opacity),
      backgroundImage: s.backgroundImage,
    };
  }, which);
}

// ---------------------------------------------------------------------------------------------
// Cụm sân: có ảnh bìa / chỉ có minh hoạ SVG

/** Slug cụm có ảnh bìa thật và (nếu có) cụm chỉ có minh hoạ SVG theo môn (dò HTML của vài cụm đầu danh sách). */
export async function venueSlugsByCover(
  request: APIRequestContext,
): Promise<{ photo: string; illustration: string | null }> {
  let illustration: string | null = null;
  try {
    const res = await request.get("/api/venues?pageSize=24");
    const slugs = ((await res.json()) as { data: Array<{ slug: string }> }).data.map((v) => v.slug);
    for (const slug of slugs) {
      const html = await (await request.get(`/venues/${slug}`)).text();
      if (html.includes('data-cover="illustration"')) {
        illustration = slug;
        break;
      }
    }
  } catch {
    illustration = null;
  }
  return { photo: VENUE_SLUG, illustration };
}

// ---------------------------------------------------------------------------------------------
// Mô phỏng API "Đơn của tôi" và mã check-in

export const CHECK_IN_CODE =
  "v1.NzcwMDAx.dGV0LXRoZW1lLXFyLWNvZGUtbW9jaw.c2lnbmF0dXJlLWZvci10ZXN0LTEyMzQ1Njc4OTBhYmNkZWY";

type MockBooking = Record<string, unknown>;

const day = 86_400_000;

function mockBooking(
  id: number,
  status: "CONFIRMED" | "CHECKED_IN" | "CANCELLED",
  startAt: Date,
  extra: Record<string, unknown> = {},
): MockBooking {
  const endAt = new Date(startAt.getTime() + 90 * 60_000);
  return {
    id,
    startAt: startAt.toISOString(),
    endAt: endAt.toISOString(),
    totalPrice: "300000",
    status,
    cancelledAt:
      status === "CANCELLED" ? new Date(startAt.getTime() - 4 * day).toISOString() : null,
    cancelledBy: status === "CANCELLED" ? "CUSTOMER" : null,
    cancelReason: null,
    cancellable: status === "CONFIRMED",
    cancelDeadline: status === "CANCELLED" ? null : new Date(startAt.getTime() - day).toISOString(),
    court: { id: 1, name: "Sân 1", sport: { id: 1, name: "Pickleball" } },
    venue: {
      id: 1,
      slug: VENUE_SLUG,
      name: "Nhà thi đấu Bình Minh",
      address: "1 Đường Mẫu",
      isActive: true,
    },
    recurring: null,
    ...extra,
  };
}

export type BookingsMock = { upcoming: number; past: number; cancelled: number; delayMs?: number };

/**
 * Mô phỏng GET /api/me/bookings (không ghi DB) theo tab: `upcoming` đơn CONFIRMED sau mốc `now` 3 ngày,
 * `past` đơn CHECKED_IN trước 3 ngày, `cancelled` đơn đã huỷ. Mã đơn 123450+. Mã check-in cũng được mô phỏng.
 * `status: 500` làm danh sách lỗi (kiểm nút Thử lại).
 */
export async function mockMyBookings(
  page: Page,
  now: Date,
  counts: BookingsMock,
  status = 200,
): Promise<void> {
  await page.route(/\/api\/me\/bookings\?/, async (route) => {
    const url = new URL(route.request().url());
    const tab = url.searchParams.get("tab") ?? "upcoming";
    if (counts.delayMs) await new Promise((r) => setTimeout(r, counts.delayMs));
    if (status !== 200) {
      return route.fulfill({
        status,
        contentType: "application/json",
        body: JSON.stringify({ error: { code: "INTERNAL_ERROR", message: "Lỗi máy chủ" } }),
      });
    }
    const n = counts[tab as "upcoming" | "past" | "cancelled"] ?? 0;
    const data = Array.from({ length: n }, (_, i) => {
      const id = 123450 + i;
      if (tab === "past") return mockBooking(id, "CHECKED_IN", new Date(now.getTime() - 3 * day));
      if (tab === "cancelled")
        return mockBooking(id, "CANCELLED", new Date(now.getTime() + 5 * day));
      return mockBooking(id, "CONFIRMED", new Date(now.getTime() + 3 * day));
    });
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data,
        meta: {
          tab,
          page: 1,
          pageSize: 10,
          total: n,
          totalPages: 1,
          serverTime: now.toISOString(),
        },
      }),
    });
  });
  await page.route("**/api/me/bookings/*/check-in-code", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: { code: CHECK_IN_CODE, expiresAt: new Date(now.getTime() + 4 * day).toISOString() },
      }),
    }),
  );
}

// ---------------------------------------------------------------------------------------------
// Hộp thoại Mã check-in

export const QR_CARD = '[data-season-slot="qr-card"]';
export const QR_IMG = '[data-season-slot="qr-frame"] img';

/** Mở hộp thoại "Mã check-in" của đơn đầu tiên ở /account/bookings (đã mô phỏng) và chờ ảnh QR + hết hoạt ảnh mở. */
export async function openQrDialog(page: Page): Promise<void> {
  await page.goto("/account/bookings");
  await page
    .getByRole("button", { name: /^Mã check-in đơn #/ })
    .first()
    .click();
  await expect(page.getByTestId("check-in-code-text")).toBeVisible();
  await page.waitForFunction(() => {
    const img = document.querySelector<HTMLImageElement>('[data-season-slot="qr-frame"] img');
    return !!img && img.complete && img.naturalWidth > 0;
  });
  // Chỉ chờ hoạt ảnh HỮU HẠN trong hộp thoại (dây đèn, tuyết... lặp vô hạn nên `finished` không bao giờ xong)
  await page.evaluate(() =>
    Promise.race([
      Promise.all(
        document
          .getAnimations()
          .filter((a) => {
            const target = (a.effect as KeyframeEffect | null)?.target;
            return (
              target instanceof Element &&
              !!target.closest('[role="dialog"]') &&
              a.effect?.getComputedTiming().iterations !== Infinity
            );
          })
          .map((a) => a.finished.catch(() => undefined)),
      ),
      new Promise((resolve) => setTimeout(resolve, 1500)),
    ]),
  );
  await page.locator('[data-season-slot="qr-frame"]').scrollIntoViewIfNeeded();
}

/** Chụp cả khung nhìn như máy quét thật và giải mã bằng jsQR; thử lại tối đa ~5 s. */
export async function decodeViewport(page: Page): Promise<string | null> {
  let decoded: string | null = null;
  for (let attempt = 0; attempt < 10 && decoded === null; attempt++) {
    if (attempt > 0) await page.waitForTimeout(500);
    const png = PNG.sync.read(await page.screenshot({ scale: "css", animations: "disabled" }));
    decoded = jsQR(new Uint8ClampedArray(png.data), png.width, png.height)?.data ?? null;
  }
  return decoded;
}

/** Đọc điểm ảnh (r, g, b, a) từ ảnh PNG chụp khung nhìn ở toạ độ CSS. */
export function pixelAt(png: PNG, x: number, y: number): [number, number, number, number] {
  const i = (Math.round(y) * png.width + Math.round(x)) * 4;
  return [png.data[i], png.data[i + 1], png.data[i + 2], png.data[i + 3]];
}

// ---------------------------------------------------------------------------------------------
// Tương phản bằng canvas (chuyển mọi màu CSS, kể cả oklch / color-mix, về sRGB)

/**
 * Tỉ số tương phản WCAG giữa màu chữ của phần tử và nền hiệu dụng (ghép các lớp nền từ phần tử lên tổ tiên cho
 * tới lớp đặc). `bg` (CSS) ghi đè nền khi nền là gradient (không đọc được từ computed style).
 */
export function contrastOf(locator: Locator, bg?: string): Promise<number> {
  return locator.first().evaluate((el, override) => {
    const cv = document.createElement("canvas");
    cv.width = 1;
    cv.height = 1;
    const ctx = cv.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("không có canvas 2d");
    const rgba = (css: string): number[] => {
      ctx.globalCompositeOperation = "copy";
      ctx.fillStyle = "#000";
      ctx.fillStyle = css;
      ctx.fillRect(0, 0, 1, 1);
      const d = ctx.getImageData(0, 0, 1, 1).data;
      return [d[0], d[1], d[2], d[3] / 255];
    };
    const mix = (base: number[], top: number[]) =>
      base.map((v, i) => top[i] * top[3] + v * (1 - top[3]));
    let base: number[] = [255, 255, 255];
    if (override) {
      base = rgba(override).slice(0, 3);
    } else {
      const layers: number[][] = [];
      for (let n: Element | null = el; n; n = n.parentElement) {
        const l = rgba(getComputedStyle(n).backgroundColor);
        if (l[3] > 0) layers.push(l);
        if (l[3] >= 1) break;
      }
      for (const l of layers.reverse()) base = mix(base, l);
    }
    const fg = mix(base, rgba(getComputedStyle(el).color));
    const lum = (c: number[]) => {
      const f = (v: number) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
    };
    const [a, b] = [lum(fg), lum(base)];
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  }, bg);
}

// ---------------------------------------------------------------------------------------------
// Đặt sân với POST được mô phỏng (không ghi DB)

export const LIXI_VENUE = "Nhà thi đấu Bình Minh";

export type BookingMockState = {
  /** Mã đơn trả về */
  id: number;
  /** "already": trả 409 ALREADY_BOOKED kèm đơn của chính khách */
  mode: "created" | "already";
};

type PostBody = { courtId: number; startAt: string; endAt: string; expectedPrice: string };

function bookingJson(id: number, body: PostBody) {
  return {
    id,
    courtId: body.courtId,
    startAt: body.startAt,
    endAt: body.endAt,
    totalPrice: body.expectedPrice,
    status: "CONFIRMED",
    court: { id: body.courtId, name: "Sân 1", sport: { id: 1, name: "Pickleball" } },
    venue: { id: 1, slug: VENUE_SLUG, name: LIXI_VENUE, address: "1 Đường Mẫu" },
  };
}

/** Cài mô phỏng POST /api/bookings; đổi `state` giữa các lần đặt để thử đơn mới / `already`. */
export async function mockBookingPost(page: Page, state: BookingMockState): Promise<void> {
  await page.route("**/api/bookings", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    const body = route.request().postDataJSON() as PostBody;
    if (state.mode === "already") {
      return route.fulfill({
        status: 409,
        contentType: "application/json",
        body: JSON.stringify({
          error: {
            code: "ALREADY_BOOKED",
            message: "Bạn đã đặt khung giờ này rồi",
            details: { booking: bookingJson(state.id, body) },
          },
        }),
      });
    }
    return route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify({ data: bookingJson(state.id, body) }),
    });
  });
}

/** Tới form đặt sân (một lần) với ô trống đầu tiên của ngày +9, chưa bấm xác nhận. */
export async function openBookingForm(page: Page): Promise<void> {
  await openVenueFromSearch(page, LIXI_VENUE);
  await pickFirstFreeSlot(page, 9);
}

export const confirmButton = (page: Page) => page.getByRole("button", { name: "Xác nhận đặt sân" });

/** Mô phỏng POST /api/recurring-bookings (4 buổi cách 7 ngày), trả khung chuỗi từ nội dung yêu cầu. */
export async function mockRecurringPost(page: Page, id = 555001): Promise<void> {
  await page.route("**/api/recurring-bookings", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    const body = route.request().postDataJSON() as {
      courtId: number;
      startAt: string;
      endAt: string;
      weeks: number;
      expectedTotal: string;
    };
    const start = new Date(body.startAt);
    const end = new Date(body.endAt);
    const hhmm = (d: Date) =>
      d.toLocaleTimeString("en-GB", {
        timeZone: "Asia/Ho_Chi_Minh",
        hour: "2-digit",
        minute: "2-digit",
      });
    const vnDay = new Date(start.getTime() + 7 * 3_600_000).getUTCDay();
    const per = String(Math.round(Number(body.expectedTotal) / body.weeks));
    const sessions = Array.from({ length: body.weeks }, (_, i) => {
      const s = new Date(start.getTime() + i * 7 * day);
      return {
        id: 700001 + i,
        index: i + 1,
        startAt: s.toISOString(),
        endAt: new Date(s.getTime() + (end.getTime() - start.getTime())).toISOString(),
        totalPrice: per,
        status: "CONFIRMED",
        cancelledAt: null,
        cancellable: true,
        cancelDeadline: new Date(s.getTime() - day).toISOString(),
      };
    });
    const last = new Date(start.getTime() + (body.weeks - 1) * 7 * day);
    const ymd = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Asia/Ho_Chi_Minh" });
    return route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify({
        data: {
          id,
          dayOfWeek: vnDay,
          startTime: hhmm(start),
          endTime: hhmm(end),
          startDate: ymd(start),
          endDate: ymd(last),
          weeks: body.weeks,
          status: "ACTIVE",
          totalPrice: body.expectedTotal,
          court: { id: body.courtId, name: "Sân 1", sport: { id: 1, name: "Pickleball" } },
          venue: {
            id: 1,
            slug: VENUE_SLUG,
            name: LIXI_VENUE,
            address: "1 Đường Mẫu",
            isActive: true,
          },
          sessions,
          cancellableCount: body.weeks,
        },
      }),
    });
  });
}

// ---------------------------------------------------------------------------------------------
// Đo trong trang: các lần đổi giai đoạn của lì xì (không dùng đồng hồ của Playwright)

/** Gắn (trước khi điều hướng) bộ ghi các lần `data-tet-phase` của `[data-tet-lixi]` đổi, kèm performance.now(). */
export async function recordLixiPhases(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as { __lixi: Array<{ p: string; t: number }> };
    w.__lixi = [];
    new MutationObserver(() => {
      const el = document.querySelector("[data-tet-lixi]");
      if (!el) return;
      const p = el.getAttribute("data-tet-phase") ?? "";
      const last = w.__lixi[w.__lixi.length - 1];
      if (!last || last.p !== p) w.__lixi.push({ p, t: performance.now() });
    }).observe(document, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["data-tet-phase"],
    });
  });
}

export const lixiPhases = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __lixi: Array<{ p: string; t: number }> }).__lixi.slice(),
  );

/** Thời điểm (performance.now) hiện tại trong trang. */
export const pageNow = (page: Page) => page.evaluate(() => performance.now());

// ---------------------------------------------------------------------------------------------
// Đo CLS có phân loại nguồn dịch chỗ (phần tử Tết hay không)

/**
 * Gắn (bằng addInitScript, trước khi điều hướng / tải lại) bộ đo layout-shift: tổng CLS (bỏ lần dịch có thao tác
 * người dùng gần đó) và các lần dịch có NGUỒN nằm trong phần tử Tết (chỗ chèn hình, trang trí, lì xì).
 */
export async function installClsProbe(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as { __c: number; __t: string[] };
    w.__c = 0;
    w.__t = [];
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as unknown as Array<{
        value: number;
        hadRecentInput: boolean;
        sources?: Array<{ node: Node | null }>;
      }>) {
        if (e.hadRecentInput) continue;
        w.__c += e.value;
        const hit = (e.sources ?? []).some(
          (s) =>
            s.node instanceof Element &&
            s.node.closest("[data-season-inline], [data-season-deco], [data-tet-lixi]"),
        );
        if (hit) w.__t.push(String(e.value));
      }
    }).observe({ type: "layout-shift", buffered: true });
  });
}

export const readClsProbe = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { __c: number; __t: string[] };
    return {
      cls: w.__c,
      tetShifts: w.__t.slice(),
      noScroll: document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    };
  });

/** Cấu hình có hiệu ứng thật: giờ thật (không setFixedTime, GSAP đọc Date.now), khách hàng, không giảm chuyển động. */
export const fxSetup = (extra: SeasonSetup = {}): SeasonSetup => ({
  seasons: [tetConfig("ON", "SITE_FX")],
  role: "customer",
  reducedMotion: false,
  width: 1280,
  height: 900,
  ...extra,
});
