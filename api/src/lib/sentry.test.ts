import type { Breadcrumb, ErrorEvent, NodeOptions } from "@sentry/node";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DISABLED_INTEGRATIONS,
  SENTRY_DATA_COLLECTION,
  buildSentryOptions,
  initSentry,
  scrubEvent,
  stripUrlQuery,
} from "./sentry";
import { reportError, setErrorReporter } from "./errorReporter";

// Bước 14: Sentry chỉ bật khi có SENTRY_DSN; không gửi cookie, header xác thực, body, query, IP.

const DSN = "https://publickey@o0.ingest.sentry.io/1";
const config = { dsn: DSN, environment: "production", release: "abc123" };

afterEach(() => {
  vi.restoreAllMocks();
});

describe("initSentry", () => {
  it("không có DSN → không khởi tạo (máy dev, CI không cần secret)", () => {
    const init = vi.fn();
    expect(initSentry({ ...config, dsn: undefined }, init)).toBe(false);
    expect(init).not.toHaveBeenCalled();
  });

  it("có DSN → khởi tạo một lần với environment / release từ env, không thu dữ liệu cá nhân", () => {
    const init = vi.fn<(options: NodeOptions) => unknown>();
    expect(initSentry(config, init)).toBe(true);
    expect(init).toHaveBeenCalledTimes(1);
    const options = init.mock.calls[0]?.[0];
    expect(options).toMatchObject({
      dsn: DSN,
      environment: "production",
      release: "abc123",
      includeLocalVariables: false,
      dataCollection: SENTRY_DATA_COLLECTION,
    });
    expect(options?.tracesSampleRate).toBeUndefined();
  });

  it("dataCollection tắt user, cookie, body, query, biến cục bộ, dữ liệu truy vấn DB", () => {
    expect(SENTRY_DATA_COLLECTION).toMatchObject({
      userInfo: false,
      cookies: false,
      httpBodies: [],
      urlQueryParams: false,
      stackFrameVariables: false,
      databaseQueryData: false,
    });
    expect(SENTRY_DATA_COLLECTION.httpHeaders.response).toBe(false);
    expect(SENTRY_DATA_COLLECTION.httpHeaders.request.deny).toEqual(
      expect.arrayContaining(["cookie", "authorization", "x-internal-key"]),
    );
  });

  it("bỏ tích hợp Express (tự bắt 4xx), Pino, Console, LocalVariables", () => {
    const options = buildSentryOptions(config);
    const defaults = [
      "Http",
      "Express",
      "Console",
      "OnUncaughtException",
      "LocalVariablesAsync",
    ].map((name) => ({ name, setupOnce: () => undefined }));
    const integrations = options.integrations;
    expect(typeof integrations).toBe("function");
    if (typeof integrations !== "function") return;
    const kept = integrations(defaults).map((i) => i.name);
    expect(kept).toEqual(["Http", "OnUncaughtException"]);
    for (const name of ["Express", "Pino", "Console", "LocalVariables"]) {
      expect(DISABLED_INTEGRATIONS.has(name)).toBe(true);
    }
  });
});

describe("scrubEvent / beforeSend", () => {
  const sensitiveEvent = (): ErrorEvent =>
    ({
      type: undefined,
      transaction: "GET /api/admin/bookings?q=0912345678",
      request: {
        url: "https://api.example/api/admin/customers?q=khach@test.local#x",
        query_string: "q=khach@test.local",
        cookies: { access_token: "eyJtoken" },
        data: { password: "SieuBiMat#2026" },
        headers: {
          Cookie: "access_token=eyJtoken",
          authorization: "Bearer eyJtoken",
          "X-Internal-Key": "khoa-bi-mat",
          "user-agent": "Mozilla",
        },
      },
      user: { id: "7", ip_address: "203.0.113.9", email: "khach@test.local" },
      breadcrumbs: [{ category: "http", data: { url: "https://x.test/a?email=khach@test.local" } }],
    }) as ErrorEvent;

  it("xoá cookie, body, query, header nhạy cảm, IP, email; URL / transaction / breadcrumb bỏ query", () => {
    const options = buildSentryOptions(config);
    const event = options.beforeSend?.(sensitiveEvent(), {}) as ErrorEvent;
    const raw = JSON.stringify(event);
    for (const secret of [
      "eyJtoken",
      "SieuBiMat",
      "khoa-bi-mat",
      "203.0.113.9",
      "khach@test.local",
      "0912345678",
    ]) {
      expect(raw).not.toContain(secret);
    }
    expect(event.request?.url).toBe("https://api.example/api/admin/customers");
    expect(event.request?.query_string).toBeUndefined();
    expect(event.request?.headers).toEqual({ "user-agent": "Mozilla" });
    expect(event.transaction).toBe("GET /api/admin/bookings");
    expect(event.user).toEqual({ id: "7" });
    expect(event.breadcrumbs?.[0]?.data?.["url"]).toBe("https://x.test/a");
  });

  it("che public_id phiên trong request.url và transaction (T-1)", () => {
    const options = buildSentryOptions(config);
    const event = options.beforeSend?.(
      {
        transaction: "DELETE /api/me/sessions/SecretPublicId123",
        request: { url: "https://api.example/api/me/sessions/SecretPublicId123?x=1" },
      } as ErrorEvent,
      {},
    ) as ErrorEvent;
    expect(event.request?.url).toBe("https://api.example/api/me/sessions/:id");
    expect(event.transaction).toBe("DELETE /api/me/sessions/:id");
  });

  it("event không có request / user vẫn chạy", () => {
    const event = { message: "x" } as ErrorEvent;
    expect(scrubEvent(event)).toEqual({ message: "x" });
  });

  it("beforeBreadcrumb bỏ query của URL", () => {
    const options = buildSentryOptions(config);
    const crumb: Breadcrumb = {
      category: "http",
      data: { url: "/api/venues?q=abc#top", method: "GET" },
    };
    const out = options.beforeBreadcrumb?.(crumb, {});
    expect(out?.data).toEqual({ url: "/api/venues", method: "GET" });
  });

  it("stripUrlQuery bỏ query và fragment", () => {
    expect(stripUrlQuery("/a/b?x=1#y")).toBe("/a/b");
    expect(stripUrlQuery("/a#y?x")).toBe("/a");
    expect(stripUrlQuery("/a")).toBe("/a");
  });
});

describe("initSentry + reportError (lib/errorReporter)", () => {
  afterEach(() => {
    setErrorReporter(undefined);
  });

  it("chưa khởi tạo (test, CI) → reportError không làm gì", () => {
    expect(() => reportError(new Error("x"))).not.toThrow();
  });

  it("đã khởi tạo → reportError gửi lỗi qua captureException; lỗi khi gửi không ném ra ngoài", () => {
    const capture = vi.fn();
    initSentry(config, vi.fn(), capture);
    const err = new Error("boom");
    reportError(err);
    expect(capture).toHaveBeenCalledWith(err);

    capture.mockImplementation(() => {
      throw new Error("mạng hỏng");
    });
    expect(() => reportError(err)).not.toThrow();
  });

  it("không DSN → không đăng ký reporter", () => {
    const capture = vi.fn();
    initSentry({ ...config, dsn: undefined }, vi.fn(), capture);
    reportError(new Error("x"));
    expect(capture).not.toHaveBeenCalled();
  });
});
