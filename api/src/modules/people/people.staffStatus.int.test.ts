import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { BookingStatus, Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase } from "../../../test/db";
import { clearsCookie } from "../../../test/meFixtures";
import {
  LOGIN,
  ME,
  MISSING_ID,
  N0,
  type PeopleWorld,
  SL,
  SS,
  accountOf,
  assign,
  detailsOf,
  loginAs,
  mkB,
  peopleWorld,
  person,
  vn,
} from "../../../test/peopleFixtures";
import { getStaffVenues } from "../../../test/staffFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";

// people PATCH /api/admin/staff/:id/status (test-cases mục 5): TC-035..TC-039.

let w: PeopleWorld;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await peopleWorld();
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(N0);
  return () => vi.useRealTimers();
});

afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

const DISABLED = {
  code: "ACCOUNT_DISABLED",
  message: "Tài khoản đã bị ngừng hoạt động. Vui lòng liên hệ quản lý sân",
};
const CHANGED = {
  error: {
    code: "ACCOUNT_STATUS_CHANGED",
    message: "Trạng thái tài khoản đã thay đổi, vui lòng tải lại",
  },
};

describe("people TC-035, TC-036: ngừng rồi mở lại", () => {
  it("ngừng: phiên chết, đăng nhập đúng mật khẩu 403; mở lại: mật khẩu cũ dùng được, phiên cũ vẫn hỏng", async () => {
    const nv = await person(Role.STAFF, "NV ngừng mở");
    await assign(nv.user.id, [w.A.id]);
    const checked = await mkB({
      userId: w.KA.user.id,
      courtId: w.A1.id,
      startAt: vn("2026-11-20", "08:00"),
      status: BookingStatus.CHECKED_IN,
      checkedInById: nv.user.id,
    });
    const cookie = await loginAs(nv.user.email);
    const before = await accountOf(nv.user.id);

    const off = await SS(w.QL.cookie, nv.user.id, { isActive: false });
    expect(off.status).toBe(200);
    expect(off.get("Cache-Control")).toBe("no-store");
    expect(off.body.data).toMatchObject({
      id: nv.user.id,
      isActive: false,
      venues: [{ id: w.A.id, name: w.A.name, isActive: true }],
    });
    const mid = await accountOf(nv.user.id);
    expect(mid.tokenVersion).toBe(before.tokenVersion + 1);
    expect(mid.venues).toEqual([w.A.id]);
    expect(
      (await prisma.booking.findUniqueOrThrow({ where: { id: checked.id } })).checkedInById,
    ).toBe(nv.user.id);
    for (const r of [await ME(cookie), await getStaffVenues(cookie)]) {
      expect(r.status).toBe(401);
      expect(r.body.error.code).toBe("SESSION_EXPIRED");
      expect(clearsCookie(r)).toBe(true);
    }
    const login = await LOGIN(nv.user.email);
    expect(login.status).toBe(403);
    expect(login.body.error).toEqual(DISABLED);
    expect(login.get("Set-Cookie")).toBeUndefined();
    const wrong = await LOGIN(nv.user.email, "sai12345");
    expect(wrong.status).toBe(401);
    expect(wrong.body.error.code).toBe("INVALID_CREDENTIALS");

    // TC-036
    const on = await SS(w.QL.cookie, nv.user.id, { isActive: true });
    expect(on.status).toBe(200);
    expect(on.body.data.isActive).toBe(true);
    const end = await accountOf(nv.user.id);
    expect(end.tokenVersion).toBe(mid.tokenVersion);
    expect(end.passwordHash).toBe(before.passwordHash);
    expect((await ME(cookie)).status).toBe(401);
    const fresh = await loginAs(nv.user.email);
    const sv = await getStaffVenues(fresh);
    expect(sv.body.data.map((v: { id: number }) => v.id)).toEqual([w.A.id]);
  });
});

describe("people TC-037..TC-039", () => {
  it("people TC-037: ngừng tài khoản đã ngừng / mở tài khoản đang hoạt động → 409, không đổi", async () => {
    const nv3 = await person(Role.STAFF, "NV đã ngừng", { isActive: false });
    const nv1 = await person(Role.STAFF, "NV đang làm");
    const b3 = await accountOf(nv3.user.id);
    const b1 = await accountOf(nv1.user.id);
    const r1 = await SS(w.QL.cookie, nv3.user.id, { isActive: false });
    const r2 = await SS(w.QL.cookie, nv1.user.id, { isActive: true });
    for (const r of [r1, r2]) {
      expect(r.status).toBe(409);
      expect(r.body).toEqual(CHANGED);
    }
    expect(await accountOf(nv3.user.id)).toEqual(b3);
    expect(await accountOf(nv1.user.id)).toEqual(b1);
  });

  it("people TC-038: Quản lý (kể cả chính mình), khách, không tồn tại → 404 cùng body", async () => {
    const ids = [w.QL.user.id, w.QL2.user.id, w.KA.user.id];
    const before = await Promise.all(ids.map(accountOf));
    for (const id of [...ids, MISSING_ID]) {
      const res = await SS(w.QL.cookie, id, { isActive: false });
      expect(res.status).toBe(404);
      expect(res.body).toEqual({
        error: { code: "STAFF_NOT_FOUND", message: "Không tìm thấy nhân viên" },
      });
    }
    expect((await SS(w.QL.cookie, w.KN.user.id, { isActive: true })).status).toBe(404);
    expect(await Promise.all(ids.map(accountOf))).toEqual(before);
    expect((await SL(w.QL.cookie)).status).toBe(200);
    expect((await SL(w.QL2.cookie)).status).toBe(200);
  });

  it("people TC-039: body sai → 400, không đổi", async () => {
    const nv = await person(Role.STAFF, "NV body sai");
    const before = await accountOf(nv.user.id);
    const cases: Array<[unknown, string]> = [
      [{}, "isActive"],
      [{ isActive: "false" }, "isActive"],
      [{ isActive: 0 }, "isActive"],
      [{ isActive: null }, "isActive"],
      [{ isActive: false, cancelUpcoming: true }, ""],
      [{ isActive: false, reason: "Khách giữ sân" }, ""],
      [{ isActive: false, role: "ADMIN" }, ""],
      [{ isActive: false, tokenVersion: 0 }, ""],
      [[], ""],
    ];
    for (const [b, field] of cases) {
      const res = await SS(w.QL.cookie, nv.user.id, b);
      expect(res.status).toBe(400);
      expect(detailsOf(res).map((d) => d.field)).toContain(field);
    }
    expect(await accountOf(nv.user.id)).toEqual(before);
  });
});
