import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../../app";
import { Role } from "../../generated/prisma/enums";
import { createDemoCheck, createDemoReadonlyGuard } from "../../lib/demoGuard";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase } from "../../../test/db";
import {
  type ImportWorld,
  confirmReq,
  fOk,
  importApp,
  importWorld,
  previewId,
  previewReq,
  resetVenue,
  templateReq,
  venueSnapshot,
} from "../../../test/importFixtures";
import { cleanupVenueData, cookieFor, createUserWithCookie } from "../../../test/venueFixtures";
import { makeFile } from "../../../test/importXlsx";
import { createImportLimiter } from "./imports.rateLimit";
import { previewStore } from "./imports.store";

// excel-import TC-F01..F14 (Int): quyền, vai trò trước validate, demo, body, header.

let w: ImportWorld;
const FORBIDDEN = "Bạn không có quyền thực hiện thao tác này";

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await importWorld();
});
beforeEach(async () => {
  previewStore.reset();
  await resetVenue(w.venue, w.pick.id);
});
afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

const file = () => fOk(w.pick.name);
const rowsCount = async () => ({
  courts: await prisma.court.count({ where: { venueId: w.venue.id } }),
  rules: await prisma.priceRule.count({ where: { court: { venueId: w.venue.id } } }),
});

describe("excel-import TC-F01: chưa đăng nhập", () => {
  it("không cookie / cookie hỏng / tokenVersion cũ → 401 JSON no-store", async () => {
    const stale = await cookieFor({ id: w.QL.user.id, role: Role.ADMIN, tokenVersion: 99 });
    for (const cookie of [undefined, "access_token=khong-phai-token", stale]) {
      const calls = [
        await templateReq(cookie, w.venue.id),
        await previewReq(cookie, w.venue.id, file()),
        await confirmReq(cookie, { previewId: "A".repeat(22) }),
      ];
      for (const res of calls) {
        expect(res.status).toBe(401);
        expect(res.body.error.code).toMatch(/UNAUTHORIZED|SESSION_EXPIRED/);
        expect(res.headers["cache-control"]).toBe("no-store");
      }
    }
  });
});

describe("excel-import TC-F02..F04: khách và nhân viên → 403 trước mọi thứ khác", () => {
  it("template, preview, confirm đều 403 FORBIDDEN, DB không đổi", async () => {
    const before = await venueSnapshot(w.venue.id);
    for (const who of [w.KH, w.NV]) {
      const t = await templateReq(who.cookie, w.venue.id);
      const p = await previewReq(who.cookie, w.venue.id, file());
      const c = await confirmReq(who.cookie, { previewId: "A".repeat(22) });
      for (const res of [t, p, c]) {
        expect(res.status).toBe(403);
        expect(res.body.error).toEqual({ code: "FORBIDDEN", message: FORBIDDEN });
      }
    }
    expect(await venueSnapshot(w.venue.id)).toEqual(before);
  });

  it("body 5 MB gửi lên bằng khách: 403, không phải 413 (không đọc body)", async () => {
    const big = Buffer.alloc(5 * 1024 * 1024, 1);
    const res = await previewReq(w.KH.cookie, w.venue.id, big);
    expect(res.status).toBe(403);
  });

  it("tham số sai vẫn 403 (không lộ schema, không biết cụm có tồn tại)", async () => {
    for (const who of [w.KH, w.NV]) {
      for (const venueId of ["abc", 999999, 0]) {
        expect((await templateReq(who.cookie, venueId)).status).toBe(403);
        expect((await previewReq(who.cookie, venueId, Buffer.from("x"))).status).toBe(403);
      }
      for (const body of [{}, { previewId: 5 }, { previewId: "x" }]) {
        expect((await confirmReq(who.cookie, body)).status).toBe(403);
      }
      const wrongMime = await request(app)
        .post(`/api/admin/imports/venues/${w.venue.id}/preview`)
        .set("Cookie", who.cookie)
        .set("Content-Type", "text/csv")
        .send("a,b");
      expect(wrongMime.status).toBe(403);
    }
  });
});

