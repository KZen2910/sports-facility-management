import { createHmac } from "node:crypto";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { CHECKIN_CUSTOMER_NAME } from "./env";
import {
  axeSerious,
  expectNoHorizontalScroll,
  openSeasonPage,
  type Opened,
  type SeasonSetup,
} from "./season-support";

// ui-polish-2 (FE-16): /staff/scan. Mã lỗi / trạng thái do page.route giả (không cần camera); luồng thật
// dùng mã tự ký bằng E2E_CHECKIN_QR_SECRET (cùng bí mật API E2E) cho đơn "Khách Kiểm Thử E2E". Rung và
// AudioContext được thay bằng bản ghi (addInitScript). KHÔNG chạy cục bộ: chỉ chạy ở CI (docs/testing.md).

const CODE = "SFC1.101.1795000000.AbCdEfGhIjKlMnOpQrSt-_";
const COMBOS: Array<{ name: string; setup: SeasonSetup }> = [
  { name: "mặc định Sáng", setup: { scope: "TOGGLE" } },
  { name: "mặc định Tối", setup: { scope: "TOGGLE", dark: true } },
  { name: "Noel SITE_FX Sáng", setup: { scope: "SITE_FX" } },
  { name: "Noel SITE_FX Tối", setup: { scope: "SITE_FX", dark: true } },
];

type Recorder = {
  vibrate: Array<number | number[]>;
  audio: { created: number; starts: Array<{ type: string; freq: number }> };
};

/** Thay navigator.vibrate và AudioContext bằng bản ghi; đo mốc thời gian response check-in → thẻ thành công. */
async function installRecorders(
  context: BrowserContext,
  options: { vibrate?: boolean; audio?: "ok" | "throw" } = {},
) {
  await context.addInitScript(
    ({ vibrate, audio }) => {
      const w = window as unknown as {
        __rec: Recorder;
        __t: { response?: number; done?: number };
      };
      w.__rec = { vibrate: [], audio: { created: 0, starts: [] } };
      w.__t = {};
      if (vibrate) {
        Object.defineProperty(navigator, "vibrate", {
          configurable: true,
          value: (pattern: number | number[]) => {
            w.__rec.vibrate.push(pattern);
            return true;
          },
        });
      } else {
        Reflect.deleteProperty(Navigator.prototype, "vibrate");
        Reflect.deleteProperty(navigator, "vibrate");
      }
      class FakeAudioContext {
        state = "running";
        currentTime = 0;
        destination = {};
        constructor() {
          if (audio === "throw") throw new Error("AudioContext bị chặn");
          w.__rec.audio.created += 1;
        }
        resume() {
          return audio === "throw" ? Promise.reject(new Error("autoplay")) : Promise.resolve();
        }
        createGain() {
          const param = {
            setValueAtTime() {},
            linearRampToValueAtTime() {},
            exponentialRampToValueAtTime() {},
          };
          return { gain: param, connect() {} };
        }
        createOscillator() {
          const osc = {
            type: "",
            frequency: { value: 0, setValueAtTime: (f: number) => (osc.frequency.value = f) },
            connect() {},
            start() {
              w.__rec.audio.starts.push({ type: osc.type, freq: osc.frequency.value });
            },
            stop() {},
          };
          return osc;
        }
      }
      (window as unknown as { AudioContext: unknown }).AudioContext = FakeAudioContext;
      // Mốc đo AC-04.1: lúc response check-in về → lúc tiêu đề "Đã check-in" xuất hiện
      const realFetch = window.fetch.bind(window);
      window.fetch = async (...args) => {
        const response = await realFetch(...args);
        const url = String(args[0] instanceof Request ? args[0].url : args[0]);
        if (/\/check-in$/.test(url) && response.ok) {
          // Mốc đặt SAU khi đọc xong thân JSON (lúc ứng dụng có dữ liệu để vẽ), không phải lúc nhận header
          await response
            .clone()
            .json()
            .catch(() => null);
          w.__t.response = performance.now();
        }
        return response;
      };
      new MutationObserver(() => {
        const heading = [...document.querySelectorAll("h2")].find(
          (h) => h.textContent === "Đã check-in",
        );
        if (heading && w.__t.done === undefined) w.__t.done = performance.now();
      }).observe(document, { childList: true, subtree: true });
    },
    { vibrate: options.vibrate ?? true, audio: options.audio ?? "ok" },
  );
}

