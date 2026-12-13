import http from "node:http";
import request from "supertest";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import { MediaPurpose, MediaStatus } from "../../generated/prisma/enums";
import { captureLogs } from "../../lib/logger";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase } from "../../../test/db";
import { listen } from "../../../test/exportFixtures";
import {
  animatedGif,
  apng,
  countAssets,
  createAdmin,
  createAsset,
  fake,
  gifImage,
  heicHeader,
  jpegImage,
  jpegWithExif,
  mediaApp,
  padTo,
  pdfFile,
  photoReq,
  pngImage,
  svgImage,
  webpImage,
} from "../../../test/mediaFixtures";
import { sleep } from "../../../test/pricingFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";
import { createMediaLock } from "./media.lock";
import { runMediaMaintenance } from "./media.maintenance";

// media-upload: POST /api/admin/media/venue-photos. Cần MySQL test. Storage là bản giả (không gọi
// Cloudinary). TC-680..705, 718.

let admin: Awaited<ReturnType<typeof createAdmin>>;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  admin = await createAdmin();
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

const ok = async (buf: Buffer, opts?: Parameters<typeof photoReq>[3]) => {
  const res = await photoReq(admin.cookie, buf, undefined, opts);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res;
};
const expectRejected = async (res: request.Response, status: number, code: string) => {
  expect(res.status, JSON.stringify(res.body)).toBe(status);
  expect(res.body.error.code).toBe(code);
  expect(await countAssets()).toBe(0);
  expect(fake.files.size).toBe(0);
};

describe("TC-680..682: tải thành công", () => {
  it("TC-680: JPEG 1600×1000 → 201, 1 dòng PENDING, 1 file trên storage", async () => {
    const res = await ok(await jpegImage(1600, 1000));
    const { mediaId, url, width, height, bytes, format } = res.body.data;
    expect(url).toMatch(
      /^https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/c_fill,g_center,ar_16:10,w_1600,f_auto,q_auto\/sfm\/test\/venue-photo\//,
    );
    expect([width, height, format]).toEqual([1600, 1000, "webp"]);
    expect(Object.keys(res.body.data).sort()).toEqual(
      ["bytes", "format", "height", "mediaId", "url", "width"].sort(),
    );

    const row = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: mediaId } });
    expect(row).toMatchObject({
      status: MediaStatus.PENDING,
      purpose: MediaPurpose.VENUE_PHOTO,
      uploadedById: admin.user.id,
      ownerId: null,
      provider: "fake",
      bytes,
    });
    expect(row.storageKey).toMatch(/^sfm\/test\/venue-photo\/[0-9a-f-]{36}$/);
    expect(row.url).not.toContain("c_fill");
    expect(await countAssets()).toBe(1);
    expect(fake.files.size).toBe(1);
    expect(fake.files.has(row.storageKey)).toBe(true);
  });

  it("TC-681, TC-682: PNG và WebP tĩnh → 201, format webp", async () => {
    expect((await ok(await pngImage(1200, 800))).body.data.format).toBe("webp");
    expect((await ok(await webpImage(1200, 800))).body.data.format).toBe("webp");
  });

  it("TC-683: file lưu trên storage không có EXIF / GPS / tên máy", async () => {
    const res = await ok(await jpegWithExif(1600, 1000));
    const row = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: res.body.data.mediaId } });
    const stored = fake.files.get(row.storageKey) ?? Buffer.alloc(0);
    const meta = await sharp(stored).metadata();
    expect(meta.exif).toBeUndefined();
    expect(stored.toString("latin1")).not.toContain("TestCamMaker");
    expect([meta.width, meta.height]).toEqual([row.width, row.height]);
    expect(stored.length).toBe(row.bytes);
  });

  it("TC-691: đúng 5.242.880 byte → 201; 5.242.881 byte → 413", async () => {
    const jpeg = await jpegImage();
    await ok(padTo(jpeg, 5_242_880));
    fake.reset();
    await prisma.mediaAsset.deleteMany({});
    await expectRejected(
      await photoReq(admin.cookie, padTo(jpeg, 5_242_881)),
      413,
      "MEDIA_FILE_TOO_LARGE",
    );
  });

  it("TC-699: bỏ qua filename và MIME của client, storage_key không chứa tên file", async () => {
    const jpeg = await jpegImage();
    for (const filename of ["a.exe", "../../etc/x.jpg"]) {
      const res = await ok(jpeg, { filename, contentType: "text/plain" });
      const row = await prisma.mediaAsset.findUniqueOrThrow({
        where: { id: res.body.data.mediaId },
      });
      expect(row.storageKey).not.toContain("..");
      expect(row.storageKey).not.toContain("exe");
      expect(JSON.stringify(res.body)).not.toContain("etc");
    }
  });
});

