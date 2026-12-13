import { crc32, deflateSync } from "node:zlib";
import cookieParser from "cookie-parser";
import express from "express";
import request from "supertest";
import sharp from "sharp";
import { app } from "../src/app";
import { MediaPurpose, MediaStatus, Role } from "../src/generated/prisma/enums";
import { testFakeStorage } from "../src/lib/media";
import { prisma } from "../src/lib/prisma";
import { errorHandler, notFoundHandler } from "../src/middlewares/errorHandler";
import { type MediaRouterOptions, createAdminMediaRouter } from "../src/modules/media/media.routes";
import { cookieFor, createUserWithCookie, uid } from "./venueFixtures";

// Dữ liệu cho test tải ảnh (media-upload). Ảnh sinh bằng sharp ngay trong test, không commit file nhị
// phân. KHÔNG gọi Cloudinary thật: NODE_ENV=test luôn dùng testFakeStorage.

export const fake = testFakeStorage;

const solid = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: { r: 30, g: 120, b: 200 } } });

export const jpegImage = (width = 1600, height = 1000) => solid(width, height).jpeg().toBuffer();
export const pngImage = (width = 1200, height = 800) => solid(width, height).png().toBuffer();
export const webpImage = (width = 1200, height = 800) => solid(width, height).webp().toBuffer();
export const gifImage = (width = 100, height = 100) => solid(width, height).gif().toBuffer();

// JPEG có EXIF (tên máy, GPS), orientation tuỳ chọn
export const jpegWithExif = (width: number, height: number, orientation?: number) =>
  solid(width, height)
    .jpeg()
    .withExif({
      IFD0: { Make: "TestCamMaker", Model: "SecretModelX" },
      IFD3: {
        GPSLatitudeRef: "N",
        GPSLatitude: "10/1 46/1 3000/100",
        GPSLongitudeRef: "E",
        GPSLongitude: "106/1 41/1 1200/100",
      },
    })
    .withMetadata(orientation === undefined ? {} : { orientation })
    .toBuffer();

// WebP / GIF động nhiều khung (khung phải khác nhau, nếu không bộ mã hoá gộp thành 1 khung)
const animated = async (format: "webp" | "gif", frames = 3, width = 100, height = 100) => {
  const pngs = await Promise.all(
    Array.from({ length: frames }, (_, i) =>
      sharp({
        create: { width, height, channels: 3, background: { r: 40 + i * 70, g: 20, b: 90 } },
      })
        .png()
        .toBuffer(),
    ),
  );
  const joined = sharp(pngs, { join: { animated: true } });
  const delay = Array<number>(frames).fill(100);
  return format === "webp"
    ? joined.webp({ loop: 0, delay }).toBuffer()
    : joined.gif({ loop: 0, delay }).toBuffer();
};
export const animatedWebp = () => animated("webp");
export const animatedGif = () => animated("gif");

const pngChunk = (type: string, data: Buffer) => {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, "latin1");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, "latin1"), data])), 0);
  return Buffer.concat([head, data, crc]);
};
const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// APNG: PNG hợp lệ có thêm chunk acTL trước IDAT
export const apng = async () => {
  const png = await pngImage(1200, 800);
  let offset = PNG_SIG.length;
  const chunks: Buffer[] = [];
  while (offset < png.length) {
    const length = png.readUInt32BE(offset);
    const type = png.subarray(offset + 4, offset + 8).toString("latin1");
    if (type === "IDAT" && !chunks.some((c) => c.subarray(4, 8).toString("latin1") === "acTL")) {
      const actl = Buffer.alloc(8);
      actl.writeUInt32BE(2, 0);
      chunks.push(pngChunk("acTL", actl));
    }
    chunks.push(png.subarray(offset, offset + 12 + length));
    offset += 12 + length;
  }
  return Buffer.concat([PNG_SIG, ...chunks]);
};

// PNG khai kích thước khổng lồ nhưng chỉ vài byte dữ liệu (bom giải nén): chỉ có header đúng
export const pngBomb = (width = 20_000, height = 20_000) => {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    PNG_SIG,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", deflateSync(Buffer.alloc(1))),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
};

export const svgImage = () =>
  Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="600"><script>alert(1)</script></svg>',
  );
export const heicHeader = () =>
  Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypheic", "latin1"), Buffer.alloc(200)]);
export const pdfFile = () => Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n");

// Đệm đuôi cho file đúng `total` byte (JPEG chấp nhận byte thừa sau EOI)
export const padTo = (buf: Buffer, total: number) =>
  Buffer.concat([buf, Buffer.alloc(Math.max(0, total - buf.length))]);

// ----- request -----
export const photoReq = (
  cookie: string | undefined,
  file: Buffer,
  target: express.Express = app,
  opts: { filename?: string; contentType?: string; field?: string } = {},
) => {
  const req = request(target).post("/api/admin/media/venue-photos");
  if (cookie) req.set("Cookie", cookie);
  return req.attach(opts.field ?? "file", file, {
    filename: opts.filename ?? "photo.jpg",
    contentType: opts.contentType ?? "image/jpeg",
  });
};

// App nhỏ chỉ có router media (limiter / khoá / kho nhỏ để test 429, 503, 408)
export const mediaApp = (options: MediaRouterOptions = {}) => {
  const small = express();
  small.use(express.json());
  small.use(cookieParser());
  small.use("/api/admin/media", createAdminMediaRouter(options));
  small.use(notFoundHandler);
  small.use(errorHandler);
  return small;
};

export const createAdmin = () => createUserWithCookie(Role.ADMIN);

// ----- dữ liệu media_assets dựng thẳng DB -----
export const createAsset = (data: {
  uploadedById: number;
  status?: MediaStatus;
  purpose?: MediaPurpose;
  ownerId?: number | null;
  createdAt?: Date;
  detachedAt?: Date | null;
  attachedAt?: Date | null;
  alt?: string | null;
  width?: number;
  height?: number;
  key?: string;
}) => {
  const key = data.key ?? `sfm/test/venue-photo/${uid()}-${uid()}`;
  return prisma.mediaAsset.create({
    data: {
      purpose: data.purpose ?? MediaPurpose.VENUE_PHOTO,
      status: data.status ?? MediaStatus.PENDING,
      provider: "fake",
      storageKey: key,
      url: fake.originalUrl(key),
      width: data.width ?? 1600,
      height: data.height ?? 1000,
      bytes: 100_000,
      format: "webp",
      uploadedById: data.uploadedById,
      ownerId: data.ownerId ?? null,
      alt: data.alt ?? null,
      ...(data.createdAt && { createdAt: data.createdAt }),
      ...(data.detachedAt !== undefined && { detachedAt: data.detachedAt }),
      ...(data.attachedAt !== undefined && { attachedAt: data.attachedAt }),
    },
  });
};

// Dòng + file trong fake storage (như ảnh đã tải thật)
export const createStoredAsset = async (data: Parameters<typeof createAsset>[0]) => {
  const row = await createAsset(data);
  fake.files.set(row.storageKey, Buffer.from("x"));
  return row;
};

export const countAssets = () => prisma.mediaAsset.count();

export { cookieFor };