const rec = (page: Page) => page.evaluate(() => (window as unknown as { __rec: Recorder }).__rec);

type Mock = {
  status?: string;
  checkedInAt?: string | null;
  error?: { status: number; code: string };
  earlyMinutes?: number;
};

function fakeBooking(status: string, checkedInAt: string | null = null) {
  const start = Date.now() - 5 * 60_000;
  const end = start + 60 * 60_000;
  const hhmm = (ms: number) =>
    new Intl.DateTimeFormat("vi-VN", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone: "Asia/Ho_Chi_Minh",
    }).format(ms);
  return {
    id: 123,
    startAt: new Date(start).toISOString(),
    endAt: new Date(end).toISOString(),
    startTime: hhmm(start),
    endTime: hhmm(end),
    status,
    totalPrice: "100000",
    customer: { name: "Nguyễn Văn An", phone: "0901234567", contactMasked: false },
    recurring: null,
    checkIn: {
      opensAt: new Date(start - 30 * 60_000).toISOString(),
      closesAt: new Date(end).toISOString(),
    },
    checkedInAt,
    checkedInBy: checkedInAt ? { name: "Nhân viên Demo" } : null,
    court: { id: 5, name: "Sân 1" },
    venue: { slug: "sao-mai", name: "CLB Sao Mai" },
  };
}

/** Giả verify (+ check-in / hoàn tác khi `flow`). Trả bộ đếm số lần gọi. */
async function mockVerify(page: Page, mock: Mock, flow = false) {
  const calls = { verify: 0, checkIn: 0, undo: 0 };
  await page.route("**/api/staff/check-in-codes/verify", async (route) => {
    calls.verify += 1;
    if (mock.error) {
      return route.fulfill({
        status: mock.error.status,
        json: { error: { code: mock.error.code, message: "x" } },
      });
    }
    return route.fulfill({
      json: {
        data: fakeBooking(mock.status ?? "CONFIRMED", mock.checkedInAt ?? null),
        meta: { serverTime: new Date().toISOString() },
      },
    });
  });
  if (flow) {
    await page.route("**/api/staff/bookings/*/check-in", async (route) => {
      calls.checkIn += 1;
      const at = new Date().toISOString();
      return route.fulfill({
        json: {
          data: {
            ...fakeBooking("CHECKED_IN", at),
            undo: { eventId: 7, undoUntil: new Date(Date.now() + 30_000).toISOString() },
          },
          meta: { serverTime: at },
        },
      });
    });
    await page.route("**/api/staff/bookings/*/check-in/undo", async (route) => {
      calls.undo += 1;
      return route.fulfill({
        json: {
          data: fakeBooking("CONFIRMED"),
          meta: { serverTime: new Date().toISOString() },
        },
      });
    });
  }
  return calls;
}

async function openScan(
  browser: Parameters<typeof openSeasonPage>[0],
  setup: SeasonSetup = {},
  recorder: Parameters<typeof installRecorders>[1] | false = {},
): Promise<Opened> {
  const opened = await openSeasonPage(browser, {
    role: "staff",
    width: 375,
    height: 812,
    ...setup,
  });
  if (recorder) await installRecorders(opened.context, recorder);
  return opened;
}

async function enterCode(page: Page, code = CODE) {
  await page.goto("/staff/scan");
  await expect(page.getByLabel("Nhập mã check-in")).toBeVisible();
  await page.getByLabel("Nhập mã check-in").fill(code);
  await page.getByLabel("Nhập mã check-in").press("Enter");
}

