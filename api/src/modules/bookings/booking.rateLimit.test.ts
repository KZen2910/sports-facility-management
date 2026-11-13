import type { Request } from "express";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Role } from "../../generated/prisma/enums";
import type * as BookingRateLimitModule from "./booking.rateLimit";
import { BOOKING_LIMIT, BOOKING_USER_LIMIT, bookingRateKey } from "./booking.rateLimit";

// Cấu hình rate limit đặt sân (booking TC-051, design 2.3). Test 429 qua route thật nằm ở
// booking.create.int.test.ts (TC-050).

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

const loadWithEnv = async (nodeEnv: string): Promise<typeof BookingRateLimitModule> => {
  vi.resetModules();
  vi.stubEnv("NODE_ENV", nodeEnv);
  return vi.importActual<typeof BookingRateLimitModule>("./booking.rateLimit");
};

describe("BOOKING_LIMIT", () => {
  it("test: 1000 / 15 phút; câu 429 tiếng Việt", () => {
    expect(BOOKING_LIMIT.limit).toBe(1000);
    expect(BOOKING_LIMIT.windowMs).toBe(15 * 60_000);
    expect(BOOKING_LIMIT.message).toBe("Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút");
  });

  it("ngoài test (development, production): 20 / 15 phút", async () => {
    const mod = await loadWithEnv("development");
    expect(mod.BOOKING_LIMIT.limit).toBe(20);
    expect(BOOKING_USER_LIMIT).toBe(20);
  });
});

describe("bookingRateKey", () => {
  it("theo tài khoản: user:<id>", () => {
    const req = { user: { id: 42, role: Role.CUSTOMER }, ip: "203.0.113.1", headers: {} };
    expect(bookingRateKey(req as unknown as Request)).toBe("user:42");
  });

  it("không có req.user → về theo IP (không trùng được khoá user:)", () => {
    const req = { ip: "203.0.113.1", headers: {} };
    expect(bookingRateKey(req as unknown as Request)).toBe("203.0.113.1");
  });
});
