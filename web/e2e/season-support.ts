import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import {
  expect,
  request,
  type Browser,
  type BrowserContext,
  type Page,
  type Request as PwRequest,
} from "@playwright/test";
import { ACCOUNTS, DEMO_PASSWORD, E2E_WEB_URL, NO_SESSION } from "./env";

// Hàm dùng chung cho e2e chủ đề Noel nâng cao (noel-nang-cao.spec.ts): dựng cấu hình mùa bằng cách thay
// JSON `<script id="sfc-seasons">` trong HTML (cùng cách seasonal-themes.spec.ts), đặt Sáng / Tối, giảm
// chuyển động, kích thước màn hình. KHÔNG chạy cục bộ: chỉ chạy ở CI.

export type Mode = "AUTO" | "ON" | "OFF";
export type Scope = "TOGGLE" | "SITE" | "SITE_FX";
export type Role = "customer" | "staff" | "admin";

export const NOEL_WINDOW = { start: { month: 12, day: 1 }, end: { month: 1, day: 6 } };
export const VENUE_SLUG = "nha-thi-dau-binh-minh";

export type SeasonSetup = {
  mode?: Mode;
  scope?: Scope;
  now?: Date;
  role?: Role;
  dark?: boolean;
  reducedMotion?: boolean;
  width?: number;
  height?: number;
  /** Múi giờ của trình duyệt (mặc định Asia/Ho_Chi_Minh) */
  timezoneId?: string;
  /**
   * Đăng nhập một PHIÊN RIÊNG (API) thay vì dùng cookie trong storageState dùng chung. Bắt buộc cho test
   * đăng xuất / đổi mật khẩu / thu hồi: đăng xuất thu hồi phiên ở máy chủ (ADR-0030), nên dùng cookie
   * chung sẽ làm mọi spec chạy sau bị 401.
   */
  ownSession?: boolean;
  /** Ghi đè toàn bộ cấu hình nhúng (vd cả Tết và Noel); bỏ trống thì chỉ Noel theo mode / scope. */
  seasons?: unknown[];
};

/** Cấu hình Tết (âm lịch: không có ngày) cho `seasons` của openSeasonPage. */
export const tetConfig = (mode: Mode = "AUTO", scope: Scope = "SITE") => ({
  id: "tet",
  mode,
  scope,
  priority: 0,
  calendar: "LUNAR",
});

/** Cấu hình Noel cho `seasons` (mặc định 01/12 → 06/01, tức NOEL_WINDOW). */
export const noelConfig = (mode: Mode = "AUTO", scope: Scope = "TOGGLE") => ({
  id: "noel",
  mode,
  scope,
  ...NOEL_WINDOW,
  priority: 1,
});

/** Mốc giờ Việt Nam (UTC+7) từ chuỗi `YYYY-MM-DDTHH:mm:ss`. */
export const vnTime = (iso: string): Date => new Date(`${iso}+07:00`);

type StorageState = Awaited<ReturnType<BrowserContext["storageState"]>>;

/** Phiên mới của vai trò + localStorage (bỏ gợi ý hướng dẫn) lấy từ storageState dùng chung. */
export async function ownSessionState(role: Role): Promise<StorageState> {
  const account = ACCOUNTS[role];
  const shared = JSON.parse(readFileSync(account.file, "utf8")) as StorageState;
  // storageState rỗng: không thì cookie phiên dùng chung bị gửi kèm và bị thu hồi khi đăng nhập
  const api = await request.newContext({ baseURL: E2E_WEB_URL, storageState: NO_SESSION });
  try {
    // Phòng vệ: ném lỗi nếu context đang mang cookie phiên
    expect((await api.storageState()).cookies, "context đăng nhập phải chưa có cookie").toEqual([]);
    const login = await api.post("/api/auth/login", {
      data: { email: account.email, password: DEMO_PASSWORD },
    });
    expect(login.status(), `đăng nhập phiên riêng ${account.email}`).toBe(200);
    const own = await api.storageState();
    return { cookies: own.cookies, origins: shared.origins };
  } finally {
    await api.dispose();
  }
}