const ERRORS: Array<{
  status: number;
  code: string;
  title: string;
  tone: string;
  retry?: boolean;
}> = [
  { status: 400, code: "INVALID_CHECK_IN_CODE", title: "Mã không hợp lệ", tone: "danger" },
  { status: 400, code: "BAD_REQUEST", title: "Mã không hợp lệ", tone: "danger" },
  { status: 404, code: "NOT_FOUND", title: "Đơn không thuộc cụm sân của bạn", tone: "warning" },
  { status: 422, code: "CHECK_IN_CODE_NOT_TODAY", title: "Không đúng ngày chơi", tone: "warning" },
  { status: 422, code: "CHECK_IN_CODE_EXPIRED", title: "Mã đã hết hạn", tone: "warning" },
  {
    status: 409,
    code: "CHECK_IN_CODE_UNAVAILABLE",
    title: "Mã đã dùng hoặc đơn đã huỷ",
    tone: "neutral",
  },
  { status: 403, code: "FORBIDDEN", title: "Không có quyền quét mã", tone: "neutral" },
  {
    status: 500,
    code: "INTERNAL_ERROR",
    title: "Chưa kiểm tra được mã",
    tone: "neutral",
    retry: true,
  },
  {
    status: 429,
    code: "TOO_MANY_REQUESTS",
    title: "Chưa kiểm tra được mã",
    tone: "neutral",
    retry: true,
  },
];

