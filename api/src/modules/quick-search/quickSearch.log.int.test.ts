import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Role } from "../../generated/prisma/enums";
import { captureLogs } from "../../lib/logger";
import { prisma } from "../../lib/prisma";
import { createCustomer } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { qs } from "../../../test/quickSearchFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";

// TC-160: log không chứa chuỗi tìm, SĐT, kết quả
beforeAll(async () => {
  await ensureTestDatabase();
});
afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

describe("TC-160: log tìm nhanh", () => {
  it("dạng [quick-search] role len kinds groups ms; không có q", async () => {
    const phone = "0901234567";
    const ql = await createCustomer({ role: Role.ADMIN });
    const cap = captureLogs();
    try {
      const res = await qs(ql.cookie, phone);
      expect(res.status).toBe(200);
      const line = cap.messages("info").find((m) => m.startsWith("[quick-search]"));
      expect(line).toMatch(
        /^\[quick-search\] role=ADMIN len=10 kinds=code,phone,text groups=b\d,c\d,s\d,v\d ms=\d+$/,
      );
      for (const raw of cap.lines) {
        expect(raw).not.toContain(phone);
        expect(raw).not.toContain("q=");
      }
      expect(cap.lines.length).toBeGreaterThan(0);
    } finally {
      cap.stop();
    }
  });
});