export type Opened = { page: Page; context: BrowserContext; requests: string[] };

/**
 * Cấu hình nhúng cho spec Noel: Noel theo mode / scope, cộng Tết TẮT. Có `tetConfig("OFF")` để spec Noel
 * không phụ thuộc ngày chạy: nếu thiếu `tet`, web điền Tết "Tự động" mặc định và trong 30/01–12/02 Tết sẽ
 * thắng Noel (tet-theme BR-05).
 */
function noelJson(mode: Mode, scope: Scope): string {
  return JSON.stringify([noelConfig(mode, scope), tetConfig("OFF", "TOGGLE")]).replace(
    /</g,
    "\\u003c",
  );
}

async function injectSeasons(page: Page, json: string) {
  await page.route("**/*", async (route) => {
    if (route.request().resourceType() !== "document") return route.fallback();
    const response = await route.fetch();
    const body = (await response.text()).replace(
      /(<script[^>]*id="sfc-seasons"[^>]*>)[\s\S]*?(<\/script>)/,
      (_all, open: string, close: string) => `${open}${json}${close}`,
    );
    const headers = { ...response.headers() };
    delete headers["content-encoding"];
    delete headers["transfer-encoding"];
    headers["content-length"] = String(Buffer.byteLength(body));
    return route.fulfill({ response, body, headers });
  });
}

/** Mở một trang mới với cấu hình Noel đã dựng (mặc định mode ON, mức SITE, Sáng, 1280 x 800). */
export async function openSeasonPage(browser: Browser, setup: SeasonSetup = {}): Promise<Opened> {
  const context = await browser.newContext({
    storageState: setup.role
      ? setup.ownSession
        ? await ownSessionState(setup.role)
        : ACCOUNTS[setup.role].file
      : undefined,
    colorScheme: setup.dark ? "dark" : "light",
    reducedMotion: setup.reducedMotion ? "reduce" : "no-preference",
    viewport: { width: setup.width ?? 1280, height: setup.height ?? 800 },
    locale: "vi-VN",
    timezoneId: setup.timezoneId ?? "Asia/Ho_Chi_Minh",
    // Service worker trả HTML qua fetch của chính nó, không đi qua page.route: chặn để route luôn có hiệu lực
    serviceWorkers: "block",
  });
  await context.addInitScript(
    (value) => {
      try {
        localStorage.setItem("sfc-theme", value);
      } catch {
        // bỏ qua
      }
    },
    setup.dark ? "dark" : "light",
  );
  const page = await context.newPage();
  const requests: string[] = [];
  page.on("request", (request: PwRequest) => requests.push(new URL(request.url()).pathname));
  if (setup.now) await page.clock.setFixedTime(setup.now);
  await injectSeasons(
    page,
    setup.seasons
      ? JSON.stringify(setup.seasons).replace(/</g, "\\u003c")
      : noelJson(setup.mode ?? "ON", setup.scope ?? "SITE"),
  );
  return { page, context, requests };
}

export const html = (page: Page) => page.locator("html");

/** Chờ trang yên: mạng rảnh rồi hai khung hình vẽ liên tiếp. */
export async function settle(page: Page) {
  await page.waitForLoadState("networkidle");
  await page.evaluate(
    () =>
      new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  );
}

/** Giá trị computed của một pseudo-element của phần tử đầu tiên khớp `selector`. */
export const pseudo = (page: Page, selector: string, which: "::before" | "::after", prop: string) =>
  page
    .locator(selector)
    .first()
    .evaluate((el, args) => getComputedStyle(el, args.which).getPropertyValue(args.prop), {
      which,
      prop,
    });

export const noScrollX = () =>
  document.documentElement.scrollWidth <= document.documentElement.clientWidth;

export type Box = { left: number; top: number; right: number; bottom: number };

/** Hai hộp có giao nhau không (cạnh chạm nhau không tính). */
export const overlaps = (a: Box, b: Box): boolean =>
  a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

