import type { ErrorEvent } from "@sentry/nextjs";
import { describe, expect, it, vi } from "vitest";
import { shouldReportClientError } from "./report-error";
import { initSentry, readSentryDsn, scrubBreadcrumb, scrubEvent, sentryOptions } from "./sentry";

const DSN = "https://abc123@o1.ingest.sentry.io/42";

describe("initSentry", () => {
  it.each([undefined, "", "   ", "khong-phai-url", "ftp://x.vn/1"])(
    "DSN %j → không tải SDK, không init",
    async (dsn) => {
      const load = vi.fn();
      await expect(initSentry(dsn, "production", load)).resolves.toBe(false);
      expect(load).not.toHaveBeenCalled();
    },
  );

  it("có DSN → tải SDK và init không thu thập PII (dataCollection tắt), không tracing, không replay", async () => {
    const init = vi.fn();
    await expect(initSentry(` ${DSN} `, "production", async () => ({ init }))).resolves.toBe(true);
    expect(init).toHaveBeenCalledTimes(1);
    const options = init.mock.calls[0][0] as ReturnType<typeof sentryOptions>;
    expect(options.dsn).toBe(DSN);
    expect(options.dataCollection).toMatchObject({
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
    });
    expect(options.tracesSampleRate).toBe(0);
    expect(options.replaysSessionSampleRate).toBe(0);
    expect(options.replaysOnErrorSampleRate).toBe(0);
    const names = options
      .integrations([{ name: "Replay" }, { name: "Breadcrumbs" }, { name: "ReplayCanvas" }])
      .map((i) => i.name);
    expect(names).toEqual(["Breadcrumbs"]);
  });
});

describe("readSentryDsn", () => {
  it("chỉ nhận URL http(s)", () => {
    expect(readSentryDsn(DSN)).toBe(DSN);
    expect(readSentryDsn("javascript:alert(1)")).toBeNull();
  });
});

describe("scrubEvent", () => {
  it("xoá cookie, query, header nhạy cảm, IP; bỏ query trong URL, transaction, breadcrumb", () => {
    const event: ErrorEvent = {
      type: undefined,
      transaction: "/admin/bookings?q=Nguyen Van An",
      request: {
        url: "https://datsan.vn/admin/bookings?q=0901234567&bookingId=12#top",
        query_string: "q=0901234567",
        cookies: { access_token: "jwt" },
        data: { password: "x" },
        headers: {
          Cookie: "access_token=jwt",
          "x-internal-key": "secret",
          Referer: "https://datsan.vn/login?next=/admin",
          "user-agent": "Mozilla",
        },
      },
      user: { id: "7", ip_address: "1.2.3.4", email: "an@example.com" },
      breadcrumbs: [
        { category: "navigation", data: { from: "/login?next=/account", to: "/account" } },
        {
          category: "fetch",
          data: { url: "/api/admin/bookings?q=an%40example.com", method: "GET" },
        },
        { category: "console", message: "hello" },
      ],
    };
    const out = scrubEvent(event);
    expect(out.request).toEqual({
      url: "https://datsan.vn/admin/bookings",
      headers: { "user-agent": "Mozilla" },
    });
    expect(out.user).toEqual({ id: "7" });
    expect(out.transaction).toBe("/admin/bookings");
    expect(out.breadcrumbs?.[0].data).toEqual({ from: "/login", to: "/account" });
    expect(out.breadcrumbs?.[1].data).toEqual({ url: "/api/admin/bookings", method: "GET" });
    expect(out.breadcrumbs?.[2]).toEqual({ category: "console", message: "hello" });
    expect(JSON.stringify(out)).not.toMatch(/0901234567|an@example|1\.2\.3\.4|jwt|secret/);
  });

  it("breadcrumb không có data giữ nguyên", () => {
    const crumb = { category: "ui.click", message: "button" };
    expect(scrubBreadcrumb(crumb)).toBe(crumb);
  });
});

describe("shouldReportClientError", () => {
  it("không DSN → không gửi", () => {
    expect(shouldReportClientError(new Error("x"), undefined)).toBe(false);
  });
  it("lỗi server (có digest) đã gửi bởi onRequestError → không gửi lại", () => {
    expect(shouldReportClientError(Object.assign(new Error("x"), { digest: "123" }), DSN)).toBe(
      false,
    );
  });
  it("lỗi trình duyệt có DSN → gửi", () => {
    expect(shouldReportClientError(new Error("x"), DSN)).toBe(true);
  });
});
