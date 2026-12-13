import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app } from "../../app";
import { Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { createUser, ensureTestDatabase } from "../../../test/db";
import {
  cleanupVenueData,
  cookieFor,
  createCourt,
  createSport,
  createVenue,
  uid,
} from "../../../test/venueFixtures";

// Test tích hợp môn: TC-130, TC-131, TC-133..TC-140 (US-06, BR-10, Q6).

let admin = "";

const api = {
  list: () => request(app).get("/api/admin/sports").set("Cookie", admin),
  create: (body: object) => request(app).post("/api/admin/sports").set("Cookie", admin).send(body),
  update: (id: number, body: object) =>
    request(app).put(`/api/admin/sports/${id}`).set("Cookie", admin).send(body),
  status: (id: number, body: object) =>
    request(app).patch(`/api/admin/sports/${id}/status`).set("Cookie", admin).send(body),
};

const TAKEN = { code: "SPORT_NAME_TAKEN", message: "Môn này đã có" };

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  admin = await cookieFor(await createUser({ role: Role.ADMIN }));
});

afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

describe("/api/admin/sports", () => {
  it("TC-130: thêm môn, có trong danh sách với courtCount 0", async () => {
    const name = `QA Tennis ${uid()}`;
    const res = await api.create({ name });
    expect(res.status).toBe(201);
    expect(res.body.data).toEqual({
      id: expect.any(Number),
      name,
      isActive: true,
      courtCount: 0,
      activeCourtCount: 0,
    });
    const list = await api.list();
    expect(list.body.data).toContainEqual(res.body.data);
  });

  it("TC-131: không phân trang, sắp theo tên, có môn ngừng, đếm sân con", async () => {
    const tag = uid();
    const a = await createSport({ name: `QA ${tag} A` });
    const b = await createSport({ name: `QA ${tag} B`, isActive: false });
    const v = await createVenue();
    await createCourt(v.id, a.id, { withPrices: false });
    await createCourt(v.id, a.id, { withPrices: false });
    await createCourt(v.id, a.id, { isActive: false, withPrices: false });
    const res = await api.list();
    expect(res.status).toBe(200);
    expect(res.body).not.toHaveProperty("meta");
    const mine = res.body.data.filter((s: { name: string }) => s.name.includes(tag));
    expect(mine).toEqual([
      { id: a.id, name: a.name, isActive: true, courtCount: 3, activeCourtCount: 2 },
      { id: b.id, name: b.name, isActive: false, courtCount: 0, activeCourtCount: 0 },
    ]);
  });

  it("TC-133 / TC-134: trùng tên (hoa thường, khoảng trắng, không dấu) → 409", async () => {
    const tag = uid();
    await createSport({ name: `QA Pickleball ${tag}` });
    await createSport({ name: `QA Cầu lông ${tag}` });
    for (const name of [
      `qa pickleball ${tag}`,
      ` QA Pickleball ${tag} `,
      `QA PICKLEBALL ${tag.toUpperCase()}`,
      `QA Cau long ${tag}`,
    ]) {
      const res = await api.create({ name });
      expect(res.status, name).toBe(409);
      expect(res.body.error).toEqual(TAKEN);
    }
  });

  it("TC-135: song song → 1 × 201, 1 × 409", async () => {
    const tag = uid();
    const results = await Promise.all([
      api.create({ name: `QA Squash ${tag}` }),
      api.create({ name: `qa squash ${tag} ` }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await prisma.sport.count({ where: { name: `QA Squash ${tag}` } })).toBe(1);
  });

  it("TC-136: đổi tên → chi tiết cụm hiện tên mới", async () => {
    const s = await createSport({ name: `QA Cầu lông ${uid()}` });
    const v = await createVenue();
    await createCourt(v.id, s.id, { withPrices: false });
    const newName = `${s.name} đơn`;
    const res = await api.update(s.id, { name: newName });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ name: newName, courtCount: 1, activeCourtCount: 1 });
    const detail = await request(app).get(`/api/admin/venues/${v.id}`).set("Cookie", admin);
    expect(detail.body.data.courts[0].sport.name).toBe(newName);
  });

  it("TC-137: đổi thành tên môn khác → 409; đổi hoa chính mình → 200", async () => {
    const a = await createSport();
    const b = await createSport();
    const r1 = await api.update(b.id, { name: a.name.toUpperCase() });
    expect(r1.status).toBe(409);
    expect(r1.body.error).toEqual(TAKEN);
    expect(await prisma.sport.findUnique({ where: { id: b.id } })).toEqual(b);
    expect((await api.update(a.id, { name: a.name.toUpperCase() })).status).toBe(200);
  });

  it("TC-138: không tồn tại → 404 SPORT_NOT_FOUND", async () => {
    for (const res of [
      await api.update(999999, { name: "QA x" }),
      await api.status(999999, { isActive: false }),
    ]) {
      expect(res.status).toBe(404);
      expect(res.body.error).toEqual({ code: "SPORT_NOT_FOUND", message: "Không tìm thấy môn" });
    }
  });

  it("TC-139: ngừng 2 lần rồi mở lại → 200, cờ sân con không đổi", async () => {
    const s = await createSport();
    const v = await createVenue();
    const c = await createCourt(v.id, s.id, { withPrices: false });
    for (const isActive of [false, false, true]) {
      const res = await api.status(s.id, { isActive });
      expect(res.status).toBe(200);
      expect(res.body.data.isActive).toBe(isActive);
      expect((await prisma.court.findUnique({ where: { id: c.id } }))?.isActive).toBe(true);
    }
  });

  it("TC-140: bỏ isActive, id trong body", async () => {
    const res = await api.create({ name: `QA Mass ${uid()}`, isActive: false, id: 999 });
    expect(res.status).toBe(201);
    expect(res.body.data.isActive).toBe(true);
    expect(res.body.data.id).not.toBe(999);
  });

  it("AC-06.4: dữ liệu sai → 400", async () => {
    const res = await api.create({ name: "A" });
    expect(res.status).toBe(400);
    expect(res.body.error.details).toEqual([
      { field: "name", message: "Tên môn cần từ 2 đến 50 ký tự" },
    ]);
  });
});