/** Hộp của phần tử trong viewport (rỗng nếu không có / không hiện). */
export async function boxOf(page: Page, selector: string): Promise<Box | null> {
  return page
    .locator(selector)
    .first()
    .evaluate((el) => {
      const r = el.getBoundingClientRect();
      return r.width === 0 && r.height === 0
        ? null
        : { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    })
    .catch(() => null);
}

/** Hộp của pseudo-element, tính từ vị trí / kích thước CSS (giả định `position:absolute` với top/left/width/height). */
export async function pseudoBox(
  page: Page,
  selector: string,
  which: "::before" | "::after",
): Promise<Box | null> {
  return page
    .locator(selector)
    .first()
    .evaluate((el, w) => {
      const s = getComputedStyle(el, w);
      if (s.content === "none" || s.content === "normal" || s.display === "none") return null;
      const host = el.getBoundingClientRect();
      const px = (v: string) => Number.parseFloat(v);
      const left = host.left + (Number.isNaN(px(s.left)) ? 0 : px(s.left));
      const top = host.top + (Number.isNaN(px(s.top)) ? 0 : px(s.top));
      return { left, top, right: left + px(s.width), bottom: top + px(s.height) };
    }, which);
}

/** Gắn bộ đo CLS vào tài liệu hiện tại (một lần mỗi tài liệu). Chạy được cả trong addInitScript. */
function installClsObserver() {
  const w = window as unknown as {
    __cls?: number;
    __clsLog?: string[];
    __clsNoel?: string[];
    __clsObserver?: boolean;
  };
  if (w.__clsObserver) return;
  w.__clsObserver = true;
  w.__cls = 0;
  w.__clsLog = [];
  w.__clsNoel = [];
  type Rect = { x: number; y: number; width: number; height: number };
  const name = (node: Node | null) => {
    if (!(node instanceof Element)) return "?";
    const hook =
      node.getAttribute("data-season-slot") ?? node.getAttribute("data-season-deco") ?? "";
    return `${node.tagName.toLowerCase()}${hook ? `[${hook}]` : ""}.${String(node.className).slice(0, 40)}`;
  };
  // Phần tử do chức năng Noel thêm hoặc đổi: trang trí rỗng, chữ riêng của mùa, tem, minh họa rỗng, mũ, khung QR
  const NOEL =
    '[data-season-deco], [data-season-part], [data-season-slot="ticket-stamp"], [data-season-slot^="empty-"], [data-season-slot="venue-hero-hat"], [data-season-slot="qr-frame"]';
  const isNoel = (node: Node | null) => node instanceof Element && node.closest(NOEL) !== null;
  const box = (r: Rect) => [r.x, r.y, r.width, r.height].map(Math.round).join(",");
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries() as unknown as Array<{
      value: number;
      hadRecentInput: boolean;
      sources: Array<{ node: Node | null; previousRect: Rect; currentRect: Rect }>;
    }>) {
      if (entry.hadRecentInput) continue;
      w.__cls = (w.__cls ?? 0) + entry.value;
      const where = entry.sources
        .map((s) => `${name(s.node)} ${box(s.previousRect)} -> ${box(s.currentRect)}`)
        .join(" | ");
      const line = `${entry.value.toFixed(4)} ${where}`;
      w.__clsLog?.push(line);
      if (entry.sources.some((src) => isNoel(src.node))) w.__clsNoel?.push(line);
    }
  }).observe({ type: "layout-shift", buffered: true });
}

/**
 * Đo CLS (bỏ lần dịch có thao tác người dùng gần đó) trong lúc `action` chạy. Bộ đo được cài bằng
 * addInitScript nên vẫn sống khi `action` điều hướng sang trang mới (page.goto tạo tài liệu mới và
 * làm mất bộ đo cài bằng evaluate: kết quả khi đó là undefined). `clsLog(page)` trả danh sách lần dịch
 * (nút nào, từ đâu tới đâu) của lượt đo gần nhất để đưa vào thông báo lỗi.
 */
