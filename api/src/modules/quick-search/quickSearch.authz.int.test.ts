import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { createCustomer } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { qs } from "../../../test/quickSearchFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";

// TC-153: 401 / 403 / 200 và Cache-Control: no-store; 400 cũng no-store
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

describe("TC-153: quyền", () => {
  it("chưa đăng nhập 401; khách 403; nhân viên, quản lý 200; luôn no-store", async () => {
    const kh = await createCustomer();
    const nv = await createCustomer({ role: Role.STAFF });
    const ql = await createCustomer({ role: Role.ADMIN });
    const none = await qs(undefined, "an");
    expect(none.status).toBe(401);
    const forbidden = await qs(kh.cookie, "an");
    expect(forbidden.status).toBe(403);
    expect(forbidden.body.error.code).toBe("FORBIDDEN");
    for (const c of [nv.cookie, ql.cookie]) {
      const ok = await qs(c, "an");
      expect(ok.status).toBe(200);
      expect(ok.headers["cache-control"]).toBe("no-store");
      expect(ok.body.meta.serverTime).toEqual(expect.any(String));
    }
    for (const r of [none, forbidden]) expect(r.headers["cache-control"]).toBe("no-store");
  });

  it("q sai → 400 BAD_REQUEST no-store; khách vẫn 403 trước khi validate", async () => {
    const ql = await createCustomer({ role: Role.ADMIN });
    const kh = await createCustomer();
    for (const q of [undefined, "", "a", "x".repeat(101)]) {
      const r = await qs(ql.cookie, q);
      expect(r.status).toBe(400);
      expect(r.body.error.code).toBe("BAD_REQUEST");
      expect(r.headers["cache-control"]).toBe("no-store");
    }
    expect((await qs(ql.cookie, ["a", "b"])).status).toBe(400);
    expect((await qs(kh.cookie)).status).toBe(403);
  });
});
