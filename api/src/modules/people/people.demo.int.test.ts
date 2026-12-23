import cookieParser from "cookie-parser";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Prisma } from "../../generated/prisma/client";
import { Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { errorHandler } from "../../middlewares/errorHandler";
import { ensureTestDatabase } from "../../../test/db";
import {
  CD,
  CL,
  CS,
  N0,
  type PeopleWorld,
  SC,
  SL,
  SP,
  SS,
  SV,
  accountOf,
  deactivateBody,
  mkB,
  peopleWorld,
  person,
  testEmail,
  vn,
} from "../../../test/peopleFixtures";
import { cleanupVenueData, cookieFor } from "../../../test/venueFixtures";
import { createPeopleWriteLimiter } from "./people.rateLimit";
import { createPeopleRouters } from "./people.routes";

// people demo (test-cases mục 12): TC-085..TC-089. DEMO_READONLY_EMAILS và danh sách seed được thay
// bằng email ngẫu nhiên của lần chạy (vi.mock); danh sách seed giả gồm NV2 và KB.
const { DEMO_ADMIN, SEED_NV2, SEED_KB, queries } = vi.hoisted(() => {
  const r = () => Math.random().toString(36).slice(2, 10);
  return {
    DEMO_ADMIN: `test-demo-admin-${r()}@test.local`,
    SEED_NV2: `test-seed-nv2-${r()}@test.local`,
    SEED_KB: `test-seed-kb-${r()}@test.local`,
    queries: [] as string[],
  };
});
vi.mock("../../config/env", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../config/env")>();
  return { ...original, env: { ...original.env, DEMO_READONLY_EMAILS: [DEMO_ADMIN] } };
});
vi.mock("../../lib/seedAccounts", () => ({ SEED_ACCOUNT_EMAILS: [SEED_NV2, SEED_KB] }));
// Thông báo (email, trong web) chạy nền và đọc / ghi DB; tắt để không lọt vào khoảng ghi log SQL
vi.mock("../notifications/notify", () => ({
  notify: () => undefined,
  notifyAfter: () => undefined,
}));

vi.mock("../../lib/prisma", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../lib/prisma")>();
  const { PrismaClient } = await vi.importActual<typeof import("../../generated/prisma/client")>(
    "../../generated/prisma/client",
  );
  const client = new PrismaClient({
    adapter: original.createAdapter(),
    log: [{ emit: "event", level: "query" }],
  });
  client.$on("query", (e: Prisma.QueryEvent) => {
    queries.push(e.query);
  });
  await original.prisma.$disconnect();
  return { ...original, prisma: client };
});

const DEMO = {
  error: {
    code: "DEMO_ACCOUNT_READONLY",
    message: "Tài khoản demo không được thực hiện thao tác này",
  },
};

let w: PeopleWorld;
let qld: string;
let nv2: { id: number; email: string };
let kb: { id: number; email: string };

const withEmail = async (id: number, email: string) =>
  prisma.user.update({ where: { id }, data: { email } });

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await peopleWorld();
  const demo = await person(Role.ADMIN, "Quản lý Demo");
  qld = await cookieFor(await withEmail(demo.user.id, DEMO_ADMIN));
  nv2 = await withEmail(w.NV2.user.id, SEED_NV2);
  kb = await withEmail(w.KB.user.id, SEED_KB);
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

describe("people TC-085, TC-086: demo chặn mọi thao tác ghi, trước limiter và validate", () => {
  it("people TC-085: SC, SV, SP, SS, CS – cả tài khoản seed → 403, không đổi gì", async () => {
    await mkB({ userId: kb.id, courtId: w.A1.id, startAt: vn("2026-11-28", "08:00") });
    const ids = [w.NV1.user.id, nv2.id, w.KA.user.id, kb.id];
    const before = await Promise.all(ids.map(accountOf));
    const users = await prisma.user.count();
    const sends = [
      SC(qld, { name: "Trần Bình", email: testEmail("demo") }),
      SV(qld, w.NV1.user.id, { venueIds: [w.B.id] }),
      SV(qld, nv2.id, { venueIds: [] }),
      SP(qld, w.NV1.user.id),
      SP(qld, nv2.id),
      SS(qld, w.NV1.user.id, { isActive: false }),
      SS(qld, nv2.id, { isActive: false }),
      CS(qld, w.KA.user.id, { isActive: false }),
      CS(qld, kb.id, deactivateBody()),
    ];
    for (const res of await Promise.all(sends)) {
      expect(res.status).toBe(403);
      expect(res.body).toEqual(DEMO);
      expect(res.get("Cache-Control")).toBe("no-store");
    }
    expect(await Promise.all(ids.map(accountOf))).toEqual(before);
    expect(await prisma.user.count()).toBe(users);
    expect(await prisma.booking.count({ where: { userId: kb.id, status: "CANCELLED" } })).toBe(0);
  });

  it("people TC-086: body sai / email đã có / id sai / 40 lần liên tiếp → vẫn 403 (không 400 / 404 / 409 / 429)", async () => {
    const sends = [
      () => SC(qld, { email: "abc" }),
      () => SC(qld, { name: "Ab", email: w.KA.user.email }),
      () => SV(qld, "abc", { venueIds: [] }),
      () => SV(qld, 2_147_483_647, { venueIds: [] }),
      () => CS(qld, w.KA.user.id, { isActive: false, role: "ADMIN" }),
    ];
    for (const s of sends) expect((await s()).body).toEqual(DEMO);
    // limiter thật của router chính (test 1000) không đổi kết luận; dựng app limiter 30 để chứng minh
    const a = express();
    a.use(express.json());
    a.use(cookieParser());
    a.use("/s", createPeopleRouters({ writeLimiter: createPeopleWriteLimiter(30) }).staff);
    a.use(errorHandler);
    for (let i = 0; i < 40; i++) {
      const res = await request(a)
        .post("/s")
        .set("Cookie", qld)
        .send({ name: "Ab", email: "a@b.cd" });
      expect(res.status).toBe(403);
    }
  });
});