export async function measureCls(page: Page, action: () => Promise<void>): Promise<number> {
  await page.addInitScript(installClsObserver);
  await page.evaluate(() => {
    const w = window as unknown as { __cls?: number; __clsLog?: string[]; __clsNoel?: string[] };
    w.__cls = 0; // tài liệu hiện tại: đo lại từ 0
    w.__clsLog = [];
    w.__clsNoel = [];
  });
  await page.evaluate(installClsObserver);
  await action();
  await settle(page);
  return page.evaluate(() => (window as unknown as { __cls?: number }).__cls ?? 0);
}

/** Các lần dịch bố cục của lượt `measureCls` gần nhất (để báo lỗi có dữ liệu). */
export const clsLog = (page: Page): Promise<string> =>
  page.evaluate(() => ((window as unknown as { __clsLog?: string[] }).__clsLog ?? []).join("\n"));

/** Một nguồn của lần dịch bố cục (phần tử, hộp trước, hộp sau) đọc từ dòng của `clsLog`. */
export type ShiftSource = {
  name: string;
  prev: { x: number; y: number; w: number; h: number };
  cur: { x: number; y: number; w: number; h: number };
};

/** Tách `clsLog` thành các nguồn dịch chỗ (mỗi dòng có thể có nhiều nguồn, ngăn bởi " | "). */
export async function clsSources(page: Page): Promise<ShiftSource[]> {
  const re = /^(.*) (-?\d+),(-?\d+),(-?\d+),(-?\d+) -> (-?\d+),(-?\d+),(-?\d+),(-?\d+)$/;
  const out: ShiftSource[] = [];
  for (const line of (await clsLog(page)).split("\n")) {
    const where = line.slice(line.indexOf(" ") + 1);
    for (const part of where.split(" | ")) {
      const m = re.exec(part);
      if (!m) continue;
      const n = m.slice(2).map(Number);
      out.push({
        name: m[1],
        prev: { x: n[0], y: n[1], w: n[2], h: n[3] },
        cur: { x: n[4], y: n[5], w: n[6], h: n[7] },
      });
    }
  }
  return out;
}

const fmtBox = (b: ShiftSource["prev"]) => `${b.x},${b.y},${b.w},${b.h}`;

/** Chiều cao vùng header (px) dùng để chia vùng khi đọc lần dịch bố cục. */
export const HEADER_ZONE_PX = 64;

/**
 * Lần dịch của phần tử nằm trong vùng header (cả trước lẫn sau khi dịch), dạng chữ để đưa vào thông báo lỗi.
 * `ignoreHorizontalOnly`: bỏ qua lần dịch mà y và chiều cao giữ nguyên, tức mọi thay đổi chỉ ở x và / hoặc
 * bề rộng (dịch ngang, đổi bề rộng). Dịch dọc hoặc đổi chiều cao vẫn bị tính.
 */
export async function headerShifts(
  page: Page,
  options: { ignoreHorizontalOnly?: boolean; ignore?: RegExp } = {},
): Promise<string[]> {
  return (await clsSources(page))
    .filter((s) => s.prev.y < HEADER_ZONE_PX && s.cur.y < HEADER_ZONE_PX)
    .filter((s) => !options.ignoreHorizontalOnly || s.prev.y !== s.cur.y || s.prev.h !== s.cur.h)
    .filter((s) => !options.ignore?.test(s.name))
    .map((s) => `${s.name} ${fmtBox(s.prev)} -> ${fmtBox(s.cur)}`);
}

/**
 * "CLS 0" của chức năng Noel = KHÔNG có lần dịch bố cục nào do phần tử Noel gây ra. Tổng CLS của cả trang
 * (thanh header đổi chỗ, chân trang, số đếm ở tab khi dữ liệu về) là nền của app, dao động 0,002 – 0,006 giữa
 * các lần tải kể cả khi tắt mùa, nên không dùng làm ngưỡng cho trang có dữ liệu. Hàm này chạy `action`
 * (một lượt đo), rồi báo lỗi nếu có lần dịch mà nguồn là (hoặc nằm trong) một phần tử Noel; thông báo kèm
 * toàn bộ các lần dịch để lần sau có dữ liệu.
 */
