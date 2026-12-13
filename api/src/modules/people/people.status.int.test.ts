import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { hub } from "../../lib/realtime/hub";
import { createCustomer } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { cleanupVenueData } from "../../../test/venueFixtures";
import { setAccountStatus, setAccountStatusAtomic } from "./people.status";
import { setCustomerStatus } from "./people.customer.service";

// L-1: hub.closeUserSessions chỉ gọi SAU khi transaction ngừng tài khoản commit; rollback thì không gọi.
// Cần MySQL test.

const spy = vi.spyOn(hub, "closeUserSessions");

beforeAll(async () => {
  await ensureTestDatabase();
});
afterEach(() => spy.mockClear());
afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

describe("setAccountStatus (trong transaction) không đóng SSE", () => {
  it("rollback sau khi ngừng → hub không được gọi, tài khoản vẫn hoạt động", async () => {
    const { user } = await createCustomer();
    await expect(
      prisma.$transaction(async (tx) => {
        expect(await setAccountStatus(tx, user.id, Role.CUSTOMER, false)).toBe(true);
        throw new Error("rollback");
      }),
    ).rejects.toThrow("rollback");
    expect(spy).not.toHaveBeenCalled();
    expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).isActive).toBe(true);
  });
});

describe("setAccountStatusAtomic", () => {
  it("ngừng thành công → gọi hub đúng 1 lần (sau commit nên DB đã is_active = false)", async () => {
    const { user } = await createCustomer();
    expect(await setAccountStatusAtomic(user.id, Role.CUSTOMER, false)).toBe(true);
    expect(spy).toHaveBeenCalledExactlyOnceWith(user.id);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).isActive).toBe(false);
  });

  it("không đổi dòng nào (đã ngừng) hoặc mở lại → không gọi hub", async () => {
    const { user } = await createCustomer();
    await setAccountStatusAtomic(user.id, Role.CUSTOMER, false);
    spy.mockClear();
    expect(await setAccountStatusAtomic(user.id, Role.CUSTOMER, false)).toBe(false);
    expect(await setAccountStatusAtomic(user.id, Role.CUSTOMER, true)).toBe(true);
    expect(spy).not.toHaveBeenCalled();
  });
});

describe("setCustomerStatus", () => {
  it("ngừng kèm huỷ đơn thành công → gọi hub 1 lần sau commit", async () => {
    const { user } = await createCustomer();
    await setCustomerStatus(
      user.id,
      { isActive: false, cancelUpcoming: true, reason: "test" },
      user.id,
    );
    expect(spy).toHaveBeenCalledExactlyOnceWith(user.id);
  });

  it("ngừng kèm huỷ đơn nhưng tài khoản đã ngừng (rollback, 409) → không gọi hub", async () => {
    const { user } = await createCustomer();
    await prisma.user.update({ where: { id: user.id }, data: { isActive: false } });
    await expect(
      setCustomerStatus(user.id, { isActive: false, cancelUpcoming: true, reason: "x" }, user.id),
    ).rejects.toMatchObject({ code: "ACCOUNT_STATUS_CHANGED" });
    expect(spy).not.toHaveBeenCalled();
  });
});
