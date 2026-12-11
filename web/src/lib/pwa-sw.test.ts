import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { describe, expect, it, vi } from "vitest";
import manifest from "@/app/manifest";
import { config } from "@/proxy";
import { serviceWorkerUrl } from "./pwa";

// Chạy public/sw.js trong vm với `self`, `caches`, `fetch` giả để kiểm quy tắc cache thật của file
// (không có bản sao danh sách đường dẫn để lệch nhau).

const SW_SOURCE = readFileSync(path.join(process.cwd(), "public", "sw.js"), "utf8");
const ORIGIN = "https://datsan.example";

type Listener = (event: unknown) => void;

function loadWorker(version = "v1") {
  const listeners = new Map<string, Listener>();
  const store = new Map<string, Map<string, Response>>();
  const putSpy = vi.fn();
  const fetchMock = vi.fn(async (_input: unknown) => new Response("net", { status: 200 }));

  const keyOf = (req: unknown) => (typeof req === "string" ? req : (req as { url: string }).url);
  const cacheFor = (name: string) => {
    if (!store.has(name)) store.set(name, new Map());
    const entries = store.get(name)!;
    return {
      match: async (req: unknown) => {
        const key = keyOf(req);
        return entries.get(key) ?? entries.get(new URL(key, ORIGIN).href);
      },
      put: async (req: unknown, res: Response) => {
        putSpy(keyOf(req));
        entries.set(new URL(keyOf(req), ORIGIN).href, res);
      },
      add: async (req: unknown) => {
        putSpy(keyOf(req));
        entries.set(new URL(keyOf(req), ORIGIN).href, new Response("asset"));
      },
    };
  };

  const self = {
    location: { href: `${ORIGIN}/sw.js?v=${version}`, origin: ORIGIN },
    addEventListener: (type: string, fn: Listener) => listeners.set(type, fn),
    skipWaiting: vi.fn(),
    clients: { claim: vi.fn(async () => undefined) },
  };
  const caches = {
    open: async (name: string) => cacheFor(name),
    keys: async () => [...store.keys()],
    delete: async (name: string) => store.delete(name),
    match: async (req: unknown) => {
      for (const name of store.keys()) {
        const hit = await cacheFor(name).match(req);
        if (hit) return hit;
      }
      return undefined;
    },
  };
  vm.runInNewContext(SW_SOURCE, { self, caches, fetch: fetchMock, URL, Response, Promise });

  /** Gửi sự kiện fetch; trả về có gọi respondWith không và kết quả của nó. */
  async function dispatchFetch(pathname: string, init: { method?: string; mode?: string } = {}) {
    let responded: Promise<Response> | undefined;
    const request = {
      url: `${ORIGIN}${pathname}`,
      method: init.method ?? "GET",
      mode: init.mode ?? "no-cors",
    };
    listeners.get("fetch")!({ request, respondWith: (p: Promise<Response>) => (responded = p) });
    return { handled: responded !== undefined, response: responded ? await responded : undefined };
  }
  const run = async (type: string) => {
    const waits: Promise<unknown>[] = [];
    listeners.get(type)!({ waitUntil: (p: Promise<unknown>) => waits.push(p) });
    await Promise.all(waits);
  };
  return { dispatchFetch, run, fetchMock, putSpy, store, self };
}

describe("service worker – đường dẫn không bao giờ cache", () => {
  it.each([
    "/api/auth/me",
    "/api/me/bookings",
    "/account/bookings",
    "/staff/scan",
    "/admin/tasks",
    "/booking/new",
  ])("%s: không ghi vào cache dù là tệp tĩnh hay điều hướng", async (pathname) => {
    const sw = loadWorker();
    const asset = await sw.dispatchFetch(`${pathname}/x.png`);
    expect(asset.handled).toBe(false);
    const nav = await sw.dispatchFetch(pathname, { mode: "navigate" });
    // /api không can thiệp; trang riêng tư chỉ network-first, không ghi gì
    expect(nav.handled).toBe(!pathname.startsWith("/api"));
    expect(sw.putSpy).not.toHaveBeenCalled();
  });

  it("không xử lý yêu cầu không phải GET", async () => {
    const sw = loadWorker();
    expect((await sw.dispatchFetch("/_next/static/a.js", { method: "POST" })).handled).toBe(false);
  });
});

