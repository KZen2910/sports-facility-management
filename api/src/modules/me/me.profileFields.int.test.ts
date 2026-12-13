import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import { Gender } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { createCustomer } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { cleanupVenueData } from "../../../test/venueFixtures";

// account-tabs: PATCH /api/me với birthDate, gender (TC-852..866). Cần MySQL test.
// "Hôm nay" cố định bằng fake timer chỉ giả Date (Supertest và khoá MySQL dùng giờ thật).

const patchMe = (cookie: string | undefined, body: unknown) => {
  const req = request(app).patch("/api/me");
  if (cookie) req.set("Cookie", cookie);
  return req.send(body as object);
};

const me = (cookie: string) => request(app).get("/api/auth/me").set("Cookie", cookie);

// 2026-12-13 12:00 giờ VN
const NOW = new Date("2026-12-13T05:00:00.000Z");
const AGE_MESSAGE = "Tuổi phải từ 10 đến 100";
const INVALID_MESSAGE = "Ngày sinh không hợp lệ";

const setNow = (iso: string) => vi.useFakeTimers({ toFake: ["Date"], now: new Date(iso) });

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
});

afterEach(() => {
  vi.useRealTimers();
});

afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

describe("PATCH /api/me: ngày sinh và giới tính", () => {
  it("TC-852: lưu birthDate + gender, trả PublicUser đúng; DB là ngày 1995-07-20", async () => {
    const ka = await createCustomer();
    const res = await patchMe(ka.cookie, {
      name: "Lan Anh",
      phone: "0912345678",
      birthDate: "1995-07-20",
      gender: "FEMALE",
    });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ birthDate: "1995-07-20", gender: "FEMALE" });
    const row = await prisma.user.findUniqueOrThrow({ where: { id: ka.user.id } });
    expect(row.birthDate?.toISOString()).toBe("1995-07-20T00:00:00.000Z");
    expect(row.gender).toBe(Gender.FEMALE);
  });

  it.each(["Asia/Ho_Chi_Minh", "America/New_York"])(
    "TC-853 / TC-854: khứ hồi không lệch ngày với TZ=%s",
    async (tz) => {
      const before = process.env["TZ"];
      process.env["TZ"] = tz;
      try {
        const ka = await createCustomer();
        for (const birthDate of ["1990-12-31", "2000-02-29"]) {
          expect((await patchMe(ka.cookie, { name: "An", birthDate })).status).toBe(200);
          expect((await me(ka.cookie)).body.data.birthDate).toBe(birthDate);
        }
      } finally {
        if (before === undefined) delete process.env["TZ"];
        else process.env["TZ"] = before;
      }
    },
  );

  it("TC-855: ngày không có thật / sai dạng → 400 'Ngày sinh không hợp lệ', DB không đổi", async () => {
    const ka = await createCustomer();
    await patchMe(ka.cookie, { name: "An", birthDate: "1995-07-20" });
    for (const birthDate of [
      "2001-02-29",
      "2020-02-31",
      "2026-13-01",
      "20/07/1995",
      "abc",
      12345,
      true,
    ]) {
      const res = await patchMe(ka.cookie, { name: "An", birthDate });
      expect(res.status, String(birthDate)).toBe(400);
      expect(res.body.error.code).toBe("BAD_REQUEST");
      expect(res.body.error.details).toEqual([{ field: "birthDate", message: INVALID_MESSAGE }]);
    }
    expect((await me(ka.cookie)).body.data.birthDate).toBe("1995-07-20");
  });

  it("TC-856: ngày mai không hợp lệ; hôm nay là tuổi 0", async () => {
    setNow(NOW.toISOString());
    const ka = await createCustomer();
    const tomorrow = await patchMe(ka.cookie, { name: "An", birthDate: "2026-12-14" });
    expect(tomorrow.status).toBe(400);
    expect(tomorrow.body.error.details).toEqual([{ field: "birthDate", message: INVALID_MESSAGE }]);
    const today = await patchMe(ka.cookie, { name: "An", birthDate: "2026-12-13" });
    expect(today.status).toBe(400);
    expect(today.body.error.details).toEqual([{ field: "birthDate", message: AGE_MESSAGE }]);
  });

  it.each([
    ["2016-12-13", 200],
    ["2016-12-14", 400],
    ["1926-12-13", 200],
    ["1925-12-13", 400],
  ])("TC-857: biên tuổi %s → %i", async (birthDate, status) => {
    setNow(NOW.toISOString());
    const ka = await createCustomer();
    const res = await patchMe(ka.cookie, { name: "An", birthDate });
    expect(res.status).toBe(status);
    if (status === 400) {
      expect(res.body.error.details).toEqual([{ field: "birthDate", message: AGE_MESSAGE }]);
    }
  });

  it("TC-858: sinh 29/02 đủ tuổi vào 28/02 của năm không nhuận", async () => {
    const ka = await createCustomer();
    // 2016-02-29 + 10 năm: 2026 không nhuận → sinh nhật tính 28/02
    setNow("2026-02-27T05:00:00.000Z");
    expect((await patchMe(ka.cookie, { name: "An", birthDate: "2016-02-29" })).status).toBe(400);
    setNow("2026-02-28T05:00:00.000Z");
    expect((await patchMe(ka.cookie, { name: "An", birthDate: "2016-02-29" })).status).toBe(200);
    setNow("2026-03-01T05:00:00.000Z");
    expect((await patchMe(ka.cookie, { name: "An", birthDate: "2016-02-29" })).status).toBe(200);
  });

  it("TC-859: tuổi tính theo ngày VN, không theo UTC", async () => {
    // 2026-12-12 18:00 UTC = 01:00 ngày 13/12 giờ VN
    setNow("2026-12-12T18:00:00.000Z");
    const ka = await createCustomer();
    expect((await patchMe(ka.cookie, { name: "An", birthDate: "1926-12-13" })).status).toBe(200);
  });

  it("TC-860: 4 giá trị giới tính hợp lệ; giá trị khác → 400 'Dữ liệu không hợp lệ'", async () => {
    const ka = await createCustomer();
    for (const gender of ["MALE", "FEMALE", "OTHER", "UNDISCLOSED"]) {
      const res = await patchMe(ka.cookie, { name: "An", gender });
      expect(res.status).toBe(200);
      expect(res.body.data.gender).toBe(gender);
    }
    for (const gender of ["male", "X", 1, true]) {
      const res = await patchMe(ka.cookie, { name: "An", gender });
      expect(res.status, String(gender)).toBe(400);
      expect(res.body.error.details).toEqual([
        { field: "gender", message: "Dữ liệu không hợp lệ" },
      ]);
    }
    expect((await me(ka.cookie)).body.data.gender).toBe("UNDISCLOSED");
  });

  it("TC-861: thiếu birthDate / gender = giữ nguyên", async () => {
    const ka = await createCustomer();
    await patchMe(ka.cookie, { name: "An", birthDate: "1995-07-20", gender: "MALE" });
    const res = await patchMe(ka.cookie, { name: "Bình", phone: "0912345678" });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ name: "Bình", birthDate: "1995-07-20", gender: "MALE" });
  });

  it.each([null, ""])(
    "TC-862: gửi %j xoá ngày sinh và giới tính (null khác UNDISCLOSED)",
    async (v) => {
      const ka = await createCustomer();
      await patchMe(ka.cookie, { name: "An", birthDate: "1995-07-20", gender: "OTHER" });
      const res = await patchMe(ka.cookie, { name: "An", birthDate: v, gender: v });
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({ birthDate: null, gender: null });
      const row = await prisma.user.findUniqueOrThrow({ where: { id: ka.user.id } });
      expect(row.birthDate).toBeNull();
      expect(row.gender).toBeNull();
    },
  );

  it("TC-863: trường lạ bị bỏ, email / role / ảnh không đổi", async () => {
    const ka = await createCustomer();
    const other = await createCustomer();
    const res = await patchMe(ka.cookie, {
      name: "An",
      email: "hack@test.local",
      role: "ADMIN",
      id: other.user.id,
      userId: other.user.id,
      avatarUrl: "https://x.test/a.png",
      mediaId: 1,
      avatarMediaId: 1,
    });
    expect(res.status).toBe(200);
    const row = await prisma.user.findUniqueOrThrow({ where: { id: ka.user.id } });
    expect(row).toMatchObject({
      email: ka.user.email,
      role: "CUSTOMER",
      avatarMediaId: null,
      coverMediaId: null,
    });
  });

  it("TC-866: chưa đăng nhập → 401", async () => {
    expect((await patchMe(undefined, { name: "An" })).status).toBe(401);
  });

  it("TC-864: họ tên 1 / 101 ký tự, SĐT sai → 400, hồ sơ không đổi", async () => {
    const ka = await createCustomer({ name: "Tên cũ", phone: "0912345678" });
    for (const body of [
      { name: "A" },
      { name: "A".repeat(101) },
      { name: "Hợp lệ", phone: "12345" },
    ]) {
      const res = await patchMe(ka.cookie, body);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("BAD_REQUEST");
    }
    const row = await prisma.user.findUniqueOrThrow({ where: { id: ka.user.id } });
    expect(row).toMatchObject({ name: "Tên cũ", phone: "0912345678" });
  });

  it("TC-866: cookie thiếu sid → 401 SESSION_EXPIRED", async () => {
    const ka = await createCustomer();
    const jwt = (await import("jsonwebtoken")).default;
    const token = jwt.sign({ role: "CUSTOMER", tv: 0 }, process.env["JWT_SECRET"] ?? "", {
      subject: String(ka.user.id),
      algorithm: "HS256",
      expiresIn: "1h",
    });
    const res = await patchMe(`access_token=${token}`, { name: "An" });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("SESSION_EXPIRED");
  });
});