describe("excel-import TC-F05, F06: limiter sau vai trò; vai trò đọc từ DB", () => {
  it("khách gọi 30 lần luôn 403, không tiêu lượt của Quản lý", async () => {
    const small = importApp({ limiter: createImportLimiter(2) });
    for (let i = 0; i < 30; i++) {
      expect((await previewReq(w.KH.cookie, w.venue.id, file(), small)).status).toBe(403);
    }
    expect((await previewReq(w.QL.cookie, w.venue.id, file(), small)).status).toBe(200);
  });

  it("đổi vai trò trong DB → cookie cũ không còn nhập được", async () => {
    const tmp = await createUserWithCookie(Role.ADMIN);
    expect((await previewReq(tmp.cookie, w.venue.id, file())).status).toBe(200);
    await prisma.user.update({ where: { id: tmp.user.id }, data: { role: Role.CUSTOMER } });
    expect((await previewReq(tmp.cookie, w.venue.id, file())).status).toBe(403);
  });
});

describe("excel-import TC-F07..F10: tài khoản demo", () => {
  const demoApp = (email: string, extra: Parameters<typeof importApp>[0] = {}) =>
    importApp({
      demoGuard: createDemoReadonlyGuard(
        [email],
        "Tài khoản demo chỉ xem trước được, không nhập dữ liệu",
        [],
      ),
      isDemo: createDemoCheck([email], []),
      ...extra,
    });

  it("TC-F15: readOnly: demo → true (cả khi file có lỗi dòng), Quản lý thường → false", async () => {
    const demo = await createUserWithCookie(Role.ADMIN);
    const small = demoApp(demo.user.email);
    const okRes = await previewReq(demo.cookie, w.venue.id, file(), small);
    expect(okRes.status).toBe(200);
    expect(okRes.body.data.readOnly).toBe(true);
    expect(typeof okRes.body.data.previewId).toBe("string");

    const badFile = makeFile({ courts: [["Sân 3", "Tenis"]], prices: [] });
    const bad = await previewReq(demo.cookie, w.venue.id, badFile, small);
    expect(bad.status).toBe(200);
    expect(bad.body.data.previewId).toBeNull();
    expect(bad.body.data.readOnly).toBe(true);

    // Quản lý thường (cùng app có cấu hình demo cho email khác) → false, cả khi có lỗi dòng
    const normal = await previewReq(w.QL.cookie, w.venue.id, file(), small);
    expect(normal.body.data.readOnly).toBe(false);
    const normalBad = await previewReq(w.QL.cookie, w.venue.id, badFile, small);
    expect(normalBad.body.data.previewId).toBeNull();
    expect(normalBad.body.data.readOnly).toBe(false);
    // Chế độ demo tắt (mặc định, danh sách rỗng) → false
    const off = await previewReq(w.QL.cookie, w.venue.id, file());
    expect(off.body.data.readOnly).toBe(false);
  });

  it("demo: template và preview được; confirm 403 DEMO_ACCOUNT_READONLY, bản xem trước vẫn READY", async () => {
    const demo = await createUserWithCookie(Role.ADMIN);
    const small = demoApp(demo.user.email);
    expect((await templateReq(demo.cookie, w.venue.id, small)).status).toBe(200);
    const preview = await previewReq(demo.cookie, w.venue.id, file(), small);
    expect(preview.status).toBe(200);
    const id = preview.body.data.previewId as string;
    expect(typeof id).toBe("string");
    const before = await rowsCount();
    const res = await confirmReq(demo.cookie, { previewId: id }, small);
    expect(res.status).toBe(403);
    expect(res.body.error).toEqual({
      code: "DEMO_ACCOUNT_READONLY",
      message: "Tài khoản demo chỉ xem trước được, không nhập dữ liệu",
    });
    expect(await rowsCount()).toEqual(before);
    // Chưa bị tiêu: dùng được ở app không có guard
    expect(previewStore.size).toBe(1);
    expect((await confirmReq(demo.cookie, { previewId: id }, importApp())).status).toBe(200);
  });

  it("guard đứng trước limiter và validate: luôn 403, không tiêu lượt", async () => {
    const demo = await createUserWithCookie(Role.ADMIN);
    const small = demoApp(demo.user.email, { limiter: createImportLimiter(1) });
    for (const body of [{}, { previewId: "x" }, { previewId: "A".repeat(22), extra: 1 }]) {
      for (let i = 0; i < 3; i++) {
        const res = await confirmReq(demo.cookie, body, small);
        expect(res.status).toBe(403);
        expect(res.body.error.code).toBe("DEMO_ACCOUNT_READONLY");
      }
    }
  });

  it("demo preview file lỗi vẫn 200 kèm errors", async () => {
    const demo = await createUserWithCookie(Role.ADMIN);
    const small = demoApp(demo.user.email);
    const res = await previewReq(demo.cookie, w.venue.id, Buffer.from("khong phai xlsx"), small);
    expect(res.status).toBe(415);
    const bad = await previewReq(
      demo.cookie,
      w.venue.id,
      makeFile({
        courts: [["Sân 3", "Tenis"]],
        prices: [],
      }),
      small,
    );
    expect(bad.status).toBe(200);
    expect(bad.body.data.errors.length).toBeGreaterThan(0);
    expect(bad.body.data.previewId).toBeNull();
  });

  it("quản lý thường khi không có danh sách demo → confirm bình thường", async () => {
    const small = demoApp("khong-co-ai@test.local");
    const id = await previewId(w.QL.cookie, w.venue.id, file(), small);
    expect((await confirmReq(w.QL.cookie, { previewId: id }, small)).status).toBe(200);
  });
});