describe("TC-692, TC-694..698, TC-700, TC-701: request và nội dung sai", () => {
  it.each([
    ["TC-694 GIF đổi tên .jpg", gifImage],
    ["TC-695 SVG đổi tên .png", async () => svgImage()],
    ["TC-696 HEIC", async () => heicHeader()],
    ["TC-696 PDF", async () => pdfFile()],
    ["TC-697 APNG", apng],
    ["TC-697 GIF động", animatedGif],
    ["TC-698 file 0 byte (BA-4)", async () => Buffer.alloc(0)],
    ["TC-698 JPEG rác", async () => Buffer.from([0xff, 0xd8, 0xff, 1, 2, 3, 4, 5])],
  ])("%s → 415 MEDIA_UNSUPPORTED_TYPE", async (_name, make) => {
    await expectRejected(
      await photoReq(admin.cookie, await make(), undefined, {
        filename: "a.jpg",
        contentType: "image/jpeg",
      }),
      415,
      "MEDIA_UNSUPPORTED_TYPE",
    );
  });

  it("422: quá nhỏ, quá lớn", async () => {
    await expectRejected(
      await photoReq(admin.cookie, await jpegImage(799, 500)),
      422,
      "MEDIA_DIMENSIONS_TOO_SMALL",
    );
    await expectRejected(
      await photoReq(admin.cookie, await jpegImage(6001, 800)),
      422,
      "MEDIA_DIMENSIONS_TOO_LARGE",
    );
  });

  it("TC-700: không bao giờ nhận URL: JSON, field text, file là chuỗi URL", async () => {
    const jsonRes = await request(app)
      .post("/api/admin/media/venue-photos")
      .set("Cookie", admin.cookie)
      .send({ url: "https://evil.example/x.jpg" });
    await expectRejected(jsonRes, 400, "MEDIA_FILE_REQUIRED");

    const withField = await request(app)
      .post("/api/admin/media/venue-photos")
      .set("Cookie", admin.cookie)
      .field("url", "https://evil.example/x.jpg")
      .attach("file", await jpegImage(), "a.jpg");
    await expectRejected(withField, 400, "MEDIA_FILE_REQUIRED");

    const urlAsFile = await photoReq(admin.cookie, Buffer.from("https://evil.example/x.jpg"));
    await expectRejected(urlAsFile, 415, "MEDIA_UNSUPPORTED_TYPE");
    expect(fake.uploadCalls).toBe(0);
  });

  it("TC-701: form sai (thiếu file, tên field khác, 2 file, field lạ) → 400, request kế tiếp vẫn 201", async () => {
    const jpeg = await jpegImage();
    const post = () =>
      request(app).post("/api/admin/media/venue-photos").set("Cookie", admin.cookie);
    await expectRejected(await post().field("x", "y"), 400, "MEDIA_FILE_REQUIRED");
    await expectRejected(
      await photoReq(admin.cookie, jpeg, undefined, { field: "image" }),
      400,
      "MEDIA_FILE_REQUIRED",
    );
    await expectRejected(
      await photoReq(admin.cookie, jpeg, undefined, { field: "f".repeat(30) }),
      400,
      "MEDIA_FILE_REQUIRED",
    );
    await expectRejected(
      await post().attach("file", jpeg, "a.jpg").attach("file", jpeg, "b.jpg"),
      400,
      "MEDIA_FILE_REQUIRED",
    );
    await expectRejected(
      await post().field("note", "x").attach("file", jpeg, "a.jpg"),
      400,
      "MEDIA_FILE_REQUIRED",
    );
    await ok(jpeg);
  });

  it("TC-692: Content-Length 6 MB → 413 ngay, không đọc body", async () => {
    const server = await listen(mediaApp());
    try {
      const status = await new Promise<{ status: number; body: string }>((resolve, reject) => {
        const req = http.request(
          {
            host: "127.0.0.1",
            port: server.port,
            path: "/api/admin/media/venue-photos",
            method: "POST",
            headers: {
              Cookie: admin.cookie,
              "Content-Type": "multipart/form-data; boundary=xx",
              "Content-Length": String(6 * 1024 * 1024),
            },
          },
          (res) => {
            let body = "";
            res.on("data", (c: Buffer) => (body += c.toString()));
            res.on("end", () => resolve({ status: res.statusCode ?? 0, body }));
          },
        );
        req.on("error", reject);
        req.write("--xx\r\n"); // body ngắn hơn nhiều so với khai báo
      });
      expect(status.status).toBe(413);
      expect(JSON.parse(status.body).error.code).toBe("MEDIA_FILE_TOO_LARGE");
    } finally {
      await server.close();
    }
    expect(await countAssets()).toBe(0);
  });
});

