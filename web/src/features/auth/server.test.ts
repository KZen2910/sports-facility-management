import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CLIENT_IP_HEADER, INTERNAL_KEY_HEADER } from "@/lib/internal-api";
import { PATH_HEADER } from "@/lib/request-path";

// Lớp server của giao diện: getCurrentUser (hỏi API /me) và getAreaAccess (layout khu vực),
// cùng trang /login, /register khi đã đăng nhập.
// TC-205, TC-213 (đã đăng nhập mở /register, /login), TC-218 (cookie giả), TC-219 (tài khoản bị xoá),
// TC-221 / TC-222 (sai vai trò → Forbidden, không fetch thêm), TC-228 (API lỗi không bị coi là chưa đăng nhập).

const cookieStore = new Map<string, string>();
const headerStore = new Map<string, string>();

class RedirectSignal extends Error {
  constructor(public readonly url: string) {
    super(`NEXT_REDIRECT ${url}`);
  }
}

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      cookieStore.has(name) ? { name, value: cookieStore.get(name) } : undefined,
  }),
  headers: async () => ({ get: (name: string) => headerStore.get(name) ?? null }),
}));

class NotFoundSignal extends Error {
  constructor() {
    super("NEXT_HTTP_ERROR_FALLBACK;404");
  }
}

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new RedirectSignal(url);
  },
  notFound: () => {
    throw new NotFoundSignal();
  },
  useRouter: () => ({ replace: () => undefined }),
}));

const EMPTY_PROFILE = { birthDate: null, gender: null, avatarUrl: null, coverUrl: null } as const;

const USERS = {
  CUSTOMER: {
    id: 2,
    name: "Khách",
    email: "c@demo.local",
    phone: null,
    role: "CUSTOMER",
    ...EMPTY_PROFILE,
  },
  STAFF: {
    id: 1,
    name: "Nhân viên",
    email: "s@demo.local",
    phone: null,
    role: "STAFF",
    ...EMPTY_PROFILE,
  },
  ADMIN: {
    id: 3,
    name: "Quản lý",
    email: "a@demo.local",
    phone: null,
    role: "ADMIN",
    ...EMPTY_PROFILE,
  },
} as const;

const jsonResponse = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const SESSION_EXPIRED = {
  error: {
    code: "SESSION_EXPIRED",
    message: "Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại",
  },
};

const fetchMock = vi.fn<typeof fetch>();

/** Trả lại lỗi redirect (nếu có) để kiểm tra URL; không redirect thì trả kết quả. */
async function catchRedirect<T>(
  run: () => Promise<T>,
): Promise<{ redirect: string } | { value: T }> {
  try {
    return { value: await run() };
  } catch (error) {
    if (error instanceof RedirectSignal) return { redirect: error.url };
    throw error;
  }
}

// getCurrentUser dùng cache() của React: mỗi test nạp lại module để không dùng kết quả cũ.
async function loadServer() {
  vi.resetModules();
  return import("./server");
}