export async function expectNoNoelShift(
  page: Page,
  label: string,
  action: () => Promise<void>,
): Promise<void> {
  await measureCls(page, action);
  const { noel, all } = await page.evaluate(() => {
    const w = window as unknown as { __clsLog?: string[]; __clsNoel?: string[] };
    return { noel: w.__clsNoel ?? [], all: w.__clsLog ?? [] };
  });
  expect(
    noel,
    `${label}: lần dịch do phần tử Noel.\nTất cả các lần dịch:\n${all.join("\n") || "(không có)"}`,
  ).toEqual([]);
}

/**
 * CLS nền của một trang khi TẮT chủ đề (mode OFF, cùng khung nhìn / giao diện): phần dịch chuyển có sẵn
 * của trang (ví dụ thanh điều hướng đổi chỗ sau khi biết trạng thái đăng nhập) không do Noel gây ra.
 * Test Noel so sánh `CLS bật mùa - CLS nền <= 0.001` thay vì đòi tuyệt đối 0 (xem measureCls).
 */
export async function baselineCls(
  browser: Browser,
  setup: SeasonSetup,
  path: string,
): Promise<number> {
  const { page, context } = await openSeasonPage(browser, { ...setup, mode: "OFF" });
  try {
    await page.goto(path);
    return await measureCls(page, async () => {
      await page.reload();
    });
  } finally {
    await context.close();
  }
}

/** Chạy axe-core trên trang, trả "id:impact" của các vi phạm serious / critical. */
export async function axeSerious(page: Page): Promise<string[]> {
  const require = createRequire(path.resolve(__dirname, "..", "package.json"));
  const source = readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
  await page.evaluate(source);
  // Chờ các transition CSS đang chạy (vd hiện dần khi cuộn tới, 400 ms) xong: axe đo tương phản giữa
  // chừng sẽ báo sai. Không chờ animation lặp vô hạn (tuyết Noel).
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => !(a instanceof CSSTransition)),
  );
  return page.evaluate(async () => {
    const axe = (window as unknown as { axe: { run: (c: unknown) => Promise<unknown> } }).axe;
    const result = (await axe.run(document)) as {
      violations: Array<{ id: string; impact: string | null }>;
    };
    return result.violations
      .filter((v) => v.impact === "serious" || v.impact === "critical")
      .map((v) => `${v.id}:${v.impact}`);
  });
}

export async function expectNoHorizontalScroll(page: Page, label: string) {
  expect(await page.evaluate(noScrollX), `${label}: không cuộn ngang`).toBe(true);
}

const GSAP_MARK = "GreenSock";
const isChunk = (url: string) => /\/_next\/static\/chunks\/.*\.js(\?|$)/.test(url);

/**
 * Nhận diện chunk GSAP theo NỘI DUNG (chuỗi "GreenSock" trong bản quyền của gsap), vì chunk production có
 * tên băm. Gọi trước `page.goto`; `loaded()` đợi mọi phản hồi script đang đọc rồi trả có chunk GSAP hay không.
 */
export function watchGsap(page: Page): { loaded: () => Promise<boolean> } {
  const pending: Promise<boolean>[] = [];
  page.on("response", (response) => {
    if (!isChunk(response.url())) return;
    pending.push(
      response
        .text()
        .then((text) => text.includes(GSAP_MARK))
        .catch(() => false),
    );
  });
  return { loaded: async () => (await Promise.all(pending)).some(Boolean) };
}

/** Chặn (abort) chunk chứa GSAP, nhận diện theo nội dung; chunk khác đi qua bình thường. */
export async function blockGsapChunks(page: Page): Promise<void> {
  await page.route(/\/_next\/static\/chunks\/.*\.js(\?.*)?$/, async (route) => {
    const response = await route.fetch();
    if ((await response.text()).includes(GSAP_MARK)) return route.abort();
    return route.fulfill({ response });
  });
}