describe("TC-702..705, TC-718: hạn giờ, lỗi dịch vụ ảnh, log", () => {
  it("TC-702: body gửi dở → 408 MEDIA_UPLOAD_TIMEOUT, khoá nhả, tải kế tiếp 201", async () => {
    const lock = createMediaLock();
    const server = await listen(mediaApp({ lock, bodyTimeoutMs: 200 }));
    try {
      const reply = await new Promise<{ status: number; body: string }>((resolve) => {
        const req = http.request(
          {
            host: "127.0.0.1",
            port: server.port,
            path: "/api/admin/media/venue-photos",
            method: "POST",
            headers: {
              Cookie: admin.cookie,
              "Content-Type": "multipart/form-data; boundary=xx",
              "Transfer-Encoding": "chunked",
            },
          },
          (res) => {
            let body = "";
            res.on("data", (c: Buffer) => (body += c.toString()));
            res.on("end", () => resolve({ status: res.statusCode ?? 0, body }));
          },
        );
        req.on("error", () => resolve({ status: 0, body: "" }));
        req.write(
          '--xx\r\nContent-Disposition: form-data; name="file"; filename="a.jpg"\r\n\r\nabc',
        );
      });
      expect(reply.status).toBe(408);
      expect(JSON.parse(reply.body).error.code).toBe("MEDIA_UPLOAD_TIMEOUT");
      const end = Date.now() + 3000;
      while (lock.size !== 0 && Date.now() < end) await sleep(20);
      expect(lock.size).toBe(0);
      expect(await countAssets()).toBe(0);
      const next = await photoReq(admin.cookie, await jpegImage(), mediaApp({ lock }));
      expect(next.status).toBe(201);
    } finally {
      await server.close();
    }
  });

  it("TC-703: dịch vụ ảnh lỗi → 502, dòng UPLOADING bị xoá, lần sau 201, không lộ message", async () => {
    fake.failNext("upload");
    const res = await photoReq(admin.cookie, await jpegImage());
    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe("MEDIA_STORAGE_FAILED");
    expect(JSON.stringify(res.body)).not.toMatch(/Fake|storage UPLOAD/);
    expect(await countAssets()).toBe(0);
    await ok(await jpegImage());
  });

  it("TC-704: dịch vụ ảnh treo quá timeoutMs → 502, KHÔNG xoá dòng UPLOADING (file có thể đã lên), không thành PENDING", async () => {
    fake.delayNextUpload(5_000);
    const res = await photoReq(
      admin.cookie,
      await jpegImage(),
      mediaApp({ storageTimeoutMs: 100 }),
    );
    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe("MEDIA_STORAGE_FAILED");
    const rows = await prisma.mediaAsset.findMany({});
    expect(rows).toHaveLength(1);
    expect(rows[0]?.status).toBe(MediaStatus.UPLOADING);
    expect(await prisma.mediaAsset.count({ where: { status: MediaStatus.PENDING } })).toBe(0);
  });

  it("TC-832: dòng UPLOADING sau timeout được job dọn xoá khi quá 1 giờ (not_found coi là xong)", async () => {
    fake.delayNextUpload(5_000);
    await photoReq(admin.cookie, await jpegImage(), mediaApp({ storageTimeoutMs: 100 }));
    const row = await prisma.mediaAsset.findFirstOrThrow({});
    // Chưa quá 1 giờ: job không đụng
    expect(await runMediaMaintenance(fake)).toMatchObject({ deleted: 0 });
    await prisma.mediaAsset.update({
      where: { id: row.id },
      data: { createdAt: new Date(Date.now() - 2 * 3_600_000) },
    });
    expect(await runMediaMaintenance(fake)).toMatchObject({ deleted: 1, failed: 0 });
    expect(await countAssets()).toBe(0);
  });

  it("TC-833: lỗi upload khác + xoá dòng cũng lỗi → vẫn 502, ghi log cleanup (không lộ gì thêm)", async () => {
    fake.failNext("upload");
    const spy = vi
      .spyOn(prisma.mediaAsset, "deleteMany")
      .mockRejectedValueOnce(new Error("DB secret-detail"));
    const logs = captureLogs();
    let res: request.Response;
    try {
      res = await photoReq(admin.cookie, await jpegImage());
    } finally {
      logs.stop();
      spy.mockRestore();
    }
    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe("MEDIA_STORAGE_FAILED");
    const cleanup = logs
      .entries()
      .filter((e) => e["event"] === "media.storage" && e["op"] === "cleanup");
    expect(cleanup).toHaveLength(1);
    expect(typeof cleanup[0]?.["mediaId"]).toBe("number");
    expect(cleanup[0]?.["causeName"]).toBe("Error");
    expect(JSON.stringify(logs.entries())).not.toContain("secret-detail");
    // dòng còn lại là UPLOADING, để job dọn xử lý
    expect(await prisma.mediaAsset.count({ where: { status: MediaStatus.UPLOADING } })).toBe(1);
  });

  it("TC-705: dòng UPLOADING (tiến trình chết giữa chừng) không bị coi là ảnh dùng được", async () => {
    const row = await createAsset({ uploadedById: admin.user.id, status: MediaStatus.UPLOADING });
    expect(row.status).toBe(MediaStatus.UPLOADING);
    // lưu cụm gắn ảnh UPLOADING bị từ chối được kiểm ở venue.images.int.test.ts (TC-728)
  });

  it("TC-718: log media.upload một dòng, không có tên file / nội dung / khoá; lỗi SDK không lộ", async () => {
    const logs = captureLogs();
    try {
      await ok(await jpegImage(), { filename: "ten-rieng-tu.jpg" });
      fake.failNext("upload");
      await photoReq(admin.cookie, await jpegImage(), undefined, { filename: "ten-rieng-tu.jpg" });
      await photoReq(admin.cookie, await jpegImage(799, 500));
    } finally {
      logs.stop();
    }
    const uploads = logs.entries().filter((e) => e["event"] === "media.upload");
    expect(uploads.map((e) => e["result"])).toEqual([
      "OK",
      "MEDIA_STORAGE_FAILED",
      "MEDIA_DIMENSIONS_TOO_SMALL",
    ]);
    expect(uploads[0]).toMatchObject({ userId: admin.user.id });
    expect(typeof uploads[0]?.["mediaId"]).toBe("number");
    expect(typeof uploads[0]?.["bytesIn"]).toBe("number");
    expect(typeof uploads[0]?.["bytesOut"]).toBe("number");
    const all = logs.lines.join("\n");
    expect(all).not.toContain("ten-rieng-tu");
    expect(all).not.toMatch(/api_secret|CLOUDINARY_API/i);
  });
});