beforeEach(() => {
  cookieStore.clear();
  headerStore.clear();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const TOO_MANY = {
  error: {
    code: "TOO_MANY_REQUESTS",
    message: "Bạn thử quá nhiều lần, vui lòng thử lại sau ít phút",
  },
};

describe("getCurrentUser", () => {
  it("không có cookie → null, không gọi API", async () => {
    vi.resetModules();
    const { getCurrentUser } = await import("@/lib/auth");
    expect(await getCurrentUser()).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("chỉ chuyển tiếp cookie phiên, không cache, tới /api/auth/me", async () => {
    cookieStore.set("access_token", "tok");
    cookieStore.set("other", "secret");
    fetchMock.mockResolvedValue(jsonResponse(200, { data: USERS.CUSTOMER }));
    vi.resetModules();
    const { getCurrentUser } = await import("@/lib/auth");

    expect(await getCurrentUser()).toEqual(USERS.CUSTOMER);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/api\/auth\/me$/);
    expect(init?.cache).toBe("no-store");
    expect(new Headers(init?.headers).get("cookie")).toBe("access_token=tok");
  });

  it("TC-228: API lỗi 500 → ném lỗi (error.tsx có nút thử lại), không coi là chưa đăng nhập", async () => {
    cookieStore.set("access_token", "tok");
    fetchMock.mockResolvedValue(
      jsonResponse(500, { error: { code: "INTERNAL_ERROR", message: "x" } }),
    );
    vi.resetModules();
    const { getCurrentUser } = await import("@/lib/auth");
    await expect(getCurrentUser()).rejects.toThrow();
  });

  it("CAO-1: có INTERNAL_API_KEY → gửi khoá và IP người dùng (phần tử đầu x-forwarded-for)", async () => {
    const key = randomBytes(32).toString("hex");
    vi.stubEnv("INTERNAL_API_KEY", key);
    cookieStore.set("access_token", "tok");
    headerStore.set("x-forwarded-for", " 203.0.113.7 , 10.0.0.1");
    fetchMock.mockResolvedValue(jsonResponse(200, { data: USERS.CUSTOMER }));
    vi.resetModules();
    const { getCurrentUser } = await import("@/lib/auth");

    await getCurrentUser();
    const sent = new Headers(fetchMock.mock.calls[0][1]?.headers);
    expect(sent.get(INTERNAL_KEY_HEADER)).toBe(key);
    expect(sent.get(CLIENT_IP_HEADER)).toBe("203.0.113.7");
  });

  it("TH-1 / TB-1 vòng 2: có khoá nhưng request không có IP → không gửi khoá (không lọt hạn mức internal-render)", async () => {
    vi.stubEnv("INTERNAL_API_KEY", randomBytes(32).toString("hex"));
    cookieStore.set("access_token", "tok");
    fetchMock.mockResolvedValue(jsonResponse(200, { data: USERS.CUSTOMER }));
    vi.resetModules();
    const { getCurrentUser } = await import("@/lib/auth");

    await getCurrentUser();
    const sent = new Headers(fetchMock.mock.calls[0][1]?.headers);
    expect(sent.has(INTERNAL_KEY_HEADER)).toBe(false);
    expect(sent.has(CLIENT_IP_HEADER)).toBe(false);
  });

  it("CAO-1: không có INTERNAL_API_KEY → không gửi khoá, không gửi IP", async () => {
    vi.stubEnv("INTERNAL_API_KEY", "");
    cookieStore.set("access_token", "tok");
    headerStore.set("x-forwarded-for", "203.0.113.7");
    fetchMock.mockResolvedValue(jsonResponse(200, { data: USERS.CUSTOMER }));
    vi.resetModules();
    const { getCurrentUser } = await import("@/lib/auth");

    await getCurrentUser();
    const sent = new Headers(fetchMock.mock.calls[0][1]?.headers);
    expect(sent.has(INTERNAL_KEY_HEADER)).toBe(false);
    expect(sent.has(CLIENT_IP_HEADER)).toBe(false);
  });

  it("API trả 429 → ném ApiError mã TOO_MANY_REQUESTS", async () => {
    cookieStore.set("access_token", "tok");
    fetchMock.mockResolvedValue(jsonResponse(429, TOO_MANY));
    vi.resetModules();
    const { getCurrentUser } = await import("@/lib/auth");
    const error = await getCurrentUser().catch((e: unknown) => e);
    // vi.resetModules() nạp lại lib/api nên so tên lớp thay cho instanceof
    expect(error).toMatchObject({ name: "ApiError", status: 429, code: "TOO_MANY_REQUESTS" });
  });

  it("dữ liệu /me sai dạng (có passwordHash nhưng thiếu role) → ném lỗi, không tin", async () => {
    cookieStore.set("access_token", "tok");
    fetchMock.mockResolvedValue(
      jsonResponse(200, {
        data: { id: 1, name: "A", email: "a@b.cd", phone: null, passwordHash: "x" },
      }),
    );
    vi.resetModules();
    const { getCurrentUser } = await import("@/lib/auth");
    await expect(getCurrentUser()).rejects.toThrow();
  });
});

describe("getAreaAccess – layout khu vực cần đăng nhập", () => {
  it.each([
    ["TC-218: cookie bị sửa / giả mạo", "forged"],
    ["TC-219: tài khoản đã bị xoá", "token-of-deleted-user"],
  ])(
    "%s → API 401 → /login?next=<trang đang mở>, không có ?expired (Q-QA-10)",
    async (_, token) => {
      cookieStore.set("access_token", token);
      headerStore.set(PATH_HEADER, "/account?tab=1");
      fetchMock.mockResolvedValue(jsonResponse(401, SESSION_EXPIRED));
      const { getAreaAccess } = await loadServer();

      const result = await catchRedirect(() => getAreaAccess("/account"));
      expect(result).toEqual({ redirect: "/login?next=%2Faccount%3Ftab%3D1" });
    },
  );

  it("không có header đường dẫn → dùng đường dẫn khu vực làm next", async () => {
    const { getAreaAccess } = await loadServer();
    const result = await catchRedirect(() => getAreaAccess("/staff"));
    expect(result).toEqual({ redirect: "/login?next=%2Fstaff" });
  });

  it.each([
    ["CUSTOMER", "/staff", false],
    ["CUSTOMER", "/admin", false],
    ["CUSTOMER", "/account", true],
    ["STAFF", "/staff", true],
    ["STAFF", "/admin", false],
    ["STAFF", "/booking", false],
    ["ADMIN", "/admin", true],
    ["ADMIN", "/staff", true],
    ["ADMIN", "/booking", false],
  ] as const)("TC-221 / TC-222: %s vào %s → được vào = %s", async (role, area, allowed) => {
    cookieStore.set("access_token", "tok");
    fetchMock.mockResolvedValue(jsonResponse(200, { data: USERS[role] }));
    const { getAreaAccess } = await loadServer();

    const result = await catchRedirect(() => getAreaAccess(area));
    const status = allowed ? "allowed" : "forbidden";
    expect(result).toEqual({ value: { status, user: USERS[role] } });
    // Chỉ hỏi /me đúng 1 lần; không gọi API dữ liệu của khu vực
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("API trả 429 → trạng thái busy (layout hiện thông báo bận), không chuyển /login", async () => {
    cookieStore.set("access_token", "tok");
    fetchMock.mockResolvedValue(jsonResponse(429, TOO_MANY));
    const { getAreaAccess } = await loadServer();

    const result = await catchRedirect(() => getAreaAccess("/account"));
    expect(result).toMatchObject({
      value: { status: "busy", error: { code: "TOO_MANY_REQUESTS" } },
    });
  });

  it("TC-228: API lỗi 500 → vẫn ném lỗi cho error.tsx", async () => {
    cookieStore.set("access_token", "tok");
    fetchMock.mockResolvedValue(
      jsonResponse(500, { error: { code: "INTERNAL_ERROR", message: "x" } }),
    );
    const { getAreaAccess } = await loadServer();
    await expect(getAreaAccess("/account")).rejects.toThrow();
  });
});

describe("requireArea – gọi đầu tiên trong page khu vực (TB-2)", () => {
  it("đúng vai trò → trả người dùng", async () => {
    cookieStore.set("access_token", "tok");
    fetchMock.mockResolvedValue(jsonResponse(200, { data: USERS.STAFF }));
    const { requireArea } = await loadServer();
    expect(await requireArea("/staff/tasks")).toEqual(USERS.STAFF);
  });

  it("chưa đăng nhập → /login?next=<trang đang mở>", async () => {
    headerStore.set(PATH_HEADER, "/booking/new?courtId=1");
    const { requireArea } = await loadServer();
    const result = await catchRedirect(() => requireArea("/booking/new"));
    expect(result).toEqual({ redirect: "/login?next=%2Fbooking%2Fnew%3FcourtId%3D1" });
  });

  it.each([
    ["CUSTOMER", "/admin"],
    ["STAFF", "/account/bookings"],
    ["ADMIN", "/booking/new"],
  ] as const)("%s mở page %s → notFound(), page dừng render", async (role, area) => {
    cookieStore.set("access_token", "tok");
    fetchMock.mockResolvedValue(jsonResponse(200, { data: USERS[role] }));
    const { requireArea } = await loadServer();
    await expect(requireArea(area)).rejects.toBeInstanceOf(NotFoundSignal);
  });

  it("API bận (429) → ném ApiError, page dừng render", async () => {
    cookieStore.set("access_token", "tok");
    fetchMock.mockResolvedValue(jsonResponse(429, TOO_MANY));
    const { requireArea } = await loadServer();
    await expect(requireArea("/account")).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
  });
});

describe("Trang /login, /register khi đã đăng nhập (TC-205, TC-213, AC-01.5, AC-02.8)", () => {
  async function openPage(page: "login" | "register") {
    vi.resetModules();
    const mod =
      page === "login" ? await import("@/app/login/page") : await import("@/app/register/page");
    return catchRedirect(() =>
      mod.default({
        params: Promise.resolve({}),
        searchParams: Promise.resolve({ next: "/admin" }),
      }),
    );
  }

  it.each([
    ["CUSTOMER", "/"],
    ["STAFF", "/staff"],
    ["ADMIN", "/admin"],
  ] as const)("%s mở /register và /login → chuyển %s, không hiện form", async (role, target) => {
    cookieStore.set("access_token", "tok");
    fetchMock.mockImplementation(async () => jsonResponse(200, { data: USERS[role] }));

    expect(await openPage("register")).toEqual({ redirect: target });
    expect(await openPage("login")).toEqual({ redirect: target });
  });

  it("chưa đăng nhập → hiện form, không chuyển trang", async () => {
    const register = await openPage("register");
    const login = await openPage("login");
    expect("value" in register && register.value).toBeTruthy();
    expect("value" in login && login.value).toBeTruthy();
  });

  it("TC-228: API không chạy → vẫn hiện form /login (lỗi báo khi bấm đăng nhập)", async () => {
    cookieStore.set("access_token", "tok");
    fetchMock.mockRejectedValue(new TypeError("fetch failed"));
    const login = await openPage("login");
    expect("value" in login && login.value).toBeTruthy();
  });
});