describe("service worker – cache tĩnh (cache-first)", () => {
  it.each([
    "/_next/static/chunks/app.js",
    "/icons/icon-192.png",
    "/venues/football-1.webp",
    "/themes/noel.css",
    "/themes/noel/santa-hat.v1.svg",
  ])("%s: lần đầu lấy mạng và ghi cache, lần sau lấy từ cache", async (pathname) => {
    const sw = loadWorker();
    const first = await sw.dispatchFetch(pathname);
    expect(first.handled).toBe(true);
    expect(sw.fetchMock).toHaveBeenCalledTimes(1);
    expect(sw.putSpy).toHaveBeenCalledTimes(1);
    await sw.dispatchFetch(pathname);
    expect(sw.fetchMock).toHaveBeenCalledTimes(1);
  });

  it("không ghi cache khi phản hồi lỗi", async () => {
    const sw = loadWorker();
    sw.fetchMock.mockResolvedValueOnce(new Response("no", { status: 404 }));
    await sw.dispatchFetch("/_next/static/missing.js");
    expect(sw.putSpy).not.toHaveBeenCalled();
  });

  it("trang công khai (/venues/<slug>) không thuộc cache tĩnh", async () => {
    const sw = loadWorker();
    expect((await sw.dispatchFetch("/venues/nha-thi-dau-binh-minh")).handled).toBe(false);
    expect((await sw.dispatchFetch("/")).handled).toBe(false);
  });
});

describe("service worker – điều hướng (network-first)", () => {
  it("có mạng: trả phản hồi mạng, không ghi cache", async () => {
    const sw = loadWorker();
    const { handled, response } = await sw.dispatchFetch("/venues", { mode: "navigate" });
    expect(handled).toBe(true);
    expect(await response!.text()).toBe("net");
    expect(sw.putSpy).not.toHaveBeenCalled();
  });

  it("mất mạng: trả trang /offline đã lưu lúc cài đặt", async () => {
    const sw = loadWorker();
    sw.fetchMock.mockResolvedValueOnce(
      new Response('<script src="/_next/static/chunks/offline.js"></script>', { status: 200 }),
    );
    await sw.run("install");
    expect(sw.self.skipWaiting).toHaveBeenCalled();
    sw.fetchMock.mockRejectedValue(new TypeError("offline"));
    const { response } = await sw.dispatchFetch("/account/bookings", { mode: "navigate" });
    expect(await response!.text()).toContain("offline.js");
  });

  it("mất mạng và chưa có trang offline: trả 503 chữ thường", async () => {
    const sw = loadWorker();
    sw.fetchMock.mockRejectedValue(new TypeError("offline"));
    const { response } = await sw.dispatchFetch("/", { mode: "navigate" });
    expect(response!.status).toBe(503);
  });
});

describe("service worker – phiên bản cache", () => {
  it("kích hoạt bản mới thì xoá cache cũ của sw, giữ cache lạ", async () => {
    const sw = loadWorker("v2");
    sw.store.set("sfc-static-v1", new Map());
    sw.store.set("sfc-static-v2", new Map());
    sw.store.set("cua-nguoi-khac", new Map());
    await sw.run("activate");
    expect([...sw.store.keys()].sort()).toEqual(["cua-nguoi-khac", "sfc-static-v2"]);
    expect(sw.self.clients.claim).toHaveBeenCalled();
  });
});

describe("PWA – manifest và proxy", () => {
  it("manifest: standalone, start_url, icon 192 / 512 / maskable có file thật", () => {
    const m = manifest();
    expect(m.display).toBe("standalone");
    expect(m.start_url).toBe("/");
    const icons = m.icons ?? [];
    expect(icons.some((i) => i.sizes === "192x192" && i.purpose === "any")).toBe(true);
    expect(icons.some((i) => i.sizes === "512x512" && i.purpose === "any")).toBe(true);
    expect(icons.some((i) => i.purpose === "maskable")).toBe(true);
    for (const icon of icons) {
      expect(readFileSync(path.join(process.cwd(), "public", icon.src)).length).toBeGreaterThan(0);
    }
  });

  it("proxy.ts không chặn sw.js, manifest, icon, /offline", () => {
    const matchers = (config.matcher as string[]).map(
      (m) => new RegExp(`^${m.replace(/:path\*/g, ".*").replace(/:slug/g, "[^/]+")}$`),
    );
    for (const pathname of [
      "/sw.js",
      "/manifest.webmanifest",
      "/icons/icon-192.png",
      "/icons/icon-maskable-512.png",
      "/offline",
    ]) {
      expect(matchers.some((re) => re.test(pathname))).toBe(false);
    }
  });

  it("URL đăng ký kèm mã build", () => {
    expect(serviceWorkerUrl()).toMatch(/^\/sw\.js\?v=.+/);
  });
});
