import type { Request } from "express";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Role } from "../../generated/prisma/enums";
import { bookingRateKey } from "../bookings/booking.rateLimit";
import type * as PreviewRateLimitModule from "./recurring.rateLimit";
import {
  RECURRING_PREVIEW_LIMIT,
  RECURRING_PREVIEW_USER_LIMIT,
  recurringPreviewRateKey,
} from "./recurring.rateLimit";

// T-1 (review bảo mật recurring-booking): cấu hình limiter xem trước. Test 429 qua route thật nằm ở
// recurring.preview.int.test.ts.

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

const loadWithEnv = async (nodeEnv: string): Promise<typeof PreviewRateLimitModule> => {
  vi.resetModules();
  vi.stubEnv("NODE_ENV", nodeEnv);
  return vi.importActual<typeof PreviewRateLimitModule>("./recurring.rateLimit");
};

describe("RECURRING_PREVIEW_LIMIT", () => {
  it("test: 1000 / 15 phút; câu 429 tiếng Việt", () => {
    expect(RECURRING_PREVIEW_LIMIT.limit).toBe(1000);
    expect(RECURRING_PREVIEW_LIMIT.windowMs).toBe(15 * 60_000);
    expect(RECURRING_PREVIEW_LIMIT.message).toBe(
      "Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút",
    );
  });

  it("ngoài test (development): 120 / 15 phút", async () => {
    const mod = await loadWithEnv("development");
    expect(mod.RECURRING_PREVIEW_LIMIT.limit).toBe(120);
    expect(RECURRING_PREVIEW_USER_LIMIT).toBe(120);
  });
});

describe("recurringPreviewRateKey", () => {
  it("theo tài khoản, tiền tố riêng – khác khoá của bookingLimiter", () => {
    const req = { user: { id: 42, role: Role.CUSTOMER }, ip: "203.0.113.1", headers: {} };
    expect(recurringPreviewRateKey(req as unknown as Request)).toBe("recurring-preview:user:42");
    expect(bookingRateKey(req as unknown as Request)).not.toBe(
      recurringPreviewRateKey(req as unknown as Request),
    );
  });

  it("không có req.user → về theo IP", () => {
    const req = { ip: "203.0.113.1", headers: {} };
    expect(recurringPreviewRateKey(req as unknown as Request)).toBe("203.0.113.1");
  });
});
