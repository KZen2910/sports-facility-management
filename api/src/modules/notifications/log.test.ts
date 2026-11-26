import { afterEach, describe, expect, it, vi } from "vitest";
import { errorCodeOf, formatEmailLog, logAttemptFailed, logEmail, maskRecipient } from "./log";
import { logger } from "../../lib/logger";

// email TC-090 (unit): định dạng dòng log, info / warn, che địa chỉ, chỉ log mã lỗi.

afterEach(() => {
  vi.restoreAllMocks();
});

describe("email TC-090 – định dạng log", () => {
  it("sent → info", () => {
    const info = vi.spyOn(logger, "info").mockImplementation(() => undefined);
    logEmail({
      kind: "BOOKING_CONFIRMED",
      ref: "booking:123",
      to: "customer@demo.local",
      result: "sent",
      attempts: 1,
    });
    expect(info).toHaveBeenCalledWith(
      "[email] kind=BOOKING_CONFIRMED ref=booking:123 result=sent attempts=1 to=c***@demo.local",
    );
  });

  it("failed → warn, có error=", () => {
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    logEmail({
      kind: "SERIES_CANCELLED_BY_ADMIN",
      ref: "recurring:45",
      to: "customer@demo.local",
      result: "failed",
      attempts: 3,
      errorCode: "ECONNECTION",
    });
    expect(warn).toHaveBeenCalledWith(
      "[email] kind=SERIES_CANCELLED_BY_ADMIN ref=recurring:45 result=failed attempts=3 error=ECONNECTION to=c***@demo.local",
    );
  });

  it.each([
    "demo_domain",
    "recipient_limit",
    "invalid_recipient",
    "queue_full",
    "not_found",
  ] as const)("skipped reason=%s → info", (reason) => {
    expect(
      formatEmailLog({ kind: "BOOKING_CONFIRMED", ref: "booking:1", result: "skipped", reason }),
    ).toBe(`[email] kind=BOOKING_CONFIRMED ref=booking:1 result=skipped reason=${reason} to=-`);
  });

  it("mỗi lần thử lỗi: 1 dòng warn có retry_in", () => {
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    logAttemptFailed({
      kind: "BOOKING_CONFIRMED",
      ref: "booking:1",
      to: "an@test.local",
      attempt: 1,
      errorCode: "ECONNECTION",
      retryInMs: 30_000,
    });
    expect(warn).toHaveBeenCalledWith(
      "[email] kind=BOOKING_CONFIRMED ref=booking:1 attempt=1 error=ECONNECTION retry_in=30s to=a***@test.local",
    );
  });

  it("địa chỉ có CR / LF / dấu phẩy: che và bỏ ký tự lạ (không chèn dòng log)", () => {
    const masked = maskRecipient("ka@test.local\r\nBcc: evil@x.com");
    expect(masked).not.toMatch(/[\r\n ]/);
    expect(masked.startsWith("k***@")).toBe(true);
  });

  it("errorCodeOf chỉ lấy responseCode / code dạng mã, không lấy message", () => {
    expect(errorCodeOf({ responseCode: 550, message: "550 a@b.vn rejected" })).toBe("550");
    expect(errorCodeOf({ code: "ECONNECTION", message: "secret" })).toBe("ECONNECTION");
    expect(errorCodeOf({ code: "bad code with spaces" })).toBe("UNKNOWN");
    expect(errorCodeOf(new Error("pass=QA-SECRET"))).toBe("UNKNOWN");
    expect(errorCodeOf("x")).toBe("UNKNOWN");
  });
});
