import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// TC-118 (ADR-0006, design 4.1). Giả fetch và next/headers. React `cache` chỉ ghi nhớ khi chạy ở
// server component (điều kiện "react-server"); Vitest không bật điều kiện này nên test thay `cache`
// bằng bản ghi nhớ đơn giản để kiểm getVenue / searchVenues được bọc cache (1 lần gọi API).

const headersMock = vi.hoisted(() => vi.fn());
vi.mock("next/headers", () => ({ headers: headersMock }));
vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  const cache = <A, R>(fn: (arg: A) => R) => {
    const memo = new Map<A, R>();
    return (arg: A) => {
      if (!memo.has(arg)) memo.set(arg, fn(arg));
      return memo.get(arg) as R;
    };
  };
  return { ...actual, cache };
});

const KEY = "k".repeat(40);
const fetchMock = vi.fn();

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

beforeEach(() => {
  vi.resetModules();
  fetchMock.mockReset();
  headersMock.mockReset();
  headersMock.mockResolvedValue(new Headers({ "x-forwarded-for": "203.0.113.9" }));
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("INTERNAL_API_KEY", KEY);
  vi.stubEnv("API_URL", "http://localhost:5000");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const load = () => import("./server");
const lastInit = (): RequestInit & { next?: { revalidate: number } } =>
  fetchMock.mock.calls.at(-1)?.[1] as RequestInit & { next?: { revalidate: number } };
const sentHeaders = () => lastInit().headers as Record<string, string>;

describe("publicApiGet", () => {
  it("200 → body; revalidate 300 → next.revalidate", async () => {
    const { publicApiGet } = await load();
    fetchMock.mockResolvedValue(json(200, { data: [1] }));
    await expect(
      publicApiGet("/api/sports", { revalidate: 300, forwardClientIp: false }),
    ).resolves.toEqual({ data: [1] });
    expect(fetchMock.mock.calls[0][0]).toBe("http://localhost:5000/api/sports");
    expect(lastInit().next).toEqual({ revalidate: 300 });
    expect(lastInit().cache).toBeUndefined();
  });

  it("revalidate false → cache no-store", async () => {
    const { publicApiGet } = await load();
    fetchMock.mockResolvedValue(json(200, {}));
    await publicApiGet("/x", { revalidate: false, forwardClientIp: false });
    expect(lastInit().cache).toBe("no-store");
    expect(lastInit().next).toBeUndefined();
  });

  it("404 → null", async () => {
    const { publicApiGet } = await load();
    fetchMock.mockResolvedValue(json(404, { error: { code: "VENUE_NOT_FOUND", message: "x" } }));
    await expect(publicApiGet("/x", { revalidate: 300, forwardClientIp: false })).resolves.toBe(
      null,
    );
  });

  it("500 → ném ApiError giữ mã lỗi", async () => {
    const { publicApiGet } = await load();
    fetchMock.mockResolvedValue(json(500, { error: { code: "INTERNAL_ERROR", message: "x" } }));
    const promise = publicApiGet("/x", { revalidate: 300, forwardClientIp: false });
    await expect(promise).rejects.toMatchObject({ name: "ApiError" });
    await expect(promise).rejects.toMatchObject({ status: 500, code: "INTERNAL_ERROR" });
  });

  it("lỗi mạng → ApiError NETWORK_ERROR", async () => {
    const { publicApiGet } = await load();
    fetchMock.mockRejectedValue(new TypeError("fetch failed"));
    await expect(
      publicApiGet("/x", { revalidate: 300, forwardClientIp: false }),
    ).rejects.toMatchObject({ status: 0, code: "NETWORK_ERROR" });
  });

  it("forwardClientIp false: không gọi headers(), có khoá, không có IP", async () => {
    const { publicApiGet } = await load();
    fetchMock.mockResolvedValue(json(200, {}));
    await publicApiGet("/x", { revalidate: 300, forwardClientIp: false });
    expect(headersMock).not.toHaveBeenCalled();
    expect(sentHeaders()["x-internal-key"]).toBe(KEY);
    expect(sentHeaders()).not.toHaveProperty("x-client-ip");
  });

  it("forwardClientIp true: gửi IP người dùng", async () => {
    const { publicApiGet } = await load();
    fetchMock.mockResolvedValue(json(200, {}));
    await publicApiGet("/x", { revalidate: false, forwardClientIp: true });
    expect(headersMock).toHaveBeenCalledTimes(1);
    expect(sentHeaders()["x-client-ip"]).toBe("203.0.113.9");
  });
});

describe("TH-1 / TB-1 vòng 2: request trình duyệt không có IP", () => {
  it("forwardClientIp true, không có x-forwarded-for / x-real-ip → không gửi khoá, không gửi IP", async () => {
    const { publicApiGet } = await load();
    headersMock.mockResolvedValue(new Headers());
    fetchMock.mockResolvedValue(json(200, {}));
    await publicApiGet("/x", { revalidate: false, forwardClientIp: true });
    expect(sentHeaders()).not.toHaveProperty("x-internal-key");
    expect(sentHeaders()).not.toHaveProperty("x-client-ip");
  });

  it("searchVenues khi không biết IP → không gửi khoá", async () => {
    const server = await load();
    headersMock.mockResolvedValue(new Headers({ "x-forwarded-for": " " }));
    fetchMock.mockResolvedValue(json(200, { data: [], meta: { page: 1 } }));
    await server.searchVenues({ page: 1 });
    expect(sentHeaders()).not.toHaveProperty("x-internal-key");
  });

  it("ISR / sitemap (forwardClientIp false) vẫn gửi khoá không kèm IP", async () => {
    const server = await load();
    fetchMock.mockResolvedValue(json(200, { data: [] }));
    await server.getSitemapVenues();
    expect(sentHeaders()["x-internal-key"]).toBe(KEY);
    expect(sentHeaders()).not.toHaveProperty("x-client-ip");
  });
});

describe("các hàm lấy dữ liệu", () => {
  it("getSports / getFeaturedVenues / getVenue / getSitemapVenues không gửi IP, không gọi headers()", async () => {
    const server = await load();
    fetchMock.mockImplementation(async (url: string) =>
      url.endsWith("/api/sitemap/venues")
        ? json(200, { data: [{ slug: "san-a", updatedAt: "2026-11-11T00:00:00.000Z" }] })
        : url.endsWith("/api/venues/san-a")
          ? json(200, { data: { slug: "san-a" } })
          : json(200, { data: [] }),
    );
    await server.getSports();
    await server.getFeaturedVenues();
    await server.getSitemapVenues();
    await expect(server.getVenue("san-a")).resolves.toEqual({ slug: "san-a" });
    expect(headersMock).not.toHaveBeenCalled();
    for (const call of fetchMock.mock.calls) {
      expect((call[1] as RequestInit).headers).not.toHaveProperty("x-client-ip");
    }
    const urls = fetchMock.mock.calls.map((c) => c[0] as string);
    expect(urls).toContain("http://localhost:5000/api/venues?sort=newest&pageSize=6");
    expect(urls).toContain("http://localhost:5000/api/sitemap/venues");
    expect(urls).toContain("http://localhost:5000/api/venues/san-a");
  });

  it("searchVenues gửi IP, no-store, page + pageSize", async () => {
    const server = await load();
    fetchMock.mockResolvedValue(json(200, { data: [], meta: { page: 1 } }));
    await server.searchVenues({ sport: 2, page: 1 });
    expect(fetchMock.mock.calls[0][0]).toBe(
      "http://localhost:5000/api/venues?sport=2&page=1&pageSize=12",
    );
    expect(sentHeaders()["x-client-ip"]).toBe("203.0.113.9");
    expect(lastInit().cache).toBe("no-store");
  });

  it("getVenue 2 lần cùng slug → mỗi API 1 lần; API chi tiết 404 (vừa ngừng) → null", async () => {
    const server = await load();
    fetchMock.mockImplementation(async (url: string) =>
      url.endsWith("/api/sitemap/venues")
        ? json(200, { data: [{ slug: "vua-ngung", updatedAt: "2026-11-11T00:00:00.000Z" }] })
        : json(404, { error: { code: "VENUE_NOT_FOUND", message: "x" } }),
    );
    await expect(server.getVenue("vua-ngung")).resolves.toBeNull();
    await expect(server.getVenue("vua-ngung")).resolves.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("TB-1: slug đúng định dạng nhưng không có trong danh sách cụm → null, không gọi API chi tiết", async () => {
    const server = await load();
    fetchMock.mockResolvedValue(
      json(200, { data: [{ slug: "san-a", updatedAt: "2026-11-11T00:00:00.000Z" }] }),
    );
    await expect(server.getVenue("khong-co")).resolves.toBeNull();
    await expect(server.getVenue("bia-ra-1")).resolves.toBeNull();
    const urls = fetchMock.mock.calls.map((c) => c[0] as string);
    expect(urls).toEqual(["http://localhost:5000/api/sitemap/venues"]);
  });

  it("TB-1: danh sách cụm cache 5 phút, có tag; danh sách lỗi → ném lỗi, không gọi API chi tiết", async () => {
    const server = await load();
    fetchMock.mockResolvedValue(json(503, { error: { code: "INTERNAL_ERROR", message: "x" } }));
    await expect(server.getVenue("san-a")).rejects.toMatchObject({ name: "ApiError" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(lastInit().next).toEqual({ revalidate: 300, tags: [server.VENUE_LIST_TAG] });
  });

  it("getVenue slug sai định dạng → null, không gọi API", async () => {
    const server = await load();
    await expect(server.getVenue("San-A")).resolves.toBeNull();
    await expect(server.getVenue("a")).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