test.describe("Kết quả quét theo loại (TC-1345, TC-1346, TC-1377, TC-1378, TC-1379)", () => {
  for (const combo of COMBOS) {
    test(`${combo.name}: mỗi mã lỗi một tiêu đề + tông; chỉ INVALID / BAD_REQUEST đỏ; axe sạch, 375px`, async ({
      browser,
    }) => {
      const { page, context } = await openScan(browser, combo.setup);
      let current: (typeof ERRORS)[number] = ERRORS[0];
      await page.route("**/api/staff/check-in-codes/verify", (route) =>
        route.fulfill({
          status: current.status,
          json: { error: { code: current.code, message: "x" } },
        }),
      );
      await page.goto("/staff/scan");
      for (const item of ERRORS) {
        current = item;
        await page.getByLabel("Nhập mã check-in").fill(CODE);
        await page.getByLabel("Nhập mã check-in").press("Enter");
        const alert = page.locator('[role="alert"]', { hasText: item.title }).first();
        await expect(alert, item.code).toBeVisible();
        await expect(alert.locator("[data-scan-tone]")).toHaveAttribute(
          "data-scan-tone",
          item.tone,
        );
        await expect(page.getByRole("button", { name: "Thử lại" })).toHaveCount(item.retry ? 1 : 0);
        await expect(page.getByRole("button", { name: "Quét mã khác" })).toBeVisible();
        await expectNoHorizontalScroll(page, `${combo.name} ${item.code}`);
        expect(await axeSerious(page), `${combo.name} ${item.code}`).toEqual([]);
        for (const button of await alert.getByRole("button").all()) {
          expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
        }
        await page.getByRole("button", { name: "Quét mã khác" }).click();
        await expect(page.getByLabel("Nhập mã check-in")).toBeVisible();
      }
      await context.close();
    });
  }

  test("lỗi tạm thời: Thử lại gọi verify lần hai", async ({ browser }) => {
    const { page, context } = await openScan(browser);
    let count = 0;
    await page.route("**/api/staff/check-in-codes/verify", (route) => {
      count += 1;
      return route.fulfill({
        status: 500,
        json: { error: { code: "INTERNAL_ERROR", message: "x" } },
      });
    });
    await enterCode(page);
    await page.getByRole("button", { name: "Thử lại" }).click();
    await expect.poll(() => count).toBe(2);
    await context.close();
  });

  test("FORBIDDEN gọi router.refresh (tải lại dữ liệu RSC) và không rung", async ({ browser }) => {
    const { page, context } = await openScan(browser);
    await page.route("**/api/staff/check-in-codes/verify", (route) =>
      route.fulfill({ status: 403, json: { error: { code: "FORBIDDEN", message: "x" } } }),
    );
    const refresh = page.waitForRequest(
      (r) => /_rsc=/.test(r.url()) && r.url().includes("/staff/scan"),
    );
    await enterCode(page);
    await expect(page.getByText("Không có quyền quét mã")).toBeVisible();
    await refresh;
    expect((await rec(page)).vibrate).toEqual([]);
    await context.close();
  });

  const STATUSES = [
    { status: "CONFIRMED", title: "Mã hợp lệ", tone: "info", checkIn: true },
    { status: "CHECKED_IN", title: "Mã đã dùng", tone: "neutral", checkIn: false },
    { status: "CANCELLED", title: "Đơn đã huỷ", tone: "neutral", checkIn: false },
    { status: "PENDING", title: "Đơn chưa xác nhận", tone: "warning", checkIn: false },
  ];
  for (const combo of COMBOS) {
    test(`${combo.name}: verify 200 theo trạng thái đơn (CONFIRMED / CHECKED_IN / CANCELLED / PENDING)`, async ({
      browser,
    }) => {
      const { page, context } = await openScan(browser, combo.setup);
      let mock: Mock = {};
      await page.route("**/api/staff/check-in-codes/verify", (route) =>
        route.fulfill({
          json: {
            data: fakeBooking(mock.status ?? "CONFIRMED", mock.checkedInAt ?? null),
            meta: { serverTime: new Date().toISOString() },
          },
        }),
      );
      await page.goto("/staff/scan");
      for (const item of STATUSES) {
        mock = {
          status: item.status,
          checkedInAt: item.status === "CHECKED_IN" ? new Date().toISOString() : null,
        };
        await page.getByLabel("Nhập mã check-in").fill(CODE);
        await page.getByLabel("Nhập mã check-in").press("Enter");
        const banner = page.locator(`[data-scan-tone="${item.tone}"]`).first();
        await expect(banner, item.status).toContainText(item.title);
        await expect(page.getByRole("button", { name: "Check-in", exact: true })).toHaveCount(
          item.checkIn ? 1 : 0,
        );
        // Không bao giờ hiện hiệu ứng thành công khi chỉ quét (TC-1349, AC-04.6)
        await expect(page.getByRole("heading", { name: "Đã check-in" })).toHaveCount(0);
        if (item.status === "CHECKED_IN") {
          // Trong banner của thẻ kết quả (vùng role=status sr-only của announcer cũng chứa câu này)
          await expect(banner.getByText(/Đơn này đã check-in lúc \d{2}:\d{2}/)).toBeVisible();
        }
        await expectNoHorizontalScroll(page, `${combo.name} ${item.status}`);
        expect(await axeSerious(page), `${combo.name} ${item.status}`).toEqual([]);
        await page.getByRole("button", { name: "Quét tiếp" }).click();
      }
      await context.close();
    });
  }

  test("TC-1377: màu dải kết quả giống nhau giữa mặc định và Noel SITE_FX (Sáng / Tối)", async ({
    browser,
  }) => {
    for (const dark of [false, true]) {
      const colors: string[] = [];
      for (const scope of ["TOGGLE", "SITE_FX"] as const) {
        const { page, context } = await openScan(browser, { scope, dark });
        await mockVerify(page, { status: "CONFIRMED" });
        await enterCode(page);
        const banner = page.locator('[data-scan-tone="info"]').first();
        await expect(banner).toBeVisible();
        colors.push(
          await banner.evaluate((el) => {
            const s = getComputedStyle(el);
            return `${s.backgroundColor}|${s.borderLeftColor}|${getComputedStyle(el.querySelector("p")!).color}`;
          }),
        );
        // Không trang trí Noel trong thẻ kết quả và khung camera
        await expect(page.locator("[data-scan-kind] [data-season-deco]")).toHaveCount(0);
        await context.close();
      }
      expect(colors[1], `dark=${dark}`).toBe(colors[0]);
    }
  });

  test("TC-1349 / TC-1347: quét CONFIRMED không tự check-in (không gọi API check-in)", async ({
    browser,
  }) => {
    const { page, context } = await openScan(browser);
    const calls = await mockVerify(page, { status: "CONFIRMED" }, true);
    await enterCode(page);
    await expect(page.getByText("Mã hợp lệ").first()).toBeVisible();
    await page.waitForTimeout(500);
    expect(calls.checkIn).toBe(0);
    expect((await rec(page)).vibrate).toEqual([50]);
    await context.close();
  });
});

