import http from "node:http";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../../app";
import { createDemoReadonlyGuard } from "../../lib/demoGuard";
import { Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase, createUser } from "../../../test/db";
import { listen } from "../../../test/exportFixtures";
import { countAssets, fake, jpegImage, mediaApp, photoReq } from "../../../test/mediaFixtures";
import { cleanupVenueData, cookieFor, createUserWithCookie } from "../../../test/venueFixtures";

// media-upload TC-706..711: quyền, demo, chưa bật dịch vụ ảnh, GET /status. Cần MySQL test.

let admin = "";
let customer = "";
let staff = "";
let demoCookie = "";
let demoAdmin: { user: { id: number; role: Role }; cookie: string };

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  admin = (await createUserWithCookie(Role.ADMIN)).cookie;
  customer = (await createUserWithCookie(Role.CUSTOMER)).cookie;
  staff = (await createUserWithCookie(Role.STAFF)).cookie;
  const demoUser = await createUser({ role: Role.ADMIN });
  demoAdmin = { user: demoUser, cookie: cookieFor(demoUser) };
  demoCookie = demoAdmin.cookie;
});
beforeEach(async () => {
  fake.reset();
  await prisma.mediaAsset.deleteMany({});
});
afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

// App nhỏ coi người dùng demoAdmin là tài khoản demo (isDemo + guard theo cùng điều kiện)
const demoApp = () => {
  const isDemo = async (id: number) => id === demoAdmin.user.id;
  const demoGuard: Parameters<typeof mediaApp>[0] = {
    isDemo,
    demoGuard: async (req, _res, next) => {
      if (req.user && (await isDemo(req.user.id))) {
        const { demoAccountReadonly } = await import("../../lib/errors");
        throw demoAccountReadonly("Tài khoản demo không được thực hiện thao tác này");
      }
      next();
    },
  };
  return mediaApp(demoGuard);
};

describe("TC-706, TC-707: chưa đăng nhập", () => {
  it("TC-706: POST và GET /status → 401, no-store, không lưu gì", async () => {
    const post = await photoReq(undefined, await jpegImage());
    expect(post.status).toBe(401);
    expect(post.headers["cache-control"]).toContain("no-store");
    const status = await request(app).get("/api/admin/media/status");
    expect(status.status).toBe(401);
    expect(status.headers["cache-control"]).toContain("no-store");
    expect(await countAssets()).toBe(0);
    expect(fake.uploadCalls).toBe(0);
  });

  it("TC-707: body 5 MB chưa đăng nhập → 401 nhanh, không giữ kết nối quá lâu", async () => {
    const server = await listen(mediaApp());
    try {
      const began = Date.now();
      const reply = await new Promise<number>((resolve) => {
        const req = http.request(
          {
            host: "127.0.0.1",
            port: server.port,
            path: "/api/admin/media/venue-photos",
            method: "POST",
            headers: {
              "Content-Type": "multipart/form-data; boundary=xx",
              "Content-Length": String(5 * 1024 * 1024),
              Connection: "close",
            },
          },
          (res) => {
            res.resume();
            res.on("end", () => resolve(res.statusCode ?? 0));
          },
        );
        req.on("error", () => resolve(0));
        req.write(Buffer.alloc(64 * 1024));
      });
      expect(reply).toBe(401);
      expect(Date.now() - began).toBeLessThan(3000);
    } finally {
      await server.close();
    }
    expect(await countAssets()).toBe(0);
  });
});

describe("TC-708: sai vai trò", () => {
  it.each([
    ["CUSTOMER", () => customer],
    ["STAFF", () => staff],
  ])("%s → 403 FORBIDDEN cho POST và GET /status", async (_role, cookie) => {
    const post = await photoReq(cookie(), await jpegImage());
    expect(post.status).toBe(403);
    expect(post.body.error.code).toBe("FORBIDDEN");
    expect(post.body.error.message).toBe("Bạn không có quyền thực hiện thao tác này");
    const status = await request(app).get("/api/admin/media/status").set("Cookie", cookie());
    expect(status.status).toBe(403);
    expect(await countAssets()).toBe(0);
    expect(fake.uploadCalls).toBe(0);
  });
});

describe("TC-709: tài khoản demo", () => {
  it("POST → 403 DEMO_ACCOUNT_READONLY, không lưu; GET /status → DEMO_READONLY", async () => {
    const small = demoApp();
    const post = await photoReq(demoCookie, await jpegImage(), small);
    expect(post.status).toBe(403);
    expect(post.body.error.code).toBe("DEMO_ACCOUNT_READONLY");
    expect(post.body.error.message).toBe("Tài khoản demo không được thực hiện thao tác này");
    expect(await countAssets()).toBe(0);
    expect(fake.uploadCalls).toBe(0);

    const status = await request(small).get("/api/admin/media/status").set("Cookie", demoCookie);
    expect(status.status).toBe(200);
    expect(status.body.data).toMatchObject({ uploadEnabled: false, reason: "DEMO_READONLY" });
    // Quản lý thường vẫn tải được trên cùng app
    expect((await photoReq(admin, await jpegImage(), small)).status).toBe(201);
  });

  it("route thật: DEMO_READONLY_EMAILS đặt thì guard chặn đúng email đó", async () => {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: demoAdmin.user.id } });
    const small = mediaApp({
      demoGuard: createDemoReadonlyGuard(
        [user.email],
        "Tài khoản demo không được thực hiện thao tác này",
      ),
      isDemo: async (id) => id === user.id,
    });
    const post = await photoReq(demoCookie, await jpegImage(), small);
    expect(post.status).toBe(403);
    expect(post.body.error.code).toBe("DEMO_ACCOUNT_READONLY");
  });
});

describe("TC-711: GET /status", () => {
  it("200 uploadEnabled true, giới hạn đúng, không lộ tên dịch vụ / cloud / khoá", async () => {
    const res = await request(app).get("/api/admin/media/status").set("Cookie", admin);
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toContain("no-store");
    expect(res.body).toEqual({
      data: {
        uploadEnabled: true,
        reason: null,
        limits: {
          maxBytes: 5_242_880,
          minWidth: 800,
          minHeight: 500,
          maxSide: 6000,
          accept: ["image/jpeg", "image/png", "image/webp"],
        },
      },
    });
    expect(JSON.stringify(res.body)).not.toMatch(/cloudinary|fake-cloud|secret|key/i);
  });
});

describe("TC-710: chưa bật dịch vụ ảnh (storage = null)", () => {
  it("POST → 503 MEDIA_DISABLED, GET /status → DISABLED; route khác vẫn chạy", async () => {
    const small = mediaApp({ storage: null });
    const post = await photoReq(admin, await jpegImage(), small);
    expect(post.status).toBe(503);
    expect(post.body.error.code).toBe("MEDIA_DISABLED");
    expect(post.body.error.message).toBe("Chức năng tải ảnh chưa được bật");
    const status = await request(small).get("/api/admin/media/status").set("Cookie", admin);
    expect(status.body.data).toMatchObject({ uploadEnabled: false, reason: "DISABLED" });
    expect(await countAssets()).toBe(0);
    // app đầy đủ vẫn phục vụ danh sách cụm sân
    expect((await request(app).get("/api/admin/venues").set("Cookie", admin)).status).toBe(200);
  });
});
