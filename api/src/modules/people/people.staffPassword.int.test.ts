import {
  type MockInstance,
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { TEST_PASSWORD, ensureTestDatabase } from "../../../test/db";
import { clearsCookie } from "../../../test/meFixtures";
import {
  CD,
  LOGIN,
  ME,
  MISSING_ID,
  N0,
  type PeopleWorld,
  SL,
  SP,
  SS,
  accountOf,
  loginAs,
  peopleWorld,
  person,
} from "../../../test/peopleFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";
import { captureLogs, type LogCapture } from "../../lib/logger";

// people POST /api/admin/staff/:id/reset-password (test-cases mục 4): TC-030..TC-033, TC-098,
// TC-099 (phần đặt lại).

let w: PeopleWorld;
const consoleSpies: MockInstance[] = [];
// Log pino (bước 14) – kiểm cùng đầu ra console
let logs: LogCapture;
const passwords: string[] = [];

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await peopleWorld();
  for (const m of ["log", "info", "warn", "error", "debug"] as const) {
    consoleSpies.push(vi.spyOn(console, m));
  }
  logs = captureLogs();
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(N0);
  return () => vi.useRealTimers();
});

afterAll(async () => {
  consoleSpies.forEach((s) => s.mockRestore());
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

describe("people TC-030..TC-033", () => {
  it("people TC-030: mật khẩu mới, token_version +1, 2 phiên chết, mật khẩu cũ hỏng", async () => {
    const nv = await person(Role.STAFF, "NV đặt lại");
    const m1 = await loginAs(nv.user.email);
    const m2 = await loginAs(nv.user.email);
    const before = await accountOf(nv.user.id);
    const res = await SP(w.QL.cookie, nv.user.id);
    expect(res.status).toBe(200);
    expect(res.get("Cache-Control")).toBe("no-store");
    expect(Object.keys(res.body.data).sort()).toEqual(["id", "temporaryPassword"]);
    expect(res.body.data.id).toBe(nv.user.id);
    const temp = res.body.data.temporaryPassword as string;
    passwords.push(temp);
    const after = await accountOf(nv.user.id);
    expect(after.tokenVersion).toBe(before.tokenVersion + 1);
    expect(after.passwordHash).not.toBe(before.passwordHash);
    for (const c of [m1, m2]) {
      const me = await ME(c);
      expect(me.status).toBe(401);
      expect(me.body.error.code).toBe("SESSION_EXPIRED");
      expect(clearsCookie(me)).toBe(true);
    }
    expect((await LOGIN(nv.user.email)).body.error.code).toBe("INVALID_CREDENTIALS");
    expect((await LOGIN(nv.user.email, temp)).status).toBe(200);
  });

  it("people TC-031: khách / Quản lý / không tồn tại → 404 cùng body, tài khoản không đổi; abc → 400", async () => {
    const ids = [w.KA.user.id, w.KN.user.id, w.QL.user.id, w.QL2.user.id];
    const before = await Promise.all(ids.map(accountOf));
    for (const id of [...ids, MISSING_ID]) {
      const res = await SP(w.QL.cookie, id);
      expect(res.status).toBe(404);
      expect(res.body).toEqual({
        error: { code: "STAFF_NOT_FOUND", message: "Không tìm thấy nhân viên" },
      });
    }
    expect(await Promise.all(ids.map(accountOf))).toEqual(before);
    expect((await SP(w.QL.cookie, "abc")).status).toBe(400);
  });

  it("people TC-032: nhân viên đang ngừng – đặt lại được, vẫn 403 tới khi mở lại", async () => {
    const nv3 = await person(Role.STAFF, "NV ngừng đặt lại", { isActive: false });
    const res = await SP(w.QL.cookie, nv3.user.id);
    expect(res.status).toBe(200);
    const temp = res.body.data.temporaryPassword as string;
    passwords.push(temp);
    expect((await accountOf(nv3.user.id)).isActive).toBe(false);
    const login = await LOGIN(nv3.user.email, temp);
    expect(login.status).toBe(403);
    expect(login.body.error.code).toBe("ACCOUNT_DISABLED");
    expect(login.get("Set-Cookie")).toBeUndefined();
    expect((await LOGIN(nv3.user.email, "sai12345")).status).toBe(401);
    expect((await SS(w.QL.cookie, nv3.user.id, { isActive: true })).status).toBe(200);
    expect((await LOGIN(nv3.user.email, temp)).status).toBe(200);
  });

  it("people TC-033: body rỗng / không body / text → 200; có trường → 400, mật khẩu không đổi", async () => {
    const nv = await person(Role.STAFF, "NV body");
    for (const send of [
      () => SP(w.QL.cookie, nv.user.id, {}),
      () => SP(w.QL.cookie, nv.user.id),
      () => SP(w.QL.cookie, nv.user.id).set("Content-Type", "text/plain").send("abc"),
      () => SP(w.QL.cookie, nv.user.id, []),
    ]) {
      const res = await send();
      expect(res.status).toBe(200);
      passwords.push(res.body.data.temporaryPassword);
    }
    const before = await accountOf(nv.user.id);
    for (const b of [{ password: "Abc12345" }, { temporaryPassword: "x" }]) {
      const res = await SP(w.QL.cookie, nv.user.id, b);
      expect(res.status).toBe(400);
      expect(res.body.error.details[0].message).toBe("Dữ liệu có trường không được phép");
    }
    expect(await accountOf(nv.user.id)).toEqual(before);
  });

  it("people TC-098: lỗi 500 (Prisma ném) không in body / hash; không log mật khẩu tạm", async () => {
    const nv = await person(Role.STAFF, "NV lỗi 500");
    // Từ bước 25 câu UPDATE chạy trong transaction (cùng thu hồi token MCP): ép lỗi ở $transaction
    const spy = vi.spyOn(prisma, "$transaction").mockRejectedValueOnce(new Error("db down"));
    const res = await SP(w.QL.cookie, nv.user.id);
    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toMatch(/temporaryPassword|\$2[aby]\$/);
    spy.mockRestore();
    const logged = [
      ...logs.lines,
      consoleSpies
        .flatMap((s) => s.mock.calls)
        .map((args) =>
          args.map((a) => (a instanceof Error ? `${a.message} ${a.stack}` : String(a))),
        )
        .join("\n"),
    ].join("\n");
    for (const p of passwords) expect(logged).not.toContain(p);
    expect(logged).not.toMatch(/\$2[aby]\$/);
    expect(logged).not.toContain(TEST_PASSWORD);
  });

  it("people TC-099: chỉ response đặt lại chứa mật khẩu tạm", async () => {
    const nv = await person(Role.STAFF, "NV một lần");
    const res = await SP(w.QL.cookie, nv.user.id);
    const temp = res.body.data.temporaryPassword as string;
    const others = [
      await SL(w.QL.cookie, { q: "NV một lần" }),
      await CD(w.QL.cookie, w.KA.user.id),
      await ME(await loginAs(nv.user.email, temp)),
    ];
    for (const o of others) expect(JSON.stringify(o.body)).not.toContain(temp);
  });
});