describe("people TC-087, TC-088: che liên hệ và tìm", () => {
  type C = { id: number; email: string; phone: string | null; contactMasked: boolean };
  it("people TC-087: QLD thấy liên hệ người thật đã che (SL, CL, CD kể cả recentBookings); seed đủ", async () => {
    await mkB({ userId: w.KA.user.id, courtId: w.A1.id, startAt: vn("2026-11-27", "08:00") });
    const sl = (await SL(qld, { q: "Trần Bình" })).body.data as C[];
    const nv1 = sl.find((x) => x.id === w.NV1.user.id);
    expect(nv1).toMatchObject({
      email: `t***@test.local`,
      phone: "09******78",
      contactMasked: true,
    });
    const slSeed = (await SL(qld, { q: "Lê An" })).body.data.find((x: C) => x.id === nv2.id);
    expect(slSeed).toMatchObject({ email: SEED_NV2, contactMasked: false });
    const cl = (await CL(qld, { q: "Nguyễn An" })).body.data.find((x: C) => x.id === w.KA.user.id);
    expect(cl).toMatchObject({
      email: "t***@test.local",
      phone: "09******67",
      contactMasked: true,
    });
    const cd = await CD(qld, w.KA.user.id);
    expect(cd.body.data).toMatchObject({ phone: "09******67", contactMasked: true });
    const json = JSON.stringify(cd.body);
    expect(json).not.toContain("0901234567");
    expect(json).not.toContain(w.KA.user.email);
    expect(cd.body.data.recentBookings[0].customer).toEqual({
      name: "Nguyễn An",
      phone: "09******67",
      contactMasked: true,
    });
    const cdSeed = await CD(qld, kb.id);
    expect(cdSeed.body.data).toMatchObject({
      email: SEED_KB,
      phone: "0987654321",
      contactMasked: false,
    });
    const kp = (await CD(qld, w.KP.user.id)).body.data;
    expect(kp.phone).toBeNull();
    const normal = await CD(w.QL.cookie, w.KA.user.id);
    expect(normal.body.data).toMatchObject({ phone: "0901234567", contactMasked: false });
  });

  it("people TC-088: QLD tìm email / SĐT người thật không khớp, họ tên và seed khớp", async () => {
    const has = async (cookie: string, list: typeof SL, q: string, id: number) =>
      ((await list(cookie, { q })).body.data as C[]).some((x) => x.id === id);
    const nv1Local = w.NV1.user.email.split("@")[0]!;
    const kaLocal = w.KA.user.email.split("@")[0]!;
    expect(await has(qld, SL, nv1Local, w.NV1.user.id)).toBe(false);
    expect(await has(qld, SL, "0912345678", w.NV1.user.id)).toBe(false);
    expect(await has(qld, CL, kaLocal, w.KA.user.id)).toBe(false);
    expect(await has(qld, CL, "090123", w.KA.user.id)).toBe(false);
    expect(await has(qld, CL, "Nguyễn An", w.KA.user.id)).toBe(true);
    expect(await has(qld, SL, SEED_NV2.split("@")[0]!, nv2.id)).toBe(true);
    expect(await has(qld, CL, "0987654321", kb.id)).toBe(true);
    expect(await has(w.QL.cookie, CL, kaLocal, w.KA.user.id)).toBe(true);
    expect(await has(w.QL.cookie, SL, "0912345678", w.NV1.user.id)).toBe(true);
  });
});

describe("people TC-089: biến rỗng → không che, không chặn, 0 câu thêm", () => {
  it("router dựng với danh sách demo rỗng: SC 201, ít hơn đúng 1 câu so với khi guard bật", async () => {
    const appWith = (emails: string[]) => {
      const a = express();
      a.use(express.json());
      a.use(cookieParser());
      a.use("/api/admin/staff", createPeopleRouters({ demoReadonlyEmails: emails }).staff);
      a.use(errorHandler);
      return a;
    };
    const run = async (emails: string[]) => {
      queries.length = 0;
      const res = await request(appWith(emails))
        .post("/api/admin/staff")
        .set("Cookie", w.QL.cookie)
        .send({ name: "Trần Bình", email: testEmail("nodemo") });
      expect(res.status).toBe(201);
      expect(res.body.data.staff.contactMasked).toBe(false);
      return queries.length;
    };
    const without = await run([]);
    const withGuard = await run(["nguoi-khac@demo.local"]);
    expect(withGuard).toBe(without + 1);
  });
});
