import bcrypt from "bcryptjs";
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
import { ensureTestDatabase } from "../../../test/db";
import {
  ME,
  MINUTE,
  MISSING_ID,
  N0,
  type PeopleWorld,
  SC,
  SL,
  STAFF_KEYS,
  LOGIN,
  accountOf,
  detailsOf,
  mkB,
  peopleWorld,
  plus,
  testEmail,
} from "../../../test/peopleFixtures";
import { sessionCookieOf } from "../../../test/meFixtures";
import { getStaffVenues, postCheckIn } from "../../../test/staffFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";
import type { CreateStaffBody } from "./people.schema";
import { createStaff } from "./people.staff.service";
import { captureLogs, type LogCapture } from "../../lib/logger";

// people POST /api/admin/staff (test-cases mục 2): TC-010..TC-017, TC-095, TC-098 (phần tạo).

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

const body = (extra: Record<string, unknown> = {}) => ({
  name: "Trần Bình",
  email: testEmail("nv"),
  phone: "0912 345 678",
  venueIds: [w.A.id],
  ...extra,
});
const userCount = () => prisma.user.count();
const svCount = () => prisma.staffVenue.count();

describe("people TC-010, TC-011, TC-012: tạo thành công", () => {
  it("people TC-010 + TC-011: 201, StaffItem, mật khẩu tạm đăng nhập được, thấy đúng cụm", async () => {
    const raw = `  ${testEmail("Binh").replace("test-", "Test-")} `;
    const res = await SC(w.QL.cookie, body({ email: raw }));
    expect(res.status).toBe(201);
    expect(res.get("Cache-Control")).toBe("no-store");
    expect(Object.keys(res.body.data).sort()).toEqual(["staff", "temporaryPassword"]);
    const { staff, temporaryPassword } = res.body.data;
    passwords.push(temporaryPassword);
    expect(Object.keys(staff).sort()).toEqual(STAFF_KEYS);
    expect(staff).toMatchObject({
      name: "Trần Bình",
      email: raw.trim().toLowerCase(),
      phone: "0912345678",
      isActive: true,
      contactMasked: false,
      venues: [{ id: w.A.id, name: w.A.name, isActive: true }],
    });
    expect(temporaryPassword).toMatch(/^[A-HJ-NP-Za-km-z2-9]{12}$/);
    const row = await prisma.user.findUniqueOrThrow({ where: { id: staff.id } });
    expect(row).toMatchObject({ role: Role.STAFF, isActive: true, tokenVersion: 0 });
    expect(row.passwordHash).not.toBe(temporaryPassword);
    expect(await bcrypt.compare(temporaryPassword, row.passwordHash)).toBe(true);
    expect(await prisma.staffVenue.findMany({ where: { userId: staff.id } })).toEqual([
      { userId: staff.id, venueId: w.A.id },
    ]);

    // TC-011: đăng nhập bằng email gốc có chữ hoa + mật khẩu tạm
    const login = await LOGIN(raw, temporaryPassword);
    expect(login.status).toBe(200);
    const cookie = sessionCookieOf(login);
    expect((await ME(cookie)).body.data.role).toBe("STAFF");
    const venues = await getStaffVenues(cookie);
    expect(venues.body.data.map((v: { id: number }) => v.id)).toEqual([w.A.id]);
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
    expect((await postCheckIn(cookie, dA.id)).status).toBe(200);
    const other = await postCheckIn(cookie, dB.id);
    expect(other.status).toBe(404);
  });

  it("people TC-012: 0 cụm (thiếu / []), 2 cụm sắp theo tên", async () => {
    const { venueIds: _v, ...noVenues } = body();
    const r1 = await SC(w.QL.cookie, noVenues);
    const r2 = await SC(w.QL.cookie, body({ venueIds: [] }));
    const r3 = await SC(w.QL.cookie, body({ venueIds: [w.B.id, w.A.id] }));
    for (const r of [r1, r2, r3]) expect(r.status).toBe(201);
    expect(r1.body.data.staff.venues).toEqual([]);
    expect(r2.body.data.staff.venues).toEqual([]);
    expect(await prisma.staffVenue.count({ where: { userId: r1.body.data.staff.id } })).toBe(0);
    expect(r3.body.data.staff.venues.map((v: { id: number }) => v.id)).toEqual([w.A.id, w.B.id]);
    passwords.push(r1.body.data.temporaryPassword, r3.body.data.temporaryPassword);
  });
});