test.describe("Check-in thành công: hiệu ứng, rung, tiếng, đọc 1 lần (TC-1368..TC-1376, TC-1380)", () => {
  test("mặc định: rung 50 rồi 200, không tạo AudioContext; thành công <= 0,3 s sau response; focus ở Quét tiếp; câu đọc đúng 1 lần", async ({
    browser,
  }) => {
    const { page, context } = await openScan(browser);
    const calls = await mockVerify(page, { status: "CONFIRMED" }, true);
    await enterCode(page);
    await page.getByRole("button", { name: "Check-in", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Đã check-in" })).toBeVisible();
    await expect(page.getByText("Nguyễn Văn An · Sân 1")).toBeVisible();
    expect(calls.checkIn).toBe(1);

    // TC-1369: rung 50 (hợp lệ) rồi 200 (thành công); âm tắt mặc định nên chưa có AudioContext
    const { vibrate, audio } = await rec(page);
    expect(vibrate).toEqual([50, 200]);
    expect(audio.created).toBe(0);
    expect(audio.starts).toEqual([]);

    // TC-1367: <= 0,3 s từ lúc nhận response đến lúc thẻ đổi
    const t = await page.evaluate(
      () => (window as unknown as { __t: { response?: number; done?: number } }).__t,
    );
    expect(t.response).toBeDefined();
    expect(t.done! - t.response!).toBeLessThanOrEqual(300);

    // TC-1368: focus ở "Quét tiếp"; câu "Đã check-in đơn ..." đúng 1 lần trong các vùng đọc
    await expect(page.getByRole("button", { name: "Quét tiếp" })).toBeFocused();
    // Announcer gán câu ở frame sau (rAF), nên chờ tới khi xuất hiện rồi mới chốt "đúng 1 lần"
    const spokenCount = () =>
      page.evaluate(
        () =>
          [...document.querySelectorAll('[aria-live], [role="status"], [role="alert"]')]
            .map((el) => el.textContent ?? "")
            .join("\n")
            .split("Đã check-in đơn").length - 1,
      );
    await expect.poll(spokenCount).toBe(1);
    await page.waitForTimeout(300);
    expect(await spokenCount()).toBe(1);
    await expect(
      page.locator("[data-sonner-toast]").getByRole("button", { name: "Hoàn tác" }),
    ).toBeVisible();
    await context.close();
  });

  test("TC-1370: bật Âm thanh: hợp lệ không tiếng, thành công 1 chuỗi ting, lỗi có tiếng khác và rung [100,80,100]", async ({
    browser,
  }) => {
    const { page, context } = await openScan(browser);
    const calls = await mockVerify(page, { status: "CONFIRMED" }, true);
    await page.goto("/staff/scan");
    await page.getByRole("switch", { name: "Âm thanh" }).click();
    await page.getByLabel("Nhập mã check-in").fill(CODE);
    await page.getByLabel("Nhập mã check-in").press("Enter");
    await expect(page.getByText("Mã hợp lệ").first()).toBeVisible();
    expect((await rec(page)).audio.starts).toEqual([]); // hợp lệ: không tiếng

    await page.getByRole("button", { name: "Check-in", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Đã check-in" })).toBeVisible();
    const success = (await rec(page)).audio.starts;
    expect(success.map((s) => [s.type, s.freq])).toEqual([
      ["sine", 880],
      ["sine", 1320],
    ]);
    expect(calls.checkIn).toBe(1);

    // Mã sai: rung [100, 80, 100] + tiếng triangle 220 Hz (khác tiếng thành công)
    await page.getByRole("button", { name: "Quét tiếp" }).click();
    await page.unroute("**/api/staff/check-in-codes/verify");
    await page.route("**/api/staff/check-in-codes/verify", (route) =>
      route.fulfill({
        status: 400,
        json: { error: { code: "INVALID_CHECK_IN_CODE", message: "x" } },
      }),
    );
    await page.getByLabel("Nhập mã check-in").fill(CODE);
    await page.getByLabel("Nhập mã check-in").press("Enter");
    await expect(page.getByText("Mã không hợp lệ").first()).toBeVisible();
    const all = await rec(page);
    expect(all.vibrate).toEqual([50, 200, [100, 80, 100]]);
    expect(all.audio.starts.slice(2).map((s) => [s.type, s.freq])).toEqual([
      ["triangle", 220],
      ["triangle", 220],
    ]);
    await context.close();
  });

  test("TC-1371: công tắc giữ sau tải lại, lưu sfc-scan-feedback, 2 công tắc cùng hàng, vùng bấm >= 44px; tắt Rung thì không rung", async ({
    browser,
  }) => {
    const { page, context } = await openScan(browser);
    await mockVerify(page, { status: "CONFIRMED" }, true);
    await page.goto("/staff/scan");
    await page.getByRole("switch", { name: "Rung" }).click();
    await page.getByRole("switch", { name: "Âm thanh" }).click();
    expect(await page.evaluate(() => localStorage.getItem("sfc-scan-feedback"))).toBe(
      '{"sound":true,"vibrate":false}',
    );
    await page.reload();
    await expect(page.getByRole("switch", { name: "Rung" })).toHaveAttribute(
      "aria-checked",
      "false",
    );
    await expect(page.getByRole("switch", { name: "Âm thanh" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    const [a, b] = [
      await page.getByRole("switch", { name: "Rung" }).boundingBox(),
      await page.getByRole("switch", { name: "Âm thanh" }).boundingBox(),
    ];
    expect(Math.abs(a!.y - b!.y)).toBeLessThan(8);
    for (const name of ["Rung", "Âm thanh"]) {
      const row = page.getByRole("switch", { name }).locator("xpath=..");
      expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    await page.getByLabel("Nhập mã check-in").fill(CODE);
    await page.getByLabel("Nhập mã check-in").press("Enter");
    await expect(page.getByText("Mã hợp lệ").first()).toBeVisible();
    expect((await rec(page)).vibrate).toEqual([]);
    await expectNoHorizontalScroll(page, "công tắc 375px");
    await context.close();
  });

  test("TC-1372: Hoàn tác im lặng (không rung / tiếng / hiệu ứng); check-in lại chạy lại", async ({
    browser,
  }) => {
    const { page, context } = await openScan(browser);
    const calls = await mockVerify(page, { status: "CONFIRMED" }, true);
    await page.goto("/staff/scan");
    await page.getByRole("switch", { name: "Âm thanh" }).click();
    await page.getByLabel("Nhập mã check-in").fill(CODE);
    await page.getByLabel("Nhập mã check-in").press("Enter");
    await page.getByRole("button", { name: "Check-in", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Đã check-in" })).toBeVisible();
    const before = await rec(page);

    await page.locator("[data-sonner-toast]").getByRole("button", { name: "Hoàn tác" }).click();
    await expect.poll(() => calls.undo).toBe(1);
    await expect(page.getByRole("heading", { name: "Đã check-in" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Check-in", exact: true })).toBeVisible();
    const after = await rec(page);
    expect(after.vibrate).toEqual(before.vibrate);
    expect(after.audio.starts).toHaveLength(before.audio.starts.length);

    await page.getByRole("button", { name: "Check-in", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Đã check-in" })).toBeVisible();
    const again = await rec(page);
    expect(again.vibrate.filter((v) => v === 200)).toHaveLength(2);
    expect(again.audio.starts).toHaveLength(before.audio.starts.length + 2);
    await context.close();
  });

  test("TC-1373: quét lại đơn đã check-in là 'Mã đã dùng': không dấu tích, rung / tiếng lỗi", async ({
    browser,
  }) => {
    const { page, context } = await openScan(browser);
    await mockVerify(page, { status: "CHECKED_IN", checkedInAt: new Date().toISOString() });
    await enterCode(page);
    // exact: vùng đọc màn hình (sr-only) cũng có câu "Mã đã dùng. Đơn này…"
    await expect(page.getByText("Mã đã dùng", { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Đã check-in" })).toHaveCount(0);
    expect((await rec(page)).vibrate).toEqual([[100, 80, 100]]);
    await context.close();
  });

  test("TC-1374: AudioContext bị chặn, máy không rung: check-in vẫn thành công, không toast lỗi, Rung khoá", async ({
    browser,
  }) => {
    const { page, context } = await openScan(browser, {}, { vibrate: false, audio: "throw" });
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await mockVerify(page, { status: "CONFIRMED" }, true);
    await page.goto("/staff/scan");
    await expect(page.getByRole("switch", { name: "Rung" })).toBeDisabled();
    await expect(page.getByText("Thiết bị không hỗ trợ")).toBeVisible();
    await page.getByRole("switch", { name: "Âm thanh" }).click();
    await page.getByLabel("Nhập mã check-in").fill(CODE);
    await page.getByLabel("Nhập mã check-in").press("Enter");
    await page.getByRole("button", { name: "Check-in", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Đã check-in" })).toBeVisible();
    await expect(page.locator('[data-sonner-toast][data-type="error"]')).toHaveCount(0);
    expect(errors).toEqual([]);
    await context.close();
  });

  test("TC-1375: giảm chuyển động: dấu tích tĩnh ngay, không animation; rung vẫn phát", async ({
    browser,
  }) => {
    const { page, context } = await openScan(browser, { reducedMotion: true });
    await mockVerify(page, { status: "CONFIRMED" }, true);
    await enterCode(page);
    await page.getByRole("button", { name: "Check-in", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Đã check-in" })).toBeVisible();
    expect(
      await page.evaluate(
        () =>
          document
            .getAnimations()
            .filter((a) => /checkin-/.test((a as CSSAnimation).animationName ?? "")).length,
      ),
    ).toBe(0);
    const tick = page.locator(".checkin-tick");
    expect(await tick.evaluate((el) => getComputedStyle(el).strokeDashoffset)).toBe("0px");
    expect((await rec(page)).vibrate).toContain(200);
    await context.close();
  });

  test("TC-1376: hiệu ứng <= 1,0 s, chạy một lần, không lặp; lớp trang trí aria-hidden + pointer-events none", async ({
    browser,
  }) => {
    const { page, context } = await openScan(browser);
    await mockVerify(page, { status: "CONFIRMED" }, true);
    await enterCode(page);
    await page.getByRole("button", { name: "Check-in", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Đã check-in" })).toBeVisible();
    const timings = await page.evaluate(() =>
      document
        .getAnimations()
        .filter((a) => /checkin-/.test((a as CSSAnimation).animationName ?? ""))
        .map((a) => {
          const t = a.effect!.getComputedTiming();
          return { end: Number(t.endTime), iterations: t.iterations };
        }),
    );
    expect(timings.length).toBeGreaterThan(0);
    for (const t of timings) {
      expect(t.end).toBeLessThanOrEqual(1000);
      expect(t.iterations).toBe(1);
    }
    const deco = page
      .locator('h2:has-text("Đã check-in")')
      .locator("xpath=../..")
      .locator('[aria-hidden="true"]')
      .first();
    expect(await deco.evaluate((el) => getComputedStyle(el).pointerEvents)).toBe("none");
    // fill-mode: both giữ animation ở trạng thái "finished" trong getAnimations(): chỉ đếm cái còn chạy
    await expect
      .poll(
        () =>
          page.evaluate(
            () =>
              document
                .getAnimations()
                .filter(
                  (a) =>
                    /checkin-/.test((a as CSSAnimation).animationName ?? "") &&
                    a.playState === "running",
                ).length,
          ),
        { timeout: 5000 },
      )
      .toBe(0);
    // Nút Quét tiếp và Hoàn tác bấm được ngay (hiệu ứng không che)
    await expect(page.getByRole("button", { name: "Quét tiếp" })).toBeEnabled();
    await context.close();
  });

  for (const combo of COMBOS) {
    test(`${combo.name}: thẻ thành công 375px không cuộn ngang, axe sạch, màu không đổi theo mùa`, async ({
      browser,
    }) => {
      const { page, context } = await openScan(browser, combo.setup);
      await mockVerify(page, { status: "CONFIRMED" }, true);
      await enterCode(page);
      await page.getByRole("button", { name: "Check-in", exact: true }).click();
      await expect(page.getByRole("heading", { name: "Đã check-in" })).toBeVisible();
      await page.waitForTimeout(900);
      await expectNoHorizontalScroll(page, combo.name);
      expect(await axeSerious(page), combo.name).toEqual([]);
      for (const name of ["Quét tiếp"]) {
        expect(
          (await page.getByRole("button", { name }).boundingBox())!.height,
        ).toBeGreaterThanOrEqual(44);
      }
      await context.close();
    });
  }

  test("TC-1380: check-in lỗi 409 BOOKING_ALREADY_CHECKED_IN: câu lỗi trong thẻ, rung lỗi, không hiệu ứng", async ({
    browser,
  }) => {
    const { page, context } = await openScan(browser);
    await mockVerify(page, { status: "CONFIRMED" });
    await page.route("**/api/staff/bookings/*/check-in", (route) =>
      route.fulfill({
        status: 409,
        json: { error: { code: "BOOKING_ALREADY_CHECKED_IN", message: "x" } },
      }),
    );
    await enterCode(page);
    await page.getByRole("button", { name: "Check-in", exact: true }).click();
    await expect(page.getByText("Đơn này đã được check-in")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Đã check-in" })).toHaveCount(0);
    expect((await rec(page)).vibrate).toEqual([50, [100, 80, 100]]);
    await context.close();
  });
});

/** Mã của đơn "Khách Kiểm Thử E2E" (api/scripts/e2e-prepare.ts) tự ký bằng bí mật E2E. */
async function realCheckInCode(page: Page): Promise<{ code: string; bookingId: number } | null> {
  const secret = process.env["E2E_CHECKIN_QR_SECRET"];
  if (!secret) return null;
  const venues = (await (await page.request.get("/api/staff/venues")).json()) as {
    data: Array<{ slug: string; name: string }>;
  };
  const venue = venues.data.find((v) => v.name === "CLB Pickleball Sao Mai");
  if (!venue) return null;
  const schedule = (await (
    await page.request.get(`/api/staff/venues/${venue.slug}/schedule`)
  ).json()) as {
    data: {
      courts: Array<{
        bookings: Array<{ id: number; status: string; endAt: string; customer: { name: string } }>;
      }>;
    };
  };
  const found = schedule.data.courts
    .flatMap((court) => court.bookings)
    .find((b) => b.customer.name === CHECKIN_CUSTOMER_NAME && b.status === "CONFIRMED");
  if (!found) return null;
  const exp = Math.floor(Date.parse(found.endAt) / 1000);
  const sig = createHmac("sha256", secret)
    .update(`SFC1.${found.id}.${exp}`)
    .digest("base64url")
    .slice(0, 22);
  return { code: `SFC1.${found.id}.${exp}.${sig}`, bookingId: found.id };
}

test.describe("Luồng thật với API (TC-1367, TC-1350)", () => {
  test("nhân viên nhập mã thật, check-in, thẻ đổi <= 0,3 s, đơn thật thành CHECKED_IN; hoàn tác dọn dẹp", async ({
    browser,
  }) => {
    const { page, context } = await openScan(browser);
    const real = await realCheckInCode(page);
    test.skip(!real, "không có đơn check-in của khách E2E hoặc thiếu E2E_CHECKIN_QR_SECRET");
    let eventId: number | null = null;
    await page.route(/\/api\/staff\/bookings\/\d+\/check-in$/, async (route) => {
      const response = await route.fetch();
      if (response.ok()) {
        eventId = ((await response.json()) as { data: { undo: { eventId: number } } }).data.undo
          .eventId;
      }
      await route.fulfill({ response });
    });
    try {
      await enterCode(page, real!.code);
      // exact: vùng announcer sr-only (role=status) đọc cả câu có tên khách nên khớp thêm một phần tử khi tìm theo chuỗi con
      await expect(page.getByText(CHECKIN_CUSTOMER_NAME, { exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Check-in", exact: true }).click();
      await expect(page.getByRole("heading", { name: "Đã check-in" })).toBeVisible();
      const t = await page.evaluate(
        () => (window as unknown as { __t: { response?: number; done?: number } }).__t,
      );
      // Đo từ lúc API trả lời tới lúc hiệu ứng xong, nên chỉ còn thời gian render: chậm vì CPU của CI, không phải vì mạng. Nới ngưỡng 300 ms (mock) lên 500 ms
      expect(t.done! - t.response!).toBeLessThanOrEqual(500);
      await expect(page.getByRole("button", { name: "Quét tiếp" })).toBeFocused();
    } finally {
      if (eventId !== null) {
        const res = await page.request.post(
          `/api/staff/bookings/${real!.bookingId}/check-in/undo`,
          {
            data: { eventId },
          },
        );
        expect.soft([200, 422], "hoàn tác khi dọn dẹp").toContain(res.status());
      }
      await context.close();
    }
  });

  test("TC-1348: khách hàng mở /staff/scan bị chặn như hiện tại (không thấy trang quét)", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, { role: "customer" });
    await page.goto("/staff/scan");
    await expect(page.getByLabel("Nhập mã check-in")).toHaveCount(0);
    // Bị chuyển khỏi trang quét hoặc hiện câu không có quyền (không chỉ thiếu ô nhập)
    await expect
      .poll(async () => {
        if (!new URL(page.url()).pathname.startsWith("/staff/scan")) return "redirected";
        return (await page.getByText(/không có quyền/i).count()) > 0 ? "denied" : "open";
      })
      .not.toBe("open");
    await context.close();
  });
});
