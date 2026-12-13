import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app } from "../../app";
import { Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { expectNoSecrets } from "../../../test/assertions";
import { createCustomer } from "../../../test/bookingFixtures";
import { ensureTestDatabase, uniqueEmail } from "../../../test/db";
import { cleanupVenueData } from "../../../test/venueFixtures";

// my-account PATCH /api/me (test-cases mục 5: TC-040..TC-046). Cần MySQL test.

const PUBLIC_KEYS = [
  "avatarUrl",
  "birthDate",
  "coverUrl",
  "email",
  "gender",
  "id",
  "name",
  "phone",
  "role",
];

const patchMe = (cookie: string | undefined, body: unknown) => {
  const req = request(app).patch("/api/me");
  if (cookie) req.set("Cookie", cookie);
  return req.send(body as object);
};

const me = (cookie: string) => request(app).get("/api/auth/me").set("Cookie", cookie);

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
});

afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

describe("PATCH /api/me", () => {
  it("TC-040: lưu họ tên, số chuẩn hoá; đúng 9 khoá; GET /api/auth/me thấy ngay; không Set-Cookie", async () => {
    const ka = await createCustomer({ name: "Nguyễn Văn An" });
    const res = await patchMe(ka.cookie, { name: "Nguyễn Văn Bình", phone: "+84 912 345 678" });
    expect(res.status).toBe(200);
    expect(res.get("Cache-Control")).toBe("no-store");
    expect(Object.keys(res.body.data).sort()).toEqual(PUBLIC_KEYS);
    expect(res.body.data).toEqual({
      id: ka.user.id,
      email: ka.user.email,
      name: "Nguyễn Văn Bình",
      phone: "0912345678",
      role: "CUSTOMER",
      birthDate: null,
      gender: null,
      avatarUrl: null,
      coverUrl: null,
    });
    expect(res.get("Set-Cookie")).toBeUndefined();
    expectNoSecrets(res.body);
    expect(JSON.stringify(res.body)).not.toContain("tokenVersion");

    const row = await prisma.user.findUniqueOrThrow({ where: { id: ka.user.id } });
    expect(row).toMatchObject({ name: "Nguyễn Văn Bình", phone: "0912345678" });
    const after = await me(ka.cookie);
    expect(after.body.data).toMatchObject({ name: "Nguyễn Văn Bình", phone: "0912345678" });
  });

  it("TC-041: mọi vai trò sửa được; không cookie → 401 (no-store)", async () => {
    for (const role of [Role.STAFF, Role.ADMIN]) {
      const u = await createCustomer({ role });
      const res = await patchMe(u.cookie, { name: "Nhân sự Mới", phone: "0987654321" });
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({ name: "Nhân sự Mới", role });
    }
    const anon = await patchMe(undefined, { name: "Ai đó" });
    expect(anon.status).toBe(401);
    expect(anon.get("Cache-Control")).toBe("no-store");
  });

  it('TC-042: phone "" / null / thiếu → xoá số; có số → lưu', async () => {
    const ka = await createCustomer({ phone: "0911111111" });
    for (const body of [{ name: "An", phone: "" }, { name: "An", phone: null }, { name: "An" }]) {
      await prisma.user.update({ where: { id: ka.user.id }, data: { phone: "0911111111" } });
      const res = await patchMe(ka.cookie, body);
      expect(res.status).toBe(200);
      expect(res.body.data.phone).toBeNull();
      expect((await prisma.user.findUniqueOrThrow({ where: { id: ka.user.id } })).phone).toBeNull();
    }
    const res = await patchMe(ka.cookie, { name: "An", phone: "0912345678" });
    expect(res.body.data.phone).toBe("0912345678");
  });

  it("TC-043: tên NFD lưu NFC; 100 chữ tính sau NFC; trim; đăng ký NFD cũng lưu NFC", async () => {
    const ka = await createCustomer();
    const nfd = "Nguyễn Văn Bình".normalize("NFD");
    const r1 = await patchMe(ka.cookie, { name: nfd });
    expect(r1.status).toBe(200);
    const stored = (await prisma.user.findUniqueOrThrow({ where: { id: ka.user.id } })).name;
    expect(stored).toBe(nfd.normalize("NFC"));
    expect(stored).not.toBe(nfd);

    const hundred = "ệ".repeat(100).normalize("NFD");
    expect((await patchMe(ka.cookie, { name: hundred })).status).toBe(200);
    expect((await patchMe(ka.cookie, { name: "  An  " })).body.data.name).toBe("An");

    const email = uniqueEmail("nfd");
    const reg = await request(app)
      .post("/api/auth/register")
      .send({ name: nfd, email, password: "Matkhau2025", confirmPassword: "Matkhau2025" });
    expect(reg.status).toBe(201);
    expect((await prisma.user.findUniqueOrThrow({ where: { email } })).name).toBe(
      nfd.normalize("NFC"),
    );
  });

  it("TC-044: dữ liệu sai → 400 theo ô, body hỏng không 500; DB không đổi", async () => {
    const ka = await createCustomer({ name: "Giữ Nguyên", phone: "0911111111" });
    const cases: [unknown, string, string][] = [
      [{}, "name", "Vui lòng nhập họ tên"],
      [{ name: "" }, "name", "Vui lòng nhập họ tên"],
      [{ name: "   " }, "name", "Vui lòng nhập họ tên"],
      [{ name: "A" }, "name", "Họ tên cần từ 2 đến 100 ký tự"],
      [{ name: "a".repeat(101) }, "name", "Họ tên cần từ 2 đến 100 ký tự"],
      [{ name: 123 }, "name", "Họ tên cần từ 2 đến 100 ký tự"],
    ];
    for (const phone of ["091234567", "09123456789", "abc", "+84 91234", "1912345678", 123]) {
      cases.push([{ name: "An", phone }, "phone", "Số điện thoại gồm 10 chữ số, bắt đầu bằng 0"]);
    }
    for (const [body, field, message] of cases) {
      const res = await patchMe(ka.cookie, body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(res.body.error.code).toBe("BAD_REQUEST");
      expect(res.body.error.details).toEqual([{ field, message }]);
    }
    for (const body of [[], "text"]) {
      const res = await patchMe(ka.cookie, body);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("BAD_REQUEST");
    }
    const broken = await request(app)
      .patch("/api/me")
      .set("Cookie", ka.cookie)
      .set("Content-Type", "application/json")
      .send('{"name": ');
    expect(broken.status).toBe(400);
    expect(broken.body.error).toBeDefined();
    expect(broken.text).not.toMatch(/at \w+ \(|stack/i);
    expect(await prisma.user.findUniqueOrThrow({ where: { id: ka.user.id } })).toMatchObject({
      name: "Giữ Nguyên",
      phone: "0911111111",
    });
  });

  it("TC-045: trường lạ (email, role, passwordHash, id, tokenVersion) bị bỏ", async () => {
    const ka = await createCustomer();
    const kb = await createCustomer({ name: "Khách B" });
    const beforeA = await prisma.user.findUniqueOrThrow({ where: { id: ka.user.id } });
    const beforeB = await prisma.user.findUniqueOrThrow({ where: { id: kb.user.id } });
    const res = await patchMe(ka.cookie, {
      name: "Tên Mới",
      email: "x@evil.local",
      role: "ADMIN",
      passwordHash: "x",
      id: kb.user.id,
      tokenVersion: 99,
    });
    expect(res.status).toBe(200);
    const afterA = await prisma.user.findUniqueOrThrow({ where: { id: ka.user.id } });
    expect(afterA).toMatchObject({
      name: "Tên Mới",
      email: beforeA.email,
      role: Role.CUSTOMER,
      passwordHash: beforeA.passwordHash,
      tokenVersion: 0,
    });
    const afterB = await prisma.user.findUniqueOrThrow({ where: { id: kb.user.id } });
    expect({ ...afterB, updatedAt: null }).toEqual({ ...beforeB, updatedAt: null });
    expect((await me(ka.cookie)).status).toBe(200);
    expect((await request(app).get("/api/admin/venues").set("Cookie", ka.cookie)).status).toBe(403);
  });

  it("TC-046: số điện thoại được trùng giữa tài khoản (Q16)", async () => {
    const kb = await createCustomer({ phone: "0912345678" });
    const ka = await createCustomer();
    expect(kb.user.phone).toBe("0912345678");
    const res = await patchMe(ka.cookie, { name: "An", phone: "0912345678" });
    expect(res.status).toBe(200);
  });
});
