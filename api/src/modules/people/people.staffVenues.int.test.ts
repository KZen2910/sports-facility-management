import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase } from "../../../test/db";
import {
  MINUTE,
  MISSING_ID,
  N0,
  type PeopleWorld,
  SL,
  SV,
  accountOf,
  assign,
  detailsOf,
  loginAs,
  mkB,
  peopleWorld,
  person,
  plus,
} from "../../../test/peopleFixtures";
import { getSchedule, getStaffVenues, postCheckIn } from "../../../test/staffFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";

// people PUT /api/admin/staff/:id/venues (test-cases mục 3): TC-020..TC-024.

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

const venuesOf = async (userId: number) =>
  (await prisma.staffVenue.findMany({ where: { userId }, orderBy: { venueId: "asc" } })).map(
    (r) => r.venueId,
  );

const freshStaff = async (venueIds: number[], isActive = true) => {
  const p = await person(Role.STAFF, `NV gán ${Math.random()}`, { isActive });
  if (venueIds.length) await assign(p.user.id, venueIds);
  return p;
};

describe("people TC-020, TC-021: thêm / gỡ có hiệu lực ngay, không đăng xuất", () => {
  it("people TC-020: A → B; cookie cũ vẫn dùng được, chỉ thấy B; check-in A 404, B 200", async () => {
    const nv = await freshStaff([w.A.id]);
    const cookie = await loginAs(nv.user.email);
    const tvBefore = (await accountOf(nv.user.id)).tokenVersion;
    const res = await SV(w.QL.cookie, nv.user.id, { venueIds: [w.B.id] });
    expect(res.status).toBe(200);
    expect(res.get("Cache-Control")).toBe("no-store");
    expect(res.body.data.venues).toEqual([{ id: w.B.id, name: w.B.name, isActive: true }]);
    expect(await venuesOf(nv.user.id)).toEqual([w.B.id]);
    expect((await accountOf(nv.user.id)).tokenVersion).toBe(tvBefore);
    const sv = await getStaffVenues(cookie);
    expect(sv.status).toBe(200);
    expect(sv.body.data.map((v: { id: number }) => v.id)).toEqual([w.B.id]);
    expect((await getSchedule(cookie, w.A.slug)).status).toBe(404);
    const dA = await mkB({
      userId: w.KA.user.id,
      courtId: w.A1.id,
      startAt: plus(N0, 10 * MINUTE),
    });
    const dB = await mkB({
      userId: w.KA.user.id,
      courtId: w.B1.id,
      startAt: plus(N0, 10 * MINUTE),
    });
    const kA = await postCheckIn(cookie, dA.id);
    expect(kA.status).toBe(404);
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: dA.id } })).status).toBe(
      "CONFIRMED",
    );
    expect((await postCheckIn(cookie, dB.id)).status).toBe(200);
  });

  it("people TC-021: gỡ hết → venues [], vẫn đăng nhập, /api/staff/venues rỗng", async () => {
    const nv = await freshStaff([w.A.id]);
    const res = await SV(w.QL.cookie, nv.user.id, { venueIds: [] });
    expect(res.status).toBe(200);
    expect(res.body.data.venues).toEqual([]);
    const cookie = await loginAs(nv.user.email);
    const sv = await getStaffVenues(cookie);
    expect(sv.status).toBe(200);
    expect(sv.body.data).toEqual([]);
    const list = await SL(w.QL.cookie, { q: nv.user.name });
    expect(list.body.data[0].venues).toEqual([]);
  });
});

describe("people TC-022: cụm ngừng giữ / gỡ được, không thêm được", () => {
  it("(a)..(f)", async () => {
    const nv3 = await freshStaff([w.A.id, w.X.id], false);
    expect((await SV(w.QL.cookie, nv3.user.id, { venueIds: [w.A.id, w.X.id] })).status).toBe(200); // a
    expect(await venuesOf(nv3.user.id)).toEqual([w.A.id, w.X.id].sort((a, b) => a - b));
    expect((await SV(w.QL.cookie, nv3.user.id, { venueIds: [w.A.id] })).status).toBe(200); // b
    expect(await venuesOf(nv3.user.id)).toEqual([w.A.id]);

    const nv1 = await freshStaff([w.A.id]);
    const c = await SV(w.QL.cookie, nv1.user.id, { venueIds: [w.A.id, w.X.id] });
    expect(c.status).toBe(422);
    expect(c.body.error).toEqual({
      code: "VENUE_INACTIVE",
      message: "Cụm sân đã ngừng hoạt động, không gán thêm được",
    });
    expect(await venuesOf(nv1.user.id)).toEqual([w.A.id]);
    const d = await SV(w.QL.cookie, nv1.user.id, { venueIds: [w.A.id, MISSING_ID] });
    expect(d.status).toBe(404);
    expect(d.body.error).toEqual({ code: "VENUE_NOT_FOUND", message: "Không tìm thấy cụm sân" });
    expect((await SV(w.QL.cookie, nv1.user.id, { venueIds: [w.X.id, MISSING_ID] })).status).toBe(
      404,
    );
    expect(await venuesOf(nv1.user.id)).toEqual([w.A.id]);
    expect((await SV(w.QL.cookie, nv1.user.id, { venueIds: [w.A.id] })).status).toBe(200); // f
  });
});

describe("people TC-023, TC-024: đối tượng sai, body sai", () => {
  it("people TC-023: khách / Quản lý / không tồn tại → 404 cùng body; NV ngừng → 200", async () => {
    const targets = [w.KA.user.id, w.QL.user.id, w.QL2.user.id];
    const before = await Promise.all(targets.map(accountOf));
    for (const id of [...targets, MISSING_ID]) {
      const res = await SV(w.QL.cookie, id, { venueIds: [w.A.id] });
      expect(res.status).toBe(404);
      expect(res.body).toEqual({
        error: { code: "STAFF_NOT_FOUND", message: "Không tìm thấy nhân viên" },
      });
    }
    expect(await Promise.all(targets.map(accountOf))).toEqual(before);
    const nv3 = await freshStaff([], false);
    const ok = await SV(w.QL.cookie, nv3.user.id, { venueIds: [w.B.id] });
    expect(ok.status).toBe(200);
    expect(ok.body.data.isActive).toBe(false);
  });

  it("people TC-024: body / :id sai → 400, không đổi gì", async () => {
    const nv = await freshStaff([w.A.id]);
    const bodies: Array<[unknown, string]> = [
      [{}, "venueIds"],
      [{ venueIds: "1" }, "venueIds"],
      [{ venueIds: [w.A.id, w.A.id] }, "venueIds"],
      [{ venueIds: Array.from({ length: 51 }, (_, i) => i + 1) }, "venueIds"],
      [{ venueIds: [], userId: 1 }, ""],
      [{ venueIds: [], isActive: true }, ""],
      [[], ""],
    ];
    for (const [b, field] of bodies) {
      const res = await SV(w.QL.cookie, nv.user.id, b);
      expect(res.status).toBe(400);
      expect(detailsOf(res).map((d) => d.field)).toContain(field);
    }
    for (const id of ["abc", "0", "1.5", "2147483648"]) {
      const res = await SV(w.QL.cookie, id, { venueIds: [] });
      expect(res.status).toBe(400);
      expect(detailsOf(res)[0]?.field).toBe("id");
    }
    expect(await venuesOf(nv.user.id)).toEqual([w.A.id]);
  });
});