describe("excel-import TC-F11: confirm chỉ nhận previewId", () => {
  it("mọi body khác → 400 BAD_REQUEST", async () => {
    const good = "A".repeat(22);
    const bodies: unknown[] = [
      { previewId: good, venueId: 9 },
      { previewId: good, courts: [] },
      { rows: [] },
      [],
      {},
      { previewId: 5 },
      { previewId: [good] },
      { previewId: "A".repeat(21) },
      { previewId: "A".repeat(23) },
      { previewId: `${"A".repeat(20)}+/` },
      { previewId: `${"A".repeat(21)}=` },
    ];
    for (const body of bodies) {
      const res = await confirmReq(w.QL.cookie, body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(res.body.error.code).toBe("BAD_REQUEST");
    }
    const noBody = await request(app).post("/api/admin/imports/confirm").set("Cookie", w.QL.cookie);
    expect(noBody.status).toBe(400);
  });
});

describe("excel-import TC-F12, F13, F14: phương thức, bản của người khác, header", () => {
  it("phương thức lạ → 404 hoặc 405", async () => {
    const calls = [
      request(app).get("/api/admin/imports/venues/1/preview"),
      request(app).put("/api/admin/imports/confirm"),
      request(app).delete(`/api/admin/imports/venues/${w.venue.id}/template`),
      request(app).post(`/api/admin/imports/venues/${w.venue.id}/template`),
    ];
    for (const call of calls) {
      const res = await call.set("Cookie", w.QL.cookie);
      expect([404, 405]).toContain(res.status);
    }
  });

  it("QL2 gửi previewId của QL1 → 410, bản của QL1 vẫn dùng được", async () => {
    const id = await previewId(w.QL.cookie, w.venue.id, file());
    const res = await confirmReq(w.QL2.cookie, { previewId: id });
    expect(res.status).toBe(410);
    expect(res.body.error.code).toBe("IMPORT_PREVIEW_EXPIRED");
    expect((await confirmReq(w.QL.cookie, { previewId: id })).status).toBe(200);
  });

  it("origin lạ không được CORS; mọi phản hồi có Cache-Control no-store", async () => {
    const evil = { Origin: "https://evil.example" };
    const responses = [
      await request(app)
        .get(`/api/admin/imports/venues/${w.venue.id}/template`)
        .set({ ...evil, Cookie: w.QL.cookie }),
      await request(app)
        .post(`/api/admin/imports/venues/${w.venue.id}/preview`)
        .set({ ...evil, Cookie: w.QL.cookie, "Content-Type": "text/csv" })
        .send("a"),
      await request(app)
        .post("/api/admin/imports/confirm")
        .set({ ...evil, Cookie: w.QL.cookie })
        .send({}),
      await request(app)
        .post("/api/admin/imports/confirm")
        .set({ ...evil, Cookie: w.QL.cookie })
        .send({ previewId: "A".repeat(22) }),
      await request(app).post("/api/admin/imports/confirm").set(evil).send({}),
      await request(app)
        .get("/api/admin/imports/venues/999999/template")
        .set({ ...evil, Cookie: w.QL.cookie }),
    ];
    expect(responses.map((r) => r.status)).toEqual([200, 415, 400, 410, 401, 404]);
    for (const res of responses) {
      expect(res.headers["access-control-allow-origin"]).toBeUndefined();
      expect(res.headers["cache-control"]).toMatch(/no-store/);
    }
  });
});