describe("people TC-013..TC-017: lỗi", () => {
  it("people TC-013: dữ liệu sai → 400 đúng trường, câu của auth; không tạo tài khoản", async () => {
    const before = await userCount();
    const cases: Array<[Record<string, unknown>, string, string]> = [
      [{ name: "" }, "name", "Vui lòng nhập họ tên"],
      [{ name: "x".repeat(101) }, "name", "Họ tên cần từ 2 đến 100 ký tự"],
      [{ email: "abc" }, "email", "Email không hợp lệ"],
      [{ email: "a@b" }, "email", "Email không hợp lệ"],
      [{ phone: "123" }, "phone", "Số điện thoại gồm 10 chữ số, bắt đầu bằng 0"],
      [{ venueIds: "1" }, "venueIds", "Danh sách cụm sân không hợp lệ"],
      [{ venueIds: [w.A.id, w.A.id] }, "venueIds", "Danh sách cụm sân bị trùng"],
      [{ venueIds: null }, "venueIds", "Danh sách cụm sân không hợp lệ"],
    ];
    for (const [over, field, message] of cases) {
      const res = await SC(w.QL.cookie, body(over));
      expect(res.status).toBe(400);
      expect(detailsOf(res)).toContainEqual({ field, message });
    }
    expect(await userCount()).toBe(before);
  });

  it("people TC-014: email đã có ở mọi vai trò / đang ngừng / viết hoa → 409, tài khoản không đổi", async () => {
    const targets = [w.KA, w.NV1, w.QL, w.KN];
    const before = await Promise.all(targets.map((t) => accountOf(t.user.id)));
    const svBefore = await svCount();
    for (const email of [...targets.map((t) => t.user.email), w.KA.user.email.toUpperCase()]) {
      const res = await SC(w.QL.cookie, body({ email }));
      expect(res.status).toBe(409);
      expect(res.body).toEqual({
        error: { code: "EMAIL_TAKEN", message: "Email này đã được sử dụng" },
      });
      expect(JSON.stringify(res.body)).not.toContain("temporaryPassword");
    }
    expect(await Promise.all(targets.map((t) => accountOf(t.user.id)))).toEqual(before);
    expect(await svCount()).toBe(svBefore);
  });

  it("people TC-015: cụm không tồn tại → 404 (kiểm trước), cụm ngừng → 422; không tạo gì", async () => {
    const before = [await userCount(), await svCount()];
    const cases: Array<[number[], number, string]> = [
      [[w.A.id, MISSING_ID], 404, "VENUE_NOT_FOUND"],
      [[w.X.id], 422, "VENUE_INACTIVE"],
      [[w.A.id, w.X.id], 422, "VENUE_INACTIVE"],
      [[MISSING_ID, w.X.id], 404, "VENUE_NOT_FOUND"],
    ];
    for (const [venueIds, status, code] of cases) {
      const res = await SC(w.QL.cookie, body({ venueIds }));
      expect(res.status).toBe(status);
      expect(res.body.error.code).toBe(code);
    }
    const msg = (await SC(w.QL.cookie, body({ venueIds: [w.X.id] }))).body.error.message;
    expect(msg).toBe("Cụm sân đã ngừng hoạt động, không gán thêm được");
    expect([await userCount(), await svCount()]).toEqual(before);
  });

  it.each([
    ["role", "ADMIN"],
    ["role", "STAFF"],
    ["tokenVersion", 5],
    ["passwordHash", "$2a$10$abcdefghijklmnopqrstuv"],
    ["password", "Abc12345"],
    ["isActive", false],
    ["id", 1],
    ["createdAt", "2026-01-01T00:00:00.000Z"],
    ["constructor", 1],
  ])("people TC-016: trường lạ %s → 400, không tạo", async (k, v) => {
    const before = await userCount();
    const res = await SC(w.QL.cookie, body({ [k]: v }));
    expect(res.status).toBe(400);
    expect(detailsOf(res)).toContainEqual({
      field: "",
      message: "Dữ liệu có trường không được phép",
    });
    expect(await userCount()).toBe(before);
  });

  it("people TC-016 (phòng thủ chiều sâu): service luôn ghi STAFF dù body lọt trường role", async () => {
    const forged = { ...body({ venueIds: [] }), role: Role.ADMIN } as unknown as CreateStaffBody;
    const { staff, temporaryPassword } = await createStaff(forged, w.QL.user.id);
    passwords.push(temporaryPassword);
    const row = await prisma.user.findUniqueOrThrow({ where: { id: staff.id } });
    expect(row.role).toBe(Role.STAFF);
  });

  it("people TC-095: __proto__ (JSON thô) → 400; tạo sau đó vẫn STAFF; Object.prototype sạch", async () => {
    const raw = `{"__proto__":{"role":"ADMIN"},"name":"Trần Bình","email":"${testEmail("proto")}"}`;
    const res = await SC(w.QL.cookie).set("Content-Type", "application/json").send(raw);
    expect(res.status).toBe(400);
    const ok = await SC(w.QL.cookie, body());
    expect(ok.status).toBe(201);
    passwords.push(ok.body.data.temporaryPassword);
    const row = await prisma.user.findUniqueOrThrow({ where: { id: ok.body.data.staff.id } });
    expect(row.role).toBe(Role.STAFF);
    expect(({} as Record<string, unknown>)["role"]).toBeUndefined();
  });

  it("people TC-017: lỗi sau khi sinh mật khẩu → không lộ mật khẩu, không hash mồ côi", async () => {
    const hash = vi.spyOn(bcrypt, "hash");
    const before = await userCount();
    const r409 = await SC(w.QL.cookie, body({ email: w.KA.user.email }));
    const r422 = await SC(w.QL.cookie, body({ venueIds: [w.X.id] }));
    expect([r409.status, r422.status]).toEqual([409, 422]);
    expect(hash).toHaveBeenCalledTimes(2);
    for (const r of [r409, r422]) {
      expect(JSON.stringify(r.body)).not.toMatch(/temporaryPassword|[A-HJ-NP-Za-km-z2-9]{12}"/);
    }
    expect(await userCount()).toBe(before);
    hash.mockRestore();
  });
});

describe("people TC-098, TC-099 (phần tạo): không log, không cache, chỉ một lần", () => {
  it("không đầu ra console nào chứa mật khẩu tạm / hash; response khác không chứa mật khẩu", async () => {
    const list = JSON.stringify((await SL(w.QL.cookie, { q: "Trần Bình" })).body);
    const logged = [
      ...logs.lines,
      consoleSpies
        .flatMap((s) => s.mock.calls)
        .map((args) => args.map(String).join(" "))
        .join("\n"),
    ].join("\n");
    expect(passwords.length).toBeGreaterThan(0);
    for (const p of passwords) {
      expect(logged).not.toContain(p);
      expect(list).not.toContain(p);
    }
    expect(logged).not.toMatch(/\$2[aby]\$/);
    // Không cột nào lưu bản gốc
    const rows = await prisma.$queryRaw<Array<Record<string, unknown>>>`SELECT * FROM users`;
    const dump = JSON.stringify(rows, (_k, v: unknown) => (typeof v === "bigint" ? Number(v) : v));
    for (const p of passwords) expect(dump).not.toContain(p);
  });
});
